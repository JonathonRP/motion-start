<!-- based on framer-motion@11.11.11,
Copyright (c) 2018 Framer B.V. -->

<script lang="ts" module>
export interface Props<V> {
	/**
	 * A HTML element to render this component as. Defaults to `"ul"`.
	 *
	 * @public
	 */
	as?: keyof SvelteHTMLElements;

	/**
	 * The axis to reorder along. By default, items will be draggable on this axis.
	 * To make draggable on both axes, set `<Reorder.Item drag />`
	 *
	 * @public
	 */
	axis?: 'x' | 'y';

	/**
	 * A callback to fire with the new value order. For instance, if the values
	 * are provided as a state from `useState`, this could be the set state function.
	 *
	 * @public
	 */
	onReorder?: (newOrder: V[], moved?: V) => void;

	/**
	 * The latest values state.
	 *
	 * ```jsx
	 * function Component() {
	 *   const [items, setItems] = useState([0, 1, 2])
	 *
	 *   return (
	 *     <Reorder.Group values={items} onReorder={setItems}>
	 *         {items.map((item) => <Reorder.Item key={item} value={item} />)}
	 *     </Reorder.Group>
	 *   )
	 * }
	 * ```
	 *
	 * @public
	 */
	values: V[];
}

type ReorderGroupProps<V> = Props<V> & Omit<HTMLMotionProps<any>, 'values' | 'children'>;

function getValue<V>(item: ItemData<V>) {
	return item.value;
}

function compareMin<V>(a: ItemData<V>, b: ItemData<V>) {
	return a.layout.min - b.layout.min;
}
</script>

<script lang="ts" generics="V">
	import { flushSync, onDestroy, tick, type Component, type Snippet } from "svelte";
	import type { SvelteHTMLElements } from "svelte/elements";
	import { useReorderBoardContext } from "../../context/ReorderBoardContext.js";
	import { setReorderContext } from "../../context/ReorderContext.js";
	import { motion } from "../../render/components/motion/proxy.js";
	import type { HTMLMotionProps } from "../../render/html/types.js";
	import { invariant } from "../../utils/errors.js";
	import { isRefObject } from "../../utils/is-ref-object.js";
	import { createReactiveInvalidation } from "../../utils/reactive-invalidation.js";
	import type { Ref } from "../../utils/safe-react-types.js";

	import type { PropsWithChildren } from "../../utils/types.js";
	import {
		type ReorderBoardGroup,
		type ReorderContext,
		type ItemData,
	} from "./types.js";
	import { checkReorder } from "./utils/check-reorder.svelte.js";

	let {
		as = "ul",
		axis: axisProp = $bindable("y"),
		values,
		onReorder,
		ref: externalRef = $bindable(),
		children,
		...props
	}: ReorderGroupProps<V> & {
		ref?: Ref<SvelteHTMLElements[typeof as]>;
		children: Snippet<[{ item: V; id: number }]>;
	} = $props();

	const validatedValues = $derived.by(() => {
		invariant(Boolean(values), "Reorder.Group must be provided a values prop");
		return values;
	});

	const axis = $derived(axisProp);

	const component = $derived(as as keyof typeof motion);
	const ReorderGroup = $derived(
		motion[component] as Component<
			PropsWithChildren<
				HTMLMotionProps<any> & {
					ref?: Ref<SvelteHTMLElements[typeof as]>;
				},
				[(typeof values)[number]]
			>
		>,
	);

	let order: ItemData<V>[] = [];
	const itemElements = new Map<V, HTMLElement>();
	let groupElement: HTMLElement | null = null;
	const layoutInvalidation = createReactiveInvalidation();

	const mergedRef = (instance: unknown) => {
		groupElement = instance instanceof HTMLElement ? instance : null;
		if (typeof externalRef === "function") {
			(externalRef as (node: unknown) => void)(instance);
		} else if (isRefObject<unknown>(externalRef)) {
			(externalRef as { current: unknown }).current = instance;
		}
	};

	// Guard against multiple onReorder calls in the same render cycle.
	let isReordering = false;

	// Items register themselves on layout measure but are never deregistered,
	// and `order` lives for the lifetime of the group. Drop entries whose value
	// is no longer rendered so removed items can't be picked as reorder targets.
	function reconcileOrder() {
		const present = new Set(validatedValues);
		if (order.some((entry) => !present.has(entry.value))) {
			order = order.filter((entry) => present.has(entry.value));
		}
	}

	const context = $state<ReorderContext<V>>({
		get axis() {
			return axis;
		},
		layoutInvalidation,
		setItemElement: (value, element) => {
			if (element) {
				itemElements.set(value, element);
			} else {
				itemElements.delete(value);
			}
		},
		registerItem: (value, layout) => {
			const idx = order.findIndex((entry) => value === entry.value);
			if (idx !== -1) {
				order[idx].layout = layout[axis];
			} else {
				order.push({ value, layout: layout[axis] });
			}
			order.sort(compareMin);
		},
		unregisterItem: (value) => {
			order = order.filter((entry) => entry.value !== value);
			itemElements.delete(value);
		},
		updateOrder: (item, offset, velocity) => {
			if (isReordering) return;
			reconcileOrder();
			const newOrder = checkReorder(order, item, offset, velocity);
			if (order !== newOrder) {
				isReordering = true;
				order = newOrder;
				const reordered = newOrder
					.map(getValue)
					.filter((value) => validatedValues.includes(value));
				// Wait for the active drag update, then publish the ambient layout
				// invalidation in its own flush before onReorder can move keyed children.
				tick().then(() => {
					try {
						flushSync(() => {
							layoutInvalidation.invalidate();
						});
						onReorder?.(reordered, item);
					} finally {
						queueMicrotask(() => {
							isReordering = false;
						});
					}
				});
			}
		},
	});

	setReorderContext(context);

	const board = useReorderBoardContext();
	if (board) {
		const boardGroup: ReorderBoardGroup<V> = {
			context,
			getElement: () => groupElement,
			getValues: () => validatedValues,
			getAxis: () => axis,
			getItemElement: (item) => itemElements.get(item),
			invalidateLayout: () => {
				layoutInvalidation.invalidate();
			},
			onReorder: (next, moved) => {
				onReorder?.(next, moved);
			},
		};
		const remove = board.add(boardGroup);
		onDestroy(remove);
	}
</script>

<ReorderGroup {...props} ref={mergedRef} ignoreStrict>
	{#each validatedValues as item, indx (item)}
		{@render children({ item, id: indx })}
	{/each}
</ReorderGroup>
