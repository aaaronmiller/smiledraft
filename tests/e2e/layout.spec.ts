/**
 * SPEC-231: layout works from 320 px wide in portrait and landscape, with no
 * horizontal overflow and the key actions reachable.
 */
import { expect, test } from '@playwright/test';

const viewports = [
	{ width: 320, height: 568 }, // narrow portrait
	{ width: 568, height: 320 } // narrow landscape
] as const;

for (const vp of viewports) {
	test(`SPEC-231 layout at ${vp.width}x${vp.height} has no horizontal overflow`, async ({
		page
	}) => {
		await page.setViewportSize(vp);
		await page.goto('/');
		await page.getByRole('heading', { name: 'See your new smile before it is made' }).waitFor();
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		);
		expect(overflow).toBe(0);
		await expect(page.getByRole('button', { name: 'Choose a photo' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Use camera' })).toBeVisible();
	});
}
