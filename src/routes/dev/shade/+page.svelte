<script lang="ts">
	import { onMount } from 'svelte';
	import { get } from 'svelte/store';
	import ShadePanel from '$lib/components/ShadePanel.svelte';
	import { labToSrgb } from '$lib/shade/color';
	import { tabByName } from '$lib/shade/libraries';
	import { BUNDLED_LIBRARIES } from '$lib/shade/libraries';
	import { photo } from '$lib/stores/photo';
	import {
		activeLibrary,
		allLibraries,
		resetShade,
		setShadeLibrary,
		setTargetTab,
		shadeReadout,
		shadeShift,
		shadeState,
		teethStats
	} from '$lib/stores/shade';

	/**
	 * Dev-only shade bench (WP-13). Synthetic teeth statistics and a
	 * synthetic photo (neutral grey card + A2-coloured tab on a plain
	 * background) drive the real ShadePanel, so the Playwright shade
	 * specs can exercise SPEC-070/071/072/073/075 without a real photo.
	 * Kept out of the product flow: no route in the app links here.
	 */

	let ready = $state(false);
	let error = $state<string | null>(null);

	/** Synthetic photo layout, in bitmap units (400x300). */
	const CARD_RECT = { x: 40, y: 40, w: 120, h: 120 };
	const TAB_RECT = { x: 220, y: 40, w: 120, h: 120 };

	onMount(async () => {
		try {
			teethStats.set({ lMean: 74, aMean: 1.2, bMean: 18, lMax: 82 });
			const canvas = document.createElement('canvas');
			canvas.width = 400;
			canvas.height = 300;
			const ctx = canvas.getContext('2d');
			if (!ctx) throw new Error('no 2d context');
			// Background.
			ctx.fillStyle = 'rgb(190, 150, 130)';
			ctx.fillRect(0, 0, 400, 300);
			// Neutral 18% grey card (L* 49.5 -> sRGB ~118).
			ctx.fillStyle = 'rgb(118, 118, 118)';
			ctx.fillRect(CARD_RECT.x, CARD_RECT.y, CARD_RECT.w, CARD_RECT.h);
			// A2-coloured shade tab.
			const a2 = tabByName(BUNDLED_LIBRARIES[0]!, 'A2')!;
			const c = labToSrgb(a2.lab);
			ctx.fillStyle = `rgb(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)})`;
			ctx.fillRect(TAB_RECT.x, TAB_RECT.y, TAB_RECT.w, TAB_RECT.h);
			const bitmap = await createImageBitmap(canvas);
			photo.set({
				id: 'dev-shade-photo',
				schema: 1,
				createdAt: Date.now(),
				source: 'upload',
				format: 'png',
				width: 400,
				height: 300,
				original: new Blob(),
				upright: bitmap,
				analysis: bitmap,
				preview: bitmap,
				mirrored: false,
				colorSpace: 'srgb',
				workingScale: 1,
				exifOrientation: 1
			});
			ready = true;
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
			return;
		}

		// Playwright hooks (window.__shade).
		const hooks = {
			get ready() {
				return ready;
			},
			get error() {
				return error;
			},
			libraryIds(): string[] {
				return get(allLibraries).map((l) => l.id);
			},
			libraryNames(): string[] {
				return get(allLibraries).map((l) => l.name);
			},
			setLibrary(id: string): void {
				setShadeLibrary(id);
			},
			setTarget(name: string): void {
				setTargetTab(name);
			},
			activeLibraryName(): string | null {
				return get(activeLibrary)?.name ?? null;
			},
			readout(): unknown {
				return get(shadeReadout);
			},
			shift(): unknown {
				return get(shadeShift);
			},
			targetTab(): string | null {
				return get(shadeState).targetTab;
			},
			greyCardSet(): boolean {
				return get(shadeState).greyCard !== null;
			},
			referenceTab(): string | null {
				return get(shadeState).referenceTab?.name ?? null;
			},
			reset(): void {
				resetShade();
				teethStats.set({ lMean: 74, aMean: 1.2, bMean: 18, lMax: 82 });
			},
			cardRect(): { x: number; y: number; w: number; h: number } {
				return { ...CARD_RECT };
			},
			tabRect(): { x: number; y: number; w: number; h: number } {
				return { ...TAB_RECT };
			}
		};
		(window as unknown as { __shade: typeof hooks }).__shade = hooks;
	});
</script>

<svelte:head>
	<title>Shade test bench | SmileDraft</title>
</svelte:head>

<section class="panel" aria-label="Shade test bench">
	<h2>Shade test bench</h2>
	{#if error}
		<p data-testid="shade-error">Failed: {error}</p>
	{:else if !ready}
		<p>Starting…</p>
	{:else}
		<p data-testid="shade-ready">Ready.</p>
		<ShadePanel />
	{/if}
</section>

<style>
	.panel {
		max-width: 720px;
		margin: 32px auto;
		padding: 16px;
	}
</style>
