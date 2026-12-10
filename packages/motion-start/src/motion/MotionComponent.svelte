<!-- based on framer-motion@11.11.11,
Copyright (c) 2018 Framer B.V. -->
<svelte:options runes />

<script lang="ts" generics="Props extends {}, Instance, RenderState = unknown">
import { untrack } from 'svelte';
import { optimizedAppearDataAttribute } from '../animation/optimized-appear/data-id.js';
import { useLayoutGroupContext } from '../context/LayoutGroupContext.svelte.js';
import { useMotionConfigContext } from '../context/MotionConfigContext.svelte.js';
import { useCreateMotionContext } from '../context/MotionContext/create.svelte.js';
import { setMotionContext, useMotionContext } from '../context/MotionContext/index.js';
import type { Ref } from '../utils/safe-react-types.js';
import {
	getLayoutId,
	getProjectionFunctionality,
	type MotionComponentConfig,
	type MotionComponentProps,
	useStrictMode,
} from './index.svelte.js';
import { useMotionRef } from './utils/use-motion-ref.svelte.js';
import { useVisualElement } from './utils/use-visual-element.svelte.js';

let {
	config,
	userProps,
}: {
	config: MotionComponentConfig<Instance, RenderState>;
	userProps: MotionComponentProps<Props> & { ref?: Ref<Instance> };
} = $props();

const {
	preloadedFeatures,
	createVisualElement,
	useRender: RenderComponent,
	useVisualState,
	Component,
	forwardMotionProps,
} = untrack(() => config);

// Stable across SSR and hydration, which is what `appear` needs from the
// generated `data-framer-appear-id`.
const scopeId = $props.id();

/**
 * `appear` needs a hydration-stable id on both the rendered element (so the
 * inline bootstrap can find its own animation) and in the VisualElement's
 * props (so `MotionHandoffAnimation` can look it up). Merging it in once
 * here keeps both consumers reading the same value; components without
 * `appear` keep the original props object untouched.
 */
const motionProps = $derived.by(() => {
	if (!userProps.appear || userProps[optimizedAppearDataAttribute]) return userProps;

	return {
		...userProps,
		[optimizedAppearDataAttribute]: `motion-${scopeId}`,
	};
});

const motionConfig = useMotionConfigContext();
/**
 * `LayoutGroup` is read through `getContext`, which is a component
 * initialisation API. Resolving the group id once here keeps the lookup
 * out of the derived below, so a props recompute can never re-enter the
 * context system and drop the prefix from `layoutId`.
 */
const layoutGroupId = useLayoutGroupContext()?.id;
/**
 * A plain object: the `$derived` already recomputes when the config or props
 * change, so wrapping the result in `$state` adds no reactivity. It would only
 * deep-proxy the whole props graph (`style`, `variants`, `animate`, ...) on
 * every recomputation, changing the identity of structures `VisualElement`
 * holds by reference and making user objects reactive that never asked to be.
 */
const configAndProps = $derived.by(() => ({
	...motionConfig,
	...motionProps,
	layoutId: getLayoutId(motionProps, layoutGroupId),
}));

const { isStatic } = $derived(configAndProps);

const parentContext = useMotionContext();

const treeVariants = $derived.by(useCreateMotionContext<Instance>(() => motionProps, parentContext));

// Call useVisualState once -- mirrors React's useConstant pattern.
// visualState.latestValues is taken by reference by VisualElement and mutated
// in-place during animation. Re-calling on every props change creates a new
// empty latestValues object, causing UseRender to write style="" and flash.
const visualState = useVisualState(
	() => motionProps,
	() => isStatic
);

const layoutProjection = $derived.by(() => getProjectionFunctionality(() => configAndProps));
/**
 * If we need to measure the element we load this functionality in a
 * separate component in order to gain access to pre-commit snapshots.
 */
const MeasureLayout = $derived(layoutProjection.MeasureLayout);

const visualElement = $derived.by(
	useVisualElement<Instance, RenderState>(
		Component,
		() => visualState,
		() => configAndProps,
		createVisualElement,
		() => layoutProjection.ProjectionNode,
		parentContext
	)
);

useStrictMode(() => configAndProps, preloadedFeatures);

setMotionContext({
	get visualElement() {
		return visualElement;
	},
	get initial() {
		return treeVariants.initial;
	},
	get animate() {
		return treeVariants.animate;
	},
});

const measureProps = $derived.by(() =>
	MeasureLayout
		? {
				...configAndProps,
				visualElement: visualElement ?? undefined,
			}
		: undefined
);

const ref = $derived(useMotionRef<Instance, RenderState>(visualState, visualElement, motionProps.ref));
</script>

<!-- Mount MeasureLayout before RenderComponent so its pre-commit snapshot
(`watch.pre`) runs before child `{#if}` / `{#each}` template effects inside
`RenderComponent` mutate the DOM. -->
{#if MeasureLayout && measureProps}
	<MeasureLayout {...measureProps} />
{/if}
<RenderComponent
	{Component}
	props={motionProps}
	{ref}
	{visualState}
	{isStatic}
	{forwardMotionProps}
	visualElement={visualElement ?? undefined}
/>
