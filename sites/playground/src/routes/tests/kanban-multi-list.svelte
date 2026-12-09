<script lang="ts">
/**
 * Regression fixture for multi-list mid-gesture reparenting via Reorder.Board:
 * an actively dragged Reorder.Item crosses into a different Reorder.Group
 * while the pointer is still down. The newly mounted copy must immediately
 * keep following subsequent pointermoves (including under `transformPagePoint`
 * and an `<AnimatePresence mode="popLayout">` ancestor), and the whole gesture
 * must end in exactly one `onDragEnd` call.
 */
import { page } from '$app/state';
import { AnimatePresence, MotionConfig, Reorder, motion } from 'motion-start';

const usePopLayout = $derived(page.url.searchParams.get('popLayout') === '1');

type ListId = 'list-a' | 'list-b';
type Item = { id: string; label: string };

const LISTS: ListId[] = ['list-a', 'list-b'];
const PAGE_POINT_OFFSET = 100;

let lists = $state<Record<ListId, Item[]>>({
	'list-a': [
		{ id: 'alpha', label: 'Alpha' },
		{ id: 'beta', label: 'Beta' },
	],
	'list-b': [{ id: 'gamma', label: 'Gamma' }],
});

// Counters/positions are read by Cypress via data-testid nodes below. They
// live on this never-unmounted fixture component, not on the individual
// Reorder.Item instances, so they survive the item being reparented.
let dragCount = $state(0);
let dragEndCount = $state(0);
let lastPointerX = $state(0);
let lastPointerY = $state(0);

function transformPagePoint(point: { x: number; y: number }) {
	return {
		x: point.x + PAGE_POINT_OFFSET,
		y: point.y + PAGE_POINT_OFFSET,
	};
}

function handleDrag(info: { point: { x: number; y: number } }) {
	dragCount++;
	lastPointerX = info.point.x;
	lastPointerY = info.point.y;
}

function handleDragEnd() {
	dragEndCount++;
}
</script>

{#snippet boardContent()}
	<MotionConfig {transformPagePoint}>
		<Reorder.Board>
			<div style="display: flex; gap: 2rem; padding: 2rem;">
				{#each LISTS as list (list)}
					<div
						data-testid={`list-${list}`}
						style="min-height: 220px; width: 220px; border: 1px solid #888; padding: 10px; display: flex; flex-direction: column;"
					>
						<Reorder.Group
							values={lists[list]}
							onReorder={(next) => (lists[list] = next as Item[])}
							style={{ flex: 1, minHeight: '200px', listStyle: 'none', margin: 0, padding: 0 }}
						>
							{#snippet children({ item })}
								<Reorder.Item
									id={`multi-item-${(item as Item).id}`}
									value={item}
									dragElastic={1}
									onDrag={(_event, info) => handleDrag(info as { point: { x: number; y: number } })}
									onDragEnd={handleDragEnd}
								>
									{(item as Item).label}
								</Reorder.Item>
							{/snippet}
						</Reorder.Group>
					</div>
				{/each}
			</div>
		</Reorder.Board>

		<div data-testid="drag-count">{dragCount}</div>
		<div data-testid="dragend-count">{dragEndCount}</div>
		<div data-testid="last-pointer">{lastPointerX},{lastPointerY}</div>
	</MotionConfig>
{/snippet}

{#if usePopLayout}
	<AnimatePresence mode="popLayout">
		<motion.div>
			{@render boardContent()}
		</motion.div>
	</AnimatePresence>
{:else}
	{@render boardContent()}
{/if}
