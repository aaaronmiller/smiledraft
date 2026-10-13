"""WP-00h eval: SAMRefiner-style mask refinement (ICLR 2025, arXiv 2502.06756) adapted to our stack.

Pipeline per face:
  1. Coarse mask = EasyPortrait FPN+ResNet50 teeth (class 7), same preprocessing as wp-00c.
  2. CEBox: tight bbox of coarse mask expanded by CONTEXT_GAMMA=0.1 each side (clamped).
  3. Encode ROI: crop = CEBox expanded by CROP_MARGIN=0.2 each side (clamped), PIL-bilinear
     resized to 1024, ImageNet normalized, SAM 2.1 tiny encoder (SharpAI/sam2-hiera-tiny-onnx).
  4. Distance-guided point prompts: greedy NMS over the inside/outside distance transforms
     of the coarse mask (top-k local maxima; up to N_POS positive, N_NEG negative).
  5. Box prompt: CEBox corners with SAM labels 2/3 (crop coords). Mask prompt: coarse mask
     cropped + resized to 256x256 as logits, has_mask_input=1.
  6. Decoder pass 1 -> 3 masks; select by IoU against the coarse mask (SAMRefiner's
     IoU-adaption selection), tie-break with predicted IoU.
  7. Cascaded refinement: pass 2 with the selected mask as mask prompt.
  8. Winning logits resized to crop, threshold 0, pasted into full-image coords.

Metric: same compute_iou vs agent-traced polygons as wp-00c (self-consistency signal only).
Writes eval/report.json with spike='wp-00h'; backs up the previous report.

SPEC-011. Eval-side only, no retraining. All models are pre-existing files in
git-ignored eval/models/ (no new downloads).
"""
import sys, os, json, time, math
sys.path.insert(0, '/home/hatch/.pydeps')
import numpy as np
from PIL import Image
import onnxruntime as ort

REPO = '/home/hatch/workspace/repos/smiledraft'
IMG_DIR = os.path.join(REPO, 'eval', 'images')
LBL_DIR = os.path.join(REPO, 'eval', 'labels')

# --- EasyPortrait coarse path (identical to wp-00c driver) ---
EP_MODEL = os.path.join(REPO, 'eval', 'models', 'easyportrait-fpn-fp-512.onnx')
EP_MEAN = np.array([143.55267075, 132.96705975, 126.94924335], dtype=np.float32)
EP_STD = np.array([60.2625333, 60.32740275, 59.30988645], dtype=np.float32)
TEETH, EP_SIZE = 7, 512

# --- SAM 2.1 tiny (SharpAI/sam2-hiera-tiny-onnx, same export as wp-00b) ---
SAM_ENC = os.path.join(REPO, 'eval', 'models', 'sam2-tiny-encoder.onnx')
SAM_DEC = os.path.join(REPO, 'eval', 'models', 'sam2-tiny-decoder.onnx')
SAM_SIZE = 1024
SAM_MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
SAM_STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)

# --- SAMRefiner recipe hyperparameters (disclosed, not tuned) ---
CONTEXT_GAMMA = 0.1   # CEBox expansion as fraction of tight-box size, per side
CROP_MARGIN = 0.2     # encode-crop = CEBox expanded by this fraction, per side
N_POS, N_NEG = 5, 3   # distance-guided point counts
NMS_SEP_FRac = 0.06   # min separation between picked points, fraction of box diag
MASK_LOGIT_SCALE = 5.0  # coarse mask -> logits: (2m-1)*scale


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


def boundary_iou(pred: np.ndarray, label_mask: np.ndarray, r: int = 5) -> float:
    """IoU restricted to a band of radius r around the label boundary."""
    b = binary_dilation(label_mask, iterations=r) ^ binary_erosion(label_mask, iterations=r)
    if not b.any():
        return 0.0
    p = (pred > 0)
    l = label_mask > 0
    inter = np.logical_and(p & b, l & b).sum()
    union = np.logical_or(p & b, l & b).sum()
    return float(inter / union) if union else 0.0


def label_mask(label: dict, h: int, w: int) -> np.ndarray:
    """Rasterize agent-traced polygons to a binary mask (same scanline port as compute_iou)."""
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
    return mask


def _edt1d(f: np.ndarray) -> np.ndarray:
    """Felzenszwalb-Huttenlocher 1D squared Euclidean distance transform."""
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


def distance_transform_edt(binary: np.ndarray) -> np.ndarray:
    """Exact Euclidean DT of foreground (1) to nearest background (0). Pure numpy."""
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


def _maxfilter3(m: np.ndarray) -> np.ndarray:
    """3x3 square max filter via 8 shifts (boolean array)."""
    p = np.pad(m, 1, mode='edge')
    ph, pw = p.shape
    out = p[1:ph - 1, 1:pw - 1].copy()
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            if dy == 0 and dx == 0:
                continue
            out = np.maximum(out, p[1 + dy:ph - 1 + dy, 1 + dx:pw - 1 + dx])
    return out


def binary_dilation(mask: np.ndarray, iterations: int) -> np.ndarray:
    m = (mask > 0)
    for _ in range(iterations):
        m = _maxfilter3(m)
    return m


def binary_erosion(mask: np.ndarray, iterations: int) -> np.ndarray:
    m = (mask > 0)
    for _ in range(iterations):
        m = ~_maxfilter3(~m)
    return m


DT_DOWNSAMPLE = 400  # DT for point picking runs at this max dimension (points only need approximate maxima)


def distance_guided_points(mask: np.ndarray, n: int, positive: bool, sep: float,
                           region: np.ndarray | None = None) -> list[tuple[float, float]]:
    """Greedy NMS over distance-transform maxima. Returns (x, y) in mask coords."""
    h, w = mask.shape
    ds = max(1, int(math.ceil(max(h, w) / DT_DOWNSAMPLE)))
    small = mask[::ds, ::ds]
    # distance_transform_edt(b) = distance of each pixel to the nearest FOREGROUND (1) pixel.
    # Positive points want "far inside": distance to nearest BACKGROUND -> run on (1 - small).
    # Negative points want "far outside": distance to nearest FOREGROUND -> run on small.
    dt = distance_transform_edt((1 - small) if positive else small)
    if region is not None:
        dt = dt * region[::ds, ::ds].astype(np.float32)
    if dt.max() <= 0:
        return []
    sh, sw = dt.shape
    order = np.argsort(dt.ravel())[::-1]
    picked: list[tuple[float, float]] = []
    taken = np.zeros_like(dt, dtype=bool)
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


def tight_box(mask: np.ndarray):
    ys, xs = np.nonzero(mask)
    return int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())


def expand_box(x0, y0, x1, y1, frac, W, H):
    bw, bh = x1 - x0 + 1, y1 - y0 + 1
    ex0 = max(0, int(math.floor(x0 - frac * bw)))
    ey0 = max(0, int(math.floor(y0 - frac * bh)))
    ex1 = min(W - 1, int(math.ceil(x1 + frac * bw)))
    ey1 = min(H - 1, int(math.ceil(y1 + frac * bh)))
    return ex0, ey0, ex1, ey1


def main():
    recipe = os.environ.get('RECIPE_VARIANT', 'samrefiner')  # or 'no-mask-prompt'
    spike_key = os.environ.get('SPIKE_KEY', 'wp-00h')
    rpt_path = os.environ.get('REPORT_PATH', os.path.join(REPO, 'eval', 'report.json'))
    use_mask_prompt = (recipe != 'no-mask-prompt')
    print(f'recipe={recipe} spike={spike_key} report={rpt_path}')
    ep = ort.InferenceSession(EP_MODEL, providers=['CPUExecutionProvider'])
    ep_in, ep_out = ep.get_inputs()[0].name, ep.get_outputs()[0].name
    enc = ort.InferenceSession(SAM_ENC, providers=['CPUExecutionProvider'])
    enc_names = [o.name for o in enc.get_outputs()]
    dec = ort.InferenceSession(SAM_DEC, providers=['CPUExecutionProvider'])
    print('models loaded')

    images = sorted(f for f in os.listdir(IMG_DIR) if f.endswith('.jpg'))
    pilot = os.environ.get('PILOT_N')
    if pilot:
        images = images[:int(pilot)]
        print(f'PILOT mode: first {len(images)} images only')
    per_photo = []
    for image in images:
        t_all = time.time()
        rec = {'image': image, 'ok': False}
        try:
            img = Image.open(os.path.join(IMG_DIR, image)).convert('RGB')
            W, H = img.size
            rgb = np.asarray(img)

            # 1. coarse mask (wp-00c recipe)
            t0 = time.time()
            small = img.resize((EP_SIZE, EP_SIZE), Image.BILINEAR)
            x = np.asarray(small).astype(np.float32)
            x = (x - EP_MEAN) / EP_STD
            x = np.ascontiguousarray(x.transpose(2, 0, 1)[None])
            logits = ep.run([ep_out], {ep_in: x})[0]
            teeth = (logits.argmax(axis=1)[0] == TEETH).astype(np.uint8)
            coarse = (np.asarray(Image.fromarray(teeth * 255).resize((W, H), Image.NEAREST)) > 127).astype(np.uint8)
            coarse_ms = (time.time() - t0) * 1000
            if coarse.sum() == 0:
                raise RuntimeError('empty coarse mask')

            label_path = os.path.join(LBL_DIR, image.replace('.jpg', '.json'))
            label = None
            if os.path.exists(label_path):
                with open(label_path) as f:
                    label = json.load(f)
                assert label['width'] == W and label['height'] == H
            iou_coarse = compute_iou(coarse, label) if label else None

            # 2. CEBox + encode crop
            tx0, ty0, tx1, ty1 = tight_box(coarse)
            cx0, cy0, cx1, cy1 = expand_box(tx0, ty0, tx1, ty1, CONTEXT_GAMMA, W, H)  # CEBox
            rx0, ry0, rx1, ry1 = expand_box(cx0, cy0, cx1, cy1, CROP_MARGIN, W, H)  # encode ROI
            cw, ch = rx1 - rx0 + 1, ry1 - ry0 + 1
            crop = Image.fromarray(rgb[ry0:ry1 + 1, rx0:rx1 + 1]).resize((SAM_SIZE, SAM_SIZE), Image.BILINEAR)
            xs = np.asarray(crop).astype(np.float32) / 255.0
            xs = (xs - SAM_MEAN) / SAM_STD
            xs = np.ascontiguousarray(xs.transpose(2, 0, 1)[None])

            t0 = time.time()
            eo = dict(zip(enc_names, enc.run(None, {'image': xs})))
            enc_ms = (time.time() - t0) * 1000

            # 3. prompts in crop coords (per-axis scale: SAM_SIZE / crop size)
            sx, sy = SAM_SIZE / cw, SAM_SIZE / ch
            diag = math.hypot(cx1 - cx0, cy1 - cy0)
            sep = max(8.0, NMS_SEP_FRac * diag)
            crop_region = np.zeros((H, W), dtype=np.float32)
            crop_region[ry0:ry1 + 1, rx0:rx1 + 1] = 1.0
            pos = distance_guided_points(coarse, N_POS, True, sep)
            neg = distance_guided_points(coarse, N_NEG, False, sep, region=crop_region)

            pts, lbs = [], []
            for (px, py) in pos:
                pts.append([(px - rx0) * sx, (py - ry0) * sy]); lbs.append(1)
            for (px, py) in neg:
                if rx0 <= px <= rx1 and ry0 <= py <= ry1:
                    pts.append([(px - rx0) * sx, (py - ry0) * sy]); lbs.append(0)
            # CEBox corners, SAM box labels 2/3
            pts.append([(cx0 - rx0) * sx, (cy0 - ry0) * sy]); lbs.append(2)
            pts.append([(cx1 - rx0) * sx, (cy1 - ry0) * sy]); lbs.append(3)
            np_ = len(pts)
            pc = np.array(pts, dtype=np.float32).reshape(1, np_, 2)
            pl = np.array(lbs, dtype=np.float32).reshape(1, np_)

            # mask prompt: coarse -> crop -> 256x256 logits
            coarse_crop = coarse[ry0:ry1 + 1, rx0:rx1 + 1]
            m256 = np.asarray(Image.fromarray(coarse_crop * 255).resize((256, 256), Image.BILINEAR)).astype(np.float32) / 255.0
            mask_logits = ((m256 * 2 - 1) * MASK_LOGIT_SCALE).reshape(1, 1, 256, 256)

            def run_decoder(mask_in, has_mask):
                feeds = {
                    'image_embed': eo['image_embed'],
                    'high_res_feats_0': eo['high_res_feats_0'],
                    'high_res_feats_1': eo['high_res_feats_1'],
                    'point_coords': pc, 'point_labels': pl,
                    'mask_input': mask_in,
                    'has_mask_input': np.array([float(has_mask)], dtype=np.float32),
                }
                return dec.run(None, feeds)

            t0 = time.time()
            masks1, iou1 = run_decoder(mask_logits if use_mask_prompt else np.zeros((1, 1, 256, 256), dtype=np.float32),
                                       1 if use_mask_prompt else 0)
            dec1_ms = (time.time() - t0) * 1000

            # 4. select by IoU against coarse (256x256 crop space) - SAMRefiner IoU adaption
            coarse256 = (m256 > 0.5).astype(np.uint8)
            best, best_score = -1, -1.0
            for m in range(3):
                binm = (masks1[0, m] > 0).astype(np.uint8)
                inter = np.logical_and(binm, coarse256).sum()
                union = np.logical_or(binm, coarse256).sum()
                iou_c = float(inter / union) if union else 0.0
                score = (iou_c, float(iou1[0, m]))
                if score > (best_score, -1):
                    best, best_score = m, iou_c
            sel_logits = masks1[0, best:best + 1].reshape(1, 1, 256, 256).astype(np.float32)

            # 5. cascaded refinement: feed selected mask back as mask prompt
            t0 = time.time()
            masks2, iou2 = run_decoder(sel_logits, 1)
            dec2_ms = (time.time() - t0) * 1000
            # re-select (coarse-IoU) among pass-2 outputs
            best2, best2_score = -1, -1.0
            for m in range(3):
                binm = (masks2[0, m] > 0).astype(np.uint8)
                inter = np.logical_and(binm, coarse256).sum()
                union = np.logical_or(binm, coarse256).sum()
                iou_c = float(inter / union) if union else 0.0
                score = (iou_c, float(iou2[0, m]))
                if score > (best2_score, -1):
                    best2, best2_score = m, iou_c

            win = masks2[0, best2]
            # SAM logits: threshold at 0. Resize raw logits (float32, PIL mode F) to crop size.
            win_crop = np.asarray(
                Image.fromarray(win.astype(np.float32), mode='F').resize((cw, ch), Image.BILINEAR)
            )
            refined = np.zeros((H, W), dtype=np.uint8)
            refined[ry0:ry1 + 1, rx0:rx1 + 1] = (win_crop > 0).astype(np.uint8)

            iou_refined = compute_iou(refined, label) if label else None
            bnd_coarse = bnd_refined = None
            if label:
                lm = label_mask(label, H, W)
                bnd_coarse = boundary_iou(coarse, lm)
                bnd_refined = boundary_iou(refined, lm)

            rec.update({
                'ok': True,
                'iouCoarse': iou_coarse,
                'iouRefined': iou_refined,
                'delta': (iou_refined - iou_coarse) if (iou_refined is not None and iou_coarse is not None) else None,
                'boundaryIouCoarse': bnd_coarse,
                'boundaryIouRefined': bnd_refined,
                'nPos': len([l for l in lbs if l == 1]),
                'nNeg': len([l for l in lbs if l == 0]),
                'maskIndex1': best, 'maskIndex2': best2,
                'predIou1': float(iou1[0, best]), 'predIou2': float(iou2[0, best2]),
                'teethPxCoarse': int(coarse.sum()), 'teethPxRefined': int(refined.sum()),
                'timings': {
                    'coarseMs': coarse_ms, 'encMs': enc_ms,
                    'dec1Ms': dec1_ms, 'dec2Ms': dec2_ms,
                    'totalMs': (time.time() - t_all) * 1000,
                },
            })
            msg = f"  {image}: coarse={iou_coarse:.3f} refined={iou_refined:.3f} d={rec['delta']:+.3f}" if iou_coarse is not None else f"  {image}: no label"
            print(msg, f"enc={enc_ms:.0f}ms dec={dec1_ms+dec2_ms:.0f}ms")
        except Exception as e:
            rec['error'] = str(e)[:300]
            print(f'  {image}: FAILED {str(e)[:200]}')
        per_photo.append(rec)

    ok = [p for p in per_photo if p.get('ok')]
    ious_c = [p['iouCoarse'] for p in ok if p['iouCoarse'] is not None]
    ious_r = [p['iouRefined'] for p in ok if p['iouRefined'] is not None]
    deltas = [p['delta'] for p in ok if p['delta'] is not None]
    mean = lambda xs: sum(xs) / len(xs) if xs else None
    bnd_c = [p['boundaryIouCoarse'] for p in ok if p['boundaryIouCoarse'] is not None]
    bnd_r = [p['boundaryIouRefined'] for p in ok if p['boundaryIouRefined'] is not None]
    tot_ms = [p['timings']['totalMs'] for p in ok]

    # back up previous spike report (only for the canonical report path)
    if rpt_path == os.path.join(REPO, 'eval', 'report.json') and os.path.exists(rpt_path):
        with open(rpt_path) as f:
            prev = json.load(f)
        bak = os.path.join(REPO, 'eval', f"report-{prev.get('spike', 'unknown')}.json")
        with open(bak, 'w') as f:
            json.dump(prev, f, indent=2)
        print(f'backed up previous report (spike={prev.get("spike")}) -> {bak}')

    report = {
        'generatedAt': time.strftime('%Y-%m-%dT%H:%M:%S.000Z', time.gmtime()),
        'spike': spike_key,
        'note': 'Synthetic faces + agent-produced labels: IoU is a self-consistency signal, NOT a real accuracy claim. The 0.88-on-30-real-photos gate must be re-run by the owner with real fixtures.',
        'environment': 'onnxruntime 1.31.0 CPU (Python) on 2-vCPU VM, no GPU. SAM 2.1 tiny ran in Python onnxruntime on the identical SharpAI/sam2-hiera-tiny-onnx export used by wp-00b (Node onnxruntime-node there); same graph, same weights, only the runtime differs.',
        'method': {
            'name': 'SAMRefiner-style refinement (ICLR 2025, arXiv 2502.06756), adapted'
                    + ('' if use_mask_prompt else ' — ABLATION: no coarse-mask prompt on pass 1 (points+box only)'),
            'recipeVariant': recipe,
            'coarse': 'EasyPortrait FPN+ResNet50 teeth=class 7 (same as wp-00c)',
            'ceBox': 'tight bbox of coarse mask expanded by CONTEXT_GAMMA=0.1 per side, clamped to image',
            'encodeCrop': 'CEBox expanded by CROP_MARGIN=0.2 per side, PIL-bilinear to 1024, ImageNet normalize',
            'points': f'distance-guided: greedy NMS over inside/outside distance-transform maxima, up to {N_POS} positive / {N_NEG} negative; CEBox corners as SAM box labels 2/3',
            'maskPrompt': f'coarse mask cropped + bilinear to 256x256, logits (2m-1)*{MASK_LOGIT_SCALE}, has_mask_input=1',
            'selection': 'SAMRefiner IoU-adaption: among 3 decoder masks pick max IoU vs coarse mask (256x256 crop space), tie-break predicted IoU',
            'cascade': 'one cascaded pass: selected pass-1 mask fed back as mask prompt (pass 2), re-selected',
            'finalMask': 'winning pass-2 logits resized (bilinear, float32) to crop size, threshold at 0, pasted into full-image coords',
            'disclosure': 'SAMRefiner published gains (+4.5 IoU BIG, +2.5 VOC) were measured from ~0.87-0.89 coarse masks with SAM ViT-H; here coarse is ~0.615 with SAM 2.1 tiny. Expect smaller or zero gain.',
        },
        'nPhotos': len(per_photo),
        'nOk': len(ok),
        'meanIouCoarse': mean(ious_c),
        'meanIouRefined': mean(ious_r),
        'meanDelta': mean(deltas),
        'meanBoundaryIouCoarse': mean(bnd_c),
        'meanBoundaryIouRefined': mean(bnd_r),
        'meanTotalMs': mean(tot_ms),
        'perPhoto': per_photo,
        'pairs': [],
    }
    with open(rpt_path, 'w') as f:
        json.dump(report, f, indent=2)
    print(f"\nmean coarse: {report['meanIouCoarse']:.3f}  refined: {report['meanIouRefined']:.3f}  delta: {report['meanDelta']:+.3f}")
    print(f"mean boundary IoU coarse: {report['meanBoundaryIouCoarse']:.3f} refined: {report['meanBoundaryIouRefined']:.3f}")
    print(f"mean total: {report['meanTotalMs']:.0f} ms/image")
    print(f'eval report written: {rpt_path} (spike={spike_key})')


if __name__ == '__main__':
    main()
