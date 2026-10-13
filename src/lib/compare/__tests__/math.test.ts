/**
 * WP-09 compare geometry unit tests (SPEC-040 split math, SPEC-042
 * mouth zoom). Pure functions on synthetic arrays; no photos.
 */
import { describe, expect, it } from 'vitest';
import { clampSplit, mouthBox, zoomCss, zoomTransform } from '$lib/compare/math';

function openMask(
	w: number,
	h: number,
	x0: number,
	y0: number,
	x1: number,
	y1: number
): Uint8Array {
	const m = new Uint8Array(w * h);
	for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) m[y * w + x] = 1;
	return m;
}

describe('SPEC-042 mouthBox', () => {
	it('SPEC-042 frames the opening with a margin on every side', () => {
		const m = openMask(100, 80, 30, 20, 70, 60);
		const box = mouthBox(m, 100, 80, 0.25);
		// Opening is 41x41; 25% margin is 10.25 each side:
		// x: floor(30-10.25)=19 .. ceil(70+10.25)=81; y: floor(20-10.25)=9 .. ceil(60+10.25)=71.
		expect(box.x).toBe(19);
		expect(box.y).toBe(9);
		expect(box.w).toBe(63);
		expect(box.h).toBe(63);
	});

	it('SPEC-042 clamps the margin to the image bounds', () => {
		const m = openMask(100, 80, 0, 0, 10, 10);
		const box = mouthBox(m, 100, 80, 0.25);
		expect(box.x).toBe(0);
		expect(box.y).toBe(0);
		expect(box.x + box.w).toBeLessThanOrEqual(100);
		expect(box.y + box.h).toBeLessThanOrEqual(80);
	});

	it('SPEC-042 falls back to the full image when the opening is empty', () => {
		const box = mouthBox(new Uint8Array(100 * 80), 100, 80, 0.25);
		expect(box).toEqual({ x: 0, y: 0, w: 100, h: 80 });
	});
});

describe('SPEC-042 zoomTransform', () => {
	it('SPEC-042 scales the mouth box to fill the view and centres it', () => {
		const t = zoomTransform({ x: 20, y: 10, w: 61, h: 61 }, 100, 80);
		// Height is the binding dimension: 80/61.
		expect(t.scale).toBeCloseTo(80 / 61, 6);
		// Box centre maps to view centre.
		const cx = t.scale * (20 + 61 / 2) + t.tx * 100;
		const cy = t.scale * (10 + 61 / 2) + t.ty * 80;
		expect(cx).toBeCloseTo(50, 6);
		expect(cy).toBeCloseTo(40, 6);
	});

	it('SPEC-042 zoomCss emits a valid origin-zero transform', () => {
		const css = zoomCss({ scale: 1.3115, tx: -0.123, ty: 0.045 });
		expect(css).toBe('translate(-12.300%, 4.500%) scale(1.3115)');
	});
});

describe('SPEC-040 clampSplit', () => {
	it('SPEC-040 clamps the divider to the 0..100 slider range', () => {
		expect(clampSplit(-5)).toBe(0);
		expect(clampSplit(0)).toBe(0);
		expect(clampSplit(37.5)).toBe(37.5);
		expect(clampSplit(100)).toBe(100);
		expect(clampSplit(140)).toBe(100);
	});
});
