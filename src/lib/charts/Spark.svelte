<script lang="ts">
	/** Weekly shape only; the exact numbers live on the account page. */
	let { values, label }: { values: number[]; label: string } = $props();
	const max = $derived(Math.max(...values, 1));
	const x = $derived((i: number) => (i / Math.max(1, values.length - 1)) * 196 + 2), y = $derived((v: number) => 36 - (v / max) * 32);
	const line = $derived(values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(''));
</script>

<svg viewBox="0 0 200 40" role="img" aria-label={label}>
	<path d="{line}V38H2Z" fill="var(--leaf)" opacity="0.1" /><path d={line} fill="none" stroke="var(--leaf)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
</svg>
<style>svg { width: 100%; height: auto; }</style>
