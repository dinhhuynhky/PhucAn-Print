<script lang="ts">
  import type { Job } from '../lib/device.svelte';
  import { cancelPrint } from '../lib/actions';
  import { codeName } from '../lib/printer-status';
  import { ago, printingLine, t, trayName, type I18nKey } from '../lib/i18n.svelte';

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
    if (j.code) parts.push(`${j.code} ${codeName(j.code)}`.trim());
    const when = j.time < 1.6e9 ? '' : ago(Date.now() / 1000 - j.time); // the board may have no clock yet
    if (when) parts.push(when);
    return parts.join(', ');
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
