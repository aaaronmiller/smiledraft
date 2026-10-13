/**
 * SPEC-014: outline confidence and the review decision.
 */
// @vitest-environment happy-dom
import { expect, test } from 'vitest';
import { CONFIDENCE } from '$lib/config/imaging';
import { reviewDecision, seedConfidence } from '$lib/vision/confidence';

function blockMask(w: number, h: number): { seed: Uint8Array; t: Float32Array } {
	const seed = new Uint8Array(w * h).fill(1);
	const t = new Float32Array(w * h).fill(0.95);
	return { seed, t };
}

test('SPEC-014 a solid confident seed does not ask for review', () => {
	const { seed, t } = blockMask(40, 40);
	const report = seedConfidence(seed, t, 40, 40);
	// The hull of pixel centres is slightly smaller than the pixel area,
	// so compactness can sit just above 1; confidence itself is clamped.
	expect(report.compactness).toBeGreaterThan(0.95);
	expect(report.tHighFraction).toBe(1);
	expect(report.confidence).toBeLessThanOrEqual(1);
	expect(report.confidence).toBeGreaterThan(0.9);
	expect(report.needsReview).toBe(false);
});

test('SPEC-014 a sparse low-toothness seed asks for review', () => {
	const w = 40;
	const h = 40;
	const seed = new Uint8Array(w * h);
	const t = new Float32Array(w * h);
	// Scattered fragments: low compactness, low t.
	for (let i = 0; i < w * h; i += 7) {
		seed[i] = 1;
		t[i] = 0.55;
	}
	const report = seedConfidence(seed, t, w, h);
	expect(report.confidence).toBeLessThan(CONFIDENCE.REVIEW_THRESHOLD);
	expect(report.needsReview).toBe(true);
});

test('SPEC-014 reviewDecision names the reason', () => {
	const badOutline = { confidence: 0.3, compactness: 0.3, tHighFraction: 0.3, needsReview: true };
	const goodOutline = { confidence: 0.9, compactness: 0.9, tHighFraction: 0.9, needsReview: false };
	expect(reviewDecision(badOutline, 0.9)).toEqual({ needsReview: true, reason: 'outline' });
	expect(reviewDecision(goodOutline, 0.3)).toEqual({ needsReview: true, reason: 'divisions' });
	expect(reviewDecision(goodOutline, 0.9)).toEqual({ needsReview: false, reason: null });
});

test('SPEC-014 an empty seed has zero confidence', () => {
	const report = seedConfidence(new Uint8Array(100), new Float32Array(100), 10, 10);
	expect(report.confidence).toBe(0);
	expect(report.needsReview).toBe(true);
});
