// Platforms where any public account can be looked up by name: yours or a rival's.
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import type { Credentials, NewPost } from '../db';
import { FriendlyError, form, getJson, num, query } from '../http';
import { MAX_POSTS, noCounts, oldest, scopesFor, type FetchAccount, type OAuth } from './types';

// ── Bluesky (no key) ──
const BS = 'https://public.api.bsky.app/xrpc';
export const fetchBluesky: FetchAccount = async (t) => {
	const actor = t.handle.includes('.') ? t.handle : `${t.handle}.bsky.social`;
	const p = await getJson('Bluesky', query(`${BS}/app.bsky.actor.getProfile`, { actor }));
	const posts: NewPost[] = [];
	let cursor = '';
	for (let page = 0; page < 5; page++) {
		const res = await getJson('Bluesky', query(`${BS}/app.bsky.feed.getAuthorFeed`, { actor, filter: 'posts_no_replies', limit: 100, ...(cursor && { cursor }) }));
		for (const { post, reason } of res.feed ?? []) {
			if (reason || post.author.did !== p.did) continue; // skip reposts of other people
			const type = String(post.embed?.$type ?? '');
			posts.push({ ...noCounts, remoteId: post.uri.split('/').pop(), url: `https://bsky.app/profile/${p.handle}/post/${post.uri.split('/').pop()}`, caption: post.record?.text ?? '',
				format: type.includes('images') ? 'Image' : type.includes('video') ? 'Video' : type.includes('external') ? 'Link' : type.includes('record') ? 'Quote' : 'Text',
				publishedAt: Date.parse(post.record?.createdAt ?? post.indexedAt), likes: num(post.likeCount), comments: num(post.replyCount), shares: (post.repostCount ?? 0) + (post.quoteCount ?? 0), saves: num(post.bookmarkCount) });
		}
		cursor = res.cursor ?? '';
		if (!cursor || posts.length >= MAX_POSTS || (posts.length && posts[posts.length - 1].publishedAt < oldest())) break;
	}
	return { profile: { remoteId: p.did, handle: p.handle, name: p.displayName || p.handle, url: `https://bsky.app/profile/${p.handle}`, followers: p.followersCount ?? 0 }, posts };
};

// ── Mastodon (no key) ── The server name comes from the user, so make sure it is a public host.
export async function publicHost(host: string) {
	const bad = new FriendlyError(`“${host}” is not a public Mastodon server.`);
	if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(host) || isIP(host)) throw bad;
	const found = await lookup(host, { all: true }).catch(() => { throw bad; });
	for (const { address: a } of found)
		if (/^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\./.test(a) || /^(::1?$|f[cd]|fe80|::ffff:)/i.test(a)) throw bad;
}
/** Every Mastodon server is separate, so the app introduces itself to yours before the first login. */
export async function registerMastodon(host: string, redirect_uri: string): Promise<Credentials> {
	await publicHost(host);
	const r = await getJson('Mastodon', `https://${host}/api/v1/apps`, { ...form({ client_name: 'EnGaugement', redirect_uris: redirect_uri, scopes: scopesFor(mastodonOAuth, true).join(' ') }), redirect: 'error' }, { retry: false });
	return { host, clientId: r.client_id, clientSecret: r.client_secret, redirect: redirect_uri };
}
export const mastodonOAuth: OAuth = {
	platforms: ['mastodon'], scopes: ['read:accounts'], posting: ['write:statuses', 'write:media'],
	authorizeUrl(c, redirect_uri, ask) {
		return query(`https://${c.host}/oauth/authorize`, { client_id: c.clientId, redirect_uri, state: ask.state, response_type: 'code', scope: scopesFor(this, true).join(' ') });
	},
	async exchange(c, code, redirect_uri) {
		await publicHost(c.host);
		const init: RequestInit = { redirect: 'error' }, base = `https://${c.host}`;
		const r = await getJson('Mastodon', `${base}/oauth/token`, { ...form({ grant_type: 'authorization_code', code, client_id: c.clientId, client_secret: c.clientSecret, redirect_uri }), ...init }, { retry: false });
		// Each server sets its own limits. The usual ones apply if it does not say.
		const post = (await getJson('Mastodon', `${base}/api/v2/instance`, init).catch(() => null))?.configuration?.statuses;
		return { accessToken: r.access_token, scope: r.scope, host: c.host, limits: { text: num(post?.max_characters) ?? undefined, photos: num(post?.max_media_attachments) ?? undefined } };
	},
	async discover(s) {
		const p = await getJson('Mastodon', `https://${s.host}/api/v1/accounts/verify_credentials`, { headers: { authorization: `Bearer ${s.accessToken}` }, redirect: 'error' });
		return [{ platform: 'mastodon', profile: { remoteId: String(p.id), handle: `${p.username}@${s.host}`, name: p.display_name || p.username, url: /^https:/.test(p.url) ? p.url : null, followers: p.followers_count ?? 0 } }];
	}
};
export const fetchMastodon: FetchAccount = async (t) => {
	const [user, host] = t.handle.replace(/^@/, '').split('@');
	if (!user || !host) throw new FriendlyError('Write Mastodon accounts in full, like name@mastodon.social.');
	await publicHost(host);
	const base = `https://${host}/api/v1`, init: RequestInit = { redirect: 'error' };
	const p = await getJson('Mastodon', query(`${base}/accounts/lookup`, { acct: user }), init);
	const posts: NewPost[] = [];
	let max_id = '';
	for (let page = 0; page < 5; page++) {
		const res = await getJson('Mastodon', query(`${base}/accounts/${encodeURIComponent(p.id)}/statuses`, { limit: 40, exclude_replies: 'true', exclude_reblogs: 'true', ...(max_id && { max_id }) }), init);
		for (const s of res) {
			const kind = s.media_attachments?.[0]?.type;
			posts.push({ ...noCounts, remoteId: s.id, url: /^https:/.test(s.url) ? s.url : null, caption: String(s.content ?? '').replace(/<\/p><p>|<br ?\/?>/g, ' ').replace(/<[^>]+>/g, '').replace(/&#39;|&apos;/g, '’').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'),
				format: kind === 'image' ? 'Image' : kind ? 'Video' : s.poll ? 'Poll' : s.card ? 'Link' : 'Text', publishedAt: Date.parse(s.created_at), likes: num(s.favourites_count), comments: num(s.replies_count), shares: num(s.reblogs_count) });
		}
		if (res.length < 40 || posts[posts.length - 1].publishedAt < oldest()) break;
		max_id = res[res.length - 1].id;
	}
	return { profile: { remoteId: String(p.id), handle: `${user}@${host}`, name: p.display_name || user, url: /^https:/.test(p.url) ? p.url : null, followers: p.followers_count ?? 0 }, posts };
};

// ── YouTube (free API key) ──
const YT = 'https://www.googleapis.com/youtube/v3';
const seconds = (iso: string) => {
	const m = /P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso ?? '');
	return m ? +(m[1] ?? 0) * 86400 + +(m[2] ?? 0) * 3600 + +(m[3] ?? 0) * 60 + +(m[4] ?? 0) : 0;
};
export const fetchYoutube: FetchAccount = async (t, { credentials: c }) => {
	if (!c?.key) throw new FriendlyError('Add a YouTube API key first.');
	const get = (path: string, params: Record<string, string | number>) => getJson('YouTube', query(`${YT}/${path}`, { ...params, key: c.key }));
	// The ID survives a rename, so prefer it once it is known.
	const h = t.remoteId ?? t.handle.replace(/^@/, '');
	const ch = (await get('channels', { part: 'snippet,statistics,contentDetails', ...(t.remoteId || /^UC[\w-]{22}$/.test(h) ? { id: h } : { forHandle: `@${h}` }) })).items?.[0];
	if (!ch) throw new FriendlyError(`No YouTube channel is called @${h}.`);
	const uploads = ch.contentDetails.relatedPlaylists.uploads, posts: NewPost[] = [];
	let pageToken = '';
	do {
		const list = await get('playlistItems', { part: 'contentDetails', playlistId: uploads, maxResults: 50, ...(pageToken && { pageToken }) });
		const ids = (list.items ?? []).map((i: any) => i.contentDetails.videoId).join(',');
		if (!ids) break;
		for (const v of (await get('videos', { part: 'snippet,statistics,contentDetails,liveStreamingDetails', id: ids })).items ?? []) {
			if (v.snippet.liveBroadcastContent === 'upcoming') continue;
			const s = seconds(v.contentDetails?.duration);
			posts.push({ ...noCounts, remoteId: v.id, url: `https://www.youtube.com/watch?v=${v.id}`, caption: v.snippet.title, format: v.liveStreamingDetails ? 'Live' : s <= 180 ? 'Short' : 'Video', publishedAt: Date.parse(v.snippet.publishedAt),
				views: num(v.statistics?.viewCount), likes: num(v.statistics?.likeCount), comments: num(v.statistics?.commentCount) });
		}
		pageToken = list.nextPageToken ?? '';
	} while (pageToken && posts.length && posts.length < MAX_POSTS && posts[posts.length - 1].publishedAt > oldest());
	const handle = String(ch.snippet.customUrl ?? h).replace(/^@/, '');
	return { profile: { remoteId: ch.id, handle, name: ch.snippet.title, url: `https://www.youtube.com/channel/${ch.id}`, followers: num(ch.statistics.subscriberCount) ?? 0 }, posts };
};

// ── X (paid per read) ── Capped at 100 posts per sync, and never synced automatically.
export const fetchX: FetchAccount = async (t, { credentials: c }) => {
	if (!c?.key) throw new FriendlyError('Add an X bearer token first.');
	const h = t.handle.replace(/^@/, ''), init = { headers: { authorization: `Bearer ${c.key}` } };
	if (!/^\w{1,15}$/.test(h)) throw new FriendlyError('That does not look like an X username.');
	const u = (await getJson('X', query(`https://api.x.com/2/users/by/username/${h}`, { 'user.fields': 'public_metrics,name' }), init)).data;
	if (!u) throw new FriendlyError(`No X account is called @${h}.`);
	const res = await getJson('X', query(`https://api.x.com/2/users/${u.id}/tweets`, { max_results: 100, exclude: 'replies,retweets', 'tweet.fields': 'created_at,public_metrics,attachments,entities' }), init);
	const posts = (res.data ?? []).map((p: any): NewPost => {
		const m = p.public_metrics ?? {};
		return { ...noCounts, remoteId: p.id, url: `https://x.com/${u.username}/status/${p.id}`, caption: p.text, format: p.attachments?.media_keys ? 'Media' : p.attachments?.poll_ids ? 'Poll' : p.entities?.urls?.length ? 'Link' : 'Text', publishedAt: Date.parse(p.created_at),
			views: num(m.impression_count), likes: num(m.like_count), comments: num(m.reply_count), shares: (m.retweet_count ?? 0) + (m.quote_count ?? 0), saves: num(m.bookmark_count) };
	});
	return { profile: { remoteId: u.id, handle: u.username, name: u.name, url: `https://x.com/${u.username}`, followers: u.public_metrics?.followers_count ?? 0 }, posts };
};
