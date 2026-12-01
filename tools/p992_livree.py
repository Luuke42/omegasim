#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Lackierungen des Porsche 992 GT3 R (img/autos/p992gt3r/) wie bei den Carrera-HYBRID-Porsches.

v1.7.10 BESTELLT: "Porsche 992 Lackierung: wie bei Carrera-Hybrid-Porsches die Standardlackierung einbauen (Dach und
Motorhaube in anderer Farbe mit Streifen)." Vorlagen: photos/18056.jpg, 21657.jpg, 22588.jpg (schwarz mit einem roten
Mittelstreifen, rot und weiss mit zwei schwarzen Streifen; Motorhaube, Dach und Heckdeckel silbern).

Die Karosserie (Teile "EXT_Carpaint_Inst") hat eine echte UV-Abwicklung, ihre Textur war aber nur ein einfarbiges
4x4-Bild. Dieses Skript malt eine Textur, indem es jedes Dreieck der Karosserie in den UV-Raum rastert und jedes Texel
nach seinem Ort am Auto faerbt:
  - silbern: nach oben weisende Flaechen (Normale y > 0,72) im Mittelband (|x| < 0,6 m) ueber 0,5 m Hoehe,
    von der Fronthaube bis zum Heckdeckel (Motorhaube, Dach, Heck);
  - Streifen laengs in der Mitte darauf (schwarze Variante: ein roter, sonst zwei schwarze);
  - sonst die Wagenfarbe.
Ausserdem: die v-Koordinaten der Karosserie liegen im Modell bei -1..0; die App liest Modelltexturen mit CLAMP, also
landete bisher jedes Texel auf der ersten Zeile. Das Skript schiebt sie (einmalig) um +1 nach 0..1 - in auto.bin und
auto_perf.bin.

Schreibt: p992gt3r_ext_carpaint_inst.jpg (= schwarz, die neue Standardlackierung), p992gt3r_livree_rot.jpg,
p992gt3r_livree_weiss.jpg und den Eintrag "livree" in auto.json.
Aufruf (aus dem Repo): python tools/p992_livree.py
"""
import json
import os
import struct
import numpy as np
from PIL import Image, ImageFilter

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ORDNER = os.path.join(REPO, 'img', 'autos', 'p992gt3r')
TEIL = 'EXT_Carpaint_Inst'
N = 1024

FARBEN = {
    'schwarz': {'wagen': (24, 24, 26), 'streifen': (200, 32, 26), 'doppelt': False},
    'rot': {'wagen': (214, 44, 28), 'streifen': (22, 22, 24), 'doppelt': True},
    # v1.7.10: Vorlage des Nutzers (blau von oben und von der Seite, Streifen ueber Haube, Dach und Heck)
    'blau': {'wagen': (28, 112, 214), 'streifen': (22, 22, 24), 'doppelt': True},
    # v1.7.10 GEMELDET: "the white car should have a red not silver top and black stripe. One stripe only, not two."
    'weiss': {'wagen': (236, 236, 233), 'oben': (214, 44, 28), 'streifen': (22, 22, 24), 'doppelt': False},
}
SILBER = (176, 179, 184)


def lade(name):
    meta = json.load(open(os.path.join(ORDNER, name + '.json'), encoding='utf-8'))
    daten = bytearray(open(os.path.join(ORDNER, name + '.bin'), 'rb').read())
    return meta, daten


def v_verschieben(meta, daten):
    """v der Karosserie-Ecken um +1, wenn sie noch negativ liegen. True, wenn geaendert."""
    n = meta['ecken']
    v = np.frombuffer(bytes(daten[:n * 32]), dtype='<f4').reshape(n, 8).copy()
    geaendert = False
    for t in meta['teile']:
        if t.get('name') != TEIL:
            continue
        a, b = t['ecke0'], t['ecke0'] + t['ecken']
        if v[a:b, 7].max() <= 0.0001:
            v[a:b, 7] += 1.0
            geaendert = True
    if geaendert:
        daten[:n * 32] = v.astype('<f4').tobytes()
    return geaendert


def dreiecke(meta, daten):
    n = meta['ecken']
    v = np.frombuffer(bytes(daten[:n * 32]), dtype='<f4').reshape(n, 8)
    ab = meta['indexAb']
    out = []
    for t in meta['teile']:
        if t.get('name') != TEIL:
            continue
        idx = np.frombuffer(bytes(daten[ab + t['index0'] * 2: ab + (t['index0'] + t['indizes']) * 2]), dtype='<u2').astype(np.int64) + t['ecke0']
        out.append(v[idx].reshape(-1, 3, 8))
    return np.concatenate(out)


def farbe_fuer(pos, nrm, art):
    """pos, nrm: (k,3). Liefert (k,3) uint8.

    v1.7.10 GEMELDET zum ersten Entwurf: "nicht die ganze Oberseite silbern, beim schwarzen nur das Dach und der vordere
    Teil, der nach unten geht. Achte mehr auf Front und Heck." Deshalb drei Zonen laengs (z: +vorn):
      - Dach: zwischen Windschutzscheibe und Heckscheibe (z -1,15 .. 0,75), oben (Normale y > 0,72), |x| < 0,6;
      - Fronthaube: der abfallende Teil hinter der Windschutzscheibe (z 0,75 .. 1,45), |x| < 0,5, Normale y > 0,5;
        v1.7.10 GEMELDET: "Der vordere Teil der Motorhaube sollte nicht bunt sein und nicht hervorgehoben sein" - der
        erhabene Teil vor dem Kuehlerauslass (z ab 1,45) bleibt Wagenfarbe;
      - Heckdeckel unter dem Fluegel (z -2,0 .. -1,15, y > 0,78), alle Varianten. GEMELDET: "Hinten unter dem Spoiler
        sollte ein Teil farbig sein (also rot beim weissen zB)". Nicht der Stossfaenger.
    """
    F = FARBEN[art]
    x, y, z, ny = pos[:, 0], pos[:, 1], pos[:, 2], nrm[:, 1]
    ax = np.abs(x)
    dach = (ny > 0.72) & (ax < 0.6) & (z > -1.15) & (z <= 0.75) & (y > 0.9)
    haube = (ny > 0.5) & (ax < 0.5) & (z > 0.75) & (z < 1.45) & (y > 0.6)
    heck = (ny > 0.45) & (ax < 0.55) & (z > -2.0) & (z <= -1.15) & (y > 0.78)
    silber = dach | haube | heck
    streifen = silber & ((ax > 0.055) & (ax < 0.095) if F['doppelt'] else (ax < 0.045))
    c = np.empty((len(x), 3), dtype=np.float32)
    c[:] = F['wagen']
    c[silber] = F.get('oben', SILBER)
    c[streifen] = F['streifen']
    return c.astype(np.uint8)


def malen(D, art):
    bild = np.zeros((N, N, 3), dtype=np.uint8)
    bild[:] = FARBEN[art]['wagen']
    for tri in D:
        uv = tri[:, 6:8]
        px = uv[:, 0] * (N - 1)
        py = (uv[:, 1] - np.floor(uv[:, 1].min())) * (N - 1)   # nach der Verschiebung 0..1; Zeile 0 = v 0 (wie die Vorschau)
        x0, x1 = int(np.floor(px.min())), int(np.ceil(px.max()))
        y0, y1 = int(np.floor(py.min())), int(np.ceil(py.max()))
        if x1 < 0 or y1 < 0 or x0 >= N or y0 >= N:
            continue
        x0, y0 = max(0, x0 - 1), max(0, y0 - 1)
        x1, y1 = min(N - 1, x1 + 1), min(N - 1, y1 + 1)
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        (ax_, bx, cx), (ay, by, cy) = px, py
        den = (by - cy) * (ax_ - cx) + (cx - bx) * (ay - cy)
        if abs(den) < 1e-9:
            continue
        l1 = ((by - cy) * (xs - cx) + (cx - bx) * (ys - cy)) / den
        l2 = ((cy - ay) * (xs - cx) + (ax_ - cx) * (ys - cy)) / den
        l3 = 1 - l1 - l2
        rand = -0.6 / max(1.0, abs(den) ** 0.5)                       # etwas ueber die Kante (gegen Naehte)
        inn = (l1 >= rand) & (l2 >= rand) & (l3 >= rand)
        if not inn.any():
            continue
        w = np.stack([l1[inn], l2[inn], l3[inn]], axis=1)
        pos = w @ tri[:, 0:3]
        nrm = w @ tri[:, 3:6]
        nrm /= np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-9
        bild[(ys[inn] - 0.5).astype(int), (xs[inn] - 0.5).astype(int)] = farbe_fuer(pos, nrm, art)
    return Image.fromarray(bild, 'RGB')


def main():
    meta, daten = lade('auto')
    if v_verschieben(meta, daten):
        open(os.path.join(ORDNER, 'auto.bin'), 'wb').write(daten)
        print('auto.bin: v der Karosserie nach 0..1 verschoben')
    if os.path.exists(os.path.join(ORDNER, 'auto_perf.json')):
        mp, dp = lade('auto_perf')
        if v_verschieben(mp, dp):
            open(os.path.join(ORDNER, 'auto_perf.bin'), 'wb').write(dp)
            print('auto_perf.bin: v der Karosserie nach 0..1 verschoben')
    D = dreiecke(meta, daten)
    print(len(D), 'Dreiecke')
    for art, datei in (('schwarz', 'p992gt3r_ext_carpaint_inst.jpg'), ('rot', 'p992gt3r_livree_rot.jpg'), ('blau', 'p992gt3r_livree_blau.jpg'), ('weiss', 'p992gt3r_livree_weiss.jpg')):
        malen(D, art).save(os.path.join(ORDNER, datei), quality=90)
        print(art, '->', datei)
    # v1.7.13 GEMELDET: "There is always the black grounding underneath them" - eine Lackfarbe faerbte die schwarze
    # Grundlackierung um (Shader: Helligkeit des Texels mal Farbe), das Auto wurde dunkel. Mit Lackfarbe nimmt die App
    # deshalb diese neutrale helle Textur (einfarbig, Helligkeit ueber der Kappe des Shaders).
    Image.new('RGB', (8, 8), (205, 205, 205)).save(os.path.join(ORDNER, 'p992gt3r_livree_neutral.jpg'), quality=95)
    meta['livree'] = {'paint': 'p992gt3r_ext_carpaint_inst.jpg', 'neutral': 'p992gt3r_livree_neutral.jpg',
                      'list': [{'id': 'rot', 'name': 'Rot / Silber', 'tex': 'p992gt3r_livree_rot.jpg'},
                               {'id': 'blau', 'name': 'Blau / Silber', 'tex': 'p992gt3r_livree_blau.jpg'},
                               {'id': 'weiss', 'name': 'Weiß / Rot', 'tex': 'p992gt3r_livree_weiss.jpg'}]}
    json.dump(meta, open(os.path.join(ORDNER, 'auto.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('auto.json: livree eingetragen')


if __name__ == '__main__':
    main()
