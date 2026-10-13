/**
 * Unmirrored still capture (WP-11).
 *
 * SPEC-006: the live preview may be mirrored (front camera, selfie
 * convention), but the captured photo is stored unmirrored. The still is
 * drawn from the video frame onto a canvas with the preview mirror
 * transform reversed, then encoded as JPEG and handed to ingest as a
 * File with source 'camera'.
 */

import { ulid } from '$lib/ingest/ulid';

/** JPEG quality for the captured still. */
export const STILL_JPEG_QUALITY = 0.92;

/**
 * Apply the still transform: when the preview was mirrored, flip the
 * drawing back so the stored still is unmirrored (SPEC-006). Pure over
 * the 2d context so the flip itself is unit-testable with a mock.
 */
export function applyStillTransform(
	ctx: CanvasRenderingContext2D,
	width: number,
	mirrorPreview: boolean
): void {
	if (mirrorPreview) {
		ctx.setTransform(-1, 0, 0, 1, width, 0);
	} else {
		ctx.setTransform(1, 0, 0, 1, 0, 0);
	}
}

/**
 * Capture one still from a playing video element. Returns a JPEG File
 * ready for WP-04 ingest. Throws when the video has no frame yet.
 */
export async function captureStill(
	video: HTMLVideoElement,
	options: { mirrorPreview: boolean }
): Promise<File> {
	const width = video.videoWidth;
	const height = video.videoHeight;
	if (!width || !height) throw new Error('captureStill: video has no frame yet');
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('captureStill: 2d context unavailable');
	applyStillTransform(ctx, width, options.mirrorPreview);
	ctx.drawImage(video, 0, 0, width, height);
	const blob = await new Promise<Blob | null>((resolve) =>
		canvas.toBlob((b) => resolve(b), 'image/jpeg', STILL_JPEG_QUALITY)
	);
	if (!blob) throw new Error('captureStill: JPEG encode failed');
	return new File([blob], `capture-${ulid()}.jpg`, { type: 'image/jpeg' });
}
