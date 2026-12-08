/** 
based on framer-motion@11.11.11,
Copyright (c) 2018 Framer B.V.
*/

import type { HTMLRenderState } from './types.js';
import type { DOMVisualElementOptions } from '../dom/types.js';
import { isCSSVariableName } from '../dom/utils/is-css-variable.js';
import { transformProps } from './utils/transform.js';
import { scrapeMotionValuesFromProps } from './utils/scrape-motion-values.svelte.js';
import { buildTransform } from './utils/build-transform.js';
import {
	buildTransformOrigin,
	DIRTY_TRANSFORM,
	DIRTY_TRANSFORM_ORIGIN,
	formatStyleValue,
	hasOriginValues,
	hasTransformValues,
	isOriginKey,
} from '../dom/dirty-slots.js';
import { getDefaultValueType } from '../dom/value-types/defaults.js';
import { measureViewportBox } from '../../projection/utils/measure.js';
import type { MotionProps } from '../../motion/types.js';
import type { Box } from '../../projection/geometry/types.js';
import { DOMVisualElement } from '../dom/DOMVisualElement.js';
import type { MotionConfigContext } from '../../context/MotionConfigContext.svelte.js';
import { isMotionValue } from '../../value/utils/is-motion-value.js';
import type { ResolvedValues } from '../types.js';
import type { VisualElement } from '../VisualElement.svelte.js';

export function getComputedStyle(element: HTMLElement) {
	return window.getComputedStyle(element);
}

export class HTMLVisualElement extends DOMVisualElement<HTMLElement, HTMLRenderState, DOMVisualElementOptions> {
	type = 'html';

	private hasRenderedTransform = false;
	private transformCache: ResolvedValues = {};

	readValueFromInstance(instance: HTMLElement, key: string): string | number | null | undefined {
		if (transformProps.has(key)) {
			const defaultType = getDefaultValueType(key);
			return defaultType ? defaultType.default || 0 : 0;
		} else {
			const computedStyle = getComputedStyle(instance);
			const value =
				(isCSSVariableName(key)
					? computedStyle.getPropertyValue(key)
					: computedStyle[key as keyof typeof computedStyle]) || 0;

			return typeof value === 'string' ? value.trim() : (value as number);
		}
	}

	measureInstanceViewportBox(
		instance: HTMLElement,
		{ transformPagePoint }: MotionProps & Partial<MotionConfigContext>
	): Box {
		return measureViewportBox(instance, transformPagePoint);
	}

	scrapeMotionValuesFromProps(props: MotionProps, prevProps: MotionProps, visualElement: VisualElement<HTMLElement>) {
		return scrapeMotionValuesFromProps(props, prevProps, visualElement);
	}

	childSubscription?: VoidFunction;
	handleChildMotionValue() {
		if (this.childSubscription) {
			this.childSubscription();
			delete this.childSubscription;
		}

		const { children } = this.props;
		if (isMotionValue(children)) {
			this.childSubscription = children.on('change', (latest) => {
				if (this.current) this.current.textContent = `${latest}`;
			});
		}
	}

	mount(instance: HTMLElement) {
		super.mount(instance);
		this.hasRenderedTransform = hasTransformValues(this.latestValues) || Boolean(this.latestValues.transform);
	}

	unmount() {
		this.hasRenderedTransform = false;
		super.unmount();
	}

	private clearTransformCache() {
		for (const k in this.transformCache) {
			delete this.transformCache[k];
		}
	}

	renderDirty(element: HTMLElement, dirtySlots: number, dirtyKeys: ReadonlySet<string>) {
		const { latestValues } = this;
		const { transformTemplate } = this.props;

		if ((dirtySlots & DIRTY_TRANSFORM) !== 0) {
			if (latestValues.transform) {
				element.style.transform = String(latestValues.transform);
				this.hasRenderedTransform = true;
			} else {
				if (transformTemplate) this.clearTransformCache();
				const transform = buildTransform(latestValues, this.transformCache, transformTemplate);

				if (transform && transform !== 'none') {
					element.style.transform = transform;
					this.hasRenderedTransform = true;
				} else if (transformTemplate) {
					element.style.transform = transform;
					this.hasRenderedTransform = Boolean(transform);
				} else if (this.hasRenderedTransform || hasTransformValues(latestValues)) {
					element.style.transform = 'none';
					this.hasRenderedTransform = false;
				}
			}
		}

		if ((dirtySlots & DIRTY_TRANSFORM_ORIGIN) !== 0) {
			if (hasOriginValues(latestValues)) {
				element.style.transformOrigin = buildTransformOrigin(latestValues);
			} else if (latestValues.transformOrigin !== undefined) {
				element.style.transformOrigin = String(formatStyleValue('transformOrigin', latestValues.transformOrigin));
			} else {
				element.style.transformOrigin = '';
			}
		}

		const style = element.style as unknown as Record<string, string | number>;
		for (const key of dirtyKeys) {
			const value = latestValues[key];
			if (isCSSVariableName(key)) {
				if (value === undefined) {
					element.style.removeProperty(key);
				} else {
					element.style.setProperty(key, String(value));
				}
			} else if (value === undefined) {
				style[key] = '';
			} else {
				style[key] = formatStyleValue(key, value);
			}
		}
	}

	renderFull(element: HTMLElement) {
		const { latestValues } = this;
		const { transformTemplate } = this.props;
		const style = element.style as unknown as Record<string, string | number>;
		let hasTransform = false;
		let hasTransformOrigin = false;

		for (const key in latestValues) {
			const value = latestValues[key];
			if (value === undefined) continue;

			if (transformProps.has(key)) {
				hasTransform = true;
			} else if (isCSSVariableName(key)) {
				element.style.setProperty(key, String(value));
			} else if (isOriginKey(key)) {
				hasTransformOrigin = true;
			} else {
				style[key] = formatStyleValue(key, value);
			}
		}

		if (!latestValues.transform) {
			if (hasTransform || transformTemplate) {
				if (transformTemplate) this.clearTransformCache();
				const transform = buildTransform(latestValues, this.transformCache, transformTemplate);
				element.style.transform = transform;
				this.hasRenderedTransform = Boolean(transform) && transform !== 'none';
			} else if (this.hasRenderedTransform) {
				element.style.transform = 'none';
				this.hasRenderedTransform = false;
			}
		}

		if (hasTransformOrigin) {
			element.style.transformOrigin = buildTransformOrigin(latestValues);
		}

		const projectionStyles = this.projection?.getProjectionStyles(this.props.style);
		if (projectionStyles) {
			Object.assign(element.style, projectionStyles);
		}
	}
}
