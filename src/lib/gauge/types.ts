export const PLATFORMS = [
	'instagram', 'tiktok', 'youtube', 'facebook', 'linkedin',
	'x', 'threads', 'pinterest', 'bluesky', 'mastodon'
] as const;
export type Platform = (typeof PLATFORMS)[number];

/** Every count is nullable: `null` means "the platform did not tell us", never zero. */
export interface Counts {
	views: number | null;
	reach: number | null;
	likes: number | null;
	comments: number | null;
	shares: number | null;
	saves: number | null;
	clicks: number | null;
}
export type Field = keyof Counts;

export interface Post extends Counts {
	id: string;
	accountId: string;
	url: string | null;
	caption: string;
	format: string;
	publishedAt: number;
}

export interface Snapshot { at: number; followers: number }

export interface Account {
	id: string;
	platform: Platform;
	handle: string;
	name: string;
	url: string | null;
	followers: number;
	isMine: boolean;
	/** Peer group, e.g. "Footwear". Accounts are compared inside it, per platform. */
	cohort: string;
	source: 'api' | 'csv' | 'sample';
	posts: Post[];
	snapshots: Snapshot[];
}

export type PillarKey = 'resonance' | 'reach' | 'depth' | 'momentum' | 'consistency' | 'rhythm';

export interface Pillar {
	key: PillarKey;
	z: number;
	score: number;
	/** What we measured, and what an account like this one would be expected to show. */
	actual: string;
	expected: string;
	note: string;
}

export interface PostScore {
	id: string;
	accountId: string;
	/** null while the post is still collecting most of its engagement. */
	score: number | null;
	parts: { key: 'pull' | 'grip' | 'depth' | 'peers'; z: number; score: number }[];
	interactions: number;
	/** Interactions as a multiple of this account's typical post. */
	lift: number;
	/** Fraction of lifetime engagement assumed to have arrived already. */
	maturity: number;
}

/** One calendar week of posting. */
export interface Week { start: number; posts: number; interactions: number; views: number; z: number }
export interface FormatRow { format: string; n: number; lift: number; lo: number; hi: number }
export interface TimeCell { day: number; block: number; n: number; z: number }
export interface Pattern { label: string; effect: number; q: number; n: number }
export interface Insight {
	tone: 'good' | 'watch' | 'act';
	/** Worth acting on today, so it goes above everything else. */
	urgent?: boolean;
	/** The number that makes the point, shown large. */
	stat: string;
	title: string;
	body: string;
	/** The one thing to do about it. */
	action: string;
	/** How much it matters, for ordering. */
	weight: number;
}
/** One suggested post for the coming week. */
export interface PlanSlot { day: number; block: number; format: string; n: number; proven: boolean }
export interface Plan { slots: PlanSlot[]; perWeek: number; tip: string | null }
export interface Month { start: number; posts: number; views: number; interactions: number }

export interface Gauge {
	accountId: string;
	score: number | null;
	lo: number;
	hi: number;
	/** How many points the score moves by luck alone, as a standard deviation. */
	noise: number;
	confidence: 'Firm' | 'Fair' | 'Tentative' | 'None';
	pillars: Pillar[];
	missing: PillarKey[];
	settledPosts: number;
	peers: { id: string; weight: number }[];
	/** Median interactions per post over followers (or views), and what was expected. */
	rate: number | null;
	expectedRate: number | null;
	rateBase: 'followers' | 'views';
	postsPerWeek: number;
	growth30: number | null;
	posts: PostScore[];
	/** Size-adjusted log performance per settled post; used for head-to-heads. */
	residuals: number[];
	weeks: Week[];
	months: Month[];
	formats: FormatRow[];
	timing: TimeCell[];
	patterns: Pattern[];
	insights: Insight[];
	/** null when there are too few posts to suggest anything honest. */
	plan: Plan | null;
}
