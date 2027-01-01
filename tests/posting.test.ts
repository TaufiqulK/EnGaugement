import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { check, RULES } from '../src/lib/post/rules';
import { openDoor, returnAddress } from '../src/lib/server/connectors/address';
import { linkedinOAuth, plainText, xOAuth } from '../src/lib/server/connectors/logins';
import { metaOAuth } from '../src/lib/server/connectors/meta';
import { mastodonOAuth, registerMastodon } from '../src/lib/server/connectors/open';
import { facets, littleText, pace, PUBLISH, type Outgoing, type Photo, type Via } from '../src/lib/server/connectors/publish';
import { db, removeSample } from '../src/lib/server/db';
import { deliver, recent, targets } from '../src/lib/server/outbox';
import { attach, peek, sessionOf } from '../src/lib/server/sync';

vi.mock('node:dns/promises', () => ({ lookup: async (h: string) => [{ address: h.startsWith('home') ? '192.168.1.5' : '93.184.216.34' }] }));
interface Asked { method: string; url: string; headers: Headers; body: any }
type Answer = unknown | ((a: Asked) => unknown);
/** Stands in for the platforms. Routes are "METHOD part-of-address"; anything else fails loudly. */
function serve(routes: [string, Answer][]) {
	const asked: Asked[] = [];
	vi.stubGlobal('fetch', async (u: string | URL, init: RequestInit = {}) => {
		const b = init.body, a: Asked = { method: init.method ?? 'GET', url: decodeURIComponent(String(u)), headers: new Headers(init.headers), body: typeof b === 'string' ? JSON.parse(b) : b instanceof URLSearchParams || b instanceof FormData ? Object.fromEntries(b as unknown as Iterable<[string, string]>) : b };
		asked.push(a);
		const hit = routes.find(([r]) => { const [m, part] = r.split(' '); return m === a.method && a.url.includes(part); });
		if (!hit) throw new Error(`unexpected ${a.method} ${a.url}`);
		const out = typeof hit[1] === 'function' ? (hit[1] as (x: Asked) => unknown)(a) : hit[1];
		return out instanceof Response ? out : new Response(JSON.stringify(out));
	});
	return { asked, sent: (part: string) => asked.filter((a) => a.method !== 'GET' && a.url.includes(part)) };
}
beforeEach(() => { pace.wait = 0; });
afterEach(() => vi.unstubAllGlobals());

const photo = (alt = ''): Photo => ({ data: new Blob([new Uint8Array([255, 216, 255])], { type: 'image/jpeg' }), alt, width: 800, height: 600 });
const post = (o: Partial<Outgoing> = {}): Outgoing => ({ text: 'New boots', photos: [], ...o });
const via = (o: Partial<Via> = {}): Via => ({ session: { accessToken: 'tok' }, remoteId: '9', handle: 'shop', key: 'k1', page: { id: '1', token: 'page-tok' }, ...o });
const problems = (...a: Parameters<typeof check>) => check(...a).problems.join(' ');

test('each platform counts text its own way', () => {
	const link = 'https://example.com/a/very/long/address/that/keeps/going/on';
	assert.equal(RULES.x.count(`Look ${link}`), 5 + 23); assert.equal(RULES.x.count('👩‍👩‍👧 hi'), 2 + 3); assert.equal(RULES.x.count('日本'), 4);
	assert.equal(RULES.mastodon.count(`Look ${link}`), 5 + 23); assert.equal(RULES.mastodon.count('hi @ana@example.social'), 7);
	assert.equal(RULES.bluesky.count('👩‍👩‍👧é'), 2); assert.equal(RULES.threads.count('a🥾'), 5);
	assert.equal(RULES.instagram.count('a🥾'), 2);
});

test('problems and notes say what each platform needs', () => {
	assert.match(problems('instagram', { text: 'Hi', photos: 0 }), /at least one photo/);
	assert.match(problems('facebook', { text: ' ', photos: 0 }), /Write something/); assert.equal(problems('facebook', { text: '', photos: 1 }), '');
	assert.match(problems('x', { text: 'a'.repeat(283), photos: 0 }), /Too long by 3/); assert.equal(problems('mastodon', { text: 'a'.repeat(900), photos: 0 }, { text: 1000 }), '');
	assert.match(problems('instagram', { text: '#a '.repeat(31), photos: 1 }), /30 hashtags/);
	assert.match(problems('threads', { text: 'Hi', photos: 1 }, { noPhotos: true }), /Facebook Page/); assert.equal(problems('threads', { text: 'Hi', photos: 0 }, { noPhotos: true }), '');
	assert.match(problems('pinterest', { text: '', photos: 1, link: 'javascript:alert(1)' }), /Choose a board.*https/); assert.equal(problems('pinterest', { text: '', photos: 1, board: '1', link: 'https://a.co' }), '');
	assert.match(check('mastodon', { text: 'Hi', photos: 6 }).notes.join(), /first 4/); assert.match(check('x', { text: 'see shop.com', photos: 0 }).notes.join(), /0\.20/); assert.match(check('x', { text: 'Hi. there', photos: 0 }).notes.join(), /0\.02 for this/);
});

test('Facebook holds the photos unpublished, then publishes one post with all of them', async () => {
	let n = 0; const s = serve([['POST /1/photos', () => ({ id: `p${++n}` })], ['POST /1/feed', { id: '1_55' }]]);
	const r = await PUBLISH.facebook(post({ photos: [photo('Boot'), photo()] }), via());
	assert.equal(r.url, 'https://www.facebook.com/1_55'); expect(s.sent('/photos')[0].body).toMatchObject({ published: 'false', access_token: 'page-tok', alt_text_custom: 'Boot' });
	expect(s.sent('/feed')[0].body).toEqual({ access_token: 'page-tok', message: 'New boots', 'attached_media[0]': '{"media_fbid":"p1"}', 'attached_media[1]': '{"media_fbid":"p2"}' });
	const t = serve([['POST /1/feed', { id: '1_56' }]]);
	await PUBLISH.facebook(post({ text: 'See https://a.co/x.' }), via()); assert.equal(t.asked[0].body.link, 'https://a.co/x');
});

const meta: [string, Answer][] = [['POST /1/photos', { id: 'held' }], ['GET /held', { images: [{ width: 100, source: 'https://cdn.test/s.jpg' }, { width: 900, source: 'https://cdn.test/l.jpg' }] }]];
test('Instagram waits for each container, and a carousel carries the caption once', async () => {
	let n = 0, looks = 0;
	const s = serve([...meta, ['POST /9/media_publish', { id: 'live' }], ['POST /9/media', () => ({ id: `c${++n}` })], ['GET fields=status_code', () => ({ status_code: looks++ ? 'FINISHED' : 'IN_PROGRESS' })], ['GET /live', { permalink: 'https://instagram.com/p/1' }]]);
	assert.equal((await PUBLISH.instagram(post({ photos: [photo('Boot')] }), via())).url, 'https://instagram.com/p/1');
	expect(s.sent('/9/media')[0].body).toEqual({ access_token: 'page-tok', image_url: 'https://cdn.test/l.jpg', caption: 'New boots', alt_text: 'Boot' }); assert.equal(s.sent('media_publish')[0].body.creation_id, 'c1'); assert.ok(looks >= 2);
	assert.equal(s.sent('/1/photos')[0].body.temporary, 'true'); assert.equal(s.sent('/1/photos')[0].body.published, 'false');
	n = 0; const c = serve([...meta, ['POST /9/media_publish', { id: 'live' }], ['POST /9/media', () => ({ id: `c${++n}` })], ['GET fields=status_code', { status_code: 'FINISHED' }], ['GET /live', {}]]);
	assert.equal((await PUBLISH.instagram(post({ photos: [photo(), photo()] }), via())).url, 'https://instagram.com/shop');
	const made = c.sent('/9/media').filter((a) => !a.url.includes('publish')); assert.equal(made.length, 3); assert.equal(made[0].body.caption, undefined); assert.equal(made[0].body.is_carousel_item, 'true');
	expect(made[2].body).toMatchObject({ media_type: 'CAROUSEL', children: 'c1,c2', caption: 'New boots' });
	const bad = serve([...meta, ['POST /9/media', { id: 'c' }], ['GET fields=status_code', { status_code: 'ERROR' }]]);
	await assert.rejects(PUBLISH.instagram(post({ photos: [photo()] }), via()), /could not process/); assert.equal(bad.sent('media_publish').length, 0);
});

test('Threads posts text alone, or photos through a Page', async () => {
	const s = serve([...meta, ['POST /threads_publish', { id: 'live' }], ['POST /9/threads', { id: 'c' }], ['GET /v1.0/c', { status: 'FINISHED' }], ['GET /live', { permalink: 'https://threads.com/p' }]]);
	await PUBLISH.threads(post(), via({ page: undefined })); expect(s.sent('/9/threads')[0].body).toEqual({ access_token: 'tok', media_type: 'TEXT', text: 'New boots' });
	await PUBLISH.threads(post({ photos: [photo()] }), via()); expect(s.sent('/9/threads')[2].body).toMatchObject({ media_type: 'IMAGE', image_url: 'https://cdn.test/l.jpg' });
	await assert.rejects(PUBLISH.threads(post({ photos: [photo()] }), via({ page: undefined })), /Facebook Page/);
});

test('LinkedIn uploads, escapes its markup, and reads it back as written', async () => {
	const text = 'Boots (new) 50% off_now #SaleDay, mail a@b.co';
	assert.equal(littleText(text), 'Boots \\(new\\) 50% off\\_now {hashtag|\\#|SaleDay}, mail a\\@b.co'); assert.equal(plainText(littleText(text)), text); assert.equal(plainText('Hi @[Dev Co](urn:li:organization:1)'), 'Hi Dev Co');
	const s = serve([['POST /images?action=initializeUpload', { value: { uploadUrl: 'https://up.test/1', image: 'urn:li:image:1' } }], ['PUT up.test', () => new Response('', { status: 201 })], ['POST /rest/posts', () => new Response('', { status: 201, headers: { 'x-restli-id': 'urn:li:share:7' } })]]);
	assert.equal((await PUBLISH.linkedin(post({ photos: [photo('Boot')] }), via())).url, 'https://www.linkedin.com/feed/update/urn:li:share:7');
	const [p] = s.sent('/rest/posts'); expect(p.body).toMatchObject({ author: 'urn:li:organization:9', lifecycleState: 'PUBLISHED', content: { media: { id: 'urn:li:image:1', altText: 'Boot' } } }); assert.equal(p.headers.get('linkedin-version'), '202611');
	await PUBLISH.linkedin(post({ photos: [photo(), photo()] }), via()); assert.equal(s.sent('/rest/posts')[1].body.content.multiImage.images.length, 2);
});

test('X attaches photos and descriptions, and a failed description does not stop the post', async () => {
	const s = serve([['POST /2/media/upload', { data: { id: '77' } }], ['POST /2/media/metadata', () => new Response('{}', { status: 403 })], ['POST /2/tweets', { data: { id: '5' } }]]);
	assert.equal((await PUBLISH.x(post({ photos: [photo('Boot')] }), via())).url, 'https://x.com/shop/status/5');
	assert.equal(s.sent('upload')[0].body.media_category, 'tweet_image'); expect(s.sent('metadata')[0].body).toEqual({ id: '77', metadata: { alt_text: { text: 'Boot' } } });
	expect(s.sent('tweets')[0].body).toEqual({ text: 'New boots', media: { media_ids: ['77'] } }); assert.equal(s.sent('tweets')[0].headers.get('idempotency-key'), 'k1');
});

test('Bluesky marks links, tags and mentions by byte position', async () => {
	const text = 'Café 🥾 https://a.co/x. #Boots @ana.bsky.social me@shop.com #1';
	const f = await facets(text, async (h) => (h === 'ana.bsky.social' ? 'did:plc:ana' : null)), cut = (i: number) => Buffer.from(text).subarray(f[i].index.byteStart, f[i].index.byteEnd).toString();
	assert.deepEqual(f.map((_, i) => cut(i)), ['https://a.co/x', '#Boots', '@ana.bsky.social']); expect(f[2].features[0]).toMatchObject({ did: 'did:plc:ana' }); expect(f[1].features[0]).toMatchObject({ tag: 'Boots' });
	const s = serve([['POST createSession', { accessJwt: 'jwt', did: 'did:plc:me', handle: 'shop.bsky.social' }], ['POST uploadBlob', { blob: { $type: 'blob' } }], ['POST createRecord', { uri: 'at://did:plc:me/app.bsky.feed.post/abc' }]]);
	assert.equal((await PUBLISH.bluesky(post({ photos: [photo('Boot')] }), via())).url, 'https://bsky.app/profile/shop.bsky.social/post/abc');
	expect(s.sent('createRecord')[0].body).toMatchObject({ repo: 'did:plc:me', record: { text: 'New boots', embed: { $type: 'app.bsky.embed.images', images: [{ alt: 'Boot', aspectRatio: { width: 800, height: 600 } }] } } });
	await PUBLISH.bluesky(post({ photos: Array.from({ length: 5 }, () => photo()) }), via()); expect(s.sent('createRecord')[1].body.record.embed).toMatchObject({ $type: 'app.bsky.embed.gallery', items: [{ $type: 'app.bsky.embed.gallery#image' }, {}, {}, {}, {}] });
});

test('Mastodon waits for slow photos and refuses servers inside the home network', async () => {
	let looks = 0; const session = { accessToken: 'tok', host: 'example.social' };
	const s = serve([['POST /v2/media', () => new Response('{"id":"3"}', { status: 202 })], ['GET /v1/media/3', () => new Response('{"id":"3"}', { status: looks++ ? 200 : 206 })], ['POST /v1/statuses', { url: 'https://example.social/@shop/1' }]]);
	assert.equal((await PUBLISH.mastodon(post({ photos: [photo('Boot')] }), via({ session }))).url, 'https://example.social/@shop/1');
	assert.equal(looks, 2); assert.equal(s.sent('/v2/media')[0].body.description, 'Boot'); expect(s.sent('statuses')[0].body).toMatchObject({ status: 'New boots', media_ids: ['3'] });
	const none = serve([]); await assert.rejects(PUBLISH.mastodon(post(), via({ session: { ...session, host: 'home.example' } })), /not a public/); await assert.rejects(registerMastodon('localhost', 'http://x'), /not a public/); assert.equal(none.asked.length, 0);
});

test('Pinterest sends one photo or a carousel', async () => {
	const s = serve([['POST /v5/pins', { id: '4' }]]);
	assert.equal((await PUBLISH.pinterest(post({ photos: [photo('Boot')], board: '8', title: 'T', link: 'https://a.co' }), via())).url, 'https://www.pinterest.com/pin/4/');
	expect(s.asked[0].body).toEqual({ board_id: '8', description: 'New boots', title: 'T', link: 'https://a.co', alt_text: 'Boot', media_source: { source_type: 'image_base64', content_type: 'image/jpeg', data: '/9j/' } });
	await PUBLISH.pinterest(post({ photos: [photo(), photo()], board: '8' }), via()); expect(s.asked[1].body.media_source).toMatchObject({ source_type: 'multiple_image_base64', items: [{}, {}] });
});

const connect = (o: { scope?: boolean; cohort?: string } = {}) => attach('xpost', { accessToken: 'a', refreshToken: 'r', expiresAt: Date.now() + 9e6, postTo: o.scope === false ? [] : ['x'] }, [{ platform: 'x', profile: { remoteId: '9', handle: 'shop', name: 'Shop', url: null, followers: 5 } }])[0];
const batch = () => crypto.randomUUID();

test('the same post is never sent twice, even when pressed twice', async () => {
	removeSample(); const id = connect(), b = batch(), s = serve([['POST /2/tweets', { data: { id: '5' } }]]);
	const both = await Promise.all([deliver(b, id, post()), deliver(b, id, post())]); assert.deepEqual(both.map((r) => r.status).sort(), ['sending', 'sent']);
	assert.equal((await deliver(b, id, post())).url, 'https://x.com/shop/status/5'); assert.equal(s.sent('tweets').length, 1);
	assert.equal(recent()[0].to[0].status, 'sent'); assert.equal(targets()[0].ready, true);
});

test('a refusal can be tried again, but an unclear answer needs a person to look first', async () => {
	const id = connect(), b = batch(); let s = serve([['POST /2/tweets', () => new Response('{"detail":"Duplicate"}', { status: 403 })]]);
	const no = await deliver(b, id, post()); assert.equal(no.status, 'failed'); assert.match(no.problem!, /Duplicate/);
	s = serve([['POST /2/tweets', () => new Response('', { status: 503 })]]);
	assert.equal((await deliver(b, id, post())).status, 'unsure'); assert.equal(s.asked.length, 1, 'a publish request is never repeated by itself');
	s = serve([['POST /2/tweets', { data: { id: '6' } }]]);
	assert.equal((await deliver(b, id, post())).status, 'unsure'); assert.equal(s.asked.length, 0);
	assert.equal((await deliver(b, id, post(), true)).status, 'sent');
	serve([['POST /2/tweets', () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }); }]]);
	assert.equal((await deliver(batch(), id, post())).status, 'failed');
});

test('only accounts that gave permission can be posted to', async () => {
	const s = serve([]), id = connect({ scope: false });
	await assert.rejects(deliver(batch(), id, post()), /not connected for posting/); await assert.rejects(deliver(batch(), 'nobody', post()), /not connected/);
	connect(); await assert.rejects(deliver(batch(), id, post({ text: 'a'.repeat(300) })), /Too long by 20/); assert.equal(s.asked.length, 0);
	db.prepare('UPDATE accounts SET is_mine = 0 WHERE id = ?').run(id); await assert.rejects(deliver(batch(), id, post()), /not connected/);
});

test('logging in keeps the group, and two requests share one renewal', async () => {
	const id = connect(); db.prepare("UPDATE accounts SET cohort = 'Boots' WHERE id = ?").run(id); connect(); assert.equal((db.prepare('SELECT cohort FROM accounts WHERE id = ?').get(id) as { cohort: string }).cohort, 'Boots');
	attach('xpost', { accessToken: 'old', refreshToken: 'r1', expiresAt: 1, postTo: ['x'] }, [{ platform: 'x', profile: { remoteId: '9', handle: 'shop', name: 'Shop', url: null, followers: 5 } }]);
	const s = serve([['POST /oauth2/token', { access_token: 'new', refresh_token: 'r2', expires_in: 7200 }]]);
	const [a, b] = await Promise.all([sessionOf('xpost:9'), sessionOf('xpost:9')]); assert.equal(a.accessToken, 'new'); assert.equal(b.accessToken, 'new'); assert.equal(s.asked.length, 1);
	expect(peek('xpost:9')).toMatchObject({ refreshToken: 'r2', postTo: ['x'] });
});

test('logins ask for posting rights only when wanted, and X gets its proof and its address', async () => {
	const ask = { state: 's', verifier: 'v'.repeat(50), post: false }, c = { clientId: 'id', clientSecret: 'x' }, scope = (u: string) => new URL(u).searchParams.get('scope')!;
	for (const [o, word] of [[metaOAuth, 'pages_manage_posts'], [linkedinOAuth, 'w_organization_social']] as const) { assert.ok(!scope(o.authorizeUrl(c, 'r', ask)).includes(word)); assert.ok(scope(o.authorizeUrl(c, 'r', { ...ask, post: true })).includes(word)); }
	const u = new URL(xOAuth.authorizeUrl(c, 'r', ask)); assert.equal(u.searchParams.get('code_challenge'), createHash('sha256').update(ask.verifier).digest('base64url')); assert.ok(!u.href.includes(ask.verifier));
	assert.equal(returnAddress('xpost', new URL('http://localhost:5173/connect'), 'localhost:5173'), 'http://127.0.0.1:5173/connect/xpost/callback'); assert.equal(returnAddress('meta', new URL('http://localhost:5173/connect'), 'localhost:5173'), 'http://localhost:5173/connect/meta/callback');
	serve([['GET /me/permissions', { data: [{ permission: 'pages_manage_posts', status: 'granted' }, { permission: 'instagram_content_publish', status: 'declined' }] }]]); assert.deepEqual(await metaOAuth.canPost!({ accessToken: 't' }), ['facebook']);
	serve([['POST /oauth/token', { access_token: 't', scope: 'read:accounts write:statuses write:media' }], ['GET /api/v2/instance', { configuration: { statuses: { max_characters: 1000, max_media_attachments: 6 } } }]]);
	expect(await mastodonOAuth.exchange({ ...c, host: 'example.social' }, 'code', 'r', '')).toMatchObject({ host: 'example.social', limits: { text: 1000, photos: 6 } });
});

test('the doorway for X passes one reply on to localhost and then closes', async () => {
	const port = 41_873, at = `http://127.0.0.1:${port}`; await openDoor(`localhost:${port}`);
	assert.equal((await fetch(`${at}/posts`, { redirect: 'manual' })).status, 404);
	const r = await fetch(`${at}/connect/xpost/callback?code=a&state=b`, { redirect: 'manual' }); assert.equal(r.headers.get('location'), `http://localhost:${port}/connect/xpost/callback?code=a&state=b`);
	await new Promise((done) => setTimeout(done, 50)); await assert.rejects(fetch(at, { signal: AbortSignal.timeout(3000) }));
	await openDoor('example.com');
});
