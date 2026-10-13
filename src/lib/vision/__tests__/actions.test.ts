/**
 * analysePhoto drives analysing -> review | error through the declared
 * machine exits (SPEC-210: the machine itself is untouched) and surfaces
 * the structured result to the stores. SPEC-010/012/013/014/015/016.
 */
// @vitest-environment happy-dom
import { beforeEach, expect, test, vi } from 'vitest';
import { get } from 'svelte/store';

vi.mock('$lib/vision/pipeline', () => ({
	runVision: vi.fn()
}));

import { appState } from '$lib/stores/appState';
import { analysedPhotoId, visionBlocked, visionError, visionResult } from '$lib/stores/vision';
import { analysePhoto } from '$lib/vision/actions';
import { runVision } from '$lib/vision/pipeline';
import { VisionBlockedError } from '$lib/vision/types';
import type { IngestedPhoto } from '$lib/ingest/types';

const mockedRunVision = vi.mocked(runVision);

function fakePhoto(): IngestedPhoto {
	return {
		id: 'photo-1',
		schema: 1,
		createdAt: 0,
		source: 'upload',
		format: 'jpeg',
		width: 1600,
		height: 1200,
		original: new Blob(),
		upright: {} as ImageBitmap,
		analysis: {} as ImageBitmap,
		preview: {} as ImageBitmap,
		mirrored: false,
		colorSpace: 'srgb',
		workingScale: 0.96,
		exifOrientation: 1
	};
}

function fakeResult(): Record<string, unknown> {
	return {
		gates: [],
		seed: new Uint8Array(4),
		mOpen: new Uint8Array(4),
		roiW: 2,
		roiH: 2,
		roiTransform: { cx: 0, cy: 0, roll: 0, scale: 1, size: 2 },
		analysisW: 100,
		analysisH: 100,
		arches: { arches: 'upper', bite: null, gumUpper: null, gumLower: null, midX: 50, mouthW: 90 },
		divisions: { upper: [50], lower: [], confidence: 0.8 },
		outlineConfidence: 0.85,
		needsReview: false,
		reviewReason: null,
		reveal: { stages: [] },
		timings: {},
		stats: {
			meanLab: { l: 70, a: 0, b: 8 },
			gumLab: { l: 45, a: 25, b: 15 },
			cavityLab: { l: 15, a: 5, b: 5 },
			seedFraction: 0.4
		}
	};
}

beforeEach(() => {
	vi.resetAllMocks();
	appState.reset('analysing');
});

test('SPEC-010 analysePhoto success stores the result and goes to review', async () => {
	mockedRunVision.mockResolvedValue(fakeResult() as never);
	await analysePhoto(fakePhoto());
	expect(get(visionResult)?.outlineConfidence).toBe(0.85);
	expect(get(analysedPhotoId)).toBe('photo-1');
	expect(get(appState)).toBe('review');
	expect(mockedRunVision).toHaveBeenCalledTimes(1);
});

test('SPEC-015 analysePhoto surfaces blocking gates and goes to error', async () => {
	mockedRunVision.mockRejectedValue(
		new VisionBlockedError([{ code: 'MOUTH_CLOSED', severity: 'block' }])
	);
	await analysePhoto(fakePhoto());
	expect(get(visionBlocked)).toEqual([{ code: 'MOUTH_CLOSED', severity: 'block' }]);
	expect(get(visionResult)).toBeNull();
	expect(get(appState)).toBe('error');
});

test('analysePhoto maps an unexpected failure to the error state', async () => {
	mockedRunVision.mockRejectedValue(new Error('wasm exploded'));
	await analysePhoto(fakePhoto());
	expect(get(visionError)).toBe('wasm exploded');
	expect(get(visionBlocked)).toBeNull();
	expect(get(appState)).toBe('error');
});

test('SPEC-014 the stored result carries the review flag for low confidence', async () => {
	const low = fakeResult();
	low.needsReview = true;
	low.reviewReason =
		'We are not sure we found your teeth correctly. Take a look before continuing.';
	mockedRunVision.mockResolvedValue(low as never);
	await analysePhoto(fakePhoto());
	expect(get(visionResult)?.needsReview).toBe(true);
	expect(get(visionResult)?.reviewReason).toContain('not sure');
});
