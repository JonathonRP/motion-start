<svelte:options runes />

<script lang="ts" module>
import type { Snippet } from 'svelte';

export interface Props<V = any> {
	/**
	 * Whether `value` can move between two groups, from the group whose
	 * values are `from` to the group whose values are `to`. Return `false`
	 * to refuse the move.
	 *
	 * @public
	 */
	canMove?: (value: V, from: V[], to: V[]) => boolean;
	children?: Snippet;
}
</script>

<script lang="ts" generics="V = any">
	import { flushSync, tick } from "svelte";
	import { setReorderBoardContext } from "../../context/ReorderBoardContext.js";
	import { extractEventInfo } from "../../events/event-info.js";
	import { microtask } from "../../frameloop/microtask.js";
	import {
		elementDragControls,
		type VisualElementDragControls,
	} from "../../gestures/drag/VisualElementDragControls.js";
	import type { PanSession } from "../../gestures/pan/PanSession.js";
	import type { Point } from "../../projection/geometry/types.js";
	import { visualElementStore } from "../../render/store.js";
	import { isMotionValue } from "../../value/utils/is-motion-value.js";
	import type {
		ReorderBoardContext,
		ReorderBoardGroup,
		ReorderContext,
	} from "./types.js";

	let { canMove: canMoveProp, children }: Props<V> = $props();

	type DragEvent = MouseEvent | TouchEvent | PointerEvent;

	interface Handoff {
		value: unknown;
		to: ReorderBoardGroup<any>;
		element: HTMLElement;
		centre: Point;
		controls?: VisualElementDragControls;
		session?: PanSession;
		event?: DragEvent;
		values: Map<string, string | number>;
		released: boolean;
		cleanup: () => void;
	}

	const groups = new Set<ReorderBoardGroup<any>>();
	const groupsByContext = new Map<ReorderContext<any>, ReorderBoardGroup<any>>();
	let handoff: Handoff | undefined;

	function clearHandoff(target?: Handoff) {
		const current = target ?? handoff;
		if (!current) return;
		current.cleanup();
		if (handoff === current) {
			handoff = undefined;
		}
	}

	$effect(() => () => clearHandoff());

	function centre(element: Element): Point {
		const { left, top, width, height } = element.getBoundingClientRect();
		return { x: left + width / 2, y: top + height / 2 };
	}

	function pageCentre(element: Element): Point {
		const { x, y } = centre(element);
		const view = element.ownerDocument.defaultView;
		return { x: x + (view?.scrollX ?? 0), y: y + (view?.scrollY ?? 0) };
	}

	function snapshotValues(element: Element): Map<string, string | number> {
		const snapshot = new Map<string, string | number>();
		visualElementStore.get(element)?.values.forEach((motionValue, key) => {
			if (key === "x" || key === "y" || key === "zIndex") return;
			const current = motionValue.get();
			if (typeof current === "string" || typeof current === "number") {
				snapshot.set(key, current);
			}
		});
		return snapshot;
	}

	function isBefore(
		point: Point,
		element: Element,
		axis: "x" | "y",
		isRTL: boolean,
	) {
		const { left, right, top, bottom } = element.getBoundingClientRect();
		const x = isRTL
			? point.x > (left + right) / 2
			: point.x <= (left + right) / 2;
		const y = point.y <= (top + bottom) / 2;
		return axis === "x" ? x : y;
	}

	function isNested(a: ReorderBoardGroup<any>, b: ReorderBoardGroup<any>) {
		const x = a.getElement();
		const y = b.getElement();
		if (!x || !y) return true;
		return x.contains(y) || y.contains(x);
	}

	function canMove(
		from: ReorderBoardGroup<any>,
		to: ReorderBoardGroup<any>,
		value: unknown,
	) {
		return (
			!isNested(from, to) &&
			canMoveProp?.(value as V, from.getValues(), to.getValues()) !== false
		);
	}

	const board: ReorderBoardContext = {
		add: (group) => {
			groups.add(group);
			groupsByContext.set(group.context, group);
			return () => {
				groups.delete(group);
				if (groupsByContext.get(group.context) === group) {
					groupsByContext.delete(group.context);
				}
			};
		},

		drag: (fromContext, value, element, event) => {
			if (!element?.isConnected) return false;

			/**
			 * Wait for the item to arrive in its new group before moving it
			 * again, keeping up with where it's dragged meanwhile so the
			 * handoff continues from there. If the groups decline to take it,
			 * it stays here until this gesture ends.
			 */
			if (handoff?.controls?.isDragging) {
				if (handoff.value === value) {
					handoff.centre = pageCentre(element);
					if (event) handoff.event = event;
					handoff.values = snapshotValues(element);
				}
				return true;
			}

			const from = groupsByContext.get(fromContext);
			if (!from) return false;

			const doc = element.ownerDocument;
			const point = centre(element);
			const hits =
				typeof doc.elementsFromPoint === "function"
					? doc.elementsFromPoint(point.x, point.y)
					: [];
			let to: ReorderBoardGroup<any> | undefined;

			for (const hit of hits) {
				if (element.contains(hit)) continue;

				for (const group of groups) {
					if (group.getElement() === hit) {
						to = group;
						break;
					}
				}

				if (to) break;
			}

			// Document.elementsFromPoint() returns [] for points outside the
			// viewport; fall back to group bounds when hit-testing offscreen.
			if (!to && hits.length === 0) {
				for (const group of groups) {
					if (group === from || isNested(from, group)) continue;
					const groupElement = group.getElement();
					if (!groupElement?.isConnected) continue;
					const rect = groupElement.getBoundingClientRect();
					if (
						point.x >= rect.left &&
						point.x <= rect.right &&
						point.y >= rect.top &&
						point.y <= rect.bottom
					) {
						to = group;
						break;
					}
				}
			}

			if (!to || !canMove(from, to, value)) return false;

			const toElement = to.getElement();
			const toValues = to.getValues();
			const fromValues = from.getValues();

			// Reject transfer if destination already contains this item key.
			if (toValues.includes(value)) return false;

			let index = toValues.length;
			if (toElement) {
				const connected = toValues
					.map((item, idx) => ({
						item,
						idx,
						element: to!.getItemElement(item),
					}))
					.filter(
						(
							entry,
						): entry is { item: any; idx: number; element: HTMLElement } =>
							entry.item !== value && Boolean(entry.element?.isConnected),
					);
				const isRTL = getComputedStyle(toElement).direction === "rtl";
				const next = connected.find((entry) =>
					isBefore(point, entry.element, to!.getAxis(), isRTL),
				);
				const last = connected[connected.length - 1];
				index = next ? next.idx : last ? last.idx + 1 : toValues.length;
			}

			const visualElement = visualElementStore.get(element);
			const controls = visualElement
				? elementDragControls.get(visualElement)
				: undefined;

			clearHandoff();
			const win = element.ownerDocument.defaultView;
			const nextHandoff: Handoff = {
				value,
				to,
				element,
				centre: pageCentre(element),
				controls,
				session: controls?.panSession,
				event,
				values: snapshotValues(element),
				released: false,
				cleanup: () => {},
			};
			if (win) {
				const onPointerRelease = () => {
					nextHandoff.released = true;
					clearHandoff(nextHandoff);
				};
				win.addEventListener("pointerup", onPointerRelease, true);
				win.addEventListener("pointercancel", onPointerRelease, true);
				nextHandoff.cleanup = () => {
					win.removeEventListener("pointerup", onPointerRelease, true);
					win.removeEventListener("pointercancel", onPointerRelease, true);
				};
			}
			handoff = nextHandoff;

			flushSync(() => {
				from.invalidateLayout();
				to!.invalidateLayout();
			});

			from.onReorder(
				fromValues.filter((item) => item !== value),
				value,
			);
			const clampedIndex = Math.min(Math.max(index, 0), toValues.length);
			to.onReorder(
				[
					...toValues.slice(0, clampedIndex),
					value,
					...toValues.slice(clampedIndex),
				],
				value,
			);

			return true;
		},

		receive: (toContext, value, element) => {
			const latest = handoff;
			if (!latest || latest.value !== value || latest.to.context !== toContext) {
				return false;
			}

			const { controls, session, event } = latest;
			// If the pointer was released or the source item is still mounted and
			// no longer dragging, the gesture ended before the target item arrived.
			if (
				latest.released ||
				!event ||
				(!controls?.isDragging && latest.element.isConnected)
			) {
				clearHandoff(latest);
				return false;
			}

			handoff = undefined;

			/**
			 * End the item's drag session in its previous group now so it
			 * cannot process another frame before the new item's features mount.
			 */
			session?.end();

			/**
			 * Wait for `useVisualElement`'s `tick().then(updateFeatures)` to
			 * mount `DragGesture` on the new element, then continue the drag
			 * from the old element's visual centre and motion values before
			 * the browser paints.
			 */
			tick().then(() => {
				microtask.read(() => {
					const wasReleased = latest.released;
					latest.cleanup();
					if (wasReleased || !element.isConnected) return;

					const visualElement = visualElementStore.get(element);
					const nextControls = visualElement
						? elementDragControls.get(visualElement)
						: undefined;
					const isMoved = !latest.element.isConnected;

					if (!visualElement || !nextControls) {
						if (!isMoved && controls?.isDragging) controls.stop();
						return;
					}

					const targetCentre = pageCentre(element);
					const prevX = Number(visualElement.getValue("x")?.get() ?? 0) || 0;
					const prevY = Number(visualElement.getValue("y")?.get() ?? 0) || 0;

					/**
					 * Restore active motion values (e.g. mid-way through
					 * whileDrag) after reading base values from the new element
					 * so release animates back cleanly, without overwriting
					 * external MotionValues explicitly bound on the destination.
					 */
					const destProps = visualElement.getProps?.();
					const destStyle = destProps?.style as
						| Record<string, unknown>
						| undefined;
					for (const [key, current] of latest.values) {
						if (
							destProps?.values?.[key] ||
							isMotionValue(destStyle?.[key])
						) {
							continue;
						}
						visualElement
							.getValue(key, visualElement.readValue(key, current) ?? current)
							?.set(current);
					}

					const transform =
						visualElement.getTransformPagePoint() || ((p: Point) => p);
					const a = transform(latest.centre);
					const b = transform(targetCentre);
					visualElement.getValue("x", 0).set(prevX + (a.x - b.x));
					visualElement.getValue("y", 0).set(prevY + (a.y - b.y));
					visualElement.render();

					if (controls?.isDragging) {
						isMoved ? controls.cancel() : controls.stop();
					}

					nextControls.start(event as PointerEvent, { immediate: true });

					const move = session?.lastMoveEvent;
					if (move && move !== event) {
						nextControls.panSession?.handlePointerMove(
							move,
							extractEventInfo(move),
						);
					}
				});
			});

			return true;
		},

		end: (value) => {
			if (handoff?.value === value) {
				clearHandoff();
			}
		},
	};

	setReorderBoardContext(board);
</script>

{@render children?.()}
