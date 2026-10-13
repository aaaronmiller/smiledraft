<script lang="ts">
	/**
	 * Playwright harness for the segment worker (WP-06, SPEC-011/014/220).
	 *
	 * NOT user UI: no nav link points here and it is not part of the app
	 * state machine. It draws a synthetic mouth-like image, runs the full
	 * segment pipeline in the worker, and renders the result as JSON for
	 * tests/e2e/segment.spec.ts to assert on. Synthetic drawing only; no
	 * photos, no uploads, no off-device requests.
	 */
	import { onMount } from 'svelte';
	import { segmentTeeth } from '$lib/segment/client.js';
	import type { SegmentResult } from '$lib/segment/types.js';

	let output = $state('{"status":"running"}');

	onMount(async () => {
		try {
			const bitmap = await drawSyntheticMouth();
			const result: SegmentResult = await segmentTeeth({ bitmap, vision: null });
			output = JSON.stringify({
				status: 'ok',
				source: result.source,
				confidence: result.confidence,
				reviewRequired: result.reviewRequired,
				agreement: result.agreement,
				modelRevision: result.modelRevision,
				provider: result.provider,
				alphaLength: result.alpha.length,
				width: result.width,
				height: result.height,
				teethBox: result.teethBox,
				timings: result.timings
			});
		} catch (error) {
			output = JSON.stringify({
				status: 'error',
				error: error instanceof Error ? error.message : String(error)
			});
		}
	});

	/** Synthetic mouth-like image: skin field, dark mouth, light teeth band. */
	async function drawSyntheticMouth(): Promise<ImageBitmap> {
		const w = 320;
		const h = 240;
		const canvas = document.createElement('canvas');
		canvas.width = w;
		canvas.height = h;
		const ctx = canvas.getContext('2d');
		if (!ctx) throw new Error('selftest: no 2d context');
		ctx.fillStyle = '#c9a189';
		ctx.fillRect(0, 0, w, h);
		// Mouth interior.
		ctx.fillStyle = '#3a1f1a';
		ctx.beginPath();
		ctx.ellipse(w / 2, h / 2 + 10, 90, 45, 0, 0, Math.PI * 2);
		ctx.fill();
		// Teeth band.
		ctx.fillStyle = '#f2ede2';
		ctx.beginPath();
		ctx.ellipse(w / 2, h / 2, 70, 22, 0, 0, Math.PI * 2);
		ctx.fill();
		// Inter-tooth shading lines.
		ctx.strokeStyle = '#cfc8b8';
		ctx.lineWidth = 2;
		for (let i = -3; i <= 3; i++) {
			ctx.beginPath();
			ctx.moveTo(w / 2 + i * 18, h / 2 - 20);
			ctx.lineTo(w / 2 + i * 18, h / 2 + 20);
			ctx.stroke();
		}
		return await createImageBitmap(canvas);
	}
</script>

<pre data-testid="segment-selftest">{output}</pre>
