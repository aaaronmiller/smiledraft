<script lang="ts">
	/**
	 * Visible undo history (WP-09, SPEC-038): every committed step with
	 * its plain-language label, newest first. Choosing a step undoes or
	 * redoes to exactly that point in the history.
	 */
	import { historySteps, jumpToStep } from '$lib/stores/adjust';
	import { compareScreen } from '$lib/copy/strings';

	const newestFirst = $derived([...$historySteps].reverse());
</script>

<section aria-label={compareScreen.historyHeading} data-testid="history-panel">
	<h3>{compareScreen.historyHeading}</h3>
	{#if $historySteps.length === 0}
		<p>{compareScreen.historyEmpty}</p>
	{:else}
		<ol>
			{#each newestFirst as step (step.index)}
				<li>
					<button
						type="button"
						disabled={step.current}
						aria-current={step.current ? 'true' : undefined}
						aria-label={`${compareScreen.goBackToStep}: ${step.label}`}
						onclick={() => jumpToStep(step.index)}
					>
						{step.label}
						{#if step.current}
							<span class="current-mark">({compareScreen.historyCurrent})</span>
						{/if}
					</button>
				</li>
			{/each}
		</ol>
	{/if}
</section>

<style>
	ol {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}
	button {
		min-height: 44px;
		padding: 0.5rem 1rem;
		border-radius: 10px;
		border: 1px solid var(--line);
		background: var(--raised);
		color: var(--text);
		font-size: 1rem;
		text-align: left;
		width: 100%;
	}
	button:disabled {
		opacity: 0.7;
	}
	.current-mark {
		color: var(--text-2);
		font-size: 0.9rem;
	}
</style>
