/**
 * Compare geometry helpers (WP-09): mouth framing for the zoom toggle
 * (SPEC-042) and split-view divider math (SPEC-040).
 *
 * Pure functions; unit-tested in src/lib/compare/__tests__/math.test.ts.
 * All boxes are in image coordinates with the origin at the top left.
 */

/** Rectangle in image coordinates. */
export interface Box {
	x: number;
	y: number;
	w: number;
	h: number;
}

/**
 * Bounding box of the mouth opening (mOpen > 0.5), expanded by
 * `marginFrac` of its own size on every side and clamped to the image.
 * The margin is what SPEC-042's "frames the mouth with margin" means.
 * Falls back to the full image when the opening is empty.
 */
export function mouthBox(mOpen: Uint8Array, w: number, h: number, marginFrac = 0.25): Box {
	let x0 = w;
	let y0 = h;
	let x1 = -1;
	let y1 = -1;
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			if (mOpen[y * w + x]! > 0.5) {
				if (x < x0) x0 = x;
				if (y < y0) y0 = y;
				if (x > x1) x1 = x;
				if (y > y1) y1 = y;
			}
		}
	}
	if (x1 < x0 || y1 < y0) return { x: 0, y: 0, w, h };
	const bw = x1 - x0 + 1;
	const bh = y1 - y0 + 1;
	const mx = bw * marginFrac;
	const my = bh * marginFrac;
	const nx0 = Math.max(0, Math.floor(x0 - mx));
	const ny0 = Math.max(0, Math.floor(y0 - my));
	const nx1 = Math.min(w - 1, Math.ceil(x1 + mx));
	const ny1 = Math.min(h - 1, Math.ceil(y1 + my));
	return { x: nx0, y: ny0, w: nx1 - nx0 + 1, h: ny1 - ny0 + 1 };
}

/**
 * CSS transform parameters that frame `box` in a `viewW` x `viewH` view:
 * the box is scaled to fill the view and centred. Translations are
 * fractions of the view size, so the result is independent of the
 * element's displayed size (the stage canvas is responsive).
 */
export interface ZoomTransform {
	scale: number;
	/** Horizontal translation as a fraction of the view width. */
	tx: number;
	/** Vertical translation as a fraction of the view height. */
	ty: number;
}

export function zoomTransform(box: Box, viewW: number, viewH: number): ZoomTransform {
	const scale = Math.min(viewW / box.w, viewH / box.h);
	return {
		scale,
		tx: 0.5 - (scale * (box.x + box.w / 2)) / viewW,
		ty: 0.5 - (scale * (box.y + box.h / 2)) / viewH
	};
}

/**
 * Render a ZoomTransform as a CSS transform string for an element with
 * `transform-origin: 0 0`. Percentage translations refer to the
 * element's own size, which keeps the framing correct at any display
 * size.
 */
export function zoomCss(t: ZoomTransform): string {
	return `translate(${(t.tx * 100).toFixed(3)}%, ${(t.ty * 100).toFixed(3)}%) scale(${t.scale.toFixed(4)})`;
}

/** Clamp the split divider position to the 0..100 slider range. */
export function clampSplit(v: number): number {
	return Math.max(0, Math.min(100, v));
}
