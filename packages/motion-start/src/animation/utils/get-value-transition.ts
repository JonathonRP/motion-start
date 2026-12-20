/** 
based on framer-motion@11.11.11,
Copyright (c) 2018 Framer B.V.
*/

import type { MotionTransition } from '../../types.js';
import { resolveMotionTransition } from './svelte-transition.js';

export function getValueTransition(transition: MotionTransition | undefined, key: string) {
	const resolved = resolveMotionTransition(transition);
	if (!resolved) return undefined;
	return resolved[key as keyof typeof resolved] || (resolved as Record<string, unknown>).default || resolved;
}
