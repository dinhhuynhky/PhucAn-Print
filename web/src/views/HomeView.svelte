<script lang="ts">
  import { onMount } from 'svelte';
  import Copy from '@lucide/svelte/icons/copy';
  import FileText from '@lucide/svelte/icons/file-text';
  import Layers from '@lucide/svelte/icons/layers';
  import ScanLine from '@lucide/svelte/icons/scan-line';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Laptop from '@lucide/svelte/icons/laptop';
  import Monitor from '@lucide/svelte/icons/monitor';
  import Smartphone from '@lucide/svelte/icons/smartphone';
  import Printer from '@lucide/svelte/icons/printer';
  import JobRows from '../components/JobRows.svelte';
  import InkRows from '../components/InkRows.svelte';
  import PrinterArt from '../components/PrinterArt.svelte';
  import StatusPill from '../components/StatusPill.svelte';
  import WifiBars from '../components/WifiBars.svelte';
  import { board, watchBoard } from '../lib/board.svelte';
  import { caps } from '../lib/caps.svelte';
  import { device } from '../lib/device.svelte';
  import { loadDocs } from '../lib/docs.svelte';
  import { cancelPrint, copyAddress, openToPrint, printTestPage } from '../lib/actions';
  import { printerStatus, reasonText } from '../lib/printer-status';
  import { wifiSignal } from '../lib/wifi-signal';
  import { SYSTEMS } from '../lib/systems';
  import { i18n, L, t } from '../lib/i18n.svelte';

  const p = $derived(device.printer);
  const status = $derived(printerStatus());
  const active = $derived(p?.jobs.find((j) => j.id === p.active && (j.state === 'processing' || j.state === 'pending')));
  const ready = $derived(caps.connected);
  const extra = $derived((device.online && p?.reasons ? p.reasons : []).filter((r) => r !== status.reason && r !== 'offline-report'));
  const waiting = $derived((p?.jobs ?? []).filter((j) => j !== active && j.state === 'pending').length);
  const recent = $derived((p?.jobs ?? []).filter((j) => j !== active).slice(0, 3));
  const wifi = $derived(board.wifi);
  const signal = $derived(wifiSignal(device.online ? (wifi?.connected ?? null) : null, wifi?.rssi));
  const strength = $derived(
    signal.rssi === null
      ? ''
      : [L('rất yếu', 'very weak'), L('yếu', 'weak'), L('khá', 'fair'), L('tốt', 'good')][signal.bars - 1],
  );

  const ip = $derived(board.status?.ip);
  const host = $derived(board.status?.hostname ? `${board.status.hostname}.local` : '');
  const ICONS: Record<string, typeof Laptop> = { ios: Smartphone, android: Smartphone, windows: Monitor, mac: Laptop };

  let input: HTMLInputElement;
  let testing = $state(false);
  onMount(watchBoard);

  async function test() {
    testing = true;
    await printTestPage();
    testing = false;
  }
  function picked() {
    const file = input.files?.[0];
    input.value = '';
    void openToPrint(file);
  }
</script>

<div class="home">
  <div class="col">
    <section class="card device">
      <div class="art"><PrinterArt /></div>
      <div class="info">
        <StatusPill />
        <h1>{p?.name || t('defaultStation')}</h1>
        {#if caps.model}<p class="muted">{caps.model}</p>{/if}

        {#if active}
          <div class="job">
            <span class="grow">
              <b class="ellipsis">{active.name}</b>
              <span class="muted small">{active.state === 'pending' ? t('waitingData') : t('printingPage', { n: active.pages + 1 })}{#if waiting}{L(`, ${waiting} lệnh đang chờ`, `, ${waiting} jobs waiting`)}{/if}</span>
            </span>
            <button class="btn danger" onclick={() => cancelPrint(active.id)}>{t('btnCancel')}</button>
          </div>
        {/if}
        {#if status.hint}<p class="note {status.tone}">{status.hint}</p>{/if}
        {#each extra as r (r)}
          <p class="note {r.endsWith('-error') ? 'err' : 'warn'}">{reasonText(r)}</p>
        {/each}

        <button class="btn primary big main" onclick={() => {
            input.click();
            void loadDocs().catch(() => {}); // while the user is choosing
          }} disabled={!ready}>
          <Printer size={20} />
          {t('btnPickPrint')}
        </button>
        <input bind:this={input} type="file" accept="application/pdf,image/*" hidden onchange={picked} />
      </div>
      <div class="where">
        <WifiBars bars={signal.bars} />
        <span class="grow">
          <b>{wifi?.connected ? wifi.ssid || '—' : board.status?.ap ? board.status.ap_name : '—'}</b>
          {#if strength}<span class="muted small">{L(`Sóng ${strength}`, `Signal ${strength}`)}</span>{/if}
        </span>
        {#if ip}
          <button class="ip mono" onclick={() => copyAddress(`http://${ip}/`)} aria-label={L(`Chép địa chỉ IP ${ip}`, `Copy the IP address ${ip}`)}>{ip} <Copy size={16} /></button>
        {/if}
      </div>
    </section>

    <section class="acts" aria-label={L('Thao tác nhanh', 'Quick actions')}>
      <button onclick={test} disabled={!ready || testing}><FileText size={22} /> {L('In thử', 'Test page')}</button>
      <a href="#/process"><Layers size={22} /> {L('Ghép PDF', 'Combine PDF')}</a>
      {#if caps.scanner}<a href="#/scanner"><ScanLine size={22} /> {t('tabScanner')}</a>{/if}
    </section>

    {#if recent.length}
      <section>
        <h2>{L('Lệnh in gần đây', 'Recent jobs')}</h2>
        <JobRows jobs={recent} />
      </section>
    {/if}
  </div>

  <div class="col">
    {#if caps.ink.length}
      <section>
        <h2>{t('suppliesTitle')}</h2>
        <InkRows />
      </section>
    {/if}

    <section>
      <h2>{L('In từ thiết bị của bạn', 'Print from your device')}</h2>
      <ul class="rows">
        {#each SYSTEMS as s (s.id)}
          {@const Icon = ICONS[s.id] ?? Laptop}
          <li>
            <a class="line" href={`#/connect/${s.id}`}>
              <Icon size={20} />
              <span class="grow"><b>{s.name}</b><span class="muted small">{i18n.lang === 'en' ? s.en.short : s.vi.short}</span></span>
              <ChevronRight size={18} />
            </a>
          </li>
        {/each}
      </ul>
    </section>

    <details class="fold">
      <summary>{L('Thông tin kỹ thuật', 'Technical details')} <ChevronDown size={20} /></summary>
      <ul class="rows">
        {#if host}
          <li class="line">
            <span class="grow"><span class="muted small">{L('Tên trong mạng', 'Network name')}</span><b>{host}</b></span>
            <button class="icon-btn" onclick={() => copyAddress(`http://${host}/`)} aria-label={L('Chép tên trong mạng', 'Copy the network name')}><Copy size={18} /></button>
          </li>
        {/if}
        <li>
          <a class="line" href="#/update"><span class="grow"><span class="muted small">{L('Phiên bản firmware', 'Firmware version')}</span><b class="mono">{board.status?.firmware || '—'}</b></span><ChevronRight size={18} /></a>
        </li>
        <li>
          <a class="line" href="#/tech"><span class="grow"><b>{L('Địa chỉ in, mạng và nhật ký', 'Print addresses, network and log')}</b></span><ChevronRight size={18} /></a>
        </li>
      </ul>
    </details>
  </div>
</div>

<style>
  .home {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(300px, 360px);
    gap: 24px;
    align-items: start;
  }
  .col {
    display: grid;
    gap: 24px;
    min-width: 0;
  }
  .device {
    display: grid;
    grid-template-columns: minmax(200px, 5fr) minmax(0, 6fr);
    overflow: hidden;
  }
  .art {
    display: grid;
    place-items: center;
    padding: 24px;
    background: var(--surface-2);
  }
  .art :global(svg) {
    max-width: 290px;
  }
  .info {
    display: grid;
    align-content: center;
    gap: 12px;
    min-width: 0;
    padding: 32px 24px;
  }
  h1 {
    overflow-wrap: anywhere;
  }
  h1 + p {
    margin-top: -8px;
  }
  .job {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .grow > * {
    display: block;
    overflow-wrap: anywhere;
  }
  .main {
    margin-top: 4px;
  }
  .where {
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 56px;
    padding: 4px 4px 4px 16px;
    border-top: 1px solid var(--border);
  }
  .where .grow {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 8px;
    line-height: 1.3;
  }
  .ip {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    padding: 0 12px;
    border: 0;
    border-radius: var(--radius-sm);
    background: none;
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
  }
  .ip :global(svg) {
    color: var(--muted);
  }
  .ip:hover {
    background: var(--surface-2);
  }
  .acts {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    gap: 12px;
  }
  .acts > * {
    display: grid;
    justify-items: center;
    align-content: center;
    gap: 8px;
    min-height: 84px;
    padding: 12px 4px;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
    box-shadow: var(--shadow);
    color: var(--text);
    font-size: 0.925rem;
    font-weight: 600;
    text-align: center;
    text-decoration: none;
    cursor: pointer;
  }
  .acts > :hover:not(:disabled) {
    border-color: var(--border-strong);
  }
  .acts > :disabled {
    color: var(--muted);
    box-shadow: none;
    background: none;
    cursor: not-allowed;
  }
  .acts :global(svg) {
    color: var(--accent);
  }
  .acts > :disabled :global(svg) {
    color: inherit;
  }
  h2 {
    margin-bottom: 12px;
  }
  a.line {
    color: inherit;
    text-decoration: none;
  }
  a.line:hover {
    background: var(--surface-2);
  }
  a.line :global(svg) {
    flex: none;
    color: var(--muted);
  }
  /* tablets and phones: one column; the card keeps its two halves while they fit */
  @media (max-width: 1080px) {
    .home {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  @media (max-width: 600px) {
    .device {
      grid-template-columns: minmax(0, 1fr);
    }
    .art {
      padding: 16px;
    }
    .art :global(svg) {
      max-width: 196px;
    }
    .info {
      padding: 16px;
    }
  }
</style>
