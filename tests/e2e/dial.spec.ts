/**
 * WP-02 dial: screen-reader name and value verified via the accessibility
 * tree (SPEC-241, SPEC-035), keyboard operability end to end (SPEC-036),
 * and an axe WCAG 2.2 AA scan of the dial bench page (SPEC-240).
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('SPEC-241 the accessibility tree exposes the dial name, role and value', async ({ page }) => {
	await page.goto('/dev/dial');
	const slider = page.getByRole('slider', { name: 'Whiteness' });
	await expect(slider).toBeVisible();
	await expect(slider).toHaveAttribute('aria-valuenow', '0');
	await expect(slider).toHaveAttribute('aria-valuetext', 'Original, 0');
});

test('SPEC-036 keyboard operation updates the exposed value end to end', async ({ page }) => {
	await page.goto('/dev/dial');
	const slider = page.getByRole('slider', { name: 'Whiteness' });
	await slider.focus();
	await page.keyboard.press('ArrowRight');
	await expect(slider).toHaveAttribute('aria-valuenow', '1');
	await page.keyboard.press('PageUp');
	await expect(slider).toHaveAttribute('aria-valuenow', '11');
	await page.keyboard.press('End');
	await expect(slider).toHaveAttribute('aria-valuetext', 'Brilliant, +100');
	await page.keyboard.press('Home');
	await expect(slider).toHaveAttribute('aria-valuenow', '0');
	await expect(slider).toHaveAttribute('aria-valuetext', 'Original, 0');
});

test('SPEC-240 axe: zero violations on the dial bench page', async ({ page }) => {
	await page.goto('/dev/dial');
	const results = await new AxeBuilder({ page })
		.withTags(['wcag2a', 'wcag2aa', 'wcag22a', 'wcag22aa'])
		.analyze();
	expect(results.violations).toEqual([]);
});
