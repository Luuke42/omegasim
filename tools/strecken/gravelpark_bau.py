"""InDeQ Gravel Park (Gnen54, 22.12.2026): Strecke aus strecke.dxf (Kanten), 3,00 x 2,00 m. Seit 23.12. eigene Matte (eigene_matte),
Aufruf: python3 gravelpark_bau.py gravelpark_strecke.dxf - gravelpark_service.dxf (ohne Druckbild, siehe DRUCKDATEN).

BESTELLT (Gnen54): "Das heisst jetzt InDeQ Gravel Park ... eine Mischung aus Asphalt und Naturstrecke", "Streckenlayout so,
wie es in der DXF-Datei dargestellt wird", "kein Kiesbett, sondern einfach lose Strecke wie festgefahrener Sand ... Richtung
Rallye-Strecke". "Dort, wo die Poller sitzen, soll der Startpunkt sein. Auf dem mittleren Poller eine simple Startampel (rot, unten
gruen) in der Form der Boxenampel." Mittlerer Poller = festes Hindernis (Karte 22.12.).

Die Fahrbahn ist unterschiedlich breit (16-37 Einheiten). Darum:
  pts        Mittellinie = Mittelachse der DXF-Flaeche (Skelett), an den Pollern durch die innere Startgasse
  halb       kleinste halbe Breite (NPC-Korridor, Startaufstellung); die echten Kanten stehen im Raster
  raster     {x0, y0, d, nx, ny, rle}: je Zelle 0 = neben der Bahn, 1 = Asphalt, 2 = Sand (nach dem Druckbild)
  hindernisse  Polygone (Poller) als feste Hindernisse
  startAmpel {x, y, f: [fx, fy]} Mast auf dem mittleren Poller, Lampen gegen die Fahrtrichtung
Platte: x = x_mm * E, y = -y_mm * E (Platte 3,00 x 2,00 m). Aufruf: python gravelpark_bau.py strecke.dxf matte.jpg
"""
import json, math, os, sys
import numpy as np, cv2, networkx as nx
from scipy import ndimage as ndi
from scipy.interpolate import splprep, splev
from skimage.morphology import skeletonize
import mapbox_earcut as earcut
import triangle   # pip install triangle (Gelaende-Netz im Sand)
sys.path.insert(0, os.path.dirname(__file__))
from dxfread import lies

HIER = os.path.dirname(os.path.abspath(__file__)); WURZEL = os.path.dirname(os.path.dirname(HIER))
E = 2 * 15.628 / 336.0          # Einheiten je mm
PW, PH = 3000, 2000             # Platte mm
UEBER = 0.08                    # Druckbild ueber dem Boden
POLLER_H = 1.3                  # Hoehe der Poller (Einheiten, ~14 mm)
RD = 1.0                        # Rasterweite (Einheiten)


def region(S):
    img = np.zeros((PH, PW), np.uint8)
    for i, s in enumerate(S):
        if i < 3 or i == 5: continue          # Rahmen, gestrichelte Linie
        q = np.c_[s[:, 0] + PW / 2, PH / 2 - s[:, 1]].round().astype(np.int32)
        cv2.polylines(img, [q], False, 255, 1)
    n, lab = cv2.connectedComponents((img == 0).astype(np.uint8), connectivity=4)
    reg = lab == lab[int(PH / 2 + 866), int(PW / 2 - 100)]
    holes = ndi.binary_fill_holes(reg) & ~reg
    hl, hn = ndi.label(holes)
    for j in range(1, hn + 1):
        if (hl == j).sum() < 40000: reg |= hl == j     # Poller-Luecken in der Mitte zur Flaeche (Hindernis extra)
    return reg


def mittelachse(reg):
    sk = skeletonize(reg)
    ys, xs = np.nonzero(sk); S = set(zip(ys.tolist(), xs.tolist())); G = nx.Graph()
    for y, x in S:
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if (dy or dx) and (y + dy, x + dx) in S: G.add_edge((y, x), (y + dy, x + dx))
    while True:
        L = [v for v in G if G.degree(v) <= 1]
        if not L: break
        G.remove_nodes_from(L)
    c = max(nx.cycle_basis(G), key=len)
    return np.array([[x - PW / 2, PH / 2 - y] for y, x in c], float)   # mm


# ---- Servicebereich (service.dxf, Karte 22.12.: "Curb wie Toerner, Ein-/Ausfahrt an Enden") ----
# v0..v2 Boxen (je 153 x 93 mm), v5 Trennlinie zur Fahrbahn (von der Ausfahrt links unten zur Einfahrt oben), v4/v6/v3 Aussenrand.
STEG_B = 2.15                   # Steg-Curb wie Toernerschleife V3
STEG_AUS, STEG_EIN = 540.0, 1350.0   # Steg nur entlang des gedruckten blau-weissen Curbs (Guenter 22.12.: davor/dahinter frei fuer Ein-/Ausfahrt)
RAMPE = 26                      # Punkte, ueber die die NPC-Linie vor und nach der Gasse von der Fahrbahn hinueberzieht


DRUCKDATEN = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'gravelpark_druckdaten.npz')
# Guenter 23.12.: Strecke freigeben -> eigene Matte statt des fremden Druckbilds. Aus dem Druckbild stammen nur noch zwei einmal
# abgeleitete Geometrie-Daten (Sandflaechen und Lage des Trenn-Curbs), gespeichert in gravelpark_druckdaten.npz; ohne Bild
# (Aufruf mit '-') wird nur diese Datei gelesen.
def druckdaten(bild, schluessel, rechne):
    alt = dict(np.load(DRUCKDATEN)) if os.path.exists(DRUCKDATEN) else {}
    if bild and bild != '-' and os.path.exists(bild):
        alt[schluessel] = rechne(); np.savez_compressed(DRUCKDATEN, **alt)
    return alt[schluessel]


def curb_abstand(bild, Q, nf):
    return druckdaten(bild, 'curb', lambda: _curb_abstand(bild, Q, nf))


def _curb_abstand(bild, Q, nf):
    """Abstand (mm) von v5 Richtung Fahrbahn bis zur Aussenkante des gedruckten blau-weissen Curbs, geglaettet."""
    m = cv2.imread(bild); h, w = m.shape[:2]
    hsv = cv2.cvtColor(m, cv2.COLOR_BGR2HSV)
    d = np.full(len(Q), np.nan)
    for i, (q, n_) in enumerate(zip(Q, nf)):
        for s_ in range(5, 70):
            x, y = q + n_ * s_
            c, r = int((x + PW / 2) / PW * w), int((PH / 2 - y) / PH * h)
            b, g_, rr = m[r, c].astype(int); sa, v = hsv[r, c][1:]
            if (b > g_ + 25 and b > rr + 50) or (v > 200 and sa < 40): d[i] = s_; break
    ok = ~np.isnan(d)
    d = np.interp(np.arange(len(d)), np.nonzero(ok)[0], d[ok])
    d = ndi.median_filter(d, 7); d = ndi.uniform_filter1d(d, 7, mode='nearest')
    return d + 16.0   # Curb ~22 mm breit: Steg steht darauf, ~6 mm Blau-Weiss bleibt zur Fahrbahn sichtbar (Guenter 22.12.)


def servicebereich(fn, reg, bild):
    V, _ = lies(fn)
    ring = np.vstack([V[5], V[4][::-1], V[6], V[3]])
    m = np.zeros((PH, PW), np.uint8)
    cv2.fillPoly(m, [np.c_[ring[:, 0] + PW / 2, PH / 2 - ring[:, 1]].round().astype(np.int32)], 1)
    boxm = np.zeros((PH, PW), np.uint8)
    for k in range(3): cv2.fillPoly(boxm, [np.c_[V[k][:, 0] + PW / 2, PH / 2 - V[k][:, 1]].round().astype(np.int32)], 1)
    v5 = V[5]; sl = np.r_[0, np.cumsum(np.hypot(*np.diff(v5, axis=0).T))]
    # Steg: Stueck von v5, um die halbe Stegbreite in den Servicebereich geschoben, in Fahrtrichtung (Einfahrt -> Ausfahrt)
    sk = np.linspace(STEG_EIN, STEG_AUS, int((STEG_EIN - STEG_AUS) * E / 1.4) + 1)
    Q = np.c_[np.interp(sk, sl, v5[:, 0]), np.interp(sk, sl, v5[:, 1])]
    tq = np.gradient(Q, axis=0); tq /= np.linalg.norm(tq, axis=1)[:, None]
    nq = np.c_[-tq[:, 1], tq[:, 0]]
    probe = Q + nq * 30
    innen = [m[int(PH / 2 - y), int(PW / 2 + x)] and not reg[int(PH / 2 - y), int(PW / 2 + x)] for x, y in probe]
    if np.mean(innen) < 0.5: nq = -nq
    # Steg auf den gedruckten Curb (Guenter 22.12.)
    d = curb_abstand(bild, Q, -nq)
    K = Q - nq * d[:, None]
    steg = K + nq * (STEG_B / E / 2)
    strip = np.zeros((PH, PW), np.uint8)
    cv2.fillPoly(strip, [np.c_[np.r_[K[:, 0], Q[::-1, 0]] + PW / 2, PH / 2 - np.r_[K[:, 1], Q[::-1, 1]]].round().astype(np.int32)], 1)
    m |= strip
    reg = reg & ~(strip > 0)
    stegm = np.zeros((PH, PW), np.uint8)
    cv2.polylines(stegm, [np.c_[steg[:, 0] + PW / 2, PH / 2 - steg[:, 1]].round().astype(np.int32)], False, 1, int(round(STEG_B / E)))
    return {'V': V, 'svc': (m > 0) & ~reg, 'box': boxm > 0, 'steg': steg, 'stegm': stegm > 0}


def boxengasse(P, reg, SV):
    """Bucht je Punkt (buchtPkt): NPC-Fahrlinie d = rand + t - g mitten in der Gasse, Halteplatz f = rand + t in der Boxmitte."""
    n = len(P)
    t = np.roll(P, -1, 0) - np.roll(P, 1, 0); t /= np.linalg.norm(t, axis=1)[:, None]
    nm = np.c_[-t[:, 1], t[:, 0]]            # mm; entspricht der Normalen der Mittellinie im Spiel (trackNormals)
    look = lambda m, q: 0 <= int(round(PW / 2 + q[0])) < PW and 0 <= int(round(PH / 2 - q[1])) < PH and m[int(round(PH / 2 - q[1])), int(round(PW / 2 + q[0]))]
    hits = {}
    for i in range(n):
        for sg in (1, -1):
            e = o = a = b = None
            for s_ in range(0, 450):
                q = P[i] + nm[i] * sg * s_
                if e is None and look(SV['svc'], q): e = s_
                if e is not None and o is None and not look(SV['svc'], q) and not look(reg, q): o = s_; break
                if look(SV['box'], q):
                    if a is None: a = s_
                    b = s_
            if e is not None and o is not None and e * E < 25: hits.setdefault(sg, {})[i] = (e * E, o * E, a and a * E, b and b * E)
    seite = max(hits, key=lambda k: len(hits[k])); H = hits[seite]
    i0, i1 = min(H), max(H)
    # je Punkt: wie weit die Flaeche (Fahrbahn + Servicebereich) auf der Boxenseite ohne Unterbrechung reicht
    fl = cv2.morphologyEx((reg | SV['svc']).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((25, 25), np.uint8)) > 0; dmax = []   # Spalt Bahn/Trennlinie schliessen
    for i in range(n):
        s_ = 0
        while s_ < 450 and look(fl, P[i] + nm[i] * seite * s_): s_ += 1
        dmax.append(s_ * E - 2.0 * 1000 / 50 * 0.093023 * 0.6)
    return seite, H, i0, i1, nm, dmax


def bucht_tiefe(H, i0, i1, n, halb, dmax=None):
    VB, GB, GA = 2.0 * 1000 / 50 * 0.093023, 2.6, 0.45            # VF_AUTO.B, VF_NPC_BOX.gasseB, gasseAnteil
    rand = max(0, min(halb * 0.6, halb - VB * 0.55))
    t = np.zeros(n)
    for i in range(i0, i1 + 1):
        e, o, a, b = H.get(i, H[min(H, key=lambda k: abs(k - i))])
        vorn = a if a else o
        M = (e + STEG_B + vorn) / 2                                    # Mitte der Gasse zwischen Steg und Boxen/Aussenrand
        tt = M - rand + VB * GB if (M - rand) / (1 - GA) * GA > VB * GB else (M - rand) / (1 - GA)
        if a and b: tt = (a + b) / 2 - rand                            # Halteplatz in der Boxmitte
        t[i] = tt
    for k in range(1, RAMPE + 1):                                      # Rampen von der Fahrbahn in die Gasse und zurueck
        w = k / (RAMPE + 1); w = w * w * (3 - 2 * w)
        t[(i0 - k) % n] = t[i0] * (1 - w); t[(i1 + k) % n] = t[i1] * (1 - w)
    for _ in range(2):                                                 # leicht glaetten, Buchtenden bleiben
        t2 = t.copy()
        for i in range(n):
            if t[i] > 0: t2[i] = (t[(i - 1) % n] + 2 * t[i] + t[(i + 1) % n]) / 4
        t = t2
    # Fahrlinie d nie neben Fahrbahn/Servicebereich (Rampen an Ein- und Ausfahrt): d hoechstens bis Rand - halbe Wagenbreite
    if dmax is not None:
        for i in range(n):
            if t[i] <= 0 or dmax[i] is None: continue
            d = rand + t[i] - min(VB * GB, t[i] * GA)
            if d > dmax[i]:
                dd = max(0.0, dmax[i] - rand)
                t[i] = dd / (1 - GA) if dd / (1 - GA) * GA <= VB * GB else dd + VB * GB
    return np.round(np.where(t > 0.05, t, 0), 2), rand


# ---- Flatterband und Leitpfosten wie Infinite Rallye an den Sandabschnitten (Gnen54 22.12.: "Flatterband und diese Pfosten") ----
BAND_ABST, BAND_AUSSEN, BAND_MIN = 3.0, 1.3, 6   # Knotenabstand und Abstand vor der Kante (Einheiten), kleinste Kette (Knoten)


def flatterbaender(reg, R, rx0, ry0):
    """Ketten von Bandknoten [x, y] (JSON) entlang der DXF-Kante, wo innen fester Sand (Raster 2) liegt; Pfosten an jedem 2. Knoten."""
    bel = lambda xu, yu: R[int(round(yu - ry0)), int(round(xu - rx0))] if 0 <= int(round(yu - ry0)) < R.shape[0] and 0 <= int(round(xu - rx0)) < R.shape[1] else 0
    cs, _ = cv2.findContours(reg.astype(np.uint8), cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)
    out = []
    for c in cs:
        if cv2.contourArea(c) < 40000: continue
        Q = c[:, 0, :].astype(float)                                     # Pixel (mm-Raster)
        L = np.r_[0, np.cumsum(np.hypot(*np.diff(np.vstack([Q, Q[:1]]), axis=0).T))]
        sk = np.arange(0, L[-1], BAND_ABST / E)
        X = np.interp(sk, L, np.r_[Q[:, 0], Q[0, 0]]); Y = np.interp(sk, L, np.r_[Q[:, 1], Q[0, 1]])
        P = np.c_[X - PW / 2, PH / 2 - Y] * [E, -E]                     # JSON
        T = np.roll(P, -1, 0) - np.roll(P, 1, 0); T /= np.linalg.norm(T, axis=1)[:, None]
        N = np.c_[-T[:, 1], T[:, 0]]
        kette = []
        for p, nn in zip(P, N):
            # Seite nach aussen: dort neben der Bahn (0), innen Sand
            if bel(*(p + nn * 2.0)) == 0 and bel(*(p - nn * 2.0)) != 0: o = nn
            elif bel(*(p - nn * 2.0)) == 0 and bel(*(p + nn * 2.0)) != 0: o = -nn
            else: o = None
            ok = o is not None and bel(*(p - o * 2.5)) == 2 and bel(*(p - o * 4.5)) in (1, 2)
            q = p + o * BAND_AUSSEN if ok else None
            # frei: keine andere Bahn / kein Servicebereich in der Naehe des Knotens
            if ok and any(bel(*(q + o * k)) != 0 for k in (0.6, 1.5, 3.0)): ok = False
            if ok: kette.append([round(float(q[0]), 2), round(float(q[1]), 2)])
            else:
                if len(kette) >= BAND_MIN: out.append(kette)
                kette = []
        if len(kette) >= BAND_MIN: out.append(kette)
    print('Flatterband Ketten', len(out), 'Knoten', sum(map(len, out)))
    return out


# ---- Gelaende in den Sandpassagen (Guenter 23.12.: "Sandpassagen mehr ausgefahren, Spurrillen, ein bisschen mehr Gelaende,
# nicht so extrem wie Lukes Rallye"). Hoehenfeld (Einheiten) nur auf Sand (Raster 2), zum Asphalt hin auf 0 auslaufend:
# Grundanhebung + flache Wellen + feine Unebenheit - Spurrillen entlang der Fahrlinie (Radabstand ~ 2 x 1,5).
AUSLAUF_SAND = 5.0              # Einheiten (~54 mm) neben Sand ohne Abseitsbremse
RELIEF = {'d': 0.25, 'aus': 5.0, 'basis': 0.32, 'welle': 0.22, 'kies': 0.05, 'rille': 0.17, 'rB': 0.85, 'spur': 1.5, 'innen': 2.6}


def _textur(name, mw, mh, kachel_px, seed, rgb_fak=(1, 1, 1), kontrast=0.6):
    """Kachelbare Textur (OmegaSim img/tex, Lukes Blender-Bake) auf Mattegroesse, zwei Massstaebe gegen sichtbare Wiederholung."""
    from PIL import Image
    t = np.asarray(Image.open(os.path.join(WURZEL, 'img', 'tex', name)).convert('RGB'))[..., ::-1].astype(np.float32)
    mt = t.reshape(-1, 3).mean(0); t = mt + (t - mt) * kontrast   # Guenter 23.12.: "zu grob" -> ruhiger und feiner
    def lage(px, dx, dy):
        k = cv2.resize(t, (px, px), interpolation=cv2.INTER_AREA)
        ny, nx = mh // px + 2, mw // px + 2
        g = np.tile(k, (ny, nx, 1)); return g[dy:dy + mh, dx:dx + mw]
    a = lage(kachel_px, 0, 0); b = lage(int(kachel_px * 1.73), kachel_px // 3, kachel_px // 2)
    rnd = np.random.default_rng(seed)
    w = cv2.resize(rnd.random((mh // 64 + 1, mw // 64 + 1)).astype(np.float32), (mw, mh), interpolation=cv2.INTER_CUBIC)
    w = np.clip((w - 0.5) * 2.5 + 0.5, 0, 1)[..., None]
    return (a * w + b * (1 - w)) * np.array(rgb_fak, np.float32)


def bank_stl():
    """Guenters PicknickBank.stl (Fusion, um den Ursprung, Fuss bei z min): Laengsachse (x) auf BANK_ACHSE, Mitte BANK_MITTE."""
    T = stl_lesen(os.path.join(NISSEN_DIR, 'PicknickBank.stl')).copy()
    ax = np.array(BANK_ACHSE, float); ax /= np.linalg.norm(ax); qu = np.array([-ax[1], ax[0]])
    x, y = T[:, :, 0].copy(), T[:, :, 1].copy()
    T[:, :, 0] = BANK_MITTE[0] + ax[0] * x + qu[0] * y; T[:, :, 1] = BANK_MITTE[1] + ax[1] * x + qu[1] * y
    T[:, :, 2] -= T[:, :, 2].min()
    return T


def bank_dreiecke():
    """Picknickbank als Quader-Dreiecke (STL-Lage: mm, z hoch, Normalen nach aussen, Reihenfolge gegen den Uhrzeigersinn)."""
    ax = np.array(BANK_ACHSE, float); ax /= np.linalg.norm(ax); qu = np.array([-ax[1], ax[0]]); m0 = np.array(BANK_MITTE, float)
    T = []
    def quader(l0, l1, q0, q1, z0, z1):
        ec = lambda l, q, z: [*(m0 + ax * l + qu * q), z]
        v = [ec(l, q, z) for z in (z0, z1) for q in (q0, q1) for l in (l0, l1)]   # Index = l + 2q + 4z
        for a, b, c, d in ((0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)):
            T.append([v[a], v[b], v[c]]); T.append([v[a], v[c], v[d]])
    quader(-16.5, 16.5, -6.5, 6.5, 12.8, 14.0)                 # Tischplatte
    for q in (-11.0, 11.0): quader(-16.5, 16.5, q - 2.4, q + 2.4, 7.6, 8.6)   # Sitzbretter
    for l in (-12.0, 12.0):
        quader(l - 0.8, l + 0.8, -5.0, 5.0, 0.0, 12.8)         # Tischbeine (als Scheibe)
        quader(l - 0.8, l + 0.8, -13.4, 13.4, 6.6, 7.6)        # Querholz unter den Baenken
        for q in (-11.0, 11.0): quader(l - 0.8, l + 0.8, q - 1.0, q + 1.0, 0.0, 6.6)   # Bankbeine
    return np.array(T, float)


def eigene_matte(reg, svc, sand, pts_mm, steg, mw, mh):
    """Eigene Bodenflaeche (Guenter 23.12.: Strecke freigeben, nichts mehr vom fremden Druckbild): Gras, Asphalt, fester Sand,
    Servicebereich, rot-weisse Curbs an den Innenkanten enger Asphaltkurven, blau-weisser Curb unter dem Steg, Start-Ziel-Linie."""
    pxmm = mw / PW
    # Matte 4096 x 2048 fuer 3000 x 2000 mm hat ungleiche Pixel (x 1,365, y 1,024 px/mm): erst quadratisch zeichnen, am Ende stauchen
    mh_aus = mh; mh = int(round(PH * pxmm))
    gross = lambda M: cv2.resize(M.astype(np.uint8), (mw, mh), interpolation=cv2.INTER_NEAREST) > 0
    A = gross(reg & ~sand.astype(bool)[:PH, :PW] if sand.shape == reg.shape else reg)
    if sand.shape != reg.shape:
        sd = cv2.GaussianBlur(cv2.resize(sand.astype(np.float32), (mw, mh), interpolation=cv2.INTER_LINEAR), (0, 0), 14) > 0.5
        yy, xx = np.mgrid[0:mh, 0:mw]; xm_, ym_ = xx / pxmm - PW / 2, PH / 2 - yy / pxmm
        sd &= ~((xm_ > -420) & (xm_ < -100) & (ym_ > -1000) & (ym_ < -740))   # Startbereich an den Pollern: Asphalt (wie Raster)
        A = gross(reg) & ~sd; S = gross(reg) & sd
    else:
        S = gross(reg) & ~A
    Sv = gross(svc)
    gras = _textur('rallye/wiese.webp', mw, mh, 120, 1, (0.78, 0.86, 0.86))
    asph = _textur('rallye/asphalt.webp', mw, mh, 110, 2, (1.25, 1.25, 1.28))
    erde = _textur('rallye/erde.webp', mw, mh, 130, 3, (1.10, 1.22, 1.32))
    scho = _textur('rallye/schotter.webp', mw, mh, 100, 4, (1.05, 1.12, 1.18))
    beton = _textur('beton.webp', mw, mh, 360, 5, (1.0, 1.0, 1.0))
    rnd = np.random.default_rng(9)
    n2 = cv2.resize(rnd.random((mh // 40 + 1, mw // 40 + 1)).astype(np.float32), (mw, mh), interpolation=cv2.INTER_CUBIC)[..., None]
    sandt = erde * (0.55 + 0.3 * n2) + scho * (0.45 - 0.3 * n2)
    def weich(M, r): return np.clip(cv2.GaussianBlur(M.astype(np.float32), (0, 0), r), 0, 1)[..., None]
    # Sand laeuft ins Gras aus (Auslauf), Asphalt mit leicht staubigem Rand
    sw = weich(cv2.dilate(S.astype(np.uint8), np.ones((15, 15), np.uint8)), 6)
    out = gras * (1 - sw) + sandt * sw
    aw = weich(A, 1.2); out = out * (1 - aw) + asph * aw
    bw = weich(Sv & ~A & ~S, 1.2); out = out * (1 - bw) + (asph * 0.55 + beton * 0.45) * bw
    rand = weich(cv2.morphologyEx(A.astype(np.uint8), cv2.MORPH_GRADIENT, np.ones((5, 5), np.uint8)), 3)
    out = out * (1 - 0.25 * rand) + np.array([120, 150, 170], np.float32) * 0.25 * rand
    out = out.astype(np.float32)
    # Fahrspur: auf dem Asphalt entlang der Ideallinie leicht dunkler (Gummiabrieb), weich auslaufend
    sp = np.zeros((mh, mw), np.float32)
    Pq = np.asarray(pts_mm, float)
    cv2.polylines(sp, [np.array([((x + PW / 2) * pxmm, (PH / 2 - y) * pxmm) for x, y in Pq], np.int32)], True, 1.0, int(40 * pxmm), cv2.LINE_AA)
    sp = cv2.GaussianBlur(sp, (0, 0), 18 * pxmm) * A
    out *= (1 - 0.22 * sp)[..., None]
    P = lambda x, y: (int(round((x + PW / 2) * pxmm)), int(round((PH / 2 - y) * pxmm)))
    def kette(Q, breite_mm, farben, stueck_mm=18.0):
        L = np.r_[0, np.cumsum(np.hypot(*np.diff(Q, axis=0).T))]
        for k in range(int(L[-1] // stueck_mm) + 1):
            a, b = k * stueck_mm, min(L[-1], (k + 1) * stueck_mm)
            seg = np.c_[np.interp(np.linspace(a, b, 4), L, Q[:, 0]), np.interp(np.linspace(a, b, 4), L, Q[:, 1])]
            cv2.polylines(out, [np.array([P(*q) for q in seg], np.int32)], False, farben[k % 2], int(round(breite_mm * pxmm)), cv2.LINE_AA)
    # Rot-weisse Curbs: Innenseite der Asphaltkurven mit Radius < 260 mm, an der Asphaltkante
    Pm = np.asarray(pts_mm, float); n = len(Pm)
    t = np.roll(Pm, -1, 0) - np.roll(Pm, 1, 0); t /= np.linalg.norm(t, axis=1)[:, None]
    nr = np.c_[-t[:, 1], t[:, 0]]
    kr = np.cross(np.c_[t, np.zeros(n)], np.c_[np.roll(t, -1, 0), np.zeros(n)])[:, 2] / np.maximum(np.hypot(*(np.roll(Pm, -1, 0) - Pm).T), 1e-6)
    kr = ndi.uniform_filter1d(kr, 7, mode='wrap')
    regA = reg & ~(cv2.resize(sand.astype(np.uint8), (PW, PH), interpolation=cv2.INTER_NEAREST) > 0)
    kante, lauf = [], []
    for i in range(n):
        if abs(kr[i]) < 1 / 330.0: kante.append(None); continue
        sg = 1 if kr[i] > 0 else -1; q = Pm[i]; d_ = 0
        while d_ < 400:
            x, y = q + nr[i] * sg * d_; c, r = int(PW / 2 + x), int(PH / 2 - y)
            if not (0 <= c < PW and 0 <= r < PH) or not reg[r, c]: break
            d_ += 1
        e_ = q + nr[i] * sg * (d_ - 9); c, r = int(PW / 2 + e_[0]), int(PH / 2 - e_[1])
        kante.append(e_ if d_ < 400 and 0 <= c < PW and 0 <= r < PH and regA[r, c] else None)
    akt = []
    for e in kante + [None]:
        if e is None:
            if len(akt) >= 5: kette(np.array(akt), 16, [(40, 40, 205), (235, 235, 235)])
            akt = []
        else: akt.append(e)
    # Blau-weisser Curb unter dem Steg (Trennung Fahrbahn/Service), rechts und links ~6 mm sichtbar
    # Guenter 23.12.: "die weiss-blaue Markierung teils unter den Curb schieben" / "Verlauf von Curb und Markierung in Einklang":
    # Streifen als Vierecke genau entlang der Steg-Mittellinie (wie vfStegCurbBauen, Enden um VF_STEG_CURB.kurz gekuerzt),
    # von CURB_INNEN mm (Gassenseite, unter der Platte) bis CURB_AUSSEN mm zur Fahrbahn (dort sichtbar).
    if steg is not None and len(steg) > 2:
        Q = np.asarray(steg, float).copy()
        kz = 0.0   # bis unter die Endstuecke
        for i0, i1 in ((0, 1), (-1, -2)):
            v = Q[i1] - Q[i0]; Q[i0] = Q[i0] + v / np.linalg.norm(v) * kz
        tq = np.gradient(Q, axis=0); tq /= np.linalg.norm(tq, axis=1)[:, None]; nq = np.c_[-tq[:, 1], tq[:, 0]]
        m_ = Q[len(Q) // 2] + nq[len(Q) // 2] * (STEG_B / E / 2 + 8); c_, r_ = int(PW / 2 + m_[0]), int(PH / 2 - m_[1])
        if not (0 <= c_ < PW and 0 <= r_ < PH and reg[r_, c_]): nq = -nq      # nq zeigt jetzt zur Fahrbahn
        L = np.r_[0, np.cumsum(np.hypot(*np.diff(Q, axis=0).T))]
        st = np.arange(0, L[-1] + 1e-6, 1.0)
        Qs = np.c_[np.interp(st, L, Q[:, 0]), np.interp(st, L, Q[:, 1])]
        Ns = np.c_[np.interp(st, L, nq[:, 0]), np.interp(st, L, nq[:, 1])]; Ns /= np.linalg.norm(Ns, axis=1)[:, None]
        for j in range(len(st) - 1):
            farbe = (190, 90, 30) if int(st[j] // 18) % 2 == 0 else (235, 235, 235)
            ecken = [Qs[j] - Ns[j] * CURB_INNEN, Qs[j + 1] - Ns[j + 1] * CURB_INNEN, Qs[j + 1] + Ns[j + 1] * CURB_AUSSEN, Qs[j] + Ns[j] * CURB_AUSSEN]
            cv2.fillPoly(out, [np.array([P(*e) for e in ecken], np.int32)], farbe, cv2.LINE_AA)
    # Start-Ziel-Linie: Schachbrett quer ueber die Bahn am ersten Mittellinienpunkt
    q, tt = Pm[0], t[0]; nn = np.array([-tt[1], tt[0]])
    for a_ in range(-60, 61, 6):
        for b_ in (0, 6):
            col = (20, 20, 20) if ((a_ // 6) + b_ // 6) % 2 else (240, 240, 240)
            c0 = q + nn * a_ + tt * b_; c1 = c0 + nn * 6 + tt * 6
            x0_, y0_ = P(*c0); x1_, y1_ = P(*c1)
            r_ = int((PH / 2 - c0[1]) * pxmm); cc = int((c0[0] + PW / 2) * pxmm)
            pts_ = np.array([P(*c0), P(*(c0 + nn * 6)), P(*(c0 + nn * 6 + tt * 6)), P(*(c0 + tt * 6))], np.int32)
            mmc = (int(PW / 2 + c0[0]), int(PH / 2 - c0[1]))
            if 0 <= mmc[0] < PW and 0 <= mmc[1] < PH and regA[mmc[1], mmc[0]]: cv2.fillPoly(out, [pts_], col)
    return cv2.resize(out, (mw, mh_aus), interpolation=cv2.INTER_AREA)


def relief(R, rx0, ry0, Pu):
    c = RELIEF; d = c['d']; ny, nx = R.shape
    fny, fnx = int((ny - 1) / d) + 1, int((nx - 1) / d) + 1
    sandF = cv2.resize((R == 2).astype(np.uint8), (fnx, fny), interpolation=cv2.INTER_NEAREST)
    dist = ndi.distance_transform_edt(sandF) * d
    t = np.clip(dist / c['aus'], 0, 1); fade = t * t * (3 - 2 * t)
    rng = np.random.default_rng(2312)
    w = ndi.gaussian_filter(rng.standard_normal((fny, fnx)), 9.0 / d); w = np.clip(w / (2.2 * w.std()), -1, 1)
    k = ndi.gaussian_filter(rng.standard_normal((fny, fnx)), 0.8 / d); k = np.clip(k / (2.2 * k.std()), -1, 1)
    # Spurrillen: Raeder bei +-spur um die Mittellinie, schwaecheres zweites Paar zur Kurveninnenseite versetzt
    n = len(Pu); tg = np.roll(Pu, -1, 0) - np.roll(Pu, 1, 0); tg /= np.linalg.norm(tg, axis=1)[:, None]
    nm = np.c_[-tg[:, 1], tg[:, 0]]
    t3 = np.roll(tg, -3, 0); kr = tg[:, 0] * t3[:, 1] - tg[:, 1] * t3[:, 0]; kr = ndi.uniform_filter1d(kr, 9, mode='wrap')
    innen = np.sign(kr)[:, None] * np.clip(np.abs(kr)[:, None] * 40, 0, 1)
    rille = np.zeros((fny, fnx))
    for off, tief in ((0.0, 1.0), (c['innen'], 0.55)):
        img = np.zeros((fny, fnx), np.uint8)
        wob = ndi.gaussian_filter1d(rng.standard_normal(n), 5, mode='wrap') * 0.9
        for sg in (1, -1):
            L = Pu + nm * (sg * c['spur'] + off * innen + wob[:, None])
            q = np.c_[(L[:, 0] - rx0) / d, (L[:, 1] - ry0) / d]
            cv2.polylines(img, [np.round(q * 8).astype(np.int32)], True, 1, 1, cv2.LINE_8, 3)
        dr = ndi.distance_transform_edt(1 - img) * d
        prof = np.where(dr < c['rB'], np.cos(np.pi / 2 * dr / c['rB']) ** 2, 0)
        mod = ndi.gaussian_filter(rng.standard_normal((fny, fnx)), 6.0 / d); mod = np.clip(0.7 + mod / (2.5 * mod.std()) * 0.45, 0.2, 1.0)
        rille = np.maximum(rille, prof * tief * mod * (0.8 + 0.2 * k))
    H = fade * (c['basis'] + c['welle'] * w + c['kies'] * k - c['rille'] * rille)
    H = np.maximum(H, 0)
    # ausgefahrene Fahrspuren (nur Bild): viele feine Reifenspuren um die Fahrlinie, leicht geschlaengelt
    sp = np.zeros((fny, fnx), np.float32)
    for j in range(18):
        img = np.zeros((fny, fnx), np.uint8)
        off = rng.uniform(-4.5, 4.5); wob = ndi.gaussian_filter1d(rng.standard_normal(n), 4, mode='wrap') * 3.5
        L = Pu + nm * (off + wob)[:, None]
        q = np.c_[(L[:, 0] - rx0) / d, (L[:, 1] - ry0) / d]
        cv2.polylines(img, [np.round(q * 8).astype(np.int32)], True, 1, 2, cv2.LINE_AA, 3)
        sp += img * rng.uniform(0.4, 1.0)
    sp = np.clip(ndi.gaussian_filter(sp, 0.6), 0, 1)
    return H, rille * fade, sp * fade


# ---- Senke am Start (Guenter 23.12., Fusion: Senke.stl aus SenkeProfil/SenkePfad, Poller*.stl, Plattenkoordinaten mm) ----
# "Der Bereich, wo die Poller sind, den habe ich breiter gemacht. Da moechte ich eine Senke haben."
SENKE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'senke')
POLLER_VERSATZ = {'L': 23.0, 'Mitte': 41.6, 'R': 60.0}   # mm in y: STL -> Mitte der rot-weissen Druckbild-Markierung (gemessen)
POLLER_ANLAUF = 32.0   # mm: so weit steigt der Senkenboden zum Pollerfuss an
# Nissenhuetten + Beachflag aus Guenters Fusion-STL (23.12.): Hallen aus der Fahrlinie an den Rand der Sandkehre geschoben
# (Guenter: "Hallen aus der Fahrbahn ruecken"), Lage zueinander und Drehung wie in Fusion. Dach = Wellblech (verzinkt).
NISSEN_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'nissen')
# Dateiendung, Verschiebung mm (x, y), Drehung Grad um die Dachmitte. Dritte Halle (Guenter: "an der dritten Nisse hinter dem
# Servicebereich", dort wo die Beachflag steht): Kopie von Halle 1 hinter Box 1, Tor ~15 mm hinter der Boxenkante (Guenter: "mit Tuer zum Servicebereich")
NISSEN = [('', (44.5, -212.0), 0.0), ('2', (61.0, -230.0), 0.0), ('', (-1438.3 - 1347.9, 888.7 - 59.6), 70.0)]   # Tor zum Servicebereich
AMPEL_MM = (-1478.0, 502.0)         # Boxenampel: hinter Platz 1 an der Gassenausfahrt; 23.12. eine Wagenlaenge weiter weg (Guenter)
ROT_VOR = 15   # Mittellinienpunkte (~45 mm je 3): Rot-Abschnitt auf der Strecke beginnt so viel frueher (Guenter 23.12.)
AMPEL_BLICK_MM = (-1389.0, 726.0)   # Mitte Platz 1 (Fahrerbox): von dort sind die Lampen zu sehen
# Picknickbank (Guenter 23.12.: "in der Naehe der Beachflag"): Tisch mit zwei Baenken, Holz, ~1:55 wie die Hallen
# (1,8 m lang -> 33 mm), laengs zur Boxenreihe, hinter Box 1 neben der Flag. Mitte mm, Laengsrichtung (Einheitsvektor)
CURB_INNEN = 4.0     # mm von der Steg-Mitte zur Gasse (unter der Platte)
CURB_AUSSEN = 20.0   # mm zur Fahrbahn: Platte halb ~11,5 mm, ~6 mm Blau-Weiss bleiben sichtbar
BANK_MITTE = (-1482.1, 776.9)   # 23.12.: 25 mm weiter vom Servicebereich weg (Guenter)
BANK_ACHSE = (0.819, 0.574)
BEACHFLAG_VERSATZ = (-41.3, 8.3)   # mm: neben das Tor der dritten Halle, hinter Box 1
NISSEN_TEILE = {'Front': 0, 'TorL': 1, 'TorR': 1, 'Fenster': 2}   # Feld im Farbatlas
WELLE_MM = 3.2   # Abstand der Wellen (mm, Modell), Textur hat 4 Wellen je Kachel
SENKE_RAMPE = 80.0     # mm: an den offenen Enden (x -800 / +75) weich von 0 auf die Senkentiefe (in der STL senkrechte Stufe)


def stl_lesen(fn):
    import struct
    b = open(fn, 'rb').read()
    n = struct.unpack('<I', b[80:84])[0]
    a = np.frombuffer(b[84:84 + n * 50], dtype=np.dtype([('n', '<3f4'), ('v', '<9f4'), ('a', '<u2')]))
    return a['v'].reshape(-1, 3, 3).astype(np.float64)


def senke_karte():
    """Tiefe (mm, <= 0) je mm der Platte (PH x PW) aus dem Boden der Senke (je Punkt tiefster z-Wert der STL), plus Maske."""
    fn = os.path.join(SENKE_DIR, 'Senke.stl')
    if not os.path.exists(fn): return None, None
    T = stl_lesen(fn)
    Z = np.full((PH, PW), np.inf)
    for tri in T:
        xs, ys = tri[:, 0] + PW / 2, PH / 2 - tri[:, 1]
        c0, c1 = int(max(0, np.floor(xs.min()))), int(min(PW - 1, np.ceil(xs.max())))
        r0, r1 = int(max(0, np.floor(ys.min()))), int(min(PH - 1, np.ceil(ys.max())))
        if c1 < c0 or r1 < r0: continue
        cc, rr = np.meshgrid(np.arange(c0, c1 + 1) + 0.0, np.arange(r0, r1 + 1) + 0.0)
        (x1, y1), (x2, y2), (x3, y3) = zip(xs, ys)
        den = (y2 - y3) * (x1 - x3) + (x3 - x2) * (y1 - y3)
        if abs(den) < 1e-9: continue
        l1 = ((y2 - y3) * (cc - x3) + (x3 - x2) * (rr - y3)) / den
        l2 = ((y3 - y1) * (cc - x3) + (x1 - x3) * (rr - y3)) / den
        l3 = 1 - l1 - l2
        m = (l1 >= -1e-6) & (l2 >= -1e-6) & (l3 >= -1e-6)
        z = l1 * tri[0, 2] + l2 * tri[1, 2] + l3 * tri[2, 2]
        sub = Z[r0:r1 + 1, c0:c1 + 1]
        sub[m] = np.minimum(sub[m], z[m])
    mask = np.isfinite(Z)
    D = np.where(mask, np.minimum(Z, 0), 0.0)
    xs = np.arange(PW) - PW / 2
    x0, x1 = T[:, :, 0].min(), T[:, :, 0].max()
    t = np.clip(np.minimum(xs - x0, x1 - xs) / SENKE_RAMPE, 0, 1); t = t * t * (3 - 2 * t)
    D = D * t[None, :]
    D = ndi.gaussian_filter(D, 2.0) * mask
    return D, mask


def poller_stl():
    """Guenter 23.12.: Poller aus Fusion (PollerL/Mitte/R.stl, mm, Plattenkoordinaten): auseinandergesetzt, Kanten abgerundet."""
    out = {}
    for k in ('L', 'Mitte', 'R'):
        fn = os.path.join(SENKE_DIR, 'Poller' + k + '.stl')
        if os.path.exists(fn): out[k] = stl_lesen(fn)
    # Guenter 23.12.: "Poller direkt ueber die Markierungen von der Matte schieben" -> aeussere Poller wieder auf die DXF-/Druckposition
    for k, T in out.items(): T[:, :, 1] += POLLER_VERSATZ[k]
    return out if len(out) == 3 else None


def poller_maske(T):
    m = np.zeros((PH, PW), np.uint8)
    for tri in T:
        cv2.fillPoly(m, [np.c_[tri[:, 0] + PW / 2, PH / 2 - tri[:, 1]].round().astype(np.int32)], 1)
    return m > 0


def texturen_neu(zs):
    """Wellblech (verzinkt, leicht fleckig, Wellen in u), Farbatlas Front/Tor/Fenster, Beachflag mit Logo InDeQ Racing Team."""
    from PIL import Image
    rnd = np.random.default_rng(5); n = 256
    u = np.arange(n) / n; welle = np.cos(u * 2 * np.pi * 4)
    hell = 150 + 52 * welle + 18 * np.cos(u * 2 * np.pi * 8 + 0.6)          # Licht von oben auf die Wellenberge
    img = np.tile(hell[None, :], (n, 1))
    fl = ndi.gaussian_filter(rnd.normal(0, 1, (n, n)), (18, 6), mode='wrap'); img += fl * 40
    st = ndi.gaussian_filter(rnd.normal(0, 1, (n, n)), (40, 1.5), mode='wrap')   # Laufspuren (Regen) entlang v
    img = img[..., None] * np.array([1.0, 1.0, 1.04])
    rost = np.clip(st * 3 - 1.2, 0, 1)[..., None]
    img = img * (1 - 0.35 * rost) + np.array([95, 70, 50]) * 0.35 * rost
    Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).save(os.path.join(zs, 'wellblech.jpg'), quality=90)
    atl = np.zeros((16, 64, 3), np.uint8)
    for k, c in enumerate([(92, 96, 84), (62, 78, 58), (40, 52, 62), (90, 90, 90)]): atl[:, k * 16:(k + 1) * 16] = c   # Front, Tore, Fenster
    Image.fromarray(atl).save(os.path.join(zs, 'nissen.jpg'), quality=95)
    logo = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'toerner3_decals', 'InDeQ_Racing_Team_Logo.png')
    fa = Image.new('RGB', (128, 256), (232, 64, 40))
    if os.path.exists(logo):
        im = Image.open(logo).convert('RGBA'); w = 112; im = im.resize((w, int(im.height * w / im.width)), Image.LANCZOS)
        hg = Image.new('RGBA', (120, im.height + 8), (248, 247, 237, 255)); hg.alpha_composite(im, (4, 4))
        fa.paste(hg.convert('RGB'), (4, 14))
    fa.save(os.path.join(zs, 'beachflag.jpg'), quality=90)
    Image.open(os.path.join(WURZEL, 'img', 'tex', 'eiche.webp')).convert('RGB').resize((256, 256), Image.LANCZOS).save(os.path.join(zs, 'holz.jpg'), quality=88)


def main(dxf, bild, service=None):
    S, _ = lies(dxf)
    reg = region(S)
    SV = servicebereich(service, reg, bild) if service else None
    C = mittelachse(reg)
    SK, SM = senke_karte(); reg0 = reg
    PS = poller_stl()
    if PS is not None and SK is not None:
        # Gelaende laeuft bis an den Pollerfuss (z -5 mm) an: "die Poller sollen in die Umgebung eingebaut werden ... kein starres Ding"
        pm = poller_maske(np.vstack(list(PS.values())))
        dpm = ndi.distance_transform_edt(~pm)
        fuss = min(T[:, :, 2].min() for T in PS.values()) + 0.15
        w = np.clip(1 - dpm / POLLER_ANLAUF, 0, 1); w = w * w * (3 - 2 * w)
        SK = SK * (1 - w) + np.maximum(SK, fuss) * w
        SK = np.where(SM, SK, 0)
    if SK is not None:
        reg0 = reg.copy()
        reg = reg | SM          # Fahrbereich auf die Senke verbreitert (Mittellinie bleibt aus der DXF-Flaeche)
        # Guenter 23.12.: "Fahrspur im Bereich der Poller bis auf die Aussenkanten der Poller reduzieren"
        if PS is not None:
            yo, yu_ = PS['L'][:, :, 1].max(), PS['R'][:, :, 1].min()
            xa_, xb_ = min(PS['L'][:, :, 0].min(), PS['R'][:, :, 0].min()), max(PS['L'][:, :, 0].max(), PS['R'][:, :, 0].max())
            yy_, xx_ = np.mgrid[0:PH, 0:PW]; xm_, ym_ = xx_ - PW / 2, PH / 2 - yy_
            reg = reg & ~(SM & (xm_ >= xa_) & (xm_ <= xb_) & ((ym_ > yo) | (ym_ < yu_)))
        print('Senke tiefste Stelle mm', round(float(SK.min()), 2), 'Flaeche mm2', int(SM.sum()))
    # Poller (mm): 3 oben (Innenkante), 4 Mitte (mit Fahne), 6 unten (Aussenkante)
    pol = {k: S[k][:-1] for k in (3, 4, 6)}
    # An den Pollern durch die innere Gasse: Mitte zwischen Poller 3 (y -779,6) und 4 (y -839,6)
    gasseY = (-779.6 - 839.6) / 2
    gasseY2 = (-893.6 - 953.6) / 2
    if PS is not None:
        gasseY = (PS['L'][:, :, 1].min() + PS['Mitte'][:, :, 1].max()) / 2
        gasseY2 = (PS['Mitte'][:, :, 1].min() + PS['R'][:, :, 1].max()) / 2
    x0, x1 = -344.0, -112.0
    for i, (x, y) in enumerate(C):
        if -1000 < y < -700 and x0 - 260 < x < x1 + 260:
            w = 1.0 if x0 - 20 <= x <= x1 + 20 else max(0.0, 1 - (min(abs(x - x0), abs(x - x1)) - 20) / 240)
            w = w * w * (3 - 2 * w)
            C[i, 1] = y * (1 - w) + gasseY * w
    # glaetten und gleichmaessig neu abtasten (~2,8 Einheiten)
    tck, _ = splprep([C[::8, 0], C[::8, 1]], s=len(C[::8]) * 4.0, per=1)
    L = sum(np.hypot(*np.diff(np.array(splev(np.linspace(0, 1, 4000), tck)), axis=1)))
    n = int(L * E / 2.8)
    P = np.array(splev(np.linspace(0, 1, n, endpoint=False), tck)).T
    # Gnen54 22.12.: "Fahrtrichtung von links nach rechts. Gestartet wird auf Asphalt." Start/Ziel am Ende des Pollerkopfs
    # (x -192), Aufstellung links davon (Gassen und Asphalt vor den Pollern), Fahrtrichtung dort nach rechts (+x).
    xs = -192.0
    k = int(np.argmin(np.hypot(P[:, 0] - xs, P[:, 1] - gasseY)))
    P = np.roll(P, -k, axis=0)
    if P[1, 0] < P[0, 0]: P = np.roll(P[::-1], 1, axis=0)
    J = lambda x, y: (round(x * E, 2), round(-y * E, 2))
    pts = [[*J(x, y), int(i * 20 / n)] for i, (x, y) in enumerate(P)]
    dt = ndi.distance_transform_edt(reg0)   # halbe Breite wie vor der Senke (NPC-Linien, Boxengasse)
    hw = [dt[int(PH / 2 - y), int(PW / 2 + x)] * E for x, y in P]
    hw = [h for (x, y), h in zip(P, hw) if not (x0 - 280 < x < x1 + 280 and y < -650)]   # Poller-Gasse und Senke: Korridor zur Laufzeit
    halb = round(min(8.0, min(hw), 5.97), 2)   # 5,97 = schmalste Stelle der DXF am Start vor der Senke (NPC-Linien, Boxengasse unveraendert)
    if SV:
        seite, H, i0, i1, _, dmax = boxengasse(P, reg, SV)
        bpk, rand = bucht_tiefe(H, i0, i1, n, halb, dmax)
        pit = bpk > 0
        # Kacheln: die Gasse ist eine PIT-Kachel, sonst Stuecke von ~19 Punkten (START = Kachel 0)
        kach, tid, z = ['START'], 0, 0
        for i in range(n):
            if i and (pit[i] != pit[i - 1] or (not pit[i] and z >= 19)):
                kach.append('PIT' if pit[i] else 'STRAIGHT'); tid += 1; z = 0
            pts[i][2] = tid; z += 1
        print('Gasse', 'Seite', seite, 'Punkte', i0, '-', i1, 'Bucht max', bpk.max(), 'rand', round(rand, 2), 'Kacheln', len(kach))

    # Raster: Asphalt / Sand nach dem Druckbild
    def sand_aus_bild():
        m_ = cv2.imread(bild)
        hsv = cv2.cvtColor(cv2.GaussianBlur(m_, (0, 0), 8), cv2.COLOR_BGR2HSV)
        sd = ((hsv[..., 1] > 22) & (hsv[..., 0] < 35)).astype(np.uint8)
        sd = cv2.morphologyEx(sd, cv2.MORPH_OPEN, np.ones((21, 21), np.uint8))
        return cv2.morphologyEx(sd, cv2.MORPH_CLOSE, np.ones((41, 41), np.uint8))
    sand = druckdaten(bild, 'sand', sand_aus_bild)
    m = sand
    BXu, BYu = PW / 2 * E, PH / 2 * E
    rx0, ry0 = -math.ceil(BXu), -math.ceil(BYu)
    rnx, rny = int(2 * math.ceil(BXu) / RD) + 1, int(2 * math.ceil(BYu) / RD) + 1
    R = np.zeros((rny, rnx), np.uint8)
    for iy in range(rny):
        for ix in range(rnx):
            xu, yu = rx0 + ix * RD, ry0 + iy * RD
            xm, ym = xu / E, -yu / E
            c, r = int(PW / 2 + xm), int(PH / 2 - ym)
            if SV and 0 <= c < PW and 0 <= r < PH and SV['stegm'][r, c] and (reg[r, c] or SV['svc'][r, c]): R[iy, ix] = 4; continue
            if SV and 0 <= c < PW and 0 <= r < PH and SV['svc'][r, c]: R[iy, ix] = 3; continue
            if SK is not None and 0 <= c < PW and 0 <= r < PH and SM[r, c] and reg[r, c]: R[iy, ix] = 1; continue   # Senke: Asphalt
            if 0 <= c < PW and 0 <= r < PH and reg[r, c]:
                if -420 < xm < -100 and -1000 < ym < -740: R[iy, ix] = 1; continue   # Startbereich: Asphalt (Poller-Druck ist rot/weiss)
                mc, mr = int((xm + PW / 2) / PW * m.shape[1]), int((PH / 2 - ym) / PH * m.shape[0])
                R[iy, ix] = 2 if sand[min(mr, m.shape[0] - 1), min(mc, m.shape[1] - 1)] else 1
    baender = flatterbaender(reg, R, rx0, ry0) if SV else []
    # Guenter 23.12.: "Das Fahrzeug wird an der Innenkurve zu stark abgebremst ... der Bereich, wo das Abbremsen einsetzt, ist fuers
    # Durchfahren abseits der Spur zu frueh" (gilt fuer alle Naturboden-Stellen). Raster 5 = Auslauf neben Sand: sieht aus wie neben
    # der Bahn, bremst aber nicht (Griff wie Sand). Inseln (ringsum Bahn) bis zur halben Tiefe, sonst bis AUSLAUF_SAND Einheiten.
    Z = R == 0; ds = ndi.distance_transform_edt(R != 2); dz = ndi.distance_transform_edt(Z)
    lab, nl = ndi.label(Z); rand = np.zeros(nl + 1, bool)
    for k in np.unique(np.r_[lab[0], lab[-1], lab[:, 0], lab[:, -1]]): rand[k] = True
    tief = ndi.maximum(dz, lab, index=np.arange(nl + 1)); tief[0] = 0
    grenze = np.where(rand[lab], AUSLAUF_SAND, np.minimum(AUSLAUF_SAND * 2, tief[lab] * 0.5))
    aus = Z & (ds <= dz + 0.75) & (dz <= grenze)
    R[aus] = 5
    print('Sand-Auslauf Zellen', int(aus.sum()))
    Pu = np.array([J(x, y) for x, y in P], float)
    RH, RR, RS = relief(R, rx0, ry0, Pu)
    if SK is not None:
        fy_, fx_ = np.mgrid[0:RH.shape[0], 0:RH.shape[1]].astype(np.float32)
        mxS = (PW / 2 + (rx0 + fx_ * RELIEF['d']) / E).astype(np.float32); myS = (PH / 2 + (ry0 + fy_ * RELIEF['d']) / E).astype(np.float32)
        RH = RH + cv2.remap(SK.astype(np.float32), mxS, myS, cv2.INTER_LINEAR, borderValue=0) * E
    import base64
    RH2 = RH[::2, ::2]; hb = float(min(0.0, RH2.min())); SKA = 0.007
    rel = {'x0': rx0, 'y0': ry0, 'd': RELIEF['d'] * 2, 'nx': RH2.shape[1], 'ny': RH2.shape[0], 'skala': SKA, 'basis': round(hb, 4),
           'daten': base64.b64encode(np.clip(np.round((RH2 - hb) / SKA), 0, 255).astype(np.uint8).tobytes()).decode()}
    def rh(xu, yu):   # bilinear im feinen Feld
        fx, fy = (xu - rx0) / RELIEF['d'], (yu - ry0) / RELIEF['d']
        ix, iy = int(np.clip(np.floor(fx), 0, RH.shape[1] - 2)), int(np.clip(np.floor(fy), 0, RH.shape[0] - 2)); ux, uy = fx - ix, fy - iy
        return (RH[iy, ix] * (1 - ux) * (1 - uy) + RH[iy, ix + 1] * ux * (1 - uy) + RH[iy + 1, ix] * (1 - ux) * uy + RH[iy + 1, ix + 1] * ux * uy)
    gy, gx = np.gradient(RH, RELIEF['d'])
    def rn(xu, yu):
        ix = int(np.clip(round((xu - rx0) / RELIEF['d']), 0, RH.shape[1] - 1)); iy = int(np.clip(round((yu - ry0) / RELIEF['d']), 0, RH.shape[0] - 1))
        v = np.array([-gx[iy, ix], 1.0, -gy[iy, ix]]); return tuple(v / np.linalg.norm(v))
    print('Relief max', round(float(RH.max()), 3), 'min', round(float(RH.min()), 3), 'Rillen-Anteil', round(float((RR > 0.3).mean()), 3))
    flach = R.ravel(); rle = []; v = int(flach[0]); z = 0
    for a in flach:
        if a == v: z += 1
        else: rle += [v, z]; v = int(a); z = 1
    rle += [v, z]

    hind = [[list(J(x, y)) for x, y in pol[k]] for k in (3, 4, 6)]
    if PS is not None:
        hind = []
        for k in ('L', 'Mitte', 'R'):
            c_, _ = cv2.findContours(poller_maske(PS[k]).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
            c_ = cv2.approxPolyDP(max(c_, key=cv2.contourArea), 1.0, True)[:, 0, :]
            hind.append([list(J(px - PW / 2, PH / 2 - py)) for px, py in c_])
    # Stosskaesten (x, y Mitte, h 90 = laengs x, L laengs, B quer), Spitzen der Poller halb mitgenommen
    def kasten(xa, xb, ya, yb):
        (cx, cy) = J((xa + xb) / 2, (ya + yb) / 2)
        return {'x': cx, 'y': cy, 'h': 90, 'L': round((xb - xa) * E, 2), 'B': round((yb - ya) * E, 2)}
    kaesten = [kasten(-322, -214, -779.6, -752.6), kasten(-330, -205, -893.6, -839.6), kasten(-205, -98, -874.6, -858.6),
               kasten(-322, -214, -980.6, -953.6)]
    if PS is not None:
        bb = lambda T: (T[:, :, 0].min(), T[:, :, 0].max(), T[:, :, 1].min(), T[:, :, 1].max())
        lx0, lx1, ly0, ly1 = bb(PS['L']); rx0_, rx1_, ry0_, ry1_ = bb(PS['R'])
        dyM = POLLER_VERSATZ['Mitte']
        kaesten = [kasten(lx0 + 16, lx1 - 16, ly0, ly1), kasten(-330, -205, -893.6 + dyM, -839.6 + dyM), kasten(-205, -98, -874.6 + dyM, -858.6 + dyM),
                   kasten(rx0_ + 16, rx1_ - 16, ry0_, ry1_)]   # Spitzen der aeusseren Poller halb mitgenommen (wie bisher)
    # Startampel auf dem mittleren Poller (Kopf, x -300..-236), Fahrtrichtung -x -> f = (-1, 0) in JSON
    # Guenter 23.12.: "viel zu hoch, die kann gar kein Fahrer sehen" -> bodengleich an der Spitze des mittleren Pollers (x -112)
    sa = {'x': round(-105 * E, 2), 'y': round((866.6 - (POLLER_VERSATZ['Mitte'] if PS is not None else 0)) * E, 2), 'f': [1, 0], 'h': 0}   # Lampen nach links zur Aufstellung
    # Startaufstellung: Pole in der inneren Gasse an der Linie, dann abwechselnd aussen/innen nach hinten (-x, Asphalt)
    plaetze = []
    for j in range(8):
        y = gasseY if j % 2 == 0 else gasseY2
        x = -242 - j * 75 - (60 if j >= 2 else 0)      # Pole und Platz 2 in den Gassen, dahinter auf dem Asphalt
        plaetze.append(list(J(x, y)))

    d = {'name': 'InDeQ Gravel Park', 'quelle': 'strecke.dxf (InDeQ GravelStrecke, Gnen54), 3,00 x 2,00 m',
         'breiteMm': round(2 * halb / E, 1), 'halb': halb, 'kacheln': ['START'] + ['STRAIGHT'] * 19, 'pts': pts,
         'platteMm': [PW, PH], 'raster': {'x0': rx0, 'y0': ry0, 'd': RD, 'nx': rnx, 'ny': rny, 'rle': rle},
         'hindernisse': hind, 'kaesten': kaesten, 'startAmpel': sa, 'gitter': {'b': 0.372, 'linien': [], 'plaetze': plaetze},
         'druckbild': {'titel': 'InDeQ Gravel Park (eigene Matte)', 'quelle': 'Gnen54 (DXF/Fusion), Bodentexturen aus OmegaSim img/tex',
                       'autor': 'Gnen54 (Fusion: InDeQ GravelStrecke)', 'lizenz': 'Gnen54'}}
    if SV:
        V = SV['V']
        d.update({'kacheln': kach, 'boxBucht': 0.65, 'boxSeite': int(seite), 'buchtPkt': bpk.tolist(),
                  'relief': rel, 'steg': {'b': STEG_B, 'zeichnen': False, 'pts': [list(J(x, y)) for x, y in SV['steg']]}})
        # Guenter 23.12.: "Boxenampel ganz rechts am Ende des Servicebereichs mit Blick Richtung Nisse, sonst sieht Platz eins
        # die Ampel nicht"
        # Richtig gemeint (Nachfrage 23.12.): am Ende der Gasse hinter Platz 1 (Box vor der dritten Halle), rechts in Fahrtrichtung,
        # Lampen zu Platz 1
        d['steg']['ampelXY'] = list(J(*AMPEL_MM)); d['steg']['ampelBlick'] = list(J(*AMPEL_BLICK_MM))
        d['steg']['rotVor'] = ROT_VOR
        # Boxenfelder gelb gestrichelt wie Toerner (Laengs- und Querstriche, gemeinsame Kanten nur einmal)
        kanten = []
        for k in range(3):
            R4 = V[k][:4]
            for a in range(4):
                A, B = R4[a], R4[(a + 1) % 4]
                if not any(min(np.hypot(*(A - p)) + np.hypot(*(B - q)), np.hypot(*(A - q)) + np.hypot(*(B - p))) < 4 for p, q in kanten): kanten.append((A, B))
        d['baender'] = baender
        d['markierungen'] = [{'b': 0.372, 'farbe': [0.92, 0.78, 0.15], 'strich': [1.12, 0.74], 'immer': True, 'pts': [list(J(*A)), list(J(*B))]} for A, B in kanten]
    ziel = os.path.join(WURZEL, 'img', 'strecken')
    json.dump(d, open(os.path.join(ziel, 'gravelpark.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('Punkte', n, 'halb', halb, 'max', round(max(hw), 2), 'Raster', rnx, rny, 'Sand-Anteil', round((R == 2).sum() / max(1, (R > 0).sum()), 3))

    # Szene: Druckbild auf der ganzen DXF-Flaeche (Dreiecke aus dem Umriss), Poller als Kloetze
    BX, BY = BXu, BYu
    uv = lambda x, y: ((x + BX) / (2 * BX), (y + BY) / (2 * BY))
    Ec, I = [], []
    def ecke(x, y, h, nn=(0, 1, 0)):
        u, v = uv(x, y); Ec.append([x / 100, h / 100, y / 100, *nn, u, v]); return len(Ec) - 1
    flaeche = (reg | SV['svc']) if SV else reg
    cs, hier = cv2.findContours(flaeche.astype(np.uint8), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_SIMPLE)
    hier = hier[0]
    for ci, c in enumerate(cs):
        if hier[ci][3] != -1: continue
        ringe = [cv2.approxPolyDP(c, 1.2, True)[:, 0, :]]
        ch = hier[ci][2]
        while ch != -1:
            if cv2.contourArea(cs[ch]) > 40000: ringe.append(cv2.approxPolyDP(cs[ch], 1.2, True)[:, 0, :])
            ch = hier[ch][0]
        V = np.vstack(ringe).astype(np.float64); ends = np.cumsum([len(r) for r in ringe]).astype(np.uint32)
        # Gelaende: im Sand fein aufteilen (triangle), Ecken auf UEBER + Relief, Normalen aus dem Hoehenfeld
        Vu = np.array([J(px - PW / 2, PH / 2 - py) for px, py in V], float)
        seg, a0 = [], 0
        for e_ in ends:
            e_ = int(e_); seg += [[j, j + 1 if j + 1 < e_ else a0] for j in range(a0, e_)]; a0 = e_
        loecher = []
        for r_ in ringe[1:]:
            hm = np.zeros((PH, PW), np.uint8); cv2.fillPoly(hm, [r_.astype(np.int32)], 1)
            dd = ndi.distance_transform_edt(hm); yy, xx = np.unravel_index(np.argmax(dd), dd.shape)
            loecher.append(J(xx - PW / 2, PH / 2 - yy))
        A = {'vertices': Vu, 'segments': np.array(seg)}
        if loecher: A['holes'] = np.array(loecher, float)
        T1 = triangle.triangulate(A, 'pq25')
        cen = T1['vertices'][T1['triangles']].mean(axis=1)
        sandN = ndi.binary_dilation(R == 2, iterations=3)
        def nahSand(xu, yu):
            ix, iy = int(round((xu - rx0) / RD)), int(round((yu - ry0) / RD))
            return 0 <= ix < R.shape[1] and 0 <= iy < R.shape[0] and sandN[iy, ix]
        def inSenke(xu, yu):
            c_, r_ = int(PW / 2 + xu / E), int(PH / 2 + yu / E)
            return SK is not None and 0 <= c_ < PW and 0 <= r_ < PH and SM[r_, c_]
        T1['triangle_max_area'] = np.array([[0.4 if nahSand(*c_) else (1.2 if inSenke(*c_) else 60.0)] for c_ in cen])
        T2 = triangle.triangulate(T1, 'rpq25a')
        base = len(Ec)
        for xu, yu in T2['vertices']:
            Ec.append([xu / 100, (UEBER + rh(xu, yu)) / 100, yu / 100, *rn(xu, yu), *uv(xu, yu)])
        I += [base + int(t) for t in T2['triangles'].ravel()]
    nE, nI = len(Ec), len(I)
    # Poller: gegossener Beton (Guenter 23.12.: "duerfen nicht die Untergrundfarbe haben ... Betonfarben, muss erkennbar sein"),
    # eigene Textur beton.jpg (wiederholt, ~6 Einheiten je Kachel), Seiten mit echten Normalen
    TW = 6.0
    def becke(x, y, h, nn, u, v): Ec.append([x / 100, h / 100, y / 100, *nn, u / TW, v / TW]); return len(Ec) - 1
    # Senke: Poller stehen auf dem Senkenboden, Oberkante wie in PollerMitte.stl (z -3 mm unter der Platte)
    PT = (-3.0 * E + UEBER) if SK is not None else POLLER_H
    for T in (PS.values() if PS is not None else []):
        # Netz direkt aus der STL (abgerundete Kanten), weiche Normalen bis 50 Grad Knick, UV je nach Flaechenlage
        fn_ = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); fn_ /= np.maximum(np.linalg.norm(fn_, axis=1)[:, None], 1e-12)
        key = {}
        for ti in range(len(T)):
            for vi in range(3): key.setdefault(tuple(np.round(T[ti, vi], 3)), []).append(fn_[ti])
        for ti in range(len(T)):
            n0 = fn_[ti]; base = len(Ec)
            for vi in range(3):
                x, y, z = T[ti, vi]
                ns = [n for n in key[tuple(np.round(T[ti, vi], 3))] if np.dot(n, n0) > 0.64]
                nn = np.sum(ns, axis=0); nn /= np.linalg.norm(nn)
                xu, yu = J(x, y); hu = z * E + UEBER
                ax = np.argmax(np.abs(n0))
                u, v = (xu, yu) if ax == 2 else ((xu, hu) if ax == 1 else (yu, hu))
                # STL: x rechts, y oben (mm), z hoch -> Szene: (x, h, -y), Normale entsprechend
                Ec.append([xu / 100, hu / 100, yu / 100, float(nn[0]), float(nn[2]), float(-nn[1]), u / TW, v / TW])
            I += [base, base + 2, base + 1] if True else [base, base + 1, base + 2]
    for poly in (hind if PS is None else []):
        Pp = np.array(poly); top = []
        for x, y in Pp: top.append(becke(x, y, PT, (0, 1, 0), x, y))
        t = earcut.triangulate_float64(Pp.astype(np.float64), np.array([len(Pp)], np.uint32)); I += [top[int(a)] for a in t]
        cx, cy = Pp.mean(axis=0); s_ = 0.0
        for a in range(len(Pp)):
            b = (a + 1) % len(Pp); (xa, ya), (xb, yb) = Pp[a], Pp[b]
            l = math.hypot(xb - xa, yb - ya) or 1; nx_, ny_ = (yb - ya) / l, -(xb - xa) / l
            if nx_ * ((xa + xb) / 2 - cx) + ny_ * ((ya + yb) / 2 - cy) < 0: nx_, ny_ = -nx_, -ny_
            nn = (nx_, 0, ny_)
            za, zb = rh(xa, ya) + UEBER - 0.05, rh(xb, yb) + UEBER - 0.05
            q = [becke(xa, ya, za, nn, s_, za), becke(xb, yb, zb, nn, s_ + l, zb), becke(xb, yb, PT, nn, s_ + l, PT), becke(xa, ya, PT, nn, s_, PT)]
            I += [q[0], q[1], q[2], q[0], q[2], q[3]]; s_ += l
    I[nI:] = [i_ - nE for i_ in I[nI:]]   # Indizes je Teil ab dessen erster Ecke
    weitere = []   # (name, tex, ecke0, ecken, index0, indizes)
    def stl_teil(T, versatz, uvf, h0):
        # STL-Dreiecke direkt, weiche Normalen bis ~50 Grad Knick; uvf(xu, yu, hu, n0) -> (u, v)
        T = T.copy(); T[:, :, 0] += versatz[0]; T[:, :, 1] += versatz[1]
        fn_ = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); fn_ /= np.maximum(np.linalg.norm(fn_, axis=1)[:, None], 1e-12)
        key = {}
        for ti in range(len(T)):
            for vi in range(3): key.setdefault(tuple(np.round(T[ti, vi], 3)), []).append(fn_[ti])
        for ti in range(len(T)):
            n0 = fn_[ti]; base = len(Ec)
            for vi in range(3):
                x, y, z = T[ti, vi]
                ns = [n for n in key[tuple(np.round(T[ti, vi], 3))] if np.dot(n, n0) > 0.64]
                nn = np.sum(ns, axis=0); nn /= np.linalg.norm(nn)
                xu, yu = J(x, y); hu = z * E + h0
                u, v = uvf(xu, yu, hu, n0, x, y)
                Ec.append([xu / 100, hu / 100, yu / 100, float(nn[0]), float(nn[2]), float(-nn[1]), u, v])
            I.extend([base, base + 2, base + 1])
    def teil(name, tex, fn):
        e0, i0 = len(Ec), len(I); fn()
        I[i0:] = [i_ - e0 for i_ in I[i0:]]
        weitere.append((name, tex, e0, len(Ec) - e0, i0, len(I) - i0))
    nissen_k = []
    if os.path.isdir(NISSEN_DIR):
        def bodenmin(T, versatz):
            P_ = T.reshape(-1, 3)[:, :2] + versatz
            return min(rh(*J(x, y)) for x, y in P_[::4]) + UEBER - 0.04
        huetten = []
        for suf, vs, dreh in NISSEN:
            dach0 = stl_lesen(os.path.join(NISSEN_DIR, 'NisseDach' + suf + '.stl'))
            m0 = dach0.reshape(-1, 3)[:, :2].mean(0); t_ = math.radians(dreh)
            def tf(T, m0=m0, c_=math.cos(t_), s_=math.sin(t_)):
                T = T.copy(); dx, dy = T[:, :, 0] - m0[0], T[:, :, 1] - m0[1]
                T[:, :, 0] = m0[0] + c_ * dx - s_ * dy; T[:, :, 1] = m0[1] + s_ * dx + c_ * dy; return T
            dach = tf(dach0)
            xy = dach.reshape(-1, 3)[:, :2]; c0 = xy.mean(0); _, _, vt = np.linalg.svd(xy - c0, full_matrices=False)
            ax = vt[0] * np.sign(vt[0][1] or 1); h0 = bodenmin(dach, vs)
            huetten.append((suf, vs, dach, c0, ax, h0, tf))
            # Stosskasten der Halle (Laenge in Achsrichtung); JSON-Laengsrichtung (sin h, -cos h) = (ax_x, -ax_y)
            pr = (xy - c0) @ vt.T
            cx, cy = J(*(c0 + vs))
            nissen_k.append({'x': round(cx, 2), 'y': round(cy, 2), 'h': round(math.degrees(math.atan2(ax[0], ax[1])), 1),
                             'L': round(float(np.ptp(pr[:, 0])) * E, 2), 'B': round(float(np.ptp(pr[:, 1])) * E, 2)})
        def dach_netz():
            for suf, vs, dach, c0, ax, h0, tf in huetten:
                # Wellen quer zur Hallenachse (Bleche laufen ueber den Bogen): u entlang der Achse, v ueber Hoehe/Bogen
                stl_teil(dach, vs, lambda xu, yu, hu, n0, x, y, c0=c0, ax=ax: (float((np.array([x, y]) - c0) @ ax) / (4 * WELLE_MM),
                                                                         (hu + float((np.array([x, y]) - c0) @ np.array([ax[1], -ax[0]])) * E) / 9.0), h0)
        def front_netz():
            for suf, vs, dach, c0, ax, h0, tf in huetten:
                for nm, feld in NISSEN_TEILE.items():
                    T = tf(stl_lesen(os.path.join(NISSEN_DIR, 'Nisse' + nm + suf + '.stl')))
                    stl_teil(T, vs, lambda *a, feld=feld: ((feld + 0.5) / 4, 0.5), h0)
        teil('nissen', 2, dach_netz)
        teil('nissenfront', 3, front_netz)
        TB = bank_stl() if os.path.exists(os.path.join(NISSEN_DIR, 'PicknickBank.stl')) else bank_dreiecke(); hb = min(rh(*J(x, y)) for x, y in TB.reshape(-1, 3)[:, :2]) + UEBER - 0.02
        teil('bank', 5, lambda: stl_teil(TB, (0, 0), lambda xu, yu, hu, n0, x, y: ((xu + yu) / 4.0, hu / 4.0) if abs(n0[2]) < 0.5 else (xu / 4.0, yu / 4.0), hb))
        fl = os.path.join(NISSEN_DIR, 'Beachflag.stl')
        if os.path.exists(fl):
            T = stl_lesen(fl); T[:, :, 0] += BEACHFLAG_VERSATZ[0]; T[:, :, 1] += BEACHFLAG_VERSATZ[1]
            P_ = T.reshape(-1, 3); fc = P_[:, :2].mean(0)
            _, _, vt = np.linalg.svd(P_[:, :2] - fc, full_matrices=False); fa = vt[0]
            sa_ = (P_[:, :2] - fc) @ fa; s0, s1 = sa_.min(), sa_.max(); z0, z1 = P_[:, 2].min(), P_[:, 2].max()
            hf = bodenmin(T, (0, 0))
            teil('beachflag', 4, lambda: stl_teil(T, (0, 0), lambda xu, yu, hu, n0, x, y: (float(((np.array([x, y]) - fc) @ fa - s0) / (s1 - s0)),
                                                                                       float(1 - ((hu - hf) / E - z0) / (z1 - z0))), hf))
    assert len(Ec) < 65536
    zs = os.path.join(ziel, 'gravelparkmatte'); os.makedirs(zs, exist_ok=True)
    # Matte-Kopie: Sand ausgefahren (Rillen dunkler, Fahrspuren, Schattierung der Wellen); Original bleibt
    mh, mw = 2048, 4096
    mb = eigene_matte(reg, SV['svc'] if SV else np.zeros_like(reg), sand, P, SV['steg'] if SV else None, mw, mh)
    cc, rr_ = np.meshgrid(np.arange(mw), np.arange(mh))
    xu = (cc / mw * PW - PW / 2) * E; yu = -(PH / 2 - rr_ / mh * PH) * E
    mx, my = ((xu - rx0) / RELIEF['d']).astype(np.float32), ((yu - ry0) / RELIEF['d']).astype(np.float32)
    gyF, gxF = np.gradient(RH, RELIEF['d'])
    sh = np.clip(1.0 + (gxF * -0.6 + gyF * 0.6) * 2.2, 0.75, 1.25).astype(np.float32)
    dunkel = ndi.gaussian_filter(0.26 * RR + 0.13 * RS, 0.7).astype(np.float32)
    D = cv2.remap(dunkel, mx, my, cv2.INTER_LINEAR, borderValue=0); SH = cv2.remap(sh, mx, my, cv2.INTER_LINEAR, borderValue=1)
    fak = np.clip(SH * (1 - D), 0.4, 1.3)[..., None]
    braun = np.array([60, 85, 110], np.float32)    # BGR: dunkler, leicht feuchter Sand in den Rillen
    mb = mb * fak + braun * (D[..., None] * 0.35)
    cv2.imwrite(os.path.join(zs, 'matte.jpg'), np.clip(mb, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 90])
    open(os.path.join(zs, 'szene.bin'), 'wb').write(np.array(Ec, '<f4').tobytes() + np.array(I, '<u2').tobytes())
    from PIL import Image
    Image.open(os.path.join(ziel, '..', 'tex', 'beton.webp')).convert('RGB').save(os.path.join(zs, 'beton.jpg'), quality=88)
    teile = [{'name': 'matte', 'variante': 0, 'tex': 0, 'ecke0': 0, 'ecken': nE, 'index0': 0, 'indizes': nI, 'stufe': s} for s in ('q', 'p')]
    eP = weitere[0][2] if weitere else len(Ec); iP = weitere[0][4] if weitere else len(I)
    teile += [{'name': 'poller', 'variante': 0, 'tex': 1, 'ecke0': nE, 'ecken': eP - nE, 'index0': nI, 'indizes': iP - nI, 'stufe': s} for s in ('q', 'p')]
    for nm, tx, e0, ne, i0, ni in weitere:
        teile += [{'name': nm, 'variante': 0, 'tex': tx, 'ecke0': e0, 'ecken': ne, 'index0': i0, 'indizes': ni, 'stufe': s} for s in ('q', 'p')]
    texturen_neu(zs)
    if nissen_k:
        d['kaesten'] = d['kaesten'] + nissen_k
        json.dump(d, open(os.path.join(ziel, 'gravelpark.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    sz = {'v': 2, 'texturen': [{'datei': 'matte.jpg', 'wdh': False}, {'datei': 'beton.jpg', 'wdh': True}, {'datei': 'wellblech.jpg', 'wdh': True},
                               {'datei': 'nissen.jpg', 'wdh': False}, {'datei': 'beachflag.jpg', 'wdh': False}, {'datei': 'holz.jpg', 'wdh': True}], 'varianten': 1, 'teile': teile, 'ecken': len(Ec), 'indizes': len(I),
          'groesse': {'breite': 1, 'tiefe': 1, 'hoehe': 1}, 'dreiecke': {'q': len(I) // 3, 'p': len(I) // 3}}
    sz.update(d['druckbild'])
    json.dump(sz, open(os.path.join(zs, 'szene.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    print('Szene Ecken', len(Ec), 'Dreiecke', len(I) // 3)


if __name__ == '__main__':
    main(*sys.argv[1:4])
