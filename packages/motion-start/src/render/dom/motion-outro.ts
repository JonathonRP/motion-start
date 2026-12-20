import { tick } from 'svelte';
import type { TransitionConfig } from 'svelte/transition';
import { getValueTransition } from '../../animation/utils/get-value-transition.js';
import {
	invokeSvelteTransition,
	isSvelteTransitionSpec,
	resolveSvelteTransitionConfig,
	type SvelteTransitionSpec,
} from '../../animation/utils/svelte-transition.js';
import { applyPopLayout, removePopLayout } from '../../components/AnimatePresence/PopChild/pop-layout.js';
import type { MotionOutroContext } from '../../context/OutroContext.svelte.js';
import type { PresenceContext } from '../../context/PresenceContext.svelte.js';
import type { Box } from '../../projection/geometry/types.js';
import type { IProjectionNode, Measurements } from '../../projection/node/types.js';
import { MotionGlobalConfig } from '../../utils/GlobalConfig.js';
import { resolveVariant } from '../utils/resolve-dynamic-variants.js';
import type { VisualElement } from '../VisualElement.svelte.js';

interface MotionOutroParams {
	context: MotionOutroContext | null;
	visualElement?: VisualElement<HTMLElement | SVGElement | unknown>;
}

let presenceChildId = 0;
const pendingLayoutUpdates = new WeakMap<Element, IProjectionNode<unknown>>();
// Retained layout outros rely on tick(0), which Svelte skips when it aborts
// an outro by re-adding the same keyed node.
const pendingExitFinish = new WeakMap<Element, VoidFunction>();
// Limit `initial={false}` / `blockInitialAnimation` native intro suppression to
// the node's first mount so a reversed exit can still animate back in.
const attemptedNativeIntro = new WeakSet<Element>();

type LayoutBox = Measurements['layoutBox'];

function cloneBox(box: LayoutBox): LayoutBox {
	return {
		x: { ...box.x },
		y: { ...box.y },
	};
}

function cloneMeasurements(measurements: Measurements, layoutBox = measurements.layoutBox): Measurements {
	return {
		...measurements,
		measuredBox: cloneBox(layoutBox),
		layoutBox: cloneBox(layoutBox),
		latestValues: { ...measurements.latestValues },
	};
}

function boxesDiffer(a: LayoutBox, b: LayoutBox) {
	return (
		Math.abs(a.x.min - b.x.min) > 0.5 ||
		Math.abs(a.x.max - b.x.max) > 0.5 ||
		Math.abs(a.y.min - b.y.min) > 0.5 ||
		Math.abs(a.y.max - b.y.max) > 0.5
	);
}

function seedLateSnapshot(node: IProjectionNode<unknown>) {
	if (node.snapshot || !node.layout || !node.instance || node.root?.isUpdateBlocked()) return;

	const instance = node.instance as Element | undefined;
	if (instance && !instance.isConnected) return;

	// An interrupted shared-layout animation is visually at `target`, not at
	// the static DOM layout. React captures this through its pre-commit
	// lifecycle; the Svelte outro starts before keyed teardown, so preserve the
	// same visual origin explicitly.
	if (node.currentAnimation && node.target) {
		node.snapshot = cloneMeasurements(node.layout, node.target);
		return;
	}

	const measured = node.measure(false);
	if (boxesDiffer(measured.layoutBox, node.layout.layoutBox)) {
		node.snapshot = cloneMeasurements(node.layout);
	}
}

function flushPopLayout(node: Element) {
	node.parentElement?.getBoundingClientRect();
}

interface AnimationWithOptions {
	duration: number;
	stop?: () => void;
	options?: {
		type?: string;
		delay?: number;
		repeat?: number;
		repeatDelay?: number;
	};
}

const defaultLayoutTransition = {
	duration: 0.45,
	ease: [0.4, 0, 0.1, 1],
};
// Matches the frame-delta cap used by Framer Motion's render batcher.
const maxFrameElapsed = 40;

function getTransitionDuration(transition: Record<string, unknown> | undefined) {
	if (!transition) return 0;

	const duration = typeof transition.duration === 'number' ? transition.duration : 0;
	const delay = typeof transition.delay === 'number' ? transition.delay : 0;
	const repeat = typeof transition.repeat === 'number' ? transition.repeat : 0;
	const repeatDelay = typeof transition.repeatDelay === 'number' ? transition.repeatDelay : 0;

	return Math.max(0, delay + duration * (repeat + 1) + repeatDelay * repeat) * 1000;
}

function getRunningAnimationDuration(
	visualElement: VisualElement<HTMLElement | SVGElement | unknown>,
	ignore?: ReadonlySet<unknown>
) {
	let longest = 0;

	for (const value of visualElement.values.values()) {
		const animation = value.animation as AnimationWithOptions | undefined;
		if (!animation) continue;

		// Inertia only ever comes from a gesture, never from an exit the user
		// configured, and `stopGestureAnimations` has already cancelled it.
		// Stopping does not clear `value.animation` synchronously, so it has to
		// be skipped here too or the block is retained for a drag that is over.
		if (animation.options?.type === 'inertia') continue;

		// Likewise for the animations that unwind `whileDrag` and friends back to
		// the base values - see `stopGestureAnimations`.
		if (ignore?.has(animation)) continue;

		// Reading duration synchronously flushes Motion's keyframe resolver, so
		// Svelte retains the block for the resolved tween/spring rather than a
		// timeout guessed from the public props.
		const { delay = 0, repeat = 0, repeatDelay = 0 } = animation.options ?? {};
		const total = Math.max(0, delay) / 1000 + animation.duration * (repeat + 1) + (repeatDelay / 1000) * repeat;
		longest = Math.max(longest, total * 1000);
	}

	return longest;
}

const gestureStates = ['whileDrag', 'whileTap', 'whileHover', 'whileFocus'] as const;

/**
 * An element removed by its own gesture - a card dropped into another list, say
 * - is still mid-gesture when it leaves. Two kinds of animation are running on
 * it that nothing should wait for.
 *
 * The drag itself leaves inertia on `x`/`y`. While the element is retained it
 * carries on sliding back towards where the drag started, which reads as a
 * second copy of the card once a `layoutId` twin has taken over. Inertia is
 * only ever produced by a gesture, so it is safe to single out: every exit a
 * user configures is a tween or a spring.
 *
 * `whileDrag` and friends then unwind back to the base values, and those *are*
 * ordinary springs. They cannot be told apart after the fact, so they are
 * started here, before the exit, and the animations they produce are collected
 * so the duration calculation can skip exactly those.
 */
function stopGestureAnimations(visualElement: VisualElement<HTMLElement | SVGElement | unknown>) {
	const before = new Set<unknown>();
	for (const value of visualElement.values.values()) {
		const animation = value.animation as AnimationWithOptions | undefined;
		if (animation) before.add(animation);
		if (animation?.options?.type === 'inertia') animation.stop?.();
	}

	for (const state of gestureStates) {
		visualElement.animationState?.setActive(state, false);
	}

	const unwinding = new Set<unknown>();
	for (const value of visualElement.values.values()) {
		if (value.animation && !before.has(value.animation)) unwinding.add(value.animation);
	}

	return unwinding as ReadonlySet<unknown>;
}

/**
 * Collect animations that were already running before `setActive('exit', true)`
 * (such as an in-flight `animate` enter animation or repeating loop) so
 * non-exiting elements inside an ancestor `AnimatePresence` are not retained
 * by their own enter animations. Nodes whose exit was already activated (for
 * example by an exiting ancestor variant or an earlier child outro) keep their
 * running exit animations eligible for retention.
 */
function collectPreExitAnimations(
	visualElement: VisualElement<HTMLElement | SVGElement | unknown>,
	target: Set<unknown>,
	preserveUninstrumentedChildren: boolean,
	rootAlreadyExiting: boolean,
	isRoot = true
) {
	const exitAlreadyActive =
		(isRoot ? rootAlreadyExiting : visualElement.presenceContext?.isPresent === false) ||
		visualElement.animationState?.getState?.()?.exit?.isActive === true;

	if (!exitAlreadyActive && (isRoot || !preserveUninstrumentedChildren || visualElement.animationState)) {
		for (const value of visualElement.values.values()) {
			if (value.animation) target.add(value.animation);
		}
	}

	for (const child of visualElement.children) {
		collectPreExitAnimations(
			child as VisualElement<HTMLElement | SVGElement | unknown>,
			target,
			preserveUninstrumentedChildren,
			false,
			false
		);
	}
}

function getRunningTreeDuration(
	visualElement: VisualElement<HTMLElement | SVGElement | unknown>,
	ignore?: ReadonlySet<unknown>
) {
	let longest = getRunningAnimationDuration(visualElement, ignore);

	for (const child of visualElement.children) {
		longest = Math.max(
			longest,
			getRunningTreeDuration(child as VisualElement<HTMLElement | SVGElement | unknown>, ignore)
		);
	}

	return longest;
}

function getConfiguredExitTiming(visualElement: VisualElement<HTMLElement | SVGElement | unknown>) {
	const exit = visualElement.getProps().exit ?? visualElement.getVariant?.('exit');
	if (!exit || Array.isArray(exit)) {
		return {
			duration: 0,
			delayChildren: 0,
			staggerChildren: 0,
			staggerDirection: 1,
			when: undefined,
		};
	}

	const resolved = resolveVariant(visualElement, exit, visualElement.presenceContext?.custom);
	const transition = resolved?.transition ?? visualElement.getDefaultTransition();
	if (!transition) {
		return {
			duration: 0,
			delayChildren: 0,
			staggerChildren: 0,
			staggerDirection: 1,
			when: undefined,
		};
	}

	return {
		duration: getTransitionDuration(transition as Record<string, unknown>),
		delayChildren: transition.delayChildren ?? 0,
		staggerChildren: transition.staggerChildren ?? 0,
		staggerDirection: transition.staggerDirection ?? 1,
		when: transition.when,
	};
}

/**
 * Upstream sequences named variants through `variantChildren`. React keeps
 * the subtree mounted until those animation promises settle, whereas Svelte
 * needs a transition duration up front to retain an outro block. Mirror the
 * same before/after/concurrent timing solely for that retention window.
 */
function getConfiguredExitTreeDuration(visualElement: VisualElement<HTMLElement | SVGElement | unknown>): number {
	const timing = getConfiguredExitTiming(visualElement);
	const children = Array.from(visualElement.variantChildren ?? []).sort((a, b) => a.sortNodePosition(b));
	const maxStaggerDuration = Math.max(0, children.length - 1) * timing.staggerChildren;
	let childrenDuration = 0;

	children.forEach((child, index) => {
		const staggerDuration =
			timing.staggerDirection === 1
				? index * timing.staggerChildren
				: maxStaggerDuration - index * timing.staggerChildren;
		const delay = timing.delayChildren + staggerDuration;
		childrenDuration = Math.max(
			childrenDuration,
			delay * 1000 + getConfiguredExitTreeDuration(child as VisualElement<HTMLElement | SVGElement | unknown>)
		);
	});

	return (timing.when === 'beforeChildren' || timing.when === 'afterChildren') && childrenDuration
		? timing.duration + childrenDuration + maxFrameElapsed
		: Math.max(timing.duration, childrenDuration);
}

function getConfiguredLayoutDuration(visualElement: VisualElement<HTMLElement | SVGElement | unknown>) {
	const projection = visualElement.projection;
	// Only `layoutId` participates in a shared-element crossfade on unmount.
	// Plain `layout` / `layout="position"` nodes have no exit layout transition
	// of their own and must detach immediately rather than staying pinned by
	// an ancestor `AnimatePresence`.
	if (!projection || !projection.options.layoutId) return 0;

	const transition = projection.options.transition || visualElement.getDefaultTransition() || defaultLayoutTransition;
	const layoutTransition = transition ? getValueTransition(transition, 'layout') : undefined;
	return getTransitionDuration(layoutTransition as Record<string, unknown> | undefined);
}

/**
 * Motion resolves keyframes and starts an exit animation from its frame loop,
 * on the pass *after* the outro callback runs, while Svelte's outro clock
 * starts on the frame the outro is scheduled. Every point at which an
 * animation starts therefore costs up to one capped frame that the raw
 * transition durations don't describe: one for the exiting element itself, and
 * one more for each `when: 'beforeChildren' | 'afterChildren'` boundary, since
 * the next step of the sequence is only queued once the previous step's
 * promise settles. `getConfiguredExitTreeDuration` budgets the per-boundary
 * frames; this adds the one for the initial start so the retained block
 * outlives the whole sequence instead of being torn down mid-way - which would
 * unmount the visual element and silently drop its `onAnimationComplete`.
 */
function getExitDuration(
	visualElement: VisualElement<HTMLElement | SVGElement | unknown>,
	ignore?: ReadonlySet<unknown>
) {
	const runningDuration = getRunningTreeDuration(visualElement, ignore);
	const timing = getConfiguredExitTiming(visualElement);
	const configuredDuration = getConfiguredExitTreeDuration(visualElement);
	const layoutDuration = getConfiguredLayoutDuration(visualElement);
	const runningSequenceDuration =
		timing.when === 'afterChildren' && runningDuration
			? runningDuration + timing.duration + maxFrameElapsed
			: runningDuration;
	const animationDuration = Math.max(runningSequenceDuration, configuredDuration);

	return Math.max(layoutDuration, animationDuration > 0 ? animationDuration + maxFrameElapsed : 0);
}

/**
 * Motion and Svelte both finish animations from a requestAnimationFrame. A
 * one-millisecond duration margin guarantees Svelte removes the retained block
 * on the frame after Motion has committed its final value and completion
 * callbacks, rather than racing them on the same frame.
 */
function retainThroughCompletion(duration: number) {
	return duration > 0 ? duration + 1 : 0;
}

/**
 * Svelte runs an outro off a WAAPI animation whose start time is back-dated to
 * the current frame's timeline time, while Motion only starts the exit
 * animation on the following frame-loop pass. Every millisecond the frame
 * already spent before the outro ran is therefore retention the block never
 * gets: a 150ms frame silently shortens the outro by a large fraction of that.
 * Reading the elapsed frame time back off the document timeline turns the
 * offset into a measured correction rather than a padding guess, and collapses
 * to ~0 on a healthy frame.
 *
 * The reading is clamped because the document timeline pauses while the page is
 * hidden even though `performance.now()` keeps running, so a backgrounded tab
 * reports a skew that grows without bound. Beyond `maxFrameSkew` the timeline is
 * stalled rather than the frame being slow - and a stalled timeline stalls the
 * outro too - so treating it as frame time would retain the node long after its
 * exit finished.
 */
const maxFrameSkew = 1000;

function getFrameElapsed() {
	if (typeof document === 'undefined' || typeof performance === 'undefined') return 0;

	const timelineTime = Number(document.timeline?.currentTime ?? 0);
	if (!timelineTime) return 0;

	return Math.min(maxFrameSkew, Math.max(0, performance.now() - timelineTime));
}

function getMotionNode(node: Element, visualElement: VisualElement<HTMLElement | SVGElement | unknown> | undefined) {
	return visualElement?.current instanceof Element ? visualElement.current : node;
}

function makePresenceContext(
	visualElement: VisualElement<HTMLElement | SVGElement | unknown>,
	context: MotionOutroContext,
	onExitComplete: PresenceContext['onExitComplete']
): PresenceContext {
	const previous = visualElement.presenceContext;

	return {
		// React AnimatePresence renders one PresenceChild per keyed child. Svelte
		// owns keyed {#each} lifetimes, so the outro bridge creates the equivalent
		// per-element presence child when a motion element starts exiting.
		id: `outro-${presenceChildId++}`,
		isPresent: false,
		register: () => () => undefined,
		onExitComplete,
		initial: previous?.initial,
		get custom() {
			return context.custom;
		},
		presenceLayoutInvalidation: previous?.presenceLayoutInvalidation,
	};
}

function markProjectionWillUpdate(
	visualElement: VisualElement<HTMLElement | SVGElement | unknown>,
	presenceAffectsLayout = true
) {
	const projection = visualElement.projection;
	if (!projection) return undefined;

	const root = projection.root;
	const presenceId = visualElement.presenceContext?.id;

	if (!root?.isUpdating) {
		root?.startUpdate();
	}

	if (!presenceAffectsLayout) {
		seedLateSnapshot(projection);
		projection.willUpdate();
		return root;
	}

	if (!presenceId || !root?.nodes) {
		projection.willUpdate();
		return root;
	}

	root.nodes.forEach((node: IProjectionNode<unknown>) => {
		if (
			node.options.layout ||
			node.options.layoutId ||
			node.options.visualElement?.presenceContext?.id === presenceId
		) {
			seedLateSnapshot(node);
			node.willUpdate();
		}
	});

	return root;
}

/**
 * `motion.svg` children render through the SVG config, so wait-mode layout
 * control has to cover `SVGElement` as well as `HTMLElement`. Both expose
 * `style` and `dataset`, which is all the hide/restore pair needs.
 */
function isWaitDisplayNode(motionNode: Element): motionNode is HTMLElement | SVGElement {
	return motionNode instanceof HTMLElement || motionNode instanceof SVGElement;
}

/**
 * Elements outside normal flow (`position: absolute` / `fixed`) cannot share
 * layout with a sibling, so hiding them buys nothing and actively breaks
 * measurement: a `display: none` node reports a zeroed box, which would feed a
 * bogus snapshot into projection and `onLayoutMeasure`.
 */
function participatesInFlow(motionNode: HTMLElement | SVGElement) {
	const { position } = getComputedStyle(motionNode);
	return position !== 'absolute' && position !== 'fixed';
}

function hideFromLayout(motionNode: Element) {
	if (!isWaitDisplayNode(motionNode) || motionNode.dataset.motionWaitDisplay !== undefined) return;
	if (!participatesInFlow(motionNode)) return;
	motionNode.dataset.motionWaitDisplay = motionNode.style.display;
	motionNode.style.display = 'none';
}

function restoreWaitDisplay(motionNode: Element) {
	if (!isWaitDisplayNode(motionNode)) return;
	const previous = motionNode.dataset.motionWaitDisplay;
	if (previous === undefined) return;
	delete motionNode.dataset.motionWaitDisplay;
	motionNode.style.display = previous;
}

/**
 * `mode="wait"` must not lay the incoming child out until the outgoing one has
 * finished exiting.
 *
 * This used to be attempted by delaying a `display: none` CSS transition by
 * `context.remaining()`. That reads a duration the *outro* publishes through
 * `reserve()`, but Svelte builds the incoming keyed block before tearing the
 * outgoing one down, so the intro almost always read `0`, emitted no CSS at all,
 * and both children were laid out at once.
 *
 * Hiding the node imperatively removes the ordering dependency: hide first, ask
 * afterwards. `waitForExit()` resolves immediately when nothing is exiting, so a
 * plain enter is restored in the same tick, before paint.
 */
function deferLayoutUntilExitsComplete(motionNode: Element, context: MotionOutroContext) {
	if (!isWaitDisplayNode(motionNode) || motionNode.dataset.motionWaitDisplay !== undefined) return;

	hideFromLayout(motionNode);
	if (motionNode.dataset.motionWaitDisplay === undefined) return;

	const reveal = () => restoreWaitDisplay(motionNode);

	tick()
		.then(() => context.waitForExit())
		.then(reveal, reveal);
}

/**
 * A nested motion element inside an exiting subtree finishes its (usually
 * absent) exit animation immediately, long before the ancestor that owns the
 * presence child has faded out. Pulling it out of flow there collapses the
 * outgoing content while it is still on screen. The ancestor is removed as a
 * whole anyway, so only the outermost exiting node needs to leave the flow.
 */
function hasExitingAncestor(motionNode: Element) {
	let parent = motionNode.parentElement;
	while (parent) {
		if (pendingExitFinish.has(parent)) return true;
		parent = parent.parentElement;
	}
	return false;
}

function getSvelteTransitionSpec(
	visualElement?: VisualElement<HTMLElement | SVGElement | unknown>
): SvelteTransitionSpec | undefined {
	const transition = visualElement?.getProps().transition;
	return isSvelteTransitionSpec(transition) ? transition : undefined;
}

function isGlobalMotionSuppressed() {
	return Boolean(MotionGlobalConfig.skipAnimations || MotionGlobalConfig.instantAnimations);
}

export function motionEnterIntro(
	node: Element,
	{ context, visualElement }: MotionOutroParams
): TransitionConfig | (() => TransitionConfig) {
	const motionNode = getMotionNode(node, visualElement);
	pendingLayoutUpdates.delete(motionNode);
	removePopLayout(motionNode);
	if (visualElement?.presenceContext?.isPresent === false) {
		const releaseExitFinish = pendingExitFinish.get(motionNode);
		pendingExitFinish.delete(motionNode);
		releaseExitFinish?.();
		visualElement.presenceContext = visualElement.prevPresenceContext ?? null;
		visualElement.prevPresenceContext = undefined;
		if (visualElement.projection) {
			const projection = visualElement.projection;
			projection.isPresent = true;
			projection.willUpdate();
			projection.promote();
			queueMicrotask(() => {
				if (visualElement.projection === projection && motionNode.isConnected) {
					projection.root?.didUpdate();
				}
			});
		}
	}
	if (motionNode instanceof HTMLElement && motionNode.dataset.motionPrevPointerEvents !== undefined) {
		motionNode.style.pointerEvents = motionNode.dataset.motionPrevPointerEvents;
		delete motionNode.dataset.motionPrevPointerEvents;
	}
	// A reversed exit re-enters the same node, which `finish` may already have
	// pulled out of flow.
	restoreWaitDisplay(motionNode);
	visualElement?.animationState?.setActive('exit', false);

	const svelteSpec = getSvelteTransitionSpec(visualElement);
	const isFirstNativeIntro = !attemptedNativeIntro.has(motionNode);
	if (svelteSpec) {
		attemptedNativeIntro.add(motionNode);
	}
	const shouldSkipIntro =
		isGlobalMotionSuppressed() ||
		(isFirstNativeIntro &&
			(visualElement?.getProps().initial === false ||
				(visualElement as { blockInitialAnimation?: boolean } | undefined)?.blockInitialAnimation === true));
	const svelteIntroResult =
		svelteSpec && !shouldSkipIntro ? invokeSvelteTransition(svelteSpec, motionNode, 'in') : undefined;
	const isDeferredNativeIntro = typeof svelteIntroResult === 'function';

	if (context?.mode === 'wait' && !isDeferredNativeIntro) {
		deferLayoutUntilExitsComplete(motionNode, context);
	}

	if (!svelteIntroResult) {
		return () => ({ duration: 0 });
	}

	return () => {
		const resolved = resolveSvelteTransitionConfig(svelteIntroResult);
		if (context?.mode === 'wait' && isDeferredNativeIntro) {
			deferLayoutUntilExitsComplete(motionNode, context);
		}
		const waitDelay = context?.mode === 'wait' ? context.remaining() : 0;
		if (waitDelay > 0) {
			return {
				...resolved,
				delay: (resolved.delay ?? 0) + waitDelay,
			};
		}
		return resolved;
	};
}

export function motionExitOutro(
	node: Element,
	{ context, visualElement }: MotionOutroParams
): TransitionConfig | (() => TransitionConfig) {
	if (!visualElement) return { duration: 0 };

	const svelteSpec = getSvelteTransitionSpec(visualElement);
	const motionSuppressed = isGlobalMotionSuppressed();
	if (!context) {
		if (!svelteSpec || motionSuppressed) return { duration: 0 };
		const motionNode = getMotionNode(node, visualElement);
		const result = invokeSvelteTransition(svelteSpec, motionNode, 'out');
		return typeof result === 'function' ? result : (result ?? { duration: 0 });
	}

	const element = visualElement;
	const outroContext = context;
	const motionNode = getMotionNode(node, element);
	const svelteOutroResult =
		svelteSpec && !motionSuppressed ? invokeSvelteTransition(svelteSpec, motionNode, 'out') : undefined;
	const isDeferredSvelteOutro = typeof svelteOutroResult === 'function';

	const complete = context.begin();
	let previousPointerEvents = '';
	let completed = false;

	function finish(completedExit = true) {
		if (completed) return;
		completed = true;
		const nested = hasExitingAncestor(motionNode);
		pendingExitFinish.delete(motionNode);
		// The exit animation is done, but Svelte keeps the node mounted until its
		// own outro timer elapses. In `wait` mode that trailing window would let
		// the outgoing and incoming children share the layout, so drop the
		// finished node out of flow immediately. `motionEnterIntro` restores it
		// if the exit is reversed before removal.
		if (outroContext.mode === 'wait' && !nested) {
			restoreWaitDisplay(motionNode);
			hideFromLayout(motionNode);
		}
		complete(element.presenceContext?.id ?? 'outro', completedExit);
	}

	const wasAlreadyExiting = element.presenceContext?.isPresent === false;
	element.prevPresenceContext = element.presenceContext;
	element.presenceContext = makePresenceContext(element, context, () => finish());
	if (element.projection) {
		element.projection.isPresent = false;
	}

	const previousLayoutBox: Box | undefined = element.projection?.layout?.layoutBox;
	// Upstream avoids refreshing sibling presence context when this flag is
	// false while the exiting child's own presence still changes.
	const projectionRoot = markProjectionWillUpdate(element, context.presenceAffectsLayout);

	const gestureUnwind = stopGestureAnimations(element);
	const ignoredAnimations = new Set<unknown>(gestureUnwind);
	const timing = getConfiguredExitTiming(element);
	collectPreExitAnimations(element, ignoredAnimations, timing.when === 'afterChildren', wasAlreadyExiting);

	const exitAnimation = element.animationState?.setActive('exit', true) ?? Promise.resolve();
	const layoutDuration = getConfiguredLayoutDuration(element);
	const exitDuration = getExitDuration(element, ignoredAnimations);
	const motionDuration = retainThroughCompletion(exitDuration > 0 ? exitDuration + getFrameElapsed() : 0);

	let hasSvelteExit = isDeferredSvelteOutro;
	let completedExit = true;
	pendingExitFinish.set(motionNode, () => finish(false));
	exitAnimation.then(
		() => {
			if (layoutDuration === 0 && !hasSvelteExit) finish();
		},
		() => {
			completedExit = false;
			if (layoutDuration === 0 && !hasSvelteExit) finish(false);
		}
	);

	const buildOutroConfig = (svelteConfig: TransitionConfig | undefined): TransitionConfig => {
		const svelteDelay = svelteConfig?.delay ?? 0;
		const svelteDuration = svelteConfig?.duration ?? 0;
		const svelteTotal = svelteDelay + svelteDuration;
		hasSvelteExit = svelteTotal > 0;

		const useCombinedWindow = svelteConfig !== undefined && motionDuration > 0;
		const delay = useCombinedWindow ? 0 : svelteConfig?.delay;
		const duration = useCombinedWindow
			? Math.max(motionDuration, svelteTotal)
			: svelteConfig !== undefined
				? svelteDuration
				: motionDuration;
		const totalDuration = (delay ?? 0) + duration;

		if (totalDuration > 0 && motionNode instanceof HTMLElement) {
			previousPointerEvents = motionNode.style.pointerEvents;
			motionNode.dataset.motionPrevPointerEvents = previousPointerEvents;
			motionNode.style.pointerEvents = 'none';
		}

		// Only the outermost exiting node leaves the flow, for the same reason
		// `finish` skips nested nodes in `wait` mode: a motion element inside an
		// exiting subtree has no exit of its own to play, so pulling it out of flow
		// just scrambles content that is still on screen. The ancestor is pinned and
		// removed whole. Without this a page of demos injected a stylesheet per
		// nested element on every navigation.
		// Likewise, a node with nothing to animate out detaches immediately and
		// must not inject a `popLayout` stylesheet on every toggle.
		const poppedLayout = totalDuration > 0 && context.mode === 'popLayout' && !hasExitingAncestor(motionNode);
		if (poppedLayout) {
			// Deliberately not captured for release at the end of the outro. Svelte
			// keeps the node mounted past its transition (see `finish`), and putting
			// it back into flow there re-stretches the parent for the remainder — a
			// tall exiting page snapping back into a flex row visibly shoves
			// everything below it. The rule is dropped when the node is detached
			// (`flushPendingMotionExitLayout`) or when a reversed exit re-enters it
			// (`motionEnterIntro`), which are the only two ways this ends.
			applyPopLayout(motionNode as HTMLElement | SVGElement, context.nonce, previousLayoutBox);
			flushPopLayout(motionNode);
			(projectionRoot as { update?: VoidFunction } | undefined)?.update?.();
		}

		if (totalDuration > 0) {
			context.reserve(totalDuration);
		}

		// Keep Svelte's lifecycle clock linear so `t === 0` in `tick` only fires at
		// the true end of the outro, while delegating native easing and original
		// Svelte delay/duration mapping solely to `css` and `tick`.
		const nativeEasing = svelteConfig?.easing;
		const mapNativeProgress = (linearT: number, linearU: number): [number, number] => {
			let nativeP: number;
			if (useCombinedWindow) {
				const elapsed = linearU * duration;
				if (elapsed < svelteDelay) {
					nativeP = 0;
				} else if (svelteDuration <= 0 || elapsed >= svelteDelay + svelteDuration) {
					nativeP = 1;
				} else {
					nativeP = (elapsed - svelteDelay) / svelteDuration;
				}
			} else {
				nativeP = svelteDuration > 0 ? 1 - linearT : 1;
			}
			const easedU = nativeEasing ? nativeEasing(nativeP) : nativeP;
			return [1 - easedU, easedU];
		};

		const nativeCss = svelteConfig?.css;
		const nativeTick = svelteConfig?.tick;

		return {
			duration,
			...(delay !== undefined ? { delay } : {}),
			...(nativeCss
				? {
						css(linearT, linearU) {
							const [easedT, easedU] = mapNativeProgress(linearT, linearU);
							return nativeCss(easedT, easedU);
						},
					}
				: {}),
			tick(t, u) {
				if (nativeTick) {
					const [easedT, easedU] = mapNativeProgress(t, u);
					nativeTick(easedT, easedU);
				}
				if (t === 0) {
					if (motionNode instanceof HTMLElement && motionNode.dataset.motionPrevPointerEvents !== undefined) {
						motionNode.style.pointerEvents = previousPointerEvents;
						delete motionNode.dataset.motionPrevPointerEvents;
					}
					if (context.mode !== 'popLayout' || (!poppedLayout && !hasExitingAncestor(motionNode))) {
						const finalProjectionRoot =
							markProjectionWillUpdate(element, context.presenceAffectsLayout) ?? projectionRoot;
						if (finalProjectionRoot) {
							pendingLayoutUpdates.set(motionNode, finalProjectionRoot);
						}
					}
					// Svelte 5.60+ invokes zero-duration outro `tick(0)` synchronously
					// inside the block effect's `pause_effect` loop (outside
					// `without_reactive_context`), before sibling/child outros have called
					// `context.begin()`. Deferring `finish()` to a microtask keeps
					// `layoutInvalidation.invalidate()` and `onExitComplete` outside the
					// render reaction and preserves `activeOutros` / `pendingExitFinish`
					// while the rest of the exiting subtree initializes.
					if (totalDuration === 0) {
						queueMicrotask(() => finish(completedExit));
					} else {
						finish(completedExit);
					}
				}
			},
		};
	};

	if (isDeferredSvelteOutro) {
		return () => buildOutroConfig(resolveSvelteTransitionConfig(svelteOutroResult));
	}

	return buildOutroConfig(svelteOutroResult);
}

export function flushPendingMotionExitLayout(node: Element) {
	// This runs from the motion attachment's teardown, which Svelte calls just
	// before it detaches the node — the one point that is reached whether the
	// exit ran to completion or was torn down mid-flight. `popLayout` injects a
	// stylesheet per exiting node, so releasing it anywhere less certain leaks
	// a <style> element into the head on every interrupted navigation.
	removePopLayout(node);

	const projectionRoot = pendingLayoutUpdates.get(node);
	if (!projectionRoot) return;

	pendingLayoutUpdates.delete(node);
	// Svelte runs attachment teardown before detaching the DOM node. Defer the
	// final projection read until teardown has completed so the outgoing node
	// can't receive a reset render and siblings are measured without it. This
	// mirrors Framer Motion's scheduleCheckAfterUnmount post-render phase.
	queueMicrotask(() => {
		(projectionRoot as { update?: VoidFunction }).update?.();
	});
}
