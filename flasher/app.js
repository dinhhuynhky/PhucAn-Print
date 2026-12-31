import { ESPLoader, Transport } from 'esptool-js';
import { ESP32S3ROM } from './node_modules/esptool-js/lib/targets/esp32s3.js';
import { EDITIONS, MODELS } from './models.js';
import { findBoard } from './improv.js';
import { canScan, scanLan } from './lan.js';
import { diagnose, driverLinks, GUIDES, PlainError, show } from './help.js';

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

// ---- các bước: 1 chọn máy in, 2 kết nối, 3 nạp, 4 xong
function go(n) {
  document.body.dataset.step = n;
  [...$('stepper').children].forEach((li, i) => {
    li.className = i + 1 < n ? 'past' : i + 1 === n ? 'on' : '';
    if (i + 1 === n) li.setAttribute('aria-current', 'step');
    else li.removeAttribute('aria-current');
  });
  scrollTo(0, 0);
}
for (const b of document.querySelectorAll('[data-go]')) b.onclick = () => { if (!busy) go(+b.dataset.go); };
$('to2').onclick = () => go(2);
$('theme').onclick = () => {
  const dark = document.documentElement.dataset.theme !== 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  try { localStorage.setItem('theme', dark ? 'dark' : 'light'); } catch { /* cửa sổ ẩn danh */ }
};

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
  void about(id);
  refresh();
}
// Phiên bản và cỡ firmware thật của bản đang chọn
const seen = new Map();
async function about(id) {
  let text = 'Chọn máy in để xem bản firmware', notes = embedded && id ? embedded[id].notes : '';
  if (embedded && id) text = `Phiên bản ${embedded[id].version}, nằm sẵn trong file này`;
  else if (id) {
    try {
      if (!seen.has(id)) {
        $('version').textContent = 'Đang xem bản mới nhất…';
        const r = await fetch(`${RAW}${EDITIONS[id].dir}/version.json`, { cache: 'no-store' });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        seen.set(id, await r.json());
      }
      const v = seen.get(id);
      text = `Phiên bản ${v.version}${v.released ? ` · Phát hành ${v.released}` : ''} · ${(v.size / 1048576).toFixed(1)} MB`;
      notes = v.notes || '';
    } catch (e) {
      console.error(e);
      text = 'Chưa đọc được bản firmware. Kiểm tra Internet.';
    }
  }
  if (id !== edition) return;
  $('version').textContent = text;
  $('changes').hidden = !notes;
  $('notes').textContent = notes.replace(/^- /gm, '• ');
}
// Hình nét theo loại máy
const ICONS = {
  laser: '<path d="M7 9V4a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v5"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v6a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1zM17.5 11.5h.01"/>',
  office: '<path d="M5 8V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3"/><rect x="3" y="8" width="18" height="12" rx="2"/><path d="M3 12h18M7 16h10M17.5 10h.01"/>',
  inkjet: '<path d="M7 7V3h10v4"/><rect x="2" y="7" width="20" height="4" rx="1.5"/><path d="M4 11v5a2 2 0 0 0 2 2h1M20 11v5a2 2 0 0 1-2 2h-1M7 15h10v6H7z"/>',
  label: '<path d="M8 17H4V9a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v8h-4M8 13h8v8H8zM11 16v2M13.5 16v2"/><circle cx="12" cy="8" r="2"/>',
};
for (const [id, e] of Object.entries(EDITIONS)) {
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset.id = id;
  b.setAttribute('aria-pressed', 'false');
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[e.icon]}</svg>`;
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
const progress = (f) => { $('pct').textContent = Math.round(f * 100) + '%'; $('sheet').style.setProperty('--out', f); $('bar').value = f; };
function refresh() {
  $('to2').disabled = !edition || busy;
  $('again').disabled = $('flash').disabled = !edition || busy || !navigator.serial;
  $('find').disabled = busy || !navigator.serial;
  $('scan').disabled = $('net').disabled = busy || !canScan();
  document.body.classList.toggle('busy', busy);
}
async function flash() {
  let transport, flashed, stage = 'open';
  busy = true;
  log.length = 0;
  $('retry').hidden = $('details').hidden = $('fix').hidden = true;
  $('doing').textContent = 'Đang nạp vào mạch';
  go(3);
  phase('Chọn cổng của mạch trong hộp thoại vừa mở.');
  progress(0);
  try {
    // hỏi cổng trước: trình duyệt chỉ cho hỏi ngay sau cú bấm
    const port = await navigator.serial.requestPort();
    refresh();
    phase('Đang chuẩn bị firmware…');
    stage = 'load';
    const fw = await load(edition);
    stage = 'open';
    phase('Đang kết nối với mạch…');
    transport = new Transport(port, false);
    const say = (s) => { log.push(s); };
    const loader = new ESPLoader({ transport, baudrate: 460800, terminal: { clean() {}, writeLine: say, write: say } });
    const chip = await loader.main();
    if (!/ESP32-S3/i.test(chip)) throw new PlainError(`Mạch này là ${chip}. Firmware chỉ chạy trên ESP32-S3 N16R8.`);
    const size = await loader.detectFlashSize(); // "16MB", hoặc undefined khi không đọc được
    if (size && !/^(16|32|64|128)MB$/.test(size)) throw new PlainError(`Mạch chỉ có ${size} flash. Cần loại N16R8 (16 MB flash, 8 MB PSRAM).`);
    const files = [...fw.files];
    if ($('wipe').checked) files.splice(2, 0, { data: new Uint8Array(NVS[1]).fill(0xff), address: NVS[0] });
    const total = files.reduce((n, f) => n + f.data.length, 0);
    const before = files.map((_, i) => files.slice(0, i).reduce((n, f) => n + f.data.length, 0));
    stage = 'write';
    phase('Đang nạp, đừng rút cáp…');
    await loader.writeFlash({
      fileArray: files, flashMode: 'keep', flashFreq: 'keep', flashSize: 'keep', eraseAll: false, compress: true,
      reportProgress(i, written, size) {
        const f = (before[i] + (written / size) * files[i].data.length) / total;
        progress(f);
      },
    });
    await loader.after('hard_reset');
    progress(1);
    $('fin').textContent = `Đã nạp xong ${EDITIONS[edition].name}, bản ${fw.version}.`;
    flashed = port;
    showSteps(true);
    $('home').textContent = '';
    go(4);
  } catch (e) {
    console.error(e);
    log.push(String(e?.stack || e));
    const g = diagnose(e, stage);
    $('doing').textContent = 'Chưa nạp được';
    phase(g.title, 'err');
    show($('fix'), g);
    $('log').textContent = log.join('\n');
    $('retry').hidden = $('details').hidden = false;
  } finally {
    try { await transport?.disconnect(); } catch { /* cổng đã đóng */ }
    if (flashed && !$('wipe').checked) await greet(flashed);
    busy = false;
    refresh();
  }
}
$('flash').onclick = $('again').onclick = flash;
const link = (url) => Object.assign(document.createElement('a'), { href: url, textContent: url, target: '_blank', rel: 'noopener' });
function showSteps(on) {
  $('steps').hidden = !on;
  $('next').textContent = on ? 'Cài Wi-Fi cho mạch' : 'Mạch đã vào Wi-Fi cũ';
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
  $('wherefix').hidden = true;
  try { await work(); } catch (e) {
    console.error(e);
    const g = diagnose(e, 'find');
    where(g.title, 'err');
    show($('wherefix'), g);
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
$('driver').append(...driverLinks(), '.');
for (const k of ['port', 'busy', 'boot', 'lost']) {
  const box = document.createElement('div');
  show(box, { ...GUIDES[k], why: '' });
  $('faq').append(Object.assign(document.createElement('h3'), { textContent: k === 'port' ? 'Không thấy cổng của mạch' : GUIDES[k].title }), box);
}
addEventListener('beforeunload', (e) => { if (busy) e.preventDefault(); });

if (!navigator.serial) {
  $('unsupported').hidden = false;
  $('unsupported').textContent = /iPhone|iPad|Android/i.test(navigator.userAgent)
    ? 'Điện thoại không nạp được. Mở trang này bằng Chrome hoặc Edge trên máy tính.'
    : 'Trình duyệt này không nạp được qua USB. Mở trang bằng Chrome hoặc Edge trên máy tính.';
}
go(1);
void about('');
refresh();
