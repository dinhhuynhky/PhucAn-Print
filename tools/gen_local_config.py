"""Generate src/local_config.h from .env.example (committed defaults) and .env
(git-ignored local settings, e.g. WiFi credentials). .env is created from
.env.example if missing.

Runs automatically before every PlatformIO build (extra_scripts in
platformio.ini); can also be run by hand: python3 tools/gen_local_config.py

Format: KEY=VALUE per line, '#' comments, optional quotes around VALUE.
Every key becomes `#define KEY "VALUE"`.
"""
import os
import re
import shutil

try:
    Import("env")  # noqa: F821  (PlatformIO / SCons)
    ROOT = env.subst("$PROJECT_DIR")  # noqa: F821
except NameError:
    ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

EXAMPLE_FILE = os.path.join(ROOT, ".env.example")
LOCAL_FILE = os.path.join(ROOT, ".env")
OUT_FILE = os.path.join(ROOT, "src", "local_config.h")

KEY_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")


def parse(path):
    values = {}
    with open(path, encoding="utf-8") as f:
        for n, raw in enumerate(f, 1):
            line = raw.strip()
            if not line or line.startswith("#"):
                continue
            if "=" not in line:
                raise SystemExit("%s:%d: expected KEY=VALUE" % (path, n))
            key, value = line.split("=", 1)
            key, value = key.strip(), value.strip()
            if key.startswith("export "):
                key = key[len("export "):].strip()
            if not KEY_RE.match(key):
                raise SystemExit("%s:%d: invalid key %r" % (path, n, key))
            if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
                value = value[1:-1]
            values[key] = value
    return values


def c_string(s):
    out = []
    for ch in s.encode("utf-8"):
        c = chr(ch)
        if c in '"\\':
            out.append("\\" + c)
        elif 0x20 <= ch < 0x7F and c != "?":   # '?' avoids trigraphs
            out.append(c)
        else:
            out.append("\\%03o" % ch)
    return '"' + "".join(out) + '"'


# The default printer name of each edition before it became PRINTER_NAME of
# .env.example for all. Phones and computers remember the printer by its name:
# boards already set up under one of these keep it (airprint_esp.c).
PROFILE_VALUES = {
    "canon": {"PRINTER_NAME_BEFORE": "Canon LBP2900 ESP 32"},
    "pixma": {"PRINTER_NAME_BEFORE": "Canon PIXMA USB ESP 32"},
    "hp": {"PRINTER_NAME_BEFORE": "HP LaserJet P1006 ESP 32"},
    "hp_p1008": {"PRINTER_NAME_BEFORE": "HP LaserJet P1008 ESP 32"},
    "standard": {"PRINTER_NAME_BEFORE": "USB Printer PCL PS ESP 32"},
    "thermal": {"PRINTER_NAME_BEFORE": "Thermal TSPL ESC-POS ESP 32"},
}


def main():
    if not os.path.exists(LOCAL_FILE):
        shutil.copyfile(EXAMPLE_FILE, LOCAL_FILE)
        print("Created .env from .env.example: put your WiFi credentials in it")

    example_values = parse(EXAMPLE_FILE) if os.path.exists(EXAMPLE_FILE) else {}
    values = dict(example_values)
    values.update(parse(LOCAL_FILE))
    # a .env copied from an older .env.example names a place that is gone
    if re.match(r".*\.pages\.dev/$|https://raw\.githubusercontent\.com/dinhhuynhky/", values.get("FIRMWARE_UPDATE_BASE_URL", "")) and example_values.get("FIRMWARE_UPDATE_BASE_URL"):
        values["FIRMWARE_UPDATE_BASE_URL"] = example_values["FIRMWARE_UPDATE_BASE_URL"]

    try:
        profile = env.GetProjectOption("custom_printer_profile", "all")
    except NameError:   # outside PlatformIO: PRINTER_PROFILE=canon python3 tools/gen_local_config.py
        profile = os.environ.get("PRINTER_PROFILE", "all")
    values.update(PROFILE_VALUES.get(profile, {}))
    if os.environ.get("FIRMWARE_UPDATE_BASE_URL"):
        values["FIRMWARE_UPDATE_BASE_URL"]=os.environ["FIRMWARE_UPDATE_BASE_URL"]
    update_base=values.get("FIRMWARE_UPDATE_BASE_URL", "")
    if not re.match(r"https://|http://10\.0\.2\.2[:/]", update_base) or not update_base.endswith("/"):
        raise SystemExit("FIRMWARE_UPDATE_BASE_URL must use HTTPS and end in / ")
    pubkey = values.get("ACTIVATION_PUBKEY", "")
    if pubkey and not re.fullmatch(r"04[0-9a-fA-F]{128}", pubkey):
        raise SystemExit("ACTIVATION_PUBKEY must be the 130 hex digits shown by the management page")
    server = values.get("DEVICE_SERVER_URL", "")
    # http only for the computer that runs QEMU
    if server and not re.fullmatch(r"https://[^/\s]+|http://10\.0\.2\.2(:\d+)?", server):
        raise SystemExit("DEVICE_SERVER_URL must be https://name, without a / at the end")
    lines = ["// Generated from .env.example and .env by tools/gen_local_config.py. Do not edit.",
             "#pragma once", ""]
    for key in sorted(values):
        lines.append("#define %s %s" % (key, c_string(values[key])))
    text = "\n".join(lines) + "\n"

    old = open(OUT_FILE, encoding="utf-8").read() if os.path.exists(OUT_FILE) else None
    if text != old:     # only touch the file when something changed (avoids rebuilds)
        with open(OUT_FILE, "w", encoding="utf-8") as f:
            f.write(text)
    if not values.get("WIFI_SSID"):
        print("Warning: WIFI_SSID is empty, set it in .env")


main()
