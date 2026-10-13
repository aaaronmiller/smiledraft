/**
 * EXIF orientation handling (SPEC-002) and EXIF text extraction (SPEC-104).
 *
 * The ingest pipeline patches the EXIF orientation tag to 1 in a byte copy
 * (`stripExifOrientation`) before decoding, then applies the orientation
 * transform itself exactly once with canvas 2D. This is because browsers
 * apply EXIF orientation inside `createImageBitmap` inconsistently (Chrome
 * applies it even with `imageOrientation: 'none'`), so relying on decoder
 * behaviour would double-apply on some browsers and do nothing on others.
 * The original file bytes are never modified.
 *
 * Pure functions; no DOM needed except `applyOrientation`, which draws.
 */

export type ExifOrientation = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

/** Bounds-safe byte read; out-of-range reads as 0 (callers bounds-check loops). */
function byte(bytes: Uint8Array, index: number): number {
	return bytes[index] ?? 0;
}

/** Read `length` ASCII chars starting at `start`. */
function asciiAt(bytes: Uint8Array, start: number, length: number): string {
	let out = '';
	for (let i = 0; i < length; i++) out += String.fromCharCode(byte(bytes, start + i));
	return out;
}

/** True when the orientation swaps width and height (5-8). */
export function orientationSwapsDimensions(orientation: number): boolean {
	return orientation >= 5 && orientation <= 8;
}

/** Clamp any parsed value to the valid 1-8 range; unknown becomes 1. */
export function normaliseOrientation(value: number): ExifOrientation {
	if (Number.isInteger(value) && value >= 1 && value <= 8) {
		return value as ExifOrientation;
	}
	return 1;
}

interface TiffReader {
	dataView: DataView;
	littleEndian: boolean;
	ifdOffset: number;
}

function readTiffHeader(bytes: Uint8Array, tiffStart: number): TiffReader | null {
	if (tiffStart + 8 > bytes.length) return null;
	const byteOrder = asciiAt(bytes, tiffStart, 2);
	const littleEndian = byteOrder === 'II';
	if (!littleEndian && byteOrder !== 'MM') return null;
	const dataView = new DataView(bytes.buffer, bytes.byteOffset + tiffStart);
	if (dataView.getUint16(2, littleEndian) !== 42) return null;
	const ifdOffset = dataView.getUint32(4, littleEndian);
	return { dataView, littleEndian, ifdOffset };
}

function readAsciiField(reader: TiffReader, entryOffset: number): string | null {
	const { dataView, littleEndian } = reader;
	const type = dataView.getUint16(entryOffset + 2, littleEndian);
	const count = dataView.getUint32(entryOffset + 4, littleEndian);
	if (type !== 2 || count === 0 || count > 1024) return null;
	let valueOffset: number;
	if (count <= 4) {
		valueOffset = entryOffset + 8;
	} else {
		valueOffset = dataView.getUint32(entryOffset + 8, littleEndian);
	}
	const bytes: number[] = [];
	for (let i = 0; i < count && valueOffset + i < dataView.byteLength; i++) {
		const code = dataView.getUint8(valueOffset + i);
		if (code === 0) break;
		bytes.push(code);
	}
	try {
		return new TextDecoder('utf-8').decode(new Uint8Array(bytes));
	} catch {
		return null;
	}
}

/**
 * Walk IFD0 and the EXIF sub-IFD, calling `visit(tag, entryOffset)` for each
 * entry. Returns whatever the visitor returns when it stops the walk.
 */
function walkIfd(
	reader: TiffReader,
	ifdOffset: number,
	visit: (tag: number, entryOffset: number) => boolean,
	depth = 0
): void {
	if (depth > 2 || ifdOffset + 2 > reader.dataView.byteLength) return;
	const { dataView, littleEndian } = reader;
	const count = dataView.getUint16(ifdOffset, littleEndian);
	if (count > 200) return;
	for (let i = 0; i < count; i++) {
		const entryOffset = ifdOffset + 2 + i * 12;
		if (entryOffset + 12 > dataView.byteLength) break;
		const tag = dataView.getUint16(entryOffset, littleEndian);
		if (visit(tag, entryOffset)) return;
		// Follow the EXIF sub-IFD (tag 0x8769) so maker notes stay reachable.
		if (tag === 0x8769) {
			const subOffset = dataView.getUint32(entryOffset + 8, littleEndian);
			walkIfd(reader, subOffset, visit, depth + 1);
		}
	}
}

/** Locate the orientation tag's value field inside the TIFF header. */
function findOrientationTag(
	bytes: Uint8Array,
	tiffStart: number
): { valueOffset: number; littleEndian: boolean; fieldType: number } | null {
	const reader = readTiffHeader(bytes, tiffStart);
	if (!reader) return null;
	let found: { valueOffset: number; littleEndian: boolean; fieldType: number } | null = null;
	walkIfd(reader, reader.ifdOffset, (tag, entryOffset) => {
		if (tag !== 0x0112) return false;
		found = {
			valueOffset: entryOffset + 8,
			littleEndian: reader.littleEndian,
			fieldType: reader.dataView.getUint16(entryOffset + 2, reader.littleEndian)
		};
		return true;
	});
	return found;
}

/** Parse the orientation tag (0x0112) out of a TIFF header at `tiffStart`. */
export function parseTiffOrientation(bytes: Uint8Array, tiffStart: number): ExifOrientation {
	const reader = readTiffHeader(bytes, tiffStart);
	if (!reader) return 1;
	let orientation: ExifOrientation = 1;
	walkIfd(reader, reader.ifdOffset, (tag, entryOffset) => {
		if (tag !== 0x0112) return false;
		const { dataView, littleEndian } = reader;
		if (dataView.getUint16(entryOffset + 2, littleEndian) !== 3) return true;
		orientation = normaliseOrientation(dataView.getUint16(entryOffset + 8, littleEndian));
		return true;
	});
	return orientation;
}

/**
 * Collect every ASCII string from IFD0 and the EXIF sub-IFD. Used for
 * SPEC-104 mirroring detection (front-camera indicators live in tags such
 * as LensModel on phones that record them).
 */
export function parseTiffAsciiStrings(bytes: Uint8Array, tiffStart: number): string[] {
	const reader = readTiffHeader(bytes, tiffStart);
	if (!reader) return [];
	const strings: string[] = [];
	walkIfd(reader, reader.ifdOffset, (tag, entryOffset) => {
		// Skip the orientation-adjacent numeric tags; keep anything textual.
		if (tag === 0x0112) return false;
		const text = readAsciiField(reader, entryOffset);
		if (text && text.trim().length > 0) strings.push(text);
		return false;
	});
	return strings;
}

/** Locate the EXIF TIFF header inside JPEG bytes; -1 when absent. */
function findJpegExif(bytes: Uint8Array): number {
	if (bytes.length < 4 || byte(bytes, 0) !== 0xff || byte(bytes, 1) !== 0xd8) return -1;
	let offset = 2;
	while (offset + 4 <= bytes.length) {
		if (byte(bytes, offset) !== 0xff) break;
		const marker = byte(bytes, offset + 1);
		if (marker === 0xd9 || marker === 0xda) break; // EOI / SOS
		if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
			offset += 2;
			continue;
		}
		const length = (byte(bytes, offset + 2) << 8) | byte(bytes, offset + 3);
		if (length < 2 || offset + 2 + length > bytes.length + 2) break;
		if (marker === 0xe1 && length >= 8) {
			if (asciiAt(bytes, offset + 4, 4) === 'Exif') return offset + 10; // skip 'Exif\0\0'
		}
		offset += 2 + length;
	}
	return -1;
}

/** Locate the EXIF TIFF header inside WebP (VP8X ... EXIF chunk) bytes. */
function findWebpExif(bytes: Uint8Array): number {
	if (bytes.length < 12) return -1;
	if (asciiAt(bytes, 0, 4) !== 'RIFF' || asciiAt(bytes, 8, 4) !== 'WEBP') return -1;
	let offset = 12;
	while (offset + 8 <= bytes.length) {
		const fourcc = asciiAt(bytes, offset, 4);
		const size =
			byte(bytes, offset + 4) |
			(byte(bytes, offset + 5) << 8) |
			(byte(bytes, offset + 6) << 16) |
			(byte(bytes, offset + 7) << 24);
		if (fourcc === 'EXIF') return offset + 8;
		offset += 8 + size + (size % 2);
	}
	return -1;
}

function findTiffStart(bytes: Uint8Array): number {
	const jpeg = findJpegExif(bytes);
	if (jpeg >= 0) return jpeg;
	return findWebpExif(bytes);
}

/** SPEC-002: read the EXIF orientation (1-8); 1 when the file has none. */
export function parseExifOrientation(bytes: Uint8Array): ExifOrientation {
	const tiffStart = findTiffStart(bytes);
	if (tiffStart < 0) return 1;
	return parseTiffOrientation(bytes, tiffStart);
}

/** SPEC-104 input: every EXIF ASCII string, for front-camera detection. */
export function parseExifAsciiStrings(bytes: Uint8Array): string[] {
	const tiffStart = findTiffStart(bytes);
	if (tiffStart < 0) return [];
	return parseTiffAsciiStrings(bytes, tiffStart);
}

/**
 * SPEC-002: neutralise the EXIF orientation tag for decoding.
 *
 * Some browsers (verified: Chrome 156) apply the EXIF orientation inside
 * `createImageBitmap` even with `imageOrientation: 'none'`, while others
 * honour the option. To render identically everywhere, the decode bytes get
 * a copy with the orientation tag patched to 1, so every decoder yields the
 * stored pixels; the caller then applies the returned orientation exactly
 * once with `applyOrientation`. The caller's original bytes are untouched.
 */
export function stripExifOrientation(bytes: Uint8Array): {
	bytes: Uint8Array<ArrayBuffer>;
	orientation: ExifOrientation;
} {
	// Narrow to a fresh ArrayBuffer so the result is a valid BlobPart.
	const copy = new Uint8Array(bytes.byteLength);
	copy.set(bytes);
	const tiffStart = findTiffStart(copy);
	if (tiffStart < 0) return { bytes: copy, orientation: 1 };
	const tag = findOrientationTag(copy, tiffStart);
	if (!tag) return { bytes: copy, orientation: 1 };
	const orientation = parseTiffOrientation(copy, tiffStart);
	const view = new DataView(copy.buffer);
	const absolute = tiffStart + tag.valueOffset;
	if (tag.fieldType === 3) {
		// SHORT: value occupies the first two bytes of the value field.
		view.setUint16(absolute, 1, tag.littleEndian);
	} else if (tag.fieldType === 4) {
		// LONG: value occupies the full four bytes.
		view.setUint32(absolute, 1, tag.littleEndian);
	} else {
		return { bytes: copy, orientation };
	}
	return { bytes: copy, orientation };
}

/**
 * SPEC-002: canvas transform that maps stored pixels to the intended
 * upright display for each EXIF orientation. The returned width/height are
 * the upright dimensions; call `apply(ctx)` after sizing the canvas, then
 * draw the source bitmap at (0, 0).
 */
export function orientationCanvasTransform(
	orientation: ExifOrientation,
	width: number,
	height: number
): { width: number; height: number; apply: (ctx: CanvasRenderingContext2D) => void } {
	const swap = orientationSwapsDimensions(orientation);
	const outWidth = swap ? height : width;
	const outHeight = swap ? width : height;
	const apply = (ctx: CanvasRenderingContext2D): void => {
		switch (orientation) {
			case 1:
				ctx.setTransform(1, 0, 0, 1, 0, 0);
				break;
			case 2:
				ctx.setTransform(-1, 0, 0, 1, width, 0);
				break;
			case 3:
				ctx.setTransform(-1, 0, 0, -1, width, height);
				break;
			case 4:
				ctx.setTransform(1, 0, 0, -1, 0, height);
				break;
			case 5:
				ctx.setTransform(0, 1, 1, 0, 0, 0);
				break;
			case 6:
				ctx.setTransform(0, 1, -1, 0, height, 0);
				break;
			case 7:
				ctx.setTransform(0, -1, -1, 0, height, width);
				break;
			case 8:
				ctx.setTransform(0, -1, 1, 0, 0, width);
				break;
		}
	};
	return { width: outWidth, height: outHeight, apply };
}

function makeCanvas(
	width: number,
	height: number
): {
	canvas: HTMLCanvasElement | OffscreenCanvas;
	ctx: CanvasRenderingContext2D;
} {
	if (typeof OffscreenCanvas !== 'undefined') {
		const canvas = new OffscreenCanvas(width, height);
		const ctx = canvas.getContext('2d');
		if (ctx) return { canvas, ctx: ctx as unknown as CanvasRenderingContext2D };
	}
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('2d canvas unavailable');
	return { canvas, ctx };
}

/**
 * SPEC-002: render the source bitmap upright for the given EXIF
 * orientation. Orientation 1 returns the bitmap untouched.
 */
export async function applyOrientation(
	bitmap: ImageBitmap,
	orientation: ExifOrientation
): Promise<ImageBitmap> {
	if (orientation === 1) return bitmap;
	const { width, height, apply } = orientationCanvasTransform(
		orientation,
		bitmap.width,
		bitmap.height
	);
	const { canvas, ctx } = makeCanvas(width, height);
	apply(ctx);
	ctx.drawImage(bitmap, 0, 0);
	bitmap.close();
	if (canvas instanceof OffscreenCanvas) {
		return await createImageBitmap(canvas);
	}
	return await createImageBitmap(canvas);
}

/**
 * Pipeline section 1, step 3: sniff a JPEG APP2 ICC profile for a Display P3
 * signature so the record can note the source colour space.
 */
export function sniffDisplayP3(bytes: Uint8Array): boolean {
	if (bytes.length < 4 || byte(bytes, 0) !== 0xff || byte(bytes, 1) !== 0xd8) return false;
	let offset = 2;
	while (offset + 4 <= bytes.length) {
		if (byte(bytes, offset) !== 0xff) break;
		const marker = byte(bytes, offset + 1);
		if (marker === 0xd9 || marker === 0xda) break;
		if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
			offset += 2;
			continue;
		}
		const length = (byte(bytes, offset + 2) << 8) | byte(bytes, offset + 3);
		if (length < 2) break;
		if (marker === 0xe2 && length > 14) {
			// 'ICC_PROFILE\0' header, then the raw profile.
			if (asciiAt(bytes, offset + 4, 11) === 'ICC_PROFILE') {
				const profile = bytes.subarray(offset + 16, offset + 2 + length);
				const text = new TextDecoder('latin1').decode(
					profile.subarray(0, Math.min(profile.length, 512))
				);
				if (/display\s*p3/i.test(text)) return true;
			}
		}
		offset += 2 + length;
	}
	return false;
}
