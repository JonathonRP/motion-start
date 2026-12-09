---
"motion-start": patch
---

Remove dead `renderState` / `createRenderState` plumbing and slim `buildHTMLStyles` / `buildSVGAttrs` into stateless initial/SSR builders while preserving optional `VisualState.renderState` and `buildTransform` compatibility.
