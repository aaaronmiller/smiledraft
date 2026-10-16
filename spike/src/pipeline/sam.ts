// Section 5: Promptable Refinement — SAM 2.1 tiny via onnxruntime-web.
// Browser backend. Pure prompt/fusion logic lives in sam-common.ts (shared
// with the Node eval backend in eval/sam-node.ts).
//
// Model: community ONNX export (SharpAI/sam2-hiera-tiny-onnx), verified by
// loading + running — encoder [1,3,1024,1024] -> image_embed/high_res feats,
// decoder with dynamic num_points. Files live in git-ignored eval/models/.

import * as ort from 'onnxruntime-web';
import { buildPrompts, iouMasks, fuseSamMask } from './sam-common';

export interface SamRefineResult {
  /** Hard alpha (0/1 as Float32) at ROI resolution. */
  alphaHard: Float32Array;
  /** Fused confidence per spec tiers. */
  confidence: number;
  /** Agreement A = IoU(SAM mask, seed). */
  agreement: number;
  /** Which fusion tier fired. */
  tier: 'accept' | 'union' | 'seed';
  source: 'auto+refined' | 'auto+seed-fallback';
  /** Mask index (0..2) selected by the scoring rule. */
  maskIndex: number;
  /** Seed-only confidence (for comparison / fallback). */
  seedConfidence: number;
  /** Whether the review prompt should show (tiers union/seed). */
  needsReview: boolean;
}

let encoderSession: ort.InferenceSession | null = null;
let decoderSession: ort.InferenceSession | null = null;
let samInitFailed: string | null = null;

/** Embedding cache per image URL (encoder runs once per image). */
interface Embedding {
  imageEmbed: ort.Tensor;
  highRes0: ort.Tensor;
  highRes1: ort.Tensor;
}
const embeddingCache = new Map<string, Promise<Embedding>>();

export function samAvailable(): boolean {
  return encoderSession !== null && decoderSession !== null;
}

export function samInitError(): string | null {
  return samInitFailed;
}

export async function initSam(encoderUrl: string, decoderUrl: string): Promise<void> {
  // onnxruntime-web loads its .wasm workers at runtime from this path.
  // (1.18.0 auto-selects the non-threaded SIMD build when SharedArrayBuffer
  // is unavailable, as over file://.)
  ort.env.wasm.wasmPaths = new URL('ort/', document.baseURI).href;
  // file:// serves no MIME types, so WebAssembly.instantiateStreaming always
  // rejects; disable streaming outright and force the ArrayBuffer path
  // (eval harness only — production serves over HTTPS with proper MIME).
  if (typeof WebAssembly !== 'undefined') {
    (WebAssembly as unknown as { instantiateStreaming: unknown }).instantiateStreaming =
      () => Promise.reject(new Error('streaming disabled for file://'));
  }
  try {
    encoderSession = await ort.InferenceSession.create(encoderUrl, {
      executionProviders: ['wasm'],
    });
    decoderSession = await ort.InferenceSession.create(decoderUrl, {
      executionProviders: ['wasm'],
    });
  } catch (e) {
    samInitFailed = (e as Error).message;
    encoderSession = null;
    decoderSession = null;
    throw e;
  }
}

const SAM_SIZE = 1024;
const SAM_MEAN = [0.485, 0.456, 0.406];
const SAM_STD = [0.229, 0.224, 0.225];

/** Resize ROI canvas to 1024x1024 and normalise to SAM2 encoder input. */
function preprocessRoi(roiCanvas: HTMLCanvasElement): { tensor: ort.Tensor; scale: number } {
  const c = document.createElement('canvas');
  c.width = SAM_SIZE;
  c.height = SAM_SIZE;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(roiCanvas, 0, 0, SAM_SIZE, SAM_SIZE);
  const data = ctx.getImageData(0, 0, SAM_SIZE, SAM_SIZE).data;
  const n = SAM_SIZE * SAM_SIZE;
  const t = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    for (let ch = 0; ch < 3; ch++) {
      t[ch * n + i] = (data[i * 4 + ch] / 255 - SAM_MEAN[ch]) / SAM_STD[ch];
    }
  }
  return { tensor: new ort.Tensor('float32', t, [1, 3, SAM_SIZE, SAM_SIZE]), scale: SAM_SIZE / roiCanvas.width };
}

function getEmbeddings(imageUrl: string, roiCanvas: HTMLCanvasElement): Promise<Embedding> {
  let p = embeddingCache.get(imageUrl);
  if (!p) {
    p = (async () => {
      const { tensor } = preprocessRoi(roiCanvas);
      const outs = await encoderSession!.run({ image: tensor });
      return {
        imageEmbed: outs['image_embed'],
        highRes0: outs['high_res_feats_0'],
        highRes1: outs['high_res_feats_1'],
      };
    })();
    embeddingCache.set(imageUrl, p);
  }
  return p;
}

/** Downsample a binary mask to 256x256 via canvas. */
function downsampleMask(mask: Uint8Array, w: number, h: number): Uint8Array {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const v = mask[i] ? 255 : 0;
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const c2 = document.createElement('canvas');
  c2.width = 256; c2.height = 256;
  const ctx2 = c2.getContext('2d', { willReadFrequently: true })!;
  ctx2.imageSmoothingEnabled = true;
  ctx2.drawImage(c, 0, 0, 256, 256);
  const d = ctx2.getImageData(0, 0, 256, 256).data;
  const out = new Uint8Array(256 * 256);
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4] > 127 ? 1 : 0;
  return out;
}

/** Upscale 256x256 logits to ROI resolution, threshold at 0. */
function upscaleLogits(logits: Float32Array, w: number, h: number): Uint8Array {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(256, 256);
  for (let i = 0; i < 256 * 256; i++) {
    const v = Math.max(0, Math.min(1, (logits[i] + 8) / 16));
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = Math.round(v * 255);
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const c2 = document.createElement('canvas');
  c2.width = w; c2.height = h;
  const ctx2 = c2.getContext('2d', { willReadFrequently: true })!;
  ctx2.imageSmoothingEnabled = true;
  ctx2.drawImage(c, 0, 0, w, h);
  const d = ctx2.getImageData(0, 0, w, h).data;
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4] > 127 ? 1 : 0;
  return out;
}

export interface SamDecodeResult {
  /** Winning hard mask at ROI resolution. */
  mask: Uint8Array;
  /** Agreement A = IoU(mask, seed). */
  agreement: number;
  maskIndex: number;
  predictedIou: number;
}

/**
 * Full SAM refinement for one image: prompts -> decode -> select.
 * (Fusion tiers applied by the caller via fuseSamMask from sam-common.)
 */
export async function samRefine(
  imageUrl: string,
  roiCanvas: HTMLCanvasElement,
  seed: Uint8Array,
  t: Float32Array,
  gum: Uint8Array,
  cavity: Uint8Array,
  mOpen: Uint8Array,
  mLip: Uint8Array,
  w: number,
  h: number
): Promise<SamDecodeResult> {
  const t0 = performance.now();
  const emb = await getEmbeddings(imageUrl, roiCanvas);
  const encMs = performance.now() - t0;

  const { points, labels } = buildPrompts(seed, t, gum, cavity, mOpen, mLip, w, h);
  // Scale ROI coords -> 1024 input space.
  const s = SAM_SIZE / w;
  const np = points.length;
  const pc = new Float32Array(np * 2);
  const pl = new Float32Array(np);
  for (let i = 0; i < np; i++) {
    pc[i * 2] = points[i][0] * s;
    pc[i * 2 + 1] = points[i][1] * s;
    pl[i] = labels[i];
  }
  // Decoder expects [num_labels, num_points, 2]; use num_labels=1.
  const pointCoords = new ort.Tensor('float32', pc, [1, np, 2]);
  const pointLabels = new ort.Tensor('float32', pl, [1, np]);
  const maskInput = new ort.Tensor('float32', new Float32Array(256 * 256), [1, 1, 256, 256]);
  const hasMaskInput = new ort.Tensor('float32', new Float32Array([0]), [1]);

  const t1 = performance.now();
  const outs = await decoderSession!.run({
    image_embed: emb.imageEmbed,
    high_res_feats_0: emb.highRes0,
    high_res_feats_1: emb.highRes1,
    point_coords: pointCoords,
    point_labels: pointLabels,
    mask_input: maskInput,
    has_mask_input: hasMaskInput,
  });
  const decMs = performance.now() - t1;
  const masks = outs['masks'] as ort.Tensor; // [1,3,256,256]
  const iouPred = outs['iou_predictions'] as ort.Tensor; // [1,3]
  const masksData = masks.data as Float32Array;
  const iouData = iouPred.data as Float32Array;

  // Select mask maximising 0.5*IoU(mask,seed)+0.5*predicted_iou (at 256 res).
  const seed256 = downsampleMask(seed, w, h);
  let best = 0, bestScore = -Infinity;
  for (let m = 0; m < 3; m++) {
    const bin = new Uint8Array(256 * 256);
    const off = m * 256 * 256;
    for (let i = 0; i < 256 * 256; i++) bin[i] = masksData[off + i] > 0 ? 1 : 0;
    const iou = iouMasks(bin, seed256);
    const score = 0.5 * iou + 0.5 * iouData[m];
    if (score > bestScore) { bestScore = score; best = m; }
  }

  // Upscale winning mask logits to ROI resolution.
  const winLogits = new Float32Array(256 * 256);
  const off = best * 256 * 256;
  for (let i = 0; i < 256 * 256; i++) winLogits[i] = masksData[off + i];
  const maskRoi = upscaleLogits(winLogits, w, h);

  (samRefine as unknown as { lastMs?: { encMs: number; decMs: number } }).lastMs = { encMs, decMs };
  // Agreement computed at ROI res against the seed (caller fuses).
  const agreement = iouMasks(maskRoi, seed);
  return { mask: maskRoi, agreement, maskIndex: best, predictedIou: iouData[best] };
}

// Re-export shared fusion for pipeline.ts.
export { fuseSamMask };
