<script lang="ts">
	import Change from '$lib/ui/Change.svelte';
	import { enhance } from '$app/forms';
	import Dial from '$lib/ui/Dial.svelte';
	import Advice from '$lib/ui/Advice.svelte';
	import PostList from '$lib/ui/PostList.svelte';
	import Standing from '$lib/charts/Standing.svelte';
	import Columns from '$lib/charts/Columns.svelte';
	import Spark from '$lib/charts/Spark.svelte';
	import { tierOf } from '$lib/gauge/tiers';
	import { compact, signed } from '$lib/ui/format';
	let { data } = $props();
	let metric = $state<'views' | 'interactions'>('views');
	const columns = $derived(data.months.map((m) => ({ start: m.start, value: m[metric], posts: m.posts })));
</script>

<svelte:head><title>Overview | EnGaugement</title></svelte:head>

{#if !data.cards.length}
	<section class="empty">
		<h1>Connect your first account</h1>
		{#if data.rivals}<p class="sub">You are tracking {data.rivals} {data.rivals === 1 ? 'rival' : 'rivals'} but no account of your own yet. If one of them is yours, switch it to “Mine” on the <a href="/connect">Accounts page</a>.</p>
		{:else}<p class="sub">EnGaugement will score it against others its size and tell you what to do next.</p>{/if}
		<ul class="start">
			<li><h2>Try it right now</h2><p>Look up any Bluesky or Mastodon account by name. No setup, no login.</p><a class="btn solid" href="/connect">Look up an account</a></li>
			<li><h2>Bring a file</h2><p>Import a CSV exported from Meta Business Suite, TikTok Studio, YouTube Studio or X.</p><a class="btn" href="/connect#csv">Import a CSV</a></li>
			<li><h2>Connect for good</h2><p>Link Instagram, Facebook, YouTube, TikTok, LinkedIn and more, and the numbers stay up to date.</p><a class="btn" href="/connect#setup">Set up a platform</a></li>
		</ul>
		{#if !data.sample}<form method="POST" action="/connect?/addSample" use:enhance><p class="soft">Just looking? <button class="btn quiet">Show the sample brands</button></p></form>{/if}
	</section>
{:else}
<h1>{data.headline}</h1>
<div class="stack">
	<section aria-label="Your accounts">
		<ul class="cards">
			{#each data.cards as c (c.id)}
				<li><a class="sheet" href="/accounts/{c.id}{data.q}">
					<h2>{c.platform}</h2>
					<Dial score={c.score} label="{c.name} on {c.platform}" />
					{#if c.score !== null}<div><p class="mean">{tierOf(c.score).meaning}</p><Change points={c.change} days={data.days} /></div>{/if}
					<div class="weeks"><Spark values={c.weeks} label="Interactions per week, last six months" /></div>
					<p class="small soft">{compact(c.followers)} {c.word}{#if c.growth !== null}, {signed(c.growth)} a month{/if}</p>
				</a></li>
			{/each}
		</ul>
		<p class="small soft under">Scores run from 0 to 100. 50 is normal for an account of that size.</p>
	</section>

	<section class="deep"><h2>What to do next</h2><Advice wide items={data.advice.map((a) => ({ ...a, href: `/accounts/${a.id}${data.q}` }))} /></section>

	<section class="sheet">
		<div class="head"><h2>You against your rivals</h2></div>
		{#if data.dots.length}<Standing dots={data.dots} q={data.q} />{/if}
	</section>

	<section class="sheet">
		<div class="head"><h2>Traffic by month</h2>
			<div class="toggle" role="group" aria-label="Measure">
				{#each ['views', 'interactions'] as const as m (m)}<button aria-pressed={metric === m} onclick={() => (metric = m)}>{m === 'views' ? 'Views' : 'Interactions'}</button>{/each}
			</div>
		</div>
		<Columns data={columns} unit={metric} />
		<p class="small soft note">All your accounts, counted in the month each post went out. The current month isn’t over yet.</p>
	</section>

	<div class="cols">
		<section class="s6 sheet"><div class="head"><h2>Best posts</h2><a class="small" href="/posts?sort=score{data.q.replace('?', '&')}">All posts</a></div><PostList items={data.top} q={data.q} /></section>
		<section class="s6 sheet"><div class="head"><h2>Weakest posts</h2></div><PostList items={data.low} q={data.q} /></section>
	</div>
</div>
{/if}

<style>
	h1 { max-width: 26ch; margin-bottom: 1.6rem; }
	.empty { padding: 5vh 0; display: grid; gap: 1.2rem; }
	.start { display: grid; grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr)); gap: 1rem; margin-top: 0.8rem; } .start li { background: var(--sheet); border-radius: 14px; padding: 1.5rem; display: grid; gap: 0.6rem; grid-template-rows: auto 1fr auto; justify-items: start; } .start .btn { margin-top: 0.6rem; }
	.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(14.5rem, 1fr)); gap: 1rem; clear: both; }
	.cards a { display: grid; gap: 0.6rem; justify-items: center; text-align: center; text-decoration: none; height: 100%; grid-template-rows: auto auto 1fr auto auto; border: 2px solid transparent; transition: border-color 0.15s; }
	.cards a:hover { border-color: var(--ink); }
	.mean { font-weight: 600; text-wrap: balance; line-height: 1.3; } .weeks { width: 100%; margin-top: 0.4rem; }
	.under { margin-top: 0.7rem; }
	.toggle { display: flex; background: var(--sheet-deep); border-radius: 9px; padding: 3px; }
	.toggle button { border: 0; background: none; padding: 0.25rem 0.8rem; border-radius: 7px; font-size: 0.875rem; font-weight: 500; cursor: pointer; }
	.toggle [aria-pressed='true'] { background: var(--sheet); }
	.note { margin-top: 0.75rem; }
</style>
