#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Heckscheibe des Vulture V5.R als eigenes Glasteil (v1.7.36).

GEMELDET: "Corvette back window is still black and not shiny". Das Modell (Speed Dreams, ls1-vulture-v5r) fuehrt nur
Frontscheibe und Seitenfenster als Glas (WIOUTSIDEWINDOWS, z -0,88 .. 0,70); die Heckscheibe ist Teil der Karosserie
(BDYCARBODY) und in der Textur schwarz gemalt. Dieses Skript sucht in BDYCARBODY die Dreiecke der Heckscheibe (Mitte
hinter dem Dach, oben, schwarzer Texel an der UV-Mitte und ueberall im Dreieck, ohne
die vorderen Seitenecken), stellt sie ans Ende des Indexbereichs und teilt das Teil:
BDYCARBODY (Rest) und WIREARWINDOW (Rolle glas, dieselbe Textur und dieselben Ecken). Idempotent: gibt es das Teil schon,
passiert nichts. Mit --zeigen nur die Auswahl als Bild (Draufsicht und Seite).
Aufruf (aus dem Repo): python tools/v5r_heckscheibe.py [--zeigen bild.png]
"""
import json
import os
import sys
import numpy as np
from PIL import Image

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ORDNER = os.path.join(REPO, 'img', 'autos', 'v5r')
TEIL, NEU = 'BDYCARBODY_s_47', 'WIREARWINDOW'


def auswahl(meta, daten, tex):
    n = meta['ecken']
    v = np.frombuffer(daten[:n * 32], dtype='<f4').reshape(n, 8)
    ab = meta['indexAb']
    t = next(x for x in meta['teile'] if x['name'] == TEIL)
    idx = np.frombuffer(daten[ab + t['index0'] * 2: ab + (t['index0'] + t['indizes']) * 2], dtype='<u2').astype(np.int64).reshape(-1, 3)
    P = v[idx + t['ecke0']]
    mitte = P[:, :, 0:3].mean(1)
    e1, e2 = P[:, 1, 0:3] - P[:, 0, 0:3], P[:, 2, 0:3] - P[:, 0, 0:3]
    nrm = np.cross(e1, e2); nrm /= np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-9
    uv = P[:, :, 6:8].mean(1)
    H, W = tex.shape[:2]
    u = np.clip((uv[:, 0] - np.floor(uv[:, 0])) * (W - 1), 0, W - 1).astype(int)
    vv = np.clip((uv[:, 1] - np.floor(uv[:, 1])) * (H - 1), 0, H - 1).astype(int)
    hell = tex[vv, u].mean(1)
    # keine Stelle des Dreiecks auf Lack oder Streifen (Raster aus 28 Punkten: lange schmale Dreiecke am Rand haben
    # dunkle Ecken, laufen in der Textur aber ueber den roten Streifen - als Glas laege dann ein Keil ueber dem Streifen)
    eck = []
    for i in range(7):
        for j in range(7 - i):
            a, b = i / 6.0, j / 6.0
            uvk = P[:, 0, 6:8] * (1 - a - b) + P[:, 1, 6:8] * a + P[:, 2, 6:8] * b
            uk = np.clip((uvk[:, 0] - np.floor(uvk[:, 0])) * (W - 1), 0, W - 1).astype(int)
            vk = np.clip((uvk[:, 1] - np.floor(uvk[:, 1])) * (H - 1), 0, H - 1).astype(int)
            eck.append(tex[vk, uk].mean(1))
    eckMax = np.max(eck, axis=0)
    x, y, z = mitte[:, 0], mitte[:, 1], mitte[:, 2]
    sel = (z < -0.86) & (z > -1.82) & (np.abs(x) < 0.62) & (y > 0.78) & (np.abs(nrm[:, 1]) > 0.25) & (hell < 45) & (eckMax < 120)
    # Die vorderen Seitenecken (unter dem Ansatz der C-Saeule) bleiben Karosserie: als Glas lag dort von hinten gesehen
    # ein Keil ueber dem roten Streifen; sichtbar sind sie nicht.
    sel &= ~((np.abs(x) > 0.45) & (z > -1.12))
    return t, idx, sel, mitte


def main():
    zeigen = sys.argv[sys.argv.index('--zeigen') + 1] if '--zeigen' in sys.argv else None
    meta = json.load(open(os.path.join(ORDNER, 'auto.json'), encoding='utf-8'))
    if any(x['name'] == NEU for x in meta['teile']):
        print('WIREARWINDOW gibt es schon - nichts zu tun')
        return
    daten = bytearray(open(os.path.join(ORDNER, 'auto.bin'), 'rb').read())
    tex = np.asarray(Image.open(os.path.join(ORDNER, 'ls1-vulture-v5r.jpg')).convert('RGB')).astype(np.float32)
    t, idx, sel, mitte = auswahl(meta, daten, tex)
    print('Heckscheibe: %d von %d Dreiecken' % (sel.sum(), len(sel)))
    if zeigen:
        import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
        fig, ax = plt.subplots(1, 2, figsize=(12, 4))
        ax[0].scatter(mitte[~sel, 2], mitte[~sel, 0], s=1, c='#999'); ax[0].scatter(mitte[sel, 2], mitte[sel, 0], s=4, c='r'); ax[0].set_title('von oben (z vorn rechts)'); ax[0].set_aspect('equal')
        ax[1].scatter(mitte[~sel, 2], mitte[~sel, 1], s=1, c='#999'); ax[1].scatter(mitte[sel, 2], mitte[sel, 1], s=4, c='r'); ax[1].set_title('Seite'); ax[1].set_aspect('equal')
        plt.tight_layout(); plt.savefig(zeigen, dpi=80)
        return
    if not sel.any():
        raise SystemExit('keine Heckscheibe gefunden')
    neu_idx = np.concatenate([idx[~sel], idx[sel]]).astype('<u2').ravel()
    ab = meta['indexAb']
    daten[ab + t['index0'] * 2: ab + (t['index0'] + t['indizes']) * 2] = neu_idx.tobytes()
    rest = int((~sel).sum()) * 3
    glas = dict(t); glas.update({'name': NEU, 'rolle': 'glas', 'index0': t['index0'] + rest, 'indizes': int(sel.sum()) * 3})
    t['indizes'] = rest
    meta['teile'].insert(meta['teile'].index(t) + 1, glas)
    open(os.path.join(ORDNER, 'auto.bin'), 'wb').write(daten)
    json.dump(meta, open(os.path.join(ORDNER, 'auto.json'), 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, indent=1)
    print('auto.json/auto.bin: %s abgetrennt' % NEU)


if __name__ == '__main__':
    main()
