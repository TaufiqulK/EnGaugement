import type { Platform } from '../gauge/types.ts';

/**
 * Platforms whose official connection lets another app publish photos and text.
 * Left out: TikTok only accepts photos from a verified public website, and YouTube has no way to create photo posts.
 */
export const POSTABLE = ['instagram', 'facebook', 'linkedin', 'x', 'threads', 'bluesky', 'mastodon', 'pinterest'] as const satisfies Platform[];
export type Postable = (typeof POSTABLE)[number];
export const isPostable = (p: string): p is Postable => (POSTABLE as readonly string[]).includes(p);

export const MAX_PHOTOS = 10;
const MB = 1_000_000;

interface Rule {
	text: number;
	photos: number;
	needsPhoto?: boolean;
	count: (s: string) => number;
	/** Photos are resized to these before they leave the browser. */
	side: number;
	bytes: number;
	/** Narrowest and widest shape allowed, as width divided by height. */
	shape?: [number, number];
}
export interface Draft { text: string; photos: number; board?: string; title?: string; link?: string }
/** What a particular account allows, when that differs from the platform's usual limits. */
export interface Limits { text?: number; photos?: number; noPhotos?: boolean }

const URLS = /https?:\/\/[^\s<>"]+/gi;
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u;
const graphemes = (s: string) => Array.from(new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(s), (g) => g.segment);
const bytes = (s: string) => new TextEncoder().encode(s).length;
const letters = (s: string) => Array.from(s).length;
/** X and Mastodon count every link as 23 characters, whatever its length. */
const without = (s: string) => ({ rest: s.replace(URLS, ''), links: (s.match(URLS)?.length ?? 0) * 23 });

const xLength = (s: string) => {
	const { rest, links } = without(s.normalize('NFC'));
	const light = (c: number) => c <= 4351 || (c >= 8192 && c <= 8205) || (c >= 8208 && c <= 8223) || (c >= 8242 && c <= 8247);
	return graphemes(rest).reduce((n, g) => n + (EMOJI.test(g) ? 2 : Array.from(g).reduce((m, c) => m + (light(c.codePointAt(0)!) ? 1 : 2), 0)), links);
};
const mastodonLength = (s: string) => {
	const { rest, links } = without(s);
	return graphemes(rest.replace(/(^|[^\w/])@(\w+)@[\w.-]+\w/g, '$1@$2')).length + links;
};
const threadsLength = (s: string) => graphemes(s).reduce((n, g) => n + (EMOJI.test(g) ? bytes(g) : letters(g)), 0);

export const RULES: Record<Postable, Rule> = {
	instagram: { text: 2200, photos: 10, needsPhoto: true, count: letters, side: 1440, bytes: 3 * MB, shape: [0.8, 1.91] },
	facebook: { text: 63_206, photos: 10, count: letters, side: 2048, bytes: 3 * MB },
	linkedin: { text: 3000, photos: 10, count: letters, side: 2048, bytes: 3 * MB },
	x: { text: 280, photos: 10, count: xLength, side: 2048, bytes: 3 * MB },
	threads: { text: 500, photos: 10, count: threadsLength, side: 1440, bytes: 3 * MB },
	bluesky: { text: 300, photos: 10, count: (s) => graphemes(s).length, side: 2000, bytes: 1.9 * MB },
	mastodon: { text: 500, photos: 4, count: mastodonLength, side: 2048, bytes: 3 * MB },
	pinterest: { text: 800, photos: 5, needsPhoto: true, count: letters, side: 2048, bytes: 3 * MB }
};
export const photosFor = (p: Postable, chosen: number, limits: Limits = {}) => Math.min(chosen, limits.photos ?? RULES[p].photos);

export const hasLink = (s: string) => /https?:\/\/\S|\b[a-z0-9-]+\.(com|net|org|io|co|app|dev|shop|store|me|info|[a-z]{2})(\/|\b)/i.test(s);
const webAddress = (s: string) => /^https?:\/\//i.test(s) && URL.canParse(s);

/** Problems stop a post from being sent. Notes are only worth knowing. */
export function check(p: Postable, d: Draft, limits: Limits = {}) {
	const rule = RULES[p], max = limits.text ?? rule.text, used = rule.count(d.text.trim()), most = limits.photos ?? rule.photos;
	const problems: string[] = [], notes: string[] = [];
	if (rule.needsPhoto && !d.photos) problems.push('Needs at least one photo.');
	else if (!d.text.trim() && !d.photos) problems.push('Write something or add a photo.');
	if (used > max) problems.push(`Too long by ${used - max}.`);
	if (d.photos && limits.noPhotos) problems.push('Can only take photos once a Facebook Page in the same group is connected for posting.');
	else if (d.photos > most) notes.push(`Only the first ${most} photos will be used.`);
	if (p === 'bluesky' && bytes(d.text) > 3000) problems.push('Too long once emoji are counted.');
	if (p === 'instagram') {
		if ((d.text.match(/#[\p{L}\p{N}_]+/gu)?.length ?? 0) > 30) problems.push('Instagram allows 30 hashtags at most.');
		if ((d.text.match(/(^|\s)@[\w.]+/g)?.length ?? 0) > 20) problems.push('Instagram allows 20 mentions at most.');
		if (hasLink(d.text)) notes.push('Links in Instagram captions cannot be clicked.');
	}
	if (p === 'x') notes.push(hasLink(d.text) ? 'X charges about $0.20 for a post with a link, or $0.02 without one.' : 'X charges about $0.02 for this post.');
	if (p === 'pinterest') {
		if (!d.board) problems.push('Choose a board.');
		if (letters(d.title ?? '') > 100) problems.push('The title can be 100 characters at most.');
		if (d.link && !webAddress(d.link)) problems.push('The link must start with https://');
	}
	return { used, max, problems, notes };
}
