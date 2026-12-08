import { frame } from '../frameloop/index.js';
import { useInstantLayoutTransition } from '../projection/use-instant-layout-transition.js';
import { MotionGlobalConfig } from './GlobalConfig.js';
import { useForceUpdate } from './use-force-update.svelte.js';

export function useInstantTransition() {
	const [forceUpdate, forcedRenderCount] = $derived.by(useForceUpdate);
	const startInstantLayoutTransition = useInstantLayoutTransition();
	let unlockOnFrameRef = -1;

	$effect(() => {
		/**
		 * Unblock after two animation frames, otherwise this will unblock too soon.
		 */
		frame.postRender(() =>
			frame.postRender(() => {
				/**
				 * If the callback has been called again after the effect
				 * triggered this 2 frame delay, don't unblock animations. This
				 * prevents the previous effect from unblocking the current
				 * instant transition too soon. This becomes more likely when
				 * used in conjunction with React.startTransition().
				 */
				if (unlockOnFrameRef !== forcedRenderCount()) return;
				MotionGlobalConfig.instantAnimations = false;
			})
		);
	});

	return (callback: () => void) => {
		startInstantLayoutTransition(() => {
			MotionGlobalConfig.instantAnimations = true;
			forceUpdate();
			callback();
			unlockOnFrameRef = forcedRenderCount() + 1;
		});
	};
}

export function disableInstantTransitions() {
	MotionGlobalConfig.instantAnimations = false;
}
