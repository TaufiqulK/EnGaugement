import { SPEC } from '$lib/gauge/platforms';
import { check, isPostable, MAX_PHOTOS, photosFor, POSTABLE, type Limits, type Postable } from '$lib/post/rules';
import { POST_VIA } from './connectors';
import { PUBLISH, type Outgoing, type Via } from './connectors/publish';
import { accountRow, accountRows, db, getCredentials, type AccountRow } from './db';
import { FriendlyError, Unsure } from './http';
import { peek, sessionOf } from './sync';

export type Status = 'sending' | 'sent' | 'failed' | 'unsure';
export interface Result { status: Status; url: string | null; problem: string | null }
interface Row extends Result { id: string; batch: string; account_id: string; platform: Postable; name: string; text: string; photos: number; at: number }

const canPost = (a: AccountRow) => !!a.is_mine && a.source !== 'sample' && !!peek(a.connection_id)?.postTo?.includes(a.platform);

/** The Page that carries photos for Instagram (its own Page) or Threads (one from the same group). */
function carrier(a: AccountRow): Via['page'] {
	const s = peek(a.connection_id);
	const page = (from: typeof s, id: string | null | undefined) => (from && id && from.pages?.[id] ? { id, token: from.pages[id] } : undefined);
	if (a.platform === 'facebook') return page(s, a.remote_id);
	if (a.platform === 'instagram') return page(s, s?.igPages?.[a.remote_id ?? '']);
	if (a.platform !== 'threads') return undefined;
	const fb = accountRows().find((f) => f.platform === 'facebook' && f.cohort === a.cohort && canPost(f));
	return fb && page(peek(fb.connection_id), fb.remote_id);
}
const limitsOf = (a: AccountRow): Limits => ({ ...peek(a.connection_id)?.limits, ...(a.platform === 'threads' && !carrier(a) && { noPhotos: true }) });

export interface Target { id: string; platform: Postable; platformName: string; name: string; ready: boolean; limits: Limits; fix: string }
/** Your accounts on platforms that allow posting, and where to go if one is not ready yet. */
export function targets(): Target[] {
	return accountRows().filter((a) => a.is_mine && a.source !== 'sample' && isPostable(a.platform))
		.map((a) => { const platform = a.platform as Postable; return { id: a.id, platform, platformName: SPEC[platform].name, name: a.name, ready: canPost(a), limits: limitsOf(a), fix: fixFor(platform) }; })
		.sort((a, b) => POSTABLE.indexOf(a.platform) - POSTABLE.indexOf(b.platform));
}
export function fixFor(p: Postable) {
	const via = POST_VIA[p], oneClick = !['bluesky', 'mastodon'].includes(via) && getCredentials(via);
	return oneClick ? `/connect/${via}?post` : `/connect?open=${via}#${via}`;
}

export function recent(limit = 12) {
	const rows = db.prepare('SELECT * FROM outbox WHERE batch IN (SELECT batch FROM outbox GROUP BY batch ORDER BY MAX(at) DESC LIMIT ?) ORDER BY at DESC').all(limit) as unknown as Row[];
	const by = new Map<string, { batch: string; at: number; text: string; photos: number; to: { name: string; status: Status; url: string | null }[] }>();
	for (const r of rows) {
		const g = by.get(r.batch) ?? { batch: r.batch, at: r.at, text: r.text, photos: 0, to: [] };
		g.photos = Math.max(g.photos, r.photos);
		g.to.push({ name: SPEC[r.platform].name, status: stale(r) ? 'unsure' : r.status, url: r.url });
		by.set(r.batch, g);
	}
	return [...by.values()];
}
/** The app was closed halfway, so nobody knows whether it went out. */
const stale = (r: Pick<Row, 'status' | 'at'>) => r.status === 'sending' && Date.now() - r.at > 10 * 60_000;
const UNSURE = 'It is not clear whether this went out. Look at the account before trying again.';

/**
 * Publish one post to one account. `batch` names the post, so pressing the button twice, or
 * trying again after a failure, can never publish the same post to the same account twice.
 */
export async function deliver(batch: string, accountId: string, draft: Outgoing, again = false): Promise<Result> {
	const a = accountRow(accountId);
	if (!a || !isPostable(a.platform) || !canPost(a)) throw new FriendlyError('This account is not connected for posting.');
	const platform = a.platform, limits = limitsOf(a), photos = draft.photos.slice(0, photosFor(platform, Math.min(draft.photos.length, MAX_PHOTOS), limits)), text = draft.text.trim();
	const { problems } = check(platform, { ...draft, text, photos: photos.length }, limits);
	if (problems.length) throw new FriendlyError(problems.join(' '));

	const id = `${batch}:${accountId}`, old = db.prepare('SELECT * FROM outbox WHERE id = ?').get(id) as unknown as Row | undefined;
	if (old?.status === 'sent') return { status: 'sent', url: old.url, problem: null };
	if (old?.status === 'sending' && !stale(old)) return { status: 'sending', url: null, problem: 'This is already on its way.' };
	if (old && old.status !== 'failed' && !again) return { status: 'unsure', url: null, problem: old.problem ?? UNSURE };
	db.prepare(`INSERT INTO outbox VALUES (?,?,?,?,?,?,?,'sending',NULL,NULL,?) ON CONFLICT(id) DO UPDATE SET text = excluded.text, photos = excluded.photos, status = 'sending', url = NULL, problem = NULL, at = excluded.at`)
		.run(id, batch, accountId, platform, a.name, text, photos.length, Date.now());

	const finish = (r: Result) => { db.prepare('UPDATE outbox SET status = ?, url = ?, problem = ? WHERE id = ?').run(r.status, r.url, r.problem, id); return r; };
	try {
		const session = await sessionOf(a.connection_id!);
		const { url } = await PUBLISH[platform]({ ...draft, text, photos }, { session, remoteId: a.remote_id!, handle: a.handle, key: id.replace(/[^\x21-\x7e]/g, '').slice(0, 200), page: carrier(a) });
		return finish({ status: 'sent', url, problem: null });
	} catch (e) {
		if (e instanceof FriendlyError && !(e instanceof Unsure)) return finish({ status: 'failed', url: null, problem: e.message });
		if (!(e instanceof Unsure)) console.error(`posting to ${platform}:`, e);
		return finish({ status: 'unsure', url: null, problem: e instanceof Unsure ? e.message : UNSURE });
	}
}
