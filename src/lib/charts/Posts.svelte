<script lang="ts">
	import Tip from '$lib/ui/Tip.svelte';
	import { compact, day } from '$lib/ui/format';
	import { tierOf } from '$lib/gauge/tiers';
	export interface Dot { id: string; at: number; lift: number; score: number | null; caption: string; interactions: number; format: string }
	let { dots, q = '' }: { dots: Dot[]; q?: string } = $props();
	let w = $state(800), on = $state<Dot | null>(null);
	const H = 300, L = 44, T = 14, B = 28;
	const lnLift = (d: Dot) => Math.log2(Math.max(d.lift, 1 / 32));
	const hiY = $derived(Math.max(2, Math.ceil(Math.max(...dots.map(lnLift)))));
	const loY = $derived(Math.max(-5, Math.min(-2, Math.floor(Math.min(...dots.map(lnLift))))));
	const t0 = $derived(Math.min(...dots.map((d) => d.at))), t1 = $derived(Math.max(...dots.map((d) => d.at)));
	const x = $derived((t: number) => L + 12 + ((w - L - 24) * (t - t0)) / Math.max(1, t1 - t0));
	const y = $derived((v: number) => T + ((H - T - B) * (hiY - v)) / (hiY - loY));
	const step = $derived(hiY - loY > 6 ? 2 : 1);
	const grid = $derived(Array.from({ length: hiY - loY + 1 }, (_, i) => loY + i).filter((v) => v % step === 0));
	const dates = $derived(Array.from({ length: w < 560 ? 3 : 6 }, (_, i, ) => t0 + ((t1 - t0) * i) / (w < 560 ? 2 : 5)));
	const times = (v: number) => (v >= 0 ? `${2 ** v}×` : `1/${2 ** -v}`);

	/** The pointer only has to be nearest, never dead-centre. */
	function find(e: PointerEvent) {
		const b = (e.currentTarget as SVGElement).getBoundingClientRect(), px = e.clientX - b.left, py = e.clientY - b.top;
		let best: Dot | null = null, gap = 40 ** 2;
		for (const d of dots) {
			const g = (x(d.at) - px) ** 2 + (y(lnLift(d)) - py) ** 2;
			if (g < gap) (gap = g), (best = d);
		}
		on = best;
	}
</script>

<div class="chart" bind:clientWidth={w}>
	<a href={on ? `/posts/${encodeURIComponent(on.id)}${q}` : undefined} tabindex="-1" aria-label="Open the highlighted post">
		<svg width={w} height={H} role="img" aria-label="Every post over time, by how it compares with a typical post" onpointermove={find} onpointerleave={() => (on = null)}>
			<rect width={w} height={H} fill="transparent" />
			{#each grid as v (v)}
				{#if v !== 0}<line x1={L} x2={w} y1={y(v)} y2={y(v)} stroke="var(--line)" stroke-opacity="0.5" />{/if}
				<text x={L - 8} y={y(v) + 4} text-anchor="end">{times(v)}</text>
			{/each}
			{#each dates as t, i (i)}<text x={x(t)} y={H - 6} text-anchor={i === 0 ? 'start' : i === dates.length - 1 ? 'end' : 'middle'}>{day(t)}</text>{/each}
			<line x1={L} x2={w} y1={y(0)} y2={y(0)} stroke="var(--ink-2)" stroke-width="1.5" stroke-dasharray="6 4" />
			{#each dots as d (d.id)}
				<circle cx={x(d.at)} cy={y(lnLift(d))} r={on === d ? 8 : 5} fill={d.score === null ? 'var(--sheet)' : tierOf(d.score).color} stroke={d.score === null ? 'var(--ink-2)' : on === d ? 'var(--ink)' : 'var(--sheet)'} stroke-width="1.5" />
			{/each}
		</svg>
	</a>
	{#if on}
		<Tip x={x(on.at)} y={y(lnLift(on))} width={w}><b>{compact(on.interactions)} interactions, {on.lift.toFixed(1)}× typical</b><span>{on.format}, {day(on.at)}. {on.score === null ? 'Still settling' : `${Math.round(on.score)}, ${tierOf(on.score).name}`}<br />{on.caption.slice(0, 70)}</span></Tip>
	{/if}
</div>

<style>.chart { position: relative; } a[href] { cursor: pointer; } a { display: block; }</style>
