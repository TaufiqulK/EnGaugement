import { redirect } from '@sveltejs/kit';
import { timingSafeEqual } from 'node:crypto';
import { SPEC } from '$lib/gauge/platforms';
import { OAUTH } from '$lib/server/connectors';
import type { Provider } from '$lib/server/connectors/types';
import { accountRow, accountRows, getCredentials, tx, upsertAccount } from '$lib/server/db';
import { FriendlyError } from '$lib/server/http';
import { saveConnection, syncAccount } from '$lib/server/sync';
import { DEMO } from '$lib/server/mode';
import type { RequestHandler } from './$types';

const back = (key: 'problem' | 'done', text: string) => redirect(303, `/connect?${new URLSearchParams({ [key]: text })}`);

/** Step 2: the platform sends them back with a one-time code, which becomes a stored login. */
export const GET: RequestHandler = async ({ params, url, cookies }) => {
	if (DEMO) redirect(303, '/connect');
	const provider = params.provider as Provider, auth = OAUTH[provider], cred = getCredentials(provider);
	if (!auth || !cred) return back('problem', 'That platform is not set up yet.');
	const expected = Buffer.from(cookies.get(`login_${provider}`) ?? ''), got = Buffer.from(url.searchParams.get('state') ?? '');
	cookies.delete(`login_${provider}`, { path: '/connect' });
	const code = url.searchParams.get('code');
	if (url.searchParams.get('error') || !code) return back('problem', 'The login was cancelled, so nothing was connected.');
	if (!expected.length || expected.length !== got.length || !timingSafeEqual(expected, got)) return back('problem', 'That login took too long or started somewhere else. Try again.');
	let message: string;
	try {
		const session = await auth.exchange(cred, code, `${url.origin}/connect/${provider}/callback`);
		const found = await auth.discover(session);
		const ids = tx(() => {
			const connectionId = `${provider}:${found[0].profile.remoteId}`;
			saveConnection(provider, connectionId, found[0].profile.name, session);
			const cohort = accountRows().find((a) => a.is_mine && a.source !== 'sample')?.cohort ?? 'General';
			return found.map(({ platform, profile }) => {
				const id = upsertAccount({ platform, ...profile, isMine: true, cohort, source: 'api', connectionId });
				return accountRow(id)!.id;
			});
		});
		// Fetching posts can take a while; the page shows progress and refreshes itself.
		void (async () => { for (const id of ids) await syncAccount(id); })();
		message = `Connected ${found.map((f) => `${f.profile.name} on ${SPEC[f.platform].name}`).join(', ')}.`;
	} catch (e) {
		if (!(e instanceof FriendlyError)) console.error(`${provider} login:`, e);
		return back('problem', e instanceof FriendlyError ? e.message : 'The login worked but the platform sent back something unexpected.');
	}
	return back('done', message);
};
