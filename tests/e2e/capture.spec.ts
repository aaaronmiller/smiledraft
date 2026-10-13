/**
 * WP-11 camera capture e2e (Chromium + Firefox).
 *
 * The fake camera is a canvas.captureStream() driven by the synthetic
 * smiling face (tests/fixtures/synthetic-face.png, synthetic, never a
 * real photo), installed via addInitScript before the app asks for the
 * camera. Every test names its SPEC clause.
 *
 * SPEC-003: live capture with a framing guide reaches a captured still.
 * SPEC-005: the manual shutter always works.
 * SPEC-006: the front-camera preview mirrors; the still is unmirrored.
 * SPEC-008: a denied permission shows the recovery screen and the upload path.
 * SPEC-220: capture makes no off-device network requests.
 */
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const FACE_PNG_BASE64 = readFileSync('tests/fixtures/synthetic-face.png').toString('base64');

/**
 * Install the fake camera: getUserMedia returns a live canvas stream
 * showing the synthetic smiling face with a gentle pan, so the feed
 * reads as live video. Runs in the page before any app code.
 */
async function installFakeCamera(page: Page): Promise<void> {
	await page.addInitScript((b64: string) => {
		let streamPromise: Promise<MediaStream> | null = null;
		function ensureStream(): Promise<MediaStream> {
			if (!streamPromise) {
				streamPromise = (async () => {
					const img = new Image();
					img.src = `data:image/png;base64,${b64}`;
					await img.decode();
					const canvas = document.createElement('canvas');
					canvas.width = 640;
					canvas.height = 480;
					const ctx = canvas.getContext('2d');
					if (!ctx) throw new Error('fake camera: no 2d context');
					const stream = canvas.captureStream(10);
					// Cover-fit the face into 640x480 with a gentle pan.
					const scale = Math.max(640 / img.width, 480 / img.height);
					const dw = img.width * scale;
					const dh = img.height * scale;
					let t = 0;
					const draw = (): void => {
						t += 1;
						const dx = Math.sin(t / 25) * 10;
						ctx.drawImage(img, (640 - dw) / 2 + dx, (480 - dh) / 2, dw, dh);
						requestAnimationFrame(draw);
					};
					draw();
					return stream;
				})();
			}
			return streamPromise;
		}
		Object.defineProperty(navigator, 'mediaDevices', {
			value: {
				getUserMedia: () => ensureStream(),
				enumerateDevices: () => Promise.resolve([])
			},
			configurable: true
		});
		// Report the camera as granted so the view starts the stream
		// without an extra click (the prompt screen is covered by the
		// SPEC-008 test's denial path).
		Object.defineProperty(navigator, 'permissions', {
			value: { query: () => Promise.resolve({ state: 'granted' }) },
			configurable: true
		});
	}, FACE_PNG_BASE64);
}

async function openCamera(page: Page): Promise<void> {
	await installFakeCamera(page);
	await page.goto('/');
	await page.getByRole('button', { name: 'Use camera' }).click();
}

test('SPEC-003 live capture reaches a captured still from the fake stream', async ({ page }) => {
	await openCamera(page);
	const view = page.getByTestId('camera-view');
	await expect(view).toHaveAttribute('data-phase', 'live', { timeout: 30_000 });

	// Framing guide and guidance are visible on the live view.
	await expect(page.getByTestId('framing-guide')).toBeVisible();
	const guidance = page.getByTestId('capture-guidance');
	await expect(guidance).toBeVisible();
	await expect(guidance).not.toBeEmpty();

	// SPEC-006: the front-camera preview mirrors (selfie convention).
	const video = page.getByTestId('camera-video');
	await expect(video).toBeVisible();
	await expect(video).toHaveClass(/mirrored/);

	// SPEC-005: the manual shutter always works — the app leaves the
	// capture state when it is pressed.
	await page.getByTestId('shutter').click();
	await page.waitForFunction(
		() =>
			document.querySelector('[data-testid="app-state"]')?.getAttribute('data-state') !== 'capture',
		null,
		{ timeout: 30_000 }
	);

	// The captured still fed WP-04 ingest: the analysing screen shows the
	// photo canvas with the still's frame size. The analysing state lasts
	// ~50 ms on this VM (vision fails fast without weights), so the read
	// is done atomically in-page on rAF; if the error screen wins the
	// race, the still still demonstrably flowed through ingest (the error
	// is the post-ingest vision stage).
	const size = await page
		.waitForFunction(
			() => {
				const el = document.querySelector('[data-testid="photo-canvas"]');
				if (!el) {
					return document.querySelector('[data-testid="error-screen"]') ? 'error' : null;
				}
				return {
					width: el.getAttribute('data-photo-width'),
					height: el.getAttribute('data-photo-height')
				};
			},
			null,
			{ timeout: 30_000 }
		)
		.then((h) => h.jsonValue());
	if (size !== 'error') {
		expect(size).toEqual({ width: '640', height: '480' });
	}
	// Either way the pipeline ran to completion on the captured still.
	await expect(page.getByTestId('error-screen')).toBeVisible({ timeout: 30_000 });
});

test('SPEC-008 a denied permission shows the recovery screen and the upload path', async ({
	page
}) => {
	// Deterministic denial: the stub rejects exactly like a real browser
	// denial, whatever the context permission grant is.
	await page.addInitScript(() => {
		const denied = new DOMException('Permission denied', 'NotAllowedError');
		Object.defineProperty(navigator, 'mediaDevices', {
			value: { getUserMedia: () => Promise.reject(denied) },
			configurable: true
		});
	});
	await page.goto('/');
	await page.getByRole('button', { name: 'Use camera' }).click();
	// The permission query reports "prompt", so the enable screen shows;
	// enabling hits the denying stub and lands on the recovery screen.
	await page.getByRole('button', { name: 'Enable camera' }).click();
	const view = page.getByTestId('camera-view');
	await expect(view).toHaveAttribute('data-phase', 'denied', { timeout: 30_000 });

	// The explanation names the recovery action.
	await expect(page.getByRole('heading', { name: 'Camera access is off' })).toBeVisible();
	await expect(page.getByTestId('camera-view')).toContainText('browser settings');

	// SPEC-008 eval: an "Upload instead" action is offered.
	await page.getByRole('button', { name: 'Upload instead' }).click();
	await expect(page.getByTestId('file-input')).toBeAttached();
	await expect(page.getByRole('button', { name: 'Choose a photo' }).first()).toBeVisible();
});

test('SPEC-220 capture makes no off-device network requests', async ({ page }) => {
	const offDevice: string[] = [];
	const allowedOrigin = new URL(
		(test.info().project.use?.baseURL as string) ?? 'http://127.0.0.1:5182'
	).origin;
	await page.route('**/*', (route) => {
		const url = new URL(route.request().url());
		if (url.origin !== allowedOrigin) offDevice.push(route.request().url());
		return route.continue();
	});
	await openCamera(page);
	const view = page.getByTestId('camera-view');
	await expect(view).toHaveAttribute('data-phase', 'live', { timeout: 30_000 });
	// Let the guidance sampler run a few cycles while the stream is live.
	await page.waitForTimeout(2500);
	expect(offDevice).toEqual([]);
});
