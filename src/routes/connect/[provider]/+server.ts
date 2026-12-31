import { redirect } from '@sveltejs/kit';
import { randomBytes } from 'node:crypto';
import { OAUTH } from '$lib/server/connectors';
import type { Provider } from '$lib/server/connectors/types';
import { getCredentials } from '$lib/server/db';
import { DEMO } from '$lib/server/mode';
import type { RequestHandler } from './$types';

/** Step 1 of a login: send the person to the platform's own sign-in page. */
export const GET: RequestHandler = ({ params, url, cookies }) => {
	if (DEMO) redirect(303, '/connect');
	const provider = params.provider as Provider, auth = OAUTH[provider], cred = getCredentials(provider);
	if (!auth || !cred?.clientId) redirect(303, '/connect');
	const state = randomBytes(24).toString('base64url');
	cookies.set(`login_${provider}`, state, { path: '/connect', httpOnly: true, sameSite: 'lax', maxAge: 600 });
	redirect(303, auth.authorizeUrl(cred, `${url.origin}/connect/${provider}/callback`, state));
};
