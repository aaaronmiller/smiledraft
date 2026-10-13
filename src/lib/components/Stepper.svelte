<script lang="ts">
	import { stepper } from '$lib/copy/strings';

	type Step = 'photo' | 'adjust' | 'save';

	interface Props {
		current: Step;
	}

	let { current }: Props = $props();

	const order: Step[] = ['photo', 'adjust', 'save'];
	const labels: Record<Step, string> = {
		photo: stepper.photo,
		adjust: stepper.adjust,
		save: stepper.save
	};
</script>

<ol class="steps" aria-label="Steps">
	{#each order as step, i (step)}
		<li>
			<button
				type="button"
				aria-current={step === current ? 'step' : undefined}
				disabled={step !== current}
			>
				<span class="n" aria-hidden="true">{i + 1}</span>
				<span class="label">{labels[step]}</span>
			</button>
		</li>
	{/each}
</ol>
