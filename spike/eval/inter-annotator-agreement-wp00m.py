"""WP-00m: inter-annotator agreement — second-annotator labels vs original labels.

Rasterizes both polygon sets to 1600x1600 masks and computes pixel IoU,
the same metric the eval drivers use (label rasterization -> mask IoU).
Writes per-face overlays (orig=red, annotator2=blue) for disagreement review.
"""

import json
import os
from PIL import Image, ImageDraw

REPO = '/home/hatch/workspace/repos/smiledraft-wp00m'
IMG_DIR = '/home/hatch/workspace/repos/smiledraft/eval/images'
L1 = os.path.join(REPO, 'eval', 'labels')
L2 = os.path.join(REPO, 'eval', 'labels-annotator2')
OUT = '/home/hatch/workspace/repos/smiledraft-wp00m/eval/inter-annotator-wp00m'
W = H = 1600


def mask_of(doc):
    m = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(m)
    for arch in doc['teeth']:
        pts = [tuple(p) for p in arch['points']]
        d.polygon(pts, fill=1)
    return m


def iou(m1, m2):
    b1 = m1.tobytes()
    b2 = m2.tobytes()
    inter = union = 0
    # operate on bytes directly
    for x, y in zip(b1, b2):
        a = x > 0
        b = y > 0
        if a and b:
            inter += 1
        if a or b:
            union += 1
    return inter / union if union else 1.0, inter, union


def overlay(stem, doc1, doc2):
    im = Image.open(os.path.join(IMG_DIR, f'{stem}.jpg')).convert('RGB')
    ov = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov, 'RGBA')
    for arch in doc1['teeth']:
        d.polygon([tuple(p) for p in arch['points']], outline=(255, 0, 0, 255), width=4)
    for arch in doc2['teeth']:
        d.polygon([tuple(p) for p in arch['points']], outline=(0, 120, 255, 255), width=4)
    im = Image.alpha_composite(im.convert('RGBA'), ov).convert('RGB')
    im.save(os.path.join(OUT, f'{stem}_agree.png'))
    # also a mouth-area zoom (tight bbox over union, padded)
    m = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(m)
    for doc in (doc1, doc2):
        for arch in doc['teeth']:
            d.polygon([tuple(p) for p in arch['points']], fill=1)
    bb = m.getbbox()
    if bb:
        x0, y0, x1, y1 = bb
        pad = 120
        zoom = im.crop((max(0, x0 - pad), max(0, y0 - pad), min(W, x1 + pad), min(H, y1 + pad)))
        zoom.save(os.path.join(OUT, f'{stem}_agree_zoom.png'))


def main():
    os.makedirs(OUT, exist_ok=True)
    rows = []
    for stem in sorted(os.listdir(L2)):
        if not stem.endswith('.json'):
            continue
        stem = stem[:-5]
        with open(os.path.join(L1, f'{stem}.json')) as f:
            doc1 = json.load(f)
        with open(os.path.join(L2, f'{stem}.json')) as f:
            doc2 = json.load(f)
        m1, m2 = mask_of(doc1), mask_of(doc2)
        score, inter, union = iou(m1, m2)
        a1 = sum(1 for x in m1.tobytes() if x)
        a2 = sum(1 for x in m2.tobytes() if x)
        rows.append({'face': stem, 'iou': score, 'area_orig': a1, 'area_a2': a2,
                     'area_ratio': a2 / a1 if a1 else 0})
        overlay(stem, doc1, doc2)
        print(f'{stem}: IoU={score:.4f} orig_px={a1} a2_px={a2} ratio={a2/a1 if a1 else 0:.3f}')
    mean = sum(r['iou'] for r in rows) / len(rows)
    print(f'MEAN over {len(rows)} faces: {mean:.4f}')
    with open(os.path.join(OUT, 'summary.json'), 'w') as f:
        json.dump({'rows': rows, 'mean': mean}, f, indent=2)


if __name__ == '__main__':
    main()
