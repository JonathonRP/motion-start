import { flushSync } from 'svelte';
import { describe, expect, test } from 'vitest';
import type { MotionProps } from '../../../motion/types.js';
import { useCreateMotionContext } from '../create.svelte.js';
import type { MotionContext } from '../index.js';

describe('useCreateMotionContext', () => {
	test('reactively derives tree variants from changing Svelte state', () => {
		const cleanup = $effect.root(() => {
			let props = $state<MotionProps>({ animate: { opacity: 1 } });
			const parent = $state<MotionContext>({ initial: 'hidden', animate: 'visible' });
			const context = useCreateMotionContext(() => props, parent);

			expect(context()).toEqual({ initial: 'hidden', animate: 'visible' });

			props = { initial: false, animate: 'selected' };
			flushSync();
			expect(context()).toEqual({ initial: false, animate: 'selected' });

			props = { animate: { opacity: 0 } };
			parent.initial = 'collapsed';
			parent.animate = 'expanded';
			flushSync();
			expect(context()).toEqual({ initial: 'collapsed', animate: 'expanded' });
		});

		cleanup();
	});

	test('reactively tracks array variant labels from props and parent context', () => {
		const cleanup = $effect.root(() => {
			let props = $state<MotionProps>({
				initial: ['a', 'b'],
				animate: ['c', 'd'],
			});
			const parent = $state<MotionContext>({
				initial: ['parentA'],
				animate: ['parentB', 'parentC'],
			});
			const context = useCreateMotionContext(() => props, parent);

			expect(context()).toEqual({
				initial: ['a', 'b'],
				animate: ['c', 'd'],
			});

			props = {
				initial: false,
				animate: ['c', 'e'],
			};
			flushSync();
			expect(context()).toEqual({
				initial: false,
				animate: ['c', 'e'],
			});

			props = { animate: { opacity: 1 } };
			flushSync();
			expect(context()).toEqual({
				initial: ['parentA'],
				animate: ['parentB', 'parentC'],
			});

			parent.animate = ['parentD'];
			flushSync();
			expect(context()).toEqual({
				initial: ['parentA'],
				animate: ['parentD'],
			});
		});

		cleanup();
	});

	test('respects inherit: false and does not leak parent visualElement', () => {
		const cleanup = $effect.root(() => {
			let props = $state<MotionProps>({ animate: { opacity: 1 } });
			const parent = $state<MotionContext>({
				initial: 'hidden',
				animate: 'visible',
				visualElement: null,
			});
			const context = useCreateMotionContext(() => props, parent);

			expect(context()).toEqual({ initial: 'hidden', animate: 'visible' });
			expect('visualElement' in context()).toBe(false);

			props = { animate: { opacity: 1 }, inherit: false };
			flushSync();
			expect(context()).toEqual({ initial: undefined, animate: undefined });
		});

		cleanup();
	});

	test('keeps derived context reference stable when unrelated props change', () => {
		const cleanup = $effect.root(() => {
			let props = $state<MotionProps>({
				initial: 'hidden',
				animate: 'visible',
				style: { opacity: 0 },
			});
			const context = useCreateMotionContext(() => props, {});

			const first = context();
			expect(first).toEqual({ initial: 'hidden', animate: 'visible' });

			props = {
				initial: 'hidden',
				animate: 'visible',
				style: { opacity: 1 },
			};
			flushSync();

			expect(context()).toBe(first);
		});

		cleanup();
	});
});
