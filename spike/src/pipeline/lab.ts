// sRGB <-> CIELAB (D65) conversions. CPU path for the spike.
// Matches the spec's working-space intent (imaging-pipeline.md section 10.1).

export interface Lab {
  l: number;
  a: number;
  b: number;
}

function srgbToLinear(c: number): number {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linearToSrgb(c: number): number {
  const v = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return Math.min(255, Math.max(0, Math.round(v * 255)));
}

/** sRGB (0-255) -> CIELAB D65. */
export function srgbToLab(r: number, g: number, b: number): Lab {
  const R = srgbToLinear(r);
  const G = srgbToLinear(g);
  const B = srgbToLinear(b);
  // sRGB -> XYZ D65
  let x = (R * 0.4124564 + G * 0.3575761 + B * 0.1804375) / 0.95047;
  let y = (R * 0.2126729 + G * 0.7151522 + B * 0.072175) / 1.0;
  let z = (R * 0.0193339 + G * 0.119192 + B * 0.9503041) / 1.08883;
  const f = (t: number) =>
    t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  x = f(x);
  y = f(y);
  z = f(z);
  return { l: 116 * y - 16, a: 500 * (x - y), b: 200 * (y - z) };
}

/** CIELAB D65 -> sRGB (0-255). */
export function labToSrgb(L: number, a: number, b: number): [number, number, number] {
  let y = (L + 16) / 116;
  let x = a / 500 + y;
  let z = y - b / 200;
  const fInv = (t: number) => {
    const t3 = t * t * t;
    return t3 > 0.008856 ? t3 : (t - 16 / 116) / 7.787;
  };
  x = 0.95047 * fInv(x);
  y = 1.0 * fInv(y);
  z = 1.08883 * fInv(z);
  const R = x * 3.2404542 + y * -1.5371385 + z * -0.4985314;
  const G = x * -0.969266 + y * 1.8760108 + z * 0.041556;
  const B = x * 0.0556434 + y * -0.2040259 + z * 1.0572252;
  return [linearToSrgb(R), linearToSrgb(G), linearToSrgb(B)];
}

export function chroma(lab: Lab): number {
  return Math.hypot(lab.a, lab.b);
}

/** Convert a whole ImageData to planar Lab Float32Arrays. */
export function imageDataToLab(
  img: ImageData
): { L: Float32Array; A: Float32Array; B: Float32Array; C: Float32Array } {
  const n = img.width * img.height;
  const L = new Float32Array(n);
  const A = new Float32Array(n);
  const Bc = new Float32Array(n);
  const C = new Float32Array(n);
  const d = img.data;
  for (let i = 0; i < n; i++) {
    const lab = srgbToLab(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
    L[i] = lab.l;
    A[i] = lab.a;
    Bc[i] = lab.b;
    C[i] = Math.hypot(lab.a, lab.b);
  }
  return { L, A, B: Bc, C };
}

/** Percentile of a Float32Array (copies and sorts). */
export function percentile(values: Float32Array, p: number): number {
  const arr = Array.from(values);
  arr.sort((x, y) => x - y);
  if (arr.length === 0) return NaN;
  const idx = Math.min(arr.length - 1, Math.max(0, Math.floor((p / 100) * arr.length)));
  return arr[idx];
}

/** Median absolute deviation. */
export function mad(values: Float32Array, med?: number): number {
  const m = med !== undefined ? med : percentile(values, 50);
  const dev = new Float32Array(values.length);
  for (let i = 0; i < values.length; i++) dev[i] = Math.abs(values[i] - m);
  return percentile(dev, 50);
}

/** Otsu threshold for values in [0, 100] (L* range). */
export function otsu(values: Float32Array, min = 0, max = 100, bins = 64): number {
  const hist = new Float64Array(bins);
  for (let i = 0; i < values.length; i++) {
    const b = Math.min(bins - 1, Math.max(0, Math.floor(((values[i] - min) / (max - min)) * bins)));
    hist[b]++;
  }
  const total = values.length;
  let sum = 0;
  for (let b = 0; b < bins; b++) sum += b * hist[b];
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let bestVar = -1;
  for (let b = 0; b < bins; b++) {
    wB += hist[b];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += b * hist[b];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const v = wB * wF * (mB - mF) * (mB - mF);
    if (v > bestVar) {
      bestVar = v;
      best = b;
    }
  }
  return min + ((best + 0.5) / bins) * (max - min);
}

export function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}
