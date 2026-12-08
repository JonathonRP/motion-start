import { describe, expect, test, vi } from 'vitest';
import { WithPromise } from '../WithPromise.js';
import { withTimeout } from '../../animators/__tests__/utils.js';

class TestWithPromise extends WithPromise {
	finish() {
		this.notifyFinished();
	}

	replay() {
		this.updateFinished();
	}
}

describe('WithPromise', () => {
	test('resolves finished promise when notifyFinished is called', async () => {
		const anim = new TestWithPromise();
		let resolved = false;

		const waiter = anim.finished.then(() => {
			resolved = true;
		});

		await Promise.resolve();
		expect(resolved).toBe(false);

		anim.finish();
		await withTimeout(waiter, 'finished promise did not resolve');
		expect(resolved).toBe(true);
	});

	test('does not recreate finished promise on completion so subsequent awaits resolve immediately', async () => {
		const anim = new TestWithPromise();
		const firstPromise = anim.finished;

		anim.finish();
		await withTimeout(anim, 'first await did not resolve');

		expect(anim.finished).toBe(firstPromise);

		await withTimeout(anim, 'second await after completion hung');
		await withTimeout(anim.finished, '.finished after completion hung');
	});

	test('recreates finished promise on replay and .then() reads it fresh', async () => {
		const anim = new TestWithPromise();
		const firstPromise = anim.finished;

		anim.finish();
		await withTimeout(anim, 'first completion did not resolve');

		anim.replay();
		const secondPromise = anim.finished;

		expect(secondPromise).not.toBe(firstPromise);

		const onReplayFinished = vi.fn();
		const replayWaiter = anim.then(() => {
			onReplayFinished();
		});

		await Promise.resolve();
		expect(onReplayFinished).not.toHaveBeenCalled();

		anim.finish();
		await withTimeout(replayWaiter, 'replayed .then() did not resolve');
		expect(onReplayFinished).toHaveBeenCalledTimes(1);
	});
});
