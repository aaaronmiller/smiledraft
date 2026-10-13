/**
 * Vision action (WP-05): drives the state machine around `runVision`.
 *
 * analysing -> review on success (the VisionResult lands in the vision
 * store for downstream work packages), analysing -> error when a blocking
 * quality gate fires (SPEC-015) or analysis fails unexpectedly. The
 * machine itself is untouched (shared contract).
 */

import type { IngestedPhoto } from '$lib/ingest/types';
import { appState } from '$lib/stores/appState';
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
	try {
		const result = await runVision(photo.analysis, {
			originalW: photo.width,
			originalH: photo.height,
			onProgress: (progress) => visionProgress.set(progress)
		});
		visionResult.set(result);
		analysedPhotoId.set(photo.id);
		visionProgress.set(null);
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
