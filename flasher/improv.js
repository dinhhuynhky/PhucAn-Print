// Hỏi địa chỉ của mạch qua cổng UART theo Improv Serial v1 (firmware: components/improv_serial, src/wifi.c).
const HEAD = [73, 77, 80, 82, 79, 86, 1]; // "IMPROV", phiên bản 1
const sum = (a) => a.reduce((n, b) => (n + b) & 255, 0);
const ask = [...HEAD, 3, 2, 2, 0]; // lệnh 2: xin trạng thái Wi-Fi và địa chỉ, không đổi gì trên mạch
export const ASK = new Uint8Array([...ask, sum(ask)]);

// Nhận từng mẩu dữ liệu, bỏ qua dòng log xen giữa, trả về các gói { type, data } đúng checksum.
export function reader() {
  let buf = [];
  return (chunk) => {
    buf.push(...chunk);
    const out = [];
    for (;;) {
      let i = 0;
      while (i < buf.length && !HEAD.every((b, k) => i + k >= buf.length || buf[i + k] === b)) i++;
      buf = buf.slice(i);
      if (buf.length < 9 || buf.length < buf[8] + 10) return out;
      const end = buf[8] + 9;
      if (sum(buf.slice(0, end)) === buf[end]) {
        out.push({ type: buf[7], data: buf.slice(9, end) });
        buf = buf.slice(end + 1);
      } else buf = buf.slice(1);
    }
  };
}

// { url } khi mạch đã có Wi-Fi, { state: 2 } khi chưa vào mạng nào, {} khi cổng không trả lời.
// Mở cổng có thể làm mạch khởi động lại, nên hỏi lặp lại đủ lâu để nó kịp vào Wi-Fi.
export async function findBoard(port, wait = 30000) {
  await port.open({ baudRate: 115200 });
  const seen = {};
  const writer = port.writable.getWriter();
  const input = port.readable.getReader();
  let timer, stop;
  const send = () => writer.write(ASK).catch(() => {});
  try {
    const parse = reader();
    const over = new Promise((r) => { stop = setTimeout(r, wait, { done: true }); });
    send();
    timer = setInterval(send, 1500);
    while (!seen.url) {
      const { value, done } = await Promise.race([input.read(), over]);
      if (done) break;
      for (const { type, data } of parse(value)) {
        if (type === 1) seen.state = data[0];
        if (type === 4 && data[0] === 2 && data[2]) {
          const url = new TextDecoder().decode(new Uint8Array(data.slice(3, 3 + data[2])));
          if (/^http:\/\/\d+\.\d+\.\d+\.\d+\/$/.test(url)) seen.url = url;
        }
      }
    }
  } finally {
    clearInterval(timer);
    clearTimeout(stop);
    await input.cancel().catch(() => {});
    input.releaseLock();
    writer.releaseLock();
    await port.close().catch(() => {});
  }
  return seen;
}
