<svelte:options runes />

<script lang="ts">
import type { Snippet } from 'svelte';

interface Props {
	onAttachmentKeys?: (keys: symbol[]) => void;
	children?: Snippet;
	[key: string]: unknown;
}

let { onAttachmentKeys, children, ...rest }: Props = $props();

$effect.pre(() => {
	onAttachmentKeys?.(Object.getOwnPropertySymbols(rest));
});
</script>

<div {...rest}>
	{@render children?.()}
</div>
