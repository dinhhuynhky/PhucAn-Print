<script lang="ts">
  import { printerStatus } from '../lib/printer-status';
  import { t } from '../lib/i18n.svelte';

  const status = $derived(printerStatus());
</script>

<p class="state" role="status">
  <span class="pill {status.tone}">{status.text}</span>
  {#if status.code}<span class="muted small">{t('errCode', { code: status.code })}</span>{/if}
</p>

<style>
  .state {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;
  }
</style>
