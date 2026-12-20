import { tick, untrack } from 'svelte';
import { type Attachment, createAttachmentKey } from 'svelte/attachments';
import type { TransitionConfig } from 'svelte/transition';
import { type LayoutGroupContext, useLayoutGroupContext } from '../../context/LayoutGroupContext.svelte.js';
import {
	defaultMotionConfig,
	type MotionConfigContext,
	type MotionConfigContextType,
	useMotionConfigContext,
} from '../../context/MotionConfigContext.svelte.js';
import { type MotionContext, useMotionContext } from '../../context/MotionContext/index.js';
import { type MotionOutroContext, useMotionOutroContext } from '../../context/OutroContext.svelte.js';
import { type PresenceContext, usePresenceContext } from '../../context/PresenceContext.svelte.js';
import { microtask } from '../../frameloop/microtask.js';
import { featureDefinitions } from '../../motion/features/definitions.js';
import { loadFeatures } from '../../motion/features/load-features.js';
import type { FeatureBundle } from '../../motion/features/types.js';
import { getLayoutId } from '../../motion/index.svelte.js';
import type { MotionProps } from '../../motion/types.js';
import { makeLatestValues, type VisualState } from '../../motion/utils/use-visual-state.svelte.js';
import { globalProjectionState } from '../../projection/node/state.js';
import type { IProjectionNode } from '../../projection/node/types.js';
import { correctBorderRadius } from '../../projection/styles/scale-border-radius.js';
import { correctBoxShadow } from '../../projection/styles/scale-box-shadow.js';
import { addScaleCorrector } from '../../projection/styles/scale-correction.js';
import { isBrowser } from '../../utils/is-browser.js';
import { isRefObject } from '../../utils/is-ref-object.js';
import { noop } from '../../utils/noop.js';
import type { Ref } from '../../utils/safe-react-types.js';
import { isMotionValue } from '../../value/utils/is-motion-value.js';
import { useHTMLProps } from '../html/use-props.svelte.js';
import { scrapeMotionValuesFromProps as scrapeHTMLMotionValues } from '../html/utils/scrape-motion-values.svelte.js';
import { visualElementStore } from '../store.js';
import { useSvgProps } from '../svg/use-props.svelte.js';
import { camelCaseAttributes } from '../svg/utils/camel-case-attrs.js';
import { scrapeMotionValuesFromProps as scrapeSVGMotionValues } from '../svg/utils/scrape-motion-values.svelte.js';
import type { CreateVisualElement, ResolvedValues, ScrapeMotionValuesFromProps } from '../types.js';
import { syncProjectionParentWithDom, type VisualElement } from '../VisualElement.svelte.js';
import { createDomVisualElement } from './create-visual-element.js';
import { domMax } from './features-max.js';
import { flushPendingMotionExitLayout, motionEnterIntro, motionExitOutro } from './motion-outro.js';
import { camelToDash } from './utils/camel-to-dash.js';
import { isSVGComponent } from './utils/is-svg-component.js';
import { isCustomStyleProperty, serializeServerStyle } from './utils/serialize-server-style.js';

export interface MotionAttachmentOptions extends MotionProps {
	/**
	 * Optional element tag hint used during SSR to distinguish SVG elements
	 * (e.g. `'svg'`, `'circle'`, `'path'`) from HTML elements.
	 * On the client, the attached DOM element's tag is detected automatically.
	 */
	as?: string;
	/**
	 * Optional feature bundle to load for this attachment. Defaults to `domMax`.
	 */
	features?: FeatureBundle;
	/**
	 * Optional ref callback or ref object receiving the mounted DOM element.
	 */
	ref?: Ref<HTMLElement | SVGElement>;
}

export type MotionAttachmentInput = MotionAttachmentOptions | (() => MotionAttachmentOptions);

export type MotionSpreadProps = {
	style?: string;
	draggable?: boolean;
	tabindex?: number;
} & Record<symbol, Attachment<HTMLElement | SVGElement>>;

export interface MotionPresetOptions {
	features?: FeatureBundle;
}

export interface MotionPreset {
	(overrides?: MotionAttachmentInput): Attachment<HTMLElement | SVGElement>;
	attach: (overrides?: MotionAttachmentInput) => Attachment<HTMLElement | SVGElement>;
	props: (overrides?: MotionAttachmentInput) => MotionSpreadProps;
}

export interface MotionExitOptions {
	custom?: unknown;
	mode?: 'sync' | 'popLayout' | 'wait';
	presenceAffectsLayout?: boolean;
	onExitComplete?: () => void;
	context?: MotionOutroContext | null;
	visualElement?: VisualElement<HTMLElement | SVGElement | unknown>;
}

interface AmbientMotionContext {
	motionConfig: MotionConfigContext;
	layoutGroup: LayoutGroupContext | null;
	presenceContext: PresenceContext | null;
	outroContext: MotionOutroContext | null;
	motionContext: MotionContext;
}

type UseHtmlPropsInput = ReturnType<Parameters<typeof useHTMLProps>[0]>;

const defaultScaleCorrectors = {
	borderRadius: {
		...correctBorderRadius,
		applyTo: ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomLeftRadius', 'borderBottomRightRadius'],
	},
	borderTopLeftRadius: correctBorderRadius,
	borderTopRightRadius: correctBorderRadius,
	borderBottomLeftRadius: correctBorderRadius,
	borderBottomRightRadius: correctBorderRadius,
	boxShadow: correctBoxShadow,
};

let scaleCorrectorsRegistered = false;
const loadedFeatureBundles = new WeakSet<FeatureBundle>();
const attachedStates = new WeakMap<Element, AttachedMotionState>();
const attachedOutroContexts = new WeakMap<Element, MotionOutroContext>();
const motionPropsAttachmentKey = createAttachmentKey();

function ensureFeaturesLoaded(bundle?: FeatureBundle): FeatureBundle {
	const resolvedBundle = bundle ?? domMax;
	if (!loadedFeatureBundles.has(resolvedBundle)) {
		loadFeatures(resolvedBundle);
		loadedFeatureBundles.add(resolvedBundle);
	}
	return resolvedBundle;
}

function readAmbientContext(): AmbientMotionContext {
	let motionConfig: MotionConfigContextType | MotionConfigContext = defaultMotionConfig;
	try {
		motionConfig = useMotionConfigContext();
	} catch {
		motionConfig = defaultMotionConfig;
	}

	let layoutGroup: LayoutGroupContext | null = null;
	try {
		layoutGroup = useLayoutGroupContext();
	} catch {
		layoutGroup = null;
	}

	const presenceContext = usePresenceContext();
	const outroContext = useMotionOutroContext();
	const motionContext = useMotionContext();

	return {
		motionConfig,
		layoutGroup,
		presenceContext,
		outroContext,
		motionContext,
	};
}

function mergeAmbientContext(preferred: AmbientMotionContext, fallback: AmbientMotionContext): AmbientMotionContext {
	return {
		motionConfig: preferred.motionConfig !== defaultMotionConfig ? preferred.motionConfig : fallback.motionConfig,
		layoutGroup: preferred.layoutGroup ?? fallback.layoutGroup,
		presenceContext: preferred.presenceContext ?? fallback.presenceContext,
		outroContext: preferred.outroContext ?? fallback.outroContext,
		motionContext:
			preferred.motionContext.visualElement ||
			preferred.motionContext.initial !== undefined ||
			preferred.motionContext.animate !== undefined
				? preferred.motionContext
				: fallback.motionContext,
	};
}

function stripAttachmentOnlyOptions(options: MotionAttachmentOptions): MotionProps {
	const { as: _as, features: _features, ref: _ref, ...motionOnly } = options;
	return motionOnly;
}

function resolveEffectiveProps(options: MotionAttachmentOptions, ambient: AmbientMotionContext): MotionProps {
	const motionOnly = stripAttachmentOnlyOptions(options);
	const config = ambient.motionConfig;
	return {
		...config,
		...motionOnly,
		layoutId: getLayoutId(motionOnly, ambient.layoutGroup?.id),
	};
}

function isPlainStyleObject(value: unknown): value is Record<string, unknown> {
	return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeSvgAttrName(key: string): string {
	if (key === 'attrX') return 'x';
	if (key === 'attrY') return 'y';
	if (key === 'attrScale') return 'scale';
	return camelCaseAttributes.has(key) ? key : camelToDash(key);
}

function areValuesEqual(a: unknown, b: unknown, depth = 2): boolean {
	if (Object.is(a, b)) return true;
	if (depth <= 0 || !a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
	if (Array.isArray(a) || Array.isArray(b)) {
		if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
		return a.every((item, index) => areValuesEqual(item, b[index], depth - 1));
	}
	if (Object.getPrototypeOf(a) !== Object.prototype || Object.getPrototypeOf(b) !== Object.prototype) {
		return false;
	}
	const aKeys = Object.keys(a as Record<string, unknown>);
	const bKeys = Object.keys(b as Record<string, unknown>);
	if (aKeys.length !== bKeys.length) return false;
	return aKeys.every(
		(key) =>
			Object.hasOwn(b, key) &&
			areValuesEqual((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key], depth - 1)
	);
}

function hasProjectionEnabled(props: MotionProps): boolean {
	return Boolean(
		props.layout || props.layoutId || props.drag || (props.dragConstraints && isRefObject(props.dragConstraints))
	);
}

function mergeMotionOptions(
	defaults: MotionAttachmentOptions,
	overrides: MotionAttachmentOptions | undefined,
	presetFeatures?: FeatureBundle
): MotionAttachmentOptions {
	if (!overrides) {
		return presetFeatures && !defaults.features ? { ...defaults, features: presetFeatures } : { ...defaults };
	}

	const merged: MotionAttachmentOptions = {
		...defaults,
		...overrides,
	};

	if (isPlainStyleObject(defaults.style) && isPlainStyleObject(overrides.style)) {
		merged.style = {
			...defaults.style,
			...overrides.style,
		} as MotionProps['style'];
	}

	if (!merged.features && presetFeatures) {
		merged.features = presetFeatures;
	}

	return merged;
}

function findParentVisualElement(node: Element): VisualElement<unknown> | undefined {
	let current = node.parentElement;
	while (current) {
		const found = visualElementStore.get(current);
		if (found) return found;
		current = current.parentElement;
	}
	return undefined;
}

function getClosestProjectingNode(
	visualElement: VisualElement<unknown, unknown, { allowProjection?: boolean }> | null | undefined,
	layoutId?: string
): IProjectionNode<unknown> | undefined {
	if (!visualElement) return undefined;

	const projection = visualElement.options.allowProjection !== false ? visualElement.projection : undefined;
	return projection && (layoutId === undefined || projection.options.layoutId !== layoutId)
		? projection
		: getClosestProjectingNode(visualElement.parent, layoutId);
}

function setExternalRef(ref: Ref<HTMLElement | SVGElement> | undefined, value: HTMLElement | SVGElement | null) {
	if (!ref) return;
	if (typeof ref === 'function') {
		ref(value);
	} else if (isRefObject<HTMLElement | SVGElement | null>(ref)) {
		ref.current = value;
	}
}

class AttachedMotionState {
	readonly node: HTMLElement | SVGElement;
	readonly isSvg: boolean;
	readonly tagName: string;

	visualElement: VisualElement<HTMLElement | SVGElement>;
	visualState: VisualState<HTMLElement | SVGElement>;

	private ambient: AmbientMotionContext;
	private currentOptions: MotionAttachmentOptions;
	private currentProps: MotionProps;
	private managedStyleKeys = new Set<string>();
	private activeListeners = new Map<symbol, { fn: (el: Element) => () => void; cleanup: () => void }>();
	private stopEffects: (() => void) | null = null;
	private hasStartedAnimation = false;
	private pendingDestroy = false;
	private teardownToken = 0;
	private isDestroyed = false;
	private prevLayoutDependency: unknown;
	private prevDraggableAttr: string | null | undefined;
	private prevTabIndexAttr: string | null | undefined;
	private managedDraggable = false;
	private managedTabIndex = false;

	constructor(node: HTMLElement | SVGElement, options: MotionAttachmentOptions, ambient: AmbientMotionContext) {
		this.node = node;
		this.isSvg = typeof SVGElement !== 'undefined' && node instanceof SVGElement;
		this.tagName = options.as ?? (this.isSvg ? node.localName : node.tagName.toLowerCase());
		this.ambient = ambient;
		this.currentOptions = options;
		this.currentProps = resolveEffectiveProps(options, ambient);
		this.prevLayoutDependency = this.currentProps.layoutDependency ?? this.currentProps.custom;

		const bundle = ensureFeaturesLoaded(options.features);
		const renderer: CreateVisualElement<HTMLElement | SVGElement> =
			bundle.renderer ?? ambient.motionConfig.renderer ?? createDomVisualElement;

		const scraper: ScrapeMotionValuesFromProps = this.isSvg
			? (scrapeSVGMotionValues as ScrapeMotionValuesFromProps)
			: scrapeHTMLMotionValues;

		const latestValues = makeLatestValues(this.currentProps, ambient.motionContext, ambient.presenceContext, scraper);
		this.visualState = { latestValues };

		this.applyInitialDomState(this.currentProps, latestValues);

		const parent =
			(ambient.motionContext.visualElement as VisualElement<unknown> | null | undefined) ??
			findParentVisualElement(node);
		const presenceSnapshot = ambient.presenceContext ? { ...ambient.presenceContext } : null;

		this.visualElement = renderer(this.tagName, {
			visualState: this.visualState,
			parent: parent as VisualElement<HTMLElement | SVGElement> | undefined,
			props: this.currentProps,
			presenceContext: presenceSnapshot,
			blockInitialAnimation: ambient.presenceContext ? ambient.presenceContext.initial === false : false,
			reducedMotionConfig: ambient.motionConfig.reducedMotion,
		});

		this.ensureProjectionNode(this.currentProps);

		if (ambient.outroContext) {
			attachedOutroContexts.set(node, ambient.outroContext);
		}

		if (typeof window !== 'undefined') {
			window.MotionIsMounted = true;
		}

		untrack(() => {
			this.visualElement.mount(node);
		});

		setExternalRef(options.ref, node);

		this.stopEffects = $effect.root(() => {
			$effect(() => {
				this.syncListeners();
			});
			return () => {
				this.clearListeners();
			};
		});

		this.visualElement.updateFeatures();
		this.syncListeners();
		microtask.render(this.visualElement.render);

		if (this.visualElement.projection) {
			this.initializeMountedProjection(this.visualElement.projection);
		}

		this.scheduleAnimateChanges();
	}

	private initializeMountedProjection(projection: IProjectionNode<unknown>) {
		if (!projection.instance && this.visualElement.current) {
			syncProjectionParentWithDom(projection, this.node);
			projection.mount(this.node);
		}
		if (this.ambient.layoutGroup?.group) {
			this.ambient.layoutGroup.group.add(projection);
		}
		if (projection.options.layout || projection.options.layoutId) {
			projection.isLayoutDirty = true;
			if (!projection.root?.isUpdating) {
				projection.root?.startUpdate();
			}
		}
		globalProjectionState.hasEverUpdated = true;
		tick().then(() => {
			if (!this.isDestroyed && this.visualElement.projection === projection) {
				projection.root?.didUpdate();
			}
		});
	}

	private applyInitialDomState(props: MotionProps, latestValues: ResolvedValues) {
		if (this.isSvg) {
			const visualProps = useSvgProps(
				() => props,
				() => latestValues,
				Boolean(this.ambient.motionConfig.isStatic),
				this.tagName
			)();
			const { style, ...attrs } = visualProps as Record<string, unknown>;
			for (const [key, value] of Object.entries(attrs)) {
				if (value != null) {
					this.node.setAttribute(normalizeSvgAttrName(key), String(value));
				}
			}
			this.applyStyleObject(style, true);
			return;
		}

		const htmlProps = useHTMLProps(
			() => props as UseHtmlPropsInput,
			() => latestValues
		)();
		this.syncHtmlAttributes(htmlProps.draggable, htmlProps.tabIndex);
		this.applyStyleObject(htmlProps.style, true);
	}

	private syncHtmlAttributes(draggable: boolean | undefined, tabIndex: number | undefined) {
		if (this.isSvg) return;

		if (draggable !== undefined) {
			if (!this.managedDraggable) {
				this.prevDraggableAttr = this.node.getAttribute('draggable');
				this.managedDraggable = true;
			}
			(this.node as HTMLElement).draggable = draggable;
		} else if (this.managedDraggable) {
			if (this.prevDraggableAttr === null || this.prevDraggableAttr === undefined) {
				this.node.removeAttribute('draggable');
			} else {
				this.node.setAttribute('draggable', this.prevDraggableAttr);
			}
			this.managedDraggable = false;
		}

		if (tabIndex !== undefined) {
			if (this.managedTabIndex || !this.node.hasAttribute('tabindex')) {
				if (!this.managedTabIndex) {
					this.prevTabIndexAttr = this.node.getAttribute('tabindex');
					this.managedTabIndex = true;
				}
				(this.node as HTMLElement).tabIndex = tabIndex;
			}
		} else if (this.managedTabIndex) {
			if (this.prevTabIndexAttr === null || this.prevTabIndexAttr === undefined) {
				this.node.removeAttribute('tabindex');
			} else {
				this.node.setAttribute('tabindex', this.prevTabIndexAttr);
			}
			this.managedTabIndex = false;
		}
	}

	private applyStyleObject(styleValue: unknown, includeInitialValues: boolean) {
		if (this.visualElement?.presenceContext?.isPresent === false) return;

		const elementStyle = this.node.style as CSSStyleDeclaration & Record<string, string | number>;
		const style = isPlainStyleObject(styleValue) ? styleValue : {};
		const entries = Object.entries(style).filter(([key, value]) => {
			if (value == null || isMotionValue(value)) return false;
			if (!includeInitialValues && this.visualElement?.values.has(key)) return false;
			return true;
		});
		const nextKeys = new Set(entries.map(([key]) => key));

		for (const key of this.managedStyleKeys) {
			if (!nextKeys.has(key) && !this.visualElement?.values.has(key)) {
				if (isCustomStyleProperty(key)) {
					elementStyle.removeProperty(key);
				} else {
					elementStyle[key] = '';
				}
			}
		}

		for (const [key, value] of entries) {
			if (isCustomStyleProperty(key)) {
				elementStyle.setProperty(key, String(value));
			} else {
				elementStyle[key] = value as string | number;
			}
		}

		this.managedStyleKeys = nextKeys;
	}

	private ensureProjectionNode(props: MotionProps): boolean {
		const { layoutId, layout, drag, dragConstraints, layoutScroll, layoutRoot } = props;
		const needsProjection = hasProjectionEnabled(props);
		if (!needsProjection && !this.visualElement.projection) return false;

		let created = false;
		if (!this.visualElement.projection) {
			const ProjectionNode = featureDefinitions.layout?.ProjectionNode ?? featureDefinitions.drag?.ProjectionNode;
			if (!ProjectionNode) return false;

			if (!scaleCorrectorsRegistered) {
				addScaleCorrector(defaultScaleCorrectors);
				scaleCorrectorsRegistered = true;
			}

			const ProjectionNodeCtor = ProjectionNode as new (
				latestValues: ResolvedValues,
				parent?: IProjectionNode<unknown>
			) => IProjectionNode<unknown>;
			const projection = new ProjectionNodeCtor(
				this.visualElement.latestValues,
				props['data-framer-portal-id'] ? undefined : getClosestProjectingNode(this.visualElement.parent, layoutId)
			);
			this.visualElement.projection = projection;
			created = true;
		}

		this.visualElement.projection.setOptions({
			layoutId,
			layout,
			alwaysMeasureLayout: Boolean(drag) || (dragConstraints && isRefObject(dragConstraints)),
			visualElement: this.visualElement,
			animationType: typeof layout === 'string' ? (layout as 'size' | 'position' | 'both' | 'preserve-aspect') : 'both',
			layoutScroll,
			layoutRoot,
		});

		return created;
	}

	private syncListeners() {
		const listeners = this.visualElement.listeners;
		const activeKeys = new Set(Object.getOwnPropertySymbols(listeners));

		for (const [key, entry] of this.activeListeners) {
			if (!activeKeys.has(key) || listeners[key] !== entry.fn) {
				entry.cleanup();
				this.activeListeners.delete(key);
			}
		}

		for (const key of activeKeys) {
			if (!this.activeListeners.has(key)) {
				const fn = listeners[key];
				const cleanup = untrack(() => fn(this.node));
				this.activeListeners.set(key, { fn, cleanup });
			}
		}
	}

	private clearListeners() {
		for (const entry of this.activeListeners.values()) {
			entry.cleanup();
		}
		this.activeListeners.clear();
	}

	private scheduleAnimateChanges() {
		const element = this.visualElement;
		const outroContext = this.ambient.outroContext;

		tick().then(async () => {
			if (this.isDestroyed || this.visualElement !== element) return;
			if (!this.hasStartedAnimation && outroContext?.mode === 'wait') {
				await tick();
				await outroContext.waitForExit();
				if (this.isDestroyed || this.visualElement !== element) return;
			}
			this.hasStartedAnimation = true;
			element.animationState?.animateChanges();
		});
	}

	update(nextOptions: MotionAttachmentOptions, nextAmbient: AmbientMotionContext) {
		if (this.isDestroyed) return;

		if (nextOptions.features && nextOptions.features !== this.currentOptions.features) {
			ensureFeaturesLoaded(nextOptions.features);
		}

		if (nextOptions.ref !== this.currentOptions.ref) {
			setExternalRef(this.currentOptions.ref, null);
			setExternalRef(nextOptions.ref, this.node);
		}

		this.ambient = mergeAmbientContext(nextAmbient, this.ambient);
		if (this.ambient.outroContext) {
			attachedOutroContexts.set(this.node, this.ambient.outroContext);
		}

		const nextProps = resolveEffectiveProps(nextOptions, this.ambient);
		const projection = this.visualElement.projection;
		const nextLayoutDependency = nextProps.layoutDependency ?? nextProps.custom;
		const shouldSnapshotLayout =
			Boolean(projection) &&
			hasProjectionEnabled(nextProps) &&
			(nextProps.layoutDependency === undefined || nextLayoutDependency !== this.prevLayoutDependency);

		if (shouldSnapshotLayout && projection) {
			projection.willUpdate();
		}

		const prevHasLayout = Boolean(this.currentProps.layout || this.currentProps.layoutId);
		const nextHasLayout = Boolean(nextProps.layout || nextProps.layoutId);

		this.prevLayoutDependency = nextLayoutDependency;
		this.currentOptions = nextOptions;
		this.currentProps = nextProps;

		if (!this.isSvg) {
			const htmlProps = useHTMLProps(
				() => nextProps as UseHtmlPropsInput,
				() => ({})
			)();
			this.syncHtmlAttributes(htmlProps.draggable, htmlProps.tabIndex);
			this.applyStyleObject(htmlProps.style, false);
		} else {
			this.applyStyleObject(nextProps.style, false);
		}

		const presenceSnapshot = this.ambient.presenceContext ? { ...this.ambient.presenceContext } : null;
		this.visualElement.update(nextProps, presenceSnapshot);
		const createdProjection = this.ensureProjectionNode(nextProps);
		if (this.visualElement.projection && (createdProjection || (!prevHasLayout && nextHasLayout))) {
			this.initializeMountedProjection(this.visualElement.projection);
		}
		this.visualElement.updateFeatures();
		this.syncListeners();
		microtask.render(this.visualElement.render);
		this.scheduleAnimateChanges();

		if (shouldSnapshotLayout && projection) {
			tick().then(() => {
				if (!this.isDestroyed && this.visualElement.projection === projection) {
					projection.root?.didUpdate();
				}
			});
		}
	}

	cancelPendingDestroy() {
		this.pendingDestroy = false;
		this.teardownToken += 1;
	}

	scheduleDestroy() {
		if (this.isDestroyed) return;
		this.pendingDestroy = true;
		const token = ++this.teardownToken;

		queueMicrotask(() => {
			if (!this.pendingDestroy || this.teardownToken !== token || this.isDestroyed) return;
			this.destroy();
		});
	}

	destroy() {
		if (this.isDestroyed) return;
		this.isDestroyed = true;
		this.pendingDestroy = false;

		this.stopEffects?.();
		this.stopEffects = null;
		this.clearListeners();

		const projection = this.visualElement.projection;
		if (projection) {
			this.ambient.layoutGroup?.group?.remove(projection);
		}

		flushPendingMotionExitLayout(this.node);

		untrack(() => {
			this.visualElement.unmount();
		});

		if (this.node.isConnected && this.visualElement.presenceContext?.isPresent !== false) {
			this.syncHtmlAttributes(undefined, undefined);
		}

		setExternalRef(this.currentOptions.ref, null);
		attachedOutroContexts.delete(this.node);

		if (attachedStates.get(this.node) === this) {
			attachedStates.delete(this.node);
		}
	}
}

function createMotionAttachment(
	input: MotionAttachmentInput | undefined,
	capturedAmbient: AmbientMotionContext
): Attachment<HTMLElement | SVGElement> {
	return (node) => {
		const readOptions = () => (typeof input === 'function' ? input() : (input ?? {}));
		const initialOptions = untrack(readOptions);
		const ambient = mergeAmbientContext(capturedAmbient, readAmbientContext());

		let state = attachedStates.get(node);
		if (state) {
			state.cancelPendingDestroy();
			state.update(initialOptions, ambient);
		} else {
			state = new AttachedMotionState(node, initialOptions, ambient);
			attachedStates.set(node, state);
		}

		if (typeof input === 'function') {
			let isFirstRun = true;
			$effect(() => {
				const nextOptions = input();
				if (isFirstRun) {
					isFirstRun = false;
					if (areValuesEqual(initialOptions, nextOptions)) {
						return;
					}
				}
				untrack(() => {
					state.update(nextOptions, ambient);
				});
			});
		}

		const currentState = state;
		return () => {
			currentState.scheduleDestroy();
		};
	};
}

/**
 * Svelte 5 `{@attach ...}` helper that attaches Motion animations, gestures,
 * drag, and layout projection directly to any HTML/SVG element or component
 * that forwards props — without requiring a `<motion.*>` wrapper.
 *
 * Accepts either a plain options object or a reactive getter `() => options`.
 *
 * @public
 */
export function attachMotion(input?: MotionAttachmentInput): Attachment<HTMLElement | SVGElement> {
	const capturedAmbient = readAmbientContext();
	return createMotionAttachment(input, capturedAmbient);
}

/**
 * SSR-safe prop spread helper for attaching Motion directly to any HTML/SVG
 * element or prop-forwarding component (`<div {...motionProps({ ... })}>`).
 *
 * - On the server, returns serialized initial `style` (plus `draggable`,
 *   `tabindex`, and SVG attributes when `as` is an SVG tag) with zero leaked
 *   motion props.
 * - In the browser, attaches Motion via `createAttachmentKey()` and manages
 *   inline styles imperatively so Svelte updates never clobber running
 *   animations.
 *
 * @public
 */
export function motionProps(input?: MotionAttachmentInput): MotionSpreadProps {
	const capturedAmbient = readAmbientContext();
	const options = typeof input === 'function' ? untrack(input) : (input ?? {});
	const effectiveProps = resolveEffectiveProps(options, capturedAmbient);
	const tag = options.as ?? 'div';
	const isSvg = isSVGComponent(tag);

	if (!isBrowser) {
		const scraper: ScrapeMotionValuesFromProps = isSvg
			? (scrapeSVGMotionValues as ScrapeMotionValuesFromProps)
			: scrapeHTMLMotionValues;
		const latestValues = makeLatestValues(
			effectiveProps,
			capturedAmbient.motionContext,
			capturedAmbient.presenceContext,
			scraper
		);

		const ssrProps: Record<string, unknown> = {};

		if (isSvg) {
			const visualProps = useSvgProps(
				() => effectiveProps,
				() => latestValues,
				Boolean(capturedAmbient.motionConfig.isStatic),
				tag
			)();
			const { style, ...attrs } = visualProps as Record<string, unknown>;
			for (const [key, value] of Object.entries(attrs)) {
				if (value != null) {
					ssrProps[normalizeSvgAttrName(key)] = value;
				}
			}
			if (isPlainStyleObject(style)) {
				const serialized = serializeServerStyle(style);
				if (serialized) ssrProps.style = serialized;
			}
		} else {
			const htmlProps = useHTMLProps(
				() => effectiveProps as UseHtmlPropsInput,
				() => latestValues
			)();
			if (htmlProps.draggable !== undefined) {
				ssrProps.draggable = htmlProps.draggable;
			}
			if (htmlProps.tabIndex !== undefined) {
				ssrProps.tabindex = htmlProps.tabIndex;
			}
			if (isPlainStyleObject(htmlProps.style)) {
				const serialized = serializeServerStyle(htmlProps.style);
				if (serialized) ssrProps.style = serialized;
			}
		}

		return ssrProps as MotionSpreadProps;
	}

	const clientProps: Record<string | symbol, unknown> = {
		[motionPropsAttachmentKey]: createMotionAttachment(input, capturedAmbient),
	};

	if (!isSvg && effectiveProps.drag && effectiveProps.dragListener !== false) {
		clientProps.draggable = false;
	}

	return clientProps as MotionSpreadProps;
}

/**
 * Create a reusable Motion preset with baked-in defaults (similar to `motion-v`'s
 * `createPresetDirective`). The returned preset can be used both as an
 * `{@attach preset(overrides?)}` attachment and as an SSR-safe
 * `{...preset.props(overrides?)}` spread.
 *
 * @public
 */
export function createMotionPreset(
	defaults: MotionAttachmentOptions,
	presetOptions?: MotionPresetOptions
): MotionPreset {
	const presetFeatures = presetOptions?.features;

	const resolveMergedInput = (overrides?: MotionAttachmentInput): MotionAttachmentInput => {
		if (typeof overrides === 'function') {
			return () => mergeMotionOptions(defaults, overrides(), presetFeatures);
		}
		return mergeMotionOptions(defaults, overrides, presetFeatures);
	};

	const preset = ((overrides?: MotionAttachmentInput) => attachMotion(resolveMergedInput(overrides))) as MotionPreset;

	preset.attach = preset;
	preset.props = (overrides?: MotionAttachmentInput) => motionProps(resolveMergedInput(overrides));

	return preset;
}

function createStandaloneOutroContext(params: MotionExitOptions): MotionOutroContext {
	return {
		get custom() {
			return params.custom;
		},
		get mode() {
			return params.mode ?? 'sync';
		},
		get nonce() {
			return undefined;
		},
		get presenceAffectsLayout() {
			return params.presenceAffectsLayout ?? true;
		},
		begin() {
			let completed = false;
			return (_id, completedExit = true) => {
				if (completed) return;
				completed = true;
				if (completedExit) params.onExitComplete?.();
			};
		},
		reserve: noop,
		remaining() {
			return 0;
		},
		waitForExit() {
			return Promise.resolve();
		},
	};
}

/**
 * Svelte `out:` transition companion for `attachMotion` / `motionProps` elements
 * with an `exit` animation. Automatically connects to an enclosing
 * `<AnimatePresence>` when present, and also works standalone on `{#if}` /
 * `{#each}` blocks.
 *
 * @example
 * ```svelte
 * <div {...motionProps({ initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } })} out:motionExit|global>
 * ```
 *
 * @public
 */
export function motionExit(node: Element, params: MotionExitOptions = {}): TransitionConfig | (() => TransitionConfig) {
	const visualElement = params.visualElement ?? visualElementStore.get(node);
	const context = params.context ?? attachedOutroContexts.get(node) ?? createStandaloneOutroContext(params);

	return motionExitOutro(node, { context, visualElement });
}

/**
 * Svelte `in:` transition companion for `attachMotion` / `motionProps` elements
 * inside `<AnimatePresence>` (handles `mode="wait"` deferral and interrupted
 * exit reversals).
 *
 * @public
 */
export function motionEnter(
	node: Element,
	params: MotionExitOptions = {}
): TransitionConfig | (() => TransitionConfig) {
	const visualElement = params.visualElement ?? visualElementStore.get(node);
	const context = params.context ?? attachedOutroContexts.get(node) ?? null;

	return motionEnterIntro(node, { context, visualElement });
}
