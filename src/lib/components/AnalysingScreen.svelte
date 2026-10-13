<script lang="ts">
	/**
	 * Analysing screen (WP-05): runs the vision worker on the ingested
	 * photo and shows live progress. On success the action moves the app
	 * to review; on a blocking quality gate or failure it moves to error.
	 * Displays the ingested photo upright from the preview bitmap so the
	 * user sees exactly what was accepted (SPEC-001, SPEC-002).
	 */
	import { analysingScreen } from '$lib/copy/strings';
	import { drawBitmapToCanvas } from '$lib/ingest/render';
	import { mirrorQuestionOpen, photo } from '$lib/stores/photo';
	import { analysedPhotoId, resetVision, visionProgress, visionResult } from '$lib/stores/vision';
	import { analysePhoto } from '$lib/vision/actions';
	import MirrorQuestion from '$lib/components/MirrorQuestion.svelte';

	let canvas: HTMLCanvasElement | null = $state(null);
	const current = $derived($photo);
	const progress = $derived($visionProgress);
	const doneId = $derived($analysedPhotoId);
	const result = $derived($visionResult);
	let runningFor: string | null = $state(null);

	$effect(() => {
		const bitmap = current?.preview;
		if (!canvas || !bitmap) return;
		drawBitmapToCanvas(canvas, bitmap);
	});

	$effect(() => {
		const p = current;
		if (!p) {
			runningFor = null;
			resetVision();
			return;
		}
		if (p.id === doneId || p.id === runningFor) return;
		runningFor = p.id;
		void analysePhoto(p).finally(() => {
			if (runningFor === p.id) runningFor = null;
		});
	});
</script>

<section class="analysing-wrap" data-testid="analysing-screen" aria-busy={!result}>
	<div class="analysing">
		<h1>{analysingScreen.heading}</h1>
		<p>{progress?.stage ?? analysingScreen.detail}</p>
		{#if progress}
			<div
				class="progress"
				role="progressbar"
				aria-valuemin={0}
				aria-valuemax={100}
				aria-valuenow={Math.round(progress.fraction * 100)}
				aria-label={progress.stage}
			>
				<div class="bar" style={`width: ${Math.round(progress.fraction * 100)}%`}></div>
			</div>
		{/if}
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
	.progress {
		height: 8px;
		border-radius: 4px;
		background: var(--surface);
		border: 1px solid var(--line);
		overflow: hidden;
		margin: 0 auto 20px;
		max-width: 360px;
	}
	.bar {
		height: 100%;
		background: var(--accent);
		transition: width 0.3s ease;
	}
	@media (prefers-reduced-motion: reduce) {
		.bar {
			transition: none;
		}
	}
</style>
