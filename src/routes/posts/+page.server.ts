import { SPEC } from '$lib/gauge/platforms';
import { TIERS, tierOf } from '$lib/gauge/tiers';
import { analyse, periodOf } from '$lib/server/analysis';
import { joinPosts } from '$lib/server/view';
import type { PageServerLoad } from './$types';

const SIZE = 40;
export const load: PageServerLoad = ({ url }) => {
	const days = periodOf(url), an = analyse(days), get = (k: string) => url.searchParams.get(k) ?? '';
	const f = { q: get('q').slice(0, 100), account: get('account'), tier: get('tier'), sort: get('sort') || 'new' };
	const chosen = an.accounts.filter((a) => (f.account === 'all' ? true : f.account ? a.id === f.account : a.isMine));
	let rows = joinPosts(an, chosen, days);
	if (f.q) { const s = f.q.toLowerCase(); rows = rows.filter((r) => r.post.caption.toLowerCase().includes(s)); }
	if (f.tier) rows = rows.filter((r) => r.score.score !== null && tierOf(r.score.score).name === f.tier);
	const key: Record<string, (r: (typeof rows)[number]) => number> = {
		score: (r) => r.score.score ?? -1, low: (r) => -(r.score.score ?? 999), views: (r) => r.post.views ?? -1, interactions: (r) => r.score.interactions
	};
	if (key[f.sort]) rows.sort((a, b) => key[f.sort](b) - key[f.sort](a));
	const pages = Math.max(1, Math.ceil(rows.length / SIZE)), page = Math.min(pages, Math.max(1, Number(get('page')) || 1));
	return {
		filter: f, total: rows.length, page, pages, tiers: TIERS.map((t) => t.name),
		accounts: an.accounts.map((a) => ({ id: a.id, label: `${a.name}, ${SPEC[a.platform].name}`, mine: a.isMine })),
		rows: rows.slice((page - 1) * SIZE, page * SIZE).map(({ post: p, score: s, account: a }) => ({
			id: p.id, caption: p.caption, format: p.format, at: p.publishedAt, account: a.name, platform: SPEC[a.platform].name, views: p.views, interactions: s.interactions, lift: s.lift, score: s.score
		}))
	};
};
