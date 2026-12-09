import type { Axis, Box } from '../../projection/geometry/types.js';
import type { ReactiveInvalidation } from '../../utils/reactive-invalidation.js';

export interface ReorderContext<T> {
	axis: 'x' | 'y';
	registerItem: (item: T, layout: Box) => void;
	unregisterItem: (item: T) => void;
	updateOrder: (item: T, offset: number, velocity: number) => void;
	setItemElement?: (item: T, element: HTMLElement | null) => void;
	/**
	 * A stable, reactive invalidation token. It only changes when
	 * `updateOrder` produces a genuinely new order, so consumers can use it
	 * as a layout dependency without re-snapshotting on every drag tick.
	 */
	layoutInvalidation: ReactiveInvalidation;
}

export interface ReorderBoardGroup<T = any> {
	context: ReorderContext<T>;
	getElement: () => HTMLElement | null;
	getValues: () => T[];
	getAxis: () => 'x' | 'y';
	getItemElement: (item: T) => HTMLElement | undefined;
	invalidateLayout: () => void;
	onReorder: (newOrder: T[], moved?: T) => void;
}

export interface ReorderBoardContext {
	add: (group: ReorderBoardGroup<any>) => () => void;
	drag: (
		fromContext: ReorderContext<any>,
		value: unknown,
		element: HTMLElement,
		event?: MouseEvent | TouchEvent | PointerEvent
	) => boolean;
	receive: (toContext: ReorderContext<any>, value: unknown, element: HTMLElement) => boolean;
	end: (value: unknown) => void;
}

export interface ItemData<T> {
	value: T;
	layout: Axis;
}
