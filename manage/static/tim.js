// The boards on the visitor's own network: the server compares public addresses (find() in server.py).
const $ = (id) => document.getElementById(id);

async function ask(body) {
  const r = await fetch('/api/find', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.message || 'Server đang bận, thử lại sau.');
  return j;
}

/** Boards use IPv4. A phone that reached the server over IPv6 learns its public IPv4 address from a STUN server; '' if it has none. */
function publicIp4() {
  return new Promise((done) => {
    let pc;
    const end = (ip) => {
      clearTimeout(timer);
      pc?.close();
      done(ip);
    };
    const timer = setTimeout(end, 5000, '');
    try {
      pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] });
      pc.createDataChannel('');
      pc.onicecandidate = ({ candidate }) => {
        if (!candidate) return end('');
        const [, , , , ip, , , type] = candidate.candidate.split(' ');
        if (type === 'srflx' && /^\d+(\.\d+){3}$/.test(ip)) end(ip);
      };
      pc.createOffer().then((o) => pc.setLocalDescription(o)).catch(() => end(''));
    } catch {
      end('');
    }
  });
}

function show(boards) {
  $('state').textContent = boards.length ? `Thấy ${boards.length} mạch, bấm để mở:` : 'Chưa thấy mạch nào trong mạng này.';
  $('found').hidden = $('hint').hidden = !boards.length;
  $('none').hidden = !!boards.length;
  $('found').replaceChildren(
    ...boards.map((b) => {
      const li = document.createElement('li');
      const a = document.createElement('a');
      const name = document.createElement('b');
      const url = document.createElement('span');
      a.href = `http://${b.ip}/`;
      a.className = 'board';
      name.textContent = `Mạch ${b.name}`;
      url.className = 'mono';
      url.textContent = `http://${b.ip}/`;
      a.append(name, url);
      li.append(a);
      return li;
    }),
  );
}

async function find() {
  $('again').disabled = true;
  $('state').textContent = 'Đang tìm…';
  $('found').hidden = $('hint').hidden = $('none').hidden = true;
  try {
    let r = await ask({});
    if (r.v6) {
      const ip4 = await publicIp4();
      if (ip4) r = await ask({ ip4 });
    }
    show(r.boards);
  } catch (e) {
    $('state').textContent = e instanceof TypeError ? 'Không vào được mạng. Kiểm tra Wi-Fi rồi tìm lại.' : e.message;
  } finally {
    $('again').disabled = false;
  }
}
$('again').onclick = find;
void find();
