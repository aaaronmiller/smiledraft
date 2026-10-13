/**
 * SPEC-212: stored session data is versioned; an application update never
 * corrupts or silently discards it.
 */
import 'fake-indexeddb/auto';
import { describe, expect, test } from 'vitest';
import {
	needsMigration,
	openSessionRecord,
	PERSIST_SCHEMA,
	type PersistedSession
} from '$lib/persist/schema';

function makeSession(overrides: Partial<PersistedSession> = {}): PersistedSession {
	return {
		schema: PERSIST_SCHEMA,
		keepOnDevice: true,
		activePhotoId: 'photo-1',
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
		savedAt: 1234567890,
		...overrides
	};
}

describe('SPEC-212 stored sessions are versioned', () => {
	test('current-schema records open cleanly with every field intact', () => {
		const session = makeSession();
		const opened = openSessionRecord(structuredClone(session));
		expect(opened.status).toBe('ok');
		if (opened.status === 'ok')
			expect(opened.session).toEqual({ ...session, schema: PERSIST_SCHEMA });
	});

	test('a record from a newer app version is reported unsupported, never read', () => {
		const opened = openSessionRecord(makeSession({ schema: PERSIST_SCHEMA + 1 }));
		expect(opened.status).toBe('unsupported');
		if (opened.status === 'unsupported') expect(opened.foundSchema).toBe(PERSIST_SCHEMA + 1);
	});

	test('missing or malformed records report none (first visit)', () => {
		expect(openSessionRecord(null).status).toBe('none');
		expect(openSessionRecord(undefined).status).toBe('none');
		expect(openSessionRecord({}).status).toBe('none');
		expect(openSessionRecord({ schema: 'x' }).status).toBe('none');
	});

	test('needsMigration flags older schemas for the upgrade path', () => {
		expect(needsMigration(makeSession({ schema: 0 }))).toBe(true);
		expect(needsMigration(makeSession())).toBe(false);
		expect(needsMigration(null)).toBe(false);
	});
});
