/**
 * color.ts — pure colour-math library for SmileDraft (WP-03).
 *
 * Supports SPEC-031 (whiteness adjustments happen in CIELAB, per
 * imaging-pipeline.md §10) and SPEC-070 (shade-library matching needs
 * perceptually uniform comparison, i.e. CIEDE2000, per shade-calibration.md).
 *
 * Pure functions, zero dependencies, no network calls, no I/O.
 * Reference white is D65 throughout (sRGB's white), matching the pipeline's
 * "convert to sRGB for analysis so Lab values are comparable" (§3).
 *
 * Per shade-calibration.md §5: conversions only — no shade tab Lab values
 * are defined here.
 */

import {
  CIELAB,
  CIEDE2000,
  D65_WHITE,
  DEG_TO_RAD,
  LINEAR_TRANSFER,
  RAD_TO_DEG,
  SRGB_TO_XYZ,
  SRGB_TRANSFER,
  XYZ_TO_SRGB,
} from "./color-constants.js";

/** sRGB colour, components in [0, 1]. */
export interface Srgb {
  r: number;
  g: number;
  b: number;
}

/** Linear-light sRGB colour, components nominally in [0, 1] (may exceed gamut). */
export interface LinearRgb {
  r: number;
  g: number;
  b: number;
}

/** CIE XYZ tristimulus, D65, Y nominally in [0, 1]. */
export interface Xyz {
  x: number;
  y: number;
  z: number;
}

/** CIELAB, D65: L in [0, 100], a/b roughly in [-128, 127]. */
export interface Lab {
  L: number;
  a: number;
  b: number;
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** sRGB → linear-light RGB (IEC 61966-2-1 transfer function). */
export function srgbToLinear(c: Srgb): LinearRgb {
  const f = (u: number): number => {
    const v = clamp01(u);
    return v <= SRGB_TRANSFER.threshold
      ? v / SRGB_TRANSFER.linearSlope
      : Math.pow(
          (v + SRGB_TRANSFER.offset) / SRGB_TRANSFER.offsetPlusOne,
          SRGB_TRANSFER.gamma,
        );
  };
  return { r: f(c.r), g: f(c.g), b: f(c.b) };
}

/** Linear-light RGB → sRGB (inverse IEC 61966-2-1 transfer function). */
export function linearToSrgb(c: LinearRgb): Srgb {
  const f = (u: number): number => {
    const v = u <= 0 ? 0 : u; // keep out-of-gamut negatives linear; no pow() on negatives
    const s =
      v <= LINEAR_TRANSFER.threshold
        ? v * LINEAR_TRANSFER.linearSlope
        : LINEAR_TRANSFER.offsetPlusOne * Math.pow(v, LINEAR_TRANSFER.invGamma) -
          LINEAR_TRANSFER.offset;
    return clamp01(s);
  };
  return { r: f(c.r), g: f(c.g), b: f(c.b) };
}

type Row3 = readonly [number, number, number];

function applyMatrix3(m: readonly Row3[], r: number, g: number, b: number): Row3 {
  const row = (i: number): number => {
    const rr = m[i];
    if (rr === undefined) throw new Error("matrix row missing");
    return rr[0] * r + rr[1] * g + rr[2] * b;
  };
  return [row(0), row(1), row(2)];
}

/** Linear-light sRGB → CIE XYZ (D65). */
export function linearToXyz(c: LinearRgb): Xyz {
  const [x, y, z] = applyMatrix3(SRGB_TO_XYZ, c.r, c.g, c.b);
  return { x, y, z };
}

/** CIE XYZ (D65) → linear-light sRGB. Result may lie outside [0, 1] (out of gamut). */
export function xyzToLinear(c: Xyz): LinearRgb {
  const [r, g, b] = applyMatrix3(XYZ_TO_SRGB, c.x, c.y, c.z);
  return { r, g, b };
}

/** sRGB → CIE XYZ (D65), via linear light. */
export function srgbToXyz(c: Srgb): Xyz {
  return linearToXyz(srgbToLinear(c));
}

/** CIE XYZ (D65) → sRGB. Out-of-gamut results are clamped to [0, 1]. */
export function xyzToSrgb(c: Xyz): Srgb {
  return linearToSrgb(xyzToLinear(c));
}

const labF = (t: number): number =>
  t > CIELAB.epsilon ? Math.cbrt(t) : (CIELAB.kappa * t + 16) / 116;

const labFInv = (t: number): number => {
  const t3 = t * t * t;
  return t3 > CIELAB.epsilon ? t3 : (116 * t - 16) / CIELAB.kappa;
};

/** CIE XYZ (D65) → CIELAB (CIE 15:2004). */
export function xyzToLab(c: Xyz): Lab {
  const fx = labF(c.x / D65_WHITE[0]);
  const fy = labF(c.y / D65_WHITE[1]);
  const fz = labF(c.z / D65_WHITE[2]);
  return { L: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) };
}

/** CIELAB → CIE XYZ (D65). */
export function labToXyz(c: Lab): Xyz {
  const fy = (c.L + 16) / 116;
  const fx = fy + c.a / 500;
  const fz = fy - c.b / 200;
  return {
    x: labFInv(fx) * D65_WHITE[0],
    y: labFInv(fy) * D65_WHITE[1],
    z: labFInv(fz) * D65_WHITE[2],
  };
}

/** sRGB → CIELAB (D65). The pipeline's working space (§10.1). */
export function srgbToLab(c: Srgb): Lab {
  return xyzToLab(srgbToXyz(c));
}

/** CIELAB (D65) → sRGB. Out-of-gamut results are clamped to [0, 1]. */
export function labToSrgb(c: Lab): Srgb {
  return xyzToSrgb(labToXyz(c));
}

// ---------------------------------------------------------------------------
// CIEDE2000 colour difference (Sharma, Wu & Dalal, 2005), kL = kC = kH = 1.
//
// Used by the shade engine for nearest-tab estimates (SPEC-072/SPEC-074);
// validated against the authors' 34 published reference pairs.
// ---------------------------------------------------------------------------

/** Cosine/sine of an angle given in degrees (the formula is specified in degrees). */
const cosd = (deg: number): number => Math.cos(deg * DEG_TO_RAD);
const sind = (deg: number): number => Math.sin(deg * DEG_TO_RAD);

/** Chroma-prime hue angle in [0, 360); indeterminate hue (a'=b'=0) maps to 0. */
function huePrime(aPrime: number, b: number): number {
  if (aPrime === 0 && b === 0) return 0;
  const h = Math.atan2(b, aPrime) * RAD_TO_DEG;
  return h >= 0 ? h : h + 360;
}

/**
 * CIEDE2000 colour difference between two CIELAB colours (D65).
 * Symmetric in its arguments; 0 for identical colours; ~1.0 ≈ just noticeable.
 */
export function ciede2000(lab1: Lab, lab2: Lab): number {
  const { kL, kC, kH } = CIEDE2000;

  const c1 = Math.hypot(lab1.a, lab1.b);
  const c2 = Math.hypot(lab2.a, lab2.b);
  const cBar = (c1 + c2) / 2;

  const cBar7 = Math.pow(cBar, 7);
  const g = 0.5 * (1 - Math.sqrt(cBar7 / (cBar7 + Math.pow(25, 7))));

  const a1p = (1 + g) * lab1.a;
  const a2p = (1 + g) * lab2.a;
  const c1p = Math.hypot(a1p, lab1.b);
  const c2p = Math.hypot(a2p, lab2.b);
  const h1p = huePrime(a1p, lab1.b);
  const h2p = huePrime(a2p, lab2.b);

  const dLp = lab2.L - lab1.L;
  const dCp = c2p - c1p;

  let dhp: number;
  if (c1p * c2p === 0) {
    dhp = 0;
  } else {
    const dh = h2p - h1p;
    dhp = Math.abs(dh) <= 180 ? dh : dh > 180 ? dh - 360 : dh + 360;
  }
  const dHp = 2 * Math.sqrt(c1p * c2p) * sind(dhp / 2);

  const lBarp = (lab1.L + lab2.L) / 2;
  const cBarp = (c1p + c2p) / 2;

  let hBarp: number;
  if (c1p * c2p === 0) {
    hBarp = h1p + h2p;
  } else {
    const hs = h1p + h2p;
    hBarp =
      Math.abs(h1p - h2p) <= 180 ? hs / 2 : hs < 360 ? (hs + 360) / 2 : (hs - 360) / 2;
  }

  const t =
    1 -
    0.17 * cosd(hBarp - 30) +
    0.24 * cosd(2 * hBarp) +
    0.32 * cosd(3 * hBarp + 6) -
    0.2 * cosd(4 * hBarp - 63);

  const dTheta = 30 * Math.exp(-Math.pow((hBarp - 275) / 25, 2));

  const cBarp7 = Math.pow(cBarp, 7);
  const rc = 2 * Math.sqrt(cBarp7 / (cBarp7 + Math.pow(25, 7)));

  const lBarp50 = lBarp - 50;
  const sl = 1 + (0.015 * lBarp50 * lBarp50) / Math.sqrt(20 + lBarp50 * lBarp50);
  const sc = 1 + 0.045 * cBarp;
  const sh = 1 + 0.015 * cBarp * t;
  const rt = -sind(2 * dTheta) * rc;

  const dl = dLp / (kL * sl);
  const dc = dCp / (kC * sc);
  const dh = dHp / (kH * sh);

  return Math.sqrt(dl * dl + dc * dc + dh * dh + rt * dc * dh);
}
