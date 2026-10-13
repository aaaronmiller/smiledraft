/**
 * SPEC-093: the larger text size scales all text and controls; everything
 * stays visible without overlap.
 */
import { expect, test } from '@playwright/test';

test('SPEC-093 larger text size scales text and keeps layout intact', async ({ page }) => {
	await page.goto('/');
	const before = await page.evaluate(() =>
		parseFloat(getComputedStyle(document.documentElement).fontSize)
	);
	await page.getByRole('button', { name: 'Use larger text' }).click();
	const after = await page.evaluate(() =>
		parseFloat(getComputedStyle(document.documentElement).fontSize)
	);
	expect(after).toBeGreaterThan(before);
	// No horizontal overflow: nothing overlaps or pushes the page wider.
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBe(0);
	await expect(
		page.getByRole('heading', { name: 'See your new smile before it is made' })
	).toBeVisible();
});
