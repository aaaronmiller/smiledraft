/**
 * Outline re-derivation unit tests (WP-08).
 *
 * SPEC-020/021: every committed edit re-runs the soft matte and rebuilds
 * the SegmentResult the renderer consumes. Synthetic inputs only.
 */

import { describe, expect, test } from 'vitest';
import {
	hardFromAlpha,
	hardOutlineBox,
	matteContextFromRgb,
	recomputeAlpha,
	segmentFromEdit
} from '../rederive';
import type { SegmentResult } from '$lib/segment/types';

const W = 32;
const H = 24;

function fakeSegment(): SegmentResult {
	const alpha = new Uint8Array(W * H);
	for (let y = 8; y < 16; y++) for (let x = 8; x < 24; x++) alpha[y * W + x] = 255;
	return {
		alpha,
		width: W,
		height: H,
		teethBox: { x: 8, y: 8, width: 16, height: 8 },
		source: 'refined',
		confidence: 0.8,
		reviewRequired: true,
		agreement: 0.9,
		modelRevision: 'test-rev',
		provider: 'test',
		timings: {
			readMs: 0,
			preprocessMs: 0,
			runMs: 0,
			fuseMs: 0,
			matteMs: 0,
			totalMs: 0
		}
	};
}

function fakeRgb(): Uint8ClampedArray {
	const data = new Uint8ClampedArray(W * H * 4);
	for (let i = 0; i < W * H; i++) {
		data[i * 4] = 200;
		data[i * 4 + 1] = 190;
		data[i * 4 + 2] = 170;
		data[i * 4 + 3] = 255;
	}
	return data;
}

function fakeCtx() {
	const open = new Uint8Array(W * H).fill(1);
	const lip = new Uint8Array(W * H);
	return matteContextFromRgb(fakeRgb(), W, H, open, lip);
}

test('SPEC-020 hardFromAlpha thresholds the 8-bit alpha at 128', () => {
	expect([...hardFromAlpha(new Uint8Array([0, 127, 128, 129, 255]))]).toEqual([0, 0, 0, 1, 1]);
});

test('SPEC-020 hardOutlineBox finds the tight box and null for empty', () => {
	const hard = new Uint8Array(W * H);
	hard[10 * W + 5] = 1;
	hard[12 * W + 9] = 1;
	expect(hardOutlineBox(hard, W, H)).toEqual({ x: 5, y: 10, width: 5, height: 3 });
	expect(hardOutlineBox(new Uint8Array(W * H), W, H)).toBeNull();
});

test('SPEC-020 recomputeAlpha returns 8-bit alpha at the working resolution', () => {
	const seg = fakeSegment();
	const hard = hardFromAlpha(seg.alpha);
	const alpha = recomputeAlpha(hard, fakeCtx());
	expect(alpha.length).toBe(W * H);
	let inside = 0;
	for (let y = 9; y < 15; y++) for (let x = 9; x < 23; x++) inside += alpha[y * W + x] ?? 0;
	// Interior stays strongly covered after the guided matte.
	expect(inside / (6 * 14)).toBeGreaterThan(200);
});

test('SPEC-022 segmentFromEdit marks the result edited and clears the review flag', () => {
	const seg = fakeSegment();
	const hard = hardFromAlpha(seg.alpha);
	hard[2 * W + 2] = 1; // a user edit
	const edited = segmentFromEdit(seg, hard, fakeCtx(), 'edited');
	expect(edited.source).toBe('edited');
	expect(edited.reviewRequired).toBe(false);
	expect(edited.confidence).toBe(seg.confidence);
	expect(edited.modelRevision).toBe(seg.modelRevision);
	expect(edited.teethBox).toEqual({ x: 2, y: 2, width: 22, height: 14 });
});

test('SPEC-017 segmentFromEdit supports the manual source', () => {
	const seg = fakeSegment();
	const hard = hardFromAlpha(seg.alpha);
	const manual = segmentFromEdit(seg, hard, fakeCtx(), 'manual');
	expect(manual.source).toBe('manual');
});

describe('SPEC-020 rederive guards', () => {
	test('dimension mismatch throws', () => {
		const seg = fakeSegment();
		expect(() => segmentFromEdit(seg, new Uint8Array(10), fakeCtx(), 'edited')).toThrow();
	});
});
