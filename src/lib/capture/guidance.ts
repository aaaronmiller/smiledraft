/**
 * Live guidance rule engine (WP-11).
 *
 * Pure mapping from one frame's observations onto a single plain-language
 * instruction (SPEC-004: one instruction at a time) plus the ready state
 * shown when every evaluated condition passes. The condition set reuses
 * WP-05's QualityCodes; CENTER_FACE is the neutral prompt while the face
 * detector is unavailable, and face conditions stay unevaluated then
 * rather than guessed.
 */

import { captureGuidance } from '$lib/copy/strings';
import type { CaptureCondition, FrameObservation, GuidanceResult } from '$lib/capture/types';
import type { QualityCode } from '$lib/vision/types';

/** Priority order: first failing condition wins (SPEC-004). */
const FACE_PRIORITY: QualityCode[] = [
	'NO_FACE',
	'HEAD_TURNED',
	'MOUTH_CLOSED',
	'TEETH_NOT_VISIBLE',
	'MOUTH_TOO_SMALL',
	'MULTIPLE_FACES'
];

const FACE_INSTRUCTION: Record<QualityCode, string> = {
	NO_FACE: captureGuidance.noFace,
	MULTIPLE_FACES: captureGuidance.multipleFaces,
	MOUTH_CLOSED: captureGuidance.mouthClosed,
	TEETH_NOT_VISIBLE: captureGuidance.mouthClosed,
	HEAD_TURNED: captureGuidance.headTurned,
	TOO_DARK: captureGuidance.tooDark,
	TOO_BRIGHT: captureGuidance.tooBright,
	TOO_BLURRY: captureGuidance.tooBlurry,
	MOUTH_TOO_SMALL: captureGuidance.mouthTooSmall
};

/**
 * Evaluate one frame. Blocking and warning gates both surface their
 * instruction live; the ready state needs every evaluated condition to
 * pass. `faceChecked` is true only when the detector contributed.
 */
export function evaluateGuidance(obs: FrameObservation): GuidanceResult {
	const gates = obs.faceGates;
	const faceChecked = gates !== null;

	let condition: CaptureCondition | null = null;
	if (faceChecked) {
		const codes = new Set((gates ?? []).map((g) => g.code));
		for (const code of FACE_PRIORITY) {
			if (codes.has(code)) {
				condition = code;
				break;
			}
		}
	}

	if (condition === null) {
		if (obs.dark) condition = 'TOO_DARK';
		else if (obs.bright) condition = 'TOO_BRIGHT';
		else if (obs.blurry) condition = 'TOO_BLURRY';
		else if (!faceChecked) condition = 'CENTER_FACE';
	}

	if (condition === null) {
		return {
			condition: 'READY',
			instruction: captureGuidance.ready,
			ready: true,
			faceChecked
		};
	}

	const instruction =
		condition === 'CENTER_FACE' ? captureGuidance.centerFace : FACE_INSTRUCTION[condition];
	return { condition, instruction, ready: false, faceChecked };
}
