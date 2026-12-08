import { describe, expect, it, vi } from 'vitest';
import { animate } from '../../../animation/animate/index.js';
import { HTMLProjectionNode } from '../../../projection/node/HTMLProjectionNode.js';
import { nextFrame } from '../../../test-utils/component-test-utils.js';
import { motionValue } from '../../../value/index.js';
import { HTMLVisualElement } from '../HTMLVisualElement.js';
import { createHtmlRenderState } from '../utils/create-render-state.js';
import type { MotionProps } from '../../../motion/types.js';
import type { ResolvedValues } from '../../types.js';
import type { IProjectionNode } from '../../../projection/node/types.js';

function createTrackedElement() {
	const rawStyle: Record<string, unknown> = {};
	const setWrites: Array<{ prop: string; value: unknown }> = [];
	const setPropertyCalls: Array<{ name: string; value: string }> = [];
	const removePropertyCalls: string[] = [];

	const styleProxy = new Proxy(rawStyle, {
		get(target, prop) {
			if (prop === 'setProperty') {
				return (name: string, value: string) => {
					setPropertyCalls.push({ name, value });
					target[name] = value;
				};
			}
			if (prop === 'removeProperty') {
				return (name: string) => {
					removePropertyCalls.push(name);
					delete target[name];
					return '';
				};
			}
			return target[prop as string];
		},
		set(target, prop, value) {
			setWrites.push({ prop: String(prop), value });
			target[prop as string] = value;
			return true;
		},
	});

	const element = {
		style: styleProxy,
	} as unknown as HTMLElement;

	const clearLogs = () => {
		setWrites.length = 0;
		setPropertyCalls.length = 0;
		removePropertyCalls.length = 0;
	};

	return { element, rawStyle, setWrites, setPropertyCalls, removePropertyCalls, clearLogs };
}

function createHTMLVisualElement(props: MotionProps = {}, latestValues: ResolvedValues = {}) {
	return new HTMLVisualElement(
		{
			parent: null,
			props,
			presenceContext: null,
			reducedMotionConfig: 'never',
			blockInitialAnimation: false,
			visualState: { latestValues, renderState: createHtmlRenderState() },
		},
		{ allowProjection: true }
	);
}

describe('HTMLVisualElement granular dirty-slot rendering', () => {
	it('writes ONLY opacity when opacity mutates, without touching transform, CSS vars, or transformTemplate', () => {
		const x = motionValue(25);
		const opacity = motionValue(1);
		const colorVar = motionValue('#ff0000');
		const transformTemplate = vi.fn((_latest: ResolvedValues, generated: string) => `translateZ(0) ${generated}`);

		const { element, rawStyle, setWrites, setPropertyCalls, clearLogs } = createTrackedElement();
		const ve = createHTMLVisualElement(
			{
				style: { x, opacity, '--accent': colorVar } as MotionProps['style'],
				transformTemplate,
			},
			{ x: 25, opacity: 1, '--accent': '#ff0000' }
		);

		ve.mount(element);
		ve.render();
		expect(transformTemplate).toHaveBeenCalledTimes(1);
		expect(rawStyle.transform).toBe('translateZ(0) translateX(25px)');
		expect(rawStyle['--accent']).toBe('#ff0000');

		clearLogs();
		transformTemplate.mockClear();

		opacity.set(0.4);
		ve.render();

		expect(setWrites).toEqual([{ prop: 'opacity', value: 0.4 }]);
		expect(setPropertyCalls).toEqual([]);
		expect(transformTemplate).not.toHaveBeenCalled();

		ve.unmount();
	});

	it('writes ONLY transform when x mutates, resets to none when x is removed, and writes ONLY transformOrigin when originX mutates', () => {
		const x = motionValue(10);
		const opacity = motionValue(0.8);
		const originX = motionValue(0.5);

		const { element, rawStyle, setWrites, clearLogs } = createTrackedElement();
		const ve = createHTMLVisualElement(
			{ style: { x, opacity, originX } as MotionProps['style'] },
			{ x: 10, opacity: 0.8, originX: 0.5 }
		);

		ve.mount(element);
		ve.render();
		clearLogs();

		x.set(120);
		ve.render();
		expect(setWrites).toEqual([{ prop: 'transform', value: 'translateX(120px)' }]);

		clearLogs();
		originX.set(0.2);
		ve.render();
		expect(setWrites).toEqual([{ prop: 'transformOrigin', value: '20% 50% 0' }]);

		clearLogs();
		ve.removeValue('x');
		ve.render();
		expect(setWrites).toEqual([{ prop: 'transform', value: 'none' }]);
		expect(rawStyle.transform).toBe('none');

		ve.unmount();
	});

	it('writes and removes CSS custom properties granularly', () => {
		const widthVar = motionValue(100);
		const opacity = motionValue(1);
		const { element, setWrites, setPropertyCalls, removePropertyCalls, clearLogs } = createTrackedElement();

		const ve = createHTMLVisualElement(
			{ style: { '--w': widthVar, opacity } as MotionProps['style'] },
			{ '--w': 100, opacity: 1 }
		);
		ve.mount(element);
		ve.render();
		clearLogs();

		widthVar.set(200);
		ve.render();
		expect(setPropertyCalls).toEqual([{ name: '--w', value: '200' }]);
		expect(setWrites).toEqual([]);

		clearLogs();
		ve.removeValue('--w');
		ve.render();
		expect(removePropertyCalls).toEqual(['--w']);
		expect(setWrites).toEqual([]);

		ve.unmount();
	});

	it('uses granular renderDirty when a non-layout ProjectionNode is attached (domMax default)', () => {
		const x = motionValue(50);
		const opacity = motionValue(1);
		const { element, setWrites, clearLogs } = createTrackedElement();
		const ve = createHTMLVisualElement({ style: { x, opacity } as MotionProps['style'] }, { x: 50, opacity: 1 });

		const projection = new HTMLProjectionNode(ve.latestValues) as unknown as IProjectionNode<unknown>;
		projection.setOptions({ visualElement: ve });
		ve.projection = projection;

		ve.mount(element);
		ve.render();
		clearLogs();

		opacity.set(0.25);
		ve.render();

		expect(setWrites).toEqual([{ prop: 'opacity', value: 0.25 }]);

		ve.unmount();
	});

	it('routes through renderFull behind the projection gate and lets projection styles win over user transforms', async () => {
		const x = motionValue(40);
		const opacity = motionValue(1);
		const { element, rawStyle } = createTrackedElement();

		const ve = createHTMLVisualElement(
			{ layout: true, style: { x, opacity } as MotionProps['style'] },
			{ x: 40, opacity: 1 }
		);

		const getProjectionStyles = vi.fn(() => ({
			transform: 'translate3d(10px, 20px, 0) scale(1.5, 1.5)',
			borderRadius: '8px',
			boxShadow: '0px 2px 4px rgba(0, 0, 0, 0.2)',
			opacity: 0.9,
		}));

		ve.projection = {
			options: { layout: true },
			isVisible: true,
			needsReset: false,
			hasProjected: false,
			projectionDelta: undefined,
			isTransformDirty: false,
			mount: vi.fn(),
			unmount: vi.fn(),
			getProjectionStyles,
		} as unknown as IProjectionNode<unknown>;

		const renderFullSpy = vi.spyOn(ve, 'renderFull');
		const renderDirtySpy = vi.spyOn(ve, 'renderDirty');

		ve.mount(element);
		x.set(80);
		opacity.set(0.3);
		await nextFrame();

		expect(renderFullSpy).toHaveBeenCalledTimes(1);
		expect(renderDirtySpy).not.toHaveBeenCalled();
		expect(getProjectionStyles).toHaveBeenCalledTimes(1);
		expect(rawStyle.transform).toBe('translate3d(10px, 20px, 0) scale(1.5, 1.5)');
		expect(rawStyle.borderRadius).toBe('8px');
		expect(rawStyle.boxShadow).toBe('0px 2px 4px rgba(0, 0, 0, 0.2)');
		expect(rawStyle.opacity).toBe(0.9);

		ve.unmount();
	});

	it('triggers projection gate for layoutId, alwaysMeasureLayout, and hasProjected', () => {
		const cases: Array<Partial<IProjectionNode<unknown>>> = [
			{ options: { layoutId: 'shared' } },
			{ options: { alwaysMeasureLayout: true } },
			{ options: {}, hasProjected: true },
		];

		for (const projectionPatch of cases) {
			const opacity = motionValue(1);
			const { element } = createTrackedElement();
			const ve = createHTMLVisualElement({ style: { opacity } as MotionProps['style'] }, { opacity: 1 });
			ve.projection = {
				options: {},
				isVisible: true,
				needsReset: false,
				hasProjected: false,
				projectionDelta: undefined,
				mount: vi.fn(),
				unmount: vi.fn(),
				getProjectionStyles: vi.fn(() => undefined),
				...projectionPatch,
			} as unknown as IProjectionNode<unknown>;

			const renderFullSpy = vi.spyOn(ve, 'renderFull');
			const renderDirtySpy = vi.spyOn(ve, 'renderDirty');

			ve.mount(element);
			opacity.set(0.5);
			ve.render();

			expect(renderFullSpy).toHaveBeenCalledTimes(1);
			expect(renderDirtySpy).not.toHaveBeenCalled();

			ve.unmount();
		}
	});

	it('restores non-layout ancestor transform on resetTransform via scheduleFullRender and handles resetSkewAndRotation via setStaticValue', async () => {
		const x = motionValue(60);
		const rotate = motionValue(45);
		const div = document.createElement('div');
		const ve = createHTMLVisualElement({ style: { x, rotate } as MotionProps['style'] }, { x: 60, rotate: 45 });

		const projection = new HTMLProjectionNode(ve.latestValues) as unknown as IProjectionNode<unknown>;
		projection.setOptions({ visualElement: ve });
		ve.projection = projection;

		ve.mount(div);
		ve.render();
		expect(div.style.transform).toBe('translateX(60px) rotate(45deg)');

		// Non-layout ancestor resetTransform clears DOM transform and calls projection.scheduleRender()
		projection.shouldResetTransform = true;
		projection.resetTransform();
		expect(div.style.transform).toBe('none');

		// Next frame restores transform via scheduleFullRender even though no MotionValue changed
		await nextFrame();
		expect(div.style.transform).toBe('translateX(60px) rotate(45deg)');

		// resetSkewAndRotation uses setStaticValue + sync render + setStaticValue + scheduleRender
		projection.resetSkewAndRotation();
		expect(div.style.transform).toBe('translateX(60px)');
		await nextFrame();
		expect(div.style.transform).toBe('translateX(60px) rotate(45deg)');

		ve.unmount();
	});

	it('supports standalone animate(div, { x: 100 }) and animate({ n: 0 }, { n: 10 }) outside Svelte writing only animated keys', async () => {
		const div = document.createElement('div');
		div.style.opacity = '0.7';
		const setPropertySpy = vi.spyOn(div.style, 'setProperty');

		await animate(div, { x: 100 }, { duration: 0.01 });
		await nextFrame();

		expect(div.style.transform).toBe('translateX(100px)');
		expect(div.style.opacity).toBe('0.7');
		expect(setPropertySpy.mock.calls.length).toBeGreaterThan(0);
		expect(setPropertySpy.mock.calls.every(([prop]) => prop === 'transform')).toBe(true);

		const obj = { n: 0, untouched: 'keep' };
		const writes: string[] = [];
		const proxyObj = new Proxy(obj, {
			set(target, prop, value) {
				writes.push(String(prop));
				(target as Record<string, unknown>)[String(prop)] = value;
				return true;
			},
		});

		await animate(proxyObj, { n: 10 }, { duration: 0.01 });
		await nextFrame();

		expect(obj.n).toBe(10);
		expect(obj.untouched).toBe('keep');
		expect(writes.length).toBeGreaterThan(0);
		expect(writes.every((k) => k === 'n')).toBe(true);
	});

	it('does not clear existing inline style when getValue(key, null) creates an uninitialized MotionValue', () => {
		const div = document.createElement('div');
		div.style.width = '50vw';
		div.style.height = '100px';

		const ve = createHTMLVisualElement({ style: { width: '50vw', height: '100px' } });
		ve.mount(div);

		// Matches animateTarget() creating an uninitialized MotionValue before DOMKeyframesResolver measures
		const width = ve.getValue('width', null);
		const height = ve.getValue('height', '100px');
		expect(width.get()).toBeUndefined();

		// Triggering a dirty render for another key must NOT wipe the pre-existing width inline style
		height.set('50vh');
		ve.render();

		expect(div.style.width).toBe('50vw');
		expect(div.style.height).toBe('50vh');

		ve.unmount();
	});

	it('rebuilds generated transform when explicit transform becomes empty and keeps composite origin precedence', () => {
		const x = motionValue(50);
		const transform = motionValue('scale(2)');
		const originX = motionValue(0.2);
		const transformOrigin = motionValue('10px 10px');

		const { element, rawStyle } = createTrackedElement();
		const ve = createHTMLVisualElement(
			{
				style: { x, transform, originX, transformOrigin } as MotionProps['style'],
			},
			{ x: 50, transform: 'scale(2)', originX: 0.2, transformOrigin: '10px 10px' }
		);
		ve.mount(element);

		// Clearing explicit transform falls back to generated transform from x=50
		transform.set('');
		ve.render();
		expect(rawStyle.transform).toBe('translateX(50px)');

		// Setting non-empty explicit transform stays authoritative
		transform.set('rotate(30deg)');
		ve.render();
		expect(rawStyle.transform).toBe('rotate(30deg)');

		// Composite originX takes precedence over explicit transformOrigin on the same frame
		originX.set(0.25);
		transformOrigin.set('100% 100%');
		ve.render();
		expect(rawStyle.transformOrigin).toBe('25% 50% 0');

		// Explicit-only transformOrigin still updates when no origin components exist
		ve.removeValue('originX');
		transformOrigin.set('10px 10px');
		ve.render();
		expect(rawStyle.transformOrigin).toBe('10px 10px');

		ve.unmount();
	});
});
