import { flushSync, hydrate, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
import { motion } from '../../index.js';
import { visualElementStore } from '../../render/store.js';
import { nextFrame } from '../../test-utils/component-test-utils.js';
import MotionComponentFixture from './MotionComponentFixture.svelte';

let instance: ReturnType<typeof mount> | undefined;

afterEach(async () => {
	if (instance) await unmount(instance);
	instance = undefined;
	document.body.innerHTML = '';
});

describe('MotionComponent compiled scope and prop forwarding', () => {
	it('isolates sibling motion contexts so every child parents to the shared ancestor instead of the previous sibling', async () => {
		instance = mount(MotionComponentFixture, { target: document.body });
		flushSync();
		await nextFrame();

		const parent = document.querySelector('#variant-parent') as HTMLElement;
		const first = document.querySelector('#sibling-first') as HTMLElement;
		const second = document.querySelector('#sibling-second') as HTMLElement;
		const third = document.querySelector('#sibling-third') as HTMLElement;

		const parentVe = visualElementStore.get(parent);
		const firstVe = visualElementStore.get(first);
		const secondVe = visualElementStore.get(second);
		const thirdVe = visualElementStore.get(third);

		expect(parentVe).toBeDefined();
		expect(firstVe?.parent).toBe(parentVe);
		expect(secondVe?.parent).toBe(parentVe);
		expect(thirdVe?.parent).toBe(parentVe);
		expect(secondVe?.parent).not.toBe(firstVe);
		expect(thirdVe?.parent).not.toBe(secondVe);

		// All siblings inherit initial variant from parent (opacity: 0.2).
		expect(first.style.opacity).toBe('0.2');
		expect(second.style.opacity).toBe('0.2');
		expect(third.style.opacity).toBe('0.2');
	});

	it('respects forwardMotionProps option for custom Svelte components', () => {
		let filteredProps: Record<string, unknown> | undefined;
		let forwardedProps: Record<string, unknown> | undefined;

		instance = mount(MotionComponentFixture, {
			target: document.body,
			props: {
				onfilteredprops: (received: Record<string, unknown>) => {
					filteredProps = received;
				},
				onforwardedprops: (received: Record<string, unknown>) => {
					forwardedProps = received;
				},
			},
		});
		flushSync();

		expect(filteredProps).toBeDefined();
		expect('animate' in filteredProps!).toBe(false);
		expect('initial' in filteredProps!).toBe(false);

		expect(forwardedProps).toBeDefined();
		expect(forwardedProps?.animate).toEqual({ opacity: 1 });
		expect(forwardedProps?.initial).toEqual({ opacity: 0.5 });

		const filteredEl = document.querySelector('#custom-filtered') as HTMLElement;
		const forwardedEl = document.querySelector('#custom-forwarded') as HTMLElement;
		expect(filteredEl.dataset.hasAnimate).toBe('false');
		expect(forwardedEl.dataset.hasAnimate).toBe('true');
	});

	it('renders minimal m.div components and root-mounted motion.div components', () => {
		instance = mount(MotionComponentFixture, { target: document.body });
		flushSync();

		const minimal = document.querySelector('#minimal-div') as HTMLElement;
		expect(minimal).not.toBeNull();
		expect(minimal.textContent).toBe('minimal');
		expect(minimal.style.opacity).toBe('0.75');

		unmount(instance);
		instance = undefined;
		document.body.innerHTML = '';

		instance = mount(motion.div, {
			target: document.body,
			props: {
				id: 'root-mounted-div',
				appear: true,
				initial: { opacity: 0 },
				animate: { opacity: 1 },
			},
		});
		flushSync();

		const rootEl = document.querySelector('#root-mounted-div') as HTMLElement;
		expect(rootEl).not.toBeNull();
		expect(rootEl.dataset.framerAppearId).toMatch(/^motion-/);
		expect(visualElementStore.get(rootEl)).toBeDefined();
	});

	it('hydrates an existing SSR-rendered motion.div with a matching appear id', () => {
		const host = document.createElement('div');
		host.innerHTML =
			'<!--[--><!--$h-s1--><!--[-1--><!--]--> <!--[0--><!----><div id="hydrated-appear" data-framer-appear-id="motion-h-s1" style="opacity: 0;"><!----><!----></div><!----> <!--45h--><!----><!--]--><!----><!--]-->';
		document.body.appendChild(host);

		const existingNode = host.querySelector('#hydrated-appear') as HTMLElement;
		instance = hydrate(motion.div, {
			target: host,
			recover: false,
			props: {
				id: 'hydrated-appear',
				appear: true,
				initial: { opacity: 0 },
				animate: { opacity: 1 },
			},
		});
		flushSync();

		const hydratedNode = host.querySelector('#hydrated-appear') as HTMLElement;
		expect(hydratedNode).toBe(existingNode);
		expect(hydratedNode.dataset.framerAppearId).toBe('motion-h-s1');
		expect(visualElementStore.get(hydratedNode)?.getProps()['data-framer-appear-id']).toBe('motion-h-s1');
	});
});
