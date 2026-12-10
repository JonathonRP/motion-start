import { createAttachmentKey } from 'svelte/attachments';
import { describe, expect, test, vi } from 'vitest';
import type { MotionProps } from '../../../../motion/types.js';
import { filterProps } from '../filter-props.js';

describe('filterProps', () => {
	test('forwards standard DOM and SVG props while filtering motion props', () => {
		const getProps = vi.fn(
			() =>
				({
					id: 'box',
					class: 'card',
					'data-testid': 'motion-box',
					viewBox: '0 0 100 100',
					initial: { opacity: 0 },
					animate: { opacity: 1 },
					exit: { opacity: 0 },
					whileHover: { scale: 1.1 },
					layout: true,
					transition: { duration: 0.2 },
					onAnimationComplete: vi.fn(),
				}) as MotionProps
		);

		const filtered = filterProps(getProps, true, false);

		expect(getProps).toHaveBeenCalledTimes(1);
		expect(filtered).toEqual({
			id: 'box',
			class: 'card',
			'data-testid': 'motion-box',
			viewBox: '0 0 100 100',
		});
	});

	test('forwards motion props when forwardMotionProps is true', () => {
		const animate = { opacity: 1 };
		const filtered = filterProps(
			() =>
				({
					id: 'custom',
					animate,
					layout: true,
				}) as MotionProps,
			true,
			true
		);

		expect(filtered).toEqual({
			id: 'custom',
			animate,
			layout: true,
		});
	});

	test('strips appear for DOM elements even when forwardMotionProps is true, but allows it for non-DOM', () => {
		const props = () => ({ id: 'hero', appear: true }) as MotionProps;

		expect(filterProps(props, true, true)).toEqual({ id: 'hero' });
		expect(filterProps(props, true, false)).toEqual({ id: 'hero' });
		expect(filterProps(props, false, true)).toEqual({ id: 'hero', appear: true });
	});

	test('filters object values prop but preserves string values prop when forwarded', () => {
		const withObjectValues = filterProps(() => ({ id: 'a', values: { x: 1 } }) as unknown as MotionProps, true, true);
		expect(withObjectValues).toEqual({ id: 'a' });

		const withNullValues = filterProps(() => ({ id: 'b', values: null }) as unknown as MotionProps, true, true);
		expect(withNullValues).toEqual({ id: 'b' });

		const withStringValues = filterProps(
			() => ({ id: 'c', values: '1 0 0 0 0' }) as unknown as MotionProps,
			true,
			true
		);
		expect(withStringValues).toEqual({ id: 'c', values: '1 0 0 0 0' });
	});

	test('forwards native onDrag* listeners only when draggable is truthy', () => {
		const onDrag = vi.fn();
		const onDragStart = vi.fn();
		const onDragEnd = vi.fn();

		const withoutDraggable = filterProps(
			() => ({ id: 'no-drag', onDrag, onDragStart, onDragEnd }) as MotionProps,
			true,
			false
		);
		expect(withoutDraggable).toEqual({ id: 'no-drag' });

		const withDraggable = filterProps(
			() => ({ id: 'native-drag', draggable: true, onDrag, onDragStart, onDragEnd }) as unknown as MotionProps,
			true,
			false
		);
		expect(withDraggable).toEqual({
			id: 'native-drag',
			draggable: true,
			onDrag,
			onDragStart,
			onDragEnd,
		});
	});

	test('preserves Svelte attachment symbols and drops non-attachment symbols', () => {
		const attachKey = createAttachmentKey();
		const otherSymbol = Symbol('other');
		const attachment = vi.fn();

		const filtered = filterProps(
			() =>
				({
					id: 'sym',
					[attachKey]: attachment,
					[otherSymbol]: 'secret',
				}) as unknown as MotionProps,
			true,
			false
		) as Record<PropertyKey, unknown>;

		expect(filtered.id).toBe('sym');
		expect(filtered[attachKey]).toBe(attachment);
		expect(otherSymbol in filtered).toBe(false);
	});
});
