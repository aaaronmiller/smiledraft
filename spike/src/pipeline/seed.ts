// Section 4: Colour Seed (imaging-pipeline.md).
// Zero-click first guess at teeth in CIELAB; source of automatic prompts.

import { imageDataToLab, percentile, mad, otsu, sigmoid, chroma, type Lab } from './lab';
import { open, close, fillSmallHoles, connectedComponents, dilate } from './morph';

export interface SeedResult {
  /** Binary seed mask (0/1) at ROI resolution. */
  seed: Uint8Array;
  /** Toothness map 0..1. */
  t: Float32Array;
  /** Gum candidate mask (a* > A_GUM) — SAM negative prompts. */
  gum: Uint8Array;
  /** Cavity candidate mask (L* < L_CAV) — SAM negative prompts. */
  cavity: Uint8Array;
  meanLab: Lab;
  gumLab: Lab;
  cavityLab: Lab;
  seedFraction: number; // fraction of M_open covered by seed
  stats: Record<string, number>;
}

export function colourSeed(
  roi: ImageData,
  mOpen: Uint8Array,
  mLip: Uint8Array,
  w: number,
  h: number
): SeedResult {
  const t0 = performance.now();
  const { L, A, B, C } = imageDataToLab(roi);
  const n = w * h;

  // Collect values inside M_open.
  const idx: number[] = [];
  for (let i = 0; i < n; i++) if (mOpen[i]) idx.push(i);
  const mOpenArea = idx.length;
  const lIn = new Float32Array(mOpenArea);
  const aIn = new Float32Array(mOpenArea);
  const cIn = new Float32Array(mOpenArea);
  for (let k = 0; k < mOpenArea; k++) {
    lIn[k] = L[idx[k]];
    aIn[k] = A[idx[k]];
    cIn[k] = C[idx[k]];
  }

  const L_CAV = Math.min(percentile(lIn, 15), 35);
  const medA = percentile(aIn, 50);
  const A_GUM = Math.max(14, medA + mad(aIn, medA));
  const L_T = otsu(lIn);
  const A_T = A_GUM - 4;
  const C_T = percentile(cIn, 70) + 6;

  // Toothness per pixel (only inside dilated M_open).
  const ringDilate = Math.max(1, Math.round(0.015 * Math.sqrt(mOpenArea)));
  const mOpenD = dilate(mOpen, w, h, ringDilate);
  const t = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (!mOpenD[i]) continue;
    t[i] =
      sigmoid(0.25 * (L[i] - L_T)) *
      sigmoid(0.35 * (A_T - A[i])) *
      sigmoid(0.2 * (C_T - C[i]));
  }

  // Cavity and gum candidates.
  const cavity = new Uint8Array(n);
  const gum = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (!mOpenD[i]) continue;
    if (L[i] < L_CAV) cavity[i] = 1;
    if (A[i] > A_GUM) gum[i] = 1;
  }

  // Seed: t > 0.5 minus cavity and gum, then morphology.
  let seed = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (mOpenD[i] && t[i] > 0.5 && !cavity[i] && !gum[i]) seed[i] = 1;
  }
  seed = open(seed, w, h, 2);
  seed = close(seed, w, h, 4);
  seed = fillSmallHoles(seed, w, h, Math.floor(0.005 * n));

  // Keep components: area over 0.3% of M_open area, intersecting central 70% of mouth width.
  const comps = connectedComponents(seed, w, h);
  // mouth width extent from M_open bbox
  let x0 = w, x1 = 0;
  for (let i = 0; i < n; i++) {
    if (!mOpen[i]) continue;
    const x = i % w;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
  }
  const mw = x1 - x0 || 1;
  const centralX0 = x0 + 0.15 * mw;
  const centralX1 = x1 - 0.15 * mw;
  const minArea = 0.003 * mOpenArea;
  const kept = new Uint8Array(n);
  for (const c of comps) {
    if (c.area < minArea) continue;
    if (c.maxX < centralX0 || c.minX > centralX1) continue;
    for (const p of c.pixels) kept[p] = 1;
  }
  seed = kept;

  // Statistics for fill/colour steps.
  let sL = 0, sA = 0, sB = 0, sN = 0;
  let gL = 0, gA = 0, gB = 0, gN = 0;
  let cL = 0, cA = 0, cB = 0, cN = 0;
  let tHigh = 0;
  for (let i = 0; i < n; i++) {
    if (seed[i]) { sL += L[i]; sA += A[i]; sB += B[i]; sN++; if (t[i] > 0.8) tHigh++; }
    if (gum[i] && mOpen[i]) { gL += L[i]; gA += A[i]; gB += B[i]; gN++; }
    if (cavity[i] && mOpen[i]) { cL += L[i]; cA += A[i]; cB += B[i]; cN++; }
  }
  const meanLab: Lab = sN ? { l: sL / sN, a: sA / sN, b: sB / sN } : { l: 70, a: 0, b: 8 };
  const gumLab: Lab = gN ? { l: gL / gN, a: gA / gN, b: gB / gN } : { l: 45, a: 25, b: 15 };
  const cavityLab: Lab = cN ? { l: cL / cN, a: cA / cN, b: cB / cN } : { l: 15, a: 5, b: 5 };

  return {
    seed,
    t,
    gum,
    cavity,
    meanLab,
    gumLab,
    cavityLab,
    seedFraction: mOpenArea ? sN / mOpenArea : 0,
    stats: {
      L_CAV, A_GUM, L_T, A_T, C_T,
      seedPx: sN,
      tHighFraction: sN ? tHigh / sN : 0,
      ms: performance.now() - t0,
    },
  };
}
