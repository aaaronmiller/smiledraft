<script lang="ts">
	import { goodPhotoTips, startScreen } from '$lib/copy/strings';
	import StorageSection from '$lib/components/StorageSection.svelte';

	let {
		onChoosePhoto,
		onUseCamera
	}: {
		onChoosePhoto: () => void;
		onUseCamera: () => void;
	} = $props();
</script>

<section class="start-wrap">
	<div class="start">
		<h1>{startScreen.heading}</h1>
		<p>{startScreen.purpose}</p>
		<p class="privacy">
			<svg viewBox="0 0 24 24" aria-hidden="true">
				<path
					d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6z"
					fill="none"
					stroke="currentColor"
					stroke-width="1.8"
					stroke-linejoin="round"
				/>
				<path
					d="m9 12 2 2 4-4"
					fill="none"
					stroke="currentColor"
					stroke-width="1.8"
					stroke-linecap="round"
					stroke-linejoin="round"
				/>
			</svg>
			<span>{startScreen.privacy}</span>
		</p>
		<div class="actions">
			<button type="button" class="btn primary" onclick={onChoosePhoto}>
				<svg viewBox="0 0 24 24" aria-hidden="true" width="22" height="22">
					<rect
						x="3"
						y="5"
						width="18"
						height="14"
						rx="2"
						fill="none"
						stroke="currentColor"
						stroke-width="1.8"
					/>
					<circle cx="9" cy="10" r="1.8" fill="currentColor" />
					<path
						d="m4 17 5-5 4 4 3-3 4 4"
						fill="none"
						stroke="currentColor"
						stroke-width="1.8"
						stroke-linejoin="round"
					/>
				</svg>
				{startScreen.choosePhoto}
			</button>
			<button type="button" class="btn" onclick={onUseCamera}>
				<svg viewBox="0 0 24 24" aria-hidden="true" width="22" height="22">
					<path
						d="M4 8h3l2-2.5h6L17 8h3v11H4z"
						fill="none"
						stroke="currentColor"
						stroke-width="1.8"
						stroke-linejoin="round"
					/>
					<circle cx="12" cy="13" r="3.5" fill="none" stroke="currentColor" stroke-width="1.8" />
				</svg>
				{startScreen.useCamera}
			</button>
		</div>
		<ul class="tips" aria-label={startScreen.goodPhotoTitle}>
			{#each goodPhotoTips as tip (tip.title)}
				<li>
					<svg viewBox="0 0 24 24" aria-hidden="true">
						<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8" />
						<path
							d="m8.5 12.5 2.5 2.5 4.5-5"
							fill="none"
							stroke="currentColor"
							stroke-width="1.8"
							stroke-linecap="round"
							stroke-linejoin="round"
						/>
					</svg>
					<div>
						<strong>{tip.title}</strong>
						<span>{tip.detail}</span>
					</div>
				</li>
			{/each}
		</ul>
		<StorageSection />
	</div>
</section>
