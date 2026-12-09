/**
 * Based on Motion's post-v11 WAAPI and AsyncMotionValueAnimation behavior.
 * https://github.com/motiondivision/motion/blob/main/packages/motion-dom/src/animation/AsyncMotionValueAnimation.ts
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { KeyframeResolver } from '../../../render/utils/KeyframesResolver.js';
import { MotionGlobalConfig } from '../../../utils/GlobalConfig.js';
import { motionValue } from '../../../value/index.js';
import { AsyncMotionValueAnimation } from '../AsyncMotionValueAnimation.js';
import { JSAnimation } from '../JSAnimation.js';
import { NativeAnimationExtended } from '../waapi/NativeAnimationExtended.js';
import { NativeAnimationWrapper } from '../waapi/NativeAnimationWrapper.js';
import { persistentSyncDriver, syncDriver, withTimeout } from './utils.js';

const originalAnimateDescriptor =
	typeof Element !== 'undefined' ? Object.getOwnPropertyDescriptor(Element.prototype, 'animate') : undefined;

function restoreWaapi() {
	vi.restoreAllMocks();
	MotionGlobalConfig.instantAnimations = false;

	if (originalAnimateDescriptor) {
		Object.defineProperty(Element.prototype, 'animate', originalAnimateDescriptor);
	} else {
		Reflect.deleteProperty(Element.prototype, 'animate');
	}
}

class AsyncKeyframesResolver extends KeyframeResolver<number> {
	constructor(...args: [any, any, any, any, any]) {
		super(...args, true);
	}
}

describe.skipIf(typeof Element === 'undefined')('AsyncMotionValueAnimation', () => {
	afterEach(restoreWaapi);

	function createMockAnimation(duration = 100) {
		let playState: AnimationPlayState = 'running';

		const nativeAnimation = {
			currentTime: 0,
			playbackRate: 1,
			get playState() {
				return playState;
			},
			startTime: 0,
			onfinish: null as ((event: AnimationPlaybackEvent) => void) | null,
			effect: {
				getTiming: () => ({ duration }),
			},
			play: vi.fn(() => {
				playState = 'running';
			}),
			pause: vi.fn(() => {
				playState = 'paused';
			}),
			finish: vi.fn(() => {
				playState = 'finished';
				nativeAnimation.onfinish?.(new Event('finish') as AnimationPlaybackEvent);
			}),
			cancel: vi.fn(() => {
				playState = 'idle';
			}),
		} as unknown as Animation;

		return nativeAnimation;
	}

	test('commits the final style before cancelling a finished WAAPI animation', () => {
		const element = document.createElement('div');
		element.style.opacity = '1';
		let playState: AnimationPlayState = 'running';

		const nativeAnimation = {
			currentTime: 0,
			playbackRate: 1,
			get playState() {
				return playState;
			},
			startTime: 0,
			onfinish: null as ((event: AnimationPlaybackEvent) => void) | null,
			play: vi.fn(),
			pause: vi.fn(),
			finish: vi.fn(() => {
				playState = 'finished';
				nativeAnimation.onfinish?.(new Event('finish') as AnimationPlaybackEvent);
			}),
			cancel: vi.fn(() => {
				expect(element.style.opacity).toBe('0');
				playState = 'idle';
			}),
		} as unknown as Animation;

		Element.prototype.animate = vi.fn(() => nativeAnimation);

		const opacity = motionValue(1, {
			owner: {
				current: element,
				getProps: () => ({}),
			},
		});
		const animation = new AsyncMotionValueAnimation({
			name: 'opacity',
			motionValue: opacity,
			keyframes: [1, 0],
			duration: 100,
		});

		animation.complete();

		expect(animation.animation).toBeInstanceOf(NativeAnimationExtended);
		expect(opacity.get()).toBe(0);
		expect(element.style.opacity).toBe('0');
		expect(nativeAnimation.cancel).toHaveBeenCalledOnce();
	});

	/**
	 * Regression test for https://github.com/motiondivision/motion/issues/3113
	 * and https://github.com/motiondivision/motion/issues/2947
	 */
	test('commits the first keyframe when a WAAPI animation finishes in reverse', () => {
		const element = document.createElement('div');
		element.style.opacity = '1';

		const nativeAnimation = createMockAnimation();
		Element.prototype.animate = vi.fn(() => nativeAnimation);

		const opacity = motionValue(1, {
			owner: { current: element, getProps: () => ({}) },
		});

		const animation = new AsyncMotionValueAnimation({
			name: 'opacity',
			motionValue: opacity,
			keyframes: [1, 0],
			duration: 100,
		});

		animation.speed = -1;
		expect(animation.speed).toBe(-1);

		animation.complete();

		expect(opacity.get()).toBe(1);
		expect(element.style.opacity).toBe('1');
	});

	test('commits the final keyframe when a WAAPI animation finishes at a non-default speed', () => {
		const element = document.createElement('div');
		element.style.opacity = '1';

		const nativeAnimation = createMockAnimation();
		Element.prototype.animate = vi.fn(() => nativeAnimation);

		const opacity = motionValue(1, {
			owner: { current: element, getProps: () => ({}) },
		});

		const animation = new AsyncMotionValueAnimation({
			name: 'opacity',
			motionValue: opacity,
			keyframes: [1, 0],
			duration: 100,
		});

		animation.speed = 2;

		animation.complete();

		expect(opacity.get()).toBe(0);
		expect(element.style.opacity).toBe('0');
	});

	/**
	 * Post-keyframe-resolution animator selection (PR #3148)
	 */
	describe('post-resolution WAAPI vs JS selection', () => {
		test('selects NativeAnimationExtended for accelerated properties on a plain element', () => {
			const element = document.createElement('div');
			const nativeAnimation = createMockAnimation();
			Element.prototype.animate = vi.fn(() => nativeAnimation);

			const opacity = motionValue(0, {
				owner: {
					current: element,
					getProps: () => ({}),
				},
			});

			const animation = new AsyncMotionValueAnimation({
				name: 'opacity',
				motionValue: opacity,
				keyframes: [0, 1],
				duration: 100,
			});

			// Accessing duration flushes keyframes and selects the concrete animator
			expect(animation.duration).toBe(0.1);
			expect(animation.animation).toBeInstanceOf(NativeAnimationExtended);
			expect(Element.prototype.animate).toHaveBeenCalledOnce();
		});

		test('selects JSAnimation for non-accelerated properties', () => {
			const element = document.createElement('div');
			Element.prototype.animate = vi.fn(() => createMockAnimation());

			const width = motionValue(0, {
				owner: {
					current: element,
					getProps: () => ({}),
				},
			});

			const animation = new AsyncMotionValueAnimation({
				name: 'width',
				motionValue: width,
				keyframes: [0, 100],
				duration: 100,
				autoplay: false,
			});

			expect(animation.duration).toBe(0.1);
			expect(animation.animation).toBeInstanceOf(JSAnimation);
			expect(Element.prototype.animate).not.toHaveBeenCalled();
		});

		/**
		 * Regression test for motion 11.18.2:
		 * "Animations with `transformTemplate` not hardware accelerated."
		 */
		test('disables WAAPI and uses JSAnimation for transform when element has a transformTemplate', () => {
			const element = document.createElement('div');
			Element.prototype.animate = vi.fn(() => createMockAnimation());

			const transform = motionValue('translateX(0px)', {
				owner: {
					current: element,
					getProps: () => ({ transformTemplate: () => 'none' }),
				},
			});

			const animation = new AsyncMotionValueAnimation({
				name: 'transform',
				motionValue: transform,
				keyframes: ['translateX(0px)', 'translateX(100px)'],
				duration: 100,
				autoplay: false,
			});

			expect(animation.duration).toBe(0.1);
			expect(animation.animation).toBeInstanceOf(JSAnimation);
			expect(Element.prototype.animate).not.toHaveBeenCalled();
		});

		test('selects NativeAnimationExtended for color properties with browser-only colors like oklch', () => {
			const element = document.createElement('div');
			const nativeAnimation = createMockAnimation();
			const animateSpy = vi.fn(() => nativeAnimation);
			Element.prototype.animate = animateSpy;

			const backgroundColor = motionValue('#ffffff', {
				owner: {
					current: element,
					getProps: () => ({}),
				},
			});

			const animation = new AsyncMotionValueAnimation({
				name: 'backgroundColor',
				motionValue: backgroundColor,
				keyframes: ['#ffffff', 'oklch(0.65 0.18 260)'],
				duration: 100,
			});

			expect(animation.duration).toBe(0.1);
			expect(animation.animation).toBeInstanceOf(NativeAnimationExtended);
			expect(animateSpy).toHaveBeenCalledOnce();

			animation.complete();
			expect(backgroundColor.get()).toBe('oklch(0.65 0.18 260)');
		});

		test('selects JSAnimation for color properties with standard hex keyframes', () => {
			const element = document.createElement('div');
			Element.prototype.animate = vi.fn(() => createMockAnimation());

			const backgroundColor = motionValue('#ffffff', {
				owner: {
					current: element,
					getProps: () => ({}),
				},
			});

			const animation = new AsyncMotionValueAnimation({
				name: 'backgroundColor',
				motionValue: backgroundColor,
				keyframes: ['#ffffff', '#000000'],
				duration: 100,
				autoplay: false,
			});

			expect(animation.duration).toBe(0.1);
			expect(animation.animation).toBeInstanceOf(JSAnimation);
			expect(Element.prototype.animate).not.toHaveBeenCalled();
		});

		test('keeps browser-only color keyframes intact on WAAPI when using spring transition', () => {
			const element = document.createElement('div');
			const nativeAnimation = createMockAnimation();
			Element.prototype.animate = vi.fn(() => nativeAnimation);
			const animateSpy = vi.fn(() => nativeAnimation);
			element.animate = animateSpy;

			const backgroundColor = motionValue('#ffffff', {
				owner: {
					current: element,
					getProps: () => ({}),
				},
			});

			const animation = new AsyncMotionValueAnimation({
				name: 'backgroundColor',
				motionValue: backgroundColor,
				keyframes: ['#ffffff', 'oklch(0.65 0.18 260)'],
				type: 'spring',
			});

			expect(animation.duration).toBeGreaterThan(0);
			expect(animation.animation).toBeInstanceOf(NativeAnimationExtended);
			expect(animateSpy).toHaveBeenCalledOnce();
			const [passedKeyframes] = animateSpy.mock.calls[0] as unknown as [PropertyIndexedKeyframes];
			expect(passedKeyframes.backgroundColor).toEqual(['#ffffff', 'oklch(0.65 0.18 260)']);
			animation.stop();
		});

		test('selects NativeAnimationExtended for SVG color properties with oklch keyframes and commits attribute without sticky inline style', () => {
			const element = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
			const nativeAnimation = createMockAnimation();
			Element.prototype.animate = vi.fn(() => nativeAnimation);

			const fill = motionValue('#ffffff', {
				owner: {
					current: element,
					getProps: () => ({}),
				},
			});

			const animation = new AsyncMotionValueAnimation({
				name: 'fill',
				motionValue: fill,
				keyframes: ['#ffffff', 'oklch(0.65 0.18 260)'],
				duration: 100,
			});

			expect(animation.duration).toBe(0.1);
			expect(animation.animation).toBeInstanceOf(NativeAnimationExtended);
			animation.complete();
			expect(fill.get()).toBe('oklch(0.65 0.18 260)');
			expect(element.getAttribute('fill')).toBe('oklch(0.65 0.18 260)');
			expect(element.style.fill).toBe('');
		});

		test('disables WAAPI and uses JSAnimation during optimized-appear handoff', () => {
			const element = document.createElement('div');
			Element.prototype.animate = vi.fn(() => createMockAnimation());

			const opacity = motionValue(0, {
				owner: {
					current: element,
					getProps: () => ({}),
				},
			});

			const animation = new AsyncMotionValueAnimation({
				name: 'opacity',
				motionValue: opacity,
				keyframes: [0, 1],
				duration: 100,
				isHandoff: true,
				autoplay: false,
			});

			expect(animation.duration).toBe(0.1);
			expect(animation.animation).toBeInstanceOf(JSAnimation);
			expect(Element.prototype.animate).not.toHaveBeenCalled();
		});

		test('falls back to JSAnimation if WAAPI throws during creation', async () => {
			const element = document.createElement('div');
			Element.prototype.animate = vi.fn(() => createMockAnimation());
			element.animate = vi.fn(() => {
				throw new Error('WAAPI unsupported keyframe');
			});

			const opacity = motionValue(0, {
				owner: {
					current: element,
					getProps: () => ({}),
				},
			});

			const onComplete = vi.fn();
			const animation = new AsyncMotionValueAnimation({
				name: 'opacity',
				motionValue: opacity,
				keyframes: [0, 1],
				duration: 100,
				ease: 'linear',
				onComplete,
			});

			expect(animation.duration).toBe(0.1);
			expect(element.animate).toHaveBeenCalledOnce();
			expect(animation.animation).toBeInstanceOf(JSAnimation);

			animation.stop();
		});
	});

	describe('MotionGlobalConfig.instantAnimations', () => {
		test('completes non-animatable keyframes immediately even when delay is set', async () => {
			MotionGlobalConfig.instantAnimations = true;

			const onUpdate = vi.fn();
			const onComplete = vi.fn();
			const animation = new AsyncMotionValueAnimation({
				keyframes: [1, 1],
				delay: 500,
				duration: 100,
				onUpdate,
				onComplete,
			});

			await withTimeout(animation, 'instant animation did not resolve immediately');

			expect(onUpdate).toHaveBeenCalledWith(1);
			expect(onComplete).toHaveBeenCalledOnce();
			expect(animation.animation).toBeUndefined();
			expect(animation.state).toBe('finished');
		});
	});

	describe('async keyframe resolution and lifecycle', () => {
		test('can stop before async keyframes resolve without starting an animation', async () => {
			const element = document.createElement('div');
			Element.prototype.animate = vi.fn(() => createMockAnimation());

			const opacity = motionValue(0, {
				owner: { current: element, getProps: () => ({}) },
			});

			const animation = new AsyncMotionValueAnimation({
				name: 'opacity',
				motionValue: opacity,
				keyframes: [null as unknown as number, 1],
				duration: 100,
			});

			animation.stop();

			expect(animation.animation).toBeUndefined();
			expect(Element.prototype.animate).not.toHaveBeenCalled();
			await withTimeout(animation, 'stopped unresolved animation did not resolve');
		});

		test('completes an animation with async resolver', async () => {
			const output: number[] = [];

			const animation = new AsyncMotionValueAnimation({
				KeyframeResolver: AsyncKeyframesResolver as any,
				keyframes: [0, 100],
				driver: syncDriver(20),
				duration: 100,
				ease: 'linear',
				onUpdate: (v) => output.push(v),
			});

			animation.complete();

			await withTimeout(animation, 'async resolver complete() did not resolve');
			expect(output).toEqual([100]);
		});

		test('replaying a finished animation creates a new finished promise', async () => {
			const animation = new AsyncMotionValueAnimation({
				keyframes: [0, 100],
				duration: 100,
				ease: 'linear',
				driver: persistentSyncDriver(20),
			});

			await withTimeout(animation, 'first await never resolved');
			const firstFinished = animation.finished;

			animation.play();
			expect(animation.finished).not.toBe(firstFinished);

			await withTimeout(animation, 'replayed await never resolved');
			await withTimeout(animation, 'subsequent await after replay never resolved');
		});

		test('allows complete() after cancel() called before keyframe resolution', async () => {
			const element = document.createElement('div');
			const mockWaapi = createMockAnimation(1000);
			Element.prototype.animate = vi.fn(() => mockWaapi);

			const opacity = motionValue(0, {
				owner: {
					current: element,
					getProps: () => ({}),
				},
			});

			const animation = new AsyncMotionValueAnimation({
				name: 'opacity',
				motionValue: opacity,
				keyframes: [0, 1],
				duration: 1000,
			});

			// Called synchronously before keyframe resolution, matching waapi-cancel.svelte
			animation.cancel();
			animation.complete();

			await withTimeout(animation, 'cancelled then completed animation never resolved');
			expect(mockWaapi.cancel).toHaveBeenCalled();
			expect(mockWaapi.finish).toHaveBeenCalledOnce();
			expect(opacity.get()).toBe(1);
			expect(element.style.opacity).toBe('1');
		});

		test('updates on first frame and scrubbed time when paused before keyframe resolution', () => {
			const updates: number[] = [];
			let tickCallback: ((timestamp: number) => void) | undefined;
			const manualDriver = (update: (timestamp: number) => void) => ({
				start: () => {
					tickCallback = update;
				},
				stop: () => {
					tickCallback = undefined;
				},
				now: () => 0,
			});

			const animation = new AsyncMotionValueAnimation({
				keyframes: [0, 100],
				duration: 1000,
				ease: 'linear',
				driver: manualDriver,
				onUpdate: (v) => updates.push(v),
			});

			// Matches scroll() fallback path calling pause() before keyframe resolution
			animation.pause();
			expect(animation.duration).toBe(1);
			expect(tickCallback).toBeDefined();

			// First frame at holdTime 0 should emit initial keyframe
			tickCallback!(16);
			expect(updates.at(-1)).toBe(0);

			// Scrubbing time while paused should emit updated keyframe on next tick
			animation.time = 0.5;
			tickCallback!(32);
			expect(updates.at(-1)).toBe(50);

			animation.stop();
		});
	});

	describe('NativeAnimationWrapper', () => {
		test('wraps an existing Web Animation with playback controls and finished promise', async () => {
			const nativeAnimation = createMockAnimation(250);
			const wrapper = new NativeAnimationWrapper(nativeAnimation);

			expect(wrapper.duration).toBe(0.25);
			expect(wrapper.state).toBe('running');
			expect(wrapper.speed).toBe(1);

			wrapper.speed = 2;
			expect(nativeAnimation.playbackRate).toBe(2);

			wrapper.time = 0.1;
			expect(nativeAnimation.currentTime).toBe(100);
			expect(wrapper.time).toBe(0.1);

			wrapper.pause();
			expect(nativeAnimation.pause).toHaveBeenCalledOnce();

			wrapper.complete();
			await withTimeout(wrapper, 'wrapped animation finished promise never resolved');
			await withTimeout(wrapper, 'second await on wrapped animation never resolved');
			expect(wrapper.state).toBe('finished');

			const firstFinished = wrapper.finished;
			wrapper.play();
			expect(wrapper.finished).not.toBe(firstFinished);
			expect(nativeAnimation.play).toHaveBeenCalledOnce();
		});

		test('resolves immediately when wrapping an already-finished Web Animation', async () => {
			const nativeAnimation = createMockAnimation(100);
			nativeAnimation.finish();

			const wrapper = new NativeAnimationWrapper(nativeAnimation);
			expect(wrapper.state).toBe('finished');
			await withTimeout(wrapper, 'already-finished wrapped animation did not resolve');
		});
	});
});
