/** 
based on framer-motion@11.11.11,
Copyright (c) 2018 Framer B.V.
*/

import { scrapeMotionValuesFromProps } from './utils/scrape-motion-values.svelte.js';
import type { SVGDimensions, SVGRenderState } from './types.js';
import { DOMVisualElement } from '../dom/DOMVisualElement.js';
import type { DOMVisualElementOptions } from '../dom/types.js';
import { camelToDash } from '../dom/utils/camel-to-dash.js';
import { isCSSVariableName } from '../dom/utils/is-css-variable.js';
import { camelCaseAttributes } from './utils/camel-case-attrs.js';
import { transformProps } from '../html/utils/transform.js';
import { buildTransform } from '../html/utils/build-transform.js';
import {
	buildTransformOrigin,
	DIRTY_SVG_PATH,
	DIRTY_TRANSFORM,
	DIRTY_TRANSFORM_ORIGIN,
	formatStyleValue,
	hasOriginValues,
	hasTransformValues,
	isOriginKey,
	isSVGPathKey,
} from '../dom/dirty-slots.js';
import { getDefaultValueType } from '../dom/value-types/defaults.js';
import type { MotionProps } from '../../motion/types.js';
import type { MotionValue } from '../../value/index.js';
import type { ResolvedValues } from '../types.js';
import { createBox } from '../../projection/geometry/models.js';
import { isSVGTag } from './utils/is-svg-tag.js';
import { calcSVGTransformOrigin } from './utils/transform-origin.js';
import { px } from '../../value/types/numbers/units.js';
import { cancelFrame, frame } from '../../frameloop/index.js';
import type { VisualElement } from '../VisualElement.svelte.js';

export class SVGVisualElement extends DOMVisualElement<SVGElement, SVGRenderState, DOMVisualElementOptions> {
	type = 'svg';

	isSVGTag = false;

	private dimensions?: SVGDimensions;
	private hasRenderedTransform = false;
	private hasRenderedTransformOrigin = false;
	private transformCache: ResolvedValues = {};

	getBaseTargetFromProps(props: MotionProps, key: string): string | number | MotionValue<any> | undefined {
		return props[key as keyof MotionProps];
	}

	readValueFromInstance(instance: SVGElement, key: string) {
		if (transformProps.has(key)) {
			const defaultType = getDefaultValueType(key);
			return defaultType ? defaultType.default || 0 : 0;
		}
		key = !camelCaseAttributes.has(key) ? camelToDash(key) : key;
		return instance.getAttribute(key);
	}

	measureInstanceViewportBox = createBox;

	scrapeMotionValuesFromProps(props: MotionProps, prevProps: MotionProps, visualElement: VisualElement<SVGElement>) {
		return scrapeMotionValuesFromProps(props, prevProps, visualElement);
	}

	private measureDimensions = () => {
		const instance = this.current;
		if (!instance) return;

		try {
			this.dimensions =
				typeof (instance as SVGGraphicsElement).getBBox === 'function'
					? (instance as SVGGraphicsElement).getBBox()
					: (instance.getBoundingClientRect() as DOMRect);
		} catch {
			// Most likely trying to measure an unrendered element under Firefox
			this.dimensions = {
				x: 0,
				y: 0,
				width: 0,
				height: 0,
			};
		}

		this.renderState.dimensions = this.dimensions;
		this.dirtySlots |= DIRTY_TRANSFORM | DIRTY_TRANSFORM_ORIGIN;
		this.scheduleRender();
	};

	private clearTransformCache() {
		for (const k in this.transformCache) {
			delete this.transformCache[k];
		}
	}

	private writeComputedTransform(element: SVGElement): boolean {
		const { transformTemplate } = this.props;
		if (transformTemplate) this.clearTransformCache();
		const transform = buildTransform(this.latestValues, this.transformCache, transformTemplate);

		if (transform && transform !== 'none') {
			element.style.transform = transform;
			this.hasRenderedTransform = true;
			return true;
		} else if (transformTemplate) {
			element.style.transform = transform;
			this.hasRenderedTransform = Boolean(transform);
			return Boolean(transform);
		} else if (this.hasRenderedTransform || hasTransformValues(this.latestValues)) {
			element.style.transform = 'none';
			this.hasRenderedTransform = false;
			return true;
		}
		return false;
	}

	private writeAttribute(element: SVGElement, key: string, value: string | number | undefined) {
		if (key === 'attrX') {
			if (value === undefined) element.removeAttribute('x');
			else element.setAttribute('x', String(value));
			return;
		}
		if (key === 'attrY') {
			if (value === undefined) element.removeAttribute('y');
			else element.setAttribute('y', String(value));
			return;
		}
		if (key === 'attrScale') {
			if (value === undefined) element.removeAttribute('scale');
			else element.setAttribute('scale', String(value));
			return;
		}

		const attrName = !camelCaseAttributes.has(key) ? camelToDash(key) : key;
		if (value === undefined) {
			element.removeAttribute(attrName);
		} else {
			element.setAttribute(attrName, String(formatStyleValue(key, value)));
		}
	}

	private writeSVGPath(element: SVGElement) {
		const { pathLength } = this.latestValues;
		if (pathLength === undefined) return;
		const pathSpacing = (this.latestValues.pathSpacing as number | undefined) ?? 1;
		const pathOffset = (this.latestValues.pathOffset as number | undefined) ?? 0;

		element.setAttribute('pathLength', '1');
		element.setAttribute('stroke-dashoffset', px.transform(-pathOffset));
		element.setAttribute('stroke-dasharray', `${px.transform(pathLength as number)} ${px.transform(pathSpacing)}`);
	}

	renderDirty(element: SVGElement, dirtySlots: number, dirtyKeys: ReadonlySet<string>) {
		const { latestValues } = this;

		if (this.isSVGTag) {
			if ((dirtySlots & DIRTY_TRANSFORM) !== 0) {
				if (latestValues.transform) {
					element.style.transform = String(latestValues.transform);
					this.hasRenderedTransform = true;
				} else {
					this.writeComputedTransform(element);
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
				if (key === 'attrX' || key === 'attrY' || key === 'attrScale') continue;
				const value = latestValues[key];
				if (key === 'viewBox') {
					if (value === undefined) element.removeAttribute('viewBox');
					else element.setAttribute('viewBox', String(value));
				} else if (isCSSVariableName(key)) {
					if (value === undefined) element.style.removeProperty(key);
					else element.style.setProperty(key, String(value));
				} else if (value === undefined) {
					style[key] = '';
				} else {
					style[key] = formatStyleValue(key, value);
				}
			}
			return;
		}

		let wroteTransform = false;

		if ((dirtySlots & DIRTY_TRANSFORM) !== 0 && this.dimensions) {
			if (latestValues.transform) {
				element.style.transform = String(latestValues.transform);
				this.hasRenderedTransform = true;
				wroteTransform = true;
			} else {
				wroteTransform = this.writeComputedTransform(element);
			}
		}

		for (const key of dirtyKeys) {
			const value = latestValues[key];
			if (isCSSVariableName(key)) {
				if (value === undefined) element.style.removeProperty(key);
				else element.style.setProperty(key, String(value));
			} else {
				this.writeAttribute(element, key, value);
			}
		}

		if (
			this.dimensions &&
			(wroteTransform ||
				((dirtySlots & DIRTY_TRANSFORM_ORIGIN) !== 0 &&
					(latestValues.originX !== undefined ||
						latestValues.originY !== undefined ||
						this.hasRenderedTransform ||
						this.hasRenderedTransformOrigin)))
		) {
			element.style.transformOrigin = calcSVGTransformOrigin(
				this.dimensions,
				latestValues.originX !== undefined ? latestValues.originX : 0.5,
				latestValues.originY !== undefined ? latestValues.originY : 0.5
			);
			this.hasRenderedTransformOrigin = true;
		} else if ((dirtySlots & DIRTY_TRANSFORM_ORIGIN) !== 0 && latestValues.transformOrigin !== undefined) {
			element.style.transformOrigin = String(latestValues.transformOrigin);
		}

		if ((dirtySlots & DIRTY_SVG_PATH) !== 0) {
			this.writeSVGPath(element);
		}
	}

	renderFull(element: SVGElement) {
		const { latestValues } = this;
		const { transformTemplate } = this.props;

		if (this.isSVGTag) {
			const style = element.style as unknown as Record<string, string | number>;
			let hasTransform = false;
			let hasTransformOrigin = false;

			for (const key in latestValues) {
				const value = latestValues[key];
				if (value === undefined) continue;
				if (key === 'attrX' || key === 'attrY' || key === 'attrScale' || isSVGPathKey(key)) continue;

				if (transformProps.has(key)) {
					hasTransform = true;
				} else if (isOriginKey(key)) {
					hasTransformOrigin = true;
				} else if (key === 'viewBox') {
					element.setAttribute('viewBox', String(value));
				} else if (isCSSVariableName(key)) {
					element.style.setProperty(key, String(value));
				} else {
					style[key] = formatStyleValue(key, value);
				}
			}

			if (!latestValues.transform) {
				if (hasTransform || transformTemplate) {
					this.writeComputedTransform(element);
				} else if (this.hasRenderedTransform) {
					element.style.transform = 'none';
					this.hasRenderedTransform = false;
				}
			}

			if (hasTransformOrigin) {
				element.style.transformOrigin = buildTransformOrigin(latestValues);
			}

			const projectionStyles = this.projection?.getProjectionStyles(undefined);
			if (projectionStyles) {
				Object.assign(element.style, projectionStyles);
			}
			return;
		}

		let hasTransform = false;
		let hasTransformOrigin = false;
		let wroteTransform = false;

		for (const key in latestValues) {
			const value = latestValues[key];
			if (value === undefined || isSVGPathKey(key)) continue;

			if (transformProps.has(key)) {
				hasTransform = true;
			} else if (isOriginKey(key)) {
				hasTransformOrigin = true;
			} else if (key === 'transform') {
				if (this.dimensions) {
					element.style.transform = String(value);
					this.hasRenderedTransform = true;
					wroteTransform = true;
				}
			} else if (isCSSVariableName(key)) {
				element.style.setProperty(key, String(value));
			} else {
				this.writeAttribute(element, key, value);
			}
		}

		if (!latestValues.transform && this.dimensions) {
			if (hasTransform || transformTemplate) {
				wroteTransform = this.writeComputedTransform(element);
			} else if (this.hasRenderedTransform) {
				element.style.transform = 'none';
				this.hasRenderedTransform = false;
				wroteTransform = true;
			}
		}

		if (this.dimensions && (hasTransformOrigin || wroteTransform)) {
			element.style.transformOrigin = calcSVGTransformOrigin(
				this.dimensions,
				latestValues.originX !== undefined ? latestValues.originX : 0.5,
				latestValues.originY !== undefined ? latestValues.originY : 0.5
			);
			this.hasRenderedTransformOrigin = true;
		}

		this.writeSVGPath(element);

		const projectionStyles = this.projection?.getProjectionStyles(undefined);
		if (projectionStyles) {
			Object.assign(element.style, projectionStyles);
		}
	}

	mount(instance: SVGElement) {
		this.isSVGTag = isSVGTag(instance.tagName);
		super.mount(instance);
		this.hasRenderedTransform = hasTransformValues(this.latestValues) || Boolean(this.latestValues.transform);
		if (!this.isSVGTag) {
			frame.read(this.measureDimensions);
		}
	}

	unmount() {
		cancelFrame(this.measureDimensions);
		this.dimensions = undefined;
		this.hasRenderedTransform = false;
		this.hasRenderedTransformOrigin = false;
		super.unmount();
	}
}
