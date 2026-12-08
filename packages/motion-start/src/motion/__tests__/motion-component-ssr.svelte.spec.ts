// @vitest-environment node

import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { motion } from '../../index.js';
import MotionComponentSsrFixture from './MotionComponentSsrFixture.svelte';

function getOpeningTag(body: string, testId: string) {
	return body.match(new RegExp(`<div[^>]*data-testid="${testId}"[^>]*>`))?.[0] ?? '';
}

function getAppearId(tag: string) {
	return tag.match(/\sdata-framer-appear-id="([^"]+)"/)?.[1];
}

describe('MotionComponent SSR', () => {
	it('generates distinct, deterministic data-framer-appear-id values for sibling appearing elements', () => {
		const first = render(MotionComponentSsrFixture, { idPrefix: 'ssr' });
		const second = render(MotionComponentSsrFixture, { idPrefix: 'ssr' });

		const idA1 = getAppearId(getOpeningTag(first.body, 'ssr-appear-a'));
		const idB1 = getAppearId(getOpeningTag(first.body, 'ssr-appear-b'));
		const idA2 = getAppearId(getOpeningTag(second.body, 'ssr-appear-a'));
		const idB2 = getAppearId(getOpeningTag(second.body, 'ssr-appear-b'));

		expect(idA1).toMatch(/^motion-/);
		expect(idB1).toMatch(/^motion-/);
		expect(idA1).not.toBe(idB1);
		expect(idA1).toBe(idA2);
		expect(idB1).toBe(idB2);
	});

	it('isolates sibling variant context during SSR so every sibling inherits the parent initial variant', () => {
		const { body } = render(MotionComponentSsrFixture);

		const sibling1 = getOpeningTag(body, 'ssr-sibling-1');
		const sibling2 = getOpeningTag(body, 'ssr-sibling-2');

		expect(sibling1).toContain('opacity: 0.25;');
		expect(sibling2).toContain('opacity: 0.25;');
	});

	it('respects forwardMotionProps during SSR', () => {
		const { body } = render(MotionComponentSsrFixture);

		const filtered = getOpeningTag(body, 'ssr-custom-filtered');
		const forwarded = getOpeningTag(body, 'ssr-custom-forwarded');

		expect(filtered).toContain('data-has-animate="false"');
		expect(filtered).toContain('data-has-initial="false"');
		expect(forwarded).toContain('data-has-animate="true"');
		expect(forwarded).toContain('data-has-initial="true"');
	});

	it('supports root-level SSR rendering of motion.div with appear', () => {
		const { body } = render(motion.div, {
			props: {
				'data-testid': 'root-ssr-appear',
				appear: true,
				initial: { opacity: 0 },
				animate: { opacity: 1 },
				transition: { type: 'tween', duration: 0.2 },
			},
			idPrefix: 'root',
		});

		const tag = getOpeningTag(body, 'root-ssr-appear');
		expect(getAppearId(tag)).toMatch(/^motion-root/);
		expect(tag).toContain('opacity: 0;');
	});
});
