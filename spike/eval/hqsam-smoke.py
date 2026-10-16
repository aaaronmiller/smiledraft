"""WP-00j smoke test: EasyPortrait coarse teeth mask -> Light HQ-SAM (ONNX, CPU) refinement.

Per face (3 faces, self-consistency signal only):
  1. Coarse mask = EasyPortrait FPN+ResNet50 teeth (class 7), same preprocess as wp-00c.
  2. CEBox = tight box of coarse mask expanded by CONTEXT_GAMMA=0.1; encode crop = CEBox
     expanded by CROP_MARGIN=0.2 (clamped).
  3. HQ-SAM tiny ONNX encoder on the 1024 crop (HQ pixel stats).
  4. Prompts in 1024-crop coords: box (labels 2/3 via boxes input) + up to 8 points
     (4 farthest-inside positives, 4 farthest-outside negatives, EDT + greedy NMS,
     padded with -1 not-a-point to a fixed 10 tokens), dense = zeros (no mask prompt).
  5. HQ-SAM tiny ONNX decoder -> logits resized to crop -> threshold 0 -> paste to
     full-res -> IoU vs agent-traced polygons (same metric as wp-00c).

Reports coarse IoU vs refined IoU per face. Writes nothing to eval/ (prints JSON).

Run: .venv-wp00j/bin/python spike/eval/hqsam-smoke.py
SPEC-011. Eval-side only, no training.
"""
import os, sys, json, time, math
sys.path.insert(0, os.environ.get('TIMM_STUB', '/tmp/timm_stub'))
sys.path.insert(0, os.environ.get('SAMHQ_CODE', '/tmp/samhq_code'))

import numpy as np
from PIL import Image
import onnxruntime as ort
import torch

from segment_anything.build_sam import build_sam_vit_t

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
MAIN_TREE = '/home/hatch/workspace/repos/smiledraft'          # shared on-disk data (gitignored)
WP00E = '/home/hatch/workspace/repos/smiledraft-wp00e'
IMG_DIR = os.path.join(MAIN_TREE, 'eval', 'images')
LBL_DIR = os.path.join(REPO, 'eval', 'labels')
EP_MODEL = os.path.join(WP00E, 'eval', 'models', 'easyportrait-fpn-fp-512.onnx')
HQ_ENC = os.path.join(REPO, 'eval', 'models', 'hqsam-tiny-encoder.onnx')
HQ_DEC = os.path.join(REPO, 'eval', 'models', 'hqsam-tiny-decoder.onnx')
HQ_CKPT = os.path.join(REPO, 'eval', 'models', 'sam_hq_vit_tiny.pth')

EP_MEAN = np.array([143.55267075, 132.96705975, 126.94924335], dtype=np.float32)
EP_STD = np.array([60.2625333, 60.32740275, 59.30988645], dtype=np.float32)
TEETH, EP_SIZE = 7, 512
HQ_SIZE = 1024
HQ_MEAN = np.array([123.675, 116.28, 103.53], dtype=np.float32).reshape(1, 1, 3)
HQ_STD = np.array([58.395, 57.12, 57.375], dtype=np.float32).reshape(1, 1, 3)

CONTEXT_GAMMA = 0.1
CROP_MARGIN = 0.2
N_POS, N_NEG = 4, 4
N_TOKENS = 10  # 8 points + 1 box(2 tokens)


# ---------- helpers ported from spike/eval/samrefiner-run.py (wp-00h) ----------
def _edt1d(f):
    n = f.shape[0]
    v = np.zeros(n, dtype=np.int64)
    z = np.empty(n + 1)
    k = 0
    z[0] = -np.inf
    z[1] = np.inf
    for q in range(1, n):
        while True:
            vk = v[k]
            s = ((f[q] + q * q) - (f[vk] + vk * vk)) / (2.0 * q - 2.0 * vk)
            if s > z[k]:
                break
            k -= 1
        k += 1
        v[k] = q
        z[k] = s
        z[k + 1] = np.inf
    d = np.empty(n)
    k = 0
    for q in range(n):
        while z[k + 1] < q:
            k += 1
        dx = q - v[k]
        d[q] = dx * dx + f[v[k]]
    return d


def distance_transform_edt(binary):
    h, w = binary.shape
    big = float((h + w) ** 2)
    f = np.where(binary > 0, 0.0, big)
    tmp = np.empty_like(f)
    for y in range(h):
        tmp[y] = _edt1d(f[y])
    out = np.empty_like(f)
    for x in range(w):
        out[:, x] = _edt1d(tmp[:, x])
    return np.sqrt(out)


def distance_guided_points(mask, n, positive, sep):
    h, w = mask.shape
    ds = max(1, int(math.ceil(max(h, w) / 400)))
    small = mask[::ds, ::ds]
    dt = distance_transform_edt((1 - small) if positive else small)
    if dt.max() <= 0:
        return []
    sh, sw = dt.shape
    order = np.argsort(dt.ravel())[::-1]
    picked, taken = [], np.zeros_like(dt, dtype=bool)
    sep_s = max(2.0, sep / ds)
    for idx in order:
        if len(picked) >= n:
            break
        y, x = divmod(int(idx), sw)
        if taken[y, x]:
            continue
        if dt[y, x] <= 0:
            break
        picked.append((float(x * ds), float(y * ds)))
        y0 = max(0, int(y - sep_s)); y1 = min(sh, int(y + sep_s) + 1)
        x0 = max(0, int(x - sep_s)); x1 = min(sw, int(x + sep_s) + 1)
        yy, xx = np.ogrid[y0:y1, x0:x1]
        taken[y0:y1, x0:x1] |= (yy - y) ** 2 + (xx - x) ** 2 <= sep_s * sep_s
    return picked


def tight_box(mask):
    ys, xs = np.nonzero(mask)
    return int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())


def expand_box(x0, y0, x1, y1, frac, W, H):
    bw, bh = x1 - x0 + 1, y1 - y0 + 1
    return (max(0, int(math.floor(x0 - frac * bw))), max(0, int(math.floor(y0 - frac * bh))),
            min(W - 1, int(math.ceil(x1 + frac * bw))), min(H - 1, int(math.ceil(y1 + frac * bh))))


def compute_iou(pred_mask, label):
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


# ---------- main ----------
def coarse_mask(ep, ep_in, ep_out, img_path):
    img = Image.open(img_path).convert('RGB')
    W, H = img.size
    small = img.resize((EP_SIZE, EP_SIZE), Image.BILINEAR)
    x = np.asarray(small).astype(np.float32)
    x = (x - EP_MEAN) / EP_STD
    x = np.ascontiguousarray(x.transpose(2, 0, 1)[None])
    logits = ep.run([ep_out], {ep_in: x})[0]
    seg = logits.argmax(axis=1)[0].astype(np.uint8)
    teeth = (seg == TEETH).astype(np.uint8)
    full = (np.asarray(Image.fromarray(teeth * 255).resize((W, H), Image.NEAREST)) > 127).astype(np.uint8)
    return img, full


def main():
    faces = sys.argv[1:] or ['synthetic-01.jpg', 'synthetic-05.jpg', 'synthetic-11.jpg']
    ep = ort.InferenceSession(EP_MODEL, providers=['CPUExecutionProvider'])
    ep_in, ep_out = ep.get_inputs()[0].name, ep.get_outputs()[0].name
    enc = ort.InferenceSession(HQ_ENC, providers=['CPUExecutionProvider'])
    dec = ort.InferenceSession(HQ_DEC, providers=['CPUExecutionProvider'])
    sam = build_sam_vit_t(HQ_CKPT)  # torch: prompt encoder + image_pe only
    sam.eval()
    pe_const = sam.prompt_encoder.get_dense_pe().numpy()
    print('models loaded', flush=True)

    results = []
    for f in faces:
        r = {'face': f}
        t0 = time.time()
        img, coarse = coarse_mask(ep, ep_in, ep_out, os.path.join(IMG_DIR, f))
        W, H = img.size
        label = json.load(open(os.path.join(LBL_DIR, f.replace('.jpg', '.json'))))
        r['coarse_iou'] = round(compute_iou(coarse, label), 4)
        r['coarse_px'] = int(coarse.sum())
        if not coarse.any():
            r['note'] = 'empty coarse mask, skipped'
            results.append(r)
            continue
        x0, y0, x1, y1 = expand_box(*tight_box(coarse), CONTEXT_GAMMA, W, H)
        cx0, cy0, cx1, cy1 = expand_box(x0, y0, x1, y1, CROP_MARGIN, W, H)
        cw, ch = cx1 - cx0 + 1, cy1 - cy0 + 1
        crop = img.crop((cx0, cy0, cx1 + 1, cy1 + 1))
        small1024 = crop.resize((HQ_SIZE, HQ_SIZE), Image.BILINEAR)
        xa = np.asarray(small1024).astype(np.float32)
        xa = (xa - HQ_MEAN) / HQ_STD
        xa = np.ascontiguousarray(xa.transpose(2, 0, 1)[None])
        sx, sy = HQ_SIZE / cw, HQ_SIZE / ch

        # box + points in 1024-crop coords
        bx0, by0 = (x0 - cx0) * sx, (y0 - cy0) * sy
        bx1, by1 = (x1 - cx0 + 1) * sx, (y1 - cy0 + 1) * sy
        coarse_crop = coarse[cy0:cy1 + 1, cx0:cx1 + 1]
        diag = math.hypot(bx1 - bx0, by1 - by0)
        pos = distance_guided_points(coarse_crop, N_POS, True, 0.06 * diag)[:N_POS]
        neg = distance_guided_points(coarse_crop, N_NEG, False, 0.06 * diag)[:N_NEG]
        coords, labels = [], []
        for (px, py) in pos:
            coords.append([(px) * sx, (py) * sy]); labels.append(1)
        for (px, py) in neg:
            coords.append([(px) * sx, (py) * sy]); labels.append(0)
        while len(coords) < 8:
            coords.append([0.0, 0.0]); labels.append(-1)
        coords = torch.tensor([coords[:8]], dtype=torch.float32)
        labels = torch.tensor([labels[:8]], dtype=torch.int64)
        boxes = torch.tensor([[[bx0, by0, bx1, by1]]], dtype=torch.float32)
        with torch.no_grad():
            sparse, dense = sam.prompt_encoder(points=(coords, labels), boxes=boxes, masks=None)
        assert sparse.shape[1] == N_TOKENS, sparse.shape
        dense0 = np.zeros_like(dense.numpy())

        t1 = time.time()
        emb_o, interm_o = enc.run(['image_embeddings', 'interm'], {'image': xa})
        t2 = time.time()
        masks_o, iou_o = dec.run(
            ['masks', 'iou_pred'],
            {'image_embeddings': emb_o, 'image_pe': pe_const,
             'sparse': sparse.numpy().astype(np.float32),
             'dense': dense0, 'interm': interm_o})
        t3 = time.time()
        logits = masks_o[0, 0]
        m1024 = (logits > 0).astype(np.uint8)
        m_crop = np.asarray(Image.fromarray(m1024 * 255).resize((cw, ch), Image.NEAREST)) > 127
        refined = np.zeros((H, W), dtype=np.uint8)
        refined[cy0:cy1 + 1, cx0:cx1 + 1] = m_crop.astype(np.uint8)
        r['refined_iou'] = round(compute_iou(refined, label), 4)
        r['refined_px'] = int(refined.sum())
        r['pred_iou'] = round(float(iou_o[0, 0]), 4)
        r['n_pos'], r['n_neg'] = len(pos), len(neg)
        r['timings_s'] = {'coarse': round(t1 - t0, 2), 'hq_encode': round(t2 - t1, 2),
                          'hq_decode': round(t3 - t2, 3), 'total': round(t3 - t0, 2)}
        print(f"{f}: coarse {r['coarse_iou']} -> refined {r['refined_iou']} "
              f"(pred_iou {r['pred_iou']}, +{r['timings_s']['hq_encode']+r['timings_s']['hq_decode']:.1f}s HQ)",
              flush=True)
        results.append(r)
    print(json.dumps({'spike': 'wp-00j', 'results': results}, indent=1))


if __name__ == '__main__':
    main()
