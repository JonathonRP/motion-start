/// <reference types="vite/client" />
/// <reference types="svelte" />
import { svelteDevtools } from '@sveltejs/vite-devtools-svelte';
import adapter from '@sveltejs/adapter-auto';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import devtoolsJson from 'vite-plugin-devtools-json';
import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
// Cypress 13's bundled Chromium predates Promise.withResolvers used by @vitejs/devtools,
// and interactive DevTools overlays shouldn't run inside automated E2E/CI sessions.
const enableDevtools = !process.env.CI && !process.env.CYPRESS;

export default defineConfig({
	plugins: [
		...(enableDevtools ? [svelteDevtools()] : []),
		tailwindcss(),
		sveltekit({
			// adapter-auto only supports some environments, see https://kit.svelte.dev/docs/adapter-auto for a list.
			// If your environment is not supported, or you settled on a specific environment, switch out the adapter.
			// See https://kit.svelte.dev/docs/adapters for more information about adapters.
			adapter: adapter(),

			// The playground is the library's dev and E2E surface, so it resolves
			// `motion-start` straight to source: edits to the library hot-reload here
			// without a rebuild, and Cypress exercises the code as written rather than
			// the packaged output. (The docs site does the opposite - it consumes the
			// workspace package through its exports map, which is what keeps the
			// published entrypoints honest.)
			//
			// Declaring the alias here rather than in vite.config.ts means SvelteKit
			// generates the matching tsconfig `paths` too, so vite and tsc cannot drift.
			// A few routes import internals that have no public export
			// (`utils/ref.svelte`, `utils/safe-react-types`, `components/Reorder`,
			// `motion/features/viewport/types`, `gestures/pan/PanSession`); the prefix
			// form covers those.
			alias: {
				'motion-start': '../../packages/motion-start/src',
				'motion-start/*': '../../packages/motion-start/src/*'
			}
		}),
		devtoolsJson()
	],
	server: {
		port: 5000,
		strictPort: true,
		host: '127.0.0.1',
		fs: {
			allow: [resolve(__dirname, '../../packages/motion-start'), resolve(__dirname, '../docs')],
		},
		watch: {
			ignored: ['**/node_modules/**', '**/.svelte-kit/**', '**/dist/**'],
		},
	},

	build: {
		watch: {
			exclude: ['**/node_modules/**', '**/.svelte-kit/**', '**/dist/**'],
		},
	},
	...(enableDevtools ? { devtools: { apply: 'serve' as const, clientAuth: true } } : {}),
});
