#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Automodell verkleinern: volle Fassung (auto.bin) oder leichte Fassung (auto_perf.bin) auf eine Dreieckszahl.

v1.8.78 BESTELLT: "the new app is over 100mb big ... Can you not simplify it? Should be less than 50 mb ideally".
Die Modelle von gt3, amggt und caravelle (PR 28) hatten 2,0 / 0,5 / 1,7 Mio. Dreiecke, aufgeteilt in Stuecke zu
je hoechstens 65 535 Ecken (uint16). Fuer ein Auto, das im Spiel einige hundert Pixel gross ist, viel zu viel.

Unterschied zu tools/modell_perf.py (das je Teil fuer sich vereinfacht):
- Teile mit gleichem Namen ohne Endnummer ("Karosserie 1".."Karosserie 17"), gleicher Textur, Rolle, Gruppe und Achse
  werden erst ZUSAMMENGELEGT. Die Stuecke waren nur der Ecken-Grenze wegen getrennt; vereinfacht man sie einzeln,
  reissen an den Stueckgrenzen Spalten auf.
- Ecken werden nach Lage verschweisst (auf 1e-5 gerundet), damit Stueckgrenzen und Texturnaehte fuer die Vereinfachung
  zusammenhaengen. Vereinfacht wird mit MeshLabs Quadrik-Kantenkollaps (pymeshlab) OHNE neue Lagen (optimalplacement aus,
  echter Halbkanten-Kollaps) und mit Schutz gegen umklappende Dreiecke (preservenormal). Der Versuch, aus der Kollaps-Folge
  von fast_simplification Originalecken zu nehmen (wie modell_perf.py), knautschte die Karosserie bei starker
  Vereinfachung: die Quadrik waehlte die Kollapse fuer neue Lagen, die dann nicht genommen wurden.
- Jede Ecke eines neuen Dreiecks liegt so auf einer Original-Lage. Liegen dort mehrere Originalecken (Texturnaht, harte
  Kante), nimmt das Dreieck die Kombination, deren Texturkoordinaten am dichtesten beieinander liegen und deren Normalen zur
  Flaechennormale passen: die Lackierung bleibt, wo sie war, auch an Naehten.
- pymeshlab laeuft hier nur unter Python 3.12 (unter 3.8 stuerzt der Import ab): py -3.12 tools/modell_klein.py ...
- Danach wieder in Stuecke zu hoechstens 65 535 Ecken geteilt (Namen "Karosserie 1", "Karosserie 2", ...).
- Zusammenhaengende Flaechen unter KLEIN_FLAECHE Dreiecken bleiben ganz (kleine Fluegel, Spiegel verschwaenden sonst).

Aufruf: py -3.12 tools/modell_klein.py <ordner> <ziel_dreiecke> [--aus auto] [--nach auto|auto_perf]
  --aus  Quelle (auto = auto.bin/auto.json, Vorgabe)
  --nach Ziel: auto (ueberschreibt die volle Fassung, auto.json behaelt alle anderen Felder) oder auto_perf
         (schreibt auto_perf.bin/.json wie modell_perf.py und setzt "perf" in auto.json).
Danach die leichte Fassung wieder packen: python tools/bin_kompakt.py <ordner> (Format k16, siehe dort).
Die Originale stehen in der git-Geschichte.
"""
import json
import os
import re
import sys

import numpy as np
import pymeshlab
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

KLEIN_FLAECHE = 120
MIN_GRUPPE = 1500        # keine Gruppe (Reifen, Leuchten) unter 1500 Dreiecke, wenn sie mehr hatte
MAX_ECKEN = 65535


def lade(d, name):
    meta = json.load(open(os.path.join(d, name + '.json'), encoding='utf-8'))
    if name != 'auto':
        voll = json.load(open(os.path.join(d, 'auto.json'), encoding='utf-8'))
        voll.update({k: meta[k] for k in ('ecken', 'indizes', 'indexAb', 'teile')})
        meta = voll
    # beide Eckenformate (float32 und k16 aus tools/bin_kompakt.py)
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import bin_kompakt
    _m, E, I = bin_kompakt.lesen(os.path.join(d, name + '.json'), os.path.join(d, name + '.bin'))
    for k in ('format', 'quant'):
        meta.pop(k, None)
    return meta, E, I


def gruppen(meta):
    """Teile mit gleichem Grundnamen und gleichen Eigenschaften -> Liste von (Schluessel, [Teile])."""
    out = {}
    for t in meta['teile']:
        basis = re.sub(r'\s+\d+$', '', str(t.get('name', '')))
        rest = tuple(sorted((k, json.dumps(v, sort_keys=True)) for k, v in t.items()
                            if k not in ('name', 'ecke0', 'ecken', 'index0', 'indizes')))
        out.setdefault((basis, rest), []).append(t)
    return list(out.items())


def dezimieren(P, F, anteil):
    """MeshLab-Quadrik ohne neue Lagen. P (n,3) verschweisste Lagen, F (m,3). Rueckgabe F2 in Indizes von P."""
    ms = pymeshlab.MeshSet()
    ms.add_mesh(pymeshlab.Mesh(vertex_matrix=P.astype(np.float64), face_matrix=F.astype(np.int32)))
    ms.meshing_decimation_quadric_edge_collapse(targetfacenum=max(4, int(len(F) * anteil)), qualitythr=0.3,
                                                preserveboundary=False, preservenormal=True,
                                                preservetopology=False, optimalplacement=False, planarquadric=True,
                                                autoclean=True)
    m = ms.current_mesh()
    Q, F2 = m.vertex_matrix(), m.face_matrix()
    # Lagen zurueck auf die Eingabe (optimalplacement aus: jede Lage ist eine Eingabelage)
    schl = {tuple(x): i for i, x in enumerate(np.round(P, 5).tolist())}
    um = np.array([schl[tuple(x)] for x in np.round(Q, 5).tolist()], dtype=np.int64)
    return um[F2]


def vereinfache(V, T, anteil):
    """V (n,8) Originalecken, T (m,3) Dreiecke. Rueckgabe (bleib, T2): Indizes der bleibenden Originalecken und die
    Dreiecke darauf (neu nummeriert)."""
    if anteil >= 0.98 or len(T) <= KLEIN_FLAECHE:
        return np.arange(len(V)), T
    Pr = np.round(V[:, :3].astype(np.float64), 5)
    _, lage = np.unique(Pr, axis=0, return_inverse=True)
    lage = lage.reshape(-1)
    nl = int(lage.max()) + 1
    P = np.zeros((nl, 3), dtype=np.float64)
    P[lage] = V[:, :3]
    TL = lage[T]
    gut = (TL[:, 0] != TL[:, 1]) & (TL[:, 1] != TL[:, 2]) & (TL[:, 0] != TL[:, 2])
    T, TL = T[gut], TL[gut]
    # Kleine zusammenhaengende Flaechen (ueber Lage) bleiben ganz, der Rest wird gemeinsam vereinfacht
    zeilen = np.concatenate([TL[:, 0], TL[:, 1], TL[:, 2]]); spalten = np.concatenate([TL[:, 1], TL[:, 2], TL[:, 0]])
    g = coo_matrix((np.ones(len(zeilen)), (zeilen, spalten)), shape=(nl, nl))
    _, komp = connected_components(g, directed=False)
    dk = komp[TL[:, 0]]
    groesse = np.bincount(dk)
    klein = groesse[dk] <= KLEIN_FLAECHE
    T_fest = T[klein]
    TLg = TL[~klein]
    if len(TLg):
        a_gross = max(0.01, min(1.0, (len(T) * anteil - len(T_fest)) / len(TLg)))
        FL = dezimieren(P, TLg, a_gross)
    else:
        FL = np.zeros((0, 3), dtype=np.int64)
    # Ecken waehlen: je Lage die verschiedenen Originalecken (nach Attributen) als Kandidaten
    attr0 = np.round(V[:, 3:8].astype(np.float64), 4)
    ordnung = np.lexsort(tuple(attr0[:, k] for k in range(4, -1, -1)) + (lage,))
    attr = attr0[ordnung]
    lo = lage[ordnung]
    neu_gruppe = np.ones(len(ordnung), dtype=bool)
    neu_gruppe[1:] = (lo[1:] != lo[:-1]) | np.any(attr[1:] != attr[:-1], axis=1)
    kand_ecken = ordnung[neu_gruppe]
    kand_lage = lage[kand_ecken]
    start = np.searchsorted(kand_lage, np.arange(nl))
    ende = np.searchsorted(kand_lage, np.arange(nl), side='right')
    anz = np.minimum(ende - start, 4)
    if len(FL):
        p0, p1, p2 = P[FL[:, 0]], P[FL[:, 1]], P[FL[:, 2]]
        fn = np.cross(p1 - p0, p2 - p0)
        fn /= np.maximum(1e-12, np.linalg.norm(fn, axis=1))[:, None]
        bestd = np.full(len(FL), np.inf); best = np.zeros((len(FL), 3), dtype=np.int64)
        A = [anz[FL[:, k]] for k in range(3)]
        for i in range(4):
            for j in range(4):
                for k in range(4):
                    hat = (A[0] > i) & (A[1] > j) & (A[2] > k)
                    if not hat.any():
                        continue
                    c = np.zeros((len(FL), 3), dtype=np.int64)
                    c[hat, 0] = kand_ecken[start[FL[hat, 0]] + i]
                    c[hat, 1] = kand_ecken[start[FL[hat, 1]] + j]
                    c[hat, 2] = kand_ecken[start[FL[hat, 2]] + k]
                    uv = V[c, 6:8].astype(np.float64)
                    d = (np.linalg.norm(uv[:, 0] - uv[:, 1], axis=1) + np.linalg.norm(uv[:, 1] - uv[:, 2], axis=1)
                         + np.linalg.norm(uv[:, 2] - uv[:, 0], axis=1))
                    nn = V[c, 3:6].astype(np.float64)
                    d = d + 0.05 * np.sum(1 - np.einsum('fkd,fd->fk', nn, fn), axis=1)
                    d[~hat] = np.inf
                    besser = d < bestd
                    bestd[besser] = d[besser]; best[besser] = c[besser]
        T_neu = best
    else:
        T_neu = np.zeros((0, 3), dtype=np.int64)
    T2 = np.concatenate([T_fest, T_neu])
    bleib = np.unique(T2)
    um = np.full(len(V), -1, dtype=np.int64); um[bleib] = np.arange(len(bleib))
    return bleib, um[T2]


def glatte_normalen(V, T):
    """Normalen nach dem Vereinfachen neu: die behaltenen Ecken trugen die Normalen der dichten Originalflaeche (kleine
    Beulen), auf dem groben Netz gab das fleckige Schattierung. Gemittelt wird ueber alle Dreiecke an derselben Lage mit
    derselben alten Normale (auf 0,1 gerundet): Texturnaehte werden glatt, harte Kanten (getrennte Normalen im Original)
    bleiben hart. Weicht der Mittelwert mehr als 40 Grad von der alten Normale ab, bleibt die alte."""
    if not len(T):
        return V
    V = V.copy()
    schl = np.concatenate([np.round(V[:, :3].astype(np.float64), 5), np.round(V[:, 3:6].astype(np.float64), 1)], axis=1)
    _, gr = np.unique(schl, axis=0, return_inverse=True)
    gr = gr.reshape(-1)
    p = V[:, :3].astype(np.float64)
    fn = np.cross(p[T[:, 1]] - p[T[:, 0]], p[T[:, 2]] - p[T[:, 0]])
    S = np.zeros((gr.max() + 1, 3))
    for k in range(3):
        np.add.at(S, gr[T[:, k]], fn)
    n = S[gr]
    n /= np.maximum(1e-12, np.linalg.norm(n, axis=1))[:, None]
    alt = V[:, 3:6].astype(np.float64)
    alt_n = alt / np.maximum(1e-12, np.linalg.norm(alt, axis=1))[:, None]
    # Wicklung kann im Original andersherum sein: Vorzeichen nach der alten Normale
    dot = np.sum(n * alt_n, axis=1)
    n[dot < 0] *= -1
    gut = np.abs(dot) > np.cos(np.radians(40))
    V[gut, 3:6] = n[gut].astype(np.float32)
    return V


def stuecke(V, T):
    """Dreiecke der Reihe nach in Stuecke mit hoechstens MAX_ECKEN Ecken."""
    out = []
    i = 0
    while i < len(T):
        gesehen = {}
        j = i
        while j < len(T):
            neu = [e for e in T[j] if e not in gesehen]
            if len(gesehen) + len(set(neu)) > MAX_ECKEN:
                break
            for e in neu:
                gesehen.setdefault(int(e), len(gesehen))
            j += 1
        ecken = np.fromiter(gesehen.keys(), dtype=np.int64)
        um = np.full(len(V), -1, dtype=np.int64); um[ecken] = np.arange(len(ecken))
        out.append((V[ecken], um[T[i:j]]))
        i = j
    return out


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        return 1
    d, ziel = sys.argv[1], int(sys.argv[2])
    arg = sys.argv[3:]
    aus = arg[arg.index('--aus') + 1] if '--aus' in arg else 'auto'
    nach = arg[arg.index('--nach') + 1] if '--nach' in arg else 'auto'
    meta, E, I = lade(d, aus)
    gesamt = meta['indizes'] // 3
    gr = []
    for (basis, _), teile in gruppen(meta):
        Vs, Ts, off = [], [], 0
        for t in teile:
            Vs.append(E[t['ecke0']:t['ecke0'] + t['ecken']])
            Ts.append(I[t['index0']:t['index0'] + t['indizes']].astype(np.int64).reshape(-1, 3) + off)
            off += t['ecken']
        gr.append((basis, teile[0], np.concatenate(Vs), np.concatenate(Ts)))
    # Anteil suchen, mit dem die Summe das Ziel trifft (kleine Gruppen bleiben ganz)
    def summe(a):
        return sum(min(len(T), max(MIN_GRUPPE, len(T) * a)) for _, _, _, T in gr)
    lo, hi = 0.001, 1.0
    for _ in range(40):
        mid = (lo + hi) / 2
        if summe(mid) > ziel: hi = mid
        else: lo = mid
    anteil = lo
    print('%s: %d Dreiecke, Ziel %d, Anteil %.3f' % (d, gesamt, ziel, anteil))
    ecken_neu, idx_neu, teile_neu = [], [], []
    e0 = i0 = 0
    zwillinge = {}
    for basis, vorlage, V, T in gr:
        a = min(1.0, max(anteil, MIN_GRUPPE / max(1, len(T))))
        # Scheinwerfer und Scheinwerferglas haben dieselben Dreiecke (Glas leicht nach aussen versetzt): gleich
        # vereinfachen, sonst stechen sie durcheinander.
        k = (len(V), T.tobytes())
        if k not in zwillinge:
            zwillinge[k] = vereinfache(V, T, a)
        bleib, T2 = zwillinge[k]
        V2 = np.asarray(V[bleib], dtype=np.float32)
        if len(T2) < len(T):
            V2 = glatte_normalen(V2, T2)
        st = stuecke(V2, T2)
        for k, (Vk, Tk) in enumerate(st):
            nt = {kk: vv for kk, vv in vorlage.items() if kk not in ('ecke0', 'ecken', 'index0', 'indizes')}
            nt['name'] = basis if len(st) == 1 else '%s %d' % (basis, k + 1)
            nt.update({'ecke0': e0, 'ecken': int(len(Vk)), 'index0': i0, 'indizes': int(Tk.size)})
            teile_neu.append(nt)
            ecken_neu.append(np.asarray(Vk, dtype=np.float32))
            idx_neu.append(Tk.reshape(-1).astype(np.uint16))
            e0 += len(Vk); i0 += Tk.size
        print('   %-28s %8d -> %7d Dreiecke, %d Stueck(e)' % (basis, len(T), len(T2), len(st)))
    Ealle = np.concatenate(ecken_neu).astype(np.float32)
    Ialle = np.concatenate(idx_neu)
    with open(os.path.join(d, nach + '.bin'), 'wb') as f:
        f.write(Ealle.tobytes())
        f.write(Ialle.tobytes())
    neu = int(Ialle.size // 3)
    geom = {'ecken': int(len(Ealle)), 'indizes': int(Ialle.size), 'indexAb': int(Ealle.nbytes), 'teile': teile_neu}
    voll = json.load(open(os.path.join(d, 'auto.json'), encoding='utf-8'))
    if nach == 'auto':
        voll.update(geom)
        voll['lodVoll'] = 'v1.8.78: %d statt %d Dreiecke (tools/modell_klein.py)' % (neu, gesamt)
    else:
        info = dict({'lod': 'Performance-Fassung: %d statt %d Dreiecke (tools/modell_klein.py, Quadrik)' % (neu, gesamt)}, **geom)
        json.dump(info, open(os.path.join(d, nach + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        voll['perf'] = nach
    json.dump(voll, open(os.path.join(d, 'auto.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('%s -> %s: %d -> %d Dreiecke, %.1f MB' % (d, nach, gesamt, neu, os.path.getsize(os.path.join(d, nach + '.bin')) / 1e6))
    return 0


if __name__ == '__main__':
    sys.exit(main())
