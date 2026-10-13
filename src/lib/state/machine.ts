/**
 * Finite-state machine skeleton (design.md section 4, component "App state").
 * States: start | capture | loading | analysing | review | fix | adjust |
 * export | error. The `fix` state (WP-08) hosts the outline fix tools
 * (SPEC-020/021/022/023); SPEC-017 manual marking runs inside `error`.
 *
 * SPEC-210: no user action leaves the app in a state without a visible next
 * step, so every state has at least one exit; `exits` enumerates them and a
 * unit test asserts the enumeration is complete and every state is reachable.
 */
export const APP_STATES = [
	'start',
	'capture',
	'loading',
	'analysing',
	'review',
	'fix',
	'adjust',
	'export',
	'error'
] as const;

export type AppState = (typeof APP_STATES)[number];

/**
 * Every state maps to its exits as [target, label] pairs. Labels are the
 * visible next-step text for the primary action(s) out of the state.
 */
export const STATE_EXITS: Record<AppState, Array<[AppState, string]>> = {
	start: [
		['capture', 'Choose a photo'],
		['capture', 'Use camera']
	],
	capture: [
		['loading', 'Photo accepted'],
		['start', 'Back to start']
	],
	loading: [
		['analysing', 'Photo ready'],
		['error', 'Photo could not be opened']
	],
	analysing: [
		['review', 'Teeth found'],
		['error', 'Teeth not found']
	],
	review: [
		['adjust', 'Adjust'],
		['fix', 'Fix the outline'],
		['capture', 'Choose a different photo'],
		['start', 'Start over']
	],
	fix: [
		['review', 'Back to review'],
		['adjust', 'Continue to adjust'],
		['capture', 'Choose a different photo'],
		['start', 'Start over']
	],
	adjust: [
		['export', 'Save'],
		['review', 'Back to review'],
		['start', 'Start over']
	],
	export: [
		['start', 'Start a new photo'],
		['adjust', 'Keep adjusting']
	],
	error: [
		['start', 'Start over'],
		['capture', 'Choose another photo'],
		['review', 'Teeth marked by hand']
	]
};

/** All states reachable from `start` following declared exits. */
export function reachableFrom(state: AppState): AppState[] {
	const seen = new Set<AppState>([state]);
	const queue: AppState[] = [state];
	while (queue.length > 0) {
		const current = queue.pop() as AppState;
		for (const [next] of STATE_EXITS[current]) {
			if (!seen.has(next)) {
				seen.add(next);
				queue.push(next);
			}
		}
	}
	return [...seen];
}
