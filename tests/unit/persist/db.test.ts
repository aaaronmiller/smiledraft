/**
 * SPEC-091: the system remembers the last photo, outline and settings on
 * the device. These tests cover the IndexedDB layer (stores, keys,
 * Blob/typed-array round-trips) that the session module builds on.
 */
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, test } from 'vitest';
import {
	__resetDbForTests,
	dbClear,
	dbCount,
	dbDelete,
	dbGet,
	dbGetAll,
	dbGetAllByPhoto,
	dbPut,
	deleteDatabase,
	openDb
} from '$lib/persist/db';
import { STORES } from '$lib/persist/schema';

afterEach(async () => {
	__resetDbForTests();
	await deleteDatabase();
});

describe('SPEC-091 IndexedDB persistence layer', () => {
	test('stores are created on open and put/get round-trips a record', async () => {
		await openDb();
		await dbPut(STORES.session, { schema: 1, keepOnDevice: true }, 'current');
		const back = await dbGet<{ schema: number }>(STORES.session, 'current');
		expect(back).toEqual({ schema: 1, keepOnDevice: true });
	});

	test('photo records key on id and Blobs survive the round-trip', async () => {
		const bytes = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
		const original = new Blob([bytes], { type: 'image/png' });
		await dbPut(STORES.photos, { schema: 1, id: 'p1', original });
		const back = await dbGet<{ original: Blob }>(STORES.photos, 'p1');
		expect(back?.original).toBeInstanceOf(Blob);
		expect(new Uint8Array(await back!.original.arrayBuffer())).toEqual(bytes);
	});

	test('outline records keep typed arrays intact', async () => {
		const alpha = new Uint8Array([0, 128, 255, 64]);
		await dbPut(STORES.outlines, { schema: 1, photoId: 'p1', alpha });
		const back = await dbGet<{ alpha: Uint8Array }>(STORES.outlines, 'p1');
		expect(back?.alpha).toBeInstanceOf(Uint8Array);
		expect(Array.from(back!.alpha)).toEqual([0, 128, 255, 64]);
	});

	test('variants are indexed by photo id', async () => {
		await dbPut(STORES.variants, { schema: 1, id: 'v1', photoId: 'p1', name: 'a' });
		await dbPut(STORES.variants, { schema: 1, id: 'v2', photoId: 'p1', name: 'b' });
		await dbPut(STORES.variants, { schema: 1, id: 'v3', photoId: 'p2', name: 'c' });
		const mine = await dbGetAllByPhoto<{ id: string }>(STORES.variants, 'p1');
		expect(mine.map((v) => v.id).sort()).toEqual(['v1', 'v2']);
	});

	test('delete and clear remove exactly what they should', async () => {
		await dbPut(STORES.photos, { schema: 1, id: 'p1' });
		await dbPut(STORES.photos, { schema: 1, id: 'p2' });
		await dbDelete(STORES.photos, 'p1');
		expect(await dbGet(STORES.photos, 'p1')).toBeUndefined();
		expect(await dbCount(STORES.photos)).toBe(1);
		await dbClear(STORES.photos);
		expect(await dbGetAll(STORES.photos)).toEqual([]);
	});

	test('deleteDatabase wipes every store', async () => {
		await dbPut(STORES.photos, { schema: 1, id: 'p1' });
		await dbPut(STORES.session, { schema: 1 }, 'current');
		await deleteDatabase();
		expect(await dbCount(STORES.photos)).toBe(0);
		expect(await dbGet(STORES.session, 'current')).toBeUndefined();
	});
});
