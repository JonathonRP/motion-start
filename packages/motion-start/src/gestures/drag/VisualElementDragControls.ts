/** 
based on framer-motion@11.11.11,
Copyright (c) 2018 Framer B.V.
*/

import { animateMotionValue } from '../../animation/interfaces/motion-value.js';
import { addDomEvent } from '../../events/add-dom-event.js';
import { extractEventInfo } from '../../events/event-info.js';
import { frame } from '../../frameloop/index.js';
import type { MotionProps } from '../../motion/types.js';
import { convertBoundingBoxToBox, convertBoxToBoundingBox } from '../../projection/geometry/conversion.js';
import { calcLength } from '../../projection/geometry/delta-calc.js';
import { createBox } from '../../projection/geometry/models.js';
import type { Axis, Box, Point } from '../../projection/geometry/types.js';
import type { LayoutUpdateData } from '../../projection/node/types.js';
import { eachAxis } from '../../projection/utils/each-axis.js';
import { measurePageBox } from '../../projection/utils/measure.js';
import type { VisualElement } from '../../render/VisualElement.svelte.js';
import type { Transition } from '../../types.js';
import { invariant } from '../../utils/errors.js';
import { getContextWindow } from '../../utils/get-context-window.js';
import { isRefObject } from '../../utils/is-ref-object.js';
import { mixNumber } from '../../utils/mix/number.js';
import type { RefObject } from '../../utils/safe-react-types.js';
import { percent } from '../../value/types/numbers/units.js';
import { addValueToWillChange } from '../../value/use-will-change/add-will-change.js';
import { type PanInfo, PanSession } from '../pan/PanSession.js';
import type { DragConstraintsValue, ResolvedConstraints } from './types.js';
import {
	applyConstraints,
	calcOrigin,
	calcRelativeConstraints,
	calcViewportConstraints,
	defaultElastic,
	rebaseAxisConstraints,
	resolveDragElastic,
} from './utils/constraints.js';
import { getGlobalLock, type Lock } from './utils/lock.js';

export const elementDragControls = new WeakMap<VisualElement<unknown>, VisualElementDragControls>();

export interface DragControlOptions {
	snapToCursor?: boolean;
	cursorProgress?: Point;
	immediate?: boolean;
}

type DragDirection = 'x' | 'y';

/**
 *
 */
// let latestPointerEvent: PointerEvent

export class VisualElementDragControls {
	private visualElement: VisualElement<HTMLElement>;

	panSession?: PanSession;

	// This is a reference to the global drag gesture lock, ensuring only one component
	// can "capture" the drag of one or both axes.
	// TODO: Look into moving this into pansession?
	private openGlobalLock: Lock | null = null;

	isDragging = false;
	private currentDirection: DragDirection | null = null;

	private originPoint: Point = { x: 0, y: 0 };
	private renderedCenterBeforeOnDrag?: Point;

	/**
	 * The permitted boundaries of travel, in pixels.
	 */
	private constraints: ResolvedConstraints | false = false;

	private hasMutatedConstraints = false;

	private hasResolvedConstraintsInSession = false;

	private resolvedRefConstraints = new WeakMap<RefObject<Element>, ResolvedConstraints | false>();

	/**
	 * The per-axis resolved elastic values.
	 */
	private elastic = createBox();

	constructor(visualElement: VisualElement<HTMLElement>) {
		this.visualElement = visualElement;
	}

	start(originEvent: PointerEvent, { snapToCursor = false, immediate = false }: DragControlOptions = {}) {
		/**
		 * Don't start dragging if this component is exiting
		 */
		const { presenceContext } = this.visualElement;
		if (presenceContext && presenceContext.isPresent === false) return;

		const onSessionStart = (event: PointerEvent) => {
			const { dragSnapToOrigin } = this.getProps();

			// Stop or pause any animations on both axis values immediately. This allows the user to throw and catch
			// the component.
			dragSnapToOrigin ? this.pauseAnimation() : this.stopAnimation();

			if (snapToCursor) {
				this.snapToCursor(extractEventInfo(event, 'page').point);
			}
		};

		const onStart = (event: PointerEvent, info: PanInfo) => {
			// Attempt to grab the global drag gesture lock - maybe make this part of PanSession
			const { drag, dragPropagation, onDragStart } = this.getProps();

			if (drag && !dragPropagation) {
				if (this.openGlobalLock) this.openGlobalLock();
				this.openGlobalLock = getGlobalLock(drag);

				// If we don 't have the lock, don't start dragging
				if (!this.openGlobalLock) return;
			}

			this.isDragging = true;

			this.currentDirection = null;

			this.hasResolvedConstraintsInSession = false;
			this.resolvedRefConstraints = new WeakMap();

			this.resolveConstraints();

			/**
			 * Record gesture origin
			 */
			eachAxis((axis) => {
				let current = this.getAxisMotionValue(axis).get() || 0;

				/**
				 * If the MotionValue is a percentage value convert to px
				 */
				if (percent.test(current)) {
					const { projection } = this.visualElement;

					if (projection && projection.layout) {
						const measuredAxis = projection.layout.layoutBox[axis];

						if (measuredAxis) {
							const length = calcLength(measuredAxis);
							current = length * (Number.parseFloat(current) / 100);
						}
					}
				}

				this.originPoint[axis] = current;
			});

			if (this.visualElement.projection) {
				this.visualElement.projection.isAnimationBlocked = true;
				this.visualElement.projection.target = undefined;
			}

			// Fire onDragStart event
			if (onDragStart) {
				frame.postRender(() => onDragStart(event, info));
			}

			addValueToWillChange(this.visualElement, 'transform');

			const { animationState } = this.visualElement;
			animationState && animationState.setActive('whileDrag', true);
		};

		const onMove = (event: PointerEvent, info: PanInfo) => {
			// latestPointerEvent = event

			const { dragPropagation, dragDirectionLock, onDirectionLock, onDrag } = this.getProps();

			// If we didn't successfully receive the gesture lock, early return.
			if (!dragPropagation && !this.openGlobalLock) return;

			const { offset } = info;
			// Attempt to detect drag direction if directionLock is true
			if (dragDirectionLock && this.currentDirection === null) {
				this.currentDirection = getCurrentDirection(offset);

				// If we've successfully set a direction, notify listener
				if (this.currentDirection !== null) {
					onDirectionLock && onDirectionLock(this.currentDirection);
				}

				return;
			}

			// Resolve functional dragConstraints once per move before applying axis bounds
			this.resolveDynamicConstraints(info);

			// Update each point with the latest position
			this.updateAxis('x', info.point, offset);
			this.updateAxis('y', info.point, offset);

			/**
			 * Ideally we would leave the renderer to fire naturally at the end of
			 * this frame but if the element is about to change layout as the result
			 * of a re-render we want to ensure the browser can read the latest
			 * bounding box to ensure the pointer and element don't fall out of sync.
			 */
			this.visualElement.render();

			/**
			 * This must fire after the render call as it might trigger a state
			 * change which itself might trigger a layout update.
			 */
			if (onDrag) {
				this.renderedCenterBeforeOnDrag = this.measureRenderedCenter();
				onDrag(event, info);
				frame.read(this.compensateForOnDragLayoutShift);
			}
		};

		const onSessionEnd = (event: PointerEvent, info: PanInfo) => this.stop(event, info);

		const resumeAnimation = () =>
			eachAxis((axis) => this.getAnimationState(axis) === 'paused' && this.getAxisMotionValue(axis).animation?.play());

		const { dragSnapToOrigin } = this.getProps();
		const panSession = new PanSession(
			originEvent,
			{
				onSessionStart,
				onStart,
				onMove,
				onSessionEnd,
				resumeAnimation,
			},
			{
				transformPagePoint: this.visualElement.getTransformPagePoint(),
				dragSnapToOrigin,
				contextWindow: getContextWindow(this.visualElement),
				distanceThreshold: immediate ? 0 : undefined,
			}
		);
		this.panSession = panSession;
		if (immediate) {
			panSession.startImmediate(originEvent);
		}
	}

	stop(event?: PointerEvent, info?: PanInfo) {
		const isDragging = this.isDragging;
		if (isDragging && !this.hasResolvedConstraintsInSession && info) {
			this.resolveDynamicConstraints(info);
		}
		this.cancel();
		if (!isDragging) return;

		const velocity = info?.velocity ?? { x: 0, y: 0 };
		this.startAnimation(velocity);

		const { onDragEnd } = this.getProps();
		if (onDragEnd && event && info) {
			frame.postRender(() => onDragEnd(event, info));
		}
	}

	cancel() {
		this.isDragging = false;
		this.hasResolvedConstraintsInSession = false;
		this.resolvedRefConstraints = new WeakMap();
		const { projection, animationState } = this.visualElement;
		if (projection) {
			projection.isAnimationBlocked = false;
		}
		this.panSession && this.panSession.end();
		this.panSession = undefined;

		if (this.openGlobalLock) {
			this.openGlobalLock();
			this.openGlobalLock = null;
		}

		animationState && animationState.setActive('whileDrag', false);
	}

	private compensateForOnDragLayoutShift = () => {
		const centerBefore = this.renderedCenterBeforeOnDrag;
		this.renderedCenterBeforeOnDrag = undefined;
		if (!this.isDragging || !centerBefore) return;

		const centerAfter = this.measureRenderedCenter();
		if (!centerAfter) return;

		// Compensate only for the rendered shift caused after `onDrag`.
		// Pointer-driven movement stays in updateAxis, where constraints apply.
		let hasRebased = false;
		eachAxis((axis) => {
			const delta = centerBefore[axis] - centerAfter[axis];
			if (Math.abs(delta) < 0.5) return;

			const motionValue = this.getAxisMotionValue(axis);
			const current = motionValue.get();
			if (typeof current !== 'number') return;

			this.originPoint[axis] += delta;
			motionValue.set(current + delta);
			hasRebased = true;
		});
		if (hasRebased) this.visualElement.render();
	};

	private measureRenderedCenter(): Point | undefined {
		if (!this.visualElement.current) return undefined;

		const box = this.visualElement.measureViewportBox();
		return {
			x: (box.x.min + box.x.max) / 2,
			y: (box.y.min + box.y.max) / 2,
		};
	}

	private updateAxis(axis: DragDirection, _point: Point, offset?: Point) {
		const { drag, dragConstraints } = this.getProps();

		// If we're not dragging this axis, do an early return.
		if (!offset || !shouldDrag(axis, drag, this.currentDirection)) return;

		if (dragConstraints === false && this.constraints !== false) {
			this.constraints = false;
		}

		const axisValue = this.getAxisMotionValue(axis);
		let next = this.originPoint[axis] + offset[axis];

		// Apply constraints
		if (this.constraints && this.constraints[axis]) {
			next = applyConstraints(next, this.constraints[axis], this.elastic[axis]);
		}

		axisValue.set(next);
	}

	private getLayout() {
		return this.visualElement.projection && !this.visualElement.projection.layout
			? this.visualElement.projection.measure(false)
			: this.visualElement.projection?.layout;
	}

	private resolveDynamicConstraints(info: PanInfo) {
		const { dragConstraints, dragElastic } = this.getProps();
		if (typeof dragConstraints !== 'function') return;

		const layout = this.getLayout();
		this.elastic = resolveDragElastic(dragElastic);

		const resolved = dragConstraints({
			...info,
			target: {
				x: this.originPoint.x + info.offset.x,
				y: this.originPoint.y + info.offset.y,
			},
			constraints: this.hasResolvedConstraintsInSession ? this.constraints : undefined,
		});

		this.hasResolvedConstraintsInSession = true;
		this.constraints = this.resolveConstraintsValue(resolved, layout);
	}

	private resolveConstraintsValue(
		constraintsValue: DragConstraintsValue | undefined,
		layout: { layoutBox: Box } | undefined
	): ResolvedConstraints | false {
		if (!constraintsValue) {
			return false;
		}

		if (isRefObject(constraintsValue)) {
			if (this.resolvedRefConstraints.has(constraintsValue)) {
				return this.resolvedRefConstraints.get(constraintsValue) ?? false;
			}
			const measured = this.resolveRefConstraints(constraintsValue);
			this.resolvedRefConstraints.set(constraintsValue, measured);
			return measured;
		}

		if (!layout) {
			return false;
		}

		const relative = calcRelativeConstraints(layout.layoutBox, constraintsValue);
		eachAxis((axis) => {
			if (this.getAxisMotionValue(axis)) {
				relative[axis] = rebaseAxisConstraints(layout.layoutBox[axis], relative[axis]);
			}
		});
		return relative;
	}

	private resolveConstraints() {
		const { dragConstraints, dragElastic } = this.getProps();

		const layout = this.getLayout();

		this.elastic = resolveDragElastic(dragElastic);

		if (typeof dragConstraints === 'function') {
			this.constraints = false;
			return;
		}

		const prevConstraints = this.constraints;

		if (dragConstraints && isRefObject(dragConstraints)) {
			if (!this.constraints) {
				this.constraints = this.resolveRefConstraints(dragConstraints);
			}
		} else {
			if (dragConstraints && layout) {
				this.constraints = calcRelativeConstraints(layout.layoutBox, dragConstraints);
			} else {
				this.constraints = false;
			}
		}

		/**
		 * If we're outputting to external MotionValues, we want to rebase the measured constraints
		 * from viewport-relative to component-relative.
		 */
		if (prevConstraints !== this.constraints && layout && this.constraints && !this.hasMutatedConstraints) {
			eachAxis((axis) => {
				if (this.constraints !== false && this.getAxisMotionValue(axis)) {
					this.constraints[axis] = rebaseAxisConstraints(layout.layoutBox[axis], this.constraints[axis]);
				}
			});
		}
	}

	private resolveRefConstraints(constraintsRef?: RefObject<Element>) {
		const { dragConstraints, onMeasureDragConstraints } = this.getProps();
		const constraints = constraintsRef ?? (isRefObject(dragConstraints) ? dragConstraints : undefined);
		if (!constraints || !isRefObject(constraints)) return false;

		const constraintsElement = constraints.current as HTMLElement;

		invariant(
			constraintsElement !== null,
			"If `dragConstraints` is set as a React ref, that ref must be passed to another component's `ref` prop."
		);

		const { projection } = this.visualElement;

		// TODO
		if (!projection || !projection.layout) return false;

		const constraintsBox = measurePageBox(
			constraintsElement,
			projection.root!,
			this.visualElement.getTransformPagePoint()
		);

		let measuredConstraints = calcViewportConstraints(projection.layout.layoutBox, constraintsBox);

		/**
		 * If there's an onMeasureDragConstraints listener we call it and
		 * if different constraints are returned, set constraints to that
		 */
		if (onMeasureDragConstraints) {
			const userConstraints = onMeasureDragConstraints(convertBoxToBoundingBox(measuredConstraints));

			this.hasMutatedConstraints = !!userConstraints;

			if (userConstraints) {
				measuredConstraints = convertBoundingBoxToBox(userConstraints);
			}
		}

		return measuredConstraints;
	}

	private startAnimation(velocity: Point) {
		const { drag, dragConstraints, dragMomentum, dragElastic, dragTransition, dragSnapToOrigin, onDragTransitionEnd } =
			this.getProps();

		const constraints: Partial<ResolvedConstraints> = (dragConstraints !== false && this.constraints) || {};

		const momentumAnimations = eachAxis((axis) => {
			if (!shouldDrag(axis, drag, this.currentDirection)) {
				return;
			}

			let transition = (constraints && constraints[axis]) || {};

			if (dragSnapToOrigin) transition = { min: 0, max: 0 };

			/**
			 * Overdamp the boundary spring if `dragElastic` is disabled. There's still a frame
			 * of spring animations so we should look into adding a disable spring option to `inertia`.
			 * We could do something here where we affect the `bounceStiffness` and `bounceDamping`
			 * using the value of `dragElastic`.
			 */
			const bounceStiffness = dragElastic ? 200 : 1000000;
			const bounceDamping = dragElastic ? 40 : 10000000;

			const inertia = {
				type: 'inertia',
				velocity: dragMomentum ? velocity[axis] : 0,
				bounceStiffness,
				bounceDamping,
				timeConstant: 750,
				restDelta: 1,
				restSpeed: 10,
				...dragTransition,
				...transition,
			};

			// If we're not animating on an externally-provided `MotionValue` we can use the
			// component's animation controls which will handle interactions with whileHover (etc),
			// otherwise we just have to animate the `MotionValue` itself.
			return this.startAxisValueAnimation(axis, inertia);
		});

		// Run all animations and then resolve the new drag constraints.
		return Promise.all(momentumAnimations).then(onDragTransitionEnd);
	}

	private startAxisValueAnimation(axis: DragDirection, transition: Transition) {
		const axisValue = this.getAxisMotionValue(axis);

		addValueToWillChange(this.visualElement, axis);

		return axisValue.start(animateMotionValue(axis, axisValue, 0, transition, this.visualElement, false));
	}

	private stopAnimation() {
		eachAxis((axis) => this.getAxisMotionValue(axis).stop());
	}

	private pauseAnimation() {
		eachAxis((axis) => this.getAxisMotionValue(axis).animation?.pause());
	}

	private getAnimationState(axis: DragDirection) {
		return this.getAxisMotionValue(axis).animation?.state;
	}

	/**
	 * Drag works differently depending on which props are provided.
	 *
	 * - If _dragX and _dragY are provided, we output the gesture delta directly to those motion values.
	 * - Otherwise, we apply the delta to the x/y motion values.
	 */
	private getAxisMotionValue(axis: DragDirection) {
		const dragKey = `_drag${axis.toUpperCase()}` as `_drag${Uppercase<DragDirection>}`;
		const props = this.visualElement.getProps();
		const externalMotionValue = props[dragKey];

		return externalMotionValue
			? externalMotionValue
			: this.visualElement.getValue(
					axis,
					(props.initial ? props.initial[axis as keyof typeof props.initial] : undefined) || 0
				);
	}

	private snapToCursor(point: Point) {
		eachAxis((axis) => {
			const { drag } = this.getProps();

			// If we're not dragging this axis, do an early return.
			if (!shouldDrag(axis, drag, this.currentDirection)) return;

			const { projection } = this.visualElement;
			const axisValue = this.getAxisMotionValue(axis);

			if (projection && projection.layout) {
				const { min, max } = projection.layout.layoutBox[axis];

				axisValue.set(point[axis] - mixNumber(min, max, 0.5));
			}
		});
	}

	/**
	 * When the viewport resizes we want to check if the measured constraints
	 * have changed and, if so, reposition the element within those new constraints
	 * relative to where it was before the resize.
	 */
	scalePositionWithinConstraints() {
		this.resolvedRefConstraints = new WeakMap();
		if (!this.visualElement.current) return;

		const { drag, dragConstraints } = this.getProps();
		const { projection } = this.visualElement;
		if (!isRefObject(dragConstraints) || !projection || !this.constraints) return;

		/**
		 * Stop current animations as there can be visual glitching if we try to do
		 * this mid-animation
		 */
		this.stopAnimation();

		/**
		 * Record the relative position of the dragged element relative to the
		 * constraints box and save as a progress value.
		 */
		const boxProgress = { x: 0, y: 0 };
		eachAxis((axis) => {
			const axisValue = this.getAxisMotionValue(axis);
			if (axisValue && this.constraints !== false) {
				const latest = axisValue.get();
				boxProgress[axis] = calcOrigin({ min: latest, max: latest }, this.constraints[axis] as Axis);
			}
		});

		/**
		 * Update the layout of this element and resolve the latest drag constraints
		 */
		const { transformTemplate } = this.visualElement.getProps();
		this.visualElement.current.style.transform = transformTemplate ? transformTemplate({}, '') : 'none';
		projection.root && projection.root.updateScroll();
		projection.updateLayout();
		this.resolveConstraints();

		/**
		 * For each axis, calculate the current progress of the layout axis
		 * within the new constraints.
		 */
		eachAxis((axis) => {
			if (!shouldDrag(axis, drag, null)) return;

			/**
			 * Calculate a new transform based on the previous box progress
			 */
			const axisValue = this.getAxisMotionValue(axis);
			const { min, max } = (this.constraints as ResolvedConstraints)[axis] as Axis;
			axisValue.set(mixNumber(min, max, boxProgress[axis]));
		});
	}

	addListeners() {
		if (!this.visualElement.current) return;
		elementDragControls.set(this.visualElement, this);

		const measureDragConstraints = () => {
			const { dragConstraints } = this.getProps();
			if (isRefObject(dragConstraints) && dragConstraints.current) {
				this.constraints = this.resolveRefConstraints();
			}
		};

		const { projection } = this.visualElement;

		const stopMeasureLayoutListener = projection!.addEventListener('measure', measureDragConstraints);

		if (projection && !projection!.layout) {
			projection.root && projection.root.updateScroll();
			projection.updateLayout();
		}

		frame.read(measureDragConstraints);

		/**
		 * Attach a window resize listener to scale the draggable target within its defined
		 * constraints as the window resizes.
		 */
		const stopResizeListener = addDomEvent(window, 'resize', () => this.scalePositionWithinConstraints());

		/**
		 * If the element's layout changes, calculate the delta and apply that to
		 * the drag gesture's origin point.
		 */
		const stopLayoutUpdateListener = projection!.addEventListener('didUpdate', (({
			delta,
			hasLayoutChanged,
		}: LayoutUpdateData) => {
			if (this.isDragging && hasLayoutChanged) {
				this.resolvedRefConstraints = new WeakMap();
				eachAxis((axis) => {
					const motionValue = this.getAxisMotionValue(axis);
					if (!motionValue) return;

					this.originPoint[axis] += delta[axis].translate;
					motionValue.set(motionValue.get() + delta[axis].translate);
				});
				this.visualElement.render();
			}
		}) as any);

		return () => {
			stopResizeListener();
			stopMeasureLayoutListener();
			stopLayoutUpdateListener && stopLayoutUpdateListener();
		};
	}

	getProps(): MotionProps {
		const props = this.visualElement.getProps();
		const {
			drag = false,
			dragDirectionLock = false,
			dragPropagation = false,
			dragConstraints = false,
			dragElastic = defaultElastic,
			dragMomentum = true,
		} = props;
		return {
			...props,
			drag,
			dragDirectionLock,
			dragPropagation,
			dragConstraints,
			dragElastic,
			dragMomentum,
		};
	}
}

function shouldDrag(
	direction: DragDirection,
	drag: boolean | DragDirection | undefined,
	currentDirection: null | DragDirection
) {
	return (drag === true || drag === direction) && (currentDirection === null || currentDirection === direction);
}

/**
 * Based on an x/y offset determine the current drag direction. If both axis' offsets are lower
 * than the provided threshold, return `null`.
 *
 * @param offset - The x/y offset from origin.
 * @param lockThreshold - (Optional) - the minimum absolute offset before we can determine a drag direction.
 */
function getCurrentDirection(offset: Point, lockThreshold = 10): DragDirection | null {
	let direction: DragDirection | null = null;

	if (Math.abs(offset.y) > lockThreshold) {
		direction = 'y';
	} else if (Math.abs(offset.x) > lockThreshold) {
		direction = 'x';
	}

	return direction;
}

export function expectsResolvedDragConstraints({ dragConstraints, onMeasureDragConstraints }: MotionProps) {
	return isRefObject(dragConstraints) && !!onMeasureDragConstraints;
}
