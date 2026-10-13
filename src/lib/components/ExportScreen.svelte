<script lang="ts">
	/**
	 * Export screen (WP-10): save the adjusted photo, the dentist card, the
	 * printable PDF, or share them through the device share sheet.
	 * SPEC-050, SPEC-051, SPEC-052, SPEC-053, SPEC-054, SPEC-101.
	 */
	import { onDestroy } from 'svelte';
	import { appState } from '$lib/stores/appState';
	import { photo, clearPhoto } from '$lib/stores/photo';
	import { visionResult, resetVision } from '$lib/stores/vision';
	import { segmentResult, resetSegment } from '$lib/stores/segment';
	import { dialValues, resetAdjust } from '$lib/stores/adjust';
	import { shadeReadout, shadeShift } from '$lib/stores/shade';
	import { exportScreen } from '$lib/copy/strings';
	import {
		ExportClient,
		buildExportSegment,
		buildExportVision,
		downloadBlob,
		exportFileName
	} from '$lib/export/client';
	import { canShare, shareFiles } from '$lib/export/share';
	import { cardDate } from '$lib/export/card';
	import type { ExportFormat } from '$lib/export/types';
	import { prefGet, prefSet } from '$lib/persist/prefs';

	const VISUAL_AID_KEY = 'smiledraft.visualAidSeen.v1';

	let format: ExportFormat = $state('jpeg');
	let mouthOnly = $state(false);
	let pdfPage: 'letter' | 'a4' = $state('letter');
	let busy = $state<string | null>(null);
	let error = $state<string | null>(null);
	let notice = $state<string | null>(null);
	let photoUrl = $state<string | null>(null);
	let photoDims = $state<string | null>(null);
	let cardUrl = $state<string | null>(null);
	let cardKind = $state<string | null>(null);
	let showVisualAid = $state(prefGet(VISUAL_AID_KEY) !== '1');

	let client: ExportClient | null = null;
	let exportedPhotoId: string | null = null;
	let photoBlob: Blob | null = null;

	function getClient(): ExportClient {
		if (!client) client = new ExportClient();
		return client;
	}

	function dismissVisualAid(): void {
		showVisualAid = false;
		// WP-14: through the prefs gate, so "don't keep my photo" also
		// keeps this note in memory only. A failed write just shows the
		// note again next time.
		prefSet(VISUAL_AID_KEY, '1');
	}

	function fail(): void {
		busy = null;
		error = exportScreen.exportFailedDetail;
	}

	function trackUrl(url: string | null, prev: string | null): string | null {
		if (prev) URL.revokeObjectURL(prev);
		return url;
	}

	/** Run the photo export unless this photo is already exported. */
	async function ensurePhotoExported(): Promise<boolean> {
		const p = $photo;
		const v = $visionResult;
		const seg = $segmentResult;
		if (!p || !v || !seg) {
			error = exportScreen.exportFailedDetail;
			return false;
		}
		if (photoBlob && exportedPhotoId === p.id) return true;
		busy = exportScreen.working;
		error = null;
		try {
			const result = await getClient().exportPhoto({
				photoId: p.id,
				upright: p.upright,
				vision: buildExportVision(v),
				segment: buildExportSegment(seg),
				// WP-13 (SPEC-071): the shade-target shift is baked into the
				// export so the saved photo matches the preview.
				params: { ...$dialValues, shade: $shadeShift ?? undefined },
				format
			});
			if (!result.ok) {
				fail();
				return false;
			}
			photoBlob = result.blob;
			exportedPhotoId = p.id;
			photoUrl = trackUrl(URL.createObjectURL(result.blob), photoUrl);
			photoDims = `${result.width} x ${result.height}`;
			if (result.downscaled || result.renderCapped) {
				notice = exportScreen.smallerDetail;
			}
			return true;
		} catch {
			fail();
			return false;
		} finally {
			busy = null;
		}
	}

	async function savePhoto(): Promise<void> {
		if (!(await ensurePhotoExported()) || !photoBlob || !$photo) return;
		downloadBlob(photoBlob, exportFileName('photo', format, $photo.id));
		notice = exportScreen.photoSaved;
	}

	async function runCard(asPdf: boolean): Promise<void> {
		if (!(await ensurePhotoExported()) || !$photo) return;
		busy = exportScreen.working;
		error = null;
		try {
			const result = await getClient().exportCard({
				photoId: $photo.id,
				params: $dialValues,
				mouthOnly,
				format,
				shade: $shadeReadout
					? { name: $shadeReadout.tabName, accuracy: $shadeReadout.accuracy }
					: null,
				date: cardDate(),
				pdfPage: asPdf ? pdfPage : null
			});
			if (!result.ok) {
				fail();
				return;
			}
			cardUrl = trackUrl(URL.createObjectURL(result.blob), cardUrl);
			cardKind = asPdf ? 'PDF' : format.toUpperCase();
			downloadBlob(result.blob, exportFileName('card', asPdf ? 'pdf' : format, $photo.id));
			notice = exportScreen.cardSaved;
		} catch {
			fail();
		} finally {
			busy = null;
		}
	}

	async function share(kind: 'photo' | 'card'): Promise<void> {
		if (!(await ensurePhotoExported()) || !photoBlob || !$photo) return;
		busy = exportScreen.working;
		error = null;
		try {
			let blob = photoBlob;
			let name = exportFileName('photo', format, $photo.id);
			if (kind === 'card') {
				const result = await getClient().exportCard({
					photoId: $photo.id,
					params: $dialValues,
					mouthOnly,
					format,
					shade: $shadeReadout
						? { name: $shadeReadout.tabName, accuracy: $shadeReadout.accuracy }
						: null,
					date: cardDate(),
					pdfPage: null
				});
				if (!result.ok) {
					fail();
					return;
				}
				blob = result.blob;
				name = exportFileName('card', format, $photo.id);
				cardUrl = trackUrl(URL.createObjectURL(blob), cardUrl);
				cardKind = format.toUpperCase();
			}
			const file = new File([blob], name, { type: blob.type });
			if (!canShare([file])) {
				downloadBlob(blob, name);
				notice = exportScreen.shareUnavailable;
				return;
			}
			const outcome = await shareFiles({ files: [file] });
			if (outcome === 'shared') notice = exportScreen.sharedOk;
			else if (outcome === 'unavailable') {
				downloadBlob(blob, name);
				notice = exportScreen.shareUnavailable;
			} else {
				error = exportScreen.exportFailedDetail;
			}
		} catch {
			fail();
		} finally {
			busy = null;
		}
	}

	function keepAdjusting(): void {
		appState.go('adjust');
	}

	function startOver(): void {
		if (photoUrl) URL.revokeObjectURL(photoUrl);
		if (cardUrl) URL.revokeObjectURL(cardUrl);
		photoUrl = null;
		cardUrl = null;
		photoBlob = null;
		exportedPhotoId = null;
		client?.dispose();
		client = null;
		clearPhoto();
		resetVision();
		resetSegment();
		resetAdjust();
		appState.go('start');
	}

	onDestroy(() => {
		if (photoUrl) URL.revokeObjectURL(photoUrl);
		if (cardUrl) URL.revokeObjectURL(cardUrl);
		client?.dispose();
	});
</script>

<section class="export-wrap" data-testid="export-screen" aria-busy={busy !== null}>
	<h1>{exportScreen.heading}</h1>
	<p class="detail">{exportScreen.detail}</p>

	{#if showVisualAid}
		<div class="visual-aid" data-testid="visual-aid-note" role="note">
			<strong>{exportScreen.visualAidTitle}</strong>
			<p>{exportScreen.visualAidBody}</p>
			<button onclick={dismissVisualAid}>{exportScreen.visualAidDismiss}</button>
		</div>
	{/if}

	<fieldset>
		<legend>{exportScreen.formatLabel}</legend>
		<label>
			<input type="radio" name="format" value="jpeg" bind:group={format} disabled={busy !== null} />
			{exportScreen.formatJpeg}
		</label>
		<label>
			<input type="radio" name="format" value="png" bind:group={format} disabled={busy !== null} />
			{exportScreen.formatPng}
		</label>
	</fieldset>

	<fieldset>
		<legend>{exportScreen.cardStyleLabel}</legend>
		<label>
			<input
				type="radio"
				name="cardstyle"
				value="full"
				checked={!mouthOnly}
				onchange={() => (mouthOnly = false)}
				disabled={busy !== null}
			/>
			{exportScreen.cardFull}
		</label>
		<label>
			<input
				type="radio"
				name="cardstyle"
				value="mouth"
				checked={mouthOnly}
				onchange={() => (mouthOnly = true)}
				disabled={busy !== null}
			/>
			{exportScreen.cardMouthOnly}
		</label>
		<p class="detail">{exportScreen.cardMouthOnlyDetail}</p>
	</fieldset>

	<div class="actions">
		<button onclick={savePhoto} disabled={busy !== null}>{exportScreen.savePhoto}</button>
		<button onclick={() => void share('photo')} disabled={busy !== null}>
			{exportScreen.sharePhoto}
		</button>
		<button onclick={() => void runCard(false)} disabled={busy !== null}>
			{exportScreen.saveCard}
		</button>
		<button onclick={() => void share('card')} disabled={busy !== null}>
			{exportScreen.shareCard}
		</button>
		<button onclick={() => void runCard(true)} disabled={busy !== null}>
			{exportScreen.saveCardPdf}
		</button>
		<label class="page-size">
			{exportScreen.pageSizeLabel}
			<select bind:value={pdfPage} disabled={busy !== null}>
				<option value="letter">Letter</option>
				<option value="a4">A4</option>
			</select>
		</label>
	</div>

	{#if busy}
		<p class="status" role="status" data-testid="export-status">{busy}</p>
	{/if}
	{#if error}
		<p class="error" role="alert" data-testid="export-error">{error}</p>
	{/if}
	{#if notice}
		<p class="notice" role="status" data-testid="export-notice">{notice}</p>
	{/if}

	{#if photoUrl}
		<figure>
			<img src={photoUrl} alt="Saved smile preview" />
			{#if photoDims}<figcaption>{photoDims}</figcaption>{/if}
		</figure>
	{/if}
	{#if cardUrl}
		<figure>
			<img src={cardUrl} alt="Dentist card ({cardKind})" />
		</figure>
	{/if}

	<div class="exits">
		<button onclick={keepAdjusting}>{exportScreen.keepAdjusting}</button>
		<button onclick={startOver}>{exportScreen.startOver}</button>
	</div>
</section>

<style>
	.export-wrap {
		max-width: 720px;
		margin: 0 auto;
		padding: 24px 16px 64px;
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	h1 {
		font-size: 1.5rem;
		margin: 0;
	}
	.detail {
		color: var(--text-2);
		margin: 0;
	}
	.visual-aid {
		border: 1px solid var(--border, #ccc);
		border-radius: 12px;
		padding: 16px;
		background: var(--surface-2, #f6f6f6);
	}
	.visual-aid p {
		margin: 8px 0 12px;
	}
	fieldset {
		border: 1px solid var(--border, #ccc);
		border-radius: 12px;
		padding: 12px 16px;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	legend {
		padding: 0 8px;
	}
	label {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 44px;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
	}
	.actions button {
		min-height: 44px;
		padding: 10px 18px;
		border-radius: 999px;
	}
	.page-size {
		min-height: 44px;
	}
	.status,
	.notice {
		color: var(--text-2);
	}
	.error {
		color: var(--danger, #b3261e);
	}
	figure {
		margin: 0;
	}
	figure img {
		max-width: 100%;
		border-radius: 12px;
		border: 1px solid var(--border, #ccc);
	}
	figcaption {
		color: var(--text-2);
		font-size: 0.9rem;
	}
	.exits {
		display: flex;
		gap: 12px;
		margin-top: 8px;
	}
	.exits button {
		min-height: 44px;
		padding: 10px 18px;
	}
</style>
