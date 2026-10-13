/**
 * Binary-mask helpers for the segment worker (WP-06, SPEC-011).
 * Pure functions; no DOM, no network.
 */

/** Intersection over union of two binary masks. */
export function iouBinary(a: Uint8Array, b: Uint8Array): number {
	if (a.length !== b.length) throw new Error('iouBinary: length mismatch');
	let inter = 0;
	let union = 0;
	for (let i = 0; i < a.length; i++) {
		const pa = (a[i] ?? 0) > 0;
		const pb = (b[i] ?? 0) > 0;
		if (pa && pb) inter++;
		if (pa || pb) union++;
	}
	return union === 0 ? 0 : inter / union;
}

/**
 * Square dilation by a radius in whole texels (Chebyshev distance).
 * Used for RING_DILATE-style constraint bands.
 */
export function dilateSquare(
	mask: Uint8Array,
	width: number,
	height: number,
	radiusPx: number
): Uint8Array {
	if (mask.length !== width * height) throw new Error('dilateSquare: dimension mismatch');
	const r = Math.max(0, Math.round(radiusPx));
	if (r === 0) return mask.slice();
	const out = new Uint8Array(mask.length);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			let hit = 0;
			const y0 = Math.max(0, y - r);
			const y1 = Math.min(height - 1, y + r);
			const x0 = Math.max(0, x - r);
			const x1 = Math.min(width - 1, x + r);
			for (let yy = y0; yy <= y1 && !hit; yy++) {
				for (let xx = x0; xx <= x1; xx++) {
					if ((mask[yy * width + xx] ?? 0) > 0) {
						hit = 1;
						break;
					}
				}
			}
			out[y * width + x] = hit;
		}
	}
	return out;
}

/** Logical AND of two binary masks. */
export function andMasks(a: Uint8Array, b: Uint8Array): Uint8Array {
	if (a.length !== b.length) throw new Error('andMasks: length mismatch');
	const out = new Uint8Array(a.length);
	for (let i = 0; i < a.length; i++) out[i] = (a[i] ?? 0) > 0 && (b[i] ?? 0) > 0 ? 1 : 0;
	return out;
}

/** Logical OR of two binary masks. */
export function orMasks(a: Uint8Array, b: Uint8Array): Uint8Array {
	if (a.length !== b.length) throw new Error('orMasks: length mismatch');
	const out = new Uint8Array(a.length);
	for (let i = 0; i < a.length; i++) out[i] = (a[i] ?? 0) > 0 || (b[i] ?? 0) > 0 ? 1 : 0;
	return out;
}

/**
 * Compactness of a binary mask: foreground area divided by its convex-hull
 * area (imaging-pipeline.md section 5 step 5). Hull via Andrew's monotone
 * chain over foreground texels.
 */
export function compactness(mask: Uint8Array, width: number, height: number): number {
	if (mask.length !== width * height) throw new Error('compactness: dimension mismatch');
	const pts: Array<[number, number]> = [];
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			if ((mask[y * width + x] ?? 0) > 0) pts.push([x, y]);
		}
	}
	const n = pts.length;
	if (n < 3) return n === 0 ? 0 : 1;
	const sorted = pts.slice().sort((p, q) => p[0] - q[0] || p[1] - q[1]);
	const cross = (o: [number, number], a: [number, number], b: [number, number]): number =>
		(a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
	const lower: Array<[number, number]> = [];
	for (const p of sorted) {
		while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) {
			lower.pop();
		}
		lower.push(p);
	}
	const upper: Array<[number, number]> = [];
	for (let i = sorted.length - 1; i >= 0; i--) {
		const p = sorted[i]!;
		while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) {
			upper.pop();
		}
		upper.push(p);
	}
	lower.pop();
	upper.pop();
	const hull = lower.concat(upper);
	let area2 = 0;
	for (let i = 0; i < hull.length; i++) {
		const p = hull[i]!;
		const q = hull[(i + 1) % hull.length]!;
		area2 += p[0] * q[1] - q[0] * p[1];
	}
	const hullArea = Math.abs(area2) / 2;
	return hullArea < 1 ? 1 : Math.min(1, n / hullArea);
}

/** Fraction of texels in a float map above a threshold. */
export function fractionAbove(map: Float32Array, threshold: number): number {
	let hit = 0;
	for (let i = 0; i < map.length; i++) if ((map[i] ?? 0) > threshold) hit++;
	return map.length === 0 ? 0 : hit / map.length;
}

/** Tight bounding box of a binary mask, null when empty. */
export function tightBox(
	mask: Uint8Array,
	width: number,
	height: number
): { x: number; y: number; width: number; height: number } | null {
	let x0 = width;
	let y0 = height;
	let x1 = -1;
	let y1 = -1;
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			if ((mask[y * width + x] ?? 0) > 0) {
				if (x < x0) x0 = x;
				if (x > x1) x1 = x;
				if (y < y0) y0 = y;
				if (y > y1) y1 = y;
			}
		}
	}
	if (x1 < 0) return null;
	return { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}
