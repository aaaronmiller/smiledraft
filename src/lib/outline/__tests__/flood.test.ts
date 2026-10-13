/**
 * Flood fill unit tests (WP-08).
 *
 * SPEC-020: tap-to-add and tap-to-remove correction of the teeth outline.
 * SPEC-017: manual marking from a single tap on the teeth.
 *
 * Synthetic Lab fields only; no photos.
 */

import { describe, expect, test } from 'vitest';
import {
	adaptiveTolerance,
	FLOOD_MIN_TOLERANCE,
	floodGrow,
	labFieldFromRgb,
	outlineSubtract,
	outlineUnion,
	type LabField
} from '../flood';

const W = 60;
const H = 40;

function makeField(): { field: LabField; tooth: Uint8Array } {
	const field = new Float32Array(W * H * 3);
	const tooth = new Uint8Array(W * H);
	for (let y = 0; y < H; y++) {
		for (let x = 0; x < W; x++) {
			const i = y * W + x;
			const isTooth = x >= 15 && x < 45 && y >= 12 && y < 28;
			tooth[i] = isTooth ? 1 : 0;
			// Teeth: bright, near-neutral. Background: dark.
			const L = isTooth ? 78 : 28;
			field[i * 3] = L;
			field[i * 3 + 1] = isTooth ? 1 : 4;
			field[i * 3 + 2] = isTooth ? 9 : 2;
		}
	}
	return { field, tooth };
}

function coverage(region: Uint8Array): number {
	let n = 0;
	for (let i = 0; i < region.length; i++) if ((region[i] ?? 0) > 0) n++;
	return n;
}

function overlap(a: Uint8Array, b: Uint8Array): number {
	let n = 0;
	for (let i = 0; i < a.length; i++) if ((a[i] ?? 0) > 0 && (b[i] ?? 0) > 0) n++;
	return n;
}

test('SPEC-020 tap-to-add: flood fill recovers a missing chunk without leaking past the tooth edge', () => {
	const { field, tooth } = makeField();
	// Knock a chunk out of the tooth colour (simulating a missed area).
	for (let y = 16; y < 22; y++) {
		for (let x = 20; x < 28; x++) {
			const i = y * W + x;
			field[i * 3] = 28;
			field[i * 3 + 1] = 4;
			field[i * 3 + 2] = 2;
		}
	}
	const bound = new Uint8Array(W * H).fill(1); // mouth opening covers all
	const region = floodGrow(field, W, H, 24, 19, bound);
	// The chunk is 8x6 = 48 cells; the fill must recover it and may bleed
	// slightly into the neighbouring tooth colour, but must not cross the
	// dark background boundary.
	const chunk = new Uint8Array(W * H);
	for (let y = 16; y < 22; y++) for (let x = 20; x < 28; x++) chunk[y * W + x] = 1;
	expect(overlap(region, chunk) / 48).toBeGreaterThanOrEqual(0.9);
	const outside = coverage(region) - overlap(region, tooth);
	expect(outside / coverage(region)).toBeLessThan(0.15);
});

test('SPEC-020 tap-to-remove: flood fill bounded by the outline removes the tapped blob', () => {
	const { field, tooth } = makeField();
	// Spurious lip-coloured blob wrongly included in the outline, sitting
	// above the tooth (distinct colour so the tap isolates it).
	for (let y = 8; y < 12; y++) {
		for (let x = 24; x < 32; x++) {
			const i = y * W + x;
			field[i * 3] = 52;
			field[i * 3 + 1] = 28;
			field[i * 3 + 2] = 12;
		}
	}
	const blob = new Uint8Array(W * H);
	for (let y = 8; y < 12; y++) for (let x = 24; x < 32; x++) blob[y * W + x] = 1;
	const outline = outlineUnion(tooth, blob);
	const region = floodGrow(field, W, H, 28, 10, outline);
	expect(overlap(region, blob) / coverage(blob)).toBeGreaterThanOrEqual(0.8);
	const removed = outlineSubtract(outline, region);
	expect(overlap(removed, blob)).toBeLessThanOrEqual(2);
	// The real tooth area survives.
	expect(overlap(removed, tooth) / coverage(tooth)).toBeGreaterThanOrEqual(0.95);
});

test('SPEC-020 tap-to-add respects the mouth-opening bound', () => {
	const { field } = makeField();
	const bound = new Uint8Array(W * H); // nothing allowed
	const region = floodGrow(field, W, H, 30, 20, bound);
	expect(coverage(region)).toBe(0);
});

test('SPEC-017 manual marking: one tap covers the tooth area', () => {
	const { field, tooth } = makeField();
	const bound = new Uint8Array(W * H).fill(1);
	const region = floodGrow(field, W, H, 30, 20, bound);
	expect(overlap(region, tooth) / coverage(tooth)).toBeGreaterThanOrEqual(0.95);
});

test('SPEC-020 adaptive tolerance floors at the minimum on flat colour', () => {
	const { field } = makeField();
	expect(adaptiveTolerance(field, W, H, 30, 20)).toBe(FLOOD_MIN_TOLERANCE);
});

test('SPEC-020 outlineUnion and outlineSubtract are exact set ops', () => {
	const a = new Uint8Array([1, 1, 0, 0]);
	const b = new Uint8Array([1, 0, 1, 0]);
	expect([...outlineUnion(a, b)]).toEqual([1, 1, 1, 0]);
	expect([...outlineSubtract(a, b)]).toEqual([0, 1, 0, 0]);
});

test('SPEC-020 labFieldFromRgb converts sRGB bytes to Lab', () => {
	// Pure white sRGB -> L ~ 100.
	const data = new Uint8ClampedArray([255, 255, 255, 255]);
	const field = labFieldFromRgb(data, 1, 1);
	expect(field[0]).toBeGreaterThan(99);
	expect(field[0]).toBeLessThan(101);
});

describe('SPEC-020 floodGrow guards', () => {
	test('dimension mismatch throws', () => {
		const { field } = makeField();
		expect(() => floodGrow(field, W, H, 1, 1, new Uint8Array(10))).toThrow();
	});
});
