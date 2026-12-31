import { SPEC } from '$lib/gauge/platforms';
import { analyse, PERIODS, periodOf } from '$lib/server/analysis';
import { hasSample } from '$lib/server/db';
import { DEMO } from '$lib/server/mode';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ url }) => {
	const days = periodOf(url), { accounts, gauges } = analyse(days);
	return {
		days, periods: PERIODS, q: days === 90 ? '' : `?days=${days}`, any: accounts.length > 0, sample: hasSample(), demo: DEMO,
		mine: accounts.filter((a) => a.isMine).map((a) => ({ id: a.id, name: a.name, platform: SPEC[a.platform].name, score: gauges.get(a.id)!.score }))
	};
};
