import type { StepId } from './types.js';

export const stepsOrder: StepId[] = [
	'setup', // Compute
	'read', // Read
	'resolveKeyframes', // Write/Read/Write/Read
	'update', // Compute
	'preRender', // Compute
	'render', // Write
	'postRender', // Compute
];
