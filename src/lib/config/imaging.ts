/**
 * Imaging pipeline tunables (WP-05).
 *
 * imaging-pipeline.md section 0: parameter values are starting defaults to
 * be tuned against the evaluation set; each tunable lives here with the
 * name used in the pipeline document.
 *
 * Sections covered by WP-05: 2 (face analysis + quality gates), 3 (mouth
 * ROI), 4 (colour seed), 7 (arch split), 8 (tooth divisions).
 * SPEC-010, SPEC-012, SPEC-013, SPEC-014, SPEC-015, SPEC-016.
 */

/** Section 2: face analysis. */
export const FACE = {
	/** Faces to detect; the largest is used, the rest feed MULTIPLE_FACES. */
	NUM_FACES: 4,
	/** Minimum face-detection confidence (pipeline section 2). */
	MIN_FACE_DETECTION_CONFIDENCE: 0.5,
	/** Mouth ring area under this fraction of W^2 means the mouth is closed. */
	MOUTH_CLOSED_AREA_RATIO: 0.04,
	/** Head-turn warn/block thresholds, degrees (pipeline section 2). */
	HEAD_TURN_WARN_DEG: 15,
	HEAD_TURN_BLOCK_DEG: 25,
	/** Mouth width in original-image px: block under 80, warn under 120. */
	MOUTH_MIN_BLOCK_PX: 80,
	MOUTH_MIN_WARN_PX: 120,
	/** A second face matters when its box area exceeds this of the largest. */
	MULTIPLE_FACE_AREA_RATIO: 0.2
} as const;

/** Section 3: mouth ROI. */
export const ROI = {
	/** Mouth width W maps to this many px in the levelled ROI. */
	MOUTH_PX: 512,
	/** ROI padding on each side, as a fraction of mouth width. */
	PAD: 0.35,
	/** Inner-lip ring tolerance band, as a fraction of W (pipeline section 2). */
	RING_DILATE_RATIO: 0.015
} as const;

/** Section 2/4: ROI quality gates. */
export const GATES = {
	/** Median L* in the mouth region under this warns TOO_DARK. */
	TOO_DARK_L: 25,
	/** Over this fraction of ROI pixels at 255 in any channel warns TOO_BRIGHT. */
	TOO_BRIGHT_RATIO: 0.08,
	/** Variance of Laplacian under this (at 1536 px analysis) warns TOO_BLURRY. */
	BLUR_MIN: 60,
	/** Seed covering less than this of the mouth opening blocks TEETH_NOT_VISIBLE. */
	SEED_FRACTION_MIN: 0.03
} as const;

/** Section 4: colour seed. */
export const SEED = {
	/** L_CAV: 15th percentile of L* in M_open, capped at this. */
	L_CAV_CAP: 35,
	/** A_GUM: max of this and median(a*) + 1 MAD. */
	A_GUM_MIN: 14,
	/** A_T = A_GUM minus this. */
	A_GUM_MARGIN: 4,
	/** C_T: 70th percentile of chroma plus this. */
	C_CHROMA_MARGIN: 6,
	/** Sigmoid slopes for the L*, a*, chroma terms of the toothness score. */
	K_L: 0.25,
	K_A: 0.35,
	K_C: 0.2,
	/** Seed mask: t above this. */
	T_SEED: 0.5,
	/** Morphology radii (px at ROI resolution): open then close. */
	OPEN_RADIUS: 2,
	CLOSE_RADIUS: 4,
	/** Fill holes under this fraction of ROI area. */
	HOLE_FILL_RATIO: 0.005,
	/** Keep components over this fraction of M_open area... */
	MIN_COMPONENT_RATIO: 0.003,
	/** ...that intersect the central 70% of the mouth width. */
	CENTRAL_WIDTH_RATIO: 0.7
} as const;

/** Section 7: arch split. */
export const ARCH = {
	/** RANSAC inlier tolerance for the bite/gum curves, as a fraction of W. */
	CURVE_TOL_RATIO: 0.02,
	/** Lower arch counts as present when this fraction of columns shows two runs. */
	LOWER_PRESENT_RATIO: 0.3,
	/** Alpha above this counts as a teeth run in the column scan. */
	ALPHA_RUN: 0.5
} as const;

/** Section 8: tooth divisions. */
export const DIVISIONS = {
	/** Gaussian sigma (px) for the shading-removal smoothing of P(u). */
	SMOOTH_SIGMA: 6,
	/** Local maxima need this prominence (L* units) to become candidates. */
	PROMINENCE: 1.5,
	/** Expected apparent widths from the midline outward, as a fraction of
	 * the central incisor width (pipeline section 8). */
	WIDTH_PRIORS: [0.75, 0.6, 0.5, 0.45],
	/** Central division: strongest candidate within this of W of the midline. */
	MIDLINE_TOL_RATIO: 0.04
} as const;

/** Section 5.5 + SPEC-014: confidence and review. */
export const CONFIDENCE = {
	/** Outline confidence under this prompts the user to review (SPEC-014). */
	REVIEW_THRESHOLD: 0.6,
	/** Mean division confidence under this disables spacing with a reason. */
	DIVISION_MIN: 0.45
} as const;
