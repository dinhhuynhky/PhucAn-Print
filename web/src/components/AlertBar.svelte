<script lang="ts">
  // What is wrong now, on top of every page. Nothing when all is well.
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
  import { device } from '../lib/device.svelte';
  import { troubles } from '../lib/printer-status';
  import { L, t } from '../lib/i18n.svelte';

  const list = $derived(troubles());
  const first = $derived(list[0]);
  const held = $derived(device.online ? device.printer?.jobs.find((j) => j.id === device.printer?.active) : undefined);
</script>

<div role="alert">
  {#if first}
    <a class="alert {first.tone}" href="#/errors">
      <TriangleAlert size={24} />
      <span class="grow">
        <b>{first.text}{#if first.code}<span class="code">{first.code}</span>{/if}</b>
        {#if first.hint}<span class="small">{first.hint}</span>{/if}
        {#if held}<span class="small ellipsis">{L('Lệnh đang dừng: ', 'Job on hold: ')}{held.name}</span>{/if}
        {#if list.length > 1}<span class="small">{L(`Còn ${list.length - 1} cảnh báo khác`, `${list.length - 1} more`)}</span>{/if}
      </span>
      <span class="how small">{L('Cách xử lý', 'What to do')}</span>
      <ChevronRight size={20} />
    </a>
  {/if}
</div>

<style>
  .alert {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 64px;
    margin-bottom: 16px;
    padding: 12px 16px;
    border: 1px solid currentColor;
    border-radius: var(--radius);
    background: var(--err-soft);
    color: var(--err);
    text-decoration: none;
  }
  .alert.warn {
    background: var(--warn-soft);
    color: var(--warn);
  }
  .alert.busy {
    background: var(--surface);
    color: var(--text);
  }
  .alert :global(svg) {
    flex: none;
  }
  .grow > * {
    display: block;
  }
  .code {
    margin-left: 8px;
    padding: 2px 8px;
    border: 1px solid currentColor;
    border-radius: 999px;
    font-size: 0.8125rem;
  }
  .how {
    flex: none;
    font-weight: 600;
  }
  @media (max-width: 600px) {
    .how {
      display: none;
    }
  }
</style>
