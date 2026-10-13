<script lang="ts">
	/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access -- Svelte store types misresolved by eslint */
	import { onMount } from 'svelte';
	import { get } from 'svelte/store';
	import { photo } from '$lib/stores/photo';
	import { segmentResult } from '$lib/stores/segment';
	import { appState } from '$lib/stores/appState';
	import { reviewScreen } from '$lib/copy/strings';

	/**
	 * Review screen (WP-07 minimal): shows the photo with the teeth
	 * outline overlaid and a continue button. Interactive fix tools are
	 * WP-08's scope.
	 */

	let canvas: HTMLCanvasElement | null = $state(null);

	onMount(() => {
		const p = get(photo);
		const seg = get(segmentResult);
		if (!canvas || !p || !seg) return;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		canvas.width = p.preview.width;
		canvas.height = p.preview.height;
		ctx.drawImage(p.preview, 0, 0);
		// Outline: draw the alpha matte edges in a highlight colour.
		const w = seg.width;
		const h = seg.height;
		const sx = p.preview.width / w;
		const sy = p.preview.height / h;
		ctx.strokeStyle = '#ffd54a';
		ctx.lineWidth = 2;
		ctx.beginPath();
		for (let y = 1; y < h - 1; y++) {
			for (let x = 1; x < w - 1; x++) {
				const i = y * w + x;
				const a = seg.alpha[i] ?? 0;
				if (a > 128) {
					// Edge: any 4-neighbour below threshold.
					const edge =
						(seg.alpha[i - 1] ?? 0) <= 128 ||
						(seg.alpha[i + 1] ?? 0) <= 128 ||
						(seg.alpha[i - w] ?? 0) <= 128 ||
						(seg.alpha[i + w] ?? 0) <= 128;
					if (edge) ctx.rect(x * sx, y * sy, sx, sy);
				}
			}
		}
		ctx.stroke();
	});
</script>

<section aria-label={reviewScreen.heading}>
	<h2>{reviewScreen.heading}</h2>
	<p>{reviewScreen.detail}</p>
	<canvas bind:this={canvas} data-testid="review-canvas"></canvas>
	<div class="actions">
		<button onclick={() => appState.go('adjust')}>{reviewScreen.continue}</button>
		<button data-testid="fix-outline" onclick={() => appState.go('fix')}>
			{reviewScreen.fixOutline}
		</button>
		<button onclick={() => appState.go('capture')}>{reviewScreen.chooseAnother}</button>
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
	}
	.actions {
		display: flex;
		gap: 0.5rem;
	}
</style>
