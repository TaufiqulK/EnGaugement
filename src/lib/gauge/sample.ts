import type { Account, Platform, Post, Snapshot } from './types.ts';
import { gauss, rng } from './stats.ts';
import { SPEC, priorAt } from './platforms.ts';
import { maturity } from './gauge.ts';

const DAY = 864e5;
interface Brand {
	name: string; handle: string; mine?: boolean;
	on: Partial<Record<Platform, { followers: number; quality: number; reach: number; perWeek: number; trend: number; swing: number; growth: number }>>;
}
/** Invented brands. Their numbers are simulated and are labelled as such in the app. */
const BRANDS: Brand[] = [
	{ name: 'Hearthstep', handle: 'hearthstep', mine: true, on: {
		instagram: { followers: 48200, quality: 0.75, reach: 0.35, perWeek: 4.2, trend: 0.35, swing: 0.55, growth: 0.031 },
		tiktok: { followers: 21900, quality: -0.55, reach: 0.95, perWeek: 3.1, trend: 0.1, swing: 0.95, growth: 0.044 },
		youtube: { followers: 9400, quality: 0.3, reach: -0.35, perWeek: 0.9, trend: -0.1, swing: 0.5, growth: 0.012 },
		linkedin: { followers: 6100, quality: -0.5, reach: -0.5, perWeek: 1.1, trend: -0.55, swing: 0.5, growth: 0.002 } } },
	{ name: 'Colossa', handle: 'colossa', on: {
		instagram: { followers: 6400000, quality: -0.35, reach: -0.2, perWeek: 8.5, trend: -0.2, swing: 0.7, growth: 0.004 },
		tiktok: { followers: 2900000, quality: 0.1, reach: 0.2, perWeek: 5.5, trend: 0.05, swing: 0.9, growth: 0.011 },
		youtube: { followers: 1150000, quality: -0.2, reach: 0.1, perWeek: 1.8, trend: 0, swing: 0.7, growth: 0.005 },
		linkedin: { followers: 890000, quality: 0.2, reach: 0.1, perWeek: 4, trend: 0.1, swing: 0.5, growth: 0.012 } } },
	{ name: 'Kestrun', handle: 'kestrun', on: {
		instagram: { followers: 131000, quality: 0.2, reach: 0.1, perWeek: 5, trend: 0.15, swing: 0.6, growth: 0.016 },
		tiktok: { followers: 88000, quality: 0.55, reach: 0.3, perWeek: 4, trend: 0.4, swing: 0.8, growth: 0.052 },
		youtube: { followers: 27000, quality: 0.05, reach: 0.2, perWeek: 1.2, trend: 0.1, swing: 0.6, growth: 0.018 },
		linkedin: { followers: 14500, quality: 0.3, reach: 0.2, perWeek: 2.6, trend: 0.1, swing: 0.5, growth: 0.02 } } },
	{ name: 'Lowfell', handle: 'lowfell.co', on: {
		instagram: { followers: 17600, quality: -0.7, reach: -0.6, perWeek: 2, trend: -0.35, swing: 0.8, growth: -0.004 },
		tiktok: { followers: 5200, quality: -0.2, reach: -0.5, perWeek: 1.3, trend: -0.1, swing: 0.9, growth: 0.006 } } }
];
const FORMATS: Partial<Record<Platform, [string, number, number][]>> = {
	instagram: [['Reel', 0.4, 0.28], ['Carousel', 0.35, 0.15], ['Photo', 0.25, -0.5]],
	tiktok: [['Video', 0.85, 0], ['Photo mode', 0.15, -0.35]],
	youtube: [['Video', 0.55, 0.15], ['Short', 0.45, -0.2]],
	linkedin: [['Document', 0.3, 0.4], ['Image', 0.4, 0], ['Text', 0.3, -0.3]]
};
const LINES = [
	'The Dune boot, resoled for the third time', 'What eight months on the coast path does to a sole', 'Which colour should we bring back',
	'Inside the last workshop in the valley', 'New for the cold: wool lined and waxed', 'How to wax your boots in four minutes',
	'Meet Ines, who has stitched uppers since 1998', 'Trail to table in one pair', 'Our cork comes from one forest', 'Three ways to lace for wide feet',
	'We tested it in a river so you don’t have to', 'Restock: walnut, moss and slate', 'A quiet morning at the tannery', 'Behind the autumn shoot',
	'Repairs are free this month', 'Would you wear these to a wedding', 'The making of the Ridge sandal', 'Sunday walk, 14 kilometres, no blisters'
];

export function sampleAccounts(now: number): Account[] {
	const out: Account[] = [];
	for (const b of BRANDS)
		for (const [key, cfg] of Object.entries(b.on)) {
			const platform = key as Platform, spec = SPEC[platform];
			const id = `sample-${b.handle}-${platform}`, r = rng(id);
			const snapshots: Snapshot[] = [];
			const fAt = (t: number) => cfg.followers * Math.exp((-cfg.growth * (now - t)) / DAY / 30);
			for (let d = 364; d >= 0; d -= 7) snapshots.push({ at: now - d * DAY, followers: Math.round(fAt(now - d * DAY) * (1 + gauss(r) * 0.001)) });
			const posts: Post[] = [];
			let t = now - 364 * DAY;
			while (true) {
				t += (7 / cfg.perWeek) * DAY * (0.35 + r() * 1.3);
				const day = new Date(t);
				day.setHours([8, 12, 17, 18, 19, 20][Math.floor(r() * 6)], Math.floor(r() * 60), 0, 0);
				const at = day.getTime();
				if (at > now) break;
				let pick = r(), fmt = FORMATS[platform]![0];
				for (const f of FORMATS[platform]!) { if ((pick -= f[1]) <= 0) { fmt = f; break; } }
				const evening = day.getHours() >= 18 ? 0.2 : 0, weekend = [0, 6].includes(day.getDay()) ? -0.2 : 0;
				const question = r() < 0.3, line = LINES[Math.floor(r() * LINES.length)];
				const caption = line + (question ? '? Tell us below.' : '.') + (r() < 0.35 ? ' #boots #madebyhand #walkmore #leather' : r() < 0.4 ? ' #walkmore' : '');
				const f = fAt(at), age = (now - at) / DAY, m = maturity(age, spec.halfLife);
				const trend = -cfg.trend * Math.min(1.6, age / 90);
				const noise = gauss(r) * cfg.swing, viral = r() < 0.03 ? 1.6 : 0;
				const lnV = priorAt(spec.views, f) + cfg.reach * 0.9 + fmt[2] * 0.5 + noise * 0.75 + viral + trend * 0.4 + evening;
				const views = Math.max(20, f * Math.exp(lnV) * m);
				const lnE = priorAt(spec.rate, f) + cfg.quality * 0.8 + fmt[2] + noise + viral * 0.8 + trend + evening + weekend + (question ? 0.15 : 0);
				const eng = Math.min(views * 0.4, (spec.rateBase === 'followers' ? f * m : views) * Math.exp(lnE));
				const effort = Math.min(0.6, Math.exp(priorAt(spec.effortShare, f) + cfg.quality * 0.5 + gauss(r) * 0.35 + (question ? 0.4 : 0)));
				const hard = eng * effort, hasShares = spec.effort.includes('shares');
				posts.push({
					id: `${id}-${posts.length}`, accountId: id, url: null, caption, format: fmt[0], publishedAt: at,
					views: Math.round(views), reach: b.mine ? Math.round(views * 0.78) : null, likes: Math.round(eng - hard),
					comments: Math.round(hasShares ? hard * 0.45 : hard), shares: hasShares ? Math.round(hard * 0.55) : b.mine ? Math.round(eng * 0.05) : null,
					saves: b.mine && platform === 'instagram' ? Math.round(eng * 0.07) : null, clicks: null
				});
			}
			out.push({ id, platform, handle: b.handle, name: b.name, url: null, followers: cfg.followers, isMine: !!b.mine, cohort: 'Footwear (sample)', source: 'sample', posts, snapshots });
		}
	return out;
}
