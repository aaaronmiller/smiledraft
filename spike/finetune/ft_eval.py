"""WP-00d eval: finetuned EasyPortrait teeth IoU on 16 synthetic faces, via torch.

Same metric/preprocessing as spike/eval/easyportrait-run.py (IoU vs
agent-traced polygons). Writes eval/report.json with spike='wp-00d'.
Runs the torch checkpoint directly (the ONNX export path hits dynamo
limitations with onnx2torch graphs; torch inference was verified to match
the ONNX to 100% argmax agreement).
"""
import json
import os
import sys
import time

REPO = "/home/hatch/workspace/repos/smiledraft"
FINETUNE = os.path.join(REPO, "spike", "finetune")
sys.path.insert(0, FINETUNE)

import numpy as np
from PIL import Image
import torch

from ft_train import get_model, IMG_MEAN, IMG_STD, IN_SIZE  # noqa: E402

IMG_DIR = os.path.join(REPO, "eval", "images")
LBL_DIR = os.path.join(REPO, "eval", "labels")
TEETH = 7


def compute_iou(pred_mask: np.ndarray, label: dict) -> float:
    """Port of run.ts computeIou (same as easyportrait-run.py)."""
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


def main():
    ckpt = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        REPO, "eval", "models", "easyportrait_ft_final.pt")
    print(f"loading model + {ckpt}", flush=True)
    model = get_model()
    state = torch.load(ckpt, map_location="cpu", weights_only=True)
    model.load_state_dict(state, strict=True)
    model.eval()
    torch.set_num_threads(2)

    images = sorted(f for f in os.listdir(IMG_DIR) if f.endswith(".jpg"))
    # only eval images that have labels (other agents may add unlabelled images)
    images = [im for im in images
              if os.path.exists(os.path.join(LBL_DIR, im.replace(".jpg", ".json")))]
    print(f"{len(images)} labelled images", flush=True)
    per_photo = []
    for image in images:
        img = Image.open(os.path.join(IMG_DIR, image)).convert("RGB")
        W, H = img.size
        small = img.resize((IN_SIZE, IN_SIZE), Image.BILINEAR)
        x = np.asarray(small).astype(np.float32)
        x = (x - IMG_MEAN) / IMG_STD
        xt = torch.from_numpy(np.ascontiguousarray(x.transpose(2, 0, 1)[None]))
        t0 = time.time()
        with torch.no_grad():
            out = model(xt)
        if isinstance(out, (list, tuple)):
            out = out[0]
        infer_ms = (time.time() - t0) * 1000
        seg = out.argmax(1)[0].numpy().astype(np.uint8)
        teeth = (seg == TEETH).astype(np.uint8)
        teeth_full = np.asarray(
            Image.fromarray(teeth * 255).resize((W, H), Image.NEAREST)) > 127
        teeth_px = int(teeth_full.sum())
        label_path = os.path.join(LBL_DIR, image.replace(".jpg", ".json"))
        iou = None
        if os.path.exists(label_path):
            with open(label_path) as f:
                label = json.load(f)
            iou = compute_iou(teeth_full.astype(np.uint8), label)
        per_photo.append({"image": image, "ok": True, "iou": iou,
                          "teethPx": teeth_px,
                          "timings": {"inferMs": infer_ms}})
        iou_str = f"{iou:.3f}" if iou is not None else "no label"
        print(f"  {image}: iou={iou_str} teethPx={teeth_px} infer={infer_ms:.0f}ms",
              flush=True)

    ious = [p["iou"] for p in per_photo if p["iou"] is not None]
    mean_iou = sum(ious) / len(ious) if ious else None

    rpt_path = os.path.join(REPO, "eval", "report-wp-00d.json")
    # NOTE: writes to wp-00d-specific file to avoid clobbering other agents' shared report.json

    report = {
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime()),
        "spike": "wp-00d",
        "note": "Synthetic faces + agent-produced labels: IoU is a self-consistency signal, NOT a real accuracy claim. The 0.88-on-30-real-photos gate must be re-run by the owner with real fixtures.",
        "environment": "torch 2.14.1 CPU (Python) on 2-vCPU VM, no GPU. Model = onnx2torch conversion of verified fpn_resnet50_fp_512.onnx (100% argmax agreement), finetuned.",
        "easyportrait": {
            "model": f"WP-00d finetune from {os.path.basename(ckpt)}: FPN+ResNet50 face parsing, EasyPortrait v1 teeth-heavy subset, weighted CE (teeth x4) + teeth Dice, AdamW",
            "classes": ["background", "skin", "left brow", "right brow",
                        "left eye", "right eye", "lips", "teeth"],
            "teethClass": 7,
            "preprocess": "PIL BILINEAR resize to 512x512 (square), RGB, (x-mean)/std with EasyPortrait means/stds, NCHW float32; argmax over 8 classes; teeth mask resized to full res with NEAREST",
            "license": "CC BY-SA 4.0 variant (upstream easyportrait) — private experiment use",
        },
        "nPhotos": len(per_photo),
        "meanIou": mean_iou,
        "perPhoto": per_photo,
        "pairs": [],
    }
    with open(rpt_path, "w") as f:
        json.dump(report, f, indent=2)
    print(f"\nmean IoU: {mean_iou:.4f} over {len(ious)} labelled photos", flush=True)
    print("eval/report.json written (spike=wp-00d)", flush=True)


if __name__ == "__main__":
    main()
