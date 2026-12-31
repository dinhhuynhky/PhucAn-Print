<script lang="ts">
  // For the technician: everything a customer does not need day to day.
  import { onMount } from 'svelte';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import { board, watchBoard } from '../lib/board.svelte';
  import { caps } from '../lib/caps.svelte';
  import { device } from '../lib/device.svelte';
  import { copyAddress } from '../lib/actions';
  import { toast } from '../lib/ui.svelte';
  import { L, t } from '../lib/i18n.svelte';

  const p = $derived(device.printer);
  const host = $derived(board.status?.ip || location.hostname);
  const name = $derived(board.status?.hostname ? `${board.status.hostname}.local` : '');
  const addresses = $derived([
    { name: L('Trang web của mạch', 'Web page'), url: `http://${host}/` },
    ...(name ? [{ name: L('Tên trong mạng', 'Network name'), url: `http://${name}/` }] : []),
    { name: 'IPP', url: `http://${host}:631/ipp/print` },
    ...(caps.raw9100 ? [{ name: 'RAW TCP', url: `${host}:9100` }] : []),
  ]);
  onMount(watchBoard);

  let input = $state<HTMLInputElement>();
  let sending = $state(false);
  let answer = $state('');
  let ok = $state(false);
  async function sendDl() {
    const file = input?.files?.[0];
    if (input) input.value = '';
    if (!file) return;
    sending = true;
    answer = '';
    try {
      const r = await fetch('/hp-firmware', { method: 'POST', body: file });
      ok = r.ok;
      answer = await r.text();
    } catch (e) {
      ok = false;
      answer = (e as Error).message;
      toast(t('docsFail'), 'error');
    } finally {
      sending = false;
    }
  }
</script>

<h1>{L('Dành cho kỹ thuật', 'For technicians')}</h1>

<div class="stack">
  <ul class="rows">
    <li>
      <a class="line" href="#/network"><span class="grow"><b>{t('sysNetTitle')}</b><span class="muted small">{L('Subnet, gateway, DNS, giữ IP cố định', 'Subnet, gateway, DNS, fixed IP')}</span></span><ChevronRight size={18} /></a>
    </li>
    <li>
      <a class="line" href="#/diagnostics"><span class="grow"><b>{t('sysLogsTitle')}</b><span class="muted small">{t('sysLogsDesc')}</span></span><ChevronRight size={18} /></a>
    </li>
  </ul>

  <section>
    <h2>{L('Địa chỉ', 'Addresses')}</h2>
    <ul class="rows">
      {#each addresses as a (a.name)}
        <li class="line">
          <span class="grow"><b>{a.name}</b><span class="muted small addr">{a.url}</span></span>
          <button class="btn" onclick={() => copyAddress(a.url)}>{t('copyBtn')}</button>
        </li>
      {/each}
    </ul>
    {#if caps.capt}<p class="muted small under">{L('Canon LBP không nhận RAW 9100, hãy dùng IPP.', 'Canon LBP printers do not take RAW 9100. Use IPP.')}</p>{/if}
  </section>

  {#if caps.hpdl}
    <section>
      <h2>{L('Tệp .dl của HP', 'HP .dl file')}</h2>
      <p class="muted">
        {L('Dòng máy này mất firmware mỗi lần tắt. Nạp tệp .dl đúng mã máy một lần, mạch sẽ tự gửi khi cắm máy in.', 'This model loses its firmware when switched off. Store the .dl file for the exact model once; the board sends it whenever the printer is plugged in.')}
      </p>
      <button class="btn under" onclick={() => input?.click()} disabled={sending || !device.online}>{sending ? L('Đang lưu…', 'Saving…') : L('Chọn tệp .dl', 'Choose the .dl file')}</button>
      <input bind:this={input} type="file" accept=".dl" hidden onchange={sendDl} />
      {#if answer}<p class="note under {ok ? '' : 'err'}" role="status">{answer}</p>{/if}
    </section>
  {/if}

  <section>
    <h2>{L('Thông số', 'Details')}</h2>
    <ul class="rows">
      <li class="line"><span class="grow muted">{L('Trình điều khiển', 'Driver')}</span><b class="val">{p?.model || '—'}</b></li>
      <li class="line"><span class="grow muted">{L('Độ phân giải firmware báo', 'Resolution reported')}</span><b class="val">{p?.resolutions?.join(', ') || '—'} dpi</b></li>
      <li class="line"><span class="grow muted">{L('Hàng đợi', 'Queue')}</span><b class="val">{p?.jobLimit ? `${p.jobCount ?? 0} / ${p.jobLimit}` : '—'}</b></li>
      <li class="line"><span class="grow muted">{L('Tên Wi-Fi', 'Wi-Fi network')}</span><b class="val">{(board.wifi?.connected && board.wifi.ssid) || '—'}</b></li>
      <li class="line"><span class="grow muted">{L('Sóng Wi-Fi', 'Wi-Fi signal')}</span><b class="val">{board.wifi?.connected ? `${board.wifi.rssi} dBm` : '—'}</b></li>
      <li class="line"><span class="grow muted">{t('versionLabel')}</span><b class="val">{board.status?.firmware || '—'}</b></li>
    </ul>
  </section>
</div>

<style>
  h1 {
    margin-bottom: 16px;
  }
  h2 {
    margin-bottom: 12px;
  }
  .stack {
    gap: 32px;
  }
  .grow > * {
    display: block;
  }
  a {
    color: inherit;
    text-decoration: none;
  }
  .addr {
    overflow-wrap: anywhere;
    user-select: all;
  }
  .val {
    text-align: right;
    overflow-wrap: anywhere;
  }
  .under {
    margin-top: 12px;
  }
</style>
