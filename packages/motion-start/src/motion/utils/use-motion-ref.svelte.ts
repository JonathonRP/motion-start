/** 
based on framer-motion@11.11.11,
Copyright (c) 2018 Framer B.V.
*/

import type { VisualElement } from '../../render/VisualElement.svelte.js';
import type { VisualState } from './use-visual-state.svelte.js';
import { isRefObject } from '../../utils/is-ref-object.js';
import type { Ref, RefCallBack } from '../../utils/safe-react-types.js';

/**
 * Creates a ref function that, when called, hydrates the provided
 * external ref and VisualElement.
 */
export function useMotionRef<Instance, RenderState = unknown>(
	visualState: VisualState<Instance, RenderState>,
	visualElement?: VisualElement<Instance> | null,
	externalRef?: Ref<Instance>
): RefCallBack<Instance> {
	return (instance: Instance | null) => {
		if (instance) visualState.mount?.(instance);

		if (visualElement) {
			if (instance) {
				visualElement.mount(instance);
			} else {
				visualElement.unmount();
			}
		}

		if (externalRef) {
			if (typeof externalRef === 'function') {
				externalRef(instance);
			} else if (isRefObject<Instance | null>(externalRef)) {
				externalRef.current = instance;
			}
		}
	};
}
