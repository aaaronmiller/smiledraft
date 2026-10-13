/**
 * WP-07 renderer: automated verification of the imaging clauses against
 * the deterministic analytic scene on /dev/render (SPEC-030, 031, 032,
 * 033, 034, 037, 040, 103, 202). The scene is synthetic; no photos,
 * no models, no network.
 */
import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
	await page.goto('/dev/render');
	await page.waitForFunction(
		() => (window as unknown as { __render?: { ready: boolean } }).__render?.ready === true,
		null,
		{
			timeout: 30000
		}
	);
});

/** Call a window.__render hook inside the page (functions do not survive evaluate serialization). */
function call<R>(page: Page, fn: string, ...args: unknown[]): Promise<R> {
	return page.evaluate(
		({ fn, args }) => {
			const R = (window as unknown as { __render: Record<string, (...a: unknown[]) => unknown> })
				.__render;
			return R[fn]?.(...args) as R;
		},
		{ fn, args }
	);
}

test('SPEC-030 neutral render is pixel-identical to the source', async ({ page }) => {
	await call(page, 'render', 0, 0, 0);
	expect(await call<number>(page, 'outputDiffVsSource')).toBe(0);
});

test('SPEC-031 outside-mouth difference is zero at every dial extreme', async ({ page }) => {
	const extremes: Array<[number, number, number]> = [
		[1, 0, 0],
		[-1, 0, 0],
		[0, 1, 0],
		[0, -1, 0],
		[0, 0, 1],
		[0, 0, -1],
		[1, 1, 1],
		[-1, -1, -1]
	];
	for (const [w, s, g] of extremes) {
		await call(page, 'render', w, s, g);
		expect(await call<number>(page, 'diffOutsideMouth')).toBe(0);
	}
});

test('SPEC-031 whiteness brightens teeth and leaves the lips alone', async ({ page }) => {
	await call(page, 'render', 0, 0, 0);
	const before = await call<{ L: number; a: number; b: number }>(page, 'meanTeethLab');
	await call(page, 'render', 1, 0, 0);
	const after = await call<{ L: number; a: number; b: number }>(page, 'meanTeethLab');
	// Teeth move toward the SPEC-010 target (L 88, b 4): L rises, b falls.
	expect(after.L).toBeGreaterThan(before.L + 5);
	expect(after.b).toBeLessThan(before.b - 2);
	await call(page, 'render', -1, 0, 0);
	const darker = await call<{ L: number; a: number; b: number }>(page, 'meanTeethLab');
	expect(darker.L).toBeLessThan(before.L - 2);
});

test('SPEC-032 no tooth leaves the mouth opening at max size', async ({ page }) => {
	await call(page, 'render', 0, 1, 0);
	// The outside-mouth guard (dilated by 2 for the soft edge) proves no
	// tooth is drawn outside the opening at the largest size.
	expect(await call<number>(page, 'diffOutsideMouth')).toBe(0);
});

test('SPEC-033 spacing opens and closes the gaps', async ({ page }) => {
	await call(page, 'render', 0, 0, 0);
	const neutral = await call<number>(page, 'gapArea');
	await call(page, 'render', 0, 0, 1);
	const open = await call<number>(page, 'gapArea');
	await call(page, 'render', 0, 0, -1);
	const closed = await call<number>(page, 'gapArea');
	expect(open).toBeGreaterThan(neutral);
	expect(closed).toBeLessThan(neutral);
});

test('SPEC-034 repeated renders are deterministic', async ({ page }) => {
	await call(page, 'render', 0.37, -0.62, 0.81);
	const first = await call<number[]>(page, 'output').then((a) => Array.from(a));
	await call(page, 'render', 0.37, -0.62, 0.81);
	const second = await call<number[]>(page, 'output').then((a) => Array.from(a));
	expect(second).toEqual(first);
});

test('SPEC-040 drawSource shows the source image', async ({ page }) => {
	const drawn = await call<number[]>(page, 'drawSource').then((a) => Array.from(a));
	const src = await call<number[]>(page, 'source').then((a) => Array.from(a));
	expect(drawn).toEqual(src);
});

test('SPEC-202 a frame renders in under 16 ms', async ({ page }) => {
	// Warm up, then take the median of 20 extreme frames.
	for (let k = 0; k < 5; k++) await call(page, 'render', 1, 1, 1);
	const times: number[] = [];
	for (let k = 0; k < 20; k++) {
		const t = await call<{ totalMs: number }>(page, 'render', 1, 1, 1);
		times.push(t.totalMs);
	}
	times.sort((a, b) => a - b);
	expect(times[10]).toBeLessThan(16);
});
