import { redirect } from '@sveltejs/kit';
import { randomBytes } from 'node:crypto';
import { OAUTH } from '$lib/server/connectors';
import { openDoor, returnAddress } from '$lib/server/connectors/address';
import type { Ask, Provider } from '$lib/server/connectors/types';
import { getCredentials } from '$lib/server/db';
import { DEMO } from '$lib/server/mode';
import { connections, peek } from '$lib/server/sync';
import type { RequestHandler } from './$types';

/** Step 1 of a login: send the person to the platform's own sign-in page. */
export const GET: RequestHandler = async ({ params, url, cookies, request }) => {
	if (DEMO) redirect(303, '/connect');
	const provider = params.provider as Provider, auth = OAUTH[provider], host = request.headers.get('host') ?? '', server = cookies.get('mastodon_server');
	const cred = getCredentials(provider === 'mastodon' ? `mastodon:${server}` : provider);
	if (!auth || !cred?.clientId) redirect(303, `/connect?open=${provider}#${provider}`);
	if (provider === 'xpost') await openDoor(host);
	// Logging in again must not quietly take away a permission that was already given.
	const post = url.searchParams.has('post') || provider === 'xpost' || provider === 'mastodon' || connections().some((c) => c.provider === provider && peek(c.id)?.postTo?.length);
	const ask: Ask = { state: randomBytes(24).toString('base64url'), verifier: randomBytes(48).toString('base64url'), post };
	cookies.set(`login_${provider}`, [ask.state, ask.verifier, post ? 'post' : 'read'].join('.'), { path: '/connect', httpOnly: true, sameSite: 'lax', secure: url.protocol === 'https:', maxAge: 600 });
	redirect(303, auth.authorizeUrl(cred, returnAddress(provider, url, host), ask));
};
