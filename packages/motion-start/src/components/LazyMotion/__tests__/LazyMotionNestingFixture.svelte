<script lang="ts">
import type { ReducedMotionConfig } from '../../../context/MotionConfigContext.svelte.js';
import type { FeatureBundle, LazyFeatureBundle } from '../../../motion/features/types.js';
import { motion } from '../../../render/components/motion/proxy.js';
import type { Transition } from '../../../types.js';
import MotionConfig from '../../MotionConfig/MotionConfig.svelte';
import LazyMotion from '../LazyMotion.svelte';
import LazyMotionConsumer from './LazyMotionConsumer.svelte';

interface Props {
	order: 'config-then-lazy' | 'lazy-then-config';
	features: FeatureBundle | LazyFeatureBundle;
	strict?: boolean;
	transition?: Transition;
	reducedMotion?: ReducedMotionConfig;
	renderMotion?: boolean;
}

let { order, features, strict = false, transition, reducedMotion, renderMotion = false }: Props = $props();
</script>

{#if order === 'config-then-lazy'}
	<MotionConfig {transition} {reducedMotion}>
		<LazyMotion {features} {strict}>
			<LazyMotionConsumer />
			{#if renderMotion}
				<motion.div />
			{/if}
		</LazyMotion>
	</MotionConfig>
{:else}
	<LazyMotion {features} {strict}>
		<MotionConfig {transition} {reducedMotion}>
			<LazyMotionConsumer />
			{#if renderMotion}
				<motion.div />
			{/if}
		</MotionConfig>
	</LazyMotion>
{/if}
