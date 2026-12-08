import { isCSSVariableName } from './utils/is-css-variable.js';
import { getValueAsType } from './value-types/get-as-type.js';
import { numberValueTypes } from './value-types/number.js';
import { transformProps } from '../html/utils/transform.js';
import type { ResolvedValues } from '../types.js';

export const DIRTY_TRANSFORM = 1 << 0;
export const DIRTY_TRANSFORM_ORIGIN = 1 << 1;
export const DIRTY_SVG_PATH = 1 << 2;
export const DIRTY_FULL = 1 << 3;

export function isOriginKey(key: string): boolean {
	return key === 'originX' || key === 'originY' || key === 'originZ';
}

export function hasOriginValues(latestValues: ResolvedValues): boolean {
	return latestValues.originX !== undefined || latestValues.originY !== undefined || latestValues.originZ !== undefined;
}

export function isSVGPathKey(key: string): boolean {
	return key === 'pathLength' || key === 'pathSpacing' || key === 'pathOffset';
}

export function hasTransformValues(latestValues: ResolvedValues): boolean {
	for (const key in latestValues) {
		if (latestValues[key] !== undefined && transformProps.has(key)) {
			return true;
		}
	}
	return false;
}

/**
 * Format a motion value for DOM style output, preserving CSS variables as-is
 * and converting numeric values using their default unit type (e.g. 0 -> "0px").
 */
export function formatStyleValue(key: string, value: string | number): string | number {
	return isCSSVariableName(key) ? value : getValueAsType(value, numberValueTypes[key]);
}

/**
 * Build a CSS `transformOrigin` string from `originX`, `originY`, `originZ`
 * in `latestValues`, matching browser defaults (`50% 50% 0`).
 */
export function buildTransformOrigin(latestValues: ResolvedValues): string {
	const originX = latestValues.originX !== undefined ? formatStyleValue('originX', latestValues.originX) : '50%';
	const originY = latestValues.originY !== undefined ? formatStyleValue('originY', latestValues.originY) : '50%';
	const originZ = latestValues.originZ !== undefined ? formatStyleValue('originZ', latestValues.originZ) : 0;
	return `${originX} ${originY} ${originZ}`;
}
