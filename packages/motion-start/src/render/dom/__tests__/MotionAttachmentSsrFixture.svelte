<svelte:options runes />

<script lang="ts">
import { AnimatePresence, attachMotion, createMotionPreset, motionProps } from '../../../index.js';

const fadeCard = createMotionPreset({
	initial: { opacity: 0.2, y: 12 },
	animate: { opacity: 1, y: 0 },
	style: {
		backgroundColor: 'tomato',
		padding: '8px',
	},
});
</script>

<div
	data-testid="ssr-props-html"
	{...motionProps({
		style: {
			backgroundColor: 'tomato',
			backgroundImage: '\\',
			color: 'red; position: fixed',
			WebkitFilter: 'blur(1px)',
		},
		initial: { opacity: 0.25, x: 24, '--accentColor': 'rebeccapurple' },
		animate: { opacity: 1, x: 0 },
		drag: true,
		whileTap: { scale: 0.95 },
	})}
>
	html
</div>

<svg width="100" height="100">
	<circle
		data-testid="ssr-props-svg"
		{...motionProps({
			as: 'circle',
			initial: { opacity: 0.4, r: 18, cx: 40 },
			animate: { opacity: 1, r: 30, cx: 50 },
		})}
	/>
	<path
		data-testid="ssr-props-svg-path"
		{...motionProps({
			as: 'path',
			initial: { strokeWidth: 4 },
			animate: { strokeWidth: 8 },
		})}
	/>
</svg>

<div
	data-testid="ssr-props-css-escape"
	{...motionProps({
		style: {
			backgroundImage: 'url("icon\\2e svg")',
		},
	})}
>
	escaped
</div>

<div
	data-testid="ssr-props-preset"
	{...fadeCard.props({
		style: { color: 'white' },
	})}
>
	preset
</div>

<div
	data-testid="ssr-props-getter"
	{...motionProps(() => ({
		initial: { opacity: 0.5, scale: 0.8 },
		animate: { opacity: 1, scale: 1 },
	}))}
>
	getter
</div>

<AnimatePresence initial={false}>
	<div
		data-testid="ssr-props-presence-initial-false"
		{...motionProps({
			initial: { opacity: 0, x: 50 },
			animate: { opacity: 0.75, x: 10 },
		})}
	>
		presence
	</div>
</AnimatePresence>

<div
	data-testid="ssr-attach-only"
	{@attach attachMotion({
		initial: { opacity: 0 },
		animate: { opacity: 1 },
	})}
>
	attach
</div>
