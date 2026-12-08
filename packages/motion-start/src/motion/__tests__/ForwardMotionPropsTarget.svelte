<svelte:options runes />

<script lang="ts">
import { onMount, type Snippet } from 'svelte';

interface Props {
	children?: Snippet;
	onreceivedprops?: (props: Record<string, unknown>) => void;
	[key: string]: unknown;
}

let { children, onreceivedprops, ...restProps }: Props = $props();

onMount(() => {
	onreceivedprops?.({ ...restProps });
});
</script>

<div {...restProps} data-has-animate={String('animate' in restProps)} data-has-initial={String('initial' in restProps)}>
	{@render children?.()}
</div>
