import { checkCode, cleanId, createKey, firmwareId, makeCode, openKey, showId } from './sign.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls = '', text = '') => Object.assign(document.createElement(tag), { className: cls, textContent: text });
// boards report every 10 minutes, those before 3.0.0-RC13 every hour
const lost = (d) => (/^3\.0\.0-RC([1-9]|1[0-2])(-|$)/.test(d.version ?? '') ? 135 : 35) * 60;
const PROFILES = { canon: 'Canon LBP', pixma: 'Canon PIXMA', hp: 'HP P1006', hp_p1008: 'HP P1008', standard: 'PCL, PS', thermal: 'Máy in nhiệt' };

let devices = [];
let now = 0;
let live = { stable: {}, dev: {} }; // { profile: version } each channel gives
let key = null;
let signer = null; // the opened secret key, only in this page's memory
let open = null; // the board in the dialog, {} for a typed id

async function call(path, body) {
  const r = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) start();
  if (!r.ok) throw new Error(j.message || `Lỗi ${r.status}`);
  return j;
}
function error(id, message = '') {
  $(id).textContent = message;
  $(id).hidden = !message;
}
let hide;
function toast(text) {
  // a modal dialog covers the page: show it inside
  (document.querySelector('dialog[open]') ?? document.body).append($('toast'));
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(hide);
  hide = setTimeout(() => ($('toast').hidden = true), 3000);
}
async function copy(field) {
  field.select();
  try {
    await navigator.clipboard.writeText(field.value);
  } catch {
    document.execCommand('copy');
  }
  toast('Đã chép');
}
function ago(t) {
  const m = Math.max(0, Math.round((now - t) / 60));
  if (m < 1) return 'vừa xong';
  if (m < 60) return `${m} phút trước`;
  if (m < 1440) return `${Math.floor(m / 60)} giờ trước`;
  return `${Math.floor(m / 1440)} ngày trước`;
}
const day = (t) => new Date(t * 1000).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
const online = (d) => d.last_seen && now - d.last_seen < lost(d);
const num = (n) => n.toLocaleString('vi-VN');

// --- sign in
const setupCode = () => location.hash.match(/^#setup=([\w-]+)$/)?.[1];
async function start() {
  const me = await fetch('/api/me', { cache: 'no-store' }).then((r) => r.json());
  const fresh = !!setupCode();
  const inside = me.signedIn && !fresh;
  $('sign').hidden = inside;
  $('app').hidden = $('logout').hidden = !inside;
  if (inside) return load();
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  signer = null;
  $('signTitle').textContent = fresh ? 'Đặt mật khẩu quản lý' : 'Đăng nhập';
  $('signHint').textContent = fresh ? 'Dùng để vào trang này. Ít nhất 10 ký tự, đừng dùng lại mật khẩu khác.' : me.passwordSet ? '' : 'Server chưa có mật khẩu. Mở bằng link đặt mật khẩu.';
  $('againBox').hidden = !fresh;
  $('pass').autocomplete = fresh ? 'new-password' : 'current-password';
}
addEventListener('hashchange', start);
$('signForm').onsubmit = async (e) => {
  e.preventDefault();
  error('signErr');
  const code = setupCode();
  const password = $('pass').value;
  if (code && password !== $('again').value) return error('signErr', 'Hai lần nhập chưa giống nhau.');
  try {
    await call(code ? '/api/setup' : '/api/login', code ? { code, password } : { password });
    $('pass').value = $('again').value = '';
    if (code) history.replaceState(null, '', '/');
    await start();
  } catch (e) {
    error('signErr', e.message);
  }
};
$('logout').onclick = () => call('/api/logout', {}).finally(start);

// --- the list
async function load() {
  const [a, b, c] = await Promise.all([call('/api/devices'), call('/api/key'), call('/api/releases')]);
  ({ devices, now, live } = a);
  key = b.key;
  $('noKey').hidden = !!key;
  draw();
  drawReleases(c.releases);
}

// --- updates for the boards
for (const [tab, box] of [['tabBoards', 'boards'], ['tabUpdates', 'updates']])
  $(tab).onclick = () => {
    for (const [t, b] of [['tabBoards', 'boards'], ['tabUpdates', 'updates']]) {
      $(b).hidden = b !== box;
      $(t).setAttribute('aria-pressed', String(b === box));
    }
  };
function drawReleases(releases) {
  $('flash').hidden = !releases.some((r) => r.stable);
  $('noReleases').hidden = !!releases.length;
  $('releases').hidden = !releases.length;
  $('releases').replaceChildren(
    ...releases.map((r) => {
      const li = el('li', 'release');
      const name = el('span', 'grow');
      name.append(el('b', '', r.version), el('span', 'muted small', `${r.released} · ${Object.keys(r.editions).map((p) => PROFILES[p] ?? p).join(', ')}`));
      const state = el('span', 'row');
      if (r.stable) state.append(el('span', 'pill ok', 'Chính thức'));
      if (r.dev) state.append(el('span', 'pill warn', 'Dev'));
      if (!r.stable && !r.dev) state.append(el('span', 'pill', r.published ? 'Đã ngừng' : 'Chưa phát'));
      const acts = [['dev', 'dev']];
      if (!r.test) acts.push(['', 'chính thức']);
      const buttons = acts.map(([channel, name]) => {
        const on = channel ? r.dev : r.stable;
        const b = el('button', 'btn', on ? `Ngừng ${name}` : `Phát ${name}`);
        b.onclick = () => askRelease(r, channel, on);
        return b;
      });
      const source = Object.assign(el('a', 'btn ghost', 'Mã nguồn'), { href: `/api/source/${r.version}` });
      li.append(name, state, source, ...buttons);
      return li;
    }),
  );
}
function askRelease(r, channel, on) {
  const where = channel ? 'cho kênh dev' : 'chính thức';
  const boards = devices.filter((d) => d.channel).length;
  error('rSignErr');
  $('rTitle').textContent = on ? `Ngừng phát ${where} ${r.version}?` : `Phát ${where} ${r.version}?`;
  $('rText').textContent = on
    ? channel ? 'Mạch dev sẽ quay về bản chính thức đang phát, nếu có.' : 'Mạch sẽ không thấy bản này nữa. Mạch đã cài rồi thì giữ nguyên.'
    : channel ? `Chỉ mạch ở kênh dev nhận bản này, hiện có ${boards} mạch. Anh cần câu mật khẩu ký.` : 'Mọi mạch bật tự cập nhật, kể cả mạch của khách, sẽ tự cài trong vòng 6 giờ. Anh cần câu mật khẩu ký.';
  $('rNotes').textContent = r.notes;
  $('rNotes').hidden = on || !r.notes;
  $('rGo').textContent = on ? 'Ngừng phát' : 'Phát hành';
  $('rGo').onclick = async () => {
    error('rSignErr');
    try {
      if (on) await call('/api/release', { version: r.version, channel, stop: true });
      else {
        if (!key) return showKey();
        if (!signer && !(await unlock())) return;
        const sigs = {};
        for (const [profile, sum] of Object.entries(r.editions)) {
          const id = firmwareId(profile, r.version, sum);
          sigs[profile] = await makeCode(signer, id);
          if (!(await checkCode(key.public, id, sigs[profile]))) throw new Error('Chữ ký vừa tạo không khớp khóa công khai.');
        }
        await call('/api/release', { version: r.version, channel, sigs });
      }
      $('release').close();
      await load();
      toast(on ? 'Đã ngừng phát' : 'Đã phát hành');
    } catch (e) {
      error('rSignErr', e.message);
    }
  };
  $('release').showModal();
}
function draw() {
  const seen = devices.filter((d) => d.last_seen);
  $('tiles').replaceChildren(
    ...[
      ['Mạch đã vào mạng', seen.length],
      ['Đang online', devices.filter(online).length],
      ['Đã cấp mã', devices.filter((d) => d.code).length],
      ['Tổng số trang', devices.reduce((n, d) => n + d.pages, 0)],
    ].map(([label, n]) => {
      const t = el('div', 'tile');
      t.append(el('b', '', num(n)), el('span', 'muted small', label));
      return t;
    }),
  );
  const q = $('find').value.trim().toLowerCase();
  const plain = q.replace(/[-: ]/g, '');
  const show = $('show').value;
  const rows = devices.filter(
    (d) =>
      (!q || `${d.note} ${d.version} ${PROFILES[d.profile] ?? d.profile}`.toLowerCase().includes(q) || (plain && d.id.toLowerCase().includes(plain))) &&
      (!show || { on: online(d), off: d.last_seen && !online(d), active: d.code, free: !d.code, dev: d.channel }[show]),
  );
  $('list').hidden = !rows.length;
  $('none').hidden = !!rows.length;
  $('none').textContent = devices.length ? 'Không có mạch nào khớp.' : 'Chưa có mạch nào báo về.';
  $('list').replaceChildren(
    ...rows.map((d) => {
      const b = el('button', 'item');
      const name = el('span');
      name.append(el('b', '', d.note || 'Chưa có ghi chú'), el('span', 'muted small mono', showId(d.id)));
      const state = el('span');
      state.append(online(d) ? el('span', 'pill ok', 'Online') : d.last_seen ? el('span', 'pill warn', 'Mất liên lạc') : el('span', 'pill', 'Chưa vào mạng'));
      const ver = el('span', 'ver');
      ver.append(el('span', '', d.version || '—'), el('span', 'muted small', (PROFILES[d.profile] ?? d.profile) + (d.channel ? ' · dev' : '')));
      const pages = el('span', 'pages');
      pages.append(el('b', '', `${num(d.pages)} trang`), el('span', 'muted small', d.last_seen ? ago(d.last_seen) : ''));
      b.append(name, state, ver, el('span', 'small ' + (d.code ? '' : 'muted'), d.code ? 'Đã cấp mã' : 'Chưa cấp mã'), pages);
      b.onclick = () => edit(d);
      const li = el('li');
      li.append(b);
      return li;
    }),
  );
}
$('find').oninput = $('show').onchange = draw;
setInterval(() => !$('app').hidden && !document.hidden && !document.querySelector('dialog[open]') && load().catch(() => {}), 60000);

// --- one board
function edit(d) {
  open = d;
  error('dErr');
  $('dTitle').textContent = d.id ? showId(d.id) : 'Cấp mã kích hoạt';
  $('dIdBox').hidden = !!d.id;
  $('dId').value = '';
  $('dNote').value = d.note ?? '';
  $('dCode').value = d.code ?? '';
  $('dCodeBox').hidden = $('dCopy').hidden = !d.code;
  $('dCodeHint').textContent = 'Mạch có gửi số liệu sẽ tự nhận mã ở lần báo tới. Mạch không gửi thì khách dán mã này vào trang của mạch.';
  $('dMake').hidden = !!d.code;
  $('dSave').hidden = $('dDelete').hidden = !d.id;
  $('dUpdate').hidden = !d.last_seen;
  $('dChannel').value = d.channel ?? '';
  editions(d);
  const facts = d.last_seen
    ? [['Bản nạp', PROFILES[d.profile] ?? d.profile], ['Phiên bản', d.version], ['Số trang', num(d.pages)], ['Thấy lần đầu', day(d.first_seen)], ['Gần nhất', `${day(d.last_seen)} (${ago(d.last_seen)})`], ['Số lần cài từ đầu', d.installs]]
    : [];
  $('dFacts').replaceChildren(...facts.flatMap(([k, v]) => [el('dt', '', k), el('dd', '', String(v))]));
  if (!$('device').open) $('device').showModal();
}
/** The editions this channel can give; the board's own one first. */
function editions(d) {
  const got = live[$('dChannel').value || 'stable'];
  $('dEdition').replaceChildren(...[d.profile, ...Object.keys(got).filter((p) => p !== d.profile)].map((p) => new Option(`${PROFILES[p] ?? p} · ${got[p] ?? 'chưa có bản'}`, p)));
  $('dEdition').value = d.want && d.want in got ? d.want : d.profile;
  const target = got[$('dEdition').value];
  $('dUpdateHint').textContent =
    d.want || (d.channel && target && target !== d.version)
      ? `Đang chờ mạch chuyển sang ${target ?? 'bản mới'}. Muốn nhanh, bấm Kiểm tra bản mới trên trang của mạch.`
      : 'Mạch nhận lệnh ở lần báo tới: tối đa 10 phút, bản trước 3.0.0-RC13 tối đa 1 giờ. Mạch phải bật tự cập nhật. Muốn nhanh, bấm Kiểm tra bản mới trên trang của mạch.';
}
$('dChannel').onchange = () => editions({ ...open, want: '', channel: '' });
$('dMove').onclick = async () => {
  error('dErr');
  const profile = $('dEdition').value;
  try {
    await call('/api/device', { id: open.id, channel: $('dChannel').value, want: profile === open.profile ? '' : profile });
    await reopen(open.id);
    toast('Đã lưu, chờ mạch nhận');
  } catch (e) {
    error('dErr', e.message);
  }
};
async function reopen(id) {
  await load();
  edit(devices.find((d) => d.id === id));
}
$('newCode').onclick = () => edit({});
$('dCopy').onclick = () => copy($('dCode'));
$('dSave').onclick = async () => {
  try {
    await call('/api/device', { id: open.id, note: $('dNote').value });
    await reopen(open.id);
    toast('Đã lưu');
  } catch (e) {
    error('dErr', e.message);
  }
};
$('dDelete').onclick = async () => {
  if (!$('dDelete').dataset.sure) {
    $('dDelete').dataset.sure = '1';
    $('dDelete').textContent = 'Bấm lần nữa để xóa';
    return setTimeout(() => {
      delete $('dDelete').dataset.sure;
      $('dDelete').textContent = 'Xóa';
    }, 4000);
  }
  try {
    await call('/api/device/delete', { id: open.id });
    $('device').close();
    await load();
  } catch (e) {
    error('dErr', e.message);
  }
};
$('dMake').onclick = async () => {
  error('dErr');
  const id = open.id ?? cleanId($('dId').value);
  if (!id) return error('dErr', 'Mã máy gồm 12 chữ số và chữ cái từ A đến F.');
  if (!key) return showKey();
  try {
    if (!signer && !(await unlock())) return;
    const code = await makeCode(signer, id);
    if (!(await checkCode(key.public, id, code))) throw new Error('Mã vừa tạo không khớp khóa công khai.');
    await call('/api/device', { id, code, ...($('dNote').value || open.id ? { note: $('dNote').value } : {}) });
    await reopen(id);
    toast('Đã cấp mã');
  } catch (e) {
    error('dErr', e.message);
  }
};

// --- the key
function showKey() {
  error('kErr');
  $('kNone').hidden = !!key;
  $('kHave').hidden = !key;
  $('kPublic').value = key?.public ?? '';
  if (!$('key').open) $('key').showModal();
}
$('toKey').onclick = $('openKey').onclick = (e) => {
  e.preventDefault();
  showKey();
};
function saveKeyFile() {
  const a = el('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(key, null, 1)], { type: 'application/json' }));
  a.download = 'khoa-ky-phuc-an-print.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
$('kSave').onclick = saveKeyFile;
$('kCopy').onclick = () => copy($('kPublic'));
$('kMake').onclick = async () => {
  error('kErr');
  const pass = $('k1').value;
  if ([...pass].length < 12) return error('kErr', 'Câu mật khẩu ký cần ít nhất 12 ký tự.');
  if (pass !== $('k2').value) return error('kErr', 'Hai lần nhập chưa giống nhau.');
  $('kMake').disabled = true;
  try {
    const made = await createKey(pass);
    const opened = await openKey(made, pass);
    await call('/api/key', made);
    key = made;
    signer = opened;
    $('k1').value = $('k2').value = '';
    $('noKey').hidden = true;
    saveKeyFile();
    showKey();
    toast('Đã tạo khóa và tải tệp sao lưu');
  } catch (e) {
    error('kErr', e.message);
  } finally {
    $('kMake').disabled = false;
  }
};
$('kFile').onchange = async () => {
  error('kErr');
  try {
    const file = JSON.parse(await $('kFile').files[0].text());
    await call('/api/key', file);
    await load();
    showKey();
  } catch (e) {
    error('kErr', e instanceof SyntaxError ? 'Tệp khóa không hợp lệ.' : e.message);
  } finally {
    $('kFile').value = '';
  }
};
/** Asks for the passphrase; true once the key is open. */
function unlock() {
  const d = $('unlock');
  error('uErr');
  $('uPass').value = '';
  d.showModal();
  return new Promise((done) => {
    d.onclose = () => done(!!signer);
    $('uNo').onclick = () => d.close();
    d.querySelector('form').onsubmit = async (e) => {
      e.preventDefault();
      try {
        signer = await openKey(key, $('uPass').value);
        d.close();
      } catch {
        error('uErr', 'Sai câu mật khẩu ký.');
      }
      $('uPass').value = '';
    };
  });
}
start();
