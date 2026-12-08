import { describe, expect, test } from 'vitest';
import { useId } from '../useId.js';

describe('useId', () => {
	test('returns incrementing string IDs on each call', () => {
		const first = Number(useId());
		const second = useId();
		const third = useId();

		expect(Number.isInteger(first)).toBe(true);
		expect(second).toBe(String(first + 1));
		expect(third).toBe(String(first + 2));
	});
});
