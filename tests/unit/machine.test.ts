/**
 * SPEC-210: no user action leaves the application in a state without a
 * visible next step. The state machine skeleton must therefore give every
 * state at least one exit, and every state must be reachable from `start`.
 */
import { expect, test } from 'vitest';
import { APP_STATES, STATE_EXITS, reachableFrom } from '../../src/lib/state/machine';

test('SPEC-210 every app state declares at least one exit', () => {
	for (const state of APP_STATES) {
		expect(STATE_EXITS[state].length, `state "${state}" has no exits`).toBeGreaterThan(0);
	}
});

test('SPEC-210 every exit targets a known state and carries a visible label', () => {
	for (const state of APP_STATES) {
		for (const [target, label] of STATE_EXITS[state]) {
			expect(APP_STATES, `${state} -> ${target}`).toContain(target);
			expect(label.trim().length, `${state} -> ${target} label`).toBeGreaterThan(0);
		}
	}
});

test('SPEC-210 every state is reachable from the start state', () => {
	const reachable = reachableFrom('start');
	for (const state of APP_STATES) {
		expect(reachable, `state "${state}" is unreachable`).toContain(state);
	}
});

test('SPEC-210 the error state can always return to start', () => {
	const targets = STATE_EXITS.error.map(([t]) => t);
	expect(targets).toContain('start');
});
