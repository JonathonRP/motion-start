import { describe, expect, it, vi } from 'vitest';
import type { VisualElement } from '../../../render/VisualElement.svelte.js';
import { ref as createRef } from '../../../utils/ref.svelte.js';
import { useMotionRef } from '../use-motion-ref.svelte.js';
import type { VisualState } from '../use-visual-state.svelte.js';

function createMocks() {
	const visualState: VisualState<HTMLElement, Record<string, unknown>> = {
		latestValues: {},
		renderState: {},
		mount: vi.fn(),
	};
	const visualElement = {
		mount: vi.fn(),
		unmount: vi.fn(),
	} as unknown as VisualElement<HTMLElement>;

	return { visualState, visualElement };
}

describe('useMotionRef', () => {
	it('mounts and unmounts visualState, visualElement, and a callback externalRef', () => {
		const { visualState, visualElement } = createMocks();
		const externalRef = vi.fn();
		const node = document.createElement('div');

		const refCallback = useMotionRef(visualState, visualElement, externalRef);
		expect(typeof refCallback).toBe('function');

		refCallback(node);
		expect(visualState.mount).toHaveBeenCalledWith(node);
		expect(visualElement.mount).toHaveBeenCalledWith(node);
		expect(externalRef).toHaveBeenCalledWith(node);

		refCallback(null);
		expect(visualElement.unmount).toHaveBeenCalledTimes(1);
		expect(externalRef).toHaveBeenLastCalledWith(null);
	});

	it('updates a mutable ref object on mount and resets it to null on unmount', () => {
		const { visualState, visualElement } = createMocks();
		const externalRef = createRef<HTMLElement | null>(null);
		const node = document.createElement('div');

		const refCallback = useMotionRef(visualState, visualElement, externalRef);

		refCallback(node);
		expect(externalRef.current).toBe(node);

		refCallback(null);
		expect(externalRef.current).toBeNull();
	});
});
