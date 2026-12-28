<script lang="ts">
  let { bars }: { bars: number } = $props();
</script>

<svg width="22" height="18" viewBox="0 0 22 18" aria-hidden="true">
  {#each [0, 1, 2, 3] as i}
    <rect x={i * 6} y={12 - i * 4} width="4" height={6 + i * 4} rx="1" fill={i < bars ? 'currentColor' : 'var(--border-strong)'} />
  {/each}
</svg>

<style>
  svg {
    flex: none;
  }
</style>
