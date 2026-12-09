<script lang="ts">
import { useReorderBoardContext } from '../../../context/ReorderBoardContext.js';
import Board from '../Board.svelte';
import Group from '../Group.svelte';
import type { ReorderBoardContext, ReorderContext } from '../types.js';
import ReorderContextProbe from './ReorderContextProbe.svelte';

interface Props {
	initialLeft?: string[];
	initialRight?: string[];
	applyReorder?: boolean;
	canMove?: (value: string, from: string[], to: string[]) => boolean;
	onBoard?: (board: ReorderBoardContext | null) => void;
	onLeftContext?: (context: ReorderContext<string> | null) => void;
	onRightContext?: (context: ReorderContext<string> | null) => void;
	onLeftReorder?: (values: string[], moved?: string) => void;
	onRightReorder?: (values: string[], moved?: string) => void;
}

let {
	initialLeft = ['a', 'b'],
	initialRight = ['c', 'd'],
	applyReorder = true,
	canMove,
	onBoard,
	onLeftContext,
	onRightContext,
	onLeftReorder,
	onRightReorder,
}: Props = $props();

let left = $derived<string[]>([...initialLeft]);
let right = $derived<string[]>([...initialRight]);
</script>

{#snippet boardProbe()}
	{@const board = useReorderBoardContext()}
	{void onBoard?.(board)}
{/snippet}

<Board {canMove}>
	{@render boardProbe()}

	<Group
		data-testid="group-left"
		values={left}
		onReorder={(next, moved) => {
			if (applyReorder) left = next;
			onLeftReorder?.(next, moved);
		}}
	>
		{#snippet children({ item, id })}
			{#if id === 0 && onLeftContext}
				<ReorderContextProbe oncontext={onLeftContext} />
			{/if}
			<li data-testid="item-{item}">{item}</li>
		{/snippet}
	</Group>

	<Group
		data-testid="group-right"
		values={right}
		onReorder={(next, moved) => {
			if (applyReorder) right = next;
			onRightReorder?.(next, moved);
		}}
	>
		{#snippet children({ item, id })}
			{#if id === 0 && onRightContext}
				<ReorderContextProbe oncontext={onRightContext} />
			{/if}
			<li data-testid="item-{item}">{item}</li>
		{/snippet}
	</Group>
</Board>
