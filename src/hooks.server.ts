import type { Handle, ServerInit } from '@sveltejs/kit';
import { DEMO } from '$lib/server/mode';
import { startAutoSync } from '$lib/server/sync';

export const init: ServerInit = () => {
	if (!DEMO) startAutoSync();
};

/**
 * There is no sign-in, so the app only answers to addresses that mean "this computer", plus
 * ORIGIN if one is set. Otherwise a hostile website could point its own domain at 127.0.0.1
 * and read the data through the visitor's browser.
 */
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
const own = process.env.ORIGIN && URL.canParse(process.env.ORIGIN) ? new URL(process.env.ORIGIN).host : null;

export const handle: Handle = async ({ event, resolve }) => {
	const host = event.request.headers.get('host') ?? '';
	if (!DEMO && !LOCAL.test(host) && host !== own) return new Response('This address is not allowed. Open the app on localhost, or set ORIGIN to the address you use.', { status: 403 });
	const response = await resolve(event);
	response.headers.set('x-content-type-options', 'nosniff');
	response.headers.set('referrer-policy', 'strict-origin-when-cross-origin');
	response.headers.set('x-frame-options', 'DENY');
	response.headers.set('permissions-policy', 'camera=(), microphone=(), geolocation=()');
	return response;
};
