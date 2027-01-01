#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Rennlackierungen fuer den Capri Turbo Gr. 5 (img/autos/capri_gr5/).

Lackierungen (beide 2048 px, 4096->2048 UEBER=2, 100% markenfreie Parodien):
  - mampe "Mampe" (Vorgabe, 2048 px): 1978/79 #52 Mampo "Halb und Halb" / MAXSPEED turbo
          Optik (Tiefschwarz mit gelbem Hauben-Stern, rotem Elefanten-Medaillon, rotem Heck,
          Startnummer 52 und markenfreien Sponsor-Parodien).
  - dw    "D&W"   (2048 px): 1981 #3 K. Nordwind B&M / MAXSPEED Lackierung (Koenigsblau/Weiss
          mit diagonalen Streifen, B&M-Adler, "Das starke Stueck. Der B&M Katalog",
          "B&M MAXSPEED"-Sonnenblende und markenfreien Sponsor-Parodien).

Aufruf (aus Repo):
    python -B tools/capri_livree.py          # beide Lackierungen
    python -B tools/capri_livree.py mampe    # nur Mampo (2048 px)
    python -B tools/capri_livree.py dw       # nur B&M (2048 px)
"""
import io
import json
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mustang_livree import auffuellen  # noqa: E402

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ORD = os.path.join(REPO, 'img', 'autos', 'capri_gr5') + os.sep
FONT_DIR = r'C:\Windows\Fonts'

N_MAMPE = 2048
N_DW = 2048
UEBER = 2

# Farbpaletten
SCHWARZ = np.array([18.0, 19.0, 22.0], dtype=np.float32)
CARBON = np.array([25.0, 27.0, 31.0], dtype=np.float32)
WEISS = np.array([240.0, 243.0, 247.0], dtype=np.float32)
ROT = np.array([218.0, 24.0, 30.0], dtype=np.float32)
GELB = np.array([250.0, 198.0, 16.0], dtype=np.float32)

# 1978/79 Mampo #52 Palette (tiefes Glanzschwarz, sattes Renngelb, leuchtendes Karminrot)
MP_SCHWARZ = np.array([10.0, 11.0, 13.0], dtype=np.float32)
MP_GELB = np.array([244.0, 214.0, 18.0], dtype=np.float32)
MP_ROT = np.array([224.0, 24.0, 24.0], dtype=np.float32)
MP_WEISS = np.array([246.0, 247.0, 250.0], dtype=np.float32)

MP_SCHWARZ_T = (10, 11, 13, 255)
MP_GELB_T = (244, 214, 18, 255)
MP_GOLD_T = (242, 212, 24, 255)
MP_ROT_T = (224, 24, 24, 255)
MP_WEISS_T = (246, 247, 250, 255)
MP_OVAL_BLAU_T = (14, 62, 152, 255)
MP_BAL_BLAU_T = (16, 110, 202, 255)

# Authentische 1981 D&W Royal-/Kobaltblau-Palette (sattes Koenigsblau auch unter Cycles AgX & WebGL)
DW_BLAU = np.array([8.0, 52.0, 162.0], dtype=np.float32)
DW_BLAU_D = np.array([5.0, 34.0, 118.0], dtype=np.float32)
DW_WEISS = np.array([244.0, 246.0, 250.0], dtype=np.float32)
DW_SCHWARZ = np.array([6.0, 7.0, 9.0], dtype=np.float32)

DW_BLAU_T = (8, 52, 162, 255)
DW_WEISS_T = (244, 246, 250, 255)
DW_SCHWARZ_T = (6, 7, 9, 255)

# Bauteil-IDs (karosserie-Meshes)
PART_NAMES = [
    'Object_17_PAINT',  # 1: Dach, A/C-Saeulen, Sonnenblende, Schweller, Windlauf
    'Object_22_PAINT',  # 2: Fronthaube inkl. Kuehlerauslass-Schaechte
    'Object_26_PAINT',  # 3: Heckklappe / Heckscheibenrahmen
    'Object_30_PAINT',  # 4: Frontschuerze / Air-Dam & Splitter-Lippe
    'Object_35_PAINT',  # 5: Heckfluegel (Blatt + Endplatten) UND untere Heckblende
    'Object_42_PAINT',  # 6: Tuer links (+X)
    'Object_49_PAINT',  # 7: Tuer rechts (-X)
    'Object_57_PAINT',  # 8: Kotfluegel vorn links (+X)
    'Object_60_PAINT',  # 9: Kotfluegel vorn rechts (-X)
    'Object_62_PAINT',  # 10: Kotfluegel hinten links (+X)
    'Object_65_PAINT',  # 11: Kotfluegel hinten rechts (-X)
]
PID = {name: i + 1 for i, name in enumerate(PART_NAMES)}


def _font(filename, size):
    p = os.path.join(FONT_DIR, filename)
    if not os.path.exists(p):
        p = os.path.join(FONT_DIR, 'arialbd.ttf')
    return ImageFont.truetype(p, int(round(size)))


def dreiecke_teile():
    meta = json.load(open(ORD + 'auto.json', encoding='utf-8'))
    daten = open(ORD + 'auto.bin', 'rb').read()
    n = meta['ecken']
    v = np.frombuffer(daten[:n * 32], dtype='<f4').reshape(n, 8)
    ab = meta['indexAb']
    parts = []
    for t in meta['teile']:
        if t.get('rolle') != 'karosserie':
            continue
        name = t.get('name', '')
        pid = PID.get(name, 0)
        idx = (
            np.frombuffer(
                daten[ab + t['index0'] * 2: ab + (t['index0'] + t['indizes']) * 2],
                dtype='<u2',
            ).astype(np.int64)
            + t['ecke0']
        )
        tris = v[idx].reshape(-1, 3, 8).copy()
        parts.append((pid, tris))
    return parts


def karte_teile(parts, G):
    """Einzelpass-Rasterizer in den UV-Raum mit 3D-Position, Normale und Bauteil-ID."""
    pos = np.zeros((G, G, 3), np.float32)
    nrm = np.zeros((G, G, 3), np.float32)
    pid_map = np.zeros((G, G), np.uint8)
    m = np.zeros((G, G), bool)

    for pid, tris in parts:
        for tri in tris:
            px = tri[:, 6] * G - 0.5
            py = tri[:, 7] * G - 0.5
            x0, x1 = int(np.floor(px.min())) - 1, int(np.ceil(px.max())) + 1
            y0, y1 = int(np.floor(py.min())) - 1, int(np.ceil(py.max())) + 1
            x0, y0, x1, y1 = max(0, x0), max(0, y0), min(G - 1, x1), min(G - 1, y1)
            if x1 < x0 or y1 < y0:
                continue
            xs, ys = np.meshgrid(
                np.arange(x0, x1 + 1, dtype=np.float64),
                np.arange(y0, y1 + 1, dtype=np.float64),
            )
            (ax, bx, cx), (ay, by, cy) = px, py
            den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
            if abs(den) < 1e-12:
                continue
            l1 = ((by - cy) * (xs - cx) + (cx - bx) * (ys - cy)) / den
            l2 = ((cy - ay) * (xs - cx) + (ax - cx) * (ys - cy)) / den
            l3 = 1.0 - l1 - l2
            rand = -0.6 / max(1.0, abs(den) ** 0.5)
            inn = (l1 >= rand) & (l2 >= rand) & (l3 >= rand)
            if not inn.any():
                continue
            w = np.stack([l1[inn], l2[inn], l3[inn]], axis=1)
            yy, xx = ys[inn].astype(int), xs[inn].astype(int)
            pos[yy, xx] = w @ tri[:, 0:3]
            q = w @ tri[:, 3:6]
            nrm[yy, xx] = q / (np.linalg.norm(q, axis=1, keepdims=True) + 1e-9)
            pid_map[yy, xx] = pid
            m[yy, xx] = True
    return pos, nrm, pid_map, m


def _norm3(v):
    a = np.asarray(v, dtype=np.float64)
    return a / (np.linalg.norm(a) + 1e-12)


def proj_decal(c, pos, nrm, img_rgba, origin, right_3d, down_3d, width_m, height_m,
               n_dir, n_min=0.35, mask=None, depth_max=None, rot_deg=0.0):
    """Rechtshaendige 3D-Orthogonalprojektion eines RGBA-Decals mit Anti-Spiegelungs-Assert.

    Konvention OmegaSim: +X = links, +Y = oben, +Z = vorn.
    rot_deg > 0 dreht das Decal im Uhrzeigersinn aus Sicht des Betrachters.
    """
    r0 = _norm3(right_3d)
    d0 = _norm3(down_3d)
    nd = _norm3(n_dir)
    # Anti-Spiegelung: (down x right) muss zur Betrachternormale zeigen
    assert float(np.dot(np.cross(d0, r0), nd)) > 0.5, (
        f'Linkshaendige Decal-Basis! down={d0}, right={r0}, n_dir={nd}'
    )
    if abs(rot_deg) > 1e-6:
        th = math.radians(rot_deg)
        cs, sn = math.cos(th), math.sin(th)
        r = cs * r0 + sn * d0
        d = -sn * r0 + cs * d0
    else:
        r, d = r0, d0

    sel = (nrm @ nd) >= n_min
    if mask is not None:
        sel &= mask
    if not sel.any():
        return

    rel = pos[sel] - np.asarray(origin, dtype=np.float64)[None, :]
    if depth_max is not None:
        dep = np.abs(rel @ nd)
        keep_d = dep <= depth_max
        if not keep_d.any():
            return
        idx_all = np.nonzero(sel)[0][keep_d]
        rel = rel[keep_d]
    else:
        idx_all = np.nonzero(sel)[0]

    u = (rel @ r) / float(width_m) + 0.5
    v = (rel @ d) / float(height_m) + 0.5
    inb = (u >= 0.0) & (u <= 1.0) & (v >= 0.0) & (v <= 1.0)
    if not inb.any():
        return

    idx_hit = idx_all[inb]
    arr = np.asarray(img_rgba, dtype=np.float32)
    H, W = arr.shape[:2]
    fx = np.clip(u[inb] * (W - 1), 0.0, W - 1.0)
    fy = np.clip(v[inb] * (H - 1), 0.0, H - 1.0)
    x0 = np.floor(fx).astype(np.int32)
    y0 = np.floor(fy).astype(np.int32)
    x1 = np.minimum(x0 + 1, W - 1)
    y1 = np.minimum(y0 + 1, H - 1)
    tx = (fx - x0)[:, None]
    ty = (fy - y0)[:, None]

    # Bilinear mit premultiplied alpha fuer saubere Antialiasing-Raender
    p00 = arr[y0, x0]
    p10 = arr[y0, x1]
    p01 = arr[y1, x0]
    p11 = arr[y1, x1]
    a00, a10, a01, a11 = p00[:, 3:4] / 255.0, p10[:, 3:4] / 255.0, p01[:, 3:4] / 255.0, p11[:, 3:4] / 255.0
    pm00, pm10, pm01, pm11 = p00[:, :3] * a00, p10[:, :3] * a10, p01[:, :3] * a01, p11[:, :3] * a11

    top_a = a00 * (1.0 - tx) + a10 * tx
    bot_a = a01 * (1.0 - tx) + a11 * tx
    al = top_a * (1.0 - ty) + bot_a * ty
    top_rgb = pm00 * (1.0 - tx) + pm10 * tx
    bot_rgb = pm01 * (1.0 - tx) + pm11 * tx
    pm_rgb = top_rgb * (1.0 - ty) + bot_rgb * ty

    c[idx_hit] = pm_rgb + c[idx_hit] * (1.0 - al)


# ---- Vektor- & Typografie-Decals -----------------------------------------------------------

def _catmull(pts, samples=10, closed=True):
    P = np.asarray(pts, dtype=np.float64)
    k = len(P)
    out = []
    n_seg = k if closed else k - 1
    for i in range(n_seg):
        p0 = P[i - 1] if (closed or i > 0) else P[0]
        p1, p2 = P[i], P[(i + 1) % k]
        p3 = P[(i + 2) % k] if (closed or i + 2 < k) else P[-1]
        for t in np.linspace(0.0, 1.0, samples, endpoint=False):
            t2, t3 = t * t, t * t * t
            q = 0.5 * (
                (2.0 * p1)
                + (-p0 + p2) * t
                + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
                + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
            )
            out.append(tuple(q))
    if not closed:
        out.append(tuple(P[-1]))
    return out


def _eagle_wing_poly():
    """Authentische 1981 D&W-Adler-Aussensilhouette (normiert auf 1000 x 600, glatte Schwungfedern)."""
    # Rechte Schwinge von oberer Schulter ueber 5 geschwungene Federspitzen bis zum unteren Koerper
    right_upper = _catmull([
        (536, 355), (605, 326), (690, 266), (776, 178), (855, 76), (898, 36),
    ], samples=10, closed=False)
    # 5 weiche, klar gezeichnete Schwungfedern entlang der Aussenkante (wie Foto 0/1/2)
    right_feathers = [
        (912, 48), (892, 108), (866, 148),
        (924, 106), (938, 128), (904, 186), (874, 214),
        (926, 186), (934, 212), (894, 260), (864, 282),
        (908, 264), (912, 290), (864, 330), (836, 344),
        (874, 338), (872, 364), (822, 396),
    ]
    right_lower = _catmull([
        (822, 396), (755, 434), (676, 470), (594, 496), (534, 508),
    ], samples=8, closed=False)
    right_side = right_upper + right_feathers + right_lower[1:]
    left_side = [(1000.0 - x, y) for (x, y) in reversed(right_side)]
    # Zentraler Kopf/Hals-Uebergang oben (Schnabel zeigt nach links)
    head_top = [
        (526, 328), (506, 312), (482, 310), (464, 322), (452, 340), (466, 355),
    ]
    bottom_ctr = [(500.0, 514.0)]
    return bottom_ctr + right_side + head_top + left_side


def _eagle_head_chest_poly():
    """Weisse Adlerkopf- & Brust-Negativsilhouetten (Blick/Hakenschnabel nach links, wie Foto 0/1/2)."""
    return _catmull([
        (498, 318), (528, 332), (546, 368), (554, 418),
        (536, 474), (516, 510), (500, 520), (484, 510),
        (464, 472), (456, 424), (464, 378), (470, 358),
        # Hakenschnabel nach links
        (444, 354), (434, 344), (452, 328), (474, 318),
    ], samples=8, closed=True)


def _dilate_mask(alpha_u8, radius_px):
    """Schnelle, perfekt kreisfoermige und kantengeglaettete Dilatation einer Alphamaske."""
    from PIL import ImageFilter
    m = Image.fromarray(alpha_u8, 'L')
    sigma = max(1.0, float(radius_px) * 0.60)
    b = np.asarray(m.filter(ImageFilter.GaussianBlur(radius=sigma)), dtype=np.float32)
    out = np.clip((b - 10.0) * 18.0, 0.0, 255.0).astype(np.uint8)
    return Image.fromarray(out, 'L')


def draw_dw_eagle_hood():
    """Grosser blauer D&W-Adler mit weisser Kopf-/Brust-Negativsilhouette auf der weissen Haube."""
    S = 2
    im = Image.new('RGBA', (1000 * S, 600 * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    wing_pts = [(x * S, y * S) for (x, y) in _eagle_wing_poly()]
    chest_pts = [(x * S, y * S) for (x, y) in _eagle_head_chest_poly()]
    d.polygon(wing_pts, fill=DW_BLAU_T)
    d.polygon(chest_pts, fill=DW_WEISS_T)
    # Feine blaue Kontur-Details in Kopf/Brust/Krallen (wie auf Foto 0 & 2)
    d.polygon([(476 * S, 332 * S), (496 * S, 328 * S), (490 * S, 342 * S)], fill=DW_BLAU_T)
    d.line([(496 * S, 368 * S), (518 * S, 412 * S), (502 * S, 456 * S)], fill=DW_BLAU_T, width=6 * S)
    d.line([(482 * S, 382 * S), (494 * S, 424 * S)], fill=DW_BLAU_T, width=5 * S)
    # Kleine Krallen-Einkerbungen am unteren Rand
    d.polygon([(472 * S, 496 * S), (458 * S, 524 * S), (478 * S, 524 * S), (488 * S, 502 * S)], fill=DW_BLAU_T)
    d.polygon([(528 * S, 496 * S), (542 * S, 524 * S), (522 * S, 524 * S), (512 * S, 502 * S)], fill=DW_BLAU_T)
    return im.resize((1000, 600), Image.LANCZOS)


def draw_dw_stacked_letters(draw, cx, cy, box_w, box_h, fg, stroke_w=0):
    """Parodie-Emblem B&M im 1981er Serif-Stil: breites fettes 'B' & 'M' mit tiefgesetztem '&'."""
    f_big = _font('georgiab.ttf', box_h * 0.90)
    f_amp = _font('georgiab.ttf', box_h * 0.54)
    sw = max(1, int(round(box_h * 0.032))) if stroke_w == 0 else stroke_w
    sw_amp = max(1, int(round(box_h * 0.020)))

    draw.text((cx - box_w * 0.27, cy - box_h * 0.05), 'B', font=f_big, fill=fg,
              anchor='mm', stroke_width=sw, stroke_fill=fg)
    draw.text((cx + box_w * 0.26, cy - box_h * 0.05), 'M', font=f_big, fill=fg,
              anchor='mm', stroke_width=sw, stroke_fill=fg)
    draw.text((cx - box_w * 0.03, cy + box_h * 0.23), '&', font=f_amp, fill=fg,
              anchor='mm', stroke_width=sw_amp, stroke_fill=fg)


def draw_dw_door_badge():
    """Tuer-Grafik: 'K. Nordwind' + weiss umrandeter blauer Adler + Oval 'B&M'."""
    im = Image.new('RGBA', (1024, 960), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)

    # 1. Weisse Schreibschrift 'K. Nordwind' direkt unter der Fensterkante
    f_name = _font('segoescb.ttf', 50)
    d.text((512, 62), 'K. Nordwind', font=f_name, fill=DW_WEISS_T, anchor='mm',
           stroke_width=1, stroke_fill=DW_WEISS_T)

    # 2. Gestochen scharf weiss umrandeter Adler (innen Koenigsblau, Brust/Kopf weiss)
    S = 2
    ew, eh = 1000 * S, 600 * S
    sil = Image.new('L', (ew, eh), 0)
    sd = ImageDraw.Draw(sil)
    wing_pts = [(x * S, y * S) for (x, y) in _eagle_wing_poly()]
    chest_pts = [(x * S, y * S) for (x, y) in _eagle_head_chest_poly()]
    sd.polygon(wing_pts, fill=255)
    outer_m = _dilate_mask(np.asarray(sil), radius_px=15 * S)
    eagle_hi = Image.new('RGBA', (ew, eh), (0, 0, 0, 0))
    white_layer = Image.new('RGBA', (ew, eh), DW_WEISS_T)
    eagle_hi.paste(white_layer, (0, 0), outer_m)
    blue_layer = Image.new('RGBA', (ew, eh), DW_BLAU_T)
    eagle_hi.paste(blue_layer, (0, 0), sil)
    ed = ImageDraw.Draw(eagle_hi)
    ed.polygon(chest_pts, fill=DW_WEISS_T)
    ed.polygon([(476 * S, 332 * S), (496 * S, 328 * S), (490 * S, 342 * S)], fill=DW_BLAU_T)
    ed.line([(496 * S, 372 * S), (516 * S, 412 * S), (502 * S, 454 * S)], fill=DW_BLAU_T, width=5 * S)

    e_small = eagle_hi.resize((920, 552), Image.LANCZOS)
    im.alpha_composite(e_small, (52, 54))

    # 3. Ovales B&M-Badge direkt unter dem Adler
    ex0, ey0, ex1, ey1 = 96, 560, 928, 904
    d.ellipse([ex0, ey0, ex1, ey1], fill=DW_BLAU_T, outline=DW_WEISS_T, width=18)
    draw_dw_stacked_letters(d, 512, 728, 630, 260, fg=DW_WEISS_T)
    return im


def draw_dw_front_circle():
    """Grosses blaues B&M-Kreislogo auf der weissen Frontschuerze."""
    im = Image.new('RGBA', (1024, 680), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.ellipse([86, -250, 938, 650], fill=DW_BLAU_T)
    draw_dw_stacked_letters(d, 512, 315, 650, 385, fg=DW_WEISS_T)
    return im


def draw_dw_rear_oval():
    """Blau umrandetes weisses B&M-Oval auf der weissen Heckblende zwischen den Ruecklichtern."""
    im = Image.new('RGBA', (800, 440), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.ellipse([26, 26, 774, 414], fill=DW_WEISS_T, outline=DW_BLAU_T, width=22)
    draw_dw_stacked_letters(d, 400, 214, 560, 275, fg=DW_BLAU_T)
    return im


def _draw_maxspeed_word(d, x0, y0, width, height, fg):
    """Motorsport-Schriftzug MAXSPEED mit langem Oberbalken & Unterstrich (wie historisches Vorbild)."""
    # Oberer langer Schwaungbalken ueber dem gesamten Wort
    top_h = height * 0.14
    d.polygon([
        (x0 + width * 0.04, y0),
        (x0 + width * 0.99, y0),
        (x0 + width * 0.975, y0 + top_h),
        (x0 + width * 0.025, y0 + top_h),
    ], fill=fg)
    # Fettes leicht kursives MAXSPEED sauber unter dem Oberbalken
    f_ms = _font('arialbi.ttf', height * 0.72)
    sw = max(2, int(round(height * 0.022)))
    d.text((x0 + width * 0.50, y0 + height * 0.54), 'MAXSPEED', font=f_ms, fill=fg, anchor='mm',
           stroke_width=sw, stroke_fill=fg)
    # Feine Unterlinie unter AXSPEED
    u_y0 = y0 + height * 0.90
    u_y1 = y0 + height * 0.96
    d.polygon([
        (x0 + width * 0.15, u_y0),
        (x0 + width * 0.96, u_y0),
        (x0 + width * 0.95, u_y1),
        (x0 + width * 0.14, u_y1),
    ], fill=fg)


def draw_sunstrip():
    """Windschutzscheiben-Sonnenblende (B&M): 'B&M MAXSPEED' weiss auf koenigsblauem Band."""
    im = Image.new('RGBA', (2048, 380), DW_BLAU_T)
    d = ImageDraw.Draw(im)
    draw_dw_stacked_letters(d, 365, 195, 500, 245, fg=DW_WEISS_T)
    _draw_maxspeed_word(d, 690, 74, 1280, 250, fg=DW_WEISS_T)
    return im


def draw_text_logo(text, fg=DW_WEISS_T, font_file='arialbd.ttf', size=180, pad_x=40, pad_y=28,
                   stroke=0, shear_x=0.0, bg=None, border=None, border_w=12, rounded=0):
    """Generischer supersampled Schriftzug als RGBA-PIL-Image."""
    f = _font(font_file, size)
    tmp = Image.new('RGBA', (10, 10), (0, 0, 0, 0))
    td = ImageDraw.Draw(tmp)
    bb = td.textbbox((0, 0), text, font=f, stroke_width=stroke)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    extra = int(abs(shear_x) * th) + 20
    W, H = tw + 2 * pad_x + extra, th + 2 * pad_y
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if bg is not None or border is not None:
        d.rounded_rectangle(
            [border_w // 2, border_w // 2, W - border_w // 2 - 1, H - border_w // 2 - 1],
            radius=rounded,
            fill=bg,
            outline=border,
            width=border_w if border else 0,
        )
    tx = pad_x + (extra // 2) - bb[0]
    ty = pad_y - bb[1]
    d.text((tx, ty), text, font=f, fill=fg, stroke_width=stroke, stroke_fill=fg)
    if abs(shear_x) > 1e-4:
        im = im.transform(
            (W, H),
            Image.AFFINE,
            (1.0, shear_x, -shear_x * H * 0.5, 0.0, 1.0, 0.0),
            resample=Image.BICUBIC,
        )
    return im


def draw_goodyear(fg=DW_SCHWARZ_T, outline=None, outline_w=0):
    """GOOD [Fluegelschuh] ROAD (Parodie)."""
    im = Image.new('RGBA', (1180, 220), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f = _font('arialbi.ttf', 148)
    wing = [(485, 118), (595, 66), (581, 108), (612, 130), (542, 150), (510, 166), (493, 138)]
    if outline is not None and outline_w > 0:
        d.text((235, 112), 'GOOD', font=f, fill=outline, anchor='mm', stroke_width=outline_w + 4, stroke_fill=outline)
        d.text((895, 112), 'ROAD', font=f, fill=outline, anchor='mm', stroke_width=outline_w + 4, stroke_fill=outline)
        d.polygon(wing, fill=outline, outline=outline)
    d.text((235, 112), 'GOOD', font=f, fill=fg, anchor='mm', stroke_width=4, stroke_fill=fg)
    d.polygon(wing, fill=fg)
    d.line([(476, 92), (558, 58)], fill=fg, width=10)
    d.text((895, 112), 'ROAD', font=f, fill=fg, anchor='mm', stroke_width=4, stroke_fill=fg)
    return im


def draw_hood_slogan():
    """Zweizeiliger blauer Haubenspruch: 'Das starke Stueck.' / 'Der B&M Katalog'."""
    im = Image.new('RGBA', (1560, 370), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f1 = _font('arialbd.ttf', 150)
    f2 = _font('arialbd.ttf', 142)
    d.text((780, 102), 'Das starke Stück.', font=f1, fill=DW_BLAU_T, anchor='mm',
           stroke_width=3, stroke_fill=DW_BLAU_T)
    d.text((780, 266), 'Der B&M Katalog', font=f2, fill=DW_BLAU_T, anchor='mm',
           stroke_width=3, stroke_fill=DW_BLAU_T)
    return im


def draw_interad_checkers():
    """3-reihige Zielflagge + weiss gerahmter INTEROX-Schriftzug."""
    im = Image.new('RGBA', (1260, 220), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    sq = 54
    for r in range(3):
        for col in range(8):
            if (r + col) % 2 == 0:
                x0 = 20 + col * sq
                y0 = 28 + r * sq
                d.rectangle([x0, y0, x0 + sq, y0 + sq], fill=DW_WEISS_T)
    d.rectangle([470, 28, 1236, 192], outline=DW_WEISS_T, width=16)
    d.text((854, 112), 'INTEROX', font=_font('impact.ttf', 132), fill=DW_WEISS_T, anchor='mm')
    return im


def draw_kamei(with_bars=True):
    """Stylisiertes KAMEX mit 3 schraegen Speed-Balken."""
    im = Image.new('RGBA', (1020, 220), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if with_bars:
        for k in range(3):
            x0 = 24 + k * 48
            d.polygon([(x0, 184), (x0 + 28, 184), (x0 + 66, 36), (x0 + 38, 36)], fill=DW_WEISS_T)
        cx = 600
    else:
        cx = 510
    d.text((cx, 112), 'KAMEX', font=_font('arialbi.ttf', 164), fill=DW_WEISS_T, anchor='mm',
           stroke_width=5, stroke_fill=DW_WEISS_T)
    return im


def draw_konig():
    """Parodie-Logo KRONIG mit typischen seitlichen Pfeilklammern '< KRONIG >'."""
    im = Image.new('RGBA', (980, 230), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.polygon([(24, 115), (92, 44), (120, 44), (62, 115), (120, 186), (92, 186)], fill=DW_WEISS_T)
    d.polygon([(956, 115), (888, 44), (860, 44), (918, 115), (860, 186), (888, 186)], fill=DW_WEISS_T)
    d.text((490, 118), 'KRONIG', font=_font('impact.ttf', 156), fill=DW_WEISS_T, anchor='mm')
    return im


def draw_bbs():
    """BBR im abgerundeten schwarzen Rahmen."""
    return draw_text_logo(
        'BBR', fg=DW_SCHWARZ_T, font_file='arialbi.ttf', size=128,
        pad_x=40, pad_y=22, stroke=3, border=DW_SCHWARZ_T, border_w=13, rounded=30,
    )


def draw_shell(fg=DW_SCHWARZ_T):
    return draw_text_logo('Swell', fg=fg, font_file='arialbd.ttf', size=176, pad_x=28, pad_y=18, stroke=3)


def draw_bosch():
    return draw_text_logo('BORCH', fg=DW_SCHWARZ_T, font_file='arialbd.ttf', size=154, pad_x=24, pad_y=18, stroke=4)


def draw_pentosin(fg=DW_SCHWARZ_T):
    return draw_text_logo('PENTORIN', fg=fg, font_file='arialbd.ttf', size=158, pad_x=28, pad_y=20, stroke=4)


def draw_bilstein():
    return draw_text_logo('BALSTEIN', fg=DW_WEISS_T, font_file='arialbi.ttf', size=150, pad_x=24, pad_y=18, stroke=4)


def draw_jesko():
    return draw_text_logo('JASKO', fg=DW_WEISS_T, font_file='arialbi.ttf', size=160, pad_x=28, pad_y=18, stroke=5)


def draw_recaro():
    return draw_text_logo('RECORA', fg=DW_WEISS_T, font_file='arialbd.ttf', size=148, pad_x=24, pad_y=16, stroke=4)


def draw_phoenix():
    return draw_text_logo('PYRONIX', fg=DW_WEISS_T, font_file='arialbi.ttf', size=142, pad_x=24, pad_y=18, stroke=4)


def draw_centra():
    return draw_text_logo('Centro', fg=DW_WEISS_T, font_file='arialbi.ttf', size=142, pad_x=24, pad_y=18, stroke=4)


def draw_hagus():
    return draw_text_logo('Hagos', fg=DW_WEISS_T, font_file='georgiaz.ttf', size=146, pad_x=26, pad_y=18, stroke=3)


def draw_num3_side(fg=DW_WEISS_T):
    return draw_text_logo('3', fg=fg, font_file='impact.ttf', size=460, pad_x=36, pad_y=28)


def draw_num3_hood(fg=DW_WEISS_T):
    return draw_text_logo('3', fg=fg, font_file='arialbd.ttf', size=440, pad_x=42, pad_y=28, stroke=18)


# ---- Mampo #52 Vektor- & Typografie-Decals -------------------------------------------------

def draw_mampo_word(text='Mampo', fg=MP_GOLD_T, height=340, condense=0.64, stroke_frac=0.012):
    """Ikonische hohe schmale Serif-Typografie fuer 'Mampo' und 'Halb und Halb'."""
    S = 2
    f = _font('timesbd.ttf', int(round(height * 0.86 * S)))
    sw = max(1, int(round(height * stroke_frac * S)))
    tmp = Image.new('RGBA', (10, 10), (0, 0, 0, 0))
    bb = ImageDraw.Draw(tmp).textbbox((0, 0), text, font=f, stroke_width=sw)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    pad_x, pad_y = int(height * 0.14 * S), int(height * 0.12 * S)
    W, H = tw + 2 * pad_x, th + 2 * pad_y
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.text((pad_x - bb[0], pad_y - bb[1]), text, font=f, fill=fg, stroke_width=sw, stroke_fill=fg)
    out_w = max(8, int(round((W / S) * condense)))
    out_h = max(8, int(round(H / S)))
    return im.resize((out_w, out_h), Image.LANCZOS)


def draw_mampo_chin_banner():
    """Frontschuerzen-Hauptschriftzug: 'Halb und Halb  Mampo  Halb und Halb' schwarz auf Gelb."""
    im_side = draw_mampo_word('Halb und Halb', fg=MP_SCHWARZ_T, height=200, condense=0.62, stroke_frac=0.015)
    im_mid = draw_mampo_word('Mampo', fg=MP_SCHWARZ_T, height=355, condense=0.62, stroke_frac=0.020)
    gap = 38
    W = im_side.width * 2 + im_mid.width + gap * 2 + 60
    H = im_mid.height + 40
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    y_mid = (H - im_mid.height) // 2
    y_side = y_mid + im_mid.height - im_side.height - 24
    x = 30
    im.alpha_composite(im_side, (x, y_side))
    x += im_side.width + gap
    im.alpha_composite(im_mid, (x, y_mid))
    x += im_mid.width + gap
    im.alpha_composite(im_side, (x, y_side))
    return im


def draw_mampo_roof_rail():
    """Dachkanten-Schriftzug: 'Mampo Halb und Halb' in Goldgelb (wie Foto 1 & 2)."""
    im_m = draw_mampo_word('Mampo', fg=MP_GOLD_T, height=224, condense=0.66, stroke_frac=0.016)
    im_h = draw_mampo_word('Halb und Halb', fg=MP_GOLD_T, height=184, condense=0.64, stroke_frac=0.014)
    gap = 26
    W = im_m.width + im_h.width + gap + 48
    H = max(im_m.height, im_h.height) + 28
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ym = (H - im_m.height) // 2
    yh = ym + im_m.height - im_h.height - 10
    im.alpha_composite(im_m, (24, ym))
    im.alpha_composite(im_h, (24 + im_m.width + gap, yh))
    return im


def draw_mampo_elephant_roundel():
    """Rotes Kreis-Medaillon mit gestochen scharfer weisser stilisierter Elefanten-Silhouette (Foto 0 & 1)."""
    S = 2
    N = 512 * S
    im = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    pad = 16 * S
    d.ellipse([pad, pad, N - pad, N - pad], fill=MP_ROT_T)

    # Stilisierter schreitender weisser Elefant (Blickrichtung nach links, Ruessel hochgeschwungen, Stosszahn)
    # Koordinaten normiert auf 0..512, dann * S
    # Hauptkoerper + Kopf + hochgeschwungener Ruessel + 4 markante Beine + kurzer Schwanz
    body_pts = _catmull([
        # Rueckenlinie von Stirn ueber Kopf & hohen gewölbten Ruecken bis zum Hinterteil
        (178, 178), (206, 152), (250, 140), (305, 138), (360, 148), (402, 176), (420, 214),
        # Hinterteil & Schwanzansatz
        (422, 248), (412, 276),
    ], samples=8, closed=False)

    # Gesamtsilhouette als praezises geschlossenes Polygon (gestochen scharfe Bein- & Ruesselkontur)
    elephant = (
        list(body_pts)
        + [
            # Hinterbein rechts (aussen, leicht nach hinten schreitend)
            (416, 314), (422, 344), (378, 344), (370, 312), (364, 286),
            # Bauchlinie zwischen Hinter- und Vorderbeinen (mit zweitem Hinterbein leicht versetzt)
            (352, 288), (344, 344), (304, 344), (306, 290),
            # Bauch-Unterkante
            (282, 286), (254, 288),
            # Hinteres Vorderbein
            (256, 344), (218, 344), (214, 288),
            # Vorderes Vorderbein (leicht nach vorn schreitend)
            (202, 294), (190, 344), (148, 344), (160, 290), (166, 260),
            # Unterseite von Kinn & geschwungenem Ruessel (J-Kurve nach links-oben)
            (142, 276), (112, 292), (82, 286), (62, 262), (58, 232), (72, 212),
            (88, 214), (84, 238), (94, 256), (114, 258), (134, 240),
            # Stirn / Nasenruecken hoch zur Kopfkrone
            (152, 206), (164, 188),
        ]
    )
    d.polygon([(x * S, y * S) for (x, y) in elephant], fill=MP_WEISS_T)

    # Kleiner weisser Stosszahn unterhalb des Ruesselansatzes (wie Foto 0!)
    tusk = [(152, 252), (114, 264), (118, 274), (156, 264)]
    d.polygon([(x * S, y * S) for (x, y) in tusk], fill=MP_WEISS_T)

    # Kurzer stilisierter Schwanz hinten rechts
    tail = [(416, 214), (438, 242), (432, 252), (412, 230)]
    d.polygon([(x * S, y * S) for (x, y) in tail], fill=MP_WEISS_T)

    # Feine rote Ohren-Innenkontur (stilisierte Ohrmuschel + Auge fuer maximale Wiedererkennbarkeit)
    ear_cut = _catmull([
        (214, 176), (242, 184), (254, 214), (244, 248), (222, 256), (208, 242),
    ], samples=6, closed=False)
    for k in range(len(ear_cut) - 1):
        p0, p1 = ear_cut[k], ear_cut[k + 1]
        d.line([(p0[0] * S, p0[1] * S), (p1[0] * S, p1[1] * S)], fill=MP_ROT_T, width=5 * S)
    # Kleines rotes Auge
    d.ellipse([174 * S, 198 * S, 183 * S, 207 * S], fill=MP_ROT_T)

    return im.resize((512, 512), Image.LANCZOS)


def draw_maxspeed_turbo(fg=MP_WEISS_T, layout='stacked'):
    """'MAXSPEED turbo' fuer Haube (gestapelt) oder Heckdeckel (einzeilig, wie Foto 0 & 1)."""
    if layout == 'inline':
        im = Image.new('RGBA', (1960, 260), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        _draw_maxspeed_word(d, 30, 32, 1220, 196, fg=fg)
        f_t = _font('arialbi.ttf', 152)
        d.text((1605, 138), 'turbo', font=f_t, fill=fg, anchor='mm', stroke_width=4, stroke_fill=fg)
        return im
    im = Image.new('RGBA', (1360, 440), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    _draw_maxspeed_word(d, 40, 24, 1280, 210, fg=fg)
    f_t = _font('arialbi.ttf', 164)
    d.text((690, 330), 'turbo', font=f_t, fill=fg, anchor='mm', stroke_width=5, stroke_fill=fg)
    return im


def draw_turbo_blue_oval():
    """Sauberes koenigsblaues Oval mit weissem Doppelrand und kursivem 'TURBO' (kein Ford!)."""
    S = 2
    W, H = 560 * S, 250 * S
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.ellipse([12 * S, 12 * S, W - 12 * S, H - 12 * S], fill=MP_OVAL_BLAU_T, outline=MP_WEISS_T, width=10 * S)
    d.ellipse([28 * S, 28 * S, W - 28 * S, H - 28 * S], outline=MP_WEISS_T, width=4 * S)
    f = _font('georgiaz.ttf', 112 * S)
    d.text((W // 2, int(H * 0.50)), 'TURBO', font=f, fill=MP_WEISS_T, anchor='mm',
           stroke_width=2 * S, stroke_fill=MP_WEISS_T)
    return im.resize((560, 250), Image.LANCZOS)


def draw_mampo_sunstrip():
    """Rote Windschutzscheiben-Sonnenblende: 'MAXSPEED' + blaues Oval 'TURBO' + 'CAPRI' (Foto 2)."""
    im = Image.new('RGBA', (2048, 360), MP_ROT_T)
    d = ImageDraw.Draw(im)
    # Links: MAXSPEED weiss (sauberer Abstand zum Mittel-Oval)
    _draw_maxspeed_word(d, 38, 72, 795, 216, fg=MP_WEISS_T)
    # Mitte: blaues Oval TURBO
    oval = draw_turbo_blue_oval().resize((392, 180), Image.LANCZOS)
    im.alpha_composite(oval, (896, 90))
    # Rechts: fettes kursives CORSA weiss
    f_cap = _font('arialbi.ttf', 184)
    d.text((1668, 182), 'CORSA', font=f_cap, fill=MP_WEISS_T, anchor='mm',
           stroke_width=5, stroke_fill=MP_WEISS_T)
    return im


def draw_mampo_num52_door():
    """Fette schwarze Startnummer '52' fuer beide gelben Tuerkeile (Foto 1 & 2)."""
    return draw_text_logo('52', fg=MP_SCHWARZ_T, font_file='impact.ttf', size=440,
                          pad_x=36, pad_y=24, shear_x=-0.06)


def draw_mampo_num52_fender():
    """Markante weisse Startnummer '52' fuer rechten vorderen Kotfluegel oben (Foto 0)."""
    return draw_text_logo('52', fg=MP_WEISS_T, font_file='arialbd.ttf', size=410,
                          pad_x=34, pad_y=22, stroke=14)


def draw_mampo_hayer():
    """Weisse Schreibschrift 'H. Hayer' ueber dem gelben Tuerkeil (Foto 0 & 1)."""
    return draw_text_logo('H. Hayer', fg=MP_WEISS_T, font_file='segoescb.ttf', size=112,
                          pad_x=24, pad_y=16, stroke=2)


def draw_borch_electric(bg_col, fg_col, border_col):
    """'BORCH ELECTRIC' Sponsor-Box (gelb/schwarz vorn am Kinn, rot/weiss am hinteren Kotfluegel)."""
    W, H = 760, 270
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([8, 8, W - 8, H - 8], fill=bg_col, outline=border_col, width=14)
    f_main = _font('arialbd.ttf', 132)
    f_sub = _font('arialbd.ttf', 48)
    d.text((295, 108), 'BORCH', font=f_main, fill=fg_col, anchor='mm', stroke_width=4, stroke_fill=fg_col)
    d.text((295, 206), 'ELECTRIC', font=f_sub, fill=fg_col, anchor='mm', stroke_width=1, stroke_fill=fg_col)
    # Kleines stilisiertes Funken-/Blitz-Symbol rechts im Kasten (wie Foto 0/1/2)
    cx, cy = 635, 136
    d.ellipse([cx - 56, cy - 56, cx + 56, cy + 56], outline=fg_col, width=10)
    bolt = [(cx + 8, cy - 46), (cx - 26, cy + 6), (cx - 2, cy + 6),
            (cx - 12, cy + 48), (cx + 28, cy - 8), (cx + 2, cy - 8)]
    d.polygon(bolt, fill=fg_col)
    return im


def draw_girlang_box():
    """Rote Sponsor-Box 'Girlang' mit Pfeil-Schwinge (ueber BORCH am hinteren Kotfluegel, Foto 1 & 2)."""
    W, H = 760, 210
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([8, 8, W - 8, H - 8], fill=MP_ROT_T, outline=MP_WEISS_T, width=14)
    f = _font('arialbi.ttf', 120)
    d.text((295, 106), 'Girlang', font=f, fill=MP_WEISS_T, anchor='mm', stroke_width=3, stroke_fill=MP_WEISS_T)
    # Markante weisse Dynamik-Schwinge rechts
    d.polygon([(550, 152), (618, 44), (710, 44), (636, 152)], fill=MP_WEISS_T)
    d.polygon([(588, 132), (636, 62), (668, 62), (618, 132)], fill=MP_ROT_T)
    return im


def draw_balstein_rear_box():
    """Schwarze Sponsor-Box 'BALSTEIN SHOCK ABSORBERS' (unter BORCH am hinteren Kotfluegel, Foto 1 & 2)."""
    W, H = 760, 225
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([8, 8, W - 8, H - 8], fill=MP_SCHWARZ_T, outline=MP_WEISS_T, width=14)
    f1 = _font('impact.ttf', 112)
    f2 = _font('arialbd.ttf', 44)
    d.text((380, 86), 'BALSTEIN', font=f1, fill=MP_WEISS_T, anchor='mm')
    d.text((380, 174), 'SHOCK ABSORBERS', font=f2, fill=MP_WEISS_T, anchor='mm', stroke_width=1, stroke_fill=MP_WEISS_T)
    return im


def draw_balstein_front_mini():
    """Kleines blau-gelbes BALSTEIN-Front-Eck-Emblem neben dem Scheinwerfer (Foto 0)."""
    W, H = 420, 170
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([6, 6, 268, H - 6], fill=MP_BAL_BLAU_T, outline=MP_WEISS_T, width=8)
    d.rectangle([268, 6, W - 6, H - 6], fill=MP_GELB_T, outline=MP_WEISS_T, width=8)
    d.text((137, 86), 'BALSTEIN', font=_font('impact.ttf', 62), fill=MP_WEISS_T, anchor='mm')
    # Geometrisches Federbein-Symbol rechts auf Gelb
    d.ellipse([296, 36, 386, 134], outline=MP_SCHWARZ_T, width=10)
    d.line([(316, 114), (366, 56)], fill=MP_SCHWARZ_T, width=12)
    return im


def draw_mahler_badge():
    """Weisses 'MAHLER' mit kleinem Kolben-Symbol (unten am vorderen Kasten-Kotfluegel, Foto 0 & 1)."""
    W, H = 760, 190
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.text((310, 96), 'MAHLER', font=_font('impact.ttf', 132), fill=MP_WEISS_T, anchor='mm')
    # Kleines weisses Kolben-/Block-Emblem rechts
    d.rectangle([612, 36, 728, 154], outline=MP_WEISS_T, width=12)
    d.ellipse([644, 68, 696, 122], outline=MP_WEISS_T, width=10)
    return im


def draw_getrack():
    """Weisses 'GETRACK' fuer untere schwarze Heckschuerze (flankiert GOOD ROAD, Foto 1)."""
    return draw_text_logo('GETRACK', fg=MP_WEISS_T, font_file='arialbd.ttf', size=144,
                          pad_x=22, pad_y=14, stroke=4)


def draw_sunburst_badge():
    """Rot-gelbes geometrisches Sonnenstrahlen-Emblem fuer untere schwarze Heck-Ecke (KEINE Shell-Muschel!)."""
    S = 2
    N = 512 * S
    im = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    cx, cy = N * 0.5, N * 0.5
    # Achteckiger roter Aussen-Schild mit scharfem weissen Rand
    oct_pts = []
    for k in range(8):
        ang = math.radians(k * 45.0 + 22.5)
        oct_pts.append((cx + math.cos(ang) * 236 * S, cy + math.sin(ang) * 236 * S))
    d.polygon(oct_pts, fill=MP_ROT_T)
    d.line(oct_pts + [oct_pts[0]], fill=MP_WEISS_T, width=14 * S, joint='curve')
    # 12 scharfe geometrische goldgelbe Sonnenstrahlen (Stern-Kompass, rein geometrisch!)
    star_pts = []
    for k in range(24):
        ang = math.radians(k * 15.0 - 90.0)
        rad = (206 if k % 2 == 0 else 92) * S
        star_pts.append((cx + math.cos(ang) * rad, cy + math.sin(ang) * rad))
    d.polygon(star_pts, fill=MP_GELB_T)
    # Kraeftiger innerer roter Kernring + gelbes Zentrum
    d.ellipse([cx - 72 * S, cy - 72 * S, cx + 72 * S, cy + 72 * S], fill=MP_ROT_T)
    d.ellipse([cx - 38 * S, cy - 38 * S, cx + 38 * S, cy + 38 * S], fill=MP_GELB_T)
    return im.resize((512, 512), Image.LANCZOS)


# ---- Basis-Farbfunktionen ------------------------------------------------------------------

def zonen_mampe(pos, nrm, pid):
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    nx, ny, nz = nrm[:, 0], nrm[:, 1], nrm[:, 2]
    ax = np.abs(x)
    T = {'x': x, 'y': y, 'z': z, 'ax': ax, 'nx': nx, 'ny': ny, 'nz': nz}
    T['fluegel'] = pid == PID['Object_35_PAINT']
    T['endplatte'] = T['fluegel'] & (np.abs(nx) > 0.42) & (ax > 0.64)
    T['fluegel_blatt'] = T['fluegel'] & ~T['endplatte']
    T['front_dam'] = pid == PID['Object_30_PAINT']
    T['haube'] = ~T['fluegel'] & ~T['front_dam'] & (z > 0.70) & (ax < 0.68) & (ny > 0.20)
    T['dach'] = ~T['fluegel'] & (y > 0.76) & (z > -1.40) & (z < 0.55) & (ax < 0.68)
    T['heck_deck'] = ~T['fluegel'] & (z < -1.05) & (z > -2.05) & (y > 0.70) & (ax < 0.72)
    T['unten'] = (y < 0.052) | (T['front_dam'] & (y < 0.070) & (z > 2.34))
    return T


def carbon_und_ao(c, y, unten):
    c[unten] = CARBON
    sh = np.where(y < 0.14, 0.84 + 0.16 * np.clip((y - 0.03) / 0.11, 0.0, 1.0), 1.0)
    return np.clip(c * sh[:, None], 0.0, 255.0)


def seiten_kurve(z):
    aufstieg = np.clip((-0.36 - z) / 1.86, 0.0, 1.0)
    return 0.245 + 0.48 * (aufstieg ** 1.32)


def _in_poly_2d(u, v, poly):
    """Vektorisierter Punkt-im-Polygon-Test (Ray-Casting) fuer scharfe 2D-Lackiermasken."""
    inside = np.zeros(len(u), dtype=bool)
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        cond = (y1 > v) != (y2 > v)
        if not cond.any():
            continue
        x_int = x1 + (v[cond] - y1) * (x2 - x1) / ((y2 - y1) + 1e-12)
        inside[cond] ^= (u[cond] < x_int)
    return inside


def farbe_mampe(pos, nrm, pid):
    """1978/79 #52 Mampo 'Halb und Halb' / MAXSPEED turbo Lackierung (2048px, 100% markenfrei)."""
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    nx, ny, nz = nrm[:, 0], nrm[:, 1], nrm[:, 2]
    ax = np.abs(x)
    c = np.empty((len(x), 3), np.float32)
    c[:] = MP_SCHWARZ

    p_body = pid == PID['Object_17_PAINT']
    p_hood = pid == PID['Object_22_PAINT']
    p_deck = pid == PID['Object_26_PAINT']
    p_chin = pid == PID['Object_30_PAINT']
    p_wing = pid == PID['Object_35_PAINT']
    p_door_L = pid == PID['Object_42_PAINT']
    p_door_R = pid == PID['Object_49_PAINT']
    p_ff_L = pid == PID['Object_57_PAINT']
    p_ff_R = pid == PID['Object_60_PAINT']
    p_rf_L = pid == PID['Object_62_PAINT']
    p_rf_R = pid == PID['Object_65_PAINT']

    wing_airfoil = p_wing & (y > 0.87) & (ax < 0.715)
    wing_deck = p_wing & (y > 0.72) & (y <= 0.87) & (ax < 0.715)
    wing_ep_L = p_wing & (x >= 0.715) & (y > 0.52)
    wing_ep_R = p_wing & (x <= -0.715) & (y > 0.52)
    rear_fascia = p_wing & (y <= 0.735) & (ax < 0.745) & (nz < -0.40)

    # Sonnenblende sauber begrenzt bis unter die Dach-Dichtung (kein roter Rand am vorderen Dach!)
    sunstrip = p_body & (y > 0.925) & (y < 1.088) & (z > 0.128) & (z < 0.305) & (nz > 0.45) & (ax < 0.62)

    # 1. FRONTHAUBE & VORDERE KOTFLUEGEL OBEN: Gelbe Blitz-/Sternstrahlen + Rote Front-Eckkeile (Foto 0 & 2)
    #    y > 0.36 schliesst die kleine horizontale Kante unter den Scheinwerfern sauber aus!
    top_front = (p_hood | ((p_ff_L | p_ff_R) & (ny > 0.38))) & (z > 0.74) & (y > 0.36)
    # 1a) Haupt-Sternstrahlen (symmetrisch in ax = |x| und z):
    #     Grosser gelber Haupt-Stern ueber Haube & Kotfluegel-Louver, geschnitten durch 2 nadelspitze schwarze Keile!
    star_body = _in_poly_2d(ax, z, [
        (0.27, 0.85), (0.88, 1.32), (0.98, 1.84), (0.82, 1.94),
        (0.06, 2.11), (0.28, 1.87), (0.34, 1.72), (0.35, 1.48),
    ])
    #     Nadelspitzer schwarzer Keil 1 (mittlere Kotfluegel-Louver -> spitz nach innen)
    cut_1 = _in_poly_2d(ax, z, [
        (0.98, 1.39), (0.98, 1.47), (0.58, 1.48),
    ])
    #     Nadelspitzer schwarzer Keil 2 (vordere Kotfluegel-Louver -> spitz bis zum Kuehlerauslass, Foto 0!)
    cut_2 = _in_poly_2d(ax, z, [
        (0.98, 1.60), (0.98, 1.68), (0.36, 1.66),
    ])
    c[top_front & star_body & ~cut_1 & ~cut_2] = MP_GELB

    # 1b) Rote Front-Eckkeile direkt ueber den Scheinwerfern (rasiermesserscharf spitz zulaufend, Foto 0 & 2!)
    red_corner_top = _in_poly_2d(ax, z, [
        (0.98, 1.80), (0.98, 2.18), (0.18, 2.16), (0.56, 2.00), (0.85, 1.84),
    ])
    c[top_front & red_corner_top] = MP_ROT
    #     Rote Nasen-Braue greift nur ganz oben ueber der Scheinwerfer-Oberkante um die Kante
    red_brow = (p_ff_L | p_ff_R) & (z > 1.88) & (y > 0.460 - 0.17 * (z - 1.88)) & (y > 0.405) & (ax > 0.63)
    c[red_brow] = MP_ROT

    # 1c) Tiefer schwarzer Kuehlerauslass-Schacht in der Haubenmitte + 7 schwarze Kotfluegel-Entlueftungen
    hood_surf_y = 0.666 - 0.19 * (z - 1.17)
    hood_vent = p_hood & (ax < 0.34) & (z > 1.46) & (z < 1.85) & (y < (hood_surf_y - 0.014))
    c[hood_vent] = MP_SCHWARZ
    #     Schwarze Rahmenkante um die Hauben-Lamellen (Foto 0: komplett schwarze Louver-Box)
    hood_vent_box = p_hood & (ax < 0.34) & (z > 1.48) & (z < 1.83)
    c[hood_vent_box] = MP_SCHWARZ
    ff_top_v = (p_ff_L | p_ff_R) & (ny > 0.55) & (ax > 0.71) & (ax < 0.90) & (z > 1.22) & (z < 1.72)
    louver_slit = np.mod((z + 0.08 * ax) - 1.23, 0.072) < 0.020
    c[ff_top_v & louver_slit] = MP_SCHWARZ

    # 2. FRONTSCHUERZE / AIR-DAM (Object_30_PAINT): Knallgelbe Schuerze + leuchtend rote Splitter-Lippe (Foto 0 & 2)
    c[p_chin] = MP_GELB
    #    Duenne schwarze Trennlinie zwischen gelber Schuerze und roter Lippe
    c[p_chin & (y >= 0.064) & (y < 0.071)] = MP_SCHWARZ
    #    Leuchtend rote untere Frontsplitter-Lippe ringsherum
    c[p_chin & (y < 0.064)] = MP_ROT
    #    Tiefdunkle Unterseite ganz unten (nicht sichtbar von vorn, kein grauer Rand)
    c[p_chin & (y < 0.012)] = MP_SCHWARZ
    #    Schmaler schwarzer Abschluss ganz oben unter dem Kuehlergrill
    c[p_chin & (y > 0.194) & (z > 2.02)] = MP_SCHWARZ

    # 3. SEITENPROFIL: SCHWUNGVOLLER GELBER TUER-/KOTFLUEGELKEIL + ROTER UNTERER TUERKEIL (Foto 0, 1 & 2)
    #    Vordere Kasten-Kotfluegel hinter dem Vorderrad (z=[0.42, 1.00]):
    #    Gelbes Diagonalband steigt von vorn-unten (z=0.98) nach hinten-oben (z=0.42) nahtlos in die Tuer!
    ff_side = (p_ff_L | p_ff_R) & (np.abs(nx) > 0.45) & (z < 1.02) & (z > 0.40)
    t_ff = np.clip((0.98 - z) / (0.98 - 0.42), 0.0, 1.0)
    ff_y_lo = 0.08 + 0.10 * t_ff     # 0.08 vorn am Rad -> 0.18 hinten an der Tuerkante
    ff_y_hi = 0.29 + 0.13 * t_ff     # 0.29 vorn am Rad -> 0.42 hinten an der Tuerkante
    c[ff_side & (y >= ff_y_lo) & (y <= ff_y_hi)] = MP_GELB
    #    Schwarzer Sockel ganz unten (fuer weisses 'MAHLER')
    c[ff_side & (y < 0.135) & (z > 0.46) & (z < 0.94)] = MP_SCHWARZ

    #    Tueren links & rechts (z=[-0.59, 0.67]):
    doors = (p_door_L | p_door_R)
    t_dr = np.clip((0.44 - z) / (0.44 - (-0.58)), 0.0, 1.0)
    dr_y_lo = 0.175 + 0.065 * t_dr   # 0.175 vorn -> 0.240 hinten
    dr_y_hi = 0.420 + 0.160 * t_dr   # 0.420 vorn -> 0.580 hinten
    door_wedge = doors & (y >= dr_y_lo) & (y <= dr_y_hi)
    #    Diagonaler Schnitt im hinteren-unteren Tuerbereich fuer den roten Dreieckskeil (Foto 1 & 2!)
    #    Schwarzer Trennstrich laeuft von (z=-0.56, y=0.52) schraeg nach vorn-unten (z=-0.16, y=0.18)
    s_red_cut = (y - 0.18) - 0.85 * (-0.16 - z)
    c[door_wedge & (s_red_cut >= 0.022)] = MP_GELB
    c[door_wedge & (s_red_cut <= -0.022)] = MP_ROT
    #    Spitzer gelber Oberrand-Streifen ueber dem roten Tuerkeil (fließt in den hinteren Kotfluegel)
    c[doors & (z < -0.15) & (y >= dr_y_hi - 0.045) & (y <= dr_y_hi)] = MP_GELB

    # 4. HINTERE KOTFLUEGEL / HAUNCHES (Object_62_PAINT & Object_65_PAINT) + HECKDECKEL (Foto 1 & 2)
    rf_all = p_rf_L | p_rf_R
    #    Geschwungene Oberkante des roten Heck-Schwungs:
    #    Startet an der Tuerkante (z=-0.56, y=0.54), schwingt ueber das Hinterrad hoch bis z=-1.75 (y=0.80)
    t_rf = np.clip((-0.56 - z) / (1.85 - 0.56), 0.0, 1.0)
    rf_red_top = 0.535 + 0.305 * (t_rf ** 0.78)
    #    Diagonale schwarze Hinterecke hinter dem Hinterrad (Foto 1 & 2):
    #    Schneidet von (z=-1.70, y=0.12) schraeg nach hinten-oben (z=-2.18, y=0.63)
    rf_blk_cut = 0.12 + 0.51 * np.clip((-1.70 - z) / (2.18 - 1.70), 0.0, 1.0)
    rf_is_red = rf_all & (y <= rf_red_top) & (y >= rf_blk_cut) & (y >= 0.145)
    c[rf_is_red] = MP_ROT
    #    Saubere schraege Trennung zwischen schwarzer C-Saeule (fuer blaues TURBO-Oval) und rotem Heckdeck!
    c_pillar_line = -1.56 - 0.50 * np.clip(y - 0.74, 0.0, 0.40)
    rf_rear_top = rf_all & (z < c_pillar_line) & (y > 0.72) & (ny > 0.20)
    c[rf_rear_top] = MP_ROT
    #    Rasiermesserscharfer spitz zulaufender gelber Speer entlang der rot/schwarzen Kante vor/ueber dem Hinterrad!
    t_sp = np.clip((-0.56 - z) / (1.42 - 0.56), 0.0, 1.0)
    sp_thick = 0.044 * ((1.0 - t_sp) ** 1.35)
    rf_yellow_spear = rf_all & (z <= -0.56) & (z >= -1.42) & (y >= rf_red_top) & (y <= rf_red_top + sp_thick) & (ax > 0.88)
    c[rf_yellow_spear] = MP_GELB
    #    Vertiefte Lueftungsschlitze oben auf der hinteren Schulter sauber tiefschwarz halten (Foto 1)
    rf_louver_pocket = rf_all & (ax < 0.90) & (z > -1.48) & (z < -0.95) & (y > 0.66) & (y < 0.80)
    c[rf_louver_pocket] = MP_SCHWARZ
    #    Vorderer unterer Kasten vor dem Hinterrad: sauberer schwarzer Schweller unter BALSTEIN (y < 0.148)
    c[rf_all & (y < 0.148)] = MP_SCHWARZ
    #    Hintere vertikale Lueftungswand der Kotfluegel: Tiefschwarz (wie Foto 1)
    rf_back = rf_all & (nz < -0.58) & (z < -2.12)
    c[rf_back] = MP_SCHWARZ

    #    Heckdeckel (Object_26_PAINT) hinter der Heckscheibe: hinterer Teil ROT (wie Foto 1!)
    c[p_deck & (z < -1.56)] = MP_ROT
    #    Deck direkt unter dem Heckfluegel (wing_deck): ROT vorn, gelbe Abschlusskante hinten (Foto 1!)
    c[wing_deck] = MP_ROT
    c[wing_deck & (z < -2.33)] = MP_GELB

    # 5. HECKFLUEGEL, ENDPLATTEN & HECKBLENDE (Object_35_PAINT, Foto 1 & 2)
    #    5a) Fluegelblatt: Tiefschwarz mit gelb-roten Innen-/Kantenstreifen
    c[wing_airfoil] = MP_SCHWARZ
    c[wing_airfoil & (ny > 0.30) & (z > -2.31)] = MP_GELB
    c[wing_airfoil & (ny > 0.30) & (z <= -2.31) & (z > -2.35)] = MP_ROT
    c[wing_airfoil & (ny < -0.30) & (z > -2.34)] = MP_GELB
    #    5b) Endplatten aussen & innen: oben SCHWARZ (fuer weisses 'Swell'), darunter scharfer GELBER
    #        und ROTER Dreieckskeil, Fuss unten SCHWARZ (Foto 1 & 2!)
    for ep_m in (wing_ep_L, wing_ep_R):
        c[ep_m] = MP_SCHWARZ
        ep_y_band = _in_poly_2d(z, y, [
            (-2.02, 0.858), (-2.58, 0.858), (-2.44, 0.778), (-1.96, 0.782),
        ])
        ep_r_band = _in_poly_2d(z, y, [
            (-1.96, 0.782), (-2.44, 0.778), (-2.30, 0.678), (-1.90, 0.702),
        ])
        c[ep_m & ep_y_band] = MP_GELB
        c[ep_m & ep_r_band] = MP_ROT
    #    5c) Heckblende zwischen/ueber/unter den Ruecklichtern (rear_fascia, Foto 1!)
    c[rear_fascia] = MP_SCHWARZ
    #        Gelbe schmale Oberkante unter dem Fluegel-Deck (y >= 0.648, sauber ueber 'MAXSPEED turbo')
    c[rear_fascia & (y >= 0.648) & (y <= 0.735)] = MP_GELB
    #        Rotes Querband direkt unter den Ruecklichtern (y=[0.402, 0.430], wie Foto 1!)
    c[rear_fascia & (y >= 0.402) & (y <= 0.430)] = MP_ROT
    #        Unterste schwarze Schuerze (y < 0.402) fuer 'GETRACK  GOOD ROAD  GETRACK' bleibt schwarz!

    # 6. ROTE WINDSCHUTZSCHEIBEN-SONNENBLENDE
    c[sunstrip] = MP_ROT

    # ---- 3D-Orthogonalprojektion aller Mampo-#52-Decals (Anti-Spiegelung per Assert) ----
    L_N, L_R, L_D = (1.0, 0.0, 0.0), (0.0, 0.0, -1.0), (0.0, -1.0, 0.0)
    R_N, R_R, R_D = (-1.0, 0.0, 0.0), (0.0, 0.0, 1.0), (0.0, -1.0, 0.0)
    TOP_N, TOP_R, TOP_D = (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0)
    REAR_N, REAR_R, REAR_D = (0.0, 0.0, -1.0), (-1.0, 0.0, 0.0), (0.0, -1.0, 0.0)

    # Decals einmalig supersampled rendern
    im_sunstrip = draw_mampo_sunstrip()
    im_elephant = draw_mampo_elephant_roundel()
    im_ms_hood = draw_maxspeed_turbo(MP_WEISS_T, layout='stacked')
    im_ms_rear = draw_maxspeed_turbo(MP_WEISS_T, layout='inline')
    im_chin_banner = draw_mampo_chin_banner()
    im_gr_white_out = draw_goodyear(MP_WEISS_T, outline=MP_SCHWARZ_T, outline_w=10)
    im_gr_white = draw_goodyear(MP_WEISS_T)
    im_mampo_side = draw_mampo_word('Mampo', fg=MP_GOLD_T, height=340, condense=0.62, stroke_frac=0.015)
    im_mampo_wing = draw_mampo_word('Mampo', fg=MP_GOLD_T, height=320, condense=0.66, stroke_frac=0.015)
    im_roof_rail = draw_mampo_roof_rail()
    im_52_door = draw_mampo_num52_door()
    im_52_fender = draw_mampo_num52_fender()
    im_hayer = draw_mampo_hayer()
    im_swell_w = draw_shell(MP_WEISS_T)
    im_borch_yel = draw_borch_electric(MP_GELB_T, MP_SCHWARZ_T, MP_SCHWARZ_T)
    im_borch_red = draw_borch_electric(MP_ROT_T, MP_WEISS_T, MP_WEISS_T)
    im_girlang = draw_girlang_box()
    im_bal_rear = draw_balstein_rear_box()
    im_bal_front = draw_balstein_front_mini()
    im_mahler = draw_mahler_badge()
    im_getrack = draw_getrack()
    im_sunburst = draw_sunburst_badge()
    im_turbo_oval = draw_turbo_blue_oval()

    # A. Rote Sonnenblende: 'MAXSPEED' + blaues Oval 'TURBO' + 'CAPRI'
    ss_n = _norm3((0.0, 0.80, 0.60))
    ss_d = _norm3((0.0, -0.60, 0.80))
    proj_decal(
        c, pos, nrm, im_sunstrip,
        origin=(0.0, 1.004, 0.221), right_3d=(1.0, 0.0, 0.0), down_3d=ss_d,
        width_m=1.02, height_m=0.145, n_dir=ss_n, n_min=0.35, mask=sunstrip,
    )

    # B. Fronthaube & rechter Kotfluegel oben (Foto 0):
    #    Rotes Elefanten-Medaillon hinten mittig + weisses 'MAXSPEED turbo' vorn + weisses '52' auf -X Kotfluegel
    hood_n = _norm3((0.0, 0.98, 0.19))
    hood_d = _norm3((0.0, -0.19, 0.98))
    proj_decal(
        c, pos, nrm, im_elephant,
        origin=(0.0, 0.655, 1.11), right_3d=(1.0, 0.0, 0.0), down_3d=hood_d,
        width_m=0.46, height_m=0.46, n_dir=hood_n, n_min=0.45, mask=p_hood,
    )
    proj_decal(
        c, pos, nrm, im_ms_hood,
        origin=(0.0, 0.505, 1.94), right_3d=(1.0, 0.0, 0.0), down_3d=hood_d,
        width_m=0.44, height_m=0.145, n_dir=hood_n, n_min=0.40, mask=p_hood,
    )
    # Weisses '52' auf der schwarzen Oberseite des rechten (-X) Frontkotfluegels (Foto 0!)
    proj_decal(
        c, pos, nrm, im_52_fender,
        origin=(-0.815, 0.635, 0.98), right_3d=(1.0, 0.0, 0.0), down_3d=hood_d,
        width_m=0.25, height_m=0.21, n_dir=hood_n, n_min=0.45, mask=p_ff_R, rot_deg=-4.0,
    )

    # C. Gelbe Frontschuerze (Object_30_PAINT): GOOD ROAD oben mittig, 'Halb und Halb Mampo Halb und Halb',
    #    und gelb-schwarzes 'BORCH ELECTRIC' an beiden vorderen Seitenecken (Foto 0 & 2)
    chin_n = _norm3((0.0, 0.68, 0.73))
    chin_d = _norm3((0.0, -0.73, 0.68))
    chin_yellow = p_chin & (y > 0.070) & (z > 2.02)
    proj_decal(
        c, pos, nrm, im_gr_white_out,
        origin=(0.0, 0.168, 2.225), right_3d=(1.0, 0.0, 0.0), down_3d=chin_d,
        width_m=0.36, height_m=0.068, n_dir=chin_n, n_min=0.25, mask=chin_yellow,
    )
    proj_decal(
        c, pos, nrm, im_chin_banner,
        origin=(0.0, 0.114, 2.285), right_3d=(1.0, 0.0, 0.0), down_3d=chin_d,
        width_m=1.44, height_m=0.120, n_dir=chin_n, n_min=0.25, mask=chin_yellow,
    )
    for sx, nn, rr, dd in [(1.0, L_N, L_R, L_D), (-1.0, R_N, R_R, R_D)]:
        proj_decal(
            c, pos, nrm, im_borch_yel,
            origin=(sx * 0.94, 0.130, 1.91), right_3d=rr, down_3d=dd,
            width_m=0.25, height_m=0.088, n_dir=nn, n_min=0.45, mask=p_chin & (y > 0.070),
        )

    # D. Schwarze Frontkotfluegel-Vorderecken (beidseitig): weisses 'Swell' + blau-gelbes 'BALSTEIN' (Foto 0)
    for sx, mask_f, nn, rr, dd in [
        (1.0, p_ff_L, L_N, L_R, L_D),
        (-1.0, p_ff_R, R_N, R_R, R_D),
    ]:
        proj_decal(
            c, pos, nrm, im_swell_w,
            origin=(sx * 0.91, 0.292, 1.84), right_3d=rr, down_3d=dd,
            width_m=0.30, height_m=0.100, n_dir=nn, n_min=0.45, mask=mask_f,
        )
        proj_decal(
            c, pos, nrm, im_bal_front,
            origin=(sx * 0.895, 0.232, 2.04), right_3d=rr, down_3d=dd,
            width_m=0.108, height_m=0.043, n_dir=nn, n_min=0.45, mask=mask_f,
        )

    # E. Vordere Kasten-Kotfluegel hinter Vorderrad (beidseitig): goldgelbes 'Mampo' oben + weisses 'MAHLER' unten
    for sx, mask_f, nn, rr, dd in [
        (1.0, p_ff_L, L_N, L_R, L_D),
        (-1.0, p_ff_R, R_N, R_R, R_D),
    ]:
        proj_decal(
            c, pos, nrm, im_mampo_side,
            origin=(sx * 0.97, 0.495, 0.72), right_3d=rr, down_3d=dd,
            width_m=0.45, height_m=0.185, n_dir=nn, n_min=0.45, mask=mask_f,
        )
        proj_decal(
            c, pos, nrm, im_mahler,
            origin=(sx * 0.97, 0.088, 0.72), right_3d=rr, down_3d=dd,
            width_m=0.25, height_m=0.064, n_dir=nn, n_min=0.45, mask=mask_f,
        )

    # F. Tueren (beidseitig): fettes schwarzes '52' auf gelbem Keil + weisses 'H. Hayer' darueber (Foto 1 & 2)
    for sx, mask_d, nn, rr, dd in [
        (1.0, p_door_L, L_N, L_R, L_D),
        (-1.0, p_door_R, R_N, R_R, R_D),
    ]:
        proj_decal(
            c, pos, nrm, im_52_door,
            origin=(sx * 0.86, 0.365, -0.02), right_3d=rr, down_3d=dd,
            width_m=0.28, height_m=0.25, n_dir=nn, n_min=0.45, mask=mask_d,
        )
        proj_decal(
            c, pos, nrm, im_hayer,
            origin=(sx * 0.85, 0.605, 0.14), right_3d=rr, down_3d=dd,
            width_m=0.22, height_m=0.058, n_dir=nn, n_min=0.40, mask=mask_d,
        )

    # G. Hintere Kotfluegel (beidseitig):
    #    - Vor Hinterrad: Girlang (rot) / BORCH ELECTRIC (rot) / BALSTEIN SHOCK ABSORBERS (schwarz, buendig unten!)
    #    - Ueber Hinterrad auf Rot: weisses 'GOOD ROAD'
    #    - Untere schwarze Hinterecke: rot-gelbes geometrisches Sonnenstrahlen-Emblem (KEINE Muschel!)
    for sx, mask_r, nn, rr, dd in [
        (1.0, p_rf_L, L_N, L_R, L_D),
        (-1.0, p_rf_R, R_N, R_R, R_D),
    ]:
        proj_decal(
            c, pos, nrm, im_girlang,
            origin=(sx * 1.02, 0.382, -0.78), right_3d=rr, down_3d=dd,
            width_m=0.255, height_m=0.070, n_dir=nn, n_min=0.45, mask=mask_r,
        )
        proj_decal(
            c, pos, nrm, im_borch_red,
            origin=(sx * 1.02, 0.285, -0.78), right_3d=rr, down_3d=dd,
            width_m=0.255, height_m=0.090, n_dir=nn, n_min=0.45, mask=mask_r,
        )
        proj_decal(
            c, pos, nrm, im_bal_rear,
            origin=(sx * 1.02, 0.185, -0.78), right_3d=rr, down_3d=dd,
            width_m=0.255, height_m=0.076, n_dir=nn, n_min=0.45, mask=mask_r,
        )
        proj_decal(
            c, pos, nrm, im_gr_white,
            origin=(sx * 1.01, 0.680, -1.36), right_3d=rr, down_3d=dd,
            width_m=0.39, height_m=0.076, n_dir=_norm3((sx * 0.90, 0.44, 0.0)), n_min=0.35, mask=mask_r,
        )
        proj_decal(
            c, pos, nrm, im_sunburst,
            origin=(sx * 0.97, 0.285, -2.01), right_3d=rr, down_3d=dd,
            width_m=0.205, height_m=0.205, n_dir=nn, n_min=0.45, mask=mask_r,
        )

    # H. C-Saeulen (hinter hinterem Seitenfenster rein auf Object_62/65_PAINT): blaues Oval 'TURBO' (Foto 1)
    cp_L = p_rf_L & (y > 0.78) & (z < -1.24) & (z > -1.56)
    cp_R = p_rf_R & (y > 0.78) & (z < -1.24) & (z > -1.56)
    proj_decal(
        c, pos, nrm, im_turbo_oval,
        origin=(0.71, 0.878, -1.42), right_3d=L_R, down_3d=L_D,
        width_m=0.142, height_m=0.062, n_dir=_norm3((0.76, 0.65, 0.0)), n_min=0.35, mask=cp_L,
    )
    proj_decal(
        c, pos, nrm, im_turbo_oval,
        origin=(-0.71, 0.878, -1.42), right_3d=R_R, down_3d=R_D,
        width_m=0.142, height_m=0.062, n_dir=_norm3((-0.76, 0.65, 0.0)), n_min=0.35, mask=cp_R,
    )

    # I. Dach (Object_17_PAINT): Rotes Elefanten-Medaillon mittig + 'Mampo Halb und Halb' an beiden Dachkanten!
    roof_mask = p_body & (y > 1.03) & (z > -1.16) & (z < 0.14) & ~sunstrip
    proj_decal(
        c, pos, nrm, im_elephant,
        origin=(0.0, 1.145, -0.46), right_3d=TOP_R, down_3d=TOP_D,
        width_m=0.44, height_m=0.44, n_dir=TOP_N, n_min=0.60, mask=roof_mask,
    )
    # Linke Dachkante (+X): lesbar von links (right=-Z, down=+X -> cross(down,right)=+Y!)
    proj_decal(
        c, pos, nrm, im_roof_rail,
        origin=(0.455, 1.125, -0.46), right_3d=(0.0, 0.0, -1.0), down_3d=(1.0, 0.0, 0.0),
        width_m=0.92, height_m=0.105, n_dir=_norm3((0.35, 0.94, 0.0)), n_min=0.40, mask=roof_mask,
    )
    # Rechte Dachkante (-X): lesbar von rechts (right=+Z, down=-X -> cross(down,right)=+Y!)
    proj_decal(
        c, pos, nrm, im_roof_rail,
        origin=(-0.455, 1.125, -0.46), right_3d=(0.0, 0.0, 1.0), down_3d=(-1.0, 0.0, 0.0),
        width_m=0.92, height_m=0.105, n_dir=_norm3((-0.35, 0.94, 0.0)), n_min=0.40, mask=roof_mask,
    )

    # J. Heckfluegel-Blatt oben + Endplatten aussen (weisses 'Swell', Foto 1 & 2)
    wb_mask = wing_airfoil & (ny > 0.30)
    proj_decal(
        c, pos, nrm, im_mampo_wing,
        origin=(0.0, 1.03, -2.49), right_3d=TOP_R, down_3d=TOP_D,
        width_m=0.84, height_m=0.185, n_dir=TOP_N, n_min=0.30, mask=wb_mask,
    )
    proj_decal(
        c, pos, nrm, im_swell_w,
        origin=(0.735, 1.015, -2.47), right_3d=L_R, down_3d=L_D,
        width_m=0.35, height_m=0.118, n_dir=L_N, n_min=0.45, mask=wing_ep_L, rot_deg=-10.0,
    )
    proj_decal(
        c, pos, nrm, im_swell_w,
        origin=(-0.735, 1.015, -2.47), right_3d=R_R, down_3d=R_D,
        width_m=0.35, height_m=0.118, n_dir=R_N, n_min=0.45, mask=wing_ep_R, rot_deg=10.0,
    )

    # K. Heckblende (rear_fascia, Foto 1):
    #    - Oben auf flacher Vertikalflaeche Y=[0.602,0.642]: weisses 'MAXSPEED turbo' (null Clipping!)
    #    - Mitte zwischen Ruecklichtern (y~0.495): goldgelbes Serif-'Mampo'
    #    - Unten unter rotem Querband (y~0.384): 'GETRACK  GOOD ROAD  GETRACK'
    proj_decal(
        c, pos, nrm, im_ms_rear,
        origin=(0.0, 0.622, -2.207), right_3d=REAR_R, down_3d=REAR_D,
        width_m=0.72, height_m=0.036, n_dir=REAR_N, n_min=0.75, mask=rear_fascia & (y >= 0.600) & (y <= 0.645),
    )
    proj_decal(
        c, pos, nrm, im_mampo_side,
        origin=(0.0, 0.495, -2.145), right_3d=REAR_R, down_3d=REAR_D,
        width_m=0.42, height_m=0.118, n_dir=REAR_N, n_min=0.50, mask=rear_fascia & (y >= 0.432) & (y <= 0.560),
    )
    lower_val = rear_fascia & (y >= 0.355) & (y <= 0.402)
    proj_decal(
        c, pos, nrm, im_gr_white,
        origin=(0.0, 0.384, -2.17), right_3d=REAR_R, down_3d=REAR_D,
        width_m=0.33, height_m=0.034, n_dir=REAR_N, n_min=0.45, mask=lower_val,
    )
    proj_decal(
        c, pos, nrm, im_getrack,
        origin=(0.43, 0.384, -2.17), right_3d=REAR_R, down_3d=REAR_D,
        width_m=0.21, height_m=0.034, n_dir=REAR_N, n_min=0.45, mask=lower_val,
    )
    proj_decal(
        c, pos, nrm, im_getrack,
        origin=(-0.43, 0.384, -2.17), right_3d=REAR_R, down_3d=REAR_D,
        width_m=0.21, height_m=0.034, n_dir=REAR_N, n_min=0.45, mask=lower_val,
    )

    unten = (y < 0.012) & ~p_chin
    return carbon_und_ao(c, y, unten)


def farbe_dw(pos, nrm, pid):
    """Authentische 1981 Klaus Niedzwiedz #3 D&W Zakspeed Ford Capri Gr. 5 Lackierung."""
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    nx, ny, nz = nrm[:, 0], nrm[:, 1], nrm[:, 2]
    ax = np.abs(x)
    c = np.empty((len(x), 3), np.float32)
    c[:] = DW_BLAU

    p_body = pid == PID['Object_17_PAINT']
    p_hood = pid == PID['Object_22_PAINT']
    p_deck = pid == PID['Object_26_PAINT']
    p_chin = pid == PID['Object_30_PAINT']
    p_wing = pid == PID['Object_35_PAINT']
    p_door_L = pid == PID['Object_42_PAINT']
    p_door_R = pid == PID['Object_49_PAINT']
    p_ff_L = pid == PID['Object_57_PAINT']
    p_ff_R = pid == PID['Object_60_PAINT']
    p_rf_L = pid == PID['Object_62_PAINT']
    p_rf_R = pid == PID['Object_65_PAINT']

    # Masken fuer Object_35_PAINT (Fluegelblatt vs. Deck unter Fluegel vs. Endplatten vs. Heckblende)
    wing_airfoil = p_wing & (y > 0.87) & (ax < 0.715)
    wing_deck = p_wing & (y > 0.73) & (y <= 0.87) & (ax < 0.715)
    wing_ep_L = p_wing & (x >= 0.715) & (y > 0.54)
    wing_ep_R = p_wing & (x <= -0.715) & (y > 0.54)
    rear_fascia = p_wing & (y <= 0.735) & (ax < 0.745) & (nz < -0.40)

    # Maske fuer Windschutzscheiben-Sonnenblende ("D&W ZAKSPEED") auf Object_17_PAINT
    # Beginn sauber ab Scheiben-Oberkante (z > 0.105, nz > 0.42), damit Dachstreifen bis zur Dichtung laufen
    sunstrip = p_body & (y > 0.925) & (y < 1.112) & (z > 0.105) & (z < 0.305) & (nz > 0.42) & (ax < 0.62)

    # 1. Einheitliche 3D-Diagonalstreifen-Ebene fuer Dach, C-Saeulen, Heckdeckel & hintere Kotfluegel:
    #    OmegaSim: +X = links, +Y = oben, +Z = vorn
    #    Rechts (-X) weiter vorn (+Z), links (+X) weiter hinten (-Z) -> +0.40 * x
    #    Oben (+Y) weiter vorn (+Z), unten (-Y) weiter hinten (-Z)     -> -0.32 * y
    #    Periode P = 0.196 m sorgt fuer exakte Phasensymmetrie zwischen +X=+0.98 und -X=-0.98 (Delta=0.784=4*P)!
    s_diag = z + 0.40 * x - 0.32 * y
    P_STRIPE = 0.196
    S0 = -0.316
    phase = np.mod(s_diag - S0, P_STRIPE)
    stripe_on = (phase < 0.013) | (phase > (P_STRIPE - 0.013))  # 0.026 m breite scharfe weisse Streifen

    # Dach, C-Saeulen, Heckklappe & Deck unter Heckfluegel (durchgehend nahtlos)
    dach_cp = (p_body & ~sunstrip & (y > 0.66) & (z < 0.38)) | p_deck | wing_deck
    c[dach_cp & stripe_on] = DW_WEISS

    # Weisser Windlauf direkt vor der Windschutzscheibe (unter Wischer, Foto 0)
    cowl_w = p_body & (z > 0.34) & (y > 0.52) & (ax < 0.72) & ~sunstrip
    c[cowl_w] = DW_WEISS
    # A-Saeulen sauber D&W-Blau (oberhalb des Windlaufs)
    a_pillar = p_body & ~sunstrip & (y > 0.72) & (z > 0.08) & (z < 0.46) & (ax > 0.46)
    c[a_pillar] = DW_BLAU

    # Hintere Kotfluegel: durchgaengiges koenigsblau mit einheitlichen Diagonalstreifen,
    # ausser breitem durchgehend blauem Feld fuer die Startnummer "3" (Foto 1 & 3)
    rf_all = p_rf_L | p_rf_R
    # "3"-Feld vor dem Hinterrad: zwischen Frontkante (z-0.32y ~ -0.71) und Radlauf (z-0.32y ~ -1.07)
    s_side = z - 0.32 * y
    num3_bay = rf_all & (y < 0.67) & (s_side > -1.04) & (s_side < -0.74)
    c[rf_all & stripe_on & ~num3_bay] = DW_WEISS
    # Hintere vertikale Abschlusswand der Kotfluegel: WEISS mit schwarzen horizontalen Lueftungsschlitzen (Foto 3)
    rf_back_w = rf_all & (nz < -0.66) & (z < -2.14) & (y > 0.16) & (y < 0.75)
    c[rf_back_w] = DW_WEISS
    rf_louvers = rf_back_w & (np.mod(y - 0.18, 0.050) < 0.020) & (ax > 0.74) & (ax < 0.92) & (y > 0.21) & (y < 0.72)
    c[rf_louvers] = DW_SCHWARZ

    # 2. Tueren: sattes durchgehendes D&W-Blau mit feinen diagonalen weissen Randlinien (Foto 0/1/2/3)
    doors = p_door_L | p_door_R
    c[doors] = DW_BLAU
    # Linke Tuer (+X): vordere weisse Linie hinter KOENIG (s_side ~ 0.15), hintere Linie am Tuerrand (s_side ~ -0.66)
    c[p_door_L & (np.abs(s_side - 0.15) < 0.013)] = DW_WEISS
    c[p_door_L & (np.abs(s_side - (-0.64)) < 0.013)] = DW_WEISS
    # Rechte Tuer (-X): vordere weisse Linie direkt am sichtbaren Tuerrand (s_side ~ 0.24), hintere Linie (s_side ~ -0.64)
    c[p_door_R & (np.abs(s_side - 0.24) < 0.013)] = DW_WEISS
    c[p_door_R & (np.abs(s_side - (-0.64)) < 0.013)] = DW_WEISS
    # Seitenschweller / Sidepipe-Tasche unter der Tuer sauber D&W-Blau
    c[p_body & (y < 0.15) & (ax > 0.72)] = DW_BLAU

    # 3. Vordere Kotfluegel: vorn grossflaechig WEISS, hinterer Kasten-Auslauf D&W-BLAU
    c[p_ff_L] = DW_WEISS
    c[p_ff_R] = DW_WEISS
    # Links (+X, Foto 1/2/4): BBS auf weissem Feld hinter Vorderrad, dahinter blauer BILSTEIN-Streifen + weisse Hinterkante
    ff_L_blue = p_ff_L & (s_side < 0.69)
    c[ff_L_blue] = DW_BLAU
    c[p_ff_L & (np.abs(s_side - 0.36) < 0.013)] = DW_WEISS
    # Rechts (-X, Foto 0/3): blau beginnt direkt hinter dem Vorderrad/Lueftungsschlitzen fuer JESKO | INTERAD | KAMEI
    ff_R_blue = p_ff_R & (s_side < 1.00)
    c[ff_R_blue] = DW_BLAU
    # Weisse Diagonalstreifen zwischen JESKO, INTERAD, KAMEI und an der Hinterkante (Foto 0 & 3)
    c[p_ff_R & (np.abs(s_side - 0.79) < 0.013)] = DW_WEISS
    c[p_ff_R & (np.abs(s_side - 0.56) < 0.013)] = DW_WEISS
    c[p_ff_R & (np.abs(s_side - 0.33) < 0.013)] = DW_WEISS

    # 7 scharfe schwarze Entlueftungsschlitze auf der Oberseite beider weissen Frontkotfluegel (Foto 0 & 4)
    ff_top_v = (p_ff_L | p_ff_R) & (ny > 0.60) & (ax > 0.71) & (ax < 0.90) & (z > 1.22) & (z < 1.72)
    louver_slit = np.mod((z + 0.08 * ax) - 1.23, 0.072) < 0.018
    c[ff_top_v & louver_slit] = DW_SCHWARZ

    # 4. Fronthaube (Object_22_PAINT):
    #    Vorn grossflaechig WEISS; diagonaler D&W-Blauer Block hinten (rechts -X weiter vorn, links +X weiter hinten!)
    c[p_hood] = DW_WEISS
    h_diag = z + 0.38 * x
    # Haupt-Blau-Band mit grosser weisser "3" auf der -X-Seite (Foto 0 & 4)
    c[p_hood & (h_diag < 1.12)] = DW_BLAU
    # Schmaler scharfer weisser Diagonalstreifen hinter der "3" (Foto 0 & 4)
    c[p_hood & (h_diag >= 0.80) & (h_diag <= 0.835)] = DW_WEISS
    # Tiefer schwarzer Kuehlerauslass-Schacht in der Haubenmitte (oberste weisse Lamellen bleiben weiss! Foto 0)
    hood_surf_y = 0.666 - 0.19 * (z - 1.17)
    hood_vent = p_hood & (ax < 0.35) & (z > 1.48) & (z < 1.84) & (y < (hood_surf_y - 0.025))
    c[hood_vent] = DW_SCHWARZ
    # Dezente dunkle Hauben-Trennlinien ganz aussen (wie Foto 0)
    c[p_hood & (ax > 0.642) & (z > 1.15) & (z < 2.10)] = DW_SCHWARZ

    # 5. Frontschuerze / Air-Dam (Object_30_PAINT):
    #    Oben WEISS, untere Splitter-Lippe sattes D&W-BLAU mit markanten weissen rechteckigen Zahnrad-Zacken! (Foto 0/2/4)
    c[p_chin] = DW_WEISS
    lip_blue = p_chin & (y < 0.068)
    c[lip_blue] = DW_BLAU
    # Weisse Rechteck-Zacken entlang der gesamten vorderen Lippenkante (klar sichtbar auf royalblauer Lippe)
    cog_band = p_chin & (y >= 0.044) & (y <= 0.072) & (z > 2.18) & (ax < 0.96) & ((ny > 0.25) | (nz > 0.25))
    cog_tooth = np.mod(x + 0.035, 0.132) < 0.060
    c[cog_band & cog_tooth] = DW_WEISS
    # Unterkante der Splitterlippe tiefes Royalblau (kein dunkles Carbon-Grau auf der sichtbaren Frontlippe!)
    c[p_chin & (y < 0.014)] = DW_BLAU_D

    # 6. Heckfluegel & Heckblende (Object_35_PAINT):
    #    Oberes Fluegelblatt WEISS, Deck darunter BLAU mit Streifen, Endplatten BLAU, Heckblende WEISS!
    c[wing_airfoil] = DW_WEISS
    c[wing_ep_L | wing_ep_R] = DW_BLAU
    c[rear_fascia] = DW_WEISS
    # Untere seitliche Streben unterhalb der Heckblende blau
    c[p_wing & (y <= 0.28) & (ax > 0.64)] = DW_BLAU

    # 7. Sonnenblende sauber einfarbig D&W-Blau (KEINE weissen Streifen!)
    c[sunstrip] = DW_BLAU

    # ---- 3D-Orthogonalprojektion aller Decals (Anti-Spiegelung per Assert) ----
    L_N, L_R, L_D = (1.0, 0.0, 0.0), (0.0, 0.0, -1.0), (0.0, -1.0, 0.0)
    R_N, R_R, R_D = (-1.0, 0.0, 0.0), (0.0, 0.0, 1.0), (0.0, -1.0, 0.0)
    TOP_N, TOP_R, TOP_D = (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0)
    REAR_N, REAR_R, REAR_D = (0.0, 0.0, -1.0), (-1.0, 0.0, 0.0), (0.0, -1.0, 0.0)
    # Schulter-Basen (rechtshaendig geprueft: cross(down, right) == n_dir)
    SH_L_N = _norm3((0.45, 0.89, 0.0))
    SH_L_R = _norm3((0.89, -0.45, 0.0))
    SH_L_D = (0.0, 0.0, 1.0)
    SH_R_N = _norm3((-0.40, 0.916, 0.0))
    SH_R_R = _norm3((0.916, 0.40, 0.0))
    SH_R_D = (0.0, 0.0, 1.0)

    # Vorab Decal-Bitmaps erzeugen
    im_sunstrip = draw_sunstrip()
    im_eagle_hood = draw_dw_eagle_hood()
    im_door_badge = draw_dw_door_badge()
    im_chin_dw = draw_dw_front_circle()
    im_rear_dw = draw_dw_rear_oval()
    im_slogan = draw_hood_slogan()
    im_num3_side = draw_num3_side(DW_WEISS_T)
    im_num3_hood = draw_num3_hood(DW_WEISS_T)
    im_auto = draw_text_logo('Auto', fg=DW_BLAU_T, font_file='arialbd.ttf', size=144, stroke=3)
    im_sport = draw_text_logo('Sport', fg=DW_BLAU_T, font_file='arialbd.ttf', size=144, stroke=3)
    im_zubehoer = draw_text_logo('Zubehör', fg=DW_BLAU_T, font_file='arialbd.ttf', size=146, stroke=3)
    im_pentosin_blk = draw_pentosin(DW_SCHWARZ_T)
    im_pentosin_blu = draw_pentosin(DW_BLAU_T)
    im_goodyear = draw_goodyear(DW_SCHWARZ_T)
    im_bosch = draw_bosch()
    im_shell_blk = draw_shell(DW_SCHWARZ_T)
    im_shell_w = draw_shell(DW_WEISS_T)
    im_bbs = draw_bbs()
    im_bilstein = draw_bilstein()
    im_kamei_bars = draw_kamei(with_bars=True)
    im_kamei_plain = draw_kamei(with_bars=False)
    im_interad = draw_interad_checkers()
    im_jesko = draw_jesko()
    im_konig = draw_konig()
    im_recaro = draw_recaro()
    im_phoenix = draw_phoenix()
    im_centra = draw_centra()
    im_hagus = draw_hagus()

    # A. Windschutzscheiben-Sonnenblende ("D&W ZAKSPEED") — exakt mittig mit gleichmaessigem blauem Rand oben & unten
    ss_n = _norm3((0.0, 0.80, 0.60))
    ss_d = _norm3((0.0, -0.60, 0.80))
    proj_decal(
        c, pos, nrm, im_sunstrip,
        origin=(0.0, 1.004, 0.221), right_3d=(1.0, 0.0, 0.0), down_3d=ss_d,
        width_m=1.00, height_m=0.145, n_dir=ss_n, n_min=0.35, mask=sunstrip,
    )

    # B. Fronthaube: D&W-Adler, Auto/Sport/Zubehoer, Spruch (-21 Grad!) & #3 auf -X
    hood_n = _norm3((0.0, 0.98, 0.19))
    hood_d = _norm3((0.0, -0.19, 0.98))
    proj_decal(
        c, pos, nrm, im_eagle_hood,
        origin=(0.0, 0.495, 1.93), right_3d=(1.0, 0.0, 0.0), down_3d=hood_d,
        width_m=0.72, height_m=0.42, n_dir=hood_n, n_min=0.45, mask=p_hood,
    )
    # "Das starke Stueck. / Der D&W Katalog": parallel zur blauen Diagonalen -> rot_deg = -21.0!
    proj_decal(
        c, pos, nrm, im_slogan,
        origin=(0.02, 0.640, 1.32), right_3d=(1.0, 0.0, 0.0), down_3d=hood_d,
        width_m=1.08, height_m=0.27, n_dir=hood_n, n_min=0.45, mask=p_hood, rot_deg=-21.0,
    )
    # Dicke weisse "3" im blauen Diagonalband auf der rechten (-X) Haubenhaelfte (Foto 0 & 4)
    proj_decal(
        c, pos, nrm, im_num3_hood,
        origin=(-0.36, 0.660, 1.12), right_3d=(1.0, 0.0, 0.0), down_3d=hood_d,
        width_m=0.26, height_m=0.25, n_dir=hood_n, n_min=0.45, mask=p_hood, rot_deg=-21.0,
    )
    # Front-Ecken: Auto (rechter Kotfluegel -X), Sport (Haube -X), Zubehoer (sauber auf weisser Haube +X ohne Fugen-Schnitt!)
    proj_decal(
        c, pos, nrm, im_auto,
        origin=(-0.785, 0.475, 1.955), right_3d=(1.0, 0.0, 0.0), down_3d=hood_d,
        width_m=0.21, height_m=0.095, n_dir=hood_n, n_min=0.35, mask=p_ff_R, rot_deg=-8.0,
    )
    proj_decal(
        c, pos, nrm, im_sport,
        origin=(-0.470, 0.458, 2.015), right_3d=(1.0, 0.0, 0.0), down_3d=hood_d,
        width_m=0.24, height_m=0.098, n_dir=hood_n, n_min=0.35, mask=p_hood, rot_deg=-2.0,
    )
    proj_decal(
        c, pos, nrm, im_zubehoer,
        origin=(0.432, 0.462, 2.012), right_3d=(1.0, 0.0, 0.0), down_3d=hood_d,
        width_m=0.30, height_m=0.095, n_dir=hood_n, n_min=0.35, mask=p_hood, rot_deg=2.0,
    )

    # C. Frontschuerze / Air-Dam (Object_30_PAINT): D&W-Kreis, PENTOSIN, GOOD YEAR, Shell
    chin_n = _norm3((0.0, 0.72, 0.69))
    chin_d = _norm3((0.0, -0.69, 0.72))
    chin_front = p_chin & (y > 0.068) & (z > 2.06)
    proj_decal(
        c, pos, nrm, im_chin_dw,
        origin=(0.0, 0.142, 2.255), right_3d=(1.0, 0.0, 0.0), down_3d=chin_d,
        width_m=0.44, height_m=0.245, n_dir=chin_n, n_min=0.35, mask=chin_front,
    )
    proj_decal(
        c, pos, nrm, im_pentosin_blk,
        origin=(-0.50, 0.148, 2.248), right_3d=(1.0, 0.0, 0.0), down_3d=chin_d,
        width_m=0.44, height_m=0.102, n_dir=chin_n, n_min=0.25, mask=chin_front,
    )
    proj_decal(
        c, pos, nrm, im_pentosin_blk,
        origin=(0.50, 0.148, 2.248), right_3d=(1.0, 0.0, 0.0), down_3d=chin_d,
        width_m=0.44, height_m=0.102, n_dir=chin_n, n_min=0.25, mask=chin_front,
    )
    proj_decal(
        c, pos, nrm, im_goodyear,
        origin=(-0.47, 0.103, 2.295), right_3d=(1.0, 0.0, 0.0), down_3d=chin_d,
        width_m=0.27, height_m=0.054, n_dir=chin_n, n_min=0.25, mask=chin_front,
    )
    proj_decal(
        c, pos, nrm, im_goodyear,
        origin=(0.47, 0.103, 2.295), right_3d=(1.0, 0.0, 0.0), down_3d=chin_d,
        width_m=0.27, height_m=0.054, n_dir=chin_n, n_min=0.25, mask=chin_front,
    )
    # Seitliche Ecken der Frontschuerze (weiss): Shell
    proj_decal(
        c, pos, nrm, im_shell_blk,
        origin=(0.94, 0.132, 1.92), right_3d=L_R, down_3d=L_D,
        width_m=0.30, height_m=0.095, n_dir=L_N, n_min=0.45, mask=p_chin & (y > 0.068),
    )
    proj_decal(
        c, pos, nrm, im_shell_blk,
        origin=(-0.94, 0.132, 1.92), right_3d=R_R, down_3d=R_D,
        width_m=0.30, height_m=0.095, n_dir=R_N, n_min=0.45, mask=p_chin & (y > 0.068),
    )

    # D. Vordere Kotfluegel vor dem Vorderrad (beidseitig): BOSCH + GOOD YEAR
    for sx, mask_f, nn, rr, dd in [
        (1.0, p_ff_L, L_N, L_R, L_D),
        (-1.0, p_ff_R, R_N, R_R, R_D),
    ]:
        proj_decal(
            c, pos, nrm, im_bosch,
            origin=(sx * 0.90, 0.365, 1.84), right_3d=rr, down_3d=dd,
            width_m=0.28, height_m=0.088, n_dir=nn, n_min=0.45, mask=mask_f,
        )
        proj_decal(
            c, pos, nrm, im_goodyear,
            origin=(sx * 0.90, 0.270, 1.84), right_3d=rr, down_3d=dd,
            width_m=0.33, height_m=0.074, n_dir=nn, n_min=0.45, mask=mask_f,
        )

    # E. Tueren links (+X) und rechts (-X): K. Niedzwiedz + weiss umrandeter Adler + D&W-Oval
    proj_decal(
        c, pos, nrm, im_door_badge,
        origin=(0.86, 0.390, -0.09), right_3d=L_R, down_3d=L_D,
        width_m=0.58, height_m=0.54, n_dir=L_N, n_min=0.45, mask=p_door_L,
    )
    proj_decal(
        c, pos, nrm, im_door_badge,
        origin=(-0.86, 0.390, -0.05), right_3d=R_R, down_3d=R_D,
        width_m=0.58, height_m=0.54, n_dir=R_N, n_min=0.45, mask=p_door_R,
    )

    # F. LINKE SEITE (+X, Fahrer, Foto 1/2/4)
    #    Vorn hinter Rad: BBS (weiss unten), BILSTEIN (top-to-bottom +72 Grad auf blau), KOENIG (vordere Tuerkante)
    proj_decal(
        c, pos, nrm, im_bbs,
        origin=(0.97, 0.145, 0.88), right_3d=L_R, down_3d=L_D,
        width_m=0.165, height_m=0.074, n_dir=L_N, n_min=0.50, mask=p_ff_L,
    )
    proj_decal(
        c, pos, nrm, im_bilstein,
        origin=(0.97, 0.325, 0.635), right_3d=L_R, down_3d=L_D,
        width_m=0.50, height_m=0.125, n_dir=L_N, n_min=0.45, mask=p_ff_L, rot_deg=72.0,
    )
    # KOENIG in der abgesetzten vorderen Tuerzone zwischen Kotfluegel und vorderer weisser Tuerlinie (Foto 1 & 2)
    proj_decal(
        c, pos, nrm, im_konig,
        origin=(0.85, 0.345, 0.365), right_3d=L_R, down_3d=L_D,
        width_m=0.34, height_m=0.095, n_dir=L_N, n_min=0.40, mask=p_door_L, rot_deg=72.0,
    )
    #    Hinterer Kotfluegel links (+X): grosses "3", JESKO auf Schulter, Checkers+INTERAD, PHOENIX/Centra, KAMEI
    proj_decal(
        c, pos, nrm, im_num3_side,
        origin=(1.01, 0.380, -0.76), right_3d=L_R, down_3d=L_D,
        width_m=0.25, height_m=0.34, n_dir=L_N, n_min=0.45, mask=p_rf_L,
    )
    proj_decal(
        c, pos, nrm, im_jesko,
        origin=(0.89, 0.705, -0.96), right_3d=SH_L_R, down_3d=SH_L_D,
        width_m=0.32, height_m=0.105, n_dir=SH_L_N, n_min=0.35, mask=p_rf_L, rot_deg=-20.0,
    )
    # Checkers auf C-Saeule fliessend in INTERAD ueber dem Hinterrad (top-to-bottom +72 Grad)
    proj_decal(
        c, pos, nrm, im_interad,
        origin=(0.86, 0.805, -1.44), right_3d=L_R, down_3d=L_D,
        width_m=0.56, height_m=0.105, n_dir=_norm3((0.76, 0.65, 0.0)), n_min=0.35,
        mask=p_rf_L | p_body, rot_deg=72.0,
    )
    # PHOENIX oben an der Schulter + Centra darunter hinter dem Hinterrad (+72 Grad)
    proj_decal(
        c, pos, nrm, im_phoenix,
        origin=(0.91, 0.725, -1.70), right_3d=L_R, down_3d=L_D,
        width_m=0.34, height_m=0.098, n_dir=_norm3((0.80, 0.60, 0.0)), n_min=0.35, mask=p_rf_L, rot_deg=72.0,
    )
    proj_decal(
        c, pos, nrm, im_centra,
        origin=(1.00, 0.390, -1.81), right_3d=L_R, down_3d=L_D,
        width_m=0.32, height_m=0.100, n_dir=L_N, n_min=0.45, mask=p_rf_L, rot_deg=72.0,
    )
    # KAMEI ganz hinten am linken Kotfluegel-Auslauf (+72 Grad)
    proj_decal(
        c, pos, nrm, im_kamei_plain,
        origin=(0.97, 0.440, -2.01), right_3d=L_R, down_3d=L_D,
        width_m=0.38, height_m=0.098, n_dir=L_N, n_min=0.45, mask=p_rf_L, rot_deg=72.0,
    )

    # G. RECHTE SEITE (-X, Beifahrer, Foto 0/3)
    #    Vorn hinter Rad: JESKO (Schulter), Checkers+INTERAD (Mitte, -72 Grad), KAMEI (Auslauf, -72 Grad)
    proj_decal(
        c, pos, nrm, im_jesko,
        origin=(-0.87, 0.600, 1.07), right_3d=SH_R_R, down_3d=SH_R_D,
        width_m=0.28, height_m=0.105, n_dir=SH_R_N, n_min=0.35, mask=p_ff_R, rot_deg=-22.0,
    )
    proj_decal(
        c, pos, nrm, im_interad,
        origin=(-0.96, 0.365, 0.785), right_3d=R_R, down_3d=R_D,
        width_m=0.54, height_m=0.105, n_dir=_norm3((-0.90, 0.44, 0.0)), n_min=0.35, mask=p_ff_R, rot_deg=-72.0,
    )
    proj_decal(
        c, pos, nrm, im_kamei_bars,
        origin=(-0.97, 0.345, 0.560), right_3d=R_R, down_3d=R_D,
        width_m=0.52, height_m=0.115, n_dir=R_N, n_min=0.45, mask=p_ff_R, rot_deg=-72.0,
    )
    #    Hinterer Kotfluegel rechts (-X): grosses "3", Hagus/Centra/PHOENIX exakt zentriert in den blauen Streifenkanaelen!
    #    Kanaele s_diag = z + 0.40*x - 0.32*y: k=-6 (-1.394), k=-10 (-2.178), k=-11 (-2.374); Parallele = rot_deg -13.5!
    proj_decal(
        c, pos, nrm, im_num3_side,
        origin=(-1.01, 0.380, -0.76), right_3d=R_R, down_3d=R_D,
        width_m=0.25, height_m=0.34, n_dir=R_N, n_min=0.45, mask=p_rf_R,
    )
    # Kanal k=-6 (s_ctr=-1.394, direkt ueber "3" vor den Luftschlitzen): Hagus
    proj_decal(
        c, pos, nrm, im_hagus,
        origin=(-0.915, 0.680, -0.812), right_3d=SH_R_R, down_3d=SH_R_D,
        width_m=0.23, height_m=0.084, n_dir=_norm3((-0.45, 0.89, 0.0)), n_min=0.35, mask=p_rf_R & ~stripe_on, rot_deg=-13.5,
    )
    # Kanal k=-10 (s_ctr=-2.178, mittige Schulter hinter Luftschlitzen): Centra
    proj_decal(
        c, pos, nrm, im_centra,
        origin=(-0.820, 0.798, -1.594), right_3d=SH_R_R, down_3d=SH_R_D,
        width_m=0.28, height_m=0.082, n_dir=SH_R_N, n_min=0.35, mask=p_rf_R & ~stripe_on, rot_deg=-13.5,
    )
    # Kanal k=-11 (s_ctr=-2.374, Schulter direkt ueber KOENIG): PHOENIX
    proj_decal(
        c, pos, nrm, im_phoenix,
        origin=(-0.835, 0.768, -1.796), right_3d=SH_R_R, down_3d=SH_R_D,
        width_m=0.30, height_m=0.080, n_dir=SH_R_N, n_min=0.35, mask=p_rf_R & ~stripe_on, rot_deg=-13.5,
    )
    proj_decal(
        c, pos, nrm, im_konig,
        origin=(-0.99, 0.425, -1.80), right_3d=R_R, down_3d=R_D,
        width_m=0.42, height_m=0.105, n_dir=R_N, n_min=0.45, mask=p_rf_R, rot_deg=-72.0,
    )
    proj_decal(
        c, pos, nrm, im_bilstein,
        origin=(-0.96, 0.415, -2.01), right_3d=R_R, down_3d=R_D,
        width_m=0.46, height_m=0.118, n_dir=R_N, n_min=0.45, mask=p_rf_R, rot_deg=-72.0,
    )

    # H. Heckfluegel-Blatt oben: grosses blaues PENTOSIN (lesbar von vorn, Foto 2 & 4)
    wb_mask = wing_airfoil & (ny > 0.30)
    proj_decal(
        c, pos, nrm, im_pentosin_blu,
        origin=(0.0, 1.03, -2.46), right_3d=TOP_R, down_3d=TOP_D,
        width_m=1.24, height_m=0.24, n_dir=TOP_N, n_min=0.30, mask=wb_mask,
    )

    # I. Heckfluegel-Endplatten aussen (beidseitig): Shell oben, RECARO schraeg an Unterkante (Foto 1/2/3/4)
    proj_decal(
        c, pos, nrm, im_shell_w,
        origin=(0.735, 1.025, -2.47), right_3d=L_R, down_3d=L_D,
        width_m=0.34, height_m=0.115, n_dir=L_N, n_min=0.45, mask=wing_ep_L, rot_deg=-10.0,
    )
    proj_decal(
        c, pos, nrm, im_recaro,
        origin=(0.738, 0.870, -2.42), right_3d=L_R, down_3d=L_D,
        width_m=0.40, height_m=0.100, n_dir=L_N, n_min=0.45, mask=wing_ep_L, rot_deg=-38.0,
    )
    proj_decal(
        c, pos, nrm, im_shell_w,
        origin=(-0.735, 1.025, -2.47), right_3d=R_R, down_3d=R_D,
        width_m=0.34, height_m=0.115, n_dir=R_N, n_min=0.45, mask=wing_ep_R, rot_deg=10.0,
    )
    proj_decal(
        c, pos, nrm, im_recaro,
        origin=(-0.738, 0.870, -2.42), right_3d=R_R, down_3d=R_D,
        width_m=0.40, height_m=0.100, n_dir=R_N, n_min=0.45, mask=wing_ep_R, rot_deg=38.0,
    )

    # J. Weisse Heckblende zwischen den Ruecklichtern: blaues D&W-Oval (Foto 3)
    proj_decal(
        c, pos, nrm, im_rear_dw,
        origin=(0.0, 0.495, -2.145), right_3d=REAR_R, down_3d=REAR_D,
        width_m=0.28, height_m=0.16, n_dir=REAR_N, n_min=0.50, mask=rear_fascia,
    )

    unten = (y < 0.014) & ~p_chin
    return carbon_und_ao(c, y, unten)


LIVREEN = [
    ('mampe', 'Mampe', farbe_mampe, 'vorschau.webp', N_MAMPE, 88),
    ('dw', 'D&W', farbe_dw, 'vorschau_dw.webp', N_DW, 88),
]


def malen(pos, nrm, pid, m, fn, pfad, n_out, qual):
    G = pos.shape[0]
    rgb = np.zeros((G, G, 3), np.float32)
    rgb[:] = (22.0, 24.0, 28.0)
    rgb[m] = fn(pos[m], nrm[m], pid[m])
    rgb = auffuellen(rgb, m, schritte=8)
    im = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), 'RGB').resize((n_out, n_out), Image.LANCZOS)
    im.save(pfad, 'WEBP', quality=qual, method=6)
    return os.path.getsize(pfad)


def main():
    nur = set(a.lower() for a in sys.argv[1:] if not a.startswith('--'))
    targets = [x for x in LIVREEN if not nur or x[0] in nur]
    if not targets:
        print(f'Unbekannte Lackierung: {nur}')
        return 1

    max_n = max(x[4] for x in targets)
    G = max_n * UEBER
    parts = dreiecke_teile()
    n_tris = sum(len(t) for _, t in parts)
    print(f'Rastere {n_tris} Karosserie-Dreiecke des Capri Gr. 5 bei {G}x{G} ...', flush=True)
    pos, nrm, pid, m = karte_teile(parts, G)

    for lid, name, fn, vorschau, n_out, qual in targets:
        tex_name = f'capri_livree_{lid}.webp'
        pfad = ORD + tex_name
        sz = malen(pos, nrm, pid, m, fn, pfad, n_out, qual)
        print(f'  {lid:8s} -> {tex_name} ({n_out}x{n_out}, {sz / 1024:.1f} KB)', flush=True)

    if '--no-json' in sys.argv:
        return 0
    # auto.json und auto_perf.json aktualisieren (idempotent)
    liste = [{'id': lid, 'name': name, 'tex': f'capri_livree_{lid}.webp', 'vorschau': vorschau}
             for lid, name, _, vorschau, _, _ in LIVREEN]
    liv_obj = {'paint': 'paint.webp', 'list': liste}
    for jname in ('auto.json', 'auto_perf.json'):
        jp = ORD + jname
        if not os.path.exists(jp):
            continue
        meta = json.load(open(jp, encoding='utf-8'))
        if meta.get('livree') != liv_obj:
            meta['livree'] = liv_obj
            with io.open(jp, 'w', encoding='utf-8', newline='\n') as f:
                json.dump(meta, f, ensure_ascii=False, indent=1)
            print(f'{jname} aktualisiert.')

    # LIZENZ.txt ergaenzen (idempotent)
    lp = ORD + 'LIZENZ.txt'
    with io.open(lp, 'r', encoding='utf-8') as f:
        ltxt = f.read()
    alte = [
        '- Markenfreie Mampe- und D&W-inspirierte Rennlackierungen erzeugt mit tools/capri_livree.py.',
        '- Rennlackierungen erzeugt mit tools/capri_livree.py (Mampe markenfrei; D&W #3 1981 Klaus Niedzwiedz 2048px Nachbildung).',
    ]
    neu = ('- Markenfreie 2048px-Rennlackierungen erzeugt mit tools/capri_livree.py '
           '(Mampo #52 Halb und Halb & B&M #3 K. Nordwind Parodien, ohne geschuetzte Markennamen).')
    geaendert = False
    for alt in alte:
        if alt in ltxt:
            ltxt = ltxt.replace(alt, neu)
            geaendert = True
    if geaendert:
        with io.open(lp, 'w', encoding='utf-8', newline='\n') as f:
            f.write(ltxt)
    elif neu not in ltxt:
        with io.open(lp, 'w', encoding='utf-8', newline='\n') as f:
            f.write(ltxt.rstrip() + '\n' + neu + '\n')
    return 0


if __name__ == '__main__':
    sys.exit(main())
