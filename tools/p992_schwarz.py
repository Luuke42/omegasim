#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Teile des Porsche 992 GT3 R, die am echten Auto schwarz sind, aus der lackierten Karosserie herausloesen.

v1.7.104 BESTELLT: "make sure that parts of the porsche that are black IRL (zB die Lueftung oder so hinter den
vorderraedern?) are also black in the models". Seit v1.6.113 gibt es den Teil EXT_Carpaint_Schwarz (Rolle 'anbau',
schwarze Textur, wird nicht umgefaerbt) mit Fluegel und Diffusor; er teilt die Ecken mit EXT_Carpaint_Inst und liegt im
Indexpuffer direkt dahinter. Dieses Skript sortiert weitere Dreiecke der Karosserie in diesen Bereich um:
  - alle kleinen, nicht mit der Aussenhaut verbundenen Stuecke (Gitter und Lamellen in den Frontoeffnungen, Canards,
    die Lamellen in der Lueftung hinter den Vorderraedern, Rahmen der hinteren Seitenfenster, Schwanenhals-Halter des
    Fluegels, Teile am Heck), ausser dem Ueberrollkaefig im Innenraum;
  - Frontsplitter (Unterkante vorn) und Seitenschweller samt Verlaengerungen vor und hinter der Tuer;
  - die vertieften Flaechen der Lueftung hinter den Vorderraedern und des Lufteinlasses vor den Hinterraedern
    (gegenueber der Aussenhaut um mehr als 3,5 cm nach innen versetzt).
Die Performance-Fassung (auto_perf) hatte keinen schwarzen Teil: dort bekommt jedes Karosserie-Dreieck die Zuordnung des
naechsten Dreiecks der vollen Fassung, und ein eigener Teil EXT_Carpaint_Schwarz wird angelegt.
Laeuft nur einmal (Merker "schwarzTeile" in auto.json). Aufruf (aus dem Repo): python tools/p992_schwarz.py
"""
import json
import os
import numpy as np
from scipy.ndimage import maximum_filter
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ORD = os.path.join(REPO, 'img', 'autos', 'p992gt3r') + os.sep
INST, SCHWARZ = 'EXT_Carpaint_Inst', 'EXT_Carpaint_Schwarz'


def lade(name):
    meta = json.load(open(ORD + name + '.json', encoding='utf-8'))
    daten = bytearray(open(ORD + name + '.bin', 'rb').read())
    ecken = np.frombuffer(bytes(daten[:meta['ecken'] * 32]), '<f4').reshape(-1, 8)
    return meta, daten, ecken


def speichern(name, meta, daten):
    open(ORD + name + '.bin', 'wb').write(daten)
    json.dump(meta, open(ORD + name + '.json', 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, indent=1)


def indizes(meta, daten, t):
    ab = meta['indexAb']
    return np.frombuffer(bytes(daten[ab + t['index0'] * 2: ab + (t['index0'] + t['indizes']) * 2]), '<u2').astype(np.int64).reshape(-1, 3)


def schreibe_indizes(meta, daten, index0, T):
    ab = meta['indexAb']
    daten[ab + index0 * 2: ab + (index0 + T.size) * 2] = T.astype('<u2').tobytes()


def karosserie(meta):
    return max((t for t in meta['teile'] if t['name'] == INST), key=lambda t: t['indizes'])


def schwarz_wahl(T, P):
    """T: (k,3) Indizes, P: (n,3) Positionen. Liefert bool (k,): Dreieck ist am echten Auto schwarz."""
    # Stuecke ueber gemeinsame Positionen (Naehte haben doppelte Ecken)
    _, inv = np.unique(np.round(P / 1e-4).astype(np.int64), axis=0, return_inverse=True)
    Ti = inv.ravel()[T]
    n = Ti.max() + 1
    g = coo_matrix((np.ones(2 * len(T)), (np.r_[Ti[:, 0], Ti[:, 1]], np.r_[Ti[:, 1], Ti[:, 2]])), shape=(n, n))
    _, lab = connected_components(g, directed=False)
    lab = lab[Ti[:, 0]]
    haupt = lab == np.bincount(lab).argmax()
    E = P[T]
    x, y, z = E.mean(1).T
    ax = np.abs(x)
    kaefig = ~haupt & (ax < 0.55) & (y > 0.35) & (z > -1.25) & (z < 0.95)
    klein = ~haupt & ~kaefig
    splitter = haupt & (z > 1.6) & (y < 0.14)
    schweller = haupt & (ax > 0.7) & (z > -1.0) & (z < 1.1) & (E[:, :, 1].max(1) < 0.215)
    # Aussenhaut je 2-cm-Zelle (z, y): groesstes |x| der Hauptschale in 7 x 7 Zellen
    G = 0.02
    Hv = P[np.unique(T[haupt])]
    zi = np.floor((Hv[:, 2] + 2.5) / G).astype(int); yi = np.floor((Hv[:, 1] + 0.2) / G).astype(int)
    gitter = np.zeros((zi.max() + 10, yi.max() + 10))
    np.maximum.at(gitter, (zi, yi), np.abs(Hv[:, 0]))
    gitter = maximum_filter(gitter, size=7)
    a = np.floor((E[..., 2] + 2.5) / G).astype(int).clip(0, gitter.shape[0] - 1)
    b = np.floor((E[..., 1] + 0.2) / G).astype(int).clip(0, gitter.shape[1] - 1)
    tief = haupt & ((gitter[a, b] - np.abs(E[..., 0])).min(1) > 0.035)
    lueftung_vorn = tief & (ax > 0.7) & (z > 0.6) & (z < 0.95) & (y > 0.22) & (y < 0.69)
    einlass_hinten = tief & (ax > 0.7) & (z > -0.74) & (z < -0.25) & (y > 0.3) & (y < 0.7)
    return klein | splitter | schweller | lueftung_vorn | einlass_hinten


def voll():
    meta, daten, E = lade('auto')
    ka = karosserie(meta)
    sw = [t for t in meta['teile'] if t['name'] == SCHWARZ][0]
    assert sw['ecke0'] == ka['ecke0'] and sw['index0'] == ka['index0'] + ka['indizes'], 'Schwarz liegt nicht hinter der Karosserie'
    T, S = indizes(meta, daten, ka), indizes(meta, daten, sw)
    P = E[ka['ecke0']:ka['ecke0'] + ka['ecken'], :3]
    w = schwarz_wahl(T, P)
    neu = np.concatenate([T[~w], T[w], S])
    schreibe_indizes(meta, daten, ka['index0'], neu)
    ka['indizes'] = int((~w).sum() * 3)
    sw['index0'] = ka['index0'] + ka['indizes']
    sw['indizes'] = int((w.sum() + len(S)) * 3)
    meta['schwarzTeile'] = True
    speichern('auto', meta, daten)
    print('auto: %d Dreiecke der Karosserie nach schwarz (jetzt %d schwarz, %d lackiert)' % (w.sum(), sw['indizes'] // 3, ka['indizes'] // 3))
    # Bezug fuer die Performance-Fassung: Mitten aller Dreiecke der vollen Fassung mit Zuordnung
    M = np.concatenate([P[T].mean(1), P[S].mean(1)])
    return M, np.concatenate([w, np.ones(len(S), bool)])


def perf(M, schwarz):
    if not os.path.exists(ORD + 'auto_perf.json'):
        return
    meta, daten, E = lade('auto_perf')
    ka = karosserie(meta)
    T = indizes(meta, daten, ka)
    P = E[ka['ecke0']:ka['ecke0'] + ka['ecken'], :3]
    _, nah = cKDTree(M).query(P[T].mean(1))
    w = schwarz[nah]
    schreibe_indizes(meta, daten, ka['index0'], np.concatenate([T[~w], T[w]]))
    ka['indizes'] = int((~w).sum() * 3)
    sw = {'name': SCHWARZ, 'rolle': 'anbau', 'gruppe': ka.get('gruppe', 'auto'), 'tex': 'p992gt3r_ext_schwarz.jpg',
          'ecke0': ka['ecke0'], 'ecken': ka['ecken'], 'index0': ka['index0'] + ka['indizes'], 'indizes': int(w.sum() * 3)}
    meta['teile'].insert(meta['teile'].index(ka), sw)
    meta['schwarzTeile'] = True
    speichern('auto_perf', meta, daten)
    print('auto_perf: %d von %d Dreiecken der Karosserie schwarz (neuer Teil %s)' % (w.sum(), len(T), SCHWARZ))


def main():
    if json.load(open(ORD + 'auto.json', encoding='utf-8')).get('schwarzTeile'):
        print('schon erledigt (Merker schwarzTeile in auto.json)')
        return
    M, s = voll()
    perf(M, s)


if __name__ == '__main__':
    main()
