import { SPEC } from '$lib/gauge/platforms';
import { tierOf } from '$lib/gauge/tiers';
import { cell, findPosts } from '$lib/server/posts';
import type { RequestHandler } from './$types';

const HEAD = ['Account', 'Platform', 'Published', 'Format', 'Caption', 'Link', 'Views', 'Reach', 'Likes', 'Comments', 'Shares', 'Saves', 'Clicks', 'Interactions', 'Times typical', 'Score', 'Tier'];

export const GET: RequestHandler = ({ url }) => {
	const lines = findPosts(url).rows.map(({ post: p, score: s, account: a }) => [
		a.name, SPEC[a.platform].name, new Date(p.publishedAt).toISOString().slice(0, 16).replace('T', ' '), p.format, p.caption, p.url, p.views, p.reach, p.likes, p.comments, p.shares, p.saves, p.clicks,
		s.interactions, Number(s.lift.toFixed(2)), s.score === null ? null : Math.round(s.score), s.score === null ? 'Settling' : tierOf(s.score).name
	].map(cell).join(','));
	// The mark at the start tells Excel the file is UTF-8, which keeps accents and emoji intact.
	return new Response('\uFEFF' + [HEAD.join(','), ...lines].join('\r\n'), {
		headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="engaugement-posts.csv"', 'cache-control': 'no-store' }
	});
};
