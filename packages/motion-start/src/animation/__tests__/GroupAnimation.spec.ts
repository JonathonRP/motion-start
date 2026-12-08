/**
 * Based on framer-motion tests
 * https://github.com/motiondivision/motion
 * Ported from packages/framer-motion/src/animation/__tests__/GroupPlaybackControls.test.ts
 */

import { describe, expect, test, vi } from 'vitest';
import { GroupAnimation } from '../GroupAnimation.js';
import { GroupAnimationWithThen } from '../GroupAnimationWithThen.js';
import { animateValue } from '../animators/JSAnimation.js';
import { syncDriver, withTimeout } from '../animators/__tests__/utils.js';
import type { AnimationPlaybackControls } from '../types.js';

function createTestAnimationControls(partialControls?: Partial<AnimationPlaybackControls>): AnimationPlaybackControls {
	return {
		time: 1,
		speed: 1,
		duration: 10,
		startTime: 0,
		state: 'running',
		stop: () => {},
		play: () => {},
		pause: () => {},
		then: (resolve: VoidFunction) => {
			return Promise.resolve().then(resolve);
		},
		complete: () => {},
		cancel: () => {},
		...partialControls,
	};
}

describe('GroupAnimation', () => {
	test('does not expose .then() directly on base GroupAnimation', () => {
		const group = new GroupAnimation([createTestAnimationControls()]);

		expect('then' in group).toBe(false);
		expect(group.finished).toBeInstanceOf(Promise);
	});

	test('reads state from the first animation and defaults to idle when empty', () => {
		const paused = createTestAnimationControls({ state: 'paused' });
		expect(new GroupAnimation([paused]).state).toBe('paused');
		expect(new GroupAnimation([]).state).toBe('idle');
	});

	test('getAll and setAll read and propagate properties across all animations', () => {
		const a = createTestAnimationControls({ time: 2, speed: 1 });
		const b = createTestAnimationControls({ time: 4, speed: 1 });
		const group = new GroupAnimation([a, b]);

		expect(group.getAll('time')).toBe(2);
		group.setAll('speed', 3);
		expect(a.speed).toBe(3);
		expect(b.speed).toBe(3);
	});

	test('calls flatten on all animations that implement it', () => {
		const flattenA = vi.fn();
		const a = createTestAnimationControls({ flatten: flattenA });
		const b = createTestAnimationControls();
		const group = new GroupAnimation([a, b]);

		group.flatten();

		expect(flattenA).toHaveBeenCalledOnce();
	});

	test('resolves finished promise when all animations complete', async () => {
		const a = animateValue({
			keyframes: [0, 100],
			duration: 100,
			ease: 'linear',
			driver: syncDriver(20),
		});
		const b = animateValue({
			keyframes: [0, 100],
			duration: 100,
			ease: 'linear',
			driver: syncDriver(20),
		});

		const group = new GroupAnimation([a, b]);
		await withTimeout(group.finished, 'GroupAnimation.finished never resolved');
		await withTimeout(group.finished, 'GroupAnimation.finished after completion never resolved');
	});
});

describe('GroupAnimationWithThen', () => {
	test('Filters undefined animations', () => {
		const a: AnimationPlaybackControls = createTestAnimationControls();

		const controls = new GroupAnimationWithThen([undefined, a]);

		expect(controls.animations[0]).toBe(a);
	});

	test('Gets time', () => {
		const a: AnimationPlaybackControls = createTestAnimationControls({
			time: 5,
		});

		const controls = new GroupAnimationWithThen([a]);

		expect(controls.time).toBe(5);
	});

	test('Sets time', () => {
		const a: AnimationPlaybackControls = createTestAnimationControls({
			time: 5,
		});

		const b: AnimationPlaybackControls = createTestAnimationControls({
			time: 5,
		});

		const controls = new GroupAnimationWithThen([a, b]);

		controls.time = 1;

		expect(a.time).toBe(1);
		expect(b.time).toBe(1);
	});

	test('Calls play on all animations', () => {
		const a: AnimationPlaybackControls = createTestAnimationControls({
			time: 5,
			play: vi.fn(),
		});

		const b: AnimationPlaybackControls = createTestAnimationControls({
			time: 5,
			play: vi.fn(),
		});

		const controls = new GroupAnimationWithThen([a, b]);

		controls.play();

		expect(a.play).toHaveBeenCalledTimes(1);
		expect(b.play).toHaveBeenCalledTimes(1);
	});

	test('Calls pause on all animations', () => {
		const a: AnimationPlaybackControls = createTestAnimationControls({
			time: 5,
			pause: vi.fn(),
		});

		const b: AnimationPlaybackControls = createTestAnimationControls({
			time: 5,
			pause: vi.fn(),
		});

		const controls = new GroupAnimationWithThen([a, b]);

		controls.pause();

		expect(a.pause).toHaveBeenCalledTimes(1);
		expect(b.pause).toHaveBeenCalledTimes(1);
	});

	test('.then() returns Promise', () => {
		const controls = new GroupAnimationWithThen([]);
		controls.then(() => {}).then(() => {});
	});

	test('Resolves if all promises are already resolved', async () => {
		const aOnComplete = vi.fn();
		const a: AnimationPlaybackControls = createTestAnimationControls({});

		const bOnComplete = vi.fn();
		const b: AnimationPlaybackControls = createTestAnimationControls({});

		a.then(() => aOnComplete());
		b.then(() => bOnComplete());

		const controls = new GroupAnimationWithThen([a, b]);

		await controls;

		expect(aOnComplete).toHaveBeenCalled();
		expect(bOnComplete).toHaveBeenCalled();
	});

	test('Resolves when all promises are resolved', async () => {
		const aOnComplete = vi.fn();
		const a: AnimationPlaybackControls = createTestAnimationControls({});

		const bOnComplete = vi.fn();
		const b: AnimationPlaybackControls = createTestAnimationControls({});

		a.then(() => aOnComplete());
		b.then(() => bOnComplete());

		const controls = new GroupAnimationWithThen([a, b]);

		await controls;

		expect(aOnComplete).toHaveBeenCalled();
		expect(bOnComplete).toHaveBeenCalled();
	});

	test('Calls cancel on all animations', async () => {
		const a = createTestAnimationControls({
			cancel: vi.fn(),
		});
		const b = createTestAnimationControls({
			cancel: vi.fn(),
		});

		const controls = new GroupAnimationWithThen([a, b]);

		controls.cancel();

		expect(a.cancel).toHaveBeenCalled();
		expect(b.cancel).toHaveBeenCalled();
	});

	test('Calls complete on all animations', async () => {
		const a = createTestAnimationControls({
			complete: vi.fn(),
		});
		const b = createTestAnimationControls({
			complete: vi.fn(),
		});

		const controls = new GroupAnimationWithThen([a, b]);

		controls.complete();

		expect(a.complete).toHaveBeenCalled();
		expect(b.complete).toHaveBeenCalled();
	});

	test('Gets speed on all animations', async () => {
		const a = createTestAnimationControls({
			speed: 2,
		});
		const b = createTestAnimationControls({
			speed: 2,
		});

		const controls = new GroupAnimationWithThen([a, b]);

		expect(controls.speed).toEqual(2);
	});

	test('Sets speed on all animations', async () => {
		const a = createTestAnimationControls({
			speed: 2,
		});
		const b = createTestAnimationControls({
			speed: 2,
		});

		const controls = new GroupAnimationWithThen([a, b]);

		controls.speed = -1;
		expect(a.speed).toEqual(-1);
		expect(b.speed).toEqual(-1);
	});

	test('Gets correct startTime', async () => {
		const a = createTestAnimationControls({
			startTime: 2,
		});
		const b = createTestAnimationControls({
			startTime: 2,
		});

		const controls = new GroupAnimationWithThen([a, b]);

		expect(controls.startTime).toEqual(2);
	});

	test('Gets max duration', async () => {
		const a = createTestAnimationControls({
			duration: 3,
		});
		const b = createTestAnimationControls({
			duration: 2,
		});
		const c = createTestAnimationControls({
			duration: 1,
		});

		const controls = new GroupAnimationWithThen([a, b, c]);

		expect(controls.duration).toEqual(3);
	});

	test('Returns zero for no animations', async () => {
		const controls = new GroupAnimationWithThen([]);

		expect(controls.duration).toEqual(0);
	});

	/**
	 * Regression tests for https://github.com/motiondivision/motion/issues/3145
	 * and https://github.com/motiondivision/motion/issues/3144
	 *
	 * The group used to hand the member controls straight to Promise.all, which
	 * consumed each member's finished promise once. Awaiting the group after it
	 * had completed would then wait on promises that never resolve.
	 */
	describe('finished promise', () => {
		const createAnimation = () =>
			animateValue({
				keyframes: [0, 100],
				duration: 100,
				ease: 'linear',
				driver: syncDriver(20),
			});

		test('await resolves once all animations complete', async () => {
			const controls = new GroupAnimationWithThen([createAnimation(), createAnimation()]);

			await withTimeout(controls, 'await of a running group never resolved');
		});

		test('a second await after natural completion still resolves', async () => {
			const controls = new GroupAnimationWithThen([createAnimation(), createAnimation()]);

			await withTimeout(controls, 'first await never resolved');
			await withTimeout(controls, 'await after completion never resolved');
			await withTimeout(controls.finished, '.finished after completion never resolved');
		});

		test('.then() fires after natural completion', async () => {
			const controls = new GroupAnimationWithThen([createAnimation(), createAnimation()]);

			await withTimeout(controls, 'first await never resolved');

			const onFinished = vi.fn();

			await withTimeout(
				new Promise<void>((resolve) => {
					controls.then(() => {
						onFinished();
						resolve();
					});
				}),
				'.then() after completion never fired'
			);

			expect(onFinished).toHaveBeenCalledTimes(1);
		});

		test('An empty group resolves immediately', async () => {
			const controls = new GroupAnimationWithThen([]);

			await withTimeout(controls, 'await of an empty group never resolved');
			await withTimeout(controls, 'second await of an empty group never resolved');
			await withTimeout(controls.finished, '.finished of an empty group never resolved');
		});

		test('Falls back to members that do not expose finished', async () => {
			const a = createTestAnimationControls();
			const b = createTestAnimationControls();

			expect(a.finished).toBeUndefined();

			const controls = new GroupAnimationWithThen([a, b]);

			await withTimeout(controls, 'await of a legacy-member group never resolved');
			await withTimeout(controls, 'second await of a legacy-member group never resolved');
		});
	});
});
