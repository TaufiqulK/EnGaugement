<script lang="ts">
	import Tier from '$lib/ui/Tier.svelte';
	import Change from '$lib/ui/Change.svelte';
	import Advice from '$lib/ui/Advice.svelte';
	import PostList from '$lib/ui/PostList.svelte';
	import { compact, dayYear, signed } from '$lib/ui/format';
	let { data } = $props();
	const names = $derived(new Intl.ListFormat('en').format(data.names));
	const ORD = ['', '1st', '2nd', '3rd'];
</script>

<svelte:head><title>Report | EnGaugement</title></svelte:head>
{#if data.rows.length}
<div class="top">
	<p class="soft">{names}, {dayYear(data.from)} to {dayYear(data.to)}</p>
	<h1>{data.headline}</h1>
	<button class="btn solid" onclick={() => window.print()}>Print or save as PDF</button>
</div>

<div class="stack">
	<dl class="totals">
		<div><dt>Posts</dt><dd>{compact(data.totals.posts)}</dd></div>
		<div><dt>Views</dt><dd>{compact(data.totals.views)}</dd></div>
		<div><dt>Interactions</dt><dd>{compact(data.totals.interactions)}</dd></div>
		<div><dt>Followers, all platforms</dt><dd>{compact(data.totals.followers)}</dd></div>
	</dl>

	<section class="sheet scroll">
		<h2>How each account did</h2>
		<table>
			<thead><tr><th>Account</th><th>Score</th><th>Against rivals</th><th class="r">Followers</th><th class="r">Posts</th><th class="r">Views</th><th class="r">Interactions</th></tr></thead>
			<tbody>{#each data.rows as r (r.id)}
				<tr><td><a href="/accounts/{r.id}{data.q}"><b>{r.platform}</b></a><small class="soft">{r.name}</small></td>
					<td><Tier score={r.score} /><Change points={r.change} days={data.days} /></td>
					<td>{r.rank === null ? 'No rivals added' : `${ORD[r.rank] ?? `${r.rank}th`} of ${r.field}`}</td>
					<td class="r">{compact(r.followers)}{#if r.growth !== null}<small class="soft">{signed(r.growth)} a month</small>{/if}</td>
					<td class="r">{r.posts}</td><td class="r">{r.views ? compact(r.views) : '–'}</td><td class="r">{compact(r.interactions)}</td></tr>
			{/each}</tbody>
		</table>
		<p class="small soft foot">Scores run from 0 to 100, where 50 is normal for an account of that size. Very recent posts are still collecting views.</p>
	</section>

	<section class="deep"><h2>What to do next</h2><Advice wide items={data.advice.map((a) => ({ ...a, href: `/accounts/${a.id}${data.q}` }))} /></section>
	<section class="sheet"><h2>Best posts</h2><PostList items={data.top} q={data.q} /></section>
	<p class="small soft">Made with EnGaugement.</p>
</div>
{:else}
	<h1>Nothing to report yet</h1>
	<p class="sub">Connect an account and this page becomes a summary you can print or send as a PDF.</p>
	<p style="margin-top:1.2rem"><a class="btn solid" href="/connect">Connect an account</a></p>
{/if}

<style>
	.top { display: grid; gap: 0.7rem; justify-items: start; margin-bottom: 1.8rem; } h1 { max-width: 26ch; } .top .btn { margin-top: 0.5rem; }
	.totals { display: grid; grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr)); gap: 1rem 2rem; border-block: 1px solid var(--line); padding: 1rem 0; }
	dt { font-size: 0.875rem; color: var(--ink-2); } dd { font-size: 2.1rem; font-weight: 700; line-height: 1.15; letter-spacing: -0.02em; }
	table { margin-top: 0.8rem; font-size: 0.95rem; } td small { display: block; } td :global(p) { margin-top: 0.2rem; } .foot { margin-top: 0.9rem; }
</style>
