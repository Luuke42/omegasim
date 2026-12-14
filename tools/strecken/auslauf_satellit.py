"""Asphalt-Auslaufzonen nach Satellitenbild (v1.8.95).
BESTELLT: "In Hockenheim sind neben der Strecke oft Asphaltflächen zum Ausrollen (z.B. in der Haarnadelkurve) - bitte
entsprechend der Satellitenbilder anpassen."

OSM kennt in Hockenheim nur wenige Asphaltflaechen neben der Strecke (surface=asphalt), die grossen Auslaeufe an der
Haarnadel, der Nordkurve, der Mercedes-Arena und im Motodrom fehlen dort. Dieses Skript sieht sich das Luftbild an
(Esri World Imagery, Zoom 17, ~0,8 m je Pixel; die Kacheln landen nur im Zwischenspeicher <cache>, nie in der App) und
ergaenzt die Liste 'belag' der Strecke um Asphaltflaechen:
  1. Luftbild in App-Einheiten umrechnen: je Rasterzelle (1,5 Einheiten) Laufweg und Seitenabstand zur App-Mittellinie,
     dieselbe Stelle an der eingerasteten OSM-Mittellinie (echt_lib.Abbildung, Umkehrung), dann lat/lon und Bildpixel.
  2. Asphalt = grau (Helligkeit 72..160, kaum Farbe, nicht warm), Werte an der Fahrbahn selbst geeicht.
  3. Nur Asphalt, der an die Fahrbahnkante anschliesst (geodaetisch gewachsen ab der Kante, hoechstens AUSLAUF_MAX hinter
     der Kante), nicht hinter Mauern, Zaeunen und Leitplanken (mauern), nicht in Gebaeuden (OSM building) und nicht in
     der Boxengasse (boxDreiecke). Schmale Streifen (< 3 m) fallen weg, kleine Loecher werden gefuellt.
     OSM-Asphaltflaechen (area=yes surface=asphalt) an der Strecke zaehlen immer: sie sind dort meist als highway=service
     getaggt (die eigentlichen Auslaeufe an Haarnadel, Nord- und Mobil-1-Kurve), echt_bau.py liess sie deshalb aus.
     OSM-Wege sperren erst ab WEG_FREI hinter der Kante, Parkplaetze und Sportflaechen (Fahrsicherheitszentrum) ganz.
  4. Vorhandene OSM-Belaege (Kies bleibt Kies) haben Vorrang: dort kein neuer Asphalt.
  5. Umriss (cv2.findContours) vereinfachen, Delaunay der Randpunkte, Dreiecke innerhalb behalten, wie echt_bau.py auf
     hoechstens 28 Einheiten Kantenlaenge teilen.
Aufruf (nach echt_bau.py): python auslauf_satellit.py <name> <strecke.json> <osm.json> <cache-ordner>
Schreibt <strecke.json> neu (belag + echt.auslauf). Laeuft beliebig oft (vorher eingefuegter Satelliten-Asphalt wird ersetzt).
Luftbild: Esri, Maxar, Earthstar Geographics (nur zur Auswertung, nicht in der App). Daten: (c) OpenStreetMap contributors."""
import sys, os, json, math, time, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import cv2
from PIL import Image
from scipy import ndimage as ndi
from scipy.spatial import cKDTree, Delaunay
from echt_lib import *

Z = 17                 # Kachel-Zoom (Hockenheim: 39 Kacheln im Puffer 70 m)
ZEL = 1.5              # Rasterzelle (Einheiten, ~0,8 m wie das Luftbild)
AUSLAUF_MAX = 130.0    # so weit hinter der Fahrbahnkante hoechstens (Einheiten, ~70 m)
STREIFEN_MIN = 3.0     # Meter: schmalere Asphaltstreifen fallen weg
LOCH_MAX = 80.0        # m^2: kleinere Rasenloecher im Asphalt werden gefuellt
FLAECHE_MIN = 120.0    # m^2: kleinere Asphaltinseln fallen weg
WEG_FREI = 20.0        # Meter hinter der Kante, ab denen OSM-Wege den Auslauf begrenzen
RAND_SCHRITT = 9.0    # Einheiten zwischen Randpunkten fuer die Dreiecke
MARKE = 'satellit'     # Kennzeichen der eingefuegten Flaechen (B['quelle'])


def kacheln_holen(lat, lon, cache, puf_m=70.0):
    mpp = 156543.03 * math.cos(math.radians(float(np.mean(lat)))) / 2 ** Z
    ks = set()
    for a, b in zip(lat[::3], lon[::3]):
        x, y = kachel_xy(a, b); r = puf_m / mpp / 256
        for dx in np.linspace(-r, r, 5):
            for dy in np.linspace(-r, r, 5): ks.add((int(x + dx), int(y + dy)))
    os.makedirs(cache, exist_ok=True)
    for (x, y) in sorted(ks):
        f = os.path.join(cache, '%d_%d_%d.jpg' % (Z, x, y))
        if os.path.exists(f): continue
        url = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/%d/%d/%d' % (Z, y, x)
        req = urllib.request.Request(url, headers={'User-Agent': 'track-builder/1.0'})
        open(f, 'wb').write(urllib.request.urlopen(req, timeout=60).read()); time.sleep(0.3)
    return sorted(ks)


def teilen(a, b, c, maxl, aus):
    """Wie echt_bau.teilen: Dreieck halbieren, bis alle Kanten hoechstens maxl lang sind."""
    l = [np.hypot(*(b - a)), np.hypot(*(c - b)), np.hypot(*(a - c))]
    if max(l) <= maxl: aus.extend([a[0], a[1], b[0], b[1], c[0], c[1]]); return
    ab, bc, ca = (a + b) / 2, (b + c) / 2, (c + a) / 2
    for t in ((a, ab, ca), (ab, b, bc), (ca, bc, c), (ab, bc, ca)): teilen(*t, maxl, aus)


def kachel_xy(lat, lon):
    n = 2 ** Z
    x = (np.asarray(lon) + 180) / 360 * n
    la = np.radians(np.asarray(lat))
    y = (1 - np.log(np.tan(la) + 1 / np.cos(la)) / math.pi) / 2 * n
    return x, y


def luftbild_app(C, A, vor, zur, ks, cache, halb):
    """RGB-Raster in App-Einheiten plus Seitenabstand d (+ rechts) und Abstand zur Mittellinie."""
    xs = [k[0] for k in ks]; ys = [k[1] for k in ks]; X0, Y0 = min(xs), min(ys)
    mos = np.zeros(((max(ys) - Y0 + 1) * 256, (max(xs) - X0 + 1) * 256, 3), np.uint8); da = np.zeros(mos.shape[:2], np.uint8)
    for x, y in ks:
        im = np.asarray(Image.open(os.path.join(cache, '%d_%d_%d.jpg' % (Z, x, y))).convert('RGB'))
        sl = (slice((y - Y0) * 256, (y - Y0 + 1) * 256), slice((x - X0) * 256, (x - X0 + 1) * 256))
        mos[sl] = im; da[sl] = 1
    n = len(C); R = halb + AUSLAUF_MAX + 20
    lo = C.min(0) - R; hi = C.max(0) + R
    gx = np.arange(lo[0], hi[0], ZEL); gy = np.arange(lo[1], hi[1], ZEL)
    GX, GY = np.meshgrid(gx, gy); P = np.c_[GX.ravel(), GY.ravel()]
    f = np.arange(0, n, 0.25); i0 = np.floor(f).astype(int) % n; i1 = (i0 + 1) % n; u = (f - np.floor(f))[:, None]
    Cd = C[i0] * (1 - u) + C[i1] * u
    _, NRC = normalen(C); nrd = NRC[i0] * (1 - u) + NRC[i1] * u; nrd /= np.linalg.norm(nrd, axis=1)[:, None]
    nrq = A.nrQ[i0] * (1 - u) + A.nrQ[i1] * u; nrq /= np.linalg.norm(nrq, axis=1)[:, None]
    dd, jj = cKDTree(Cd).query(P)
    d = np.einsum('ij,ij->i', P - Cd[jj], nrd[jj])
    w = np.clip((dd - 55 * SC) / (25 * SC), 0, 1)[:, None]
    M = (A.Qd[jj] + nrq[jj] * (d / SC)[:, None]) * (1 - w) + vor(P) * w
    lat, lon = zur(M)
    kx, ky = kachel_xy(lat, lon)
    px = kx * 256 - X0 * 256; py = ky * 256 - Y0 * 256
    rgb = np.stack([ndi.map_coordinates(mos[:, :, c].astype(np.float32), [py, px], order=1, mode='nearest') for c in range(3)], 1)
    ok = ndi.map_coordinates(da, [py, px], order=0, mode='constant') > 0
    sh = (len(gy), len(gx))
    return {'rgb': rgb.reshape(sh + (3,)), 'ok': ok.reshape(sh), 'd': d.reshape(sh), 'dd': dd.reshape(sh), 'x0': gx[0], 'y0': gy[0], 'sh': sh}


def asphalt_klasse(rgb):
    sm = np.stack([ndi.uniform_filter(rgb[:, :, c], 3) for c in range(3)], 2)
    v = sm.mean(2); ch = sm.max(2) - sm.min(2); warm = sm[:, :, 0] - sm[:, :, 2]
    return (v > 72) & (v < 160) & (warm < 19) & (ch < 25)


def dreiecke_fuellen(mask, tri_flach, x0, y0, wert=1):
    """Dreiecke (x, y, ...) in ein Raster (Zellen ZEL) einzeichnen."""
    t = np.asarray(tri_flach, float).reshape(-1, 3, 2)
    P = np.round((t - [x0, y0]) / ZEL * 4).astype(np.int32)   # 2 Bit Nachkomma (shift)
    for q in P: cv2.fillPoly(mask, [q], wert, lineType=cv2.LINE_8, shift=2)


def linien_zeichnen(mask, pts, x0, y0, dicke):
    P = np.round((np.asarray(pts, float) - [x0, y0]) / ZEL * 4).astype(np.int32)
    cv2.polylines(mask, [P], False, 1, thickness=dicke, lineType=cv2.LINE_8, shift=2)


def im_poly_(Pt, poly):
    x, y = Pt[:, 0], Pt[:, 1]; ins = np.zeros(len(Pt), bool); j_ = len(poly) - 1
    for i_ in range(len(poly)):
        c = ((poly[i_, 1] > y) != (poly[j_, 1] > y)) & (x < (poly[j_, 0] - poly[i_, 0]) * (y - poly[i_, 1]) / (poly[j_, 1] - poly[i_, 1] + 1e-12) + poly[i_, 0])
        ins ^= c; j_ = i_
    return ins


def maske_bauen(j, C, el, hin, A, L, halb, NAME_):
    sh = L['sh']; x0, y0 = L['x0'], L['y0']
    asph = asphalt_klasse(L['rgb']) & L['ok']
    d = np.abs(L['d'])
    bucht = np.array(j.get('buchtPkt') or [0] * len(j['pts']), float)
    # Sperren: Mauern/Zaeune/Leitplanken, Gebaeude, Boxengasse, vorhandene OSM-Belaege
    sperre = np.zeros(sh, np.uint8)
    for M in j.get('mauern', []): linien_zeichnen(sperre, M['pts'], x0, y0, 2)
    for e in el:
        t = e.get('tags', {})
        if e['type'] != 'way' or 'building' not in t: continue
        G0 = geom(e, hin)
        if G0 is None or len(G0) < 4: continue
        U = A.abbilden(G0)
        if cKDTree(C).query(U)[0].min() > halb + AUSLAUF_MAX + 40: continue
        cv2.fillPoly(sperre, [np.round((U - [x0, y0]) / ZEL * 4).astype(np.int32)], 1, shift=2)
    # Wege (ausser der Rennstrecke selbst) mit ihrer Breite, Parkplaetze und Sportflaechen (Fahrsicherheitszentrum,
    # Kartbahn, Schleuderplatte): dort ist auch Asphalt, aber kein Auslauf. Flaechen, die die Strecke enthalten, nicht.
    # OSM-Asphaltflaechen an der Strecke (area=yes + surface=asphalt, oft als highway=service getaggt): das SIND die
    # Auslaeufe (Haarnadel, Nordkurve, ...). echt_bau.py liess sie wegen des highway-Tags aus. Sie zaehlen hier als
    # sicherer Asphalt, Wege und Sportflaechen sperren in ihnen nicht.
    kdC = cKDTree(C); s_ = STRECKEN[NAME_]
    osm_a = np.zeros(sh, np.uint8); osm_ids = []
    for e in el:
        t = e.get('tags', {})
        if e['type'] != 'way' or 'building' in t or t.get('surface') != 'asphalt': continue
        if not (t.get('area') == 'yes' or 'area:highway' in t): continue
        if t.get('highway') not in (None, 'service') or t.get('amenity') == 'parking' or 'leisure' in t: continue
        G0 = geom(e, hin)
        if G0 is None or len(G0) < 4 or np.hypot(*(G0[0] - G0[-1])) > 0.5: continue
        U = A.abbilden(G0[:-1])
        if kdC.query(U)[0].min() > halb + 45 * SC: continue
        if im_poly_(C[::4], U).mean() > 0.01: continue
        cv2.fillPoly(osm_a, [np.round((U - [x0, y0]) / ZEL * 4).astype(np.int32)], 1, shift=2); osm_ids.append(e['id'])
    osm_a = osm_a > 0
    wege = np.zeros(sh, np.uint8)
    for e in el:
        t = e.get('tags', {})
        if e['type'] != 'way' or e['id'] in osm_ids: continue
        hw = t.get('highway')
        flaeche = t.get('amenity') == 'parking' or 'leisure' in t or t.get('landuse') in ('construction', 'commercial', 'industrial') \
            or 'area:highway' in t or (bool(hw) and t.get('area') == 'yes')
        if not hw and not flaeche: continue
        if hw == 'raceway' and not flaeche:
            nm = t.get('name', '')
            neben = nm in s_.get('skip', ()) or e['id'] in s_.get('skip_ids', ()) or nm.lower().startswith(('boxen', 'pit')) \
                or t.get('service') == 'pit_lane'
            if not neben: continue
        G0 = geom(e, hin)
        if G0 is None or len(G0) < 2: continue
        U = A.abbilden(G0)
        if kdC.query(U)[0].min() > halb + AUSLAUF_MAX + 40: continue
        P = np.round((U - [x0, y0]) / ZEL * 4).astype(np.int32)
        if flaeche and len(U) > 3 and np.hypot(*(G0[0] - G0[-1])) < 0.5:
            if im_poly_(C[::4], U).mean() > 0.01: continue
            cv2.fillPoly(sperre, [P], 1, shift=2)
        elif hw:
            try: b = float(str(t.get('width', '')).split()[0])
            except (ValueError, IndexError): b = {'service': 5.0, 'track': 3.5, 'footway': 2.0, 'path': 2.0, 'cycleway': 2.5,
                                                 'steps': 2.0, 'raceway': 9.0}.get(hw, 6.0)
            cv2.polylines(wege, [P], False, 1, thickness=max(1, int(round(b * SC / ZEL))), shift=2)
    # Wege sperren erst ab 20 m hinter der Kante: naeher dran fuehren Zufahrten ueber den Auslauf selbst
    sperre[(wege > 0) & (d > halb + WEG_FREI * SC)] = 1
    gasse = np.zeros(sh, np.uint8)
    if j.get('boxDreiecke'): dreiecke_fuellen(gasse, j['boxDreiecke'], x0, y0)
    gasse = ndi.binary_dilation(gasse > 0, iterations=3)
    alt = np.zeros(sh, np.uint8)
    for B in j.get('belag', []):
        if B.get('quelle') != MARKE: dreiecke_fuellen(alt, B['tri'], x0, y0)
    alt = ndi.binary_dilation(alt > 0, iterations=1)
    # Wege/Sportflaechen sperren nicht innerhalb der OSM-Auslaeufe (Mauern und Gebaeude schon)
    mauer = np.zeros(sh, np.uint8)
    for M in j.get('mauern', []): linien_zeichnen(mauer, M['pts'], x0, y0, 2)
    sperre = np.where(osm_a & (mauer == 0), 0, sperre).astype(np.uint8)
    # Fahrbahnkante: Saatband an der Kante (Bahn selbst ist Asphalt und verbindet sonst alles miteinander)
    bahn_pad = 2.0 if NAME_ in ('sachsenring', 'meppen') else 0.5
    bahn = d < halb + bahn_pad
    frei = (asph | osm_a) & (sperre == 0) & ~gasse & ~alt & ~bahn & (d < halb + AUSLAUF_MAX)
    saat = frei & (d < halb + bahn_pad + 4.0)
    # geodaetisch wachsen: zusammenhaengende Flaechen, die das Saatband beruehren
    lab, nlab = ndi.label(frei, structure=np.ones((3, 3)))
    an = np.unique(lab[saat]); an = an[an > 0]
    m = np.isin(lab, an)
    # schmale Streifen weg (Oeffnen), dann wieder nur, was an der Kante haengt
    r = max(1, int(round(STREIFEN_MIN * SC / 2 / ZEL)))
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
    m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, k) > 0
    m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))) > 0
    m |= osm_a & ~bahn                                              # OSM-Auslauf immer (Kies wird unten abgezogen)
    m &= (sperre == 0) & ~gasse & ~alt
    # bis unter die Fahrbahnkante verlaengern, damit kein Rasenspalt bleibt (bei Sachsenring/Meppen sauber ausserhalb der Kerbs/Linie)
    if NAME_ in ('sachsenring', 'meppen'):
        m &= (d >= halb + 2.0)
    else:
        nahe = ndi.binary_dilation(m, iterations=4) & (d >= halb - 2.0) & (d < halb + 4.0) & ~gasse & ~alt & (sperre == 0)
        m |= nahe
    lab, nlab = ndi.label(m, structure=np.ones((3, 3)))
    an = np.unique(lab[m & ((d < halb + bahn_pad + 5.0) | osm_a)]); an = an[an > 0]
    m = np.isin(lab, an)
    maske_bauen.sperre = sperre; maske_bauen.osm_a = osm_a
    zm2 = (ZEL / SC) ** 2
    # kleine Loecher fuellen, kleine Inseln weg
    loch = ndi.binary_fill_holes(m) & ~m
    lab, nl = ndi.label(loch)
    if nl:
        gr = ndi.sum(np.ones_like(lab), lab, np.arange(1, nl + 1)) * zm2
        m |= np.isin(lab, np.arange(1, nl + 1)[gr < LOCH_MAX]) & ~alt & ~gasse
    lab, nl = ndi.label(m, structure=np.ones((3, 3)))
    if nl:
        gr = ndi.sum(np.ones_like(lab), lab, np.arange(1, nl + 1)) * zm2
        m = np.isin(lab, np.arange(1, nl + 1)[gr >= FLAECHE_MIN])
    return m, asph


def maske_zu_dreiecken(m, x0, y0):
    """Umriss -> Randpunkte -> Delaunay -> Dreiecke innen -> teilen (28)."""
    m8 = m.astype(np.uint8)
    cs, hier = cv2.findContours(m8, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    aus = []
    # Ausfuellraster der vereinfachten Umrisse (fuer den Innen-Test)
    pm = np.zeros(m.shape, np.uint8)
    ringe = []
    for c in cs:
        c = c[:, 0, :].astype(float)
        if len(c) < 4: continue
        s = cv2.approxPolyDP(c.astype(np.float32).reshape(-1, 1, 2), 0.9, True)[:, 0, :]
        if len(s) < 3: continue
        ringe.append(s)
    # Ausfuellen: gerade-ungerade-Regel ueber alle Ringe (Loecher sind Ringe innerhalb)
    for s in ringe:
        tmp = np.zeros(m.shape, np.uint8); cv2.fillPoly(tmp, [np.round(s * 4).astype(np.int32)], 1, shift=2); pm ^= tmp
    # Komponenten einzeln (Delaunay je Flaeche, damit keine Dreiecke zwischen Flaechen entstehen)
    lab, nl = ndi.label(pm > 0, structure=np.ones((3, 3)))
    for k in range(1, nl + 1):
        sl = ndi.find_objects(lab == k)[0]
        P = []
        for s in ringe:
            ix = np.clip(s[:, 0].astype(int), 0, m.shape[1] - 1); iy = np.clip(s[:, 1].astype(int), 0, m.shape[0] - 1)
            # Ring gehoert zur Flaeche, wenn er an ihren Bereich grenzt
            if not (sl[1].start - 2 <= ix.min() and ix.max() <= sl[1].stop + 2 and sl[0].start - 2 <= iy.min() and iy.max() <= sl[0].stop + 2): continue
            near = lab[np.clip(iy, 0, m.shape[0] - 1), np.clip(ix, 0, m.shape[1] - 1)]
            dil = ndi.binary_dilation(lab[sl] == k, iterations=2)
            jy = np.clip(iy - sl[0].start, 0, dil.shape[0] - 1); jx = np.clip(ix - sl[1].start, 0, dil.shape[1] - 1)
            if dil[jy, jx].mean() < 0.5: continue
            ss = np.vstack([s, s[:1]])
            for a, b in zip(ss[:-1], ss[1:]):
                l = np.hypot(*(b - a)) * ZEL; q = max(1, int(math.ceil(l / RAND_SCHRITT)))
                for t in np.arange(q) / q: P.append(a + (b - a) * t)
        if len(P) < 3: continue
        P = np.unique(np.round(np.array(P), 2), axis=0)
        # einige Innenpunkte (grobes Gitter), damit grosse Flaechen nicht nur aus Splittern bestehen
        gy, gx = np.mgrid[sl[0].start:sl[0].stop:int(28 / ZEL), sl[1].start:sl[1].stop:int(28 / ZEL)]
        innen = np.c_[gx.ravel(), gy.ravel()].astype(float)
        if len(innen):
            ii = (lab[gy.ravel(), gx.ravel()] == k)
            er = ndi.binary_erosion(lab == k, iterations=int(6 / ZEL))[gy.ravel(), gx.ravel()]
            innen = innen[ii & er]
            if len(innen): P = np.vstack([P, innen])
        if len(P) < 3: continue
        try: D = Delaunay(P)
        except Exception: continue
        for t in D.simplices:
            T = P[t]
            # Innen-Test: Schwerpunkt und Kantenmitten (zum Schwerpunkt geschoben) in der Flaeche
            c = T.mean(0); ok = True
            for q in [c] + [((T[a] + T[(a + 1) % 3]) / 2) * 0.8 + c * 0.2 for a in range(3)]:
                xi, yi = int(q[0]), int(q[1])
                if not (0 <= xi < m.shape[1] and 0 <= yi < m.shape[0]) or lab[yi, xi] != k: ok = False; break
            if not ok: continue
            W = T * ZEL + [x0, y0]
            if abs((W[1, 0] - W[0, 0]) * (W[2, 1] - W[0, 1]) - (W[1, 1] - W[0, 1]) * (W[2, 0] - W[0, 0])) < 0.5: continue
            teilen(W[0], W[1], W[2], 28.0, aus)
    return [round(float(v), 1) for v in aus]


def main():
    NAME, ST, OSM, CACHE = sys.argv[1:5]
    j, C = strecke_laden(ST)
    if np.hypot(*(C[-1] - C[0])) < 0.5: C = C[:-1]
    halb = j['halb']
    hin, zur = lokal(NAME)
    el = lade_osm(OSM)
    O = raceway_punkte(NAME, el, hin)
    if NAME in ('zolder', 'sachsenring') or 'versatz' in j:
        V = np.array(j['versatz']); vor = lambda U: (np.asarray(U) + V) / SC; rueck = lambda M: np.asarray(M) * SC - V
    else:
        vor, rueck, rms, _ = aehnlichkeit(C, O); print('Passung RMS %.2f m' % rms)
    A = Abbildung(C, O, vor, rueck)
    lat, lon = zur(vor(C))
    ks = kacheln_holen(lat, lon, CACHE)
    print(len(ks), 'Kacheln (Zoom %d)' % Z)
    L = luftbild_app(C, A, vor, zur, ks, CACHE, halb)
    m, asph = maske_bauen(j, C, el, hin, A, L, halb, NAME)
    print('Asphalt-Auslauf %.0f m^2' % (m.sum() * (ZEL / SC) ** 2))
    tri = maske_zu_dreiecken(m, L['x0'], L['y0'])
    print('Dreiecke', len(tri) // 6)
    if os.environ.get('MASKE'):
        np.savez_compressed(os.environ['MASKE'], m=m, asph=asph, sperre=maske_bauen.sperre, osm_a=maske_bauen.osm_a, rgb=L['rgb'].astype(np.uint8), x0=L['x0'], y0=L['y0'], zel=ZEL, d=L['d'].astype(np.float32))
    belag = [B for B in j.get('belag', []) if B.get('quelle') != MARKE]
    if tri: belag.append({'art': 'asphalt', 'quelle': MARKE, 'tri': tri})
    j['belag'] = belag
    j.setdefault('echt', {})['auslauf'] = ('v1.8.95: Asphalt-Auslaufzonen aus OSM (area=yes surface=asphalt, auch highway=service) '
                                           'und dem Luftbild (Esri World Imagery, Zoom %d, nur ausgewertet), '
                                           'an der Fahrbahnkante anschliessend, hoechstens %.0f m; OSM-Kies hat Vorrang' % (Z, AUSLAUF_MAX / SC))
    json.dump(j, open(ST, 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
    print('geschrieben', ST, os.path.getsize(ST) // 1024, 'KB')


if __name__ == '__main__':
    main()
