#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Phúc An Print, the management server: which boards are out there, online, how
many pages they have printed, and activation codes. Only the standard library.

  server.py serve [--host 127.0.0.1] [--port 8787] [--ip-header CF-Connecting-IP]
  server.py setup-code     a new one-time code to set the password (also: forgotten password)
  server.py backup FILE    a copy of the database, safe while it runs
  server.py add-release    read a release (tools/package_release.py) from stdin; it waits for "Phát hành" on the page

Data: $PHUCAN_DATA (default: ./data next to this file). Put HTTPS in front (tunnel or proxy).
Boards call only POST /v1/ping and GET /firmware/. /tim is public: it shows a visitor the boards on their own network. docs/MANAGE.md has the rest.
"""
import argparse
import base64
import csv
import hashlib
import hmac
import io
import ipaddress
import json
import os
import re
import secrets
import shutil
import sqlite3
import sys
import tarfile
import tempfile
import threading
import time
from collections import defaultdict, deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.environ.get("PHUCAN_DATA", os.path.join(HERE, "data"))
MAX_DEVICES = 20000
SESSION_S = 7 * 86400
SETUP_S = 86400
SEEN_S = 8100            # a board that reports every hour is there; also in app.js
ADDRESS_S = 86400        # how long a silent board's addresses are kept

SCHEMA = """
CREATE TABLE IF NOT EXISTS device (
  id TEXT PRIMARY KEY,
  token TEXT NOT NULL DEFAULT '',        -- sha256 of the board's own random token
  installs INTEGER NOT NULL DEFAULT 0,   -- how often it was set up from an erased flash
  first_seen INTEGER, last_seen INTEGER, -- NULL: known only because a code was made for it
  version TEXT NOT NULL DEFAULT '', profile TEXT NOT NULL DEFAULT '',
  pages_before INTEGER NOT NULL DEFAULT 0, -- counted before the board was erased
  pages INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  code TEXT NOT NULL DEFAULT '', code_at INTEGER,
  channel TEXT NOT NULL DEFAULT '',      -- '' or 'dev'
  want TEXT NOT NULL DEFAULT '',         -- another edition to install once
  lan TEXT NOT NULL DEFAULT '', wan TEXT NOT NULL DEFAULT ''  -- the last addresses only, from boards that say they send them
);
CREATE TABLE IF NOT EXISTS release (   -- published at least once; the files are in data/releases
  version TEXT PRIMARY KEY, at INTEGER NOT NULL, sigs TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS live (      -- what boards get, for each edition; channel '' = everyone, 'dev' = chosen boards
  channel TEXT NOT NULL, profile TEXT NOT NULL, version TEXT NOT NULL, PRIMARY KEY (channel, profile)
);
CREATE TABLE IF NOT EXISTS setting (name TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS session (token TEXT PRIMARY KEY, until INTEGER NOT NULL);
"""

STATIC = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    "/sign.js": ("sign.js", "text/javascript; charset=utf-8"),
    "/app.css": ("app.css", "text/css; charset=utf-8"),
    "/design.css": ("design.css", "text/css; charset=utf-8"),
    "/tim": ("tim.html", "text/html; charset=utf-8"),
    "/tim.js": ("tim.js", "text/javascript; charset=utf-8"),
    "/logo.svg": ("phucan-logo-P.svg", "image/svg+xml"),
    "/giay-phep": ("giay-phep.html", "text/html; charset=utf-8"),
    "/LICENSE.txt": ("LICENSE", "text/plain; charset=utf-8"),
    "/NOTICE.txt": ("NOTICE.md", "text/plain; charset=utf-8"),
    "/LICENSE-MIT.txt": ("LICENSE.upstream-MIT", "text/plain; charset=utf-8"),
}
CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
# What a board or the flashing page may fetch of a release
FIRMWARE = re.compile(r"/(dev/)?firmware/([a-z0-9-]{1,32}/[a-z0-9-]{1,32})/(version\.json|firmware\.bin|bootloader\.bin|partitions\.bin|ota_data_initial\.bin)")
PARTS = ("version.json", "firmware.bin", "bootloader.bin", "partitions.bin", "ota_data_initial.bin")
RELEASED = re.compile(r"[0-9]{1,4}(\.[0-9]{1,4}){2}(-RC[0-9]{1,3})?")
VERSION = re.compile(RELEASED.pattern + r"(-[A-Za-z][A-Za-z0-9]{0,11}(\.[0-9]{1,4})?)?")   # and 3.0.0-RC9-L3250.2, only for dev


def static_path(name):
    # in the repository two files live with the board's web UI; package.sh copies them
    for d in (HERE + "/static", HERE + "/../web/src", HERE + "/../web/src/brand", HERE + "/.."):
        if os.path.isfile(os.path.join(d, name)):
            return os.path.join(d, name)
    raise FileNotFoundError(name)


def lan_ip(v):
    """A board's address on its own network, "" for anything else."""
    try:
        a = ipaddress.IPv4Address(v) if isinstance(v, str) else None
    except ValueError:
        return ""
    return str(a) if a and a.is_private and not (a.is_loopback or a.is_unspecified or a.is_link_local) else ""


def public_ip4(v):
    try:
        a = ipaddress.IPv4Address(v) if isinstance(v, str) else None
    except ValueError:
        return ""
    return str(a) if a and a.is_global else ""


def board_name(id):
    """The four digits in the board's hotspot, printer and .local names (src/board_name.c): its hotspot's MAC, one above its own."""
    return id[8:10] + "%02X" % ((int(id[10:], 16) + 1) & 255)


def sha(text):
    return hashlib.sha256(text.encode()).hexdigest()


def hash_password(password, salt=None):
    salt = salt or secrets.token_bytes(16)
    key = hashlib.scrypt(password.encode(), salt=salt, n=2 ** 15, r=8, p=1, maxmem=2 ** 26)
    return salt.hex() + ":" + key.hex()


class Store:
    """One connection, one lock: a few requests a second at most."""

    def __init__(self, folder):
        os.makedirs(folder, mode=0o700, exist_ok=True)
        path = os.path.join(folder, "phucan.db")
        os.close(os.open(path, os.O_CREAT | os.O_RDWR, 0o600))
        self.lock = threading.RLock()
        self.db = sqlite3.connect(path, check_same_thread=False, isolation_level=None, timeout=10)
        self.db.row_factory = sqlite3.Row
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.executescript(SCHEMA)
        # databases of 31/12/2026
        has = lambda table: [r["name"] for r in self.db.execute("PRAGMA table_info(%s)" % table)]
        for column in ("channel", "want", "lan", "wan"):
            if column not in has("device"):
                self.db.execute("ALTER TABLE device ADD COLUMN %s TEXT NOT NULL DEFAULT ''" % column)
        if "live" in has("release"):        # nothing had been published yet
            self.db.execute("DROP TABLE release")
            self.db.executescript(SCHEMA)

    def run(self, sql, *args):
        with self.lock:
            return self.db.execute(sql, args).fetchall()

    def get(self, name):
        r = self.run("SELECT value FROM setting WHERE name=?", name)
        return r[0][0] if r else None

    def put(self, name, value):
        self.run("INSERT INTO setting VALUES (?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value", name, value)

    def drop(self, name):
        self.run("DELETE FROM setting WHERE name=?", name)

    def forget(self, now):
        self.run("UPDATE device SET lan='', wan='' WHERE wan<>'' AND last_seen<?", now - ADDRESS_S)

    def near(self, wan, now):
        """Boards that reported from this public address lately, the newest first."""
        return self.run("SELECT id, lan FROM device WHERE wan=? AND lan<>'' AND last_seen>? ORDER BY last_seen DESC LIMIT 20", wan, now - SEEN_S)

    def new_setup_code(self):
        code = secrets.token_urlsafe(18)
        self.put("setup", json.dumps([sha(code), int(time.time()) + SETUP_S]))
        return code

    def ping(self, d, now, wan=""):
        """A board's report. Returns its row, None if there is no room."""
        lan = lan_ip(d.get("ip"))       # firmware that does not send it was not agreed to for addresses
        token = sha(d["token"])
        with self.lock:
            old = self.run("SELECT * FROM device WHERE id=?", d["id"])
            if not old:
                if self.run("SELECT count(*) FROM device")[0][0] >= MAX_DEVICES:
                    return None
                self.run("INSERT INTO device (id) VALUES (?)", d["id"])
                old = self.run("SELECT * FROM device WHERE id=?", d["id"])
            o = old[0]
            before, pages, installs = o["pages_before"], d["pages"], o["installs"]
            if token != o["token"]:         # first report, or the flash was erased: it counts from 0 again
                installs += 1
                before += o["pages"]
            else:
                pages = max(pages, o["pages"])
            self.run("UPDATE device SET token=?, installs=?, first_seen=coalesce(first_seen,?), last_seen=?, version=?,"
                     " profile=?, pages_before=?, pages=?, lan=?, wan=? WHERE id=?",
                     token, installs, now, now, d["version"], d["profile"], before, pages, lan, wan if lan else "", d["id"])
            self.forget(now)
            if o["want"] == d["profile"]:   # done: flashing another one over USB later must hold
                self.run("UPDATE device SET want='' WHERE id=?", d["id"])
            return self.run("SELECT * FROM device WHERE id=?", d["id"])[0]


def newer(version):
    """Sort key, the order of src/version_cmp.h: 3.0.0-RC9 < 3.0.0-RC10 < 3.0.0"""
    m = re.match(r"(\d+)\.(\d+)\.(\d+)(?:-RC(\d+))?(?:-(.+))?", version)
    tail = re.findall(r"\d+", m[5] or "")
    return [int(m[1]), int(m[2]), int(m[3]), int(m[4] or 10 ** 6), m[5] is not None, int(tail[-1]) if tail else 0]


class Releases:
    """Folders data/releases/<version>/ with firmware/, nap.html (the flashing page) and source.tar.gz.
    Boards see only the one that was signed and published on the page."""

    def __init__(self, store, folder):
        self.store, self.folder = store, os.path.join(folder, "releases")

    def path(self, version, *name):
        return os.path.join(self.folder, version, *name)

    def editions(self, version):
        """{"canon/lbp2900": version.json} of one release, checked against its files."""
        out = {}
        root = self.path(version, "firmware")
        for brand in sorted(os.listdir(root)):
            for model in sorted(os.listdir(os.path.join(root, brand))):
                at = os.path.join(root, brand, model)
                with open(at + "/version.json", encoding="utf-8") as f:
                    info = json.load(f)
                with open(at + "/firmware.bin", "rb") as f:
                    data = f.read()
                if info["version"] != version or info["file"] != "firmware.bin" or info["size"] != len(data) or \
                        info["sha256"] != hashlib.sha256(data).hexdigest() or not PING["profile"].fullmatch(info["profile"]) or \
                        not all(os.path.isfile(os.path.join(at, p)) for p in PARTS):
                    raise ValueError("%s/%s does not match its version.json" % (brand, model))
                out[brand + "/" + model] = info
        if not out:
            raise ValueError("no firmware in this release")
        return out

    def add(self, stream):
        """One release from a .tar.gz; an already published version is never replaced."""
        os.makedirs(self.folder, mode=0o700, exist_ok=True)
        tmp = tempfile.mkdtemp(dir=self.folder, prefix=".new-")
        try:
            with tarfile.open(fileobj=stream, mode="r|gz") as t:
                t.extractall(tmp, filter="data")
            with open(tmp + "/VERSION", encoding="ascii") as f:
                version = f.read().strip()
            if not VERSION.fullmatch(version):
                raise ValueError("not a version: " + version)
            if any(not os.path.isfile(tmp + "/" + n) for n in ("nap.html", "source.tar.gz")):
                raise ValueError("nap.html or source.tar.gz is missing")
            if self.store.run("SELECT 1 FROM release WHERE version=?", version):
                raise ValueError(version + " has been published before: give the change a new version")
            old = self.path(version)
            keep = tempfile.mkdtemp(dir=self.folder, prefix=".old-")
            if os.path.isdir(old):
                os.rename(old, keep + "/r")
            os.rename(tmp, old)
            try:
                self.editions(version)
            except Exception:
                os.rename(old, tmp)
                if os.path.isdir(keep + "/r"):
                    os.rename(keep + "/r", old)
                raise
            finally:
                shutil.rmtree(keep, ignore_errors=True)
            return version
        finally:
            shutil.rmtree(tmp, ignore_errors=True)

    def versions(self):
        try:
            return [v for v in os.listdir(self.folder) if VERSION.fullmatch(v)]
        except FileNotFoundError:
            return []

    def live(self, channel):
        """{profile: version} that boards on this channel get; dev falls back to the released one."""
        rows = self.store.run("SELECT profile, version FROM live WHERE channel IN ('', ?) ORDER BY channel", channel)
        return {r["profile"]: r["version"] for r in rows}

    def find(self, channel, profile):
        """(folder, edition, version) of what this channel has for a profile, or None."""
        version = self.live(channel).get(profile)
        for edition, info in (self.editions(version) if version else {}).items():
            if info["profile"] == profile:
                return self.path(version, "firmware", *edition.split("/")), edition, version

    def signature(self, version, profile):
        r = self.store.run("SELECT sigs FROM release WHERE version=?", version)
        return json.loads(r[0][0]).get(profile, "") if r else ""

    def list(self):
        made = {r["version"]: r for r in self.store.run("SELECT version, at FROM release")}
        live = defaultdict(set)
        for r in self.store.run("SELECT channel, version FROM live"):
            live[r["version"]].add(r["channel"])
        out = []
        for v in self.versions():
            e = self.editions(v)
            first = next(iter(e.values()))
            out.append({"version": v, "released": first.get("released", ""), "notes": first.get("notes", ""),
                        "editions": {i["profile"]: i["sha256"] for i in e.values()},
                        "published": made[v]["at"] if v in made else None, "stable": "" in live[v], "dev": "dev" in live[v], "test": not RELEASED.fullmatch(v),
                        "added": int(os.path.getmtime(self.path(v)))})
        return sorted(out, key=lambda r: newer(r["version"]), reverse=True)

    def publish(self, version, channel, sigs):
        with self.store.lock:
            self.store.run("INSERT INTO release VALUES (?,?,?) ON CONFLICT(version) DO UPDATE SET sigs=excluded.sigs",
                           version, int(time.time()), json.dumps(sigs))
            for profile in sigs:
                self.store.run("INSERT INTO live VALUES (?,?,?) ON CONFLICT(channel, profile) DO UPDATE SET version=excluded.version",
                               channel, profile, version)

    def stop(self, version, channel):
        self.store.run("DELETE FROM live WHERE version=? AND channel=?", version, channel)


class Limit:
    """At most `most` events per key in `seconds`."""

    def __init__(self, most, seconds):
        self.most, self.seconds = most, seconds
        self.seen, self.lock = defaultdict(deque), threading.Lock()

    def full(self, key, add=True):
        now = time.monotonic()
        with self.lock:
            if len(self.seen) > 10000:
                for k in [k for k, q in self.seen.items() if not q or q[-1] < now - self.seconds]:
                    del self.seen[k]
            q = self.seen[key]
            while q and q[0] < now - self.seconds:
                q.popleft()
            if len(q) >= self.most:
                return True
            if add:
                q.append(now)
            return False


ID = re.compile(r"[0-9A-F]{12}")
CODE = re.compile(r"PA1\.[A-Za-z0-9_-]{86}")
PING = {
    "id": ID,
    "token": re.compile(r"[0-9a-f]{32}"),
    "version": re.compile(r"[0-9A-Za-z./_-]{1,31}"),
    "profile": re.compile(r"[a-z0-9_]{1,16}"),
}


def text(d, key, most):
    v = d.get(key)
    return v if isinstance(v, str) and len(v) <= most else None


class Handler(BaseHTTPRequestHandler):
    server_version = "PhucAn"
    sys_version = ""
    timeout = 20            # a client that stops halfway
    store = None
    releases = None
    ip_header = ""
    secure = True
    finds = Limit(20, 300)
    pings, wrong, wrong_all = Limit(120, 60), Limit(6, 900), Limit(60, 900)

    def log_message(self, fmt, *args):
        pass                # no addresses kept

    # --- answers
    def send(self, status, body, kind="application/json", extra=(), csp=CSP):
        if not isinstance(body, bytes):
            body = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(status)
        for k, v in (("Content-Type", kind), ("Content-Length", str(len(body))), ("Cache-Control", "no-store"),
                     ("X-Content-Type-Options", "nosniff"), ("Referrer-Policy", "no-referrer"),
                     ("Content-Security-Policy", csp),
                     *extra):
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def send_file(self, path, kind, extra=()):
        with open(path, "rb") as f:
            self.send_response(200)
            # no-store also keeps the tunnel's cache from mixing two releases
            for k, v in (("Content-Type", kind), ("Content-Length", str(os.fstat(f.fileno()).st_size)), ("Cache-Control", "no-store"),
                         ("X-Content-Type-Options", "nosniff"), *extra):
                self.send_header(k, v)
            self.end_headers()
            if self.command != "HEAD":
                shutil.copyfileobj(f, self.wfile, 65536)

    def fail(self, status, message):
        self.send(status, {"message": message})

    # --- requests
    def ip(self):
        return (self.headers.get(self.ip_header) if self.ip_header else None) or self.client_address[0]

    def cookie(self):
        m = re.search(r"(?:^|;\s*)phucan=([\w-]{20,64})", self.headers.get("Cookie", ""))
        return m.group(1) if m else ""

    def signed_in(self):
        c = self.cookie()
        return bool(c) and bool(self.store.run("SELECT 1 FROM session WHERE token=? AND until>?", sha(c), int(time.time())))

    def body(self, most):
        """The JSON object sent, or None after answering with the reason."""
        if self.sent is None or len(self.sent) > most:
            return self.fail(413, "Dữ liệu quá lớn hoặc thiếu độ dài.")
        # other sites cannot send this type without asking first
        if self.headers.get_content_type() != "application/json":
            return self.fail(415, "Cần JSON.")
        try:
            d = json.loads(self.sent)
        except (ValueError, RecursionError):
            d = None
        return d if isinstance(d, dict) else self.fail(400, "Dữ liệu không hợp lệ.")

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        path = self.path.split("?")[0]
        if path in STATIC:
            name, kind = STATIC[path]
            with open(static_path(name), "rb") as f:
                return self.send(200, f.read(), kind)
        if path == "/api/me":
            return self.send(200, {"signedIn": self.signed_in(), "passwordSet": self.store.get("password") is not None})
        m = FIRMWARE.fullmatch(path)
        if m:
            return self.firmware(*m.groups())
        if path == "/nap":
            return self.flash_page()
        source = re.fullmatch(r"/api/source/(%s)" % VERSION.pattern, path)
        if not source and path not in ("/api/devices", "/api/key", "/api/devices.csv", "/api/releases"):
            return self.fail(404, "Không có trang này.")
        if not self.signed_in():
            return self.fail(401, "Cần đăng nhập.")
        if source:
            v = source.group(1)
            if v not in self.releases.versions():
                return self.fail(404, "Không có bản này.")
            return self.send_file(self.releases.path(v, "source.tar.gz"), "application/gzip",
                                  [("Content-Disposition", 'attachment; filename="phucan-print-%s-ma-nguon.tar.gz"' % v)])
        if path == "/api/releases":
            return self.send(200, {"releases": self.releases.list()})
        if path == "/api/key":
            key = self.store.get("key")
            return self.send(200, {"key": json.loads(key) if key else None})
        self.store.forget(int(time.time()))
        rows = [dict(r) for r in self.store.run(
            "SELECT id, installs, first_seen, last_seen, version, profile, pages_before+pages AS pages, note, code, code_at, channel, want, lan, wan"
            " FROM device ORDER BY coalesce(last_seen, code_at, 0) DESC")]
        if path == "/api/devices":
            return self.send(200, {"now": int(time.time()), "devices": rows, "live": {c or "stable": self.releases.live(c) for c in ("", "dev")}})
        out = io.StringIO()
        w = csv.writer(out)
        w.writerow(["Mã máy", "Ghi chú", "Bản nạp", "Phiên bản", "Kênh", "Số trang", "Số lần cài", "Thấy lần đầu", "Thấy gần nhất", "Kích hoạt lúc", "IP trong mạng", "IP mạng ngoài"])
        day = lambda t: time.strftime("%Y-%m-%d %H:%M", time.gmtime(t + 7 * 3600)) if t else ""
        # a note that starts like a formula must stay text in Excel
        safe = lambda s: "'" + s if s[:1] in "=+-@\t\r" and s else s
        for r in rows:
            w.writerow([r["id"], safe(r["note"]), r["profile"], r["version"], r["channel"] or "chính thức", r["pages"], r["installs"],
                        day(r["first_seen"]), day(r["last_seen"]), day(r["code_at"]), r["lan"], r["wan"]])
        self.send(200, out.getvalue().encode("utf-8-sig"), "text/csv; charset=utf-8",
                  [("Content-Disposition", 'attachment; filename="mach-phuc-an.csv"')])

    def do_POST(self):
        path = self.path.split("?")[0]
        # read it before any answer: closing with data unread can lose the answer
        try:
            n = int(self.headers.get("Content-Length", ""))
        except ValueError:
            n = -1
        self.sent = self.rfile.read(n) if 0 <= n <= 8192 else None
        if path == "/v1/ping":
            return self.ping()
        if path == "/api/find":
            return self.find()
        if path == "/api/login":
            return self.login()
        if path == "/api/setup":
            return self.set_password()
        actions = {"/api/logout": self.logout, "/api/key": self.save_key, "/api/device": self.save_device, "/api/device/delete": self.delete_device,
                   "/api/release": self.publish}
        if path not in actions:
            return self.fail(404, "Không có trang này.")
        if not self.signed_in():
            return self.fail(401, "Cần đăng nhập.")
        d = self.body(8192)
        if d is not None:
            actions[path](d)

    # --- boards
    def ping(self):
        if self.pings.full(self.ip()):
            return self.fail(429, "slow down")
        d = self.body(1024)
        if d is None:
            return
        pages = d.get("pages")
        if type(pages) is not int or not 0 <= pages <= 10 ** 8 or \
                not all(isinstance(d.get(k), str) and r.fullmatch(d[k]) for k, r in PING.items()):
            return self.fail(400, "bad report")
        dev = self.store.ping(d, int(time.time()), self.ip())
        if dev is None:
            return self.fail(507, "full")
        out = {"ok": True, "channel": dev["channel"] or "stable"}
        if dev["code"]:
            out["code"] = dev["code"]
        other = dev["want"] and self.releases.find(dev["channel"], dev["want"])
        if other:
            out.update(profile=dev["want"], edition=other[1])
        self.send(200, out)

    # --- anyone: the boards on the visitor's own network
    def find(self):
        """Boards are seen over IPv4 only. A visitor on IPv6 says which IPv4 address a STUN server saw (static/tim.js); that
        could be someone else's, so an answer holds no more than opens the board's page from inside its network."""
        try:
            a = ipaddress.ip_address(self.ip())
        except ValueError:
            return self.fail(400, "Không rõ địa chỉ mạng.")
        v6 = a.version == 6
        if self.finds.full(str(ipaddress.ip_network("%s/64" % a, strict=False)) if v6 else str(a)):
            return self.fail(429, "Tìm quá nhiều lần. Chờ vài phút rồi thử lại.")
        d = self.body(256)
        if d is None:
            return
        wan = public_ip4(d.get("ip4")) if v6 else str(a)
        rows = self.store.near(wan, int(time.time())) if wan else []
        self.send(200, {"v6": v6, "boards": [{"name": board_name(r["id"]), "ip": r["lan"]} for r in rows]})

    def firmware(self, dev, edition, name):
        for profile, version in self.releases.live("dev" if dev else "").items():
            at = self.releases.path(version, "firmware", *edition.split("/"), "version.json")
            if os.path.isfile(at):
                with open(at, encoding="utf-8") as f:
                    if json.load(f)["profile"] == profile:
                        break
        else:
            return self.fail(404, "Chưa có bản nào được phát hành.")
        at = os.path.join(os.path.dirname(at), name)
        if name != "version.json":
            return self.send_file(at, "application/octet-stream")
        with open(at, encoding="utf-8") as f:
            info = json.load(f)
        info["sig"] = self.releases.signature(version, info["profile"])
        self.send(200, info)

    # --- the shop
    def flash_page(self):
        """The page that flashes boards over USB, for the shop: the scripts in it are exactly the release's."""
        version = max(self.releases.live("").values(), key=newer, default=None)
        if not self.signed_in() or not version:
            return self.send(303, b"", "text/plain", [("Location", "/")])
        with open(self.releases.path(version, "nap.html"), "rb") as f:
            page = f.read()
        scripts = " ".join("'sha256-%s'" % base64.b64encode(hashlib.sha256(s).digest()).decode()
                           for s in re.findall(rb"<script>(.*?)</script>", page, re.S))
        # http: after flashing it looks for the board in the local network
        self.send(200, page, "text/html; charset=utf-8", csp="default-src 'none'; script-src %s; style-src 'unsafe-inline'; img-src 'self' data: http:;"
                  " connect-src 'self' http: data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'" % scripts)

    def publish(self, d):
        """The signatures are made in the browser, over the hashes this server listed. stop: boards no longer find it."""
        version, channel, sigs = text(d, "version", 32), d.get("channel"), d.get("sigs")
        if channel not in ("", "dev"):
            return self.fail(400, "Dữ liệu không hợp lệ.")
        if version not in self.releases.versions():
            return self.fail(404, "Không có bản này.")
        if d.get("stop") is True:
            self.releases.stop(version, channel)
            return self.send(200, {"ok": True})
        if not channel and not RELEASED.fullmatch(version):
            return self.fail(400, "Bản thử chỉ phát được cho kênh dev.")
        need = {i["profile"] for i in self.releases.editions(version).values()}
        if not isinstance(sigs, dict) or set(sigs) != need or not all(isinstance(s, str) and CODE.fullmatch(s) for s in sigs.values()):
            return self.fail(400, "Thiếu chữ ký.")
        self.releases.publish(version, channel, sigs)
        self.send(200, {"ok": True})

    def too_many(self):
        # look first: only wrong answers count
        if self.wrong.full(self.ip(), add=False) or self.wrong_all.full("", add=False):
            self.fail(429, "Sai quá nhiều lần. Đợi 15 phút rồi thử lại.")
            return True
        return False

    def count_wrong(self):
        self.wrong.full(self.ip())
        self.wrong_all.full("")

    def start_session(self):
        c = secrets.token_urlsafe(32)
        now = int(time.time())
        self.store.run("DELETE FROM session WHERE until<?", now)
        self.store.run("INSERT INTO session VALUES (?,?)", sha(c), now + SESSION_S)
        self.send(200, {"ok": True}, extra=[("Set-Cookie", "phucan=%s; Path=/; Max-Age=%d; HttpOnly; SameSite=Strict%s" %
                                             (c, SESSION_S, "; Secure" if self.secure else ""))])

    def login(self):
        d = self.body(1024)
        if d is None or self.too_many():
            return
        kept, given = self.store.get("password"), text(d, "password", 200)
        if not kept or not given or not hmac.compare_digest(hash_password(given, bytes.fromhex(kept.split(":")[0])), kept):
            self.count_wrong()
            return self.fail(403, "Sai mật khẩu.")
        self.start_session()

    def set_password(self):
        d = self.body(1024)
        if d is None or self.too_many():
            return
        code, password = text(d, "code", 100) or "", text(d, "password", 200) or ""
        if len(password) < 10:
            return self.fail(400, "Mật khẩu cần ít nhất 10 ký tự.")
        with self.store.lock:
            kept = json.loads(self.store.get("setup") or "[\"\", 0]")
            good = kept[1] > time.time() and hmac.compare_digest(sha(code), kept[0])
            if good:                    # works once
                self.store.drop("setup")
                self.store.put("password", hash_password(password))
                self.store.run("DELETE FROM session")
        if not good:
            self.count_wrong()
            return self.fail(403, "Link đặt mật khẩu đã dùng rồi hoặc quá 24 giờ.")
        self.start_session()

    def logout(self, d):
        self.store.run("DELETE FROM session WHERE token=?", sha(self.cookie()))
        self.send(200, {"ok": True}, extra=[("Set-Cookie", "phucan=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict")])

    def save_key(self, d):
        s = d.get("secret")
        if d.get("kind") != "phucan-print-key-1" or not re.fullmatch(r"04[0-9a-f]{128}", text(d, "public", 130) or "") or \
                not isinstance(s, dict) or not all(re.fullmatch(r"[A-Za-z0-9+/=]{8,2000}", text(s, k, 2000) or "") for k in ("salt", "iv", "data")):
            return self.fail(400, "Tệp khóa không hợp lệ.")
        key = {"kind": d["kind"], "public": d["public"], "secret": {k: s[k] for k in ("salt", "iv", "data")}}
        with self.store.lock:
            # boards in use know the public key: another one would make every new code useless
            if self.store.get("key"):
                return self.fail(409, "Server đã có khóa.")
            self.store.put("key", json.dumps(key))
        self.send(200, {"ok": True})

    def save_device(self, d):
        id_, note, code = text(d, "id", 12) or "", d.get("note"), d.get("code")
        channel, want = d.get("channel"), d.get("want")
        if channel not in (None, "", "dev") or (want is not None and want != "" and want not in self.releases.live(channel or "")):
            return self.fail(400, "Kênh này chưa có bản cho loại máy in đó.")
        if not ID.fullmatch(id_) or (note is not None and text(d, "note", 200) is None) or \
                (code is not None and not CODE.fullmatch(text(d, "code", 90) or "")):
            return self.fail(400, "Dữ liệu không hợp lệ.")
        with self.store.lock:
            self.store.run("INSERT OR IGNORE INTO device (id) VALUES (?)", id_)
            if note is not None:
                self.store.run("UPDATE device SET note=? WHERE id=?", note.strip(), id_)
            if channel is not None:
                self.store.run("UPDATE device SET channel=?, want=? WHERE id=?", channel, want or "", id_)
            if code is not None:
                self.store.run("UPDATE device SET code=?, code_at=? WHERE id=?", code, int(time.time()), id_)
        self.send(200, {"ok": True})

    def delete_device(self, d):
        self.store.run("DELETE FROM device WHERE id=?", text(d, "id", 12) or "")
        self.send(200, {"ok": True})


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="do", required=True)
    s = sub.add_parser("serve")
    s.add_argument("--host", default="127.0.0.1")
    s.add_argument("--port", type=int, default=8787)
    s.add_argument("--ip-header", default="", help="header in which the tunnel or proxy puts the visitor's address")
    s.add_argument("--no-secure-cookie", action="store_true", help="only to try it over http")
    sub.add_parser("setup-code")
    sub.add_parser("add-release")
    sub.add_parser("backup").add_argument("file")
    a = p.parse_args()
    store = Store(DATA)
    if a.do == "setup-code":
        print("/#setup=" + store.new_setup_code())
        return
    releases = Releases(store, DATA)
    if a.do == "add-release":
        print("added " + releases.add(sys.stdin.buffer) + ": publish it on the page")
        return
    if a.do == "backup":
        os.close(os.open(a.file, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600))
        with sqlite3.connect(a.file) as out:
            store.db.backup(out)
        return
    Handler.store, Handler.releases, Handler.ip_header, Handler.secure = store, releases, a.ip_header, not a.no_secure_cookie
    ThreadingHTTPServer.daemon_threads = True
    ThreadingHTTPServer.request_queue_size = 64
    httpd = ThreadingHTTPServer((a.host, a.port), Handler)
    print("listening on %s:%d" % (a.host, a.port), file=sys.stderr, flush=True)
    httpd.serve_forever()


if __name__ == "__main__":
    main()
