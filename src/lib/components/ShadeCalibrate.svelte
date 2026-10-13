<script lang="ts">
	import { onMount } from 'svelte';
	import { shade as copy } from '$lib/copy/strings';
	import { calibrateGreyCard, srgb255ToLinear, tabNamesByLightness } from '$lib/shade/calibration';
	import {
		measureReferenceRegion,
		referenceFieldFromImage,
		toReferenceWorkingSize,
		type ReferenceField,
		type ReferenceMeasurement
	} from '$lib/shade/reference';
	import { activeLibrary, setGreyCard, setReferenceTab } from '$lib/stores/shade';

	/**
	 * Shade calibration tap overlay (WP-13, SPEC-073/074).
	 *
	 * Shows the full photo; the user taps the grey card or the physical
	 * shade tab. The tap grows a colour region (flood fill) whose central
	 * 60% is measured. Grey card: validated as near-neutral, then stored
	 * as the T1 calibration. Shade tab: the user names the tab, then it
	 * is stored as the T2 reference.
	 */

	let {
		kind,
		bitmap,
		onDone,
		onCancel
	}: {
		kind: 'grey' | 'tab';
		bitmap: ImageBitmap;
		onDone: () => void;
		onCancel: () => void;
	} = $props();

	let canvas: HTMLCanvasElement | null = $state(null);
	let field: ReferenceField | null = $state(null);
	/** Bitmap -> working-image scale. */
	let workScale = $state(1);
	let measurement = $state<ReferenceMeasurement | null>(null);
	let tabName = $state('');
	let error = $state<string | null>(null);
	let downAt: { x: number; y: number } | null = null;

	const hint = $derived(kind === 'grey' ? copy.greyCardTapHint : copy.tabTapHint);
	const detail = $derived(kind === 'grey' ? copy.greyCardDetail : copy.tabDetail);
	const tabNames = $derived($activeLibrary ? tabNamesByLightness($activeLibrary) : []);

	onMount(() => {
		// Working image: draw the bitmap, read it back, downscale.
		// Everything stays on the device (SPEC-220).
		const c = document.createElement('canvas');
		c.width = bitmap.width;
		c.height = bitmap.height;
		const ctx = c.getContext('2d', { willReadFrequently: true });
		if (!ctx) {
			error = copy.tapMissed;
			return;
		}
		ctx.drawImage(bitmap, 0, 0);
		const full = ctx.getImageData(0, 0, c.width, c.height);
		const working = toReferenceWorkingSize(full);
		workScale = working.width / full.width;
		field = referenceFieldFromImage(working);
		draw();
	});

	function draw(): void {
		const cv = canvas;
		if (!cv) return;
		cv.width = bitmap.width;
		cv.height = bitmap.height;
		const ctx = cv.getContext('2d');
		if (!ctx) return;
		ctx.drawImage(bitmap, 0, 0);
		const m = measurement;
		if (m) {
			// Highlight the measured region, scaled back to bitmap size.
			const ov = document.createElement('canvas');
			ov.width = m.width;
			ov.height = m.height;
			const octx = ov.getContext('2d');
			if (octx) {
				const img = octx.createImageData(m.width, m.height);
				for (let i = 0; i < m.region.length; i++) {
					if (m.region[i] === 1) {
						img.data[i * 4] = 255;
						img.data[i * 4 + 1] = 213;
						img.data[i * 4 + 2] = 74;
						img.data[i * 4 + 3] = 110;
					}
				}
				octx.putImageData(img, 0, 0);
				ctx.drawImage(ov, 0, 0, bitmap.width, bitmap.height);
			}
		}
	}

	function bitmapPoint(e: PointerEvent): { x: number; y: number } {
		const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
		return {
			x: ((e.clientX - rect.left) / rect.width) * bitmap.width,
			y: ((e.clientY - rect.top) / rect.height) * bitmap.height
		};
	}

	function onPointerDown(e: PointerEvent): void {
		downAt = bitmapPoint(e);
	}

	function onPointerUp(e: PointerEvent): void {
		if (!downAt || !field) {
			downAt = null;
			return;
		}
		const p = bitmapPoint(e);
		const moved = Math.hypot(p.x - downAt.x, p.y - downAt.y);
		downAt = null;
		if (moved > 12) return; // a drag, not a tap
		const m = measureReferenceRegion(field, p.x * workScale, p.y * workScale);
		if (!m) {
			error = copy.tapMissed;
			return;
		}
		error = null;
		measurement = m;
		draw();
	}

	/** Grey cards are near-neutral: reject taps on colourful areas. */
	function greyCardProblem(m: ReferenceMeasurement): string | null {
		const chroma = Math.hypot(m.lab.a, m.lab.b);
		if (chroma > 15) return copy.greyCardNotGrey;
		if (m.regionPixels < 200) return copy.greyCardTooSmall;
		return null;
	}

	function confirm(): void {
		const m = measurement;
		if (!m) return;
		if (kind === 'grey') {
			const problem = greyCardProblem(m);
			if (problem) {
				error = problem;
				return;
			}
			const cal = calibrateGreyCard(srgb255ToLinear(m.rgb));
			setGreyCard({ ...cal, cardPhotoLab: m.lab });
			onDone();
			return;
		}
		if (!tabName) {
			error = copy.tabNameLabel;
			return;
		}
		setReferenceTab({ name: tabName, photoLab: m.lab });
		onDone();
	}
</script>

<div class="overlay" role="dialog" aria-label={hint} data-testid="shade-calibrate">
	<div class="sheet">
		<h3>{hint}</h3>
		<p>{detail}</p>
		<canvas
			bind:this={canvas}
			class="tap-canvas"
			data-testid="shade-tap-canvas"
			onpointerdown={onPointerDown}
			onpointerup={onPointerUp}
		></canvas>
		{#if error}
			<p class="error" data-testid="shade-tap-error">{error}</p>
		{/if}
		{#if measurement && kind === 'tab'}
			<label>
				{copy.tabNameLabel}
				<select bind:value={tabName} data-testid="shade-tab-name">
					<option value="">-</option>
					{#each tabNames as name (name)}
						<option value={name}>{name}</option>
					{/each}
				</select>
			</label>
		{/if}
		{#if measurement}
			<p data-testid="shade-tap-measured">
				{kind === 'grey' ? copy.greyCardSet : copy.tabSet}
			</p>
		{/if}
		<div class="row">
			<button onclick={onCancel}>{copy.cancel}</button>
			{#if measurement}
				<button onclick={() => (measurement = null)}>{copy.tapAgain}</button>
				<button
					onclick={confirm}
					disabled={kind === 'tab' && !tabName}
					data-testid="shade-tap-confirm"
				>
					{copy.confirmTap}
				</button>
			{/if}
		</div>
	</div>
</div>

<style>
	.overlay {
		position: fixed;
		inset: 0;
		background: rgba(0, 0, 0, 0.6);
		display: flex;
		align-items: center;
		justify-content: center;
		z-index: 60;
		padding: 16px;
	}
	.sheet {
		background: var(--surface);
		color: var(--text);
		border-radius: 12px;
		padding: 16px;
		max-width: 560px;
		width: 100%;
		max-height: 90vh;
		overflow: auto;
	}
	.tap-canvas {
		width: 100%;
		height: auto;
		border-radius: 8px;
		touch-action: manipulation;
		cursor: crosshair;
	}
	.row {
		display: flex;
		gap: 8px;
		margin-top: 12px;
		flex-wrap: wrap;
	}
	.error {
		color: var(--danger, #b3261e);
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin-top: 8px;
	}
</style>
