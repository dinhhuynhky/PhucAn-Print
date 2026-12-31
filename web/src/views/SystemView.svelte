<script lang="ts">
  import { onDestroy } from 'svelte';
  import CloudDownload from '@lucide/svelte/icons/cloud-download';
  import RefreshCw from '@lucide/svelte/icons/refresh-cw';
  import NetworkList, { type Network } from '../components/NetworkList.svelte';
  import Download from '@lucide/svelte/icons/download';
  import LoaderCircle from '@lucide/svelte/icons/loader-circle';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import { i18n, L, t } from '../lib/i18n.svelte';
  import { askConfirm, toast } from '../lib/ui.svelte';

  export type SystemTab = 'setup' | 'network' | 'update' | 'diagnostics';
  let { tab }: { tab: SystemTab } = $props();

  // --- Wi-Fi Setup state ---
  let wifiStatus = $state<{ connected: boolean; ap: boolean; busy: boolean; pending: boolean; ip: string; ap_name: string } | null>(null);
  let networks = $state<Network[]>([]);
  let scanningWifi = $state(false);
  let ssid = $state('');
  let password = $state('');
  let savingWifi = $state(false);
  let wifiMsg = $state('');
  let wifiResultUrl = $state('');

  // --- Network IP state ---
  let netData = $state<{ mode: 'dhcp' | 'static'; ip: string; mask: string; gateway: string; dns: string; current: string } | null>(null);
  let netMode = $state<'dhcp' | 'static'>('dhcp');
  let savingNet = $state(false);
  let netMsg = $state('');

  // --- OTA Update state ---
  let ota = $state<{
    current: string;
    currentReleased?: string;
    latest: string;
    latestReleased?: string;
    profile: string;
    model: string;
    auto: boolean;
    dev?: boolean;
    state: string;
    message: string;
    notes: string;
    busy: boolean;
    progress: number;
    available: boolean;
  } | null>(null);
  let otaWorking = $state(false);

  // --- Diagnostics Logs state ---
  let logText = $state('');
  let logStatus = $state('');
  let logAuto = $state(true);
  let logBusy = $state(false);

  let timer: ReturnType<typeof setInterval> | null = null;

  function stopTimer() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  async function loadWifiStatus() {
    try {
      const r = await fetch('/api/setup/status', { cache: 'no-store' });
      if (r.ok) wifiStatus = await r.json();
    } catch {
      /* offline */
    }
  }

  async function scanWifi() {
    if (scanningWifi) return;
    scanningWifi = true;
    wifiMsg = '';
    try {
      const r = await fetch('/api/setup/scan', { cache: 'no-store' });
      const j = await r.json();
      if (!r.ok) throw new Error(j.message || `HTTP ${r.status}`);
      networks = Array.isArray(j.networks) ? j.networks : [];
    } catch (e) {
      wifiMsg = (e as Error).message;
      toast(wifiMsg, 'error');
    } finally {
      scanningWifi = false;
    }
  }

  async function submitWifi(e: Event) {
    e.preventDefault();
    if (!ssid.trim() || savingWifi) return;
    savingWifi = true;
    wifiMsg = '';
    wifiResultUrl = '';
    try {
      const r = await fetch('/api/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ssid, password, mode: 'dhcp' }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.message || `HTTP ${r.status}`);
      wifiMsg = j.message || 'Connecting…';
      password = '';
      toast(wifiMsg, 'ok');
    } catch (e) {
      wifiMsg = (e as Error).message;
      toast(wifiMsg, 'error');
    } finally {
      savingWifi = false;
    }
  }

  async function handoverWifi() {
    if (!(await askConfirm({ title: t('sysWifiHandoverConfirm'), ok: t('sysWifiHandoverBtn'), danger: true }))) return;
    try {
      const r = await fetch('/api/setup/handover', { method: 'POST' });
      const j = await r.json();
      if (!r.ok) throw new Error(j.message || `HTTP ${r.status}`);
      toast(j.message || 'OK', 'ok');
      wifiMsg = j.message || '';
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }

  async function loadNetwork() {
    try {
      const r = await fetch('/api/network', { cache: 'no-store' });
      if (r.ok) {
        const j = await r.json();
        netData = j;
        netMode = j.mode === 'static' ? 'static' : 'dhcp';
      }
    } catch {
      /* offline */
    }
  }

  async function saveNetwork(e: Event) {
    e.preventDefault();
    if (savingNet) return;
    savingNet = true;
    netMsg = '';
    try {
      const r = await fetch('/api/network', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: netMode }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.message || `HTTP ${r.status}`);
      netMsg = j.message || 'Saved';
      toast(netMsg, 'ok');
    } catch (e) {
      netMsg = (e as Error).message;
      toast(netMsg, 'error');
    } finally {
      savingNet = false;
    }
  }

  async function loadOta() {
    try {
      const r = await fetch('/api/update', { cache: 'no-store' });
      if (r.ok) ota = await r.json();
    } catch {
      /* offline */
    }
  }

  async function otaAction(payload: Record<string, unknown>) {
    if (otaWorking) return;
    otaWorking = true;
    try {
      const r = await fetch('/api/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.message || `HTTP ${r.status}`);
      toast(j.message || 'OK', 'ok');
      await loadOta();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      otaWorking = false;
    }
  }

  async function loadLogs() {
    if (logBusy) return;
    logBusy = true;
    try {
      const r = await fetch('/diagnostics.txt', { cache: 'no-store' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      logText = await r.text();
      logStatus = t('sysLogsUpdated', {
        time: new Date().toLocaleTimeString(i18n.lang === 'en' ? 'en-US' : 'vi-VN'),
      });
    } catch (e) {
      logStatus = t('sysLogsErr', { err: (e as Error).message });
    } finally {
      logBusy = false;
    }
  }

  $effect(() => {
    stopTimer();
    const cur = tab;
    if (cur === 'setup') {
      void loadWifiStatus().then(() => {
        if (!networks.length) void scanWifi();
      });
      timer = setInterval(() => void loadWifiStatus(), 4000);
    } else if (cur === 'network') {
      void loadNetwork();
    } else if (cur === 'update') {
      void loadOta();
      timer = setInterval(() => void loadOta(), 2500);
    } else if (cur === 'diagnostics') {
      void loadLogs();
      timer = setInterval(() => {
        if (logAuto) void loadLogs();
      }, 3000);
    }
  });

  onDestroy(stopTimer);
</script>

{#if tab === 'setup'}
  <div class="sys-wrap">
    <div class="sys-head">
      <h1>{t('sysWifiTitle')}</h1>
      <p class="muted small">{t('sysWifiDesc')}</p>
    </div>

    {#if wifiStatus}
      <div class="info">
        <span class="note {wifiStatus.connected ? '' : 'warn'}">
          {wifiStatus.connected
            ? t('sysWifiStatusConnected', { ip: wifiStatus.ip || '…' })
            : t('sysWifiStatusAp', { ap: wifiStatus.ap_name || 'PhucAn-Print' })}
        </span>
      </div>
    {/if}

    <form class="stack" onsubmit={submitWifi}>
      <div class="row wrap">
        <button class="btn" type="button" onclick={scanWifi} disabled={scanningWifi || wifiStatus?.busy}>
          {#if scanningWifi}<LoaderCircle size={16} class="spin" />{:else}<RefreshCw size={16} />{/if}
          {scanningWifi ? t('sysWifiScanning') : t('sysWifiScan')}
        </button>
      </div>

      {#if networks.length}
        <NetworkList {networks} picked={ssid} onpick={(v) => (ssid = v)} />
      {/if}

      <label class="field">
        <span class="label">{t('sysWifiSsid')}</span>
        <input class="input" bind:value={ssid} maxlength="32" autocomplete="off" required />
      </label>

      <label class="field">
        <span class="label">{t('sysWifiPass')}</span>
        <input class="input" type="password" bind:value={password} maxlength="63" autocomplete="new-password" />
      </label>

      {#if wifiMsg}
        <p class="note">{wifiMsg}</p>
      {/if}
      {#if wifiResultUrl}
        <p class="small"><a href={wifiResultUrl}>{wifiResultUrl}</a></p>
      {/if}

      <div>
        <button class="btn primary" type="submit" disabled={savingWifi || !ssid.trim() || wifiStatus?.busy}>
          {#if savingWifi}<LoaderCircle size={16} class="spin" />{/if}
          {t('sysWifiSave')}
        </button>
      </div>
    </form>

    <details class="reset">
      <summary>{t('sysWifiHandoverTitle')}</summary>
      <p class="muted small" style="margin:8px 0 12px">{t('sysWifiHandoverDesc')}</p>
      <button class="btn danger" type="button" onclick={handoverWifi}>
        <Trash2 size={15} /> {t('sysWifiHandoverBtn')}
      </button>
    </details>
  </div>
{:else if tab === 'network'}
  <div class="sys-wrap">
    <div class="sys-head">
      <h1>{t('sysNetTitle')}</h1>
      <p class="muted small">{t('sysNetDesc')}</p>
    </div>

    <form class="stack" onsubmit={saveNetwork}>
      {#if netData}
        <ul class="rows">
          <li class="line"><span class="grow muted">{t('sysNetCurIp')}</span><b class="mono">{netData.current || '—'}</b></li>
          <li class="line"><span class="grow muted">Subnet Mask</span><b class="mono">{netData.mask || '—'}</b></li>
          <li class="line"><span class="grow muted">Gateway</span><b class="mono">{netData.gateway || '—'}</b></li>
          <li class="line"><span class="grow muted">DNS</span><b class="mono">{netData.dns || '—'}</b></li>
        </ul>
      {/if}

      <label class="field">
        <span class="label">{t('sysNetMode')}</span>
        <select class="input" bind:value={netMode}>
          <option value="dhcp">{t('sysNetDhcp')}</option>
          <option value="static">{t('sysNetStatic')}</option>
        </select>
      </label>

      {#if netMsg}
        <p class="note">{netMsg}</p>
      {/if}

      <div>
        <button class="btn primary" type="submit" disabled={savingNet || (netMode === 'static' && !netData?.current)}>
          {#if savingNet}<LoaderCircle size={16} class="spin" />{/if}
          {t('sysNetSave')}
        </button>
      </div>
    </form>
  </div>
{:else if tab === 'update'}
  <div class="sys-wrap">
    <div class="sys-head">
      <h1>{L('Hệ thống và cập nhật', 'System and updates')}</h1>
      <p class="muted small">{t('sysOtaDesc')}</p>
    </div>

    <section class="stack">
      {#if ota}
        <ul class="rows">
          <li class="line"><span class="grow muted">{t('sysOtaCurVer')}</span><span class="ver"><b class="mono">{ota.current}</b>{#if ota.currentReleased}<span class="muted small">{L('Phát hành', 'Released')} {ota.currentReleased}</span>{/if}</span></li>
          <li class="line"><span class="grow muted">{t('sysOtaLatestVer')}</span><span class="ver"><b class="mono">{ota.latest || '—'}</b>{#if ota.latest && ota.latestReleased}<span class="muted small">{L('Phát hành', 'Released')} {ota.latestReleased}</span>{/if}</span></li>
        </ul>

        {#if ota.dev}
          <p class="note warn">{L('Mạch này đang nhận bản thử của Phúc An. Muốn về bản chính thức, gọi Phúc An hoặc tắt Gửi số liệu.', 'This board gets Phúc An test versions. To return to the released one, call Phúc An or turn off the usage report.')}</p>
        {/if}
        <ul class="rows"><li><label class="line check">
          <span class="grow">{t('sysOtaAuto')}</span>
          <input
            class="switch"
            type="checkbox"
            checked={ota.auto}
            disabled={otaWorking}
            onchange={(e) => otaAction({ action: 'auto', enabled: (e.currentTarget as HTMLInputElement).checked })}
          />
        </label></li></ul>

        {#if ota.busy || ota.progress > 0}
          <div class="bar"><div style:width={`${Math.max(4, ota.progress)}%`}></div></div>
        {/if}

        {#if ota.message}
          <p class="note">{ota.message}</p>
        {/if}
        {#if ota.notes}
          <div class="stack changes"><b>{L('Có gì trong bản', 'What is in')} {ota.latest}</b><p class="muted small">{ota.notes.replace(/^- /gm, '• ')}</p></div>
        {/if}

        <div class="row wrap">
          <button class="btn" type="button" onclick={() => otaAction({ action: 'check' })} disabled={otaWorking || ota.busy}>
            {#if ota.busy}<LoaderCircle size={16} class="spin" />{:else}<RefreshCw size={16} />{/if}
            {t('sysOtaCheck')}
          </button>
          <button
            class="btn primary"
            type="button"
            onclick={() => otaAction({ action: 'install' })}
            disabled={otaWorking || ota.busy || !ota.available}
          >
            <CloudDownload size={16} />
            {ota.available ? t('sysOtaInstall') : t('sysOtaUpToDate')}
          </button>
        </div>
      {:else}
        <p class="muted small">{t('stConnecting')}</p>
      {/if}
    </section>
  </div>
{:else}
  <div class="sys-wrap">
    <div class="sys-head">
      <h1>{t('sysLogsTitle')}</h1>
      <p class="muted small">{t('sysLogsDesc')}</p>
    </div>

    <section class="stack">
      <div class="row wrap">
        <button class="btn" type="button" onclick={loadLogs} disabled={logBusy}>
          {#if logBusy}<LoaderCircle size={16} class="spin" />{:else}<RefreshCw size={16} />{/if}
          {t('sysLogsRefresh')}
        </button>
        <a class="btn" href="/diagnostics.txt" download="printserver-log.txt">
          <Download size={16} /> {t('sysLogsDownload')}
        </a>
        <a class="btn ghost" href="/diagnostics/coredump" download="printserver-crash.elf">
          <Download size={16} /> {t('sysLogsCrash')}
        </a>
        <span class="grow"></span>
        <label class="row check small">
          <span>{t('sysLogsAuto')}</span>
          <input class="switch" type="checkbox" bind:checked={logAuto} />
        </label>
      </div>

      {#if logStatus}
        <div class="small muted">{logStatus}</div>
      {/if}

      <pre class="log-pre mono">{logText || '…'}</pre>
    </section>
  </div>
{/if}

<style>
  .ver {
    display: grid;
    justify-items: end;
    text-align: right;
  }
  .changes {
    gap: 4px;
  }
  .changes p {
    white-space: pre-line;
  }
  .sys-wrap {
    display: grid;
    gap: 24px;
  }
  .sys-head p {
    margin-top: 8px;
  }
  .info {
    display: grid;
  }
  .check {
    min-height: 44px;
  }
  .reset {
    border-top: 1px solid var(--border);
    padding-top: 12px;
  }
  .reset summary {
    min-height: 44px;
    align-content: center;
    font-weight: 600;
    cursor: pointer;
  }
  .log-pre {
    margin: 0;
    max-height: 60vh;
    overflow: auto;
    padding: 16px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border);
    background: var(--surface);
    font: 0.8rem/1.5 var(--mono);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
