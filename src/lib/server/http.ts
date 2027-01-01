/** Errors whose message is safe and useful to show in the interface. */
export class FriendlyError extends Error {}
/** The request may have gone through even though no clear answer came back. */
export class Unsure extends FriendlyError {}

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any

interface How {
	retry?: boolean;
	timeout?: number;
	/** For requests that publish something: never repeated, and a missing answer is reported as unsure. */
	once?: boolean;
}
const NEVER_LEFT = ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT'];

/** One request with a timeout. Never puts the URL in errors: some carry tokens. */
export async function call(who: string, url: string | URL, init: RequestInit = {}, how: How = {}): Promise<{ body: Json; headers: Headers; status: number }> {
	const { once = false, retry = !once, timeout = once ? 60_000 : 20_000 } = how;
	const unsure = () => new Unsure(`${who} did not confirm the post. Look at the account before trying again, so it does not go out twice.`);
	let res: Response, text: string;
	try {
		res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeout) });
		text = await res.text();
	} catch (e) {
		if (retry) return call(who, url, init, { ...how, retry: false });
		const code = ((e as Error).cause as { code?: string } | undefined)?.code ?? '';
		if (once && !NEVER_LEFT.includes(code)) throw unsure();
		throw new FriendlyError((e as Error).name === 'TimeoutError' ? `${who} took too long to answer. Try again in a minute.` : `Could not reach ${who}. Check the internet connection and the address.`);
	}
	let body: Json = null;
	try { body = JSON.parse(text); } catch { /* handled below */ }
	if (res.ok) return { body, headers: res.headers, status: res.status };
	if (once && res.status >= 500) throw unsure();
	if (retry && res.status >= 500) {
		await new Promise((r) => setTimeout(r, 1200));
		return call(who, url, init, { ...how, retry: false });
	}
	throw refused(who, res.status, body);
}

function refused(who: string, status: number, body: Json) {
	const e = body?.error;
	const said = String(e?.error_user_msg ?? e?.message ?? body?.error_description ?? body?.message ?? body?.detail ?? (typeof e === 'string' ? e : '') ?? '').slice(0, 240);
	const hint =
		status === 400 && said ? ''
		: status === 401 ? 'The login or key was not accepted. Reconnect it.'
		: status === 402 ? 'The API account has no credits left.'
		: status === 403 ? 'Access was refused. The app may be missing a permission.'
		: status === 404 ? 'Not found. Check the spelling.'
		: status === 429 ? 'Rate limit reached. Try again later.'
		: `Request failed (${status}).`;
	return new FriendlyError(`${who}: ${[hint, said && `It said: “${said}”`].filter(Boolean).join(' ')}`);
}

/** JSON fetch with a timeout and one retry. */
export async function getJson(who: string, url: string | URL, init: RequestInit = {}, how: How = {}): Promise<Json> {
	const { body, status } = await call(who, url, init, how);
	if (body === null) throw how.once ? new Unsure(`${who} answered in a way this app does not understand. Look at the account before trying again.`) : refused(who, status, null);
	return body;
}

export const form = (data: Record<string, string>): RequestInit => ({
	method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(data)
});
export const query = (base: string, params: Record<string, string | number>) => `${base}?${new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))}`;

/** Run `fn` over items a few at a time, keeping order. */
export async function pool<T, R>(items: T[], size: number, fn: (t: T, index: number) => Promise<R>): Promise<R[]> {
	const out = new Array<R>(items.length);
	let next = 0;
	await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
		while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
	}));
	return out;
}
export const num = (x: unknown): number | null => (x === null || x === undefined || x === '' || Number.isNaN(Number(x)) ? null : Number(x));
