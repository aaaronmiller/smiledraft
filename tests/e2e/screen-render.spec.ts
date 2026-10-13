/**
 * WP-15 hardening: screen-level render assertions on the REAL AdjustScreen
 * (coordinator merge watch item, decision 0099 follow-up).
 *
 * The /dev/render e2e drives the renderer directly through window.__render
 * and never caught the WP-09 pre-merge canvas-context bug (the Renderer took
 * the WebGL2 context on the stage canvas, so 2D compositing silently no-op'd
 * and the stage never repainted). These tests drive the real AdjustScreen
 * mounted by the /dev/compare bench through a real dial change and assert
 * the stage canvas pixels actually update, then round-trip back to neutral.
 *
 * SPEC-034 (every dial change is visible immediately), SPEC-202
 * (screen-level dial commit timing), SPEC-210 (a visible next step after the
 * change). Synthetic scene only; no photos, no models, no network.
 */
import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
	await page.goto('/dev/compare');
	await page.waitForFunction(
		() => (window as unknown as { __compare?: { ready: boolean } }).__compare?.ready === true,
		null,
		{ timeout: 60000 }
	);
});

function call<R>(page: Page, fn: string): Promise<R> {
	return page.evaluate(
		({ fn }) => {
			const hooks = (window as unknown as { __compare: Record<string, () => unknown> }).__compare;
			return hooks[fn]?.() as R;
		},
		{ fn }
	);
}

async function setWhiteness(page: Page, key: 'End' | 'Home'): Promise<void> {
	const whiteness = page.getByRole('slider', { name: 'Whiteness' });
	await whiteness.focus();
	await page.keyboard.press(key);
	// Wait until the stage matches the independently recomputed edit: the
	// real screen's render effect has committed.
	await page.waitForFunction(
		() =>
			(
				window as unknown as { __compare: { stageDiffVsEdited(): number } }
			).__compare.stageDiffVsEdited() === 0,
		null,
		{ timeout: 15000 }
	);
}

test('SPEC-034 a dial change on the real AdjustScreen repaints the stage canvas', async ({
	page
}) => {
	const neutral = await call<number>(page, 'stageChecksum');
	expect(await call<number>(page, 'stageDiffVsSource')).toBe(0);

	await setWhiteness(page, 'End');
	const edited = await call<number>(page, 'stageChecksum');
	// The bug this guards: compositing silently no-op'd, so the stage never
	// changed. If the pixels do not move, the render path is broken.
	expect(edited).not.toBe(neutral);
	expect(await call<number>(page, 'stageDiffVsSource')).toBeGreaterThan(0);

	// Round trip: back to neutral restores the exact neutral stage.
	await setWhiteness(page, 'Home');
	expect(await call<number>(page, 'stageChecksum')).toBe(neutral);
	expect(await call<number>(page, 'stageDiffVsSource')).toBe(0);
});

test('SPEC-210 after a dial change the screen still offers a next step', async ({ page }) => {
	await setWhiteness(page, 'End');
	// Undo, redo and reset stay visible and enabled; the dials stay operable.
	await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Undo' })).toBeEnabled();
	await expect(page.getByRole('button', { name: 'Reset dials' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Reset dials' })).toBeEnabled();
	await expect(page.getByRole('slider', { name: 'Whiteness' })).toBeEnabled();
});

test('SPEC-202 screen-level dial commits stay interactive on the real AdjustScreen', async ({
	page
}) => {
	// Five 10% steps on the real slider; time each real-screen render
	// commit as the delay from the keypress until the stage canvas pixels
	// actually change (cheap checksum poll, so the measurement is the
	// commit latency, not the poll cost). This VM's SwiftShader is not a
	// laptop GPU, so the bar here is a regression guard: commits must stay
	// comfortably interactive. The 60 fps laptop / 30 fps phone bars need
	// real hardware (recorded as a WP-15 follow-up).
	const whiteness = page.getByRole('slider', { name: 'Whiteness' });
	await whiteness.focus();
	const stepMs: number[] = [];
	for (let i = 0; i < 5; i++) {
		const before = await call<number>(page, 'stageChecksum');
		const t0 = Date.now();
		await page.keyboard.press('PageUp'); // +10%
		await page.waitForFunction(
			(prev) =>
				(
					window as unknown as {
						__compare: { stageChecksum(): number };
					}
				).__compare.stageChecksum() !== prev,
			before,
			{ timeout: 15000 }
		);
		stepMs.push(Date.now() - t0);
	}
	stepMs.sort((a, b) => a - b);
	const median = stepMs[Math.floor(stepMs.length / 2)]!;
	console.log(`SPEC-202 screen-level dial commit latencies (ms): ${stepMs.join(', ')}`);
	// Regression guard only: on this VM the commit is dominated by
	// SwiftShader's software gl.readPixels (~0.7-1 s of the ~1 s total for a
	// 768 px render target); on a real GPU the same readback is a few ms.
	// The 60 fps laptop / 30 fps phone bars need real hardware (WP-15
	// follow-up recorded in the ledger).
	expect(median).toBeLessThan(2500);
});
