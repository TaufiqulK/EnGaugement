<script lang="ts">
	import Dial from '$lib/ui/Dial.svelte';
	import Change from '$lib/ui/Change.svelte';
	import Plan from '$lib/ui/Plan.svelte';
	import Advice from '$lib/ui/Advice.svelte';
	import PostList from '$lib/ui/PostList.svelte';
	import Pillars from '$lib/charts/Pillars.svelte';
	import Posts from '$lib/charts/Posts.svelte';
	import Columns from '$lib/charts/Columns.svelte';
	import Line from '$lib/charts/Line.svelte';
	import Heat from '$lib/charts/Heat.svelte';
	import Formats from '$lib/charts/Formats.svelte';
	import { tierOf } from '$lib/gauge/tiers';
	import { PILLAR_NAMES } from '$lib/gauge/gauge';
	import { compact, percent, signed } from '$lib/ui/format';
	let { data } = $props();
	const a = $derived(data.account), g = $derived(data.gauge);
	const tier = $derived(g.score === null ? null : tierOf(g.score));
	const findings = $derived(g.patterns.filter((p) => p.q < 0.2).slice(0, 4));
	const ranked = $derived([...g.pillars].sort((x, y) => y.score - x.score));
	const low = $derived(ranked[ranked.length - 1]);
	const SURE = { Firm: 'Quite certain', Fair: 'Fairly certain', Tentative: 'A rough estimate', None: '' };
</script>

<svelte:head><title>{a.name} on {a.platform} | EnGaugement</title></svelte:head>

<h1>{a.name} on {a.platform}</h1>
<p class="sub lead">{compact(a.followers)} {a.word}{#if g.growth30 !== null}, {signed(g.growth30)} a month{/if}. {g.postsPerWeek.toFixed(1)} posts a week.
	{#if a.url}<a href={a.url} target="_blank" rel="noreferrer">Open @{a.handle}</a>{/if}</p>
{#if a.syncError}<p class="err">The last sync failed. {a.syncError} <a href="/connect">Go to Accounts</a></p>{/if}

<div class="stack">
	<section class="sheet top">
		<div class="dial">
			<Dial score={g.score} lo={g.lo} hi={g.hi} label="{a.name} on {a.platform}" />
			{#if tier}<p class="mean">{tier.meaning}</p><Change points={data.change} days={data.days} />
				<p class="small soft">{SURE[g.confidence]}: between {Math.round(g.lo)} and {Math.round(g.hi)}, from {g.settledPosts} posts.</p>{/if}
		</div>
		<div>
			{#if tier}
				<div class="ends"><p class="up"><span>Strongest area</span><b>{PILLAR_NAMES[ranked[0].key]}</b></p><p class={low.score < 42 ? 'down' : 'even'}><span>{low.score < 42 ? 'Weakest area' : 'Lowest, but fine'}</span><b>{PILLAR_NAMES[low.key]}</b></p></div>
				<Pillars pillars={g.pillars} missing={g.missing} />
			{:else}<h2>No score yet</h2><p>A score needs at least 5 posts that have had time to collect engagement. There are {g.settledPosts} in this period, so try a longer one.</p>{/if}
		</div>
	</section>

	<section class="deep"><h2>What to do next</h2><Advice wide items={g.insights} /></section>

	{#if a.isMine && g.plan}
	<section class="sheet"><div class="head"><div><h2>A plan for next week</h2><p class="sub small">{g.plan.slots.length} {g.plan.slots.length === 1 ? 'post' : 'posts'}, built from this account’s own results: its best times, and mostly its best format.</p></div></div><Plan plan={g.plan} /></section>
	{/if}

	{#if g.score !== null}
	<div class="cols">
		<section class="s5 sheet fit">
			<h2>What “normal” means here</h2>
			<dl>
				<div><dt>Your typical post</dt><dd>{percent(g.rate)}</dd></div>
				<div><dt>Normal for this size</dt><dd>{percent(g.expectedRate)}</dd></div>
			</dl>
			<p class="small soft">Interactions as a share of {g.rateBase === 'followers' ? a.word : 'views'}.</p>
			{#if data.peers.length}
				<h3>Rivals in {a.cohort}</h3>
				<ul>{#each data.peers as p (p.id)}<li><a href="/rivals?a={a.id}&b={p.id}">{p.name}</a><span class="w" title="How much this rival counts, by closeness in size"><i style:width="{p.weight * 100}%"></i></span></li>{/each}</ul>
				<p class="small soft">Rivals closer to you in size count for more, shown by longer bars.</p>
			{:else}<p class="small">Only {data.basis === 'guess' ? 'a rough starting guess' : 'published averages'} so far. <a href="/connect">Add rivals</a> in the same group for a fairer comparison.</p>{/if}
		</section>
		{#if g.formats.length > 1}
		<section class="s7 sheet"><div class="head"><div><h2>Which formats work</h2><p class="sub small">Engagement against your typical post, the dashed line. The grey bar is the likely range.</p></div></div><Formats rows={g.formats} /></section>
		{/if}
	</div>
	{/if}

	{#if data.dots.length}
	<section class="sheet">
		<div class="head"><div><h2>Every post</h2><p class="sub small">Height is interactions compared with your typical post, the dashed line. Colour is the post’s tier. Hollow dots are still settling.</p></div><a class="small" href="/posts?account={a.id}{data.q.replace('?', '&')}">See as a list</a></div>
		<Posts dots={data.dots} q={data.q} />
	</section>
	{/if}

	<div class="cols">
		{#if g.timing.some((c) => c.n)}
		<section class="{findings.length ? 's7' : ''} sheet"><div class="head"><div><h2>When to post</h2><p class="sub small">Darker green did better. Format differences are removed. Times are {data.zone.replace('_', ' ')}.</p></div></div><Heat cells={g.timing} /></section>
		{/if}
		{#if findings.length}
		<section class="s5 sheet"><h2>Habits that matter</h2>
			<ul class="find">{#each findings as p (p.label)}
				<li><b class={p.effect > 0.5 ? 'win' : 'lose'}>{p.effect > 0.5 ? 'Helps' : 'Hurts'}</b><span>{p.label}<small class="soft">Beats posts without it {percent(p.effect)} of the time, across {p.n} posts. {p.q < 0.05 ? 'Strong evidence.' : 'Some evidence.'}</small></span></li>
			{/each}</ul>
			<p class="small soft">50% would mean no difference. These are links, not proof of cause.</p>
		</section>
		{/if}
	</div>

	<div class="cols">
		<section class="{data.snapshots.length > 1 ? 's7' : ''} sheet"><div class="head"><h2>{data.hasViews ? 'Views' : 'Interactions'} by month</h2></div>
			<Columns data={g.months.map((m) => ({ start: m.start, posts: m.posts, value: data.hasViews ? m.views : m.interactions }))} unit={data.hasViews ? 'views' : 'interactions'} /></section>
		{#if data.snapshots.length > 1}<section class="s5 sheet"><div class="head"><h2>{a.word[0].toUpperCase() + a.word.slice(1)}</h2></div><Line data={data.snapshots} unit={a.word} /></section>{/if}
	</div>

	<div class="cols">
		<section class="s6 sheet"><div class="head"><h2>Best posts</h2></div><PostList items={data.top} q={data.q} /></section>
		<section class="s6 sheet"><div class="head"><h2>Weakest posts</h2></div><PostList items={data.low} q={data.q} /></section>
	</div>
</div>

<style>
	.lead { margin: 0.7rem 0 1.6rem; }
	.err { background: #f0d9c8; border-radius: 10px; padding: 0.7rem 1rem; margin-bottom: 1.2rem; }
	.top { display: grid; gap: clamp(1.2rem, 3vw, 3rem); align-items: center; clear: both; }
	@media (min-width: 1000px) { .top { grid-template-columns: minmax(0, 4fr) minmax(0, 7fr); } }
	.dial { max-width: 23rem; width: 100%; justify-self: center; text-align: center; display: grid; gap: 0.5rem; }
	.mean { font-size: 1.2rem; font-weight: 700; line-height: 1.25; text-wrap: balance; }
	.ends { display: grid; grid-template-columns: 1fr 1fr; gap: 0.8rem; margin-bottom: 0.8rem; }
	.ends p { border-radius: 10px; padding: 0.6rem 0.9rem; } .ends span { display: block; font-size: 0.875rem; } .ends b { font-size: 1.25rem; font-weight: 700; }
	.up { background: #dfe8cc; } .down { background: #f3d6c5; } .even { background: var(--sheet-deep); }
	.fit { align-self: start; display: grid; gap: 0.9rem; }
	dl { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
	dt { font-size: 0.875rem; color: var(--ink-2); } dd { font-size: 1.7rem; font-weight: 600; line-height: 1.2; }
	.fit li { display: grid; grid-template-columns: 1fr 45%; align-items: center; gap: 1rem; padding: 0.35rem 0; }
	.w { height: 6px; border-radius: 3px; background: var(--sheet-deep); overflow: hidden; } .w i { display: block; height: 100%; background: var(--oak); }
	.find { display: grid; gap: 1rem; margin: 1rem 0; }
	.find li { display: grid; grid-template-columns: 4rem 1fr; gap: 0.9rem; align-items: start; }
	.find b { font-size: 0.875rem; font-weight: 700; text-align: center; border-radius: 6px; padding: 0.15rem 0; } .win { background: #356b28; color: #fff; } .lose { background: #8c3a20; color: #fff; }
	.find span { font-weight: 650; } .find small { display: block; font-weight: 400; font-size: 0.875rem; }
</style>
