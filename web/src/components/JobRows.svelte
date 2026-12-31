<script lang="ts">
  import type { Job } from '../lib/device.svelte';
  import { cancelPrint } from '../lib/actions';
  import { printingLine, t, trayName, type I18nKey } from '../lib/i18n.svelte';

  let { jobs }: { jobs: Job[] } = $props();

  const STATES: Record<Job['state'], I18nKey> = {
    pending: 'jsPending',
    held: 'jsHeld',
    processing: 'jsProcessing',
    completed: 'jsCompleted',
    canceled: 'jsCanceled',
    aborted: 'jsAborted',
  };
  function jobLine(j: Job): string {
    if (j.receiving) return t('receiving');
    if (j.queuePosition) return t('queuedPos', { n: j.queuePosition });
    if (j.state === 'processing') return printingLine(j);
    const parts = [t(STATES[j.state])];
    if (j.pages) parts.push(t('pagesCount', { n: j.pages }));
    if (j.tray !== undefined && j.pages) parts.push(trayName(j.tray));
    const when = ago(j.time);
    if (when) parts.push(when);
    return parts.join(', ');
  }
  function ago(ts: number): string {
    if (ts < 1.6e9) return ''; // the board has no clock yet
    const s = Math.max(0, Date.now() / 1000 - ts);
    if (s < 60) return t('justNow');
    if (s < 3600) return t('minsAgo', { n: Math.round(s / 60) });
    if (s < 86400) return t('hoursAgo', { n: Math.round(s / 3600) });
    return t('daysAgo', { n: Math.round(s / 86400) });
  }
</script>

<ul class="rows">
  {#each jobs as j (j.id)}
    <li class="line">
      <div class="grow">
        <b class="ellipsis">{j.name}</b>
        <div class="small {j.state === 'aborted' ? 'err' : 'muted'}">{jobLine(j)}</div>
      </div>
      {#if j.state === 'pending'}
        <button class="btn" onclick={() => cancelPrint(j.id)}>{t('btnCancel')}</button>
      {/if}
    </li>
  {/each}
</ul>

<style>
  b {
    display: block;
  }
</style>
