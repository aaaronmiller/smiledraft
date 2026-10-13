/**
 * Camera acquisition (WP-11).
 *
 * SPEC-003: the front-facing camera is requested by default. SPEC-008: a
 * denied permission or a missing camera maps to a typed failure so the UI
 * can show the right recovery screen (explanation + upload path).
 */

import type { CameraHandle, CameraPermissionState } from '$lib/capture/types';

/** Stable failure codes for the SPEC-008 recovery screens. */
export type CameraFailure =
	'permission-denied' | 'no-camera' | 'not-supported' | 'busy' | 'unknown';

/** Thrown by requestCamera with a stable, UI-mappable failure code. */
export class CameraError extends Error {
	readonly failure: CameraFailure;
	constructor(failure: CameraFailure, detail?: string) {
		super(`camera ${failure}${detail ? `: ${detail}` : ''}`);
		this.name = 'CameraError';
		this.failure = failure;
	}
}

/** Map a getUserMedia DOMException onto a CameraFailure (SPEC-008). */
export function mapGetUserMediaError(error: unknown): CameraFailure {
	const name = error instanceof DOMException ? error.name : '';
	switch (name) {
		case 'NotAllowedError':
		case 'SecurityError':
			return 'permission-denied';
		case 'NotFoundError':
		case 'OverconstrainedError':
			return 'no-camera';
		case 'NotReadableError':
		case 'AbortError':
			return 'busy';
		default:
			return 'unknown';
	}
}

/**
 * Ask the browser for the current camera permission state. Returns
 * 'prompt' when the Permissions API is missing so the UI shows the
 * enable-camera prompt screen.
 */
export async function queryCameraPermission(): Promise<CameraPermissionState> {
	try {
		const permissions = navigator.permissions;
		if (!permissions?.query) return 'prompt';
		const status = await permissions.query({ name: 'camera' });
		if (status.state === 'granted') return 'granted';
		if (status.state === 'denied') return 'denied';
		return 'prompt';
	} catch {
		return 'prompt';
	}
}

/**
 * Best-effort front-camera detection for an acquired video track. Prefers
 * the track settings' facingMode; falls back to matching the device label
 * after permission was granted (labels are empty before that).
 */
async function isFrontCameraTrack(track: MediaStreamTrack): Promise<boolean> {
	const settings = track.getSettings();
	if (settings.facingMode === 'user') return true;
	if (settings.facingMode === 'environment') return false;
	// The request below asked for the front camera explicitly; when the
	// browser cannot report facingMode, confirm via the device label.
	try {
		const deviceId = settings.deviceId;
		const devices = await navigator.mediaDevices.enumerateDevices();
		const match = deviceId
			? devices.find((d) => d.kind === 'videoinput' && d.deviceId === deviceId)
			: undefined;
		const label = (match?.label ?? '').toLowerCase();
		if (/front|facetime|user/.test(label)) return true;
		if (/back|rear|environment/.test(label)) return false;
	} catch {
		// Label lookup is best effort; fall through to the request default.
	}
	// We asked for facingMode 'user' and got a stream: treat it as the
	// front camera rather than guessing wrong on the mirror question.
	return true;
}

/**
 * Acquire the camera, front-facing by default (SPEC-003). Retries without
 * the facingMode constraint when the device reports no matching camera.
 * Throws CameraError with a stable failure code (SPEC-008).
 */
export async function requestCamera(): Promise<CameraHandle> {
	const mediaDevices = navigator.mediaDevices;
	if (!mediaDevices?.getUserMedia) {
		throw new CameraError('not-supported', 'mediaDevices.getUserMedia is unavailable');
	}
	const base: MediaStreamConstraints = { video: { facingMode: { ideal: 'user' } }, audio: false };
	let stream: MediaStream;
	try {
		stream = await mediaDevices.getUserMedia(base);
	} catch (error) {
		if (error instanceof DOMException && error.name === 'OverconstrainedError') {
			try {
				stream = await mediaDevices.getUserMedia({ video: true, audio: false });
			} catch (retryError) {
				throw new CameraError(mapGetUserMediaError(retryError));
			}
		} else {
			throw new CameraError(mapGetUserMediaError(error));
		}
	}
	const [track] = stream.getVideoTracks();
	if (!track) {
		stream.getTracks().forEach((t) => t.stop());
		throw new CameraError('no-camera', 'stream has no video track');
	}
	const frontCamera = await isFrontCameraTrack(track);
	return {
		stream,
		frontCamera,
		stop(): void {
			stream.getTracks().forEach((t) => t.stop());
		}
	};
}
