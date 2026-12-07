"""Hockenheimring -> img/strecken/hockenheim.json. Aufruf: build_json.py <maßstab Einheiten je Meter> <ausgabe>"""
import numpy as np, pickle, os, sys, json
T = os.path.dirname(os.path.abspath(__file__))
SC = float(sys.argv[1]); OUT = sys.argv[2]
P, info, nr, tg = pickle.load(open(T + '/prep.pkl', 'rb'))
n0 = len(P)
START, PIT0, PIT1 = 3340, 3000, 3335   # Index (1 m) im Uhrzeigersinn-Pfad
HALB_M = 6.75
P = np.roll(P, -START, axis=0)
pit0 = (PIT0 - START) % n0; pit1 = (PIT1 - START) % n0
# Meter -> Einheiten
Q = P * SC
Q = np.vstack([Q, Q[:1]]); s = np.r_[0, np.cumsum(np.hypot(*np.diff(Q, axis=0).T))]
L = s[-1]; STEP = 2.857
N = int(round(L / STEP)); u = np.linspace(0, L, N, endpoint=False)
E = np.c_[np.interp(u, s, Q[:, 0]), np.interp(u, s, Q[:, 1])]
E -= (E.max(0) + E.min(0)) / 2
# Indizes der Boxengasse in den neuen Punkten
ip0 = int(round(pit0 * SC / (L / N))); ip1 = int(round(pit1 * SC / (L / N)))
# Kacheln: START, STRAIGHT je 14 Punkte, PIT (ip0..ip1+1), danach Rest STRAIGHT; PIT soll letzte Kachel sein
tiles = []; tile_of = np.zeros(N, int); i = 0
while i < N:
    if i == ip0:
        tiles.append('PIT'); tile_of[ip0:] = len(tiles) - 1; break
    jj = min(i + 14, ip0)
    tiles.append('START' if i == 0 else 'STRAIGHT'); tile_of[i:jj] = len(tiles) - 1; i = jj
# Bucht je Punkt (Einheiten jenseits der halben Bahn): 9.25 m mit S-Rampe an den Enden
def sm(x): x = np.clip(x, 0, 1); return x * x * (3 - 2 * x)
tief = 9.25 * SC
bp = np.zeros(N)
for k in range(ip0, min(ip1 + 1, N)):
    uu = (k - ip0) / max(1, ip1 - ip0)
    bp[k] = tief * (sm(uu / 0.15) if uu < 0.15 else sm((1 - uu) / 0.15) if uu > 0.85 else 1)
out = {'name': 'Hockenheimring', 'quelle': 'Hockenheimring von SidewalkNZ (CC BY 4.0), Mittellinie aus dem 3D-Modell, 1 m = %.3f Einheiten' % SC,
       'breiteMm': round(2 * HALB_M * SC * 10.76, 1), 'halb': round(HALB_M * SC, 3), 'kacheln': tiles,
       'pts': [[round(float(x), 2), round(float(y), 2), int(t)] for (x, y), t in zip(E, tile_of)],
       'boxBucht': round(float(tief), 2), 'boxSeite': -1, 'buchtPkt': [round(float(b), 2) for b in bp]}
json.dump(out, open(OUT, 'w'), separators=(',', ':'))
print('N', N, 'Laenge Einheiten %.0f' % L, 'Kacheln', len(tiles), 'PIT Punkte', ip0, ip1, 'halb', out['halb'], 'bbox', (E.max(0) - E.min(0)).round(0))
