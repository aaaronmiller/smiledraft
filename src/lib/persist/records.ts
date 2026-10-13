/**
 * Record transforms (WP-14, SPEC-091).
 *
 * Pure conversions between the in-memory working types and the persisted
 * records in schema.ts. ImageBitmaps are never persisted (not
 * structured-cloneable); the photo record keeps the exact original file
 * and the bitmaps are re-decoded from it on restore. Typed arrays, plain
 * objects and Blobs survive IndexedDB's structured clone untouched.
 */

import type { IngestedPhoto } from '$lib/ingest/types';
import type { Variant } from '$lib/stores/variants';
import {
	PERSIST_SCHEMA,
	type PersistedPhoto,
	type PersistedSettings,
	type PersistedVariant
} from './schema.js';

/** IngestedPhoto -> PersistedPhoto: drop the bitmaps, keep the file. */
export function photoToRecord(photo: IngestedPhoto, savedAt: number = Date.now()): PersistedPhoto {
	return {
		schema: PERSIST_SCHEMA,
		id: photo.id,
		createdAt: photo.createdAt,
		source: photo.source,
		format: photo.format,
		width: photo.width,
		height: photo.height,
		original: photo.original,
		mirrored: photo.mirrored,
		colorSpace: photo.colorSpace,
		workingScale: photo.workingScale,
		exifOrientation: photo.exifOrientation,
		savedAt
	};
}

/**
 * Restore an IngestedPhoto from a record plus freshly decoded bitmaps.
 * The caller re-decodes `record.original` with `ingestPhoto` and passes
 * the result here; id/createdAt/mirrored come from the record so the
 * SPEC-104 answer survives and the session pointer still matches.
 */
export function recordToPhoto(
	record: PersistedPhoto,
	decoded: Pick<IngestedPhoto, 'upright' | 'analysis' | 'preview'>
): IngestedPhoto {
	return {
		id: record.id,
		schema: PERSIST_SCHEMA,
		createdAt: record.createdAt,
		source: record.source,
		format: record.format,
		width: record.width,
		height: record.height,
		original: record.original,
		upright: decoded.upright,
		analysis: decoded.analysis,
		preview: decoded.preview,
		mirrored: record.mirrored,
		colorSpace: record.colorSpace,
		workingScale: record.workingScale,
		exifOrientation: record.exifOrientation
	};
}

/** Encode a variant thumbnail ImageData as a PNG blob (browser only). */
export async function thumbToBlob(thumb: ImageData): Promise<Blob> {
	const canvas = document.createElement('canvas');
	canvas.width = thumb.width;
	canvas.height = thumb.height;
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('2d canvas unavailable for thumbnail encode');
	ctx.putImageData(thumb, 0, 0);
	const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
	if (!blob) throw new Error('thumbnail PNG encode failed');
	return blob;
}

/** Decode a stored thumbnail blob back to ImageData (browser only). */
export async function blobToThumb(blob: Blob): Promise<ImageData> {
	const bitmap = await createImageBitmap(blob);
	const canvas = document.createElement('canvas');
	canvas.width = bitmap.width;
	canvas.height = bitmap.height;
	const ctx = canvas.getContext('2d');
	if (!ctx) {
		bitmap.close();
		throw new Error('2d canvas unavailable for thumbnail decode');
	}
	ctx.drawImage(bitmap, 0, 0);
	const image = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
	bitmap.close();
	return image;
}

/** In-memory Variant -> PersistedVariant (thumbnail encoded to PNG). */
export async function variantToRecord(
	variant: Variant,
	photoId: string,
	order: number,
	savedAt: number = Date.now()
): Promise<PersistedVariant> {
	return {
		schema: PERSIST_SCHEMA,
		id: variant.id,
		photoId,
		name: variant.name,
		order,
		dials: { ...variant.dials },
		thumb: variant.thumb ? await thumbToBlob(variant.thumb) : null,
		savedAt
	};
}

/** PersistedVariant -> in-memory Variant (thumbnail decoded to ImageData). */
export async function recordToVariant(record: PersistedVariant): Promise<Variant> {
	return {
		id: record.id,
		name: record.name,
		dials: { ...record.dials },
		thumb: record.thumb ? await blobToThumb(record.thumb) : null
	};
}

/** Plain-language "saved on" stamp for the restore offer (sentence case). */
export function savedOnLabel(savedAt: number): string {
	return new Date(savedAt).toLocaleString(undefined, {
		month: 'short',
		day: 'numeric',
		hour: 'numeric',
		minute: '2-digit'
	});
}

export type { PersistedSettings };
