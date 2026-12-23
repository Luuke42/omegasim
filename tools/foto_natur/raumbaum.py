"""Raeumliche Baeume (raumbaum.js) rechnen und packen: feste Karten im Raum fuer Blicke von oben.

  1. python raumbaum.py rechnen <arbeitsordner> [--nur eiche,...] [--probe]   je Art <name>.png (RGBA wie in baeume.py) und <name>.json (Karten)
  2. python raumbaum.py packen <arbeitsordner> [--q 58] [--qa 60]             img/natur/baeume_r.webp und src/60r2-raumbaeume.js

baeume_r.webp: 2048 breit; oben Grau = Wurzel(Sonne), Alpha = Deckung; darunter Grau = Wurzel(Himmel); darunter links in halber Groesse
Durchscheinen/Rinde (dieselbe Kodierung wie baeume_s/baeume_h). Die Karten stehen als Zahlen in src/60r2-raumbaeume.js (nicht von Hand
aendern) und gehoeren zu genau diesem Bild: immer beide zusammen einchecken.
"""
import argparse
import base64
import hashlib
import json
import os
import sys

import cv2
import numpy as np
from PIL import Image

HIER = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HIER))
sys.path.insert(0, HIER)
from baeume import SATZ  # noqa: E402
from packen import NAMEN, fuellen  # noqa: E402

W = 2048
# K Bueschel, ppu Bildpunkte je Baumhoehe, dick = ab diesem Halbmesser gehoert ein Ast zum Stamm, eigen = wie sehr flache Bueschel
# (Fichtenaeste) ihre eigene Lage behalten, aussen = Neigung der oberen Karten nach aussen, wirr = zufaellige Schraeglage,
# strahl = senkrechte Karten strahlenfoermig um den Stamm (Nadelbaeume), drei = dritte Karte quer zu beiden (Laub)
RAUM = {
    'eiche': dict(K=76, ppu=262, dick=0.0065, eigen=0.5, aussen=0.55, wirr=1.1, strahl=0, drei=1),
    'linde': dict(K=66, ppu=262, dick=0.0055, eigen=0.5, aussen=0.55, wirr=1.1, strahl=0, drei=1),
    'birke': dict(K=56, ppu=262, dick=0.0040, eigen=0.5, aussen=0.55, wirr=1.0, strahl=0, drei=1),
    'fichte': dict(K=88, ppu=262, dick=0.0048, eigen=1.2, aussen=0.75, wirr=0.36, strahl=1, drei=0),
    'fichte2': dict(K=76, ppu=262, dick=0.0045, eigen=1.2, aussen=0.75, wirr=0.36, strahl=1, drei=0),
    'kiefer': dict(K=42, ppu=262, dick=0.0050, eigen=1.0, aussen=0.55, wirr=0.8, strahl=0, drei=1),
    'busch': dict(K=24, ppu=120, dick=0.0120, eigen=0.5, aussen=0.55, wirr=1.0, strahl=0, drei=1),
}


def rechnen(A):
    from playwright.sync_api import sync_playwright
    os.makedirs(A.ordner, exist_ok=True)
    with sync_playwright() as p:
        for name in A.nur.split(',') if A.nur else NAMEN:
            br = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'])
            s = br.new_page()
            s.set_default_timeout(280000)
            s.on('console', lambda m: print('  js:', m.text))
            s.on('pageerror', lambda e: print('  FEHLER', e))
            s.goto('about:blank')
            for d in ('baeume.js', 'raumbaum.js'):
                s.add_script_tag(content=open(os.path.join(HIER, d), encoding='utf-8').read())
            art, o, _ = SATZ[name]
            v = dict(RAUM[name], W=W)
            if A.probe:
                v.update(nh=40, F=3)
            r = s.evaluate('([a, o, v]) => rechneRaum(a, o, v)', [art, o, v])
            a = np.frombuffer(base64.b64decode(r['bild']), np.uint8).reshape(r['h'], r['w'], 4)
            Image.fromarray(a).save(os.path.join(A.ordner, name + '.png'))   # Zeile 0 = v 0 (nicht gespiegelt)
            json.dump(dict(h=r['h'], karten=r['karten'], leicht=r['leicht']), open(os.path.join(A.ordner, name + '.json'), 'w'))
            al = a[..., 3] / 255.0
            deck = [float(al[int(k[10]):int(k[10] + k[12]), int(k[9]):int(k[9] + k[11])].mean()) for k in r['karten']]
            print(name, 'Blaetter', r['nb'], 'Astvierecke', r['ns'], 'davon Stamm', r['stamm'], 'Karten', len(r['karten']), 'Seite', r['w'], 'x', r['h'],
                  'Deckung im Mittel %.2f' % np.mean(deck), 'ms', r['ms'], 'err', r['err'], flush=True)
            br.close()


def packen(A):
    y, seiten, roh, arten, leicht = 0, [], [], [], []
    for name in NAMEN:
        m = json.load(open(os.path.join(A.ordner, name + '.json')))
        a = np.array(Image.open(os.path.join(A.ordner, name + '.png')))
        f, al = fuellen(a)
        seiten.append(np.concatenate([f, al[..., None] * 255], 2))
        z = []
        for k in m['karten']:
            z += [int(round(v * 8192)) for v in k[:9]] + [int(k[9]), int(k[10]) + y, int(k[11]), int(k[12]), int(k[13])]
        arten.append(len(m['karten']))
        leicht.append(m['leicht'])
        roh += z
        y += m['h']
    H = y + (-y % 4)
    s = np.zeros((H, W, 4), np.float32)
    o = 0
    for q in seiten:
        s[o:o + q.shape[0]] = q
        o += q.shape[0]
    s8 = np.clip(s + 0.5, 0, 255).astype(np.uint8)
    b = np.clip(cv2.resize(s[..., 2], (W // 2, H // 2), interpolation=cv2.INTER_AREA) + 0.5, 0, 255).astype(np.uint8)
    grau = np.zeros((H * 2 + H // 2, W), np.uint8)
    grau[:H] = s8[..., 0]
    grau[H:2 * H] = s8[..., 1]
    grau[2 * H:, :W // 2] = b
    al = np.full_like(grau, 255)
    al[:H] = s8[..., 3]
    ziel = os.path.join(REPO, 'img', 'natur', 'baeume_r.webp')
    Image.fromarray(np.dstack([grau, grau, grau, al])).save(ziel, quality=A.q, alpha_quality=A.qa, method=6, exact=True)
    d = np.array(roh, np.int16).tobytes()
    kenn = hashlib.sha1(open(ziel, 'rb').read()).hexdigest()[:8]
    js = ('  // Raeumliche Baeume: Karten im Raum, erzeugt von tools/foto_natur/raumbaum.py. NICHT von Hand aendern.\n'
          '  // Je Karte 14 Zahlen (int16): Mitte, halbe Breite, halbe Hoehe (je x y z in 1/8192 Baumhoehe), Kasten im Bild (x y w h), nur von vorn (0/1).\n'
          '  // Reihenfolge je Art: aussen zuerst; leicht = so viele Karten zeichnen Quality und Performance.\n'
          "  const VF_U3_RAUM = { kennung: '%s', w: %d, h: %d, zahl: [%s], leicht: [%s], karten: '%s' };\n") % (kenn, W, H, ', '.join(map(str, arten)), ', '.join(map(str, leicht)), base64.b64encode(d).decode())
    open(os.path.join(REPO, 'src', '60r2-raumbaeume.js'), 'w', encoding='utf-8', newline='\n').write(js)
    print('Bild', W, 'x', H, os.path.getsize(ziel) // 1024, 'KB; Karten', sum(arten), arten, 'JS', len(js) // 1024, 'KB', kenn)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('was', choices=['rechnen', 'packen'])
    ap.add_argument('ordner')
    ap.add_argument('--nur')
    ap.add_argument('--probe', action='store_true')
    ap.add_argument('--q', type=int, default=58)
    ap.add_argument('--qa', type=int, default=60)
    A = ap.parse_args()
    (rechnen if A.was == 'rechnen' else packen)(A)
