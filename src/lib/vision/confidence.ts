/**
 * Outline confidence (WP-05): imaging-pipeline.md section 5.5 + SPEC-014.
 *
 * Seed-only confidence = 0.5 * compactness + 0.5 * fraction of seed with
 * t > 0.8, where compactness is seed area over convex-hull area. When the
 * outline confidence is under CONFIDENCE.REVIEW_THRESHOLD (or the mean
 * division confidence is under CONFIDENCE.DIVISION_MIN) the result asks
 * for a human review instead of proceeding silently.
 */

import { CONFIDENCE } from '$lib/config/imaging';
import { convexHullArea } from '$lib/vision/morph';

export interface ConfidenceReport {
	/** 0..1 seed-only outline confidence (pipeline section 5.5). */
	confidence: number;
	compactness: number;
	tHighFraction: number;
	/** True when the user should review the outline (SPEC-014). */
	needsReview: boolean;
}

export function seedConfidence(
	seed: Uint8Array,
	t: Float32Array,
	w: number,
	h: number
): ConfidenceReport {
	const n = w * h;
	const pts: Array<[number, number]> = [];
	let seedArea = 0;
	let tHigh = 0;
	for (let i = 0; i < n; i++) {
		if (!seed[i]) continue;
		seedArea++;
		pts.push([i % w, (i / w) | 0]);
		if ((t[i] as number) > 0.8) tHigh++;
	}
	const hullArea = convexHullArea(pts);
	const compactness = hullArea > 0 ? seedArea / hullArea : 0;
	const tHighFraction = seedArea > 0 ? tHigh / seedArea : 0;
	// The spec formula can exceed 1 slightly (the hull of pixel centres is
	// smaller than the pixel area); clamp the reported confidence to [0, 1].
	const confidence = Math.min(1, Math.max(0, 0.5 * compactness + 0.5 * tHighFraction));
	return {
		confidence,
		compactness,
		tHighFraction,
		needsReview: confidence < CONFIDENCE.REVIEW_THRESHOLD
	};
}

/**
 * Combine the outline and division confidences into the final review
 * decision (SPEC-014). Division confidence under CONFIDENCE.DIVISION_MIN
 * also forces a review, with the spacing control disabled downstream.
 */
export function reviewDecision(
	outline: ConfidenceReport,
	divisionConfidence: number
): { needsReview: boolean; reason: 'outline' | 'divisions' | null } {
	if (outline.needsReview) return { needsReview: true, reason: 'outline' };
	if (divisionConfidence < CONFIDENCE.DIVISION_MIN)
		return { needsReview: true, reason: 'divisions' };
	return { needsReview: false, reason: null };
}
