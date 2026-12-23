import type { Attachment } from 'svelte/attachments';
import type { HTMLAttributes, SVGAttributes } from 'svelte/elements';
import type { TransitionConfig } from 'svelte/transition';
import type {
	attachMotion,
	createMotionPreset,
	DragConstraintsInfo,
	DragConstraintsResolver,
	DragConstraintsValue,
	getSpringOptions,
	HTMLMotionProps,
	MotionAttachmentOptions,
	MotionExitOptions,
	MotionPreset,
	MotionSpreadProps,
	motionEnter,
	motionExit,
	motionProps,
	ResolvedConstraints,
	Spring,
	SpringFactory,
	SpringGenerator,
	spring,
	springValue,
	Transition,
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

	it('supports visualDuration and bounce on Spring, Transition, springValue, and spring shorthand', () => {
		assertType<Spring>({
			type: 'spring',
			visualDuration: 0.5,
			bounce: 0.25,
		});

		assertType<Transition>({
			type: 'spring',
			visualDuration: 0.4,
			bounce: -0.5,
		});

		type SpringValueConfig = Parameters<typeof springValue>[1];
		assertType<SpringValueConfig>({
			visualDuration: 0.3,
			bounce: 0.2,
		});

		type SpringShorthand = (
			visualDuration?: number,
			bounce?: number
		) => {
			calculatedDuration: number | null;
			next: (t: number) => { value: number; done: boolean };
			velocity: (t: number) => number;
			retarget: (keyframes: number[], newVelocity: number) => void;
			toString: () => string;
		};
		assertType<SpringShorthand>({} as typeof spring);
		assertType<SpringFactory>({} as typeof spring);
		assertType<SpringGenerator>(({} as typeof spring)(0.4, 0.2));

		const resolved = ({} as typeof getSpringOptions)({ visualDuration: 0.4, bounce: 0.2 });
		assertType<number>(resolved.stiffness);
		assertType<number>(resolved.damping);
		assertType<number>(resolved.mass);
	});

	it('supports functional dragConstraints with DragConstraintsInfo and rejects null', () => {
		const resolver: DragConstraintsResolver = ({ offset, target, velocity, point, delta, constraints }) => {
			assertType<number>(offset.x);
			assertType<number>(target.y);
			assertType<number>(velocity.x);
			assertType<number>(point.x);
			assertType<number>(delta.y);
			assertType<ResolvedConstraints | false | undefined>(constraints);

			if (constraints === false || Math.hypot(offset.x, offset.y) > 56) {
				return false;
			}
			return { top: 0, right: 0, bottom: 0, left: 0 };
		};

		assertType<HTMLMotionProps<'div'>>({
			drag: true,
			dragConstraints: resolver,
		});

		assertType<DragConstraintsValue>(false);
		assertType<DragConstraintsValue>({ left: -50, right: 50 });
		assertType<DragConstraintsInfo>({
			point: { x: 0, y: 0 },
			delta: { x: 0, y: 0 },
			offset: { x: 10, y: 20 },
			velocity: { x: 0, y: 0 },
			target: { x: 10, y: 20 },
			constraints: undefined,
		});

		// @ts-expect-error null is not a valid dragConstraints return value
		const invalidResolver: DragConstraintsResolver = () => null;
		void invalidResolver;
	});
});
