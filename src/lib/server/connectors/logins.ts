// TikTok, LinkedIn, Pinterest and X: accounts you own, through their official logins.
import { createHash } from 'node:crypto';
import type { NewPost } from '../db';
import { FriendlyError, form, getJson, num, query } from '../http';
import { MAX_POSTS, noCounts, oldest, scopesFor, type FetchAccount, type OAuth, type Profile, type Session } from './types';

const bearer = (s: Session, extra: Record<string, string> = {}) => ({ headers: { authorization: `Bearer ${s.accessToken}`, ...extra } });
const needLogin = (who: string) => new FriendlyError(`${who} only shares numbers for accounts you log in with. Reconnect it, or import a CSV.`);
const session = (r: any, old?: Session): Session => ({ ...old, accessToken: r.access_token, refreshToken: r.refresh_token ?? old?.refreshToken, expiresAt: Date.now() + (r.expires_in ?? 3600) * 1000, scope: r.scope ?? old?.scope });

// ── TikTok ──
const TT = 'https://open.tiktokapis.com/v2';
export const tiktokOAuth: OAuth = {
	platforms: ['tiktok'], scopes: ['user.info.basic', 'user.info.profile', 'user.info.stats', 'video.list'],
	authorizeUrl(c, redirect_uri, ask) {
		return query('https://www.tiktok.com/v2/auth/authorize/', { client_key: c.clientId, redirect_uri, state: ask.state, response_type: 'code', scope: scopesFor(this, ask.post).join(',') });
	},
	async exchange(c, code, redirect_uri) {
		const r = await getJson('TikTok', `${TT}/oauth/token/`, form({ client_key: c.clientId, client_secret: c.clientSecret, code, grant_type: 'authorization_code', redirect_uri }));
		if (!r.access_token) throw new FriendlyError(`TikTok refused the login: ${r.error_description ?? 'no reason given'}`);
		return session(r);
	},
	async refresh(c, s) {
		const r = await getJson('TikTok', `${TT}/oauth/token/`, form({ client_key: c.clientId, client_secret: c.clientSecret, grant_type: 'refresh_token', refresh_token: s.refreshToken ?? '' }));
		if (!r.access_token) throw new FriendlyError('The TikTok login has expired. Connect it again.');
		return session(r, s);
	},
	async discover(s) { return [{ platform: 'tiktok', profile: await tiktokProfile(s) }]; }
};
async function tiktokProfile(s: Session): Promise<Profile> {
	const { data } = await getJson('TikTok', query(`${TT}/user/info/`, { fields: 'open_id,display_name,username,profile_deep_link,follower_count' }), bearer(s));
	const u = data.user;
	return { remoteId: u.open_id, handle: u.username ?? u.display_name, name: u.display_name, url: u.profile_deep_link ?? null, followers: u.follower_count ?? 0 };
}
export const fetchTiktok: FetchAccount = async (_, { session: s }) => {
	if (!s) throw needLogin('TikTok');
	const posts: NewPost[] = [];
	let cursor: number | undefined, more = true;
	while (more && posts.length < MAX_POSTS) {
		const { data } = await getJson('TikTok', query(`${TT}/video/list/`, { fields: 'id,title,video_description,create_time,share_url,duration,view_count,like_count,comment_count,share_count' }),
			{ method: 'POST', ...bearer(s, { 'content-type': 'application/json' }), body: JSON.stringify({ max_count: 20, ...(cursor && { cursor }) }) });
		for (const v of data.videos ?? [])
			posts.push({ ...noCounts, remoteId: v.id, url: v.share_url ?? null, caption: v.video_description || v.title || '', format: v.duration ? 'Video' : 'Photo mode', publishedAt: v.create_time * 1000,
				views: num(v.view_count), likes: num(v.like_count), comments: num(v.comment_count), shares: num(v.share_count) });
		cursor = data.cursor;
		more = data.has_more && !!data.videos?.length && posts[posts.length - 1].publishedAt > oldest();
	}
	return { profile: await tiktokProfile(s), posts };
};

// ── LinkedIn ──
const LI = 'https://api.linkedin.com/rest';
export const li = (s: Session, extra: Record<string, string> = {}) => bearer(s, { 'Linkedin-Version': '202611', 'X-Restli-Protocol-Version': '2.0.0', ...extra });
export const linkedinOAuth: OAuth = {
	platforms: ['linkedin'], scopes: ['r_organization_social', 'rw_organization_admin'], posting: ['w_organization_social'],
	authorizeUrl(c, redirect_uri, ask) {
		return query('https://www.linkedin.com/oauth/v2/authorization', { client_id: c.clientId, redirect_uri, state: ask.state, response_type: 'code', scope: scopesFor(this, ask.post).join(' ') });
	},
	async exchange(c, code, redirect_uri) {
		return session(await getJson('LinkedIn', 'https://www.linkedin.com/oauth/v2/accessToken', form({ grant_type: 'authorization_code', code, redirect_uri, client_id: c.clientId, client_secret: c.clientSecret })));
	},
	async refresh(c, s) {
		if (!s.refreshToken) throw new FriendlyError('The LinkedIn login has expired. Connect it again.');
		return session(await getJson('LinkedIn', 'https://www.linkedin.com/oauth/v2/accessToken', form({ grant_type: 'refresh_token', refresh_token: s.refreshToken, client_id: c.clientId, client_secret: c.clientSecret })), s);
	},
	async discover(s) {
		const acl = await getJson('LinkedIn', `${LI}/organizationAcls?q=roleAssignee&role=ADMINISTRATOR&state=APPROVED&count=50`, li(s));
		const ids: string[] = (acl.elements ?? []).map((e: any) => String(e.organization ?? e.organizationTarget).split(':').pop());
		if (!ids.length) throw new FriendlyError('That LinkedIn login is not an administrator of any company page.');
		return Promise.all(ids.map(async (id) => ({ platform: 'linkedin' as const, profile: await linkedinProfile(id, s) })));
	}
};
async function linkedinProfile(id: string, s: Session): Promise<Profile> {
	const [org, size] = await Promise.all([
		getJson('LinkedIn', `${LI}/organizations/${id}`, li(s)),
		getJson('LinkedIn', `${LI}/networkSizes/${encodeURIComponent(`urn:li:organization:${id}`)}?edgeType=COMPANY_FOLLOWED_BY_MEMBER`, li(s))
	]);
	return { remoteId: id, handle: org.vanityName ?? id, name: org.localizedName ?? org.vanityName ?? id, url: `https://www.linkedin.com/company/${org.vanityName ?? id}`, followers: size.firstDegreeSize ?? 0 };
}
/** LinkedIn hands text back in its own markup. */
export const plainText = (s: string) => s.replace(/\{hashtag\|\\?#\|([^}]*)\}/g, '#$1').replace(/@\[((?:\\.|[^\]])*)\]\(urn:[^)]*\)/g, '$1').replace(/\\([\\|{}@[\]()<>#*_~])/g, '$1');
export const fetchLinkedin: FetchAccount = async (t, { session: s }) => {
	if (!s || !t.remoteId) throw needLogin('LinkedIn');
	const author = encodeURIComponent(`urn:li:organization:${t.remoteId}`);
	const raw: any[] = [];
	for (let start = 0; start < MAX_POSTS; start += 50) {
		const res = await getJson('LinkedIn', `${LI}/posts?q=author&author=${author}&count=50&start=${start}&sortBy=CREATED`, li(s, { 'X-RestLi-Method': 'FINDER' }));
		raw.push(...(res.elements ?? []));
		if ((res.elements?.length ?? 0) < 50) break;
	}
	const stats = new Map<string, any>();
	for (const [kind, param] of [['share', 'shares'], ['ugcPost', 'ugcPosts']]) {
		const ids = raw.map((p) => p.id as string).filter((id) => id.startsWith(`urn:li:${kind}:`));
		for (let i = 0; i < ids.length; i += 20) {
			const batch = ids.slice(i, i + 20).map(encodeURIComponent);
			const url = `${LI}/organizationalEntityShareStatistics?q=organizationalEntity&organizationalEntity=${author}&`;
			// LinkedIn documents shares as List(...) but ugcPosts as an indexed list, so accept either.
			const res = await getJson('LinkedIn', `${url}${param}=List(${batch.join(',')})`, li(s))
				.catch(() => getJson('LinkedIn', url + batch.map((id, n) => `${param}[${n}]=${id}`).join('&'), li(s)));
			for (const e of res.elements ?? []) stats.set(e.share ?? e.ugcPost, e.totalShareStatistics);
		}
	}
	const posts = raw.map((p): NewPost => {
		// LinkedIn leaves out posts with no activity, so a missing entry really is zero.
		const c = stats.get(p.id) ?? {}, k = p.content ?? {};
		const format = k.multiImage ? 'Multi-image' : k.article ? 'Article' : k.poll ? 'Poll' : k.media?.id?.includes(':video:') ? 'Video' : k.media?.id?.includes(':document:') ? 'Document' : k.media ? 'Image' : 'Text';
		return { ...noCounts, remoteId: p.id, url: `https://www.linkedin.com/feed/update/${p.id}`, caption: plainText(p.commentary ?? ''), format, publishedAt: p.publishedAt ?? p.createdAt,
			views: c.impressionCount ?? 0, reach: c.uniqueImpressionsCount ?? 0, likes: c.likeCount ?? 0, comments: c.commentCount ?? 0, shares: c.shareCount ?? 0, clicks: c.clickCount ?? 0 };
	});
	return { profile: await linkedinProfile(t.remoteId, s), posts };
};

// ── Pinterest ──
const PI = 'https://api.pinterest.com/v5';
const basic = (c: Record<string, string>, data: Record<string, string>): RequestInit => ({
	method: 'POST', body: new URLSearchParams(data),
	headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: `Basic ${Buffer.from(`${c.clientId}:${c.clientSecret}`).toString('base64')}` }
});
export const pinterestOAuth: OAuth = {
	platforms: ['pinterest'], scopes: ['user_accounts:read', 'pins:read', 'boards:read'], posting: ['pins:write', 'boards:write'],
	authorizeUrl(c, redirect_uri, ask) {
		return query('https://www.pinterest.com/oauth/', { client_id: c.clientId, redirect_uri, state: ask.state, response_type: 'code', scope: scopesFor(this, ask.post).join(',') });
	},
	async exchange(c, code, redirect_uri) { return session(await getJson('Pinterest', `${PI}/oauth/token`, basic(c, { grant_type: 'authorization_code', code, redirect_uri }))); },
	async refresh(c, s) { return session(await getJson('Pinterest', `${PI}/oauth/token`, basic(c, { grant_type: 'refresh_token', refresh_token: s.refreshToken ?? '' })), s); },
	async discover(s) { return [{ platform: 'pinterest', profile: await pinterestProfile(s) }]; }
};
async function pinterestProfile(s: Session): Promise<Profile> {
	const u = await getJson('Pinterest', `${PI}/user_account`, bearer(s));
	return { remoteId: u.id ?? u.username, handle: u.username, name: u.business_name || u.username, url: `https://www.pinterest.com/${u.username}/`, followers: u.follower_count ?? 0 };
}
export const fetchPinterest: FetchAccount = async (_, { session: s }) => {
	if (!s) throw needLogin('Pinterest');
	const posts: NewPost[] = [];
	let bookmark = '';
	do {
		const res = await getJson('Pinterest', query(`${PI}/pins`, { page_size: 100, pin_metrics: 'true', ...(bookmark && { bookmark }) }), bearer(s));
		for (const p of res.items ?? []) {
			const m = p.pin_metrics?.lifetime_metrics ?? p.pin_metrics?.all_time ?? p.pin_metrics?.['90d'] ?? {};
			const type = p.media?.media_type;
			posts.push({ ...noCounts, remoteId: p.id, url: `https://www.pinterest.com/pin/${p.id}/`, caption: p.title || p.description || '', format: type === 'video' ? 'Video pin' : String(type).startsWith('multiple') ? 'Carousel pin' : 'Image pin', publishedAt: Date.parse(p.created_at + (/[Z+]/.test(p.created_at) ? '' : 'Z')),
				views: num(m.impression), saves: num(m.save), clicks: num(m.outbound_click ?? m.clickthrough), likes: num(m.reaction ?? m.total_reactions), comments: num(m.comment ?? m.total_comments) });
		}
		bookmark = res.bookmark ?? '';
	} while (bookmark && posts.length < MAX_POSTS);
	return { profile: await pinterestProfile(s), posts };
};

// ── X, for posting ── Reading numbers uses the app's bearer token instead; see open.ts.
const XA = 'https://api.x.com/2';
export const xOAuth: OAuth = {
	platforms: ['x'], scopes: ['tweet.read', 'users.read', 'offline.access'], posting: ['tweet.write', 'media'],
	authorizeUrl(c, redirect_uri, ask) {
		return query('https://x.com/i/oauth2/authorize', { client_id: c.clientId, redirect_uri, state: ask.state, response_type: 'code', scope: scopesFor(this, true).join(' '),
			code_challenge: createHash('sha256').update(ask.verifier).digest('base64url'), code_challenge_method: 'S256' });
	},
	async exchange(c, code, redirect_uri, code_verifier) { return session(await getJson('X', `${XA}/oauth2/token`, basic(c, { grant_type: 'authorization_code', code, redirect_uri, code_verifier }), { retry: false })); },
	// X swaps the refresh token each time, so this must never be sent twice.
	async refresh(c, s) { return session(await getJson('X', `${XA}/oauth2/token`, basic(c, { grant_type: 'refresh_token', refresh_token: s.refreshToken ?? '' }), { retry: false }), s); },
	async discover(s) {
		const { data: u } = await getJson('X', query(`${XA}/users/me`, { 'user.fields': 'public_metrics,name' }), bearer(s));
		return [{ platform: 'x', profile: { remoteId: u.id, handle: u.username, name: u.name, url: `https://x.com/${u.username}`, followers: u.public_metrics?.followers_count ?? 0 } }];
	}
};
