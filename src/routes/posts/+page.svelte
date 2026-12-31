<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import Tier from '$lib/ui/Tier.svelte';
	import { compact, day } from '$lib/ui/format';
	let { data } = $props();
	const at = (n: number) => { const u = new URL(page.url); u.searchParams.set('page', String(n)); return u.pathname + u.search; };
	const file = $derived.by(() => { const u = new URLSearchParams(page.url.search); u.delete('page'); return `/posts/download${u.size ? `?${u}` : ''}`; });
	function apply(e: Event) {
		const form = (e.currentTarget as HTMLElement).closest('form')!, u = new URL(page.url);
		u.search = '';
		for (const [k, v] of new FormData(form)) if (v && !(k === 'sort' && v === 'new')) u.searchParams.set(k, String(v));
		void goto(u, { keepFocus: true, noScroll: true });
	}
</script>

<svelte:head><title>Posts | EnGaugement</title></svelte:head>
<h1>Posts</h1>
<p class="sub">{data.total.toLocaleString('en-US')} {data.total === 1 ? 'post' : 'posts'}, each scored mostly against its own account’s form and partly against rivals.</p>

<form class="filters" onsubmit={(e) => { e.preventDefault(); apply(e); }}>
	{#if data.days !== 90}<input type="hidden" name="days" value={data.days} />{/if}
	<label class="field">Account
		<select name="account" value={data.filter.account} onchange={apply}>
			<option value="">All of yours</option><option value="all">Yours and rivals</option>
			<optgroup label="Yours">{#each data.accounts.filter((a) => a.mine) as a (a.id)}<option value={a.id}>{a.label}</option>{/each}</optgroup>
			<optgroup label="Rivals">{#each data.accounts.filter((a) => !a.mine) as a (a.id)}<option value={a.id}>{a.label}</option>{/each}</optgroup>
		</select></label>
	<label class="field">Tier<select name="tier" value={data.filter.tier} onchange={apply}><option value="">Any</option>{#each data.tiers as t (t)}<option>{t}</option>{/each}</select></label>
	<label class="field">Sort by<select name="sort" value={data.filter.sort} onchange={apply}><option value="new">Newest</option><option value="score">Highest score</option><option value="low">Lowest score</option><option value="views">Most views</option><option value="interactions">Most interactions</option></select></label>
	<label class="field grow">Caption contains<input name="q" type="search" value={data.filter.q} /></label>
	<button class="btn">Search</button>
	{#if data.total}<a class="btn quiet" href={file} download data-sveltekit-reload data-sveltekit-preload-data="off">Download as CSV</a>{/if}
</form>

<section class="sheet scroll">
	{#if data.rows.length}
	<table>
		<thead><tr><th>Post</th><th class="hide">Account</th><th class="r hide">Views</th><th class="r hide">Interactions</th><th class="r hide">Against typical</th><th>Score</th></tr></thead>
		<tbody>
			{#each data.rows as r (r.id)}
				<tr><td><a href="/posts/{encodeURIComponent(r.id)}{data.q}">{r.caption || 'No caption'}</a><small class="soft">{r.format}, {day(r.at)}</small></td>
					<td class="hide">{r.account}<small class="soft">{r.platform}</small></td><td class="r hide">{compact(r.views)}</td><td class="r hide">{compact(r.interactions)}</td><td class="r hide">{r.lift.toFixed(1)}×</td>
					<td><Tier score={r.score} none="Settling" /></td></tr>
			{/each}
		</tbody>
	</table>
	{:else}<p>No posts match. Try a longer period or clear a filter. <a href="/posts">Clear all filters</a></p>{/if}
</section>
{#if data.pages > 1}
	<nav class="pages" aria-label="Pages">{#if data.page > 1}<a class="btn" href={at(data.page - 1)}>Previous page</a>{/if}<span class="soft small">Page {data.page} of {data.pages}</span>{#if data.page < data.pages}<a class="btn" href={at(data.page + 1)}>Next page</a>{/if}</nav>
{/if}

<style>
	h1 { margin-bottom: 0.6rem; }
	.filters { display: flex; flex-wrap: wrap; gap: 0.8rem; align-items: end; margin: 1.6rem 0 1.2rem; clear: both; }
	.field { flex: 1 1 9rem; } .grow { flex-grow: 2; }
	th:last-child, td:last-child { padding-left: 1.2rem; }
	td small { display: block; font-size: 0.8125rem; } td a { font-weight: 500; text-decoration-color: transparent; }
	td:first-child { max-width: 30rem; }
	.pages { display: flex; align-items: center; gap: 1rem; margin-top: 1.2rem; }
	@media (max-width: 720px) { .hide { display: none; } }
</style>
