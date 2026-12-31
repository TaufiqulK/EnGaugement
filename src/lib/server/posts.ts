import { tierOf } from '$lib/gauge/tiers';
import { analyse, periodOf } from './analysis';
import { joinPosts, type Joined } from './view';

/** The post list and its CSV download share these filters, so the file always matches the page. */
export function findPosts(url: URL) {
	const days = periodOf(url), an = analyse(days), get = (k: string) => url.searchParams.get(k) ?? '';
	const filter = { q: get('q').slice(0, 100), account: get('account'), tier: get('tier'), sort: get('sort') || 'new' };
	const chosen = an.accounts.filter((a) => (filter.account === 'all' ? true : filter.account ? a.id === filter.account : a.isMine));
	let rows = joinPosts(an, chosen, days);
	if (filter.q) { const s = filter.q.toLowerCase(); rows = rows.filter((r) => r.post.caption.toLowerCase().includes(s)); }
	if (filter.tier) rows = rows.filter((r) => r.score.score !== null && tierOf(r.score.score).name === filter.tier);
	const key: Record<string, (r: Joined) => number> = {
		score: (r) => r.score.score ?? -1, low: (r) => -(r.score.score ?? 999), views: (r) => r.post.views ?? -1, interactions: (r) => r.score.interactions
	};
	if (Object.hasOwn(key, filter.sort)) rows.sort((a, b) => key[filter.sort](b) - key[filter.sort](a));
	return { an, filter, rows };
}

/** One CSV cell. Captions come from strangers, so anything a spreadsheet would run as a formula is defused. */
export function cell(v: string | number | null): string {
	if (v === null) return '';
	if (typeof v === 'number') return String(v);
	const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
	return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
