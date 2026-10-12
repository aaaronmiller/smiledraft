// Section 6: Soft Matte (imaging-pipeline.md).
// Guided filter (He, Sun, Tang) with ROI luminance as guide, then clamps.

/** Box blur via integral images. src/dst Float32Array, radius r. */
function boxBlur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const sat = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let rowSum = 0;
    for (let x = 0; x < w; x++) {
      rowSum += src[y * w + x];
      sat[(y + 1) * (w + 1) + x + 1] = sat[y * (w + 1) + x + 1] + rowSum;
    }
  }
  const dst = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h - 1, y + r);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w - 1, x + r);
      const a = sat[y0 * (w + 1) + x0];
      const b = sat[y0 * (w + 1) + x1 + 1];
      const c = sat[(y1 + 1) * (w + 1) + x0];
      const d = sat[(y1 + 1) * (w + 1) + x1 + 1];
      const area = (x1 - x0 + 1) * (y1 - y0 + 1);
      dst[y * w + x] = (d - b - c + a) / area;
    }
  }
  return dst;
}

/**
 * Guided filter of p with guide I.
 * q = mean_a * I + mean_b, the edge-preserving smoothing of the spec.
 */
export function guidedFilter(
  guide: Float32Array,
  p: Float32Array,
  w: number,
  h: number,
  r: number,
  eps: number
): Float32Array {
  const n = w * h;
  const meanI = boxBlur(guide, w, h, r);
  const meanP = boxBlur(p, w, h, r);
  const II = new Float32Array(n);
  const Ip = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    II[i] = guide[i] * guide[i];
    Ip[i] = guide[i] * p[i];
  }
  const corrI = boxBlur(II, w, h, r);
  const corrIp = boxBlur(Ip, w, h, r);
  const a = new Float32Array(n);
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const varI = corrI[i] - meanI[i] * meanI[i];
    const covIp = corrIp[i] - meanI[i] * meanP[i];
    a[i] = covIp / (varI + eps);
    b[i] = meanP[i] - a[i] * meanI[i];
  }
  const meanA = boxBlur(a, w, h, r);
  const meanB = boxBlur(b, w, h, r);
  const q = new Float32Array(n);
  for (let i = 0; i < n; i++) q[i] = meanA[i] * guide[i] + meanB[i];
  return q;
}

/**
 * Soft matte: guided-filter the hard alpha, clamp outside M_open,
 * feather inside the lip band so lips are never tinted.
 */
export function softMatte(
  alphaHard: Float32Array,
  luminance: Float32Array, // ROI luminance 0..1 as guide
  mOpen: Uint8Array,
  mLip: Uint8Array,
  w: number,
  h: number
): Float32Array {
  const t0 = performance.now();
  const r = Math.max(2, Math.round(0.006 * w)); // GF_R ~ 4px at 512px mouth width
  const q = guidedFilter(luminance, alphaHard, w, h, r, 1e-3);
  const n = w * h;
  const alpha = new Float32Array(n);
  // distance-to-M_open falloff inside lip band: simple 2px feather via blurred mLip edge
  for (let i = 0; i < n; i++) {
    let v = q[i];
    v = Math.max(0, Math.min(1, v));
    if (!mOpen[i]) v = 0;
    alpha[i] = v;
  }
  // Feather inside M_lip: multiply by falloff from the lip band (2px).
  // Approximate: blur the clamped alpha slightly only where mLip is set.
  const feathered = boxBlur(alpha, w, h, 2);
  for (let i = 0; i < n; i++) {
    if (mLip[i] && mOpen[i]) {
      // inside lip band: blend toward the blurred version (softens the edge)
      alpha[i] = alpha[i] * 0.5 + feathered[i] * 0.5;
    }
  }
  (alpha as unknown as { _ms?: number })._ms = performance.now() - t0;
  return alpha;
}
