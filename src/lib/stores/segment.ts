/**
 * Segment store (WP-07 wiring).
 *
 * Holds the WP-06 segment worker result for the current photo so the
 * renderer (WP-07) can consume the teeth outline + matte. Filled by
 * `runSegmentation` in src/lib/segment/run.ts during the analysing flow.
 * SPEC-011, SPEC-014.
 */

import { writable } from 'svelte/store';
import type { SegmentResult } from '$lib/segment/types';

export const segmentResult = writable<SegmentResult | null>(null);

/** Unexpected segmentation failure message (not a quality gate). */
export const segmentError = writable<string | null>(null);

/** Clear segment state when a new photo is accepted. */
export function resetSegment(): void {
	segmentResult.set(null);
	segmentError.set(null);
}
