import { describe, expect, test, vi } from 'vitest';
import type { VisualElement } from '../../../render/VisualElement.svelte.js';
import { motionValue } from '../../../value/index.js';
import { VisualElementDragControls } from '../VisualElementDragControls.js';

function createMockVisualElement(props: Record<string, unknown>) {
	const x = motionValue(0);
	const y = motionValue(0);
	const values = new Map([
		['x', x],
		['y', y],
	]);

	const visualElement = {
		current: document.createElement('div'),
		getProps: () => props,
		getValue: (axis: 'x' | 'y') => values.get(axis),
		hasValue: (axis: 'x' | 'y') => values.has(axis),
		render: vi.fn(),
		measureViewportBox: () => ({ x: { min: 0, max: 100 }, y: { min: 0, max: 100 } }),
		projection: {
			layout: {
				layoutBox: { x: { min: 0, max: 100 }, y: { min: 0, max: 100 } },
			},
			measure: vi.fn(),
		},
	} as unknown as VisualElement<HTMLElement>;

	return { visualElement, x, y };
}

describe('VisualElementDragControls dynamic dragConstraints release', () => {
	test('applies elastic constraints while active and releases immediately when dragConstraints becomes false mid-drag', () => {
		const props: Record<string, unknown> = {
			drag: true,
			dragConstraints: { top: 0, right: 0, bottom: 0, left: 0 },
			dragElastic: 0.2,
		};

		const { visualElement, x, y } = createMockVisualElement(props);
		const controls = new VisualElementDragControls(visualElement);

		// Simulate start() resolving constraints
		(controls as unknown as { resolveConstraints: () => void }).resolveConstraints();

		// While constrained with dragElastic: 0.2, dragging 100px moves only 20px
		const updateAxis = (
			controls as unknown as {
				updateAxis: (axis: 'x' | 'y', point: { x: number; y: number }, offset: { x: number; y: number }) => void;
			}
		).updateAxis.bind(controls);

		updateAxis('x', { x: 100, y: 50 }, { x: 100, y: 50 });
		updateAxis('y', { x: 100, y: 50 }, { x: 100, y: 50 });
		expect(x.get()).toBeCloseTo(20, 4);
		expect(y.get()).toBeCloseTo(10, 4);

		// Releasing dragConstraints to false mid-drag lets the element move 1:1 freely
		props.dragConstraints = false;
		updateAxis('x', { x: 120, y: 60 }, { x: 120, y: 60 });
		updateAxis('y', { x: 120, y: 60 }, { x: 120, y: 60 });
		expect(x.get()).toBe(120);
		expect(y.get()).toBe(60);
	});

	test('also releases active constraints when dragConstraints is cleared to undefined mid-drag', () => {
		const props: Record<string, unknown> = {
			drag: true,
			dragConstraints: { top: 0, right: 0, bottom: 0, left: 0 },
			dragElastic: 0.25,
		};

		const { visualElement, x, y } = createMockVisualElement(props);
		const controls = new VisualElementDragControls(visualElement);

		(controls as unknown as { resolveConstraints: () => void }).resolveConstraints();

		const updateAxis = (
			controls as unknown as {
				updateAxis: (axis: 'x' | 'y', point: { x: number; y: number }, offset: { x: number; y: number }) => void;
			}
		).updateAxis.bind(controls);

		updateAxis('x', { x: -80, y: -40 }, { x: -80, y: -40 });
		updateAxis('y', { x: -80, y: -40 }, { x: -80, y: -40 });
		expect(x.get()).toBeCloseTo(-20, 4);
		expect(y.get()).toBeCloseTo(-10, 4);

		props.dragConstraints = undefined;
		updateAxis('x', { x: -95, y: -55 }, { x: -95, y: -55 });
		updateAxis('y', { x: -95, y: -55 }, { x: -95, y: -55 });
		expect(x.get()).toBe(-95);
		expect(y.get()).toBe(-55);
	});

	test('keeps applying elastic constraints across moves while dragConstraints remains active', () => {
		const props: Record<string, unknown> = {
			drag: true,
			dragConstraints: { top: 0, right: 0, bottom: 0, left: 0 },
			dragElastic: 0.2,
		};

		const { visualElement, x, y } = createMockVisualElement(props);
		const controls = new VisualElementDragControls(visualElement);

		(controls as unknown as { resolveConstraints: () => void }).resolveConstraints();

		const updateAxis = (
			controls as unknown as {
				updateAxis: (axis: 'x' | 'y', point: { x: number; y: number }, offset: { x: number; y: number }) => void;
			}
		).updateAxis.bind(controls);

		updateAxis('x', { x: 50, y: 25 }, { x: 50, y: 25 });
		updateAxis('y', { x: 50, y: 25 }, { x: 50, y: 25 });
		expect(x.get()).toBeCloseTo(10, 4);
		expect(y.get()).toBeCloseTo(5, 4);

		updateAxis('x', { x: 150, y: 75 }, { x: 150, y: 75 });
		updateAxis('y', { x: 150, y: 75 }, { x: 150, y: 75 });
		expect(x.get()).toBeCloseTo(30, 4);
		expect(y.get()).toBeCloseTo(15, 4);
	});

	test('ignores cached constraints in startAnimation when dragConstraints becomes false before release', async () => {
		const props: Record<string, unknown> = {
			drag: true,
			dragConstraints: { top: 0, right: 0, bottom: 0, left: 0 },
			dragElastic: 0.2,
		};

		const { visualElement } = createMockVisualElement(props);
		const controls = new VisualElementDragControls(visualElement);

		(controls as unknown as { resolveConstraints: () => void }).resolveConstraints();

		const startAxisSpy = vi
			.spyOn(
				controls as unknown as {
					startAxisValueAnimation: (axis: 'x' | 'y', transition: Record<string, unknown>) => Promise<void>;
				},
				'startAxisValueAnimation'
			)
			.mockResolvedValue(undefined);

		// Simulate dragConstraints flipping to false on the final onDrag before pointer release (no extra updateAxis)
		props.dragConstraints = false;
		await (
			controls as unknown as { startAnimation: (velocity: { x: number; y: number }) => Promise<void> }
		).startAnimation({
			x: 100,
			y: 50,
		});

		expect(startAxisSpy).toHaveBeenCalledTimes(2);
		for (const [, transition] of startAxisSpy.mock.calls) {
			expect(transition).not.toHaveProperty('min');
			expect(transition).not.toHaveProperty('max');
		}
	});
});
