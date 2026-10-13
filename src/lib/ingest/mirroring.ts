/**
 * SPEC-104: mirrored-selfie detection from metadata.
 *
 * The image is never flipped (imaging-pipeline.md section 13); only left and
 * right labels change. Detection is metadata-only and conservative: when a
 * front-camera signal is found the result is null (unknown), so the app asks
 * the user once instead of guessing. Anything else defaults to not mirrored.
 */

/** Front-camera indicators seen in phone EXIF text fields (e.g. LensModel). */
const FRONT_CAMERA_PATTERN = /front[\s-_]?camera/i;

export interface MirroringSignals {
	source: 'upload' | 'camera';
	/** True when the shot came from the device's front camera (capture path). */
	frontCamera?: boolean;
	/** Every ASCII string found in the file's EXIF (upload path). */
	exifAsciiStrings?: string[];
}

/**
 * SPEC-104: returns true when the photo is known mirrored, false when it is
 * known not mirrored, and null when the metadata suggests a front camera but
 * cannot confirm mirroring, in which case the app must ask once.
 */
export function detectMirroredSelfie(signals: MirroringSignals): boolean | null {
	if (signals.source === 'camera' && signals.frontCamera === true) return null;
	const strings = signals.exifAsciiStrings ?? [];
	for (const text of strings) {
		if (FRONT_CAMERA_PATTERN.test(text)) return null;
	}
	return false;
}
