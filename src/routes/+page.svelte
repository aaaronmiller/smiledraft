<script lang="ts">
	/**
	 * App router (WP-04): renders the screen for the current machine state.
	 * start -> capture -> loading -> analysing | error, per the exits
	 * declared in src/lib/state/machine.ts (SPEC-210).
	 */
	import StartScreen from '$lib/components/StartScreen.svelte';
	import CaptureScreen from '$lib/components/CaptureScreen.svelte';
	import LoadingScreen from '$lib/components/LoadingScreen.svelte';
	import AnalysingScreen from '$lib/components/AnalysingScreen.svelte';
	import ReviewScreen from '$lib/components/ReviewScreen.svelte';
	import FixToolsScreen from '$lib/components/FixToolsScreen.svelte';
	import AdjustScreen from '$lib/components/AdjustScreen.svelte';
	import ErrorScreen from '$lib/components/ErrorScreen.svelte';
	import { appState } from '$lib/stores/appState';

	let captureMode: 'upload' | 'camera' = $state('upload');

	function choosePhoto(): void {
		captureMode = 'upload';
		appState.go('capture');
	}

	function useCamera(): void {
		// Camera capture is WP-11; the capture screen explains the upload path.
		captureMode = 'camera';
		appState.go('capture');
	}
</script>

<div data-state={$appState} data-testid="app-state">
	{#if $appState === 'start'}
		<StartScreen onChoosePhoto={choosePhoto} onUseCamera={useCamera} />
	{:else if $appState === 'capture'}
		<CaptureScreen mode={captureMode} />
	{:else if $appState === 'loading'}
		<LoadingScreen />
	{:else if $appState === 'analysing'}
		<AnalysingScreen />
	{:else if $appState === 'review'}
		<ReviewScreen />
	{:else if $appState === 'fix'}
		<FixToolsScreen />
	{:else if $appState === 'adjust'}
		<AdjustScreen />
	{:else if $appState === 'error'}
		<ErrorScreen />
	{:else}
		<!-- export belongs to a later work package. -->
		<section class="future-wrap" data-testid="future-screen">
			<p>This step is built by a later work package.</p>
		</section>
	{/if}
</div>

<style>
	.future-wrap {
		display: flex;
		justify-content: center;
		padding: 64px 16px;
		color: var(--text-2);
	}
</style>
