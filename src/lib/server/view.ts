import { SPEC } from '$lib/gauge/platforms';
import type { Account, Gauge, Post, PostScore } from '$lib/gauge/types';
import type { Analysis } from './analysis';

export const dotOf = (a: Account, g: Gauge) => ({
	id: a.id, name: a.name, platform: SPEC[a.platform].name, group: SPEC[a.platform].name, cohort: a.cohort, followers: a.followers, score: g.score ?? 0, lo: g.lo, hi: g.hi, mine: a.isMine
});

export interface Joined { post: Post; score: PostScore; account: Account }
/** Posts joined with their scores, newest first, limited to the period. */
export function joinPosts({ gauges }: Analysis, accounts: Account[], days: number): Joined[] {
	const from = Date.now() - days * 864e5, out: Joined[] = [];
	for (const account of accounts) {
		const scores = new Map(gauges.get(account.id)!.posts.map((s) => [s.id, s]));
		for (const post of account.posts) if (post.publishedAt >= from) out.push({ post, score: scores.get(post.id)!, account });
	}
	return out.sort((a, b) => b.post.publishedAt - a.post.publishedAt);
}
export const itemOf = ({ post, score, account }: Joined) => ({
	id: post.id, caption: post.caption, format: post.format, at: post.publishedAt, where: SPEC[account.platform].name, interactions: score.interactions, lift: score.lift, score: score.score
});
