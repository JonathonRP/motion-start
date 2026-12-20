import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MotionOutroContext } from '../../../context/OutroContext.svelte.js';
import type { IProjectionNode } from '../../../projection/node/types.js';
import { createReactiveInvalidation } from '../../../utils/reactive-invalidation.js';
import type { VisualElement } from '../../VisualElement.svelte.js';
import { flushPendingMotionExitLayout, motionEnterIntro, motionExitOutro } from '../motion-outro.js';

function runExitOutro(...args: Parameters<typeof motionExitOutro>) {
	const result = motionExitOutro(...args);
	return typeof result === 'function' ? result() : result;
}

const originalTimeline = Object.getOwnPropertyDescriptor(document, 'timeline');

afterEach(() => {
	document.body.innerHTML = '';
	vi.restoreAllMocks();
	if (originalTimeline) {
		Object.defineProperty(document, 'timeline', originalTimeline);
	} else {
		delete (document as unknown as { timeline?: unknown }).timeline;
	}
});

function createContext(presenceAffectsLayout = true, mode: MotionOutroContext['mode'] = 'sync') {
	const complete = vi.fn();
	const reserve = vi.fn();
	const context: MotionOutroContext = {
		custom: undefined,
		mode,
		presenceAffectsLayout,
		begin: () => complete,
		reserve,
		remaining: () => 0,
		waitForExit: () => Promise.resolve(),
	};

	return { complete, context, reserve };
}

function createVisualElement(node: HTMLElement, transition: Record<string, unknown>) {
	const update = vi.fn();
	const didUpdate = vi.fn();
	const root = {
		didUpdate,
		isUpdating: true,
		nodes: undefined,
		update,
	} as unknown as IProjectionNode<unknown>;
	const projection = {
		root,
		options: {
			layoutId: 'box',
			transition,
		},
		isPresent: true,
		promote: vi.fn(),
		willUpdate: vi.fn(),
	} as unknown as IProjectionNode<unknown>;
	const visualElement = {
		current: node,
		projection,
		presenceContext: null,
		prevPresenceContext: undefined,
		animationState: {
			setActive: vi.fn(() => Promise.resolve()),
		},
		values: new Map(),
		children: new Set(),
		getProps: () => ({}),
		getDefaultTransition: () => transition,
	} as unknown as VisualElement<HTMLElement>;

	return { didUpdate, projection, root, update, visualElement };
}

/**
 * Builds a chain of exiting variant children, where `durations[0]` is the
 * outermost element's own exit duration and every level that has a descendant
 * sequences it with `when: 'afterChildren'`.
 */
function createSequencedExitElement(node: HTMLElement, durations: number[]) {
	let child: VisualElement<HTMLElement> | undefined;

	for (let index = durations.length - 1; index >= 0; index--) {
		const exit = {
			opacity: 0,
			transition: child ? { duration: durations[index], when: 'afterChildren' } : { duration: durations[index] },
		};

		child = {
			animationState: {
				setActive: vi.fn(() => new Promise(() => undefined)),
			},
			children: new Set(),
			current: node,
			getDefaultTransition: () => undefined,
			getProps: () => ({ exit }),
			getVariant: (name: string) => (name === 'exit' ? exit : undefined),
			presenceContext: null,
			prevPresenceContext: undefined,
			sortNodePosition: () => 0,
			values: new Map(),
			variantChildren: child ? new Set([child]) : new Set(),
		} as unknown as VisualElement<HTMLElement>;
	}

	return child as VisualElement<HTMLElement>;
}

describe('motionExitOutro', () => {
	it('retains an afterChildren parent through its child and parent animation durations', () => {
		const node = document.createElement('div');
		document.body.appendChild(node);
		const { context, reserve } = createContext();
		const child = {
			children: new Set(),
			values: new Map([
				[
					'opacity',
					{
						animation: {
							duration: 0.1,
							options: {},
						},
					},
				],
			]),
		};
		const visualElement = {
			animationState: {
				setActive: vi.fn(() => new Promise(() => undefined)),
			},
			children: new Set([child]),
			current: node,
			getDefaultTransition: () => undefined,
			getProps: () => ({
				exit: {
					opacity: 0,
					transition: { duration: 0.1, when: 'afterChildren' },
				},
			}),
			presenceContext: null,
			prevPresenceContext: undefined,
			values: new Map(),
		} as unknown as VisualElement<HTMLElement>;

		const config = runExitOutro(node, { context, visualElement });

		// 100ms child + 100ms parent, plus a scheduling frame for each of the two
		// points at which Motion starts an animation, plus the completion margin.
		expect(config.duration).toBe(281);
		expect(reserve).toHaveBeenCalledWith(281);
	});

	it('retains an afterChildren parent through a configured child exit variant before it starts running', () => {
		const node = document.createElement('div');
		document.body.appendChild(node);
		const { context, reserve } = createContext();
		const child = {
			children: new Set(),
			getDefaultTransition: () => undefined,
			getProps: () => ({
				variants: {
					exit: {
						opacity: 0,
						transition: { duration: 0.1 },
					},
				},
			}),
			getVariant: (name: string) =>
				name === 'exit'
					? {
							opacity: 0,
							transition: { duration: 0.1 },
						}
					: undefined,
			values: new Map(),
			variantChildren: new Set(),
		} as unknown as VisualElement<HTMLElement>;
		const visualElement = {
			animationState: {
				setActive: vi.fn(() => new Promise(() => undefined)),
			},
			children: new Set(),
			current: node,
			getDefaultTransition: () => undefined,
			getProps: () => ({
				exit: {
					opacity: 0,
					transition: { duration: 0.1, when: 'afterChildren' },
				},
			}),
			presenceContext: null,
			prevPresenceContext: undefined,
			values: new Map(),
			variantChildren: new Set([child]),
		} as unknown as VisualElement<HTMLElement>;

		const config = runExitOutro(node, { context, visualElement });

		expect(config.duration).toBe(281);
		expect(reserve).toHaveBeenCalledWith(281);
	});

	/**
	 * Regression guard for the `when: 'afterChildren'` ordering contract: the
	 * parent's own exit animation is only queued once the child animations have
	 * settled, so the retained block has to outlive both steps *and* the frame
	 * each of them loses to keyframe resolution. Retaining for less unmounts the
	 * visual element mid-sequence, which clears its event subscriptions and drops
	 * the parent's `onAnimationComplete` entirely.
	 */
	it('budgets a scheduling frame for every start point of a sequenced exit', () => {
		const node = document.createElement('div');
		document.body.appendChild(node);
		const { context } = createContext();
		const visualElement = createSequencedExitElement(node, [0.1, 0.1]);

		const config = runExitOutro(node, { context, visualElement });
		const [childDuration, parentDuration] = [100, 100];
		const startPoints = 2;

		expect(config.duration).toBeGreaterThan(childDuration + parentDuration);
		expect(config.duration).toBe(childDuration + parentDuration + startPoints * 40 + 1);
	});

	it('compounds the scheduling budget for each nested afterChildren boundary', () => {
		const node = document.createElement('div');
		document.body.appendChild(node);
		const { context } = createContext();
		const visualElement = createSequencedExitElement(node, [0.1, 0.1, 0.1]);

		// Three sequenced 100ms steps, so three start points to pay for.
		expect(runExitOutro(node, { context, visualElement }).duration).toBe(300 + 3 * 40 + 1);
	});

	it('retains a concurrent exit past the frame its animation loses to scheduling', () => {
		const node = document.createElement('div');
		document.body.appendChild(node);
		const { context } = createContext();
		const visualElement = createSequencedExitElement(node, [0.1]);

		expect(runExitOutro(node, { context, visualElement }).duration).toBe(100 + 40 + 1);
	});

	/**
	 * Svelte back-dates the outro's WAAPI clock to the start of the current
	 * frame, so a frame that spent 60ms before reaching the outro hands back a
	 * retained window 60ms shorter than the one that was requested.
	 */
	it('extends the retained window by the frame time the outro clock has already spent', () => {
		const node = document.createElement('div');
		document.body.appendChild(node);
		const { context, reserve } = createContext();
		const visualElement = createSequencedExitElement(node, [0.1]);
		const frameStart = 1000;
		vi.spyOn(performance, 'now').mockReturnValue(frameStart + 60);
		Object.defineProperty(document, 'timeline', {
			configurable: true,
			value: { currentTime: frameStart },
		});

		expect(runExitOutro(node, { context, visualElement }).duration).toBe(100 + 40 + 60 + 1);
		expect(reserve).toHaveBeenCalledWith(100 + 40 + 60 + 1);
	});

	/**
	 * The document timeline pauses while the page is hidden but
	 * `performance.now()` does not, so a backgrounded tab reports an unbounded
	 * skew that must not be mistaken for frame time.
	 */
	it('caps the frame-time correction so a stalled timeline cannot over-retain', () => {
		const node = document.createElement('div');
		document.body.appendChild(node);
		const { context } = createContext();
		const visualElement = createSequencedExitElement(node, [0.1]);
		const frameStart = 1000;
		vi.spyOn(performance, 'now').mockReturnValue(frameStart + 30_000);
		Object.defineProperty(document, 'timeline', {
			configurable: true,
			value: { currentTime: frameStart },
		});

		expect(runExitOutro(node, { context, visualElement }).duration).toBe(100 + 40 + 1000 + 1);
	});

	it('leaves a node with nothing to animate unretained regardless of frame time', () => {
		const node = document.createElement('div');
		document.body.appendChild(node);
		const { context, reserve } = createContext();
		const visualElement = {
			animationState: { setActive: vi.fn(() => Promise.resolve()) },
			children: new Set(),
			current: node,
			getDefaultTransition: () => undefined,
			getProps: () => ({}),
			presenceContext: null,
			prevPresenceContext: undefined,
			values: new Map(),
		} as unknown as VisualElement<HTMLElement>;
		const frameStart = 1000;
		vi.spyOn(performance, 'now').mockReturnValue(frameStart + 60);
		Object.defineProperty(document, 'timeline', {
			configurable: true,
			value: { currentTime: frameStart },
		});

		expect(runExitOutro(node, { context, visualElement }).duration).toBe(0);
		expect(reserve).not.toHaveBeenCalled();
	});

	it('retains a layoutId-only node for its configured layout transition', async () => {
		const node = document.createElement('div');
		document.body.appendChild(node);
		const { context, reserve } = createContext();
		const { visualElement } = createVisualElement(node, { duration: 1 });

		const config = runExitOutro(node, { context, visualElement });

		expect(config.duration).toBe(1001);
		expect(reserve).toHaveBeenCalledWith(1001);
	});

	it('does not wait for the inertia a drag leaves behind', () => {
		const node = document.createElement('div');
		document.body.appendChild(node);
		const { context } = createContext();
		const stop = vi.fn();
		const visualElement = {
			animationState: { setActive: vi.fn(() => Promise.resolve()) },
			children: new Set(),
			current: node,
			getDefaultTransition: () => undefined,
			getProps: () => ({}),
			presenceContext: null,
			prevPresenceContext: undefined,
			values: new Map([['x', { animation: { duration: 0.95, options: { type: 'inertia' }, stop } }]]),
		} as unknown as VisualElement<HTMLElement>;

		const config = runExitOutro(node, { context, visualElement });

		expect(stop).toHaveBeenCalledTimes(1);
		expect(config.duration).toBe(0);
	});

	it('does not wait for whileDrag unwinding back to the base values', () => {
		const node = document.createElement('div');
		document.body.appendChild(node);
		const { context } = createContext();
		const values = new Map<string, { animation?: unknown }>();
		const setActive = vi.fn((type: string, isActive: boolean) => {
			// Deactivating a gesture variant springs the values it set back to
			// their base. The element is leaving; nothing should wait for that.
			if (type === 'whileDrag' && !isActive) {
				values.set('scale', { animation: { duration: 0.55, options: { type: 'spring' } } });
			}
			return Promise.resolve();
		});
		const visualElement = {
			animationState: { setActive },
			children: new Set(),
			current: node,
			getDefaultTransition: () => undefined,
			getProps: () => ({}),
			presenceContext: null,
			prevPresenceContext: undefined,
			values,
		} as unknown as VisualElement<HTMLElement>;

		const config = runExitOutro(node, { context, visualElement });

		expect(setActive).toHaveBeenCalledWith('whileDrag', false);
		expect(config.duration).toBe(0);
	});

	it('still waits for an animation the exit itself starts', () => {
		const node = document.createElement('div');
		document.body.appendChild(node);
		const { context } = createContext();
		const values = new Map<string, { animation?: unknown }>([
			['opacity', { animation: { duration: 0.2, options: { type: 'spring' } } }],
		]);
		const setActive = vi.fn((type: string, isActive: boolean) => {
			// The exit retargets the same value, which produces a new animation.
			if (type === 'exit' && isActive) {
				values.set('opacity', { animation: { duration: 0.4, options: { type: 'spring' } } });
			}
			return Promise.resolve();
		});
		const visualElement = {
			animationState: { setActive },
			children: new Set(),
			current: node,
			getDefaultTransition: () => undefined,
			getProps: () => ({}),
			presenceContext: null,
			prevPresenceContext: undefined,
			values,
		} as unknown as VisualElement<HTMLElement>;

		const config = runExitOutro(node, { context, visualElement });

		expect(config.duration).toBe(441);
	});

	it('does not wait for a pre-existing non-exit animation on a node without exit or layout', () => {
		const node = document.createElement('div');
		document.body.appendChild(node);
		const { context, reserve } = createContext(true, 'popLayout');
		const animation = { duration: 0.35, options: { type: 'spring' } };
		const values = new Map<string, { animation?: unknown }>([['opacity', { animation }]]);
		const visualElement = {
			animationState: {
				setActive: vi.fn(() => Promise.resolve()),
				getState: () => ({ exit: { isActive: false } }),
			},
			children: new Set(),
			current: node,
			getDefaultTransition: () => undefined,
			getProps: () => ({ initial: { opacity: 0 }, animate: { opacity: 1 } }),
			presenceContext: null,
			prevPresenceContext: undefined,
			values,
		} as unknown as VisualElement<HTMLElement>;

		const stylesBefore = document.querySelectorAll('style[data-motion-pop-style]').length;
		const config = runExitOutro(node, { context, visualElement });

		expect(values.get('opacity')?.animation).toBe(animation);
		expect(config.duration).toBe(0);
		expect(reserve).not.toHaveBeenCalled();
		expect(node.dataset.motionPopId).toBeUndefined();
		expect(document.querySelectorAll('style[data-motion-pop-style]')).toHaveLength(stylesBefore);
	});

	it('does not wait for a child pre-existing non-exit animation on a non-exiting parent', () => {
		const node = document.createElement('div');
		document.body.appendChild(node);
		const { context, reserve } = createContext(true, 'popLayout');
		const child = {
			animationState: {
				setActive: vi.fn(() => Promise.resolve()),
				getState: () => ({ exit: { isActive: false } }),
			},
			children: new Set(),
			presenceContext: null,
			values: new Map([['opacity', { animation: { duration: 0.3, options: { type: 'spring' } } }]]),
		};
		const visualElement = {
			animationState: {
				setActive: vi.fn(() => Promise.resolve()),
				getState: () => ({ exit: { isActive: false } }),
			},
			children: new Set([child]),
			current: node,
			getDefaultTransition: () => undefined,
			getProps: () => ({}),
			presenceContext: null,
			prevPresenceContext: undefined,
			values: new Map(),
		} as unknown as VisualElement<HTMLElement>;

		const config = runExitOutro(node, { context, visualElement });

		expect(config.duration).toBe(0);
		expect(reserve).not.toHaveBeenCalled();
		expect(node.dataset.motionPopId).toBeUndefined();
	});

	it('ignores pre-existing animate animations and still retains and pins a popLayout exit', () => {
		const node = document.createElement('div');
		document.body.appendChild(node);
		const { context, reserve } = createContext(true, 'popLayout');
		const values = new Map<string, { animation?: unknown }>([
			['rotate', { animation: { duration: 5, options: { type: 'tween' } } }],
		]);
		const setActive = vi.fn((type: string, isActive: boolean) => {
			if (type === 'exit' && isActive) {
				values.set('opacity', { animation: { duration: 0.2, options: { type: 'tween' } } });
			}
			return new Promise(() => undefined);
		});
		const visualElement = {
			animationState: {
				setActive,
				getState: () => ({ exit: { isActive: false } }),
			},
			children: new Set(),
			current: node,
			getDefaultTransition: () => undefined,
			getProps: () => ({ exit: { opacity: 0, transition: { duration: 0.2 } } }),
			presenceContext: null,
			prevPresenceContext: undefined,
			values,
		} as unknown as VisualElement<HTMLElement>;

		const stylesBefore = document.querySelectorAll('style[data-motion-pop-style]').length;
		const config = runExitOutro(node, { context, visualElement });

		expect(config.duration).toBe(241);
		expect(reserve).toHaveBeenCalledWith(241);
		expect(node.dataset.motionPopId).toBeDefined();
		expect(document.querySelectorAll('style[data-motion-pop-style]')).toHaveLength(stylesBefore + 1);

		flushPendingMotionExitLayout(node);
		expect(document.querySelectorAll('style[data-motion-pop-style]')).toHaveLength(stylesBefore);
	});

	it('does not inject a popLayout stylesheet when a node has nothing to animate out', () => {
		const node = document.createElement('div');
		document.body.appendChild(node);
		const { context } = createContext(true, 'popLayout');
		const visualElement = {
			animationState: { setActive: vi.fn(() => Promise.resolve()) },
			children: new Set(),
			current: node,
			getDefaultTransition: () => undefined,
			getProps: () => ({}),
			presenceContext: null,
			prevPresenceContext: undefined,
			values: new Map(),
		} as unknown as VisualElement<HTMLElement>;

		const stylesBefore = document.querySelectorAll('style[data-motion-pop-style]').length;
		const config = runExitOutro(node, { context, visualElement });

		expect(config.duration).toBe(0);
		expect(node.dataset.motionPopId).toBeUndefined();
		expect(document.querySelectorAll('style[data-motion-pop-style]')).toHaveLength(stylesBefore);
	});

	it('still waits for an exit animation that an ancestor already activated', () => {
		const node = document.createElement('div');
		document.body.appendChild(node);
		const { context } = createContext();
		const animation = { duration: 0.35, options: { type: 'spring' } };
		const values = new Map<string, { animation?: unknown }>([['opacity', { animation }]]);
		const visualElement = {
			animationState: {
				setActive: vi.fn(() => Promise.resolve()),
				getState: () => ({ exit: { isActive: true } }),
			},
			children: new Set(),
			current: node,
			getDefaultTransition: () => undefined,
			getProps: () => ({}),
			presenceContext: null,
			prevPresenceContext: undefined,
			values,
		} as unknown as VisualElement<HTMLElement>;

		const config = runExitOutro(node, { context, visualElement });

		expect(values.get('opacity')?.animation).toBe(animation);
		expect(config.duration).toBe(391);
	});

	it('keeps presence active until a retained layout outro finishes', async () => {
		const node = document.createElement('div');
		document.body.appendChild(node);
		const { complete, context } = createContext();
		const { visualElement } = createVisualElement(node, { duration: 1 });

		const config = runExitOutro(node, { context, visualElement });
		await Promise.resolve();

		expect(complete).not.toHaveBeenCalled();
		config.tick?.(0, 1);
		expect(complete).toHaveBeenCalledTimes(1);
	});

	it('captures an interrupted shared-layout target before Svelte keyed teardown', () => {
		const node = document.createElement('div');
		document.body.appendChild(node);
		const { context } = createContext();
		const { projection, root, visualElement } = createVisualElement(node, { duration: 1 });
		projection.instance = node;
		projection.layout = {
			animationId: 1,
			layoutBox: { x: { min: 200, max: 500 }, y: { min: 150, max: 450 } },
			measuredBox: { x: { min: 200, max: 500 }, y: { min: 150, max: 450 } },
			latestValues: {},
			source: 1,
		};
		projection.target = {
			x: { min: 150, max: 350 },
			y: { min: 125, max: 375 },
		};
		projection.currentAnimation = {} as IProjectionNode<unknown>['currentAnimation'];
		projection.measure = vi.fn(() => projection.layout!);
		root.isUpdateBlocked = () => false;
		root.nodes = { forEach: (callback: (node: IProjectionNode<unknown>) => void) => callback(projection) } as never;

		motionExitOutro(node, { context, visualElement });

		expect(projection.snapshot?.layoutBox).toEqual(projection.target);
		expect(projection.snapshot?.measuredBox).toEqual(projection.target);
		expect(projection.snapshot?.layoutBox).not.toBe(projection.target);
	});

	it('restores and remeasures presence when Svelte aborts an outro and reuses the keyed node', async () => {
		const node = document.createElement('div');
		document.body.appendChild(node);
		const { context } = createContext();
		const { didUpdate, projection, visualElement } = createVisualElement(node, { duration: 1 });
		const presenceLayoutInvalidation = createReactiveInvalidation();
		const originalPresence = {
			id: 'original',
			isPresent: true,
			register: () => () => undefined,
			presenceLayoutInvalidation,
		};
		visualElement.presenceContext = originalPresence;

		motionExitOutro(node, { context, visualElement });
		expect(visualElement.presenceContext?.isPresent).toBe(false);
		expect(visualElement.presenceContext?.presenceLayoutInvalidation).toBe(presenceLayoutInvalidation);

		motionEnterIntro(node, { context, visualElement });

		expect(visualElement.presenceContext).toBe(originalPresence);
		expect(visualElement.prevPresenceContext).toBeUndefined();
		expect(projection.isPresent).toBe(true);
		expect(projection.willUpdate).toHaveBeenCalledTimes(2);
		expect(projection.promote).toHaveBeenCalledTimes(1);
		expect(didUpdate).not.toHaveBeenCalled();
		await new Promise<void>((resolve) => queueMicrotask(resolve));
		expect(didUpdate).toHaveBeenCalledTimes(1);
	});

	it('releases the leaked exit completion when Svelte aborts a layout outro before tick(0)', async () => {
		const node = document.createElement('div');
		document.body.appendChild(node);
		const { complete, context } = createContext();
		const { visualElement } = createVisualElement(node, { duration: 1 });
		const originalPresence = {
			id: 'original',
			isPresent: true,
			register: () => () => undefined,
		};
		visualElement.presenceContext = originalPresence;

		motionExitOutro(node, { context, visualElement });
		await Promise.resolve();

		expect(complete).not.toHaveBeenCalled();
		motionEnterIntro(node, { context, visualElement });

		expect(complete).toHaveBeenCalledTimes(1);
		expect(complete).toHaveBeenCalledWith(expect.any(String), false);
	});

	it('keeps a popLayout child out of flow for the whole time Svelte retains it', async () => {
		const node = document.createElement('div');
		document.body.appendChild(node);
		const { context } = createContext(true, 'popLayout');
		const { visualElement } = createVisualElement(node, { duration: 1 });

		const config = runExitOutro(node, { context, visualElement });
		expect(node.dataset.motionPopId).toBeDefined();

		// Svelte calls tick(0) when the transition ends but keeps the node
		// mounted afterwards. Releasing here would drop a tall exiting child
		// back into its parent's flow and shove everything below it.
		config.tick?.(0, 1);
		expect(node.dataset.motionPopId).toBeDefined();

		flushPendingMotionExitLayout(node);
		expect(node.dataset.motionPopId).toBeUndefined();
	});

	it('does not leak a popLayout stylesheet when the exit never completes', () => {
		const node = document.createElement('div');
		document.body.appendChild(node);
		const { context } = createContext(true, 'popLayout');
		const { visualElement } = createVisualElement(node, { duration: 1 });

		const before = document.querySelectorAll('style[data-motion-pop-style]').length;
		motionExitOutro(node, { context, visualElement });
		expect(document.querySelectorAll('style[data-motion-pop-style]')).toHaveLength(before + 1);

		// Torn down mid-flight, with no tick(0) — the case that used to leave a
		// <style> element behind on every interrupted navigation.
		flushPendingMotionExitLayout(node);
		expect(document.querySelectorAll('style[data-motion-pop-style]')).toHaveLength(before);
	});

	it('leaves a nested popLayout child in flow inside an exiting ancestor', () => {
		const parent = document.createElement('div');
		const child = document.createElement('div');
		parent.appendChild(child);
		document.body.appendChild(parent);
		const { context } = createContext(true, 'popLayout');
		const parentElement = createVisualElement(parent, { duration: 1 });
		const childElement = createVisualElement(child, { duration: 1 });

		motionExitOutro(parent, { context, visualElement: parentElement.visualElement });
		motionExitOutro(child, { context, visualElement: childElement.visualElement });

		// The ancestor is pinned and removed whole, so the child has nothing to
		// gain from leaving the flow and plenty to scramble by doing so.
		expect(parent.dataset.motionPopId).toBeDefined();
		expect(child.dataset.motionPopId).toBeUndefined();
	});

	it('flushes the final layout after outro cleanup instead of styling the mounted exit node', async () => {
		const node = document.createElement('div');
		document.body.appendChild(node);
		const { context } = createContext();
		const { update, visualElement } = createVisualElement(node, { duration: 1 });

		const config = runExitOutro(node, { context, visualElement });
		config.tick?.(0, 1);
		flushPendingMotionExitLayout(node);

		expect(update).not.toHaveBeenCalled();
		await new Promise<void>((resolve) => queueMicrotask(resolve));
		expect(update).toHaveBeenCalledTimes(1);
	});

	it('updates only the exiting projection when presence does not affect layout', async () => {
		const node = document.createElement('div');
		document.body.appendChild(node);
		const { context } = createContext(false);
		const { projection, root, update, visualElement } = createVisualElement(node, { duration: 1 });
		const siblingWillUpdate = vi.fn();
		const sibling = {
			options: { layout: true },
			willUpdate: siblingWillUpdate,
		} as unknown as IProjectionNode<unknown>;
		root.nodes = {
			forEach(callback: (projectionNode: IProjectionNode<unknown>) => void) {
				callback(projection);
				callback(sibling);
			},
		} as never;

		const config = runExitOutro(node, { context, visualElement });
		config.tick?.(0, 1);
		flushPendingMotionExitLayout(node);
		await new Promise<void>((resolve) => queueMicrotask(resolve));

		expect(projection.willUpdate).toHaveBeenCalledTimes(2);
		expect(siblingWillUpdate).not.toHaveBeenCalled();
		expect(update).toHaveBeenCalledTimes(1);
	});

	it('does not retain or popLayout-pin a layout-only node without layoutId or exit', () => {
		const node = document.createElement('p');
		document.body.appendChild(node);
		const { context, reserve } = createContext(true, 'popLayout');
		const { projection, visualElement } = createVisualElement(node, { duration: 1 });
		projection.options = {
			layout: 'position',
			transition: { duration: 1 },
		};

		const beforeStyles = document.querySelectorAll('style[data-motion-pop-style]').length;
		const config = runExitOutro(node, { context, visualElement });

		expect(config.duration).toBe(0);
		expect(reserve).not.toHaveBeenCalled();
		expect(node.dataset.motionPopId).toBeUndefined();
		expect(node.style.pointerEvents).toBe('');
		expect(document.querySelectorAll('style[data-motion-pop-style]')).toHaveLength(beforeStyles);
	});

	it('runs a Svelte transition passed on props.transition for standalone enter and exit without AnimatePresence', () => {
		const node = document.createElement('div');
		document.body.appendChild(node);
		const css = vi.fn((t: number) => `opacity: ${t}`);
		const svelteTransition = vi.fn((_el: Element, params?: { duration?: number; delay?: number }) => ({
			delay: params?.delay ?? 25,
			duration: params?.duration ?? 320,
			css,
		}));

		const visualElement = {
			current: node,
			projection: undefined,
			presenceContext: null,
			prevPresenceContext: undefined,
			animationState: { setActive: vi.fn(() => Promise.resolve()) },
			values: new Map(),
			children: new Set(),
			getProps: () => ({ transition: [svelteTransition, { duration: 280, delay: 40 }] }),
			getDefaultTransition: () => undefined,
		} as unknown as VisualElement<HTMLElement>;

		const introThunk = motionEnterIntro(node, { context: null, visualElement });
		const introConfig = typeof introThunk === 'function' ? introThunk() : introThunk;
		expect(introConfig.duration).toBe(280);
		expect(introConfig.delay).toBe(40);
		expect(introConfig.css).toBe(css);
		expect(svelteTransition).toHaveBeenCalledWith(node, { duration: 280, delay: 40 }, { direction: 'in' });

		const exitResult = motionExitOutro(node, { context: null, visualElement });
		const exitConfig = typeof exitResult === 'function' ? exitResult() : exitResult;
		expect(exitConfig.duration).toBe(280);
		expect(exitConfig.delay).toBe(40);
		expect(exitConfig.css).toBe(css);
		expect(svelteTransition).toHaveBeenCalledWith(node, { duration: 280, delay: 40 }, { direction: 'out' });
	});

	it('coordinates Svelte transition exits with AnimatePresence and keeps the completion clock linear', async () => {
		const node = document.createElement('div');
		document.body.appendChild(node);
		const { complete, context, reserve } = createContext(true, 'popLayout');
		const svelteTick = vi.fn();
		const css = vi.fn((t: number) => `opacity: ${t}`);
		const earlyClampEasing = (p: number) => Math.min(2 * p, 1);
		const svelteTransition = vi.fn(() => ({
			delay: 50,
			duration: 300,
			easing: earlyClampEasing,
			css,
			tick: svelteTick,
		}));

		const visualElement = {
			current: node,
			projection: undefined,
			presenceContext: null,
			prevPresenceContext: undefined,
			animationState: { setActive: vi.fn(() => Promise.resolve()) },
			values: new Map(),
			children: new Set(),
			getProps: () => ({ transition: svelteTransition }),
			getDefaultTransition: () => undefined,
		} as unknown as VisualElement<HTMLElement>;

		const rawConfig = motionExitOutro(node, { context, visualElement });
		const config = typeof rawConfig === 'function' ? rawConfig() : rawConfig;
		expect(config.delay).toBe(50);
		expect(config.duration).toBe(300);
		// Lifecycle clock stays linear so eased t === 0 mid-outro cannot complete early
		expect(config.easing).toBeUndefined();
		expect(reserve).toHaveBeenCalledWith(350);
		expect(node.dataset.motionPopId).toBeDefined();

		// exitAnimation resolved immediately (no Motion exit prop), but Svelte outro is still running
		await Promise.resolve();
		expect(complete).not.toHaveBeenCalled();

		// Halfway through linear outro: earlyClampEasing(0.5) === 1 => easedT === 0, easedU === 1
		expect(config.css?.(0.5, 0.5)).toBe('opacity: 0');
		config.tick?.(0.5, 0.5);
		expect(svelteTick).toHaveBeenCalledWith(0, 1);
		expect(complete).not.toHaveBeenCalled();

		// Only true linear end (t === 0) finishes the outro
		config.tick?.(0, 1);
		expect(svelteTick).toHaveBeenLastCalledWith(0, 1);
		expect(complete).toHaveBeenCalledTimes(1);
		expect(complete).toHaveBeenCalledWith(expect.any(String), true);
	});

	it('skips Svelte intro only on first mount when initial={false}, allowing reversed exits to animate back in', () => {
		const node = document.createElement('div');
		document.body.appendChild(node);
		const svelteTransition = vi.fn(() => ({ delay: 20, duration: 250 }));

		const skippedElement = {
			current: node,
			projection: undefined,
			presenceContext: null,
			blockInitialAnimation: false,
			getProps: () => ({ initial: false, transition: svelteTransition }),
		} as unknown as VisualElement<HTMLElement>;

		const firstThunk = motionEnterIntro(node, { context: null, visualElement: skippedElement });
		const firstConfig = typeof firstThunk === 'function' ? firstThunk() : firstThunk;
		expect(firstConfig.duration).toBe(0);
		expect(svelteTransition).not.toHaveBeenCalled();

		// Subsequent re-entry on the same node animates normally
		const reentryThunk = motionEnterIntro(node, { context: null, visualElement: skippedElement });
		const reentryConfig = typeof reentryThunk === 'function' ? reentryThunk() : reentryThunk;
		expect(reentryConfig.duration).toBe(250);
		expect(reentryConfig.delay).toBe(20);
		expect(svelteTransition).toHaveBeenCalledTimes(1);
	});

	it('resolves deferred native intro factory before wait-mode hides the node, and applies wait delay', () => {
		const waitNode = document.createElement('div');
		document.body.appendChild(waitNode);
		const displayDuringFactory: string[] = [];
		const deferredIntro = vi.fn(() => () => {
			displayDuringFactory.push(waitNode.style.display);
			return { delay: 20, duration: 250 };
		});

		const waitContext: MotionOutroContext = {
			custom: undefined,
			mode: 'wait',
			presenceAffectsLayout: true,
			begin: () => vi.fn(),
			reserve: vi.fn(),
			remaining: () => 400,
			waitForExit: () => Promise.resolve(),
		};

		const waitElement = {
			current: waitNode,
			projection: undefined,
			presenceContext: null,
			blockInitialAnimation: false,
			getProps: () => ({ transition: deferredIntro }),
		} as unknown as VisualElement<HTMLElement>;

		const waitThunk = motionEnterIntro(waitNode, { context: waitContext, visualElement: waitElement });
		// Node is not hidden yet before the deferred factory measures it
		expect(waitNode.style.display).not.toBe('none');

		const waitConfig = typeof waitThunk === 'function' ? waitThunk() : waitThunk;
		expect(displayDuringFactory).toEqual(['']);
		expect(waitNode.style.display).toBe('none');
		expect(waitConfig.duration).toBe(250);
		expect(waitConfig.delay).toBe(420);
	});

	it('defers factory-returning native outro resolution (e.g. crossfade) until after registration', () => {
		const node = document.createElement('div');
		document.body.appendChild(node);
		const { context, reserve } = createContext();
		const events: string[] = [];
		const crossfadeLike = vi.fn(() => {
			events.push('register-out');
			return () => {
				events.push('resolve-out');
				return { duration: 300 };
			};
		});

		const visualElement = {
			current: node,
			projection: undefined,
			presenceContext: null,
			prevPresenceContext: undefined,
			animationState: { setActive: vi.fn(() => Promise.resolve()) },
			values: new Map(),
			children: new Set(),
			getProps: () => ({ transition: crossfadeLike }),
			getDefaultTransition: () => undefined,
		} as unknown as VisualElement<HTMLElement>;

		// Standalone without context preserves the factory thunk
		const standaloneResult = motionExitOutro(node, { context: null, visualElement });
		expect(typeof standaloneResult).toBe('function');
		expect(events).toEqual(['register-out']);
		const standaloneConfig = (standaloneResult as () => { duration?: number })();
		expect(events).toEqual(['register-out', 'resolve-out']);
		expect(standaloneConfig.duration).toBe(300);

		// With AnimatePresence context: registers synchronously, resolves factory inside returned thunk
		events.length = 0;
		const presenceResult = motionExitOutro(node, { context, visualElement });
		expect(typeof presenceResult).toBe('function');
		expect(events).toEqual(['register-out']);
		expect(reserve).not.toHaveBeenCalled();

		// Incoming peer registers before Svelte calls the outro thunk
		events.push('register-in');
		const presenceConfig = (presenceResult as () => { duration?: number })();
		expect(events).toEqual(['register-out', 'register-in', 'resolve-out']);
		expect(presenceConfig.duration).toBe(300);
		expect(reserve).toHaveBeenCalledWith(300);
	});

	it('preserves native Svelte transition timing when combined with a longer Motion exit', () => {
		const node = document.createElement('div');
		document.body.appendChild(node);
		const { context } = createContext();
		const svelteTick = vi.fn();
		const css = vi.fn((t: number) => `opacity: ${t}`);
		const instantFade = vi.fn(() => ({ duration: 0, css, tick: svelteTick }));

		const { visualElement } = createVisualElement(node, { duration: 1 });
		visualElement.getProps = () => ({
			exit: { x: 100, transition: { duration: 1 } },
			transition: instantFade,
		});

		const rawInstant = motionExitOutro(node, { context, visualElement });
		const instantConfig = typeof rawInstant === 'function' ? rawInstant() : rawInstant;
		expect(instantConfig.duration).toBeGreaterThanOrEqual(1000);
		// Instant Svelte transition holds final state (t=0, u=1) instead of stretching across 1000ms
		expect(instantConfig.css?.(0.75, 0.25)).toBe('opacity: 0');
		instantConfig.tick?.(0.75, 0.25);
		expect(svelteTick).toHaveBeenCalledWith(0, 1);

		// Shorter positive Svelte duration (200ms) inside a 1000ms Motion exit finishes at 200ms and holds
		const shortCss = vi.fn((t: number) => `opacity: ${t}`);
		const shortFade = vi.fn(() => ({ delay: 0, duration: 200, css: shortCss }));
		const node2 = document.createElement('div');
		document.body.appendChild(node2);
		const { visualElement: ve2 } = createVisualElement(node2, { duration: 1 });
		ve2.getProps = () => ({
			exit: { x: 100, transition: { duration: 1 } },
			transition: shortFade,
		});

		const rawShort = motionExitOutro(node2, { context, visualElement: ve2 });
		const shortConfig = typeof rawShort === 'function' ? rawShort() : rawShort;
		const d = shortConfig.duration ?? 1000;
		// At 100ms elapsed (halfway through the 200ms fade): t = 0.5
		const u100 = 100 / d;
		expect(shortConfig.css?.(1 - u100, u100)).toBe('opacity: 0.5');
		// At 500ms elapsed (well past 200ms): holds final state t = 0
		const u500 = 500 / d;
		expect(shortConfig.css?.(1 - u500, u500)).toBe('opacity: 0');
	});
});
