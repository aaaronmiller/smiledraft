/**
 * WP-15 performance measurements (SPEC-201 to SPEC-205).
 *
 * What this VM can measure: time-to-interactive of the start screen
 * (SPEC-203), the core-flow download size (SPEC-204, via
 * `bun run check:bundle`), and a 12 MP export through the real export
 * worker (SPEC-205). Detection timing (SPEC-201) needs the git-ignored
 * model weights, and the 30/60 fps dial bars (SPEC-202) need a real GPU;
 * both are recorded as follow-ups for the owner's hardware. The
 * screen-level dial commit timing lives in screen-render.spec.ts.
 */
import { expect, test, type Page } from '@playwright/test';

test('SPEC-203 the start screen is interactive within 2 seconds', async ({ page }) => {
	const t0 = Date.now();
	await page.goto('/');
	const choose = page.getByRole('button', { name: 'Choose a photo' });
	await expect(choose).toBeVisible();
	await expect(choose).toBeEnabled();
	const ms = Date.now() - t0;
	console.log(`SPEC-203 start-screen interactive: ${ms} ms`);
	expect(ms).toBeLessThan(2000);
});

async function gotoExportHarness(page: Page): Promise<void> {
	await page.goto('/dev/export');
	await expect(page.getByTestId('harness-status')).toHaveText('ready', { timeout: 60_000 });
}

test('SPEC-205 a 12 MP export completes through the real export worker', async ({ page }) => {
	// The 12 MP tiled export is slow under SwiftShader; allow it room.
	test.setTimeout(300_000);
	await gotoExportHarness(page);
	// sqrt(12e6) / 480: the 480 px harness scene scaled to ~12 MP (3466x3466).
	const k = Math.sqrt(12_000_000) / 480;
	const t0 = Date.now();
	const res = (await page.evaluate(
		({ k }) =>
			(
				window as unknown as {
					__export: {
						runPhoto(
							w: number,
							s: number,
							g: number,
							f: string,
							tile?: number,
							scale?: number
						): Promise<{ width: number; height: number; downscaled: boolean }>;
					};
				}
			).__export.runPhoto(0.5, 0.2, 0, 'jpeg', undefined, k),
		{ k }
	)) as { width: number; height: number; downscaled: boolean };
	const ms = Date.now() - t0;
	const mp = ((res.width * res.height) / 1_000_000).toFixed(1);
	console.log(`SPEC-205 export: ${res.width}x${res.height} (${mp} MP) in ${ms} ms`);
	expect(res.width).toBeGreaterThanOrEqual(3400);
	expect(res.height).toBeGreaterThanOrEqual(3400);
	// Regression guard for this VM (2 vCPU, SwiftShader): the 3 s
	// mid-range-laptop bar needs real hardware (WP-15 follow-up). The export
	// must complete and stay far from pathological.
	expect(ms).toBeLessThan(120_000);
});
