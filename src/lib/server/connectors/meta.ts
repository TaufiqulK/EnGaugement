import type { NewPost } from '../db';
import { FriendlyError, getJson, num, pool, query } from '../http';
import { MAX_POSTS, noCounts, oldest, scopesFor, type FetchAccount, type OAuth, type Session } from './types';

export const G = 'https://graph.facebook.com/v27.0';
const insight = (m: any, name: string) => num(m?.insights?.data?.find((d: any) => d.name === name)?.values?.[0]?.value);

export const metaOAuth: OAuth = {
	platforms: ['instagram', 'facebook'],
	scopes: ['pages_show_list', 'pages_read_engagement', 'read_insights', 'instagram_basic', 'instagram_manage_insights', 'business_management'],
	posting: ['pages_manage_posts', 'instagram_content_publish'],
	authorizeUrl(c, redirect_uri, ask) {
		return query('https://www.facebook.com/v27.0/dialog/oauth', { client_id: c.clientId, redirect_uri, state: ask.state, response_type: 'code', scope: scopesFor(this, ask.post).join(',') });
	},
	async exchange(c, code, redirect_uri) {
		const app = { client_id: c.clientId, client_secret: c.clientSecret };
		const short = await getJson('Meta', query(`${G}/oauth/access_token`, { ...app, redirect_uri, code }));
		const long = await getJson('Meta', query(`${G}/oauth/access_token`, { ...app, grant_type: 'fb_exchange_token', fb_exchange_token: short.access_token }));
		return { accessToken: long.access_token, expiresAt: Date.now() + (long.expires_in ?? 60 * 86400) * 1000 };
	},
	async canPost(s) {
		const { data } = await getJson('Meta', query(`${G}/me/permissions`, { access_token: s.accessToken }));
		const has = (p: string) => data?.some((d: { permission: string; status: string }) => d.permission === p && d.status === 'granted');
		// Instagram photos pass through the linked Page, so Instagram needs both permissions.
		return !has('pages_manage_posts') ? [] : has('instagram_content_publish') ? ['facebook', 'instagram'] : ['facebook'];
	},
	async discover(s) {
		const res = await getJson('Meta', query(`${G}/me/accounts`, {
			access_token: s.accessToken, limit: 100, fields: 'id,name,username,link,followers_count,access_token,instagram_business_account{id,username,name,followers_count}'
		}));
		s.pages = {}; s.igPages = {};
		const out: Awaited<ReturnType<OAuth['discover']>> = [];
		for (const p of res.data ?? []) {
			s.pages[p.id] = p.access_token;
			out.push({ platform: 'facebook', profile: { remoteId: p.id, handle: p.username ?? p.id, name: p.name, url: p.link ?? null, followers: p.followers_count ?? 0 } });
			const ig = p.instagram_business_account;
			if (ig) {
				s.igUserId ??= ig.id;
				s.igPages[ig.id] = p.id;
				out.push({ platform: 'instagram', profile: { remoteId: ig.id, handle: ig.username, name: ig.name || ig.username, url: `https://instagram.com/${ig.username}`, followers: ig.followers_count ?? 0 } });
			}
		}
		if (!out.length) throw new FriendlyError('That Meta login manages no Facebook Pages. Instagram accounts must be professional accounts linked to a Page.');
		return out;
	}
};

const igFormat = (m: any) => (m.media_product_type === 'REELS' ? 'Reel' : m.media_type === 'CAROUSEL_ALBUM' ? 'Carousel' : m.media_type === 'VIDEO' ? 'Video' : 'Photo');
const igPost = (m: any): NewPost => ({
	...noCounts, remoteId: m.id, url: m.permalink ?? null, caption: m.caption ?? '', format: igFormat(m), publishedAt: Date.parse(m.timestamp),
	likes: num(m.like_count), comments: num(m.comments_count), views: insight(m, 'views') ?? num(m.view_count),
	reach: insight(m, 'reach'), saves: insight(m, 'saved'), shares: insight(m, 'shares')
});

export const fetchInstagram: FetchAccount = async (t, { session }) => {
	if (!session) throw new FriendlyError('Connect your own Instagram first. Instagram only allows looking up other accounts through a logged-in professional account.');
	return t.isMine && t.remoteId ? ownInstagram(t.remoteId, session) : publicInstagram(t.handle, session);
};

async function ownInstagram(id: string, s: Session) {
	const auth = { access_token: s.accessToken };
	const p = await getJson('Instagram', query(`${G}/${id}`, { ...auth, fields: 'id,username,name,followers_count' }));
	const base = 'id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count';
	const posts: NewPost[] = [];
	let after = '';
	do {
		const page = (fields: string) => getJson('Instagram', query(`${G}/${id}/media`, { ...auth, limit: 50, fields, ...(after && { after }) }));
		// One old or unsupported post can make the insights expansion fail; fall back to public counts.
		const res = await page(`${base},insights.metric(views,reach,saved,shares)`).catch(() => page(base));
		posts.push(...(res.data ?? []).map(igPost));
		after = res.paging?.next ? res.paging.cursors.after : '';
	} while (after && posts.length < MAX_POSTS && posts[posts.length - 1].publishedAt > oldest());
	return { profile: { remoteId: id, handle: p.username, name: p.name || p.username, url: `https://instagram.com/${p.username}`, followers: p.followers_count ?? 0 }, posts };
}

/** Business Discovery: public numbers for any professional account, which is how rivals work. */
async function publicInstagram(handle: string, s: Session) {
	if (!s.igUserId) throw new FriendlyError('This Meta login has no professional Instagram account linked to a Page, which Instagram requires for looking up others.');
	if (!/^[\w.]{1,30}$/.test(handle)) throw new FriendlyError('That does not look like an Instagram username.');
	const posts: NewPost[] = [];
	let after = '', profile: any;
	do {
		const media = `media${after ? `.after(${after})` : ''}.limit(50){id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count,view_count}`;
		const res = await getJson('Instagram', query(`${G}/${s.igUserId}`, { access_token: s.accessToken, fields: `business_discovery.username(${handle}){id,username,name,followers_count,${media}}` }));
		profile = res.business_discovery;
		const batch = (profile.media?.data ?? []).map(igPost);
		posts.push(...batch);
		after = batch.length ? (profile.media?.paging?.cursors?.after ?? '') : '';
	} while (after && posts.length < MAX_POSTS && posts[posts.length - 1].publishedAt > oldest());
	return { profile: { remoteId: profile.id, handle: profile.username, name: profile.name || profile.username, url: `https://instagram.com/${profile.username}`, followers: profile.followers_count ?? 0 }, posts };
}

export const fetchFacebook: FetchAccount = async (t, { session }) => {
	const token = t.remoteId && session?.pages?.[t.remoteId];
	if (!token) throw new FriendlyError('Facebook only shares numbers for Pages you manage. Reconnect Meta and tick this Page.');
	const p = await getJson('Facebook', query(`${G}/${t.remoteId}`, { access_token: token, fields: 'id,name,username,link,followers_count' }));
	const base = 'id,message,created_time,permalink_url,shares,reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0),attachments{media_type}';
	const posts: NewPost[] = [];
	let after = '';
	do {
		const page = (fields: string) => getJson('Facebook', query(`${G}/${t.remoteId}/posts`, { access_token: token, limit: 50, fields, ...(after && { after }) }));
		const res = await page(`${base},insights.metric(post_media_view,post_total_media_view_unique)`).catch(() => page(base));
		for (const m of res.data ?? []) {
			const type = m.attachments?.data?.[0]?.media_type ?? 'text';
			posts.push({
				...noCounts, remoteId: m.id, url: m.permalink_url ?? null, caption: m.message ?? '', publishedAt: Date.parse(m.created_time),
				format: ({ photo: 'Photo', video: 'Video', album: 'Album', link: 'Link' } as Record<string, string>)[type] ?? 'Text',
				likes: num(m.reactions?.summary?.total_count), comments: num(m.comments?.summary?.total_count), shares: m.shares?.count ?? 0,
				views: insight(m, 'post_media_view'), reach: insight(m, 'post_total_media_view_unique')
			});
		}
		after = res.paging?.next ? res.paging.cursors.after : '';
	} while (after && posts.length < MAX_POSTS && posts[posts.length - 1].publishedAt > oldest());
	return { profile: { remoteId: p.id, handle: p.username ?? p.id, name: p.name, url: p.link ?? null, followers: p.followers_count ?? 0 }, posts };
};

export const T = 'https://graph.threads.com';
export const threadsOAuth: OAuth = {
	platforms: ['threads'], scopes: ['threads_basic', 'threads_manage_insights'], posting: ['threads_content_publish'],
	authorizeUrl(c, redirect_uri, ask) {
		return query('https://threads.com/oauth/authorize', { client_id: c.clientId, redirect_uri, state: ask.state, response_type: 'code', scope: scopesFor(this, ask.post).join(',') });
	},
	async exchange(c, code, redirect_uri) {
		const short = await getJson('Threads', `${T}/oauth/access_token`, { method: 'POST', body: new URLSearchParams({ client_id: c.clientId, client_secret: c.clientSecret, grant_type: 'authorization_code', redirect_uri, code }) });
		const long = await getJson('Threads', query(`${T}/access_token`, { grant_type: 'th_exchange_token', client_secret: c.clientSecret, access_token: short.access_token }));
		return { accessToken: long.access_token, expiresAt: Date.now() + long.expires_in * 1000 };
	},
	async refresh(_, s) {
		const r = await getJson('Threads', query(`${T}/refresh_access_token`, { grant_type: 'th_refresh_token', access_token: s.accessToken }));
		return { ...s, accessToken: r.access_token, expiresAt: Date.now() + r.expires_in * 1000 };
	},
	async discover(s) { return [{ platform: 'threads', profile: await threadsProfile(s) }]; }
};
async function threadsProfile(s: Session) {
	const me = await getJson('Threads', query(`${T}/v1.0/me`, { fields: 'id,username,name', access_token: s.accessToken }));
	const f = await getJson('Threads', query(`${T}/v1.0/${me.id}/threads_insights`, { metric: 'followers_count', access_token: s.accessToken }));
	return { remoteId: String(me.id), handle: me.username, name: me.name || me.username, url: `https://threads.com/@${me.username}`, followers: f.data?.[0]?.total_value?.value ?? 0 };
}
export const fetchThreads: FetchAccount = async (t, { session }) => {
	if (!session) throw new FriendlyError('Threads only shares numbers for accounts you log in with.');
	const raw: any[] = [];
	let after = '';
	do {
		const res = await getJson('Threads', query(`${T}/v1.0/me/threads`, { fields: 'id,text,timestamp,permalink,media_type', limit: 50, access_token: session.accessToken, ...(after && { after }) }));
		raw.push(...(res.data ?? []));
		after = res.paging?.next ? res.paging.cursors.after : '';
	} while (after && raw.length < MAX_POSTS && Date.parse(raw[raw.length - 1].timestamp) > oldest());
	const posts = await pool(raw.filter((m) => m.media_type !== 'REPOST_FACADE'), 6, async (m): Promise<NewPost> => {
		const i = await getJson('Threads', query(`${T}/v1.0/${m.id}/insights`, { metric: 'views,likes,replies,reposts,quotes,shares', access_token: session.accessToken })).catch(() => null);
		const v = (n: string) => num(i?.data?.find((d: any) => d.name === n)?.values?.[0]?.value);
		const format = ({ TEXT_POST: 'Text', IMAGE: 'Image', VIDEO: 'Video', CAROUSEL_ALBUM: 'Carousel' } as Record<string, string>)[m.media_type] ?? 'Text';
		const shares = i ? (v('reposts') ?? 0) + (v('quotes') ?? 0) + (v('shares') ?? 0) : null;
		return { ...noCounts, remoteId: m.id, url: m.permalink ?? null, caption: m.text ?? '', format, publishedAt: Date.parse(m.timestamp), views: v('views'), likes: v('likes'), comments: v('replies'), shares };
	});
	void t;
	return { profile: await threadsProfile(session), posts };
};
