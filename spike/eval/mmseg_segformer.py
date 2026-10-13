"""Clean-room inference reimplementation of mmsegmentation v0.30.0's SegFormer
(MixVisionTransformer backbone + SegformerHead), matching the released
EasyPortrait `segformer-fp-1024.pth` checkpoint's state-dict key names exactly.

Why this exists: the checkpoint's meta records MMSegmentation 0.30.0+ea28019
(trained on a Tesla V100, Nov 2023). Installing mmcv 1.7.1 + mmseg 0.30 on this
VM would require compiling mmcv against torch 2.14 (no prebuilt wheel), so the
forward graph is reimplemented here in pure torch. Dropout/DropPath layers are
no-ops in eval mode and are omitted; every parameterized module keeps the exact
mmseg attribute nesting so `load_state_dict(strict=True)` works.

Structure reference (mmsegmentation v0.30.0):
- mmseg/models/backbones/mit.py: MixFFN, EfficientMultiheadAttention,
  TransformerEncoderLayer, MixVisionTransformer
- mmseg/models/utils/embed.py: PatchEmbed
- mmseg/models/decode_heads/segformer_head.py: SegformerHead
- BaseDecodeHead: conv_seg = Conv2d(channels, num_classes, 1)

Config used for segformer-fp-1024 (from the checkpoint's own meta):
  embed_dims=32, num_layers=[2,2,2,2], num_heads=[1,2,5,8], patch_sizes=[7,3,3,3],
  strides=[4,2,2,2], sr_ratios=[8,4,2,1], mlp_ratio=4, qkv_bias=True,
  norm = LayerNorm(eps=1e-6) everywhere in the backbone,
  head: 1x1 conv -> SyncBN(eps=1e-5) -> ReLU per stage, fusion 1x1 conv,
  bilinear upsample (align_corners=False), conv_seg.
"""

import torch
import torch.nn as nn
import torch.nn.functional as F


def nlc_to_nchw(x, hw):
    B, N, C = x.shape
    H, W = hw
    return x.transpose(1, 2).reshape(B, C, H, W)


def nchw_to_nlc(x):
    B, C, H, W = x.shape
    return x.flatten(2).transpose(1, 2)


class PatchEmbed(nn.Module):
    def __init__(self, in_channels, embed_dims, kernel_size, stride, padding):
        super().__init__()
        self.projection = nn.Conv2d(in_channels, embed_dims, kernel_size,
                                    stride=stride, padding=padding)
        self.norm = nn.LayerNorm(embed_dims, eps=1e-6)

    def forward(self, x):
        x = self.projection(x)
        hw = (x.shape[2], x.shape[3])
        x = nchw_to_nlc(x)
        x = self.norm(x)
        return x, hw


class EfficientMultiheadAttention(nn.Module):
    def __init__(self, embed_dims, num_heads, qkv_bias=True, sr_ratio=1):
        super().__init__()
        self.attn = nn.MultiheadAttention(embed_dims, num_heads, dropout=0.0,
                                          batch_first=True, bias=qkv_bias)
        self.sr_ratio = sr_ratio
        if sr_ratio > 1:
            self.sr = nn.Conv2d(embed_dims, embed_dims, kernel_size=sr_ratio,
                                stride=sr_ratio)
            self.norm = nn.LayerNorm(embed_dims, eps=1e-6)

    def forward(self, x, hw, identity=None):
        if identity is None:
            identity = x
        if self.sr_ratio > 1:
            x_kv = nlc_to_nchw(x, hw)
            x_kv = self.sr(x_kv)
            x_kv = nchw_to_nlc(x_kv)
            x_kv = self.norm(x_kv)
        else:
            x_kv = x
        # mmseg transposes to seq-first around this call; with batch_first it
        # is numerically identical to calling with (B, L, C) directly.
        out = self.attn(query=x, key=x_kv, value=x_kv,
                        need_weights=False)[0]
        return identity + out


class MixFFN(nn.Module):
    def __init__(self, embed_dims, feedforward_channels):
        super().__init__()
        fc1 = nn.Conv2d(embed_dims, feedforward_channels, kernel_size=1)
        pe_conv = nn.Conv2d(feedforward_channels, feedforward_channels,
                            kernel_size=3, stride=1, padding=1,
                            groups=feedforward_channels)
        fc2 = nn.Conv2d(feedforward_channels, embed_dims, kernel_size=1)
        self.activate = nn.GELU()
        self.layers = nn.Sequential(fc1, pe_conv, self.activate,
                                    nn.Dropout(0.0), fc2, nn.Dropout(0.0))

    def forward(self, x, hw, identity=None):
        if identity is None:
            identity = x
        out = nlc_to_nchw(x, hw)
        out = self.layers(out)
        out = nchw_to_nlc(out)
        return identity + out


class TransformerEncoderLayer(nn.Module):
    def __init__(self, embed_dims, num_heads, feedforward_channels,
                 qkv_bias=True, sr_ratio=1):
        super().__init__()
        self.norm1 = nn.LayerNorm(embed_dims, eps=1e-6)
        self.attn = EfficientMultiheadAttention(embed_dims, num_heads,
                                               qkv_bias=qkv_bias,
                                               sr_ratio=sr_ratio)
        self.norm2 = nn.LayerNorm(embed_dims, eps=1e-6)
        self.ffn = MixFFN(embed_dims, feedforward_channels)

    def forward(self, x, hw):
        # mmseg: residual identity is the PRE-norm tensor, added inside attn/ffn
        x = self.attn(self.norm1(x), hw, identity=x)
        x = self.ffn(self.norm2(x), hw, identity=x)
        return x


class MixVisionTransformer(nn.Module):
    def __init__(self, in_channels=3, embed_dims=32, num_layers=(2, 2, 2, 2),
                 num_heads=(1, 2, 5, 8), patch_sizes=(7, 3, 3, 3),
                 strides=(4, 2, 2, 2), sr_ratios=(8, 4, 2, 1), mlp_ratio=4,
                 qkv_bias=True, out_indices=(0, 1, 2, 3)):
        super().__init__()
        self.out_indices = out_indices
        self.layers = nn.ModuleList()
        for i, nl in enumerate(num_layers):
            dims = embed_dims * num_heads[i]
            patch_embed = PatchEmbed(in_channels, dims, kernel_size=patch_sizes[i],
                                     stride=strides[i], padding=patch_sizes[i] // 2)
            blocks = nn.ModuleList([
                TransformerEncoderLayer(
                    embed_dims=dims,
                    num_heads=num_heads[i],
                    feedforward_channels=mlp_ratio * dims,
                    qkv_bias=qkv_bias,
                    sr_ratio=sr_ratios[i]) for _ in range(nl)
            ])
            norm = nn.LayerNorm(dims, eps=1e-6)
            self.layers.append(nn.ModuleList([patch_embed, blocks, norm]))
            in_channels = dims

    def forward(self, x):
        outs = []
        for i, layer in enumerate(self.layers):
            x, hw = layer[0](x)
            for block in layer[1]:
                x = block(x, hw)
            x = layer[2](x)
            x = nlc_to_nchw(x, hw)
            if i in self.out_indices:
                outs.append(x)
        return outs


class _ConvBNReLU(nn.Sequential):
    def __init__(self, in_channels, out_channels):
        super().__init__()
        # mmcv ConvModule sets bias=False on the conv when a norm layer follows
        self.conv = nn.Conv2d(in_channels, out_channels, kernel_size=1, bias=False)
        self.bn = nn.BatchNorm2d(out_channels, eps=1e-5)
        self.activate = nn.ReLU(inplace=True)


class SegformerHead(nn.Module):
    def __init__(self, in_channels=(32, 64, 160, 256), channels=256, num_classes=8):
        super().__init__()
        self.convs = nn.ModuleList([_ConvBNReLU(c, channels) for c in in_channels])
        self.fusion_conv = _ConvBNReLU(channels * len(in_channels), channels)
        self.dropout = nn.Dropout2d(0.1)
        self.conv_seg = nn.Conv2d(channels, num_classes, kernel_size=1)

    def forward(self, inputs):
        outs = []
        for idx, x in enumerate(inputs):
            x = self.convs[idx](x)
            outs.append(F.interpolate(x, size=inputs[0].shape[2:],
                                      mode='bilinear', align_corners=False))
        out = self.fusion_conv(torch.cat(outs, dim=1))
        out = self.conv_seg(out)
        return out


class SegformerFP(nn.Module):
    """SegFormer-B0 face-parsing model matching segformer-fp-1024.pth."""

    def __init__(self, num_classes=8):
        super().__init__()
        self.backbone = MixVisionTransformer()
        self.decode_head = SegformerHead(num_classes=num_classes)

    def forward(self, x):
        feats = self.backbone(x)
        logits = self.decode_head(feats)  # 1/4 resolution
        # mmseg EncoderDecoder.inference: bilinear upsample to input size
        logits = F.interpolate(logits, size=x.shape[2:], mode='bilinear',
                               align_corners=False)
        return logits
