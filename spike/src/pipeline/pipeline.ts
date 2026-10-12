// WP-00 spike pipeline orchestrator.
// Sections 2 (face) -> 3 (ROI) -> 4 (seed) -> 5 (refine, seed-only) ->
// 6 (matte) -> 7/8 (arches, divisions) -> 9 (warp, on demand).

import { initFace, analyzeFace } from './face';
import { buildRoi, type RoiResult } from './roi';
import { colourSeed } from './seed';
import { refineSeedOnly } from './refine';
import { softMatte } from './matte';
import { splitArches } from './arches';
import { renderWarp, type WarpParams } from './warp';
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

export async function initPipeline(modelUrl: string, wasmUrl: string): Promise<void> {
  await initFace(wasmUrl, modelUrl);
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

      // 5. Refine (seed-only).
      t = performance.now();
      const ref = refineSeedOnly(seedRes.seed, seedRes.t, rw, rh);
      timings.refineMs = performance.now() - t;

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
          compactness: ref.compactness,
          tHighFraction: ref.tHighFraction,
          samWouldTrigger: ref.samWouldTrigger,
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
