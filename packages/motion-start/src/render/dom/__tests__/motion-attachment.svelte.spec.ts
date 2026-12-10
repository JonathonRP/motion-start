import { flushSync, hydrate, mount, tick, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ref as createRef } from '../../../utils/ref.svelte.js';
import { visualElementStore } from '../../store.js';
import MotionAttachmentClientFixture from './MotionAttachmentClientFixture.svelte';
import MotionAttachmentHydrationFixture from './MotionAttachmentHydrationFixture.svelte';

let instance: ReturnType<typeof mount> | undefined;
const originalElementAnimate = HTMLElement.prototype.animate;

function installJsdomAnimateShim() {
	if (typeof Element !== 'undefined' && typeof Element.prototype.animate !== 'function') {
		Element.prototype.animate = (_keyframes, options) => {
			const duration =
				typeof options === 'number'
					? options
					: Math.max(0, Number(options?.duration ?? 0) + Number(options?.delay ?? 0));
			const anim = {
				onfinish: null as (() => void) | null,
				oncancel: null as (() => void) | null,
				cancel() {
					clearTimeout(timer);
					this.oncancel?.();
				},
				finish() {
					clearTimeout(timer);
					this.onfinish?.();
				},
				pause() {
					anim.playState = 'paused';
				},
				play() {
					anim.playState = 'running';
				},
				currentTime: 0,
				playbackRate: 1,
				playState: 'running',
				finished: Promise.resolve(),
			};
			const timer = setTimeout(() => {
				anim.playState = 'finished';
				anim.onfinish?.();
			}, duration);
			return anim as unknown as Animation;
		};
	}
}

afterEach(async () => {
	if (instance) await unmount(instance);
	instance = undefined;
	document.body.innerHTML = '';
	if (originalElementAnimate) {
		HTMLElement.prototype.animate = originalElementAnimate;
	} else {
		delete (Element.prototype as unknown as { animate?: unknown }).animate;
	}
});

async function waitForCondition(predicate: () => boolean, timeoutMs = 1500) {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		if (predicate()) return;
		await new Promise((resolve) => setTimeout(resolve, 16));
	}
	expect(predicate()).toBe(true);
}

describe('attachMotion / motionProps / createMotionPreset / motionExit client lifecycle', () => {
	it('mounts VisualElement, preserves identity across reactive inline & getter updates, and cleans up on detach', async () => {
		const targetRef = createRef<HTMLElement | SVGElement | null>(null);
		const state = $state({
			x: 0,
			getterX: 0,
			enabled: true,
			showPresenceItem: true,
			showStandaloneExit: true,
		});

		instance = mount(MotionAttachmentClientFixture, {
			target: document.body,
			props: {
				get x() {
					return state.x;
				},
				get getterX() {
					return state.getterX;
				},
				get enabled() {
					return state.enabled;
				},
				get showPresenceItem() {
					return state.showPresenceItem;
				},
				get showStandaloneExit() {
					return state.showStandaloneExit;
				},
				attachedRef: targetRef,
			},
		});
		flushSync();

		const inlineEl = document.querySelector('[data-testid="attach-inline"]') as HTMLDivElement;
		const getterEl = document.querySelector('[data-testid="attach-getter"]') as HTMLDivElement;
		const conditionalEl = document.querySelector('[data-testid="attach-conditional"]') as HTMLDivElement;

		expect(targetRef.current).toBe(inlineEl);
		const inlineVe = visualElementStore.get(inlineEl);
		const getterVe = visualElementStore.get(getterEl);
		const conditionalVe = visualElementStore.get(conditionalEl);
		expect(inlineVe).toBeDefined();
		expect(getterVe).toBeDefined();
		expect(conditionalVe).toBeDefined();

		// Update reactive props for both inline object and getter attachments
		state.x = 120;
		state.getterX = 80;
		flushSync();
		await tick();
		await Promise.resolve();

		// VisualElement identity must be preserved across reactive prop updates
		expect(visualElementStore.get(inlineEl)).toBe(inlineVe);
		expect(visualElementStore.get(getterEl)).toBe(getterVe);

		await waitForCondition(() => Number(inlineVe?.getValue('x')?.get()) === 120);
		await waitForCondition(() => Number(getterVe?.getValue('x')?.get()) === 80);

		// Conditional detach must unmount and evict from visualElementStore
		state.enabled = false;
		flushSync();
		await tick();
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(visualElementStore.get(conditionalEl)).toBeUndefined();
	});

	it('wires gestures, custom component forwarding, SVG auto-detection, layout projection, and presets', async () => {
		const onHoverStart = vi.fn();
		const onHoverEnd = vi.fn();
		const onTap = vi.fn();

		instance = mount(MotionAttachmentClientFixture, {
			target: document.body,
			props: {
				onHoverStart,
				onHoverEnd,
				onTap,
			},
		});
		flushSync();
		await tick();

		// Gestures on spread element
		const gestureEl = document.querySelector('[data-testid="spread-gestures"]') as HTMLDivElement;
		expect(gestureEl.tabIndex).toBe(0);

		gestureEl.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse', bubbles: true }));
		await waitForCondition(() => onHoverStart.mock.calls.length === 1);

		gestureEl.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse', bubbles: true }));
		await waitForCondition(() => onHoverEnd.mock.calls.length === 1);

		gestureEl.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse', bubbles: true, isPrimary: true }));
		gestureEl.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'mouse', bubbles: true, isPrimary: true }));
		await waitForCondition(() => onTap.mock.calls.length === 1);

		// Custom Svelte component forwarding {...motionProps(...)}
		const forwardedEl = document.querySelector('[data-testid="forwarded-wrapper"]') as HTMLDivElement;
		const forwardedVe = visualElementStore.get(forwardedEl);
		expect(forwardedVe).toBeDefined();
		await waitForCondition(() => Number(forwardedVe?.getValue('opacity')?.get()) === 1);

		// SVG element auto-detection without `as` (including camelCase SVG tags)
		const circleEl = document.querySelector('[data-testid="svg-circle"]') as SVGCircleElement;
		const circleVe = visualElementStore.get(circleEl);
		expect(circleVe).toBeDefined();
		expect(circleVe?.type).toBe('svg');

		const gradientEl = document.querySelector('[data-testid="svg-linear-gradient"]') as SVGLinearGradientElement;
		const gradientVe = visualElementStore.get(gradientEl);
		expect(gradientVe).toBeDefined();
		expect(gradientVe?.type).toBe('svg');

		// Explicit native tabindex is preserved even when whileTap is active
		const explicitTabindexEl = document.querySelector('[data-testid="explicit-tabindex"]') as HTMLDivElement;
		expect(explicitTabindexEl.getAttribute('tabindex')).toBe('-1');

		// State mutated by ref callback during mount is applied on the first getter effect
		const refMutatedEl = document.querySelector('[data-testid="ref-mutated-getter"]') as HTMLDivElement;
		const refMutatedVe = visualElementStore.get(refMutatedEl);
		await waitForCondition(() => Number(refMutatedVe?.getValue('opacity')?.get()) === 1);

		// Layout projection + LayoutGroup namespace prefix
		const layoutEl = document.querySelector('[data-testid="layout-box"]') as HTMLDivElement;
		const layoutVe = visualElementStore.get(layoutEl);
		expect(layoutVe?.projection).toBeDefined();
		expect(layoutVe?.projection?.options.layoutId).toBe('attach-group-shared-pill');

		// Presets (attach and spread) merge defaults + nested style overrides
		const presetAttachEl = document.querySelector('[data-testid="preset-attach"]') as HTMLDivElement;
		const presetSpreadEl = document.querySelector('[data-testid="preset-spread"]') as HTMLDivElement;
		expect(presetAttachEl.style.padding).toBe('10px');
		expect(presetAttachEl.style.margin).toBe('4px');
		expect(presetSpreadEl.style.padding).toBe('10px');
		expect(presetSpreadEl.style.margin).toBe('6px');
	});

	it('runs out:motionExit inside AnimatePresence and in standalone {#if} blocks', async () => {
		installJsdomAnimateShim();
		const onPresenceExitComplete = vi.fn();
		const onStandaloneExitComplete = vi.fn();
		const state = $state({
			showPresenceItem: true,
			showStandaloneExit: true,
		});

		instance = mount(MotionAttachmentClientFixture, {
			target: document.body,
			props: {
				get showPresenceItem() {
					return state.showPresenceItem;
				},
				get showStandaloneExit() {
					return state.showStandaloneExit;
				},
				onPresenceExitComplete,
				onStandaloneExitComplete,
			},
		});
		flushSync();
		await tick();

		const presenceEl = document.querySelector('[data-testid="presence-exit-item"]') as HTMLDivElement;
		const standaloneEl = document.querySelector('[data-testid="standalone-exit-item"]') as HTMLDivElement;
		const presenceVe = visualElementStore.get(presenceEl);
		const standaloneVe = visualElementStore.get(standaloneEl);
		expect(presenceVe).toBeDefined();
		expect(standaloneVe).toBeDefined();

		await waitForCondition(() => Number(presenceVe?.getValue('opacity')?.get()) === 1);

		state.showPresenceItem = false;
		state.showStandaloneExit = false;
		flushSync();

		await waitForCondition(() => onPresenceExitComplete.mock.calls.length === 1);
		await waitForCondition(() => onStandaloneExitComplete.mock.calls.length === 1);
		await waitForCondition(() => document.querySelector('[data-testid="presence-exit-item"]') === null);
		await waitForCondition(() => document.querySelector('[data-testid="standalone-exit-item"]') === null);
		expect(Number(presenceVe?.getValue('opacity')?.get())).toBe(0);
		expect(Number(standaloneVe?.getValue('opacity')?.get())).toBe(0);
	});

	it('mounts dynamically enabled projections, registers layout listeners on drag projections, and reconciles DOM projection parents', async () => {
		const state = $state({
			dynamicLayout: false,
			dragLayout: false,
			nestedChildLayout: false,
		});

		instance = mount(MotionAttachmentClientFixture, {
			target: document.body,
			props: {
				get dynamicLayout() {
					return state.dynamicLayout;
				},
				get dragLayout() {
					return state.dragLayout;
				},
				get nestedChildLayout() {
					return state.nestedChildLayout;
				},
			},
		});
		flushSync();
		await tick();

		const dynamicEl = document.querySelector('[data-testid="dynamic-layout-box"]') as HTMLDivElement;
		const dynamicVe = visualElementStore.get(dynamicEl);
		expect(dynamicVe?.projection).toBeUndefined();

		state.dynamicLayout = true;
		flushSync();
		await tick();

		expect(dynamicVe?.projection).toBeDefined();
		expect(dynamicVe?.projection?.instance).toBe(dynamicEl);
		expect(dynamicVe?.projection?.options.layout).toBe(true);
		expect(dynamicVe?.projection?.hasListeners('didUpdate')).toBe(true);

		state.dynamicLayout = false;
		flushSync();
		await tick();

		expect(dynamicVe?.projection?.options.layout).toBe(false);

		// Existing drag-only projection registers its layout didUpdate listener when layout becomes true
		const dragEl = document.querySelector('[data-testid="drag-to-layout-box"]') as HTMLDivElement;
		const dragVe = visualElementStore.get(dragEl);
		const existingDragProjection = dragVe?.projection;
		expect(existingDragProjection).toBeDefined();
		if (!existingDragProjection) {
			throw new Error('Expected existing drag projection');
		}

		const startAnimationSpy = vi.spyOn(existingDragProjection, 'startAnimation');
		const identityDelta = {
			x: { translate: 0, scale: 1, origin: 0.5, originPoint: 0 },
			y: { translate: 0, scale: 1, origin: 0.5, originPoint: 0 },
		};
		existingDragProjection.notifyListeners('didUpdate', {
			delta: identityDelta,
			hasLayoutChanged: true,
			hasRelativeTargetChanged: false,
			layout: { x: { min: 0, max: 100 }, y: { min: 0, max: 50 } },
		});
		expect(startAnimationSpy).not.toHaveBeenCalled();

		state.dragLayout = true;
		flushSync();
		await tick();

		expect(dragVe?.projection).toBe(existingDragProjection);
		expect(dragVe?.projection?.options.layout).toBe(true);
		existingDragProjection.notifyListeners('didUpdate', {
			delta: identityDelta,
			hasLayoutChanged: true,
			hasRelativeTargetChanged: false,
			layout: { x: { min: 0, max: 100 }, y: { min: 0, max: 50 } },
		});
		expect(startAnimationSpy).toHaveBeenCalledTimes(1);

		state.dragLayout = false;
		flushSync();
		await tick();

		startAnimationSpy.mockClear();
		existingDragProjection.notifyListeners('didUpdate', {
			delta: identityDelta,
			hasLayoutChanged: true,
			hasRelativeTargetChanged: false,
			layout: { x: { min: 10, max: 110 }, y: { min: 0, max: 50 } },
		});
		expect(startAnimationSpy).not.toHaveBeenCalled();
		startAnimationSpy.mockRestore();

		// Dynamically mounted child projection reconciles its parent to the closest projecting DOM ancestor B (not MotionContext A)
		const parentBEl = document.querySelector('[data-testid="nested-parent-b"]') as HTMLDivElement;
		const childCEl = document.querySelector('[data-testid="nested-child-c"]') as HTMLDivElement;
		const parentBVe = visualElementStore.get(parentBEl);
		const childCVe = visualElementStore.get(childCEl);
		expect(parentBVe?.projection).toBeDefined();
		expect(childCVe?.projection).toBeUndefined();

		state.nestedChildLayout = true;
		flushSync();
		await tick();

		expect(childCVe?.projection).toBeDefined();
		expect(childCVe?.projection?.parent).toBe(parentBVe?.projection);
	});

	it('hydrates server-rendered motionProps markup and animates to target values', async () => {
		const host = document.createElement('div');
		host.innerHTML =
			'<!--[--><div data-testid="hydrated-box" style="opacity: 0.25; transform: translateX(20px);">hydrated</div><!--]-->';
		document.body.appendChild(host);

		instance = hydrate(MotionAttachmentHydrationFixture, {
			target: host,
		});
		flushSync();

		const el = host.querySelector('[data-testid="hydrated-box"]') as HTMLDivElement;
		const ve = visualElementStore.get(el);
		expect(ve).toBeDefined();

		await waitForCondition(() => Number(ve?.getValue('opacity')?.get()) === 1);
		await waitForCondition(() => Number(ve?.getValue('x')?.get()) === 0);
	});
});
