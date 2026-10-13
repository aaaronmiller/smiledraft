<script lang="ts">
	/** Loading screen (WP-04): shown while ingest decodes the photo. */
	import { loadingScreen } from '$lib/copy/strings';
</script>

<section class="loading-wrap" data-testid="loading-screen" aria-busy="true">
	<div class="loading">
		<div class="spinner" role="status" aria-label={loadingScreen.heading}></div>
		<h1>{loadingScreen.heading}</h1>
		<p>{loadingScreen.detail}</p>
	</div>
</section>

<style>
	.loading-wrap {
		display: flex;
		justify-content: center;
		padding: 64px 16px;
	}
	.loading {
		text-align: center;
		max-width: 420px;
	}
	.loading h1 {
		font-size: 1.4rem;
		margin: 20px 0 8px;
	}
	.loading p {
		color: var(--text-2);
		margin: 0;
	}
	.spinner {
		width: 52px;
		height: 52px;
		margin: 0 auto;
		border-radius: 50%;
		border: 5px solid var(--line);
		border-top-color: var(--accent);
		animation: spin 0.9s linear infinite;
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.spinner {
			animation: none;
			border-top-color: var(--line);
		}
	}
</style>
