<script lang="ts">
	/**
	 * Dev-only bench for the SPEC-095 large-download consent dialog (WP-14).
	 * Triggers the real ensureDownloadConsent path with the teeth-outline
	 * weights size and reports the outcome. No product flow links here.
	 */
	import { onMount } from 'svelte';
	import { ensureDownloadConsent } from '$lib/persist/consent';

	let outcome = $state('waiting');

	onMount(() => {
		void ensureDownloadConsent({
			label: 'sharper teeth outline',
			sizeBytes: 114_000_000
		}).then((approved) => {
			outcome = approved ? 'downloaded' : 'declined';
		});
	});
</script>

<h1>Download consent bench</h1>
<p data-testid="consent-outcome">{outcome}</p>
