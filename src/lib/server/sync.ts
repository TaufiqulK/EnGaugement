import type { Platform } from '$lib/gauge/types';
import { accountRow, accountRows, db, getCredentials, savePosts, saveSnapshot, seal, touch, tx, unseal, upsertAccount, type AccountRow } from './db';
import { FETCH, OAUTH, PROVIDER_OF } from './connectors';
import type { Profile, Provider, Session } from './connectors/types';
import { FriendlyError } from './http';

interface ConnectionRow { id: string; provider: Provider; label: string; secret: string; expires_at: number | null }
export const connections = () => db.prepare('SELECT id, provider, label, expires_at FROM connections ORDER BY created_at').all() as unknown as Omit<ConnectionRow, 'secret'>[];

export function saveConnection(provider: Provider, id: string, label: string, s: Session) {
	db.prepare(`INSERT INTO connections VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET label = excluded.label, secret = excluded.secret, expires_at = excluded.expires_at`)
		.run(id, provider, label, seal(s), s.expiresAt ?? null, Date.now());
}

const connectionRow = (id: string) => db.prepare('SELECT * FROM connections WHERE id = ?').get(id) as unknown as ConnectionRow | undefined;
/** What a stored login can do, without renewing it. */
export function peek(id: string | null): Session | null {
	const row = id && connectionRow(id);
	return row ? unseal<Session>(row.secret) : null;
}
export async function sessionOf(id: string): Promise<Session> {
	const row = connectionRow(id);
	if (!row) throw new FriendlyError('This account is not logged in any more. Connect it again.');
	return openSession(row);
}

/** Store a login and the accounts it manages. Accounts already tracked keep their group. */
export function attach(provider: Provider, s: Session, found: { platform: Platform; profile: Profile }[]): string[] {
	return tx(() => {
		const connectionId = `${provider}:${found[0].profile.remoteId}`, group = accountRows().find((a) => a.is_mine && a.source !== 'sample')?.cohort ?? 'General';
		saveConnection(provider, connectionId, found[0].profile.name, s);
		return found.map(({ platform, profile }) => {
			const known = db.prepare('SELECT cohort FROM accounts WHERE platform = ? AND handle = ? COLLATE NOCASE').get(platform, profile.handle) as { cohort: string } | undefined;
			return upsertAccount({ platform, ...profile, isMine: true, cohort: known?.cohort ?? group, source: 'api', connectionId });
		});
	});
}

const opening = new Map<string, Promise<Session>>();
/** Decrypt a login, renewing it first if it is about to run out. Some platforms void the old token on renewal, so only one runs at a time. */
function openSession(row: ConnectionRow): Promise<Session> {
	const job = opening.get(row.id) ?? renew(connectionRow(row.id) ?? row).finally(() => opening.delete(row.id));
	opening.set(row.id, job);
	return job;
}
async function renew(row: ConnectionRow): Promise<Session> {
	let s = unseal<Session>(row.secret);
	const auth = OAUTH[row.provider], left = (s.expiresAt ?? Infinity) - Date.now();
	// Threads logins last 60 days and can only be renewed while still valid, so renew early.
	const early = row.provider === 'threads' ? 14 * 864e5 : 5 * 60_000;
	if (left < early && auth?.refresh) {
		s = await auth.refresh(getCredentials(row.provider) ?? {}, s);
		saveConnection(row.provider, row.id, row.label, s);
	} else if (left <= 0) throw new FriendlyError('This login has expired. Connect it again.');
	return s;
}

async function authFor(platform: Platform, connectionId: string | null) {
	const provider = PROVIDER_OF[platform];
	if (!provider) return {};
	const credentials = getCredentials(provider) ?? undefined;
	if (!OAUTH[provider]) return { credentials };
	const row = (connectionId
		? db.prepare('SELECT * FROM connections WHERE id = ?').get(connectionId)
		: db.prepare('SELECT * FROM connections WHERE provider = ? ORDER BY created_at DESC').get(provider)) as unknown as ConnectionRow | undefined;
	return { credentials, session: row && (await openSession(row)) };
}

export async function addByHandle(o: { platform: Platform; handle: string; isMine: boolean; cohort: string }): Promise<string> {
	const handle = o.handle.trim().replace(/^@/, '');
	if (!handle) throw new FriendlyError('Type an account name first.');
	const { profile, posts } = await FETCH[o.platform]({ remoteId: null, handle, isMine: false }, await authFor(o.platform, null));
	return tx(() => {
		const id = upsertAccount({ platform: o.platform, handle: profile.handle, name: profile.name, url: profile.url, remoteId: profile.remoteId, followers: profile.followers, isMine: o.isMine, cohort: o.cohort || 'General', source: 'api', connectionId: null });
		savePosts(id, posts);
		saveSnapshot(id, profile.followers);
		db.prepare('UPDATE accounts SET synced_at = ?, sync_error = NULL WHERE id = ?').run(Date.now(), id);
		return id;
	});
}

export const running = new Map<string, Promise<void>>();
/** Sync one account. Two requests for the same account share a single run. */
export function syncAccount(id: string): Promise<void> {
	const existing = running.get(id);
	if (existing) return existing;
	const job = run(id).finally(() => running.delete(id));
	running.set(id, job);
	return job;
}
async function run(id: string) {
	const a = accountRow(id);
	if (!a || a.source !== 'api') return;
	try {
		const { profile, posts } = await FETCH[a.platform]({ remoteId: a.remote_id, handle: a.handle, isMine: !!a.is_mine && !!a.connection_id }, await authFor(a.platform, a.connection_id));
		tx(() => {
			savePosts(id, posts);
			saveSnapshot(id, profile.followers);
			db.prepare('UPDATE accounts SET followers = ?, name = ?, url = ?, synced_at = ?, sync_error = NULL WHERE id = ?').run(profile.followers, profile.name, profile.url, Date.now(), id);
		});
	} catch (e) {
		if (!(e instanceof FriendlyError)) console.error(`sync ${id}:`, e);
		db.prepare('UPDATE accounts SET sync_error = ? WHERE id = ?').run(e instanceof FriendlyError ? e.message : 'Something unexpected came back from the platform.', id);
		touch();
	}
}

export async function syncAll(which: (a: AccountRow) => boolean = () => true) {
	for (const a of accountRows()) if (a.source === 'api' && which(a)) await syncAccount(a.id);
}

const SIX_HOURS = 6 * 36e5;
/** Keeps numbers and follower history fresh while the app runs. X is left out: reads cost money. */
export function startAutoSync() {
	const g = globalThis as unknown as { __autosync?: NodeJS.Timeout };
	clearInterval(g.__autosync);
	g.__autosync = setInterval(() => void syncAll((a) => a.platform !== 'x' && Date.now() - (a.synced_at ?? 0) > SIX_HOURS), 15 * 60_000);
	g.__autosync.unref();
}
