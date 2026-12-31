<script lang="ts">
	import type { Plan } from '$lib/gauge/types';
	let { plan }: { plan: Plan } = $props();
	const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
	const TIMES = ['midnight to 4am', '4 to 8am', '8am to noon', 'noon to 4pm', '4 to 8pm', '8pm to midnight'];
	const by = $derived(new Map(plan.slots.map((s) => [s.day, s])));
</script>

<ol>
	{#each DAYS as name, d (name)}
		{const s = $derived(by.get(d))}
		<li class={{ on: s, off: !s }}>
			<span class="day">{name}</span>
			{#if s}<b>{s.format}</b><span class="time">{TIMES[s.block]}</span><small>{s.proven ? `Proven: ${s.n} posts did well here` : `Worth testing: ${s.n} ${s.n === 1 ? 'post' : 'posts'} so far`}</small>
			{:else}<span class="rest">No post</span>{/if}
		</li>
	{/each}
</ol>
{#if plan.tip}<p class="tip"><b>For the captions:</b> {plan.tip.toLowerCase()} has gone with better posts on this account.</p>{/if}

<style>
	ol { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 0.6rem; }
	li { border-radius: 10px; padding: 0.7rem 0.8rem 0.8rem; display: grid; gap: 0.15rem; align-content: start; min-height: 8.6rem; border: 1px dashed var(--line); }
	.on { background: #dfe8cc; border: 1px solid #b7c79a; }
	.day { font-size: 0.875rem; color: var(--ink-2); } .on .day { color: var(--ink); }
	b { font-size: 1.1rem; font-weight: 700; line-height: 1.2; margin-top: 0.3rem; } .time { font-weight: 550; line-height: 1.3; }
	small { font-size: 0.8125rem; line-height: 1.3; color: #4c4a30; margin-top: 0.35rem; } .rest { color: var(--ink-2); margin-top: 0.3rem; }
	.tip { margin-top: 1rem; } .tip b { font-size: 1rem; }
	@media (max-width: 1100px) {
		ol { grid-template-columns: 1fr; gap: 0.4rem; } li { min-height: 0; grid-template-columns: 6.5rem 1fr; column-gap: 0.8rem; padding: 0.55rem 0.8rem; align-items: baseline; }
		li > :not(.day) { grid-column: 2; margin-top: 0; } .off { display: none; }
	}
</style>
