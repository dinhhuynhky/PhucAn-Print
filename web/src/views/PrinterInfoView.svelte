<script lang="ts">
  import { onMount } from 'svelte';
  import { device } from '../lib/device.svelte';
  import { identifyPrinter } from '../lib/ipp';
  import { PAPERS, type PaperId } from '../lib/layout';
  import { sendJob } from '../lib/print';
  import { renderTestSheet } from '../lib/test-sheet';
  import { copyText } from '../lib/clipboard';
  import { toast } from '../lib/ui.svelte';
  import { t } from '../lib/i18n.svelte';

  const p = $derived(device.printer);
  const papers = $derived(
    (Object.keys(PAPERS) as PaperId[]).filter((id) => p?.papers?.includes(PAPERS[id].pwg)).map((id) => PAPERS[id].name),
  );
  const isCapt = $derived(/LBP\d{4}/i.test(p?.model || ''));
  const host = location.hostname;
  const ipp = `http://${host}:631/ipp/print`;

  let draft = $state('');
  let saving = $state(false);
  let testing = $state(false);
  const bytes = $derived(new TextEncoder().encode(draft.trim()).length);
  onMount(() => (draft = p?.name || ''));

  async function save(name: string) {
    saving = true;
    try {
      const r = await fetch('/api/printer-name', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.message || `HTTP ${r.status}`);
      toast(t('renameOk'), 'ok');
      if (!name) draft = j.default || j.name || '';
    } catch (e) {
      toast(t('renameFail', { err: (e as Error).message }), 'error');
    } finally {
      saving = false;
    }
  }
  async function testPage() {
    if (!p) return;
    testing = true;
    try {
      const doc = await renderTestSheet({
        printerName: p.name,
        model: p.model,
        paper: 'a4',
        dpi: p.resolutions?.includes(300) || p.model.includes('LBP2900') ? 300 : 600,
      });
      const r = await sendJob(doc, 'Phuc An Print Test Page', () => {}, new AbortController().signal);
      toast(r.queued ? t('testQueued', { id: r.jobId }) : t('testSent'), 'ok');
    } catch (e) {
      toast(t('testFail', { err: (e as Error).message }), 'error');
    } finally {
      testing = false;
    }
  }
  async function identify() {
    try {
      await identifyPrinter();
      toast(t('identifyOk'), 'ok');
    } catch (e) {
      toast(t('failedMsg', { err: (e as Error).message }), 'error');
    }
  }
  async function copy(text: string) {
    toast((await copyText(text)) ? t('copiedAddr') : t('copyFail'), 'ok');
  }
</script>

<h1>{t('setPrinter')}</h1>
<p class="muted">{p?.model || t('waitingUsb')}</p>

<div class="stack">
  <form
    class="field"
    onsubmit={(e) => {
      e.preventDefault();
      void save(draft.trim());
    }}
  >
    <label class="label" for="pname">{t('renameTip')}</label>
    <input id="pname" class="input" bind:value={draft} placeholder={t('renamePlaceholder')} />
    {#if bytes > 48}<span class="err small">{t('renameErrLen')}</span>{/if}
    <p class="muted small">{t('renameHelp')}</p>
    <div class="row wrap">
      <button class="btn primary" disabled={saving || !bytes || bytes > 48 || !device.online}>{t('renameSave')}</button>
      <button class="btn" type="button" disabled={saving || !device.online} onclick={() => save('')}>{t('renameDefault')}</button>
    </div>
  </form>

  <section class="row wrap">
    <button class="btn" onclick={testPage} disabled={!p?.connected || testing}>{t('btnTestPage')}</button>
    <button class="btn" onclick={identify} disabled={!device.online}>{t('btnIdentify')}</button>
  </section>

  {#if p?.supplies.length}
    <section>
      <h2>{t('suppliesTitle')}</h2>
      <ul class="rows">
        {#each p.supplies as s (s.name)}
          <li class="line">
            <span class="grow">{s.name}</span>
            <div class="bar ink"><div style:width={`${Math.max(0, s.level)}%`} style:background={s.color.match(/#[0-9a-f]{6}/i)?.[0]}></div></div>
            <span class="mono">{s.level >= 0 ? `${s.level}%` : '?'}</span>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  <section>
    <h2>{t('connTitle')}</h2>
    <ul class="rows">
      <li class="line">
        <span class="grow"><b>IPP</b><span class="muted small addr">{ipp}</span></span>
        <button class="btn" onclick={() => copy(ipp)}>{t('copyBtn')}</button>
      </li>
      {#if !isCapt}
        <li class="line">
          <span class="grow"><b>TCP 9100</b><span class="muted small addr">{host}:9100</span></span>
          <button class="btn" onclick={() => copy(`${host}:9100`)}>{t('copyBtn')}</button>
        </li>
      {/if}
    </ul>
  </section>

  {#if papers.length}
    <section>
      <h2>{t('papersTitle')}</h2>
      <p class="muted">{papers.join(', ')}</p>
    </section>
  {/if}
</div>

<style>
  h1 + p {
    margin: 4px 0 24px;
  }
  h2 {
    margin-bottom: 10px;
  }
  .stack {
    gap: 32px;
  }
  .grow > * {
    display: block;
  }
  .addr {
    overflow-wrap: anywhere;
    user-select: all;
  }
  .ink {
    width: 120px;
  }
</style>
