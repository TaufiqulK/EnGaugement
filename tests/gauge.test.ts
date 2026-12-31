import { test } from 'vitest';
import assert from 'node:assert/strict';
import { gaugeAll, isRealChange, previousScores, relative, maturity, sizeWeight, targetPace, whatChanged, WEIGHTS } from '../src/lib/gauge/gauge.ts';
import { benjaminiHochberg, mannKendall, phi, theilSen, winRate, rng, gauss } from '../src/lib/gauge/stats.ts';
import { SPEC, priorAt } from '../src/lib/gauge/platforms.ts';
import { sampleAccounts } from '../src/lib/gauge/sample.ts';
import { takeaway } from '../src/lib/gauge/takeaway.ts';
import { tierOf } from '../src/lib/gauge/tiers.ts';
import type { Account, Post } from '../src/lib/gauge/types.ts';

const NOW = Date.UTC(2027, 0, 1, 12), DAY = 864e5;
const near = (a: number, b: number, e = 0.01) => assert.ok(Math.abs(a - b) < e, `${a} is not near ${b}`);

/** An account whose posts earn exactly `mult` times the published expectation for its size. */
function make(id: string, followers: number, mult: number, o: { n?: number; trend?: number; cohort?: string; views?: number | null } = {}): Account {
	const r = rng(id), n = o.n ?? 40;
	const posts: Post[] = Array.from({ length: n }, (_, i) => {
		const age = 88 - (i * 80) / n;
		const e = followers * Math.exp(priorAt(SPEC.instagram.rate, followers)) * mult * Math.exp(gauss(r) * 0.4 - (o.trend ?? 0) * (age / 90));
		const v = o.views === null ? null : Math.round(followers * (o.views ?? 0.15));
		return { id: `${id}${i}`, accountId: id, url: null, caption: '', format: 'Photo', publishedAt: NOW - age * DAY, views: v, reach: null,
			likes: Math.round(e * 0.975), comments: Math.round(e * 0.025), shares: null, saves: null, clicks: null };
	});
	return { id, platform: 'instagram', handle: id, name: id, url: null, followers, isMine: false, cohort: o.cohort ?? 'c', source: 'csv', posts, snapshots: [] };
}
const run = (...a: Account[]) => gaugeAll(a, { days: 90, now: NOW });
const pillar = (g: ReturnType<typeof run>[number], k: string) => g.pillars.find((p) => p.key === k)!;

test('statistics match known values', () => {
	near(phi(1.96), 0.975, 1e-3); near(phi(0), 0.5, 1e-6);
	assert.equal(theilSen([0, 1, 2, 3, 4], [0, 2, 4, 6, 500]), 2); // one wild point does not bend it
	assert.ok(mannKendall([1, 2, 3, 4, 5, 6, 7, 8]) < 0.01);
	assert.ok(mannKendall([3, 1, 4, 1, 5, 2, 3, 2]) > 0.5);
	assert.equal(winRate([1, 2], [0, 0]), 1); assert.equal(winRate([1], [1]), 0.5);
	const q = benjaminiHochberg([0.01, 0.04, 0.03]);
	near(q[0], 0.03, 1e-9); near(q[1], 0.04, 1e-9); near(q[2], 0.04, 1e-9);
	near(Object.values(WEIGHTS).reduce((a, b) => a + b), 1, 1e-9);
});

test('a small account beating its size outscores a giant that is coasting', () => {
	const [small, giant] = run(make('small', 20_000, 2), make('giant', 20_000_000, 0.5));
	assert.ok(giant.posts[0].interactions > small.posts[0].interactions, 'the giant has more raw interactions');
	assert.ok(small.score! > giant.score! + 15, `${small.score} vs ${giant.score}`);
	assert.ok(winRate(small.residuals, giant.residuals) > 0.9);
});

test('size alone earns nothing: equal multiples give similar resonance', () => {
	const [a, b] = run(make('a', 5_000, 1), make('b', 5_000_000, 1));
	near(pillar(a, 'resonance').score, 50, 8); near(pillar(b, 'resonance').score, 50, 8);
});

test('peers move the baseline, close peers move it more, and none are borrowed across cohorts', () => {
	const alone = pillar(run(make('me', 50_000, 1))[0], 'resonance').score;
	const strong = pillar(run(make('me', 50_000, 1), ...[1, 2, 3].map((i) => make('p' + i, 60_000, 3)))[0], 'resonance').score;
	const far = pillar(run(make('me', 50_000, 1), ...[1, 2, 3].map((i) => make('p' + i, 60_000_000, 3)))[0], 'resonance').score;
	const other = pillar(run(make('me', 50_000, 1), ...[1, 2, 3].map((i) => make('p' + i, 60_000, 3, { cohort: 'x' })))[0], 'resonance').score;
	assert.ok(strong < alone - 12); assert.ok(far > strong + 5); assert.equal(other, alone);
	assert.ok(sizeWeight(1e4, 1e4) > sizeWeight(1e4, 1e6));
	const base = SPEC.instagram.rate;
	assert.ok(relative(base, [{ value: 0, weight: 1 }]).se < relative(base, []).se);
});

test('momentum reads a real trend and ignores noise', () => {
	assert.ok(pillar(run(make('up', 50_000, 1, { trend: 1 }))[0], 'momentum').score > 80);
	assert.ok(pillar(run(make('dn', 50_000, 1, { trend: -1 }))[0], 'momentum').score < 20);
});

test('hourly posters are not misread: no stretched trend, no penalty for sleeping', () => {
	const a = make('busy', 1_000_000, 1);
	const r = rng('busy2');
	a.posts = Array.from({ length: 200 }, (_, i) => ({ ...a.posts[0], id: 'b' + i, publishedAt: NOW - 2 * DAY - Math.floor(i / 20) * DAY - (i % 20) * 36e5 * 0.7,
		likes: Math.round(1000 * Math.exp(gauss(r) * 0.4 - (Math.floor(i / 20) / 10) * 0.3)) }));
	const g = run(a)[0], change = parseFloat(pillar(g, 'momentum').actual.replace('−', '-'));
	assert.ok(Math.abs(change) < 80, `${change}% is stretched past the data`);
	assert.ok(pillar(g, 'rhythm').score > 75, String(pillar(g, 'rhythm').score));
});

test('missing data is reported, not treated as zero', () => {
	const g = run(make('nv', 50_000, 1, { views: null }))[0];
	assert.deepEqual(g.missing, ['reach']); assert.ok(g.score! > 30 && g.score! < 70);
	const few = run(make('few', 50_000, 1, { n: 3 }))[0];
	assert.equal(few.score, null); assert.equal(few.confidence, 'None');
	assert.equal(run({ ...make('none', 1000, 1), posts: [] })[0].score, null);
});

test('zero followers and zero interactions never produce NaN', () => {
	const a = make('z', 0, 0); const g = run(a)[0];
	assert.ok(Number.isFinite(g.score!)); for (const p of g.pillars) assert.ok(Number.isFinite(p.z), p.key);
});

test('fresh posts wait before being judged', () => {
	const a = make('fresh', 50_000, 1);
	a.posts.push({ ...a.posts[0], id: 'new', publishedAt: NOW - 2 * 36e5 });
	assert.equal(run(a)[0].posts.find((p) => p.id === 'new')!.score, null);
	near(maturity(7, 7), 0.5, 1e-9);
});

test('a standout post scores high, a dud scores low', () => {
	const a = make('v', 50_000, 1);
	const base = a.posts[20];
	a.posts.push({ ...base, id: 'hit', likes: base.likes! * 8, comments: 90, views: base.views! * 6 }, { ...base, id: 'dud', likes: 4, comments: 0, views: 300 });
	const s = Object.fromEntries(run(a)[0].posts.map((p) => [p.id, p.score!]));
	assert.ok(s.hit > 85, String(s.hit)); assert.ok(s.dud < 20, String(s.dud));
});

test('scores are deterministic, bounded and spread over the tiers on sample data', () => {
	const accounts = sampleAccounts(NOW);
	const t = performance.now();
	const a = run(...accounts), ms = performance.now() - t;
	assert.deepEqual(a, run(...accounts));
	for (const g of a) {
		const acc = accounts.find((x) => x.id === g.accountId)!;
		console.log(acc.name.padEnd(11), acc.platform.padEnd(10), g.score!.toFixed(0), `[${g.lo.toFixed(0)}-${g.hi.toFixed(0)}]`, tierOf(g.score!).name.padEnd(10), g.confidence.padEnd(9), g.pillars.map((p) => `${p.key.slice(0, 4)} ${p.score.toFixed(0)}`).join(' '), `n=${g.settledPosts}`);
		assert.ok(g.score! >= 0 && g.score! <= 100 && g.lo <= g.score! && g.hi >= g.score!);
	}
	console.log(`${accounts.reduce((s, x) => s + x.posts.length, 0)} posts in ${ms.toFixed(0)}ms`);
	assert.ok(new Set(a.map((g) => tierOf(g.score!).name)).size >= 3);
	for (const g of a) for (const i of g.insights) assert.ok(i.stat && i.action && !/NaN|undefined/.test(JSON.stringify(i)), JSON.stringify(i));
});

test('the previous period is scored on its own posts, and only when history reaches it', () => {
	const now = make('p', 50_000, 1.8), early = make('p', 50_000, 0.6);
	const both = { ...now, posts: [...early.posts.map((p) => ({ ...p, id: 'e' + p.id, publishedAt: p.publishedAt - 90 * DAY })), ...now.posts].sort((x, y) => x.publishedAt - y.publishedAt) };
	const was = previousScores([both], { days: 90, now: NOW }).get('p')!.score;
	assert.ok(run(both)[0].score! - was > 15, `${was} to ${run(both)[0].score}`);
	assert.equal(previousScores([now], { days: 90, now: NOW }).size, 0);
	// Looking back must agree with having scored it at the time.
	const then = gaugeAll([{ ...both, posts: both.posts.filter((p) => p.publishedAt <= NOW - 90 * DAY) }], { days: 90, now: NOW - 90 * DAY, asOf: NOW })[0].score!;
	near(was, then, 1e-9);
});

test('the weekly plan uses different days, sensible formats and a reachable pace', () => {
	assert.equal(targetPace(1, 4), 2); assert.equal(targetPace(6, 4), 6); assert.equal(targetPace(163, 5), 7); assert.equal(targetPace(0.1, 4), 1);
	const accounts = sampleAccounts(NOW);
	for (const g of run(...accounts)) {
		if (!g.plan) continue;
		const { slots, perWeek } = g.plan, used = new Set(g.posts.length ? accounts.find((a) => a.id === g.accountId)!.posts.map((p) => p.format) : []);
		assert.ok(slots.length >= 1 && slots.length <= perWeek);
		assert.equal(new Set(slots.map((s) => s.day)).size, slots.length);
		for (const s of slots) assert.ok(used.has(s.format), s.format);
	}
	assert.equal(run(make('tiny', 5000, 1, { n: 6 }))[0].plan, null);
});

test('an account that never changes is rarely called up or down, and a real jump is noticed', () => {
	const rate = (jump: number) => {
		const accounts = Array.from({ length: 80 }, (_, i) => {
			const old = make(`s${i}-${jump}-old`, 40_000, 1), now = make(`s${i}-${jump}`, 40_000, jump);
			return { ...now, cohort: now.id, posts: [...old.posts.map((p) => ({ ...p, publishedAt: p.publishedAt - 90 * DAY })), ...now.posts].sort((x, y) => x.publishedAt - y.publishedAt) };
		});
		const was = previousScores(accounts, { days: 90, now: NOW });
		return run(...accounts).filter((g) => isRealChange({ score: g.score!, noise: g.noise }, was.get(g.accountId)!)).length / accounts.length;
	};
	const still = rate(1), jumped = rate(2.2);
	assert.ok(still < 0.2, `${still} false alarms`); assert.ok(jumped > 0.8, `${jumped} noticed`);
});

test('a drop is explained by what the account stopped doing, and only when something changed', () => {
	const rows = (plan: (i: number) => [string, number] | null) => Array.from({ length: 40 }, (_, i) => { const p = plan(i); return p && { post: { ...make('w', 1000, 1, { n: 1 }).posts[0], format: p[0], publishedAt: NOW - (80 - i * 2) * DAY }, rate: p[1] }; }).filter((x) => x !== null);
	assert.match(whatChanged(rows((i) => (i < 20 && i % 2 ? ['Reel', -4] : ['Photo', -5])))!.fact, /Reel posts.*50% of your posts to none/);
	assert.match(whatChanged(rows((i) => (i < 20 || i % 3 === 0 ? ['Photo', -5] : null)))!.fact, /posted less/);
	assert.equal(whatChanged(rows((i) => (i % 2 ? ['Reel', -4] : ['Photo', -5]))), null);
	// Dropping a format that did badly is not the reason for a fall.
	assert.equal(whatChanged(rows((i) => (i < 20 && i % 2 ? ['Text', -7] : ['Photo', -5]))), null);
});

test('each post gets one lesson that matches its score', () => {
	const part = (key: 'pull' | 'grip' | 'depth' | 'peers', score: number) => ({ key, score, z: 0 });
	assert.equal(takeaway({ score: 90, lift: 4, parts: [part('pull', 95), part('grip', 60)] }, 'Reel')!.tone, 'good');
	const bad = takeaway({ score: 20, lift: 0.3, parts: [part('pull', 50), part('grip', 5)] }, 'Reel')!;
	assert.equal(bad.tone, 'act'); assert.match(bad.title, /scrolled past/);
	assert.match(takeaway({ score: 52, lift: 1, parts: [part('pull', 55), part('peers', 50)] }, 'Reel')!.action, /Nothing to fix/);
	assert.equal(takeaway({ score: null, lift: 1, parts: [] }, 'Reel'), null);
});

test('a new post that is taking off goes to the top, and an ordinary new post does not', () => {
	const a = make('rise', 50_000, 1), typical = a.posts[20];
	const fresh = (mult: number) => ({ ...a, posts: [...a.posts, { ...typical, id: 'new', caption: 'Look at this', publishedAt: NOW - 3 * 36e5, likes: typical.likes! * mult }] });
	const [top] = run(fresh(4))[0].insights;
	assert.equal(top.urgent, true); assert.match(top.body, /Look at this/);
	assert.ok(!run(fresh(0.3))[0].insights.some((i) => i.urgent));
	assert.ok(!run({ ...a, posts: [...a.posts, { ...typical, id: 'old', publishedAt: NOW - 20 * DAY, likes: typical.likes! * 9 }] })[0].insights.some((i) => i.urgent));
});
