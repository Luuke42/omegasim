"""Szenerie von Circuit Meppen / Racepark Meppen aus OpenStreetMap (v1.8.263) -> img/strecken/meppen/szene.{json,bin} + palette.png
Daten: (c) OpenStreetMap contributors, ODbL (https://www.openstreetmap.org/copyright). Keine Markennamen oder Logos.
Enthaelt:
  - Den beruehmten 131 m hohen hyperbolischen Kuehlturm des ehem. Kraftwerks Meppen-Huentel (OSM way 206289193)
    mit offenen V-Stuetzen am Fuss, sauber taillierter Hyperboloid-Form, Innenrand oben und kuenstlerischer
    Weltkarten-Farbgebung in Ozeanblau/Ocker/Olivgruen (komplett ohne Text oder Logos),
  - Das hohe ehem. Kraftwerksgebaeude (way 206289191) mit Glasbaendern und Stahldach,
  - Die Boxenanlage an der Start-/Zielgeraden (way 1482534836) mit dunklen Boxentoren, weissen Pfeilern und Rennleitung,
  - Start-/Ziel-Lichtbruecke (Gantry) mit 5 Startampel-Gehaeusen (6,5 m Durchfahrtshoehe),
  - Alle umliegenden OSM-Gebaeude bis 280 m, sauber auf Gelaendehoehe mit Fundament."""
import json, math, os, sys, zlib
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from zolder_osm_lib import lade, projektion
from echt_lib import gel_aus_strecke, gel_wert

MJ, OSM, ZIEL = sys.argv[1:4]
SC = 1.845
LAT0, LON0 = 52.7562, 7.2805
KX = 111320 * math.cos(math.radians(LAT0))
KY = 110574

mj = json.load(open(MJ, encoding='utf-8'))
VERS = mj['versatz']
proj = projektion(KX, KY, LAT0, LON0, SC, VERS)
GEL = gel_aus_strecke(MJ) if mj.get('gelaende') else None


def boden(P, feld='g'):
    P = np.asarray(P, float).reshape(-1, 2)
    return gel_wert(GEL, P[:, 0], P[:, 1], feld) if GEL is not None else np.zeros(len(P))


elems = lade(OSM)
T = np.array([p[:2] for p in mj['pts']], float)
TZ = np.array([p[3] if len(p) > 3 else 0.0 for p in mj['pts']], float)
halb = mj['halb']
bucht = np.array(mj.get('buchtPkt') or [0] * len(T), float)
seite = 1 if (mj.get('boxSeite') or -1) < 0 else -1   # -1 = links
tg = np.roll(T, -1, axis=0) - np.roll(T, 1, axis=0)
tg /= np.linalg.norm(tg, axis=1)[:, None] + 1e-12
nr = np.c_[-tg[:, 1], tg[:, 0]]

os.makedirs(ZIEL, exist_ok=True)

# 16-Farben-Palette (128 x 8 px)
PAL = [
    (0.86, 0.85, 0.82),   # 0 WAND: heller Putz / Beton
    (0.62, 0.36, 0.28),   # 1 ZIEGEL: Klinker
    (0.56, 0.58, 0.60),   # 2 BETON: Industriebeton
    (0.25, 0.27, 0.30),   # 3 DACH: dunkles Flachdach
    (0.56, 0.24, 0.18),   # 4 DACHROT: Ziegeldach
    (0.18, 0.44, 0.64),   # 5 KUEHL_BLAU: Kuehlturm Ozeanblau
    (0.76, 0.78, 0.80),   # 6 STAHL_HELL: verzinkter Stahl / Gantry
    (0.20, 0.22, 0.25),   # 7 STAHL_DUNKEL: Boxentore / Schatteninnenraum
    (0.35, 0.49, 0.64),   # 8 GLAS: Architekturglas
    (0.92, 0.92, 0.90),   # 9 WEISS: Betonkrone / Pfeiler
    (0.78, 0.48, 0.30),   # 10 KUEHL_OCKER: Kuehlturm Terrakotta/Kontinente
    (0.42, 0.56, 0.36),   # 11 KUEHL_GRUEN: Kuehlturm Oliv/Landmassen
    (0.78, 0.75, 0.68),   # 12 SAND: heller Industriepanel
    (0.32, 0.35, 0.38),   # 13 SCHIEFER: Kraftwerk-Fassade
    (0.12, 0.13, 0.15),   # 14 KUEHL_INNEN: dunkler Kuehlturm-Schlund innen
    (0.86, 0.74, 0.44),   # 15 KUEHL_SAND: Kuehlturm Wuestenband
]
(WAND, ZIEGEL, BETON, DACH, DACHROT, KUEHL_BLAU, STAHL_HELL, STAHL_DUNKEL,
 GLAS, WEISS, KUEHL_OCKER, KUEHL_GRUEN, SAND, SCHIEFER, KUEHL_INNEN, KUEHL_SAND) = range(16)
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


def kuehlturm_bauen(T_, cx, cz, r_base, y0, h_total, segs=28, stufen=12):
    """Hyperbolischer 131-m-Kuehlturm mit offenen Stuetzen, kuenstlerischem Weltkarten-Farbband und offenem Innenrand."""
    y_stuetz = y0 + 10.5 * SC
    # 1. Beton-Wasserbecken / Sockelring am Fuss
    r_sock = r_base * 1.03
    for k in range(segs):
        a0 = 2 * math.pi * k / segs
        a1 = 2 * math.pi * (k + 1) / segs
        p0 = (cx + math.cos(a0) * r_sock, cz + math.sin(a0) * r_sock)
        p1 = (cx + math.cos(a1) * r_sock, cz + math.sin(a1) * r_sock)
        nx, nz = math.cos((a0 + a1) * 0.5), math.sin((a0 + a1) * 0.5)
        T_.viereck((p0[0], y0 - 1.5 * SC, p0[1]), (p1[0], y0 - 1.5 * SC, p1[1]),
                   (p1[0], y0 + 2.8 * SC, p1[1]), (p0[0], y0 + 2.8 * SC, p0[1]), (nx, 0.0, nz), BETON)
    # 2. Pfeilerkranz (Stuetzen zwischen Becken und Schale)
    n_p = max(12, segs // 2)
    for k in range(n_p):
        ang = 2 * math.pi * k / n_p
        px = cx + math.cos(ang) * (r_base * 0.99)
        pz = cz + math.sin(ang) * (r_base * 0.99)
        ux, uz = -math.sin(ang), math.cos(ang)
        T_.box(px, pz, 1.3 * SC, 1.4 * SC, y0 + 1.5 * SC, y_stuetz + 0.8 * SC, ux, uz, BETON, BETON)
    # Dunkler Kern unten hinter den Stuetzen (Schattenwirkung)
    r_kern = r_base * 0.86
    for k in range(segs):
        a0 = 2 * math.pi * k / segs
        a1 = 2 * math.pi * (k + 1) / segs
        p0 = (cx + math.cos(a0) * r_kern, cz + math.sin(a0) * r_kern)
        p1 = (cx + math.cos(a1) * r_kern, cz + math.sin(a1) * r_kern)
        nx, nz = math.cos((a0 + a1) * 0.5), math.sin((a0 + a1) * 0.5)
        T_.viereck((p0[0], y0, p0[1]), (p1[0], y0, p1[1]),
                   (p1[0], y_stuetz + 1.5 * SC, p1[1]), (p0[0], y_stuetz + 1.5 * SC, p0[1]), (nx, 0.0, nz), KUEHL_INNEN)

    # 3. Hyperboloid-Schale von y_stuetz bis y0 + h_total
    def radius_at(t):
        # Klassische Kraftwerks-Hyperboloid-Kontur: breit unten (1.0), tailliert bei 74 % (0.60), leicht ausladend oben (0.65)
        return r_base * (0.60 + 0.40 * ((t - 0.74) / 0.74) ** 2)

    def turm_farbe(t_mid, ang):
        # Abstrakte Weltkarten-Aesthetik (Ozeanblau + warme Terrakotta-/Ocker-/Oliv-Kontinente, oben & unten heller Betonring)
        if t_mid < 0.08 or t_mid > 0.92:
            return WEISS if t_mid > 0.92 else BETON
        # Mehrere geschwungene "Kontinent"-Inseln (rein mathematisch, 0 Text/Logos)
        w1 = math.sin(ang * 2.0 + 0.7) * 0.5 + math.cos(ang * 3.0 - 1.1) * 0.35 + math.sin(t_mid * 5.2 + ang) * 0.3
        w2 = math.cos(ang * 2.0 - 0.8 + t_mid * 2.4)
        if w1 > 0.38 and 0.14 < t_mid < 0.84:
            return KUEHL_OCKER if w2 > 0.1 else (KUEHL_SAND if t_mid < 0.48 else KUEHL_GRUEN)
        if w1 > 0.15 and 0.25 < t_mid < 0.72:
            return KUEHL_GRUEN if w2 < 0.0 else KUEHL_OCKER
        return KUEHL_BLAU

    h_shell = h_total - 10.5 * SC
    for j in range(stufen):
        t0, t1 = j / stufen, (j + 1) / stufen
        tm = (t0 + t1) * 0.5
        r0, r1 = radius_at(t0), radius_at(t1)
        ya, yb = y_stuetz + t0 * h_shell, y_stuetz + t1 * h_shell
        dr = (r1 - r0) / max(1e-6, yb - ya)
        ny = -dr / math.hypot(1.0, dr)
        nr_len = 1.0 / math.hypot(1.0, dr)
        for k in range(segs):
            a0 = 2 * math.pi * k / segs
            a1 = 2 * math.pi * (k + 1) / segs
            am = (a0 + a1) * 0.5
            ca0, sa0, ca1, sa1 = math.cos(a0), math.sin(a0), math.cos(a1), math.sin(a1)
            nrm = (math.cos(am) * nr_len, ny, math.sin(am) * nr_len)
            col = turm_farbe(tm, am)
            T_.viereck(
                (cx + ca0 * r0, ya, cz + sa0 * r0),
                (cx + ca1 * r0, ya, cz + sa1 * r0),
                (cx + ca1 * r1, yb, cz + sa1 * r1),
                (cx + ca0 * r1, yb, cz + sa0 * r1),
                nrm, col,
            )

    # 4. Offene Krone oben + dunkle Innenschale (25 m tief), damit der Turm auch von oben authentisch hohl wirkt
    r_top = radius_at(1.0)
    r_in = r_top - 1.4 * SC
    y_top = y0 + h_total
    y_in = y_top - 26.0 * SC
    for k in range(segs):
        a0 = 2 * math.pi * k / segs
        a1 = 2 * math.pi * (k + 1) / segs
        am = (a0 + a1) * 0.5
        ca0, sa0, ca1, sa1 = math.cos(a0), math.sin(a0), math.cos(a1), math.sin(a1)
        # Rand oben
        T_.viereck(
            (cx + ca0 * r_top, y_top, cz + sa0 * r_top),
            (cx + ca1 * r_top, y_top, cz + sa1 * r_top),
            (cx + ca1 * r_in, y_top, cz + sa1 * r_in),
            (cx + ca0 * r_in, y_top, cz + sa0 * r_in),
            (0.0, 1.0, 0.0), WEISS,
        )
        # Dunkle Innenwand
        T_.viereck(
            (cx + ca1 * r_in, y_in, cz + sa1 * r_in),
            (cx + ca0 * r_in, y_in, cz + sa0 * r_in),
            (cx + ca0 * r_in, y_top, cz + sa0 * r_in),
            (cx + ca1 * r_in, y_top, cz + sa1 * r_in),
            (-math.cos(am), 0.0, -math.sin(am)), KUEHL_INNEN,
        )


_KD = cKDTree(T)


def abstand_mitte(P):
    P = np.atleast_2d(np.asarray(P, float))
    d, j = _KD.query(P)
    lat = np.einsum('ij,ij->i', P - T[j], nr[j])
    b_eff = np.where(np.sign(lat) == seite, bucht[j], 0.0)
    return d, b_eff


teile = {'q': Teil(), 'p': Teil()}


def gebaeude_art(t, flaeche_m2, e_id):
    b = t.get('building')
    h = None
    try:
        if t.get('height'):
            h = float(str(t['height']).split()[0])
        elif t.get('building:levels'):
            h = float(t['building:levels']) * 3.2 + 1.0
    except ValueError:
        h = None
    if e_id == 206289193 or t.get('tower:type') == 'cooling':
        return (131.0, WEISS, DACH, 'kuehlturm')
    if e_id == 206289191:
        return (36.0, SCHIEFER, DACH, 'kraftwerk')
    if e_id == 1482534836:
        return (8.5, WEISS, DACH, 'boxen')
    if b in ('industrial', 'warehouse', 'commercial', 'service'):
        return (h or (11.0 if flaeche_m2 > 2000 else 8.0), BETON, SCHIEFER, 'normal')
    if b in ('roof', 'shed', 'garage'):
        return (h or 4.0, BETON, DACH, 'normal')
    h_def = 4.5 if flaeche_m2 < 80 else (9.5 if flaeche_m2 > 800 else 6.8)
    c_hash = zlib.crc32(str(e_id).encode()) % 4
    wand = (WAND, SAND, BETON, ZIEGEL)[c_hash]
    dach = DACH if flaeche_m2 > 180 else DACHROT
    return (h or h_def, wand, dach, 'normal')


# ---- 1. OSM-Gebaeude & Kuehlturm ----
bld = 0
verw = 0
for e in elems:
    t = e.get('tags', {})
    if e['type'] != 'way' or ('building' not in t and t.get('tower:type') != 'cooling') or 'geometry' not in e or len(e['geometry']) < 4:
        continue
    ring = proj(e['geometry'])[:-1]
    A = 0.5 * abs(np.sum(ring[:, 0] * np.roll(ring[:, 1], -1) - np.roll(ring[:, 0], -1) * ring[:, 1])) / SC / SC
    if A < 16:
        continue
    d, b_eff = abstand_mitte(ring)
    dm = d / SC
    if dm.min() > 280:
        continue
    if np.any(d < halb + np.maximum(b_eff - 2.5 * SC, 0) + 1.5 * SC):
        verw += 1
        continue
    mid = (ring + np.roll(ring, -1, axis=0)) / 2
    dmid, bmid = abstand_mitte(mid)
    if np.any(dmid < halb + np.maximum(bmid - 2.5 * SC, 0) + 1.5 * SC):
        verw += 1
        continue

    h_m, w_col, d_col, stil = gebaeude_art(t, A, e['id'])
    h_u = h_m * SC
    bh_all = np.r_[boden(ring), boden(mid)]
    y_min = float(bh_all.min())
    y_max = float(bh_all.max())
    y_top = y_max + h_u
    fund = 1.4 * SC

    if stil == 'kuehlturm':
        ctr = ring.mean(0)
        r_base = float(np.mean(np.hypot(ring[:, 0] - ctr[0], ring[:, 1] - ctr[1])))
        kuehlturm_bauen(teile['q'], float(ctr[0]), float(ctr[1]), r_base, y_min, h_u, segs=28, stufen=12)
        kuehlturm_bauen(teile['p'], float(ctr[0]), float(ctr[1]), r_base, y_min, h_u, segs=18, stufen=8)
        print('Kuehlturm gebaut: r=%.1f m, h=%.0f m' % (r_base / SC, h_m))
        bld += 1
        continue

    for st in ('q', 'p'):
        if st == 'p' and A < 60 and stil == 'normal':
            continue
        T_ = teile[st]
        if stil == 'boxen':
            # Boxengebaeude direkt an der Startgeraden: dunkle Boxentore mit weissen Pfeilern + verglaste Rennleitung oben
            y_eg = y_max + 4.0 * SC
            y_band = y_max + 4.8 * SC
            y_gl = y_max + 7.6 * SC
            quader_poly(T_, ring, y_min - fund, y_eg, STAHL_DUNKEL, DACH, mit_dach=False)
            quader_poly(T_, ring, y_eg, y_band, WEISS, DACH, mit_dach=False)
            quader_poly(T_, ring, y_band, y_gl, GLAS, DACH, mit_dach=False)
            quader_poly(T_, ring, y_gl, y_top, WEISS, DACH, mit_dach=True)
            if st == 'q':
                for ei in range(len(ring)):
                    pa, pb = ring[ei], ring[(ei + 1) % len(ring)]
                    el_len = float(np.hypot(*(pb - pa)))
                    if el_len < 22 * SC:
                        continue
                    if abstand_mitte((pa + pb) * 0.5)[0][0] > 35 * SC:
                        continue
                    eux, euz = (pb[0] - pa[0]) / el_len, (pb[1] - pa[1]) / el_len
                    nbays = max(5, int(round(el_len / (6.5 * SC))))
                    for bk in range(nbays + 1):
                        px = pa[0] + (pb[0] - pa[0]) * (bk / nbays)
                        pz = pa[1] + (pb[1] - pa[1]) * (bk / nbays)
                        T_.box(px, pz, 0.4 * SC, 0.5 * SC, y_min - fund, y_eg + 0.1 * SC, eux, euz, WEISS, WEISS)
        elif stil == 'kraftwerk':
            # Ehemaliges Kraftwerk Meppen-Huentel: hohes markantes Industriebauwerk mit Lichtbaendern
            y1 = y_max + 14.0 * SC
            y2 = y_max + 21.0 * SC
            quader_poly(T_, ring, y_min - fund, y1, BETON, DACH, mit_dach=False)
            quader_poly(T_, ring, y1, y2, GLAS, DACH, mit_dach=False)
            quader_poly(T_, ring, y2, y_top, SCHIEFER, DACH, mit_dach=True)
        else:
            quader_poly(T_, ring, y_min - fund, y_top, w_col, d_col, mit_dach=True)
    bld += 1

print('Gebaeude', bld, 'verworfen', verw)

# ---- 2. Start-/Ziel-Lichtbruecke (Gantry, +9 m hinter Start/Ziel) ----
nT = len(T)
seg_m = float(np.hypot(*np.diff(np.vstack([T, T[:1]]), axis=0).T).mean()) / SC
ig = int(round((9.0 / seg_m) % nT))
gux, guz = float(nr[ig, 0]), float(nr[ig, 1])
gtx, gtz = float(tg[ig, 0]), float(tg[ig, 1])
gcx, gcz = float(T[ig, 0]), float(T[ig, 1])
y_gtrack = float(TZ[ig])
y_gclear = y_gtrack + 6.5 * SC
lat_r = halb + 4.2 * SC
lat_l = halb + float(bucht[ig]) + 4.2 * SC
cx_mid = gcx + gux * ((lat_r - lat_l) * 0.5)
cz_mid = gcz + guz * ((lat_r - lat_l) * 0.5)
g_half = (lat_r + lat_l) * 0.5
for st in ('q', 'p'):
    T_ = teile[st]
    T_.box(cx_mid, cz_mid, g_half + 0.8 * SC, 0.85 * SC, y_gclear, y_gclear + 1.45 * SC, gux, guz, STAHL_HELL, DACH, STAHL_DUNKEL)
    for lat_p in (lat_r, -lat_l):
        px = gcx + gux * lat_p
        pz = gcz + guz * lat_p
        yp = float(boden([[px, pz]])[0])
        T_.box(px, pz, 0.7 * SC, 0.85 * SC, yp - 1.5 * SC, y_gclear + 1.55 * SC, gux, guz, STAHL_HELL, DACH)
    for k_amp in range(-2, 3):
        ax = gcx + gux * (k_amp * 2.0 * SC) - gtx * 1.1 * SC
        az = gcz + guz * (k_amp * 2.0 * SC) - gtz * 1.1 * SC
        T_.box(ax, az, 0.4 * SC, 0.24 * SC, y_gclear - 0.8 * SC, y_gclear + 0.35 * SC, gux, guz, STAHL_DUNKEL, STAHL_DUNKEL)

# ---- Schreiben ----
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
    'titel': 'Racepark Meppen Szenerie',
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
