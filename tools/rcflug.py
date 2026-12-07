#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""RC-Flugzeug fuer das virtuelle Fliegen aus einem glTF (Sketchfab) umwandeln.

v1.7.132 BESTELLT: "rc flugzeug einbauen, ich poste gleich sketchfab modell (virtuelles fliegen, so wie helikopter
auswaehlbar)". Vorlage: "Foam RC Plane" von Ax2050 (Sketchfab), Plane.gltf + Plane.bin + Diffuse.png.

    python tools/rcflug.py <ordner mit Plane.gltf> [--spann <Einheiten>]

Schreibt img/autos/rcflug/ im Format von tools/glb_auto.py (auto.bin: Float32 x y z nx ny nz u v je Ecke, danach
Uint16-Indizes je Teil ab ecke0; auto.json: Teile, Physik-Platzhalter). Die App zeichnet das Flugzeug mit dem
Auto-Shader, aber mit eigener Weltmatrix (vfFlugW); Raeder und Federung gibt es nicht.

Koordinaten: das glTF hat +y oben, aber die Nase (Propeller) bei -z; um y halb gedreht (x, z -> -x, -z) hat es +z vorn
und +x links wie die App (gedreht, nicht gespiegelt: die Schrift bleibt lesbar). Die Haut ist in der
Ruhelage (Bind-Pose); die Knochen (Ruder, Propeller) werden nicht ausgewertet. Der Rumpf nimmt TEXCOORD_1 (dort
liegt die Diffuse-Textur), die einfarbigen Materialien bekommen je eine 4x4-Textur in ihrer Grundfarbe.
Propeller ("Prop Nose", "Prop blades") sind eigene Teile mit prop: true; die App dreht sie um die Laengsachse durch
meta.prop (Nabe, Modellmeter).

v1.7.132 BESTELLT: "the plane should have wheels underneath that work (Landing gear) and feel like an RC plane". Das
Modell hat kein Fahrwerk; dieses Skript baut eins an (Spornradler wie bei den Warbird-Schaummodellen): zwei Hauptraeder
vor dem Schwerpunkt an V-Streben unter der Flaechenwurzel, ein kleines Spornrad unter dem Heck. Jedes Rad (Reifen und
Felge mit drei Speichen, damit man das Drehen sieht) ist ein Teil mit nabe/radR; die App dreht es um die Querachse.
meta.fahrwerk nennt die Aufsetzpunkte (Unterkante der Raeder), die Flaechenspitzen und den Propellerradius fuer die
Bodenberuehrung (vfFlugPhysik). Dreipunkt-Lage: ~14 Grad Nase hoch.
"""
import argparse
import json
import os
import struct

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
ZIEL = os.path.join(REPO, 'img', 'autos', 'rcflug')
EINHEITEN_JE_M = 1.86      # VF_EINHEITEN_JE_M in src/60d-virtuell.js
SPANN = 18.0               # Spannweite in Welt-Einheiten (1 Einheit ~ 1,075 cm echt -> ca. 19 cm; der Heli ist ~8 lang)
MAX_TEX = 1024

TYP = {5120: 'b', 5121: 'B', 5122: 'h', 5123: 'H', 5125: 'I', 5126: 'f'}
ANZ = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def lies(g, binb, i):
    a = g['accessors'][i]
    bv = g['bufferViews'][a['bufferView']]
    n, k = a['count'], ANZ[a['type']]
    dt = np.dtype('<' + TYP[a['componentType']])
    ab = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    schritt = bv.get('byteStride', dt.itemsize * k)
    if schritt == dt.itemsize * k:
        return np.frombuffer(binb, dtype=dt, count=n * k, offset=ab).reshape(n, k).astype(np.float64 if dt.kind == 'f' else np.int64)
    out = np.empty((n, k), np.float64)
    for j in range(n):
        out[j] = np.frombuffer(binb, dtype=dt, count=k, offset=ab + j * schritt)
    return out


def einfarbig(datei, rgb):
    Image.new('RGB', (4, 4), tuple(int(round(max(0, min(1, c)) ** (1 / 2.2) * 255)) for c in rgb[:3])).save(os.path.join(ZIEL, datei))


# Fahrwerk (Modellmeter, +x links, +y oben, +z vorn); gemessen am umgewandelten Modell: Flaechen-Unterseite an der
# Wurzel y ~ -0,12, Vorderkante z ~ 0,92, Rumpf-Unterseite am Heck (z -4) y ~ 0,08.
HAUPT = {'nabe': (1.05, -1.2, 1.0), 'r': 0.38, 'b': 0.18, 'oben': [(0.80, -0.10, 0.92), (0.80, -0.12, 0.40)]}
HECK = {'nabe': (0.0, -0.12, -4.15), 'r': 0.15, 'b': 0.08, 'oben': [(0.0, 0.09, -3.85)]}
STREBE = 0.055


def zylinder(c, r, b, n=24):
    """Reifen um die x-Achse: Lauffläche und Flanken (Ring bis 0,6 r). Ecken (x y z nx ny nz u v), Indizes."""
    V, I = [], []
    w = np.linspace(0, 2 * np.pi, n + 1)[:-1]
    cx, cy, cz = c
    # Laufflaeche
    for k in range(n):
        for s_ in (-1, 1):
            V.append([cx + s_ * b / 2, cy + r * np.cos(w[k]), cz + r * np.sin(w[k]), 0, np.cos(w[k]), np.sin(w[k]), 0.5, 0.5])
    for k in range(n):
        a0, a1, b0, b1 = 2 * k, 2 * k + 1, 2 * ((k + 1) % n), 2 * ((k + 1) % n) + 1
        I += [a0, b0, b1, a0, b1, a1]
    # Flanken (Ringe), beide Seiten
    for s_ in (-1, 1):
        o = len(V)
        for k in range(n):
            for rr in (r, 0.6 * r):
                V.append([cx + s_ * b / 2, cy + rr * np.cos(w[k]), cz + rr * np.sin(w[k]), s_, 0, 0, 0.5, 0.5])
        for k in range(n):
            a0, a1, b0, b1 = o + 2 * k, o + 2 * k + 1, o + 2 * ((k + 1) % n), o + 2 * ((k + 1) % n) + 1
            I += ([a0, b0, b1, a0, b1, a1] if s_ > 0 else [a0, b1, b0, a0, a1, b1])
    return V, I


def felge(c, r, b, n=24):
    """Felgenscheiben (Radius 0,6 r) auf beiden Seiten, UV kreisfoermig auf die Speichen-Textur."""
    V, I = [], []
    w = np.linspace(0, 2 * np.pi, n + 1)[:-1]
    cx, cy, cz = c
    for s_ in (-1, 1):
        x = cx + s_ * (b / 2 + 0.004)
        o = len(V)
        V.append([x, cy, cz, s_, 0, 0, 0.5, 0.5])
        for k in range(n):
            V.append([x, cy + 0.6 * r * np.cos(w[k]), cz + 0.6 * r * np.sin(w[k]), s_, 0, 0, 0.5 + 0.48 * np.cos(w[k]), 0.5 + 0.48 * np.sin(w[k])])
        for k in range(n):
            a, b_ = o + 1 + k, o + 1 + (k + 1) % n
            I += ([o, a, b_] if s_ > 0 else [o, b_, a])
    return V, I


def strebe(a, b, d):
    """Vierkant-Strebe von a nach b (Kantenlaenge d), mit Flaechennormalen."""
    a, b = np.array(a, float), np.array(b, float)
    t = b - a
    t /= np.linalg.norm(t)
    h = np.array([1.0, 0, 0]) if abs(t[0]) < 0.9 else np.array([0, 1.0, 0])
    u = np.cross(t, h); u /= np.linalg.norm(u)
    v = np.cross(t, u)
    V, I = [], []
    seiten = [(u, v), (v, -u), (-u, -v), (-v, u)]
    for nn, q in seiten:
        o = len(V)
        for p0 in (a, b):
            for sg in (-1, 1):
                pt = p0 + nn * d / 2 + q * sg * d / 2
                V.append([*pt, *nn, 0.5, 0.5])
        I += [o, o + 1, o + 3, o, o + 3, o + 2]
    return V, I


def spiegel(V, I):
    V2 = [[-x, y, z, -nx, ny, nz, u, v] for x, y, z, nx, ny, nz, u, v in V]
    I2 = []
    for k in range(0, len(I), 3):
        I2 += [I[k], I[k + 2], I[k + 1]]
    return V2, I2


def speichen_textur(datei):
    """Felge: hellgrau mit drei dunklen Aussparungen und Nabe - so sieht man das Rad drehen."""
    N = 64
    yy, xx = np.mgrid[0:N, 0:N] / (N - 1) * 2 - 1
    rr, ww = np.hypot(xx, yy), np.arctan2(yy, xx)
    bild = np.full((N, N, 3), 205, np.uint8)
    loch = (rr > 0.3) & (rr < 0.82) & (np.cos(3 * ww) > 0.35)
    bild[loch] = (40, 40, 44)
    bild[rr < 0.18] = (120, 120, 128)
    bild[rr > 0.92] = (60, 60, 64)
    Image.fromarray(bild, 'RGB').save(os.path.join(ZIEL, datei))


def fahrwerk_teile():
    """Liste (name, tex, ecken, indizes, extra) fuer Streben und Raeder."""
    einfarbig('rcflug_strebe.png', (0.55, 0.56, 0.6))
    einfarbig('rcflug_reifen.png', (0.03, 0.03, 0.035))
    speichen_textur('rcflug_felge.png')
    sV, sI = [], []

    def dazu(VI):
        V, I = VI
        o = len(sV)
        sV.extend(V)
        sI.extend([i + o for i in I])
    out = []
    hx, hy, hz = HAUPT['nabe']
    innen = (hx - HAUPT['b'] / 2 - 0.02, hy, hz)
    for o_ in HAUPT['oben']:
        dazu(strebe(o_, innen, STREBE)); dazu(spiegel(*strebe(o_, innen, STREBE)))
    dazu(strebe(innen, (hx + HAUPT['b'] / 2 + 0.02, hy, hz), STREBE * 0.8))
    dazu(spiegel(*strebe(innen, (hx + HAUPT['b'] / 2 + 0.02, hy, hz), STREBE * 0.8)))
    tx, ty, tz = HECK['nabe']
    gabel = HECK['b'] / 2 + 0.03
    for sg in (-1, 1):
        dazu(strebe((sg * 0.03, HECK['oben'][0][1], HECK['oben'][0][2]), (sg * gabel, ty, tz), STREBE * 0.6))
    dazu(strebe((-gabel, ty, tz), (gabel, ty, tz), STREBE * 0.5))
    out.append(('Fahrwerk Streben', 'rcflug_strebe.png', sV, sI, {}))
    for name, c, r, b, spg in (('Rad links', HAUPT['nabe'], HAUPT['r'], HAUPT['b'], False),
                               ('Rad rechts', HAUPT['nabe'], HAUPT['r'], HAUPT['b'], True),
                               ('Spornrad', HECK['nabe'], HECK['r'], HECK['b'], False)):
        for teil, fn, tex in (('Reifen', zylinder, 'rcflug_reifen.png'), ('Felge', felge, 'rcflug_felge.png')):
            V, I = fn(c, r, b)
            if spg:
                V, I = spiegel(V, I)
            nabe = [-c[0], c[1], c[2]] if spg else list(c)
            out.append(('%s %s' % (name, teil), tex, V, I, {'nabe': [round(float(q), 4) for q in nabe], 'radR': r}))
    return out


# ---- Eigenes Modell (v1.7.132 BESTELLT: "Generate a simple plane model instead" - statt des Sketchfab-Modells, dessen
# Lizenz "Free Standard" die Weitergabe im oeffentlichen Repository nicht erlaubt). Schlichter Tiefdecker im Stil eines
# Schaum-Warbirds, gleiche Masse wie vorher (Spannweite 9,68 Modellmeter, Nabe, Fahrwerk), flach schattiert.
NABE = (0.0, 0.25, 3.17)
PROP_R = 1.25
GELB, BLAU, DUNKEL, GRAU = (0.95, 0.72, 0.08), (0.10, 0.22, 0.65), (0.04, 0.05, 0.08), (0.22, 0.22, 0.24)


def flaeche(V, I, pts, n_aussen):
    """Vieleck (3 oder 4 Ecken) flach schattiert, nach aussen gewendet."""
    P = [np.array(q, float) for q in pts]
    n = np.cross(P[1] - P[0], P[2] - P[0])
    if np.linalg.norm(n) < 1e-12:
        return
    n /= np.linalg.norm(n)
    if np.dot(n, n_aussen) < 0:
        P = P[::-1]
        n = -n
    o = len(V)
    for q in P:
        V.append([*q, *n, 0.5, 0.5])
    I += [o, o + 1, o + 2] + ([o, o + 2, o + 3] if len(P) == 4 else [])


def koerper(V, I, ecken8):
    """Quader aus 8 Ecken (unten 0-3, oben 4-7, je im Kreis), Aussenrichtung vom Mittelpunkt."""
    E = [np.array(q, float) for q in ecken8]
    m = sum(E) / 8
    for f in ([0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]):
        pts = [E[k] for k in f]
        flaeche(V, I, pts, sum(pts) / 4 - m)


def profil(V, I, wurzel, spitze):
    """Tragflaeche/Leitwerk als Keil: wurzel/spitze = (x, y, z_vorn, z_hinten, dicke)."""
    e = []
    for x, y, zv, zh, d in (wurzel, spitze):
        e.append([(x, y - d / 2, zv), (x, y - d / 2, zh)])
        e.append([(x, y + d / 2, zv), (x, y + d / 2, zh)])
    (wu, wo, su, so) = e
    koerper(V, I, [wu[0], wu[1], su[1], su[0], wo[0], wo[1], so[1], so[0]])


def rumpf(V, I, schnitte, n=12):
    """Rumpf aus Ellipsen-Schnitten (z, halbe Breite, Mitte y, halbe Hoehe), mit Deckeln."""
    w = np.linspace(0, 2 * np.pi, n + 1)[:-1]
    R = [[(bx * np.cos(a), yc + hy * np.sin(a), z) for a in w] for z, bx, yc, hy in schnitte]
    for k in range(len(R) - 1):
        z0, z1 = schnitte[k][0], schnitte[k + 1][0]
        for j in range(n):
            q = [R[k][j], R[k][(j + 1) % n], R[k + 1][(j + 1) % n], R[k + 1][j]]
            mitte = np.array([0, (schnitte[k][2] + schnitte[k + 1][2]) / 2, (z0 + z1) / 2])
            flaeche(V, I, q, sum(np.array(p_) for p_ in q) / 4 - mitte)
    for k, s_ in ((0, -1), (len(R) - 1, 1)):
        c = (0, schnitte[k][2], schnitte[k][0])
        for j in range(n):
            flaeche(V, I, [c, R[k][j], R[k][(j + 1) % n]], np.array([0, 0, s_]))


def eigenes_modell():
    teile = []
    V, I = [], []
    rumpf(V, I, [(-4.85, 0.07, 0.40, 0.08), (-3.2, 0.22, 0.30, 0.26), (-1.2, 0.40, 0.22, 0.44), (0.9, 0.44, 0.20, 0.47),
                 (2.3, 0.38, 0.22, 0.40), (3.0, 0.28, 0.25, 0.30)])
    teile.append(('Rumpf', 'rcflug_gelb.png', GELB, V, I, False))
    # v1.8.13 BESTELLT: "Make the plane crash like the heli (parts fall apart)": jede Tragflaechenhaelfte und das Hoehenleitwerk
    # sind eigene Teile, damit sie im Wrack (vfFlugWrackBauen) einzeln wegfliegen. Rechts = -x (Modell: +x links).
    # v1.8.13 BESTELLT: "Beim Modellflugzeug noch animierte hoehen und seitenruder einfuegen": Hoehenruder, Seitenruder und
    # (gleich mit) die Querruder sind eigene Teile mit Scharnierachse (meta 'scharnier' = [a, b], Modellmeter, Vorderkante der
    # Klappe) und 'ruder' = hoehe | seite | quer; vfFlugModellMatrizen dreht sie um diese Achse (a nach b, Rechte-Hand-Regel).
    GELB_T = 'rcflug_gelb.png'
    for name, qname, sx in (('Flaeche links', 'Querruder links', 1), ('Flaeche rechts', 'Querruder rechts', -1)):
        def sek(u, c):   # Punkt der Tragflaeche bei Spannweitenanteil u und Sehnenanteil c (0 = Vorderkante): (x, y unten, y oben, z)
            zv, zh = 0.92 - 0.40 * u, -0.62 + 0.36 * u
            y, d = -0.02 + 0.26 * u, 0.18 - 0.11 * u
            return (sx * 4.84 * u, y - d / 2, y + d / 2, zv + c * (zh - zv))

        def keil(V, I, u0, u1, c0, c1):
            e = []
            for u in (u0, u1):
                a_, b_ = sek(u, c0), sek(u, c1)
                e.append([(a_[0], a_[1], a_[3]), (b_[0], b_[1], b_[3])])
                e.append([(a_[0], a_[2], a_[3]), (b_[0], b_[2], b_[3])])
            (wu, wo, su, so) = e
            koerper(V, I, [wu[0], wu[1], su[1], su[0], wo[0], wo[1], so[1], so[0]])
        CH, U0 = 0.68, 0.45   # Scharnier bei 68 % der Sehne, Querruder von 45 % bis zur Spitze
        V, I = [], []
        keil(V, I, 0.0, 1.0, 0.0, CH)       # Vorderteil ueber die ganze Spannweite
        keil(V, I, 0.0, U0, CH, 1.0)        # Hinterkante innen (feste Klappe)
        teile.append((name, 'rcflug_blau.png', BLAU, V, I, False))
        V, I = [], []
        keil(V, I, U0, 1.0, CH, 1.0)
        pa, pb = sek(U0, CH), sek(1.0, CH)
        ya, yb = (pa[1] + pa[2]) / 2, (pb[1] + pb[2]) / 2
        teile.append((qname, GELB_T, GELB, V, I, False,
                      {'ruder': 'quer', 'scharnier': [[round(pa[0], 4), round(ya, 4), round(pa[3], 4)], [round(pb[0], 4), round(yb, 4), round(pb[3], 4)]]}))
    # Hoehenleitwerk: feste Flosse bis z -4,35, dahinter das Hoehenruder (gerade Scharnierlinie quer durch den Rumpf)
    V, I = [], []
    for sx in (1, -1):
        profil(V, I, (0.0, 0.32, -3.75, -4.35, 0.06), (sx * 1.8, 0.36, -4.15, -4.35, 0.04))
    profil(V, I, (0.0, 0.32, -3.6, -4.35, 0.07), (0.0, 0.36, -3.6, -4.35, 0.07))   # Ausgleich in der Mitte
    teile.append(('Hoehenleitwerk', 'rcflug_blau.png', BLAU, V, I, False))
    V, I = [], []
    for sx in (1, -1):
        profil(V, I, (0.0, 0.32, -4.35, -4.85, 0.06), (sx * 1.8, 0.36, -4.35, -4.72, 0.04))
    teile.append(('Hoehenruder', GELB_T, GELB, V, I, False, {'ruder': 'hoehe', 'scharnier': [[0.0, 0.34, -4.35], [1.0, 0.34, -4.35]]}))
    # Seitenleitwerk: Flosse bis z -4,5, dahinter das Seitenruder (senkrechte Scharnierlinie)
    V, I = [], []
    koerper(V, I, [(0.03, 0.35, -3.65), (0.03, 0.35, -4.5), (-0.03, 0.35, -4.5), (-0.03, 0.35, -3.65),
                   (0.02, 2.1, -4.25), (0.02, 2.1, -4.5), (-0.02, 2.1, -4.5), (-0.02, 2.1, -4.25)])
    teile.append(('Seitenleitwerk', 'rcflug_gelb2.png', GELB, V, I, False))
    V, I = [], []
    koerper(V, I, [(0.03, 0.35, -4.5), (0.03, 0.35, -4.85), (-0.03, 0.35, -4.85), (-0.03, 0.35, -4.5),
                   (0.02, 2.1, -4.5), (0.02, 2.1, -4.78), (-0.02, 2.1, -4.78), (-0.02, 2.1, -4.5)])
    teile.append(('Seitenruder', 'rcflug_gelb2.png', GELB, V, I, False, {'ruder': 'seite', 'scharnier': [[0.0, 0.35, -4.5], [0.0, 1.35, -4.5]]}))
    V, I = [], []
    rumpf(V, I, [(0.1, 0.05, 0.62, 0.02), (0.6, 0.24, 0.66, 0.24), (1.2, 0.26, 0.68, 0.30), (1.8, 0.10, 0.62, 0.06)], 10)
    teile.append(('Kabine', 'rcflug_kabine.png', DUNKEL, V, I, False))
    V, I = [], []
    rumpf(V, I, [(3.0, 0.27, NABE[1], 0.27), (3.35, 0.18, NABE[1], 0.18), (3.6, 0.02, NABE[1], 0.02)], 10)
    teile.append(('Spinner', 'rcflug_spinner.png', GRAU, V, I, True))
    V, I = [], []
    for sx in (1, -1):
        profil(V, I, (sx * 0.1, NABE[1], 3.24, 3.08, 0.05), (sx * PROP_R, NABE[1], 3.20, 3.12, 0.02))
    teile.append(('Propeller', 'rcflug_prop.png', DUNKEL, V, I, True))
    return teile


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--spann', type=float, default=SPANN)
    A = ap.parse_args()
    os.makedirs(ZIEL, exist_ok=True)
    for alt in os.listdir(ZIEL):
        if alt.startswith('rcflug') and alt.endswith(('.jpg', '.png')):
            os.remove(os.path.join(ZIEL, alt))
    ecken, indizes, teile = [], [], []
    e0 = i0 = 0
    prop_pts = []
    for name, tex, farbe, V, I, prop, *ex in eigenes_modell():
        einfarbig(tex, farbe)
        V = np.array(V, np.float64)
        if prop:
            prop_pts.append(V[:, :3])
        ecken.append(V.astype('<f4'))
        indizes.append(np.array(I, '<u2'))
        teile.append({'name': name, 'rolle': 'anbau', 'gruppe': 'auto', 'tex': tex, 'ecke0': e0, 'ecken': len(V),
                      'index0': i0, 'indizes': len(I), **({'prop': True} if prop else {}), **(ex[0] if ex else {})})
        e0 += len(V)
        i0 += len(I)
    # Fahrwerk anbauen
    for name, tex, V, I, extra in fahrwerk_teile():
        V = np.array(V, np.float64)
        ecken.append(V.astype('<f4'))
        indizes.append(np.array(I, '<u2'))
        teile.append({'name': name, 'rolle': 'anbau', 'gruppe': 'auto', 'tex': tex, 'ecke0': e0, 'ecken': len(V),
                      'index0': i0, 'indizes': len(I), **extra})
        e0 += len(V)
        i0 += len(I)
    # Nabe: Mitte der Propellerteile quer, vorderes Ende laengs ist egal (Drehung um die z-Achse durch x/y der Nabe).
    prop_r = PROP_R
    nabe = list(NABE)
    E = np.concatenate(ecken)
    Ix = np.concatenate(indizes)
    with open(os.path.join(ZIEL, 'auto.bin'), 'wb') as f:
        f.write(E.tobytes())
        f.write(Ix.tobytes())
    lo, hi = E[:, 0:3].min(0), E[:, 0:3].max(0)
    laenge, breite, hoehe = float(hi[2] - lo[2]), float(hi[0] - lo[0]), float(hi[1] - lo[1])
    # Physik-Platzhalter: vfModellZeichnen liest Achsen, Reifen und Masse; fliegen tut vfFlugPhysik.
    reifen = {'radius': 0.3, 'breite': 0.2, 'spur': 1.0, 'bodenfreiheit': 0.0}
    meta = {
        'name': 'RC Flugzeug', 'kennung': 'rcflug',
        'quelle': 'eigenes Modell, erzeugt mit tools/rcflug.py',
        'lizenz': 'wie OmegaSim (eigenes Modell, siehe LIZENZ.txt)',
        'koordinaten': 'm; +x links, +y oben, +z vorn',
        'ecken': int(len(E)), 'indizes': int(len(Ix)), 'indexAb': int(E.nbytes), 'schritt': 32,
        'teile': teile, 'flugzeug': True, 'prop': nabe,
        'unten': round(float(lo[1]), 4),
        # Bodenberuehrung (vfFlugPhysik): Unterkante der Raeder, Flaechenspitze, Propellerradius, Kabine/Seitenleitwerk oben
        'fahrwerk': {'haupt': [HAUPT['nabe'][0], round(HAUPT['nabe'][1] - HAUPT['r'], 4), HAUPT['nabe'][2]],
                     'heck': [0.0, round(HECK['nabe'][1] - HECK['r'], 4), HECK['nabe'][2]],
                     'rHaupt': HAUPT['r'], 'rHeck': HECK['r'], 'spitze': [round(breite / 2, 3), 0.3, 0.1], 'propR': round(prop_r, 3),
                     'oben': [[0.0, 1.0, 1.2], [0.0, round(float(hi[1]), 3), -4.5]]},
        'physik': {'masse': 1.0, 'schwerpunktHoehe': 0.0, 'radstand': laenge * 0.5, 'a': laenge * 0.25, 'b': laenge * 0.25,
                   'vorderachse': laenge * 0.25, 'hinterachse': -laenge * 0.25, 'laenge': round(laenge, 3),
                   'breite': round(breite, 3), 'hoehe': round(hoehe, 3),
                   'reifen': {'vorn': dict(reifen), 'hinten': dict(reifen)}},
    }
    json.dump(meta, open(os.path.join(ZIEL, 'auto.json'), 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, indent=1)
    print('%d Ecken, %d Dreiecke, Laenge %.2f m, Spannweite %.2f m, Hoehe %.2f m, Nabe %s' % (len(E), len(Ix) // 3, laenge, breite, hoehe, nabe))


if __name__ == '__main__':
    main()
