---
"motion-start": patch
---

Do not retain or `popLayout`-pin exiting `layout`-only elements (without `layoutId` or `exit`) inside an ancestor `AnimatePresence`.
