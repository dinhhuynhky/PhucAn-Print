<script lang="ts">
  import { onMount } from 'svelte';
  import Copy from '@lucide/svelte/icons/copy';
  import FileText from '@lucide/svelte/icons/file-text';
  import Layers from '@lucide/svelte/icons/layers';
  import ScanLine from '@lucide/svelte/icons/scan-line';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Printer from '@lucide/svelte/icons/printer';
  import JobRows from '../components/JobRows.svelte';
  import InkRows from '../components/InkRows.svelte';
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
  const extra = $derived((p?.reasons ?? []).filter((r) => reasonText(r) !== status.text && r !== 'offline-report'));
  const waiting = $derived((p?.jobs ?? []).filter((j) => j !== active && j.state === 'pending').length);
  const recent = $derived((p?.jobs ?? []).filter((j) => j !== active).slice(0, 3));
  const wifi = $derived(board.wifi);
  const signal = $derived(wifiSignal(wifi?.connected ?? null, wifi?.rssi));
  const strength = $derived(
    signal.rssi === null
      ? ''
      : [L('rất yếu', 'very weak'), L('yếu', 'weak'), L('khá', 'fair'), L('tốt', 'good')][signal.bars - 1],
  );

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
  <section class="sign">
    <h1>{p?.name || t('defaultStation')}</h1>
    <p class="model">{caps.model || (device.loaded ? t('waitingUsb') : t('stConnecting'))}</p>

    <div class="status {status.tone}" role="status">
      <span class="lamp"></span>
      <span class="grow">
        <b>{status.text}</b>
        {#if active}
          <span class="small sub ellipsis">{active.name}, {active.state === 'pending' ? t('waitingData') : t('printingPage', { n: active.pages + 1 })}</span>
        {:else if !device.online && device.loaded}
          <span class="small sub">{t('offlineHint')}</span>
        {:else if status.code === 'E06' && p?.message}
          <span class="small sub">{p.message}</span>
        {:else if device.loaded && !p?.connected}
          <span class="small sub">{t('plugUsbHint')}</span>
        {:else if waiting}
          <span class="small sub">{L(`${waiting} lệnh đang chờ`, `${waiting} jobs waiting`)}</span>
        {/if}
      </span>
      {#if status.code}<span class="code">{status.code}</span>{/if}
      {#if active}<button class="btn" onclick={() => cancelPrint(active.id)}>{t('btnCancel')}</button>{/if}
    </div>
    {#each extra as r (r)}
      <p class="status also">{reasonText(r)}</p>
    {/each}
    <button class="btn big main" onclick={() => {
        input.click();
        void loadDocs().catch(() => {}); // while the user is choosing
      }} disabled={!ready}>
      <Printer size={21} />
      {t('btnPickPrint')}
    </button>
  </section>

  <section class="acts" aria-label={L('Thao tác nhanh', 'Quick actions')}>
    <button class="btn" onclick={test} disabled={!ready || testing}><FileText size={18} /> {L('In trang kiểm tra', 'Print a test page')}</button>
    <a class="btn" href="#/process"><Layers size={18} /> {L('Ghép PDF', 'Combine PDF')}</a>
    {#if caps.scanner}
      <a class="btn wide" href="#/scanner"><ScanLine size={18} /> {t('scanTitle')}</a>
    {/if}
    <input bind:this={input} type="file" accept="application/pdf,image/*" hidden onchange={picked} />
  </section>

  {#if caps.ink.length}
    <section>
      <h2>{t('suppliesTitle')}</h2>
      <InkRows />
    </section>
  {/if}

  <section class="net">
    <h2>{L('Kết nối', 'Connection')}</h2>
    <ul class="rows">
      <li class="line">
        <span class="grow">
          <span class="muted small">Wi-Fi</span>
          <b class="val">{wifi?.connected ? wifi.ssid || '—' : board.status?.ap ? board.status.ap_name : '—'}</b>
          {#if signal.rssi !== null}<span class="muted small">{L(`Sóng ${strength}`, `Signal ${strength}`)}</span>{/if}
        </span>
        <WifiBars bars={signal.bars} />
      </li>
      {#if board.status?.ip}
        {@const ip = board.status.ip}
        <li class="line">
          <span class="grow"><span class="muted small">{L('Địa chỉ IP', 'IP address')}</span><b class="val mono">{ip}</b></span>
          <button class="icon-btn" onclick={() => copyAddress(`http://${ip}/`)} aria-label={L('Chép địa chỉ IP', 'Copy the IP address')}><Copy size={19} /></button>
        </li>
      {/if}
      {#if board.status?.hostname}
        {@const host = `${board.status.hostname}.local`}
        <li class="line">
          <span class="grow"><span class="muted small">{L('Tên trong mạng', 'Network name')}</span><b class="val">{host}</b></span>
          <button class="icon-btn" onclick={() => copyAddress(`http://${host}/`)} aria-label={L('Chép tên trong mạng', 'Copy the network name')}><Copy size={19} /></button>
        </li>
      {/if}
      <li class="line">
        <span class="grow"><span class="muted small">{L('Phiên bản firmware', 'Firmware version')}</span><b class="val mono">{board.status?.firmware || '—'}</b></span>
        <a class="icon-btn" href="#/update" aria-label={L('Mở trang cập nhật', 'Open updates')}><ChevronRight size={20} /></a>
      </li>
    </ul>
  </section>

  <section class="from">
    <h2>{L('In từ thiết bị của bạn', 'Print from your device')}</h2>
    <div class="os">
      {#each SYSTEMS as s (s.id)}
        <a href={`#/connect/${s.id}`}>
          <b>{s.name}</b>
          <span class="muted small">{i18n.lang === 'en' ? s.en.short : s.vi.short}</span>
        </a>
      {/each}
    </div>
  </section>

  {#if recent.length}
    <section>
      <h2>{L('Lệnh in gần đây', 'Recent jobs')}</h2>
      <JobRows jobs={recent} />
    </section>
  {/if}
</div>

<style>
  .home {
    display: grid;
    grid-template-columns: minmax(0, 7fr) minmax(0, 5fr);
    gap: 28px 48px;
    align-items: start;
  }
  /* the shop sign: one orange field, status on a white plate like the P on the real sign */
  .sign {
    grid-column: 1 / -1;
    padding: 30px 32px 32px;
    border-radius: var(--radius);
    background: var(--brand-orange);
    color: var(--brand-ink);
  }
  h1 {
    font-size: clamp(1.6rem, 1.2rem + 1.8vw, 2.4rem);
    line-height: 1.15;
    overflow-wrap: anywhere;
  }
  .model {
    margin-top: 6px;
  }
  .status {
    display: flex;
    align-items: center;
    gap: 14px;
    max-width: 620px;
    min-height: 64px;
    margin-top: 20px;
    padding: 12px 16px;
    border-radius: var(--radius-sm);
    background: #fff;
  }
  .status b {
    display: block;
    font-size: 1.075rem;
    line-height: 1.35;
  }
  .sub {
    display: block;
    color: var(--muted);
  }
  .lamp {
    flex: none;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--border-strong);
  }
  .ok .lamp { background: var(--ok); }
  .busy .lamp { background: var(--busy); animation: lamp 1s ease-in-out infinite alternate; }
  .warn .lamp { background: #d99a00; }
  .err .lamp { background: var(--err); }
  .status.err { color: var(--err); }
  .also {
    min-height: 0;
    margin-top: 8px;
  }
  @keyframes lamp {
    to { opacity: 0.25; }
  }
  .code {
    padding: 2px 8px;
    border-radius: 6px;
    background: var(--surface-3);
    color: var(--text);
    font-size: 0.875rem;
    font-weight: 600;
  }
  .acts {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }
  .acts .btn {
    flex: 1 1 auto;
    padding-inline: 12px;
  }
  .acts .btn :global(svg) {
    flex: none;
  }
  .acts .wide {
    flex-basis: 100%;
  }
  /* on the orange sign the main action is ink, not orange */
  .main,
  .main:hover:not(:disabled) {
    min-width: 260px;
    min-height: 60px;
    margin-top: 12px;
    border-color: var(--brand-ink);
    background: var(--brand-ink);
    color: #fff;
  }
  .net {
    grid-row: span 3;
  }
  h2 {
    margin-bottom: 10px;
  }
  .net .grow > * {
    display: block;
  }
  .val {
    overflow-wrap: anywhere;
  }
  .os {
    display: grid;
    grid-template-columns: 1fr 1fr;
    border-top: 1px solid var(--border);
  }
  .os a {
    display: grid;
    align-content: center;
    gap: 1px;
    min-height: 74px;
    padding: 10px 12px 10px 0;
    border-bottom: 1px solid var(--border);
    color: inherit;
    text-decoration: none;
  }
  .os a:nth-child(even) {
    padding-left: 14px;
    border-left: 1px solid var(--border);
  }
  .os a:hover b {
    color: var(--accent);
  }
  @media (max-width: 860px) {
    .home {
      grid-template-columns: minmax(0, 1fr);
      gap: 28px;
    }
    .net {
      grid-row: auto;
    }
    /* phones: the sign runs to the screen's edges, joined to the header above it */
    .sign {
      margin: calc(var(--pad-top) * -1) calc(var(--pad) * -1) 0;
      padding: 14px var(--pad) 22px;
      border-radius: 0 0 20px 20px;
    }
    .status {
      max-width: none;
    }
    .main,
    .main:hover:not(:disabled) {
      width: 100%;
    }
    .acts {
      margin-top: -8px;
    }
  }
  @media (max-width: 370px) {
    .acts .btn {
      padding: 0 8px;
      font-size: 0.925rem;
    }
  }
</style>
