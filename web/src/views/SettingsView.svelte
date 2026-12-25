<script lang="ts">
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import { device } from '../lib/device.svelte';
  import { i18n, setLang, t, type I18nKey } from '../lib/i18n.svelte';
  import { toast } from '../lib/ui.svelte';
  import { SHOP, SHOP_ADDR, SHOP_TEL } from '../lib/brand';

  let {
    firmware,
    audio,
    audioSupported,
    toggleAudio,
  }: { firmware: string; audio: boolean; audioSupported: boolean; toggleAudio: () => void } = $props();

  const LINKS: { id: string; label: I18nKey; hint: I18nKey }[] = [
    { id: 'printer-info', label: 'setPrinter', hint: 'setPrinterHint' },
    { id: 'setup', label: 'sysWifiTitle', hint: 'sysWifiDesc' },
    { id: 'network', label: 'sysNetTitle', hint: 'sysNetDesc' },
    { id: 'update', label: 'sysOtaTitle', hint: 'sysOtaDesc' },
    { id: 'guide', label: 'hwTitle', hint: 'hwSub' },
    { id: 'diagnostics', label: 'sysLogsTitle', hint: 'sysLogsDesc' },
  ];

  let rebooting = $state(false);
  async function reboot() {
    if (rebooting || !confirm(t('rebootConfirm'))) return;
    rebooting = true;
    try {
      const r = await fetch('/api/reboot', { method: 'POST' });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || `HTTP ${r.status}`);
      toast(t('rebootOk'), 'ok');
      setTimeout(() => location.reload(), 7000);
    } catch (e) {
      rebooting = false;
      toast(t('rebootFail', { err: (e as Error).message }), 'error');
    }
  }
</script>

<h1>{t('tabSettings')}</h1>

<ul class="rows">
  {#each LINKS as l (l.id)}
    <li>
      <a class="line" href={'#/' + l.id}>
        <span class="grow"><b>{t(l.label)}</b><span class="muted small">{t(l.hint)}</span></span>
        <ChevronRight size={20} />
      </a>
    </li>
  {/each}
  {#if audioSupported}
    <li>
      <label class="line">
        <span class="grow"><b>{t('setSound')}</b><span class="muted small">{t('setSoundHint')}</span></span>
        <input type="checkbox" checked={audio} onchange={toggleAudio} />
      </label>
    </li>
  {/if}
  <li class="line">
    <b class="grow">{t('setLanguage')}</b>
    <div class="seg">
      <button class:on={i18n.lang === 'vi'} onclick={() => setLang('vi')}>Tiếng Việt</button>
      <button class:on={i18n.lang === 'en'} onclick={() => setLang('en')}>English</button>
    </div>
  </li>
  <li class="line">
    <span class="grow"><b>{t('btnReboot')}</b><span class="muted small">{t('setRebootHint')}</span></span>
    <button class="btn" onclick={reboot} disabled={!device.online || rebooting}>{t('setRebootDo')}</button>
  </li>
</ul>

<address>
  <b>{SHOP}</b>
  {SHOP_ADDR}<br />
  <a href={`tel:${SHOP_TEL}`}>{SHOP_TEL}</a>
  <p class="muted small">{t('versionLabel')} {firmware || '…'}. {t('licenseNote')}</p>
</address>

<style>
  h1 {
    margin-bottom: 18px;
  }
  .line {
    color: inherit;
    text-decoration: none;
    padding: 12px 0;
  }
  a.line:hover b {
    color: var(--accent);
  }
  .line b {
    font-weight: 600;
  }
  .line .grow > * {
    display: block;
  }
  input[type='checkbox'] {
    width: 24px;
    height: 24px;
    accent-color: var(--accent);
  }
  address {
    margin-top: 32px;
    font-style: normal;
  }
  address b {
    display: block;
  }
  address p {
    margin-top: 12px;
  }
</style>
