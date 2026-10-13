/**
 * SPEC-091 (remember photo/outline/settings, one-action delete),
 * SPEC-094 ("don't keep my photo" stores nothing),
 * SPEC-212 (versioned, newer-than-known is never read).
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { get } from 'svelte/store';
import type { IngestedPhoto } from '$lib/ingest/types';
import type { SegmentResult } from '$lib/segment/types';
import type { VisionResult } from '$lib/vision/types';
import { __resetDbForTests, dbCount, dbGet, dbPut, deleteDatabase } from '$lib/persist/db';
import { isMemoryOnly, prefGet, prefSet } from '$lib/persist/prefs';
import { PERSIST_SCHEMA, STORES, type PersistedSession } from '$lib/persist/schema';
import {
	__resetSessionForTests,
	deleteAllData,
	flushSave,
	initPersistence,
	keepOnDevice,
	restoreOffer,
	setKeepOnDevice
} from '$lib/persist/session';
import { photo as photoStore } from '$lib/stores/photo';
import { visionResult } from '$lib/stores/vision';
import { segmentResult } from '$lib/stores/segment';
import { dialValues } from '$lib/stores/adjust';

/** Map-backed localStorage stand-in (node has none). */
function mockLocalStorage(): void {
	const map = new Map<string, string>();
	Object.defineProperty(globalThis, 'localStorage', {
		value: {
			getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
			setItem: (k: string, v: string) => void map.set(k, String(v)),
			removeItem: (k: string) => void map.delete(k),
			key: (i: number) => [...map.keys()][i] ?? null,
			get length() {
				return map.size;
			},
			clear: () => map.clear()
		},
		configurable: true,
		writable: true
	});
}
mockLocalStorage();

const bitmap = {} as ImageBitmap;

function fakePhoto(id = 'p1'): IngestedPhoto {
	return {
		id,
		schema: 1,
		createdAt: 1700000000000,
		source: 'upload',
		format: 'jpeg',
		width: 3000,
		height: 2000,
		original: new Blob(['fake-bytes'], { type: 'image/jpeg' }),
		upright: bitmap,
		analysis: bitmap,
		preview: bitmap,
		mirrored: true,
		colorSpace: 'srgb',
		workingScale: 0.16,
		exifOrientation: 1
	};
}

const fakeVision = { gates: [], outlineConfidence: 0.8 } as unknown as VisionResult;
const fakeSegment = {
	alpha: new Uint8Array([0, 200]),
	width: 2,
	height: 1,
	confidence: 0.8,
	source: 'refined'
} as unknown as SegmentResult;

function fakeSession(overrides: Partial<PersistedSession> = {}): PersistedSession {
	return {
		schema: PERSIST_SCHEMA,
		keepOnDevice: true,
		activePhotoId: 'p1',
		settings: {
			whiteness: 0.5,
			size: 0,
			spacing: 0,
			advanced: {
				hueDeg: 0,
				saturation: 0,
				brightness: 0,
				contrast: 0,
				translucency: 0,
				warmth: 0,
				gloss: 0,
				length: null,
				width: null,
				gumTint: { hueDeg: 0, saturation: 0, lightness: 0 }
			},
			shadeTarget: null,
			presetId: null
		},
		theme: 'dark',
		textSize: 'normal',
		seenDisclaimer: false,
		targetState: 'review',
		savedAt: 1700000000000,
		...overrides
	};
}

beforeEach(async () => {
	__resetDbForTests();
	__resetSessionForTests();
	await deleteDatabase();
	photoStore.set(null);
	visionResult.set(null);
	segmentResult.set(null);
	dialValues.set({ w: 0, s: 0, g: 0 });
	localStorage.clear();
});

afterEach(async () => {
	__resetDbForTests();
	__resetSessionForTests();
	await deleteDatabase();
});

describe('SPEC-091 session snapshot', () => {
	test('saveNow persists the photo, vision, outline and dial settings', async () => {
		await initPersistence();
		photoStore.set(fakePhoto());
		visionResult.set(fakeVision);
		segmentResult.set(fakeSegment);
		dialValues.set({ w: 0.5, s: -0.2, g: 0.1 });
		await flushSave();

		const photo = await dbGet<{ id: string; mirrored: boolean | null }>(STORES.photos, 'p1');
		expect(photo?.id).toBe('p1');
		expect(photo?.mirrored).toBe(true);
		const vision = await dbGet<{ result: VisionResult }>(STORES.visions, 'p1');
		expect(vision?.result).toEqual(fakeVision);
		const outline = await dbGet<{ result: SegmentResult }>(STORES.outlines, 'p1');
		expect(Array.from(outline!.result.alpha)).toEqual([0, 200]);
		const session = await dbGet<PersistedSession>(STORES.session, 'current');
		expect(session?.activePhotoId).toBe('p1');
		expect(session?.settings.whiteness).toBe(0.5);
		expect(session?.settings.size).toBe(-0.2);
		expect(session?.settings.spacing).toBe(0.1);
	});

	test('a complete stored session produces a restore offer on init', async () => {
		await dbPut(STORES.photos, {
			schema: PERSIST_SCHEMA,
			id: 'p1',
			source: 'upload',
			original: new Blob(['x'])
		});
		await dbPut(STORES.visions, { schema: PERSIST_SCHEMA, photoId: 'p1', result: fakeVision });
		await dbPut(STORES.outlines, {
			schema: PERSIST_SCHEMA,
			photoId: 'p1',
			result: fakeSegment,
			hard: null,
			divisions: null
		});
		await dbPut(STORES.session, fakeSession(), 'current');
		const result = await initPersistence();
		expect(result.restore).not.toBeNull();
		expect(result.restore?.source).toBe('upload');
		expect(get(restoreOffer)).not.toBeNull();
	});

	test('an incomplete session (photo without analysis) is cleaned, not offered', async () => {
		await dbPut(STORES.photos, { schema: PERSIST_SCHEMA, id: 'p1', original: new Blob(['x']) });
		await dbPut(STORES.session, fakeSession(), 'current');
		const result = await initPersistence();
		expect(result.restore).toBeNull();
		expect(get(restoreOffer)).toBeNull();
		expect(await dbCount(STORES.photos)).toBe(0);
	});

	test('SPEC-091 one action deletes every stored record and every pref', async () => {
		await initPersistence();
		photoStore.set(fakePhoto());
		visionResult.set(fakeVision);
		await flushSave();
		prefSet('smiledraft.theme', 'light');
		expect(await dbCount(STORES.photos)).toBe(1);

		await deleteAllData();

		expect(await dbCount(STORES.photos)).toBe(0);
		expect(await dbCount(STORES.visions)).toBe(0);
		expect(await dbGet(STORES.session, 'current')).toBeUndefined();
		expect(localStorage.getItem('smiledraft.theme')).toBeNull();
		expect(get(restoreOffer)).toBeNull();
	});
});

describe('SPEC-094 do not keep my photo on this device', () => {
	test('memory-only mode writes nothing to IndexedDB', async () => {
		await initPersistence();
		await setKeepOnDevice(false);
		expect(isMemoryOnly()).toBe(true);
		expect(get(keepOnDevice)).toBe(false);

		photoStore.set(fakePhoto());
		visionResult.set(fakeVision);
		segmentResult.set(fakeSegment);
		await flushSave();

		expect(await dbCount(STORES.photos)).toBe(0);
		expect(await dbCount(STORES.visions)).toBe(0);
		expect(await dbCount(STORES.outlines)).toBe(0);
		expect(await dbGet(STORES.session, 'current')).toBeUndefined();
	});

	test('memory-only mode gates localStorage reads and writes', async () => {
		await initPersistence();
		prefSet('smiledraft.theme', 'light');
		expect(prefGet('smiledraft.theme')).toBe('light');

		await setKeepOnDevice(false);
		prefSet('smiledraft.theme', 'light');
		expect(prefGet('smiledraft.theme')).toBeNull();
		expect(localStorage.getItem('smiledraft.theme')).toBeNull();
	});

	test('turning the option on wipes previously stored data', async () => {
		await initPersistence();
		photoStore.set(fakePhoto());
		await flushSave();
		expect(await dbCount(STORES.photos)).toBe(1);

		await setKeepOnDevice(false);
		expect(await dbCount(STORES.photos)).toBe(0);
		expect(localStorage.length).toBe(0);
	});

	test('turning the option back off resumes persisting', async () => {
		await initPersistence();
		await setKeepOnDevice(false);
		photoStore.set(fakePhoto());
		await flushSave();
		expect(await dbCount(STORES.photos)).toBe(0);

		await setKeepOnDevice(true);
		expect(await dbCount(STORES.photos)).toBe(1);
	});
});

describe('SPEC-212 versioned stored sessions', () => {
	test('data from a newer app version is reported unsupported and never read', async () => {
		await dbPut(
			STORES.session,
			{ schema: PERSIST_SCHEMA + 5, keepOnDevice: true, activePhotoId: 'p1' },
			'current'
		);
		await dbPut(STORES.photos, { schema: 1, id: 'p1', original: new Blob(['x']) });
		const result = await initPersistence();
		expect(result.versionStatus).toBe('unsupported');
		expect(result.restore).toBeNull();
		expect(get(restoreOffer)).toBeNull();
		// The unreadable records are left alone for the newer app.
		expect(await dbCount(STORES.photos)).toBe(1);
	});
});
