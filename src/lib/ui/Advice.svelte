<script lang="ts">
	import type { Insight } from '$lib/gauge/types';
	let { items, wide = false }: { items: (Insight & { where?: string; href?: string })[]; wide?: boolean } = $props();
	const LABEL = { act: 'Fix this', good: 'Keep doing this', watch: 'Watch this' };
</script>

<ul class={{ wide }}>
	{#each items as i (i.title + (i.where ?? ''))}
		<li class={i.tone}>
			<div class="top"><span class="tag">{i.urgent ? 'Act today' : LABEL[i.tone]}</span>{#if i.where}<a class="small" href={i.href}>{i.where}</a>{/if}</div>
			<div class="main"><b class="stat">{i.stat}</b><div><h3>{i.title}</h3><p>{i.body}</p></div></div>
			<p class="do"><b>Next step</b>{i.action}</p>
		</li>
	{/each}
</ul>

<style>
	ul { display: grid; gap: 1rem; }
	@media (min-width: 1100px) { ul.wide { grid-template-columns: 1fr 1fr; } }
	li { background: #fbf7ee; color: var(--ink); border-radius: 12px; border-left: 8px solid var(--tone); padding: 1rem 1.2rem 1.1rem; display: grid; gap: 0.8rem; grid-template-rows: auto 1fr auto; break-inside: avoid; }
	.act { --tone: #8c3a20; --on: #fff; --wash: #f3dccd; } .good { --tone: #356b28; --on: #fff; --wash: #dfe8cc; } .watch { --tone: #b8862f; --on: #1d130a; --wash: #f1e3c1; }
	.top { display: flex; justify-content: space-between; align-items: center; gap: 1rem; }
	.tag { background: var(--tone); color: var(--on); font-weight: 700; font-size: 0.875rem; padding: 0.15rem 0.7rem; border-radius: 6px; white-space: nowrap; }
	.main { display: grid; grid-template-columns: auto 1fr; gap: 1.1rem; align-items: start; }
	.stat { font-size: 2.1rem; line-height: 1.05; font-weight: 700; letter-spacing: -0.02em; min-width: 5.6rem; }
	h3 { font: 700 1.15rem/1.25 var(--body); }
	.main p { font-size: 0.95rem; color: var(--ink-2); margin-top: 0.2rem; }
	.do { background: var(--wash); border-radius: 8px; padding: 0.6rem 0.85rem; font-weight: 550; } .do b { display: block; font-size: 0.8125rem; font-weight: 700; }
	@media print { ul.wide { grid-template-columns: 1fr 1fr; gap: 0.7rem; } li { padding: 0.7rem 0.9rem; gap: 0.5rem; } .stat { font-size: 1.5rem; min-width: 0; } h3 { font-size: 1rem; } }
	@media (max-width: 480px) { .main { grid-template-columns: 1fr; gap: 0.3rem; } }
</style>
