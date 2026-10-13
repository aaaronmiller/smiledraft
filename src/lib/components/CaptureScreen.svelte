<script lang="ts">
	/**
	 * Capture screen (WP-04, SPEC-001).
	 * Upload path: file picker + drag and drop, filtered to the four
	 * supported formats. Camera capture is WP-11; until then the camera
	 * entry explains the upload path instead (SPEC-008 spirit).
	 */
	import { ACCEPTED_MIME_TYPES } from '$lib/ingest/format';
	import { acceptPhoto } from '$lib/ingest/actions';
	import { captureScreen } from '$lib/copy/strings';
	import { appState } from '$lib/stores/appState';

	let { mode = 'upload' }: { mode?: 'upload' | 'camera' } = $props();

	let fileInput: HTMLInputElement | null = $state(null);
	let dragging = $state(false);

	function openPicker(): void {
		fileInput?.click();
	}

	function onFiles(files: FileList | null): void {
		const file = files?.[0];
		if (!file) return;
		void acceptPhoto(file, 'upload');
	}

	function onDrop(event: DragEvent): void {
		event.preventDefault();
		dragging = false;
		onFiles(event.dataTransfer?.files ?? null);
	}

	function goBack(): void {
		appState.go('start');
	}
</script>

<section class="capture-wrap" data-testid="capture-screen">
	<div class="capture">
		{#if mode === 'camera'}
			<h1>{captureScreen.cameraNotReadyTitle}</h1>
			<p>{captureScreen.cameraNotReadyDetail}</p>
			<div class="actions">
				<button type="button" class="btn primary" onclick={openPicker}>
					{captureScreen.chooseFile}
				</button>
				<button type="button" class="btn" onclick={goBack}>
					{captureScreen.back}
				</button>
			</div>
		{:else}
			<h1>{captureScreen.heading}</h1>
			<p>{captureScreen.hint}</p>
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
				class="dropzone"
				class:dragging
				ondragover={(e) => {
					e.preventDefault();
					dragging = true;
				}}
				ondragleave={() => (dragging = false)}
				ondrop={onDrop}
			>
				<button type="button" class="btn primary" onclick={openPicker}>
					{captureScreen.chooseFile}
				</button>
				<p class="drop-hint">{captureScreen.dropHint}</p>
			</div>
			<div class="actions">
				<button type="button" class="btn" onclick={goBack}>
					{captureScreen.back}
				</button>
			</div>
		{/if}
		<input
			bind:this={fileInput}
			type="file"
			accept={ACCEPTED_MIME_TYPES}
			data-testid="file-input"
			class="visually-hidden"
			aria-label={captureScreen.chooseFile}
			onchange={(e) => onFiles(e.currentTarget.files)}
		/>
	</div>
</section>

<style>
	.capture-wrap {
		display: flex;
		justify-content: center;
		padding: 32px 16px;
	}
	.capture {
		width: 100%;
		max-width: 560px;
		text-align: center;
	}
	.capture h1 {
		font-size: 1.6rem;
		margin: 0 0 8px;
	}
	.capture p {
		color: var(--text-2);
		margin: 0 0 20px;
	}
	.dropzone {
		border: 2px dashed var(--line);
		border-radius: var(--radius-panel);
		padding: 40px 20px;
		margin-bottom: 20px;
		background: var(--surface);
	}
	.dropzone.dragging {
		border-color: var(--accent);
		background: var(--raised);
	}
	.drop-hint {
		margin: 12px 0 0;
		font-size: 0.9rem;
	}
	.actions {
		display: flex;
		gap: 12px;
		justify-content: center;
		flex-wrap: wrap;
	}
</style>
