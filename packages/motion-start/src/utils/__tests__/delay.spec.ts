/**
 * Based on framer-motion@11.11.11
 * https://github.com/motiondivision/motion
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { frame, frameData, frameSteps } from '../../frameloop/index.js';
import { delay } from '../delay.js';
import { MotionGlobalConfig } from '../GlobalConfig.js';

describe('delay', () => {
	beforeEach(() => {
		MotionGlobalConfig.useManualTiming = true;
		frameData.timestamp = 0;
	});

	afterEach(() => {
		MotionGlobalConfig.useManualTiming = false;
	});

	// Helper to manually advance the frame loop
	const advanceFrames = (ms: number) => {
		frameData.timestamp += ms;
		const frameInfo = { timestamp: frameData.timestamp, delta: ms, isProcessing: true };
		// Process setup before read (delay schedules on setup)
		frameSteps.setup.process(frameInfo);
		frameSteps.read.process(frameInfo);
	};

	test('resolves after provided duration', async () => {
		return new Promise<void>((resolve) => {
			let called = false;
			delay(() => {
				called = true;
				resolve();
			}, 50);

			// Advance time by 30ms - should not fire
			advanceFrames(30);
			expect(called).toBe(false);

			// Advance time by another 30ms (total 60ms) - should fire
			advanceFrames(30);
			expect(called).toBe(true);
		});
	});

	test('provides overshoot duration', async () => {
		return new Promise<void>((resolve) => {
			delay((overshoot) => {
				// Overshoot is 60 - 50 = 10ms
				expect(overshoot).toBe(10);
				resolve();
			}, 50);

			// Advance past the delay
			advanceFrames(60);
		});
	});

	test("callback doesn't fire if cancelled", async () => {
		const callback = vi.fn();

		const cancelDelay = delay(callback, 10);
		cancelDelay();

		// Advance time past when it would have fired
		advanceFrames(50);

		expect(callback).not.toBeCalled();
	});

	test('fires during setup before read callbacks on the same frame', () => {
		const order: string[] = [];

		frame.read(() => {
			order.push('read');
		});
		delay(() => {
			order.push('delay');
		}, 50);

		advanceFrames(60);

		expect(order).toEqual(['delay', 'read']);
	});
});
