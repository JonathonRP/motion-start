/** 
based on framer-motion@11.11.11,
Copyright (c) 2018 Framer B.V.
*/

import type { HTMLAttributes } from 'svelte/elements';
import type { MotionProps } from '../../motion/types.js';
import { isForcedMotionValue } from '../../motion/utils/is-forced-motion-value.js';
import type { MotionValue } from '../../value/index.js';
import { isMotionValue } from '../../value/utils/is-motion-value.js';
import type { ResolvedValues } from '../types.js';
import { buildHTMLStyles } from './utils/build-styles.js';

type HTMLProps = Omit<HTMLAttributes<HTMLElement>, keyof MotionProps> & MotionProps;

export function copyRawValuesOnly(
	target: ResolvedValues,
	source: { [key: string]: string | number | MotionValue },
	props: MotionProps
) {
	for (const key in source) {
		if (!isMotionValue(source[key]) && !isForcedMotionValue(key, props)) {
			target[key] = source[key] as string | number;
		}
	}
}

function useStyle(props: MotionProps, visualState: ResolvedValues): ResolvedValues {
	const styleProp = props.style;
	const style: ResolvedValues = {};

	/**
	 * Copy non-Motion Values straight into style
	 */
	if (styleProp) {
		copyRawValuesOnly(style, styleProp as any, props);
	}

	const { style: motionStyle, vars } = buildHTMLStyles(visualState, props.transformTemplate);
	Object.assign(style, vars, motionStyle);

	return style;
}

export function useHTMLProps(props: () => HTMLProps, visualState: () => ResolvedValues) {
	// The `any` isn't ideal but it is the type of createElement props argument
	return () => {
		const currentProps = props();
		const currentVisualState = visualState();
		const htmlProps: { draggable?: boolean; tabIndex?: number; style?: ResolvedValues } = {};
		const style = useStyle(currentProps, currentVisualState);

		if (currentProps.drag && currentProps.dragListener !== false) {
			// Disable the ghost element when a user drags
			htmlProps.draggable = false;

			// Disable text selection
			style.userSelect = style.WebkitUserSelect = style.WebkitTouchCallout = 'none';

			// Disable scrolling on the draggable direction
			style.touchAction = currentProps.drag === true ? 'none' : `pan-${currentProps.drag === 'x' ? 'y' : 'x'}`;
		}

		if (
			currentProps.tabindex === undefined &&
			(currentProps.onTap || currentProps.onTapStart || currentProps.whileTap)
		) {
			htmlProps.tabIndex = 0;
		}

		htmlProps.style = style;

		return htmlProps;
	};
}
