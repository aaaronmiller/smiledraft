/**
 * WP-14 persistence + offline (SPEC-091, SPEC-092, SPEC-094, SPEC-095).
 *
 * Chromium only (this VM has 2 vCPUs; workers: 1 per the WP-11 pattern).
 * Sessions are seeded straight into IndexedDB with the synthetic face
 * fixture (never a real photo), so restore never depends on the
 * git-ignored detector weights.
 */
import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';

const PNG_BYTES: number[] = [...readFileSync('tests/fixtures/synthetic-face.png')];

const NEUTRAL_ADVANCED = {
	hueDeg: 0,
	saturation: 0,
	brightness: 0,
	contrast: 0,
	translucency: 0,
	warmth: 0,
	gloss: 0,
	length: null,
	width: null,
	gumTint: { hueDeg: 0, saturation: 0, lightness: 0 }
};

/** Seed a complete stored session (photo + vision + outline + settings). */
async function seedSession(page: Page, whiteness = 0.5): Promise<void> {
	await page.evaluate(
		([png, white, advanced]: [number[], number, Record<string, unknown>]) => {
			const blob = new Blob([new Uint8Array(png)], { type: 'image/png' });
			const alpha = new Uint8Array(64 * 48);
			for (let y = 12; y < 36; y++) for (let x = 16; x < 48; x++) alpha[y * 64 + x] = 200;
			const now = Date.now();
			const openReq = indexedDB.open('smiledraft', 1);
			return new Promise<void>((resolve, reject) => {
				openReq.onsuccess = () => {
					const db = openReq.result;
					const tx = db.transaction(['session', 'photos', 'visions', 'outlines'], 'readwrite');
					tx.objectStore('photos').put({
						schema: 1,
						id: 'p1',
						createdAt: now,
						source: 'upload',
						format: 'png',
						width: 640,
						height: 480,
						original: blob,
						mirrored: null,
						colorSpace: 'srgb',
						workingScale: 1,
						exifOrientation: 1,
						savedAt: now
					});
					tx.objectStore('visions').put({
						schema: 1,
						photoId: 'p1',
						// Complete enough for the adjust screen's render
						// prepare (arches, roi transform, stats).
						result: {
							gates: [],
							seed: new Uint8Array(64 * 48),
							mOpen: new Uint8Array(64 * 48).fill(1),
							roiW: 64,
							roiH: 48,
							roiTransform: { cx: 320, cy: 240, roll: 0, scale: 1, size: 64 },
							analysisW: 640,
							analysisH: 480,
							arches: {
								arches: 'upper',
								bite: { a: 0, b: 0, c: 30 },
								gumUpper: { a: 0, b: 0, c: 14 },
								gumLower: null,
								midX: 32,
								mouthW: 64
							},
							divisions: { upper: [], lower: [], confidence: 0.9 },
							outlineConfidence: 0.8,
							needsReview: false,
							reviewReason: null,
							reveal: { stages: [] },
							timings: {},
							stats: {
								meanLab: { l: 50, a: 0, b: 0 },
								gumLab: { l: 50, a: 20, b: 10 },
								cavityLab: { l: 20, a: 0, b: 0 },
								seedFraction: 0.5
							}
						},
						savedAt: now
					});
					tx.objectStore('outlines').put({
						schema: 1,
						photoId: 'p1',
						result: {
							alpha,
							width: 64,
							height: 48,
							teethBox: null,
							source: 'seed',
							confidence: 0.8,
							reviewRequired: false,
							agreement: null,
							modelRevision: 'e2e',
							provider: 'e2e',
							timings: {}
						},
						hard: null,
						divisions: null,
						savedAt: now
					});
					tx.objectStore('session').put(
						{
							schema: 1,
							keepOnDevice: true,
							activePhotoId: 'p1',
							settings: {
								whiteness: white,
								size: 0,
								spacing: 0,
								advanced,
								shadeTarget: null,
								presetId: null
							},
							theme: 'dark',
							textSize: 'normal',
							seenDisclaimer: false,
							targetState: 'review',
							savedAt: now
						},
						'current'
					);
					tx.oncomplete = () => {
						db.close();
						resolve();
					};
					tx.onerror = () => reject(tx.error);
				};
				openReq.onerror = () => reject(openReq.error);
			});
		},
		[PNG_BYTES, whiteness, NEUTRAL_ADVANCED] as [number[], number, Record<string, unknown>]
	);
}

async function storedPhotoCount(page: Page): Promise<number> {
	return page.evaluate(
		() =>
			new Promise<number>((resolve, reject) => {
				const req = indexedDB.open('smiledraft', 1);
				req.onsuccess = () => {
					const db = req.result;
					const countReq = db.transaction('photos', 'readonly').objectStore('photos').count();
					countReq.onsuccess = () => {
						const n = countReq.result;
						db.close();
						resolve(n);
					};
					countReq.onerror = () => reject(countReq.error);
				};
				req.onerror = () => reject(req.error);
			})
	);
}

async function storedPrefKeys(page: Page): Promise<string[]> {
	return page.evaluate(() => {
		const keys: string[] = [];
		for (let i = 0; i < localStorage.length; i++) {
			const k = localStorage.key(i);
			if (k && k.startsWith('smiledraft.')) keys.push(k);
		}
		return keys;
	});
}

test('SPEC-091 a stored session offers restore and restores photo, outline and settings', async ({
	page
}) => {
	await page.goto('/');
	await seedSession(page, 0.5);
	await page.reload();

	await expect(page.getByTestId('restore-offer')).toBeVisible();
	await page.getByTestId('restore-continue').click();

	// Lands in review with the photo and the stored outline.
	await expect(page.locator('[data-state="review"]')).toBeVisible();
	const canvas = page.getByTestId('review-canvas');
	await expect(canvas).toBeVisible();
	expect(await canvas.evaluate((c: HTMLCanvasElement) => c.width)).toBeGreaterThan(0);

	// The stored dial settings come back too.
	await page.getByRole('button', { name: 'Adjust my smile' }).click();
	await expect(page.locator('[data-state="adjust"]')).toBeVisible();
	await expect(page.getByRole('slider', { name: 'Whiteness' })).toHaveAttribute(
		'aria-valuenow',
		'50'
	);
});

test('SPEC-091 delete all my stored data leaves no stored photo', async ({ page }) => {
	await page.goto('/');
	await seedSession(page);
	await page.reload();
	await expect(page.getByTestId('restore-offer')).toBeVisible();

	await page.getByTestId('delete-data').click();
	await page
		.getByTestId('delete-confirm')
		.getByRole('button', { name: 'Yes, delete everything' })
		.click();
	await expect(page.getByRole('status')).toContainText('All stored data is deleted.');
	await expect(page.getByTestId('restore-offer')).toHaveCount(0);

	await page.reload();
	await expect(page.getByTestId('restore-offer')).toHaveCount(0);
	expect(await storedPhotoCount(page)).toBe(0);
});

test('SPEC-094 do not keep my photo stores nothing beyond the tab', async ({ page }) => {
	await page.goto('/');
	await seedSession(page);
	await page.reload();
	await expect(page.getByTestId('restore-offer')).toBeVisible();

	// Opting out wipes what was stored.
	await page.getByTestId('dont-keep-toggle').check();
	await expect(page.getByTestId('restore-offer')).toHaveCount(0);

	await page.reload();
	await expect(page.getByTestId('restore-offer')).toHaveCount(0);
	expect(await storedPhotoCount(page)).toBe(0);
	expect(await storedPrefKeys(page)).toEqual([]);
});

test('SPEC-092 the app boots offline after the first complete load', async ({ page, context }) => {
	await page.goto('/');
	await expect(
		page.getByRole('heading', { name: 'See your new smile before it is made' })
	).toBeVisible();
	// The service worker is active and controlling the page.
	await page.waitForFunction(
		() => (window as unknown as { __smiledraftSwReady?: boolean }).__smiledraftSwReady === true,
		null,
		{ timeout: 30_000 }
	);

	await context.setOffline(true);
	await page.reload();

	await expect(
		page.getByRole('heading', { name: 'See your new smile before it is made' })
	).toBeVisible();
	await expect(page.getByTestId('storage-section')).toBeVisible();
});

test('SPEC-095 the size is shown and asked on a data-saving connection', async ({ page }) => {
	await page.addInitScript(() => {
		Object.defineProperty(navigator, 'connection', {
			value: { saveData: true, type: 'cellular' },
			configurable: true
		});
	});
	await page.goto('/dev/download-consent');

	const dialog = page.getByTestId('download-consent');
	await expect(dialog).toBeVisible();
	await expect(dialog).toContainText('114 MB');
	await page.getByTestId('consent-skip').click();
	await expect(page.getByTestId('consent-outcome')).toContainText('declined');
	await expect(dialog).toHaveCount(0);
});

test('SPEC-095 no prompt on a plain connection', async ({ page }) => {
	await page.goto('/dev/download-consent');
	await expect(page.getByTestId('consent-outcome')).toContainText('downloaded', {
		timeout: 10_000
	});
	await expect(page.getByTestId('download-consent')).toHaveCount(0);
});
