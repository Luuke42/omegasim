#!/usr/bin/env python3
"""Reifenstapel-Wand fuer den Deko-Editor bauen (Geometrie und Textur selbst erzeugt) -> img/deko/reifen/.

    python tools/reifenstapel.py

v1.7.90 BESTELLT: "Stadium and tire wall as deko" mit "You may recreate assets that look similar to these original ones".
Vorbild: "Race track tire wall" von Jack Kelly (Sketchfab, Lizenz "Sketchfab Standard"). Von dort ist nichts
uebernommen (keine Geometrie, keine Textur): nur die Idee - Stapel aus je fuenf Reifen, abwechselnd rot und weiss,
dicht an dicht in einer Reihe.

Masse (Bahneinheiten, 1,86 je Meter wie DEKO_M): Wand 20 lang (wie die Mauer), 16 Stapel, Reifen 1,25 breit
(~0,67 m), fuenf Reifen je Stapel, 0,36 hoch -> Wand 1,8 hoch. Gespeichert wie tools/gltf_modell.py (Format 2), Hoehe
normiert auf 1, Laenge laengs z. Sichtbar ist nur die Lauffläche jedes Reifens (aussen, leicht gewoelbt) und oben auf
jedem Stapel Flanke und Innenrand; was im Stapel verdeckt ist, fehlt (~4 600 Dreiecke je Wand).
"""
import io, json, math, os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
ZIEL = os.path.join(os.path.dirname(HERE), 'img', 'deko', 'reifen')
LAENGE, STAPEL, LAGEN, D, H_REIFEN = 20.0, 16, 5, 1.25, 0.36
SEG = 12


def textur():
    """128 x 128: links rot, rechts weiss; unten (v < 0,75) Laufflaeche mit Rillen, oben Flanke (dunkler, Ringe)."""
    W = 128
    im = Image.new('RGB', (W, W))
    d = ImageDraw.Draw(im)
    for seite, farbe in ((0, (176, 32, 30)), (1, (228, 228, 224))):
        x0 = seite * W // 2
        d.rectangle([x0, 0, x0 + W // 2 - 1, W - 1], fill=farbe)
        # Laufflaeche (v 0..0,75 = Bildzeilen 32..127): drei Rillen, Ränder dunkler (Woelbung)
        for y in range(32, 128):
            t = (y - 32) / 95.0
            k = 0.78 + 0.22 * math.sin(math.pi * t)
            c = tuple(int(f * k) for f in farbe)
            d.line([x0, y, x0 + W // 2 - 1, y], fill=c)
        for y in (55, 79, 103):
            d.line([x0, y, x0 + W // 2 - 1, y], fill=tuple(int(f * 0.55) for f in farbe), width=2)
        # Flanke oben (Zeilen 0..31): etwas dunkler, zwei feine Ringe
        for y in range(0, 32):
            k = 0.62 + 0.12 * (y / 31.0)
            d.line([x0, y, x0 + W // 2 - 1, y], fill=tuple(int(f * k) for f in farbe))
        for y in (8, 20):
            d.line([x0, y, x0 + W // 2 - 1, y], fill=tuple(int(f * 0.45) for f in farbe))
    # Innenrand (ganz oben, v > 0,97): fast schwarz
    d.rectangle([0, 0, W - 1, 2], fill=(22, 22, 24))
    rng = np.random.default_rng(3)
    a = np.asarray(im).astype(np.float32)
    a *= 1 + rng.normal(0, 0.05, a.shape[:2])[..., None]
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).filter(ImageFilter.SMOOTH)


def main():
    os.makedirs(ZIEL, exist_ok=True)
    textur().save(os.path.join(ZIEL, 'reifen.jpg'), quality=90)
    E, I = [], []

    def ecke(x, y, z, nx, ny, nz, u, v):
        E.append((x, y, z, nx, ny, nz, u, v)); return len(E) - 1

    R, r = D / 2, D / 2 * 0.52
    hoch = LAGEN * H_REIFEN
    for s in range(STAPEL):
        cz = -LAENGE / 2 + (s + 0.5) * LAENGE / STAPEL
        u0 = 0.0 if s % 2 == 0 else 0.5
        for lage in range(LAGEN):
            y0, y1 = lage * H_REIFEN, (lage + 1) * H_REIFEN
            # Laufflaeche: drei Ringe (unten, Mitte, oben); Mitte bei R, Raender bei 0,9 R (gewoelbt).
            ringe = [(y0, R * 0.9, 0.0), ((y0 + y1) / 2, R, 0.375), (y1, R * 0.9, 0.75)]
            idx = []
            for (y, rr, v) in ringe:
                zeile = []
                for k in range(SEG + 1):
                    w = 2 * math.pi * k / SEG
                    ny = (0.45 if v == 0.75 else -0.45 if v == 0.0 else 0.0)
                    zeile.append(ecke(rr * math.cos(w), y, cz + rr * math.sin(w), math.cos(w), ny, math.sin(w),
                                      u0 + 0.02 + 0.46 * k / SEG, v))
                idx.append(zeile)
            for a in range(2):
                for k in range(SEG):
                    p, q, p2, q2 = idx[a][k], idx[a][k + 1], idx[a + 1][k], idx[a + 1][k + 1]
                    I.extend((p, p2, q, q, p2, q2))
        # Oben auf dem Stapel: Flanke (Ring R*0,9 -> r) und Innenrand (r nach unten, eine Reifenhoehe).
        y = hoch
        aussen = [ecke(R * 0.9 * math.cos(2 * math.pi * k / SEG), y, cz + R * 0.9 * math.sin(2 * math.pi * k / SEG), 0, 1, 0, u0 + 0.02 + 0.46 * k / SEG, 0.78) for k in range(SEG + 1)]
        innen = [ecke(r * math.cos(2 * math.pi * k / SEG), y, cz + r * math.sin(2 * math.pi * k / SEG), 0, 1, 0, u0 + 0.02 + 0.46 * k / SEG, 0.97) for k in range(SEG + 1)]
        unten = [ecke(r * math.cos(2 * math.pi * k / SEG), y - H_REIFEN, cz + r * math.sin(2 * math.pi * k / SEG), -math.cos(2 * math.pi * k / SEG), 0, -math.sin(2 * math.pi * k / SEG), u0 + 0.02 + 0.46 * k / SEG, 0.99) for k in range(SEG + 1)]
        for k in range(SEG):
            I.extend((aussen[k], innen[k], aussen[k + 1], aussen[k + 1], innen[k], innen[k + 1]))
            I.extend((innen[k], unten[k], innen[k + 1], innen[k + 1], unten[k], unten[k + 1]))
    V = np.array(E, dtype=np.float64)
    V[:, :3] /= hoch   # Hoehe 1
    V[:, 7] = 1 - V[:, 7]   # Bildzeile 0 oben (wie gltf_modell.py)
    assert len(V) < 65536
    with open(os.path.join(ZIEL, 'modell.bin'), 'wb') as f:
        f.write(V.astype('<f4').tobytes())
        f.write(np.array(I, dtype='<u2').tobytes())
    meta = {'v': 2, 'titel': 'Reifenstapel', 'texturen': [{'datei': 'reifen.jpg', 'wdh': False}], 'varianten': 1,
            'teile': [{'name': 'Reifen', 'variante': 0, 'tex': 0, 'ecke0': 0, 'ecken': len(V), 'index0': 0, 'indizes': len(I)}],
            'ecken': len(V), 'indizes': len(I), 'groesse': {'breite': D, 'tiefe': LAENGE, 'hoehe': hoch},
            'quelle': 'selbst gebaut (tools/reifenstapel.py), nach dem Vorbild von "Race track tire wall" von Jack Kelly '
                      '(https://sketchfab.com/3d-models/race-track-tire-wall-32391f2710b846e58f7b998dee618acb)',
            'autor': 'OmegaSim', 'lizenz': 'wie die App (AGPL-3.0); vom Vorbild ist nichts uebernommen'}
    with io.open(os.path.join(ZIEL, 'modell.json'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    print('ok', len(V), 'Ecken', len(I) // 3, 'Dreiecke')


if __name__ == '__main__':
    main()
