/**
 * Based on framer-motion tests
 * https://github.com/motiondivision/motion
 */

import { describe, test, expect, vi } from 'vitest';
import { transform } from '../transform.js';

describe('transform', () => {
	describe('immediate form', () => {
		test('transforms a value from input range to output range', () => {
			expect(transform(100, [0, 200], [0, 1])).toBe(0.5);
		});

		test('clamps values by default', () => {
			expect(transform(-50, [0, 200], [0, 1])).toBe(0);
			expect(transform(250, [0, 200], [0, 1])).toBe(1);
		});

		test('does not clamp when clamp is false', () => {
			expect(transform(-50, [0, 200], [0, 1], { clamp: false })).toBe(-0.25);
			expect(transform(250, [0, 200], [0, 1], { clamp: false })).toBe(1.25);
		});
	});

	describe('curried form', () => {
		test('returns a function that transforms values', () => {
			const converter = transform([0, 200], [0, 1]);
			expect(converter(100)).toBe(0.5);
		});

		test('clamps values by default', () => {
			const converter = transform([0, 200], [0, 1]);
			expect(converter(-50)).toBe(0);
			expect(converter(250)).toBe(1);
		});

		test('handles complex ranges', () => {
			const converter = transform([-200, -100, 100, 200], [0, 1, 1, 0]);
			expect(converter(-200)).toBe(0);
			expect(converter(-150)).toBe(0.5);
			expect(converter(-100)).toBe(1);
			expect(converter(0)).toBe(1);
			expect(converter(100)).toBe(1);
			expect(converter(150)).toBe(0.5);
			expect(converter(200)).toBe(0);
		});
	});

	describe('output types', () => {
		test('transforms numbers', () => {
			expect(transform(0.5, [0, 1], [0, 100])).toBe(50);
		});

		test('transforms strings with units', () => {
			expect(transform(0.5, [0, 1], ['0px', '100px'])).toBe('50px');
		});
	});

	describe('mixer option', () => {
		test('supports a custom mixer in immediate form', () => {
			const result = transform(0.5, [0, 1], [{ value: 0 }, { value: 10 }], {
				mixer: (from, to) => (p) => ({ value: from.value + (to.value - from.value) * p * 2 }),
			});
			expect(result).toEqual({ value: 10 });
		});

		test('supports a custom mixer in curried form', () => {
			const converter = transform([0, 1], ['a', 'b'], {
				mixer: (from, to) => (p) => `${from}->${to}@${p}`,
			});
			expect(converter(0.25)).toBe('a->b@0.25');
		});

		test('does not automatically invoke .mix() on output values', () => {
			const mixSpy = vi.fn(() => () => ({ x: 999 }));
			const from = { x: 0, mix: mixSpy };
			const to = { x: 100, mix: mixSpy };

			const result = transform(0.5, [0, 1], [from, to]);

			expect(mixSpy).not.toHaveBeenCalled();
			expect(result.x).toBe(50);
		});
	});
});
