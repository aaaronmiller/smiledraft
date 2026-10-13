/**
 * SPEC-210: every state has a visible next step; the appState store only
 * allows transitions the machine declares, so ingest cannot strand the app.
 * WP-04 owns the capture -> loading -> analysing | error path.
 */
import { describe, expect, test } from 'vitest';
import { get } from 'svelte/store';
import { appState } from '../appState.js';

describe('SPEC-210 ingest transitions', () => {
	test('SPEC-210 capture -> loading -> analysing is the happy path', () => {
		appState.reset('start');
		appState.go('capture');
		expect(get(appState)).toBe('capture');
		appState.go('loading');
		expect(get(appState)).toBe('loading');
		appState.go('analysing');
		expect(get(appState)).toBe('analysing');
	});

	test('SPEC-210 loading -> error is the failure path', () => {
		appState.reset('capture');
		appState.go('loading');
		appState.go('error');
		expect(get(appState)).toBe('error');
	});

	test('SPEC-210 error offers capture and start as exits', () => {
		appState.reset('error');
		appState.go('capture');
		expect(get(appState)).toBe('capture');
		appState.reset('error');
		appState.go('start');
		expect(get(appState)).toBe('start');
	});

	test('SPEC-210 undeclared transitions throw instead of stranding the app', () => {
		appState.reset('start');
		expect(() => appState.go('analysing')).toThrowError(/Invalid app transition/);
		appState.reset('loading');
		expect(() => appState.go('capture')).toThrowError(/Invalid app transition/);
		expect(() => appState.go('start')).toThrowError(/Invalid app transition/);
	});
});
