import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextFrame, waitFor } from '../../../test-utils/component-test-utils.js';
import NestedCrossfadeFixture from './NestedCrossfadeFixture.svelte';

let instance: ReturnType<typeof mount> | undefined;
const originalAnimate = Element.prototype.animate;

beforeEach(() => {
	Element.prototype.animate = ((_keyframes, options) => {
		const duration = typeof options === 'number' ? options : Number(options?.duration ?? 0);
		let cancelled = false;
		const animation = {
			currentTime: 0,
			effect: {},
			onfinish: null as (() => void) | null,
			playState: 'running',
			cancel() {
				cancelled = true;
				this.playState = 'idle';
			},
		};

		setTimeout(() => {
			if (cancelled) return;
			animation.currentTime = duration;
			animation.playState = 'finished';
			animation.onfinish?.();
		}, duration);

		return animation as unknown as Animation;
	}) as typeof Element.prototype.animate;
});

afterEach(async () => {
	if (instance) await unmount(instance);
	instance = undefined;
	Element.prototype.animate = originalAnimate;
	document.body.innerHTML = '';
});

describe('nested crossfade outro', () => {
	it('retains nested layoutId elements without throwing when outer wrapper has zero outro duration', async () => {
		const onExitComplete = vi.fn();
		instance = mount(NestedCrossfadeFixture, {
			target: document.body,
			props: { onExitComplete },
		});
		flushSync();
		await nextFrame();

		const a = document.querySelector('#a') as HTMLElement;
		expect(a).not.toBeNull();
		a.click();
		flushSync();

		// Outer zero-duration wrapper must not throw state_unsafe_mutation or
		// fire onExitComplete before the inner layoutId outro finishes.
		expect(a.isConnected).toBe(true);
		expect(document.querySelector('#b')).not.toBeNull();
		await Promise.resolve();
		expect(onExitComplete).not.toHaveBeenCalled();

		await waitFor(() => !a.isConnected);
		await waitFor(() => onExitComplete.mock.calls.length === 1);
		expect(document.querySelector('#exit-count')?.textContent).toBe('1');
	});

	it('completes instant (zero-duration) exits without state_unsafe_mutation even when onExitComplete mutates state', async () => {
		const onExitComplete = vi.fn();
		instance = mount(NestedCrossfadeFixture, {
			target: document.body,
			props: { instant: true, onExitComplete },
		});
		flushSync();
		await nextFrame();

		const a = document.querySelector('#a') as HTMLElement;
		expect(a).not.toBeNull();
		a.click();
		flushSync();

		await waitFor(() => onExitComplete.mock.calls.length === 1);
		flushSync();
		expect(a.isConnected).toBe(false);
		expect(document.querySelector('#b')).not.toBeNull();
		expect(document.querySelector('#exit-count')?.textContent).toBe('1');
	});
});
