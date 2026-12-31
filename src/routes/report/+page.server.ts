import { SPEC } from '$lib/gauge/platforms';
import { analyse, periodOf } from '$lib/server/analysis';
import { adviceFor, headlineFor, itemOf, joinPosts } from '$lib/server/view';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => {
	const days = periodOf(url), an = analyse(days), now = Date.now(), DAY = 864e5;
	const mine = an.accounts.filter((a) => a.isMine);
	const rows = mine.map((a) => {
		const g = an.gauges.get(a.id)!, from = now - days * DAY;
		const sum = (lo: number, hi: number) => {
			let posts = 0, views = 0, interactions = 0;
			for (const p of a.posts) if (p.publishedAt >= lo && p.publishedAt < hi) {
				posts++; views += p.views ?? 0;
				for (const f of SPEC[a.platform].base) interactions += p[f] ?? 0;
			}
			return { posts, views, interactions };
		};
		const rivals = an.accounts.filter((x) => !x.isMine && x.platform === a.platform && x.cohort === a.cohort && an.gauges.get(x.id)!.score !== null);
		return {
			id: a.id, name: a.name, platform: SPEC[a.platform].name, followers: a.followers, word: SPEC[a.platform].words.followers, growth: g.growth30, score: g.score, change: an.change.get(a.id) ?? null, ...sum(from, now),
			rank: g.score === null || !rivals.length ? null : 1 + rivals.filter((x) => an.gauges.get(x.id)!.score! > g.score!).length, field: rivals.length + 1
		};
	}).sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
	const posts = joinPosts(an, mine, days).filter((p) => p.score.score !== null).sort((a, b) => b.score.score! - a.score.score!);
	return {
		names: [...new Set(mine.map((a) => a.name))], from: now - days * DAY, to: now, headline: headlineFor(an), rows, advice: adviceFor(an, 4), top: posts.slice(0, 5).map(itemOf),
		totals: rows.reduce((t, r) => ({ posts: t.posts + r.posts, views: t.views + r.views, interactions: t.interactions + r.interactions, followers: t.followers + r.followers }), { posts: 0, views: 0, interactions: 0, followers: 0 })
	};
};
