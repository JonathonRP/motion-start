import { afterEach, describe, expect, test, vi } from 'vitest';
import { animateMotionValue } from '../../animation/interfaces/motion-value.js';
import { frame } from '../../frameloop/index.js';
import { motionValue } from '../../value/index.js';
import { MotionGlobalConfig } from '../GlobalConfig.js';
import { disableInstantTransitions } from '../use-instant-transition.svelte.js';

function nextFrame() {
	return new Promise<void>((resolve) => {
		frame.postRender(() => resolve());
	});
}

describe('MotionGlobalConfig.instantAnimations', () => {
	afterEach(() => {
		disableInstantTransitions();
	});

	test('skips animation and commits final keyframe immediately when enabled', async () => {
		MotionGlobalConfig.instantAnimations = true;

		const value = motionValue(0);
		const onComplete = vi.fn();

		const controls = animateMotionValue('opacity', value, 1, { duration: 10, delay: 5 })(onComplete);

		await nextFrame();

		expect(value.get()).toBe(1);
		expect(onComplete).toHaveBeenCalledOnce();
		expect(controls).toBeDefined();
		await expect(controls?.finished).resolves.toBeUndefined();
	});

	test('disableInstantTransitions resets MotionGlobalConfig.instantAnimations to false', () => {
		MotionGlobalConfig.instantAnimations = true;
		disableInstantTransitions();
		expect(MotionGlobalConfig.instantAnimations).toBe(false);
	});
});
