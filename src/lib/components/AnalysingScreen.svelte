<script lang="ts">
	/**
	 * Analysing screen (WP-04 shell; WP-05 owns the analysis itself).
	 * Displays the ingested photo upright from the preview bitmap so the
	 * user sees exactly what was accepted. The e2e fixture matrix reads
	 * this canvas back to prove every format and EXIF orientation renders
	 * upright (SPEC-001, SPEC-002).
	 */
	import { analysingScreen } from '$lib/copy/strings';
	import { drawBitmapToCanvas } from '$lib/ingest/render';
	import { mirrorQuestionOpen, photo } from '$lib/stores/photo';
	import MirrorQuestion from '$lib/components/MirrorQuestion.svelte';

	let canvas: HTMLCanvasElement | null = $state(null);
	const current = $derived($photo);

	$effect(() => {
		const bitmap = current?.preview;
		if (!canvas || !bitmap) return;
		drawBitmapToCanvas(canvas, bitmap);
	});
</script>

<section class="analysing-wrap" data-testid="analysing-screen" aria-busy="true">
	<div class="analysing">
		<h1>{analysingScreen.heading}</h1>
		<p>{analysingScreen.detail}</p>
		{#if current}
			<canvas
				bind:this={canvas}
				data-testid="photo-canvas"
				data-photo-width={current.width}
				data-photo-height={current.height}
				aria-label={analysingScreen.heading}
			></canvas>
		{/if}
	</div>
</section>

{#if $mirrorQuestionOpen}
	<MirrorQuestion />
{/if}

<style>
	.analysing-wrap {
		display: flex;
		justify-content: center;
		padding: 32px 16px;
	}
	.analysing {
		width: 100%;
		max-width: 720px;
		text-align: center;
	}
	.analysing h1 {
		font-size: 1.4rem;
		margin: 0 0 8px;
	}
	.analysing p {
		color: var(--text-2);
		margin: 0 0 20px;
	}
	.analysing canvas {
		max-width: 100%;
		height: auto;
		border-radius: var(--radius-stage);
		border: 1px solid var(--line);
		background: var(--stage-bg);
	}
</style>
