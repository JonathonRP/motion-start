import { describe, expect, test, vi } from 'vitest';
import { spring } from '../../../animation/generators/spring/index.js';
import type { Transition } from '../../../animation/types.js';
import { createGeneratorEasing } from '../create-generator-easing.js';

describe('createGeneratorEasing', () => {
	test('caches built-in spring easing results for identical options', () => {
		const options: Transition = { stiffness: 320, damping: 24, mass: 1 };
		const first = createGeneratorEasing(options, 100, spring);
		const second = createGeneratorEasing({ stiffness: 320, damping: 24, mass: 1 }, 100, spring);

		expect(second).toBe(first);
		expect(second.ease).toBe(first.ease);
		expect(second.duration).toBe(first.duration);
		expect(second.type).toBe('keyframes');
		expect(second.ease(0)).toBeCloseTo(0, 5);
		expect(second.ease(1)).toBeCloseTo(1, 5);
	});

	test('computes distinct results when scale, velocity, stiffness, damping, or other spring options change', () => {
		const base = createGeneratorEasing({ stiffness: 200, damping: 20, mass: 1, velocity: 0 }, 100, spring);
		const diffScale = createGeneratorEasing({ stiffness: 200, damping: 20, mass: 1, velocity: 0 }, 2, spring);
		const diffVelocity = createGeneratorEasing({ stiffness: 200, damping: 20, mass: 1, velocity: 500 }, 100, spring);
		const diffStiffness = createGeneratorEasing({ stiffness: 500, damping: 20, mass: 1, velocity: 0 }, 100, spring);
		const diffDamping = createGeneratorEasing({ stiffness: 200, damping: 40, mass: 1, velocity: 0 }, 100, spring);
		const diffDuration = createGeneratorEasing({ duration: 400, bounce: 0.2 }, 100, spring);
		const diffBounce = createGeneratorEasing({ duration: 400, bounce: 0.6 }, 100, spring);
		const diffVisualDuration = createGeneratorEasing({ stiffness: 200, damping: 20, visualDuration: 0.3 }, 100, spring);
		const visualDurationOnly = createGeneratorEasing({ visualDuration: 0.5 }, 100, spring);
		const visualDurationBounceZero = createGeneratorEasing({ visualDuration: 0.5, bounce: 0 }, 100, spring);

		expect(diffScale).not.toBe(base);
		expect(diffVelocity).not.toBe(base);
		expect(diffStiffness).not.toBe(base);
		expect(diffDamping).not.toBe(base);
		expect(diffDuration).not.toBe(base);
		expect(diffBounce).not.toBe(diffDuration);
		expect(diffVisualDuration).not.toBe(base);
		expect(visualDurationOnly.duration).toBe(visualDurationBounceZero.duration);
		expect(visualDurationOnly.ease(0.5)).toBeCloseTo(visualDurationBounceZero.ease(0.5), 6);

		expect(diffStiffness.duration).not.toBe(base.duration);
		expect(diffVelocity.ease(0.2)).not.toBeCloseTo(base.ease(0.2), 3);

		const exactDuration = createGeneratorEasing({ duration: 825, bounce: 0.2 }, 100, spring);
		expect(exactDuration.duration).toBe(0.825);
	});

	test('bypasses cache for custom generator functions', () => {
		const customGenerator = vi.fn((opts) => spring(opts));
		const options: Transition = { stiffness: 180, damping: 18 };

		const first = createGeneratorEasing(options, 100, customGenerator);
		const second = createGeneratorEasing(options, 100, customGenerator);

		expect(customGenerator).toHaveBeenCalledTimes(2);
		expect(second).not.toBe(first);
	});

	test('bypasses cache when options contain callbacks or non-primitive fields', () => {
		const onUpdate = vi.fn();
		const withCallback1 = createGeneratorEasing({ stiffness: 250, damping: 22, onUpdate } as Transition, 100, spring);
		const withCallback2 = createGeneratorEasing({ stiffness: 250, damping: 22, onUpdate } as Transition, 100, spring);
		expect(withCallback2).not.toBe(withCallback1);

		const driver = () => ({ start: vi.fn(), stop: vi.fn(), now: () => 0 });
		const withDriver1 = createGeneratorEasing({ stiffness: 250, damping: 22, driver }, 100, spring);
		const withDriver2 = createGeneratorEasing({ stiffness: 250, damping: 22, driver }, 100, spring);
		expect(withDriver2).not.toBe(withDriver1);

		const withKeyframes1 = createGeneratorEasing(
			{ stiffness: 250, damping: 22, keyframes: [0, 100] } as Transition,
			100,
			spring
		);
		const withKeyframes2 = createGeneratorEasing(
			{ stiffness: 250, damping: 22, keyframes: [0, 100] } as Transition,
			100,
			spring
		);
		expect(withKeyframes2).not.toBe(withKeyframes1);
	});

	test('evicts oldest entry when cache exceeds capacity', () => {
		const oldest = createGeneratorEasing({ stiffness: 10001, damping: 20 }, 100, spring);

		for (let i = 1; i <= 260; i++) {
			createGeneratorEasing({ stiffness: 10001 + i, damping: 20 }, 100, spring);
		}

		const recomputed = createGeneratorEasing({ stiffness: 10001, damping: 20 }, 100, spring);
		expect(recomputed).not.toBe(oldest);
		expect(recomputed.duration).toBe(oldest.duration);
	});
});
