<script lang="ts">
  import { AP_PREFIX } from '../lib/brand';
  import { i18n, t } from '../lib/i18n.svelte';

  // The colours of the board's RGB LED (src/status_led_pattern.h), not theme colours.
  const LEDS = [
    ['#e8a400', '', 'Vàng, sáng liên tục', 'Chưa thấy máy in ở cổng USB.', 'Steady yellow', 'No printer on the USB port.'],
    ['#16a34a', '', 'Xanh lá, sáng liên tục', 'Đã nhận máy in, sẵn sàng in.', 'Steady green', 'Printer found, ready to print.'],
    ['#16a34a', 'blink', 'Xanh lá, nháy đều', 'Đang in.', 'Blinking green', 'Printing.'],
    ['#0284c7', 'blink', 'Xanh dương, nháy 5 lần', 'Trả lời nút Nháy đèn trên trang này.', 'Five blue flashes', 'Answer to Blink the light on this page.'],
    ['#dc2626', 'blink', 'Đỏ, nháy nhanh', 'Lỗi khi in trang thử bằng nút BOOT.', 'Fast red', 'The BOOT button test page failed.'],
    ['#dc2626', '', 'Đỏ 5 lần rồi nghỉ 2 giây', 'Mất liên lạc với máy in: tắt bật máy in hoặc cắm lại cáp USB.', 'Five red, two-second pause', 'Lost the printer: power-cycle it or replug the USB cable.'],
  ];
  const KEYS = [
    ['Nhấn 1 lần', 'In trang thử. Máy có quét: quét nhanh.', 'Press once', 'Print a test page. With a scanner: quick scan.'],
    ['Nhấn 2 lần', 'In trang thử trên mọi dòng máy.', 'Press twice', 'Print a test page on any model.'],
    ['Giữ 2 giây', 'Hủy lệnh in hoặc quét đang chạy.', 'Hold 2 seconds', 'Cancel the current print or scan.'],
    ['Giữ 5 giây', `Mở Wi-Fi cài đặt ${AP_PREFIX}-XXXX và cho phép xóa Wi-Fi trong 2 phút.`, 'Hold 5 seconds', `Open the ${AP_PREFIX}-XXXX setup Wi-Fi and allow a Wi-Fi reset for 2 minutes.`],
    ['Giữ 10 giây', 'Trả IP về tự động rồi khởi động lại. Vẫn giữ Wi-Fi đã lưu.', 'Hold 10 seconds', 'Return to automatic IP and restart. Saved Wi-Fi is kept.'],
  ];
  const en = $derived(i18n.lang === 'en');
</script>

<h1>{t('hwTitle')}</h1>
<div class="stack">
  <section>
    <h2>{t('ledHead')}</h2>
    <ul class="rows">
      {#each LEDS as [color, anim, vi, viText, eng, engText]}
        <li class="line">
          <span class="led {anim}" style:background={color}></span>
          <span class="grow"><b>{en ? eng : vi}</b><span class="muted">{en ? engText : viText}</span></span>
        </li>
      {/each}
    </ul>
  </section>
  <section>
    <h2>{t('btnHead')}</h2>
    <ul class="rows">
      {#each KEYS as [vi, viText, eng, engText]}
        <li class="line"><span class="grow"><b>{en ? eng : vi}</b><span class="muted">{en ? engText : viText}</span></span></li>
      {/each}
    </ul>
  </section>
  <section>
    <h2>{t('duplexTipTitle')}</h2>
    <p class="muted">{t('duplexTipBody')}</p>
  </section>
</div>

<style>
  h1 {
    margin-bottom: 24px;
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
  .led {
    flex: none;
    width: 16px;
    height: 16px;
    border-radius: 50%;
  }
  .blink {
    animation: blink 0.5s steps(2, jump-none) infinite;
  }
  @keyframes blink {
    to {
      opacity: 0.15;
    }
  }
</style>
