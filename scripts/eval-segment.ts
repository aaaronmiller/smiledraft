#!/usr/bin/env bun
/**
 * WP-06 eval: weights outline IoU + decode latency (SPEC-011).
 *
 * Runs the pinned EasyPortrait weights (eval/models/easyportrait-fpn-fp-512.onnx,
 * git-ignored) over the synthetic eval faces and reports per-photo IoU against
 * the agent-traced labels plus per-image decode latency. This is the same
 * whole-image metric the WP-00c/WP-00e spikes measured (0.615 on 16 faces,
 * 0.546 on 32), so the number is directly comparable to the baseline.
 *
 * Preprocessing here is the shipped production code path
 * (src/lib/segment/easyportrait.ts: rgbToModelInput -> teethFromLogits),
 * not a re-implementation: the eval measures what ships. IoU uses the same
 * polygon rasterisation as the spike driver (port of run.ts computeIou).
 *
 * Usage:
 *   SEG_EVAL_IMAGES=/path/to/images bun run eval:segment
 * Defaults to ../smiledraft/eval/images (the shared synthetic set; git-ignored,
 * read-only). Writes eval/report-segment.json (no image data, safe to commit).
 *
 * Per decision 0022, IoU is a RELATIVE metric: the report records the number
 * and its delta vs the 0.615 baseline honestly; no absolute bar is chased.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import ort from 'onnxruntime-node';
import sharp from 'sharp';
import {
	MODEL_CARD,
	MODEL_REVISION,
	nearestUpscale,
	rgbToModelInput,
	teethFromLogits
} from '../src/lib/segment/easyportrait.ts';

const ROOT = join(import.meta.dir, '..');
const MODEL_PATH = join(ROOT, 'eval', 'models', MODEL_CARD.fileName);
const IMAGES_DIR =
	process.env['SEG_EVAL_IMAGES'] ?? join(ROOT, '..', 'smiledraft', 'eval', 'images');
const LABELS_DIR = join(ROOT, 'eval', 'labels');
const REPORT_PATH = join(ROOT, 'eval', 'report-segment.json');

interface LabelPolygon {
	points: Array<[number, number]>;
}
interface Label {
	width: number;
	height: number;
	teeth: LabelPolygon[];
}

/** Polygon rasterisation, ported from the WP-00 eval harness (run.ts computeIou). */
function rasterizeLabel(label: Label, width: number, height: number): Uint8Array {
	const mask = new Uint8Array(width * height);
	const sx = width / label.width;
	const sy = height / label.height;
	for (const poly of label.teeth) {
		const pts = poly.points.map(([x, y]) => [x * sx, y * sy] as [number, number]);
		const minY = Math.max(0, Math.floor(Math.min(...pts.map((p) => p[1]))));
		const maxY = Math.min(height - 1, Math.ceil(Math.max(...pts.map((p) => p[1]))));
		const n = pts.length;
		for (let y = minY; y <= maxY; y++) {
			const xs: number[] = [];
			for (let i = 0; i < n; i++) {
				const [x1, y1] = pts[i]!;
				const [x2, y2] = pts[(i + 1) % n]!;
				if ((y1 <= y && y < y2) || (y2 <= y && y < y1)) {
					xs.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
				}
			}
			xs.sort((a, b) => a - b);
			for (let k = 0; k + 1 < xs.length; k += 2) {
				const x0 = Math.max(0, Math.ceil(xs[k]!));
				const x1 = Math.min(width - 1, Math.floor(xs[k + 1]!));
				for (let x = x0; x <= x1; x++) mask[y * width + x] = 1;
			}
		}
	}
	return mask;
}

function iouMasks(a: Uint8Array, b: Uint8Array): number {
	let inter = 0;
	let union = 0;
	for (let i = 0; i < a.length; i++) {
		const pa = (a[i] ?? 0) > 0;
		const pb = (b[i] ?? 0) > 0;
		if (pa && pb) inter++;
		if (pa || pb) union++;
	}
	return union === 0 ? 0 : inter / union;
}

interface PhotoResult {
	image: string;
	ok: boolean;
	iou: number | null;
	teethPx: number;
	timings: { decodeMs: number; preprocessMs: number; inferMs: number; postMs: number };
	error?: string;
}

async function main(): Promise<void> {
	if (!existsSync(MODEL_PATH)) {
		console.error(`eval-segment: weights not found at ${MODEL_PATH}`);
		console.error(
			'Copy eval/models/easyportrait-fpn-fp-512.onnx from the spike tree (git-ignored).'
		);
		process.exit(1);
	}
	if (!existsSync(IMAGES_DIR)) {
		console.error(`eval-segment: images not found at ${IMAGES_DIR} (set SEG_EVAL_IMAGES)`);
		process.exit(1);
	}

	const session = await ort.InferenceSession.create(MODEL_PATH, { executionProviders: ['cpu'] });
	const inputName = session.inputNames[0]!;
	const outputName = session.outputNames[0]!;
	console.log(`weights: ${MODEL_CARD.fileName} (${MODEL_REVISION})`);

	const images = readdirSync(IMAGES_DIR)
		.filter((f) => f.endsWith('.jpg'))
		.sort();
	console.log(`${images.length} images from ${IMAGES_DIR}`);

	const results: PhotoResult[] = [];
	for (const image of images) {
		const tDecode0 = performance.now();
		try {
			const { data, info } = await sharp(join(IMAGES_DIR, image))
				.removeAlpha()
				.raw()
				.toBuffer({ resolveWithObject: true });
			const tPre0 = performance.now();
			const input = rgbToModelInput(data, info.width, info.height);
			const tensor = new ort.Tensor('float32', input, [
				1,
				3,
				MODEL_CARD.inputSize,
				MODEL_CARD.inputSize
			]);
			const tInfer0 = performance.now();
			const output = await session.run({ [inputName]: tensor });
			const logits = (output[outputName] as ort.Tensor).data as Float32Array;
			const tPost0 = performance.now();
			const teeth512 = teethFromLogits(logits);
			const full = nearestUpscale(
				teeth512,
				MODEL_CARD.inputSize,
				MODEL_CARD.inputSize,
				info.width,
				info.height
			);
			const teethPx = full.reduce((acc, v) => acc + v, 0);
			const tPost1 = performance.now();

			let iou: number | null = null;
			const labelPath = join(LABELS_DIR, image.replace(/\.jpg$/, '.json'));
			if (existsSync(labelPath)) {
				const label = JSON.parse(readFileSync(labelPath, 'utf8')) as Label;
				if (label.width !== info.width || label.height !== info.height) {
					throw new Error(`label/image size mismatch for ${image}`);
				}
				iou = iouMasks(full, rasterizeLabel(label, info.width, info.height));
			}
			results.push({
				image,
				ok: true,
				iou,
				teethPx,
				timings: {
					decodeMs: tPre0 - tDecode0,
					preprocessMs: tInfer0 - tPre0,
					inferMs: tPost0 - tInfer0,
					postMs: tPost1 - tPost0
				}
			});
			console.log(
				`  ${image}: iou=${iou === null ? 'n/a' : iou.toFixed(3)} teethPx=${teethPx} infer=${(tPost0 - tInfer0).toFixed(0)}ms`
			);
		} catch (error) {
			results.push({
				image,
				ok: false,
				iou: null,
				teethPx: 0,
				timings: { decodeMs: 0, preprocessMs: 0, inferMs: 0, postMs: 0 },
				error: error instanceof Error ? error.message : String(error)
			});
			console.log(`  ${image}: FAILED ${error instanceof Error ? error.message : String(error)}`);
		}
	}

	const ious = results.filter((r) => r.iou !== null).map((r) => r.iou as number);
	const meanIou = ious.length ? ious.reduce((a, b) => a + b, 0) / ious.length : null;
	const inferTimes = results.filter((r) => r.ok).map((r) => r.timings.inferMs);
	const meanInfer = inferTimes.length
		? inferTimes.reduce((a, b) => a + b, 0) / inferTimes.length
		: null;

	const report = {
		generatedAt: new Date().toISOString(),
		wp: 'WP-06',
		clause: 'SPEC-011',
		modelRevision: MODEL_REVISION,
		imagesDir: IMAGES_DIR,
		photoCount: results.length,
		labelledCount: ious.length,
		meanIou,
		baselineMeanIou16: MODEL_CARD.spikeMeanIou16,
		deltaVsBaseline16: meanIou === null ? null : meanIou - MODEL_CARD.spikeMeanIou16,
		meanInferMs: meanInfer,
		note: 'Relative metric per decision 0022. Labels are agent-traced (self-consistency signal, not accuracy). Whole-image weights path; fusion with the WP-05 seed is not in this number (WP-05 in progress).',
		photos: results
	};
	mkdirSync(join(ROOT, 'eval'), { recursive: true });
	writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2) + '\n');
	console.log(`\nmean IoU: ${meanIou === null ? 'n/a' : meanIou.toFixed(4)} (n=${ious.length})`);
	console.log(
		`delta vs 0.615 baseline: ${report.deltaVsBaseline16 === null ? 'n/a' : (report.deltaVsBaseline16 >= 0 ? '+' : '') + report.deltaVsBaseline16.toFixed(4)}`
	);
	console.log(
		`mean decode latency: ${meanInfer === null ? 'n/a' : meanInfer.toFixed(0)} ms/image (CPU, onnxruntime-node)`
	);
	console.log(`report: ${REPORT_PATH}`);
}

await main();
