<script lang="ts">
	/**
	 * One card of the variant comparison grid (WP-09, SPEC-041): the
	 * look rendered at card size with its name, its settings in plain
	 * language and an optional "use this look" action.
	 */
	import type { DialValues } from '$lib/stores/adjust';

	interface Props {
		name: string;
		summary: string;
		dials: DialValues;
		/** Preview width / height, so the card keeps the photo's shape. */
		aspect: number;
		renderLook: (dials: DialValues, canvas: HTMLCanvasElement) => void;
		actionLabel?: string;
		onAction?: () => void;
	}

	let { name, summary, dials, aspect, renderLook, actionLabel, onAction }: Props = $props();

	let canvas: HTMLCanvasElement | null = $state(null);

	$effect(() => {
		if (canvas) {
			canvas.width = 480;
			canvas.height = Math.max(1, Math.round(480 / aspect));
			renderLook(dials, canvas);
		}
	});
</script>

<figure data-testid="variant-card" class="card">
	<canvas bind:this={canvas}></canvas>
	<figcaption>
		<strong>{name}</strong>
		<span class="summary">{summary}</span>
		{#if actionLabel && onAction}
			<button type="button" onclick={onAction}>{actionLabel}</button>
		{/if}
	</figcaption>
</figure>

<style>
	.card {
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		padding: 0.75rem;
		border: 1px solid var(--line);
		border-radius: 14px;
		background: var(--surface);
	}
	.card canvas {
		width: 100%;
		height: auto;
		border-radius: 8px;
		background: var(--stage-bg);
	}
	.card figcaption {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}
	.summary {
		color: var(--text-2);
		font-size: 0.9rem;
	}
	button {
		min-height: 44px;
		padding: 0.5rem 1rem;
		border-radius: 10px;
		border: 1px solid var(--line);
		background: var(--raised);
		color: var(--text);
		font-size: 1rem;
	}
</style>
