<script lang="ts">
	import { brand, settings } from '$lib/copy/strings';
	import { step } from '$lib/stores/step';
	import { textSize, toggleTextSize } from '$lib/stores/textsize';
	import { theme, toggleTheme } from '$lib/stores/theme';
	import Stepper from './Stepper.svelte';
</script>

<header class="topbar">
	<div class="brand">
		<svg viewBox="0 0 24 24" aria-hidden="true">
			<path
				d="M4 10c2.5 6 5.5 8.5 8 8.5s5.5-2.5 8-8.5"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
			/>
			<path
				d="M7 13.4c1.7 2 3.4 2.9 5 2.9s3.3-.9 5-2.9"
				fill="none"
				stroke="var(--accent)"
				stroke-width="1.6"
				stroke-linecap="round"
			/>
		</svg>
		<span>{brand}</span>
	</div>

	<Stepper current={$step} />

	<button
		type="button"
		class="iconbtn"
		onclick={toggleTextSize}
		aria-pressed={$textSize === 'large'}
		aria-label={$textSize === 'large' ? settings.textSizeLarge : settings.textSizeNormal}
		title={$textSize === 'large' ? settings.textSizeLarge : settings.textSizeNormal}
	>
		<span aria-hidden="true" style="font-weight: 800; font-size: 1.05rem;">Aa</span>
	</button>

	<button
		type="button"
		class="iconbtn"
		onclick={toggleTheme}
		aria-pressed={$theme === 'light'}
		aria-label={$theme === 'light' ? settings.toggleThemeLight : settings.toggleThemeDark}
		title={$theme === 'light' ? settings.toggleThemeLight : settings.toggleThemeDark}
	>
		{#if $theme === 'dark'}
			<svg
				viewBox="0 0 24 24"
				aria-hidden="true"
				fill="none"
				stroke="currentColor"
				stroke-width="1.8"
				stroke-linecap="round"
			>
				<path d="M20 13.2A8 8 0 1 1 10.8 4 6.4 6.4 0 0 0 20 13.2Z" />
			</svg>
		{:else}
			<svg
				viewBox="0 0 24 24"
				aria-hidden="true"
				fill="none"
				stroke="currentColor"
				stroke-width="1.8"
				stroke-linecap="round"
			>
				<circle cx="12" cy="12" r="4.2" />
				<path
					d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.2 5.2l1.7 1.7M17.1 17.1l1.7 1.7M18.8 5.2l-1.7 1.7M6.9 17.1l-1.7 1.7"
				/>
			</svg>
		{/if}
	</button>
</header>
