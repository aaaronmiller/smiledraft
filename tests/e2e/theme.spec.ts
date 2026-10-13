/**
 * SPEC-090: first visit renders dark; the toggle switches theme; the choice
 * survives a reload.
 */
import { expect, test } from '@playwright/test';

test('SPEC-090 first visit is dark', async ({ page }) => {
	await page.goto('/');
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('SPEC-090 theme toggle switches to light and the choice survives reload', async ({ page }) => {
	await page.goto('/');
	await page.getByRole('button', { name: 'Use light theme' }).click();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
	await page.reload();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
	await page.getByRole('button', { name: 'Use dark theme' }).click();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});
