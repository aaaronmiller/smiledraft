/**
 * Vision pipeline orchestrator (WP-05).
 *
 * Runs imaging-pipeline.md sections 2 -> 3 -> 4 -> 7 -> 8 on the
 * analysis bitmap: face analysis with quality gates, levelled mouth ROI,
 * ROI quality gates, colour seed, arch split, tooth divisions, outline
 * confidence, and the detection-reveal payload.
 *
 * Blocking gates throw VisionBlockedError; warnings are recorded on the
 * result and the pipeline proceeds. Progress callbacks keep the analysing
 * screen alive between stages.
 *
 * SPEC-010, SPEC-012, SPEC-013, SPEC-014, SPEC-015, SPEC-016.
 */

import { reviewPrompt, visionProgressStages } from '$lib/copy/strings';
import {
	assertFullMesh,
	detectFaces,
	extractGeometry,
	faceStageGates,
	initFaceLandmarker,
	type FaceGeometry
} from '$lib/vision/face';
import { roiStageGates } from '$lib/vision/gates';
import { buildRoi, type MouthRoi } from '$lib/vision/roi';
import { colourSeed, teethNotVisible } from '$lib/vision/seed';
import { splitArches } from '$lib/vision/arches';
import { reviewDecision, seedConfidence } from '$lib/vision/confidence';
import { buildReveal } from '$lib/vision/reveal';
import type { QualityGate, VisionProgress, VisionResult, VisionTimings } from '$lib/vision/types';
import { VisionBlockedError } from '$lib/vision/types';

export const MODEL_URL = '/models/face_landmarker.task';
export const WASM_URL = '/vision-wasm';

export interface RunVisionOptions {
	/** Override the .task bundle URL (eval harness). */
	modelUrl?: string;
	/** Override the tasks-vision WASM directory URL (eval harness). */
	wasmUrl?: string;
	/** Force the MediaPipe delegate (eval harness uses CPU). */
	delegate?: 'GPU' | 'CPU';
	/** Original photo width/height in px (for the MOUTH_TOO_SMALL gate). */
	originalW?: number;
	originalH?: number;
	/** Progress updates for the analysing screen. */
	onProgress?: (progress: VisionProgress) => void;
}

const yieldToUI = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function bitmapToCanvas(bitmap: ImageBitmap): HTMLCanvasElement {
	const c = document.createElement('canvas');
	c.width = bitmap.width;
	c.height = bitmap.height;
	const ctx = c.getContext('2d', { willReadFrequently: true });
	if (!ctx) throw new Error('2d canvas context unavailable');
	ctx.drawImage(bitmap, 0, 0);
	return c;
}

function luminanceOf(imageData: ImageData): Float32Array {
	const n = imageData.width * imageData.height;
	const lum = new Float32Array(n);
	const d = imageData.data;
	for (let i = 0; i < n; i++) {
		lum[i] =
			0.2126 * (d[i * 4] as number) +
			0.7152 * (d[i * 4 + 1] as number) +
			0.0722 * (d[i * 4 + 2] as number);
	}
	return lum;
}

function throwIfBlocked(gates: QualityGate[]): void {
	if (gates.some((g) => g.severity === 'block')) throw new VisionBlockedError(gates);
}

/**
 * Run the full vision pipeline on the analysis bitmap.
 * SPEC-010 (face + mouth), SPEC-012 (arches), SPEC-013 (divisions),
 * SPEC-014 (confidence + review), SPEC-015 (gates), SPEC-016 (reveal).
 */
export async function runVision(
	analysis: ImageBitmap,
	options: RunVisionOptions = {}
): Promise<VisionResult> {
	const timings: VisionTimings = {};
	const report = (stage: keyof typeof visionProgressStages, fraction: number): void => {
		options.onProgress?.({ stage: visionProgressStages[stage], fraction });
	};

	let t = performance.now();
	await initFaceLandmarker({
		wasmUrl: options.wasmUrl ?? WASM_URL,
		modelUrl: options.modelUrl ?? MODEL_URL,
		delegate: options.delegate
	});
	timings.initMs = performance.now() - t;

	// Section 2: face analysis.
	report('findingFace', 0.05);
	await yieldToUI();
	t = performance.now();
	const analysisCanvas = bitmapToCanvas(analysis);
	const faces = detectFaces(analysisCanvas);
	timings.faceMs = performance.now() - t;

	const gates: QualityGate[] = [];
	const best = faces[0];
	if (!best) throw new VisionBlockedError(faceStageGates([], null, 0));
	assertFullMesh(best);
	const geometry: FaceGeometry = extractGeometry(best, analysisCanvas.width, analysisCanvas.height);
	const originalW = options.originalW ?? analysisCanvas.width;
	const mouthWOriginalPx = (geometry.mouthW * originalW) / analysisCanvas.width;
	const faceGates = faceStageGates(faces, geometry, mouthWOriginalPx);
	gates.push(...faceGates);
	throwIfBlocked(gates);

	// Section 3: mouth ROI.
	report('levellingMouth', 0.25);
	await yieldToUI();
	t = performance.now();
	const roi: MouthRoi = buildRoi(analysisCanvas, geometry.landmarks);
	timings.roiMs = performance.now() - t;

	const lum = luminanceOf(roi.imageData);
	gates.push(
		...roiStageGates({ lum, rgba: roi.imageData.data, mOpen: roi.mOpen, w: roi.w, h: roi.h })
	);

	// Section 4: colour seed.
	report('findingTeeth', 0.45);
	await yieldToUI();
	t = performance.now();
	const seedRes = colourSeed(roi.imageData, roi.mOpen, roi.mLip, roi.w, roi.h);
	timings.seedMs = performance.now() - t;
	if (teethNotVisible(seedRes.seedFraction)) {
		gates.push({ code: 'TEETH_NOT_VISIBLE', severity: 'block' });
	}
	throwIfBlocked(gates);

	// Section 5.5: seed-only confidence (SPEC-014).
	const outline = seedConfidence(seedRes.seed, seedRes.t, roi.w, roi.h);

	// Sections 7 + 8: arch split and tooth divisions.
	report('splittingArches', 0.65);
	await yieldToUI();
	t = performance.now();
	const midX = roi.toRoi(geometry.mouthCx, geometry.mouthCy)[0];
	const { arch, divisions } = splitArches(
		Float32Array.from(seedRes.seed),
		lum,
		roi.w,
		roi.h,
		midX,
		roi.mouthW,
		seedRes.stats.L_CAV as number,
		roi.mOpen
	);
	timings.archMs = performance.now() - t;

	report('findingDivisions', 0.8);
	await yieldToUI();

	const decision = reviewDecision(outline, divisions.confidence);
	const reviewReason =
		decision.reason === 'outline'
			? reviewPrompt.outlineDetail
			: decision.reason === 'divisions'
				? reviewPrompt.divisionsDetail
				: null;

	// SPEC-016: detection reveal.
	report('finishing', 0.9);
	await yieldToUI();
	t = performance.now();
	const reveal = buildReveal({
		analysis: analysisCanvas,
		geometry,
		roi,
		seed: seedRes.seed,
		arch,
		divisions
	});
	timings.revealMs = performance.now() - t;
	timings.totalMs =
		(timings.faceMs ?? 0) + (timings.roiMs ?? 0) + (timings.seedMs ?? 0) + (timings.archMs ?? 0);

	report('finishing', 1);
	return {
		gates,
		seed: seedRes.seed,
		mOpen: roi.mOpen,
		roiW: roi.w,
		roiH: roi.h,
		roiTransform: roi.transformParams,
		analysisW: analysisCanvas.width,
		analysisH: analysisCanvas.height,
		arches: arch,
		divisions,
		outlineConfidence: outline.confidence,
		needsReview: decision.needsReview,
		reviewReason,
		reveal,
		timings,
		stats: {
			meanLab: seedRes.meanLab,
			gumLab: seedRes.gumLab,
			cavityLab: seedRes.cavityLab,
			seedFraction: seedRes.seedFraction
		}
	};
}
