/**
 * SPEC-240: WCAG 2.2 level AA, zero violations, in both themes on the start
 * screen. SPEC-242: touch targets at least 44x44 CSS px; body text at least
 * 17 CSS px. SPEC-243: reduced motion collapses transitions to near zero.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

for (const theme of ['dark', 'light'] as const) {
	test(`SPEC-240 axe: zero violations on the start screen (${theme})`, async ({ page }) => {
		await page.goto('/');
		if (theme === 'light') await page.getByRole('button', { name: 'Use light theme' }).click();
		const results = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag22a', 'wcag22aa'])
			.analyze();
		expect(results.violations).toEqual([]);
	});
}

test('SPEC-242 every button is at least 44 by 44 CSS px', async ({ page }) => {
	await page.goto('/');
	const tooSmall = await page.evaluate(() => {
		const bad: string[] = [];
		for (const el of document.querySelectorAll('button')) {
			const r = el.getBoundingClientRect();
			if (r.width < 44 || r.height < 44)
				bad.push(
					`${el.textContent?.trim().slice(0, 40)}: ${r.width.toFixed(1)}x${r.height.toFixed(1)}`
				);
		}
		return bad;
	});
	expect(tooSmall).toEqual([]);
});

test('SPEC-242 body text is at least 17 CSS px by default', async ({ page }) => {
	await page.goto('/');
	const size = await page.evaluate(() =>
		parseFloat(getComputedStyle(document.documentElement).fontSize)
	);
	expect(size).toBeGreaterThanOrEqual(17);
});

test('SPEC-243 reduced motion makes transitions near-instant', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto('/');
	// Wait for hydration: the evaluate below runs against the live DOM.
	await page.locator('.btn').first().waitFor();
	const duration = await page.evaluate(
		() =>
			parseFloat(getComputedStyle(document.querySelector('.btn') as Element).transitionDuration) *
			1000
	);
	expect(duration).toBeLessThanOrEqual(1);
});
