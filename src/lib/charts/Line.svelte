<script lang="ts">
	import Tip from '$lib/ui/Tip.svelte';
	import { compact, day, dayYear } from '$lib/ui/format';
	let { data, unit }: { data: { at: number; value: number }[]; unit: string } = $props();
	let w = $state(500), on = $state<number | null>(null);
	const H = 200, L = 50, T = 14, B = 26, R = 10;
	const lo = $derived(Math.min(...data.map((d) => d.value))), hi = $derived(Math.max(...data.map((d) => d.value)));
	const pad = $derived((hi - lo || hi * 0.02 || 1) * 0.15);
	const t0 = $derived(data[0].at), t1 = $derived(data[data.length - 1].at);
	const x = $derived((t: number) => L + ((w - L - R) * (t - t0)) / Math.max(1, t1 - t0));
	const y = $derived((v: number) => T + ((H - T - B) * (hi + pad - v)) / (hi - lo + 2 * pad || 1));
	const path = $derived(data.map((d, i) => `${i ? 'L' : 'M'}${x(d.at).toFixed(1)} ${y(d.value).toFixed(1)}`).join(''));
	const last = $derived(data[data.length - 1]);
	function find(e: PointerEvent) {
		const px = e.clientX - (e.currentTarget as SVGElement).getBoundingClientRect().left;
		on = data.reduce((m, d, i) => (Math.abs(x(d.at) - px) < Math.abs(x(data[m].at) - px) ? i : m), 0);
	}
</script>

<div class="chart" bind:clientWidth={w}>
	<svg width={w} height={H} role="img" aria-label="{unit} over time, from {compact(data[0].value)} to {compact(last.value)}" onpointermove={find} onpointerleave={() => (on = null)}>
		<rect width={w} height={H} fill="transparent" />
		{#each [lo, (lo + hi) / 2, hi] as v, i (i)}
			<line x1={L} x2={w} y1={y(v)} y2={y(v)} stroke="var(--line)" stroke-opacity="0.5" />
			<text x={L - 8} y={y(v) + 4} text-anchor="end" class="num">{compact(v)}</text>
		{/each}
		<text x={L} y={H - 6}>{day(t0)}</text><text x={w - R} y={H - 6} text-anchor="end">{day(t1)}</text>
		{#if on !== null}<line x1={x(data[on].at)} x2={x(data[on].at)} y1={T} y2={H - B} stroke="var(--ink-2)" />{/if}
		<path d={path} fill="none" stroke="var(--leaf)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
		{#if on !== null}<circle cx={x(data[on].at)} cy={y(data[on].value)} r="5" fill="var(--leaf)" stroke="var(--sheet)" stroke-width="2" />
		{:else}<circle cx={x(last.at)} cy={y(last.value)} r="4.5" fill="var(--leaf)" stroke="var(--sheet)" stroke-width="2" />{/if}
	</svg>
	{#if on !== null}<Tip x={x(data[on].at)} y={y(data[on].value)} width={w}><b>{data[on].value.toLocaleString('en-US')} {unit}</b><span>{dayYear(data[on].at)}</span></Tip>{/if}
</div>
<details class="astable"><summary>View as table</summary><div><table>
	<thead><tr><th>Date</th><th class="r">{unit}</th></tr></thead>
	<tbody>{#each data.toReversed() as d (d.at)}<tr><td>{dayYear(d.at)}</td><td class="r">{d.value.toLocaleString('en-US')}</td></tr>{/each}</tbody>
</table></div></details>
<style>.chart { position: relative; }</style>
