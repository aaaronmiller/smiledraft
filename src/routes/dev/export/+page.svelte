<script lang="ts">
	/**
	 * Dev-only export harness (WP-10). Drives the real export worker with a
	 * synthetic photo derived from the analytic teeth scene (no photos, no
	 * downloads) so the Playwright export specs can verify dimensions, tiling,
	 * metadata stripping, the dentist card and the printable PDF.
	 * Kept out of the product flow: no route in the app links here.
	 */
	import { onMount } from 'svelte';
	import { buildAnalyticScene, SCENE_W } from '$lib/render/analytic-scene';
	import { ExportClient } from '$lib/export/client';
	import type { ExportFormat, ExportVision, ExportSegment } from '$lib/export/types';

	const CROP_X = 80;
	const CROP_Y = 60;
	const ROI = 480; // square crop of the 640x480 scene

	let status = $state('starting');
	let client: ExportClient | null = null;
	let vision: ExportVision | null = null;
	let segment: ExportSegment | null = null;
	let upright: ImageBitmap | null = null;
	let lastPhotoBlob: Blob | null = $state(null);
	let lastCardBlob: Blob | null = $state(null);
	let prevPhotoPixels: ImageData | null = null;

	function cropFloat(field: Float32Array, w: number): Float32Array {
		const out = new Float32Array(ROI * ROI);
		for (let y = 0; y < ROI; y++) {
			for (let x = 0; x < ROI; x++) {
				out[y * ROI + x] = field[(y + CROP_Y) * w + (x + CROP_X)]!;
			}
		}
		return out;
	}

	function cropU8(field: Uint8Array, w: number): Uint8Array {
		const out = new Uint8Array(ROI * ROI);
		for (let y = 0; y < ROI; y++) {
			for (let x = 0; x < ROI; x++) {
				out[y * ROI + x] = field[(y + CROP_Y) * w + (x + CROP_X)]!;
			}
		}
		return out;
	}

	async function buildInputs(): Promise<void> {
		const scene = buildAnalyticScene();
		const src = scene.inputs.source;
		// Crop the scene to the 480x480 ROI; this crop is the "photo".
		const cropped = new ImageData(ROI, ROI);
		for (let y = 0; y < ROI; y++) {
			for (let x = 0; x < ROI; x++) {
				const si = ((y + CROP_Y) * SCENE_W + (x + CROP_X)) * 4;
				const di = (y * ROI + x) * 4;
				cropped.data[di] = src.data[si]!;
				cropped.data[di + 1] = src.data[si + 1]!;
				cropped.data[di + 2] = src.data[si + 2]!;
				cropped.data[di + 3] = 255;
			}
		}
		upright = await createImageBitmap(cropped);

		// Gum curve in ROI coords: y_roi = a(x+ox)^2 + b(x+ox) + c - oy.
		const g = scene.gum;
		const a = g.a;
		const b = 2 * g.a * CROP_X + g.b;
		const c = g.a * CROP_X * CROP_X + g.b * CROP_X + g.c - CROP_Y;

		const alphaCrop = cropFloat(scene.inputs.alpha, SCENE_W);
		const alphaU8 = new Uint8Array(ROI * ROI);
		for (let i = 0; i < alphaU8.length; i++) alphaU8[i] = Math.round(alphaCrop[i]! * 255);
		const mOpenCrop = cropU8(scene.inputs.mOpen, SCENE_W);

		vision = {
			roiW: ROI,
			roiH: ROI,
			analysisW: ROI,
			analysisH: ROI,
			// Identity shifted by the crop offset (roll 0, scale 1).
			roiTransform: { cx: 320, cy: 300, roll: 0, scale: 1, size: ROI },
			mOpen: mOpenCrop,
			arches: {
				gumUpper: { a, b, c },
				gumLower: null,
				bite: null,
				midX: 320 - CROP_X,
				mouthW: 256,
				archCount: 1
			},
			divisions: {
				upper: scene.inputs.arches[0]!.divisions.map((d) => d - CROP_X),
				lower: []
			},
			stats: {
				gumLab: {
					l: scene.inputs.gumLab.L,
					a: scene.inputs.gumLab.a,
					b: scene.inputs.gumLab.b
				},
				cavityLab: {
					l: scene.inputs.cavityLab.L,
					a: scene.inputs.cavityLab.a,
					b: scene.inputs.cavityLab.b
				}
			}
		};
		segment = { width: ROI, height: ROI, alpha: alphaU8 };
	}

	async function blobToPixels(blob: Blob): Promise<ImageData> {
		const bmp = await createImageBitmap(blob);
		const c = document.createElement('canvas');
		c.width = bmp.width;
		c.height = bmp.height;
		const ctx = c.getContext('2d');
		if (!ctx) throw new Error('no 2d context');
		ctx.drawImage(bmp, 0, 0);
		return ctx.getImageData(0, 0, c.width, c.height);
	}

	async function blobBase64(blob: Blob): Promise<string> {
		const buf = new Uint8Array(await blob.arrayBuffer());
		let s = '';
		for (let i = 0; i < buf.length; i += 0x8000) {
			s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
		}
		return btoa(s);
	}

	/**
	 * Uniformly scaled copy of the harness inputs (WP-15, SPEC-205): the
	 * upright bitmap is drawn up to ROI*k, and every geometric field
	 * (roiTransform, analysis size, gum curve, divisions, matte fields) is
	 * scaled by k, so a multi-megapixel export runs the honest tiled path
	 * (tile count and JPEG encode both scale with output area).
	 */
	async function scaledInputs(k: number): Promise<{
		upright: ImageBitmap;
		vision: ExportVision;
		segment: ExportSegment;
		width: number;
		height: number;
	}> {
		if (!upright || !vision || !segment) throw new Error('not ready');
		const w = Math.round(ROI * k);
		const h = Math.round(ROI * k);
		const c = document.createElement('canvas');
		c.width = w;
		c.height = h;
		const ctx = c.getContext('2d');
		if (!ctx) throw new Error('no 2d context');
		ctx.drawImage(upright, 0, 0, w, h);
		const big = await createImageBitmap(c);
		const up = (field: Uint8Array): Uint8Array => {
			const out = new Uint8Array(w * h);
			for (let y = 0; y < h; y++) {
				const sy = Math.min(ROI - 1, Math.floor(y / k));
				for (let x = 0; x < w; x++) {
					out[y * w + x] = field[sy * ROI + Math.min(ROI - 1, Math.floor(x / k))]!;
				}
			}
			return out;
		};
		const g = vision.arches.gumUpper;
		const scaledVision: ExportVision = {
			...vision,
			roiW: w,
			roiH: h,
			analysisW: w,
			analysisH: h,
			roiTransform: {
				cx: vision.roiTransform.cx * k,
				cy: vision.roiTransform.cy * k,
				roll: 0,
				scale: 1,
				size: w
			},
			mOpen: up(vision.mOpen),
			arches: {
				...vision.arches,
				// y = a x^2 + b x + c under x' = kx, y' = ky.
				gumUpper: g ? { a: g.a / k, b: g.b, c: g.c * k } : g,
				midX: vision.arches.midX * k,
				mouthW: vision.arches.mouthW * k
			},
			divisions: {
				upper: vision.divisions.upper.map((d) => d * k),
				lower: vision.divisions.lower.map((d) => d * k)
			}
		};
		return {
			upright: big,
			vision: scaledVision,
			segment: { width: w, height: h, alpha: up(segment.alpha) },
			width: w,
			height: h
		};
	}

	onMount(async () => {
		try {
			await buildInputs();
			client = new ExportClient();
			status = 'ready';
		} catch (e) {
			status = `error: ${e instanceof Error ? e.message : String(e)}`;
			return;
		}

		const hooks = {
			get ready() {
				return status === 'ready';
			},
			get status() {
				return status;
			},
			async runPhoto(
				w: number,
				s: number,
				g: number,
				format: ExportFormat,
				tileSize?: number,
				/** WP-15 (SPEC-205): uniform input scale, e.g. 7.217 for ~12 MP. */
				photoScale?: number
			): Promise<{ width: number; height: number; downscaled: boolean; renderCapped: boolean }> {
				if (!client || !upright || !vision || !segment) throw new Error('not ready');
				const inputs =
					photoScale && photoScale > 1
						? await scaledInputs(photoScale)
						: { upright, vision, segment, width: ROI, height: ROI };
				const res = await client.exportPhoto({
					photoId: 'test-photo',
					upright: inputs.upright,
					vision: inputs.vision,
					segment: inputs.segment,
					params: { w, s, g },
					format,
					tileSize
				});
				if (!res.ok) throw new Error(res.error);
				lastPhotoBlob = res.blob;
				return {
					width: res.width,
					height: res.height,
					downscaled: res.downscaled,
					renderCapped: res.renderCapped
				};
			},
			async photoPixels(): Promise<{ width: number; height: number; data: number[] }> {
				if (!lastPhotoBlob) throw new Error('no photo yet');
				const px = await blobToPixels(lastPhotoBlob);
				return { width: px.width, height: px.height, data: Array.from(px.data) };
			},
			async photoBytes(): Promise<string> {
				if (!lastPhotoBlob) throw new Error('no photo yet');
				return blobBase64(lastPhotoBlob);
			},
			/**
			 * Diff the last photo against the previous call's, in-page
			 * (avoids shipping megabytes through evaluate). Returns the
			 * differing sample count and their bounding box.
			 */
			async diffPhotoPixels(): Promise<{
				diff: number;
				bbox: [number, number, number, number] | null;
			}> {
				if (!lastPhotoBlob) throw new Error('no photo yet');
				const px = await blobToPixels(lastPhotoBlob);
				let diff = 0;
				let bbox: [number, number, number, number] | null = null;
				const prev = prevPhotoPixels;
				if (prev && prev.width === px.width && prev.height === px.height) {
					let minX = px.width;
					let minY = px.height;
					let maxX = -1;
					let maxY = -1;
					for (let y = 0; y < px.height; y++) {
						for (let x = 0; x < px.width; x++) {
							const i = (y * px.width + x) * 4;
							if (
								px.data[i] !== prev.data[i] ||
								px.data[i + 1] !== prev.data[i + 1] ||
								px.data[i + 2] !== prev.data[i + 2]
							) {
								diff++;
								if (x < minX) minX = x;
								if (y < minY) minY = y;
								if (x > maxX) maxX = x;
								if (y > maxY) maxY = y;
							}
						}
					}
					if (diff > 0) bbox = [minX, minY, maxX, maxY];
				}
				prevPhotoPixels = px;
				return { diff, bbox };
			},
			async runCard(
				mouthOnly: boolean,
				format: ExportFormat
			): Promise<{ width: number; height: number }> {
				if (!client) throw new Error('not ready');
				const res = await client.exportCard({
					photoId: 'test-photo',
					params: { w: 0.5, s: 0.2, g: 0 },
					mouthOnly,
					format,
					shade: { name: 'A2', accuracy: 'approximate' },
					date: '13 Oct 2026',
					pdfPage: null
				});
				if (!res.ok) throw new Error(res.error);
				lastCardBlob = res.blob;
				return { width: res.width, height: res.height };
			},
			async cardPixels(): Promise<{ width: number; height: number; data: number[] }> {
				if (!lastCardBlob) throw new Error('no card yet');
				const px = await blobToPixels(lastCardBlob);
				return { width: px.width, height: px.height, data: Array.from(px.data) };
			},
			/**
			 * Checksum of a card region (every 7th sample, RGB only) for
			 * comparing regions across card variants without shipping
			 * megabytes through evaluate.
			 */
			async cardRegionChecksum(x: number, y: number, w: number, h: number): Promise<number> {
				if (!lastCardBlob) throw new Error('no card yet');
				const px = await blobToPixels(lastCardBlob);
				let sum = 0;
				for (let yy = y; yy < y + h; yy += 7) {
					for (let xx = x; xx < x + w; xx += 7) {
						const i = (yy * px.width + xx) * 4;
						sum = (sum + px.data[i]! + px.data[i + 1]! + px.data[i + 2]!) % 1000000007;
					}
				}
				return sum;
			},
			async runPdf(page: 'letter' | 'a4'): Promise<string> {
				if (!client) throw new Error('not ready');
				const res = await client.exportCard({
					photoId: 'test-photo',
					params: { w: 0.5, s: 0.2, g: 0 },
					mouthOnly: false,
					format: 'jpeg',
					shade: null,
					date: '13 Oct 2026',
					pdfPage: page
				});
				if (!res.ok) throw new Error(res.error);
				return blobBase64(res.blob);
			},
			async cardBytes(): Promise<string> {
				if (!lastCardBlob) throw new Error('no card yet');
				return blobBase64(lastCardBlob);
			}
		};
		(window as unknown as { __export: typeof hooks }).__export = hooks;
	});
</script>

<main>
	<h1>Export harness</h1>
	<p data-testid="harness-status">{status}</p>
	{#if lastCardBlob}
		<div class="print-only" data-testid="print-card">
			<img src={URL.createObjectURL(lastCardBlob)} alt="Dentist card print preview" />
		</div>
	{/if}
</main>

<style>
	.print-only {
		display: none;
	}
	@media print {
		/* App chrome stays off the printed card. */
		:global(header.topbar) {
			display: none;
		}
		main > :not(.print-only) {
			display: none;
		}
		.print-only {
			display: block;
		}
		.print-only img {
			width: 100%;
			height: auto;
			max-height: calc(100vh - 20mm);
			object-fit: contain;
		}
		@page {
			size: auto;
			margin: 10mm;
		}
	}
</style>
