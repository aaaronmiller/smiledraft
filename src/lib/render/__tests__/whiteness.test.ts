/**
 * Unit tests for the whiteness colour preparation (WP-07).
 * Every test names its SPEC clause (imaging-pipeline.md 10.2/10.3).
 */
import { describe, expect, test } from 'vitest';
import {
	computeBaseLayer,
	estimateNoiseSigma,
	softKnee,
	whitenessStats,
	whitenessUniforms,
	whitenPixelReference,
	B_TARGET_W,
	HIGHLIGHT_KNEE,
	L_MAX_W,
	L_MIN_W
} from '$lib/render/whiteness';
import { srgbToLab } from '$lib/shade/color';

describe('SPEC-031 whiteness targets (10.3)', () => {
	test('SPEC-031 full whitening targets the bleach ceiling and smooths detail', () => {
		const u = whitenessUniforms(1, 70, 12, 2);
		expect(u.dL).toBeCloseTo(L_MAX_W - 70, 9);
		expect(u.db).toBeCloseTo(B_TARGET_W - 12, 9);
		expect(u.da).toBeCloseTo(0.6 * (0 - 2), 9);
		expect(u.detailGain).toBeCloseTo(0.85, 9);
	});

	test('SPEC-031 full darkening targets the dark floor and keeps detail', () => {
		const u = whitenessUniforms(-1, 70, 12, 2);
		expect(u.dL).toBeCloseTo(L_MIN_W - 70, 9);
		expect(u.db).toBeCloseTo(8, 9); // toward b_mean + 8
		expect(u.da).toBe(0);
		expect(u.detailGain).toBe(1);
	});

	test('SPEC-031 neutral whiteness is the identity', () => {
		const u = whitenessUniforms(0, 70, 12, 2);
		expect(u.dL).toBeCloseTo(0, 12);
		expect(u.db).toBeCloseTo(0, 12);
		expect(u.da).toBeCloseTo(0, 12);
		expect(u.detailGain).toBe(1);
	});

	test('SPEC-031 highlight soft knee never clips below the knee', () => {
		expect(softKnee(90)).toBe(90);
		expect(softKnee(HIGHLIGHT_KNEE)).toBe(HIGHLIGHT_KNEE);
		// Above the knee: compressed, monotone, bounded.
		const a = softKnee(100);
		const b = softKnee(120);
		expect(a).toBeGreaterThan(HIGHLIGHT_KNEE);
		expect(a).toBeLessThan(100);
		expect(b).toBeGreaterThan(a);
		expect(b).toBeLessThan(110);
	});
});

describe('SPEC-031 base/detail decomposition (10.2)', () => {
	test('SPEC-031 base layer of a flat tooth region equals the region Lab', () => {
		const w = 32;
		const h = 32;
		const img = new Uint8ClampedArray(w * h * 4);
		for (let i = 0; i < w * h; i++) {
			img[i * 4] = 235;
			img[i * 4 + 1] = 225;
			img[i * 4 + 2] = 205;
			img[i * 4 + 3] = 255;
		}
		const alpha = new Float32Array(w * h).fill(1);
		const base = computeBaseLayer(img, alpha, w, h);
		const lab = srgbToLab({ r: 235 / 255, g: 225 / 255, b: 205 / 255 });
		const cx = 16 * w + 16;
		expect(base[cx * 3]).toBeCloseTo(lab.L, 1);
		expect(base[cx * 3 + 1]).toBeCloseTo(lab.a, 1);
		expect(base[cx * 3 + 2]).toBeCloseTo(lab.b, 1);
	});

	test('SPEC-031 edge-aware blur does not leak background into the base', () => {
		const w = 32;
		const h = 32;
		const img = new Uint8ClampedArray(w * h * 4);
		// Teeth (bright) on the left half, dark background on the right.
		for (let y = 0; y < h; y++) {
			for (let x = 0; x < w; x++) {
				const i = y * w + x;
				const bright = x < w / 2;
				img[i * 4] = bright ? 240 : 20;
				img[i * 4 + 1] = bright ? 230 : 20;
				img[i * 4 + 2] = bright ? 210 : 30;
				img[i * 4 + 3] = 255;
			}
		}
		const alpha = new Float32Array(w * h);
		for (let y = 0; y < h; y++) for (let x = 0; x < w / 2; x++) alpha[y * w + x] = 1;
		const base = computeBaseLayer(img, alpha, w, h);
		// Just inside the teeth edge, the base must stay tooth-bright, not
		// dragged down by the dark background (normalised convolution).
		const i = 16 * w + (w / 2 - 2);
		expect(base[i * 3]).toBeGreaterThan(80);
	});

	test('SPEC-031 whiteness statistics cover the teeth region', () => {
		const w = 16;
		const h = 16;
		const base = new Float32Array(w * h * 3);
		const alpha = new Float32Array(w * h);
		for (let i = 0; i < w * h; i++) {
			base[i * 3] = 70;
			base[i * 3 + 1] = 1;
			base[i * 3 + 2] = 8;
			alpha[i] = i % 2; // half the pixels are teeth
		}
		const stats = whitenessStats(base, alpha, w, h);
		expect(stats.lMean).toBeCloseTo(70, 9);
		expect(stats.lMax).toBeCloseTo(70, 9);
	});
});

describe('SPEC-031 whitened pixel reference', () => {
	test('SPEC-031 neutral whiteness leaves the pixel unchanged', () => {
		const u = whitenessUniforms(0, 72, 9, 1);
		const px = { r: 232, g: 224, b: 208 };
		const base = { L: 72, a: 1, b: 9 };
		const out = whitenPixelReference(px, base, u, 80);
		expect(Math.abs(out.r - px.r)).toBeLessThanOrEqual(1);
		expect(Math.abs(out.g - px.g)).toBeLessThanOrEqual(1);
		expect(Math.abs(out.b - px.b)).toBeLessThanOrEqual(1);
	});

	test('SPEC-031 whitening raises lightness while preserving detail direction', () => {
		const px = { r: 210, g: 200, b: 185 };
		const labBefore = srgbToLab({ r: px.r / 255, g: px.g / 255, b: px.b / 255 });
		const base = { L: labBefore.L, a: labBefore.a, b: labBefore.b };
		const u = whitenessUniforms(1, labBefore.L, labBefore.b, labBefore.a);
		const out = whitenPixelReference(px, base, u, labBefore.L + 10);
		const labAfter = srgbToLab({ r: out.r / 255, g: out.g / 255, b: out.b / 255 });
		expect(labAfter.L).toBeGreaterThan(labBefore.L);
		expect(labAfter.b).toBeLessThan(labBefore.b); // less yellow
	});

	test('SPEC-031 noise estimate is sane on flat and noisy inputs', () => {
		const w = 64;
		const h = 64;
		const flat = new Uint8ClampedArray(w * h * 4).fill(128);
		const noisy = new Uint8ClampedArray(w * h * 4);
		let seed = 42;
		const rand = (): number => {
			seed = (seed * 1103515245 + 12345) & 0x7fffffff;
			return seed / 0x7fffffff;
		};
		for (let i = 0; i < w * h * 4; i++) noisy[i] = Math.round(128 + (rand() - 0.5) * 20);
		const sFlat = estimateNoiseSigma(flat, w, h);
		const sNoisy = estimateNoiseSigma(noisy, w, h);
		expect(sFlat).toBeLessThan(sNoisy);
		expect(sNoisy).toBeGreaterThan(0);
		expect(sNoisy).toBeLessThanOrEqual(6);
	});
});
