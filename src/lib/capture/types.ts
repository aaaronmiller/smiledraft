/**
 * Camera capture contracts (WP-11).
 *
 * SPEC-003: live camera capture, front-facing camera by default, with a
 * visible framing guide.
 * SPEC-004: live guidance rules from WP-05's quality gates; one
 * plain-language instruction at a time, and a ready state when all pass.
 * SPEC-005: three-second automatic countdown when all capture conditions
 * are satisfied; the manual shutter is always offered.
 * SPEC-006: the preview may be mirrored; the captured photo is stored
 * unmirrored.
 * SPEC-008: when the camera is unavailable or permission is denied, the
 * system explains how to enable it and offers the upload path.
 */

import type { QualityCode, QualityGate } from '$lib/vision/types';

/** Permission states the browser reports for the camera. */
export type CameraPermissionState = 'prompt' | 'granted' | 'denied';

/** UI phases of the capture view. */
export type CapturePhase =
	'checking' | 'prompt' | 'starting' | 'live' | 'denied' | 'no-camera' | 'failed';

/**
 * One capture condition. WP-05 QualityCodes cover the detector-driven
 * conditions; CENTER_FACE is the neutral framing prompt used while the
 * detector is unavailable; READY is the all-conditions-pass state.
 */
export type CaptureCondition = QualityCode | 'CENTER_FACE' | 'READY';

/** What the live sampler observed in one frame. */
export interface FrameObservation {
	/**
	 * Face-stage gates from the detector on a sampled frame, or null when
	 * the detector weights are unavailable (then face conditions stay
	 * unevaluated rather than guessed).
	 */
	faceGates: QualityGate[] | null;
	/** Frame is darker than the capture brightness floor. */
	dark: boolean;
	/** Frame has harsh bright spots. */
	bright: boolean;
	/** Frame is too soft to capture well. */
	blurry: boolean;
}

/** One plain-language guidance instruction (SPEC-004). */
export interface GuidanceResult {
	condition: CaptureCondition;
	/** Sentence shown under the viewfinder. */
	instruction: string;
	/** True when every evaluated condition passes (SPEC-004 ready state). */
	ready: boolean;
	/** True when a face detector contributed to this evaluation. */
	faceChecked: boolean;
}

/** An acquired camera stream. The caller owns stopping it. */
export interface CameraHandle {
	stream: MediaStream;
	/** True when the active device is the front-facing camera. */
	frontCamera: boolean;
	stop(): void;
}
