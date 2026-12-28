<script lang="ts">
  import FileUp from '@lucide/svelte/icons/file-up';
  import JobRows from '../components/JobRows.svelte';
  import PrinterArt from '../components/PrinterArt.svelte';
  import StatusPill from '../components/StatusPill.svelte';
  import { cancelPrint, openToPrint } from '../lib/actions';
  import { caps } from '../lib/caps.svelte';
  import { loadDocs } from '../lib/docs.svelte';
  import { device } from '../lib/device.svelte';
  import { reasonText, printerStatus } from '../lib/printer-status';
  import { openPrint, pickFiles, toast } from '../lib/ui.svelte';
  import { t } from '../lib/i18n.svelte';

  const p = $derived(device.printer);
  const status = $derived(printerStatus());
  const active = $derived(
    p?.jobs.find((j) => j.id === p.active && (j.state === 'processing' || j.state === 'pending')),
  );
  const history = $derived((p?.jobs ?? []).filter((j) => j !== active));
  const ready = $derived(caps.connected);
  const extra = $derived((device.online && p?.reasons ? p.reasons : []).filter((r) => r !== status.reason && r !== 'offline-report'));

  let input: HTMLInputElement;
  let dragging = $state(false);

  function picked() {
    const file = input.files?.[0];
    input.value = '';
    void openToPrint(file);
  }
  function drop(e: DragEvent) {
    e.preventDefault();
    dragging = false;
    if (!ready) return toast(t('errNoUsb'), 'error');
    void openToPrint(e.dataTransfer?.files[0]);
  }
  async function saved() {
    if (!(await loadDocs().catch(() => null))) return void toast(t('docsFail'), 'error');
    const [f] = await pickFiles(t('pickToPrint'), false);
    if (f) openPrint(f);
  }
</script>

<div class="page">
  <section class="station">
    <header>
      <h1>{t('tabPrinter')}</h1>
      <StatusPill />
    </header>

    {#if status.hint}<p class="note {status.tone}">{status.hint}</p>{/if}
    {#each extra as r (r)}
      <p class="note {r.endsWith('-error') ? 'err' : 'warn'}">{reasonText(r)}</p>
    {/each}

    <div
      class="drop"
      class:dragging
      class:active={active || (!ready && device.loaded)}
      role="region"
      aria-label={t('dropTitle')}
      ondragover={(e) => {
        e.preventDefault();
        dragging = true;
      }}
      ondragleave={() => (dragging = false)}
      ondrop={drop}
    >
      {#if active}
        <div class="art"><PrinterArt kind={caps.kind} dark={caps.dark} {status} /></div>
        <b class="name">{active.name}</b>
        <p class="muted">
          {active.state === 'pending' ? t('waitingData') : t('printingPage', { n: active.pages + 1 })}
        </p>
        <button class="btn danger" onclick={() => cancelPrint(active.id)}>{t('cancelJob')}</button>
      {:else if ready || !device.loaded}
        <span class="chip"><FileUp size={26} /></span>
        <button class="btn primary big" onclick={() => {
            input.click();
            void loadDocs().catch(() => {});
          }} disabled={!ready}>{t('btnPickPrint')}</button>
        <p class="muted small">{t('dropDesc')}</p>
        <button class="btn ghost" onclick={saved} disabled={!ready}>{t('btnSavedFiles')}</button>
      {:else}
        <div class="art"><PrinterArt kind={caps.kind} dark={caps.dark} {status} /></div>
      {/if}
    </div>
    <input bind:this={input} type="file" accept="application/pdf,image/*" hidden onchange={picked} />
  </section>

  <section class="jobs">
    <h2>{t('jobsTitle')}</h2>
    {#if history.length}
      <JobRows jobs={history} />
    {:else}
      <p class="muted">{t('jobsEmpty')}</p>
    {/if}
  </section>
</div>

<style>
  .page {
    display: grid;
    grid-template-columns: minmax(0, 5fr) minmax(0, 4fr);
    gap: 32px;
    align-items: start;
  }
  .station {
    display: grid;
    gap: 16px;
  }
  h1 {
    overflow-wrap: anywhere;
  }
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 16px;
  }
  .drop {
    display: grid;
    justify-items: center;
    align-content: center;
    gap: 12px;
    min-height: 320px;
    padding: 24px 16px;
    border: 1.5px dashed var(--border-strong);
    border-radius: var(--radius);
    background: var(--surface);
    text-align: center;
  }
  .drop.active {
    border: 1px solid var(--border);
    box-shadow: var(--shadow);
  }
  .dragging {
    border-color: var(--brand);
    background: var(--accent-soft);
  }
  .chip {
    display: grid;
    place-items: center;
    width: 56px;
    height: 56px;
    border-radius: var(--radius);
    background: var(--accent-soft);
    color: var(--accent);
  }
  .art {
    width: min(210px, 100%);
  }
  .drop .small {
    max-width: 34ch;
  }
  .name {
    max-width: 100%;
    overflow-wrap: anywhere;
  }
  .jobs h2 {
    margin-bottom: 12px;
  }
  @media (max-width: 860px) {
    .page {
      grid-template-columns: minmax(0, 1fr);
      gap: 32px;
    }
  }
</style>
