/**
 * WP-15 accessibility audit (SPEC-240, SC-007): axe-core with the WCAG 2.2
 * A/AA tags over every dev bench route — the dial, renderer, compare
 * (real AdjustScreen), advanced panel, export, shade, fix-tools and
 * download-consent surfaces — in both themes. The start screen is covered
 * by a11y.spec.ts; these cover the screens the start-screen audit never
 * reaches. Zero violations is the bar.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

interface Bench {
	route: string;
	ready: (page: Page) => Promise<void>;
}

const BENCHES: Bench[] = [
	{
		route: '/dev/dial',
		ready: (page) =>
			page
				.getByRole('slider', { name: 'Whiteness' })
				.waitFor()
				.then(() => {})
	},
	{
		route: '/dev/render',
		ready: (page) =>
			page
				.waitForFunction(
					() => (window as unknown as { __render?: { ready: boolean } }).__render?.ready === true,
					null,
					{ timeout: 30000 }
				)
				.then(() => {})
	},
	{
		route: '/dev/compare',
		ready: (page) =>
			page
				.waitForFunction(
					() => (window as unknown as { __compare?: { ready: boolean } }).__compare?.ready === true,
					null,
					{ timeout: 60000 }
				)
				.then(() => {})
	},
	{
		route: '/dev/advanced',
		ready: (page) =>
			page
				.getByRole('heading', { name: 'Advanced panel test bench' })
				.waitFor()
				.then(() => {})
	},
	{
		route: '/dev/export',
		ready: (page) =>
			expect(page.getByTestId('harness-status'))
				.toHaveText('ready', { timeout: 60000 })
				.then(() => {})
	},
	{
		route: '/dev/shade',
		ready: (page) =>
			page
				.getByTestId('shade-ready')
				.waitFor()
				.then(() => {})
	},
	{
		route: '/dev/fixtools',
		ready: (page) =>
			page
				.waitForFunction(
					() =>
						(window as unknown as { __fixtools?: { ready: boolean } }).__fixtools?.ready === true,
					null,
					{ timeout: 60000 }
				)
				.then(() => {})
	},
	{
		route: '/dev/download-consent',
		ready: (page) =>
			page
				.getByTestId('consent-outcome')
				.waitFor()
				.then(() => {})
	}
];

for (const theme of ['dark', 'light'] as const) {
	for (const bench of BENCHES) {
		test(`SPEC-240 axe: zero violations on ${bench.route} (${theme})`, async ({ page }) => {
			await setTheme(page, theme);
			await page.goto(bench.route);
			await bench.ready(page);
			await expectZeroViolations(page);
		});
	}

	test(`SPEC-240 axe: zero violations on the photo chooser (${theme})`, async ({ page }) => {
		await setTheme(page, theme);
		await page.goto('/');
		await page.getByRole('button', { name: 'Choose a photo' }).click();
		await expect(page.getByTestId('capture-screen')).toBeVisible();
		await expectZeroViolations(page);
	});

	test(`SPEC-240 axe: zero violations on the photo error screen (${theme})`, async ({ page }) => {
		await setTheme(page, theme);
		await page.goto('/');
		await page.getByRole('button', { name: 'Choose a photo' }).click();
		await expect(page.getByTestId('capture-screen')).toBeVisible();
		await page.setInputFiles(
			'[data-testid="file-input"]',
			new URL('../fixtures/synthetic-face.png', import.meta.url).pathname
		);
		// The detector weights are git-ignored, so analysis deterministically
		// lands on the error screen on this VM.
		await expect(page.getByTestId('error-screen')).toBeVisible({ timeout: 60000 });
		await expectZeroViolations(page);
	});
}

async function setTheme(page: Page, theme: 'dark' | 'light'): Promise<void> {
	await page.goto('/');
	const toggle = page.getByRole('button', { name: 'Use light theme' });
	if (theme === 'light') await toggle.click();
	else {
		// Dark is the default; make sure we are not stuck on light
		// from a previous test in this worker.
		if ((await page.getByRole('button', { name: 'Use dark theme' }).count()) > 0) {
			await page.getByRole('button', { name: 'Use dark theme' }).click();
		}
	}
}

async function expectZeroViolations(page: Page): Promise<void> {
	const results = await new AxeBuilder({ page })
		.withTags(['wcag2a', 'wcag2aa', 'wcag22a', 'wcag22aa'])
		.analyze();
	expect(results.violations).toEqual([]);
}
