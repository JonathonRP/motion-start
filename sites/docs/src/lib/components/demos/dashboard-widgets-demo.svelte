<script lang="ts">
import { Button } from '@svecodocs/kit';
import { animate, LayoutGroup, type MotionValue, motion, motionValue } from 'motion-start';
import { onDestroy, tick } from 'svelte';

type WidgetSize = '1x1' | '2x1' | '1x2' | '2x2';

type Widget = {
	id: string;
	title: string;
	subtitle: string;
	metric: string;
	delta: string;
	accent: string;
	size: WidgetSize;
	kind: 'sparkline' | 'status' | 'stat' | 'queue' | 'bars';
};

const SIZE_ORDER: WidgetSize[] = ['1x1', '2x1', '1x2', '2x2'];

const SIZE_CLASSES: Record<WidgetSize, string> = {
	'1x1': 'col-span-1 row-span-1',
	'2x1': 'col-span-2 row-span-1',
	'1x2': 'col-span-1 row-span-2',
	'2x2': 'col-span-2 row-span-2',
};

const INITIAL_WIDGETS: Widget[] = [
	{
		id: 'throughput',
		title: 'Throughput',
		subtitle: 'Requests / sec',
		metric: '14.8k',
		delta: '+12.4%',
		accent: '#7f8cf5',
		size: '2x2',
		kind: 'sparkline',
	},
	{
		id: 'deployments',
		title: 'Deployments',
		subtitle: 'Edge regions synced',
		metric: '18 / 18',
		delta: 'All healthy',
		accent: '#cdd97f',
		size: '2x1',
		kind: 'status',
	},
	{
		id: 'latency',
		title: 'P95 Latency',
		subtitle: 'Global median',
		metric: '18ms',
		delta: '-3.1ms',
		accent: 'oklch(70% 0.19 328)',
		size: '1x1',
		kind: 'stat',
	},
	{
		id: 'uptime',
		title: 'Uptime',
		subtitle: 'Last 30 days',
		metric: '99.98%',
		delta: '0 incidents',
		accent: '#7f8cf5',
		size: '1x1',
		kind: 'stat',
	},
	{
		id: 'queue',
		title: 'Build Queue',
		subtitle: 'Pipeline runs',
		metric: '4 active',
		delta: '2m avg',
		accent: 'oklch(70% 0.19 328)',
		size: '1x2',
		kind: 'queue',
	},
	{
		id: 'resources',
		title: 'Cluster Load',
		subtitle: 'CPU & memory headroom',
		metric: '42%',
		delta: 'Optimal',
		accent: '#cdd97f',
		size: '2x1',
		kind: 'bars',
	},
	{
		id: 'cache',
		title: 'Cache Hit',
		subtitle: 'CDN edge',
		metric: '96.4%',
		delta: '+0.8%',
		accent: '#7f8cf5',
		size: '1x1',
		kind: 'stat',
	},
];

const SPARKLINE_BARS = [34, 48, 42, 61, 55, 72, 68, 84, 79, 92, 88, 96];
const QUEUE_ITEMS = [
	{ name: 'docs-site', state: 'live' },
	{ name: 'pkg-core', state: 'tests' },
	{ name: 'waapi-e2e', state: 'queued' },
	{ name: 'preview', state: 'done' },
];
const LOAD_BARS = [
	{ label: 'CPU', pct: 42 },
	{ label: 'MEM', pct: 61 },
	{ label: 'IO', pct: 28 },
];

const MAX_TETHER_PX = 14;
const REORDER_COOLDOWN_MS = 190;
const SPRING_SETTLE = { type: 'spring' as const, visualDuration: 0.34, bounce: 0.2 };
const SPRING_POP = { type: 'spring' as const, visualDuration: 0.2, bounce: 0.32 };

let widgets = $state<Widget[]>(INITIAL_WIDGETS.map((w) => ({ ...w })));
let activeId = $state<string | null>(null);
let settlingId = $state<string | null>(null);
let phase = $state<'idle' | 'tethered' | 'free'>('idle');
let tension = $state(0);
let pushEdge = $state<'left' | 'right' | 'top' | 'bottom' | null>(null);
let announcement = $state('');

let gridEl: HTMLDivElement | null = null;
const slotElements: Record<string, HTMLElement | undefined> = {};

type WidgetMotionValues = {
	x: MotionValue<number>;
	y: MotionValue<number>;
	scale: MotionValue<number>;
};

const motionValues: Record<string, WidgetMotionValues | undefined> = {};

function getMotionValues(id: string): WidgetMotionValues {
	let values = motionValues[id];
	if (!values) {
		values = {
			x: motionValue(0),
			y: motionValue(0),
			scale: motionValue(1),
		};
		motionValues[id] = values;
	}
	return values;
}

const slotRefs: Record<string, ((node: HTMLElement | null) => void) | undefined> = {};

function getSlotRef(id: string) {
	let refFn = slotRefs[id];
	if (!refFn) {
		refFn = (node: HTMLElement | null) => {
			if (node) {
				slotElements[id] = node;
			} else {
				delete slotElements[id];
			}
		};
		slotRefs[id] = refFn;
	}
	return refFn;
}

function attachGrid(node: HTMLDivElement) {
	gridEl = node;
	return () => {
		if (gridEl === node) gridEl = null;
	};
}

onDestroy(() => {
	if (settleTimer) {
		clearTimeout(settleTimer);
		settleTimer = null;
	}
});

type DragSession = {
	id: string;
	pointerId: number;
	target: HTMLElement;
	startClientX: number;
	startClientY: number;
	lastClientX: number;
	lastClientY: number;
	thresholdX: number;
	thresholdY: number;
	slotShiftX: number;
	slotShiftY: number;
	catchupX: number;
	catchupY: number;
	velX: number;
	velY: number;
	lastReorderAt: number;
	lastSwappedId: string | null;
	reordering: boolean;
};

let dragSession: DragSession | null = null;
let settleTimer: ReturnType<typeof setTimeout> | null = null;

function arrayMove<T>(list: T[], from: number, to: number): T[] {
	const next = [...list];
	const [moved] = next.splice(from, 1);
	next.splice(to, 0, moved);
	return next;
}

function rubberBand(delta: number, threshold: number): number {
	return Math.sign(delta) * MAX_TETHER_PX * Math.tanh(Math.abs(delta) / (threshold * 0.75));
}

function handlePointerDown(event: PointerEvent, widget: Widget) {
	if (event.button !== 0) return;
	const target = event.currentTarget as HTMLElement | null;
	const slot = slotElements[widget.id];
	if (!target || !slot) return;

	if (settleTimer) {
		clearTimeout(settleTimer);
		settleTimer = null;
	}

	const values = getMotionValues(widget.id);
	values.x.stop();
	values.y.stop();
	values.scale.stop();

	const rect = slot.getBoundingClientRect();
	const thresholdX = Math.min(Math.max(rect.width * 0.34, 42), 72);
	const thresholdY = Math.min(Math.max(rect.height * 0.34, 42), 72);

	target.setPointerCapture(event.pointerId);

	dragSession = {
		id: widget.id,
		pointerId: event.pointerId,
		target,
		startClientX: event.clientX,
		startClientY: event.clientY,
		lastClientX: event.clientX,
		lastClientY: event.clientY,
		thresholdX,
		thresholdY,
		slotShiftX: 0,
		slotShiftY: 0,
		catchupX: 0,
		catchupY: 0,
		velX: 0,
		velY: 0,
		lastReorderAt: 0,
		lastSwappedId: null,
		reordering: false,
	};

	activeId = widget.id;
	settlingId = null;
	phase = 'tethered';
	tension = 0;
	pushEdge = null;
}

async function reorderTo(session: DragSession, targetId: string, toIndex: number) {
	if (session.reordering) return;
	const fromIndex = widgets.findIndex((w) => w.id === session.id);
	if (fromIndex === -1 || fromIndex === toIndex) return;

	const slot = slotElements[session.id];
	if (!slot) return;

	session.reordering = true;
	const oldLeft = slot.offsetLeft;
	const oldTop = slot.offsetTop;

	const movedWidget = widgets[fromIndex];
	widgets = arrayMove(widgets, fromIndex, toIndex);
	session.lastReorderAt = performance.now();
	session.lastSwappedId = targetId;
	announcement = `${movedWidget.title} moved to slot ${toIndex + 1} of ${widgets.length}`;

	await tick();

	// Keep the dragged card visually locked under the cursor as its CSS Grid slot moves.
	const updatedSlot = slotElements[session.id];
	if (updatedSlot && dragSession === session) {
		session.slotShiftX += oldLeft - updatedSlot.offsetLeft;
		session.slotShiftY += oldTop - updatedSlot.offsetTop;

		const values = getMotionValues(session.id);
		const rawDx = session.lastClientX - session.startClientX;
		const rawDy = session.lastClientY - session.startClientY;
		values.x.jump(rawDx + session.slotShiftX - session.catchupX);
		values.y.jump(rawDy + session.slotShiftY - session.catchupY);
	}

	session.reordering = false;
}

function maybeReorder(session: DragSession, clientX: number, clientY: number) {
	if (!gridEl || session.reordering) return;
	const now = performance.now();
	if (now - session.lastReorderAt < REORDER_COOLDOWN_MS) return;

	const gridRect = gridEl.getBoundingClientRect();
	const localX = clientX - gridRect.left;
	const localY = clientY - gridRect.top;

	const fromIndex = widgets.findIndex((w) => w.id === session.id);
	if (fromIndex === -1) return;

	// Hit-test against resting grid layout boxes (offsetLeft/Top) so in-flight
	// sibling FLIP transforms never cause oscillation or false hits.
	let hoveredIndex = -1;
	let hoveredId: string | null = null;
	let hoveredBox: { left: number; top: number; width: number; height: number } | null = null;

	for (let i = 0; i < widgets.length; i++) {
		const candidate = widgets[i];
		if (candidate.id === session.id) continue;
		const el = slotElements[candidate.id];
		if (!el) continue;

		const left = el.offsetLeft;
		const top = el.offsetTop;
		const width = el.offsetWidth;
		const height = el.offsetHeight;

		if (localX >= left && localX <= left + width && localY >= top && localY <= top + height) {
			hoveredIndex = i;
			hoveredId = candidate.id;
			hoveredBox = { left, top, width, height };
			break;
		}
	}

	if (hoveredIndex === -1 || !hoveredId || !hoveredBox) {
		// Clearing lastSwappedId once the pointer leaves that card lets users
		// deliberately drag back over it immediately.
		session.lastSwappedId = null;

		// If dragged into an empty trailing cell past the last widget inside the
		// grid bounds, move the widget to the end of the dashboard.
		if (
			localX >= 0 &&
			localX <= gridRect.width &&
			localY >= 0 &&
			localY <= gridRect.height &&
			fromIndex !== widgets.length - 1
		) {
			const last = widgets[widgets.length - 1];
			const lastEl = slotElements[last.id];
			if (
				lastEl &&
				(localY > lastEl.offsetTop + lastEl.offsetHeight ||
					(localY >= lastEl.offsetTop && localX > lastEl.offsetLeft + lastEl.offsetWidth))
			) {
				void reorderTo(session, last.id, widgets.length - 1);
			}
		}
		return;
	}

	// Directionally gate the swap along the active drag axis so variable-size
	// cards reorder cleanly in the direction the user dragged.
	const relX = (localX - hoveredBox.left) / Math.max(hoveredBox.width, 1);
	const relY = (localY - hoveredBox.top) / Math.max(hoveredBox.height, 1);
	const dominantHorizontal = Math.abs(session.velX) >= Math.abs(session.velY);
	const movingForward = dominantHorizontal ? session.velX >= 0 : session.velY >= 0;
	const axisProgress = dominantHorizontal ? relX : relY;

	if (hoveredId === session.lastSwappedId) {
		// Require deeper directional commitment before swapping back with the
		// widget we just displaced.
		const committed = movingForward ? axisProgress > 0.68 : axisProgress < 0.32;
		if (!committed) return;
	} else {
		const crossedEdge = fromIndex < hoveredIndex ? axisProgress > 0.2 : axisProgress < 0.8;
		if (!crossedEdge) return;
	}

	void reorderTo(session, hoveredId, hoveredIndex);
}

function handlePointerMove(event: PointerEvent) {
	const session = dragSession;
	if (!session || event.pointerId !== session.pointerId) return;

	const stepX = event.clientX - session.lastClientX;
	const stepY = event.clientY - session.lastClientY;
	session.lastClientX = event.clientX;
	session.lastClientY = event.clientY;
	session.velX = session.velX * 0.6 + stepX * 0.4;
	session.velY = session.velY * 0.6 + stepY * 0.4;

	const rawDx = event.clientX - session.startClientX;
	const rawDy = event.clientY - session.startClientY;
	const values = getMotionValues(session.id);

	if (phase === 'tethered') {
		const ratioX = Math.abs(rawDx) / session.thresholdX;
		const ratioY = Math.abs(rawDy) / session.thresholdY;
		const boxTension = Math.max(ratioX, ratioY);
		tension = Math.min(1, boxTension);

		if (ratioX >= ratioY && Math.abs(rawDx) > 3) {
			pushEdge = rawDx > 0 ? 'right' : 'left';
		} else if (Math.abs(rawDy) > 3) {
			pushEdge = rawDy > 0 ? 'bottom' : 'top';
		} else {
			pushEdge = null;
		}

		if (boxTension < 1) {
			values.x.set(rubberBand(rawDx, session.thresholdX));
			values.y.set(rubberBand(rawDy, session.thresholdY));
			return;
		}

		// Border threshold overcome: detach into free 2D drag with a smooth
		// catch-up from the tethered edge so there is no visual snap.
		phase = 'free';
		tension = 1;
		pushEdge = null;
		session.catchupX = rawDx - values.x.get();
		session.catchupY = rawDy - values.y.get();
		animate(values.scale, 1.04, SPRING_POP);
	}

	// Smoothly decay any remaining breakaway catch-up gap over the first few frames.
	session.catchupX *= 0.65;
	session.catchupY *= 0.65;
	if (Math.abs(session.catchupX) < 0.4) session.catchupX = 0;
	if (Math.abs(session.catchupY) < 0.4) session.catchupY = 0;

	values.x.set(rawDx + session.slotShiftX - session.catchupX);
	values.y.set(rawDy + session.slotShiftY - session.catchupY);

	maybeReorder(session, event.clientX, event.clientY);
}

function endDrag(event: PointerEvent) {
	const session = dragSession;
	if (!session || event.pointerId !== session.pointerId) return;

	if (session.target.hasPointerCapture(event.pointerId)) {
		session.target.releasePointerCapture(event.pointerId);
	}

	const releasedId = session.id;
	const values = getMotionValues(releasedId);
	dragSession = null;
	activeId = null;
	settlingId = releasedId;
	phase = 'idle';
	tension = 0;
	pushEdge = null;

	animate(values.x, 0, SPRING_SETTLE);
	animate(values.y, 0, SPRING_SETTLE);
	animate(values.scale, 1, SPRING_SETTLE);

	settleTimer = setTimeout(() => {
		if (settlingId === releasedId) {
			settlingId = null;
		}
	}, 420);
}

function cycleSize(event: MouseEvent, widgetId: string) {
	event.stopPropagation();
	widgets = widgets.map((w) => {
		if (w.id !== widgetId) return w;
		const nextSize = SIZE_ORDER[(SIZE_ORDER.indexOf(w.size) + 1) % SIZE_ORDER.length];
		announcement = `${w.title} resized to ${nextSize}`;
		return { ...w, size: nextSize };
	});
}

function resetLayout() {
	widgets = INITIAL_WIDGETS.map((w) => ({ ...w }));
	announcement = 'Dashboard widgets reset to default layout';
}

async function handleKeydown(event: KeyboardEvent, widget: Widget) {
	if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
	event.preventDefault();

	const index = widgets.findIndex((w) => w.id === widget.id);
	if (index === -1) return;

	const delta = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
	const nextIndex = Math.min(Math.max(index + delta, 0), widgets.length - 1);
	if (nextIndex === index) return;

	widgets = arrayMove(widgets, index, nextIndex);
	announcement = `${widget.title}, slot ${nextIndex + 1} of ${widgets.length}`;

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
				<span>Constrained to border ({Math.round(tension * 100)}%) — keep pulling to break free</span>
			{:else if phase === 'free'}
				<span>Free drag — drop on any widget to reorder</span>
			{:else}
				<span>Drag past a card's border to break free and reorder</span>
			{/if}
		</div>

		<Button variant="ghost" size="sm" onclick={resetLayout}>Reset layout</Button>
	</div>

	<LayoutGroup id="dashboard-widgets">
		<div
			{@attach attachGrid}
			role="list"
			aria-label="Reorderable dashboard widgets"
			class="relative grid auto-rows-[104px] grid-cols-2 grid-flow-dense gap-3 sm:grid-cols-4"
		>
			{#each widgets as widget, index (widget.id)}
				{@const mv = getMotionValues(widget.id)}
				{@const isActive = activeId === widget.id}
				{@const isSettling = settlingId === widget.id}
				<motion.div
					ref={getSlotRef(widget.id)}
					layout={!isActive}
					transition={{ layout: SPRING_SETTLE }}
					role="listitem"
					class={`relative ${SIZE_CLASSES[widget.size]}`}
					style={{ zIndex: isActive ? 30 : isSettling ? 20 : 1 }}
				>
					<!-- Home border constraint / target slot outline -->
					<div
						aria-hidden="true"
						class="pointer-events-none absolute inset-0 rounded-xl border-2 border-dashed transition-opacity duration-150"
						style="opacity: {isActive ? 1 : 0}; border-color: {phase === 'free'
							? widget.accent
							: `color-mix(in oklch, ${widget.accent} ${Math.round(35 + tension * 65)}%, var(--border))`}; background-color: {isActive
							? `color-mix(in oklch, ${widget.accent} ${phase === 'free' ? 10 : Math.round(4 + tension * 8)}%, transparent)`
							: 'transparent'}"
					></div>

					<!-- Draggable card widget -->
					<motion.article
						id={`dashboard-widget-${widget.id}`}
						tabindex={0}
						aria-roledescription="draggable widget"
						aria-label={`${widget.title} (${widget.size}), slot ${index + 1} of ${widgets.length}`}
						aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
						onkeydown={(event: KeyboardEvent) => handleKeydown(event, widget)}
						onpointerdown={(event: PointerEvent) => handlePointerDown(event, widget)}
						onpointermove={handlePointerMove}
						onpointerup={endDrag}
						onpointercancel={endDrag}
						style={{
							x: mv.x,
							y: mv.y,
							scale: mv.scale,
							cursor: isActive ? 'grabbing' : 'grab',
							boxShadow:
								isActive && phase === 'free'
									? '0 18px 36px -12px rgba(0, 0, 0, 0.45)'
									: isActive
										? '0 8px 18px -10px rgba(0, 0, 0, 0.25)'
										: 'none',
						}}
						class="bg-background-alt border-border relative flex h-full w-full touch-none flex-col justify-between overflow-hidden rounded-xl border p-3 select-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:outline-none"
						data-widget-id={widget.id}
						data-widget-phase={isActive ? phase : 'idle'}
						data-push-edge={isActive ? (pushEdge ?? '') : ''}
					>
						<!-- Directional tension glow when pressing against the card border -->
						{#if isActive && phase === 'tethered' && pushEdge}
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
								aria-label={`Cycle size for ${widget.title}, currently ${widget.size}`}
								onpointerdown={(event: PointerEvent) => event.stopPropagation()}
								onclick={(event: MouseEvent) => cycleSize(event, widget.id)}
								class="border-border bg-background/80 hover:border-foreground/40 shrink-0 rounded border px-1.5 py-0.5 font-mono text-[0.62rem] text-foreground-alt transition-colors"
							>
								{widget.size}
							</button>
						</div>

						{#if widget.kind === 'sparkline'}
							<div class="my-2 flex flex-1 items-end gap-1 pt-2">
								{#each SPARKLINE_BARS as value, barIdx (barIdx)}
									<span
										class="flex-1 rounded-sm"
										style="height: {value}%; background-color: color-mix(in oklch, {widget.accent} {40 +
											Math.round(value * 0.6)}%, transparent)"
									></span>
								{/each}
							</div>
						{:else if widget.kind === 'queue'}
							<ul class="my-1.5 flex flex-1 flex-col justify-center gap-1.5 text-[0.68rem]">
								{#each QUEUE_ITEMS as row (row.name)}
									<li class="flex items-center justify-between gap-1 font-mono">
										<span class="truncate text-foreground-alt">{row.name}</span>
										<span
											class="rounded px-1 py-0.5 text-[0.58rem] uppercase"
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
										<div class="bg-background h-1.5 flex-1 overflow-hidden rounded-full">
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
							<span
								class="truncate font-mono text-[0.65rem]"
								style="color: {widget.accent}"
							>
								{widget.delta}
							</span>
						</div>
					</motion.article>
				</motion.div>
			{/each}
		</div>
	</LayoutGroup>
</div>
