// Tìm mạch trong mạng ngay từ trang HTTPS. Chrome và Edge đời mới cho phép việc này sau khi người dùng
// đồng ý "truy cập mạng cục bộ". Trang chỉ biết địa chỉ nào trả lời chứ không đọc được nội dung, nên nhận ra
// mạch bằng /icon.png 128x128 (components/airprint/icon_png.h). Không gửi gì làm đổi mạch.
import { EDITIONS } from './models.js';

export const canScan = () => isSecureContext && 'targetAddressSpace' in Request.prototype;
// Tên mạng của bản cũ. Từ sau 3.0.0-RC8 tên có thêm bốn ký tự của từng mạch (phucan-print-3fa2.local) nên không
// đoán trước được; các tên này chỉ thử khi quét địa chỉ không ra.
const names = ['phucan-print', 'phucan-print-2', 'phucan-print-3', 'print-server-esp32', ...Object.values(EDITIONS).map((e) => e.host)].map((n) => n + '.local');
// Dải mạng hay gặp ở router Việt Nam, dò cổng .1 và .254 để biết mình đang ở dải nào
const NETS = ['192.168.1', '192.168.0', '192.168.100', '192.168.10', '192.168.2', '192.168.3', '192.168.18', '192.168.31', '192.168.50',
  '192.168.68', '192.168.88', '192.168.110', '192.168.123', '192.168.8', '192.168.5', '192.168.20', '10.0.0', '172.16.0'];

export async function permission() {
  try { return (await navigator.permissions.query({ name: 'local-network' })).state; } catch { return 'prompt'; }
}
async function answers(host, ms) {
  try {
    await fetch(`http://${host}/icon.png`, { mode: 'no-cors', cache: 'no-store', credentials: 'omit', targetAddressSpace: 'local', signal: AbortSignal.timeout(ms) });
    return true;
  } catch { return false; }
}
const isBoard = (host) => new Promise((done) => {
  const img = new Image();
  const end = (ok) => { clearTimeout(t); img.onload = img.onerror = null; done(ok); };
  const t = setTimeout(end, 5000, false);
  img.onload = () => end(img.naturalWidth === 128 && img.naturalHeight === 128);
  img.onerror = () => end(false);
  img.fetchPriority = 'high'; // ảnh ưu tiên thấp bị trình duyệt xếp hàng khi đang quét nhiều địa chỉ
  img.src = `http://${host}/icon.png`;
});
async function probe(hosts, ms, found, width = 64) {
  const queue = [...hosts];
  const hits = [];
  await Promise.all(Array.from({ length: width }, async () => {
    for (let h; (h = queue.shift());) {
      if (!(await answers(h, ms))) continue;
      hits.push(h);
      if (await isBoard(h)) found(h);
    }
  }));
  return hits;
}

// net: ba số đầu do người dùng gõ, bỏ trống thì tự dò. found(host) gọi ngay khi thấy từng mạch.
export async function scanLan({ net = '', say, found }) {
  let count = 0;
  const seen = (h) => { count++; found(h); };
  let nets = [net];
  if (!net) {
    say('Đang tìm mạch. Trình duyệt hỏi quyền truy cập mạng cục bộ thì bấm Cho phép.');
    // Hộp hỏi quyền chỉ hiện khi có máy trả lời, và lượt dò bị treo cho tới khi người dùng chọn.
    const wait = (await permission()) === 'granted' ? 3000 : 60000;
    let ready;
    const allowed = new Promise((r) => { ready = r; });
    const watch = setInterval(async () => { if (wait > 3000 && (await permission()) !== 'prompt') ready(); }, 300);
    const gates = NETS.flatMap((n) => [n + '.1', n + '.254']);
    await Promise.race([probe([...gates, ...names], wait, () => {}), allowed]);
    clearInterval(watch);
    if ((await permission()) === 'denied') return { denied: true, count, nets: [] };
    const hits = await probe(gates, 3000, () => {});
    if (!hits.length && (await permission()) !== 'granted') return { asked: true, count, nets: [] };
    nets = [...new Set(hits.map((h) => h.replace(/\.\d+$/, '')))];
  }
  for (const n of nets) {
    say(`Đang quét mạng ${n}.x…`);
    const all = Array.from({ length: 254 }, (_, i) => `${n}.${i + 1}`);
    await probe(all, 3000, seen);
    if (count) break;
  }
  if (!net && !count) await probe(names, 4000, seen);
  if ((await permission()) === 'denied') return { denied: true, count, nets: [] };
  return { count, nets };
}
