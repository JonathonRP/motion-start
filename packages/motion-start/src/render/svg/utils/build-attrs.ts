/** 
based on framer-motion@11.11.11,
Copyright (c) 2018 Framer B.V.
*/

import type { MotionProps } from '../../../motion/types.js';
import { buildHTMLStyles } from '../../html/utils/build-styles.js';
import type { ResolvedValues } from '../../types.js';
import type { SVGDimensions } from '../types.js';
import { buildSVGPath } from './path.js';
import { calcSVGTransformOrigin } from './transform-origin.js';

/**
 * Build SVG visual attributes, like cx and style.transform
 */
export function buildSVGAttrs(
	{ attrX, attrY, attrScale, originX, originY, pathLength, pathSpacing = 1, pathOffset = 0, ...latest }: ResolvedValues,
	isSVGTag: boolean,
	transformTemplate?: MotionProps['transformTemplate'],
	dimensions?: SVGDimensions
): { attrs: ResolvedValues; style: ResolvedValues; vars: ResolvedValues } {
	const { style: htmlStyle, vars } = buildHTMLStyles(latest, transformTemplate);

	/**
	 * For svg tags we just want to make sure viewBox is animatable and treat all the styles
	 * as normal HTML tags.
	 */
	if (isSVGTag) {
		const attrs: ResolvedValues = {};
		if (htmlStyle.viewBox) {
			attrs.viewBox = htmlStyle.viewBox;
		}
		return { attrs, style: htmlStyle, vars };
	}

	const attrs = htmlStyle;
	const style: ResolvedValues = {};

	/**
	 * However, we apply transforms as CSS transforms. So if we detect a transform we take it from attrs
	 * and copy it into style.
	 */
	if (attrs.transform) {
		if (dimensions) style.transform = attrs.transform;
		delete attrs.transform;
	}

	// Parse transformOrigin
	if (dimensions && (originX !== undefined || originY !== undefined || style.transform)) {
		style.transformOrigin = calcSVGTransformOrigin(
			dimensions,
			originX !== undefined ? originX : 0.5,
			originY !== undefined ? originY : 0.5
		);
	}

	// Render attrX/attrY/attrScale as attributes
	if (attrX !== undefined) attrs.x = attrX;
	if (attrY !== undefined) attrs.y = attrY;
	if (attrScale !== undefined) attrs.scale = attrScale;

	// Build SVG path if one has been defined
	if (pathLength !== undefined) {
		buildSVGPath(attrs, pathLength as number, pathSpacing as number, pathOffset as number, false);
	}

	return { attrs, style, vars };
}
