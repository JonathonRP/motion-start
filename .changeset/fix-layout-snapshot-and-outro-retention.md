---
"motion-start": patch
---

Fix pre-commit layout snapshot order and non-exiting outro retention inside `AnimatePresence`.

- Mount `MeasureLayoutRenderer` before `useRender` and pass `visualElement` directly instead of syncing it through an initially `null` state wrapper, so `projection.willUpdate()` snapshots a layout container before conditional children (`{#if}` / `{#each}`) mutate the DOM.
- Exclude pre-existing non-exit animations (such as in-flight `animate` enter animations) when computing outro retention duration, and skip `popLayout` stylesheet injection when an exiting element has zero outro duration.
