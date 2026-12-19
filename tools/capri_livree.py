#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Markenfreie Mampe- und D&W-Rennlackierungen fuer den Zakspeed Ford Capri Gr. 5 (img/autos/capri_gr5/).

Rastert alle Dreiecke der Karosserie-Teile in doppelter Aufloesung (2048 -> 1024 px WebP)
in den UV-Raum und faerbt jedes Texel exakt nach 3D-Position, Bauteil (Heckfluegel vs. Aufbau)
und Normale am Fahrzeug. Keine Sponsoren, Markennamen, Schriftzuege oder Startnummern.

Lackierungen:
  - mampe "Mampe" (Vorgabe): Tiefschwarzer Zakspeed-Aufbau mit feuerroten, signalgelben
          und weissen geschwungenen Seitenflashes, Haubenkeil sowie gestreiften Fluegel-Endplatten.
  - dw    "D&W": Weisses Dach/Oberbau, schwarze Frontschuerze & Schweller mit koenigsblauen und
          himmelblauen Gruppe-5-Bloecken sowie rot-gelb-weissen D&W-Geschwindigkeitsstreifen.

Aufruf (aus btsr-repo):
    python tools/capri_livree.py
"""
import io
import json
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mustang_livree import karte, auffuellen  # noqa: E402

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ORD = os.path.join(REPO, 'img', 'autos', 'capri_gr5') + os.sep
N = 1024
UEBER = 2

# Farbpaletten (satt & rennlack-typisch, abgestimmt auf Tonemapper)
SCHWARZ = np.array([18.0, 19.0, 22.0])
CARBON = np.array([25.0, 27.0, 31.0])
WEISS = np.array([240.0, 243.0, 247.0])
ROT = np.array([218.0, 24.0, 30.0])
GELB = np.array([250.0, 198.0, 16.0])
BLAU_KOENIG = np.array([16.0, 72.0, 180.0])
BLAU_HELL = np.array([38.0, 150.0, 232.0])


def dreiecke():
    meta = json.load(open(ORD + 'auto.json', encoding='utf-8'))
    daten = open(ORD + 'auto.bin', 'rb').read()
    n = meta['ecken']
    v = np.frombuffer(daten[:n * 32], dtype='<f4').reshape(n, 8)
    ab = meta['indexAb']
    fluegel, aufbau, dam = [], [], []
    for t in meta['teile']:
        if t.get('rolle') != 'karosserie':
            continue
        idx = (
            np.frombuffer(
                daten[ab + t['index0'] * 2: ab + (t['index0'] + t['indizes']) * 2],
                dtype='<u2',
            ).astype(np.int64)
            + t['ecke0']
        )
        tris = v[idx].reshape(-1, 3, 8)
        if t.get('name') == 'Object_35_PAINT':
            fluegel.append(tris)
        elif t.get('name') == 'Object_30_PAINT':
            dam.append(tris)
        else:
            aufbau.append(tris)
    D_fl = np.concatenate(fluegel).copy()
    D_dam = np.concatenate(dam).copy()
    D_all = np.concatenate(aufbau + dam + fluegel).copy()
    return D_all, D_fl, D_dam


def zonen(pos, nrm, fluegel_m, dam_m):
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    nx, ny, nz = nrm[:, 0], nrm[:, 1], nrm[:, 2]
    ax = np.abs(x)
    T = {'x': x, 'y': y, 'z': z, 'ax': ax, 'nx': nx, 'ny': ny, 'nz': nz}
    # Exakte Bauteilmasken ohne Ueberlauf auf hintere Kotfluegel / Schweller
    T['fluegel'] = fluegel_m
    T['endplatte'] = T['fluegel'] & (np.abs(nx) > 0.42) & (ax > 0.64)
    T['fluegel_blatt'] = T['fluegel'] & ~T['endplatte']
    T['front_dam'] = dam_m
    # Fronthaube (z > 0.72, ax <= 0.68, Oberseite)
    T['haube'] = ~T['fluegel'] & ~T['front_dam'] & (z > 0.70) & (ax < 0.68) & (ny > 0.20)
    # Dachbereich & Heckdeckel
    T['dach'] = ~T['fluegel'] & (y > 0.76) & (z > -1.40) & (z < 0.55) & (ax < 0.68)
    T['heck_deck'] = ~T['fluegel'] & (z < -1.05) & (z > -2.05) & (y > 0.70) & (ax < 0.72)
    # Unterboden / Splitter / Diffusor-Kante
    T['unten'] = (y < 0.052) | (T['front_dam'] & (y < 0.070) & (z > 2.34))
    return T


def carbon_und_ao(c, T):
    """Feine Carbon-Splitterkante und dezente Tiefenschattierung unten."""
    c[T['unten']] = CARBON
    sh = np.where(T['y'] < 0.14, 0.82 + 0.18 * np.clip((T['y'] - 0.03) / 0.11, 0.0, 1.0), 1.0)
    return np.clip(c * sh[:, None], 0.0, 255.0)


def seiten_kurve(z):
    """Fliessende Seitenlinie: horizontal ueber Front & Tuer, hinten dynamisch bis zur Heckkante."""
    aufstieg = np.clip((-0.36 - z) / 1.86, 0.0, 1.0)
    aufstieg_glatt = aufstieg ** 1.32
    return 0.245 + 0.48 * aufstieg_glatt


def farbe_mampe(pos, nrm, fluegel_m, dam_m):
    """1978/79 Mampe-Zakspeed-Look: Tiefschwarz mit feuerrot-weiss-signalgelben Flashes."""
    T = zonen(pos, nrm, fluegel_m, dam_m)
    x, y, z, ax, nz = T['x'], T['y'], T['z'], T['ax'], T['nz']
    c = np.empty((len(x), 3), np.float32)
    c[:] = SCHWARZ

    # 1. Geschwungenes Seiten-Farbband (Gelb -> Weiss -> Rot) ueber die komplette Flanke
    auf = np.clip((-0.36 - z) / 1.86, 0.0, 1.0)
    band_y = seiten_kurve(z)
    breite = 0.072 + 0.032 * (auf ** 1.2)
    dy = y - band_y

    flanke_lang = (ax > 0.54) & ~T['fluegel'] & ~T['front_dam'] & (z > -2.25) & (z < 2.22)
    in_band = flanke_lang & (np.abs(dy) < breite * 1.60)
    c[in_band & (dy >= -breite * 1.48) & (dy < -breite * 0.40)] = GELB
    c[in_band & (dy >= -breite * 0.40) & (dy < -breite * 0.14)] = WEISS
    c[in_band & (dy >= -breite * 0.14) & (dy < breite * 0.96)] = ROT
    c[in_band & (dy >= breite * 1.06) & (dy < breite * 1.22) & (z < -0.50)] = GELB

    # 2. Frontschuerze / Air-Dam: tiefschwarz an den Seiten, rot-weiss-gelbe Lippe nur an der Frontnase (nz > 0.35)
    front_nase = T['front_dam'] & (nz > 0.35) & (y > 0.055)
    c[front_nase & (y > 0.135)] = ROT
    c[front_nase & (y > 0.108) & (y <= 0.135)] = WEISS
    c[front_nase & (y <= 0.108)] = GELB

    # 3. Fronthaube: feuerroter & signalgelber Doppel-Keil, nach vorn zusammenlaufend
    t_h = np.clip((2.15 - z) / 1.42, 0.0, 1.0)
    mitte = 0.09 + 0.30 * t_h
    h_mask = T['haube']
    c[h_mask & (np.abs(ax - mitte) < 0.058)] = ROT
    c[h_mask & (ax >= mitte - 0.098) & (ax <= mitte - 0.064)] = GELB
    c[h_mask & (ax >= mitte - 0.064) & (ax <= mitte - 0.058)] = WEISS
    c[h_mask & (z > 2.04)] = GELB
    c[h_mask & (z > 1.97) & (z <= 2.04)] = WEISS
    c[h_mask & (z > 1.88) & (z <= 1.97)] = ROT

    # 4. Dachkanten-Zierstreifen & Heckdeckel-Akzent
    c[T['dach'] & (ax > 0.44) & (ax < 0.485)] = ROT
    c[T['dach'] & (ax >= 0.485) & (ax < 0.525)] = GELB
    c[T['heck_deck'] & (z < -1.82)] = ROT
    c[T['heck_deck'] & (z >= -1.89) & (z <= -1.82)] = GELB

    # 5. Heckfluegel: schwarzes Blatt mit rotem & gelbem Hinterkantenstreifen; gestreifte Endplatten
    c[T['fluegel_blatt'] & (z < -2.54)] = ROT
    c[T['fluegel_blatt'] & (z >= -2.59) & (z <= -2.54)] = GELB
    u_ep = (y - 0.50) + (-z - 2.00) * 0.85
    c[T['endplatte'] & (u_ep > 0.34) & (u_ep < 0.51)] = GELB
    c[T['endplatte'] & (u_ep >= 0.51) & (u_ep < 0.56)] = WEISS
    c[T['endplatte'] & (u_ep >= 0.56) & (u_ep < 0.74)] = ROT

    return carbon_und_ao(c, T)


def farbe_dw(pos, nrm, fluegel_m, dam_m):
    """1980/81 D&W-Zakspeed-Look: Weisses Dach, Koenigs-/Himmelblau, Schwarz & rot-gelbe Streifen."""
    T = zonen(pos, nrm, fluegel_m, dam_m)
    x, y, z, ax, nz = T['x'], T['y'], T['z'], T['ax'], T['nz']
    c = np.empty((len(x), 3), np.float32)
    c[:] = WEISS

    # 1. Schweller und untere Frontschuerze in Tiefschwarz, mehrfarbiger Frontstreifen an der Vorderseite
    c[(y < 0.135) & ~T['fluegel']] = SCHWARZ
    c[T['front_dam']] = SCHWARZ
    front_nase = T['front_dam'] & (nz > 0.32) & (y >= 0.055)
    c[front_nase & (y > 0.150)] = BLAU_HELL
    c[front_nase & (y > 0.115) & (y <= 0.150)] = BLAU_KOENIG
    c[front_nase & (y > 0.090) & (y <= 0.115)] = ROT
    c[front_nase & (y <= 0.090)] = GELB

    # 2. Breite Seitenflanke & Kotfluegel: durchgehend Koenigsblau + Himmelblau-Akzent vorn,
    # darueber sauber schraeg nach hinten aufsteigende D&W Speed-Stripes (Gelb -> Rot -> Himmelblau)
    h_kurve = seiten_kurve(z) + 0.115
    flanke_lang = (ax > 0.54) & ~T['fluegel'] & ~T['front_dam'] & (z > -2.25) & (z < 2.22)

    # Schraeger geometrischer Himmelblau-Keil ueber Frontkotfluegel (weiche Diagonale statt harter Kante)
    grenze_hb = 0.28 + np.clip((1.15 - z) / 0.80, 0.0, 1.0) * 0.45
    c[flanke_lang & (y >= 0.13) & (y < h_kurve)] = BLAU_KOENIG
    c[flanke_lang & (y >= 0.17) & (y < h_kurve) & (y > grenze_hb)] = BLAU_HELL
    c[flanke_lang & (z > 1.25) & (y >= 0.16) & (y < h_kurve)] = BLAU_HELL

    # Durchgaengige D&W Speed-Stripes (Gelb -> Rot -> Himmelblau) entlang der ganzen Flanke bis Heckkante
    dy = y - h_kurve
    c[flanke_lang & (dy >= 0.0) & (dy < 0.036)] = GELB
    c[flanke_lang & (dy >= 0.036) & (dy < 0.076)] = ROT
    c[flanke_lang & (dy >= 0.076) & (dy < 0.116)] = BLAU_HELL

    # 3. Fronthaube: Schwarzer Power-Bulge in der Mitte, gerahmt von Koenigs-/Himmelblau, Rot & Gelb
    h_mask = T['haube']
    t_h = np.clip((2.15 - z) / 1.42, 0.0, 1.0)
    w_mitte = 0.22 + 0.10 * t_h
    c[h_mask & (ax < w_mitte)] = SCHWARZ
    c[h_mask & (ax >= w_mitte) & (ax < w_mitte + 0.055)] = BLAU_KOENIG
    c[h_mask & (ax >= w_mitte + 0.055) & (ax < w_mitte + 0.095)] = BLAU_HELL
    c[h_mask & (ax >= w_mitte + 0.095) & (ax < w_mitte + 0.125)] = ROT
    c[h_mask & (ax >= w_mitte + 0.125) & (ax < w_mitte + 0.150)] = GELB
    c[h_mask & (z > 2.02)] = BLAU_KOENIG
    c[h_mask & (z > 1.96) & (z <= 2.02)] = BLAU_HELL

    # 4. Weisses Dach & Heckdeckel mit klarem asymmetrischem blau-rot-gelbem Rennstreifen
    band_d = T['dach'] | T['heck_deck']
    c[band_d & (x > -0.24) & (x < -0.10)] = BLAU_KOENIG
    c[band_d & (x >= -0.10) & (x < -0.02)] = BLAU_HELL
    c[band_d & (x >= -0.02) & (x < 0.03)] = ROT
    c[band_d & (x >= 0.03) & (x < 0.065)] = GELB

    # 5. Heckfluegel: Koenigsblaues Fluegelblatt mit weissen Endplatten und D&W-Diagonalstreifen
    c[T['fluegel_blatt']] = BLAU_KOENIG
    c[T['fluegel_blatt'] & (z < -2.55)] = BLAU_HELL
    c[T['endplatte']] = WEISS
    u_ep = (y - 0.50) + (-z - 2.00) * 0.85
    c[T['endplatte'] & (u_ep >= 0.25) & (u_ep < 0.36)] = BLAU_KOENIG
    c[T['endplatte'] & (u_ep >= 0.36) & (u_ep < 0.46)] = BLAU_HELL
    c[T['endplatte'] & (u_ep >= 0.46) & (u_ep < 0.54)] = ROT
    c[T['endplatte'] & (u_ep >= 0.54) & (u_ep < 0.60)] = GELB

    return carbon_und_ao(c, T)


LIVREEN = [
    ('mampe', 'Mampe', farbe_mampe, 'vorschau.webp'),
    ('dw', 'D&W', farbe_dw, 'vorschau_dw.webp'),
]


def malen(pos, nrm, m, fluegel_m, dam_m, fn, pfad):
    G = pos.shape[0]
    rgb = np.zeros((G, G, 3), np.float32)
    rgb[:] = (22.0, 24.0, 28.0)
    rgb[m] = fn(pos[m], nrm[m], fluegel_m[m], dam_m[m])
    rgb = auffuellen(rgb, m, schritte=8)
    im = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), 'RGB').resize((N, N), Image.LANCZOS)
    im.save(pfad, 'WEBP', quality=86, method=6)
    return os.path.getsize(pfad)


def main():
    G = N * UEBER
    D_all, D_fl, D_dam = dreiecke()
    print(f'Rastere {len(D_all)} Karosserie-Dreiecke des Capri Gr. 5 bei {G}x{G} ...')
    pos, nrm, m = karte(D_all, G)
    _, _, fluegel_m = karte(D_fl, G)
    _, _, dam_m = karte(D_dam, G)

    liste = []
    for lid, name, fn, vorschau in LIVREEN:
        tex_name = f'capri_livree_{lid}.webp'
        pfad = ORD + tex_name
        sz = malen(pos, nrm, m, fluegel_m, dam_m, fn, pfad)
        print(f'  {lid:8s} -> {tex_name} ({sz / 1024:.1f} KB)')
        liste.append({'id': lid, 'name': name, 'tex': tex_name, 'vorschau': vorschau})

    # auto.json und auto_perf.json mit dem livree-Block aktualisieren (paint.webp bleibt Original)
    liv_obj = {'paint': 'paint.webp', 'list': liste}
    for jname in ('auto.json', 'auto_perf.json'):
        jp = ORD + jname
        if not os.path.exists(jp):
            continue
        meta = json.load(open(jp, encoding='utf-8'))
        meta['livree'] = liv_obj
        with io.open(jp, 'w', encoding='utf-8', newline='\n') as f:
            json.dump(meta, f, ensure_ascii=False, indent=1)
        print(f'{jname} mit Mampe & D&W Lackierungen aktualisiert.')

    # LIZENZ.txt ergaenzen (idempotent)
    lp = ORD + 'LIZENZ.txt'
    with io.open(lp, 'r', encoding='utf-8') as f:
        ltxt = f.read()
    hinweis = '- Markenfreie Mampe- und D&W-inspirierte Rennlackierungen erzeugt mit tools/capri_livree.py.'
    if hinweis not in ltxt:
        with io.open(lp, 'w', encoding='utf-8', newline='\n') as f:
            f.write(ltxt.rstrip() + '\n' + hinweis + '\n')
    return 0


if __name__ == '__main__':
    sys.exit(main())
