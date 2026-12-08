"""Szenerie von Circuit Zolder aus OpenStreetMap (v1.8.63) -> img/strecken/zolder/szene.{json,bin} + palette.png
(c) OpenStreetMap contributors, ODbL. BESTELLT: "Fuege bei Zolder auch an den richtigen Stellen Gebaeude und Baeume, sowie
Randstreifen und Mauern ein." Gebaeude (building=*) als Quader mit Flachdach, Hoehe aus height/building:levels oder nach Art,
Mauern: Leitplanken ausserhalb der Kurven (nach Kruemmung, OSM kennt dort keine) und OSM-Zaeune (barrier=fence).
Format wie tools/gltf_modell.py (v2): Karteneinheiten / 100, Instanz mit Skalierung 100; EINE Palettentextur (128 x 8), Farbe je Flaeche
ueber die UV (konstant je Flaeche), Teile je Stufe 'q' / 'p'. Die Baeume stehen nicht hier: zolder.json 'baeume' (Orte), gezeichnet
von vfBaeumeBauen im gewaehlten Baumstil.
Aufruf: python -I zolder_szene.py <zolder.json> <overpass_szene.json> <zielordner>
v1.8.70 (echte Strecke): traegt zolder.json echt-Daten (gelaende), steht alles auf dem Gelaende (gleiches Raster wie die App,
echt_lib.gel_aus_strecke): Gebaeude auf der tiefsten Bodenhoehe ihres Grundrisses mit Fundament (0,6 m in den Boden), Zaeune je Ecke.
Die geschaetzten Leitplanken nach Kruemmung entfallen dann (die Begrenzungen stehen in zolder.json 'mauern')."""
import json, math, os, sys, zlib
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from zolder_osm_lib import lade, projektion, im_polygon

ZJ, OSM, ZIEL = sys.argv[1:4]
SC = 1.845; LAT0, LON0 = 50.9895, 5.2570
KX = 111320 * math.cos(math.radians(LAT0)); KY = 110574
zj = json.load(open(ZJ)); VERS = zj['versatz']
proj = projektion(KX, KY, LAT0, LON0, SC, VERS)
GEL = None
if zj.get('gelaende'):
    from echt_lib import gel_aus_strecke, gel_wert
    GEL = gel_aus_strecke(ZJ)
def boden(P):
    """Bodenhoehe (Karteneinheiten) je Punkt [x, z]; ohne echt-Daten 0."""
    P = np.asarray(P, float).reshape(-1, 2)
    return gel_wert(GEL, P[:, 0], P[:, 1]) if GEL is not None else np.zeros(len(P))
elems = lade(OSM)
T = np.array([p[:2] for p in zj['pts']])           # Mittellinie in Karteneinheiten
halb = zj['halb']; bucht = np.array(zj['buchtPkt'])
os.makedirs(ZIEL, exist_ok=True)

# Palette: Zellen 8 x 8 px
PAL = [(0.86, 0.85, 0.81), (0.62, 0.36, 0.28), (0.64, 0.64, 0.63), (0.28, 0.29, 0.31), (0.55, 0.26, 0.19), (0.30, 0.38, 0.58),
       (0.74, 0.76, 0.78), (0.36, 0.40, 0.36), (0.55, 0.66, 0.76), (0.92, 0.92, 0.90)]
WAND, ZIEGEL, BETON, DACH, DACHROT, TRIB, PLANKE, ZAUN, GLAS, WEISS = range(10)
ZELLEN = 16   # 128 x 8 Pixel: Zweierpotenz (WebGL1 mit Wiederholung/Mipmaps)
im = Image.new('RGB', (8 * ZELLEN, 8))
for i, c in enumerate(PAL):
    im.paste(tuple(int(v * 255) for v in c), (8 * i, 0, 8 * i + 8, 8))
im.save(ZIEL + '/palette.png', optimize=True)
def uv(c): return ((c + 0.5) / ZELLEN, 0.5)

class Teil:
    def __init__(self): self.e = []; self.i = []
    def flaeche(self, pts, nrm, farbe):
        base = len(self.e); u, v = uv(farbe)
        for p in pts: self.e.append((p[0] / 100.0, p[1] / 100.0, p[2] / 100.0, nrm[0], nrm[1], nrm[2], u, v))
        return base
    def dreieck(self, a, b, c, farbe):
        n = np.cross(np.subtract(b, a), np.subtract(c, a)); l = np.linalg.norm(n)
        n = n / l if l > 1e-9 else np.array([0, 1.0, 0])
        k = self.flaeche([a, b, c], n, farbe); self.i += [k, k + 1, k + 2]
    def viereck(self, a, b, c, d, nrm, farbe):
        k = self.flaeche([a, b, c, d], nrm, farbe); self.i += [k, k + 1, k + 2, k, k + 2, k + 3]

def ohr(poly):
    """Ohrenschnitt fuer ein einfaches Polygon (n,2), Orientierung beliebig; gibt Indexdreiecke."""
    n = len(poly); idx = list(range(n))
    A = 0.5 * np.sum(poly[:, 0] * np.roll(poly[:, 1], -1) - np.roll(poly[:, 0], -1) * poly[:, 1])
    if A < 0: idx.reverse()
    tri = []; guard = 0
    def kreuz(a, b, c): return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    while len(idx) > 3 and guard < 4 * n * n:
        guard += 1; gef = False
        for k in range(len(idx)):
            i0, i1, i2 = idx[k - 1], idx[k], idx[(k + 1) % len(idx)]
            a, b, c = poly[i0], poly[i1], poly[i2]
            if kreuz(a, b, c) <= 1e-9: continue
            if any(j not in (i0, i1, i2) and kreuz(a, b, poly[j]) >= 0 and kreuz(b, c, poly[j]) >= 0 and kreuz(c, a, poly[j]) >= 0 for j in idx): continue
            tri.append((i0, i1, i2)); idx.pop(k); gef = True; break
        if not gef: break
    if len(idx) == 3: tri.append(tuple(idx))
    return tri

def quader_poly(T_, ring, h, wand, dach, y0=0.0, fund=0.0):
    """Wand und flaches Dach eines Rings (Karteneinheiten, geschlossen ohne Wiederholung) von y0 - fund bis y0 + h."""
    n = len(ring)
    A = 0.5 * np.sum(ring[:, 0] * np.roll(ring[:, 1], -1) - np.roll(ring[:, 0], -1) * ring[:, 1])
    s = 1.0 if A > 0 else -1.0
    for i in range(n):
        a = ring[i]; b = ring[(i + 1) % n]; ex, ez = b[0] - a[0], b[1] - a[1]; l = math.hypot(ex, ez)
        if l < 1e-6: continue
        nrm = (s * ez / l, 0.0, -s * ex / l)
        T_.viereck((a[0], y0 - fund, a[1]), (b[0], y0 - fund, b[1]), (b[0], y0 + h, b[1]), (a[0], y0 + h, a[1]), nrm, wand)
    for (i0, i1, i2) in ohr(ring):
        T_.dreieck((ring[i0][0], y0 + h, ring[i0][1]), (ring[i1][0], y0 + h, ring[i1][1]), (ring[i2][0], y0 + h, ring[i2][1]), dach)
    # Dreiecke zeigen nach oben (Normale aus dem Kreuzprodukt kann nach unten zeigen): Normale der letzten Flaechen auf +y setzen
def dach_oben(T_, ab):
    for k in range(ab, len(T_.e)):
        e = T_.e[k]
        if e[4] < 0: T_.e[k] = e[:3] + (-e[3], -e[4], -e[5]) + e[6:]

def band(T_, linie, dicke, hoehe, farbe, farbe_oben=None):
    """Mauer/Leitplanke entlang eines Linienzugs (Karteneinheiten): Quader je Segment. v1.8.70: Fuss je Ecke auf dem Gelaende."""
    h = dicke / 2
    yb = boden(linie)
    for i in range(len(linie) - 1):
        a, b = linie[i], linie[i + 1]; ex, ez = b[0] - a[0], b[1] - a[1]; l = math.hypot(ex, ez)
        if l < 1e-6: continue
        nx, nz = -ez / l * h, ex / l * h
        L0 = (a[0] + nx, a[1] + nz); L1 = (b[0] + nx, b[1] + nz); R0 = (a[0] - nx, a[1] - nz); R1 = (b[0] - nx, b[1] - nz)
        ya, yb_ = float(yb[i]), float(yb[i + 1]); u = 0.3 if GEL is not None else 0.0   # unten etwas in den Boden
        T_.viereck((L0[0], ya - u, L0[1]), (L1[0], yb_ - u, L1[1]), (L1[0], yb_ + hoehe, L1[1]), (L0[0], ya + hoehe, L0[1]), (-ez / l, 0, ex / l), farbe)
        T_.viereck((R1[0], yb_ - u, R1[1]), (R0[0], ya - u, R0[1]), (R0[0], ya + hoehe, R0[1]), (R1[0], yb_ + hoehe, R1[1]), (ez / l, 0, -ex / l), farbe)
        T_.viereck((L0[0], ya + hoehe, L0[1]), (L1[0], yb_ + hoehe, L1[1]), (R1[0], yb_ + hoehe, R1[1]), (R0[0], ya + hoehe, R0[1]), (0, 1, 0), farbe_oben if farbe_oben is not None else farbe)

from scipy.spatial import cKDTree
_KD = cKDTree(T)
def abstand_mitte(P):
    d, j = _KD.query(P)
    return d, bucht[j]

teile = {'q': Teil(), 'p': Teil()}
# ---- Gebaeude ----
def art(t, flaeche_m2, e_id=0):
    """(Hoehe m, Wand, Dach) nach Tags; Hoehe aus height / building:levels, sonst nach Art."""
    n = (t.get('name') or '').lower(); b = t.get('building')
    h = None
    try:
        if t.get('height'): h = float(str(t['height']).split()[0])
        elif t.get('building:levels'): h = float(t['building:levels']) * 3.2 + 1.0
    except ValueError: h = None
    if 'vip tower' in n: w, d, hh = GLAS, DACH, 28.0
    elif 'congress' in n or 'mezzanine' in n: w, d, hh = WAND, DACH, 12.0       # Boxengebaeude
    elif 'media center' in n or 'business center' in n: w, d, hh = WAND, DACH, 10.0
    elif b == 'grandstand': w, d, hh = TRIB, DACH, 11.0
    elif b in ('hotel', 'apartments', 'office'): w, d, hh = WAND, DACH, 14.0
    elif b in ('sports_hall', 'industrial', 'warehouse', 'manufacture', 'retail', 'commercial'): w, d, hh = BETON, DACH, 9.0
    elif b in ('house', 'detached', 'residential', 'chapel', 'church', 'school'): w, d, hh = WAND, DACHROT, 6.5
    elif b in ('roof', 'shed', 'garage'): w, d, hh = BETON, DACH, 3.5
    else: w, d, hh = (WAND, DACH, 3.5) if flaeche_m2 < 60 else (ZIEGEL if (zlib.crc32(str(e_id).encode()) % 3 == 0) else WAND, DACH, 7.0)
    return (h if h else hh), w, d
bld = 0; verw = 0
for e in elems:
    t = e.get('tags', {})
    if e['type'] != 'way' or 'building' not in t or 'geometry' not in e or len(e['geometry']) < 4: continue
    ring = proj(e['geometry'])[:-1]
    A = 0.5 * abs(np.sum(ring[:, 0] * np.roll(ring[:, 1], -1) - np.roll(ring[:, 0], -1) * ring[:, 1])) / SC / SC
    if A < 12: continue
    d, b = abstand_mitte(ring); dm = d / SC
    if dm.min() > 160: continue                                   # nur die Umgebung der Strecke
    ctr = ring.mean(0)
    # nicht auf der Fahrbahn und nicht in der Boxengasse (bis 3 m Ueberlappung am hinteren Rand der Bucht erlaubt: die OSM-Umrisse der Boxenbauten
    # stehen dicht an der Gasse): Abstand der Ecken zur Mittellinie mindestens halb + Bucht - 3 m + 1,5 m
    if np.any(d < halb + np.maximum(b - 3.0 * SC, 0) + 1.0 * SC):
        verw += 1; print('verworfen', e['id'], t.get('name'), round(float(dm.min()), 1)); continue
    # auch die Kantenmitten pruefen (lange Gebaeude, die die Bahn schneiden)
    mid = (ring + np.roll(ring, -1, axis=0)) / 2; dmid, bmid = abstand_mitte(mid)
    if np.any(dmid < halb + np.maximum(bmid - 3.0 * SC, 0) + 1.0 * SC): verw += 1; print('verworfen(Kante)', e['id'], t.get('name')); continue
    h, w, dch = art(t, A, e["id"]); h *= SC
    # v1.8.70: auf die tiefste Bodenhoehe des Grundrisses (Ecken und Kantenmitten), Fundament 0,6 m
    y0 = float(min(boden(ring).min(), boden(mid).min())) if GEL is not None else 0.0
    for st in ('q', 'p'):
        if st == 'p' and A < 40: continue
        T_ = teile[st]; ab = len(T_.e); quader_poly(T_, ring, h, w, dch, y0, 0.6 * SC if GEL is not None else 0.0); dach_oben(T_, ab)
    bld += 1
print('Gebaeude', bld, 'verworfen (auf der Bahn)', verw)

# ---- Leitplanken ausserhalb der Kurven (nach Kruemmung; OSM hat dort keine Mauern) ----
# Mittellinie in Karteneinheiten, Kruemmung aus dem Richtungswinkel
n = len(T); tg = np.roll(T, -1, axis=0) - np.roll(T, 1, axis=0); tg /= np.linalg.norm(tg, axis=1)[:, None]
nr = np.c_[-tg[:, 1], tg[:, 0]]
th = np.unwrap(np.arctan2(tg[:, 1], tg[:, 0]))
from scipy import ndimage as ndi
step = 2.857
kap = ndi.gaussian_filter1d(np.gradient(th) / step, 5.0, mode='wrap')      # rad je Einheit, > 0 = Rechtskurve
pitidx = np.nonzero(bucht > 0.5)[0]
ip0, ip1 = (int(pitidx.min()), int(pitidx.max())) if len(pitidx) else (0, 0)
KAPS = 1 / (230.0 * SC)
planke = []; i = 0
while i < n:
    if abs(kap[i]) > KAPS:
        sg = 1 if kap[i] > 0 else -1; j = i
        while j + 1 < n and kap[j + 1] * sg > KAPS: j += 1
        if j - i >= 9:
            L1 = j - i; a0 = int(i + L1 * 0.5); a1 = min(n - 1, int(i + L1 * 1.0) + 4)   # aussen von der Kurvenmitte bis zum Ausgang
            lat = halb + 7.5 * SC                                       # rund 14 m von der Mittellinie
            seite = -sg
            lin = []
            for k in range(a0, a1 + 1):
                if seite > 0 and ip0 - 12 <= k <= ip1 + 12: continue
                lin.append(T[k] + nr[k] * seite * lat)
            if len(lin) > 3: planke.append(np.array(lin))
        i = j + 1
    else: i += 1
pl = 0
if GEL is not None: planke = []   # v1.8.70: Leitplanken stehen in zolder.json 'mauern'
for lin in planke:
    for st in ('q', 'p'):
        L_ = lin if st == 'q' else lin[::2]
        if len(L_) > 1: band(teile[st], L_, 0.5 * SC, 0.9 * SC, PLANKE, PLANKE)
    pl += len(lin)
print('Leitplanken-Linien', len(planke), 'Punkte', pl)

# ---- OSM-Zaeune (barrier=fence) im Umfeld ----
zn = 0
for e in elems:
    t = e.get('tags', {})
    if e['type'] == 'way' and t.get('barrier') in ('fence', 'wall', 'guard_rail', 'retaining_wall') and 'geometry' in e:
        L_ = proj(e['geometry']); d, b = abstand_mitte(L_)
        if d.min() > 250 * SC or np.any(d < halb + b + 2 * SC): continue
        hoehe = (1.0 if t.get('barrier') == 'guard_rail' else 2.0 if t.get('barrier') == 'fence' else 1.6) * SC
        farbe = PLANKE if t.get('barrier') == 'guard_rail' else ZAUN if t.get('barrier') == 'fence' else BETON
        for st in ('q', 'p'): band(teile[st], L_, 0.25 * SC, hoehe, farbe, farbe)
        zn += 1
print('OSM-Zaeune/Mauern', zn)

# ---- schreiben ----
ecken, idx, meta = [], [], []
for st in ('q', 'p'):
    T_ = teile[st]
    E = np.array(T_.e, dtype='<f4'); I = np.array(T_.i, dtype=np.int64)
    # in Teile mit hoechstens 60000 Ecken: Dreiecke der Reihe nach, Ecken je Flaeche zusammenhaengend (Indexbereich)
    start = 0
    while start < len(I):
        ende = start; lo = I[start]
        while ende < len(I) and I[ende] - lo < 60000: ende += 3
        sub = I[start:ende] - lo; e0 = len(ecken) // 8
        mx = int(sub.max()) + 1
        ecken.extend(E[lo:lo + mx].reshape(-1).tolist()); i0 = len(idx); idx.extend(sub.tolist())
        meta.append({'name': 'palette', 'variante': 0, 'tex': 0, 'ecke0': e0, 'ecken': mx, 'index0': i0, 'indizes': len(sub), 'stufe': st})
        start = ende
open(ZIEL + '/szene.bin', 'wb').write(np.array(ecken, dtype='<f4').tobytes() + np.array(idx, dtype='<u2').tobytes())
tri = {st: len(teile[st].i) // 3 for st in ('q', 'p')}
m = {'v': 2, 'titel': 'Circuit Zolder Szenerie', 'texturen': [{'datei': 'palette.png', 'wdh': False}], 'varianten': 1, 'teile': meta,
     'ecken': len(ecken) // 8, 'indizes': len(idx), 'groesse': {'breite': 1, 'tiefe': 1, 'hoehe': 1},
     'quelle': 'https://www.openstreetmap.org/copyright', 'autor': 'OpenStreetMap contributors', 'lizenz': 'ODbL', 'dreiecke': tri}
json.dump(m, open(ZIEL + '/szene.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('Dreiecke', tri, 'Teile', len(meta), 'bin KB', (len(ecken) * 4 + len(idx) * 2) // 1024)
