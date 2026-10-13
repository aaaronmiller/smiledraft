<script lang="ts">
	/**
	 * Before/after split divider (WP-09, SPEC-040).
	 *
	 * An overlay over the photo stage: the divider is a slider (arrow
	 * keys move it, Home/End jump to the ends) and it can be dragged by
	 * pointer. The parent draws the original on the left of the divider
	 * and the edited photo on the right.
	 */
	import { compareScreen } from '$lib/copy/strings';
	import { clampSplit } from '$lib/compare/math';

	interface Props {
		/** Divider position, 0..100 percent from the left. */
		position: number;
	}

	let { position = $bindable(50) }: Props = $props();

	let track: HTMLDivElement | null = $state(null);

	const rounded = $derived(Math.round(position));

	function setFromClientX(clientX: number): void {
		const rect = track?.getBoundingClientRect();
		if (!rect || rect.width === 0) return;
		position = clampSplit(((clientX - rect.left) / rect.width) * 100);
	}

	function onPointerDown(e: PointerEvent): void {
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		setFromClientX(e.clientX);
	}

	function onPointerMove(e: PointerEvent): void {
		if (e.buttons === 0) return;
		setFromClientX(e.clientX);
	}

	function onKeyDown(e: KeyboardEvent): void {
		const step = e.shiftKey ? 10 : 2;
		if (e.key === 'ArrowLeft') {
			e.preventDefault();
			position = clampSplit(position - step);
		} else if (e.key === 'ArrowRight') {
			e.preventDefault();
			position = clampSplit(position + step);
		} else if (e.key === 'Home') {
			e.preventDefault();
			position = 0;
		} else if (e.key === 'End') {
			e.preventDefault();
			position = 100;
		}
	}
</script>

<div bind:this={track} class="split-track" data-testid="split-track">
	<span class="side-label left">{compareScreen.originalSide}</span>
	<span class="side-label right">{compareScreen.editedSide}</span>
	<div
		class="divider"
		data-testid="split-divider"
		role="slider"
		tabindex="0"
		aria-label={compareScreen.dividerLabel}
		aria-valuemin={0}
		aria-valuemax={100}
		aria-valuenow={rounded}
		aria-valuetext={`${rounded}% ${compareScreen.originalSide.toLowerCase()} shown`}
		title={compareScreen.dividerHint}
		style={`left: ${position}%;`}
		onpointerdown={onPointerDown}
		onpointermove={onPointerMove}
		onkeydown={onKeyDown}
	></div>
</div>

<style>
	.split-track {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
	.side-label {
		position: absolute;
		top: 0.5rem;
		padding: 0.25rem 0.6rem;
		border-radius: 999px;
		background: rgb(0 0 0 / 0.55);
		color: #fff;
		font-size: 0.85rem;
		pointer-events: none;
	}
	.side-label.left {
		left: 0.5rem;
	}
	.side-label.right {
		right: 0.5rem;
	}
	.divider {
		position: absolute;
		top: 0;
		bottom: 0;
		width: 44px;
		margin-left: -22px;
		touch-action: none;
		cursor: ew-resize;
		pointer-events: auto;
	}
	.divider::before {
		content: '';
		position: absolute;
		top: 0;
		bottom: 0;
		left: 50%;
		width: 3px;
		margin-left: -1.5px;
		background: var(--accent);
		border-radius: 2px;
	}
	.divider::after {
		content: '';
		position: absolute;
		top: 50%;
		left: 50%;
		width: 28px;
		height: 28px;
		margin: -14px 0 0 -14px;
		border-radius: 50%;
		background: var(--accent);
	}
	.divider:focus-visible {
		outline: 3px solid var(--accent);
		outline-offset: 2px;
		border-radius: 8px;
	}
	@media (prefers-reduced-motion: reduce) {
		.divider {
			transition: none;
		}
	}
</style>
