#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Markenfreie Rennlackierungen fuer den Maserati MC12 GT1 (img/autos/mc12gt1/).

Rastert alle Dreiecke von body + body_2 in doppelter Aufloesung (2048 -> 1024 px WebP)
in den UV-Raum und faerbt jedes Texel exakt nach 3D-Position und Normale am Fahrzeug.
Keine Sponsoren, Markennamen, Schriftzuege oder Startnummern.

Lackierungen:
  - weissblau     "Weiß / Blau" (Vorgabe): klassisches Bianco Fuji Weiss oben mit Blu Victory
                  Rennblau an Schwellern, Frontnase, Seiteneinlaessen, Spiegeln und Fluegel-Endplatten;
                  silberne Felgen.
  - afcorse       "Dunkelblau (AF Corse)": klassisches tiefes Maserati-Corse-/AF-Corse-Dunkelblau
                  mit weisser Schweller-/Frontrahmen-Akzentlinie, feiner roter Zierlinie,
                  Doppel-Mittelstreifen, Carbon-Aero und silbernen Felgen.
  - vitaphone     "Vitaphone (Schwarz / Türkis)": ikonische Vitaphone-GT1-Lackierung in
                  Tiefschwarz mit geschwungener tuerkiser Flankenwelle, scharfer weisser
                  Trennlinie, tuerkisen Spiegeln/Endplatten und silbernen Felgen.
  - schwarzsilber "Schwarz / Silber": tiefschwarze Vitaphone-inspirierte GT1-Lackierung mit
                  fliessender silberner Flankenwelle, Doppel-Mittelstreifen und roter Zierlinie;
                  dunkle Gunmetal-Felgen.
  - blaugelb      "Dunkelblau / Gelb": tiefes Nachtblau-Metallic mit leuchtend gelbem Frontkeil,
                  Seiten-Akzenten, Doppelstreifen ueber Haube/Dach und gelben Endplatten.
  - rotweiss      "Rot / Weiß": italienisches Corsa-Rot mit weissem Doppel-Rennstreifen,
                  weisser Seitenflanke, dunklem Carbon-Aero und goldenen Felgen.

Aufruf (aus dem Repo):
    python tools/mc12_livree.py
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
ORD = os.path.join(REPO, 'img', 'autos', 'mc12gt1') + os.sep
N = 1024
UEBER = 2

# Farbpalette
WEISS = np.array([240.0, 242.0, 246.0])
BLAU_CORSE = np.array([16.0, 68.0, 168.0])
BLAU_HELL = np.array([46.0, 134.0, 224.0])
BLAU_AF = np.array([14.0, 36.0, 106.0])
BLAU_AF_HELL = np.array([28.0, 62.0, 148.0])
TUERKIS = np.array([0.0, 184.0, 178.0])
TUERKIS_HELL = np.array([30.0, 212.0, 206.0])
NACHTBLAU = np.array([15.0, 26.0, 74.0])
GELB = np.array([248.0, 198.0, 16.0])
SILBER = np.array([204.0, 210.0, 218.0])
SCHWARZ = np.array([18.0, 19.0, 22.0])
CARBON = np.array([24.0, 26.0, 30.0])
ROT = np.array([204.0, 20.0, 28.0])
ROT_AKZ = np.array([224.0, 28.0, 36.0])


def dreiecke():
    meta = json.load(open(ORD + 'auto.json', encoding='utf-8'))
    daten = open(ORD + 'auto.bin', 'rb').read()
    n = meta['ecken']
    v = np.frombuffer(daten[:n * 32], dtype='<f4').reshape(n, 8)
    ab = meta['indexAb']
    out = []
    # body_2 zuerst, damit die Hauptkarosserie (body) bei ueberlappenden UV-Bereichen gewinnt
    teile_k = sorted(
        [t for t in meta['teile'] if t.get('rolle') == 'karosserie'],
        key=lambda t: (0 if '2' in t.get('name', '') else 1),
    )
    for t in teile_k:
        idx = (
            np.frombuffer(
                daten[ab + t['index0'] * 2: ab + (t['index0'] + t['indizes']) * 2],
                dtype='<u2',
            ).astype(np.int64)
            + t['ecke0']
        )
        out.append(v[idx].reshape(-1, 3, 8))
    return np.concatenate(out).copy()


def zonen(pos, nrm):
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    nx, ny, nz = nrm[:, 0], nrm[:, 1], nrm[:, 2]
    ax = np.abs(x)
    T = {'x': x, 'y': y, 'z': z, 'ax': ax, 'nx': nx, 'ny': ny, 'nz': nz}
    # Heckfluegel: Hauptblatt vs Endplatten
    T['fluegel'] = (z < -2.02) & (y > 0.72)
    T['endplatte'] = T['fluegel'] & (ax > 0.87)
    T['fluegel_blatt'] = T['fluegel'] & ~T['endplatte']
    # Carbon-Unterkante: Frontsplitter, Seitenschweller ganz unten, Heckdiffusor
    T['unten'] = (y < 0.145) | ((z > 1.95) & (y < 0.18)) | ((z < -2.15) & (y < 0.28))
    # Dach & Lufthutze (Mittelmotor-Airbox)
    T['dach'] = (y > 0.86) & (z > -0.82) & (z < 0.36) & (ax < 0.64)
    # Spiegelgehaeuse
    T['spiegel'] = (ax > 0.78) & (y > 0.68) & (z > 0.18) & (z < 0.65)
    # Seite (Flanke / Tuer / Seiteneinlass)
    T['seite'] = (ax > 0.62) & (np.abs(nx) > 0.28) & ~T['fluegel']
    # Oberseite (Fronthaube, Dach, Motordeck)
    T['oben'] = (ny > 0.35) & ~T['fluegel'] & ~T['unten']
    # Frontnase
    T['front'] = (z > 1.75) & ~T['unten']
    # Heckpartie (ohne Fluegel)
    T['heck'] = (z < -2.05) & ~T['fluegel']
    # Lueftungsschlitze / dunkle Kiemen auf der Fronthaube und am Motordeck (tiefere Innenseiten)
    T['kiemen'] = (
        ((z > 1.15) & (z < 1.85) & (ax > 0.14) & (ax < 0.56) & (ny < 0.15) & (y > 0.42))
        | ((z < -0.95) & (z > -2.15) & (ax < 0.58) & (ny < 0.18) & (y > 0.62) & ~T['fluegel'])
    )
    return T


def carbon_und_ao(c, T):
    """Feine Carbon-Bauteile (Fluegelblatt, Splitter, Diffusor, Kiemen) + dezente Tiefenschattierung."""
    # Subtile vertikale Schattierung im ganz unteren Schwellerbereich fuer mehr 3D-Plastizitaet
    ao = np.clip(0.84 + 0.16 * np.clip((T['y'] - 0.10) / 0.26, 0.0, 1.0), 0.84, 1.0)
    c *= ao[:, None]
    # Carbon-Muster auf Fluegelblatt und unterem Splitter/Diffusor
    carb = T['unten'] | T['fluegel_blatt'] | T['kiemen']
    muster = ((np.floor(T['x'] * 70) + np.floor(T['z'] * 70)) % 2) * 3.0
    c[carb] = CARBON + muster[carb, None]
    return np.clip(c, 0, 255).astype(np.uint8)


def farbe_weissblau(pos, nrm):
    """Klassisches MC12 GT1 Weiss / Blau (Bianco Fuji + Blu Victory)."""
    T = zonen(pos, nrm)
    x, y, z, ax = T['x'], T['y'], T['z'], T['ax']
    c = np.empty((len(x), 3), np.float32)
    c[:] = WEISS

    # Klassische tiefblaue Unterhaelfte an den Flanken mit dynamischem Schwung hinter dem Vorderrad
    # und geschwungenem Bogen um den seitlichen Lufteinlass
    grenze_y = (
        0.37
        + 0.09 * np.clip((0.55 - z) / 1.4, 0.0, 1.0)
        - 0.06 * np.clip((z - 1.35) / 0.8, 0.0, 1.0)
    )
    unten_blau = (y < grenze_y) & (z < 2.28)
    c[unten_blau] = BLAU_CORSE

    # Feine hellblaue Akzentlinie direkt ueber der blau-weissen Trennkante an den Seiten
    trenn_band = T['seite'] & (np.abs(y - grenze_y) < 0.016) & (z > -2.35) & (z < 2.05)
    c[trenn_band] = BLAU_HELL

    # Klassische blaue Nasenspitze (V-Ausschnitt um den Frontgrill)
    nase = (z > 2.05) & (ax < 0.56 - 0.35 * np.clip((z - 2.05) / 0.4, 0.0, 1.0)) & (y < 0.44)
    c[nase] = BLAU_CORSE

    # Dezente blaue Hauben-Doppellinie (voellig markenfrei, sportlicher GT1-Kontrast)
    haube = T['oben'] & (z > 0.72) & (z < 2.25)
    c[haube & (ax > 0.055) & (ax < 0.095)] = BLAU_CORSE
    c[haube & (ax > 0.105) & (ax < 0.122)] = BLAU_HELL

    # Dach-Lufthutze mit blauem Mittelakzent
    c[T['dach'] & (ax < 0.11)] = BLAU_CORSE

    # Blau abgesetzte Heckblende & Endplatten & Spiegel
    c[T['heck'] & (y < 0.50)] = BLAU_CORSE
    c[T['endplatte']] = BLAU_CORSE
    c[T['endplatte'] & (y > 0.94)] = WEISS
    c[T['spiegel']] = BLAU_CORSE

    return carbon_und_ao(c, T)


def farbe_schwarzsilber(pos, nrm):
    """Vitaphone-inspiriertes Schwarz / Silber mit feiner roter Zierlinie."""
    T = zonen(pos, nrm)
    x, y, z, ax = T['x'], T['y'], T['z'], T['ax']
    c = np.empty((len(x), 3), np.float32)
    c[:] = SCHWARZ

    # Dynamische silberne Flankenwelle entlang der Seite (von hinter dem Vorderrad zum Heckkotfluegel)
    welle_u = 0.25 + 0.08 * np.sin(np.clip((z + 1.8) / 3.2, 0.0, 1.0) * np.pi)
    welle_o = 0.48 + 0.14 * np.clip((-z - 0.1) / 1.8, 0.0, 1.0) - 0.10 * np.clip((z - 0.6) / 1.2, 0.0, 1.0)
    flanke = T['seite'] & (z > -2.35) & (z < 1.75) & (y > welle_u) & (y < welle_o)
    c[flanke] = SILBER
    # Scharfe rote Zierlinie entlang der Oberkante der silbernen Welle
    c[T['seite'] & (z > -2.30) & (z < 1.68) & (np.abs(y - welle_o) < 0.015)] = ROT_AKZ

    # Silberner Mittelstreifen ueber Nase, Haube, Dachhutze und Motordeck mit feiner roter Kante
    mitte = (T['oben'] | T['front'] | T['dach']) & (z > -2.30) & (z < 2.38)
    c[mitte & (ax < 0.14)] = SILBER
    c[mitte & (ax >= 0.14) & (ax < 0.162)] = ROT_AKZ

    # Silberne Endplatten mit roter Kante, silberne Spiegel
    c[T['endplatte']] = SILBER
    c[T['endplatte'] & (y > 0.95)] = ROT_AKZ
    c[T['spiegel']] = SILBER

    return carbon_und_ao(c, T)


def farbe_blaugelb(pos, nrm):
    """Tiefes GT1-Nachtblau mit leuchtend gelben Keil-Akzenten & silberner Zierlinie."""
    T = zonen(pos, nrm)
    x, y, z, ax = T['x'], T['y'], T['z'], T['ax']
    c = np.empty((len(x), 3), np.float32)
    c[:] = NACHTBLAU

    # Gelber Frontkeil an der Nase
    nase = (z > 1.78) & (ax < 0.72 - 0.18 * np.clip((z - 1.78) / 0.65, 0.0, 1.0)) & (y > 0.14)
    c[nase] = GELB
    # Silberne Trennlinie am Frontkeil
    c[(z > 1.70) & (z <= 1.79) & (ax < 0.76) & (y > 0.16)] = SILBER

    # Sportliche gelbe Diagonal-Speere an den Seitenflanken (vorn tief, nach hinten ansteigend)
    speer_y = 0.28 + 0.22 * np.clip((0.7 - z) / 2.2, 0.0, 1.0)
    c[T['seite'] & (z > -2.15) & (z < 1.15) & (np.abs(y - speer_y) < 0.065)] = GELB
    c[T['seite'] & (z > -2.15) & (z < 1.15) & (np.abs(y - (speer_y + 0.075)) < 0.015)] = SILBER

    # Zwillings-Rennstreifen ueber Haube, Dach und Motordeck
    oben = (T['oben'] | T['dach']) & (z > -2.25) & (z < 1.78)
    c[oben & (ax > 0.03) & (ax < 0.11)] = GELB
    c[oben & (ax > 0.125) & (ax < 0.145)] = SILBER

    # Gelbe Spiegel und gelbe Fluegel-Endplatten
    c[T['endplatte']] = GELB
    c[T['spiegel']] = GELB

    return carbon_und_ao(c, T)


def farbe_rotweiss(pos, nrm):
    """Italienisches Corsa-Rot mit weissem Doppel-Mittelstreifen und weissen Seitenflanken."""
    T = zonen(pos, nrm)
    x, y, z, ax = T['x'], T['y'], T['z'], T['ax']
    c = np.empty((len(x), 3), np.float32)
    c[:] = ROT

    # Weisser Doppel-Rennstreifen von Frontnase ueber Dach bis Heck
    streifen = (T['oben'] | T['front'] | T['dach']) & (z > -2.35) & (z < 2.40)
    c[streifen & (ax < 0.13)] = WEISS
    c[streifen & (ax < 0.025)] = ROT
    c[streifen & (ax > 0.145) & (ax < 0.165)] = WEISS

    # Geschwungener weisser Seitenstreifen ueber den unteren Tuer-/Einlassbereich
    grenze = 0.34 + 0.08 * np.clip((-z + 0.2) / 1.8, 0.0, 1.0)
    c[T['seite'] & (z > -2.25) & (z < 1.60) & (y > 0.18) & (y < grenze)] = WEISS
    c[T['seite'] & (z > -2.25) & (z < 1.60) & (np.abs(y - (grenze + 0.022)) < 0.012)] = WEISS

    # Weisse Fluegel-Endplatten und weisse Spiegel
    c[T['endplatte']] = WEISS
    c[T['spiegel']] = WEISS

    return carbon_und_ao(c, T)


def farbe_afcorse(pos, nrm):
    """Klassisches tiefes Maserati-Corse- / AF-Corse-Dunkelblau mit Weiss & roter Zierlinie."""
    T = zonen(pos, nrm)
    x, y, z, ax, ny = T['x'], T['y'], T['z'], T['ax'], T['ny']
    c = np.empty((len(x), 3), np.float32)
    # Leichter Metallic-Schimmer auf nach oben gewandten Rundungen
    glanz = np.clip((ny - 0.55) / 0.45, 0.0, 1.0)[:, None]
    c[:] = BLAU_AF * (1.0 - 0.35 * glanz) + BLAU_AF_HELL * (0.35 * glanz)

    # Klassische weisse Schweller- & Unterkante mit leichtem Schwung am hinteren Lufteinlass
    grenze_w = 0.27 + 0.06 * np.clip((-z - 0.35) / 1.5, 0.0, 1.0)
    c[(y < grenze_w) & (z < 2.15)] = WEISS
    # Feine rote Zierlinie direkt ueber der weissen Unterkante
    c[T['seite'] & (np.abs(y - grenze_w) < 0.015) & (z > -2.35) & (z < 2.02)] = ROT_AKZ

    # Weisser Lufteinlass-Rahmen an der Frontnase
    nase_w = (z > 2.04) & (ax < 0.62 - 0.26 * np.clip((z - 2.04) / 0.38, 0.0, 1.0)) & (y < 0.38)
    c[nase_w] = WEISS
    c[(z > 2.03) & (z < 2.065) & (ax < 0.64) & (y >= 0.36) & (y < 0.40)] = ROT_AKZ

    # Klassischer weisser + roter Zwillings-Mittelstreifen ueber Haube, Dachhutze und V12-Deck
    mitte = (T['oben'] | T['dach']) & (z > -2.25) & (z < 2.28)
    c[mitte & (ax > 0.025) & (ax < 0.092)] = WEISS
    c[mitte & (ax >= 0.092) & (ax < 0.114)] = ROT_AKZ

    # Weisse Heckblenden-Linie, dunkelblaue Spiegel mit weissem Akzent, blaue Endplatten mit weisser Kante
    c[T['heck'] & (y > 0.44) & (y < 0.475)] = WEISS
    c[T['endplatte']] = BLAU_AF
    c[T['endplatte'] & (y > 0.94)] = WEISS
    c[T['endplatte'] & (y > 0.915) & (y <= 0.94)] = ROT_AKZ
    c[T['spiegel']] = BLAU_AF
    c[T['spiegel'] & (y > 0.745)] = WEISS

    return carbon_und_ao(c, T)


def farbe_vitaphone(pos, nrm):
    """Ikonische Vitaphone-GT1-Lackierung in Tiefschwarz / Tuerkis mit scharfer weisser Trennlinie."""
    T = zonen(pos, nrm)
    x, y, z, ax = T['x'], T['y'], T['z'], T['ax']
    c = np.empty((len(x), 3), np.float32)
    c[:] = np.array([15.0, 17.0, 21.0])

    # Geschwungene tuerkise Flankenwelle: hinter dem Vorderrad tief startend,
    # um den seitlichen Lufteinlass sanft ansteigend und kraftvoll ins Heck auslaufend
    t_z = np.clip((z + 2.20) / 4.00, 0.0, 1.0)
    welle_u = 0.17 + 0.05 * np.sin(t_z * np.pi)
    welle_o = (
        0.44
        + 0.17 * np.clip((-z - 0.10) / 1.65, 0.0, 1.0)
        + 0.06 * np.exp(-((z + 0.55) / 0.55) ** 2)
        - 0.09 * np.clip((z - 0.80) / 1.00, 0.0, 1.0)
    )
    flanke = T['seite'] & (z > -2.35) & (z < 1.78) & (y > welle_u) & (y < welle_o)
    t_hi = np.clip((y - welle_u) / np.maximum(0.08, welle_o - welle_u), 0.0, 1.0)[:, None]
    c[flanke] = (TUERKIS * (1.0 - 0.28 * t_hi) + TUERKIS_HELL * (0.28 * t_hi))[flanke]
    # Scharfe weisse Vitaphone-Trennlinie entlang der Ober- und Unterkante der Welle
    c[T['seite'] & (z > -2.35) & (z < 1.76) & (np.abs(y - welle_o) < 0.016)] = WEISS
    c[T['seite'] & (z > -2.25) & (z < 1.68) & (np.abs(y - welle_u) < 0.012)] = WEISS

    # Tuerkiser V-Kragen an der Frontnase + weisse Kante
    nase_t = (z > 1.98) & (ax < 0.68 - 0.25 * np.clip((z - 1.98) / 0.42, 0.0, 1.0)) & (y > 0.14) & (y < 0.44)
    c[nase_t] = TUERKIS
    c[(z > 1.955) & (z <= 1.985) & (ax < 0.72) & (y > 0.15) & (y < 0.45)] = WEISS

    # Tuerkiser Mittel-Speer ueber Haube, Dachhutze und Motordeck mit feiner weisser Kante
    mitte = (T['oben'] | T['dach']) & (z > -2.30) & (z < 2.25)
    c[mitte & (ax < 0.125)] = TUERKIS
    c[mitte & (ax >= 0.125) & (ax < 0.145)] = WEISS

    # Tuerkise Spiegelkappen & tuerkise Heckfluegel-Endplatten mit weisser Oberkante
    c[T['endplatte']] = TUERKIS
    c[T['endplatte'] & (y > 0.945)] = WEISS
    c[T['spiegel']] = TUERKIS

    return carbon_und_ao(c, T)


LIVREEN = [
    ('weissblau', 'Weiß / Blau', farbe_weissblau, 'vorschau.webp', {'mc12gt1_felge.webp': 'mc12gt1_felge_silber.webp'}),
    ('afcorse', 'Dunkelblau (AF Corse)', farbe_afcorse, 'vorschau_afcorse.webp', {'mc12gt1_felge.webp': 'mc12gt1_felge_silber.webp'}),
    ('vitaphone', 'Vitaphone (Schwarz / Türkis)', farbe_vitaphone, 'vorschau_vitaphone.webp', {'mc12gt1_felge.webp': 'mc12gt1_felge_silber.webp'}),
    ('schwarzsilber', 'Schwarz / Silber', farbe_schwarzsilber, 'vorschau_schwarzsilber.webp', None),
    ('blaugelb', 'Dunkelblau / Gelb', farbe_blaugelb, 'vorschau_blaugelb.webp', None),
    ('rotweiss', 'Rot / Weiß', farbe_rotweiss, 'vorschau_rotweiss.webp', {'mc12gt1_felge.webp': 'mc12gt1_felge_gold.webp'}),
]


def baue_felgen_varianten():
    """Erzeugt silberne und goldene Varianten der bereinigten Felgentextur."""
    basis = Image.open(ORD + 'mc12gt1_felge.webp').convert('RGB')
    arr = np.asarray(basis).astype(np.float32)
    # Helleres Silber (Speichen und Kranz auf ~195, dunkle Speichenluecken bleiben schwarz)
    maske = arr.mean(axis=2) > 25
    silber = arr.copy()
    silber[maske] = np.clip(arr[maske] * np.array([2.55, 2.58, 2.65]), 0, 238)
    Image.fromarray(silber.astype(np.uint8), 'RGB').save(ORD + 'mc12gt1_felge_silber.webp', 'WEBP', quality=88, method=6)
    # Warmes Motorsport-Gold
    gold = arr.copy()
    gold[maske] = np.clip(arr[maske] * np.array([2.55, 2.05, 0.95]), 0, 235)
    Image.fromarray(gold.astype(np.uint8), 'RGB').save(ORD + 'mc12gt1_felge_gold.webp', 'WEBP', quality=88, method=6)


def malen(pos, nrm, m, fn, pfad):
    G = pos.shape[0]
    rgb = np.zeros((G, G, 3), np.float32)
    rgb[:] = (28.0, 30.0, 34.0)
    rgb[m] = fn(pos[m], nrm[m])
    rgb = auffuellen(rgb, m, schritte=8)
    im = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), 'RGB').resize((N, N), Image.LANCZOS)
    im.save(pfad, 'WEBP', quality=85, method=6)
    return os.path.getsize(pfad)


def main():
    G = N * UEBER
    D = dreiecke()
    print(f'Rastere {len(D)} Karosserie-Dreiecke bei {G}x{G} ...')
    pos, nrm, m = karte(D, G)
    baue_felgen_varianten()

    liste = []
    for lid, name, fn, vorschau, rad_tex in LIVREEN:
        tex_name = f'mc12gt1_livree_{lid}.webp'
        pfad = ORD + tex_name
        sz = malen(pos, nrm, m, fn, pfad)
        print(f'  {lid:14s} -> {tex_name} ({sz / 1024:.1f} KB)')
        eintrag = {'id': lid, 'name': name, 'tex': tex_name, 'vorschau': vorschau}
        if rad_tex:
            eintrag['radTex'] = rad_tex
        liste.append(eintrag)

    # Standard-Body-Textur auf die Default-Lackierung (weissblau) kopieren
    default_pfad = ORD + 'mc12gt1_livree_weissblau.webp'
    body_pfad = ORD + 'mc12gt1_body.webp'
    with open(default_pfad, 'rb') as fin, open(body_pfad, 'wb') as fout:
        fout.write(fin.read())

    # auto.json aktualisieren
    aj = ORD + 'auto.json'
    meta = json.load(open(aj, encoding='utf-8'))
    meta['markenErsetzt'] = True
    meta['livree'] = {'paint': 'mc12gt1_body.webp', 'list': liste}
    with io.open(aj, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    print('auto.json mit 6 Lackierungen aktualisiert.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
