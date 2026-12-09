/**
based on motion@12,
Copyright (c) 2018 Framer B.V.
*/

import { MotionGlobalConfig } from '../../../../utils/GlobalConfig.js';
import type { ValueAnimationOptionsWithRenderContext } from '../../../types.js';
import { acceleratedValues } from '../../utils/accelerated-values.js';
import { hasBrowserOnlyColors } from './is-browser-color.js';

export const colorProperties = new Set([
	'color',
	'backgroundColor',
	'outlineColor',
	'fill',
	'stroke',
	'borderColor',
	'borderTopColor',
	'borderRightColor',
	'borderBottomColor',
	'borderLeftColor',
]);

/**
 * WAAPI runs on the browser's clock, so on a manual clock every animation
 * runs in JS.
 */
export const supportsWaapi = () =>
	!MotionGlobalConfig.useManualTiming &&
	typeof Element !== 'undefined' &&
	typeof Element.prototype.animate === 'function';

export function canAccelerateOptions(
	options: ValueAnimationOptionsWithRenderContext<any>,
	checkTransformTemplate: boolean
) {
	const owner = options.element ?? options.motionValue?.owner;
	const props = owner?.getProps?.();

	return (
		!props?.onUpdate &&
		!options.hasOnUpdate &&
		(!checkTransformTemplate || !props?.transformTemplate) &&
		options.type !== 'inertia' &&
		options.type !== 'decay'
	);
}

export function supportsBrowserAnimation<T extends string | number>(
	options: ValueAnimationOptionsWithRenderContext<T>
) {
	const { motionValue, element, name, repeatDelay, repeatType, damping, keyframes, driver, isHandoff } = options;

	if (isHandoff || driver) {
		return false;
	}

	const isAccelerated = Boolean(name && acceleratedValues.has(name));

	/**
	 * Most values can't be accelerated at all, so check the name before
	 * looking at the element or its props.
	 */
	if (!isAccelerated && !(name && colorProperties.has(name))) {
		return false;
	}

	const owner = element ?? motionValue?.owner;
	const subject = owner?.current;

	/**
	 * We use instanceof checks instead of isHTMLElement()/isSVGElement()
	 * because we explicitly don't want elements in different timing
	 * contexts (i.e. popups) to be accelerated, as it's not possible to sync
	 * these animations properly with those driven from the main window
	 * frameloop.
	 */
	const isHTMLElementInstance = typeof HTMLElement !== 'undefined' && subject instanceof HTMLElement;
	const isSVGElementInstance = typeof SVGElement !== 'undefined' && subject instanceof SVGElement;
	if (!isHTMLElementInstance && !isSVGElementInstance) {
		return false;
	}

	/**
	 * Keep SVG transform animations on JS so SVGVisualElement computes and
	 * writes the centred SVG transform-origin while animating.
	 */
	if (isSVGElementInstance && name === 'transform') {
		return false;
	}

	return (
		supportsWaapi() &&
		/**
		 * Force WAAPI for color properties with browser-only color formats
		 * (oklch, oklab, lab, lch, etc.) that the JS animation path can't parse.
		 */
		(isAccelerated || hasBrowserOnlyColors(keyframes)) &&
		!repeatDelay &&
		repeatType !== 'mirror' &&
		damping !== 0 &&
		canAccelerateOptions(options, name === 'transform')
	);
}
