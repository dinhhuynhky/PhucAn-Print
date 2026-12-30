#!/usr/bin/env python3
"""The print bridge against printers on this machine: what it learns from them,
and that the bytes arrive unchanged. No hardware: airprint_host is the printer,
odd printers are small servers in here."""
import hashlib, os, socket, struct, subprocess, sys, threading, time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HOST = ROOT / 'host'
OUT = HOST / 'out'
BRIDGE = str(HOST / 'print_bridge_host')
failures = 0


def check(name, ok, detail=''):
    global failures
    failures += not ok
    print(f"{'ok  ' if ok else 'FAIL'} {name}{'' if ok else ': ' + str(detail)[:300]}")


def port():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


def attr(tag, name, *values):
    b = b''
    for i, v in enumerate(values):
        n = b'' if i else name.encode()
        v = v if isinstance(v, bytes) else v.encode()
        b += bytes([tag]) + struct.pack('>H', len(n)) + n + struct.pack('>H', len(v)) + v
    return b


def ipp(op, body=b'', doc=b''):
    return (b'\x02\x00' + struct.pack('>HI', op, 1) + b'\x01' + attr(0x47, 'attributes-charset', 'utf-8') +
            attr(0x48, 'attributes-natural-language', 'en') + body + b'\x03' + doc)


def http(body, path='/ipp/print', extra=''):
    return (f'POST {path} HTTP/1.1\r\nHost: x\r\nContent-Type: application/ipp\r\n{extra}'
            f'Content-Length: {len(body)}\r\nConnection: close\r\n\r\n').encode() + body


def recv_all(s):
    d = b''
    try:
        while b := s.recv(65536):
            d += b
    except (ConnectionError, socket.timeout):
        pass
    return d


def ask(p, data, timeout=20):
    with socket.create_connection(('127.0.0.1', p), timeout=timeout) as s:
        try:
            s.sendall(data)
        except ConnectionError:
            pass
        return recv_all(s)


class Fake:
    """A printer whose handler gets each connection."""
    def __init__(self, handler):
        self.s = socket.create_server(('127.0.0.1', 0))
        self.port = self.s.getsockname()[1]
        self.handler = handler
        threading.Thread(target=self.run, daemon=True).start()

    def run(self):
        while True:
            c, _ = self.s.accept()
            threading.Thread(target=self.one, args=(c,), daemon=True).start()

    def one(self, c):
        with c:
            try:
                self.handler(c)
            except OSError:
                pass


def read_request(c):
    d = b''
    while b'\r\n\r\n' not in d:
        b = c.recv(4096)
        if not b:
            return b'', b''
        d += b
    head, body = d.split(b'\r\n\r\n', 1)
    want = int([l for l in head.split(b'\r\n') if l.lower().startswith(b'content-length')][0].split(b':')[1])
    while len(body) < want:
        body += c.recv(65536)
    return head, body


REPLY = (b'\x02\x00\x00\x00\x00\x00\x00\x01\x01' + attr(0x47, 'attributes-charset', 'utf-8') + b'\x04' +
         attr(0x41, 'printer-make-and-model', 'HP Test\r\nX') + attr(0x45, 'printer-uuid', 'urn:uuid:12345678-aaaa') +
         attr(0x22, 'color-supported', b'\x01') + attr(0x44, 'sides-supported', 'one-sided', 'two-sided-long-edge') +
         attr(0x49, 'document-format-supported', 'image/urf', 'application/pdf') +
         attr(0x44, 'urf-supported', 'V1.4', 'W8', 'SRGB24') + b'\x03')


def probe(p):
    r = subprocess.run([BRIDGE, 'probe', f'127.0.0.1:{p}'], capture_output=True, text=True, timeout=60)
    if r.returncode:
        return ['crash', r.stderr[-300:]]
    return r.stdout.strip().split('|')


def bridge(p, target, raw=0):
    b = subprocess.Popen([BRIDGE, 'run', str(p), str(raw), f'127.0.0.1:{target}'], stdout=subprocess.PIPE,
                         stderr=subprocess.PIPE, text=True)
    for _ in range(50):
        try:
            socket.create_connection(('127.0.0.1', p), timeout=1).close()
            return b
        except OSError:
            time.sleep(0.05)
    raise SystemExit('bridge did not start')


def stop(b):
    alive = b.poll() is None
    b.kill()
    out, err = b.communicate()
    return alive and 'Sanitizer' not in err, out.strip().splitlines()[-1:], err


def main():
    OUT.mkdir(exist_ok=True)
    check('addresses', subprocess.run([BRIDGE, 'selftest']).returncode == 0)

    # --- what the bridge learns
    def plain(c):
        head, _ = read_request(c)
        if b'POST /ipp/print ' in head:
            c.sendall(b'HTTP/1.1 200 OK\r\nContent-Type: application/ipp\r\nContent-Length: %d\r\n\r\n' % len(REPLY) + REPLY)

    def chunked(c):
        read_request(c)
        c.sendall(b'HTTP/1.1 100 Continue\r\n\r\nHTTP/1.1 200 OK\r\ntransfer-encoding: chunked\r\n\r\n')
        for i in range(0, len(REPLY), 7):
            part = REPLY[i:i + 7]
            c.sendall(b'%x;x=y\r\n' % len(part) + part + b'\r\n')
        c.sendall(b'0\r\n\r\n')

    def other_path(c):
        head, _ = read_request(c)
        if b'POST /ipp/printer ' in head:
            c.sendall(b'HTTP/1.1 200 OK\r\n\r\n' + REPLY)
        else:
            c.sendall(b'HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n')

    want = ['0', '/ipp/print', 'HP Test  X', '12345678-aaaa', 'image/urf,application/pdf', 'V1.4,W8,SRGB24', '1', '1', '0']
    for name, h, w in [('plain reply', plain, want), ('chunked reply after 100 Continue', chunked, want),
                       ('/ipp/printer, no length', other_path, want[:1] + ['/ipp/printer'] + want[2:])]:
        r = probe(Fake(h).port)
        check('printer found: ' + name, r == w, r)
    check('nobody there', probe(port())[0] == '1')
    web = Fake(lambda c: (read_request(c), c.sendall(b'HTTP/1.1 200 OK\r\nContent-Length: 5\r\n\r\nhello')))
    check('a web server is not a printer', probe(web.port)[0] == '2')

    # broken and hostile replies: refused, never a crash (built with sanitizers)
    broken = [b'', b'\r\n\r\n', b'HTTP/1.1 200 OK\r\nContent-Length: 99999999999\r\n\r\n' + REPLY,
              b'HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\nffffffff\r\n',
              b'HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\nzz\r\n', b'HTTP/1.1 100 Continue\r\n\r\n' * 50,
              b'A' * 70000, b'HTTP/1.1 200 OK\r\n\r\n' + REPLY[:40] + b'\xff' * 60]
    broken += [b'HTTP/1.1 200 OK\r\n\r\n' + REPLY[:n] for n in range(9, len(REPLY) - 1, 23)]
    results = []
    threads = [threading.Thread(target=lambda b=b: results.append(probe(Fake(lambda c: (read_request(c), c.sendall(b))).port)[0]))
               for b in broken]
    for i in range(0, len(threads), 8):
        [t.start() for t in threads[i:i + 8]]
        [t.join() for t in threads[i:i + 8]]
    check(f'{len(broken)} broken replies refused', set(results) == {'2'}, results)

    # --- the bytes, with the firmware's own server as the printer
    P, B, RAW = port(), port(), port()
    printer = subprocess.Popen(['./airprint_host', str(P)], cwd=HOST, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                               env=dict(os.environ, PRINTER_DRIVER='canon-mg2500'))
    time.sleep(1)
    b = bridge(B, P)
    r = probe(B)
    check('the printer seen through the bridge', r[0] == '0' and r[2].startswith('Canon MG2500') and r[5], r)
    req = http(ipp(0x0b, attr(0x45, 'printer-uri', 'ipp://x/ipp/print')))
    direct, passed = ask(P, req), ask(B, req)
    check('attributes, same length as asked directly', len(direct) > 500 and len(direct) == len(passed), (len(direct), len(passed)))
    ok, _, err = stop(b)
    printer.kill(); printer.wait()
    check('bridge still running', ok, err)

    # --- transport: large bodies, a slow printer, several clients, half close
    blob = os.urandom(3_000_000)
    digest = hashlib.sha256(blob).hexdigest().encode()

    def echo(c):
        head, body = read_request(c)
        c.sendall(b'HTTP/1.1 200 OK\r\n\r\n' + hashlib.sha256(body).hexdigest().encode() + body)

    f = Fake(echo)
    b = bridge(B, f.port)
    results = []

    def one():
        a = ask(B, http(blob)).split(b'\r\n\r\n', 1)[-1]
        results.append(a[:64] == digest and a[64:] == blob)
    ts = [threading.Thread(target=one) for _ in range(5)]
    [t.start() for t in ts]; [t.join() for t in ts]
    check('5 clients, 3 MB each way, unchanged', results == [True] * 5, results)
    held = [socket.create_connection(('127.0.0.1', B)) for _ in range(6)]
    time.sleep(0.3)
    check('one more than it can hold: told to come back', ask(B, http(b'x')).startswith(b'HTTP/1.1 503'))
    [s.close() for s in held]
    time.sleep(0.5)
    one()
    check('and free again afterwards', results[-1])
    time.sleep(2.2)     # it reports once a second
    ok, last, err = stop(b)
    check('all connections given back', ok and last and last[0].startswith('open=0 '), (last, err))

    def slow(c):
        time.sleep(3)       # out of paper: reads nothing for a while, the buffers on the way fill up
        echo(c)
    b = bridge(B, Fake(slow).port)
    big = blob * 5
    a = ask(B, http(big)).split(b'\r\n\r\n', 1)[-1]
    check('printer that pauses: nothing lost', a[:64] == hashlib.sha256(big).hexdigest().encode() and a[64:] == big)
    stop(b)

    dead = port()
    b = bridge(B, dead)
    check('printer switched off: 503', ask(B, http(b'x')).startswith(b'HTTP/1.1 503'))
    ok, _, err = stop(b)
    check('bridge survives it', ok, err)

    def dies(c):
        c.recv(1000)
        c.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack('ii', 1, 0))
    b = bridge(B, Fake(dies).port)
    t0 = time.time()
    ask(B, http(blob))
    check('printer lost in the middle: the client is told at once', time.time() - t0 < 3)
    ok, _, err = stop(b)
    check('bridge survives that too', ok, err)

    print('FAILED' if failures else 'print bridge: all ok')
    return failures != 0


sys.exit(main())
