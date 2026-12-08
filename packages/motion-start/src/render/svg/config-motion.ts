/** 
based on framer-motion@11.11.11,
Copyright (c) 2018 Framer B.V.
*/

import type { MotionComponentConfig } from '../../motion/index.svelte.js';
import type { SVGRenderState } from './types.js';
import { scrapeMotionValuesFromProps as scrapeSVGProps } from './utils/scrape-motion-values.svelte.js';
import { makeUseVisualState } from '../../motion/utils/use-visual-state.svelte.js';
import { createSvgRenderState } from './utils/create-render-state.js';
import type { ScrapeMotionValuesFromProps } from '../types.js';

export const svgMotionConfig: Partial<MotionComponentConfig<SVGElement, SVGRenderState>> = {
	useVisualState: makeUseVisualState({
		scrapeMotionValuesFromProps: scrapeSVGProps as ScrapeMotionValuesFromProps,
		createRenderState: createSvgRenderState,
	}),
} satisfies Partial<MotionComponentConfig<SVGElement, SVGRenderState>>;
