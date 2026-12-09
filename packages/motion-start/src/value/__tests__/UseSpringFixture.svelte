<svelte:options runes />

<script lang="ts">
import type { SpringOptions } from '../../animation/types.js';
import {
	createMotionConfigContext,
	defaultMotionConfig,
	setMotionConfigContext,
} from '../../context/MotionConfigContext.svelte.js';
import type { MotionValue } from '../index.js';
import { useSpring } from '../use-spring.js';

interface Props {
	source?: MotionValue | number;
	config?: SpringOptions;
	isStatic?: boolean;
	oncurrent?: (value: number) => void;
}

let { source = 0, config = {}, isStatic, oncurrent }: Props = $props();

// svelte-ignore state_referenced_locally
if (isStatic !== undefined) {
	setMotionConfigContext(
		createMotionConfigContext(defaultMotionConfig, () => ({
			...defaultMotionConfig,
			isStatic: isStatic ?? false,
		}))
	);
}

// svelte-ignore state_referenced_locally
export const spring = useSpring(source, () => config);

$effect(() => {
	if (oncurrent) {
		oncurrent(spring.current);
	}
});
</script>
