import { SPEC } from '$lib/gauge/platforms';
import { winRate } from '$lib/gauge/stats';
import { analyse, periodOf } from '$lib/server/analysis';
import { dotOf } from '$lib/server/view';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => {
	const { accounts, gauges } = analyse(periodOf(url));
	const usable = accounts.filter((a) => gauges.get(a.id)!.score !== null);
	const others = (id: string, platform: string) => usable.filter((x) => x.id !== id && x.platform === platform);
	const a = usable.find((x) => x.id === url.searchParams.get('a')) ?? usable.find((x) => x.isMine && others(x.id, x.platform).length) ?? usable[0];
	const options = a ? others(a.id, a.platform).sort((x, y) => +(y.cohort === a.cohort) - +(x.cohort === a.cohort) || y.followers - x.followers) : [];
	const b = options.find((x) => x.id === url.searchParams.get('b')) ?? options[0];
	const side = (x: typeof a) => {
		const g = gauges.get(x.id)!, s = SPEC[x.platform];
		const month = g.months.length > 1 ? g.months[g.months.length - 2] : g.months[0];
		return { id: x.id, name: x.name, followers: x.followers, word: s.words.followers, score: g.score!, lo: g.lo, hi: g.hi, rate: g.rate, expected: g.expectedRate, ppw: g.postsPerWeek, growth: g.growth30,
			interactions: month?.interactions ?? 0, views: month?.views || null, pillars: g.pillars.map((p) => ({ key: p.key, score: p.score })) };
	};
	return {
		a: a ? side(a) : null, b: b ? side(b) : null, platform: a ? SPEC[a.platform].name : '', win: a && b ? winRate(gauges.get(a.id)!.residuals, gauges.get(b.id)!.residuals) : 0,
		mine: usable.map((x) => ({ id: x.id, label: `${x.name}, ${SPEC[x.platform].name}` })), options: options.map((x) => ({ id: x.id, label: x.name })),
		dots: usable.map((x) => dotOf(x, gauges.get(x.id)!))
	};
};
