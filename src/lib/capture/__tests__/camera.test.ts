/**
 * WP-11 camera acquisition tests. Every test names its SPEC clause.
 * SPEC-003: the front-facing camera is requested by default.
 * SPEC-008: denied permission and missing cameras map to stable failures
 * so the UI can show the recovery screens.
 */
import { afterEach, describe, expect, test, vi } from 'vitest';
import {
	CameraError,
	mapGetUserMediaError,
	queryCameraPermission,
	requestCamera
} from '$lib/capture/camera';

function domError(name: string): DOMException {
	// DOMException is available in the test runtime; fall back to a
	// shaped error when it is not constructible.
	try {
		return new DOMException('test', name);
	} catch {
		const error = new Error('test') as Error & { name: string };
		error.name = name;
		return error as unknown as DOMException;
	}
}

function trackStub(facingMode?: string): MediaStreamTrack {
	return {
		getSettings: () => ({ facingMode, deviceId: 'dev-1' }),
		stop: vi.fn()
	} as unknown as MediaStreamTrack;
}

function streamStub(facingMode?: string): MediaStream {
	const track = trackStub(facingMode);
	return {
		getVideoTracks: () => [track],
		getTracks: () => [track]
	} as unknown as MediaStream;
}

const realNavigator = globalThis.navigator;

afterEach(() => {
	Object.defineProperty(globalThis, 'navigator', { value: realNavigator, configurable: true });
	vi.restoreAllMocks();
});

function setNavigator(mediaDevices: unknown, permissions?: unknown): void {
	Object.defineProperty(globalThis, 'navigator', {
		value: { mediaDevices, permissions },
		configurable: true
	});
}

describe('SPEC-008 camera failure mapping', () => {
	test('SPEC-008 NotAllowedError maps to permission-denied', () => {
		expect(mapGetUserMediaError(domError('NotAllowedError'))).toBe('permission-denied');
	});

	test('SPEC-008 SecurityError maps to permission-denied', () => {
		expect(mapGetUserMediaError(domError('SecurityError'))).toBe('permission-denied');
	});

	test('SPEC-008 NotFoundError maps to no-camera', () => {
		expect(mapGetUserMediaError(domError('NotFoundError'))).toBe('no-camera');
	});

	test('SPEC-008 OverconstrainedError maps to no-camera', () => {
		expect(mapGetUserMediaError(domError('OverconstrainedError'))).toBe('no-camera');
	});

	test('SPEC-008 NotReadableError maps to busy', () => {
		expect(mapGetUserMediaError(domError('NotReadableError'))).toBe('busy');
	});

	test('SPEC-008 an unknown error maps to unknown', () => {
		expect(mapGetUserMediaError(new Error('boom'))).toBe('unknown');
	});
});

describe('SPEC-003 front camera by default', () => {
	test('SPEC-003 requestCamera asks for the front-facing camera', async () => {
		const getUserMedia = vi.fn().mockResolvedValue(streamStub('user'));
		setNavigator({ getUserMedia, enumerateDevices: vi.fn().mockResolvedValue([]) });
		const handle = await requestCamera();
		expect(getUserMedia).toHaveBeenCalledWith({
			video: { facingMode: { ideal: 'user' } },
			audio: false
		});
		expect(handle.frontCamera).toBe(true);
		handle.stop();
	});

	test('SPEC-003 a denied permission throws a permission-denied CameraError', async () => {
		const getUserMedia = vi.fn().mockRejectedValue(domError('NotAllowedError'));
		setNavigator({ getUserMedia });
		await expect(requestCamera()).rejects.toMatchObject({
			name: 'CameraError',
			failure: 'permission-denied'
		} satisfies Partial<CameraError>);
	});

	test('SPEC-008 a missing camera throws a no-camera CameraError', async () => {
		const getUserMedia = vi.fn().mockRejectedValue(domError('NotFoundError'));
		setNavigator({ getUserMedia });
		await expect(requestCamera()).rejects.toMatchObject({ failure: 'no-camera' });
	});

	test('SPEC-008 missing getUserMedia throws not-supported', async () => {
		setNavigator(undefined);
		await expect(requestCamera()).rejects.toMatchObject({ failure: 'not-supported' });
	});

	test('SPEC-008 the stop handle stops every track', async () => {
		const stop = vi.fn();
		const track = {
			getSettings: () => ({ facingMode: 'user', deviceId: 'dev-1' }),
			stop
		} as unknown as MediaStreamTrack;
		const stream = {
			getVideoTracks: () => [track],
			getTracks: () => [track]
		} as unknown as MediaStream;
		const getUserMedia = vi.fn().mockResolvedValue(stream);
		setNavigator({ getUserMedia, enumerateDevices: vi.fn().mockResolvedValue([]) });
		const handle = await requestCamera();
		handle.stop();
		expect(stop).toHaveBeenCalled();
	});
});

describe('SPEC-008 permission query', () => {
	test('SPEC-008 a granted permission state is reported', async () => {
		setNavigator(undefined, { query: vi.fn().mockResolvedValue({ state: 'granted' }) });
		await expect(queryCameraPermission()).resolves.toBe('granted');
	});

	test('SPEC-008 a denied permission state is reported', async () => {
		setNavigator(undefined, { query: vi.fn().mockResolvedValue({ state: 'denied' }) });
		await expect(queryCameraPermission()).resolves.toBe('denied');
	});

	test('SPEC-008 a missing Permissions API falls back to prompt', async () => {
		setNavigator(undefined, undefined);
		await expect(queryCameraPermission()).resolves.toBe('prompt');
	});
});
