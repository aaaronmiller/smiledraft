/**
 * Vision action (WP-05): drives the state machine around `runVision`.
 *
 * analysing -> review on success (the VisionResult lands in the vision
 * store for downstream work packages), analysing -> error when a blocking
 * quality gate fires (SPEC-015) or analysis fails unexpectedly. The
 * machine itself is untouched (shared contract).
 *
 * WP-07 addition: after vision succeeds, the segment worker runs
 * (src/lib/segment/run.ts) and its outline lands in the segment store for
 * the renderer. A segmentation failure does not block review: the
 * renderer reports the missing outline with an exit (SPEC-210).
 */

import type { IngestedPhoto } from '$lib/ingest/types';
import { appState } from '$lib/stores/appState';
import { resetSegment, segmentError, segmentResult } from '$lib/stores/segment';
import { resetOutline } from '$lib/stores/outline';
import { runSegmentation } from '$lib/segment/run';
import { MODEL_CARD } from '$lib/segment/easyportrait';
import { ensureDownloadConsent } from '$lib/persist/consent';
import {
	analysedPhotoId,
	resetVision,
	visionBlocked,
	visionError,
	visionProgress,
	visionResult
} from '$lib/stores/vision';
import { runVision } from '$lib/vision/pipeline';
import { VisionBlockedError } from '$lib/vision/types';

/**
 * Analyse an ingested photo (SPEC-010/012/013/014/015/016).
 * Safe to call once per photo; the analysing screen guards re-runs.
 */
export async function analysePhoto(photo: IngestedPhoto): Promise<void> {
	resetVision();
	resetSegment();
	resetOutline();
	try {
		const result = await runVision(photo.analysis, {
			originalW: photo.width,
			originalH: photo.height,
			onProgress: (progress) => visionProgress.set(progress)
		});
		visionResult.set(result);
		visionProgress.set(null);
		// WP-07: segment the teeth outline for the renderer (SPEC-011).
		// A worker failure is recorded but does not block review.
		//
		// WP-14 (SPEC-095): the outline weights are a >10 MB optional
		// download, so on a data-saving or metered connection the user is
		// shown the size and asked first. Declining skips the refined
		// outline; review still works on the smaller (seed) path.
		try {
			const approved = await ensureDownloadConsent({
				label: 'sharper teeth outline',
				sizeBytes: MODEL_CARD.byteSize
			});
			if (approved) {
				visionProgress.set({ stage: 'Finding the teeth outline', fraction: 0.9 });
				const segmented = await runSegmentation(photo, result);
				segmentResult.set(segmented);
			}
		} catch (error) {
			segmentError.set(error instanceof Error ? error.message : 'Segmentation failed');
		} finally {
			visionProgress.set(null);
		}
		analysedPhotoId.set(photo.id);
		appState.go('review');
	} catch (error) {
		visionProgress.set(null);
		if (error instanceof VisionBlockedError) {
			visionBlocked.set(error.gates);
		} else {
			visionError.set(error instanceof Error ? error.message : 'Analysis failed');
		}
		appState.go('error');
	}
}
