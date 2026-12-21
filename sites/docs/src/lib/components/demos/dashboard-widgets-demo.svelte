<script lang="ts">
import { Button } from '@svecodocs/kit';
import { type PanInfo, Reorder } from 'motion-start';
import { tick } from 'svelte';

/*
 * Variable-size dashboard widgets built directly on `Reorder.Board` +
 * horizontal `Reorder.Group axis="x"` rows + `Reorder.Item` elastic
 * `dragConstraints`. Each card starts tethered to its current border
 * (`dragConstraints={{ top: 0, right: 0, bottom: 0, left: 0 }}`,
 * `dragElastic={0.18}`); once the pull overcomes the card's border threshold,
 * `dragConstraints` releases to `false` so the card drags freely and reorders
 * across both rows and positions.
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

const ROW_META: Record<RowId, { label: string; minHeight: string; accent: string }> = {
	primary: { label: 'Primary', minHeight: 'min-h-[144px]', accent: '#7f8cf5' },
	operations: { label: 'Operations', minHeight: 'min-h-[118px]', accent: 'oklch(70% 0.19 328)' },
	edge: { label: 'Edge', minHeight: 'min-h-[96px]', accent: '#cdd97f' },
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
const SPRING_TRANSITION = { type: 'spring' as const, visualDuration: 0.32, bounce: 0.2 };

function cloneInitialRows(): Record<RowId, Widget[]> {
	return {
		primary: INITIAL_ROWS.primary.map((w) => ({ ...w })),
		operations: INITIAL_ROWS.operations.map((w) => ({ ...w })),
		edge: INITIAL_ROWS.edge.map((w) => ({ ...w })),
	};
}

let rows = $state<Record<RowId, Widget[]>>(cloneInitialRows());
let draggingId = $state<string | null>(null);
let brokenFreeId = $state<string | null>(null);
let tension = $state(0);
let pushEdge = $state<'left' | 'right' | 'top' | 'bottom' | null>(null);
let announcement = $state('');

let thresholdX = 56;
let thresholdY = 48;

const phase = $derived<'idle' | 'tethered' | 'free'>(
	!draggingId ? 'idle' : brokenFreeId === draggingId ? 'free' : 'tethered'
);

function handleDragStart(event: Event, widget: Widget) {
	const target = (event.currentTarget ?? event.target) as HTMLElement | null;
	const rect = target?.closest('[data-dashboard-card]')?.getBoundingClientRect();
	thresholdX = rect ? Math.min(Math.max(rect.width * 0.34, 44), 76) : 56;
	thresholdY = rect ? Math.min(Math.max(rect.height * 0.34, 40), 68) : 48;

	draggingId = widget.id;
	brokenFreeId = null;
	tension = 0;
	pushEdge = null;
}

function handleDrag(_event: Event, info: PanInfo, widget: Widget) {
	if (draggingId !== widget.id || brokenFreeId === widget.id) return;

	const ratioX = Math.abs(info.offset.x) / thresholdX;
	const ratioY = Math.abs(info.offset.y) / thresholdY;
	const boxTension = Math.max(ratioX, ratioY);
	tension = Math.min(1, boxTension);

	if (ratioX >= ratioY && Math.abs(info.offset.x) > 4) {
		pushEdge = info.offset.x > 0 ? 'right' : 'left';
	} else if (Math.abs(info.offset.y) > 4) {
		pushEdge = info.offset.y > 0 ? 'bottom' : 'top';
	} else {
		pushEdge = null;
	}

	if (boxTension >= 1) {
		brokenFreeId = widget.id;
		tension = 1;
		pushEdge = null;
		announcement = `${widget.title} broke free from its border`;
	}
}

function handleDragEnd(widget: Widget) {
	if (draggingId === widget.id) {
		draggingId = null;
		brokenFreeId = null;
		tension = 0;
		pushEdge = null;
	}
}

function cycleSize(event: MouseEvent, rowId: RowId, widgetId: string) {
	event.stopPropagation();
	rows[rowId] = rows[rowId].map((w) => {
		if (w.id !== widgetId) return w;
		const nextSize = SIZE_ORDER[(SIZE_ORDER.indexOf(w.size) + 1) % SIZE_ORDER.length];
		announcement = `${w.title} resized to ${nextSize}`;
		return { ...w, size: nextSize };
	});
}

function resetLayout() {
	rows = cloneInitialRows();
	draggingId = null;
	brokenFreeId = null;
	tension = 0;
	pushEdge = null;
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
				style="background-color: {phase === 'free'
					? '#cdd97f'
					: phase === 'tethered'
						? 'oklch(70% 0.19 328)'
						: '#7f8cf5'}"
			></span>
			{#if phase === 'tethered'}
				<span>Elastic border constraint ({Math.round(tension * 100)}%) — pull past border to break free</span>
			{:else if phase === 'free'}
				<span>Free drag — reorder within a row or drag across rows</span>
			{:else}
				<span>Pull past a card's elastic border to break free and reorder</span>
			{/if}
		</div>

		<Button variant="ghost" size="sm" onclick={resetLayout}>Reset layout</Button>
	</div>

	<div class="w-full overflow-x-auto">
		<Reorder.Board canMove={(card: Widget) => brokenFreeId === card.id}>
			<div class="flex min-w-[460px] flex-col gap-3">
			{#each ROWS as rowId (rowId)}
				{@const meta = ROW_META[rowId]}
				{@const rowHasActive = Boolean(draggingId && rows[rowId].some((w) => w.id === draggingId))}
				<div
					data-dashboard-row={rowId}
					class="rounded-xl border p-2.5 transition-colors duration-150"
					style="border-color: {rowHasActive ? meta.accent : 'var(--border)'}; background-color: var(--background-alt)"
				>
					<div class="mb-2 flex items-center justify-between font-mono text-[0.65rem] tracking-widest uppercase">
						<span style="color: {meta.accent}">{meta.label}</span>
						<span class="text-foreground-alt tabular-nums">{rows[rowId].length}</span>
					</div>

					<Reorder.Group
						axis="x"
						role="list"
						aria-label={meta.label}
						values={rows[rowId]}
						onReorder={(next: Widget[]) => {
							if (!draggingId || brokenFreeId) {
								rows[rowId] = next;
							}
						}}
						class={`flex items-stretch gap-2.5 ${meta.minHeight}`}
					>
						{#snippet children({ item: widget, id: index }: { item: Widget; id: number })}
							{@const isActive = draggingId === widget.id}
							{@const isFree = brokenFreeId === widget.id}
							<Reorder.Item
								id={`dashboard-widget-${widget.id}`}
								value={widget}
								role="listitem"
								tabindex={0}
								aria-roledescription="draggable widget"
								aria-label={`${widget.title} (${widget.size}), position ${index + 1} in ${meta.label}`}
								aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
								data-dashboard-card={widget.id}
								data-widget-phase={isActive ? (isFree ? 'free' : 'tethered') : 'idle'}
								dragConstraints={isFree ? false : BORDER_CONSTRAINTS}
								dragElastic={BORDER_ELASTIC}
								whileDrag={{
									scale: isFree ? 1.03 : 1,
									zIndex: 30,
									cursor: 'grabbing',
									boxShadow: isFree
										? '0 18px 36px -12px rgba(0, 0, 0, 0.45)'
										: '0 8px 18px -10px rgba(0, 0, 0, 0.25)',
								}}
								transition={SPRING_TRANSITION}
								onkeydown={(event: KeyboardEvent) => handleKeydown(event, widget, rowId)}
								onDragStart={(event: Event) => handleDragStart(event, widget)}
								onDrag={(event: Event, info: PanInfo) => handleDrag(event, info, widget)}
								onDragEnd={() => handleDragEnd(widget)}
								class={`bg-background border-border relative flex cursor-grab flex-col justify-between overflow-hidden rounded-lg border p-3 select-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:outline-none ${SIZE_CLASSES[widget.size]}`}
								style={{
									borderColor: isActive ? widget.accent : undefined,
								}}
							>
								{#if isActive && !isFree && pushEdge}
									<span
										aria-hidden="true"
										class="pointer-events-none absolute rounded-full transition-opacity duration-75"
										style="{pushEdge === 'left'
											? 'left: 0; top: 10%; bottom: 10%; width: 3px;'
											: pushEdge === 'right'
												? 'right: 0; top: 10%; bottom: 10%; width: 3px;'
												: pushEdge === 'top'
													? 'top: 0; left: 10%; right: 10%; height: 3px;'
													: 'bottom: 0; left: 10%; right: 10%; height: 3px;'} background-color: {widget.accent}; opacity: {0.35 +
											tension * 0.65}"
									></span>
								{/if}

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
							</Reorder.Item>
						{/snippet}
					</Reorder.Group>
				</div>
			{/each}
		</div>
	</Reorder.Board>
	</div>
</div>
