import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Driver } from '../../animation/animators/drivers/types.js';
import type { SpringOptions, ValueAnimationOptions } from '../../animation/types.js';
import { frame, frameData } from '../../frameloop/index.js';
import { time } from '../../frameloop/sync-time.js';
import { motionValue } from '../index.js';
import { springValue } from '../spring-value.js';
import MotionValueReactiveReadsFixture from './MotionValueReactiveReadsFixture.svelte';
import UseSpringFixture from './UseSpringFixture.svelte';

const startedKeyframes: number[][] = [];
const startedConfigs: ValueAnimationOptions<string | number>[] = [];

vi.mock('../../animation/animators/JSAnimation.js', async (importOriginal) => {
	const actual = await importOriginal<typeof import('../../animation/animators/JSAnimation.js')>();

	return {
		...actual,
		animateValue: (options: Parameters<typeof actual.animateValue>[0]) => {
			startedKeyframes.push([...options.keyframes]);
			startedConfigs.push({ ...options, keyframes: [...options.keyframes] });
			return actual.animateValue(options);
		},
	};
});

/**
 * A driver that never ticks, so the animation it drives stays at `time === 0`.
 * This reproduces the case the sampling behaviour exists for: a spring that is
 * retargeted before its previous animation rendered a frame.
 */
const idleDriver: Driver = () => {
	const doNothing = () => undefined;

	return {
		start: doNothing,
		stop: doNothing,
		now: () => (frameData.isProcessing ? frameData.timestamp : time.now()),
	};
};

function createManualDriver() {
	let now = time.now();
	let updateFn: ((timestamp: number) => void) | null = null;

	const driver: Driver = (update) => {
		updateFn = update;
		return {
			start: () => {
				now = time.now();
			},
			stop: () => {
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
	};
}

const nextFrame = () => new Promise<void>((resolve) => frame.postRender(() => resolve()));

let instance: ReturnType<typeof mount> | undefined;

beforeEach(() => {
	startedKeyframes.length = 0;
	startedConfigs.length = 0;
});

afterEach(async () => {
	if (instance) await unmount(instance);
	instance = undefined;
	document.body.innerHTML = '';
});

describe('useSpring', () => {
	it('samples the in-flight spring when retargeted before it has rendered a frame', async () => {
		const component = mount(UseSpringFixture, {
			target: document.body,
			props: {
				config: { stiffness: 200, damping: 10, driver: idleDriver } as SpringOptions,
			},
		});
		instance = component;
		flushSync();

		const { spring } = component;

		spring.set(100);
		await nextFrame();

		expect(startedKeyframes).toEqual([[0, 100]]);
		expect(spring.get()).toBe(0);

		// The first animation has not rendered a frame yet, so retargeting must
		// sample it forward and start the replacement from that position.
		spring.set(50);
		await nextFrame();

		expect(startedKeyframes).toHaveLength(2);

		const [, retargetKeyframes] = startedKeyframes;

		expect(retargetKeyframes[1]).toBe(50);
		expect(retargetKeyframes[0]).toBeGreaterThan(0);
		expect(retargetKeyframes[0]).toBe(spring.get());
	});

	it('updates reactive .current readers on animated frames, .set(), and .jump()', async () => {
		const manual = createManualDriver();
		const oncurrent = vi.fn();

		const component = mount(UseSpringFixture, {
			target: document.body,
			props: {
				config: { stiffness: 200, damping: 20, driver: manual.driver } as SpringOptions,
				oncurrent,
			},
		});
		instance = component;
		flushSync();

		expect(oncurrent).toHaveBeenLastCalledWith(0);

		const { spring } = component;
		spring.set(100);
		await nextFrame();

		manual.step(16);
		flushSync();

		const animatedValue = spring.get();
		expect(animatedValue).toBeGreaterThan(0);
		expect(oncurrent).toHaveBeenLastCalledWith(animatedValue);

		spring.jump(250);
		flushSync();

		expect(oncurrent).toHaveBeenLastCalledWith(250);
	});

	it('sets immediately without animating when MotionConfig isStatic is true', async () => {
		const source = motionValue('100px');
		const component = mount(UseSpringFixture, {
			target: document.body,
			props: {
				source,
				isStatic: true,
				config: { stiffness: 200, damping: 10, driver: idleDriver } as SpringOptions,
			},
		});
		instance = component;
		flushSync();

		const { spring } = component;
		expect(spring.get()).toBe(100);

		spring.set(250);
		await nextFrame();

		expect(startedKeyframes).toHaveLength(0);
		expect(spring.get()).toBe(250);

		source.set('320px');
		await nextFrame();

		expect(startedKeyframes).toHaveLength(0);
		expect(spring.get()).toBe(320);
	});

	it('reacts to dynamic config changes', async () => {
		const props = $state({
			config: { stiffness: 200, damping: 10, driver: idleDriver } as SpringOptions,
		});

		const component = mount(UseSpringFixture, {
			target: document.body,
			props,
		});
		instance = component;
		flushSync();

		const { spring } = component;

		spring.set(100);
		await nextFrame();

		expect(startedConfigs).toHaveLength(1);
		expect(startedConfigs[0].stiffness).toBe(200);
		expect(startedConfigs[0].damping).toBe(10);

		props.config = { stiffness: 500, damping: 35, driver: idleDriver } as SpringOptions;
		flushSync();

		spring.set(200);
		await nextFrame();

		expect(startedConfigs).toHaveLength(2);
		expect(startedConfigs[1].stiffness).toBe(500);
		expect(startedConfigs[1].damping).toBe(35);
	});

	it('tracks string/unit and numeric source MotionValues and cleans up on unmount', async () => {
		const source = motionValue('100px');
		const component = mount(UseSpringFixture, {
			target: document.body,
			props: {
				source,
				config: { stiffness: 200, damping: 10, driver: idleDriver } as SpringOptions,
			},
		});
		instance = component;
		flushSync();

		const { spring } = component;
		expect(spring.get()).toBe(100);

		source.set('50');
		await nextFrame();

		expect(startedKeyframes).toEqual([[100, 50]]);

		// Schedule another update and unmount before the frame runs — pending
		// frame.update must be cancelled and source listener unsubscribed.
		source.set('200px');
		await unmount(component);
		instance = undefined;
		await nextFrame();

		expect(startedKeyframes).toHaveLength(1);

		source.set('300px');
		await nextFrame();

		expect(startedKeyframes).toHaveLength(1);
	});

	it('updates reactive .current readers through standalone springValue', async () => {
		const manual = createManualDriver();
		const spring = springValue(0, {
			stiffness: 200,
			damping: 20,
			driver: manual.driver,
		} as SpringOptions);
		const oncurrent = vi.fn();

		const component = mount(MotionValueReactiveReadsFixture, {
			target: document.body,
			props: {
				value: spring,
				oncurrent,
				onget: vi.fn(),
			},
		});
		instance = component;
		flushSync();

		expect(oncurrent).toHaveBeenLastCalledWith(0);

		spring.set(100);
		await nextFrame();

		manual.step(16);
		flushSync();

		const animatedValue = spring.get();
		expect(animatedValue).toBeGreaterThan(0);
		expect(oncurrent).toHaveBeenLastCalledWith(animatedValue);

		spring.jump(42);
		flushSync();

		expect(oncurrent).toHaveBeenLastCalledWith(42);

		spring.destroy();
	});
});
