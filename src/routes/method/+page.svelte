<script lang="ts">
	import { TIERS } from '$lib/gauge/tiers';
	import { PILLAR_NAMES, PILLAR_QUESTIONS, WEIGHTS } from '$lib/gauge/gauge';
	import { SPEC } from '$lib/gauge/platforms';
	import { PLATFORMS, type PillarKey } from '$lib/gauge/types';
	const PILLARS: Record<PillarKey, string> = {
		resonance: 'Interactions per post for the audience size. Small accounts naturally get a higher rate than huge ones, so each account is held to the rate that is normal at its own size.',
		reach: 'Views per post for the audience size. Shows whether posts travel past the people who already follow.',
		momentum: 'Is engagement per post rising or falling? The trend line ignores one-off viral hits, and a trend that could be luck counts for less. Follower growth is mixed in once there is history.',
		depth: 'The share of interactions that took effort, like comments and shares, over quick likes.',
		rhythm: 'Posting pace against what is typical for the platform, minus a penalty for long silences. Posting far more than typical earns nothing extra.',
		consistency: 'Whether good results are repeatable or carried by a few lucky posts.'
	};
	const BASIS = { published: 'Published', derived: 'Worked out from published figures', guess: 'Starting guess' };
	const rate = (v: number) => `${+(v * 100).toPrecision(2)}%`;
</script>

<svelte:head><title>How scoring works | EnGaugement</title></svelte:head>
<h1>How scoring works</h1>
<p class="lede">Every score answers one question: is this account doing better or worse than an account its size should? 50 means exactly as expected. More followers never raises a score by itself.</p>

<section><h2>The tiers</h2>
	<ol class="tiers">{#each TIERS as t, i (t.name)}<li style:background={t.color} style:color={t.ink}><b>{t.name}</b><span class="num">{t.min} to {i ? TIERS[i - 1].min - 1 : 100}</span><small>{t.meaning}</small></li>{/each}</ol></section>

<section><h2>The six questions</h2>
	<dl>{#each Object.keys(WEIGHTS) as PillarKey[] as k (k)}<div><dt>{PILLAR_QUESTIONS[k]}<b class="num">{Math.round(WEIGHTS[k] * 100)}%</b></dt><dd><b>{PILLAR_NAMES[k]}.</b> {PILLARS[k]}</dd></div>{/each}</dl>
	<p>If a platform hides a number, that question is left out and the others share its weight. A missing number is never treated as zero.</p></section>

<section><h2>What “normal” means</h2>
	<p>At first, normal comes from the benchmarks in the table below. Each rival you add to the same group then pulls it toward what your field really does. Rivals close to you in size pull hardest: one ten times bigger counts for about 60%, and one a hundred times bigger for about 14%.</p>
	<p>Only numbers that everyone can see are used between accounts. Your private saves and reach never give you a head start over a rival whose saves are hidden.</p></section>

<section><h2>How posts are scored</h2>
	<p>A post is measured mainly against the account’s own recent posts in the same format, on views (30%), reactions (30%) and how many people commented or shared (12%). The last 28% compares it with rivals. New posts wait until they have had time to collect engagement: an hour or two on X, about half a day on Instagram, about five days on YouTube.</p></section>

<section><h2>How sure is it?</h2>
	<p>Each score comes with a likely range, found by re-running it 120 times on random mixes of the same posts and on slightly different expectations. Fewer posts or fewer rivals means a wider range. If two ranges overlap a lot, treat the accounts as level.</p></section>

<section><h2>Up, down or no clear change</h2>
	<p>Scores wobble by luck even when nothing has changed, more so for accounts that post little. So a move since the previous period is only called up or down when it is clearly larger than that account’s own wobble. In simulations of accounts that never changed, about one in ten was still called a change by mistake. A move is not shown at all when the history doesn’t reach back far enough.</p></section>

<section><h2>The weekly plan</h2>
	<p>It picks the days and times that did best for the account, one post a day, and gives about half the slots to its best format. A slot is marked “proven” only when at least four posts there did better than usual. The number of posts is a realistic next step: about half again as many as now, up to what is typical for the platform.</p></section>

<section><h2>Starting benchmarks</h2>
	<p>Published studies disagree with each other, because they define engagement differently and sample different accounts. These are starting points. Adding rivals is what makes your scores fair.</p>
	<div class="scroll"><table><thead><tr><th>Platform</th><th>Expected engagement</th><th>Basis</th><th>Source</th></tr></thead>
		<tbody>{#each PLATFORMS as p (p)}{const s = $derived(SPEC[p])}<tr><td>{s.name}</td><td>{rate(s.rate.points[0][1])}{#if s.rate.points.length > 1}{' '}falling to {rate(s.rate.points[s.rate.points.length - 1][1])}{/if} of {s.rateBase === 'views' ? s.words.views : s.words.followers}</td><td>{BASIS[s.rate.basis]}</td><td class="soft">{s.rate.source}</td></tr>{/each}</tbody></table></div></section>

<section><h2>What it can’t tell you</h2>
	<ul><li>Whether views came from ads. Most platforms mix paid and organic.</li><li>Whether engagement turned into sales.</li><li>Why something worked. It finds links between habits and results, and you decide what to test.</li><li>The weights are a judgement, not a law. They live in one place in the code and are easy to change.</li></ul></section>

<style>
	.lede { font-size: 1.25rem; max-width: 52ch; margin: 0.9rem 0 0; line-height: 1.45; }
	section { margin-top: 2.6rem; display: grid; gap: 0.9rem; } section > p, section > ul { max-width: 68ch; } ul { list-style: disc; padding-left: 1.2rem; display: grid; gap: 0.3rem; }
	.tiers { display: flex; flex-wrap: wrap; border-radius: 14px; overflow: hidden; gap: 2px; }
	.tiers li { flex: 1 1 9.5rem; padding: 1rem 1.1rem 1.3rem; display: grid; gap: 0.15rem; align-content: start; } .tiers b { font: 400 1.45rem/1.1 var(--display); }
	dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(19rem, 1fr)); gap: 1.3rem 2.5rem; } dt { font: 400 1.25rem/1.3 var(--display); display: flex; justify-content: space-between; border-bottom: 1px solid var(--line); padding-bottom: 0.3rem; margin-bottom: 0.4rem; } dt b { font: 600 1rem/1.6 var(--body); }
	td { min-width: 8rem; }
</style>
