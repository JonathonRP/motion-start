import type { Attachment } from 'svelte/attachments';
import type { HTMLAttributes, SVGAttributes } from 'svelte/elements';
import type { TransitionConfig } from 'svelte/transition';
import type {
	attachMotion,
	createMotionPreset,
	HTMLMotionProps,
	MotionAttachmentOptions,
	MotionExitOptions,
	MotionPreset,
	MotionSpreadProps,
	motionEnter,
	motionExit,
	motionProps,
} from './index.js';

describe('public entry type surface', () => {
	it('exports HTMLMotionProps so consumers can type wrapper components', () => {
		type ButtonWrapperProps = HTMLMotionProps<'button'> & { label: string };

		assertType<ButtonWrapperProps>({
			label: 'Save',
			type: 'submit',
			animate: { opacity: 1 },
			whileHover: { scale: 1.1 },
		});
	});

	it('exports attachMotion, motionProps, createMotionPreset, motionExit, and motionEnter with DOM-compatible types', () => {
		type AttachFn = typeof attachMotion;
		type SpreadFn = typeof motionProps;
		type PresetFn = typeof createMotionPreset;
		type ExitFn = typeof motionExit;
		type EnterFn = typeof motionEnter;

		assertType<Attachment<HTMLElement | SVGElement>>((() => undefined) as ReturnType<AttachFn>);
		assertType<MotionSpreadProps>({} as ReturnType<SpreadFn>);
		assertType<HTMLAttributes<HTMLDivElement>>({} as MotionSpreadProps);
		assertType<SVGAttributes<SVGCircleElement>>({} as MotionSpreadProps);
		assertType<MotionPreset>({} as ReturnType<PresetFn>);
		assertType<TransitionConfig>({} as ReturnType<ExitFn>);
		assertType<TransitionConfig | (() => TransitionConfig)>({} as ReturnType<EnterFn>);

		assertType<MotionAttachmentOptions>({
			as: 'circle',
			initial: { opacity: 0 },
			animate: { opacity: 1 },
			whileHover: { scale: 1.05 },
		});
		assertType<MotionExitOptions>({
			mode: 'popLayout',
			onExitComplete: () => undefined,
		});
	});
});
