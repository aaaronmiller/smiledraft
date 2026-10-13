/**
 * SPEC-220: no image data leaves the device in the core flow. On the WP-01
 * start screen there must be no network request at all beyond the same
 * origin: fonts are self-hosted, there are no CDNs, no analytics, no uploads.
 */
import { expect, test } from '@playwright/test';

test('SPEC-220 the start screen makes no off-device network requests', async ({ page }) => {
	const offDevice: string[] = [];
	await page.route('**/*', (route) => {
		const url = new URL(route.request().url());
		if (url.origin !== 'http://127.0.0.1:5181') offDevice.push(route.request().url());
		return route.continue();
	});
	await page.goto('/');
	await page.waitForLoadState('networkidle');
	expect(offDevice).toEqual([]);
});
