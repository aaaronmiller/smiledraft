/**
 * WP-09 adjust-store unit tests (SPEC-038): labelled undo steps, one
 * gesture is one step, undo/redo/reset round-trips and history jumps.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { get } from 'svelte/store';
import {
	canRedo,
	canUndo,
	commitDialGesture,
	dialValues,
	historySteps,
	jumpToStep,
	redoAdjust,
	resetAdjust,
	resetDials,
	undoAdjust,
	undoStack
} from '$lib/stores/adjust';

beforeEach(() => {
	resetAdjust();
});

describe('SPEC-038 one gesture is one undo step', () => {
	it('SPEC-038 commits one labelled entry per dial gesture', () => {
		dialValues.set({ w: 0.75, s: 0, g: 0 });
		commitDialGesture('w', 0);
		const stack = get(undoStack);
		expect(stack).toHaveLength(1);
		expect(stack[0]!.label).toBe('Whiteness: Bright');
		expect(stack[0]!.before).toEqual({ w: 0, s: 0, g: 0 });
		expect(stack[0]!.after).toEqual({ w: 0.75, s: 0, g: 0 });
	});

	it('SPEC-038 ignores a gesture that changed nothing', () => {
		commitDialGesture('w', 0);
		expect(get(undoStack)).toHaveLength(0);
		expect(get(canUndo)).toBe(false);
	});

	it('SPEC-038 undo then redo restores the gesture exactly', () => {
		dialValues.set({ w: 0.5, s: 0, g: 0 });
		commitDialGesture('w', 0);
		undoAdjust();
		expect(get(dialValues)).toEqual({ w: 0, s: 0, g: 0 });
		expect(get(canRedo)).toBe(true);
		redoAdjust();
		expect(get(dialValues)).toEqual({ w: 0.5, s: 0, g: 0 });
	});

	it('SPEC-038 reset dials is one undo step and is itself undoable', () => {
		dialValues.set({ w: 0.5, s: -0.25, g: 0 });
		commitDialGesture('w', 0);
		resetDials();
		expect(get(dialValues)).toEqual({ w: 0, s: 0, g: 0 });
		expect(get(undoStack)).toHaveLength(2);
		expect(get(undoStack)[1]!.label).toBe('Reset dials');
		undoAdjust();
		expect(get(dialValues)).toEqual({ w: 0.5, s: -0.25, g: 0 });
	});

	it('SPEC-038 reset at neutral commits nothing', () => {
		resetDials();
		expect(get(undoStack)).toHaveLength(0);
	});
});

describe('SPEC-038 history jumps', () => {
	function twoGestures(): void {
		dialValues.set({ w: 0.5, s: 0, g: 0 });
		commitDialGesture('w', 0);
		dialValues.set({ w: 0.5, s: 0.5, g: 0 });
		commitDialGesture('s', 0);
	}

	it('SPEC-038 lists every step with the current one marked', () => {
		twoGestures();
		const steps = get(historySteps);
		expect(steps.map((s) => s.label)).toEqual(['Whiteness: Bright', 'Size: Slightly larger']);
		expect(steps.map((s) => s.current)).toEqual([false, true]);
	});

	it('SPEC-038 jumps back to an earlier step', () => {
		twoGestures();
		jumpToStep(1);
		expect(get(dialValues)).toEqual({ w: 0.5, s: 0, g: 0 });
		const steps = get(historySteps);
		expect(steps.map((s) => s.current)).toEqual([true, false]);
	});

	it('SPEC-038 jumps forward again after jumping back', () => {
		twoGestures();
		jumpToStep(1);
		jumpToStep(2);
		expect(get(dialValues)).toEqual({ w: 0.5, s: 0.5, g: 0 });
	});

	it('SPEC-038 jump to zero returns to neutral', () => {
		twoGestures();
		jumpToStep(0);
		expect(get(dialValues)).toEqual({ w: 0, s: 0, g: 0 });
		expect(get(canUndo)).toBe(false);
		expect(get(canRedo)).toBe(true);
	});
});
