<script lang="ts">
	import Tier from './Tier.svelte';
	import { compact, day } from './format';
	export interface Item { id: string; caption: string; format: string; at: number; where: string; interactions: number; lift: number; score: number | null }
	let { items, q = '' }: { items: Item[]; q?: string } = $props();
</script>

<ol>
	{#each items as p (p.id)}
		<li><a href="/posts/{encodeURIComponent(p.id)}{q}">
			<span class="cap">{p.caption || 'No caption'}</span>
			<span class="meta small soft">{p.where} {p.format.toLowerCase()}, {day(p.at)}. {compact(p.interactions)} interactions, {p.lift.toFixed(1)}× typical</span>
		</a><Tier score={p.score} none="Settling" /></li>
	{:else}<li class="soft">No scored posts in this period.</li>{/each}
</ol>

<style>
	li { display: flex; justify-content: space-between; align-items: center; gap: 1rem; padding: 0.7rem 0; border-top: 1px solid color-mix(in srgb, var(--line) 70%, transparent); }
	li:first-child { border-top: 0; }
	a { text-decoration: none; min-width: 0; } a:hover .cap { text-decoration: underline; text-decoration-thickness: 1px; }
	.cap { display: -webkit-box; -webkit-line-clamp: 1; line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; font-weight: 500; }
	.meta { display: block; }
</style>
