#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Lackierung des Mustang GT3 (img/autos/mustanggt3/) ohne Markennamen.

v1.7.95 BESTELLT: "revise the mustang livery: certain parts should be black, like the area between the lights. As
"Original" livery, try to recreate the classic blue/white/red livery from the presentation car but without brand names".

Wie tools/p992_livree.py: jedes Dreieck der Karosserie (MUS_Body_Body) wird in den UV-Raum gerastert, jedes Texel nach
seinem Ort am Auto gefaerbt (doppelte Aufloesung, dann verkleinert = glatte Kanten; Raender um die UV-Inseln werden
aufgefuellt, damit keine Naehte blitzen). Nachgebaut nach der alten Folie (Vorstellungs-/Le-Mans-Lackierung):
  - vorn weiss, hinten navy; die Grenze laeuft an der Seite schraeg (oben weiter vorn), mit weiss/roten und navy
    Schraegstreifen; Dach, Scheibenrahmen und Heck navy;
  - Motorhaube: hellblaue Pfeile zur Kabine hin, daneben navy/rote Schraegstreifen; Dach mit hellblauem Pfeilband und
    rot/weissen Kanten; Heckdeckel mit hellblauen Pfeilen; navy Schraffur unten an den Tueren, rote Gurtlinie vorn;
  - schwarz: Front zwischen den Scheinwerfern und um den Kuehlergrill, Frontlippe, Schweller, Heckblende zwischen den
    Ruecklichtern, Diffusor.
Dazu die Lackierung "Indigo" (mustanggt3_livree_indigo.jpg; BESTELLT mit Foto: "Also build this livery"), siehe
farbe_indigo.

v1.8.95 BESTELLT mit acht Fotos: "Replace the liveries of the ford and porsche cars with these. look up pictures from behind
if needed." und "Die Rueckseite des einen Ford mustangs ist uebrigens falsch (siehe bild; farbe: indigo). Bitte korrigieren.
Indigo sollte der Default beim mustang sein." Neu: Hellblau / Weiss (#55), Schwarz / Gold (#88), Weiss / Rot / Blau (#64),
Gelb / Schwarz (#44), Indigo mit dem Heck nach #65 (rot, weiss, Schraegstreifen); Liste LIVREEN. Ein eigenes
gezeichnetes Pferd (pferd_maske), keine Marken, Nummern oder Namen.
Nur einzelne Lackierungen neu malen: python tools/mustang_livree.py gelb indigo Keine Schriftzuege, Nummern oder Logos; auch die Reifenflanken (mustanggt3_tire.jpg) verlieren ihre Markenschrift.

Schreibt mustanggt3_lack.jpg (Original) und mustanggt3_lack_neutral.jpg (hell fuer die Lackfarbe, die schwarzen Teile
bleiben schwarz). Die App liest Texturen ohne Spiegelung (Zeile 0 = v 0); die UVs aus tools/usdz_glb.py +
tools/glb_auto.py lagen beim Mustang aber senkrecht gespiegelt (v = 0 unten). Darum sah die alte Folie im Spiel
zerstueckelt aus, die Ruecklichter waren grau und die Scheiben fleckig. Das Skript spiegelt v einmalig in auto.bin und
auto_perf.bin (Merker "uvV": "app" in auto.json); danach treffen alle Texturen (Glas, Fahrwerk, Cockpit, Felgen).
Aufruf (aus dem Repo): python tools/mustang_livree.py
"""
import json
import os
import numpy as np
from PIL import Image

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ORD = os.path.join(REPO, 'img', 'autos', 'mustanggt3') + os.sep
N = 1024        # Texturgroesse
UEBER = 2       # Ueberabtastung

def dreiecke(name='auto', teil='MUS_Body_Body'):
    meta = json.load(open(ORD + name + '.json', encoding='utf-8'))
    daten = open(ORD + name + '.bin', 'rb').read()
    n = meta['ecken']
    v = np.frombuffer(daten[:n * 32], dtype='<f4').reshape(n, 8)
    ab = meta['indexAb']
    out = []
    for t in meta['teile']:
        if t.get('name') != teil:
            continue
        idx = np.frombuffer(daten[ab + t['index0'] * 2: ab + (t['index0'] + t['indizes']) * 2], dtype='<u2').astype(np.int64) + t['ecke0']
        out.append(v[idx].reshape(-1, 3, 8))
    return np.concatenate(out)


def karte(D, N):
    pos = np.zeros((N, N, 3), np.float32); nrm = np.zeros((N, N, 3), np.float32); m = np.zeros((N, N), bool)
    for tri in D:
        px = tri[:, 6] * N - 0.5
        py = tri[:, 7] * N - 0.5
        x0, x1 = int(np.floor(px.min())) - 1, int(np.ceil(px.max())) + 1
        y0, y1 = int(np.floor(py.min())) - 1, int(np.ceil(py.max())) + 1
        x0, y0, x1, y1 = max(0, x0), max(0, y0), min(N - 1, x1), min(N - 1, y1)
        if x1 < x0 or y1 < y0:
            continue
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1, dtype=np.float64), np.arange(y0, y1 + 1, dtype=np.float64))
        (ax, bx, cx), (ay, by, cy) = px, py
        den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(den) < 1e-12:
            continue
        l1 = ((by - cy) * (xs - cx) + (cx - bx) * (ys - cy)) / den
        l2 = ((cy - ay) * (xs - cx) + (ax - cx) * (ys - cy)) / den
        l3 = 1 - l1 - l2
        rand = -0.6 / max(1.0, abs(den) ** 0.5)
        inn = (l1 >= rand) & (l2 >= rand) & (l3 >= rand)
        if not inn.any():
            continue
        w = np.stack([l1[inn], l2[inn], l3[inn]], axis=1)
        yy, xx = ys[inn].astype(int), xs[inn].astype(int)
        pos[yy, xx] = w @ tri[:, 0:3]
        q = w @ tri[:, 3:6]
        nrm[yy, xx] = q / (np.linalg.norm(q, axis=1, keepdims=True) + 1e-9)
        m[yy, xx] = True
    return pos, nrm, m


NAVY = np.array([14, 22, 92]); WEISS = np.array([236, 237, 240]); ROT = np.array([214, 22, 32])
HELLBLAU = np.array([28, 158, 226]); SCHWARZ = np.array([16, 16, 18])


def zonen(pos, nrm):
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    nx, ny, nz = nrm[:, 0], nrm[:, 1], nrm[:, 2]
    ax = np.abs(x)
    Z = {}
    # Schwarz: Front zwischen den Scheinwerfern (Kuehlergrill-Rahmen), Frontlippe, Schweller, Heckblende, Diffusor.
    Z['grill'] = (z > 2.05) & (ax < 0.5) & (y > 0.36) & (y < 0.74) & (nz > 0.25)
    Z['lippe'] = (z > 1.7) & (y < 0.26)
    Z['schweller'] = (y < 0.27) & (z > -1.75) & (z < 1.7) & (ax > 0.8)
    Z['heckblende'] = (z < -2.0) & (ax < 0.56) & (y > 0.62) & (y < 0.86) & (nz < -0.3)
    Z['diffusor'] = (z < -1.8) & (y < 0.42)
    return Z


def farbe(pos, nrm):
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    ax = np.abs(x)
    nx, ny, nz = nrm[:, 0], nrm[:, 1], nrm[:, 2]
    c = np.empty((len(x), 3), np.float32); c[:] = WEISS
    # Navy: hintere Haelfte (Trennlinie an der Seite schraeg, oben weiter vorn), Dach und Scheibenrahmen.
    trenn = -0.35 + (y - 0.45) * 1.6
    navy = (z < trenn) | ((y > 1.05) & (ny > 0.5)) | ((y > 0.98) & (z < 0.95))
    c[navy] = NAVY
    d = z - trenn
    seite = (ax > 0.7) & (np.abs(nx) > 0.45)
    # Schraffur am Uebergang: weisse und (vorn) rote Schraegstreifen im Navy, navy Streifen im Weiss.
    ph = np.mod(d / 0.11, 1.0)
    band = seite & (d > -0.6) & (d < 0.0) & (y < 1.0)
    c[band & (ph < 0.42)] = WEISS
    c[band & (d > -0.24) & (ph < 0.42)] = ROT
    band2 = seite & (d >= 0.0) & (d < 0.42) & (y < 1.0)
    c[band2 & (ph < 0.36)] = NAVY
    # Tuerschweller: navy Schraegstreifen unten an Tuer und vorderem Kotfluegel.
    schw = seite & (d >= 0.42) & (y < 0.40) & (z < 1.25)
    ph3 = np.mod((z + 0.9 * y) / 0.1, 1.0)
    c[schw & (ph3 < 0.45) & (y < 0.40 - 0.25 * np.clip((z - 0.9) / 0.35, 0, 1))] = NAVY
    # Gurtlinie vorn: duenne rote Linie ueber dem vorderen Kotfluegel.
    c[seite & (d > 0.42) & (np.abs(y - 0.86 + 0.06 * (z - 1.0)) < 0.012)] = ROT
    # Motorhaube: hellblaue Pfeile zur Kabine hin, daneben navy/rote Schraegstreifen.
    haube = (z > 0.95) & (z < 2.3) & (ny > 0.35) & (y > 0.62)
    c[haube & (ax < 0.3) & (np.mod((z - 1.1 * ax) / 0.085, 1.0) < 0.5)] = HELLBLAU
    flank = haube & (ax > 0.35) & (ax < 0.62)
    ph2 = np.mod((z - 1.6 * ax) / 0.1, 1.0)
    c[flank & (ph2 < 0.4)] = NAVY
    c[flank & (ax < 0.46) & (ph2 >= 0.55) & (ph2 < 0.85)] = ROT
    # Dach: Mittelband mit hellblauen Pfeilen, rot/weisse Kanten.
    dach = (y > 1.05) & (ny > 0.5) & (z > -1.3) & (z < 0.7)
    c[dach & (ax < 0.22) & (np.mod((z + 1.1 * ax) / 0.085, 1.0) < 0.5)] = HELLBLAU
    c[dach & (ax > 0.24) & (ax < 0.27)] = ROT
    c[dach & (ax > 0.29) & (ax < 0.31)] = WEISS
    # Heckdeckel: hellblaue Pfeile zur Kabine hin.
    heck = (z < -1.3) & (ny > 0.45) & (y > 0.8)
    c[heck & (ax < 0.3) & (np.mod((-z - 1.1 * ax) / 0.085, 1.0) < 0.5)] = HELLBLAU
    for k, mm in zonen(pos, nrm).items():
        c[mm] = SCHWARZ
    return c.astype(np.uint8)


INDIGO = np.array([32, 24, 70])
# v1.8.95: Farben der neuen Lackierungen
HELLBLAU2 = np.array([46, 184, 226]); GOLD = np.array([190, 152, 70]); GOLD_D = np.array([120, 94, 44])
GELB = np.array([246, 206, 22]); BLAU64 = np.array([28, 96, 196]); GELB64 = np.array([248, 196, 24])
TIEFSCHWARZ = np.array([20, 20, 23])


# ---- v1.8.95: Hilfen fuer Schraffuren, Pinselkanten und das Pferd ------------------------------------------------------
def rauschen(p, s, saat=0.0):
    """Glattes Wertrauschen 0..1 an den Orten p (k,3), Massstab s in m (deterministisch)."""
    q = p / s
    i = np.floor(q); f = q - i
    f = f * f * (3 - 2 * f)

    def h(dx, dy, dz):
        a = (i[:, 0] + dx) * 127.1 + (i[:, 1] + dy) * 311.7 + (i[:, 2] + dz) * 74.7 + saat * 19.19
        return np.mod(np.sin(a) * 43758.5453, 1.0)
    r = 0.0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                r = r + w * h(dx, dy, dz)
    return r


def schraffur(s, periode, dichte):
    """Streifen quer zur Koordinate s: Anteil dichte (0..1) je Periode gefuellt."""
    return np.mod(s / periode, 1.0) < dichte


def _glatt(pts, n=10, zu=True):
    P = np.array(pts, float); k = len(P); out = []
    for i in (range(k) if zu else range(k - 1)):
        p0 = P[i - 1] if (zu or i > 0) else P[0]
        p1, p2 = P[i], P[(i + 1) % k]
        p3 = P[(i + 2) % k] if (zu or i + 2 < k) else P[-1]
        for t in np.linspace(0, 1, n, endpoint=False):
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    if not zu:
        out.append(P[-1])
    return np.array(out)


def pferd_maske():
    """Eigenes galoppierendes Pferd (kein Markenlogo), Blick nach rechts (+z = vorn), 1 px = 1 mm, 1000 x 640.
    0 = Pferd, 255 = frei."""
    from PIL import ImageDraw
    im = Image.new('L', (1000, 640), 255); d = ImageDraw.Draw(im)

    def flaeche(pts):
        d.polygon([tuple(q) for q in _glatt(pts)], fill=0)

    def bein(pts, w0, w1):
        P = _glatt(pts, zu=False)
        for i in range(len(P) - 1):
            w = w0 + (w1 - w0) * i / (len(P) - 1)
            d.line([tuple(P[i]), tuple(P[i + 1])], fill=0, width=int(w))
            d.ellipse([P[i][0] - w / 2, P[i][1] - w / 2, P[i][0] + w / 2, P[i][1] + w / 2], fill=0)

    def strich(pts, w0):
        P = _glatt(pts, zu=False)
        tg = np.gradient(P, axis=0); nv = np.stack([-tg[:, 1], tg[:, 0]], 1)
        nv /= np.linalg.norm(nv, axis=1, keepdims=True) + 1e-9
        w = (w0 / 2) * (1 - np.linspace(0, 1, len(P))) ** 0.8
        d.polygon([tuple(q) for q in np.vstack([P + nv * w[:, None], (P - nv * w[:, None])[::-1]])], fill=0)
    flaeche([(250, 250), (360, 232), (500, 240), (610, 225), (690, 250), (720, 320), (690, 390), (600, 400), (480, 392),
             (360, 400), (270, 390), (215, 330)])                                                   # Rumpf
    flaeche([(600, 250), (650, 175), (720, 110), (770, 90), (800, 120), (770, 170), (735, 250), (715, 330), (650, 320)])   # Hals
    flaeche([(745, 92), (790, 70), (840, 92), (890, 140), (918, 178), (908, 202), (870, 204), (830, 180), (790, 160), (755, 140)])  # Kopf
    d.polygon([(772, 82), (782, 28), (806, 78)], fill=0)                                              # Ohr
    bein([(690, 360), (760, 420), (830, 430), (880, 470), (905, 490)], 70, 26)
    bein([(640, 370), (680, 450), (640, 500), (600, 545), (585, 560)], 62, 24)
    bein([(290, 350), (230, 430), (150, 480), (90, 520), (70, 535)], 90, 26)
    bein([(360, 370), (380, 450), (330, 520), (360, 580), (372, 600)], 74, 24)
    strich([(240, 260), (170, 250), (110, 280), (60, 340), (40, 400)], 70)                           # Schweif
    for k, (x0, y0) in enumerate(((640, 200), (670, 160), (705, 125), (735, 100))):                   # Maehne
        strich([(x0, y0), (x0 - 60, y0 - 25), (x0 - 130, y0 - 15), (x0 - 180, y0 + 10)], 46 - 4 * k)
    return np.asarray(im)


def pferd_umriss(breite=25):
    """Nur der Umriss des Pferds (fuer Indigo, wie auf dem Foto #65 eine weisse Linie)."""
    from PIL import ImageFilter
    im = Image.fromarray(PFERD)
    aussen = np.asarray(im.filter(ImageFilter.MinFilter(breite)))       # Pferd waechst (0 = Pferd)
    innen = np.asarray(im.filter(ImageFilter.MaxFilter(3)))
    return np.where((aussen < 128) & (innen >= 128), 0, 255).astype(np.uint8)


PFERD = pferd_maske()
PFERD_RAND = pferd_umriss()


def pferd_an(maske, z, y, zc, yc, laenge):
    """True, wo das Pferd (Mitte zc/yc in m, laenge in m) an der Seite liegt; Kopf nach vorn auf beiden Seiten."""
    H, W = maske.shape
    sk = laenge / 1.0                                   # Maske ist 1000 mm lang
    u = (z - zc) * 1000 / sk + W / 2
    v = (yc - y) * 1000 / sk + H / 2
    iu = np.clip(u.astype(int), 0, W - 1); iv = np.clip(v.astype(int), 0, H - 1)
    return (u >= 0) & (u < W) & (v >= 0) & (v < H) & (maske[iv, iu] < 128)


def _teile(pos, nrm):
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    nx, ny, nz = nrm[:, 0], nrm[:, 1], nrm[:, 2]
    ax = np.abs(x)
    T = {'x': x, 'y': y, 'z': z, 'ax': ax, 'nx': nx, 'ny': ny, 'nz': nz}
    T['seite'] = (ax > 0.7) & (np.abs(nx) > 0.45)
    T['dach'] = (y > 1.05) & (ny > 0.5) & (z > -1.15)
    T['haube'] = (z > 0.95) & (z < 2.3) & (ny > 0.35) & (y > 0.62)
    T['deck'] = (z < -1.3) & (ny > 0.45) & (y > 0.8)
    T['heckflaeche'] = (z < -1.9) & (nz < -0.3)
    return T


def farbe_indigo(pos, nrm):
    """Lackierung "Indigo" (v1.7.95, Foto des Nutzers). v1.8.95 GEMELDET mit Foto (Mustang GT3 #65 von hinten): "Die
    Rueckseite des einen Ford mustangs ist uebrigens falsch (siehe bild; farbe: indigo). Bitte korrigieren." Wie auf dem
    Foto: Heckdeckel und obere Heckpartie weiss, davor ein Verlauf aus weissen Linien ins Indigo; Heckblende und
    Stossfaenger rot (auch zwischen den Ruecklichtern, nicht mehr schwarz), um die Heckecken rot/weisse Schraegstreifen;
    Diffusor schwarz. Dazu wie auf dem Foto ein weisser Pferde-Umriss auf der Tuer und ein weisser Balken unten an der
    Tuer. Indigo bleibt vorn wie bisher (hellblaue Schraffur auf Haube und Kotfluegel)."""
    T = _teile(pos, nrm)
    x, y, z, ax, nx, ny = T['x'], T['y'], T['z'], T['ax'], T['nx'], T['ny']
    c = np.empty((len(x), 3), np.float32); c[:] = INDIGO
    dach = T['dach']
    # Hinten weiss, davor ein Verlauf aus weissen Linien (zum Heck hin breiter).
    ph = np.mod((z + 0.3 * y) / 0.06, 1.0)
    breite = np.clip((-0.55 - (z + 0.3 * (y - 0.7))) / 0.95, 0.0, 1.0)
    c[(ph < breite) & ~dach] = WEISS
    seite = T['seite']
    # Heckblende und Stossfaenger rot bis unter die Kante des Heckdeckels, um die Ecken herum.
    c[T['heckflaeche'] & (y < 0.9)] = ROT
    ecke = (z < -1.75) & (y < 0.86) & (ax > 0.62) & ~T['deck']
    c[ecke] = ROT
    # Rot/weisse Schraegstreifen an der unteren hinteren Seite, zur Ecke hin dichter (rote Linien auf Weiss).
    rq = seite & (z < -1.2) & (z >= -1.75) & (y < 0.8)
    dichte = np.clip((-1.2 - z) / 0.55, 0, 1) ** 1.3
    c[rq] = WEISS
    c[rq & schraffur(z - 0.7 * y, 0.05, 0.12 + 0.75 * dichte)] = ROT
    # Weisser Balken unten an der Tuer (hinter dem Vorderrad bis vor das Hinterrad).
    c[seite & (z > -0.95) & (z < 0.85) & (y > 0.33) & (y < 0.39)] = WEISS
    # Weisse Linie an der Frontlippe.
    c[(z > 1.9) & (y >= 0.26) & (y < 0.29)] = WEISS
    # Hellblaue Schraffur auf der Haube: je Seite ein schraeges Band aus duennen Linien.
    haube = (z > 1.0) & (z < 2.05) & (ny > 0.35) & (y > 0.62)
    mitte = 0.24 + 0.2 * (z - 1.0)
    band = haube & (np.abs(ax - mitte) < 0.11 + 0.03 * (z - 1.0))
    c[band & (np.mod((z - 0.9 * ax) / 0.032, 1.0) < 0.42)] = HELLBLAU
    # Hellblaue Schraffur hinter dem Vorderrad (Kotfluegel/Tuer vorn), nach hinten ausduennend.
    kot = seite & (z > 0.45) & (z < 1.15) & (y > 0.42) & (y < 0.86)
    dicht = np.clip((z - 0.45) / 0.7, 0, 1)
    c[kot & (np.mod((z - 0.35 * y) / 0.035, 1.0) < 0.15 + 0.4 * dicht)] = HELLBLAU
    # Weisser Pferde-Umriss auf der Tuer, Kopf nach vorn.
    c[seite & pferd_an(PFERD_RAND, z, y, -0.15, 0.63, 1.0)] = WEISS
    Z = zonen(pos, nrm)
    for k, mm in Z.items():
        if k != 'heckblende':
            c[mm] = SCHWARZ
    return c.astype(np.uint8)


def farbe55(pos, nrm):
    """v1.8.95 BESTELLT mit Foto (Mustang GT3 #55): hellblau, Dach und Mitte der Haube schwarz, weisse Schraffur
    unten an Kotfluegel und Tuer und vor dem Hinterrad, weisse Pinselstriche vorn auf der Haube neben den
    Scheinwerfern, ein helles Pferd vor dem Hinterrad. Ohne Schriftzuege, Nummern und Logos."""
    T = _teile(pos, nrm)
    x, y, z, ax, nx, ny = T['x'], T['y'], T['z'], T['ax'], T['nx'], T['ny']
    c = np.empty((len(x), 3), np.float32); c[:] = HELLBLAU2
    seite = T['seite']
    # Schwarz: Dach und ein Keil auf der Haube zur Kabine hin.
    c[T['dach'] & (z < 0.75)] = TIEFSCHWARZ
    keil = T['haube'] & (z < 1.75) & (ax < 0.40 - 0.22 * np.clip(z - 0.95, 0, None))
    c[keil] = TIEFSCHWARZ
    # Weisse Pinselstriche vorn auf der Haube (Schraeglinien, nach vorn dichter).
    vorn = T['haube'] & (z > 1.55) & (ax > 0.28) & (ax < 0.72)
    c[vorn & schraffur(z + 1.2 * ax, 0.05, 0.15 + 0.45 * np.clip((z - 1.55) / 0.6, 0, 1))] = WEISS
    # Weisse Schraffur unten an Kotfluegel und Tuer: nach unten dichter.
    unten = seite & (z > -0.9) & (z < 1.35) & (y < 0.66)
    d = np.clip((0.66 - y) / 0.3, 0, 1)
    r = rauschen(pos, 0.06, 1)
    c[unten & schraffur(z + 0.45 * y, 0.045, 0.1 + 0.8 * d * (0.6 + 0.4 * r))] = WEISS
    # Weisse Spritzer vor und ueber dem Hinterrad (oben ausduennend).
    hinten = seite & (z < -0.85) & (z > -2.0) & (y > 0.55) & (y < 0.95)
    c[hinten & (rauschen(pos, 0.025, 2) > 0.62 + 0.25 * np.clip((y - 0.55) / 0.4, 0, 1))] = WEISS
    # Helles Pferd vor dem Hinterrad.
    c[seite & pferd_an(PFERD, z, y, -0.5, 0.68, 0.8)] = np.array([226, 243, 250])
    # Weisser Strich an der Frontlippe.
    c[(z > 1.9) & (y >= 0.26) & (y < 0.29)] = WEISS
    for mm in zonen(pos, nrm).values():
        c[mm] = SCHWARZ
    return c.astype(np.uint8)


def farbe88(pos, nrm):
    """v1.8.95 BESTELLT mit Foto (Mustang GT3 #88): schwarz mit Gold. Dach gold, auf der Haube je Seite ein Band aus
    goldenen Schraeglinien, goldene Schraffur hinter dem Vorderrad und am hinteren Kotfluegel, eine goldene Linie unter
    den Seitenfenstern und am Schweller. Ohne Schriftzuege, Nummern und Logos."""
    T = _teile(pos, nrm)
    x, y, z, ax, nx, ny = T['x'], T['y'], T['z'], T['ax'], T['nx'], T['ny']
    c = np.empty((len(x), 3), np.float32); c[:] = TIEFSCHWARZ
    seite = T['seite']
    dach = T['dach'] & (z < 0.75)
    c[dach] = GOLD
    c[dach & (ax > 0.47)] = GOLD_D
    # Haube: je Seite ein Band aus goldenen Schraeglinien zur Kabine hin.
    hb = T['haube'] & (ax > 0.22) & (ax < 0.6)
    c[hb & schraffur(z - 1.4 * ax, 0.07, 0.4)] = GOLD
    # Hinter dem Vorderrad: goldene Schraeglinien, nach hinten ausduennend.
    kot = seite & (z > 0.35) & (z < 1.2) & (y > 0.42) & (y < 0.9)
    c[kot & schraffur(z + 0.6 * y, 0.05, 0.1 + 0.4 * np.clip((z - 0.35) / 0.8, 0, 1))] = GOLD
    # Hinterer Kotfluegel: goldene Schraeglinien, nach hinten dichter.
    hk = seite & (z < -0.7) & (z > -2.0) & (y > 0.5) & (y < 0.92)
    c[hk & schraffur(z - 0.6 * y, 0.05, 0.1 + 0.45 * np.clip((-0.7 - z) / 1.0, 0, 1))] = GOLD
    # Goldene Linie unter den Seitenfenstern und am Schweller.
    c[seite & (z > -1.5) & (z < 0.9) & (np.abs(y - 0.93 + 0.05 * z) < 0.012)] = GOLD
    c[seite & (z > -1.0) & (z < 1.0) & (y > 0.30) & (y < 0.322)] = GOLD
    # Deckel hinten: goldene Kante.
    c[T['deck'] & (z < -1.95)] = GOLD_D
    for mm in zonen(pos, nrm).values():
        c[mm] = SCHWARZ
    return c.astype(np.uint8)


def farbe64(pos, nrm):
    """v1.8.95 BESTELLT mit Foto (Mustang GT3 #64): bunt mit Pinselkanten, von vorn nach hinten weiss, gelb (unten am
    Kotfluegel), rot (Tuer), blau (hinten). Auf der Haube rote Schraeglinien, auf dem Dach rot mit schwarzen
    Pinselstrichen, auf der roten Tuer ein weisser Pinselstrich. Ohne Schriftzuege, Nummern und Logos."""
    T = _teile(pos, nrm)
    x, y, z, ax, nx, ny = T['x'], T['y'], T['z'], T['ax'], T['nx'], T['ny']
    c = np.empty((len(x), 3), np.float32); c[:] = WEISS
    seite = T['seite']
    r = rauschen(pos, 0.09, 3); r2 = rauschen(pos, 0.03, 4)
    s = z + 0.45 * (y - 0.6) + 0.16 * (r - 0.5) + 0.05 * (r2 - 0.5)
    gelb = (s < 1.25) & (s >= 0.45) & (y < 0.66)
    rot = (s < 0.45) & (s >= -0.75)
    blau = s < -0.75
    c[gelb & ~T['haube']] = GELB64
    c[rot] = ROT
    c[blau] = BLAU64
    # Uebergaenge: schwarze Pinselspritzer entlang der Kanten.
    for kante in (0.45, -0.75):
        nahe = np.abs(s - kante) < 0.09
        c[nahe & (r2 > 0.66) & ~T['haube']] = TIEFSCHWARZ
    # Haube: rote Schraeglinien in der hinteren Haelfte.
    hb = T['haube'] & (z < 1.75)
    c[hb & schraffur(z + 0.25 * ax, 0.05, 0.3) & (r > 0.35)] = ROT
    # Dach: rot, nach hinten schwarze Pinselstriche, ganz hinten schwarz.
    dach = T['dach'] & (z < 0.75)
    c[dach] = ROT
    c[dach & ((z < -0.55) | (schraffur(z + 0.3 * ax, 0.06, 0.45) & (rauschen(pos, 0.05, 5) > 0.45 - 0.5 * np.clip(-z / 0.6, 0, 1))))] = TIEFSCHWARZ
    # Weisser Pinselstrich auf der roten Tuer.
    c[seite & rot & (np.abs(y - 0.66 - 0.18 * (z + 0.2)) < 0.05 * (0.4 + r)) & (z > -0.6) & (z < 0.25)] = WEISS
    # Front: blaue untere Ecken am Stossfaenger.
    c[(z > 1.95) & (y < 0.5) & (ax > 0.55)] = BLAU64
    for mm in zonen(pos, nrm).values():
        c[mm] = SCHWARZ
    return c.astype(np.uint8)


def farbe44(pos, nrm):
    """v1.8.95 BESTELLT mit Foto (Mustang GT3 #44): gelb mit zwei schwarzen Laengsstreifen ueber Front, Haube, Dach und
    Heck, schwarzes Feld unten an der Tuer, schwarze Zebrastreifen hinter dem Vorderrad und um den hinteren Kotfluegel
    und ein grosses schwarzes Pferd vor dem Hinterrad. Ohne Schriftzuege, Nummern und Logos."""
    T = _teile(pos, nrm)
    x, y, z, ax, nx, ny, nz = T['x'], T['y'], T['z'], T['ax'], T['nx'], T['ny'], T['nz']
    c = np.empty((len(x), 3), np.float32); c[:] = GELB
    seite = T['seite']
    # Zwei Streifen laengs (je 0,1 m breit, 0,1 m Abstand) oben und vorn bis zur Lippe, hinten bis zur Heckblende.
    oben = (ny > 0.3) & (y > 0.6)
    front = (z > 1.95) & (nz > 0.2) & (y > 0.3)
    streifen = (ax > 0.05) & (ax < 0.15)
    c[(oben | front) & streifen] = TIEFSCHWARZ
    # Schwarzes Feld unten an der Tuer, vordere Kante schraeg.
    feld = seite & (y < 0.47) & (z > -1.0) & (z < 0.55 + 0.6 * (0.47 - y))
    c[feld] = TIEFSCHWARZ
    wz = z + 0.025 * np.sin(y * 40)
    # Zebrastreifen hinter dem Vorderrad (nach hinten dichter) ...
    kot = seite & (z > 0.35) & (z < 1.25) & (y > 0.4) & (y < 0.86)
    tk = np.clip((z - 0.35) / 0.9, 0, 1)
    c[kot & schraffur(wz + 0.25 * y, 0.045, 0.62 * np.clip(np.sin(np.pi * tk), 0, 1) ** 0.7 * (0.55 + 0.45 * rauschen(pos, 0.08, 6)))] = TIEFSCHWARZ
    # ... und um den hinteren Kotfluegel (hinten fast geschlossen).
    hk = seite & (z < -0.95) & (y < 0.95)
    d = np.clip((-0.95 - z) / 0.7, 0, 1)
    c[hk & schraffur(wz - 0.35 * y, 0.045, 0.2 + 0.8 * d)] = TIEFSCHWARZ
    # Grosses schwarzes Pferd vor dem Hinterrad, Kopf nach vorn.
    c[seite & pferd_an(PFERD, z, y, -0.55, 0.68, 0.85)] = TIEFSCHWARZ
    for mm in zonen(pos, nrm).values():
        c[mm] = SCHWARZ
    return c.astype(np.uint8)


# v1.8.95: alle Lackierungen (id, Name, Datei, Farbfunktion); Indigo ist die Vorgabe des Mustang (VF_LIVREE_VORGABE).
LIVREEN = [('indigo', 'Indigo', 'mustanggt3_livree_indigo.jpg', farbe_indigo),
           ('hellblau', 'Hellblau / Weiß', 'mustanggt3_livree_hellblau.jpg', farbe55),
           ('gold', 'Schwarz / Gold', 'mustanggt3_livree_gold.jpg', farbe88),
           ('bunt', 'Weiß / Rot / Blau', 'mustanggt3_livree_bunt.jpg', farbe64),
           ('gelb', 'Gelb / Schwarz', 'mustanggt3_livree_gelb.jpg', farbe44)]


def auffuellen(bild, m, schritte=6):
    """Farbe in leere Texel um die UV-Inseln ziehen (gegen Naehte bei Mipmaps)."""
    b = bild.astype(np.float32); m = m.copy()
    for _ in range(schritte):
        summe = np.zeros_like(b); zahl = np.zeros(m.shape, np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (1, 1), (-1, 1), (1, -1)):
            mm = np.roll(np.roll(m, dy, 0), dx, 1)
            summe += np.roll(np.roll(b, dy, 0), dx, 1) * mm[..., None]
            zahl += mm
        neu = (~m) & (zahl > 0)
        b[neu] = summe[neu] / zahl[neu][:, None]
        m = m | neu
    return b


def textur(pos, nrm, m, farbfn):
    G = pos.shape[0]
    bild = np.zeros((G, G, 3), np.float32); bild[:] = (60, 60, 64)
    bild[m] = farbfn(pos[m], nrm[m])
    bild = auffuellen(bild, m, 4 * UEBER)
    im = Image.fromarray(np.clip(bild, 0, 255).astype(np.uint8))         # Zeile 0 = v 0 (wie die App)
    return im.resize((N, N), Image.LANCZOS)


def neutral(pos, nrm):
    c = np.full((len(pos), 3), 232, np.float32)
    for mm in zonen(pos, nrm).values():
        c[mm] = SCHWARZ
    return c


def reifen():
    """Markenschrift (gelb) und Kaestchen auf den Reifenflanken entfernen: die Flankenbaender oben und unten der
    Textur sind sonst einfarbig (15, 15, 15); die Laufflaeche in der Mitte bleibt."""
    pfad = ORD + 'mustanggt3_tire.jpg'
    a = np.asarray(Image.open(pfad).convert('RGB')).astype(np.int16)
    H = a.shape[0]
    zeile = np.arange(H)[:, None]
    flanke = (zeile < H * 0.245) | (zeile > H * 0.76)
    m = flanke & (np.abs(a - 15).max(axis=2) > 10)
    if not m.any():
        return False
    for _ in range(3):
        m = m | np.roll(m, 1, 0) | np.roll(m, -1, 0) | np.roll(m, 1, 1) | np.roll(m, -1, 1)
    m &= flanke
    a[m] = 15
    Image.fromarray(a.astype(np.uint8)).save(pfad, quality=92)
    return True


def uv_spiegeln():
    """v -> 1 - v fuer alle Ecken in auto.bin und auto_perf.bin, nur einmal (Merker in auto.json)."""
    meta = json.load(open(ORD + 'auto.json', encoding='utf-8'))
    if meta.get('uvV') == 'app':
        return False
    for name in ('auto', 'auto_perf'):
        if not os.path.exists(ORD + name + '.json'):
            continue
        m = json.load(open(ORD + name + '.json', encoding='utf-8'))
        daten = bytearray(open(ORD + name + '.bin', 'rb').read())
        n = m['ecken']
        v = np.frombuffer(bytes(daten[:n * 32]), dtype='<f4').reshape(n, 8).copy()
        v[:, 7] = 1.0 - v[:, 7]
        daten[:n * 32] = v.astype('<f4').tobytes()
        open(ORD + name + '.bin', 'wb').write(daten)
    meta['uvV'] = 'app'
    json.dump(meta, open(ORD + 'auto.json', 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, indent=1)
    return True


def main():
    import sys
    if uv_spiegeln():
        print('auto.bin/auto_perf.bin: v gespiegelt')
    nur = set(sys.argv[1:])
    D = dreiecke()
    pos, nrm, m = karte(D, N * UEBER)
    print(len(D), 'Dreiecke,', int(m.sum()), 'Texel')
    if not nur or 'original' in nur:
        textur(pos, nrm, m, farbe).save(ORD + 'mustanggt3_lack.jpg', quality=90)
        textur(pos, nrm, m, neutral).save(ORD + 'mustanggt3_lack_neutral.jpg', quality=90)
        print('mustanggt3_lack.jpg und mustanggt3_lack_neutral.jpg geschrieben')
    for lid, _, datei, fn in LIVREEN:
        if nur and lid not in nur:
            continue
        # v1.8.95: nicht groesser als die alte Indigo-Textur (118 KB, APK klein): Qualitaet 76, bei Bedarf weniger.
        im = textur(pos, nrm, m, fn)
        for q in (76, 72, 68, 64):
            im.save(ORD + datei, quality=q)
            if os.path.getsize(ORD + datei) <= 118 * 1024:
                break
        print(lid, '->', datei)
    meta = json.load(open(ORD + 'auto.json', encoding='utf-8'))
    # vorschau: Garagenbild je Lackierung (tools/vorschau_bilder.py); die Vorgabe (erste) ist vorschau.webp.
    liste = [{'id': lid, 'name': name, 'tex': datei, 'vorschau': 'vorschau.webp' if i == 0 else 'vorschau_' + lid + '.webp'}
             for i, (lid, name, datei, _) in enumerate(LIVREEN)]
    if meta['livree'].get('list') != liste:
        meta['livree']['list'] = liste
        json.dump(meta, open(ORD + 'auto.json', 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, indent=1)
        print('auto.json: Lackierungen eingetragen')
    if reifen():
        print('mustanggt3_tire.jpg: Markenschrift entfernt')


if __name__ == '__main__':
    main()
