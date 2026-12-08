/** 
based on framer-motion@11.11.11,
Copyright (c) 2018 Framer B.V.
*/

import type { MotionValue } from '../index.js';
import { isMotionValue } from './is-motion-value.js';

/**
 * If the provided value is a MotionValue, this returns the actual value, otherwise just the value itself
 *
 * TODO: Remove and move to library
 *
 * @internal
 */
function resolveMotionValue(value: string | number | MotionValue): string | number;
function resolveMotionValue(value?: string | number | MotionValue): string | number | undefined;
function resolveMotionValue(value?: string | number | MotionValue): string | number | undefined {
	return isMotionValue(value) ? value.get() : value;
}

export { resolveMotionValue };
