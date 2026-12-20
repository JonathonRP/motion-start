---
"motion-start": minor
---

Add bidirectional Svelte transition and `svelte/motion` interop:

- **`toSvelteTransition` & `createSvelteTransition`**: Map Motion transitions and generators (`spring`, `inertia`, `tween`, `keyframes`, `type: false`, custom `GeneratorFactory`, or `spring(visualDuration, bounce)` instances) to Svelte `{ delay?, duration, easing }` options (ms) for `svelte/transition` (`fade`, `fly`, `scale`, `slide`, `blur`, `draw`) and `svelte/motion`'s `Tween`.
- **`fromSvelteTransition` & `fromSvelteSpring`**: Convert Svelte `TransitionConfig` / `TweenOptions` (ms) and `svelte/motion` `SpringOptions` (60fps units) into Motion `Tween` and `Spring` transitions.
- **Native Svelte transitions on `<motion.*>` and `<MotionConfig>`**: Accept `fade` or `[fly, { y: 20 }]` on the `transition` prop (`MotionTransition`) for enter/exit transitions both standalone and inside `<AnimatePresence>` (`sync`, `wait`, `popLayout`, `initial={false}`).
