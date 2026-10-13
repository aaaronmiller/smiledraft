<script lang="ts">
	import { onMount } from 'svelte';
	import { buildAnalyticScene } from '$lib/render/analytic-scene';
	import { Renderer, RendererUnsupportedError } from '$lib/render/renderer';
	import { srgbToLab } from '$lib/shade/color';
	import type { RenderTimings } from '$lib/render/types';
	import { NEUTRAL_ADVANCED, PRESETS, type AdvancedSettings } from '$lib/adjust/advanced';
	import { applyPreset, resetAdjust, snapshotAdjust, undoAdjust } from '$lib/stores/adjust';
	import { BUNDLED_LIBRARIES } from '$lib/shade/libraries';
	import {
		shadeShiftForTarget,
		shadeUniforms,
		shadingMeanScale,
		teethLabT0
	} from '$lib/shade/calibration';

	/**
	 * Dev-only render bench (WP-07, WP-12). Builds the deterministic
	 * analytic teeth scene (no photos, no ML) and drives the real WebGL2
	 * renderer. Kept out of the product flow: no route in the app links
	 * here. Exists so the Playwright render specs and the blind review
	 * sheet generator can exercise the renderer, and for manual checks.
	 */

	let canvas: HTMLCanvasElement | null = $state(null);
	let ready = $state(false);
	let error = $state<string | null>(null);
	let params = $state({ w: 0, s: 0, g: 0 });
	let timings = $state<RenderTimings | null>(null);

	let renderer: Renderer | null = null;
	let lastOutput: ImageData | null = null;
	let scene: ReturnType<typeof buildAnalyticScene> | null = null;

	function diffCount(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
		let n = 0;
		for (let i = 0; i < a.length; i += 4) {
			if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) n++;
		}
		return n;
	}

	onMount(() => {
		try {
			if (!canvas) throw new Error('no canvas');
			scene = buildAnalyticScene();
			renderer = new Renderer(canvas);
			renderer.setInputs(scene.inputs);
			lastOutput = renderer.render({ w: 0, s: 0, g: 0 }).image;
			ready = true;
		} catch (e) {
			error = e instanceof RendererUnsupportedError ? 'unsupported' : String(e);
			return;
		}

		// Playwright hooks (window.__render).
		const hooks = {
			get ready() {
				return ready;
			},
			get error() {
				return error;
			},
			render(w: number, s: number, g: number): RenderTimings {
				if (!renderer) throw new Error('renderer not ready');
				const out = renderer.render({ w, s, g });
				lastOutput = out.image;
				timings = out.timings;
				params = { w, s, g };
				return out.timings;
			},
			/**
			 * WP-12: render with advanced settings (SPEC-060). adv is a
			 * plain AdvancedSettings object; absent means neutral.
			 */
			renderAdvanced(
				w: number,
				s: number,
				g: number,
				adv: AdvancedSettings = NEUTRAL_ADVANCED
			): RenderTimings {
				if (!renderer) throw new Error('renderer not ready');
				const out = renderer.render({ w, s, g, advanced: adv });
				lastOutput = out.image;
				timings = out.timings;
				params = { w, s, g };
				return out.timings;
			},
			/** WP-12: the curated preset definitions (SPEC-062). */
			presetDefs(): typeof PRESETS {
				return PRESETS;
			},
			/** WP-12: apply a preset through the real store, one undo step (SPEC-062). */
			presetApply(id: string): ReturnType<typeof snapshotAdjust> {
				applyPreset(id);
				return snapshotAdjust();
			},
			/** WP-12: current store snapshot (dials + advanced + preset). */
			presetSnapshot(): ReturnType<typeof snapshotAdjust> {
				return snapshotAdjust();
			},
			/** WP-12: undo through the real store, then snapshot. */
			presetUndo(): ReturnType<typeof snapshotAdjust> {
				undoAdjust();
				return snapshotAdjust();
			},
			/** WP-12: reset all adjust state (test isolation). */
			adjustReset(): void {
				resetAdjust();
			},
			/**
			 * WP-13 (SPEC-071): render the analytic teeth toward a shade
			 * tab through the production shade path (T0 shift), then
			 * report the mean teeth Lab of the render.
			 */
			renderShadeTarget(tabName: string): { L: number; a: number; b: number } {
				if (!renderer || !scene) throw new Error('renderer not ready');
				const inp = scene.inputs;
				const stats = {
					lMean: inp.baseLMean,
					aMean: inp.baseAMean,
					bMean: inp.baseBMean,
					lMax: inp.baseLMax
				};
				const library = BUNDLED_LIBRARIES.find((l) => l.tabs.some((t) => t.name === tabName));
				if (!library) throw new Error(`unknown shade tab "${tabName}"`);
				const shift = shadeShiftForTarget({
					tier: 'T0',
					library,
					targetName: tabName,
					teethPhotoLab: teethLabT0(stats)
				});
				const shade = shadeUniforms(shift, shadingMeanScale(stats));
				const out = renderer.render({ w: 0, s: 0, g: 0, shade });
				lastOutput = out.image;
				timings = out.timings;
				return hooks.meanTeethLab();
			},
			/**
			 * WP-12 (SPEC-060): changed samples where the gum weight is
			 * above 0.5. The gum tint must move these and nothing else.
			 */
			gumChanged(): number {
				if (!scene || !lastOutput) throw new Error('no output yet');
				const inp = scene.inputs;
				const d = lastOutput.data;
				const src = inp.source.data;
				let n = 0;
				for (let i = 0; i < inp.gumMask.length; i++) {
					if (inp.gumMask[i]! > 0.5) {
						const j = i * 4;
						if (d[j] !== src[j] || d[j + 1] !== src[j + 1] || d[j + 2] !== src[j + 2]) n++;
					}
				}
				return n;
			},
			output(): Uint8ClampedArray {
				if (!lastOutput) throw new Error('no output yet');
				return lastOutput.data;
			},
			source(): Uint8ClampedArray {
				if (!scene) throw new Error('no scene');
				return scene.inputs.source.data;
			},
			alpha(): number[] {
				if (!scene) throw new Error('no scene');
				return Array.from(scene.inputs.alpha);
			},
			mOpen(): number[] {
				if (!scene) throw new Error('no scene');
				return Array.from(scene.inputs.mOpen);
			},
			mOpenAt(x: number, y: number): number {
				if (!scene) throw new Error('no scene');
				const w = scene.inputs.source.width;
				return scene.inputs.mOpen[y * w + x]!;
			},
			info(): { w: number; h: number; midX: number; mouthW: number; divisions: number[] } {
				if (!scene) throw new Error('no scene');
				const inp = scene.inputs;
				return {
					w: inp.source.width,
					h: inp.source.height,
					midX: inp.midX,
					mouthW: inp.mouthW,
					divisions: [...(inp.arches[0]?.divisions ?? [])]
				};
			},
			/** SPEC-040: draw the source (compare-hold) and read the canvas. */
			drawSource(): Uint8ClampedArray {
				if (!renderer) throw new Error('renderer not ready');
				renderer.drawSource();
				return renderer.readCanvasPixels().data;
			},
			/**
			 * Measure dark-run widths at each division on the last output
			 * (luminance below 40 at the arch mid-height row).
			 */
			gapWidths(): number[] {
				if (!scene || !lastOutput) throw new Error('no output yet');
				const inp = scene.inputs;
				const w = inp.source.width;
				const h = inp.source.height;
				const arch = inp.arches[0];
				if (!arch) throw new Error('no arch');
				const d = lastOutput.data;
				return arch.divisions.map((dx) => {
					const xi = Math.max(0, Math.min(w - 1, Math.round(dx)));
					const gy = arch.gum.a * xi * xi + arch.gum.b * xi + arch.gum.c;
					const by = arch.biteY[xi]!;
					const ym = Math.max(0, Math.min(h - 1, Math.round((gy + by) / 2)));
					const lum = (x: number): number => {
						const i = (ym * w + x) * 4;
						return 0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!;
					};
					let left = xi;
					let right = xi;
					while (left > 0 && lum(left - 1) < 40) left--;
					while (right < w - 1 && lum(right + 1) < 40) right++;
					return right - left;
				});
			},
			/** Mean Lab of the last output over alpha > 0.5 (SPEC-031). */
			meanTeethLab(): { L: number; a: number; b: number } {
				if (!scene || !lastOutput) throw new Error('no output yet');
				const inp = scene.inputs;
				const d = lastOutput.data;
				let l = 0;
				let a = 0;
				let b = 0;
				let n = 0;
				for (let i = 0; i < inp.alpha.length; i++) {
					if (inp.alpha[i]! > 0.5) {
						const lab = srgbToLab({
							r: d[i * 4]! / 255,
							g: d[i * 4 + 1]! / 255,
							b: d[i * 4 + 2]! / 255
						});
						l += lab.L;
						a += lab.a;
						b += lab.b;
						n++;
					}
				}
				return { L: l / n, a: a / n, b: b / n };
			},
			/** Count of differences between the last output and the source. */
			outputDiffVsSource(): number {
				if (!scene || !lastOutput) throw new Error('no output yet');
				return diffCount(lastOutput.data, scene.inputs.source.data);
			},
			/**
			 * SPEC-031: differences outside the mouth opening (dilated
			 * by 2 for the soft edge). Must be 0 at every dial extreme.
			 */
			diffOutsideMouth(): number {
				if (!scene || !lastOutput) throw new Error('no output yet');
				const inp = scene.inputs;
				const w = inp.source.width;
				const h = inp.source.height;
				const d = lastOutput.data;
				const src = inp.source.data;
				const mo = inp.mOpen;
				let n = 0;
				for (let y = 0; y < h; y++) {
					for (let x = 0; x < w; x++) {
						// Dilated mouth check: inside if any neighbour within 2 is open.
						let inside = false;
						for (let dy = -2; dy <= 2 && !inside; dy++) {
							for (let dx = -2; dx <= 2 && !inside; dx++) {
								const xx = x + dx;
								const yy = y + dy;
								if (xx >= 0 && xx < w && yy >= 0 && yy < h && mo[yy * w + xx] === 1) {
									inside = true;
								}
							}
						}
						if (!inside) {
							const i = (y * w + x) * 4;
							if (d[i] !== src[i] || d[i + 1] !== src[i + 1] || d[i + 2] !== src[i + 2]) n++;
						}
					}
				}
				return n;
			},
			/**
			 * SPEC-033: dark area (luminance below 40) inside the mouth
			 * opening. Opens with g > 0, closes with g < 0.
			 */
			gapArea(): number {
				if (!scene || !lastOutput) throw new Error('no output yet');
				const inp = scene.inputs;
				const w = inp.source.width;
				const h = inp.source.height;
				const d = lastOutput.data;
				const mo = inp.mOpen;
				let n = 0;
				for (let y = 0; y < h; y++) {
					for (let x = 0; x < w; x++) {
						if (mo[y * w + x] !== 1) continue;
						const i = (y * w + x) * 4;
						const lum = 0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!;
						if (lum < 40) n++;
					}
				}
				return n;
			}
		};
		(window as unknown as { __render: typeof hooks }).__render = hooks;
	});
</script>

<svelte:head>
	<title>Render test bench | SmileDraft</title>
</svelte:head>

<section class="panel" aria-label="Render test bench">
	<h2>Render test bench</h2>
	{#if error}
		<p data-testid="render-error">Renderer failed: {error}</p>
	{:else if !ready}
		<p>Starting…</p>
	{:else}
		<p data-testid="render-ready">
			Ready. Params w={params.w} s={params.s} g={params.g}.
			{#if timings}
				Frame {timings.totalMs.toFixed(2)} ms (geom {timings.geomMs.toFixed(2)}, colour
				{timings.colourMs.toFixed(2)}, composite {timings.compositeMs.toFixed(2)}).
			{/if}
		</p>
	{/if}
	<canvas bind:this={canvas} data-testid="render-canvas" width="640" height="480"></canvas>
	<div class="controls">
		<label
			>Whiteness <input
				type="range"
				min="-1"
				max="1"
				step="0.01"
				value={params.w}
				oninput={(e) => {
					const v = parseFloat((e.target as HTMLInputElement).value);
					params = { ...params, w: v };
					if (renderer) {
						const out = renderer.render({ ...params });
						lastOutput = out.image;
						timings = out.timings;
					}
				}}
			/></label
		>
		<label
			>Size <input
				type="range"
				min="-1"
				max="1"
				step="0.01"
				value={params.s}
				oninput={(e) => {
					const v = parseFloat((e.target as HTMLInputElement).value);
					params = { ...params, s: v };
					if (renderer) {
						const out = renderer.render({ ...params });
						lastOutput = out.image;
						timings = out.timings;
					}
				}}
			/></label
		>
		<label
			>Spacing <input
				type="range"
				min="-1"
				max="1"
				step="0.01"
				value={params.g}
				oninput={(e) => {
					const v = parseFloat((e.target as HTMLInputElement).value);
					params = { ...params, g: v };
					if (renderer) {
						const out = renderer.render({ ...params });
						lastOutput = out.image;
						timings = out.timings;
					}
				}}
			/></label
		>
	</div>
</section>

<style>
	.panel {
		max-width: 720px;
		margin: 32px auto;
		padding: 16px;
	}
	canvas {
		max-width: 100%;
		height: auto;
		border: 1px solid var(--line);
		border-radius: 8px;
	}
	.controls {
		display: flex;
		gap: 16px;
		margin-top: 12px;
		flex-wrap: wrap;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 0.9rem;
	}
</style>
