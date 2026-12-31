import type { ServerInit } from '@sveltejs/kit';
import { DEMO } from '$lib/server/mode';
import { startAutoSync } from '$lib/server/sync';

export const init: ServerInit = () => {
	if (!DEMO) startAutoSync();
};
