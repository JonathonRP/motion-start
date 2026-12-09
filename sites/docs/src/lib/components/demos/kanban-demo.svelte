<script lang="ts">
import { Reorder } from 'motion-start';
import { onMount, tick } from 'svelte';

/*
 * `Reorder.Board` coordinates multiple `Reorder.Group` lists so cards can
 * reorder within a column and cross freely into any other column during a
 * single continuous drag gesture.
 */

const COLUMNS = ['scheming', 'in-motion', 'conquered'] as const;
type ColumnId = (typeof COLUMNS)[number];

type Card = { id: string; title: string };

const LABELS: Record<ColumnId, string> = {
	scheming: 'Scheming',
	'in-motion': 'In motion',
	conquered: 'Conquered',
};

const ACCENTS: Record<ColumnId, string> = {
	scheming: '#7f8cf5',
	'in-motion': 'oklch(70% 0.19 328)',
	conquered: '#cdd97f',
};

let columns = $state<Record<ColumnId, Card[]>>({
	scheming: [
		{ id: 'glowing-rock', title: 'Acquire the last glowing rock' },
		{ id: 'blot-out-sun', title: 'Blot out the sun (Q3 stretch goal)' },
		{ id: 'monologue', title: 'Rehearse the monologue' },
		{ id: 'rebrand', title: 'Rebrand "world domination" as "synergy"' },
	],
	'in-motion': [
		{ id: 'doomsday-device', title: 'Assemble the doomsday device' },
		{ id: 'bribe-parliament', title: 'Bribe a small European parliament' },
		{ id: 'henchmen', title: 'Interview henchmen (round four)' },
	],
	conquered: [
		{ id: 'volcano', title: 'Buy a dormant volcano' },
		{ id: 'betrayal', title: 'Betray my business partner' },
	],
});

let draggingId = $state<string | null>(null);
let announcement = $state('');
let ready = $state(false);

onMount(() => {
	ready = true;
});

function move(card: Card, from: ColumnId, to: ColumnId, index: number) {
	const remaining = columns[from].filter((item) => item.id !== card.id);
	const target = from === to ? remaining : [...columns[to]];
	target.splice(Math.min(Math.max(index, 0), target.length), 0, card);

	if (from !== to) {
		columns[from] = remaining;
	}
	columns[to] = target;
}

async function handleKeydown(event: KeyboardEvent, card: Card, column: ColumnId) {
	if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
	event.preventDefault();

	const siblings = columns[column];
	const index = siblings.findIndex((item) => item.id === card.id);
	if (index === -1) return;

	if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
		const next = Math.min(Math.max(index + (event.key === 'ArrowUp' ? -1 : 1), 0), siblings.length - 1);
		if (next === index) return;
		move(card, column, column, next);
		announcement = `${card.title}, position ${next + 1} of ${siblings.length} in ${LABELS[column]}`;
	} else {
		const target = COLUMNS[COLUMNS.indexOf(column) + (event.key === 'ArrowLeft' ? -1 : 1)];
		if (!target) return;
		const next = Math.min(index, columns[target].length);
		move(card, column, target, next);
		announcement = `${card.title}, moved to ${LABELS[target]}, position ${next + 1}`;
	}

	await tick();
	document.getElementById(`villain-card-${card.id}`)?.focus();
}
</script>

<div class="w-full overflow-x-auto" data-kanban-board data-kanban-ready={ready}>
	<p class="sr-only" aria-live="polite">{announcement}</p>

	<Reorder.Board>
		<div class="flex min-w-max items-start gap-3">
			{#each COLUMNS as column (column)}
				<div
					data-kanban-column={column}
					class="flex w-52 flex-col rounded-xl border p-2.5 transition-colors duration-150"
					style="border-color: {draggingId && columns[column].some((card) => card.id === draggingId)
						? ACCENTS[column]
						: 'var(--border)'}; background-color: var(--background-alt)"
				>
					<h3
						class="mb-2.5 flex items-baseline justify-between border-t-2 pt-2 font-mono text-[0.7rem] tracking-widest uppercase"
						style="border-color: {ACCENTS[column]}; color: {ACCENTS[column]}"
					>
						{LABELS[column]}
						<span class="text-foreground-alt tabular-nums">{columns[column].length}</span>
					</h3>

					<Reorder.Group
						role="list"
						aria-label={LABELS[column]}
						values={columns[column]}
						onReorder={(next: Card[]) => (columns[column] = next)}
						class="flex min-h-24 flex-col gap-2"
					>
						{#snippet children({ item: card, id: index }: { item: Card; id: number })}
							<Reorder.Item
								id={`villain-card-${card.id}`}
								value={card}
								role="listitem"
								tabindex="0"
								aria-roledescription="draggable card"
								aria-label={`${card.title}, position ${index + 1} in ${LABELS[column]}`}
								aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight"
								onkeydown={(event: KeyboardEvent) => handleKeydown(event, card, column)}
								onDragStart={() => {
									draggingId = card.id;
								}}
								onDragEnd={() => {
									if (draggingId === card.id) draggingId = null;
								}}
								whileDrag={{ scale: 1.04, rotate: -1.5, zIndex: 10, cursor: "grabbing" }}
								transition={{ type: "spring", stiffness: 380, damping: 32 }}
								class="bg-background border-border cursor-grab rounded-lg border px-2.5 py-2 text-[0.8rem] leading-snug select-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:outline-none"
							>
								{card.title}
							</Reorder.Item>
						{/snippet}
					</Reorder.Group>
				</div>
			{/each}
		</div>
	</Reorder.Board>
</div>
