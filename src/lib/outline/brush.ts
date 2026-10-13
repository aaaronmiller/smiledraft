/**
 * Brush add / erase strokes for outline correction (WP-08).
 *
 * SPEC-021: an add brush and an erase brush with adjustable size and edge
 * softness, with zoom and pan for precise work. Strokes paint into the
 * binary working outline. Edge softness widens the painted disc by a
 * feather band (proportional to the softness setting) whose edge is
 * blurred before thresholding, so a soft brush covers slightly more than
 * a hard brush at the same size and leaves a gentler transition for the
 * soft matte to follow.
 *
 * Pure functions; no DOM, no network. Coordinates are in the working
 * outline's pixel grid.
 */

import { boxBlur } from '$lib/segment/matte';

export interface StrokePoint {
	x: number;
	y: number;
}

/** Brush radius bounds in working-grid pixels (SPEC-021 adjustable size). */
export const BRUSH_RADIUS_MIN = 2;
export const BRUSH_RADIUS_MAX = 120;

/**
 * Paint one stroke into a binary outline.
 *
 * @param target  binary outline, mutated in place.
 * @param points  stroke path in grid pixels.
 * @param radius  brush radius in grid pixels.
 * @param softness 0 (hard edge) to 1 (soft edge); adds a feather band of
 *   up to 0.75 x radius around the disc.
 * @param value 1 to add teeth area, 0 to erase.
 */
export function paintStroke(
	target: Uint8Array,
	width: number,
	height: number,
	points: StrokePoint[],
	radius: number,
	softness: number,
	value: 0 | 1
): void {
	if (target.length !== width * height) throw new Error('paintStroke: dimension mismatch');
	if (points.length === 0) return;
	const r = Math.max(BRUSH_RADIUS_MIN, Math.min(BRUSH_RADIUS_MAX, Math.round(radius)));
	const soft = Math.max(0, Math.min(1, softness));
	const feather = Math.round(soft * r * 0.75);
	const discR = r + feather;
	const pad = discR + feather + 1;

	let minX = width;
	let minY = height;
	let maxX = 0;
	let maxY = 0;
	for (const p of points) {
		if (p.x < minX) minX = p.x;
		if (p.y < minY) minY = p.y;
		if (p.x > maxX) maxX = p.x;
		if (p.y > maxY) maxY = p.y;
	}
	const x0 = Math.max(0, Math.floor(minX) - pad);
	const y0 = Math.max(0, Math.floor(minY) - pad);
	const x1 = Math.min(width - 1, Math.ceil(maxX) + pad);
	const y1 = Math.min(height - 1, Math.ceil(maxY) + pad);
	const bw = x1 - x0 + 1;
	const bh = y1 - y0 + 1;

	// Interpolate between path points so fast strokes leave no gaps.
	const dense: StrokePoint[] = [];
	for (let k = 0; k < points.length; k++) {
		const p = points[k];
		if (!p) continue;
		dense.push(p);
		const q = points[k + 1];
		if (q) {
			const dist = Math.hypot(q.x - p.x, q.y - p.y);
			const steps = Math.min(64, Math.max(1, Math.ceil(dist / (r / 2))));
			for (let s = 1; s < steps; s++) {
				dense.push({ x: p.x + ((q.x - p.x) * s) / steps, y: p.y + ((q.y - p.y) * s) / steps });
			}
		}
	}

	// Stamp the stroke into a scratch field, blur the feather band, then
	// threshold at 0.5. The 0.5 contour of a disc blurred by `feather`
	// sits slightly inside the stamped radius, so coverage grows
	// monotonically with softness.
	const field = new Float32Array(bw * bh);
	for (let i = 0; i < field.length; i++) field[i] = value === 1 ? 0 : 1;
	for (const p of dense) {
		const cx = p.x - x0;
		const cy = p.y - y0;
		for (
			let yy = Math.max(0, Math.floor(cy - discR));
			yy <= Math.min(bh - 1, Math.ceil(cy + discR));
			yy++
		) {
			for (
				let xx = Math.max(0, Math.floor(cx - discR));
				xx <= Math.min(bw - 1, Math.ceil(cx + discR));
				xx++
			) {
				if (Math.hypot(xx - cx, yy - cy) <= discR) field[yy * bw + xx] = value;
			}
		}
	}
	const blurred = feather > 0 ? boxBlur(field, bw, bh, feather) : field;
	for (let yy = 0; yy < bh; yy++) {
		for (let xx = 0; xx < bw; xx++) {
			const painted = (blurred[yy * bw + xx] ?? 0.5) >= 0.5;
			const gi = (y0 + yy) * width + (x0 + xx);
			if (value === 1) {
				if (painted) target[gi] = 1;
			} else {
				if (!painted) target[gi] = 0;
			}
		}
	}
}
