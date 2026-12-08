/** 
based on framer-motion@11.11.11,
Copyright (c) 2018 Framer B.V.
*/

import { frame, cancelFrame } from '../frameloop/index.js';
import type { MotionConfigContext, ReducedMotionConfig } from '../context/MotionConfigContext.svelte.js';
import { featureDefinitions } from '../motion/features/definitions.js';
import type { FeatureDefinitions } from '../motion/features/types.js';
import type { MotionProps, MotionStyle } from '../motion/types.js';
import type { Box } from '../projection/geometry/types.js';
import type { IProjectionNode } from '../projection/node/types.js';
import { prefersReducedMotion } from '../utils/reduced-motion/state.js';
import { SubscriptionManager } from '../utils/subscription-manager.js';
import { motionValue, type MotionValue } from '../value/index.js';
import { isMotionValue } from '../value/utils/is-motion-value.js';
import { transformProps } from './html/utils/transform.js';
import {
	DIRTY_FULL,
	DIRTY_SVG_PATH,
	DIRTY_TRANSFORM,
	DIRTY_TRANSFORM_ORIGIN,
	isOriginKey,
	isSVGPathKey,
} from './dom/dirty-slots.js';
import type { ResolvedValues, VisualElementEventCallbacks, VisualElementOptions } from './types.js';
import type { AnimationState } from './utils/animation-state.js';
import {
	isControllingVariants as checkIsControllingVariants,
	isVariantNode as checkIsVariantNode,
} from './utils/is-controlling-variants.js';
import { updateMotionValuesFromProps } from './utils/motion-values.js';
import { resolveVariantFromProps } from './utils/resolve-variants.js';
import { warnOnce } from '../utils/warn-once.js';
import type { PresenceContext } from '../context/PresenceContext.svelte.js';
import { visualElementStore } from './store.js';
import { KeyframeResolver } from './utils/KeyframesResolver.js';
import { isNumericalString } from '../utils/is-numerical-string.js';
import { isZeroValueString } from '../utils/is-zero-value-string.js';
import { findValueType } from './dom/value-types/find.js';
import { complex } from '../value/types/complex/index.js';
import { getAnimatableNone } from './dom/value-types/animatable-none.js';
import { createBox } from '../projection/geometry/models.js';
import { time } from '../frameloop/sync-time.js';
import type { HTMLRenderState } from './html/types.js';
import type { SVGRenderState } from './svg/types.js';

const propEventHandlers = [
	'AnimationStart',
	'AnimationComplete',
	'Update',
	'BeforeLayoutMeasure',
	'LayoutMeasure',
	'LayoutAnimationStart',
	'LayoutAnimationComplete',
] as const;

function findClosestProjectingParent(instance: unknown, layoutId?: string) {
	if (!(instance instanceof Element)) return undefined;

	let parent = instance.parentElement;
	while (parent) {
		const parentVisualElement = visualElementStore.get(parent);
		const parentOptions = parentVisualElement?.options as { allowProjection?: boolean } | undefined;
		const projection = parentOptions?.allowProjection !== false ? parentVisualElement?.projection : undefined;

		if (projection && (layoutId === undefined || projection.options.layoutId !== layoutId)) {
			return projection;
		}

		parent = parent.parentElement;
	}

	return undefined;
}

function setProjectionParent(projection: IProjectionNode<unknown>, parent: IProjectionNode<unknown> | undefined) {
	projection.parent = parent;
	projection.root = parent ? parent.root || parent : projection;
	projection.path = parent ? [...parent.path, parent] : [];
	projection.depth = parent ? parent.depth + 1 : 0;
}

function syncProjectionParentWithDom(projection: IProjectionNode<unknown>, instance: unknown) {
	/**
	 * Upstream constructs portal projection nodes without their React-tree
	 * parent, which attaches them to the document projection root. The Svelte
	 * portal fixture mounts in-place before its ref moves the DOM node, so the
	 * DOM-parent reconciliation below must not undo that explicit boundary.
	 */
	if (projection.options.visualElement?.getProps()['data-framer-portal-id']) {
		return;
	}

	const actualParent = findClosestProjectingParent(instance, projection.options.layoutId);

	if (actualParent) {
		if (projection.parent !== actualParent) {
			setProjectionParent(projection, actualParent);
		}
		return;
	}

	const currentParentInstance = projection.parent?.instance;
	const inheritedParentIsNotAncestor =
		currentParentInstance instanceof Element && instance instanceof Node && !currentParentInstance.contains(instance);

	if (inheritedParentIsNotAncestor && projection.root !== projection) {
		setProjectionParent(projection, projection.root);
	}
}

type ExtractFeature<T extends FeatureDefinitions[keyof FeatureDefinitions]> =
	T extends FeatureDefinitions[keyof FeatureDefinitions]
		? T[Exclude<keyof T, 'isEnabled' | 'MeasureLayout' | 'ProjectionNode'>]
		: never;

/**
 * A VisualElement is an imperative abstraction around UI elements such as
 * HTMLElement, SVGElement, Three.Object3D etc.
 */
export abstract class VisualElement<
	Instance extends HTMLElement | SVGElement | unknown,
	RenderState = Instance extends HTMLElement ? HTMLRenderState : Instance extends SVGElement ? SVGRenderState : unknown,
	Options extends {} = {},
> {
	/**
	 * VisualElements are arranged in trees mirroring that of the React tree.
	 * Each type of VisualElement has a unique name, to detect when we're crossing
	 * type boundaries within that tree.
	 */
	abstract type: string;

	/**
	 * An `Array.sort` compatible function that will compare two Instances and
	 * compare their respective positions within the tree.
	 */
	abstract sortInstanceNodePosition(a: Instance, b: Instance): number;

	/**
	 * Measure the viewport-relative bounding box of the Instance.
	 */
	abstract measureInstanceViewportBox(instance: Instance, props: MotionProps & Partial<MotionConfigContext>): Box;

	/**
	 * When a value has been removed from all animation props we need to
	 * pick a target to animate back to. For instance, for HTMLElements
	 * we can look in the style prop.
	 */
	abstract getBaseTargetFromProps(props: MotionProps, key: string): string | number | undefined | MotionValue;

	/**
	 * When we first animate to a value we need to animate it *from* a value.
	 * Often this have been specified via the initial prop but it might be
	 * that the value needs to be read from the Instance.
	 */
	abstract readValueFromInstance(instance: Instance, key: string, options: Options): string | number | null | undefined;

	/**
	 * Apply only the slots and keys marked dirty since the last render.
	 */
	abstract renderDirty(instance: Instance, dirtySlots: number, dirtyKeys: ReadonlySet<string>): void;

	/**
	 * Rebuild and apply all latest values (and projection styles, if active) to the Instance.
	 */
	abstract renderFull(instance: Instance): void;

	/**
	 * If the component child is provided as a motion value, handle subscriptions
	 * with the renderer-specific VisualElement.
	 */
	handleChildMotionValue?(): void;

	/**
	 * This method takes React props and returns found MotionValues. For example, HTML
	 * MotionValues will be found within the style prop, whereas for Three.js within attribute arrays.
	 *
	 * This isn't an abstract method as it needs calling in the constructor, but it is
	 * intended to be one.
	 */
	scrapeMotionValuesFromProps(
		_props: MotionProps,
		_prevProps: MotionProps,
		_visualElement: VisualElement<unknown>
	): {
		[key: string]: MotionValue | string | number;
	} {
		return {};
	}

	/**
	 * A reference to the current underlying Instance, e.g. a HTMLElement
	 * or Three.Mesh etc.
	 */
	current: Instance | null = null;

	/**
	 * A reference to the parent VisualElement (if exists).
	 */
	parent: VisualElement<unknown> | undefined | null;

	/**
	 * A set containing references to this VisualElement's children.
	 */
	children = new Set<VisualElement<unknown>>();

	/**
	 * The depth of this VisualElement within the overall VisualElement tree.
	 */
	depth: number;

	/**
	 * The current render state of this VisualElement. Defined by inherting VisualElements.
	 */
	renderState: RenderState;

	/**
	 * An object containing the latest static values for each of this VisualElement's
	 * MotionValues.
	 */
	latestValues: ResolvedValues;

	/**
	 * Bitmask of dirty composite slots (transform, transformOrigin, SVG path, full).
	 */
	protected dirtySlots = 0;

	/**
	 * Individual non-composite value keys dirtied since the last render.
	 */
	protected dirtyKeys = new Set<string>();

	/**
	 * Determine what role this visual element should take in the variant tree.
	 */
	isVariantNode = false;
	isControllingVariants = false;

	/**
	 * If this component is part of the variant tree, it should track
	 * any children that are also part of the tree. This is essentially
	 * a shadow tree to simplify logic around how to stagger over children.
	 */
	variantChildren?: Set<VisualElement<unknown>>;

	/**
	 * Decides whether this VisualElement should animate in reduced motion
	 * mode.
	 *
	 * TODO: This is currently set on every individual VisualElement but feels
	 * like it could be set globally.
	 */
	shouldReduceMotion: boolean | null = null;

	/**
	 * Normally, if a component is controlled by a parent's variants, it can
	 * rely on that ancestor to trigger animations further down the tree.
	 * However, if a component is created after its parent is mounted, the parent
	 * won't trigger that mount animation so the child needs to.
	 *
	 * TODO: This might be better replaced with a method isParentMounted
	 */
	manuallyAnimateOnMount: boolean;

	/**
	 * This can be set by AnimatePresence to force components that mount
	 * at the same time as it to mount as if they have initial={false} set.
	 */
	blockInitialAnimation: boolean;

	/**
	 * A reference to this VisualElement's projection node, used in layout animations.
	 */
	projection?: IProjectionNode<unknown>;

	/**
	 * A map of all motion values attached to this visual element. Motion
	 * values are source of truth for any given animated value. A motion
	 * value might be provided externally by the component via props.
	 */
	values = new Map<string, MotionValue>();

	/**
	 * The AnimationState, this is hydrated by the animation Feature.
	 */
	animationState?: AnimationState;

	KeyframeResolver = KeyframeResolver;

	/**
	 * The options used to create this VisualElement. The Options type is defined
	 * by the inheriting VisualElement and is passed straight through to the render functions.
	 */
	readonly options: Options;

	/**
	 * A reference to the latest props provided to the VisualElement's host React component.
	 */
	props: MotionProps;
	prevProps?: MotionProps;

	presenceContext: PresenceContext | null;
	prevPresenceContext?: PresenceContext | null;

	/**
	 * Cleanup functions for active features (hover/tap/exit etc)
	 */
	features: {
		[K in keyof FeatureDefinitions]?: InstanceType<ExtractFeature<FeatureDefinitions[K]>>;
	} = {};

	/**
	 * Feature event listeners as Svelte Attachments, keyed by unique symbol.
	 * Using symbols means multiple features can register the same event name.
	 * `$state` so UseRender's spread reacts when features populate on mount.
	 */
	listeners: Record<symbol, (el: Element) => () => void> = $state({});

	/**
	 * A map of every subscription that binds the provided or generated
	 * motion values onChange listeners to this visual element.
	 */
	private valueSubscriptions = new Map<string, VoidFunction>();

	/**
	 * A reference to the ReducedMotionConfig passed to the VisualElement's host React component.
	 */
	private reducedMotionConfig: ReducedMotionConfig | undefined;

	/**
	 * On mount, this will be hydrated with a callback to disconnect
	 * this visual element from its parent on unmount.
	 */
	private removeFromVariantTree: undefined | VoidFunction;

	/**
	 * A reference to the previously-provided motion values as returned
	 * from scrapeMotionValuesFromProps. We use the keys in here to determine
	 * if any motion values need to be removed after props are updated.
	 */
	private prevMotionValues: MotionStyle = {};

	/**
	 * When values are removed from all animation props we need to search
	 * for a fallback value to animate to. These values are tracked in baseTarget.
	 */
	private baseTarget: ResolvedValues;

	/**
	 * Create an object of the values we initially animated from (if initial prop present).
	 */
	private initialValues: ResolvedValues;

	/**
	 * An object containing a SubscriptionManager for each active event.
	 */
	private events: {
		[key: string]: SubscriptionManager<any>;
	} = {};

	/**
	 * An object containing an unsubscribe function for each prop event subscription.
	 * For example, every "Update" event can have multiple subscribers via
	 * VisualElement.on(), but only one of those can be defined via the onUpdate prop.
	 */
	private propEventSubscriptions: {
		[key: string]: VoidFunction;
	} = {};

	constructor(
		{
			parent,
			props,
			presenceContext,
			reducedMotionConfig,
			blockInitialAnimation,
			visualState,
		}: VisualElementOptions<Instance, RenderState>,
		options: Options = {} as any
	) {
		const { latestValues, renderState } = visualState;
		this.latestValues = latestValues;
		this.baseTarget = { ...latestValues };
		this.initialValues = props.initial ? { ...latestValues } : {};
		this.renderState = renderState;
		this.parent = parent;
		this.props = props;
		this.presenceContext = presenceContext;
		this.depth = parent ? parent.depth + 1 : 0;
		this.reducedMotionConfig = reducedMotionConfig;
		this.options = options;
		this.blockInitialAnimation = Boolean(blockInitialAnimation);

		this.isControllingVariants = checkIsControllingVariants(props);
		this.isVariantNode = checkIsVariantNode(props);
		if (this.isVariantNode) {
			this.variantChildren = new Set();
		}

		this.manuallyAnimateOnMount = Boolean(parent?.current);

		/**
		 * Any motion values that are provided to the element when created
		 * aren't yet bound to the element, as this would technically be impure.
		 * However, we iterate through the motion values and set them to the
		 * initial values for this component.
		 *
		 * TODO: This is impure and we should look at changing this to run on mount.
		 * Doing so will break some tests but this isn't necessarily a breaking change,
		 * more a reflection of the test.
		 */
		const { willChange, ...initialMotionValues } = this.scrapeMotionValuesFromProps(props, {}, this);

		for (const key in initialMotionValues) {
			const value = initialMotionValues[key];

			if (latestValues[key] !== undefined && isMotionValue(value)) {
				value.updateAndNotify(latestValues[key]);
			}
		}
	}

	mount(instance: Instance) {
		this.current = instance;

		visualElementStore.set(instance, this as VisualElement<unknown>);

		if (this.projection && !this.projection.instance) {
			syncProjectionParentWithDom(this.projection as IProjectionNode<unknown>, instance);
			this.projection.mount(instance);
		}

		if (this.parent && this.isVariantNode && !this.isControllingVariants) {
			this.removeFromVariantTree = this.parent.addVariantChild(this as VisualElement<unknown>);
		}

		this.values.forEach((value, key) => this.bindToMotionValue(key, value));

		// if (!hasReducedMotionListener.current) {
		// 	initPrefersReducedMotion();
		// }

		this.shouldReduceMotion =
			this.reducedMotionConfig === 'never'
				? false
				: this.reducedMotionConfig === 'always'
					? true
					: prefersReducedMotion.current;

		if (process.env.NODE_ENV !== 'production') {
			warnOnce(
				this.shouldReduceMotion !== true,
				'You have Reduced Motion enabled on your device. Animations may not appear as expected.'
			);
		}

		if (this.parent) this.parent.children.add(this as VisualElement<unknown>);
		this.update(
			// if i make this {} exit and layout animations play, but if i pass this.props they dont - why?
			// also if {} svelte doesn't clean up properly on unmount
			// while if this.props are passed they do - why? and by cleanup i mean actually unmounting and removing element from dom.
			this.props,
			this.presenceContext
		);
		this.dirtySlots = 0;
		this.dirtyKeys.clear();
	}

	unmount() {
		visualElementStore.delete(this.current);
		this.projection?.unmount();
		this.projection = undefined;
		cancelFrame(this.notifyUpdate);
		cancelFrame(this.render);
		this.dirtySlots = 0;
		this.dirtyKeys.clear();
		this.valueSubscriptions.forEach((remove) => remove());
		this.valueSubscriptions.clear();
		this.removeFromVariantTree?.();
		this.parent?.children.delete(this);

		for (const key in this.events) {
			this.events[key].clear();
		}

		for (const key in this.features) {
			const feature = this.features[key as keyof typeof this.features];
			if (feature) {
				feature.unmount();
				feature.isMounted = false;
			}
		}
		this.current = null;
	}

	private bindToMotionValue(key: string, value: MotionValue) {
		if (this.valueSubscriptions.has(key)) {
			this.valueSubscriptions.get(key)?.();
		}

		const valueIsTransform = transformProps.has(key);

		const removeOnChange = value.on('change', (latestValue: string | number) => {
			this.latestValues[key] = latestValue;
			this.markDirty(key);

			this.props.onUpdate && frame.preRender(this.notifyUpdate);

			if (valueIsTransform && this.projection) {
				this.projection.isTransformDirty = true;
			}

			this.scheduleRender();
		});

		let removeSyncCheck: VoidFunction | void;
		if (window.MotionCheckAppearSync) {
			removeSyncCheck = window.MotionCheckAppearSync(this, key, value);
		}

		this.valueSubscriptions.set(key, () => {
			removeOnChange();
			if (removeSyncCheck) removeSyncCheck();
			if (value.owner) value.stop();
		});
	}

	sortNodePosition(other: VisualElement<Instance>) {
		/**
		 * If these nodes aren't even of the same type we can't compare their depth.
		 */
		if (!this.current || !this.sortInstanceNodePosition || this.type !== other.type) {
			return 0;
		}

		return this.sortInstanceNodePosition(this.current as Instance, other.current as Instance);
	}

	notifyUpdate = () => this.notify('Update', this.latestValues);

	updateFeatures() {
		let key: keyof typeof featureDefinitions = 'animation';

		for (key in featureDefinitions) {
			const featureDefinition = featureDefinitions[key];

			if (!featureDefinition) continue;

			const { isEnabled, Feature: FeatureConstructor } = featureDefinition;

			if (!this.features[key] && FeatureConstructor && isEnabled(this.props)) {
				this.features[key] = new FeatureConstructor(this as VisualElement<HTMLElement>) as any;
			}

			if (this.features[key]) {
				const feature = this.features[key]!;

				if (feature.isMounted) {
					feature.update();
				} else {
					feature.mount();
					feature.isMounted = true;
				}
			}
		}
	}

	protected markDirty(key: string) {
		if (key === 'transform' || transformProps.has(key)) {
			this.dirtySlots |= DIRTY_TRANSFORM;
		} else if (key === 'transformOrigin' || isOriginKey(key)) {
			this.dirtySlots |= DIRTY_TRANSFORM_ORIGIN;
		} else if (isSVGPathKey(key)) {
			this.dirtySlots |= DIRTY_SVG_PATH;
		} else {
			this.dirtyKeys.add(key);
		}
	}

	protected isProjectionDriven(): boolean {
		const p = this.projection;
		if (!p) return false;
		const opts = p.options;
		return Boolean(
			opts.layout ||
				opts.layoutId !== undefined ||
				opts.alwaysMeasureLayout ||
				opts.layoutRoot ||
				p.hasProjected ||
				p.projectionDelta ||
				p.needsReset ||
				!p.isVisible
		);
	}

	render = () => {
		if (!this.current) return;
		const slots = this.dirtySlots;
		this.dirtySlots = 0;

		if (this.isProjectionDriven() || (slots & DIRTY_FULL) !== 0 || (slots === 0 && this.dirtyKeys.size === 0)) {
			this.dirtyKeys.clear();
			this.renderFull(this.current);
		} else {
			this.renderDirty(this.current, slots, this.dirtyKeys);
			this.dirtyKeys.clear();
		}
	};

	private renderScheduledAt = 0.0;
	scheduleRender = () => {
		const now = time.now();
		if (this.renderScheduledAt < now) {
			this.renderScheduledAt = now;
			frame.render(this.render, false, true);
		}
	};

	scheduleFullRender = () => {
		this.dirtySlots |= DIRTY_FULL;
		this.scheduleRender();
	};

	/**
	 * Measure the current viewport box with or without transforms.
	 * Only measures axis-aligned boxes, rotate and skew must be manually
	 * removed with a re-render to work.
	 */
	measureViewportBox() {
		return this.current ? this.measureInstanceViewportBox(this.current, this.props) : createBox();
	}

	getStaticValue(key: string) {
		return this.latestValues[key];
	}

	setStaticValue(key: string, value: string | number) {
		this.latestValues[key] = value;
		this.markDirty(key);
	}

	/**
	 * Update the provided props. Ensure any newly-added motion values are
	 * added to our map, old ones removed, and listeners updated.
	 */
	update(props: MotionProps, presenceContext: PresenceContext | null) {
		if (props.transformTemplate || this.props.transformTemplate) {
			this.dirtySlots |= DIRTY_TRANSFORM;
			this.scheduleRender();
		}

		this.prevProps = this.props;
		this.props = props;
		this.prevPresenceContext = this.presenceContext;
		this.presenceContext = presenceContext;

		/**
		 * Update prop event handlers ie onAnimationStart, onAnimationComplete
		 */
		for (let i = 0; i < propEventHandlers.length; i++) {
			const key = propEventHandlers[i];
			if (this.propEventSubscriptions[key]) {
				this.propEventSubscriptions[key]();
				delete this.propEventSubscriptions[key];
			}

			const listenerName = `on${key}` as keyof typeof props;
			const listener = props[listenerName];
			if (listener) {
				this.propEventSubscriptions[key] = this.on(key as any, listener);
			}
		}

		this.prevMotionValues = updateMotionValuesFromProps(
			this as VisualElement<unknown>,
			this.scrapeMotionValuesFromProps(props, this.prevProps!, this as VisualElement<unknown>),
			this.prevMotionValues
		);

		if (this.handleChildMotionValue) {
			this.handleChildMotionValue();
		}

		// this.#update?.();
	}

	getProps() {
		return this.props;
	}

	/**
	 * Returns the variant definition with a given name.
	 */
	getVariant(name: string) {
		return this.props.variants ? this.props.variants[name] : undefined;
	}

	/**
	 * Returns the defined default transition on this component.
	 */
	getDefaultTransition() {
		return this.props.transition;
	}

	getTransformPagePoint() {
		return (this.props as any).transformPagePoint;
	}

	getClosestVariantNode(): VisualElement<unknown> | undefined {
		return this.isVariantNode
			? (this as VisualElement<unknown>)
			: this.parent
				? this.parent.getClosestVariantNode()
				: undefined;
	}

	/**
	 * Add a child visual element to our set of children.
	 */
	addVariantChild(child: VisualElement<unknown>) {
		const closestVariantNode = this.getClosestVariantNode();
		if (closestVariantNode) {
			closestVariantNode.variantChildren?.add(child);
			return () => closestVariantNode.variantChildren?.delete(child);
		}
	}

	/**
	 * Add a motion value and bind it to this visual element.
	 */
	addValue(key: string, value: MotionValue) {
		// Remove existing value if it exists
		const existingValue = this.values.get(key);

		if (value !== existingValue) {
			if (existingValue) this.removeValue(key);
			this.bindToMotionValue(key, value);
			this.values.set(key, value);
			const latest = value.get();
			this.latestValues[key] = latest;
			if (latest !== undefined) {
				this.markDirty(key);
			}
		}
	}

	/**
	 * Remove a motion value and unbind any active subscriptions.
	 */
	removeValue(key: string) {
		this.values.delete(key);
		const unsubscribe = this.valueSubscriptions.get(key);
		if (unsubscribe) {
			unsubscribe();
			this.valueSubscriptions.delete(key);
		}
		delete this.latestValues[key];
		this.markDirty(key);
	}

	/**
	 * Check whether we have a motion value for this key
	 */
	hasValue(key: string) {
		return this.values.has(key);
	}

	/**
	 * Get a motion value for this key. If called with a default
	 * value, we'll create one if none exists.
	 */
	getValue(key: string): MotionValue | undefined;
	getValue(key: string, defaultValue: string | number | null): MotionValue;
	getValue(key: string, defaultValue?: string | number | null): MotionValue | undefined {
		if (this.props.values?.[key]) {
			return this.props.values[key];
		}

		let value = this.values.get(key);

		if (value === undefined && defaultValue !== undefined) {
			value = motionValue(defaultValue === null ? undefined : defaultValue, { owner: this });
			this.addValue(key, value);
		}

		return value;
	}

	/**
	 * If we're trying to animate to a previously unencountered value,
	 * we need to check for it in our state and as a last resort read it
	 * directly from the instance (which might have performance implications).
	 */
	readValue(key: string, target?: string | number | null) {
		let value =
			this.latestValues[key] !== undefined || !this.current
				? this.latestValues[key]
				: (this.getBaseTargetFromProps(this.props, key) ?? this.readValueFromInstance(this.current, key, this.options));

		if (value !== undefined && value !== null) {
			if (typeof value === 'string' && (isNumericalString(value) || isZeroValueString(value))) {
				// If this is a number read as a string, ie "0" or "200", convert it to a number
				value = Number.parseFloat(value);
			} else if (!findValueType(value) && complex.test(target)) {
				value = getAnimatableNone(key, target as string);
			}

			this.setBaseTarget(key, isMotionValue(value) ? value.get() : value);
		}

		return isMotionValue(value) ? value.get() : value;
	}

	/**
	 * Set the base target to later animate back to. This is currently
	 * only hydrated on creation and when we first read a value.
	 */
	setBaseTarget(key: string, value: string | number) {
		this.baseTarget[key] = value;
	}

	/**
	 * Find the base target for a value thats been removed from all animation
	 * props.
	 */
	getBaseTarget(key: string): ResolvedValues[string] | undefined | null {
		const { initial } = this.props;

		let valueFromInitial: ResolvedValues[string] | undefined | null;

		if (typeof initial === 'string' || typeof initial === 'object') {
			const variant = resolveVariantFromProps(this.props, initial as any, this.presenceContext?.custom);
			if (variant) {
				valueFromInitial = variant[key as keyof typeof variant] as string;
			}
		}

		/**
		 * If this value still exists in the current initial variant, read that.
		 */
		if (initial && valueFromInitial !== undefined) {
			return valueFromInitial;
		}

		/**
		 * Alternatively, if this VisualElement config has defined a getBaseTarget
		 * so we can read the value from an alternative source, try that.
		 */
		const target = this.getBaseTargetFromProps(this.props, key);
		if (target !== undefined && !isMotionValue(target)) return target;

		/**
		 * If the value was initially defined on initial, but it doesn't any more,
		 * return undefined. Otherwise return the value as initially read from the DOM.
		 */
		return this.initialValues[key] !== undefined && valueFromInitial === undefined ? undefined : this.baseTarget[key];
	}

	on<EventName extends keyof VisualElementEventCallbacks>(
		eventName: EventName,
		callback: VisualElementEventCallbacks[EventName]
	) {
		if (!this.events[eventName]) {
			this.events[eventName] = new SubscriptionManager();
		}

		return this.events[eventName].add(callback);
	}

	notify<EventName extends keyof VisualElementEventCallbacks>(eventName: EventName, ...args: any) {
		if (this.events[eventName]) {
			this.events[eventName].notify(...args);
		}
	}
}
