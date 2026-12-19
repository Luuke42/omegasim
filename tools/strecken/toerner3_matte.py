"""Matte der Toernerschleife (InDeQ-Ring, Druckbild Driftstrecken.de) als Szene ueber der Bahn (Gnen54, 16.12.2026).

Echte Platte 3,60 x 1,80 m. Das Druckbild liegt wie die JSON (x nach rechts, y nach unten) ohne Drehung auf der Platte.
Ein feines Gitter folgt der Hoehenflaeche der Steilkurve (toerner3_steilkurve.hoehe) knapp ueber der Fahrbahn.
Format v2 wie tools/strecken/sachsenring_szene.py (Ecken x, Hoehe, y je /100; Normale; u, v).
Hoehe aus dem Raster der App (echt_lib.gel_aus_strecke), damit die Matte genau auf der gezeichneten Bahn liegt.
Aufruf: python toerner3_matte.py druckbild.png zielordner toerner3steil.json
"""
import json, math, os, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
from toerner3_steilkurve import BX, BY
from echt_lib import gel_aus_strecke, gel_wert

UEBER = 0.08      # Einheiten ueber der Bahn (gegen Flimmern)
SCHRITT = 2.0     # Gitterweite in Einheiten


def main(bild, ziel, strecke):
    D = json.load(open(strecke, encoding='utf-8'))
    vx, vy = D.get('_versatz', [0, 0])   # Platte = JSON + versatz (18.12.2026)
    if D.get('gelaende'):
        R = gel_aus_strecke(strecke)
        hoehe = lambda x, y: float(gel_wert(R, [x], [y], 'h')[0])
    else:   # 18.12.2026: flache Toernerschleifen (V3, 2.0, 2.0 Bruecke) ohne Echt-Daten - Matte auf Hoehe 0
        hoehe = lambda x, y: 0.0
    os.makedirs(ziel, exist_ok=True)
    im = Image.open(bild).convert('RGB').resize((4096, 2048), Image.LANCZOS)
    im.save(os.path.join(ziel, 'matte.jpg'), quality=90)
    nx, ny = int(round(2 * BX / SCHRITT)), int(round(2 * BY / SCHRITT))
    E, I = [], []
    for j in range(ny + 1):
        for i in range(nx + 1):
            x, y = -BX + 2 * BX * i / nx - vx, -BY + 2 * BY * j / ny - vy
            e = 0.5
            gx = (hoehe(x + e, y) - hoehe(x - e, y)) / (2 * e); gy = (hoehe(x, y + e) - hoehe(x, y - e)) / (2 * e)
            n = np.array([-gx, 1.0, -gy]); n /= np.linalg.norm(n)
            E += [x / 100, (hoehe(x, y) + UEBER) / 100, y / 100, n[0], n[1], n[2], i / nx, j / ny]
    W = nx + 1
    teile, idx, ecken = [], [], []
    # Zeilenbloecke unter 65536 Ecken
    zeilen = max(1, 60000 // W - 1)
    E = np.array(E, dtype='<f4').reshape(-1, 8)
    j0 = 0
    while j0 < ny:
        j1 = min(ny, j0 + zeilen)
        blk = E[j0 * W:(j1 + 1) * W]
        sub = []
        for j in range(j1 - j0):
            for i in range(nx):
                a = j * W + i; b = a + 1; c = a + W; d = c + 1
                sub += [a, c, b, b, c, d]
        e0 = len(ecken) // 8
        ecken += blk.reshape(-1).tolist(); i0 = len(idx); idx += sub
        for st in ('q', 'p'):
            teile.append({'name': 'matte', 'variante': 0, 'tex': 0, 'ecke0': e0, 'ecken': len(blk), 'index0': i0, 'indizes': len(sub), 'stufe': st})
        j0 = j1
    open(os.path.join(ziel, 'szene.bin'), 'wb').write(np.array(ecken, dtype='<f4').tobytes() + np.array(idx, dtype='<u2').tobytes())
    m = {'v': 2, 'titel': 'Toernerschleife Matte', 'texturen': [{'datei': 'matte.jpg', 'wdh': False}], 'varianten': 1,
         'teile': teile, 'ecken': len(ecken) // 8, 'indizes': len(idx), 'groesse': {'breite': 1, 'tiefe': 1, 'hoehe': 1},
         'quelle': 'https://driftstrecken.de', 'autor': 'Driftstrecken.de (Layout Toernerschleife 2.0 / InDeQ-Ring), Umsetzung Gnen54',
         'lizenz': 'Freigabe Driftstrecken.de 18.11.2026 (nur OmegaSim)', 'dreiecke': {'q': len(idx) // 3, 'p': len(idx) // 3}}
    json.dump(m, open(os.path.join(ziel, 'szene.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    print('Ecken', len(ecken) // 8, 'Dreiecke', len(idx) // 3)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], sys.argv[3])
