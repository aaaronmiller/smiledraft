<script lang="ts">
	import '@fontsource/atkinson-hyperlegible-next/400.css';
	import '@fontsource/atkinson-hyperlegible-next/500.css';
	import '@fontsource/atkinson-hyperlegible-next/700.css';
	import '@fontsource/atkinson-hyperlegible-next/800.css';
	import '../app.css';
	import TopBar from '$lib/components/TopBar.svelte';
	import type { Snippet } from 'svelte';

	interface Props {
		children: Snippet;
	}

	let { children }: Props = $props();
</script>

<TopBar />
<main>
	{@render children()}
</main>
