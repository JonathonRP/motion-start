---
"motion-start": patch
---

Add the leading `setup` frameloop step, extract `stepsOrder` into `frameloop/order.ts`, and move `delay()` scheduling from `frame.read` to `frame.setup`.
