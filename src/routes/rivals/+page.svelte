<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import PostList from '$lib/ui/PostList.svelte';
	import Dial from '$lib/ui/Dial.svelte';
	import Standing from '$lib/charts/Standing.svelte';
	import { PILLAR_QUESTIONS, WEIGHTS } from '$lib/gauge/gauge';
	import type { PillarKey } from '$lib/gauge/types';
	import { compact, percent, signed } from '$lib/ui/format';
	let { data } = $props();
	const a = $derived(data.a), b = $derived(data.b);
	const pick = (k: 'a' | 'b') => (e: Event) => {
		const u = new URL(page.url);
		u.searchParams.set(k, (e.currentTarget as HTMLSelectElement).value);
		if (k === 'a') u.searchParams.delete('b');
		void goto(u, { noScroll: true, keepFocus: true });
	};
	const rows = $derived(a && b ? (Object.keys(WEIGHTS) as PillarKey[]).map((k) => ({ k, a: a.pillars.find((p) => p.key === k)?.score, b: b.pillars.find((p) => p.key === k)?.score })).filter((r) => r.a !== undefined && r.b !== undefined) as { k: PillarKey; a: number; b: number }[] : []);
	const verdict = $derived.by(() => {
		if (!a || !b) return '';
		const [x, y, w] = data.win >= 0.5 ? [a, b, data.win] : [b, a, 1 - data.win];
		return w < 0.55 ? `${a.name} and ${b.name} are evenly matched` : `Size for size, a ${x.name} post beats a ${y.name} post ${Math.round(w * 100)}% of the time`;
	});
</script>

<svelte:head><title>Rivals | EnGaugement</title></svelte:head>
{#if a && b}
	<h1>{verdict}</h1>
	<div class="picks">
		<label class="field">Account<select value={a.id} onchange={pick('a')}>{#each data.mine as o (o.id)}<option value={o.id}>{o.label}</option>{/each}</select></label>
		<label class="field">Rival on {data.platform}<select value={b.id} onchange={pick('b')}>{#each data.options as o (o.id)}<option value={o.id}>{o.label}</option>{/each}</select></label>
	</div>
	<div class="stack">
		<section class="sheet duel">
			{#each [a, b] as s, i (s.id)}
				<div class="side" style:order={i ? 3 : 1}><h2><i class={i ? 'b' : 'a'}></i>{s.name}</h2><div class="slice"><Dial score={s.score} label={s.name} /></div></div>
			{/each}
			<ul style:order="2">
				{#each rows as r (r.k)}
					<li><span>{PILLAR_QUESTIONS[r.k]}</span>
						<span class="track" role="img" aria-label="{a.name} {Math.round(r.a)}, {b.name} {Math.round(r.b)}"><i class="mid"></i><i class="join" style:left="{Math.min(r.a, r.b)}%" style:width="{Math.abs(r.a - r.b)}%"></i><i class="pt b" style:left="{r.b}%"></i><i class="pt a" style:left="{r.a}%"></i></span>
						<span class="num vals">{Math.round(r.a)} <small>vs</small> {Math.round(r.b)}</span></li>
				{/each}
			</ul>
		</section>

		<div class="cols">
			<section class="s7 sheet scroll">
				<h2>The numbers</h2>
				<table>
					<thead><tr><th></th><th class="r">{a.name}</th><th class="r">{b.name}</th></tr></thead>
					<tbody>
						<tr><td>{a.word[0].toUpperCase() + a.word.slice(1)}</td><td class="r">{compact(a.followers)}</td><td class="r">{compact(b.followers)}</td></tr>
						<tr><td>Interactions last month</td><td class="r">{compact(a.interactions)}</td><td class="r">{compact(b.interactions)}</td></tr>
						{#if a.views && b.views}<tr><td>Views last month</td><td class="r">{compact(a.views)}</td><td class="r">{compact(b.views)}</td></tr>{/if}
						<tr><td>Posts a week</td><td class="r">{a.ppw.toFixed(1)}</td><td class="r">{b.ppw.toFixed(1)}</td></tr>
						<tr><td>Growth a month</td><td class="r">{signed(a.growth)}</td><td class="r">{signed(b.growth)}</td></tr>
						<tr><td>Engagement on a typical post</td><td class="r">{percent(a.rate)}</td><td class="r">{percent(b.rate)}</td></tr>
						<tr><td>Normal for that size</td><td class="r">{percent(a.expected)}</td><td class="r">{percent(b.expected)}</td></tr>
						<tr class="last"><td>Compared with normal</td><td class="r">{a.rate && a.expected ? (a.rate / a.expected).toFixed(2) + '×' : '–'}</td><td class="r">{b.rate && b.expected ? (b.rate / b.expected).toFixed(2) + '×' : '–'}</td></tr>
					</tbody>
				</table>
			</section>
			<section class="s5 plain"><h2>Why not just count likes?</h2>
				<p>Bigger accounts always collect more of everything, and a smaller share of their followers responds to each post. So each account is measured against what is normal at its own size, then those results are compared.</p>
				<p>The headline takes every post from both accounts, adjusts for size, and plays each one off against every post on the other side.</p>
				<p class="small"><a href="/method">How scoring works</a></p></section>
		</div>
		{#if data.learn?.posts.length}
		<section class="sheet"><div class="head"><div><h2>What works for {b.name}</h2>
			{#if data.learn.format}{const f = $derived(data.learn.format)}<p class="sub">Their best format is <b>{f.name.toLowerCase()}</b>, at {f.lift.toFixed(1)}× their typical post. It makes up {percent(f.theirs)} of their posts and {f.yours ? percent(f.yours) : 'none'} of {a.name}’s.</p>{:else}<p class="sub">No single format stands out for them. These are their best posts.</p>{/if}</div></div>
			<PostList items={data.learn.posts} q={data.q} /></section>
		{/if}
		<section class="sheet"><div class="head"><h2>The whole field</h2></div><Standing dots={data.dots} q={data.q} /></section>
	</div>
{:else}
	<h1>Compare with a rival</h1>
	<p class="sub">Add at least two accounts on the same platform, yours and a rival’s, and they will be compared here with audience size taken out of the picture.</p>
	<p style="margin-top:1.2rem"><a class="btn solid" href="/connect">Add a rival</a></p>
{/if}

<style>
	h1 { max-width: 24ch; }
	.picks { display: flex; flex-wrap: wrap; gap: 1rem; margin: 1.4rem 0; clear: both; } .picks .field { flex: 0 1 18rem; }
	.duel { display: grid; gap: clamp(1rem, 3vw, 2.5rem); align-items: center; }
	@media (min-width: 1000px) { .duel { grid-template-columns: minmax(0, 3fr) minmax(0, 5fr) minmax(0, 3fr); } }
	@media (max-width: 999px) { .duel { grid-template-columns: 1fr 1fr; } .duel ul { grid-column: 1 / -1; order: 4 !important; } }
	.side { display: grid; justify-items: center; gap: 0.5rem; } .slice { width: 100%; max-width: 15rem; }
	h2 i, .pt { border-radius: 50%; } h2 i { display: inline-block; width: 12px; height: 12px; margin-right: 0.5rem; }
	.a { background: var(--leaf); } .b { background: var(--oak); }
	.duel li { display: grid; grid-template-columns: 9.6rem 1fr 4.6rem; gap: 0.9rem; align-items: center; padding: 0.7rem 0; border-top: 1px solid var(--line); } .duel li:first-child { border: 0; }
	.track { position: relative; height: 14px; } .track::before { content: ''; position: absolute; inset: 6.5px 0 auto; height: 1px; background: var(--line); }
	.mid { position: absolute; left: 50%; inset-block: -3px; width: 1px; background: var(--ink-2); opacity: 0.6; }
	.join { position: absolute; top: 5px; height: 4px; background: var(--ink-2); opacity: 0.35; } .pt { position: absolute; top: 0; width: 14px; height: 14px; margin-left: -7px; box-shadow: 0 0 0 2px var(--sheet); }
	.vals { text-align: right; white-space: nowrap; } .vals small { color: var(--ink-2); }
	.last td { font-weight: 650; border-bottom: 0; } table { margin-top: 0.6rem; }
	.plain { display: grid; gap: 0.8rem; align-content: start; padding-top: 0.4rem; }
</style>
