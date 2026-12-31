import { error } from '@sveltejs/kit';
import { SPEC } from '$lib/gauge/platforms';
import { analyse, periodOf } from '$lib/server/analysis';
import { itemOf, joinPosts } from '$lib/server/view';
import { accountRow } from '$lib/server/db';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, url }) => {
	const days = periodOf(url), an = analyse(days);
	const a = an.accounts.find((x) => x.id === params.id);
	if (!a) error(404, 'That account is not here. It may have been removed.');
	const { posts: _, residuals: __, ...gauge } = an.gauges.get(a.id)!, spec = SPEC[a.platform];
	const joined = joinPosts(an, [a], days);
	const best = joined.filter((p) => p.score.score !== null).sort((x, y) => y.score.score! - x.score.score!);
	const row = accountRow(a.id);
	return {
		account: { id: a.id, name: a.name, handle: a.handle, url: a.url, platform: spec.name, followers: a.followers, isMine: a.isMine, cohort: a.cohort, word: spec.words.followers, source: a.source, syncedAt: row?.synced_at ?? null, syncError: row?.sync_error ?? null },
		gauge, change: an.change.get(a.id) ?? null, snapshots: a.snapshots.map((s) => ({ at: s.at, value: s.followers })), basis: spec.rate.basis,
		peers: gauge.peers.slice(0, 6).map((p) => ({ id: p.id, name: an.accounts.find((x) => x.id === p.id)!.name, weight: p.weight })),
		dots: joined.map((j) => ({ id: j.post.id, at: j.post.publishedAt, lift: j.score.lift, score: j.score.score, caption: j.post.caption, interactions: j.score.interactions, format: j.post.format })),
		hasViews: a.posts.some((p) => p.views !== null),
		top: best.slice(0, 5).map(itemOf), low: best.length > 9 ? best.slice(-5).reverse().map(itemOf) : [], zone: Intl.DateTimeFormat().resolvedOptions().timeZone
	};
};
