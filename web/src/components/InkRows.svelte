<script lang="ts">
  import { caps } from '../lib/caps.svelte';
  import { L } from '../lib/i18n.svelte';

  // the firmware's own names (components/printers/canon_pixma.c)
  const NAMES: Record<string, () => string> = { Black: () => L('Mực đen', 'Black'), Color: () => L('Mực màu', 'Colour') };
  const colours = (c: string) => {
    const list = c.match(/#[0-9a-f]{6}/gi) ?? ['var(--muted)'];
    return list.length > 1 ? `linear-gradient(90deg, ${list.join(', ')})` : list[0];
  };
</script>

<ul class="rows">
  {#each caps.ink as s (s.name)}
    <li class="line">
      <span class="grow">{NAMES[s.name]?.() ?? s.name}</span>
      <div class="bar"><div style:width={`${s.level}%`} style:background={colours(s.color)}></div></div>
      <b class="mono">{s.level}%</b>
    </li>
  {/each}
</ul>

<style>
  .bar {
    width: 120px;
  }
  b {
    min-width: 3em;
    text-align: right;
  }
</style>
