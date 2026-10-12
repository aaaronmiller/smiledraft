// Section 3: Mouth ROI (imaging-pipeline.md).
// Levelled, resampled mouth crop; W maps to ROI_MOUTH_PX = 512.

import { INNER_LIP, OUTER_LIP } from './face';
import { rasterizePolygon } from './morph';

export const ROI_MOUTH_PX = 512;
export const ROI_PAD = 0.35;

export interface RoiResult {
  /** Levelled ROI canvas (mouth width = 512 px). */
  canvas: HTMLCanvasElement;
  imageData: ImageData;
  w: number;
  h: number;
  /** Binary mouth-opening mask in ROI coords. */
  mOpen: Uint8Array;
  /** Binary lip band mask in ROI coords. */
  mLip: Uint8Array;
  /** Map an analysis-image point to ROI coords. */
  toRoi: (x: number, y: number) => [number, number];
  /** Map an ROI point back to analysis-image coords. */
  toImage: (u: number, v: number) => [number, number];
  /** Draw the ROI alpha back onto an analysis-sized canvas. */
  renderAlphaToImage: (alphaRoi: Float32Array) => HTMLCanvasElement;
  /** Analysis image size (for the alpha canvas). */
  analysisW: number;
  analysisH: number;
}

/**
 * Build the mouth ROI from the analysis canvas and face landmarks (analysis coords).
 */
export function buildRoi(
  analysis: HTMLCanvasElement,
  landmarks: Array<{ x: number; y: number }>
): RoiResult {
  const analysisW = analysis.width;
  const analysisH = analysis.height;
  const p78 = landmarks[78];
  const p308 = landmarks[308];
  const mouthW = Math.hypot(p308.x - p78.x, p308.y - p78.y);
  const cx = (p78.x + p308.x) / 2;
  const cy = (p78.y + p308.y) / 2;
  const roll = Math.atan2(p308.y - p78.y, p308.x - p78.x);

  const k = ROI_MOUTH_PX / mouthW; // analysis px -> ROI px
  const roiSize = Math.ceil(ROI_MOUTH_PX * (1 + 2 * ROI_PAD));
  const canvas = document.createElement('canvas');
  canvas.width = roiSize;
  canvas.height = roiSize;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // dest transform: translate to centre, rotate level, scale, translate mouth to origin
  ctx.translate(roiSize / 2, roiSize / 2);
  ctx.rotate(-roll);
  ctx.scale(k, k);
  ctx.translate(-cx, -cy);
  ctx.drawImage(analysis, 0, 0);

  const toRoi = (x: number, y: number): [number, number] => {
    // apply the same transform manually
    const dx = x - cx, dy = y - cy;
    const cos = Math.cos(-roll), sin = Math.sin(-roll);
    const rx = dx * cos - dy * sin;
    const ry = dx * sin + dy * cos;
    return [roiSize / 2 + rx * k, roiSize / 2 + ry * k];
  };
  const toImage = (u: number, v: number): [number, number] => {
    const rx = (u - roiSize / 2) / k;
    const ry = (v - roiSize / 2) / k;
    const cos = Math.cos(roll), sin = Math.sin(roll);
    return [cx + rx * cos - ry * sin, cy + rx * sin + ry * cos];
  };

  const imageData = ctx.getImageData(0, 0, roiSize, roiSize);

  // Rasterise inner lip ring -> M_open, band between rings -> M_lip.
  const innerPts = INNER_LIP.map((i) => toRoi(landmarks[i].x, landmarks[i].y));
  const outerPts = OUTER_LIP.map((i) => toRoi(landmarks[i].x, landmarks[i].y));
  const mOpen = rasterizePolygon(innerPts, roiSize, roiSize);
  const mOuter = rasterizePolygon(outerPts, roiSize, roiSize);
  const mLip = new Uint8Array(roiSize * roiSize);
  for (let i = 0; i < mLip.length; i++) mLip[i] = mOuter[i] && !mOpen[i] ? 1 : 0;

  const renderAlphaToImage = (alphaRoi: Float32Array): HTMLCanvasElement => {
    // Draw ROI alpha back into analysis-image coords via the inverse transform.
    const aCanvas = document.createElement('canvas');
    aCanvas.width = roiSize;
    aCanvas.height = roiSize;
    const actx = aCanvas.getContext('2d')!;
    const aImg = actx.createImageData(roiSize, roiSize);
    for (let i = 0; i < alphaRoi.length; i++) {
      const v = Math.max(0, Math.min(1, alphaRoi[i]));
      aImg.data[i * 4] = aImg.data[i * 4 + 1] = aImg.data[i * 4 + 2] = Math.round(v * 255);
      aImg.data[i * 4 + 3] = 255;
    }
    actx.putImageData(aImg, 0, 0);
    const out = document.createElement('canvas');
    out.width = analysisW;
    out.height = analysisH;
    const octx = out.getContext('2d')!;
    octx.imageSmoothingEnabled = true;
    // inverse of the ROI transform: translate(cx,cy), rotate(+roll), scale(1/k), translate(-roi/2)
    octx.translate(cx, cy);
    octx.rotate(roll);
    octx.scale(1 / k, 1 / k);
    octx.translate(-roiSize / 2, -roiSize / 2);
    octx.drawImage(aCanvas, 0, 0);
    return out;
  };

  return {
    canvas, imageData, w: roiSize, h: roiSize,
    mOpen, mLip, toRoi, toImage, renderAlphaToImage,
    analysisW, analysisH,
  };
}
