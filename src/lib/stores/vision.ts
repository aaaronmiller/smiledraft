/**
 * Vision stores (WP-05).
 *
 * Structured results of the vision worker for the analysing state and
 * downstream work packages: the full VisionResult, live progress for the
 * analysing screen, the blocking gates for the error screen (SPEC-015),
 * and unexpected failures. `analysedPhotoId` guards the analysing screen
 * against re-running the pipeline for the same photo.
 */

import { writable } from 'svelte/store';
import type { QualityGate, VisionProgress, VisionResult } from '$lib/vision/types';

export const visionResult = writable<VisionResult | null>(null);

export const visionProgress = writable<VisionProgress | null>(null);

/** Blocking quality gates that stopped analysis (SPEC-015). */
export const visionBlocked = writable<QualityGate[] | null>(null);

/** Unexpected analysis failure message (not a quality gate). */
export const visionError = writable<string | null>(null);

export const analysedPhotoId = writable<string | null>(null);

/** Clear all vision state when starting over or choosing another photo. */
export function resetVision(): void {
	visionResult.set(null);
	visionProgress.set(null);
	visionBlocked.set(null);
	visionError.set(null);
	analysedPhotoId.set(null);
}
