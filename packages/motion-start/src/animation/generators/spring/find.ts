/**
based on motion@12,
Copyright (c) 2018 Framer B.V.
*/

import { clamp } from '../../../utils/clamp.js';
import { warning } from '../../../utils/errors.js';
import { millisecondsToSeconds, secondsToMilliseconds } from '../../../utils/time-conversion.js';
import type { SpringOptions } from '../../types.js';

/**
 * This is ported from the Framer implementation of duration-based spring resolution.
 */

type Resolver = (num: number) => number;

const safeMin = 0.001;
export const minDuration = 0.01;
export const maxDuration = 10.0;
export const minDamping = 0.05;
export const maxDamping = 1;
export const defaultDuration = 800;
export const defaultBounce = 0.3;

/**
 * Maps bounce to a damping ratio as SwiftUI does: 0 is critically damped, and
 * it approaches undamped towards 1 and infinitely overdamped towards -1. Both
 * ends are limited so the spring still moves and settles.
 */
export const bounceToDampingRatio = (bounce: number) =>
	bounce < 0 ? 1 / Math.max(1 + bounce, minDamping) : Math.max(1 - bounce, minDamping);

/**
 * Scales an overdamped spring's undamped frequency so that, at its defining
 * time, it has as far left to go as the critically damped spring that's
 * criticalFreqTime radians in by then. A negative bounce then changes the
 * shape of the curve, not when it arrives. 1 at a damping ratio of 1, so
 * there's no jump at a bounce of 0.
 *
 * Solved by Newton on the remaining distance (times fast - slow), which is
 * convex from criticalFreqTime onwards. criticalFreqTime is always below the
 * answer, so it converges from below without overshooting.
 */
export function overdampedFreqScale(dampingRatio: number, criticalFreqTime: number) {
	if (!(dampingRatio > 1)) return 1;

	const root = Math.sqrt(dampingRatio * dampingRatio - 1);
	const slow = dampingRatio - root;
	const fast = dampingRatio + root;
	const target = 2 * root * Math.exp(-criticalFreqTime) * (1 + criticalFreqTime);

	return (
		approximateRoot(
			(freqTime) => fast * Math.exp(-slow * freqTime) - slow * Math.exp(-fast * freqTime) - target,
			(freqTime) => Math.exp(-fast * freqTime) - Math.exp(-slow * freqTime),
			criticalFreqTime
		) / criticalFreqTime
	);
}

/**
 * Assumes zero initial velocity: duration springs start from rest so they end
 * exactly at their duration. Only resolves without valid physics.
 */
export function findSpring({ duration = defaultDuration, bounce = defaultBounce, mass = 1 }: SpringOptions) {
	let envelope: Resolver;
	let derivative: Resolver;

	const safeDuration = Number.isNaN(duration) ? defaultDuration : duration;

	warning(
		safeDuration <= secondsToMilliseconds(maxDuration),
		'Spring duration must be 10 seconds or less',
		'spring-duration-limit'
	);

	const dampingRatio = bounceToDampingRatio(bounce);

	duration = clamp(minDuration, maxDuration, millisecondsToSeconds(safeDuration));

	if (dampingRatio < 1) {
		/**
		 * Underdamped spring
		 */
		envelope = (undampedFreq) => {
			const exponentialDecay = undampedFreq * dampingRatio;
			const delta = exponentialDecay * duration;
			const b = calcAngularFreq(undampedFreq, dampingRatio);
			const c = Math.exp(-delta);
			return safeMin - (exponentialDecay / b) * c;
		};

		derivative = (undampedFreq) => {
			const exponentialDecay = undampedFreq * dampingRatio;
			const delta = exponentialDecay * duration;
			const e = dampingRatio * dampingRatio * undampedFreq * undampedFreq * duration;
			const f = Math.exp(-delta);
			const g = calcAngularFreq(undampedFreq * undampedFreq, dampingRatio);
			const factor = -envelope(undampedFreq) + safeMin > 0 ? -1 : 1;
			return (factor * -e * f) / g;
		};
	} else {
		/**
		 * Critically-damped spring. Overdamped springs reuse this root,
		 * scaled below.
		 */
		envelope = (undampedFreq) => {
			const a = Math.exp(-undampedFreq * duration);
			const b = undampedFreq * duration + 1;
			return -safeMin + a * b;
		};

		derivative = (undampedFreq) => {
			const a = Math.exp(-undampedFreq * duration);
			const b = -undampedFreq * (duration * duration);
			return a * b;
		};
	}

	const initialGuess = 5 / duration;
	const criticalFreq = approximateRoot(envelope, derivative, initialGuess);
	const undampedFreq = criticalFreq * overdampedFreqScale(dampingRatio, criticalFreq * duration);

	const durationMs = secondsToMilliseconds(duration);
	const stiffness = undampedFreq * undampedFreq * mass;
	const damping = dampingRatio * 2 * Math.sqrt(mass * stiffness);

	if (Number.isNaN(stiffness) || Number.isNaN(damping)) {
		return {
			stiffness: 100,
			damping: 10,
			duration: durationMs,
		};
	}

	return {
		stiffness,
		damping,
		duration: durationMs,
	};
}

const rootIterations = 12;
function approximateRoot(envelope: Resolver, derivative: Resolver, initialGuess: number): number {
	let result = initialGuess;
	for (let i = 1; i < rootIterations; i++) {
		result = result - envelope(result) / derivative(result);
	}
	return result;
}

export function calcAngularFreq(undampedFreq: number, dampingRatio: number) {
	return undampedFreq * Math.sqrt(1 - dampingRatio * dampingRatio);
}
