/**
 * WP-09 compare, variants and history (SPEC-038, SPEC-040, SPEC-041,
 * SPEC-042), driven end to end on the /dev/compare bench: the
 * deterministic analytic teeth scene with the real WebGL2 renderer and
 * the real AdjustScreen. Synthetic scene only; no photos, no network.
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

/** Call a window.__compare hook inside the page. */
function call<R>(page: Page, fn: string, ...args: unknown[]): Promise<R> {
	return page.evaluate(
		({ fn, args }) => {
			const hooks = (
				window as unknown as { __compare: Record<string, (...a: unknown[]) => unknown> }
			).__compare;
			return hooks[fn]?.(...args) as R;
		},
		{ fn, args }
	);
}

const stageDiffVsSource = (page: Page) => call<number>(page, 'stageDiffVsSource');

async function setWhitenessMax(page: Page): Promise<void> {
	const whiteness = page.getByRole('slider', { name: 'Whiteness' });
	await whiteness.focus();
	await page.keyboard.press('End');
	await expect(whiteness).toHaveAttribute('aria-valuenow', '100');
	// The edit must actually differ from the original for compare tests.
	await page.waitForFunction(
		() =>
			(
				window as unknown as { __compare: { stageDiffVsEdited(): number } }
			).__compare.stageDiffVsEdited() === 0,
		null,
		{ timeout: 15000 }
	);
	expect(await stageDiffVsSource(page)).toBeGreaterThan(0);
}

test('SPEC-040 split view shows original left and edited right of a draggable divider', async ({
	page
}) => {
	await setWhitenessMax(page);

	await page.getByTestId('split-toggle').click();
	const divider = page.getByTestId('split-divider');
	await expect(divider).toBeVisible();
	await expect(divider).toHaveAttribute('aria-valuenow', '50');

	// Divider at 0: the whole stage is the edit.
	await divider.focus();
	await page.keyboard.press('Home');
	await expect(divider).toHaveAttribute('aria-valuenow', '0');
	await page.waitForFunction(
		() =>
			(
				window as unknown as { __compare: { stageDiffVsEdited(): number } }
			).__compare.stageDiffVsEdited() === 0,
		null,
		{ timeout: 15000 }
	);

	// Divider at 100: the whole stage is the original.
	await divider.focus();
	await page.keyboard.press('End');
	await expect(divider).toHaveAttribute('aria-valuenow', '100');
	await page.waitForFunction(
		() =>
			(
				window as unknown as { __compare: { stageDiffVsSource(): number } }
			).__compare.stageDiffVsSource() === 0,
		null,
		{ timeout: 15000 }
	);

	// Arrow keys move the divider in small steps.
	await divider.focus();
	await page.keyboard.press('ArrowLeft');
	await expect(divider).toHaveAttribute('aria-valuenow', '98');

	// Pointer drag moves the divider across the image.
	const box = await divider.boundingBox();
	if (!box) throw new Error('no divider box');
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2, { steps: 5 });
	await page.mouse.up();
	const moved = await divider.getAttribute('aria-valuenow');
	expect(Number(moved)).toBeGreaterThan(98);

	// Exiting split view restores the full edit.
	await page.getByTestId('split-toggle').click();
	await expect(divider).toBeHidden();
	await page.waitForFunction(
		() =>
			(
				window as unknown as { __compare: { stageDiffVsEdited(): number } }
			).__compare.stageDiffVsEdited() === 0,
		null,
		{ timeout: 15000 }
	);
});

test('SPEC-040 hold to compare shows the original while held, by pointer and by space bar', async ({
	page
}) => {
	await setWhitenessMax(page);
	const hold = page.getByTestId('compare-hold');
	const box = await hold.boundingBox();
	if (!box) throw new Error('no hold box');

	// Pointer hold.
	await hold.hover();
	await page.mouse.down();
	await page.waitForFunction(
		() =>
			(
				window as unknown as { __compare: { stageDiffVsSource(): number } }
			).__compare.stageDiffVsSource() === 0,
		null,
		{ timeout: 15000 }
	);
	await page.mouse.up();
	await page.waitForFunction(
		() =>
			(
				window as unknown as { __compare: { stageDiffVsEdited(): number } }
			).__compare.stageDiffVsEdited() === 0,
		null,
		{ timeout: 15000 }
	);

	// Space bar hold (experience.md: hold to compare answers the space bar).
	await hold.focus();
	await page.keyboard.down('Space');
	await page.waitForFunction(
		() =>
			(
				window as unknown as { __compare: { stageDiffVsSource(): number } }
			).__compare.stageDiffVsSource() === 0,
		null,
		{ timeout: 15000 }
	);
	await page.keyboard.up('Space');
	await page.waitForFunction(
		() =>
			(
				window as unknown as { __compare: { stageDiffVsEdited(): number } }
			).__compare.stageDiffVsEdited() === 0,
		null,
		{ timeout: 15000 }
	);
});

test('SPEC-040 show original toggle works by keyboard', async ({ page }) => {
	await setWhitenessMax(page);
	const toggle = page.getByRole('checkbox', { name: 'Show original' });
	await toggle.focus();
	await toggle.focus();
	await page.keyboard.press('Space');
	await expect(toggle).toBeChecked();
	await page.waitForFunction(
		() =>
			(
				window as unknown as { __compare: { stageDiffVsSource(): number } }
			).__compare.stageDiffVsSource() === 0,
		null,
		{ timeout: 15000 }
	);
	await toggle.focus();
	await page.keyboard.press('Space');
	await expect(toggle).not.toBeChecked();
	await page.waitForFunction(
		() =>
			(
				window as unknown as { __compare: { stageDiffVsEdited(): number } }
			).__compare.stageDiffVsEdited() === 0,
		null,
		{ timeout: 15000 }
	);
});

test('SPEC-042 zoom toggle frames the mouth and returns to the full face', async ({ page }) => {
	const toggle = page.getByTestId('zoom-toggle');
	const stage = page.getByTestId('compare-stage');
	await expect(toggle).toHaveAttribute('aria-pressed', 'false');

	await toggle.click();
	await expect(toggle).toHaveAttribute('aria-pressed', 'true');
	await expect(toggle).toHaveText('Show full face');

	// The stage transform matches the expected mouth-framing transform.
	// The zoom eases in over 180ms, so wait for it to settle first.
	const expected = await call<{ scale: number; tx: number; ty: number }>(page, 'expectedZoom');
	expect(expected.scale).toBeGreaterThan(1);
	await page.waitForFunction(
		(exp) => {
			const el = document.querySelector('[data-testid="compare-stage"]') as HTMLElement;
			const m = /matrix\(([^)]+)\)/.exec(getComputedStyle(el).transform);
			if (!m?.[1]) return false;
			const a = parseFloat(m[1].split(',')[0]!.trim());
			return Math.abs(a - exp) < 0.01;
		},
		expected.scale,
		{ timeout: 5000 }
	);
	const transform = await stage.evaluate((el) => getComputedStyle(el).transform);
	const match = /matrix\(([^)]+)\)/.exec(transform);
	if (!match?.[1]) throw new Error(`unexpected transform: ${transform}`);
	const [a, , , d, tx, ty] = match[1].split(',').map(Number) as [
		number,
		number,
		number,
		number,
		number,
		number
	];
	// offsetWidth/Height are the untransformed layout size; the CSS
	// translate percentages refer to these, not the zoomed bounding box.
	const size = await stage.evaluate((el) => ({
		w: (el as HTMLElement).offsetWidth,
		h: (el as HTMLElement).offsetHeight
	}));
	// WebKit's CSS matrix carries slightly less precision than Chromium's;
	// these epsilons are far tighter than a visible difference.
	expect(Math.abs(a - expected.scale)).toBeLessThan(0.05);
	expect(Math.abs(d - expected.scale)).toBeLessThan(0.05);
	expect(Math.abs(tx - expected.tx * size.w)).toBeLessThan(2);
	expect(Math.abs(ty - expected.ty * size.h)).toBeLessThan(2);

	// One action returns to the full face.
	await toggle.click();
	await expect(toggle).toHaveAttribute('aria-pressed', 'false');
	await expect(toggle).toHaveText('Zoom to mouth');
	await expect(stage).toHaveCSS('transform', 'none');
});

test('SPEC-042 zoom exits split view (the two compare modes are exclusive)', async ({ page }) => {
	await page.getByTestId('split-toggle').click();
	await expect(page.getByTestId('split-divider')).toBeVisible();
	await page.getByTestId('zoom-toggle').click();
	await expect(page.getByTestId('split-divider')).toBeHidden();
	await expect(page.getByTestId('zoom-toggle')).toHaveAttribute('aria-pressed', 'true');
});

test('SPEC-038 undo, redo and reset dials round-trip', async ({ page }) => {
	const whiteness = page.getByRole('slider', { name: 'Whiteness' });
	const undo = page.getByRole('button', { name: 'Undo' });
	const redo = page.getByRole('button', { name: 'Redo' });
	const reset = page.getByRole('button', { name: 'Reset dials' });

	await whiteness.focus();
	await page.keyboard.press('End');
	await expect(whiteness).toHaveAttribute('aria-valuenow', '100');

	await undo.click();
	await expect(whiteness).toHaveAttribute('aria-valuenow', '0');

	await redo.click();
	await expect(whiteness).toHaveAttribute('aria-valuenow', '100');

	await reset.click();
	await expect(whiteness).toHaveAttribute('aria-valuenow', '0');

	// The reset itself is undoable.
	await undo.click();
	await expect(whiteness).toHaveAttribute('aria-valuenow', '100');
});

test('SPEC-038 history panel lists each step and jumps back to any of them', async ({ page }) => {
	const whiteness = page.getByRole('slider', { name: 'Whiteness' });
	const size = page.getByRole('slider', { name: 'Size' });

	await whiteness.focus();
	await page.keyboard.press('End');
	await size.focus();
	await page.keyboard.press('End');

	await page.getByTestId('history-toggle').click();
	const panel = page.getByTestId('history-panel');
	const firstStep = panel.getByRole('button', {
		name: 'Go back to this step: Whiteness: Brilliant'
	});
	const secondStep = panel.getByRole('button', { name: 'Go back to this step: Size: Larger' });
	await expect(firstStep).toBeEnabled();
	await expect(secondStep).toBeDisabled(); // the current step

	await firstStep.click();
	await expect(size).toHaveAttribute('aria-valuenow', '0');
	await expect(whiteness).toHaveAttribute('aria-valuenow', '100');
	await expect(firstStep).toBeDisabled();
});

test('SPEC-041 kept looks save with a suggested name, apply and delete', async ({ page }) => {
	const whiteness = page.getByRole('slider', { name: 'Whiteness' });
	await whiteness.focus();
	await page.keyboard.press('End');

	await page.getByTestId('keep-look').click();
	const nameInput = page.getByTestId('variant-name');
	await expect(nameInput).toHaveValue('Brilliant');
	await page.getByTestId('variant-save').click();
	const tray = page.getByTestId('variants-tray');
	await expect(tray.getByRole('button', { name: 'Use this look: Brilliant' })).toBeVisible();
	await expect(tray.getByText('Look saved')).toBeVisible();

	// Change the dials, then apply the look back.
	await whiteness.focus();
	await page.keyboard.press('Home');
	await expect(whiteness).toHaveAttribute('aria-valuenow', '0');
	await tray.getByRole('button', { name: 'Use this look: Brilliant' }).click();
	await expect(whiteness).toHaveAttribute('aria-valuenow', '100');

	// Applying is one undo step.
	await page.getByRole('button', { name: 'Undo' }).click();
	await expect(whiteness).toHaveAttribute('aria-valuenow', '0');

	// Delete removes the look.
	const id = await tray
		.getByRole('button', { name: 'Use this look: Brilliant' })
		.getAttribute('data-testid');
	if (!id) throw new Error('no variant test id');
	const variantId = id.replace('variant-', '');
	await page.getByTestId(`variant-remove-${variantId}`).click();
	await expect(tray.getByRole('button', { name: 'Use this look: Brilliant' })).toBeHidden();
	await expect(tray.getByText('No kept looks yet. Keep a look to compare it later.')).toBeVisible();
});

test('SPEC-041 the tray holds at most six looks', async ({ page }) => {
	const compareLooks = page.getByTestId('compare-looks');
	await expect(compareLooks).toBeDisabled();

	for (let i = 0; i < 6; i++) {
		await page.getByTestId('keep-look').click();
		await page.getByTestId('variant-name').fill(`Look ${i}`);
		await page.getByTestId('variant-save').click();
	}
	await expect(page.getByTestId('keep-look')).toBeDisabled();
	await expect(page.getByTestId('tray-full-note')).toBeVisible();
	await expect(
		page.getByTestId('variants-tray').getByRole('button', { name: /Use this look:/ })
	).toHaveCount(6);
	await expect(compareLooks).toBeEnabled();
});

test('SPEC-041 comparison grid shows two to four looks side by side', async ({ page }) => {
	const whiteness = page.getByRole('slider', { name: 'Whiteness' });
	await whiteness.focus();
	await page.keyboard.press('End');
	await page.getByTestId('keep-look').click();
	await page.getByTestId('variant-name').fill('Look A');
	await page.getByTestId('variant-save').click();

	await whiteness.focus();
	await page.keyboard.press('Home');
	await page.getByTestId('keep-look').click();
	await page.getByTestId('variant-name').fill('Look B');
	await page.getByTestId('variant-save').click();

	await page.getByTestId('compare-looks').click();
	const grid = page.getByTestId('variant-grid');
	await expect(grid).toBeVisible();
	// Current settings plus the two looks, side by side.
	await expect(grid.getByTestId('variant-card')).toHaveCount(3);
	await expect(grid.getByTestId('variant-grid-cards').getByText('Look A')).toBeVisible();
	await expect(grid.getByTestId('variant-grid-cards').getByText('Look B')).toBeVisible();

	// Choosing one look narrows the grid to the current settings plus that look.
	await grid.getByRole('checkbox', { name: 'Look B' }).uncheck();
	await expect(grid.getByTestId('variant-card')).toHaveCount(0);
	await grid.getByRole('checkbox', { name: 'Look B' }).check();
	await expect(grid.getByTestId('variant-card')).toHaveCount(3);

	// Using a look applies it and closes the grid.
	await grid.getByRole('button', { name: 'Use this look' }).first().click();
	await expect(grid).toBeHidden();
	await expect(whiteness).toHaveAttribute('aria-valuenow', '100');
});
