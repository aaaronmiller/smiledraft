<script lang="ts">
	/**
	 * Mouth zoom toggle (WP-09, SPEC-042): one action zooms to the mouth
	 * region, the same button returns to the full face.
	 */
	import { compareScreen } from '$lib/copy/strings';

	interface Props {
		zoomed: boolean;
		/** False until the mouth region is known (no photo yet). */
		canZoom: boolean;
	}

	let { zoomed = $bindable(false), canZoom }: Props = $props();
</script>

<button
	type="button"
	data-testid="zoom-toggle"
	aria-pressed={zoomed}
	disabled={!canZoom}
	onclick={() => {
		zoomed = !zoomed;
	}}
>
	{zoomed ? compareScreen.showFullFace : compareScreen.zoomToMouth}
</button>
