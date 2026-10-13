/**
 * SPEC-011/014/220: the segment worker runs end to end in a real browser.
 * The Playwright harness page (/selftest-segment) draws a synthetic
 * mouth-like image (no photos), runs the worker pipeline, and renders the
 * result as JSON. This test asserts the result shape, the pinned weights
 * revision, the SPEC-014 review flag on the uncorroborated path, and that no
 * request leaves the device (SPEC-220: weights are fetched same-origin).
 *
 * Chromium only: the worker + WASM path is what ships on phones; Firefox and
 * WebKit runs are covered by the shared privacy spec on the start screen.
 */
import { expect, test } from '@playwright/test';

test('SPEC-011 the segment worker produces an outline in the browser', async ({
	page,
	browserName
}) => {
	test.skip(
		browserName !== 'chromium',
		'worker path verified on Chromium; other browsers covered by unit tests'
	);
	// Cold start downloads ~114 MB of weights and warms the WASM runtime;
	// generous timeout on this path only.
	test.setTimeout(240_000);
	const offDevice: string[] = [];
	await page.route('**/*', (route) => {
		const url = new URL(route.request().url());
		if (url.origin !== 'http://127.0.0.1:5184') offDevice.push(route.request().url());
		return route.continue();
	});

	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));

	await page.goto('/selftest-segment');
	const pre = page.getByTestId('segment-selftest');
	await expect
		.poll(async () => pre.textContent(), { timeout: 180_000 })
		.not.toContain('"status":"running"');

	const raw = (await pre.textContent()) ?? '';
	const result = JSON.parse(raw) as Record<string, unknown>;
	expect(result['status']).toBe('ok');
	// Pinned weights revision (decision: model pin recorded in the ledger).
	expect(result['modelRevision']).toBe('easyportrait-fpn-fp-512@cc5e9ce1');
	// Execution provider is the probed one (webgpu preferred, wasm fallback).
	expect(['webgpu', 'wasm']).toContain(result['provider']);
	// Outline present at the synthetic image resolution.
	expect(result['width']).toBe(320);
	expect(result['height']).toBe(240);
	expect(result['alphaLength']).toBe(320 * 240);
	// SPEC-014: no seed on this path, so review is always requested.
	expect(result['source']).toBe('weights-only');
	expect(result['reviewRequired']).toBe(true);
	expect(result['agreement']).toBeNull();
	const confidence = result['confidence'] as number;
	// The synthetic cartoon may yield an empty outline (confidence 0 is the
	// honest signal for "nothing found"); the contract is the 0..1 range.
	expect(confidence).toBeGreaterThanOrEqual(0);
	expect(confidence).toBeLessThanOrEqual(1);
	// Timings recorded per image.
	const timings = result['timings'] as Record<string, number>;
	expect(timings['totalMs']).toBeGreaterThan(0);
	expect(timings['runMs']).toBeGreaterThan(0);
	// SPEC-220: nothing left the device.
	expect(offDevice).toEqual([]);
	expect(errors).toEqual([]);
});
