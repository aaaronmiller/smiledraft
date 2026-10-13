#!/usr/bin/env python3
"""SAM 3 text-prompt teeth segmentation on a 6GB GPU (RTX 4050).

What this answers: how far does a single text prompt ("teeth") get on real
photos with zero boxes/points? SAM 3 is an *instance* segmenter, so it
returns one mask per detected tooth instance; we union them for the
whitening mask and report per-tooth scores as a bonus.

Setup (once):
  git clone https://github.com/facebookresearch/sam3.git
  pip install -e sam3                       # official Meta inference code
  hf auth login                             # token with Read access
  # then accept the custom SAM license at https://huggingface.co/facebook/sam3
  # (gated repo; no download until you click through)

VRAM: sam3.pt is ~3.2GB (fp32 weights). torch.compile is OFF by default in
this script (no compile-time memory spike). Single-image inference should
peak around 4-5GB. If you OOM, retry with --amp and close other GPU apps;
last resort is --device cpu (slow, but works).

Output: out/sam3/<stem>_union.png, <stem>_overlay.png, <stem>_instances.png,
and a JSONL summary with per-photo IoU where a label exists.
"""
import argparse
import json
import os
import sys

import numpy as np
import torch
from contextlib import ExitStack, nullcontext
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from eval_common import (load_label_mask, iou, save_mask, save_overlay,
                         peak_vram_gb, iter_images)

from sam3.model_builder import build_sam3_image_model
from sam3.model.sam3_image_processor import Sam3Processor


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--images", default="../eval/images",
                    help="photo directory (default: the synthetic eval set)")
    ap.add_argument("--labels", default="../eval/labels",
                    help="agent-produced label dir for IoU (optional)")
    ap.add_argument("--out", default="out/sam3")
    ap.add_argument("--prompt", default="teeth",
                    help="text prompt; try 'teeth', 'upper teeth,lower teeth', 'open smile teeth'")
    ap.add_argument("--threshold", type=float, default=0.5,
                    help="confidence threshold for keeping instances")
    ap.add_argument("--checkpoint", default=None,
                    help="local sam3.pt path (skips the gated HF download)")
    ap.add_argument("--amp", action=argparse.BooleanOptionalAction, default=True,
                    help="fp16 autocast for inference (default on)")
    ap.add_argument("--device", default="cuda")
    args = ap.parse_args()

    device = args.device if torch.cuda.is_available() or args.device == "cpu" else "cpu"
    print(f"Loading SAM 3 (device={device}, amp={args.amp}) ...", flush=True)
    model = build_sam3_image_model(device=device, checkpoint_path=args.checkpoint)
    processor = Sam3Processor(model, device=device,
                              confidence_threshold=args.threshold)

    os.makedirs(args.out, exist_ok=True)
    summary_path = os.path.join(args.out, "summary.jsonl")
    ious = []
    with open(summary_path, "w") as sj:
        for fname in iter_images(args.images):
            stem = os.path.splitext(fname)[0]
            img_path = os.path.join(args.images, fname)
            pil = Image.open(img_path).convert("RGB")
            W, H = pil.size

            state = processor.set_image(pil)
            amp_ctx = torch.autocast("cuda", dtype=torch.float16) if (args.amp and device == "cuda") else nullcontext()
            with ExitStack() as stack:
                stack.enter_context(amp_ctx)
                out = processor.set_text_prompt(state=state, prompt=args.prompt)

            masks = out["masks"]          # (N, 1, H, W) bool at original size
            scores = out["scores"].detach().cpu().numpy()
            boxes = out["boxes"].detach().cpu().numpy()
            n = masks.shape[0]
            union = masks.squeeze(1).any(dim=0).cpu().numpy() if n else np.zeros((H, W), bool)

            save_mask(union, os.path.join(args.out, f"{stem}_union.png"))
            save_overlay(img_path, union, os.path.join(args.out, f"{stem}_overlay.png"))
            if n:
                canvas = np.zeros((H, W, 3), dtype=np.uint8)
                rng = np.random.default_rng(7)
                for m in masks.squeeze(1).cpu().numpy():
                    canvas[m] = rng.integers(60, 255, 3)
                Image.fromarray(canvas).save(os.path.join(args.out, f"{stem}_instances.png"))

            rec = {"image": fname, "prompt": args.prompt, "n_instances": int(n),
                   "mean_score": float(scores.mean()) if n else 0.0,
                   "scores": [float(s) for s in scores],
                   "boxes": boxes.tolist(),
                   "union_area_ratio": float(union.mean()),
                   "peak_vram_gb": peak_vram_gb()}
            lab = os.path.join(args.labels, stem + ".json")
            if os.path.exists(lab):
                gt = load_label_mask(lab)
                if gt is not None:
                    rec["iou"] = iou(union, gt)
                    ious.append(rec["iou"])
            sj.write(json.dumps(rec) + "\n")
            print(f"{fname}: instances={n} mean_score={rec['mean_score']:.3f}"
                  + (f" IoU={rec.get('iou', float('nan')):.3f}" if "iou" in rec else "")
                  + f" vram={rec['peak_vram_gb']}GB", flush=True)

    if ious:
        print(f"\nmean IoU over {len(ious)} labelled photos: {sum(ious)/len(ious):.3f} "
              f"(bar: 0.88) — summary in {summary_path}")


if __name__ == "__main__":
    main()
