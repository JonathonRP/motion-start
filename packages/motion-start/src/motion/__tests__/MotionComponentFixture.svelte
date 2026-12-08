<svelte:options runes />

<script lang="ts">
import { m, motion } from '../../index.js';
import ForwardMotionPropsTarget from './ForwardMotionPropsTarget.svelte';

interface Props {
	onfilteredprops?: (props: Record<string, unknown>) => void;
	onforwardedprops?: (props: Record<string, unknown>) => void;
}

let { onfilteredprops, onforwardedprops }: Props = $props();

const FilteredCustom = motion.create(ForwardMotionPropsTarget);
const ForwardedCustom = motion.create(ForwardMotionPropsTarget, { forwardMotionProps: true });

const parentVariants = {
	hidden: { opacity: 0 },
	visible: { opacity: 1 },
};

const childVariants = {
	hidden: { opacity: 0.2 },
	visible: { opacity: 0.9 },
};

let currentVariant = $state<'hidden' | 'visible'>('hidden');
</script>

<button id="toggle-parent-variant" onclick={() => (currentVariant = currentVariant === 'hidden' ? 'visible' : 'hidden')}>
	toggle variant
</button>

<motion.div id="variant-parent" initial="hidden" animate={currentVariant} variants={parentVariants}>
	<motion.div id="sibling-first" variants={childVariants}>first</motion.div>
	<motion.div id="sibling-second" variants={childVariants}>second</motion.div>
	<motion.div id="sibling-third" variants={childVariants}>third</motion.div>
</motion.div>

<FilteredCustom
	id="custom-filtered"
	initial={{ opacity: 0.5 }}
	animate={{ opacity: 1 }}
	onreceivedprops={onfilteredprops}
>
	filtered
</FilteredCustom>

<ForwardedCustom
	id="custom-forwarded"
	initial={{ opacity: 0.5 }}
	animate={{ opacity: 1 }}
	onreceivedprops={onforwardedprops}
>
	forwarded
</ForwardedCustom>

<m.div id="minimal-div" style={{ opacity: 0.75 }}>minimal</m.div>
