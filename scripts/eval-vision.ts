#!/usr/bin/env bun
/**
 * WP-05 vision eval (SPEC-010/012/013/014/015).
 *
 * Runs the real vision pipeline (MediaPipe Face Landmarker on CPU, colour
 * seed, arch split, divisions) in headless Chromium over the 32-face
 * synthetic eval set and writes eval/report-wp05.json with:
 * - seed IoU vs the agent-traced labels (relative metric per decision 0022)
 * - arch-label accuracy (SPEC-012: bar is 95%)
 * - quality-gate pass/block rates and per-gate counts
 * - per-stage timings
 *
 * The harness page is generated into static/ and deleted afterwards; it
 * is never committed or shipped. Images, labels and the model are
 * git-ignored fixtures. Held-out evals are never touched.
 *
 * Run: bun scripts/eval-vision.ts
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { spawn, type Subprocess } from 'bun';
import { chromium } from '@playwright/test';

const PORT = 5176;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const HARNESS_PAGE = 'static/__vision_eval.html';
const IMAGE_COUNT = 32;

interface Label {
	image: string;
	width: number;
	height: number;
	teeth: Array<{ arch: string; points: Array<[number, number]> }>;
}

interface PerPhoto {
	image: string;
	ok: boolean;
	error?: string;
	iou: number | null;
	expectedArches: string[];
	predictedArches: string | null;
	archCorrect: boolean | null;
	divisionsUpper: number;
	divisionsLower: number;
	outlineConfidence: number;
	needsReview: boolean;
	gates: Array<{ code: string; severity: string }>;
	timings: Record<string, number>;
	seedFraction: number;
}

function b64ToU8(b64: string): Uint8Array {
	return new Uint8Array(Buffer.from(b64, 'base64'));
}

/** Rasterize label polygons at analysis resolution; IoU vs the binary seed. */
function computeIou(alpha: Uint8Array, aw: number, ah: number, label: Label): number {
	const sx = aw / label.width;
	const sy = ah / label.height;
	const mask = new Uint8Array(aw * ah);
	for (const t of label.teeth) {
		const pts = t.points.map(([x, y]) => [x * sx, y * sy] as [number, number]);
		let minY = ah;
		let maxY = 0;
		for (const [, y] of pts) {
			if (y < minY) minY = y;
			if (y > maxY) maxY = y;
		}
		minY = Math.max(0, Math.floor(minY));
		maxY = Math.min(ah - 1, Math.ceil(maxY));
		const n = pts.length;
		for (let y = minY; y <= maxY; y++) {
			const xs: number[] = [];
			for (let i = 0; i < n; i++) {
				const [x1, y1] = pts[i] as [number, number];
				const [x2, y2] = pts[(i + 1) % n] as [number, number];
				if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) {
					xs.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
				}
			}
			xs.sort((a, b) => a - b);
			for (let k = 0; k + 1 < xs.length; k += 2) {
				const x0 = Math.max(0, Math.ceil(xs[k] as number));
				const x1 = Math.min(aw - 1, Math.floor(xs[k + 1] as number));
				for (let x = x0; x <= x1; x++) mask[y * aw + x] = 1;
			}
		}
	}
	let inter = 0;
	let union = 0;
	for (let i = 0; i < mask.length; i++) {
		const p = alpha[i] as number;
		const l = mask[i] as number;
		if (p && l) inter++;
		if (p || l) union++;
	}
	return union ? inter / union : 0;
}

async function waitForServer(url: string, timeoutMs: number): Promise<void> {
	const start = Date.now();
	while (Date.now() - start < timeoutMs) {
		try {
			const res = await fetch(url);
			if (res.ok) return;
		} catch {
			// not up yet
		}
		await new Promise((r) => setTimeout(r, 500));
	}
	throw new Error(`dev server did not come up at ${url}`);
}

async function main(): Promise<void> {
	// 1. Generate the temporary harness page.
	const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>vision eval harness</title></head>
<body><script type="module" src="/src/lib/vision/eval-harness.ts"></script></body></html>`;
	writeFileSync(HARNESS_PAGE, html);

	// 2. Start the dev server on the WP-05 port.
	console.log('starting dev server…');
	const server: Subprocess = spawn(
		['bun', 'run', 'dev', '--', '--port', String(PORT), '--host', '127.0.0.1'],
		{
			stdout: 'ignore',
			stderr: 'ignore'
		}
	);
	let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null;
	try {
		await waitForServer(`${ORIGIN}/__vision_eval.html`, 60_000);
		console.log('dev server up');

		browser = await chromium.launch();
		const page = await browser.newPage();
		const failed: string[] = [];
		page.on('pageerror', (e) => failed.push(String(e)));
		await page.goto(`${ORIGIN}/__vision_eval.html`);
		await page.waitForFunction(
			() => (window as unknown as { __visionEval?: unknown }).__visionEval !== undefined,
			null,
			{ timeout: 60_000 }
		);
		console.log('harness loaded');

		const perPhoto: PerPhoto[] = [];
		for (let n = 1; n <= IMAGE_COUNT; n++) {
			const name = `synthetic-${String(n).padStart(2, '0')}.jpg`;
			const labelPath = join('eval', 'labels', name.replace('.jpg', '.json'));
			if (!existsSync(labelPath)) {
				console.log(`skip ${name}: no label`);
				continue;
			}
			const label = JSON.parse(readFileSync(labelPath, 'utf8')) as Label;
			const expectedArches = [...new Set(label.teeth.map((t) => t.arch))].sort();
			console.log(`[${n}/${IMAGE_COUNT}] ${name}…`);
			const res = (await page.evaluate(async (imageUrl: string) => {
				const h = (
					window as unknown as {
						__visionEval: { run: (u: string) => Promise<Record<string, unknown>> };
					}
				).__visionEval;
				return h.run(imageUrl);
			}, `/eval-images/${name}`)) as {
				ok: boolean;
				error?: string;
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
			};
			if (!res.ok) {
				perPhoto.push({
					image: name,
					ok: false,
					error: res.error,
					iou: null,
					expectedArches,
					predictedArches: null,
					archCorrect: null,
					divisionsUpper: 0,
					divisionsLower: 0,
					outlineConfidence: 0,
					needsReview: false,
					gates: res.gates,
					timings: res.timings,
					seedFraction: 0
				});
				continue;
			}
			const alpha = b64ToU8(res.alphaB64);
			const iou = computeIou(alpha, res.analysisW, res.analysisH, label);
			const predicted = res.arches === 'both' ? ['lower', 'upper'] : [res.arches];
			perPhoto.push({
				image: name,
				ok: true,
				iou,
				expectedArches,
				predictedArches: res.arches,
				archCorrect: JSON.stringify(predicted.sort()) === JSON.stringify(expectedArches),
				divisionsUpper: res.divisionsUpper,
				divisionsLower: res.divisionsLower,
				outlineConfidence: res.outlineConfidence,
				needsReview: res.needsReview,
				gates: res.gates,
				timings: res.timings,
				seedFraction: res.seedFraction
			});
			console.log(
				`  iou=${iou.toFixed(4)} arches=${res.arches} (expected ${expectedArches.join('+')}) ` +
					`divs=${res.divisionsUpper}/${res.divisionsLower} conf=${res.outlineConfidence.toFixed(3)} ` +
					`gates=[${res.gates.map((g) => g.code + ':' + g.severity).join(',')}]`
			);
		}

		const measured = perPhoto.filter((p) => p.ok && p.iou !== null);
		const ious = measured.map((p) => p.iou as number);
		const mean = (xs: number[]): number =>
			xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
		const old16 = measured.filter((p) => Number(p.image.match(/(\d+)/)?.[1]) <= 16);
		const archMeasured = measured.filter((p) => p.archCorrect !== null);
		const archAcc =
			archMeasured.filter((p) => p.archCorrect).length / Math.max(1, archMeasured.length);
		const gateCounts: Record<string, number> = {};
		for (const p of perPhoto) {
			for (const g of p.gates) {
				const k = `${g.code}:${g.severity}`;
				gateCounts[k] = (gateCounts[k] ?? 0) + 1;
			}
		}
		const timingKeys = ['faceMs', 'roiMs', 'seedMs', 'archMs', 'revealMs', 'totalMs'];
		const meanTimings: Record<string, number> = {};
		for (const k of timingKeys) {
			meanTimings[k] = mean(measured.map((p) => p.timings[k] ?? 0));
		}

		const report = {
			generatedAt: new Date().toISOString(),
			wp: 'WP-05',
			delegate: 'CPU (no GPU on this VM)',
			note: 'IoU is a RELATIVE metric per decision 0022. Labels are agent-traced (self-consistency signal, not real-world accuracy).',
			nPhotos: perPhoto.length,
			nMeasured: measured.length,
			meanSeedIou32: mean(ious),
			meanSeedIou16: mean(old16.map((p) => p.iou as number)),
			baselines: {
				seedOnlyWp00_16: 0.385,
				easyPortrait_16: 0.615,
				easyPortrait_32: 0.546,
				easyPortraitFinetuned_16: 0.6312,
				interAnnotator_8: 0.462
			},
			archLabelAccuracy: archAcc,
			archBar: 0.95,
			blocked: perPhoto.filter((p) => !p.ok).length,
			needsReview: measured.filter((p) => p.needsReview).length,
			gateCounts,
			meanTimingsMs: meanTimings,
			perPhoto
		};
		mkdirSync('eval', { recursive: true });
		writeFileSync('eval/report-wp05.json', JSON.stringify(report, null, 2) + '\n');
		console.log(`\nwrote eval/report-wp05.json`);
		console.log(`mean seed IoU (32): ${report.meanSeedIou32.toFixed(4)}`);
		console.log(`mean seed IoU (16): ${report.meanSeedIou16.toFixed(4)}`);
		console.log(`arch accuracy: ${(archAcc * 100).toFixed(1)}% (bar 95%)`);
		console.log(`blocked: ${report.blocked}, needsReview: ${report.needsReview}`);
	} finally {
		if (browser) await browser.close();
		server.kill();
		if (existsSync(HARNESS_PAGE)) rmSync(HARNESS_PAGE);
		console.log('cleaned up harness page and dev server');
	}
}

main().catch((e) => {
	console.error(e);
	process.exit(1);
});
