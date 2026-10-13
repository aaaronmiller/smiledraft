<script lang="ts">
	/**
	 * SPEC-104: one-time question shown when the metadata cannot say whether
	 * the photo is mirrored. The answer is stored on the photo record; the
	 * question never reappears for that photo.
	 */
	import { mirrorQuestion } from '$lib/copy/strings';
	import { answerMirrorQuestion } from '$lib/stores/photo';
</script>

<div
	class="mirror-scrim"
	data-testid="mirror-question"
	role="dialog"
	aria-modal="true"
	aria-labelledby="mirror-heading"
>
	<div class="mirror-card">
		<h2 id="mirror-heading">{mirrorQuestion.heading}</h2>
		<p class="question">{mirrorQuestion.question}</p>
		<p class="detail">{mirrorQuestion.detail}</p>
		<div class="actions">
			<button type="button" class="btn primary" onclick={() => answerMirrorQuestion(true)}>
				{mirrorQuestion.yes}
			</button>
			<button type="button" class="btn" onclick={() => answerMirrorQuestion(false)}>
				{mirrorQuestion.no}
			</button>
		</div>
	</div>
</div>

<style>
	.mirror-scrim {
		position: fixed;
		inset: 0;
		background: var(--scrim);
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 20px;
		z-index: 40;
	}
	.mirror-card {
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius-panel);
		padding: 28px 24px;
		max-width: 440px;
		text-align: center;
	}
	.mirror-card h2 {
		margin: 0 0 8px;
		font-size: 1.25rem;
	}
	.question {
		font-weight: 700;
		margin: 0 0 8px;
	}
	.detail {
		color: var(--text-2);
		margin: 0 0 20px;
	}
	.actions {
		display: flex;
		gap: 12px;
		justify-content: center;
		flex-wrap: wrap;
	}
</style>
