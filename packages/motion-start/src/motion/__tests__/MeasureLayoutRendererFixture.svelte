<svelte:options runes />

<script lang="ts">
import { createRendererMotionComponent } from '../index.svelte.js';
import type { MotionProps } from '../types.js';
import { makeUseVisualState } from '../utils/use-visual-state.svelte.js';

interface Props {
	onmount: () => void;
	ondestroy: () => void;
	onmeasureinit?: () => void;
	onrenderinit?: () => void;
}

let { onmount, ondestroy, onmeasureinit, onrenderinit }: Props = $props();
let enabled = $state(true);
let value = $state(0);

const useVisualState = makeUseVisualState<HTMLElement, Record<string, unknown>>({
	scrapeMotionValuesFromProps: () => ({}),
	createRenderState: () => ({}),
});

const ProbeMeasureMotion = createRendererMotionComponent<
	MotionProps & { onmount?: () => void; ondestroy?: () => void; oninit?: () => void },
	HTMLElement,
	Record<string, unknown>
>({
	useVisualState,
	useRender: (() => {
		onrenderinit?.();
		return null;
	}) as never,
	Component: 'div',
});
</script>

<button onclick={() => (enabled = !enabled)}>toggle</button>
<button onclick={() => value++}>update</button>

<ProbeMeasureMotion
	layout={enabled}
	custom={value}
	{onmount}
	{ondestroy}
	oninit={onmeasureinit}
/>
