/**
based on motion@12,
Copyright (c) 2018 Framer B.V.
*/

import { animateValue, type JSAnimation } from '../animation/animators/JSAnimation.js';
import type { ValueAnimationTransition } from '../animation/types.js';
import { cancelFrame, frame, frameData } from '../frameloop/index.js';
import { isNumericalString } from '../utils/is-numerical-string.js';
import { noop } from '../utils/noop.js';
import { type MotionValue, motionValue } from './index.js';
import { isMotionValue } from './utils/is-motion-value.js';

function asNumber(v: string | number): number {
	return typeof v === 'number' ? v : Number.parseFloat(v);
}

const unitRegex = /^-?(?:\d+(?:\.\d+)?|\.\d+)([^\d.\s]+)$/u;

function parseUnit(v: string | number): string | undefined {
	if (typeof v !== 'string') return undefined;
	const match = unitRegex.exec(v);
	return match ? match[1] : undefined;
}

/**
 * Attaches a passive animation effect to `value` so that calls to `value.set()`
 * animate towards the target using `JSAnimation`, and optionally subscribes to
 * changes on a `source` `MotionValue`.
 *
 * Returns a teardown function that cancels any pending frame callback, stops any
 * active animation, and removes the `source` subscription.
 *
 * @public
 */
export function attachFollow<T extends string | number = number>(
	value: MotionValue<T>,
	source: MotionValue | T,
	options: ValueAnimationTransition = {}
): VoidFunction {
	const initialValue = value.get();
	const isNumericValue = typeof initialValue === 'number';
	const unit = parseUnit(initialValue);
	const isNumericString = typeof initialValue === 'string' && isNumericalString(initialValue);

	let activeAnimation: JSAnimation<string | number> | null = null;
	let latestValue: T = initialValue;
	let latestSetter: (v: T) => void = noop;
	let isDetached = false;

	const { onUpdate, ...animationOptions } = options;

	const stopAnimation = () => {
		cancelFrame(startAnimation);
		if (activeAnimation) {
			activeAnimation.stop();
			activeAnimation = null;
		}
	};

	const startAnimation = () => {
		/**
		 * If the previous animation hasn't had the chance to even render a frame, render it now.
		 */
		const animation = activeAnimation;

		if (animation && animation.time === 0) {
			animation.sample(frameData.delta);
		}

		stopAnimation();

		const current = value.get();
		const targetUnit = parseUnit(latestValue);
		const unitsCompatible = targetUnit === undefined || targetUnit === unit;
		const useNumericKeyframes =
			(isNumericValue || ((unit !== undefined || isNumericString) && unitsCompatible)) &&
			!Number.isNaN(asNumber(current)) &&
			!Number.isNaN(asNumber(latestValue));

		activeAnimation = animateValue({
			keyframes: useNumericKeyframes ? [asNumber(current), asNumber(latestValue)] : [current, latestValue],
			velocity: value.getVelocity(),
			...animationOptions,
			onUpdate: (latest: string | number) => {
				const nextValue = (
					useNumericKeyframes
						? unit !== undefined
							? `${latest}${unit}`
							: isNumericString
								? String(latest)
								: latest
						: latest
				) as T;
				latestSetter(nextValue);
				onUpdate?.(nextValue);
			},
		});
	};

	value.attach((v, set) => {
		if (isDetached) {
			set(v);
			return;
		}

		latestValue = (isNumericValue ? asNumber(v) : v) as T;
		latestSetter = set;

		frame.update(startAnimation);
	}, stopAnimation);

	let removeSourceOnChange: VoidFunction | undefined;
	let removeValueOnDestroy: VoidFunction | undefined;

	const teardown = () => {
		if (isDetached) return;
		isDetached = true;
		stopAnimation();
		removeSourceOnChange?.();
		removeSourceOnChange = undefined;
		removeValueOnDestroy?.();
		removeValueOnDestroy = undefined;
	};

	if (isMotionValue(source)) {
		removeSourceOnChange = source.on('change', (v) => {
			value.set((isNumericValue ? asNumber(v) : v) as T);
		});
		removeValueOnDestroy = value.on('destroy', teardown);
	}

	return teardown;
}

/**
 * Creates a `MotionValue` that animates towards any value it is set to, or follows
 * another `MotionValue` with the provided transition options.
 *
 * @public
 */
export function followValue(
	source: MotionValue<number> | number,
	options?: ValueAnimationTransition
): MotionValue<number>;
export function followValue(
	source: MotionValue<string> | string,
	options?: ValueAnimationTransition
): MotionValue<string>;
export function followValue<T extends string | number>(
	source: MotionValue<T> | T,
	options?: ValueAnimationTransition
): MotionValue<T>;
export function followValue<T extends string | number>(
	source: MotionValue<T> | T,
	options?: ValueAnimationTransition
): MotionValue<T> {
	const initialValue = isMotionValue(source) ? source.get() : source;
	const value = motionValue(initialValue);
	attachFollow(value, source, options);
	return value;
}
