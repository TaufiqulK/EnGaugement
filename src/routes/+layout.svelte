<script lang="ts">
	import '../app.css';
	import { navigating, page } from '$app/state';
	import { enhance } from '$app/forms';
	import { tierOf } from '$lib/gauge/tiers';
	let { children, data } = $props();
	const NAV = [['/', 'Overview'], ['/posts', 'Posts'], ['/rivals', 'Rivals'], ['/report', 'Report'], ['/connect', 'Accounts'], ['/method', 'How scoring works']];
	const here = (href: string) => (href === '/' ? page.url.pathname === '/' : page.url.pathname.startsWith(href));
	const timed = $derived(!['/connect', '/method', '/compose'].some((p) => page.url.pathname.startsWith(p)));
	const LABEL: Record<number, string> = { 30: '30 days', 90: '90 days', 180: '6 months', 365: 'Year' };
	const withDays = (d: number) => { const u = new URL(page.url); u.searchParams.set('days', String(d)); u.searchParams.delete('page'); return u.pathname + u.search; };
</script>

{#snippet chip(score: number)}<b class="num" title={tierOf(score).name} style:background={tierOf(score).color} style:color={tierOf(score).ink}>{Math.round(score)}</b>{/snippet}

<svelte:head><link rel="icon" href="/favicon.svg" /><meta name="description" content="Scores social media accounts and posts against what is normal for their size, and says what to do next." /><meta name="theme-color" content="#e4d9c3" /></svelte:head>
<a class="skip" href="#main">Skip to content</a>

<div class="app">
	<header>
		<a class="logo" href="/{data.q}"><img src="/favicon.svg" alt="" width="34" height="34" />EnGaugement</a>
		<a class="btn solid write" href="/compose" aria-current={here('/compose') ? 'page' : undefined}>New post</a>
		<nav aria-label="Main">
			{#each NAV as [href, label] (href)}<a href={href + data.q} aria-current={here(href) ? 'page' : undefined}>{label}</a>{/each}
		</nav>
		{#if data.mine.length}
			<nav class="mine" aria-label="Your accounts">
				<p class="small soft">Your accounts</p>
				{#each data.mine as a (a.id)}
					<a href="/accounts/{a.id}{data.q}" aria-current={page.params.id === a.id ? 'page' : undefined}>
						<span class="who">{a.platform}<small>{a.name}</small></span>
						{#if a.score !== null}{@render chip(a.score)}{/if}
					</a>
				{/each}
			</nav>
		{/if}
	</header>

	<div class="body">
		{#if here('/compose')}<!-- That page says for itself when its accounts are made up. -->
		{:else if data.demo}
			<p class="note">This is a live demo. The brands and numbers are made up, and changes are switched off.</p>
		{:else if data.sample}
			<form class="note" method="POST" action="/connect?/removeSample" use:enhance>
				<p>These brands and numbers are made up, so you can see how everything works.</p>
				<span><a href="/connect">Connect your accounts</a><button class="btn quiet small">Remove sample data</button></span>
			</form>
		{/if}
		{#if timed && data.any}
			<div class="period" role="group" aria-label="Period">
				{#each data.periods as d (d)}<a href={withDays(d)} data-sveltekit-noscroll aria-current={data.days === d ? 'true' : undefined}>{LABEL[d]}</a>{/each}
			</div>
		{/if}
		<main id="main" class={{ busy: navigating.to }}>{@render children()}</main>
	</div>
</div>

<style>
	.skip { position: absolute; left: -99rem; } .skip:focus { left: 1rem; top: 1rem; z-index: 9; background: var(--sheet); padding: 0.5rem 1rem; }
	.app { display: grid; grid-template-columns: 15.5rem minmax(0, 1fr); max-width: 90rem; margin: 0 auto; }
	header { position: sticky; top: 0; height: 100dvh; overflow-y: auto; padding: 1.6rem 1rem 1.5rem 1.6rem; display: flex; flex-direction: column; gap: 1.8rem; scrollbar-width: thin; }
	.logo { display: flex; align-items: center; gap: 0.6rem; font: 400 1.62rem/1 var(--display); text-decoration: none; }
	.write { margin-right: 0.6rem; } .write[aria-current] { background: var(--leaf); border-color: var(--leaf); color: #fff; }
	nav { display: grid; gap: 1px; }
	nav a { text-decoration: none; padding: 0.45rem 0.75rem; border-radius: 8px; font-weight: 500; }
	nav a:hover { background: color-mix(in srgb, var(--sheet) 55%, transparent); }
	nav a[aria-current] { background: var(--sheet); }
	.mine > p { padding: 0 0.75rem 0.35rem; }
	.mine a { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 0.7rem; }
	.who { line-height: 1.2; min-width: 0; } .who small { display: block; font-weight: 400; color: var(--ink-2); font-size: 0.8125rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.mine b { font-weight: 700; font-size: 0.9rem; min-width: 2.2rem; text-align: center; border-radius: 6px; padding: 0.1rem 0.3rem; }
	.body { padding: 1.6rem clamp(1rem, 2.6vw, 2.4rem) 4rem; min-width: 0; }
	main { transition: opacity 0.15s 0.12s; } main.busy { opacity: 0.55; }
	.note { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0.2rem 1.5rem; font-size: 0.9rem; padding: 0.35rem 0.6rem 0.35rem 1rem; min-height: 2.9rem; margin-bottom: 1.4rem; border: 1px dashed #a3916f; border-radius: 10px; }
	.note span { display: flex; align-items: center; gap: 0.75rem; }
	.period { float: right; display: flex; background: var(--sheet-deep); border-radius: 9px; padding: 3px; margin: 0.35rem 0 0.5rem 1.5rem; }
	.period a { text-decoration: none; padding: 0.3rem 0.8rem; border-radius: 7px; font-size: 0.875rem; font-weight: 500; }
	.period a[aria-current] { background: var(--sheet); }
	@media print { header, .note, .period { display: none; } .app { display: block; } .body { padding: 0; } }
	@media (max-width: 860px) {
		.app { grid-template-columns: minmax(0, 1fr); }
		header { position: static; height: auto; padding: 1rem 1rem 0; gap: 0.8rem; flex-flow: row wrap; justify-content: space-between; align-items: center; } .write { margin: 0; } header nav { width: 100%; }
		nav { display: flex; flex-wrap: wrap; margin: 0 -0.4rem; } nav a { white-space: nowrap; padding: 0.4rem 0.55rem; }
		.mine { display: none; }
		.body { padding-top: 1rem; }
		.period { float: none; width: fit-content; margin: 0 0 1rem; }
	}
</style>
