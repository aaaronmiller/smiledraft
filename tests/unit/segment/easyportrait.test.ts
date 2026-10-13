/**
 * SPEC-011: pinned weights card and preprocessing.
 * Uses synthetic inputs only; no photos, no network.
 */
import { describe, expect, test } from 'vitest';
import {
	MODEL_CARD,
	MODEL_REVISION,
	nearestUpscale,
	rgbToModelInput,
	teethFromLogits
} from '../../../src/lib/segment/easyportrait.js';

describe('SPEC-011 pinned weights revision', () => {
	test('SPEC-011 the card pins the measured file and SHA-256', () => {
		expect(MODEL_CARD.fileName).toBe('easyportrait-fpn-fp-512.onnx');
		expect(MODEL_CARD.sha256).toBe(
			'cc5e9ce11c8e51b00b2975ba24c560b82d298d428b8c4ee4d15e9d005d567d15'
		);
		expect(MODEL_REVISION).toBe('easyportrait-fpn-fp-512@cc5e9ce1');
	});

	test('SPEC-011 teeth are class index 7 of 8', () => {
		expect(MODEL_CARD.teethClass).toBe(7);
		expect(MODEL_CARD.classCount).toBe(8);
		expect(MODEL_CARD.inputSize).toBe(512);
	});
});

describe('SPEC-011 preprocessing', () => {
	test('SPEC-011 normalises with the published per-channel means', () => {
		// 1x1 source: every destination texel samples the single source texel.
		const rgb = new Uint8ClampedArray([143, 133, 127]);
		const out = rgbToModelInput(rgb, 1, 1);
		expect(out.length).toBe(3 * 512 * 512);
		const [m0, m1, m2] = MODEL_CARD.mean;
		const [s0, s1, s2] = MODEL_CARD.std;
		expect(out[0]).toBeCloseTo((143 - m0!) / s0!, 6);
		expect(out[512 * 512]).toBeCloseTo((133 - m1!) / s1!, 6);
		expect(out[2 * 512 * 512]).toBeCloseTo((127 - m2!) / s2!, 6);
	});

	test('SPEC-011 layout is NCHW', () => {
		// 2x1 source, red left texel / blue right texel: channel planes must
		// not interleave. Indexing is plane + dy * 512 + dx.
		const rgb = new Uint8ClampedArray([255, 0, 0, 0, 0, 255]);
		const out = rgbToModelInput(rgb, 2, 1);
		const plane = 512 * 512;
		const [m0, m2] = [MODEL_CARD.mean[0], MODEL_CARD.mean[2]];
		const [s0, s2] = [MODEL_CARD.std[0], MODEL_CARD.std[2]];
		expect(out[100 * 512 + 100]).toBeCloseTo((255 - m0!) / s0!, 4); // red plane, left half
		expect(out[2 * plane + 100 * 512 + 100]).toBeCloseTo((0 - m2!) / s2!, 4); // blue plane, left half
		expect(out[100 * 512 + 400]).toBeCloseTo((0 - m0!) / s0!, 4); // red plane, right half
		expect(out[2 * plane + 100 * 512 + 400]).toBeCloseTo((255 - m2!) / s2!, 4); // blue, right half
	});
});

describe('SPEC-011 teeth extraction', () => {
	function logitsWithTeethAt(cells: number[]): Float32Array {
		const size = MODEL_CARD.inputSize;
		const out = new Float32Array(MODEL_CARD.classCount * size * size).fill(-10);
		for (const i of cells) {
			out[MODEL_CARD.teethClass * size * size + i] = 10; // teeth wins
			out[1 * size * size + i] = -10; // skin loses
		}
		// Everywhere else skin (class 1) wins.
		for (let i = 0; i < size * size; i++) {
			if (!cells.includes(i)) out[1 * size * size + i] = 10;
		}
		return out;
	}

	test('SPEC-011 teeth come from class index 7', () => {
		const mask = teethFromLogits(logitsWithTeethAt([0, 511, 512 * 512 - 1]));
		expect(mask[0]).toBe(1);
		expect(mask[511]).toBe(1);
		expect(mask[512 * 512 - 1]).toBe(1);
		expect(mask[512]).toBe(0);
	});

	test('SPEC-011 rejects wrongly shaped logits', () => {
		expect(() => teethFromLogits(new Float32Array(100))).toThrow();
	});
});

describe('SPEC-011 upsampling', () => {
	test('SPEC-011 nearest upscale keeps hard 0/1 blocks', () => {
		const up = nearestUpscale(new Uint8Array([1, 0, 0, 1]), 2, 2, 4, 4);
		expect(up.length).toBe(16);
		// Top-left 2x2 block is 1.
		expect([up[0], up[1], up[4], up[5]]).toEqual([1, 1, 1, 1]);
		// Top-right 2x2 block is 0.
		expect([up[2], up[3], up[6], up[7]]).toEqual([0, 0, 0, 0]);
		// Bottom-right 2x2 block is 1.
		expect([up[10], up[11], up[14], up[15]]).toEqual([1, 1, 1, 1]);
	});

	test('SPEC-011 upscale rejects dimension mismatches', () => {
		expect(() => nearestUpscale(new Uint8Array(4), 3, 3, 6, 6)).toThrow();
	});
});
