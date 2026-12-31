import { gaugeAll, previousScores } from '$lib/gauge/gauge';
import type { Account, Gauge } from '$lib/gauge/types';
import { loadAccounts, version } from './db';

export const PERIODS = [30, 90, 180, 365];
export const periodOf = (url: URL) => {
	const d = Number(url.searchParams.get('days'));
	return PERIODS.includes(d) ? d : 90;
};

export interface Analysis {
	accounts: Account[];
	gauges: Map<string, Gauge>;
	/** Points gained or lost since the period before. Missing when there is no earlier history. */
	change: Map<string, number>;
}
const cache = new Map<number, { stamp: string; value: Analysis }>();
let loaded: { v: number; accounts: Account[] } | undefined;

/** Everything is computed at once because accounts are scored against each other. */
export function analyse(days: number): Analysis {
	const stamp = `${version()}:${Math.floor(Date.now() / 18e5)}`;
	const hit = cache.get(days);
	if (hit?.stamp === stamp) return hit.value;
	if (loaded?.v !== version()) loaded = { v: version(), accounts: loadAccounts() };
	const accounts = loaded.accounts;
	const now = Date.now(), gauges = new Map(gaugeAll(accounts, { days, now }).map((g) => [g.accountId, g])), before = previousScores(accounts, { days, now });
	const change = new Map([...before].filter(([id]) => gauges.get(id)!.score !== null).map(([id, was]) => [id, Math.round(gauges.get(id)!.score!) - Math.round(was)]));
	const value = { accounts, gauges, change };
	cache.set(days, { stamp, value });
	return value;
}
