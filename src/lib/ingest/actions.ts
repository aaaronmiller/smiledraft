/**
 * Ingest action (WP-04): drives the state machine around `ingestPhoto`.
 *
 * capture -> loading while the file decodes, then loading -> analysing on
 * success or loading -> error on failure. On success the photo store holds
 * the quality-gate-ready image + metadata; when the metadata cannot say
 * whether the photo is mirrored (SPEC-104) the mirror question opens before
 * analysis proceeds.
 */

import { ingestPhoto } from '$lib/ingest/decode';
import { IngestError } from '$lib/ingest/errors';
import type { IngestSource } from '$lib/ingest/types';
import { appState } from '$lib/stores/appState';
import { clearPhoto, ingestFailure, mirrorQuestionOpen, photo } from '$lib/stores/photo';
import { resetAdjust } from '$lib/stores/adjust';
import { resetShade } from '$lib/stores/shade';
import { clearVariants } from '$lib/stores/variants';

function viewportLongEdge(): number {
	return Math.max(window.innerWidth, window.innerHeight);
}

/** Accept one file from the picker, the drop zone or the camera. */
export async function acceptPhoto(
	file: File,
	source: IngestSource,
	opts?: { frontCamera?: boolean }
): Promise<void> {
	clearPhoto();
	resetAdjust();
	resetShade();
	clearVariants();
	appState.go('loading');
	try {
		const ingested = await ingestPhoto(file, {
			source,
			viewportLongEdge: viewportLongEdge(),
			devicePixelRatio: window.devicePixelRatio || 1,
			// WP-11: the capture path reports the front camera so SPEC-104
			// asks once instead of guessing about mirroring.
			frontCamera: opts?.frontCamera
		});
		photo.set(ingested);
		if (ingested.mirrored === null) {
			// SPEC-104: ask once before analysis consumes left/right labels.
			mirrorQuestionOpen.set(true);
		}
		appState.go('analysing');
	} catch (error) {
		const code = error instanceof IngestError ? error.code : 'decode-failed';
		ingestFailure.set({
			code,
			fileName: file.name || null
		});
		appState.go('error');
	}
}
