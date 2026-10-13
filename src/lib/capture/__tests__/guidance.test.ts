/**
 * WP-11 guidance rule engine tests. Every test names its SPEC clause.
 * SPEC-004: one plain-language instruction at a time; a ready state when
 * all evaluated conditions pass.
 */
import { describe, expect, test } from 'vitest';
import { evaluateGuidance } from '$lib/capture/guidance';
import { captureGuidance } from '$lib/copy/strings';
import type { FrameObservation } from '$lib/capture/types';
import type { QualityGate } from '$lib/vision/types';

function obs(partial: Partial<FrameObservation> = {}): FrameObservation {
	return { faceGates: null, dark: false, bright: false, blurry: false, ...partial };
}

function gate(code: QualityGate['code']): QualityGate {
	return { code, severity: 'block' };
}

describe('SPEC-004 live guidance rules', () => {
	test('SPEC-004 no face produces the move-into-frame instruction', () => {
		const result = evaluateGuidance(obs({ faceGates: [gate('NO_FACE')] }));
		expect(result.ready).toBe(false);
		expect(result.instruction).toBe(captureGuidance.noFace);
		expect(result.faceChecked).toBe(true);
	});

	test('SPEC-004 a turned head produces the face-forward instruction', () => {
		const result = evaluateGuidance(obs({ faceGates: [gate('HEAD_TURNED')] }));
		expect(result.instruction).toBe(captureGuidance.headTurned);
	});

	test('SPEC-004 a closed mouth asks for a smile with visible teeth', () => {
		const result = evaluateGuidance(obs({ faceGates: [gate('MOUTH_CLOSED')] }));
		expect(result.instruction).toBe(captureGuidance.mouthClosed);
	});

	test('SPEC-004 a small mouth asks the user to move closer', () => {
		const result = evaluateGuidance(obs({ faceGates: [gate('MOUTH_TOO_SMALL')] }));
		expect(result.instruction).toBe(captureGuidance.mouthTooSmall);
	});

	test('SPEC-004 multiple faces ask for a single face in the frame', () => {
		const result = evaluateGuidance(
			obs({ faceGates: [{ code: 'MULTIPLE_FACES', severity: 'warn' }] })
		);
		expect(result.instruction).toBe(captureGuidance.multipleFaces);
	});

	test('SPEC-004 darkness produces the brighter-light instruction', () => {
		const result = evaluateGuidance(obs({ faceGates: [], dark: true }));
		expect(result.instruction).toBe(captureGuidance.tooDark);
	});

	test('SPEC-004 harsh light produces the move-out-of-light instruction', () => {
		const result = evaluateGuidance(obs({ faceGates: [], bright: true }));
		expect(result.instruction).toBe(captureGuidance.tooBright);
	});

	test('SPEC-004 blur produces the hold-still instruction', () => {
		const result = evaluateGuidance(obs({ faceGates: [], blurry: true }));
		expect(result.instruction).toBe(captureGuidance.tooBlurry);
	});

	test('SPEC-004 only one instruction is given: face conditions outrank light', () => {
		const result = evaluateGuidance(obs({ faceGates: [gate('HEAD_TURNED')], dark: true }));
		expect(result.instruction).toBe(captureGuidance.headTurned);
	});

	test('SPEC-004 only one instruction is given: no-face outranks a turned head', () => {
		const result = evaluateGuidance(obs({ faceGates: [gate('NO_FACE'), gate('HEAD_TURNED')] }));
		expect(result.instruction).toBe(captureGuidance.noFace);
	});

	test('SPEC-004 all conditions pass produces the ready state', () => {
		const result = evaluateGuidance(obs({ faceGates: [] }));
		expect(result.ready).toBe(true);
		expect(result.condition).toBe('READY');
		expect(result.instruction).toBe(captureGuidance.ready);
	});

	test('SPEC-004 without the detector the neutral framing prompt shows', () => {
		const result = evaluateGuidance(obs({ faceGates: null }));
		expect(result.ready).toBe(false);
		expect(result.faceChecked).toBe(false);
		expect(result.instruction).toBe(captureGuidance.centerFace);
	});

	test('SPEC-004 without the detector, cheap failures still surface', () => {
		const result = evaluateGuidance(obs({ faceGates: null, blurry: true }));
		expect(result.instruction).toBe(captureGuidance.tooBlurry);
	});
});
