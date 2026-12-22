---
title: useMotionValueEvent
description: Subscribe to motion value events with automatic cleanup.
section: Motion values
---

<script>
	import { Callout } from "@svecodocs/kit";
</script>

Motion values emit events. `useMotionValueEvent` subscribes to one and unsubscribes automatically
when the component is destroyed.

```svelte
<script>
	import { motion, useMotionValue, useMotionValueEvent } from "motion-start";

	const x = useMotionValue(0);

	useMotionValueEvent(x, "change", (latest) => {
		console.log(latest);
	});
</script>

<motion.div drag="x" style={{ x }} />
```

## Events

| Event               | Description                                          |
| ------------------- | ---------------------------------------------------- |
| `change`            | The value changed. Receives the latest value.        |
| `animationStart`    | An animation started driving the value.              |
| `animationComplete` | The animation finished.                              |
| `animationCancel`   | The animation was interrupted.                       |

## Without the hook

Outside of a component, subscribe directly and clean up yourself:

```ts
const unsubscribe = x.on("change", (latest) => console.log(latest));
```

<Callout type="note" title="No re-renders by default">

Event handlers (`useMotionValueEvent` and `x.on(...)`) don't trigger Svelte re-renders on their own.
When you *do* want reactive UI updates, prefer reading `x.current` inside markup, `$derived`, or
`$effect` (note that `x.get()` delegates to `x.current` and also tracks in reactive contexts; use
`untrack(() => x.get())` for a snapshot) — and prefer driving the DOM directly via `style={{ x }}`
wherever possible.

</Callout>
