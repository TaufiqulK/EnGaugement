<script lang="ts">
	import type { FormatRow } from '$lib/gauge/types';
	let { rows }: { rows: FormatRow[] } = $props();
	const max = $derived(Math.max(1.2, ...rows.map((r) => Math.max(Math.abs(Math.log2(r.lo)), Math.abs(Math.log2(r.hi))))));
	const pos = $derived((v: number) => 50 + (Math.log2(v) / max) * 48);
</script>

<ul>
	{#each rows as r (r.format)}
		<li>
			<span>{r.format}<small>{r.n} posts</small></span>
			<span class="track" aria-hidden="true">
				<i class="mid"></i><i class="range" style:left="{pos(r.lo)}%" style:width="{pos(r.hi) - pos(r.lo)}%"></i><i class={['dot', { under: r.lift < 1 }]} style:left="{pos(r.lift)}%"></i>
			</span>
			<b class="num">{r.lift.toFixed(2)}×</b>
		</li>
	{/each}
</ul>

<style>
	li { display: grid; grid-template-columns: 7.5rem 1fr 3.4rem; align-items: center; gap: 0.75rem; padding: 0.55rem 0; border-bottom: 1px solid color-mix(in srgb, var(--line) 70%, transparent); }
	small { display: block; color: var(--ink-2); font-size: 0.8125rem; }
	.track { position: relative; height: 16px; }
	.mid { position: absolute; left: 50%; inset-block: -6px; border-left: 1.5px dashed var(--ink-2); }
	.range { position: absolute; top: 6px; height: 4px; border-radius: 2px; background: var(--ink-2); opacity: 0.35; min-width: 4px; }
	.dot { position: absolute; top: 2px; width: 12px; height: 12px; margin-left: -6px; border-radius: 50%; background: var(--leaf); box-shadow: 0 0 0 2px var(--sheet); }
	.dot.under { background: var(--oak); }
	b { text-align: right; font-weight: 600; }
</style>
