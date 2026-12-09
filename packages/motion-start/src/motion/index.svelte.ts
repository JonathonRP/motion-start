/**
based on framer-motion@11.11.11,
Copyright (c) 2018 Framer B.V.
*/

import type { Component, ComponentProps, Snippet } from 'svelte';
import { useMotionConfigContext } from '../context/MotionConfigContext.svelte.js';
import type { CreateVisualElement } from '../render/types.js';
import { invariant, warning } from '../utils/errors.js';
import type { Ref } from '../utils/safe-react-types.js';
import { featureDefinitions } from './features/definitions.js';
import { loadFeatures } from './features/load-features.js';
import type { FeatureBundle, RenderComponent } from './features/types.js';
import MotionComponent from './MotionComponent.svelte';
import type { MotionProps } from './types.js';
import { motionComponentSymbol } from './utils/symbol.js';
import type { UseVisualState } from './utils/use-visual-state.svelte.js';

export interface MotionComponentConfig<Instance, RenderState = unknown> {
	preloadedFeatures?: FeatureBundle;
	createVisualElement?: CreateVisualElement<Instance>;
	useRender: RenderComponent<Instance, RenderState>;
	useVisualState: UseVisualState<Instance, RenderState>;
	Component: string | Component<ComponentProps<Component> & { children: Snippet | Component }>;
	forwardMotionProps?: boolean;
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
 * component "offline", or outside the render cycle.
 *
 * @internal
 */
export const createRendererMotionComponent = <Props extends {}, Instance, RenderState = unknown>(
	config: MotionComponentConfig<Instance, RenderState>
) => {
	config.preloadedFeatures && loadFeatures(config.preloadedFeatures);

	/**
	 * `MotionComponent` is a compiled `.svelte` module, so forwarding `(anchor, props)`
	 * into it gives every motion component its own Svelte context scope and hydration-
	 * stable `$props.id()`. Passing `props` by reference preserves Svelte's getter-
	 * backed prop reactivity.
	 */
	const BoundMotionComponent: Component<MotionComponentProps<Props> & { ref?: Ref<Instance> }> = (anchor, props) =>
		MotionComponent(anchor, {
			config,
			userProps: props ?? ({} as MotionComponentProps<Props> & { ref?: Ref<Instance> }),
		} as any);

	(BoundMotionComponent as any)[motionComponentSymbol] = config.Component;
	return BoundMotionComponent;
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
	const { strict: isStrict } = useMotionConfigContext();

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
	MeasureLayout?: Component<Record<string, any>>;
	ProjectionNode?: any;
} {
	const { drag, layout } = featureDefinitions;

	if (!drag && !layout) return {};

	const combined = { ...drag, ...layout };

	return {
		MeasureLayout: (drag?.isEnabled(props()) || layout?.isEnabled(props()) ? combined.MeasureLayout : undefined) as
			| Component<Record<string, any>>
			| undefined,
		ProjectionNode: combined.ProjectionNode,
	};
}
