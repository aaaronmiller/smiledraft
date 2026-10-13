<script lang="ts">
	/**
	 * Manual teeth marking (WP-08).
	 *
	 * SPEC-017: when automatic detection fails or is rejected, the user
	 * marks the teeth manually, starting from a single tap on the teeth.
	 * Runs inside the `error` machine state, toggled by the
	 * `manualMarkActive` store. One tap grows the teeth region via colour
	 * flood fill bounded by the default mouth box; further taps add more;
	 * Continue hands a manual SegmentResult + fabricated VisionResult to
	 * the normal review flow.
	 */
	import { onMount } from 'svelte';
	import { get } from 'svelte/store';
	import { photo } from '$lib/stores/photo';
	import { visionResult } from '$lib/stores/vision';
	import { appState } from '$lib/stores/appState';
	import { beginManualOutlineSession, manualMarkActive, outlineVersion } from '$lib/stores/outline';
	import { bitmapToImageData } from '$lib/render/prepare';
	import { labFieldFromRgb, outlineUnion, type LabField } from '$lib/outline/flood';
	import {
		defaultMouthBox,
		growFromTap,
		manualLipBand,
		manualVisionResult,
		rectGate,
		MANUAL_OUTLINE_CONFIDENCE
	} from '$lib/outline/manual';
	import { hardOutlineBox, matteContextFromRgb, recomputeAlpha } from '$lib/outline/rederive';
	import { manualMark } from '$lib/copy/strings';
	import type { Rect, SegmentResult } from '$lib/segment/types';

	let canvas: HTMLCanvasElement | null = $state(null);
	let imageData: ImageData | null = null;
	let lab: LabField | null = null;
	// $state so the coverage derivation below re-runs after each tap.
	let teeth = $state<Uint8Array | null>(null);
	let box: Rect | null = null;
	let taps = $state(0);
	let failed = $state(false);

	const coverage = $derived.by(() => {
		if (!teeth) return 0;
		let n = 0;
		for (let i = 0; i < teeth.length; i++) if ((teeth[i] ?? 0) > 0) n++;
		return n;
	});

	onMount(() => {
		const p = get(photo);
		if (!p) {
			failed = true;
			return;
		}
		try {
			imageData = bitmapToImageData(p.preview);
			lab = labFieldFromRgb(imageData.data, imageData.width, imageData.height);
			teeth = new Uint8Array(imageData.width * imageData.height);
			draw();
		} catch {
			failed = true;
		}
	});

	function draw(): void {
		if (!canvas || !imageData || !teeth) return;
		const w = imageData.width;
		const h = imageData.height;
		canvas.width = w;
		canvas.height = h;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		ctx.putImageData(imageData, 0, 0);
		// Teeth region overlay: translucent fill plus a bright edge.
		ctx.fillStyle = 'rgba(80, 200, 130, 0.35)';
		for (let y = 1; y < h - 1; y++) {
			for (let x = 1; x < w - 1; x++) {
				const i = y * w + x;
				if ((teeth[i] ?? 0) > 0) ctx.fillRect(x, y, 1, 1);
			}
		}
		ctx.fillStyle = '#ffd54a';
		for (let y = 1; y < h - 1; y++) {
			for (let x = 1; x < w - 1; x++) {
				const i = y * w + x;
				if ((teeth[i] ?? 0) === 0) continue;
				const edge =
					(teeth[i - 1] ?? 0) === 0 ||
					(teeth[i + 1] ?? 0) === 0 ||
					(teeth[i - w] ?? 0) === 0 ||
					(teeth[i + w] ?? 0) === 0;
				if (edge) ctx.fillRect(x, y, 1, 1);
			}
		}
		if (box) {
			ctx.strokeStyle = 'rgba(255, 213, 74, 0.6)';
			ctx.lineWidth = 2;
			ctx.strokeRect(box.x, box.y, box.width, box.height);
		}
	}

	function onTap(e: PointerEvent): void {
		if (!canvas || !imageData || !lab || !teeth) return;
		const rect = canvas.getBoundingClientRect();
		const x = ((e.clientX - rect.left) / rect.width) * imageData.width;
		const y = ((e.clientY - rect.top) / rect.height) * imageData.height;
		if (!box) box = defaultMouthBox(x, y, imageData.width, imageData.height);
		const region = growFromTap(lab, imageData.width, imageData.height, x, y, box);
		teeth = outlineUnion(teeth, region);
		taps += 1;
		outlineVersion.update((v) => v + 1);
		draw();
	}

	function zeroTimings() {
		return {
			readMs: 0,
			preprocessMs: 0,
			runMs: 0,
			fuseMs: 0,
			matteMs: 0,
			totalMs: 0
		};
	}

	function onContinue(): void {
		if (!imageData || !teeth || !box || !lab || coverage === 0) return;
		const w = imageData.width;
		const h = imageData.height;
		const openMask = rectGate(box, w, h);
		const lipMask = manualLipBand(openMask, w, h);
		const ctx = matteContextFromRgb(imageData.data, w, h, openMask, lipMask);
		const alpha = recomputeAlpha(teeth, ctx);
		const seg: SegmentResult = {
			alpha,
			width: w,
			height: h,
			teethBox: hardOutlineBox(teeth, w, h),
			source: 'manual',
			confidence: MANUAL_OUTLINE_CONFIDENCE,
			reviewRequired: false,
			agreement: null,
			modelRevision: 'manual',
			provider: 'manual',
			timings: zeroTimings()
		};
		beginManualOutlineSession(seg, imageData, teeth, openMask, lipMask);
		visionResult.set(manualVisionResult(w, h, box, teeth, lab));
		manualMarkActive.set(false);
		appState.go('review');
	}

	function onStartOver(): void {
		manualMarkActive.set(false);
	}
</script>

<section aria-label={manualMark.heading} data-testid="manual-mark-screen">
	<h2>{manualMark.heading}</h2>
	<p>{manualMark.detail}</p>
	{#if failed}
		<p>Something went wrong: the photo is unavailable.</p>
	{:else}
		<canvas
			bind:this={canvas}
			data-testid="manual-mark-canvas"
			onpointerdown={onTap}
			aria-label={manualMark.heading}
		></canvas>
		<p data-testid="manual-mark-taps">{manualMark.tapsUsed}: {taps}</p>
	{/if}
	<div class="actions">
		<button type="button" onclick={onStartOver}>{manualMark.startOver}</button>
		<button type="button" onclick={onContinue} disabled={coverage === 0}>
			{manualMark.continue}
		</button>
	</div>
</section>

<style>
	section {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		padding: 1rem;
		align-items: center;
	}
	canvas {
		max-width: 100%;
		height: auto;
		touch-action: none;
	}
	.actions {
		display: flex;
		gap: 0.5rem;
	}
</style>
