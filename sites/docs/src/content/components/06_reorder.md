---
title: Reorder
description: Drag-to-reorder lists with layout animations built in.
section: Components
---

<script>
	import { Callout, DemoContainer } from "@svecodocs/kit";
	import ReorderDemo from "$lib/components/demos/reorder-demo.svelte";
	import KanbanDemo from "$lib/components/demos/kanban-demo.svelte";
</script>

`Reorder.Group` and `Reorder.Item` turn any list into a drag-to-reorder list. Items are draggable,
animate to their new positions, and the group reports the new order.

<DemoContainer class="flex justify-center py-8">
	<ReorderDemo />
</DemoContainer>

```svelte
<script>
	import { Reorder } from "motion-start";

	let items = $state(["spring", "tween", "inertia", "keyframes"]);
</script>

<Reorder.Group values={items} onReorder={(next) => (items = next)}>
	{#snippet children({ item })}
		<Reorder.Item value={item}>
			{item}
		</Reorder.Item>
	{/snippet}
</Reorder.Group>
```

## Reorder.Group

| Prop         | Type                        | Description                                                        |
| ------------ | --------------------------- | ------------------------------------------------------------------ |
| `values`     | `T[]`                       | The array being reordered. Required.                               |
| `onReorder`  | `(newOrder: T[]) => void`   | Called with the new order as items are dragged. Required.          |
| `axis`       | `"x" \| "y"`                 | Drag axis. Defaults to `"y"`.                                      |
| `as`         | `string`                    | Element to render. Defaults to `"ul"`.                             |

The group renders its children through a snippet that receives each item, so the list stays keyed by
value.

## Reorder.Item

| Prop    | Type     | Description                                                    |
| ------- | -------- | -------------------------------------------------------------- |
| `value` | `T`      | The item's entry in `values`. Required.                        |
| `as`    | `string` | Element to render. Defaults to `"li"`.                         |

`Reorder.Item` is a motion component, so `whileDrag`, `transition` and the other animation props all
work.

```svelte
<Reorder.Item value={item} whileDrag={{ scale: 1.04 }} transition={{ type: "spring" }}>
	{item}
</Reorder.Item>
```

<Callout type="tip" title="Drag handles">

Set `dragListener={false}` on the item and start the drag from a handle with `useDragControls` when
the whole row shouldn't be draggable.

</Callout>

## Moving between lists (`Reorder.Board`)

Wrap multiple `Reorder.Group` lists in a `Reorder.Board` to let items drag freely between them.
When an item crosses into another group, the board calls `onReorder` on both groups, animates
siblings out of the way, and hands the active gesture directly to the new group.

<DemoContainer class="py-8">
	<KanbanDemo />
</DemoContainer>

```svelte
<Reorder.Board>
	{#each columns as column (column)}
		<Reorder.Group
			values={lists[column]}
			onReorder={(next) => (lists[column] = next)}
		>
			{#snippet children({ item: card })}
				<Reorder.Item
					value={card}
					whileDrag={{ scale: 1.04, rotate: -1.5, zIndex: 10 }}
				>
					{card.title}
				</Reorder.Item>
			{/snippet}
		</Reorder.Group>
	{/each}
</Reorder.Board>
```

### Reorder.Board

| Prop      | Type                                      | Description                                                                           |
| --------- | ----------------------------------------- | ------------------------------------------------------------------------------------- |
| `canMove` | `(value: T, from: T[], to: T[]) => boolean` | Optional guard called before moving `value` between groups. Return `false` to refuse. |

<Callout type="tip" title="Keyboard">

Dragging is a pointer gesture, so bind the arrow keys to the same column moves — try focusing a card
on the board above and pressing the arrow keys.

</Callout>

`Reorder.Board` also works with horizontal `Reorder.Group axis="x"` rows and variable-size items
paired with elastic `dragConstraints` — see the
[Dashboard widgets example](/docs/examples#dashboard-widgets).
