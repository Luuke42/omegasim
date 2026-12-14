"""Szenerie der Nuerburgring Nordschleife aus OpenStreetMap & Satellitenbild-Analyse (v1.8.275) -> img/strecken/nordschleife/szene.{json,bin} + palette.png
Daten: (c) OpenStreetMap contributors, ODbL (https://www.openstreetmap.org/copyright). Keine Markennamen oder Logos.
Enthaelt:
  - Alle echten OSM-Gebaeude bis 120 m neben der 20,7 km langen Nordschleife (T13, Breidscheid/Adenau,
    Bruennchen, Doettinger Hoehe usw.) mit authentischen Eifel-Satteldaechern (Schiefer/Ziegel) und Fensterbaendern,
  - Burg Nuerburg (mittelalterlicher Basalt-Bergfried, Ringmauer und Ecktuermchen) exakt am echten Gipfel (50.3470 N, 6.9531 E),
  - T13 Start-/Ziel-Komplex: ueberdachte Tribuene 13, mehrstoeckiges Boxen-/Rennleitungsgebaeude mit Garagentoren,
    Start-/Ziel-Lichtbruecke mit 5 Startampel-Gehaeusen,
  - Markante Nordschleife-Bruecken & Gantries (Antoniusbuche, Doettinger Hoehe Touristenfahrten-Gantry & Einfahrtdach,
    Tiergarten/Hohenrain, Breidscheid-Bruecke + Betonbruestung, Quiddelbacher Hoehe, Galgenkopf — ohne Sponsoren),
  - Klassische Nordschleife-Kurvenschilder (rot-weisse Richtungstafeln), Bremsdistanz-Schilder (150/100/50)
    und ausgebaute Streckenposten-Haeuser mit Vordach, Verglasung und Flaggenmast."""
import json, math, os, sys
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from zolder_osm_lib import lade, projektion
from echt_lib import gel_aus_strecke, gel_wert

NJ, OSM, ZIEL = sys.argv[1:4]
SC = 1.845
LAT0, LON0 = 50.3550, 6.9650
KX = 111320 * math.cos(math.radians(LAT0))
KY = 110574

nj = json.load(open(NJ, encoding='utf-8'))
VERS = nj['versatz']
proj = projektion(KX, KY, LAT0, LON0, SC, VERS)
GEL = gel_aus_strecke(NJ) if nj.get('gelaende') else None


def boden(P, feld='g'):
    P = np.asarray(P, float).reshape(-1, 2)
    return gel_wert(GEL, P[:, 0], P[:, 1], feld) if GEL is not None else np.zeros(len(P))


elems = lade(OSM)
T = np.array([p[:2] for p in nj['pts']], float)
TZ = np.array([p[3] if len(p) > 3 else 0.0 for p in nj['pts']], float)
halb = nj['halb']
bucht = np.array(nj.get('buchtPkt') or [0] * len(T), float)
tg = np.roll(T, -1, axis=0) - np.roll(T, 1, axis=0)
tg /= np.linalg.norm(tg, axis=1)[:, None] + 1e-12
nr = np.c_[-tg[:, 1], tg[:, 0]]   # +1 = rechts der Fahrtrichtung
kdT = cKDTree(T)

os.makedirs(ZIEL, exist_ok=True)

# 16-Farben-Palette (128 x 8 px) — Eifel-Architektur, Basalt-Burg, neutrale Motorsport-Bruecken ohne Sponsoren
PAL = [
    (0.84, 0.82, 0.77),   # 0 WAND: warmer Eifel-Putz
    (0.55, 0.33, 0.25),   # 1 ZIEGEL: Klinker / Fachwerk-Sockel
    (0.52, 0.54, 0.56),   # 2 BETON: verwitterter Sichtbeton / Pfeiler
    (0.21, 0.23, 0.26),   # 3 DACH: dunkles Eifel-Schiefer-/Flachdach
    (0.54, 0.23, 0.17),   # 4 DACHROT: Eifel-Ziegeldach
    (0.74, 0.14, 0.13),   # 5 ROT: Nordschleife-Rennrot (Bruecken / Kurvenschilder / Posten)
    (0.68, 0.71, 0.74),   # 6 STAHL_HELL: verzinkter Stahl / Gantry
    (0.15, 0.17, 0.20),   # 7 STAHL_DUNKEL: Boxentore / Fenster / Schatten
    (0.30, 0.44, 0.58),   # 8 GLAS: Architekturglas / Rennleitung / Brueckenfenster
    (0.90, 0.90, 0.88),   # 9 WEISS: Schilder / Zierband
    (0.16, 0.34, 0.56),   # 10 BLAU: Bruecken-Akzent (neutral)
    (0.30, 0.32, 0.35),   # 11 SCHIEFER: Eifel-Schiefer / Basaltstein (Burg Nuerburg)
    (0.72, 0.68, 0.61),   # 12 SAND: Sandstein / Eifel-Hausputz
    (0.38, 0.29, 0.21),   # 13 HOLZ: Eifel-Holz / Fachwerk
    (0.86, 0.70, 0.16),   # 14 GELB: Streckenposten-Akzent
    (0.25, 0.27, 0.30),   # 15 GRAU_DUNKEL: Stahltraeger / Pfeiler
]
(WAND, ZIEGEL, BETON, DACH, DACHROT, ROT, STAHL_HELL, STAHL_DUNKEL,
 GLAS, WEISS, BLAU, SCHIEFER, SAND, HOLZ, GELB, GRAU_DUNKEL) = range(16)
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
            self.viereck((corners[0][0], y0, corners[0][1]), (corners[3][0], y0, corners[3][1]),
                         (corners[2][0], y0, corners[2][1]), (corners[1][0], y0, corners[1][1]), (0.0, -1.0, 0.0), boden_f)

    def zylinder(self, cx, cz, r, y0, y1, seg, wand, dach):
        pts = [(cx + math.cos(k / seg * math.tau) * r, cz + math.sin(k / seg * math.tau) * r) for k in range(seg)]
        for k in range(seg):
            a, b = pts[k], pts[(k + 1) % seg]
            ang = (k + 0.5) / seg * math.tau
            self.viereck((a[0], y0, a[1]), (b[0], y0, b[1]), (b[0], y1, b[1]), (a[0], y1, a[1]),
                         (math.cos(ang), 0.0, math.sin(ang)), wand)
            self.dreieck((cx, y1, cz), (b[0], y1, b[1]), (a[0], y1, a[1]), dach)


def ohren(P):
    nP = len(P)
    idx = list(range(nP))
    if 0.5 * np.sum(P[:, 0] * np.roll(P[:, 1], -1) - np.roll(P[:, 0], -1) * P[:, 1]) < 0:
        idx.reverse()
    tri = []
    schutz = 0
    kr = lambda a, b, c: (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    while len(idx) > 3 and schutz < 6 * nP:
        schutz += 1
        gef = False
        m = len(idx)
        Q = P[idx]
        for k in range(m):
            a, b, c = Q[k - 1], Q[k], Q[(k + 1) % m]
            if kr(a, b, c) <= 1e-9:
                continue
            R_ = np.delete(Q, [(k - 1) % m, k, (k + 1) % m], axis=0)
            if len(R_):
                d1 = (b[0] - a[0]) * (R_[:, 1] - a[1]) - (b[1] - a[1]) * (R_[:, 0] - a[0])
                d2 = (c[0] - b[0]) * (R_[:, 1] - b[1]) - (c[1] - b[1]) * (R_[:, 0] - b[0])
                d3 = (a[0] - c[0]) * (R_[:, 1] - c[1]) - (a[1] - c[1]) * (R_[:, 0] - c[0])
                if np.any((d1 >= 0) & (d2 >= 0) & (d3 >= 0)):
                    continue
            tri.append((idx[k - 1], idx[k], idx[(k + 1) % m]))
            idx.pop(k)
            gef = True
            break
        if not gef:
            break
    if len(idx) == 3:
        tri.append(tuple(idx))
    return tri


def poly_vereinfachen(P, tol):
    if len(P) <= 4:
        return P
    out = [P[0]]
    for p in P[1:]:
        if np.hypot(*(p - out[-1])) >= tol:
            out.append(p)
    if len(out) > 3 and np.hypot(*(out[-1] - out[0])) < tol:
        out.pop()
    return np.array(out, float)


def quader_poly(T_, ring, y0, y1, wand, dach, mit_dach=True, sattel_h=0.0):
    n = len(ring)
    if n < 3:
        return
    area = 0.5 * np.sum(ring[:, 0] * np.roll(ring[:, 1], -1) - np.roll(ring[:, 0], -1) * ring[:, 1])
    if area < 0:
        ring = ring[::-1]
    for i in range(n):
        a = ring[i]
        b = ring[(i + 1) % n]
        dx, dz = b[0] - a[0], b[1] - a[1]
        l = math.hypot(dx, dz)
        if l < 1e-4:
            continue
        nx, nz = dz / l, -dx / l
        T_.viereck((a[0], y0, a[1]), (b[0], y0, b[1]), (b[0], y1, b[1]), (a[0], y1, a[1]), (nx, 0.0, nz), wand)
    if sattel_h > 0.2:
        if n == 4:
            # Echtes 2-flaechiges Eifel-Satteldach entlang der laengeren Gebaeudeachse (keine spitzen Zelte!)
            l01 = float(np.hypot(*(ring[1] - ring[0])))
            l12 = float(np.hypot(*(ring[2] - ring[1])))
            if l01 >= l12:
                p0, p1, p2, p3 = ring[0], ring[1], ring[2], ring[3]
            else:
                p0, p1, p2, p3 = ring[1], ring[2], ring[3], ring[0]
            rA = ((p0[0] + p3[0]) * 0.5, y1 + sattel_h, (p0[1] + p3[1]) * 0.5)
            rB = ((p1[0] + p2[0]) * 0.5, y1 + sattel_h, (p1[1] + p2[1]) * 0.5)
            # Zwei geneigte Dachflaechen + zwei Giebeldreiecke
            T_.dreieck((p0[0], y1, p0[1]), (p1[0], y1, p1[1]), rB, dach)
            T_.dreieck((p0[0], y1, p0[1]), rB, rA, dach)
            T_.dreieck((p2[0], y1, p2[1]), (p3[0], y1, p3[1]), rA, dach)
            T_.dreieck((p2[0], y1, p2[1]), rA, rB, dach)
            T_.dreieck((p3[0], y1, p3[1]), (p0[0], y1, p0[1]), rA, wand)
            T_.dreieck((p1[0], y1, p1[1]), (p2[0], y1, p2[1]), rB, wand)
        else:
            cx, cz = float(ring[:, 0].mean()), float(ring[:, 1].mean())
            for i in range(n):
                a = ring[i]
                b = ring[(i + 1) % n]
                T_.dreieck((a[0], y1, a[1]), (b[0], y1, b[1]), (cx, y1 + sattel_h, cz), dach)
    elif mit_dach:
        for (i0, i1, i2) in ohren(ring):
            T_.dreieck((ring[i0, 0], y1, ring[i0, 1]), (ring[i2, 0], y1, ring[i2, 1]), (ring[i1, 0], y1, ring[i1, 1]), dach)


teile = {'q': Teil(), 'p': Teil()}

# ---- 1. Echte OSM-Gebaeude bis 120 m neben der Nordschleife (mit Eifel-Satteldaechern & Fensterbaendern) ----
bld, verw = 0, 0
for e in elems:
    if e['type'] != 'way' or 'building' not in e.get('tags', {}):
        continue
    g = e.get('geometry')
    if not g or len(g) < 4:
        continue
    P = proj(g)
    if np.hypot(*(P[0] - P[-1])) > 2.0 * SC:
        continue
    ring = poly_vereinfachen(P[:-1], 0.8 * SC)
    if len(ring) < 3 or len(ring) > 32:
        verw += 1
        continue
    dmin, imin = kdT.query(ring)
    req = halb + bucht[imin] + 3.2 * SC
    if np.any(dmin < req):
        verw += 1
        continue
    if dmin.min() > 115.0 * SC:
        continue
    # OSM-Kleingebaeude direkt auf dem eigenen T13-Komplex-Areal ueberspringen (keine doppelten Kisten vor der Startbruecke)
    if np.any((imin >= len(T) - 70) | (imin <= 15)) and dmin.min() < 32.0 * SC:
        verw += 1
        continue
    t = e.get('tags', {})
    btype = t.get('building', 'yes')
    h_m = 5.8
    if 'height' in t:
        try:
            h_m = max(3.0, min(22.0, float(str(t['height']).split()[0].replace('m', ''))))
        except Exception:
            pass
    elif 'building:levels' in t:
        try:
            h_m = max(3.5, min(18.0, float(t['building:levels']) * 3.2 + 1.2))
        except Exception:
            pass
    elif btype == 'grandstand':
        h_m = 10.5
    elif btype in ('garage', 'garages', 'shed', 'hut', 'roof'):
        h_m = 3.8
    elif btype in ('industrial', 'warehouse', 'commercial', 'hotel'):
        h_m = 8.4

    ys = boden(ring, 'g')
    y_min = float(ys.min())
    y_max = float(ys.max())
    fund = 3.5 * SC
    y_top = y_max + h_m * SC

    # Eifel-typische Architekturfarben & Satteldach fuer Wohn-/Dorfhaeuser (Breidscheid, Adenau, Nuerburg)
    ist_haus = btype in ('yes', 'house', 'residential', 'detached', 'farm', 'apartments', 'restaurant', 'guest_house')
    sattel = (2.4 + (e['id'] % 3) * 0.6) * SC if (ist_haus and len(ring) <= 10) else 0.0
    if btype == 'grandstand':
        w_col, d_col = BETON, DACH
    elif ist_haus:
        w_col = [WAND, SAND, WAND, ZIEGEL][e['id'] % 4]
        d_col = SCHIEFER if (e['id'] % 3 != 0) else DACHROT
    elif btype in ('industrial', 'warehouse', 'commercial'):
        w_col, d_col = BETON, DACH
    elif btype in ('hut', 'shed'):
        w_col, d_col = HOLZ, SCHIEFER
    else:
        w_col, d_col = (WAND if (e['id'] % 2) else BETON), (SCHIEFER if (e['id'] % 2) else DACH)

    for st in ('q', 'p'):
        if st == 'p' and dmin.min() > 75.0 * SC:
            continue
        T_ = teile[st]
        if btype == 'grandstand' and st == 'q':
            y_mid = y_max + h_m * 0.42 * SC
            quader_poly(T_, ring, y_min - fund, y_mid, BETON, DACH, mit_dach=False)
            quader_poly(T_, ring, y_mid, y_top, GLAS, DACH, mit_dach=True)
        elif st == 'q' and h_m >= 4.5 and len(ring) <= 10:
            # Natuerlicher Eifel-Steinsockel + geputzte Fassade + Satteldach (kein harter schwarzer Ringstreifen!)
            y_soc = y_max + min(1.35, h_m * 0.22) * SC
            quader_poly(T_, ring, y_min - fund, y_soc, BETON if ist_haus else SCHIEFER, d_col, mit_dach=False)
            quader_poly(T_, ring, y_soc, y_top, w_col, d_col, mit_dach=(sattel == 0), sattel_h=sattel)
        else:
            quader_poly(T_, ring, y_min - fund, y_top, w_col, d_col, mit_dach=(sattel == 0), sattel_h=sattel)
    bld += 1

print('Gebaeude (mit Eifel-Satteldaechern)', bld, 'verworfen', verw)

# ---- 2. Burg Nuerburg (mittelalterlicher Bergfried & Ringmauer exakt am Gipfel 50.3470 N, 6.9531 E) ----
burg_p = proj([{'lat': 50.347017, 'lon': 6.953063}])[0]
burg_y = float(boden([[burg_p[0], burg_p[1]]], 'g')[0])
for st in ('q', 'p'):
    T_ = teile[st]
    # Basalt-Burgsockel & achteckige Ringmauer (1,35x Landmarken-Massstab fuer klare Fernwirkung ueber die Eifelhuegel)
    T_.zylinder(burg_p[0], burg_p[1], 25.0 * SC, burg_y - 16.0 * SC, burg_y + 12.0 * SC, 8, SCHIEFER, BETON)
    # Palas / Wehrbau innen
    T_.box(burg_p[0] - 7.0 * SC, burg_p[1] + 2.5 * SC, 9.5 * SC, 6.0 * SC, burg_y + 9.0 * SC, burg_y + 23.0 * SC, 1.0, 0.0, BETON, DACHROT)
    # Beruehmter runder Bergfried-Turm (~40 m hoch ueber Gipfel -> von Doettinger Hoehe, Tiergarten & Karussell klar sichtbar!)
    T_.zylinder(burg_p[0] + 5.0 * SC, burg_p[1] - 2.5 * SC, 6.2 * SC, burg_y + 8.0 * SC, burg_y + 39.0 * SC, 10, SCHIEFER, DACH)
    T_.zylinder(burg_p[0] + 5.0 * SC, burg_p[1] - 2.5 * SC, 6.9 * SC, burg_y + 36.8 * SC, burg_y + 40.5 * SC, 10, BETON, DACH)
    # Zwei Ecktuermchen der Ringmauer
    for (ox, oz) in ((-21.0, -12.0), (20.0, 13.0)):
        T_.zylinder(burg_p[0] + ox * SC, burg_p[1] + oz * SC, 3.8 * SC, burg_y - 6.0 * SC, burg_y + 19.0 * SC, 7, SCHIEFER, DACH)

# ---- 3. T13 Start-/Ziel-Komplex: Tribuene 13 & Boxen-/Rennleitungsbau (keine Logos) ----
nT = len(T)
seg_m = float(np.hypot(*np.diff(np.vstack([T, T[:1]]), axis=0).T).mean()) / SC

# T13 Boxengebaeude rechts der Boxengasse (boxSeite = -1 -> +nr)
i_pit_mid = int(round((nT - 85.0 / seg_m))) % nT
pux, puz = float(tg[i_pit_mid, 0]), float(tg[i_pit_mid, 1])
prx, prz = float(nr[i_pit_mid, 0]), float(nr[i_pit_mid, 1])
pit_lat = halb + float(bucht[i_pit_mid]) + 11.5 * SC
pcx = float(T[i_pit_mid, 0] + prx * pit_lat)
pcz = float(T[i_pit_mid, 1] + prz * pit_lat)
py0 = float(boden([[pcx, pcz]])[0])
for st in ('q', 'p'):
    T_ = teile[st]
    # Erdgeschoss Boxengasse (dunkle Garagentore + Betonpfeiler)
    T_.box(pcx, pcz, 34.0 * SC, 5.8 * SC, py0 - 3.5 * SC, py0 + 3.6 * SC, pux, puz, STAHL_DUNKEL, BETON)
    # Obergeschoss Rennleitung (verglaste Galerie + rotes Motorsport-Band)
    T_.box(pcx, pcz, 34.5 * SC, 6.2 * SC, py0 + 3.6 * SC, py0 + 7.2 * SC, pux, puz, GLAS, DACH)
    T_.box(pcx, pcz, 34.8 * SC, 6.4 * SC, py0 + 7.2 * SC, py0 + 8.3 * SC, pux, puz, ROT, DACH)
    # Kontrollturm an der Ausfahrt
    tcx, tcz = pcx + pux * 24.0 * SC, pcz + puz * 24.0 * SC
    T_.box(tcx, tcz, 5.5 * SC, 5.5 * SC, py0 + 8.0 * SC, py0 + 13.5 * SC, pux, puz, GLAS, DACH)
    T_.box(tcx, tcz, 5.8 * SC, 5.8 * SC, py0 + 13.2 * SC, py0 + 14.2 * SC, pux, puz, WEISS, DACH)

# Ueberdachte Tribuene 13 links gegenueber Start/Ziel (offene Sitzreihen + Dachstuetzen + glaeserne Kommentatorenboxen)
i_t13 = int(round((nT - 55.0 / seg_m))) % nT
tux, tuz = float(tg[i_t13, 0]), float(tg[i_t13, 1])
trx, trz = float(nr[i_t13, 0]), float(nr[i_t13, 1])
t13_lat = -(halb + 15.0 * SC)
gcx = float(T[i_t13, 0] + trx * t13_lat)
gcz = float(T[i_t13, 1] + trz * t13_lat)
gy0 = float(boden([[gcx, gcz]])[0])
for st in ('q', 'p'):
    T_ = teile[st]
    # 4 abgestufte Sitzreihen (abwechselnd Rot & Dunkelgrau)
    for stf_i, (off_m, h_s) in enumerate(((1.2, 1.8), (-0.8, 3.3), (-2.8, 4.8), (-4.8, 6.3))):
        sx = gcx + trx * (off_m * SC)
        sz = gcz + trz * (off_m * SC)
        T_.box(sx, sz, 27.5 * SC, 1.15 * SC, gy0 - 3.5 * SC, gy0 + h_s * SC, tux, tuz, SCHIEFER, ROT if (stf_i % 2) else SCHIEFER)
    # Verglaste obere Kommentatoren-Galerie + Rueckwand
    rx_ = gcx - trx * (6.4 * SC)
    rz_ = gcz - trz * (6.4 * SC)
    T_.box(rx_, rz_, 28.0 * SC, 0.8 * SC, gy0 - 3.5 * SC, gy0 + 7.2 * SC, tux, tuz, BETON, DACH)
    T_.box(rx_ + trx * (0.4 * SC), rz_ + trz * (0.4 * SC), 27.5 * SC, 1.1 * SC, gy0 + 7.0 * SC, gy0 + 10.2 * SC, tux, tuz, GLAS, DACH)
    # 6 schlanke Stahlstuetzen vorn fuers Dach
    if st == 'q':
        for dk_p in (-24, -14.4, -4.8, 4.8, 14.4, 24):
            px_ = gcx + tux * (dk_p * SC) + trx * (2.6 * SC)
            pz_ = gcz + tuz * (dk_p * SC) + trz * (2.6 * SC)
            T_.box(px_, pz_, 0.28 * SC, 0.28 * SC, gy0 - 1.5 * SC, gy0 + 10.3 * SC, tux, tuz, STAHL_HELL, STAHL_HELL)
    # Schwebendes Tribuenendach mit weisser Blende
    T_.box(gcx - trx * (2.0 * SC), gcz - trz * (2.0 * SC), 29.0 * SC, 5.6 * SC, gy0 + 10.2 * SC, gy0 + 11.1 * SC, tux, tuz, DACH, STAHL_HELL, STAHL_DUNKEL)
    T_.box(gcx + trx * (3.4 * SC), gcz + trz * (3.4 * SC), 29.0 * SC, 0.25 * SC, gy0 + 9.9 * SC, gy0 + 11.1 * SC, tux, tuz, WEISS, WEISS)


# ---- 4. Detaillierte Streckenbruecken & Gantries (verglaster Uebergang, Stahltraeger, Treppentuerme, null Logos) ----
def bruecke_setzen(idx_p, breite_m, hoehe_m, deck_h_m, farbe_wand, farbe_akzent=None, mit_ampel=False, mit_glas=True):
    ig = int(idx_p) % nT
    gux, guz = float(nr[ig, 0]), float(nr[ig, 1])   # rechts
    gtx, gtz = float(tg[ig, 0]), float(tg[ig, 1])   # vorwaerts
    gcx, gcz = float(T[ig, 0]), float(T[ig, 1])
    y_track = float(TZ[ig])
    y_clear = y_track + hoehe_m * SC
    lat_r = halb + float(bucht[ig]) + 5.6 * SC
    lat_l = halb + 5.6 * SC
    cx_mid = gcx + gux * ((lat_r - lat_l) * 0.5)
    cz_mid = gcz + guz * ((lat_r - lat_l) * 0.5)
    g_half = (lat_r + lat_l) * 0.5
    hz = (breite_m * 0.5) * SC
    dh = deck_h_m * SC

    for st in ('q', 'p'):
        T_ = teile[st]
        # Unterer Stahltraeger (dunkel verzinkt)
        T_.box(cx_mid, cz_mid, g_half + 1.0 * SC, hz * 1.05, y_clear, y_clear + dh * 0.24, gux, guz, GRAU_DUNKEL, STAHL_HELL, STAHL_DUNKEL)
        if mit_glas and st == 'q':
            # Hauptkoerper + mittiges Glas-Fensterband (wie echte Nordschleife-Fussgaengerbruecken)
            T_.box(cx_mid, cz_mid, g_half + 0.9 * SC, hz, y_clear + dh * 0.24, y_clear + dh * 0.44, gux, guz, farbe_wand, DACH)
            T_.box(cx_mid, cz_mid, g_half + 0.85 * SC, hz * 0.94, y_clear + dh * 0.44, y_clear + dh * 0.78, gux, guz, GLAS, DACH)
            T_.box(cx_mid, cz_mid, g_half + 0.95 * SC, hz * 1.04, y_clear + dh * 0.78, y_clear + dh, gux, guz, farbe_akzent if farbe_akzent is not None else farbe_wand, DACH)
        else:
            T_.box(cx_mid, cz_mid, g_half + 0.9 * SC, hz, y_clear + dh * 0.24, y_clear + dh, gux, guz, farbe_wand, DACH)
            if farbe_akzent is not None:
                T_.box(cx_mid, cz_mid, g_half + 0.95 * SC, hz + 0.08 * SC, y_clear + dh * 0.74, y_clear + dh * 0.98, gux, guz, farbe_akzent, farbe_akzent)
        # Zwei profilierte Stahlpfeiler / Treppentuerme links und rechts
        for lat_p in (lat_r, -lat_l):
            px = gcx + gux * lat_p
            pz = gcz + guz * lat_p
            yp = float(boden([[px, pz]])[0])
            tw_w = (1.35 if mit_glas else 0.60) * SC
            T_.box(px, pz, tw_w, max(0.75 * SC, hz * 0.92), yp - 3.5 * SC, y_clear + dh + 0.35 * SC, gux, guz, GRAU_DUNKEL, DACH)
            if mit_glas and st == 'q':
                T_.box(px, pz, tw_w * 0.78, max(0.80 * SC, hz * 0.96), y_clear * 0.45 + yp * 0.55, y_clear + dh * 0.6, gux, guz, STAHL_HELL, DACH)
        if mit_ampel:
            for k_amp in range(-2, 3):
                ax = gcx + gux * (k_amp * 1.8 * SC) - gtx * (hz + 0.48 * SC)
                az = gcz + guz * (k_amp * 1.8 * SC) - gtz * (hz + 0.48 * SC)
                T_.box(ax, az, 0.38 * SC, 0.24 * SC, y_clear - 0.85 * SC, y_clear + 0.35 * SC, gux, guz, STAHL_DUNKEL, STAHL_DUNKEL)
                T_.box(ax - gtx * 0.14 * SC, az - gtz * 0.14 * SC, 0.26 * SC, 0.14 * SC, y_clear - 0.65 * SC, y_clear - 0.40 * SC, gux, guz, ROT, ROT)


# Start-/Ziel-Lichtbruecke an T13 (+8 m hinter Start/Ziel)
bruecke_setzen(int(round(8.0 / seg_m)), breite_m=1.8, hoehe_m=6.5, deck_h_m=1.7, farbe_wand=STAHL_HELL, farbe_akzent=ROT, mit_ampel=True, mit_glas=False)

# Markante Nordschleife-Bruecken & Gantries an den echten OSM-Koordinaten (keine Sponsorennamen)
bruecken_ziele = [
    (50.3469, 6.9683, 3.6, 6.9, 2.9, ROT, WEISS, True),         # Antoniusbuche / Doettinger Hoehe Bruecke
    (50.3496, 6.9742, 1.5, 6.6, 1.4, STAHL_HELL, ROT, False),   # Doettinger Hoehe Touristenfahrten-Gantry (BtG-Ende)
    (50.3401, 6.9557, 3.0, 6.8, 2.5, WEISS, ROT, True),         # Tiergarten / Hohenrain Uebergang
    (50.3769, 6.9499, 3.2, 7.0, 2.6, BETON, BLAU, True),        # Breidscheid Bruecke
    (50.3435, 6.9286, 2.8, 6.8, 2.3, STAHL_HELL, WEISS, True),  # Quiddelbacher Hoehe Uebergang
    (50.3525, 6.9828, 3.2, 6.9, 2.5, BLAU, WEISS, True),        # Galgenkopf / Doettinger Hoehe Anfang
]
for (blat, blon, bw, bh, bdh, col1, col2, glas_an) in bruecken_ziele:
    bp = proj([{'lat': blat, 'lon': blon}])[0]
    bd, bi = kdT.query(bp)
    if bd < 60.0 * SC:
        bruecke_setzen(bi, breite_m=bw, hoehe_m=bh, deck_h_m=bdh, farbe_wand=col1, farbe_akzent=col2, mit_glas=glas_an)

# Breidscheid-Betonbruestungen: durchgaengiges, nahtloses Betonband entlang der Bruecke ueber die B257 (keine zackigen Einzelbloecke!)
breid_p = proj([{'lat': 50.3769, 'lon': 6.9499}])[0]
bd_br, bi_br = kdT.query(breid_p)
if bd_br < 60.0 * SC:
    b_w = 0.55 * SC
    for sg in (-1, 1):
        lat_in = halb + 2.5 * SC
        lat_out = lat_in + b_w
        pts_in, pts_out, ys_t = [], [], []
        for dk in range(-8, 10):
            ii = (bi_br + dk) % nT
            rx_, rz_ = float(nr[ii, 0]), float(nr[ii, 1])
            pts_in.append((float(T[ii, 0] + rx_ * sg * lat_in), float(T[ii, 1] + rz_ * sg * lat_in)))
            pts_out.append((float(T[ii, 0] + rx_ * sg * lat_out), float(T[ii, 1] + rz_ * sg * lat_out)))
            ys_t.append(float(TZ[ii]))
        for st in ('q', 'p'):
            T_ = teile[st]
            for k_ in range(len(pts_in) - 1):
                a0, a1 = pts_in[k_], pts_in[k_ + 1]
                b0, b1 = pts_out[k_], pts_out[k_ + 1]
                y0_lo, y1_lo = ys_t[k_] - 2.6 * SC, ys_t[k_ + 1] - 2.6 * SC
                y0_hi, y1_hi = ys_t[k_] + 1.15 * SC, ys_t[k_ + 1] + 1.15 * SC
                dx_, dz_ = a1[0] - a0[0], a1[1] - a0[1]
                ll_ = math.hypot(dx_, dz_) or 1.0
                nx_in, nz_in = (-dz_ / ll_ * sg, dx_ / ll_ * sg)
                # Fahrbahnseitige Betonwand + Rueckseite + Oberkante (nahtlos verbunden)
                T_.viereck((a0[0], y0_lo, a0[1]), (a1[0], y1_lo, a1[1]), (a1[0], y1_hi, a1[1]), (a0[0], y0_hi, a0[1]), (nx_in, 0.0, nz_in), BETON)
                T_.viereck((b1[0], y1_lo, b1[1]), (b0[0], y0_lo, b0[1]), (b0[0], y0_hi, b0[1]), (b1[0], y1_hi, b1[1]), (-nx_in, 0.0, -nz_in), BETON)
                T_.viereck((a0[0], y0_hi, a0[1]), (a1[0], y1_hi, a1[1]), (b1[0], y1_hi, b1[1]), (b0[0], y0_hi, b0[1]), (0.0, 1.0, 0.0), WEISS)

# ---- 5. Klassische Nordschleife-Kurvenschilder (rot-weisse Richtungstafeln) & Bremsdistanz-Schilder ----
th = np.unwrap(np.arctan2(tg[:, 1], tg[:, 0]))
kap = np.gradient(th) / max(0.1, seg_m)
schilder = 0
last_ch = -999
for ii in range(0, nT, 6):
    ak = abs(float(kap[ii]))
    if ak > 1 / 68.0 and (ii - last_ch) > int(120.0 / seg_m):
        sg_out = -1 if kap[ii] > 0 else 1   # Kurvenaussenseite
        if sg_out > 0 and bucht[ii] > 1.0:
            continue
        # 2 rot-weisse Richtungstafeln am Kurvenscheitel aussen hinter der Leitplanke (schlanke Geometrie)
        for off_k in (-4, 4):
            ik = (ii + off_k) % nT
            ux, uz = float(tg[ik, 0]), float(tg[ik, 1])
            rx_, rz_ = float(nr[ik, 0]), float(nr[ik, 1])
            px = float(T[ik, 0] + rx_ * sg_out * (halb + 3.6 * SC))
            pz = float(T[ik, 1] + rz_ * sg_out * (halb + 3.6 * SC))
            if kdT.query([px, pz])[0] < halb + 2.4 * SC:
                continue
            yp = float(boden([[px, pz]])[0])
            teile['q'].box(px, pz, 0.14 * SC, 1.05 * SC, yp + 0.9 * SC, yp + 2.15 * SC, ux, uz, ROT, WEISS)
            teile['q'].box(px - ux * 0.08 * SC, pz - uz * 0.08 * SC, 0.06 * SC, 0.44 * SC, yp + 1.05 * SC, yp + 2.0 * SC, ux, uz, WEISS, WEISS)
            schilder += 1
        # Bremsdistanz-Tafeln (150 / 100 / 50 m) vor harten Bremszonen
        if ak > 1 / 46.0:
            for dist_m in (150.0, 100.0, 50.0):
                ib = (ii - int(round(dist_m / seg_m))) % nT
                if abs(float(kap[ib])) > 1 / 120.0:
                    continue
                ux, uz = float(tg[ib, 0]), float(tg[ib, 1])
                rx_, rz_ = float(nr[ib, 0]), float(nr[ib, 1])
                px = float(T[ib, 0] + rx_ * sg_out * (halb + 3.5 * SC))
                pz = float(T[ib, 1] + rz_ * sg_out * (halb + 3.5 * SC))
                if kdT.query([px, pz])[0] < halb + 2.4 * SC:
                    continue
                yp = float(boden([[px, pz]])[0])
                teile['q'].box(px, pz, 0.08 * SC, 0.62 * SC, yp + 0.85 * SC, yp + 1.85 * SC, ux, uz, WEISS, STAHL_DUNKEL)
                schilder += 1
        last_ch = ii
print('Kurven-/Bremsschilder', schilder)

# ---- 6. Ausgebaute Streckenposten (Marshal Posts mit Vordach, Verglasung, Warnstreifen & Flaggenmast) ----
n_posten = 30
for kp in range(n_posten):
    ip = int((kp + 0.5) * nT / n_posten) % nT
    sg = 1 if (kp % 2 == 0) else -1
    if sg > 0 and bucht[ip] > 1.0:
        sg = -1
    lat = (halb + (bucht[ip] if sg > 0 else 0.0) + 10.5 * SC) * sg
    px = float(T[ip, 0] + nr[ip, 0] * lat)
    pz = float(T[ip, 1] + nr[ip, 1] * lat)
    if kdT.query([px, pz])[0] < halb + 6.5 * SC:
        continue
    yp = float(boden([[px, pz]])[0])
    ux, uz = float(tg[ip, 0]), float(tg[ip, 1])
    for st in ('q', 'p'):
        if st == 'p' and (kp % 2 == 1):
            continue
        T_ = teile[st]
        T_.box(px, pz, 1.85 * SC, 1.45 * SC, yp - 1.8 * SC, yp + 1.35 * SC, ux, uz, WEISS, BETON)
        T_.box(px, pz, 1.88 * SC, 1.48 * SC, yp + 0.95 * SC, yp + 1.35 * SC, ux, uz, GELB if (kp % 2 == 0) else ROT, BETON)
        T_.box(px, pz, 1.72 * SC, 1.48 * SC, yp + 1.35 * SC, yp + 2.45 * SC, ux, uz, GLAS, DACH)
        T_.box(px, pz, 2.20 * SC, 1.78 * SC, yp + 2.45 * SC, yp + 2.80 * SC, ux, uz, DACH, SCHIEFER)
        if st == 'q':
            # Schlanker Flaggen-/Funkmast am Streckenposten
            T_.box(px + ux * 1.4 * SC, pz + uz * 1.4 * SC, 0.08 * SC, 0.08 * SC, yp + 2.5 * SC, yp + 6.2 * SC, ux, uz, STAHL_HELL, STAHL_HELL)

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
    'titel': 'Nürburgring Nordschleife Szenerie',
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
