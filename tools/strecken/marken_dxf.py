#!/usr/bin/env python3
"""Markierungen aus einer Zusatz-DXF (Gnen54, 29.11.2026: Add-Toernerschleife_V1_V2.dxf) in die JSON der
Toernerschleife 2.0 (mit/ohne Bruecke) uebernehmen. Gleiches Koordinatensystem wie die DXF der Strecke
(JSON = (x*K, -y*K) - _versatz). Ersetzt die Felder markierungen und flaechen.
- geschlossene Polylinie (Pfeil)            -> weisse Flaeche
- Linien im Boxenbereich (gerade, achsparallel, kurz) -> gelb gestrichelt
- alle anderen Linien/Splines              -> weiss gestrichelt (Ein-/Ausfahrt)
Rahmenlinien (|x| >= 1799 oder |y| >= 899) entfallen.
Aufruf: python3 tools/strecken/marken_dxf.py tools/strecken/toerner2_add.dxf img/strecken/indeq-ring.json ..."""
import json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dxfread import lies

K = 0.093023
B = round(4.0 * K, 3)
WEISS = {'b': B, 'farbe': [1, 1, 1], 'strich': [round(25 * K, 2), round(25 * K, 2)]}
GELB = {'b': B, 'farbe': [0.92, 0.78, 0.15], 'strich': [round(12 * K, 2), round(8 * K, 2)]}

def ohren(P):
    P = [tuple(q) for q in P]; idx = list(range(len(P))); D = []
    fl = sum(P[i][0] * P[(i + 1) % len(P)][1] - P[(i + 1) % len(P)][0] * P[i][1] for i in range(len(P)))
    kr = lambda a, b, c: (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    while len(idx) > 3:
        for k in range(len(idx)):
            i0, i1, i2 = idx[k - 1], idx[k], idx[(k + 1) % len(idx)]
            a, b, c = P[i0], P[i1], P[i2]
            if kr(a, b, c) * fl <= 0: continue
            if any(j not in (i0, i1, i2) and kr(a, b, P[j]) * fl > 0 and kr(b, c, P[j]) * fl > 0 and kr(c, a, P[j]) * fl > 0 for j in idx): continue
            D.append((i0, i1, i2)); idx.pop(k); break
        else: break
    if len(idx) == 3: D.append(tuple(idx))
    return D

# --pfeil-dx MM: Pfeil in x verschieben (29.11., Gnen54: auf der 2.0 lag er neben der Fahrbahn - 70 mm nach rechts)
PFEIL_DX = 0.0
if '--pfeil-dx' in sys.argv:
    k = sys.argv.index('--pfeil-dx'); PFEIL_DX = float(sys.argv[k + 1]); del sys.argv[k:k + 2]
segs, _ = lies(sys.argv[1])
# Gerade Linien, die fast genau auf einer anderen Linie liegen (doppelt gezeichnet), entfallen - sonst doppelte Striche
def _doppelt(j):
    P = np.asarray(segs[j], float)[:, :2]
    if len(P) != 2: return False
    Q = np.linspace(P[0], P[1], 20)
    for k, R in enumerate(segs):
        if k == j or len(R) <= 2: continue
        R = np.asarray(R, float)[:, :2]
        RR = np.vstack([np.linspace(R[i], R[i + 1], 10) for i in range(len(R) - 1)])
        if all(np.min(np.hypot(*(RR - q).T)) < 8 for q in Q): return True
    return False
segs = [P for j, P in enumerate(segs) if not _doppelt(j)]
for pfad in sys.argv[2:]:
    d = json.load(open(pfad)); v = np.array(d.get('_versatz', [0, 0]), float)
    ed = lambda Q: np.c_[Q[:, 0] * K, -Q[:, 1] * K] - v
    r2 = lambda Q: [[round(float(a), 2), round(float(b), 2)] for a, b in Q]
    mk, fl = [], []
    for P in segs:
        P = np.asarray(P, float)[:, :2]
        if np.all((np.abs(P[:, 0]) >= 1799) | (np.abs(P[:, 1]) >= 899)): continue
        geschlossen = len(P) >= 5 and np.hypot(*(P[0] - P[-1])) < 1e-6 or (len(P) >= 5 and len(P) <= 9 and np.hypot(*(P[0] - P[-1])) < 60)
        if geschlossen and len(P) <= 9:
            Q = P[:-1] if np.hypot(*(P[0] - P[-1])) < 1e-6 else P
            E = ed(Q + [PFEIL_DX, 0])
            fl.append([round(float(c), 2) for tr in ohren(E) for k in tr for c in E[k]])
            continue
        achs = len(P) == 2 and (abs(P[0, 0] - P[1, 0]) < 1e-3 or abs(P[0, 1] - P[1, 1]) < 0.2)
        im_box = achs and np.all((P[:, 1] > 330) & (P[:, 1] < 450))
        mk.append(dict(GELB if im_box else WEISS, pts=r2(ed(P))))
    d['markierungen'] = mk
    d['flaechen'] = [{'farbe': [1, 1, 1], 'dreiecke': fl}] if fl else []
    json.dump(d, open(pfad, 'w'), separators=(',', ':'))
    print(pfad, 'gelb', sum(m['farbe'][2] < 0.5 for m in mk), 'weiss', sum(m['farbe'][2] > 0.5 for m in mk), 'Dreiecke', len(fl[0]) // 6 if fl else 0)
