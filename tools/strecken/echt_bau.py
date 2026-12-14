"""Echte Strecke (v1.8.70): Hoehe, Querneigung, Belag, Mauern (und bei Zolder Randsteine) in img/strecken/<name>.json.
BESTELLT: "Hockenheim und Zolder ueber openmaps so machen, dass die Strecke wie die echte aussieht (Belag, Steigung,
Schraeglage, Randstreifen, Mauern). Keine Sponsorennamen wie Santander."
Aufruf: python echt_bau.py <name> <strecke.json> <osm.json> <hoehen.json>   (schreibt <strecke.json> neu; laeuft beliebig oft)
Felder:
  pts[i][3]  Hoehe der Mittellinie (Einheiten, 1 m = SC); aus echt_hoehen.py, robust geglaettet (Ausreisser nach oben = Baeume,
             Gebaeude im Oberflaechenmodell)
  quer[i]    tan(Querneigung), + = rechts der Fahrtrichtung hoeher. OSM kennt keine Querneigung: GESCHAETZT aus der Kruemmung
             (schnelle Kurven bis 3 Grad zur Kurveninnenseite, enge 1,5 Grad, Geraden eben)
  gelaende   grobes Gelaende (Einheiten), Raster x0 y0 d nx ny h; die App rechnet daraus mit der Mittellinie das feine Raster
             (vfGelaendeBauen, gleiche Rechnung wie echt_lib.gelaende_raster)
  belag      [{art: 'kies'|'asphalt'|'beton', tri: [x, y, ...]}] Auslaufzonen aus OSM (surface=*, natural=sand/shingle)
  mauern     [{art: 'beton'|'leitplanke'|'reifen'|'zaun'|'zaunNiedrig', pts}] aus OSM barrier=* (Hockenheim) bzw. GESCHAETZT
             (Zolder: OSM hat dort keine Barrieren): Leitplanken hinter Kiesbett/Rasen, Reifenstapel aussen in engen Kurven
  markierungen (nur Zolder neu): Randsteine an den echten Kurven (OSM-Wege mit ref T1..T15): innen am Scheitel, aussen am Ausgang
  echt       Herkunft je Teil (echt/geschaetzt) fuer den Selbsttest und die Doku"""
import sys, os, json, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from scipy import ndimage as ndi
from echt_lib import *

NAME, ST, OSM, HO = sys.argv[1:5]
j, C = strecke_laden(ST)
offen = np.hypot(*(C[-1] - C[0])) < 0.5
if offen: C = C[:-1]
n = len(C); halb = j['halb']
hin, zur = lokal(NAME)
el = lade_osm(OSM)
O = raceway_punkte(NAME, el, hin)
if NAME in ('zolder', 'sachsenring') or 'versatz' in j:
    V = np.array(j['versatz']); vor = lambda U: (np.asarray(U) + V) / SC; rueck = lambda M: np.asarray(M) * SC - V
else:
    vor, rueck, rms, _ = aehnlichkeit(C, O); print('Passung RMS %.2f m' % rms)
A = Abbildung(C, O, vor, rueck)
T_, NR = normalen(C)                      # NR: rechts der Fahrtrichtung
kd = cKDTree(C)
bucht = np.array(j.get('buchtPkt') or [0] * len(j['pts']), float)[:n]
# Boxenseite in 'rechts der Fahrtrichtung'-Sinn (+1 rechts, -1 links): boxSeite -1 der App = rechts, +1 = links.
seite = 1 if (j.get('boxSeite') or -1) < 0 else -1

# ---- 1. Hoehe ----
H = json.load(open(HO))
L = np.array(H['linie'], float); li = L[:, 0].astype(int); lh = L[:, 1]
if H['datensatz'] == 'eudem25m':
    lh = ndi.percentile_filter(lh, 25, size=9, mode='wrap')     # Kronen/Daecher nach oben raus
lh = ndi.gaussian_filter1d(lh, 3.3, mode='wrap')                 # ~50 m
# auf alle Punkte (periodisch)
xs = np.r_[li, li[0] + n]; ys = np.r_[lh, lh[0]]
z_m = np.interp(np.arange(n), xs, ys)
R = H['raster']; G = np.array(R['h'], float).reshape(R['ny'], R['nx'])
GX, GY = np.meshgrid(R['x0'] + np.arange(R['nx']) * R['d'], R['y0'] + np.arange(R['ny']) * R['d'])
dd, ii = kd.query(np.c_[GX.ravel(), GY.ravel()]); dd = dd.reshape(G.shape) / SC; zt = z_m[ii].reshape(G.shape)
if H['datensatz'] == 'eudem25m':
    # Oberflaechenmodell: Wald und Gebaeude stehen als Buckel im Gelaende. Nahe der Strecke auf eine plausible Abweichung von der
    # Streckenhoehe begrenzen (3 m an der Strecke, +6 cm je Meter weiter weg), dann leicht glaetten.
    lim = 3.0 + 0.06 * np.maximum(0, dd - 40)
    G = zt + np.clip(G - zt, -lim, lim)
    G = ndi.gaussian_filter(G, 1.0, mode='nearest')
basis = min(z_m.min(), G.min())
z_u = (z_m - basis) * SC; G_u = (G - basis) * SC
print('Hoehe Mittellinie %.1f .. %.1f m (Spanne %.1f m), Gelaende %.1f .. %.1f m' % (z_m.min(), z_m.max(), z_m.max() - z_m.min(), G.min(), G.max()))
steig = np.diff(np.r_[z_u, z_u[0]]) / np.hypot(*np.diff(np.vstack([C, C[:1]]), axis=0).T)
print('Steigung max %.1f %%' % (100 * np.abs(steig).max()))

# ---- 2. Querneigung (geschaetzt) ----
th = np.unwrap(np.arctan2(T_[:, 1], T_[:, 0]))
ds = np.hypot(*np.diff(np.vstack([C, C[:1]]), axis=0).T) / SC
kap = ndi.gaussian_filter1d(np.gradient(th) / ds, 6.0, mode='wrap')   # 1/m, > 0 = Rechtskurve (y nach unten)
ak = np.abs(kap)
grad = 3.0 * smooth(1 / 450.0, 1 / 160.0, ak) * (1 - 0.5 * smooth(1 / 90.0, 1 / 40.0, ak))
grad = np.where(ak > 1 / 160.0, np.maximum(grad, 1.5), grad)
# zur Kurveninnenseite geneigt: Rechtskurve -> links hoeher -> rechts tiefer -> quer < 0
quer = ndi.gaussian_filter1d(-np.sign(kap) * np.tan(np.radians(grad)), 5.0, mode='wrap')
# Optionale Steilkurven-Ueberhoehung (z. B. Karussell / Mini-Karussell auf der Nordschleife: [i0, i1, grad_deg])
for b_spec in j.get('bankSonder') or []:
    bi0, bi1, b_deg = int(b_spec[0]), int(b_spec[1]), float(b_spec[2])
    span = (bi1 - bi0) % n
    if span < 6: continue
    t_tan = math.tan(math.radians(b_deg))
    for k_ in range(span + 1):
        idx_ = (bi0 + k_) % n
        u_ = k_ / float(span)
        env = smooth(0.0, 0.22, u_) * (1.0 - smooth(0.78, 1.0, u_))
        quer[idx_] = quer[idx_] * (1.0 - env) + t_tan * env
print('Querneigung max %.2f Grad' % np.degrees(np.arctan(np.abs(quer).max())))


# ---- Hilfen: Polygone ----
def dp_vereinfachen(P, tol):
    if len(P) < 4: return P
    keep = np.zeros(len(P), bool); keep[0] = keep[-1] = True; st = [(0, len(P) - 1)]
    while st:
        a, b = st.pop(); seg = P[b] - P[a]; l = np.hypot(*seg)
        if b - a < 2: continue
        if l < 1e-9: d = np.hypot(*(P[a + 1:b] - P[a]).T)
        else: d = np.abs((P[a + 1:b, 0] - P[a, 0]) * seg[1] - (P[a + 1:b, 1] - P[a, 1]) * seg[0]) / l
        k = int(np.argmax(d))
        if d[k] > tol: keep[a + 1 + k] = True; st += [(a, a + 1 + k), (a + 1 + k, b)]
    return P[keep]


def ohren(P):
    """Ohrenschnitt (vektorisiert); P (n,2) ohne Wiederholung des ersten Punkts. Liefert Dreiecke als Indextripel."""
    nP = len(P); idx = list(range(nP))
    if 0.5 * np.sum(P[:, 0] * np.roll(P[:, 1], -1) - np.roll(P[:, 0], -1) * P[:, 1]) < 0: idx.reverse()
    tri = []; schutz = 0
    kr = lambda a, b, c: (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    while len(idx) > 3 and schutz < 6 * nP:
        schutz += 1; gef = False; m = len(idx)
        Q = P[idx]
        for k in range(m):
            a, b, c = Q[k - 1], Q[k], Q[(k + 1) % m]
            if kr(a, b, c) <= 1e-9: continue
            R_ = np.delete(Q, [(k - 1) % m, k, (k + 1) % m], axis=0)
            if len(R_):
                d1 = (b[0] - a[0]) * (R_[:, 1] - a[1]) - (b[1] - a[1]) * (R_[:, 0] - a[0])
                d2 = (c[0] - b[0]) * (R_[:, 1] - b[1]) - (c[1] - b[1]) * (R_[:, 0] - b[0])
                d3 = (a[0] - c[0]) * (R_[:, 1] - c[1]) - (a[1] - c[1]) * (R_[:, 0] - c[0])
                if np.any((d1 >= 0) & (d2 >= 0) & (d3 >= 0)): continue
            tri.append((idx[k - 1], idx[k], idx[(k + 1) % m])); idx.pop(k); gef = True; break
        if not gef: break
    if len(idx) == 3: tri.append(tuple(idx))
    return tri


def teilen(a, b, c, maxl, aus):
    l = [np.hypot(*(b - a)), np.hypot(*(c - b)), np.hypot(*(a - c))]
    if max(l) <= maxl: aus.extend([a[0], a[1], b[0], b[1], c[0], c[1]]); return
    ab, bc, ca = (a + b) / 2, (b + c) / 2, (c + a) / 2
    for t in ((a, ab, ca), (ab, b, bc), (ca, bc, c), (ab, bc, ca)): teilen(*t, maxl, aus)


def im_poly(Pt, poly):
    x, y = Pt[:, 0], Pt[:, 1]; ins = np.zeros(len(Pt), bool); j_ = len(poly) - 1
    for i_ in range(len(poly)):
        c = ((poly[i_, 1] > y) != (poly[j_, 1] > y)) & (x < (poly[j_, 0] - poly[i_, 0]) * (y - poly[i_, 1]) / (poly[j_, 1] - poly[i_, 1] + 1e-12) + poly[i_, 0])
        ins ^= c; j_ = i_
    return ins


# ---- 3. Belag aus OSM ----
def belag_art(t):
    if t.get('highway') or 'building' in t or t.get('amenity') == 'parking': return None
    if t.get('leisure') or (t.get('sport') and t.get('sport') != 'motor'): return None   # BMX-, Sportplaetze sind keine Auslaufzonen
    s = t.get('surface', ''); nt = t.get('natural', '')
    if s in ('sand', 'gravel', 'fine_gravel', 'pebblestone') or nt in ('sand', 'shingle'): return 'kies'
    if s in ('asphalt',): return 'asphalt'
    if s in ('concrete', 'paved', 'paving_stones', 'concrete:plates'): return 'beton'
    return None


def poly_triangulieren(U, maxl=28.0):
    """Trianguliert ein Polygon (n,2) ohne duenne Splitter (Delaunay mit Randunterteilung + Innenraster)."""
    from scipy.spatial import Delaunay
    pts = []
    UU = np.vstack([U, U[:1]])
    for a, b in zip(UU[:-1], UU[1:]):
        l = float(np.hypot(*(b - a)))
        q = max(1, int(math.ceil(l / (maxl * 0.85))))
        for k in range(q):
            pts.append(a + (b - a) * (k / q))
    P = np.array(pts, float)
    lo, hi = U.min(0), U.max(0)
    gx = np.arange(lo[0] + maxl * 0.6, hi[0], maxl * 0.85)
    gy = np.arange(lo[1] + maxl * 0.6, hi[1], maxl * 0.85)
    if len(gx) and len(gy):
        GX, GY = np.meshgrid(gx, gy)
        G = np.c_[GX.ravel(), GY.ravel()]
        inn = G[im_poly(G, U)]
        if len(inn):
            # nicht zu dicht an den Randpunkten
            if cKDTree(P).query(inn)[0].size:
                inn = inn[cKDTree(P).query(inn)[0] > maxl * 0.25]
            if len(inn):
                P = np.vstack([P, inn])
    P = np.unique(np.round(P, 2), axis=0)
    if len(P) < 3:
        return []
    try:
        D = Delaunay(P)
    except Exception:
        aus = []
        for (a, b, c) in ohren(U):
            teilen(U[a], U[b], U[c], maxl, aus)
        return aus
    aus = []
    for t in D.simplices:
        T = P[t]
        c = T.mean(0)
        probes = np.array([c] + [((T[a] + T[(a + 1) % 3]) * 0.5) * 0.85 + c * 0.15 for a in range(3)])
        if not im_poly(probes, U).all():
            continue
        if abs((T[1, 0] - T[0, 0]) * (T[2, 1] - T[0, 1]) - (T[1, 1] - T[0, 1]) * (T[2, 0] - T[0, 0])) < 0.5:
            continue
        teilen(T[0], T[1], T[2], maxl * 1.35, aus)
    return aus


belag = {'kies': [], 'asphalt': [], 'beton': []}; zahl_b = {'kies': 0, 'asphalt': 0, 'beton': 0}
for e in el:
    t = e.get('tags', {}); art = belag_art(t)
    if not art or e['type'] != 'way': continue
    G0 = geom(e, hin)
    if G0 is None or len(G0) < 4 or np.hypot(*(G0[0] - G0[-1])) > 0.5: continue
    U = A.abbilden(G0[:-1])
    d0, _ = kd.query(U)
    if d0.min() > halb + 45 * SC: continue                          # nur Auslaufzonen nahe der Strecke
    if im_poly(C[::4], U).mean() > 0.03: continue                   # Flaechen, die die Strecke selbst enthalten (Gelaende), nicht
    U = dp_vereinfachen(np.vstack([U, U[:1]]), (0.7 if NAME in ('sachsenring', 'meppen', 'nordschleife') else 0.4) * SC)[:-1]
    if len(U) < 3: continue
    if NAME in ('sachsenring', 'meppen', 'nordschleife'):
        aus = poly_triangulieren(U, 36.0 if NAME == 'nordschleife' else 30.0)
    else:
        tri = ohren(U); aus = []
        for (a, b, c) in tri: teilen(U[a], U[b], U[c], 28.0, aus)
    belag[art].extend([round(float(v), 1) for v in aus]); zahl_b[art] += 1
print('Belag (Flaechen):', zahl_b, 'Dreiecke:', {k: len(v) // 6 for k, v in belag.items()})

# ---- 4. Mauern ----
mauern = []


def zug_teilen(U, ok):
    """Linienzug an ungueltigen Punkten auftrennen."""
    teile = []; cur = []
    for p, g in zip(U, ok):
        if g: cur.append(p)
        else:
            if len(cur) > 1: teile.append(np.array(cur))
            cur = []
    if len(cur) > 1: teile.append(np.array(cur))
    return teile


def dicht(U, schritt):
    out = [U[0]]
    for a, b in zip(U[:-1], U[1:]):
        k = max(1, int(np.hypot(*(b - a)) / schritt))
        for u in np.linspace(0, 1, k + 1)[1:]: out.append(a + (b - a) * u)
    return np.array(out)


steg = np.array(j['steg']['pts']) if j.get('steg') else np.zeros((0, 2))
kd_steg = cKDTree(steg) if len(steg) else None
gasse = np.array(j.get('boxDreiecke') or [], float).reshape(-1, 6)


def in_gasse(P):
    if not len(gasse): return np.zeros(len(P), bool)
    r = np.zeros(len(P), bool)
    for t in gasse:
        a, b, c = t[0:2], t[2:4], t[4:6]
        d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(d) < 1e-9: continue
        l1 = ((b[1] - c[1]) * (P[:, 0] - c[0]) + (c[0] - b[0]) * (P[:, 1] - c[1])) / d
        l2 = ((c[1] - a[1]) * (P[:, 0] - c[0]) + (a[0] - c[0]) * (P[:, 1] - c[1])) / d
        r |= (l1 >= -0.05) & (l2 >= -0.05) & (l1 + l2 <= 1.05)
    return r


def mauer_dazu(art, U, weit=None):
    U = dicht(U, 3.0)
    d0, i0 = kd.query(U)
    lat = np.einsum('ij,ij->i', U - C[i0], NR[i0])
    b_eff = np.where(np.sign(lat) == seite, bucht[i0], 0.0)
    ok = d0 > halb + b_eff * 1.0 + 2.2                              # nicht auf Fahrbahn oder Bucht
    if weit: ok &= d0 < weit                                        # Reste weit im Innenfeld (alte Streckenfuehrung) weglassen
    if kd_steg is not None: ok &= kd_steg.query(U)[0] > 4.0         # die Boxenmauer (steg) steht schon
    ok &= ~in_gasse(U)
    for T in zug_teilen(U, ok):
        T = dp_vereinfachen(T, 0.15 * SC)
        if np.hypot(*np.diff(T, axis=0).T).sum() > 4: mauern.append({'art': art, 'pts': [[round(float(x), 2), round(float(y), 2)] for x, y in T]})


herkunft_mauern = 'OSM barrier=*'
if NAME in ('hockenheim', 'sachsenring', 'meppen', 'nordschleife'):
    for e in el:
        t = e.get('tags', {}); b = t.get('barrier')
        if e['type'] != 'way' or b not in ('wall', 'guard_rail', 'fence', 'jersey_barrier', 'retaining_wall', 'tyres'): continue
        G0 = geom(e, hin)
        if G0 is None or len(G0) < 2: continue
        U = A.abbilden(G0); d0, _ = kd.query(U)
        if d0.min() > 70 * SC: continue
        nah = d0.min() < 40 * SC
        art = {'wall': 'beton', 'retaining_wall': 'beton', 'jersey_barrier': 'beton', 'guard_rail': 'leitplanke', 'tyres': 'reifen'}.get(b)
        if b == 'fence': art = 'zaun' if nah else 'zaunNiedrig'
        mauer_dazu(art, U, (70 if art == 'zaunNiedrig' else 45) * SC)
if NAME != 'hockenheim':
    if NAME in ('sachsenring', 'meppen', 'nordschleife'):
        herkunft_mauern = 'OSM barrier=* ergaenzt um Leitplanken hinter Kiesbett/Rasen und Reifenstapel aussen in engen Kurven'
    else:
        herkunft_mauern = 'geschaetzt (OSM hat in Zolder keine Barrieren): Leitplanken hinter Kiesbett/Rasen, Reifenstapel aussen in engen Kurven'
    # Bestehende OSM-Mauern merken, damit geschaetzte Leitplanken dort nicht doppelt stehen
    vorhanden_pts = [p for m in mauern for p in m['pts']]
    kd_vorh = cKDTree(np.array(vorhanden_pts)) if vorhanden_pts else None
    vorh_seite = np.zeros((n, 2), bool)
    if NAME == 'nordschleife':
        for m in mauern:
            if m['art'] not in ('leitplanke', 'beton'): continue
            mp = np.array(m['pts'], float)
            if len(mp) < 2: continue
            mp = dicht(mp, 5.0)
            dm_, im_ = kd.query(mp)
            sm_ = np.sign(np.einsum('ij,ij->i', mp - C[im_], NR[im_]))
            for i_, s_, d_ in zip(im_, sm_, dm_):
                if d_ < 28.0 * SC:
                    vorh_seite[i_, 0 if s_ > 0 else 1] = True
        for k_ in (0, 1):
            vorh_seite[:, k_] = ndi.maximum_filter1d(vorh_seite[:, k_], 5, mode='wrap')
    # Kiesbetten je Punkt und Seite: wie weit reicht Kies hinaus (Einheiten)
    kt = np.array(belag['kies'], float).reshape(-1, 2)
    kies_weit = np.zeros((n, 2))
    if len(kt):
        dk, ik = kd.query(kt)
        sgn = np.sign(np.einsum('ij,ij->i', kt - C[ik], NR[ik]))
        for p_, i_, s_, d_ in zip(kt, ik, sgn, dk):
            k = 0 if s_ > 0 else 1; kies_weit[i_, k] = max(kies_weit[i_, k], d_)
        for k in (0, 1): kies_weit[:, k] = ndi.maximum_filter1d(kies_weit[:, k], 9, mode='wrap')
    for k, sg in ((0, 1), (1, -1)):
        innen = np.sign(kap) == sg      # Kurve zu dieser Seite (kap > 0 = Rechtskurve = rechts innen)
        if NAME == 'nordschleife':
            ab = np.where(innen, 4.5, 6.5) * SC + np.where(ak > 1 / 260.0, np.where(innen, 0.0, 3.8) * SC, 0)
        else:
            ab = np.where(innen, 6.0, 9.0) * SC + np.where(ak > 1 / 300.0, np.where(innen, 0.0, 5.0) * SC, 0)
        ab = np.maximum(ab, np.where(kies_weit[:, k] > 0, kies_weit[:, k] - halb + 2.0 * SC, 0))
        ab = ndi.gaussian_filter1d(ndi.maximum_filter1d(ab, 15, mode='wrap'), 6, mode='wrap') + halb
        if sg == seite: ab = ab + bucht * 1.0
        Pw = C + NR * sg * ab[:, None]
        dmin, _ = kd.query(Pw)
        ok = dmin > ab * 0.93
        if sg == seite: ok &= bucht < 0.5                              # an der Boxengasse stehen Boxenmauer und Gebaeude
        ok &= ~in_gasse(Pw)
        if kd_vorh is not None: ok &= kd_vorh.query(Pw)[0] > (8.0 if NAME == 'nordschleife' else 4.5) * SC
        if NAME == 'nordschleife': ok &= ~vorh_seite[:, k]
        # in Laeufe zerlegen (Kreis beachten: am Ende anfangen, wo ok False ist)
        start = int(np.argmin(ok)) if not ok.all() else 0
        reihen = []; cur = []
        for m in range(n + 1):
            i_ = (start + m) % n
            if ok[i_] and m < n: cur.append(i_)
            else:
                if len(cur) > 4: reihen.append(cur)
                cur = []
        for r_ in reihen:
            if NAME == 'nordschleife':
                T_m = dp_vereinfachen(Pw[r_], 0.45 * SC)
                mauern.append({'art': 'leitplanke', 'pts': [[round(float(x), 1), round(float(y), 1)] for x, y in T_m]})
            else:
                r2 = r_[::2] + ([r_[-1]] if (len(r_) - 1) % 2 else [])
                mauern.append({'art': 'leitplanke', 'pts': [[round(float(x), 2), round(float(y), 2)] for x, y in Pw[r2]]})
            # Reifenstapel vor der Leitplanke aussen in engen Kurven
            eng = [i_ for i_ in r_ if ak[i_] > 1 / 110.0 and np.sign(kap[i_]) == -sg]
            if len(eng) > 6:
                Pr = C + NR * sg * (ab[:, None] - 1.4)
                laeufe = np.split(np.array(eng), np.where(np.abs(np.diff(eng)) > 2)[0] + 1)
                for lf in laeufe:
                    if len(lf) > 6:
                        if NAME == 'nordschleife':
                            T_r = dp_vereinfachen(Pr[lf], 0.45 * SC)
                            mauern.append({'art': 'reifen', 'pts': [[round(float(x), 1), round(float(y), 1)] for x, y in T_r]})
                        else:
                            mauern.append({'art': 'reifen', 'pts': [[round(float(x), 2), round(float(y), 2)] for x, y in Pr[lf[::2]]]})
print('Mauern:', len(mauern), {a: sum(1 for m in mauern if m['art'] == a) for a in set(m['art'] for m in mauern)},
      'Laenge %.0f m' % (sum(np.hypot(*np.diff(np.array(m['pts']), axis=0).T).sum() for m in mauern) / SC))

# ---- 5. Randsteine Zolder an den echten Kurven (OSM ref T1..T15) ----
herkunft_kerbs = 'unveraendert'
if NAME == 'zolder':
    herkunft_kerbs = 'Kurven aus OSM (highway=raceway mit ref T1..T15), Lage innen am Scheitel / aussen am Ausgang geschaetzt'
    kurven = []
    for e in el:
        t = e.get('tags', {})
        if e['type'] == 'way' and t.get('highway') == 'raceway' and str(t.get('ref', '')).startswith('T'):
            G0 = geom(e, hin); _, jj = A.kd.query(G0)
            fi = A.f[jj]
            a0, a1 = fi[0], fi[-1]
            if (a1 - a0) % n > n / 2: a0, a1 = a1, a0
            kurven.append((t['ref'], int(a0), int(a1)))
    kurven.sort(key=lambda k: k[1])
    mk = []

    def boxseite(k): return bucht[k % n] > 0.3
    for ref, a0, a1 in kurven:
        Lk = (a1 - a0) % n
        if Lk < 4: continue
        rng = [(a0 + m) % n for m in range(Lk + 1)]
        s_kap = np.sign(np.sum(kap[rng]))
        innen = 1 if s_kap > 0 else -1          # Rechtskurve: innen rechts
        for sg, u0, u1, extra in ((innen, 0.3, 0.75, 0), (-innen, 0.65, 1.0, int(10 * SC / 2.857))):
            ks = [(a0 + int(Lk * u0) + m) % n for m in range(int(Lk * (u1 - u0)) + extra + 1)]
            ks = [k for k in ks if not (sg == seite and boxseite(k))][::2]
            if len(ks) < 4: continue
            P = C[ks] + NR[ks] * sg * (halb + 0.95)
            mk.append({'b': 2.21, 'farbe': [0.80, 0.12, 0.12], 'farbe2': [0.93, 0.93, 0.93], 'streifen': 1.84, 'kurve': ref,
                       'pts': [[round(float(x), 2), round(float(y), 2)] for x, y in P]})
    print('Kurven', [k[0] for k in kurven], 'Randstein-Linien', len(mk))
    j['markierungen'] = mk

# ---- schreiben ----
pts = j['pts']
for i_, p in enumerate(pts):
    zi = z_u[i_ % n]
    p[:] = p[:3] + [round(float(zi), 3)]
j['quer'] = [round(float(q), 4) for q in quer]
j['gelaende'] = {'x0': R['x0'], 'y0': R['y0'], 'd': R['d'], 'nx': R['nx'], 'ny': R['ny'], 'h': [round(float(v), 2) for v in G_u.ravel()]}
j['belag'] = [{'art': a, 'tri': v} for a, v in belag.items() if v]
j['mauern'] = mauern
j['echt'] = {'v': '1.8.70', 'hoehe': H['quelle'] + ', robust geglaettet', 'hoeheSpanneM': round(float(z_m.max() - z_m.min()), 1),
             'quer': 'geschaetzt aus der Kruemmung + Steilkurven Karussell/Mini-Karussell' if j.get('bankSonder') else 'geschaetzt aus der Kruemmung (OSM hat keine Querneigung)',
             'belag': 'OSM surface=* / natural=sand,shingle',
             'mauern': herkunft_mauern, 'randsteine': herkunft_kerbs}
if NAME == 'nordschleife':
    j['echt']['gelD'] = 8.0
    j['echt']['belagStil'] = 'nordschleife'
    if j.get('bankSonder'):
        j['echt']['bankSonder'] = j['bankSonder']
json.dump(j, open(ST, 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
print('geschrieben', ST, os.path.getsize(ST) // 1024, 'KB')
