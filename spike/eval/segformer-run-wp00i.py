"""WP-00i eval: EasyPortrait authors' released SegFormer-B0 @1024 checkpoint, ZERO-SHOT.

Checkpoint: segformer-fp-1024.pth (14.9 MB nominal, face-parsing variant, 8 classes)
from the oneuni01/easyportrait downloads table (authors' teeth IoU 85.42 @1024 on
THEIR test set, arXiv 2304.13509 Table 2 reports 83.2/74.09-class numbers).

Same metric/driver pattern as spike/eval/easyportrait-run-wp00e.py:
  - teeth = class 7 of (background, skin, left brow, right brow, left eye, right eye, lips, teeth)
  - PIL BILINEAR resize to square IN_SIZE, RGB (x-mean)/std with EasyPortrait's own
    means/stds (confirmed against the authors' mmseg config img_norm_cfg),
  - argmax over 8 classes; teeth mask resized to full res with NEAREST,
  - IoU ported from run.ts computeIou (same function as the wp-00e driver).

Inference-only, no training. Model file lives in git-ignored eval/models/.
Writes eval/report.json with spike='wp-00i' (backs up previous report first).

Run: python3 spike/eval/segformer-run-wp00i.py   (from repo root)
"""
import sys, os, json, time
sys.path.insert(0, '/home/hatch/.pydeps')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
import torch
from mmseg_segformer import SegformerFP

REPO = '/home/hatch/workspace/repos/smiledraft-wp00i'
MODEL = os.path.join(REPO, 'eval', 'models', 'segformer-fp-1024.pth')
IMG_DIR = os.path.join(REPO, 'eval', 'images')
LBL_DIR = os.path.join(REPO, 'eval', 'labels')

IMG_MEAN = np.array([143.55267075, 132.96705975, 126.94924335], dtype=np.float32)
IMG_STD = np.array([60.2625333, 60.32740275, 59.30988645], dtype=np.float32)
TEETH = 7  # class index in EasyPortrait face parsing: 0 bg,1 skin,2 lbrow,3 rbrow,4 leye,5 reye,6 lips,7 teeth
IN_SIZE = 1024


def compute_iou(pred_mask: np.ndarray, label: dict) -> float:
    """pred_mask: HxW uint8 binary at full label resolution. Port of run.ts computeIou."""
    h, w = pred_mask.shape
    lw, lh = label['width'], label['height']
    sx, sy = w / lw, h / lh
    mask = np.zeros((h, w), dtype=np.uint8)
    for t in label['teeth']:
        pts = np.array(t['points'], dtype=np.float64)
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


def load_model():
    model = SegformerFP(num_classes=8)
    ckpt = torch.load(MODEL, map_location='cpu', weights_only=False)
    sd = ckpt.get('state_dict', ckpt)
    model_keys = set(model.state_dict().keys())
    sd_keys = set(sd.keys())
    missing = sorted(model_keys - sd_keys)
    unexpected = sorted(sd_keys - model_keys)
    print(f'  checkpoint meta epoch: {ckpt.get("meta", {}).get("epoch")}, keys={len(sd)}')
    print(f'  missing from checkpoint: {missing if missing else "none"}')
    print(f'  unexpected in checkpoint: {unexpected[:8] if unexpected else "none"}'
          + (f' (+{len(unexpected)-8} more)' if len(unexpected) > 8 else ''))
    if missing or unexpected:
        raise RuntimeError('state-dict key mismatch; refusing to run on a partially-loaded model')
    model.load_state_dict(sd, strict=True)
    model.eval()
    return model


def main():
    print('loading checkpoint:', MODEL)
    model = load_model()
    print('model loaded ok (all keys matched)')

    images = sorted(f for f in os.listdir(IMG_DIR) if f.endswith('.jpg'))
    print(f'{len(images)} images')
    per_photo = []
    for image in images:
        t0 = time.time()
        try:
            img = Image.open(os.path.join(IMG_DIR, image)).convert('RGB')
            W, H = img.size
            small = img.resize((IN_SIZE, IN_SIZE), Image.BILINEAR)
            x = np.asarray(small).astype(np.float32)
            x = (x - IMG_MEAN) / IMG_STD
            x = np.ascontiguousarray(x.transpose(2, 0, 1)[None])
            t1 = time.time()
            with torch.no_grad():
                logits = model(torch.from_numpy(x))  # 1,8,IN_SIZE,IN_SIZE (upsampled in-graph, mmseg-style)
            t2 = time.time()
            seg = logits.argmax(dim=1)[0].numpy().astype(np.uint8)
            teeth = (seg == TEETH).astype(np.uint8)
            teeth_full = np.asarray(
                Image.fromarray(teeth * 255).resize((W, H), Image.NEAREST)
            ) > 127
            teeth_px = int(teeth_full.sum())
            label_path = os.path.join(LBL_DIR, image.replace('.jpg', '.json'))
            iou = None
            if os.path.exists(label_path):
                with open(label_path) as f:
                    label = json.load(f)
                assert label['width'] == W and label['height'] == H, 'label/image size mismatch'
                iou = compute_iou(teeth_full.astype(np.uint8), label)
            per_photo.append({
                'image': image, 'ok': True, 'iou': iou,
                'teethPx': teeth_px,
                'timings': {
                    'preMs': (t1 - t0) * 1000,
                    'inferMs': (t2 - t1) * 1000,
                    'postMs': (time.time() - t2) * 1000,
                },
            })
            print(f'  {image}: iou={iou:.3f}' if iou is not None else f'  {image}: no label',
                  f'teethPx={teeth_px} infer={(t2-t1)*1000:.0f}ms')
        except Exception as e:
            per_photo.append({'image': image, 'ok': False, 'iou': None,
                              'timings': {}, 'error': str(e)[:300]})
            print(f'  {image}: FAILED {str(e)[:200]}')

    ious = [p['iou'] for p in per_photo if p['iou'] is not None]
    old_ious = [p['iou'] for p in per_photo
                if p['iou'] is not None and int(p['image'].split('-')[1].split('.')[0]) <= 16]
    new_ious = [p['iou'] for p in per_photo
                if p['iou'] is not None and int(p['image'].split('-')[1].split('.')[0]) > 16]
    mean_iou = sum(ious) / len(ious) if ious else None
    mean_old = sum(old_ious) / len(old_ious) if old_ious else None
    mean_new = sum(new_ious) / len(new_ious) if new_ious else None

    # back up previous spike report before overwriting
    rpt_path = os.path.join(REPO, 'eval', 'report.json')
    if os.path.exists(rpt_path):
        with open(rpt_path) as f:
            prev = json.load(f)
        prev_spike = prev.get('spike', 'unknown')
        bak = os.path.join(REPO, 'eval', f'report-{prev_spike}.json')
        with open(bak, 'w') as f:
            json.dump(prev, f, indent=2)
        print(f'backed up previous report (spike={prev_spike}) -> {bak}')

    report = {
        'generatedAt': time.strftime('%Y-%m-%dT%H:%M:%S.000Z', time.gmtime()),
        'spike': 'wp-00i',
        'note': 'Synthetic faces + agent-produced labels: IoU is a self-consistency signal, NOT a real accuracy claim. The 0.88-on-30-real-photos gate must be re-run by the owner with real fixtures.',
        'environment': 'torch CPU (Python) on 2-vCPU VM, no GPU. mmsegmentation-v0.30.0-faithful SegFormer-B0 reimplementation (spike/eval/mmseg_segformer.py, pure torch, key-exact), authors\' released segformer-fp-1024.pth checkpoint, ZERO-SHOT (no training).',
        'segformer': {
            'model': 'oneuni01/easyportrait authors\' released segformer-fp-1024.pth (mmseg 0.30 SegFormer-B0, 8 classes), sha256 recorded in ledger',
            'classes': ['background', 'skin', 'left brow', 'right brow', 'left eye', 'right eye', 'lips', 'teeth'],
            'teethClass': 7,
            'preprocess': 'PIL BILINEAR resize to 1024x1024 (square), RGB, (x-mean)/std with EasyPortrait means/stds, NCHW float32; logits bilinear-upsampled to 1024, argmax over 8 classes; teeth mask resized to full res with NEAREST',
            'license': 'CC BY-SA 4.0 variant (upstream easyportrait) — private experiment use',
        },
        'nPhotos': len(per_photo),
        'meanIou': mean_iou,
        'meanIouOld16': mean_old,
        'meanIouNew16': mean_new,
        'fpnBaseline': {'old16': 0.615, 'new16': 0.477, 'all32': 0.546},
        'perPhoto': per_photo,
        'pairs': [],
    }
    with open(rpt_path, 'w') as f:
        json.dump(report, f, indent=2)
    print(f'\nmean IoU: {mean_iou:.3f} over {len(ious)} labelled photos '
          f'(old-16: {mean_old:.3f}, new-16: {mean_new:.3f})')
    print('eval/report.json written (spike=wp-00i)')


if __name__ == '__main__':
    main()
