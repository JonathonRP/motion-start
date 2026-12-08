import { describe, expect, test } from 'vitest';
import * as resolveValue from '../resolve-value.js';
import { resolveFinalValueInKeyframes } from '../resolve-value.js';

describe('resolve-value', () => {
	test('resolves single targets as-is', () => {
		expect(resolveFinalValueInKeyframes(42)).toBe(42);
		expect(resolveFinalValueInKeyframes('100px')).toBe('100px');
	});

	test('resolves the final value of keyframe arrays', () => {
		expect(resolveFinalValueInKeyframes([0, 50, 100])).toBe(100);
		expect(resolveFinalValueInKeyframes([null, '50%', '100%'])).toBe('100%');
	});

	test('falls back to 0 when the final keyframe is null', () => {
		expect(resolveFinalValueInKeyframes([10, null])).toBe(0);
	});

	test('does not export removed isCustomValue helper', () => {
		expect('isCustomValue' in resolveValue).toBe(false);
	});
});
