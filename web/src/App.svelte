<script lang="ts">
  import { BRAND } from './lib/brand';
  import { onMount } from 'svelte';
  import { AudioAlerts } from './lib/audio-alerts';
  import Bell from '@lucide/svelte/icons/bell';
  import BellOff from '@lucide/svelte/icons/bell-off';
  import House from '@lucide/svelte/icons/house';
  import Printer from '@lucide/svelte/icons/printer';
  import FolderOpen from '@lucide/svelte/icons/folder-open';
  import Settings from '@lucide/svelte/icons/settings';
  import logoP from './brand/phucan-logo-P.svg';
  import AskDialog from './components/AskDialog.svelte';
  import HomeView from './views/HomeView.svelte';
  import ConnectView from './views/ConnectView.svelte';
  import PrintDefaultsView from './views/PrintDefaultsView.svelte';
  import GeneralView from './views/GeneralView.svelte';
  import BrandView from './views/BrandView.svelte';
  import ReportView from './views/ReportView.svelte';
  import ReportAsk from './components/ReportAsk.svelte';
  import { readBrand, readReport } from './lib/shop.svelte';
  import AboutView from './views/AboutView.svelte';
  import AlertBar from './components/AlertBar.svelte';
  import ErrorsView from './views/ErrorsView.svelte';
  import Toasts from './components/Toasts.svelte';
  import PrintView from './views/PrintView.svelte';
  import SettingsView from './views/SettingsView.svelte';
  import PrinterInfoView from './views/PrinterInfoView.svelte';
  import GuideView from './views/GuideView.svelte';
  import ArrowLeft from '@lucide/svelte/icons/arrow-left';
  import TechView from './views/TechView.svelte';
  import SystemView from './views/SystemView.svelte';
  import { board } from './lib/board.svelte';
  import { caps } from './lib/caps.svelte';
  import { docs as documents, loadDocs } from './lib/docs.svelte';
  import { connect, device, onState } from './lib/device.svelte';
  import { ui, toast } from './lib/ui.svelte';
  import { i18n, L, t } from './lib/i18n.svelte';

  const DOCS = ['files', 'process', 'scanner'] as const;
  const SETTINGS = ['settings', 'printer-info', 'setup', 'network', 'print-defaults', 'update', 'errors', 'guide', 'tech', 'diagnostics', 'general', 'brand', 'report', 'about'] as const;
  const ROUTES = ['home', 'connect', 'printer', ...DOCS, ...SETTINGS] as const;
  type Route = (typeof ROUTES)[number];
  type Tab = 'home' | 'printer' | 'files' | 'settings';

  const hasScanner = $derived(caps.scanner);

  // First the overview with live data, then the documents chunk.
  let settled = false;
  $effect(() => {
    if (!device.loaded || settled) return;
    settled = true;
    setTimeout(() => void loadDocs().catch(() => {}), 300);
    // one after the other: the board has few connections to give
    void readBrand().then(readReport);
  });
  let opened = false;
  $effect(() => {
    const m = documents.mod;
    if (!m || opened) return;
    opened = true;
    void m.loadFiles();
    m.loadWork();
  });
  let scanSync = false;
  $effect(() => {
    if (!hasScanner || !documents.mod || scanSync) return;
    scanSync = true;
    documents.mod.initScanSync();
  });
  // opened straight on a document page: do not wait for the board
  $effect(() => {
    if (inDocs) void loadDocs().catch(() => {});
  });

  const tabs = $derived([
    { id: 'home' as Tab, label: L('Tổng quan', 'Overview'), icon: House },
    { id: 'printer' as Tab, label: t('tabPrinter'), icon: Printer },
    { id: 'files' as Tab, label: L('Tài liệu', 'Documents'), icon: FolderOpen },
    { id: 'settings' as Tab, label: t('tabSettings'), icon: Settings },
  ]);
  const docs = $derived([
    { id: 'files' as Route, label: t('tabFiles') },
    { id: 'process' as Route, label: L('Ghép PDF', 'Combine PDF') },
    ...(hasScanner ? [{ id: 'scanner' as Route, label: t('tabScanner') }] : []),
  ]);

  let audioEnabled = $state(false);
  let audioPending = $state(false);
  let audioReady = $state(false);
  let nextSound = 0;
  const audioSupported = typeof AudioContext !== 'undefined';
  const alerts = new AudioAlerts(
    () => localStorage,
    () => new AudioContext(),
    (state) => {
      audioEnabled = state.enabled;
      audioReady = state.ready;
      audioPending = state.pending;
      if (!state.ready) nextSound = 0;
    },
  );

  function chime(repeats: number) {
    const ctx = alerts.context;
    if (!audioEnabled || !ctx || ctx.state !== 'running') return;
    let start = Math.max(ctx.currentTime + 0.015, nextSound);
    for (let i = 0; i < repeats; i++) {
      for (const [frequency, delay] of [
        [880, 0],
        [660, 0.16],
      ]) {
        const at = start + delay;
        const note = ctx.createOscillator();
        const level = ctx.createGain();
        note.frequency.value = frequency;
        level.gain.setValueAtTime(0, at);
        level.gain.linearRampToValueAtTime(0.14, at + 0.015);
        level.gain.exponentialRampToValueAtTime(0.001, at + 0.2);
        note.connect(level).connect(ctx.destination);
        note.onended = () => {
          note.disconnect();
          level.disconnect();
        };
        note.start(at);
        note.stop(at + 0.21);
      }
      start += 0.55;
    }
    nextSound = start;
  }

  async function toggleAudio() {
    if (audioEnabled) {
      alerts.setEnabled(false);
      return;
    }
    alerts.setEnabled(true);
    if (await alerts.activate()) {
      if (device.printer?.reasons.includes('media-empty-error')) chime(3);
    } else if (audioEnabled) {
      toast(t('audioToastUnlock'), 'error');
    }
  }

  onMount(() => {
    document.documentElement.lang = i18n.lang;
    const unlock = () => {
      if (audioSupported && audioEnabled && !audioReady) void alerts.activate();
    };
    document.addEventListener('pointerdown', unlock, { capture: true, passive: true });
    document.addEventListener('keydown', unlock, true);
    return () => {
      document.removeEventListener('pointerdown', unlock, true);
      document.removeEventListener('keydown', unlock, true);
      alerts.dispose();
    };
  });

  onMount(() => {
    const unsubscribe = onState(({ printer: before }) => {
      const after = device.printer;
      if (!after) return;
      if (
        after.reasons.includes('other-error') &&
        after.message.startsWith('Máy in bị treo.') &&
        before?.message !== after.message
      )
        toast(after.message, 'error');
      if (!before) return;
      if (after.reasons.includes('media-empty-error') && !before.reasons.includes('media-empty-error')) chime(3);
      for (const job of after.jobs) {
        if (job.state === 'completed' && !before.jobs.some((old) => old.id === job.id && old.state === 'completed'))
          chime(1);
      }
    });
    return unsubscribe;
  });

  let hash = $state(location.hash);

  const path = $derived(hash.replace(/^#\/?/, '').split('/'));
  const current = $derived.by((): Route => {
    const r = path[0];
    if (!(ROUTES as readonly string[]).includes(r)) return 'home';
    if (r === 'scanner' && !hasScanner) return 'files';
    return r as Route;
  });
  const inDocs = $derived((DOCS as readonly string[]).includes(current));
  const inSettings = $derived((SETTINGS as readonly string[]).includes(current));
  const tab = $derived<Tab>(inSettings ? 'settings' : inDocs ? 'files' : current === 'printer' ? 'printer' : 'home');

  // Wide screens show the settings list and a page side by side; phones one at a time.
  const wide = matchMedia('(min-width: 1080px)');
  let split = $state(wide.matches);
  onMount(() => {
    const on = () => (split = wide.matches);
    wide.addEventListener('change', on);
    return () => wide.removeEventListener('change', on);
  });
  const inTech = $derived(current === 'network' || current === 'diagnostics');
  const page = $derived<Route>(current === 'settings' && split ? 'printer-info' : current);

  onMount(() => {
    const onHash = () => {
      hash = location.hash;
      scrollTo(0, 0);
    };
    addEventListener('hashchange', onHash);
    connect();
    return () => removeEventListener('hashchange', onHash);
  });

  $effect(() => {
    void i18n.lang;
    const devName = device.printer?.name?.trim();
    const label = tabs.find((x) => x.id === tab)!.label;
    if (devName) {
      document.title = tab !== 'home' ? `${devName} · ${label}` : `${devName} · ${BRAND}`;
    } else {
      document.title = `${label} · ${BRAND}`;
    }
  });
</script>

<div class="app" data-tab={tab}>
  <header>
    <a class="brand" href="#/home"><span class="plate"><img src={logoP} alt="" width="22" height="25" /></span>{BRAND}</a>
    {#if audioSupported}
      {@const label = audioEnabled ? L('Tắt âm báo', 'Turn sounds off') : L('Bật âm báo khi in xong hoặc hết giấy', 'Turn on sounds for finished jobs and missing paper')}
      <button class="icon-btn" class:ring={audioEnabled} onclick={toggleAudio} disabled={audioPending} aria-pressed={audioEnabled} aria-label={label} title={label}>
        {#if audioEnabled}<Bell size={22} />{:else}<BellOff size={22} />{/if}
      </button>
    {/if}
  </header>

  <nav class="main-nav" aria-label={t('navMain')}>
    {#each tabs as d (d.id)}
      {@const Icon = d.icon}
      <a href={'#/' + d.id} class:on={tab === d.id} aria-current={tab === d.id ? 'page' : undefined}>
        <span class="ico"><Icon size={22} strokeWidth={tab === d.id ? 2.2 : 1.8} /></span>
        <span>{d.label}</span>
      </a>
    {/each}
    <p class="net small">
      {#if device.loaded && !device.online}
        <b>{t('stOffline')}</b>
      {:else if board.wifi?.connected}
        <b>{board.wifi.ssid}</b><span class="muted">{board.status?.ip}</span>
      {/if}
    </p>
  </nav>

  <main class:split={inSettings && split} class:reading={(inSettings && !split) || current === 'connect'}>
    {#if current !== 'errors'}<div class="alert-row"><AlertBar /></div>{/if}
    {#if inSettings}
      {#if split || current === 'settings'}
        <SettingsView current={split ? (inTech ? 'tech' : page) : ''} />
      {:else}
        <a class="back" href={inTech ? '#/tech' : '#/settings'}><ArrowLeft size={18} /> {inTech ? L('Dành cho kỹ thuật', 'For technicians') : t('tabSettings')}</a>
      {/if}
      {#if page !== 'settings'}
        <div class="detail">
          {#if page === 'printer-info'}
            <PrinterInfoView />
          {:else if page === 'print-defaults'}
            <PrintDefaultsView />
          {:else if page === 'tech'}
            <TechView />
          {:else if page === 'setup' || page === 'network' || page === 'update' || page === 'diagnostics'}
            <SystemView tab={page} />
          {:else if page === 'errors'}
            <ErrorsView />
          {:else if page === 'brand'}
            <BrandView code={path[1] ?? ''} />
          {:else if page === 'report'}
            <ReportView />
          {:else if page === 'guide'}
            <GuideView />
          {:else if page === 'general'}
            <GeneralView audio={audioEnabled} {audioSupported} {toggleAudio} />
          {:else}
            <AboutView />
          {/if}
        </div>
      {/if}
    {:else if current === 'connect'}
      <a class="back" href="#/home"><ArrowLeft size={18} /> {L('Tổng quan', 'Overview')}</a>
      <ConnectView system={path[1] ?? ''} />
    {:else if current === 'printer'}
      <PrintView />
    {:else if inDocs}
      <h1>{L('Tài liệu', 'Documents')}</h1>
      <nav class="sub" aria-label={L('Tài liệu', 'Documents')}>
        {#each docs as d (d.id)}
          <a href={'#/' + d.id} aria-current={current === d.id ? 'page' : undefined}>{d.label}</a>
        {/each}
      </nav>
      {#if documents.mod}
        {@const m = documents.mod}
        {#if current === 'files'}
          <m.FilesView />
        {:else if current === 'process'}
          <m.ProcessView />
        {:else}
          <m.ScannerView />
        {/if}
      {:else if documents.failed}
        <div class="note warn">{t('docsFail')}</div>
        <button class="btn again" onclick={() => loadDocs().catch(() => {})}>{L('Thử lại', 'Try again')}</button>
      {:else}
        <p class="muted" role="status">{L('Đang mở…', 'Opening…')}</p>
      {/if}
    {:else}
      <ReportAsk />
      <HomeView />
    {/if}
  </main>
</div>

{#if documents.mod}
  {@const m = documents.mod}
  {#if ui.printFile}
    <m.PrintDialog file={ui.printFile} onclose={() => (ui.printFile = null)} />
  {/if}
  {#if ui.viewFile}
    <m.Viewer file={ui.viewFile} onclose={() => (ui.viewFile = null)} />
  {/if}
  {#if ui.picker}
    <m.FilePicker {...ui.picker} onclose={() => (ui.picker = null)} />
  {/if}
{/if}
{#if ui.ask}
  <AskDialog />
{/if}
<Toasts />

<style>
  .app {
    --side: 232px;
    --pad: 32px;
    min-height: 100vh;
    padding-left: var(--side);
  }
  header {
    position: fixed;
    inset: 0 auto auto 0;
    z-index: 21;
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: var(--side);
    padding: 16px 8px 16px 16px;
  }
  .brand {
    display: inline-flex;
    align-items: center;
    gap: 12px;
    min-height: 44px;
    color: inherit;
    font-weight: 700;
    letter-spacing: -0.01em;
    text-decoration: none;
  }
  /* the logo's own colours need white behind them, in the dark too */
  .plate {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: #fff;
  }
  .plate img {
    display: block;
  }
  .alert-row {
    grid-column: 1 / -1;
  }
  .alert-row:not(:has(a)) {
    display: none;
  }
  .ring {
    color: var(--accent);
  }
  .main-nav {
    position: fixed;
    inset: 0 auto 0 0;
    z-index: 20;
    display: flex;
    flex-direction: column;
    gap: 4px;
    width: var(--side);
    padding: 80px 12px 16px;
    border-right: 1px solid var(--border);
    background: var(--surface);
  }
  .main-nav a {
    position: relative;
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 44px;
    min-height: 44px;
    padding: 0 12px;
    border-radius: var(--radius-sm);
    color: var(--muted);
    font-weight: 600;
    text-decoration: none;
  }
  .main-nav a:hover {
    background: var(--surface-2);
  }
  .main-nav a.on {
    background: var(--accent-soft);
    color: var(--accent);
  }
  /* orange only marks where you are */
  .main-nav a.on::before {
    content: '';
    position: absolute;
    inset: 12px auto 12px 0;
    width: 3px;
    border-radius: 2px;
    background: var(--brand);
  }
  .ico {
    display: grid;
  }
  .net {
    display: grid;
    margin-top: auto;
    padding: 0 12px;
    overflow-wrap: anywhere;
  }
  main {
    max-width: 1280px;
    padding: 32px var(--pad) 64px;
  }
  main.reading {
    max-width: 740px;
  }
  main.split {
    display: grid;
    grid-template-columns: 340px minmax(0, 680px);
    gap: 32px;
    align-items: start;
  }
  .again {
    margin-top: 12px;
  }
  .back {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    margin-bottom: 8px;
    color: var(--muted);
    font-weight: 600;
    text-decoration: none;
  }
  .sub {
    display: inline-flex;
    gap: 4px;
    max-width: 100%;
    margin: 16px 0 24px;
    padding: 4px;
    border-radius: var(--radius-sm);
    background: var(--surface-3);
  }
  .sub a {
    display: grid;
    align-items: center;
    min-height: 44px;
    padding: 0 16px;
    border-radius: 9px;
    color: var(--muted);
    font-weight: 600;
    text-align: center;
    text-decoration: none;
  }
  .sub a[aria-current] {
    background: var(--seg-on);
    box-shadow: 0 1px 3px rgba(16, 19, 24, 0.14);
    color: var(--text);
  }
  @media (max-width: 860px) {
    .app {
      --pad: 16px;
      padding-left: 0;
    }
    header {
      position: sticky;
      top: 0;
      width: auto;
      padding: calc(4px + env(safe-area-inset-top)) 8px 4px var(--pad);
      border-bottom: 1px solid var(--border);
      background: var(--surface);
    }
    .plate {
      width: 32px;
      height: 32px;
    }
    .main-nav {
      inset: auto 0 0;
      flex-direction: row;
      gap: 0;
      width: auto;
      padding: 0 8px env(safe-area-inset-bottom);
      border-top: 1px solid var(--border);
      border-right: 0;
    }
    .main-nav a {
      flex: 1;
      flex-direction: column;
      justify-content: center;
      gap: 4px;
      min-height: 60px;
      padding: 0;
      font-size: 0.75rem;
      line-height: 1.2;
    }
    .main-nav a:hover,
    .main-nav a.on {
      background: none;
    }
    .main-nav a.on::before {
      inset: -1px auto auto calc(50% - 16px);
      width: 32px;
      height: 3px;
      border-radius: 0 0 3px 3px;
    }
    :global(html[data-kb]) .main-nav,
    .net {
      display: none;
    }
    .sub {
      display: flex;
    }
    .sub a {
      flex: 1;
      padding: 0 8px;
    }
    main {
      padding: 16px var(--pad) calc(92px + env(safe-area-inset-bottom));
    }
  }
</style>
