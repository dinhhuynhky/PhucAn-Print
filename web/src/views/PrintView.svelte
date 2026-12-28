<script lang="ts">
  import JobRows from '../components/JobRows.svelte';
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
  const extra = $derived((p?.reasons ?? []).filter((r) => reasonText(r) !== status.text && r !== 'offline-report'));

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
      <p class="state {status.tone}" role="status">
        {status.text}{#if status.code}<span class="code">{t('errCode', { code: status.code })}</span>{/if}
      </p>
    </header>

    {#each extra as r (r)}
      <p class="note {r.endsWith('-error') ? 'err' : 'warn'}">{reasonText(r)}</p>
    {/each}

    <!-- The printer's mouth: a sheet to fill when idle, the page coming out while printing -->
    <div
      class="mouth"
      class:dragging
      role="region"
      aria-label={t('dropTitle')}
      ondragover={(e) => {
        e.preventDefault();
        dragging = true;
      }}
      ondragleave={() => (dragging = false)}
      ondrop={drop}
    >
      <div class="slot"></div>
      {#if active}
        <div class="sheet" class:out={status.tone === 'busy'}>
          <strong class="name">{active.name}</strong>
          <p class="muted">
            {active.state === 'pending' ? t('waitingData') : t('printingPage', { n: active.pages + 1 })}
          </p>
          <button class="btn danger" onclick={() => cancelPrint(active.id)}>{t('cancelJob')}</button>
        </div>
      {:else}
        <div class="sheet">
          {#if ready || !device.loaded}
            <button class="btn primary big" onclick={() => {
                input.click();
                void loadDocs().catch(() => {});
              }} disabled={!ready}>{t('btnPickPrint')}</button>
            <p class="muted small">{t('dropDesc')}</p>
            <button class="link" onclick={saved} disabled={!ready}>{t('btnSavedFiles')}</button>
          {:else}
            <strong>{device.online ? t('stNoPrinter') : t('stOffline')}</strong>
            <p class="muted small">{device.online ? t('plugUsbHint') : t('offlineHint')}</p>
          {/if}
        </div>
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
    gap: 64px;
    align-items: start;
  }
  .station {
    display: grid;
    gap: 16px;
  }
  h1 {
    overflow-wrap: anywhere;
  }
  .state {
    font-size: 1.1rem;
    color: var(--muted);
  }
  .state.ok {
    color: var(--ok);
  }
  .state.busy {
    color: var(--busy);
  }
  .state.warn {
    color: var(--warn);
  }
  .state.err {
    color: var(--err);
  }
  .code {
    margin-left: 8px;
    color: var(--muted);
    font-size: 0.875rem;
    white-space: nowrap;
  }
  .mouth {
    position: relative;
    margin-top: 8px;
    padding: 0 22px;
    overflow: hidden;
  }
  .slot {
    position: relative;
    z-index: 1;
    height: 12px;
    margin: 0 -22px;
    border-radius: 6px;
    background: var(--text);
  }
  .sheet {
    display: grid;
    justify-items: center;
    align-content: center;
    gap: 12px;
    min-height: 270px;
    padding: 28px 20px;
    border: 1px solid var(--border-strong);
    border-top: 0;
    background: var(--paper);
    text-align: center;
  }
  .dragging .sheet {
    background: var(--accent-soft);
    border-color: var(--accent);
  }
  .sheet .small {
    max-width: 34ch;
  }
  .name {
    max-width: 100%;
    overflow-wrap: anywhere;
  }
  .out {
    animation: feed 2.4s ease-in-out infinite alternate;
  }
  @keyframes feed {
    from {
      transform: translateY(-26px);
    }
    to {
      transform: none;
    }
  }
  .link {
    min-height: 44px;
    border: 0;
    background: none;
    color: var(--accent);
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }
  .link:disabled {
    opacity: 0.45;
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
