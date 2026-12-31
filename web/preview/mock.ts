// A pretend board, for looking at the design in a browser without firmware.
// Same routes and JSON shapes as src/*.c and components/airprint/events.c.
// The surrounding page (shell.html) picks the scene with postMessage.
import { setTheme } from '../src/lib/theme';
import type { Job, PrinterState, ScanState } from '../src/lib/device.svelte';

type Scene = 'ready' | 'printing' | 'paper' | 'jam' | 'error' | 'failed' | 'usb' | 'pc' | 'offline' | 'wrong-password' | 'lost';
let scene: Scene = 'ready';

// What each firmware edition reports, copied from GET /api/state of the real server code
// (host/airprint_host with PRINTER_DRIVER=…). Paper names: components/printers/*.c.
const OFFICE = ['iso_a4_210x297mm', 'na_letter_8.5x11in', 'na_legal_8.5x14in', 'jis_b5_182x257mm', 'na_executive_7.25x10.5in', 'iso_a5_148x210mm', 'iso_a6_105x148mm'];
const ENVELOPES = ['iso_dl_110x220mm', 'iso_c5_162x229mm', 'na_number-10_4.125x9.5in', 'na_monarch_3.875x7.5in'];
const MODELS = {
  lbp2900: { model: 'Canon LBP2900 (CAPT)', name: 'Phuc An Printer', papers: [...OFFICE, 'prc_16k_146x215mm', ...ENVELOPES, 'na_index-3x5_3x5in'], resolutions: [300], jobLimit: 3 },
  lbp3300: { model: 'Canon LBP3300 (CAPT)', name: 'Phuc An Printer', papers: [...OFFICE, 'prc_16k_146x215mm', ...ENVELOPES, 'na_index-3x5_3x5in'], resolutions: [300], jobLimit: 3 },
  p1006: { model: 'HP LaserJet P1006 (XQX)', name: 'Phuc An Printer', papers: ['iso_a4_210x297mm', 'na_letter_8.5x11in', 'iso_a5_148x210mm', 'iso_a6_105x148mm'], resolutions: [300], jobLimit: 1 },
  p1102: { model: 'HP LaserJet Professional P1102 (ZjStream)', name: 'Phuc An Printer', papers: [...OFFICE, ...ENVELOPES], resolutions: [300], jobLimit: 1 },
  brother: { model: 'Brother HL-L2300D / HL-L2320D / HL-L2321D / HL-L2340DW', name: 'Phuc An Printer', papers: OFFICE, resolutions: [300, 600], jobLimit: 1 },
  tspl: { model: 'TSPL2 Thermal Label (203 dpi)', name: 'Phuc An Printer', papers: ['oe_4x6_4x6in', 'om_100x100_100x100mm', 'om_75x100_75x100mm', 'om_80x80_80x80mm', 'om_50x30_50x30mm'], resolutions: [300], jobLimit: 1 },
  l3250: { model: 'Epson L3250 Series', name: 'Phuc An Printer', papers: ['iso_a4_210x297mm', 'na_letter_8.5x11in', 'na_legal_8.5x14in', 'jis_b5_182x257mm', 'iso_a5_148x210mm', 'iso_a6_105x148mm'], resolutions: [300, 360], jobLimit: 1 },
  mg2500: { model: 'Canon MG2500 series', name: 'Phuc An Printer', papers: ['iso_a4_210x297mm', 'na_letter_8.5x11in'], resolutions: [300, 600], jobLimit: 1 },
};
// exactly the words of src/ and components/printers for each reason
const TROUBLE: Partial<Record<Scene, [string, string]>> = {
  paper: ['Out of paper', 'media-empty-error'],
  jam: ['Paper jam', 'media-jam-error'],
  error: ['Máy in bị treo. Hãy tắt rồi bật lại máy Canon để tiếp tục.', 'other-error'],
};
// a job that failed, and what GET /api/errors keeps
const PAST = [
  { code: 'E15', detail: 'page did not complete cmd=a0a8 rx=46 Bas=1201 Cnt=40 Pap=80 Eng=0000, USB ok, port=18', count: 2, ago: 95 },
  { code: 'E02', detail: '', count: 1, ago: 610 },
  { code: 'E43', detail: 'reason=200', count: 1, ago: 5400 },
];
let kind: keyof typeof MODELS = 'lbp2900';

const now = () => Math.floor(Date.now() / 1000);
let named = '';
let tray = 1;
const name = () => named || MODELS[kind].name;
let auto = true;
let mode = 'dhcp';
let next = 12;
let mine: Job[] = [];
const past: Job[] = [
  { id: 11, name: 'Hop dong thue nha.pdf', user: 'iPhone', state: 'completed', reason: '', pages: 4, bytes: 812000, time: now() - 540 },
  { id: 10, name: 'Phieu giao hang 2812.pdf', user: 'Web browser', state: 'completed', reason: '', pages: 1, bytes: 201000, time: now() - 4100 },
  { id: 9, name: 'Bang gia muc in.pdf', user: 'Windows', state: 'canceled', reason: '', pages: 0, bytes: 0, time: now() - 9300 },
];

function printer(): PrinterState {
  const running = mine.find((j) => j.state === 'processing');
  const demo: Job | null =
    scene === 'printing' ? { id: 90, name: 'Bao cao thang 12.pdf', user: 'iPhone', state: 'processing', reason: '', pages: 1, page: 2, ...(kind === 'lbp3300' ? { tray } : {}), bytes: 640000, time: now() } : null;
  const active = demo ?? running ?? null;
  const connected = scene !== 'usb' && scene !== 'pc';
  const m = MODELS[kind];
  const failed: Job[] = scene === 'failed' ? [{ id: 89, name: 'Bao gia 3112.pdf', user: 'iPhone', state: 'aborted', reason: 'printer-stopped', code: PAST[0].code, pages: 0, bytes: 402000, time: now() - PAST[0].ago }] : [];
  // only the PIXMA driver reads a jam; only Canon LBP reports hanging
  const trouble = (scene === 'jam' && kind !== 'mg2500') || (scene === 'error' && kind !== 'lbp2900') ? undefined : TROUBLE[scene];
  return {
    name: name(),
    model: m.model, // the firmware sends it with no printer attached too
    connected,
    state: active ? 'processing' : 'idle',
    ...(scene === 'pc' ? { pcInUse: true } : {}),
    message: scene === 'pc' ? 'Máy tính đang dùng máy in qua cáp USB.' : trouble ? trouble[0] : connected ? 'Ready' : 'Printer not connected',
    reasons: trouble ? [trouble[1]] : [],
    ...(scene === 'failed' ? { fault: PAST[0].code, faultDetail: PAST[0].detail } : {}),
    papers: m.papers,
    resolutions: m.resolutions,
    ...(kind === 'l3250' ? { color: true, maintenance: true } : {}),
    ...(kind === 'lbp3300' ? { trays: 2, tray } : {}),
    supplies:
      kind === 'mg2500' && connected
        ? [{ name: 'Black', color: '#000000', level: 60 }, { name: 'Color', color: '#00FFFF#FF00FF#FFFF00', level: 35 }]
        : [],
    active: active?.id ?? 0,
    jobCount: active ? 1 : 0,
    jobLimit: m.jobLimit,
    jobs: [...(demo ? [demo] : []), ...mine, ...failed, ...past],
  };
}
function scan(): ScanState {
  return {
    scanner: kind === 'mg2500' && scene !== 'usb', state: 'idle', mode: 'last', id: '', source: 'web', dpi: 150, paper: 'a4', width: 0, height: 0, lines: 0,
    bytes: 0, elapsed: 0, recent: false, error: '', last: 0, last_id: '', last_paper: '', last_dpi: 0, button: { dpi: 150, paper: 'a4' },
  };
}

// --- /events
const streams = new Set<PretendEvents>();
class PretendEvents extends EventTarget {
  static CLOSED = 2;
  readyState = 1;
  onerror: (() => void) | null = null;
  constructor() {
    super();
    streams.add(this);
    setTimeout(() => this.push(), 150);
  }
  push() {
    if (scene !== 'offline') this.dispatchEvent(new MessageEvent('state', { data: JSON.stringify({ printer: printer(), scan: scan() }) }));
    else this.onerror?.();
  }
  close() {
    streams.delete(this);
  }
}
const push = () => streams.forEach((s) => s.push());
Object.assign(window, { EventSource: PretendEvents });

// --- Wi-Fi setup
let joining = 0;
let joined = !location.pathname.endsWith('setup.html');
let wifi = 'PhucAn Shop';
let failed = 0;
let wanted = '';
function setupStatus() {
  if (joining && Date.now() - joining > 5000) {
    joining = 0;
    if (scene === 'wrong-password') failed = 3;
    else {
      joined = true;
      wifi = wanted;
    }
  }
  return {
    connected: joined && !joining, pending: !!joining, ap: !joined, busy: false, error: failed,
    ip: joined && !joining ? '192.168.1.45' : '', ap_name: 'PhucAn-Print-3FA2', firmware: '25/12/2026.2',
  };
}

// --- activation and report; any code that starts with PA1. is taken here
const brand: import('../src/lib/shop.svelte').BrandState = { id: '3C8427AB01FF', available: true, active: false, logo: false };
let logo: Blob | null = null;
const report: import('../src/lib/shop.svelte').ReportState = { available: true, mode: 'told', server: 'https://quan-ly.vi-du.vn', failed: false, sends: { id: '3C8427AB01FF', version: '3.0.0-RC5', profile: 'canon', pages: 1284 } };

// --- update
let checked = false;
const update = () => ({
  current: '3.0.0-RC1', currentReleased: '29/12/2026', latest: checked ? '3.0.0-RC2' : '', latestReleased: checked ? '05/01/2027' : '', profile: 'canon', model: 'lbp2900', auto, state: 'idle',
  message: checked ? 'Đã có phiên bản mới. Bạn có thể bấm Tải & cài đặt ngay.' : '', notes: checked ? '- Mục thử một của bản xem thử.\n- Mục thử hai của bản xem thử.' : '', busy: false, progress: 0, available: checked,
});

const LOG = `ESP32 print server diagnostic report
Firmware: 25/12/2026.2; built Dec 25 2026 21:10:44; ESP-IDF: v5.5
Mode: normal; uptime: 8123 s; reset: power on
USB attached: yes; VID:PID: 04a9:2676; printer: Canon LBP2900
Selected driver: canon_lbp2900; supported: yes; busy: no
Wi-Fi passwords and document contents are not included.

=== Recent log ===
I (1204) main: ready
I (4310) wifi_sta: connected, IP 192.168.1.45
I (4702) main: printer ready: Canon LBP2900
(nhật ký mẫu của bản xem trước)`;

const reply = (body: unknown, status = 200) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'Content-Type': typeof body === 'string' ? 'text/plain' : 'application/json' } });

/** An IPP answer: status 0, job-id, job-state (3 = pending). */
function ipp(id: number): Uint8Array {
  const out = [2, 0, 0, 0, 0, 0, 0, 1, 0x02];
  const int = (tag: number, key: string, v: number) => out.push(tag, 0, key.length, ...new TextEncoder().encode(key), 0, 4, v >>> 24, (v >> 16) & 255, (v >> 8) & 255, v & 255);
  int(0x21, 'job-id', id);
  int(0x23, 'job-state', 3);
  out.push(0x03);
  return new Uint8Array(out);
}
function printed(job: string) {
  const j: Job = { id: next++, name: job, user: 'Web browser', state: 'processing', reason: '', pages: 0, bytes: 0, time: now() };
  mine = [j, ...mine];
  push();
  setTimeout(() => {
    mine = mine.map((x) => (x.id === j.id && x.state === 'processing' ? { ...x, state: 'completed', pages: 1, time: now() } : x));
    push();
  }, 6000);
  return j.id;
}

const real = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  const path = new URL(url, location.href).pathname;
  const post = init?.method === 'POST';
  if (!/^\/(api|ipp|scan|diagnostics|hp-firmware)/.test(path)) return real(input, init);
  await new Promise((r) => setTimeout(r, path === '/api/setup/scan' ? 1100 : 180));
  if (scene === 'offline' || (scene === 'lost' && joining && path.startsWith('/api/setup/status'))) throw new TypeError('Failed to fetch');
  const body = post && typeof init?.body === 'string' ? JSON.parse(init.body) : {};
  switch (path) {
    case '/api/setup/status':
      return reply(setupStatus());
    case '/api/setup/scan':
      return reply({
        networks: [
          { ssid: 'PhucAn Shop', rssi: -48, channel: 6 },
          { ssid: 'Nha Tro 173', rssi: -63, channel: 1 },
          { ssid: 'TP-Link_8C2A', rssi: -71, channel: 11 },
          { ssid: 'Cafe Goc Pho', rssi: -84, channel: 6 },
        ],
      });
    case '/api/setup':
      wanted = body.ssid;
      failed = 0;
      joining = Date.now();
      return reply({ message: 'Đang kết nối, vui lòng chờ tối đa 30 giây…' }, 202);
    case '/api/setup/handover':
      return reply({ message: 'Giữ BOOT 5 giây trên mạch rồi bấm lại.' }, 403);
    case '/api/wifi-signal':
      return reply({ connected: true, rssi: -52, ssid: wifi });
    case '/api/network':
      if (post) {
        mode = body.mode;
        return reply({ message: mode === 'static' ? 'Đã lưu địa chỉ đang dùng làm IP tĩnh. ESP sẽ khởi động lại sau vài giây.' : 'Đã lưu DHCP.' });
      }
      return reply({ mode, ip: '192.168.1.45', mask: '255.255.255.0', gateway: '192.168.1.1', dns: '192.168.1.1', current: '192.168.1.45' });
    case '/api/printer-info':
      return reply({ serial: '0000A1B2C3D4', pages: 1284, firmware: '3.0.0-RC8', ip: '192.168.1.45' });
    case '/api/printer-name':
      if (post) {
        named = body.name;
        push();
      }
      return reply({ name: name(), default: MODELS[kind].name });
    case '/api/maintenance':
      return reply({ message: 'Đã gửi lệnh cho máy in.' });
    case '/api/paper-tray':
      tray = body.tray;
      push();
      return reply({ tray, message: 'Đã lưu khay giấy.' });
    case '/api/update':
      if (post) {
        if (body.action === 'auto') auto = body.enabled;
        if (body.action === 'check') checked = true;
        return reply({ message: body.action === 'auto' ? (auto ? 'Đã bật tự cập nhật.' : 'Đã tắt tự cập nhật.') : 'Đang kiểm tra…' });
      }
      return reply(update());
    case '/api/brand':
      if (post) {
        const all = new Uint8Array(await (init!.body as Blob).arrayBuffer());
        const n = new DataView(all.buffer);
        const [text, pic] = [n.getUint32(0, true), n.getUint32(4, true)];
        brand.own = JSON.parse(new TextDecoder().decode(all.slice(12, 12 + text)));
        logo = pic ? new Blob([all.slice(12 + text, 12 + text + pic)], { type: 'image/png' }) : null;
        brand.logo = !!pic;
      }
      return reply(brand);
    case '/api/brand/activate':
      if (!/^PA1\./.test(body.code)) return reply({ message: 'Mã không đúng cho mạch này. Kiểm tra lại mã máy và chép đủ mã.' }, 400);
      brand.active = true;
      return reply(brand);
    case '/api/brand/reset':
      delete brand.own;
      brand.logo = false;
      return reply(brand);
    case '/api/brand/logo.png':
      return new Response(logo);
    case '/api/report':
      if (post) report.mode = body.enabled ? 'on' : 'off';
      return reply({ ...report, ...(report.mode === 'on' ? { sentAgo: 20 } : {}) });
    case '/api/errors':
      return reply({ errors: scene === 'failed' ? PAST : [] });
    case '/api/reboot':
      return reply({ ok: true });
    case '/hp-firmware':
      return reply('Đã lưu. Tắt/bật máy in rồi kết nối lại USB với ESP trước khi in thử.');
    case '/diagnostics.txt':
      return reply(LOG);
    case '/ipp/print':
      mine = mine.map((j) => (j.state === 'processing' ? { ...j, state: 'canceled' } : j));
      if (scene === 'printing') scene = 'ready';
      push();
      return new Response(ipp(0) as BodyInit);
    default:
      return reply({ message: 'Bản xem trước không có chức năng này.' }, 409);
  }
};

// the print dialog posts with XMLHttpRequest, to follow the upload
class PretendXhr {
  status = 200;
  response: ArrayBuffer | null = null;
  responseType = '';
  upload: { onprogress: ((e: unknown) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;
  open() {}
  setRequestHeader() {}
  abort() {
    clearInterval(this.timer);
    this.onabort?.();
  }
  async send(doc: Blob) {
    const head = new TextDecoder().decode(await doc.slice(0, 600).arrayBuffer());
    const job = head.split('job-name')[1]?.slice(2).split('I\u0000\u000fdocument-format')[0] || 'Tệp in';
    let done = 0;
    this.timer = setInterval(() => {
      done = Math.min(1, done + 0.25);
      this.upload.onprogress?.({ lengthComputable: true, loaded: done, total: 1 });
      if (done < 1) return;
      clearInterval(this.timer);
      this.response = ipp(printed(job)).buffer as ArrayBuffer;
      this.onload?.();
    }, 250);
  }
}
Object.assign(window, { XMLHttpRequest: PretendXhr });

addEventListener('message', (e) => {
  if (e.source !== parent || typeof e.data?.scene !== 'string') return;
  scene = e.data.scene;
  if (e.data.model in MODELS) kind = e.data.model;
  if (e.data.theme) setTheme(e.data.theme);
  push();
});
parent.postMessage({ ready: true }, '*');

// files the board would serve: there is no board here
document.addEventListener('click', (e) => {
  const a = (e.target as Element).closest?.('a[href^="/"]');
  if (!a) return;
  e.preventDefault();
  void import('../src/lib/ui.svelte').then((m) => m.toast('Bản xem thử không tải tệp này được.'));
});

// Two sample files, so that Tài liệu does not open empty.
if (!location.pathname.endsWith('setup.html')) {
  setTimeout(async () => {
    try {
      const { addFile, files, loadFiles } = await import('../src/lib/files.svelte');
      await loadFiles();
      if (files.list.length) return;
      const text = 'BT /F1 30 Tf 70 740 Td (Phieu giao hang mau) Tj /F1 14 Tf 0 -44 Td (Tep mau cua ban xem truoc) Tj ET';
      const pdf = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length ${text.length}>>stream
${text}
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold>>endobj
trailer<</Root 1 0 R>>`;
      await addFile({ name: 'Phieu giao hang mau.pdf', blob: new Blob([pdf], { type: 'application/pdf' }), source: 'upload' });
      const c = Object.assign(document.createElement('canvas'), { width: 1200, height: 900 });
      const g = c.getContext('2d')!;
      g.fillStyle = '#ee9a3a';
      g.fillRect(0, 0, 1200, 900);
      g.fillStyle = '#262626';
      g.font = '600 90px sans-serif';
      g.fillText('Ảnh mẫu', 120, 480);
      const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/jpeg', 0.9));
      await addFile({ name: 'Anh mau.jpg', blob, source: 'upload' });
    } catch {
      /* no storage here: the page shows its own message */
    }
  }, 600);
}
