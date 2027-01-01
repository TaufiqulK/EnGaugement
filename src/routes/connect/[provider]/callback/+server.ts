import { redirect } from '@sveltejs/kit';
import { timingSafeEqual } from 'node:crypto';
import { SPEC } from '$lib/gauge/platforms';
import { OAUTH } from '$lib/server/connectors';
import { returnAddress } from '$lib/server/connectors/address';
import type { Provider } from '$lib/server/connectors/types';
import { getCredentials } from '$lib/server/db';
import { FriendlyError } from '$lib/server/http';
import { attach, syncAccount } from '$lib/server/sync';
import { DEMO } from '$lib/server/mode';
import type { RequestHandler } from './$types';

/** Step 2: the platform sends them back with a one-time code, which becomes a stored login. */
export const GET: RequestHandler = async ({ params, url, cookies, request }) => {
	if (DEMO) redirect(303, '/connect');
	const provider = params.provider as Provider, auth = OAUTH[provider], host = request.headers.get('host') ?? '';
	// X can only reply to 127.0.0.1, but the login began on localhost, which is where its cookie is.
	if (host.startsWith('127.0.0.1') && !cookies.get(`login_${provider}`)) redirect(302, `http://${host.replace('127.0.0.1', 'localhost')}${url.pathname}${url.search}`);
	const back = (key: 'problem' | 'done', text: string) => redirect(303, `/connect?${new URLSearchParams({ [key]: text })}`);
	const cred = getCredentials(provider === 'mastodon' ? `mastodon:${cookies.get('mastodon_server')}` : provider);
	if (!auth || !cred) return back('problem', 'That platform is not set up yet.');
	const [state = '', verifier = '', mode] = (cookies.get(`login_${provider}`) ?? '').split('.');
	const expected = Buffer.from(state), got = Buffer.from(url.searchParams.get('state') ?? '');
	cookies.delete(`login_${provider}`, { path: '/connect' });
	const code = url.searchParams.get('code');
	if (url.searchParams.get('error') || !code) return back('problem', 'The login was cancelled, so nothing was connected.');
	if (!expected.length || expected.length !== got.length || !timingSafeEqual(expected, got)) return back('problem', 'That login took too long or started somewhere else. Try again.');
	let message: string;
	try {
		const session = await auth.exchange(cred, code, returnAddress(provider, url, host), verifier);
		const found = await auth.discover(session);
		if (mode === 'post' && auth.posting)
			session.postTo = auth.canPost ? await auth.canPost(session) : !session.scope || session.scope.split(/[\s,]+/).includes(auth.posting[0]) ? auth.platforms : [];
		const ids = attach(provider, session, found);
		// Fetching posts can take a while; the page shows progress and refreshes itself. X charges for it, so it waits to be asked.
		if (provider !== 'xpost') void (async () => { for (const id of ids) await syncAccount(id); })();
		message = `Connected ${found.map((f) => `${f.profile.name} on ${SPEC[f.platform].name}`).join(', ')}.`;
		if (mode === 'post') message += session.postTo?.length ? ' You can post from here now.' : ' Permission to post was not given, so this login can only read numbers.';
	} catch (e) {
		if (!(e instanceof FriendlyError)) console.error(`${provider} login:`, e);
		return back('problem', e instanceof FriendlyError ? e.message : 'The login worked but the platform sent back something unexpected.');
	}
	return back('done', message);
};
