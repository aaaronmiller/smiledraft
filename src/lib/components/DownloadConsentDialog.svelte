<script lang="ts">
	/**
	 * Large-download consent dialog (WP-14, SPEC-095).
	 *
	 * Rendered from the `downloadConsentRequest` store: the analysis flow
	 * asks before downloading the >10 MB teeth-outline weights on a
	 * data-saving or metered connection. The dialog shows the size and the
	 * user either approves the download or continues without it.
	 */
	import { downloadConsent } from '$lib/copy/strings';
	import {
		answerDownloadConsent,
		downloadConsentRequest,
		formatDownloadSize
	} from '$lib/persist/consent';

	const request = $derived($downloadConsentRequest);
	const body = $derived(
		request ? downloadConsent.detail.replace('{size}', formatDownloadSize(request.sizeBytes)) : ''
	);
</script>

{#if request}
	<div class="scrim" data-testid="download-consent">
		<div
			class="dialog"
			role="alertdialog"
			aria-modal="true"
			aria-labelledby="dlc-title"
			aria-describedby="dlc-body"
		>
			<h2 id="dlc-title">{downloadConsent.title}</h2>
			<p id="dlc-body">{body}</p>
			<div class="row">
				<button
					type="button"
					class="btn primary"
					onclick={() => answerDownloadConsent(true)}
					data-testid="consent-download"
				>
					{downloadConsent.downloadNow}
				</button>
				<button
					type="button"
					class="btn"
					onclick={() => answerDownloadConsent(false)}
					data-testid="consent-skip"
				>
					{downloadConsent.continueWithout}
				</button>
			</div>
		</div>
	</div>
{/if}

<style>
	.scrim {
		position: fixed;
		inset: 0;
		z-index: 60;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 16px;
		background: color-mix(in oklab, black 55%, transparent);
	}
	.dialog {
		width: 100%;
		max-width: 440px;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius-panel);
		padding: 20px;
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.dialog h2 {
		margin: 0;
		font-size: 1.15rem;
	}
	.dialog p {
		margin: 0;
		color: var(--text-2);
	}
	.row {
		display: flex;
		gap: 10px;
		flex-wrap: wrap;
	}
</style>
