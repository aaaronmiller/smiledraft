/**
 * SPEC-011 (fusion tiers) and SPEC-014 (confidence + review prompt).
 * Synthetic binary masks only; no photos, no network.
 */
import { describe, expect, test } from 'vitest';
import { fuseOutlines } from '../../../src/lib/segment/fusion.js';

const W = 20;
const H = 20;

function blank(): Uint8Array {
	return new Uint8Array(W * H);
}

function rect(x0: number, y0: number, x1: number, y1: number): Uint8Array {
	const m = blank();
	for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) m[y * W + x] = 1;
	return m;
}

function openAll(): Uint8Array {
	return new Uint8Array(W * H).fill(1);
}

describe('SPEC-011 fusion tiers', () => {
	test('SPEC-011 high agreement accepts the weights outline', () => {
		const model = rect(5, 5, 14, 14);
		const seed = rect(5, 5, 14, 14); // identical -> agreement 1.0
		const out = fuseOutlines({
			modelMask: model,
			seedMask: seed,
			toothness: null,
			openMask: openAll(),
			width: W,
			height: H
		});
		expect(out.source).toBe('refined');
		expect(out.agreement).toBeCloseTo(1, 6);
		expect(out.hard).toEqual(model);
	});

	test('SPEC-011 middle band combines weights and seed', () => {
		// Agreement ~0.7: model rect vs seed rect shifted a bit.
		const model = rect(5, 5, 14, 10);
		const seed = rect(5, 5, 14, 12);
		const t = new Float32Array(W * H).fill(0.9);
		const out = fuseOutlines({
			modelMask: model,
			seedMask: seed,
			toothness: t,
			openMask: openAll(),
			width: W,
			height: H
		});
		expect(out.agreement).toBeGreaterThanOrEqual(0.6);
		expect(out.agreement).toBeLessThan(0.8);
		expect(out.source).toBe('combined');
		// Union: covers both rects (rows 5..12).
		expect(out.hard[12 * W + 10]).toBe(1);
	});

	test('SPEC-011 low agreement keeps the seed', () => {
		const model = rect(0, 0, 4, 4);
		const seed = rect(15, 15, 19, 19); // disjoint -> agreement 0
		const out = fuseOutlines({
			modelMask: model,
			seedMask: seed,
			toothness: null,
			openMask: openAll(),
			width: W,
			height: H
		});
		expect(out.agreement).toBe(0);
		expect(out.source).toBe('seed');
		expect(out.hard).toEqual(seed);
	});

	test('SPEC-011 the outline never leaves the mouth opening', () => {
		const model = rect(0, 0, 19, 19); // whole frame
		const seed = rect(0, 0, 19, 19);
		const open = rect(5, 5, 14, 14); // small mouth
		const out = fuseOutlines({
			modelMask: model,
			seedMask: seed,
			toothness: null,
			openMask: open,
			width: W,
			height: H
		});
		// hard = model AND dilated(open); corners must be 0.
		expect(out.hard[0]).toBe(0);
		expect(out.hard[19 * W + 19]).toBe(0);
		expect(out.hard[10 * W + 10]).toBe(1);
	});
});

describe('SPEC-014 confidence and review', () => {
	test('SPEC-014 high agreement gives high confidence and no review', () => {
		const m = rect(5, 5, 14, 14);
		const out = fuseOutlines({
			modelMask: m,
			seedMask: m.slice(),
			toothness: null,
			openMask: openAll(),
			width: W,
			height: H
		});
		expect(out.confidence).toBeCloseTo(1.0, 6); // 0.6 + 0.4 * 1
		expect(out.reviewRequired).toBe(false);
	});

	test('SPEC-014 middle band gives 0.6 confidence and asks for review', () => {
		const model = rect(5, 5, 14, 10);
		const seed = rect(5, 5, 14, 12);
		const out = fuseOutlines({
			modelMask: model,
			seedMask: seed,
			toothness: new Float32Array(W * H).fill(0.9),
			openMask: openAll(),
			width: W,
			height: H
		});
		expect(out.source).toBe('combined');
		expect(out.confidence).toBe(0.6);
		expect(out.reviewRequired).toBe(true);
	});

	test('SPEC-014 low agreement gives 0.4 confidence and asks for review', () => {
		const out = fuseOutlines({
			modelMask: rect(0, 0, 4, 4),
			seedMask: rect(15, 15, 19, 19),
			toothness: null,
			openMask: openAll(),
			width: W,
			height: H
		});
		expect(out.confidence).toBe(0.4);
		expect(out.reviewRequired).toBe(true);
	});

	test('SPEC-014 no seed falls back to weights-only and always asks for review', () => {
		const out = fuseOutlines({
			modelMask: rect(5, 5, 14, 14),
			seedMask: null,
			toothness: null,
			openMask: openAll(),
			width: W,
			height: H
		});
		expect(out.source).toBe('weights-only');
		expect(out.agreement).toBeNull();
		expect(out.reviewRequired).toBe(true);
		expect(out.confidence).toBeGreaterThan(0);
		expect(out.confidence).toBeLessThanOrEqual(1);
	});

	test('SPEC-014 union band respects the toothness floor', () => {
		const model = rect(5, 5, 14, 10);
		const seed = rect(5, 5, 14, 12);
		// Toothness below the 0.35 floor on rows 11-12: those seed rows drop out.
		const t = new Float32Array(W * H).fill(0.9);
		for (let y = 11; y <= 12; y++) for (let x = 5; x <= 14; x++) t[y * W + x] = 0.1;
		const out = fuseOutlines({
			modelMask: model,
			seedMask: seed,
			toothness: t,
			openMask: openAll(),
			width: W,
			height: H
		});
		expect(out.source).toBe('combined');
		expect(out.hard[12 * W + 10]).toBe(0); // seed row 12 excluded by the floor
		expect(out.hard[10 * W + 10]).toBe(1); // weights row kept
	});
});
