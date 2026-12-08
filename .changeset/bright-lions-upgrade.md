---
"motion-start": patch
---

Widen the `svelte` peer dependency from exact `5.56.8` to `^5.56.8` and defer zero-duration `motionExitOutro` completion to a microtask for Svelte 5.60+ compatibility (preventing `state_unsafe_mutation` and premature `onExitComplete` when exiting subtrees mix zero- and non-zero-duration outros).
