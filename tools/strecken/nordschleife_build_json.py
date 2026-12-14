"""Nuerburgring Nordschleife (Deutschland) aus OpenStreetMap -> img/strecken/nordschleife.json (v1.8.270).

Daten: (c) OpenStreetMap contributors, ODbL (https://www.openstreetmap.org/copyright).
Aufruf: python -I nordschleife_build_json.py <osm.json> <ausgabe.json>
Massstab 1 m = 1.845 Einheiten (wie Hockenheim, Zolder, Sachsenring und Meppen, 1:1 GT3/LibreCorsa).
Besonderheiten der echten Nordschleife (20,71 km, OSM Relation 38566):
  - Umlaufsinn im Uhrzeigersinn (CW), ~10 m Fahrbahnbreite (schmales Eifel-Asphaltband),
  - Start/Ziel an T13 mit rechter Boxengasse ("Boxengasse an T13", boxSeite = -1) und Boxenmauer,
  - beruehmte Steilkurven: Caracciola-Karussell (~15 Grad Ueberhoehung + Betonplatten-Innenband)
    und Kleines Karussell / Schwalbenschwanz (~11 Grad Ueberhoehung + Betonplatten-Innenband),
  - klassische rot-weisse Nordschleife-Randsteine (FIA-Saegezahn + Kunstrasen),
  - ~1.150 Eifelwald-Baumorte aus den OSM-Waldflaechen, gleichmaessig entlang aller 20,7 km verteilt."""
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from scipy import ndimage as ndi
from scipy.spatial import cKDTree

SRC, OUT = sys.argv[1], sys.argv[2]
SC = 1.845            # Einheiten je Meter (1:1 GT3/LibreCorsa)
HALB_M = 5.0          # halbe Fahrbahnbreite in m (Nordschleife ~10 m)
LAT0, LON0 = 50.3550, 6.9650
KX = 111320 * math.cos(math.radians(LAT0))
KY = 110574
BUCHT_M = 9.0         # Tiefe der Boxenbucht an T13 (rechts der Fahrtrichtung)

d = json.load(open(SRC, encoding='utf-8'))
elems = d['elements']
way_map = {e['id']: e for e in elems if e['type'] == 'way'}
rel = next((e for e in elems if e['type'] == 'relation' and e['id'] == 38566), None)
assert rel is not None, 'OSM Relation 38566 (Nuerburgring Nordschleife) nicht gefunden'

to_m = lambda p: ((p['lon'] - LON0) * KX, -(p['lat'] - LAT0) * KY)

# Geordnete 20,71-km-Schleife aus Relation 38566 zusammensetzen und Abschnittsgrenzen merken
chain = []
sec_ranges = {}   # way_id -> (s0, s1)
s_acc = 0.0
for m in rel['members']:
    if m.get('type') != 'way':
        continue
    wid = m['ref']
    w = way_map.get(wid)
    g = m.get('geometry') or (w.get('geometry') if w else None)
    if not g:
        continue
    pts = [to_m(p) for p in g]
    if chain:
        d_fwd = math.hypot(chain[-1][0] - pts[0][0], chain[-1][1] - pts[0][1])
        d_rev = math.hypot(chain[-1][0] - pts[-1][0], chain[-1][1] - pts[-1][1])
        if d_rev < d_fwd:
            pts = pts[::-1]
        s0 = s_acc
        for a, b in zip(pts[:-1], pts[1:]):
            s_acc += math.hypot(b[0] - a[0], b[1] - a[1])
        chain.extend(pts[1:])
        sec_ranges[wid] = (s0, s_acc)
    else:
        s0 = 0.0
        for a, b in zip(pts[:-1], pts[1:]):
            s_acc += math.hypot(b[0] - a[0], b[1] - a[1])
        chain.extend(pts)
        sec_ranges[wid] = (s0, s_acc)

P = np.array(chain, float)
if np.hypot(*(P[-1] - P[0])) < 1.0:
    P = P[:-1]


def resamp(Pts, step):
    Q = np.vstack([Pts, Pts[:1]])
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(Q, axis=0).T))]
    n = int(round(s[-1] / step))
    u = np.linspace(0, s[-1], n, endpoint=False)
    return np.c_[np.interp(u, s, Q[:, 0]), np.interp(u, s, Q[:, 1])], float(s[-1])


P1, L0 = resamp(P, 1.0)
# Sanftes Glaetten (sigma = 3.2 m): entfernt OSM-Knicke, bewahrt Karussell, Wehrseifen, Adenauer Forst
P1 = np.c_[ndi.gaussian_filter1d(P1[:, 0], 3.2, mode='wrap'), ndi.gaussian_filter1d(P1[:, 1], 3.2, mode='wrap')]

# Echte Nordschleife faehrt IM Uhrzeigersinn (A > 0 am Bildschirm, y nach unten)
A = 0.5 * np.sum(P1[:, 0] * np.roll(P1[:, 1], -1) - np.roll(P1[:, 0], -1) * P1[:, 1])
if A < 0:
    P1 = P1[::-1].copy()
    print('Richtung auf CW umgekehrt')

n0 = len(P1)
Ls = float(np.sum(np.hypot(*np.diff(np.vstack([P1, P1[:1]]), axis=0).T)))
dev = cKDTree(P).query(P1)[0]
print('OSM-Laenge %.1f m, geglaettet %.1f m, Punkte %d, maxAbw %.2f m' % (L0, Ls, n0, dev.max()))

# Start/Ziel auf der Geraden an T13 (way 41395670), Boxengasse unmittelbar davor rechts
t13_s0, t13_s1 = sec_ranges[41395670]
S_START = t13_s1 - 12.0        # Start/Ziel-Linie am Ende von T13 (vor Sabine-Schmitz-Kurve)
S_PIT0 = t13_s0 - 30.0         # Einfahrt Boxengasse an T13
S_PIT1 = S_START - 22.0        # Ausfahrt sauber vor der Start-/Ziellinie

f = n0 / L0
START = int(round(S_START * f)) % n0
P1 = np.roll(P1, -START, axis=0)
pit0 = int(round(((S_PIT0 - S_START) * f) % n0))
pit1 = int(round(((S_PIT1 - S_START) * f) % n0))


def meter_to_idx(sm_val, N_out):
    rel_m = (sm_val - S_START) % L0
    return int(round(rel_m / L0 * N_out)) % N_out


Q = P1 * SC
Q = np.vstack([Q, Q[:1]])
s = np.r_[0, np.cumsum(np.hypot(*np.diff(Q, axis=0).T))]
L = float(s[-1])
STEP = 4.2   # ~2,28 m je Punkt -> ~9.080 Punkte fuer 20,7 km (glatt + schlanke Dateigroesse)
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
    bp[k] = tief * (sm(uu / 0.16) if uu < 0.16 else sm((1 - uu) / 0.16) if uu > 0.84 else 1.0)

# Steilkurven: Caracciola-Karussell (way 414785755, Linkskurve -> +18 Grad Betonschale innen)
# & Kleines Karussell / Schwalbenschwanz (way 799394523, Linkskurve -> +13 Grad Betonschale innen).
# Format: [i0, i1, grad_deg, seite_innen (-1=links), anteil_beton]
bank_sonder = []
kar_s0, kar_s1 = sec_ranges[414785755]
mkar_s0, mkar_s1 = sec_ranges[799394523]
# Im Mini-Karussell ist nur der enge Linksbogen ueberhoeht
mkar_mid = mkar_s0 + (mkar_s1 - mkar_s0) * 0.42
mkar_end = mkar_s0 + (mkar_s1 - mkar_s0) * 0.82
bank_sonder.append([meter_to_idx(kar_s0, N), meter_to_idx(kar_s1, N), 18.0, -1, 0.56])
bank_sonder.append([meter_to_idx(mkar_mid, N), meter_to_idx(mkar_end, N), 13.0, -1, 0.52])

out = {
    'name': 'Nürburgring Nordschleife',
    'quelle': 'OpenStreetMap contributors, ODbL: Relation 38566 (Nuerburgring Nordschleife, 53 Abschnitte), 1 m = %.3f Einheiten' % SC,
    'breiteMm': round(2 * HALB_M * SC * 10.76, 1),
    'halb': round(HALB_M * SC, 3),
    'kacheln': tiles,
    'pts': [[round(float(x), 1), round(float(y), 1), int(t)] for (x, y), t in zip(E, tile_of)],
    'boxBucht': round(float(tief), 2),
    'boxSeite': -1,   # -1 in der App = rechts der Fahrtrichtung (Boxengasse an T13)
    'buchtPkt': [round(float(b), 1) for b in bp],
    'versatz': [round(float(VERS[0]), 2), round(float(VERS[1]), 2)],
    'bankSonder': bank_sonder,
}

# ---- Authentische rot-weisse Nordschleife-Randsteine + Betonplatten im Karussell & Mini-Karussell ----
tg1 = np.roll(P1, -1, axis=0) - np.roll(P1, 1, axis=0)
tg1 /= np.linalg.norm(tg1, axis=1)[:, None]
nr1 = np.c_[-tg1[:, 1], tg1[:, 0]]   # +1 = rechts, -1 = links der Fahrtrichtung
th = np.unwrap(np.arctan2(tg1[:, 1], tg1[:, 0]))
kap = ndi.gaussian_filter1d(np.gradient(th), 7.0, mode='wrap')   # rad/m, > 0 = Rechtskurve, < 0 = Linkskurve
KAPS = 1 / 200.0

kar_i0, kar_i1 = meter_to_idx(kar_s0, n0), meter_to_idx(kar_s1, n0)
mkar_i0, mkar_i1 = meter_to_idx(mkar_mid, n0), meter_to_idx(mkar_end, n0)


def in_span(k, a0, a1):
    return (a0 <= k <= a1) if a0 <= a1 else (k >= a0 or k <= a1)


def boxseite(k):
    return (pit0 - 20 <= k <= pit1 + 20) if pit0 <= pit1 else (k >= pit0 - 20 or k <= pit1 + 20)


def kante(i0, i1, sg, lat, skip_kar=True):
    pts = []
    for k in range(i0, i1 + 1, 3):
        km = k % n0
        if sg > 0 and boxseite(km):
            continue   # rechts liegt die Boxengasse an T13
        if skip_kar and (in_span(km, kar_i0, kar_i1) or in_span(km, mkar_i0, mkar_i1)):
            continue
        q = (P1[km] + nr1[km] * sg * lat / SC) * SC - VERS
        pts.append([round(float(q[0]), 1), round(float(q[1]), 1)])
    return pts


kurven = []
i = 0
while i < n0:
    if abs(kap[i]) > KAPS:
        sg = 1 if kap[i] > 0 else -1
        j = i
        while j + 1 < n0 and kap[j + 1] * sg > KAPS:
            j += 1
        if j - i >= 24:
            kurven.append((i, j, sg))
        i = j + 1
    else:
        i += 1

KERB_ROT = [0.66, 0.16, 0.14]
KERB_WEISS = [0.83, 0.82, 0.78]
mk = []
for (i0, i1, sg) in kurven:
    L1 = i1 - i0
    maxk = float(np.abs(kap[i0:i1 + 1]).max())
    spans = [(sg, 0.16, 0.84, 0)]
    if maxk > 1 / 120.0:
        spans.append((-sg, 0.65, 1.0, 12))
    for seite_k, a0, a1, extra in spans:
        z = kante(int(i0 + L1 * a0), int(i0 + L1 * a1) + extra, seite_k, out['halb'] + 0.82)
        if len(z) > 3:
            mk.append({'b': 1.85, 'farbe': KERB_ROT, 'farbe2': KERB_WEISS, 'streifen': 1.75, 'pts': z})

# Die beruehmten Betonplatten im Caracciola-Karussell und Kleinen Karussell werden direkt als eigene
# zweigeteilte Steilkurven-Fahrbahngeometrie (aussen Asphalt, innen Betonplatten mit Fugen) in 60d-virtuell.js gerendert!

out['markierungen'] = mk
print('Kurven', len(kurven), 'Randstein-/Beton-Linien', len(mk), 'Punkte', sum(len(m['pts']) for m in mk))

# ---- Boxenmauer (steg) zwischen Fahrbahn und rechter Boxengasse an T13 ----
rang = range(ip0 + 8, ip1 - 8)
if len(rang) > 4:
    nE = np.roll(E, -1, axis=0) - np.roll(E, 1, axis=0)
    nE /= np.linalg.norm(nE, axis=1)[:, None]
    nrE = np.c_[-nE[:, 1], nE[:, 0]]
    # Rechts der Fahrtrichtung = +nrE
    out['steg'] = {
        'b': 2.2,
        'pts': [[round(float(E[k][0] + nrE[k][0] * (out['halb'] + 2.8)), 1),
                 round(float(E[k][1] + nrE[k][1] * (out['halb'] + 2.8)), 1)] for k in rang],
    }

# ---- Baeume aus Satellitenbild (Esri World Imagery Z16) + OSM: echte Eifelwald-Abschnitte dicht,
#      echte offene Wiesen/Felder/Doerfer (Doettinger Hoehe, T13, Flugplatz, Breidscheid, Bruennchen) offen! ----
from zolder_osm_lib import flaechen, projektion, im_polygon
proj = projektion(KX, KY, LAT0, LON0, SC, VERS)
rng = np.random.RandomState(2026)
wald = flaechen(elems, proj, lambda t: t.get('landuse') == 'forest' or t.get('natural') == 'wood')
offen_osm = flaechen(elems, proj, lambda t: t.get('landuse') in ('meadow', 'farmland', 'grass', 'residential', 'industrial', 'commercial', 'retail')
                     or t.get('amenity') == 'parking' or t.get('natural') in ('grassland', 'heath', 'scrub'))
haus = flaechen(elems, proj, lambda t: 'building' in t)
kies = flaechen(elems, proj, lambda t: t.get('surface') in ('gravel', 'fine_gravel', 'sand') or t.get('landcover') == 'gravel')
wasser = flaechen(elems, proj, lambda t: t.get('natural') == 'water')

# Optionaler Satellitenbild-Cache (3. CLI-Argument, landet nie im Repo): klassifiziert echte Baumkronen vs. Wiese/Feld/Asphalt
SAT_DIR = sys.argv[3] if len(sys.argv) > 3 and os.path.isdir(sys.argv[3]) else None
sat_forest_fn = None
if SAT_DIR:
    from PIL import Image
    sfiles = [fn for fn in os.listdir(SAT_DIR) if fn.startswith('16_') and fn.endswith('.jpg')]
    if sfiles:
        scoords = [tuple(map(int, fn[:-4].split('_')[1:])) for fn in sfiles]
        sx0, sy0 = min(c[0] for c in scoords), min(c[1] for c in scoords)
        sx1, sy1 = max(c[0] for c in scoords), max(c[1] for c in scoords)
        mos = np.zeros(((sy1 - sy0 + 1) * 256, (sx1 - sx0 + 1) * 256, 3), np.uint8)
        mok = np.zeros(mos.shape[:2], bool)
        for (tx, ty), fn in zip(scoords, sfiles):
            im = np.asarray(Image.open(os.path.join(SAT_DIR, fn)).convert('RGB'))
            sl = (slice((ty - sy0) * 256, (ty - sy0 + 1) * 256), slice((tx - sx0) * 256, (tx - sx0 + 1) * 256))
            mos[sl] = im
            mok[sl] = True
        R_ = mos[:, :, 0].astype(np.float32)
        G_ = mos[:, :, 1].astype(np.float32)
        B_ = mos[:, :, 2].astype(np.float32)
        lum_ = 0.299 * R_ + 0.587 * G_ + 0.114 * B_
        # Lokale Helligkeits-Textur (Baumkronen werfen Schatten -> std hoch; glatte Wiesen/Felder/Asphalt -> std gering)
        lm1 = ndi.uniform_filter(lum_, size=7)
        lm2 = ndi.uniform_filter(lum_ * lum_, size=7)
        lstd = np.sqrt(np.maximum(0.0, lm2 - lm1 * lm1))
        # Eifelwald-Kronendach (Nadel- & sonnenbeschienener Laubwald) vs. klare Rodung/Asphalt/Kies
        fraw = mok & (G_ >= R_ + 1.0) & (G_ >= B_ + 8.0) & (lum_ < 88.0) & (lum_ > 4.0)
        braw = mok & ((G_ < R_ + 1.5) | (lum_ > 114.0))
        fprob = ndi.uniform_filter(fraw.astype(np.float32), size=7)
        bprob = ndi.uniform_filter(braw.astype(np.float32), size=7)
        mok_e = ndi.binary_erosion(mok, iterations=2)

        def sat_forest_fn(Pts):
            mx = (Pts[:, 0] + VERS[0]) / SC
            my = (Pts[:, 1] + VERS[1]) / SC
            lons = LON0 + mx / KX
            lats = LAT0 - my / KY
            n2 = 2 ** 16
            fx = (lons + 180.0) / 360.0 * n2
            la = np.radians(lats)
            fy = (1.0 - np.log(np.tan(la) + 1.0 / np.cos(la)) / math.pi) / 2.0 * n2
            px = np.clip(np.round((fx - sx0) * 256.0).astype(int), 0, mos.shape[1] - 1)
            py = np.clip(np.round((fy - sy0) * 256.0).astype(int), 0, mos.shape[0] - 1)
            return mok_e[py, px], fprob[py, px], lstd[py, px], bprob[py, px]

        print('Satelliten-Waldmaske geladen:', len(sfiles), 'Z16-Kacheln, Waldanteil %.1f %%' % (100.0 * fraw[mok].mean()))

M = P1 * SC - VERS
kdM = cKDTree(M)
pitm = np.zeros(len(M), bool)
for k_ in range(pit0 - 55, pit1 + 55):
    pitm[k_ % len(M)] = True

cand = []
# 1. Echte OSM-Waldflaechen (dichte Stichprobe fuer tiefe Gruene-Hoelle-Waldkulisse)
step_b = 9.0 * SC
lo = M.min(0) - 125.0 * SC
hi = M.max(0) + 125.0 * SC
for aussen, innen in wald:
    mn = np.maximum(aussen.min(0), lo)
    mx = np.minimum(aussen.max(0), hi)
    if mx[0] <= mn[0] or mx[1] <= mn[1]:
        continue
    gx, gy = np.meshgrid(np.arange(mn[0], mx[0], step_b), np.arange(mn[1], mx[1], step_b))
    Q_ = np.c_[gx.ravel(), gy.ravel()] + rng.uniform(-0.40, 0.40, (gx.size, 2)) * step_b
    if not len(Q_):
        continue
    dq_, _ = kdM.query(Q_)
    Q_ = Q_[dq_ <= 115.0 * SC]
    if not len(Q_):
        continue
    ok = im_polygon(Q_, aussen)
    for h_ in innen:
        ok &= ~im_polygon(Q_, h_)
    if ok.any():
        cand.append(Q_[ok])

# 2. Streckennahe Waldsaum-Kandidaten (dichte mehrreihige Waldwand genau dort, wo OSM-Wald oder Satellit echte Baumkronen zeigen!)
nrM = nr1.copy()
rand_pts = []
for s_m in range(0, len(M), 4):
    if pitm[s_m]:
        continue
    for sg in (-1, 1):
        lat_m = 10.6 + rng.rand() * 7.8
        k_j = (s_m + int(round((rng.rand() - 0.5) * 3.5))) % len(M)
        rand_pts.append(M[k_j] + nrM[k_j] * (sg * lat_m * SC))
for s_m in range(0, len(M), 6):
    if pitm[s_m]:
        continue
    for sg in (-1, 1):
        lat_m = 18.2 + rng.rand() * 15.5
        k_j = (s_m + int(round((rng.rand() - 0.5) * 5.0))) % len(M)
        rand_pts.append(M[k_j] + nrM[k_j] * (sg * lat_m * SC))
for s_m in range(0, len(M), 10):
    if pitm[s_m]:
        continue
    for sg in (-1, 1):
        lat_m = 33.5 + rng.rand() * 34.0
        k_j = (s_m + int(round((rng.rand() - 0.5) * 8.0))) % len(M)
        rand_pts.append(M[k_j] + nrM[k_j] * (sg * lat_m * SC))
if rand_pts:
    Qrand = np.array(rand_pts, float)
    in_osm_w = np.zeros(len(Qrand), bool)
    for aussen, innen in wald:
        sel = np.nonzero(~in_osm_w & (Qrand[:, 0] >= aussen[:, 0].min()) & (Qrand[:, 0] <= aussen[:, 0].max())
                         & (Qrand[:, 1] >= aussen[:, 1].min()) & (Qrand[:, 1] <= aussen[:, 1].max()))[0]
        if len(sel):
            in_w = im_polygon(Qrand[sel], aussen)
            for h_ in innen:
                in_w &= ~im_polygon(Qrand[sel], h_)
            in_osm_w[sel[in_w]] = True
    if sat_forest_fn is not None:
        has_s, prob_s, std_s, bare_s = sat_forest_fn(Qrand)
        # Behalten wenn in OSM-Wald (sofern nicht klar gerodet/Asphalt) ODER Satellit echte texturierte Baumkronen zeigt
        sat_ok = has_s & (prob_s >= 0.34) & (std_s >= 11.5) & (bare_s < 0.45)
        keep_r = (in_osm_w & ((~has_s) | (bare_s < 0.50))) | sat_ok
        Qrand = Qrand[keep_r]
    else:
        Qrand = Qrand[in_osm_w]
    if len(Qrand):
        cand.append(Qrand)

baeume = []
if cand:
    Qb = np.vstack(cand)
    db, ib = kdM.query(Qb)
    dm = db / SC
    sgn_b = np.sign(np.einsum('ij,ij->i', Qb - M[ib], nrM[ib]))
    ok = (dm >= np.where(pitm[ib], 38.0, 10.4)) & (dm <= 105.0)
    # Satelliten-Gegencheck entfernt klare Asphalt-/Kies-/Rodungsflaechen selbst innerhalb grober OSM-Waldpolygone
    if sat_forest_fn is not None:
        has_s, prob_s, std_s, bare_s = sat_forest_fn(Qb)
        ok &= (~has_s) | (bare_s < 0.55)
    for a, _ in haus + wasser + kies + offen_osm:
        pad = 4.5 * SC
        sel = np.nonzero(ok & (Qb[:, 0] > a[:, 0].min() - pad) & (Qb[:, 0] < a[:, 0].max() + pad)
                         & (Qb[:, 1] > a[:, 1].min() - pad) & (Qb[:, 1] < a[:, 1].max() + pad))[0]
        if len(sel):
            nah = im_polygon(Qb[sel], a)
            ok[sel[nah]] = False
    Qb = Qb[ok]
    dm = dm[ok]
    ib = ib[ok]
    sgn_b = sgn_b[ok]
    # Stratifizierte Auswahl ueber 180 Streckensektoren: dichte Gruene-Hoelle-Waldwand im echten Wald, offen auf realen Wiesen!
    N_SEK = 180
    JE_SEITE = 18
    gewaehlt = []
    for sek in range(N_SEK):
        s_lo = int(sek * len(M) / N_SEK)
        s_hi = int((sek + 1) * len(M) / N_SEK)
        for sg_want in (-1, 1):
            idx_s = np.nonzero((ib >= s_lo) & (ib < s_hi) & (sgn_b == sg_want))[0]
            if not len(idx_s):
                continue
            order = idx_s[np.argsort(dm[idx_s] * (0.30 + rng.uniform(0, 0.90, len(idx_s))))]
            gewaehlt.extend(order[:JE_SEITE].tolist())
    perm = rng.permutation(len(gewaehlt))
    gewaehlt = [gewaehlt[i_] for i_ in perm]
    Qb = Qb[gewaehlt]
    dm_g = dm[gewaehlt]
    # Abgestufte Eifelwald-Hoehen: vorn direkt an der Leitplanke dichtes Unterholz/Kronen (8,5..15 m), dahinter 13..21 m Hochwald
    base_h = 8.4 + np.clip((dm_g - 10.5) / 28.0, 0.0, 1.0) * 5.2
    hoch = (base_h + rng.uniform(0, 6.8, len(Qb))) * SC
    baeume = [[round(float(x), 1), round(float(y), 1), round(float(h_), 1)] for (x, y), h_ in zip(Qb, hoch)]

out['baeume'] = baeume
print('Baeume (Satellit+OSM)', len(baeume), '(links:', int((sgn_b[gewaehlt] < 0).sum()), 'rechts:', int((sgn_b[gewaehlt] > 0).sum()), ')')

os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
json.dump(out, open(OUT, 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
print('N', N, 'Laenge Einheiten %.0f (%.0f m)' % (L, L / SC), 'Kacheln', len(tiles),
      'PIT Punkte', ip0, ip1, 'halb', out['halb'], 'Groesse', os.path.getsize(OUT) // 1024, 'KB')
