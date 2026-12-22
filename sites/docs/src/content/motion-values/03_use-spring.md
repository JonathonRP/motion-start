---
title: useSpring
description: A motion value that springs towards its target.
section: Motion values
---

<script>
	import { Callout } from "@svecodocs/kit";
</script>

`useSpring` creates a motion value that animates towards whatever it is set to, using spring physics.

```svelte
<script>
	import { motion, useSpring } from "motion-start";

	const x = useSpring(0, { stiffness: 300, damping: 30 });
</script>

<motion.div style={{ x }} onclick={() => x.set(200)} />
```

## Following another value

Pass a motion value as the first argument and the spring will follow it — the classic way to smooth
out a scroll or pointer value.

```ts
const { scrollYProgress } = useScroll();
const smoothProgress = useSpring(scrollYProgress, { stiffness: 120, damping: 30 });
```

## Options

Any [spring transition option](/docs/animation/transitions#spring) is accepted: `stiffness`,
`damping`, `mass`, `bounce`, `visualDuration`, `duration`, `restSpeed` and `restDelta`.

```ts
const snappy = useSpring(0, { visualDuration: 0.3, bounce: 0.25 });
const gentle = useSpring(0, { bounce: 0.1, duration: 600 });
```

<Callout type="note" title="Time units">

In `useSpring` and `springValue`, `visualDuration` is in **seconds** (`0.3`), while `duration` is
passed directly to the spring generator in **milliseconds** (`600`).

</Callout>

## Standalone primitives (`springValue`, `followValue`)

`useSpring` is built on top of `springValue` and `followValue`, which also work outside of Svelte
components (in plain `.ts` modules or stores):

```ts
import { attachSpring, followValue, motionValue, springValue } from "motion-start";

const target = motionValue(0);
const spring = springValue(target, { visualDuration: 0.35, bounce: 0.2 });

// Or attach spring behaviour to an existing MotionValue (returns a teardown function)
const x = motionValue(0);
const stop = attachSpring(x, target, { stiffness: 250, damping: 24 });

// Follow with any JSAnimation transition (tween, keyframes, spring, etc.)
const smooth = followValue(target, { type: "tween", duration: 300 });
```

<Callout type="tip" title="Jumping without animating">

Use `spring.jump(value)` to move to a value instantly and reset velocity — useful when resetting
state between interactions.

</Callout>
