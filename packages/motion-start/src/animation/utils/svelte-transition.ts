import type { TransitionConfig } from 'svelte/transition';
import { easeOut } from '../../easing/ease.js';
import type { Easing, EasingFunction } from '../../easing/types.js';
import { createGeneratorEasing } from '../../easing/utils/create-generator-easing.js';
import { isBezierDefinition } from '../../easing/utils/is-bezier-definition.js';
import { easingDefinitionToFunction } from '../../easing/utils/map.js';
import type { MotionTransition, Spring, Transition, Tween } from '../../types.js';
import { noop } from '../../utils/noop.js';
import { millisecondsToSeconds, secondsToMilliseconds } from '../../utils/time-conversion.js';
import { inertia } from '../generators/inertia.js';
import { keyframes as keyframesGenerator } from '../generators/keyframes.js';
import { spring } from '../generators/spring/index.js';
import type { KeyframeGenerator } from '../generators/types.js';
import { calcGeneratorDuration, maxGeneratorDuration } from '../generators/utils/calc-duration.js';
import { isGenerator } from '../generators/utils/is-generator.js';
import type { GeneratorFactory, Transition as InternalTransition } from '../types.js';

const DEFAULT_TWEEN_DURATION_MS = 300;
const SVELTE_SPRING_FPS = 60;
const DEFAULT_SVELTE_SPRING_STIFFNESS = 0.15;
const DEFAULT_SVELTE_SPRING_DAMPING = 0.8;
const DEFAULT_SVELTE_SPRING_PRECISION = 0.01;

/**
 * Svelte transition / `svelte/motion` `Tween` timing options (milliseconds + easing).
 *
 * @public
 */
export interface SvelteTransitionTiming {
	delay?: number;
	duration: number;
	easing: EasingFunction;
}

/**
 * Shape accepted by `fromSvelteTransition` — compatible with Svelte's
 * `TransitionConfig`, built-in `*Params` (`FadeParams`, `FlyParams`, etc.),
 * and `svelte/motion`'s `TweenOptions`.
 *
 * @public
 */
export interface SvelteTransitionInput {
	delay?: number;
	duration?: number | ((...args: never[]) => number);
	easing?: EasingFunction;
}

/**
 * Shape of `svelte/motion`'s `SpringOptions` (60fps dimensionless units).
 *
 * @public
 */
export interface SvelteSpringOptions {
	stiffness?: number;
	damping?: number;
	precision?: number;
}

/**
 * A Svelte transition function such as `fade`, `fly`, `scale`, `slide`, `blur`,
 * `draw`, or any custom transition returning a `TransitionConfig`.
 *
 * @public
 */
export type SvelteTransitionFn<N extends Element = any, P = any> = (
	node: N,
	params?: P,
	options?: { direction: 'in' | 'out' | 'both' }
) => TransitionConfig | (() => TransitionConfig);

/**
 * A Svelte transition passed either directly (`fade`) or as a `[fn, params]` tuple
 * (`[fly, { y: 20 }]`).
 *
 * @public
 */
export type SvelteTransitionSpec<N extends Element = any, P = any> =
	| SvelteTransitionFn<N, P>
	| readonly [SvelteTransitionFn<N, P>, P?];

/**
 * Inputs accepted by `toSvelteTransition` and `createSvelteTransition`.
 *
 * @public
 */
export type MotionTransitionInput = Transition | InternalTransition | KeyframeGenerator<number> | GeneratorFactory;

function isKeyframeGenerator(value: unknown): value is KeyframeGenerator<number> {
	return (
		typeof value === 'object' &&
		value !== null &&
		typeof (value as KeyframeGenerator<number>).next === 'function' &&
		'calculatedDuration' in value
	);
}

/**
 * Type guard for a Svelte transition spec (`fade` or `[fly, { y: 20 }]`).
 *
 * @public
 */
export function isSvelteTransitionSpec(value: unknown): value is SvelteTransitionSpec {
	if (typeof value === 'function') return true;
	return Array.isArray(value) && value.length >= 1 && value.length <= 2 && typeof value[0] === 'function';
}

function generatorToSvelteTiming(generator: KeyframeGenerator<number>): SvelteTransitionTiming {
	const duration = Math.min(generator.calculatedDuration ?? calcGeneratorDuration(generator), maxGeneratorDuration);
	if (!(duration > 0) || !Number.isFinite(duration)) {
		return { duration: 0, easing: noop };
	}

	const start = generator.next(0).value;
	const end = generator.next(duration).value;
	const delta = end - start;

	return {
		duration,
		easing: (progress: number) =>
			delta === 0 ? progress : (generator.next(duration * progress).value - start) / delta,
	};
}

/**
 * Converts any Motion transition (`spring`, `tween`, `keyframes`, `inertia`,
 * `decay`, `type: false`, a custom `GeneratorFactory`, or a `spring(...)`
 * generator instance) into Svelte's `{ delay?, duration, easing }` timing object
 * (milliseconds + `EasingFunction`).
 *
 * Compatible with both `svelte/transition` (`fade`, `fly`, `scale`, `slide`,
 * `blur`, `draw`) and `svelte/motion` (`new Tween(0, toSvelteTransition(...))`).
 *
 * @public
 */
export function toSvelteTransition(transition: MotionTransitionInput): SvelteTransitionTiming {
	if (isKeyframeGenerator(transition)) {
		return generatorToSvelteTiming(transition);
	}

	if (typeof transition === 'function') {
		if (transition === inertia) {
			return generatorToSvelteTiming(inertia({ keyframes: [0, 100] }));
		}
		const generated = createGeneratorEasing({}, 100, transition);
		return {
			duration: secondsToMilliseconds(generated.duration),
			easing: generated.ease,
		};
	}

	const options = (transition ?? {}) as InternalTransition & Record<string, unknown>;
	const delay =
		typeof options.delay === 'number' && Number.isFinite(options.delay)
			? secondsToMilliseconds(options.delay)
			: undefined;

	const withDelay = (duration: number, easing: EasingFunction): SvelteTransitionTiming =>
		delay !== undefined ? { delay, duration, easing } : { duration, easing };

	if (options.type === false) {
		return withDelay(0, noop);
	}

	const explicitGenerator: GeneratorFactory | undefined = isGenerator(options.type)
		? options.type
		: options.type === 'spring'
			? spring
			: options.type === 'inertia' || options.type === 'decay'
				? inertia
				: undefined;

	const isImplicitSpring =
		options.type === undefined &&
		(options.stiffness !== undefined ||
			options.damping !== undefined ||
			options.mass !== undefined ||
			options.bounce !== undefined ||
			options.visualDuration !== undefined);

	if (explicitGenerator || isImplicitSpring) {
		const generatorFactory = explicitGenerator ?? spring;
		const internalOptions: InternalTransition =
			typeof options.duration === 'number'
				? { ...options, duration: secondsToMilliseconds(options.duration) }
				: options;
		if (generatorFactory === inertia) {
			const normalized = generatorToSvelteTiming(inertia({ ...internalOptions, keyframes: [0, 100] }));
			return withDelay(normalized.duration, normalized.easing);
		}
		const generated = createGeneratorEasing(internalOptions, 100, generatorFactory);
		return withDelay(secondsToMilliseconds(generated.duration), generated.ease);
	}

	const durationMs =
		typeof options.duration === 'number' && Number.isFinite(options.duration)
			? secondsToMilliseconds(options.duration)
			: DEFAULT_TWEEN_DURATION_MS;

	if (durationMs <= 0) {
		return withDelay(0, noop);
	}

	const hasMultiSegmentEasing = Array.isArray(options.ease) && !isBezierDefinition(options.ease);
	if (hasMultiSegmentEasing || Array.isArray(options.times)) {
		const generated = createGeneratorEasing(
			{ ...options, ease: options.ease ?? easeOut, duration: durationMs },
			100,
			keyframesGenerator
		);
		return withDelay(secondsToMilliseconds(generated.duration), generated.ease);
	}

	const easing = options.ease ? easingDefinitionToFunction(options.ease as Easing) : easeOut;
	return withDelay(durationMs, easing);
}

/**
 * Wraps any Svelte transition function (`fade`, `fly`, `scale`, `slide`, `blur`,
 * or custom) with a Motion transition or generator (`spring`, `inertia`,
 * `spring(0.4, 0.3)`, etc.) so it can be used directly as a Svelte `in:` / `out:`
 * / `transition:` directive or passed to `<motion.div transition={...} />`.
 *
 * Per-call params (`delay`, `duration`, `easing`, `x`, `y`, ...) merge over the
 * Motion-derived defaults.
 *
 * @public
 */
export function createSvelteTransition<
	N extends Element = Element,
	P extends { delay?: number; duration?: number; easing?: EasingFunction } = SvelteTransitionTiming,
>(
	transitionFn: (node: N, params?: P, options?: { direction: 'in' | 'out' | 'both' }) => TransitionConfig,
	motionTransition: MotionTransitionInput
): (
	node: N,
	params?: Omit<P, 'delay' | 'duration' | 'easing'> & Partial<SvelteTransitionTiming>,
	options?: { direction: 'in' | 'out' | 'both' }
) => TransitionConfig {
	const timing = toSvelteTransition(motionTransition);

	return (node, params, options) => {
		const merged = params ? ({ ...timing, ...params } as P) : ({ ...timing } as P);
		return transitionFn(node, merged, options);
	};
}

/**
 * Converts a Svelte `TransitionConfig`, built-in transition params, or
 * `svelte/motion` `TweenOptions` (milliseconds + `easing`) into a Motion `Tween`
 * transition (seconds + `ease`).
 *
 * @public
 */
export function fromSvelteTransition(config: SvelteTransitionInput): Tween {
	const tween: Tween = { type: 'tween' };

	if (typeof config.duration === 'number' && Number.isFinite(config.duration)) {
		tween.duration = millisecondsToSeconds(config.duration);
	}
	if (typeof config.delay === 'number' && Number.isFinite(config.delay)) {
		tween.delay = millisecondsToSeconds(config.delay);
	}
	if (typeof config.easing === 'function') {
		tween.ease = config.easing;
	}

	return tween;
}

/**
 * Converts `svelte/motion`'s `SpringOptions` (60fps dimensionless `stiffness`,
 * `damping`, and `precision`) into Motion's continuous Hooke's-law `Spring`
 * transition (`stiffness`, `damping`, `mass: 1`, `restDelta`).
 *
 * @public
 */
export function fromSvelteSpring(options: SvelteSpringOptions = {}): Spring {
	const stiffness = options.stiffness ?? DEFAULT_SVELTE_SPRING_STIFFNESS;
	const damping = options.damping ?? DEFAULT_SVELTE_SPRING_DAMPING;
	const precision = options.precision ?? DEFAULT_SVELTE_SPRING_PRECISION;

	return {
		type: 'spring',
		stiffness: stiffness * SVELTE_SPRING_FPS * SVELTE_SPRING_FPS,
		damping: damping * SVELTE_SPRING_FPS,
		mass: 1,
		restDelta: precision,
	};
}

/**
 * Extracts a Motion `Transition` object from a `MotionTransition` prop.
 *
 * - Normal Motion `Transition` objects are returned unchanged.
 * - Svelte transition tuples `[fn, params]` whose `params` include timing fields
 *   (`duration`, `delay`, `easing`) are mapped via `fromSvelteTransition`.
 * - Bare Svelte transition functions (or tuples without timing fields) return
 *   `undefined` so Motion property/layout animations fall back to their defaults.
 *
 * @internal
 */
export function resolveMotionTransition(transition: MotionTransition | undefined): Transition | undefined {
	if (!transition) return undefined;
	if (!isSvelteTransitionSpec(transition)) return transition;

	if (Array.isArray(transition)) {
		const params = transition[1];
		if (params && typeof params === 'object') {
			const candidate = params as SvelteTransitionInput;
			const hasTiming =
				(typeof candidate.duration === 'number' && Number.isFinite(candidate.duration)) ||
				(typeof candidate.delay === 'number' && Number.isFinite(candidate.delay)) ||
				typeof candidate.easing === 'function';
			if (hasTiming) {
				return fromSvelteTransition(candidate);
			}
		}
	}

	return undefined;
}

/**
 * Invokes a `SvelteTransitionSpec` (`fn` or `[fn, params]`) on a DOM element.
 *
 * @internal
 */
export function invokeSvelteTransition(
	spec: SvelteTransitionSpec,
	node: Element,
	direction: 'in' | 'out' | 'both'
): TransitionConfig | (() => TransitionConfig) {
	if (typeof spec === 'function') {
		return spec(node, {}, { direction });
	}
	const [fn, params] = spec;
	return fn(node, params ?? {}, { direction });
}

/**
 * Resolves a `TransitionConfig | (() => TransitionConfig)` into a plain
 * `TransitionConfig`.
 *
 * @internal
 */
export function resolveSvelteTransitionConfig(
	result: TransitionConfig | (() => TransitionConfig) | undefined
): TransitionConfig {
	if (!result) return { duration: 0 };
	return typeof result === 'function' ? (result() ?? { duration: 0 }) : result;
}
