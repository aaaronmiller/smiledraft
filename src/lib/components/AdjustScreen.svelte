<script lang="ts">
	/* eslint-disable @typescript-eslint/no-unsafe-argument -- Svelte 5 $state runes report as any to eslint; values are typed number */
	import { onMount, onDestroy } from 'svelte';
	import { get } from 'svelte/store';
	import type { VisionResult } from '$lib/vision/types';
	import Dial from './Dial.svelte';
	import AdvancedPanel from './AdvancedPanel.svelte';
	import ShadePanel from './ShadePanel.svelte';
	import SplitDivider from './compare/SplitDivider.svelte';
	import ZoomToggle from './compare/ZoomToggle.svelte';
	import VariantsTray from './compare/VariantsTray.svelte';
	import VariantGrid from './compare/VariantGrid.svelte';
	import HistoryPanel from './compare/HistoryPanel.svelte';
	import { Renderer, RendererUnsupportedError } from '$lib/render/renderer';
	import { prepareRenderInputs, applyAffine, type PreparedRender } from '$lib/render/prepare';
	import { compositeInto } from '$lib/render/composite';
	import { hiddenFractionAtSize } from '$lib/render/maps';
	import { displayWhiteness } from '$lib/adjust/advanced';
	import { mouthBox, zoomTransform, zoomCss, type Box } from '$lib/compare/math';
	import { WHITENESS_LABELS, SIZE_LABELS, SPACING_LABELS } from '$lib/compare/describe';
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
		compareMode,
		splitPosition,
		zoomed,
		sizeNoticeShown,
		type DialValues
	} from '$lib/stores/adjust';
	import { variants } from '$lib/stores/variants';
	import { photo } from '$lib/stores/photo';
	import { visionResult } from '$lib/stores/vision';
	import { segmentResult } from '$lib/stores/segment';
	import { fixStartInEdgeMode, outlineDivisions } from '$lib/stores/outline';
	import { appState } from '$lib/stores/appState';
	import { adjustScreen, advancedPanel, compareScreen } from '$lib/copy/strings';
	import { shadeShift, teethStats } from '$lib/stores/shade';

	/**
	 * Adjust screen (WP-07, WP-12, WP-09): the three primary dials over
	 * a live WebGL2 preview, plus the advanced panel and compare tools.
	 * SPEC-030 (neutral identity), SPEC-034 (continuous dial updates),
	 * SPEC-038 (undo via dial onCommit, reset, visible history),
	 * SPEC-039 (spacing disabled on uncertain divisions), SPEC-040
	 * (hold-to-compare, show-original toggle and draggable split view),
	 * SPEC-041 (kept looks tray and side-by-side grid), SPEC-042 (mouth
	 * zoom toggle), SPEC-060 (advanced controls + presets), SPEC-061
	 * (brightness reflected on the Whiteness dial), SPEC-103
	 * (size-hidden notice).
	 */

	let stageCanvas: HTMLCanvasElement | null = $state(null);
	let compositeCanvas: HTMLCanvasElement | null = $state(null);
	let renderer: Renderer | null = $state(null);
	let prepared: PreparedRender | null = $state(null);
	let renderError: string | null = $state(null);
	let showEdges = $state(false);
	let gridOpen = $state(false);
	let historyOpen = $state(false);
	/** Mouth region in preview coordinates, for the zoom toggle (SPEC-042). */
	let mouthBoxPreview: Box | null = $state(null);
	// Local dial values, synced to the store (Svelte 5 cannot bind to a store member).
	let wVal = $state<number>(0);
	let sVal = $state<number>(0);
	let gVal = $state<number>(0);
	let syncingFromStore = false;

	const previewSize = $derived(
		$photo ? { w: $photo.preview.width, h: $photo.preview.height } : null
	);
	const previewAspect = $derived(
		previewSize && previewSize.h > 0 ? previewSize.w / previewSize.h : 4 / 3
	);
	const splitActive = $derived($compareMode === 'split');
	const zoomStyle = $derived(
		$zoomed && mouthBoxPreview && previewSize
			? `transform: ${zoomCss(zoomTransform(mouthBoxPreview, previewSize.w, previewSize.h))};`
			: ''
	);

	// Undo/redo/reset/variant-apply change the store; reflect them in the dials.
	$effect(() => {
		const unsub = dialValues.subscribe((v) => {
			syncingFromStore = true;
			wVal = v.w;
			sVal = v.s;
			gVal = v.g;
			syncingFromStore = false;
			render(v.w, v.s, v.g);
		});
		return unsub;
	});

	// Dial movement updates the store (and renders) continuously (SPEC-034).
	$effect(() => {
		if (syncingFromStore) return;
		dialValues.set({ w: wVal, s: sVal, g: gVal });
		render(wVal, sVal, gVal);
	});

	// Advanced fine tune re-renders continuously (SPEC-034, SPEC-060).
	$effect(() => {
		const unsub = advancedSettings.subscribe(() => {
			render(wVal, sVal, gVal);
		});
		return unsub;
	});

	// Shade target re-renders continuously (WP-13, SPEC-071).
	$effect(() => {
		const unsub = shadeShift.subscribe(() => {
			render(wVal, sVal, gVal);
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

	// SPEC-040/SPEC-042: split view and mouth zoom are mutually exclusive.
	// Entering one leaves the other.
	$effect(() => {
		if ($zoomed && $compareMode === 'split') compareMode.set('edit');
	});

	// SPEC-039: spacing disabled when divisions are uncertain.
	const spacingDisabled = $derived.by(() => {
		const v = $visionResult;
		if (!v) return true;
		return v.divisions.confidence < 0.45;
	});

	/**
	 * Render one preview frame for the given dial values. Takes the
	 * values as parameters (never reads the dial $state directly): the
	 * subscribe callback above runs inside effect #2's flush, and
	 * reading the dial state from render() breaks the Dial bindable
	 * propagation.
	 */
	function render(w: number, s: number, g: number): void {
		if (!renderer || !prepared || !compositeCanvas) return;
		const preview = $photo?.preview;
		if (!preview) return;
		try {
			// WP-13 (SPEC-071): the shade-target shift rides the same
			// colour uniforms as the whiteness dial.
			const shade = get(shadeShift) ?? undefined;
			const out = renderer.render({ w, s, g, advanced: $advancedSettings, shade });
			compositeInto(compositeCanvas, preview, prepared.toSource, out.image);
			drawStage();
		} catch (e) {
			renderError = e instanceof Error ? e.message : String(e);
		}
	}

	/**
	 * Draw the visible stage from the edited composite and the original
	 * preview, honouring the compare state (SPEC-040): hold/toggle shows
	 * the original; split view shows the original left of the divider
	 * and the edit on the right.
	 */
	function drawStage(): void {
		const canvas = stageCanvas;
		const edited = compositeCanvas;
		if (!canvas || !edited || edited.width === 0) return;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		const preview = $photo?.preview;
		if (!preview) return;
		canvas.width = preview.width;
		canvas.height = preview.height;
		if ($showOriginal || $compareHolding) {
			ctx.drawImage(preview, 0, 0);
		} else if ($compareMode === 'split') {
			ctx.drawImage(edited, 0, 0);
			const x = Math.round(($splitPosition / 100) * canvas.width);
			ctx.save();
			ctx.beginPath();
			ctx.rect(0, 0, x, canvas.height);
			ctx.clip();
			ctx.drawImage(preview, 0, 0);
			ctx.restore();
		} else {
			ctx.drawImage(edited, 0, 0);
		}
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
				const t = prepared.toSource;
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

	/** Snapshot of the current edited photo for a tray thumbnail (SPEC-041). */
	function takeSnapshot(): ImageData | null {
		const edited = compositeCanvas;
		if (!edited || edited.width === 0) return null;
		const thumbW = 192;
		const thumbH = Math.max(1, Math.round((thumbW * edited.height) / edited.width));
		const c = document.createElement('canvas');
		c.width = thumbW;
		c.height = thumbH;
		const ctx = c.getContext('2d');
		if (!ctx) return null;
		ctx.drawImage(edited, 0, 0, thumbW, thumbH);
		return ctx.getImageData(0, 0, thumbW, thumbH);
	}

	/** Render one look at card size for the comparison grid (SPEC-041). */
	function renderLook(dials: DialValues, canvas: HTMLCanvasElement): void {
		const preview = $photo?.preview;
		if (!renderer || !prepared || !preview) return;
		try {
			const shade = get(shadeShift) ?? undefined;
			const out = renderer.render({ ...dials, advanced: $advancedSettings, shade });
			compositeInto(canvas, preview, prepared.toSource, out.image);
		} catch {
			// Leave the previous card image in place; the stage keeps working.
		}
	}

	function toggleSplit(): void {
		if ($compareMode === 'split') {
			compareMode.set('edit');
		} else {
			showOriginal.set(false);
			zoomed.set(false);
			compareMode.set('split');
		}
	}

	onMount(() => {
		const p = $photo;
		const v = $visionResult;
		const seg = $segmentResult;
		if (!p || !v || !seg || !stageCanvas) {
			renderError = 'missing input';
			return;
		}
		compositeCanvas = document.createElement('canvas');
		compositeCanvas.width = p.preview.width;
		compositeCanvas.height = p.preview.height;
		try {
			// WP-08: division edits from the fix tools override vision's.
			const divs = get(outlineDivisions);
			const vision: VisionResult = divs
				? { ...v, divisions: { ...v.divisions, upper: divs.upper, lower: divs.lower } }
				: v;
			prepared = prepareRenderInputs(p, vision, seg);
			// WP-13: teeth statistics for the shade estimates (SPEC-072).
			teethStats.set({
				lMean: prepared.inputs.baseLMean,
				aMean: prepared.inputs.baseAMean,
				bMean: prepared.inputs.baseBMean,
				lMax: prepared.inputs.baseLMax
			});
			// The renderer draws into an offscreen canvas: it needs a
			// WebGL2 context, which would block the stage canvas from
			// ever handing out a 2D context. The stage stays 2D-only.
			const glCanvas = document.createElement('canvas');
			renderer = new Renderer(glCanvas);
			renderer.setInputs(prepared.inputs);
			// SPEC-042: mouth region in preview coordinates for the zoom toggle.
			const m = prepared.inputs.mOpen;
			const size = prepared.size;
			const box = mouthBox(m, size, size, 0.25);
			const t = prepared.toSource;
			const corners = [
				applyAffine(t, box.x, box.y),
				applyAffine(t, box.x + box.w, box.y + box.h)
			] as const;
			const bx0 = Math.max(0, Math.min(corners[0][0], corners[1][0]));
			const by0 = Math.max(0, Math.min(corners[0][1], corners[1][1]));
			const bx1 = Math.min(p.preview.width, Math.max(corners[0][0], corners[1][0]));
			const by1 = Math.min(p.preview.height, Math.max(corners[0][1], corners[1][1]));
			mouthBoxPreview = { x: bx0, y: by0, w: bx1 - bx0, h: by1 - by0 };
			render(wVal, sVal, gVal);
		} catch (e) {
			renderError =
				e instanceof RendererUnsupportedError
					? 'unsupported'
					: e instanceof Error
						? e.message
						: String(e);
		}
		const unsubHold = compareHolding.subscribe(() => drawStage());
		const unsubOrig = showOriginal.subscribe(() => drawStage());
		const unsubMode = compareMode.subscribe(() => drawStage());
		const unsubSplit = splitPosition.subscribe(() => drawStage());
		return () => {
			unsubHold();
			unsubOrig();
			unsubMode();
			unsubSplit();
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
		<p>{adjustScreen.renderUnsupportedDetail}</p>
		<button onclick={() => appState.go('review')}>{adjustScreen.backToReview}</button>
	{:else if renderError}
		<p>Something went wrong: {renderError}</p>
	{:else}
		<div class="stage-wrap" data-testid="stage-wrap">
			<canvas bind:this={stageCanvas} data-testid="compare-stage" class="stage" style={zoomStyle}
			></canvas>
			{#if splitActive}
				<SplitDivider bind:position={$splitPosition} />
			{/if}
		</div>
		<div class="dials">
			<Dial
				label="Whiteness"
				description="Brighten your teeth"
				labels={WHITENESS_LABELS}
				kind="gradient"
				bind:value={wVal}
				displayValue={wShown}
				onCommit={(before) => commitDialGesture('w', before)}
			/>
			<Dial
				label="Size"
				description="Make teeth larger or smaller"
				labels={SIZE_LABELS}
				kind="grow"
				bind:value={sVal}
				onCommit={onSizeCommit}
			/>
			<Dial
				label="Spacing"
				description="Widen or close the gaps"
				labels={SPACING_LABELS}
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
		<ShadePanel />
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
				onkeydown={(e) => {
					if (e.key === ' ' && !e.repeat) {
						e.preventDefault();
						compareHolding.set(true);
					}
				}}
				onkeyup={(e) => {
					if (e.key === ' ') {
						e.preventDefault();
						compareHolding.set(false);
					}
				}}
				onblur={() => compareHolding.set(false)}
			>
				{adjustScreen.holdToCompare}
			</button>
			<label>
				<input type="checkbox" bind:checked={$showOriginal} />
				{adjustScreen.showOriginal}
			</label>
			<button onclick={() => appState.go('review')}>{adjustScreen.backToReview}</button>
		</div>
		<div class="actions" data-testid="compare-bar">
			<button data-testid="split-toggle" aria-pressed={splitActive} onclick={toggleSplit}>
				{splitActive ? compareScreen.exitSplitView : compareScreen.splitView}
			</button>
			<ZoomToggle bind:zoomed={$zoomed} canZoom={mouthBoxPreview !== null} />
			<button
				data-testid="compare-looks"
				disabled={$variants.length < 2}
				onclick={() => (gridOpen = true)}
			>
				{compareScreen.compareLooks}
			</button>
			<button
				data-testid="history-toggle"
				aria-expanded={historyOpen}
				onclick={() => (historyOpen = !historyOpen)}
			>
				{compareScreen.history}
			</button>
		</div>
		<VariantsTray {takeSnapshot} />
		{#if historyOpen}
			<HistoryPanel />
		{/if}
		<VariantGrid bind:open={gridOpen} aspect={previewAspect} {renderLook} />
	{/if}
</section>

<style>
	section {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		padding: 1rem;
	}
	.stage-wrap {
		position: relative;
		align-self: center;
		max-width: 100%;
		overflow: hidden;
		border-radius: 18px;
	}
	.stage {
		display: block;
		max-width: 100%;
		height: auto;
		transform-origin: 0 0;
		transition: transform 180ms ease;
	}
	@media (prefers-reduced-motion: reduce) {
		.stage {
			transition: none;
		}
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
		align-items: center;
	}
	.actions button,
	.notice button {
		min-height: 44px;
		padding: 0.5rem 1rem;
		border-radius: 10px;
		border: 1px solid var(--line);
		background: var(--raised);
		color: var(--text);
		font-size: 1rem;
	}
	.actions label {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 44px;
		font-size: 1rem;
	}
	.actions input[type='checkbox'] {
		width: 1.4rem;
		height: 1.4rem;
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
