"""Szenerie des Sachsenrings aus OpenStreetMap + Luftbild-Details (v1.8.261) -> img/strecken/sachsenring/szene.{json,bin} + palette.png
Daten: (c) OpenStreetMap contributors, ODbL (https://www.openstreetmap.org/copyright). Keine Sponsorennamen oder Logos.
Enthaelt:
  - Alle OSM-Gebaeude (building=*) im Umfeld bis 180 m, auf exakter Gelaendehoehe mit Hangfundament:
    * Boxengebaeude ('Start- und Zieltuerme') zweigeschossig mit dunkler Boxenfront + Glas-Obergeschoss,
    * Runder Start- und Zielturm ('Start-und Zielturm Sachsenring') mit Panoramaglas,
    * Pressezentrum, Medical Centre, Karthalle (rotbraunes Dach wie im Luftbild), Hallen und Wohnhaeuser,
  - Gestufte Haupttribuene an der Start-/Zielgeraden (wie im Luftbild Z18, gegenueber der Boxenanlage),
  - Blaue Fussgaengerbruecke ueber die Strecke ('Fussgaengerbruecke Innenbereich', way 539497747, 6,8 m Durchfahrtshoehe),
  - Start-/Ziel-Lichtbruecke (Gantry) mit 5 Startampel-Gehaeusen (6,6 m Durchfahrtshoehe, direkt an der echten Stelle).
Aufruf: python -I sachsenring_szene.py <sachsenring.json> <osm.json> <zielordner>"""
import json, math, os, sys, zlib
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from zolder_osm_lib import lade, projektion
from echt_lib import gel_aus_strecke, gel_wert

SJ, OSM, ZIEL = sys.argv[1:4]
SC = 1.845
LAT0, LON0 = 50.7905, 12.6880
KX = 111320 * math.cos(math.radians(LAT0))
KY = 110574

sj = json.load(open(SJ, encoding='utf-8'))
VERS = sj['versatz']
proj = projektion(KX, KY, LAT0, LON0, SC, VERS)
GEL = gel_aus_strecke(SJ) if sj.get('gelaende') else None


def boden(P, feld='g'):
    P = np.asarray(P, float).reshape(-1, 2)
    return gel_wert(GEL, P[:, 0], P[:, 1], feld) if GEL is not None else np.zeros(len(P))


elems = lade(OSM)
T = np.array([p[:2] for p in sj['pts']], float)
TZ = np.array([p[3] if len(p) > 3 else 0.0 for p in sj['pts']], float)
halb = sj['halb']
bucht = np.array(sj.get('buchtPkt') or [0] * len(T), float)
seite = 1 if (sj.get('boxSeite') or -1) < 0 else -1   # -1 = links (Sachsenring)
tg = np.roll(T, -1, axis=0) - np.roll(T, 1, axis=0)
tg /= np.linalg.norm(tg, axis=1)[:, None] + 1e-12
nr = np.c_[-tg[:, 1], tg[:, 0]]   # +1 = rechts, -1 = links

os.makedirs(ZIEL, exist_ok=True)

# 16-Farben-Palette (128 x 8 px, Zweierpotenz fuer WebGL1)
PAL = [
    (0.87, 0.86, 0.83),   # 0 WAND: heller Putz / Sichtbeton
    (0.64, 0.37, 0.29),   # 1 ZIEGEL: Klinker / Warmwand
    (0.60, 0.61, 0.62),   # 2 BETON: Industriebeton / Stufen
    (0.26, 0.28, 0.30),   # 3 DACH: Flachdach dunkelgrau
    (0.58, 0.25, 0.18),   # 4 DACHROT: Ziegeldach / Karthalle rotbraun
    (0.24, 0.34, 0.56),   # 5 TRIB: Tribuenenblau
    (0.75, 0.77, 0.79),   # 6 STAHL_HELL: verzinkter Stahl / Gantry
    (0.22, 0.24, 0.27),   # 7 STAHL_DUNKEL: Boxentore / Ampelgehaeuse
    (0.36, 0.50, 0.66),   # 8 GLAS: Architekturglas
    (0.94, 0.94, 0.92),   # 9 WEISS: Turm / Dachblende
    (0.16, 0.36, 0.68),   # 10 BRUECKE: Sachsenring blaue Fussgaengerbruecke
    (0.46, 0.48, 0.50),   # 11 PFEILER: Brueckenpfeiler
    (0.78, 0.74, 0.66),   # 12 SAND: heller Verputz
    (0.32, 0.35, 0.38),   # 13 SCHIEFER: dunkle Halle
    (0.84, 0.16, 0.14),   # 14 AKZENT_ROT: feiner Sicherheitsstreifen
    (0.92, 0.76, 0.14),   # 15 AKZENT_GELB: feiner Sicherheitsstreifen
]
(WAND, ZIEGEL, BETON, DACH, DACHROT, TRIB, STAHL_HELL, STAHL_DUNKEL,
 GLAS, WEISS, BRUECKE, PFEILER, SAND, SCHIEFER, AKZENT_ROT, AKZENT_GELB) = range(16)
ZELLEN = 16

im = Image.new('RGB', (8 * ZELLEN, 8))
for i, c in enumerate(PAL):
    im.paste(tuple(int(v * 255) for v in c), (8 * i, 0, 8 * i + 8, 8))
im.save(os.path.join(ZIEL, 'palette.png'), optimize=True)


def uv(c):
    return ((c + 0.5) / ZELLEN, 0.5)


class Teil:
    def __init__(self):
        self.e = []
        self.i = []

    def flaeche(self, pts, nrm, farbe):
        base = len(self.e)
        u, v = uv(farbe)
        for p in pts:
            self.e.append((p[0] / 100.0, p[1] / 100.0, p[2] / 100.0, nrm[0], nrm[1], nrm[2], u, v))
        return base

    def dreieck(self, a, b, c, farbe):
        n = np.cross(np.subtract(b, a), np.subtract(c, a))
        l = np.linalg.norm(n)
        n = n / l if l > 1e-9 else np.array([0.0, 1.0, 0.0])
        k = self.flaeche([a, b, c], n, farbe)
        self.i += [k, k + 1, k + 2]

    def viereck(self, a, b, c, d, nrm, farbe):
        k = self.flaeche([a, b, c, d], nrm, farbe)
        self.i += [k, k + 1, k + 2, k, k + 2, k + 3]

    def box(self, cx, cz, hx, hz, y0, y1, ux, uz, wand, dach, boden_f=None):
        """Ausgerichteter Quader um (cx, cz) mit Halbachsen (hx entlang u, hz quer zu u) von y0 bis y1."""
        vx, vz = -uz, ux
        corners = [
            (cx - ux * hx - vx * hz, cz - uz * hx - vz * hz),
            (cx + ux * hx - vx * hz, cz + uz * hx - vz * hz),
            (cx + ux * hx + vx * hz, cz + uz * hx + vz * hz),
            (cx - ux * hx + vx * hz, cz - uz * hx + vz * hz),
        ]
        nrms = [(-vx, 0.0, -vz), (ux, 0.0, uz), (vx, 0.0, vz), (-ux, 0.0, -uz)]
        for k in range(4):
            a = corners[k]
            b = corners[(k + 1) % 4]
            self.viereck((a[0], y0, a[1]), (b[0], y0, b[1]), (b[0], y1, b[1]), (a[0], y1, a[1]), nrms[k], wand)
        self.viereck((corners[0][0], y1, corners[0][1]), (corners[1][0], y1, corners[1][1]),
                     (corners[2][0], y1, corners[2][1]), (corners[3][0], y1, corners[3][1]), (0.0, 1.0, 0.0), dach)
        if boden_f is not None:
            self.viereck((corners[3][0], y0, corners[3][1]), (corners[2][0], y0, corners[2][1]),
                         (corners[1][0], y0, corners[1][1]), (corners[0][0], y0, corners[0][1]), (0.0, -1.0, 0.0), boden_f)


def ohr(poly):
    n = len(poly)
    idx = list(range(n))
    A = 0.5 * np.sum(poly[:, 0] * np.roll(poly[:, 1], -1) - np.roll(poly[:, 0], -1) * poly[:, 1])
    if A < 0:
        idx.reverse()
    tri = []
    guard = 0
    def kreuz(a, b, c): return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    while len(idx) > 3 and guard < 4 * n * n:
        guard += 1
        gef = False
        for k in range(len(idx)):
            i0, i1, i2 = idx[k - 1], idx[k], idx[(k + 1) % len(idx)]
            a, b, c = poly[i0], poly[i1], poly[i2]
            if kreuz(a, b, c) <= 1e-9:
                continue
            if any(j not in (i0, i1, i2) and kreuz(a, b, poly[j]) >= 0 and kreuz(b, c, poly[j]) >= 0 and kreuz(c, a, poly[j]) >= 0 for j in idx):
                continue
            tri.append((i0, i1, i2))
            idx.pop(k)
            gef = True
            break
        if not gef:
            break
    if len(idx) == 3:
        tri.append(tuple(idx))
    return tri


def dach_oben(T_, ab):
    for k in range(ab, len(T_.e)):
        e = T_.e[k]
        if e[4] < 0:
            T_.e[k] = e[:3] + (-e[3], -e[4], -e[5]) + e[6:]


def quader_poly(T_, ring, y_bot, y_top, wand, dach, mit_dach=True):
    n = len(ring)
    A = 0.5 * np.sum(ring[:, 0] * np.roll(ring[:, 1], -1) - np.roll(ring[:, 0], -1) * ring[:, 1])
    s = 1.0 if A > 0 else -1.0
    for i in range(n):
        a = ring[i]
        b = ring[(i + 1) % n]
        ex, ez = b[0] - a[0], b[1] - a[1]
        l = math.hypot(ex, ez)
        if l < 1e-6:
            continue
        nrm = (s * ez / l, 0.0, -s * ex / l)
        T_.viereck((a[0], y_bot, a[1]), (b[0], y_bot, b[1]), (b[0], y_top, b[1]), (a[0], y_top, a[1]), nrm, wand)
    if mit_dach:
        ab = len(T_.e)
        for (i0, i1, i2) in ohr(ring):
            T_.dreieck((ring[i0][0], y_top, ring[i0][1]), (ring[i1][0], y_top, ring[i1][1]), (ring[i2][0], y_top, ring[i2][1]), dach)
        dach_oben(T_, ab)


_KD = cKDTree(T)


def abstand_mitte(P):
    d, j = _KD.query(P)
    lat = np.einsum('ij,ij->i', np.atleast_2d(P) - T[j], nr[j])
    b_eff = np.where(np.sign(lat) == seite, bucht[j], 0.0)
    return d, b_eff


teile = {'q': Teil(), 'p': Teil()}


def gebaeude_art(t, flaeche_m2, e_id):
    """Bestimmt (Gesamthoehe m, Wand, Dach, Stil) ohne Markennamen."""
    n = (t.get('name') or '').lower()
    b = t.get('building')
    h = None
    try:
        if t.get('height'):
            h = float(str(t['height']).split()[0])
        elif t.get('building:levels'):
            h = float(t['building:levels']) * 3.2 + 1.0
    except ValueError:
        h = None
    if e_id == 209350836 or ('zielturm' in n and 'türme' not in n):
        return (23.0, WEISS, DACH, 'turm')
    if e_id == 34402805 or 'start- und zielt' in n:
        return (11.5, WEISS, DACH, 'boxen')
    if e_id == 209350839 or 'pressezentrum' in n:
        return (10.5, WAND, DACH, 'glas_ober')
    if e_id == 31470739 or 'karthalle' in n:
        return (8.5, WAND, DACHROT, 'normal')
    if e_id == 209350837 or 'medical' in n:
        return (7.2, WEISS, DACH, 'normal')
    if b == 'grandstand':
        return (h or 11.0, TRIB, DACH, 'normal')
    if b in ('hotel', 'apartments', 'office'):
        return (h or 12.5, SAND, DACHROT, 'normal')
    if b in ('industrial', 'warehouse', 'manufacture', 'retail', 'commercial', 'sports_hall'):
        return (h or 8.5, BETON, SCHIEFER, 'normal')
    if b in ('house', 'detached', 'residential', 'chapel', 'church', 'school'):
        return (h or 6.5, WAND, DACHROT, 'normal')
    if b in ('roof', 'shed', 'garage'):
        return (h or 3.6, BETON, DACH, 'normal')
    h_def = 3.8 if flaeche_m2 < 65 else (8.0 if flaeche_m2 > 350 else 6.5)
    c_hash = zlib.crc32(str(e_id).encode()) % 4
    wand = (WAND, SAND, BETON, ZIEGEL)[c_hash]
    dach = DACH if flaeche_m2 > 180 else DACHROT
    return (h or h_def, wand, dach, 'normal')


# ---- 1. OSM-Gebaeude ----
bld = 0
verw = 0
for e in elems:
    t = e.get('tags', {})
    if e['type'] != 'way' or 'building' not in t or 'geometry' not in e or len(e['geometry']) < 4:
        continue
    ring = proj(e['geometry'])[:-1]
    A = 0.5 * abs(np.sum(ring[:, 0] * np.roll(ring[:, 1], -1) - np.roll(ring[:, 0], -1) * ring[:, 1])) / SC / SC
    if A < 14:
        continue
    d, b_eff = abstand_mitte(ring)
    dm = d / SC
    if dm.min() > 175:
        continue
    if np.any(d < halb + np.maximum(b_eff - 2.5 * SC, 0) + 1.2 * SC):
        verw += 1
        continue
    mid = (ring + np.roll(ring, -1, axis=0)) / 2
    dmid, bmid = abstand_mitte(mid)
    if np.any(dmid < halb + np.maximum(bmid - 2.5 * SC, 0) + 1.2 * SC):
        verw += 1
        continue

    h_m, w_col, d_col, stil = gebaeude_art(t, A, e['id'])
    h_u = h_m * SC
    # Tiefste & hoechste Bodenhoehe unter dem Gebaeude: Fundament tief genug am Sachsenring-Hang (kein Schweben!)
    bh_all = np.r_[boden(ring), boden(mid)]
    y_min = float(bh_all.min())
    y_max = float(bh_all.max())
    y_top = y_max + h_u
    fund = 1.6 * SC

    for st in ('q', 'p'):
        if st == 'p' and A < 45 and stil == 'normal':
            continue
        T_ = teile[st]
        if stil == 'boxen':
            # Zweigeschossige Boxenanlage: unten dunkle Boxentore mit weissen Pfeilern dazwischen, Mitte weisse Blende, oben Glas-Lounge + Dachblende
            y_eg = y_max + 4.2 * SC
            y_band = y_max + 5.2 * SC
            y_gl = y_max + 9.8 * SC
            quader_poly(T_, ring, y_min - fund, y_eg, STAHL_DUNKEL, DACH, mit_dach=False)
            quader_poly(T_, ring, y_eg, y_band, WEISS, DACH, mit_dach=False)
            quader_poly(T_, ring, y_band, y_gl, GLAS, DACH, mit_dach=False)
            quader_poly(T_, ring, y_gl, y_top, WEISS, DACH, mit_dach=True)
            # Weisse Boxengassen-Pfeiler entlang der langen Streckenseite (einzelne Boxengaragen erkennbar)
            if st == 'q':
                for ei in range(len(ring)):
                    pa, pb = ring[ei], ring[(ei + 1) % len(ring)]
                    el_len = float(np.hypot(*(pb - pa)))
                    if el_len < 45 * SC:
                        continue
                    # Nur die zur Strecke gewandte lange Kante (Abstand < 36 m)
                    emid = (pa + pb) * 0.5
                    if abstand_mitte(emid)[0][0] > 36 * SC:
                        continue
                    eux, euz = (pb[0] - pa[0]) / el_len, (pb[1] - pa[1]) / el_len
                    nbays = max(6, int(round(el_len / (8.5 * SC))))
                    for bk in range(nbays + 1):
                        px = pa[0] + (pb[0] - pa[0]) * (bk / nbays)
                        pz = pa[1] + (pb[1] - pa[1]) * (bk / nbays)
                        T_.box(px, pz, 0.45 * SC, 0.55 * SC, y_min - fund, y_eg + 0.1 * SC, eux, euz, WEISS, WEISS)
        elif stil == 'turm':
            # Markanter weisser Start- und Zielturm mit dunklem Panoramaglas oben
            y_gl0 = y_max + 15.5 * SC
            y_gl1 = y_max + 20.5 * SC
            quader_poly(T_, ring, y_min - fund, y_gl0, WEISS, DACH, mit_dach=False)
            quader_poly(T_, ring, y_gl0, y_gl1, GLAS, DACH, mit_dach=False)
            quader_poly(T_, ring, y_gl1, y_top, WEISS, DACH, mit_dach=True)
        elif stil == 'glas_ober':
            y_mid = y_max + 4.5 * SC
            quader_poly(T_, ring, y_min - fund, y_mid, BETON, DACH, mit_dach=False)
            quader_poly(T_, ring, y_mid, y_top - 1.0 * SC, GLAS, DACH, mit_dach=False)
            quader_poly(T_, ring, y_top - 1.0 * SC, y_top, WEISS, DACH, mit_dach=True)
        else:
            quader_poly(T_, ring, y_min - fund, y_top, w_col, d_col, mit_dach=True)
    bld += 1

print('Gebaeude', bld, 'verworfen (auf Bahn)', verw)

# ---- 2. Gestufte Haupttribuene an der Start-/Zielgeraden (wie im Luftbild Z18, rechts der Bahn vor Start/Ziel) ----
# Liegt ~150..225 m vor Start/Ziel (also am Ende der Runde, da Start = Index 0), rechts (+nr) im Abstand 22..38 m
nT = len(T)
seg_m = float(np.hypot(*np.diff(np.vstack([T, T[:1]]), axis=0).T).mean()) / SC
# Im Luftbild z18_sf_ticks.png: Haupttribuene rechts bei s=510..585 m (Start ist bei 735 m -> ca. 150..225 m vor Index 0)
i_trib = int(round((nT - 188.0 / seg_m) % nT))
utx, utz = float(tg[i_trib, 0]), float(tg[i_trib, 1])
nrx, nrz = float(nr[i_trib, 0]), float(nr[i_trib, 1])
trib_len = 74.0 * SC
trib_base_lat = 23.0 * SC
trib_cx = float(T[i_trib, 0]) + nrx * (trib_base_lat + 8.0 * SC)
trib_cz = float(T[i_trib, 1]) + nrz * (trib_base_lat + 8.0 * SC)
# Bodenhoehe unter der Tribuene
trib_pts = np.array([
    [T[i_trib, 0] + nrx * trib_base_lat + utx * s_, T[i_trib, 1] + nrz * trib_base_lat + utz * s_]
    for s_ in (-trib_len * 0.5, 0.0, trib_len * 0.5)
])
y_trib0 = float(boden(trib_pts).min())
y_trib_base = float(boden(trib_pts).max())
for st in ('q', 'p'):
    T_ = teile[st]
    # 7 ansteigende Sitzstufen nach hinten (weg von der Bahn in Richtung +nr)
    stufen = 7 if st == 'q' else 4
    for s_i in range(stufen):
        lat_c = trib_base_lat + (1.2 + s_i * (14.5 / stufen)) * SC
        cx = float(T[i_trib, 0]) + nrx * lat_c
        cz = float(T[i_trib, 1]) + nrz * lat_c
        h_st = (1.6 + s_i * (7.2 / stufen)) * SC
        col = TRIB if s_i % 2 == 0 else BETON
        T_.box(cx, cz, trib_len * 0.5, (14.5 / stufen * 0.52) * SC, y_trib0 - 1.8 * SC, y_trib_base + h_st, utx, utz, BETON, col)
    # Rueckwand + schlankes Dach ueber der Tribuene
    lat_back = trib_base_lat + 16.5 * SC
    T_.box(float(T[i_trib, 0]) + nrx * lat_back, float(T[i_trib, 1]) + nrz * lat_back,
           trib_len * 0.5, 0.7 * SC, y_trib0 - 1.8 * SC, y_trib_base + 11.8 * SC, utx, utz, BETON, DACH)
    T_.box(float(T[i_trib, 0]) + nrx * (trib_base_lat + 8.5 * SC), float(T[i_trib, 1]) + nrz * (trib_base_lat + 8.5 * SC),
           trib_len * 0.51, 9.2 * SC, y_trib_base + 11.5 * SC, y_trib_base + 12.2 * SC, utx, utz, WEISS, DACH, BETON)

# ---- 3. Blaue Fussgaengerbruecke ueber die Strecke (OSM way 539497747, vor dem Wasserfall) ----
br_way = next((e for e in elems if e['type'] == 'way' and e['id'] == 539497747 and 'geometry' in e), None)
if br_way is not None:
    B = proj(br_way['geometry'])
    # Punkt der Bahn unter der Bruecke finden
    mid_b = B.mean(0)
    _, ib = _KD.query(mid_b)
    # Brueckenrichtung quer ueber die Strecke entlang der OSM-Linie (Endpunkte)
    dv = B[-1] - B[0]
    bl = float(np.hypot(*dv))
    if bl < 28 * SC:
        dv = nr[ib] * (36 * SC)
        bl = float(np.hypot(*dv))
    bux, buz = float(dv[0] / bl), float(dv[1] / bl)
    # Mitte genau ueber der Bahn, Spannweite sicher ueber Bahn + Randstreifen + Kiesrand (mind. 34 m)
    span_h = max(bl * 0.5, 18.5 * SC)
    bcx, bcz = float(T[ib, 0]), float(T[ib, 1])
    y_track = float(TZ[ib])
    y_clear = y_track + 6.8 * SC   # sichere 6,8 m Durchfahrtshoehe
    y_roof = y_clear + 3.2 * SC
    for st in ('q', 'p'):
        T_ = teile[st]
        # Hauptkoerper der blauen Bruecke (unten geschlossen, blaue Seitenwaende, Glasband, Dach)
        T_.box(bcx, bcz, span_h, 2.2 * SC, y_clear, y_clear + 1.1 * SC, bux, buz, BRUECKE, DACH, PFEILER)
        T_.box(bcx, bcz, span_h, 2.05 * SC, y_clear + 1.1 * SC, y_clear + 2.5 * SC, bux, buz, GLAS, DACH)
        T_.box(bcx, bcz, span_h + 0.4 * SC, 2.35 * SC, y_clear + 2.5 * SC, y_roof, bux, buz, BRUECKE, DACH)
        # Zwei Stuetzpfeiler weit ausserhalb der Bahn (16,5 m von Mittellinie)
        for sgn in (-1.0, 1.0):
            px = bcx + bux * sgn * (span_h - 1.5 * SC)
            pz = bcz + buz * sgn * (span_h - 1.5 * SC)
            yp = float(boden([[px, pz]])[0])
            T_.box(px, pz, 1.4 * SC, 2.2 * SC, yp - 2.0 * SC, y_clear + 0.2 * SC, bux, buz, PFEILER, DACH)
    print('Blaue Fussgaengerbruecke gebaut bei Index', ib, 'Spannweite %.1f m' % (2 * span_h / SC))

# ---- 4. Start-/Ziel-Lichtbruecke (Gantry, ~13 m hinter Start/Ziel laut Luftbild Z18) ----
ig = int(round((13.0 / seg_m) % nT))
gux, guz = float(nr[ig, 0]), float(nr[ig, 1])   # quer ueber die Strecke (+nr = rechts)
gtx, gtz = float(tg[ig, 0]), float(tg[ig, 1])   # Fahrtrichtung
gcx, gcz = float(T[ig, 0]), float(T[ig, 1])
y_gtrack = float(TZ[ig])
y_gclear = y_gtrack + 6.6 * SC
lat_r = halb + 4.5 * SC                         # rechts ausserhalb Fahrbahn
lat_l = halb + float(bucht[ig]) + 4.5 * SC      # links ausserhalb Fahrbahn (und Boxengasse falls dort)
cx_mid = gcx + gux * ((lat_r - lat_l) * 0.5)
cz_mid = gcz + guz * ((lat_r - lat_l) * 0.5)
g_half = (lat_r + lat_l) * 0.5
for st in ('q', 'p'):
    T_ = teile[st]
    # Querbalken (Stahlfachwerk)
    T_.box(cx_mid, cz_mid, g_half + 0.8 * SC, 0.9 * SC, y_gclear, y_gclear + 1.5 * SC, gux, guz, STAHL_HELL, DACH, STAHL_DUNKEL)
    # Zwei Stuetztuerme aussen
    for lat_p in (lat_r, -lat_l):
        px = gcx + gux * lat_p
        pz = gcz + guz * lat_p
        yp = float(boden([[px, pz]])[0])
        T_.box(px, pz, 0.75 * SC, 0.9 * SC, yp - 1.5 * SC, y_gclear + 1.6 * SC, gux, guz, STAHL_HELL, DACH)
    # 5 FIA-Startampel-Gehaeuse mittig ueber der Fahrbahn (auf der Anfahrseite)
    for k_amp in range(-2, 3):
        ax = gcx + gux * (k_amp * 2.1 * SC) - gtx * 1.15 * SC
        az = gcz + guz * (k_amp * 2.1 * SC) - gtz * 1.15 * SC
        T_.box(ax, az, 0.42 * SC, 0.25 * SC, y_gclear - 0.85 * SC, y_gclear + 0.35 * SC, gux, guz, STAHL_DUNKEL, STAHL_DUNKEL)

# ---- Schreiben (v2 Format wie tools/gltf_modell.py / zolder_szene.py) ----
ecken, idx, meta = [], [], []
for st in ('q', 'p'):
    T_ = teile[st]
    E = np.array(T_.e, dtype='<f4')
    I = np.array(T_.i, dtype=np.int64)
    start = 0
    while start < len(I):
        ende = start
        lo = I[start]
        while ende < len(I) and I[ende] - lo < 60000:
            ende += 3
        sub = I[start:ende] - lo
        e0 = len(ecken) // 8
        mx = int(sub.max()) + 1
        ecken.extend(E[lo:lo + mx].reshape(-1).tolist())
        i0 = len(idx)
        idx.extend(sub.tolist())
        meta.append({'name': 'palette', 'variante': 0, 'tex': 0, 'ecke0': e0, 'ecken': mx, 'index0': i0, 'indizes': len(sub), 'stufe': st})
        start = ende

open(os.path.join(ZIEL, 'szene.bin'), 'wb').write(np.array(ecken, dtype='<f4').tobytes() + np.array(idx, dtype='<u2').tobytes())
tri = {st: len(teile[st].i) // 3 for st in ('q', 'p')}
m = {
    'v': 2,
    'titel': 'Sachsenring Szenerie',
    'texturen': [{'datei': 'palette.png', 'wdh': False}],
    'varianten': 1,
    'teile': meta,
    'ecken': len(ecken) // 8,
    'indizes': len(idx),
    'groesse': {'breite': 1, 'tiefe': 1, 'hoehe': 1},
    'quelle': 'https://www.openstreetmap.org/copyright',
    'autor': 'OpenStreetMap contributors',
    'lizenz': 'ODbL',
    'dreiecke': tri,
}
json.dump(m, open(os.path.join(ZIEL, 'szene.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('Dreiecke', tri, 'Teile', len(meta), 'bin KB', (len(ecken) * 4 + len(idx) * 2) // 1024)
