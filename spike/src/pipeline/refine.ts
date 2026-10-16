// Section 5: Promptable Refinement — SEED-ONLY path (imaging-pipeline.md 5.5).
// The spike starts here: confidence = 0.5*compactness + 0.5*fraction(t > 0.8).
// Real SAM 2.1 is attempted only if seed-only mean IoU < ~0.80 (see spike report).

import { convexHullArea } from './morph';

export interface RefineResult {
  /** Hard alpha (0/1 as Float32) at ROI resolution. */
  alphaHard: Float32Array;
  /** Seed-only confidence. */
  confidence: number;
  /** Compactness component. */
  compactness: number;
  /** High-toothness fraction component. */
  tHighFraction: number;
  source: 'auto+seed-only';
  /** Whether the real-SAM path would be triggered (confidence < 0.75). */
  samWouldTrigger: boolean;
}

export function refineSeedOnly(
  seed: Uint8Array,
  t: Float32Array,
  w: number,
  h: number
): RefineResult {
  const n = w * h;
  const pts: Array<[number, number]> = [];
  let seedArea = 0;
  let tHigh = 0;
  for (let i = 0; i < n; i++) {
    if (!seed[i]) continue;
    seedArea++;
    pts.push([i % w, (i / w) | 0]);
    if (t[i] > 0.8) tHigh++;
  }
  const hullArea = convexHullArea(pts);
  const compactness = hullArea > 0 ? seedArea / hullArea : 0;
  const tHighFraction = seedArea > 0 ? tHigh / seedArea : 0;
  const confidence = 0.5 * compactness + 0.5 * tHighFraction;

  const alphaHard = new Float32Array(n);
  for (let i = 0; i < n; i++) alphaHard[i] = seed[i] ? 1 : 0;

  return {
    alphaHard,
    confidence,
    compactness,
    tHighFraction,
    source: 'auto+seed-only',
    samWouldTrigger: confidence < 0.75,
  };
}
