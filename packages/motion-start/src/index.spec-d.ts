import type { Attachment } from 'svelte/attachments';
import type { HTMLAttributes, SVGAttributes } from 'svelte/elements';
import type { SpringOptions as SvelteSpringOpts, TweenOptions } from 'svelte/motion';
import type { FadeParams, FlyParams, fade, fly, TransitionConfig } from 'svelte/transition';
import type {
	attachMotion,
	createMotionPreset,
	createSvelteTransition,
	fromSvelteSpring,
	fromSvelteTransition,
	getSpringOptions,
	HTMLMotionProps,
	MotionAttachmentOptions,
	MotionExitOptions,
	MotionPreset,
	MotionSpreadProps,
	MotionTransition,
	motionEnter,
	motionExit,
	motionProps,
	Spring,
	SpringFactory,
	SpringGenerator,
	SvelteTransitionTiming,
	spring,
	springValue,
	Transition,
	Tween,
	toSvelteTransition,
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
		assertType<TransitionConfig | (() => TransitionConfig)>({} as ReturnType<ExitFn>);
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

	it('supports bidirectional Svelte transition and svelte/motion interop types', () => {
		const timing = ({} as typeof toSvelteTransition)({
			type: 'spring',
			visualDuration: 0.4,
			bounce: 0.3,
		});
		assertType<SvelteTransitionTiming>(timing);
		assertType<FadeParams>(timing);
		assertType<FlyParams>({ y: 20, ...timing });
		assertType<TweenOptions<number>>(timing);

		const fromGen = ({} as typeof toSvelteTransition)(({} as typeof spring)(0.35, 0.2));
		assertType<SvelteTransitionTiming>(fromGen);

		const wrappedFly = ({} as typeof createSvelteTransition)({} as typeof fly, {
			type: 'spring',
			visualDuration: 0.35,
			bounce: 0.25,
		});
		assertType<TransitionConfig>(wrappedFly({} as Element, { y: 16 }));

		const motionTween = ({} as typeof fromSvelteTransition)({
			duration: 400,
			delay: 50,
			easing: (t) => t,
		});
		assertType<Tween>(motionTween);

		const motionSpring = ({} as typeof fromSvelteSpring)({
			stiffness: 0.15,
			damping: 0.8,
			precision: 0.01,
		} satisfies SvelteSpringOpts);
		assertType<Spring>(motionSpring);

		assertType<MotionTransition>({} as typeof fade);
		assertType<MotionTransition>([{} as typeof fly, { y: 20, duration: 300 }] as const);
		assertType<HTMLMotionProps<'div'>>({ transition: {} as typeof fade });
		assertType<HTMLMotionProps<'div'>>({ transition: [{} as typeof fly, { y: 20 }] });
	});
});
