<script lang="ts">
  import { onMount } from 'svelte';
  import logo from '../brand/phucan-logo-ngang-mau.svg';
  import { board, watchBoard } from '../lib/board.svelte';
  import { SHOP, SHOP_ADDR, SHOP_TEL } from '../lib/brand';
  import Terms from '../components/Terms.svelte';
  import { shop } from '../lib/shop.svelte';
  import { L, t } from '../lib/i18n.svelte';

  onMount(watchBoard);
</script>

<h1>{L('Thông tin và hỗ trợ', 'About and support')}</h1>
<img src={logo} alt="Cửa hàng máy tính Phúc An" width="260" height="69" />
<address>
  <b>{SHOP}</b><br />
  {SHOP_ADDR}
</address>
<a class="btn primary big" href={`tel:${SHOP_TEL}`}>{L('Gọi', 'Call')} {SHOP_TEL.replace(/(\d{4})(\d{3})(\d{3})/, '$1.$2.$3')}</a>
<p class="muted">
  {t('versionLabel')} {board.status?.firmware || '—'}. {t('licenseNote')}
</p>
<p class="muted small">
  {L(
    'Phần lõi in dựa trên các dự án của Vũ Tuyển, Xuan-Son Nguyen, captdriver, foo2zjs và brlaser.',
    'The printing core builds on projects by Vũ Tuyển and Xuan-Son Nguyen, captdriver, foo2zjs and brlaser.',
  )}
  <a href="/giay-phep.txt" target="_blank">{L('Tác giả và giấy phép', 'Authors and licenses')}</a>
</p>
<p class="muted small">
  {L(
    'Bạn có quyền nhận mã nguồn đúng phiên bản đang dùng. Gọi số trên để nhận.',
    'You have the right to the source code of the version you use. Call the number above to get it.',
  )}
</p>
<details>
  <summary>{L('Thỏa thuận sử dụng', 'Terms of use')}</summary>
  <Terms reports={!!shop.report} />
</details>

<style>
  details {
    margin-top: 12px;
  }
  summary {
    min-height: 44px;
    align-content: center;
    cursor: pointer;
  }
  img {
    display: block;
    box-sizing: content-box;
    max-width: calc(100% - 32px);
    height: auto;
    margin: 16px 0 24px;
    padding: 16px;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: #fff;
  }
  address {
    margin-bottom: 16px;
    font-style: normal;
  }
  p {
    margin-top: 24px;
  }
  p + p {
    margin-top: 12px;
  }
</style>
