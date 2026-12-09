/**
based on motion@12,
Copyright (c) 2018 Framer B.V.
*/

import { extract, type MaybeGetter, watch } from 'runed';
import { onDestroy } from 'svelte';
import type { SpringOptions } from '../animation/types.js';
import { useMotionConfigContext } from '../context/MotionConfigContext.svelte.js';
import type { MotionValue } from './index.js';
import { attachSpring } from './spring-value.js';
import { useMotionValue } from './use-motion-value.svelte.js';
import { isMotionValue } from './utils/is-motion-value.js';

function toNumber(v: string | number) {
	if (typeof v === 'number') return v;
	return Number.parseFloat(v);
}

/**
 * Creates a `MotionValue` that, when `set`, will use a spring animation to animate to its new state.
 *
 * It can either work as a stand-alone `MotionValue` by initialising it with a value, or as a subscriber
 * to another `MotionValue`.
 *
 * @remarks
 *
 * ```jsx
 * const x = useSpring(0, { stiffness: 300 })
 * const y = useSpring(x, { damping: 10 })
 * ```
 *
 * @param source - `MotionValue` or number. If provided a `MotionValue`, when the input `MotionValue` changes, the created `MotionValue` will spring towards that value.
 * @param config - Configuration options for the spring.
 * @returns `MotionValue`
 *
 * @public
 */
export const useSpring = (source: MotionValue | number, config: MaybeGetter<SpringOptions> = {}) => {
	const motionConfig = useMotionConfigContext();
	const initialValue = isMotionValue(source) ? toNumber(source.get()) : source;
	const value = useMotionValue(initialValue);

	let cleanupAttachment: VoidFunction | undefined;

	const detach = () => {
		cleanupAttachment?.();
		cleanupAttachment = undefined;
	};

	watch.pre(
		() => [motionConfig.isStatic, { ...extract(config) }] as const,
		([isStatic, springConfig]) => {
			detach();

			if (isStatic) {
				if (isMotionValue(source)) {
					cleanupAttachment = source.on('change', (v) => value.set(toNumber(v)));
				}
			} else {
				cleanupAttachment = attachSpring(value, source, springConfig);
			}

			return detach;
		}
	);

	onDestroy(detach);

	return value;
};
