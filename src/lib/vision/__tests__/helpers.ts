/**
 * Shared fixtures for vision unit tests (not a test file itself).
 */

import type { NormalizedFace, FaceGeometry } from '$lib/vision/face';
import { INNER_LIP } from '$lib/vision/landmarks';

/** Identity 4x4 matrix, column-major. */
export function identityMatrix(): Float32Array {
	return Float32Array.from([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

/**
 * A synthetic normalized face: 478 points, mouth corners at
 * (cx - w/2, cy) and (cx + w/2, cy), inner lip ring as an ellipse with
 * semi-axes (w/2, h/2). All coordinates normalized [0, 1].
 */
export function makeFace(
	opts: {
		cx?: number;
		cy?: number;
		mouthW?: number;
		mouthH?: number;
		boxArea?: number;
		matrix?: Float32Array | null;
	} = {}
): NormalizedFace {
	const cx = opts.cx ?? 0.5;
	const cy = opts.cy ?? 0.55;
	const w = opts.mouthW ?? 0.2;
	const h = opts.mouthH ?? 0.06;
	const landmarks = Array.from({ length: 478 }, () => ({ x: cx, y: cy, z: 0 }));
	landmarks[168] = { x: cx, y: 0.3, z: 0 };
	landmarks[1] = { x: cx, y: 0.45, z: 0 };
	landmarks[152] = { x: cx, y: 0.7, z: 0 };
	landmarks[234] = { x: cx - 0.2, y: cy, z: 0 };
	landmarks[454] = { x: cx + 0.2, y: cy, z: 0 };
	// The ring list runs 78 (right corner) -> top (13) -> 308 (left
	// corner) -> bottom (14) -> 78. In image coords (y down) that is
	// theta = pi + 2*pi*k/20: k=0 right corner, k=5 top, k=10 left
	// corner, k=15 bottom. Placed after the overrides above so the ring
	// wins for 13/14 (dental midline x is cx either way).
	INNER_LIP.forEach((idx, k) => {
		const theta = Math.PI + (2 * Math.PI * k) / INNER_LIP.length;
		landmarks[idx] = { x: cx + (w / 2) * Math.cos(theta), y: cy + (h / 2) * Math.sin(theta), z: 0 };
	});
	// 78 and 308 are on the ring; pin them exactly to the corners
	// (right = smaller x, left = larger x). Same coordinates as the
	// ring placement above, so the polygon stays simple.
	landmarks[78] = { x: cx - w / 2, y: cy, z: 0 };
	landmarks[308] = { x: cx + w / 2, y: cy, z: 0 };
	return {
		landmarks,
		matrix: opts.matrix === undefined ? identityMatrix() : opts.matrix,
		boxArea: opts.boxArea ?? 0.2
	};
}

/** A FaceGeometry with sane defaults; overrides win. */
export function makeGeometry(overrides: Partial<FaceGeometry> = {}): FaceGeometry {
	const mouthW = overrides.mouthW ?? 200;
	return {
		landmarks: [],
		mouthW,
		mouthCx: 320,
		mouthCy: 240,
		roll: 0,
		yawDeg: 0,
		pitchDeg: 0,
		innerArea: 0.1 * mouthW * mouthW,
		dentalMidX: 320,
		midline: { a: 1, b: 0, c: -320 },
		...overrides
	};
}

/** Solid-colour ImageData for seed tests. */
export function solidImageData(w: number, h: number, r: number, g: number, b: number): ImageData {
	const img = new ImageData(w, h);
	for (let i = 0; i < w * h; i++) {
		img.data[i * 4] = r;
		img.data[i * 4 + 1] = g;
		img.data[i * 4 + 2] = b;
		img.data[i * 4 + 3] = 255;
	}
	return img;
}
