<script lang="ts">
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Printer from '@lucide/svelte/icons/printer';
  import Wifi from '@lucide/svelte/icons/wifi';
  import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
  import CloudDownload from '@lucide/svelte/icons/cloud-download';
  import Lightbulb from '@lucide/svelte/icons/lightbulb';
  import Wrench from '@lucide/svelte/icons/wrench';
  import Volume2 from '@lucide/svelte/icons/volume-2';
  import RotateCw from '@lucide/svelte/icons/rotate-cw';
  import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
  import Info from '@lucide/svelte/icons/info';
  import Store from '@lucide/svelte/icons/store';
  import Activity from '@lucide/svelte/icons/activity';
  import { shop } from '../lib/shop.svelte';
  import { device } from '../lib/device.svelte';
  import { troubles } from '../lib/printer-status';
  import { L, t } from '../lib/i18n.svelte';
  import { askConfirm, toast } from '../lib/ui.svelte';

  let { current }: { current: string } = $props();

  const problems = $derived(troubles());
  const groups = $derived([
    [
      { id: 'printer-info', icon: Printer, label: L('Máy in', 'Printer'), hint: L('Tên máy in, trang thử, khổ giấy', 'Name, test page, paper') },
      { id: 'setup', icon: Wifi, label: 'Wi-Fi', hint: L('Đổi mạng Wi-Fi cho mạch', 'Move the board to another network') },
      { id: 'print-defaults', icon: SlidersHorizontal, label: L('Cài đặt in', 'Print settings'), hint: L('Khổ giấy, lề, độ đậm', 'Paper, margins, darkness') },
      { id: 'general', icon: Volume2, label: L('Giao diện và âm báo', 'Appearance and sounds'), hint: L('Nền sáng tối, ngôn ngữ', 'Light or dark, language') },
      ...(shop.brand ? [{ id: 'brand', icon: Store, label: L('Nhận diện riêng', 'Own identity'), hint: shop.brand.active ? L('Logo, tên, địa chỉ trên trang in thử', 'Logo, name, address on the test page') : L('Mã máy, nhập mã kích hoạt', 'Board number, activation code') }] : []),
    ],
    [
      { id: 'errors', icon: TriangleAlert, label: L('Báo lỗi', 'Problems'), hint: problems[0] ? [problems[0].text, problems[0].code].filter(Boolean).join(' · ') : L('Không có lỗi. Xem mã lỗi, cách xử lý', 'None now. Codes and what to do') },
      { id: 'guide', icon: Lightbulb, label: L('Đèn báo và nút BOOT', 'Light and BOOT button'), hint: L('Ý nghĩa màu đèn, cách bấm nút', 'What the colours and presses mean') },
      { id: 'update', icon: CloudDownload, label: L('Hệ thống và cập nhật', 'System and updates'), hint: L('Phiên bản, tự cập nhật', 'Version, automatic updates') },
      ...(shop.report ? [{ id: 'report', icon: Activity, label: L('Gửi số liệu', 'Usage report'), hint: shop.report.mode !== 'off' ? L('Đang bật: phiên bản, số trang', 'On: version, pages') : L('Đang tắt', 'Off') }] : []),
    ],
    [
      { id: 'about', icon: Info, label: L('Thông tin và hỗ trợ', 'About and support'), hint: L('Gọi cửa hàng, giấy phép', 'Call the shop, licence') },
      { id: 'tech', icon: Wrench, label: L('Dành cho kỹ thuật', 'For technicians'), hint: L('IP, địa chỉ in, nhật ký', 'IP, print addresses, log') },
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
    <ul class="rows">
      {#each g as l (l.id)}
        {@const Icon = l.icon}
        <li>
          <a href={'#/' + l.id} aria-current={current === l.id ? 'page' : undefined}>
            <span class="chip"><Icon size={20} strokeWidth={1.9} /></span>
            <span class="grow"><b>{l.label}</b><span class="muted small">{l.hint}</span></span>
            <ChevronRight size={18} />
          </a>
        </li>
      {/each}
      {#if i === 1}
        <li>
          <button onclick={reboot} disabled={!device.online || rebooting}>
            <span class="chip"><RotateCw size={20} strokeWidth={1.9} /></span>
            <span class="grow"><b>{t('btnReboot')}</b><span class="muted small">{t('setRebootHint')}</span></span>
          </button>
        </li>
      {/if}
    </ul>
  {/each}
</nav>

<style>
  h1 {
    margin-bottom: 16px;
  }
  ul + ul {
    margin-top: 16px;
  }
  a,
  button {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-height: 64px;
    padding: 8px 12px;
    border: 0;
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
  button:hover:enabled,
  a[aria-current] {
    background: var(--surface-2);
  }
  a[aria-current] {
    box-shadow: inset 3px 0 var(--brand);
  }
  :focus-visible {
    outline-offset: -2px;
  }
  nav :global(svg) {
    flex: none;
    color: var(--muted);
  }
  .chip {
    display: grid;
    flex: none;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: 10px;
    background: var(--surface-3);
  }
  .chip :global(svg) {
    color: var(--text);
  }
  .grow > * {
    display: block;
  }
  b {
    line-height: 1.35;
  }
</style>
