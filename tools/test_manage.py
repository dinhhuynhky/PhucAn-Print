"""The management server (manage/server.py) over HTTP: reports, sign-in, codes."""
import hashlib
import http.client
import io
import json
import os
import subprocess
import sys
import tarfile
import tempfile
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 18787
env = dict(os.environ, PHUCAN_DATA=tempfile.mkdtemp())
SRV = [sys.executable, ROOT + "/manage/server.py"]
srv = subprocess.Popen(SRV + ["serve", "--port", str(PORT), "--ip-header", "X-Ip"], env=env)


def req(method, path, body=None, cookie="", ip="1.1.1.1", kind="application/json", raw=None):
    c = http.client.HTTPConnection("127.0.0.1", PORT, timeout=10)
    data = raw if raw is not None else json.dumps(body).encode() if body is not None else None
    c.request(method, path, data, {"Content-Type": kind, "Cookie": cookie, "X-Ip": ip})
    r = c.getresponse()
    out = r.read()
    try:
        out = json.loads(out)
    except ValueError:
        pass
    return r.status, out, (r.getheader("Set-Cookie") or "").split(";")[0]


def ping(**k):
    d = {"id": "3C8427AB01FF", "token": "a" * 32, "version": "3.0.0-RC5", "profile": "canon", "pages": 5, **k}
    return req("POST", "/v1/ping", d, ip="9.9.9.9")[:2]


try:
    for _ in range(100):
        try:
            req("GET", "/api/me")
            break
        except OSError:
            time.sleep(0.05)
    # nothing without signing in
    for m, p in (("GET", "/api/devices"), ("GET", "/api/key"), ("GET", "/api/devices.csv"), ("GET", "/api/releases"), ("GET", "/api/source/3.0.0-RC6"), ("POST", "/api/release"), ("POST", "/api/key"), ("POST", "/api/device"), ("POST", "/api/device/delete"), ("POST", "/api/logout")):
        assert req(m, p, {} if m == "POST" else None)[0] == 401, p
    assert req("GET", "/api/me")[1] == {"signedIn": False, "passwordSet": False}
    assert req("GET", "/../server.py")[0] == 404 and req("GET", "/data/phucan.db")[0] == 404
    assert req("POST", "/api/login", {"password": ""}, ip="2.2.2.2")[0] == 403      # no password yet

    link = subprocess.run(SRV + ["setup-code"], env=env, capture_output=True, text=True, check=True).stdout.strip()
    code = link.split("=")[1]
    assert req("POST", "/api/setup", {"code": code, "password": "ngắn"})[0] == 400
    assert req("POST", "/api/setup", {"code": code + "x", "password": "mật khẩu dài 1"})[0] == 403
    st, _, cookie = req("POST", "/api/setup", {"code": code, "password": "mật khẩu dài 1"})
    assert st == 200 and cookie.startswith("phucan=")
    assert req("POST", "/api/setup", {"code": code, "password": "mật khẩu dài 2"})[0] == 403, "works once"
    assert req("POST", "/api/login", {"password": "mật khẩu dài 1"})[0] == 200
    for _ in range(6):
        assert req("POST", "/api/login", {"password": "sai"}, ip="3.3.3.3")[0] == 403
    assert req("POST", "/api/login", {"password": "mật khẩu dài 1"}, ip="3.3.3.3")[0] == 429
    assert req("POST", "/api/device", raw=b'{"id":"3C8427AB01FF"}', kind="text/plain", cookie=cookie)[0] == 415, "another site's form"

    # boards
    dev = lambda: req("GET", "/api/devices", cookie=cookie)[1]["devices"]
    assert ping() == (200, {"ok": True, "channel": "stable"})
    assert ping(pages=12)[0] == 200
    d, = dev()
    assert (d["pages"], d["installs"], d["version"], d["code"]) == (12, 1, "3.0.0-RC5", "") and "token" not in d
    ping(token="b" * 32, pages=1)       # erased and set up again: earlier pages are kept
    assert (dev()[0]["pages"], dev()[0]["installs"]) == (13, 2)
    for bad in ({"id": "3c8427ab01ff"}, {"id": "<b>"}, {"pages": -1}, {"pages": True}, {"pages": 1e3}, {"pages": "5"}, {"version": "<script>"}, {"version": "1\n"}, {"token": ""}, {"profile": None}):
        assert ping(**bad)[0] == 400, bad
    assert req("POST", "/v1/ping", raw=b"[" * 1000)[0] == 400
    assert req("POST", "/v1/ping", raw=b"{" + b" " * 2000)[0] == 413

    # the finder: only boards on the visitor's public address, and only their name and LAN address
    find = lambda ip, body={}: req("POST", "/api/find", body, ip=ip)
    assert find("9.9.9.9")[1] == {"v6": False, "boards": []} and dev()[0]["wan"] == "", "older firmware: no address kept"
    ping(token="b" * 32, pages=1, ip="192.168.1.17")
    assert find("9.9.9.9")[1] == {"v6": False, "boards": [{"name": "0100", "ip": "192.168.1.17"}]}
    assert find("8.8.4.4")[1]["boards"] == [] and find("8.8.4.4", {"ip4": "9.9.9.9"})[1]["boards"] == [], "IPv4 visitors cannot name another"
    assert find("2405:4800::1")[1] == {"v6": True, "boards": []} and len(find("2405:4800::1", {"ip4": "9.9.9.9"})[1]["boards"]) == 1
    assert find("2405:4800::1", {"ip4": "192.168.1.1"})[1]["boards"] == [] and find("2405:4800::1", {"ip4": 5})[1]["boards"] == []
    for lan in ("8.8.8.8", "127.0.0.1", "0.0.0.0", "<b>", 5, "192.168.1.17/x"):
        assert ping(token="b" * 32, pages=1, ip=lan)[0] == 200 and dev()[0]["lan"] == dev()[0]["wan"] == "", lan
    assert [find("2405:4800:0:0:%x::1" % i)[0] for i in range(20)][-1] == 429, "one /64 is one visitor"
    assert req("GET", "/tim")[0] == 200 and req("GET", "/tim.js")[0] == 200

    # codes reach the board, also when made before its first report
    key = {"kind": "phucan-print-key-1", "public": "04" + "ab" * 64, "secret": {"salt": "AAAAAAAA", "iv": "AAAAAAAA", "data": "AAAAAAAA"}}
    assert req("POST", "/api/key", {**key, "public": "x"}, cookie)[0] == 400
    assert req("POST", "/api/key", key, cookie)[0] == 200 and req("POST", "/api/key", key, cookie)[0] == 409
    assert req("GET", "/api/key", cookie=cookie)[1]["key"] == key
    c = "PA1." + "A" * 86
    assert req("POST", "/api/device", {"id": "0011223344AA", "code": c, "note": " =1+1 "}, cookie)[0] == 200
    assert req("POST", "/api/device", {"id": "0011223344AA", "code": "PA1.x"}, cookie)[0] == 400
    assert ping(id="0011223344AA") == (200, {"ok": True, "channel": "stable", "code": c})
    assert ping() == (200, {"ok": True, "channel": "stable"})
    sheet = req("GET", "/api/devices.csv", cookie=cookie)[1].decode("utf-8-sig")
    assert "'=1+1" in sheet and "3C8427AB01FF" in sheet
    assert req("POST", "/api/device/delete", {"id": "0011223344AA"}, cookie)[0] == 200 and len(dev()) == 1
    # updates: boards see nothing until the shop has signed and published
    def release(version, fw=b"firmware", told=None, extra=(), profile="canon", edition="canon/lbp2900"):
        f = io.BytesIO()
        with tarfile.open(fileobj=f, mode="w:gz") as t:
            info = {"profile": profile, "model": edition.split("/")[1], "version": told or version, "file": "firmware.bin", "size": len(fw), "sha256": hashlib.sha256(fw).hexdigest(), "notes": "- Mới"}
            at = "firmware/%s/" % edition
            for n, b in [("VERSION", version.encode()), ("nap.html", b"<script>go()</script>"), ("source.tar.gz", b"source"), (at + "version.json", json.dumps(info).encode()),
                         (at + "firmware.bin", fw), (at + "bootloader.bin", b"b"), (at + "partitions.bin", b"p"), (at + "ota_data_initial.bin", b"o"), *extra]:
                i = tarfile.TarInfo(n)
                i.size = len(b)
                t.addfile(i, io.BytesIO(b))
        return subprocess.run(SRV + ["add-release"], env=env, input=f.getvalue(), capture_output=True).returncode

    fw = "/firmware/canon/lbp2900/"
    listed = lambda: req("GET", "/api/releases", cookie=cookie)[1]["releases"]
    assert listed() == [] and req("GET", fw + "version.json")[0] == 404
    assert release("3.0.0-RC9") == 0 and release("3.0.0-RC10") == 0
    assert release("3.0.0-RC11", told="3.0.0-RC9") and release("../x") and release("3.0.0-RC12", extra=[("../../escape", b"x")])
    assert [r["version"] for r in listed()] == ["3.0.0-RC10", "3.0.0-RC9"] and req("GET", fw + "version.json")[0] == 404
    assert req("GET", "/nap", cookie=cookie)[0] == 303
    good = {"version": "3.0.0-RC9", "channel": "", "sigs": {"canon": c}}
    for bad in ({"version": "3.0.0-RC9"}, {"version": "3.0.0-RC9", "channel": ""}, {**good, "channel": "x"}, {**good, "sigs": {}}, {**good, "sigs": {"canon": "x"}}, {**good, "sigs": {"hp": c}}, {**good, "version": "../x"}, {**good, "version": None}):
        assert req("POST", "/api/release", bad, cookie)[0] in (400, 404), bad
    assert req("POST", "/api/release", good, cookie)[0] == 200
    info = req("GET", fw + "version.json")[1]
    assert (info["version"], info["sig"]) == ("3.0.0-RC9", c) and req("GET", fw + "firmware.bin")[1] == b"firmware"
    assert release("3.0.0-RC9", b"changed"), "a published version stays as it is"
    assert release("3.0.0-RC10", b"changed") == 0
    for p in ("/firmware/canon/lbp2900/../../../nap.html", "/firmware/canon/lbp2900/source.tar.gz", "/firmware/canon/x/firmware.bin", "/firmware/../3.0.0-RC10/firmware.bin"):
        assert req("GET", p)[0] == 404, p
    assert req("GET", "/api/source/3.0.0-RC9", cookie=cookie)[1] == b"source" and req("GET", "/nap")[0] == 303
    assert req("GET", "/nap", cookie=cookie)[1] == b"<script>go()</script>"
    assert req("POST", "/api/release", {**good, "version": "3.0.0-RC10"}, cookie)[0] == 200 and req("GET", fw + "firmware.bin")[1] == b"changed"
    # the dev channel: only for the boards chosen, with its own versions and editions
    dfw = "/dev" + fw
    see = lambda p: req("GET", p + "version.json")[1].get("version")
    choose = lambda **k: req("POST", "/api/device", {"id": "3C8427AB01FF", **k}, cookie)[0]
    publish = lambda v, ch, prof="canon", **k: req("POST", "/api/release", {"version": v, "channel": ch, "sigs": {prof: c}, **k}, cookie)[0]
    assert see(dfw) == "3.0.0-RC10", "without a dev version it is the released one"
    assert release("3.0.0-RC10-L3250.1", b"trial", profile="standard", edition="standard/generic") == 0 and release("3.0.0-RC10-Khay.2", b"tray") == 0
    assert [r["version"] for r in listed()] == ["3.0.0-RC10-Khay.2", "3.0.0-RC10-L3250.1", "3.0.0-RC10", "3.0.0-RC9"]
    assert publish("3.0.0-RC10-Khay.2", "") == 400, "a test version never goes to everyone"
    assert publish("3.0.0-RC10-Khay.2", "dev") == 200 and publish("3.0.0-RC10-L3250.1", "dev", "standard") == 200
    assert see(dfw) == "3.0.0-RC10-Khay.2" and see(fw) == "3.0.0-RC10" and req("GET", dfw + "firmware.bin")[1] == b"tray"
    assert see("/dev/firmware/standard/generic/") == "3.0.0-RC10-L3250.1" and req("GET", "/firmware/standard/generic/version.json")[0] == 404
    assert choose(channel="x") == 400 and choose(channel="", want="standard") == 400 and choose(channel="dev", want="hp") == 400
    assert choose(channel="dev") == 200 and ping()[1] == {"ok": True, "channel": "dev"}
    assert choose(channel="dev", want="standard") == 200
    assert ping()[1] == {"ok": True, "channel": "dev", "profile": "standard", "edition": "standard/generic"}
    assert ping(profile="standard")[1] == {"ok": True, "channel": "dev"} and ping()[1] == {"ok": True, "channel": "dev"}, "another edition is ordered once"
    assert choose(note="x") == 200 and dev()[0]["channel"] == "dev", "a note leaves the channel"
    assert publish("3.0.0-RC10-Khay.2", "dev", stop=True) == 200 and see(dfw) == "3.0.0-RC10"
    assert choose(channel="") == 200 and ping()[1] == {"ok": True, "channel": "stable"}
    assert publish("3.0.0-RC10", "", stop=True) == 200 and req("GET", fw + "version.json")[0] == 404
    for p in ("/giay-phep", "/LICENSE.txt", "/NOTICE.txt", "/LICENSE-MIT.txt"):
        assert req("GET", p)[0] == 200, p
    # one address cannot flood it
    assert 429 in [req("POST", "/v1/ping", {}, ip="4.4.4.4")[0] for _ in range(130)]

    copy = env["PHUCAN_DATA"] + "/copy.db"
    subprocess.run(SRV + ["backup", copy], env=env, check=True)
    assert os.path.getsize(copy) > 4096 and os.stat(copy).st_mode & 0o077 == 0
    assert b"m\xe1\xba\xadt kh\xe1\xba\xa9u" not in open(copy, "rb").read()
    assert req("POST", "/api/logout", {}, cookie)[0] == 200 and req("GET", "/api/devices", cookie=cookie)[0] == 401
    print("Management server: sign-in, reports, codes, updates, dev channel, limits, backup passed")
finally:
    srv.terminate()
