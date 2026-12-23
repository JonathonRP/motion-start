---
"motion-start": minor
---

Support passing a resolver function to `dragConstraints` (`(info: DragConstraintsInfo) => DragConstraintsValue | undefined`) that receives `{ point, delta, offset, velocity, target, constraints }` before axis constraints are applied on each drag move, enabling zero-lag custom break-free algorithms, dynamic bounds, and mid-drag element ref switching. Also export `DragConstraintsInfo`, `DragConstraintsResolver`, `DragConstraintsValue`, and `ResolvedConstraints` types.
