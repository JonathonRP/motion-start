/** 
based on framer-motion@11.11.11,
Copyright (c) 2018 Framer B.V.
*/

import type { MotionProps } from '../../motion/types.js';
import { type MotionContext, useMotionContext } from './index.js';
import { getCurrentTreeVariants } from './utils.svelte.js';

export function useCreateMotionContext<Instance>(
	props: () => MotionProps,
	parentContext: MotionContext = useMotionContext()
): () => MotionContext<Instance> {
	const { initial, animate } = $derived(getCurrentTreeVariants(props(), parentContext));
	const motionContext = $derived<MotionContext<Instance>>({ initial, animate });

	return () => motionContext;
}
