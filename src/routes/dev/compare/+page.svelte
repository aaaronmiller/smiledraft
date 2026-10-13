<script lang="ts">
	import { onMount } from 'svelte';
	import { get } from 'svelte/store';
	import { buildAnalyticScene } from '$lib/render/analytic-scene';
	import { Renderer } from '$lib/render/renderer';
	import { prepareRenderInputs, type PreparedRender } from '$lib/render/prepare';
	import { compositeInto } from '$lib/render/composite';
	import { mouthBox, zoomTransform, type Box } from '$lib/compare/math';
	import AdjustScreen from '$lib/components/AdjustScreen.svelte';
	import { photo } from '$lib/stores/photo';
	import { visionResult } from '$lib/stores/vision';
	import { segmentResult } from '$lib/stores/segment';
	import { dialValues, resetAdjust, type DialValues } from '$lib/stores/adjust';
	import { clearVariants } from '$lib/stores/variants';
	import type { VisionResult } from '$lib/vision/types';
	import type { SegmentResult } from '$lib/segment/types';

	/**
	 * Dev-only compare bench (WP-09). Builds the deterministic analytic
	 * teeth scene (no photos, no ML), fabricates the photo/vision/segment
	 * stores around it at unit scale (ROI coords == scene coords, so the
	 * renderer's ROI->preview affine is the identity), and mounts the
	 * real AdjustScreen. Kept out of the product flow: no route in the
	 * app links here. Exists so the Playwright compare specs can drive
	 * split view, zoom, variants, grid and undo/redo/reset end to end,
	 * and so expected images can be recomputed independently with a
	 * second renderer instance.
	 */

	let ready = $state(false);
	let error = $state<string | null>(null);

	let scene: ReturnType<typeof buildAnalyticScene> | null = null;
	let previewBitmap: ImageBitmap | null = null;
	let prepared: PreparedRender | null = null;
	let expectedRenderer: Renderer | null = null;
	let expectedCanvas: HTMLCanvasElement | null = null;

	function diffCount(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
		let n = 0;
		for (let i = 0; i < a.length; i += 4) {
			if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) n++;
		}
		return n;
	}

	function stageData(): ImageData {
		const stage = document.querySelector<HTMLCanvasElement>('[data-testid="compare-stage"]');
		if (!stage) throw new Error('no stage canvas');
		const ctx = stage.getContext('2d');
		if (!ctx) throw new Error('no 2d context');
		return ctx.getImageData(0, 0, stage.width, stage.height);
	}

	function bitmapData(bitmap: ImageBitmap): ImageData {
		const c = document.createElement('canvas');
		c.width = bitmap.width;
		c.height = bitmap.height;
		const ctx = c.getContext('2d');
		if (!ctx) throw new Error('no 2d context');
		ctx.drawImage(bitmap, 0, 0);
		return ctx.getImageData(0, 0, c.width, c.height);
	}

	/** The edited photo as the app should currently show it, recomputed independently. */
	function expectedEdited(): ImageData {
		if (!expectedRenderer || !prepared || !previewBitmap || !expectedCanvas)
			throw new Error('harness not ready');
		const dials: DialValues = get(dialValues);
		const out = expectedRenderer.render(dials);
		compositeInto(expectedCanvas, previewBitmap, prepared.toSource, out.image);
		const ctx = expectedCanvas.getContext('2d');
		if (!ctx) throw new Error('no 2d context');
		return ctx.getImageData(0, 0, expectedCanvas.width, expectedCanvas.height);
	}

	onMount(async () => {
		try {
			resetAdjust();
			clearVariants();
			scene = buildAnalyticScene();
			const inp = scene.inputs;
			const w = inp.source.width;
			const h = inp.source.height;

			const srcCanvas = document.createElement('canvas');
			srcCanvas.width = w;
			srcCanvas.height = h;
			srcCanvas.getContext('2d')?.putImageData(inp.source, 0, 0);
			previewBitmap = await createImageBitmap(srcCanvas);

			photo.set({
				id: 'compare-harness',
				schema: 1,
				createdAt: Date.now(),
				source: 'upload',
				format: 'png',
				width: w,
				height: h,
				original: new Blob(),
				upright: previewBitmap,
				analysis: previewBitmap,
				preview: previewBitmap,
				mirrored: false,
				colorSpace: 'srgb',
				workingScale: 1,
				exifOrientation: 1
			});

			// Identity ROI: ROI coords == scene coords, so the render
			// scale k = 768 / 768 = 1 and the ROI->preview affine is the
			// identity (exact compositing, no resampling noise).
			const arch = inp.arches[0];
			if (!arch) throw new Error('scene has no arch');
			const vision: VisionResult = {
				gates: [],
				seed: inp.mOpen,
				mOpen: inp.mOpen,
				roiW: w,
				roiH: h,
				roiTransform: { cx: w / 2, cy: w / 2, roll: 0, scale: 1, size: w }, // identity: ROI coords == image coords
				analysisW: w,
				analysisH: h,
				arches: {
					arches: 'upper',
					bite: null,
					gumUpper: { a: arch.gum.a, b: arch.gum.b, c: arch.gum.c },
					gumLower: null,
					midX: inp.midX,
					mouthW: 768
				},
				divisions: { upper: [...arch.divisions], lower: [], confidence: 0.9 },
				outlineConfidence: 0.9,
				needsReview: false,
				reviewReason: null,
				reveal: { stages: [] },
				timings: {},
				stats: {
					meanLab: { l: 50, a: 0, b: 0 },
					gumLab: { l: inp.gumLab.L, a: inp.gumLab.a, b: inp.gumLab.b },
					cavityLab: { l: inp.cavityLab.L, a: inp.cavityLab.a, b: inp.cavityLab.b },
					seedFraction: 0.5
				}
			};
			visionResult.set(vision);

			const alpha8 = new Uint8Array(inp.alpha.length);
			for (let i = 0; i < alpha8.length; i++) alpha8[i] = Math.round(inp.alpha[i]! * 255);
			const segment: SegmentResult = {
				alpha: alpha8,
				width: w,
				height: h,
				teethBox: null,
				source: 'weights-only',
				confidence: 0.9,
				reviewRequired: false,
				agreement: null,
				modelRevision: 'compare-harness',
				provider: 'wasm',
				timings: { readMs: 0, preprocessMs: 0, runMs: 0, fuseMs: 0, matteMs: 0, totalMs: 0 }
			};
			segmentResult.set(segment);

			// Independent expected-image path: same deterministic inputs.
			prepared = prepareRenderInputs(get(photo)!, vision, segment);
			const glCanvas = document.createElement('canvas');
			expectedRenderer = new Renderer(glCanvas);
			expectedRenderer.setInputs(prepared.inputs);
			expectedCanvas = document.createElement('canvas');
			expectedCanvas.width = w;
			expectedCanvas.height = h;

			ready = true;
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
			return;
		}

		const hooks = {
			get ready() {
				return ready;
			},
			get error() {
				return error;
			},
			/** Differing RGB samples between the stage and the original photo. */
			stageDiffVsSource(): number {
				if (!previewBitmap) throw new Error('harness not ready');
				return diffCount(stageData().data, bitmapData(previewBitmap).data);
			},
			/** Differing RGB samples between the stage and the expected edit. */
			stageDiffVsEdited(): number {
				return diffCount(stageData().data, expectedEdited().data);
			},
			/**
			 * Checksum of the stage canvas (every 13th sample, RGB only):
			 * lets a test prove a dial change on the real AdjustScreen
			 * actually repainted the stage (WP-15 coverage for the WP-09
			 * pre-merge canvas-context bug, which silently no-op'd
			 * compositing and which /dev/render never exercised).
			 */
			stageChecksum(): number {
				const d = stageData().data;
				let sum = 0;
				for (let i = 0; i < d.length; i += 13 * 4) {
					sum = (sum + d[i]! + d[i + 1]! + d[i + 2]!) % 1000000007;
				}
				return sum;
			},
			/** Mouth region in preview coordinates (SPEC-042). */
			mouthBox(): Box {
				if (!scene) throw new Error('harness not ready');
				const inp = scene.inputs;
				return mouthBox(inp.mOpen, inp.source.width, inp.source.height, 0.25);
			},
			/** Expected zoom transform for the toggle (fractions + scale). */
			expectedZoom(): { scale: number; tx: number; ty: number } {
				if (!scene) throw new Error('harness not ready');
				const inp = scene.inputs;
				const box = mouthBox(inp.mOpen, inp.source.width, inp.source.height, 0.25);
				return zoomTransform(box, inp.source.width, inp.source.height);
			}
		};
		(window as unknown as { __compare: typeof hooks }).__compare = hooks;
	});
</script>

<svelte:head>
	<title>Compare test bench | SmileDraft</title>
</svelte:head>

{#if error}
	<p data-testid="compare-error">Harness failed: {error}</p>
{:else if !ready}
	<p>Starting…</p>
{:else}
	<AdjustScreen />
{/if}
