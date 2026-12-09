/** 
based on framer-motion@11.11.11,
Copyright (c) 2018 Framer B.V.
*/

import type { MotionComponentConfig } from '../../motion/index.svelte.js';
import { makeUseVisualState } from '../../motion/utils/use-visual-state.svelte.js';
import type { ScrapeMotionValuesFromProps } from '../types.js';
import { scrapeMotionValuesFromProps as scrapeSVGProps } from './utils/scrape-motion-values.svelte.js';

export const svgMotionConfig: Partial<MotionComponentConfig<SVGElement>> = {
	useVisualState: makeUseVisualState({
		scrapeMotionValuesFromProps: scrapeSVGProps as ScrapeMotionValuesFromProps,
	}),
} satisfies Partial<MotionComponentConfig<SVGElement>>;
