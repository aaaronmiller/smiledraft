/**
 * WP-13 shade guides and calibration (SPEC-070 to SPEC-075).
 *
 * Render assertions run against the deterministic analytic scene on
 * /dev/render through the real WebGL2 renderer (SwiftShader); UI
 * assertions run against the synthetic /dev/shade bench. No photos,
 * no models, no network.
 */
import { expect, test, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Call a window.__render hook inside the page. */
function callRender<R>(page: Page, fn: string, ...args: unknown[]): Promise<R> {
	return page.evaluate(
		({ fn, args }) => {
			const R = (window as unknown as { __render: Record<string, (...a: unknown[]) => unknown> })
				.__render;
			return R[fn]?.(...args) as R;
		},
		{ fn, args }
	);
}

/** Call a window.__shade hook inside the page. */
function callShade<R>(page: Page, fn: string, ...args: unknown[]): Promise<R> {
	return page.evaluate(
		({ fn, args }) => {
			const R = (window as unknown as { __shade: Record<string, (...a: unknown[]) => unknown> })
				.__shade;
			return R[fn]?.(...args) as R;
		},
		{ fn, args }
	);
}

test.describe('SPEC-071 shade target on the real renderer', () => {
	test.beforeEach(async ({ page }) => {
		await page.goto('/dev/render');
		await page.waitForFunction(
			() => (window as unknown as { __render?: { ready: boolean } }).__render?.ready === true,
			null,
			{ timeout: 30000 }
		);
	});

	test('SPEC-071 tabs in lightness order render monotonically (VITA Classical)', async ({
		page
	}) => {
		const tabs = [
			'A1',
			'B1',
			'B2',
			'A2',
			'A3',
			'B3',
			'C1',
			'D2',
			'B4',
			'C2',
			'A3.5',
			'D3',
			'D4',
			'C3',
			'A4',
			'C4'
		];
		const means: Array<{ name: string; L: number }> = [];
		for (const tab of tabs) {
			const lab = await callRender<{ L: number; a: number; b: number }>(
				page,
				'renderShadeTarget',
				tab
			);
			means.push({ name: tab, L: lab.L });
		}
		for (let i = 1; i < means.length; i++) {
			expect(means[i]!.L, `${means[i - 1]!.name} -> ${means[i]!.name}`).toBeLessThanOrEqual(
				means[i - 1]!.L + 0.75
			);
		}
		// The range is real: lightest vs darkest differ clearly.
		expect(means[0]!.L - means[means.length - 1]!.L).toBeGreaterThan(5);
	});

	test('SPEC-071 tabs in lightness order render monotonically (bleach)', async ({ page }) => {
		const means: Array<{ name: string; L: number }> = [];
		for (const tab of ['0M1', '0M2', '0M3']) {
			const lab = await callRender<{ L: number; a: number; b: number }>(
				page,
				'renderShadeTarget',
				tab
			);
			means.push({ name: tab, L: lab.L });
		}
		for (let i = 1; i < means.length; i++) {
			expect(means[i]!.L, `${means[i - 1]!.name} -> ${means[i]!.name}`).toBeLessThanOrEqual(
				means[i - 1]!.L + 0.75
			);
		}
	});

	test('SPEC-031 shade target leaves everything outside the mouth alone', async ({ page }) => {
		await callRender(page, 'renderShadeTarget', 'C4');
		expect(await callRender<number>(page, 'diffOutsideMouth')).toBe(0);
		await callRender(page, 'renderShadeTarget', '0M1');
		expect(await callRender<number>(page, 'diffOutsideMouth')).toBe(0);
	});
});

test.describe('shade panel UI', () => {
	test.beforeEach(async ({ page }) => {
		await page.goto('/dev/shade');
		await page.waitForFunction(
			() => (window as unknown as { __shade?: { ready: boolean } }).__shade?.ready === true,
			null,
			{ timeout: 30000 }
		);
	});

	test('SPEC-070 the picker lists the bundled libraries with their tabs', async ({ page }) => {
		expect(await callShade<string[]>(page, 'libraryIds')).toEqual([
			'vita-classical-dias2023',
			'vita-bleach-dias2023'
		]);
		await page.getByTestId('shade-library-picker').selectOption('vita-classical-dias2023');
		expect(await callShade<string | null>(page, 'activeLibraryName')).toBe('VITA Classical');
		const grid = page.locator('[data-testid="shade-panel"] .tab-grid');
		await expect(grid.getByRole('button')).toHaveCount(16);
		await expect(grid.getByRole('button', { name: 'A1' })).toBeVisible();
		await expect(grid.getByRole('button', { name: 'C4' })).toBeVisible();
	});

	test('SPEC-071 picking a tab sets the target and a renderer shift', async ({ page }) => {
		await page.getByTestId('shade-library-picker').selectOption('vita-classical-dias2023');
		await page
			.locator('[data-testid="shade-panel"] .tab-grid')
			.getByRole('button', { name: 'C4' })
			.click();
		expect(await callShade<string | null>(page, 'targetTab')).toBe('C4');
		const shift = await callShade<{ dL: number; da: number; db: number } | null>(page, 'shift');
		expect(shift).not.toBeNull();
		// C4 is darker and more yellow than the A2-like teeth: dL < 0, db > 0.
		expect(shift!.dL).toBeLessThan(0);
		expect(shift!.db).toBeGreaterThan(0);
		// Toggling the tab off clears the shift.
		await page
			.locator('[data-testid="shade-panel"] .tab-grid')
			.getByRole('button', { name: 'C4' })
			.click();
		expect(await callShade(page, 'shift')).toBeNull();
	});

	test('SPEC-072 the readout always shows the accuracy level', async ({ page }) => {
		await page.getByTestId('shade-library-picker').selectOption('vita-classical-dias2023');
		const readout = page.getByTestId('shade-readout');
		await expect(readout).toContainText('Closest shade:');
		await expect(readout).toContainText('Approximate (no calibration)');
	});

	test('SPEC-073 grey card tap calibrates and the label changes', async ({ page }) => {
		await page.getByTestId('shade-library-picker').selectOption('vita-classical-dias2023');
		await page.getByRole('button', { name: 'Use a grey card' }).click();
		const overlay = page.getByTestId('shade-calibrate');
		await expect(overlay).toBeVisible();
		const canvas = page.getByTestId('shade-tap-canvas');
		const box = (await canvas.boundingBox())!;
		const scale = box.width / 400;
		// Card centre in bitmap units: (100, 100).
		await canvas.click({ position: { x: 100 * scale, y: 100 * scale } });
		await expect(page.getByTestId('shade-tap-measured')).toBeVisible();
		await page.getByTestId('shade-tap-confirm').click();
		await expect(overlay).not.toBeVisible();
		expect(await callShade<boolean>(page, 'greyCardSet')).toBe(true);
		await expect(page.getByTestId('shade-readout')).toContainText('Light-corrected (grey card)');
	});

	test('SPEC-074 shade tab tap + name gives the calibrated label and between text', async ({
		page
	}) => {
		await page.getByTestId('shade-library-picker').selectOption('vita-classical-dias2023');
		await page.getByRole('button', { name: 'Use a shade tab' }).click();
		const overlay = page.getByTestId('shade-calibrate');
		await expect(overlay).toBeVisible();
		const canvas = page.getByTestId('shade-tap-canvas');
		const box = (await canvas.boundingBox())!;
		const scale = box.width / 400;
		// Tab centre in bitmap units: (280, 100).
		await canvas.click({ position: { x: 280 * scale, y: 100 * scale } });
		await expect(page.getByTestId('shade-tap-measured')).toBeVisible();
		await page.getByTestId('shade-tab-name').selectOption('A2');
		await page.getByTestId('shade-tap-confirm').click();
		await expect(overlay).not.toBeVisible();
		expect(await callShade<string | null>(page, 'referenceTab')).toBe('A2');
		const readout = page.getByTestId('shade-readout');
		await expect(readout).toContainText('Calibrated to tab');
		await expect(page.getByTestId('shade-between')).toContainText(/^between \S+ and \S+$/);
	});

	test('SPEC-075 a valid clinic file loads; an invalid one is rejected with a message', async ({
		page
	}) => {
		const valid = join(tmpdir(), 'smiledraft-test-clinic.json');
		writeFileSync(
			valid,
			JSON.stringify({
				format: 'smiledraft-shade-library',
				version: 1,
				id: 'e2e-clinic',
				name: 'E2E clinic',
				tabs: [
					{ name: 'A1', lab: [76, 0, 14] },
					{ name: 'A2', lab: [73, 1, 18] }
				]
			})
		);
		await page.getByTestId('shade-import-input').setInputFiles(valid);
		await expect(page.getByTestId('shade-import-ok')).toBeVisible();
		expect(await callShade<string[]>(page, 'libraryIds')).toContain('e2e-clinic');

		const invalid = join(tmpdir(), 'smiledraft-test-bad.json');
		writeFileSync(invalid, JSON.stringify({ format: 'nope', version: 1 }));
		await page.getByTestId('shade-import-input').setInputFiles(invalid);
		const err = page.getByTestId('shade-import-error');
		await expect(err).toBeVisible();
		await expect(err).toContainText('not a SmileDraft shade library');
	});
});
