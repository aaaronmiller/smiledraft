/**
 * Segment worker contracts (WP-06).
 *
 * SPEC-011: automatic teeth outline with soft edges.
 * SPEC-014: confidence value for the outline; review prompt when low.
 * SPEC-220: no image data leaves the device; the worker fetches the weights
 * from the same origin only (see resolveModelUrl in session.ts).
 *
 * Input boundary (WP-05 -> WP-06), defined from imaging-pipeline.md section 5
 * ("seed, promptable refinement, fusion, soft matting"). WP-05 (vision) is
 * built in parallel on feature/wp-05-vision, so this interface is coded
 * against the pipeline document, not against WP-05's unfinished code. The
 * fields below are exactly what section 5's fusion consumes: the mouth
 * opening (`M_open`), the inner-lip ring (`M_lip`), the colour seed
 * (`t > 0.5` binary plus the `t` map), and the seed confidence from 5.5.
 *
 * The worker consumes the full analysis bitmap (WP-04 IngestedPhoto.analysis)
 * and runs whole-image face parsing at 512 px, exactly as measured in the
 * WP-00c/WP-00e spikes (mean IoU 0.615 on 16 faces / 0.546 on 32). The result
 * is intersected with `M_open` dilated by RING_DILATE (0.015 x width, per
 * section 5 step 4) so the outline can never leak outside the mouth.
 */

export interface Rect {
	x: number;
	y: number;
	width: number;
	height: number;
}

/**
 * What WP-05 (vision) hands the segment worker. All masks are row-major at
 * analysis resolution (WP-04 `analysis` bitmap dimensions).
 */
export interface VisionSeed {
	/** Mouth-opening mask: 1 = mouth interior (imaging-pipeline.md `M_open`). */
	openMask: Uint8Array;
	/** Inner-lip ring mask: 1 = lip (imaging-pipeline.md `M_lip`). */
	lipMask: Uint8Array;
	/**
	 * Colour-seed binary (imaging-pipeline.md section 4: `t > 0.5`,
	 * morphologically cleaned). Null when WP-05 could not produce a seed;
	 * the worker then falls back to the weights-only path (SPEC-011 still
	 * served, SPEC-014 confidence reflects the missing corroboration).
	 */
	seedMask: Uint8Array | null;
	/**
	 * Toothness score `t` in [0, 1] per section 4 step 3. Needed for the
	 * 0.6-0.8 fusion band (`t > 0.35` restriction). Null together with
	 * seedMask.
	 */
	toothness: Float32Array | null;
	/**
	 * Seed-only confidence from section 5 step 5:
	 * 0.5 x compactness + 0.5 x fraction of seed with t > 0.8. Null when
	 * there is no seed.
	 */
	seedConfidence: number | null;
	width: number;
	height: number;
}

export interface SegmentInput {
	/** WP-04 analysis bitmap (long edge ANALYSIS_EDGE). Transferred to the worker. */
	bitmap: ImageBitmap;
	/**
	 * WP-05 vision output, or null when vision is unavailable. The worker
	 * still produces an outline from the weights alone (SPEC-011); the
	 * confidence and review flag account for it (SPEC-014).
	 */
	vision: VisionSeed | null;
}

/**
 * Which evidence produced the outline. Plain words, no jargon: the UI copy
 * layer maps these to user-facing text elsewhere.
 */
export type SegmentSource =
	| 'refined' // weights and seed agree (>= 0.8): weights win
	| 'combined' // partial agreement: union of both
	| 'seed' // low agreement: seed kept, review offered
	| 'weights-only' // no seed available at all
	| 'edited' // WP-08: the user edited the automatic outline with fix tools
	| 'manual'; // WP-08: the user marked the teeth by hand (SPEC-017)

export interface SegmentTimings {
	readMs: number;
	preprocessMs: number;
	runMs: number;
	fuseMs: number;
	matteMs: number;
	totalMs: number;
}

export interface SegmentResult {
	/** 8-bit soft alpha at analysis resolution (imaging-pipeline.md section 6). */
	alpha: Uint8Array;
	width: number;
	height: number;
	/** Tight bounding box of alpha > 0, null when nothing found. */
	teethBox: Rect | null;
	source: SegmentSource;
	/** SPEC-014: 0..1 confidence for the outline. */
	confidence: number;
	/** SPEC-014: true when the user should review the outline. */
	reviewRequired: boolean;
	/** IoU(weights outline, seed) when both exist; null otherwise. */
	agreement: number | null;
	/** Pinned weights revision that produced this result. */
	modelRevision: string;
	/** Active execution provider ('webgpu' | 'wasm'). */
	provider: string;
	timings: SegmentTimings;
}
