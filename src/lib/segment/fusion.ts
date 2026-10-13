/**
 * Fusion of the colour seed and the weights outline (WP-06).
 *
 * imaging-pipeline.md section 5 defines the fusion tiers for the refinement
 * stage; the WP-00 loop replaced the SAM refiner with the measured
 * EasyPortrait weights (decision recorded in the ledger), so the same tier
 * structure now fuses the weights outline with the colour seed:
 *
 *   hard   = weights outline AND (M_open dilated by RING_DILATE)
 *   A      = IoU(hard, seed)                       (agreement)
 *   A >= 0.8       -> accept the weights outline, source 'refined',
 *                      confidence 0.6 + 0.4 x A, no review
 *   0.6 <= A < 0.8 -> union of weights and seed restricted to t > 0.35,
 *                      source 'combined', confidence 0.6, review prompt
 *   A < 0.6        -> keep the seed, source 'seed', confidence 0.4,
 *                      review prompt with both options previewable
 *
 * SPEC-011: the outline is the fused binary result (softened later by the
 * matte stage). SPEC-014: every path yields a 0..1 confidence and a review
 * flag; low confidence always prompts review.
 *
 * No-seed fallback: when WP-05 produced no seed, the weights outline is used
 * alone (source 'weights-only'); confidence is the outline compactness and
 * review is always requested, since nothing corroborates the outline.
 */

import { andMasks, compactness, dilateSquare, iouBinary, orMasks } from './morph.js';
import type { SegmentSource } from './types.js';

/** RING_DILATE = 0.015 x width (imaging-pipeline.md section 3). */
export const RING_DILATE_FRACTION = 0.015;

/** Toothness floor for the union band (section 5 step 4). */
export const UNION_TOOTHNESS_FLOOR = 0.35;

export interface FusionInput {
	/** Weights teeth outline at analysis resolution (binary 0/1). */
	modelMask: Uint8Array;
	/** Colour seed binary, or null when WP-05 produced none. */
	seedMask: Uint8Array | null;
	/** Toothness map t in [0,1], or null together with seedMask. */
	toothness: Float32Array | null;
	/** Mouth-opening mask (M_open) at analysis resolution. */
	openMask: Uint8Array;
	width: number;
	height: number;
}

export interface FusionOutput {
	/** Fused hard outline, binary 0/1 at analysis resolution. */
	hard: Uint8Array;
	source: SegmentSource;
	/** SPEC-014 confidence in [0, 1]. */
	confidence: number;
	/** SPEC-014: prompt the user to review the outline. */
	reviewRequired: boolean;
	/** IoU(weights, seed), or null when there is no seed. */
	agreement: number | null;
}

function checkDims(input: FusionInput): void {
	const n = input.width * input.height;
	if (input.modelMask.length !== n || input.openMask.length !== n) {
		throw new Error('fuse: mask dimensions do not match analysis resolution');
	}
	if (input.seedMask && input.seedMask.length !== n) {
		throw new Error('fuse: seed dimensions do not match analysis resolution');
	}
	if (input.toothness && input.toothness.length !== n) {
		throw new Error('fuse: toothness dimensions do not match analysis resolution');
	}
}

export function fuseOutlines(input: FusionInput): FusionOutput {
	checkDims(input);
	const { width, height } = input;
	const openDilated = dilateSquare(input.openMask, width, height, RING_DILATE_FRACTION * width);
	const hard = andMasks(input.modelMask, openDilated);

	if (!input.seedMask) {
		// No seed to corroborate: use the weights outline alone, and always
		// ask for review (SPEC-014).
		return {
			hard,
			source: 'weights-only',
			confidence: compactness(hard, width, height),
			reviewRequired: true,
			agreement: null
		};
	}

	const agreement = iouBinary(hard, input.seedMask);

	if (agreement >= 0.8) {
		return {
			hard,
			source: 'refined',
			confidence: 0.6 + 0.4 * agreement,
			reviewRequired: false,
			agreement
		};
	}

	if (agreement >= 0.6) {
		// Union of weights and seed, seed restricted to t > 0.35. Without a
		// toothness map the restriction cannot apply; use the seed as-is.
		let seedRestricted = input.seedMask;
		if (input.toothness) {
			seedRestricted = new Uint8Array(input.seedMask.length);
			for (let i = 0; i < seedRestricted.length; i++) {
				seedRestricted[i] =
					(input.seedMask[i] ?? 0) > 0 && (input.toothness[i] ?? 0) > UNION_TOOTHNESS_FLOOR ? 1 : 0;
			}
		}
		return {
			hard: orMasks(hard, seedRestricted),
			source: 'combined',
			confidence: 0.6,
			reviewRequired: true,
			agreement
		};
	}

	// Low agreement: keep the seed, but still constrained to the mouth band
	// (section 4 already restricts the seed to M_open; the AND below only
	// guards a degenerate seed and never changes a well-formed one).
	return {
		hard: andMasks(input.seedMask, openDilated),
		source: 'seed',
		confidence: 0.4,
		reviewRequired: true,
		agreement
	};
}
