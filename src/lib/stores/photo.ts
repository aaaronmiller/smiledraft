/**
 * Photo store (WP-04).
 *
 * Holds the ingested photo that downstream work packages consume
 * (quality-gate-ready analysis image + metadata per the WP-04 brief), the
 * ingest failure for the error screen, and the SPEC-104 mirror question
 * state (asked once per photo).
 */

import { writable } from 'svelte/store';
import { resetOutline } from '$lib/stores/outline';
import type { IngestedPhoto } from '$lib/ingest/types';
import type { IngestErrorCode } from '$lib/ingest/errors';

export const photo = writable<IngestedPhoto | null>(null);

export interface IngestFailure {
	code: IngestErrorCode;
	/** File name when known, for the error screen. */
	fileName: string | null;
}

export const ingestFailure = writable<IngestFailure | null>(null);

/**
 * SPEC-104: true while the "was this taken with the front camera" question
 * should be shown. Set when an ingested photo has mirrored === null; the
 * answer writes back to the photo record and the question never reappears
 * for that photo.
 */
export const mirrorQuestionOpen = writable(false);

/** SPEC-104: record the user's answer and close the question. */
export function answerMirrorQuestion(mirrored: boolean): void {
	photo.update((current) => {
		if (!current) return current;
		return { ...current, mirrored };
	});
	mirrorQuestionOpen.set(false);
}

/** Clear photo state when starting over or choosing another photo. */
export function clearPhoto(): void {
	resetOutline();
	photo.set(null);
	ingestFailure.set(null);
	mirrorQuestionOpen.set(false);
}
