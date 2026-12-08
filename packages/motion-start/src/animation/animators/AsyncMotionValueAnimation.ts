/**
based on motion@12,
Copyright (c) 2018 Framer B.V.
*/

import { time } from '../../frameloop/sync-time.js';
import { DOMKeyframesResolver } from '../../render/dom/DOMKeyframesResolver.js';
import type { ProgressTimeline } from '../../render/dom/scroll/observe.js';
import { supportsScrollTimeline } from '../../render/dom/scroll/supports.js';
import {
	KeyframeResolver as DefaultKeyframeResolver,
	type KeyframeResolver,
	type ResolvedKeyframes,
	flushKeyframeResolvers,
} from '../../render/utils/KeyframesResolver.js';
import type { VisualElement } from '../../render/VisualElement.svelte.js';
import { MotionGlobalConfig } from '../../utils/GlobalConfig.js';
import { noop } from '../../utils/noop.js';
import type { MotionValue } from '../../value/index.js';
import type { AnimationPlaybackControls, RepeatType, ValueAnimationOptionsWithRenderContext } from '../types.js';
import { WithPromise } from '../utils/WithPromise.js';
import { JSAnimation } from './JSAnimation.js';
import { acceleratedValues } from './utils/accelerated-values.js';
import { canAnimate } from './utils/can-animate.js';
import { NativeAnimation } from './waapi/NativeAnimation.js';
import { NativeAnimationExtended } from './waapi/NativeAnimationExtended.js';
import type { NativeAnimationWrapper } from './waapi/NativeAnimationWrapper.js';
import { getFinalKeyframe } from './waapi/utils/get-final-keyframe.js';
import { supportsWaapi } from './waapi/utils/supports-waapi.js';

/**
 * Maximum time allowed between an animation being created and it being
 * resolved for us to use the latter as the start time.
 *
 * This is to ensure that while we prefer to "start" an animation as soon
 * as it's triggered, we also want to avoid a visual jump if there's a big delay
 * between these two moments.
 */
const MAX_RESOLVE_DELAY = 40;

/**
 * Type guard to validate that an object is a valid MotionValue.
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

interface ValueAnimationOptionsWithDefaults<T extends string | number>
	extends ValueAnimationOptionsWithRenderContext<T> {
	autoplay: boolean;
	delay: number;
	repeat: number;
	repeatDelay: number;
	repeatType: RepeatType;
}

interface PendingTimeline {
	timeline: ProgressTimeline;
	fallback?: (animation: AnimationPlaybackControls) => VoidFunction;
	setCancel: (cancel: VoidFunction) => void;
}

/**
 * Unified async animator for MotionValue animations.
 *
 * Resolves keyframes via KeyframeResolver/DOMKeyframesResolver first, and only
 * after resolution decides whether to drive the animation via WAAPI
 * (`NativeAnimationExtended`) or JavaScript (`JSAnimation`), with automatic
 * fallback to `JSAnimation` if WAAPI throws.
 */
export class AsyncMotionValueAnimation<T extends string | number>
	extends WithPromise
	implements AnimationPlaybackControls
{
	options: ValueAnimationOptionsWithDefaults<T>;

	animation?: JSAnimation<T> | NativeAnimationExtended<T> | NativeAnimationWrapper;

	private resolver: KeyframeResolver<T>;

	private createdAt: number;

	private resolvedAt: number | undefined;

	private isStopped = false;

	private hasAttemptedResolve = false;

	private skippedFinished = false;

	private pendingPlayState: AnimationPlayState | undefined;

	private pendingTimeline: PendingTimeline | undefined;

	constructor({
		autoplay = true,
		delay = 0,
		type = 'keyframes',
		repeat = 0,
		repeatDelay = 0,
		repeatType = 'loop',
		...options
	}: ValueAnimationOptionsWithRenderContext<T>) {
		super();

		this.createdAt = time.now();

		this.options = {
			autoplay,
			delay,
			type,
			repeat,
			repeatDelay,
			repeatType,
			...options,
		};

		const { name, motionValue, element, keyframes } = this.options;
		const resolvedElement =
			element ?? (isMotionValue(motionValue) ? (motionValue.owner as VisualElement<any> | undefined) : undefined);

		const KeyframeResolverClass =
			this.options.KeyframeResolver ||
			resolvedElement?.KeyframeResolver ||
			(typeof Element !== 'undefined' && resolvedElement?.current instanceof Element
				? DOMKeyframesResolver
				: DefaultKeyframeResolver);

		this.resolver = new KeyframeResolverClass(
			keyframes,
			(resolvedKeyframes: ResolvedKeyframes<T>, finalKeyframe: T) =>
				this.onKeyframesResolved(resolvedKeyframes, finalKeyframe),
			name,
			motionValue,
			resolvedElement
		);

		this.resolver.scheduleResolve();
	}

	/**
	 * Calculate the animation startTime using createdAt and resolvedAt.
	 * Uses createdAt for snappier starts unless main thread work delayed
	 * keyframe resolution past MAX_RESOLVE_DELAY.
	 */
	calcStartTime() {
		if (!this.resolvedAt) return this.createdAt;

		return this.resolvedAt - this.createdAt > MAX_RESOLVE_DELAY ? this.resolvedAt : this.createdAt;
	}

	private get resolvedAnimation() {
		if (!this.animation && !this.hasAttemptedResolve && !this.isStopped) {
			flushKeyframeResolvers();
		}

		return this.animation;
	}

	private getWaapiElement(): HTMLElement | undefined {
		const { name, motionValue, element, repeatDelay, repeatType, damping, type, driver, isHandoff } = this.options;

		if (
			isHandoff ||
			!supportsWaapi() ||
			typeof name !== 'string' ||
			!acceleratedValues.has(name) ||
			!isMotionValue(motionValue) ||
			repeatDelay ||
			repeatType === 'mirror' ||
			damping === 0 ||
			type === 'inertia' ||
			type === 'decay' ||
			driver
		) {
			return undefined;
		}

		const owner = element ?? motionValue.owner;
		if (!owner || !(owner.current instanceof HTMLElement)) {
			return undefined;
		}

		const props = owner.getProps?.();
		/**
		 * If we're outputting values to onUpdate then we can't use WAAPI as there's
		 * no way to read the value from WAAPI every frame.
		 */
		if (props?.onUpdate) {
			return undefined;
		}

		/**
		 * WAAPI animations bypass the render pipeline, so an element with a
		 * transformTemplate would lose it for the duration of the animation.
		 */
		if (props?.transformTemplate) {
			return undefined;
		}

		return owner.current;
	}

	private createJSAnimation(
		keyframes: ResolvedKeyframes<T>,
		finalKeyframe: T | undefined,
		startTime: number,
		autoplay: boolean
	): JSAnimation<T> {
		const { motionValue, onUpdate } = this.options;

		return new JSAnimation<T>({
			...this.options,
			autoplay,
			keyframes,
			finalKeyframe,
			startTime,
			onUpdate: onUpdate ?? (isMotionValue(motionValue) ? (v) => motionValue.set(v) : undefined),
		});
	}

	private bindFinished() {
		if (!this.animation) return;
		const resolve = this.resolveFinishedPromise;
		this.animation.finished.then(resolve);
	}

	private attachTimelineToAnimation(
		timeline: ProgressTimeline,
		fallback?: (animation: AnimationPlaybackControls) => VoidFunction
	): VoidFunction {
		if (!this.animation) return noop<void>;

		if (this.animation instanceof NativeAnimation && supportsScrollTimeline()) {
			return this.animation.attachTimeline(timeline);
		}

		return fallback ? fallback(this) : noop<void>;
	}

	private onKeyframesResolved(keyframes: ResolvedKeyframes<T>, finalKeyframe?: T) {
		this.resolvedAt = time.now();
		this.hasAttemptedResolve = true;

		const { name, type, velocity, delay, onComplete, onUpdate, isGenerator, motionValue } = this.options;

		/**
		 * If we can't animate this value with the resolved keyframes
		 * then we should complete it immediately.
		 */
		if (!isGenerator && !canAnimate(keyframes, name, type, velocity)) {
			// Finish immediately
			if (MotionGlobalConfig.instantAnimations || !delay) {
				const finalValue = getFinalKeyframe(keyframes, this.options, finalKeyframe);
				if (onUpdate) {
					onUpdate(finalValue);
				} else if (isMotionValue(motionValue)) {
					motionValue.set(finalValue);
				}
				onComplete?.();
				this.skippedFinished = true;
				this.notifyFinished();

				return;
			}
			// Finish after a delay
			else {
				this.options.duration = 0;
			}
		}

		if (this.isStopped) {
			this.notifyFinished();
			return;
		}

		const startTime = this.options.startTime ?? this.calcStartTime();
		const autoplay = this.pendingPlayState === 'paused' ? false : this.options.autoplay;
		const domElement = this.getWaapiElement();

		if (domElement && isMotionValue(motionValue) && typeof name === 'string') {
			try {
				this.animation = new NativeAnimationExtended<T>({
					...this.options,
					autoplay,
					name,
					motionValue,
					domElement,
					keyframes,
					finalKeyframe,
					startTime,
				});
			} catch {
				this.animation = this.createJSAnimation(keyframes, finalKeyframe, startTime, autoplay);
			}
		} else {
			this.animation = this.createJSAnimation(keyframes, finalKeyframe, startTime, autoplay);
		}

		this.bindFinished();

		if (this.pendingTimeline) {
			const { timeline, fallback, setCancel } = this.pendingTimeline;
			this.pendingTimeline = undefined;
			setCancel(this.attachTimelineToAnimation(timeline, fallback));
		}

		this.pendingPlayState = undefined;
	}

	get duration() {
		return this.resolvedAnimation ? this.resolvedAnimation.duration : 0;
	}

	get time() {
		return this.resolvedAnimation ? this.resolvedAnimation.time : 0;
	}

	set time(newTime: number) {
		if (this.resolvedAnimation) {
			this.resolvedAnimation.time = newTime;
		}
	}

	get speed() {
		return this.resolvedAnimation ? this.resolvedAnimation.speed : 1;
	}

	set speed(newSpeed: number) {
		if (this.resolvedAnimation) {
			this.resolvedAnimation.speed = newSpeed;
		}
	}

	get state(): AnimationPlayState {
		if (this.skippedFinished) return 'finished';
		return this.resolvedAnimation ? this.resolvedAnimation.state : 'idle';
	}

	get startTime() {
		return this.resolvedAnimation ? this.resolvedAnimation.startTime : null;
	}

	attachTimeline(
		timeline: ProgressTimeline,
		fallback?: (animation: AnimationPlaybackControls) => VoidFunction
	): VoidFunction {
		if (this.animation) {
			return this.attachTimelineToAnimation(timeline, fallback);
		}

		let cancel: VoidFunction | undefined;
		this.pendingTimeline = {
			timeline,
			fallback,
			setCancel: (fn) => {
				cancel = fn;
			},
		};

		return () => {
			this.pendingTimeline = undefined;
			cancel?.();
		};
	}

	play() {
		if (this.isStopped) return;

		if (!this.resolver.isScheduled) {
			this.resolver.resume();
		}

		if (!this.animation && !this.hasAttemptedResolve) {
			this.pendingPlayState = 'running';
			return;
		}

		if (!this.animation) return;

		if (this.animation.state === 'finished') {
			this.updateFinished();
			this.animation.play();
			this.bindFinished();
		} else {
			this.animation.play();
		}
	}

	pause() {
		if (!this.animation && !this.hasAttemptedResolve) {
			this.pendingPlayState = 'paused';
			return;
		}

		this.animation?.pause();
	}

	stop = () => {
		this.resolver.cancel();
		this.isStopped = true;

		if (!this.animation) {
			this.notifyFinished();
			return;
		}

		this.animation.stop();
		this.notifyFinished();
	};

	complete() {
		this.pendingPlayState = undefined;
		this.resolvedAnimation?.complete();
	}

	cancel() {
		this.resolver.cancel();
		this.animation?.cancel();
		this.notifyFinished();
	}

	flatten() {
		this.options.type = 'keyframes';
		this.options.ease = 'linear';
		this.animation?.flatten?.();
	}
}
