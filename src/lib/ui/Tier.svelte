<script lang="ts">
	import { tierOf } from '$lib/gauge/tiers';
	let { score, showScore = true, none = 'No score yet' }: { score: number | null; showScore?: boolean; none?: string } = $props();
	const tier = $derived(score === null ? null : tierOf(score));
</script>

{#if tier}
	<span class="tier" style:background={tier.color} style:color={tier.ink} title={tier.meaning}>
		{#if showScore}<b>{Math.round(score!)}</b>{/if}{tier.name}
	</span>
{:else}<span class="none">{none}</span>{/if}

<style>
	.tier { display: inline-flex; gap: 0.45em; align-items: baseline; padding: 0.12em 0.7em 0.16em; border-radius: 6px; font-size: 0.875rem; font-weight: 550; white-space: nowrap; }
	b { font-weight: 700; }
	.none { font-size: 0.875rem; color: var(--ink-2); white-space: nowrap; }
</style>
