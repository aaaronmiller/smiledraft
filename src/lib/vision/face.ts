/**
 * Face analysis (WP-05): imaging-pipeline.md section 2.
 *
 * MediaPipe Face Landmarker (IMAGE mode, 478 points) finds the face;
 * geometry extraction and the face-stage quality gates are pure functions
 * of the normalized landmarks so every gate is unit-testable without the
 * model. SPEC-010 (face + mouth opening), SPEC-015 (NO_FACE,
 * MULTIPLE_FACES, MOUTH_CLOSED, HEAD_TURNED, MOUTH_TOO_SMALL).
 */

import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import { FACE } from '$lib/config/imaging';
import {
	DENTAL_MIDLINE_LOWER,
	DENTAL_MIDLINE_UPPER,
	FACE_EDGE_LEFT,
	FACE_EDGE_RIGHT,
	INNER_LIP,
	LANDMARK_COUNT,
	MIDLINE_IDX,
	MOUTH_CORNER_LEFT,
	MOUTH_CORNER_RIGHT
} from '$lib/vision/landmarks';
import { polygonArea } from '$lib/vision/lab';
import type { Point, QualityGate } from '$lib/vision/types';

/** One detected face: landmarks normalized to [0, 1] across the image. */
export interface NormalizedFace {
	landmarks: Array<{ x: number; y: number; z: number }>;
	/** 4x4 facial transformation matrix, column-major, when provided. */
	matrix: Float32Array | null;
	/** Bounding-box area in normalized units. */
	boxArea: number;
}

export interface FaceGeometry {
	/** Landmarks in image pixel coordinates. */
	landmarks: Point[];
	mouthW: number;
	mouthCx: number;
	mouthCy: number;
	/** Roll in radians (mouth corner right -> left). */
	roll: number;
	yawDeg: number;
	pitchDeg: number;
	/** Inner lip ring area in px^2. */
	innerArea: number;
	/** Dental midline x (landmarks 13/14 midpoint) in image px. */
	dentalMidX: number;
	/** Facial midline as {a, b, c} for ax + by + c = 0, normalized. */
	midline: { a: number; b: number; c: number };
}

let landmarker: FaceLandmarker | null = null;
let loadedWith: string | null = null;

/**
 * Load the Face Landmarker once. The WASM runtime and the .task bundle are
 * same-origin static assets, so no image data ever leaves the device
 * (SPEC-220). `delegate` prefers GPU and falls back to CPU.
 */
export async function initFaceLandmarker(options: {
	wasmUrl: string;
	modelUrl: string;
	delegate?: 'GPU' | 'CPU';
}): Promise<'GPU' | 'CPU'> {
	const key = `${options.wasmUrl}|${options.modelUrl}|${options.delegate ?? 'auto'}`;
	if (landmarker && loadedWith === key) return options.delegate ?? 'GPU';
	const vision = await FilesetResolver.forVisionTasks(options.wasmUrl);
	const delegates: Array<'GPU' | 'CPU'> = options.delegate === 'CPU' ? ['CPU'] : ['GPU', 'CPU'];
	let lastError: unknown = null;
	for (const delegate of delegates) {
		try {
			landmarker = await FaceLandmarker.createFromOptions(vision, {
				baseOptions: { modelAssetPath: options.modelUrl, delegate },
				runningMode: 'IMAGE',
				numFaces: FACE.NUM_FACES,
				outputFaceBlendshapes: true,
				outputFacialTransformationMatrixes: true,
				minFaceDetectionConfidence: FACE.MIN_FACE_DETECTION_CONFIDENCE
			});
			loadedWith = key;
			return delegate;
		} catch (error) {
			lastError = error;
			landmarker = null;
		}
	}
	throw lastError instanceof Error ? lastError : new Error('Face Landmarker failed to load');
}

/** True once the landmarker is ready. */
export function faceLandmarkerReady(): boolean {
	return landmarker !== null;
}

/**
 * Run detection on an image and return normalized faces (largest first).
 * Accepts any canvas-image source the landmarker supports.
 */
export function detectFaces(
	image: HTMLImageElement | HTMLCanvasElement | ImageBitmap | ImageData
): NormalizedFace[] {
	if (!landmarker) throw new Error('Face Landmarker not initialised');
	const res = landmarker.detect(image);
	const raw = res.faceLandmarks ?? [];
	const matrices = (
		res as unknown as {
			facialTransformationMatrixes?: Array<{ data: Float32Array | number[] }>;
		}
	).facialTransformationMatrixes;
	const faces: NormalizedFace[] = raw.map((lm, i) => {
		let x0 = 1,
			x1 = 0,
			y0 = 1,
			y1 = 0;
		for (const p of lm) {
			if (p.x < x0) x0 = p.x;
			if (p.x > x1) x1 = p.x;
			if (p.y < y0) y0 = p.y;
			if (p.y > y1) y1 = p.y;
		}
		const matrixData = matrices?.[i]?.data;
		return {
			landmarks: lm.map((p) => ({ x: p.x, y: p.y, z: p.z ?? 0 })),
			matrix: matrixData ? Float32Array.from(matrixData) : null,
			boxArea: Math.max(0, x1 - x0) * Math.max(0, y1 - y0)
		};
	});
	faces.sort((a, b) => b.boxArea - a.boxArea);
	return faces;
}

/** Least-squares line through points; {a,b,c} for ax+by+c=0, normalized. */
export function fitLine(pts: Point[]): { a: number; b: number; c: number } {
	const n = pts.length;
	let sx = 0,
		sy = 0;
	for (const p of pts) {
		sx += p.x;
		sy += p.y;
	}
	const mx = sx / n;
	const my = sy / n;
	let sxx = 0,
		sxy = 0,
		syy = 0;
	for (const p of pts) {
		const dx = p.x - mx;
		const dy = p.y - my;
		sxx += dx * dx;
		sxy += dx * dy;
		syy += dy * dy;
	}
	const tr = sxx + syy;
	const det = sxx * syy - sxy * sxy;
	const disc = Math.sqrt(Math.max(0, (tr * tr) / 4 - det));
	const l1 = tr / 2 + disc;
	let dx = sxy;
	let dy = l1 - sxx;
	const norm = Math.hypot(dx, dy) || 1;
	dx /= norm;
	dy /= norm;
	const a = -dy;
	const b = dx;
	return { a, b, c: -(a * mx + b * my) };
}

/** Yaw/pitch in degrees from a 4x4 column-major facial transformation matrix. */
export function eulerFromMatrix(data: Float32Array | number[]): { yaw: number; pitch: number } {
	const get = (r: number, c: number): number => data[c * 4 + r] as number;
	const cols: number[][] = [];
	for (let c = 0; c < 3; c++) {
		const v = [get(0, c), get(1, c), get(2, c)];
		const n = Math.hypot(v[0] as number, v[1] as number, v[2] as number) || 1;
		cols.push([(v[0] as number) / n, (v[1] as number) / n, (v[2] as number) / n]);
	}
	const r = (rr: number, cc: number): number => (cols[cc] as number[])[rr] as number;
	const pitch = Math.asin(Math.max(-1, Math.min(1, -r(2, 1))));
	const yaw = Math.atan2(r(2, 0), r(2, 2));
	return { yaw: (yaw * 180) / Math.PI, pitch: (pitch * 180) / Math.PI };
}

/**
 * Landmark-heuristic fallback for head pose when the transformation matrix
 * is missing or implausible: nose-tip offset from the 168-152 midline
 * segment, scaled by face width.
 */
export function yawFromLandmarks(landmarks: Point[]): number {
	const n168 = landmarks[MIDLINE_IDX[0]] as Point;
	const n152 = landmarks[MIDLINE_IDX[2]] as Point;
	const n1 = landmarks[1] as Point;
	const dx = n152.x - n168.x;
	const dy = n152.y - n168.y;
	const len = Math.hypot(dx, dy) || 1;
	const t = ((n1.x - n168.x) * dx + (n1.y - n168.y) * dy) / (len * len);
	const px = n168.x + t * dx;
	const py = n168.y + t * dy;
	const off = Math.hypot(n1.x - px, n1.y - py);
	const edgeL = landmarks[FACE_EDGE_LEFT] as Point;
	const edgeR = landmarks[FACE_EDGE_RIGHT] as Point;
	const faceW = Math.hypot(edgeR.x - edgeL.x, edgeR.y - edgeL.y);
	const mouthW = Math.hypot(
		(landmarks[MOUTH_CORNER_LEFT] as Point).x - (landmarks[MOUTH_CORNER_RIGHT] as Point).x,
		(landmarks[MOUTH_CORNER_LEFT] as Point).y - (landmarks[MOUTH_CORNER_RIGHT] as Point).y
	);
	const scale = faceW > 0 ? faceW : mouthW * 4;
	return (off / scale) * 90;
}

/**
 * Extract face geometry in image pixel coordinates from one normalized face.
 * Pure: unit-testable without the model.
 */
export function extractGeometry(face: NormalizedFace, imgW: number, imgH: number): FaceGeometry {
	const landmarks: Point[] = face.landmarks.map((p) => ({ x: p.x * imgW, y: p.y * imgH }));
	const p78 = landmarks[MOUTH_CORNER_RIGHT] as Point;
	const p308 = landmarks[MOUTH_CORNER_LEFT] as Point;
	const mouthW = Math.hypot(p308.x - p78.x, p308.y - p78.y);
	const mouthCx = (p78.x + p308.x) / 2;
	const mouthCy = (p78.y + p308.y) / 2;
	const roll = Math.atan2(p308.y - p78.y, p308.x - p78.x);
	const innerRing = INNER_LIP.map((i) => landmarks[i] as Point);
	const innerArea = polygonArea(innerRing);
	const midline = fitLine(MIDLINE_IDX.map((i) => landmarks[i] as Point));
	const upper = landmarks[DENTAL_MIDLINE_UPPER] as Point;
	const lower = landmarks[DENTAL_MIDLINE_LOWER] as Point;
	const dentalMidX = (upper.x + lower.x) / 2;

	let yawDeg = 0;
	let pitchDeg = 0;
	let matrixOk = false;
	if (face.matrix) {
		try {
			const e = eulerFromMatrix(face.matrix);
			if (
				Number.isFinite(e.yaw) &&
				Number.isFinite(e.pitch) &&
				Math.abs(e.yaw) < 60 &&
				Math.abs(e.pitch) < 60
			) {
				yawDeg = e.yaw;
				pitchDeg = e.pitch;
				matrixOk = true;
			}
		} catch {
			// fall through to the landmark heuristic
		}
	}
	if (!matrixOk) yawDeg = yawFromLandmarks(landmarks);

	return {
		landmarks,
		mouthW,
		mouthCx,
		mouthCy,
		roll,
		yawDeg,
		pitchDeg,
		innerArea,
		dentalMidX,
		midline
	};
}

/**
 * Face-stage quality gates (SPEC-015), pure. Takes the detected faces
 * (largest first) plus the geometry of the chosen face; the caller passes
 * geometry null when NO_FACE fired. mouthW is in original-image px
 * (pipeline section 2 measures MOUTH_TOO_SMALL on the original).
 */
export function faceStageGates(
	faces: NormalizedFace[],
	geometry: FaceGeometry | null,
	mouthWOriginalPx: number
): QualityGate[] {
	const gates: QualityGate[] = [];
	if (faces.length === 0 || geometry === null) {
		gates.push({ code: 'NO_FACE', severity: 'block' });
		return gates;
	}
	const largest = faces[0] as NormalizedFace;
	const big = faces.filter(
		(f) => f.boxArea > FACE.MULTIPLE_FACE_AREA_RATIO * largest.boxArea
	).length;
	if (big > 1) gates.push({ code: 'MULTIPLE_FACES', severity: 'warn' });

	if (geometry.innerArea < FACE.MOUTH_CLOSED_AREA_RATIO * geometry.mouthW * geometry.mouthW) {
		gates.push({ code: 'MOUTH_CLOSED', severity: 'block' });
	}
	const ay = Math.abs(geometry.yawDeg);
	const ap = Math.abs(geometry.pitchDeg);
	if (ay > FACE.HEAD_TURN_BLOCK_DEG || ap > FACE.HEAD_TURN_BLOCK_DEG) {
		gates.push({ code: 'HEAD_TURNED', severity: 'block' });
	} else if (ay > FACE.HEAD_TURN_WARN_DEG || ap > FACE.HEAD_TURN_WARN_DEG) {
		gates.push({ code: 'HEAD_TURNED', severity: 'warn' });
	}
	if (mouthWOriginalPx < FACE.MOUTH_MIN_BLOCK_PX) {
		gates.push({ code: 'MOUTH_TOO_SMALL', severity: 'block' });
	} else if (mouthWOriginalPx < FACE.MOUTH_MIN_WARN_PX) {
		gates.push({ code: 'MOUTH_TOO_SMALL', severity: 'warn' });
	}
	return gates;
}

/** Assert the landmarker returned a full 478-point mesh. */
export function assertFullMesh(face: NormalizedFace): void {
	if (face.landmarks.length < LANDMARK_COUNT) {
		throw new Error(`Face mesh has ${face.landmarks.length} points, expected ${LANDMARK_COUNT}`);
	}
}
