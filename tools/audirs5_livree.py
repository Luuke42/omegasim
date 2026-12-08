#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Lackierungen des Audi RS5 DTM (img/autos/audirs5/) nach Fotos, ohne Markennamen.

v1.8.105 BESTELLT mit vier Fotos: "Und füge für den Audi RS5 noch die Lackierungen aus den Bildern hinzu (alle anderen
ausblenden)". Wie tools/mustang_livree.py und tools/p992_livree.py: jedes Dreieck der Karosserie (EXT_CarPaint) wird in
den UV-Raum gerastert, jedes Texel nach seinem Ort am Auto gefaerbt (doppelte Aufloesung, dann verkleinert = glatte
Kanten; die Raender um die UV-Inseln werden aufgefuellt). Nachgebaut (nur Farbflaechen, keine Schriftzuege, Logos,
Ringe oder Startnummern):
  - weiss  "Weiß / Rot":       weiss, Front und Heck rot, rote Keile an der Seite, rote Dachkanten;
  - schwarz "Schwarz / Rot":   mattschwarz, grosses rotes X auf dem Dach, rote Linien an der Seite, Heck weiss, weisse
                               Felder mit schwarzen Schraegstreifen unten an der Seite, rote Spiegel;
  - rot    "Rot / Weiß":       rot, weisser Quadratrahmen auf dem Dach, weisse Linie quer ueber die Tueren, weisse Streifen
                               und Schraegfelder unten an der Seite, Front unten schwarz mit weissen Ecken;
  - blau   "Blau / Neongelb":  blau, neongelbe Linien auf Haube und Tuer, neongelbe Spiegel und Frontecken, unten an der
                               hinteren Seite weiss mit blauen Schraegstreifen.
Schwarz bleibt in allen Lackierungen, was die Grundtextur schwarz zeigt (Luftauslaesse auf der Haube, Splitter,
Schweller-Leitbleche, Diffusor; kleine Schrift wird vorher weggefiltert), dazu der Heckfluegel.

UV-Lage (geprueft): die Grundtextur trifft ohne Spiegelung (kein "uvV" wie beim Mustang). Ein Teil der Dreiecke liegt
bei v < 0 oder v > 1 (Unterseite des Splitters u. a.); die App wiederholt Texturen mit Zweierpotenz-Groesse (REPEAT),
darum wird v je Dreieck auf 0..1 zurueckgeschoben und diese Dreiecke zuerst gerastert (die Hauptflaechen gewinnen).

Ausserdem einmalig (Merker "markenErsetzt" in auto.json): Bannerschrift, Startnummer und Fahrername auf den Scheiben
(audirs5_ext_windows.webp, audirs5_ext_windows_frame.webp; das weisse Band bleibt wie auf den Fotos), die Markenschrift
auf den Reifenflanken (audirs5_ext_tire.webp) und das Typenschild im Kuehlergrill (audirs5_audi_rs5_grill.webp) werden
uebermalt.

Die Texturen sind WebP und nicht groesser als die alte Karosserietextur (audirs5_ext_carpaint.webp, 96388 Byte).
Die Vorschaubilder danach mit: NUR_LIVREE=<id> python tools/vorschau_bilder.py img/autos/audirs5 (je Lackierung).
Aufruf (aus dem Repo): python tools/audirs5_livree.py [<id> ...]
"""
import json
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mustang_livree import karte, auffuellen, schraffur, rauschen   # noqa: E402

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ORD = os.path.join(REPO, 'img', 'autos', 'audirs5') + os.sep
TEIL = 'EXT_CarPaint'
BASIS = 'audirs5_ext_carpaint.webp'
MAX_BYTE = 96388          # Groesse der alten Karosserietextur
N = 1024
UEBER = 2

WEISS = np.array([238, 238, 240]); ROT = np.array([206, 18, 30]); SCHWARZ = np.array([18, 18, 20])
MATT = np.array([34, 34, 37]); BLAU = np.array([22, 120, 212]); NEON = np.array([214, 238, 28])


def dreiecke():
    meta = json.load(open(ORD + 'auto.json', encoding='utf-8'))
    daten = open(ORD + 'auto.bin', 'rb').read()
    n = meta['ecken']
    v = np.frombuffer(daten[:n * 32], dtype='<f4').reshape(n, 8)
    ab = meta['indexAb']
    out = []
    for t in meta['teile']:
        if t.get('name') != TEIL:
            continue
        idx = np.frombuffer(daten[ab + t['index0'] * 2: ab + (t['index0'] + t['indizes']) * 2], dtype='<u2').astype(np.int64) + t['ecke0']
        out.append(v[idx].reshape(-1, 3, 8))
    D = np.concatenate(out).copy()
    # v je Dreieck auf 0..1 (REPEAT in der App); verschobene Dreiecke zuerst, damit die Hauptflaechen gewinnen.
    k = np.floor(D[:, :, 7].mean(1))
    D[:, :, 7] -= k[:, None]
    return np.concatenate([D[k != 0], D[k == 0]])


def basis_dunkel(G):
    """Schwarze Teile der Grundtextur (Luftauslaesse, Splitter, Leitbleche, Diffusor) als Maske G x G; kleine Schrift
    faellt durch das Oeffnen (Max- dann Min-Filter) weg."""
    a = Image.open(ORD + BASIS).convert('L')
    mk = a.point(lambda q: 0 if q < 45 else 255)
    o = mk.filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.MinFilter(9))
    return np.asarray(o.resize((G, G), Image.NEAREST)) < 128


def _teile(pos, nrm):
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    nx, ny, nz = nrm[:, 0], nrm[:, 1], nrm[:, 2]
    ax = np.abs(x)
    T = {'x': x, 'y': y, 'z': z, 'ax': ax, 'nx': nx, 'ny': ny, 'nz': nz}
    T['fluegel'] = (z < -2.25) & (y > 0.95)
    T['seite'] = (ax > 0.55) & (np.abs(nx) > 0.3)
    T['dach'] = (y > 1.0) & (ny > 0.5) & (z > -1.35) & (z < 0.45)
    T['haube'] = (z > 0.45) & (z < 2.25) & (ny > 0.35) & (y > 0.5)
    T['deck'] = (z < -1.45) & (ny > 0.45) & (y > 0.8) & ~T['fluegel']
    T['front'] = (z > 1.85) & (nz > 0.3)
    T['heck'] = (z < -2.15) & (nz < -0.3) & ~T['fluegel']
    T['spiegel'] = (ax > 0.8) & (y > 0.86) & (z > 0.3) & (z < 0.8)
    T['unten'] = y < 0.2
    return T


def schwarz_teile(c, T, dk, ausser=None):
    m = dk | T['fluegel'] | T['unten']
    if ausser is not None:
        m &= ~ausser
    c[m] = SCHWARZ


def farbe_weiss(pos, nrm, dk):
    """Foto 1: weiss, Front und Heck rot, rote Keile an der Seite, rote Dachkanten, schwarze Spiegel."""
    T = _teile(pos, nrm)
    x, y, z, ax = T['x'], T['y'], T['z'], T['ax']
    c = np.empty((len(x), 3), np.float32); c[:] = WEISS
    seite = T['seite']
    # Front: Stossfaenger rot, an der Seite bis zum Radlauf, oben bis unter die Scheinwerfer.
    c[(z > 1.72) & (y < 0.56 + 0.25 * np.clip(z - 1.95, 0, None)) & ~T['haube']] = ROT
    # Heck: Stossfaenger und hinterer Kotfluegel rot, vorn schraeg begrenzt (oben weiter hinten).
    hinten = (z < -1.72 - 0.35 * np.clip(y - 0.55, 0, None)) & ~T['deck']
    c[hinten] = ROT
    # Roter Keil an der hinteren Tuer: vom Heck nach vorn spitz zulaufend, ueber dem Schweller.
    t = np.clip(-z / 1.0, 0, 1)
    keil = seite & (z < 0.0) & (y > 0.34) & (y < 0.34 + 0.42 * t)
    c[keil] = ROT
    # Roter Keil hinter dem Vorderrad (schmaler, zeigt nach hinten).
    t2 = np.clip(z / 0.95, 0, 1)
    c[seite & (z > 0.0) & (z < 0.95) & (y > 0.36) & (y < 0.36 + 0.2 * t2)] = ROT
    # Dach: rote Kanten links und rechts.
    c[T['dach'] & (ax > 0.42) & (ax < 0.5)] = ROT
    c[T['spiegel']] = SCHWARZ
    schwarz_teile(c, T, dk)
    return c.astype(np.uint8)


def farbe_schwarz(pos, nrm, dk):
    """Foto 2: mattschwarz, rotes X auf dem Dach, rote Linien an der Seite, Heck weiss, unten weisse Felder mit
    schwarzen Schraegstreifen, rote Spiegel."""
    T = _teile(pos, nrm)
    x, y, z, ax = T['x'], T['y'], T['z'], T['ax']
    c = np.empty((len(x), 3), np.float32); c[:] = MATT
    seite = T['seite']
    # Heck weiss: hinterer Kotfluegel ab dem Radlauf, Stossfaenger und Heckdeckel.
    hinten = (z < -1.62 - 0.3 * np.clip(y - 0.6, 0, None))
    c[hinten] = WEISS
    # Unten an der Seite (ueber dem schwarzen Schweller): weisses Feld mit schwarzen Schraegstreifen, vorn locker.
    feld = seite & (z > -1.0) & (z < 0.75) & (y > 0.33) & (y < 0.47 - 0.06 * np.clip((0.75 - z) / 1.75, 0, 1))
    c[feld] = WEISS
    d = np.clip((0.75 - z) / 1.75, 0, 1)
    c[feld & schraffur(z - 0.8 * y, 0.09, 0.75 - 0.45 * d)] = MATT
    # Rote Linie an der Seite: von vorn unten nach hinten steigend, hinten spitz nach oben.
    lin = 0.48 + 0.1 * np.clip(0.8 - z, 0, None)
    c[seite & (z > -1.15) & (z < 0.85) & (np.abs(y - lin) < 0.017)] = ROT
    c[seite & (z > -1.45) & (z <= -1.15) & (np.abs(y - (0.678 + 0.9 * (-1.15 - z))) < 0.02)] = ROT
    # Zweite rote Linie unter den Seitenfenstern (vordere Tuer).
    c[seite & (z > -0.2) & (z < 0.55) & (np.abs(y - 0.86) < 0.012)] = ROT
    # Grosses rotes X auf dem Dach (zwei gekreuzte Balken).
    zc = -0.3
    for s in (1, -1):
        c[T['dach'] & (np.abs((z - zc) - s * 1.35 * x) < 0.09) & (ax < 0.47)] = ROT
    # Front: Ecken unten weiss mit rotem Abschluss.
    fr = (z > 1.75) & (y < 0.42) & (y > 0.2) & (ax > 0.45)
    c[fr] = WEISS
    c[fr & (y < 0.25)] = ROT
    c[T['spiegel']] = ROT
    schwarz_teile(c, T, dk)
    return c.astype(np.uint8)


def farbe_rot(pos, nrm, dk):
    """Foto 3: rot, weisser Quadratrahmen auf dem Dach, weisse Linie quer ueber die Tueren, weisse Streifen und
    Schraegfelder unten, Front unten schwarz mit weissen Ecken, schwarze Spiegel."""
    T = _teile(pos, nrm)
    x, y, z, ax = T['x'], T['y'], T['z'], T['ax']
    c = np.empty((len(x), 3), np.float32); c[:] = ROT
    seite = T['seite']
    # Weisser Quadratrahmen auf dem Dach.
    zc, h, b = -0.3, 0.38, 0.06
    q = T['dach'] & (np.maximum(ax, np.abs(z - zc)) < h) & (np.maximum(ax, np.abs(z - zc)) > h - b)
    c[q] = WEISS
    # Weisse Linie ueber die Tueren: hinter dem Vorderrad mittig, nach hinten bis unter das hintere Seitenfenster.
    lin = 0.56 + 0.2 * np.clip((0.9 - z) / 2.2, 0, 1)
    c[seite & (z > -1.45) & (z < 0.95) & (np.abs(y - lin) < 0.014)] = WEISS
    # Weisser Streifen unten an den Tueren, darunter (auf dem schwarzen Schweller) weisse Schraegfelder.
    c[seite & (z > -0.95) & (z < 0.9) & (y > 0.40) & (y < 0.45)] = WEISS
    sf = seite & (z > -0.95) & (z < 0.9) & (y > 0.2) & (y <= 0.36) & schraffur(z + 1.2 * y, 0.22, 0.4)
    # Front: unten schwarz, an den Ecken ein weisser Bogen vom Scheinwerfer zum Radlauf.
    c[T['front'] & (y < 0.42) & (ax < 0.55)] = SCHWARZ
    ecke = (z > 1.6) & (ax > 0.55) & (y > 0.22) & (y < 0.5) & (np.abs(y - (0.3 + 0.35 * (z - 1.6))) < 0.06)
    c[ecke] = WEISS
    # Heck unten: weisse Schraegstreifen an der Ecke.
    he = (z < -1.85) & (y > 0.22) & (y < 0.45) & (ax > 0.5)
    c[he & schraffur(z + 0.9 * y, 0.08, 0.4)] = WEISS
    c[T['spiegel']] = SCHWARZ
    schwarz_teile(c, T, dk)
    c[sf] = WEISS
    return c.astype(np.uint8)


def farbe_blau(pos, nrm, dk):
    """Foto 4: blau, neongelbe Linien auf der Haube und hinter dem Vorderrad, neongelbe Spiegel und Frontecken, hintere
    Seite unten weiss mit blauen Schraegstreifen."""
    T = _teile(pos, nrm)
    x, y, z, ax = T['x'], T['y'], T['z'], T['ax']
    c = np.empty((len(x), 3), np.float32); c[:] = BLAU
    seite = T['seite']
    # Haube: je Seite zwei neongelbe Linien von vorn aussen schraeg zur Scheibe.
    hb = T['haube'] & (z < 2.1)
    for off in (0.0, 0.07):
        c[hb & (np.abs(ax - (0.62 - off - 0.22 * (2.0 - z))) < 0.018)] = NEON
    # Hinter dem Vorderrad: zwei neongelbe Keile, nach hinten schmal.
    for y0, hh in ((0.62, 0.05), (0.52, 0.035)):
        t = np.clip((z - 0.0) / 0.95, 0, 1)
        c[seite & (z > 0.0) & (z < 0.95) & (y > y0 - 0.08 * (1 - t)) & (y < y0 - 0.08 * (1 - t) + hh * t + 0.006)] = NEON
    # Hintere Seite unten weiss mit blauen Schraegstreifen; davor eine neongelbe Linie.
    w = seite & (z < 0.1) & (z > -2.2) & (y > 0.32) & (y < 0.5 + 0.1 * np.clip((-0.4 - z) / 1.0, 0, 1)) & (y < 0.4 + 0.6 * (0.1 - z))
    c[w] = WEISS
    c[w & schraffur(z - 0.9 * y, 0.1, 0.35) & (z < -1.0)] = BLAU
    c[seite & (z < 0.7) & (z > 0.0) & (np.abs(y - 0.40 - 0.12 * np.clip((0.7 - z), 0, 1)) < 0.014)] = NEON
    # Front: neongelbe Ecken unten.
    c[(z > 1.75) & (y < 0.36) & (y > 0.2) & (ax > 0.55)] = NEON
    c[T['spiegel']] = NEON
    schwarz_teile(c, T, dk)
    return c.astype(np.uint8)


LIVREEN = [('weiss', 'Weiß / Rot', 'audirs5_livree_weiss.webp', farbe_weiss, None),
           ('schwarz', 'Schwarz / Rot', 'audirs5_livree_schwarz.webp', farbe_schwarz, 0.5),
           ('rot', 'Rot / Weiß', 'audirs5_livree_rot.webp', farbe_rot, None),
           ('blau', 'Blau / Neongelb', 'audirs5_livree_blau.webp', farbe_blau, None)]


def textur(pos, nrm, m, dk, farbfn):
    G = pos.shape[0]
    bild = np.zeros((G, G, 3), np.float32); bild[:] = (40, 40, 44)
    bild[m] = farbfn(pos[m], nrm[m], dk[m])
    bild = auffuellen(bild, m, 4 * UEBER)
    im = Image.fromarray(np.clip(bild, 0, 255).astype(np.uint8))      # Zeile 0 = v 0 (wie die App)
    return im.resize((N, N), Image.LANCZOS)


def speichern(im, datei):
    for q in (82, 76, 70, 64, 58):
        im.save(ORD + datei, 'WEBP', quality=q, method=6)
        if os.path.getsize(ORD + datei) <= MAX_BYTE:
            return q
    return q


# ---- einmalig: Markenschrift in den Grundtexturen ----------------------------------------------------------------
def scheiben(datei):
    """Bannerschrift oben auf Front- und Heckscheibe weiss uebermalen (das Band bleibt), Startnummer und Fahrername
    (mit Flagge) in das Scheibengrau."""
    p = ORD + datei
    a = np.asarray(Image.open(p).convert('RGB')).astype(np.int16).copy()
    H, W = a.shape[:2]
    s = H / 512.0
    glas = np.median(a[int(300 * s):int(340 * s), int(330 * s):int(380 * s)].reshape(-1, 3), axis=0)
    hell = a.min(axis=2) > 200
    for y0, y1 in ((0, 56), (186, 250)):
        for yy in range(int(y0 * s), int(y1 * s)):
            xs = np.nonzero(hell[yy, :int(320 * s)])[0]
            if len(xs) > 10:
                a[yy, xs.min():xs.max() + 1] = 255
    for x0, y0, x1, y1 in ((15, 55, 125, 135), (175, 388, 220, 420), (175, 432, 220, 466), (255, 400, 275, 450)):
        bx = a[int(y0 * s):int(y1 * s), int(x0 * s):int(x1 * s)]
        weg = np.abs(bx - glas).max(axis=2) > 18
        weg &= bx.max(axis=2) > 30            # schwarze Rahmenlinien bleiben
        bx[weg] = glas
    Image.fromarray(a.astype(np.uint8)).save(p, 'WEBP', quality=88, method=6)


def reifen(datei):
    """Markenschrift, Zeichen und Pfeile auf der Reifenflanke in das Flankengrau."""
    p = ORD + datei
    a = np.asarray(Image.open(p).convert('RGB')).astype(np.int16).copy()
    ring = a.max(axis=2) > 12
    grau = np.median(a[ring & (a.max(axis=2) < 70)].reshape(-1, 3), axis=0)
    # Die Flanke ist ein Ring um das schwarze Loch in der Mitte: Schrift, Schriftfelder und Konturen liegen darin, also
    # wird der ganze Ring (ab 3 px ausserhalb des Lochs) einfarbig wie bei tools/mustang_livree.py.
    H, W = a.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W]
    r = np.hypot(xx - (W - 1) / 2, yy - (H - 1) / 2)
    ri = r.astype(int)
    dunkel = np.bincount(ri.ravel(), weights=(~ring).ravel()) / np.maximum(1, np.bincount(ri.ravel()))
    r_loch = 0
    while r_loch + 1 < len(dunkel) and dunkel[r_loch + 1] > 0.9:    # Loch: von der Mitte aus fast nur Schwarz
        r_loch += 1
    a[r > r_loch + 3] = grau
    Image.fromarray(a.astype(np.uint8)).save(p, 'WEBP', quality=88, method=6)


def grill(datei):
    """Typenschild im Kuehlergrill (helle Schrift) in das Grilldunkel."""
    p = ORD + datei
    a = np.asarray(Image.open(p).convert('RGB')).astype(np.int16).copy()
    H = a.shape[0]
    s = H / 512.0
    y0, y1, x0, x1 = int(305 * s), int(335 * s), int(150 * s), int(360 * s)
    bx = a[y0:y1, x0:x1]
    dunkel = np.median(bx.reshape(-1, 3), axis=0)
    w = Image.fromarray(((bx.max(axis=2) > 95) * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(3))
    bx[np.asarray(w) > 128] = dunkel
    Image.fromarray(a.astype(np.uint8)).save(p, 'WEBP', quality=88, method=6)


def marken_ersetzen(meta):
    if meta.get('markenErsetzt'):
        return False
    scheiben('audirs5_ext_windows.webp')
    scheiben('audirs5_ext_windows_frame.webp')
    reifen('audirs5_ext_tire.webp')
    grill('audirs5_audi_rs5_grill.webp')
    meta['markenErsetzt'] = True
    return True


def main():
    nur = set(sys.argv[1:])
    meta = json.load(open(ORD + 'auto.json', encoding='utf-8'))
    if marken_ersetzen(meta):
        print('Scheiben, Reifen und Grill: Schriftzuege uebermalt')
    D = dreiecke()
    G = N * UEBER
    pos, nrm, m = karte(D, G)
    dk = basis_dunkel(G)
    print(len(D), 'Dreiecke,', int(m.sum()), 'Texel')
    for lid, _, datei, fn, _g in LIVREEN:
        if nur and lid not in nur:
            continue
        q = speichern(textur(pos, nrm, m, dk, fn), datei)
        print(lid, '->', datei, os.path.getsize(ORD + datei), 'Byte, Qualitaet', q)
    # vorschau: Garagenbild je Lackierung (tools/vorschau_bilder.py), die Vorgabe (erste) ist vorschau.webp.
    liste = []
    for i, (lid, name, datei, _, glanz) in enumerate(LIVREEN):
        e = {'id': lid, 'name': name, 'tex': datei, 'vorschau': 'vorschau.webp' if i == 0 else 'vorschau_' + lid + '.webp'}
        if glanz:
            e['glanz'] = glanz
        liste.append(e)
    meta['livree'] = {'paint': BASIS, 'list': liste}
    json.dump(meta, open(ORD + 'auto.json', 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, indent=1)
    print('auto.json: Lackierungen eingetragen')


if __name__ == '__main__':
    main()
