/**
 * Based on motion@12
 * https://github.com/motiondivision/motion
 * Copyright (c) 2018 Framer B.V.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MotionGlobalConfig } from '../../../../../utils/GlobalConfig.js';
import { supportsBrowserAnimation } from '../supports-waapi.js';

const originalAnimateDescriptor =
	typeof Element !== 'undefined' ? Object.getOwnPropertyDescriptor(Element.prototype, 'animate') : undefined;

function createMockOptions(overrides: Record<string, any> = {}) {
	const element = document.createElement('div');
	return {
		motionValue: {
			owner: {
				current: element,
				getProps: () => ({}),
			},
		},
		keyframes: ['#ffffff', '#000000'],
		name: 'opacity',
		repeatDelay: 0,
		repeatType: 'loop',
		damping: 10,
		type: 'keyframes',
		...overrides,
	} as any;
}

function createSVGMockOptions(overrides: Record<string, any> = {}) {
	const element = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
	return createMockOptions({
		motionValue: {
			owner: {
				current: element,
				getProps: () => ({}),
			},
		},
		...overrides,
	});
}

describe.skipIf(typeof Element === 'undefined')('supportsBrowserAnimation', () => {
	beforeAll(() => {
		Object.defineProperty(Element.prototype, 'animate', {
			value: () => undefined,
			writable: true,
			configurable: true,
		});
	});

	afterAll(() => {
		if (originalAnimateDescriptor) {
			Object.defineProperty(Element.prototype, 'animate', originalAnimateDescriptor);
		} else {
			Reflect.deleteProperty(Element.prototype, 'animate');
		}
	});

	it('returns false on a manual clock, which WAAPI cannot follow', () => {
		MotionGlobalConfig.useManualTiming = true;
		try {
			expect(supportsBrowserAnimation(createMockOptions())).toBe(false);
		} finally {
			MotionGlobalConfig.useManualTiming = false;
		}
	});

	it('returns true for accelerated values like opacity', () => {
		expect(supportsBrowserAnimation(createMockOptions())).toBe(true);
	});

	it('returns true for opacity on SVG elements', () => {
		expect(supportsBrowserAnimation(createSVGMockOptions())).toBe(true);
	});

	it('returns false when the subject is not an element', () => {
		expect(
			supportsBrowserAnimation(
				createMockOptions({
					motionValue: {
						owner: {
							current: {},
							getProps: () => ({}),
						},
					},
				})
			)
		).toBe(false);
	});

	it('returns false for backgroundColor with standard hex keyframes', () => {
		expect(
			supportsBrowserAnimation(
				createMockOptions({
					name: 'backgroundColor',
					keyframes: ['#ffffff', '#000000'],
				})
			)
		).toBe(false);
	});

	it('returns false for color with standard rgba keyframes', () => {
		expect(
			supportsBrowserAnimation(
				createMockOptions({
					name: 'color',
					keyframes: ['rgba(255, 0, 0, 1)', 'rgba(0, 0, 255, 1)'],
				})
			)
		).toBe(false);
	});

	it('returns false for an accelerated value when onUpdate is set', () => {
		const element = document.createElement('div');
		expect(
			supportsBrowserAnimation(
				createMockOptions({
					keyframes: [0, 1],
					motionValue: {
						owner: {
							current: element,
							getProps: () => ({ onUpdate: () => undefined }),
						},
					},
				})
			)
		).toBe(false);
	});

	it('returns false for an accelerated value when its transition has onUpdate', () => {
		expect(supportsBrowserAnimation(createMockOptions({ keyframes: [0, 1], hasOnUpdate: true }))).toBe(false);
	});

	it('returns false for a color not in the accelerated set with standard keyframes', () => {
		expect(
			supportsBrowserAnimation(
				createMockOptions({
					name: 'borderTopColor',
					keyframes: ['#ffffff', '#000000'],
				})
			)
		).toBe(false);
	});

	it('returns true for a color not in the accelerated set with oklch keyframes', () => {
		expect(
			supportsBrowserAnimation(
				createMockOptions({
					name: 'borderTopColor',
					keyframes: ['#ffffff', 'oklch(0.65 0.18 260)'],
				})
			)
		).toBe(true);
	});

	it('returns true for color properties with oklch keyframes', () => {
		expect(
			supportsBrowserAnimation(
				createMockOptions({
					name: 'backgroundColor',
					keyframes: ['#ffffff', 'oklch(0.65 0.18 260)'],
				})
			)
		).toBe(true);
	});

	it('returns true for color properties with oklab keyframes', () => {
		expect(
			supportsBrowserAnimation(
				createMockOptions({
					name: 'backgroundColor',
					keyframes: ['#ffffff', 'oklab(0.5 0.1 -0.1)'],
				})
			)
		).toBe(true);
	});

	it('returns true for color properties with lab keyframes', () => {
		expect(
			supportsBrowserAnimation(
				createMockOptions({
					name: 'color',
					keyframes: ['#000', 'lab(50 20 -30)'],
				})
			)
		).toBe(true);
	});

	it('returns true for color properties with lch keyframes', () => {
		expect(
			supportsBrowserAnimation(
				createMockOptions({
					name: 'borderColor',
					keyframes: ['#000', 'lch(50 30 260)'],
				})
			)
		).toBe(true);
	});

	it('returns true for color properties with color-mix() keyframes', () => {
		expect(
			supportsBrowserAnimation(
				createMockOptions({
					name: 'backgroundColor',
					keyframes: ['#fff', 'color-mix(in srgb, red 50%, blue)'],
				})
			)
		).toBe(true);
	});

	it('returns true for SVG fill with oklch keyframes', () => {
		expect(
			supportsBrowserAnimation(
				createSVGMockOptions({
					name: 'fill',
					keyframes: ['#ffffff', 'oklch(0.65 0.18 260)'],
				})
			)
		).toBe(true);
	});

	it('returns false for SVG transform animations so SVGVisualElement writes centred transformOrigin', () => {
		expect(
			supportsBrowserAnimation(
				createSVGMockOptions({
					name: 'transform',
					keyframes: ['rotate(0deg)', 'rotate(90deg)'],
				})
			)
		).toBe(false);
	});

	it('returns false for non-color properties with oklch keyframes', () => {
		expect(
			supportsBrowserAnimation(
				createMockOptions({
					name: 'width',
					keyframes: ['0px', 'oklch(0.65 0.18 260)'],
				})
			)
		).toBe(false);
	});

	it('returns false when onUpdate is set even with browser-only colors', () => {
		const element = document.createElement('div');
		expect(
			supportsBrowserAnimation(
				createMockOptions({
					name: 'backgroundColor',
					keyframes: ['#fff', 'oklch(0.65 0.18 260)'],
					motionValue: {
						owner: {
							current: element,
							getProps: () => ({ onUpdate: () => undefined }),
						},
					},
				})
			)
		).toBe(false);
	});
});
