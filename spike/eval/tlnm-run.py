"""WP-00l eval: TLNM Mask R-CNN (Nedaei et al., Univ. of Oulu, arXiv 2608.06275)
teeth-mask mean IoU on 32 synthetic faces with agent-traced labels.

TLNM is MIT-licensed inference code (github.com/h4ppy0wl/teeth_localization_and_numbering):
custom Mask R-CNN (ResNet50) trained on 1,272 dentist-annotated NATURAL smartphone
oral-cavity photos (no retractors, unconstrained capture). We run the model directly
(skip the FastAPI layer), union per-tooth instance masks to a single teeth-mass mask,
and score with the SAME IoU metric as easyportrait-run.py (port of run.ts computeIou).
Their published AP50 (0.818 internal / 0.901 external) is detection-style, NOT teeth IoU;
this eval makes NO numeric comparison with it.

Domain note: TLNM is trained on mouth CLOSE-UPS, not full-face portraits. Three
protocols are measured per face:
  A 'fullface'  : model run on the whole 1600x1600 portrait as-is (expected to
                  under-fire; smoke test: 0 detections on synthetic-01).
  B 'heurcrop'  : model run on a fixed heuristic mouth crop (label-free, follows
                  spike/eval/crop-mouths.ts: cx=W/2, cy=0.60H, cw=0.42W, ch=0.30H);
                  union mask mapped back to full-image coords. This is the
                  deployment-realistic framing (SmileDraft segments a mouth ROI).
  C 'oracrop'   : model run on the agent-label bbox + 120/100px margin (oracle
                  framing, diagnostic upper bound; leaks label info into framing only).

Confidence threshold = 0.5 (repo/API default). Weights: eval/models/mask_rcnn_teeth_0020.h5
(git-ignored release asset; never committed).

Requirements (CPU-only): python 3.11 venv with tensorflow==2.14.0 + the repo's
requirements (minus fastapi/uvicorn); TLNM source tree; python-build-standalone 3.11.
Run: /home/hatch/.tlnm/venv311/bin/python spike/eval/tlnm-run.py  (repo root: .../smiledraft-wp00l)
Env overrides: TLNM_SRC=/path/to/tlnm/src  TLNM_WEIGHTS=/path/to/mask_rcnn_teeth_0020.h5
Env note: TMPDIR/PIP_CACHE_DIR must live under ~ (VM /tmp is a 512MB tmpfs).
"""
import sys, os, json, time

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TLNM_SRC = os.environ.get('TLNM_SRC', '/home/hatch/.tlnm/src')
WEIGHTS = os.environ.get('TLNM_WEIGHTS',
                         os.path.join(REPO, 'eval', 'models', 'mask_rcnn_teeth_0020.h5'))
IMG_DIR = '/home/hatch/workspace/repos/smiledraft/eval/images'  # shared eval images (read-only input)
LBL_DIR = os.path.join(REPO, 'eval', 'labels')
OVERLAY_DIR = os.path.join(REPO, 'eval', 'overlays-tlnm')

sys.path.insert(0, TLNM_SRC)
os.environ.setdefault('CUDA_VISIBLE_DEVICES', '-1')

import numpy as np
from PIL import Image, ImageDraw

os.environ.setdefault('TF_CPP_MIN_LOG_LEVEL', '2')
import tensorflow as tf
from mrcnn import model as modellib
import myTools.teeth_detection_base as tdb
from myTools.digileap_preprocessing import dental_gray_world_white_balance


class TeethInferenceConfig(tdb.TeethConfig):
    GPU_COUNT = 1
    IMAGES_PER_GPU = 1
    DETECTION_MIN_CONFIDENCE = 0.5  # repo/API default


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


def heur_crop_box(W: int, H: int):
    """Fixed heuristic mouth crop (label-free; spike/eval/crop-mouths.ts convention)."""
    cx, cy = W / 2, H * 0.60
    cw, ch = int(W * 0.42), int(H * 0.30)
    x0, y0 = int(cx - cw / 2), int(cy - ch / 2)
    return x0, y0, x0 + cw, y0 + ch


def oracle_crop_box(label: dict, W: int, H: int, mx: int = 120, my: int = 100):
    pts = np.array([p for t in label['teeth'] for p in t['points']])
    bx0, by0 = pts.min(0).astype(int)
    bx1, by1 = pts.max(0).astype(int)
    return (max(0, bx0 - mx), max(0, by0 - my), min(W, bx1 + mx), min(H, by1 + my))


def run_protocol(model, img0: np.ndarray, box, label: dict):
    """Run TLNM on the crop given by box=(x0,y0,x1,y1); map union mask to full image."""
    H, W = img0.shape[:2]
    x0, y0, x1, y1 = box
    crop = img0[y0:y1, x0:x1]
    img = dental_gray_world_white_balance(crop)
    t0 = time.time()
    r = model.detect([img], verbose=0)[0]
    infer_s = time.time() - t0
    masks = r.get('masks', np.zeros((crop.shape[0], crop.shape[1], 0), dtype=bool))
    scores = r.get('scores', np.zeros((0,), dtype=np.float32))
    n_inst = masks.shape[-1] if masks.ndim == 3 else 0
    union_crop = masks.any(axis=-1) if n_inst else np.zeros(crop.shape[:2], dtype=bool)
    union = np.zeros((H, W), dtype=bool)
    union[y0:y1, x0:x1] = union_crop
    iou = compute_iou(union.astype(np.uint8), label)
    return {
        'iou': iou, 'nInstances': int(n_inst), 'teethPx': int(union.sum()),
        'meanScore': float(scores.mean()) if len(scores) else None,
        'inferS': round(infer_s, 1), 'box': [int(v) for v in box],
    }


def save_overlay(img0: np.ndarray, union: np.ndarray, label: dict, path: str):
    """Red = TLNM union mask; green outline = agent label polygons. Half-res."""
    ov = img0.copy()
    ov[union] = (0.6 * ov[union].astype(float) + 0.4 * np.array([255, 0, 0])).astype(np.uint8)
    small = Image.fromarray(ov).resize((800, 800), Image.BILINEAR)
    d = ImageDraw.Draw(small)
    for t in label['teeth']:
        pts = [(p[0] * 0.5, p[1] * 0.5) for p in t['points']]
        d.line(pts + [pts[0]], fill=(0, 255, 0), width=2)
    small.save(path)


def main():
    print('TF', tf.__version__, 'GPUs:', tf.config.list_physical_devices('GPU'))
    print('weights:', WEIGHTS, os.path.exists(WEIGHTS))

    cfg = TeethInferenceConfig()
    model = modellib.MaskRCNN(mode='inference', config=cfg,
                              model_dir=os.path.expanduser('~/.tlnm-tmp/logs'))
    print('loading weights...')
    t0 = time.time()
    model.load_weights(WEIGHTS, by_name=True)
    print(f'weights loaded in {time.time()-t0:.1f}s')

    os.makedirs(OVERLAY_DIR, exist_ok=True)
    images = sorted(f for f in os.listdir(IMG_DIR) if f.endswith('.jpg'))
    print(f'{len(images)} images')
    per_photo = []
    for image in images:
        try:
            img0 = np.array(Image.open(os.path.join(IMG_DIR, image)).convert('RGB'))
            H, W = img0.shape[:2]
            with open(os.path.join(LBL_DIR, image.replace('.jpg', '.json'))) as f:
                label = json.load(f)
            assert label['width'] == W and label['height'] == H, 'label/image size mismatch'

            a = run_protocol(model, img0, (0, 0, W, H), label)          # A: full face
            b = run_protocol(model, img0, heur_crop_box(W, H), label)   # B: heuristic crop
            c = run_protocol(model, img0, oracle_crop_box(label, W, H), label)  # C: oracle crop

            # overlay from the heuristic-crop union (recompute union for the overlay)
            hb = b['box']
            crop = img0[hb[1]:hb[3], hb[0]:hb[2]]
            r = model.detect([dental_gray_world_white_balance(crop)], verbose=0)[0]
            masks = r.get('masks', np.zeros((crop.shape[0], crop.shape[1], 0), dtype=bool))
            union = np.zeros((H, W), dtype=bool)
            if masks.ndim == 3 and masks.shape[-1]:
                union[hb[1]:hb[3], hb[0]:hb[2]] = masks.any(axis=-1)
            save_overlay(img0, union, label,
                         os.path.join(OVERLAY_DIR, image.replace('.jpg', '.png')))

            per_photo.append({'image': image, 'ok': True, 'iou': b['iou'],
                              'protocols': {'fullface': a, 'heurcrop': b, 'oracrop': c}})
            print(f"  {image}: A={a['iou']:.3f} B={b['iou']:.3f}(n={b['nInstances']}) "
                  f"C={c['iou']:.3f}(n={c['nInstances']})")
        except Exception as e:
            import traceback; traceback.print_exc()
            per_photo.append({'image': image, 'ok': False, 'iou': None,
                              'error': str(e)[:300]})
            print(f'  {image}: FAILED {str(e)[:200]}')

    def mean(key):
        vals = [p['protocols'][key]['iou'] for p in per_photo if p.get('ok')]
        return sum(vals) / len(vals)

    def mean_split(key, lo, hi):
        vals = [p['protocols'][key]['iou'] for p in per_photo
                if p.get('ok') and lo <= int(p['image'][10:12]) <= hi]
        return sum(vals) / len(vals)

    means = {k: {'old16': mean_split(k, 1, 16), 'new16': mean_split(k, 17, 32),
                 'all32': mean(k)} for k in ('fullface', 'heurcrop', 'oracrop')}

    rpt_path = os.path.join(REPO, 'eval', 'report.json')
    if os.path.exists(rpt_path):
        with open(rpt_path) as f:
            prev = json.load(f)
        prev_spike = prev.get('spike', 'unknown')
        bak = os.path.join(REPO, 'eval', f'report-{prev_spike}.json')
        if not os.path.exists(bak):
            with open(bak, 'w') as f:
                json.dump(prev, f, indent=2)
            print(f'backed up previous report (spike={prev_spike}) -> {bak}')

    report = {
        'generatedAt': time.strftime('%Y-%m-%dT%H:%M:%S.000Z', time.gmtime()),
        'spike': 'wp-00l',
        'note': 'Synthetic faces + agent-produced labels: IoU is a self-consistency signal, NOT a real accuracy claim. The 0.88-on-30-real-photos gate must be re-run by the owner with real fixtures.',
        'environment': 'TF 2.14.0 CPU (Python 3.11) on 2-vCPU VM, no GPU. TLNM Mask R-CNN run directly (no FastAPI layer).',
        'tlnm': {
            'model': 'TLNM Mask R-CNN (Nedaei et al., Univ. of Oulu, arXiv 2608.06275): custom Mask R-CNN ResNet50 trained on 1,272 dentist-annotated natural smartphone oral-cavity photos',
            'code': 'github.com/h4ppy0wl/teeth_localization_and_numbering, MIT, inference-only use here (app/infer.py predict path reimplemented as spike/eval/tlnm-run.py)',
            'weights': 'mask_rcnn_teeth_0020.h5 (repo release asset; git-ignored, never committed)',
            'detections': 'per-tooth instance masks unioned to a single teeth-mass mask; confidence threshold 0.5 (repo/API default)',
            'protocols': {
                'fullface': 'model on whole 1600x1600 portrait as-is',
                'heurcrop': 'model on fixed heuristic mouth crop (cx=W/2, cy=0.60H, cw=0.42W, ch=0.30H; label-free, spike/eval/crop-mouths.ts convention); union mapped to full-image coords',
                'oracrop': 'model on agent-label bbox + 120/100px margin (oracle framing, diagnostic upper bound)',
            },
            'preprocess': 'repo pipeline: skimage.io.imread -> dental_gray_world_white_balance -> mold_image 1024x1024 square',
            'license': 'MIT (code) — private experiment use',
        },
        'nPhotos': len(per_photo),
        'meanIou': means['heurcrop']['all32'],
        'meanIouByProtocol': means,
        'perPhoto': per_photo,
        'pairs': [],
    }
    with open(rpt_path, 'w') as f:
        json.dump(report, f, indent=2)
    print('\nmean IoU by protocol:')
    for k, m in means.items():
        print(f"  {k}: old16={m['old16']:.3f} new16={m['new16']:.3f} all32={m['all32']:.3f}")
    print('eval/report.json written (spike=wp-00l)')


if __name__ == '__main__':
    main()
