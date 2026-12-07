#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Markennamen am Porsche 992 GT3 R (img/autos/p992gt3r/) durch aehnliche Fantasienamen ersetzen.

v1.7.102 BESTELLT: "change PORSCHE with bORSCH3 and PIRELLI with FRANELLI. Put something that is not a brand name but
similar". Ersetzt in den Texturen des Modells (gelten fuer alle Lackierungen):
  - p992gt3r_ext_banner.jpg: Schriftzug auf der Heckscheibe PORSCHE -> bORSCH3 (gleiche Breite, weiss auf schwarz);
  - p992gt3r_mi_tyre_flex_dry_r*.jpg: Reifenflanken PIRELLI -> FRANELLI, P ZERO -> F NULLA (gelb auf schwarzem Feld);
  - p992gt3r_ext_details*.jpg: das Wappen auf der Haube -> ein eigenes Wappen (gold, rot/schwarze Streifen, schwarze
    Winkel, in der Mitte ein Loewe, oben bORSCH3), die grauen PORSCHE-Schilder -> bORSCH3.
Die Schriften liegen in diesen Texturen gespiegelt (Haube, Heckscheibe, obere Reifenflanke senkrecht, untere Flanke
waagrecht); das Skript zeichnet die neuen Namen in derselben Lage. Laeuft nur einmal (Merker "markenErsetzt" in
auto.json), weil die Originale danach fehlen. Aufruf (aus dem Repo): python tools/p992_marken.py
"""
import json
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFont

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ORD = os.path.join(REPO, 'img', 'autos', 'p992gt3r') + os.sep
FONTS = ['C:/Windows/Fonts/arialbd.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 'DejaVuSans-Bold.ttf']
LAGE = {'keine': lambda a: a, 'senkrecht': lambda a: a[::-1], 'waagrecht': lambda a: a[:, ::-1], '180': lambda a: a[::-1, ::-1]}


def schrift(groesse):
    for f in FONTS:
        try:
            return ImageFont.truetype(f, groesse)
        except OSError:
            continue
    return ImageFont.load_default()


def wort(text, w, h, breit=1.0):
    """Wort als Maske (0..1) genau w x h gross; breit > 1 zieht die Buchstaben auseinander."""
    f = schrift(200)
    l, t, r, b = f.getbbox(text)
    im = Image.new('L', (r - l + 12, b - t + 12), 0)
    ImageDraw.Draw(im).text((6 - l, 6 - t), text, font=f, fill=255)
    return np.asarray(im.resize((w, h), Image.LANCZOS)).astype(np.float32) / 255.0


def einsetzen(bild, kasten, text, farbe, grund, lage, rand=3):
    """Kasten (x0, y0, x1, y1) mit Grundfarbe fuellen und das Wort in Farbe und Lage hineinschreiben."""
    x0, y0, x1, y1 = kasten
    bild[y0 - rand:y1 + rand, x0 - rand:x1 + rand] = grund
    m = LAGE[lage](wort(text, x1 - x0, y1 - y0))[..., None]
    bild[y0:y1, x0:x1] = bild[y0:y1, x0:x1] * (1 - m) + np.array(farbe, np.float32) * m


def banner():
    p = ORD + 'p992gt3r_ext_banner.jpg'
    a = np.asarray(Image.open(p).convert('RGB')).astype(np.float32)
    grund = np.median(a[100:800, 100:900].reshape(-1, 3), axis=0)
    einsetzen(a, (134, 891, 901, 952), 'bORSCH3', (240, 240, 240), grund, 'senkrecht', rand=6)
    Image.fromarray(a.clip(0, 255).astype(np.uint8)).save(p, quality=92)


def reifen():
    for name in ('', '_0', '_1', '_2'):
        p = ORD + 'p992gt3r_mi_tyre_flex_dry_r' + name + '.jpg'
        if not os.path.exists(p):
            continue
        a = np.asarray(Image.open(p).convert('RGB')).astype(np.float32)
        gelb = (220, 196, 30)
        feld = np.median(a[16:34, 300:500].reshape(-1, 3), axis=0) * 0 + np.array([18, 18, 18], np.float32)
        # obere Flanke senkrecht gespiegelt, untere waagrecht
        for kasten, text, lage in (((14, 14, 146, 36), 'F NULLA', 'senkrecht'), ((528, 14, 657, 36), 'FRANELLI', 'senkrecht'),
                                   ((369, 220, 498, 242), 'FRANELLI', 'waagrecht'), ((873, 220, 1012, 242), 'F NULLA', 'waagrecht')):
            einsetzen(a, kasten, text, gelb, feld, lage, rand=1)
        Image.fromarray(a.clip(0, 255).astype(np.uint8)).save(p, quality=92)


def wappen(w, h):
    """Eigenes Wappen (aufrecht): Goldgrund, Schild mit runder Oberkante und Spitze unten, oben bORSCH3,
    Viertel rot/schwarz gestreift und gold mit schwarzen Winkeln, in der Mitte ein kleines Schild mit Loewe."""
    S = 4
    W, H = w * S, h * S
    im = Image.new('RGB', (W, H), (226, 190, 92)); d = ImageDraw.Draw(im)
    gold, dunkel, rot, schwarz = (214, 172, 70), (90, 62, 20), (190, 24, 40), (24, 22, 22)
    def schild(x0, y0, x1, y1):
        """Schild: Oberkante leicht gewoelbt, Seiten bis 55 % gerade, dann rund zur Spitze unten."""
        w, h = x1 - x0, y1 - y0
        pts = [(x0 + w * t, y0 + h * 0.06 * (1 - np.sin(np.pi * t))) for t in np.linspace(0, 1, 30)]
        for t in np.linspace(0, 1, 40):
            ang = t * np.pi / 2
            pts.append((x1 - w * 0.5 * (1 - np.cos(ang)), y0 + h * (0.06 + 0.49 * min(1, t * 3)) + h * 0.45 * np.sin(ang) ** 1.3 * (t > 0)))
        rechts = pts[30:]
        pts += [(2 * x0 + w - px, py) for px, py in reversed(rechts)]
        return pts
    d.polygon(schild(W * 0.05, H * 0.03, W * 0.95, H * 0.97), fill=dunkel)
    d.polygon(schild(W * 0.09, H * 0.06, W * 0.91, H * 0.93), fill=gold)
    innen = schild(W * 0.15, H * 0.2, W * 0.85, H * 0.88)
    d.polygon(innen, fill=gold)
    maske = Image.new('L', (W, H), 0); ImageDraw.Draw(maske).polygon(innen, fill=255)
    feld = Image.new('RGB', (W, H), gold); fd = ImageDraw.Draw(feld)
    mx, my = W * 0.5, H * 0.52
    for i in range(8):                                          # Streifen links oben / rechts unten
        y = H * 0.2 + i * H * 0.04
        fd.rectangle([0, y, mx, y + H * 0.04], fill=rot if i % 2 == 0 else schwarz)
        y2 = my + i * H * 0.045
        fd.rectangle([mx, y2, W, y2 + H * 0.045], fill=rot if i % 2 == 0 else schwarz)
    for i in range(3):                                          # schwarze Winkel rechts oben / links unten
        y = H * 0.24 + i * H * 0.085
        fd.line([(mx + W * 0.04, y), (mx + W * 0.18, y + H * 0.05), (W * 0.84, y)], fill=schwarz, width=int(W * 0.04))
        y2 = my + H * 0.05 + i * H * 0.085
        fd.line([(W * 0.18, y2), (W * 0.32, y2 + H * 0.05), (mx - W * 0.04, y2)], fill=schwarz, width=int(W * 0.04))
    im.paste(feld, (0, 0), maske)
    d = ImageDraw.Draw(im)
    d.polygon(schild(W * 0.32, H * 0.36, W * 0.68, H * 0.7), fill=dunkel)
    d.polygon(schild(W * 0.34, H * 0.375, W * 0.66, H * 0.685), fill=(236, 200, 96))
    # kleiner Loewe (Kopf im Profil): Maehne als Flammen, Kopf, Schnauze
    cx, cy, r = W * 0.5, H * 0.53, W * 0.1
    for k in range(9):
        a = np.radians(110 + k * 18)
        d.polygon([(cx + r * 0.6 * np.cos(a - 0.25), cy - r * 0.6 * np.sin(a - 0.25)), (cx + r * 1.5 * np.cos(a), cy - r * 1.5 * np.sin(a)),
                   (cx + r * 0.6 * np.cos(a + 0.25), cy - r * 0.6 * np.sin(a + 0.25))], fill=schwarz)
    d.ellipse([cx - r * 0.75, cy - r * 0.75, cx + r * 0.75, cy + r * 0.75], fill=schwarz)
    d.polygon([(cx + r * 0.3, cy - r * 0.55), (cx + r * 1.25, cy - r * 0.05), (cx + r * 1.15, cy + r * 0.35), (cx + r * 0.3, cy + r * 0.6)], fill=schwarz)
    d.ellipse([cx + r * 0.45, cy - r * 0.35, cx + r * 0.65, cy - r * 0.15], fill=(236, 200, 96))
    # Name oben im Bogen
    f = schrift(int(H * 0.075))
    l, t, rr, b = f.getbbox('bORSCH3')
    d.text((W * 0.5 - (rr - l) / 2 - l, H * 0.125 - (b - t) / 2 - t), 'bORSCH3', font=f, fill=schwarz)
    return np.asarray(im.resize((w, h), Image.LANCZOS)).astype(np.float32)


def details():
    for name in ('', '_0', '_1'):
        p = ORD + 'p992gt3r_ext_details' + name + '.jpg'
        if not os.path.exists(p):
            continue
        a = np.asarray(Image.open(p).convert('RGB')).astype(np.float32)
        x0, y0, x1, y1 = 506, 50, 722, 324
        a[y0:y1, x0:x1] = wappen(x1 - x0, y1 - y0)[::-1]           # Haube: senkrecht gespiegelt
        platte = np.median(a[400:420, 650:700].reshape(-1, 3), axis=0)
        hell = platte + 24
        einsetzen(a, (645, 380, 853, 396), 'bORSCH3', hell, platte, 'senkrecht', rand=2)
        einsetzen(a, (643, 464, 801, 476), 'bORSCH3', hell, platte, 'senkrecht', rand=1)
        Image.fromarray(a.clip(0, 255).astype(np.uint8)).save(p, quality=92)


def main():
    meta = json.load(open(ORD + 'auto.json', encoding='utf-8'))
    if meta.get('markenErsetzt'):
        print('schon ersetzt (Merker markenErsetzt in auto.json)')
        return
    banner()
    reifen()
    details()
    meta['markenErsetzt'] = True
    json.dump(meta, open(ORD + 'auto.json', 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, indent=1)
    print('Heckscheibe bORSCH3, Reifen FRANELLI / F NULLA, Wappen und Schilder ersetzt')


if __name__ == '__main__':
    main()
