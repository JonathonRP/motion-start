/**
 * based on framer-motion@11.11.11,
 * Copyright (c) 2018 Framer B.V.
 */
import { describe, expect, it } from 'vitest';
import { delay } from '../../utils/delay.js';
import { cancelFrame, frame, frameData, frameSteps } from '..';
import { stepsOrder } from '../order.js';

describe('frame', () => {
	it('exports stepsOrder starting with setup', () => {
		expect(stepsOrder).toEqual(['setup', 'read', 'resolveKeyframes', 'update', 'preRender', 'render', 'postRender']);
	});

	it('fires callbacks in the correct order', () => {
		return new Promise<void>((resolve, reject) => {
			const order: string[] = [];

			frame.postRender(() => {
				order.push('postRender');
				try {
					expect(order).toEqual(stepsOrder);
					resolve();
				} catch (error) {
					reject(error);
				}
			});
			frame.render(() => order.push('render'));
			frame.preRender(() => order.push('preRender'));
			frame.update(() => order.push('update'));
			frame.resolveKeyframes(() => order.push('resolveKeyframes'));
			frame.read(() => order.push('read'));
			frame.setup(() => order.push('setup'));
		});
	});

	it('cancels setup callbacks', () => {
		return new Promise<void>((resolve, reject) => {
			let hasFired = false;

			const process = frame.setup(() => {
				hasFired = true;
			});
			cancelFrame(process);

			frame.postRender(() => (hasFired ? reject(hasFired) : resolve()));
		});
	});

	it('fires delay callbacks in setup before read on the same frame', () => {
		return new Promise<void>((resolve, reject) => {
			const order: string[] = [];

			frame.read(() => order.push('read'));
			delay(() => order.push('delay'), 0);

			frame.postRender(() => {
				try {
					expect(order).toEqual(['delay', 'read']);
					resolve();
				} catch (error) {
					reject(error);
				}
			});
		});
	});

	it('cancels callbacks', () => {
		return new Promise<void>((resolve, reject) => {
			let hasFired = false;

			const process = frame.render(() => (hasFired = true));

			frame.update(() => cancelFrame(process));

			frame.postRender(() => (hasFired ? reject(hasFired) : resolve()));
		});
	});

	it('fires callback on current frame if scheduled with `true` within the same step', () => {
		return new Promise<number | string | void>((resolve, reject) => {
			let v = 0;

			frame.update(({ timestamp: prevTimestamp }) => {
				v++;
				frame.update(
					({ timestamp }) => {
						v++;
						if (timestamp !== prevTimestamp) {
							reject(`${timestamp} ${prevTimestamp}`);
						}
					},
					false,
					true
				);
			});

			frame.render(() => (v === 2 ? resolve() : reject(v)));
		});
	});

	it('fires callback on next frame if scheduled with `true` outside the same step', () => {
		return new Promise((resolve: Function, reject: Function) => {
			let v = 0;

			frame.update(() => v++);
			frame.update(() => v++, false, true);
			frame.render(() => (v === 2 ? resolve() : reject()));
		});
	});

	it('uses default elapsed time if first fire', () => {
		return new Promise((resolve: Function, reject: Function) => {
			frame.update(({ delta: defaultElapsed }) => {
				setTimeout(
					() => frame.update(({ delta }) => (delta === defaultElapsed ? resolve() : reject(defaultElapsed, delta))),
					50
				);
			});
		});
	});

	it('correctly cancels', () => {
		return new Promise<void>((resolve, reject) => {
			const callback = () => reject();

			frame.read(() => cancelFrame(callback));
			frame.update(callback);
			frame.render(() => resolve());
		});
	});

	it('correctly keeps alive', () => {
		return new Promise<void>((resolve) => {
			let v = 0;
			frame.update(() => v++, true);
			frame.render(() => v === 2 && resolve(), true);
		});
	});

	it('correctly cancels a keepAlive process', () => {
		return new Promise<number[] | void>((resolve, reject) => {
			let updateCount = 0;
			let renderCount = 0;

			const update = frame.update(() => {
				updateCount++;

				if (updateCount === 4) cancelFrame(update);
			}, true);

			frame.render(() => {
				renderCount++;

				if (renderCount === 6) {
					if (renderCount !== updateCount) {
						resolve();
					} else {
						reject([renderCount, updateCount]);
					}
				}
			}, true);
		});
	});

	it('correctly keeps alive after a flush', async () => {
		const promise = new Promise<boolean>((resolve) => {
			let v = 0;

			frame.update(() => {
				if (v === 2) frameSteps.update.process(frameData);
			}, true);

			frame.update(() => {
				v++;
				if (v > 6) resolve(true);
			}, true);
		});
		frameSteps.update.process(frameData);
		return expect(promise).resolves.toBe(true);
	});
});
