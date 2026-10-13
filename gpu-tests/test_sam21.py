#!/usr/bin/env python3
"""SAM 2.1 (large) box-prompted teeth refinement on a 6GB GPU.

What this answers: the spec's intended refiner path — seed (or oracle) box
in, crisp mask out. 224M params, <1GB weights, Apache-2.0, ungated HF.

Box sources (--box-mode):
  label  BBox of the agent-produced label teeth region, dilated. This is an
         ORACLE test: "if our prompt were perfect, how good is SAM 2.1?" It
         separates prompt quality from model quality.
  seed   BBox of a seed-mask PNG (same stem) in --seed-dir, dilated. These are
         the colour-seed masks the TS pipeline produces; this measures the
         REAL refiner path end to end.
  manual One pixel box (x0 y0 x1 y1) applied to every image.

Install: pip install transformers (model pulls from facebook/sam2.1-hiera-large
automatically, no gating).

Output: out/sam21/<stem>_mask.png, <stem>_overlay.png, summary.jsonl with IoU.
"""
import argparse
import json
import os
import sys

import numpy as np
import torch
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from eval_common import (load_label_mask, label_bbox, mask_bbox, iou,
                         save_mask, save_overlay, peak_vram_gb, iter_images)

from transformers import Sam2Model, Sam2Processor


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--images", default="../eval/images")
    ap.add_argument("--labels", default="../eval/labels")
    ap.add_argument("--out", default="out/sam21")
    ap.add_argument("--box-mode", choices=["label", "seed", "manual"],
                    default="label")
    ap.add_argument("--seed-dir", default=None,
                    help="dir of seed-mask PNGs (same stem as photo) for --box-mode seed")
    ap.add_argument("--box", default=None,
                    help="x0,y0,x1,y1 pixels for --box-mode manual")
    ap.add_argument("--dilate", type=int, default=12,
                    help="pixels to dilate the prompt box")
    ap.add_argument("--amp", action=argparse.BooleanOptionalAction, default=True)
    args = ap.parse_args()

    manual_box = None
    if args.box_mode == "manual":
        if not args.box:
            ap.error("--box x0,y0,x1,y1 is required for --box-mode manual")
        manual_box = [int(v) for v in args.box.split(",")]

    print("Loading SAM 2.1 large (facebook/sam2.1-hiera-large) ...", flush=True)
    dtype = torch.float16 if args.amp and torch.cuda.is_available() else None
    model = Sam2Model.from_pretrained("facebook/sam2.1-hiera-large",
                                     device_map="auto",
                                     torch_dtype=dtype) if dtype else \
            Sam2Model.from_pretrained("facebook/sam2.1-hiera-large", device_map="auto")
    processor = Sam2Processor.from_pretrained("facebook/sam2.1-hiera-large")

    os.makedirs(args.out, exist_ok=True)
    ious = []
    with open(os.path.join(args.out, "summary.jsonl"), "w") as sj:
        for fname in iter_images(args.images):
            stem = os.path.splitext(fname)[0]
            img_path = os.path.join(args.images, fname)
            pil = Image.open(img_path).convert("RGB")
            W, H = pil.size

            if args.box_mode == "label":
                box = label_bbox(os.path.join(args.labels, stem + ".json"),
                                 dilate=args.dilate)
            elif args.box_mode == "seed":
                seed_path = os.path.join(args.seed_dir, stem + ".png")
                seed = np.asarray(Image.open(seed_path).convert("L")) > 127 \
                    if os.path.exists(seed_path) else None
                box = mask_bbox(seed, dilate=args.dilate) if seed is not None else None
            else:
                box = tuple(manual_box)

            if box is None:
                print(f"{fname}: no box available, skipped", flush=True)
                continue
            box = [max(0, box[0]), max(0, box[1]), min(W, box[2]), min(H, box[3])]

            inputs = processor(images=pil, input_boxes=[[box]],
                               return_tensors="pt").to(model.device)
            with torch.inference_mode():
                outputs = model(**inputs, multimask_output=False)
            masks = processor.post_process_masks(outputs.pred_masks.cpu(),
                                                 inputs["original_sizes"])
            # masks: list[batch] of (objects, H, W) at original resolution
            pred = masks[0].numpy()
            while pred.ndim > 2:
                pred = pred[0]
            pred = pred > 0.5

            save_mask(pred, os.path.join(args.out, f"{stem}_mask.png"))
            save_overlay(img_path, pred, os.path.join(args.out, f"{stem}_overlay.png"))

            rec = {"image": fname, "box": box,
                   "mask_area_ratio": float(pred.mean()),
                   "peak_vram_gb": peak_vram_gb()}
            lab = os.path.join(args.labels, stem + ".json")
            if os.path.exists(lab):
                gt = load_label_mask(lab)
                if gt is not None:
                    rec["iou"] = iou(pred, gt)
                    ious.append(rec["iou"])
            sj.write(json.dumps(rec) + "\n")
            print(f"{fname}: box={box}"
                  + (f" IoU={rec.get('iou', float('nan')):.3f}" if "iou" in rec else "")
                  + f" vram={rec['peak_vram_gb']}GB", flush=True)

    if ious:
        print(f"\nmean IoU over {len(ious)} photos ({args.box_mode} boxes): "
              f"{sum(ious)/len(ious):.3f} (bar: 0.88)")


if __name__ == "__main__":
    main()
