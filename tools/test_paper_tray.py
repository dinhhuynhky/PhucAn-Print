#!/usr/bin/env python3
"""LBP3300 cassettes, from the IPP job to the CAPT page command of a simulated printer."""
import json
import os
from pathlib import Path
import re
import socket
import struct
import subprocess
import time

from test_capt_ipp import ROOT, attribute, ipp, white_urf
import http.client


def member(name, tag, value):
    return attribute(0x4a, '', name) + attribute(tag, '', value)


def media_col(source, width=21000, height=29700):
    """As clients send it: media-size, a nested collection, before media-source."""
    size = (member('x-dimension', 0x21, struct.pack('>i', width)) +
            member('y-dimension', 0x21, struct.pack('>i', height)))
    return (attribute(0x34, 'media-col', '') + attribute(0x4a, '', 'media-size') + attribute(0x34, '', '') + size +
            attribute(0x37, '', '') + member('media-source', 0x44, source) + attribute(0x37, '', ''))


def request(port, op, job=b'', document=b'', operation=b''):
    body = struct.pack('>BBHI', 2, 0, op, 7) + b'\x01'
    body += attribute(0x47, 'attributes-charset', 'utf-8') + attribute(0x48, 'attributes-natural-language', 'en')
    body += attribute(0x45, 'printer-uri', f'ipp://localhost:{port}/ipp/print')
    body += operation
    if job:
        body += b'\x02' + job
    conn = http.client.HTTPConnection('127.0.0.1', port, timeout=60)
    conn.request('POST', '/ipp/print', body + b'\x03' + document, {'Content-Type': 'application/ipp'})
    data = conn.getresponse().read()
    conn.close()
    status = struct.unpack('>H', data[2:4])[0]
    assert status == 0, hex(status)
    return data


def state(port):
    conn = http.client.HTTPConnection('127.0.0.1', port, timeout=10)
    conn.request('GET', '/api/state')
    return json.loads(conn.getresponse().read())['printer']


def run(driver, default, check, **extra):
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        port = s.getsockname()[1]
    env = dict(os.environ, PRINTER_DRIVER=driver, **extra, ASAN_OPTIONS='detect_leaks=0')
    if default is not None:
        env['PRINTER_TRAY'] = str(default)
    log = ROOT / f'host/out/tray-{driver}-{default}.log'
    log.parent.mkdir(exist_ok=True)
    with log.open('w') as out:
        server = subprocess.Popen([str(ROOT / 'host/airprint_host'), str(port)], cwd=ROOT / 'host', env=env,
                                  stdout=out, stderr=out)
        try:
            for _ in range(100):
                assert server.poll() is None, 'server exited'
                try:
                    with socket.create_connection(('127.0.0.1', port), timeout=.2):
                        break
                except OSError:
                    time.sleep(.1)
            check(port)
            time.sleep(.3)
        finally:
            server.terminate()
            server.wait(timeout=5)
    return [int(x) for x in re.findall(r'PaperSrc (\d+)', log.read_text())]


A4 = white_urf(1, dpi=300, width=2480, height=3508)
DL = white_urf(1, dpi=300, width=1299, height=2598)
FMT = attribute(0x49, 'document-format', 'image/urf')


def jobs(port):
    data = ipp(port, 0x0b)[1]
    assert b'media-source-supported' in data and b'tray-1' in data and b'tray-2' in data
    for source in ('auto', 'tray-1', 'tray-2', 'tray-9'):
        request(port, 2, media_col(source), A4, FMT)
    request(port, 2, b'', A4, FMT)                              # names no source at all
    request(port, 2, media_col('tray-2', 11000, 22000), DL, FMT)    # an envelope
    # the tray comes with Create-Job, the pages with Send-Document (iPhone, Windows)
    data = request(port, 5, media_col('tray-2'))
    at = data.index(b'job-id') + 6
    job_id = data[at + 2:at + 6]
    request(port, 6, b'', A4, attribute(0x21, 'job-id', job_id) + FMT + attribute(0x22, 'last-document', b'\x01'))
    got = state(port)['jobs']       # the tray and page people see, newest first
    assert [j['tray'] for j in got[:2]] == [2, 0] and all(j['page'] == j['pages'] == 1 for j in got), got


def jam(port):
    assert 'fault' not in state(port)
    status = ipp(port, 2, A4, dpi=300)[0]
    assert status >= 0x500, hex(status)
    got = state(port)
    assert got['fault'] == 'media-jam-error' and got['jobs'][0]['state'] == 'aborted', got
    assert ipp(port, 2, A4, dpi=300)[0] == 0
    assert 'fault' not in state(port)       # gone with the next good print


def plain(port):
    assert b'tray-1' not in ipp(port, 0x0b)[1]
    request(port, 2, media_col('tray-2'), A4, FMT)
    assert 'tray' not in state(port)['jobs'][0]


def main():
    got = run('canon-lbp3300', 0, jobs)
    assert got == [0, 1, 2, 0, 0, 0, 2], got
    got = run('canon-lbp3300', 1, jobs)
    assert got == [1, 1, 2, 1, 1, 0, 2], got
    got = run('canon-lbp3300', None, jobs)      # a board nobody has set: the main cassette
    assert got == [1, 1, 2, 1, 1, 0, 2], got
    got = run('canon-lbp2900', 2, plain)
    assert got == [0], got
    run('canon-lbp3300', None, jam, PRINTER_JAM='1')
    print('Paper trays: PASS: LBP3300 per job, by default, Create-Job + Send-Document, envelopes; LBP2900 unchanged; a jam is reported')


if __name__ == '__main__':
    main()
