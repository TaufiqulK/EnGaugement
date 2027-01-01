import { SPEC } from '$lib/gauge/platforms';
import { POSTABLE } from '$lib/post/rules';
import { hasSample } from '$lib/server/db';
import { DEMO } from '$lib/server/mode';
import { fixFor, recent, targets, type Target } from '$lib/server/outbox';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	const real = targets(), trying = !real.length && (DEMO || hasSample());
	const pretend = (): Target[] => POSTABLE.map((p) => ({ id: `try-${p}`, platform: p, platformName: SPEC[p].name, name: 'Hearthstep', ready: true, limits: {}, fix: fixFor(p) }));
	return {
		trying, targets: trying ? pretend() : real, recent: recent(),
		missing: POSTABLE.filter((p) => !real.some((t) => t.platform === p)).map((p) => ({ id: p, name: SPEC[p].name, fix: fixFor(p) }))
	};
};
