/** 
based on framer-motion@11.11.11,
Copyright (c) 2018 Framer B.V.
*/

import type { Component, Snippet } from 'svelte';
import type { MotionProps } from '../../motion/types.js';
import { copyRawValuesOnly } from '../html/use-props.svelte.js';
import type { ResolvedValues } from '../types.js';
import { buildSVGAttrs } from './utils/build-attrs.js';
import { isSVGTag } from './utils/is-svg-tag.js';

export function useSvgProps(
	props: () => MotionProps,
	visualState: () => ResolvedValues,
	_isStatic: boolean,
	Component: string | Component<{ children: Snippet | Component }>
) {
	const isSvg = isSVGTag(Component);

	const visualProps = () => {
		const currentProps = props();
		const currentVisualState = visualState();
		const { attrs, style } = buildSVGAttrs(currentVisualState, isSvg, currentProps.transformTemplate);
		let mergedStyle = style;

		if (currentProps.style) {
			mergedStyle = {};
			copyRawValuesOnly(mergedStyle, currentProps.style as any, currentProps);
			Object.assign(mergedStyle, style);
		}

		const svgProps = attrs as { [key: string]: string | number | ResolvedValues; style: ResolvedValues };
		svgProps.style = mergedStyle;

		return svgProps;
	};

	return visualProps;
}
