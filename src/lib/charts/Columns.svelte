<script lang="ts">
	import Tip from '$lib/ui/Tip.svelte';
	import { compact, month, monthYear, ticks } from '$lib/ui/format';
	let { data, unit, partialLast = true }: { data: { start: number; value: number; posts: number }[]; unit: string; partialLast?: boolean } = $props();
	let w = $state(640), on = $state<number | null>(null);
	const H = 240, L = 46, T = 14, B = 28;
	const axis = $derived(ticks(Math.max(...data.map((d) => d.value), 0)));
	const top = $derived(axis[axis.length - 1]);
	const band = $derived((w - L) / Math.max(1, data.length));
	const bw = $derived(Math.min(24, band - 6));
	const y = $derived((v: number) => T + (H - T - B) * (1 - v / top));
	const x = $derived((i: number) => L + band * (i + 0.5));
	const best = $derived(data.reduce((m, d, i) => (d.value > data[m].value ? i : m), 0));
</script>

<div class="chart" bind:clientWidth={w}>
	<svg width={w} height={H} role="img" aria-label="{unit} by month">
		{#each axis as t (t)}
			<line x1={L} x2={w} y1={y(t)} y2={y(t)} stroke="var(--line)" stroke-opacity={t ? 0.55 : 1} />
			<text x={L - 8} y={y(t) + 4} text-anchor="end" class="num">{compact(t)}</text>
		{/each}
		{#each data as d, i (d.start)}
			{const h = $derived(Math.max(0, y(0) - y(d.value)))}
			{const r = $derived(Math.min(4, h))}
			<path d="M{x(i) - bw / 2} {y(0)}v{-(h - r)}q0 {-r} {r} {-r}h{bw - 2 * r}q{r} 0 {r} {r}v{h - r}Z" fill="var(--leaf)" opacity={partialLast && i === data.length - 1 ? 0.5 : on === null || on === i ? 1 : 0.6} />
			{#if i === best && d.value}<text x={x(i)} y={y(d.value) - 6} text-anchor="middle" class="val">{compact(d.value)}</text>{/if}
			{#if band > 34 || i % 2 === (data.length - 1) % 2}<text x={x(i)} y={H - 8} text-anchor="middle">{month(d.start)}</text>{/if}
			<rect x={L + band * i} y="0" width={band} height={H} fill="transparent" role="img" aria-label="{monthYear(d.start)}: {compact(d.value)} {unit}"
				onpointerenter={() => (on = i)} onpointerleave={() => (on = null)} />
		{/each}
	</svg>
	{#if on !== null}
		<Tip x={x(on)} y={y(data[on].value / 2)} width={w}><b>{compact(data[on].value)} {unit}</b><span>{monthYear(data[on].start)}{partialLast && on === data.length - 1 ? ' so far' : ''}, {data[on].posts} posts</span></Tip>
	{/if}
</div>
<details class="astable"><summary>View as table</summary><div><table>
	<thead><tr><th>Month</th><th class="r">{unit}</th><th class="r">Posts</th></tr></thead>
	<tbody>{#each data as d (d.start)}<tr><td>{monthYear(d.start)}</td><td class="r">{d.value.toLocaleString('en-US')}</td><td class="r">{d.posts}</td></tr>{/each}</tbody>
</table></div></details>

<style>.chart { position: relative; } .val { fill: var(--ink); font-weight: 600; }</style>
