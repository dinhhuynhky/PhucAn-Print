"""The management server (manage/server.py) over HTTP: reports, sign-in, codes."""
import http.client
import json
import os
import subprocess
import sys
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
    return req("POST", "/v1/ping", d, ip=k.pop("ip", "9.9.9.9"))[:2]


try:
    for _ in range(100):
        try:
            req("GET", "/api/me")
            break
        except OSError:
            time.sleep(0.05)
    # nothing without signing in
    for m, p in (("GET", "/api/devices"), ("GET", "/api/key"), ("GET", "/api/devices.csv"), ("POST", "/api/key"), ("POST", "/api/device"), ("POST", "/api/device/delete"), ("POST", "/api/logout")):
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
    assert ping() == (200, {"ok": True})
    assert ping(pages=12)[0] == 200
    d, = dev()
    assert (d["pages"], d["installs"], d["version"], d["code"]) == (12, 1, "3.0.0-RC5", "") and "token" not in d
    ping(token="b" * 32, pages=1)       # erased and set up again: earlier pages are kept
    assert (dev()[0]["pages"], dev()[0]["installs"]) == (13, 2)
    for bad in ({"id": "3c8427ab01ff"}, {"id": "<b>"}, {"pages": -1}, {"pages": True}, {"pages": 1e3}, {"pages": "5"}, {"version": "<script>"}, {"version": "1\n"}, {"token": ""}, {"profile": None}):
        assert ping(**bad)[0] == 400, bad
    assert req("POST", "/v1/ping", raw=b"[" * 1000)[0] == 400
    assert req("POST", "/v1/ping", raw=b"{" + b" " * 2000)[0] == 413

    # codes reach the board, also when made before its first report
    key = {"kind": "phucan-print-key-1", "public": "04" + "ab" * 64, "secret": {"salt": "AAAAAAAA", "iv": "AAAAAAAA", "data": "AAAAAAAA"}}
    assert req("POST", "/api/key", {**key, "public": "x"}, cookie)[0] == 400
    assert req("POST", "/api/key", key, cookie)[0] == 200 and req("POST", "/api/key", key, cookie)[0] == 409
    assert req("GET", "/api/key", cookie=cookie)[1]["key"] == key
    c = "PA1." + "A" * 86
    assert req("POST", "/api/device", {"id": "0011223344AA", "code": c, "note": " =1+1 "}, cookie)[0] == 200
    assert req("POST", "/api/device", {"id": "0011223344AA", "code": "PA1.x"}, cookie)[0] == 400
    assert ping(id="0011223344AA") == (200, {"ok": True, "code": c})
    assert ping() == (200, {"ok": True})
    sheet = req("GET", "/api/devices.csv", cookie=cookie)[1].decode("utf-8-sig")
    assert "'=1+1" in sheet and "3C8427AB01FF" in sheet
    assert req("POST", "/api/device/delete", {"id": "0011223344AA"}, cookie)[0] == 200 and len(dev()) == 1
    # one address cannot flood it
    assert 429 in [req("POST", "/v1/ping", {}, ip="4.4.4.4")[0] for _ in range(130)]

    copy = env["PHUCAN_DATA"] + "/copy.db"
    subprocess.run(SRV + ["backup", copy], env=env, check=True)
    assert os.path.getsize(copy) > 4096 and os.stat(copy).st_mode & 0o077 == 0
    assert b"m\xe1\xba\xadt kh\xe1\xba\xa9u" not in open(copy, "rb").read()
    assert req("POST", "/api/logout", {}, cookie)[0] == 200 and req("GET", "/api/devices", cookie=cookie)[0] == 401
    print("Management server: sign-in, reports, codes, limits, backup passed")
finally:
    srv.terminate()
