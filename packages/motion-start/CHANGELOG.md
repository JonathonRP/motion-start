# motion-start

## 0.2.0-next.13

### Minor Changes

- 836f0dd: Support passing a resolver function to `dragConstraints` (`(info: DragConstraintsInfo) => DragConstraintsValue | undefined`) that receives `{ point, delta, offset, velocity, target, constraints }` before axis constraints are applied on each drag move, enabling zero-lag custom break-free algorithms, dynamic bounds, and mid-drag element ref switching. Also export `DragConstraintsInfo`, `DragConstraintsResolver`, `DragConstraintsValue`, and `ResolvedConstraints` types.

## 0.2.0-next.12

### Minor Changes

- d044e42: Align spring public exports with Motion v12: export `getSpringOptions` (plus `SpringFactory` and `SpringGenerator` types) from `motion-start` and `motion-start/dom`, and remove the internal `findSpring` helper from the root export surface.

### Patch Changes

- 7a49a42: Allow clearing `dragConstraints` to `false` (or `undefined`) mid-drag in `VisualElementDragControls` so border-tethered elastic drags can break free into unconstrained dragging within a single gesture.

## 0.2.0-next.11

### Minor Changes

- c4386da: Port Motion v12 spring generator updates: add `visualDuration` (including standalone use without `bounce`), negative `bounce` (`-1` to `1`), `spring(visualDuration, bounce)` CSS shorthand (`toString()`), analytical spring/inertia velocity, `retarget`, and `spring.applyToOptions`.

## 0.2.0-next.10

### Minor Changes

- 9f53379: Add public Svelte 5 attachment and SSR-spread APIs: `motionProps`, `attachMotion`, `createMotionPreset`, `motionExit`, and `motionEnter`.

### Patch Changes

- 2e1e516: Optimize hot-path prop filtering, projection node options, visual element commit scheduling, HTML/SVG prop building, conditional `MeasureLayout` prop allocation, and bounded caching for WAAPI spring generator easings.

## 0.2.0-next.9

### Patch Changes

- 9ff8eca: Refactor the animation core to align with Motion v12's flatter animator architecture: introduce `WithPromise`, replace `BaseAnimation`/`MainThreadAnimation`/`AcceleratedAnimation` with `JSAnimation` and `AsyncMotionValueAnimation` (selecting WAAPI vs JS after keyframe resolution with automatic JS fallback), split `NativeAnimation` into `NativeAnimation`, `NativeAnimationExtended`, and `NativeAnimationWrapper`, split `GroupPlaybackControls` into `GroupAnimation` and `GroupAnimationWithThen`, and replace `instantAnimationState` with `MotionGlobalConfig.instantAnimations`.
- c19849f: Extract framework-agnostic `followValue`/`attachFollow` and `springValue`/`attachSpring` primitives on top of `JSAnimation` (`animateValue`) for upstream Motion v12 parity, and simplify `useSpring` into a thin Svelte wrapper delegating to `attachSpring` with proper `cancelFrame` and source subscription cleanup.
- d614d1e: Add granular dirty-slot DOM and SVG rendering behind the projection gate (`#3749` adaptation) so non-projecting elements only write modified transform, transform-origin, SVG path, CSS variable, or style/attribute keys per frame.
- c99679b: Remove dead `renderState` / `createRenderState` plumbing and slim `buildHTMLStyles` / `buildSVGAttrs` into stateless initial/SSR builders while preserving optional `VisualState.renderState` and `buildTransform` compatibility.

## 0.2.0-next.8

### Patch Changes

- cb5aec1: Flatten motion component construction by folding `MotionScope` and `MeasureLayoutRenderer` into a single compiled `MotionComponent.svelte`, passing `UseRender` and `forwardMotionProps` directly without the `createUseRender` shim, and removing the unused `tagProxy` helper.
- 1a66e2f: Add the leading `setup` frameloop step, extract `stepsOrder` into `frameloop/order.ts`, and move `delay()` scheduling from `frame.read` to `frame.setup`.
- 72f5c7b: Consolidate `DeprecatedLayoutGroupContext` into `LayoutGroupContext` and `LazyContext` into `MotionConfigContext`, preserving the `useDeprecatedLayoutGroupContext` export and bidirectional `<MotionConfig>` / `<LazyMotion>` nesting.
- 4b00864: Prune removed feature listener symbols from `UseRender`'s attachment key cache so re-bound event listeners do not retain stale symbol entries.
- 638501b: Remove deprecated `CustomValueType` support across types, value resolution, and `transform` for upstream Motion v12.8.0 parity.
- 1ebfdbf: Remove the internal `renderRequest` `MotionValue` event and fold `VisualElement` render scheduling into its single `change` subscription (upstream Motion v12.23.9 parity).

## 0.2.0-next.7

### Patch Changes

- 124ba97: Widen the `svelte` peer dependency from exact `5.56.8` to `^5.56.8` and defer zero-duration `motionExitOutro` completion to a microtask for Svelte 5.60+ compatibility (preventing `state_unsafe_mutation` and premature `onExitComplete` when exiting subtrees mix zero- and non-zero-duration outros).
- 6d1780b: Do not retain or `popLayout`-pin exiting `layout`-only elements (without `layoutId` or `exit`) inside an ancestor `AnimatePresence`.
- 9f1547d: Fix pre-commit layout snapshot order and non-exiting outro retention inside `AnimatePresence`.

  - Mount `MeasureLayoutRenderer` before `useRender` and pass `visualElement` directly instead of syncing it through an initially `null` state wrapper, so `projection.willUpdate()` snapshots a layout container before conditional children (`{#if}` / `{#each}`) mutate the DOM.
  - Exclude pre-existing non-exit animations (such as in-flight `animate` enter animations) when computing outro retention duration, and skip `popLayout` stylesheet injection when an exiting element has zero outro duration.

- dc6708d: Fix finished promises being recreated the instant an animation completes, which made anything awaiting or chaining a controls object after completion hang forever. The finished promise is now only recreated when a finished animation is replayed, animations expose a `finished` getter that is read fresh on every `then()`, and `GroupPlaybackControls` awaits its members' own `finished` promises (falling back to the member itself for controls that don't expose one) instead of consuming them as one-shot thenables. Empty groups still resolve immediately.
- bd5bfaa: Backport seven behavioural bug fixes from upstream Motion (this port is based on
  framer-motion 11.11.11).

  - **Reduced motion now blocks positional values, not just transforms** (upstream
    11.16.6). `shouldReduceMotion` was gated on `transformProps`, so `height`, `width`,
    `top`, `left` and friends still animated for users who asked for reduced motion. The
    gate now uses `positionalKeys`.
  - **`width`/`height` unit conversion respects `box-sizing: border-box`** (upstream
    12.36.0). Padding was always subtracted from the measured box, which made
    `width`/`height: auto` animations start and end at the wrong size on border-box
    elements.
  - **`calc()` divisors are no longer zeroed when building an animatable `none`**
    (upstream 12.35.2). `complex.getAnimatableNone('calc(var(--gap) / 5)')` zeroed every
    number it found, producing `calc(var(--gap) / 0)` and therefore `NaN`. Numbers directly
    following a `/` are now preserved.
  - **`anticipate` easing is clamped at `p >= 1`** (upstream 12.36.0). It previously
    overshot past `1` for progress values at or beyond the end of the animation.
  - **WAAPI `linear()` easing points are rounded to four decimal places** (upstream
    12.17.0). Unrounded floats produced needlessly long easing strings with spurious
    precision.
  - **Elements with a `transformTemplate` no longer take the WAAPI path** (upstream
    11.18.2). `AcceleratedAnimation.supports()` did not check for `transformTemplate`, so a
    hardware-accelerated animation would drop the user's custom transform ordering for its
    duration.
  - **Time-defined springs ignore inherited velocity** (upstream 12.34.3). Velocity carried
    over from an interrupted animation leaked into `findSpring()`, producing wildly
    different spring parameters and massive oscillation on small-range `duration`/`bounce`
    springs.

- 27ff0ef: Fix animation replay and playback speed correctness.

  - A finished `MainThreadAnimation` can be replayed again: `play()` now rebases `startTime` on the current time before falling back to the animation's creation time, which previously made a replayed animation finish instantly.
  - `speed = -1` now plays a finished animation backwards. `play()` offsets `startTime` by the animation's duration when replaying in reverse, and changing `speed` brings the current time up to date before rebasing.
  - Animations that finish while reversed or at a non-default speed now commit the correct terminal keyframe. `getFinalKeyframe` accepts the playback speed and returns the first keyframe when the speed is negative, and both the WAAPI (`AcceleratedAnimation`) and mini (`NativeAnimation`) paths pass it through.

- 3b22142: Harden `LayoutGroup` id resolution for `motion` components.

  - `motion` components now resolve their enclosing `LayoutGroup` id once, during component
    initialisation, instead of re-entering `getContext` from inside the `$derived` that builds
    their props. `getContext` is an initialisation-only API, so keeping it out of a value that
    recomputes on every props change removes the risk of the `LayoutGroup` prefix silently
    disappearing from `layoutId` and breaking shared-layout animations.
  - `useLayoutGroupContext` no longer wraps its context read in a blanket `try`/`catch`. A
    missing `LayoutGroup` provider is an expected `null` and is now detected with `hasContext`;
    every other failure, including calling it outside component initialisation, throws
    instead of quietly degrading.
  - Removed the unused, never-imported `createLayoutGroupContext` rune store and its
    `LayoutGroupContextType` interface.
  - Internal: `useLayoutId(props)` is replaced by the pure helper
    `getLayoutId(props, layoutGroupId)`.

- a21bd6e: Fix two reactivity misuses in the motion component body.

  - The merged config/props object was built with `$state` inside a `$derived`. The derived
    already recomputes on dependency changes, so the inner `$state` added no reactivity — it
    only allocated a fresh deep proxy over the whole props graph (`style`, `variants`,
    `animate`, ...) on every recomputation. That churned the identity of structures
    `VisualElement` holds by reference and made user objects reactive that never asked to be.
    It is now a plain object.
  - The visual element was assigned onto the object a `$derived` owns. Any variant or tracked
    prop change rebuilt that object, so `context.visualElement` momentarily read as
    `undefined` — dropping the element's listeners and measure props for that window. It now
    lives in init-time state that the context reads through a getter.

- 4892543: Reduce the published package install size by excluding test fixtures and unusable declaration maps.
- 6bb6bcc: Export the `HTMLMotionProps` type from the package root.

  `HTMLMotionProps<Tag>` is the props type behind every `motion.*` HTML component and is part of
  framer-motion's public API, but it was declared in `render/html/types.ts` without being re-exported
  from any entry point. Consumers writing wrapper components around `motion.div`, `motion.button` and
  friends had no way to name the props they were forwarding.

  The root entry now re-exports it alongside `ForwardRefComponent`, matching upstream. A type-level
  test imports it from the public entry the way a consumer would, so the export cannot silently
  regress.

- 97b50b9: Fix three independent correctness bugs ported from framer-motion v11.11.11.

  - `useSpring` dropped upstream's sub-frame sampling. When a spring was retargeted before its
    previous animation had rendered a frame, the replacement animation started from the stale
    position instead of the interpolated one. The previous animation is now sampled with
    `frameData.delta` before being replaced, matching upstream.
  - Reading `MotionValue.current` reactively registered a real `change` listener, and the number
    of `change` listeners is what decides whether an animation is auto-stopped once the last
    consumer goes away. Destroying the last component that reactively read a standalone
    `MotionValue` therefore cancelled an in-flight animation. Svelte's signal subscriber is now
    tracked separately from user `on('change')` subscribers, so it no longer participates in that
    refcount. Reactive behaviour of `.current` is unchanged.
  - `PresenceChild` wrapped its registered-children `Map` in `$state`, which is a no-op - Svelte 5
    only proxies plain objects and arrays. The wrapper has been dropped since the map's contents
    are only read imperatively and were never meant to drive reactivity.

- a7aacc0: Fix WAAPI animations of multi-word CSS properties snapping back when they finish.

  `setStyle` committed the final keyframe with `element.style.setProperty(name, value)`. CSSOM
  lowercases the property name it is given but does not convert camelCase to kebab-case, so
  `setProperty("clipPath", ...)` became `"clippath"` and was silently discarded. Every
  `acceleratedValues` entry with more than one word - `clipPath`, `backgroundColor`, `borderRadius`
  and friends - therefore lost its end state the moment the animation was cancelled, producing the
  flash the commit is there to prevent. Only `opacity` and other single-word properties worked.

  The final keyframe is now assigned through the camelCase indexer, matching upstream, while CSS
  custom properties keep going through `setProperty`.

## 0.2.0-next.6

### Patch Changes

- cd0a456: Prevent `Reorder.Group` and `Reorder.Item` development assertions from rendering `true` in production output.

## 0.2.0-next.5

### Patch Changes

- 500a082: Fix three `AnimatePresence mode="popLayout"` bugs that made exiting children shove the
  page around and leak stylesheets.

  - The pop-layout rule was released from the Svelte transition's `tick(0)`, but Svelte keeps
    the node mounted past the end of its transition. A tall exiting child therefore dropped
    back into its parent's flow for the trailing window and re-stretched it. The rule is now
    dropped when the node is actually detached.
  - If an exit was torn down without completing, its injected `<style>` element was never
    removed. These accumulated in `<head>` for the life of the page.
  - Motion elements _nested inside_ an exiting subtree were each pulled out of flow as well,
    even though they have no exit of their own and the ancestor is pinned and removed whole.
    Only the outermost exiting node leaves the flow now, matching the existing behaviour of
    `mode="wait"`.

- 996afe6: Render resolved initial motion styles during SSR so animated elements display their first frame before hydration. Add an opt-in `appear` prop for supported tween and keyframes animations to begin while HTML is parsed and hand off to Motion when Svelte hydrates.
- b648ab3: Expose explicit reactive `MotionValue.current` reads and replace layout version counters with reusable Svelte invalidation signals.
- 500a082: Accept plain numbers for CSS length and SVG geometry values in `animate`, `initial` and friends.

  `TargetProperties` built its CSS half from csstype's `Properties` without supplying a
  `TLength`, so it fell back to csstype's default of `string | 0`. That rejected `width: 100`,
  and - because csstype also models `cx`, `cy`, `r`, `rx` and `ry` as CSS properties - the
  intersection with `SVGAttributes` narrowed those SVG geometry attributes to `string` too, so
  `animate={{ r: [30, 33] }}` on a `motion.radialGradient` failed to type-check even though
  numbers are exactly what the runtime animates. Numeric strings were not a workaround: they
  type-check but snap straight to the final keyframe.

  `Properties` is now instantiated as `Properties<string | number>`, matching framer-motion,
  whose CSS properties come from React's `string | number`. This is a types-only change and
  strictly widens what is accepted.

- 500a082: Fix cross-list `layoutId` drag handoffs and target-column reordering.

  Cross-list kanban moves now preserve the active gesture, animate displaced siblings, and
  keep the dragged item anchored to the pointer while it changes parents and target slots.

  - A snapshot taken when a drag begins was never invalidated, because a drag moves an
    element through its motion values without re-rendering it. The handover then animated
    from where the element was picked up. A node now retakes its snapshot when its own
    transform has moved on from the one the snapshot was taken under. A node that has
    already been detached is exempt - it cannot move again, and its values carry on
    settling, so re-measuring would overwrite the origin the handover needs.
  - An exiting element waited for its own drag inertia to come to rest before it was
    released, holding the outgoing node on screen for the best part of a second.
    `inertia` animations are no longer counted towards an exit's duration.
  - `whileDrag` made the same thing happen again by a different route: activating `exit`
    implicitly deactivates the drag gesture, and the springs that unwind `scale`/`rotate`
    back to their base values were counted as part of the exit. Those gesture animations
    are now started explicitly before the exit and excluded from its duration, while
    anything the exit itself starts is still counted.
  - Svelte commits more often than React renders, so a projection pass a frame or two
    after a layout animation started could see no further layout change and finish the
    animation before it had drawn a single frame. That guard now leaves an animation that
    has not yet advanced alone; it only cleans up animations that really are stale.
  - `Reorder.Group` published its reactive layout invalidation before the drag frame had
    settled. Stable object values could consume their pre-layout snapshot before keyed
    children moved, making displaced siblings snap instead of animate. The invalidation is
    now flushed immediately before `onReorder` commits the keyed children.
  - A same-`layoutId` element mounted in another parent now adopts the active pan session
    and rebases its drag origin to the new layout, so it stays under the pointer and emits
    one drag end while being re-parented mid-gesture.
  - Reactive sorting triggered by `onDrag` could move the active item after its constrained
    drag position had rendered. Drag controls now compensate only for that post-callback
    visual shift, measured in Motion's transformed coordinate space, so target-column slot
    changes remain under the pointer without bypassing drag constraints.
  - `Reorder.Item` now unregisters its measured geometry when it unmounts. Groups that
    share a full values array can conditionally render list membership without stale
    entries influencing later reorders.

- 0d5eaaf: Keep sequenced exit animations mounted until the whole sequence finishes.

  An exiting element whose exit variant used `when: 'beforeChildren'` or
  `when: 'afterChildren'` could be torn down mid-sequence, which silently dropped
  the remaining `onAnimationComplete` callbacks — an `afterChildren` parent would
  never report completion even though its child did.

  The retained exit window now budgets a scheduling frame for every start point in
  the sequence instead of a single frame for the whole tree, and corrects for the
  time the current frame had already spent before Svelte created the outro (whose
  clock is back-dated to the start of that frame). Nested exit completions now fire
  in order, and the element is removed only once the last one has run.

- 376cf41: Stop `Reorder.Item` discarding a caller-supplied `layoutDependency`.

  `Reorder.Item` set `layoutDependency={orderVersion}` _after_ the `{...props}` spread, so any
  `layoutDependency` passed by the caller was silently overwritten by the group's internal order
  version. That is also redundant: `MeasureLayout` already folds the group's `orderVersion` into an
  _ambient_ layout version, which adds snapshot opportunities rather than replacing the user's own
  dependency. A board that moves items between groups needs its own `layoutDependency` to reach the
  item, so the prop is now left alone.

  Also adds regression coverage for a shared `layoutId` element that unmounts from one parent and
  mounts into another in the same update: unit tests for the projection handover in both commit
  orders (outgoing destroyed first, incoming created first), and a Cypress spec that samples the
  element's position per animation frame to assert it animates between the two parents instead of
  teleporting.

## 0.2.0-next.4

### Patch Changes

- 183c0fe: Declare `runed` as a runtime dependency.

  `runed` is imported by six shipped files - `MotionConfig.svelte`,
  `motion/index.svelte.ts`, `value/use-spring.ts`, `MeasureLayoutWithContext.svelte`,
  `motion/utils/use-visual-element.svelte.ts` and `render/dom/UseRender.svelte` - but was
  only ever listed in the repo's own devDependencies, where it resolved by accident. Any
  consumer who did not already have `runed` installed would fail to resolve it.

  Stop `AnimatePresence mode="wait"` collapsing nested motion elements mid-exit.

  A motion element inside an exiting subtree normally has no `exit` of its own, so its exit
  animation resolved immediately and the node was pulled out of flow while the ancestor that
  actually owns the presence child was still animating out. The outgoing content visibly
  collapsed and everything below it jumped. Only the outermost exiting node now leaves the
  flow - the ancestor is removed as a whole regardless.
