// @vitest-environment node

import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { serializeServerStyle } from '../utils/serialize-server-style.js';
import MotionAttachmentSsrFixture from './MotionAttachmentSsrFixture.svelte';

function parseStyleAttribute(style: string) {
	return Object.fromEntries(
		style
			.split(';')
			.map((declaration) => declaration.trim())
			.filter(Boolean)
			.map((declaration) => {
				const separator = declaration.indexOf(':');
				return [declaration.slice(0, separator).trim(), declaration.slice(separator + 1).trim()];
			})
	);
}

function getOpeningTag(body: string, testId: string) {
	return body.match(new RegExp(`<[a-zA-Z][^>]*data-testid="${testId}"[^>]*>`))?.[0] ?? '';
}

function getStyleAttribute(tag: string) {
	return tag.match(/\sstyle="([^"]*)"/)?.[1] ?? '';
}

describe('motionProps / attachMotion SSR', () => {
	it('serializes initial HTML styles, CSS variables, draggable, and tabindex without leaking motion props', () => {
		const { body } = render(MotionAttachmentSsrFixture);
		const tag = getOpeningTag(body, 'ssr-props-html');
		const styleAttr = getStyleAttribute(tag);

		expect(tag).not.toBe('');
		expect(tag).toContain('draggable="false"');
		expect(tag).toContain('tabindex="0"');
		expect(tag).not.toContain('initial=');
		expect(tag).not.toContain('animate=');
		expect(tag).not.toContain('whileTap=');
		expect(tag).not.toContain('drag=');

		const styles = parseStyleAttribute(styleAttr);
		expect(styles.opacity).toBe('0.25');
		expect(styles.transform).toBe('translateX(24px)');
		expect(styles['--accentColor']).toBe('rebeccapurple');
		expect(styles['background-color']).toBe('tomato');
		expect(styles['-webkit-filter']).toBe('blur(1px)');
		expect(styles.position).toBeUndefined();
		expect(styleAttr).toContain('background-image: \\00005c');
		expect(styleAttr).toContain('color: red\\00003b position: fixed');
	});

	it('serializes SVG attributes and styles when `as` specifies an SVG tag', () => {
		const { body } = render(MotionAttachmentSsrFixture);
		const tag = getOpeningTag(body, 'ssr-props-svg');

		expect(tag).not.toBe('');
		expect(tag).toContain('r="18"');
		expect(tag).toContain('cx="40"');
		expect(tag).toContain('opacity="0.4"');
		expect(tag).not.toContain('as=');

		const pathTag = getOpeningTag(body, 'ssr-props-svg-path');
		expect(pathTag).toContain('stroke-width="4"');
		expect(pathTag).not.toContain('strokeWidth=');
	});

	it('preserves valid CSS escapes in serialized styles while neutralizing declaration injection', () => {
		const { body } = render(MotionAttachmentSsrFixture);
		const tag = getOpeningTag(body, 'ssr-props-css-escape');
		const styleAttr = getStyleAttribute(tag);

		expect(styleAttr).toContain('background-image: url(&quot;icon\\2e svg&quot;);');

		const longRun = `${'\\'.repeat(16_000)}x`;
		const start = performance.now();
		const serialized = serializeServerStyle({ content: longRun });
		expect(performance.now() - start).toBeLessThan(100);
		expect(serialized).toBe(`content: ${longRun};`);
	});

	it('merges preset defaults and nested style overrides during SSR', () => {
		const { body } = render(MotionAttachmentSsrFixture);
		const tag = getOpeningTag(body, 'ssr-props-preset');
		const styles = parseStyleAttribute(getStyleAttribute(tag));

		expect(styles.opacity).toBe('0.2');
		expect(styles.transform).toBe('translateY(12px)');
		expect(styles['background-color']).toBe('tomato');
		expect(styles.padding).toBe('8px');
		expect(styles.color).toBe('white');
	});

	it('evaluates getter inputs during SSR', () => {
		const { body } = render(MotionAttachmentSsrFixture);
		const tag = getOpeningTag(body, 'ssr-props-getter');
		const styles = parseStyleAttribute(getStyleAttribute(tag));

		expect(styles.opacity).toBe('0.5');
		expect(styles.transform).toBe('scale(0.8)');
	});

	it('respects AnimatePresence initial={false} context during SSR', () => {
		const { body } = render(MotionAttachmentSsrFixture);
		const tag = getOpeningTag(body, 'ssr-props-presence-initial-false');
		const styles = parseStyleAttribute(getStyleAttribute(tag));

		expect(styles.opacity).toBe('0.75');
		expect(styles.transform).toBe('translateX(10px)');
	});

	it('renders attachMotion safely on the server without throwing or leaking attributes', () => {
		const { body } = render(MotionAttachmentSsrFixture);
		const tag = getOpeningTag(body, 'ssr-attach-only');

		expect(tag).toBe('<div data-testid="ssr-attach-only">');
	});
});
