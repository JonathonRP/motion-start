<svelte:options runes />

<script lang="ts">
import {
	AnimatePresence,
	attachMotion,
	createMotionPreset,
	LayoutGroup,
	motion,
	motionEnter,
	motionExit,
	motionProps,
} from '../../../index.js';
import type { Ref } from '../../../utils/safe-react-types.js';
import MotionAttachmentForwarder from './MotionAttachmentForwarder.svelte';

let {
	x = 0,
	getterX = 0,
	enabled = true,
	dynamicLayout = false,
	dragLayout = false,
	nestedChildLayout = false,
	showPresenceItem = true,
	showStandaloneExit = true,
	onHoverStart,
	onHoverEnd,
	onTap,
	onPresenceExitComplete,
	onStandaloneExitComplete,
	attachedRef,
}: {
	x?: number;
	getterX?: number;
	enabled?: boolean;
	dynamicLayout?: boolean;
	dragLayout?: boolean;
	nestedChildLayout?: boolean;
	showPresenceItem?: boolean;
	showStandaloneExit?: boolean;
	onHoverStart?: () => void;
	onHoverEnd?: () => void;
	onTap?: () => void;
	onPresenceExitComplete?: () => void;
	onStandaloneExitComplete?: () => void;
	attachedRef?: Ref<HTMLElement | SVGElement>;
} = $props();

let refMutatedOpacity = $state(0);

const cardPreset = createMotionPreset({
	initial: { opacity: 0.3 },
	animate: { opacity: 1 },
	transition: { duration: 0.01 },
	style: { padding: '10px', color: 'rgb(1, 2, 3)' },
});
</script>

<div
	data-testid="attach-inline"
	{@attach attachMotion({
		initial: { opacity: 0.2, x: 0 },
		animate: { opacity: 1, x },
		transition: { duration: 0.01 },
		ref: attachedRef,
	})}
>
	inline
</div>

<div
	data-testid="attach-getter"
	{@attach attachMotion(() => ({
		initial: { x: 0 },
		animate: { x: getterX },
		transition: { duration: 0.01 },
	}))}
>
	getter
</div>

<div
	data-testid="attach-conditional"
	{@attach enabled &&
		attachMotion({
			initial: { opacity: 0.5 },
			animate: { opacity: 1 },
			transition: { duration: 0.01 },
			whileHover: { scale: 1.1 },
		})}
>
	conditional
</div>

<div
	data-testid="spread-gestures"
	{...motionProps({
		initial: { scale: 1 },
		animate: { scale: 1 },
		whileHover: { scale: 1.2 },
		whileTap: { scale: 0.9 },
		transition: { duration: 0.01 },
		onHoverStart,
		onHoverEnd,
		onTap,
	})}
>
	gestures
</div>

<MotionAttachmentForwarder
	{...motionProps({
		initial: { opacity: 0.4 },
		animate: { opacity: 1 },
		transition: { duration: 0.01 },
	})}
>
	forwarded
</MotionAttachmentForwarder>

<svg width="100" height="100">
	<defs>
		<linearGradient
			data-testid="svg-linear-gradient"
			{@attach attachMotion({
				initial: { x1: 0 },
				animate: { x1: 1 },
				transition: { duration: 0.01 },
			})}
		></linearGradient>
	</defs>
	<circle
		data-testid="svg-circle"
		{@attach attachMotion({
			initial: { opacity: 0.3, r: 10 },
			animate: { opacity: 1, r: 25 },
			transition: { duration: 0.01 },
		})}
	/>
</svg>

<div
	data-testid="explicit-tabindex"
	tabindex="-1"
	{...motionProps({
		whileTap: { scale: 0.95 },
	})}
>
	explicit tabindex
</div>

<div
	data-testid="ref-mutated-getter"
	{@attach attachMotion(() => ({
		initial: { opacity: 0 },
		animate: { opacity: refMutatedOpacity },
		transition: { duration: 0.01 },
		ref: (el) => {
			if (el) refMutatedOpacity = 1;
		},
	}))}
>
	ref mutated
</div>

<LayoutGroup id="attach-group">
	<div
		data-testid="layout-box"
		{...motionProps({
			layout: true,
			layoutId: 'shared-pill',
		})}
	>
		layout
	</div>
	<div
		data-testid="dynamic-layout-box"
		{@attach attachMotion(() => ({
			layout: dynamicLayout,
		}))}
	>
		dynamic layout
	</div>
	<div
		data-testid="drag-to-layout-box"
		{@attach attachMotion(() => ({
			drag: true,
			layout: dragLayout,
		}))}
	>
		drag to layout
	</div>
	<motion.div data-testid="nested-wrapper-a" layout>
		<div
			data-testid="nested-parent-b"
			{@attach attachMotion({
				layout: true,
			})}
		>
			<div
				data-testid="nested-child-c"
				{@attach attachMotion(() => ({
					layout: nestedChildLayout,
				}))}
			>
				nested child
			</div>
		</div>
	</motion.div>
</LayoutGroup>

<div
	data-testid="preset-attach"
	{@attach cardPreset({
		style: { margin: '4px' },
	})}
>
	preset attach
</div>

<div
	data-testid="preset-spread"
	{...cardPreset.props({
		style: { margin: '6px' },
	})}
>
	preset spread
</div>

<AnimatePresence onExitComplete={onPresenceExitComplete}>
	{#if showPresenceItem}
		<div
			data-testid="presence-exit-item"
			{...motionProps({
				initial: { opacity: 0 },
				animate: { opacity: 1 },
				exit: { opacity: 0 },
				transition: { duration: 0.01 },
			})}
			in:motionEnter|global
			out:motionExit|global
		>
			presence item
		</div>
	{/if}
</AnimatePresence>

{#if showStandaloneExit}
	<div
		data-testid="standalone-exit-item"
		{@attach attachMotion({
			initial: { opacity: 1 },
			animate: { opacity: 1 },
			exit: { opacity: 0 },
			transition: { duration: 0.01 },
		})}
		out:motionExit|global={{ onExitComplete: onStandaloneExitComplete }}
	>
		standalone exit
	</div>
{/if}
