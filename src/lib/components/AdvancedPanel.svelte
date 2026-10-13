<script lang="ts">
	import {
		activePreset,
		advancedSettings,
		applyPreset,
		commitAdjustGesture,
		resetAdvancedControl,
		resetAllAdvanced,
		setAdvancedSettings,
		snapshotAdjust,
		type AdjustSnapshot,
		type AdvancedControlKey
	} from '$lib/stores/adjust';
	import { PRESETS, type AdvancedSettings } from '$lib/adjust/advanced';
	import { advancedPanel as copy } from '$lib/copy/strings';

	/**
	 * Advanced controls panel (WP-12). Closed by default: the fine tune
	 * stays out of the default flow (SPEC-060, experience.md section 1).
	 * Presets set every affected control in one undoable step (SPEC-062);
	 * every control has its own reset (SPEC-060); one gesture commits one
	 * undo entry (SPEC-038).
	 */

	let open = $state(false);
	let adv = $state<AdvancedSettings>(structuredClone($advancedSettings));
	let presetId = $state<string | null>($activePreset);

	// Undo, redo, presets and resets change the store underneath the
	// panel; reflect them in the sliders.
	$effect(() => {
		const unsub = advancedSettings.subscribe((v) => {
			adv = structuredClone(v);
		});
		const unsub2 = activePreset.subscribe((v) => {
			presetId = v;
		});
		return () => {
			unsub();
			unsub2();
		};
	});

	// One gesture commits one undo entry: capture the snapshot when the
	// gesture starts, commit on release (change) or after a pause.
	let pendingBefore: AdjustSnapshot | null = null;
	let pendingLabel: string | null = null;
	let commitTimer: ReturnType<typeof setTimeout> | null = null;
	// Arrow-key steps on a slider are one gesture until key release
	// (SPEC-038); mouse and touch commit on release via change.
	let keyActive = false;

	function gestureStart(label?: string): void {
		if (!pendingBefore) {
			pendingBefore = snapshotAdjust();
			pendingLabel = label ?? null;
		}
	}
	function gestureInput(): void {
		gestureStart();
		if (commitTimer) clearTimeout(commitTimer);
		commitTimer = setTimeout(commitNow, 400);
	}
	function commitNow(): void {
		if (commitTimer) {
			clearTimeout(commitTimer);
			commitTimer = null;
		}
		if (pendingBefore) {
			const b = pendingBefore;
			const label = pendingLabel ?? 'Adjust fine tune';
			pendingBefore = null;
			pendingLabel = null;
			commitAdjustGesture(b, label);
		}
	}
	function onSliderKeyDown(e: KeyboardEvent): void {
		if (e.key.startsWith('Arrow')) {
			keyActive = true;
			gestureStart();
		}
	}
	function onSliderKeyUp(): void {
		if (keyActive) {
			keyActive = false;
			commitNow();
		}
	}
	function onSliderChange(): void {
		// Keyboard steps wait for key release; pointer commits on release.
		if (!keyActive) commitNow();
	}

	function patch(top: Partial<AdvancedSettings>, gum?: Partial<AdvancedSettings['gumTint']>): void {
		setAdvancedSettings({ ...adv, ...top, gumTint: { ...adv.gumTint, ...gum } });
	}

	interface SliderRow {
		id: string;
		label: string;
		description: string;
		min: number;
		max: number;
		step: number;
		value: (a: AdvancedSettings) => number;
		apply: (v: number) => void;
		text: (v: number) => string;
		resetKey: AdvancedControlKey;
	}

	const colourRows: SliderRow[] = [
		{
			id: 'hue',
			label: copy.hue,
			description: copy.hueDescription,
			min: -20,
			max: 20,
			step: 1,
			value: (a) => a.hueDeg,
			apply: (v) => patch({ hueDeg: v }),
			text: (v) => `${v}°`,
			resetKey: 'hueDeg'
		},
		{
			id: 'saturation',
			label: copy.saturation,
			description: copy.saturationDescription,
			min: -100,
			max: 100,
			step: 1,
			value: (a) => Math.round(a.saturation * 100),
			apply: (v) => patch({ saturation: v / 100 }),
			text: (v) => `${v}`,
			resetKey: 'saturation'
		},
		{
			id: 'brightness',
			label: copy.brightness,
			description: copy.brightnessDescription,
			min: -100,
			max: 100,
			step: 1,
			value: (a) => Math.round(a.brightness * 100),
			apply: (v) => patch({ brightness: v / 100 }),
			text: (v) => `${v}`,
			resetKey: 'brightness'
		},
		{
			id: 'contrast',
			label: copy.contrast,
			description: copy.contrastDescription,
			min: -100,
			max: 100,
			step: 1,
			value: (a) => Math.round(a.contrast * 100),
			apply: (v) => patch({ contrast: v / 100 }),
			text: (v) => `${v}`,
			resetKey: 'contrast'
		},
		{
			id: 'translucency',
			label: copy.translucency,
			description: copy.translucencyDescription,
			min: 0,
			max: 100,
			step: 1,
			value: (a) => Math.round(a.translucency * 100),
			apply: (v) => patch({ translucency: v / 100 }),
			text: (v) => `${v}`,
			resetKey: 'translucency'
		},
		{
			id: 'warmth',
			label: copy.warmth,
			description: copy.warmthDescription,
			min: -100,
			max: 100,
			step: 1,
			value: (a) => Math.round(a.warmth * 100),
			apply: (v) => patch({ warmth: v / 100 }),
			text: (v) => `${v}`,
			resetKey: 'warmth'
		},
		{
			id: 'shine',
			label: copy.shine,
			description: copy.shineDescription,
			min: 0,
			max: 100,
			step: 1,
			value: (a) => Math.round(a.gloss * 100),
			apply: (v) => patch({ gloss: v / 100 }),
			text: (v) => `${v}`,
			resetKey: 'gloss'
		}
	];

	const gumRows: SliderRow[] = [
		{
			id: 'gum-hue',
			label: copy.gumHue,
			description: copy.gumHueDescription,
			min: -20,
			max: 20,
			step: 1,
			value: (a) => a.gumTint.hueDeg,
			apply: (v) => patch({}, { hueDeg: v }),
			text: (v) => `${v}°`,
			resetKey: 'gumTint.hueDeg'
		},
		{
			id: 'gum-richness',
			label: copy.gumRichness,
			description: copy.gumRichnessDescription,
			min: -100,
			max: 100,
			step: 1,
			value: (a) => Math.round(a.gumTint.saturation * 100),
			apply: (v) => patch({}, { saturation: v / 100 }),
			text: (v) => `${v}`,
			resetKey: 'gumTint.saturation'
		},
		{
			id: 'gum-lightness',
			label: copy.gumLightness,
			description: copy.gumLightnessDescription,
			min: -20,
			max: 20,
			step: 1,
			value: (a) => a.gumTint.lightness,
			apply: (v) => patch({}, { lightness: v }),
			text: (v) => `${v}`,
			resetKey: 'gumTint.lightness'
		}
	];

	// Tooth length and width override the size dial on their axis when set
	// (pipeline 9.1); null means "follow the size dial".
	function scaleOf(v: number): number {
		return 1 + v / 500;
	}
	function shapeValue(current: number | null): number {
		return current == null ? 0 : Math.round((current - 1) * 500);
	}
	function setLength(v: number | null): void {
		patch({ length: v });
	}
	function setWidth(v: number | null): void {
		patch({ width: v });
	}
</script>

{#snippet sliderRow(row: SliderRow)}
	<div class="row">
		<label for={`adv-${row.id}`}>
			<span class="row-label">{row.label}</span>
			<span class="row-desc">{row.description}</span>
		</label>
		<div class="control">
			<input
				type="range"
				id={`adv-${row.id}`}
				data-testid={`adv-${row.id}`}
				min={row.min}
				max={row.max}
				step={row.step}
				value={row.value(adv)}
				aria-label={row.label}
				onfocus={() => gestureStart(row.label)}
				onpointerdown={() => gestureStart(row.label)}
				oninput={(e) => {
					row.apply(Number((e.target as HTMLInputElement).value));
					gestureInput();
				}}
				onkeydown={onSliderKeyDown}
				onkeyup={onSliderKeyUp}
				onchange={onSliderChange}
			/>
			<output for={`adv-${row.id}`}>{row.text(row.value(adv))}</output>
			<button
				type="button"
				class="reset"
				aria-label={`Reset ${row.label}`}
				onclick={() => resetAdvancedControl(row.resetKey)}
			>
				Reset
			</button>
		</div>
	</div>
{/snippet}

{#snippet shapeRow(
	id: string,
	label: string,
	description: string,
	current: number | null,
	set: (v: number | null) => void,
	resetKey: AdvancedControlKey
)}
	<div class="row">
		<label for={`adv-${id}`}>
			<span class="row-label">{label}</span>
			<span class="row-desc">{description}</span>
		</label>
		<div class="control">
			<label class="follow">
				<input
					type="checkbox"
					checked={current === null}
					onfocus={() => gestureStart(copy.followSizeDial)}
					onchange={(e) => {
						gestureStart(copy.followSizeDial);
						set((e.target as HTMLInputElement).checked ? null : 1);
						commitNow();
					}}
				/>
				{copy.followSizeDial}
			</label>
			<input
				type="range"
				id={`adv-${id}`}
				data-testid={`adv-${id}`}
				min={-100}
				max={100}
				step={1}
				value={shapeValue(current)}
				disabled={current === null}
				aria-label={label}
				aria-valuetext={current === null
					? copy.followSizeDial
					: `${scaleOf(shapeValue(current)).toFixed(2)} times the original`}
				onfocus={() => gestureStart(label)}
				onpointerdown={() => gestureStart(label)}
				oninput={(e) => {
					set(scaleOf(Number((e.target as HTMLInputElement).value)));
					gestureInput();
				}}
				onkeydown={onSliderKeyDown}
				onkeyup={onSliderKeyUp}
				onchange={onSliderChange}
			/>
			<output for={`adv-${id}`}>
				{current === null ? '-' : scaleOf(shapeValue(current)).toFixed(2)}
			</output>
			<button
				type="button"
				class="reset"
				aria-label={`Reset ${label}`}
				onclick={() => resetAdvancedControl(resetKey)}
			>
				Reset
			</button>
		</div>
	</div>
{/snippet}

<section class="adv-panel" aria-label={copy.moreControls}>
	<button
		type="button"
		class="disclose"
		data-testid="adv-toggle"
		aria-expanded={open}
		aria-controls="adv-controls"
		onclick={() => (open = !open)}
	>
		{copy.moreControls}
		<svg viewBox="0 0 24 24" aria-hidden="true" class:open>
			<path
				d="m6 9 6 6 6-6"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
				stroke-linejoin="round"
			/>
		</svg>
	</button>
	{#if open}
		<div id="adv-controls" data-testid="adv-controls">
			<h3>{copy.looksHeading}</h3>
			<div class="presets" role="group" aria-label={copy.looksHeading}>
				{#each PRESETS as p (p.id)}
					<button
						type="button"
						class="preset"
						data-testid={`preset-${p.id}`}
						aria-pressed={presetId === p.id}
						title={p.tagline}
						onclick={() => applyPreset(p.id)}
					>
						{p.name}
					</button>
				{/each}
			</div>

			<h3>{copy.colourHeading}</h3>
			{#each colourRows as row (row.id)}
				{@render sliderRow(row)}
			{/each}

			<h3>{copy.shapeHeading}</h3>
			{@render shapeRow(
				'length',
				copy.toothLength,
				copy.toothLengthDescription,
				adv.length,
				setLength,
				'length'
			)}
			{@render shapeRow(
				'width',
				copy.toothWidth,
				copy.toothWidthDescription,
				adv.width,
				setWidth,
				'width'
			)}

			<h3>{copy.gumsHeading}</h3>
			{#each gumRows as row (row.id)}
				{@render sliderRow(row)}
			{/each}

			<button type="button" class="reset-all" onclick={resetAllAdvanced}>
				{copy.resetFineTune}
			</button>
		</div>
	{/if}
</section>

<style>
	.adv-panel {
		border-top: 1px solid var(--line);
		padding-top: 1rem;
	}
	.disclose {
		display: flex;
		align-items: center;
		justify-content: space-between;
		width: 100%;
		background: none;
		border: none;
		color: var(--text);
		font: inherit;
		font-size: 1.05rem;
		padding: 0.75rem 0.25rem;
		cursor: pointer;
		min-height: 44px;
	}
	.disclose svg {
		width: 1.25rem;
		height: 1.25rem;
		transition: transform 180ms;
	}
	.disclose svg.open {
		transform: rotate(180deg);
	}
	h3 {
		font-size: 0.95rem;
		color: var(--text-2);
		margin: 1rem 0 0.25rem;
		font-weight: 600;
	}
	.presets {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin: 0.5rem 0;
	}
	.preset {
		border: 1px solid var(--line);
		background: var(--raised);
		color: var(--text);
		border-radius: 10px;
		padding: 0.65rem 1rem;
		font: inherit;
		cursor: pointer;
		min-height: 44px;
	}
	.preset[aria-pressed='true'] {
		border-color: var(--accent);
		box-shadow: inset 0 0 0 1px var(--accent);
	}
	.row {
		padding: 0.5rem 0;
		border-bottom: 1px solid var(--line);
	}
	.row-label {
		display: block;
		font-weight: 600;
	}
	.row-desc {
		display: block;
		font-size: 0.85rem;
		color: var(--text-2);
	}
	.control {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		margin-top: 0.35rem;
		min-height: 44px;
	}
	.control input[type='range'] {
		flex: 1;
		min-height: 44px;
		accent-color: var(--accent);
	}
	.control input[type='range']:disabled {
		opacity: 0.4;
	}
	output {
		min-width: 3ch;
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
	.reset,
	.reset-all {
		border: 1px solid var(--line);
		background: var(--raised);
		color: var(--text);
		border-radius: 10px;
		padding: 0.4rem 0.8rem;
		font: inherit;
		font-size: 0.9rem;
		cursor: pointer;
		min-height: 44px;
	}
	.reset-all {
		margin-top: 1rem;
	}
	.follow {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		font-size: 0.9rem;
		white-space: nowrap;
	}
	.follow input {
		width: 1.25rem;
		height: 1.25rem;
		accent-color: var(--accent);
	}
	@media (prefers-reduced-motion: reduce) {
		.disclose svg {
			transition: none;
		}
	}
</style>
