import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Driver } from '../../animation/animators/drivers/types.js';
import type { SpringOptions, ValueAnimationOptions } from '../../animation/types.js';
import { frame, frameData } from '../../frameloop/index.js';
import { time } from '../../frameloop/sync-time.js';
import { attachFollow, followValue } from '../follow-value.js';
import { motionValue } from '../index.js';
import { attachSpring, springValue } from '../spring-value.js';

const startedOptions: ValueAnimationOptions<string | number>[] = [];

vi.mock('../../animation/animators/JSAnimation.js', async (importOriginal) => {
	const actual = await importOriginal<typeof import('../../animation/animators/JSAnimation.js')>();

	return {
		...actual,
		animateValue: (options: Parameters<typeof actual.animateValue>[0]) => {
			startedOptions.push({ ...options, keyframes: [...options.keyframes] });
			return actual.animateValue(options);
		},
	};
});

/**
 * A driver that never ticks on its own, so the animation stays at `time === 0`
 * until sampled or explicitly stepped.
 */
const idleDriver: Driver = () => {
	const doNothing = () => undefined;

	return {
		start: doNothing,
		stop: doNothing,
		now: () => (frameData.isProcessing ? frameData.timestamp : time.now()),
	};
};

/**
 * A controllable driver for stepping animations deterministically in unit tests.
 */
function createManualDriver() {
	let now = time.now();
	let updateFn: ((timestamp: number) => void) | null = null;
	let stopped = false;

	const driver: Driver = (update) => {
		updateFn = update;
		stopped = false;
		return {
			start: () => {
				now = time.now();
				stopped = false;
			},
			stop: () => {
				stopped = true;
				updateFn = null;
			},
			now: () => now,
		};
	};

	return {
		driver,
		step(deltaMs: number) {
			now += deltaMs;
			updateFn?.(now);
		},
		isStopped() {
			return stopped;
		},
	};
}

const nextFrame = () => new Promise<void>((resolve) => frame.postRender(() => resolve()));

beforeEach(() => {
	startedOptions.length = 0;
});

afterEach(() => {
	startedOptions.length = 0;
});

describe('followValue / attachFollow', () => {
	it('works standalone outside Svelte with initial value, .set(), and .jump()', async () => {
		const manual = createManualDriver();
		const x = followValue(10, {
			type: 'keyframes',
			duration: 100,
			ease: 'linear',
			driver: manual.driver,
		});

		expect(x.get()).toBe(10);

		x.set(110);
		await nextFrame();

		expect(startedOptions).toHaveLength(1);
		expect(startedOptions[0].keyframes).toEqual([10, 110]);
		expect(startedOptions[0].type).toBe('keyframes');

		manual.step(50);
		expect(x.get()).toBeCloseTo(60, 4);

		// jump sets immediately, stops active animation, and keeps attachment alive
		x.jump(25);
		expect(x.get()).toBe(25);
		expect(manual.isStopped()).toBe(true);

		x.set(75);
		await nextFrame();

		expect(startedOptions).toHaveLength(2);
		expect(startedOptions[1].keyframes).toEqual([25, 75]);

		manual.step(100);
		expect(x.get()).toBe(75);

		x.destroy();
	});

	it('tracks a numeric or unit string source MotionValue', async () => {
		const manual = createManualDriver();
		const source = motionValue('10px');
		const followed = followValue(source, {
			type: 'keyframes',
			duration: 100,
			ease: 'linear',
			driver: manual.driver,
		});

		expect(followed.get()).toBe('10px');

		source.set('110px');
		await nextFrame();

		expect(startedOptions).toHaveLength(1);
		expect(startedOptions[0].keyframes).toEqual([10, 110]);

		manual.step(50);
		expect(followed.get()).toBe('60px');

		manual.step(50);
		expect(followed.get()).toBe('110px');

		followed.destroy();
	});

	it('samples the in-flight animation when retargeted before it has rendered a frame', async () => {
		const x = followValue(0, {
			type: 'spring',
			stiffness: 200,
			damping: 10,
			driver: idleDriver,
		});

		x.set(100);
		await nextFrame();

		expect(startedOptions).toHaveLength(1);
		expect(startedOptions[0].keyframes).toEqual([0, 100]);
		expect(x.get()).toBe(0);

		x.set(50);
		await nextFrame();

		expect(startedOptions).toHaveLength(2);
		expect(startedOptions[1].keyframes[1]).toBe(50);
		expect(startedOptions[1].keyframes[0]).toBeGreaterThan(0);
		expect(startedOptions[1].keyframes[0]).toBe(x.get());

		x.destroy();
	});

	it('cancels pending frame.update on teardown and unsubscribes from source', async () => {
		const source = motionValue(0);
		const target = motionValue(0);
		const stop = attachFollow(target, source, {
			type: 'spring',
			stiffness: 200,
			damping: 10,
			driver: idleDriver,
		});

		// Schedule a frame.update via source change, then immediately tear down
		source.set(100);
		stop();
		await nextFrame();

		expect(startedOptions).toHaveLength(0);
		expect(target.get()).toBe(0);

		// Subsequent source updates must not trigger animations
		source.set(200);
		await nextFrame();

		expect(startedOptions).toHaveLength(0);
		expect(target.get()).toBe(0);
	});

	it('cancels pending frame.update on jump without overwriting the jumped value', async () => {
		const x = followValue(0, {
			type: 'spring',
			stiffness: 200,
			damping: 10,
			driver: idleDriver,
		});

		x.set(100);
		x.jump(42);
		await nextFrame();

		expect(startedOptions).toHaveLength(0);
		expect(x.get()).toBe(42);

		x.destroy();
	});

	it('cleans up pending frame.update and source subscription on destroy()', async () => {
		const source = motionValue(0);
		const derived = followValue(source, {
			type: 'spring',
			stiffness: 200,
			damping: 10,
			driver: idleDriver,
		});

		source.set(100);
		derived.destroy();
		await nextFrame();

		expect(startedOptions).toHaveLength(0);

		source.set(250);
		await nextFrame();

		expect(startedOptions).toHaveLength(0);
	});
});

describe('springValue / attachSpring', () => {
	it('delegates to followValue with spring defaults', async () => {
		const x = springValue(0, { stiffness: 300, damping: 20, driver: idleDriver } as SpringOptions);

		x.set(100);
		await nextFrame();

		expect(startedOptions).toHaveLength(1);
		expect(startedOptions[0]).toMatchObject({
			keyframes: [0, 100],
			type: 'spring',
			restDelta: 0.001,
			restSpeed: 0.01,
			stiffness: 300,
			damping: 20,
		});

		x.destroy();
	});

	it('attachSpring tracks a source MotionValue and returns a working teardown', async () => {
		const manual = createManualDriver();
		const source = motionValue(0);
		const target = motionValue(0);
		const stop = attachSpring(target, source, {
			stiffness: 200,
			damping: 20,
			driver: manual.driver,
		} as SpringOptions);

		source.set(100);
		await nextFrame();

		expect(startedOptions).toHaveLength(1);
		expect(startedOptions[0].type).toBe('spring');

		manual.step(16);
		expect(target.get()).toBeGreaterThan(0);

		stop();
		expect(manual.isStopped()).toBe(true);

		source.set(500);
		await nextFrame();
		expect(startedOptions).toHaveLength(1);
	});

	it('forwards visualDuration and negative bounce to the spring animation', async () => {
		const manual = createManualDriver();
		const x = springValue(0, {
			visualDuration: 0.3,
			bounce: -0.5,
			driver: manual.driver,
		} as SpringOptions);

		x.set(100);
		await nextFrame();

		expect(startedOptions).toHaveLength(1);
		expect(startedOptions[0]).toMatchObject({
			keyframes: [0, 100],
			type: 'spring',
			visualDuration: 0.3,
			bounce: -0.5,
		});

		manual.step(300);
		expect(x.get()).toBeCloseTo(96.68, 1);

		manual.step(1000);
		expect(x.get()).toBe(100);

		x.destroy();
	});
});
