/**
 * SPEC-031 support — conversion round-trips. The whiteness pipeline (§10)
 * converts sRGB → Lab → sRGB; a round trip that does not return must fail
 * here, not in the renderer.
 */
import { describe, expect, test } from "vitest";
import {
  labToSrgb,
  labToXyz,
  linearToSrgb,
  srgbToLab,
  srgbToLinear,
  srgbToXyz,
  xyzToLab,
  xyzToLinear,
  xyzToSrgb,
  type Lab,
  type Srgb,
} from "../color.js";

/** Deterministic PRNG (mulberry32) so the corpus is fixed across runs. */
function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const EDGE_CASES: Srgb[] = [
  { r: 0, g: 0, b: 0 },
  { r: 1, g: 1, b: 1 },
  { r: 1, g: 0, b: 0 },
  { r: 0, g: 1, b: 0 },
  { r: 0, g: 0, b: 1 },
  { r: 1, g: 1, b: 0 },
  { r: 0, g: 1, b: 1 },
  { r: 1, g: 0, b: 1 },
  { r: 0.5, g: 0.5, b: 0.5 },
  // Transfer-function threshold neighbourhoods (both segments).
  { r: 0.04045, g: 0.04045, b: 0.04045 },
  { r: 0.04044, g: 0.04046, b: 0.04045 },
  { r: 0.0031308, g: 0.5, b: 0.9 },
  // Tooth-like colours (warm near-whites), synthetic — not shade data.
  { r: 0.93, g: 0.88, b: 0.78 },
  { r: 0.85, g: 0.78, b: 0.66 },
  { r: 0.98, g: 0.95, b: 0.9 },
];

const rand = mulberry32(0x5d1ed);
const RANDOM_CORPUS: Srgb[] = Array.from({ length: 2000 }, () => ({
  r: rand(),
  g: rand(),
  b: rand(),
}));

const CORPUS = [...EDGE_CASES, ...RANDOM_CORPUS];

describe("SPEC-031 conversion round-trips", () => {
  test("SPEC-031 sRGB -> Lab -> sRGB round-trips within 1e-3", () => {
    let worst = 0;
    for (const c of CORPUS) {
      const back = labToSrgb(srgbToLab(c));
      worst = Math.max(
        worst,
        Math.abs(back.r - c.r),
        Math.abs(back.g - c.g),
        Math.abs(back.b - c.b),
      );
    }
    expect(worst).toBeLessThan(1e-3);
  });

  test("SPEC-031 sRGB -> linear -> sRGB round-trips within 1e-6", () => {
    let worst = 0;
    for (const c of CORPUS) {
      const back = linearToSrgb(srgbToLinear(c));
      worst = Math.max(
        worst,
        Math.abs(back.r - c.r),
        Math.abs(back.g - c.g),
        Math.abs(back.b - c.b),
      );
    }
    expect(worst).toBeLessThan(1e-6);
  });

  test("SPEC-031 XYZ -> Lab -> XYZ round-trips within 1e-9 relative", () => {
    let worst = 0;
    for (const c of CORPUS) {
      const xyz = srgbToXyz(c);
      const back = labToXyz(xyzToLab(xyz));
      for (const [a, b] of [
        [xyz.x, back.x],
        [xyz.y, back.y],
        [xyz.z, back.z],
      ] as const) {
        const denom = Math.max(Math.abs(a), 1e-12);
        worst = Math.max(worst, Math.abs(a - b) / denom);
      }
    }
    expect(worst).toBeLessThan(1e-9);
  });

  test("SPEC-031 D65 white maps to Lab(100, 0, 0)", () => {
    const lab = srgbToLab({ r: 1, g: 1, b: 1 });
    // L carries the published matrix's 7-digit rounding (Y row sums to
    // 1.0000001, not exactly 1), so the bar is 1e-4, not 1e-6.
    expect(Math.abs(lab.L - 100)).toBeLessThan(1e-4);
    expect(Math.abs(lab.a)).toBeLessThan(1e-4);
    expect(Math.abs(lab.b)).toBeLessThan(1e-4);
  });

  test("SPEC-031 black maps to Lab(0, 0, 0)", () => {
    const lab = srgbToLab({ r: 0, g: 0, b: 0 });
    expect(lab.L).toBe(0);
    expect(lab.a).toBe(0);
    expect(lab.b).toBe(0);
  });

  test("SPEC-031 transfer function is continuous at the segment boundary", () => {
    const e = 1e-9;
    const lo = srgbToLinear({ r: 0.04045 - e, g: 0, b: 0 });
    const hi = srgbToLinear({ r: 0.04045 + e, g: 0, b: 0 });
    expect(Math.abs(lo.r - hi.r)).toBeLessThan(1e-6);
    const lin = xyzToLinear(srgbToXyz({ r: 1, g: 1, b: 1 }));
    expect(lin.r).toBeCloseTo(1, 6);
    expect(lin.g).toBeCloseTo(1, 6);
    expect(lin.b).toBeCloseTo(1, 6);
  });

  test("SPEC-031 xyzToSrgb clamps out-of-gamut XYZ into [0, 1]", () => {
    // Lab far outside sRGB gamut must not produce NaN or out-of-range sRGB.
    const wild: Lab = { L: 50, a: 120, b: 120 };
    const s = labToSrgb(wild);
    for (const v of [s.r, s.g, s.b]) {
      expect(Number.isFinite(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  test("SPEC-031 sRGB primaries land in the expected Lab neighbourhoods", () => {
    // Sanity orientation check: red is light/magenta-yellow, blue is dark/blue.
    const red = srgbToLab({ r: 1, g: 0, b: 0 });
    const blue = srgbToLab({ r: 0, g: 0, b: 1 });
    expect(red.L).toBeGreaterThan(blue.L);
    expect(red.a).toBeGreaterThan(0);
    expect(red.b).toBeGreaterThan(0);
    expect(blue.b).toBeLessThan(0);
    expect(xyzToSrgb(srgbToXyz({ r: 0.2, g: 0.4, b: 0.6 })).g).toBeCloseTo(0.4, 6);
  });
});
