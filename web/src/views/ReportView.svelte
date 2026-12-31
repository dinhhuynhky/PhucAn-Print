<script lang="ts">
  import { onMount } from 'svelte';
  import { L, t } from '../lib/i18n.svelte';
  import { readReport, setReport, shop } from '../lib/shop.svelte';
  import { toast } from '../lib/ui.svelte';

  const r = $derived(shop.report);
  let busy = $state(false);
  let tried = $state(false);
  onMount(() => {
    void readReport().then(() => (tried = true));
    const timer = setInterval(() => !document.hidden && void readReport(), 10_000);
    return () => clearInterval(timer);
  });
  async function toggle(e: Event) {
    const box = e.currentTarget as HTMLInputElement;
    busy = true;
    try {
      await setReport(box.checked);
    } catch (err) {
      toast((err as Error).message, 'error');
      box.checked = r?.mode !== 'off';
    } finally {
      busy = false;
    }
  }
  const when = $derived.by(() => {
    if (!r || r.mode === 'off') return L('Đang tắt, không gửi gì', 'Off, nothing is sent');
    if (r.failed) return L('Lần gửi gần nhất chưa tới được server, mạch sẽ tự thử lại', 'The last report did not arrive, the board will try again');
    if (r.sentAgo === undefined) return L('Chưa gửi lần nào từ khi bật nguồn', 'Not sent since the board started');
    const m = Math.floor(r.sentAgo / 60);
    return m < 1 ? L('Vừa gửi xong', 'Sent just now') : L(`Đã gửi ${m} phút trước`, `Sent ${m} minutes ago`);
  });
</script>

<h1>{L('Gửi số liệu', 'Usage report')}</h1>
<p class="muted">{L('Giúp Phúc An biết mạch còn hoạt động và đã in bao nhiêu trang, để hỗ trợ, bảo hành và chọn bản cập nhật cho mạch.', 'Lets Phúc An see that the board works and how much it has printed, for support, warranty and choosing updates for this board.')}</p>

{#if !r}
  <p class="note">{tried ? L('Bản firmware này không gửi số liệu.', 'This firmware sends no report.') : t('stConnecting')}</p>
{:else}
  <div class="stack">
    <ul class="rows">
      <li><label class="line">
        <span class="grow"><b>{L('Gửi số liệu về Phúc An', 'Report to Phúc An')}</b><span class="muted small">{when}</span></span>
        <input class="switch" type="checkbox" checked={r.mode !== 'off'} disabled={busy} onchange={toggle} />
      </label></li>
    </ul>
    <section>
      <h2>{L('Mỗi giờ mạch gửi đúng những mục này', 'Exactly this is sent every hour')}</h2>
      <ul class="rows">
        <li class="line"><span class="grow muted">{L('Mã máy (MAC)', 'Board number (MAC)')}</span><b class="mono">{r.sends?.id}</b></li>
        <li class="line"><span class="grow muted">{L('Phiên bản', 'Version')}</span><b class="mono">{r.sends?.version} ({r.sends?.profile})</b></li>
        <li class="line"><span class="grow muted">{L('Số trang mạch đã in', 'Pages printed')}</span><b class="mono">{r.sends?.pages}</b></li>
        <li class="line"><span class="grow muted">{L('IP trong mạng', 'IP on the network')}</span><b class="mono">{r.sends?.ip ?? '—'}</b></li>
        <li class="line"><span class="grow muted">{L('Dấu nhận ra mạch cài lại từ đầu', 'Mark that tells a fresh install')}</span><b>{L('Chuỗi ngẫu nhiên', 'Random text')}</b></li>
        <li class="line"><span class="grow muted">{L('Gửi tới', 'Sent to')}</span><b class="mono">{r.server?.replace(/^https?:\/\//, '')}</b></li>
      </ul>
    </section>
    <p class="muted small">
      {L(
        'Server ghi thêm IP mạng ngoài, để trang tìm mạch chỉ hiện mạch này cho người dùng chung đường Internet. Không gửi tên tệp, nội dung in hay tên Wi-Fi. Tắt đi thì mạch vẫn in và cập nhật như thường. Muốn xóa số liệu đã gửi, gọi Phúc An và đọc mã máy.',
        'The server also notes the public IP address, so that the finder page shows this board only to people on the same Internet connection. No file names, contents or Wi-Fi name. Printing and updates work the same without it. To have past reports deleted, call Phúc An with the board number.',
      )}
    </p>
  </div>
{/if}

<style>
  h1 + p {
    margin: 4px 0 24px;
  }
  .stack {
    gap: 24px;
  }
  h2 {
    margin-bottom: 12px;
  }
  label .grow > * {
    display: block;
  }
  section .line b {
    text-align: right;
    overflow-wrap: anywhere;
  }
</style>
