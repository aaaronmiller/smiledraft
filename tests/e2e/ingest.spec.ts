/**
 * WP-04 ingest e2e (SPEC-001, SPEC-002, SPEC-104, SPEC-210).
 *
 * Runs on Chromium, Firefox and WebKit (playwright projects). Every test
 * uploads a synthetic fixture through the real file picker and asserts on
 * the rendered canvas, so the full pipeline (sniff -> decode -> EXIF
 * orientation -> worker HEIC conversion -> state machine) is exercised.
 */
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { join } from 'node:path';
import sharp from 'sharp';

const FIXTURES = new URL('../fixtures/', import.meta.url).pathname;

const JPEG_FIXTURES = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `synthetic-orient-${n}.jpg`);
const FORMAT_FIXTURES = ['synthetic-face.png', 'synthetic-face.webp', 'synthetic-face.heic'];

test.describe.configure({ mode: 'serial' });

/** Upload a fixture through the capture screen's file input. */
async function uploadFixture(page: Page, name: string): Promise<void> {
	await page.goto('/');
	await page.getByRole('button', { name: 'Choose a photo' }).click();
	await expect(page.getByTestId('capture-screen')).toBeVisible();
	await page.setInputFiles('[data-testid="file-input"]', join(FIXTURES, name));
}

/** Downscaled RGB of the expected upright base image (64x48). */
async function expectedBase(): Promise<Buffer> {
	const { data } = await sharp(join(FIXTURES, 'synthetic-face.png'))
		.resize(64, 48)
		.removeAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	return data;
}

/**
 * Atomically capture the analysing canvas the moment it exists: its
 * dimensions and a downscaled sample, in a single in-page step. The
 * analysing state is transient on this VM (vision fails fast without
 * weights, ~50 ms), so separate locate-then-read calls race the
 * analysing -> error transition (decision 0093).
 */
async function captureAnalysingCanvas(
	page: Page
): Promise<{ width: string | null; height: string | null; sample: number[] }> {
	const handle = await page.waitForFunction(
		() => {
			const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="photo-canvas"]');
			if (!canvas) return null;
			const small = document.createElement('canvas');
			small.width = 64;
			small.height = 48;
			const ctx = small.getContext('2d');
			if (!ctx) return null;
			ctx.drawImage(canvas, 0, 0, 64, 48);
			const pixels = ctx.getImageData(0, 0, 64, 48).data;
			const sample: number[] = [];
			for (let i = 0; i < pixels.length; i += 4) {
				sample.push(pixels[i]!, pixels[i + 1]!, pixels[i + 2]!);
			}
			return {
				width: canvas.getAttribute('data-photo-width'),
				height: canvas.getAttribute('data-photo-height'),
				sample
			};
		},
		null,
		{ timeout: 60_000 }
	);
	return (await handle.jsonValue()) as {
		width: string | null;
		height: string | null;
		sample: number[];
	};
}

function meanAbsDiff(a: Buffer, b: number[]): number {
	let total = 0;
	for (let i = 0; i < a.length; i++) total += Math.abs((a[i] ?? 0) - (b[i] ?? 0));
	return total / a.length;
}

test.describe('SPEC-001 format matrix', () => {
	for (const name of [...JPEG_FIXTURES.slice(0, 1), ...FORMAT_FIXTURES]) {
		test(`SPEC-001 ${name} ingests and displays`, async ({ page }) => {
			test.setTimeout(120_000);
			await uploadFixture(page, name);
			const { width, height, sample } = await captureAnalysingCanvas(page);
			// Upright dimensions of the synthetic face.
			expect(width).toBe('640');
			expect(height).toBe('480');
			const diff = meanAbsDiff(await expectedBase(), sample);
			// JPEG/WebP/PNG re-encode noise is small; a wrong image differs hugely.
			const threshold = name.endsWith('.heic') ? 25 : 15;
			expect(diff, `${name} mean abs diff vs base`).toBeLessThan(threshold);
		});
	}
});

test.describe('SPEC-002 EXIF orientation matrix', () => {
	for (let n = 1; n <= 8; n++) {
		test(`SPEC-002 orientation ${n} displays upright`, async ({ page }) => {
			test.setTimeout(120_000);
			await uploadFixture(page, `synthetic-orient-${n}.jpg`);
			const { width, height, sample } = await captureAnalysingCanvas(page);
			// Every variant must come out upright at the base dimensions.
			expect(width).toBe('640');
			expect(height).toBe('480');
			const diff = meanAbsDiff(await expectedBase(), sample);
			expect(diff, `orientation ${n} mean abs diff vs upright base`).toBeLessThan(15);
		});
	}
});

test.describe('ingest failures', () => {
	test('SPEC-001 a corrupt file shows the error screen with the good-photo example', async ({
		page
	}) => {
		await uploadFixture(page, 'synthetic-corrupt.jpg');
		await expect(page.getByTestId('error-screen')).toBeVisible({ timeout: 30_000 });
		await expect(page.getByText('This photo could not be opened.')).toBeVisible();
		// SPEC-102: the good-photo example appears with every photo error.
		await expect(page.getByText('What makes a good photo')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Choose another photo' })).toBeVisible();
	});

	test('SPEC-001 a non-photo file is rejected with a plain-language message', async ({ page }) => {
		await uploadFixture(page, 'synthetic-not-a-photo.txt');
		await expect(page.getByTestId('error-screen')).toBeVisible({ timeout: 30_000 });
		await expect(page.getByText('This file is not a photo format we can open.')).toBeVisible();
		await expect(page.getByText('What makes a good photo')).toBeVisible();
	});

	test('pipeline section 1 a tiny photo is rejected with a plain-language message', async ({
		page
	}) => {
		await uploadFixture(page, 'synthetic-tiny.jpg');
		await expect(page.getByTestId('error-screen')).toBeVisible({ timeout: 30_000 });
		await expect(page.getByText('This photo is too small to work with.')).toBeVisible();
	});

	test('SPEC-210 choosing another photo returns to capture', async ({ page }) => {
		await uploadFixture(page, 'synthetic-corrupt.jpg');
		await expect(page.getByTestId('error-screen')).toBeVisible({ timeout: 30_000 });
		await page.getByRole('button', { name: 'Choose another photo' }).click();
		await expect(page.getByTestId('capture-screen')).toBeVisible();
		await expect(page.getByTestId('app-state')).toHaveAttribute('data-state', 'capture');
	});
});

test.describe('SPEC-104 mirrored-selfie question', () => {
	test('SPEC-104 a front-camera photo asks once whether it is mirrored', async ({ page }) => {
		test.setTimeout(120_000);
		await uploadFixture(page, 'synthetic-front-camera.jpg');
		// The mirror dialog lives inside the analysing screen, which is
		// transient on this VM (vision fails fast without weights, ~50
		// ms): find it and answer it atomically in-page so no
		// locate-then-act race can miss it (decision 0093 pattern).
		await page.waitForFunction(
			() => {
				const dialog = document.querySelector('[data-testid="mirror-question"]');
				if (!dialog) return false;
				const btn = [...dialog.querySelectorAll('button')].find((b) =>
					b.textContent?.includes('No, back camera')
				) as HTMLButtonElement | undefined;
				if (!btn) return false;
				btn.click();
				return true;
			},
			null,
			{ timeout: 60_000 }
		);
		await expect(page.getByTestId('mirror-question')).toBeHidden();
	});

	test('SPEC-104 a photo without camera metadata asks nothing', async ({ page }) => {
		test.setTimeout(120_000);
		await uploadFixture(page, 'synthetic-face.png');
		// Wait for the flow to settle past analysing (error screen: no
		// weights), then assert the question never appeared.
		await expect(page.getByTestId('error-screen')).toBeVisible({ timeout: 60_000 });
		await expect(page.getByTestId('mirror-question')).toBeHidden();
	});
});

test('SPEC-210 the state attribute follows capture to loading to analysing', async ({ page }) => {
	test.setTimeout(120_000);
	await page.goto('/');
	await page.getByRole('button', { name: 'Choose a photo' }).click();
	const main = page.getByTestId('app-state');
	await expect(main).toHaveAttribute('data-state', 'capture');
	// Record every state change; the observer catches even fast transitions.
	await page.evaluate(() => {
		const el = document.querySelector('[data-testid="app-state"]');
		(window as unknown as { __states: string[] }).__states = [];
		if (!el) return;
		new MutationObserver(() => {
			const state = el.getAttribute('data-state');
			if (state) (window as unknown as { __states: string[] }).__states.push(state);
		}).observe(el, { attributes: true, attributeFilter: ['data-state'] });
	});
	await page.setInputFiles('[data-testid="file-input"]', join(FIXTURES, 'synthetic-face.png'));
	await expect(main).toHaveAttribute('data-state', 'analysing', { timeout: 60_000 });
	const states = await page.evaluate(() => (window as unknown as { __states: string[] }).__states);
	expect(states).toContain('loading');
	expect(states[states.length - 1]).toBe('analysing');
	expect(states.indexOf('loading')).toBeLessThan(states.indexOf('analysing'));
});

test('SPEC-240 axe: zero violations on the capture and error screens', async ({ page }) => {
	test.setTimeout(120_000);
	await page.goto('/');
	await page.getByRole('button', { name: 'Choose a photo' }).click();
	await expect(page.getByTestId('capture-screen')).toBeVisible();
	const captureResults = await new AxeBuilder({ page })
		.withTags(['wcag2a', 'wcag2aa', 'wcag22a', 'wcag22aa'])
		.analyze();
	expect(captureResults.violations).toEqual([]);

	await page.setInputFiles('[data-testid="file-input"]', join(FIXTURES, 'synthetic-corrupt.jpg'));
	await expect(page.getByTestId('error-screen')).toBeVisible({ timeout: 30_000 });
	const errorResults = await new AxeBuilder({ page })
		.withTags(['wcag2a', 'wcag2aa', 'wcag22a', 'wcag22aa'])
		.analyze();
	expect(errorResults.violations).toEqual([]);
});
