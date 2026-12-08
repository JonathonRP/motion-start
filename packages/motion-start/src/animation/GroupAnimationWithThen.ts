/**
based on motion@12,
Copyright (c) 2018 Framer B.V.
*/

import { GroupAnimation } from './GroupAnimation.js';
import type { AnimationPlaybackControls } from './types.js';

export class GroupAnimationWithThen extends GroupAnimation implements AnimationPlaybackControls {
	/**
	 * @deprecated Use `animation.finished` instead.
	 */
	then(onResolve: VoidFunction, onReject?: VoidFunction) {
		return this.finished.then(onResolve, onReject);
	}
}
