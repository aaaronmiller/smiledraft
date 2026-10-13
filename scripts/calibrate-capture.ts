#!/usr/bin/env bun
/**
 * Calibrate the capture-scale frame thresholds (WP-11, SPEC-004).
 *
 * Renders a synthetic face at the capture sample size with ffmpeg, then
 * measures the cheap metrics on the clean, blurred and darkened variants.
 * Prints the numbers the thresholds in src/lib/capture/metrics.ts were
 * picked from. Synthetic fixtures only, never a real photo.
 *
 * (Uses ffmpeg rather than sharp: sharp's pipeline stalls under bun on
 * this VM.)
 */
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { $ } from 'bun';
import { sampleMetrics, SAMPLE_WIDTH } from '../src/lib/capture/metrics.ts';

const FIXTURE = new URL('../tests/fixtures/synthetic-face.png', import.meta.url).pathname;

async function measure(name: string, filter: string): Promise<void> {
	const out = join(tmpdir(), `capture-calib-${name.replace(/\W+/g, '_')}.rgb`);
	await $`ffmpeg -hide_banner -loglevel error -y -i ${FIXTURE} -vf ${`scale=${SAMPLE_WIDTH}:-2,${filter}`} -pix_fmt rgb24 -f rawvideo ${out}`.quiet();
	const raw = readFileSync(out);
	const w = SAMPLE_WIDTH;
	const h = raw.length / (w * 3);
	const rgba = new Uint8ClampedArray(w * h * 4);
	for (let i = 0; i < w * h; i++) {
		rgba[i * 4] = raw[i * 3] as number;
		rgba[i * 4 + 1] = raw[i * 3 + 1] as number;
		rgba[i * 4 + 2] = raw[i * 3 + 2] as number;
		rgba[i * 4 + 3] = 255;
	}
	const m = sampleMetrics({ data: rgba, width: w, height: h } as ImageData, null);
	console.log(
		`${name}: medianLuma=${m.medianLuma.toFixed(1)} saturated=${(m.saturatedFraction * 100).toFixed(2)}% laplacian=${m.laplacian.toFixed(1)}`
	);
}

await measure('clean      ', 'null');
await measure('blur sigma1', 'gblur=sigma=1');
await measure('blur sigma2', 'gblur=sigma=2');
await measure('blur sigma3', 'gblur=sigma=3');
await measure('dark       ', 'eq=brightness=-0.6');
