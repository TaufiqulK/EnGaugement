import { gaugeAll } from '$lib/gauge/gauge';
import type { Account, Gauge } from '$lib/gauge/types';
import { loadAccounts, version } from './db';

export const PERIODS = [30, 90, 180, 365];
export const periodOf = (url: URL) => {
	const d = Number(url.searchParams.get('days'));
	return PERIODS.includes(d) ? d : 90;
};

export interface Analysis { accounts: Account[]; gauges: Map<string, Gauge> }
const cache = new Map<number, { stamp: string; value: Analysis }>();
let loaded: { v: number; accounts: Account[] } | undefined;

/** Everything is computed at once because accounts are scored against each other. */
export function analyse(days: number): Analysis {
	const stamp = `${version()}:${Math.floor(Date.now() / 18e5)}`;
	const hit = cache.get(days);
	if (hit?.stamp === stamp) return hit.value;
	if (loaded?.v !== version()) loaded = { v: version(), accounts: loadAccounts() };
	const accounts = loaded.accounts;
	const value = { accounts, gauges: new Map(gaugeAll(accounts, { days, now: Date.now() }).map((g) => [g.accountId, g])) };
	cache.set(days, { stamp, value });
	return value;
}
