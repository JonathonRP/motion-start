/** 
based on framer-motion@11.11.11,
Copyright (c) 2018 Framer B.V.
*/

import { isKeyframesTarget } from '../animation/utils/is-keyframes-target.js';
import type { SingleTarget, ValueTarget } from '../types.js';

export const resolveFinalValueInKeyframes = (v: ValueTarget): SingleTarget => {
	// TODO maybe throw if v.length - 1 is placeholder token?
	return isKeyframesTarget(v) ? v[v.length - 1] || 0 : v;
};
