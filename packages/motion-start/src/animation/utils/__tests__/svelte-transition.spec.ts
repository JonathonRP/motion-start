import { cubicOut } from 'svelte/easing';
import { fade, fly } from 'svelte/transition';
import { describe, expect, test, vi } from 'vitest';
import { spring } from '../../generators/spring/index.js';
import type { GeneratorFactory } from '../../types.js';
import {
	createSvelteTransition,
	fromSvelteSpring,
	fromSvelteTransition,
	invokeSvelteTransition,
	isSvelteTransitionSpec,
	resolveMotionTransition,
	toSvelteTransition,
} from '../svelte-transition.js';

describe('toSvelteTransition', () => {
	test('maps a spring Transition (physics) to ms duration and Svelte easing', () => {
		const result = toSvelteTransition({ type: 'spring', stiffness: 300, damping: 20, delay: 0.1 });

		expect(result.delay).toBe(100);
		expect(result.duration).toBeGreaterThan(200);
		expect(result.duration).toBeLessThan(2000);
		expect(result.easing(0)).toBeCloseTo(0, 3);
		expect(result.easing(1)).toBeCloseTo(1, 2);
		// Underdamped spring overshoots 1 before settling
		let maxSample = 0;
		for (let i = 1; i < 40; i++) {
			maxSample = Math.max(maxSample, result.easing(i / 40));
		}
		expect(maxSample).toBeGreaterThan(1);
	});

	test('maps a visualDuration + bounce spring Transition', () => {
		const result = toSvelteTransition({ type: 'spring', visualDuration: 0.4, bounce: 0.3 });

		expect(result.delay).toBeUndefined();
		expect(result.duration).toBeGreaterThan(400);
		expect(result.easing(0)).toBeCloseTo(0, 3);
		expect(result.easing(1)).toBeCloseTo(1, 2);
	});

	test('preserves exact duration for a duration-based spring Transition (seconds -> ms)', () => {
		const result = toSvelteTransition({ type: 'spring', duration: 0.825, bounce: 0.2 });

		expect(result.duration).toBe(825);
		expect(result.easing(0)).toBeCloseTo(0, 3);
		expect(result.easing(1)).toBe(1);
	});

	test('maps a spring() generator instance directly', () => {
		const result = toSvelteTransition(spring(0.35, 0.25));

		expect(result.duration).toBeGreaterThan(300);
		expect(result.easing(0)).toBeCloseTo(0, 3);
		expect(result.easing(1)).toBeCloseTo(1, 2);
	});

	test('maps a custom GeneratorFactory passed directly or via type', () => {
		const quadratic: GeneratorFactory = ({ keyframes }) => {
			const [from, to] = keyframes as number[];
			return {
				calculatedDuration: 500,
				next: (t) => {
					const p = Math.min(1, Math.max(0, t / 500));
					return { value: from + (to - from) * p * p, done: t >= 500 };
				},
			};
		};

		const fromFactory = toSvelteTransition(quadratic);
		expect(fromFactory.duration).toBe(500);
		expect(fromFactory.easing(0.5)).toBeCloseTo(0.25, 3);

		const fromObject = toSvelteTransition({ type: quadratic, delay: 0.05 });
		expect(fromObject.delay).toBe(50);
		expect(fromObject.duration).toBe(500);
		expect(fromObject.easing(0.5)).toBeCloseTo(0.25, 3);
	});

	test('maps inertia / decay transitions via the inertia generator and normalizes actual endpoints', () => {
		const bounded = toSvelteTransition({ type: 'inertia', velocity: 200, min: 0, max: 100 });
		expect(bounded.duration).toBeGreaterThan(0);
		expect(bounded.easing(0)).toBeCloseTo(0, 3);
		expect(bounded.easing(1)).toBeCloseTo(1, 2);

		// Without max: 100, inertia settles at 160 — endpoint must still normalize to 1
		const unbounded = toSvelteTransition({ type: 'inertia', velocity: 200 });
		expect(unbounded.duration).toBeGreaterThan(0);
		expect(unbounded.easing(0)).toBeCloseTo(0, 3);
		expect(unbounded.easing(1)).toBeCloseTo(1, 3);
	});

	test('keeps default easeOut consistent when times offsets are provided without ease', () => {
		const plain = toSvelteTransition({ duration: 1 });
		const withTimes = toSvelteTransition({ duration: 1, times: [0, 1] });

		expect(withTimes.duration).toBe(1000);
		expect(withTimes.easing(0.25)).toBeCloseTo(plain.easing(0.25), 3);
		expect(withTimes.easing(0.5)).toBeCloseTo(plain.easing(0.5), 3);
		expect(withTimes.easing(0.75)).toBeCloseTo(plain.easing(0.75), 3);
	});

	test('maps tween transitions (named easing, cubic bezier, and Svelte easing functions)', () => {
		const named = toSvelteTransition({ type: 'tween', duration: 0.4, ease: 'easeInOut', delay: 0.05 });
		expect(named.delay).toBe(50);
		expect(named.duration).toBe(400);
		expect(named.easing(0)).toBe(0);
		expect(named.easing(0.5)).toBeCloseTo(0.5, 4);
		expect(named.easing(1)).toBe(1);

		const bezier = toSvelteTransition({ duration: 0.25, ease: [0, 0, 1, 1] });
		expect(bezier.duration).toBe(250);
		expect(bezier.easing(0.4)).toBeCloseTo(0.4, 3);

		const customFn = toSvelteTransition({ duration: 0.5, ease: cubicOut });
		expect(customFn.duration).toBe(500);
		expect(customFn.easing).toBe(cubicOut);
	});

	test('maps type: false to an instant zero-duration Svelte transition', () => {
		const instant = toSvelteTransition({ type: false, delay: 0.02 });
		expect(instant.delay).toBe(20);
		expect(instant.duration).toBe(0);
		expect(instant.easing(0.5)).toBe(0.5);
	});

	test('maps spring physics options even when type is omitted', () => {
		const implicitSpring = toSvelteTransition({ visualDuration: 0.3, bounce: 0 });
		expect(implicitSpring.duration).toBeGreaterThan(250);
		expect(implicitSpring.easing(1)).toBeCloseTo(1, 2);
	});
});

describe('createSvelteTransition', () => {
	test('wraps a Svelte transition function with Motion spring timing and allows per-call overrides', () => {
		const mockTransition = vi.fn(
			(_node: Element, params?: { y?: number; duration?: number; easing?: (t: number) => number }) => ({
				duration: params?.duration ?? 400,
				easing: params?.easing,
			})
		);

		const springFly = createSvelteTransition(mockTransition, {
			type: 'spring',
			duration: 0.6,
			bounce: 0.2,
		});

		const el = document.createElement('div');
		const cfg = springFly(el, { y: 24 });

		expect(mockTransition).toHaveBeenCalledTimes(1);
		expect(mockTransition.mock.calls[0][1]?.y).toBe(24);
		expect(cfg.duration).toBe(600);
		expect(typeof cfg.easing).toBe('function');

		// Per-call override wins
		const overridden = springFly(el, { y: 12, duration: 250 });
		expect(overridden.duration).toBe(250);
	});

	test('works with built-in Svelte transitions like fly and fade', () => {
		const springFade = createSvelteTransition(fade, { type: 'spring', duration: 0.5, bounce: 0.1 });
		const springFly = createSvelteTransition(fly, spring(0.35, 0.2));

		const el = document.createElement('div');
		const fadeCfg = springFade(el);
		const flyCfg = springFly(el, { y: 16 });

		expect(fadeCfg.duration).toBe(500);
		expect(typeof fadeCfg.css).toBe('function');
		expect(flyCfg.duration).toBeGreaterThan(300);
		expect(typeof flyCfg.css).toBe('function');
	});
});

describe('fromSvelteTransition and fromSvelteSpring', () => {
	test('converts Svelte TransitionConfig / TweenOptions (ms) into Motion Tween (seconds)', () => {
		const tween = fromSvelteTransition({ duration: 400, delay: 100, easing: cubicOut });

		expect(tween).toEqual({
			type: 'tween',
			duration: 0.4,
			delay: 0.1,
			ease: cubicOut,
		});
	});

	test('ignores non-numeric duration callbacks from Svelte TweenOptions/DrawParams', () => {
		const tween = fromSvelteTransition({
			duration: (len: number) => len * 2,
			easing: cubicOut,
		});

		expect(tween).toEqual({
			type: 'tween',
			ease: cubicOut,
		});
	});

	test('converts svelte/motion SpringOptions (60fps units) into Motion Hooke spring physics', () => {
		const defaults = fromSvelteSpring();
		expect(defaults).toEqual({
			type: 'spring',
			stiffness: 0.15 * 3600,
			damping: 0.8 * 60,
			mass: 1,
			restDelta: 0.01,
		});

		const bouncy = fromSvelteSpring({ stiffness: 0.1, damping: 0.25, precision: 0.005 });
		expect(bouncy).toEqual({
			type: 'spring',
			stiffness: 360,
			damping: 15,
			mass: 1,
			restDelta: 0.005,
		});
	});
});

describe('isSvelteTransitionSpec and resolveMotionTransition', () => {
	test('detects bare Svelte transition functions and [fn, params] tuples', () => {
		expect(isSvelteTransitionSpec(fade)).toBe(true);
		expect(isSvelteTransitionSpec([fly, { y: 20 }])).toBe(true);
		expect(isSvelteTransitionSpec([fade])).toBe(true);
		expect(isSvelteTransitionSpec({ duration: 0.3 })).toBe(false);
		expect(isSvelteTransitionSpec(undefined)).toBe(false);
		expect(isSvelteTransitionSpec(['not-a-fn'])).toBe(false);
	});

	test('resolves Svelte transition tuple timing for Motion animations while returning undefined for bare functions', () => {
		expect(resolveMotionTransition(fade)).toBeUndefined();
		expect(resolveMotionTransition([fly, { y: 20 }])).toBeUndefined();
		expect(resolveMotionTransition([fly, { y: 20, duration: 300, delay: 50, easing: cubicOut }])).toEqual({
			type: 'tween',
			duration: 0.3,
			delay: 0.05,
			ease: cubicOut,
		});

		const nativeTransition = { type: 'spring' as const, visualDuration: 0.4 };
		expect(resolveMotionTransition(nativeTransition)).toBe(nativeTransition);
	});

	test('invokeSvelteTransition supplies an empty params object when params are omitted', () => {
		const el = document.createElement('div');
		const destructuring = (_node: Element, { duration = 200 }: { duration?: number }) => ({ duration });

		expect(invokeSvelteTransition(destructuring, el, 'in')).toEqual({ duration: 200 });
		expect(invokeSvelteTransition([destructuring], el, 'out')).toEqual({ duration: 200 });
		expect(invokeSvelteTransition([destructuring, { duration: 450 }], el, 'in')).toEqual({ duration: 450 });
	});
});
