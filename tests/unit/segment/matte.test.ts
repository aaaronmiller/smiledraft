/**
 * SPEC-011: soft matte — anti-aliased edges, clamped to the mouth, lip falloff.
 * Synthetic inputs only; no photos, no network.
 */
import { describe, expect, test } from 'vitest';
import { boxBlur, guidedFilter, softMatte } from '../../../src/lib/segment/matte.js';

const W = 40;
const H = 40;

function rect(x0: number, y0: number, x1: number, y1: number): Uint8Array {
	const m = new Uint8Array(W * H);
	for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) m[y * W + x] = 1;
	return m;
}

describe('SPEC-011 soft matte', () => {
	test('SPEC-011 the edge is anti-aliased, not a hard step', () => {
		const hard = rect(10, 10, 29, 29);
		const luminance = new Float32Array(W * H).fill(0.5);
		const open = new Uint8Array(W * H).fill(1);
		const lip = new Uint8Array(W * H);
		const alpha = softMatte(hard, luminance, open, lip, W, H);
		// Interior is solid, exterior is zero, and the boundary band has
		// in-between values (no stair-stepping at 100% zoom).
		expect(alpha[20 * W + 20]).toBe(255);
		expect(alpha[0]).toBe(0);
		let mid = 0;
		for (let i = 0; i < alpha.length; i++) {
			const v = alpha[i]!;
			if (v > 0 && v < 255) mid++;
		}
		expect(mid).toBeGreaterThan(0);
	});

	test('SPEC-011 alpha is forced to zero outside the mouth opening', () => {
		const hard = rect(0, 0, 39, 39); // covers the whole frame
		const luminance = new Float32Array(W * H).fill(0.5);
		const open = rect(10, 10, 29, 29);
		const lip = new Uint8Array(W * H);
		const alpha = softMatte(hard, luminance, open, lip, W, H);
		// Two texels outside the mouth: must be 0 (1-texel dilation + margin).
		expect(alpha[7 * W + 7]).toBe(0);
		expect(alpha[32 * W + 32]).toBe(0);
		// Well inside: non-zero.
		expect(alpha[20 * W + 20]).toBeGreaterThan(0);
	});

	test('SPEC-011 the lip ring fades the alpha', () => {
		const hard = rect(10, 10, 29, 29);
		const luminance = new Float32Array(W * H).fill(0.5);
		const open = new Uint8Array(W * H).fill(1);
		const lip = rect(10, 10, 29, 12); // lip band across the top of the teeth
		const alpha = softMatte(hard, luminance, open, lip, W, H);
		// Inside the lip band the alpha is reduced vs the same row without lips.
		const withLip = alpha[11 * W + 20]!;
		const plain = softMatte(hard, luminance, open, new Uint8Array(W * H), W, H)[11 * W + 20]!;
		expect(withLip).toBeLessThan(plain);
	});

	test('SPEC-011 the guided filter snaps a blurry edge to a luminance edge', () => {
		// A soft (blurry) outline edge ramping from 1 to 0 across x in
		// [24, 34]: the filtered edge's steepest point should track the
		// luminance step. Two runs with the step at x=26 vs x=32; the
		// crossing must move with the guide.
		function crossingAt(guideStepX: number): number {
			const p = new Float32Array(W * H);
			const guide = new Float32Array(W * H);
			for (let y = 0; y < H; y++) {
				for (let x = 0; x < W; x++) {
					const i = y * W + x;
					p[i] = Math.min(1, Math.max(0, (34 - x) / 10));
					guide[i] = x < guideStepX ? 0.9 : 0.1;
				}
			}
			const q = guidedFilter(guide, p, W, H, 4, 1e-3);
			const row = 20 * W;
			let bestX = 24;
			let bestSlope = 0;
			for (let x = 25; x < 34; x++) {
				const slope = (q[row + x - 1] ?? 0) - (q[row + x + 1] ?? 0);
				if (slope > bestSlope) {
					bestSlope = slope;
					bestX = x;
				}
			}
			return bestX;
		}
		const early = crossingAt(26);
		const late = crossingAt(32);
		expect(early).toBeLessThan(late);
		expect(early).toBeLessThanOrEqual(29);
		expect(late).toBeGreaterThanOrEqual(29);
	});

	test('SPEC-011 box blur is a true average', () => {
		const src = new Float32Array(W * H).fill(1);
		const out = boxBlur(src, W, H, 3);
		for (let i = 0; i < out.length; i++) expect(out[i]).toBeCloseTo(1, 6);
	});

	test('SPEC-011 guided filter preserves a constant input', () => {
		const guide = new Float32Array(W * H).fill(0.5);
		const p = new Float32Array(W * H).fill(0.7);
		const q = guidedFilter(guide, p, W, H, 2, 1e-3);
		for (let i = 0; i < q.length; i++) expect(q[i]).toBeCloseTo(0.7, 4);
	});
});
