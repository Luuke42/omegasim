"""Circuit Meppen / Racepark Meppen (Deutschland) aus OpenStreetMap -> img/strecken/meppen.json (v1.8.263).

Daten: (c) OpenStreetMap contributors, ODbL (https://www.openstreetmap.org/copyright).
Aufruf: python -I meppen_build_json.py <osm.json> <ausgabe.json>
Massstab 1 m = 1.845 Einheiten (1:1 GT3/LibreCorsa wie Hockenheim, Zolder und Sachsenring).
Besonderheiten von Circuit Meppen:
  - Umlaufsinn im Uhrzeigersinn (CW, ~2.126 m GP-Kurs, 11,5 m Fahrbahnbreite),
  - Boxengasse links (nördlich) der Start-/Zielgeraden (boxSeite = 1 in der App),
  - schwarz-weisse Randsteine (wie im Luftbild Z18, FIA-Saegezahn + Kunstrasen),
  - dichter Baumguertel rund um das Gelaende aus OSM-Waldflaechen und Baumreihen."""
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from scipy import ndimage as ndi
from scipy.spatial import cKDTree

SRC, OUT = sys.argv[1], sys.argv[2]
SC = 1.845            # Einheiten je Meter (1:1 GT3-Massstab)
HALB_M = 5.75         # halbe Fahrbahnbreite in m (Circuit Meppen ~11,5 m)
LAT0, LON0 = 52.7562, 7.2805
KX = 111320 * math.cos(math.radians(LAT0))
KY = 110574
S_START = 537.0       # Start/Ziel-Linie laut Luftbild Z18 (Ende der Startboxen)
S_PIT0, S_PIT1 = 375.0, 528.0   # Boxenbucht entlang der Boxengasse (links / noerdlich der Startgeraden)
BUCHT_M = 8.5         # Tiefe der Bucht jenseits der halben Bahn

d = json.load(open(SRC, encoding='utf-8'))
elems = d['elements']
xy = lambda g: [((p['lon'] - LON0) * KX, -(p['lat'] - LAT0) * KY) for p in g]

w0 = next((e for e in elems if e['type'] == 'way' and e['id'] == 206291135), None)
assert w0 is not None, 'Circuit Meppen (way 206291135) nicht in OSM gefunden'
P = np.array(xy(w0['geometry']), float)
if np.hypot(*(P[-1] - P[0])) < 0.5:
    P = P[:-1]


def resamp(Pts, step):
    Q = np.vstack([Pts, Pts[:1]])
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(Q, axis=0).T))]
    n = int(round(s[-1] / step))
    u = np.linspace(0, s[-1], n, endpoint=False)
    return np.c_[np.interp(u, s, Q[:, 0]), np.interp(u, s, Q[:, 1])], float(s[-1])


P1, L0 = resamp(P, 1.0)
# Sanftes Glaetten (sigma = 3.2 m): erhaelt enge Infield-Schikanen und Kurvenradien von Meppen exakt
P1 = np.c_[ndi.gaussian_filter1d(P1[:, 0], 3.2, mode='wrap'), ndi.gaussian_filter1d(P1[:, 1], 3.2, mode='wrap')]

# Circuit Meppen faehrt IM Uhrzeigersinn (A > 0 am Bildschirm, y nach unten)
A = 0.5 * np.sum(P1[:, 0] * np.roll(P1[:, 1], -1) - np.roll(P1[:, 0], -1) * P1[:, 1])
if A < 0:
    P1 = P1[::-1].copy()
    print('Richtung auf CW umgekehrt')

n0 = len(P1)
Ls = float(np.sum(np.hypot(*np.diff(np.vstack([P1, P1[:1]]), axis=0).T)))
print('OSM-Laenge %.1f m, geglaettet %.1f m (echt ~2160 m), Punkte %d' % (L0, Ls, n0))

f = n0 / Ls
START = int(round(S_START * f)) % n0
P1 = np.roll(P1, -START, axis=0)
pit0 = int(round(((S_PIT0 - S_START) * f) % n0))
pit1 = int(round(((S_PIT1 - S_START) * f) % n0))

Q = P1 * SC
Q = np.vstack([Q, Q[:1]])
s = np.r_[0, np.cumsum(np.hypot(*np.diff(Q, axis=0).T))]
L = float(s[-1])
STEP = 2.857
N = int(round(L / STEP))
u = np.linspace(0, L, N, endpoint=False)
E = np.c_[np.interp(u, s, Q[:, 0]), np.interp(u, s, Q[:, 1])]
VERS = (E.max(0) + E.min(0)) / 2
E -= VERS

ip0 = int(round(pit0 * N / n0))
ip1 = min(N - 2, int(round(pit1 * N / n0)))

tiles = []
tile_of = np.zeros(N, int)
i = 0
while i < N:
    if i == ip0:
        tiles.append('PIT')
        tile_of[ip0:] = len(tiles) - 1
        break
    jj = min(i + 14, ip0)
    tiles.append('START' if i == 0 else 'STRAIGHT')
    tile_of[i:jj] = len(tiles) - 1
    i = jj


def sm(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


tief = BUCHT_M * SC
bp = np.zeros(N)
for k in range(ip0, min(ip1 + 1, N)):
    uu = (k - ip0) / max(1, ip1 - ip0)
    bp[k] = tief * (sm(uu / 0.14) if uu < 0.14 else sm((1 - uu) / 0.14) if uu > 0.86 else 1.0)

out = {
    'name': 'Racepark Meppen',
    'quelle': 'OpenStreetMap contributors, ODbL: Mittellinie aus highway=raceway (way 206291135, Circuit Meppen), 1 m = %.3f Einheiten' % SC,
    'breiteMm': round(2 * HALB_M * SC * 10.76, 1),
    'halb': round(HALB_M * SC, 3),
    'kacheln': tiles,
    'pts': [[round(float(x), 2), round(float(y), 2), int(t)] for (x, y), t in zip(E, tile_of)],
    'boxBucht': round(float(tief), 2),
    'boxSeite': 1,   # +1 in der App = links (noerdlich) der Start-/Zielgeraden
    'buchtPkt': [round(float(b), 2) for b in bp],
    'versatz': [round(float(VERS[0]), 3), round(float(VERS[1]), 3)],
}

# ---- Authentische dunkelgrau-weisse Circuit-Meppen-Randsteine (laut Luftbild Z18) ----
tg1 = np.roll(P1, -1, axis=0) - np.roll(P1, 1, axis=0)
tg1 /= np.linalg.norm(tg1, axis=1)[:, None]
nr1 = np.c_[-tg1[:, 1], tg1[:, 0]]   # +1 = rechts, -1 = links der Fahrtrichtung
th = np.unwrap(np.arctan2(tg1[:, 1], tg1[:, 0]))
kap = ndi.gaussian_filter1d(np.gradient(th), 6.5, mode='wrap')
KAPS = 1 / 190.0

kurven = []
i = 0
while i < n0:
    if abs(kap[i]) > KAPS:
        sg = 1 if kap[i] > 0 else -1
        j = i
        while j + 1 < n0 and kap[j + 1] * sg > KAPS:
            j += 1
        if j - i >= 18:
            kurven.append((i, j, sg))
        i = j + 1
    else:
        i += 1


def boxseite(k):
    return pit0 - 18 <= k <= pit1 + 18


def kante(i0, i1, sg, lat):
    pts = []
    for k in range(i0, i1 + 1, 2):
        km = k % n0
        if sg < 0 and boxseite(km):
            continue   # links liegt die Boxengasse
        q = (P1[km] + nr1[km] * sg * lat / SC) * SC - VERS
        pts.append([round(float(q[0]), 2), round(float(q[1]), 2)])
    return pts


KERB_DUNKEL = [0.16, 0.17, 0.19]
KERB_WEISS = [0.95, 0.95, 0.94]
mk = []
for (i0, i1, sg) in kurven:
    L1 = i1 - i0
    maxk = float(np.abs(kap[i0:i1 + 1]).max())
    spans = [(sg, 0.15, 0.85, 0), (-sg, 0.65, 1.0, 12)]
    if maxk > 1 / 65.0:
        spans.append((-sg, -0.15, 0.10, 0))
    for seite_k, a0, a1, extra in spans:
        z = kante(int(i0 + L1 * a0), int(i0 + L1 * a1) + extra, seite_k, out['halb'] + 0.92)
        if len(z) > 3:
            mk.append({'b': 2.15, 'farbe': KERB_DUNKEL, 'farbe2': KERB_WEISS, 'streifen': 1.75, 'pts': z})

out['markierungen'] = mk
print('Kurven', len(kurven), 'Randstein-Linien', len(mk), 'Punkte', sum(len(m['pts']) for m in mk))

# ---- Boxenmauer (steg) zwischen Fahrbahn und linker Boxengasse ----
rang = range(ip0 + 12, ip1 - 12)
if len(rang) > 4:
    nE = np.roll(E, -1, axis=0) - np.roll(E, 1, axis=0)
    nE /= np.linalg.norm(nE, axis=1)[:, None]
    nrE = np.c_[-nE[:, 1], nE[:, 0]]
    out['steg'] = {
        'b': 2.2,
        'pts': [[round(float(E[k][0] - nrE[k][0] * (out['halb'] + 2.8)), 2),
                 round(float(E[k][1] - nrE[k][1] * (out['halb'] + 2.8)), 2)] for k in rang],
    }

# ---- Baeume aus OSM (Waldflaechen rund um den Racepark, Baumreihen, Hecken/Schutzstreifen) ----
from zolder_osm_lib import flaechen, projektion, im_polygon
proj = projektion(KX, KY, LAT0, LON0, SC, VERS)
rng = np.random.RandomState(49716)
wald = flaechen(elems, proj, lambda t: t.get('landuse') == 'forest' or t.get('natural') in ('wood', 'scrub'))
haus = flaechen(elems, proj, lambda t: 'building' in t or t.get('tower:type') == 'cooling')
kies = flaechen(elems, proj, lambda t: t.get('natural') in ('shingle', 'sand') or t.get('surface') in ('gravel', 'sand'))
wasser = flaechen(elems, proj, lambda t: t.get('natural') == 'water')

M = P1 * SC - VERS
kdM = cKDTree(M)
pitm = np.zeros(len(M), bool)
pitm[max(0, pit0 - 25):min(len(M), pit1 + 25)] = True

cand = []
step_b = 11.0 * SC
lo = M.min(0) - 210.0 * SC
hi = M.max(0) + 210.0 * SC
for aussen, innen in wald:
    mn = np.maximum(aussen.min(0), lo)
    mx = np.minimum(aussen.max(0), hi)
    if mx[0] <= mn[0] or mx[1] <= mn[1]:
        continue
    gx, gy = np.meshgrid(np.arange(mn[0], mx[0], step_b), np.arange(mn[1], mx[1], step_b))
    Q_ = np.c_[gx.ravel(), gy.ravel()] + rng.uniform(-0.38, 0.38, (gx.size, 2)) * step_b
    if not len(Q_):
        continue
    ok = im_polygon(Q_, aussen)
    for h_ in innen:
        ok &= ~im_polygon(Q_, h_)
    cand.append(Q_[ok])

for e in elems:
    t = e.get('tags', {})
    if e['type'] == 'way' and t.get('natural') == 'tree_row' and 'geometry' in e:
        L_ = proj(e['geometry'])
        ss = np.r_[0, np.cumsum(np.hypot(*np.diff(L_, axis=0).T))]
        if ss[-1] < 1:
            continue
        uu = np.arange(0, ss[-1], 8.5 * SC)
        cand.append(np.c_[np.interp(uu, ss, L_[:, 0]), np.interp(uu, ss, L_[:, 1])])
    elif e['type'] == 'node' and t.get('natural') == 'tree':
        cand.append(proj([e]))

baeume = []
if cand:
    Qb = np.vstack(cand)
    db, ib = kdM.query(Qb)
    dm = db / SC
    ok = (dm >= np.where(pitm[ib], 34.0, 17.5)) & (dm <= 200.0)
    # Keine Baeume in Gebaeuden, Kuehlturm, Wasser oder Kiesbetten
    for a, _ in haus + wasser + kies:
        pad = 6.0 * SC
        sel = np.nonzero(ok & (Qb[:, 0] > a[:, 0].min() - pad) & (Qb[:, 0] < a[:, 0].max() + pad)
                         & (Qb[:, 1] > a[:, 1].min() - pad) & (Qb[:, 1] < a[:, 1].max() + pad))[0]
        if len(sel):
            nah = im_polygon(Qb[sel], a)
            if len(a) <= 45:
                for k_ in range(len(a)):
                    nah |= np.hypot(Qb[sel, 0] - a[k_, 0], Qb[sel, 1] - a[k_, 1]) < pad
            ok[sel[nah]] = False
    Qb = Qb[ok]
    dm = dm[ok]
    n_max = 420
    if len(Qb) > n_max:
        order = np.argsort(dm * (0.65 + rng.uniform(0, 0.7, len(dm))))
        Qb = Qb[order[:n_max]]
    hoch = (8.5 + rng.uniform(0, 7.5, len(Qb))) * SC
    baeume = [[round(float(x), 1), round(float(y), 1), round(float(h_), 1)] for (x, y), h_ in zip(Qb, hoch)]

out['baeume'] = baeume
print('Baeume', len(baeume))

os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
json.dump(out, open(OUT, 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
print('N', N, 'Laenge Einheiten %.0f (%.0f m)' % (L, L / SC), 'Kacheln', len(tiles),
      'PIT Punkte', ip0, ip1, 'halb', out['halb'], 'bbox', (E.max(0) - E.min(0)).round(0))
