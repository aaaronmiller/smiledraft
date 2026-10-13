/**
 * SPEC-010: ROI transform math (pure) and polygon rasterization.
 */
// @vitest-environment happy-dom
import { expect, test } from 'vitest';
import { ROI } from '$lib/config/imaging';
import { rasterizePolygon } from '$lib/vision/morph';
import { makeToImage, roiTransform } from '$lib/vision/roi';

test('SPEC-010 toRoi centres the mouth and maps W to ROI_MOUTH_PX', () => {
	const t = roiTransform(320, 240, 0, 200);
	const [u, v] = t.toRoi(320, 240);
	expect(u).toBeCloseTo(t.size / 2, 9);
	expect(v).toBeCloseTo(t.size / 2, 9);
	// A point W/2 to the right of centre lands ROI_MOUTH_PX/2 to the right.
	const [u2] = t.toRoi(420, 240);
	expect(u2 - u).toBeCloseTo(ROI.MOUTH_PX / 2, 6);
	expect(t.size).toBe(Math.ceil(ROI.MOUTH_PX * (1 + 2 * ROI.PAD)));
});

test('SPEC-010 toRoi and toImage invert each other, including roll', () => {
	const t = roiTransform(320, 240, 0.35, 200);
	const points: Array<[number, number]> = [
		[320, 240],
		[420, 200],
		[100, 500],
		[600, 100]
	];
	for (const [x, y] of points) {
		const [u, v] = t.toRoi(x, y);
		const [x2, y2] = t.toImage(u, v);
		expect(x2).toBeCloseTo(x, 6);
		expect(y2).toBeCloseTo(y, 6);
	}
});

test('SPEC-010 makeToImage rebuilds the mapping from stored parameters', () => {
	const t = roiTransform(320, 240, -0.2, 150);
	const rebuilt = makeToImage({ cx: 320, cy: 240, roll: -0.2, scale: t.scale, size: t.size });
	const points: Array<[number, number]> = [
		[100, 100],
		[400, 300],
		[t.size / 2, t.size / 2]
	];
	for (const [u, v] of points) {
		const [x1, y1] = t.toImage(u, v);
		const [x2, y2] = rebuilt(u, v);
		expect(x2).toBeCloseTo(x1, 9);
		expect(y2).toBeCloseTo(y1, 9);
	}
});

test('SPEC-010 rasterizePolygon fills a triangle with the expected area', () => {
	const w = 100;
	const h = 100;
	const tri: Array<[number, number]> = [
		[10, 10],
		[90, 10],
		[10, 90]
	];
	const mask = rasterizePolygon(tri, w, h);
	let count = 0;
	for (let i = 0; i < w * h; i++) if (mask[i]) count++;
	// Right triangle legs 80: area 3200, rasterization within a few percent.
	expect(count).toBeGreaterThan(3200 * 0.95);
	expect(count).toBeLessThan(3200 * 1.05);
});

test('SPEC-010 rasterizePolygon of a degenerate polygon is empty', () => {
	const mask = rasterizePolygon(
		[
			[1, 1],
			[2, 2]
		],
		10,
		10
	);
	expect(mask.every((v) => v === 0)).toBe(true);
});
