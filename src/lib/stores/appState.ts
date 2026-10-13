/**
 * App state store (WP-04 wiring for the WP-01 state machine).
 *
 * The machine skeleton in `src/lib/state/machine.ts` declares the states and
 * their exits (SPEC-210). This store owns the current state and only allows
 * transitions the machine declares, so ingest (capture -> loading) and its
 * outcomes (loading -> analysing | error) cannot put the app somewhere the
 * machine did not plan for.
 */

import { writable } from 'svelte/store';
import { APP_STATES, STATE_EXITS, type AppState } from '$lib/state/machine';

export type { AppState };

function canTransition(from: AppState, to: AppState): boolean {
	return STATE_EXITS[from].some(([target]) => target === to);
}

function createAppState() {
	const { subscribe, set, update } = writable<AppState>('start');

	return {
		subscribe,
		/**
		 * SPEC-210: move to a declared exit of the current state; throws on
		 * any undeclared transition so bad wiring fails loudly in tests.
		 */
		go(to: AppState): void {
			update((from) => {
				if (!canTransition(from, to)) {
					throw new Error(`Invalid app transition: ${from} -> ${to}`);
				}
				return to;
			});
		},
		/**
		 * Session restore (WP-14, SPEC-091): land directly in a photo-bearing
		 * state after the persistence layer rebuilt the stores. This is app
		 * initialisation, not a user action, so the machine's declared exits
		 * are untouched — only the persistence module may call this.
		 */
		restoreTo(state: 'review' | 'adjust'): void {
			set(state);
		},
		/** Test and storybook escape hatch; not used by app code. */
		reset(state: AppState = 'start'): void {
			if (!APP_STATES.includes(state)) throw new Error(`Unknown app state: ${state}`);
			set(state);
		}
	};
}

export const appState = createAppState();
