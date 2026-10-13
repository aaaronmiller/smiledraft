<script lang="ts">
	import AdvancedPanel from '$lib/components/AdvancedPanel.svelte';

	/**
	 * Dev-only bench for the advanced panel (WP-12, SPEC-060 to SPEC-062).
	 * Kept out of the product flow: no route in the app links here. Exists
	 * so the Playwright accessibility and visual checks can exercise the
	 * panel without a photo, and for manual checks.
	 */
</script>

<svelte:head>
	<title>Advanced panel test bench | SmileDraft</title>
</svelte:head>

<section class="panel" aria-label="Advanced panel test bench">
	<h2>Advanced panel test bench</h2>
	<AdvancedPanel />
</section>

<style>
	.panel {
		max-width: 720px;
		margin: 0 auto;
		padding: 1rem;
	}
</style>
