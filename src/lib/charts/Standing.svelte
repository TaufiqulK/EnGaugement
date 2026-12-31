<script lang="ts">
	import Tip from '$lib/ui/Tip.svelte';
	import { TIERS, tierOf } from '$lib/gauge/tiers';
	import { compact } from '$lib/ui/format';
	export interface Dot { id: string; name: string; platform: string; group: string; followers: number; score: number; lo: number; hi: number; mine: boolean }
	let { dots, q = '' }: { dots: Dot[]; q?: string } = $props();

	let w = $state(900), on = $state<Dot | null>(null);
	const rows = $derived.by(() => {
		const m = new Map<string, Dot[]>();
		for (const d of dots) { const k = d.group; m.set(k, [...(m.get(k) ?? []), d]); }
		return [...m].map(([name, ds]) => ({ name, ds }));
	});
	const L = $derived(w < 760 ? 0 : 112);
	const ROW = $derived(w < 480 ? 74 : w < 760 ? 96 : 66), TOP = 30;
	const x = $derived((v: number) => L + 8 + ((w - L - 16) * v) / 100);
	const zones = TIERS.map((t, i) => ({ ...t, to: i ? TIERS[i - 1].min : 100 }));
	/** Only name a dot when its label has room; the tooltip and table cover the rest. */
	const labelled = $derived.by(() => {
		const keep = new Set<string>();
		for (const { ds } of rows) {
			const used: [number, number][] = [];
			for (const d of [...ds].sort((a, b) => +b.mine - +a.mine || b.score - a.score)) {
				const half = d.name.length * 3.4 + 4, c = x(d.score), s: [number, number] = [c - half, c + half];
				if (used.every(([a, b]) => s[1] < a || s[0] > b)) used.push(s), keep.add(d.id);
			}
		}
		return keep;
	});
	const H = $derived(TOP + rows.length * ROW + 6);
</script>

<div class="chart" bind:clientWidth={w}>
	<svg width={w} height={H} role="group" aria-label="Every account on the score scale">
		{#each zones as z (z.name)}
			<rect x={x(z.min) + 1} y={TOP - 8} width={x(z.to) - x(z.min) - 2} height="4" rx="2" fill={z.color} />
			{#if x(z.to) - x(z.min) > z.name.length * 6.4}<text x={(x(z.min) + x(z.to)) / 2} y={TOP - 16} text-anchor="middle">{z.name}</text>{/if}
			{#if z.min}<line x1={x(z.min)} x2={x(z.min)} y1={TOP} y2={H} stroke="var(--line)" stroke-opacity="0.6" />{/if}
		{/each}
		{#each rows as row, i (row.name)}
			{const cy = $derived(TOP + i * ROW + ROW / 2 + (L ? 0 : 8))}
			<text x="0" y={L ? cy + 4 : cy - 26} class="row">{row.name}</text>
			<line x1={x(0)} x2={x(100)} y1={cy} y2={cy} stroke="var(--line)" />
			{#each row.ds.toSorted((a, b) => +a.mine - +b.mine) as d (d.id)}
				<a href="/accounts/{d.id}{q}" aria-label="{d.name} on {d.platform}: {Math.round(d.score)}, {tierOf(d.score).name}"
					onpointerenter={() => (on = d)} onpointerleave={() => (on = null)} onfocus={() => (on = d)} onblur={() => (on = null)}>
					{#if d.mine || on === d}<line x1={x(d.lo)} x2={x(d.hi)} y1={cy} y2={cy} stroke={d.mine ? 'var(--leaf)' : 'var(--oak)'} stroke-width="5" stroke-opacity="0.35" stroke-linecap="round" />{/if}
					<circle cx={x(d.score)} {cy} r="14" fill="transparent" />
					<circle cx={x(d.score)} {cy} r={d.mine ? 8 : 5.5} fill={d.mine ? 'var(--leaf)' : 'var(--oak)'} stroke="var(--sheet)" stroke-width="2" />
					{#if labelled.has(d.id)}<text x={x(d.score)} y={cy + 23} text-anchor="middle" class={{ mine: d.mine }}>{d.name}</text>{/if}
				</a>
			{/each}
		{/each}
	</svg>
	{#if on}
		{const i = $derived(rows.findIndex((r) => r.name === on!.group))}
		<Tip x={x(on.score)} y={TOP + i * ROW + 8} width={w}><b>{Math.round(on.score)}, {tierOf(on.score).name}</b><span>{on.name}, {compact(on.followers)} followers<br />Likely between {Math.round(on.lo)} and {Math.round(on.hi)}</span></Tip>
	{/if}
</div>
<p class="key small soft"><i style:background="var(--leaf)"></i>Yours, with its likely range <i style:background="var(--oak)"></i>Rivals</p>
<details class="astable"><summary>View as table</summary><div><table>
	<thead><tr><th>Account</th><th>Group</th><th class="r">Followers</th><th class="r">Score</th><th>Tier</th><th class="r">Likely range</th></tr></thead>
	<tbody>{#each dots.toSorted((a, b) => b.score - a.score) as d (d.id)}<tr><td>{d.name}</td><td>{d.group}</td><td class="r">{compact(d.followers)}</td><td class="r">{Math.round(d.score)}</td><td>{tierOf(d.score).name}</td><td class="r">{Math.round(d.lo)} to {Math.round(d.hi)}</td></tr>{/each}</tbody>
</table></div></details>

<style>
	.chart { position: relative; }
	.row { font-size: 14px; font-weight: 550; fill: var(--ink); }
	.mine { fill: var(--ink); font-weight: 600; }
	.key { display: flex; align-items: center; gap: 0.4rem; margin-top: 0.5rem; }
	.key i { width: 10px; height: 10px; border-radius: 50%; }
	.key i + i, .key i:nth-of-type(2) { margin-left: 1rem; }
</style>
