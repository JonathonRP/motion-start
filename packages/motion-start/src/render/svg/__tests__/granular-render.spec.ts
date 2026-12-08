import { describe, expect, it, vi } from 'vitest';
import { nextFrame } from '../../../test-utils/component-test-utils.js';
import { motionValue } from '../../../value/index.js';
import { SVGVisualElement } from '../SVGVisualElement.js';
import { createSvgRenderState } from '../utils/create-render-state.js';
import type { MotionProps } from '../../../motion/types.js';
import type { ResolvedValues } from '../../types.js';

function createSVGVisualElement(props: MotionProps = {}, latestValues: ResolvedValues = {}) {
	return new SVGVisualElement({
		parent: null,
		props,
		presenceContext: null,
		reducedMotionConfig: 'never',
		blockInitialAnimation: false,
		visualState: { latestValues, renderState: createSvgRenderState() },
	});
}

describe('SVGVisualElement granular dirty-slot rendering', () => {
	it('writes ONLY pathLength, stroke-dashoffset, and stroke-dasharray when pathLength mutates', async () => {
		const pathLength = motionValue(0.2);
		const cx = motionValue(10);
		const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
		(path as unknown as SVGGraphicsElement).getBBox = () => ({ x: 0, y: 0, width: 100, height: 50 }) as DOMRect;

		const ve = createSVGVisualElement({ pathLength, cx } as MotionProps, { pathLength: 0.2, cx: 10 });
		ve.mount(path);
		await nextFrame();
		ve.render();

		const setAttributeSpy = vi.spyOn(path, 'setAttribute');
		pathLength.set(0.5);
		ve.render();

		expect(setAttributeSpy.mock.calls).toEqual([
			['pathLength', '1'],
			['stroke-dashoffset', '0px'],
			['stroke-dasharray', '0.5px 1px'],
		]);

		setAttributeSpy.mockRestore();
		ve.unmount();
	});

	it('maps attrX, attrY, attrScale to x, y, scale attributes and writes ONLY cx when cx mutates', async () => {
		const attrX = motionValue(5);
		const attrY = motionValue(10);
		const attrScale = motionValue(2);
		const cx = motionValue(15);

		const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
		(circle as unknown as SVGGraphicsElement).getBBox = () => ({ x: 0, y: 0, width: 40, height: 40 }) as DOMRect;

		const ve = createSVGVisualElement({}, { attrX: 5, attrY: 10, attrScale: 2, cx: 15 });
		ve.mount(circle);
		ve.addValue('attrX', attrX);
		ve.addValue('attrY', attrY);
		ve.addValue('attrScale', attrScale);
		ve.addValue('cx', cx);
		await nextFrame();
		ve.render();

		const setAttributeSpy = vi.spyOn(circle, 'setAttribute');

		attrX.set(20);
		attrY.set(30);
		attrScale.set(3);
		ve.render();

		expect(setAttributeSpy.mock.calls).toEqual([
			['x', '20'],
			['y', '30'],
			['scale', '3'],
		]);

		setAttributeSpy.mockClear();
		cx.set(42);
		ve.render();

		expect(setAttributeSpy.mock.calls).toEqual([['cx', '42']]);

		setAttributeSpy.mockRestore();
		ve.unmount();
	});

	it('writes viewBox as an attribute on <svg> elements without touching unrelated styles', () => {
		const viewBox = motionValue('0 0 100 100');
		const opacity = motionValue(1);
		const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');

		const ve = createSVGVisualElement({ viewBox, style: { opacity } } as MotionProps, {
			viewBox: '0 0 100 100',
			opacity: 1,
		});
		ve.mount(svg);
		ve.render();

		const setAttributeSpy = vi.spyOn(svg, 'setAttribute');
		viewBox.set('0 0 200 200');
		ve.render();

		expect(setAttributeSpy.mock.calls).toEqual([['viewBox', '0 0 200 200']]);
		expect(svg.getAttribute('viewBox')).toBe('0 0 200 200');

		setAttributeSpy.mockRestore();
		ve.unmount();
	});

	it('computes style.transform and style.transformOrigin on <path> once getBBox dimensions resolve and cancels pending read on unmount', async () => {
		const x = motionValue(50);
		const originX = motionValue(0.2);
		const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
		const getBBox = vi.fn(() => ({ x: 10, y: 20, width: 100, height: 50 }) as DOMRect);
		(path as unknown as SVGGraphicsElement).getBBox = getBBox;

		const ve = createSVGVisualElement({ style: { x, originX } } as MotionProps, { x: 50, originX: 0.2 });
		ve.mount(path);

		// Before frame.read runs, dimensions are not yet measured so transform is deferred
		expect(path.style.transform).toBe('');

		await nextFrame();

		expect(getBBox).toHaveBeenCalledTimes(1);
		expect(path.style.transform).toBe('translateX(50px)');
		expect(path.style.transformOrigin).toBe('30px 45px');

		// Updating originX updates transformOrigin without rewriting transform
		originX.set(0.8);
		await nextFrame();
		expect(path.style.transformOrigin).toBe('90px 45px');

		ve.unmount();

		// Mounting and immediately unmounting cancels the pending getBBox read
		const unmountedPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
		const cancelledGetBBox = vi.fn(() => ({ x: 0, y: 0, width: 10, height: 10 }) as DOMRect);
		(unmountedPath as unknown as SVGGraphicsElement).getBBox = cancelledGetBBox;

		const ve2 = createSVGVisualElement({}, { x: 10 });
		ve2.mount(unmountedPath);
		ve2.unmount();
		await nextFrame();

		expect(cancelledGetBBox).not.toHaveBeenCalled();
	});

	it('preserves unrelated inline transform on <path>, rebuilds computed transform when explicit transform empties, and keeps root <svg> origin precedence', async () => {
		// 1. Pre-existing inline transform on <path> is preserved when animating only opacity
		const opacity = motionValue(0.5);
		const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
		path.style.transform = 'rotate(45deg)';
		(path as unknown as SVGGraphicsElement).getBBox = vi.fn(() => ({ x: 0, y: 0, width: 100, height: 100 }) as DOMRect);

		const vePath = createSVGVisualElement({ style: { opacity } } as MotionProps, { opacity: 0.5 });
		vePath.mount(path);
		opacity.set(0.8);
		await nextFrame();
		expect(path.style.transform).toBe('rotate(45deg)');
		vePath.unmount();

		// 2. Clearing explicit transform on <path> falls back to x=50
		const x = motionValue(50);
		const transform = motionValue('scale(2)');
		const path2 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
		(path2 as unknown as SVGGraphicsElement).getBBox = vi.fn(
			() => ({ x: 0, y: 0, width: 100, height: 100 }) as DOMRect
		);

		const vePath2 = createSVGVisualElement({ style: { x, transform } } as MotionProps, {
			x: 50,
			transform: 'scale(2)',
		});
		vePath2.mount(path2);
		await nextFrame();
		expect(path2.style.transform).toBe('scale(2)');

		transform.set('');
		vePath2.render();
		expect(path2.style.transform).toBe('translateX(50px)');
		vePath2.unmount();

		// 3. Root <svg> keeps composite origin precedence and falls back from empty explicit transform
		const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
		const rootX = motionValue(40);
		const rootTransform = motionValue('scale(2)');
		const originX = motionValue(0.2);
		const transformOrigin = motionValue('10px 10px');

		const veSvg = createSVGVisualElement(
			{ style: { x: rootX, transform: rootTransform, originX, transformOrigin } } as MotionProps,
			{ x: 40, transform: 'scale(2)', originX: 0.2, transformOrigin: '10px 10px' }
		);
		veSvg.mount(svg);

		rootTransform.set('');
		originX.set(0.25);
		transformOrigin.set('10px 10px');
		veSvg.render();
		expect(svg.style.transform).toBe('translateX(40px)');
		expect(svg.style.transformOrigin).toBe('25% 50% 0');

		veSvg.removeValue('originX');
		transformOrigin.set('10px 10px');
		veSvg.render();
		expect(svg.style.transformOrigin).toBe('10px 10px');
		veSvg.unmount();
	});
});
