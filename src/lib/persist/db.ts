/**
 * Minimal promise wrapper over raw IndexedDB (WP-14, SPEC-091/212).
 *
 * No new dependency: the app needs five small object stores and plain
 * put/get/delete, which the platform API covers. `idb` would be nicer
 * ergonomics, but a ~90-line wrapper avoids the dependency entirely.
 *
 * Schema (design.md 3.2 access patterns):
 * - `session`: single key `'current'` -> PersistedSession
 * - `photos`: keyPath `id` -> PersistedPhoto
 * - `visions`: keyPath `photoId` -> PersistedVision
 * - `outlines`: keyPath `photoId` -> PersistedOutline
 * - `variants`: keyPath `id` -> PersistedVariant, index `by-photo` on photoId
 *
 * Every record carries `schema` (see schema.ts); store creation and any
 * future migration step run in the `upgrade` handler.
 */

import { DB_NAME, STORES, type StoreName } from './schema.js';

const DB_VERSION = 1;

function idb(): IDBFactory {
	const factory = globalThis.indexedDB;
	if (!factory) throw new Error('IndexedDB is not available in this environment');
	return factory;
}

let dbPromise: Promise<IDBDatabase> | null = null;

/** Open (and cache) the database, creating stores on first run. */
export function openDb(): Promise<IDBDatabase> {
	if (!dbPromise) {
		dbPromise = new Promise((resolve, reject) => {
			const request = idb().open(DB_NAME, DB_VERSION);
			request.onupgradeneeded = () => {
				const db = request.result;
				if (!db.objectStoreNames.contains(STORES.session)) {
					db.createObjectStore(STORES.session);
				}
				if (!db.objectStoreNames.contains(STORES.photos)) {
					db.createObjectStore(STORES.photos, { keyPath: 'id' });
				}
				if (!db.objectStoreNames.contains(STORES.visions)) {
					db.createObjectStore(STORES.visions, { keyPath: 'photoId' });
				}
				if (!db.objectStoreNames.contains(STORES.outlines)) {
					db.createObjectStore(STORES.outlines, { keyPath: 'photoId' });
				}
				if (!db.objectStoreNames.contains(STORES.variants)) {
					const variants = db.createObjectStore(STORES.variants, { keyPath: 'id' });
					variants.createIndex('by-photo', 'photoId', { unique: false });
				}
				// Future schema bumps add one migration block per version here.
			};
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'));
			request.onblocked = () => reject(new Error('IndexedDB open blocked by another tab'));
		});
	}
	return dbPromise;
}

/** For tests: drop the cached handle so a fresh open can be forced. */
export function __resetDbForTests(): void {
	if (dbPromise) {
		void dbPromise.then((db) => db.close()).catch(() => undefined);
		dbPromise = null;
	}
}

function tx<T>(
	store: StoreName,
	mode: IDBTransactionMode,
	run: (s: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
	return openDb().then(
		(db) =>
			new Promise<T>((resolve, reject) => {
				const transaction = db.transaction(store, mode);
				const request = run(transaction.objectStore(store));
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => reject(request.error ?? new Error(`IndexedDB ${mode} failed`));
				transaction.onabort = () =>
					reject(transaction.error ?? new Error('IndexedDB transaction aborted'));
			})
	);
}

export function dbPut(store: StoreName, value: unknown, key?: IDBValidKey): Promise<void> {
	return tx(store, 'readwrite', (s) => (key === undefined ? s.put(value) : s.put(value, key))).then(
		() => undefined
	);
}

export function dbGet<T>(store: StoreName, key: IDBValidKey): Promise<T | undefined> {
	return tx(store, 'readonly', (s) => s.get(key));
}

export function dbGetAll<T>(store: StoreName): Promise<T[]> {
	return tx<T[]>(store, 'readonly', (s) => s.getAll() as IDBRequest<T[]>);
}

/** All records in `store` whose `by-photo` index equals photoId. */
export function dbGetAllByPhoto<T>(
	store: Extract<StoreName, 'variants'>,
	photoId: string
): Promise<T[]> {
	return openDb().then(
		(db) =>
			new Promise<T[]>((resolve, reject) => {
				const transaction = db.transaction(store, 'readonly');
				const request: IDBRequest<T[]> = transaction
					.objectStore(store)
					.index('by-photo')
					.getAll(photoId) as IDBRequest<T[]>;
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => reject(request.error ?? new Error('IndexedDB index read failed'));
			})
	);
}

export function dbDelete(store: StoreName, key: IDBValidKey): Promise<void> {
	return tx(store, 'readwrite', (s) => s.delete(key)).then(() => undefined);
}

export function dbClear(store: StoreName): Promise<void> {
	return tx(store, 'readwrite', (s) => s.clear()).then(() => undefined);
}

export function dbCount(store: StoreName): Promise<number> {
	return tx(store, 'readonly', (s) => s.count());
}

/** Remove the whole database (used by "delete all my stored data"). */
export function deleteDatabase(): Promise<void> {
	__resetDbForTests();
	return new Promise((resolve, reject) => {
		const request = idb().deleteDatabase(DB_NAME);
		request.onsuccess = () => resolve();
		request.onerror = () => reject(request.error ?? new Error('IndexedDB delete failed'));
		request.onblocked = () => reject(new Error('IndexedDB delete blocked by another tab'));
	});
}
