/**
 * Binary morphology and polygon rasterization on flat masks (WP-05).
 *
 * Small-radius ops supporting the colour seed (pipeline section 4) and the
 * mouth-opening masks (pipeline section 3). Pure array code, no DOM.
 */

/** Box erode with a square structuring element of radius r. */
export function erode(mask: Uint8Array, w: number, h: number, r: number): Uint8Array<ArrayBuffer> {
	const out = new Uint8Array(w * h);
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			let ok = 1;
			for (let dy = -r; dy <= r && ok; dy++) {
				const yy = y + dy;
				if (yy < 0 || yy >= h) {
					ok = 0;
					break;
				}
				for (let dx = -r; dx <= r; dx++) {
					const xx = x + dx;
					if (xx < 0 || xx >= w || !mask[yy * w + xx]) {
						ok = 0;
						break;
					}
				}
			}
			out[y * w + x] = ok;
		}
	}
	return out;
}

/** Box dilate with a square structuring element of radius r. */
export function dilate(mask: Uint8Array, w: number, h: number, r: number): Uint8Array<ArrayBuffer> {
	const out = new Uint8Array(w * h);
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			if (!mask[y * w + x]) continue;
			for (let dy = -r; dy <= r; dy++) {
				const yy = y + dy;
				if (yy < 0 || yy >= h) continue;
				for (let dx = -r; dx <= r; dx++) {
					const xx = x + dx;
					if (xx < 0 || xx >= w) continue;
					out[yy * w + xx] = 1;
				}
			}
		}
	}
	return out;
}

/** Morphological open: erode then dilate. */
export function open(mask: Uint8Array, w: number, h: number, r: number): Uint8Array<ArrayBuffer> {
	return dilate(erode(mask, w, h, r), w, h, r);
}

/** Morphological close: dilate then erode. */
export function close(mask: Uint8Array, w: number, h: number, r: number): Uint8Array<ArrayBuffer> {
	return erode(dilate(mask, w, h, r), w, h, r);
}

/**
 * Fill holes (background regions not connected to the border) smaller than
 * maxArea px. Flood fill from the border over the background.
 */
export function fillSmallHoles(
	mask: Uint8Array,
	w: number,
	h: number,
	maxArea: number
): Uint8Array<ArrayBuffer> {
	const bg = new Uint8Array(w * h);
	const stack: number[] = [];
	const push = (i: number): void => {
		if (!mask[i] && !bg[i]) {
			bg[i] = 1;
			stack.push(i);
		}
	};
	for (let x = 0; x < w; x++) {
		push(x);
		push((h - 1) * w + x);
	}
	for (let y = 0; y < h; y++) {
		push(y * w);
		push(y * w + w - 1);
	}
	while (stack.length > 0) {
		const i = stack.pop() as number;
		const x = i % w;
		const y = (i / w) | 0;
		if (x > 0) push(i - 1);
		if (x < w - 1) push(i + 1);
		if (y > 0) push(i - w);
		if (y < h - 1) push(i + w);
	}
	const out = new Uint8Array(mask);
	const seen = new Uint8Array(w * h);
	for (let i = 0; i < w * h; i++) {
		if (mask[i] || bg[i] || seen[i]) continue;
		const comp: number[] = [i];
		seen[i] = 1;
		for (let k = 0; k < comp.length; k++) {
			const c = comp[k] as number;
			const x = c % w;
			const y = (c / w) | 0;
			const neighbours = [
				x > 0 ? c - 1 : -1,
				x < w - 1 ? c + 1 : -1,
				y > 0 ? c - w : -1,
				y < h - 1 ? c + w : -1
			];
			for (const j of neighbours) {
				if (j >= 0 && !mask[j] && !bg[j] && !seen[j]) {
					seen[j] = 1;
					comp.push(j);
				}
			}
		}
		if (comp.length <= maxArea) {
			for (const c of comp) out[c] = 1;
		}
	}
	return out;
}

export interface Component {
	pixels: number[];
	area: number;
	minX: number;
	maxX: number;
	minY: number;
	maxY: number;
}

/** 4-connected components of a binary mask. */
export function connectedComponents(mask: Uint8Array, w: number, h: number): Component[] {
	const seen = new Uint8Array(w * h);
	const comps: Component[] = [];
	for (let i = 0; i < w * h; i++) {
		if (!mask[i] || seen[i]) continue;
		const pixels: number[] = [i];
		seen[i] = 1;
		let minX = w,
			maxX = 0,
			minY = h,
			maxY = 0;
		for (let k = 0; k < pixels.length; k++) {
			const c = pixels[k] as number;
			const x = c % w;
			const y = (c / w) | 0;
			if (x < minX) minX = x;
			if (x > maxX) maxX = x;
			if (y < minY) minY = y;
			if (y > maxY) maxY = y;
			const neighbours = [
				x > 0 ? c - 1 : -1,
				x < w - 1 ? c + 1 : -1,
				y > 0 ? c - w : -1,
				y < h - 1 ? c + w : -1
			];
			for (const j of neighbours) {
				if (j >= 0 && mask[j] && !seen[j]) {
					seen[j] = 1;
					pixels.push(j);
				}
			}
		}
		comps.push({ pixels, area: pixels.length, minX, maxX, minY, maxY });
	}
	return comps;
}

/**
 * Convex hull area of points via the Andrew monotone chain.
 * Points as [x, y] pairs.
 */
export function convexHullArea(points: Array<[number, number]>): number {
	if (points.length < 3) return 0;
	const pts = points.slice().sort((p, q) => (p[0] === q[0] ? p[1] - q[1] : p[0] - q[0]));
	const cross = (o: [number, number], a: [number, number], b: [number, number]): number =>
		(a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
	const lower: Array<[number, number]> = [];
	for (const p of pts) {
		while (
			lower.length >= 2 &&
			cross(
				lower[lower.length - 2] as [number, number],
				lower[lower.length - 1] as [number, number],
				p
			) <= 0
		)
			lower.pop();
		lower.push(p);
	}
	const upper: Array<[number, number]> = [];
	for (let i = pts.length - 1; i >= 0; i--) {
		const p = pts[i] as [number, number];
		while (
			upper.length >= 2 &&
			cross(
				upper[upper.length - 2] as [number, number],
				upper[upper.length - 1] as [number, number],
				p
			) <= 0
		)
			upper.pop();
		upper.push(p);
	}
	lower.pop();
	upper.pop();
	const hull = lower.concat(upper);
	let area = 0;
	for (let i = 0; i < hull.length; i++) {
		const [x1, y1] = hull[i] as [number, number];
		const [x2, y2] = hull[(i + 1) % hull.length] as [number, number];
		area += x1 * y2 - x2 * y1;
	}
	return Math.abs(area) / 2;
}

/**
 * Rasterize a polygon (scanline fill) into a Uint8 mask of the given size.
 * Points are in the same coordinate space as the mask.
 */
export function rasterizePolygon(
	points: Array<[number, number]>,
	w: number,
	h: number
): Uint8Array<ArrayBuffer> {
	const mask = new Uint8Array(w * h);
	if (points.length < 3) return mask;
	let minY = h,
		maxY = 0;
	for (const [, y] of points) {
		if (y < minY) minY = y;
		if (y > maxY) maxY = y;
	}
	minY = Math.max(0, Math.floor(minY));
	maxY = Math.min(h - 1, Math.ceil(maxY));
	const n = points.length;
	for (let y = minY; y <= maxY; y++) {
		const xs: number[] = [];
		for (let i = 0; i < n; i++) {
			const [x1, y1] = points[i] as [number, number];
			const [x2, y2] = points[(i + 1) % n] as [number, number];
			if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) {
				xs.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
			}
		}
		xs.sort((a, b) => a - b);
		for (let k = 0; k + 1 < xs.length; k += 2) {
			const x0 = Math.max(0, Math.ceil(xs[k] as number));
			const x1 = Math.min(w - 1, Math.floor(xs[k + 1] as number));
			for (let x = x0; x <= x1; x++) mask[y * w + x] = 1;
		}
	}
	return mask;
}
