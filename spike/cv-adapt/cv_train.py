"""WP-00k: 2-fold cross-validation of cheap domain adaptation on the 32 synthetic faces.

Fold A = synthetic-01..16, fold B = synthetic-17..32. Train on one fold,
evaluate on the other (never trains on the faces it is tested on).

Method: start from the EasyPortrait FPN+ResNet50 base weights (onnx2torch
conversion of verified fpn_resnet50_fp_512.onnx). Freeze the ResNet50
backbone; finetune ONLY the segmentation head (neck + scale_heads + conv_seg)
with heavy augmentation (hflip, small scale/crop, brightness/contrast jitter).
Targets: teeth pixels from agent-traced polygons (class 7); every other pixel
keeps the base model's own argmax as its class (self-distillation so the
head does not forget the other 7 classes). Loss: weighted CE (teeth x4) +
0.5 * teeth Dice — the wp-00d recipe. Synthetic faces + agent labels ONLY:
no EasyPortrait training data (that line is exhausted per coordinator).

Metric: teeth-mask IoU vs the scanline-rasterized polygons (same port as
spike/eval/easyportrait-run-wp00e.py / run.ts computeIou), evaluated on the
HELD-OUT fold every 2 epochs. All numbers are synthetic-faces/agent-labels
self-consistency evidence — never real-world accuracy.

Usage:
  cv_train.py --fold A --epochs 20 [--probe 10]
  checkpoints -> eval/models/cv_foldA_ep<N>.pt (git-ignored, never committed)
"""
import argparse
import json
import math
import os
import random
import sys
import time

REPO = "/home/hatch/workspace/repos/smiledraft-wp00k"
IMG_DIR = "/home/hatch/workspace/repos/smiledraft-wp00e/eval/images"  # git-ignored, read-only
LBL_DIR = os.path.join(REPO, "eval", "labels")
BASE_PT = "/home/hatch/workspace/repos/smiledraft-wp00e/eval/models/easyportrait_torch.pt"
CKPT_DIR = os.path.join(REPO, "eval", "models")

VENV = "/home/hatch/workspace/repos/smiledraft/spike/finetune/.venv/bin/python"
assert os.path.exists(VENV), "run with the finetune venv python"

import torch
import torch.nn as nn
import torch.nn.functional as F
from PIL import Image, ImageDraw
import numpy as np

IMG_MEAN = np.array([143.55267075, 132.96705975, 126.94924335], dtype=np.float32)
IMG_STD = np.array([60.2625333, 60.32740275, 59.30988645], dtype=np.float32)
IN_SIZE = 512
FULL = 1600
N_CLASSES = 8
TEETH = 7

FOLD_RANGES = {"A": range(1, 17), "B": range(17, 33)}


def stem(n):
    return f"synthetic-{n:02d}"


def load_label(n):
    with open(os.path.join(LBL_DIR, stem(n) + ".json")) as f:
        return json.load(f)


def compute_iou(pred_mask, label):
    """Scanline port of run.ts computeIou (same as easyportrait-run.py)."""
    h, w = pred_mask.shape
    lw, lh = label["width"], label["height"]
    sx, sy = w / lw, h / lh
    mask = np.zeros((h, w), dtype=np.uint8)
    for t in label["teeth"]:
        pts = np.array(t["points"], dtype=np.float64)
        pts[:, 0] *= sx
        pts[:, 1] *= sy
        min_y = max(0, int(np.floor(pts[:, 1].min())))
        max_y = min(h - 1, int(np.ceil(pts[:, 1].max())))
        n = len(pts)
        for y in range(min_y, max_y + 1):
            xs = []
            for i in range(n):
                x1, y1 = pts[i]
                x2, y2 = pts[(i + 1) % n]
                if (y1 <= y < y2) or (y2 <= y < y1):
                    xs.append(x1 + (y - y1) / (y2 - y1) * (x2 - x1))
            xs.sort()
            for k in range(0, len(xs) - 1, 2):
                x0 = max(0, int(np.ceil(xs[k])))
                x1 = min(w - 1, int(np.floor(xs[k + 1])))
                if x1 >= x0:
                    mask[y, x0:x1 + 1] = 1
    p = (pred_mask > 0).astype(np.uint8)
    inter = np.logical_and(p, mask).sum()
    union = np.logical_or(p, mask).sum()
    return float(inter / union) if union else 0.0


def dice_loss_teeth(logits, targets):
    probs = torch.softmax(logits, dim=1)[:, TEETH]
    tgt = (targets == TEETH).float()
    inter = (probs * tgt).sum(dim=(1, 2))
    union = probs.sum(dim=(1, 2)) + tgt.sum(dim=(1, 2))
    dice = (2 * inter + 1e-6) / (union + 1e-6)
    return (1 - dice).mean()


def sample_aug(rng):
    return {
        "flip": rng.random() < 0.5,
        "scale": rng.uniform(0.92, 1.08),
        "dx": rng.uniform(-64, 64),
        "dy": rng.uniform(-64, 64),
        "bright": rng.uniform(0.85, 1.15),
        "contrast": rng.uniform(0.85, 1.15),
    }


def apply_aug(img, pseudo, label, aug):
    """Geometric aug on image (1600 BILINEAR) + pseudo-mask (1600 NEAREST) +
    polygon coords; then downscale to 512 + photometric jitter on image."""
    f = -1.0 if aug["flip"] else 1.0
    s, dx, dy = aug["scale"], aug["dx"], aug["dy"]
    # PIL AFFINE maps out(x,y) -> in(a*x+b*y+c, d*x+e*y+f); forward map is
    # x_out = s*f*(x_in-800)+800+dx
    a = 1.0 / (s * f)
    c_ = 800.0 - (800.0 + dx) / (s * f)
    e = 1.0 / s
    f_ = 800.0 - (800.0 + dy) / s
    img_a = img.transform((FULL, FULL), Image.AFFINE, (a, 0, c_, 0, e, f_),
                          resample=Image.BILINEAR)
    # pseudo is a 512x512 argmax image: nearest-upsample to FULL first so the
    # 1600-space affine coefficients sample the right pixels (transform does
    # NOT rescale the input).
    pseudo_1600 = pseudo.resize((FULL, FULL), Image.NEAREST)
    pseudo_a = pseudo_1600.transform((FULL, FULL), Image.AFFINE,
                                     (a, 0, c_, 0, e, f_),
                                     resample=Image.NEAREST)
    # polygons: forward map
    polys = []
    for t in label["teeth"]:
        pts = np.array(t["points"], dtype=np.float64)
        xo = s * f * (pts[:, 0] - 800.0) + 800.0 + dx
        yo = s * (pts[:, 1] - 800.0) + 800.0 + dy
        xo = np.clip(xo, 0, FULL)
        yo = np.clip(yo, 0, FULL)
        polys.append(np.stack([xo, yo], axis=1))

    small = img_a.resize((IN_SIZE, IN_SIZE), Image.BILINEAR)
    x = np.asarray(small).astype(np.float32)
    b, cc = aug["bright"], aug["contrast"]
    x = np.clip((x * b - 128.0) * cc + 128.0, 0, 255)
    x = (x - IMG_MEAN) / IMG_STD
    xt = torch.from_numpy(np.ascontiguousarray(x.transpose(2, 0, 1)))

    pseudo_s = np.asarray(pseudo_a.resize((IN_SIZE, IN_SIZE), Image.NEAREST),
                          dtype=np.int64)
    yt = torch.from_numpy(pseudo_s)

    # rasterize teeth polygons to 512 mask, overwrite pseudo teeth pixels
    tm = Image.new("L", (IN_SIZE, IN_SIZE), 0)
    d = ImageDraw.Draw(tm)
    k = IN_SIZE / FULL
    for pts in polys:
        d.polygon([tuple(p * k) for p in pts], fill=1)
    teeth = np.asarray(tm, dtype=bool)
    y_np = yt.numpy()
    y_np[teeth] = TEETH
    return xt.float(), torch.from_numpy(y_np)


def get_model():
    print(f"loading base model {BASE_PT}", flush=True)
    return torch.load(BASE_PT, map_location="cpu", weights_only=False)


def freeze_backbone(model):
    frozen, total = 0, 0
    for name, p in model.named_parameters():
        total += 1
        if name.startswith("backbone/"):
            p.requires_grad = False
            frozen += 1
        else:
            p.requires_grad = True
    n_params = sum(p.numel() for p in model.parameters() if p.requires_grad)
    print(f"froze {frozen}/{total} param tensors (backbone/); "
          f"trainable (neck+scale_heads+conv_seg): {n_params/1e6:.2f}M", flush=True)


def prep_image(img):
    small = img.resize((IN_SIZE, IN_SIZE), Image.BILINEAR)
    x = np.asarray(small).astype(np.float32)
    x = (x - IMG_MEAN) / IMG_STD
    return torch.from_numpy(np.ascontiguousarray(x.transpose(2, 0, 1)[None])).float()


@torch.no_grad()
def eval_fold(model, fold):
    """Held-out teeth IoU over a fold (no grads)."""
    model.eval()
    ious = []
    for n in FOLD_RANGES[fold]:
        img = Image.open(os.path.join(IMG_DIR, stem(n) + ".jpg")).convert("RGB")
        W, H = img.size
        out = model(prep_image(img))
        seg = out.argmax(1)[0].numpy().astype(np.uint8)
        teeth = (seg == TEETH).astype(np.uint8)
        teeth_full = np.asarray(
            Image.fromarray(teeth * 255).resize((W, H), Image.NEAREST)) > 127
        iou = compute_iou(teeth_full.astype(np.uint8), load_label(n))
        ious.append(iou)
    model.train()
    return sum(ious) / len(ious), ious


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--fold", required=True, choices=["A", "B"],
                    help="which fold to TRAIN on (eval runs on the other)")
    ap.add_argument("--epochs", type=int, default=20)
    ap.add_argument("--batch", type=int, default=2)
    ap.add_argument("--lr", type=float, default=1e-4)
    ap.add_argument("--teeth-weight", type=float, default=4.0)
    ap.add_argument("--probe", type=int, default=0, help="time N steps then exit")
    ap.add_argument("--seed", type=int, default=7)
    args = ap.parse_args()

    torch.set_num_threads(2)
    torch.set_num_interop_threads(2)
    rng = random.Random(args.seed)
    np.random.seed(args.seed)

    train_fold, test_fold = args.fold, ("B" if args.fold == "A" else "A")
    train_ns = list(FOLD_RANGES[train_fold])
    print(f"WP-00k CV: train fold {train_fold} ({len(train_ns)} faces), "
          f"held-out eval fold {test_fold}", flush=True)

    model = get_model()
    model.train()
    freeze_backbone(model)

    # self-distillation targets: base-model argmax on clean images (1600)
    pseudo = {}
    print("computing base-model pseudo-masks (self-distillation targets)...", flush=True)
    with torch.no_grad():
        for n in train_ns:
            img = Image.open(os.path.join(IMG_DIR, stem(n) + ".jpg")).convert("RGB")
            out = model(prep_image(img))
            seg = out.argmax(1)[0].numpy().astype(np.uint8)
            pseudo[n] = Image.fromarray(seg, mode="L")
    print("pseudo-masks ready", flush=True)

    opt = torch.optim.AdamW(
        [p for p in model.parameters() if p.requires_grad], lr=args.lr)
    ce = nn.CrossEntropyLoss(
        weight=torch.tensor([1.0] * N_CLASSES).scatter_(
            0, torch.tensor([TEETH]), args.teeth_weight))

    def step(xb, yb):
        opt.zero_grad()
        out = model(xb)
        logits = out[0] if isinstance(out, (list, tuple)) else out
        if logits.shape[-2:] != (IN_SIZE, IN_SIZE):
            logits = F.interpolate(logits, size=(IN_SIZE, IN_SIZE),
                                   mode="bilinear", align_corners=False)
        loss = ce(logits, yb) + 0.5 * dice_loss_teeth(logits, yb)
        loss.backward()
        opt.step()
        return loss.item()

    def batch():
        ns = rng.sample(train_ns, args.batch)
        xs, ys = [], []
        for n in ns:
            img = Image.open(os.path.join(IMG_DIR, stem(n) + ".jpg")).convert("RGB")
            x, y = apply_aug(img, pseudo[n], load_label(n), sample_aug(rng))
            xs.append(x)
            ys.append(y)
        return torch.stack(xs), torch.stack(ys)

    if args.probe:
        print(f"probe: {args.probe} steps ...", flush=True)
        ts = []
        for i in range(args.probe):
            xb, yb = batch()
            t0 = time.time()
            loss = step(xb, yb)
            dt = time.time() - t0
            ts.append(dt)
            print(f"  step {i+1}: {dt:.1f}s loss={loss:.4f}", flush=True)
        med = sorted(ts)[len(ts) // 2]
        steps_per_epoch = math.ceil(len(train_ns) / args.batch)
        epoch_min = med * steps_per_epoch / 60
        print(f"median step {med:.1f}s | {steps_per_epoch} steps/epoch | "
              f"~{epoch_min:.1f} min/epoch -> ~{epoch_min*args.epochs/60:.2f}h for "
              f"{args.epochs} epochs", flush=True)
        return

    # base-model zero-shot sanity check on both folds (torch == ONNX?)
    baseA, _ = eval_fold(model, "A")
    baseB, _ = eval_fold(model, "B")
    print(f"zero-shot (torch base) fold A mean={baseA:.4f}, fold B mean={baseB:.4f}",
          flush=True)

    os.makedirs(CKPT_DIR, exist_ok=True)
    curve = [{"epoch": 0, "heldout_mean": eval_fold(model, test_fold)[0],
              "note": "base"}]
    print(f"ep 0 (base) held-out fold {test_fold} mean={curve[0]['heldout_mean']:.4f}",
          flush=True)

    t_start = time.time()
    step_i = 0
    for ep in range(1, args.epochs + 1):
        rng.shuffle(train_ns)
        for i in range(0, len(train_ns), args.batch):
            xb, yb = batch()
            loss = step(xb, yb)
            step_i += 1
        ckpt = os.path.join(CKPT_DIR, f"cv_fold{train_fold}_ep{ep}.pt")
        torch.save(model.state_dict(), ckpt)
        log = {"epoch": ep, "loss": round(loss, 4),
               "ckpt": os.path.basename(ckpt),
               "elapsed_min": round((time.time() - t_start) / 60, 1)}
        if ep % 2 == 0:
            mean, _ = eval_fold(model, test_fold)
            log["heldout_mean"] = round(mean, 4)
            print(f"ep {ep}/{args.epochs} loss={loss:.4f} held-out fold "
                  f"{test_fold} mean={mean:.4f} elapsed={log['elapsed_min']}min "
                  f"-> {os.path.basename(ckpt)}", flush=True)
        else:
            print(f"ep {ep}/{args.epochs} loss={loss:.4f} elapsed={log['elapsed_min']}min",
                  flush=True)
        curve.append(log)
    curve_path = os.path.join(CKPT_DIR, f"cv_fold{train_fold}_curve.json")
    with open(curve_path, "w") as f:
        json.dump(curve, f, indent=2)
    print(f"done. curve -> {curve_path}", flush=True)


if __name__ == "__main__":
    main()
