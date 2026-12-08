/**
 * Ported from framer-motion@11.11.11
 * packages/framer-motion/src/animation/animators/waapi/__tests__/animate-style.test.ts
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { stagger } from '../../../utils/stagger.js';
import { animateMini } from '../animate-style.js';
import { setCSSVar } from '../utils/style.js';

const duration = 0.001;
const originalAnimateDescriptor =
	typeof Element !== 'undefined' ? Object.getOwnPropertyDescriptor(Element.prototype, 'animate') : undefined;

type MockAnimation = Omit<Animation, 'playState'> & {
	playState: AnimationPlayState;
	finishTimer?: ReturnType<typeof setTimeout>;
};

function createMockAnimation(options?: KeyframeAnimationOptions | number): MockAnimation {
	const animation = {
		currentTime: 0,
		playbackRate: 1,
		playState: 'running',
		startTime: 0,
		onfinish: null,
		play: vi.fn(() => {
			animation.playState = 'running';
			scheduleFinish(animation, options);
		}),
		pause: vi.fn(() => {
			animation.playState = 'paused';
			if (animation.finishTimer) clearTimeout(animation.finishTimer);
		}),
		finish: vi.fn(() => {
			animation.currentTime = Number(typeof options === 'object' ? options.duration : options) || 0;
			animation.playState = 'finished';
			animation.onfinish?.(new Event('finish') as AnimationPlaybackEvent);
		}),
		cancel: vi.fn(() => {
			animation.playState = 'idle';
			if (animation.finishTimer) clearTimeout(animation.finishTimer);
		}),
		commitStyles: vi.fn(),
	} as unknown as MockAnimation;

	scheduleFinish(animation, options);

	return animation;
}

function scheduleFinish(animation: MockAnimation, options?: KeyframeAnimationOptions | number) {
	const optionDuration = typeof options === 'object' ? options.duration : options;
	const delay = Math.max(0, Math.min(Number(optionDuration ?? 0), 5));

	animation.finishTimer = setTimeout(() => {
		if (animation.playState === 'running') {
			animation.finish();
		}
	}, delay);
}

function setupWaapi() {
	Element.prototype.animate = vi.fn((_keyframes, options) => createMockAnimation(options));
}

function restoreWaapi() {
	vi.restoreAllMocks();

	if (originalAnimateDescriptor) {
		Object.defineProperty(Element.prototype, 'animate', originalAnimateDescriptor);
	} else {
		Reflect.deleteProperty(Element.prototype, 'animate');
	}
}

describe.skipIf(typeof Element === 'undefined')('animateMini', () => {
	beforeEach(setupWaapi);
	afterEach(restoreWaapi);

	test('accepts css variable options without type errors', async () => {
		const div = document.createElement('div');

		const animation = animateMini(
			div,
			{ opacity: 0.6, '--css-var': 2 },
			{
				duration,
				'--css-var': {
					repeatType: 'mirror',
				},
				repeat: 0,
				ease: 'easeOut',
				times: [0],
			}
		);

		animation.cancel();
	});

	test('resolves a dynamic delay for each animated element', () => {
		const first = document.createElement('div');
		const second = document.createElement('div');

		const animation = animateMini([first, second], { opacity: [0.2, 0.5] }, { delay: stagger(0.2) });
		const animate = vi.mocked(Element.prototype.animate);

		expect(animate.mock.calls[0]?.[1]).toMatchObject({ delay: 0 });
		expect(animate.mock.calls[1]?.[1]).toMatchObject({ delay: 200 });

		animation.cancel();
	});

	test('applies target keyframe when animation has finished', async () => {
		const div = document.createElement('div');
		const animation = animateMini(div, { opacity: 0.6 }, { duration, x: {}, '--css-var': {} });

		await animation;

		expect(div.style.opacity).toBe('0.6');
	});

	test('applies final target keyframe when animation has finished', async () => {
		const div = document.createElement('div');
		const animation = animateMini(div, { opacity: [0.2, 0.5] }, { duration });

		await animation;

		expect(div.style.opacity).toBe('0.5');
	});

	test('applies multi-word target keyframe when animation has finished', async () => {
		const div = document.createElement('div');
		const animation = animateMini(div, { clipPath: 'inset(10%)' }, { duration });

		await animation;

		expect(div.style.clipPath).toBe('inset(10%)');
	});

	test('applies final multi-word target keyframe when animation has finished', async () => {
		const div = document.createElement('div');
		const animation = animateMini(div, { backgroundColor: ['rgb(255, 0, 0)', 'rgb(0, 0, 255)'] }, { duration });

		await animation;

		expect(div.style.backgroundColor).toBe('rgb(0, 0, 255)');
	});

	test('commits CSS custom property without double-prefixing when animation finishes', async () => {
		const div = document.createElement('div');
		const animation = animateMini(div, { '--css-var': ['0px', '10px'] }, { duration });

		await animation;

		expect(div.style.getPropertyValue('--css-var')).toBe('10px');
		expect(div.style.getPropertyValue('----css-var')).toBe('');
	});

	test('setCSSVar normalizes custom property names with or without leading --', () => {
		const div = document.createElement('div');

		setCSSVar(div, '--accent', '10px');
		expect(div.style.getPropertyValue('--accent')).toBe('10px');
		expect(div.style.getPropertyValue('----accent')).toBe('');

		setCSSVar(div, 'accent', '20px');
		expect(div.style.getPropertyValue('--accent')).toBe('20px');

		setCSSVar(div, '--progress', 0.5);
		expect(div.style.getPropertyValue('--progress')).toBe('0.5');
	});

	test('time sets and gets time', async () => {
		const div = document.createElement('div');
		const animation = animateMini(div, { opacity: 0.5 }, { duration: 10 });

		expect(animation.time).toBe(0);
		animation.time = 5;
		expect(animation.time).toBe(5);

		animation.cancel();
	});

	test('autoplay false pauses animation', async () => {
		const div = document.createElement('div');
		const animation = animateMini(div, { opacity: 0.5 }, { duration: 0.1, autoplay: false });
		let hasFinished = false;

		animation.then(() => {
			hasFinished = true;
		});

		await new Promise((resolve) => setTimeout(resolve, 20));

		expect(hasFinished).toBe(false);
		animation.cancel();
	});

	test('time can be set to duration', async () => {
		const div = document.createElement('div');
		div.style.opacity = '0';
		const animation = animateMini(div, { opacity: 0.5 }, { duration: 1 });
		animation.pause();
		animation.time = 1;
		animation.complete();

		expect(div.style.opacity).toBe('0.5');
	});

	test('duration gets the duration of the animation', async () => {
		const div = document.createElement('div');
		const animation = animateMini(div, { opacity: 0.5 }, { duration: 10 });

		expect(animation.duration).toBe(10);

		animation.cancel();
	});
});
