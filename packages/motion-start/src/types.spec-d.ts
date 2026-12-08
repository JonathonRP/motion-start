import type { MotionStyle } from './motion/types.js';
import type { KeyframesTarget, SingleTarget, Target, TargetAndTransition } from './types.js';

describe('animation target types', () => {
	it('accepts numeric CSS lengths and SVG geometry keyframes', () => {
		assertType<Target>({ width: 100 });
		assertType<TargetAndTransition>({ r: [30, 33] });
		assertType<SingleTarget>(42);
		assertType<SingleTarget>('100px');
		assertType<KeyframesTarget>([0, 100]);
		assertType<KeyframesTarget>([null, '50%']);
		assertType<MotionStyle>({ x: 10, opacity: 1, radius: 4 });
	});

	it('rejects removed CustomValueType objects in targets and styles', () => {
		const legacyCustomValue = {
			mix: (_from: unknown, _to: unknown) => (_p: number) => 0,
			toValue: () => 0,
		};

		// @ts-expect-error CustomValueType is no longer supported in SingleTarget
		const _single: SingleTarget = legacyCustomValue;
		// @ts-expect-error CustomValueType is no longer supported in Target
		const _target: Target = { x: legacyCustomValue };
		// @ts-expect-error CustomValueType is no longer supported in MotionStyle
		const _style: MotionStyle = { x: legacyCustomValue };
		void [_single, _target, _style];
	});
});
