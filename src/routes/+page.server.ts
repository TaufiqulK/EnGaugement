import { SPEC } from '$lib/gauge/platforms';
import { analyse, periodOf } from '$lib/server/analysis';
import { adviceFor, dotOf, headlineFor, itemOf, joinPosts } from '$lib/server/view';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => {
	const days = periodOf(url), an = analyse(days), { accounts, gauges } = an;
	const mine = accounts.filter((a) => a.isMine);
	const cards = mine.map((a) => {
		const g = gauges.get(a.id)!;
		return { id: a.id, name: a.name, platform: SPEC[a.platform].name, word: SPEC[a.platform].words.followers, followers: a.followers, growth: g.growth30, score: g.score, change: an.change.get(a.id) ?? null, weeks: g.weeks.map((w) => w.interactions) };
	}).sort((a, b) => (b.score ?? -1) - (a.score ?? -1));

	const months = new Map<number, { start: number; posts: number; views: number; interactions: number }>();
	for (const a of mine) for (const m of gauges.get(a.id)!.months) {
		const t = months.get(m.start) ?? { start: m.start, posts: 0, views: 0, interactions: 0 };
		months.set(m.start, { start: m.start, posts: t.posts + m.posts, views: t.views + m.views, interactions: t.interactions + m.interactions });
	}
	const posts = joinPosts(an, mine, days).filter((p) => p.score.score !== null).sort((a, b) => b.score.score! - a.score.score!);
	return {
		rivals: accounts.length - mine.length, cards, headline: headlineFor(an), months: [...months.values()].sort((a, b) => a.start - b.start), advice: adviceFor(an, 4),
		dots: accounts.filter((a) => gauges.get(a.id)!.score !== null).map((a) => dotOf(a, gauges.get(a.id)!)),
		top: posts.slice(0, 5).map(itemOf), low: posts.length > 9 ? posts.slice(-5).reverse().map(itemOf) : []
	};
};
