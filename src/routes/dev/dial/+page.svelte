<script lang="ts">
	import Dial from '$lib/components/Dial.svelte';
	import { labelFor, signedPercent } from '$lib/components/dial';
	import { dials } from '$lib/copy/strings';

	/**
	 * Dev-only bench for the Dial contract (design.md 4.11). Kept out of the
	 * product flow: no route in the app links here. Exists so the Playwright
	 * accessibility snapshot test and manual checks can exercise the dials.
	 */

	let whiteness = $state(0);
	let size = $state(0);
	let spacing = $state(0);
	let log = $state<string[]>([]);

	function onCommit(name: string) {
		return (before: number) => {
			log = [
				`${name}: ${signedPercent(before)} to ${signedPercent(currentValue(name))}`,
				...log
			].slice(0, 8);
		};
	}

	function currentValue(name: string): number {
		return name === 'Whiteness' ? whiteness : name === 'Size' ? size : spacing;
	}
</script>

<svelte:head>
	<title>Dial test bench | SmileDraft</title>
</svelte:head>

<section class="panel dials" aria-label="Dial test bench">
	<h2>Dial test bench</h2>
	<p>One entry per gesture in the log below proves the SPEC-038 history hook.</p>

	<div class="dial-rows">
		<div class="dial-row">
			<Dial
				label={dials.whiteness.name}
				description={dials.whiteness.description}
				labels={dials.whiteness.labels}
				kind="gradient"
				bind:value={whiteness}
				onCommit={onCommit('Whiteness')}
			/>
			<div class="dial-meta">
				<h3>{dials.whiteness.name}</h3>
				<div class="val">
					<b>{labelFor(dials.whiteness.labels, whiteness)}</b>
					{signedPercent(whiteness)}
				</div>
				<p>{dials.whiteness.description}</p>
			</div>
		</div>

		<div class="dial-row">
			<Dial
				label={dials.size.name}
				description={dials.size.description}
				labels={dials.size.labels}
				kind="grow"
				bind:value={size}
				onCommit={onCommit('Size')}
			/>
			<div class="dial-meta">
				<h3>{dials.size.name}</h3>
				<div class="val">
					<b>{labelFor(dials.size.labels, size)}</b>
					{signedPercent(size)}
				</div>
				<p>{dials.size.description}</p>
			</div>
		</div>

		<div class="dial-row">
			<Dial
				label={dials.spacing.name}
				description={dials.spacing.description}
				labels={dials.spacing.labels}
				kind="gaps"
				bind:value={spacing}
				onCommit={onCommit('Spacing')}
			/>
			<div class="dial-meta">
				<h3>{dials.spacing.name}</h3>
				<div class="val">
					<b>{labelFor(dials.spacing.labels, spacing)}</b>
					{signedPercent(spacing)}
				</div>
				<p>{dials.spacing.description}</p>
			</div>
		</div>
	</div>

	<h3>Gesture log</h3>
	<ol>
		{#each log as entry, i (i)}
			<li>{entry}</li>
		{/each}
	</ol>
	{#if log.length === 0}
		<p>No gestures yet. Turn a dial.</p>
	{/if}
</section>

<style>
	.dials {
		display: grid;
		gap: 6px;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius-panel);
		padding: 16px;
		max-width: 640px;
		margin: 24px auto;
	}
	h2 {
		margin: 0;
	}
	.dial-rows {
		display: grid;
		gap: 6px;
	}
	.dial-row {
		display: grid;
		grid-template-columns: 132px 1fr;
		align-items: center;
		gap: 14px;
		padding: 6px 4px;
	}
	.dial-row + .dial-row {
		border-top: 1px solid var(--line);
	}
	.dial-meta h3 {
		margin: 0;
		font-size: 1.1rem;
	}
	.dial-meta .val {
		font-size: 1.05rem;
		font-variant-numeric: tabular-nums;
	}
	.dial-meta .val b {
		color: var(--accent);
	}
	.dial-meta p {
		margin: 2px 0 0;
		color: var(--text-2);
		font-size: 0.88rem;
	}
	@media (max-width: 640px) {
		.dial-rows {
			grid-template-columns: repeat(3, 1fr);
			gap: 4px;
		}
		.dial-row {
			grid-template-columns: 1fr;
			justify-items: center;
			text-align: center;
			gap: 4px;
			padding: 0;
		}
		.dial-row + .dial-row {
			border-top: none;
		}
		.dial-meta p {
			display: none;
		}
	}
</style>
