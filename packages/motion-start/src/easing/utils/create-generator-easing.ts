/** 
based on framer-motion@11.11.11,
Copyright (c) 2018 Framer B.V.
*/

import { spring } from '../../animation/generators/spring/index.js';
import { calcGeneratorDuration, maxGeneratorDuration } from '../../animation/generators/utils/calc-duration.js';
import type { GeneratorFactory, Transition } from '../../animation/types.js';
import { millisecondsToSeconds } from '../../utils/time-conversion.js';

interface GeneratorEasingResult {
	type: 'keyframes';
	ease: (progress: number) => number;
	duration: number;
}

const MAX_SPRING_EASING_CACHE_SIZE = 256;
const springEasingCache = new Map<string, GeneratorEasingResult>();

const CACHEABLE_OPTION_KEYS = new Set([
	'stiffness',
	'damping',
	'mass',
	'bounce',
	'duration',
	'visualDuration',
	'velocity',
	'restSpeed',
	'restDelta',
	'from',
	'to',
	'keyframes',
	'type',
]);

const NUMERIC_SPRING_KEYS = new Set([
	'stiffness',
	'damping',
	'mass',
	'bounce',
	'duration',
	'visualDuration',
	'velocity',
	'restSpeed',
	'restDelta',
]);

function getSpringCacheKey(options: Transition, scale: number, createGenerator: GeneratorFactory): string | null {
	if (createGenerator !== spring) return null;
	if (typeof scale !== 'number' || !Number.isFinite(scale)) return null;

	const record = options as Record<string, unknown>;

	for (const key in record) {
		if (!Object.hasOwn(record, key)) continue;
		const value = record[key];
		if (value === undefined) continue;

		if (key === 'type') {
			if (value !== 'spring' && value !== spring) return null;
			continue;
		}

		if (!CACHEABLE_OPTION_KEYS.has(key)) return null;

		if (NUMERIC_SPRING_KEYS.has(key)) {
			if (typeof value !== 'number' || !Number.isFinite(value)) return null;
		} else if (value !== null && typeof value !== 'number' && typeof value !== 'string' && typeof value !== 'boolean') {
			return null;
		}
	}

	return `${scale}|${record.stiffness ?? ''}|${record.damping ?? ''}|${record.mass ?? ''}|${record.bounce ?? ''}|${record.duration ?? ''}|${record.visualDuration ?? ''}|${record.velocity ?? ''}|${record.restSpeed ?? ''}|${record.restDelta ?? ''}`;
}

/**
 * Create a progress => progress easing function from a generator.
 */
export function createGeneratorEasing(
	options: Transition,
	scale = 100,
	createGenerator: GeneratorFactory
): GeneratorEasingResult {
	const cacheKey = getSpringCacheKey(options, scale, createGenerator);
	if (cacheKey !== null) {
		const cached = springEasingCache.get(cacheKey);
		if (cached) return cached;
	}

	const generator = createGenerator({ ...options, keyframes: [0, scale] });
	const duration = Math.min(generator.calculatedDuration ?? calcGeneratorDuration(generator), maxGeneratorDuration);

	const result: GeneratorEasingResult = {
		type: 'keyframes',
		ease: (progress: number) => generator.next(duration * progress).value / scale,
		duration: millisecondsToSeconds(duration),
	};

	if (cacheKey !== null) {
		if (springEasingCache.size >= MAX_SPRING_EASING_CACHE_SIZE) {
			const oldestKey = springEasingCache.keys().next().value;
			if (oldestKey !== undefined) {
				springEasingCache.delete(oldestKey);
			}
		}
		springEasingCache.set(cacheKey, result);
	}

	return result;
}
