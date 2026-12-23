import { afterEach, describe, expect, test, vi } from 'vitest';
import { frameData, frameSteps } from '../../../frameloop/index.js';
import type { VisualElement } from '../../../render/VisualElement.svelte.js';
import { motionValue } from '../../../value/index.js';
import type { DragConstraintsInfo, DragConstraintsResolver } from '../types.js';
import { VisualElementDragControls } from '../VisualElementDragControls.js';

function createMockVisualElement(
	props: Record<string, unknown>,
	options: {
		initialX?: number;
		initialY?: number;
		layoutBox?: { x: { min: number; max: number }; y: { min: number; max: number } };
	} = {}
) {
	const x = motionValue(options.initialX ?? 0);
	const y = motionValue(options.initialY ?? 0);
	const values = new Map([
		['x', x],
		['y', y],
	]);
	const layoutBox = options.layoutBox ?? {
		x: { min: 0, max: 100 },
		y: { min: 0, max: 100 },
	};

	const visualElement = {
		current: document.createElement('div'),
		getProps: () => props,
		getValue: (axis: 'x' | 'y') => values.get(axis),
		hasValue: (axis: 'x' | 'y') => values.has(axis),
		getTransformPagePoint: () => undefined,
		render: vi.fn(),
		measureViewportBox: () => ({ x: { ...layoutBox.x }, y: { ...layoutBox.y } }),
		projection: {
			layout: {
				layoutBox,
			},
			measure: vi.fn(),
			root: {
				scroll: { offset: { x: 0, y: 0 } },
			},
		},
	} as unknown as VisualElement<HTMLElement>;

	return { visualElement, x, y };
}

function createPointerEvent(type: string, x: number, y: number): PointerEvent {
	const event = new PointerEvent(type, {
		bubbles: true,
		isPrimary: true,
		clientX: x,
		clientY: y,
		button: 0,
	});
	Object.defineProperty(event, 'pageX', { value: x, configurable: true });
	Object.defineProperty(event, 'pageY', { value: y, configurable: true });
	return event;
}

function dispatchPointerMove(x: number, y: number, timestamp: number) {
	frameData.timestamp = timestamp;
	window.dispatchEvent(createPointerEvent('pointermove', x, y));
	frameSteps.update.process(frameData);
}

function dispatchPointerUp(x: number, y: number, timestamp: number) {
	frameData.timestamp = timestamp;
	window.dispatchEvent(createPointerEvent('pointerup', x, y));
}

const activeControls: VisualElementDragControls[] = [];

function createDragControls(visualElement: VisualElement<HTMLElement>) {
	const controls = new VisualElementDragControls(visualElement);
	activeControls.push(controls);
	return controls;
}

afterEach(() => {
	while (activeControls.length > 0) {
		activeControls.pop()?.cancel();
	}
	vi.restoreAllMocks();
});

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

describe('VisualElementDragControls functional dragConstraints', () => {
	test('resolves constraints before updateAxis for zero-lag break-free and unconstrained release', () => {
		const resolver = vi.fn<DragConstraintsResolver>(({ offset }) =>
			Math.hypot(offset.x, offset.y) >= 60 ? false : { top: 0, right: 0, bottom: 0, left: 0 }
		);

		const props: Record<string, unknown> = {
			drag: true,
			dragConstraints: resolver,
			dragElastic: 0.2,
		};

		const { visualElement, x, y } = createMockVisualElement(props);
		const controls = createDragControls(visualElement);
		const startAxisSpy = vi
			.spyOn(
				controls as unknown as {
					startAxisValueAnimation: (axis: 'x' | 'y', transition: Record<string, unknown>) => Promise<void>;
				},
				'startAxisValueAnimation'
			)
			.mockResolvedValue(undefined);

		frameData.timestamp = 100;
		controls.start(createPointerEvent('pointerdown', 0, 0));

		// First move (30px < 60px): invoked once (not twice for onStart + onMove), constrained elastically
		dispatchPointerMove(30, 0, 116);
		expect(resolver).toHaveBeenCalledTimes(1);
		expect(x.get()).toBeCloseTo(6, 4);
		expect(y.get()).toBe(0);

		// Crossing threshold (60px >= 60px): releases on the exact same frame (no 1-frame lag)
		dispatchPointerMove(60, 20, 132);
		expect(resolver).toHaveBeenCalledTimes(2);
		expect(x.get()).toBe(60);
		expect(y.get()).toBe(20);

		// Releasing while broken free runs unconstrained inertia (no min/max)
		dispatchPointerUp(60, 20, 148);
		expect(resolver).toHaveBeenCalledTimes(2);
		expect(startAxisSpy).toHaveBeenCalledTimes(2);
		for (const [, transition] of startAxisSpy.mock.calls) {
			expect(transition).not.toHaveProperty('min');
			expect(transition).not.toHaveProperty('max');
		}
	});

	test('supports stateless one-way break-free via info.constraints and re-tethers on a new drag', () => {
		const seenConstraints: Array<DragConstraintsInfo['constraints']> = [];
		const resolver: DragConstraintsResolver = ({ offset, constraints }) => {
			seenConstraints.push(constraints);
			if (constraints === false) return false;
			return Math.abs(offset.x) >= 50 ? false : { top: 0, right: 0, bottom: 0, left: 0 };
		};

		const props: Record<string, unknown> = {
			drag: true,
			dragConstraints: resolver,
			dragElastic: 0.2,
		};

		const { visualElement, x } = createMockVisualElement(props);
		const controls = createDragControls(visualElement);
		vi.spyOn(
			controls as unknown as {
				startAxisValueAnimation: (axis: 'x' | 'y', transition: Record<string, unknown>) => Promise<void>;
			},
			'startAxisValueAnimation'
		).mockResolvedValue(undefined);

		// Drag #1
		frameData.timestamp = 100;
		controls.start(createPointerEvent('pointerdown', 0, 0));

		dispatchPointerMove(20, 0, 116);
		expect(seenConstraints[0]).toBeUndefined();
		expect(x.get()).toBeCloseTo(4, 4);

		dispatchPointerMove(55, 0, 132);
		expect(seenConstraints[1]).toEqual({ x: { min: 0, max: 0 }, y: { min: 0, max: 0 } });
		expect(x.get()).toBe(55);

		// Pulling back inside threshold stays broken free because constraints === false
		dispatchPointerMove(15, 0, 148);
		expect(seenConstraints[2]).toBe(false);
		expect(x.get()).toBe(15);

		dispatchPointerUp(15, 0, 164);

		// Drag #2 starts fresh: constraints is undefined again, so card re-tethers
		x.set(0);
		frameData.timestamp = 300;
		controls.start(createPointerEvent('pointerdown', 0, 0));

		dispatchPointerMove(25, 0, 316);
		expect(seenConstraints[3]).toBeUndefined();
		expect(x.get()).toBeCloseTo(5, 4);

		dispatchPointerUp(25, 0, 332);
	});

	test('treats returning undefined as unconstrained', () => {
		const props: Record<string, unknown> = {
			drag: true,
			dragConstraints: (({ offset }) =>
				offset.x > 40 ? undefined : { left: 0, right: 0 }) satisfies DragConstraintsResolver,
			dragElastic: 0.2,
		};

		const { visualElement, x } = createMockVisualElement(props);
		const controls = createDragControls(visualElement);
		const startAxisSpy = vi
			.spyOn(
				controls as unknown as {
					startAxisValueAnimation: (axis: 'x' | 'y', transition: Record<string, unknown>) => Promise<void>;
				},
				'startAxisValueAnimation'
			)
			.mockResolvedValue(undefined);

		frameData.timestamp = 100;
		controls.start(createPointerEvent('pointerdown', 0, 0));

		dispatchPointerMove(20, 0, 116);
		expect(x.get()).toBeCloseTo(4, 4);

		dispatchPointerMove(50, 0, 132);
		expect(x.get()).toBe(50);

		dispatchPointerUp(50, 0, 148);
		for (const [, transition] of startAxisSpy.mock.calls) {
			expect(transition).not.toHaveProperty('min');
			expect(transition).not.toHaveProperty('max');
		}
	});

	test('passes target (originPoint + offset) and velocity, and applies dynamically updated bounds', () => {
		const receivedInfos: DragConstraintsInfo[] = [];
		const resolver: DragConstraintsResolver = (info) => {
			receivedInfos.push({
				point: { ...info.point },
				delta: { ...info.delta },
				offset: { ...info.offset },
				velocity: { ...info.velocity },
				target: { ...info.target },
				constraints: info.constraints,
			});
			// High velocity or target past 150 widens bounds from [0, 100] to [0, 300]
			if (Math.abs(info.velocity.x) > 1000 || info.target.x > 150) {
				return { left: 0, right: 300 };
			}
			return { left: 0, right: 100 };
		};

		const props: Record<string, unknown> = {
			drag: 'x',
			dragConstraints: resolver,
			dragElastic: 0.5,
		};

		const { visualElement, x } = createMockVisualElement(props, { initialX: 100 });
		const controls = createDragControls(visualElement);
		const startAxisSpy = vi
			.spyOn(
				controls as unknown as {
					startAxisValueAnimation: (axis: 'x' | 'y', transition: Record<string, unknown>) => Promise<void>;
				},
				'startAxisValueAnimation'
			)
			.mockResolvedValue(undefined);

		frameData.timestamp = 100;
		controls.start(createPointerEvent('pointerdown', 0, 0));

		// Move 20px slowly over 100ms -> target.x = 120 -> constrained to right: 100 (elastic 0.5 => 110)
		dispatchPointerMove(20, 0, 200);
		expect(receivedInfos[0].offset).toEqual({ x: 20, y: 0 });
		expect(receivedInfos[0].target).toEqual({ x: 120, y: 0 });
		expect(x.get()).toBeCloseTo(110, 4);

		// Move 20px more over 100ms -> velocity reflects prior segment (200px/s), still <= 1000 and target.x = 140 <= 150
		dispatchPointerMove(40, 0, 300);
		expect(receivedInfos[1].target).toEqual({ x: 140, y: 0 });
		expect(receivedInfos[1].velocity.x).toBeCloseTo(200, 1);
		expect(x.get()).toBeCloseTo(120, 4);

		// Move to offset 60px -> target.x = 160 -> widens bounds to [0, 300] so 160 is unconstrained inside [0, 300]
		dispatchPointerMove(60, 0, 400);
		expect(receivedInfos[2].target).toEqual({ x: 160, y: 0 });
		expect(x.get()).toBe(160);

		// Release uses the latest resolved bounds { min: 0, max: 300 }
		dispatchPointerUp(60, 0, 450);
		expect(startAxisSpy).toHaveBeenCalledTimes(1);
		expect(startAxisSpy.mock.calls[0][1]).toMatchObject({ min: 0, max: 300 });
	});

	test('supports returning a RefObject mid-drag, caches measurement per drag session, and refreshes on next drag', () => {
		const container = document.createElement('div');
		const rectSpy = vi.spyOn(container, 'getBoundingClientRect').mockReturnValue({
			x: 100,
			y: 50,
			left: 100,
			top: 50,
			right: 600,
			bottom: 450,
			width: 500,
			height: 400,
			toJSON: () => ({}),
		});
		const containerRef = { current: container };

		const props: Record<string, unknown> = {
			drag: true,
			dragConstraints: (({ offset }) =>
				Math.abs(offset.x) >= 50
					? containerRef
					: { top: 0, right: 0, bottom: 0, left: 0 }) satisfies DragConstraintsResolver,
			dragElastic: 0,
		};

		// Card is 100x100 positioned at x:[200, 300], y:[100, 200] inside container x:[100, 600], y:[50, 450]
		// Expected element-relative container bounds: x:[-100, 300], y:[-50, 250]
		const { visualElement, x, y } = createMockVisualElement(props, {
			layoutBox: { x: { min: 200, max: 300 }, y: { min: 100, max: 200 } },
		});
		const controls = createDragControls(visualElement);
		vi.spyOn(
			controls as unknown as {
				startAxisValueAnimation: (axis: 'x' | 'y', transition: Record<string, unknown>) => Promise<void>;
			},
			'startAxisValueAnimation'
		).mockResolvedValue(undefined);

		frameData.timestamp = 100;
		controls.start(createPointerEvent('pointerdown', 0, 0));

		// Tethered to card border (dragElastic: 0 => clamped to 0)
		dispatchPointerMove(30, 20, 116);
		expect(x.get()).toBe(0);
		expect(y.get()).toBe(0);
		expect(rectSpy).toHaveBeenCalledTimes(0);

		// Breaks free into containerRef; clamped to container max (300, 250)
		dispatchPointerMove(350, 300, 132);
		expect(x.get()).toBe(300);
		expect(y.get()).toBe(250);
		expect(rectSpy).toHaveBeenCalledTimes(1);

		// Subsequent move with same ref reuses session cache (no extra DOM measurement)
		dispatchPointerMove(-150, -80, 148);
		expect(x.get()).toBe(-100);
		expect(y.get()).toBe(-50);
		expect(rectSpy).toHaveBeenCalledTimes(1);

		dispatchPointerUp(-150, -80, 164);

		// Next drag re-measures containerRef cleanly
		x.set(0);
		y.set(0);
		frameData.timestamp = 300;
		controls.start(createPointerEvent('pointerdown', 0, 0));
		dispatchPointerMove(60, 0, 316);
		expect(rectSpy).toHaveBeenCalledTimes(2);
		expect(x.get()).toBe(60);

		dispatchPointerUp(60, 0, 332);
	});

	test('resolves functional constraints on release if dragDirectionLock locked on the final move', () => {
		const resolver = vi.fn<DragConstraintsResolver>(() => ({ left: -20, right: 20 }));
		const props: Record<string, unknown> = {
			drag: true,
			dragDirectionLock: true,
			dragConstraints: resolver,
		};

		const { visualElement } = createMockVisualElement(props);
		const controls = createDragControls(visualElement);
		const startAxisSpy = vi
			.spyOn(
				controls as unknown as {
					startAxisValueAnimation: (axis: 'x' | 'y', transition: Record<string, unknown>) => Promise<void>;
				},
				'startAxisValueAnimation'
			)
			.mockResolvedValue(undefined);

		frameData.timestamp = 100;
		controls.start(createPointerEvent('pointerdown', 0, 0));

		// First move crosses lockThreshold (10px), locks direction to 'x' and returns early before updateAxis
		dispatchPointerMove(25, 0, 116);
		expect(resolver).toHaveBeenCalledTimes(0);

		// Immediate release resolves constraints once before starting inertia animation
		dispatchPointerUp(25, 0, 132);
		expect(resolver).toHaveBeenCalledTimes(1);
		expect(startAxisSpy).toHaveBeenCalledTimes(1);
		expect(startAxisSpy.mock.calls[0][1]).toMatchObject({ min: -20, max: 20 });
	});
});
