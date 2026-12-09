/**
based on motion@12,
Copyright (c) 2018 Framer B.V.
*/

const browserColorFunctions = /^(?:oklch|oklab|lab|lch|color|color-mix|light-dark)\(/;

export const hasBrowserOnlyColors = (keyframes: unknown[]): boolean =>
	keyframes.some((keyframe) => typeof keyframe === 'string' && browserColorFunctions.test(keyframe));
