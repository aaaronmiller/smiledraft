// Section 2: Face Analysis and Quality Gates (imaging-pipeline.md).
// Uses @mediapipe/tasks-vision FaceLandmarker, IMAGE running mode.

import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import type { QualityGate } from './types';

// MediaPipe 468/478 mesh indices (imaging-pipeline.md section 2).
export const INNER_LIP = [
  78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95,
];
export const OUTER_LIP = [
  61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146,
];
export const MIDLINE_IDX = [168, 1, 152]; // between eyes, nose tip, chin

export interface FaceResult {
  /** Landmarks in analysis-image pixel coords. */
  landmarks: Array<{ x: number; y: number; z: number }>;
  mouthW: number;
  mouthCx: number;
  mouthCy: number;
  /** Roll angle in radians (mouth corners 78 -> 308). */
  roll: number;
  yawDeg: number;
  pitchDeg: number;
  /** Inner lip ring area in px^2. */
  innerArea: number;
  gates: QualityGate[];
  /** Facial midline as {a, b, c} for ax + by + c = 0 in analysis coords. */
  midline: { a: number; b: number; c: number };
}

let landmarker: FaceLandmarker | null = null;

export async function initFace(wasmUrl: string, modelUrl: string): Promise<void> {
  if (landmarker) return;
  const vision = await FilesetResolver.forVisionTasks(wasmUrl);
  landmarker = await FaceLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: modelUrl, delegate: 'CPU' },
    runningMode: 'IMAGE',
    numFaces: 4,
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: true,
    minFaceDetectionConfidence: 0.5,
  });
}

function polygonArea(pts: Array<{ x: number; y: number }>): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a) / 2;
}

/** Least-squares line through points; returns {a,b,c} for ax+by+c=0 (normalized). */
function fitLine(pts: Array<{ x: number; y: number }>): { a: number; b: number; c: number } {
  const n = pts.length;
  let sx = 0, sy = 0;
  for (const p of pts) { sx += p.x; sy += p.y; }
  const mx = sx / n, my = sy / n;
  let sxx = 0, sxy = 0, syy = 0;
  for (const p of pts) {
    const dx = p.x - mx, dy = p.y - my;
    sxx += dx * dx; sxy += dx * dy; syy += dy * dy;
  }
  // principal axis via 2x2 eigendecomposition (closed form)
  const tr = sxx + syy;
  const det = sxx * syy - sxy * sxy;
  const disc = Math.sqrt(Math.max(0, tr * tr / 4 - det));
  const l1 = tr / 2 + disc; // largest eigenvalue
  // eigenvector for l1: (sxy, l1 - sxx)
  let dx = sxy, dy = l1 - sxx;
  const norm = Math.hypot(dx, dy) || 1;
  dx /= norm; dy /= norm;
  // line: normal (-dy, dx), point (mx, my)
  const a = -dy, b = dx;
  const c = -(a * mx + b * my);
  return { a, b, c };
}

/** Decompose a 4x4 facial transformation matrix into yaw/pitch degrees. */
function eulerFromMatrix(data: Float32Array | number[]): { yaw: number; pitch: number } {
  // MediaPipe returns 16 floats; treat as column-major, take upper 3x3 rotation.
  const m = data;
  const get = (r: number, c: number) => m[c * 4 + r];
  // normalize columns (strip scale)
  const cols: number[][] = [];
  for (let c = 0; c < 3; c++) {
    const v = [get(0, c), get(1, c), get(2, c)];
    const n = Math.hypot(v[0], v[1], v[2]) || 1;
    cols.push([v[0] / n, v[1] / n, v[2] / n]);
  }
  const r = (rr: number, cc: number) => cols[cc][rr];
  // ZYX (yaw about Y, pitch about X)
  const pitch = Math.asin(Math.max(-1, Math.min(1, -r(2, 1))));
  const yaw = Math.atan2(r(2, 0), r(2, 2));
  return { yaw: (yaw * 180) / Math.PI, pitch: (pitch * 180) / Math.PI };
}

export function analyzeFace(
  image: HTMLImageElement | HTMLCanvasElement | ImageBitmap,
  imgW: number,
  imgH: number
): FaceResult {
  if (!landmarker) throw new Error('FaceLandmarker not initialised');
  const t0 = performance.now();
  const res = landmarker.detect(image as HTMLImageElement);
  const detectMs = performance.now() - t0;

  const gates: QualityGate[] = [];
  if (!res.faceLandmarks || res.faceLandmarks.length === 0) {
    gates.push({ code: 'NO_FACE', severity: 'block', detail: 'No face found in the photo.' });
    throw Object.assign(new Error('NO_FACE'), { gates });
  }
  // MULTIPLE_FACES: more than one face with box area over 20% of largest
  if (res.faceLandmarks.length > 1) {
    const areas = res.faceLandmarks.map((lm) => {
      let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
      for (const p of lm) {
        if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x;
        if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y;
      }
      return (x1 - x0) * (y1 - y0);
    });
    const maxA = Math.max(...areas);
    const big = areas.filter((a) => a > 0.2 * maxA).length;
    if (big > 1) {
      gates.push({
        code: 'MULTIPLE_FACES', severity: 'warn',
        detail: `${big} faces found; using the largest.`,
      });
    }
  }
  // Use the largest face
  let best = 0, bestArea = -1;
  res.faceLandmarks.forEach((lm, i) => {
    let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
    for (const p of lm) {
      if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x;
      if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y;
    }
    const a = (x1 - x0) * (y1 - y0);
    if (a > bestArea) { bestArea = a; best = i; }
  });
  const raw = res.faceLandmarks[best];
  const landmarks = raw.map((p) => ({ x: p.x * imgW, y: p.y * imgH, z: p.z ?? 0 }));

  const p78 = landmarks[78], p308 = landmarks[308];
  const mouthW = Math.hypot(p308.x - p78.x, p308.y - p78.y);
  const mouthCx = (p78.x + p308.x) / 2;
  const mouthCy = (p78.y + p308.y) / 2;
  const roll = Math.atan2(p308.y - p78.y, p308.x - p78.x);

  const innerRing = INNER_LIP.map((i) => landmarks[i]);
  const innerArea = polygonArea(innerRing);

  const midline = fitLine(MIDLINE_IDX.map((i) => landmarks[i]));

  let yawDeg = 0, pitchDeg = 0;
  let matrixOk = false;
  try {
    const mats = (res as unknown as { facialTransformationMatrixes?: Array<{ data: Float32Array }> })
      .facialTransformationMatrixes;
    if (mats && mats[best]) {
      const e = eulerFromMatrix(mats[best].data);
      if (Number.isFinite(e.yaw) && Number.isFinite(e.pitch) && Math.abs(e.yaw) < 60 && Math.abs(e.pitch) < 60) {
        yawDeg = e.yaw; pitchDeg = e.pitch; matrixOk = true;
      }
    }
  } catch { /* fall through to landmark heuristic */ }
  if (!matrixOk) {
    // Landmark heuristic: nose tip offset from the 168-152 midline segment.
    const n168 = landmarks[168], n152 = landmarks[152], n1 = landmarks[1];
    const dx = n152.x - n168.x, dy = n152.y - n168.y;
    const len = Math.hypot(dx, dy) || 1;
    const t = ((n1.x - n168.x) * dx + (n1.y - n168.y) * dy) / (len * len);
    const px = n168.x + t * dx, py = n168.y + t * dy;
    const off = Math.hypot(n1.x - px, n1.y - py);
    const faceW = Math.hypot(landmarks[454].x - landmarks[234].x, landmarks[454].y - landmarks[234].y) || mouthW * 4;
    yawDeg = (off / faceW) * 90; // rough
    pitchDeg = 0;
  }

  // Quality gates
  if (innerArea < 0.04 * mouthW * mouthW) {
    gates.push({ code: 'MOUTH_CLOSED', severity: 'block', detail: 'Mouth looks closed; teeth not visible.' });
  }
  const ay = Math.abs(yawDeg), ap = Math.abs(pitchDeg);
  if (ay > 25 || ap > 25) {
    gates.push({ code: 'HEAD_TURNED', severity: 'block', detail: `Head turned (yaw ${ay.toFixed(0)}deg, pitch ${ap.toFixed(0)}deg).` });
  } else if (ay > 15 || ap > 15) {
    gates.push({ code: 'HEAD_TURNED', severity: 'warn', detail: `Head slightly turned (yaw ${ay.toFixed(0)}deg, pitch ${ap.toFixed(0)}deg).` });
  }
  if (mouthW < 80) {
    gates.push({ code: 'MOUTH_TOO_SMALL', severity: 'block', detail: 'Mouth too small in the photo.' });
  } else if (mouthW < 120) {
    gates.push({ code: 'MOUTH_TOO_SMALL', severity: 'warn', detail: 'Mouth is small; results may be rough.' });
  }

  return {
    landmarks, mouthW, mouthCx, mouthCy, roll, yawDeg, pitchDeg,
    innerArea, gates, midline,
  };
}

export { polygonArea };
