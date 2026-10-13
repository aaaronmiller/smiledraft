<script lang="ts">
	/* eslint-disable @typescript-eslint/no-unsafe-call -- Svelte 5 $state runes report as any to eslint */
	/**
	 * Side-by-side variant comparison grid (WP-09, SPEC-041).
	 *
	 * The user picks 2 to 4 kept looks; the grid shows them next to the
	 * current settings, each rendered at card size with its name and
	 * its settings in plain language. "Use this look" applies a look
	 * and closes the grid.
	 */
	import { applyVariant, variants } from '$lib/stores/variants';
	import { dialValues, type DialValues } from '$lib/stores/adjust';
	import { describeDialsLong } from '$lib/compare/describe';
	import { compareScreen } from '$lib/copy/strings';
	import VariantCard from './VariantCard.svelte';

	interface Props {
		open: boolean;
		/** Preview width / height, so cards keep the photo's shape. */
		aspect: number;
		renderLook: (dials: DialValues, canvas: HTMLCanvasElement) => void;
	}

	let { open = $bindable(false), aspect, renderLook }: Props = $props();

	let selected: string[] = $state([]);
	let closeBtn: HTMLButtonElement | null = $state(null);
	let wasOpen = false;

	const canCompare = $derived($variants.length >= 2);
	const inRange = $derived(selected.length >= 2 && selected.length <= 4);
	const selectedVariants = $derived($variants.filter((v) => selected.includes(v.id)));

	// When the grid opens, keep a still-valid selection or pre-select up
	// to four looks; move focus to the close button for keyboard users.
	// The guard keeps later checkbox toggles from re-running the init.
	$effect(() => {
		if (open && !wasOpen) {
			const ids = $variants.map((v) => v.id);
			const keep = selected.filter((id) => ids.includes(id)).slice(0, 4);
			selected = keep.length >= 2 ? keep : ids.slice(0, 4);
			closeBtn?.focus();
		}
		wasOpen = open;
	});

	function toggle(id: string, checked: boolean): void {
		selected = checked ? [...selected, id] : selected.filter((s) => s !== id);
	}

	function useLook(id: string): void {
		if (applyVariant(id)) open = false;
	}
</script>

{#if open}
	<section aria-label={compareScreen.gridHeading} data-testid="variant-grid" class="grid-panel">
		<div class="grid-head">
			<h3>{compareScreen.gridHeading}</h3>
			<button
				type="button"
				bind:this={closeBtn}
				data-testid="grid-close"
				onclick={() => (open = false)}
			>
				{compareScreen.close}
			</button>
		</div>
		{#if !canCompare}
			<p>{compareScreen.gridNeedMore}</p>
		{:else}
			<p>{compareScreen.gridHint}</p>
			<fieldset>
				<legend>{compareScreen.gridChoosePrompt}</legend>
				{#each $variants as v (v.id)}
					<label>
						<input
							type="checkbox"
							checked={selected.includes(v.id)}
							onchange={(e) => toggle(v.id, e.currentTarget.checked)}
						/>
						{v.name}
					</label>
				{/each}
			</fieldset>
			{#if inRange}
				<div class="grid" data-testid="variant-grid-cards">
					<VariantCard
						name={compareScreen.currentLook}
						summary={describeDialsLong($dialValues)}
						dials={$dialValues}
						{aspect}
						{renderLook}
					/>
					{#each selectedVariants as v (v.id)}
						<VariantCard
							name={v.name}
							summary={describeDialsLong(v.dials)}
							dials={v.dials}
							{aspect}
							{renderLook}
							actionLabel={compareScreen.useThisLook}
							onAction={() => useLook(v.id)}
						/>
					{/each}
				</div>
			{/if}
		{/if}
	</section>
{/if}

<style>
	.grid-panel {
		border: 1px solid var(--line);
		border-radius: 14px;
		padding: 1rem;
		background: var(--surface);
	}
	.grid-head {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 1rem;
	}
	.grid-head h3 {
		margin: 0;
	}
	fieldset {
		border: 1px solid var(--line);
		border-radius: 10px;
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem 1rem;
		padding: 0.75rem;
	}
	label {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 44px;
	}
	input[type='checkbox'] {
		width: 1.4rem;
		height: 1.4rem;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
		gap: 1rem;
		margin-top: 1rem;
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
