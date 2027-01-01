<script lang="ts">
	import { onMount } from 'svelte';
	import { beforeNavigate, invalidateAll } from '$app/navigation';
	import { fits, pick, render, shapeFor, thumbnail, type Fit, type Picked } from '$lib/post/photos';
	import { check, MAX_PHOTOS, photosFor, RULES, type Postable } from '$lib/post/rules';
	import { dayTime } from '$lib/ui/format';
	let { data } = $props();
	type Target = (typeof data.targets)[number];
	type Result = { status: 'preparing' | 'sending' | 'sent' | 'failed' | 'unsure'; url?: string | null; problem?: string | null };

	let chosen = $state<string[]>([]);
	let text = $state(''), own = $state<Partial<Record<Postable, string>>>({}), photos = $state<Picked[]>([]);
	let title = $state(''), link = $state(''), fit = $state<Fit>('border');
	let boards = $state<Record<string, { list?: { id: string; name: string }[]; problem?: string; pick: string }>>({});
	let results = $state<Record<string, Result>>({});
	let batch = '', busy = $state(false), tried = $state(false), over = $state(false), said = $state(''), photoProblem = $state('');

	const to = $derived(data.targets.filter((t) => t.ready && chosen.includes(t.id)));
	const platforms = $derived([...new Map(to.map((t) => [t.platform, t.platformName])).entries()]);
	const wording = (p: Postable) => own[p] ?? text;
	const checked = $derived(to.map((t) => ({ t, ...check(t.platform, { text: wording(t.platform), photos: photos.length, board: boards[t.id]?.pick, title, link }, t.limits) })));
	const left = $derived(checked.filter((c) => results[c.t.id]?.status !== 'sent'));
	const blocked = $derived(tried && !busy && left.some((c) => c.problems.length));
	const finished = $derived(to.length > 0 && !left.length);
	const shape = $derived(photos.length && to.some((t) => t.platform === 'instagram') ? shapeFor(photos[0].image, RULES.instagram.shape!) : 0);
	const reshaped = $derived(shape ? photos.filter((p) => !fits(p.image, shape)) : []);
	const pins = $derived(to.filter((t) => t.platform === 'pinterest'));
	const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

	onMount(() => {
		const saved: unknown = JSON.parse(localStorage.getItem('post-to') ?? '[]');
		const kept = data.targets.filter((t) => t.ready && Array.isArray(saved) && saved.includes(t.id)).map((t) => t.id);
		chosen = kept.length ? kept : data.targets.filter((t) => t.ready).slice(0, 3).map((t) => t.id);
	});
	function toggle(id: string) {
		chosen = chosen.includes(id) ? chosen.filter((c) => c !== id) : [...chosen, id];
		localStorage.setItem('post-to', JSON.stringify(chosen));
	}
	$effect(() => { for (const t of pins) if (!boards[t.id]) void loadBoards(t.id); });
	async function loadBoards(id: string) {
		boards[id] = { pick: '' };
		const r = await fetch(`/compose/boards/${encodeURIComponent(id)}`).then((x) => x.json()).catch(() => ({ problem: 'Could not read the boards.' }));
		boards[id] = { list: r.boards, problem: r.problem ?? (r.boards?.length ? undefined : 'This account has no boards yet. Create one on Pinterest first.'), pick: r.boards?.length === 1 ? r.boards[0].id : '' };
	}

	async function add(files: Iterable<File> | null | undefined) {
		const list = [...(files ?? [])], room = MAX_PHOTOS - photos.length;
		photoProblem = list.length > room ? `A post can have ${MAX_PHOTOS} photos at most, so the rest were left out.` : '';
		for (const f of list.slice(0, room)) {
			try { photos.push(await pick(f)); } catch { photoProblem = `“${f.name}” could not be opened. Use a JPG, PNG or WebP photo.`; }
		}
	}
	const earlier = (i: number) => { [photos[i - 1], photos[i]] = [photos[i], photos[i - 1]]; };

	async function send(t: Target, again: boolean): Promise<void> {
		results[t.id] = { status: 'preparing' };
		try {
			const rule = RULES[t.platform], d = new FormData(), about: { alt: string; width: number; height: number }[] = [];
			for (const p of photos.slice(0, photosFor(t.platform, photos.length, t.limits))) {
				const ratio = t.platform === 'instagram' && !fits(p.image, shape) ? shape : undefined;
				const r = await render(p.image, { side: rule.side, bytes: rule.bytes, ratio, fit });
				d.append('photo', r.blob, 'photo.jpg');
				about.push({ alt: p.alt, width: r.width, height: r.height });
			}
			for (const [k, v] of Object.entries({ batch, account: t.id, text: wording(t.platform), about: JSON.stringify(about), again: again ? 'yes' : '', ...(t.platform === 'pinterest' && { board: boards[t.id].pick, title, link }) })) d.set(k, v);
			results[t.id] = { status: 'sending' };
			const r = await fetch('/compose/send', { method: 'POST', body: d });
			results[t.id] = r.headers.get('content-type')?.includes('json') ? await r.json() : { status: 'failed', problem: 'The app did not accept this. Reload the page and try again.' };
		} catch {
			// The app remembers what was sent, so trying again cannot post twice.
			results[t.id] = { status: 'failed', problem: 'The app stopped answering. Check that it is still running, then try again.' };
		}
	}
	async function go(only?: Target) {
		tried = true; said = '';
		const list = only ? left.filter((c) => c.t.id === only.id) : left.filter((c) => results[c.t.id]?.status !== 'unsure');
		if (list.some((c) => c.problems.length)) return;
		if (data.trying) { said = 'These are sample accounts, so nothing was posted. Connect your own to post for real.'; return; }
		batch ||= crypto.randomUUID();
		busy = true;
		const queue = list.map((c) => c.t);
		await Promise.all([1, 2, 3].map(async () => { for (let t = queue.shift(); t; t = queue.shift()) await send(t, !!only); }));
		busy = false;
		await invalidateAll();
	}
	function fresh() {
		text = ''; own = {}; photos = []; title = ''; link = ''; results = {}; batch = ''; tried = false; said = '';
		for (const b of Object.values(boards)) if ((b.list?.length ?? 0) > 1) b.pick = '';
	}
	beforeNavigate(({ cancel, type }) => {
		const unsaved = !finished && !data.trying && (text.trim() || photos.length);
		if ((busy || unsaved) && (type === 'leave' || !confirm(busy ? 'Posts are still being sent. Leave anyway?' : 'Leave without posting? What you wrote will be lost.'))) cancel();
	});
	const STATE = { preparing: 'Preparing photos…', sending: 'Posting…', sent: 'Posted', failed: 'Not posted', unsure: 'Check this one' };
</script>

<svelte:head><title>New post | EnGaugement</title></svelte:head>
<h1>New post</h1>
<p class="sub lead">Write it once and post it everywhere you choose.</p>

{#if data.trying}<p class="tell">These are sample accounts, so you can try the page safely. Nothing will be posted. {#if !data.demo}<a href="/connect#posting">Connect your own</a> when you are ready.{/if}</p>{/if}

<div class="stack">
	<section class="sheet">
		<h2 id="where">Where to post</h2>
		{#if data.targets.length}
			<ul class="places" aria-labelledby="where">
				{#each data.targets as t (t.id)}
					<li>{#if t.ready}<label class="place"><input type="checkbox" checked={chosen.includes(t.id)} disabled={busy || results[t.id]?.status === 'sent'} onchange={() => toggle(t.id)} /><span><b>{t.platformName}</b><small>{t.name}</small></span></label>
						{:else}<a class="place off" href={t.fix} data-sveltekit-reload data-sveltekit-preload-data="off"><span><b>{t.platformName}</b><small>{t.name}</small></span><em>Allow posting</em></a>{/if}</li>
				{/each}
			</ul>
		{:else}<p>None of your accounts are connected yet. Choose one below to start.</p>{/if}
		{#if !data.trying && data.missing.length}<p class="small more">Connect another: {#each data.missing as m (m.id)}<a href={m.fix} data-sveltekit-reload data-sveltekit-preload-data="off">{m.name}</a>{/each}</p>{/if}
		<p class="small soft more">TikTok and YouTube are not here. TikTok only takes photos from a verified public website, and YouTube does not let apps create photo posts.</p>
	</section>

	<div class="cols">
		<section class="s7 sheet write">
			<h2>Your post</h2>
			<div class="field"><span id="photos">Photos</span>
				{#if photos.length}
					<ol class="photos">{#each photos as p, i (p.id)}
						<li><img src={p.thumb} alt={p.alt || p.name} />
							<div><label class="field">Describe photo {i + 1}<input bind:value={p.alt} maxlength="1000" disabled={busy} placeholder="For people who cannot see it" /></label>
								<span class="row">{#if i}<button type="button" class="btn quiet small" disabled={busy} onclick={() => earlier(i)}>Move earlier</button>{/if}<button type="button" class="btn quiet small" disabled={busy} onclick={() => photos.splice(i, 1)}>Remove</button></span></div></li>
					{/each}</ol>
				{/if}
				{#if photos.length < MAX_PHOTOS}
					<label class={['drop', { over }]} ondragover={(e) => { e.preventDefault(); over = true; }} ondragleave={() => (over = false)} ondrop={(e) => { e.preventDefault(); over = false; void add(e.dataTransfer?.files); }}>
						<input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={busy} aria-labelledby="photos" onchange={(e) => { void add(e.currentTarget.files).then(() => (input.value = '')); const input = e.currentTarget; }} />
						<b>{photos.length ? 'Add more photos' : 'Choose photos'}</b><small>or drop them here. Up to {MAX_PHOTOS}, resized for each platform.</small></label>
				{/if}
				{#if photoProblem}<p class="wrong small" role="alert">{photoProblem}</p>{/if}
			</div>
			<label class="field">Description<textarea bind:value={text} rows="6" disabled={busy} placeholder="What do you want to say?"></textarea></label>

			{#if platforms.length > 1}
				<div class="field"><span>Different words for one platform</span>
					<div class="row chips">{#each platforms as [p, name] (p)}<button type="button" class="chip" aria-pressed={own[p] !== undefined} disabled={busy} onclick={() => { own[p] = own[p] === undefined ? text : undefined; }}>{name}</button>{/each}</div></div>
				{#each platforms as [p, name] (p)}{#if own[p] !== undefined}<label class="field">Description for {name}<textarea bind:value={own[p]} rows="4" disabled={busy}></textarea></label>{/if}{/each}
			{/if}

			{#if reshaped.length}
				<fieldset><legend>Instagram</legend>
					<p class="small">{photos.length > 1 ? 'Instagram gives every photo in a post the same shape.' : 'This photo is too tall or too wide for Instagram.'} Choose how to fit {count(reshaped.length, 'photo')}.</p>
					<div class="row fit">{#each [['border', 'Add a white border'], ['crop', 'Crop the edges']] as [v, label] (v)}<label><input type="radio" name="fit" value={v} bind:group={fit} disabled={busy} />{label}<img src={thumbnail(reshaped[0].image, shape, v as Fit)} alt="" /></label>{/each}</div>
				</fieldset>
			{/if}
			{#if pins.length}
				<fieldset><legend>Pinterest</legend>
					{#each pins as t (t.id)}
						{const b = $derived(boards[t.id])}
						{#if b?.problem}<p class="wrong small" role="alert">{b.problem} <button type="button" class="btn quiet small" onclick={() => loadBoards(t.id)}>Try again</button></p>
						{:else if b}<label class="field">Board{pins.length > 1 ? ` for ${t.name}` : ''}<select bind:value={b.pick} disabled={busy || !b.list}><option value="">{b.list ? 'Choose a board' : 'Loading boards…'}</option>{#each b.list ?? [] as o (o.id)}<option value={o.id}>{o.name}</option>{/each}</select></label>{/if}
					{/each}
					<label class="field">Title<input bind:value={title} maxlength="100" disabled={busy} /><small>Optional</small></label>
					<label class="field">Link<input bind:value={link} type="url" inputmode="url" placeholder="https://" disabled={busy} /><small>Optional. Where the pin leads.</small></label>
				</fieldset>
			{/if}
		</section>

		<section class="s5 deep go">
			<h2>{finished ? 'All posted' : 'Check and post'}</h2>
			{#if to.length}
				<ul aria-live="polite">{#each checked as c (c.t.id)}
					{const r = $derived(results[c.t.id])}
					<li class={r?.status}>
						<div class="line"><b>{c.t.platformName}</b>{#if r}<span class="state">{STATE[r.status]}</span>{:else}<span class={['num', 'small', { long: c.used > c.max }]}>{c.used.toLocaleString('en')} of {c.max.toLocaleString('en')} characters</span>{/if}</div>
						{#if r?.status === 'sent'}{#if r.url}<a href={r.url} target="_blank" rel="noreferrer">See it on {c.t.platformName}</a>{/if}
						{:else}
							{#if r?.problem}<p class="small">{r.problem}</p>{/if}
							{#if r?.status === 'unsure'}<button type="button" class="btn small" disabled={busy} onclick={() => go(c.t)}>It is not there, post it again</button>{/if}
							{#if !r || r.status === 'failed'}{#each c.problems as p (p)}<p class={['small', 'problem', { tried }]}>{p}</p>{/each}{#each c.notes as n (n)}<p class="small note">{n}</p>{/each}{/if}
						{/if}
					</li>
				{/each}</ul>
				{#if finished}<button type="button" class="btn main" onclick={fresh}>Write another</button>
				{:else if left.some((c) => results[c.t.id]?.status !== 'unsure')}<button type="button" class="btn main" disabled={busy} onclick={() => go()}>{busy ? 'Posting…' : Object.values(results).some((r) => r.status === 'failed') ? 'Try the rest again' : `Post to ${count(to.length, 'account')}`}</button>
				{:else}<button type="button" class="btn main" onclick={fresh}>Leave it and write another</button>{/if}
				{#if blocked || said}<p class="said" role="alert">{blocked ? 'Fix what is marked above first. Nothing new has been posted.' : said}</p>{/if}
			{:else}<p>Choose at least one account above.</p>{/if}
		</section>
	</div>

	{#if data.recent.length}
		<section class="sheet"><h2>Posted from here</h2>
			<div class="scroll"><table><thead><tr><th>Post</th><th>When</th><th>Where</th></tr></thead><tbody>
				{#each data.recent as r (r.batch)}<tr><td><span class="what">{r.text || count(r.photos, 'photo')}</span></td><td class="when">{dayTime(r.at)}</td><td><span class="row">{#each r.to as o, i (i)}{#if o.status === 'sent' && o.url}<a href={o.url} target="_blank" rel="noreferrer">{o.name}</a>{:else}<span class={{ wrong: o.status !== 'sent' }}>{o.name}{o.status === 'failed' ? ', not posted' : o.status === 'unsure' ? ', check it' : ''}</span>{/if}{/each}</span></td></tr>{/each}
			</tbody></table></div></section>
	{/if}
</div>

<style>
	.lead { margin: 0.6rem 0 1.6rem; }
	.tell { border: 1px dashed #a3916f; border-radius: 10px; padding: 0.7rem 1rem; margin-bottom: 1.4rem; }
	.places { display: grid; grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr)); gap: 0.6rem; margin-top: 1rem; }
	.place { display: flex; align-items: center; gap: 0.8rem; height: 100%; padding: 0.7rem 0.9rem; border: 1.5px solid var(--line); border-radius: 10px; cursor: pointer; text-decoration: none; transition: background 0.15s, border-color 0.15s; }
	.place:hover { border-color: var(--ink-2); } .place:has(:checked) { background: #dce5c8; border-color: var(--leaf); } .place:has(:focus-visible) { outline: 2.5px solid var(--leaf); outline-offset: 2px; }
	.place input { accent-color: var(--leaf); width: 1.2rem; height: 1.2rem; margin: 0; flex: none; } .place input:focus-visible { outline: none; }
	.place span { min-width: 0; line-height: 1.25; } .place b { font-weight: 650; } .place small { display: block; color: var(--ink-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.off { border-style: dashed; justify-content: space-between; } .off em { font-style: normal; font-size: 0.8125rem; font-weight: 600; text-decoration: underline; text-underline-offset: 0.2em; }
	.more { margin-top: 0.9rem; } .more a { margin-left: 0.6rem; }
	.write { display: grid; gap: 1.3rem; align-content: start; } .cols > * { align-self: start; }
	textarea { width: 100%; padding: 0.6rem 0.7rem; border: 1px solid #a3916f; border-radius: 8px; background: #fbf7ee; font-weight: 400; font-size: 1rem; line-height: 1.5; resize: vertical; field-sizing: content; min-height: 7rem; }
	@media (min-width: 1000px) { .go { position: sticky; top: 1.5rem; max-height: calc(100dvh - 3rem); overflow-y: auto; } }
	.field small { font-size: 0.8125rem; }
	.photos { display: grid; gap: 0.8rem; margin-bottom: 0.6rem; } .photos li { display: grid; grid-template-columns: 6rem minmax(0, 1fr); gap: 0.9rem; align-items: center; } .photos img { width: 6rem; height: 6rem; object-fit: cover; border-radius: 8px; }
	.drop { display: grid; gap: 0.1rem; justify-items: center; text-align: center; padding: 1.4rem 1rem; border: 1.5px dashed #a3916f; border-radius: 10px; cursor: pointer; } .drop:hover, .over { background: #fbf7ee; border-color: var(--leaf); } .drop b { font-size: 1rem; font-weight: 650; }
	.drop input { position: absolute; width: 1px; height: 1px; min-height: 0; padding: 0; opacity: 0; } .drop:has(:focus-visible) { outline: 2.5px solid var(--leaf); outline-offset: 2px; }
	.row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.3rem 0.8rem; } .photos .row { margin-left: -0.5rem; gap: 0; }
	.chips { gap: 0.5rem; } .chip { border: 1px solid var(--line); background: none; border-radius: 7px; padding: 0.3rem 0.8rem; cursor: pointer; font-weight: 500; } .chip:hover { border-color: var(--ink-2); } .chip[aria-pressed='true'] { background: #dce5c8; border-color: var(--leaf); }
	fieldset { border: 0; border-top: 1px solid var(--line); margin: 0; padding: 1rem 0 0; display: grid; gap: 1rem; min-width: 0; } legend { float: left; font: 400 1.2rem/1.25 var(--display); padding: 0; } legend + * { clear: both; }
	.fit { gap: 1.4rem; } .fit label { display: grid; grid-template-columns: auto 1fr; gap: 0.5rem; align-items: center; cursor: pointer; } .fit input { accent-color: var(--leaf); width: 1.1rem; height: 1.1rem; margin: 0; } .fit img { grid-column: 1 / -1; height: 8rem; width: auto; max-width: 100%; border: 1px solid var(--line); }
	.wrong { color: var(--rust); font-weight: 550; }
	.go ul { display: grid; } .go li { display: grid; gap: 0.3rem; justify-items: start; padding: 0.75rem 0; border-top: 1px solid var(--deep-line); }
	.line { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 0 1rem; width: 100%; } .line b { font-size: 1.1rem; font-weight: 650; } .line .small, .note { color: var(--on-deep-2); }
	.problem { border-left: 3px solid var(--on-deep-2); padding-left: 0.6rem; } .problem.tried, .long { background: #f0d3c0; color: #4f1f0d !important; border-color: var(--rust); border-radius: 4px; padding: 0.1rem 0.5rem; font-weight: 600; }
	.state { font-weight: 650; padding: 0.05rem 0.6rem; border-radius: 6px; background: var(--deep-line); } .sent .state { background: #cfe0b4; color: #1d2b13; } .failed .state, .unsure .state { background: #f0d3c0; color: #4f1f0d; }
	.deep .btn { border-color: var(--on-deep); color: inherit; } .deep .btn:hover { background: var(--on-deep); color: var(--deep); }
	.main { width: 100%; min-height: 3.2rem; margin-top: 0.8rem; font-size: 1.1rem; font-weight: 650; background: var(--on-deep); color: var(--deep) !important; } .deep .main:hover { background: #fff; }
	.said { margin-top: 0.8rem; font-weight: 600; }
	table { margin-top: 0.6rem; } .what { min-width: 12rem; max-width: 32rem; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; } .when { white-space: nowrap; }
</style>
