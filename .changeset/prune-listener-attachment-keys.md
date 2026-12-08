---
"motion-start": patch
---

Prune removed feature listener symbols from `UseRender`'s attachment key cache so re-bound event listeners do not retain stale symbol entries.
