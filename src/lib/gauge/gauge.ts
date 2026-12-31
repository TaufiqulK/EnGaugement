import type {
	Account, Counts, Field, FormatRow, Gauge, Insight, Month, Pattern, Pillar, PillarKey, Plan, Post, PostScore, Week, TimeCell
} from './types.ts';
import { SPEC, priorAt, type PlatformSpec, type Prior } from './platforms.ts';
import { benjaminiHochberg, clamp, gauss, mad, mannKendall, mean, median, phi, quantile, rng, theilSen, topShare } from './stats.ts';

const DAY = 864e5;
const MIN_POSTS = 5;
/** Below this maturity a post is "still settling" and is left out of every average. */
const SETTLED = 0.4;
const WEEKS = 26;

export const WEIGHTS: Record<PillarKey, number> = {
	resonance: 0.32, reach: 0.2, momentum: 0.16, depth: 0.14, rhythm: 0.1, consistency: 0.08
};
export const PILLAR_NAMES: Record<PillarKey, string> = {
	resonance: 'Engagement', reach: 'Reach', momentum: 'Trend', depth: 'Conversation', rhythm: 'Posting pace', consistency: 'Consistency'
};
/** Each pillar as the plain question it answers. */
export const PILLAR_QUESTIONS: Record<PillarKey, string> = {
	resonance: 'Do people react?', reach: 'Do people see it?', momentum: 'Is it getting better?', depth: 'Do people comment and share?', rhythm: 'Are you posting enough?', consistency: 'Are good results repeatable?'
};
/** A comment costs a person more than a like. Used only against an account's own history. */
const EFFORT: Partial<Record<Field, number>> = { likes: 1, comments: 4, shares: 5, saves: 4, clicks: 3 };

const toScore = (z: number) => 100 * phi(z);
const clipZ = (z: number) => clamp(z, -2.5, 2.5);
const logit = (p: number) => Math.log(p / (1 - p));
const pct = (x: number) => {
	const v = x * 100;
	return `${v >= 10 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v >= 0.1 ? v.toFixed(2) : v.toFixed(3)}%`;
};

const sumFields = (p: Counts, fields: Field[]): number | null => {
	let total = 0, seen = false;
	for (const f of fields) if (p[f] !== null) (total += p[f]!), (seen = true);
	return seen ? total : null;
};

/** Share of lifetime engagement a post is assumed to have gathered by a given age. */
export const maturity = (ageDays: number, halfLife: number) => (ageDays <= 0 ? 0 : ageDays / (ageDays + halfLife));

export function followersAt(a: Account, at: number): number {
	let best = a.followers, gap = Infinity;
	for (const s of a.snapshots) {
		const d = Math.abs(s.at - at);
		if (d < gap) (gap = d), (best = s.followers);
	}
	return Math.max(1, best);
}

interface Row {
	post: Post; m: number; settled: boolean; inWindow: boolean; followers: number;
	interactions: number | null;
	/** log(interactions / base), log(views / followers), logit(high-effort share) */
	rate: number | null; views: number | null; effort: number | null;
	/** log effort-weighted interactions, using every metric this account exposes */
	weighted: number | null;
	/** rate minus what the published curve expects at this follower count */
	residual: number | null;
}

function toRow(a: Account, spec: PlatformSpec, p: Post, now: number, from: number): Row {
	const m = maturity((now - p.publishedAt) / DAY, spec.halfLife);
	const grow = 1 / Math.max(m, SETTLED);
	const followers = followersAt(a, p.publishedAt);
	const interactions = sumFields(p, spec.base);
	const views = p.views ?? p.reach;
	const base = spec.rateBase === 'followers' ? followers : views !== null ? views * grow : null;
	const rate = interactions !== null && base ? Math.log((interactions * grow + 0.5) / base) : null;
	const effortN = sumFields(p, spec.effort);
	const prior = Math.exp(priorAt(spec.effortShare, followers));
	const share = effortN !== null && interactions !== null ? (effortN + 5 * prior) / (interactions + 5) : null;
	let weighted: number | null = null;
	if (interactions !== null) {
		weighted = 0;
		for (const f in EFFORT) weighted += (p[f as Field] ?? 0) * EFFORT[f as Field]!;
		weighted = Math.log(weighted * grow + 0.5);
	}
	return {
		post: p, m, settled: m >= SETTLED, inWindow: p.publishedAt >= from, followers, interactions, rate, weighted,
		views: views !== null ? Math.log((views * grow + 0.5) / followers) : null,
		effort: share !== null ? logit(clamp(share, 0.002, 0.98)) : null,
		residual: rate !== null ? rate - priorAt(spec.rate, followers) : null
	};
}

interface Measures {
	account: Account; spec: PlatformSpec; rows: Row[]; window: Row[];
	/** Account-level residuals against the prior curve; the unit of peer comparison. */
	rate: number | null; views: number | null; effort: number | null; swing: number | null;
}

const vals = (rows: Row[], k: 'rate' | 'views' | 'effort' | 'weighted' | 'residual') =>
	rows.map((r) => r[k]).filter((v): v is number => v !== null);
const medianOr = (xs: number[]) => (xs.length >= MIN_POSTS ? median(xs) : null);
/** How much a typical post swings around the typical post, on a log scale. */
const SWING: Prior = { points: [[1e4, 0.75]], spread: 0.4, strength: 2, basis: 'guess', source: '' };
const swingOf = (xs: number[]) => Math.log(Math.max(0.12, mad(xs)));

function measure(a: Account, { now, days, asOf = now }: Options): Measures {
	const spec = SPEC[a.platform];
	const rows = a.posts.map((p) => toRow(a, spec, p, asOf, now - days * DAY)).sort((x, y) => x.post.publishedAt - y.post.publishedAt);
	const window = rows.filter((r) => r.settled && r.inWindow);
	const minus = (x: number | null, e: number) => (x === null ? null : x - e);
	const rates = vals(window, 'rate');
	return {
		account: a, spec, rows, window,
		rate: medianOr(vals(window, 'residual')),
		views: minus(medianOr(vals(window, 'views')), priorAt(spec.views, a.followers)),
		effort: minus(medianOr(vals(window, 'effort')), logit(Math.exp(priorAt(spec.effortShare, a.followers)))),
		swing: rates.length >= MIN_POSTS ? swingOf(rates) - priorAt(SWING, a.followers) : null
	};
}

/**
 * The heart of "like for like". A published prior sets the starting expectation; each real
 * peer then pulls it toward what this cohort actually does, weighted by how close the peer
 * is in size. Returns the expectation, the spread, and how sure we are of the expectation.
 */
export function relative(prior: Prior, peers: { value: number; weight: number }[]) {
	const k = prior.strength;
	const W = peers.reduce((s, p) => s + p.weight, 0);
	const offset = peers.reduce((s, p) => s + p.weight * p.value, 0) / (W + k);
	const variance = (k * prior.spread ** 2 + peers.reduce((s, p) => s + p.weight * (p.value - offset) ** 2, 0)) / (W + k);
	const sd = Math.max(0.35, Math.sqrt(variance));
	return { offset, sd, se: sd / Math.sqrt(k + W) };
}

/** Closer in size counts for more: 10x apart is worth about 0.6 of a peer, 100x about 0.13. */
export const sizeWeight = (a: number, b: number) => Math.exp(-(Math.log10((a + 1) / (b + 1)) ** 2) / 2);

interface Options {
	days: number; now: number;
	/** When the numbers were read, if that is later than `now`. Used to look back in time. */
	asOf?: number;
	/** Skip the resampled range, for when only the score is needed. */
	quick?: boolean;
}

export function gaugeAll(accounts: Account[], opts: Options): Gauge[] {
	const all = accounts.map((a) => measure(a, opts));
	return all.map((m) => gaugeOne(m, all, opts));
}

/**
 * Scores for the period just before this one, so a score can be shown as up or down.
 * Accounts whose history does not reach back far enough are left out instead of guessed.
 */
export function previousScores(accounts: Account[], { days, now }: { days: number; now: number }): Map<string, { score: number; noise: number }> {
	const end = now - days * DAY;
	const then = accounts.map((a) => ({ ...a, followers: followersAt(a, end), posts: a.posts.filter((p) => p.publishedAt <= end), snapshots: a.snapshots.filter((s) => s.at <= end) }));
	const reaches = new Set(then.filter((a) => a.posts.some((p) => p.publishedAt <= end - days * DAY * 0.6)).map((a) => a.id));
	return new Map(gaugeAll(then, { days, now: end, asOf: now, quick: true }).filter((g) => g.score !== null && reaches.has(g.accountId)).map((g) => [g.accountId, { score: g.score!, noise: g.noise }]));
}

/**
 * Is a move between two periods more than luck? Tuned by simulating accounts whose quality
 * never changes: roughly one in ten of them still gets called a change.
 */
export const isRealChange = (a: { score: number; noise: number }, b: { score: number; noise: number }) =>
	Math.abs(a.score - b.score) >= Math.max(3, 1.9 * Math.hypot(a.noise, b.noise));

function gaugeOne(M: Measures, all: Measures[], { days, now, quick }: Options): Gauge {
	const { account: a, spec, rows, window } = M;
	const others = all.filter((o) => o !== M && o.account.platform === a.platform && o.account.cohort === a.cohort && o.window.length >= MIN_POSTS);
	const peersFor = (k: 'rate' | 'views' | 'effort' | 'swing') =>
		others.filter((o) => o[k] !== null).map((o) => ({ value: o[k]!, weight: sizeWeight(a.followers, o.account.followers) }));

	const baseRate = relative(spec.rate, peersFor('rate'));
	const pillars: Pillar[] = [];
	const missing: PillarKey[] = [];
	// How each pillar's z changes under resampling, for the confidence range. `unsure` is 1 to
	// include doubt about what is normal, or 0 for the account's own luck of the draw alone.
	const redo: { key: PillarKey; run: (r: () => number, idx: number[], unsure: number) => number }[] = [];
	const add = (key: PillarKey, z: number, actual: string, expected: string, note: string, run?: (r: () => number, idx: number[], unsure: number) => number) => {
		z = clipZ(z);
		pillars.push({ key, z, score: toScore(z), actual, expected, note });
		redo.push({ key, run: run ?? ((r) => z + gauss(r) * 0.3) });
	};

	const enough = window.length >= MIN_POSTS && M.rate !== null;
	const lnExpected = priorAt(spec.rate, a.followers) + baseRate.offset;
	const typicalRate = medianOr(vals(window, 'rate'));
	const baseWord = spec.rateBase === 'followers' ? spec.words.followers : spec.words.views;
	const pick = (key: 'residual' | 'views' | 'effort' | 'rate', idx: number[]) => {
		const xs: number[] = [];
		for (const i of idx) if (window[i][key] !== null) xs.push(window[i][key]!);
		return xs;
	};

	// Cadence. If history was cut off inside the window, only count from the first post we have.
	const inWindow = rows.filter((r) => r.inWindow);
	const spanDays = rows.length && rows[0].inWindow ? Math.max(7, (now - rows[0].post.publishedAt) / DAY) : days;
	const postsPerWeek = (inWindow.length / spanDays) * 7;

	// Follower growth per 30 days, from the snapshots stored on each sync.
	const snaps = a.snapshots.filter((s) => s.at >= now - Math.max(days, 60) * DAY && s.followers > 0);
	const growth30 = snaps.length >= 3 && snaps[snaps.length - 1].at - snaps[0].at >= 13 * DAY
		? Math.exp(theilSen(snaps.map((s) => s.at / DAY), snaps.map((s) => Math.log(s.followers))) * 30) - 1
		: null;

	if (enough) {
		add('resonance', (M.rate! - baseRate.offset) / baseRate.sd, pct(Math.exp(typicalRate!)), pct(Math.exp(lnExpected)),
			`Interactions per post as a share of ${baseWord}, against accounts of similar size.`,
			(r, idx, unsure) => (median(pick('residual', idx)) - baseRate.offset - unsure * gauss(r) * baseRate.se) / baseRate.sd);

		if (M.views !== null) {
			const b = relative(spec.views, peersFor('views'));
			const e = priorAt(spec.views, a.followers);
			add('reach', (M.views - b.offset) / b.sd, pct(Math.exp(M.views + e)), pct(Math.exp(b.offset + e)),
				`${spec.words.views[0].toUpperCase() + spec.words.views.slice(1)} per post as a share of ${spec.words.followers}. Over 100% means posts travel beyond the audience.`,
				(r, idx, unsure) => (median(pick('views', idx)) - e - b.offset - unsure * gauss(r) * b.se) / b.sd);
		} else missing.push('reach');

		if (M.effort !== null) {
			const b = relative(spec.effortShare, peersFor('effort'));
			const e = logit(Math.exp(priorAt(spec.effortShare, a.followers)));
			const inv = (x: number) => 1 / (1 + Math.exp(-x));
			add('depth', (M.effort - b.offset) / b.sd, pct(inv(M.effort + e)), pct(inv(b.offset + e)),
				`Share of interactions that took real effort: ${spec.effort.map((f) => spec.words[f as 'comments']).join(' and ')}.`,
				(r, idx, unsure) => (median(pick('effort', idx)) - e - b.offset - unsure * gauss(r) * b.se) / b.sd);
		} else missing.push('depth');

		const trend = window.filter((r) => r.rate !== null);
		const slope = theilSen(trend.map((r) => r.post.publishedAt / DAY), trend.map((r) => r.rate!));
		// Only claim change over the days we actually have posts for, never beyond them.
		const covered = Math.min(days, (trend[trend.length - 1].post.publishedAt - trend[0].post.publishedAt) / DAY);
		const change = clamp(slope * covered, -3, 3);
		const p = mannKendall(trend.map((r) => r.rate!));
		const zTrend = (change / 0.5) * (1 - p);
		const zGrow = growth30 === null ? null : (growth30 - 0.01) / 0.02;
		const zNow = zGrow === null ? zTrend : 0.65 * clipZ(zTrend) + 0.35 * clipZ(zGrow);
		// Standard error of a fitted change over n evenly spread posts, on the same scale as zTrend.
		const wobble = (mad(trend.map((r) => r.rate!)) * Math.sqrt(12 / trend.length)) / 0.5 * (zGrow === null ? 0.7 : 0.45);
		add('momentum', zNow,
			`${change >= 0 ? '+' : '−'}${pct(Math.abs(Math.exp(change) - 1))}`, 'steady',
			`Trend in engagement per post over ${Math.round(covered)} days. ${p < 0.1 ? 'Unlikely to be chance' : 'Could still be chance, so it counts for less'} (p = ${p.toFixed(2)}).` +
				(growth30 !== null ? ` Followers ${growth30 >= 0 ? '+' : '−'}${pct(Math.abs(growth30))} a month.` : ''),
			(r) => zNow + gauss(r) * wobble);

		const typ = Math.log(postsPerWeek / spec.cadence) / 0.7;
		const times = inWindow.map((r) => r.post.publishedAt);
		let gap = now - times[times.length - 1];
		for (let i = 1; i < times.length; i++) gap = Math.max(gap, times[i] - times[i - 1]);
		gap /= DAY;
		// Posting more than is typical stops helping quickly; long silences cost. A night off is not
		// a silence, so gaps are judged in days even for accounts that post every hour.
		const silence = clamp((gap / Math.max(1, 7 / postsPerWeek) - 4) / 4, 0, 1);
		add('rhythm', Math.min(typ, 0.9) - silence, `${postsPerWeek.toFixed(1)} a week`, `${spec.cadence} a week`,
			`Posting pace and gaps. The longest silence was ${Math.round(gap)} days.`);

		const s = relative(SWING, peersFor('swing'));
		const swing = Math.exp(M.swing! + priorAt(SWING, a.followers));
		add('consistency', -(M.swing! - s.offset) / s.sd, `×${Math.exp(swing).toFixed(1)}`, `×${Math.exp(Math.exp(s.offset + priorAt(SWING, a.followers))).toFixed(1)}`,
			`How far a normal post lands above or below your usual. The top tenth of posts bring ${pct(topShare(window.map((r) => r.interactions ?? 0)))} of interactions.`,
			(_, idx) => -(swingOf(pick('rate', idx)) - priorAt(SWING, a.followers) - s.offset) / s.sd);
	}

	const combine = (zs: { key: PillarKey; z: number }[]) => {
		let w = 0, t = 0;
		for (const { key, z } of zs) (w += WEIGHTS[key]), (t += WEIGHTS[key] * clipZ(z));
		// Averaging pulls everything to the middle, so stretch it back out a little.
		return toScore((t / w) * 1.25);
	};

	let score: number | null = null, lo = 0, hi = 100, noise = 0, confidence: Gauge['confidence'] = 'None';
	if (enough) {
		score = combine(pillars);
		const r = rng(a.id);
		const draw = (n: number, unsure: number) => Array.from({ length: n }, () => {
			const idx = window.map(() => Math.floor(r() * window.length));
			return combine(redo.map(({ key, run }) => ({ key, z: run(r, idx, unsure) })));
		});
		const own = draw(60, 0), middle = mean(own);
		noise = Math.sqrt(mean(own.map((x) => (x - middle) ** 2)));
		const draws = quick ? [score] : draw(120, 1);
		lo = Math.min(score, quantile(draws, 0.1));
		hi = Math.max(score, quantile(draws, 0.9));
		confidence = hi - lo < 20 ? 'Firm' : hi - lo < 34 ? 'Fair' : 'Tentative';
	}

	const posts = scorePosts(rows, baseRate);
	const residualBy = formatAdjusted(rows.filter((r) => r.settled));
	const g: Gauge = {
		accountId: a.id, score, lo, hi, noise, confidence, pillars, missing, settledPosts: window.length,
		peers: others.map((o) => ({ id: o.account.id, weight: sizeWeight(a.followers, o.account.followers) })).sort((x, y) => y.weight - x.weight),
		rate: typicalRate === null ? null : Math.exp(typicalRate), expectedRate: enough ? Math.exp(lnExpected) : null, rateBase: spec.rateBase,
		postsPerWeek, growth30, posts, residuals: vals(window, 'residual'),
		weeks: weeksOf(rows, now), months: monthsOf(rows, now), formats: formatsOf(window, a.id),
		timing: timingOf(residualBy), patterns: patternsOf(residualBy), insights: [], plan: null
	};
	g.insights = insightsOf(g, a, spec, whatChanged(window));
	g.plan = planOf(g, spec);
	return g;
}

/** Posts are judged mostly against the account's own form, partly against its peers. */
function scorePosts(rows: Row[], peer: { offset: number; sd: number }): PostScore[] {
	const ref = rows.filter((r) => r.settled).slice(-120);
	const byFormat = new Map<string, Row[]>();
	for (const r of ref) byFormat.set(r.post.format, [...(byFormat.get(r.post.format) ?? []), r]);
	// Grip is engagement per view when every reference post has views, otherwise raw engagement.
	const useViews = ref.length > 0 && ref.every((r) => r.views !== null);
	const grip = (r: Row) => (r.weighted === null ? null : useViews && r.views !== null ? r.weighted - r.views - Math.log(r.followers) : r.weighted);
	const stats = (rs: Row[]) => {
		const s = (xs: (number | null)[]) => {
			const v = xs.filter((x): x is number => x !== null);
			return v.length >= MIN_POSTS ? { m: median(v), s: Math.max(0.25, mad(v)) } : null;
		};
		return { pull: s(rs.map((r) => r.views)), grip: s(rs.map(grip)), depth: s(rs.map((r) => r.effort)) };
	};
	const overall = stats(ref);
	const perFormat = new Map([...byFormat].filter(([, v]) => v.length >= 8).map(([k, v]) => [k, stats(v)]));
	const typical = median(ref.map((r) => r.interactions ?? 0)) || 1;
	const rates = vals(ref, 'rate');
	const ownSd = rates.length >= MIN_POSTS ? mad(rates) : 0.75;

	return rows.map((r) => {
		const b = perFormat.get(r.post.format) ?? overall;
		const parts: PostScore['parts'] = [];
		const add = (key: PostScore['parts'][number]['key'], z: number) => parts.push({ key, z: clipZ(z), score: toScore(clipZ(z)) });
		const g = grip(r);
		if (r.views !== null && b.pull) add('pull', (r.views - b.pull.m) / b.pull.s);
		if (g !== null && b.grip) add('grip', (g - b.grip.m) / b.grip.s);
		if (r.effort !== null && b.depth) add('depth', (r.effort - b.depth.m) / b.depth.s);
		if (r.residual !== null) add('peers', (r.residual - peer.offset) / Math.hypot(peer.sd, ownSd));
		const w = { pull: 0.3, grip: 0.3, depth: 0.12, peers: 0.28 };
		const W = parts.reduce((s, p) => s + w[p.key], 0);
		const ok = r.settled && ref.length >= MIN_POSTS && parts.length > 1;
		return {
			id: r.post.id, accountId: r.post.accountId, maturity: r.m, parts,
			score: ok ? toScore((parts.reduce((s, p) => s + w[p.key] * p.z, 0) / W) * 1.3) : null,
			interactions: r.interactions ?? 0, lift: (r.interactions ?? 0) / typical
		};
	});
}

/** Each post's performance with its format's typical level removed, so that "Tuesdays work"
 *  is not just "we post Reels on Tuesdays". */
function formatAdjusted(rows: Row[]): { post: Post; v: number }[] {
	const usable = rows.filter((r) => r.rate !== null);
	if (usable.length < MIN_POSTS) return [];
	const all = median(vals(usable, 'rate'));
	const sd = Math.max(0.25, mad(vals(usable, 'rate')));
	const by = new Map<string, number[]>();
	for (const r of usable) by.set(r.post.format, [...(by.get(r.post.format) ?? []), r.rate!]);
	return usable.map((r) => {
		const f = by.get(r.post.format)!;
		return { post: r.post, v: clipZ((r.rate! - (f.length >= MIN_POSTS ? median(f) : all)) / sd) };
	});
}

const weekStart = (t: number) => {
	const d = new Date(t);
	d.setHours(0, 0, 0, 0);
	d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
	return d.getTime();
};

/** The last half year, week by week. */
function weeksOf(rows: Row[], now: number): Week[] {
	if (!rows.length) return [];
	const settled = vals(rows.filter((r) => r.settled), 'rate');
	const mid = settled.length ? median(settled) : 0;
	const sd = settled.length >= MIN_POSTS ? Math.max(0.25, mad(settled)) : 0.75;
	const first = Math.max(weekStart(rows[0].post.publishedAt), weekStart(now - (WEEKS - 1) * 7 * DAY));
	const out: Week[] = [];
	const cursor = new Date(first);
	while (cursor.getTime() <= now) {
		const start = cursor.getTime();
		cursor.setDate(cursor.getDate() + 7);
		const wk = rows.filter((r) => r.post.publishedAt >= start && r.post.publishedAt < cursor.getTime());
		const rates = vals(wk, 'rate');
		out.push({
			start, posts: wk.length, interactions: wk.reduce((s, r) => s + (r.interactions ?? 0), 0),
			views: wk.reduce((s, r) => s + (r.post.views ?? 0), 0), z: rates.length ? clipZ((mean(rates) - mid) / sd) : 0
		});
	}
	return out;
}

function monthsOf(rows: Row[], now: number): Month[] {
	if (!rows.length) return [];
	const n = new Date(now);
	const earliest = new Date(n.getFullYear(), n.getMonth() - 11, 1).getTime();
	const f = new Date(Math.max(rows[0].post.publishedAt, earliest));
	const out: Month[] = [];
	for (let d = new Date(f.getFullYear(), f.getMonth(), 1); d.getTime() <= now; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
		const end = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
		const mo = rows.filter((r) => r.post.publishedAt >= d.getTime() && r.post.publishedAt < end);
		out.push({
			start: d.getTime(), posts: mo.length, views: mo.reduce((s, r) => s + (r.post.views ?? 0), 0),
			interactions: mo.reduce((s, r) => s + (r.interactions ?? 0), 0)
		});
	}
	return out;
}

/** Lift of each format over the account's typical post, shrunk toward "no difference". */
function formatsOf(window: Row[], seed: string): FormatRow[] {
	const rates = vals(window, 'rate');
	if (rates.length < MIN_POSTS) return [];
	const mid = median(rates);
	const r = rng(seed + 'formats');
	const by = new Map<string, number[]>();
	for (const w of window) if (w.rate !== null) by.set(w.post.format, [...(by.get(w.post.format) ?? []), w.rate - mid]);
	return [...by].map(([format, xs]) => {
		const shrink = xs.length / (xs.length + 3);
		const draws = Array.from({ length: 200 }, () => median(xs.map(() => xs[Math.floor(r() * xs.length)])) * shrink);
		return { format, n: xs.length, lift: Math.exp(median(xs) * shrink), lo: Math.exp(quantile(draws, 0.1)), hi: Math.exp(quantile(draws, 0.9)) };
	}).filter((f) => f.n >= 3).sort((x, y) => y.lift - x.lift);
}

/** Weekday by four-hour block, in the server's timezone. Thin cells are pulled to neutral. */
function timingOf(rs: { post: Post; v: number }[]): TimeCell[] {
	const cells: TimeCell[] = [];
	for (let day = 0; day < 7; day++)
		for (let block = 0; block < 6; block++) {
			const xs = rs.filter(({ post }) => {
				const d = new Date(post.publishedAt);
				return (d.getDay() + 6) % 7 === day && Math.floor(d.getHours() / 4) === block;
			}).map((x) => x.v);
			cells.push({ day, block, n: xs.length, z: xs.length ? (mean(xs) * xs.length) / (xs.length + 3) : 0 });
		}
	return cells;
}

const FEATURES: [string, (p: Post) => boolean][] = [
	['Asking a question', (p) => p.caption.includes('?')],
	['Four or more hashtags', (p) => (p.caption.match(/#[\p{L}\p{N}_]+/gu)?.length ?? 0) >= 4],
	['Captions over 150 characters', (p) => p.caption.length > 150],
	['Using emoji', (p) => /\p{Extended_Pictographic}/u.test(p.caption)],
	['Putting a link in the caption', (p) => /https?:\/\//.test(p.caption)],
	['Posting at the weekend', (p) => [0, 6].includes(new Date(p.publishedAt).getDay())],
	['Posting in the evening (5 to 10pm)', (p) => { const h = new Date(p.publishedAt).getHours(); return h >= 17 && h < 22; }],
	['Posting in the morning (6 to 11am)', (p) => { const h = new Date(p.publishedAt).getHours(); return h >= 6 && h < 11; }]
];

/** Which habits go with better posts? Rank tests, then corrected for testing several at once. */
function patternsOf(rs: { post: Post; v: number }[]): Pattern[] {
	const tests: { label: string; effect: number; p: number; n: number }[] = [];
	for (const [label, test] of FEATURES) {
		const yes = rs.filter((r) => test(r.post)).map((r) => r.v), no = rs.filter((r) => !test(r.post)).map((r) => r.v);
		if (yes.length < 6 || no.length < 6) continue;
		let u = 0;
		for (const x of yes) for (const y of no) u += x > y ? 1 : x === y ? 0.5 : 0;
		const pairs = yes.length * no.length;
		const z = (u - pairs / 2) / Math.sqrt((pairs * (yes.length + no.length + 1)) / 12);
		tests.push({ label, effect: u / pairs, p: 2 * (1 - phi(Math.abs(z))), n: yes.length });
	}
	const qs = benjaminiHochberg(tests.map((t) => t.p));
	return tests.map(({ p: _, ...t }, i) => ({ ...t, q: qs[i] })).sort((x, y) => x.q - y.q);
}

/** A realistic next step: keep a healthy pace, or grow a slow one by about half, up to typical. */
export const targetPace = (now: number, typical: number) =>
	clamp(Math.round(now >= typical ? now : Math.min(typical, now * 1.5 + 0.5)), 1, 7);

/** Next week, drawn from the account's own results: its best times, and mostly its best format. */
function planOf(g: Gauge, spec: PlatformSpec): Plan | null {
	const tried = g.timing.filter((c) => c.n > 0);
	if (tried.reduce((s, c) => s + c.n, 0) < 12 || !g.formats.length) return null;
	const perWeek = targetPace(g.postsPerWeek, spec.cadence);
	// One slot a day. `z` is already pulled toward zero when a slot has few posts behind it.
	const days = new Set<number>();
	const slots = tried.sort((x, y) => y.z - x.z || y.n - x.n).filter((c) => !days.has(c.day) && days.add(c.day)).slice(0, perWeek);
	// Leave out formats that clearly underperform, then give the best one about half the week.
	const usable = g.formats.filter((f, i) => i === 0 || f.hi >= 0.9);
	const rest = usable.length > 1 ? usable.slice(1) : usable;
	const main = usable[0].lo > 1 ? Math.ceil(slots.length / 2) : Math.ceil(slots.length / usable.length);
	const habit = g.patterns.find((p) => p.q < 0.1 && p.effect > 0.5 && !p.label.startsWith('Posting'));
	return {
		perWeek, tip: habit?.label ?? null,
		slots: slots.map((c, i) => ({ day: c.day, block: c.block, n: c.n, proven: c.n >= 4 && c.z > 0.2, format: i < main ? usable[0].format : rest[(i - main) % rest.length].format })).sort((x, y) => x.day - y.day)
	};
}

const DAYS = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'];
const BLOCKS = ['midnight and 4am', '4 and 8am', '8am and noon', 'noon and 4pm', '4 and 8pm', '8pm and midnight'];

/**
 * What the account did differently in the second half of the period: posted less, or moved
 * away from a format that works. Says nothing unless the shift is large.
 */
export function whatChanged(window: { post: Post; rate: number | null }[]): { fact: string; fix: string } | null {
	if (window.length < 12) return null;
	const first = window[0].post.publishedAt, last = window[window.length - 1].post.publishedAt, mid = (first + last) / 2;
	const before = window.filter((r) => r.post.publishedAt < mid), after = window.filter((r) => r.post.publishedAt >= mid);
	if (before.length < 5 || after.length < 3) return null;
	// Judge formats on the first half only, so the later drop cannot colour the answer.
	const all = median(vals(before as Row[], 'rate'));
	const share = (rs: typeof window, f: string) => rs.filter((r) => r.post.format === f).length / rs.length;
	const lost = [...new Set(before.map((r) => r.post.format))].map((f) => ({ f, was: share(before, f), is: share(after, f), n: before.filter((r) => r.post.format === f).length, lift: median(vals(before.filter((r) => r.post.format === f) as Row[], 'rate')) - all }))
		.filter((x) => x.n >= 3 && x.lift > 0.1 && x.was - x.is >= 0.2).sort((x, y) => y.was - y.is - (x.was - x.is))[0];
	if (lost) return { fact: `${lost.f} posts, which did well for you, went from ${pct(lost.was)} of your posts to ${lost.is ? pct(lost.is) : 'none'}.`, fix: `Bring back the ${lost.f.toLowerCase()} format, and see if engagement follows.` };
	if (after.length <= before.length * 0.6) return { fact: `You also posted less: ${after.length} posts in the second half against ${before.length} in the first.`, fix: 'Get back to your earlier posting pace first, then look at the content.' };
	return null;
}

const RANK = { act: 0, good: 1, watch: 2 };
export const byImportance = (x: Insight, y: Insight) => +!!y.urgent - +!!x.urgent || RANK[x.tone] - RANK[y.tone] || y.weight - x.weight;

function insightsOf(g: Gauge, a: Account, spec: PlatformSpec, shift: { fact: string; fix: string } | null): Insight[] {
	const out: Insight[] = [];
	const say = (tone: Insight['tone'], weight: number, stat: string, title: string, body: string, action: string) => out.push({ tone, weight, stat, title, body, action });
	const P = Object.fromEntries(g.pillars.map((p) => [p.key, p])) as Partial<Record<PillarKey, Pillar>>;
	const times = (x: number) => `${x.toFixed(1)}×`;
	if (g.score === null) {
		say('watch', 1, String(g.settledPosts), 'Not enough posts to score yet', `A score needs at least ${MIN_POSTS} posts that have had time to collect engagement.`, 'Choose a longer period, or check back after a few more posts.');
		return out;
	}
	const { reach, resonance, momentum, rhythm, consistency, depth } = P;
	const audience = spec.rateBase === 'followers' ? spec.words.followers : 'viewers';

	const best = g.formats[0], worst = g.formats[g.formats.length - 1];
	const slot = [...g.timing].filter((c) => c.n >= 4).sort((x, y) => y.z - x.z)[0];
	const goodSlot = slot && slot.z > 0.2 ? `${DAYS[slot.day]} between ${BLOCKS[slot.block]}` : null;
	// Advice from the account's own results when there is any, general advice when there is not.
	const wider = [best && best.lo > 1 && g.formats.length > 1 ? `lean on ${best.format.toLowerCase()} posts, your best format` : '', goodSlot ? `post on ${goodSlot}, your best time` : ''].filter(Boolean).join(', and ');
	const moreReach = wider ? `${wider[0].toUpperCase()}${wider.slice(1)}.` : 'Try a format you have not used yet, and vary the time of day until one stands out.';

	if (reach && resonance && reach.z > 0.4 && resonance.z < -0.3)
		say('act', 1 + Math.abs(resonance.z), resonance.actual, 'People see your posts but don’t react', `Your reach is better than normal, but only ${resonance.actual} react. Normal for your size is ${resonance.expected}.`, 'Open with a stronger first line, and end each post by asking for one specific response.');
	else if (reach && resonance && reach.z < -0.4 && resonance.z > 0.3)
		say('act', 1 + Math.abs(reach.z), reach.actual, 'Good posts, but too few people see them', `People who see your posts react well, but views are ${reach.actual} of ${spec.words.followers}. Normal is ${reach.expected}.`, 'Team up with another account, or put a small budget behind a post that already did well.');
	else if (resonance && resonance.z < -0.5)
		say('act', 1 + Math.abs(resonance.z), resonance.actual, 'Too few people react', `${resonance.actual} of your ${audience} react to a typical post. Normal for your size is ${resonance.expected}.`, wider ? `${moreReach} Use your best posts below as the model.` : 'Look at your best posts below and make the next three in the same style.');
	else if (reach && reach.z < -0.6)
		say('act', 1 + Math.abs(reach.z), reach.actual, 'Too few people see your posts', `Views are ${reach.actual} of your ${spec.words.followers}. Normal is ${reach.expected}.`, moreReach);
	else if (resonance && resonance.z > 0.6)
		say('good', resonance.z, resonance.actual, 'People react more than normal', `${resonance.actual} of your ${audience} react to a typical post. Normal for your size is ${resonance.expected}.`, 'Keep the current style. This is your strongest base to grow from.');

	if (momentum && momentum.z > 0.6) say('good', momentum.z, momentum.actual, 'Engagement is going up', 'Each post is earning more than it did at the start of this period.', 'Write down what you changed recently, and keep doing it.');
	if (momentum && momentum.z < -0.6) say('act', 1 + Math.abs(momentum.z), momentum.actual, 'Engagement is going down', `Each post is earning less than it did at the start of this period.${shift ? ` ${shift.fact}` : ''}`, shift?.fix ?? 'Compare your last ten posts with the ten before. Look for a topic or style you dropped.');

	if (best && best.lo > 1.05) {
		const share = best.n / g.formats.reduce((s, f) => s + f.n, 0), name = best.format.toLowerCase();
		if (share < 0.35) say('act', 1.4, times(best.lift), `Your best format is ${name}, and you rarely use it`, `It earns ${times(best.lift)} your typical engagement but is only ${pct(share)} of your posts.`, `Make at least every third post ${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name}.`);
		else say('good', 0.8, times(best.lift), `Your best format is ${name}`, `It earns ${times(best.lift)} your typical engagement and is ${pct(share)} of your posts.`, 'Keep it as your main format.');
	}
	if (worst && worst !== best && worst.hi < 0.9 && worst.n >= 6)
		say('watch', 0.9, times(worst.lift), `Your weakest format is ${worst.format.toLowerCase()}`, `It earns ${times(worst.lift)} your typical engagement across ${worst.n} posts.`, 'Post it less, or try a clearly different approach.');
	if (slot && slot.z > 0.35)
		say('good', 0.6, DAYS[slot.day].slice(0, 3), `Best time: ${DAYS[slot.day]} between ${BLOCKS[slot.block]}`, `Your ${slot.n} posts in that slot did better than your usual.`, 'Save your strongest post of the week for this slot.');
	const pat = g.patterns.find((p) => p.q < 0.1);
	if (pat) {
		const up = pat.effect > 0.5;
		say(up ? 'good' : 'watch', 0.5, pct(pat.effect), `${pat.label} goes with ${up ? 'better' : 'weaker'} posts`, `These posts beat your others ${pct(pat.effect)} of the time. 50% would mean no difference.`, up ? 'Do it more often on purpose, and see if the gap holds.' : 'Try a few posts without it, and see if they do better.');
	}
	if (rhythm && rhythm.z < -0.6)
		say('act', 0.8 + Math.abs(rhythm.z), g.postsPerWeek.toFixed(1), g.postsPerWeek < spec.cadence * 0.7 ? 'You don’t post often enough' : 'Long gaps between posts', `You post ${rhythm.actual}. Typical on ${spec.name} is ${rhythm.expected}. ${rhythm.note.split('. ')[1] ?? ''}`, `Plan ${targetPace(g.postsPerWeek, spec.cadence)} posts a week for the next month, on fixed days.`);
	if (consistency && consistency.z < -0.7)
		say('watch', 0.7, consistency.actual, 'A few hits do most of the work', `Results swing widely from post to post. ${consistency.note.split('. ')[1]}`, 'Turn your best post into a repeating series.');
	if (depth && depth.z > 0.7)
		say('good', 0.55, depth.actual, 'People comment and share more than normal', `${depth.actual} of interactions are more than a quick like. Normal is ${depth.expected}.`, 'Reply to comments early, while the conversation is live.');
	if (!g.peers.length)
		say('watch', 0.4, '0', 'No rivals to compare with yet', `${a.name} is only measured against ${spec.rate.basis === 'guess' ? 'a rough starting guess' : 'published averages'}.`, 'Add two or three rivals to the same group for a fairer score.');
	// A post too young to score that has already passed the typical post's lifetime total.
	const rising = g.posts.filter((p) => p.maturity > 0 && p.maturity < SETTLED && p.interactions >= 10 && p.lift >= 1.5).sort((x, y) => y.lift - x.lift)[0];
	if (rising) {
		const caption = a.posts.find((p) => p.id === rising.id)!.caption.trim(), name = caption ? `“${caption.length > 60 ? caption.slice(0, 57).trimEnd() + '…' : caption}”` : 'Your newest post';
		out.push({ tone: 'good', urgent: true, weight: 9, stat: times(rising.lift), title: 'A new post is taking off', body: `${name} already has ${times(rising.lift)} the interactions of your typical post, and it is still collecting.`, action: 'Reply to the comments today, and consider putting a small budget behind it while it is climbing.' });
	}
	return out.sort(byImportance);
}
