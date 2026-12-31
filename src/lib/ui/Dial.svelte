<script lang="ts">
	import { TIERS, tierOf } from '$lib/gauge/tiers';
	let { score, lo, hi, label }: { score: number | null; lo?: number; hi?: number; label: string } = $props();
	const CX = 100, CY = 98, R = 80;
	const at = (v: number, r: number) => { const a = Math.PI * (1 - v / 100); return `${(CX + Math.cos(a) * r).toFixed(2)} ${(CY - Math.sin(a) * r).toFixed(2)}`; };
	const arc = (from: number, to: number, r: number) => `M${at(from, r)}A${r} ${r} 0 0 1 ${at(to, r)}`;
	const tier = $derived(score === null ? null : tierOf(score));
	const zones = TIERS.map((t, i) => ({ name: t.name, color: t.color, from: t.min + (t.min ? 0.6 : 0), to: (i ? TIERS[i - 1].min : 100) - (i ? 0.6 : 0) }));
</script>

<figure>
	<svg viewBox="0 0 200 112" role="img" aria-label="{label}: {score === null ? 'no score yet' : `${Math.round(score)} out of 100, ${tier!.name}`}">
		{#each zones as z (z.name)}<path d={arc(z.from, z.to, R)} stroke={z.color} stroke-width="16" fill="none" opacity={tier && tier.name !== z.name ? 0.38 : 1} />{/each}
		{#if score !== null}
			{#if lo !== undefined && hi !== undefined}<path d={arc(lo, hi, R - 14)} stroke="var(--ink)" stroke-width="3" stroke-linecap="round" fill="none" opacity="0.45" />{/if}
			<g class="needle" style:--turn="{(score / 100) * 180}deg"><path d="M10 98L30 92.5V103.5Z" fill="var(--ink)" /></g>
			<text x="100" y="92" text-anchor="middle" class="big">{Math.round(score)}</text>
		{:else}<text x="100" y="88" text-anchor="middle" class="none">No score yet</text>{/if}
	</svg>
	{#if tier}<figcaption style:background={tier.color} style:color={tier.ink}>{tier.name}</figcaption>{/if}
</figure>

<style>
	figure { display: grid; justify-items: center; gap: 0.35rem; width: 100%; }
	svg { width: 100%; height: auto; }
	.big { font-size: 48px; font-weight: 700; fill: var(--ink); letter-spacing: -0.03em; }
	.none { font-size: 15px; }
	figcaption { font-weight: 700; font-size: 1.05rem; padding: 0.15rem 1rem 0.2rem; border-radius: 7px; }
	/* The needle sweeps up from zero once, when the dial first appears. */
	.needle { transform-origin: 100px 98px; transform: rotate(var(--turn)); animation: sweep 0.9s cubic-bezier(0.2, 0.8, 0.2, 1); }
	@keyframes sweep { from { transform: rotate(0deg); } }
</style>
