/**
based on motion@12,
Copyright (c) 2018 Framer B.V.
*/

import { createGeneratorEasing } from '../../../easing/utils/create-generator-easing.js';
import { warning } from '../../../utils/errors.js';
import { millisecondsToSeconds, secondsToMilliseconds } from '../../../utils/time-conversion.js';
import { generateLinearEasing } from '../../animators/waapi/utils/linear.svelte.js';
import type { GeneratorFactory, SpringOptions, Transition, ValueAnimationOptions } from '../../types.js';
import type { AnimationState, KeyframeGenerator } from '../types.js';
import { calcGeneratorDuration, maxGeneratorDuration } from '../utils/calc-duration.js';
import { bounceToDampingRatio, calcAngularFreq, defaultBounce, findSpring, overdampedFreqScale } from './find.js';

// Default spring physics
const defaultStiffness = 100;
const defaultDamping = 10;
const defaultMass = 1.0;

// Default visualDuration shorthand value (in seconds)
const defaultVisualDuration = 0.3;

// Rest thresholds
const restSpeedGranular = 0.01;
const restSpeedDefault = 2;
const restDeltaGranular = 0.005;
const restDeltaDefault = 0.5;

/**
 * Spring physics must be finite. stiffness and mass are also divisors so must
 * be positive, whereas a damping of 0 is a valid, perpetually oscillating
 * spring. Relational rather than Number.isFinite so numeric strings still
 * coerce.
 */
const isValidPhysics = (value: number | undefined, canBeZero?: boolean): value is number =>
	value !== undefined && (canBeZero ? value >= 0 : value > 0) && value < Number.POSITIVE_INFINITY;

/**
 * Returns value if it's usable spring physics, otherwise undefined so callers
 * fall back to the default. An explicit `undefined`, e.g. from a forwarded
 * optional prop, must fall back too. Invalid physics would otherwise resolve
 * to NaN spring values that never report done.
 */
function resolvePhysics(value: number | undefined, canBeZero?: boolean) {
	if (isValidPhysics(value, canBeZero)) return value;

	if (process.env.NODE_ENV !== 'production') {
		warning(
			value === undefined || (value as unknown) === 'auto',
			'Spring stiffness and mass must be positive, damping 0 or greater',
			'spring-invalid-physics'
		);
	}

	return undefined;
}

export function getSpringOptions(options: SpringOptions) {
	/**
	 * Resolve physics before choosing between physics- and duration-based
	 * resolution, so an invalid stiffness doesn't also silently discard a
	 * valid duration/bounce/visualDuration.
	 */
	const validStiffness = resolvePhysics(options.stiffness);
	const validDamping = resolvePhysics(options.damping, true);
	const validMass = resolvePhysics(options.mass as number);

	const springOptions = {
		...options,
		stiffness: validStiffness ?? defaultStiffness,
		damping: validDamping ?? defaultDamping,
		mass: validMass ?? defaultMass,
		isResolvedFromDuration: false,
		// stiffness/damping/mass overrides duration/bounce/visualDuration
		isTimeDefined:
			(validStiffness ?? validDamping ?? validMass) === undefined &&
			(options.duration !== undefined || options.bounce !== undefined || options.visualDuration !== undefined),
	};

	if (springOptions.isTimeDefined) {
		if (options.visualDuration) {
			if (options.visualDuration > 0) {
				const dampingRatio = bounceToDampingRatio(options.bounce || 0);
				const root =
					((2 * Math.PI) / (options.visualDuration * 1.2)) * overdampedFreqScale(dampingRatio, (2 * Math.PI) / 1.2);
				springOptions.stiffness = root * root;
				springOptions.damping = 2 * dampingRatio * Math.sqrt(springOptions.stiffness);
			}
		} else {
			Object.assign(springOptions, findSpring(springOptions));
			springOptions.isResolvedFromDuration = true;
		}

		/**
		 * Time options can degenerate: a NaN bounce gives a NaN damping, an
		 * infinite visualDuration a 0 stiffness, and findSpring NaN for both
		 * when it doesn't converge. Replace the two together, so the
		 * relationship duration resolution establishes between them is never
		 * left half-overwritten.
		 */
		if (!isValidPhysics(springOptions.stiffness) || !isValidPhysics(springOptions.damping, true)) {
			springOptions.stiffness = defaultStiffness;
			springOptions.damping = defaultDamping;
		}
	}

	return springOptions;
}

export interface SpringGenerator extends KeyframeGenerator<number> {
	velocity: (t: number) => number;
	retarget(keyframes: number[], newVelocity: number): void;
	toString: () => string;
}

export interface SpringFactory extends GeneratorFactory {
	(options: ValueAnimationOptions<number>): SpringGenerator;
	(visualDuration?: number, bounce?: number): SpringGenerator;
	applyToOptions: (options: Transition) => Transition;
}

function springGenerator(
	optionsOrVisualDuration: ValueAnimationOptions<number> | number = defaultVisualDuration,
	bounce = defaultBounce
): SpringGenerator {
	const options =
		typeof optionsOrVisualDuration !== 'object'
			? ({
					visualDuration: optionsOrVisualDuration,
					keyframes: [0, 1],
					bounce,
				} as ValueAnimationOptions<number>)
			: optionsOrVisualDuration;

	const origin = options.keyframes[0];
	const target = options.keyframes[options.keyframes.length - 1];

	/**
	 * This is the Iterator-spec return value. We ensure it's mutable rather than using a generator
	 * to reduce GC during animation.
	 */
	const state: AnimationState<number> = { done: false, value: origin };

	const { stiffness, damping, mass, duration, isResolvedFromDuration, isTimeDefined } = getSpringOptions(options);

	/**
	 * A duration spring must end exactly at its duration, and it's settled
	 * from rest by then. Inherited velocity could leave it still moving, so
	 * it starts from rest. Every other spring, visualDuration included, ends
	 * when it comes to rest, so inherits velocity as its initial condition.
	 */
	const inheritVelocity = (velocity: number) => {
		if (isResolvedFromDuration || !Number.isFinite(velocity)) return 0;
		return -millisecondsToSeconds(velocity) || 0;
	};

	const dampingRatio = damping / (2 * Math.sqrt(stiffness * mass));
	const undampedAngularFreq = millisecondsToSeconds(Math.sqrt(stiffness / mass));
	const decay = dampingRatio * undampedAngularFreq;

	/**
	 * Everything that changes when the spring is retargeted: written by
	 * retarget() and update(), read by the resolvers.
	 */
	const s = {
		target,
		delta: target - origin,
		velocity: inheritVelocity(options.velocity ?? 0) || 0,
		restSpeed: 0,
		restDelta: 0,
	};

	/**
	 * If we're working on a granular scale, use smaller defaults for determining
	 * when the spring is finished.
	 *
	 * These defaults have been selected empirically based on what strikes a good
	 * ratio between feeling good and finishing as soon as changes are imperceptible.
	 */
	const setRestThresholds = () => {
		const isGranularScale = Math.abs(s.delta) < 5;
		s.restSpeed = options.restSpeed || (isGranularScale ? restSpeedGranular : restSpeedDefault);
		s.restDelta = options.restDelta || (isGranularScale ? restDeltaGranular : restDeltaDefault);
	};
	setRestThresholds();

	let resolveSpring: (v: number) => number;
	let resolveVelocity: (t: number) => number;

	/**
	 * Derives the coefficients that depend on origin, target and initial
	 * velocity. Called once now and again whenever the spring is retargeted.
	 */
	let update: VoidFunction;

	if (dampingRatio < 1) {
		const angularFreq = calcAngularFreq(undampedAngularFreq, dampingRatio);

		/**
		 * A is the position coefficient, sinC/cosC the coefficients of the
		 * analytical derivative (px/ms). The exp/sin/cos terms depend only
		 * on t, so they're memoized by t independently of the target.
		 */
		const c = { A: 0, sinC: 0, cosC: 0, t: -1, env: 0, sin: 0, cos: 0 };

		update = () => {
			c.A = (s.velocity + decay * s.delta) / angularFreq;
			c.sinC = decay * c.A + s.delta * angularFreq;
			c.cosC = decay * s.delta - c.A * angularFreq;
		};

		const sample = (t: number) => {
			if (t !== c.t) {
				c.t = t;
				c.env = Math.exp(-decay * t);
				c.sin = Math.sin(angularFreq * t);
				c.cos = Math.cos(angularFreq * t);
			}
		};

		// Underdamped spring
		resolveSpring = (t: number) => {
			sample(t);
			return s.target - c.env * (c.A * c.sin + s.delta * c.cos);
		};

		resolveVelocity = (t: number) => {
			sample(t);
			return c.env * (c.sinC * c.sin + c.cosC * c.cos);
		};
	} else if (dampingRatio === 1) {
		const c = { C: 0 };
		update = () => {
			c.C = s.velocity + undampedAngularFreq * s.delta;
		};

		// Critically damped spring
		resolveSpring = (t: number) => s.target - Math.exp(-undampedAngularFreq * t) * (s.delta + c.C * t);

		// Analytical derivative of critically damped spring (px/ms)
		resolveVelocity = (t: number) => Math.exp(-undampedAngularFreq * t) * (undampedAngularFreq * c.C * t - s.velocity);
	} else {
		/**
		 * Overdamped spring: the sum of a slow and a fast decaying
		 * exponential, so no term can overflow however heavily it's damped.
		 */
		const dampedAngularFreq = undampedAngularFreq * Math.sqrt(dampingRatio * dampingRatio - 1);
		const slow = decay - dampedAngularFreq;
		const fast = decay + dampedAngularFreq;

		/**
		 * Physics-defined springs keep a non-physical limit: once
		 * dampedAngularFreq * t passes 300, both terms decay at the damping
		 * rate. Heavily overdamped drag springs rely on this to settle almost
		 * at once rather than creep at stiffness / damping. It only applies
		 * when reached within 300ms (a dampedAngularFreq of 1 rad/ms), so it
		 * reads as a stiff spring snapping into place: any later and it cuts
		 * off a slow spring that's visibly still moving. Negative bounce needs
		 * the exact curve, so time-defined springs are exempt.
		 */
		const limit = dampedAngularFreq < 1 || isTimeDefined ? Number.POSITIVE_INFINITY : 300 / dampedAngularFreq;
		const decayAt = (rate: number, t: number) => Math.exp(t > limit ? (decay - rate) * limit - decay * t : -rate * t);

		const c = { S: 0, F: 0 };
		update = () => {
			const P = (s.velocity + decay * s.delta) / dampedAngularFreq;
			c.S = (s.delta + P) / 2;
			c.F = (s.delta - P) / 2;
		};

		resolveSpring = (t: number) => s.target - c.S * decayAt(slow, t) - c.F * decayAt(fast, t);

		// Analytical derivative of overdamped spring (px/ms)
		resolveVelocity = (t: number) => {
			const slowRate = t > limit ? decay : slow;
			const fastRate = t > limit ? decay : fast;
			return slowRate * c.S * decayAt(slow, t) + fastRate * c.F * decayAt(fast, t);
		};
	}

	update();

	const calculatedDuration = isResolvedFromDuration ? duration || null : null;

	const generator: SpringGenerator = {
		calculatedDuration,
		/**
		 * Aim the spring at a new target from its current position and
		 * velocity, reusing the resolved physics and closures.
		 */
		retarget: (keyframes: number[], newVelocity: number) => {
			s.target = keyframes[keyframes.length - 1];
			s.delta = s.target - keyframes[0];
			s.velocity = inheritVelocity(newVelocity);
			// Default thresholds depend on the scale of the new delta
			if (!(options.restSpeed && options.restDelta)) setRestThresholds();
			// Invalidate any duration lazily cached by JSAnimation
			generator.calculatedDuration = calculatedDuration;
			state.done = false;
			update();
		},
		velocity: (t: number) => secondsToMilliseconds(resolveVelocity(t)),
		next: (t: number) => {
			const current = resolveSpring(t);

			if (!isResolvedFromDuration) {
				const currentVelocity = secondsToMilliseconds(resolveVelocity(t));
				state.done = Math.abs(currentVelocity) <= s.restSpeed && Math.abs(s.target - current) <= s.restDelta;
			} else {
				state.done = t >= (duration ?? 0);
			}

			state.value = state.done ? s.target : current;

			return state;
		},
		toString: () => {
			const easingDuration = Math.min(
				generator.calculatedDuration ?? calcGeneratorDuration(generator),
				maxGeneratorDuration
			);

			const easing = generateLinearEasing(
				(progress: number) => {
					const value = generator.next(easingDuration * progress).value;
					if (s.delta === 0) return progress;
					return (value - (s.target - s.delta)) / s.delta;
				},
				easingDuration,
				30
			);

			return `${easingDuration}ms ${easing}`;
		},
	};

	return generator;
}

const spring: SpringFactory = /* @__PURE__ */ Object.assign(springGenerator, {
	applyToOptions: (options: Transition) => {
		const springOptions =
			options.duration !== undefined ? { ...options, duration: secondsToMilliseconds(options.duration) } : options;
		const generatorOptions = createGeneratorEasing(springOptions, 100, spring);

		return {
			...options,
			ease: generatorOptions.ease,
			duration: generatorOptions.duration,
			type: 'keyframes',
		};
	},
}) as SpringFactory;

export { spring };
