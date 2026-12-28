<script lang="ts">
  import { onMount } from 'svelte';
  import Copy from '@lucide/svelte/icons/copy';
  import FileText from '@lucide/svelte/icons/file-text';
  import Layers from '@lucide/svelte/icons/layers';
  import Wifi from '@lucide/svelte/icons/wifi';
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
  import Network from '@lucide/svelte/icons/network';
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
    <section class="device">
      <div class="art"><PrinterArt kind={caps.kind} dark={caps.dark} {status} /></div>
      <div class="info">
        <StatusPill />
        <a class="name" href="#/printer-info">
          <span class="grow">
            <h1>{p?.name || t('defaultStation')}</h1>
            {#if caps.model}<span class="muted">{caps.model} · USB</span>{/if}
          </span>
          <ChevronRight size={22} />
        </a>
      </div>
      {#if active || status.hint || extra.length}
      <div class="more">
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
      </div>
      {/if}
    </section>

    <section class="acts" class:three={caps.scanner} aria-label={L('Thao tác nhanh', 'Quick actions')}>
      <button class="btn primary big main" onclick={() => {
          input.click();
          void loadDocs().catch(() => {}); // while the user is choosing
        }} disabled={!ready}>
        <Printer size={22} />
        {L('In tài liệu', 'Print a document')}
      </button>
      <input bind:this={input} type="file" accept="application/pdf,image/*" hidden onchange={picked} />
      <button class="act" onclick={test} disabled={!ready || testing}><FileText size={26} /><b>{L('In thử', 'Test page')}</b><span>{L('Trang kiểm tra', 'Check the print')}</span></button>
      <a class="act" href="#/process"><Layers size={26} /><b>{L('Ghép PDF', 'Combine PDF')}</b><span>{L('Ghép, xoay, in', 'Join, turn, print')}</span></a>
      {#if caps.scanner}<a class="act" href="#/scanner"><ScanLine size={26} /><b>{t('tabScanner')}</b><span>{L('Lưu ảnh, PDF', 'To image, PDF')}</span></a>{/if}
    </section>
  </div>

  <div class="col side">
    <section>
      <h2>{L('Kết nối', 'Connection')}</h2>
      <ul class="rows">
        <li class="line">
          <span class="chip"><Wifi size={20} /></span>
          <span class="grow">
            <b>{wifi?.connected ? wifi.ssid || '—' : board.status?.ap ? board.status.ap_name : '—'}</b>
            {#if strength}<span class="muted small">{L(`Sóng ${strength}`, `Signal ${strength}`)} ({signal.rssi} dBm)</span>{/if}
          </span>
          <span class="bars" class:good={signal.bars > 2}><WifiBars bars={signal.bars} /></span>
        </li>
        {#if ip}
          <li class="line">
            <span class="chip"><Network size={20} /></span>
            <b class="grow mono">{ip}</b>
            <button class="icon-btn" onclick={() => copyAddress(`http://${ip}/`)} aria-label={L('Chép địa chỉ IP', 'Copy the IP address')}><Copy size={20} /></button>
          </li>
        {/if}
      </ul>
    </section>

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
              <span class="chip"><Icon size={20} /></span>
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

  {#if recent.length}
    <section class="recent">
      <h2>{L('Lệnh in gần đây', 'Recent jobs')}</h2>
      <JobRows jobs={recent} />
    </section>
  {/if}
</div>

<style>
  .home {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(300px, 380px);
    grid-template-rows: auto 1fr;
    gap: 24px;
    align-items: start;
  }
  .side {
    grid-column: 2;
    grid-row: 1 / 3;
  }
  .recent {
    grid-column: 1;
  }
  .col {
    display: grid;
    gap: 24px;
    min-width: 0;
  }
  .col:first-child {
    gap: 16px;
  }
  .device {
    display: grid;
    grid-template-columns: 200px minmax(0, 1fr);
    overflow: hidden;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
    box-shadow: var(--shadow);
  }
  .art {
    display: grid;
    place-items: center;
    padding: 16px;
    background: var(--hero);
  }
  .art :global(> svg) {
    max-width: 168px;
  }
  .info {
    display: grid;
    align-content: center;
    gap: 12px;
    min-width: 0;
    min-height: 144px;
    padding: 16px 24px;
  }
  .more {
    display: grid;
    grid-column: 1 / -1;
    gap: 12px;
    padding: 16px;
    border-top: 1px solid var(--border);
  }
  .name {
    display: flex;
    align-items: center;
    gap: 12px;
    color: inherit;
    text-decoration: none;
  }
  .name :global(svg) {
    flex: none;
  }
  h1 {
    font-size: 1.5rem;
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
  .acts {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px 16px;
  }
  .acts.three {
    grid-template-columns: 1fr 1fr 1fr;
    column-gap: 12px;
  }
  .main {
    grid-column: 1 / -1;
    min-height: 58px;
    border-radius: 14px;
    font-size: 1.125rem;
  }
  .act {
    display: grid;
    justify-items: center;
    align-content: center;
    gap: 4px;
    min-height: 112px;
    padding: 12px 8px;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
    box-shadow: var(--shadow);
    color: var(--text);
    line-height: 1.3;
    text-align: center;
    text-decoration: none;
    cursor: pointer;
  }
  .act span {
    color: var(--muted);
    font-size: 0.875rem;
  }
  .act :global(svg) {
    margin-bottom: 4px;
    color: var(--accent);
  }
  .act:hover:not(:disabled) {
    border-color: var(--border-strong);
  }
  .act:disabled {
    background: none;
    box-shadow: none;
    color: var(--muted);
    cursor: not-allowed;
  }
  .act:disabled :global(svg) {
    color: inherit;
  }
  h2 {
    margin-bottom: 12px;
  }
  .line {
    min-height: 64px;
  }
  .chip {
    display: grid;
    flex: none;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: 50%;
    background: var(--surface-2);
  }
  .bars {
    padding-inline: 11px;
  }
  .icon-btn {
    margin-right: 0;
  }
  .good {
    color: var(--success);
  }
  a.line {
    color: inherit;
    text-decoration: none;
  }
  a.line:hover {
    background: var(--surface-2);
  }
  a.line > :global(svg) {
    flex: none;
    color: var(--muted);
  }
  /* one column: tablets, phones */
  @media (max-width: 1080px) {
    .home {
      display: block;
    }
    .home > * + * {
      margin-top: 24px;
    }
  }
  @media (max-width: 600px) {
    .device {
      grid-template-columns: 112px minmax(0, 1fr);
    }
    .art {
      padding: 8px;
    }
    .info {
      gap: 8px;
      min-height: 0;
      padding: 12px 12px 12px 16px;
    }
    .info h1 {
      font-size: 1.25rem;
    }
    .act {
      min-height: 96px;
    }
  }
</style>
