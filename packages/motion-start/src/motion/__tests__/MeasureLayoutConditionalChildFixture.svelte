<script lang="ts">
import { motion } from '../../index.js';

let expanded = $state(false);
</script>

<button id="toggle-expand" onclick={() => (expanded = !expanded)}>toggle</button>
<motion.div
	id="layout-expand-target"
	layout
	style={{
		width: expanded ? '600px' : '128px',
	}}
>
	{#if expanded}
		<motion.p
			id="layout-expand-copy"
			initial={{ opacity: 0 }}
			animate={{ opacity: 1 }}
		>
			The box and its contents are laid out by CSS - motion-start only animates the difference between the two layouts.
		</motion.p>
	{/if}
</motion.div>
