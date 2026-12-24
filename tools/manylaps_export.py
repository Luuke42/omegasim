#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""ManyLaps-Ausgabe in einen eigenen Ordner (spaeter das Repo "manylaps") kopieren.

    python tools/build_manylaps.py
    python tools/manylaps_dateien.py        # nur wenn sich geaenderte haben koennte, was geladen wird
    python tools/manylaps_export.py --ziel ../manylaps

Kopiert manylaps/index.html und genau die Dateien aus editions/manylaps/dateien.txt (dieselben Pfade), audio/ nur
mit den Klaengen des Autos (editions/manylaps/klang.json: gefilterte loops.json und fx.json und ihre Dateien), dazu
README.md aus editions/manylaps/, .nojekyll (GitHub Pages liefert die Dateien dann unveraendert aus) und BUILD.txt
(btsr-Commit und Datum). Was im Ziel liegt und nicht mehr dazugehoert, wird entfernt - ausser .git und dem, was
--behalten nennt. Hochgeladen wird hier nichts.
"""
import argparse
import datetime
import json
import os
import shutil
import subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
AUSGABE = os.path.join(REPO, 'editions', 'manylaps')


def liste():
    with open(os.path.join(AUSGABE, 'dateien.txt'), encoding='utf-8') as f:
        return [z.strip() for z in f if z.strip() and not z.startswith('#')]


def klang():
    """Gefilterte audio/loops.json und audio/fx.json (nur das Auto) und die Liste ihrer Dateien."""
    with open(os.path.join(AUSGABE, 'klang.json'), encoding='utf-8') as f:
        k = json.load(f)
    with open(os.path.join(REPO, 'audio', 'loops.json'), encoding='utf-8') as f:
        loops = json.load(f)
    with open(os.path.join(REPO, 'audio', 'fx.json'), encoding='utf-8') as f:
        fx = json.load(f)
    loops = {n: loops[n] for n in k['loops'] if n in loops}
    fx2 = {n: fx[n] for n in k['fx'] if n in fx}
    fx2['start'] = {n: fx['start'][n] for n in k['fx_start'] if n in fx.get('start', {})}
    dateien = set()

    def sammeln(x):
        # Nur Eintraege "file" (Quellenangaben wie "source" nennen Dateien, die nicht ausgeliefert werden).
        if isinstance(x, dict):
            for k, v in x.items():
                if k == 'file' and isinstance(v, str):
                    dateien.add('audio/' + v)
                else:
                    sammeln(v)
        elif isinstance(x, list):
            for v in x:
                sammeln(v)
    sammeln(loops)
    sammeln(fx2)
    for n in k.get('dazu', []):
        dateien.add('audio/' + n)
    return {'audio/loops.json': loops, 'audio/fx.json': fx2}, sorted(dateien)


def autos_und_studien():
    """Die Speed-Dreams-Modelle der Autowahl (ML_AUTOS in 98z-manylaps.js, alle Dateien ihres Ordners) und der Ordner
    study/ (Praeregistrierungen, Analysecode, Scheindaten), als Liste (Quelle in btsr, Pfad im Ziel)."""
    import re
    with open(os.path.join(AUSGABE, '98z-manylaps.js'), encoding='utf-8') as f:
        js = f.read()
    m = re.search(r'const ML_AUTOS = \[([^\]]*)\]', js)
    if not m:
        raise SystemExit('FEHLER: ML_AUTOS nicht gefunden')
    paare = []
    for id_ in re.findall(r"'([a-z0-9]+)'", m.group(1)):
        ordner = os.path.join(REPO, 'img', 'autos', id_)
        if not os.path.isdir(ordner):
            raise SystemExit('FEHLER: Modell %s fehlt' % id_)
        for n in sorted(os.listdir(ordner)):
            if os.path.isfile(os.path.join(ordner, n)):
                paare.append((os.path.join(ordner, n), 'img/autos/%s/%s' % (id_, n)))
    # Baeume und Himmel der Ultra-Grafik (src/60r-ultra-natur.js): laden erst bei der ersten Fahrt in Ultra, stehen also nicht
    # sicher in der aufgezeichneten Liste.
    natur = os.path.join(REPO, 'img', 'natur')
    for n in sorted(os.listdir(natur)) if os.path.isdir(natur) else []:
        paare.append((os.path.join(natur, n), 'img/natur/' + n))
    # Bilder des Ladebilds (editions/manylaps/lade.html): url(...) und href="img/..." - sie laden oft erst, wenn das Ladebild
    # schon weg ist, und fehlen dann in der aufgezeichneten Liste.
    with open(os.path.join(AUSGABE, 'lade.html'), encoding='utf-8') as f:
        lade = f.read()
    for rel in sorted(set(re.findall(r'url\((img/[^)]+)\)', lade) + re.findall(r'href="(img/[^"]+)"', lade))):
        paare.append((os.path.join(REPO, *rel.split('/')), rel))
    # Bilder der Studienkarten (ML_STUDIEN bild: img/manylaps/studie-<id>.jpg), Aufnahmen aus dem virtuellen Fahren.
    bilder = os.path.join(AUSGABE, 'img')
    for n in sorted(os.listdir(bilder)) if os.path.isdir(bilder) else []:
        if n.lower().endswith(('.jpg', '.png', '.webp')):
            paare.append((os.path.join(bilder, n), 'img/manylaps/' + n))
    studie = os.path.join(AUSGABE, 'study')
    for wurzel, ordner, dateien in os.walk(studie):
        ordner[:] = [o for o in ordner if not o.endswith('_files') and not o.startswith('.')]
        for n in sorted(dateien):
            q = os.path.join(wurzel, n)
            paare.append((q, 'study/' + os.path.relpath(q, studie).replace(os.sep, '/')))
    return paare


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--ziel', required=True, help='Zielordner (z. B. der lokale Klon von manylaps)')
    ap.add_argument('--behalten', nargs='*', default=[], help='Pfade im Ziel, die nicht entfernt werden')
    a = ap.parse_args()
    ziel = os.path.abspath(a.ziel)
    if os.path.commonpath([ziel, REPO]) == REPO:
        raise SystemExit('FEHLER: das Ziel liegt in btsr (%s)' % ziel)
    seite = os.path.join(REPO, 'manylaps', 'index.html')
    if not os.path.isfile(seite):
        raise SystemExit('FEHLER: erst python tools/build_manylaps.py')
    manifeste, klangdateien = klang()
    extra = autos_und_studien()
    soll = ['index.html', 'README.md', '.nojekyll', 'BUILD.txt'] + liste() + list(manifeste) + klangdateien + [z for _q, z in extra]
    os.makedirs(ziel, exist_ok=True)
    # Veraltetes entfernen (nie .git).
    behalten = set(soll) | set(a.behalten)
    for wurzel, ordner, dateien in os.walk(ziel, topdown=True):
        ordner[:] = [o for o in ordner if o != '.git']
        for n in dateien:
            rel = os.path.relpath(os.path.join(wurzel, n), ziel).replace(os.sep, '/')
            if rel not in behalten:
                os.remove(os.path.join(wurzel, n))
    for wurzel, ordner, dateien in os.walk(ziel, topdown=False):
        if '.git' not in wurzel.split(os.sep) and wurzel != ziel and not os.listdir(wurzel):
            os.rmdir(wurzel)
    shutil.copyfile(seite, os.path.join(ziel, 'index.html'))
    shutil.copyfile(os.path.join(AUSGABE, 'README.md'), os.path.join(ziel, 'README.md'))
    open(os.path.join(ziel, '.nojekyll'), 'w').close()
    for rel, inhalt in manifeste.items():
        z = os.path.join(ziel, rel)
        os.makedirs(os.path.dirname(z), exist_ok=True)
        with open(z, 'w', encoding='utf-8', newline='\n') as f:
            f.write(json.dumps(inhalt, ensure_ascii=False, indent=1) + '\n')
    for rel in liste() + klangdateien:
        q = os.path.join(REPO, rel)
        if not os.path.isfile(q):
            raise SystemExit('FEHLER: %s fehlt in btsr (dateien.txt neu schreiben?)' % rel)
        z = os.path.join(ziel, rel)
        os.makedirs(os.path.dirname(z), exist_ok=True)
        shutil.copyfile(q, z)
    for q, rel in extra:
        z = os.path.join(ziel, rel)
        os.makedirs(os.path.dirname(z), exist_ok=True)
        shutil.copyfile(q, z)
    try:
        commit = subprocess.check_output(['git', 'rev-parse', '--short', 'HEAD'], cwd=REPO, text=True).strip()
        sauber = not subprocess.check_output(['git', 'status', '--porcelain', '--', 'src', 'editions', 'tools'], cwd=REPO, text=True).strip()
    except Exception:
        commit, sauber = 'unbekannt', False
    with open(os.path.join(ziel, 'BUILD.txt'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('Built from LukasRoeseler/btsr commit %s%s on %s with tools/build_manylaps.py and tools/manylaps_export.py.\n'
                % (commit, '' if sauber else ' (plus uncommitted changes)', datetime.date.today().isoformat()))
    soll = sorted(set(soll))
    groesse = sum(os.path.getsize(os.path.join(ziel, r)) for r in soll if os.path.isfile(os.path.join(ziel, r)))
    print('%d Dateien, %.1f MB -> %s' % (len(soll), groesse / 1e6, ziel))


if __name__ == '__main__':
    main()
