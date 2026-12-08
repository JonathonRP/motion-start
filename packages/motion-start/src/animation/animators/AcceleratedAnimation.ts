/** 
based on framer-motion@11.11.11,
Copyright (c) 2018 Framer B.V.
*/

import { anticipate } from '../../easing/anticipate.js';
import { backInOut } from '../../easing/back.js';
import { circInOut } from '../../easing/circ.js';
import type { EasingDefinition } from '../../easing/types.js';
import { DOMKeyframesResolver } from '../../render/dom/DOMKeyframesResolver.js';
import type { ResolvedKeyframes } from '../../render/utils/KeyframesResolver.js';
import { noop } from '../../utils/noop.js';
import { millisecondsToSeconds, secondsToMilliseconds } from '../../utils/time-conversion.js';
import type { MotionValue } from '../../value/index.js';
import { isGenerator } from '../generators/utils/is-generator.js';
import type { ValueAnimationOptions, ValueAnimationOptionsWithRenderContext } from '../types.js';
import { BaseAnimation, type ValueAnimationOptionsWithDefaults } from './BaseAnimation.js';
import { MainThreadAnimation } from './MainThreadAnimation.js';
import { acceleratedValues } from './utils/accelerated-values.js';
import { isWaapiSupportedEasing } from './waapi/easing.js';
import { startWaapiAnimation } from './waapi/index.js';
import { attachTimeline } from './waapi/utils/attach-timeline.js';
import { getFinalKeyframe } from './waapi/utils/get-final-keyframe.js';
import { setStyle } from './waapi/utils/style.js';
import { supportsLinearEasing } from './waapi/utils/supports-linear-easing.js';
import { supportsWaapi } from './waapi/utils/supports-waapi.js';

/**
 * Type guard to validate that an object is a valid MotionValue
 * This is needed because MotionValue instances may come from different contexts
 * (motion-dom vs motion-start) but have compatible structure.
 */
function isMotionValue<T extends string | number>(value: unknown): value is MotionValue<T> {
	return (
		typeof value === 'object' &&
		value !== null &&
		'owner' in value &&
		typeof (value as any).get === 'function' &&
		typeof (value as any).set === 'function'
	);
}

/**
 * 10ms is chosen here as it strikes a balance between smooth
 * results (more than one keyframe per frame at 60fps) and
 * keyframe quantity.
 */
const sampleDelta = 10; //ms

/**
 * Implement a practical max duration for keyframe generation
 * to prevent infinite loops
 */
const maxDuration = 20_000;

/**
 * Check if an animation can run natively via WAAPI or requires pregenerated keyframes.
 * WAAPI doesn't support spring or function easings so we run these as JS animation before
 * handing off.
 */
function requiresPregeneratedKeyframes<T extends string | number>(options: ValueAnimationOptions<T>) {
	return isGenerator(options.type) || options.type === 'spring' || !isWaapiSupportedEasing(options.ease);
}

function pregenerateKeyframes<T extends string | number>(
	keyframes: ResolvedKeyframes<T>,
	options: ValueAnimationOptions<T>
) {
	/**
	 * Create a main-thread animation to pregenerate keyframes.
	 * We sample this at regular intervals to generate keyframes that we then
	 * linearly interpolate between.
	 */
	const sampleAnimation = new MainThreadAnimation({
		...options,
		keyframes,
		repeat: 0,
		delay: 0,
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

export interface AcceleratedValueAnimationOptions<T extends string | number = number> extends ValueAnimationOptions<T> {
	name: string;
	motionValue: MotionValue<T>;
}

interface ResolvedAcceleratedAnimation {
	animation: Animation;
	duration: number;
	times: ValueAnimationOptions['times'];
	type: ValueAnimationOptions['type'];
	ease: ValueAnimationOptions['ease'];
	keyframes: string[] | number[];
}

const unsupportedEasingFunctions = {
	anticipate,
	backInOut,
	circInOut,
};

function isUnsupportedEase(key: string): key is keyof typeof unsupportedEasingFunctions {
	return key in unsupportedEasingFunctions;
}

export class AcceleratedAnimation<T extends string | number> extends BaseAnimation<T, ResolvedAcceleratedAnimation> {
	// Override options with proper autoplay type
	protected declare options: ValueAnimationOptionsWithDefaults<T> & { name: string; motionValue: MotionValue<T> };

	constructor(options: ValueAnimationOptionsWithRenderContext<T> & { name: string; motionValue: MotionValue<T> }) {
		// Ensure autoplay has a value to satisfy base class type requirements
		super({ autoplay: true, ...options });

		const { name, motionValue, element, keyframes } = this.options;

		this.resolver = new DOMKeyframesResolver<T>(
			keyframes,
			(resolvedKeyframes: ResolvedKeyframes<T>, finalKeyframe: T) =>
				this.onKeyframesResolved(resolvedKeyframes, finalKeyframe),
			name,
			motionValue,
			element
		);

		this.resolver.scheduleResolve();
	}

	/**
	 * An AnimationTimline to attach to the WAAPI animation once it's created.
	 */
	private pendingTimeline: AnimationTimeline | undefined;

	protected initPlayback(keyframes: ResolvedKeyframes<T>, finalKeyframe: T) {
		let { duration = 300, times, ease, type, motionValue, name, startTime } = this.options;

		// Validate that motionValue has the required MotionValue interface
		if (!isMotionValue(motionValue)) {
			return false;
		}
		const mv = motionValue;

		/**
		 * If element has since been unmounted, return false to indicate
		 * the animation failed to initialised.
		 */
		if (!mv.owner?.current) {
			return false;
		}
		const element = mv.owner.current as HTMLElement;

		/**
		 * If the user has provided an easing function name that isn't supported
		 * by WAAPI (like "anticipate"), we need to provide the corressponding
		 * function. This will later get converted to a linear() easing function.
		 */
		if (typeof ease === 'string' && supportsLinearEasing() && isUnsupportedEase(ease)) {
			ease = unsupportedEasingFunctions[ease];
		}

		/**
		 * If this animation needs pre-generated keyframes then generate.
		 */
		if (requiresPregeneratedKeyframes(this.options)) {
			const { onComplete, onUpdate, motionValue, element, ...options } = this.options;
			const pregeneratedAnimation = pregenerateKeyframes(keyframes, options);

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

		const animation = startWaapiAnimation(element, name, keyframes as string[], {
			...this.options,
			duration,
			times,
			ease,
		});

		// Override the browser calculated startTime with one synchronised to other JS
		// and WAAPI animations starting this event loop.
		animation.startTime = startTime ?? this.calcStartTime();

		if (this.pendingTimeline) {
			attachTimeline(animation, this.pendingTimeline);
			this.pendingTimeline = undefined;
		} else {
			/**
			 * Prefer the `onfinish` prop as it's more widely supported than
			 * the `finished` promise.
			 *
			 * Here, we synchronously set the provided MotionValue to the end
			 * keyframe. If we didn't, when the WAAPI animation is finished it would
			 * be removed from the element which would then revert to its old styles.
			 */
			animation.onfinish = () => {
				const { onComplete } = this.options;
				const keyframe = getFinalKeyframe(keyframes, this.options, finalKeyframe, animation.playbackRate);
				mv.set(keyframe);

				/**
				 * Commit the final style synchronously before cancelling WAAPI.
				 * MotionValue rendering is frame-scheduled, so cancelling first can
				 * briefly reveal the element's previous inline style in Firefox.
				 */
				setStyle(element, name, keyframe);

				onComplete?.();
				this.cancel();
				this.resolveFinishedPromise();
			};
		}

		return {
			animation,
			duration,
			times,
			type,
			ease,
			keyframes: keyframes as string[] | number[],
		};
	}

	get duration() {
		const { resolved } = this;
		if (!resolved) return 0;
		const { duration } = resolved;
		return millisecondsToSeconds(duration);
	}

	get time() {
		const { resolved } = this;
		if (!resolved) return 0;
		const { animation } = resolved;
		return millisecondsToSeconds((animation.currentTime as number) || 0);
	}

	set time(newTime: number) {
		const { resolved } = this;
		if (!resolved) return;

		const { animation } = resolved;
		animation.currentTime = secondsToMilliseconds(newTime);
	}

	get speed() {
		const { resolved } = this;
		if (!resolved) return 1;

		const { animation } = resolved;
		return animation.playbackRate;
	}

	set speed(newSpeed: number) {
		const { resolved } = this;
		if (!resolved) return;

		const { animation } = resolved;
		animation.playbackRate = newSpeed;
	}

	get state() {
		const { resolved } = this;
		if (!resolved) return 'idle';

		const { animation } = resolved;
		return animation.playState;
	}

	get startTime() {
		const { resolved } = this;
		if (!resolved) return null;

		const { animation } = resolved;

		// Coerce to number as TypeScript incorrectly types this
		// as CSSNumberish
		return animation.startTime as number;
	}

	/**
	 * Replace the default DocumentTimeline with another AnimationTimeline.
	 * Currently used for scroll animations.
	 */
	attachTimeline(timeline: any) {
		if (!this._resolved) {
			this.pendingTimeline = timeline;
		} else {
			const { resolved } = this;
			if (!resolved) return noop<void>;

			const { animation } = resolved;
			attachTimeline(animation, timeline);
		}

		return noop<void>;
	}

	play() {
		if (this.isStopped) return;
		const { resolved } = this;
		if (!resolved) return;

		const { animation } = resolved;

		if (animation.playState === 'finished') {
			this.updateFinishedPromise();
		}

		animation.play();
	}

	pause() {
		const { resolved } = this;
		if (!resolved) return;

		const { animation } = resolved;
		animation.pause();
	}

	stop() {
		this.resolver.cancel();
		this.isStopped = true;
		if (this.state === 'idle') return;

		/**
		 * Resolve, but don't recreate, the finished promise. A stopped animation
		 * can't be replayed (isStopped short-circuits play()) so anything awaiting
		 * it after this point must still resolve.
		 */
		this.resolveFinishedPromise();

		const { resolved } = this;
		if (!resolved) return;

		const { animation, keyframes, duration, type, ease, times } = resolved;

		if (animation.playState === 'idle' || animation.playState === 'finished') {
			return;
		}

		/**
		 * WAAPI doesn't natively have any interruption capabilities.
		 *
		 * Rather than read commited styles back out of the DOM, we can
		 * create a renderless JS animation and sample it twice to calculate
		 * its current value, "previous" value, and therefore allow
		 * Motion to calculate velocity for any subsequent animation.
		 */
		if (this.time) {
			const { motionValue, onUpdate, onComplete, element, ...options } = this.options;
			// Validate that motionValue has the required MotionValue interface
			if (!isMotionValue(motionValue)) {
				return undefined;
			}
			const mv = motionValue;

			const sampleAnimation = new MainThreadAnimation({
				...options,
				keyframes,
				duration,
				type,
				ease,
				times,
				isGenerator: true,
			});

			const sampleTime = secondsToMilliseconds(this.time);

			mv.setWithVelocity(
				sampleAnimation.sample(sampleTime - sampleDelta).value,
				sampleAnimation.sample(sampleTime).value,
				sampleDelta
			);
		}

		const { onStop } = this.options;
		onStop?.();

		this.cancel();
	}

	complete() {
		const { resolved } = this;
		if (!resolved) return;
		resolved.animation.finish();
	}

	cancel() {
		const { resolved } = this;
		if (!resolved) return;
		resolved.animation.cancel();
	}

	static supports(options: ValueAnimationOptions<number>): options is AcceleratedValueAnimationOptions<number> {
		// Extract properties with type inference without assertions
		const name = 'name' in options ? options.name : undefined;
		const motionValue = 'motionValue' in options ? options.motionValue : undefined;
		const repeatDelay = 'repeatDelay' in options ? options.repeatDelay : undefined;
		const repeatType = 'repeatType' in options ? options.repeatType : undefined;
		const damping = 'damping' in options ? options.damping : undefined;
		const type = 'type' in options ? options.type : undefined;

		return (supportsWaapi() &&
			typeof name === 'string' &&
			acceleratedValues.has(name) &&
			isMotionValue(motionValue) &&
			motionValue.owner &&
			motionValue.owner.current instanceof HTMLElement &&
			/**
			 * If we're outputting values to onUpdate then we can't use WAAPI as there's
			 * no way to read the value from WAAPI every frame.
			 */
			!motionValue.owner.getProps().onUpdate &&
			/**
			 * WAAPI animations bypass the render pipeline, so an element with a
			 * transformTemplate would lose it for the duration of the animation.
			 */
			!motionValue.owner.getProps().transformTemplate &&
			!repeatDelay &&
			repeatType !== 'mirror' &&
			damping !== 0 &&
			type !== 'inertia') as boolean;
	}
}
