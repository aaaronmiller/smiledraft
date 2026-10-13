/**
 * color-constants.ts — single source of truth for colour-math constants.
 *
 * WHY THIS FILE EXISTS (constant-sharing approach, WP-03):
 * imaging-pipeline.md §10.1 requires the CPU shade engine and the GPU shaders
 * to use identical conversion constants. Rather than duplicating literals in
 * TypeScript and GLSL (which drift), every constant below is declared exactly
 * once here. `scripts/gen-color-glsl.ts` renders these same values into
 * `src/lib/shade/color.glsl`, and `glsl-parity.test.ts` fails the build if the
 * checked-in GLSL does not match what the generator produces from this file.
 *
 * Value provenance (all standard, device-independent definitions):
 * - sRGB transfer function and primaries: IEC 61966-2-1 (sRGB), D65 white.
 * - XYZ matrices: the sRGB (D65) matrices as published by the ICC/Bruce
 *   Lindbloom (sRGB→XYZ) and their matrix inverse (XYZ→sRGB), rounded to the
 *   7 significant digits at which they are conventionally published.
 * - CIELAB epsilon/kappa: CIE 15:2004 (epsilon = 216/24389, kappa = 24389/27).
 * - D65 white point: CIE 1931 2° observer, normalised to Y = 1.
 * - CIEDE2000 weighting constants: Sharma, Wu & Dalal (2005), kL = kC = kH = 1.
 *
 * Per shade-calibration.md §5 this file ships NO shade-library Lab values —
 * conversions only. Shade tab data (with cited sources) belongs to WP-13.
 */

/** sRGB (D65) → CIE XYZ matrix, rows of the 3×3 matrix. */
export const SRGB_TO_XYZ: readonly (readonly [number, number, number])[] = [
  [0.4124564, 0.3575761, 0.1804375],
  [0.2126729, 0.7151522, 0.072175],
  [0.0193339, 0.119192, 0.9503041],
] as const;

/** CIE XYZ → sRGB (D65) matrix (inverse of SRGB_TO_XYZ), rows. */
export const XYZ_TO_SRGB: readonly (readonly [number, number, number])[] = [
  [3.2404542, -1.5371385, -0.4985314],
  [-0.969266, 1.8760108, 0.041556],
  [0.0556434, -0.2040259, 1.0572252],
] as const;

/** D65 reference white (CIE 1931 2°), Y normalised to 1. */
export const D65_WHITE: readonly [number, number, number] = [
  0.95047, 1.0, 1.08883,
] as const;

/** sRGB opto-electronic transfer function (sRGB → linear) parameters. */
export const SRGB_TRANSFER = {
  /** Below this sRGB value the transfer is linear. */
  threshold: 0.04045,
  /** Slope of the linear segment. */
  linearSlope: 12.92,
  /** Exponent of the power segment. */
  gamma: 2.4,
  /** Offset/scale of the power segment: ((c + a) / (1 + a))^gamma. */
  offset: 0.055,
  /** 1 + offset. */
  offsetPlusOne: 1.055,
} as const;

/** Inverse transfer function (linear → sRGB) parameters. */
export const LINEAR_TRANSFER = {
  /** Below this linear value the transfer is linear. */
  threshold: 0.0031308,
  linearSlope: 12.92,
  invGamma: 1 / 2.4,
  offset: 0.055,
  offsetPlusOne: 1.055,
} as const;

/** CIELAB (CIE 15:2004) parameters. */
export const CIELAB = {
  /** epsilon = 216/24389 — below this, L* uses the linear segment. */
  epsilon: 216 / 24389,
  /** kappa = 24389/27 — slope of the linear segment. */
  kappa: 24389 / 27,
} as const;

/** CIEDE2000 parametric factors (Sharma, Wu & Dalal 2005); reference conditions. */
export const CIEDE2000 = {
  kL: 1,
  kC: 1,
  kH: 1,
} as const;

export const PI = Math.PI;
export const DEG_TO_RAD = Math.PI / 180;
export const RAD_TO_DEG = 180 / Math.PI;
