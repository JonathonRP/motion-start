---
"motion-start": patch
---

Flatten motion component construction by folding `MotionScope` and `MeasureLayoutRenderer` into a single compiled `MotionComponent.svelte`, passing `UseRender` and `forwardMotionProps` directly without the `createUseRender` shim, and removing the unused `tagProxy` helper.
