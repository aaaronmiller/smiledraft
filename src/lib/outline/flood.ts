/**
 * Colour-similarity flood fill for tap-to-add / tap-to-remove (WP-08).
 *
 * SPEC-020 (tap-to-add and tap-to-remove correction of the teeth outline),
 * SPEC-017 (manual marking from a single tap on the teeth).
 *
 * Imaging-pipeline.md section 13's SAM-unavailable fallback row specifies
 * this mechanism verbatim: "tap-to-fix uses colour flood fill bounded by
 * M_open". The pipeline section 5 tap-to-fix reuses a cached SAM embedding,
 * but WP-06 ships the EasyPortrait class-segmentation weights (OI-4), which
 * are not promptable, so there is no embedding to re-decode; the colour
 * fill is the specified fallback.
 *
 * Pure functions; no DOM, no network. All coordinates are in the working
 * outline's pixel grid (analysis resolution in production).
 */

import { srgbToLab } from '$lib/shade/color';

/** Per-pixel Lab, length w*h*3, row-major. */
export type LabField = Float32Array;

/** Build the Lab field from sRGB bytes (0..255). */
export function labFieldFromRgb(
	data: Uint8ClampedArray | Uint8Array,
	width: number,
	height: number
): LabField {
	if (data.length < width * height * 4) throw new Error('labFieldFromRgb: dimension mismatch');
	const out = new Float32Array(width * height * 3);
	for (let i = 0; i < width * height; i++) {
		const lab = srgbToLab({
			r: (data[i * 4] ?? 0) / 255,
			g: (data[i * 4 + 1] ?? 0) / 255,
			b: (data[i * 4 + 2] ?? 0) / 255
		});
		out[i * 3] = lab.L;
		out[i * 3 + 1] = lab.a;
		out[i * 3 + 2] = lab.b;
	}
	return out;
}

function labAt(field: LabField, i: number): [number, number, number] {
	return [field[i * 3] ?? 0, field[i * 3 + 1] ?? 0, field[i * 3 + 2] ?? 0];
}

/** Minimum tolerance in delta-E so flat regions still grow. */
export const FLOOD_MIN_TOLERANCE = 10;

/**
 * Adaptive tolerance: four times the local colour spread of the 3x3 seed
 * neighbourhood, floored at FLOOD_MIN_TOLERANCE. A tap on uniform enamel
 * gets a tight bound; a tap on shaded or textured teeth gets a wider one.
 */
export function adaptiveTolerance(
	field: LabField,
	width: number,
	height: number,
	seedX: number,
	seedY: number
): number {
	const samples: Array<[number, number, number]> = [];
	for (let dy = -1; dy <= 1; dy++) {
		for (let dx = -1; dx <= 1; dx++) {
			const x = Math.max(0, Math.min(width - 1, seedX + dx));
			const y = Math.max(0, Math.min(height - 1, seedY + dy));
			samples.push(labAt(field, y * width + x));
		}
	}
	const mean: [number, number, number] = [0, 0, 0];
	for (const s of samples) {
		mean[0] += s[0];
		mean[1] += s[1];
		mean[2] += s[2];
	}
	mean[0] /= samples.length;
	mean[1] /= samples.length;
	mean[2] /= samples.length;
	let spread = 0;
	for (const s of samples) {
		const d = Math.hypot(s[0] - mean[0], s[1] - mean[1], s[2] - mean[2]);
		if (d > spread) spread = d;
	}
	return Math.max(FLOOD_MIN_TOLERANCE, 4 * spread);
}

/**
 * Grow the teeth-coloured region connected to the tap point.
 *
 * @param bound a binary gate the region may not cross: the mouth opening
 *   for tap-to-add (SPEC-020), the current outline for tap-to-remove.
 * @returns binary region (0/1); empty when the seed itself is gated out.
 */
export function floodGrow(
	field: LabField,
	width: number,
	height: number,
	seedX: number,
	seedY: number,
	bound: Uint8Array,
	tolerance?: number
): Uint8Array {
	if (bound.length !== width * height) throw new Error('floodGrow: dimension mismatch');
	const out = new Uint8Array(width * height);
	const sx = Math.max(0, Math.min(width - 1, Math.round(seedX)));
	const sy = Math.max(0, Math.min(height - 1, Math.round(seedY)));
	const seedIdx = sy * width + sx;
	if ((bound[seedIdx] ?? 0) === 0) return out;

	const tol = tolerance ?? adaptiveTolerance(field, width, height, sx, sy);
	const [sl, sa, sb] = labAt(field, seedIdx);
	const stack: number[] = [seedIdx];
	out[seedIdx] = 1;
	while (stack.length > 0) {
		const i = stack.pop() as number;
		const x = i % width;
		const y = (i / width) | 0;
		for (let dy = -1; dy <= 1; dy++) {
			for (let dx = -1; dx <= 1; dx++) {
				if (dx === 0 && dy === 0) continue;
				const nx = x + dx;
				const ny = y + dy;
				if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
				const ni = ny * width + nx;
				if ((out[ni] ?? 0) === 1 || (bound[ni] ?? 0) === 0) continue;
				const d = Math.hypot(
					(field[ni * 3] ?? 0) - sl,
					(field[ni * 3 + 1] ?? 0) - sa,
					(field[ni * 3 + 2] ?? 0) - sb
				);
				if (d <= tol) {
					out[ni] = 1;
					stack.push(ni);
				}
			}
		}
	}
	return out;
}

/** Union two binary outlines (tap-to-add commits its region). */
export function outlineUnion(a: Uint8Array, b: Uint8Array): Uint8Array {
	if (a.length !== b.length) throw new Error('outlineUnion: dimension mismatch');
	const out = new Uint8Array(a.length);
	for (let i = 0; i < out.length; i++) out[i] = (a[i] ?? 0) > 0 || (b[i] ?? 0) > 0 ? 1 : 0;
	return out;
}

/** Subtract a region from a binary outline (tap-to-remove commits its region). */
export function outlineSubtract(a: Uint8Array, b: Uint8Array): Uint8Array {
	if (a.length !== b.length) throw new Error('outlineSubtract: dimension mismatch');
	const out = new Uint8Array(a.length);
	for (let i = 0; i < out.length; i++) out[i] = (a[i] ?? 0) > 0 && (b[i] ?? 0) === 0 ? 1 : 0;
	return out;
}
