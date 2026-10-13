/**
 * Segment Web Worker (WP-06, SPEC-011/014/220).
 *
 * Off-UI-thread teeth outline: preprocess -> run weights -> fuse with the
 * WP-05 seed -> soft matte. The UI thread never blocks and no image data
 * leaves the device (SPEC-220): the only network request the worker makes is
 * the same-origin weights fetch in session.ts.
 *
 * Protocol (UI -> worker):
 *   { type: 'init' }
 *   { type: 'segment', id, bitmap, vision }
 * Worker -> UI:
 *   { type: 'ready', provider, modelRevision }
 *   { type: 'result', id, result }
 *   { type: 'error', id?, error }
 *
 * The bitmap is transferred; vision masks are copied (they are small).
 */

import * as ort from 'onnxruntime-web';
import { MODEL_CARD, nearestUpscale, rgbToModelInput, teethFromLogits } from './easyportrait.js';
import { fuseOutlines } from './fusion.js';
import { luminanceFromRgb, softMatte } from './matte.js';
import { tightBox } from './morph.js';
import { loadSession } from './session.js';
import type { SegmentInput, SegmentResult, SegmentTimings, VisionSeed } from './types.js';

interface InitMessage {
	type: 'init';
}

interface SegmentMessage {
	type: 'segment';
	id: string;
	bitmap: ImageBitmap;
	vision: VisionSeed | null;
}

interface ReadyMessage {
	type: 'ready';
	provider: string;
	modelRevision: string;
}

interface ResultMessage {
	type: 'result';
	id: string;
	result: Omit<SegmentResult, 'alpha'> & { alpha: Uint8Array };
}

interface ErrorMessage {
	type: 'error';
	id?: string;
	error: string;
}

function fail(id: string | undefined, error: unknown): void {
	const message: ErrorMessage = {
		type: 'error',
		id,
		error: error instanceof Error ? error.message : String(error)
	};
	self.postMessage(message);
}

/** Read packed RGB triplets from a bitmap at its native resolution. */
function bitmapToRgb(bitmap: ImageBitmap): {
	rgb: Uint8ClampedArray;
	width: number;
	height: number;
} {
	const { width, height } = bitmap;
	const canvas = new OffscreenCanvas(width, height);
	const ctx = canvas.getContext('2d', { willReadFrequently: true });
	if (!ctx) throw new Error('segment worker: no 2d context');
	ctx.drawImage(bitmap, 0, 0);
	const rgba = ctx.getImageData(0, 0, width, height).data;
	bitmap.close();
	// Strip the alpha channel: downstream stages expect RGB triplets.
	const rgb = new Uint8ClampedArray(width * height * 3);
	for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
		rgb[j] = rgba[i] ?? 0;
		rgb[j + 1] = rgba[i + 1] ?? 0;
		rgb[j + 2] = rgba[i + 2] ?? 0;
	}
	return { rgb, width, height };
}

async function runSegment(message: SegmentMessage): Promise<void> {
	const t0 = performance.now();
	const { id, bitmap, vision } = message;
	const width = bitmap.width;
	const height = bitmap.height;

	const tRead = performance.now();
	const { rgb } = bitmapToRgb(bitmap);

	const tPre = performance.now();
	const input = rgbToModelInput(rgb, width, height);
	const tensor = new ort.Tensor('float32', input, [
		1,
		3,
		MODEL_CARD.inputSize,
		MODEL_CARD.inputSize
	]);

	const loaded = await loadSession();
	const tRun = performance.now();
	const feeds: Record<string, ort.Tensor> = {};
	feeds[loaded.inputName] = tensor;
	const output = await loaded.session.run(feeds);
	const logitsTensor = output[loaded.outputName];
	if (!logitsTensor) throw new Error('segment worker: weights produced no output');
	const logits = logitsTensor.data as Float32Array;

	const tPost = performance.now();
	const teeth512 = teethFromLogits(logits);
	const modelMask = nearestUpscale(
		teeth512,
		MODEL_CARD.inputSize,
		MODEL_CARD.inputSize,
		width,
		height
	);

	const tFuse = performance.now();
	const fused = vision
		? fuseOutlines({
				modelMask,
				seedMask: vision.seedMask,
				toothness: vision.toothness,
				openMask: vision.openMask,
				width,
				height
			})
		: fuseOutlines({
				modelMask,
				seedMask: null,
				toothness: null,
				openMask: fullMask(width, height),
				width,
				height
			});

	const tMatte = performance.now();
	const luminance = luminanceFromRgb(rgb, width, height);
	const openForMatte = vision ? vision.openMask : fullMask(width, height);
	const lipForMatte = vision ? vision.lipMask : new Uint8Array(width * height);
	const alpha = softMatte(fused.hard, luminance, openForMatte, lipForMatte, width, height);

	const tEnd = performance.now();
	const timings: SegmentTimings = {
		readMs: tPre - tRead,
		preprocessMs: tRun - tPre,
		runMs: tPost - tRun,
		fuseMs: tMatte - tFuse,
		matteMs: tEnd - tMatte,
		totalMs: tEnd - t0
	};

	const result: ResultMessage = {
		type: 'result',
		id,
		result: {
			alpha,
			width,
			height,
			teethBox: tightBox(alphaToBinary(alpha), width, height),
			source: fused.source,
			confidence: fused.confidence,
			reviewRequired: fused.reviewRequired,
			agreement: fused.agreement,
			modelRevision: loaded.modelRevision,
			provider: loaded.provider,
			timings
		}
	};
	self.postMessage(result, { transfer: [alpha.buffer as ArrayBuffer] });
}

function fullMask(width: number, height: number): Uint8Array {
	return new Uint8Array(width * height).fill(1);
}

function alphaToBinary(alpha: Uint8Array): Uint8Array {
	const out = new Uint8Array(alpha.length);
	for (let i = 0; i < alpha.length; i++) out[i] = (alpha[i] ?? 0) > 0 ? 1 : 0;
	return out;
}

self.onmessage = async (event: MessageEvent<InitMessage | SegmentMessage>): Promise<void> => {
	const message = event.data;
	try {
		if (message.type === 'init') {
			const loaded = await loadSession();
			const ready: ReadyMessage = {
				type: 'ready',
				provider: loaded.provider,
				modelRevision: loaded.modelRevision
			};
			self.postMessage(ready);
			return;
		}
		if (message.type === 'segment') {
			await runSegment(message);
			return;
		}
		fail(undefined, `segment worker: unknown message type ${(message as { type: string }).type}`);
	} catch (error) {
		fail((message as SegmentMessage).id, error);
	}
};

// Re-export the input type so UI code imports from one place.
export type { SegmentInput };
