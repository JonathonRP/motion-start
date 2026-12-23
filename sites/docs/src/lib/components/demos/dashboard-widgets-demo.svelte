<script lang="ts">
import { Button } from '@svecodocs/kit';
import { AnimatePresence, type DragConstraintsInfo, motion, Reorder } from 'motion-start';
import { onDestroy, tick } from 'svelte';

/*
 * Variable-size dashboard widgets built directly on `Reorder.Board` +
 * horizontal `Reorder.Group axis="x"` rows + `Reorder.Item` with a functional
 * `dragConstraints` resolver. Each card starts tethered to its current border
 * (`{ top: 0, right: 0, bottom: 0, left: 0 }` with `dragElastic={0.18}`); once
 * `offset` overcomes the break-free threshold, the resolver returns `false` on
 * that same frame so the card drags freely and reorders across rows and
 * positions. Pulling back near the origin before reordering enters a magnetic
 * capture field (a shrinking constraint box) that pulls the card back into its
 * elastic border.
 */

const ROWS = ['primary', 'operations', 'edge'] as const;
type RowId = (typeof ROWS)[number];
type WidgetSize = '1x' | '1.5x' | '2x';

type Widget = {
	id: string;
	title: string;
	subtitle: string;
	metric: string;
	delta: string;
	accent: string;
	size: WidgetSize;
	kind: 'sparkline' | 'bars' | 'queue' | 'stat';
};

const ROW_META: Record<RowId, { label: string; minHeight: string }> = {
	primary: { label: 'Primary', minHeight: 'min-h-[144px]' },
	operations: { label: 'Operations', minHeight: 'min-h-[118px]' },
	edge: { label: 'Edge', minHeight: 'min-h-[96px]' },
};

const SIZE_ORDER: WidgetSize[] = ['1x', '1.5x', '2x'];

const SIZE_CLASSES: Record<WidgetSize, string> = {
	'1x': 'flex-1 min-w-[116px]',
	'1.5x': 'flex-[1.5] min-w-[152px]',
	'2x': 'flex-[2.2] min-w-[196px]',
};

const INITIAL_ROWS: Record<RowId, Widget[]> = {
	primary: [
		{
			id: 'throughput',
			title: 'Throughput',
			subtitle: 'Requests / sec',
			metric: '14.8k',
			delta: '+12.4%',
			accent: '#7f8cf5',
			size: '2x',
			kind: 'sparkline',
		},
		{
			id: 'latency',
			title: 'P95 Latency',
			subtitle: 'Global median',
			metric: '18ms',
			delta: '-3.1ms',
			accent: 'oklch(70% 0.19 328)',
			size: '1x',
			kind: 'stat',
		},
		{
			id: 'uptime',
			title: 'Uptime',
			subtitle: 'Last 30 days',
			metric: '99.98%',
			delta: '0 incidents',
			accent: '#cdd97f',
			size: '1x',
			kind: 'stat',
		},
	],
	operations: [
		{
			id: 'queue',
			title: 'Build Queue',
			subtitle: 'Active pipelines',
			metric: '4 active',
			delta: '2m avg',
			accent: 'oklch(70% 0.19 328)',
			size: '1.5x',
			kind: 'queue',
		},
		{
			id: 'resources',
			title: 'Cluster Load',
			subtitle: 'CPU & memory headroom',
			metric: '42%',
			delta: 'Optimal',
			accent: '#cdd97f',
			size: '2x',
			kind: 'bars',
		},
	],
	edge: [
		{
			id: 'deployments',
			title: 'Deployments',
			subtitle: 'Regions synced',
			metric: '18 / 18',
			delta: 'Healthy',
			accent: '#cdd97f',
			size: '1.5x',
			kind: 'stat',
		},
		{
			id: 'cache',
			title: 'Cache Hit',
			subtitle: 'CDN edge',
			metric: '96.4%',
			delta: '+0.8%',
			accent: '#7f8cf5',
			size: '1x',
			kind: 'stat',
		},
		{
			id: 'errors',
			title: 'Error Budget',
			subtitle: 'Remaining',
			metric: '99.4%',
			delta: 'Nominal',
			accent: 'oklch(70% 0.19 328)',
			size: '1x',
			kind: 'stat',
		},
	],
};

const SPARKLINE_BARS = [34, 48, 42, 61, 55, 72, 68, 84, 79, 92, 88, 96];
const QUEUE_ITEMS = [
	{ name: 'docs-site', state: 'live' },
	{ name: 'pkg-core', state: 'tests' },
	{ name: 'waapi-e2e', state: 'queued' },
];
const LOAD_BARS = [
	{ label: 'CPU', pct: 42 },
	{ label: 'MEM', pct: 61 },
	{ label: 'IO', pct: 28 },
];

const BORDER_CONSTRAINTS = { top: 0, right: 0, bottom: 0, left: 0 };
const BORDER_ELASTIC = 0.18;
const BREAK_DISTANCE = 56;
const MAGNET_DISTANCE = 44;
const RETETHER_DISTANCE = 18;
const SPRING_TRANSITION = { type: 'spring' as const, visualDuration: 0.32, bounce: 0.2 };
const SQUISH_TRANSITION = {
	duration: 0.36,
	times: [0, 0.24, 0.62, 1],
	ease: ['easeOut', 'easeInOut', 'easeOut'] as const,
};
const DOCK_TRANSITION = {
	duration: 0.24,
	times: [0, 0.35, 0.72, 1],
	ease: ['easeOut', 'easeInOut', 'easeOut'] as const,
};

type PullDirection = 'left' | 'right' | 'top' | 'bottom';

// Anchor on the opposite edge so scaling stretches the leading (direction) edge ahead of the trailing edge.
const TRAILING_ORIGIN: Record<PullDirection, string> = {
	right: '0% 50%',
	left: '100% 50%',
	bottom: '50% 0%',
	top: '50% 100%',
};

function cloneInitialRows(): Record<RowId, Widget[]> {
	return {
		primary: INITIAL_ROWS.primary.map((w) => ({ ...w })),
		operations: INITIAL_ROWS.operations.map((w) => ({ ...w })),
		edge: INITIAL_ROWS.edge.map((w) => ({ ...w })),
	};
}

type SnapKind = 'break' | 'dock' | null;

type DragState = {
	id: string;
	brokenFree: boolean;
	hasReordered: boolean;
	snapping: SnapKind;
	pullDir: PullDirection | null;
	tension: number;
	magnetPull: number;
	originRect: {
		left: number;
		top: number;
		width: number;
		height: number;
		accent: string;
	} | null;
};

let rows = $state<Record<RowId, Widget[]>>(cloneInitialRows());
let drag = $state<DragState | null>(null);
let announcement = $state('');
let snapTimer: ReturnType<typeof setTimeout> | null = null;

onDestroy(() => {
	if (snapTimer) clearTimeout(snapTimer);
});

const phase = $derived<'idle' | 'tethered' | 'free'>(
	!drag ? 'idle' : drag.brokenFree ? 'free' : 'tethered'
);

function startTether(widget: Widget) {
	const card = document.getElementById(`dashboard-widget-${widget.id}`);
	if (snapTimer) clearTimeout(snapTimer);
	announcement = '';
	drag = {
		id: widget.id,
		brokenFree: false,
		hasReordered: false,
		snapping: null,
		pullDir: null,
		tension: 0,
		magnetPull: 0,
		originRect: card
			? {
					left: card.offsetLeft,
					top: card.offsetTop,
					width: card.offsetWidth,
					height: card.offsetHeight,
					accent: widget.accent,
				}
			: null,
	};
}

function breakFree(widget: Widget) {
	if (!drag || drag.id !== widget.id) return;
	drag.brokenFree = true;
	drag.magnetPull = 0;
	drag.snapping = 'break';
	if (snapTimer) clearTimeout(snapTimer);
	snapTimer = setTimeout(() => {
		if (drag?.id === widget.id && drag.snapping === 'break') drag.snapping = null;
	}, 380);
	announcement = `${widget.title} broke free from its border`;
}

function retether(widget: Widget) {
	if (!drag || drag.id !== widget.id) return;
	drag.brokenFree = false;
	drag.magnetPull = 0;
	drag.snapping = 'dock';
	if (snapTimer) clearTimeout(snapTimer);
	snapTimer = setTimeout(() => {
		if (drag?.id === widget.id && drag.snapping === 'dock') drag.snapping = null;
	}, 260);
	announcement = `${widget.title} snapped back into its border`;
}

function resolveWidgetConstraints(widget: Widget, { offset }: DragConstraintsInfo) {
	if (drag?.id !== widget.id) startTether(widget);
	if (!drag || drag.hasReordered) {
		if (drag) drag.magnetPull = 0;
		return false;
	}

	const absX = Math.abs(offset.x);
	const absY = Math.abs(offset.y);
	const distance = Math.max(absX, absY);

	if (drag.brokenFree) {
		if (distance >= MAGNET_DISTANCE) {
			drag.magnetPull = 0;
			return false;
		}
		if (distance >= RETETHER_DISTANCE) {
			// Quadratic shrinking box creates a continuous magnetic pull from MAGNET_DISTANCE down to BORDER_CONSTRAINTS.
			const t = (distance - RETETHER_DISTANCE) / (MAGNET_DISTANCE - RETETHER_DISTANCE);
			const pull = t * t;
			drag.magnetPull = 1 - t;
			const bx = pull * absX;
			const by = pull * absY;
			return { left: -bx, right: bx, top: -by, bottom: by };
		}
		retether(widget);
	}

	drag.tension = Math.min(1, distance / BREAK_DISTANCE);

	if (absX >= absY && absX > 3) {
		drag.pullDir = offset.x > 0 ? 'right' : 'left';
	} else if (absY > 3) {
		drag.pullDir = offset.y > 0 ? 'bottom' : 'top';
	} else {
		drag.pullDir = null;
	}

	if (distance >= BREAK_DISTANCE) {
		breakFree(widget);
		return false;
	}
	return BORDER_CONSTRAINTS;
}

function clearDrag(widget?: Widget) {
	if (widget && drag?.id !== widget.id) return;
	if (snapTimer) clearTimeout(snapTimer);
	drag = null;
}

function getSquishAnimate(isActive: boolean, isFree: boolean, snapKind: SnapKind) {
	const pullDir = drag?.pullDir ?? null;
	const tension = drag?.tension ?? 0;
	const magnetPull = drag?.magnetPull ?? 0;
	const horizontal = !pullDir || pullDir === 'left' || pullDir === 'right';
	if (snapKind === 'break') {
		return {
			scaleX: horizontal ? [1.05, 1.15, 0.94, 1.03] : [0.96, 0.87, 1.07, 1.03],
			scaleY: horizontal ? [0.96, 0.87, 1.07, 1.03] : [1.05, 1.15, 0.94, 1.03],
		};
	}
	if (snapKind === 'dock') {
		return {
			scaleX: [1.02, 0.965, 1.01, 1],
			scaleY: [1.02, 0.965, 1.01, 1],
		};
	}
	if (isActive && !isFree) {
		return {
			scaleX: pullDir ? (horizontal ? 1 + tension * 0.055 : 1 - tension * 0.035) : 1,
			scaleY: pullDir ? (horizontal ? 1 - tension * 0.035 : 1 + tension * 0.055) : 1,
		};
	}
	if (isFree) {
		const liftedScale = 1 + 0.03 * (1 - magnetPull);
		return { scaleX: liftedScale, scaleY: liftedScale };
	}
	return { scaleX: 1, scaleY: 1 };
}

function getSquishTransition(isActive: boolean, isFree: boolean, snapKind: SnapKind) {
	if (snapKind === 'break') return SQUISH_TRANSITION;
	if (snapKind === 'dock') return DOCK_TRANSITION;
	if (isActive && (!isFree || (drag?.magnetPull ?? 0) > 0)) {
		return { duration: 0.06, ease: 'linear' as const };
	}
	return SPRING_TRANSITION;
}

function cycleSize(event: MouseEvent, rowId: RowId, widgetId: string) {
	event.stopPropagation();
	rows[rowId] = rows[rowId].map((w) => {
		if (w.id !== widgetId) return w;
		const nextSize = SIZE_ORDER[(SIZE_ORDER.indexOf(w.size) + 1) % SIZE_ORDER.length];
		w.size = nextSize;
		announcement = `${w.title} resized to ${nextSize}`;
		return w;
	});
}

function resetLayout() {
	rows = cloneInitialRows();
	clearDrag();
	announcement = 'Dashboard widgets reset to default layout';
}

function moveWidget(widget: Widget, from: RowId, to: RowId, index: number) {
	const remaining = rows[from].filter((item) => item.id !== widget.id);
	const target = from === to ? remaining : [...rows[to]];
	target.splice(Math.min(Math.max(index, 0), target.length), 0, widget);

	if (from !== to) {
		rows[from] = remaining;
	}
	rows[to] = target;
}

async function handleKeydown(event: KeyboardEvent, widget: Widget, rowId: RowId) {
	if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
	event.preventDefault();

	const siblings = rows[rowId];
	const index = siblings.findIndex((item) => item.id === widget.id);
	if (index === -1) return;

	if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
		const next = Math.min(Math.max(index + (event.key === 'ArrowRight' ? 1 : -1), 0), siblings.length - 1);
		if (next === index) return;
		moveWidget(widget, rowId, rowId, next);
		announcement = `${widget.title}, position ${next + 1} of ${siblings.length} in ${ROW_META[rowId].label}`;
	} else {
		const targetRow = ROWS[ROWS.indexOf(rowId) + (event.key === 'ArrowDown' ? 1 : -1)];
		if (!targetRow) return;
		const next = Math.min(index, rows[targetRow].length);
		moveWidget(widget, rowId, targetRow, next);
		announcement = `${widget.title}, moved to ${ROW_META[targetRow].label}, position ${next + 1}`;
	}

	await tick();
	document.getElementById(`dashboard-widget-${widget.id}`)?.focus();
}
</script>

<div class="flex w-full flex-col gap-3" data-dashboard-widgets>
	<p class="sr-only" aria-live="polite">{announcement}</p>

	<div class="flex flex-wrap items-center justify-between gap-2 text-xs">
		<div class="flex items-center gap-2 font-mono text-[0.7rem] text-foreground-alt">
			<span
				class="inline-block size-2 rounded-full transition-colors duration-150"
				style="background-color: {phase === 'free' && (drag?.magnetPull ?? 0) === 0
					? '#cdd97f'
					: phase === 'tethered' || (drag?.magnetPull ?? 0) > 0
						? 'oklch(70% 0.19 328)'
						: '#7f8cf5'}"
			></span>
			{#if phase === 'tethered' && drag}
				<span>Elastic border constraint ({Math.round(drag.tension * 100)}%) — pull past border to break free</span>
			{:else if phase === 'free' && drag}
				<span>
					{#if drag.magnetPull > 0}
						Magnetic pull ({Math.round(drag.magnetPull * 100)}%) — pulling back into border
					{:else if drag.hasReordered}
						Free drag — reorder within a row or drag across rows
					{:else}
						Free drag — reorder across rows, or return home to magnet-dock
					{/if}
				</span>
			{:else}
				<span>Pull past a card's elastic border to break free and reorder</span>
			{/if}
		</div>

		<Button variant="ghost" size="sm" onclick={resetLayout}>Reset layout</Button>
	</div>

	<div class="w-full overflow-x-auto">
		<Reorder.Board canMove={(card: Widget) => drag?.id === card.id && drag.brokenFree}>
			<div class="relative flex min-w-[460px] flex-col gap-2.5">
				<AnimatePresence>
					{#if drag?.originRect && (phase === 'tethered' || drag.magnetPull > 0)}
						{@const outlineStrength = phase === 'tethered' ? 45 + drag.tension * 55 : 25 + drag.magnetPull * 65}
						<motion.div
							aria-hidden="true"
							data-widget-origin-outline
							class="pointer-events-none absolute z-0 rounded-lg border-2 border-dashed"
							style={{
								left: `${drag.originRect.left}px`,
								top: `${drag.originRect.top}px`,
								width: `${drag.originRect.width}px`,
								height: `${drag.originRect.height}px`,
								borderColor: `color-mix(in oklch, ${drag.originRect.accent} ${Math.round(outlineStrength)}%, transparent)`,
								backgroundColor: `color-mix(in oklch, ${drag.originRect.accent} ${phase === 'tethered' ? 6 : Math.round(4 + drag.magnetPull * 10)}%, transparent)`,
							}}
							initial={{ opacity: 0, scale: 0.98 }}
							animate={{
								opacity: 1,
								scale: phase === 'tethered' ? 1 : 1 + (1 - drag.magnetPull) * 0.03,
							}}
							exit={{ opacity: 0, scale: 0.92 }}
							transition={{ duration: 0.14, ease: 'easeOut' }}
						/>
					{/if}
				</AnimatePresence>

				{#each ROWS as rowId (rowId)}
					{@const meta = ROW_META[rowId]}
					<Reorder.Group
						axis="x"
						role="list"
						aria-label={meta.label}
						data-dashboard-row={rowId}
						values={rows[rowId]}
						onReorder={(next: Widget[]) => {
							if (!drag || drag.brokenFree) {
								const changed =
									next.length !== rows[rowId].length ||
									next.some((item, i) => item.id !== rows[rowId][i]?.id);
								rows[rowId] = next;
								if (drag && changed) drag.hasReordered = true;
							}
						}}
						class={`flex items-stretch gap-2.5 rounded-lg ${meta.minHeight} ${rows[rowId].length === 0 ? 'border border-dashed border-border/60' : ''}`}
					>
						{#snippet children({ item: widget, id: index }: { item: Widget; id: number })}
							{@const isActive = drag?.id === widget.id}
							{@const isFree = isActive && Boolean(drag?.brokenFree)}
							{@const snapKind: SnapKind = isActive ? (drag?.snapping ?? null) : null}
							<Reorder.Item
								id={`dashboard-widget-${widget.id}`}
								value={widget}
								role="listitem"
								tabindex={0}
								aria-roledescription="draggable widget"
								aria-label={`${widget.title} (${widget.size}), position ${index + 1} in ${meta.label}`}
								aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
								data-dashboard-card={widget.id}
								data-widget-phase={isActive
									? isFree
										? (drag?.magnetPull ?? 0) > 0
											? 'magnetic'
											: 'free'
										: 'tethered'
									: 'idle'}
								dragConstraints={(info: DragConstraintsInfo) => resolveWidgetConstraints(widget, info)}
								dragElastic={BORDER_ELASTIC}
								whileDrag={{ zIndex: 30, cursor: 'grabbing' }}
								transition={SPRING_TRANSITION}
								onkeydown={(event: KeyboardEvent) => handleKeydown(event, widget, rowId)}
								onDragEnd={() => clearDrag(widget)}
								class={`relative flex cursor-grab rounded-lg select-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:outline-none ${SIZE_CLASSES[widget.size]}`}
							>
								<motion.div
									initial={false}
									animate={getSquishAnimate(isActive, isFree, snapKind)}
									transition={getSquishTransition(isActive, isFree, snapKind)}
									class="bg-background border-border relative flex h-full w-full flex-1 flex-col justify-between overflow-hidden rounded-lg border p-3 transition-shadow duration-200"
									style={{
										transformOrigin:
											isActive && snapKind !== 'dock' && drag?.pullDir
												? TRAILING_ORIGIN[drag.pullDir]
												: '50% 50%',
										borderColor: isActive ? widget.accent : undefined,
										boxShadow:
											isFree && (drag?.magnetPull ?? 0) === 0
												? '0 18px 36px -12px rgba(0, 0, 0, 0.45)'
												: isActive
													? '0 8px 18px -10px rgba(0, 0, 0, 0.25)'
													: undefined,
									}}
								>
								<div class="flex items-start justify-between gap-2">
									<div class="min-w-0">
										<div class="flex items-center gap-1.5">
											<span
												class="size-1.5 shrink-0 rounded-full"
												style="background-color: {widget.accent}"
											></span>
											<h4 class="truncate text-xs font-medium text-foreground">{widget.title}</h4>
										</div>
										<p class="truncate text-[0.68rem] text-foreground-alt">{widget.subtitle}</p>
									</div>

									<button
										type="button"
										title={`Resize ${widget.title} (${widget.size})`}
										aria-label={`Cycle width for ${widget.title}, currently ${widget.size}`}
										onpointerdown={(event: PointerEvent) => event.stopPropagation()}
										onclick={(event: MouseEvent) => cycleSize(event, rowId, widget.id)}
										class="border-border bg-background-alt hover:border-foreground/40 shrink-0 rounded border px-1.5 py-0.5 font-mono text-[0.62rem] text-foreground-alt transition-colors"
									>
										{widget.size}
									</button>
								</div>

								{#if widget.kind === 'sparkline'}
									<div class="my-2 flex flex-1 items-end gap-1 pt-1">
										{#each SPARKLINE_BARS as value, barIdx (barIdx)}
											<span
												class="flex-1 rounded-sm"
												style="height: {value}%; background-color: color-mix(in oklch, {widget.accent} {40 +
													Math.round(value * 0.6)}%, transparent)"
											></span>
										{/each}
									</div>
								{:else if widget.kind === 'queue'}
									<ul class="my-1 flex flex-col gap-1 text-[0.66rem]">
										{#each QUEUE_ITEMS as row (row.name)}
											<li class="flex items-center justify-between gap-1 font-mono">
												<span class="truncate text-foreground-alt">{row.name}</span>
												<span
													class="rounded px-1 py-0.5 text-[0.56rem] uppercase"
													style="background-color: color-mix(in oklch, {widget.accent} 18%, transparent); color: {widget.accent}"
												>
													{row.state}
												</span>
											</li>
										{/each}
									</ul>
								{:else if widget.kind === 'bars'}
									<div class="my-1 flex flex-col gap-1">
										{#each LOAD_BARS as bar (bar.label)}
											<div class="flex items-center gap-2 font-mono text-[0.6rem] text-foreground-alt">
												<span class="w-7">{bar.label}</span>
												<div class="bg-background-alt h-1.5 flex-1 overflow-hidden rounded-full">
													<div
														class="h-full rounded-full"
														style="width: {bar.pct}%; background-color: {widget.accent}"
													></div>
												</div>
												<span class="w-7 text-right tabular-nums">{bar.pct}%</span>
											</div>
										{/each}
									</div>
								{/if}

								<div class="flex items-baseline justify-between gap-2">
									<span class="font-mono text-base font-semibold tracking-tight text-foreground tabular-nums">
										{widget.metric}
									</span>
									<span class="truncate font-mono text-[0.65rem]" style="color: {widget.accent}">
										{widget.delta}
									</span>
								</div>
								</motion.div>
							</Reorder.Item>
						{/snippet}
					</Reorder.Group>
				{/each}
			</div>
		</Reorder.Board>
	</div>
</div>
