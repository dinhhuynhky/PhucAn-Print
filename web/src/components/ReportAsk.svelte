<script lang="ts">
  // Asked once; until someone answers, the board sends nothing.
  import { L } from '../lib/i18n.svelte';
  import { setReport, shop } from '../lib/shop.svelte';
  import { toast } from '../lib/ui.svelte';

  let busy = $state(false);
  async function answer(yes: boolean) {
    busy = true;
    try {
      await setReport(yes);
      toast(yes ? L('Cảm ơn anh chị', 'Thank you') : L('Mạch sẽ không gửi gì', 'Nothing will be sent'), 'ok');
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      busy = false;
    }
  }
</script>

{#if shop.report?.mode === 'ask'}
  <section class="ask">
    <div class="grow">
      <b>{L('Cho Phúc An biết mạch còn hoạt động?', 'Let Phúc An know this board works?')}</b>
      <p class="muted small">{L('Mỗi giờ gửi mã máy, phiên bản và số trang đã in. Không gửi tài liệu.', 'Every hour: board number, version and pages printed. No documents.')} <a href="#/report">{L('Xem chi tiết', 'Details')}</a></p>
    </div>
    <div class="row">
      <button class="btn" disabled={busy} onclick={() => answer(false)}>{L('Không', 'No')}</button>
      <button class="btn" disabled={busy} onclick={() => answer(true)}>{L('Cho phép', 'Allow')}</button>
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
