/**
 * Photo ingest orchestrator (WP-04, imaging-pipeline.md section 1).
 *
 * SPEC-001: JPEG, PNG, WebP decode via createImageBitmap; HEIC/HEIF via the
 * `heic-to` library in a worker (heic.ts), never on the UI thread.
 * SPEC-002: the EXIF orientation tag is neutralised before decoding (some
 * browsers apply it inside the decoder regardless of options), so every
 * browser yields the stored pixels; the orientation transform is then
 * applied exactly once for all eight values.
 * SPEC-007: photos up to 48 MP load; analysis and preview are downscaled
 * while the full-resolution upright bitmap is kept for export.
 * SPEC-104: mirroring is detected from metadata only, never guessed.
 */

import {
	applyOrientation,
	parseExifAsciiStrings,
	sniffDisplayP3,
	stripExifOrientation,
	type ExifOrientation
} from './exif.js';
import { IngestError } from './errors.js';
import { sniffFormat } from './format.js';
import { convertHeic } from './heic.js';
import { detectMirroredSelfie } from './mirroring.js';
import { computeWorkScales, scaleBitmap } from './scales.js';
import { ulid } from './ulid.js';
import type { IngestedPhoto, IngestColorSpace, IngestSource } from './types.js';

/** Bytes read from the head of the file: magic, EXIF, ICC all live here. */
const HEAD_BYTES = 256 * 1024;

export interface IngestOptions {
	source: IngestSource;
	viewportLongEdge: number; // CSS px
	devicePixelRatio: number;
	/** Capture path only: true when the shot came from the front camera. */
	frontCamera?: boolean;
}

async function readHead(file: Blob): Promise<Uint8Array> {
	try {
		const buffer = await file.slice(0, HEAD_BYTES).arrayBuffer();
		return new Uint8Array(buffer);
	} catch (error) {
		throw new IngestError('read-failed', error instanceof Error ? error.message : String(error));
	}
}

async function readFull(file: Blob): Promise<Uint8Array> {
	try {
		return new Uint8Array(await file.arrayBuffer());
	} catch (error) {
		throw new IngestError('read-failed', error instanceof Error ? error.message : String(error));
	}
}

/**
 * Pipeline section 1 step 3: when the source carries a Display P3 profile,
 * reinterpret the pixels as Display P3 and redraw into sRGB so downstream
 * colour work stays comparable. Best effort: when the browser has no
 * display-p3 canvas support the pixels are kept as decoded.
 */
async function convertDisplayP3ToSrgb(bitmap: ImageBitmap): Promise<ImageBitmap> {
	try {
		if (typeof OffscreenCanvas === 'undefined') return bitmap;
		const p3canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
		const p3ctx = p3canvas.getContext('2d', { colorSpace: 'display-p3' });
		if (!p3ctx) return bitmap;
		p3ctx.drawImage(bitmap, 0, 0);
		const srgbCanvas = new OffscreenCanvas(bitmap.width, bitmap.height);
		const srgbCtx = srgbCanvas.getContext('2d');
		if (!srgbCtx) return bitmap;
		srgbCtx.drawImage(p3canvas, 0, 0);
		bitmap.close();
		return await createImageBitmap(srgbCanvas);
	} catch {
		return bitmap;
	}
}

/**
 * Run the full ingest pipeline on one file. Throws IngestError with a stable
 * code on any failure; the caller maps the code to user-facing copy.
 */
export async function ingestPhoto(file: Blob, options: IngestOptions): Promise<IngestedPhoto> {
	const head = await readHead(file);
	const format = sniffFormat(head);
	if (!format) {
		throw new IngestError(
			'unsupported-format',
			file instanceof File && file.name ? file.name : 'unknown file'
		);
	}

	let bitmap: ImageBitmap;
	let exifOrientation: ExifOrientation = 1;
	let exifAsciiStrings: string[] = [];

	if (format === 'heic') {
		// heic-to's libheif decode applies the container rotation, so the
		// converted pixels are treated as orientation 1. EXIF orientation
		// inside the HEIC meta box is not read; recorded as a limitation.
		bitmap = await convertHeic(file);
	} else {
		exifAsciiStrings = parseExifAsciiStrings(head);
		// SPEC-002: neutralise the orientation tag before decoding so every
		// browser yields the stored pixels, then apply the transform once.
		const fullBytes = await readFull(file);
		const stripped = stripExifOrientation(fullBytes);
		exifOrientation = stripped.orientation;
		try {
			// Copy into a fresh ArrayBuffer: stripped.bytes is typed
			// Uint8Array<ArrayBufferLike>, which BlobPart rejects.
			const decodeBytes = new Uint8Array(stripped.bytes);
			bitmap = await createImageBitmap(
				new Blob([decodeBytes], { type: file.type || 'image/jpeg' })
			);
		} catch (error) {
			throw new IngestError(
				'decode-failed',
				error instanceof Error ? error.message : String(error)
			);
		}
		bitmap = await applyOrientation(bitmap, exifOrientation);
	}

	const scales = computeWorkScales(
		bitmap.width,
		bitmap.height,
		options.viewportLongEdge,
		options.devicePixelRatio
	);

	let colorSpace: IngestColorSpace = 'srgb';
	if (format === 'jpeg' && sniffDisplayP3(head)) {
		colorSpace = 'display-p3';
		bitmap = await convertDisplayP3ToSrgb(bitmap);
	}

	const analysis = await scaleBitmap(bitmap, scales.analysisEdge);
	const preview = await scaleBitmap(bitmap, scales.previewEdge);

	return {
		id: ulid(),
		schema: 1,
		createdAt: Date.now(),
		source: options.source,
		format,
		width: bitmap.width,
		height: bitmap.height,
		original: file,
		upright: bitmap,
		analysis,
		preview,
		mirrored: detectMirroredSelfie({
			source: options.source,
			frontCamera: options.frontCamera,
			exifAsciiStrings
		}),
		colorSpace,
		workingScale: scales.analysisScale,
		exifOrientation
	};
}
