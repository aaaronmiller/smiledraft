/**
 * SPEC-231 (360/768/1280 px) and WP-01 done-when: visual snapshots of the
 * start screen in both themes at three widths.
 */
import { expect, test } from '@playwright/test';

const widths = [360, 768, 1280] as const;

for (const width of widths) {
	test(`SPEC-231 start screen at ${width}px, dark`, async ({ page }) => {
		await page.setViewportSize({ width, height: 800 });
		await page.goto('/');
		await page.getByRole('heading', { name: 'See your new smile before it is made' }).waitFor();
		await expect(page).toHaveScreenshot(`start-${width}-dark.png`, { fullPage: true });
	});

	test(`SPEC-231 start screen at ${width}px, light`, async ({ page }) => {
		await page.setViewportSize({ width, height: 800 });
		await page.goto('/');
		await page.getByRole('button', { name: 'Use light theme' }).click();
		await page.getByRole('heading', { name: 'See your new smile before it is made' }).waitFor();
		await expect(page).toHaveScreenshot(`start-${width}-light.png`, { fullPage: true });
	});
}
