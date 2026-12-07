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
Dazu die Lackierung "Indigo" (mustanggt3_livree_indigo.jpg; BESTELLT mit Foto: "Also build this livery", Mustang
GT3 #64), siehe farbe64. Keine Schriftzuege, Nummern oder Logos; auch die Reifenflanken (mustanggt3_tire.jpg) verlieren ihre Markenschrift.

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




def farbe64(pos, nrm):
    """Zweite Lackierung "Indigo" nach einem Foto des Nutzers (Mustang GT3 #64, ohne Nummern und Schriftzuege):
    indigo, Heck weiss mit einem Verlauf aus weissen Linien davor, rote Heckecken, weisser Streifen unten an der
    Seite, weisse Linie an der Frontlippe, hellblaue Schraffur auf der Haube und hinter dem Vorderrad."""
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    ax = np.abs(x)
    nx, ny, nz = nrm[:, 0], nrm[:, 1], nrm[:, 2]
    c = np.empty((len(x), 3), np.float32); c[:] = INDIGO
    dach = (y > 1.05) & (ny > 0.5) & (z > -1.15)
    # Heck: weiss, davor ein Verlauf aus weissen Linien (zum Heck hin breiter).
    ph = np.mod((z + 0.3 * y) / 0.06, 1.0)
    breite = np.clip((-0.55 - (z + 0.3 * (y - 0.7))) / 0.95, 0.0, 1.0)
    weiss = (ph < breite) & ~dach
    c[weiss] = WEISS
    # Rote Heckecken.
    c[(z < -1.85) & (y < 0.78) & (ax > 0.5)] = ROT
    # Weisser Streifen unten an der Seite, steigt hinten an.
    seite = (ax > 0.7) & (np.abs(nx) > 0.45)
    lauf = 0.36 + np.clip(-0.55 - z, 0, None) * 0.35
    c[seite & (z > -1.1) & (z < 1.2) & (np.abs(y - lauf) < 0.03)] = WEISS
    # Weisse Linie an der Frontlippe.
    c[(z > 1.9) & (y >= 0.26) & (y < 0.29)] = WEISS
    # Hellblaue Schraffur auf der Haube: je Seite ein schraeges Band aus duennen Linien.
    haube = (z > 1.0) & (z < 2.05) & (ny > 0.35) & (y > 0.62)
    mitte = 0.24 + 0.2 * (z - 1.0)
    band = haube & (np.abs(ax - mitte) < 0.11 + 0.03 * (z - 1.0))
    linien = np.mod((z - 0.9 * ax) / 0.032, 1.0) < 0.42
    c[band & linien] = HELLBLAU
    # Hellblaue Schraffur hinter dem Vorderrad (Kotfluegel/Tuer vorn), nach hinten ausduennend.
    kot = seite & (z > 0.45) & (z < 1.15) & (y > 0.42) & (y < 0.86)
    dicht = np.clip((z - 0.45) / 0.7, 0, 1)
    c[kot & (np.mod((z - 0.35 * y) / 0.035, 1.0) < 0.15 + 0.4 * dicht)] = HELLBLAU
    for mm in zonen(pos, nrm).values():
        c[mm] = SCHWARZ
    return c.astype(np.uint8)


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
    if uv_spiegeln():
        print('auto.bin/auto_perf.bin: v gespiegelt')
    D = dreiecke()
    pos, nrm, m = karte(D, N * UEBER)
    print(len(D), 'Dreiecke,', int(m.sum()), 'Texel')
    textur(pos, nrm, m, farbe).save(ORD + 'mustanggt3_lack.jpg', quality=90)
    textur(pos, nrm, m, neutral).save(ORD + 'mustanggt3_lack_neutral.jpg', quality=90)
    textur(pos, nrm, m, farbe64).save(ORD + 'mustanggt3_livree_indigo.jpg', quality=90)
    print('mustanggt3_lack.jpg, mustanggt3_lack_neutral.jpg und mustanggt3_livree_indigo.jpg geschrieben')
    meta = json.load(open(ORD + 'auto.json', encoding='utf-8'))
    liste = [{'id': 'indigo', 'name': 'Indigo', 'tex': 'mustanggt3_livree_indigo.jpg'}]
    if meta['livree'].get('list') != liste:
        meta['livree']['list'] = liste
        json.dump(meta, open(ORD + 'auto.json', 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, indent=1)
        print('auto.json: Lackierung Indigo eingetragen')
    if reifen():
        print('mustanggt3_tire.jpg: Markenschrift entfernt')


if __name__ == '__main__':
    main()
