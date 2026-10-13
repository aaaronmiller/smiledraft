<script lang="ts">
	import { onMount } from 'svelte';
	import '@fontsource/atkinson-hyperlegible-next/400.css';
	import '@fontsource/atkinson-hyperlegible-next/500.css';
	import '@fontsource/atkinson-hyperlegible-next/700.css';
	import '@fontsource/atkinson-hyperlegible-next/800.css';
	import '../app.css';
	import TopBar from '$lib/components/TopBar.svelte';
	import DownloadConsentDialog from '$lib/components/DownloadConsentDialog.svelte';
	import { initPersistence } from '$lib/persist/session';
	import { registerServiceWorker } from '$lib/persist/sw';
	import type { Snippet } from 'svelte';

	interface Props {
		children: Snippet;
	}

	let { children }: Props = $props();

	onMount(() => {
		// WP-14: boot persistence (SPEC-091/094/212) and register the
		// offline service worker (SPEC-092). Neither may break the app.
		void initPersistence().catch(() => undefined);
		void registerServiceWorker().catch(() => undefined);
	});
</script>

<TopBar />
<main>
	{@render children()}
</main>
<DownloadConsentDialog />
