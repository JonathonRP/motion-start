<svelte:options runes />

<script lang="ts">
import { motion } from '../../index.js';
import ForwardMotionPropsTarget from './ForwardMotionPropsTarget.svelte';

const FilteredCustom = motion.create(ForwardMotionPropsTarget);
const ForwardedCustom = motion.create(ForwardMotionPropsTarget, { forwardMotionProps: true });

const parentVariants = {
	hidden: { opacity: 0.1 },
	visible: { opacity: 1 },
};

const childVariants = {
	hidden: { opacity: 0.25 },
	visible: { opacity: 0.9 },
};
</script>

<motion.div data-testid="ssr-variant-parent" initial="hidden" animate="visible" variants={parentVariants}>
	<motion.div data-testid="ssr-sibling-1" variants={childVariants}>one</motion.div>
	<motion.div data-testid="ssr-sibling-2" variants={childVariants}>two</motion.div>
</motion.div>

<motion.div
	appear
	data-testid="ssr-appear-a"
	initial={{ opacity: 0 }}
	animate={{ opacity: 1 }}
	transition={{ type: 'tween', duration: 0.3 }}
>
	a
</motion.div>

<motion.div
	appear
	data-testid="ssr-appear-b"
	initial={{ opacity: 0 }}
	animate={{ opacity: 1 }}
	transition={{ type: 'tween', duration: 0.3 }}
>
	b
</motion.div>

<FilteredCustom data-testid="ssr-custom-filtered" initial={{ opacity: 0.5 }} animate={{ opacity: 1 }} />
<ForwardedCustom data-testid="ssr-custom-forwarded" initial={{ opacity: 0.5 }} animate={{ opacity: 1 }} />
