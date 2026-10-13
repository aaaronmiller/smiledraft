/**
 * WP-09 variants-store unit tests (SPEC-041): the six-look cap,
 * save/apply/delete, and applying as one undo step (SPEC-038).
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { get } from 'svelte/store';
import {
	applyVariant,
	clearVariants,
	MAX_VARIANTS,
	removeVariant,
	saveVariant,
	variants
} from '$lib/stores/variants';
import { dialValues, resetAdjust, undoAdjust, undoStack } from '$lib/stores/adjust';

beforeEach(() => {
	resetAdjust();
	clearVariants();
});

describe('SPEC-041 saved looks', () => {
	it('SPEC-041 keeps the dials and name of a saved look', () => {
		dialValues.set({ w: 0.5, s: -0.5, g: 0 });
		expect(saveVariant('My look', null)).toBe('saved');
		const list = get(variants);
		expect(list).toHaveLength(1);
		expect(list[0]!.name).toBe('My look');
		expect(list[0]!.dials).toEqual({ w: 0.5, s: -0.5, g: 0 });
	});

	it('SPEC-041 refuses a seventh look', () => {
		for (let i = 0; i < MAX_VARIANTS; i++) expect(saveVariant(`Look ${i}`, null)).toBe('saved');
		expect(get(variants)).toHaveLength(6);
		expect(saveVariant('One too many', null)).toBe('full');
		expect(get(variants)).toHaveLength(6);
	});

	it('SPEC-041 applies a look back to the dials', () => {
		dialValues.set({ w: 1, s: 0, g: 0 });
		saveVariant('Bright', null);
		dialValues.set({ w: -1, s: 0, g: 0 });
		const id = get(variants)[0]!.id;
		expect(applyVariant(id)).toBe(true);
		expect(get(dialValues)).toEqual({ w: 1, s: 0, g: 0 });
	});

	it('SPEC-041 removes a look from the tray', () => {
		saveVariant('A', null);
		saveVariant('B', null);
		const id = get(variants)[0]!.id;
		removeVariant(id);
		expect(get(variants).map((v) => v.name)).toEqual(['B']);
	});

	it('SPEC-041 trims names and falls back when empty', () => {
		saveVariant('   ', null);
		expect(get(variants)[0]!.name).toBe('Untitled look');
		saveVariant('  padded  ', null);
		expect(get(variants)[1]!.name).toBe('padded');
	});
});

describe('SPEC-038 applying a look is one undo step', () => {
	it('SPEC-038 applying a look commits one labelled undo entry', () => {
		dialValues.set({ w: 1, s: 0, g: 0 });
		saveVariant('Bright', null);
		dialValues.set({ w: 0, s: 0, g: 0 });
		applyVariant(get(variants)[0]!.id);
		const stack = get(undoStack);
		expect(stack).toHaveLength(1);
		expect(stack[0]!.label).toBe('Used look "Bright"');
		undoAdjust();
		expect(get(dialValues)).toEqual({ w: 0, s: 0, g: 0 });
	});

	it('SPEC-038 applying the already-active look commits nothing', () => {
		dialValues.set({ w: 1, s: 0, g: 0 });
		saveVariant('Bright', null);
		applyVariant(get(variants)[0]!.id);
		expect(get(undoStack)).toHaveLength(0);
	});
});
