<script lang="ts">
	/**
	 * CameraView (WP-11): live camera capture.
	 *
	 * SPEC-003: front-facing camera by default with a visible framing
	 * guide. SPEC-004: one plain-language guidance instruction at a time
	 * from WP-05's quality gates, sampled from the live stream, plus a
	 * ready state. SPEC-005: three-second auto countdown when all
	 * conditions hold; the manual shutter always works. SPEC-006: the
	 * preview mirrors on the front camera; the stored still is unmirrored.
	 * SPEC-008: denied or missing camera shows how to enable it and
	 * offers the upload path. The stream never leaves the device
	 * (SPEC-220): guidance runs locally on sampled frames.
	 */
	import { onDestroy, onMount, tick } from 'svelte';
	import { cameraView } from '$lib/copy/strings';
	import { appState } from '$lib/stores/appState';
	import { acceptPhoto } from '$lib/ingest/actions';
	import { CameraError, queryCameraPermission, requestCamera } from '$lib/capture/camera';
	import type { CameraHandle, CapturePhase, GuidanceResult } from '$lib/capture/types';
	import { metricsToFlags, sampleMetrics, SAMPLE_WIDTH } from '$lib/capture/metrics';
	import { evaluateGuidance } from '$lib/capture/guidance';
	import { detectFrameGates } from '$lib/capture/faceLive';
	import { captureStill } from '$lib/capture/still';
	import { Countdown } from '$lib/capture/countdown';
	import type { QualityGate } from '$lib/vision/types';

	let { onUploadInstead }: { onUploadInstead: () => void } = $props();

	let phase = $state<CapturePhase>('checking');
	/** Last camera failure code, for diagnosis and tests. */
	let failure = $state<string | null>(null);
	let handle = $state<CameraHandle | null>(null);
	let video = $state<HTMLVideoElement | null>(null);
	let guidance = $state<GuidanceResult | null>(null);
	let autoCapture = $state(true);
	let countdownLeft = $state<number | null>(null);
	let taking = $state(false);

	const countdown = new Countdown();
	let sampler: ReturnType<typeof setInterval> | null = null;
	let sampleCanvas: HTMLCanvasElement | null = null;
	let previousLuma: Float32Array | null = null;
	let lastFaceCheck = 0;
	let faceGatesCache: QualityGate[] | null = null;
	let faceProbeDone = false;
	let mounted = true;

	const frontCamera = $derived(handle?.frontCamera ?? false);
	const showViewfinder = $derived(phase === 'starting' || phase === 'live');
	const isStarting = $derived(phase === 'starting');

	function cleanup(): void {
		if (sampler !== null) {
			clearInterval(sampler);
			sampler = null;
		}
		countdown.cancel();
		countdownLeft = null;
		handle?.stop();
		handle = null;
		previousLuma = null;
		faceGatesCache = null;
		faceProbeDone = false;
	}

	async function sampleFrame(): Promise<void> {
		const el = video;
		if (!el || el.readyState < 2 || taking) return;
		if (!sampleCanvas) sampleCanvas = document.createElement('canvas');
		const vw = el.videoWidth;
		const vh = el.videoHeight;
		if (!vw || !vh) return;
		const w = SAMPLE_WIDTH;
		const h = Math.max(1, Math.round((SAMPLE_WIDTH * vh) / vw));
		sampleCanvas.width = w;
		sampleCanvas.height = h;
		const ctx = sampleCanvas.getContext('2d', { willReadFrequently: true });
		if (!ctx) return;
		ctx.drawImage(el, 0, 0, w, h);
		let image: ImageData;
		try {
			image = ctx.getImageData(0, 0, w, h);
		} catch {
			return;
		}
		const metrics = sampleMetrics(image, previousLuma);
		previousLuma = Float32Array.from(
			{ length: w * h },
			(_, i) =>
				0.299 * image.data[i * 4]! + 0.587 * image.data[i * 4 + 1]! + 0.114 * image.data[i * 4 + 2]!
		);

		// The face check is heavier, so it runs at most every two seconds
		// and only when the detector weights are present (faceLive caches
		// the availability probe). Between runs the last result stands.
		const now = Date.now();
		if (now - lastFaceCheck > 2000) {
			lastFaceCheck = now;
			try {
				faceGatesCache = await detectFrameGates(sampleCanvas);
				faceProbeDone = true;
			} catch {
				// Keep the last good reading; a failed check is not data.
			}
			if (!mounted) return;
		}
		const flags = metricsToFlags(metrics);
		const next = evaluateGuidance({ faceGates: faceProbeDone ? faceGatesCache : null, ...flags });
		guidance = next;

		if (countdown.running && !next.ready) {
			countdown.cancel();
			countdownLeft = null;
		} else if (!countdown.running && !taking && next.ready && next.faceChecked && autoCapture) {
			countdown.start(
				(left) => {
					countdownLeft = left;
				},
				() => {
					countdownLeft = null;
					void takePhoto();
				}
			);
		}
	}

	function startSampler(): void {
		if (sampler !== null) return;
		lastFaceCheck = 0;
		sampler = setInterval(() => {
			void sampleFrame();
		}, 600);
		void sampleFrame();
	}

	async function startCamera(): Promise<void> {
		if (!mounted) return;
		phase = 'starting';
		guidance = null;
		// Let the viewfinder (and its video element) render before
		// attaching the stream.
		await tick();
		try {
			const acquired = await requestCamera();
			if (!mounted) {
				acquired.stop();
				return;
			}
			handle = acquired;
			const el = video;
			if (!el) throw new CameraError('unknown', 'video element missing');
			el.srcObject = acquired.stream;
			await el.play();
			if (!mounted) {
				cleanup();
				return;
			}
			phase = 'live';
			startSampler();
		} catch (error) {
			cleanup();
			const code = error instanceof CameraError ? error.failure : 'unknown';
			failure = error instanceof Error ? `${code}: ${error.message}` : code;
			if (code === 'permission-denied') phase = 'denied';
			else if (code === 'no-camera' || code === 'not-supported') phase = 'no-camera';
			else phase = 'failed';
		}
	}

	async function begin(): Promise<void> {
		cleanup();
		if (!navigator.mediaDevices?.getUserMedia) {
			phase = 'no-camera';
			return;
		}
		const permission = await queryCameraPermission();
		if (!mounted) return;
		if (permission === 'denied') phase = 'denied';
		else if (permission === 'granted') await startCamera();
		else phase = 'prompt';
	}

	async function takePhoto(): Promise<void> {
		const el = video;
		if (!el || phase !== 'live' || taking) return;
		taking = true;
		countdown.cancel();
		countdownLeft = null;
		if (sampler !== null) {
			clearInterval(sampler);
			sampler = null;
		}
		try {
			// SPEC-006: mirrorPreview reverses the preview mirror so the
			// stored still is unmirrored.
			const file = await captureStill(el, { mirrorPreview: frontCamera });
			const wasFront = frontCamera;
			cleanup();
			await acceptPhoto(file, 'camera', { frontCamera: wasFront });
		} catch {
			taking = false;
			phase = 'failed';
		}
	}

	function cancelCountdown(): void {
		countdown.cancel();
		countdownLeft = null;
	}

	function goBack(): void {
		cleanup();
		appState.go('start');
	}

	onMount(() => {
		mounted = true;
		void begin();
	});

	onDestroy(() => {
		mounted = false;
		cleanup();
	});
</script>

<section class="camera-wrap" data-testid="camera-view" data-phase={phase} data-failure={failure}>
	{#if phase === 'checking'}
		<div class="camera-status">
			<p>{cameraView.starting}</p>
		</div>
	{:else if phase === 'prompt'}
		<div class="camera-status">
			<h1>{cameraView.promptTitle}</h1>
			<p>{cameraView.promptDetail}</p>
			<div class="actions">
				<button type="button" class="btn primary" onclick={() => void startCamera()}>
					{cameraView.enableCamera}
				</button>
				<button type="button" class="btn" onclick={goBack}>{cameraView.back}</button>
			</div>
		</div>
	{:else if phase === 'denied' || phase === 'no-camera' || phase === 'failed'}
		<div class="camera-status">
			<h1>
				{#if phase === 'denied'}{cameraView.deniedTitle}
				{:else if phase === 'no-camera'}{cameraView.noCameraTitle}
				{:else}{cameraView.failedTitle}{/if}
			</h1>
			<p>
				{#if phase === 'denied'}{cameraView.deniedDetail}
				{:else if phase === 'no-camera'}{cameraView.noCameraDetail}
				{:else}{cameraView.failedDetail}{/if}
			</p>
			<div class="actions">
				<button type="button" class="btn primary" onclick={onUploadInstead}>
					{cameraView.uploadInstead}
				</button>
				<button type="button" class="btn" onclick={() => void begin()}>
					{cameraView.tryAgain}
				</button>
				<button type="button" class="btn" onclick={goBack}>{cameraView.back}</button>
			</div>
		</div>
	{:else if showViewfinder}
		<div class="viewfinder">
			<video
				bind:this={video}
				class:mirrored={frontCamera}
				data-testid="camera-video"
				aria-label={cameraView.videoLabel}
				playsinline
				muted
				autoplay
			></video>
			<svg
				class="guide"
				data-testid="framing-guide"
				viewBox="0 0 100 100"
				preserveAspectRatio="none"
				aria-hidden="true"
			>
				<ellipse cx="50" cy="50" rx="30" ry="38" />
			</svg>
			<span class="sr">{cameraView.framingGuideLabel}</span>
			{#if phase === 'live' && countdownLeft !== null}
				<div class="countdown" data-testid="countdown" role="status">
					<span class="count">{countdownLeft}</span>
					<button type="button" class="btn" onclick={cancelCountdown}>
						{cameraView.cancelCountdown}
					</button>
				</div>
			{/if}
		</div>
		{#if isStarting}
			<p class="guidance" data-testid="capture-guidance">{cameraView.starting}</p>
		{:else}
			<p
				class="guidance"
				class:ready={guidance?.ready}
				data-testid="capture-guidance"
				aria-live="polite"
			>
				{guidance?.instruction ?? cameraView.starting}
			</p>
			<div class="actions">
				<button
					type="button"
					class="btn primary shutter"
					data-testid="shutter"
					onclick={() => void takePhoto()}
					disabled={taking}
				>
					{cameraView.shutter}
				</button>
				<label class="auto">
					<input type="checkbox" bind:checked={autoCapture} />
					<span>{cameraView.autoCapture}</span>
				</label>
				<button type="button" class="btn" onclick={goBack}>{cameraView.back}</button>
			</div>
			<p class="hint">{cameraView.autoCaptureHint}</p>
		{/if}
	{/if}
</section>

<style>
	.camera-wrap {
		display: flex;
		flex-direction: column;
		align-items: center;
		padding: 24px 16px;
		width: 100%;
		max-width: 640px;
		margin: 0 auto;
	}
	.camera-status {
		text-align: center;
		max-width: 520px;
	}
	.camera-status h1 {
		font-size: 1.6rem;
		margin: 0 0 8px;
	}
	.camera-status p {
		color: var(--text-2);
		margin: 0 0 20px;
	}
	.viewfinder {
		position: relative;
		width: 100%;
		aspect-ratio: 4 / 3;
		background: #000;
		border-radius: var(--radius-panel);
		overflow: hidden;
	}
	.viewfinder video {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}
	.viewfinder video.mirrored {
		transform: scaleX(-1);
	}
	.guide {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
	}
	.guide ellipse {
		fill: none;
		stroke: var(--accent);
		stroke-width: 1.2;
		stroke-dasharray: 4 3;
		opacity: 0.9;
	}
	.countdown {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 16px;
		background: rgb(0 0 0 / 0.45);
	}
	.count {
		font-size: 4rem;
		font-weight: 700;
		color: #fff;
	}
	.guidance {
		margin: 16px 0 4px;
		font-size: 1.05rem;
		color: var(--text-2);
		text-align: center;
		min-height: 1.6em;
	}
	.guidance.ready {
		color: var(--accent);
		font-weight: 600;
	}
	.actions {
		display: flex;
		gap: 12px;
		justify-content: center;
		align-items: center;
		flex-wrap: wrap;
		margin-top: 12px;
	}
	.shutter {
		min-width: 160px;
	}
	.auto {
		display: flex;
		align-items: center;
		gap: 8px;
		color: var(--text-2);
		cursor: pointer;
	}
	.auto input {
		width: 20px;
		height: 20px;
		accent-color: var(--accent);
	}
	.hint {
		margin: 8px 0 0;
		font-size: 0.85rem;
		color: var(--text-2);
		text-align: center;
	}
</style>
