"""Gemeinsame Helfer fuer die echten Strecken Hockenheim und Zolder (v1.8.70).
BESTELLT: "Hockenheim und Zolder ueber openmaps so machen, dass die Strecke wie die echte aussieht (Belag, Steigung,
Schraeglage, Randstreifen, Mauern). Keine Sponsorennamen wie Santander."

Inhalt:
  - Projektion lat/lon <-> lokale Meter (x Ost, y Sued wie der Bildschirm) je Strecke (STRECKEN),
  - die Mittellinie der App (Karteneinheiten, 1 m = SC Einheiten) auf die OSM-Rennstrecke legen (Aehnlichkeit S, bei Zolder
    exakt aus dem Erzeuger, bei Hockenheim per ICP, weil die Linie aus dem 3D-Modell stammt) und die eingerastete OSM-Linie
    je Punkt der App (C_snap), damit OSM-Objekte mit Laufweg und Seitenabstand zur OSM-Mittellinie auf die App-Mittellinie
    abgebildet werden (der Passfehler von ~6 m faellt dann weg),
  - das Hoehenraster (vfGelaende in src/60d-virtuell.js rechnet dasselbe): Fahrbahn = Mittellinienhoehe plus Querneigung,
    dahinter flach, dann weich ins Gelaende (DEM). Die Szenerie wird mit genau diesem Raster auf den Boden gestellt.
Daten: (c) OpenStreetMap contributors, ODbL. Hoehen: Open Topo Data (EU-DEM 25 m, Copernicus), siehe echt_hoehen.py."""
import json, math
import numpy as np
from scipy.spatial import cKDTree

SC = 1.845   # Einheiten je Meter (wie hockenheim.json / zolder.json 'quelle')
STRECKEN = {
    'hockenheim': {'lat0': 49.329, 'lon0': 8.571,
                   'skip': ('Rallycross', 'Rico Anthes Quartermile', 'Boxengasse', 'Kleiner Kurs Kurzanbindung', 'Schikanenvariante')},
    'zolder': {'lat0': 50.9895, 'lon0': 5.2570, 'skip_ids': (179267542, 444633117, 288284741)},
    'sachsenring': {'lat0': 50.7905, 'lon0': 12.6880, 'skip': ('Boxengasse',), 'skip_ids': (34402861,)},
    'meppen': {'lat0': 52.7562, 'lon0': 7.2805, 'only_ids': (206291135,)},
    'nordschleife': {'lat0': 50.3550, 'lon0': 6.9650, 'rel_id': 38566},
}

# ---- Hoehenraster: dieselben Konstanten wie VF_GEL in src/60d-virtuell.js ----
GEL = {'d': 4.0,          # Rasterweite (Einheiten, ~2,2 m)
       'flach': 18.5,      # hinter der Fahrbahnkante (plus Boxenbucht) flach auf Kantenhoehe (10 m)
       'blend': 92.0,      # dann weicher Uebergang ins Gelaende (50 m)
       'dip': 0.3,         # Rasen unter und knapp neben der Fahrbahn so viel tiefer (damit er nie durch den Asphalt sticht)
       'dipRand': 14.0,    # bis so weit hinter der Kante (Einheiten) voll abgesenkt, dann in 8 Einheiten auf 0
       'schritt': 3}       # jeder wievielte Mittellinienpunkt fuer das Raster (Abschnitte ~8,6 Einheiten)


def lokal(name):
    s = STRECKEN[name]; lat0, lon0 = s['lat0'], s['lon0']
    KX = 111320 * math.cos(math.radians(lat0)); KY = 110574
    hin = lambda lat, lon: np.c_[(np.asarray(lon) - lon0) * KX, -(np.asarray(lat) - lat0) * KY]
    zurueck = lambda M: (lat0 - np.asarray(M)[:, 1] / KY, lon0 + np.asarray(M)[:, 0] / KX)
    return hin, zurueck


def lade_osm(pfad):
    return json.load(open(pfad, encoding='utf-8'))['elements']


def geom(e, hin):
    g = e.get('geometry')
    if not g: return None
    return hin([p['lat'] for p in g], [p['lon'] for p in g])


def raceway_punkte(name, elems, hin):
    """Dichte Punkte (1 m) der Rennstrecken-Wege (ohne Boxengasse und Nebenkurse), ungeordnet."""
    s = STRECKEN[name]; P = []
    rel_ids = None
    if s.get('rel_id'):
        rel = next((e for e in elems if e['type'] == 'relation' and e['id'] == s['rel_id']), None)
        if rel:
            rel_ids = {m['ref'] for m in rel.get('members', []) if m.get('type') == 'way'}
    for e in elems:
        t = e.get('tags', {})
        if e['type'] != 'way' or t.get('highway') != 'raceway' or 'geometry' not in e: continue
        if rel_ids is not None and e['id'] not in rel_ids: continue
        if s.get('only_ids') and e['id'] not in s['only_ids']: continue
        if t.get('name') in s.get('skip', ()) or e['id'] in s.get('skip_ids', ()): continue
        if t.get('name', '').lower().startswith(('boxen', 'pit')) or t.get('service') == 'pit_lane': continue
        G = geom(e, hin)
        for a, b in zip(G[:-1], G[1:]):
            n = max(1, int(np.hypot(*(b - a))))
            for u in np.linspace(0, 1, n, endpoint=False): P.append(a + (b - a) * u)
    return np.array(P)


def strecke_laden(pfad):
    j = json.load(open(pfad, encoding='utf-8'))
    C = np.array([p[:2] for p in j['pts']], float)
    return j, C


def normalen(C):
    """Rechts der Fahrtrichtung (Bildschirm, y nach unten): (-ty, tx)."""
    t = np.roll(C, -1, axis=0) - np.roll(C, 1, axis=0); t /= np.linalg.norm(t, axis=1)[:, None] + 1e-12
    return t, np.c_[-t[:, 1], t[:, 0]]


def aehnlichkeit(C, O, start=None):
    """S: Einheiten -> OSM-Meter (Drehung, Massstab, Verschiebung, ohne Spiegelung), ICP. start = (winkel, massstab) oder None."""
    tO = cKDTree(O)
    A = C - C.mean(0); best = None
    sub = A[::6]
    winkel = np.radians(np.arange(0, 360, 3)) if start is None else [start[0]]
    mass = (0.45, 0.5, 0.54, 0.58, 0.62) if start is None else [start[1]]
    for ang in winkel:
        R = np.array([[math.cos(ang), -math.sin(ang)], [math.sin(ang), math.cos(ang)]])
        for sc in mass:
            B = sub @ R.T * sc + O.mean(0)
            dd, _ = tO.query(B); e = np.sqrt((dd ** 2).mean())
            if best is None or e < best[0]: best = (e, R, sc, O.mean(0) - 0)
    _, R, sc, tr = best
    X = C - C.mean(0)
    for it in range(80):
        B = X @ R.T * sc + tr
        _, ix = tO.query(B); Y = O[ix]
        mx, my = X.mean(0), Y.mean(0)
        H = (X - mx).T @ (Y - my); U, S_, Vt = np.linalg.svd(H); Rr = (U @ Vt).T
        if np.linalg.det(Rr) < 0: Vt[1] *= -1; Rr = (U @ Vt).T
        sc = S_.sum() / ((X - mx) ** 2).sum(); R = Rr; tr = my - sc * mx @ R.T
    B = X @ R.T * sc + tr
    dd, _ = tO.query(B)
    cm = C.mean(0)
    vor = lambda U: (np.asarray(U) - cm) @ R.T * sc + tr
    rueck = lambda M: ((np.asarray(M) - tr) / sc) @ R + cm
    return vor, rueck, float(np.sqrt((dd ** 2).mean())), sc


class Abbildung:
    """OSM-Meter -> App-Einheiten. Nahe der Strecke ueber Laufweg/Seitenabstand zur OSM-Mittellinie, weit weg ueber S^-1."""
    def __init__(self, C, O, vor, rueck):
        self.C = C; self.n = len(C); self.vor = vor; self.rueck = rueck
        # eingerastete OSM-Linie je App-Punkt (glatt: Mittel ueber Nachbarn)
        SC_ = vor(C); _, ix = cKDTree(O).query(SC_)
        Q = O[ix]
        k = 5; Qs = np.zeros_like(Q)
        for j in range(-k, k + 1): Qs += np.roll(Q, j, axis=0)
        self.Q = Qs / (2 * k + 1)
        # dicht (1/4 Punkt) fuer die Naechste-Punkt-Suche
        self.f = np.arange(0, self.n, 0.25)
        i0 = np.floor(self.f).astype(int) % self.n; i1 = (i0 + 1) % self.n; u = (self.f - np.floor(self.f))[:, None]
        self.Qd = self.Q[i0] * (1 - u) + self.Q[i1] * u
        self.kd = cKDTree(self.Qd)
        _, self.nrQ = normalen(self.Q)
        _, self.nrC = normalen(C)

    def punkt_c(self, fi):
        i0 = int(math.floor(fi)) % self.n; i1 = (i0 + 1) % self.n; u = fi - math.floor(fi)
        p = self.C[i0] * (1 - u) + self.C[i1] * u
        nr = self.nrC[i0] * (1 - u) + self.nrC[i1] * u; nr /= np.linalg.norm(nr) + 1e-12
        return p, nr

    def abbilden(self, M, nah=55.0, weit=80.0):
        M = np.atleast_2d(np.asarray(M, float)); out = np.zeros_like(M)
        dd, j = self.kd.query(M)
        fern = self.rueck(M)
        for k in range(len(M)):
            fi = self.f[j[k]]; i0 = int(fi) % self.n
            nr = self.nrQ[i0]; d = float((M[k] - self.Qd[j[k]]) @ nr)   # Meter, + = rechts
            p, nrc = self.punkt_c(fi)
            q = p + nrc * d * SC
            w = min(1.0, max(0.0, (dd[k] - nah) / (weit - nah)))
            out[k] = q * (1 - w) + fern[k] * w
        return out

    def osm_von_c(self, fi):
        """OSM-Meter des App-Punkts fi (eingerastet)."""
        i0 = int(math.floor(fi)) % self.n; i1 = (i0 + 1) % self.n; u = fi - math.floor(fi)
        return self.Q[i0] * (1 - u) + self.Q[i1] * u


def glatt_rund(x, sigma):
    from scipy import ndimage as ndi
    return ndi.gaussian_filter1d(np.asarray(x, float), sigma, mode='wrap')


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def gelaende_raster(C, z, quer, halb, bucht, seite, dem, flaechen_bbox=None, gel_d=None):
    """Hoehenraster wie vfGelaendeBauen (JS): Rueckgabe dict(x0, y0, d, nx, ny, h (Hoehe), g (Rasen = h - Absenkung)).
    C: Mittellinie (Einheiten, offen), z: Hoehe je Punkt, quer: tan(Querneigung) je Punkt (+ = rechts hoeher),
    halb: halbe Breite, bucht: Buchttiefe je Punkt (Einheiten, auf der Boxenseite), seite: Boxenseite (+1 rechts / -1 links
    im Sinne von 'rechts der Fahrtrichtung'), dem: dict(x0, y0, d, nx, ny, h) grobes Gelaende (Einheiten)."""
    G = GEL; d = float(gel_d) if gel_d and gel_d > 0 else G['d']
    R = halb + G['flach'] + G['blend'] + float(np.max(bucht))
    lo = C.min(0) - R - 40; hi = C.max(0) + R + 40
    if flaechen_bbox is not None: lo = np.minimum(lo, flaechen_bbox[0]); hi = np.maximum(hi, flaechen_bbox[1])
    x0, y0 = math.floor(lo[0] / d) * d, math.floor(lo[1] / d) * d
    nx = int(math.ceil((hi[0] - x0) / d)) + 1; ny = int(math.ceil((hi[1] - y0) / d)) + 1
    gx = x0 + np.arange(nx) * d; gy = y0 + np.arange(ny) * d
    X, Y = np.meshgrid(gx, gy)
    # Gelaende (bilinear im groben DEM)
    D = dem_bilinear(dem, X, Y)
    best = np.full(X.shape, 1e9); zt = np.zeros(X.shape); qv = np.zeros(X.shape); qn = np.zeros(X.shape); bb = np.zeros(X.shape)
    n = len(C); st = G['schritt']
    idx = list(range(0, n, st))
    if idx[-1] != 0: idx.append(0)   # Kreis schliessen
    for a, b in zip(idx[:-1], idx[1:]):
        A = C[a]; B = C[b]; e = B - A; l = float(np.hypot(*e)) or 1.0; e = e / l
        r = halb + G['flach'] + G['blend'] + max(bucht[a], bucht[b])
        ix0 = max(0, int((min(A[0], B[0]) - r - x0) / d)); ix1 = min(nx - 1, int((max(A[0], B[0]) + r - x0) / d) + 1)
        iy0 = max(0, int((min(A[1], B[1]) - r - y0) / d)); iy1 = min(ny - 1, int((max(A[1], B[1]) + r - y0) / d) + 1)
        if ix1 < ix0 or iy1 < iy0: continue
        sl = (slice(iy0, iy1 + 1), slice(ix0, ix1 + 1))
        sx = X[sl] - A[0]; sy = Y[sl] - A[1]
        t = np.clip((sx * e[0] + sy * e[1]) / l, 0, 1)
        dist = np.hypot(sx - t * l * e[0], sy - t * l * e[1])
        q = sx * -e[1] + sy * e[0]          # + = rechts der Fahrtrichtung (y nach unten)
        m = dist < best[sl]
        if not m.any(): continue
        best[sl][m] = dist[m]
        zt[sl][m] = (z[a] + (z[b] - z[a]) * t)[m]
        qn[sl][m] = (quer[a] + (quer[b] - quer[a]) * t)[m]
        bb[sl][m] = (bucht[a] + (bucht[b] - bucht[a]) * t)[m]
        qv[sl][m] = np.where(q >= 0, dist, -dist)[m]
    return raster_aus(X, Y, D, best, zt, qv, qn, bb, halb, seite, x0, y0, d, nx, ny)


def raster_aus(X, Y, D, best, zt, qv, qn, bb, halb, seite, x0, y0, d, nx, ny):
    G = GEL
    aq = np.abs(qv)
    # Breite dieser Seite: auf der Boxenseite plus Bucht
    kante = halb + np.where(np.sign(qv) == seite, bb, 0.0)
    qc = np.clip(qv, -halb, halb)
    Ht = zt + qc * qn
    w = smooth(kante + G['flach'], kante + G['flach'] + G['blend'], aq)
    w = np.where(best > 1e8, 1.0, w)
    H = Ht * (1 - w) + D * w
    dip = G['dip'] * (1 - smooth(kante + G['dipRand'], kante + G['dipRand'] + 8.0, aq))
    dip = np.where(best > 1e8, 0.0, dip)
    return {'x0': x0, 'y0': y0, 'd': d, 'nx': nx, 'ny': ny, 'h': H, 'g': H - dip}


def dem_bilinear(dem, X, Y):
    fx = np.clip((X - dem['x0']) / dem['d'], 0, dem['nx'] - 1.0001); fy = np.clip((Y - dem['y0']) / dem['d'], 0, dem['ny'] - 1.0001)
    ix = np.floor(fx).astype(int); iy = np.floor(fy).astype(int); ux = fx - ix; uy = fy - iy
    H = np.asarray(dem['h'], float).reshape(dem['ny'], dem['nx'])
    return (H[iy, ix] * (1 - ux) * (1 - uy) + H[iy, ix + 1] * ux * (1 - uy) + H[iy + 1, ix] * (1 - ux) * uy + H[iy + 1, ix + 1] * ux * uy)


def raster_wert(R, x, y, feld='g'):
    """Bilinear im fertigen Raster (wie vfGelH in JS)."""
    fx = np.clip((np.asarray(x) - R['x0']) / R['d'], 0, R['nx'] - 1.0001); fy = np.clip((np.asarray(y) - R['y0']) / R['d'], 0, R['ny'] - 1.0001)
    ix = np.floor(fx).astype(int); iy = np.floor(fy).astype(int); ux = fx - ix; uy = fy - iy
    H = R[feld]
    return (H[iy, ix] * (1 - ux) * (1 - uy) + H[iy, ix + 1] * ux * (1 - uy) + H[iy + 1, ix] * (1 - ux) * uy + H[iy + 1, ix + 1] * ux * uy)


def gel_aus_strecke(pfad):
    """Feines Hoehenraster einer echten Strecke (hockenheim.json / zolder.json mit echt-Daten), wie vfGelaendeBauen in der App.
    Rueckgabe wie gelaende_raster plus 'dem' (grob). Werte mit gel_wert(R, x, y, 'g')."""
    j = json.load(open(pfad, encoding='utf-8'))
    P = np.array([p[:2] for p in j['pts']], float); z = np.array([p[3] for p in j['pts']], float)
    q = np.array(j['quer'], float); b = np.array(j.get('buchtPkt') or [0] * len(P), float)
    n = len(P)
    if np.hypot(*(P[-1] - P[0])) < 0.5: n -= 1
    g = j['gelaende']; dem = {'x0': g['x0'], 'y0': g['y0'], 'd': g['d'], 'nx': g['nx'], 'ny': g['ny'], 'h': np.array(g['h'], float)}
    seite = 1 if (j.get('boxSeite') or -1) < 0 else -1
    gel_d = (j.get('echt') or {}).get('gelD')
    R = gelaende_raster(P[:n], z[:n], q[:n], j['halb'], b[:n], seite, dem, gel_d=gel_d)
    R['dem'] = dem
    return R


def gel_wert(R, x, y, feld='g'):
    """Wie vfGelWert: bilinear im feinen Raster, ausserhalb das grobe Gelaende."""
    x = np.asarray(x, float); y = np.asarray(y, float)
    fx = (x - R['x0']) / R['d']; fy = (y - R['y0']) / R['d']
    innen = (fx >= 0) & (fy >= 0) & (fx < R['nx'] - 1) & (fy < R['ny'] - 1)
    w = np.where(innen, raster_wert(R, x, y, feld), dem_bilinear(R['dem'], x, y))
    return w

