/**
based on motion@12,
Copyright (c) 2018 Framer B.V.
*/

import { millisecondsToSeconds } from '../../../utils/time-conversion.js';
import { NativeAnimation } from './NativeAnimation.js';

/**
 * Thin adapter wrapping an already-running Web Animation (for example,
 * from optimized-appear handoff or external WAAPI timelines) in the
 * NativeAnimation / WithPromise playback controls interface.
 */
export class NativeAnimationWrapper extends NativeAnimation {
	constructor(animation: Animation) {
		super();

		this.animation = animation;

		if (animation.playState === 'finished') {
			this.finishedState = true;
			this.notifyFinished();
			return;
		}

		const existingOnFinish = animation.onfinish;
		animation.onfinish = (event) => {
			existingOnFinish?.call(animation, event);
			this.finishedState = true;
			this.notifyFinished();
		};
	}

	get duration() {
		const effectDuration = this.animation?.effect?.getTiming().duration;
		return typeof effectDuration === 'number' ? millisecondsToSeconds(effectDuration) : 0;
	}
}
