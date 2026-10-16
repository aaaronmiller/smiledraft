// WP-00 spike pipeline orchestrator.
// Sections 2 (face) -> 3 (ROI) -> 4 (seed) -> 5 (refine, seed-only) ->
// 6 (matte) -> 7/8 (arches, divisions) -> 9 (warp, on demand).

import { initFace, analyzeFace } from './face';
import { buildRoi, type RoiResult } from './roi';
import { colourSeed } from './seed';
import { samRefine, fuseSamMask, initSam, samAvailable } from './sam';
import { refineSeedOnly } from './refine';
import { softMatte } from './matte';
import { splitArches } from './arches';
import { renderWarp, computeWarpDebug, type WarpParams, type WarpDebug } from './warp';
import { imageDataToLab } from './lab';
import type { PipelineResult, QualityGate } from './types';

export const ANALYSIS_EDGE = 1536;

interface CachedImage {
  url: string;
  analysis: HTMLCanvasElement;
  analysisW: number;
  analysisH: number;
  scale: number; // analysis / original
}

const imageCache = new Map<string, Promise<CachedImage>>();

async function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`failed to load ${url}`));
    img.src = url;
  });
}

function getCachedImage(url: string): Promise<CachedImage> {
  let p = imageCache.get(url);
  if (!p) {
    p = (async () => {
      const img = await loadImage(url);
      const scale = Math.min(1, ANALYSIS_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
      const aw = Math.round(img.naturalWidth * scale);
      const ah = Math.round(img.naturalHeight * scale);
      const c = document.createElement('canvas');
      c.width = aw; c.height = ah;
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, aw, ah);
      return { url, analysis: c, analysisW: aw, analysisH: ah, scale };
    })();
    imageCache.set(url, p);
  }
  return p;
}

export async function initPipeline(
  modelUrl: string,
  wasmUrl: string,
  samEncoderUrl: string,
  samDecoderUrl: string
): Promise<void> {
  await initFace(wasmUrl, modelUrl);
  // SAM is optional in the browser: if onnxruntime-web fails (e.g. no
  // SharedArrayBuffer over file://), the pipeline falls back to seed-only
  // and the eval harness uses the Node SAM backend instead.
  try {
    await initSam(samEncoderUrl, samDecoderUrl);
  } catch (e) {
    console.warn('[pipeline] SAM init failed, using seed-only fallback:', (e as Error).message);
  }
}

interface RunState {
  cached: CachedImage;
  roi: RoiResult;
  result: PipelineResult;
  /** Soft alpha at ROI resolution (for warp rendering). */
  alphaRoi: Float32Array;
}

/** Per-image pipeline state (so renderVariant reuses the analysis). */
const stateCache = new Map<string, Promise<RunState>>();

/** Seed-stage intermediates for SAM refinement (also used by the Node eval backend).
 * Binary data is base64-encoded: Playwright's structured clone of large
 * typed arrays is pathologically slow (~100s for 8MB); base64 strings
 * transfer in <1s. */
export interface SeedIntermediates {
  ok: boolean;
  /** ROI RGB pixels as base64 (w*h*3 bytes). */
  roiRgbB64: string;
  w: number;
  h: number;
  /** Binary masks as base64. */
  seedB64: string;
  /** Toothness as base64 of Uint8 (t*255). */
  tB64: string;
  gumB64: string;
  cavityB64: string;
  mOpenB64: string;
  mLipB64: string;
}

function u8ToB64(u8: Uint8Array): string {
  let bin = '';
  const chunk = 8192;
  for (let i = 0; i < u8.length; i += chunk) {
    bin += String.fromCharCode(...u8.subarray(i, i + chunk));
  }
  return btoa(bin);
}

/** Cached ROI for renderSamAlpha (set by runToSeed). */
let cachedRoi: RoiResult | null = null;

function b64ToU8(b64: string): Uint8Array {
  const bin = atob(b64);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
}

/**
 * Render a ROI-resolution hard alpha back to analysis resolution.
 * Takes base64-encoded Float32 alpha (see runToSeed note on transfer).
 * Used by the SAM eval path (Node computes the mask, browser maps it).
 */
export function renderSamAlpha(alphaHardB64: string): { alphaB64: string; w: number; h: number } {
  if (!cachedRoi) throw new Error('renderSamAlpha: no cached ROI (call runToSeed first)');
  const f32 = new Float32Array(b64ToU8(alphaHardB64).buffer);
  const canvas = cachedRoi.renderAlphaToImage(f32);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const alpha = new Float32Array(canvas.width * canvas.height);
  for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4] / 255;
  return { alphaB64: u8ToB64(new Uint8Array(alpha.buffer)), w: canvas.width, h: canvas.height };
}
export interface SeedIntermediates {
  ok: boolean;
  /** ROI RGB pixels (Uint8, w*h*3). */
  roiRgb: Uint8Array;
  w: number;
  h: number;
  seed: Uint8Array;
  t: Float32Array;
  gum: Uint8Array;
  cavity: Uint8Array;
  mOpen: Uint8Array;
  mLip: Uint8Array;
}

/**
 * Run pipeline steps 1-4 (load, face, ROI, seed) and return intermediates.
 * Used by the SAM refinement path.
 */
export async function runToSeed(imageUrl: string): Promise<SeedIntermediates> {
  const fail = (): SeedIntermediates => ({
    ok: false, roiRgbB64: '', w: 0, h: 0,
    seedB64: '', tB64: '', gumB64: '', cavityB64: '', mOpenB64: '', mLipB64: '',
  });
  try {
    // 1-2. Load + face analyse (same as getRunState).
    const cached = await getCachedImage(imageUrl);
    const { analysis, analysisW, analysisH } = cached;
    const face = analyzeFace(analysis, analysisW, analysisH);
    // (analyzeFace throws on NO_FACE; caught below -> fail())

    // 3. ROI.
    const roi = buildRoi(analysis, face.landmarks);
    const rw = roi.w, rh = roi.h;
    const mOpen = roi.mOpen;
    const mLip = roi.mLip;
    cachedRoi = roi;

    // ROI RGB pixels.
    const roiCtx = roi.canvas.getContext('2d', { willReadFrequently: true })!;
    const roiData = roiCtx.getImageData(0, 0, rw, rh).data;
    const roiRgb = new Uint8Array(rw * rh * 3);
    for (let i = 0; i < rw * rh; i++) {
      roiRgb[i * 3] = roiData[i * 4];
      roiRgb[i * 3 + 1] = roiData[i * 4 + 1];
      roiRgb[i * 3 + 2] = roiData[i * 4 + 2];
    }

    // 4. Seed.
    const seedRes = colourSeed(roi.imageData, mOpen, mLip, rw, rh);
    // Quantize toothness to Uint8 for transfer (thresholds 0.8/0.35 survive).
    const tQuant = new Uint8Array(rw * rh);
    for (let i = 0; i < tQuant.length; i++) tQuant[i] = Math.round(seedRes.t[i] * 255);

    return {
      ok: true,
      roiRgbB64: u8ToB64(roiRgb),
      w: rw, h: rh,
      seedB64: u8ToB64(seedRes.seed),
      tB64: u8ToB64(tQuant),
      gumB64: u8ToB64(seedRes.gum),
      cavityB64: u8ToB64(seedRes.cavity),
      mOpenB64: u8ToB64(mOpen),
      mLipB64: u8ToB64(mLip),
    };
  } catch {
    return fail();
  }
}

export async function runPipeline(imageUrl: string): Promise<PipelineResult> {
  const st = await getRunState(imageUrl);
  return st.result;
}

async function getRunState(imageUrl: string): Promise<RunState> {
  let p = stateCache.get(imageUrl);
  if (!p) {
    p = (async () => {
      const timings: Record<string, number> = {};
      const cached = await getCachedImage(imageUrl);
      const { analysis, analysisW, analysisH } = cached;

      // 2. Face analysis.
      let t = performance.now();
      const face = analyzeFace(analysis, analysisW, analysisH);
      timings.faceMs = performance.now() - t;
      const gates: QualityGate[] = [...face.gates];
      const blocked = gates.some((g) => g.severity === 'block');
      if (blocked) {
        throw Object.assign(new Error('blocked: ' + gates.filter((g) => g.severity === 'block').map((g) => g.code).join(',')),
          { gates, timings });
      }

      // 3. ROI.
      t = performance.now();
      const roi = buildRoi(analysis, face.landmarks);
      timings.roiMs = performance.now() - t;
      const { w: rw, h: rh, imageData, mOpen, mLip } = roi;

      // Luminance for matte/arches (0..255).
      const lum = new Float32Array(rw * rh);
      const lum01 = new Float32Array(rw * rh);
      const d = imageData.data;
      for (let i = 0; i < rw * rh; i++) {
        const v = 0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2];
        lum[i] = v;
        lum01[i] = v / 255;
      }
      // TOO_DARK / TOO_BLURRY gates on the ROI.
      const roiLum: number[] = [];
      for (let i = 0; i < rw * rh; i++) if (mOpen[i]) roiLum.push(lum[i] / 2.55);
      roiLum.sort((a, b) => a - b);
      const medL = roiLum.length ? roiLum[Math.floor(roiLum.length / 2)] : 0;
      if (medL < 25) gates.push({ code: 'TOO_DARK', severity: 'warn', detail: `Median L* ${medL.toFixed(0)} in mouth.` });
      // Laplacian variance (downsampled for speed).
      let lapSum = 0, lapSq = 0, lapN = 0;
      for (let y = 2; y < rh - 2; y += 2) {
        for (let x = 2; x < rw - 2; x += 2) {
          if (!mOpen[y * rw + x]) continue;
          const lap = 4 * lum[y * rw + x] - lum[y * rw + x - 1] - lum[y * rw + x + 1] - lum[(y - 1) * rw + x] - lum[(y + 1) * rw + x];
          lapSum += lap; lapSq += lap * lap; lapN++;
        }
      }
      const lapVar = lapN > 1 ? (lapSq - (lapSum * lapSum) / lapN) / lapN : 0;
      if (lapVar < 60) gates.push({ code: 'TOO_BLURRY', severity: 'warn', detail: `Laplacian variance ${lapVar.toFixed(0)}.` });

      // 4. Colour seed.
      t = performance.now();
      const seedRes = colourSeed(imageData, mOpen, mLip, rw, rh);
      timings.seedMs = performance.now() - t;
      if (seedRes.seedFraction < 0.03) {
        gates.push({ code: 'TEETH_NOT_VISIBLE', severity: 'block', detail: 'Too few tooth-like pixels found.' });
        throw Object.assign(new Error('blocked: TEETH_NOT_VISIBLE'), { gates, timings });
      }

      // 5. Refine (SAM 2.1 tiny if available, else seed-only fallback).
      t = performance.now();
      let ref: {
        alphaHard: Float32Array; confidence: number; source: string;
        tier?: string; agreement?: number; maskIndex?: number; predictedIou?: number;
      };
      if (samAvailable()) {
        const samDec = await samRefine(
          imageUrl, roi.canvas,
          seedRes.seed, seedRes.t, seedRes.gum, seedRes.cavity,
          mOpen, mLip, rw, rh
        );
        const fused = fuseSamMask(samDec.mask, samDec.agreement, seedRes.seed, seedRes.t, mOpen, rw, rh);
        const samMs = (samRefine as unknown as { lastMs?: { encMs: number; decMs: number } }).lastMs;
        timings.refineMs = performance.now() - t;
        timings.samEncMs = samMs?.encMs ?? 0;
        timings.samDecMs = samMs?.decMs ?? 0;
        ref = {
          alphaHard: fused.alphaHard,
          confidence: fused.confidence,
          source: fused.source,
          tier: fused.tier,
          agreement: samDec.agreement,
          maskIndex: samDec.maskIndex,
          predictedIou: samDec.predictedIou,
        };
      } else {
        const seedRef = refineSeedOnly(seedRes.seed, seedRes.t, rw, rh);
        timings.refineMs = performance.now() - t;
        ref = {
          alphaHard: seedRef.alphaHard,
          confidence: seedRef.confidence,
          source: 'auto+seed-only',
        };
      }

      // 6. Soft matte.
      t = performance.now();
      const alphaRoi = softMatte(ref.alphaHard, lum01, mOpen, mLip, rw, rh);
      timings.matteMs = performance.now() - t;

      // 7/8. Arches + divisions.
      t = performance.now();
      const midX = roi.toRoi(face.mouthCx, face.mouthCy)[0];
      const { arch, divisions } = splitArches(alphaRoi, lum, rw, rh, midX, 512, seedRes.stats.L_CAV);
      timings.archMs = performance.now() - t;

      // Map alpha back to analysis-image resolution.
      t = performance.now();
      const alphaCanvas = roi.renderAlphaToImage(alphaRoi);
      const actx = alphaCanvas.getContext('2d', { willReadFrequently: true })!;
      const aData = actx.getImageData(0, 0, analysisW, analysisH);
      const alpha = new Float32Array(analysisW * analysisH);
      for (let i = 0; i < alpha.length; i++) alpha[i] = aData.data[i * 4] / 255;
      timings.remapMs = performance.now() - t;

      timings.totalMs = timings.faceMs + timings.roiMs + timings.seedMs + timings.refineMs + timings.matteMs + timings.archMs;

      const result: PipelineResult = {
        ok: true,
        gates,
        timings,
        alpha,
        analysisW,
        analysisH,
        confidence: ref.confidence,
        source: ref.source,
        arch,
        divisions,
        seedStats: {
          meanLab: seedRes.meanLab,
          gumLab: seedRes.gumLab,
          cavityLab: seedRes.cavityLab,
          seedFraction: seedRes.seedFraction,
        },
        debug: {
          samTier: ref.tier ?? 'n/a',
          samAgreement: ref.agreement ?? -1,
          samMaskIndex: ref.maskIndex ?? -1,
          samPredictedIou: ref.predictedIou ?? -1,
          mouthW: face.mouthW,
          yawDeg: face.yawDeg,
          pitchDeg: face.pitchDeg,
          lapVar,
          medL,
        },
      };
      return { cached, roi, result, alphaRoi };
    })();
    stateCache.set(imageUrl, p);
  }
  return p;
}

/** Noise sigma estimate (MAD of high-pass luminance) for grain. */
function estimateNoise(roi: RoiResult): number {
  const { imageData, w, h, mOpen } = roi;
  const d = imageData.data;
  const n = w * h;
  const lum = new Float32Array(n);
  for (let i = 0; i < n; i++) lum[i] = 0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2];
  const hp: number[] = [];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (!mOpen[i]) continue;
      const v = lum[i] - (lum[i - 1] + lum[i + 1] + lum[i - w] + lum[i + w]) / 4;
      hp.push(Math.abs(v));
    }
  }
  hp.sort((a, b) => a - b);
  const med = hp.length ? hp[Math.floor(hp.length / 2)] : 2;
  return Math.min(8, Math.max(1, med * 1.4826));
}

/** Diagnostic: warp precompute (measured gaps, alpha-constrained bottoms). */
export async function debugWarpInputs(imageUrl: string): Promise<WarpDebug> {
  const st = await getRunState(imageUrl);
  const { imageData, mOpen } = st.roi;
  return computeWarpDebug({
    roiImage: imageData,
    alpha: st.alphaRoi,
    mOpen,
    arch: st.result.arch,
    divisions: st.result.divisions,
    gumLab: st.result.seedStats.gumLab,
    cavityLab: st.result.seedStats.cavityLab,
    noiseSigma: 1,
  });
}

/** Diagnostic: render the warped ROI at ROI resolution. */
export async function debugRoiVariant(imageUrl: string, params: WarpParams): Promise<string> {
  const st = await getRunState(imageUrl);
  const { w: rw, h: rh, imageData, mOpen } = st.roi;
  const warpedRoi = renderWarp(
    {
      roiImage: imageData,
      alpha: st.alphaRoi,
      mOpen,
      arch: st.result.arch,
      divisions: st.result.divisions,
      gumLab: st.result.seedStats.gumLab,
      cavityLab: st.result.seedStats.cavityLab,
      noiseSigma: estimateNoise(st.roi),
    },
    params
  );
  const c = document.createElement('canvas');
  c.width = rw; c.height = rh;
  c.getContext('2d')!.putImageData(warpedRoi, 0, 0);
  return c.toDataURL('image/png');
}

/**
 * Render a size/spacing variant as a full analysis-size image.
 * Returns a data URL (PNG).
 */
export async function renderVariant(imageUrl: string, params: WarpParams): Promise<string> {
  const st = await getRunState(imageUrl);
  const { cached, roi, result } = st;
  const { w: rw, h: rh, imageData, mOpen } = roi;

  const warpedRoi = renderWarp(
    {
      roiImage: imageData,
      alpha: st.alphaRoi,
      mOpen,
      arch: result.arch,
      divisions: result.divisions,
      gumLab: result.seedStats.gumLab,
      cavityLab: result.seedStats.cavityLab,
      noiseSigma: estimateNoise(roi),
    },
    params
  );

  // Composite warped ROI back into the analysis image.
  const out = document.createElement('canvas');
  out.width = cached.analysisW;
  out.height = cached.analysisH;
  const octx = out.getContext('2d')!;
  octx.drawImage(cached.analysis, 0, 0);
  // Draw the warped ROI with the inverse ROI transform.
  const warpedCanvas = document.createElement('canvas');
  warpedCanvas.width = rw;
  warpedCanvas.height = rh;
  warpedCanvas.getContext('2d')!.putImageData(warpedRoi, 0, 0);
  // Reuse the ROI's inverse transform by re-drawing through the same path:
  // we need the forward ROI params; approximate by drawing warped ROI with
  // the inverse transform stored in a helper canvas.
  drawRoiToImage(octx, warpedCanvas, roi);
  return out.toDataURL('image/png');
}

/** Draw an ROI-sized canvas back onto an analysis-sized ctx using the ROI inverse transform. */
function drawRoiToImage(
  octx: CanvasRenderingContext2D,
  roiCanvas: HTMLCanvasElement,
  roi: RoiResult
): void {
  // Recover transform params by probing toImage at three points.
  const [x0, y0] = roi.toImage(0, 0);
  const [x1, y1] = roi.toImage(1, 0);
  const [x2, y2] = roi.toImage(0, 1);
  // toImage is affine: X = ax*u + bx*v + cx
  const ax = x1 - x0, bx = x2 - x0, cx = x0;
  const ay = y1 - y0, by = y2 - y0, cy = y0;
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = 'high';
  octx.setTransform(ax, ay, bx, by, cx, cy);
  octx.drawImage(roiCanvas, 0, 0);
  octx.setTransform(1, 0, 0, 1, 0, 0);
}

/** IoU of the predicted alpha (threshold 0.5) against a label polygon (original-image coords). */
export function computeIou(
  result: PipelineResult,
  labelPoints: Array<[number, number]>,
  labelW: number,
  labelH: number,
  arches: Array<{ arch: 'upper' | 'lower'; points: Array<[number, number]> }>
): number {
  const { alpha, analysisW, analysisH } = result;
  // Rasterise label polygons at analysis resolution.
  const sx = analysisW / labelW, sy = analysisH / labelH;
  const mask = new Uint8Array(analysisW * analysisH);
  for (const a of arches) {
    const pts = a.points.map(([x, y]) => [x * sx, y * sy] as [number, number]);
    // scanline fill
    let minY = analysisH, maxY = 0;
    for (const [, y] of pts) { if (y < minY) minY = y; if (y > maxY) maxY = y; }
    minY = Math.max(0, Math.floor(minY)); maxY = Math.min(analysisH - 1, Math.ceil(maxY));
    const n = pts.length;
    for (let y = minY; y <= maxY; y++) {
      const xs: number[] = [];
      for (let i = 0; i < n; i++) {
        const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % n];
        if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) xs.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        for (let x = Math.max(0, Math.ceil(xs[k])); x <= Math.min(analysisW - 1, Math.floor(xs[k + 1])); x++) {
          mask[y * analysisW + x] = 1;
        }
      }
    }
  }
  void labelPoints;
  let inter = 0, union = 0;
  for (let i = 0; i < mask.length; i++) {
    const p = alpha[i] > 0.5 ? 1 : 0;
    const l = mask[i];
    if (p && l) inter++;
    if (p || l) union++;
  }
  return union === 0 ? 0 : inter / union;
}

export { imageDataToLab };
