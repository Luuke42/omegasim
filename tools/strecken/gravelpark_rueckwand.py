"""Rueckwaende der Nissenhallen im Gravel Park.

26.12.2026 (Gnen54): "ich habe den Eindruck, dass die Nissen keine Rueckwand haben". Stimmt: die Fusion-STL enthalten nur Dach, Front,
Tore und Fenster. Hier kommt je Halle eine geschlossene Wand im Umriss der Front dazu, gleich weit hinter der Dachkante
wie vorn. Wellblech mit senkrechten Wellen: einfarbig wie die Front wirkte sie im Schatten wie eine Oeffnung. Wird von gravelpark_panzer.py aufgerufen; Lage der Hallen aus den Stosskaesten in gravelpark.json.
"""
import math
import numpy as np
from scipy.spatial import ConvexHull

DICKE = 0.15


def bauen(szene, ecken, kaesten, idx):
    """Neue Ecken (float32, n x 8) und Indizes (uint16) des Teils "nissenrueck"; Umlaufsinn wie bei der Front."""
    t = next(t for t in szene['teile'] if t['name'] == 'nissenfront'); v = ecken[t['ecke0']:t['ecke0'] + t['ecken']].astype(float)
    J = idx[t['index0']:t['index0'] + t['indizes']].reshape(-1, 3).astype(int)
    g = np.cross(v[J[:, 1], :3] - v[J[:, 0], :3], v[J[:, 2], :3] - v[J[:, 0], :3]); sinn = np.sign(np.median(np.sum(g * v[J[:, 0], 3:6], 1)))
    E, I, zahl = [], [], 0
    from gravelpark_bau import E as mm, WELLE_MM                              # Bildmass wie beim Dach
    P = v[:, :3] * 100
    for k in kaesten:
        w = math.radians(k['h']); F, Q = np.array([math.sin(w), -math.cos(w)]), np.array([math.cos(w), math.sin(w)])
        c = P[:, [0, 2]] - [k['x'], k['y']]; a, q = c @ F, c @ Q
        m = (np.abs(a) < k['L'] / 2) & (np.abs(q) < k['B'] / 2)
        if m.sum() < 100 or k['B'] < 9: continue                             # kein Stosskasten einer Halle
        s = -np.sign(np.mean(a[m])); aussen = np.abs(a[m]).max() * s; innen = aussen - DICKE * s      # gegenueber der Front
        U = np.c_[q[m], P[m, 1]]; U = U[ConvexHull(U).vertices]
        for tiefe, n in ((aussen, F * s), (innen, -F * s)):
            b = len(E)
            for qq, hh in U:
                xz = np.array([k['x'], k['y']]) + F * tiefe + Q * qq; E.append([xz[0] / 100, hh / 100, xz[1] / 100, n[0], 0, n[1], qq / mm / (4 * WELLE_MM), hh / 9.0])
            for i in range(1, len(U) - 1):
                d = [b, b + i, b + i + 1]; p0, p1, p2 = (np.array(E[x][:3]) for x in d)
                if np.sign(np.cross(p1 - p0, p2 - p0) @ np.array(E[b][3:6])) != sinn: d = [d[0], d[2], d[1]]
                I += d
        zahl += 1
    print('Nissenhallen: Rueckwaende', zahl)
    return np.array(E, '<f4'), np.array(I, '<u2')
