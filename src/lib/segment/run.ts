/**
 * Segmentation run wiring (WP-07).
 *
 * Maps the WP-05 vision result onto the WP-06 segment worker's `VisionSeed`
 * input boundary (imaging-pipeline.md section 5) and runs the worker.
 * Called from the analysing flow after vision succeeds; the renderer
 * consumes the outline from the segment store.
 *
 * Mapping notes (no silent divergence):
 * - openMask: vision M_open resampled to analysis resolution.
 * - lipMask: WP-05 does not export an M_lip band, so the inner-lip ring is
 *   approximated as dilate(M_open) minus M_open (documented here).
 * - toothness: WP-05 exports the binary seed only, so the t map is the
 *   seed as 0/1 floats; the 0.6-0.8 fusion band's t > 0.35 test then
 *   coincides with the seed (documented here).
 * - seedConfidence: vision's outlineConfidence (pipeline 5.5).
 *
 * SPEC-011, SPEC-014.
 */

import { dilateSquare as dilate } from '$lib/segment/morph';
import { initSegmentWorker, segmentTeeth } from '$lib/segment/client';
import type { SegmentResult, VisionSeed } from '$lib/segment/types';
import { makeToImage } from '$lib/vision/roi';
import type { VisionResult } from '$lib/vision/types';
import type { IngestedPhoto } from '$lib/ingest/types';
import { affineFromProbes, applyAffine, type Affine2D } from '$lib/render/prepare';

/** Analytic inverse of a 2D affine. */
export function invertAffine(t: Affine2D): Affine2D {
	const [a, b, c, d, e, f] = t;
	const det = a * d - b * c;
	if (Math.abs(det) < 1e-12) throw new Error('singular ROI transform');
	const ia = d / det;
	const ib = -b / det;
	const ic = -c / det;
	const id = a / det;
	return [ia, ib, ic, id, -(ia * e + ic * f), -(ib * e + id * f)];
}

/**
 * Build the segment worker's VisionSeed from the vision result.
 * Pure function (no worker, no canvas) so it is unit-testable.
 */
export function buildVisionSeed(vision: VisionResult): VisionSeed {
	const { analysisW: w, analysisH: h } = vision;
	const toImage = makeToImage(vision.roiTransform);
	// ROI -> analysis is affine: probe it once, invert analytically.
	const toAnalysis = affineFromProbes((u, v) => toImage(u, v));
	const toRoi = invertAffine(toAnalysis);
	const n = w * h;

	const openMask = new Uint8Array(n);
	const seedMask = new Uint8Array(n);
	const toothness = new Float32Array(n);
	const rw = vision.roiW;
	const rh = vision.roiH;
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const [u, v] = applyAffine(toRoi, x, y);
			const ur = Math.max(0, Math.min(rw - 1, Math.round(u)));
			const vr = Math.max(0, Math.min(rh - 1, Math.round(v)));
			const i = y * w + x;
			const j = vr * rw + ur;
			const seed = vision.seed[j] as number;
			openMask[i] = (vision.mOpen[j] as number) > 0 ? 1 : 0;
			seedMask[i] = seed > 0 ? 1 : 0;
			toothness[i] = seed > 0 ? 1 : 0;
		}
	}
	// Inner-lip ring approximation: dilate(M_open) minus M_open.
	const dilated = dilate(openMask, w, h, Math.max(2, Math.round(w * 0.008)));
	const lipMask = new Uint8Array(n);
	for (let i = 0; i < n; i++) lipMask[i] = dilated[i] === 1 && openMask[i] === 0 ? 1 : 0;

	return {
		openMask,
		lipMask,
		seedMask,
		toothness,
		seedConfidence: vision.outlineConfidence,
		width: w,
		height: h
	};
}

/**
 * Run the segment worker for a photo (SPEC-011). Resolves with the
 * SegmentResult; the caller stores it in the segment store. Throws on
 * worker failure (the caller maps the failure to the error screen).
 */
export async function runSegmentation(
	photo: IngestedPhoto,
	vision: VisionResult
): Promise<SegmentResult> {
	await initSegmentWorker();
	const seed = buildVisionSeed(vision);
	return segmentTeeth({ bitmap: photo.analysis, vision: seed });
}
