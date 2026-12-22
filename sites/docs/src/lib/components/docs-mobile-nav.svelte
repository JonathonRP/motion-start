<script lang="ts">
import { afterNavigate } from '$app/navigation';
import { page } from '$app/state';
import MsLogo from '$lib/components/ms-logo.svelte';
import type { Navigation } from '@svecodocs/kit';
import { AnimatePresence, motion, type PanInfo, useReducedMotion } from 'motion-start';
import { onMount, tick } from 'svelte';
import { MediaQuery } from 'svelte/reactivity';

let { navigation }: { navigation: Navigation } = $props();

const shouldReduceMotion = useReducedMotion();
const isDesktop = new MediaQuery('min-width: 768px');

let open = $state(false);
let toggleButton: HTMLButtonElement | null = null;
let drawerNav: HTMLElement | null = null;

function attachToggle(node: HTMLButtonElement) {
	toggleButton = node;
	return () => {
		if (toggleButton === node) toggleButton = null;
	};
}

function setDrawerRef(node: unknown) {
	drawerNav = node instanceof HTMLElement ? node : null;
}

function getDrawerFocusables(): HTMLElement[] {
	const items: HTMLElement[] = [];
	if (toggleButton) items.push(toggleButton);
	if (drawerNav) {
		const selector = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';
		items.push(...Array.from(drawerNav.querySelectorAll<HTMLElement>(selector)));
	}
	return items;
}

async function openDrawer() {
	open = true;
	await tick();
	const activeLink = drawerNav?.querySelector<HTMLElement>('a[aria-current="page"]');
	const firstLink = drawerNav?.querySelector<HTMLElement>('a[href]');
	(activeLink ?? firstLink ?? drawerNav)?.focus();
}

function closeDrawer({ restoreFocus = true }: { restoreFocus?: boolean } = {}) {
	if (!open) return;
	open = false;
	if (restoreFocus && !isDesktop.current) {
		toggleButton?.focus();
	}
}

function toggleDrawer() {
	if (open) {
		closeDrawer({ restoreFocus: true });
	} else {
		void openDrawer();
	}
}

const drawerSpring = $derived(
	shouldReduceMotion() ? { duration: 0.01 } : { type: 'spring' as const, visualDuration: 0.32, bounce: 0.1 }
);
const barSpring = $derived(
	shouldReduceMotion() ? { duration: 0.01 } : { type: 'spring' as const, visualDuration: 0.22, bounce: 0.14 }
);

const listVariants = {
	closed: { transition: { staggerChildren: 0.015, staggerDirection: -1 } },
	open: { transition: { staggerChildren: 0.025, delayChildren: 0.05 } },
};

const itemVariants = {
	closed: { opacity: 0, x: -10 },
	open: {
		opacity: 1,
		x: 0,
		transition: { type: 'spring' as const, visualDuration: 0.24, bounce: 0.12 },
	},
};

afterNavigate(() => {
	closeDrawer({ restoreFocus: false });
});

onMount(() => {
	const mq = window.matchMedia('(min-width: 768px)');
	const onMediaChange = (event: MediaQueryListEvent) => {
		if (event.matches) {
			closeDrawer({ restoreFocus: false });
		}
	};
	mq.addEventListener('change', onMediaChange);

	const onShortcut = (event: KeyboardEvent) => {
		if (event.key.toLowerCase() === 'b' && (event.metaKey || event.ctrlKey) && !mq.matches) {
			event.preventDefault();
			event.stopImmediatePropagation();
			toggleDrawer();
		}
	};
	window.addEventListener('keydown', onShortcut, { capture: true });

	return () => {
		mq.removeEventListener('change', onMediaChange);
		window.removeEventListener('keydown', onShortcut, { capture: true });
	};
});

$effect(() => {
	if (!open || isDesktop.current) return;
	const prevOverflow = document.body.style.overflow;
	document.body.style.overflow = 'hidden';
	return () => {
		document.body.style.overflow = prevOverflow;
	};
});

function handleKeydown(event: KeyboardEvent) {
	if (!open) return;

	if (event.key === 'Escape') {
		event.preventDefault();
		closeDrawer({ restoreFocus: true });
		return;
	}

	if (event.key === 'Tab') {
		const focusables = getDrawerFocusables();
		if (focusables.length === 0) return;

		const first = focusables[0];
		const last = focusables[focusables.length - 1];
		const current = document.activeElement as HTMLElement | null;

		if (event.shiftKey) {
			if (!current || current === first || !focusables.includes(current)) {
				event.preventDefault();
				last.focus();
			}
		} else if (!current || current === last || !focusables.includes(current)) {
			event.preventDefault();
			first.focus();
		}
	}
}

function handleDragEnd(_event: Event, info: PanInfo) {
	if (info.offset.x < -72 || info.velocity.x < -300) {
		closeDrawer({ restoreFocus: true });
	}
}
</script>

<svelte:window onkeydown={handleKeydown} />

<!-- Persistent mobile top bar reused for both closed and open states -->
<div
	class="border-border/70 bg-background/95 fixed inset-x-0 top-0 z-50 flex h-14 items-center justify-between border-b px-4 backdrop-blur-md md:hidden"
>
	<a href="/docs" onclick={() => closeDrawer({ restoreFocus: false })} class="flex items-center gap-2.5">
		<MsLogo />
		<span class="sr-only">Motion Start</span>
		<span class="font-mono text-[10px] leading-tight text-foreground-alt/70">alpha v0.2</span>
	</a>

	<button
		{@attach attachToggle}
		type="button"
		aria-label={open ? 'Close navigation menu' : 'Open navigation menu'}
		aria-expanded={open}
		aria-controls="ms-mobile-nav-drawer"
		onclick={toggleDrawer}
		class="border-border bg-background-secondary hover:border-foreground/40 relative flex size-9 flex-col items-center justify-center gap-[4.5px] rounded-lg border transition-colors focus-visible:ring-2 focus-visible:outline-none"
	>
		<motion.span
			aria-hidden="true"
			class="block h-[1.5px] w-4 rounded-full bg-foreground"
			animate={open ? { y: 6, rotate: 45 } : { y: 0, rotate: 0 }}
			transition={barSpring}
		/>
		<motion.span
			aria-hidden="true"
			class="block h-[1.5px] w-4 rounded-full bg-foreground"
			animate={open ? { opacity: 0, scaleX: 0 } : { opacity: 1, scaleX: 1 }}
			transition={{ duration: 0.14 }}
		/>
		<motion.span
			aria-hidden="true"
			class="block h-[1.5px] w-4 rounded-full bg-foreground"
			animate={open ? { y: -6, rotate: -45 } : { y: 0, rotate: 0 }}
			transition={barSpring}
		/>
	</button>
</div>

<!-- Backdrop & slide-out drawer emerging beneath the top bar from the left -->
<AnimatePresence>
	{#if open}
		<motion.button
			type="button"
			tabindex={-1}
			aria-label="Close navigation menu"
			initial={{ opacity: 0 }}
			animate={{ opacity: 1 }}
			exit={{ opacity: 0 }}
			transition={{ duration: shouldReduceMotion() ? 0.01 : 0.2 }}
			onclick={() => closeDrawer({ restoreFocus: true })}
			class="fixed inset-x-0 top-14 bottom-0 z-40 bg-black/55 backdrop-blur-[2px] md:hidden"
		/>

		<motion.nav
			ref={setDrawerRef}
			id="ms-mobile-nav-drawer"
			tabindex={-1}
			aria-label="Documentation navigation"
			drag="x"
			dragConstraints={{ left: -320, right: 0 }}
			dragElastic={{ left: 0.05, right: 0.1 }}
			dragSnapToOrigin
			onDragEnd={handleDragEnd}
			initial={{ x: '-100%' }}
			animate={{ x: 0 }}
			exit={{ x: '-100%' }}
			transition={drawerSpring}
			class="border-border bg-background-secondary fixed top-14 bottom-0 left-0 z-50 flex w-[min(19rem,82vw)] flex-col overflow-y-auto border-r px-4 pt-5 pb-8 shadow-2xl md:hidden"
		>

			<motion.div
				class="flex flex-1 flex-col gap-5"
				variants={shouldReduceMotion() ? undefined : listVariants}
				initial={shouldReduceMotion() ? false : 'closed'}
				animate="open"
				exit="closed"
			>
				{#each navigation.sections ?? [] as section (section.title)}
					<div>
						{#if section.title}
							<div
								class="mb-1.5 px-2 font-mono text-[0.835rem] font-medium tracking-[-0.01em]"
								style="color: var(--ms-section)"
							>
								{section.title}
							</div>
						{/if}

						<ul class="m-0 flex list-none flex-col gap-0.5 p-0">
							{#each section.items ?? [] as item (item.href ?? item.title)}
								{@const isActive = item.href === page.url.pathname}
								<motion.li variants={shouldReduceMotion() ? undefined : itemVariants}>
									<a
										href={item.href}
										onclick={() => closeDrawer({ restoreFocus: false })}
										aria-current={isActive ? 'page' : undefined}
										class={`relative flex items-center rounded-md px-2 py-1.5 font-mono text-[0.835rem] tracking-[-0.01em] transition-colors ${
											isActive
												? 'font-medium'
												: 'text-foreground-alt hover:text-foreground'
										}`}
										style={isActive ? 'color: var(--ms-active)' : undefined}
									>
										{#if isActive}
											<span
												aria-hidden="true"
												class="absolute top-1.5 bottom-1.5 left-0 w-[2px] rounded-full"
												style="background-color: var(--ms-rail)"
											></span>
										{/if}
										{item.title}
									</a>
								</motion.li>
							{/each}
						</ul>
					</div>
				{/each}
			</motion.div>
		</motion.nav>
	{/if}
</AnimatePresence>
