<svelte:options runes />

<script lang="ts">
import { motionProps } from '../../../index.js';
</script>

<div
	data-testid="hydrated-box"
	{...motionProps({
		initial: { opacity: 0.25, x: 20 },
		animate: { opacity: 1, x: 0 },
		transition: { duration: 0.01 },
	})}
>
	hydrated
</div>
