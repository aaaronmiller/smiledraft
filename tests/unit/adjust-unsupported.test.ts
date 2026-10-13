/**
 * SPEC-210 / SPEC-211: when the device cannot provide WebGL2, the adjust
 * screen must not strand the user — it shows the plain-language
 * "Preview is unavailable" message and offers "Back to review" as a
 * visible next step. The renderer is mocked to throw
 * RendererUnsupportedError (the same error the real Renderer throws when
 * getContext('webgl2') returns null).
 */
// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, expect, test, vi } from 'vitest';

vi.mock('../../src/lib/render/renderer', () => {
	class RendererUnsupportedError extends Error {
		constructor() {
			super('webgl2 unavailable');
			this.name = 'RendererUnsupportedError';
		}
	}
	class Renderer {
		constructor() {
			throw new RendererUnsupportedError();
		}
	}
	return { Renderer, RendererUnsupportedError };
});

vi.mock('../../src/lib/render/prepare', () => ({
	prepareRenderInputs: () => ({
		inputs: { mOpen: new Uint8Array(0) },
		size: 768,
		toSource: [1, 0, 0, 1, 0, 0]
	}),
	applyAffine: (_t: number[], x: number, y: number) => [x, y] as const
}));

import AdjustScreen from '../../src/lib/components/AdjustScreen.svelte';
import { photo } from '../../src/lib/stores/photo';
import { visionResult } from '../../src/lib/stores/vision';
import { segmentResult } from '../../src/lib/stores/segment';
import { appState } from '../../src/lib/stores/appState';
import { get } from 'svelte/store';

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	appState.reset('start');
});

test('SPEC-210 the unsupported renderer shows a message and a next step', async () => {
	photo.set({ preview: {} } as never);
	visionResult.set({ divisions: { confidence: 0.9, upper: [], lower: [] } } as never);
	segmentResult.set({} as never);
	appState.reset('adjust');

	render(AdjustScreen);

	expect(screen.getByText('Preview is unavailable')).toBeTruthy();
	expect(
		screen.getByText('This device could not start the photo preview.', { exact: false })
	).toBeTruthy();
	const back = screen.getByRole('button', { name: 'Back to review' });
	expect(back).toBeTruthy();
	expect(back.hasAttribute('disabled')).toBe(false);

	await fireEvent.click(back);
	expect(get(appState)).toBe('review');
});
