/** 
based on framer-motion@11.11.11,
Copyright (c) 2018 Framer B.V.
*/

import { createBox } from '../../projection/geometry/models.js';
import type { ResolvedValues } from '../types.js';
import { VisualElement } from '../VisualElement.svelte.js';

interface ObjectRenderState {
	output: ResolvedValues;
}

function isObjectKey(key: string, object: Object): key is keyof Object {
	return key in object;
}

export class ObjectVisualElement extends VisualElement<Object, ObjectRenderState> {
	type = 'object';

	readValueFromInstance(instance: Object, key: string) {
		if (isObjectKey(key, instance)) {
			const value = instance[key];
			if (typeof value === 'string' || typeof value === 'number') {
				return value;
			}
		}

		return undefined;
	}

	getBaseTargetFromProps() {
		return undefined;
	}

	measureInstanceViewportBox() {
		return createBox();
	}

	protected override markDirty(key: string) {
		this.dirtyKeys.add(key);
	}

	renderDirty(instance: Object, _dirtySlots: number, dirtyKeys: ReadonlySet<string>) {
		const target = instance as Record<string, string | number>;
		for (const key of dirtyKeys) {
			const value = this.latestValues[key];
			if (value !== undefined) {
				target[key] = value;
			}
		}
	}

	renderFull(instance: Object) {
		Object.assign(instance, this.latestValues);
	}

	sortInstanceNodePosition() {
		return 0;
	}
}
