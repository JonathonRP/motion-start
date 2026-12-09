<svelte:options runes={true} />

<script lang="ts">
	import { Reorder } from 'motion-start';
	import { tick } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import Box from '../Box.svelte';

	const COLUMN_IDS = ['todo', 'inprogress', 'done'] as const;
	type ColumnId = (typeof COLUMN_IDS)[number];

	type Card = {
		id: string;
		title: string;
	};

	const COL_LABELS: Record<ColumnId, string> = {
		todo: 'TODO',
		inprogress: 'IN PROGRESS',
		done: 'DONE',
	};

	const COL_ACCENT: Record<ColumnId, string> = {
		todo: '#4f8ef7',
		inprogress: '#f7a94f',
		done: '#4fca6e',
	};

	let columns = $state<Record<ColumnId, Card[]>>({
		todo: [
			{ id: 'fix-bifrost-ci-pipeline', title: 'Fix Bifrost CI pipeline' },
			{ id: 'add-dr-strange-to-on-call', title: 'Add Dr. Strange to on-call' },
			{ id: 'order-pym-particles-bulk', title: 'Order Pym Particles (bulk)' },
			{ id: 'take-over-universe-backlog', title: 'Take over universe (backlog)' },
		],
		inprogress: [
			{ id: 'stop-thanos-deprioritised', title: 'Stop Thanos (deprioritised)' },
			{ id: 'refactor-vibranium-service', title: 'Refactor Vibranium service' },
		],
		done: [
			{ id: 'recruit-loki-he-quit', title: 'Recruit Loki (he quit)' },
			{ id: 'i-am-inevitable', title: 'I am inevitable ✅' },
		],
	});

	let draggingCardId = $state<string | null>(null);
	let draggingCardHeight = $state(62);
	let draggingCardWidth = $state(220);

	let colRefs = $state<Record<ColumnId, HTMLElement | null>>({
		todo: null,
		inprogress: null,
		done: null,
	});
	let boardRef = $state<HTMLElement | null>(null);
	let ghostVisible = $state(false);
	let ghostTop = $state(0);
	let ghostLeft = $state(0);
	let announcement = $state('');

	const captureBoard: Attachment<HTMLElement> = (element) => {
		boardRef = element;
		return () => {
			if (boardRef === element) boardRef = null;
		};
	};

	function captureColumn(column: ColumnId): Attachment<HTMLElement> {
		return (element) => {
			colRefs[column] = element;
			return () => {
				if (colRefs[column] === element) colRefs[column] = null;
			};
		};
	}

	function toLocal(viewportTop: number, viewportLeft: number) {
		const wrapperRect = boardRef?.getBoundingClientRect();
		return {
			top: viewportTop - (wrapperRect?.top ?? 0),
			left: viewportLeft - (wrapperRect?.left ?? 0),
		};
	}

	function updateGhostForCard(cardId: string, colId: ColumnId) {
		const ref = colRefs[colId];
		if (!ref) {
			ghostVisible = false;
			return;
		}

		const colRect = ref.getBoundingClientRect();
		const cardsInCol = columns[colId];
		const cardIndex = cardsInCol.findIndex((item) => item.id === cardId);
		const siblings = cardsInCol
			.filter((item) => item.id !== cardId)
			.map((item) => document.getElementById(`kanban-task-${item.id}`)?.getBoundingClientRect())
			.filter((rect): rect is DOMRect => Boolean(rect));

		const left = siblings[0]?.left ?? colRect.left + 15;
		let top = colRect.top + 48;

		if (siblings.length > 0 && cardIndex >= 0) {
			if (cardIndex < siblings.length) {
				top = siblings[cardIndex].top;
			} else {
				top = siblings[siblings.length - 1].bottom + 10;
			}
		}

		({ top: ghostTop, left: ghostLeft } = toLocal(top, left));
		ghostVisible = true;
	}

	function handleDragStart(card: Card, colId: ColumnId) {
		draggingCardId = card.id;
		const element = document.getElementById(`kanban-task-${card.id}`);
		if (element) {
			const rect = element.getBoundingClientRect();
			draggingCardHeight = rect.height;
			draggingCardWidth = rect.width;
		}
		updateGhostForCard(card.id, colId);
	}

	function handleDrag(card: Card, colId: ColumnId) {
		if (draggingCardId !== card.id) draggingCardId = card.id;
		updateGhostForCard(card.id, colId);
	}

	function handleDragEnd(cardId: string) {
		if (draggingCardId === cardId) {
			draggingCardId = null;
			ghostVisible = false;
		}
	}

	async function handleCardKeydown(event: KeyboardEvent, card: Card, colId: ColumnId) {
		if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;

		event.preventDefault();
		const currentCards = columns[colId];
		const currentIndex = currentCards.findIndex((item) => item.id === card.id);
		if (currentIndex === -1) return;

		if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
			const offset = event.key === 'ArrowUp' ? -1 : 1;
			const targetIndex = Math.min(Math.max(currentIndex + offset, 0), currentCards.length - 1);
			if (targetIndex === currentIndex) return;

			const nextCards = [...currentCards];
			const [movedCard] = nextCards.splice(currentIndex, 1);
			nextCards.splice(targetIndex, 0, movedCard);
			columns[colId] = nextCards;
			announcement = `${card.title} moved to position ${targetIndex + 1} in ${COL_LABELS[colId]}`;
		} else {
			const columnOffset = event.key === 'ArrowLeft' ? -1 : 1;
			const currentColumnIndex = COLUMN_IDS.indexOf(colId);
			const targetColumn = COLUMN_IDS[currentColumnIndex + columnOffset];
			if (!targetColumn) return;

			const targetIndex = Math.min(currentIndex, columns[targetColumn].length);
			columns[colId] = currentCards.filter((item) => item.id !== card.id);
			const nextTarget = [...columns[targetColumn]];
			nextTarget.splice(targetIndex, 0, card);
			columns[targetColumn] = nextTarget;
			announcement = `${card.title} moved to ${COL_LABELS[targetColumn]}, position ${targetIndex + 1}`;
		}

		await tick();
		document.getElementById(`kanban-task-${card.id}`)?.focus();
	}
</script>

<Box>
	<div class="board-wrapper flex gap-3 p-4 items-stretch justify-start overflow-x-auto" {@attach captureBoard}>
		<p class="sr-only" aria-live="polite">{announcement}</p>

		{#if ghostVisible}
			<div
				class="drop-ghost"
				style="top:{ghostTop}px; left:{ghostLeft}px; width:{draggingCardWidth}px; height:{draggingCardHeight}px;"
			></div>
		{/if}

		<Reorder.Board>
			{#each COLUMN_IDS as colId (colId)}
				<div class="column" style="border-top: 3px solid {COL_ACCENT[colId]}" {@attach captureColumn(colId)}>
					<h3 class="col-title" style="color: {COL_ACCENT[colId]}">
						{COL_LABELS[colId]}
					</h3>
					<Reorder.Group
						as="div"
						role="list"
						aria-label={COL_LABELS[colId]}
						values={columns[colId]}
						onReorder={(next: Card[]) => (columns[colId] = next)}
						class="task-list"
					>
						{#snippet children({ item: card, id: index }: { item: Card; id: number })}
							<Reorder.Item
								as="div"
								id={`kanban-task-${card.id}`}
								value={card}
								drag={true}
								onDragStart={() => handleDragStart(card, colId)}
								onDrag={() => handleDrag(card, colId)}
								onDragEnd={() => handleDragEnd(card.id)}
								role="listitem"
								tabindex="0"
								aria-roledescription="draggable card"
								aria-label={`${card.title}, position ${index + 1} in ${COL_LABELS[colId]}`}
								aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight"
								onkeydown={(event: KeyboardEvent) => handleCardKeydown(event, card, colId)}
								whileDrag={{
									scale: 1.05,
									rotate: 3,
									zIndex: 10,
									boxShadow: '0 10px 20px rgba(0,0,0,0.3)',
								}}
								transition={{
									rotate: { type: 'spring', damping: 12, stiffness: 200 },
									scale: { type: 'spring', damping: 15, stiffness: 200 },
								}}
								class="card"
							>
								{card.title}
							</Reorder.Item>
						{/snippet}
					</Reorder.Group>
				</div>
			{/each}
		</Reorder.Board>
	</div>
</Box>

<style>
	.column {
		position: relative;
		background: #222;
		width: 250px;
		padding: 15px;
		border-radius: 12px;
		min-height: 400px;
		display: flex;
		flex-direction: column;
	}

	.col-title {
		position: relative;
		z-index: 1;
		margin: 0 0 15px 0;
		font-size: 14px;
		font-weight: 600;
		letter-spacing: 0.05em;
		pointer-events: none;
	}

	:global(.task-list) {
		display: flex;
		flex: 1;
		flex-direction: column;
		margin-top: -50px;
		padding-top: 50px;
	}

	:global(.card) {
		background: #333;
		color: #fff;
		padding: 20px;
		border-radius: 8px;
		margin-bottom: 10px;
		cursor: grab;
		border: 1px solid #444;
		user-select: none;
		width: 100%;
		box-sizing: border-box;
	}

	:global(.card:active) {
		cursor: grabbing;
	}

	.board-wrapper {
		position: relative;
	}

	.drop-ghost {
		position: absolute;
		background: rgba(255, 255, 255, 0.04);
		border: 2px dashed #555;
		border-radius: 8px;
		pointer-events: none;
		z-index: 0;
		transition:
			top 0.25s cubic-bezier(0.34, 1.56, 0.64, 1),
			left 0.25s cubic-bezier(0.34, 1.56, 0.64, 1);
	}
</style>
