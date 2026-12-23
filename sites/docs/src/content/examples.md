---
title: Examples
description: A gallery of everything Motion Start can do, in one scroll.
section: Getting Started
---

<script>
	import { Callout, DemoContainer } from "@svecodocs/kit";
	import TransitionDemo from "$lib/components/demos/transition-demo.svelte";
	import StaggerDemo from "$lib/components/demos/stagger-demo.svelte";
	import GestureDemo from "$lib/components/demos/gesture-demo.svelte";
	import DragDemo from "$lib/components/demos/drag-demo.svelte";
	import LayoutDemo from "$lib/components/demos/layout-demo.svelte";
	import SharedLayoutDemo from "$lib/components/demos/shared-layout-demo.svelte";
	import PresenceDemo from "$lib/components/demos/presence-demo.svelte";
	import ReorderDemo from "$lib/components/demos/reorder-demo.svelte";
	import KanbanDemo from "$lib/components/demos/kanban-demo.svelte";
	import DashboardWidgetsDemo from "$lib/components/demos/dashboard-widgets-demo.svelte";
	import MotionValueDemo from "$lib/components/demos/motion-value-demo.svelte";
</script>

Every demo below is live — the same components used throughout the rest of these docs, collected
in one place. Each links to the page that explains it.

## Transitions

Springs are the default for transforms. Everything else eases.

<DemoContainer class="flex justify-center py-10">
	<TransitionDemo />
</DemoContainer>

```svelte
<motion.div animate={{ x: 100 }} transition={{ type: "spring", stiffness: 300 }} />
```

Read more in [Transitions](/docs/animation/transitions).

## Variants and stagger

Variants let a parent orchestrate its children, so a list can cascade without any per-item timing.

<DemoContainer class="py-10">
	<StaggerDemo />
</DemoContainer>

```svelte
<motion.ul variants={container} initial="hidden" animate="visible">
	{#each items as item (item)}
		<motion.li variants={child} />
	{/each}
</motion.ul>
```

Read more in [Animation overview](/docs/animation/overview).

## Gestures

`whileHover` and `whileTap` are transient states — release the gesture and the element returns to
whatever `animate` says, with no bookkeeping.

<DemoContainer class="flex justify-center py-10">
	<GestureDemo />
</DemoContainer>

```svelte
<motion.button whileHover={{ scale: 1.08 }} whileTap={{ scale: 0.96 }} />
```

## Drag

<DemoContainer class="flex justify-center py-10">
	<DragDemo />
</DemoContainer>

```svelte
<motion.div drag dragConstraints={{ left: -80, right: 80 }} dragElastic={0.2} />
```

Read more in [Gestures](/docs/animation/gestures).

## Layout animations

`layout` measures the element before and after a change and animates the difference with
transforms, so you can animate properties that are otherwise far too expensive.

<DemoContainer class="py-8">
	<LayoutDemo />
</DemoContainer>

```svelte
<motion.div layout />
```

## Shared layout

A `layoutId` moves a single element between positions — the classic animated tab indicator.

<DemoContainer class="flex justify-center py-10">
	<SharedLayoutDemo />
</DemoContainer>

```svelte
<motion.span layoutId="tab-pill" />
```

Read more in [Layout animations](/docs/animation/layout).

## Exit animations

`AnimatePresence` keeps an element in the DOM long enough to animate out.

<DemoContainer class="flex justify-center py-10">
	<PresenceDemo />
</DemoContainer>

```svelte
<AnimatePresence>
	{#if visible}
		<motion.div exit={{ opacity: 0, scale: 0.9 }} />
	{/if}
</AnimatePresence>
```

Read more in [AnimatePresence](/docs/components/animate-presence).

## Reorder

<DemoContainer class="py-8">
	<ReorderDemo />
</DemoContainer>

```svelte
<Reorder.Group axis="y" bind:values={items}>
	{#each items as item (item)}
		<Reorder.Item value={item} />
	{/each}
</Reorder.Group>
```

Read more in [Reorder](/docs/components/reorder).

## Kanban board

Wrap per-column `Reorder.Group` lists inside `Reorder.Board` so cards shuffle smoothly within their
column and cross freely into any other column in one continuous gesture.

Drag a card anywhere on the board, or focus one and use the arrow keys.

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

Each column owns its own array of cards. When a dragged card crosses into another `Reorder.Group`,
`Reorder.Board` updates both groups, animates siblings into place, and transfers the live drag
gesture to the target list.

Read more in [Reorder](/docs/components/reorder).

## Dashboard widgets

Combine `Reorder.Board`, horizontal `Reorder.Group` rows (`axis="x"`), and `Reorder.Item` with a
functional `dragConstraints` resolver for variable-size dashboard cards. Each card starts tethered
to its own border (`{ top: 0, right: 0, bottom: 0, left: 0 }` with `dragElastic={0.18}`); once
`offset` overcomes the border threshold, the resolver returns `false` on that same frame so the
card breaks free to reorder horizontally within its row or cross into any other row. Pulling back
near the origin before reordering enters a magnetic capture zone—returning a shrinking bounding box
that smoothly pulls the card back into its elastic border. Click any card's size badge to resize it
live, or use arrow keys when focused.

<DemoContainer class="py-8">
	<DashboardWidgetsDemo />
</DemoContainer>

```svelte
<Reorder.Board canMove={(card) => drag?.id === card.id && drag.brokenFree}>
	{#each rows as row (row.id)}
		<Reorder.Group
			axis="x"
			values={row.items}
			onReorder={(next) => {
				row.items = next;
				if (drag) drag.hasReordered = true;
			}}
		>
			{#snippet children({ item: widget })}
				<Reorder.Item
					value={widget}
					dragConstraints={({ offset }) => {
						if (drag?.hasReordered) return false;
						const absX = Math.abs(offset.x);
						const absY = Math.abs(offset.y);
						const distance = Math.max(absX, absY);
						if (drag?.brokenFree) {
							if (distance >= 44) return false;
							if (distance >= 18) {
								const t = (distance - 18) / (44 - 18);
								const bx = t * t * absX;
								const by = t * t * absY;
								return { left: -bx, right: bx, top: -by, bottom: by };
							}
							retether(widget);
						}
						if (distance >= 56) {
							breakFree(widget);
							return false;
						}
						return { top: 0, right: 0, bottom: 0, left: 0 };
					}}
					dragElastic={0.18}
					class={SIZE_CLASSES[widget.size]}
				>
					<!-- widget content -->
				</Reorder.Item>
			{/snippet}
		</Reorder.Group>
	{/each}
</Reorder.Board>
```

Read more in [Reorder](/docs/components/reorder).

## Motion values

A motion value updates outside the component lifecycle, so you can drive an animation every frame
without re-rendering.

<DemoContainer class="py-10">
	<MotionValueDemo />
</DemoContainer>

```svelte
const x = useMotionValue(0);
const opacity = useTransform(x, [-100, 0, 100], [0, 1, 0]);
```

Read more in [Motion values](/docs/motion-values/overview).

<Callout type="tip">
Every demo on this page is a plain Svelte component in
<code>src/lib/components/demos</code> — copy one and start editing.
</Callout>
