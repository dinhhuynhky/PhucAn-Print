import { ESPLoader, Transport } from 'esptool-js';
import { ESP32S3ROM } from './node_modules/esptool-js/lib/targets/esp32s3.js';
import { EDITIONS, MODELS } from './models.js';
import { findBoard } from './improv.js';
import { canScan, scanLan } from './lan.js';

// esptool-js 0.8.0: ESP32-S3 thừa hưởng getChipRevision của ESP32 đời đầu và đọc địa chỉ
// không có trên S3, làm ROM treo. Đọc đúng eFuse của S3, trả về major * 100 + minor.
ESP32S3ROM.prototype.getChipRevision = async function (loader) {
  return (await this.getMajorChipVersion(loader)) * 100 + (await this.getMinorChipVersion(loader));
};

const RAW = 'https://raw.githubusercontent.com/dinhhuynhky/PhucAn-Print/main/firmware/';
const PARTS = [['bootloader.bin', 0x0], ['partitions.bin', 0x8000], ['ota_data_initial.bin', 0xf000], ['firmware.bin', 0x20000]];
const NVS = [0x9000, 0x6000]; // Wi-Fi, IP, tên máy in
const $ = (id) => document.getElementById(id);
const embedded = globalThis.PHUCAN_FIRMWARE; // { bản: { version, files: { tên: gzip base64 } } }, chỉ có ở bản một file

let edition = '';
let busy = false;
const log = [];

// ---- 1. chọn máy in
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
function note(text, tone = '') {
  $('note').textContent = text;
  $('note').className = 'note ' + tone;
  $('note').hidden = !text;
}
function choose(id, text = '') {
  edition = id;
  for (const b of $('editions').children) b.setAttribute('aria-pressed', String(b.dataset.id === id));
  note(text, text ? 'warn' : '');
  $('chosen').textContent = id ? EDITIONS[id].name : '';
  refresh();
}
for (const [id, e] of Object.entries(EDITIONS)) {
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset.id = id;
  b.setAttribute('aria-pressed', 'false');
  b.append(Object.assign(document.createElement('b'), { textContent: e.name }), Object.assign(document.createElement('span'), { textContent: e.hint }));
  b.onclick = () => { if (!busy) { $('q').value = ''; $('found').replaceChildren(); choose(id); } };
  $('editions').append(b);
}
$('q').oninput = () => {
  const q = norm($('q').value);
  const hits = q.length < 2 ? [] : MODELS.filter(([m]) => norm(m).includes(q)).slice(0, 6);
  $('found').replaceChildren(...hits.map(([m, id, text]) => {
    const li = document.createElement('li');
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: m });
    if (!id) b.className = 'no';
    b.onclick = () => { if (busy) return; $('q').value = ''; $('found').replaceChildren(); choose(id || '', (id ? '' : m + '. ') + text); if (!id) $('note').className = 'note err'; };
    li.append(b);
    return li;
  }));
  if (q.length >= 2 && !hits.length) $('found').append(Object.assign(document.createElement('li'), { className: 'none', textContent: 'Không có mã này trong danh sách. Chọn loại máy gần nhất bên dưới, hoặc gọi 0947353622.' }));
};

// ---- firmware
async function load(id) {
  const out = [];
  if (embedded) {
    for (const [name, address] of PARTS) {
      const gz = Uint8Array.from(atob(embedded[id].files[name]), (c) => c.charCodeAt(0));
      const raw = new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip')));
      out.push({ data: new Uint8Array(await raw.arrayBuffer()), address });
    }
    return { version: embedded[id].version, files: out };
  }
  const base = RAW + EDITIONS[id].dir + '/';
  const get = async (name) => {
    const r = await fetch(base + name, { cache: 'no-store' });
    if (!r.ok) throw new Error(`Không tải được ${name} (HTTP ${r.status}).`);
    return r;
  };
  const info = await (await get('version.json')).json();
  for (const [name, address] of PARTS) out.push({ data: new Uint8Array(await (await get(name)).arrayBuffer()), address });
  const app = out.at(-1).data;
  const sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', app))].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (sha !== info.sha256) throw new Error('File firmware tải về không đúng. Hãy bấm nạp lại.');
  return { version: info.version, files: out };
}

// ---- 2. nạp
const phase = (text, tone = '') => { $('phase').textContent = text; $('phase').className = tone; };
const progress = (f) => { $('sheet').style.setProperty('--out', f); $('bar').value = f; };
function refresh() {
  $('flash').disabled = !edition || busy || !navigator.serial;
  $('find').disabled = busy || !navigator.serial;
  $('scan').disabled = $('net').disabled = busy || !canScan();
  document.body.classList.toggle('busy', busy);
}
function explain(e) {
  const m = String(e?.message || e);
  if (e?.name === 'NotFoundError') return 'Chưa chọn cổng nào. Cắm mạch rồi bấm nạp lại.';
  if (/open|in use|locked/i.test(m) && e?.name !== 'TypeError') return 'Cổng đang bị chương trình khác giữ. Đóng Arduino, PlatformIO, phần mềm nạp khác rồi thử lại.';
  if (/connect|sync|timeout|timed out|no serial data/i.test(m)) return 'Mạch không vào chế độ nạp. Giữ nút BOOT, nhấn nhả RST, thả BOOT rồi bấm nạp lại.';
  if (/lost|disconnected|break/i.test(m)) return 'Mất kết nối giữa chừng. Kiểm tra cáp USB rồi nạp lại từ đầu.';
  return m;
}
async function flash() {
  let transport, flashed;
  busy = true;
  log.length = 0;
  $('done').hidden = true;
  $('details').hidden = true;
  progress(0);
  try {
    // hỏi cổng trước: trình duyệt chỉ cho hỏi ngay sau cú bấm
    const port = await navigator.serial.requestPort();
    refresh();
    phase('Đang chuẩn bị firmware…');
    const fw = await load(edition);
    phase('Đang kết nối với mạch…');
    transport = new Transport(port, false);
    const say = (s) => { log.push(s); };
    const loader = new ESPLoader({ transport, baudrate: 460800, terminal: { clean() {}, writeLine: say, write: say } });
    const chip = await loader.main();
    if (!/ESP32-S3/i.test(chip)) throw new Error(`Mạch này là ${chip}. Firmware chỉ chạy trên ESP32-S3 N16R8.`);
    const size = await loader.detectFlashSize(); // "16MB", hoặc undefined khi không đọc được
    if (size && !/^(16|32|64|128)MB$/.test(size)) throw new Error(`Mạch chỉ có ${size} flash. Cần loại N16R8 (16 MB flash, 8 MB PSRAM).`);
    const files = [...fw.files];
    if ($('wipe').checked) files.splice(2, 0, { data: new Uint8Array(NVS[1]).fill(0xff), address: NVS[0] });
    const total = files.reduce((n, f) => n + f.data.length, 0);
    const before = files.map((_, i) => files.slice(0, i).reduce((n, f) => n + f.data.length, 0));
    phase('Đang nạp, đừng rút cáp…');
    await loader.writeFlash({
      fileArray: files, flashMode: 'keep', flashFreq: 'keep', flashSize: 'keep', eraseAll: false, compress: true,
      reportProgress(i, written, size) {
        const f = (before[i] + (written / size) * files[i].data.length) / total;
        progress(f);
        phase(`Đang nạp ${Math.round(f * 100)}%, đừng rút cáp…`);
      },
    });
    await loader.after('hard_reset');
    progress(1);
    phase(`Đã nạp xong bản ${fw.version}`, 'ok');
    $('done').hidden = false;
    flashed = port;
    showSteps(true);
    $('home').textContent = '';
    $('done').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } catch (e) {
    console.error(e);
    log.push(String(e?.stack || e));
    phase(explain(e), 'err');
    $('log').textContent = log.join('\n');
    $('details').hidden = false;
  } finally {
    try { await transport?.disconnect(); } catch { /* cổng đã đóng */ }
    if (flashed && !$('wipe').checked) await greet(flashed);
    busy = false;
    refresh();
  }
}
$('flash').onclick = flash;
const link = (url) => Object.assign(document.createElement('a'), { href: url, textContent: url, target: '_blank', rel: 'noopener' });
function showSteps(on) {
  $('steps').hidden = !on;
  $('next').textContent = on ? '3. Cài Wi-Fi cho mạch' : '3. Mạch đã vào Wi-Fi cũ';
}
// Nạp mà không xóa Wi-Fi thì mạch tự vào mạng cũ: hỏi luôn địa chỉ qua cáp đang cắm.
async function greet(port) {
  $('home').textContent = 'Đang xem mạch có vào Wi-Fi cũ không, đừng rút cáp…';
  try {
    const { url } = await findBoard(port);
    $('home').replaceChildren(...(url ? ['Mở trang của mạch: ', link(url)] : []));
    showSteps(!url);
  } catch (e) {
    console.error(e);
    $('home').textContent = '';
  }
}

// ---- tìm mạch đã có Wi-Fi
const where = (text, tone = '') => { $('where').textContent = text; $('where').className = tone; };
const addBoard = (url) => {
  const li = document.createElement('li');
  li.append(link(url));
  $('boards').append(li);
};
async function search(work) {
  busy = true;
  $('boards').replaceChildren();
  where('');
  try { await work(); } catch (e) {
    console.error(e);
    where(e?.name === 'NotFoundError' ? 'Chưa chọn cổng nào. Cắm mạch rồi bấm lại.' : explain(e), 'err');
  } finally {
    busy = false;
    refresh();
  }
}
const scan = (net) => search(async () => {
  refresh();
  const { denied, asked, count, nets } = await scanLan({ net, say: where, found: (host) => addBoard(`http://${host}/`) });
  $('other').hidden = !!denied;
  if (count) where('Đã thấy mạch, bấm để mở:');
  else if (denied) where('Trình duyệt đang chặn truy cập mạng cục bộ. Bấm biểu tượng bên trái thanh địa chỉ, cho phép Mạng cục bộ rồi tìm lại.', 'err');
  else if (asked) where('Chưa tìm được. Bấm tìm lại và chọn Cho phép khi trình duyệt hỏi quyền mạng cục bộ, hoặc gõ ba số đầu của địa chỉ router bên dưới.', 'err');
  else where(nets.length ? `Không thấy mạch trong ${nets.map((n) => n + '.x').join(', ')}. Kiểm tra mạch có điện và máy này ở cùng mạng, rồi tìm lại.` : 'Chưa nhận ra mạng đang dùng. Gõ ba số đầu của địa chỉ router bên dưới.', 'err');
});
$('scan').onclick = () => scan('');
$('other').onsubmit = (e) => {
  e.preventDefault();
  const m = $('net').value.trim().match(/^(10|172|192)\.(\d{1,3})\.(\d{1,3})(\.\d*)?$/);
  const local = m && m[2] < 256 && m[3] < 256 && (m[1] === '10' || (m[1] === '192' && +m[2] === 168) || (m[1] === '172' && m[2] > 15 && m[2] < 32));
  if (local) scan(`${m[1]}.${+m[2]}.${+m[3]}`);
  else where('Gõ ba số đầu của mạng nội bộ, ví dụ 192.168.1', 'err');
};
$('find').onclick = () => search(async () => {
  const port = await navigator.serial.requestPort();
  refresh();
  where('Đang hỏi mạch, có thể mất tới 30 giây…');
  const { url, state } = await findBoard(port);
  if (url) { where('Đã thấy mạch, bấm để mở:'); addBoard(url); }
  else if (state) where('Mạch đang chạy nhưng chưa vào được Wi-Fi nào. Chờ khoảng 1 phút, mạch sẽ phát PhucAn-Print-XXXX để cài lại.', 'err');
  else where('Cổng này không trả lời. Cắm vào cổng ghi UART hoặc COM trên mạch, nhấn RST rồi bấm lại. Mạch phải đang chạy firmware Phúc An.', 'err');
});
if (!canScan()) where('Trình duyệt này không tìm được trong mạng. Mở trang bằng Chrome hoặc Edge bản mới.');
addEventListener('beforeunload', (e) => { if (busy) e.preventDefault(); });

if (!navigator.serial) {
  $('unsupported').hidden = false;
  $('unsupported').textContent = /iPhone|iPad|Android/i.test(navigator.userAgent)
    ? 'Điện thoại không nạp được. Mở trang này bằng Chrome hoặc Edge trên máy tính.'
    : 'Trình duyệt này không nạp được qua USB. Mở trang bằng Chrome hoặc Edge trên máy tính.';
}
const v = embedded ? Object.values(embedded)[0].version : '';
if (v) $('version').textContent = `Firmware ${v}, nằm sẵn trong file này nên nạp không cần mạng.`;
refresh();
