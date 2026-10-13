<script lang="ts" module>
	// Instance counter so each dial's SVG gradient ids stay unique on the page.
	let instanceCounter = 0;
</script>

<script lang="ts">
	import {
		arcPath,
		dragToValue,
		LONG_PRESS_DRIFT,
		LONG_PRESS_MS,
		labelFor,
		pointerAngle,
		polar,
		signedPercent,
		SNAP_WINDOW,
		STEP_LARGE,
		STEP_SMALL,
		SWEEP_DEGREES,
		tickAngles,
		toPercent,
		WHEEL_COMMIT_MS,
		WHEEL_STEP,
		wrapAngleDelta,
		type LabelStep
	} from './dial';

	/** Visual tick style; matches the three product dials. */
	export type DialKind = 'gradient' | 'grow' | 'gaps';

	interface Props {
		/** Accessible name, also the visible heading (SPEC-241). */
		label: string;
		/** One-line help shown under the dial. */
		description?: string;
		/** Ascending [threshold, plain-language text] table (SPEC-035). */
		labels: readonly LabelStep[];
		/** Tick and track styling for the three product dials. */
		kind?: DialKind;
		/** Dial value in -1..1; updates continuously while moved (SPEC-034). */
		value?: number;
		/**
		 * Displayed value override (SPEC-061): the visible indication
		 * (knob, label, number, AT value) follows this when provided, while
		 * gestures still read and write `value`. The Whiteness dial shows
		 * the combined effect of the dial and the brightness fine tune.
		 */
		displayValue?: number;
		/** Shown as unavailable with the control silenced (anticipates SPEC-039). */
		disabled?: boolean;
		/**
		 * History hook (SPEC-038): one gesture commits exactly one undo entry.
		 * Receives the value before the gesture; called only when it changed.
		 */
		onCommit?: (before: number) => void;
	}

	let {
		label,
		description = '',
		labels,
		kind = 'grow',
		value = $bindable(0),
		displayValue,
		disabled = false,
		onCommit
	}: Props = $props();

	const knobId = `dial-knob-${++instanceCounter}`;
	const trackId = `dial-track-${instanceCounter}`;

	// SPEC-061: the shown value may include the brightness fine tune.
	const shown = $derived(displayValue ?? value);
	const labelText = $derived(labelFor(labels, shown));
	const pct = $derived(toPercent(shown));
	const signed = $derived(signedPercent(shown));
	const knobAngle = $derived(shown * SWEEP_DEGREES);
	const valueText = $derived(`${labelText}, ${signed}`);
	const valueArc = $derived(
		Math.abs(knobAngle) < 0.5
			? ''
			: arcPath(70, 70, 60, Math.min(0, knobAngle), Math.max(0, knobAngle))
	);

	// ---- gestures: every input opens at most one commit (SPEC-038) ----
	interface DragState {
		startAngle: number;
		startValue: number;
		before: number;
		fine: boolean;
		downX: number;
		downY: number;
		longPressTimer: ReturnType<typeof setTimeout> | null;
	}
	let drag: DragState | null = $state(null);
	let wheelTimer: ReturnType<typeof setTimeout> | null = null;
	let wheelGesture: { before: number } | null = null;
	let keyGesture: { before: number } | null = null;

	function commit(gestureBefore: number | null): void {
		if (gestureBefore !== null && gestureBefore !== value) onCommit?.(gestureBefore);
	}

	function vibrate(): void {
		try {
			navigator.vibrate?.(5);
		} catch {
			// Haptics are a courtesy; never let them break the control.
		}
	}

	function setValue(v: number, snap = false): void {
		const raw = Math.min(1, Math.max(-1, v));
		// The neutral detent applies to pointer drags only (design.md 4.11):
		// a drag that lands inside the window sticks to 0, with a haptic
		// tick on arrival. Keyboard and wheel steps are exact.
		const next = snap && Math.abs(raw) < SNAP_WINDOW ? 0 : raw;
		if (next === 0 && value !== 0) vibrate();
		value = next;
	}

	function onPointerDown(e: PointerEvent): void {
		if (disabled) return;
		e.preventDefault();
		const rect = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
		const cx = rect.left + rect.width / 2;
		const cy = rect.top + rect.height / 2;
		const state: DragState = {
			startAngle: pointerAngle(cx, cy, e.clientX, e.clientY),
			startValue: value,
			before: value,
			fine: e.shiftKey,
			downX: e.clientX,
			downY: e.clientY,
			longPressTimer: null
		};
		if (e.pointerType === 'touch' && !e.shiftKey) {
			state.longPressTimer = setTimeout(() => {
				state.fine = true;
				state.longPressTimer = null;
			}, LONG_PRESS_MS);
		}
		drag = state;
		// setPointerCapture may not exist in every embedding; it only keeps
		// the drag target, so skip it rather than fail.
		try {
			(e.currentTarget as SVGSVGElement).setPointerCapture?.(e.pointerId);
		} catch {
			// ignore
		}
		(e.currentTarget as SVGSVGElement).focus({ preventScroll: true });
	}

	function onPointerMove(e: PointerEvent): void {
		const state = drag;
		if (!state || disabled) return;
		if (
			state.longPressTimer &&
			Math.hypot(e.clientX - state.downX, e.clientY - state.downY) > LONG_PRESS_DRIFT
		) {
			clearTimeout(state.longPressTimer);
			state.longPressTimer = null;
		}
		const rect = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
		const cx = rect.left + rect.width / 2;
		const cy = rect.top + rect.height / 2;
		const angle = pointerAngle(cx, cy, e.clientX, e.clientY);
		const delta = wrapAngleDelta(angle - state.startAngle);
		state.startAngle = angle;
		setValue(dragToValue(value, delta, state.fine || e.shiftKey), true);
	}

	function endDrag(): void {
		const state = drag;
		if (!state) return;
		if (state.longPressTimer) clearTimeout(state.longPressTimer);
		drag = null;
		commit(state.before);
	}

	function onWheelGesture(e: WheelEvent): void {
		if (disabled) return;
		e.preventDefault();
		if (!wheelGesture) wheelGesture = { before: value };
		setValue(value - Math.sign(e.deltaY) * WHEEL_STEP);
		if (wheelTimer) clearTimeout(wheelTimer);
		wheelTimer = setTimeout(() => {
			const g = wheelGesture;
			wheelGesture = null;
			wheelTimer = null;
			commit(g ? g.before : null);
		}, WHEEL_COMMIT_MS);
	}

	/** Non-passive wheel listener so preventDefault stops page scroll. */
	function wheelAction(node: SVGSVGElement): void {
		node.addEventListener('wheel', onWheelGesture, { passive: false });
	}

	function keyStep(key: string): number | null {
		switch (key) {
			case 'ArrowRight':
			case 'ArrowUp':
				return STEP_SMALL;
			case 'ArrowLeft':
			case 'ArrowDown':
				return -STEP_SMALL;
			case 'PageUp':
				return STEP_LARGE;
			case 'PageDown':
				return -STEP_LARGE;
			default:
				return null;
		}
	}

	function onKeyDown(e: KeyboardEvent): void {
		if (disabled) return;
		if (e.key === 'Home') {
			e.preventDefault();
			if (!keyGesture) keyGesture = { before: value };
			setValue(0);
			return;
		}
		if (e.key === 'End') {
			e.preventDefault();
			if (!keyGesture) keyGesture = { before: value };
			setValue(1);
			return;
		}
		const step = keyStep(e.key);
		if (step === null) return;
		e.preventDefault();
		if (!keyGesture) keyGesture = { before: value };
		setValue(value + step * (e.shiftKey ? 5 : 1));
	}

	function onKeyUp(): void {
		const g = keyGesture;
		keyGesture = null;
		commit(g ? g.before : null);
	}

	const KNOB_R = 35;
	const knurlLines = Array.from({ length: 24 }, (_, k) => {
		const [x0, y0] = polar(70, 70, 31, k * 15);
		const [x1, y1] = polar(70, 70, 34, k * 15);
		return { x0, y0, x1, y1 };
	});
</script>

<div class="dial-wrap">
	<svg
		class="dial"
		class:dragging={drag !== null}
		class:disabled
		viewBox="0 0 140 140"
		role="slider"
		tabindex={disabled ? -1 : 0}
		aria-label={label}
		aria-valuemin={-100}
		aria-valuemax={100}
		aria-valuenow={pct}
		aria-valuetext={valueText}
		aria-disabled={disabled || undefined}
		onpointerdown={onPointerDown}
		onpointermove={onPointerMove}
		onpointerup={endDrag}
		onpointercancel={endDrag}
		onkeydown={onKeyDown}
		onkeyup={onKeyUp}
		use:wheelAction
	>
		<defs>
			<radialGradient id={knobId} cx="38%" cy="32%" r="75%">
				<stop offset="0" stop-color="var(--knob-hi)" />
				<stop offset="1" stop-color="var(--knob-lo)" />
			</radialGradient>
			{#if kind === 'gradient'}
				<linearGradient id={trackId} x1="0" y1="0" x2="1" y2="0">
					<stop offset="0" stop-color="#B89A62" />
					<stop offset="0.5" stop-color="#E0CFA6" />
					<stop offset="1" stop-color="#FFFFFF" />
				</linearGradient>
			{/if}
		</defs>

		<!-- travel track: 270 degrees, ticks every 10 percent -->
		<path
			d={arcPath(70, 70, 60, -SWEEP_DEGREES, SWEEP_DEGREES)}
			class="track"
			fill="none"
			stroke-width="7"
			stroke-linecap="round"
			stroke={kind === 'gradient' ? `url(#${trackId})` : undefined}
			opacity={kind === 'gradient' ? 0.9 : undefined}
		/>
		{#each tickAngles() as a, k (k)}
			{#if kind === 'gaps' && k !== 5}
				{@const off = 0.8 + Math.abs(k - 5) * 0.55}
				{#each [-off, off] as d (d)}
					{@const [ix, iy] = polar(70, 70, 48, a + d)}
					{@const [ox, oy] = polar(70, 70, 52.5, a + d)}
					<line x1={ix} y1={iy} x2={ox} y2={oy} class="tick" stroke-width="1.3" opacity="0.8" />
				{/each}
			{:else}
				{@const growInner = kind === 'grow' ? 51 - k * 0.7 : 48}
				{@const growWidth = kind === 'grow' ? 1 + k * 0.22 : 1.5}
				{@const [ix, iy] = polar(70, 70, k === 5 ? 44 : growInner, a)}
				{@const [ox, oy] = polar(70, 70, 52.5, a)}
				<line
					x1={ix}
					y1={iy}
					x2={ox}
					y2={oy}
					class="tick"
					stroke-width={k === 5 ? 2.2 : growWidth}
					opacity="0.8"
				/>
			{/if}
		{/each}

		<!-- value arc from neutral to the current angle -->
		<path d={valueArc} class="value-arc" fill="none" stroke-width="7" stroke-linecap="round" />

		<!-- porcelain knob -->
		<circle cx="70" cy="72" r="36" class="knob-shadow" opacity="0.55" />
		<circle cx="70" cy="70" r={KNOB_R} fill={`url(#${knobId})`} />
		<circle cx="70" cy="70" r={KNOB_R} fill="none" stroke="#000" stroke-opacity="0.18" />
		{#each knurlLines as l (l)}
			<line
				x1={l.x0}
				y1={l.y0}
				x2={l.x1}
				y2={l.y1}
				stroke="#000"
				stroke-opacity="0.12"
				stroke-width="1"
			/>
		{/each}
		<line
			x1="70"
			y1="70"
			x2="70"
			y2="44"
			class="pointer"
			stroke-width="4"
			stroke-linecap="round"
			transform={`rotate(${knobAngle} 70 70)`}
		/>
	</svg>

	{#if drag !== null}
		<div class="bubble" aria-hidden="true">{valueText}</div>
	{/if}

	{#if description}
		<span class="sr-only">{description}</span>
	{/if}
</div>

<style>
	.dial-wrap {
		position: relative;
		display: inline-block;
	}
	.dial {
		width: 132px;
		height: 132px;
		display: block;
		cursor: grab;
		touch-action: none;
		border-radius: 50%;
	}
	.dial.dragging {
		cursor: grabbing;
	}
	.dial.disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}
	.dial:focus-visible {
		outline: 3px solid var(--accent);
		outline-offset: 4px;
	}
	.knob-shadow {
		fill: var(--knob-rim);
	}
	.track {
		stroke: var(--track);
	}
	.value-arc {
		stroke: var(--accent);
	}
	.tick {
		stroke: var(--text-2);
	}
	.pointer {
		stroke: var(--knob-ink);
	}
	.bubble {
		position: absolute;
		left: 50%;
		top: -6px;
		transform: translate(-50%, -100%);
		background: var(--raised);
		color: var(--text);
		border: 1px solid var(--line);
		border-radius: var(--radius-btn);
		padding: 4px 10px;
		font-size: 0.9rem;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		pointer-events: none;
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		padding: 0;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
		border: 0;
	}
	/* Phones: three dials share one row at 96px (experience.md). */
	@media (max-width: 640px) {
		.dial {
			width: 96px;
			height: 96px;
		}
	}
	/* Dial value changes are always instant (SPEC-243); no transitions here. */
</style>
