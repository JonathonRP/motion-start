---
"motion-start": patch
---

Extract framework-agnostic `followValue`/`attachFollow` and `springValue`/`attachSpring` primitives on top of `JSAnimation` (`animateValue`) for upstream Motion v12 parity, and simplify `useSpring` into a thin Svelte wrapper delegating to `attachSpring` with proper `cancelFrame` and source subscription cleanup.
