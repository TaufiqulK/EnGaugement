import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [sveltekit()],
	// DEMO keeps the database in memory, so tests never touch real data.
	test: { include: ['tests/**/*.test.ts'], env: { DEMO: '1', DATA_DIR: '.svelte-kit/test-data' } }
});
