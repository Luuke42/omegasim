"""Baeume fuer die Ultra-Grafik rechnen (baeume.js, kopfloser Chromium mit der echten Grafikkarte).

Aufruf: python baeume.py <ausgabeordner> [--nur name,...] [--probe]
Schreibt je Baum <name>_<ansicht>.png (RGBA: Wurzel Sonne, Wurzel Himmel, Durchscheinen/Rinde, Deckung), <name>_schatten.png
(Schattenwurf auf den Boden) und baeume.json (Masse). --probe: nur zwei Ansichten, weniger Himmelsrichtungen.
"""
import argparse
import base64
import json
import os

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

HIER = os.path.dirname(os.path.abspath(__file__))
# halb = halbe Bildbreite in Baumhoehen, w x h = Bild je Ansicht (Hoehe 1.02)
SATZ = {
    'eiche': ('laubbaum', dict(seed=11, stamm=0.20, unten=0.95, breit=0.46, schief=0.80, voll=0.60, ballen=26, ball=0.155, punkte=6400, dick=0.023,
                               laubAb=6, zweige=2, zweig=0.034, blaetter=9, blatt=0.0056, schmal=0.52, wirr=0.62), dict(w=416, h=448, halb=0.50)),
    'linde': ('laubbaum', dict(seed=23, stamm=0.17, unten=0.92, breit=0.34, schief=0.66, voll=0.62, ballen=26, ball=0.130, punkte=6000, dick=0.018,
                               laubAb=6, zweige=2, zweig=0.034, blaetter=9, blatt=0.0058, schmal=0.62, wirr=0.60), dict(w=320, h=448, halb=0.385)),
    'birke': ('laubbaum', dict(seed=37, stamm=0.24, unten=0.90, breit=0.245, schief=0.62, voll=0.75, ballen=24, ball=0.095, punkte=4200, dick=0.012,
                               laubAb=4, zweige=1, zweig=0.040, blaetter=9, blatt=0.0046, schmal=0.66, wirr=0.75), dict(w=256, h=448, halb=0.30)),
    'fichte': ('fichte', dict(seed=5, unten=0.05, breit=0.205, form=0.80, dick=0.0165, steigU=-0.12, steigO=0.75, abstand=0.0115, seit=0.40, kamm=0.95),
               dict(w=224, h=448, halb=0.255)),
    'fichte2': ('fichte', dict(seed=19, unten=0.10, breit=0.165, form=0.72, dick=0.0150, steigU=-0.20, steigO=0.70, abstand=0.0115, seit=0.44, kamm=1.15),
                dict(w=192, h=448, halb=0.22)),
    'kiefer': ('kiefer', dict(seed=8, stamm=0.60, breit=0.25, ballen=20, ball=0.092, punkte=1900, dick=0.0165), dict(w=288, h=448, halb=0.33)),
    'busch': ('busch', dict(seed=3, triebe=7, breit=0.62, ballen=16, ball=0.26, punkte=1700, zweige=2, blatt=0.017), dict(w=448, h=256, halb=0.90)),
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('aus')
    ap.add_argument('--nur')
    ap.add_argument('--probe', action='store_true')
    A = ap.parse_args()
    os.makedirs(A.aus, exist_ok=True)
    namen = A.nur.split(',') if A.nur else list(SATZ)
    meta_pfad = os.path.join(A.aus, 'baeume.json')
    meta = json.load(open(meta_pfad)) if os.path.exists(meta_pfad) else {}
    with sync_playwright() as p:
        for name in namen:
            br = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'])
            s = br.new_page()
            s.set_default_timeout(280000)
            s.on('console', lambda m: print('  js:', m.text))
            s.on('pageerror', lambda e: print('  FEHLER', e))
            s.goto('about:blank')
            s.add_script_tag(content=open(os.path.join(HIER, 'baeume.js'), encoding='utf-8').read())
            art, o, v = SATZ[name]
            v = dict(v)
            if A.probe:
                v.update(n=2, nh=40, F=3)
            r = s.evaluate('([a, o, v]) => rechne(a, o, v)', [art, o, v])
            for i, b in enumerate(r['bilder']):
                a = np.frombuffer(base64.b64decode(b), np.uint8).reshape(v['h'], v['w'], 4)[::-1]
                Image.fromarray(a).save(os.path.join(A.aus, '%s_%d.png' % (name, i)))
            n = r['N']
            a = np.frombuffer(base64.b64decode(r['schatten']), np.uint8).reshape(n, n, 4)[:, :, 0]
            Image.fromarray(a).save(os.path.join(A.aus, name + '_schatten.png'))
            meta[name] = dict(w=v['w'], h=v['h'], halb=v['halb'], n=len(r['bilder']), kasten=r['kasten'], r=r['r'])
            print(name, 'Blaetter', r['nb'], 'Aeste', r['ns'] // 3, 'r %.3f h %.3f' % (r['r'], r['h']), 'ms', r['ms'], 'err', r['err'], flush=True)
            br.close()
    json.dump(meta, open(meta_pfad, 'w'), indent=1)


if __name__ == '__main__':
    main()
