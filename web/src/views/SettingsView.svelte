<script lang="ts">
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Printer from '@lucide/svelte/icons/printer';
  import Wifi from '@lucide/svelte/icons/wifi';
  import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
  import CloudDownload from '@lucide/svelte/icons/cloud-download';
  import Lightbulb from '@lucide/svelte/icons/lightbulb';
  import ScrollText from '@lucide/svelte/icons/scroll-text';
  import Volume2 from '@lucide/svelte/icons/volume-2';
  import RotateCw from '@lucide/svelte/icons/rotate-cw';
  import Info from '@lucide/svelte/icons/info';
  import { device } from '../lib/device.svelte';
  import { L, t } from '../lib/i18n.svelte';
  import { askConfirm, toast } from '../lib/ui.svelte';

  let { current }: { current: string } = $props();

  const groups = $derived([
    [
      { id: 'printer-info', icon: Printer, label: L('Máy in và kết nối', 'Printer and connection'), hint: L('Tên máy in, trang thử, địa chỉ', 'Name, test page, addresses') },
      { id: 'setup', icon: Wifi, label: L('Wi-Fi và địa chỉ IP', 'Wi-Fi and IP address'), hint: L('Đổi mạng, giữ IP cố định', 'Change network, keep the IP fixed') },
      { id: 'print-defaults', icon: SlidersHorizontal, label: L('Cài đặt in', 'Print settings'), hint: L('Khổ giấy, lề, độ đậm', 'Paper, margins, darkness') },
    ],
    [
      { id: 'update', icon: CloudDownload, label: L('Hệ thống và cập nhật', 'System and updates'), hint: L('Phiên bản, tự cập nhật', 'Version, automatic updates') },
      { id: 'guide', icon: Lightbulb, label: L('Đèn báo và nút BOOT', 'Light and BOOT button'), hint: L('Ý nghĩa màu đèn, cách bấm nút', 'What the colours and presses mean') },
      { id: 'diagnostics', icon: ScrollText, label: t('sysLogsTitle'), hint: t('sysLogsDesc') },
    ],
    [
      { id: 'general', icon: Volume2, label: L('Âm báo và ngôn ngữ', 'Sounds and language'), hint: L('Tiếng Việt, English', 'Tiếng Việt, English') },
      { id: 'about', icon: Info, label: L('Thông tin và hỗ trợ', 'About and support'), hint: L('Gọi cửa hàng, giấy phép', 'Call the shop, licence') },
    ],
  ]);

  let rebooting = $state(false);
  async function reboot() {
    if (!(await askConfirm({ title: t('btnReboot') + '?', body: t('setRebootHint'), ok: t('setRebootDo') }))) return;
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

<nav aria-label={t('tabSettings')}>
  <h1>{t('tabSettings')}</h1>
  {#each groups as g, i}
    <ul>
      {#each g as l (l.id)}
        {@const Icon = l.icon}
        <li>
          <a href={'#/' + l.id} aria-current={current === l.id ? 'page' : undefined}>
            <Icon size={21} strokeWidth={1.8} />
            <span class="grow"><b>{l.label}</b><span class="muted small">{l.hint}</span></span>
            <ChevronRight size={18} />
          </a>
        </li>
      {/each}
      {#if i === 1}
        <li>
          <button onclick={reboot} disabled={!device.online || rebooting}>
            <RotateCw size={21} strokeWidth={1.8} />
            <span class="grow"><b>{t('btnReboot')}</b><span class="muted small">{t('setRebootHint')}</span></span>
          </button>
        </li>
      {/if}
    </ul>
  {/each}
</nav>

<style>
  h1 {
    margin-bottom: 14px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 8px 0;
  }
  ul + ul {
    border-top: 1px solid var(--border);
  }
  a,
  button {
    display: flex;
    align-items: center;
    gap: 14px;
    width: 100%;
    min-height: 62px;
    padding: 8px 10px;
    border: 0;
    border-radius: var(--radius-sm);
    background: none;
    color: inherit;
    text-align: left;
    text-decoration: none;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.45;
  }
  a:hover,
  button:hover:enabled {
    background: var(--surface-2);
  }
  a[aria-current] {
    background: var(--accent-soft);
  }
  nav :global(svg) {
    flex: none;
    color: var(--muted);
  }
  a[aria-current] :global(svg) {
    color: var(--accent);
  }
  .grow > * {
    display: block;
  }
  b {
    line-height: 1.35;
  }
  /* phones: rows line up with the page's text, not with their hover box */
  @media (max-width: 860px) {
    a,
    button {
      padding-inline: 0;
    }
  }
</style>
