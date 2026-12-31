// Hướng dẫn xử lý khi nạp lỗi. Mỗi loại: tiêu đề ngắn và các bước làm lần lượt.
const CABLE = 'Dùng cáp USB có truyền dữ liệu, cắm vào cổng ghi UART hoặc COM trên mạch.';
// Trang driver Windows của chính hãng làm chip USB trên mạch. CH343: VID 1A86, PID 55D3.
export const DRIVERS = [
  ['CH343', 'https://www.wch-ic.com/downloads/CH343SER_EXE.html'],
  ['CP210x', 'https://www.silabs.com/developers/usb-to-uart-bridge-vcp-drivers?tab=downloads'],
];
// "CH343 hoặc CP210x", mỗi tên là một link
export const driverLinks = () => DRIVERS.flatMap(([name, href], i) => [
  ...(i ? [' hoặc '] : []),
  Object.assign(document.createElement('a'), { href, textContent: `driver ${name}`, target: '_blank', rel: 'noopener' }),
]);
export const GUIDES = {
  busy: {
    title: 'Không mở được cổng COM',
    why: 'Máy tính đã thấy mạch nhưng cổng thường đang bị chương trình khác giữ.',
    steps: [
      'Đóng các tab trang nạp khác, cả Chrome lẫn Edge, và phần mềm dùng cổng COM như Arduino IDE, PlatformIO, PuTTY.',
      'Rút cáp USB, chờ 5 giây rồi cắm lại. Bấm lại và chọn đúng cổng vừa hiện.',
      'Vẫn lỗi thì tắt hẳn trình duyệt rồi mở lại, hoặc khởi động lại máy tính.',
      'Vẫn không được thì đổi cáp, hoặc cắm sang cổng USB còn lại của mạch nếu mạch có hai cổng.',
    ],
  },
  port: {
    title: 'Chưa chọn cổng nào',
    why: 'Nếu hộp thoại không có cổng của mạch, làm lần lượt:',
    steps: [
      CABLE + ' Cáp chỉ để sạc sẽ không hiện cổng.',
      'Thử cổng USB khác trên máy tính, cắm thẳng, không qua bộ chia.',
      () => ['Windows vẫn chưa hiện cổng thì tải ', ...driverLinks(), ' theo chip USB trên mạch, cài xong rút cáp ra cắm lại.'],
    ],
  },
  boot: {
    title: 'Mạch không trả lời',
    why: 'Mở được cổng nhưng mạch chưa vào chế độ nạp.',
    steps: [
      'Giữ nút BOOT, nhấn nhả RST, thả BOOT rồi bấm lại.',
      'Kiểm tra đã chọn đúng cổng của mạch, không phải cổng COM của thiết bị khác.',
      CABLE,
    ],
  },
  lost: {
    title: 'Kết nối bị gián đoạn',
    why: 'Mạch không hỏng, chỉ cần làm lại từ đầu.',
    steps: [
      'Cắm chặt hai đầu cáp, dùng cáp ngắn, cắm thẳng vào máy tính, không qua bộ chia USB.',
      'Rút cáp, chờ 5 giây, cắm lại rồi bấm lại.',
      'Vẫn bị thì đổi cáp hoặc cổng USB khác. Mạch đang gắn máy in thì tháo máy in ra.',
    ],
  },
  stuck: {
    title: 'Trang này còn giữ cổng từ lần trước',
    why: '',
    steps: ['Tải lại trang này (phím F5).', 'Rút cáp USB, chờ 5 giây, cắm lại rồi làm lại từ đầu.'],
  },
  net: {
    title: 'Chưa tải được firmware',
    why: 'Mạch chưa bị thay đổi gì.',
    steps: ['Kiểm tra máy tính có Internet.', 'Chờ vài phút rồi bấm lại.', 'Mạng công ty chặn GitHub thì đổi sang mạng khác, ví dụ phát Wi-Fi từ điện thoại.'],
  },
};
const OTHER = {
  title: 'Nạp chưa thành công',
  why: '',
  steps: ['Rút cáp USB, chờ 5 giây, cắm lại rồi bấm lại.', 'Đổi cáp hoặc cổng USB khác trên máy tính.', 'Vẫn lỗi thì chụp mục Chi tiết lỗi cho kỹ thuật và gọi 0947353622.'],
};
// Lỗi do trang tự báo, câu báo đã đủ rõ (sai loại mạch, thiếu flash)
export class PlainError extends Error {}

// stage: 'load' đang tải firmware, 'open' đang kết nối, 'write' đang ghi, 'find' đang tìm mạch
export function diagnose(e, stage) {
  const m = String(e?.message || e);
  if (e instanceof PlainError) return { title: m, why: '', steps: [] };
  if (e?.name === 'NotFoundError') return GUIDES.port;
  if (stage === 'load') return GUIDES.net;
  if (e?.name === 'InvalidStateError' || /already open/i.test(m)) return GUIDES.stuck;
  if (/failed to open|execute 'open'|in use|access denied/i.test(m)) return GUIDES.busy;
  if (/lost|disconnected|break|setSignals|control signals/i.test(m)) return GUIDES.lost;
  if (/connect|sync|timeout|timed out|no serial data|invalid head|serial noise/i.test(m)) return stage === 'write' ? GUIDES.lost : GUIDES.boot;
  if (stage === 'find') return { ...OTHER, title: 'Chưa tìm được mạch' };
  return stage === 'write' ? GUIDES.lost : OTHER;
}

// Điền hướng dẫn vào một khung: câu giải thích rồi các bước đánh số.
export function show(box, g) {
  box.hidden = !g?.steps.length;
  box.replaceChildren();
  if (box.hidden) return;
  if (g.why) box.append(Object.assign(document.createElement('p'), { textContent: g.why }));
  const ol = Object.assign(document.createElement('ol'), { className: 'todo' });
  for (const s of g.steps) {
    const li = document.createElement('li');
    li.append(...(typeof s === 'function' ? s() : [s]));
    ol.append(li);
  }
  box.append(ol);
}
