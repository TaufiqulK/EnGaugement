import { SPEC } from '$lib/gauge/platforms';
import type { Account, Gauge, Post, PostScore } from '$lib/gauge/types';
import { tierOf } from '$lib/gauge/tiers';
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

const list = (xs: string[]) => new Intl.ListFormat('en').format(xs);
const RANK = { act: 0, good: 1, watch: 2 };

/** The whole situation in one plain sentence: what is working, and what needs attention. */
export function headlineFor({ accounts, gauges }: Analysis): string {
	const mine = accounts.filter((a) => a.isMine && gauges.get(a.id)!.score !== null).sort((a, b) => gauges.get(b.id)!.score! - gauges.get(a.id)!.score!);
	if (!mine.length) return 'Collecting enough posts for a first score';
	const sameName = new Set(mine.map((a) => a.name)).size === 1;
	const labels = (names: string[]) => list(mine.filter((a) => names.includes(tierOf(gauges.get(a.id)!.score!).name)).map((a) => (sameName ? SPEC[a.platform].name : `${a.name} on ${SPEC[a.platform].name}`)));
	const many = (s: string) => / and |, /.test(s);
	const well = labels(['Iconic', 'Thriving', 'Strong']), poor = labels(['Quiet', 'Flatlining']);
	return [well && `${well} ${many(well) ? 'are' : 'is'} doing well.`, poor && `${poor} ${many(poor) ? 'need' : 'needs'} attention.`].filter(Boolean).join(' ') || 'Everything is about normal for its size.';
}

/** The most important advice first, one per account before any account gets a second. */
export function adviceFor({ accounts, gauges }: Analysis, count: number) {
	const all = accounts.filter((a) => a.isMine).flatMap((a) => gauges.get(a.id)!.insights.map((i) => ({ ...i, id: a.id, where: `${a.name} on ${SPEC[a.platform].name}` })))
		.sort((a, b) => RANK[a.tone] - RANK[b.tone] || b.weight - a.weight);
	const seen = new Set<string>(), first = all.filter((i) => !seen.has(i.id) && seen.add(i.id));
	return [...first, ...all.filter((i) => !first.includes(i))].slice(0, count).sort((a, b) => RANK[a.tone] - RANK[b.tone]);
}
