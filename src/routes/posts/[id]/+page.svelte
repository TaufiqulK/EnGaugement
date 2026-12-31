<script lang="ts">
	import Advice from '$lib/ui/Advice.svelte';
	import { takeaway } from '$lib/gauge/takeaway';
	import Dial from '$lib/ui/Dial.svelte';
	import { tierOf } from '$lib/gauge/tiers';
	import { compact, dayTime, percent } from '$lib/ui/format';
	let { data } = $props();
	const s = $derived(data.score), tier = $derived(s.score === null ? null : tierOf(s.score));
	const lesson = $derived(data.account.isMine ? takeaway(s, data.post.format) : null);
	const PART = {
		pull: ['Did people see it?', 'Views, against this account’s usual'], grip: ['Did they react?', 'Interactions from the people who saw it'],
		depth: ['Did they comment and share?', 'More than a quick like'], peers: ['Did it beat rivals?', 'Engagement, compared with accounts of similar size']
	};
	const best = $derived([...s.parts].sort((a, b) => b.score - a.score));
	const verdict = $derived(best.length > 1 ? `Strongest on “${PART[best[0].key][0]}” and weakest on “${PART[best[best.length - 1].key][0]}”` : '');
</script>

<svelte:head><title>Post on {data.account.platform} | EnGaugement</title></svelte:head>

<p class="small"><a href="/accounts/{data.account.id}{data.q}">{data.account.name} on {data.account.platform}</a></p>
<h1>{data.post.caption || 'No caption'}</h1>
<p class="sub">{data.post.format}, posted {dayTime(data.post.publishedAt)}. {#if data.post.url}<a href={data.post.url} target="_blank" rel="noreferrer">Open the post</a>{/if}</p>

{#if lesson}<section class="deep"><h2>What to take from it</h2><Advice items={[lesson]} /></section>{/if}

<div class="cols">
	<section class="s7 sheet">
		{#if tier && s.score !== null}
			<div class="score"><div class="dial"><Dial score={s.score} label="Post score" /></div>
				<p><b>Better than {data.beats} of this account’s {data.all.length} posts</b><span class="soft">{verdict}</span></p></div>
			<ul>{#each s.parts as p (p.key)}<li><span><b>{PART[p.key][0]}</b><small>{PART[p.key][1]}</small></span><span class="track"><i style:width="{Math.max(3, p.score)}%" style:background={tierOf(p.score).color}></i></span><b class="num">{Math.round(p.score)}</b></li>{/each}</ul>
		{:else}
			<h2>Still settling</h2>
			<p class="soft">Posts on {data.account.platform} keep collecting engagement for a while. This one is estimated to be {percent(s.maturity)} of the way there, so judging it now would be unfair. {#if s.maturity >= 0.4}The account also needs at least 5 settled posts to compare with.{/if}</p>
		{/if}
	</section>
	<section class="s5 sheet">
		<h2>The numbers</h2>
		<table><thead><tr><th></th><th class="r">This post</th><th class="r">Typical {data.compared}</th></tr></thead>
			<tbody>{#each data.numbers as n (n.label)}<tr><td>{n.label[0].toUpperCase() + n.label.slice(1)}</td><td class="r"><b>{compact(n.value)}</b></td><td class="r soft">{compact(n.typical)}</td></tr>{/each}</tbody></table>
	</section>
</div>

<style>
	h1 { font: 400 clamp(1.5rem, 3vw, 2.3rem)/1.2 var(--display); margin: 0.6rem 0; max-width: 32ch; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 6; line-clamp: 6; -webkit-box-orient: vertical; overflow: hidden; }
	.deep { margin-top: 1.6rem; clear: both; } .cols { margin-top: 1.6rem; clear: both; }
	.score { display: grid; gap: 1rem 1.6rem; align-items: center; margin-bottom: 0.8rem; } @media (min-width: 560px) { .score { grid-template-columns: 13rem 1fr; } }
	.dial { max-width: 13rem; } .score b { display: block; font-size: 1.3rem; line-height: 1.25; margin-bottom: 0.3rem; }
	li { display: grid; grid-template-columns: minmax(0, 1.3fr) 1fr 2rem; gap: 1rem; align-items: center; padding: 0.7rem 0; border-top: 1px solid var(--line); }
	li b { font-weight: 650; } li small { display: block; color: var(--ink-2); } li > b { text-align: right; }
	.track { height: 14px; border-radius: 4px; background: var(--sheet-deep); } .track i { display: block; height: 100%; border-radius: 4px; }
	table { margin-top: 0.6rem; } .cols > * { align-self: start; }
</style>
