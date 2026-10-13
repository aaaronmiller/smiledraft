<script lang="ts">
	/**
	 * Dev-only fix-tools harness (WP-08).
	 *
	 * Builds the deterministic analytic teeth scene (no photos, no ML weights),
	 * seeds the photo/vision/segment stores with a deliberately broken
	 * outline, and mounts the real FixToolsScreen (or the ErrorScreen for
	 * the SPEC-017 manual-marking path with ?mode=manual). Playwright
	 * drives the real UI: three taps fix the outline, division drags
	 * change the spacing render, zoom reaches 400%+.
	 *
	 * Kept out of the product flow: no route in the app links here.
	 */
	import { onMount } from 'svelte';
	import { get } from 'svelte/store';
	import { buildAnalyticScene, type AnalyticScene } from '$lib/render/analytic-scene';
	import { Renderer } from '$lib/render/renderer';
	import { hardOutlineBox } from '$lib/outline/rederive';
	import FixToolsScreen from '$lib/components/FixToolsScreen.svelte';
	import ErrorScreen from '$lib/components/ErrorScreen.svelte';
	import { photo } from '$lib/stores/photo';
	import { visionResult, visionBlocked } from '$lib/stores/vision';
	import { segmentResult } from '$lib/stores/segment';
	import { appState } from '$lib/stores/appState';
	import {
		finishStroke,
		outlineDivisions,
		paintStrokeLive,
		redoOutline,
		setOutlineDivisions,
		startStroke,
		tapAdd,
		tapRemove,
		undoOutline,
		workingOutline
	} from '$lib/stores/outline';
	import type { IngestedPhoto } from '$lib/ingest/types';
	import type { VisionResult } from '$lib/vision/types';
	import type { SegmentResult } from '$lib/segment/types';

	const SCENE_W = 640;
	const SCENE_H = 480;

	/**
	 * Deliberate defects in scene coords (== analysis coords here):
	 * two missing tooth chunks (tap-to-add) and one spurious blob over
	 * the lip (tap-to-remove).
	 */
	const DEFECTS = [
		{ x: 190, y: 315, mode: 'add' as const, x0: 180, x1: 200, y0: 300, y1: 330 },
		{ x: 372, y: 300, mode: 'add' as const, x0: 362, x1: 382, y0: 285, y1: 315 },
		{ x: 250, y: 260, mode: 'remove' as const, x0: 240, x1: 260, y0: 250, y1: 270 }
	];

	let mode = $state<'fix' | 'manual'>('fix');
	let groundTruth: Uint8Array | null = null;
	let renderCanvas: HTMLCanvasElement | null = null;
	/** True once the stores are seeded; children mount only after. */
	let seeded = $state(false);
	/** Cached analytic scene for the render-footprint path. */
	let scene: AnalyticScene | null = null;

	function zeroTimings() {
		return { readMs: 0, preprocessMs: 0, runMs: 0, fuseMs: 0, matteMs: 0, totalMs: 0 };
	}

	async function seedFix(): Promise<void> {
		const sc = buildAnalyticScene();
		scene = sc;
		const c = document.createElement('canvas');
		c.width = SCENE_W;
		c.height = SCENE_H;
		const ctx = c.getContext('2d');
		if (!ctx) throw new Error('2d context unavailable');
		ctx.putImageData(sc.inputs.source, 0, 0);
		const bitmap = await createImageBitmap(c);
		const fakePhoto: IngestedPhoto = {
			id: 'fixtools-test-photo',
			schema: 1,
			createdAt: Date.now(),
			source: 'upload',
			format: 'png',
			width: SCENE_W,
			height: SCENE_H,
			original: new Blob(),
			upright: bitmap,
			analysis: bitmap,
			preview: bitmap,
			mirrored: null,
			colorSpace: 'srgb',
			workingScale: 1,
			exifOrientation: 1
		};
		photo.set(fakePhoto);

		// Ground-truth outline from the analytic alpha.
		const truth = new Uint8Array(SCENE_W * SCENE_H);
		for (let i = 0; i < truth.length; i++) truth[i] = (sc.inputs.alpha[i] ?? 0) > 0.5 ? 1 : 0;
		groundTruth = truth;

		// Deliberately broken outline.
		const broken = truth.slice();
		for (const d of DEFECTS) {
			for (let y = d.y0; y < d.y1; y++) {
				for (let x = d.x0; x < d.x1; x++) broken[y * SCENE_W + x] = d.mode === 'add' ? 0 : 1;
			}
		}
		const alpha8 = new Uint8Array(SCENE_W * SCENE_H);
		for (let i = 0; i < alpha8.length; i++) alpha8[i] = (broken[i] ?? 0) > 0 ? 255 : 0;
		const seg: SegmentResult = {
			alpha: alpha8,
			width: SCENE_W,
			height: SCENE_H,
			teethBox: hardOutlineBox(broken, SCENE_W, SCENE_H),
			source: 'refined',
			confidence: 0.9,
			reviewRequired: true,
			agreement: 0.9,
			modelRevision: 'fixtools-harness',
			provider: 'harness',
			timings: zeroTimings()
		};
		segmentResult.set(seg);

		const v: VisionResult = {
			gates: [],
			seed: broken.slice(),
			mOpen: sc.inputs.mOpen.slice(),
			roiW: SCENE_W,
			roiH: SCENE_H,
			// Identity ROI->image mapping: the square ROI parametrisation
			// needs cx = cy = size / 2 for (u, v) to map to itself.
			roiTransform: { cx: SCENE_W / 2, cy: SCENE_W / 2, roll: 0, scale: 1, size: SCENE_W },
			analysisW: SCENE_W,
			analysisH: SCENE_H,
			arches: {
				arches: 'upper',
				bite: null,
				gumUpper: sc.gum,
				gumLower: null,
				midX: 320,
				mouthW: 600
			},
			divisions: {
				upper: sc.inputs.arches[0]?.divisions ?? [],
				lower: [],
				confidence: 0.9
			},
			outlineConfidence: 0.9,
			needsReview: true,
			reviewReason: 'The outline missed some teeth.',
			reveal: { stages: [] },
			timings: {},
			stats: {
				meanLab: { l: 70, a: 2, b: 12 },
				gumLab: { l: 45, a: 30, b: 15 },
				cavityLab: { l: 12, a: 10, b: 6 },
				seedFraction: 0.8
			}
		};
		visionResult.set(v);
	}

	async function seedManual(): Promise<void> {
		// Photo only, plus a blocking gate: the error screen offers
		// "Mark my teeth myself" (SPEC-015/017).
		const c = document.createElement('canvas');
		c.width = SCENE_W;
		c.height = SCENE_H;
		const ctx = c.getContext('2d');
		if (!ctx) throw new Error('2d context unavailable');
		const scene = buildAnalyticScene();
		ctx.putImageData(scene.inputs.source, 0, 0);
		const bitmap = await createImageBitmap(c);
		const fakePhoto: IngestedPhoto = {
			id: 'fixtools-manual-photo',
			schema: 1,
			createdAt: Date.now(),
			source: 'upload',
			format: 'png',
			width: SCENE_W,
			height: SCENE_H,
			original: new Blob(),
			upright: bitmap,
			analysis: bitmap,
			preview: bitmap,
			mirrored: null,
			colorSpace: 'srgb',
			workingScale: 1,
			exifOrientation: 1
		};
		photo.set(fakePhoto);
		visionBlocked.set([{ code: 'MOUTH_CLOSED', severity: 'block' }]);
		// Replicate the real app flow: the analysing screen lands on the
		// error state for a blocking gate (SPEC-015).
		appState.reset('error');
	}

	function outlineIoU(): number {
		const hard = workingOutline();
		if (!hard || !groundTruth) return 0;
		let inter = 0;
		let union = 0;
		for (let i = 0; i < hard.length; i++) {
			const a = (hard[i] ?? 0) > 0;
			const b = (groundTruth[i] ?? 0) > 0;
			if (a && b) inter++;
			if (a || b) union++;
		}
		return union === 0 ? 0 : inter / union;
	}

	let sharedRenderer: Renderer | null = null;

	/**
	 * Render the analytic scene through the real WebGL2 renderer with the
	 * CURRENT outline (the segment store's soft alpha) and the current
	 * division overrides. This is the renderer's proven direct-inputs
	 * path (the /dev/render harness); it proves edits re-run through the
	 * renderer without depending on the prepare path's arch scaling.
	 */
	function renderCurrent(params: { w: number; s: number; g: number }): ImageData {
		if (!renderCanvas || !scene) throw new Error('harness not ready');
		const seg = get(segmentResult);
		const v = get(visionResult);
		if (!seg) throw new Error('no segment result');
		const alpha = new Float32Array(SCENE_W * SCENE_H);
		for (let i = 0; i < alpha.length; i++) alpha[i] = (seg.alpha[i] ?? 0) / 255;
		const divs = get(outlineDivisions);
		const upper = divs?.upper ?? v?.divisions.upper ?? [];
		const arch0 = scene.inputs.arches[0];
		if (!arch0) throw new Error('scene has no arches');
		const inputs = {
			...scene.inputs,
			alpha,
			arches: [{ ...arch0, divisions: upper }]
		};
		if (!sharedRenderer) sharedRenderer = new Renderer(renderCanvas);
		sharedRenderer.setInputs(inputs);
		return sharedRenderer.render(params).image;
	}

	/** Render footprint: how many rendered points differ between two dial settings. */
	function footprint(params: { w: number; s: number; g: number }): number {
		const neutral = renderCurrent({ w: 0, s: 0, g: 0 });
		const varied = renderCurrent(params);
		let n = 0;
		for (let i = 0; i < neutral.data.length; i += 4) {
			if (
				neutral.data[i] !== varied.data[i] ||
				neutral.data[i + 1] !== varied.data[i + 1] ||
				neutral.data[i + 2] !== varied.data[i + 2]
			) {
				n++;
			}
		}
		return n;
	}

	/** Hash of a render's output: proves the render output itself changed. */
	function renderSignature(params: { w: number; s: number; g: number }): string {
		const img = renderCurrent(params);
		let h = 2166136261;
		const d = img.data;
		for (let i = 0; i < d.length; i += 4) {
			h ^= (d[i] ?? 0) + ((d[i + 1] ?? 0) << 8) + ((d[i + 2] ?? 0) << 16);
			h = Math.imul(h, 16777619);
		}
		return String(h >>> 0);
	}

	function maskHash(): string {
		const hard = workingOutline();
		if (!hard) return 'null';
		let h = 2166136261;
		for (let i = 0; i < hard.length; i++) {
			h ^= hard[i] ?? 0;
			h = Math.imul(h, 16777619);
		}
		return String(h >>> 0);
	}

	onMount(async () => {
		const params = new URLSearchParams(window.location.search);
		mode = params.get('mode') === 'manual' ? 'manual' : 'fix';
		if (mode === 'manual') await seedManual();
		else await seedFix();

		seeded = true;
		const w = window as unknown as {
			__fixtools?: unknown;
			__manualmark?: unknown;
		};
		w.__fixtools = {
			get ready() {
				return document.querySelector('[data-testid="fix-canvas"]') !== null;
			},
			defects: DEFECTS.map((d) => ({ x: d.x, y: d.y, mode: d.mode })),
			outlineIoU,
			whitenessFootprint: () => footprint({ w: 1, s: 0, g: 0 }),
			spacingFootprint: () => footprint({ w: 0, s: 0, g: 1 }),
			renderSignature,
			maskHash,
			applyTap: (x: number, y: number, tapMode: 'add' | 'remove') => {
				if (tapMode === 'add') tapAdd(x, y);
				else tapRemove(x, y);
			},
			stroke: (pts: Array<{ x: number; y: number }>, value: 0 | 1) => {
				startStroke();
				paintStrokeLive(pts, 10, 0.4, value);
				finishStroke();
			},
			undo: () => undoOutline(),
			redo: () => redoOutline(),
			setDivisions: (d: { upper: number[]; lower: number[] }) => setOutlineDivisions(d),
			divisions: () => {
				const v = get(visionResult);
				const divs = get(outlineDivisions);
				return divs ?? v?.divisions ?? null;
			},
			appState: () => get(appState)
		};
		w.__manualmark = {
			get ready() {
				return document.querySelector('[data-testid="manual-mark-canvas"]') !== null;
			},
			toothTarget: () => {
				const cv = document.querySelector<HTMLCanvasElement>('[data-testid="manual-mark-canvas"]');
				if (!cv) return null;
				const rect = cv.getBoundingClientRect();
				// Tooth point in scene coords -> css px.
				return {
					x: rect.left + (300 / SCENE_W) * rect.width,
					y: rect.top + (305 / SCENE_H) * rect.height
				};
			},
			tapsText: () => document.querySelector('[data-testid="manual-mark-taps"]')?.textContent,
			continueEnabled: () => {
				const btn = [...document.querySelectorAll('button')].find(
					(b) => b.textContent === 'Continue'
				);
				return btn ? !btn.disabled : null;
			},
			segmentCoverage: () => {
				const seg = get(segmentResult);
				if (!seg) return 0;
				let n = 0;
				for (let i = 0; i < seg.alpha.length; i++) if ((seg.alpha[i] ?? 0) > 128) n++;
				return n;
			},
			manualVision: () => get(visionResult)?.manual === true,
			appState: () => get(appState)
		};
	});
</script>

<canvas bind:this={renderCanvas} width="64" height="64" style="display:none"></canvas>
{#if seeded}
	{#if mode === 'manual'}
		<ErrorScreen />
	{:else}
		<FixToolsScreen />
	{/if}
{/if}
