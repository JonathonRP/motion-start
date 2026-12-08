---
"motion-start": patch
---

Add granular dirty-slot DOM and SVG rendering behind the projection gate (`#3749` adaptation) so non-projecting elements only write modified transform, transform-origin, SVG path, CSS variable, or style/attribute keys per frame.
