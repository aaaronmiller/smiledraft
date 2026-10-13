<script lang="ts">
	/**
	 * Saved looks tray (WP-09, SPEC-041): keep up to six named looks,
	 * apply any of them back to the dials, or remove them. Looks persist
	 * for the session; applying one is a single undo step (SPEC-038).
	 */
	import { dialValues } from '$lib/stores/adjust';
	import {
		applyVariant,
		removeVariant,
		saveVariant,
		variants,
		MAX_VARIANTS
	} from '$lib/stores/variants';
	import { describeDials } from '$lib/compare/describe';
	import { compareScreen } from '$lib/copy/strings';
	import VariantThumb from './VariantThumb.svelte';

	interface Props {
		/** Snapshot of the current edited photo for the tray thumbnail. */
		takeSnapshot: () => ImageData | null;
	}

	let { takeSnapshot }: Props = $props();

	let naming = $state(false);
	let name = $state('');
	let savedFlash = $state(false);
	let flashTimer: ReturnType<typeof setTimeout> | null = null;
	let nameInput: HTMLInputElement | null = $state(null);

	const isFull = $derived($variants.length >= MAX_VARIANTS);

	function startNaming(): void {
		name = describeDials($dialValues);
		naming = true;
		savedFlash = false;
		// Focus the name field once the form renders.
		setTimeout(() => nameInput?.focus(), 0);
	}

	function save(): void {
		const result = saveVariant(name, takeSnapshot());
		if (result === 'full') return;
		naming = false;
		savedFlash = true;
		if (flashTimer) clearTimeout(flashTimer);
		flashTimer = setTimeout(() => {
			savedFlash = false;
		}, 3000);
	}
</script>

<section aria-label={compareScreen.trayHeading} data-testid="variants-tray">
	<h3>{compareScreen.trayHeading}</h3>
	{#if $variants.length === 0 && !naming}
		<p>{compareScreen.trayEmpty}</p>
	{/if}
	{#if $variants.length > 0}
		<ul class="tray">
			{#each $variants as v (v.id)}
				<li>
					<button
						type="button"
						class="look"
						data-testid={`variant-${v.id}`}
						aria-label={`${compareScreen.useLook}: ${v.name}`}
						onclick={() => applyVariant(v.id)}
					>
						<VariantThumb thumb={v.thumb} />
						<span class="name">{v.name}</span>
					</button>
					<button
						type="button"
						class="remove"
						data-testid={`variant-remove-${v.id}`}
						aria-label={`${compareScreen.removeLook}: ${v.name}`}
						onclick={() => removeVariant(v.id)}
					>
						&times;
					</button>
				</li>
			{/each}
		</ul>
	{/if}
	{#if naming}
		<form
			data-testid="variant-name-form"
			onsubmit={(e) => {
				e.preventDefault();
				save();
			}}
		>
			<label>
				{compareScreen.lookNameLabel}
				<input
					bind:this={nameInput}
					bind:value={name}
					maxlength={40}
					data-testid="variant-name"
					autocomplete="off"
				/>
			</label>
			<button type="submit" data-testid="variant-save">{compareScreen.saveLook}</button>
			<button
				type="button"
				onclick={() => {
					naming = false;
				}}
			>
				{compareScreen.cancel}
			</button>
		</form>
	{:else}
		<button type="button" data-testid="keep-look" disabled={isFull} onclick={startNaming}>
			{compareScreen.keepThisLook}
		</button>
	{/if}
	{#if isFull}
		<p data-testid="tray-full-note">{compareScreen.trayFull}</p>
	{/if}
	<p role="status" aria-live="polite">
		{#if savedFlash}{compareScreen.lookSaved}{/if}
	</p>
</section>

<style>
	.tray {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem;
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.tray li {
		display: flex;
		align-items: flex-start;
		gap: 0.25rem;
	}
	.look {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		align-items: center;
		padding: 0.5rem;
		border: 1px solid var(--line);
		border-radius: 10px;
		background: var(--raised);
		min-width: 44px;
		min-height: 44px;
	}
	.look .name {
		max-width: 120px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 0.85rem;
	}
	.remove {
		min-width: 44px;
		min-height: 44px;
		font-size: 1.4rem;
		line-height: 1;
		border: 1px solid var(--line);
		border-radius: 10px;
		background: var(--raised);
	}
	form {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		align-items: end;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}
	input {
		font-size: 1rem;
		padding: 0.5rem;
		border-radius: 8px;
		border: 1px solid var(--line);
		background: var(--surface);
		color: var(--text);
		min-width: 12rem;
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
