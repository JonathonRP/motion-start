/**
based on motion@12,
Copyright (c) 2018 Framer B.V.
*/

export class WithPromise {
	protected _finished!: Promise<void>;
	protected resolveFinishedPromise!: VoidFunction;

	constructor() {
		this.updateFinished();
	}

	/**
	 * A promise that resolves when the animation finishes. It is only replaced
	 * when the animation is replayed, so awaiting a finished animation always
	 * resolves immediately.
	 */
	get finished(): Promise<void> {
		return this._finished;
	}

	/**
	 * @deprecated Use `animation.finished` instead.
	 * Allows the returned animation to be awaited or promise-chained.
	 * Reads `this.finished` fresh on every call so replayed animations resolve
	 * on the new promise.
	 */
	then(onResolve: VoidFunction, onReject?: VoidFunction) {
		return this.finished.then(onResolve, onReject);
	}

	protected updateFinished() {
		this._finished = new Promise<void>((resolve) => {
			this.resolveFinishedPromise = resolve;
		});
	}

	protected notifyFinished() {
		this.resolveFinishedPromise();
	}
}
