"""Finetune EasyPortrait FPN+ResNet50 (via onnx2torch conversion of the verified
fpn_resnet50_fp_512.onnx) for teeth segmentation on EasyPortrait v1 labels.

Preprocessing matches spike/eval/easyportrait-run.py exactly:
  PIL BILINEAR resize to 512x512 square, RGB, (x-mean)/std with EasyPortrait
  means/stds, NCHW float32. Masks: NEAREST to 512x512, 8 classes, teeth=7.

Usage:
  ft_train.py --probe 20            # time 20 steps, print extrapolation, exit
  ft_train.py --epochs 2 --batch 2  # full training run
Checkpoints -> eval/models/ (git-ignored, never committed).
"""
import argparse
import csv
import math
import os
import sys
import time

REPO = "/home/hatch/workspace/repos/smiledraft"
FINETUNE = os.path.join(REPO, "spike", "finetune")
VENV_PY = os.path.join(FINETUNE, ".venv", "bin", "python")
assert os.path.exists(VENV_PY), "run with the finetune venv python"

import torch
import torch.nn as nn
import torch.nn.functional as F
from torch.utils.data import Dataset, DataLoader
from PIL import Image
import numpy as np

IMG_MEAN = np.array([143.55267075, 132.96705975, 126.94924335], dtype=np.float32)
IMG_STD = np.array([60.2625333, 60.32740275, 59.30988645], dtype=np.float32)
IN_SIZE = 512
N_CLASSES = 8
TEETH = 7  # model class; annotation class 8 maps here
# v1 annotation (0-8) -> model (0-7): PERSON(1) merges into background(0)
ANNOT2MODEL = torch.tensor([0, 0, 1, 2, 3, 4, 5, 6, 7], dtype=torch.int64)
ONNX_PATH = os.path.join(REPO, "eval", "models", "easyportrait-fpn-fp-512.onnx")
CONVERTED = os.path.join(REPO, "eval", "models", "easyportrait_torch.pt")
CKPT_DIR = os.path.join(REPO, "eval", "models")


class TeethDataset(Dataset):
    """stems: list of uuid stems; img_dir has <stem>.jpg, mask_dir has <stem>.png."""

    def __init__(self, stems, img_dir, mask_dir):
        self.items = []
        bad = 0
        for s in stems:
            ip = os.path.join(img_dir, s + ".jpg")
            mp = os.path.join(mask_dir, s + ".png")
            if os.path.exists(ip) and os.path.exists(mp):
                try:
                    with Image.open(ip) as im:
                        im.verify()
                    self.items.append((ip, mp))
                except Exception:
                    bad += 1
        print(f"dataset: {len(self.items)} usable pairs ({bad} corrupt skipped)", flush=True)

    def __len__(self):
        return len(self.items)

    def __getitem__(self, i):
        ip, mp = self.items[i]
        img = Image.open(ip).convert("RGB").resize((IN_SIZE, IN_SIZE), Image.BILINEAR)
        x = (np.asarray(img, dtype=np.float32) - IMG_MEAN) / IMG_STD
        x = torch.from_numpy(x).permute(2, 0, 1)  # CHW
        mask = Image.open(mp).convert("L").resize((IN_SIZE, IN_SIZE), Image.NEAREST)
        y = torch.from_numpy(np.asarray(mask, dtype=np.int64))
        y = torch.clamp(y, 0, 8)
        y = ANNOT2MODEL[y]  # 9-class annotation -> 8-class model space
        return x, y


def get_model():
    """ONNX -> torch via onnx2torch (cached to .pt after first conversion)."""
    if os.path.exists(CONVERTED):
        print(f"loading converted model {CONVERTED}", flush=True)
        model = torch.load(CONVERTED, map_location="cpu", weights_only=False)
        return model
    print("converting ONNX -> torch (one-time)...", flush=True)
    import o2t_patch  # noqa: F401  (registers Resize-18 converter)
    from onnx2torch import convert
    model = convert(ONNX_PATH)
    torch.save(model, CONVERTED)
    print(f"saved converted model to {CONVERTED}", flush=True)
    return model


def dice_loss_teeth(logits, targets):
    probs = torch.softmax(logits, dim=1)[:, TEETH]
    tgt = (targets == TEETH).float()
    inter = (probs * tgt).sum(dim=(1, 2))
    union = probs.sum(dim=(1, 2)) + tgt.sum(dim=(1, 2))
    dice = (2 * inter + 1e-6) / (union + 1e-6)
    return (1 - dice).mean()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--probe", type=int, default=0, help="time N steps then exit")
    ap.add_argument("--epochs", type=int, default=2)
    ap.add_argument("--batch", type=int, default=2)
    ap.add_argument("--lr", type=float, default=1e-4)
    ap.add_argument("--teeth-weight", type=float, default=4.0)
    ap.add_argument("--n-train", type=int, default=2500, help="top-K teeth-heavy train images")
    ap.add_argument("--img-dir", default=os.path.join(FINETUNE, "data", "images"))
    ap.add_argument("--mask-dir", default=os.path.join(FINETUNE, "data", "train"))
    ap.add_argument("--ranked", default=os.path.join(FINETUNE, "ranked_train.csv"))
    ap.add_argument("--freeze-backbone", action="store_true", help="train FPN+head only")
    ap.add_argument("--workers", type=int, default=0)
    ap.add_argument("--init-from", default="", help="torch checkpoint to init weights from")
    args = ap.parse_args()

    torch.set_num_threads(2)
    torch.set_num_interop_threads(2)

    # data
    with open(args.ranked) as f:
        stems = [row[0] for row in csv.reader(f)][: args.n_train]
    ds = TeethDataset(stems, args.img_dir, args.mask_dir)
    if len(ds) == 0:
        print("no training pairs found; download images first", flush=True)
        sys.exit(2)
    dl = DataLoader(ds, batch_size=args.batch, shuffle=True,
                    num_workers=args.workers, drop_last=True)

    model = get_model()
    model.train()
    if args.init_from:
        print(f"loading init weights from {args.init_from}", flush=True)
        state = torch.load(args.init_from, map_location="cpu", weights_only=True)
        model.load_state_dict(state, strict=True)
        print("init weights loaded", flush=True)
    if args.freeze_backbone:
        # heuristic: freeze anything that looks like the resnet backbone
        frozen, total = 0, 0
        for name, p in model.named_parameters():
            total += 1
            if "backbone" in name or "layer" in name or "resnet" in name:
                p.requires_grad = False
                frozen += 1
        print(f"froze {frozen}/{total} param groups (backbone heuristic)", flush=True)

    n_params = sum(p.numel() for p in model.parameters() if p.requires_grad)
    print(f"trainable params: {n_params/1e6:.1f}M", flush=True)

    opt = torch.optim.AdamW(
        [p for p in model.parameters() if p.requires_grad], lr=args.lr)
    ce = nn.CrossEntropyLoss(
        weight=torch.tensor([1.0] * N_CLASSES).scatter_(
            0, torch.tensor([TEETH]), args.teeth_weight))

    def step(x, y):
        opt.zero_grad()
        out = model(x)
        logits = out[0] if isinstance(out, (list, tuple)) else out
        if logits.shape[-2:] != (IN_SIZE, IN_SIZE):
            logits = F.interpolate(logits, size=(IN_SIZE, IN_SIZE),
                                   mode="bilinear", align_corners=False)
        loss = ce(logits, y) + 0.5 * dice_loss_teeth(logits, y)
        loss.backward()
        opt.step()
        return loss.item()

    # probe
    if args.probe:
        xb, yb = next(iter(dl))
        print(f"probe: {args.probe} steps, batch={args.batch} ...", flush=True)
        ts = []
        for i in range(args.probe):
            t0 = time.time()
            loss = step(xb, yb)
            dt = time.time() - t0
            ts.append(dt)
            print(f"  step {i+1}: {dt:.1f}s loss={loss:.4f}", flush=True)
        med = sorted(ts)[len(ts) // 2]
        steps_per_epoch = math.ceil(len(ds) / args.batch)
        epoch_h = med * steps_per_epoch / 3600
        print(f"median step: {med:.1f}s | steps/epoch: {steps_per_epoch} | "
              f"~{epoch_h:.1f}h per epoch x{args.epochs} = ~{epoch_h*args.epochs:.1f}h total",
              flush=True)
        return

    # full run
    os.makedirs(CKPT_DIR, exist_ok=True)
    step_i = 0
    t_start = time.time()
    for ep in range(args.epochs):
        for xb, yb in dl:
            t0 = time.time()
            loss = step(xb, yb)
            step_i += 1
            if step_i % 25 == 0:
                el = (time.time() - t_start) / 3600
                print(f"ep {ep+1}/{args.epochs} step {step_i} loss={loss:.4f} "
                      f"step_time={time.time()-t0:.1f}s elapsed={el:.2f}h", flush=True)
        ckpt = os.path.join(CKPT_DIR, f"easyportrait_ft_ep{ep+1}.pt")
        torch.save(model.state_dict(), ckpt)
        print(f"saved {ckpt}", flush=True)
    torch.save(model.state_dict(), os.path.join(CKPT_DIR, "easyportrait_ft_final.pt"))
    print("training complete", flush=True)


if __name__ == "__main__":
    main()
