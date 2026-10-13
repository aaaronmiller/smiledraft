/**
 * Session persistence orchestrator (WP-14, SPEC-091/094/212).
 *
 * SPEC-091: remembers the last photo, outline and settings on the device,
 * offers to restore them on return, and provides a single action to delete
 * all stored data.
 *
 * SPEC-094: when "don't keep my photo on this device" is on, nothing is
 * written to IndexedDB or localStorage — the session lives in memory only.
 *
 * SPEC-212: records are versioned (schema.ts); an update migrates forward
 * step by step and never reads a newer-than-known schema blindly.
 *
 * Wiring: initPersistence() subscribes to the app stores once. Photo
 * changes save the photo record immediately (it anchors restore);
 * everything else coalesces through a 500 ms debounce (design.md 3.2).
 * Undo stacks are intentionally NOT persisted: a restored session starts
 * with a clean history (ledger decision 0103).
 */

import { get, writable } from 'svelte/store';
import { ingestPhoto } from '$lib/ingest/decode';
import { clampAdvanced, isAdvancedNeutral } from '$lib/adjust/advanced';
import { appState } from '$lib/stores/appState';
import { photo as photoStore } from '$lib/stores/photo';
import { visionResult, analysedPhotoId } from '$lib/stores/vision';
import { segmentResult } from '$lib/stores/segment';
import { outlineDivisions, outlineHard } from '$lib/stores/outline';
import {
	activePreset,
	advancedSettings,
	dialValues,
	NEUTRAL_DIALS,
	resetAdjust
} from '$lib/stores/adjust';
import { variants as variantsStore } from '$lib/stores/variants';
import { textSize } from '$lib/stores/textsize';
import { theme } from '$lib/stores/theme';
import {
	PERSIST_SCHEMA,
	STORES,
	openSessionRecord,
	type PersistedOutline,
	type PersistedPhoto,
	type PersistedSession,
	type PersistedSettings,
	type PersistedVariant,
	type PersistedVision,
	type RestoredState
} from './schema.js';
import { dbClear, dbDelete, dbGet, dbGetAllByPhoto, dbPut, deleteDatabase, openDb } from './db.js';
import { isMemoryOnly, prefGet, prefKeys, prefRemove, prefSet, setMemoryOnly } from './prefs.js';
import {
	photoToRecord,
	recordToPhoto,
	recordToVariant,
	savedOnLabel,
	variantToRecord
} from './records.js';

/** Mirrors ExportScreen.svelte VISUAL_AID_KEY (SPEC-101 one-time note). */
const VISUAL_AID_KEY = 'smiledraft.visualAidSeen.v1';

const SESSION_KEY = 'current';
const SAVE_DEBOUNCE_MS = 500;

/**
 * Serialises all storage writes: the photo store's null branch (start
 * over) and saveNow can otherwise interleave and leave a stale session
 * pointer behind.
 */
let saveLock: Promise<void> = Promise.resolve();
function withSaveLock(task: () => Promise<void>): Promise<void> {
	const run = saveLock.then(task, task);
	saveLock = run.catch(() => undefined);
	return run;
}

/** Summary shown in the restore offer on the start screen. */
export interface RestoreSummary {
	savedAt: number;
	savedOn: string;
	source: 'upload' | 'camera';
	hasChanges: boolean;
	targetState: RestoredState;
}

/** What initPersistence found. */
export interface InitResult {
	keepOnDevice: boolean;
	restore: RestoreSummary | null;
	/** 'unsupported' = stored data is from a newer app version (SPEC-212). */
	versionStatus: 'ok' | 'unsupported' | 'none';
}

export const restoreOffer = writable<RestoreSummary | null>(null);
export const persistenceReady = writable(false);
export const keepOnDevice = writable(true);
export const storageVersionStatus = writable<InitResult['versionStatus']>('none');

let started = false;
let restoring = false;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
/** True while deleteAllData resets in-memory prefs (no save may fire). */
let saveSuppressed = false;
const unsubs: Array<() => void> = [];
/** Last photo-bearing machine state, for the restore landing target. */
let lastPhotoState: RestoredState = 'review';

function scheduleSave(): void {
	if (saveSuppressed || isMemoryOnly() || !started || restoring) return;
	if (saveTimer) clearTimeout(saveTimer);
	saveTimer = setTimeout(() => {
		saveTimer = null;
		void saveNow().catch(() => {
			/* a failed save must never break the session; next save retries */
		});
	}, SAVE_DEBOUNCE_MS);
}

/** For tests: run the debounced save immediately. */
export async function flushSave(): Promise<void> {
	if (saveTimer) {
		clearTimeout(saveTimer);
		saveTimer = null;
	}
	await saveNow();
}

function snapshotSettings(): PersistedSettings {
	const dials = get(dialValues);
	const advanced = get(advancedSettings);
	return {
		whiteness: dials.w,
		size: dials.s,
		spacing: dials.g,
		advanced: clampAdvanced({ ...advanced, gumTint: { ...advanced.gumTint } }),
		// WP-13 owns shadeTarget; this package always writes null (schema.ts).
		shadeTarget: null,
		presetId: get(activePreset)
	};
}

function applySettings(settings: PersistedSettings): void {
	resetAdjust();
	dialValues.set({ w: settings.whiteness, s: settings.size, g: settings.spacing });
	advancedSettings.set({ ...settings.advanced, gumTint: { ...settings.advanced.gumTint } });
	activePreset.set(settings.presetId);
}

function settingsChanged(settings: PersistedSettings): boolean {
	return (
		settings.whiteness !== NEUTRAL_DIALS.w ||
		settings.size !== NEUTRAL_DIALS.s ||
		settings.spacing !== NEUTRAL_DIALS.g ||
		!isAdvancedNeutral(settings.advanced) ||
		settings.presetId !== null
	);
}

async function deletePhotoRecords(photoId: string): Promise<void> {
	await dbDelete(STORES.photos, photoId);
	await dbDelete(STORES.visions, photoId);
	await dbDelete(STORES.outlines, photoId);
	const existing = await dbGetAllByPhoto<PersistedVariant>(STORES.variants, photoId);
	await Promise.all(existing.map((v) => dbDelete(STORES.variants, v.id)));
}

/**
 * Write the full session snapshot. Photo/vision/outline/variants are keyed
 * by photo id; the single session record points at the active photo.
 */
export async function saveNow(): Promise<void> {
	if (isMemoryOnly() || !started) return;
	await withSaveLock(async () => {
		await openDb();
		const now = Date.now();
		const current = get(photoStore);
		const settings = snapshotSettings();
		const session: PersistedSession = {
			schema: PERSIST_SCHEMA,
			keepOnDevice: get(keepOnDevice),
			activePhotoId: current ? current.id : null,
			settings,
			theme: get(theme),
			textSize: get(textSize),
			seenDisclaimer: prefGet(VISUAL_AID_KEY) === '1',
			targetState: lastPhotoState,
			savedAt: now
		};
		if (current) {
			await dbPut(STORES.photos, photoToRecord(current, now));
			const vision = get(visionResult);
			if (vision) {
				const record: PersistedVision = {
					schema: PERSIST_SCHEMA,
					photoId: current.id,
					result: vision,
					savedAt: now
				};
				await dbPut(STORES.visions, record);
			} else {
				await dbDelete(STORES.visions, current.id);
			}
			const segment = get(segmentResult);
			if (segment) {
				const record: PersistedOutline = {
					schema: PERSIST_SCHEMA,
					photoId: current.id,
					result: segment,
					hard: get(outlineHard),
					divisions: get(outlineDivisions),
					savedAt: now
				};
				await dbPut(STORES.outlines, record);
			} else {
				await dbDelete(STORES.outlines, current.id);
			}
			const list = get(variantsStore);
			const existing = await dbGetAllByPhoto<PersistedVariant>(STORES.variants, current.id);
			await Promise.all(existing.map((v) => dbDelete(STORES.variants, v.id)));
			let order = 0;
			for (const variant of list) {
				await dbPut(STORES.variants, await variantToRecord(variant, current.id, order++, now));
			}
		}
		await dbPut(STORES.session, session, SESSION_KEY);
	});
}

/** Subscribe to the app stores; called once from initPersistence. */
function watchStores(): void {
	const watch = <T>(
		store: { subscribe: (fn: (value: T) => void) => () => void },
		fn: (value: T) => void
	): void => {
		let first = true;
		const unsub = store.subscribe((value) => {
			if (first) {
				first = false;
				return;
			}
			if (restoring) return;
			fn(value);
		});
		unsubs.push(unsub);
	};
	// The photo anchors restore: save it immediately, not debounced.
	watch(photoStore, (current) => {
		if (current) void saveNow().catch(() => undefined);
		else {
			// Starting over: drop the stored photo data, keep preferences.
			// Serialised with saveNow so the session pointer cannot go stale.
			void withSaveLock(async () => {
				const session = await dbGet<PersistedSession>(STORES.session, SESSION_KEY);
				if (session?.activePhotoId) await deletePhotoRecords(session.activePhotoId);
				const next: PersistedSession = {
					schema: PERSIST_SCHEMA,
					keepOnDevice: get(keepOnDevice),
					activePhotoId: null,
					settings: snapshotSettings(),
					theme: get(theme),
					textSize: get(textSize),
					seenDisclaimer: prefGet(VISUAL_AID_KEY) === '1',
					targetState: 'review',
					savedAt: Date.now()
				};
				await dbPut(STORES.session, next, SESSION_KEY);
			}).catch(() => undefined);
		}
	});
	watch(visionResult, () => scheduleSave());
	watch(segmentResult, () => scheduleSave());
	watch(outlineHard, () => scheduleSave());
	watch(outlineDivisions, () => scheduleSave());
	watch(dialValues, () => scheduleSave());
	watch(advancedSettings, () => scheduleSave());
	watch(activePreset, () => scheduleSave());
	watch(variantsStore, () => scheduleSave());
	watch(theme, () => scheduleSave());
	watch(textSize, () => scheduleSave());
	watch(appState, (state) => {
		if (state === 'review' || state === 'fix') lastPhotoState = 'review';
		else if (state === 'adjust' || state === 'export') lastPhotoState = 'adjust';
	});
}

/**
 * Boot the persistence layer. Reads the stored session, honours
 * SPEC-094's memory-only mode, cleans orphaned photo records, and
 * publishes the restore offer when a complete session is stored.
 * Safe to call once; later calls are no-ops.
 */
export async function initPersistence(): Promise<InitResult> {
	if (started) {
		return {
			keepOnDevice: get(keepOnDevice),
			restore: get(restoreOffer),
			versionStatus: get(storageVersionStatus)
		};
	}
	await openDb();
	const opened = openSessionRecord(await dbGet<unknown>(STORES.session, SESSION_KEY));
	if (opened.status === 'unsupported') {
		// SPEC-212: never read data from a newer app version; offer start fresh.
		storageVersionStatus.set('unsupported');
		persistenceReady.set(true);
		started = true;
		watchStores();
		return { keepOnDevice: true, restore: null, versionStatus: 'unsupported' };
	}
	const session = opened.status === 'ok' ? opened.session : null;
	const keep = session?.keepOnDevice ?? true;
	setMemoryOnly(!keep);
	keepOnDevice.set(keep);
	if (!keep) {
		// SPEC-094: a returning memory-only session starts with defaults;
		// nothing may be read back from storage.
		theme.set('dark');
		textSize.set('normal');
	}
	let restore: RestoreSummary | null = null;
	if (keep && session?.activePhotoId) {
		const photoRec = await dbGet<PersistedPhoto>(STORES.photos, session.activePhotoId);
		const visionRec = photoRec
			? await dbGet<PersistedVision>(STORES.visions, photoRec.id)
			: undefined;
		const outlineRec = photoRec
			? await dbGet<PersistedOutline>(STORES.outlines, photoRec.id)
			: undefined;
		if (photoRec && visionRec && outlineRec) {
			restore = {
				savedAt: session.savedAt,
				savedOn: savedOnLabel(session.savedAt),
				source: photoRec.source,
				hasChanges:
					settingsChanged(session.settings) ||
					(await dbGetAllByPhoto<PersistedVariant>(STORES.variants, photoRec.id)).length > 0,
				targetState: session.targetState
			};
			restoreOffer.set(restore);
		} else {
			// Incomplete session (e.g. closed mid-analysis): nothing
			// restorable, so drop the orphans rather than offering a
			// restore that cannot land anywhere meaningful.
			if (photoRec) await deletePhotoRecords(photoRec.id);
			await dbDelete(STORES.session, SESSION_KEY);
		}
	}
	storageVersionStatus.set(opened.status === 'ok' ? 'ok' : 'none');
	persistenceReady.set(true);
	started = true;
	watchStores();
	return { keepOnDevice: keep, restore, versionStatus: get(storageVersionStatus) };
}

/**
 * Restore the offered session: re-decode the photo from the stored file,
 * repopulate vision/outline/settings/variants, and land the machine in
 * the persisted photo-bearing state. The machine's exits are untouched;
 * restoreTo is the dedicated session-restore path (SPEC-091).
 */
export async function restoreSession(): Promise<void> {
	const session = await dbGet<PersistedSession>(STORES.session, SESSION_KEY);
	if (!session?.activePhotoId) return;
	const photoRec = await dbGet<PersistedPhoto>(STORES.photos, session.activePhotoId);
	if (!photoRec) {
		restoreOffer.set(null);
		return;
	}
	restoring = true;
	try {
		let decoded;
		try {
			decoded = await ingestPhoto(photoRec.original, {
				source: photoRec.source,
				viewportLongEdge: Math.max(window.innerWidth, window.innerHeight),
				devicePixelRatio: window.devicePixelRatio || 1
			});
		} catch {
			// Stored file no longer decodes: drop the unusable session.
			await deletePhotoRecords(photoRec.id);
			await dbDelete(STORES.session, SESSION_KEY);
			restoreOffer.set(null);
			return;
		}
		photoStore.set(recordToPhoto(photoRec, decoded));
		const visionRec = await dbGet<PersistedVision>(STORES.visions, photoRec.id);
		visionResult.set(visionRec ? visionRec.result : null);
		const outlineRec = await dbGet<PersistedOutline>(STORES.outlines, photoRec.id);
		segmentResult.set(outlineRec ? outlineRec.result : null);
		outlineHard.set(outlineRec?.hard ?? null);
		outlineDivisions.set(outlineRec?.divisions ?? null);
		applySettings(session.settings);
		const variantRecords = (
			await dbGetAllByPhoto<PersistedVariant>(STORES.variants, photoRec.id)
		).sort((a, b) => a.order - b.order);
		variantsStore.set(await Promise.all(variantRecords.map(recordToVariant)));
		// Keep the analysing screen from re-running for this photo.
		analysedPhotoId.set(photoRec.id);
		if (session.seenDisclaimer) prefSet(VISUAL_AID_KEY, '1');
		if (session.theme) theme.set(session.theme);
		if (session.textSize) textSize.set(session.textSize);
		restoreOffer.set(null);
		appState.restoreTo(session.targetState === 'adjust' ? 'adjust' : 'review');
	} finally {
		restoring = false;
	}
}

/**
 * Dismiss the restore offer ("Start fresh"): forget the stored session and
 * its photo data, but leave preferences (theme, text size) alone.
 */
export async function discardRestoreOffer(): Promise<void> {
	const session = await dbGet<PersistedSession>(STORES.session, SESSION_KEY);
	if (session?.activePhotoId) await deletePhotoRecords(session.activePhotoId);
	await dbDelete(STORES.session, SESSION_KEY);
	restoreOffer.set(null);
}

/**
 * SPEC-091: one action deletes everything stored on this device — the
 * whole IndexedDB database plus every smiledraft.* localStorage key.
 * In-memory state (theme, text size) resets to defaults.
 */
export async function deleteAllData(): Promise<void> {
	saveSuppressed = true;
	try {
		// Serialised with saveNow: a save in flight cannot resurrect
		// records after the wipe.
		await withSaveLock(async () => {
			try {
				await deleteDatabase();
			} catch {
				// Another tab holds the database: clear store by store instead.
				await openDb();
				await Promise.all(
					[STORES.session, STORES.photos, STORES.visions, STORES.outlines, STORES.variants].map(
						(store) => dbClear(store)
					)
				);
			}
		});
		for (const key of prefKeys()) prefRemove(key);
		theme.set('dark');
		textSize.set('normal');
	} finally {
		saveSuppressed = false;
	}
	if (saveTimer) {
		clearTimeout(saveTimer);
		saveTimer = null;
	}
	restoreOffer.set(null);
}

/**
 * SPEC-094: flip "don't keep my photo on this device". Turning it on
 * wipes everything stored so far (otherwise the promise "nothing is
 * stored" would be false) and switches all storage to memory-only.
 * Turning it back off resumes persisting the live session.
 */
export async function setKeepOnDevice(value: boolean): Promise<void> {
	if (value === get(keepOnDevice)) return;
	if (!value) {
		await deleteAllData();
		setMemoryOnly(true);
		keepOnDevice.set(false);
	} else {
		setMemoryOnly(false);
		keepOnDevice.set(true);
		await saveNow();
	}
}

/** Test escape hatch: reset module state between unit tests. */
export function __resetSessionForTests(): void {
	started = false;
	restoring = false;
	saveSuppressed = false;
	for (const unsub of unsubs.splice(0)) unsub();
	if (saveTimer) {
		clearTimeout(saveTimer);
		saveTimer = null;
	}
	lastPhotoState = 'review';
	restoreOffer.set(null);
	persistenceReady.set(false);
	keepOnDevice.set(true);
	storageVersionStatus.set('none');
	setMemoryOnly(false);
}
