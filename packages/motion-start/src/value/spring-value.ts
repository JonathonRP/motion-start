/**
based on motion@12,
Copyright (c) 2018 Framer B.V.
*/

import type { SpringOptions, ValueAnimationTransition } from '../animation/types.js';
import { attachFollow, followValue } from './follow-value.js';
import type { MotionValue } from './index.js';

const defaultSpringOptions: ValueAnimationTransition = {
	type: 'spring',
	restDelta: 0.001,
	restSpeed: 0.01,
};

/**
 * Attaches a spring passive effect to `value` so calls to `value.set()` animate
 * with spring physics, and optionally follows a `source` `MotionValue`.
 *
 * @public
 */
export function attachSpring<T extends string | number = number>(
	value: MotionValue<T>,
	source: MotionValue | T,
	options: SpringOptions = {}
): VoidFunction {
	return attachFollow(value, source, {
		...defaultSpringOptions,
		...options,
	});
}

/**
 * Creates a `MotionValue` that springs towards any value it is set to, or follows
 * another `MotionValue` with spring physics.
 *
 * @public
 */
export function springValue(source: MotionValue<number> | number, options?: SpringOptions): MotionValue<number>;
export function springValue(source: MotionValue<string> | string, options?: SpringOptions): MotionValue<string>;
export function springValue<T extends string | number>(
	source: MotionValue<T> | T,
	options?: SpringOptions
): MotionValue<T>;
export function springValue<T extends string | number>(
	source: MotionValue<T> | T,
	options: SpringOptions = {}
): MotionValue<T> {
	return followValue(source, {
		...defaultSpringOptions,
		...options,
	});
}
