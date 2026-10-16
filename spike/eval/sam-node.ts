// Node SAM 2.1 backend for the WP-00b eval harness.
// Uses onnxruntime-node (same ONNX export as the browser path). The browser
// onnxruntime-web path is blocked in this eval environment: 1.19+ ship only
// threaded WASM (needs SharedArrayBuffer, unavailable over file://), and
// 1.18.0's Emscripten loader fails opaquely over file://. The model,
// prompts (sam-common.ts), and fusion tiers are identical; only the runtime
// differs. Production will serve over HTTPS with COOP/COEP and use
// onnxruntime-web directly. Timings are recorded honestly as Node CPU times.

import * as ort from 'onnxruntime-node';
import { join } from 'path';
import { buildPrompts, iouMasks, fuseSamMask } from '../src/pipeline/sam-common';

const REPO = '/home/hatch/workspace/repos/smiledraft';
const SAM_SIZE = 1024;
const SAM_MEAN = [0.485, 0.456, 0.406];
const SAM_STD = [0.229, 0.224, 0.225];

let encoder: ort.InferenceSession | null = null;
let decoder: ort.InferenceSession | null = null;

export async function initSamNode(): Promise<void> {
  encoder = await ort.InferenceSession.create(join(REPO, 'eval', 'models', 'sam2-tiny-encoder.onnx'), {
    executionProviders: ['cpu'],
  });
  decoder = await ort.InferenceSession.create(join(REPO, 'eval', 'models', 'sam2-tiny-decoder.onnx'), {
    executionProviders: ['cpu'],
  });
}

/** Bilinear resize of single-channel float data. */
function resizeChannel(src: Float32Array, sw: number, sh: number, dw: number, dh: number): Float32Array {
  const out = new Float32Array(dw * dh);
  const xRatio = sw / dw, yRatio = sh / dh;
  for (let y = 0; y < dh; y++) {
    const sy = (y + 0.5) * yRatio - 0.5;
    const y0 = Math.max(0, Math.floor(sy)), y1 = Math.min(sh - 1, y0 + 1);
    const fy = Math.max(0, Math.min(1, sy - y0));
    for (let x = 0; x < dw; x++) {
      const sx = (x + 0.5) * xRatio - 0.5;
      const x0 = Math.max(0, Math.floor(sx)), x1 = Math.min(sw - 1, x0 + 1);
      const fx = Math.max(0, Math.min(1, sx - x0));
      const v00 = src[y0 * sw + x0], v10 = src[y0 * sw + x1];
      const v01 = src[y1 * sw + x0], v11 = src[y1 * sw + x1];
      out[y * dw + x] = v00 * (1 - fx) * (1 - fy) + v10 * fx * (1 - fy) + v01 * (1 - fx) * fy + v11 * fx * fy;
    }
  }
  return out;
}

/** RGB Uint8 -> 1024x1024 normalized Float32 [1,3,1024,1024]. */
function preprocessRoi(rgb: Uint8Array, w: number, h: number): ort.Tensor {
  const n = SAM_SIZE * SAM_SIZE;
  const t = new Float32Array(3 * n);
  for (let ch = 0; ch < 3; ch++) {
    const src = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) src[i] = rgb[i * 3 + ch] / 255;
    const rs = resizeChannel(src, w, h, SAM_SIZE, SAM_SIZE);
    for (let i = 0; i < n; i++) t[ch * n + i] = (rs[i] - SAM_MEAN[ch]) / SAM_STD[ch];
  }
  return new ort.Tensor('float32', t, [1, 3, SAM_SIZE, SAM_SIZE]);
}

interface Embedding {
  imageEmbed: ort.Tensor;
  highRes0: ort.Tensor;
  highRes1: ort.Tensor;
}
const embeddingCache = new Map<string, Promise<Embedding>>();

function getEmbeddings(key: string, rgb: Uint8Array, w: number, h: number): Promise<Embedding> {
  let p = embeddingCache.get(key);
  if (!p) {
    p = (async () => {
      const tensor = preprocessRoi(rgb, w, h);
      const outs = await encoder!.run({ image: tensor });
      return {
        imageEmbed: outs['image_embed'],
        highRes0: outs['high_res_feats_0'],
        highRes1: outs['high_res_feats_1'],
      };
    })();
    embeddingCache.set(key, p);
  }
  return p;
}

export interface SamNodeResult {
  alphaHard: Float32Array;
  confidence: number;
  agreement: number;
  tier: 'accept' | 'union' | 'seed';
  source: 'auto+refined' | 'auto+seed-fallback';
  maskIndex: number;
  predictedIou: number;
  encMs: number;
  decMs: number;
  nPoints: number;
}

export async function samRefineNode(
  key: string,
  rgb: Uint8Array,
  w: number,
  h: number,
  seed: Uint8Array,
  t: Float32Array,
  gum: Uint8Array,
  cavity: Uint8Array,
  mOpen: Uint8Array,
  mLip: Uint8Array
): Promise<SamNodeResult> {
  const t0 = performance.now();
  const emb = await getEmbeddings(key, rgb, w, h);
  const encMs = performance.now() - t0;

  const { points, labels } = buildPrompts(seed, t, gum, cavity, mOpen, mLip, w, h);
  const s = SAM_SIZE / w;
  const np = points.length;
  const pc = new Float32Array(np * 2);
  const pl = new Float32Array(np);
  for (let i = 0; i < np; i++) {
    pc[i * 2] = points[i][0] * s;
    pc[i * 2 + 1] = points[i][1] * s;
    pl[i] = labels[i];
  }
  const feeds: Record<string, ort.Tensor> = {
    image_embed: emb.imageEmbed,
    high_res_feats_0: emb.highRes0,
    high_res_feats_1: emb.highRes1,
    point_coords: new ort.Tensor('float32', pc, [1, np, 2]),
    point_labels: new ort.Tensor('float32', pl, [1, np]),
    mask_input: new ort.Tensor('float32', new Float32Array(256 * 256), [1, 1, 256, 256]),
    has_mask_input: new ort.Tensor('float32', new Float32Array([0]), [1]),
  };
  const t1 = performance.now();
  const outs = await decoder!.run(feeds);
  const decMs = performance.now() - t1;
  const masksData = outs['masks'].data as Float32Array;
  const iouData = outs['iou_predictions'].data as Float32Array;

  // Seed downsampled to 256 for mask selection.
  const seedF = new Float32Array(seed.length);
  for (let i = 0; i < seed.length; i++) seedF[i] = seed[i];
  const seed256f = resizeChannel(seedF, w, h, 256, 256);
  const seed256 = new Uint8Array(256 * 256);
  for (let i = 0; i < seed256.length; i++) seed256[i] = seed256f[i] > 0.5 ? 1 : 0;

  let best = 0, bestScore = -Infinity;
  for (let m = 0; m < 3; m++) {
    const bin = new Uint8Array(256 * 256);
    const off = m * 256 * 256;
    for (let i = 0; i < 256 * 256; i++) bin[i] = masksData[off + i] > 0 ? 1 : 0;
    const iou = iouMasks(bin, seed256);
    const score = 0.5 * iou + 0.5 * iouData[m];
    if (score > bestScore) { bestScore = score; best = m; }
  }

  // Upscale winning logits to ROI res, threshold at 0.
  const winLogits = new Float32Array(256 * 256);
  const off = best * 256 * 256;
  for (let i = 0; i < 256 * 256; i++) winLogits[i] = masksData[off + i];
  const upF = resizeChannel(winLogits, 256, 256, w, h);
  const maskRoi = new Uint8Array(w * h);
  for (let i = 0; i < maskRoi.length; i++) maskRoi[i] = upF[i] > 0 ? 1 : 0;

  const agreement = iouMasks(maskRoi, seed);
  const fused = fuseSamMask(maskRoi, agreement, seed, t, mOpen, w, h);
  return {
    alphaHard: fused.alphaHard,
    confidence: fused.confidence,
    agreement,
    tier: fused.tier,
    source: fused.source,
    maskIndex: best,
    predictedIou: iouData[best],
    encMs,
    decMs,
    nPoints: np,
  };
}
