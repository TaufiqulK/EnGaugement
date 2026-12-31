import { SPEC } from '$lib/gauge/platforms';
import { TIERS } from '$lib/gauge/tiers';
import { findPosts } from '$lib/server/posts';
import type { PageServerLoad } from './$types';

const SIZE = 40;
export const load: PageServerLoad = ({ url }) => {
	const { an, filter, rows } = findPosts(url);
	const pages = Math.max(1, Math.ceil(rows.length / SIZE)), page = Math.min(pages, Math.max(1, Math.floor(Number(url.searchParams.get('page'))) || 1));
	return {
		filter, total: rows.length, page, pages, tiers: TIERS.map((t) => t.name),
		accounts: an.accounts.map((a) => ({ id: a.id, label: `${a.name}, ${SPEC[a.platform].name}`, mine: a.isMine })),
		rows: rows.slice((page - 1) * SIZE, page * SIZE).map(({ post: p, score: s, account: a }) => ({
			id: p.id, caption: p.caption, format: p.format, at: p.publishedAt, account: a.name, platform: SPEC[a.platform].name, views: p.views, interactions: s.interactions, lift: s.lift, score: s.score
		}))
	};
};
