<svelte:options runes />

<script lang="ts">
import type { Snippet } from 'svelte';
import type { HTMLAttributes } from 'svelte/elements';

let { children, ...rest }: HTMLAttributes<HTMLDivElement> & { children?: Snippet } = $props();
</script>

<div data-testid="forwarded-wrapper" {...rest}>
	{@render children?.()}
</div>
