<script lang="ts">
	/* eslint-disable @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access -- Svelte 5 $state runes report as any to eslint */
	/**
	 * Saved-look thumbnail (WP-09, SPEC-041): paints the snapshot taken
	 * when the look was kept.
	 */
	interface Props {
		thumb: ImageData | null;
	}

	let { thumb }: Props = $props();

	let canvas: HTMLCanvasElement | null = $state(null);

	$effect(() => {
		if (canvas && thumb) {
			canvas.width = thumb.width;
			canvas.height = thumb.height;
			canvas.getContext('2d')?.putImageData(thumb, 0, 0);
		}
	});
</script>

<canvas bind:this={canvas} class="thumb" aria-hidden="true"></canvas>

<style>
	.thumb {
		width: 120px;
		height: auto;
		aspect-ratio: 4 / 3;
		object-fit: cover;
		border-radius: 8px;
		background: var(--stage-bg);
		display: block;
	}
</style>
