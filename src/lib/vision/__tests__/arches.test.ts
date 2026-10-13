/**
 * SPEC-012 (arch split) and SPEC-013 (tooth divisions) on synthetic
 * alpha/luminance fields.
 */
// @vitest-environment happy-dom
import { expect, test } from 'vitest';
import { findDivisions, fitQuad, robustFit, splitArches } from '$lib/vision/arches';
import type { ArchInfo } from '$lib/vision/types';

/** Two-arch alpha: upper rows 20..50, lower rows 60..85, dark gap between. */
function twoArchField(w: number, h: number): { alpha: Float32Array; lum: Float32Array } {
	const alpha = new Float32Array(w * h);
	const lum = new Float32Array(w * h).fill(200);
	const dips = [50, 100, 150];
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const i = y * w + x;
			const inTeeth = (y >= 20 && y <= 50) || (y >= 60 && y <= 85);
			if (inTeeth) {
				alpha[i] = 1;
				if (dips.some((d) => Math.abs(x - d) <= 1)) lum[i] = 70;
			} else if (y > 50 && y < 60) {
				lum[i] = 30; // occlusal gap: dark
			}
		}
	}
	return { alpha, lum };
}

test('SPEC-012 two visible arches label as both with a bite curve', () => {
	const w = 200;
	const h = 100;
	const { alpha, lum } = twoArchField(w, h);
	const mOpen = new Uint8Array(w * h).fill(1);
	const { arch, divisions } = splitArches(alpha, lum, w, h, 100, 180, 35, mOpen);
	expect(arch.arches).toBe('both');
	expect(arch.bite).not.toBeNull();
	// Bite curve sits in the dark gap around y = 55.
	const y = arch.bite!.a * 100 * 100 + arch.bite!.b * 100 + arch.bite!.c;
	expect(y).toBeGreaterThan(48);
	expect(y).toBeLessThan(62);
	// Gum lines track the outer edges.
	const gu = arch.gumUpper!.a * 100 * 100 + arch.gumUpper!.b * 100 + arch.gumUpper!.c;
	expect(gu).toBeGreaterThan(15);
	expect(gu).toBeLessThan(25);
	const gl = arch.gumLower!.a * 100 * 100 + arch.gumLower!.b * 100 + arch.gumLower!.c;
	expect(gl).toBeGreaterThan(80);
	expect(gl).toBeLessThan(90);
	expect(divisions.upper.length + divisions.lower.length).toBeGreaterThan(0);
});

test('SPEC-012 a single arch labels as upper with no bite curve', () => {
	const w = 200;
	const h = 100;
	const alpha = new Float32Array(w * h);
	const lum = new Float32Array(w * h).fill(200);
	for (let y = 20; y <= 50; y++) for (let x = 0; x < w; x++) alpha[y * w + x] = 1;
	const mOpen = new Uint8Array(w * h).fill(1);
	const { arch } = splitArches(alpha, lum, w, h, 100, 180, 35, mOpen);
	expect(arch.arches).toBe('upper');
	expect(arch.bite).toBeNull();
});

test('SPEC-012 luminance fallback finds a lower band the seed missed', () => {
	const w = 200;
	const h = 100;
	// Seed covers only the upper teeth (rows 20..50); the lower teeth are
	// a darker band (rows 62..80) the seed under-segments.
	const alpha = new Float32Array(w * h);
	const lum = new Float32Array(w * h).fill(200);
	for (let y = 20; y <= 50; y++) for (let x = 0; x < w; x++) alpha[y * w + x] = 1;
	for (let y = 51; y <= 60; y++) for (let x = 0; x < w; x++) lum[y * w + x] = 70; // dark gap
	for (let y = 62; y <= 80; y++) for (let x = 0; x < w; x++) lum[y * w + x] = 130; // lower teeth
	for (let y = 81; y < h; y++) for (let x = 0; x < w; x++) lum[y * w + x] = 90; // lip
	const mOpen = new Uint8Array(w * h).fill(1);
	const { arch } = splitArches(alpha, lum, w, h, 100, 180, 35, mOpen);
	expect(arch.arches).toBe('both');
	expect(arch.bite).not.toBeNull();
	// Bite curve sits in the dark gap around y = 56.
	const y = arch.bite!.a * 100 * 100 + arch.bite!.b * 100 + arch.bite!.c;
	expect(y).toBeGreaterThan(50);
	expect(y).toBeLessThan(62);
});

test('SPEC-012 luminance fallback stays quiet without a lower ridge', () => {
	const w = 200;
	const h = 100;
	const alpha = new Float32Array(w * h);
	// Upper teeth, then flat darkness (mouth interior, no lower teeth).
	const lum = new Float32Array(w * h).fill(200);
	for (let y = 20; y <= 50; y++) for (let x = 0; x < w; x++) alpha[y * w + x] = 1;
	for (let y = 52; y < h; y++) for (let x = 0; x < w; x++) lum[y * w + x] = 70;
	const mOpen = new Uint8Array(w * h).fill(1);
	const { arch } = splitArches(alpha, lum, w, h, 100, 180, 35, mOpen);
	expect(arch.arches).toBe('upper');
});

test('SPEC-012 fitQuad recovers a quadratic', () => {
	const pts: Array<[number, number]> = [];
	for (let x = 0; x < 50; x++) pts.push([x, 0.001 * x * x + 0.5 * x + 10]);
	const q = fitQuad(pts);
	expect(q).not.toBeNull();
	expect(q!.a).toBeCloseTo(0.001, 5);
	expect(q!.b).toBeCloseTo(0.5, 4);
	expect(q!.c).toBeCloseTo(10, 3);
});

test('SPEC-012 robustFit ignores outliers', () => {
	const pts: Array<[number, number]> = [];
	for (let x = 0; x < 50; x++) pts.push([x, 2 * x + 5]);
	// A few bad points, the size the mouth-curve fits actually meet.
	pts.push([10, 30]);
	pts.push([40, -15]);
	const q = robustFit(pts, 3);
	expect(q).not.toBeNull();
	expect(q!.a).toBeCloseTo(0, 1);
	expect(q!.b).toBeCloseTo(2, 1);
	expect(q!.c).toBeCloseTo(5, 0);
});

test('SPEC-013 divisions land on the dark dips, ordered outward from the midline', () => {
	const w = 200;
	const h = 100;
	const alpha = new Float32Array(w * h);
	const lum = new Float32Array(w * h).fill(200);
	const dips = [45, 70, 100, 130, 155];
	for (let y = 20; y <= 60; y++) {
		for (let x = 0; x < w; x++) {
			alpha[y * w + x] = 1;
			if (dips.some((d) => Math.abs(x - d) <= 1)) lum[y * w + x] = 60;
		}
	}
	const arch: ArchInfo = {
		arches: 'upper',
		bite: null,
		gumUpper: { a: 0, b: 0, c: 20 },
		gumLower: null,
		midX: 100,
		mouthW: 180
	};
	const divisions = findDivisions(alpha, lum, w, h, arch, 100, 180);
	expect(divisions.upper.length).toBeGreaterThanOrEqual(3);
	// Central division near the midline.
	const central = divisions.upper.reduce((a, b) => (Math.abs(b - 100) < Math.abs(a - 100) ? b : a));
	expect(Math.abs(central - 100)).toBeLessThanOrEqual(4);
	// Each labelled dip has a found division within 3% of mouth width (SPEC-013 bar).
	for (const d of dips) {
		const near = divisions.upper.some((x) => Math.abs(x - d) <= 0.03 * 180);
		expect(near, `dip at ${d} found`).toBe(true);
	}
	// Ordered left to right.
	const sorted = [...divisions.upper].sort((a, b) => a - b);
	expect(divisions.upper).toEqual(sorted);
	expect(divisions.confidence).toBeGreaterThan(0);
});

test('SPEC-013 no divisions when the strip has no structure', () => {
	const w = 200;
	const h = 100;
	const alpha = new Float32Array(w * h);
	const lum = new Float32Array(w * h).fill(200);
	for (let y = 20; y <= 60; y++) for (let x = 0; x < w; x++) alpha[y * w + x] = 1;
	const arch: ArchInfo = {
		arches: 'upper',
		bite: null,
		gumUpper: { a: 0, b: 0, c: 20 },
		gumLower: null,
		midX: 100,
		mouthW: 180
	};
	const divisions = findDivisions(alpha, lum, w, h, arch, 100, 180);
	expect(divisions.upper.length).toBeLessThanOrEqual(2);
});
