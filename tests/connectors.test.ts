import { afterEach, expect, test, vi } from 'vitest';
import assert from 'node:assert/strict';
import { fetchFacebook, fetchInstagram, fetchThreads, metaOAuth } from '../src/lib/server/connectors/meta';
import { fetchTiktok } from '../src/lib/server/connectors/logins';
import { fetchMastodon, fetchX, fetchYoutube } from '../src/lib/server/connectors/open';

/** Answers requests from a list of [part of the address, response]. Unknown addresses fail loudly. */
function serve(routes: [string, unknown | ((url: string) => unknown)][]) {
	const asked: string[] = [];
	vi.stubGlobal('fetch', async (u: string | URL) => {
		const url = decodeURIComponent(String(u)); asked.push(url);
		const hit = routes.find(([part]) => url.includes(part));
		if (!hit) throw new Error(`unexpected ${url}`);
		const body = typeof hit[1] === 'function' ? (hit[1] as (u: string) => unknown)(url) : hit[1];
		return body instanceof Response ? body : new Response(JSON.stringify(body));
	});
	return asked;
}
afterEach(() => vi.unstubAllGlobals());
const session = { accessToken: 't' }, when = '2026-12-01T10:00:00+0000', at = Date.UTC(2026, 11, 1, 10);
const refuse = () => new Response(JSON.stringify({ error: { message: 'Unsupported' } }), { status: 400 });
const metric = (name: string, value: number) => ({ name, values: [{ value }] });

test('Meta login finds Pages and the Instagram accounts linked to them', async () => {
	serve([['/me/accounts', { data: [{ id: '1', name: 'Shop', access_token: 'page-token', followers_count: 5, instagram_business_account: { id: '9', username: 'shop', followers_count: 70 } }, { id: '2', name: 'Other', access_token: 'p2' }] }]]);
	const s: Parameters<typeof metaOAuth.discover>[0] = { accessToken: 't' }, found = await metaOAuth.discover(s);
	assert.deepEqual(found.map((f) => [f.platform, f.profile.handle, f.profile.followers]), [['facebook', '1', 5], ['instagram', 'shop', 70], ['facebook', '2', 0]]);
	assert.equal(s.pages!['1'], 'page-token'); assert.equal(s.igUserId, '9');
	serve([['/me/accounts', { data: [] }]]);
	await assert.rejects(metaOAuth.discover({ accessToken: 't' }), /manages no Facebook Pages/);
});

test('own Instagram reads private numbers, and falls back to public ones if they are refused', async () => {
	const m = { id: '5', caption: 'Hi', media_type: 'VIDEO', media_product_type: 'REELS', permalink: 'https://i.test/5', timestamp: when, like_count: 10, comments_count: 2 };
	const me = { id: '9', username: 'shop', followers_count: 70 }, target = { remoteId: '9', handle: 'shop', isMine: true };
	serve([['/media?', { data: [{ ...m, insights: { data: [metric('views', 400), metric('reach', 300), metric('saved', 6), metric('shares', 3)] } }] }], ['/9?', me]]);
	const [full] = (await fetchInstagram(target, { session })).posts;
	expect(full).toMatchObject({ format: 'Reel', publishedAt: at, views: 400, reach: 300, saves: 6, shares: 3, likes: 10 });
	serve([['insights.metric', refuse], ['/media?', { data: [m] }], ['/9?', me]]);
	const [basic] = (await fetchInstagram(target, { session })).posts;
	expect(basic).toMatchObject({ likes: 10, comments: 2, views: null, reach: null });
});

test('rival Instagram goes through Business Discovery and follows the pages', async () => {
	const item = (id: string) => ({ id, media_type: 'CAROUSEL_ALBUM', timestamp: when, like_count: 1, comments_count: 0 });
	const page = (data: unknown[], after?: string) => ({ business_discovery: { id: '3', username: 'rival', followers_count: 900, media: { data, paging: { cursors: { after } } } } });
	const asked = serve([['.after(NEXT)', page([item('2')])], ['business_discovery', page([item('1')], 'NEXT')]]);
	const r = await fetchInstagram({ remoteId: null, handle: 'rival', isMine: false }, { session: { ...session, igUserId: '9' } });
	assert.deepEqual(r.posts.map((p) => [p.remoteId, p.format]), [['1', 'Carousel'], ['2', 'Carousel']]); assert.equal(r.profile.followers, 900); assert.equal(asked.length, 2);
	await assert.rejects(fetchInstagram({ remoteId: null, handle: 'a){id}', isMine: false }, { session: { ...session, igUserId: '9' } }), /does not look like/);
});

test('Facebook uses the Page’s own token', async () => {
	const asked = serve([['/1/posts', { data: [{ id: '1_2', message: 'Hi', created_time: when, shares: { count: 4 }, reactions: { summary: { total_count: 20 } }, comments: { summary: { total_count: 3 } }, attachments: { data: [{ media_type: 'photo' }] }, insights: { data: [metric('post_media_view', 500)] } }, { id: '1_3', created_time: when }] }], ['/1?', { id: '1', name: 'Shop', followers_count: 60 }]]);
	const { posts } = await fetchFacebook({ remoteId: '1', handle: '1', isMine: true }, { session: { ...session, pages: { '1': 'page-token' } } });
	expect(posts[0]).toMatchObject({ format: 'Photo', likes: 20, comments: 3, shares: 4, views: 500 });
	expect(posts[1]).toMatchObject({ format: 'Text', likes: null, shares: 0, views: null });
	assert.ok(asked.every((u) => u.includes('access_token=page-token')));
	await assert.rejects(fetchFacebook({ remoteId: '8', handle: '8', isMine: true }, { session }), /Pages you manage/);
});

test('Threads adds up reposts, quotes and shares, and survives one unreadable post', async () => {
	serve([['/threads_insights', { data: [{ total_value: { value: 77 } }] }], ['/me/threads', { data: [{ id: 'a', text: 'x', timestamp: when, media_type: 'TEXT_POST' }, { id: 'b', timestamp: when, media_type: 'IMAGE' }, { id: 'c', timestamp: when, media_type: 'REPOST_FACADE' }] }],
		['/a/insights', { data: [metric('views', 90), metric('likes', 5), metric('replies', 1), metric('reposts', 2), metric('quotes', 1)] }], ['/b/insights', refuse], ['/me?', { id: 1, username: 'shop' }]]);
	const r = await fetchThreads({ remoteId: null, handle: 'shop', isMine: true }, { session });
	assert.equal(r.profile.followers, 77); assert.equal(r.posts.length, 2);
	expect(r.posts[0]).toMatchObject({ views: 90, comments: 1, shares: 3 }); expect(r.posts[1]).toMatchObject({ views: null, shares: null, format: 'Image' });
});

test('TikTok follows its cursor and reads seconds as dates', async () => {
	let page = 0; const now = Math.floor(Date.now() / 1000);
	serve([['/video/list/', () => ({ data: { videos: [{ id: String(++page), title: 'T', create_time: now - page * 86400, duration: 9, view_count: 100, like_count: 9, comment_count: 1, share_count: 2 }], cursor: page, has_more: page < 2 } })], ['/user/info/', { data: { user: { open_id: 'o', username: 'shop', display_name: 'Shop', follower_count: 30 } } }]]);
	const r = await fetchTiktok({ remoteId: 'o', handle: 'shop', isMine: true }, { session });
	assert.equal(r.posts.length, 2); assert.equal(r.posts[0].publishedAt, (now - 86400) * 1000); expect(r.posts[0]).toMatchObject({ views: 100, shares: 2, format: 'Video' });
});

test('YouTube tells Shorts, videos and streams apart, and keeps following a renamed channel', async () => {
	const video = (id: string, duration: string, extra = {}) => ({ id, snippet: { title: id, publishedAt: new Date().toISOString() }, statistics: { viewCount: '1000', likeCount: '50' }, contentDetails: { duration }, ...extra });
	const asked = serve([['/channels', { items: [{ id: 'UC1', snippet: { title: 'Chan', customUrl: '@chan' }, statistics: { subscriberCount: '400' }, contentDetails: { relatedPlaylists: { uploads: 'UU1' } } }] }], ['/playlistItems', { items: [{ contentDetails: { videoId: 'a' } }] }],
		['/videos', { items: [video('a', 'PT45S'), video('b', 'PT1H2M3S'), video('c', 'PT2H', { liveStreamingDetails: {} })] }]]);
	const r = await fetchYoutube({ remoteId: 'UC1', handle: 'oldname', isMine: false }, { credentials: { key: 'k' } });
	assert.deepEqual(r.posts.map((p) => p.format), ['Short', 'Video', 'Live']); expect(r.posts[0]).toMatchObject({ views: 1000, likes: 50, comments: null });
	assert.equal(r.profile.followers, 400); assert.ok(asked[0].includes('id=UC1'));
	serve([['/channels', {}]]);
	await assert.rejects(fetchYoutube({ remoteId: null, handle: 'nobody', isMine: false }, { credentials: { key: 'k' } }), /No YouTube channel/);
});

test('X makes exactly two paid requests', async () => {
	const asked = serve([['/users/by/username/', { data: { id: '7', username: 'shop', name: 'Shop', public_metrics: { followers_count: 12 } } }], ['/tweets', { data: [{ id: '1', text: 'Hi', created_at: when, public_metrics: { impression_count: 80, like_count: 4, reply_count: 1, retweet_count: 2, quote_count: 1, bookmark_count: 3 } }] }]]);
	const r = await fetchX({ remoteId: null, handle: '@shop', isMine: false }, { credentials: { key: 'k' } });
	assert.equal(asked.length, 2); expect(r.posts[0]).toMatchObject({ views: 80, shares: 3, saves: 3, format: 'Text' });
	await assert.rejects(fetchX({ remoteId: null, handle: 'a/../b', isMine: false }, { credentials: { key: 'k' } }), /X username/);
});

test('Mastodon refuses addresses inside the home network', async () => {
	const asked = serve([]);
	for (const handle of ['a@127.0.0.1', 'a@localhost', 'a@[::1]', 'a@10.0.0.1:80', 'justname']) await assert.rejects(fetchMastodon({ remoteId: null, handle, isMine: false }, {}));
	assert.equal(asked.length, 0);
});
