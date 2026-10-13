<script lang="ts">
	/**
	 * Error screen (WP-04 + WP-05): every ingest failure and every blocking
	 * vision quality gate lands here with a plain-language message, the
	 * next action, and the good-photo example (SPEC-102: shown with every
	 * photo-related error). SPEC-015: each gate shows its specific message.
	 */
	import {
		errors,
		goodPhotoTips,
		ingestErrors,
		qualityGates,
		startScreen,
		visionError
	} from '$lib/copy/strings';
	import { appState } from '$lib/stores/appState';
	import { clearPhoto, ingestFailure, photo } from '$lib/stores/photo';
	import { resetVision, visionBlocked, visionError as visionErrorStore } from '$lib/stores/vision';
	import { manualMarkActive } from '$lib/stores/outline';
	import ManualMarkScreen from './ManualMarkScreen.svelte';

	const failure = $derived($ingestFailure);
	const blocked = $derived($visionBlocked);
	const failed = $derived($visionErrorStore);
	const marking = $derived($manualMarkActive);
	/** SPEC-017: manual marking is offered whenever a photo exists to mark. */
	const canMark = $derived($photo !== null);

	const copy = $derived(() => {
		const blockGate = blocked?.find((g) => g.severity === 'block');
		if (blockGate) {
			const entry = qualityGates[blockGate.code];
			if (entry) return entry.block;
		}
		if (failed) return visionError;
		if (failure && failure.code in ingestErrors) return ingestErrors[failure.code];
		return errors.photoUnreadable;
	});

	function chooseAnother(): void {
		resetVision();
		clearPhoto();
		appState.go('capture');
	}

	/** SPEC-017: the second recovery action (mark the teeth by hand). */
	function markMyTeeth(): void {
		manualMarkActive.set(true);
	}
</script>

{#if marking}
	<ManualMarkScreen />
{:else}
	<section class="error-wrap" data-testid="error-screen">
		<div class="error">
			<h1>{copy().message}</h1>
			<div class="actions">
				<button type="button" class="btn primary" onclick={chooseAnother}>
					{copy().action}
				</button>
				{#if canMark}
					<button type="button" class="btn" data-testid="mark-my-teeth" onclick={markMyTeeth}>
						{errors.markMyTeeth}
					</button>
				{/if}
			</div>
			<div class="tips" aria-label={startScreen.goodPhotoTitle}>
				<h2>{startScreen.goodPhotoTitle}</h2>
				<ul>
					{#each goodPhotoTips as tip (tip.title)}
						<li>
							<strong>{tip.title}</strong>
							<span>{tip.detail}</span>
						</li>
					{/each}
				</ul>
			</div>
		</div>
	</section>
{/if}

<style>
	.error-wrap {
		display: flex;
		justify-content: center;
		padding: 40px 16px;
	}
	.error {
		width: 100%;
		max-width: 560px;
		text-align: center;
	}
	.error h1 {
		font-size: 1.4rem;
		margin: 0 0 20px;
	}
	.actions {
		margin-bottom: 32px;
	}
	.tips {
		text-align: left;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius-panel);
		padding: 20px 24px;
	}
	.tips h2 {
		font-size: 1.05rem;
		margin: 0 0 12px;
	}
	.tips ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 10px;
	}
	.tips li {
		display: grid;
		gap: 2px;
	}
	.tips span {
		color: var(--text-2);
	}
</style>
