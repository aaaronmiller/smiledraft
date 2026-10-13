/**
 * WP-12 advanced controls and presets, verified on the deterministic
 * analytic scene through the /dev/render bench (SPEC-060, SPEC-061,
 * SPEC-062). The scene is synthetic; no photos, no models, no network.
 *
 * Presets run through the real adjust store (apply/undo); the advanced
 * controls run through the real WebGL2 renderer.
 */
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.beforeEach(async ({ page }) => {
	await page.goto('/dev/render');
	await page.waitForFunction(
		() => (window as unknown as { __render?: { ready: boolean } }).__render?.ready === true,
		null,
		{
			timeout: 30000
		}
	);
	await call(page, 'adjustReset');
});

/** Call a window.__render hook inside the page (functions do not survive evaluate serialization). */
function call<R>(page: Page, fn: string, ...args: unknown[]): Promise<R> {
	return page.evaluate(
		({ fn, args }) => {
			const R = (window as unknown as { __render: Record<string, (...a: unknown[]) => unknown> })
				.__render;
			return R[fn]?.(...args) as R;
		},
		{ fn, args }
	);
}

interface AdvancedSettings {
	hueDeg: number;
	saturation: number;
	brightness: number;
	contrast: number;
	translucency: number;
	warmth: number;
	gloss: number;
	length: number | null;
	width: number | null;
	gumTint: { hueDeg: number; saturation: number; lightness: number };
}

const NEUTRAL_ADV: AdvancedSettings = {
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
};

function adv(patch: Partial<AdvancedSettings>): AdvancedSettings {
	return {
		...NEUTRAL_ADV,
		...patch,
		gumTint: { ...NEUTRAL_ADV.gumTint, ...(patch.gumTint ?? {}) }
	};
}

interface Snapshot {
	dials: { w: number; s: number; g: number };
	advanced: AdvancedSettings;
	preset: string | null;
}

interface PresetDef {
	id: string;
	name: string;
	dials: { w: number; s: number; g: number };
	advanced: Partial<AdvancedSettings>;
}

test('SPEC-062 each preset sets its defined dial and advanced values', async ({ page }) => {
	const defs = await call<PresetDef[]>(page, 'presetDefs');
	expect(defs.length).toBe(3);
	for (const def of defs) {
		const snap = await call<Snapshot>(page, 'presetApply', def.id);
		expect(snap.preset).toBe(def.id);
		expect(snap.dials).toEqual(def.dials);
		for (const [k, v] of Object.entries(def.advanced)) {
			expect((snap.advanced as unknown as Record<string, unknown>)[k]).toBe(v);
		}
	}
});

test('SPEC-062 a preset renders, then undoes in one step', async ({ page }) => {
	await call(page, 'renderAdvanced', 0, 0, 0, NEUTRAL_ADV);
	const neutral = await call<{ L: number; a: number; b: number }>(page, 'meanTeethLab');

	const snap = await call<Snapshot>(page, 'presetApply', 'hollywood');
	expect(snap.dials.w).toBe(0.95);
	await call(page, 'renderAdvanced', snap.dials.w, snap.dials.s, snap.dials.g, snap.advanced);
	const after = await call<{ L: number; a: number; b: number }>(page, 'meanTeethLab');
	expect(after.L).toBeGreaterThan(neutral.L + 5);

	// One undo step restores the neutral dials, neutral fine tune and no preset.
	const undone = await call<Snapshot>(page, 'presetUndo');
	expect(undone.dials).toEqual({ w: 0, s: 0, g: 0 });
	expect(undone.preset).toBeNull();
	expect(undone.advanced).toEqual(NEUTRAL_ADV);
	await call(page, 'renderAdvanced', 0, 0, 0, NEUTRAL_ADV);
	expect(await call<number>(page, 'outputDiffVsSource')).toBe(0);
});

test('SPEC-060 each advanced colour control moves the render on its own', async ({ page }) => {
	await call(page, 'renderAdvanced', 0, 0, 0, NEUTRAL_ADV);
	const base = await call<{ L: number; a: number; b: number }>(page, 'meanTeethLab');

	// Brightness lifts lightness.
	await call(page, 'renderAdvanced', 0, 0, 0, adv({ brightness: 0.5 }));
	const bright = await call<{ L: number; a: number; b: number }>(page, 'meanTeethLab');
	expect(bright.L).toBeGreaterThan(base.L + 3);

	// Hue rotates chroma: a* and b* move together.
	await call(page, 'renderAdvanced', 0, 0, 0, adv({ hueDeg: 20 }));
	const hue = await call<{ L: number; a: number; b: number }>(page, 'meanTeethLab');
	expect(Math.abs(hue.a - base.a) + Math.abs(hue.b - base.b)).toBeGreaterThan(1);

	// Saturation mutes chroma.
	await call(page, 'renderAdvanced', 0, 0, 0, adv({ saturation: -0.8 }));
	const muted = await call<{ L: number; a: number; b: number }>(page, 'meanTeethLab');
	const chroma = (m: { a: number; b: number }): number => Math.hypot(m.a, m.b);
	expect(chroma(muted)).toBeLessThan(chroma(base));
});

test('SPEC-060 advanced controls combine with the whiteness dial', async ({ page }) => {
	await call(page, 'renderAdvanced', 0.5, 0, 0, NEUTRAL_ADV);
	const white = await call<{ L: number; a: number; b: number }>(page, 'meanTeethLab');

	// Brightness on top of whiteness lifts lightness further.
	await call(page, 'renderAdvanced', 0.5, 0, 0, adv({ brightness: 0.5 }));
	const both = await call<{ L: number; a: number; b: number }>(page, 'meanTeethLab');
	expect(both.L).toBeGreaterThan(white.L + 3);

	// Warmth on top of whiteness adds yellowness near the gum line.
	await call(page, 'renderAdvanced', 0.5, 0, 0, adv({ warmth: 1 }));
	const warm = await call<{ L: number; a: number; b: number }>(page, 'meanTeethLab');
	expect(warm.b).toBeGreaterThan(white.b + 0.5);
});

test('SPEC-060 neutral advanced settings render exactly like the dials alone', async ({ page }) => {
	await call(page, 'render', 0.5, 0.3, -0.2);
	const dialsOnly = await call<number[]>(page, 'output').then((d) => Array.from(d));
	await call(page, 'renderAdvanced', 0.5, 0.3, -0.2, NEUTRAL_ADV);
	const withAdv = await call<number[]>(page, 'output').then((d) => Array.from(d));
	expect(withAdv).toEqual(dialsOnly);
});

test('SPEC-060 length and width override the size dial per axis', async ({ page }) => {
	await call(page, 'renderAdvanced', 0, 0, 0, NEUTRAL_ADV);
	expect(await call<number>(page, 'outputDiffVsSource')).toBe(0);

	// Width alone widens the teeth.
	await call(page, 'renderAdvanced', 0, 0, 0, adv({ width: 1.2 }));
	expect(await call<number>(page, 'outputDiffVsSource')).toBeGreaterThan(1000);

	// With the size dial at full, a narrower width overrides it.
	await call(page, 'render', 0, 1, 0);
	const sizeOnly = await call<number[]>(page, 'output').then((d) => Array.from(d));
	await call(page, 'renderAdvanced', 0, 1, 0, adv({ width: 0.8 }));
	const overridden = await call<number[]>(page, 'output').then((d) => Array.from(d));
	expect(overridden).not.toEqual(sizeOnly);
	expect(await call<number>(page, 'outputDiffVsSource')).toBeGreaterThan(1000);
});

test('SPEC-060 gum tint moves gum-region samples and leaves teeth alone', async ({ page }) => {
	await call(page, 'renderAdvanced', 0, 0, 0, NEUTRAL_ADV);
	const teethBefore = await call<{ L: number; a: number; b: number }>(page, 'meanTeethLab');
	expect(await call<number>(page, 'gumChanged')).toBe(0);

	await call(
		page,
		'renderAdvanced',
		0,
		0,
		0,
		adv({ gumTint: { hueDeg: 0, saturation: 0, lightness: 10 } })
	);
	expect(await call<number>(page, 'gumChanged')).toBeGreaterThan(0);
	const teethAfter = await call<{ L: number; a: number; b: number }>(page, 'meanTeethLab');
	expect(teethAfter.L).toBeCloseTo(teethBefore.L, 10);
	expect(teethAfter.a).toBeCloseTo(teethBefore.a, 10);
	expect(teethAfter.b).toBeCloseTo(teethBefore.b, 10);

	// Outside the mouth opening nothing changes (SPEC-031 holds with advanced on).
	expect(await call<number>(page, 'diffOutsideMouth')).toBe(0);
});

for (const theme of ['dark', 'light'] as const) {
	test(`SPEC-240 axe: zero violations on the advanced panel (${theme})`, async ({ page }) => {
		await page.goto('/dev/advanced');
		await page.evaluate((t) => {
			document.documentElement.dataset.theme = t;
		}, theme);
		await page.getByTestId('adv-toggle').click();
		await page.getByTestId('adv-controls').waitFor();
		const results = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag22a', 'wcag22aa'])
			.analyze();
		expect(results.violations).toEqual([]);
	});
}

test('SPEC-061 the preset store exposes the settings the dial display derives from', async ({
	page
}) => {
	// The harness proves the store contract the adjust screen's SPEC-061
	// display mapping (displayWhiteness) consumes: brightness lives in the
	// same snapshot as the whiteness dial value.
	const snap = await call<Snapshot>(page, 'presetApply', 'bright-natural');
	expect(snap.dials.w).toBe(0.55);
	expect(snap.advanced.brightness).toBe(0);
	await call(page, 'presetUndo');
	const clean = await call<Snapshot>(page, 'presetSnapshot');
	expect(clean.advanced.brightness).toBe(0);
	expect(clean.preset).toBeNull();
});
