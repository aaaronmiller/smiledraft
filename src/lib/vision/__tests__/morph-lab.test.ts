/**
 * Morphology and statistics primitives used by the seed and the gates.
 */
// @vitest-environment happy-dom
import { expect, test } from 'vitest';
import {
	close,
	connectedComponents,
	convexHullArea,
	dilate,
	erode,
	fillSmallHoles,
	open
} from '$lib/vision/morph';
import { mad, otsu, percentile, sigmoid } from '$lib/vision/lab';

function maskOf(rows: string[]): { mask: Uint8Array; w: number; h: number } {
	const h = rows.length;
	const w = rows[0]?.length ?? 0;
	const mask = new Uint8Array(w * h);
	rows.forEach((row, y) =>
		[...row].forEach((ch, x) => {
			if (ch === '1') mask[y * w + x] = 1;
		})
	);
	return { mask, w, h };
}

test('morph erode shrinks and dilate grows a block', () => {
	const { mask, w, h } = maskOf(['00000', '01110', '01110', '01110', '00000']);
	const e = erode(mask, w, h, 1);
	expect(e[w * 2 + 2]).toBe(1);
	expect(e.reduce((a, b) => a + b, 0)).toBe(1);
	const d = dilate(mask, w, h, 1);
	expect(d.reduce((a, b) => a + b, 0)).toBe(25);
});

test('morph open removes speckle, close fills pinholes', () => {
	const speckled = maskOf(['00000', '01010', '01110', '01010', '00000']);
	const o = open(speckled.mask, speckled.w, speckled.h, 1);
	expect(o.reduce((a, b) => a + b, 0)).toBeLessThan(speckled.mask.reduce((a, b) => a + b, 0));
	const holed = maskOf(['00000', '01110', '01010', '01110', '00000']);
	const c = close(holed.mask, holed.w, holed.h, 1);
	expect(c[holed.w * 2 + 2]).toBe(1);
});

test('morph fillSmallHoles fills only small holes', () => {
	const { mask, w, h } = maskOf([
		'1111111',
		'1101011',
		'1111111',
		'1110001',
		'1110001',
		'1110001',
		'1111111'
	]);
	const filled = fillSmallHoles(mask, w, h, 4);
	expect(filled[1 * w + 3]).toBe(1); // 1-px hole filled
	expect(filled[4 * w + 4]).toBe(0); // large opening kept
});

test('morph connectedComponents finds separate blobs with bounds', () => {
	const { mask, w, h } = maskOf(['11000', '11000', '00000', '00110', '00110']);
	const comps = connectedComponents(mask, w, h);
	expect(comps.length).toBe(2);
	const areas = comps.map((c) => c.area).sort((a, b) => a - b);
	expect(areas).toEqual([4, 4]);
});

test('morph convexHullArea of a square', () => {
	expect(
		convexHullArea([
			[0, 0],
			[10, 0],
			[10, 10],
			[0, 10]
		])
	).toBe(100);
});

test('lab percentile and mad', () => {
	const v = Float32Array.from([1, 2, 3, 4, 100]);
	expect(percentile(v, 50)).toBe(3);
	expect(mad(v)).toBe(1);
	expect(percentile(new Float32Array(0), 50)).toBeNaN();
});

test('lab otsu separates a bimodal distribution', () => {
	const v = new Float32Array(200);
	for (let i = 0; i < 100; i++) v[i] = 20 + (i % 5);
	for (let i = 100; i < 200; i++) v[i] = 80 + (i % 5);
	const t = otsu(v);
	// First-maximizer behaviour (same as the WP-00 spike): the threshold
	// lands at the top of the lower mode, between the two mode centres.
	expect(t).toBeGreaterThan(15);
	expect(t).toBeLessThan(60);
});

test('lab sigmoid is 0.5 at zero and saturates', () => {
	expect(sigmoid(0)).toBe(0.5);
	expect(sigmoid(10)).toBeGreaterThan(0.9999);
	expect(sigmoid(-10)).toBeLessThan(0.0001);
});
