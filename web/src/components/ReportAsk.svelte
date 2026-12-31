<script lang="ts">
  // The board reports from the start: said once, with the way to turn it off.
  import { L } from '../lib/i18n.svelte';
  import { setReport, shop } from '../lib/shop.svelte';
  import { toast } from '../lib/ui.svelte';

  let busy = $state(false);
  async function answer(yes: boolean) {
    busy = true;
    try {
      await setReport(yes);
      toast(yes ? L('Cảm ơn anh chị', 'Thank you') : L('Đã tắt, mạch không gửi gì nữa', 'Off, nothing more is sent'), 'ok');
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      busy = false;
    }
  }
</script>

{#if shop.report?.mode === 'told'}
  <section class="ask">
    <div class="grow">
      <b>{L('Mạch gửi số liệu về Phúc An', 'This board reports to Phúc An')}</b>
      <p class="muted small">{L('Mỗi giờ gửi mã máy, phiên bản, số trang đã in và địa chỉ IP, để hỗ trợ, bảo hành và tìm mạch trong mạng. Không gửi tài liệu.', 'Every hour: board number, version, pages printed and IP address, for support, warranty and finding the board. No documents.')} <a href="#/report">{L('Xem chi tiết', 'Details')}</a></p>
    </div>
    <div class="row">
      <button class="btn" disabled={busy} onclick={() => answer(false)}>{L('Tắt', 'Turn off')}</button>
      <button class="btn" disabled={busy} onclick={() => answer(true)}>{L('Đã hiểu', 'OK')}</button>
    </div>
  </section>
{/if}

<style>
  .ask {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px 24px;
    margin-bottom: 16px;
    padding: 16px;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
  }
  .grow {
    flex-basis: 260px;
  }
</style>
