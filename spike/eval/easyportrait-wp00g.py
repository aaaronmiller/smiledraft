"""WP-00g eval: cheap eval-side IoU gains on EasyPortrait FPN-ResNet50 teeth masks.

Variants (all vs the same 16 synthetic faces + agent-traced polygon labels):
  baseline  - wp-00c rerun: whole frame -> 512x512 -> model -> mask (reference 0.615)
  roi       - mouth ROI crop (MediaPipe landmarks 78/308, pad 0.35, square, native
              res) -> 512x512 -> model -> paste mask back to full frame
  tta       - full frame, test-time augmentation: zoom crops f in {1.0, 0.85, 0.7}
              x horizontal flip (6 views); average 8-class logits on the common
              grid, then argmax
  combined  - TTA applied to the mouth ROI crop, pasted back to full frame

Writes eval/report.json with spike='wp-00g' (backs up previous as report-<spike>.json).
Run: python3 spike/eval/easyportrait-wp00g.py   (repo root)
"""
import sys, os, json, time, math
sys.path.insert(0, '/home/hatch/.pydeps')
import numpy as np
from PIL import Image
import onnxruntime as ort

REPO = '/home/hatch/workspace/repos/smiledraft'
MODEL = os.path.join(REPO, 'eval', 'models', 'easyportrait-fpn-fp-512.onnx')
IMG_DIR = os.path.join(REPO, 'eval', 'images')
LBL_DIR = os.path.join(REPO, 'eval', 'labels')
LM_DIR = os.path.join(REPO, 'eval', 'landmarks')

IMG_MEAN = np.array([143.55267075, 132.96705975, 126.94924335], dtype=np.float32)
IMG_STD = np.array([60.2625333, 60.32740275, 59.30988645], dtype=np.float32)
TEETH = 7
IN_SIZE = 512
ROI_PAD = 0.35
TTA_ZOOMS = (1.0, 0.85, 0.7)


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


class Model:
    def __init__(self):
        self.sess = ort.InferenceSession(MODEL, providers=['CPUExecutionProvider'])
        self.in_name = self.sess.get_inputs()[0].name
        self.out_name = self.sess.get_outputs()[0].name
        self.runs = 0

    def preprocess(self, pil_img: Image.Image) -> np.ndarray:
        x = np.asarray(pil_img.resize((IN_SIZE, IN_SIZE), Image.BILINEAR)).astype(np.float32)
        x = (x - IMG_MEAN) / IMG_STD
        return np.ascontiguousarray(x.transpose(2, 0, 1)[None])

    def logits(self, pil_img: Image.Image) -> np.ndarray:
        """8-class logits at 512x512 for any input image (resized internally)."""
        out = self.sess.run([self.out_name], {self.in_name: self.preprocess(pil_img)})[0]
        self.runs += 1
        return out[0].astype(np.float32)  # (8, H, W)

    @staticmethod
    def resize_logits(logits: np.ndarray, size: int) -> np.ndarray:
        """BILINEAR-resize per-class logits to (8, size, size)."""
        c = logits.shape[0]
        out = np.empty((c, size, size), dtype=np.float32)
        for i in range(c):
            out[i] = np.asarray(
                Image.fromarray(logits[i], mode='F').resize((size, size), Image.BILINEAR))
        return out


def mouth_box(landmarks, W: int, H: int):
    """Square mouth ROI box (x0, y0, side) in image px, clamped into the frame."""
    p78, p308 = landmarks[78], landmarks[308]
    mouth_w = math.hypot(p308['x'] - p78['x'], p308['y'] - p78['y'])
    cx, cy = (p78['x'] + p308['x']) / 2, (p78['y'] + p308['y']) / 2
    side = int(math.ceil(mouth_w * (1 + 2 * ROI_PAD)))
    x0 = int(round(cx - side / 2))
    y0 = int(round(cy - side / 2))
    x0 = max(0, min(W - side, x0))
    y0 = max(0, min(H - side, y0))
    return x0, y0, side, mouth_w


def tta_logits(model: Model, native: Image.Image, box):
    """Average 8-class logits over zoom x flip views; box=(x0,y0,side) square in
    native-image coords. Returns (8, side, side) averaged logits."""
    x0, y0, side = box
    acc = np.zeros((8, side, side), dtype=np.float64)
    cnt = np.zeros((side, side), dtype=np.float64)
    for f in TTA_ZOOMS:
        s = max(8, int(round(side * f)))
        cx, cy = x0 + side / 2, y0 + side / 2
        zx0, zy0 = int(round(cx - s / 2)), int(round(cy - s / 2))
        crop = native.crop((zx0, zy0, zx0 + s, zy0 + s))
        for flip in (False, True):
            view = crop.transpose(Image.FLIP_LEFT_RIGHT) if flip else crop
            lg = model.logits(view)  # (8,512,512)
            if flip:
                lg = lg[:, :, ::-1]
            lg_s = Model.resize_logits(lg, s)
            ox, oy = zx0 - x0, zy0 - y0
            acc[:, oy:oy + s, ox:ox + s] += lg_s
            cnt[oy:oy + s, ox:ox + s] += 1
    return (acc / np.maximum(cnt, 1)[None]).astype(np.float32)


def main():
    model = Model()
    print('model loaded:', MODEL)

    images = sorted(f for f in os.listdir(IMG_DIR)
                    if f.endswith('.jpg') and os.path.exists(os.path.join(LBL_DIR, f.replace('.jpg', '.json'))))
    print(f'{len(images)} labelled images')

    per_photo = []
    for image in images:
        t0 = time.time()
        img = Image.open(os.path.join(IMG_DIR, image)).convert('RGB')
        W, H = img.size
        with open(os.path.join(LBL_DIR, image.replace('.jpg', '.json'))) as f:
            label = json.load(f)
        assert label['width'] == W and label['height'] == H
        with open(os.path.join(LM_DIR, image.replace('.jpg', '.json'))) as f:
            lm = json.load(f)['landmarks']
        assert lm is not None and len(lm) == 478, f'bad landmarks for {image}'
        bx0, by0, bside, mouth_w = mouth_box(lm, W, H)
        native_crop = img.crop((bx0, by0, bx0 + bside, by0 + bside))

        res = {'image': image, 'ok': True, 'mouthWpx': round(mouth_w, 1),
               'roiSide': bside, 'variants': {}}

        # 1. baseline (wp-00c rerun)
        lg = model.logits(img)
        seg = lg.argmax(axis=0).astype(np.uint8)
        teeth = (seg == TEETH).astype(np.uint8)
        base_mask = (np.asarray(Image.fromarray(teeth * 255).resize((W, H), Image.NEAREST)) > 127)
        res['variants']['baseline'] = {'iou': compute_iou(base_mask.astype(np.uint8), label),
                                       'teethPx': int(base_mask.sum())}

        # 2. ROI crop at native res -> 512 -> paste back
        lg = model.logits(native_crop)
        seg = lg.argmax(axis=0).astype(np.uint8)
        roi_teeth = (seg == TEETH).astype(np.uint8) * 255
        roi_back = np.asarray(Image.fromarray(roi_teeth).resize((bside, bside), Image.NEAREST)) > 127
        full = np.zeros((H, W), dtype=bool)
        full[by0:by0 + bside, bx0:bx0 + bside] = roi_back
        res['variants']['roi'] = {'iou': compute_iou(full.astype(np.uint8), label),
                                 'teethPx': int(full.sum())}

        # 3. TTA on full frame
        lg_avg = tta_logits(model, img, (0, 0, W))  # square: W == H == 1600
        seg = lg_avg.argmax(axis=0).astype(np.uint8)
        tta_mask = (seg == TEETH)
        res['variants']['tta'] = {'iou': compute_iou(tta_mask.astype(np.uint8), label),
                                 'teethPx': int(tta_mask.sum())}

        # 4. combined: TTA on the ROI crop, pasted back
        lg_avg = tta_logits(model, img, (bx0, by0, bside))
        seg = lg_avg.argmax(axis=0).astype(np.uint8)
        comb_back = (seg == TEETH)
        full = np.zeros((H, W), dtype=bool)
        full[by0:by0 + bside, bx0:bx0 + bside] = comb_back
        res['variants']['combined'] = {'iou': compute_iou(full.astype(np.uint8), label),
                                      'teethPx': int(full.sum())}

        per_photo.append(res)
        v = res['variants']
        print(f"  {image}: base={v['baseline']['iou']:.3f} roi={v['roi']['iou']:.3f} "
              f"tta={v['tta']['iou']:.3f} comb={v['combined']['iou']:.3f} "
              f"mouthW={mouth_w:.0f}px ({time.time()-t0:.1f}s)")
    print(f'total ONNX runs: {model.runs}')

    def mean(key):
        vals = [p['variants'][key]['iou'] for p in per_photo if p['variants'][key]['iou'] is not None]
        return sum(vals) / len(vals)

    means = {k: mean(k) for k in ('baseline', 'roi', 'tta', 'combined')}
    ref = 0.615  # wp-00c published baseline
    summary = {k: {'meanIou': means[k], 'deltaVsRef': means[k] - ref,
                   'deltaVsRerun': means[k] - means['baseline']} for k in means}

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
        'spike': 'wp-00g',
        'note': 'Synthetic faces + agent-produced labels: IoU is a self-consistency signal, NOT a real accuracy claim. The 0.88-on-30-real-photos gate must be re-run by the owner with real fixtures.',
        'environment': 'onnxruntime 1.31.0 CPU (Python) on 2-vCPU VM, no GPU. Landmarks from MediaPipe FaceLandmarker (browser, repo bundle) dumped to eval/landmarks/.',
        'reference': {'wp00cMeanIou': ref},
        'easyportrait': {
            'model': 'sadzip/EasyPortrait-ONNX fpn_resnet50_fp_512.onnx (community ONNX export of hukenovs/easyportrait FPN+ResNet50 face parsing, verified by loading + running)',
            'teethClass': 7,
            'inputNote': 'ONNX input is fixed 512x512; "native resolution" = mouth ROI cropped at native res, then resized to 512 (teeth occupy the full input instead of a sliver)',
            'license': 'CC BY-SA 4.0 variant (upstream easyportrait) — private experiment use',
        },
        'variants': {
            'baseline': 'wp-00c rerun: whole frame -> 512x512, argmax, NEAREST upsample',
            'roi': 'mouth ROI (landmarks 78/308, pad 0.35, square, clamped) cropped at native res -> 512x512 -> argmax -> paste into full frame',
            'tta': 'full frame; zoom crops {1.0, 0.85, 0.7} x h-flip (6 views); 8-class logits averaged on common grid, then argmax',
            'combined': 'TTA (same 6 views) applied to the mouth ROI crop, pasted back to full frame',
        },
        'nPhotos': len(per_photo),
        'means': summary,
        'perPhoto': per_photo,
        'pairs': [],
    }
    with open(rpt_path, 'w') as f:
        json.dump(report, f, indent=2)
    print('\nmeans vs ref 0.615:')
    for k in ('baseline', 'roi', 'tta', 'combined'):
        print(f"  {k:9s} {means[k]:.4f}  (delta {means[k]-ref:+.4f})")
    print('eval/report.json written (spike=wp-00g)')


if __name__ == '__main__':
    main()
