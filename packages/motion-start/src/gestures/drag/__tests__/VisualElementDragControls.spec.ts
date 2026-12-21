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
});
