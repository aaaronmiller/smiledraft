<script lang="ts">
	/**
	 * Fix tools screen (WP-08): interactive outline correction.
	 *
	 * SPEC-020 (tap-to-add / tap-to-remove), SPEC-021 (add/erase brushes
	 * with adjustable size and softness, zoom and pan), SPEC-022 (every
	 * edit undoable and redoable; restore the automatic outline),
	 * SPEC-023 (drag, add and remove tooth divisions in edge mode).
	 *
	 * Edits commit through the outline store, which re-runs the soft
	 * matte and publishes a new SegmentResult; the live preview below
	 * re-renders through the real WebGL2 renderer on every commit, so
	 * all edits re-run through the renderer.
	 */
	import { onMount, onDestroy } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { get } from 'svelte/store';
	import { photo } from '$lib/stores/photo';
	import { visionResult } from '$lib/stores/vision';
	import { segmentResult } from '$lib/stores/segment';
	import { appState } from '$lib/stores/appState';
	import {
		beginOutlineSession,
		canOutlineRedo,
		canOutlineUndo,
		finishStroke,
		fixStartInEdgeMode,
		outlineActive,
		outlineDivisions,
		outlineKind,
		outlineVersion,
		paintStrokeLive,
		redoOutline,
		restoreAutomaticOutline,
		setOutlineDivisions,
		startStroke,
		tapAdd,
		tapRemove,
		undoOutline,
		workingOutline
	} from '$lib/stores/outline';
	import {
		affineFromProbes,
		bitmapToImageData,
		prepareRenderInputs,
		type Affine2D
	} from '$lib/render/prepare';
	import { Renderer, RendererUnsupportedError } from '$lib/render/renderer';
	import { makeToImage } from '$lib/vision/roi';
	import { invertAffine } from '$lib/segment/run';
	import { fixTools } from '$lib/copy/strings';
	import type { VisionResult } from '$lib/vision/types';

	type Tool = 'tap' | 'brush' | 'pan';

	let canvas: HTMLCanvasElement | null = $state(null);
	let previewCanvas: HTMLCanvasElement | null = $state(null);
	/** Hidden canvas owned by the WebGL2 renderer (never 2D-composited). */
	let renderHidden: HTMLCanvasElement | null = $state(null);
	let tool = $state<Tool>('tap');
	let tapMode = $state<'add' | 'remove'>('add');
	let brushMode = $state<'add' | 'erase'>('add');
	let brushSize = $state(14);
	let brushSoftness = $state(0.4);
	let edgeMode = $state(false);
	let failed = $state<string | null>(null);
	let previewFailed = $state(false);

	// View transform: preview px -> css px.
	let view = $state({ scale: 1, tx: 0, ty: 0 });
	let fitScale = $state(1);
	let imgW = $state(0);
	let imgH = $state(0);
	let segW = $state(0);
	let segH = $state(0);

	let renderer: Renderer | null = null;
	let previewTimer: ReturnType<typeof setTimeout> | null = null;
	let overlay: HTMLCanvasElement | null = null;

	// Stroke / gesture state (not reactive).
	let painting = false;
	let strokePoints: Array<{ x: number; y: number }> = [];
	let panning = false;
	let lastPan: { x: number; y: number } | null = null;
	let pointers = new SvelteMap<number, { x: number; y: number }>();
	let pinchStart: { dist: number; scale: number; mx: number; my: number } | null = null;
	let downAt: { x: number; y: number } | null = null;
	let dragDiv: { arch: 'upper' | 'lower'; index: number } | null = null;
	let drawQueued = false;

	const zoomPct = $derived(Math.round((100 * view.scale) / Math.max(1e-6, fitScale)));
	const canRestore = $derived($outlineKind === 'edited');

	function previewToAnalysis(px: number, py: number): [number, number] {
		return [(px * segW) / Math.max(1, imgW), (py * segH) / Math.max(1, imgH)];
	}

	function screenToPreview(sx: number, sy: number): [number, number] {
		return [(sx - view.tx) / view.scale, (sy - view.ty) / view.scale];
	}

	function cssPoint(e: PointerEvent): [number, number] {
		const rect = (e.target as HTMLElement).getBoundingClientRect();
		return [e.clientX - rect.left, e.clientY - rect.top];
	}

	function fitView(): void {
		if (!canvas || imgW === 0) return;
		const rect = canvas.getBoundingClientRect();
		const dpr = window.devicePixelRatio || 1;
		canvas.width = Math.max(1, Math.round(rect.width * dpr));
		canvas.height = Math.max(1, Math.round(rect.height * dpr));
		fitScale = Math.min(rect.width / imgW, rect.height / imgH);
		view = {
			scale: fitScale,
			tx: (rect.width - imgW * fitScale) / 2,
			ty: (rect.height - imgH * fitScale) / 2
		};
		queueDraw();
	}

	/** Zoom about the canvas centre (toolbar buttons). */
	function zoomStep(factor: number): void {
		if (!canvas) return;
		const rect = canvas.getBoundingClientRect();
		zoomAt(rect.width / 2, rect.height / 2, factor);
	}

	function clampView(): void {
		if (!canvas) return;
		const rect = canvas.getBoundingClientRect();
		const iw = imgW * view.scale;
		const ih = imgH * view.scale;
		let { tx, ty } = view;
		if (iw <= rect.width) tx = (rect.width - iw) / 2;
		else tx = Math.min(0, Math.max(rect.width - iw, tx));
		if (ih <= rect.height) ty = (rect.height - ih) / 2;
		else ty = Math.min(0, Math.max(rect.height - ih, ty));
		view = { scale: view.scale, tx, ty };
	}

	function zoomAt(sx: number, sy: number, factor: number): void {
		const next = Math.min(fitScale * 8, Math.max(fitScale * 0.8, view.scale * factor));
		const k = next / view.scale;
		view = {
			scale: next,
			tx: sx - (sx - view.tx) * k,
			ty: sy - (sy - view.ty) * k
		};
		clampView();
		queueDraw();
	}

	function queueDraw(): void {
		if (drawQueued) return;
		drawQueued = true;
		requestAnimationFrame(() => {
			drawQueued = false;
			draw();
		});
	}

	/** Rebuild the outline overlay bitmap from the working outline. */
	function rebuildOverlay(): void {
		const hard = workingOutline();
		if (!hard || segW === 0) return;
		if (!overlay) overlay = document.createElement('canvas');
		overlay.width = segW;
		overlay.height = segH;
		const ctx = overlay.getContext('2d');
		if (!ctx) return;
		const img = ctx.createImageData(segW, segH);
		const d = img.data;
		for (let y = 0; y < segH; y++) {
			for (let x = 0; x < segW; x++) {
				const i = y * segW + x;
				const on = (hard[i] ?? 0) > 0;
				const edge =
					on &&
					((hard[i - 1] ?? 1) === 0 ||
						(hard[i + 1] ?? 1) === 0 ||
						(hard[i - segW] ?? 1) === 0 ||
						(hard[i + segW] ?? 1) === 0);
				const o = i * 4;
				if (edge) {
					d[o] = 255;
					d[o + 1] = 213;
					d[o + 2] = 74;
					d[o + 3] = 255;
				} else if (on) {
					d[o] = 80;
					d[o + 1] = 200;
					d[o + 2] = 130;
					d[o + 3] = 48;
				}
			}
		}
		ctx.putImageData(img, 0, 0);
	}

	/** ROI-space division anchors mapped to analysis coords. */
	function divisionAnchors(): Array<{
		arch: 'upper' | 'lower';
		index: number;
		u: number;
		x: number;
		yTop: number;
		yBot: number;
	}> {
		const v = get(visionResult);
		if (!v) return [];
		const divs = get(outlineDivisions);
		const upper = divs?.upper ?? v.divisions.upper;
		const lower = divs?.lower ?? v.divisions.lower;
		const toImage = makeToImage(v.roiTransform);
		const gumU = v.arches.gumUpper;
		const gumL = v.arches.gumLower;
		const bite = v.arches.bite;
		const out: Array<{
			arch: 'upper' | 'lower';
			index: number;
			u: number;
			x: number;
			yTop: number;
			yBot: number;
		}> = [];
		const push = (
			arch: 'upper' | 'lower',
			u: number,
			index: number,
			yTopRoi: number,
			yBotRoi: number
		) => {
			const [x, yTop] = toImage(u, yTopRoi);
			const [, yBot] = toImage(u, yBotRoi);
			out.push({ arch, index, u, x, yTop, yBot });
		};
		upper.forEach((u, index) => {
			const yTop = gumU ? gumU.a * u * u + gumU.b * u + gumU.c : 0;
			const yBot = bite
				? bite.a * u * u + bite.b * u + bite.c
				: gumL
					? (yTop + (gumL.a * u * u + gumL.b * u + gumL.c)) / 2
					: yTop + 40;
			push('upper', u, index, yTop, yBot);
		});
		if (v.arches.arches === 'both' && gumL) {
			lower.forEach((u, index) => {
				const yBot = gumL.a * u * u + gumL.b * u + gumL.c;
				const yTop = bite
					? bite.a * u * u + bite.b * u + bite.c
					: gumU
						? (yBot + (gumU.a * u * u + gumU.b * u + gumU.c)) / 2
						: yBot - 40;
				push('lower', u, index, yTop, yBot);
			});
		}
		return out;
	}

	function draw(): void {
		if (!canvas) return;
		const p = get(photo);
		if (!p) return;
		const rect = canvas.getBoundingClientRect();
		const dpr = window.devicePixelRatio || 1;
		if (canvas.width !== Math.round(rect.width * dpr)) fitView();
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.clearRect(0, 0, rect.width, rect.height);
		ctx.fillStyle = '#111';
		ctx.fillRect(0, 0, rect.width, rect.height);
		ctx.setTransform(dpr * view.scale, 0, 0, dpr * view.scale, dpr * view.tx, dpr * view.ty);
		ctx.imageSmoothingEnabled = true;
		ctx.drawImage(p.preview, 0, 0, imgW, imgH);
		if (overlay) {
			ctx.imageSmoothingEnabled = view.scale < fitScale * 2;
			ctx.drawImage(overlay, 0, 0, imgW, imgH);
			ctx.imageSmoothingEnabled = true;
		}
		// Tooth-edge overlay (SPEC-023).
		if (edgeMode) {
			const sx = imgW / Math.max(1, segW);
			const sy = imgH / Math.max(1, segH);
			ctx.strokeStyle = '#ffd54a';
			ctx.lineWidth = 2 / view.scale;
			for (const a of divisionAnchors()) {
				ctx.beginPath();
				ctx.moveTo(a.x * sx, a.yTop * sy);
				ctx.lineTo(a.x * sx, a.yBot * sy);
				ctx.stroke();
				// Handle dot at the top.
				ctx.beginPath();
				ctx.arc(a.x * sx, a.yTop * sy, 8 / view.scale, 0, Math.PI * 2);
				ctx.fillStyle = '#ffd54a';
				ctx.fill();
			}
		}
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
	}

	function schedulePreview(): void {
		if (previewTimer) clearTimeout(previewTimer);
		previewTimer = setTimeout(() => {
			previewTimer = null;
			refreshPreview();
		}, 150);
	}

	/** Re-run the edited outline through the renderer (WP-08 contract). */
	function refreshPreview(): void {
		if (!previewCanvas || !renderHidden) return;
		const p = get(photo);
		const v = get(visionResult);
		const seg = get(segmentResult);
		if (!p || !v || !seg) return;
		try {
			const divs = get(outlineDivisions);
			const vision: VisionResult = divs
				? { ...v, divisions: { ...v.divisions, upper: divs.upper, lower: divs.lower } }
				: v;
			const prepared = prepareRenderInputs(p, vision, seg);
			if (!renderer) {
				renderer = new Renderer(renderHidden);
			}
			renderer.setInputs(prepared.inputs);
			const out = renderer.render({ w: 0, s: 0, g: 0 });
			const ctx = previewCanvas.getContext('2d');
			if (!ctx) return;
			previewCanvas.width = p.preview.width;
			previewCanvas.height = p.preview.height;
			ctx.drawImage(p.preview, 0, 0);
			const roiCanvas = document.createElement('canvas');
			roiCanvas.width = out.image.width;
			roiCanvas.height = out.image.height;
			const rctx = roiCanvas.getContext('2d');
			if (!rctx) return;
			rctx.putImageData(out.image, 0, 0);
			const t: Affine2D = prepared.toPreview;
			ctx.setTransform(t[0], t[1], t[2], t[3], t[4], t[5]);
			ctx.drawImage(roiCanvas, 0, 0);
			ctx.setTransform(1, 0, 0, 1, 0, 0);
			previewFailed = false;
		} catch (e) {
			if (e instanceof RendererUnsupportedError) previewFailed = true;
			else failed = e instanceof Error ? e.message : String(e);
		}
	}

	function commitEdit(): void {
		rebuildOverlay();
		queueDraw();
		schedulePreview();
	}

	function doTap(ax: number, ay: number): void {
		try {
			if (tapMode === 'add') tapAdd(ax, ay);
			else tapRemove(ax, ay);
			commitEdit();
		} catch (e) {
			failed = e instanceof Error ? e.message : String(e);
		}
	}

	function hitDivision(sx: number, sy: number): { arch: 'upper' | 'lower'; index: number } | null {
		const toPreview = imgW / Math.max(1, segW); // analysis px -> preview px
		let best: { arch: 'upper' | 'lower'; index: number } | null = null;
		let bestDist = 16; // css px grab radius
		for (const a of divisionAnchors()) {
			const cssX = a.x * toPreview * view.scale + view.tx;
			const cssTop = a.yTop * toPreview * view.scale + view.ty;
			const cssBot = a.yBot * toPreview * view.scale + view.ty;
			const withinY = sy >= Math.min(cssTop, cssBot) - 16 && sy <= Math.max(cssTop, cssBot) + 16;
			const dist = Math.abs(cssX - sx);
			if (withinY && dist < bestDist) {
				bestDist = dist;
				best = { arch: a.arch, index: a.index };
			}
		}
		return best;
	}

	function addDivisionAt(sx: number, sy: number): void {
		const v = get(visionResult);
		if (!v) return;
		const [px] = screenToPreview(sx, sy);
		const [ax] = previewToAnalysis(px, 0);
		// analysis -> ROI u via the inverse affine.
		const toImage = makeToImage(v.roiTransform);
		const toAnalysis = affineFromProbes((u, vv) => toImage(u, vv));
		const inv = invertAffine(toAnalysis);
		const u = inv[0] * ax + inv[2] * 0 + inv[4];
		const divs = get(outlineDivisions);
		const upper = [...(divs?.upper ?? v.divisions.upper)];
		const lower = [...(divs?.lower ?? v.divisions.lower)];
		// Add to the arch whose band the tap falls in (SPEC-023).
		const [, py] = screenToPreview(sx, sy);
		const [, ay] = previewToAnalysis(px, py);
		const anchors = divisionAnchors();
		const upAnchors = anchors.filter((a) => a.arch === 'upper');
		const loAnchors = anchors.filter((a) => a.arch === 'lower');
		const inBand = (list: typeof anchors): boolean =>
			list.length > 0 &&
			ay >= Math.min(...list.map((a) => a.yTop)) - 12 &&
			ay <= Math.max(...list.map((a) => a.yBot)) + 12;
		const bandCenter = (list: typeof anchors): number =>
			list.length > 0
				? list.reduce((s, a) => s + (a.yTop + a.yBot) / 2, 0) / list.length
				: Infinity;
		const inUpper = inBand(upAnchors);
		const inLower = inBand(loAnchors);
		const target = inUpper
			? upper
			: inLower
				? lower
				: Math.abs(ay - bandCenter(upAnchors)) <= Math.abs(ay - bandCenter(loAnchors))
					? upper
					: lower;
		// Keep ordered and clear of neighbours (2% of mouth width).
		const minGap = v.arches.mouthW * 0.02;
		for (const d of target) if (Math.abs(d - u) < minGap) return;
		target.push(u);
		target.sort((a, b) => a - b);
		setOutlineDivisions({ upper, lower });
		commitEdit();
	}

	function removeDivision(arch: 'upper' | 'lower', index: number): void {
		const v = get(visionResult);
		if (!v) return;
		const divs = get(outlineDivisions);
		const upper = [...(divs?.upper ?? v.divisions.upper)];
		const lower = [...(divs?.lower ?? v.divisions.lower)];
		if (arch === 'upper') upper.splice(index, 1);
		else lower.splice(index, 1);
		setOutlineDivisions({ upper, lower });
		commitEdit();
	}

	function dragDivisionTo(sx: number): void {
		if (!dragDiv) return;
		const v = get(visionResult);
		if (!v) return;
		const [px] = screenToPreview(sx, 0);
		const [ax] = previewToAnalysis(px, 0);
		const toImage = makeToImage(v.roiTransform);
		const toAnalysis = affineFromProbes((u, vv) => toImage(u, vv));
		const inv = invertAffine(toAnalysis);
		let u = inv[0] * ax + inv[4];
		const divs = get(outlineDivisions);
		const upper = [...(divs?.upper ?? v.divisions.upper)];
		const lower = [...(divs?.lower ?? v.divisions.lower)];
		const target = dragDiv.arch === 'upper' ? upper : lower;
		const minGap = v.arches.mouthW * 0.02;
		const prev = target[dragDiv.index - 1] ?? -Infinity;
		const next = target[dragDiv.index + 1] ?? Infinity;
		u = Math.max(prev + minGap, Math.min(next - minGap, u));
		target[dragDiv.index] = u;
		setOutlineDivisions({ upper, lower });
		queueDraw();
	}

	function onPointerDown(e: PointerEvent): void {
		if (!canvas) return;
		canvas.setPointerCapture(e.pointerId);
		const [sx, sy] = cssPoint(e);
		pointers.set(e.pointerId, { x: sx, y: sy });
		if (pointers.size === 2) {
			const [a, b] = [...pointers.values()];
			const dist = Math.hypot(a!.x - b!.x, a!.y - b!.y);
			pinchStart = {
				dist,
				scale: view.scale,
				mx: (a!.x + b!.x) / 2,
				my: (a!.y + b!.y) / 2
			};
			painting = false;
			panning = false;
			return;
		}
		downAt = { x: sx, y: sy };
		if (edgeMode) {
			const hit = hitDivision(sx, sy);
			if (hit) dragDiv = hit;
			return;
		}
		if (tool === 'pan') {
			panning = true;
			lastPan = { x: sx, y: sy };
		} else if (tool === 'brush') {
			const [px, py] = screenToPreview(sx, sy);
			const [ax, ay] = previewToAnalysis(px, py);
			painting = true;
			strokePoints = [{ x: ax, y: ay }];
			startStroke();
			paintStrokeLive(strokePoints, brushSize, brushSoftness, brushMode === 'add' ? 1 : 0);
			queueDraw();
		}
	}

	function onPointerMove(e: PointerEvent): void {
		const [sx, sy] = cssPoint(e);
		if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: sx, y: sy });
		if (pointers.size === 2 && pinchStart) {
			const [a, b] = [...pointers.values()];
			const dist = Math.hypot(a!.x - b!.x, a!.y - b!.y);
			const mx = (a!.x + b!.x) / 2;
			const my = (a!.y + b!.y) / 2;
			const factor = dist / Math.max(1, pinchStart.dist);
			view = {
				scale: Math.min(fitScale * 8, Math.max(fitScale * 0.8, pinchStart.scale * factor)),
				tx: view.tx + (mx - pinchStart.mx),
				ty: view.ty + (my - pinchStart.my)
			};
			clampView();
			queueDraw();
			return;
		}
		if (dragDiv) {
			dragDivisionTo(sx);
			return;
		}
		if (painting) {
			const [px, py] = screenToPreview(sx, sy);
			const [ax, ay] = previewToAnalysis(px, py);
			strokePoints.push({ x: ax, y: ay });
			paintStrokeLive(strokePoints, brushSize, brushSoftness, brushMode === 'add' ? 1 : 0);
			queueDraw();
			return;
		}
		if (panning && lastPan) {
			view = { scale: view.scale, tx: view.tx + (sx - lastPan.x), ty: view.ty + (sy - lastPan.y) };
			lastPan = { x: sx, y: sy };
			clampView();
			queueDraw();
		}
	}

	function onPointerUp(e: PointerEvent): void {
		pointers.delete(e.pointerId);
		if (pointers.size < 2) pinchStart = null;
		const [sx, sy] = cssPoint(e);
		if (dragDiv) {
			dragDiv = null;
			schedulePreview();
			return;
		}
		if (painting) {
			painting = false;
			try {
				finishStroke();
			} catch (err) {
				failed = err instanceof Error ? err.message : String(err);
			}
			commitEdit();
			return;
		}
		if (panning) {
			panning = false;
			lastPan = null;
			return;
		}
		if (edgeMode && downAt) {
			const moved = Math.hypot(sx - downAt.x, sy - downAt.y);
			if (moved < 6) addDivisionAt(sx, sy);
			downAt = null;
			return;
		}
		// Tap tool: a press without drag applies the tap.
		if (tool === 'tap' && downAt) {
			const moved = Math.hypot(sx - downAt.x, sy - downAt.y);
			downAt = null;
			if (moved < 8) {
				const [px, py] = screenToPreview(sx, sy);
				const [ax, ay] = previewToAnalysis(px, py);
				doTap(ax, ay);
			}
		}
		downAt = null;
	}

	function onDoubleClick(e: MouseEvent): void {
		if (!edgeMode || !canvas) return;
		const rect = canvas.getBoundingClientRect();
		const sx = e.clientX - rect.left;
		const sy = e.clientY - rect.top;
		const hit = hitDivision(sx, sy);
		if (hit) removeDivision(hit.arch, hit.index);
	}

	function onWheel(e: WheelEvent): void {
		// Svelte attaches `onwheel` non-passively, so preventDefault stops
		// the page scroll while zooming the outline view.
		e.preventDefault();
		const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
		zoomAt(e.clientX - rect.left, e.clientY - rect.top, e.deltaY < 0 ? 1.15 : 1 / 1.15);
	}

	onMount(() => {
		const p = get(photo);
		const seg = get(segmentResult);
		if (!p || !seg) {
			failed = 'missing input';
			return;
		}
		imgW = p.preview.width;
		imgH = p.preview.height;
		segW = seg.width;
		segH = seg.height;
		if (!get(outlineActive)) {
			try {
				const imageData = bitmapToImageData(p.analysis);
				beginOutlineSession(seg, imageData);
			} catch (e) {
				failed = e instanceof Error ? e.message : String(e);
				return;
			}
		} else {
			const s = get(segmentResult);
			if (s) {
				segW = s.width;
				segH = s.height;
			}
		}
		edgeMode = get(fixStartInEdgeMode);
		fixStartInEdgeMode.set(false);
		rebuildOverlay();
		fitView();
		schedulePreview();
		const unsub = outlineVersion.subscribe(() => {
			rebuildOverlay();
			queueDraw();
		});
		const onResize = () => fitView();
		window.addEventListener('resize', onResize);
		return () => {
			unsub();
			window.removeEventListener('resize', onResize);
			if (previewTimer) clearTimeout(previewTimer);
		};
	});

	onDestroy(() => {
		renderer?.dispose();
		renderer = null;
	});

	function done(): void {
		appState.go('review');
	}
</script>

<section aria-label={fixTools.heading} data-testid="fix-tools-screen">
	<h2>{fixTools.heading}</h2>
	<p>{fixTools.detail}</p>
	{#if failed}
		<p>Something went wrong: {failed}</p>
	{:else}
		<div class="toolbar" role="toolbar" aria-label={fixTools.heading}>
			<div class="seg" role="group" aria-label="Tool">
				<button class:active={tool === 'tap'} onclick={() => (tool = 'tap')}
					>{fixTools.toolTap}</button
				>
				<button class:active={tool === 'brush'} onclick={() => (tool = 'brush')}
					>{fixTools.toolBrush}</button
				>
				<button class:active={tool === 'pan'} onclick={() => (tool = 'pan')}
					>{fixTools.toolPan}</button
				>
			</div>
			{#if tool === 'tap' && !edgeMode}
				<div class="seg" role="group" aria-label="Tap mode">
					<button class:active={tapMode === 'add'} onclick={() => (tapMode = 'add')}
						>{fixTools.tapAdd}</button
					>
					<button class:active={tapMode === 'remove'} onclick={() => (tapMode = 'remove')}
						>{fixTools.tapRemove}</button
					>
				</div>
				<span class="hint">{tapMode === 'add' ? fixTools.tapHintAdd : fixTools.tapHintRemove}</span>
			{/if}
			{#if tool === 'brush' && !edgeMode}
				<div class="seg" role="group" aria-label="Brush mode">
					<button class:active={brushMode === 'add'} onclick={() => (brushMode = 'add')}
						>{fixTools.brushAdd}</button
					>
					<button class:active={brushMode === 'erase'} onclick={() => (brushMode = 'erase')}
						>{fixTools.brushErase}</button
					>
				</div>
				<label>
					{fixTools.brushSize}
					<input type="range" min="4" max="120" step="1" bind:value={brushSize} />
				</label>
				<label>
					{fixTools.brushSoftness}
					<input type="range" min="0" max="1" step="0.05" bind:value={brushSoftness} />
				</label>
			{/if}
			<div class="seg" role="group" aria-label={fixTools.zoomLevel}>
				<button onclick={() => zoomStep(1.25)} aria-label={fixTools.zoomIn}>+</button>
				<button onclick={() => zoomStep(1 / 1.25)} aria-label={fixTools.zoomOut}>−</button>
				<button onclick={fitView}>{fixTools.zoomReset}</button>
				<span data-testid="zoom-level">{zoomPct}%</span>
			</div>
			<button
				class:active={edgeMode}
				data-testid="edge-mode-toggle"
				onclick={() => (edgeMode = !edgeMode)}
			>
				{fixTools.editToothEdges}
			</button>
		</div>
		{#if edgeMode}
			<p class="hint">{fixTools.toothEdgesHint}</p>
		{/if}
		<canvas
			bind:this={canvas}
			data-testid="fix-canvas"
			class="edit-canvas"
			onpointerdown={onPointerDown}
			onpointermove={onPointerMove}
			onpointerup={onPointerUp}
			onpointercancel={onPointerUp}
			ondblclick={onDoubleClick}
			onwheel={onWheel}
			aria-label={fixTools.heading}
		></canvas>
		<canvas bind:this={renderHidden} style="display:none" aria-hidden="true"></canvas>
		<div class="preview-row">
			<h3>{fixTools.previewHeading}</h3>
			{#if previewFailed}
				<p>Preview is unavailable on this device.</p>
			{:else}
				<canvas bind:this={previewCanvas} data-testid="fix-preview" class="preview-canvas"></canvas>
			{/if}
		</div>
		<div class="actions">
			<button onclick={undoOutline} disabled={!$canOutlineUndo}>{fixTools.undo}</button>
			<button onclick={redoOutline} disabled={!$canOutlineRedo}>{fixTools.redo}</button>
			{#if canRestore}
				<button data-testid="restore-automatic" onclick={restoreAutomaticOutline}
					>{fixTools.restoreAutomatic}</button
				>
			{/if}
			<button class="primary" data-testid="fix-done" onclick={done}>{fixTools.done}</button>
		</div>
	{/if}
</section>

<style>
	section {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		padding: 1rem;
		align-items: stretch;
		max-width: 1100px;
		margin: 0 auto;
	}
	h2,
	p {
		margin: 0;
	}
	.toolbar {
		display: flex;
		gap: 0.75rem;
		flex-wrap: wrap;
		align-items: center;
	}
	.seg {
		display: flex;
		border: 1px solid var(--line);
		border-radius: 0.5rem;
		overflow: hidden;
	}
	.seg button {
		border: 0;
		border-radius: 0;
		padding: 0.5rem 0.75rem;
	}
	.seg button + button {
		border-left: 1px solid var(--line);
	}
	.toolbar > span {
		padding: 0 0.25rem;
	}
	button.active {
		background: var(--accent);
		color: var(--on-accent);
	}
	.hint {
		color: var(--text-2);
		font-size: 0.9rem;
	}
	.edit-canvas {
		width: 100%;
		height: 60vh;
		min-height: 320px;
		touch-action: none;
		border: 1px solid var(--line);
		border-radius: 0.5rem;
		cursor: crosshair;
	}
	.preview-row {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	.preview-canvas {
		max-width: 100%;
		height: auto;
		border: 1px solid var(--line);
		border-radius: 0.5rem;
	}
	.actions {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
	}
	.primary {
		margin-left: auto;
	}
</style>
