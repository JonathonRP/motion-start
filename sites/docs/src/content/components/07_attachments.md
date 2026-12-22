---
title: Attachments & motionProps
navLabel: Attachments
description: Attach Motion directly to plain HTML, SVG, or component elements without a wrapper.
section: Components
---

<script>
	import { Callout } from "@svecodocs/kit";
</script>

When you don't want a `<motion.*>` wrapper component — for example on native elements, custom
components that spread `{...rest}`, or reusable UI library primitives — Motion Start provides
Svelte 5 attachment and SSR-spread helpers: `attachMotion`, `motionProps`, `createMotionPreset`,
`motionEnter`, and `motionExit`.

## `attachMotion`

`attachMotion` returns a Svelte 5 [`Attachment`](https://svelte.dev/docs/svelte/@attach) that wires
animations, gestures, drag, and layout projection straight onto the element.

```svelte
<script>
	import { attachMotion } from "motion-start";

	let open = $state(false);
</script>

<div
	{@attach attachMotion(() => ({
		initial: { opacity: 0, y: 12 },
		animate: { opacity: 1, y: open ? 0 : 12 },
		whileHover: { scale: 1.03 },
		transition: { type: "spring", visualDuration: 0.35, bounce: 0.25 }
	}))}
>
	Attached directly to a plain div
</div>
```

Pass a plain object for static options, or a getter `() => ({ ... })` so reactive Svelte state
updates flow into Motion automatically.

## `motionProps` (SSR-safe spread)

`{@attach ...}` only runs on the client. When you also want resolved `initial` styles serialized on
the server (so elements don't flash before hydration), spread `motionProps(...)` instead:

```svelte
<script>
	import { motionProps } from "motion-start";

	let active = $state(false);
</script>

<button
	type="button"
	{...motionProps(() => ({
		initial: { opacity: 0, scale: 0.95 },
		animate: { opacity: 1, scale: active ? 1.05 : 1 },
		whileTap: { scale: 0.96 }
	}))}
	onclick={() => (active = !active)}
>
	Toggle
</button>
```

- **On the server:** returns serialized initial `style` (plus `draggable`, `tabindex`, and SVG
  attributes when `as` is an SVG tag like `as: "circle"` or `as: "path"`) with zero leaked Motion
  props.
- **In the browser:** attaches Motion via `createAttachmentKey()` and manages inline styles
  imperatively so Svelte updates never overwrite running animations.

## `createMotionPreset`

Build reusable animation presets with baked-in defaults (and optional feature bundles like
`domAnimation` or `domMax`). A preset works both as an `{@attach ...}` attachment and as an
SSR-safe `{...preset.props(...)}` spread:

```svelte
<script>
	import { createMotionPreset, domAnimation } from "motion-start";

	const cardMotion = createMotionPreset(
		{
			initial: { opacity: 0, y: 12 },
			animate: { opacity: 1, y: 0 },
			whileHover: { y: -2 },
			transition: { type: "spring", visualDuration: 0.35, bounce: 0.2 }
		},
		{ features: domAnimation }
	);
</script>

<article {...cardMotion.props()}>Default preset</article>
<article {@attach cardMotion({ whileHover: { scale: 1.02 } })}>With overrides</article>
```

## Exit animations (`motionEnter` & `motionExit`)

Pair `attachMotion` or `motionProps` with `out:motionExit|global` (and `in:motionEnter|global`
inside `<AnimatePresence>`) to run `exit` animations on plain elements:

```svelte
<script>
	import { AnimatePresence, motionEnter, motionExit, motionProps } from "motion-start";

	let visible = $state(true);
</script>

<AnimatePresence mode="popLayout">
	{#if visible}
		<div
			{...motionProps({
				initial: { opacity: 0, y: 8 },
				animate: { opacity: 1, y: 0 },
				exit: { opacity: 0, y: -8 }
			})}
			in:motionEnter|global
			out:motionExit|global
		>
			Exits cleanly with AnimatePresence
		</div>
	{/if}
</AnimatePresence>
```

`out:motionExit|global` also works standalone in a plain `{#if}` or `{#each}` block without an
enclosing `<AnimatePresence>` — pass `mode` or `onExitComplete` directly:

```svelte
{#if visible}
	<div
		{...motionProps({
			initial: { opacity: 0 },
			animate: { opacity: 1 },
			exit: { opacity: 0 }
		})}
		out:motionExit|global={{ onExitComplete: () => console.log("done") }}
	/>
{/if}
```

## Options

`MotionAttachmentOptions` accepts every [`motion`](/docs/components/motion) prop plus:

| Option     | Type                       | Description                                                                             |
| ---------- | -------------------------- | --------------------------------------------------------------------------------------- |
| `as`       | `string`                   | Optional SSR tag hint for SVG elements (e.g. `"svg"`, `"circle"`, `"path"`).            |
| `features` | `FeatureBundle`            | Feature bundle to load for this attachment (`domMin`, `domAnimation`, `domMax`). Defaults to `domMax`. |
| `ref`      | `Ref<HTMLElement \| SVGElement>` | Optional ref callback or ref object receiving the mounted DOM element.            |

<Callout type="tip" title="Pairing with Svelte transitions">

Because `attachMotion` / `motionProps` work on native elements, you can also combine them with
Svelte's own `in:` / `out:` transitions (`fade`, `fly`, `scale`, etc.) as long as they animate
disjoint CSS properties.

</Callout>
