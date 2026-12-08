---
"motion-start": patch
---

Remove the internal `renderRequest` `MotionValue` event and fold `VisualElement` render scheduling into its single `change` subscription (upstream Motion v12.23.9 parity).
