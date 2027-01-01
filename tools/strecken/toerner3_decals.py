"""Decals des InDeQ-Rings (Gnen54, 18.12.2026): Bandenwerbung und Apex-Tyres-Bruecke.

Fusion exportiert Decals nicht ins OBJ. Gnen54 hat die Bilder und eine Seitenansicht der Bande mit Massen geliefert
(Quelle tools/strecken/toerner3_decals/, Masse aus der Seitenansicht der Banden von Gnen54):
- Bande: Ansicht von der Start-Ziel-Seite (+Y), Masse waagerecht = Fusion-X ab der Bandenkante X0 (X = X0 - e).
  Mitten: By Ingo Toerner 187,435 mm, Omega Sim 362,5 mm, 3D Druck Ries 482,5 mm, Apex Radial 672,5 mm (markenfrei).
  Hoehe Mitte 10,25 mm. Breiten aus der Ansicht abgemessen.
- Reifenbruecke (Apex Tyres): Frontansicht (Bild 1280x720, Bruecke px 55..1192 x 230..471 = 554,5 x 118,1 mm) auf beide Aussenseiten,
  jeweils lesbar.
Aufruf aus toerner3_fusion.py.
"""
import os
import numpy as np
from PIL import Image

QUELLE = os.path.join(os.path.dirname(__file__), 'toerner3_decals')
BANDE_X0 = -238.1          # Fusion-X der Bandenkante links in der Ansicht (aus den Bandenhaltern abgeleitet)
BANDE_FARBE = (246, 246, 243)
BANDE_DECALS = [           # Datei, Mitte e (mm), Breite (mm), Hoehe Mitte (mm)
    ('byToerner.png', 187.435, 118.0, 10.25),
    ('OmegaSim.png', 362.5, 64.0, 10.25),
    ('3D-Ries.png', 482.5, 72.0, 10.25),
    ('Apex-Radial.png', 672.5, 65.0, 10.25),
]
# Normale der Decals nach oben geneigt: senkrechte Flaechen auf der Schattenseite waren sonst fast schwarz (Westseite der Bruecke).
NX, NH = 0.45, 0.89
BRUECKE = {'datei': 'ApexBruecke.png', 'px': (55, 1193, 230, 472), 'farbe': (161, 159, 165)}


def _textur(quelle, ziel, groesse, farbe, crop=None):
    im = Image.open(quelle).convert('RGBA')
    if crop: im = im.crop(crop)
    else:
        a = np.array(im); m = (a[:, :, 3] > 20) & (a[:, :, :3].astype(int).sum(2) < 740)
        ys, xs = np.where(m)
        if len(xs): im = im.crop((max(0, xs.min() - 2), max(0, ys.min() - 2), min(im.width, xs.max() + 3), min(im.height, ys.max() + 3)))
    grund = Image.new('RGBA', im.size, farbe + (255,))
    grund.alpha_composite(im)
    asp = im.width / im.height
    grund.convert('RGB').resize(groesse, Image.LANCZOS).save(ziel)
    return asp


def bauen(V, gruppen, ziel, nach_json):
    """nach_json(X, Y, Z) -> (x, y, h) JSON. Liefert [(textur-datei, ecken-array)]."""
    teile = []
    # --- Bande: Aussenflaeche (+Y) je X ---
    # Aussenflaechen (+Y) beider Bandenkoerper, Y(X) als Huellkurve linear interpoliert
    kurven = []
    for g in gruppen:
        if g['name'].split(' (')[0] != 'Bande' or not g['f']: continue
        pts = []
        for (a_, b_, c_) in g['f']:
            pa, pb, pc = V[a_], V[b_], V[c_]
            nF = np.cross(pb - pa, pc - pa); l = np.linalg.norm(nF)
            if l > 1e-12 and nF[1] / l > 0.5 and abs(nF[2]) / l < 0.5: pts += [pa[:2], pb[:2], pc[:2]]
        if pts:
            Q = np.array(pts); o = np.argsort(Q[:, 0]); kurven.append((Q[o, 0], Q[o, 1]))
    def y_aussen(x):
        w = [float(np.interp(x, X, Y)) for X, Y in kurven if X[0] - 1 <= x <= X[-1] + 1]
        return max(w) if w else None
    for k, (datei, e, breite, zm) in enumerate(BANDE_DECALS):
        tex = 'decal_%d.png' % k
        asp = _textur(os.path.join(QUELLE, datei), os.path.join(ziel, tex), (1024, 128), BANDE_FARBE)
        hoehe = breite / asp
        xc = BANDE_X0 - e; N = 12; E = []
        reihe = []
        for j in range(N + 1):
            x = xc + breite / 2 - breite * j / N          # Ansicht von +Y: links = groesseres X
            y = y_aussen(x)
            if y is None: reihe = None; break
            reihe.append((x, y + 0.3, j / N))
        if not reihe: print('Decal', datei, 'ausserhalb der Bande'); continue
        for j in range(N):
            (x0, y0, u0), (x1, y1, u1) = reihe[j], reihe[j + 1]
            t = np.array([x1 - x0, y1 - y0]); t /= np.linalg.norm(t) + 1e-9
            nF = np.array([t[1], -t[0]])                     # Fusion-Normale nach +Y
            if nF[1] < 0: nF = -nF
            ecke = lambda x, y, z, u, v: [*nach_json(x, y, z), u, v]
            A = ecke(x0, y0, zm + hoehe / 2, u0, 0); Bb = ecke(x1, y1, zm + hoehe / 2, u1, 0)
            C = ecke(x1, y1, zm - hoehe / 2, u1, 1); D = ecke(x0, y0, zm - hoehe / 2, u0, 1)
            nJ = (nF[0] * NX, NH, -nF[1] * NX)              # JSON (x, h, y) mit y = -Y, nach oben geneigt (s. NX)
            for q in (A, Bb, C, A, C, D, A, C, Bb, A, D, C):   # zweiseitig
                x_, y_, h_, u, v = q
                E.append([x_ / 100, h_ / 100, y_ / 100, nJ[0], nJ[1], nJ[2], u, v])
        teile.append((tex, np.array(E, '<f4')))
        print('Decal', datei, 'X', round(xc, 1), 'Breite', breite, 'Hoehe', round(hoehe, 1))
    # --- Reifenbruecke (Apex Tyres): Aussenseiten ---
    x0p, x1p, y0p, y1p = BRUECKE['px']
    _textur(os.path.join(QUELLE, BRUECKE['datei']), os.path.join(ziel, 'decal_bruecke.png'), (1024, 256), BRUECKE['farbe'], crop=(x0p, y0p, x1p, y1p))
    # Westseite: Gnen54 hat dort einen eigenen DecalTraeger (dunkel, 5 mm in Y versetzt) - das Decal kommt auf ihn, nach seinen
    # Massen. Ostseite: Aussenflaeche von DB-BrueckeRechts (Bild lesbar gespiegelt eingesetzt).
    def flaechen(namen, nx_vz):
        G = [g for g in gruppen if g['name'].split(' (')[0] in namen and g['f']]
        alle = np.vstack([V[np.unique(np.array(g['f']))] for g in G])
        xa = alle[:, 0].min() if nx_vz < 0 else alle[:, 0].max()
        T = []
        for g in G:
            for (a, b, c) in g['f']:
                pa, pb, pc = V[a], V[b], V[c]
                nF = np.cross(pb - pa, pc - pa); l = np.linalg.norm(nF)
                if l < 1e-12 or abs(nF[0]) / l < 0.95: continue
                if all(abs(p[0] - xa) < 1.0 for p in (pa, pb, pc)): T.append((pa, pb, pc))
        return T, alle[:, 1].min(), alle[:, 1].max(), alle[:, 2].max(), alle
    h0 = nach_json.boden(-752.0, 719.5)   # wie die Bruecke selbst: Boden in ihrer Mitte
    E = []
    for namen, seite in ((('DecalTräger',), -1), (('DB-BrückeRechts',), 1)):
        T, ymin, ymax, zmax, alle = flaechen(namen, seite)
        off = 0.3 * seite
        for tri in T:
            for p in tri:
                u = (ymax - p[1]) / (ymax - ymin) if seite < 0 else (p[1] - ymin) / (ymax - ymin)   # Blick von -X: rechts = -Y
                v = 1 - p[2] / zmax
                x_, y_, h_ = nach_json(p[0] + off, p[1], p[2], h0)
                E.append([x_ / 100, h_ / 100, y_ / 100, NX * seite, NH, 0.0, float(u), float(v)])
        print('Bruecke', namen[0], 'Dreiecke', len(T))
    teile_fahne = fahne(V, gruppen, ziel, nach_json)
    # Umlaufsinn: je Seite nach aussen (Dreiecke der Seite -1 umdrehen, falls noetig: zweiseitig zeichnen ist sicherer)
    E2 = []
    for i in range(0, len(E), 3):
        a, b, c = E[i], E[i + 1], E[i + 2]
        E2 += [a, b, c, a, c, b]
    teile.append(('decal_bruecke.png', np.array(E2, '<f4').reshape(-1, 8)))
    teile += teile_fahne
    return teile


# Beachflag in der Boxengasse (Box 4): Logo InDeQ Racing Team oben auf beiden Seiten (Gnen54, 18.12.2026).
FAHNE = {'datei': 'InDeQ_Racing_Team_Logo.png', 'yc': 354.4, 'zc': 41.3, 'r': 5.0}


def fahne(V, gruppen, ziel, nach_json):
    g = next((g for g in gruppen if g['name'] == 'BF-Beachflag' and g['f']), None)
    if g is None: return []
    Q = V[np.unique(np.array(g['f']))]
    xw, xo = Q[:, 0].min(), Q[:, 0].max()
    F = FAHNE
    im = Image.open(os.path.join(QUELLE, F['datei'])).convert('RGBA')
    grund = Image.new('RGBA', im.size, (248, 247, 237, 255)); grund.alpha_composite(im)
    grund.convert('RGB').resize((512, 512), Image.LANCZOS).save(os.path.join(ziel, 'decal_fahne.png'))
    h0 = nach_json.boden(Q[:, 0].mean(), Q[:, 1].mean())
    E, N = [], 40
    for x, seite in ((xw - 0.05, -1), (xo + 0.05, 1)):
        def ecke(t):
            if t is None: y, z = F['yc'], F['zc']
            else: y, z = F['yc'] + F['r'] * np.cos(t), F['zc'] + F['r'] * np.sin(t)
            u = 0.5 + seite * (y - F['yc']) / (2 * F['r']) * 0.98
            v = 0.5 - (z - F['zc']) / (2 * F['r']) * 0.98
            xj, yj, hj = nach_json(x, y, z, h0)
            return [xj / 100, hj / 100, yj / 100, NX * seite, NH, 0.0, u, v]
        for k in range(N):
            t0, t1 = 2 * np.pi * k / N, 2 * np.pi * (k + 1) / N
            m, a, b = ecke(None), ecke(t0), ecke(t1)
            E += [m, a, b, m, b, a]
    print('Fahne: Logo beidseitig, Durchmesser', 2 * F['r'], 'mm')
    return [('decal_fahne.png', np.array(E, '<f4'))]
