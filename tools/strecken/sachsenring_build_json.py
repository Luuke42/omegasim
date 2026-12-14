"""Sachsenring (Deutschland) aus OpenStreetMap -> img/strecken/sachsenring.json (v1.8.261).

Daten: (c) OpenStreetMap contributors, ODbL (https://www.openstreetmap.org/copyright).
Aufruf: python -I sachsenring_build_json.py <osm.json> <ausgabe.json>
Massstab 1 m = 1.845 Einheiten (wie Hockenheim und Zolder, 1:1 GT3/LibreCorsa).
Besonderheiten des echten Sachsenrings:
  - Umlaufsinn gegen den Uhrzeigersinn (CCW, ~3.645 m GP-Kurs, 12 m Fahrbahnbreite),
  - Boxengasse links der Fahrtrichtung (boxSeite = 1 in der App, vor Start- und Zieltuerme),
  - klassische rot-gelbe Sachsenring-Randsteine (FIA-Saegezahn + Kunstrasen),
  - Baumorte aus den OSM-Waldflaechen (inkl. Wald im Sachsenkurve/Queckenberg-Dreieck und Omega-Innenfeld),
    zusaetzlich aus Sicherheitsabstand zu Kiesbetten, Auslaufzonen und Gebaeuden gefiltert."""
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from scipy import ndimage as ndi
from scipy.spatial import cKDTree

SRC, OUT = sys.argv[1], sys.argv[2]
SC = 1.845            # Einheiten je Meter (wie Hockenheim / Zolder)
HALB_M = 6.0          # halbe Fahrbahnbreite in m (Sachsenring 12 m)
LAT0, LON0 = 50.7905, 12.6880
KX = 111320 * math.cos(math.radians(LAT0))
KY = 110574
S_START = 735.0       # Start/Ziel auf der Startgeraden (exakt unter der Startampel-Bruecke laut Luftbild Z18)
S_PIT0, S_PIT1 = 485.0, 720.0   # Boxenbucht entlang der Boxenanlage (links der Fahrtrichtung)
BUCHT_M = 9.5         # Tiefe der Bucht jenseits der halben Bahn (Boxengasse ~13 m links der Mittellinie)

d = json.load(open(SRC, encoding='utf-8'))
elems = d['elements']
xy = lambda g: [((p['lon'] - LON0) * KX, -(p['lat'] - LAT0) * KY) for p in g]

# Hauptkurs: way 31321783 ("Sachsenring", geschlossene Schleife)
main_ways = [e for e in elems if e['type'] == 'way' and e.get('tags', {}).get('highway') == 'raceway'
             and e['id'] != 34402861 and not (e.get('tags', {}).get('name') or '').lower().startswith(('boxen', 'pit'))]
assert len(main_ways) >= 1, 'Kein Sachsenring-Raceway in OSM gefunden'
w0 = next((w for w in main_ways if w['id'] == 31321783), main_ways[0])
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
# Sanftes Glaetten (sigma = 3.8 m): beseitigt OSM-Polygonknicke, bewahrt enge Scheitel (Omega, Queckenberg, T1)
P1 = np.c_[ndi.gaussian_filter1d(P1[:, 0], 3.8, mode='wrap'), ndi.gaussian_filter1d(P1[:, 1], 3.8, mode='wrap')]

# Echter Sachsenring faehrt GEGEN den Uhrzeigersinn (A < 0 am Bildschirm, y nach unten)
A = 0.5 * np.sum(P1[:, 0] * np.roll(P1[:, 1], -1) - np.roll(P1[:, 0], -1) * P1[:, 1])
if A > 0:
    P1 = P1[::-1].copy()
    print('Richtung auf CCW umgekehrt')

n0 = len(P1)
Ls = float(np.sum(np.hypot(*np.diff(np.vstack([P1, P1[:1]]), axis=0).T)))
dev = cKDTree(P).query(P1)[0]
print('OSM-Laenge %.1f m, geglaettet %.1f m (echt ~3645 m), Punkte %d, maxAbw %.2f m' % (L0, Ls, n0, dev.max()))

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
    'name': 'Sachsenring',
    'quelle': 'OpenStreetMap contributors, ODbL: Mittellinie aus highway=raceway (way 31321783), 1 m = %.3f Einheiten' % SC,
    'breiteMm': round(2 * HALB_M * SC * 10.76, 1),
    'halb': round(HALB_M * SC, 3),
    'kacheln': tiles,
    'pts': [[round(float(x), 2), round(float(y), 2), int(t)] for (x, y), t in zip(E, tile_of)],
    'boxBucht': round(float(tief), 2),
    'boxSeite': 1,   # +1 in der App = links der Fahrtrichtung (echte Sachsenring-Boxengasse)
    'buchtPkt': [round(float(b), 2) for b in bp],
    'versatz': [round(float(VERS[0]), 3), round(float(VERS[1]), 3)],
}

# ---- Authentische rot-gelbe Sachsenring-Randsteine (FIA-Saegezahn + Kunstrasen) ----
tg1 = np.roll(P1, -1, axis=0) - np.roll(P1, 1, axis=0)
tg1 /= np.linalg.norm(tg1, axis=1)[:, None]
nr1 = np.c_[-tg1[:, 1], tg1[:, 0]]   # +1 = rechts, -1 = links der Fahrtrichtung
th = np.unwrap(np.arctan2(tg1[:, 1], tg1[:, 0]))
kap = ndi.gaussian_filter1d(np.gradient(th), 7.5, mode='wrap')   # rad/m, > 0 = Rechtskurve, < 0 = Linkskurve
KAPS = 1 / 240.0

kurven = []
i = 0
while i < n0:
    if abs(kap[i]) > KAPS:
        sg = 1 if kap[i] > 0 else -1
        j = i
        while j + 1 < n0 and kap[j + 1] * sg > KAPS:
            j += 1
        if j - i >= 22:
            kurven.append((i, j, sg))
        i = j + 1
    else:
        i += 1


def boxseite(k):
    return pit0 - 20 <= k <= pit1 + 20


def kante(i0, i1, sg, lat):
    pts = []
    for k in range(i0, i1 + 1, 2):
        km = k % n0
        if sg < 0 and boxseite(km):
            continue   # links liegt die Boxengasse
        q = (P1[km] + nr1[km] * sg * lat / SC) * SC - VERS
        pts.append([round(float(q[0]), 2), round(float(q[1]), 2)])
    return pts


KERB_ROT = [0.84, 0.14, 0.12]
KERB_GELB = [0.96, 0.78, 0.10]
mk = []
for (i0, i1, sg) in kurven:
    L1 = i1 - i0
    # Innen am Scheitel, aussen am Kurvenausgang (und Anbremsen bei engen Kurven)
    maxk = float(np.abs(kap[i0:i1 + 1]).max())
    spans = [(sg, 0.14, 0.86, 0), (-sg, 0.62, 1.0, 14)]
    if maxk > 1 / 85.0:
        spans.append((-sg, -0.18, 0.12, 0))   # Anbrems-Randstein aussen vor engen Kurven (T1, Omega, Queckenberg)
    for seite_k, a0, a1, extra in spans:
        z = kante(int(i0 + L1 * a0), int(i0 + L1 * a1) + extra, seite_k, out['halb'] + 0.95)
        if len(z) > 3:
            mk.append({'b': 2.25, 'farbe': KERB_ROT, 'farbe2': KERB_GELB, 'streifen': 1.84, 'pts': z})

out['markierungen'] = mk
print('Kurven', len(kurven), 'Randstein-Linien', len(mk), 'Punkte', sum(len(m['pts']) for m in mk))

# ---- Boxenmauer (steg) zwischen Fahrbahn und linker Boxengasse ----
rang = range(ip0 + 14, ip1 - 14)
if len(rang) > 4:
    nE = np.roll(E, -1, axis=0) - np.roll(E, 1, axis=0)
    nE /= np.linalg.norm(nE, axis=1)[:, None]
    nrE = np.c_[-nE[:, 1], nE[:, 0]]
    # Links der Fahrtrichtung = -nrE
    out['steg'] = {
        'b': 2.4,
        'pts': [[round(float(E[k][0] - nrE[k][0] * (out['halb'] + 3.0)), 2),
                 round(float(E[k][1] - nrE[k][1] * (out['halb'] + 3.0)), 2)] for k in rang],
    }

# ---- Baeume aus OSM (Wald, Baumreihen, Einzelbaeume) + Schutzabstand zu Kiesbetten ----
from zolder_osm_lib import lade, flaechen, projektion, im_polygon
proj = projektion(KX, KY, LAT0, LON0, SC, VERS)
rng = np.random.RandomState(2026)
wald = flaechen(elems, proj, lambda t: t.get('landuse') == 'forest' or t.get('natural') == 'wood')
haus = flaechen(elems, proj, lambda t: 'building' in t)
kies = flaechen(elems, proj, lambda t: t.get('surface') in ('gravel', 'fine_gravel', 'sand') or t.get('landcover') == 'gravel')
wasser = flaechen(elems, proj, lambda t: t.get('natural') == 'water')

M = P1 * SC - VERS
kdM = cKDTree(M)
pitm = np.zeros(len(M), bool)
pitm[max(0, pit0 - 25):min(len(M), pit1 + 25)] = True

cand = []
step_b = 11.5 * SC
lo = M.min(0) - 150.0 * SC
hi = M.max(0) + 150.0 * SC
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
        uu = np.arange(0, ss[-1], 8.0 * SC)
        cand.append(np.c_[np.interp(uu, ss, L_[:, 0]), np.interp(uu, ss, L_[:, 1])])
    elif e['type'] == 'node' and t.get('natural') == 'tree':
        p_ = proj([e])
        cand.append(p_)

# Charakteristische Baumgruppe mitten in der Omega-Kurve (laut Luftbild Z18) ergaenzen, falls OSM dort kein wood-Polygon hat
omega_lat, omega_lon = 50.79055, 12.69280
om_c = proj([{'lat': omega_lat, 'lon': omega_lon}])[0]
if not cand or cKDTree(np.vstack(cand)).query(om_c)[0] > 18 * SC:
    ang_o = np.linspace(0, 2 * math.pi, 11, endpoint=False)
    om_pts = [om_c + np.array([math.cos(a) * r * SC, math.sin(a) * r * SC]) for a, r in zip(ang_o, rng.uniform(4, 15, len(ang_o)))]
    om_pts.append(om_c)
    cand.append(np.array(om_pts))

baeume = []
if cand:
    Qb = np.vstack(cand)
    db, ib = kdM.query(Qb)
    dm = db / SC
    ok = (dm >= np.where(pitm[ib], 32.0, 18.0)) & (dm <= 145.0)
    # Keine Baeume in Gebaeuden, Wasser oder Kiesbetten (mit Randpuffer)
    for a, _ in haus + wasser + kies:
        pad = 5.5 * SC
        sel = np.nonzero(ok & (Qb[:, 0] > a[:, 0].min() - pad) & (Qb[:, 0] < a[:, 0].max() + pad)
                         & (Qb[:, 1] > a[:, 1].min() - pad) & (Qb[:, 1] < a[:, 1].max() + pad))[0]
        if len(sel):
            nah = im_polygon(Qb[sel], a)
            if len(a) <= 40:
                for k_ in range(len(a)):
                    nah |= np.hypot(Qb[sel, 0] - a[k_, 0], Qb[sel, 1] - a[k_, 1]) < pad
            ok[sel[nah]] = False
    Qb = Qb[ok]
    dm = dm[ok]
    n_max = 460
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
