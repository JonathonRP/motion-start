---
title: Transitions
description: Springs, tweens, inertia and orchestration options.
section: Animation
---

<script>
	import { Callout, DemoContainer } from "@svecodocs/kit";
	import TransitionDemo from "$lib/components/demos/transition-demo.svelte";
</script>

A `transition` describes *how* a value animates. Transforms and other numeric values default to a
spring; colours, opacity and non-physical values default to a tween.

<DemoContainer class="py-8">
	<TransitionDemo />
</DemoContainer>

## Spring

```svelte
<motion.div animate={{ x: 100 }} transition={{ type: "spring", stiffness: 300, damping: 20 }} />
```

| Option           | Description                                                                                        |
| ---------------- | -------------------------------------------------------------------------------------------------- |
| `stiffness`      | Spring strength. Higher is snappier. Defaults to `100`.                                            |
| `damping`        | Opposing force. `0` never settles. Defaults to `10`.                                               |
| `mass`           | Mass of the moving object. Defaults to `1`.                                                        |
| `bounce`         | `-1`–`1` bounciness (`0` critically damped, positive bouncy, negative overdamped).                 |
| `visualDuration` | Visual duration of the main motion in seconds (preserves inherited velocity; overrides `duration`). |
| `duration`       | Total duration in seconds, used with `bounce` (starts from rest and settles at `duration`).        |
| `restSpeed` / `restDelta` | Thresholds at which the animation is considered done.                                     |
| `velocity`       | Initial velocity.                                                                                  |

### CSS `spring()` shorthand & `getSpringOptions`

`spring(visualDuration, bounce)` returns a spring generator whose `.toString()` formats a CSS
duration and `linear(...)` easing string for CSS transitions or animations, and `getSpringOptions`
resolves time-based options into physical `stiffness`, `damping`, and `mass`. Note that unlike
the `transition` prop's `duration` (in seconds), `getSpringOptions` expects `duration` in
**milliseconds** while `visualDuration` remains in **seconds**:

```ts
import { getSpringOptions, spring } from "motion-start";

const cssSpring = spring(0.4, 0.3).toString();
// e.g. "650ms linear(0, 0.2512, ...)"

const physics = getSpringOptions({ visualDuration: 0.4, bounce: 0.25 });
// or with millisecond duration:
const timedPhysics = getSpringOptions({ duration: 400, bounce: 0.25 });
// { stiffness, damping, mass, ... }
```

## Tween

```svelte
<motion.div animate={{ opacity: 1 }} transition={{ duration: 0.4, ease: "easeInOut" }} />
```

`ease` accepts a named easing (`"linear"`, `"easeIn"`, `"easeOut"`, `"easeInOut"`, `"circIn"`,
`"backOut"`, `"anticipate"`, …), a cubic bezier array such as `[0.17, 0.67, 0.83, 0.67]`, or any
`(t: number) => number` function — including functions from `svelte/easing` (for browser-only
colors like `oklch()` animated via WAAPI, function easings require browser support for CSS
`linear()`).

```svelte
<script>
	import { cubicOut } from "svelte/easing";
	import { motion } from "motion-start";
</script>

<motion.div animate={{ x: 100 }} transition={{ duration: 0.4, ease: cubicOut }} />
```

This works in both directions: Motion Start's exported easing functions (`easeOut`, `backOut`,
`circInOut`, `anticipate`, `cubicBezier(...)`, `steps(...)`) are standard `(t: number) => number`
functions, so they also work directly in `svelte/transition` (`fade`, `fly`, `scale`) and
`svelte/motion`'s `Tween`.

Other tween options: `delay`, `repeat`, `repeatType` (`"loop"` | `"reverse"` | `"mirror"`),
`repeatDelay`, and `times` for keyframe positions.

## Inertia

Inertia decelerates a value from its current velocity, optionally snapping into bounds. This is what
`drag` uses on release.

```svelte
<motion.div
	drag
	dragTransition={{ power: 0.3, timeConstant: 200, bounceStiffness: 500, bounceDamping: 40 }}
/>
```

## Per-value transitions

```svelte
<motion.div
	animate={{ x: 100, opacity: 1 }}
	transition={{
		default: { type: "spring", stiffness: 260 },
		opacity: { duration: 0.2, ease: "linear" }
	}}
/>
```

## Orchestration

Applied to a parent with `variants`:

```svelte
<motion.ul
	variants={{
		visible: {
			opacity: 1,
			transition: { when: "beforeChildren", staggerChildren: 0.08, delayChildren: 0.2 }
		}
	}}
/>
```

## Global defaults

[`MotionConfig`](/docs/components/motion-config) sets a default transition for every descendant.

```svelte
<MotionConfig transition={{ type: "spring", stiffness: 240, damping: 24 }}>
	<App />
</MotionConfig>
```

<Callout type="tip" title="Instant transitions">

`transition={{ duration: 0 }}` jumps straight to the target. To disable *all* animations for a
subtree — including layout animations — use `useInstantTransition` or
`MotionConfig reducedMotion="always"`.

</Callout>
