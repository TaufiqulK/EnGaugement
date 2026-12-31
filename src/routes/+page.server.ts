import { SPEC } from '$lib/gauge/platforms';
import { tierOf } from '$lib/gauge/tiers';
import { analyse, periodOf } from '$lib/server/analysis';
import { dotOf, itemOf, joinPosts } from '$lib/server/view';
import type { PageServerLoad } from './$types';

const list = (xs: string[]) => new Intl.ListFormat('en').format(xs);

export const load: PageServerLoad = ({ url }) => {
	const days = periodOf(url), an = analyse(days), { accounts, gauges } = an;
	const mine = accounts.filter((a) => a.isMine);
	const cards = mine.map((a) => {
		const g = gauges.get(a.id)!;
		return { id: a.id, name: a.name, platform: SPEC[a.platform].name, word: SPEC[a.platform].words.followers, followers: a.followers, growth: g.growth30, score: g.score, lo: g.lo, hi: g.hi, weeks: g.weeks.map((w) => w.interactions) };
	}).sort((a, b) => (b.score ?? -1) - (a.score ?? -1));

	const scored = cards.filter((c) => c.score !== null);
	// Plain sentence first: what needs attention, or that nothing does.
	const sameName = new Set(mine.map((a) => a.name)).size === 1;
	const label = (c: (typeof cards)[number]) => (sameName ? c.platform : `${c.name} on ${c.platform}`);
	const well = scored.filter((c) => Math.round(c.score!) >= 56), poor = scored.filter((c) => Math.round(c.score!) < 42);
	const good = well.length ? `${list(well.map(label))} ${well.length > 1 ? 'are' : 'is'} doing well.` : '';
	const bad = poor.length ? `${list(poor.map(label))} ${poor.length > 1 ? 'need' : 'needs'} attention.` : '';
	const headline = !scored.length ? 'Collecting enough posts for a first score' : [good, bad].filter(Boolean).join(' ') || 'Everything is about normal for its size.';

	const months = new Map<number, { start: number; posts: number; views: number; interactions: number }>();
	for (const a of mine) for (const m of gauges.get(a.id)!.months) {
		const t = months.get(m.start) ?? { start: m.start, posts: 0, views: 0, interactions: 0 };
		months.set(m.start, { start: m.start, posts: t.posts + m.posts, views: t.views + m.views, interactions: t.interactions + m.interactions });
	}
	const rank = { act: 0, good: 1, watch: 2 };
	const advice = mine.flatMap((a) => gauges.get(a.id)!.insights.map((i) => ({ ...i, id: a.id, where: `${a.name} on ${SPEC[a.platform].name}` })))
		.sort((a, b) => rank[a.tone] - rank[b.tone] || b.weight - a.weight);
	// One per account first, so a single troubled account does not fill the list.
	const seen = new Set<string>();
	const first = advice.filter((i) => !seen.has(i.id) && seen.add(i.id));

	const posts = joinPosts(an, mine, days).filter((p) => p.score.score !== null).sort((a, b) => b.score.score! - a.score.score!);
	return {
		cards, headline, months: [...months.values()].sort((a, b) => a.start - b.start), advice: [...first, ...advice.filter((i) => !first.includes(i))].slice(0, 4),
		dots: accounts.filter((a) => gauges.get(a.id)!.score !== null).map((a) => dotOf(a, gauges.get(a.id)!)),
		top: posts.slice(0, 5).map(itemOf), low: posts.length > 9 ? posts.slice(-5).reverse().map(itemOf) : []
	};
};
