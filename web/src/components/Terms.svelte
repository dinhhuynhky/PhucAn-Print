<script lang="ts">
  // The terms agreed to on the first setup page, and kept in About. What the board
  // sends must match payload() in src/device_report.c and views/ReportView.svelte.
  import { SHOP_ADDR, SHOP_TEL } from '../lib/brand';
  import { L } from '../lib/i18n.svelte';
  let { reports = true }: { reports?: boolean } = $props();
  const tel = SHOP_TEL.replace(/(\d{4})(\d{3})(\d{3})/, '$1.$2.$3');
</script>

<ol>
  {#if reports}
    <li>
      <b>{L('Số liệu gửi về Phúc An', 'What is sent to Phúc An')}</b>
      {L(
        'Mỗi giờ mạch gửi: mã máy (cũng là địa chỉ MAC của mạch), phiên bản, loại máy in, số trang đã in, địa chỉ IP trong mạng và một chuỗi ngẫu nhiên để nhận ra mạch cài lại từ đầu. Server ghi thêm địa chỉ IP mạng ngoài. Dùng để hỗ trợ, bảo hành và chọn bản cập nhật. Không gửi tên tệp, nội dung in hay tên Wi-Fi.',
        'Every hour the board sends its number (also its MAC address), version, printer type, pages printed, its IP address on the network and a random text that tells a fresh install. The server also notes the public IP address. It is used for support, warranty and choosing updates. No file names, contents or Wi-Fi name.',
      )}
    </li>
    <li>
      <b>{L('Trang tìm mạch', 'Finding the board')}</b>
      {L(
        'Ai dùng chung đường Internet với mạch mở trang tìm mạch của Phúc An sẽ thấy địa chỉ IP trong mạng và 4 ký tự cuối tên mạch, để mở trang của mạch. Server chỉ giữ địa chỉ mới nhất, và xóa sau 24 giờ không liên lạc.',
        'Anyone on the same Internet connection who opens Phúc An’s finder page sees the board’s IP address on the network and the last 4 characters of its name, to open its page. The server keeps only the latest address and deletes it after 24 hours without contact.',
      )}
    </li>
    <li>
      <b>{L('Tắt lúc nào cũng được', 'Turn it off any time')}</b>
      {L(
        `Vào Cài đặt, Gửi số liệu. Tắt rồi mạch vẫn in và cập nhật như thường. Muốn xóa số liệu đã gửi, gọi ${tel} và đọc mã máy.`,
        `In Settings, Usage report. Printing and updates work the same without it. To have past reports deleted, call ${tel} with the board number.`,
      )}
    </li>
  {/if}
  <li>
    <b>{L('Cập nhật', 'Updates')}</b>
    {L(
      'Mạch tự tải và cài bản mới do Phúc An phát hành khi máy in rảnh. Tắt ở Cài đặt, Hệ thống và cập nhật.',
      'The board installs new versions from Phúc An when the printer is idle. Turn it off in Settings, System and updates.',
    )}
  </li>
  <li>
    <b>{L('Giấy phép', 'License')}</b>
    {L(
      `Phần mềm tự do theo GPL-3.0, dựa trên các dự án của Vũ Tuyển, Xuan-Son Nguyen, captdriver, foo2zjs và brlaser, cung cấp nguyên trạng theo giấy phép. Anh chị có quyền nhận mã nguồn đúng phiên bản đang dùng: gọi ${tel}, ${SHOP_ADDR}. Thỏa thuận này không bớt quyền nào của giấy phép.`,
      `Free software under GPL-3.0, built on projects by Vũ Tuyển, Xuan-Son Nguyen, captdriver, foo2zjs and brlaser, provided as is under that license. You have the right to the source code of the version you use: call ${tel}, ${SHOP_ADDR}. Nothing here takes away a right the license gives.`,
    )}
    <a href="/giay-phep.txt" target="_blank">{L('Tác giả và giấy phép', 'Authors and licenses')}</a>
  </li>
</ol>

<style>
  ol {
    display: grid;
    gap: 12px;
    margin: 0;
    padding-left: 1.3em;
  }
  b {
    display: block;
  }
</style>
