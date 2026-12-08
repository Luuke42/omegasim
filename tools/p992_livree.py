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

Schreibt: p992gt3r_ext_carpaint_inst.jpg (= schwarz, die Grundlackierung "Original"), die Lackierungen aus LIVREEN
(v1.8.95: Orange / Grau, Rot / Gold, Gelb / Schwarz, Weiss / Rot / Schwarz; Rot / Silber, Blau / Silber und Weiss / Rot
sind ersetzt) und den Eintrag "livree" in auto.json.
Aufruf (aus dem Repo): python tools/p992_livree.py
"""
import json
import os
import struct
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ORDNER = os.path.join(REPO, 'img', 'autos', 'p992gt3r')
TEIL = 'EXT_Carpaint_Inst'
N = 1024

FARBEN = {
    'schwarz': {'wagen': (24, 24, 26), 'streifen': (200, 32, 26), 'doppelt': False},
    'rot': {'wagen': (214, 44, 28), 'streifen': (22, 22, 24), 'doppelt': True},
    # v1.7.10: Vorlage des Nutzers (blau von oben und von der Seite, Streifen ueber Haube, Dach und Heck)
    # v1.7.128 BESTELLT: "Nur ein Streifen statt 2 (wie beim schwarzen porsche mit silbernem dach)" - ein schwarzer Mittelstreifen.
    'blau': {'wagen': (28, 112, 214), 'streifen': (22, 22, 24), 'doppelt': False},
    # v1.7.10 GEMELDET: "the white car should have a red not silver top and black stripe. One stripe only, not two."
    'weiss': {'wagen': (236, 236, 233), 'oben': (214, 44, 28), 'streifen': (22, 22, 24), 'doppelt': False},
    # v1.7.97: grau/orange mit schwarzer Maehne (farbe_loewe)
    'loewe': {'wagen': (226, 226, 229)},
}
SILBER = (176, 179, 184)
GRAU = np.array([226, 226, 229]); ORANGE = np.array([232, 62, 40]); SCHWARZ = np.array([22, 20, 26])
STAUB = np.array([150, 150, 158])




def lade(name):
    meta = json.load(open(os.path.join(ORDNER, name + '.json'), encoding='utf-8'))
    daten = bytearray(open(os.path.join(ORDNER, name + '.bin'), 'rb').read())
    return meta, daten


def v_verschieben(meta, daten):
    """v der Karosserie-Ecken um +1, wenn sie noch negativ liegen. True, wenn geaendert."""
    if meta.get('format') == 'k16':
        return False          # v1.8.95: kompakte leichte Fassung (tools/bin_kompakt.py) ist laengst verschoben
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


def kub(p0, p1, p2, p3, n=28):
    t = np.linspace(0, 1, n)[:, None]
    P = [np.array(p, float) for p in (p0, p1, p2, p3)]
    return (1 - t) ** 3 * P[0] + 3 * (1 - t) ** 2 * t * P[1] + 3 * (1 - t) * t ** 2 * P[2] + t ** 3 * P[3]


def linie(d, pts, breite, fill=0):
    d.line([tuple(p) for p in pts], fill=fill, width=breite, joint='curve')
    for p in (pts[0], pts[-1]):
        d.ellipse([p[0] - breite / 2, p[1] - breite / 2, p[0] + breite / 2, p[1] + breite / 2], fill=fill)


def strang(d, pts, w0, fill=0):
    """Pinselstrich entlang einer Punktfolge: an der Wurzel w0 breit, zur Spitze spitz."""
    tg = np.gradient(pts, axis=0)
    nv = np.stack([-tg[:, 1], tg[:, 0]], 1); nv /= np.linalg.norm(nv, axis=1, keepdims=True) + 1e-9
    t = np.linspace(0, 1, len(pts))
    w = (w0 / 2) * np.minimum(1.0, 0.45 + t * 4) * (1 - t) ** 0.7
    a = pts + nv * w[:, None]; b = pts - nv * w[:, None]
    d.polygon([tuple(q) for q in np.vstack([a, b[::-1]])], fill=fill)


def welle(p0, richt, L, s, amp=0.2):
    richt = np.array(richt, float); richt /= np.linalg.norm(richt)
    nv = np.array([-richt[1], richt[0]])
    p0 = np.array(p0, float)
    return kub(p0, p0 + richt * L * 0.33 + nv * s * amp * L, p0 + richt * L * 0.66 - nv * s * amp * L, p0 + richt * L + nv * s * 0.08 * L)


def loewe_seite():
    """Loewenkopf im Profil, Blick nach rechts (+z = vorn), 1 px = 1 mm, 1400 x 760. 0 = schwarz, 255 = frei."""
    W, H = 1400, 760
    im = Image.new('L', (W, H), 255); d = ImageDraw.Draw(im)
    cx, cy = 960, 330
    rng = np.random.default_rng(7)
    # Maehne: wellige Straehnen von einem Bogen hinter dem Kopf nach hinten (links); zwei Lagen.
    for lage, (r0, L0, w0, schritt) in enumerate(((150, 640, 92, 17), (240, 440, 62, 23))):
        for k, ang in enumerate(range(65, 300, schritt)):
            r = np.radians(ang)
            rad = np.array([np.cos(r), -np.sin(r)])
            p0 = np.array([cx, cy]) + rad * r0
            richt = rad * 0.5 + np.array([-1.0, 0.0]) * 0.9
            strang(d, welle(p0, richt, L0 * (0.8 + 0.35 * rng.random()), 1 if (k + lage) % 2 else -1), w0 * (0.85 + 0.3 * rng.random()))
    # Gesicht: schwarze Silhouette mit weissem Rand zur Maehne.
    kopf = np.vstack([kub((905, 150), (980, 118), (1050, 140), (1085, 185)),          # Stirn
                      kub((1085, 185), (1140, 230), (1195, 270), (1238, 300)),        # Nasenruecken
                      kub((1238, 300), (1258, 318), (1252, 352), (1232, 362)),        # Nasenspitze
                      kub((1232, 362), (1240, 385), (1236, 410), (1205, 418)),        # Oberlippe
                      kub((1205, 418), (1170, 425), (1180, 445), (1150, 470)),        # Maul, Kinn
                      kub((1150, 470), (1110, 505), (1030, 515), (975, 505)),         # Unterkiefer
                      kub((975, 505), (900, 470), (860, 380), (865, 300)),            # Wange
                      kub((865, 300), (865, 230), (870, 180), (905, 150))])
    d.line([tuple(p) for p in np.vstack([kopf, kopf[:1]])], fill=255, width=60, joint='curve')
    d.polygon([tuple(p) for p in kopf], fill=0)
    d.polygon([tuple(p) for p in kub((900, 168), (870, 90), (965, 70), (985, 140))], fill=0)                     # Ohr
    # Weisse Zeichnung: Auge, Braue, Nasenruecken, Nasenloch, Maul, Schnurrhaarpunkte, Wangenbogen.
    d.polygon([tuple(p) for p in np.vstack([kub((1030, 242), (1070, 200), (1115, 202), (1142, 228)),
                                            kub((1142, 228), (1110, 262), (1065, 266), (1030, 242))])], fill=255)
    d.ellipse([1080, 220, 1104, 244], fill=0)
    linie(d, kub((1000, 200), (1050, 168), (1105, 172), (1145, 198)), 22, fill=255)
    linie(d, kub((1120, 258), (1160, 272), (1195, 294), (1216, 320)), 16, fill=255)
    d.polygon([(1214, 336), (1242, 330), (1236, 350)], fill=255)
    linie(d, kub((1228, 395), (1195, 410), (1165, 414), (1132, 436)), 18, fill=255)
    for px, py in ((1150, 372), (1172, 362), (1162, 390), (1188, 380), (1198, 360)):
        d.ellipse([px - 9, py - 9, px + 9, py + 9], fill=255)
    linie(d, kub((960, 300), (1000, 380), (1060, 410), (1120, 400)), 18, fill=255)
    linie(d, kub((925, 250), (945, 330), (980, 420), (1040, 470)), 15, fill=255)
    return np.asarray(im)


def schwalben_kachel():
    """400 x 400 mm Kachel mit drei kleinen Schwalben (0 = Schwalbe)."""
    im = Image.new('L', (400, 400), 255); d = ImageDraw.Draw(im)
    for (x, y, s, a) in ((80, 90, 1.0, 20), (260, 210, 0.8, -15), (140, 320, 0.9, 40)):
        r = np.radians(a); R = np.array([[np.cos(r), -np.sin(r)], [np.sin(r), np.cos(r)]])
        form = np.array([(0, -14), (6, -2), (26, -12), (10, 6), (4, 22), (0, 12), (-4, 22), (-10, 6), (-26, -12), (-6, -2)], float) * s
        d.polygon([tuple(R @ p + (x, y)) for p in form], fill=0)
    return np.asarray(im)


def abtasten(bildm, u, v):
    H, W = bildm.shape
    iu = np.clip(u.astype(int), 0, W - 1); iv = np.clip(v.astype(int), 0, H - 1)
    innen = (u >= 0) & (u < W) & (v >= 0) & (v < H)
    return innen & (bildm[iv, iu] < 128)


SEITE, SCHW = loewe_seite(), schwalben_kachel()


def schriftzug(text, hoehe, fonts):
    """Schriftzug als Maske (0 = Schrift), 1 Pixel = 1 mm, Schrifthoehe (Versalien) hoehe mm."""
    from PIL import ImageFont
    f = None
    for name in list(fonts) + ['C:/Windows/Fonts/arialbd.ttf', 'DejaVuSans-Bold.ttf']:
        try:
            f = ImageFont.truetype(name, 200)
            break
        except OSError:
            continue
    f = f or ImageFont.load_default()
    l, t, r, b = f.getbbox(text)
    im = Image.new('L', (r - l + 20, b - t + 20), 255)
    ImageDraw.Draw(im).text((10 - l, 10 - t), text, font=f, fill=0)
    s = hoehe / (b - t)
    return np.asarray(im.resize((max(1, int(im.width * s)), max(1, int(im.height * s))), Image.LANCZOS))


# v1.7.102 BESTELLT: "Put something that is not a brand name but similar, also on the new porsche orange/weiss livery".
# Erfundene Aufkleber in der Art des Fotos (Teamname am vorderen Kotfluegel, Reifenmarke unten an der Tuer, ein
# Sponsor mitten auf der Tuer); keine echten Marken. Ueber dem Vorderrad ist keine Seitenflaeche, daher Teamname unten
# an der Tuer und die Reifenmarke zwischen Tuer und Vorderrad. (Text, Schrifthoehe mm, Fonts, Mitte z, Mitte y, Farbe auf Grau)
AUFKLEBER = [(schriftzug('Carlotta', 95, ['C:/Windows/Fonts/segoeprb.ttf', 'C:/Windows/Fonts/georgiaz.ttf']), 0.26, 0.66, (22, 20, 26)),
             (schriftzug('MANAGEMENT', 32, ['C:/Windows/Fonts/arialbd.ttf']), 0.26, 0.575, (22, 20, 26)),
             (schriftzug('LYONSPEED GP', 60, ['C:/Windows/Fonts/arialbi.ttf', 'DejaVuSans-BoldOblique.ttf']), 0.10, 0.33, (22, 20, 26)),
             (schriftzug('FALKO', 80, ['C:/Windows/Fonts/impact.ttf', 'C:/Windows/Fonts/arialbd.ttf']), 0.63, 0.47, (28, 44, 112))]


def aufkleber(c, x, y, z, seite):
    """Schriftzuege an beide Seiten: links (+x) laeuft die Schrift nach hinten (-z), rechts nach vorn; v nach unten.
    Auf Orange weiss, auf Grau in der eigenen Farbe."""
    orange = np.all(c == ORANGE, axis=1)
    for maske, zc, yc, farbe in AUFKLEBER:
        H, W = maske.shape
        u = np.where(x > 0, (zc - z), (z - zc)) * 1000 + W / 2
        v = (yc - y) * 1000 + H / 2
        m = seite & abtasten(maske, u, v)
        c[m & orange] = (245, 245, 245)
        c[m & ~orange] = farbe


def farbe_loewe(pos, nrm):
    """v1.7.97 BESTELLT mit Foto (Porsche 911 GT3 R #24 von Lionspeed GP, 24h Nuerburgring 2024): "create this livery for
    the porsche without brand names"; v1.7.99 GEMELDET: "revise the porsche livery since there should be a diagonal line ...
    include something like the lion". Grau; vorn orangerot bis zu einer geraden Schraeglinie (unter dem rechten
    Scheinwerfer ueber die Haube zur linken A-Saeule, wie auf dem Foto), hinten orangerot ab einer Schraeglinie von der
    Heckscheibe zur Schuerze; ein schwarzer Loewenkopf im Profil (Stammesstil, wellige Maehne) hinter jeder Tuer und auf
    dem hinteren Dach, Blick nach vorn; kleine graue Schwalben verstreut. Ohne Schriftzuege, Nummern und Team-Logos."""
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    ax = np.abs(x)
    nx, ny = nrm[:, 0], nrm[:, 1]
    c = np.empty((len(x), 3), np.float32); c[:] = GRAU
    # Vorn: gerade Schraeglinie von unter dem rechten Scheinwerfer ueber die Haube zur linken A-Saeule (+x = links).
    # An der Seite faellt die Linie fast senkrecht an der Tuervorderkante; der Frontstossfaenger ist ganz orange.
    vorn = (z > 1.36 - 0.97 * x + (y - 0.75) * 0.35) | ((z > 1.95) & (y < 0.47))
    # Hinten: Schraeglinie von der Heckscheibe nach unten hinten zur Schuerze.
    hinten = z < -1.0 - (1.15 - y) * 1.33
    c[vorn | hinten] = ORANGE
    grau = ~(vorn | hinten)
    oben = np.abs(ny) >= 0.6
    u = np.mod(z * 1000, 400)
    v = np.where(oben, np.mod(x * 1000, 400), np.mod(y * 1000, 400))
    c[grau & abtasten(SCHW, u, v)] = STAUB
    seite = (ax > 0.6) & (np.abs(nx) > 0.3)
    # Loewe im Profil hinter der Tuer, Maehne ueber dem Hinterrad (beide Seiten, Blick nach vorn); Kopfmitte z/y, Massstab.
    zc, yc, sk = -0.52, 0.66, 1.18
    c[seite & abtasten(SEITE, (z - zc) * 1000 / sk + 960, (yc - y) * 1000 / sk + 330)] = SCHWARZ
    # Derselbe Loewe von oben auf dem hinteren Dach, Kopf nach vorn.
    dach = (y > 0.95) & (ny > 0.55)
    zc, sk = -0.22, 0.62
    c[dach & abtasten(SEITE, (z - zc) * 1000 / sk + 960, -x * 1000 / sk + 330)] = SCHWARZ
    aufkleber(c, x, y, z, seite)
    return c.astype(np.uint8)




# ---- v1.8.95: drei neue Lackierungen statt Rot / Silber, Blau / Silber und Weiss / Rot ----------------------------------
# BESTELLT mit Fotos: "Replace the liveries of the ford and porsche cars with these. look up pictures from behind if needed.
# for each livery, you can replace a solid color." und "Orange/grau sollte der Default beim Porsche sein." Nach den Fotos
# (#25 rot mit goldenem Drachen, gelb mit zwei schwarzen Streifen, #14 weiss / rot / schwarz), ohne Marken, Nummern,
# Namen und Sponsoren; der Drache ist eine eigene, abstrakte Zeichnung (drache_seite).
from mustang_livree import rauschen, schraffur, _glatt   # noqa: E402

# v1.8.105 BESTELLT: "der rote Porsche mit Drachen sollte etwas dunkelroter sein, goldene Felgen haben, und sehr glänzend sein
# (glänzender Lack)". Tiefrot statt Orangerot (vorher 188, 24, 28); goldene Felgen und Glanz siehe LIVREE_EXTRA.
ROT25 = np.array([142, 10, 20]); GOLD25 = np.array([222, 176, 82]); GOLD25_D = np.array([150, 108, 40])
GELB_P = np.array([250, 184, 18]); WEISS14 = np.array([238, 238, 236]); ROT14 = np.array([208, 24, 32])
SCHWARZ14 = np.array([22, 22, 26])


def drache_seite():
    """Eigener Drache im Profil, Kopf nach rechts (+z = vorn), 1 px = 1 mm, 2700 x 820 (0 = Gold, 255 = frei).
    Koerper als Umriss mit Schuppen, Stacheln auf dem Ruecken, Kopf mit Hoernern und Barteln, einige Wolkenschnoerkel."""
    W, H = 2700, 820
    im = Image.new('L', (W, H), 255); d = ImageDraw.Draw(im)
    # Mittellinie des Koerpers (u = (z + 1.9) * 1000, v = (1.07 - y) * 1000)
    lauf = _glatt([(70, 260), (350, 520), (720, 560), (980, 330), (1320, 260), (1640, 470), (1950, 520), (2260, 380)], 24, zu=False)
    t = np.linspace(0, 1, len(lauf))
    breite = 22 + 165 * np.clip(t * 3, 0, 1) ** 0.8 * (1 - 0.3 * t)
    tg = np.gradient(lauf, axis=0); nv = np.stack([-tg[:, 1], tg[:, 0]], 1); nv /= np.linalg.norm(nv, axis=1, keepdims=True) + 1e-9
    a = lauf + nv * breite[:, None] / 2; b = lauf - nv * breite[:, None] / 2
    koerper = Image.new('L', (W, H), 0)
    ImageDraw.Draw(koerper).polygon([tuple(q) for q in np.vstack([a, b[::-1]])], fill=255)
    K = np.asarray(koerper) > 128
    # Schuppen im Koerper: versetzte Halbkreisboegen.
    vv, uu = np.mgrid[0:H, 0:W]
    reihe = np.floor(vv / 34.0)
    du = np.mod(uu + 22 * np.mod(reihe, 2), 44) - 22
    dv = np.mod(vv, 34) - 4
    r = np.hypot(du, dv)
    schuppe = (np.abs(r - 20) < 3.6) & (dv > 0)
    # Koerper golden, die Schuppen als rote Boegen darin (vom Rand etwas Abstand).
    from PIL import ImageFilter
    innen = np.asarray(koerper.filter(ImageFilter.MinFilter(31))) > 128
    gold = K & ~(innen & schuppe)
    out = np.where(gold, 0, 255).astype(np.uint8)
    im = Image.fromarray(out); d = ImageDraw.Draw(im)
    # Stacheln auf dem Ruecken (Seite -nv, oben im Bild).
    for i in range(20, len(lauf) - 12, 7):
        p, n_ = lauf[i], -nv[i] if nv[i][1] < 0 else nv[i]
        if n_[1] > 0:
            n_ = -n_
        rand = p + n_ * breite[i] / 2
        tang = tg[i] / (np.linalg.norm(tg[i]) + 1e-9)
        spitze = rand + n_ * (40 + 0.35 * breite[i]) - tang * 30
        d.polygon([tuple(rand - tang * 22), tuple(spitze), tuple(rand + tang * 22)], fill=0)
    # Kopf am vorderen Ende: Schaedel, offenes Maul, Hoerner, Barteln, Auge.
    hx, hy = lauf[-1]
    kopf = _glatt([(hx - 56, hy - 98), (hx + 84, hy - 133), (hx + 238, hy - 84), (hx + 350, hy - 42), (hx + 378, hy),
                   (hx + 238, hy + 14), (hx + 350, hy + 56), (hx + 322, hy + 98), (hx + 154, hy + 84), (hx - 14, hy + 98)])
    d.polygon([tuple(q) for q in kopf], fill=0)
    d.ellipse([hx + 112, hy - 77, hx + 157, hy - 35], fill=255)
    for k in range(2):
        hp = _glatt([(hx + 28, hy - 112 + 20 * k), (hx - 112, hy - 224 + 25 * k), (hx - 308, hy - 245 + 30 * k), (hx - 462, hy - 196 + 35 * k)], 12, zu=False)
        d.line([tuple(q) for q in hp], fill=0, width=30 - 8 * k, joint='curve')
    for k in range(2):
        bp = _glatt([(hx + 357, hy + 7 + 40 * k), (hx + 462, hy + 84 + 40 * k), (hx + 532, hy + 224 + 30 * k), (hx + 462, hy + 322 + 20 * k)], 12, zu=False)
        d.line([tuple(q) for q in bp], fill=0, width=16, joint='curve')
    # Krallen: zwei dreizehige Fuesse unter dem Koerper.
    for i in (int(len(lauf) * 0.3), int(len(lauf) * 0.72)):
        p = lauf[i] + np.array([0, breite[i] / 2 + 10])
        for k in (-1, 0, 1):
            d.line([tuple(p), (p[0] + 60 * k + 30, p[1] + 90)], fill=0, width=16)
    # Wolkenschnoerkel um den Drachen.
    for (cx, cy, rr) in ((520, 120, 60), (1180, 640, 55), (1830, 150, 65), (2450, 650, 50)):
        for k in range(3):
            q = rr - 18 * k
            d.arc([cx - q, cy - q, cx + q, cy + q], 180 + 40 * k, 360 + 160 - 30 * k, fill=0, width=12)
    return np.asarray(im)


DRACHE = drache_seite()


def wolken_kachel():
    """Wolkenspiralen, 360 x 360 mm (0 = Linie)."""
    im = Image.new('L', (360, 360), 255); d = ImageDraw.Draw(im)
    for (cx, cy) in ((90, 90), (270, 250)):
        for k in range(3):
            q = 70 - 20 * k
            d.arc([cx - q, cy - q, cx + q, cy + q], 160 + 30 * k, 420 - 20 * k, fill=0, width=9)
    return np.asarray(im)


WOLKEN = wolken_kachel()


def farbe_drache(pos, nrm):
    """Rot mit goldenem Drachen ueber Tuer und hinterem Kotfluegel (beide Seiten, Kopf nach vorn), goldene
    Wolkenspiralen vorn auf der Haube und an den Ecken des Stossfaengers, goldene Linie unten an der Seite (Foto #25)."""
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    ax = np.abs(x); nx, ny = nrm[:, 0], nrm[:, 1]
    c = np.empty((len(x), 3), np.float32); c[:] = ROT25
    seite = (ax > 0.6) & (np.abs(nx) > 0.3)
    c[seite & abtasten(DRACHE, (z + 1.9) * 1000, (1.07 - y) * 1000)] = GOLD25
    vorn = ((z > 1.55) & (ny > 0.4) & (ax > 0.3)) | ((z > 1.95) & (ax > 0.45) & (y < 0.62))
    u = np.mod(z * 1000, 360); v = np.where(np.abs(ny) > 0.5, np.mod(x * 1000, 360), np.mod(y * 1000, 360))
    c[vorn & abtasten(WOLKEN, u, v)] = GOLD25_D
    c[seite & (z > -1.6) & (z < 1.0) & (np.abs(y - 0.31) < 0.008)] = GOLD25
    return c.astype(np.uint8)


def farbe_gelb(pos, nrm):
    """Gelb mit zwei schwarzen Laengsstreifen ueber Front, Fronthaube, Dach und Heckdeckel."""
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    ax = np.abs(x); ny, nz = nrm[:, 1], nrm[:, 2]
    c = np.empty((len(x), 3), np.float32); c[:] = GELB_P
    oben = (ny > 0.35) & (y > 0.55) & (ax < 0.6)
    front = (z > 1.9) & (nz > 0.25) & (y > 0.2)
    streifen = (ax > 0.04) & (ax < 0.115)
    c[(oben | front) & streifen] = SCHWARZ14
    return c.astype(np.uint8)


def farbe_wrs(pos, nrm):
    """Weiss / Rot / Schwarz nach Foto #14: weiss, Dach und Mitte der Fronthaube schwarz; unten rot, die rote Flaeche
    steigt von der Front ueber die Tuer nach hinten an und nimmt den hinteren Kotfluegel ein, mit einer schwarzen Kante
    zum Weiss; rote untere Ecken an Front und Heck."""
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    ax = np.abs(x); nx, ny = nrm[:, 0], nrm[:, 1]
    c = np.empty((len(x), 3), np.float32); c[:] = WEISS14
    # Grenze rot/weiss an der Seite: vorn 0,5 m, an der Tuer tief (0,36 m), nach hinten ansteigend bis 0,86 m.
    zz = np.clip(z, -2.3, 2.4)
    grenze = np.interp(zz, [-2.3, -1.7, -1.0, -0.2, 0.55, 1.0, 1.6, 2.4], [0.70, 0.84, 0.84, 0.58, 0.36, 0.40, 0.50, 0.46])
    unten = y < grenze
    seite = (ax > 0.55) & (np.abs(nx) > 0.25)
    rot = unten & (seite | (z > 1.9) | (z < -1.9))
    c[rot] = ROT14
    kante = (y >= grenze) & (y < grenze + 0.035) & (seite | (z > 1.9) | (z < -1.9))
    c[kante] = SCHWARZ14
    # Front: Mitte oberhalb der Lippe weiss lassen (wie auf dem Foto nur die Ecken rot).
    c[(z > 1.9) & (ax < 0.42) & (y > 0.3) & ~seite] = WEISS14
    # Schwarz: Dach und Mitte der Fronthaube (keilfoermig nach vorn).
    dach = (ny > 0.6) & (ax < 0.62) & (z > -1.2) & (z <= 0.75) & (y > 0.9)
    haube = (ny > 0.45) & (z > 0.75) & (z < 2.05) & (y > 0.55) & (ax < 0.36 - 0.08 * (z - 0.75))
    c[dach | haube] = SCHWARZ14
    return c.astype(np.uint8)


FARBEN.update({'drache': {'wagen': tuple(ROT25)}, 'gelb': {'wagen': tuple(GELB_P)}, 'wrs': {'wagen': tuple(WEISS14)}})
NEUE_ARTEN = {'drache': farbe_drache, 'gelb': farbe_gelb, 'wrs': farbe_wrs}
# v1.8.95: die Lackierungen des Porsche (id, Name, Datei); Orange / Grau ist die Vorgabe (VF_LIVREE_VORGABE).
LIVREEN = [('loewe', 'Orange / Grau', 'p992gt3r_livree_loewe.jpg'),
           ('drache', 'Rot / Gold', 'p992gt3r_livree_drache.jpg'),
           ('gelb', 'Gelb / Schwarz', 'p992gt3r_livree_gelb.jpg'),
           ('wrs', 'Weiß / Rot / Schwarz', 'p992gt3r_livree_wrs.jpg')]


# v1.8.105: Zusaetze je Lackierung in auto.json (list[]): glanz = Faktor fuer den Klarlack der Karosserie (1 = wie alle Autos;
# Quality: klar 0,5 * glanz, Ultra: staerkere Kunststoffspiegelung, vfModellZeichnen), radTex = { Basis-Textur eines Radteils:
# Textur je Lackierung } wie anbauTex, aber auch fuer die Performance-Fassung (die Felgentexturen sind einfarbig 4 x 4, die
# ueberlappenden UV-Flaechen von auto_perf spielen keine Rolle). Gold wie GOLD25, etwas satter fuer Metall.
FELGE_GOLD = (214, 166, 58)
FELGE_GOLD_DATEI = 'p992gt3r_felge_gold.jpg'
FELGEN = ['p992gt3r_ext_rim.jpg', 'p992gt3r_ext_rim_0.jpg', 'p992gt3r_ext_rim_1.jpg', 'p992gt3r_ext_rim_2.jpg']
LIVREE_EXTRA = {'drache': {'glanz': 1.8, 'radTex': {f: FELGE_GOLD_DATEI for f in FELGEN}}}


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
    if art == 'loewe':
        return farbe_loewe(pos, nrm)
    if art in NEUE_ARTEN:
        return NEUE_ARTEN[art](pos, nrm)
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
    # v1.7.128: mit Namen als Argumente nur diese Lackierungen neu malen (python tools/p992_livree.py blau).
    nur = set(sys.argv[1:])
    # v1.8.95: Rot / Silber, Blau / Silber und Weiss / Rot ersetzt (FARBEN behaelt ihre Farben, sie werden nicht mehr gemalt).
    for art, datei in [('schwarz', 'p992gt3r_ext_carpaint_inst.jpg')] + [(a, f) for a, _, f in LIVREEN]:
        if nur and art not in nur:
            continue
        malen(D, art).save(os.path.join(ORDNER, datei), quality=90)
        print(art, '->', datei)
    # v1.7.13 GEMELDET: "There is always the black grounding underneath them" - eine Lackfarbe faerbte die schwarze
    # Grundlackierung um (Shader: Helligkeit des Texels mal Farbe), das Auto wurde dunkel. Mit Lackfarbe nimmt die App
    # deshalb diese neutrale helle Textur (einfarbig, Helligkeit ueber der Kappe des Shaders).
    Image.new('RGB', (8, 8), (205, 205, 205)).save(os.path.join(ORDNER, 'p992gt3r_livree_neutral.jpg'), quality=95)
    # v1.8.105: goldene Felge (einfarbig 4 x 4 wie die Original-Felgentexturen)
    if not nur or 'drache' in nur:
        Image.new('RGB', (4, 4), FELGE_GOLD).save(os.path.join(ORDNER, FELGE_GOLD_DATEI), quality=95)
        print('drache ->', FELGE_GOLD_DATEI)
    # v1.7.128: anbauTex (Texturen der Anbauteile je Lackierung: { Basis-Textur: Lackierungs-Textur }) schreibt tools/p992_anbau.py.
    # v1.8.95: anbauTex gab es nur fuer Blau / Silber (tools/p992_anbau.py); vorschau = Garagenbild je Lackierung
    # (tools/vorschau_bilder.py).
    # v1.8.105: anbauTex (tools/p992_anbau.py) aus dem alten Eintrag behalten, LIVREE_EXTRA dazu.
    alt = {e['id']: e for e in (meta.get('livree') or {}).get('list', [])}
    liste = []
    for i, (a, n, f) in enumerate(LIVREEN):
        e = {'id': a, 'name': n, 'tex': f, 'vorschau': 'vorschau.webp' if i == 0 else 'vorschau_' + a + '.webp'}
        if alt.get(a, {}).get('anbauTex'):
            e['anbauTex'] = alt[a]['anbauTex']
        e.update(LIVREE_EXTRA.get(a, {}))
        liste.append(e)
    meta['livree'] = {'paint': 'p992gt3r_ext_carpaint_inst.jpg', 'neutral': 'p992gt3r_livree_neutral.jpg', 'list': liste}
    json.dump(meta, open(os.path.join(ORDNER, 'auto.json'), 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, indent=1)
    print('auto.json: livree eingetragen')


if __name__ == '__main__':
    main()
