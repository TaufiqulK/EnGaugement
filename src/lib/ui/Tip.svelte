<script lang="ts">
	import type { Snippet } from 'svelte';
	/** Tooltip inside a position:relative chart box. Flips sides past the middle. */
	let { x, y, width, children }: { x: number; y: number; width: number; children: Snippet } = $props();
</script>

<div class="tip" style:left="{x}px" style:top="{y}px" style:--shift={x > width / 2 ? 'calc(-100% - 12px)' : '12px'}>{@render children()}</div>

<style>
	.tip { position: absolute; z-index: 5; transform: translate(var(--shift), -50%); pointer-events: none; background: var(--ink); color: #f6efe0; padding: 0.5rem 0.75rem; border-radius: 8px; font-size: 0.8125rem; line-height: 1.4; width: max-content; max-width: 15rem; }
	.tip :global(b) { display: block; font-size: 0.95rem; font-weight: 600; }
	.tip :global(span) { color: #d3c7ae; }
</style>
