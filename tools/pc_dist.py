#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""pc-app/dist/web fuellen: gebuendelte Web-Assets fuer die hybride PC-App (inkl. voller auto.bin).

    python tools/pc_dist.py            kopiert nach pc-app/dist/web/
    python tools/pc_dist.py --check    prueft nur, ob alle Dateien aus app-update.json vorhanden sind
"""
import argparse
import json
import os
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
MANIFEST = os.path.join(REPO, 'app-update.json')
DEST = os.path.join(REPO, 'pc-app', 'dist', 'web')
TEXT = ('.html', '.json', '.webmanifest', '.svg', '.js', '.css', '.txt', '.md')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--check', action='store_true', help='Nur pruefen, nichts kopieren')
    args = ap.parse_args()

    if not os.path.isfile(MANIFEST):
        print('FEHLER: app-update.json fehlt. Erst python tools/build.py ausfuehren.', file=sys.stderr)
        return 1

    with open(MANIFEST, encoding='utf-8') as f:
        mf = json.load(f)

    entries = mf.get('dateien', [])
    missing = []
    total_bytes = 0
    for e in entries:
        rel = e['p']
        src = os.path.join(REPO, *rel.split('/'))
        if not os.path.isfile(src):
            missing.append(rel)
        else:
            total_bytes += int(e.get('g', 0))

    if missing:
        print('FEHLER: %d fehlende Dateien aus app-update.json: %s' % (len(missing), ', '.join(missing[:10])), file=sys.stderr)
        return 1

    if args.check:
        print('pc_dist check ok: %d Dateien (%.1f MB), Version %s' % (len(entries), total_bytes / 1e6, mf.get('version', '?')))
        return 0

    if os.path.isdir(DEST):
        shutil.rmtree(DEST)
    os.makedirs(DEST, exist_ok=True)

    for e in entries:
        rel = e['p']
        src = os.path.join(REPO, *rel.split('/'))
        dst = os.path.join(DEST, *rel.split('/'))
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        if rel.lower().endswith(TEXT):
            with open(src, 'rb') as rf:
                data = rf.read().replace(b'\r\n', b'\n')
            with open(dst, 'wb') as wf:
                wf.write(data)
        else:
            shutil.copy2(src, dst)

    shutil.copy2(MANIFEST, os.path.join(DEST, 'app-update.json'))
    print('pc_dist fertig: %d Dateien (%.1f MB) -> %s' % (len(entries), total_bytes / 1e6, DEST))
    return 0


if __name__ == '__main__':
    sys.exit(main())
