/**
based on motion@12,
Copyright (c) 2018 Framer B.V.
*/

import { time } from '../../frameloop/sync-time.js';
import type { ResolvedKeyframes } from '../../render/utils/KeyframesResolver.js';
import { clamp } from '../../utils/clamp.js';
import { invariant } from '../../utils/errors.js';
import { mix } from '../../utils/mix/index.js';
import { pipe } from '../../utils/pipe.js';
import { millisecondsToSeconds, secondsToMilliseconds } from '../../utils/time-conversion.js';
import { inertia } from '../generators/inertia.js';
import { keyframes as keyframesGeneratorFactory } from '../generators/keyframes.js';
import { spring } from '../generators/spring/index.js';
import type { AnimationState, KeyframeGenerator } from '../generators/types.js';
import { calcGeneratorDuration } from '../generators/utils/calc-duration.js';
import { isGenerator } from '../generators/utils/is-generator.js';
import type {
	AnimationPlaybackControls,
	RepeatType,
	ValueAnimationOptions,
	ValueAnimationOptionsWithRenderContext,
} from '../types.js';
import { WithPromise } from '../utils/WithPromise.js';
import { frameloopDriver } from './drivers/driver-frameloop.js';
import type { DriverControls } from './drivers/types.js';
import { getFinalKeyframe } from './waapi/utils/get-final-keyframe.js';

type GeneratorFactory = (options: ValueAnimationOptions<any>) => KeyframeGenerator<any>;

const generators: { [key: string]: GeneratorFactory } = {
	decay: inertia,
	inertia,
	tween: keyframesGeneratorFactory,
	keyframes: keyframesGeneratorFactory,
	spring,
};

const percentToProgress = (percent: number) => percent / 100;

interface ValueAnimationOptionsWithDefaults<T extends string | number>
	extends ValueAnimationOptionsWithRenderContext<T> {
	autoplay: boolean;
	delay: number;
	repeat: number;
	repeatDelay: number;
	repeatType: RepeatType;
}

/**
 * Pure JavaScript animation driver for keyframes, spring, and inertia animations.
 * Designed to match the WAAPI playback controls subset we expose publicly.
 */
export class JSAnimation<T extends string | number> extends WithPromise implements AnimationPlaybackControls {
	private options: ValueAnimationOptionsWithDefaults<T>;

	private driver?: DriverControls;

	private holdTime: number | null = null;

	private cancelTime: number | null = null;

	private currentTime = 0;

	private playbackSpeed = 1;

	private isStopped = false;

	private createdAt: number;

	private generator!: KeyframeGenerator<T>;

	private mirroredGenerator: KeyframeGenerator<T> | undefined;

	private mapPercentToKeyframes: ((v: number) => T) | undefined;

	private calculatedDuration = 0;

	private resolvedDuration = 0;

	private totalDuration = 0;

	startTime: number | null = null;

	state: AnimationPlayState = 'idle';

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

		this.initPlayback();

		if (!this.options.isGenerator) {
			this.play();
			if (!autoplay) {
				this.pause();
			}
		}
	}

	flatten() {
		this.options.type = 'keyframes';
		this.options.ease = 'linear';
		this.initPlayback();
	}

	private initPlayback() {
		const { type = 'keyframes', repeat = 0, repeatDelay = 0, repeatType, velocity = 0 } = this.options;
		let keyframes = this.options.keyframes as ResolvedKeyframes<T>;

		const generatorFactory = isGenerator(type)
			? type
			: (type !== false ? generators[type] : undefined) || keyframesGeneratorFactory;

		/**
		 * If our generator doesn't support mixing non-numbers, replace keyframes with
		 * [0, 100] and map that back to the actual keyframes.
		 *
		 * 100 is chosen instead of 1 as it works nicer with spring animations.
		 */
		let mapPercentToKeyframes: ((v: number) => T) | undefined;
		let mirroredGenerator: KeyframeGenerator<T> | undefined;

		if (generatorFactory !== keyframesGeneratorFactory && typeof keyframes[0] !== 'number') {
			if (process.env.NODE_ENV !== 'production') {
				invariant(
					keyframes.length === 2,
					`Only two keyframes currently supported with spring and inertia animations. Trying to animate ${keyframes}`
				);
			}

			mapPercentToKeyframes = pipe(percentToProgress, mix(keyframes[0], keyframes[1])) as (t: number) => T;

			keyframes = [0 as T, 100 as T];
		}

		const generator = generatorFactory({ ...this.options, keyframes });

		/**
		 * If we have a mirror repeat type we need to create a second generator that outputs the
		 * mirrored (not reversed) animation and later ping pong between the two generators.
		 */
		if (repeatType === 'mirror') {
			mirroredGenerator = generatorFactory({
				...this.options,
				keyframes: [...keyframes].reverse(),
				velocity: -velocity,
			});
		}

		/**
		 * If duration is undefined and we have repeat options,
		 * we need to calculate a duration from the generator.
		 *
		 * We set it to the generator itself to cache the duration.
		 * Any timeline resolver will need to have already precalculated
		 * the duration by this step.
		 */
		if (generator.calculatedDuration === null) {
			generator.calculatedDuration = calcGeneratorDuration(generator);
		}

		const { calculatedDuration } = generator;
		const resolvedDuration = calculatedDuration + repeatDelay;
		const totalDuration = resolvedDuration * (repeat + 1) - repeatDelay;

		this.generator = generator;
		this.mirroredGenerator = mirroredGenerator;
		this.mapPercentToKeyframes = mapPercentToKeyframes;
		this.calculatedDuration = calculatedDuration;
		this.resolvedDuration = resolvedDuration;
		this.totalDuration = totalDuration;
	}

	/**
	 * Update the animation's currentTime based on the provided timestamp,
	 * the animation's startTime and its playback speed.
	 */
	private updateTime(timestamp: number) {
		if (this.holdTime !== null) {
			this.currentTime = this.holdTime;
		} else {
			// Rounding the time because floating point arithmetic is not always accurate, e.g. 3000.367 - 1000.367 =
			// 2000.0000000000002. This is a problem when we are comparing the currentTime with the duration, for
			// example.
			this.currentTime = Math.round(timestamp - this.startTime!) * this.speed;
		}
	}

	tick(timestamp: number, sample = false): AnimationState<T> {
		const { generator, mirroredGenerator, mapPercentToKeyframes, calculatedDuration, totalDuration, resolvedDuration } =
			this;

		const { keyframes, finalKeyframe, delay, repeat, repeatType, repeatDelay, onUpdate } = this.options;

		if (this.startTime === null) return generator.next(0);

		/**
		 * requestAnimationFrame timestamps can come through as lower than
		 * the startTime as set by performance.now(). Here we prevent this,
		 * though in the future it could be possible to make setting startTime
		 * a pending operation that gets resolved here.
		 */
		if (this.speed > 0) {
			this.startTime = Math.min(this.startTime, timestamp);
		} else if (this.speed < 0) {
			this.startTime = Math.min(timestamp - totalDuration / this.speed, this.startTime);
		}

		// Update currentTime
		if (sample) {
			this.currentTime = timestamp;
		} else {
			this.updateTime(timestamp);
		}

		// Rebase on delay
		const timeWithoutDelay = this.currentTime - delay * (this.speed >= 0 ? 1 : -1);
		const isInDelayPhase = this.speed >= 0 ? timeWithoutDelay < 0 : timeWithoutDelay > totalDuration;
		this.currentTime = Math.max(timeWithoutDelay, 0);

		// If this animation has finished, set the current time to the total duration.
		if (this.state === 'finished' && this.holdTime === null) {
			this.currentTime = totalDuration;
		}

		let elapsed = this.currentTime;

		let frameGenerator = generator;

		if (repeat) {
			/**
			 * Get the current progress (0-1) of the animation. If t is >
			 * than duration we'll get values like 2.5 (midway through the
			 * third iteration)
			 */
			const progress = Math.min(this.currentTime, totalDuration) / resolvedDuration;

			/**
			 * Get the current iteration (0 indexed). For instance the floor of
			 * 2.5 is 2.
			 */
			let currentIteration = Math.floor(progress);

			/**
			 * Get the current progress of the iteration by taking the remainder
			 * so 2.5 is 0.5 through iteration 2
			 */
			let iterationProgress = progress % 1.0;

			/**
			 * If iteration progress is 1 we count that as the end
			 * of the previous iteration.
			 */
			if (!iterationProgress && progress >= 1) {
				iterationProgress = 1;
			}

			iterationProgress === 1 && currentIteration--;

			currentIteration = Math.min(currentIteration, repeat + 1);

			/**
			 * Reverse progress if we're not running in "normal" direction
			 */
			const isOddIteration = Boolean(currentIteration % 2);
			if (isOddIteration) {
				if (repeatType === 'reverse') {
					iterationProgress = 1 - iterationProgress;
					if (repeatDelay) {
						iterationProgress -= repeatDelay / resolvedDuration;
					}
				} else if (repeatType === 'mirror') {
					frameGenerator = mirroredGenerator!;
				}
			}

			elapsed = clamp(0, 1, iterationProgress) * resolvedDuration;
		}

		/**
		 * If we're in negative time, set state as the initial keyframe.
		 * This prevents delay: x, duration: 0 animations from finishing
		 * instantly.
		 */
		const state = isInDelayPhase ? { done: false, value: keyframes[0] } : frameGenerator.next(elapsed);

		if (mapPercentToKeyframes) {
			state.value = mapPercentToKeyframes(state.value as number);
		}

		let { done } = state;

		if (!isInDelayPhase && calculatedDuration !== null) {
			if (this.speed < 0) {
				done = this.currentTime <= 0;
			} else if (Number.isFinite(calculatedDuration)) {
				done = this.currentTime >= totalDuration;
			}
		}

		const isAnimationFinished =
			this.holdTime === null && (this.state === 'finished' || (this.state === 'running' && done));

		if (isAnimationFinished && finalKeyframe !== undefined) {
			state.value = getFinalKeyframe(keyframes, this.options, finalKeyframe, this.speed);
		}

		if (onUpdate) {
			onUpdate(state.value);
		}

		if (isAnimationFinished) {
			this.finish();
		}

		return state;
	}

	get duration() {
		return millisecondsToSeconds(this.calculatedDuration);
	}

	get time() {
		return millisecondsToSeconds(this.currentTime);
	}

	set time(newTime: number) {
		newTime = secondsToMilliseconds(newTime);
		this.currentTime = newTime;

		if (this.holdTime !== null || this.speed === 0) {
			this.holdTime = newTime;
		} else if (this.driver) {
			this.startTime = this.driver.now() - newTime / this.speed;
		}
	}

	get speed() {
		return this.playbackSpeed;
	}

	set speed(newSpeed: number) {
		const hasChanged = this.playbackSpeed !== newSpeed;

		/**
		 * Bring currentTime up to date before changing speed, otherwise the time
		 * elapsed since the previous frame would be rebased at the new speed.
		 */
		if (hasChanged && this.driver) {
			this.updateTime(this.driver.now());
		}

		this.playbackSpeed = newSpeed;

		if (hasChanged && this.driver) {
			this.time = millisecondsToSeconds(this.currentTime);
		}
	}

	play() {
		if (this.isStopped) return;

		const { driver = frameloopDriver, onPlay, startTime } = this.options;

		if (!this.driver) {
			this.driver = driver((timestamp) => this.tick(timestamp));
		}

		onPlay && onPlay();

		const now = this.driver.now();

		/**
		 * The finished check must come first: teardown() nulls startTime when an
		 * animation finishes, so the `this.startTime === null` branch would otherwise
		 * rebuild it from the now-stale creation time and the animation would
		 * immediately be "finished" again.
		 */
		if (this.state === 'finished') {
			this.updateFinished();
			this.startTime = now;
		} else if (this.holdTime !== null) {
			this.startTime = now - this.holdTime;
		} else if (this.startTime === null) {
			this.startTime = startTime ?? this.createdAt;
		}

		/**
		 * Replaying a finished animation in reverse needs to start from the end
		 * of the animation rather than the beginning.
		 */
		if (this.state === 'finished' && this.speed < 0) {
			this.startTime += this.calculatedDuration;
		}

		this.cancelTime = this.startTime;
		this.holdTime = null;

		/**
		 * Set playState to running only after we've used it in
		 * the previous logic.
		 */
		this.state = 'running';

		this.driver.start();
	}

	pause() {
		this.state = 'paused';
		this.holdTime = this.currentTime ?? 0;
	}

	/**
	 * This method is bound to the instance to fix a pattern where
	 * animation.stop is returned as a reference from an effect.
	 */
	stop = () => {
		this.isStopped = true;
		if (this.state === 'idle') return;
		this.teardown();
		const { onStop } = this.options;
		onStop && onStop();
	};

	complete() {
		if (this.state !== 'running') {
			this.play();
		}

		this.state = 'finished';
		this.holdTime = null;
	}

	finish() {
		this.teardown();
		this.state = 'finished';

		const { onComplete } = this.options;
		onComplete && onComplete();
	}

	cancel() {
		if (this.cancelTime !== null) {
			this.tick(this.cancelTime);
		}
		this.teardown();
	}

	/**
	 * The finished promise is resolved here but deliberately *not* recreated.
	 * Recreating it on finish means anything that awaits or chains the animation
	 * after it has completed would wait on a promise that never resolves. It is
	 * only recreated in play() when a finished animation is replayed.
	 */
	private teardown() {
		this.state = 'idle';
		this.stopDriver();
		this.notifyFinished();
		this.startTime = this.cancelTime = null;
	}

	private stopDriver() {
		if (!this.driver) return;
		this.driver.stop();
		this.driver = undefined;
	}

	sample(time: number): AnimationState<T> {
		this.startTime = 0;
		return this.tick(time, true);
	}
}

// Legacy interface
export function animateValue(options: ValueAnimationOptionsWithRenderContext<any>): JSAnimation<any> {
	return new JSAnimation(options);
}
