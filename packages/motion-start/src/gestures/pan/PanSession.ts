/** 
based on framer-motion@11.11.11,
Copyright (c) 2018 Framer B.V.
*/

import type { EventInfo } from '../../events/types.js';
import { extractEventInfo } from '../../events/event-info.js';
import { frame, cancelFrame } from '../../frameloop/index.js';
import { millisecondsToSeconds, secondsToMilliseconds } from '../../utils/time-conversion.js';
import { addPointerEvent } from '../../events/add-pointer-event.js';
import type { Point, TransformPoint } from '../../projection/geometry/types.js';
import { pipe } from '../../utils/pipe.js';
import { distance2D } from '../../utils/distance.js';
import { frameData } from '../../frameloop/index.js';
import { isPrimaryPointer } from '../../events/utils/is-primary-pointer.js';

/**
 * Passed in to pan event handlers like `onPan` the `PanInfo` object contains
 * information about the current state of the pan gesture such as its
 * `point`, `delta`, `offset` and `velocity`.
 *
 * ```jsx
 * <motion.div onPan={(event, info) => {
 *   console.log(info.point.x, info.point.y)
 * }} />
 * ```
 *
 * @public
 */
export interface PanInfo {
	/**
	 * Contains `x` and `y` values for the current pan position relative
	 * to the device or page.
	 *
	 * ```jsx
	 * function onPan(event, info) {
	 *   console.log(info.point.x, info.point.y)
	 * }
	 *
	 * <motion.div onPan={onPan} />
	 * ```
	 *
	 * @public
	 */
	point: Point;
	/**
	 * Contains `x` and `y` values for the distance moved since
	 * the last event.
	 *
	 * ```jsx
	 * function onPan(event, info) {
	 *   console.log(info.delta.x, info.delta.y)
	 * }
	 *
	 * <motion.div onPan={onPan} />
	 * ```
	 *
	 * @public
	 */
	delta: Point;
	/**
	 * Contains `x` and `y` values for the distance moved from
	 * the first pan event.
	 *
	 * ```jsx
	 * function onPan(event, info) {
	 *   console.log(info.offset.x, info.offset.y)
	 * }
	 *
	 * <motion.div onPan={onPan} />
	 * ```
	 *
	 * @public
	 */
	offset: Point;
	/**
	 * Contains `x` and `y` values for the current velocity of the pointer, in px/s.
	 *
	 * ```jsx
	 * function onPan(event, info) {
	 *   console.log(info.velocity.x, info.velocity.y)
	 * }
	 *
	 * <motion.div onPan={onPan} />
	 * ```
	 *
	 * @public
	 */
	velocity: Point;
}

export type PanHandler = (event: PointerEvent, info: PanInfo) => void;
export interface PanSessionHandlers {
	onSessionStart: PanHandler;
	onStart: PanHandler;
	onMove: PanHandler;
	onEnd: PanHandler;
	onSessionEnd: PanHandler;
	resumeAnimation: () => void;
}

interface PanSessionOptions {
	transformPagePoint?: TransformPoint;
	contextWindow?: (Window & typeof globalThis) | null;
	dragSnapToOrigin?: boolean;
	distanceThreshold?: number;
	/**
	 * Start panning from `event` straight away, as if the pointer had moved
	 * there, rather than waiting for it to move past `distanceThreshold`.
	 */
	immediate?: boolean;
}

interface TimestampedPoint extends Point {
	timestamp: number;
}

/**
 * @internal
 */
export class PanSession {
	/**
	 * @internal
	 */
	// @ts-expect-error
	private history: TimestampedPoint[];

	/**
	 * @internal
	 */
	private startEvent: PointerEvent | null = null;

	/**
	 * The latest pointermove, which may not have been processed yet.
	 */
	lastMoveEvent: PointerEvent | null = null;

	/**
	 * @internal
	 */
	private lastMoveEventInfo: EventInfo | null = null;

	/**
	 * @internal
	 */
	private transformPagePoint?: TransformPoint;

	/**
	 * @internal
	 */
	private handlers: Partial<PanSessionHandlers> = {};

	/**
	 * @internal
	 */
	// @ts-expect-error
	private removeListeners: Function;

	/**
	 * For determining if an animation should resume after it is interupted
	 *
	 * @internal
	 */
	// @ts-expect-error
	private dragSnapToOrigin: boolean;

	/**
	 * The distance after which panning should start.
	 *
	 * @internal
	 */
	private distanceThreshold = 3;

	/**
	 * @internal
	 */
	private contextWindow: PanSessionOptions['contextWindow'] = window;

	constructor(
		event: PointerEvent,
		handlers: Partial<PanSessionHandlers>,
		{
			transformPagePoint,
			contextWindow,
			dragSnapToOrigin = false,
			distanceThreshold = 3,
			immediate = false,
		}: PanSessionOptions = {}
	) {
		// If we have more than one touch, don't start detecting this gesture
		if (!isPrimaryPointer(event)) return;

		this.dragSnapToOrigin = dragSnapToOrigin;
		this.handlers = handlers;
		this.transformPagePoint = transformPagePoint;
		this.distanceThreshold = immediate ? 0 : distanceThreshold;
		this.contextWindow = contextWindow || window;

		const info = extractEventInfo(event);
		const initialInfo = transformPoint(info, this.transformPagePoint);
		const { point } = initialInfo;

		const { timestamp } = frameData;

		this.history = [{ ...point, timestamp }];

		const { onSessionStart } = handlers;
		onSessionStart && onSessionStart(event, getPanInfo(initialInfo, this.history));

		this.removeListeners = pipe(
			addPointerEvent(this.contextWindow, 'pointermove', this.handlePointerMove),
			addPointerEvent(this.contextWindow, 'pointerup', this.handlePointerUp),
			addPointerEvent(this.contextWindow, 'pointercancel', this.handlePointerUp)
		);

		if (immediate) {
			this.startImmediate(event, info);
		}
	}

	/**
	 * Immediately begin panning from `event`, without waiting for pointer
	 * movement past `distanceThreshold`. Callers that need to assign the
	 * session reference before `onStart`/`onMove` fire can construct with
	 * `distanceThreshold: 0` and invoke `startImmediate(event)` afterwards.
	 */
	startImmediate(event: PointerEvent, info: EventInfo = extractEventInfo(event)) {
		if (!this.history) return;
		this.distanceThreshold = 0;
		this.handlePointerMove(event, info);
		this.updatePoint();
	}

	private updatePoint = () => {
		if (!(this.lastMoveEvent && this.lastMoveEventInfo)) return;

		const info = getPanInfo(this.lastMoveEventInfo, this.history);
		const isPanStarted = this.startEvent !== null;

		// Only start panning if the offset is larger than distanceThreshold pixels.
		// If we make it any larger than this we'll want to reset the pointer history
		// on the first update to avoid visual snapping to the cursor.
		const isDistancePastThreshold = distance2D(info.offset, { x: 0, y: 0 }) >= this.distanceThreshold;

		if (!isPanStarted && !isDistancePastThreshold) return;

		const { point } = info;
		const { timestamp } = frameData;
		this.history.push({ ...point, timestamp });

		const { onStart, onMove } = this.handlers;

		if (!isPanStarted) {
			onStart && onStart(this.lastMoveEvent, info);
			this.startEvent = this.lastMoveEvent;
		}

		onMove && onMove(this.lastMoveEvent, info);
	};

	handlePointerMove = (event: PointerEvent, info: EventInfo) => {
		this.lastMoveEvent = event;
		this.lastMoveEventInfo = transformPoint(info, this.transformPagePoint);

		// Throttle mouse move event to once per frame
		frame.update(this.updatePoint, true);
	};

	private handlePointerUp = (event: PointerEvent, info: EventInfo) => {
		this.end();

		const { onEnd, onSessionEnd, resumeAnimation } = this.handlers;

		if (this.dragSnapToOrigin) resumeAnimation && resumeAnimation();
		if (!(this.lastMoveEvent && this.lastMoveEventInfo)) return;

		const panInfo = getPanInfo(
			event.type === 'pointercancel' ? this.lastMoveEventInfo : transformPoint(info, this.transformPagePoint),
			this.history
		);

		if (this.startEvent && onEnd) {
			onEnd(event, panInfo);
		}

		onSessionEnd && onSessionEnd(event, panInfo);
	};

	updateHandlers(handlers: Partial<PanSessionHandlers>) {
		this.handlers = handlers;
	}

	end() {
		this.removeListeners && this.removeListeners();
		cancelFrame(this.updatePoint);
	}
}

function transformPoint(info: EventInfo, transformPagePoint?: (point: Point) => Point) {
	return transformPagePoint ? { point: transformPagePoint(info.point) } : info;
}

function subtractPoint(a: Point, b: Point): Point {
	return { x: a.x - b.x, y: a.y - b.y };
}

function getPanInfo({ point }: EventInfo, history: TimestampedPoint[]) {
	return {
		point,
		delta: subtractPoint(point, lastDevicePoint(history)),
		offset: subtractPoint(point, startDevicePoint(history)),
		velocity: getVelocity(history, 0.1),
	};
}

function startDevicePoint(history: TimestampedPoint[]): TimestampedPoint {
	return history[0];
}

function lastDevicePoint(history: TimestampedPoint[]): TimestampedPoint {
	return history[history.length - 1];
}

function getVelocity(history: TimestampedPoint[], timeDelta: number): Point {
	if (history.length < 2) {
		return { x: 0, y: 0 };
	}

	let i = history.length - 1;
	let timestampedPoint: TimestampedPoint | null = null;
	const lastPoint = lastDevicePoint(history);
	while (i >= 0) {
		timestampedPoint = history[i];
		if (lastPoint.timestamp - timestampedPoint.timestamp > secondsToMilliseconds(timeDelta)) {
			break;
		}
		i--;
	}

	if (!timestampedPoint) {
		return { x: 0, y: 0 };
	}

	const time = millisecondsToSeconds(lastPoint.timestamp - timestampedPoint.timestamp);
	if (time === 0) {
		return { x: 0, y: 0 };
	}

	const currentVelocity = {
		x: (lastPoint.x - timestampedPoint.x) / time,
		y: (lastPoint.y - timestampedPoint.y) / time,
	};

	if (currentVelocity.x === Number.POSITIVE_INFINITY) {
		currentVelocity.x = 0;
	}
	if (currentVelocity.y === Number.POSITIVE_INFINITY) {
		currentVelocity.y = 0;
	}

	return currentVelocity;
}
