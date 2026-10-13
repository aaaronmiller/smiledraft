<script lang="ts">
	import { shade as copy } from '$lib/copy/strings';
	import { swatchCss } from '$lib/shade/calibration';
	import { importClinicLibrary } from '$lib/shade/import';
	import { tabsByLightness } from '$lib/shade/libraries';
	import {
		accuracyTier,
		activeLibrary,
		addClinicLibrary,
		allLibraries,
		clearGreyCard,
		clearReferenceTab,
		setShadeLibrary,
		setTargetTab,
		shadeReadout,
		shadeState
	} from '$lib/stores/shade';
	import { photo } from '$lib/stores/photo';
	import ShadeCalibrate from './ShadeCalibrate.svelte';

	/**
	 * Shade guide panel (WP-13). Library picker, target-tab grid,
	 * closest-shade readout with the accuracy label (SPEC-072), grey-card
	 * and shade-tab calibration entry (SPEC-073/074), and clinic guide
	 * import (SPEC-075).
	 */

	let calibrateKind = $state<'grey' | 'tab' | null>(null);
	let importError = $state<string | null>(null);
	let importOk = $state(false);
	let fileInput: HTMLInputElement | null = $state(null);

	const tabs = $derived($activeLibrary ? tabsByLightness($activeLibrary) : []);
	const accuracyNote = $derived(
		$accuracyTier === 'T1'
			? copy.lightCorrectedNote
			: $accuracyTier === 'T2' || $accuracyTier === 'T3'
				? copy.tabCalibratedNote
				: copy.approximateNote
	);

	function onLibraryChange(e: Event): void {
		const id = (e.target as HTMLSelectElement).value;
		importError = null;
		importOk = false;
		setShadeLibrary(id === '' ? null : id);
	}

	function toggleTarget(name: string): void {
		setTargetTab($shadeState.targetTab === name ? null : name);
	}

	async function onImportFile(e: Event): Promise<void> {
		const input = e.target as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		importError = null;
		importOk = false;
		try {
			const text = await file.text();
			const library = importClinicLibrary(text);
			addClinicLibrary(library);
			setShadeLibrary(library.id);
			importOk = true;
		} catch (err) {
			importError = err instanceof Error ? err.message : copy.importFailed;
		}
	}
</script>

<section class="shade-panel" aria-label={copy.heading} data-testid="shade-panel">
	<h3>{copy.heading}</h3>
	<p class="detail">{copy.detail}</p>

	<label class="library">
		{copy.libraryLabel}
		<select
			data-testid="shade-library-picker"
			value={$shadeState.libraryId ?? ''}
			onchange={onLibraryChange}
		>
			<option value="">{copy.noLibrary}</option>
			{#each $allLibraries as lib (lib.id)}
				<option value={lib.id}>{lib.name}{lib.clinic ? ' (clinic)' : ''}</option>
			{/each}
		</select>
	</label>

	{#if $activeLibrary}
		{#if $activeLibrary.orderingOnly}
			<p class="note">{copy.orderingOnlyNote}</p>
		{:else}
			<h4>{copy.targetLabel}</h4>
			<div class="tab-grid" role="group" aria-label={copy.targetLabel}>
				{#each tabs as tab (tab.name)}
					<button
						class="tab"
						class:active={$shadeState.targetTab === tab.name}
						aria-pressed={$shadeState.targetTab === tab.name}
						onclick={() => toggleTarget(tab.name)}
					>
						<span class="swatch" style={`background: ${swatchCss(tab)}`} aria-hidden="true"></span>
						{tab.name}
					</button>
				{/each}
			</div>
			{#if $shadeState.targetTab}
				<button class="linklike" onclick={() => setTargetTab(null)}>{copy.noTarget}</button>
			{/if}

			{#if $shadeReadout}
				<p class="readout" data-testid="shade-readout">
					{copy.closestShade}: {$shadeReadout.tabName}
					<span class="accuracy">{$shadeReadout.accuracy}</span>
				</p>
				{#if $shadeReadout.between}
					<p class="note" data-testid="shade-between">
						{$shadeReadout.between}
					</p>
				{/if}
				<p class="note">{accuracyNote}</p>
			{/if}

			<h4>{copy.greyCardButton} / {copy.tabButton}</h4>
			<div class="calibrate">
				{#if $shadeState.greyCard}
					<p>
						{copy.greyCardSet}
						<button class="linklike" onclick={clearGreyCard}>{copy.greyCardRemove}</button>
					</p>
				{:else}
					<button onclick={() => (calibrateKind = 'grey')}>{copy.greyCardButton}</button>
				{/if}
				{#if $shadeState.referenceTab}
					<p>
						{copy.tabSet}: {$shadeState.referenceTab.name}
						<button class="linklike" onclick={clearReferenceTab}>{copy.tabRemove}</button>
					</p>
				{:else}
					<button onclick={() => (calibrateKind = 'tab')}>{copy.tabButton}</button>
				{/if}
			</div>
		{/if}
	{/if}

	<h4>{copy.importButton}</h4>
	<p class="note">{copy.importHint}</p>
	<div class="import">
		<button onclick={() => fileInput?.click()}>{copy.chooseFile}</button>
		<input
			bind:this={fileInput}
			type="file"
			accept=".json,application/json"
			class="sr"
			aria-label={copy.importButton}
			data-testid="shade-import-input"
			onchange={onImportFile}
		/>
		{#if importOk}
			<p class="ok" data-testid="shade-import-ok">{copy.importLoaded}</p>
		{/if}
		{#if importError}
			<p class="error" data-testid="shade-import-error">{importError}</p>
		{/if}
	</div>
</section>

{#if calibrateKind && $photo}
	<ShadeCalibrate
		kind={calibrateKind}
		bitmap={$photo.preview}
		onDone={() => (calibrateKind = null)}
		onCancel={() => (calibrateKind = null)}
	/>
{/if}

<style>
	.shade-panel {
		border-top: 1px solid var(--line);
		padding-top: 1rem;
		margin-top: 1rem;
	}
	h3 {
		font-size: 0.95rem;
		color: var(--text-2);
		margin: 0 0 0.25rem;
		font-weight: 600;
	}
	h4 {
		font-size: 0.9rem;
		color: var(--text-2);
		margin: 1rem 0 0.5rem;
		font-weight: 600;
	}
	.detail,
	.note {
		color: var(--text-2);
		font-size: 0.9rem;
		margin: 0.25rem 0 0.75rem;
	}
	.library {
		display: flex;
		flex-direction: column;
		gap: 4px;
		max-width: 320px;
	}
	.tab-grid {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin: 0.5rem 0;
	}
	.tab {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		border: 1px solid var(--line);
		border-radius: var(--radius-btn);
		background: var(--surface);
		color: var(--text);
		padding: 0.4rem 0.6rem;
		min-height: 44px;
		cursor: pointer;
		font: inherit;
	}
	.tab.active {
		border-color: var(--accent);
		outline: 2px solid var(--accent);
	}
	.swatch {
		width: 1.25rem;
		height: 1.25rem;
		border-radius: 50%;
		border: 1px solid var(--line);
		flex: none;
	}
	.readout {
		font-weight: 600;
		margin: 0.75rem 0 0.25rem;
	}
	.accuracy {
		font-weight: 400;
		color: var(--text-2);
	}
	.calibrate {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
		align-items: center;
	}
	.calibrate p {
		margin: 0;
	}
	.linklike {
		background: none;
		border: none;
		color: var(--accent);
		text-decoration: underline;
		cursor: pointer;
		font: inherit;
		padding: 0.25rem;
	}
	.import {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		flex-wrap: wrap;
	}
	.ok {
		color: var(--ok);
		margin: 0;
	}
	.error {
		color: var(--danger, #b3261e);
		margin: 0;
	}
</style>
