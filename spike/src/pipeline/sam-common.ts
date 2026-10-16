// Shared pure logic for SAM 2.1 promptable refinement (imaging-pipeline.md §5).
// No DOM, no onnxruntime — imported by both the browser backend (sam.ts,
// onnxruntime-web) and the Node eval backend (eval/sam-node.ts,
// onnxruntime-node).

export interface SamPrompts {
  /** [x, y] in ROI coords, label: 1 pos, 0 neg, 2 box-tl, 3 box-br. */
  points: Array<[number, number]>;
  labels: number[];
}

/** K-means on 2D points; centroids initialised evenly spread along x. */
export function kmeans(points: Array<[number, number]>, k: number, iters = 20): Array<[number, number]> {
  if (points.length === 0) return [];
  k = Math.min(k, points.length);
  let minX = Infinity, maxX = -Infinity;
  for (const [x] of points) { if (x < minX) minX = x; if (x > maxX) maxX = x; }
  const centroids: Array<[number, number]> = [];
  let meanY = 0;
  for (const [, y] of points) meanY += y;
  meanY /= points.length;
  for (let i = 0; i < k; i++) {
    const x = k === 1 ? (minX + maxX) / 2 : minX + ((maxX - minX) * i) / (k - 1);
    centroids.push([x, meanY]);
  }
  const assign = new Array<number>(points.length).fill(0);
  for (let it = 0; it < iters; it++) {
    let changed = false;
    for (let i = 0; i < points.length; i++) {
      const [px, py] = points[i];
      let best = 0, bestD = Infinity;
      for (let c = 0; c < k; c++) {
        const dx = px - centroids[c][0], dy = py - centroids[c][1];
        const d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = c; }
      }
      if (assign[i] !== best) { assign[i] = best; changed = true; }
    }
    if (!changed) break;
    const sums = Array.from({ length: k }, () => [0, 0, 0] as [number, number, number]);
    for (let i = 0; i < points.length; i++) {
      const s = sums[assign[i]];
      s[0] += points[i][0]; s[1] += points[i][1]; s[2]++;
    }
    for (let c = 0; c < k; c++) {
      if (sums[c][2] > 0) centroids[c] = [sums[c][0] / sums[c][2], sums[c][1] / sums[c][2]];
    }
  }
  return centroids;
}

/** Medoid: the actual point closest to the centroid. */
export function medoid(points: Array<[number, number]>, centroid: [number, number]): [number, number] {
  let best = points[0], bestD = Infinity;
  for (const p of points) {
    const dx = p[0] - centroid[0], dy = p[1] - centroid[1];
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

/**
 * Build the spec section 5 prompts.
 * seed/t/gum/cavity/mOpen/mLip are ROI-resolution masks; gum/cavity are the
 * candidate masks from the seed stage.
 */
export function buildPrompts(
  seed: Uint8Array,
  t: Float32Array,
  gum: Uint8Array,
  cavity: Uint8Array,
  mOpen: Uint8Array,
  mLip: Uint8Array,
  w: number,
  h: number
): SamPrompts {
  const n = w * h;
  // M_open bbox, dilated by RING_DILATE for the box prompt.
  let x0 = w, y0 = h, x1 = 0, y1 = 0, mOpenArea = 0;
  for (let i = 0; i < n; i++) {
    if (!mOpen[i]) continue;
    mOpenArea++;
    const x = i % w, y = (i / w) | 0;
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const ringDilate = Math.max(1, Math.round(0.015 * Math.sqrt(mOpenArea)));
  const bx0 = Math.max(0, x0 - ringDilate), by0 = Math.max(0, y0 - ringDilate);
  const bx1 = Math.min(w - 1, x1 + ringDilate), by1 = Math.min(h - 1, y1 + ringDilate);

  const points: Array<[number, number]> = [];
  const labels: number[] = [];

  // Box prompt as SAM corner labels (2 = top-left, 3 = bottom-right).
  points.push([bx0, by0], [bx1, by1]);
  labels.push(2, 3);

  // Positive points: k-means medoids on seed pixels with t > 0.8, per arch
  // (upper/lower halves of the M_open bbox).
  const midY = (y0 + y1) / 2;
  const upper: Array<[number, number]> = [];
  const lower: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) {
    if (!seed[i] || t[i] <= 0.8) continue;
    const x = i % w, y = (i / w) | 0;
    (y < midY ? upper : lower).push([x, y]);
  }
  const mouthW = x1 - x0 || 1;
  for (const group of [upper, lower]) {
    if (group.length === 0) continue;
    const k = Math.min(6, Math.max(2, Math.round(mouthW / 170)));
    const cents = kmeans(group, Math.min(k, 3));
    for (const c of cents) {
      const m = medoid(group, c);
      points.push(m);
      labels.push(1);
    }
  }

  // Negative points.
  // 1. Medoid of gum candidates above the upper teeth (upper third of M_open).
  const gumUpper: Array<[number, number]> = [];
  const thirdY = y0 + (y1 - y0) / 3;
  for (let i = 0; i < n; i++) {
    if (!gum[i] || !mOpen[i]) continue;
    const y = (i / w) | 0;
    if (y < thirdY) gumUpper.push([i % w, y]);
  }
  if (gumUpper.length) {
    let cx = 0, cy = 0;
    for (const p of gumUpper) { cx += p[0]; cy += p[1]; }
    const m = medoid(gumUpper, [cx / gumUpper.length, cy / gumUpper.length]);
    points.push(m); labels.push(0);
  }
  // 2. Medoid of cavity candidates.
  const cavPts: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) if (cavity[i] && mOpen[i]) cavPts.push([i % w, (i / w) | 0]);
  if (cavPts.length) {
    let cx = 0, cy = 0;
    for (const p of cavPts) { cx += p[0]; cy += p[1]; }
    const m = medoid(cavPts, [cx / cavPts.length, cy / cavPts.length]);
    points.push(m); labels.push(0);
  }
  // 3. Two M_lip points at the mouth corners (extremes of the lip band).
  let lipL: [number, number] | null = null, lipR: [number, number] | null = null;
  for (let i = 0; i < n; i++) {
    if (!mLip[i]) continue;
    const x = i % w, y = (i / w) | 0;
    if (!lipL || x < lipL[0]) lipL = [x, y];
    if (!lipR || x > lipR[0]) lipR = [x, y];
  }
  if (lipL) { points.push(lipL); labels.push(0); }
  if (lipR) { points.push(lipR); labels.push(0); }

  return { points, labels };
}

export function iouMasks(a: Uint8Array, b: Uint8Array): number {
  let inter = 0, union = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] && b[i]) inter++;
    if (a[i] || b[i]) union++;
  }
  return union ? inter / union : 0;
}

/**
 * Fusion tiers per spec section 5.4.
 * Returns hard alpha at ROI resolution + confidence + tier.
 */
export function fuseSamMask(
  samMask: Uint8Array,
  agreement: number,
  seed: Uint8Array,
  t: Float32Array,
  mOpen: Uint8Array,
  w: number,
  h: number
): { alphaHard: Float32Array; confidence: number; tier: 'accept' | 'union' | 'seed'; source: 'auto+refined' | 'auto+seed-fallback' } {
  const n = w * h;
  let mOpenArea = 0;
  for (let i = 0; i < n; i++) if (mOpen[i]) mOpenArea++;
  const ringDilate = Math.max(1, Math.round(0.015 * Math.sqrt(mOpenArea)));
  // M_open dilated by ringDilate (square).
  const mOpenD = new Uint8Array(n);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mOpen[y * w + x]) continue;
      for (let dy = -ringDilate; dy <= ringDilate; dy++) {
        for (let dx = -ringDilate; dx <= ringDilate; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx >= 0 && xx < w && yy >= 0 && yy < h) mOpenD[yy * w + xx] = 1;
        }
      }
    }
  }
  const alphaHard = new Float32Array(n);
  if (agreement >= 0.8) {
    for (let i = 0; i < n; i++) alphaHard[i] = samMask[i] && mOpenD[i] ? 1 : 0;
    return { alphaHard, confidence: 0.6 + 0.4 * agreement, tier: 'accept', source: 'auto+refined' };
  }
  if (agreement >= 0.6) {
    for (let i = 0; i < n; i++) {
      alphaHard[i] = (samMask[i] || (seed[i] && t[i] > 0.35)) && mOpenD[i] ? 1 : 0;
    }
    return { alphaHard, confidence: 0.6, tier: 'union', source: 'auto+refined' };
  }
  for (let i = 0; i < n; i++) alphaHard[i] = seed[i] ? 1 : 0;
  return { alphaHard, confidence: 0.4, tier: 'seed', source: 'auto+seed-fallback' };
}
