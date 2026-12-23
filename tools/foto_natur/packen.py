"""Baumbilder (baeume.py) zu zwei WebP-Dateien und einer Tabelle packen.

  baeume_s.webp  4096 x 2048  Grau = Wurzel(Sonne / 1.25), Alpha = Deckung
  baeume_h.webp  4096 x 3072  oben Grau = Wurzel(Himmel / 1.25), darunter links in halber Groesse Durchscheinen/Rinde,
                              rechts die Schattenbilder (192 x 192 je Baum)
  Tabelle (JS) fuer src/60r-ultra-natur.js: je Baum Lage der acht Ansichten, Masse, Kasten des Schattens.

Aufruf: python packen.py <ordner mit png> <zielordner> [--q 60] [--qa 60]
"""
import argparse
import json
import os

import cv2
import numpy as np
from PIL import Image

W, H = 4096, 2048
NAMEN = ['eiche', 'linde', 'birke', 'fichte', 'fichte2', 'kiefer', 'busch']


def fuellen(a):
    """Farbe in die leeren Pixel ziehen (Rand der Blaetter ohne dunklen Saum, kleinere Datei)."""
    al = a[..., 3].astype(np.float32) / 255
    f = a[..., :3].astype(np.float32)
    aus, gew = f * al[..., None], al.copy()
    erg, dg = aus.copy(), gew.copy()
    for s in (1.2, 3, 8, 24, 70):
        k = int(s * 3) | 1
        b = cv2.GaussianBlur(aus, (k, k), s, borderType=cv2.BORDER_REPLICATE)
        g = cv2.GaussianBlur(gew, (k, k), s, borderType=cv2.BORDER_REPLICATE)
        fehlt = np.clip(1 - dg * 1.0, 0, 1)
        nimm = fehlt * np.clip(g * 6, 0, 1)
        erg += (b / np.maximum(g, 1e-5)[..., None]) * nimm[..., None]
        dg += nimm
    return erg / np.maximum(dg, 1e-4)[..., None], al


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('ordner')
    ap.add_argument('ziel')
    ap.add_argument('--q', type=int, default=58)
    ap.add_argument('--qa', type=int, default=55)
    A = ap.parse_args()
    meta = json.load(open(os.path.join(A.ordner, 'baeume.json')))
    seite = np.zeros((H, W, 4), np.float32)
    teile = []
    for n in NAMEN:
        m = meta[n]
        for i in range(m['n']):
            teile.append((m['h'], m['w'], n, i))
    teile.sort(key=lambda t: (-t[0], -t[1], NAMEN.index(t[2]), t[3]))
    # Regale
    x = y = regal = 0
    ort = {}
    frei = []   # Restbreiten der Regale
    for h, w, n, i in teile:
        platz = next((k for k, (fx, fy, fh) in enumerate(frei) if fh >= h and W - fx >= w), None)
        if platz is not None and (x + w > W or frei[platz][2] == h):
            fx, fy, fh = frei[platz]
            ort[(n, i)] = (fx, fy)
            frei[platz] = (fx + w, fy, fh)
            continue
        if x + w > W:
            frei.append((x, y, regal))
            y += regal
            x = 0
            regal = 0
        regal = max(regal, h)
        ort[(n, i)] = (x, y)
        x += w
    unten = y + regal
    print('Seite', W, 'x', unten)
    assert unten <= H, unten
    for (n, i), (px, py) in ort.items():
        a = np.array(Image.open(os.path.join(A.ordner, '%s_%d.png' % (n, i))))
        f, al = fuellen(a)
        h, w = al.shape
        seite[py:py + h, px:px + w, :3] = f
        seite[py:py + h, px:px + w, 3] = al * 255
    s8 = np.clip(seite + 0.5, 0, 255).astype(np.uint8)
    os.makedirs(A.ziel, exist_ok=True)
    grau = np.repeat(s8[..., :1], 3, 2)
    p1 = os.path.join(A.ziel, 'baeume_s.webp')
    Image.fromarray(np.concatenate([grau, s8[..., 3:]], 2)).save(p1, quality=A.q, alpha_quality=A.qa, method=6, exact=True)
    zwei = np.zeros((3072, W), np.uint8)
    zwei[:H] = s8[..., 1]
    b = cv2.resize(seite[..., 2], (W // 2, H // 2), interpolation=cv2.INTER_AREA)
    zwei[H:H + H // 2, :W // 2] = np.clip(b + 0.5, 0, 255).astype(np.uint8)
    schatten = {}
    for k, n in enumerate(NAMEN):
        a = np.array(Image.open(os.path.join(A.ordner, n + '_schatten.png')))
        N = a.shape[0]
        a = cv2.GaussianBlur(a, (3, 3), 0.7)
        sx, sy = W // 2 + 8 + (k % 6) * (N + 8), H + 8 + (k // 6) * (N + 8)
        # Bild: Zeile = z (unten zuerst gelesen, also Zeile 0 = z0), Spalte = x
        zwei[sy:sy + N, sx:sx + N] = a
        schatten[n] = (sx, sy, N)
    p2 = os.path.join(A.ziel, 'baeume_h.webp')
    Image.fromarray(np.repeat(zwei[..., None], 3, 2)).save(p2, quality=A.q, method=6)
    tab = []
    for n in NAMEN:
        m = meta[n]
        tab.append(dict(id=n, w=m['w'], h=m['h'], halb=m['halb'], xy=[list(ort[(n, i)]) for i in range(m['n'])],
                        kasten=[round(v, 4) for v in m['kasten']], sch=list(schatten[n]), r=round(m['r'], 3)))
    json.dump(tab, open(os.path.join(A.ziel, 'baeume_tab.json'), 'w'), separators=(',', ':'))
    print(p1, os.path.getsize(p1) // 1024, 'KB ', p2, os.path.getsize(p2) // 1024, 'KB')


if __name__ == '__main__':
    main()
