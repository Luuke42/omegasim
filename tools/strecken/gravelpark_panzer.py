"""Panzerstrecke fuer den InDeQ Gravel Park (Gnen54, 25.12.2026). Aufruf: python3 gravelpark_panzer.py   (nach gravelpark_bau.py)

BESTELLT (Gnen54): "upgrade InDeQ Gravel Park um Panzerstrecke", "auf diesem Streckenteil soll es kein Reinbremsen ausserhalb der
Spur geben", "Gelaendestruktur mit tiefen Panzerspuren", "eventuell die komplette Panzerspur etwas tiefer legen".

Eingang: gravelpark_panzer.dxf (Spline 0 = Aussenkante, 1/2 = alte Bahnkante gestrichelt, 3 = Innenkante) und der Stand der Strecke
OHNE Panzerstrecke in panzer/*_basis.* . Darum beliebig oft aufrufbar. Nach einem neuen Lauf von gravelpark_bau.py (samt
toerner_baeume/toerner3_fuehrung) die Basis mit "python3 gravelpark_panzer.py basis" neu ablegen.
Ausgang (alles nur Zusatz, vorhandene Matte und Mittellinie bleiben unveraendert):
  raster   vergroessert; 6 = Panzerstrecke, 5 = ringsum Auslauf ohne Abseitsbremse (AUSLAUF Einheiten)
  relief   vergroessert; Panzerstrecke liegt um TIEFER unter der Matte, mit Wellen, Kuppen und Panzerspuren
  szene    zwei weitere Teile "matte" (q fein, p grob) mit eigener Textur panzer.jpg
  panzer   Mittellinie der Panzerstrecke (Karte, Selbsttest); Baeume und Flatterband im Weg entfernt
"""
import base64, gzip, json, math, os, sys
import numpy as np, cv2, triangle
from scipy import ndimage as ndi
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dxfread import lies
import gravelpark_beachflag, gravelpark_rueckwand
from gravelpark_bau import _textur, E, UEBER, WURZEL

HIER = os.path.dirname(os.path.abspath(__file__)); BASIS = os.path.join(HIER, 'panzer')
ZIEL = os.path.join(WURZEL, 'img', 'strecken'); ZS = os.path.join(ZIEL, 'gravelparkmatte')
DATEIEN = ((os.path.join(ZIEL, 'gravelpark.json'), 'gravelpark_basis.json.gz'), (os.path.join(ZS, 'szene.json'), 'szene_basis.json.gz'),
           (os.path.join(ZS, 'szene.bin'), 'szene_basis.bin.gz'))
AUSLAUF = 40.0        # Einheiten (~43 cm) rings um die Panzerstrecke ohne Abseitsbremse
TIEFER = 0.95         # Einheiten (~10 mm, 0,5 m im Original): so viel liegt die ganze Panzerstrecke tiefer
WALL, WALL_H = 3.0, 0.22    # Randstreifen (muss >= 2,9 bleiben: darunter taucht der Wiesenboden ab) mit aufgeworfenem Erdwall
BOESCHUNG = 4.2       # Breite der Boeschung
RAMPE = 13.0          # Laenge der Auffahrten zur alten Bahn
# Panzerspuren (Einheiten): Kettenmitte +-SPUR, Breite KETTE. Auf Rallye-Autos abgestimmt: ihre Raeder (+-1,45) laufen in beiden
# Kettenspuren, der Mittelsteg ist abgefahren (STEG), damit der Wagenboden frei bleibt.
SPUR, KETTE, STEG = 1.75, 1.7, 0.42
RILLE = 0.6           # 26.12.2026 (Gnen54): "noch etwas flacher, etwa um den gleichen Wert wie das letzte Mal" (vorher 0,8); 25.12.2026 BESTELLT (Gnen54) nach der Probefahrt: "die Tiefe der Spurrillen ungefaehr um ein Fuenftel reduzieren"
D = 0.25              # Rechenraster (Einheiten)
PX = 4096, 2048


def rle_auf(r):
    return np.repeat(np.array(r['rle'][0::2], np.uint8), r['rle'][1::2]).reshape(r['ny'], r['nx'])


def rle_zu(R):
    f = R.ravel(); g = np.flatnonzero(np.diff(f)) + 1; a = np.r_[0, g]; z = np.diff(np.r_[a, len(f)])
    return [int(v) for p in zip(f[a], z) for v in p]


def abtasten(P, s):
    L = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]; t = np.linspace(0, L[-1], max(2, int(L[-1] / s) + 1))
    return np.c_[np.interp(t, L, P[:, 0]), np.interp(t, L, P[:, 1])]


def main():
    d = json.loads(gzip.decompress(open(os.path.join(BASIS, DATEIEN[0][1]), 'rb').read()))
    sz = json.loads(gzip.decompress(open(os.path.join(BASIS, DATEIEN[1][1]), 'rb').read()))
    roh = gzip.decompress(open(os.path.join(BASIS, DATEIEN[2][1]), 'rb').read())
    S = [np.asarray(s, float) for s in lies(os.path.join(HIER, 'gravelpark_panzer.dxf'))[0]]
    spl = [s for s in S if len(s) > 5]                                      # Rahmenlinien weg
    U = lambda P: np.c_[P[:, 0] * E, -P[:, 1] * E]
    aussen, alt, innen = U(spl[0]), U(spl[1]), U(spl[-1])
    # Flaeche: Aussenkante + Innenkante, dazwischen an beiden Enden die alte Bahnkante (gestrichelt)
    naechst = lambda p: int(np.argmin(np.hypot(*(alt - p).T)))
    def stueck(a, b):
        i, j = naechst(a), naechst(b); return alt[i:j + 1] if i <= j else alt[j:i + 1][::-1]
    if np.hypot(*(aussen[0] - innen[0])) > np.hypot(*(aussen[0] - innen[-1])): innen = innen[::-1]
    poly = np.vstack([aussen, stueck(aussen[-1], innen[-1]), innen[::-1], stueck(innen[0], aussen[0])])
    x0, y0 = np.floor(poly.min(0) - AUSLAUF - 2); x1, y1 = np.ceil(poly.max(0) + AUSLAUF + 2)
    r0 = d['raster']; x0, y0 = min(x0, r0['x0']), min(y0, r0['y0']); x1, y1 = max(x1, r0['x0'] + r0['nx'] - 1), max(y1, r0['y0'] + r0['ny'] - 1)
    nx, ny = int(round((x1 - x0) / D)) + 1, int(round((y1 - y0) / D)) + 1
    pix = lambda P: np.round(np.c_[(P[:, 0] - x0) / D, (P[:, 1] - y0) / D] * 16).astype(np.int32)
    M = np.zeros((ny, nx), np.uint8); cv2.fillPoly(M, [pix(poly)], 1, cv2.LINE_8, 4)
    altF = np.zeros((ny, nx), np.uint8); cv2.fillPoly(altF, [pix(alt)], 1, cv2.LINE_8, 4)      # Innenseite der alten Bahnkante
    M[altF > 0] = 0
    # Abstand zu den Muendungen (alte Bahnkante) und zu den Wiesenkanten
    mue = np.ones((ny, nx), np.uint8)
    for q in (stueck(aussen[-1], innen[-1]), stueck(innen[0], aussen[0])): cv2.polylines(mue, [pix(q)], False, 0, 1, cv2.LINE_8, 4)
    dm = ndi.distance_transform_edt(mue) * D
    kan = np.ones((ny, nx), np.uint8)
    for q in (aussen, innen): cv2.polylines(kan, [pix(q)], False, 0, 1, cv2.LINE_8, 4)
    dk = ndi.distance_transform_edt(kan) * D
    # Mittellinie: Mitte zwischen Aussen- und Innenkante (Bogenlaengen einander zugeordnet), Enden bis an die alte Bahn
    A, I = abtasten(aussen, 1.0), abtasten(innen, 1.0)
    C, j = [], 0
    for a in A:
        k = j + int(np.argmin(np.hypot(*(I[j:j + 60] - a).T))); j = k; C.append((a + I[k]) / 2)
    mitten = [stueck(innen[0], aussen[0]), stueck(aussen[-1], innen[-1])]
    C = np.array(C); mm = [abtasten(m, 1.0)[len(abtasten(m, 1.0)) // 2] for m in mitten]
    halt = np.hypot(*(C - mm[0]).T) > 28, np.hypot(*(C - mm[1]).T) > 28
    i0 = int(np.argmax(halt[0])); i1 = len(C) - int(np.argmax(halt[1][::-1]))
    C = np.vstack([mm[0], C[i0:i1], mm[1]]); C = abtasten(C, 1.5)
    C = np.c_[ndi.gaussian_filter1d(C[:, 0], 7, mode='nearest'), ndi.gaussian_filter1d(C[:, 1], 7, mode='nearest')]
    for e0, e1, ins in ((0, 6, 0), (-1, -7, len(C))):
        v = C[e0] - C[e1]; v /= np.hypot(*v); C = np.insert(C, 0 if ins == 0 else len(C), [C[e0] + v * k for k in ((45, 30, 15) if ins == 0 else (15, 30, 45))], axis=0)
    C = abtasten(C, 1.0); n = len(C)
    t = np.gradient(C, axis=0); t /= np.hypot(*t.T)[:, None]; N = np.c_[-t[:, 1], t[:, 0]]
    # ---- Hoehenfeld ----
    rng = np.random.default_rng(2512)
    def rausch(s, ab=2.2):
        w = ndi.gaussian_filter(rng.standard_normal((ny // 4 + 1, nx // 4 + 1)), s / D / 4); w = cv2.resize(w, (nx, ny), interpolation=cv2.INTER_CUBIC); return np.clip(w / (ab * w.std()), -1, 1)
    # Bodenwellen und Kuppen quer zur Fahrt: Weg je Zelle aus dem naechsten Mittellinienpunkt
    lin = np.ones((ny, nx), np.uint8); idx = np.zeros((ny, nx), np.int32)
    ci = np.clip(np.round((C - [x0, y0]) / D).astype(int), 0, [nx - 1, ny - 1]); lin[ci[:, 1], ci[:, 0]] = 0; idx[ci[:, 1], ci[:, 0]] = np.arange(n)
    ii = ndi.distance_transform_edt(lin, return_distances=False, return_indices=True); weg = idx[ii[0], ii[1]].astype(float)
    weg = ndi.gaussian_filter(weg, 2.0 / D)
    phase = 2.0 * rausch(16)
    welle = 0.16 * np.sin(weg / 27.0 * 2 * np.pi + phase) + 0.11 * np.sin(weg / 11.5 * 2 * np.pi + 1.7 * phase)
    kuppe = sum(h * np.exp(-((weg - f * n) / b) ** 2) for f, h, b in ((0.17, 0.42, 9), (0.33, -0.30, 11), (0.47, 0.50, 10), (0.62, 0.40, 8), (0.665, 0.40, 8), (0.83, -0.28, 12)))
    # Panzerspuren: Ueberfahrten mit Versatz, die sich kreuzen; tief eingefahren, Raender leicht aufgeworfen
    tief, wulst, nassF, kette = np.zeros((ny, nx)), np.zeros((ny, nx)), np.zeros((ny, nx), np.float32), np.zeros((ny, nx), np.float32)
    for off, amp, ti in ((0.0, 3.2, 0.80), (-7.5, 4.0, 0.62), (8.0, 4.0, 0.60), (0.0, 12.0, 0.40), (-1.0, -12.0, 0.36)):
        sch = ndi.gaussian_filter1d(rng.standard_normal(n), 15, mode='nearest'); sch /= np.abs(sch).max()
        q = off + amp * (np.sin(np.arange(n) / n * 2 * np.pi * (2 if abs(amp) > 5 else 1.5)) * (0.9 if abs(amp) > 5 else 0) + sch * (0.15 if abs(amp) > 5 else 1))
        L = C + N * q[:, None]; tl = np.gradient(L, axis=0); tl /= np.hypot(*tl.T)[:, None]; nl = np.c_[-tl[:, 1], tl[:, 0]]
        mod = np.clip(0.86 + 0.35 * rausch(7), 0.6, 1.1)
        im = np.ones((ny, nx), np.uint8); cv2.polylines(im, [pix(L)], False, 0, 1, cv2.LINE_8, 4); dl = ndi.distance_transform_edt(im) * D
        o = np.abs(dl - SPUR)                                               # Abstand zur Kettenmitte
        w = np.clip((KETTE / 2 + 0.32 - o) / 0.64, 0, 1); rinne = w * w * (3 - 2 * w)
        steg = np.clip((SPUR - dl) / 0.5, 0, 1) * (1 - rinne) * STEG        # Mittelsteg abgefahren
        tief = np.maximum(tief, (np.maximum(rinne, steg)) * ti * mod)
        r_ = np.exp(-((dl - SPUR - KETTE / 2 - 0.75) / 0.42) ** 2); wulst = np.maximum(wulst, r_ * ti * 0.24)
        nassF = np.maximum(nassF, (rinne * ti).astype(np.float32))
        # Kettenabdruecke (nur Bild): Querrippen je 0,62 Einheiten
        lp = np.ones((ny, nx), np.uint8); k2 = np.zeros((ny, nx), np.int32); Lf = abtasten(L, 0.2)
        c2 = np.clip(np.round((Lf - [x0, y0]) / D).astype(int), 0, [nx - 1, ny - 1]); lp[c2[:, 1], c2[:, 0]] = 0; k2[c2[:, 1], c2[:, 0]] = np.arange(len(Lf))
        jj = ndi.distance_transform_edt(lp, return_distances=False, return_indices=True); s_ = k2[jj[0], jj[1]] * 0.2
        kette = np.maximum(kette, (rinne * ti / 0.8 * (0.5 + 0.5 * np.sin(s_ / 1.0 * 2 * np.pi))).astype(np.float32))
    wulst *= 1 - np.clip(tief / 0.12, 0, 1)
    tief *= RILLE; wulst *= RILLE                                           # nur die Rillen, nicht die Tieferlegung
    glatt = lambda v: np.clip(v, 0, 1) ** 2 * (3 - 2 * np.clip(v, 0, 1))
    b = glatt((dk - WALL) / BOESCHUNG); a = glatt((dm - 1.0) / RAMPE)
    grund = -TIEFER + welle + kuppe + 0.10 * rausch(3.0) + 0.035 * rausch(0.8) - tief + wulst
    grund = np.minimum(grund, -0.10)                                        # nie hoeher als die Umgebung
    wall = WALL_H * np.sin(np.pi * np.clip(dk / (WALL + 1.2), 0, 1)) ** 2 * (0.75 + 0.35 * rausch(3.5))
    H = a * (b * grund + (1 - b) * wall) * M
    H = np.where((dk < WALL) & (M > 0), np.maximum(H, 0), H)
    print('Panzerstrecke Laenge m', round(n / E / 1000, 2), 'Hoehe', round(H.min(), 2), round(H.max(), 2), 'Mittel', round(H[M > 0].mean(), 2))
    # ---- Raster ----
    nX, nY = int(x1 - x0) + 1, int(y1 - y0) + 1
    R = np.zeros((nY, nX), np.uint8); ox, oy = int(r0['x0'] - x0), int(r0['y0'] - y0)
    R[oy:oy + r0['ny'], ox:ox + r0['nx']] = rle_auf(r0)
    st = int(round(1 / D)); m1, a1 = M[::st, ::st][:nY, :nX], altF[::st, ::st][:nY, :nX]
    nah = (ndi.distance_transform_edt(M == 0) * D)[::st, ::st][:nY, :nX]
    frei = (R == 0) | (R == 5)
    R[(R == 0) & (a1 == 0) & (nah <= AUSLAUF)] = 5
    R[frei & (m1 > 0)] = 6
    # Fuge zwischen DXF-Kante und altem Raster an den Muendungen: keine 0-Zellen stehen lassen
    dm1 = dm[::st, ::st][:nY, :nX]; R[(R == 0) & (dm1 < 3) & (nah < 3)] = 6
    d['raster'] = {'x0': int(x0), 'y0': int(y0), 'd': 1.0, 'nx': nX, 'ny': nY, 'rle': rle_zu(R)}
    # ---- Relief (0,5 Einheiten, uint8) ----
    l0 = d['relief']; h0 = np.frombuffer(base64.b64decode(l0['daten']), np.uint8).reshape(l0['ny'], l0['nx']) * l0['skala'] + l0['basis']
    h0 = np.where(np.abs(h0) < l0['skala'] * 0.6, 0, h0)
    F = H[::2, ::2].copy(); fx, fy = int(round((l0['x0'] - x0) / 0.5)), int(round((l0['y0'] - y0) / 0.5))
    F[fy:fy + l0['ny'], fx:fx + l0['nx']] = np.where(M[::2, ::2][fy:fy + l0['ny'], fx:fx + l0['nx']] > 0, F[fy:fy + l0['ny'], fx:fx + l0['nx']], h0)
    lo, hi = float(F.min()), float(F.max()); sk = (hi - lo) / 254; sk = -lo / math.ceil(-lo / sk)      # 0 genau darstellbar
    # Kasten der Startsenke wie vfGpReliefDekodieren (dort bleibt die feine Absenkung der Wiese), auf ganze Zellen erweitert
    ys, xs = np.nonzero(h0 < -0.02); sen = [l0['x0'] + (xs.min() - 1) * 0.5, l0['x0'] + (xs.max() + 1) * 0.5, l0['y0'] + (ys.min() - 1) * 0.5, l0['y0'] + (ys.max() + 1) * 0.5]
    d['relief'] = {'x0': int(x0), 'y0': int(y0), 'd': 0.5, 'nx': F.shape[1], 'ny': F.shape[0], 'skala': sk, 'basis': lo,
                   'senke': [math.floor(sen[0]), math.ceil(sen[1]), math.floor(sen[2]), math.ceil(sen[3])],
                   'daten': base64.b64encode(np.clip(np.round((F - lo) / sk), 0, 255).astype(np.uint8).tobytes()).decode()}
    # ---- Baeume, Flatterband, Hallen ----
    dt = ndi.distance_transform_edt(M == 0) * D
    def ab(x, y):
        c, r = int(round((x - x0) / D)), int(round((y - y0) / D)); return dt[r, c] if 0 <= c < nx and 0 <= r < ny else 99.0
    weg_, da = [q for q in d['baeume'] if ab(q[0], q[1]) < 7], [q for q in d['baeume'] if ab(q[0], q[1]) >= 7]
    # gefaellte Baeume ausserhalb der Panzerstrecke wieder aufstellen (dichterer Waldrand)
    neu = 0
    for q in weg_:
        for _ in range(400):
            k = rng.integers(len(A)); v = A[k] - I[np.argmin(np.hypot(*(I - A[k]).T))]; v /= np.hypot(*v) or 1; p = A[k] + v * rng.uniform(12, 60) + rng.normal(0, 4, 2)
            if ab(*p) > 11 and p[1] < 60 and min(math.hypot(p[0] - e[0], p[1] - e[1]) for e in da) > 8: da.append([round(float(p[0]), 1), round(float(p[1]), 1), q[2]]); neu += 1; break
    print('Baeume im Weg', len(weg_), 'neu gesetzt', neu, 'gesamt', len(da)); d['baeume'] = da
    bd = []
    for k in d['baender']:
        akt = []
        for q in k + [None]:
            if q is None or ab(*q) < 1.5:
                if len(akt) >= 3: bd.append(akt)
                akt = []
            else: akt.append(q)
    print('Flatterband Knoten', sum(map(len, d['baender'])), '->', sum(map(len, bd))); d['baender'] = bd
    for k in d['kaesten']:
        w = math.radians(k['h']); f, q = np.array([math.sin(w), -math.cos(w)]), np.array([math.cos(w), math.sin(w)])
        m_ = min(ab(*(np.array([k['x'], k['y']]) + f * k['L'] / 2 * a_ + q * k['B'] / 2 * b_)) for a_ in (-1, 0, 1) for b_ in (-1, 0, 1))
        if m_ < 6: print('  Kasten nah an der Panzerstrecke:', k, 'Abstand', round(float(m_), 2))
    d['panzer'] = {'mitte': [[round(float(x), 1), round(float(y), 1)] for x, y in C[::3]], 'quelle': 'gravelpark_panzer.dxf (Gnen54, 25.12.2026)'}
    json.dump(d, open(DATEIEN[0][0], 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    # ---- Netz ----
    gy, gx = np.gradient(H, D)
    bx0, by0 = poly.min(0) - 1; bx1, by1 = poly.max(0) + 1
    def feld(G, P): return ndi.map_coordinates(G.astype(np.float32), [(P[:, 1] - y0) / D, (P[:, 0] - x0) / D], order=1, mode='nearest')
    # Umriss 0,6 in die alte Bahn hinein (keine Fuge an den Muendungen), dort knapp unter der alten Matte
    MB = M | ((ndi.distance_transform_edt(M == 0) * D < 0.8) & (altF > 0)).astype(np.uint8)
    MB = ndi.binary_fill_holes(MB).astype(np.uint8)
    cs, _ = cv2.findContours(MB, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); c = max(cs, key=cv2.contourArea)[:, 0, :].astype(float) * D + [x0, y0]
    ring = abtasten(np.vstack([c, c[:1]]), 1.3)[:-1]; ring = np.c_[ndi.gaussian_filter1d(ring[:, 0], 0.8, mode='wrap'), ndi.gaussian_filter1d(ring[:, 1], 0.8, mode='wrap')]
    seg = np.c_[np.arange(len(ring)), np.roll(np.arange(len(ring)), -1)]
    kr = ndi.gaussian_filter(np.abs(ndi.laplace(ndi.gaussian_filter(H, 1.0))) / D ** 2, 2)
    def netz(fein, grob):
        T = triangle.triangulate({'vertices': ring, 'segments': seg}, 'pq28a3')
        for _ in range(2):
            z = T['vertices'][T['triangles']].mean(1); T['triangle_max_area'] = np.interp(feld(kr, z), [0.12, 0.7], [grob, fein])[:, None]
            T = triangle.triangulate(T, 'rpq28a')
        V, J = T['vertices'], T['triangles']
        h = feld(H, V); n_ = np.c_[-feld(gx, V), np.ones(len(V)), -feld(gy, V)]; n_ /= np.linalg.norm(n_, axis=1)[:, None]
        inn = feld(altF, V) > 0.5
        e = np.c_[V[:, 0] / 100, (UEBER + h - 0.03 * inn) / 100, V[:, 1] / 100, n_, (V[:, 0] - bx0) / (bx1 - bx0), (V[:, 1] - by0) / (by1 - by0)]
        # Umlaufsinn wie die vorhandene Matte (Kreuzprodukt nach oben/unten gleich)
        return e.astype('<f4'), J
    nEck, nInd = sz['ecken'], sz['indizes']; e0 = np.frombuffer(roh, '<f4', nEck * 8).reshape(-1, 8).copy(); gravelpark_beachflag.anpassen(sz, e0, ZS); i0_ = np.frombuffer(roh, '<u2', nInd, nEck * 32)
    ny_ = lambda e, J: np.cross(e[J[:, 1], :3] - e[J[:, 0], :3], e[J[:, 2], :3] - e[J[:, 0], :3])[:, 1]
    mt = sz['teile'][0]; vz = np.sign(np.median(ny_(e0, i0_[:mt['indizes']].reshape(-1, 3).astype(int))))
    Ec, Ix, eZ, iZ = [e0], [i0_], nEck, nInd
    rw, ri = gravelpark_rueckwand.bauen(sz, e0, d['kaesten'], i0_); tn = next(t['tex'] for t in sz['teile'] if t['name'] == 'nissen')
    sz['teile'] += [{'name': 'nissenrueck', 'variante': 0, 'tex': tn, 'ecke0': eZ, 'ecken': len(rw), 'index0': iZ, 'indizes': len(ri), 'stufe': s_} for s_ in ('q', 'p')]
    Ec.append(rw); Ix.append(ri); eZ += len(rw); iZ += len(ri)
    for s_ in ('q', 'p'): sz['dreiecke'][s_] += len(ri) // 3
    sz['texturen'].append({'datei': 'panzer.jpg', 'wdh': False}); tx = len(sz['texturen']) - 1
    for stufe, fein, grob in (('q', 0.28, 2.2), ('p', 1.1, 3.5)):
        e, J = netz(fein, grob); assert len(e) < 65536
        if np.sign(np.median(ny_(e, J))) != vz: J = J[:, ::-1]
        sz['teile'].append({'name': 'matte', 'variante': 0, 'tex': tx, 'ecke0': eZ, 'ecken': len(e), 'index0': iZ, 'indizes': int(J.size), 'stufe': stufe, 'glatt': True})
        Ec.append(e); Ix.append(J.ravel().astype('<u2')); eZ += len(e); iZ += J.size; sz['dreiecke'][stufe] += len(J)
        print('Netz', stufe, 'Ecken', len(e), 'Dreiecke', len(J))
    sz['ecken'], sz['indizes'] = int(eZ), int(iZ)
    open(DATEIEN[2][0], 'wb').write(b''.join(x.tobytes() for x in Ec + Ix)); json.dump(sz, open(DATEIEN[1][0], 'w', encoding='utf-8'), ensure_ascii=False)
    # ---- Bild ----
    mw, mh = PX; gw, gh = 4096, int(round(4096 * (by1 - by0) / (bx1 - bx0)))       # quadratisch zeichnen, dann stauchen
    X, Y = np.meshgrid(np.arange(gw, dtype=np.float32), np.arange(gh, dtype=np.float32))
    mx, my = (bx0 + X / gw * (bx1 - bx0) - x0) / D, (by0 + Y / gh * (by1 - by0) - y0) / D
    G = lambda F_: cv2.remap(F_.astype(np.float32), mx.astype(np.float32), my.astype(np.float32), cv2.INTER_CUBIC)[..., None]
    erde = _textur('rallye/erde.webp', gw, gh, 110, 3, (0.92, 0.98, 1.02), 0.85); scho = _textur('rallye/schotter.webp', gw, gh, 90, 4, (0.95, 1.0, 1.04), 0.8)
    wiese = _textur('rallye/wiese.webp', gw, gh, 100, 1, (0.78, 0.86, 0.86))
    fl = G(rausch(5)) * 0.5 + 0.5; o = erde * (0.62 + 0.3 * fl) + scho * (0.38 - 0.3 * fl)
    schlamm = np.array([34, 50, 68], np.float32)                                    # BGR: nasser Lehm
    ns = np.clip(G(ndi.gaussian_filter(nassF, 1)) / 0.62, 0, 1); o = o * (1 - 0.62 * ns) + schlamm * 0.62 * ns
    lache = np.clip((G(rausch(6)) - 0.35) * 4, 0, 1) * np.clip((ns - 0.8) * 5, 0, 1); o = o * (1 - 0.55 * lache) + np.array([62, 60, 56], np.float32) * 0.55 * lache
    o *= 1 - 0.30 * np.clip(G(kette), 0, 1) * (1 - lache)
    wl = np.clip(1 - G(dk) / 3.4, 0, 1) * np.clip(G(dm) / 6 - 0.4, 0, 1) * np.clip(0.55 + 0.7 * G(rausch(1.6)), 0, 1); o = o * (1 - wl) + wiese * wl   # Grasnarbe am Erdwall
    hell = np.array([95, 128, 150], np.float32); mu = np.clip(1 - G(dm) / 9, 0, 1); o = o * (1 - 0.35 * mu) + hell * 0.35 * mu                        # Uebergang zum Sand/Staub
    # Licht der Neigung wie VF_U3_SONNE (60q), Teil "glatt": der Bodenshader rechnet dort eben, sonst saehe man die Dreiecke
    sg, ng = 0.35088 * -G(gx) + 0.902262 + 0.250628 * -G(gy), np.sqrt(1 + G(gx) ** 2 + G(gy) ** 2)
    sh = np.clip(0.30 + 0.70 * np.maximum(sg / ng, 0) / 0.902262, 0.3, 1.3); mulde = np.clip(1 + 0.42 * G(H - ndi.gaussian_filter(H, 1.4 / D)), 0.65, 1.2)
    o = np.clip(o * sh * mulde, 0, 255)
    o = cv2.resize(o.astype(np.float32), (mw, mh), interpolation=cv2.INTER_AREA)
    # unbenutzte Flaeche einfarbig (kleine Datei)
    fl_ = cv2.resize(cv2.dilate(MB, np.ones((25, 25), np.uint8))[int((by0 - y0) / D):int((by1 - y0) / D), int((bx0 - x0) / D):int((bx1 - x0) / D)], (mw, mh), interpolation=cv2.INTER_NEAREST)
    o[fl_ == 0] = o[fl_ > 0].mean(0)
    cv2.imwrite(os.path.join(ZS, 'panzer.jpg'), o.astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 88])
    if os.environ.get('PROBE'): np.savez(os.environ['PROBE'], H=H, M=M, R=R, C=C, x0=x0, y0=y0)


if __name__ == '__main__':
    if sys.argv[1:] == ['basis']:
        if 'panzer' in json.load(open(DATEIEN[0][0], encoding='utf-8')): sys.exit('Die Strecke enthaelt die Panzerstrecke schon: erst gravelpark_bau.py laufen lassen.')
        for a, b in DATEIEN: open(os.path.join(BASIS, b), 'wb').write(gzip.compress(open(a, 'rb').read(), 9, mtime=0))
    main()
