/**
 * Batch sRGB to CIELAB conversion and small statistics (WP-05).
 *
 * The conversion math is the standard IEC 61966-2-1 / CIE 15:2004 chain;
 * every constant comes from `src/lib/shade/color-constants.ts` (the WP-03
 * single source of truth, codegen-shared with the GLSL), so the vision
 * worker can never drift from the shade engine. SPEC-010/011 support:
 * the colour seed (pipeline section 4) reasons in CIELAB.
 */

import { CIELAB, D65_WHITE, SRGB_TO_XYZ, SRGB_TRANSFER } from '$lib/shade/color-constants';

export interface LabPlanes {
	L: Float32Array;
	A: Float32Array;
	B: Float32Array;
	/** Chroma = hypot(a, b). */
	C: Float32Array;
}

const srgbToLinearChannel = (c255: number): number => {
	const c = c255 / 255;
	return c <= SRGB_TRANSFER.threshold
		? c / SRGB_TRANSFER.linearSlope
		: Math.pow((c + SRGB_TRANSFER.offset) / SRGB_TRANSFER.offsetPlusOne, SRGB_TRANSFER.gamma);
};

const labF = (t: number): number =>
	t > CIELAB.epsilon ? Math.cbrt(t) : (CIELAB.kappa * t + 16) / 116;

/**
 * Convert a whole ImageData to planar CIELAB (D65) Float32Arrays.
 * Matches `srgbToLab` in `src/lib/shade/color.ts` per channel.
 */
export function imageDataToLab(img: ImageData): LabPlanes {
	const n = img.width * img.height;
	const L = new Float32Array(n);
	const A = new Float32Array(n);
	const B = new Float32Array(n);
	const C = new Float32Array(n);
	const d = img.data;
	const m = SRGB_TO_XYZ;
	const r0 = m[0] as readonly [number, number, number];
	const r1 = m[1] as readonly [number, number, number];
	const r2 = m[2] as readonly [number, number, number];
	const wx = D65_WHITE[0];
	const wy = D65_WHITE[1];
	const wz = D65_WHITE[2];
	for (let i = 0; i < n; i++) {
		const r = srgbToLinearChannel(d[i * 4] as number);
		const g = srgbToLinearChannel(d[i * 4 + 1] as number);
		const b = srgbToLinearChannel(d[i * 4 + 2] as number);
		const x = (r0[0] * r + r0[1] * g + r0[2] * b) / wx;
		const y = (r1[0] * r + r1[1] * g + r1[2] * b) / wy;
		const z = (r2[0] * r + r2[1] * g + r2[2] * b) / wz;
		const fx = labF(x);
		const fy = labF(y);
		const fz = labF(z);
		const li = 116 * fy - 16;
		const ai = 500 * (fx - fy);
		const bi = 200 * (fy - fz);
		L[i] = li;
		A[i] = ai;
		B[i] = bi;
		C[i] = Math.hypot(ai, bi);
	}
	return { L, A, B, C };
}

/** Percentile of a Float32Array (copies and sorts). */
export function percentile(values: Float32Array, p: number): number {
	if (values.length === 0) return NaN;
	const arr = Array.from(values);
	arr.sort((x, y) => x - y);
	const idx = Math.min(arr.length - 1, Math.max(0, Math.floor((p / 100) * arr.length)));
	return arr[idx] as number;
}

/** Median absolute deviation around the median (or a given centre). */
export function mad(values: Float32Array, med?: number): number {
	const m = med !== undefined ? med : percentile(values, 50);
	const dev = new Float32Array(values.length);
	for (let i = 0; i < values.length; i++) dev[i] = Math.abs((values[i] as number) - m);
	return percentile(dev, 50);
}

/** Otsu threshold for values in [min, max] (L* range by default). */
export function otsu(values: Float32Array, min = 0, max = 100, bins = 64): number {
	const hist = new Float64Array(bins);
	for (let i = 0; i < values.length; i++) {
		const v = values[i] as number;
		const b = Math.min(bins - 1, Math.max(0, Math.floor(((v - min) / (max - min)) * bins)));
		hist[b] = (hist[b] as number) + 1;
	}
	const total = values.length;
	let sum = 0;
	for (let b = 0; b < bins; b++) sum += b * (hist[b] as number);
	let sumB = 0;
	let wB = 0;
	let best = 0;
	let bestVar = -1;
	for (let b = 0; b < bins; b++) {
		wB += hist[b] as number;
		if (wB === 0) continue;
		const wF = total - wB;
		if (wF === 0) break;
		sumB += b * (hist[b] as number);
		const mB = sumB / wB;
		const mF = (sum - sumB) / wF;
		const v = wB * wF * (mB - mF) * (mB - mF);
		if (v > bestVar) {
			bestVar = v;
			best = b;
		}
	}
	return min + ((best + 0.5) / bins) * (max - min);
}

export function sigmoid(x: number): number {
	return 1 / (1 + Math.exp(-x));
}

/** Shoelace polygon area (absolute, px^2). */
export function polygonArea(pts: Array<{ x: number; y: number }>): number {
	let a = 0;
	for (let i = 0; i < pts.length; i++) {
		const p = pts[i] as { x: number; y: number };
		const q = pts[(i + 1) % pts.length] as { x: number; y: number };
		a += p.x * q.y - q.x * p.y;
	}
	return Math.abs(a) / 2;
}
