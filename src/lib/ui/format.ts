export const compact = (n: number | null | undefined) =>
	n === null || n === undefined ? '–' : n < 10_000 ? Math.round(n).toLocaleString('en-US') : new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
export const percent = (x: number | null) => {
	if (x === null) return '–';
	const v = Math.abs(x * 100);
	return `${(x * 100).toFixed(v >= 10 ? 0 : v >= 1 ? 1 : v >= 0.1 ? 2 : 3).replace('-', '−')}%`;
};
export const signed = (x: number | null) => (x === null ? '–' : (x > 0 ? '+' : '') + percent(x));
const f = (o: Intl.DateTimeFormatOptions) => (t: number) => new Intl.DateTimeFormat('en-GB', o).format(t);
export const day = f({ day: 'numeric', month: 'short' });
export const dayYear = f({ day: 'numeric', month: 'short', year: 'numeric' });
export const dayTime = f({ weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const month = f({ month: 'short' });
export const monthYear = f({ month: 'long', year: 'numeric' });

/** Clean axis ticks: 0, 20, 40… */
export function ticks(max: number, count = 4): number[] {
	if (!(max > 0)) return [0, 1];
	const raw = max / count, mag = 10 ** Math.floor(Math.log10(raw));
	const step = [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s >= raw)!;
	const out = [0];
	while (out[out.length - 1] < max) out.push(out[out.length - 1] + step);
	return out;
}
