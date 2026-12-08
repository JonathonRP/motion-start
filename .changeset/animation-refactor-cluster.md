---
"motion-start": patch
---

Refactor the animation core to align with Motion v12's flatter animator architecture: introduce `WithPromise`, replace `BaseAnimation`/`MainThreadAnimation`/`AcceleratedAnimation` with `JSAnimation` and `AsyncMotionValueAnimation` (selecting WAAPI vs JS after keyframe resolution with automatic JS fallback), split `NativeAnimation` into `NativeAnimation`, `NativeAnimationExtended`, and `NativeAnimationWrapper`, split `GroupPlaybackControls` into `GroupAnimation` and `GroupAnimationWithThen`, and replace `instantAnimationState` with `MotionGlobalConfig.instantAnimations`.
