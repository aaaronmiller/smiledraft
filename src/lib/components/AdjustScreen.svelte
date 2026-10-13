<script lang="ts">
	/* eslint-disable @typescript-eslint/no-unsafe-argument -- Svelte 5 $state runes report as any to eslint; values are typed number */
	import { onMount, onDestroy } from 'svelte';
	import { get } from 'svelte/store';
	import type { VisionResult } from '$lib/vision/types';
	import Dial from './Dial.svelte';
	import AdvancedPanel from './AdvancedPanel.svelte';
	import { Renderer, RendererUnsupportedError } from '$lib/render/renderer';
	import { prepareRenderInputs, type PreparedRender, type Affine2D } from '$lib/render/prepare';
	import { hiddenFractionAtSize } from '$lib/render/maps';
	import { displayWhiteness } from '$lib/adjust/advanced';
	import {
		dialValues,
		advancedSettings,
		canUndo,
		canRedo,
		commitDialGesture,
		undoAdjust,
		redoAdjust,
		resetDials,
		compareHolding,
		showOriginal,
		sizeNoticeShown
	} from '$lib/stores/adjust';
	import { photo } from '$lib/stores/photo';
	import { visionResult } from '$lib/stores/vision';
	import { segmentResult } from '$lib/stores/segment';
	import { fixStartInEdgeMode, outlineDivisions } from '$lib/stores/outline';
	import { appState } from '$lib/stores/appState';
	import { adjustScreen, advancedPanel } from '$lib/copy/strings';

	/**
	 * Adjust screen (WP-07, WP-12): the three primary dials over a live
	 * WebGL2 preview, plus the advanced panel (hidden by default).
	 * SPEC-030 (neutral identity), SPEC-034 (continuous dial updates),
	 * SPEC-038 (undo via dial onCommit), SPEC-039 (spacing disabled on
	 * uncertain divisions), SPEC-040 (hold-to-compare + show-original),
	 * SPEC-060 (advanced controls + presets), SPEC-061 (brightness
	 * reflected on the Whiteness dial), SPEC-103 (size-hidden notice).
	 */

	let canvas: HTMLCanvasElement | null = $state(null);
	let renderer: Renderer | null = $state(null);
	let prepared: PreparedRender | null = $state(null);
	let renderError: string | null = $state(null);
	let showEdges = $state(false);
	// Local dial values, synced to the store (Svelte 5 cannot bind to a store member).
	let wVal = $state<number>(0);
	let sVal = $state<number>(0);
	let gVal = $state<number>(0);
	let syncingFromStore = false;

	// Undo/redo/reset change the store; reflect them in the dials.
	$effect(() => {
		const unsub = dialValues.subscribe((v) => {
			syncingFromStore = true;
			wVal = v.w;
			sVal = v.s;
			gVal = v.g;
			syncingFromStore = false;
			render();
		});
		return unsub;
	});

	// Dial movement updates the store (and renders) continuously (SPEC-034).
	$effect(() => {
		if (syncingFromStore) return;
		dialValues.set({ w: wVal, s: sVal, g: gVal });
		render();
	});

	// Advanced fine tune re-renders continuously (SPEC-034, SPEC-060).
	$effect(() => {
		const unsub = advancedSettings.subscribe(() => {
			render();
		});
		return unsub;
	});

	// SPEC-061: the Whiteness dial displays the combined effect of the
	// dial and the brightness fine tune, so it never shows a value
	// inconsistent with the rendered result.
	const lMean = $derived.by(() => {
		const p: PreparedRender | null = prepared;
		return p?.inputs.baseLMean ?? 72;
	});
	const wShown = $derived(displayWhiteness(wVal, $advancedSettings.brightness, lMean));
	const brightnessMovesDial = $derived(Math.abs($advancedSettings.brightness) > 0.001);

	// Dial label tables (SPEC-035): ascending [threshold, text].
	const whitenessLabels = [
		[-1, 'Natural'],
		[-0.5, 'Subtle'],
		[0, 'Original'],
		[0.5, 'Bright'],
		[1, 'Brilliant']
	] as const;
	const sizeLabels = [
		[-1, 'Smaller'],
		[-0.5, 'Slightly smaller'],
		[0, 'Original'],
		[0.5, 'Slightly larger'],
		[1, 'Larger']
	] as const;
	const spacingLabels = [
		[-1, 'Closer'],
		[-0.5, 'Slightly closer'],
		[0, 'Original'],
		[0.5, 'Slightly wider'],
		[1, 'Wider']
	] as const;

	// SPEC-039: spacing disabled when divisions are uncertain.
	const spacingDisabled = $derived.by(() => {
		const v = $visionResult;
		if (!v) return true;
		return v.divisions.confidence < 0.45;
	});

	function render(): void {
		if (!renderer || !prepared || !canvas) return;
		try {
			const out = renderer.render({
				w: wVal,
				s: sVal,
				g: gVal,
				advanced: $advancedSettings
			});
			composite(out.image);
		} catch (e) {
			renderError = e instanceof Error ? e.message : String(e);
		}
	}

	/** Draw the rendered ROI back over the preview (decision 0054). */
	function composite(roi: ImageData): void {
		if (!canvas || !prepared) return;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		const preview = $photo?.preview;
		if (!preview) return;
		// Full preview first.
		canvas.width = preview.width;
		canvas.height = preview.height;
		ctx.drawImage(preview, 0, 0);
		// Rendered ROI via the ROI->preview affine.
		const roiCanvas = document.createElement('canvas');
		roiCanvas.width = roi.width;
		roiCanvas.height = roi.height;
		const rctx = roiCanvas.getContext('2d');
		if (!rctx) return;
		rctx.putImageData(roi, 0, 0);
		const t: Affine2D = prepared.toPreview;
		ctx.setTransform(t[0], t[1], t[2], t[3], t[4], t[5]);
		ctx.drawImage(roiCanvas, 0, 0);
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		// Optional tooth-edge overlay (SPEC-039 recovery).
		if (showEdges && prepared) {
			drawEdges(ctx);
		}
	}

	function drawEdges(ctx: CanvasRenderingContext2D): void {
		if (!prepared) return;
		const inp = prepared.inputs;
		ctx.strokeStyle = '#ffd54a';
		ctx.lineWidth = 2;
		for (const arch of inp.arches) {
			for (const dx of arch.divisions) {
				const x = inp.midX + dx;
				const gy = arch.gum.a * x * x + arch.gum.b * x + arch.gum.c;
				const by = arch.biteY[Math.max(0, Math.min(inp.source.width - 1, Math.round(x)))] ?? gy;
				// Map ROI coords to preview via the affine.
				const t: Affine2D = prepared.toPreview;
				const x1 = t[0] * x + t[2] * gy + t[4];
				const y1 = t[1] * x + t[3] * gy + t[5];
				const x2 = t[0] * x + t[2] * by + t[4];
				const y2 = t[1] * x + t[3] * by + t[5];
				ctx.beginPath();
				ctx.moveTo(x1, y1);
				ctx.lineTo(x2, y2);
				ctx.stroke();
			}
		}
	}

	function showSource(): void {
		if (!canvas) return;
		const ctx = canvas.getContext('2d');
		const preview = $photo?.preview;
		if (!ctx || !preview) return;
		canvas.width = preview.width;
		canvas.height = preview.height;
		ctx.drawImage(preview, 0, 0);
	}

	onMount(() => {
		const p = $photo;
		const v = $visionResult;
		const seg = $segmentResult;
		if (!p || !v || !seg || !canvas) {
			renderError = 'missing input';
			return;
		}
		try {
			// WP-08: division edits from the fix tools override vision's.
			const divs = get(outlineDivisions);
			const vision: VisionResult = divs
				? { ...v, divisions: { ...v.divisions, upper: divs.upper, lower: divs.lower } }
				: v;
			prepared = prepareRenderInputs(p, vision, seg);
			renderer = new Renderer(canvas);
			renderer.setInputs(prepared.inputs);
			render();
		} catch (e) {
			renderError =
				e instanceof RendererUnsupportedError
					? 'unsupported'
					: e instanceof Error
						? e.message
						: String(e);
		}
		const unsubHold = compareHolding.subscribe((holding) => {
			if (holding) showSource();
			else render();
		});
		const unsubOrig = showOriginal.subscribe((show) => {
			if (show) showSource();
			else render();
		});
		return () => {
			unsubHold();
			unsubOrig();
		};
	});

	onDestroy(() => {
		renderer?.dispose();
		renderer = null;
	});

	function onSizeCommit(before: number): void {
		commitDialGesture('s', before);
		// SPEC-103: one-time notice when growth is mostly hidden.
		if (!$sizeNoticeShown && prepared && sVal > 0.25) {
			const frac = hiddenFractionAtSize(
				prepared.inputs.alpha,
				prepared.inputs.mOpen,
				prepared.inputs.source.width,
				prepared.inputs.source.height,
				prepared.inputs.arches,
				prepared.inputs.midX,
				sVal
			);
			if (frac > 0.5) sizeNoticeShown.set(true);
		}
	}
</script>

<section aria-label={adjustScreen.heading}>
	<h2>{adjustScreen.heading}</h2>
	{#if renderError === 'unsupported'}
		<p>{adjustScreen.renderUnsupportedTitle}</p>
	{:else if renderError}
		<p>Something went wrong: {renderError}</p>
	{:else}
		<canvas bind:this={canvas} data-testid="adjust-canvas"></canvas>
		<div class="dials">
			<Dial
				label="Whiteness"
				description="Brighten your teeth"
				labels={whitenessLabels}
				kind="gradient"
				bind:value={wVal}
				displayValue={wShown}
				onCommit={(before) => commitDialGesture('w', before)}
			/>
			<Dial
				label="Size"
				description="Make teeth larger or smaller"
				labels={sizeLabels}
				kind="grow"
				bind:value={sVal}
				onCommit={onSizeCommit}
			/>
			<Dial
				label="Spacing"
				description="Widen or close the gaps"
				labels={spacingLabels}
				kind="gaps"
				bind:value={gVal}
				disabled={spacingDisabled}
				onCommit={(before) => commitDialGesture('g', before)}
			/>
		</div>
		{#if brightnessMovesDial}
			<p class="note" data-testid="brightness-note">{advancedPanel.brightnessNote}</p>
		{/if}
		<AdvancedPanel />
		{#if spacingDisabled}
			<div class="notice" data-testid="spacing-unavailable">
				<h3>{adjustScreen.spacingUncertainTitle}</h3>
				<p>{adjustScreen.spacingUncertainDetail}</p>
				<button onclick={() => (showEdges = !showEdges)}>
					{showEdges ? adjustScreen.hideToothEdges : adjustScreen.showToothEdges}
				</button>
				<button
					onclick={() => {
						fixStartInEdgeMode.set(true);
						appState.go('fix');
					}}
				>
					{adjustScreen.markToothEdges}
				</button>
			</div>
		{/if}
		{#if $sizeNoticeShown}
			<div class="notice" data-testid="size-notice">
				<h3>{adjustScreen.sizeHiddenTitle}</h3>
				<p>{adjustScreen.sizeHiddenDetail}</p>
				<button onclick={() => sizeNoticeShown.set(false)}>{adjustScreen.sizeHiddenDismiss}</button>
			</div>
		{/if}
		<div class="actions">
			<button onclick={undoAdjust} disabled={!$canUndo}>{adjustScreen.undo}</button>
			<button onclick={redoAdjust} disabled={!$canRedo}>{adjustScreen.redo}</button>
			<button onclick={resetDials}>{adjustScreen.resetDials}</button>
			<button
				data-testid="compare-hold"
				onpointerdown={() => compareHolding.set(true)}
				onpointerup={() => compareHolding.set(false)}
				onpointerleave={() => compareHolding.set(false)}
			>
				{adjustScreen.holdToCompare}
			</button>
			<label>
				<input type="checkbox" bind:checked={$showOriginal} />
				{adjustScreen.showOriginal}
			</label>
			<button onclick={() => appState.go('review')}>{adjustScreen.backToReview}</button>
		</div>
	{/if}
</section>

<style>
	section {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		padding: 1rem;
	}
	canvas {
		max-width: 100%;
		height: auto;
	}
	.dials {
		display: flex;
		gap: 1rem;
		justify-content: center;
		flex-wrap: wrap;
	}
	.actions {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
	}
	.notice {
		border: 1px solid;
		padding: 1rem;
		border-radius: 0.5rem;
	}
	.note {
		color: var(--text-2);
		font-size: 0.9rem;
		margin: 0;
	}
</style>
