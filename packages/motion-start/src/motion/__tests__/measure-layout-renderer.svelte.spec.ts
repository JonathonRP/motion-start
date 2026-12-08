import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { featureDefinitions } from '../features/definitions.js';
import MeasureLayoutProbe from './MeasureLayoutProbe.svelte';
import MeasureLayoutRendererFixture from './MeasureLayoutRendererFixture.svelte';

let instance: ReturnType<typeof mount> | undefined;
let originalMeasureLayout: typeof featureDefinitions.layout extends { MeasureLayout?: infer T } ? T : unknown;

beforeEach(() => {
	originalMeasureLayout = featureDefinitions.layout?.MeasureLayout;
	featureDefinitions.layout = {
		...featureDefinitions.layout!,
		MeasureLayout: MeasureLayoutProbe as never,
	};
});

afterEach(async () => {
	if (instance) await unmount(instance);
	instance = undefined;
	document.body.innerHTML = '';
	featureDefinitions.layout = {
		...featureDefinitions.layout!,
		MeasureLayout: originalMeasureLayout as never,
	};
});

function click(label: string) {
	const button = [...document.querySelectorAll('button')].find((candidate) => candidate.textContent === label);
	(button as HTMLButtonElement).click();
	flushSync();
}

describe('MotionComponent MeasureLayout lifecycle', () => {
	test('keeps the MeasureLayout instance across prop updates and destroys it when the feature disappears', async () => {
		const onmount = vi.fn();
		const ondestroy = vi.fn();
		instance = mount(MeasureLayoutRendererFixture, { target: document.body, props: { onmount, ondestroy } });
		flushSync();

		expect(onmount).toHaveBeenCalledTimes(1);
		click('update');
		expect(onmount).toHaveBeenCalledTimes(1);
		expect(ondestroy).not.toHaveBeenCalled();

		click('toggle');
		expect(ondestroy).toHaveBeenCalledTimes(1);

		click('toggle');
		expect(onmount).toHaveBeenCalledTimes(2);
	});

	test('initialises MeasureLayout before RenderComponent so pre-commit snapshots precede child updates', () => {
		const initOrder: string[] = [];
		instance = mount(MeasureLayoutRendererFixture, {
			target: document.body,
			props: {
				onmount: vi.fn(),
				ondestroy: vi.fn(),
				onmeasureinit: () => initOrder.push('measure'),
				onrenderinit: () => initOrder.push('render'),
			},
		});
		flushSync();

		expect(initOrder).toEqual(['measure', 'render']);
	});
});
