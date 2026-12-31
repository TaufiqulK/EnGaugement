<script lang="ts">
	import { PILLAR_NAMES, PILLAR_QUESTIONS, WEIGHTS } from '$lib/gauge/gauge';
	import { tierOf } from '$lib/gauge/tiers';
	import type { Pillar, PillarKey } from '$lib/gauge/types';
	let { pillars, missing }: { pillars: Pillar[]; missing: PillarKey[] } = $props();
	const order = Object.keys(WEIGHTS) as PillarKey[];
	const sorted = $derived(order.map((k) => pillars.find((p) => p.key === k)).filter((p): p is Pillar => !!p));
	const word = (s: number) => (s >= 56 ? 'Ahead' : s >= 42 ? 'Normal' : 'Behind');
</script>

<ul>
	{#each sorted as p (p.key)}
		{const t = $derived(tierOf(p.score))}
		<li title={p.note}>
			<span class="q"><b>{PILLAR_QUESTIONS[p.key]}</b><small>{PILLAR_NAMES[p.key]}: <strong>{p.actual}</strong>, normal is {p.expected}</small></span>
			<span class="track" aria-hidden="true"><i class="bar" style:width="{Math.max(3, p.score)}%" style:background={t.color}></i><i class="mid"></i></span>
			<span class="word {word(p.score).toLowerCase()}">{word(p.score)}</span>
		</li>
	{/each}
</ul>
<p class="small soft">The line in the middle of each bar is normal for this size.{#if missing.length}{' '}{missing.map((m) => PILLAR_NAMES[m]).join(' and ')} is left out because the platform doesn’t share it.{/if}</p>

<style>
	li { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr) 4.9rem; gap: 1.1rem; align-items: center; padding: 0.6rem 0; border-bottom: 1px solid color-mix(in srgb, var(--line) 70%, transparent); }
	.q b { font-weight: 650; display: block; } small { color: var(--ink-2); font-size: 0.875rem; } strong { color: var(--ink); font-weight: 700; }
	.track { position: relative; height: 14px; border-radius: 4px; background: var(--sheet-deep); }
	.bar { position: absolute; inset: 0 auto 0 0; border-radius: 4px; } .mid { position: absolute; left: calc(50% - 1px); inset-block: -4px; width: 2px; background: var(--ink); }
	.word { font-weight: 700; font-size: 0.875rem; text-align: center; border-radius: 6px; padding: 0.15rem 0; }
	.ahead { background: #dfe8cc; color: #274f1d; } .normal { background: var(--sheet-deep); } .behind { background: #f3d6c5; color: #7a2f18; }
	p { margin-top: 0.8rem; }
	@media (max-width: 560px) { li { grid-template-columns: 1fr 4.9rem; } .track { grid-row: 2; grid-column: 1 / -1; } }
</style>
