"""WP-00g follow-up diagnostics: which part of TTA hurts, and does a wider crop survive?
Variants:
  tta-flip  - full frame, horizontal-flip only (2 views), logits averaged
  roi-wide  - mouth ROI with pad 1.0 (side = 3x mouthW, keeps nose/eyes context)
Appends to eval/report.json (spike wp-00g): perPhoto[].variants + means.
"""
import sys, os, json, time, math
sys.path.insert(0, '/home/hatch/.pydeps')
import numpy as np
from PIL import Image
import onnxruntime as ort

REPO = '/home/hatch/workspace/repos/smiledraft'
exec(open(os.path.join(REPO, 'spike', 'eval', 'easyportrait-wp00g.py')).read().split('def main():')[0])

model = Model()
print('model loaded')

images = sorted(f for f in os.listdir(IMG_DIR)
                if f.endswith('.jpg') and os.path.exists(os.path.join(LBL_DIR, f.replace('.jpg', '.json'))))

rpt_path = os.path.join(REPO, 'eval', 'report.json')
with open(rpt_path) as f:
    report = json.load(f)
per_photo = {p['image']: p for p in report['perPhoto']}

for image in images:
    t0 = time.time()
    img = Image.open(os.path.join(IMG_DIR, image)).convert('RGB')
    W, H = img.size
    label = json.load(open(os.path.join(LBL_DIR, image.replace('.jpg', '.json'))))
    lm = json.load(open(os.path.join(LM_DIR, image.replace('.jpg', '.json'))))['landmarks']
    p = per_photo[image]

    # tta-flip: full frame, flip only
    lg1 = model.logits(img)
    lg2 = model.logits(img.transpose(Image.FLIP_LEFT_RIGHT))[:, :, ::-1]
    seg = ((lg1 + lg2) / 2).argmax(axis=0).astype(np.uint8)
    m = np.asarray(Image.fromarray(((seg == TEETH).astype(np.uint8)) * 255).resize((W, H), Image.NEAREST)) > 127
    p['variants']['tta-flip'] = {'iou': compute_iou(m.astype(np.uint8), label), 'teethPx': int(m.sum())}

    # roi-wide: pad 1.0 -> side = 3 * mouthW
    p78, p308 = lm[78], lm[308]
    mouth_w = math.hypot(p308['x'] - p78['x'], p308['y'] - p78['y'])
    cx, cy = (p78['x'] + p308['x']) / 2, (p78['y'] + p308['y']) / 2
    side = int(math.ceil(mouth_w * 3.0))
    x0 = max(0, min(W - side, int(round(cx - side / 2))))
    y0 = max(0, min(H - side, int(round(cy - side / 2))))
    lg = model.logits(img.crop((x0, y0, x0 + side, y0 + side)))
    seg = lg.argmax(axis=0).astype(np.uint8)
    back = np.asarray(Image.fromarray((seg == TEETH).astype(np.uint8) * 255).resize((side, side), Image.NEAREST)) > 127
    full = np.zeros((H, W), dtype=bool)
    full[y0:y0 + side, x0:x0 + side] = back
    p['variants']['roi-wide'] = {'iou': compute_iou(full.astype(np.uint8), label), 'teethPx': int(full.sum()),
                                 'roiSide': side}
    v = p['variants']
    print(f"  {image}: tta-flip={v['tta-flip']['iou']:.3f} roi-wide={v['roi-wide']['iou']:.3f} ({time.time()-t0:.1f}s)")

print(f'total ONNX runs: {model.runs}')

def mean(key):
    vals = [p['variants'][key]['iou'] for p in report['perPhoto']]
    return sum(vals) / len(vals)

ref = 0.615
for k in ('tta-flip', 'roi-wide'):
    m = mean(k)
    report['means'][k] = {'meanIou': m, 'deltaVsRef': m - ref,
                          'deltaVsRerun': m - report['means']['baseline']['meanIou']}
report['variants']['tta-flip'] = 'full frame; horizontal flip only (2 views); logits averaged, then argmax'
report['variants']['roi-wide'] = 'mouth ROI with pad 1.0 (side=3x mouthW, keeps nose/eyes context) -> 512 -> paste back'
with open(rpt_path, 'w') as f:
    json.dump(report, f, indent=2)
print('\nmeans vs ref 0.615:')
for k in ('baseline', 'roi', 'tta', 'combined', 'tta-flip', 'roi-wide'):
    m = report['means'][k]['meanIou']
    print(f"  {k:9s} {m:.4f}  (delta {m-ref:+.4f})")
