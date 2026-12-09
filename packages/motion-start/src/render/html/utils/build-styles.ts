/** 
based on framer-motion@11.11.11,
Copyright (c) 2018 Framer B.V.
*/

import type { MotionProps } from '../../../motion/types.js';
import { buildTransformOrigin, formatStyleValue, isOriginKey } from '../../dom/dirty-slots.js';
import { isCSSVariableName } from '../../dom/utils/is-css-variable.js';
import type { ResolvedValues } from '../../types.js';
import { buildTransform } from './build-transform.js';
import { transformProps } from './transform.js';

export function buildHTMLStyles(
	latestValues: ResolvedValues,
	transformTemplate?: MotionProps['transformTemplate']
): { style: ResolvedValues; vars: ResolvedValues } {
	const style: ResolvedValues = {};
	const vars: ResolvedValues = {};

	// Track whether we encounter any transform or transformOrigin values.
	let hasTransform = false;
	let hasTransformOrigin = false;

	/**
	 * Loop over all our latest animated values and decide whether to handle them
	 * as a style or CSS variable.
	 *
	 * Transforms and transform origins are kept separately for further processing.
	 */
	for (const key in latestValues) {
		const value = latestValues[key];

		if (transformProps.has(key)) {
			// If this is a transform, flag to enable further transform processing
			hasTransform = true;
		} else if (isCSSVariableName(key)) {
			vars[key] = value;
		} else if (isOriginKey(key)) {
			// If this is a transform origin, flag and enable further transform-origin processing
			hasTransformOrigin = true;
		} else {
			// Convert the value to its default value type, ie 0 -> "0px"
			style[key] = formatStyleValue(key, value);
		}
	}

	if (!latestValues.transform && (hasTransform || transformTemplate)) {
		style.transform = buildTransform(latestValues, {}, transformTemplate);
	}

	/**
	 * Build a transformOrigin style. Uses the same defaults as the browser for
	 * undefined origins.
	 */
	if (hasTransformOrigin) {
		style.transformOrigin = buildTransformOrigin(latestValues);
	}

	return { style, vars };
}
