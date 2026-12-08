<svelte:options runes />

<script lang="ts">
import { motion } from '../../../index.js';
import type { Ref } from '../../../utils/safe-react-types.js';
import ListenerAttachmentTarget from './ListenerAttachmentTarget.svelte';

const MotionTarget = motion.create(ListenerAttachmentTarget);

interface Props {
	label?: string;
	elementRef?: Ref<HTMLDivElement>;
	onAttachmentKeys?: (keys: symbol[]) => void;
	useCustomComponent?: boolean;
}

let {
	label = 'initial',
	elementRef = undefined,
	onAttachmentKeys = undefined,
	useCustomComponent = false,
}: Props = $props();
</script>

{#if useCustomComponent}
	<MotionTarget id="listener-target" data-label={label} ref={elementRef} {onAttachmentKeys}>
		{label}
	</MotionTarget>
{:else}
	<motion.div id="listener-target" data-label={label} ref={elementRef}>
		{label}
	</motion.div>
{/if}
