"""Hockenheim-Szenerie ohne echte Marken (v1.8.70). BESTELLT: "Keine Sponsorennamen wie Santander."
Alle Texturen von img/strecken/hockenheim/ wurden als Kontaktbogen angesehen (128 bis 256 px). Echte Marken/Logos:
  m34.jpg  Santander-Banner (Bandenwerbung, ganze Textur)      -> erfundene Bande "OMEGASIM" (weiss auf dunkelblau)
  m62.jpg  "F1 2010 Formula 1"-Logo (Tafel/Bildschirm)         -> neutrale Tafel "GRAND PRIX" (hellgrau auf dunkelgrau)
  m47.jpg  kleines rotes Schild mit weissem Logo (oben rechts) -> leeres rotes Schild
Die uebrigen Aufkleber/Schilder sind bei dieser Aufloesung unleserliche Flecken (keine erkennbare Marke).
Laeuft beliebig oft (erzeugt dieselben Bilder) und traegt die Liste in szene.json ('marken') ein.
Aufruf: python hockenheim_marken.py <img/strecken/hockenheim>"""
import sys, json, os
from PIL import Image, ImageDraw, ImageFont
D = sys.argv[1]
FONT = 'C:/Windows/Fonts/arialbd.ttf'


def tafel(datei, text, bg, fg, rand=None):
    im = Image.open(os.path.join(D, datei)); w, h = im.size
    neu = Image.new('RGB', (w, h), bg); dr = ImageDraw.Draw(neu)
    if rand: dr.rectangle([2, 2, w - 3, h - 3], outline=rand, width=max(2, w // 64))
    gr = h // 2
    while gr > 6:
        f = ImageFont.truetype(FONT, gr); bb = dr.textbbox((0, 0), text, font=f)
        if bb[2] - bb[0] <= w * 0.86: break
        gr -= 2
    bb = dr.textbbox((0, 0), text, font=f)
    dr.text(((w - (bb[2] - bb[0])) / 2 - bb[0], (h - (bb[3] - bb[1])) / 2 - bb[1]), text, font=f, fill=fg)
    neu.save(os.path.join(D, datei), quality=85, optimize=True)


tafel('m34.jpg', 'OMEGASIM', (22, 40, 96), (240, 240, 240), (200, 200, 205))
tafel('m62.jpg', 'GRAND PRIX', (66, 67, 70), (205, 206, 208))
im = Image.open(os.path.join(D, 'm47.jpg')).convert('RGB'); w, h = im.size
# rotes Schild oben rechts (bei 128 px: x 96..120, y 10..34): einfarbig mit dem Rot des Schilds
s = w / 128.0
box = (int(96 * s), int(10 * s), int(121 * s), int(35 * s))
ImageDraw.Draw(im).rectangle(box, fill=(150, 30, 32))
im.save(os.path.join(D, 'm47.jpg'), quality=85, optimize=True)
mj = os.path.join(D, 'szene.json'); meta = json.load(open(mj, encoding='utf-8'))
meta['marken'] = {'geprueft': sorted(t['datei'] for t in meta['texturen']),
                  'ersetzt': {'m34.jpg': 'Santander-Bande -> OMEGASIM (erfunden)', 'm62.jpg': 'F1-2010-Logo -> GRAND PRIX (neutral)',
                              'm47.jpg': 'rotes Schild mit Logo -> leer'}}
json.dump(meta, open(mj, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('ersetzt', list(meta['marken']['ersetzt']))
