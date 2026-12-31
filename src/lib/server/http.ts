/** Errors whose message is safe and useful to show in the interface. */
export class FriendlyError extends Error {}

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** JSON fetch with a timeout and one retry. Never puts the URL in errors: some carry tokens. */
export async function getJson(who: string, url: string | URL, init: RequestInit = {}, retry = true): Promise<Json> {
	let res: Response;
	try {
		res = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
	} catch (e) {
		if (retry) return getJson(who, url, init, false);
		throw new FriendlyError((e as Error).name === 'TimeoutError' ? `${who} took too long to answer. Try again in a minute.` : `Could not reach ${who}. Check the internet connection and the address.`);
	}
	const text = await res.text();
	let body: Json = null;
	try { body = JSON.parse(text); } catch { /* handled below */ }
	if (res.ok && body !== null) return body;
	if (retry && res.status >= 500) {
		await new Promise((r) => setTimeout(r, 1200));
		return getJson(who, url, init, false);
	}
	const e = body?.error;
	const said = String(e?.message ?? body?.error_description ?? body?.message ?? body?.detail ?? (typeof e === 'string' ? e : '') ?? '').slice(0, 240);
	const hint =
		res.status === 400 && said ? ''
		: res.status === 401 ? 'The login or key was not accepted. Reconnect it.'
		: res.status === 402 ? 'The API account has no credits left.'
		: res.status === 403 ? 'Access was refused. The app may be missing a permission.'
		: res.status === 404 ? 'Not found. Check the spelling.'
		: res.status === 429 ? 'Rate limit reached. Try again later.'
		: `Request failed (${res.status}).`;
	throw new FriendlyError(`${who}: ${[hint, said && `It said: “${said}”`].filter(Boolean).join(' ')}`);
}

export const form = (data: Record<string, string>): RequestInit => ({
	method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(data)
});
export const query = (base: string, params: Record<string, string | number>) => `${base}?${new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))}`;

/** Run `fn` over items a few at a time, keeping order. */
export async function pool<T, R>(items: T[], size: number, fn: (t: T) => Promise<R>): Promise<R[]> {
	const out = new Array<R>(items.length);
	let next = 0;
	await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
		while (next < items.length) { const i = next++; out[i] = await fn(items[i]); }
	}));
	return out;
}
export const num = (x: unknown): number | null => (x === null || x === undefined || x === '' || Number.isNaN(Number(x)) ? null : Number(x));
