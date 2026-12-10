/**
 * based on framer-motion@11.11.11,
 * Copyright (c) 2018 Framer B.V.
 */

import { describe, expect, test, vi } from 'vitest';
import { nodeGroup } from '../group.js';
import type { IProjectionNode } from '../types.js';
import { createTestNode } from './TestProjectionNode.svelte.js';

describe('nodeGroup', () => {
	test('it notifies grouped nodes when any one of them will update', async () => {
		const a = createTestNode(undefined, { layout: true });
		a.mount({});
		const b = createTestNode(undefined, { layout: true });
		b.mount({});
		const bLayoutUpdate = vi.fn();
		b.addEventListener('didUpdate', bLayoutUpdate);
		const group = nodeGroup();
		group.add(a as unknown as IProjectionNode<unknown>);
		group.add(b as unknown as IProjectionNode<unknown>);
		a.willUpdate();
		a.root.didUpdate();
		await new Promise<void>((resolve) => queueMicrotask(resolve));
		expect(bLayoutUpdate).toBeCalledTimes(1);
	});
});
