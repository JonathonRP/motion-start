import { describe, expect, it, vi } from 'vitest';
import { VisualElement } from '../VisualElement.svelte.js';
import type { MotionProps } from '../../motion/types.js';
import { featureDefinitions } from '../../motion/features/definitions.js';
import { frame } from '../../frameloop/index.js';
import type { ResolvedValues, VisualElementOptions } from '../types.js';
import { motionValue, type MotionValue } from '../../value/index.js';
import { isMotionValue } from '../../value/utils/is-motion-value.js';
import { DIRTY_SVG_PATH, DIRTY_TRANSFORM, DIRTY_TRANSFORM_ORIGIN } from '../dom/dirty-slots.js';
import type { IProjectionNode } from '../../projection/node/types.js';
import { nextFrame } from '../../test-utils/component-test-utils.js';

class TestVisualElement extends VisualElement<HTMLElement, {}, {}> {
	type = 'html';

	override scrapeMotionValuesFromProps(props: MotionProps) {
		const scraped: Record<string, MotionValue> = {};
		if (props.style) {
			for (const key in props.style) {
				const value = props.style[key as keyof typeof props.style];
				if (isMotionValue(value)) {
					scraped[key] = value;
				}
			}
		}
		return scraped;
	}

	sortInstanceNodePosition() {
		return 0;
	}

	measureInstanceViewportBox() {
		return {
			x: { min: 0, max: 0 },
			y: { min: 0, max: 0 },
		};
	}

	getBaseTargetFromProps() {
		return undefined;
	}

	readValueFromInstance() {
		return undefined;
	}

	dirtyCalls: Array<{ slots: number; keys: string[] }> = [];
	fullCalls = 0;

	renderDirty(_instance: HTMLElement, dirtySlots: number, dirtyKeys: ReadonlySet<string>) {
		this.dirtyCalls.push({ slots: dirtySlots, keys: Array.from(dirtyKeys) });
	}

	renderFull() {
		this.fullCalls++;
	}
}

function createVisualElement(props: MotionProps = {}, latestValues: ResolvedValues = {}) {
	return new TestVisualElement(
		{
			parent: null,
			props,
			presenceContext: null,
			reducedMotionConfig: 'never',
			blockInitialAnimation: false,
			visualState: { latestValues, renderState: {} },
		} as VisualElementOptions<HTMLElement, {}>,
		{}
	);
}

describe('VisualElement.updateFeatures', () => {
	it('keeps an existing feature mounted when its enabling prop becomes falsy', () => {
		const mount = vi.fn();
		const update = vi.fn();
		const unmount = vi.fn();

		class TestFeature {
			isMounted = false;

			constructor(public node: VisualElement<HTMLElement>) {}

			mount() {
				mount();
			}

			update() {
				update();
			}

			unmount() {
				unmount();
			}
		}

		const originalAnimation = featureDefinitions.animation;
		featureDefinitions.animation = {
			...originalAnimation,
			Feature: TestFeature as never,
			isEnabled: (props: MotionProps) => Boolean(props.animate),
		};

		try {
			const visualElement = createVisualElement({ animate: { opacity: 1 } });

			visualElement.updateFeatures();
			expect(mount).toHaveBeenCalledTimes(1);
			expect(update).not.toHaveBeenCalled();

			visualElement.update({}, null);
			visualElement.updateFeatures();

			expect(update).toHaveBeenCalledTimes(1);
			expect(unmount).not.toHaveBeenCalled();
			expect(visualElement.features.animation).toBeDefined();
		} finally {
			featureDefinitions.animation = originalAnimation;
		}
	});
});

describe('VisualElement.bindToMotionValue', () => {
	it('schedules render through a single change subscription and ignores equal value re-sets', () => {
		const visualElement = createVisualElement();
		const value = motionValue(0);
		const onSpy = vi.spyOn(value, 'on');
		const scheduleRenderSpy = vi.spyOn(visualElement, 'scheduleRender');

		visualElement.addValue('x', value);

		expect(onSpy.mock.calls.map(([eventName]) => eventName)).toEqual(['change']);

		value.set(50);
		expect(visualElement.latestValues.x).toBe(50);
		expect(scheduleRenderSpy).toHaveBeenCalledTimes(1);

		value.set(50);
		expect(scheduleRenderSpy).toHaveBeenCalledTimes(1);

		visualElement.unmount();
	});

	it('cleans up the change subscription on removeValue and unmount', () => {
		const visualElement = createVisualElement();
		const x = motionValue(0);
		const y = motionValue(0);
		const scheduleRenderSpy = vi.spyOn(visualElement, 'scheduleRender');

		visualElement.addValue('x', x);
		visualElement.addValue('y', y);

		visualElement.removeValue('x');
		x.set(100);
		expect(visualElement.latestValues.x).toBeUndefined();
		expect(scheduleRenderSpy).not.toHaveBeenCalled();

		y.set(25);
		expect(visualElement.latestValues.y).toBe(25);
		expect(scheduleRenderSpy).toHaveBeenCalledTimes(1);

		visualElement.unmount();
		y.set(75);
		expect(visualElement.latestValues.y).toBe(25);
		expect(scheduleRenderSpy).toHaveBeenCalledTimes(1);
	});

	it('syncs initial scraped motion values via updateAndNotify so passive effects are bypassed', () => {
		const x = motionValue(0);
		const passiveEffect = vi.fn((_nextValue: number, _set: (v: number) => void) => {
			// Intentionally deferred like useSpring's passive effect.
		});
		x.attach(passiveEffect, () => {});
		const updateAndNotifySpy = vi.spyOn(x, 'updateAndNotify');
		const frameRenderSpy = vi.spyOn(frame, 'render');

		try {
			const visualElement = createVisualElement({ style: { x } }, { x: 42 });

			expect(updateAndNotifySpy).toHaveBeenCalledTimes(1);
			expect(updateAndNotifySpy.mock.calls[0]).toEqual([42]);
			expect(passiveEffect).not.toHaveBeenCalled();
			expect(x.get()).toBe(42);
			expect(frameRenderSpy).not.toHaveBeenCalled();

			visualElement.unmount();
		} finally {
			frameRenderSpy.mockRestore();
		}
	});
});

describe('VisualElement dirty-slot scheduling and projection gate', () => {
	it('classifies dirty keys into transform, transformOrigin, SVG path, and regular keys', () => {
		const el = document.createElement('div');
		const ve = createVisualElement();
		const x = motionValue(0);
		const originX = motionValue(0.5);
		const pathLength = motionValue(0);
		const opacity = motionValue(1);

		ve.mount(el);
		ve.addValue('x', x);
		ve.addValue('originX', originX);
		ve.addValue('pathLength', pathLength);
		ve.addValue('opacity', opacity);
		ve.render();
		ve.dirtyCalls.length = 0;

		x.set(10);
		ve.render();
		expect(ve.dirtyCalls).toEqual([{ slots: DIRTY_TRANSFORM, keys: [] }]);

		ve.dirtyCalls.length = 0;
		originX.set(0.2);
		ve.render();
		expect(ve.dirtyCalls).toEqual([{ slots: DIRTY_TRANSFORM_ORIGIN, keys: [] }]);

		ve.dirtyCalls.length = 0;
		pathLength.set(0.5);
		ve.render();
		expect(ve.dirtyCalls).toEqual([{ slots: DIRTY_SVG_PATH, keys: [] }]);

		ve.dirtyCalls.length = 0;
		opacity.set(0.5);
		ve.render();
		expect(ve.dirtyCalls).toEqual([{ slots: 0, keys: ['opacity'] }]);

		ve.unmount();
	});

	it('falls back to renderFull when explicit render() is called with no dirty state or after scheduleFullRender()', async () => {
		const el = document.createElement('div');
		const ve = createVisualElement();
		ve.mount(el);

		ve.render();
		expect(ve.fullCalls).toBe(1);
		expect(ve.dirtyCalls).toEqual([]);

		const opacity = motionValue(1);
		ve.addValue('opacity', opacity);
		ve.render();
		ve.dirtyCalls.length = 0;
		ve.fullCalls = 0;

		opacity.set(0.5);
		ve.scheduleFullRender();
		await nextFrame();

		expect(ve.fullCalls).toBe(1);
		expect(ve.dirtyCalls).toEqual([]);

		ve.unmount();
	});

	it('marks dirty on setStaticValue and transformTemplate prop changes', () => {
		const el = document.createElement('div');
		const ve = createVisualElement();
		ve.mount(el);

		ve.setStaticValue('rotate', 30);
		ve.render();
		expect(ve.dirtyCalls).toEqual([{ slots: DIRTY_TRANSFORM, keys: [] }]);

		ve.dirtyCalls.length = 0;
		ve.update({ transformTemplate: (_v, gen) => gen }, null);
		ve.render();
		expect(ve.dirtyCalls).toEqual([{ slots: DIRTY_TRANSFORM, keys: [] }]);

		ve.unmount();
	});

	it('routes through renderFull when projection is active and renderDirty when projection is inert', () => {
		const el = document.createElement('div');
		const ve = createVisualElement();
		const opacity = motionValue(1);
		ve.mount(el);
		ve.addValue('opacity', opacity);
		ve.render();
		ve.dirtyCalls.length = 0;
		ve.fullCalls = 0;

		ve.projection = {
			options: {},
			isVisible: true,
			needsReset: false,
			hasProjected: false,
			projectionDelta: undefined,
			mount: vi.fn(),
			unmount: vi.fn(),
		} as unknown as IProjectionNode<unknown>;

		opacity.set(0.8);
		ve.render();
		expect(ve.dirtyCalls).toEqual([{ slots: 0, keys: ['opacity'] }]);
		expect(ve.fullCalls).toBe(0);

		ve.dirtyCalls.length = 0;
		ve.projection.isVisible = false;
		opacity.set(0.6);
		ve.render();
		expect(ve.fullCalls).toBe(1);
		expect(ve.dirtyCalls).toEqual([]);

		ve.unmount();
	});
});
