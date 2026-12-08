import type { Snippet } from 'svelte';

export type InheritOption = boolean | 'id' | 'group';

export interface LayoutGroupProps {
	id?: string;
	inherit?: InheritOption;
	children?: Snippet;
}
