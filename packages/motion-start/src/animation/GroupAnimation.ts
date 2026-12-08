/**
based on motion@12,
Copyright (c) 2018 Framer B.V.
*/

import type { ProgressTimeline } from '../render/dom/scroll/observe.js';
import { supportsScrollTimeline } from '../render/dom/scroll/supports.js';
import type { AnimationPlaybackControls } from './types.js';

export class GroupAnimation implements Omit<AnimationPlaybackControls, 'then'> {
	animations: AnimationPlaybackControls[];

	constructor(animations: Array<AnimationPlaybackControls | undefined>) {
		this.animations = animations.filter(Boolean) as AnimationPlaybackControls[];
	}

	/**
	 * Read each member's own finished promise afresh rather than treating the
	 * controls themselves as one-shot thenables. Members that predate the
	 * `finished` getter fall back to the controls object, which is itself a
	 * thenable. An empty group resolves immediately.
	 */
	get finished(): Promise<void> {
		return Promise.all(this.animations.map((animation) => animation.finished ?? animation)).then(() => undefined);
	}

	/**
	 * Polling interface for functional properties.
	 */
	getAll<K extends keyof AnimationPlaybackControls>(propName: K): AnimationPlaybackControls[K] | undefined {
		return this.animations[0]?.[propName];
	}

	setAll<K extends 'time' | 'speed'>(propName: K, newValue: AnimationPlaybackControls[K]) {
		for (let i = 0; i < this.animations.length; i++) {
			this.animations[i][propName] = newValue;
		}
	}

	attachTimeline(
		timeline: ProgressTimeline,
		fallback?: (animation: AnimationPlaybackControls) => VoidFunction
	): VoidFunction {
		const subscriptions = this.animations.map((animation) => {
			if (supportsScrollTimeline() && animation.attachTimeline) {
				return animation.attachTimeline(timeline, fallback);
			} else {
				return fallback && fallback(animation);
			}
		});

		return () => {
			subscriptions.forEach((cancel, i) => {
				cancel && cancel();
				this.animations[i].stop();
			});
		};
	}

	get time() {
		return this.getAll('time') ?? 0;
	}

	set time(time: number) {
		this.setAll('time', time);
	}

	get speed() {
		return this.getAll('speed') ?? 1;
	}

	set speed(speed: number) {
		this.setAll('speed', speed);
	}

	get state(): AnimationPlayState {
		return this.getAll('state') ?? 'idle';
	}

	get startTime() {
		return this.getAll('startTime') ?? null;
	}

	get duration() {
		let max = 0;
		for (let i = 0; i < this.animations.length; i++) {
			max = Math.max(max, this.animations[i].duration);
		}
		return max;
	}

	private runAll(methodName: 'play' | 'pause' | 'stop' | 'cancel' | 'complete') {
		this.animations.forEach((controls) => controls[methodName]());
	}

	flatten() {
		this.animations.forEach((controls) => controls.flatten?.());
	}

	play() {
		this.runAll('play');
	}

	pause() {
		this.runAll('pause');
	}

	// Bound to accommodate common `return animation.stop` pattern
	stop = () => this.runAll('stop');

	cancel() {
		this.runAll('cancel');
	}

	complete() {
		this.runAll('complete');
	}
}
