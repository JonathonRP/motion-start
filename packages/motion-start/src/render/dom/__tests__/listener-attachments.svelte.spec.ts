import { flushSync, mount, unmount } from 'svelte';
import { on } from 'svelte/events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ref as createRef } from '../../../utils/ref.svelte.js';
import { visualElementStore } from '../../store.js';
import ListenerAttachmentFixture from './ListenerAttachmentFixture.svelte';

let instance: ReturnType<typeof mount> | undefined;

afterEach(async () => {
	if (instance) await unmount(instance);
	instance = undefined;
	document.body.innerHTML = '';
});

describe('UseRender listener attachment keys and ref lifecycle', () => {
	it('prunes stale listener attachment keys when listeners are removed from visualElement.listeners', () => {
		let latestAttachmentKeys: symbol[] = [];
		instance = mount(ListenerAttachmentFixture, {
			target: document.body,
			props: {
				useCustomComponent: true,
				onAttachmentKeys: (keys: symbol[]) => {
					latestAttachmentKeys = keys;
				},
			},
		});
		flushSync();

		const target = document.querySelector('#listener-target') as HTMLDivElement;
		const visualElement = visualElementStore.get(target);
		expect(visualElement).toBeDefined();

		const baselineKeys = new Set(latestAttachmentKeys);
		const persistentKey = Symbol('persistent');
		const transientKey = Symbol('click');
		const firstCalls: string[] = [];
		const secondCalls: string[] = [];
		const persistentTeardown = vi.fn();
		const firstTeardown = vi.fn();
		const secondTeardown = vi.fn();

		visualElement!.listeners[persistentKey] = (el) => {
			const off = on(el, 'click', () => undefined);
			return () => {
				off();
				persistentTeardown();
			};
		};
		flushSync();

		const persistentAddedKeys = latestAttachmentKeys.filter((sym) => !baselineKeys.has(sym));
		expect(persistentAddedKeys).toHaveLength(1);
		const persistentAttachmentKey = persistentAddedKeys[0];

		visualElement!.listeners[transientKey] = (el) => {
			const off = on(el, 'click', () => firstCalls.push('first'));
			return () => {
				off();
				firstTeardown();
			};
		};
		flushSync();

		const firstTransientKeys = latestAttachmentKeys.filter(
			(sym) => !baselineKeys.has(sym) && sym !== persistentAttachmentKey
		);
		expect(firstTransientKeys).toHaveLength(1);
		target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		expect(firstCalls).toEqual(['first']);

		// Removing transientKey while persistentKey stays active must tear down
		// transientKey and evict its cached attachment key without re-keying persistentKey.
		delete visualElement!.listeners[transientKey];
		flushSync();

		expect(firstTeardown).toHaveBeenCalledTimes(1);
		expect(persistentTeardown).toHaveBeenCalledTimes(0);
		expect(latestAttachmentKeys.filter((sym) => !baselineKeys.has(sym))).toEqual([persistentAttachmentKey]);
		target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		expect(firstCalls).toEqual(['first']);

		// Re-adding transientKey must mint a fresh attachment key rather than reusing a leaked cache entry.
		visualElement!.listeners[transientKey] = (el) => {
			const off = on(el, 'click', () => secondCalls.push('second'));
			return () => {
				off();
				secondTeardown();
			};
		};
		flushSync();

		const secondTransientKeys = latestAttachmentKeys.filter(
			(sym) => !baselineKeys.has(sym) && sym !== persistentAttachmentKey
		);
		expect(secondTransientKeys).toHaveLength(1);
		expect(secondTransientKeys[0]).not.toBe(firstTransientKeys[0]);
		target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		expect(secondCalls).toEqual(['second']);

		// Removing all listeners must clear the remaining cached key too.
		delete visualElement!.listeners[transientKey];
		delete visualElement!.listeners[persistentKey];
		flushSync();

		expect(secondTeardown).toHaveBeenCalledTimes(1);
		expect(persistentTeardown).toHaveBeenCalledTimes(1);
		expect(latestAttachmentKeys.filter((sym) => !baselineKeys.has(sym))).toHaveLength(0);

		visualElement!.listeners[persistentKey] = (el) => on(el, 'click', () => undefined);
		flushSync();

		const readdedPersistentKeys = latestAttachmentKeys.filter((sym) => !baselineKeys.has(sym));
		expect(readdedPersistentKeys).toHaveLength(1);
		expect(readdedPersistentKeys[0]).not.toBe(persistentAttachmentKey);
	});

	it('repeatedly tears down removed listeners while keeping active listeners attached without re-attaching', async () => {
		instance = mount(ListenerAttachmentFixture, { target: document.body });
		flushSync();

		const target = document.querySelector('#listener-target') as HTMLDivElement;
		const visualElement = visualElementStore.get(target)!;

		const persistentAttach = vi.fn();
		const persistentTeardown = vi.fn();
		const persistentClicks = vi.fn();
		const persistentKey = Symbol('persistent-click');

		visualElement.listeners[persistentKey] = (el) => {
			persistentAttach();
			const off = on(el, 'click', persistentClicks);
			return () => {
				off();
				persistentTeardown();
			};
		};
		flushSync();

		expect(persistentAttach).toHaveBeenCalledTimes(1);
		expect(persistentTeardown).toHaveBeenCalledTimes(0);

		const transientTeardowns = vi.fn();
		const staleTransientClicks = vi.fn();
		const activeTransientClicks = vi.fn();

		for (let i = 0; i < 40; i++) {
			const transientKey = Symbol(`transient-click-${i}`);
			let active = true;

			visualElement.listeners[transientKey] = (el) => {
				const off = on(el, 'click', () => {
					if (active) {
						activeTransientClicks();
					} else {
						staleTransientClicks();
					}
				});
				return () => {
					active = false;
					off();
					transientTeardowns();
				};
			};
			flushSync();

			target.dispatchEvent(new MouseEvent('click', { bubbles: true }));

			delete visualElement.listeners[transientKey];
			flushSync();

			target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		}

		expect(transientTeardowns).toHaveBeenCalledTimes(40);
		expect(activeTransientClicks).toHaveBeenCalledTimes(40);
		expect(staleTransientClicks).toHaveBeenCalledTimes(0);
		expect(persistentClicks).toHaveBeenCalledTimes(80);
		expect(persistentAttach).toHaveBeenCalledTimes(1);
		expect(persistentTeardown).toHaveBeenCalledTimes(0);

		await unmount(instance);
		instance = undefined;

		expect(persistentTeardown).toHaveBeenCalledTimes(1);
	});

	it('hydrates and cleans up both callback refs and ref objects on mount/unmount', async () => {
		const callbackNodes: Array<HTMLDivElement | null> = [];
		instance = mount(ListenerAttachmentFixture, {
			target: document.body,
			props: {
				elementRef: (node: HTMLDivElement | null) => {
					callbackNodes.push(node);
				},
			},
		});
		flushSync();

		const firstTarget = document.querySelector('#listener-target') as HTMLDivElement;
		expect(callbackNodes).toEqual([firstTarget]);

		await unmount(instance);
		instance = undefined;
		expect(callbackNodes).toEqual([firstTarget, null]);

		const objectRef = createRef<HTMLDivElement | null>(null);
		instance = mount(ListenerAttachmentFixture, {
			target: document.body,
			props: {
				elementRef: objectRef,
			},
		});
		flushSync();

		const secondTarget = document.querySelector('#listener-target') as HTMLDivElement;
		expect(objectRef.current).toBe(secondTarget);

		await unmount(instance);
		instance = undefined;
		expect(objectRef.current).toBeNull();
	});
});
