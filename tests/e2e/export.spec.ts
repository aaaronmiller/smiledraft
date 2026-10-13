/**
 * WP-10 export e2e (Chromium + SwiftShader WebGL2).
 *
 * Drives the real export worker through the /dev/export harness with a
 * synthetic photo (no photos, no models): full-resolution export
 * dimensions, tiled-composite equivalence, metadata stripping, dentist
 * card content and variants, one-page printable PDF, print legibility and
 * the SPEC-220 no-off-device-requests gate.
 *
 * SPEC-050, SPEC-051, SPEC-052, SPEC-054, SPEC-101, SPEC-220.
 */
import { expect, test, type Page } from '@playwright/test';

test.use({ viewport: { width: 1280, height: 900 } });

async function gotoHarness(page: Page): Promise<void> {
	await page.goto('/dev/export');
	await expect(page.getByTestId('harness-status')).toHaveText('ready', { timeout: 60_000 });
}

function evalHooks(page: Page, expr: string): Promise<unknown> {
	return page.evaluate(`window.__export.${expr}`);
}

async function runPhoto(
	page: Page,
	w: number,
	s: number,
	g: number,
	format: 'jpeg' | 'png',
	tileSize?: number
): Promise<{ width: number; height: number; downscaled: boolean; renderCapped: boolean }> {
	const tileArg = tileSize === undefined ? '' : `, ${tileSize}`;
	return (await evalHooks(page, `runPhoto(${w}, ${s}, ${g}, '${format}'${tileArg})`)) as {
		width: number;
		height: number;
		downscaled: boolean;
		renderCapped: boolean;
	};
}

/** Scan JPEG bytes for APP1 segments carrying EXIF or XMP metadata. */
function jpegMetadataSegments(bytes: Uint8Array): string[] {
	const found: string[] = [];
	if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return ['not-a-jpeg'];
	let i = 2;
	while (i + 4 < bytes.length) {
		if (bytes[i] !== 0xff) break;
		const marker = bytes[i + 1]!;
		if (marker === 0xd9) break; // EOI
		if (marker === 0xda) break; // SOS: image data follows
		if (marker < 0xe0 || marker > 0xef) {
			i += 2;
			continue;
		}
		const len = (bytes[i + 2]! << 8) | bytes[i + 3]!;
		const data = bytes.subarray(i + 4, i + 2 + len);
		const head = new TextDecoder('latin1').decode(data.subarray(0, 32));
		if (head.startsWith('Exif\0\0')) found.push('APP1/Exif');
		if (head.startsWith('http://ns.adobe.com/xap/')) found.push('APP1/XMP');
		i += 2 + len;
	}
	return found;
}

function b64ToBytes(b64: string): Uint8Array {
	return Uint8Array.from(Buffer.from(b64, 'base64'));
}

function pdfPageCount(bytes: Uint8Array): number {
	const text = new TextDecoder('latin1').decode(bytes);
	const m = text.match(/\/Type\s*\/Page(?!s)/g);
	return m ? m.length : 0;
}

test.describe('SPEC-050 full-resolution export', () => {
	test('SPEC-050 exported dimensions equal the original', async ({ page }) => {
		await gotoHarness(page);
		const res = await runPhoto(page, 0.5, 0.2, 0, 'jpeg');
		// The synthetic upright is 480x480.
		expect(res.width).toBe(480);
		expect(res.height).toBe(480);
		expect(res.downscaled).toBe(false);
		expect(res.renderCapped).toBe(false);
	});

	test('SPEC-050 PNG export keeps the original dimensions', async ({ page }) => {
		await gotoHarness(page);
		const res = await runPhoto(page, -0.3, 0, 0.4, 'png');
		expect(res.width).toBe(480);
		expect(res.height).toBe(480);
	});

	test('SPEC-050 tiled composite matches the single-pass composite', async ({ page }) => {
		test.setTimeout(120_000);
		await gotoHarness(page);
		await runPhoto(page, 0.5, 0.3, -0.2, 'png', 4096);
		await evalHooks(page, `diffPhotoPixels()`); // baseline: no previous
		await runPhoto(page, 0.5, 0.3, -0.2, 'png', 128);
		const { diff, bbox } = (await evalHooks(page, `diffPhotoPixels()`)) as {
			diff: number;
			bbox: [number, number, number, number] | null;
		};
		expect({ diff, bbox }).toEqual({ diff: 0, bbox: null });
	});

	test('SPEC-050 exported JPEG carries no EXIF or XMP metadata', async ({ page }) => {
		await gotoHarness(page);
		await runPhoto(page, 0.5, 0, 0, 'jpeg');
		const b64 = (await evalHooks(page, `photoBytes()`)) as string;
		const bytes = b64ToBytes(b64);
		expect(jpegMetadataSegments(bytes)).toEqual([]);
	});
});

test.describe('SPEC-051/SPEC-054 dentist card', () => {
	test('SPEC-051 card image is 1800x2400', async ({ page }) => {
		await gotoHarness(page);
		await runPhoto(page, 0.5, 0.2, 0, 'jpeg');
		const res = (await evalHooks(page, `runCard(false, 'jpeg')`)) as {
			width: number;
			height: number;
		};
		expect(res.width).toBe(1800);
		expect(res.height).toBe(2400);
	});

	test('SPEC-054 mouth-only card shows the mouth row, not the face', async ({ page }) => {
		await gotoHarness(page);
		await runPhoto(page, 0.5, 0.2, 0, 'jpeg');
		// Full card: face row at y 300, mouth row at y 960 (810x540 slots).
		await evalHooks(page, `runCard(false, 'png')`);
		const faceSum = (await evalHooks(page, `cardRegionChecksum(90, 300, 810, 540)`)) as number;
		const mouthSumFull = (await evalHooks(page, `cardRegionChecksum(90, 960, 810, 540)`)) as number;
		// Mouth-only card: mouth row moves to y 300.
		await evalHooks(page, `runCard(true, 'png')`);
		const topSumMouthOnly = (await evalHooks(
			page,
			`cardRegionChecksum(90, 300, 810, 540)`
		)) as number;
		// The mouth-only top row is the mouth close-up, not the face.
		expect(topSumMouthOnly).toBe(mouthSumFull);
		expect(topSumMouthOnly).not.toBe(faceSum);
	});
});

test.describe('SPEC-052 printable PDF', () => {
	for (const size of ['letter', 'a4'] as const) {
		test(`SPEC-052 ${size} PDF is one page and carries the disclaimer`, async ({ page }) => {
			await gotoHarness(page);
			await runPhoto(page, 0.5, 0.2, 0, 'jpeg');
			const b64 = (await evalHooks(page, `runPdf('${size}')`)) as string;
			const bytes = b64ToBytes(b64);
			expect(new TextDecoder().decode(bytes.subarray(0, 5))).toBe('%PDF-');
			expect(pdfPageCount(bytes)).toBe(1);
			// SPEC-101: the visual-aid statement is on the printable card.
			const text = new TextDecoder('latin1').decode(bytes);
			expect(text).toContain('Visual aid only');
		});
	}
});

test.describe('SPEC-051 print legibility', () => {
	test('SPEC-051 card prints on one letter page with no clipped content', async ({ page }) => {
		await gotoHarness(page);
		await runPhoto(page, 0.5, 0.2, 0, 'jpeg');
		await evalHooks(page, `runCard(false, 'jpeg')`);
		await page.emulateMedia({ media: 'print' });
		const pdf = await page.pdf({ format: 'Letter' });
		expect(pdfPageCount(pdf)).toBe(1);
		const shot = await page.screenshot();
		expect(shot.length).toBeGreaterThan(10_000);
		const overflow = await page.evaluate(
			`document.scrollingElement ? document.scrollingElement.scrollWidth - window.innerWidth : 0`
		);
		expect(overflow).toBeLessThanOrEqual(1);
	});

	test('SPEC-051 card prints on one A4 page', async ({ page }) => {
		await gotoHarness(page);
		await runPhoto(page, 0.5, 0.2, 0, 'jpeg');
		await evalHooks(page, `runCard(false, 'jpeg')`);
		await page.emulateMedia({ media: 'print' });
		const pdf = await page.pdf({ format: 'A4' });
		expect(pdfPageCount(pdf)).toBe(1);
	});
});

test.describe('SPEC-220 privacy', () => {
	test('SPEC-220 the export flow makes no off-device network requests', async ({ page }) => {
		const offDevice: string[] = [];
		// Port-agnostic (decision 0090): only http(s) requests to a
		// non-local host count as off-device; data:/blob: never leave.
		await page.route('**/*', (route) => {
			const url = new URL(route.request().url());
			if (
				(url.protocol === 'http:' || url.protocol === 'https:') &&
				url.hostname !== '127.0.0.1' &&
				url.hostname !== 'localhost'
			) {
				offDevice.push(route.request().url());
			}
			return route.continue();
		});
		await gotoHarness(page);
		await runPhoto(page, 0.5, 0.2, 0, 'jpeg');
		await evalHooks(page, `runCard(false, 'jpeg')`);
		await evalHooks(page, `runPdf('letter')`);
		expect(offDevice).toEqual([]);
	});
});
