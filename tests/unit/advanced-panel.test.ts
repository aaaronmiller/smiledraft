/**
 * WP-12 advanced panel and Dial display-value component tests. Every test
 * names the SPEC clause it covers: SPEC-060 (advanced mode hidden by
 * default; each control works and has a reset), SPEC-061 (brightness moves
 * the Whiteness dial's displayed value), SPEC-062 (named presets).
 */
// @vitest-environment happy-dom
import { cleanup, fireEvent, render } from '@testing-library/svelte';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { get } from 'svelte/store';
import { tick } from 'svelte';
import AdvancedPanel from '../../src/lib/components/AdvancedPanel.svelte';
import Dial from '../../src/lib/components/Dial.svelte';
import {
	activePreset,
	advancedSettings,
	dialValues,
	resetAdjust,
	undoStack
} from '../../src/lib/stores/adjust';
import { PRESETS } from '../../src/lib/adjust/advanced';
import { dials } from '../../src/lib/copy/strings';

beforeEach(() => {
	resetAdjust();
	vi.useFakeTimers();
});

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.useRealTimers();
});

async function openPanel() {
	const result = render(AdvancedPanel);
	const toggle = result.getByTestId('adv-toggle');
	expect(toggle.getAttribute('aria-expanded')).toBe('false');
	await fireEvent.click(toggle);
	await tick();
	expect(toggle.getAttribute('aria-expanded')).toBe('true');
	return result;
}

test('SPEC-060 the advanced panel is hidden by default', () => {
	const { getByTestId, queryByTestId } = render(AdvancedPanel);
	expect(getByTestId('adv-toggle').getAttribute('aria-expanded')).toBe('false');
	expect(queryByTestId('adv-controls')).toBeNull();
	expect(queryByTestId('preset-natural')).toBeNull();
});

test('SPEC-060 opening the panel reveals presets and every control', async () => {
	const { getByTestId } = await openPanel();
	expect(getByTestId('adv-controls')).not.toBeNull();
	for (const p of PRESETS) {
		expect(getByTestId(`preset-${p.id}`).getAttribute('aria-pressed')).toBe('false');
	}
	for (const id of [
		'hue',
		'saturation',
		'brightness',
		'contrast',
		'translucency',
		'warmth',
		'shine',
		'length',
		'width',
		'gum-hue',
		'gum-richness',
		'gum-lightness'
	]) {
		expect(getByTestId(`adv-${id}`)).not.toBeNull();
	}
});

test('SPEC-062 clicking a preset sets the defined values and marks it active', async () => {
	const { getByTestId } = await openPanel();
	await fireEvent.click(getByTestId('preset-natural'));
	await tick();
	expect(get(dialValues)).toEqual({ w: 0.2, s: 0, g: -0.2 });
	expect(get(advancedSettings).saturation).toBe(-0.1);
	expect(get(activePreset)).toBe('natural');
	expect(getByTestId('preset-natural').getAttribute('aria-pressed')).toBe('true');
	expect(get(undoStack).length).toBe(1);
});

test('SPEC-060 moving a slider updates the store and commits one undo step', async () => {
	const { getByTestId } = await openPanel();
	const slider = getByTestId('adv-brightness') as HTMLInputElement;
	fireEvent.focus(slider);
	fireEvent.input(slider, { target: { value: '50' } });
	// The debounced commit fires after the gesture pauses.
	vi.advanceTimersByTime(500);
	expect(get(advancedSettings).brightness).toBe(0.5);
	expect(get(undoStack).length).toBe(1);
});

test('SPEC-060 each control has a reset that restores its neutral value', async () => {
	const { getByTestId, getByLabelText } = await openPanel();
	const slider = getByTestId('adv-warmth') as HTMLInputElement;
	fireEvent.focus(slider);
	fireEvent.input(slider, { target: { value: '-40' } });
	vi.advanceTimersByTime(500);
	expect(get(advancedSettings).warmth).toBe(-0.4);
	await fireEvent.click(getByLabelText('Reset Warmth near gums'));
	expect(get(advancedSettings).warmth).toBe(0);
});

test('SPEC-060 the shape controls return to follow-the-dial on reset', async () => {
	const { getByTestId, getByLabelText } = await openPanel();
	const length = getByTestId('adv-length') as HTMLInputElement;
	// Off by default (follows the size dial).
	expect(length.disabled).toBe(true);
	const follow = getByTestId('adv-controls').querySelectorAll('input[type="checkbox"]')[0]!;
	await fireEvent.click(follow);
	await tick();
	const enabled = getByTestId('adv-length') as HTMLInputElement;
	expect(enabled.disabled).toBe(false);
	fireEvent.focus(enabled);
	fireEvent.input(enabled, { target: { value: '50' } });
	vi.advanceTimersByTime(500);
	expect(get(advancedSettings).length).toBeCloseTo(1.1, 5);
	await fireEvent.click(getByLabelText('Reset Tooth length'));
	await tick();
	expect(get(advancedSettings).length).toBeNull();
});

test('SPEC-061 the Whiteness dial shows the brightness-adjusted value', () => {
	const whitenessLabels = [...dials.whiteness.labels];
	const { getByRole } = render(Dial, {
		props: {
			label: 'Whiteness',
			labels: whitenessLabels,
			kind: 'gradient',
			value: 0.2,
			displayValue: 0.478
		}
	});
	const slider = getByRole('slider');
	// The displayed value text follows displayValue, not the set value.
	expect(slider.getAttribute('aria-valuetext')).toContain('48');
	// The knob still drives the set value: arrows move `value`.
	fireEvent.keyDown(slider, { key: 'ArrowRight' });
	fireEvent.keyUp(slider, { key: 'ArrowRight' });
	expect(slider.getAttribute('aria-valuenow')).toBe('48');
});

test('SPEC-061 without a display override the dial shows its own value', () => {
	const whitenessLabels = [...dials.whiteness.labels];
	const { getByRole } = render(Dial, {
		props: { label: 'Whiteness', labels: whitenessLabels, kind: 'gradient', value: 0.2 }
	});
	expect(getByRole('slider').getAttribute('aria-valuetext')).toContain('20');
});
