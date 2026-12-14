"""Satelliten-Auslaufzonen & Kiesbetten fuer die Nuerburgring Nordschleife (v1.8.275).
Extrahiert aus Esri World Imagery Z16 (nur Zwischenspeicher, nie im Repo) + OSM:
  - Grosse Kiesbetten (u. a. T13 Nord-Kiesbett aus dem Luftbild, Aremberg, Breidscheid, Bruennchen, Hohenrain)
  - Asphalt-Vorplaetze & Auslaeufe (T13 Fahrerlager/Boxenvorplatz, Breidscheid Zufahrt, Doettinger Hoehe Touristenfahrten-Vorplatz)
Strikt ausserhalb der Fahrbahn + Randsteine (kein Ueberlappen mit dem Asphalt).
Aufruf (nach echt_bau.py): python -I nordschleife_sat_belag.py <nordschleife.json> <osm.json> <sat_cache_z16>"""
import json, math, os, sys
import cv2
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from scipy.spatial import cKDTree, Delaunay

NJ, OSM, SAT_DIR = sys.argv[1:4]
SC = 1.845
LAT0, LON0 = 50.3550, 6.9650
KX = 111320 * math.cos(math.radians(LAT0))
KY = 110574

j = json.load(open(NJ, encoding='utf-8'))
C = np.array([p[:2] for p in j['pts']], float)
VERS = np.array(j['versatz'], float)
halb = float(j['halb'])
bucht = np.array(j.get('buchtPkt') or [0] * len(C), float)
kdC = cKDTree(C)

# Z16-Mosaik laden
sfiles = [fn for fn in os.listdir(SAT_DIR) if fn.startswith('16_') and fn.endswith('.jpg')]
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


def app_to_px(Pts):
    mx = (Pts[:, 0] + VERS[0]) / SC
    my = (Pts[:, 1] + VERS[1]) / SC
    lons = LON0 + mx / KX
    lats = LAT0 - my / KY
    n2 = 2 ** 16
    fx = (lons + 180.0) / 360.0 * n2
    la = np.radians(lats)
    fy = (1.0 - np.log(np.tan(la) + 1.0 / np.cos(la)) / math.pi) / 2.0 * n2
    return (fx - sx0) * 256.0, (fy - sy0) * 256.0


def px_to_app(px, py):
    n2 = 2 ** 16
    fx = sx0 + px / 256.0
    fy = sy0 + py / 256.0
    lons = fx / n2 * 360.0 - 180.0
    lats = np.degrees(np.arctan(np.sinh(math.pi * (1.0 - 2.0 * fy / n2))))
    mx = (lons - LON0) * KX
    my = -(lats - LAT0) * KY
    return np.c_[mx * SC - VERS[0], my * SC - VERS[1]]


def im_poly(Pt, poly):
    x, y = Pt[:, 0], Pt[:, 1]
    ins = np.zeros(len(Pt), bool)
    j_ = len(poly) - 1
    for i_ in range(len(poly)):
        c = ((poly[i_, 1] > y) != (poly[j_, 1] > y)) & (
            x < (poly[j_, 0] - poly[i_, 0]) * (y - poly[i_, 1]) / (poly[j_, 1] - poly[i_, 1] + 1e-12) + poly[i_, 0]
        )
        ins ^= c
        j_ = i_
    return ins


def triangulieren(U, maxl=44.0):
    pts = []
    UU = np.vstack([U, U[:1]])
    for a, b in zip(UU[:-1], UU[1:]):
        l = float(np.hypot(*(b - a)))
        q = max(1, int(math.ceil(l / (maxl * 0.9))))
        for k in range(q):
            pts.append(a + (b - a) * (k / q))
    P = np.unique(np.round(np.array(pts, float), 1), axis=0)
    if len(P) < 3:
        return []
    try:
        D = Delaunay(P)
    except Exception:
        return []
    aus = []
    for t in D.simplices:
        T_ = P[t]
        c = T_.mean(0)
        probes = np.array([c] + [((T_[a] + T_[(a + 1) % 3]) * 0.5) * 0.85 + c * 0.15 for a in range(3)])
        if not im_poly(probes, U).all():
            continue
        if abs((T_[1, 0] - T_[0, 0]) * (T_[2, 1] - T_[0, 1]) - (T_[1, 1] - T_[0, 1]) * (T_[2, 0] - T_[0, 0])) < 2.0:
            continue
        for p in T_:
            aus.extend([round(float(p[0]), 1), round(float(p[1]), 1)])
    return aus


# Maske der Fahrbahn (+ Sicherheitsabstand 5,5 m) & Gebaeude im Z16-Bild aufbauen
H_m, W_m = mos.shape[:2]
c_px, c_py = app_to_px(C)
track_mask = np.zeros((H_m, W_m), np.uint8)
corridor_mask = np.zeros((H_m, W_m), np.uint8)
pts_cv = np.round(np.c_[c_px, c_py]).astype(np.int32).reshape(-1, 1, 2)
# 1 Z16 px ~ 1,53 m -> Fahrbahn+Kerb+Sicherheit = ~10 m Radius (~7 px), Korridor = ~58 m (~38 px)
cv2.polylines(track_mask, [pts_cv], True, 1, thickness=15)
cv2.polylines(corridor_mask, [pts_cv], True, 1, thickness=74)

# OSM-Gebaeude aussparen
elems = json.load(open(OSM, encoding='utf-8'))['elements']
bld_mask = np.zeros((H_m, W_m), np.uint8)
for e in elems:
    if e['type'] == 'way' and 'building' in e.get('tags', {}) and e.get('geometry'):
        g = e['geometry']
        pts_a = np.array([[(p['lon'] - LON0) * KX * SC - VERS[0], -(p['lat'] - LAT0) * KY * SC - VERS[1]] for p in g], float)
        bx, by = app_to_px(pts_a)
        cv2.fillPoly(bld_mask, [np.round(np.c_[bx, by]).astype(np.int32)], 1)
bld_mask = cv2.dilate(bld_mask, np.ones((5, 5), np.uint8))

# Farbanalyse auf Z16:
# 1) Helle beige/sandfarbene Kiesbetten (wie das grosse T13-Nord-Kiesbett & Aremberg/Bruennchen)
# 2) Neutrale graue Asphalt-Vorplaetze (T13 Fahrerlager, Breidscheid, Doettinger Hoehe Touristenfahrten-Platz)
sm = np.stack([ndi.uniform_filter(mos[:, :, c].astype(np.float32), 3) for c in range(3)], 2)
R, G, B = sm[:, :, 0], sm[:, :, 1], sm[:, :, 2]
lum = 0.299 * R + 0.587 * G + 0.114 * B
ch = np.maximum(np.maximum(R, G), B) - np.minimum(np.minimum(R, G), B)
frei_px = mok & (corridor_mask > 0) & (track_mask == 0) & (bld_mask == 0)

# Helles Sand-/Kiesbett: hell (lum 155..225), warm-sandig (R > G > B, R-B 14..55)
kies_px = frei_px & (lum >= 158) & (lum <= 228) & (R >= G) & (G >= B) & ((R - B) >= 14) & ((R - B) <= 58)
# Grauer Asphalt-Vorplatz: mittelgrau (lum 76..142), geringe Saettigung (ch < 17, |R-B| < 14)
asph_px = frei_px & (lum >= 76) & (lum <= 142) & (ch < 17) & (np.abs(R - B) < 14)

# Morphologisch bereinigen (schmale Feldwege & Einzelpixel raus)
k5 = np.ones((5, 5), np.uint8)
k3 = np.ones((3, 3), np.uint8)
kies_m = cv2.morphologyEx(kies_px.astype(np.uint8), cv2.MORPH_OPEN, k3)
kies_m = cv2.morphologyEx(kies_m, cv2.MORPH_CLOSE, k5)
asph_m = cv2.morphologyEx(asph_px.astype(np.uint8), cv2.MORPH_OPEN, k5)
asph_m = cv2.morphologyEx(asph_m, cv2.MORPH_CLOSE, k5)

# Vorherige Satelliten-Belaege entfernen (idempotent), bestehende OSM-Belaege behalten
belag_neu = [b for b in (j.get('belag') or []) if b.get('quelle') != 'satellit']


def konturen_zu_tri(mask, art, min_px2, max_flaechen):
    cnts, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    cnts = sorted(cnts, key=cv2.contourArea, reverse=True)
    tri_all, n_ok = [], 0
    for cnt in cnts:
        if n_ok >= max_flaechen:
            break
        area = cv2.contourArea(cnt)
        if area < min_px2:
            continue
        approx = cv2.approxPolyDP(cnt, 2.2, True).reshape(-1, 2).astype(float)
        if len(approx) < 3:
            continue
        U = px_to_app(approx[:, 0], approx[:, 1])
        d_c, i_c = kdC.query(U)
        # Nur echte streckennahe Zonen (<= 48 m vom Rand) & sauber ausserhalb der Fahrbahn
        if d_c.min() > halb + 45.0 * SC:
            continue
        if np.any(d_c < halb + bucht[i_c] + 2.8 * SC):
            # Konturpunkte, die zu nah an der Bahn liegen, leicht nach aussen schieben
            for k_ in range(len(U)):
                req = halb + float(bucht[i_c[k_]]) + 3.0 * SC
                if d_c[k_] < req:
                    v = U[k_] - C[i_c[k_]]
                    lv = float(np.hypot(*v)) or 1.0
                    U[k_] = C[i_c[k_]] + v / lv * req
        tri = triangulieren(U, 44.0)
        if tri:
            tri_all.extend(tri)
            n_ok += 1
    if tri_all:
        belag_neu.append({'art': art, 'quelle': 'satellit', 'tri': tri_all})
    return n_ok, len(tri_all) // 6


nk, tk = konturen_zu_tri(kies_m, 'kies', min_px2=180, max_flaechen=10)
na, ta = konturen_zu_tri(asph_m, 'asphalt', min_px2=220, max_flaechen=14)
j['belag'] = belag_neu
j.setdefault('echt', {})['auslauf'] = 'Satellit Z16 (Esri World Imagery)'
json.dump(j, open(NJ, 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
print(f'Satelliten-Belag Nordschleife: Kies {nk} Flaechen ({tk} Tri), Asphalt {na} Flaechen ({ta} Tri), JSON {os.path.getsize(NJ)//1024} KB')
