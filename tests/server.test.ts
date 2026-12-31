import { afterEach, test, vi } from 'vitest';
import assert from 'node:assert/strict';
import { accountRow, addSample, getCredentials, loadAccounts, removeSample, savePosts, setCredentials, getSetting, upsertAccount } from '../src/lib/server/db';
import { importCsv } from '../src/lib/server/csv';
import { addByHandle } from '../src/lib/server/sync';
import { FriendlyError, getJson } from '../src/lib/server/http';
import { fetchLinkedin, fetchPinterest } from '../src/lib/server/connectors/logins';
import { analyse } from '../src/lib/server/analysis';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
afterEach(() => vi.unstubAllGlobals());
const profile = { platform: 'instagram' as const, handle: 'Me', name: 'Me', url: 'https://x.test/me', remoteId: '9', followers: 100, isMine: true, cohort: 'c' };
const post = { remoteId: '1', url: null, caption: 'a', format: 'Photo', publishedAt: 1, views: 10, reach: null, likes: 5, comments: 1, shares: null, saves: null, clicks: null };

test('keys are encrypted at rest', () => {
	setCredentials('youtube', { key: 'very-secret' });
	assert.ok(!getSetting('cred:youtube')!.includes('very-secret'));
	assert.deepEqual(getCredentials('youtube'), { key: 'very-secret' });
});

test('importing a CSV does not disconnect an account that syncs', () => {
	const id = upsertAccount({ ...profile, source: 'api', connectionId: null });
	importCsv('id,date,likes\n7,2026-01-02,3\n', { platform: 'instagram', handle: 'me', followers: 120, isMine: true, cohort: 'c' });
	const row = accountRow(id)!;
	assert.equal(row.source, 'api'); assert.equal(row.remote_id, '9'); assert.equal(row.url, 'https://x.test/me'); assert.equal(row.followers, 120);
});

test('a metric the platform leaves out later is kept, not wiped', () => {
	const id = upsertAccount({ ...profile, handle: 'keep', source: 'api', connectionId: null });
	savePosts(id, [post]); savePosts(id, [{ ...post, views: null, likes: 8 }]);
	const [p] = loadAccounts().find((a) => a.id === id)!.posts;
	assert.equal(p.views, 10); assert.equal(p.likes, 8);
});

test('platform errors never leak the address, which can hold a token', async () => {
	vi.stubGlobal('fetch', async () => json({ error: { message: 'Bad thing' } }, 403));
	await assert.rejects(getJson('Meta', 'https://x.test/?access_token=TOKEN'), (e: Error) => e instanceof FriendlyError && !e.message.includes('TOKEN') && e.message.includes('Bad thing'));
});

test('adding by name stores the profile and its posts', async () => {
	vi.stubGlobal('fetch', async (u: string | URL) => json(String(u).includes('getProfile')
		? { did: 'did:1', handle: 'shop.test', displayName: 'Shop', followersCount: 500 }
		: { feed: [{ post: { uri: 'at://did:1/app.bsky.feed.post/abc', record: { text: 'Hello', createdAt: '2026-12-01T10:00:00Z' }, likeCount: 4, replyCount: 1, repostCount: 2, quoteCount: 1, author: { did: 'did:1', handle: 'shop.test' } } }] }));
	const id = await addByHandle({ platform: 'bluesky', handle: '@shop.test', isMine: false, cohort: 'c' });
	const a = loadAccounts().find((x) => x.id === id)!;
	assert.equal(a.followers, 500); assert.equal(a.posts.length, 1); assert.equal(a.posts[0].likes, 4); assert.equal(a.posts[0].views, null);
});

test('LinkedIn falls back to the indexed form when a list is refused', async () => {
	const asked: string[] = [];
	vi.stubGlobal('fetch', async (u: string | URL) => {
		const s = String(u); asked.push(s);
		if (s.includes('/posts?')) return json({ elements: [{ id: 'urn:li:ugcPost:5', commentary: 'Hi', publishedAt: 1e12 }] });
		if (s.includes('ugcPosts=List')) return json({ message: 'bad param' }, 400);
		if (s.includes('ugcPosts[0]')) return json({ elements: [{ ugcPost: 'urn:li:ugcPost:5', totalShareStatistics: { impressionCount: 70, likeCount: 3 } }] });
		return json(s.includes('networkSizes') ? { firstDegreeSize: 900 } : { vanityName: 'co', localizedName: 'Co' });
	});
	const r = await fetchLinkedin({ remoteId: '1', handle: 'co', isMine: true }, { session: { accessToken: 't' } });
	assert.equal(r.posts[0].views, 70); assert.equal(r.posts[0].comments, 0); assert.equal(r.profile.followers, 900);
	assert.ok(asked.some((s) => s.includes('ugcPosts[0]=urn%3Ali%3AugcPost%3A5')));
});

test('Pinterest metrics are read as its published schema names them', async () => {
	vi.stubGlobal('fetch', async (u: string | URL) => json(String(u).includes('user_account') ? { username: 'p', follower_count: 10 }
		: { items: [{ id: '1', created_at: '2026-12-01T10:00:00', media: { media_type: 'multiple_images' }, pin_metrics: { '90d': { impression: 1 }, lifetime_metrics: { impression: 20, clickthrough: 3, reaction: 10, comment: 2 } } }] }));
	const [p] = (await fetchPinterest({ remoteId: null, handle: 'p', isMine: true }, { session: { accessToken: 't' } })).posts;
	assert.deepEqual([p.views, p.clicks, p.likes, p.comments, p.saves], [20, 3, 10, 2, null]);
	assert.equal(p.format, 'Carousel pin'); assert.equal(p.publishedAt, Date.UTC(2026, 11, 1, 10));
});

test('the analysis refreshes when the data changes', () => {
	addSample(); const before = analyse(90);
	assert.equal(analyse(90), before); assert.ok(before.change.size > 5);
	removeSample(); assert.ok(analyse(90).accounts.every((a) => a.source !== 'sample'));
});
