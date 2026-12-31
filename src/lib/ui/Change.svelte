<script lang="ts">
	/** Points gained or lost since the period before. Small moves are noise, so they read as steady. */
	let { points, days }: { points: number | null; days: number } = $props();
	const SPAN: Record<number, string> = { 30: '30 days', 90: '90 days', 180: '6 months', 365: 'year' };
	const way = $derived(points === null || Math.abs(points) < 4 ? 'same' : points > 0 ? 'up' : 'down');
</script>

{#if points !== null}
	<p class={['small', way]}>
		{#if way === 'same'}Steady since the previous {SPAN[days]}
		{:else}<svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true"><path d={way === 'up' ? 'M5 1l4.5 8h-9z' : 'M5 9L.5 1h9z'} /></svg><b>{way === 'up' ? 'Up' : 'Down'} {Math.abs(points)}</b>{' '}on the previous {SPAN[days]}{/if}
	</p>
{/if}

<style>
	p { color: var(--ink-2); text-wrap: balance; } b { font-weight: 700; }
	svg { display: inline-block; margin-right: 0.35em; fill: currentColor; }
	.up b, .up svg { color: #2c5c20; } .down b, .down svg { color: #8c3a20; }
</style>
