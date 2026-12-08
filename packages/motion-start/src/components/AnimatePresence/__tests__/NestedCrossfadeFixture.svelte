<script lang="ts">
import { motion } from '../../../index.js';
import AnimatePresence from '../AnimatePresence.svelte';

let {
	instant = false,
	onExitComplete,
}: {
	instant?: boolean;
	onExitComplete?: () => void;
} = $props();

let isFirst = $state(true);
let exitCompletedCount = $state(0);

const items = $derived([
	{
		key: isFirst ? 'a' : 'b',
		id: isFirst ? 'a' : 'b',
	},
]);

const transition = $derived(instant ? { type: false as const } : { duration: 0.05, ease: () => 0.5 });
</script>

<span id="exit-count">{exitCompletedCount}</span>

<AnimatePresence
	onExitComplete={() => {
		exitCompletedCount += 1;
		onExitComplete?.();
	}}
>
	{#each items as item (item.key)}
		<motion.div style={{ position: 'absolute', width: '500px', height: '400px' }}>
			<motion.div
				id={item.id}
				layoutId="box"
				{transition}
				onclick={() => (isFirst = !isFirst)}
			>
				<motion.div id="child" layoutId="child" {transition} />
			</motion.div>
		</motion.div>
	{/each}
</AnimatePresence>
