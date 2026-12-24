"""Druckbild der Matte nur auf der Fahrbahn der DXF (Gnen54, 18.12.2026): "Die Druckvorlage bleibt nur in dem Bereich,
wo die DXF-Datei die Fahrbahn freigibt. Sonst weiss keiner, wo er fahren soll."

Fuer die flachen Toernerschleifen (2.0, 2.0 Bruecke, V3): ein Band entlang der Mittellinie (halbe Breite = halb, Hoehe z
je Punkt, auch auf der Bruecke), dazu Steg und Boxengasse (boxDreiecke). u, v aus der Lage auf der Platte
(Platte = JSON + _versatz, Druckbild deckungsgleich 3,60 x 1,80 m). Format v2 wie toerner3_matte.
Aufruf: python toerner_band.py druckbild.jpg zielordner strecke.json
19.12.2026 (Gnen54): andere Plattengroesse ueber platteMm [Breite, Tiefe] in der Strecken-JSON (Massstab aus halb/breiteMm),
Herkunft des Druckbilds dann aus druckbild {titel, quelle, autor, lizenz}; druckDreiecke (x, y je Ecke) = weitere Flaechen mit Druckbild.
"""
import json, math, os, shutil, sys
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
from toerner3_steilkurve import BX, BY

UEBER = 0.08
QUER = 4            # Unterteilung quer zur Bahn


def platte(d):
    """Halbe Plattenmasse in Bahneinheiten: Toerner-Platte 3,60 x 1,80 m oder platteMm der Strecke."""
    if 'platteMm' not in d: return BX, BY
    e = 2 * d['halb'] / d['breiteMm']
    return d['platteMm'][0] / 2 * e, d['platteMm'][1] / 2 * e


def main(bild, ziel, strecke):
    d = json.load(open(strecke, encoding='utf-8'))
    vx, vy = d.get('_versatz', [0, 0]); halb = d['halb']
    BX, BY = platte(d)
    os.makedirs(ziel, exist_ok=True)
    shutil.copyfile(bild, os.path.join(ziel, 'matte.jpg'))
    uv = lambda x, y: ((x + vx + BX) / (2 * BX), (y + vy + BY) / (2 * BY))
    P = [(p[0], p[1], p[3] if len(p) > 3 else 0.0) for p in d['pts']]
    if math.hypot(P[-1][0] - P[0][0], P[-1][1] - P[0][1]) < 0.5: P = P[:-1]
    n = len(P)
    E, I = [], []

    def ecke(x, y, h):
        u, v = uv(x, y); E.append([x / 100, (h + UEBER) / 100, y / 100, 0, 1, 0, u, v]); return len(E) - 1

    # Fahrbahn: geschlossenes Band
    reihen = []
    for i in range(n):
        a, b = P[(i - 1) % n], P[(i + 1) % n]
        tx, ty = b[0] - a[0], b[1] - a[1]; l = math.hypot(tx, ty) or 1; nx, ny = -ty / l, tx / l
        reihen.append([ecke(P[i][0] + nx * halb * (2 * k / QUER - 1), P[i][1] + ny * halb * (2 * k / QUER - 1), P[i][2]) for k in range(QUER + 1)])
    for i in range(n):
        r0, r1 = reihen[i], reihen[(i + 1) % n]
        for k in range(QUER):
            I += [r0[k], r1[k], r0[k + 1], r0[k + 1], r1[k], r1[k + 1]]
    # Steg zwischen Bahn und Boxengasse
    st = d.get('steg')
    if st and len(st.get('pts', [])) > 1:
        S = st['pts']; hb = st.get('b', 2) / 2; prev = None
        for j in range(len(S)):
            a, b = S[max(0, j - 1)], S[min(len(S) - 1, j + 1)]
            tx, ty = b[0] - a[0], b[1] - a[1]; l = math.hypot(tx, ty) or 1; nx, ny = -ty / l, tx / l
            cur = (ecke(S[j][0] - nx * hb, S[j][1] - ny * hb, 0), ecke(S[j][0] + nx * hb, S[j][1] + ny * hb, 0))
            if prev: I += [prev[0], cur[0], prev[1], prev[1], cur[0], cur[1]]
            prev = cur
    # Boxengasse
    # 19.12.2026 (Gnen54): druckDreiecke = weitere Flaechen mit Druckbild (gedruckte Boxenflaeche neben der DXF-Gasse)
    t = (d.get('boxDreiecke') or []) + (d.get('druckDreiecke') or [])
    for j in range(0, len(t) - 5, 6):
        I += [ecke(t[j], t[j + 1], 0), ecke(t[j + 2], t[j + 3], 0), ecke(t[j + 4], t[j + 5], 0)]
    assert len(E) < 65536
    ecken = np.array(E, dtype='<f4'); idx = np.array(I, dtype='<u2')
    open(os.path.join(ziel, 'szene.bin'), 'wb').write(ecken.tobytes() + idx.tobytes())
    teile = [{'name': 'matte', 'variante': 0, 'tex': 0, 'ecke0': 0, 'ecken': len(E), 'index0': 0, 'indizes': len(I), 'stufe': st_}
             for st_ in ('q', 'p')]
    m = {'v': 2, 'titel': 'Toernerschleife Fahrbahn (Druckbild)', 'texturen': [{'datei': 'matte.jpg', 'wdh': False}], 'varianten': 1,
         'teile': teile, 'ecken': len(E), 'indizes': len(I), 'groesse': {'breite': 1, 'tiefe': 1, 'hoehe': 1},
         'quelle': 'https://driftstrecken.de', 'autor': 'Driftstrecken.de (Layout Toernerschleife 2.0 / InDeQ-Ring), Umsetzung Gnen54',
         'lizenz': 'Freigabe Driftstrecken.de 18.11.2026 (nur OmegaSim)', 'dreiecke': {'q': len(I) // 3, 'p': len(I) // 3}}
    m.update(d.get('druckbild') or {})
    json.dump(m, open(os.path.join(ziel, 'szene.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    print(strecke, 'Ecken', len(E), 'Dreiecke', len(I) // 3)


if __name__ == '__main__':
    main(*sys.argv[1:4])
