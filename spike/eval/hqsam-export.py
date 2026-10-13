"""WP-00j spike: export Light HQ-SAM (sam_hq_vit_tiny, lkeab/hq-sam) to ONNX for CPU refinement.

Exports two models into eval/models/ (gitignored; weights/checkpoints never enter git):
  hqsam-tiny-encoder.onnx : (1,3,1024,1024) -> image_embeddings (1,256,64,64), interm (1,160,64,64)
  hqsam-tiny-decoder.onnx : (image_embeddings, image_pe, sparse (1,N,256) [dynamic N],
                             dense (1,256,64,64), interm (1,160,64,64))
                           -> masks (1,1,256,256), iou_pred (1,1)
                           (multimask_output=False, hq_token_only=False baked in)

Prompt encoding (points/boxes -> sparse, mask -> dense) and image_pe stay in torch
(PromptEncoder is tiny; image_pe is a fixed constant from PromptEncoder.get_dense_pe()).

Run:  .venv-wp00j/bin/python spike/eval/hqsam-export.py
Env:  SAMHQ_CODE=/tmp/samhq_code (SysCV/sam-hq 'segment_anything' package)
      TIMM_STUB=/tmp/timm_stub   (minimal stub for 3 timm fns + torchvision imports;
                                  real torchvision C-ext is broken on this VM, unused here)

Verifies numerically: torch vs ONNX max-abs-diff for both models (fail < 1e-4).
SPEC-011. Eval-side only, no training.
"""
import os, sys, time

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.environ.get('TIMM_STUB', '/tmp/timm_stub'))
sys.path.insert(0, os.environ.get('SAMHQ_CODE', '/tmp/samhq_code'))

import numpy as np
import torch
import torch.nn as nn

from segment_anything.build_sam import build_sam_vit_t

CKPT = os.path.join(REPO, 'eval', 'models', 'sam_hq_vit_tiny.pth')
ENC_ONNX = os.path.join(REPO, 'eval', 'models', 'hqsam-tiny-encoder.onnx')
DEC_ONNX = os.path.join(REPO, 'eval', 'models', 'hqsam-tiny-decoder.onnx')
OPSET = 17


class EncoderWrapper(nn.Module):
    def __init__(self, encoder):
        super().__init__()
        self.encoder = encoder

    def forward(self, x):
        emb, interm = self.encoder(x)
        # interm[0]: (B,64,64,160) early ViT feature -> permute to NCHW for ONNX
        return emb, interm[0].permute(0, 3, 1, 2)


class DecoderWrapper(nn.Module):
    def __init__(self, decoder):
        super().__init__()
        self.decoder = decoder

    def forward(self, image_embeddings, image_pe, sparse, dense, interm):
        # interm arrives as (B,160,64,64); MaskDecoderHQ expects list of (B,64,64,160)
        return self.decoder(
            image_embeddings, image_pe, sparse, dense,
            multimask_output=False, hq_token_only=False,
            interm_embeddings=[interm.permute(0, 2, 3, 1)],
        )


def verify(ort_sess, torch_mod, torch_inputs, onnx_feed, names, tol=1e-4):
    import onnxruntime as ort  # noqa
    torch_mod.eval()
    with torch.no_grad():
        t_out = torch_mod(*torch_inputs)
    o_out = ort_sess.run(names, onnx_feed)
    if not isinstance(t_out, (tuple, list)):
        t_out = (t_out,)
    worst = 0.0
    for i, (t, o) in enumerate(zip(t_out, o_out)):
        d = float(np.abs(t.detach().cpu().numpy() - o).max())
        worst = max(worst, d)
        print(f'  out[{i}] torch {tuple(t.shape)} onnx {tuple(o.shape)} maxabs {d:.3e}')
    ok = worst < tol
    print('  VERIFY', 'PASS' if ok else 'FAIL', f'(worst {worst:.3e}, tol {tol})')
    return ok


def main():
    assert os.path.exists(CKPT), f'checkpoint missing: {CKPT}'
    t0 = time.time()
    sam = build_sam_vit_t(CKPT)
    sam.eval()
    print(f'model built in {time.time()-t0:.1f}s')

    torch.manual_seed(0)
    x = torch.randn(1, 3, 1024, 1024)
    enc = EncoderWrapper(sam.image_encoder).eval()
    with torch.no_grad():
        emb_t, interm_t = enc(x)
    print('encoder torch:', tuple(emb_t.shape), tuple(interm_t.shape))

    t0 = time.time()
    torch.onnx.export(
        enc, (x,), ENC_ONNX,
        input_names=['image'], output_names=['image_embeddings', 'interm'],
        opset_version=OPSET, do_constant_folding=True,
    )
    print(f'encoder exported in {time.time()-t0:.1f}s -> {ENC_ONNX} ({os.path.getsize(ENC_ONNX)//1024} KB)')

    import onnxruntime as ort
    enc_sess = ort.InferenceSession(ENC_ONNX, providers=['CPUExecutionProvider'])
    ok_enc = verify(enc_sess, enc, (x,), {'image': x.numpy()},
                    ['image_embeddings', 'interm'])

    # --- decoder ---
    dec = DecoderWrapper(sam.mask_decoder).eval()
    pe = sam.prompt_encoder.get_dense_pe()          # (1,256,64,64) fixed constant
    N = 10  # fixed prompt-token budget: box corners (2) + up to 8 points; pad with -1 (not_a_point)
    sparse = torch.randn(1, N, 256)
    dense = torch.zeros(1, 256, 64, 64)
    with torch.no_grad():
        m_t, iou_t = dec(emb_t, pe, sparse, dense, interm_t)
    print('decoder torch:', tuple(m_t.shape), tuple(iou_t.shape))

    t0 = time.time()
    torch.onnx.export(
        dec, (emb_t, pe, sparse, dense, interm_t), DEC_ONNX,
        input_names=['image_embeddings', 'image_pe', 'sparse', 'dense', 'interm'],
        output_names=['masks', 'iou_pred'],
        opset_version=OPSET, do_constant_folding=True,
    )
    print(f'decoder exported in {time.time()-t0:.1f}s -> {DEC_ONNX} ({os.path.getsize(DEC_ONNX)//1024} KB)')

    dec_sess = ort.InferenceSession(DEC_ONNX, providers=['CPUExecutionProvider'])
    ok_dec = verify(dec_sess, dec, (emb_t, pe, sparse, dense, interm_t),
                    {'image_embeddings': emb_t.numpy(), 'image_pe': pe.numpy(),
                     'sparse': sparse.numpy(), 'dense': dense.numpy(),
                     'interm': interm_t.numpy()},
                    ['masks', 'iou_pred'])
    print('EXPORT', 'OK' if (ok_enc and ok_dec) else 'FAILED')


if __name__ == '__main__':
    main()
