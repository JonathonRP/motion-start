/**
based on motion@12,
Copyright (c) 2018 Framer B.V.
*/

import { anticipate } from '../../../easing/anticipate.js';
import { backInOut } from '../../../easing/back.js';
import { circInOut } from '../../../easing/circ.js';
import type { EasingDefinition } from '../../../easing/types.js';
import { createGeneratorEasing } from '../../../easing/utils/create-generator-easing.js';
import { camelToDash } from '../../../render/dom/utils/camel-to-dash.js';
import type { ResolvedKeyframes } from '../../../render/utils/KeyframesResolver.js';
import { millisecondsToSeconds, secondsToMilliseconds } from '../../../utils/time-conversion.js';
import type { MotionValue } from '../../../value/index.js';
import { spring } from '../../generators/spring/index.js';
import { isGenerator } from '../../generators/utils/is-generator.js';
import type { ValueAnimationOptions, ValueAnimationOptionsWithRenderContext } from '../../types.js';
import { JSAnimation } from '../JSAnimation.js';
import { isWaapiSupportedEasing } from './easing.js';
import { startWaapiAnimation } from './index.js';
import { NativeAnimation } from './NativeAnimation.js';
import { getFinalKeyframe } from './utils/get-final-keyframe.js';
import { hasBrowserOnlyColors } from './utils/is-browser-color.js';
import { setStyle } from './utils/style.js';
import { supportsLinearEasing } from './utils/supports-linear-easing.js';

/**
 * 10ms is chosen here as it strikes a balance between smooth
 * results (more than one keyframe per frame at 60fps) and
 * keyframe quantity.
 */
const sampleDelta = 10; // ms

/**
 * Implement a practical max duration for keyframe generation
 * to prevent infinite loops.
 */
const maxDuration = 20_000;

const unsupportedEasingFunctions = {
	anticipate,
	backInOut,
	circInOut,
};

function isUnsupportedEase(key: string): key is keyof typeof unsupportedEasingFunctions {
	return key in unsupportedEasingFunctions;
}

/**
 * Check if an animation can run natively via WAAPI or requires pregenerated keyframes.
 * WAAPI doesn't support spring or function easings without linear() so we pregenerate
 * these via JSAnimation before handing off to WAAPI.
 */
function requiresPregeneratedKeyframes<T extends string | number>(options: ValueAnimationOptions<T>) {
	return isGenerator(options.type) || options.type === 'spring' || !isWaapiSupportedEasing(options.ease);
}

function pregenerateKeyframes<T extends string | number>(
	keyframes: ResolvedKeyframes<T>,
	options: ValueAnimationOptions<T>
) {
	/**
	 * Create a renderless JS animation to pregenerate keyframes.
	 * We sample this at regular intervals to generate keyframes that we then
	 * linearly interpolate between.
	 */
	const sampleAnimation = new JSAnimation({
		...options,
		keyframes,
		repeat: 0,
		delay: 0,
		autoplay: false,
		isGenerator: true,
	});

	let state = { done: false, value: keyframes[0] };
	const pregeneratedKeyframes: T[] = [];

	/**
	 * Bail after 20 seconds of pre-generated keyframes as it's likely
	 * we're heading for an infinite loop.
	 */
	let t = 0;
	while (!state.done && t < maxDuration) {
		state = sampleAnimation.sample(t);
		pregeneratedKeyframes.push(state.value);
		t += sampleDelta;
	}

	return {
		times: undefined,
		keyframes: pregeneratedKeyframes,
		duration: t - sampleDelta,
		ease: 'linear' as EasingDefinition,
	};
}

export interface NativeAnimationExtendedOptions<T extends string | number = any>
	extends ValueAnimationOptionsWithRenderContext<T> {
	name: string;
	motionValue: MotionValue<T>;
	domElement: HTMLElement | SVGElement;
	keyframes: ResolvedKeyframes<T>;
	finalKeyframe?: T;
}

/**
 * Extended WAAPI animation controller for MotionValue-backed animations.
 * Adds spring/custom-easing keyframe pregeneration, synchronized startTime,
 * final-keyframe MotionValue + DOM style commits, and velocity sampling on interruption.
 */
export class NativeAnimationExtended<T extends string | number = any> extends NativeAnimation {
	declare options: NativeAnimationExtendedOptions<T>;

	private resolvedKeyframes: ResolvedKeyframes<T>;
	private resolvedDuration: number;
	private resolvedTimes: ValueAnimationOptions['times'];
	private resolvedType: ValueAnimationOptions['type'];
	private resolvedEase: ValueAnimationOptions['ease'];

	constructor(options: NativeAnimationExtendedOptions<T>) {
		super();

		let {
			duration = 300,
			times,
			ease,
			type,
			motionValue,
			name,
			startTime,
			keyframes,
			finalKeyframe,
			domElement,
			autoplay = true,
		} = options;

		/**
		 * If the user has provided an easing function name that isn't supported
		 * by WAAPI (like "anticipate"), provide the corresponding function so it
		 * can be converted to a CSS linear() easing function.
		 */
		if (typeof ease === 'string' && supportsLinearEasing() && isUnsupportedEase(ease)) {
			ease = unsupportedEasingFunctions[ease];
		}

		/**
		 * If this animation needs pre-generated keyframes then generate them via JSAnimation.
		 * For browser-only colors (oklch, oklab, etc.), JS cannot interpolate between keyframes,
		 * so convert spring/generator timing to an easing curve instead of sampling values.
		 */
		if (hasBrowserOnlyColors(keyframes)) {
			if (isGenerator(type) || type === 'spring') {
				if (supportsLinearEasing()) {
					const generator = isGenerator(type) ? type : spring;
					const generatorOptions = createGeneratorEasing(
						generator === spring
							? {
									stiffness: options.stiffness,
									damping: options.damping,
									mass: options.mass,
									bounce: options.bounce,
									duration: options.duration,
									visualDuration: options.visualDuration,
									velocity: options.velocity,
									restSpeed: options.restSpeed,
									restDelta: options.restDelta,
								}
							: options,
						100,
						generator
					);
					ease = generatorOptions.ease;
					duration = secondsToMilliseconds(generatorOptions.duration);
				} else {
					ease = 'easeOut';
				}
				type = 'keyframes';
			}
		} else if (requiresPregeneratedKeyframes(options)) {
			const {
				onComplete: _onComplete,
				onUpdate: _onUpdate,
				motionValue: _motionValue,
				element: _element,
				domElement: _domElement,
				...sampleOptions
			} = options;
			const pregeneratedAnimation = pregenerateKeyframes(keyframes, sampleOptions);

			keyframes = pregeneratedAnimation.keyframes;

			// If this is a very short animation, ensure we have
			// at least two keyframes to animate between as older browsers
			// can't animate between a single keyframe.
			if (keyframes.length === 1) {
				keyframes[1] = keyframes[0];
			}

			duration = pregeneratedAnimation.duration;
			times = pregeneratedAnimation.times;
			ease = pregeneratedAnimation.ease;
			type = 'keyframes';
		}

		this.resolvedKeyframes = keyframes;
		this.resolvedDuration = duration;
		this.resolvedTimes = times;
		this.resolvedType = type;
		this.resolvedEase = ease;

		this.options = {
			...options,
			keyframes,
			duration,
			times,
			ease,
			type,
		};

		const animation = startWaapiAnimation(domElement, name, keyframes as string[], {
			...this.options,
			duration,
			times,
			ease,
		});

		// Override the browser calculated startTime with one synchronised to other JS
		// and WAAPI animations starting this event loop.
		if (startTime !== undefined) {
			animation.startTime = startTime;
		}

		if (autoplay === false) {
			animation.pause();
		}

		/**
		 * Prefer the `onfinish` prop as it's more widely supported than
		 * the `finished` promise.
		 *
		 * Synchronously set the provided MotionValue and inline style to the end
		 * keyframe before cancelling WAAPI. MotionValue rendering is frame-scheduled,
		 * so cancelling first can briefly reveal the element's previous inline style.
		 */
		animation.onfinish = () => {
			const { onComplete } = this.options;
			const keyframe = getFinalKeyframe(keyframes, this.options, finalKeyframe, this.speed);
			motionValue.set(keyframe);

			const isNonRootSvg =
				typeof SVGElement !== 'undefined' &&
				domElement instanceof SVGElement &&
				domElement.tagName.toLowerCase() !== 'svg';

			if (isNonRootSvg && name !== 'transform' && !name.startsWith('--')) {
				const owner = this.options.element ?? motionValue.owner;
				if (owner && 'render' in owner && typeof owner.render === 'function') {
					owner.render();
				} else {
					domElement.setAttribute(camelToDash(name), String(keyframe));
				}
			} else {
				setStyle(domElement, name, keyframe);
			}

			onComplete?.();
			this.cancel();
			this.finishedState = true;
			this.notifyFinished();
		};

		this.animation = animation;
	}

	get duration() {
		return millisecondsToSeconds(this.resolvedDuration);
	}

	stop = () => {
		this.isStopped = true;
		if (this.state === 'idle') return;

		/**
		 * Resolve, but don't recreate, the finished promise. A stopped animation
		 * can't be replayed (isStopped short-circuits play()) so anything awaiting
		 * it after this point must still resolve.
		 */
		this.notifyFinished();

		if (!this.animation || this.animation.playState === 'idle' || this.animation.playState === 'finished') {
			return;
		}

		/**
		 * WAAPI doesn't natively have any interruption capabilities.
		 *
		 * Rather than read committed styles back out of the DOM, create a
		 * renderless JS animation and sample it twice to calculate its current
		 * value, "previous" value, and therefore allow Motion to calculate
		 * velocity for any subsequent animation.
		 */
		if (this.time) {
			const {
				motionValue,
				onUpdate: _onUpdate,
				onComplete: _onComplete,
				element: _element,
				domElement: _domElement,
				...sampleOptions
			} = this.options;

			const sampleAnimation = new JSAnimation({
				...sampleOptions,
				keyframes: this.resolvedKeyframes,
				duration: this.resolvedDuration,
				type: this.resolvedType,
				ease: this.resolvedEase,
				times: this.resolvedTimes,
				autoplay: false,
				isGenerator: true,
			});

			const sampleTime = secondsToMilliseconds(this.time);

			motionValue.setWithVelocity(
				sampleAnimation.sample(sampleTime - sampleDelta).value,
				sampleAnimation.sample(sampleTime).value,
				sampleDelta
			);
		}

		const { onStop } = this.options;
		onStop?.();

		this.cancel();
	};
}
