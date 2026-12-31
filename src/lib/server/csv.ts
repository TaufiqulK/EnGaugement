import type { Platform } from '$lib/gauge/types';
import { savePosts, saveSnapshot, tx, upsertAccount, type NewPost } from './db';
import { FriendlyError } from './http';

const separatorOf = (text: string) => {
	const head = text.slice(0, text.indexOf('\n') + 1 || undefined);
	return [',', ';', '\t'].sort((a, b) => head.split(b).length - head.split(a).length)[0];
};
export function parseCsv(text: string): string[][] {
	text = text.replace(/^\uFEFF/, '');
	const sep = separatorOf(text);
	const rows: string[][] = [];
	let row: string[] = [], cell = '', quoted = false;
	for (let i = 0; i < text.length; i++) {
		const c = text[i];
		if (quoted) {
			if (c === '"' && text[i + 1] === '"') (cell += '"'), i++;
			else if (c === '"') quoted = false;
			else cell += c;
		} else if (c === '"') quoted = true;
		else if (c === sep) row.push(cell), (cell = '');
		else if (c === '\n') row.push(cell), rows.push(row), (row = []), (cell = '');
		else if (c !== '\r') cell += c;
	}
	if (cell || row.length) row.push(cell), rows.push(row);
	return rows.filter((r) => r.some((x) => x.trim()));
}

/** Column names used by Meta Business Suite, TikTok, YouTube Studio, X, LinkedIn and Pinterest exports. */
const ALIASES = {
	id: ['post id', 'id', 'video id', 'content', 'tweet id', 'pin id'],
	date: ['publish time', 'published', 'publish date', 'published at', 'date', 'video publish time', 'post time', 'created date', 'created at', 'time', 'posted at', 'day'],
	caption: ['description', 'caption', 'title', 'post text', 'video title', 'post title', 'text', 'message', 'post'],
	format: ['post type', 'format', 'type', 'content type', 'media type'],
	url: ['permalink', 'url', 'link', 'post link', 'post url', 'video link'],
	views: ['views', 'video views', 'impressions', 'total views', 'plays'],
	reach: ['reach', 'accounts reached', 'unique views', 'total reach'],
	likes: ['likes', 'reactions', 'total likes', 'favorites', 'favourites', 'upvotes', 'score'],
	comments: ['comments', 'replies', 'comments added', 'total comments'],
	shares: ['shares', 'reposts', 'retweets', 'total shares', 'boosts'],
	saves: ['saves', 'bookmarks', 'saved', 'favorites added'],
	clicks: ['clicks', 'link clicks', 'outbound clicks', 'url clicks']
};
type Column = keyof typeof ALIASES;

const NUMERIC_DATE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)(.*)$/s;
/**
 * 05/06/2026 is June in Paris and May in Chicago. Any date in the file with a number over 12
 * settles it for every row. If none does, dots mean day first and slashes mean month first.
 */
export function dateReader(values: string[]): { read: (s: string) => number; order: 'day' | 'month' | null; sure: boolean } {
	const parts = values.map((v) => NUMERIC_DATE.exec(v)).filter((m) => m !== null);
	if (!parts.length) return { read: Date.parse, order: null, sure: true };
	const day = parts.some((m) => +m[1] > 12), month = parts.some((m) => +m[2] > 12);
	const dayFirst = day !== month ? day : values.some((v) => /^\d{1,2}\./.test(v));
	return {
		order: dayFirst ? 'day' : 'month', sure: day !== month,
		read(s) {
			const m = NUMERIC_DATE.exec(s);
			if (!m) return Date.parse(s);
			const [d, mo] = dayFirst ? [+m[1], +m[2]] : [+m[2], +m[1]], y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
			// Reject 31 February and the like, which Date.parse would quietly move to March.
			if (mo < 1 || mo > 12 || d < 1 || d > new Date(y, mo, 0).getDate()) return NaN;
			return Date.parse(`${mo}/${d}/${y}${m[4]}`);
		}
	};
}

const number = (s: string | undefined, dots = false) => {
	const t = (s ?? '').trim().replace(dots ? /[\s.](?=\d{3}(\D|$))/g : /[\s,](?=\d{3}(\D|$))/g, '');
	const m = /^(\d+(?:\.\d+)?)\s*([km])?$/i.exec(t);
	return m ? Math.round(+m[1] * (m[2] ? (m[2].toLowerCase() === 'k' ? 1e3 : 1e6) : 1)) : null;
};

export function readPosts(text: string): { posts: NewPost[]; skipped: number; columns: string[]; dates: 'day' | 'month' | null } {
	const [head, ...rows] = parseCsv(text);
	if (!head || !rows.length) throw new FriendlyError('That file has no rows. Export it again as CSV.');
	const names = head.map((h) => h.trim().toLowerCase().replace(/[_-]+/g, ' '));
	const at = {} as Record<Column, number>;
	for (const k in ALIASES) {
		const i = ALIASES[k as Column].map((a) => names.indexOf(a)).find((x) => x >= 0);
		at[k as Column] = i ?? -1;
	}
	if (at.date < 0) throw new FriendlyError(`No date column found. Name one “date”. This file has: ${head.slice(0, 12).join(', ')}.`);
	if (at.likes < 0 && at.comments < 0 && at.shares < 0 && at.saves < 0 && at.clicks < 0) throw new FriendlyError('No engagement columns found. Include at least one of: likes, comments, shares, saves, clicks.');
	const dates = dateReader(rows.map((r) => r[at.date]?.trim() ?? ''));
	// Semicolons between columns mean a European export, where 1.234 is a thousand and not a decimal.
	const dots = separatorOf(text) === ';';
	const posts: NewPost[] = [];
	for (const r of rows) {
		const get = (k: Column) => (at[k] < 0 ? undefined : r[at[k]]?.trim());
		const count = (k: Column) => number(get(k), dots);
		const publishedAt = dates.read(get('date') ?? '');
		if (Number.isNaN(publishedAt) || publishedAt > Date.now()) continue;
		const url = get('url'), caption = get('caption') ?? '';
		posts.push({
			remoteId: get('id') || url || `${publishedAt}-${caption.slice(0, 40)}`, url: url && /^https?:\/\//.test(url) ? url : null, caption, format: get('format') || 'Post', publishedAt,
			views: count('views'), reach: count('reach'), likes: count('likes'), comments: count('comments'), shares: count('shares'), saves: count('saves'), clicks: count('clicks')
		});
	}
	if (!posts.length) throw new FriendlyError('None of the dates could be read. Use a format like 2026-12-31 or 12/31/2026.');
	return { posts, skipped: rows.length - posts.length, columns: Object.keys(at).filter((k) => at[k as Column] >= 0), dates: dates.sure ? null : dates.order };
}

export function importCsv(text: string, o: { platform: Platform; handle: string; followers: number; isMine: boolean; cohort: string }) {
	const read = readPosts(text), handle = o.handle.trim().replace(/^@/, '');
	if (!handle) throw new FriendlyError('Type the account name this file belongs to.');
	if (!(o.followers > 0)) throw new FriendlyError('Type the follower count. The score is relative to audience size, so it cannot work without it.');
	const id = tx(() => {
		const id = upsertAccount({ platform: o.platform, handle, name: handle, url: null, remoteId: null, followers: Math.round(o.followers), isMine: o.isMine, cohort: o.cohort || 'General', source: 'csv', connectionId: null });
		savePosts(id, read.posts);
		saveSnapshot(id, Math.round(o.followers));
		return id;
	});
	return { id, ...read, posts: read.posts.length };
}
