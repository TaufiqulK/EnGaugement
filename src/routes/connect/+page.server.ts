import { fail, redirect } from '@sveltejs/kit';
import { SPEC } from '$lib/gauge/platforms';
import { PLATFORMS, type Platform } from '$lib/gauge/types';
import { BY_HANDLE, OAUTH, PROVIDER_OF } from '$lib/server/connectors';
import type { Provider } from '$lib/server/connectors/types';
import { importCsv } from '$lib/server/csv';
import { accountRow, accountRows, addSample, db, deleteSetting, getCredentials, removeSample, setCredentials, touch, tx } from '$lib/server/db';
import { FriendlyError } from '$lib/server/http';
import { DEMO, DEMO_NOTE } from '$lib/server/mode';
import { addByHandle, connections, running, syncAccount, syncAll } from '$lib/server/sync';
import type { Actions, PageServerLoad } from './$types';

const PROVIDERS: Provider[] = ['meta', 'youtube', 'tiktok', 'linkedin', 'x', 'threads', 'pinterest'];

export const load: PageServerLoad = ({ url }) => {
	const counts = new Map((db.prepare('SELECT account_id id, COUNT(*) n FROM posts GROUP BY account_id').all() as { id: string; n: number }[]).map((r) => [r.id, r.n]));
	const live = connections();
	return {
		done: url.searchParams.get('done'), problem: url.searchParams.get('problem'), origin: url.origin,
		accounts: accountRows().map((a) => ({ id: a.id, name: a.name, handle: a.handle, platform: SPEC[a.platform].name, isMine: !!a.is_mine, cohort: a.cohort, source: a.source, followers: a.followers, posts: counts.get(a.id) ?? 0, syncedAt: a.synced_at, error: a.sync_error, syncing: running.has(a.id) })),
		cohorts: [...new Set(accountRows().map((a) => a.cohort))],
		byHandle: BY_HANDLE.map((p) => ({ id: p, name: SPEC[p].name, ready: !PROVIDER_OF[p] || (PROVIDER_OF[p] === 'meta' ? live.some((c) => c.provider === 'meta') : !!getCredentials(PROVIDER_OF[p]!)) })),
		platforms: PLATFORMS.map((p) => ({ id: p, name: SPEC[p].name })),
		providers: Object.fromEntries(PROVIDERS.map((p) => [p, { ready: !!getCredentials(p), oauth: !!OAUTH[p], live: live.filter((c) => c.provider === p).map((c) => c.label) }]))
	};
};

const text = (d: FormData, k: string) => String(d.get(k) ?? '').trim();
const oops = (form: string, e: unknown) => {
	if (!(e instanceof FriendlyError)) console.error(form, e);
	return fail(400, { form, problem: e instanceof FriendlyError ? e.message : 'Something unexpected went wrong. The details are in the terminal.' });
};

const all: Actions = {
	add: async ({ request }) => {
		const d = await request.formData(), platform = text(d, 'platform') as Platform;
		if (!BY_HANDLE.includes(platform)) return oops('add', new FriendlyError('Choose a platform.'));
		try {
			const row = accountRow(await addByHandle({ platform, handle: text(d, 'handle'), isMine: text(d, 'side') === 'mine', cohort: text(d, 'cohort') }))!;
			return { form: 'add', done: `Added ${row.name} on ${SPEC[platform].name}.`, id: row.id };
		} catch (e) { return oops('add', e); }
	},
	csv: async ({ request }) => {
		const d = await request.formData(), file = d.get('file'), platform = text(d, 'platform') as Platform;
		try {
			if (!PLATFORMS.includes(platform)) throw new FriendlyError('Choose a platform.');
			if (!(file instanceof File) || !file.size) throw new FriendlyError('Choose a CSV file first.');
			if (file.size > 10_000_000) throw new FriendlyError('That file is over 10 MB. Export a shorter period.');
			const r = importCsv(await file.text(), { platform, handle: text(d, 'handle'), followers: Number(text(d, 'followers').replace(/[,\s]/g, '')), isMine: text(d, 'side') === 'mine', cohort: text(d, 'cohort') });
			return { form: 'csv', done: `Imported ${r.posts} posts${r.skipped ? `, skipping ${r.skipped} rows without a readable date` : ''}. Read these columns: ${r.columns.join(', ')}.${r.dates ? ` Dates like 05/06 were read ${r.dates} first.` : ''}`, id: r.id };
		} catch (e) { return oops('csv', e); }
	},
	keys: async ({ request }) => {
		const d = await request.formData(), provider = text(d, 'provider') as Provider;
		if (!PROVIDERS.includes(provider)) return oops('keys', new FriendlyError('Unknown platform.'));
		if (OAUTH[provider]) {
			const clientId = text(d, 'clientId'), clientSecret = text(d, 'clientSecret');
			if (!clientId || !clientSecret) return fail(400, { form: provider, problem: 'Both the ID and the secret are needed.' });
			setCredentials(provider, { clientId, clientSecret });
			redirect(303, `/connect/${provider}`);
		}
		const key = text(d, 'key');
		if (!key) return fail(400, { form: provider, problem: 'Paste the key first.' });
		setCredentials(provider, { key });
		return { form: provider, done: 'Key saved. You can now add accounts by name above.' };
	},
	forget: async ({ request }) => {
		const provider = text(await request.formData(), 'provider');
		tx(() => { deleteSetting(`cred:${provider}`); db.prepare('DELETE FROM connections WHERE provider = ?').run(provider); });
		return { form: provider, done: 'Login and keys deleted. Posts already collected are still here.' };
	},
	edit: async ({ request }) => {
		const d = await request.formData();
		db.prepare('UPDATE accounts SET is_mine = ?, cohort = ? WHERE id = ?').run(text(d, 'side') === 'mine' ? 1 : 0, text(d, 'cohort') || 'General', text(d, 'id'));
		touch();
		return { form: 'list', done: 'Saved.' };
	},
	sync: async ({ request }) => {
		const id = text(await request.formData(), 'id');
		if (id) await syncAccount(id); else await syncAll((a) => a.platform !== 'x');
		const failed = accountRows().filter((a) => (!id || a.id === id) && a.sync_error);
		return failed.length ? fail(400, { form: 'list', problem: `${failed[0].name}: ${failed[0].sync_error}` }) : { form: 'list', done: 'Up to date.' };
	},
	remove: async ({ request }) => {
		const id = text(await request.formData(), 'id');
		tx(() => db.prepare('DELETE FROM accounts WHERE id = ?').run(id));
		return { form: 'list', done: 'Account removed, along with its posts.' };
	},
	removeSample: async () => { removeSample(); redirect(303, '/'); },
	addSample: async () => { addSample(); redirect(303, '/'); }
};

export const actions: Actions = DEMO
	? Object.fromEntries(Object.keys(all).map((name) => [name, () => fail(403, { form: 'list', problem: DEMO_NOTE })]))
	: all;
