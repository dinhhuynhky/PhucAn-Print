#!/usr/bin/env python3
"""Package a built PlatformIO firmware env into a flashable & Git-OTA folder.

Outputs bootloader.bin, partitions.bin, ota_data_initial.bin, firmware.bin,
manifest.json, version.json (used by ESP32 GitHub OTA), and SHA256SUMS.
"""
import argparse, hashlib, json, re, shutil, struct
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PROFILE_NAMES = {
    'hp': 'HP LaserJet P1102 / P1006 ESP 32',
    'hp_p1008': 'HP LaserJet P1008 TEST ESP 32',
    'canon': 'Canon LBP CAPT ESP 32',
    'pixma': 'Canon PIXMA USB ESP 32',
    'standard': 'USB Printer PCL5 PS Brother ESP 32',
    'thermal': 'Thermal TSPL ESC-POS ESP 32',
}
DEFAULT_MODELS = {
    'canon': 'lbp2900',
    'hp': 'p1006',
    'hp_p1008': 'p1008',
    'pixma': 'pixma',
    'standard': 'generic',
    'thermal': 'tspl-escpos',
    'all': 'universal',
}
DEFAULT_BRANDS = {
    'canon': 'canon',
    'pixma': 'canon',
    'hp': 'hp',
    'hp_p1008': 'hp',
    'standard': 'standard',
    'thermal': 'thermal',
    'all': 'all',
}


NOTES_MAX = 600     # bytes; the firmware keeps 640 and reads at most 2 KB of version.json


def changelog_notes(version, released):
    """Bullets of this version's section in CHANGELOG.md; refuses a release without one."""
    text = (ROOT / 'CHANGELOG.md').read_text(encoding='utf-8')
    section = re.search(rf'^## {re.escape(version)} — (.+)\n((?:(?!## ).*\n?)*)', text, re.M)
    if not section:
        raise SystemExit(f'CHANGELOG.md has no section for {version}')
    if section[1].strip() != released:
        raise SystemExit(f'CHANGELOG.md dates {version} {section[1].strip()}, CMakeLists.txt says {released}')
    notes = '\n'.join(line for line in section[2].splitlines() if line.startswith('- '))
    if not notes or len(notes.encode()) > NOTES_MAX:
        raise SystemExit(f'CHANGELOG.md: {version} needs 1 to {NOTES_MAX} bytes of "- " lines, has {len(notes.encode())}')
    return notes


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--env', default='esp32s3')
    p.add_argument('--model', default='')
    p.add_argument('--out', default='')
    p.add_argument('--build', default='', help='instead of .pio/build/<env>')
    p.add_argument('--notes', default='', help='for a dev version, which has no section in CHANGELOG.md')
    args = p.parse_args()

    model = args.model or DEFAULT_MODELS.get(args.env, args.env)
    brand = DEFAULT_BRANDS.get(args.env, args.env)
    BUILD = Path(args.build) if args.build else ROOT / '.pio/build' / args.env
    OUT = Path(args.out) if args.out else (ROOT / 'firmware' / brand / model)
    OUT.mkdir(parents=True, exist_ok=True)

    names = ['bootloader.bin', 'partitions.bin', 'firmware.bin']
    for name in names:
        shutil.copyfile(BUILD / name, OUT / name)

    app = (OUT / 'firmware.bin').read_bytes()
    if args.env in PROFILE_NAMES:
        # IDF app descriptor follows the first image and segment headers.
        expected = ('phucan_' + args.env).encode()
        project = app[80:112].split(b'\0', 1)[0]
        if len(app) < 288 or struct.unpack_from('<I', app, 32)[0] != 0xabcd5432 or project != expected:
            raise SystemExit('Wrong OTA application identity: refusing model package')
        # A build without the edition's settings renames customers' printers.
        config = (ROOT / 'tools/gen_local_config.py').read_text(encoding='utf-8')
        name = re.search(rf'"{args.env}": {{"PRINTER_NAME_BEFORE": "([^"]+)"', config)[1]
        default = re.search(r'^PRINTER_NAME=(.+)', (ROOT / '.env.example').read_text(encoding='utf-8'), re.M)[1]
        host = re.search(r'^HOSTNAME=(\S+)', (ROOT / '.env.example').read_text(encoding='utf-8'), re.M)[1]
        for text in (name, default, host):
            if text.encode() + b'\0' not in app:
                raise SystemExit(f'"{text}" is not in this image: built without the {args.env} settings')

    # Reset OTA selection on USB flashing so a previous ota_1 cannot boot instead.
    shutil.copyfile(BUILD / 'ota_data_initial.bin', OUT / 'ota_data_initial.bin')
    names.append('ota_data_initial.bin')

    # Match and verify ota_0 in the binary partition table, rather than guess offsets.
    app_offset = None
    table = (OUT / 'partitions.bin').read_bytes()
    for pos in range(0, len(table) - 31, 32):
        magic, kind, sub, offset, size, label, flags = struct.unpack('<HBBII16sI', table[pos:pos + 32])
        if magic != 0x50aa:
            continue
        if kind == 0 and sub == 0x10:
            app_offset = offset
    if app_offset != 0x20000:
        raise SystemExit(f'Unexpected ota_0 offset: {app_offset}')

    settings = json.loads((BUILD / 'flasher_args.json').read_text())['flash_settings']
    version = app[48:80].split(b'\0', 1)[0].decode('ascii')
    released = re.search(r'set\(RELEASE_DATE "([^"]+)"\)', (ROOT / 'CMakeLists.txt').read_text(encoding='utf-8'))[1]
    fw_sha256 = hashlib.sha256(app).hexdigest()
    display_name = PROFILE_NAMES.get(args.env, 'Phúc An Print')

    manifest = {
        'chip': 'esp32s3',
        'board': 'ESP32-S3 N16R8',
        'version': version,
        'released': released,
        'physical_printer_tested': False,
        'flash_size': settings['flash_size'],
        'flash_mode': settings['flash_mode'],
        'flash_freq': settings['flash_freq'],
        'profile': args.env,
        'model': model,
        'name': display_name,
        'files': {
            '0x0': 'bootloader.bin',
            '0x8000': 'partitions.bin',
            '0xf000': 'ota_data_initial.bin',
            hex(app_offset): 'firmware.bin',
        },
    }
    (OUT / 'manifest.json').write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')

    version_info = {
        'profile': args.env,
        'model': model,
        'name': display_name,
        'version': version,
        'released': released,
        'file': 'firmware.bin',
        'size': len(app),
        'sha256': fw_sha256,
        'notes': args.notes or changelog_notes(version, released),
    }
    (OUT / 'version.json').write_text(json.dumps(version_info, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')

    for name in ['LICENSE', 'LICENSE.upstream-MIT', 'README.md']:
        if (ROOT / name).exists():
            shutil.copyfile(ROOT / name, OUT / name)
    if (ROOT / 'README.md').exists():
        readme = (ROOT / 'README.md').read_text(encoding='utf-8')
        for link in ('README.en.md', 'CHANGELOG.md', 'firmware/', 'docs/'):
            readme = readme.replace('](' + link, '](../../../' + link)
        intro = (f"# {display_name} — {version}\n\n**Ngày phát hành** {released} · "
                 f"**Profile** `{args.env}` · **Model** `{model}`\n\n"
                 f"{version_info['notes']}\n\n"
                 "Để cập nhật OTA, dùng [firmware.bin](firmware.bin) của đúng profile đang chạy. "
                 "Khi nạp qua USB, dùng bốn tệp và địa chỉ trong [manifest.json](manifest.json). "
                 "Đối chiếu [SHA256SUMS](SHA256SUMS) trước khi nạp.\n\n---\n\n")
        (OUT / 'README.md').write_text(intro + readme, encoding='utf-8')
    for stale in ['VALIDATION.md', 'BUILD_STATUS.md']:
        p_stale = OUT / stale
        if p_stale.exists():
            p_stale.unlink()

    checksum_files = names + ['manifest.json', 'version.json']
    (OUT / 'SHA256SUMS').write_text(
        ''.join(hashlib.sha256((OUT / n).read_bytes()).hexdigest() + '  ' + n + '\n' for n in checksum_files),
        encoding='utf-8',
    )

    print('Packaged firmware:', OUT)
    print('OTA version.json:', OUT / 'version.json', f'(version={version}, size={len(app)})')


if __name__ == '__main__':
    main()
