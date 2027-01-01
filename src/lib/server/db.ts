import { DatabaseSync } from 'node:sqlite';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DEMO } from './mode';
import { sampleAccounts } from '$lib/gauge/sample';
import type { Account, Counts, Platform, Post, Snapshot } from '$lib/gauge/types';

const DIR = resolve(process.env.DATA_DIR ?? 'data');

const SCHEMA = `
PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 4000;
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS connections (
	id TEXT PRIMARY KEY, provider TEXT NOT NULL, label TEXT NOT NULL, secret TEXT NOT NULL, expires_at INTEGER, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS accounts (
	id TEXT PRIMARY KEY, platform TEXT NOT NULL, handle TEXT NOT NULL, name TEXT NOT NULL, url TEXT, remote_id TEXT,
	followers INTEGER NOT NULL DEFAULT 0, is_mine INTEGER NOT NULL DEFAULT 0, cohort TEXT NOT NULL DEFAULT 'General', source TEXT NOT NULL,
	connection_id TEXT REFERENCES connections(id) ON DELETE SET NULL, synced_at INTEGER, sync_error TEXT, created_at INTEGER NOT NULL,
	UNIQUE(platform, handle));
CREATE TABLE IF NOT EXISTS posts (
	id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, url TEXT, caption TEXT NOT NULL, format TEXT NOT NULL,
	published_at INTEGER NOT NULL, views INTEGER, reach INTEGER, likes INTEGER, comments INTEGER, shares INTEGER, saves INTEGER, clicks INTEGER);
CREATE INDEX IF NOT EXISTS posts_by_account ON posts(account_id, published_at);
CREATE TABLE IF NOT EXISTS snapshots (
	account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, day TEXT NOT NULL, at INTEGER NOT NULL, followers INTEGER NOT NULL,
	PRIMARY KEY(account_id, day)) WITHOUT ROWID;
-- What was posted from here. Kept apart from accounts so the record outlives a removed account.
CREATE TABLE IF NOT EXISTS outbox (
	id TEXT PRIMARY KEY, batch TEXT NOT NULL, account_id TEXT NOT NULL, platform TEXT NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, photos INTEGER NOT NULL,
	status TEXT NOT NULL, url TEXT, problem TEXT, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS outbox_by_time ON outbox(at);`;

function open() {
	if (!DEMO) mkdirSync(DIR, { recursive: true });
	const conn = new DatabaseSync(DEMO ? ':memory:' : join(DIR, 'engaugement.db'));
	return conn;
}
// Survive hot reloads in development without piling up open handles.
const store = globalThis as unknown as { __db?: DatabaseSync; __version?: number };
export const db = (store.__db ??= open());
db.exec(SCHEMA);

/** Bumped on every write so cached analyses know when to refresh. */
export const version = () => store.__version ?? 0;
export const touch = () => void (store.__version = version() + 1);

export function tx<T>(fn: () => T): T {
	db.exec('BEGIN IMMEDIATE');
	try {
		const out = fn();
		db.exec('COMMIT');
		touch();
		return out;
	} catch (e) {
		db.exec('ROLLBACK');
		throw e;
	}
}

// ── Secrets ── API keys and login tokens are encrypted before they touch the disk.
let key: Buffer | undefined;
function secretKey(): Buffer {
	if (key) return key;
	if (DEMO) return (key = randomBytes(32));
	const file = join(DIR, 'secret.key');
	if (!existsSync(file)) writeFileSync(file, randomBytes(32).toString('base64'), { mode: 0o600 });
	return (key = Buffer.from(readFileSync(file, 'utf8'), 'base64'));
}
export function seal(value: unknown): string {
	const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', secretKey(), iv);
	const body = Buffer.concat([c.update(JSON.stringify(value), 'utf8'), c.final()]);
	return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
}
export function unseal<T>(sealed: string): T {
	const b = Buffer.from(sealed, 'base64'), d = createDecipheriv('aes-256-gcm', secretKey(), b.subarray(0, 12));
	d.setAuthTag(b.subarray(12, 28));
	return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'));
}

export const getSetting = (k: string) => (db.prepare('SELECT value FROM settings WHERE key = ?').get(k) as { value: string } | undefined)?.value;
export const setSetting = (k: string, v: string) => void db.prepare('INSERT INTO settings VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(k, v);
export const deleteSetting = (k: string) => void db.prepare('DELETE FROM settings WHERE key = ?').run(k);

export type Credentials = Record<string, string>;
export function getCredentials(provider: string): Credentials | null {
	const s = getSetting(`cred:${provider}`);
	return s ? unseal<Credentials>(s) : null;
}
export const setCredentials = (provider: string, c: Credentials) => setSetting(`cred:${provider}`, seal(c));

// ── Accounts ──
export interface AccountRow {
	id: string; platform: Platform; handle: string; name: string; url: string | null; remote_id: string | null; followers: number;
	is_mine: number; cohort: string; source: Account['source']; connection_id: string | null; synced_at: number | null; sync_error: string | null; created_at: number;
}
export type NewPost = Omit<Post, 'id' | 'accountId'> & { remoteId: string };

export const accountRows = () => db.prepare('SELECT * FROM accounts ORDER BY is_mine DESC, created_at, rowid').all() as unknown as AccountRow[];
export const accountRow = (id: string) => db.prepare('SELECT * FROM accounts WHERE id = ?').get(id) as unknown as AccountRow | undefined;

export function upsertAccount(a: {
	platform: Platform; handle: string; name: string; url: string | null; remoteId: string | null; followers: number;
	isMine: boolean; cohort: string; source: Account['source']; connectionId: string | null;
}): string {
	const id = `${a.platform}-${a.handle.toLowerCase().replace(/[^a-z0-9._-]+/g, '-')}`;
	db.prepare(`INSERT INTO accounts (id, platform, handle, name, url, remote_id, followers, is_mine, cohort, source, connection_id, created_at)
		VALUES (?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, url = COALESCE(excluded.url, url), remote_id = COALESCE(excluded.remote_id, remote_id),
		followers = excluded.followers, is_mine = excluded.is_mine, cohort = excluded.cohort,
		-- A CSV or a lookup by name must not disconnect an account that already syncs through a login.
		source = CASE WHEN source = 'api' THEN 'api' ELSE excluded.source END, connection_id = COALESCE(excluded.connection_id, connection_id)`)
		.run(id, a.platform, a.handle, a.name, a.url, a.remoteId, a.followers, a.isMine ? 1 : 0, a.cohort, a.source, a.connectionId, Date.now());
	touch();
	return id;
}

const COUNTS: (keyof Counts)[] = ['views', 'reach', 'likes', 'comments', 'shares', 'saves', 'clicks'];
export function savePosts(accountId: string, posts: NewPost[]) {
	// COALESCE keeps a metric we already have if the platform leaves it out this time.
	const q = db.prepare(`INSERT INTO posts (id, account_id, url, caption, format, published_at, ${COUNTS.join(', ')}) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
		ON CONFLICT(id) DO UPDATE SET url = excluded.url, caption = excluded.caption, format = excluded.format,
		${COUNTS.map((c) => `${c} = COALESCE(excluded.${c}, ${c})`).join(', ')}`);
	for (const p of posts)
		q.run(`${accountId}:${p.remoteId}`, accountId, p.url, p.caption, p.format, p.publishedAt, ...COUNTS.map((c) => (p[c] === null ? null : Math.max(0, Math.round(p[c]!)))));
}
export function saveSnapshot(accountId: string, followers: number, at = Date.now()) {
	db.prepare('INSERT INTO snapshots VALUES (?,?,?,?) ON CONFLICT DO UPDATE SET at = excluded.at, followers = excluded.followers')
		.run(accountId, new Date(at).toISOString().slice(0, 10), at, followers);
}

export function loadAccounts(): Account[] {
	const by = new Map<string, Account>();
	for (const r of accountRows())
		by.set(r.id, { id: r.id, platform: r.platform, handle: r.handle, name: r.name, url: r.url, followers: r.followers, isMine: !!r.is_mine, cohort: r.cohort, source: r.source, posts: [], snapshots: [] });
	for (const p of db.prepare('SELECT * FROM posts ORDER BY published_at').all() as unknown as (Counts & { id: string; account_id: string; url: string | null; caption: string; format: string; published_at: number })[])
		by.get(p.account_id)?.posts.push({
			id: p.id, accountId: p.account_id, url: p.url, caption: p.caption, format: p.format, publishedAt: p.published_at,
			views: p.views, reach: p.reach, likes: p.likes, comments: p.comments, shares: p.shares, saves: p.saves, clicks: p.clicks
		});
	for (const s of db.prepare('SELECT account_id, at, followers FROM snapshots ORDER BY at').all() as unknown as (Snapshot & { account_id: string })[])
		by.get(s.account_id)?.snapshots.push({ at: s.at, followers: s.followers });
	return [...by.values()];
}

// ── Sample data ──
export const removeSample = () => tx(() => void db.prepare("DELETE FROM accounts WHERE source = 'sample'").run());
export const hasSample = () => !!db.prepare("SELECT 1 FROM accounts WHERE source = 'sample' LIMIT 1").get();
export function addSample(now = Date.now()) {
	removeSample();
	tx(() => {
		for (const a of sampleAccounts(now)) {
			db.prepare('INSERT INTO accounts (id, platform, handle, name, followers, is_mine, cohort, source, created_at) VALUES (?,?,?,?,?,?,?,?,?)')
				.run(a.id, a.platform, a.handle, a.name, a.followers, a.isMine ? 1 : 0, a.cohort, 'sample', now);
			savePosts(a.id, a.posts.map((p) => ({ ...p, remoteId: p.id.split('-').pop()! })));
			for (const s of a.snapshots) saveSnapshot(a.id, s.followers, s.at);
		}
	});
}
if (!getSetting('seeded')) {
	addSample();
	setSetting('seeded', '1');
}
