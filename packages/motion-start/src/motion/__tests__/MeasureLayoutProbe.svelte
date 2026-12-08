<svelte:options runes />

<script lang="ts">
import { onDestroy, onMount, untrack } from 'svelte';

interface Props {
	onmount?: () => void;
	ondestroy?: () => void;
	oninit?: () => void;
	custom?: unknown;
}

let { onmount, ondestroy, oninit }: Props = $props();

untrack(() => oninit?.());
onMount(() => onmount?.());
onDestroy(() => ondestroy?.());
</script>
