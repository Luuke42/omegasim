#!/usr/bin/env python3
"""Toernerschleife 2.0 wie V3 (Gnen54 29.11.2026): Zwischen Steg und Boxengasse kein Gruen mehr - der Zwickel in
der Kurve zwischen Steg und Gasse wird Teil der Gassenflaeche (boxDreiecke). Rasterfeld 0,4 Einheiten.
Aufruf: python3 tools/strecken/gasse_fuellen.py img/strecken/indeq-ring.json ..."""
import json, sys
import numpy as np
from scipy.spatial import cKDTree

G = 0.4
for pfad in sys.argv[1:]:
    d = json.load(open(pfad))
    P = np.array(d['pts'], float)[:, :2]; h = d['halb']
    S = np.array(d['steg']['pts'], float)
    TR = np.array(d['boxDreiecke'], float).reshape(-1, 3, 2)
    dicht = lambda Q, n=8: np.vstack([np.linspace(Q[i], Q[i + 1], n) for i in range(len(Q) - 1)])
    kP, kS = cKDTree(dicht(np.vstack([P, P[:1]]))), cKDTree(dicht(S))
    # Gassenflaeche als Punktwolke (Dreiecksraster) fuer den Abstand
    def in_gasse(Q):
        a, b, c = TR[:, 0][None], TR[:, 1][None], TR[:, 2][None]; q = Q[:, None, :]
        kr = lambda u, v: (v[..., 0] - u[..., 0]) * (q[..., 1] - u[..., 1]) - (v[..., 1] - u[..., 1]) * (q[..., 0] - u[..., 0])
        d1, d2, d3 = kr(a, b), kr(b, c), kr(c, a)
        return np.any(((d1 >= 0) & (d2 >= 0) & (d3 >= 0)) | ((d1 <= 0) & (d2 <= 0) & (d3 <= 0)), axis=1)
    lo, hi = S.min(0) - 10, S.max(0) + 10
    xs, ys = np.arange(lo[0], hi[0], G), np.arange(lo[1], hi[1], G)
    X, Y = np.meshgrid(xs, ys); C = np.c_[X.ravel(), Y.ravel()] + G / 2
    ing = in_gasse(C)
    gpts = C[ing]
    kG = cKDTree(gpts) if len(gpts) else None
    dP, _ = kP.query(C); dS, _ = kS.query(C); dG, _ = kG.query(C)
    sb = d['steg'].get('b', 2.0)
    sel = (~ing) & (dP > h + 0.2) & (dS > sb / 2 + 0.2) & (dS < 7.0) & (dG < 3.0)
    neu = []
    for cx, cy in C[sel]:
        a = (cx - G / 2 - 0.02, cy - G / 2 - 0.02); b = (cx + G / 2 + 0.02, cy - G / 2 - 0.02)
        c = (cx + G / 2 + 0.02, cy + G / 2 + 0.02); e = (cx - G / 2 - 0.02, cy + G / 2 + 0.02)
        neu += [*a, *b, *c, *a, *c, *e]
    d['boxDreiecke'] = list(d['boxDreiecke']) + [round(float(v), 2) for v in neu]          # flache Liste wie bisher
    json.dump(d, open(pfad, 'w'), separators=(',', ':'))
    print(pfad, 'Zwickel-Felder', int(sel.sum()), 'Dreiecke neu', len(neu) // 6)
