/**
 * Brush stroke unit tests (WP-08).
 *
 * SPEC-021: an add brush and an erase brush with adjustable size and edge
 * softness. Synthetic binary outlines only; no photos.
 */

import { describe, expect, test } from 'vitest';
import { BRUSH_RADIUS_MAX, BRUSH_RADIUS_MIN, paintStroke } from '../brush';

const W = 64;
const H = 48;

function empty(): Uint8Array {
	return new Uint8Array(W * H);
}

function full(): Uint8Array {
	return new Uint8Array(W * H).fill(1);
}

function coverage(m: Uint8Array): number {
	let n = 0;
	for (let i = 0; i < m.length; i++) if ((m[i] ?? 0) > 0) n++;
	return n;
}

test('SPEC-021 add brush paints a disc of roughly the requested size', () => {
	const m = empty();
	paintStroke(m, W, H, [{ x: 32, y: 24 }], 8, 0, 1);
	const c = coverage(m);
	// pi * 8^2 = 201; allow rasterisation slack either way.
	expect(c).toBeGreaterThan(140);
	expect(c).toBeLessThan(280);
});

test('SPEC-021 erase brush removes painted area', () => {
	const m = full();
	paintStroke(m, W, H, [{ x: 32, y: 24 }], 10, 0, 0);
	expect(coverage(m)).toBeLessThan(W * H - 200);
});

test('SPEC-021 strokes interpolate between distant points without gaps', () => {
	const m = empty();
	paintStroke(
		m,
		W,
		H,
		[
			{ x: 8, y: 24 },
			{ x: 56, y: 24 }
		],
		4,
		0,
		1
	);
	// Every column along the line must have paint near y = 24.
	for (let x = 8; x <= 56; x += 6) {
		let hit = false;
		for (let y = 20; y <= 28; y++) if ((m[y * W + x] ?? 0) > 0) hit = true;
		expect(hit).toBe(true);
	}
});

test('SPEC-021 edge softness widens the painted area at the same size', () => {
	const hard = empty();
	paintStroke(hard, W, H, [{ x: 32, y: 24 }], 8, 0, 1);
	const soft = empty();
	paintStroke(soft, W, H, [{ x: 32, y: 24 }], 8, 1, 1);
	expect(coverage(soft)).toBeGreaterThan(coverage(hard));
});

test('SPEC-021 edge softness widens the erased area at the same size', () => {
	const hard = full();
	paintStroke(hard, W, H, [{ x: 32, y: 24 }], 8, 0, 0);
	const soft = full();
	paintStroke(soft, W, H, [{ x: 32, y: 24 }], 8, 1, 0);
	expect(coverage(soft)).toBeLessThan(coverage(hard));
});

test('SPEC-021 larger radius paints more than smaller radius', () => {
	const small = empty();
	paintStroke(small, W, H, [{ x: 32, y: 24 }], 4, 0, 1);
	const big = empty();
	paintStroke(big, W, H, [{ x: 32, y: 24 }], 12, 0, 1);
	expect(coverage(big)).toBeGreaterThan(coverage(small) * 2);
});

test('SPEC-021 empty stroke is a no-op', () => {
	const m = empty();
	paintStroke(m, W, H, [], 8, 0, 1);
	expect(coverage(m)).toBe(0);
});

test('SPEC-021 strokes clip at the outline borders', () => {
	const m = empty();
	paintStroke(m, W, H, [{ x: 0, y: 0 }], 10, 0, 1);
	expect(coverage(m)).toBeGreaterThan(0);
	expect(coverage(m)).toBeLessThan(Math.PI * 10 * 10);
});

describe('SPEC-021 brush guards', () => {
	test('radius clamps to the documented bounds', () => {
		expect(BRUSH_RADIUS_MIN).toBe(2);
		expect(BRUSH_RADIUS_MAX).toBe(120);
	});
	test('dimension mismatch throws', () => {
		expect(() => paintStroke(new Uint8Array(10), W, H, [{ x: 1, y: 1 }], 4, 0, 1)).toThrow();
	});
});
