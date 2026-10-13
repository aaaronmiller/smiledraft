<script lang="ts">
	/**
	 * Saved-work section on the start screen (WP-14).
	 * SPEC-091: restore offer for the last photo/outline/settings plus a
	 * single "delete all my stored data" action.
	 * SPEC-094: "Don't keep my photo on this device" for shared computers.
	 * SPEC-212: stored data from a newer app version is never opened
	 * blindly; the UI offers to clear it instead.
	 */
	import { storage } from '$lib/copy/strings';
	import {
		deleteAllData,
		discardRestoreOffer,
		keepOnDevice,
		persistenceReady,
		restoreOffer,
		restoreSession,
		setKeepOnDevice,
		storageVersionStatus
	} from '$lib/persist/session';

	let confirmingDelete = $state(false);
	let deletedNote = $state(false);
	let busy = $state(false);

	async function onContinue(): Promise<void> {
		busy = true;
		try {
			await restoreSession();
		} finally {
			busy = false;
		}
	}

	async function onToggleKeep(event: Event): Promise<void> {
		const dontKeep = (event.target as HTMLInputElement).checked;
		busy = true;
		try {
			await setKeepOnDevice(!dontKeep);
		} finally {
			busy = false;
		}
	}

	async function onDelete(): Promise<void> {
		busy = true;
		try {
			await deleteAllData();
			confirmingDelete = false;
			deletedNote = true;
		} finally {
			busy = false;
		}
	}
</script>

{#if $persistenceReady}
	<section class="storage" aria-label={storage.sectionHeading} data-testid="storage-section">
		<h2>{storage.sectionHeading}</h2>

		{#if $storageVersionStatus === 'unsupported'}
			<div class="card notice" data-testid="version-notice">
				<strong>{storage.newerVersionTitle}</strong>
				<p>{storage.newerVersionDetail}</p>
				<button type="button" class="btn" disabled={busy} onclick={onDelete}>
					{storage.clearAndStartFresh}
				</button>
			</div>
		{/if}

		{#if $restoreOffer}
			<div class="card restore" data-testid="restore-offer">
				<strong>{storage.restoreTitle}</strong>
				<p>
					{storage.restoreDetail}
					{storage.restoreWhen.replace('{when}', $restoreOffer.savedOn)}
				</p>
				<div class="row">
					<button
						type="button"
						class="btn primary"
						disabled={busy}
						onclick={onContinue}
						data-testid="restore-continue"
					>
						{storage.continue}
					</button>
					<button type="button" class="btn" disabled={busy} onclick={discardRestoreOffer}>
						{storage.startFresh}
					</button>
				</div>
			</div>
		{/if}

		<label class="keep">
			<input
				type="checkbox"
				checked={!$keepOnDevice}
				disabled={busy}
				onchange={onToggleKeep}
				data-testid="dont-keep-toggle"
			/>
			<span>
				<strong>{storage.keepLabel}</strong>
				<span class="detail">{storage.keepDetail}</span>
			</span>
		</label>

		{#if confirmingDelete}
			<div class="card confirm" data-testid="delete-confirm">
				<strong>{storage.deleteTitle}</strong>
				<p>{storage.deleteDetail}</p>
				<div class="row">
					<button type="button" class="btn primary" disabled={busy} onclick={onDelete}>
						{storage.confirmDelete}
					</button>
					<button
						type="button"
						class="btn"
						disabled={busy}
						onclick={() => (confirmingDelete = false)}
					>
						{storage.cancel}
					</button>
				</div>
			</div>
		{:else}
			<button
				type="button"
				class="btn"
				disabled={busy}
				onclick={() => (confirmingDelete = true)}
				data-testid="delete-data"
			>
				{storage.delete}
			</button>
		{/if}
		{#if deletedNote}
			<p role="status">{storage.deleted}</p>
		{/if}
	</section>
{/if}

<style>
	.storage {
		width: 100%;
		max-width: 720px;
		margin: 24px auto 0;
		padding: 20px 16px 0;
		border-top: 1px solid var(--line);
		display: flex;
		flex-direction: column;
		gap: 16px;
		align-items: stretch;
		text-align: left;
	}
	.storage h2 {
		font-size: 1.1rem;
		margin: 0;
	}
	.card {
		border: 1px solid var(--line);
		border-radius: var(--radius-panel);
		background: var(--raised);
		padding: 16px;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.card p {
		margin: 0;
		color: var(--text-2);
	}
	.row {
		display: flex;
		gap: 10px;
		flex-wrap: wrap;
	}
	.keep {
		display: flex;
		gap: 12px;
		align-items: flex-start;
		cursor: pointer;
	}
	.keep input {
		width: 22px;
		height: 22px;
		margin-top: 2px;
		flex-shrink: 0;
		accent-color: var(--accent);
	}
	.keep > span {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.detail {
		color: var(--text-2);
		font-size: 0.92rem;
	}
</style>
