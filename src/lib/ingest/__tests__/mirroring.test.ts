/**
 * SPEC-104: when the photo appears to be a mirrored selfie, the system
 * asks once whether it is mirrored. Detection is metadata-only and
 * conservative: a front-camera signal yields null (unknown -> ask), never
 * a guess. The image itself is never flipped.
 */
import { describe, expect, test } from 'vitest';
import { detectMirroredSelfie } from '../mirroring.js';

describe('SPEC-104 mirrored-selfie detection', () => {
	test('SPEC-104 a front-camera LensModel yields unknown so the app asks once', () => {
		expect(
			detectMirroredSelfie({
				source: 'upload',
				exifAsciiStrings: ['SyntheticPhone front camera 2.2mm f/2.2']
			})
		).toBeNull();
	});

	test('SPEC-104 a front-camera capture yields unknown so the app asks once', () => {
		expect(detectMirroredSelfie({ source: 'camera', frontCamera: true })).toBeNull();
	});

	test('SPEC-104 no metadata signal means not mirrored, without asking', () => {
		expect(detectMirroredSelfie({ source: 'upload', exifAsciiStrings: [] })).toBe(false);
		expect(detectMirroredSelfie({ source: 'upload' })).toBe(false);
		expect(detectMirroredSelfie({ source: 'camera', frontCamera: false })).toBe(false);
	});

	test('SPEC-104 unrelated EXIF text does not trigger the question', () => {
		expect(
			detectMirroredSelfie({
				source: 'upload',
				exifAsciiStrings: ['Canon EOS R5', 'Adobe Lightroom']
			})
		).toBe(false);
	});

	test('SPEC-104 matching is case-insensitive', () => {
		expect(
			detectMirroredSelfie({
				source: 'upload',
				exifAsciiStrings: ['FRONT CAMERA']
			})
		).toBeNull();
	});
});
