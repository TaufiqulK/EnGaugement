// Publishing: one function per platform, each taking the same draft and returning the new post's address.
import type { Postable } from '$lib/post/rules';
import { call, FriendlyError, getJson, pool, query } from '../http';
import { li } from './logins';
import { G, T } from './meta';
import { publicHost } from './open';
import type { Session } from './types';

export interface Photo { data: Blob; alt: string; width: number; height: number }
export interface Outgoing { text: string; photos: Photo[]; board?: string; title?: string; link?: string }
export interface Via {
	session: Session;
	remoteId: string;
	handle: string;
	/** Stays the same when a failed post is tried again, so platforms that support it can ignore a repeat. */
	key: string;
	/** A Facebook Page that can hold photos for Instagram and Threads, which only accept photos by address. */
	page?: { id: string; token: string };
}
export type Publish = (p: Outgoing, via: Via) => Promise<{ url: string | null }>;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const upload = { timeout: 90_000 };
const post = (fields: Record<string, string>): RequestInit => ({ method: 'POST', body: new URLSearchParams(fields) });
const json = (s: Session, body: unknown, headers: Record<string, string> = {}): RequestInit => ({ method: 'POST', headers: { authorization: `Bearer ${s.accessToken}`, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
const firstLink = (s: string) => s.match(/https?:\/\/[^\s<>"]+/i)?.[0].replace(/[.,;:!?)\]]+$/, '');

// ── Facebook ──
async function facebookPhoto(photo: Photo, page: NonNullable<Via['page']>, extra: Record<string, string> = {}): Promise<string> {
	const f = new FormData();
	f.set('source', photo.data, 'photo.jpg');
	for (const [k, v] of Object.entries({ published: 'false', access_token: page.token, ...(photo.alt && { alt_text_custom: photo.alt }), ...extra })) f.set(k, v);
	return (await getJson('Facebook', `${G}/${page.id}/photos`, { method: 'POST', body: f }, upload)).id;
}
const facebook: Publish = async ({ text, photos }, { page }) => {
	if (!page) throw new FriendlyError('Reconnect Meta and tick this Page to post to it.');
	const ids = await pool(photos, 3, (p) => facebookPhoto(p, page)), link = ids.length ? undefined : firstLink(text);
	const attached = Object.fromEntries(ids.map((id, i) => [`attached_media[${i}]`, JSON.stringify({ media_fbid: id })]));
	const r = await getJson('Facebook', `${G}/${page.id}/feed`, post({ access_token: page.token, message: text, ...(link && { link }), ...attached }), { once: true });
	return { url: `https://www.facebook.com/${r.id}` };
};
/** Holds a photo on the Page, unpublished and temporary, and returns an address Meta's other apps can read. */
async function hostPhoto(who: string, photo: Photo, page: Via['page']): Promise<string> {
	if (!page) throw new FriendlyError(`${who} can only take photos once a Facebook Page is connected for posting.`);
	const id = await facebookPhoto(photo, page, { temporary: 'true' });
	const r = await getJson(who, query(`${G}/${id}`, { fields: 'images', access_token: page.token }));
	const best = (r.images ?? []).sort((a: { width: number }, b: { width: number }) => b.width - a.width)[0]?.source;
	if (!best) throw new FriendlyError(`Facebook did not hand back an address for the photo, so it could not be passed to ${who}.`);
	return best;
}

// ── Instagram and Threads ── Both build a container first, wait for it, then publish it.
async function ready(who: string, address: string, field: 'status' | 'status_code', token: string, wait: number) {
	for (let waited = 0; waited < 90_000; ) {
		const r = await getJson(who, query(address, { fields: field === 'status' ? 'status,error_message' : 'status_code', access_token: token }));
		if (r[field] === 'FINISHED') return;
		if (r[field] === 'ERROR' || r[field] === 'EXPIRED') throw new FriendlyError(`${who} could not process the photo.${r.error_message ? ` It said: “${r.error_message}”` : ''}`);
		await sleep(wait);
		waited += Math.max(wait, 1);
		wait = Math.min(wait * 1.5, 10_000);
	}
	throw new FriendlyError(`${who} is taking too long to process the photos. Nothing was posted.`);
}
export const pace = { wait: 1500 };

const instagram: Publish = async ({ text, photos }, { session: s, remoteId, handle, page }) => {
	const token = page?.token ?? s.accessToken, who = 'Instagram';
	const make = async (fields: Record<string, string>): Promise<string> => {
		const { id } = await getJson(who, `${G}/${remoteId}/media`, post({ access_token: token, ...fields }), { retry: false, timeout: 60_000 });
		await ready(who, `${G}/${id}`, 'status_code', token, pace.wait);
		return id;
	};
	const urls = await pool(photos, 3, (p) => hostPhoto(who, p, page));
	const alt = (i: number): Record<string, string> => (photos[i].alt ? { alt_text: photos[i].alt } : {});
	const container = urls.length === 1
		? await make({ image_url: urls[0], caption: text, ...alt(0) })
		: await make({ media_type: 'CAROUSEL', caption: text, children: (await pool(urls, 3, (image_url, i) => make({ image_url, is_carousel_item: 'true', ...alt(i) }))).join(',') });
	const { id } = await getJson(who, `${G}/${remoteId}/media_publish`, post({ access_token: token, creation_id: container }), { once: true });
	const seen = await getJson(who, query(`${G}/${id}`, { fields: 'permalink', access_token: token })).catch(() => null);
	return { url: seen?.permalink ?? `https://instagram.com/${handle}` };
};

const threads: Publish = async ({ text, photos }, { session: s, remoteId, handle, page }) => {
	const token = s.accessToken, who = 'Threads';
	const make = async (fields: Record<string, string>): Promise<string> => {
		const { id } = await getJson(who, `${T}/v1.0/${remoteId}/threads`, post({ access_token: token, ...fields }), { retry: false, timeout: 60_000 });
		await ready(who, `${T}/v1.0/${id}`, 'status', token, pace.wait);
		return id;
	};
	const urls = await pool(photos, 3, (p) => hostPhoto(who, p, page));
	const alt = (i: number): Record<string, string> => (photos[i].alt ? { alt_text: photos[i].alt } : {});
	const container = !urls.length ? await make({ media_type: 'TEXT', text })
		: urls.length === 1 ? await make({ media_type: 'IMAGE', image_url: urls[0], text, ...alt(0) })
		: await make({ media_type: 'CAROUSEL', text, children: (await pool(urls, 3, (image_url, i) => make({ media_type: 'IMAGE', image_url, is_carousel_item: 'true', ...alt(i) }))).join(',') });
	const { id } = await getJson(who, `${T}/v1.0/${remoteId}/threads_publish`, post({ access_token: token, creation_id: container }), { once: true });
	const seen = await getJson(who, query(`${T}/v1.0/${id}`, { fields: 'permalink', access_token: token })).catch(() => null);
	return { url: seen?.permalink ?? `https://threads.com/@${handle}` };
};

// ── LinkedIn ──
/** LinkedIn reads some characters as markup, so they are escaped, and hashtags get their own form. */
export const littleText = (s: string) =>
	s.split(/((?<![\p{L}\p{N}_&/])#[\p{L}\p{N}_]+)/u).map((part, i) => {
		const safe = (t: string) => t.replace(/[\\|{}@[\]()<>#*_~]/g, '\\$&');
		return i % 2 ? `{hashtag|\\#|${safe(part.slice(1))}}` : safe(part);
	}).join('');
const LI = 'https://api.linkedin.com/rest';
const linkedin: Publish = async ({ text, photos }, { session: s, remoteId }) => {
	const author = `urn:li:organization:${remoteId}`, who = 'LinkedIn', headers = li(s).headers;
	const images = await pool(photos, 3, async (p) => {
		const { value } = await getJson(who, `${LI}/images?action=initializeUpload`, json(s, { initializeUploadRequest: { owner: author } }, headers));
		await call(who, value.uploadUrl, { method: 'PUT', headers: { authorization: `Bearer ${s.accessToken}`, 'content-type': 'image/jpeg' }, body: p.data }, upload);
		return { id: value.image as string, ...(p.alt && { altText: p.alt }) };
	});
	const content = images.length === 1 ? { content: { media: images[0] } } : images.length ? { content: { multiImage: { images } } } : {};
	const r = await call(who, `${LI}/posts`, json(s, {
		author, commentary: littleText(text), visibility: 'PUBLIC', distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
		...content, lifecycleState: 'PUBLISHED', isReshareDisabledByAuthor: false
	}, headers), { once: true });
	const id = r.headers.get('x-restli-id');
	return { url: id ? `https://www.linkedin.com/feed/update/${id}` : null };
};

// ── X ──
const X = 'https://api.x.com/2';
const x: Publish = async ({ text, photos }, { session: s, handle, key }) => {
	const media_ids = await pool(photos, 2, async (p) => {
		const f = new FormData();
		f.set('media', p.data, 'photo.jpg');
		f.set('media_category', 'tweet_image');
		const { data } = await getJson('X', `${X}/media/upload`, { method: 'POST', headers: { authorization: `Bearer ${s.accessToken}` }, body: f }, upload);
		// A missing description should not stop the post.
		if (p.alt) await call('X', `${X}/media/metadata`, json(s, { id: data.id, metadata: { alt_text: { text: p.alt } } })).catch(() => null);
		return data.id as string;
	});
	const { data } = await getJson('X', `${X}/tweets`, json(s, { ...(text && { text }), ...(media_ids.length && { media: { media_ids } }) }, { 'idempotency-key': key }), { once: true });
	return { url: `https://x.com/${handle}/status/${data.id}` };
};

// ── Bluesky ──
const BS = 'https://bsky.social/xrpc';
export const blueskyLogin = (identifier: string, password: string) =>
	getJson('Bluesky', `${BS}/com.atproto.server.createSession`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier, password }) }, { retry: false });

/** Bluesky needs to be told where links, hashtags and mentions are, counted in bytes. */
export async function facets(text: string, did: (handle: string) => Promise<string | null>) {
	const found = Array.from(text.matchAll(/https?:\/\/[^\s<>"]+|(?<![\p{L}\p{N}_&/])#[\p{L}\p{N}_]*\p{L}[\p{L}\p{N}_]*|(?<![\w@.])@(?:[a-z0-9-]+\.)+[a-z]{2,}/giu), async (m) => {
		const part = m[0].startsWith('http') ? m[0].replace(/[.,;:!?)\]]+$/, '') : m[0], start = Buffer.byteLength(text.slice(0, m.index));
		const index = { byteStart: start, byteEnd: start + Buffer.byteLength(part) }, $type = (k: string) => `app.bsky.richtext.facet#${k}`;
		if (part[0] === '#') return { index, features: [{ $type: $type('tag'), tag: part.slice(1) }] };
		if (part[0] !== '@') return URL.canParse(part) ? { index, features: [{ $type: $type('link'), uri: part }] } : null;
		const who = await did(part.slice(1));
		return who ? { index, features: [{ $type: $type('mention'), did: who }] } : null;
	});
	return (await Promise.all(found)).filter((f) => f !== null);
}
const bluesky: Publish = async ({ text, photos }, { session: s, remoteId }) => {
	const me = await blueskyLogin(remoteId, s.accessToken), auth = { authorization: `Bearer ${me.accessJwt}` };
	const images = await pool(photos, 3, async (p) => {
		const { blob } = await getJson('Bluesky', `${BS}/com.atproto.repo.uploadBlob`, { method: 'POST', headers: { ...auth, 'content-type': 'image/jpeg' }, body: p.data }, upload);
		return { image: blob, alt: p.alt, aspectRatio: { width: p.width, height: p.height } };
	});
	const marks = await facets(text, (handle) => getJson('Bluesky', query(`${BS}/com.atproto.identity.resolveHandle`, { handle })).then((r) => r.did, () => null));
	const embed = !images.length ? {} : images.length <= 4
		? { embed: { $type: 'app.bsky.embed.images', images } }
		: { embed: { $type: 'app.bsky.embed.gallery', items: images.map((i) => ({ $type: 'app.bsky.embed.gallery#image', ...i })) } };
	const record = { $type: 'app.bsky.feed.post', text, createdAt: new Date().toISOString(), ...(marks.length && { facets: marks }), ...embed };
	const r = await getJson('Bluesky', `${BS}/com.atproto.repo.createRecord`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ repo: me.did, collection: 'app.bsky.feed.post', record }) }, { once: true });
	return { url: `https://bsky.app/profile/${me.handle}/post/${String(r.uri).split('/').pop()}` };
};

// ── Mastodon ──
const mastodon: Publish = async ({ text, photos }, { session: s, key }) => {
	if (!s.host) throw new FriendlyError('Log in to Mastodon again.');
	await publicHost(s.host);
	const base = `https://${s.host}/api`, auth = { authorization: `Bearer ${s.accessToken}` }, who = 'Mastodon';
	const ids = await pool(photos, 2, async (p) => {
		const f = new FormData();
		f.set('file', p.data, 'photo.jpg');
		if (p.alt) f.set('description', p.alt);
		const r = await call(who, `${base}/v2/media`, { method: 'POST', headers: auth, body: f, redirect: 'error' }, upload);
		for (let n = 0, status = r.status; status !== 200; n++) {
			if (n > 30) throw new FriendlyError('Mastodon is taking too long to process the photos. Nothing was posted.');
			await sleep(pace.wait);
			({ status } = await call(who, `${base}/v1/media/${encodeURIComponent(r.body.id)}`, { headers: auth, redirect: 'error' }));
		}
		return String(r.body.id);
	});
	const r = await getJson(who, `${base}/v1/statuses`, { ...json(s, { status: text, media_ids: ids, visibility: 'public' }, { 'idempotency-key': key }), redirect: 'error' }, { once: true });
	return { url: /^https:/.test(r.url) ? r.url : null };
};

// ── Pinterest ──
const PI = 'https://api.pinterest.com/v5';
export async function pinterestBoards(s: Session): Promise<{ id: string; name: string }[]> {
	const out: { id: string; name: string }[] = [];
	let bookmark = '';
	do {
		const r = await getJson('Pinterest', query(`${PI}/boards`, { page_size: 100, ...(bookmark && { bookmark }) }), { headers: { authorization: `Bearer ${s.accessToken}` } });
		out.push(...(r.items ?? []).map((b: { id: string; name: string }) => ({ id: b.id, name: b.name })));
		bookmark = r.bookmark ?? '';
	} while (bookmark && out.length < 500);
	return out;
}
const pinterest: Publish = async ({ text, photos, board, title, link }, { session: s }) => {
	const images = await pool(photos, 2, async (p) => ({ content_type: 'image/jpeg', data: Buffer.from(await p.data.arrayBuffer()).toString('base64') }));
	const media_source = images.length === 1 ? { source_type: 'image_base64', ...images[0] } : { source_type: 'multiple_image_base64', items: images };
	const r = await getJson('Pinterest', `${PI}/pins`, json(s, { board_id: board, media_source, description: text, ...(title && { title }), ...(link && { link }), ...(photos[0].alt && { alt_text: photos[0].alt.slice(0, 500) }) }), { once: true });
	return { url: `https://www.pinterest.com/pin/${r.id}/` };
};

export const PUBLISH: Record<Postable, Publish> = { instagram, facebook, linkedin, x, threads, bluesky, mastodon, pinterest };
