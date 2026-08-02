/** 
based on framer-motion@11.11.11,
Copyright (c) 2018 Framer B.V.
*/

import { watch } from 'runed';
import type { Component, ComponentProps, Snippet } from 'svelte';
import { optimizedAppearDataAttribute } from '../animation/optimized-appear/data-id.js';
import { useLayoutGroupContext } from '../context/LayoutGroupContext.svelte.js';
import { useLazyContext } from '../context/LazyContext.js';
import { useMotionConfigContext } from '../context/MotionConfigContext.svelte.js';
import { useCreateMotionContext } from '../context/MotionContext/create.svelte.js';
import { setMotionContext, type MotionContext, useMotionContext } from '../context/MotionContext/index.js';
import type { CreateVisualElement } from '../render/types.js';
import type { VisualElement } from '../render/VisualElement.svelte.js';
import { invariant, warning } from '../utils/errors.js';
import type { Ref } from '../utils/safe-react-types.js';
import { featureDefinitions } from './features/definitions.js';
import { loadFeatures } from './features/load-features.js';
import type { FeatureBundle, RenderComponent } from './features/types.js';
import MeasureLayoutRenderer from './MeasureLayoutRenderer.svelte';
import MotionScope from './MotionScope.svelte';
import type { MotionProps } from './types.js';
import { motionComponentSymbol } from './utils/symbol.js';
import { useMotionRef } from './utils/use-motion-ref.svelte.js';
import { useVisualElement } from './utils/use-visual-element.svelte.js';
import type { UseVisualState } from './utils/use-visual-state.svelte.js';

export interface MotionComponentConfig<Instance, RenderState> {
	preloadedFeatures?: FeatureBundle;
	createVisualElement?: CreateVisualElement<Instance>;
	useRender: RenderComponent<Instance, RenderState>;
	useVisualState: UseVisualState<Instance, RenderState>;
	Component: string | Component<ComponentProps<Component> & { children: Snippet | Component }>;
}

export type MotionComponentProps<Props> = {
	[K in Exclude<keyof Props, keyof MotionProps>]?: Props[K];
} & MotionProps;

/**
 * Create a `motion` component.
 *
 * This function accepts a Component argument, which can be either a string (ie "div"
 * for `MotionDiv`), or an actual Svelte component.
 *
 * Alongside this is a config option which provides a way of rendering the provided
 * component "offline", or outside the React render cycle.
 *
 * @internal
 */
export const createRendererMotionComponent = <Props extends {}, Instance, RenderState>({
	preloadedFeatures,
	createVisualElement,
	useRender,
	useVisualState,
	Component,
}: MotionComponentConfig<Instance, RenderState>) => {
	preloadedFeatures && loadFeatures(preloadedFeatures);

	const renderMotionComponent = (
		anchor: Parameters<Component>[0],
		props: MotionComponentProps<Props> & { ref?: Ref<Instance> },
		scopeId: string
	) => {
		/**
		 * `appear` needs a hydration-stable id on both the rendered element (so the
		 * inline bootstrap can find its own animation) and in the VisualElement's
		 * props (so `MotionHandoffAnimation` can look it up). Merging it in once
		 * here keeps both consumers reading the same value; components without
		 * `appear` keep the original props object untouched.
		 */
		const motionProps = $derived.by(() => {
			if (!props.appear || props[optimizedAppearDataAttribute]) return props;

			return {
				...props,
				[optimizedAppearDataAttribute]: `motion-${scopeId}`,
			};
		});
		const motionConfig = $derived.by(useMotionConfigContext);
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

		/**
		 * The visual element lives in init-time state rather than on the object
		 * `treeVariants` derives. Writing it onto the derived's result meant every
		 * variant change rebuilt that object and dropped the visual element, so any
		 * read between the rebuild and the reassignment below saw `undefined`.
		 */
		let contextVisualElement = $state<VisualElement<Instance> | null>(null);

		const context: MotionContext<Instance> = {
			get initial() {
				return treeVariants.initial;
			},
			get animate() {
				return treeVariants.animate;
			},
			get visualElement() {
				return contextVisualElement;
			},
			set visualElement(value) {
				contextVisualElement = value ?? null;
			},
		};

		// Call useVisualState once — mirrors React's useConstant pattern.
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
		 * separate class component in order to gain access to getSnapshotBeforeUpdate.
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
				return context.initial;
			},
			get animate() {
				return context.animate;
			},
		});

		// Keep context in sync with the current visual element before commit.
		watch.pre([() => visualElement], () => {
			context.visualElement = visualElement;
		});

		let rendererInstance: Record<string, any> | null = null;

		rendererInstance = useRender(anchor, {
			get Component() {
				return Component;
			},
			get props() {
				return motionProps;
			},
			get ref() {
				return useMotionRef<Instance, RenderState>(visualState, context.visualElement, motionProps.ref);
			},
			get visualState() {
				return visualState;
			},
			get isStatic() {
				return isStatic;
			},
			get visualElement() {
				return context.visualElement ?? undefined;
			},
		});

		const measureProps = $derived.by(() => ({
			...configAndProps,
			visualElement: context.visualElement ?? undefined,
		}));

		// Let Svelte own the dynamic component branch so its lifecycle is torn
		// down when layout/drag features disappear and recreated on replacement.
		MeasureLayoutRenderer(anchor, {
			get MeasureLayout() {
				return MeasureLayout;
			},
			get measureProps() {
				return measureProps;
			},
		});

		return rendererInstance;
	};

	/**
	 * `MotionScope` is a compiled component, so initialising the motion body inside
	 * it gives every motion component its own context scope. See `MotionScope.svelte`
	 * for why that matters.
	 */
	const MotionComponent: Component<MotionComponentProps<Props> & { ref?: Ref<Instance> }> = (anchor, props) => {
		const instance: { current: Record<string, any> | null } = { current: null };

		MotionScope(anchor, {
			run: (scopeId: string) => {
				instance.current = renderMotionComponent(anchor, props, scopeId);
			},
		});

		// `run` executes synchronously during MotionScope's initialisation, so the
		// instance is always populated by the time we return it.
		return instance.current!;
	};

	(MotionComponent as any)[motionComponentSymbol] = Component;
	return MotionComponent;
};

/**
 * Prefixes `layoutId` with the enclosing `LayoutGroup` id.
 *
 * `layoutGroupId` must be resolved during component initialisation; this helper
 * is pure so it can safely run inside a `$derived`.
 */
export function getLayoutId({ layoutId }: MotionProps, layoutGroupId?: string) {
	return layoutGroupId && layoutId !== undefined ? `${layoutGroupId}-${layoutId}` : layoutId;
}

export function useStrictMode(configAndProps: () => MotionProps, preloadedFeatures?: FeatureBundle) {
	const { strict: isStrict } = useLazyContext();

	/**
	 * If we're in development mode, check to make sure we're not rendering a motion component
	 * as a child of LazyMotion, as this will break the file-size benefits of using it.
	 */
	if (process.env.NODE_ENV !== 'production' && preloadedFeatures && isStrict) {
		const strictMessage =
			'You have rendered a `motion` component within a `LazyMotion` component. This will break tree shaking. Import and render a `m` component instead.';
		configAndProps().ignoreStrict ? warning(false, strictMessage) : invariant(false, strictMessage);
	}
}

export function getProjectionFunctionality(props: () => MotionProps): {
	MeasureLayout?: any;
	ProjectionNode?: any;
} {
	const { drag, layout } = featureDefinitions;

	if (!drag && !layout) return {};

	const combined = { ...drag, ...layout };

	return {
		MeasureLayout: drag?.isEnabled(props()) || layout?.isEnabled(props()) ? combined.MeasureLayout : undefined,
		ProjectionNode: combined.ProjectionNode,
	};
}
