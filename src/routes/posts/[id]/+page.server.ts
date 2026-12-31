import { error } from '@sveltejs/kit';
import { SPEC } from '$lib/gauge/platforms';
import { median } from '$lib/gauge/stats';
import type { Field } from '$lib/gauge/types';
import { analyse, periodOf } from '$lib/server/analysis';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, url }) => {
	const an = analyse(periodOf(url));
	const account = an.accounts.find((a) => a.posts.some((p) => p.id === params.id));
	if (!account) error(404, 'That post is not here. It may have been removed with its account.');
	const post = account.posts.find((p) => p.id === params.id)!, spec = SPEC[account.platform], w = spec.words;
	const scores = an.gauges.get(account.id)!.posts, score = scores.find((s) => s.id === post.id)!;
	const all = scores.map((s) => s.score).filter((s): s is number => s !== null).sort((a, b) => a - b);
	const LABEL: Record<Field, string> = { views: w.views, reach: 'people reached', likes: w.likes, comments: w.comments, shares: w.shares, saves: w.saves, clicks: 'clicks' };
	// The same recent, settled posts the score is measured against.
	const recent = new Set(scores.filter((s) => s.maturity >= 0.4).slice(-120).map((s) => s.id));
	const ref = account.posts.filter((p) => recent.has(p.id)), same = ref.filter((p) => p.format === post.format);
	const base = same.length >= 8 ? same : ref.length ? ref : account.posts;
	const numbers = (Object.keys(LABEL) as Field[]).filter((f) => post[f] !== null).map((f) => ({ label: LABEL[f], value: post[f]!, typical: median(base.filter((p) => p[f] !== null).map((p) => p[f]!)) || 0 }));
	return { post, score, numbers, compared: same.length >= 8 ? post.format.toLowerCase() : 'post', account: { id: account.id, name: account.name, platform: spec.name, isMine: account.isMine }, all, beats: score.score === null ? null : all.filter((s) => s < score.score!).length };
};
