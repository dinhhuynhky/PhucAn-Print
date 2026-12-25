<script lang="ts">
  import { BRAND } from './lib/brand';
  import { onMount, type Component } from 'svelte';
  import { AudioAlerts } from './lib/audio-alerts';
  import Printer from '@lucide/svelte/icons/printer';
  import ScanLine from '@lucide/svelte/icons/scan-line';
  import FolderOpen from '@lucide/svelte/icons/folder-open';
  import Layers from '@lucide/svelte/icons/layers';
  import Settings from '@lucide/svelte/icons/settings';
  import Toasts from './components/Toasts.svelte';
  import PrintDialog from './components/PrintDialog.svelte';
  import Viewer from './components/Viewer.svelte';
  import FilePicker from './components/FilePicker.svelte';
  import PrintView from './views/PrintView.svelte';
  import SettingsView from './views/SettingsView.svelte';
  import PrinterInfoView from './views/PrinterInfoView.svelte';
  import GuideView from './views/GuideView.svelte';
  import ArrowLeft from '@lucide/svelte/icons/arrow-left';
  import FilesView from './views/FilesView.svelte';
  import ProcessView from './views/ProcessView.svelte';
  import SystemView, { type SystemTab } from './views/SystemView.svelte';
  import { connect, device, onState } from './lib/device.svelte';
  import { loadFiles } from './lib/files.svelte';
  import { loadWork } from './lib/process.svelte';
  import { ui, toast } from './lib/ui.svelte';
  import { i18n, t } from './lib/i18n.svelte';

  const ROUTES = ['printer', 'scanner', 'files', 'process', 'settings', 'printer-info', 'guide', 'setup', 'network', 'update', 'diagnostics'] as const;
  type Route = (typeof ROUTES)[number];

  function isSystemTab(r: Route): r is SystemTab {
    return r === 'setup' || r === 'network' || r === 'update' || r === 'diagnostics';
  }

  const routeTitle = (r: Route): string => {
    switch (r) {
      case 'printer':
        return t('tabPrinter');
      case 'scanner':
        return t('tabScanner');
      case 'files':
        return t('tabFiles');
      case 'process':
        return t('tabProcessTitle');
      default:
        return t('tabSettings');
    }
  };

  const hasScanner = $derived(Boolean(device.scan?.scanner));
  let ScannerComp = $state.raw<Component | null>(null);
  let scanSyncReady = false;

  $effect(() => {
    if (hasScanner && !scanSyncReady) {
      scanSyncReady = true;
      void import('./lib/scan.svelte').then((m) => m.initScanSync());
    }
  });

  $effect(() => {
    if (hasScanner && current === 'scanner' && !ScannerComp) {
      void import('./views/ScannerView.svelte').then((m) => {
        ScannerComp = m.default;
      });
    }
  });

  const dockItems = $derived([
    { id: 'printer' as Route, label: t('dockPrint'), icon: Printer },
    ...(hasScanner ? [{ id: 'scanner' as Route, label: t('dockScan'), icon: ScanLine }] : []),
    { id: 'files' as Route, label: t('dockFiles'), icon: FolderOpen },
    { id: 'process' as Route, label: t('dockProcess'), icon: Layers },
    { id: 'settings' as Route, label: t('tabSettings'), icon: Settings },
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

  let firmware = $state('');
  onMount(() => {
    fetch('/api/setup/status', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        firmware = j?.firmware || '—';
      })
      .catch(() => {
        firmware = '—';
      });
  });

  let hash = $state(location.hash);

  const current = $derived.by((): Route => {
    const r = hash.replace(/^#\/?/, '').split('/')[0];
    if (!(ROUTES as readonly string[]).includes(r)) return 'printer';
    if (r === 'scanner' && !hasScanner) return 'printer';
    return r as Route;
  });

  // settings pages open from the settings list, which stays the current tab
  const inSettings = $derived(!['printer', 'scanner', 'files', 'process', 'settings'].includes(current));
  const tab = $derived(inSettings ? 'settings' : current);

  onMount(() => {
    const onHash = () => {
      hash = location.hash;
      scrollTo(0, 0);
    };
    addEventListener('hashchange', onHash);
    connect();
    loadFiles();
    loadWork();
    return () => removeEventListener('hashchange', onHash);
  });

  $effect(() => {
    void i18n.lang;
    const devName = device.printer?.name?.trim();
    const label = routeTitle(current);
    if (devName) {
      document.title = current !== 'printer' ? `${devName} · ${label}` : `${devName} · ${BRAND}`;
    } else {
      document.title = `${label} · ${BRAND}`;
    }
  });
</script>

<header class="top">
  <a class="brand" href="#/printer">{BRAND}</a>
  <nav aria-label={t('navMain')}>
    {#each dockItems as d (d.id)}
      {@const Icon = d.icon}
      <a href={'#/' + d.id} class:on={tab === d.id} aria-current={tab === d.id ? 'page' : undefined}>
        <Icon size={22} strokeWidth={1.8} />
        <span>{d.label}</span>
      </a>
    {/each}
  </nav>
</header>

<main class:reading={tab === 'settings'}>
  {#if inSettings}
    <a class="back" href="#/settings"><ArrowLeft size={18} /> {t('tabSettings')}</a>
  {/if}
  {#if current === 'printer'}
    <PrintView />
  {:else if current === 'scanner' && hasScanner && ScannerComp}
    <ScannerComp />
  {:else if current === 'files'}
    <FilesView />
  {:else if current === 'process'}
    <ProcessView />
  {:else if current === 'settings'}
    <SettingsView {firmware} audio={audioEnabled} {audioSupported} {toggleAudio} />
  {:else if current === 'printer-info'}
    <PrinterInfoView />
  {:else if current === 'guide'}
    <GuideView />
  {:else if isSystemTab(current)}
    <SystemView tab={current} />
  {/if}
</main>

{#if ui.printFile}
  <PrintDialog file={ui.printFile} onclose={() => (ui.printFile = null)} />
{/if}
{#if ui.viewFile}
  <Viewer file={ui.viewFile} onclose={() => (ui.viewFile = null)} />
{/if}
{#if ui.picker}
  <FilePicker {...ui.picker} onclose={() => (ui.picker = null)} />
{/if}
<Toasts />

<style>
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 24px;
    max-width: 1080px;
    margin: 0 auto;
    padding: 0 24px;
    min-height: 68px;
  }
  .brand {
    color: var(--text);
    font-size: 1.1rem;
    font-weight: 700;
    text-decoration: none;
  }
  nav {
    display: flex;
    gap: 4px;
  }
  nav a {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    padding: 0 12px;
    border-radius: var(--radius-sm);
    color: var(--muted);
    font-weight: 550;
    text-decoration: none;
  }
  @media (hover: hover) {
    nav a:hover {
      background: var(--surface-2);
    }
  }
  nav a.on {
    color: var(--accent);
  }
  main {
    max-width: 1080px;
    margin: 0 auto;
    padding: 28px 24px 64px;
  }
  main.reading {
    max-width: 680px;
  }
  .back {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    margin-bottom: 8px;
    text-decoration: none;
  }
  @media (max-width: 760px) {
    .top {
      padding: 0 18px;
      min-height: 52px;
    }
    main {
      padding: 12px 18px calc(96px + env(safe-area-inset-bottom));
    }
    nav {
      position: fixed;
      inset: auto 0 0;
      z-index: 20;
      gap: 0;
      padding: 4px 6px calc(4px + env(safe-area-inset-bottom));
      border-top: 1px solid var(--border);
      background: var(--bg);
    }
    nav a {
      flex: 1;
      flex-direction: column;
      justify-content: center;
      gap: 2px;
      min-height: 52px;
      padding: 0;
      font-size: 0.75rem;
    }
  }
</style>
