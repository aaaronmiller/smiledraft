"""Shared helpers for the RTX-4050 GPU test scripts.

Label format: eval/labels/<stem>.json with `teeth: [{arch, points: [[x,y],...]}]`
in the ORIGINAL image pixel coordinates. All predicted masks are compared at
the original image resolution.
"""
import os
import numpy as np
from PIL import Image, ImageDraw


def load_label_mask(label_path):
    """Rasterize agent-produced label polygons -> (H, W) bool array, or None."""
    import json
    with open(label_path) as f:
        lab = json.load(f)
    w, h = lab["width"], lab["height"]
    mask = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(mask)
    for arch in lab.get("teeth", []):
        pts = arch.get("points") or []
        if len(pts) >= 3:
            d.polygon([tuple(p) for p in pts], fill=255)
    arr = np.asarray(mask) > 127
    return arr if arr.any() else None


def iou(a, b):
    a = a.astype(bool); b = b.astype(bool)
    inter = np.logical_and(a, b).sum()
    union = np.logical_or(a, b).sum()
    return float(inter / union) if union else 0.0


def label_bbox(label_path, dilate=0):
    """Tight bbox of the label teeth region -> (x0, y0, x1, y1), or None."""
    import json
    with open(label_path) as f:
        lab = json.load(f)
    xs, ys = [], []
    for arch in lab.get("teeth", []):
        for p in arch.get("points") or []:
            xs.append(p[0]); ys.append(p[1])
    if not xs:
        return None
    w, h = lab["width"], lab["height"]
    return (max(0, int(min(xs)) - dilate), max(0, int(min(ys)) - dilate),
            min(w, int(max(xs)) + dilate), min(h, int(max(ys)) + dilate))


def mask_bbox(mask, dilate=0):
    """Tight bbox of foreground -> (x0, y0, x1, y1), or None."""
    ys, xs = np.nonzero(mask.astype(bool))
    if len(xs) == 0:
        return None
    h, w = mask.shape
    return (max(0, int(xs.min()) - dilate), max(0, int(ys.min()) - dilate),
            min(w, int(xs.max()) + dilate), min(h, int(ys.max()) + dilate))


def save_mask(mask, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    Image.fromarray((mask.astype(bool) * 255).astype(np.uint8)).save(path)


def save_overlay(image_path, mask, path, color=(255, 60, 60), alpha=0.45):
    """Original photo with the predicted mask tinted over it (eyeball check)."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img = Image.open(image_path).convert("RGB")
    m = Image.fromarray((mask.astype(bool) * 255).astype(np.uint8)).resize(img.size, Image.NEAREST)
    tint = Image.new("RGB", img.size, color)
    img.paste(Image.blend(img, tint, alpha), (0, 0), m)
    img.save(path)


def peak_vram_gb():
    try:
        import torch
        if torch.cuda.is_available():
            return round(torch.cuda.max_memory_allocated() / 1e9, 2)
    except Exception:
        pass
    return None


def iter_images(images_dir, exts=(".jpg", ".jpeg", ".png", ".webp")):
    return sorted(f for f in os.listdir(images_dir)
                 if os.path.splitext(f)[1].lower() in exts)
