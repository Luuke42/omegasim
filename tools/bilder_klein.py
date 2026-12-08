#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Bilder der App verkleinern (APK und Web-Download).

v1.8.78 BESTELLT: "the new app is over 100mb big ... Can you not simplify it? Should be less than 50 mb ideally".
Die Lackierungen der Speed-Dreams-Autos (img/autos/*/*.png, 1024 px RGBA) waren zusammen ueber 20 MB, PNG laesst sich
im APK-Zip nicht weiter packen.

1. Auto-Texturen als PNG (img/autos/<auto>/*.png ausser vorschau.png): -> WebP (verlustbehaftet, Qualitaet 88, Alpha
   bleibt, wo es benutzt wird). Alle Verweise in auto.json / auto_perf.json (teile[].tex, schatten, livree.list[].tex,
   anbauTex, neutral, ...) werden auf den neuen Namen umgeschrieben, die PNG faellt weg. WebView und alle aktuellen
   Browser laden WebP (vfTextur nimmt jedes Bild, das ein <img> laden kann).
2. Auto-Texturen als JPG: -> WebP (Qualitaet 82, hoechstens 1024 px), wenn weder Code noch Werkzeug den Namen nennt
   und das Auto kein Lackierungs-Werkzeug hat (WERKZEUG_AUTOS: p992_*.py, mustang_livree.py, f1_auto.py,
   v5r_heckscheibe.py lesen und schreiben ihre JPG-Namen). Sonst bleibt der Name und die Datei wird mit Qualitaet 82 neu
   kodiert. In der APK liegen JPG/PNG/WebP unkomprimiert, das Format zaehlt also voll.
3. vorschau.png (Garage, Auswahl) -> vorschau.webp (Qualitaet 85, aus dem Original; vfVorschauUrl in 60d-virtuell.js,
   tools/vorschau_bilder.py schreibt seitdem WebP). Erst war hier ein Palettenbild mit 256 Farben (Name blieb): das
   verschob seltene Farben (gelber Scheinwerfer des Archer grau, Rot am Focus braun) und war doppelt so gross.
4. Hintergruende und Poster (img/*.jpg, img/poster, img/vf): Name bleibt, hoechstens 1920 px, Qualitaet 75.
img/strecken bleibt unberuehrt (Hockenheim und Zolder werden gerade anders gebaut).

Aufruf: python tools/bilder_klein.py [--probe]   (--probe: nur zaehlen, nichts schreiben)
Die Originale stehen in der git-Geschichte.
"""
import io
import json
import os
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
AUTOS = os.path.join(REPO, 'img', 'autos')
MIN_BYTES = 30000
WERKZEUG_AUTOS = ('p992gt3r', 'mustanggt3', 'formel26', 'v5r')


def code_text():
    import glob
    teile = []
    for muster in ('src/*.js', 'src/*.html', 'tools/**/*.py'):
        for f in glob.glob(os.path.join(REPO, muster), recursive=True):
            teile.append(open(f, encoding='utf-8', errors='ignore').read())
    return '\n'.join(teile)


CODE = code_text()


def original(pfad):
    """Bytes der Datei aus git HEAD (vor dem ersten Lauf dieses Werkzeugs), sonst von der Platte."""
    import subprocess
    rel = os.path.relpath(pfad, REPO).replace(os.sep, '/')
    try:
        return subprocess.check_output(['git', 'show', 'HEAD:' + rel], cwd=REPO, stderr=subprocess.DEVNULL)
    except Exception:
        return open(pfad, 'rb').read()
PROBE = '--probe' in sys.argv
summe = {'vorher': 0, 'nachher': 0}


def merk(alt, neu):
    summe['vorher'] += alt
    summe['nachher'] += neu


def hat_alpha(im):
    if im.mode not in ('RGBA', 'LA', 'P'):
        return False
    a = np.asarray(im.convert('RGBA'))[:, :, 3]
    return bool((a < 250).any())


def verkleinern(im, maxseite):
    if max(im.size) > maxseite:
        f = maxseite / max(im.size)
        im = im.resize((max(1, round(im.size[0] * f)), max(1, round(im.size[1] * f))), Image.LANCZOS)
    return im


def ersetze(obj, alt, neu):
    if isinstance(obj, dict):
        return {(neu if k == alt else k): ersetze(v, alt, neu) for k, v in obj.items()}
    if isinstance(obj, list):
        return [ersetze(v, alt, neu) for v in obj]
    return neu if obj == alt else obj


def json_dateien(ordner):
    return [os.path.join(ordner, n) for n in ('auto.json', 'auto_perf.json') if os.path.isfile(os.path.join(ordner, n))]


def auto_ordner(ordner):
    jsons = {p: json.load(open(p, encoding='utf-8')) for p in json_dateien(ordner)}
    geaendert = False
    for n in sorted(os.listdir(ordner)):
        p = os.path.join(ordner, n)
        klein = n.lower()
        g = os.path.getsize(p)
        if g < MIN_BYTES or not klein.endswith(('.png', '.jpg', '.jpeg')):
            continue
        im = Image.open(p)
        im.load()
        if klein == 'vorschau.png':
            roh = original(p)
            b = io.BytesIO()
            Image.open(io.BytesIO(roh)).convert('RGB').save(b, 'WEBP', quality=85, method=6)
            merk(len(roh), b.tell())
            if not PROBE:
                open(os.path.join(ordner, 'vorschau.webp'), 'wb').write(b.getvalue())
                os.remove(p)
            continue
        if klein.endswith('.png'):
            neu_name = n[:-4] + '.webp'
            alpha = hat_alpha(im)
            im2 = verkleinern(im.convert('RGBA' if alpha else 'RGB'), 1024)
            b = io.BytesIO()
            im2.save(b, 'WEBP', quality=88, method=6, alpha_quality=100)
            if b.tell() > g * 0.85:
                continue
            merk(g, b.tell())
            if PROBE:
                continue
            open(os.path.join(ordner, neu_name), 'wb').write(b.getvalue())
            os.remove(p)
            for jp in jsons:
                jsons[jp] = ersetze(jsons[jp], n, neu_name)
            geaendert = True
        elif (os.path.basename(ordner) not in WERKZEUG_AUTOS and n not in CODE and n.rsplit('.', 1)[0] not in CODE):
            roh = original(p)
            im2 = verkleinern(Image.open(io.BytesIO(roh)).convert('RGB'), 1024)
            b = io.BytesIO()
            im2.save(b, 'WEBP', quality=82, method=6)
            if b.tell() > g * 0.85:
                continue
            merk(g, b.tell())
            if PROBE:
                continue
            neu_name = n.rsplit('.', 1)[0] + '.webp'
            open(os.path.join(ordner, neu_name), 'wb').write(b.getvalue())
            os.remove(p)
            for jp in jsons:
                jsons[jp] = ersetze(jsons[jp], n, neu_name)
            geaendert = True
        else:
            im2 = verkleinern(im.convert('RGB'), 1024)
            b = io.BytesIO()
            im2.save(b, 'JPEG', quality=82, optimize=True, progressive=True)
            if b.tell() < g * 0.85:
                merk(g, b.tell())
                if not PROBE:
                    open(p, 'wb').write(b.getvalue())
    if geaendert:
        for jp, daten in jsons.items():
            json.dump(daten, open(jp, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)


def hintergruende():
    ziele = [os.path.join(REPO, 'img', n) for n in os.listdir(os.path.join(REPO, 'img'))]
    for o in ('poster', 'vf'):
        d = os.path.join(REPO, 'img', o)
        if os.path.isdir(d):
            ziele += [os.path.join(d, n) for n in os.listdir(d)]
    for p in ziele:
        if not os.path.isfile(p) or not p.lower().endswith(('.jpg', '.jpeg')):
            continue
        g = os.path.getsize(p)
        if g < MIN_BYTES:
            continue
        im = Image.open(p)
        im.load()
        im2 = verkleinern(im.convert('RGB'), 1920)
        b = io.BytesIO()
        im2.save(b, "JPEG", quality=75, optimize=True, progressive=True)
        if b.tell() < g * 0.85:
            merk(g, b.tell())
            if not PROBE:
                open(p, 'wb').write(b.getvalue())


def main():
    for a in sorted(os.listdir(AUTOS)):
        d = os.path.join(AUTOS, a)
        if os.path.isdir(d):
            auto_ordner(d)
    hintergruende()
    print('Bilder: %.1f MB -> %.1f MB%s' % (summe['vorher'] / 1e6, summe['nachher'] / 1e6, ' (nur gezaehlt)' if PROBE else ''))
    return 0


if __name__ == '__main__':
    sys.exit(main())
