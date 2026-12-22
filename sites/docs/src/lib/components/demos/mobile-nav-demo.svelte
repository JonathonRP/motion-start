<script lang="ts">
import { AnimatePresence, LayoutGroup, motion, type PanInfo } from 'motion-start';

type NavItem = {
	id: string;
	label: string;
	badge: string;
	accent: string;
	summary: string;
};

const NAV_ITEMS: NavItem[] = [
	{
		id: 'overview',
		label: 'Overview',
		badge: '01',
		accent: '#7f8cf5',
		summary: 'Declarative animations, springs, and gestures in Svelte 5.',
	},
	{
		id: 'transitions',
		label: 'Transitions',
		badge: '02',
		accent: 'oklch(70% 0.19 328)',
		summary: 'Visual duration springs, WAAPI colors, and svelte/easing interop.',
	},
	{
		id: 'layout',
		label: 'Layout',
		badge: '03',
		accent: '#cdd97f',
		summary: 'Automatic FLIP projection and shared-element layoutId transitions.',
	},
	{
		id: 'gestures',
		label: 'Gestures',
		badge: '04',
		accent: '#7f8cf5',
		summary: 'Hover, tap, focus, pan, and elastic drag with momentum.',
	},
	{
		id: 'reorder',
		label: 'Reorder',
		badge: '05',
		accent: 'oklch(70% 0.19 328)',
		summary: 'Single-axis lists and multi-container Reorder.Board workflows.',
	},
];

const DRAWER_SPRING = { type: 'spring' as const, visualDuration: 0.34, bounce: 0.12 };
const BAR_SPRING = { type: 'spring' as const, visualDuration: 0.24, bounce: 0.15 };

const listVariants = {
	closed: {
		transition: { staggerChildren: 0.03, staggerDirection: -1 },
	},
	open: {
		transition: { staggerChildren: 0.045, delayChildren: 0.07 },
	},
};

const itemVariants = {
	closed: { opacity: 0, x: -16 },
	open: {
		opacity: 1,
		x: 0,
		transition: { type: 'spring' as const, visualDuration: 0.28, bounce: 0.16 },
	},
};

let open = $state(false);
let activeId = $state<string>('overview');

const activeItem = $derived(NAV_ITEMS.find((item) => item.id === activeId) ?? NAV_ITEMS[0]);

function selectItem(id: string) {
	activeId = id;
	open = false;
}

function handleDrawerDragEnd(_event: Event, info: PanInfo) {
	if (info.offset.x < -64 || info.velocity.x < -300) {
		open = false;
	}
}

function handleKeydown(event: KeyboardEvent) {
	if (event.key === 'Escape' && open) {
		open = false;
	}
}
</script>

<svelte:window onkeydown={handleKeydown} />

<div
	role="region"
	aria-label="Mobile navigation menu preview"
	class="border-border bg-background-alt relative mx-auto flex h-[380px] w-full max-w-[300px] flex-col overflow-hidden rounded-[26px] border shadow-sm select-none"
>
	<!-- Top mobile app bar -->
	<header class="border-border bg-background relative z-20 flex items-center justify-between border-b px-4 py-3">
		<div class="flex items-center gap-2">
			<span class="size-2 rounded-full" style="background-color: {activeItem.accent}"></span>
			<span class="font-mono text-xs font-medium text-foreground">{activeItem.label}</span>
		</div>

		<button
			type="button"
			aria-label={open ? 'Close navigation menu' : 'Open navigation menu'}
			aria-expanded={open}
			aria-controls="demo-mobile-drawer"
			onclick={() => (open = !open)}
			class="border-border bg-background-alt hover:border-foreground/40 relative flex size-8 flex-col items-center justify-center gap-[4px] rounded-lg border transition-colors focus-visible:ring-2 focus-visible:outline-none"
		>
			<motion.span
				aria-hidden="true"
				class="block h-[1.5px] w-3.5 rounded-full bg-foreground"
				animate={open ? { y: 5.5, rotate: 45 } : { y: 0, rotate: 0 }}
				transition={BAR_SPRING}
			/>
			<motion.span
				aria-hidden="true"
				class="block h-[1.5px] w-3.5 rounded-full bg-foreground"
				animate={open ? { opacity: 0, scaleX: 0 } : { opacity: 1, scaleX: 1 }}
				transition={{ duration: 0.14 }}
			/>
			<motion.span
				aria-hidden="true"
				class="block h-[1.5px] w-3.5 rounded-full bg-foreground"
				animate={open ? { y: -5.5, rotate: -45 } : { y: 0, rotate: 0 }}
				transition={BAR_SPRING}
			/>
		</button>
	</header>

	<!-- Underlying page content -->
	<div class="relative flex flex-1 flex-col justify-between p-4">
		<AnimatePresence mode="wait">
			{#key activeItem.id}
				<motion.div
					initial={{ opacity: 0, y: 10 }}
					animate={{ opacity: 1, y: 0 }}
					exit={{ opacity: 0, y: -8 }}
					transition={{ duration: 0.2, ease: 'easeOut' }}
					class="flex flex-col gap-3"
				>
					<div class="flex items-center justify-between font-mono text-[0.65rem] text-foreground-alt">
						<span>SECTION {activeItem.badge}</span>
						<span style="color: {activeItem.accent}">interactive</span>
					</div>

					<div class="border-border bg-background rounded-xl border p-3.5">
						<h4 class="text-sm font-semibold text-foreground">{activeItem.label}</h4>
						<p class="mt-1 text-xs leading-relaxed text-foreground-alt">{activeItem.summary}</p>
					</div>

					<div class="grid grid-cols-2 gap-2">
						<div class="border-border bg-background rounded-lg border p-2.5">
							<div class="h-1.5 w-10 rounded-full" style="background-color: {activeItem.accent}"></div>
							<div class="bg-border/70 mt-2 h-1.5 w-full rounded-full"></div>
							<div class="bg-border/50 mt-1.5 h-1.5 w-2/3 rounded-full"></div>
						</div>
						<div class="border-border bg-background rounded-lg border p-2.5">
							<div class="bg-border/70 h-1.5 w-12 rounded-full"></div>
							<div class="bg-border/50 mt-2 h-1.5 w-full rounded-full"></div>
							<div class="bg-border/40 mt-1.5 h-1.5 w-1/2 rounded-full"></div>
						</div>
					</div>
				</motion.div>
			{/key}
		</AnimatePresence>

		<p class="font-mono text-[0.65rem] text-foreground-alt">
			Tap the menu icon to open — swipe left or tap outside to close.
		</p>
	</div>

	<!-- Backdrop & slide-out mobile nav drawer -->
	<AnimatePresence>
		{#if open}
			<motion.button
				type="button"
				aria-label="Close navigation menu"
				initial={{ opacity: 0 }}
				animate={{ opacity: 1 }}
				exit={{ opacity: 0 }}
				transition={{ duration: 0.2 }}
				onclick={() => (open = false)}
				class="absolute inset-0 z-10 bg-black/45 backdrop-blur-[1px]"
			/>

			<motion.nav
				id="demo-mobile-drawer"
				aria-label="Mobile navigation"
				drag="x"
				dragConstraints={{ left: -240, right: 0 }}
				dragElastic={{ left: 0.06, right: 0.14 }}
				dragSnapToOrigin
				onDragEnd={handleDrawerDragEnd}
				initial={{ x: '-100%' }}
				animate={{ x: 0 }}
				exit={{ x: '-100%' }}
				transition={DRAWER_SPRING}
				class="border-border bg-background absolute top-[53px] bottom-0 left-0 z-20 flex w-[224px] cursor-grab flex-col justify-between border-r p-3 shadow-xl active:cursor-grabbing"
			>
				<LayoutGroup id="mobile-nav-demo">
					<motion.ul
						class="m-0 flex list-none flex-col gap-1 p-0"
						variants={listVariants}
						initial="closed"
						animate="open"
						exit="closed"
					>
						{#each NAV_ITEMS as item (item.id)}
							{@const isActive = item.id === activeId}
							<motion.li variants={itemVariants}>
								<motion.button
									type="button"
									whileTap={{ scale: 0.97 }}
									onclick={() => selectItem(item.id)}
									class={`relative flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition-colors focus-visible:ring-2 focus-visible:outline-none ${
										isActive ? 'font-medium text-foreground' : 'text-foreground-alt hover:text-foreground'
									}`}
								>
									{#if isActive}
										<motion.span
											layoutId="mobile-nav-pill"
											transition={{ type: 'spring', visualDuration: 0.28, bounce: 0.18 }}
											class="bg-background-alt border-border absolute inset-0 rounded-lg border"
										/>
									{/if}
									<span class="relative z-10 flex items-center gap-2">
										<span class="size-1.5 rounded-full" style="background-color: {item.accent}"></span>
										{item.label}
									</span>
									<span class="relative z-10 font-mono text-[0.62rem] text-foreground-alt">{item.badge}</span>
								</motion.button>
							</motion.li>
						{/each}
					</motion.ul>
				</LayoutGroup>

				<div class="border-border flex items-center justify-between border-t pt-2.5 font-mono text-[0.62rem] text-foreground-alt">
					<span>Swipe left to close</span>
					<span>ESC</span>
				</div>
			</motion.nav>
		{/if}
	</AnimatePresence>
</div>
