#!/usr/bin/env python3
"""EasyPortrait face-parsing ONNX test on the RTX 4050 (or CPU).

What this answers: the free, private, local control — the only off-the-shelf
face model with an explicit TEETH class. Runs via ONNX Runtime; no HF token,
no gating, no weights licence to click through.

Model: sadzip/EasyPortrait-ONNX (community-validated exports; argmax output
matches the original PyTorch checkpoints). Default segformer_b0_fp_512:
8 classes [background, skin, left brow, right brow, left eye, right eye,
lips, teeth] -> teeth = class 7. Preprocessing per the repo manifest:
RGB -> BGR, mean/std normalize, NCHW float32, square input.

Install: pip install onnxruntime-gpu   (or onnxruntime for CPU-only)

Output: out/easyportrait/<stem>_mask.png, <stem>_overlay.png, summary.jsonl.
"""
import argparse
import json
import os
import sys
import urllib.request

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from eval_common import load_label_mask, iou, save_mask, save_overlay, iter_images

HF_REPO = "https://huggingface.co/sadzip/EasyPortrait-ONNX/resolve/main"
MEAN = np.array([143.55267075, 132.96705975, 126.94924335], dtype=np.float32)  # BGR order
STD = np.array([60.2625333, 60.32740275, 59.30988645], dtype=np.float32)
TEETH_CLASS = 7


def ensure_model(path, model_file):
    if os.path.exists(path):
        return path
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    url = f"{HF_REPO}/{model_file}"
    print(f"Downloading {model_file} ...", flush=True)
    urllib.request.urlretrieve(url, path)
    return path


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--images", default="../eval/images")
    ap.add_argument("--labels", default="../eval/labels")
    ap.add_argument("--out", default="out/easyportrait")
    ap.add_argument("--model-file", default="fpn_resnet50_fp_512.onnx",
                    help="verified working: fpn_resnet50_fp_512.onnx from sadzip/EasyPortrait-ONNX "
                         "(8-class; teeth=class 7; measured mean IoU 0.615 on 16 synthetic faces, "
                         "onnxruntime CPU). Any other *_fp.onnx 8-class export should also work.")
    ap.add_argument("--model-path", default="models",
                    help="local dir to cache the ONNX file")
    ap.add_argument("--input-size", type=int, default=512,
                    help="square model input (match the filename suffix)")
    args = ap.parse_args()

    import onnxruntime as ort
    model_path = ensure_model(os.path.join(args.model_path, args.model_file),
                              args.model_file)
    providers = ["CUDAExecutionProvider", "CPUExecutionProvider"]
    try:
        sess = ort.InferenceSession(model_path, providers=providers)
    except Exception:
        sess = ort.InferenceSession(model_path, providers=["CPUExecutionProvider"])
    print("ONNX providers:", sess.get_providers(), flush=True)
    input_name = sess.get_inputs()[0].name

    os.makedirs(args.out, exist_ok=True)
    ious = []
    with open(os.path.join(args.out, "summary.jsonl"), "w") as sj:
        for fname in iter_images(args.images):
            stem = os.path.splitext(fname)[0]
            img_path = os.path.join(args.images, fname)
            pil = Image.open(img_path).convert("RGB")
            W, H = pil.size

            small = pil.resize((args.input_size, args.input_size), Image.BILINEAR)
            arr = np.asarray(small).astype(np.float32)          # RGB
            arr = arr[:, :, ::-1]                               # -> BGR
            arr = (arr - MEAN) / STD
            x = arr.transpose(2, 0, 1)[None, ...]               # NCHW

            logits = sess.run(None, {input_name: x})[0]        # (1, C, S, S)
            if logits.shape[1] != 8:
                raise SystemExit(
                    f"{args.model_file} has {logits.shape[1]} classes, expected 8. "
                    "Use an 8-class *_fp.onnx (bisenet_fp.onnx has 19).")
            cls = logits[0].argmax(axis=0)
            pred = Image.fromarray((cls == TEETH_CLASS).astype(np.uint8) * 255)
            pred = pred.resize((W, H), Image.NEAREST)
            pred = np.asarray(pred) > 127

            save_mask(pred, os.path.join(args.out, f"{stem}_mask.png"))
            save_overlay(img_path, pred, os.path.join(args.out, f"{stem}_overlay.png"))

            rec = {"image": fname, "model": args.model_file,
                   "mask_area_ratio": float(pred.mean())}
            lab = os.path.join(args.labels, stem + ".json")
            if os.path.exists(lab):
                gt = load_label_mask(lab)
                if gt is not None:
                    rec["iou"] = iou(pred, gt)
                    ious.append(rec["iou"])
            sj.write(json.dumps(rec) + "\n")
            print(f"{fname}: area={rec['mask_area_ratio']:.4f}"
                  + (f" IoU={rec.get('iou', float('nan')):.3f}" if "iou" in rec else ""),
                  flush=True)

    if ious:
        print(f"\nmean IoU over {len(ious)} photos: {sum(ious)/len(ious):.3f} (bar: 0.88)")


if __name__ == "__main__":
    main()
