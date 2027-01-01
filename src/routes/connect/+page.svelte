<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { compact, dayTime } from '$lib/ui/format';
	let { data, form } = $props();
	let busy = $state('');
	let platform = $state('bluesky');
	const chosen = $derived(data.byHandle.find((p) => p.id === platform)!);

	// Once real accounts are in, managing them matters more than adding the next one.
	const settled = $derived(data.accounts.some((a) => a.source !== 'sample'));

	// The first real account is almost always your own, and later ones belong in the group you already use.
	const first = $derived(!data.accounts.some((a) => a.isMine && a.source !== 'sample'));
	const group = $derived(data.accounts.find((a) => a.source !== 'sample')?.cohort ?? '');

	/** Shows which form is working, and keeps what was typed if it fails. */
	const working = (name: string) => () => {
		busy = name;
		return async ({ result, update }: { result: { type: string; location?: string }; update: (o?: { reset?: boolean }) => Promise<void> }) => {
			// A login leaves this site, so it needs a real page load.
			if (result.location?.startsWith('/connect/')) return location.assign(result.location);
			await update({ reset: result.type === 'success' }); busy = ''; };
	};
	$effect(() => {
		if (!data.accounts.some((a) => a.syncing)) return;
		const t = setInterval(() => void invalidateAll(), 2000);
		return () => clearInterval(t);
	});

	const HANDLE: Record<string, string> = { instagram: 'nike', youtube: '@nike', x: 'nike', bluesky: 'bsky.app', mastodon: 'Mastodon@mastodon.social' };
	interface Guide { id: string; name: string; gives: string; note?: string; steps: string[]; link: [string, string]; fields: [string, string][] }
	const GUIDE: Guide[] = [
		{ id: 'meta', name: 'Instagram and Facebook', gives: 'Your Pages and professional Instagram accounts, with reach, saves and shares. Also unlocks looking up any rival’s professional Instagram by name.',
			steps: ['Create an app at Meta for Developers and choose the Business type.', 'Add Facebook Login and paste in the redirect address shown here.', 'Copy the App ID and App Secret from Settings, Basic.', 'While the app is in development mode it works for you and anyone you add as a tester. Meta only reviews it if outsiders will log in.', 'To post from here, also add the permissions pages_manage_posts and instagram_content_publish, and switch the app to Live. Until then, only people with a role in the app can see what it posts.'],
			link: ['Meta for Developers', 'https://developers.facebook.com/apps/'], fields: [['clientId', 'App ID'], ['clientSecret', 'App Secret']] },
		{ id: 'youtube', name: 'YouTube', gives: 'Any public channel by name, yours or a rival’s: views, likes, comments and subscribers. Free.',
			steps: ['Create a project in Google Cloud.', 'Enable YouTube Data API v3.', 'Under Credentials, create an API key and paste it here.'],
			link: ['Google Cloud credentials', 'https://console.cloud.google.com/apis/credentials'], fields: [['key', 'API key']] },
		{ id: 'tiktok', name: 'TikTok', gives: 'Your own videos, with views, likes, comments and shares. TikTok does not offer rival lookups, so import a CSV for those.', note: 'TikTok only accepts https addresses, so this works once the site is online or behind a tunnel, not on plain localhost.',
			steps: ['Create an app at TikTok for Developers.', 'Add Login Kit and the scopes user.info.profile, user.info.stats and video.list.', 'Add the redirect address shown here, then copy the client key and secret.'],
			link: ['TikTok for Developers', 'https://developers.tiktok.com/apps/'], fields: [['clientId', 'Client key'], ['clientSecret', 'Client secret']] },
		{ id: 'linkedin', name: 'LinkedIn', gives: 'Company pages you administer, with impressions, reactions, comments, reposts and clicks.', note: 'LinkedIn has to approve your app for this, which can take a while. A CSV import works in the meantime.',
			steps: ['Create an app at LinkedIn Developers and link it to your company page.', 'Request the Community Management API under Products.', 'Under Auth, add the redirect address shown here, then copy the client ID and secret.'],
			link: ['LinkedIn Developers', 'https://www.linkedin.com/developers/apps'], fields: [['clientId', 'Client ID'], ['clientSecret', 'Client secret']] },
		{ id: 'x', name: 'X', gives: 'Any public account by name: impressions, likes, replies, reposts and bookmarks.', note: 'X charges per read: about $0.51 each time an account is synced (up to 100 posts at $0.005, plus $0.01 for the profile). It never syncs on its own; you press the button.',
			steps: ['Create a project in the X developer console and add credits.', 'Copy the app’s bearer token and paste it here.'],
			link: ['X developer console', 'https://console.x.com/'], fields: [['key', 'Bearer token']] },
		{ id: 'threads', name: 'Threads', gives: 'Your own profile and posts, with views, likes, replies, reposts and quotes.', note: 'If Threads refuses a localhost address, use an https tunnel or connect once the site is online.',
			steps: ['In Meta for Developers, create an app with the Threads use case.', 'Add the redirect address shown here and add yourself as a Threads tester.', 'Copy the Threads App ID and secret, which differ from the main app’s.'],
			link: ['Meta for Developers', 'https://developers.facebook.com/apps/'], fields: [['clientId', 'Threads App ID'], ['clientSecret', 'Threads App Secret']] },
		{ id: 'pinterest', name: 'Pinterest', gives: 'Your own pins, with impressions, saves and outbound clicks.',
			steps: ['Create an app at Pinterest Developers and wait for trial access.', 'To post from here, ask for standard access as well. With trial access, only you can see the pins.', 'Add the redirect address shown here, then copy the app ID and secret.'],
			link: ['Pinterest Developers', 'https://developers.pinterest.com/apps/'], fields: [['clientId', 'App ID'], ['clientSecret', 'App secret']] }
	];
	const POSTING: Guide[] = [
		{ id: 'bluesky', name: 'Bluesky', gives: 'Post to your own Bluesky account.', steps: ['In Bluesky, open Settings, Privacy and security, App passwords.', 'Add one called EnGaugement and copy it here. It is not your main password, and you can delete it there at any time.'],
			link: ['Bluesky app passwords', 'https://bsky.app/settings/app-passwords'], fields: [['handle', 'Your handle'], ['key', 'App password']] },
		{ id: 'mastodon', name: 'Mastodon', gives: 'Post to your own Mastodon account, on any server.', steps: ['Type your full address here.', 'Your server asks you to approve EnGaugement, then sends you back.'],
			link: ['mastodon.social', 'https://mastodon.social/'], fields: [['handle', 'Your address']] },
		{ id: 'xpost', name: 'X', gives: 'Post to your own X account.', note: 'X charges for posting: about $0.02 for each post, or $0.20 if it contains a link.',
			steps: ['In the X developer console, open your app and set up user authentication as a web app with read and write access.', 'Add the redirect address shown here exactly as written.', 'Copy the OAuth 2.0 client ID and client secret.'],
			link: ['X developer console', 'https://console.x.com/'], fields: [['clientId', 'Client ID'], ['clientSecret', 'Client secret']] }
	];
	const EXAMPLE: Record<string, string> = { bluesky: 'yourname.bsky.social', mastodon: 'name@mastodon.social' };
	const BUTTON: Record<string, string> = { bluesky: 'Connect', mastodon: 'Log in' };
	const standing = (s: (typeof data.providers)[string]) => s.live.length ? `Connected as ${s.live.join(', ')}${s.posting && !s.posts ? ', reading only' : ''}` : s.ready ? (s.oauth ? 'Set up, not logged in' : 'Ready') : 'Not set up';
</script>

{#snippet message(name: string)}
	{#if form?.form === name}
		{#if 'problem' in form && form.problem}<p class="msg bad" role="alert">{form.problem}</p>{/if}
		{#if 'done' in form && form.done}<p class="msg ok" role="status">{form.done} {#if 'id' in form && form.id}<a href="/accounts/{form.id}">See the results</a>{/if}</p>{/if}
	{/if}
{/snippet}
{#snippet shared(prefix: string)}
	<fieldset><legend>This account is</legend>
		<label><input type="radio" name="side" value="mine" checked={first || prefix === 'csv'} />Mine</label><label><input type="radio" name="side" value="rival" checked={!first && prefix !== 'csv'} />A rival</label></fieldset>
	<label class="field">Group<input name="cohort" list="cohorts" placeholder="Footwear" value={group} /><small>Use one name for you and your rivals. Only accounts in the same group are compared.</small></label>
{/snippet}

{#snippet tracked()}
	<section class="sheet">
		<div class="head"><h2>Everything tracked</h2>
			{#if data.accounts.some((a) => a.source === 'api')}<form method="POST" action="?/sync" use:enhance={working('sync')}><button class="btn" disabled={busy === 'sync'}>{busy === 'sync' ? 'Syncing…' : 'Sync all except X'}</button></form>{/if}</div>
		{@render message('list')}
		{#if data.accounts.length}
		<div class="scroll"><table>
			<thead><tr><th>Account</th><th class="r">Followers</th><th class="r">Posts</th><th>Last sync</th><th>Side and group</th><th></th></tr></thead>
			<tbody>{#each data.accounts as a (a.id)}
				<tr><td><a href="/accounts/{a.id}">{a.name}</a><small class="soft">{a.platform}</small></td><td class="r">{compact(a.followers)}</td><td class="r">{a.posts}</td>
					<td class="small">{#if a.syncing}Syncing…{:else if a.error}<span class="badtext">{a.error}</span>{:else if a.source === 'sample'}Sample{:else if a.source === 'csv'}From CSV{:else if a.syncedAt}{dayTime(a.syncedAt)}{:else}Not yet{/if}</td>
					<td><form class="inline" method="POST" action="?/edit" use:enhance={() => async ({ update }) => update({ reset: false })}><input type="hidden" name="id" value={a.id} />
						<select name="side" aria-label="Side for {a.name} on {a.platform}" value={a.isMine ? 'mine' : 'rival'} onchange={(e) => e.currentTarget.form?.requestSubmit()}><option value="mine">Mine</option><option value="rival">Rival</option></select>
						<input name="cohort" list="cohorts" aria-label="Group for {a.name} on {a.platform}" value={a.cohort} onchange={(e) => e.currentTarget.form?.requestSubmit()} /></form></td>
					<td><div class="row">{#if a.source === 'api'}<form method="POST" action="?/sync" use:enhance={working(a.id)}><input type="hidden" name="id" value={a.id} /><button class="btn quiet small" disabled={busy === a.id}>{busy === a.id ? 'Syncing…' : 'Sync'}</button></form>{/if}
						<form method="POST" action="?/remove" use:enhance={({ cancel }) => { if (!confirm(`Remove ${a.name} on ${a.platform} and its ${a.posts} posts?`)) cancel(); }}><input type="hidden" name="id" value={a.id} /><button class="btn quiet small">Remove</button></form></div></td></tr>
			{/each}</tbody>
		</table></div>
		{:else}<p>Nothing yet. Add an account above, or bring back the sample brands to look around.</p>{/if}
		<form method="POST" action={data.sample ? '?/removeSample' : '?/addSample'} use:enhance><button class="btn quiet small">{data.sample ? 'Remove sample data' : 'Show sample brands'}</button></form>
	</section>
{/snippet}

{#snippet guide(g: Guide)}
	{const s = $derived(data.providers[g.id])}
	<details class="prov" id={g.id} open={form?.form === g.id || data.open === g.id}>
		<summary><h3>{g.name}</h3><span class={['small state', { on: s.live.length || (s.ready && !s.oauth) }]}>{standing(s)}</span></summary>
		<div class="setup">
			<div><p>{g.gives}</p>{#if g.note}<p class="warn small">{g.note}</p>{/if}
				<ol>{#each g.steps as step, i (i)}<li>{step}</li>{/each}</ol>
				<p><a href={g.link[1]} target="_blank" rel="noreferrer">Open {g.link[0]}</a></p></div>
			<div>
				{#if s.oauth}<label class="field">Redirect address to paste there<input readonly value={s.address} onfocus={(e) => e.currentTarget.select()} /></label>{/if}
				<form method="POST" action="?/keys" use:enhance={working(g.id)} autocomplete="off">
					<input type="hidden" name="provider" value={g.id} />
					{#each g.fields as [name, label] (name)}<label class="field">{label}<input {name} type={name === 'clientId' || name === 'handle' ? 'text' : 'password'} required autocomplete="off" autocapitalize="none" spellcheck="false" placeholder={s.ready ? 'Saved. Type to replace' : name === 'handle' ? EXAMPLE[g.id] : ''} /></label>{/each}
					{#if s.posting && s.oauth && g.id !== 'xpost'}<label class="tick"><input type="checkbox" name="post" value="yes" checked={s.posts || data.open === g.id} />Let me post from EnGaugement too</label>{/if}
				<button class="btn solid" disabled={busy === g.id}>{BUTTON[g.id] ?? (s.oauth ? 'Save and log in' : 'Save key')}</button>
				</form>
				{#if s.ready || s.live.length}<div class="row">{#if s.oauth}<a class="btn" href="/connect/{g.id}" data-sveltekit-reload data-sveltekit-preload-data="off">Log in{s.live.length ? ' again' : ''}</a>{#if s.posting && !s.posts && g.id !== 'xpost'}<a class="btn" href="/connect/{g.id}?post" data-sveltekit-reload data-sveltekit-preload-data="off">Allow posting</a>{/if}{/if}
					<form method="POST" action="?/forget" use:enhance={working(g.id)}><input type="hidden" name="provider" value={g.id} /><button class="btn quiet">Delete login and keys</button></form></div>{/if}
				{@render message(g.id)}
			</div>
		</div>
	</details>
{/snippet}

<svelte:head><title>Accounts | EnGaugement</title></svelte:head>
<datalist id="cohorts">{#each data.cohorts as c (c)}<option value={c}></option>{/each}</datalist>
<h1>Accounts</h1>
<p class="sub lead">Everything here uses the platforms’ official connections. You never type your main password for any platform into this site, and login tokens are stored encrypted on this computer.</p>
{#if data.done}<p class="msg ok" role="status">{data.done}</p>{/if}
{#if data.problem}<p class="msg bad" role="alert">{data.problem}</p>{/if}

<div class="stack" inert={data.demo}>
	{#if settled}{@render tracked()}{/if}
	<div class="cols">
		<section class="s6 sheet">
			<h2>Add by name</h2>
			<p class="soft">Yours or a rival’s. No login to that account needed.</p>
			<form method="POST" action="?/add" use:enhance={working('add')}>
				<label class="field">Platform<select name="platform" bind:value={platform}>{#each data.byHandle as p (p.id)}<option value={p.id}>{p.name}{p.ready ? '' : ' (needs setup)'}</option>{/each}</select></label>
				<label class="field">Account name<input name="handle" required autocomplete="off" autocapitalize="none" spellcheck="false" placeholder={HANDLE[platform]} /></label>
				{@render shared('add')}
				{#if !chosen.ready}<p class="small warn">{chosen.name} needs a one-time setup first. <a href="#setup">Set it up below</a>.</p>{/if}
				{#if platform === 'x'}<p class="small warn">X will charge your developer account about $0.51 for this.</p>{/if}
				<button class="btn solid" disabled={busy === 'add'}>{busy === 'add' ? 'Collecting posts…' : 'Add account'}</button>
			</form>
			{@render message('add')}
		</section>
		<section class="s6 sheet" id="csv">
			<h2>Import a CSV</h2>
			<p class="soft">Exports from Meta Business Suite, TikTok Studio, YouTube Studio and most tools work as they are.</p>
			<form method="POST" action="?/csv" enctype="multipart/form-data" use:enhance={working('csv')}>
				<label class="field">Platform<select name="platform">{#each data.platforms as p (p.id)}<option value={p.id}>{p.name}</option>{/each}</select></label>
				<label class="field">Account name<input name="handle" required autocomplete="off" /></label>
				<label class="field">Followers<input name="followers" required inputmode="numeric" placeholder="48200" /></label>
				<label class="field">File<input name="file" type="file" accept=".csv,.tsv,.txt,text/csv" required /></label>
				{@render shared('csv')}
				<button class="btn solid" disabled={busy === 'csv'}>{busy === 'csv' ? 'Reading the file…' : 'Import posts'}</button>
			</form>
			{@render message('csv')}
		</section>
	</div>

	<section id="setup">
		<h2>Platform setup</h2>
		<p class="sub">To read numbers, Bluesky and Mastodon need nothing. The rest ask you to create a free developer app once, so they know who is reading the data.</p>
		{#each GUIDE as g (g.id)}{@render guide(g)}{/each}
	</section>

	<section id="posting">
		<h2>Extra setup for posting</h2>
		<p class="sub">Only needed for <a href="/compose">writing posts here</a>. Instagram, Facebook, Threads, LinkedIn and Pinterest use the setup above: tick “Let me post from EnGaugement too” or press “Allow posting”.</p>
		{#each POSTING as g (g.id)}{@render guide(g)}{/each}
	</section>

	{#if !settled}{@render tracked()}{/if}
</div>

<style>
	.lead { margin: 0.6rem 0 1.6rem; }
	.sheet > form { display: grid; gap: 1rem; margin-top: 1.1rem; justify-items: start; } .sheet > form > :global(.field) { width: 100%; }
	fieldset { border: 0; padding: 0; margin: 0; display: flex; flex-wrap: wrap; gap: 0.4rem 1.4rem; } legend { font-size: 0.875rem; font-weight: 550; margin-bottom: 0.3rem; }
	fieldset label { display: flex; gap: 0.45rem; align-items: center; } input[type='radio'] { accent-color: var(--leaf); width: 1.1rem; height: 1.1rem; }
	input[type='file'] { padding: 0.45rem; }
	.msg { padding: 0.7rem 1rem; border-radius: 10px; margin: 1rem 0 0; } .ok { background: #d3dcb9; } .bad { background: #f0d3c0; } .badtext { color: var(--rust); }
	.warn { border-left: 3px solid var(--oak); padding-left: 0.8rem; }
	.prov { border-top: 1px solid var(--line); } .prov:first-of-type { margin-top: 1.2rem; } .prov:last-of-type { border-bottom: 1px solid var(--line); }
	.prov summary { display: flex; justify-content: space-between; align-items: center; gap: 1rem; padding: 0.9rem 0.2rem; cursor: pointer; list-style: none; } summary::-webkit-details-marker { display: none; }
	.prov summary:hover h3 { text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 0.2em; }
	.state { color: var(--ink-2); text-align: right; } .state.on { color: var(--leaf); font-weight: 600; }
	.setup { display: grid; gap: 1.2rem 3rem; padding: 0.2rem 0.2rem 1.6rem; } .setup > div { display: grid; gap: 1rem; align-content: start; min-width: 0; } .setup form { display: grid; gap: 0.9rem; justify-items: start; } .setup form :global(.field) { width: 100%; }
	@media (min-width: 900px) { .setup { grid-template-columns: 1.2fr 1fr; } }
	.tick { display: flex; gap: 0.5rem; align-items: center; } .tick input { accent-color: var(--leaf); width: 1.1rem; height: 1.1rem; } .prov { scroll-margin-top: 1rem; }
	.setup ol { list-style: decimal; padding-left: 1.2rem; display: grid; gap: 0.35rem; }
	.row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; } td small { display: block; }
	.inline { display: flex; gap: 0.4rem; } .inline select, .inline input { min-height: 2.1rem; border: 1px solid var(--line); border-radius: 7px; background: #fbf7ee; padding: 0.2rem 0.5rem; font-size: 0.875rem; } .inline input { width: 10rem; }
	td { vertical-align: middle; }
</style>
