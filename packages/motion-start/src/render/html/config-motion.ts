/** 
based on framer-motion@11.11.11,
Copyright (c) 2018 Framer B.V.
*/

import type { MotionComponentConfig } from '../../motion/index.svelte.js';
import { makeUseVisualState } from '../../motion/utils/use-visual-state.svelte.js';
import { scrapeMotionValuesFromProps } from './utils/scrape-motion-values.svelte.js';

export const htmlMotionConfig: Partial<MotionComponentConfig<HTMLElement>> = {
	useVisualState: makeUseVisualState({
		scrapeMotionValuesFromProps,
	}),
} satisfies Partial<MotionComponentConfig<HTMLElement>>;
