/**
 * Eval harness entry (WP-05, dev-only).
 *
 * Loaded by the temporary harness page that `scripts/eval-vision.ts`
 * generates (never committed, never shipped): it exposes
 * `window.__visionEval.run(imageUrl)` which runs the full vision pipeline
 * on an image and returns a serializable result for the Node-side metric
 * computation (seed IoU vs labels, arch-label accuracy).
 *
 * Everything runs on-device: the model and WASM are same-origin static
 * assets, images are same-origin fixtures.
 */

import { runVision } from '$lib/vision/pipeline';
import { makeToImage, renderAlphaToImage } from '$lib/vision/roi';

export interface HarnessResult {
	ok: boolean;
	error?: string;
	/** Binary seed at analysis resolution, base64 of Uint8. */
	alphaB64: string;
	analysisW: number;
	analysisH: number;
	arches: string;
	divisionsUpper: number;
	divisionsLower: number;
	divisionConfidence: number;
	outlineConfidence: number;
	needsReview: boolean;
	gates: Array<{ code: string; severity: string }>;
	timings: Record<string, number>;
	seedFraction: number;
	delegate: string;
}

function u8ToB64(u8: Uint8Array): string {
	let bin = '';
	const chunk = 8192;
	for (let i = 0; i < u8.length; i += chunk) {
		bin += String.fromCharCode(...u8.subarray(i, i + chunk));
	}
	return btoa(bin);
}

/** Load an image and downscale to the ingest ANALYSIS_EDGE (1536 long edge). */
async function loadBitmap(url: string): Promise<ImageBitmap> {
	const res = await fetch(url);
	const blob = await res.blob();
	const full = await createImageBitmap(blob);
	const longEdge = Math.max(full.width, full.height);
	const scale = Math.min(1, 1536 / longEdge);
	if (scale >= 1) return full;
	const c = document.createElement('canvas');
	c.width = Math.round(full.width * scale);
	c.height = Math.round(full.height * scale);
	const ctx = c.getContext('2d');
	if (!ctx) throw new Error('2d context unavailable');
	ctx.imageSmoothingQuality = 'high';
	ctx.drawImage(full, 0, 0, c.width, c.height);
	full.close();
	return createImageBitmap(c);
}

export async function runEvalImage(imageUrl: string): Promise<HarnessResult> {
	const fail = (error: string): HarnessResult => ({
		ok: false,
		error,
		alphaB64: '',
		analysisW: 0,
		analysisH: 0,
		arches: '',
		divisionsUpper: 0,
		divisionsLower: 0,
		divisionConfidence: 0,
		outlineConfidence: 0,
		needsReview: false,
		gates: [],
		timings: {},
		seedFraction: 0,
		delegate: 'CPU'
	});
	try {
		const bitmap = await loadBitmap(imageUrl);
		const result = await runVision(bitmap, {
			delegate: 'CPU',
			modelUrl: '/models/face_landmarker.task',
			wasmUrl: '/vision-wasm',
			originalW: bitmap.width,
			originalH: bitmap.height
		});

		// Render the ROI seed to analysis resolution for the IoU metric.
		// renderAlphaToImage only needs the transform, not the ROI pixels.
		const toImage = makeToImage(result.roiTransform);
		const alphaCanvas = renderAlphaToImage(Float32Array.from(result.seed), {
			w: result.roiW,
			h: result.roiH,
			toImage,
			analysisW: result.analysisW,
			analysisH: result.analysisH
		});
		const aData = alphaCanvas
			.getContext('2d', { willReadFrequently: true })!
			.getImageData(0, 0, result.analysisW, result.analysisH).data;
		const binary = new Uint8Array(result.analysisW * result.analysisH);
		for (let i = 0; i < binary.length; i++) {
			binary[i] = aData[i * 4]! > 127 ? 1 : 0;
		}
		bitmap.close();

		return {
			ok: true,
			alphaB64: u8ToB64(binary),
			analysisW: result.analysisW,
			analysisH: result.analysisH,
			arches: result.arches.arches,
			divisionsUpper: result.divisions.upper.length,
			divisionsLower: result.divisions.lower.length,
			divisionConfidence: result.divisions.confidence,
			outlineConfidence: result.outlineConfidence,
			needsReview: result.needsReview,
			gates: result.gates.map((g) => ({ code: g.code, severity: g.severity })),
			timings: result.timings,
			seedFraction: result.stats.seedFraction,
			delegate: 'CPU'
		};
	} catch (error) {
		return fail(error instanceof Error ? error.message : String(error));
	}
}

declare global {
	interface Window {
		__visionEval: { run: (imageUrl: string) => Promise<HarnessResult> };
	}
}

window.__visionEval = { run: runEvalImage };
