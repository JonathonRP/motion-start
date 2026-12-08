---
"motion-start": patch
---

Widen the `svelte` peer dependency from exact `5.56.8` to `^5.56.8` so consumers on newer Svelte 5 releases (including `5.60.2`) install cleanly without peer-dependency warnings.
