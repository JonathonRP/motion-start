/** 
based on framer-motion@11.11.11,
Copyright (c) 2018 Framer B.V.
*/

import { positionalKeys } from '../../render/dom/utils/unit-conversion.js';
import { transformProps } from '../../render/html/utils/transform.js';
import type { AnimationTypeState } from '../../render/utils/animation-state.js';
import type { VisualElement } from '../../render/VisualElement.svelte.js';
import type { TargetAndTransition } from '../../types.js';
import type { VisualElementAnimationOptions } from './types.js';
import { animateMotionValue } from './motion-value.js';
import { setTarget } from '../../render/utils/setters.js';
import type { AnimationPlaybackControls } from '../types.js';
import { getValueTransition } from '../utils/get-value-transition.js';
import { frame } from '../../frameloop/index.js';
import { getOptimisedAppearId } from '../optimized-appear/get-appear-id.js';
import { addValueToWillChange } from '../../value/use-will-change/add-will-change.js';

/**
 * Decide whether we should block this animation. Previously, we achieved this
 * just by checking whether the key was listed in protectedKeys, but this
 * posed problems if an animation was triggered by afterChildren and protectedKeys
 * had been set to true in the meantime.
 */
function shouldBlockAnimation({ protectedKeys, needsAnimating }: AnimationTypeState, key: string) {
	const shouldBlock = protectedKeys.hasOwnProperty(key) && needsAnimating[key] !== true;

	needsAnimating[key] = false;
	return shouldBlock;
}

export function animateTarget(
	visualElement: VisualElement<unknown>,
	targetAndTransition: TargetAndTransition,
	{ delay = 0, transitionOverride, type }: VisualElementAnimationOptions = {}
): AnimationPlaybackControls[] {
	let { transition = visualElement.getDefaultTransition(), transitionEnd, ...target } = targetAndTransition;

	if (transitionOverride) transition = transitionOverride;

	const animations: AnimationPlaybackControls[] = [];

	const animationTypeState = type && visualElement.animationState && visualElement.animationState.getState()[type];

	for (const key in target) {
		const value = visualElement.getValue(key, visualElement.latestValues[key] ?? null);
		const valueTarget = target[key as keyof typeof target];

		if (valueTarget === undefined || (animationTypeState && shouldBlockAnimation(animationTypeState, key))) {
			continue;
		}

		const valueTransition = {
			delay,
			...getValueTransition(transition || {}, key),
		};

		/**
		 * If this is the first time a value is being animated, check
		 * to see if we're handling off from an existing animation.
		 */
		let isHandoff = false;
		if (window.MotionHandoffAnimation) {
			const appearId = getOptimisedAppearId(visualElement);

			if (appearId) {
				const startTime = window.MotionHandoffAnimation(appearId, key, frame);

				if (startTime !== null) {
					valueTransition.startTime = startTime;
					isHandoff = true;
				}
			}
		}

		addValueToWillChange(visualElement, key);

		value.start(
			animateMotionValue(
				key,
				value,
				valueTarget,
				visualElement.shouldReduceMotion && (positionalKeys.has(key) || transformProps.has(key))
					? { type: false }
					: valueTransition,
				visualElement,
				isHandoff
			)
		);

		const animation = value.animation;

		if (animation) {
			animations.push(animation);
		}
	}

	if (transitionEnd) {
		Promise.all(animations).then(() => {
			frame.update(() => {
				transitionEnd && setTarget(visualElement, transitionEnd);
			});
		});
	}

	return animations;
}
