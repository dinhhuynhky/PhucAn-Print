<script lang="ts">
  import { onMount } from 'svelte';
  import InkRows from '../components/InkRows.svelte';
  import { caps } from '../lib/caps.svelte';
  import { device } from '../lib/device.svelte';
  import { identifyPrinter } from '../lib/ipp';
  import { PAPERS } from '../lib/layout';
  import { printTestPage } from '../lib/actions';
  import { askConfirm, toast } from '../lib/ui.svelte';
  import { L, t, trayName } from '../lib/i18n.svelte';

  const p = $derived(device.printer);
  const papers = $derived(p?.papers ? caps.papers.map((id) => PAPERS[id].name) : []);

  let draft = $state('');
  let saving = $state(false);
  let testing = $state(false);
  let maintaining = $state(false);
  const idle = $derived(caps.connected && !maintaining && p?.state !== 'processing');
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
  async function saveTray(e: Event) {
    const select = e.currentTarget as HTMLSelectElement;
    try {
      const r = await fetch('/api/paper-tray', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tray: Number(select.value) }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.message || `HTTP ${r.status}`);
      toast(t('traySaved'), 'ok');
    } catch (err) {
      select.value = String(p?.tray ?? 0);
      toast(t('failedMsg', { err: (err as Error).message }), 'error');
    }
  }
  async function testPage() {
    testing = true;
    await printTestPage();
    testing = false;
  }
  async function maintain(action: 'nozzle-check' | 'head-clean') {
    const clean = action === 'head-clean';
    if (clean && !(await askConfirm({ title: t('cleanAsk'), body: t('cleanAskBody'), ok: t('btnClean') }))) return;
    maintaining = true;
    try {
      const r = await fetch('/api/maintenance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.message || `HTTP ${r.status}`);
      toast(t(clean ? 'cleanSent' : 'nozzleSent'), 'ok');
    } catch (e) {
      toast(t('failedMsg', { err: (e as Error).message }), 'error');
    } finally {
      maintaining = false;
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
</script>

<h1>{L('Máy in', 'Printer')}</h1>
<p class="muted">{caps.model || t('waitingUsb')}</p>

<div class="stack">
  <form
    class="field"
    onsubmit={(e) => {
      e.preventDefault();
      void save(draft.trim());
    }}
  >
    <label class="label" for="pname">{t('renameTip')}</label>
    <input id="pname" class="input" enterkeyhint="done" bind:value={draft} placeholder={t('renamePlaceholder')} />
    {#if bytes > 48}<span class="err small">{t('renameErrLen')}</span>{/if}
    <p class="muted small">{t('renameHelp')}</p>
    <div class="row wrap">
      <button class="btn primary" disabled={saving || !bytes || bytes > 48 || !device.online}>{t('renameSave')}</button>
      <button class="btn" type="button" disabled={saving || !device.online} onclick={() => save('')}>{t('renameDefault')}</button>
    </div>
  </form>

  {#if caps.trays}
    <div class="field">
      <label class="label" for="ptray">{t('trayLbl')}</label>
      <select id="ptray" class="input" value={p?.tray ?? 0} onchange={saveTray} disabled={!device.online}>
        {#each Array.from({ length: caps.trays + 1 }, (_, i) => i) as n (n)}<option value={n}>{trayName(n)}</option>{/each}
      </select>
      <p class="muted small">{t('trayHelp')}</p>
    </div>
  {/if}

  <section class="row wrap">
    <button class="btn" onclick={testPage} disabled={!caps.connected || testing}>{t('btnTestPage')}</button>
    <button class="btn" onclick={identify} disabled={!device.online}>{t('btnIdentify')}</button>
  </section>

  {#if caps.maintenance}
    <section>
      <h2>{t('maintTitle')}</h2>
      <div class="row wrap">
        <button class="btn" onclick={() => maintain('nozzle-check')} disabled={!idle}>{t('btnNozzle')}</button>
        <button class="btn" onclick={() => maintain('head-clean')} disabled={!idle}>{t('btnClean')}</button>
      </div>
      <p class="muted small help">{t('maintHelp')}</p>
    </section>
  {/if}

  {#if caps.ink.length}
    <section>
      <h2>{t('suppliesTitle')}</h2>
      <InkRows />
    </section>
  {/if}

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
    margin-bottom: 12px;
  }
  .help {
    margin-top: 12px;
  }
  .stack {
    gap: 32px;
  }
</style>
