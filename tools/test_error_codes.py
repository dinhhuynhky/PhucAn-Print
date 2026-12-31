#!/usr/bin/env python3
"""The error codes: one table for everybody, and a failed print always has one."""
import http.client
import json
import re
import subprocess
import sys

from test_capt_ipp import ROOT, ipp
from test_paper_tray import A4, run, state


def errors(port):
    conn = http.client.HTTPConnection('127.0.0.1', port, timeout=10)
    conn.request('GET', '/api/errors')
    return json.loads(conn.getresponse().read())['errors']


def fails_with(code, document=A4, status=0x500):
    def check(port):
        assert errors(port) == [] and 'code' not in state(port)
        got = ipp(port, 2, document, dpi=300)[0]
        assert got >= status, hex(got)
        now = state(port)
        assert now['fault'] == code and now['jobs'][0]['code'] == code, now
        first = errors(port)[0]
        assert first['code'] == code and first['count'] == 1 and first['detail'] == now['faultDetail'] != '', first
        assert ipp(port, 2, A4, dpi=300)[0] == 0
        now = state(port)
        assert 'fault' not in now and 'code' not in now['jobs'][0], now     # over with the next good print
        assert errors(port)[0]['code'] == code                              # but remembered
    return check


def main():
    subprocess.run([sys.executable, str(ROOT / 'tools/gen_error_codes.py'), '--check'], check=True)
    codes = {e['code'] for e in json.loads((ROOT / 'components/airprint/error_codes.json').read_text(encoding='utf-8'))}
    used = set()
    for folder in ('src', 'components'):
        for f in (ROOT / folder).rglob('*.c'):
            if f.name != 'test_sheet_data.c' and f.name != 'web_assets.c':
                used |= set(re.findall(r'"([EW]\d\d)"', f.read_text(encoding='utf-8')))
    assert used <= codes, f'not in the table: {used - codes}'
    reasons = {'E02', 'E03', 'E04', 'E05', 'E06', 'W01'}    # come from their IPP keyword
    assert codes <= used | reasons, f'nothing reports {codes - used - reasons}'

    lbp = 'canon-lbp2900'
    run(lbp, None, fails_with('E11'), PRINTER_ENG='0002')
    run(lbp, None, fails_with('E05'), PRINTER_ENG='2000')
    run(lbp, None, fails_with('E06'), PRINTER_GONE='20')     # this host has no USB layer to say more
    run(lbp, None, fails_with('E31', b'not a raster document' * 100, 0x400))
    run(lbp, None, fails_with('E32', A4[:len(A4) // 2], 0x400))
    print('Error codes: PASS: table in step, every code has a source, failed prints show and keep theirs')


if __name__ == '__main__':
    main()
