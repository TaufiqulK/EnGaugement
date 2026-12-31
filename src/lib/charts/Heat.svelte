<script lang="ts">
	import Tip from '$lib/ui/Tip.svelte';
	import type { TimeCell } from '$lib/gauge/types';
	let { cells }: { cells: TimeCell[] } = $props();
	const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
	const BLOCKS = ['12–4am', '4–8am', '8–noon', 'noon–4', '4–8pm', '8–12pm'];
	let w = $state(500), on = $state<TimeCell | null>(null);
	const L = 40, ROW = 32, T = 22;
	const cw = $derived((w - L) / 6);
	const shade = (z: number) => {
		const t = Math.min(1, Math.abs(z) / 1);
		return `color-mix(in oklab, ${z >= 0 ? '#356b28' : '#c0762f'} ${Math.round(t * 100)}%, #d9d0bd)`;
	};
	const word = (c: TimeCell) => (c.z > 0.35 ? 'Better than usual' : c.z < -0.35 ? 'Weaker than usual' : 'About usual');
</script>

<div class="chart" bind:clientWidth={w}>
	<svg width={w} height={T + ROW * 7} role="group" aria-label="Performance by weekday and time of day">
		{#each BLOCKS as b, i (b)}<text x={L + cw * (i + 0.5)} y="12" text-anchor="middle">{b}</text>{/each}
		{#each DAYS as d, i (d)}<text x="0" y={T + ROW * i + ROW / 2 + 4}>{d}</text>{/each}
		{#each cells as c (`${c.day}${c.block}`)}
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<rect x={L + cw * c.block + 1} y={T + ROW * c.day + 1} width={Math.max(0, cw - 2)} height={ROW - 2} rx="4" fill={c.n ? shade(c.z) : 'transparent'} stroke={on === c ? 'var(--ink)' : c.n ? 'none' : 'var(--line)'} stroke-opacity={on === c ? 1 : 0.6}
				role="img" aria-label="{DAYS[c.day]} {BLOCKS[c.block]}: {c.n ? `${word(c)}, ${c.n} posts` : 'no posts'}" onpointerenter={() => (on = c)} onpointerleave={() => (on = null)} />
		{/each}
	</svg>
	{#if on}<Tip x={L + cw * (on.block + 0.5)} y={T + ROW * (on.day + 0.5)} width={w}><b>{on.n ? word(on) : 'No posts yet'}</b><span>{DAYS[on.day]} {BLOCKS[on.block]}{on.n ? `, from ${on.n} ${on.n === 1 ? 'post' : 'posts'}` : ''}</span></Tip>{/if}
</div>
<p class="key small soft"><i style:background="#c0762f"></i>Weaker <i style:background="#d9d0bd"></i>Usual <i style:background="#356b28"></i>Better <i class="none"></i>No posts</p>

<style>
	.chart { position: relative; }
	.key { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35rem; margin-top: 0.75rem; }
	.key i { width: 18px; height: 10px; border-radius: 3px; } .key i:not(:first-child) { margin-left: 0.8rem; }
	.none { border: 1px solid var(--line); }
</style>
