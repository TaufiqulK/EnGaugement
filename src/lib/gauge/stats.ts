// Small, dependency-free robust statistics. Social data is heavy-tailed, so medians,
// MADs and rank tests are used throughout instead of means and standard deviations.

export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
export const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

export function quantile(xs: number[], q: number): number {
	if (!xs.length) return NaN;
	const s = Float64Array.from(xs).sort();
	const i = (s.length - 1) * q;
	const lo = Math.floor(i);
	return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo);
}
export const median = (xs: number[]) => quantile(xs, 0.5);

/** Median absolute deviation, scaled to match a standard deviation on normal data. */
export function mad(xs: number[]): number {
	const m = median(xs);
	return 1.4826 * median(xs.map((x) => Math.abs(x - m)));
}

/** Standard normal CDF (Abramowitz & Stegun 7.1.26, |error| < 1.5e-7). */
export function phi(z: number): number {
	const x = Math.abs(z) / Math.SQRT2;
	const t = 1 / (1 + 0.3275911 * x);
	const erf =
		1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
	return z >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}

/** Median of all pairwise slopes: a trend line that a single viral post cannot bend. */
export function theilSen(xs: number[], ys: number[]): number {
	const slopes: number[] = [];
	for (let i = 0; i < xs.length; i++)
		for (let j = i + 1; j < xs.length; j++) if (xs[i] !== xs[j]) slopes.push((ys[j] - ys[i]) / (xs[j] - xs[i]));
	return slopes.length ? median(slopes) : 0;
}

/** Mann-Kendall two-sided p-value: could this trend be luck? Input ordered by time. */
export function mannKendall(ys: number[]): number {
	const n = ys.length;
	if (n < 4) return 1;
	let s = 0;
	for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) s += Math.sign(ys[j] - ys[i]);
	const sd = Math.sqrt((n * (n - 1) * (2 * n + 5)) / 18);
	const z = s === 0 ? 0 : (s - Math.sign(s)) / sd;
	return 2 * (1 - phi(Math.abs(z)));
}

/** P(random a beats random b), ties counted as half. 0.5 means evenly matched. */
export function winRate(a: number[], b: number[]): number {
	if (!a.length || !b.length) return NaN;
	let w = 0;
	for (const x of a) for (const y of b) w += x > y ? 1 : x === y ? 0.5 : 0;
	return w / (a.length * b.length);
}

/** Benjamini-Hochberg: adjust p-values when several patterns are tested at once. */
export function benjaminiHochberg(ps: number[]): number[] {
	const order = ps.map((p, i) => [p, i] as const).sort((a, b) => b[0] - a[0]);
	const out = new Array<number>(ps.length);
	let min = 1;
	order.forEach(([p, i], k) => {
		min = Math.min(min, (p * ps.length) / (ps.length - k));
		out[i] = min;
	});
	return out;
}

/** Share of the total held by the top 10% of items (at least one item). */
export function topShare(xs: number[]): number {
	const s = [...xs].sort((a, b) => b - a);
	const total = s.reduce((a, b) => a + b, 0);
	const k = Math.max(1, Math.round(s.length / 10));
	return total ? s.slice(0, k).reduce((a, b) => a + b, 0) / total : 0;
}

/** Seeded PRNG so the same data always yields the same score every time. */
export function rng(seed: string): () => number {
	let h = 1779033703;
	for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 3432918353), (h = (h << 13) | (h >>> 19));
	return () => {
		h = (h + 0x6d2b79f5) | 0;
		let t = Math.imul(h ^ (h >>> 15), 1 | h);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}
export const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());
