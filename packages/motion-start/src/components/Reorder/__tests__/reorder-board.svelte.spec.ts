import { flushSync, mount, tick, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { elementDragControls } from '../../../gestures/drag/VisualElementDragControls.js';
import { visualElementStore } from '../../../render/store.js';
import { motionValue } from '../../../value/index.js';
import type { ReorderBoardContext, ReorderContext } from '../types.js';
import ReorderBoardFixture from './ReorderBoardFixture.svelte';

let instance: ReturnType<typeof mount> | undefined;

function mockRect(element: Element, left: number, top: number, width: number, height: number) {
	vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({
		x: left,
		y: top,
		left,
		top,
		right: left + width,
		bottom: top + height,
		width,
		height,
		toJSON: () => ({}),
	});
}

afterEach(async () => {
	vi.restoreAllMocks();
	if (instance) await unmount(instance);
	instance = undefined;
	document.body.innerHTML = '';
});

describe('Reorder.Board', () => {
	it('moves an item into another group at the slot matching its midpoint and invalidates both groups', async () => {
		let board: ReorderBoardContext | null = null;
		let leftContext: ReorderContext<string> | null = null;
		let rightContext: ReorderContext<string> | null = null;
		const leftReorders: Array<{ values: string[]; moved?: string }> = [];
		const rightReorders: Array<{ values: string[]; moved?: string }> = [];

		instance = mount(ReorderBoardFixture, {
			target: document.body,
			props: {
				onBoard: (ctx: ReorderBoardContext | null) => {
					board = ctx;
				},
				onLeftContext: (ctx: ReorderContext<string> | null) => {
					leftContext = ctx;
				},
				onRightContext: (ctx: ReorderContext<string> | null) => {
					rightContext = ctx;
				},
				onLeftReorder: (values: string[], moved?: string) => leftReorders.push({ values, moved }),
				onRightReorder: (values: string[], moved?: string) => rightReorders.push({ values, moved }),
			},
		});
		flushSync();

		const leftGroup = document.querySelector('[data-testid="group-left"]') as HTMLElement;
		const rightGroup = document.querySelector('[data-testid="group-right"]') as HTMLElement;
		const itemA = document.querySelector('[data-testid="item-a"]') as HTMLElement;
		const itemC = document.querySelector('[data-testid="item-c"]') as HTMLElement;
		const itemD = document.querySelector('[data-testid="item-d"]') as HTMLElement;

		leftContext!.setItemElement?.('a', itemA);
		rightContext!.setItemElement?.('c', itemC);
		rightContext!.setItemElement?.('d', itemD);

		// Position itemA's center between itemC (center y=25) and itemD (center y=85).
		mockRect(itemA, 220, 40, 100, 30);
		mockRect(itemC, 200, 0, 140, 50);
		mockRect(itemD, 200, 60, 140, 50);
		mockRect(leftGroup, 0, 0, 140, 200);
		mockRect(rightGroup, 200, 0, 140, 200);

		const originalElementsFromPoint = document.elementsFromPoint;
		document.elementsFromPoint = vi.fn(() => [itemA, rightGroup]);

		try {
			const leftTokenBefore = leftContext!.layoutInvalidation.current;
			const rightTokenBefore = rightContext!.layoutInvalidation.current;

			const moved = board!.drag(leftContext!, 'a', itemA);
			await tick();

			expect(moved).toBe(true);
			expect(leftContext!.layoutInvalidation.current).not.toBe(leftTokenBefore);
			expect(rightContext!.layoutInvalidation.current).not.toBe(rightTokenBefore);
			expect(leftReorders).toEqual([{ values: ['b'], moved: 'a' }]);
			expect(rightReorders).toEqual([{ values: ['c', 'a', 'd'], moved: 'a' }]);
		} finally {
			document.elementsFromPoint = originalElementsFromPoint;
		}
	});

	it('respects canMove when it returns false', async () => {
		let board: ReorderBoardContext | null = null;
		let leftContext: ReorderContext<string> | null = null;
		const canMove = vi.fn(() => false);
		const leftReorder = vi.fn();
		const rightReorder = vi.fn();

		instance = mount(ReorderBoardFixture, {
			target: document.body,
			props: {
				canMove,
				onBoard: (ctx: ReorderBoardContext | null) => {
					board = ctx;
				},
				onLeftContext: (ctx: ReorderContext<string> | null) => {
					leftContext = ctx;
				},
				onLeftReorder: leftReorder,
				onRightReorder: rightReorder,
			},
		});
		flushSync();

		const rightGroup = document.querySelector('[data-testid="group-right"]') as HTMLElement;
		const itemA = document.querySelector('[data-testid="item-a"]') as HTMLElement;
		mockRect(itemA, 220, 20, 100, 30);

		const originalElementsFromPoint = document.elementsFromPoint;
		document.elementsFromPoint = vi.fn(() => [itemA, rightGroup]);

		try {
			const moved = board!.drag(leftContext!, 'a', itemA);
			await tick();

			expect(moved).toBe(false);
			expect(canMove).toHaveBeenCalledWith('a', ['a', 'b'], ['c', 'd']);
			expect(leftReorder).not.toHaveBeenCalled();
			expect(rightReorder).not.toHaveBeenCalled();
		} finally {
			document.elementsFromPoint = originalElementsFromPoint;
		}
	});

	it('moves an item into an empty target group', async () => {
		let board: ReorderBoardContext | null = null;
		let leftContext: ReorderContext<string> | null = null;
		const leftReorders: string[][] = [];
		const rightReorders: string[][] = [];

		instance = mount(ReorderBoardFixture, {
			target: document.body,
			props: {
				initialLeft: ['a', 'b'],
				initialRight: [],
				onBoard: (ctx: ReorderBoardContext | null) => {
					board = ctx;
				},
				onLeftContext: (ctx: ReorderContext<string> | null) => {
					leftContext = ctx;
				},
				onLeftReorder: (values: string[]) => leftReorders.push(values),
				onRightReorder: (values: string[]) => rightReorders.push(values),
			},
		});
		flushSync();

		const rightGroup = document.querySelector('[data-testid="group-right"]') as HTMLElement;
		const itemA = document.querySelector('[data-testid="item-a"]') as HTMLElement;
		mockRect(itemA, 220, 20, 100, 30);

		const originalElementsFromPoint = document.elementsFromPoint;
		document.elementsFromPoint = vi.fn(() => [itemA, rightGroup]);

		try {
			expect(board!.drag(leftContext!, 'a', itemA)).toBe(true);
			await tick();

			expect(leftReorders).toEqual([['b']]);
			expect(rightReorders).toEqual([['a']]);
		} finally {
			document.elementsFromPoint = originalElementsFromPoint;
		}
	});

	it('falls back to group bounds when elementsFromPoint returns empty offscreen', async () => {
		let board: ReorderBoardContext | null = null;
		let leftContext: ReorderContext<string> | null = null;
		const leftReorders: string[][] = [];
		const rightReorders: string[][] = [];

		instance = mount(ReorderBoardFixture, {
			target: document.body,
			props: {
				initialLeft: ['a', 'b'],
				initialRight: ['c'],
				onBoard: (ctx: ReorderBoardContext | null) => {
					board = ctx;
				},
				onLeftContext: (ctx: ReorderContext<string> | null) => {
					leftContext = ctx;
				},
				onLeftReorder: (values: string[]) => leftReorders.push(values),
				onRightReorder: (values: string[]) => rightReorders.push(values),
			},
		});
		flushSync();

		const leftGroup = document.querySelector('[data-testid="group-left"]') as HTMLElement;
		const rightGroup = document.querySelector('[data-testid="group-right"]') as HTMLElement;
		const itemA = document.querySelector('[data-testid="item-a"]') as HTMLElement;
		const itemC = document.querySelector('[data-testid="item-c"]') as HTMLElement;

		mockRect(leftGroup, 0, 2000, 150, 200);
		mockRect(rightGroup, 200, 2000, 150, 200);
		mockRect(itemC, 210, 2010, 100, 30);
		mockRect(itemA, 220, 2050, 100, 30);

		const originalElementsFromPoint = document.elementsFromPoint;
		document.elementsFromPoint = vi.fn(() => []);

		try {
			expect(board!.drag(leftContext!, 'a', itemA)).toBe(true);
			await tick();

			expect(leftReorders).toEqual([['b']]);
			expect(rightReorders).toEqual([['c', 'a']]);
		} finally {
			document.elementsFromPoint = originalElementsFromPoint;
		}
	});

	it('hands off drag via PanSession immediate start, preserving whileDrag values and replaying newer moves', async () => {
		let board: ReorderBoardContext | null = null;
		let leftContext: ReorderContext<string> | null = null;
		let rightContext: ReorderContext<string> | null = null;

		instance = mount(ReorderBoardFixture, {
			target: document.body,
			props: {
				onBoard: (ctx: ReorderBoardContext | null) => {
					board = ctx;
				},
				onLeftContext: (ctx: ReorderContext<string> | null) => {
					leftContext = ctx;
				},
				onRightContext: (ctx: ReorderContext<string> | null) => {
					rightContext = ctx;
				},
			},
		});
		flushSync();

		const rightGroup = document.querySelector('[data-testid="group-right"]') as HTMLElement;
		const itemA = document.querySelector('[data-testid="item-a"]') as HTMLElement;
		mockRect(itemA, 220, 40, 100, 30);

		const prevScale = motionValue(1.05);
		const prevX = motionValue(180);
		const prevVe = {
			values: new Map<string, any>([
				['scale', prevScale],
				['x', prevX],
				['zIndex', motionValue(1)],
			]),
		} as any;
		const dragEvent = Object.assign(new PointerEvent('pointermove', { clientX: 270, clientY: 55, isPrimary: true }), {
			pageX: 270,
			pageY: 55,
		});
		const newerMoveEvent = Object.assign(
			new PointerEvent('pointermove', { clientX: 280, clientY: 60, isPrimary: true }),
			{ pageX: 280, pageY: 60 }
		);
		const prevSessionEnd = vi.fn();
		const prevCancel = vi.fn();
		const prevStop = vi.fn();
		const prevControls = {
			isDragging: true,
			panSession: { end: prevSessionEnd, lastMoveEvent: newerMoveEvent },
			cancel: prevCancel,
			stop: prevStop,
		} as any;

		visualElementStore.set(itemA, prevVe);
		elementDragControls.set(prevVe, prevControls);

		const newItem = document.createElement('li');
		rightGroup.appendChild(newItem);
		// Placed 40px right and 20px below the old visual centre (270, 55) -> (310, 75)
		mockRect(newItem, 260, 60, 100, 30);

		const nextValues = new Map<string, ReturnType<typeof motionValue>>();
		const readValue = vi.fn((key: string) => (key === 'scale' ? 1 : undefined));
		const nextRender = vi.fn();
		const nextVe = {
			getTransformPagePoint: () => undefined,
			readValue,
			getValue: (key: string, defaultValue: any) => {
				let mv = nextValues.get(key);
				if (!mv) {
					mv = motionValue(defaultValue);
					nextValues.set(key, mv);
				}
				return mv;
			},
			render: nextRender,
		} as any;
		const handlePointerMove = vi.fn();
		const nextStart = vi.fn();
		const nextControls = {
			start: nextStart,
			panSession: { handlePointerMove },
		} as any;

		visualElementStore.set(newItem, nextVe);
		elementDragControls.set(nextVe, nextControls);

		const originalElementsFromPoint = document.elementsFromPoint;
		document.elementsFromPoint = vi.fn(() => [itemA, rightGroup]);

		try {
			expect(board!.drag(leftContext!, 'a', itemA, dragEvent)).toBe(true);
			// Simulate move semantics: source item unmounts before target receives.
			itemA.remove();

			expect(board!.receive(rightContext!, 'a', newItem)).toBe(true);
			expect(prevSessionEnd).toHaveBeenCalledTimes(1);

			await tick();
			await Promise.resolve();

			expect(readValue).toHaveBeenCalledWith('scale', 1.05);
			expect(nextValues.get('scale')?.get()).toBe(1.05);
			expect(nextValues.has('zIndex')).toBe(false);
			expect(nextValues.get('x')?.get()).toBe(-40);
			expect(nextValues.get('y')?.get()).toBe(-20);
			expect(nextRender).toHaveBeenCalledTimes(1);
			expect(prevCancel).toHaveBeenCalledTimes(1);
			expect(prevStop).not.toHaveBeenCalled();
			expect(nextStart).toHaveBeenCalledWith(dragEvent, { immediate: true });
			expect(handlePointerMove).toHaveBeenCalledWith(
				newerMoveEvent,
				expect.objectContaining({ point: { x: 280, y: 60 } })
			);
		} finally {
			document.elementsFromPoint = originalElementsFromPoint;
			visualElementStore.delete(itemA);
			visualElementStore.delete(newItem);
			elementDragControls.delete(prevVe);
			elementDragControls.delete(nextVe);
		}
	});

	it('does not spam onReorder when a target group declines to mount the moved item', async () => {
		let board: ReorderBoardContext | null = null;
		let leftContext: ReorderContext<string> | null = null;
		const leftReorder = vi.fn();
		const rightReorder = vi.fn();

		instance = mount(ReorderBoardFixture, {
			target: document.body,
			props: {
				applyReorder: false,
				onBoard: (ctx: ReorderBoardContext | null) => {
					board = ctx;
				},
				onLeftContext: (ctx: ReorderContext<string> | null) => {
					leftContext = ctx;
				},
				onLeftReorder: leftReorder,
				onRightReorder: rightReorder,
			},
		});
		flushSync();

		const rightGroup = document.querySelector('[data-testid="group-right"]') as HTMLElement;
		const itemA = document.querySelector('[data-testid="item-a"]') as HTMLElement;
		mockRect(itemA, 220, 40, 100, 30);

		const prevVe = { values: new Map() } as any;
		const prevControls = { isDragging: true } as any;
		visualElementStore.set(itemA, prevVe);
		elementDragControls.set(prevVe, prevControls);

		const originalElementsFromPoint = document.elementsFromPoint;
		document.elementsFromPoint = vi.fn(() => [itemA, rightGroup]);

		try {
			const e1 = new PointerEvent('pointermove', { clientX: 270, clientY: 55 });
			const e2 = new PointerEvent('pointermove', { clientX: 275, clientY: 55 });

			expect(board!.drag(leftContext!, 'a', itemA, e1)).toBe(true);
			expect(board!.drag(leftContext!, 'a', itemA, e2)).toBe(true);
			await tick();

			expect(leftReorder).toHaveBeenCalledTimes(1);
			expect(rightReorder).toHaveBeenCalledTimes(1);

			// Once the gesture ends, a new gesture can trigger another move.
			board!.end('a');
			expect(board!.drag(leftContext!, 'a', itemA, e2)).toBe(true);
			expect(rightReorder).toHaveBeenCalledTimes(2);
		} finally {
			document.elementsFromPoint = originalElementsFromPoint;
			visualElementStore.delete(itemA);
			elementDragControls.delete(prevVe);
		}
	});
});
