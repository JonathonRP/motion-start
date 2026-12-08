import { flushSync, mount, tick, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FeatureBundle } from '../../../motion/features/types.js';
import type { Transition } from '../../../types.js';
import LazyMotionFixture from './LazyMotionFixture.svelte';
import LazyMotionNestingFixture from './LazyMotionNestingFixture.svelte';

let instance: ReturnType<typeof mount> | undefined;

function content(testId: string) {
	return document.querySelector(`[data-testid="${testId}"]`)?.textContent;
}

afterEach(async () => {
	if (instance) await unmount(instance);
	instance = undefined;
	document.body.innerHTML = '';
});

describe('LazyMotion', () => {
	it('loads an asynchronous feature bundle and publishes its renderer', async () => {
		let resolveBundle!: (bundle: FeatureBundle) => void;
		const renderer = vi.fn() as unknown as FeatureBundle['renderer'];
		const features = vi.fn(
			() =>
				new Promise<FeatureBundle>((resolve) => {
					resolveBundle = resolve;
				})
		);

		instance = mount(LazyMotionFixture, {
			target: document.body,
			props: { features },
		});
		flushSync();

		expect(features).toHaveBeenCalledTimes(1);
		expect(content('lazy-renderer')).toBe('pending');

		resolveBundle({ renderer });
		await tick();
		await tick();

		expect(content('lazy-renderer')).toBe('loaded');
	});

	it('ignores an asynchronous bundle that resolves after unmount', async () => {
		let resolveBundle!: (bundle: FeatureBundle) => void;
		const features = () =>
			new Promise<FeatureBundle>((resolve) => {
				resolveBundle = resolve;
			});

		instance = mount(LazyMotionFixture, {
			target: document.body,
			props: { features },
		});
		flushSync();

		await unmount(instance);
		instance = undefined;
		resolveBundle({ renderer: vi.fn() as unknown as FeatureBundle['renderer'] });
		await tick();

		expect(document.querySelector('[data-testid="lazy-renderer"]')).toBeNull();
	});

	it('inherits outer MotionConfig transition while providing renderer and strict', () => {
		const renderer = vi.fn() as unknown as FeatureBundle['renderer'];
		const props = $state<{
			order: 'config-then-lazy';
			features: FeatureBundle;
			strict: boolean;
			transition: Transition;
		}>({
			order: 'config-then-lazy',
			features: { renderer },
			strict: true,
			transition: { duration: 0.4 },
		});

		instance = mount(LazyMotionNestingFixture, {
			target: document.body,
			props,
		});
		flushSync();

		expect(content('config-transition')).toBe('0.4');
		expect(content('lazy-renderer')).toBe('loaded');
		expect(content('lazy-strict')).toBe('true');

		props.transition = { duration: 1.2 };
		flushSync();

		expect(content('config-transition')).toBe('1.2');
	});

	it('preserves async-loaded renderer and strict through an inner MotionConfig', async () => {
		let resolveBundle!: (bundle: FeatureBundle) => void;
		const renderer = vi.fn() as unknown as FeatureBundle['renderer'];
		const features = () =>
			new Promise<FeatureBundle>((resolve) => {
				resolveBundle = resolve;
			});

		instance = mount(LazyMotionNestingFixture, {
			target: document.body,
			props: {
				order: 'lazy-then-config',
				features,
				strict: true,
				reducedMotion: 'always',
			},
		});
		flushSync();

		expect(content('config-reduced-motion')).toBe('always');
		expect(content('lazy-strict')).toBe('true');
		expect(content('lazy-renderer')).toBe('pending');

		resolveBundle({ renderer });
		await tick();
		await tick();

		expect(content('lazy-renderer')).toBe('loaded');
		expect(content('lazy-strict')).toBe('true');
		expect(content('config-reduced-motion')).toBe('always');
	});

	it('enforces strict mode through an inner MotionConfig', () => {
		const renderer = vi.fn() as unknown as FeatureBundle['renderer'];

		expect(() => {
			instance = mount(LazyMotionNestingFixture, {
				target: document.body,
				props: {
					order: 'lazy-then-config',
					features: { renderer },
					strict: true,
					reducedMotion: 'always',
					renderMotion: true,
				},
			});
			flushSync();
		}).toThrow(/motion.*LazyMotion/i);
	});
});
