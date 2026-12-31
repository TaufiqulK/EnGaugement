import type { Field, Platform } from './types.ts';

/**
 * Starting expectations per platform. These are PRIORS: they set the baseline before you
 * have added rivals, and are outvoted as peers from your own cohort come in (see `relative`
 * in gauge.ts). `strength` is how many real peers the prior is worth.
 *
 * basis: 'published' = figures quoted from public benchmark studies
 *        'derived'   = computed from two published figures
 *        'guess'     = no usable public figure exists; deliberately weak
 */
export interface Prior {
	/** [followers, value] points, interpolated in log-log space. One point = flat. */
	points: [number, number][];
	spread: number;
	strength: number;
	basis: 'published' | 'derived' | 'guess';
	source: string;
}

export interface PlatformSpec {
	name: string;
	/** Interactions anyone can see. Only these are used when comparing accounts, so your
	 *  own private metrics never give you an unfair edge over a rival. */
	base: Field[];
	/** The higher-effort subset of `base`. */
	effort: Field[];
	rateBase: 'followers' | 'views';
	rate: Prior;
	views: Prior;
	effortShare: Prior;
	/** Typical posts per week. */
	cadence: number;
	cadenceSource: string;
	/** Days until a post has collected roughly half of its lifetime engagement. */
	halfLife: number;
	words: { likes: string; comments: string; shares: string; saves: string; views: string; followers: string };
}

const guess = (points: [number, number][], spread = 1): Prior =>
	({ points, spread, strength: 0.6, basis: 'guess', source: 'Starting guess, no public study found' });
const derived = (v: number, source: string): Prior =>
	({ points: [[1e3, v * 1.6], [1e5, v], [1e7, v * 0.5]], spread: 1, strength: 1, basis: 'derived', source });
const words = (o: Partial<PlatformSpec['words']> = {}) =>
	({ likes: 'likes', comments: 'comments', shares: 'shares', saves: 'saves', views: 'views', followers: 'followers', ...o });

export const SPEC: Record<Platform, PlatformSpec> = {
	instagram: {
		name: 'Instagram', base: ['likes', 'comments'], effort: ['comments'], rateBase: 'followers',
		rate: { points: [[3e3, 0.0065], [3e5, 0.004], [2e7, 0.00044]], spread: 0.8, strength: 2, basis: 'published',
			source: 'Digital 2026 (0.65% under 10K, 0.40% over 100K); Sociality (0.044%, 100 largest brands)' },
		views: derived(0.15, 'Digital 2026 rate by followers ÷ PostPlanify rate by reach (3.63%)'),
		effortShare: guess([[1e4, 0.025]], 0.8), cadence: 4, cadenceSource: 'Buffer, 17 a month', halfLife: 0.9, words: words()
	},
	tiktok: {
		name: 'TikTok', base: ['likes', 'comments', 'shares'], effort: ['comments', 'shares'], rateBase: 'followers',
		rate: { points: [[1e4, 0.03], [1e5, 0.02], [5e6, 0.00068]], spread: 0.9, strength: 2, basis: 'published',
			source: 'Socialinsider (2.5 to 3.7%), Quid (2.01%), Sociality (0.068%, 100 largest brands)' },
		views: derived(0.6, 'Rate by followers ÷ Sociality rate by views (3.50%)'),
		effortShare: guess([[1e4, 0.07]], 0.8), cadence: 2.5, cadenceSource: 'Buffer, 8 to 9 a month; Socialinsider, 15 a month', halfLife: 1.5, words: words()
	},
	youtube: {
		name: 'YouTube', base: ['likes', 'comments'], effort: ['comments'], rateBase: 'followers',
		rate: { points: [[3e3, 0.0064], [3e4, 0.0029], [2.2e5, 0.0019], [1e7, 0.00011]], spread: 0.9, strength: 2, basis: 'published',
			source: 'IQFluence by channel size; Quid (0.21%); Sociality (0.011%, 100 largest brands)' },
		views: derived(0.12, 'IQFluence rate by subscribers ÷ Sociality rate by views (1.76%)'),
		effortShare: guess([[1e4, 0.05]], 0.8), cadence: 1.5, cadenceSource: 'Starting guess', halfLife: 7, words: words({ followers: 'subscribers' })
	},
	facebook: {
		name: 'Facebook', base: ['likes', 'comments', 'shares'], effort: ['comments', 'shares'], rateBase: 'followers',
		rate: { points: [[3e3, 0.003], [3e5, 0.0015], [2e7, 0.000019]], spread: 1, strength: 2, basis: 'published',
			source: 'Digital 2026 (0.30% under 10K, 0.15% over 100K); Sociality (0.0019%, 100 largest brands)' },
		views: derived(0.2, 'Digital 2026 rate by followers ÷ PostPlanify rate by views (0.74%)'),
		effortShare: guess([[1e4, 0.15]], 0.8), cadence: 5.5, cadenceSource: 'Socialinsider, 24 a month', halfLife: 0.25, words: words({ likes: 'reactions' })
	},
	linkedin: {
		name: 'LinkedIn', base: ['likes', 'comments', 'shares'], effort: ['comments', 'shares'], rateBase: 'views',
		rate: { points: [[1e4, 0.021]], spread: 0.7, strength: 2, basis: 'published', source: 'PostPlanify, 1.96 to 2.55% of impressions' },
		views: guess([[1e3, 0.3], [1e5, 0.1], [1e7, 0.03]]), effortShare: guess([[1e4, 0.1]], 0.8),
		cadence: 3, cadenceSource: 'Buffer, 2 to 5 a week', halfLife: 1, words: words({ likes: 'reactions', shares: 'reposts', views: 'impressions' })
	},
	x: {
		name: 'X', base: ['likes', 'comments', 'shares'], effort: ['comments', 'shares'], rateBase: 'followers',
		rate: { points: [[1e3, 0.0024], [3e4, 0.0011], [1e7, 0.0004]], spread: 1, strength: 1.5, basis: 'published',
			source: 'Socialinsider, 0.10 to 0.12%; the slope with size is an assumption' },
		views: derived(0.05, 'Socialinsider rate by followers ÷ Buffer rate by impressions (2.8%)'),
		effortShare: guess([[1e4, 0.2]], 0.8), cadence: 7, cadenceSource: 'Between RivalIQ (2 a week) and Socialinsider (16 a week)', halfLife: 0.1,
		words: words({ comments: 'replies', shares: 'reposts', saves: 'bookmarks', views: 'impressions' })
	},
	threads: {
		name: 'Threads', base: ['likes', 'comments', 'shares'], effort: ['comments', 'shares'], rateBase: 'views',
		rate: { points: [[1e4, 0.016]], spread: 0.9, strength: 1, basis: 'derived', source: 'Metricool averages: 25 interactions ÷ 1,536 impressions' },
		views: guess([[1e3, 0.5], [1e6, 0.1]]), effortShare: guess([[1e4, 0.18]], 0.8), cadence: 4, cadenceSource: 'Starting guess', halfLife: 0.5,
		words: words({ comments: 'replies', shares: 'reposts' })
	},
	pinterest: {
		name: 'Pinterest', base: ['saves', 'clicks'], effort: ['saves'], rateBase: 'views',
		rate: guess([[1e4, 0.02]]), views: guess([[1e3, 0.6], [1e6, 0.1]]), effortShare: guess([[1e4, 0.35]], 0.9),
		cadence: 5, cadenceSource: 'Starting guess', halfLife: 30, words: words({ views: 'impressions' })
	},
	bluesky: {
		name: 'Bluesky', base: ['likes', 'comments', 'shares'], effort: ['comments', 'shares'], rateBase: 'followers',
		rate: guess([[1e3, 0.006], [1e5, 0.002], [1e7, 0.0006]], 1.2), views: guess([[1e4, 0.2]]), effortShare: guess([[1e4, 0.2]], 0.8),
		cadence: 5, cadenceSource: 'Starting guess', halfLife: 0.3, words: words({ comments: 'replies', shares: 'reposts' })
	},
	mastodon: {
		name: 'Mastodon', base: ['likes', 'comments', 'shares'], effort: ['comments', 'shares'], rateBase: 'followers',
		rate: guess([[1e3, 0.005], [1e5, 0.0015]], 1.2), views: guess([[1e4, 0.2]]), effortShare: guess([[1e4, 0.4]], 0.8),
		cadence: 5, cadenceSource: 'Starting guess', halfLife: 0.3, words: words({ likes: 'favourites', comments: 'replies', shares: 'boosts' })
	}
};

/** Log-log interpolation of a prior; held flat beyond its first and last points. */
export function priorAt(p: Prior, followers: number): number {
	const f = Math.log(Math.max(1, followers));
	const pts = p.points.map(([a, b]) => [Math.log(a), Math.log(b)]);
	if (f <= pts[0][0]) return pts[0][1];
	for (let i = 1; i < pts.length; i++)
		if (f <= pts[i][0]) {
			const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
			return y0 + ((y1 - y0) * (f - x0)) / (x1 - x0);
		}
	return pts[pts.length - 1][1];
}
