#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Porsche 992 GT3 R: Texturen fuer Anbauteile (schwarze Anbauteile, Kuehler) je Lackierung.

v1.7.128 BESTELLT (Blau / Silber, mit Bild): "Nur ein Streifen statt 2 (wie beim schwarzen porsche mit silbernem dach)
und auch die markierten flaechen einfaerben" - markiert waren die Lueftung hinter dem Vorderrad (sie reicht bis auf den
Kotfluegel) und die Schwanenhals-Halter des Fluegels. Diese Teile liegen seit v1.7.104 (tools/p992_schwarz.py) im
schwarzen Teil, der mit einer einfarbigen schwarzen 4x4-Textur gezeichnet wird. Der schwarze Teil teilt Ecken und
UV-Abwicklung mit der Karosserie. Dieses Skript malt fuer jede Lackierung in ANBAU_FARBIG eine eigene Textur des
schwarzen Teils: schwarz wie bisher, nur die UV-Flaechen der gewaehlten Dreiecke in der Wagenfarbe. Fluegel, Diffusor,
Splitter, Schweller und Gitter bleiben schwarz; die anderen Lackierungen bleiben unveraendert.

Auswahl (nur volle Fassung auto, Ecken der Karosserie, z +vorn, y oben):
  - Lueftung hinter dem Vorderrad: Dreiecksmitte |x| > 0,68, z 0,60 .. 0,98, y > 0,22 (der Schweller liegt darunter);
  - Kuehlerauslass in der Fronthaube (die markierte Flaeche vorn): die Waende des Luftkanals unter der Oeffnung,
    |x| < 0,36, z 1,45 .. 1,80, y > 0,22, und dazu der Boden der Oeffnung, das ist der Kuehler (EXT_RADIATOR, eigene
    einfarbige Textur): dessen Dreiecke mit |x| < 0,36 und z > 1,45. Der Kanal zum Frontgrill bleibt schwarz;
  - Fluegelhalter: zusammenhaengende Stuecke, die ganz in |x| 0,40 .. 0,50 und z < -1,6 liegen (der Fluegel selbst ist
    breiter und faellt so heraus).
Prueft je Teil, dass kein anderes Dreieck des Teils auf eine gefaerbte UV-Flaeche faellt.

Schreibt p992gt3r_<teil>_<art>.jpg und in auto.json list[].anbauTex = { Basis-Textur des Teils: Lackierungs-Textur }.
Aufruf (aus dem Repo): python tools/p992_anbau.py
"""
import json
import os
import sys
import numpy as np
from PIL import Image
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import p992_livree as L   # noqa: E402

# v1.8.95: Blau / Silber ist ersetzt (tools/p992_livree.py LIVREEN); keine Lackierung braucht mehr eigene Anbauteile.
ANBAU_FARBIG = ()


def teil_dreiecke(name, teil):
    meta, daten = L.lade(name)
    n = meta['ecken']
    v = np.frombuffer(bytes(daten[:n * 32]), dtype='<f4').reshape(n, 8)
    ab = meta['indexAb']
    t = [x for x in meta['teile'] if x['name'] == teil][0]
    idx = np.frombuffer(bytes(daten[ab + t['index0'] * 2: ab + (t['index0'] + t['indizes']) * 2]), dtype='<u2').astype(np.int64) + t['ecke0']
    return v[idx].reshape(-1, 3, 8), idx.reshape(-1, 3)


def wahl_schwarz(D):
    P = D[:, :, 0:3]
    M = P.mean(1)
    ax, y, z = np.abs(M[:, 0]), M[:, 1], M[:, 2]
    lueftung = (ax > 0.68) & (z > 0.60) & (z < 0.98) & (y > 0.22)
    # Kuehlerauslass in der Fronthaube: der obere Teil des Luftkanals (von oben durch die Oeffnung zu sehen).
    auslass = (ax < 0.36) & (z > 1.45) & (z < 1.80) & (y > 0.22)
    # Stuecke ueber gemeinsame Positionen
    flach = P.reshape(-1, 3)
    _, inv = np.unique(np.round(flach / 1e-4).astype(np.int64), axis=0, return_inverse=True)
    Ti = inv.ravel().reshape(-1, 3)
    n = Ti.max() + 1
    g = coo_matrix((np.ones(2 * len(Ti)), (np.r_[Ti[:, 0], Ti[:, 1]], np.r_[Ti[:, 1], Ti[:, 2]])), shape=(n, n))
    _, lab = connected_components(g, directed=False)
    lab = lab[Ti[:, 0]]
    halter = np.zeros(len(D), bool)
    for l in np.unique(lab):
        k = lab == l
        E = np.abs(P[k][:, :, 0])
        if E.min() > 0.40 and E.max() < 0.50 and P[k][:, :, 2].max() < -1.6:
            halter |= k
    print('  Lueftung %d, Auslass %d, Fluegelhalter %d' % (lueftung.sum(), auslass.sum(), halter.sum()))
    return lueftung | halter | auslass


def wahl_kuehler(D):
    M = D[:, :, 0:3].mean(1)
    return (np.abs(M[:, 0]) < 0.36) & (M[:, 2] > 1.45)


# Teil -> (Basis-Textur, Kurzname, Auswahl, Raster-Aufloesung)
TEILE = {
    'EXT_Carpaint_Schwarz': ('p992gt3r_ext_schwarz.jpg', 'schwarz', wahl_schwarz, 1024),
    'EXT_RADIATOR': ('p992gt3r_ext_radiator.jpg', 'kuehler', wahl_kuehler, 256),
}


def raster(D, maske_bild):
    """Markiert die UV-Flaechen der Dreiecke D in maske_bild (N x N bool; v wiederholt sich, daher je Dreieck verschoben)."""
    N = maske_bild.shape[0]
    for tri in D:
        uv = tri[:, 6:8]
        px = uv[:, 0] * (N - 1)
        py = (uv[:, 1] - np.floor(uv[:, 1].min())) * (N - 1)
        x0, x1 = max(0, int(np.floor(px.min())) - 1), min(N - 1, int(np.ceil(px.max())) + 1)
        y0, y1 = max(0, int(np.floor(py.min())) - 1), min(N - 1, int(np.ceil(py.max())) + 1)
        if x1 < x0 or y1 < y0:
            continue
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        (ax_, bx, cx), (ay, by, cy) = px, py
        den = (by - cy) * (ax_ - cx) + (cx - bx) * (ay - cy)
        if abs(den) < 1e-9:
            continue
        l1 = ((by - cy) * (xs - cx) + (cx - bx) * (ys - cy)) / den
        l2 = ((cy - ay) * (xs - cx) + (ax_ - cx) * (ys - cy)) / den
        l3 = 1 - l1 - l2
        rand = -0.6 / max(1.0, abs(den) ** 0.5)
        inn = (l1 >= rand) & (l2 >= rand) & (l3 >= rand)
        maske_bild[(ys[inn] - 0.5).astype(int), (xs[inn] - 0.5).astype(int)] = True


def main():
    meta = json.load(open(os.path.join(L.ORDNER, 'auto.json'), encoding='utf-8'))
    karte = {art: {} for art in ANBAU_FARBIG}
    for teil, (basis_datei, kurz, wahl, N) in TEILE.items():
        # Nur die volle Fassung: in auto_perf spannen die vereinfachten Dreiecke grosse, ueberlappende UV-Flaechen
        # (gemessen 72643 von 200138 Texeln doppelt belegt). Die App nimmt die Anbau-Texturen deshalb nur fuer die volle
        # Fassung (M.meta.perfFassung, vfModellLaden); in Performance bleiben die Teile wie bisher.
        D, _ = teil_dreiecke('auto', teil)
        print('%s: %d Dreiecke' % (teil, len(D)))
        w = wahl(D)
        farbig = np.zeros((N, N), bool)
        rest = np.zeros((N, N), bool)
        raster(D[w], farbig)
        raster(D[~w], rest)
        ueber = farbig & rest
        print('  gefaerbt %d Dreiecke, %d Texel, davon auch von anderen Dreiecken des Teils benutzt %d' % (w.sum(), farbig.sum(), ueber.sum()))
        if ueber.sum() > farbig.sum() * 0.02:
            raise SystemExit('UV-Flaechen ueberlappen - abgebrochen')
        farbig &= ~rest
        basis = np.array(Image.open(os.path.join(L.ORDNER, basis_datei)).convert('RGB')).reshape(-1, 3).mean(0).astype(np.uint8)
        for art in ANBAU_FARBIG:
            bild = np.zeros((N, N, 3), np.uint8)
            bild[:] = basis
            bild[farbig] = L.FARBEN[art]['wagen']
            datei = 'p992gt3r_%s_%s.jpg' % (kurz, art)
            Image.fromarray(bild, 'RGB').save(os.path.join(L.ORDNER, datei), quality=90)
            print('  ', art, '->', datei)
            karte[art][basis_datei] = datei
    meta['livree'].pop('anbau', None)
    for e in meta['livree']['list']:
        if e['id'] in karte:
            e['anbauTex'] = karte[e['id']]
    json.dump(meta, open(os.path.join(L.ORDNER, 'auto.json'), 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, indent=1)
    print('auto.json: list[].anbauTex eingetragen')


if __name__ == '__main__':
    main()
