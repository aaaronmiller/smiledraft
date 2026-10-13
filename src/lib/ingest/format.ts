/**
 * File-signature sniffing (SPEC-001).
 * The declared MIME type is untrusted (a renamed .txt still claims image/jpeg
 * on some platforms), so ingest decides the format from magic bytes.
 */

import type { IngestFormat } from './types.js';

function ascii(bytes: Uint8Array, start: number, length: number): string {
	return String.fromCharCode.apply(null, Array.from(bytes.subarray(start, start + length)));
}

/** SPEC-001: identify jpeg/png/webp/heic from the first bytes; null when unknown. */
export function sniffFormat(bytes: Uint8Array): IngestFormat | null {
	if (bytes.length < 12) return null;
	// JPEG: FF D8 FF
	if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
	// PNG: 89 50 4E 47 0D 0A 1A 0A
	if (
		bytes[0] === 0x89 &&
		bytes[1] === 0x50 &&
		bytes[2] === 0x4e &&
		bytes[3] === 0x47 &&
		bytes[4] === 0x0d &&
		bytes[5] === 0x0a &&
		bytes[6] === 0x1a &&
		bytes[7] === 0x0a
	) {
		return 'png';
	}
	// WebP: RIFF .... WEBP
	if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') return 'webp';
	// HEIC/HEIF: .... ftyp <brand> with a still-image brand.
	if (ascii(bytes, 4, 4) === 'ftyp') {
		const brand = ascii(bytes, 8, 4);
		if (brand === 'heic' || brand === 'heix' || brand === 'mif1' || brand === 'msf1') {
			return 'heic';
		}
	}
	return null;
}

/** Extensions the file picker advertises; kept in sync with sniffFormat. */
export const ACCEPTED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif'] as const;

/** MIME types for the file picker's accept attribute. */
export const ACCEPTED_MIME_TYPES = 'image/jpeg,image/png,image/webp,image/heic,image/heif' as const;
