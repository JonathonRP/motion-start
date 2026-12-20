<script lang="ts">
import { useMotionConfigContext } from '../../../context/MotionConfigContext.svelte.js';

const context = useMotionConfigContext();
</script>

<output data-testid="lazy-renderer">{context.renderer ? 'loaded' : 'pending'}</output>
<output data-testid="lazy-strict">{String(context.strict)}</output>
<output data-testid="config-transition"
	>{context.transition && typeof context.transition === 'object' && 'duration' in context.transition
		? context.transition.duration
		: ''}</output
>
<output data-testid="config-reduced-motion">{context.reducedMotion ?? ''}</output>
