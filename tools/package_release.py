#!/usr/bin/env python3
"""One release for the management server (docs/MANAGE.md): the packaged firmware/ of every
edition, the flashing page and the source code of exactly this commit.

  tools/package_release.py OUT.tar.gz      then: server.py add-release < OUT.tar.gz
  tools/package_release.py OUT.tar.gz --from DIR   only the editions packaged in DIR (brand/model/),
                                           for the dev channel; the version is theirs, 3.0.0-RC9-L3250.1
"""
import io
import json
import re
import subprocess
import sys
import tarfile
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FILES = ("bootloader.bin", "partitions.bin", "ota_data_initial.bin", "firmware.bin", "version.json")


def main():
    if len(sys.argv) not in (2, 4) or (len(sys.argv) == 4 and sys.argv[2] != "--from"):
        raise SystemExit(__doc__)
    git = lambda *a: subprocess.run(["git", *a], cwd=ROOT, check=True, capture_output=True).stdout
    # whoever has the firmware may ask for its source: it must be this commit, with nothing left out
    if git("status", "--porcelain"):
        raise SystemExit("Commit everything first: the source of a release is the commit it is made from")
    version = re.search(r'set\(PROJECT_VER "([^"]+)"\)', (ROOT / "CMakeLists.txt").read_text(encoding="utf-8"))[1]
    root = Path(sys.argv[3]) if len(sys.argv) == 4 else ROOT / "firmware"
    editions = sorted(root.glob("*/*/version.json"))
    if not editions:
        raise SystemExit(f"No packaged firmware in {root}")
    if len(sys.argv) == 4:
        version = json.loads(editions[0].read_text(encoding="utf-8"))["version"]
    for v in editions:
        if json.loads(v.read_text(encoding="utf-8"))["version"] != version:
            raise SystemExit(f"{v.parent} is not {version}: build and package it first")
    with tempfile.TemporaryDirectory() as t, tarfile.open(sys.argv[1], "w:gz", compresslevel=6) as out:
        def add(name, data):
            i = tarfile.TarInfo(name)
            i.size, i.mode = len(data), 0o644
            out.addfile(i, io.BytesIO(data))
        add("VERSION", version.encode())
        subprocess.run(["node", "flasher/build.mjs", t + "/nap.html", "--no-firmware"], cwd=ROOT, check=True)
        add("nap.html", Path(t, "nap.html").read_bytes())
        add("source.tar.gz", git("archive", "--format=tar.gz", f"--prefix=phucan-print-{version}/", "HEAD", "--", ".", ":!firmware", ":!docs/index.html"))
        for v in editions:
            for name in FILES:
                add(f"firmware/{v.parent.parent.name}/{v.parent.name}/{name}", (v.parent / name).read_bytes())
    print(sys.argv[1], version, len(editions), "editions")


if __name__ == "__main__":
    main()
