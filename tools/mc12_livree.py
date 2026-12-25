#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Filmreferenz-Rennlackierungen fuer den Maserati MC12 GT1 (img/autos/mc12gt1/).

Rastert alle Dreiecke von body_2 + body (body ueberschreibt body_2 bei UV-Ueberlappung)
im UV-Raum bei 4096x4096 (fuer 2048x2048 Hero-Lackierungen afcorse & vitaphone) bzw.
2048x2048 (fuer 1024x1024 Basis-Lackierungen) mit LANCZOS-Downsampling und rechtshaendiger
Anti-Mirroring-3D-Decal-Projektion (proj_decal).
Zusaetzlich werden dedizierte Windschutzscheiben-Sonnenblenden (banner_ext) gerastert:
  - mc12gt1_banner.webp           (Anthrazit: [Dreizack] MASERATI [Dreizack])
  - mc12gt1_banner_afcorse.webp   (Maserati Blu Mediterraneo: [Dreizack] MASERATI [Dreizack])
  - mc12gt1_banner_vitaphone.webp (Tiefschwarz + Top-Akzent: [Dreizack] MASERATI [Dreizack])

Lackierungen:
  - weissblau     "Weiß / Blau" (Vorgabe): klassisches Bianco Fuji Weiss mit glatt
                  verlaufendem Blu Victory Rennblau, Hauben-Dreizack, silberne OZ-Felgen.
  - afcorse       "Dunkelblau (AF Corse)" (#33, 2048x2048): tiefes Maserati Blu Mediterraneo,
                  grosser runder Maserati-Dreizack auf Haube, #33 & PIRELLI, italienische
                  Tricolore, seitliches Dreizack-Oval, Carbon-Fluegel mit MASERATI &
                  bernsteinfarbener Endplatten-Kante, blauer Sonnenstreifen, silberne Felgen.
  - vitaphone     "Vitaphone (Schwarz / Türkis)" (#2, 2048x2048): authentische Aufteilung mit
                  Vitaphone-Tuerkis auf Nasen-/Haubenkeil, Dach/Lufthutze/A-Saeulen und spitz
                  zulaufender Motorhauben-Tropfenform; Tiefschwarz auf Kotfluegeln, Tueren &
                  Heck; neongelbe Spiegelkappen; dunkle Gunmetal-Felgen; komplettes FIA-GT1-
                  Sponsor-Paket (vitaphone + Telemedizin, ALD Automotive, PIRELLI, #2, Sangari,
                  FORNO d'ASOLO, TOORA, RAP, AUDEMARS PIGUET, LIQUI MOLY, Agrimaster, KESSEL,
                  galp, MEDION).
  - schwarzsilber "Schwarz / Silber": glatte GT1-Flankenwelle, silberne Endplatten & Spiegel,
                  dunkle Gunmetal-Felgen.
  - blaugelb      "Dunkelblau / Gelb": tiefes Nachtblau mit geschwungenem gelbem Frontkeil,
                  glatter silberner Trennlinie, gelben Endplatten & Spiegeln.
  - rotweiss      "Rot / Weiß": sattes Rosso Corsa mit weissem Doppelstreifen, glatter
                  weisser Seitenflanke, weissen Endplatten und goldenen OZ-Felgen.

Aufruf (aus dem Repo):
    python -B tools/mc12_livree.py
    python -B tools/mc12_livree.py afcorse vitaphone
"""
import io
import json
import math
import os
import sys
import time

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ORD = os.path.join(REPO, 'img', 'autos', 'mc12gt1') + os.sep

# Farbpalette
WEISS = np.array([242.0, 244.0, 248.0], dtype=np.float32)
WEISS_WARM = np.array([246.0, 246.0, 242.0], dtype=np.float32)
BLAU_CORSE = np.array([15.0, 62.0, 158.0], dtype=np.float32)
BLAU_HELL = np.array([44.0, 128.0, 218.0], dtype=np.float32)

# AF Corse #33: tiefes metallisches Maserati Blu Mediterraneo (Photos 0-2, AgX/WebGL-kalibriert)
BLAU_AF_TIEF = np.array([5.0, 22.0, 68.0], dtype=np.float32)
BLAU_AF = np.array([7.0, 32.0, 92.0], dtype=np.float32)
BLAU_AF_HELL = np.array([12.0, 44.0, 116.0], dtype=np.float32)

# Vitaphone #2: Vivid Vitaphone Turquoise + Gloss Black + Neon Yellow Mirror Caps (Photos 3-5)
TUERKIS_VITA = np.array([32.0, 214.0, 212.0], dtype=np.float32)
TUERKIS_VITA_TIEF = np.array([22.0, 192.0, 194.0], dtype=np.float32)
TUERKIS_VITA_HELL = np.array([56.0, 228.0, 226.0], dtype=np.float32)
SCHWARZ_VITA = np.array([15.0, 17.0, 21.0], dtype=np.float32)
NEONGELB = np.array([238.0, 224.0, 34.0], dtype=np.float32)

NACHTBLAU = np.array([14.0, 25.0, 74.0], dtype=np.float32)
GELB = np.array([246.0, 196.0, 18.0], dtype=np.float32)
SILBER = np.array([204.0, 210.0, 218.0], dtype=np.float32)
SCHWARZ = np.array([17.0, 18.0, 22.0], dtype=np.float32)
CARBON = np.array([23.0, 25.0, 29.0], dtype=np.float32)
ROSSO_CORSA = np.array([186.0, 16.0, 24.0], dtype=np.float32)
ROT_AKZ = np.array([216.0, 24.0, 34.0], dtype=np.float32)
AMBER_KANTE = np.array([228.0, 150.0, 48.0], dtype=np.float32)

FONT_DIR = r'C:\Windows\Fonts'
_FONT_CACHE = {}


def get_font(name, size):
    key = (name, int(size))
    if key in _FONT_CACHE:
        return _FONT_CACHE[key]
    p = os.path.join(FONT_DIR, name)
    if os.path.isfile(p):
        f = ImageFont.truetype(p, int(size))
    else:
        f = ImageFont.load_default()
    _FONT_CACHE[key] = f
    return f


# ==============================================================================
# Mesh-Laden & UV-Rasterisierung
# ==============================================================================

def lade_modell():
    meta = json.load(open(ORD + 'auto.json', encoding='utf-8'))
    daten = open(ORD + 'auto.bin', 'rb').read()
    n = meta['ecken']
    v = np.frombuffer(daten[: n * 32], dtype='<f4').reshape(n, 8)
    ab = meta['indexAb']
    return meta, v, daten, ab


def teile_dreiecke(meta, v, daten, ab, namen):
    out = []
    for name in namen:
        for t in meta['teile']:
            if t.get('name') != name:
                continue
            idx = (
                np.frombuffer(
                    daten[ab + t['index0'] * 2 : ab + (t['index0'] + t['indizes']) * 2],
                    dtype='<u2',
                ).astype(np.int64)
                + t['ecke0']
            )
            out.append(v[idx].reshape(-1, 3, 8))
    return np.concatenate(out).copy()


def karte(D, G, wrap_uv=False):
    """Rastert Dreiecke D (K,3,8) in GxG UV-Karten fuer 3D-Position und Normale."""
    pos = np.zeros((G, G, 3), np.float32)
    nrm = np.zeros((G, G, 3), np.float32)
    m = np.zeros((G, G), bool)

    uvs = D[:, :, 6:8].astype(np.float64)
    if wrap_uv:
        uvs = np.mod(uvs, 1.0)
    px_all = uvs[:, :, 0] * G - 0.5
    py_all = uvs[:, :, 1] * G - 0.5
    p3_all = D[:, :, 0:3].astype(np.float32)
    n3_all = D[:, :, 3:6].astype(np.float32)

    ax_all, bx_all, cx_all = px_all[:, 0], px_all[:, 1], px_all[:, 2]
    ay_all, by_all, cy_all = py_all[:, 0], py_all[:, 1], py_all[:, 2]
    den_all = (by_all - cy_all) * (ax_all - cx_all) + (cx_all - bx_all) * (ay_all - cy_all)

    x0_all = np.maximum(0, np.floor(px_all.min(axis=1)).astype(np.int32) - 1)
    x1_all = np.minimum(G - 1, np.ceil(px_all.max(axis=1)).astype(np.int32) + 1)
    y0_all = np.maximum(0, np.floor(py_all.min(axis=1)).astype(np.int32) - 1)
    y1_all = np.minimum(G - 1, np.ceil(py_all.max(axis=1)).astype(np.int32) + 1)

    valid = (np.abs(den_all) >= 1e-12) & (x1_all >= x0_all) & (y1_all >= y0_all)
    idxs = np.nonzero(valid)[0]

    for i in idxs:
        x0, x1 = int(x0_all[i]), int(x1_all[i])
        y0, y1 = int(y0_all[i]), int(y1_all[i])
        ax, bx, cx = float(ax_all[i]), float(bx_all[i]), float(cx_all[i])
        ay, by, cy = float(ay_all[i]), float(by_all[i]), float(cy_all[i])
        den = float(den_all[i])
        inv_den = 1.0 / den

        xs = np.arange(x0, x1 + 1, dtype=np.float64)[None, :]
        ys = np.arange(y0, y1 + 1, dtype=np.float64)[:, None]
        l1 = ((by - cy) * (xs - cx) + (cx - bx) * (ys - cy)) * inv_den
        l2 = ((cy - ay) * (xs - cx) + (ax - cx) * (ys - cy)) * inv_den
        l3 = 1.0 - l1 - l2
        rand = -0.6 / max(1.0, math.sqrt(abs(den)))
        inn = (l1 >= rand) & (l2 >= rand) & (l3 >= rand)
        if not inn.any():
            continue
        ly, lx = np.nonzero(inn)
        yy = y0 + ly
        xx = x0 + lx
        w1 = l1[ly, lx].astype(np.float32)
        w2 = l2[ly, lx].astype(np.float32)
        w3 = l3[ly, lx].astype(np.float32)
        t_p = p3_all[i]
        t_n = n3_all[i]
        pos[yy, xx] = w1[:, None] * t_p[0] + w2[:, None] * t_p[1] + w3[:, None] * t_p[2]
        q = w1[:, None] * t_n[0] + w2[:, None] * t_n[1] + w3[:, None] * t_n[2]
        nrm[yy, xx] = q / (np.linalg.norm(q, axis=1, keepdims=True) + 1e-9)
        m[yy, xx] = True
    return pos, nrm, m


def auffuellen(bild, m, schritte=8):
    """Zieht Farbe in leere Texel um UV-Inseln (gegen Mipmap-Naehte)."""
    b = bild.astype(np.float32)
    mm = m.copy()
    for _ in range(schritte):
        summe = np.zeros_like(b)
        zahl = np.zeros(mm.shape, np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (1, 1), (-1, 1), (1, -1)):
            s = np.roll(np.roll(mm, dy, 0), dx, 1)
            summe += np.roll(np.roll(b, dy, 0), dx, 1) * s[..., None]
            zahl += s
        neu = (~mm) & (zahl > 0)
        if not neu.any():
            break
        b[neu] = summe[neu] / zahl[neu][:, None]
        mm |= neu
    return b


# ==============================================================================
# Rechtshaendige Anti-Mirroring 3D-Decal-Projektion (OmegaSim: +X L, +Y U, +Z F)
# ==============================================================================

def _norm3(v):
    a = np.asarray(v, dtype=np.float64)
    return a / (np.linalg.norm(a) + 1e-12)


def proj_decal(
    c,
    pos,
    nrm,
    rgba_img,
    center,
    right_3d,
    down_3d,
    n_dir,
    width_m,
    height_m=None,
    n_min=0.35,
    mask=None,
    depth_max=0.45,
    angle_deg=0.0,
):
    """Projiziert ein PIL-RGBA-Decal mit rechtshaendiger Anti-Mirroring-Pruefung.

    OmegaSim-Koordinaten: +X = Links, +Y = Oben, +Z = Vorne.
    Rechtshaendig: cross(down_3d, right_3d) muss entlang n_dir zeigen (dot > 0.5).
    """
    r_vec = _norm3(right_3d)
    d_vec = _norm3(down_3d)
    n_vec = _norm3(n_dir)

    if abs(angle_deg) > 1e-6:
        rad = math.radians(angle_deg)
        ca, sa = math.cos(rad), math.sin(rad)
        r_rot = ca * r_vec + sa * d_vec
        d_rot = -sa * r_vec + ca * d_vec
        r_vec, d_vec = _norm3(r_rot), _norm3(d_rot)

    # Gram-Schmidt orthogonalisieren (d_vec senkrecht zu r_vec)
    d_vec = _norm3(d_vec - np.dot(d_vec, r_vec) * r_vec)
    hand = float(np.dot(np.cross(d_vec, r_vec), n_vec))
    assert hand > 0.5, (
        f'Anti-Mirroring fehlgeschlagen! dot(cross(down, right), n_dir) = {hand:.3f} <= 0.5 '
        f'(right={r_vec}, down={d_vec}, n_dir={n_vec})'
    )

    arr = np.asarray(rgba_img.convert('RGBA'), dtype=np.float32)
    H, W = arr.shape[:2]
    if height_m is None:
        height_m = width_m * (H / float(W))

    ctr = np.asarray(center, dtype=np.float32)
    r32 = r_vec.astype(np.float32)
    d32 = d_vec.astype(np.float32)
    n32 = n_vec.astype(np.float32)

    dp = pos - ctr[None, :]
    u = (dp @ r32) / float(width_m) + 0.5
    v = (dp @ d32) / float(height_m) + 0.5

    sel = (u >= 0.0) & (u <= 1.0) & (v >= 0.0) & (v <= 1.0)
    if mask is not None:
        sel &= mask
    if not sel.any():
        return

    idx = np.nonzero(sel)[0]
    ndot = nrm[idx] @ n32
    keep = ndot >= float(n_min)
    if depth_max is not None:
        depth = np.abs(dp[idx] @ n32)
        keep &= depth <= float(depth_max)
    if not keep.any():
        return

    idx = idx[keep]
    uu = np.clip(u[idx] * (W - 1), 0.0, W - 1.0001)
    vv = np.clip(v[idx] * (H - 1), 0.0, H - 1.0001)

    x0 = np.floor(uu).astype(np.int32)
    y0 = np.floor(vv).astype(np.int32)
    x1 = np.minimum(x0 + 1, W - 1)
    y1 = np.minimum(y0 + 1, H - 1)
    fx = (uu - x0)[:, None]
    fy = (vv - y0)[:, None]

    s00 = arr[y0, x0]
    s10 = arr[y0, x1]
    s01 = arr[y1, x0]
    s11 = arr[y1, x1]
    samp = (
        s00 * ((1.0 - fx) * (1.0 - fy))
        + s10 * (fx * (1.0 - fy))
        + s01 * ((1.0 - fx) * fy)
        + s11 * (fx * fy)
    )

    alpha = (samp[:, 3:4] / 255.0)
    # Sanfter Kantenabfall nur nahe n_min
    if n_min > 0.0:
        fade = np.clip((ndot[keep] - n_min) / max(0.08, 0.15), 0.0, 1.0)[:, None]
        alpha *= fade

    a_ok = alpha[:, 0] > 0.002
    if not a_ok.any():
        return
    idx_f = idx[a_ok]
    af = alpha[a_ok]
    c[idx_f] = c[idx_f] * (1.0 - af) + samp[a_ok, :3] * af


def proj_side(c, pos, nrm, rgba_img, side, z_center, y_center, width_m, height_m=None, n_min=0.40, mask=None, x_ref=0.95, angle_deg=0.0):
    """Hilfsfunktion fuer linke (+1) oder rechte (-1) Fahrzeugseite (immer korrekt lesbar)."""
    if side > 0:
        # Linke Seite (+X): rechts fuer Betrachter ist nach hinten (-Z)
        proj_decal(
            c, pos, nrm, rgba_img,
            center=(x_ref, y_center, z_center),
            right_3d=(0.0, 0.0, -1.0),
            down_3d=(0.0, -1.0, 0.0),
            n_dir=(1.0, 0.0, 0.0),
            width_m=width_m, height_m=height_m, n_min=n_min,
            mask=(pos[:, 0] > 0.45) if mask is None else (mask & (pos[:, 0] > 0.45)),
            depth_max=0.40, angle_deg=angle_deg,
        )
    else:
        # Rechte Seite (-X): rechts fuer Betrachter ist nach vorne (+Z)
        proj_decal(
            c, pos, nrm, rgba_img,
            center=(-x_ref, y_center, z_center),
            right_3d=(0.0, 0.0, 1.0),
            down_3d=(0.0, -1.0, 0.0),
            n_dir=(-1.0, 0.0, 0.0),
            width_m=width_m, height_m=height_m, n_min=n_min,
            mask=(pos[:, 0] < -0.45) if mask is None else (mask & (pos[:, 0] < -0.45)),
            depth_max=0.40, angle_deg=angle_deg,
        )


def proj_top_front(c, pos, nrm, rgba_img, center, tilt_deg, width_m, height_m=None, n_min=0.35, mask=None, depth_max=0.35, angle_deg=0.0):
    """Projiziert auf Haube, Nase, Dach oder Heckfluegel-Oberseite (lesbar von vorne)."""
    rad = math.radians(tilt_deg)
    # tilt_deg = 0 -> senkrecht nach oben (+Y); tilt_deg = 90 -> gerade nach vorne (+Z)
    n_dir = (0.0, math.cos(rad), math.sin(rad))
    right_3d = (1.0, 0.0, 0.0)
    down_3d = (0.0, -math.sin(rad), math.cos(rad))
    proj_decal(
        c, pos, nrm, rgba_img,
        center=center, right_3d=right_3d, down_3d=down_3d, n_dir=n_dir,
        width_m=width_m, height_m=height_m, n_min=n_min,
        mask=mask, depth_max=depth_max, angle_deg=angle_deg,
    )


# ==============================================================================
# Hochaufloesende Vektor- & Motorsport-Grafiken (PIL, 4x supersampled)
# ==============================================================================

def _draw_poly_scaled(draw, pts, cx, cy, s, fill):
    draw.polygon([(cx + x * s, cy + y * s) for x, y in pts], fill=fill)


def draw_maserati_trident(draw, cx, cy, size, color):
    """Authentischer Maserati-Dreizack (gebogene Aeussenzinken mit Widerhaken,
    hoehere Mittelspitze, geschwungener Querbalken, gestufter Sockel)."""
    s = float(size) / 200.0

    # Mittelspitze (hoher Speer mit Rautenspitze & Widerhaken)
    center_prong = [
        (0.0, -104.0),
        (11.0, -78.0),
        (17.5, -62.0),
        (8.0, -64.0),
        (7.5, -48.0),
        (6.8, 36.0),
        (-6.8, 36.0),
        (-7.5, -48.0),
        (-8.0, -64.0),
        (-17.5, -62.0),
        (-11.0, -78.0),
    ]
    _draw_poly_scaled(draw, center_prong, cx, cy, s, color)

    # Linker & rechter geschwungener Aussenzinken mit ausgepraegten Widerhaken
    for sign in (-1.0, 1.0):
        outer_prong = [
            (sign * 54.0, -86.0),
            (sign * 66.0, -56.0),
            (sign * 71.0, -40.0),
            (sign * 61.0, -46.0),
            (sign * 58.0, -24.0),
            (sign * 52.0, 6.0),
            (sign * 42.0, 26.0),
            (sign * 27.0, 36.0),
            (sign * 7.0, 38.0),
            (sign * 7.0, 24.0),
            (sign * 23.0, 22.0),
            (sign * 34.0, 13.0),
            (sign * 41.0, -4.0),
            (sign * 45.0, -28.0),
            (sign * 46.0, -47.0),
            (sign * 36.0, -43.0),
            (sign * 44.0, -62.0),
        ]
        _draw_poly_scaled(draw, outer_prong, cx, cy, s, color)

    # Geschwungener Querbalken mit End-Verzierungen (unter den Zinken)
    crossbar = [
        (-48.0, 33.0),
        (-44.0, 25.0),
        (-36.0, 28.0),
        (36.0, 28.0),
        (44.0, 25.0),
        (48.0, 33.0),
        (44.0, 41.0),
        (34.0, 39.0),
        (-34.0, 39.0),
        (-44.0, 41.0),
    ]
    _draw_poly_scaled(draw, crossbar, cx, cy, s, color)

    # Verjuengter Doppel-Sockel & Fuss
    pedestal = [
        (-13.0, 38.0),
        (13.0, 38.0),
        (9.5, 58.0),
        (16.0, 64.0),
        (16.0, 72.0),
        (24.0, 82.0),
        (26.0, 92.0),
        (-26.0, 92.0),
        (-24.0, 82.0),
        (-16.0, 72.0),
        (-16.0, 64.0),
        (-9.5, 58.0),
    ]
    _draw_poly_scaled(draw, pedestal, cx, cy, s, color)


def draw_tracked_text(draw, cx, cy, text, font, fill, tracking=0.0, anchor='mm'):
    """Zeichnet Text mit praeziser Laufweite (tracking in Pixeln)."""
    widths = []
    for ch in text:
        bb = draw.textbbox((0, 0), ch, font=font)
        widths.append(bb[2] - bb[0])
    total_w = sum(widths) + tracking * max(0, len(text) - 1)
    bb_all = draw.textbbox((0, 0), text, font=font)
    h_all = bb_all[3] - bb_all[1]

    if anchor.startswith('l'):
        x = cx
    elif anchor.startswith('r'):
        x = cx - total_w
    else:
        x = cx - total_w * 0.5

    if anchor.endswith('t'):
        y = cy - bb_all[1]
    elif anchor.endswith('b'):
        y = cy - bb_all[3]
    else:
        y = cy - (bb_all[1] + h_all * 0.5)

    for ch, w in zip(text, widths):
        bb = draw.textbbox((0, 0), ch, font=font)
        draw.text((x - bb[0], y), ch, font=font, fill=fill)
        x += w + tracking


def make_pirelli_logo(fg=(255, 255, 255, 255), bg=None, pad=20):
    """Authentischer PIRELLI-Schriftzug mit dem langgezogenen P-Balken ueber IRELLI."""
    W, H = 1200, 260
    im = Image.new('RGBA', (W, H), bg if bg is not None else (0, 0, 0, 0))
    d = ImageDraw.Draw(im)

    # P-Stamm links (kraeftig, sportlich leicht gestaucht)
    x0 = pad + 26
    y_top = pad + 18
    y_bot = H - pad - 18
    stem_w = 62
    bar_h = 46

    # Linker vertikaler P-Stamm
    d.rectangle([x0, y_top, x0 + stem_w, y_bot], fill=fg)
    # Langer oberer P-Balken ueber das gesamte Wort (bis ganz rechts mit rundem Kopf)
    x_end = W - pad - 24
    d.rounded_rectangle([x0, y_top, x_end, y_top + bar_h], radius=16, fill=fg)
    # P-Schlaufe (Bogen rechts vom Stamm)
    loop_x1 = x0 + 185
    loop_y1 = y_top + 114
    d.rounded_rectangle([x0, y_top, loop_x1, loop_y1], radius=32, fill=fg)
    # Innerer Ausschnitt der P-Schlaufe (transparent oder bg)
    cut = bg if bg is not None else (0, 0, 0, 0)
    d.rounded_rectangle(
        [x0 + stem_w, y_top + bar_h - 6, loop_x1 - 44, loop_y1 - 30],
        radius=12,
        fill=cut,
    )
    # Kleiner weisser Steg unter dem oberen Balken fuer echte PIRELLI-Optik
    # IRELLI in fetter schwerer Blockschrift exakt unter dem langen P-Balken
    f_ir = get_font('ariblk.ttf', 132)
    letters = 'IRELLI'
    x_start = loop_x1 + 14
    x_span = (x_end - 8) - x_start
    # Einzelne Buchstaben leicht breiter skalieren fuer satte PIRELLI-Proportionen
    sub = Image.new('RGBA', (900, 170), (0, 0, 0, 0))
    ds = ImageDraw.Draw(sub)
    draw_tracked_text(ds, 450, 88, letters, f_ir, fg, tracking=18.0, anchor='mm')
    bb = sub.getbbox()
    if bb:
        crop = sub.crop(bb)
        target_w = int(x_span)
        target_h = int(y_bot - (y_top + bar_h + 10))
        crop = crop.resize((target_w, target_h), Image.LANCZOS)
        im.alpha_composite(crop, (int(x_start), int(y_top + bar_h + 10)))

    return im


def make_afcorse_hood_emblem():
    """Riesiges rundes weisses Maserati-Emblem auf der AF-Corse-Haube (Photo 2):
    Obere ~68% reinweisse Flaeche hinter rotem Dreizack, untere ~32% tiefes
    Maserati-Blau mit gestochen scharfem weissem MASERATI-Schriftzug."""
    S = 1024
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    cx, cy = S // 2, S // 2
    r_out = 486
    blue_dark = (8, 34, 96, 255)
    blue_low = (11, 44, 116, 255)
    red_mas = (208, 22, 32, 255)
    white = (250, 251, 253, 255)

    # Aeussere reinweisse Kreisscheibe (volle Deckkraft!) + feiner blauer Innenrand
    d.ellipse([cx - r_out, cy - r_out, cx + r_out, cy + r_out], fill=white)
    d.ellipse([cx - r_out + 8, cy - r_out + 8, cx + r_out - 8, cy + r_out - 8], outline=blue_dark, width=6)

    # Unteres ~32% tiefblaues Segment innerhalb des weissen Aussenrands (per alpha_composite!)
    r_in = r_out - 24
    mask_circ = Image.new('L', (S, S), 0)
    ImageDraw.Draw(mask_circ).ellipse([cx - r_in, cy - r_in, cx + r_in, cy + r_in], fill=255)
    band = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    db = ImageDraw.Draw(band)
    y_split = int(S * 0.675)
    db.rectangle([0, y_split, S, S], fill=blue_dark)
    # Dezente feine weisse Trennlinie unter dem Schriftzug fuer authentische Tiefenwirkung (Photo 2)
    db.rectangle([0, int(S * 0.855), S, int(S * 0.865)], fill=(232, 238, 246, 255))
    db.rectangle([0, int(S * 0.865), S, S], fill=blue_low)
    band_alpha = ImageChops.multiply(band.getchannel('A'), mask_circ)
    band.putalpha(band_alpha)
    im.alpha_composite(band)

    # Grosser roter Maserati-Dreizack auf reinweissem oberem ~68%-Feld
    d = ImageDraw.Draw(im)
    draw_maserati_trident(d, cx, int(S * 0.375), size=480, color=red_mas)

    # Gestochen scharfes weisses Serif-MASERATI im unteren dunkelblauen Segment
    f_mas = get_font('georgiab.ttf', 96)
    draw_tracked_text(d, cx, int(S * 0.765), 'MASERATI', f_mas, white, tracking=12.0, anchor='mm')

    return im


def make_afcorse_side_oval_emblem():
    """Hochformatiges weisses Maserati-Oval hinter dem Seiteneinlass (Photo 1):
    Obere ~68% reinweiss hinter rotem Dreizack, untere ~32% tiefes Maserati-Blau
    mit weissem MASERATI-Schriftzug."""
    W, H = 640, 920
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    blue_dark = (8, 34, 96, 255)
    red_mas = (208, 22, 32, 255)
    white = (250, 251, 253, 255)

    # Reinweisse Oval-Grundflaeche + feiner dunkelblauer Aussenrahmen
    d.ellipse([14, 14, W - 14, H - 14], fill=white, outline=blue_dark, width=10)

    # Unteres ~32% tiefblaues Segment innerhalb eines klaren weissen Oval-Rands
    mask_ov = Image.new('L', (W, H), 0)
    ImageDraw.Draw(mask_ov).ellipse([36, 36, W - 36, H - 36], fill=255)
    band = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    db = ImageDraw.Draw(band)
    y_split = int(H * 0.675)
    db.rectangle([0, y_split, W, H], fill=blue_dark)
    band_alpha = ImageChops.multiply(band.getchannel('A'), mask_ov)
    band.putalpha(band_alpha)
    im.alpha_composite(band)

    d = ImageDraw.Draw(im)
    draw_maserati_trident(d, W // 2, int(H * 0.375), size=435, color=red_mas)
    f_mas = get_font('georgiab.ttf', 58)
    draw_tracked_text(d, W // 2, int(H * 0.765), 'MASERATI', f_mas, white, tracking=5.0, anchor='mm')
    return im


def make_small_trident_emblem(circle_bg=None, trident_color=(210, 24, 34, 255), ring_color=None):
    """Feiner klassischer Maserati-Dreizack fuer die 4 Basis-Lackierungen."""
    S = 512
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    cx, cy = S // 2, S // 2
    if circle_bg is not None:
        d.ellipse([24, 24, S - 24, S - 24], fill=circle_bg)
    if ring_color is not None:
        d.ellipse([24, 24, S - 24, S - 24], outline=ring_color, width=14)
    draw_maserati_trident(d, cx, cy, size=340, color=trident_color)
    return im


def make_tricolore(w=600, h=140):
    """Italienische Tricolore (Gruen | Weiss | Rot)."""
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    w3 = w // 3
    d.rectangle([0, 0, w3, h], fill=(0, 146, 70, 255))
    d.rectangle([w3, 0, 2 * w3, h], fill=(246, 248, 250, 255))
    d.rectangle([2 * w3, 0, w, h], fill=(208, 34, 46, 255))
    return im


def make_german_flag(w=480, h=240):
    """Deutsche Flagge (Schwarz / Rot / Gold) fuer die Vitaphone-Haube (Photos 4-5)."""
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    h3 = h // 3
    d.rectangle([0, 0, w, h3], fill=(16, 16, 18, 255))
    d.rectangle([0, h3, w, 2 * h3], fill=(214, 22, 30, 255))
    d.rectangle([0, 2 * h3, w, h], fill=(248, 206, 16, 255))
    return im


def make_afcorse_plate_33(hood=False):
    """FIA-GT-Startnummerntafel #33 (Photo 1 & 2)."""
    if hood:
        W, H = 760, 520
        im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        d.rounded_rectangle([10, 10, W - 10, H - 10], radius=16, fill=(246, 248, 250, 255), outline=(210, 215, 224, 255), width=6)
        # Italienische Tricolore-Kopfleiste (wie Photo 2!)
        bar_h = 56
        w_in = W - 28
        w3 = w_in // 3
        d.rectangle([14, 14, 14 + w3, 14 + bar_h], fill=(0, 146, 70, 255))
        d.rectangle([14 + w3, 14, 14 + 2 * w3, 14 + bar_h], fill=(248, 248, 250, 255))
        d.rectangle([14 + 2 * w3, 14, W - 14, 14 + bar_h], fill=(208, 34, 46, 255))
        # Kleines FIA GT im weissen Kopffeld
        f_sm = get_font('arialbd.ttf', 34)
        draw_tracked_text(d, W // 2, 14 + bar_h // 2, 'FIA GT', f_sm, (26, 30, 38, 255), tracking=3.0)
        # Breite, fette rote 33
        sub = Image.new('RGBA', (620, 420), (0, 0, 0, 0))
        ds = ImageDraw.Draw(sub)
        f_num = get_font('ariblk.ttf', 340)
        draw_tracked_text(ds, 310, 210, '33', f_num, (214, 24, 34, 255), tracking=12.0)
        bb = sub.getbbox()
        if bb:
            cr = sub.crop(bb).resize((W - 110, H - bar_h - 86), Image.LANCZOS)
            im.alpha_composite(cr, (55, bar_h + 44))
        return im
    else:
        # Tuer-Kombination: Italienische Tricolore direkt ueber weisser #33-Tafel (Photo 1)
        W, H = 680, 620
        im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        flag_h = 136
        # Obere Tricolore-Banderole (etwas breiter als Tafel wie Photo 1)
        w3 = W // 3
        d.rectangle([0, 0, w3, flag_h], fill=(0, 146, 70, 255))
        d.rectangle([w3, 0, 2 * w3, flag_h], fill=(246, 248, 250, 255))
        d.rectangle([2 * w3, 0, W, flag_h], fill=(208, 34, 46, 255))
        # Weisse Quadrat-Tafel direkt darunter
        pad_x = 34
        y0 = flag_h + 12
        d.rounded_rectangle([pad_x, y0, W - pad_x, H - 10], radius=14, fill=(246, 248, 250, 255), outline=(210, 214, 222, 255), width=5)
        f_num = get_font('ariblk.ttf', 350)
        sub = Image.new('RGBA', (600, 420), (0, 0, 0, 0))
        ds = ImageDraw.Draw(sub)
        draw_tracked_text(ds, 300, 210, '33', f_num, (212, 24, 34, 255), tracking=10.0)
        bb = sub.getbbox()
        if bb:
            cr = sub.crop(bb).resize((W - 2 * pad_x - 76, H - y0 - 82), Image.LANCZOS)
            im.alpha_composite(cr, (pad_x + 38, y0 + 36))
        return im


def make_afcorse_90_badge():
    """Kleines weisses Maserati-90-Jubilaeums-Emblem fuer rechten Kotfluegel (Photo 2)."""
    W, H = 480, 220
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    w = (245, 248, 252, 255)
    d.rounded_rectangle([14, 22, W - 14, H - 22], radius=60, outline=w, width=10)
    f1 = get_font('georgiab.ttf', 52)
    f2 = get_font('georgiab.ttf', 72)
    draw_tracked_text(d, W // 2, 74, 'MASERATI', f1, w, tracking=6.0)
    draw_tracked_text(d, W // 2, 148, '90', f2, w, tracking=8.0)
    return im


def make_maserati_wordmark(color=(248, 250, 252, 255), with_tridents=False, W=1600, H=260, font_size=132, tracking=28.0):
    """Klassischer Maserati-Serifenschriftzug (optional mit Dreizack links/rechts)."""
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f = get_font('georgiab.ttf', font_size)
    draw_tracked_text(d, W // 2, H // 2, 'MASERATI', f, color, tracking=tracking, anchor='mm')
    if with_tridents:
        draw_maserati_trident(d, int(W * 0.115), H // 2, size=int(H * 0.72), color=color)
        draw_maserati_trident(d, int(W * 0.885), H // 2, size=int(H * 0.72), color=color)
    return im


def make_vitaphone_logo(
    vita_rgb=(32, 214, 212),
    phone_rgb=(248, 250, 252),
    subtitle=None,
    W=1600,
    H=520,
    compact=False,
):
    """Authentisches Vitaphone-Logo (Photos 3-5):
    - 'vita' extra-fett gedrungen in Tuerkis (oder Schwarz auf Tuerkis)
    - Doppel-Funkwelle / Swoosh geschwungen ueber dem 'a'
    - 'phone' schlank, hoch und gestochen scharf in Weiss
    - Optional darunter: 'Telemedizin · Notfallservice'
    """
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    vc = (*vita_rgb, 255)
    pc = (*phone_rgb, 255)

    y_main = int(H * (0.48 if subtitle else 0.56))
    # 'vita' breit-fett rendern und leicht kondensieren (authentische Vitaphone-Proportion!)
    f_vita = get_font('ariblk.ttf', 220 if not compact else 240)
    s_vita = Image.new('RGBA', (800, 320), (0, 0, 0, 0))
    dv = ImageDraw.Draw(s_vita)
    draw_tracked_text(dv, 400, 180, 'vita', f_vita, vc, tracking=-10.0)
    bb_v = s_vita.getbbox()
    crop_v = s_vita.crop(bb_v)
    vw_t = int(W * (0.37 if not compact else 0.40))
    vh_t = int(H * (0.46 if subtitle else 0.54))
    crop_v = crop_v.resize((vw_t, vh_t), Image.LANCZOS)

    # 'phone' schlank & hoch (Arial regular / Bahnschrift, schmaler Strich!)
    f_phone = get_font('arial.ttf', 235 if not compact else 255)
    s_phone = Image.new('RGBA', (1000, 360), (0, 0, 0, 0))
    dp = ImageDraw.Draw(s_phone)
    draw_tracked_text(dp, 500, 180, 'phone', f_phone, pc, tracking=-8.0)
    bb_p = s_phone.getbbox()
    crop_p = s_phone.crop(bb_p)
    pw_t = int(W * (0.52 if not compact else 0.53))
    ph_t = int(vh_t * 1.24)  # 'p' Unterlaenge + 'h' Oberlaenge
    crop_p = crop_p.resize((pw_t, ph_t), Image.LANCZOS)

    total_w = vw_t + pw_t + 10
    x0 = (W - total_w) // 2
    y_vita = y_main - int(vh_t * 0.52)
    # Grundlinie angleichen: 'phone' hat 'p'-Unterlaenge (~22%) und 'h'-Oberlaenge (~22%)
    y_phone = y_vita - int(vh_t * 0.04)

    im.alpha_composite(crop_v, (x0, y_vita))
    im.alpha_composite(crop_p, (x0 + vw_t + 8, y_phone))

    # Markanter geschwungener Doppel-Swoosh / Pulswelle ueber dem 'a' von 'vita' (Photos 4 & 5!)
    a_cx = x0 + int(vw_t * 0.87)
    a_top = y_vita - int(vh_t * 0.06)
    # Grosser aeusserer Bogen (nach rechts ueber das 'p' ziehend)
    arc1_pts = []
    for k in range(36):
        t = k / 35.0
        ang = math.radians(205.0 + t * 140.0)
        rx = vw_t * 0.34
        ry = vh_t * 0.40
        px = a_cx + math.cos(ang) * rx
        py = a_top + ry * 0.52 + math.sin(ang) * ry
        arc1_pts.append((px, py))
    # Variable Dicke als Polygon (spitz an den Enden, satt in der Mitte)
    def draw_tapered_arc(pts, max_w, col):
        arr = np.asarray(pts, dtype=np.float64)
        tg = np.gradient(arr, axis=0)
        nv = np.stack([-tg[:, 1], tg[:, 0]], axis=1)
        nv /= np.linalg.norm(nv, axis=1, keepdims=True) + 1e-9
        tt = np.linspace(0.0, 1.0, len(arr))
        hw = (max_w * 0.5) * (np.sin(tt * math.pi) ** 0.72)
        poly = np.vstack([arr + nv * hw[:, None], (arr - nv * hw[:, None])[::-1]])
        d.polygon([tuple(q) for q in poly], fill=col)

    draw_tapered_arc(arc1_pts, max_w=vh_t * 0.145, col=vc)

    # Zweiter kleinerer innerer konzentrischer Bogen direkt darunter (wie auf Photo 5!)
    arc2_pts = []
    for k in range(30):
        t = k / 29.0
        ang = math.radians(212.0 + t * 126.0)
        rx = vw_t * 0.21
        ry = vh_t * 0.24
        px = a_cx - vw_t * 0.02 + math.cos(ang) * rx
        py = a_top + ry * 0.92 + math.sin(ang) * ry
        arc2_pts.append((px, py))
    draw_tapered_arc(arc2_pts, max_w=vh_t * 0.095, col=vc)

    if subtitle:
        f_sub = get_font('arialbd.ttf', 62)
        sub_im = Image.new('RGBA', (1400, 110), (0, 0, 0, 0))
        ds = ImageDraw.Draw(sub_im)
        draw_tracked_text(ds, 700, 55, subtitle, f_sub, pc, tracking=2.0)
        bb_s = sub_im.getbbox()
        if bb_s:
            cs = sub_im.crop(bb_s)
            sw = int(total_w * 0.80)
            sh = int(H * 0.145)
            cs = cs.resize((sw, sh), Image.LANCZOS)
            im.alpha_composite(cs, (x0 + int(total_w * 0.14), y_vita + vh_t + int(H * 0.09)))

    return im


def make_ald_automotive_logo(dark_text=True, endplate=False):
    """Authentisches ALD Automotive Logo (Photos 4 & 5):
    Rot/schwarzes Quadrat-Symbol links + fettes ALD ueber Automotive mit rotem Winkel."""
    W, H = (920, 320) if endplate else (1100, 460)
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)

    red = (224, 22, 36, 255)
    blk = (16, 18, 22, 255)
    wht = (248, 250, 252, 255)
    txt = (18, 22, 28, 255) if dark_text else wht

    if endplate:
        # Kompaktes Seitenlayout fuer Fluegel-Endplatte (Photo 5)
        sq = 200
        sx, sy = 36, (H - sq) // 2
        d.rectangle([sx - 8, sy - 8, sx + sq + 8, sy + sq + 8], fill=wht)
        d.rectangle([sx, sy, sx + sq, sy + sq // 2 - 4], fill=red)
        d.rectangle([sx, sy + sq // 2 + 4, sx + sq, sy + sq], fill=blk)
        tx = sx + sq + 42
        f_ald = get_font('arialbd.ttf', 150)
        d.text((tx, sy - 14), 'ALD', font=f_ald, fill=txt)
        # Kleiner roter Winkel + Automotive
        ay = sy + 148
        d.polygon([(tx, ay + 6), (tx + 34, ay + 6), (tx + 34, ay + 46), (tx + 24, ay + 46), (tx + 24, ay + 16), (tx, ay + 16)], fill=red)
        f_auto = get_font('arialbd.ttf', 72)
        d.text((tx + 46, ay - 6), 'Automotive', font=f_auto, fill=txt)
    else:
        # Fronthauben-Layout (Photos 4 & 5): Quadrat links, fettes ALD + Automotive rechts/darunter
        sq = 240
        sx, sy = 36, 48
        # Leichter Rahmen um Quadrat
        d.rectangle([sx, sy, sx + sq, sy + sq // 2 - 6], fill=red)
        d.rectangle([sx, sy + sq // 2 + 6, sx + sq, sy + sq], fill=blk)

        tx = sx + sq + 56
        # Breites markantes ALD
        s_ald = Image.new('RGBA', (700, 240), (0, 0, 0, 0))
        da = ImageDraw.Draw(s_ald)
        f_ald = get_font('arialbd.ttf', 200)
        draw_tracked_text(da, 350, 120, 'ALD', f_ald, txt, tracking=24.0)
        bb = s_ald.getbbox()
        if bb:
            ca = s_ald.crop(bb).resize((680, 195), Image.LANCZOS)
            im.alpha_composite(ca, (tx, sy + 20))

        # Automotive mit rotem Winkel darunter
        ay = sy + sq + 28
        ax0 = sx + 220
        d.polygon([(ax0, ay + 8), (ax0 + 54, ay + 8), (ax0 + 54, ay + 68), (ax0 + 38, ay + 68), (ax0 + 38, ay + 24), (ax0, ay + 24)], fill=red)
        f_auto = get_font('arialbd.ttf', 112)
        draw_tracked_text(d, ax0 + 76, ay + 42, 'Automotive', f_auto, txt, tracking=6.0, anchor='lm')

    return im


def make_vitaphone_plate_2(red_num=True):
    """Hochformatige weisse FIA-GT-Startnummerntafel #2 (Photo 5)."""
    W, H = 560, 720
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([12, 12, W - 12, H - 12], radius=16, fill=(246, 248, 250, 255), outline=(210, 214, 222, 255), width=6)
    # Feiner FIA-GT / GT1 Header oben
    f_hdr = get_font('arialbd.ttf', 54)
    draw_tracked_text(d, W // 2, 74, 'FIA GT', f_hdr, (36, 40, 48, 255), tracking=6.0)
    d.line([48, 114, W - 48, 114], fill=(180, 186, 194, 255), width=4)
    # Grosse markante rote (oder schwarze) 2
    num_col = (214, 22, 34, 255) if red_num else (18, 20, 24, 255)
    sub = Image.new('RGBA', (460, 520), (0, 0, 0, 0))
    ds = ImageDraw.Draw(sub)
    f_num = get_font('impact.ttf', 470)
    draw_tracked_text(ds, 230, 260, '2', f_num, num_col)
    bb = sub.getbbox()
    if bb:
        cr = sub.crop(bb).resize((W - 190, 455), Image.LANCZOS)
        im.alpha_composite(cr, (95, 138))
    # Feine Fusszeile FIA GT CHAMPIONSHIP
    f_ft = get_font('arialbd.ttf', 34)
    draw_tracked_text(d, W // 2, H - 56, 'FIA GT CHAMPIONSHIP', f_ft, (42, 46, 54, 255), tracking=2.0)
    return im


def make_vitaphone_hood_plate_2():
    """Kompakte weisse #2-Haubentafel (Photos 4 & 5)."""
    W, H = 560, 480
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([12, 12, W - 12, H - 12], radius=14, fill=(246, 248, 250, 255))
    sub = Image.new('RGBA', (480, 420), (0, 0, 0, 0))
    ds = ImageDraw.Draw(sub)
    f_num = get_font('ariblk.ttf', 360)
    draw_tracked_text(ds, 240, 210, '2', f_num, (20, 22, 26, 255))
    bb = sub.getbbox()
    if bb:
        cr = sub.crop(bb).resize((W - 150, H - 110), Image.LANCZOS)
        im.alpha_composite(cr, (75, 55))
    return im


def make_sangari_logo():
    """Sangari-Logo fuer die tuerkise Motorhauben-Tropfenflanke (Photo 3)."""
    W, H = 760, 260
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    dark = (14, 24, 48, 255)
    # Kleines rundes Wirbel-Signet ueber dem Wort
    d.ellipse([348, 16, 412, 80], outline=dark, width=10)
    d.ellipse([366, 34, 394, 62], fill=dark)
    f = get_font('georgiab.ttf', 124)
    draw_tracked_text(d, W // 2, 168, 'Sangari', f, dark, tracking=4.0)
    return im


def make_text_badge(text, font_name='arialbd.ttf', size=110, fg=(248, 250, 252, 255), box=False, box_border=10, tracking=4.0, italic_shear=0.0):
    """Erzeugt gestochen scharfen Sponsor-Schriftzug (optional gerahmt/kursiv)."""
    W, H = 900, 220
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f = get_font(font_name, size)
    draw_tracked_text(d, W // 2, H // 2, text, f, fg, tracking=tracking)
    bb = im.getbbox()
    if not bb:
        return im
    pad = 28 if box else 14
    cr = im.crop((max(0, bb[0] - pad), max(0, bb[1] - pad), min(W, bb[2] + pad), min(H, bb[3] + pad)))
    if box:
        dc = ImageDraw.Draw(cr)
        cw, ch = cr.size
        dc.rectangle([4, 4, cw - 5, ch - 5], outline=fg, width=box_border)
    if abs(italic_shear) > 1e-4:
        cw, ch = cr.size
        shift = int(abs(italic_shear) * ch)
        cr = cr.transform(
            (cw + shift, ch),
            Image.AFFINE,
            (1.0, italic_shear, -shift * 0.5, 0.0, 1.0, 0.0),
            resample=Image.BICUBIC,
        )
    return cr


def make_forno_dasolo_logo():
    """FORNO d'ASOLO Logo auf der schwarzen Frontkotfluegel-Ecke (Photos 4 & 5)."""
    W, H = 720, 320
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    w = (248, 250, 252, 255)
    f1 = get_font('georgiab.ttf', 112)
    f2 = get_font('georgiab.ttf', 92)
    draw_tracked_text(d, W // 2, 100, 'FORNO', f1, w, tracking=10.0)
    # Kleines Sonnen-/Weizen-Ornament ueber dem mittleren O
    d.ellipse([W // 2 - 44, 56, W // 2 + 44, 144], outline=w, width=7)
    draw_tracked_text(d, W // 2, 224, "d'ASOLO", f2, w, tracking=8.0)
    return im


def make_galp_logo():
    """galp Logo mit warmem orange-weissem Flammenpunkt (Photo 3)."""
    W, H = 560, 220
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # Orange-weisser Kreis/Flamme links
    d.ellipse([26, 42, 158, 174], fill=(238, 104, 24, 255))
    d.ellipse([52, 66, 134, 148], fill=(252, 206, 52, 255))
    d.ellipse([76, 86, 114, 124], fill=(248, 250, 252, 255))
    f = get_font('arialbd.ttf', 142)
    draw_tracked_text(d, 355, 114, 'galp', f, (248, 250, 252, 255), tracking=2.0)
    return im


def make_liqui_moly_logo():
    """Kompaktes LIQUI MOLY Kasten-Logo fuer den unteren Schweller (Photo 5)."""
    W, H = 360, 220
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    w = (248, 250, 252, 255)
    d.rectangle([10, 10, W - 10, H - 10], outline=w, width=10)
    d.line([14, H // 2, W - 14, H // 2], fill=w, width=6)
    f = get_font('impact.ttf', 78)
    draw_tracked_text(d, W // 2, H // 4 + 4, 'LIQUI', f, w, tracking=5.0)
    draw_tracked_text(d, W // 2, 3 * H // 4 - 2, 'MOLY', f, w, tracking=5.0)
    return im


def make_vitaphone_rocker_strip():
    """Saubere weisse Sponsoren-Zeile entlang des schwarzen Schwellers (Photo 5)."""
    W, H = 2200, 160
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    w = (240, 244, 248, 255)
    f_b = get_font('arialbd.ttf', 62)
    f_i = get_font('georgiai.ttf', 64)
    items = [
        (210, 'EASYRENT', f_b),
        (640, 'LAVAZZA', f_b),
        (1080, 'Vetroresina', f_i),
        (1520, 'MICHELIN', f_b),
    ]
    for cx, txt, fnt in items:
        draw_tracked_text(d, cx, H // 2, txt, fnt, w, tracking=3.0)
    lm = make_liqui_moly_logo().resize((220, 134), Image.LANCZOS)
    im.alpha_composite(lm, (1860, 13))
    return im


def make_vitaphone_rear_stack():
    """Gestapelte weisse Sponsoren hinter dem Hinterrad (Photos 3-5):
    Agrimaster, VITARELLI GLASS, KESSEL, galp, MEDION."""
    W, H = 680, 920
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    w = (244, 246, 250, 255)

    # 1. Agrimaster
    ag = make_text_badge('Agrimaster', 'arialbi.ttf', 92, w, tracking=1.0)
    ag = ag.resize((520, 118), Image.LANCZOS)
    im.alpha_composite(ag, ((W - 520) // 2, 24))

    # 2. VITARELLI GLASS (gerahmt)
    vg_box = Image.new('RGBA', (540, 150), (0, 0, 0, 0))
    dv = ImageDraw.Draw(vg_box)
    dv.rectangle([8, 8, 532, 142], outline=w, width=8)
    draw_tracked_text(dv, 270, 52, 'VITARELLI', get_font('impact.ttf', 64), w, tracking=6.0)
    draw_tracked_text(dv, 270, 110, 'GLASS', get_font('arialbd.ttf', 46), w, tracking=14.0)
    im.alpha_composite(vg_box, ((W - 540) // 2, 184))

    # 3. KESSEL
    ks = make_text_badge('KESSEL', 'ariblk.ttf', 84, w, tracking=6.0)
    ks = ks.resize((440, 108), Image.LANCZOS)
    im.alpha_composite(ks, ((W - 440) // 2 + 24, 382))
    d.rectangle([58, 396, 136, 474], outline=w, width=9)
    d.line([74, 412, 120, 458], fill=w, width=8)

    # 4. galp
    gp = make_galp_logo().resize((430, 168), Image.LANCZOS)
    im.alpha_composite(gp, ((W - 430) // 2, 534))

    # 5. MEDION
    md = make_text_badge('MEDION', 'ariblk.ttf', 88, w, tracking=10.0)
    md = md.resize((480, 106), Image.LANCZOS)
    im.alpha_composite(md, ((W - 480) // 2, 748))

    return im


# ==============================================================================
# Gemeinsame 3D-Zonen & Carbon/AO-Veredelung
# ==============================================================================

def zonen(pos, nrm):
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    nx, ny, nz = nrm[:, 0], nrm[:, 1], nrm[:, 2]
    ax = np.abs(x)
    T = {'x': x, 'y': y, 'z': z, 'ax': ax, 'nx': nx, 'ny': ny, 'nz': nz}

    # Heckfluegel (exakte Mesh-Bounds: |X|<=0.815, Y in [0.885, 1.052], Z in [-2.732, -2.184])
    T['fluegel'] = (z < -2.12) & (y > 0.87)
    # FIX: Endplatten liegen bei |X| in [0.810, 0.815] (altes ax > 0.87 traf 0 Dreiecke!)
    T['endplatte'] = T['fluegel'] & (ax > 0.79)
    T['endplatte_aussen'] = T['endplatte'] & ((nx * np.sign(x)) > 0.45)
    T['fluegel_blatt'] = T['fluegel'] & ~T['endplatte']
    T['fluegel_oben'] = T['fluegel_blatt'] & (ny > 0.25)
    # Heckfluegel-Stuetzen unter dem Blatt
    T['stuetzen'] = (z < -2.15) & (z > -2.65) & (y > 0.69) & (y <= 0.92) & (ax > 0.46) & (ax < 0.60)

    # Carbon-Unterkante: Frontsplitter, flache Schwellerlippe, Front-Canards, Heckdiffusor
    T['canards'] = (z > 1.55) & (z < 1.85) & (ax > 0.88) & (y > 0.11) & (y < 0.28)
    T['unten'] = (
        (y < 0.125)
        | ((z > 2.02) & (y < 0.145))
        | ((z < -2.28) & (y < 0.24))
    )

    # Dach & Mittelmotor-Lufthutze
    T['dach'] = (y > 0.86) & (z > -0.82) & (z < 0.38) & (ax < 0.64)

    # Spiegelgehaeuse (Kappe vs Stiel praezise getrennt aus Mesh-Probe!)
    T['spiegel_kappe'] = (ax > 0.742) & (y > 0.742) & (z > 0.30) & (z < 0.53)
    T['spiegel_stiel'] = (ax > 0.67) & (y > 0.66) & (y <= 0.76) & (z > 0.18) & (z < 0.68) & ~T['spiegel_kappe']
    T['spiegel'] = T['spiegel_kappe'] | ((ax > 0.75) & (y > 0.70) & (z > 0.25) & (z < 0.55))

    # Seite (Flanke / Tuer / Kotfluegel)
    T['seite'] = (ax > 0.62) & (np.abs(nx) > 0.28) & ~T['fluegel']
    T['oben'] = (ny > 0.35) & ~T['fluegel'] & ~T['unten']
    T['front'] = (z > 1.75) & ~T['unten']
    T['heck'] = (z < -2.08) & ~T['fluegel']

    # Tiefe Lueftungsschlitze / Kiemen auf Fronthaube & Motordeck (nur echte Innenwaende)
    T['kiemen'] = (
        ((z > 1.15) & (z < 1.90) & (ax > 0.14) & (ax < 0.58) & (ny < 0.12) & (y > 0.42))
        | ((z < -0.92) & (z > -2.18) & (ax < 0.56) & (ny < 0.14) & (y > 0.64) & ~T['fluegel'])
    )
    return T


def carbon_weave(T, base=CARBON, contrast=4.0):
    """Feines diagonales 2x2-Twill-Carbonmuster in 3D-Weltkoordinaten."""
    u = np.floor((T['x'] + T['y'] * 0.6) * 85.0)
    v = np.floor((T['z'] - T['y'] * 0.6) * 85.0)
    twill = (((u + v) % 4) < 2).astype(np.float32) * contrast
    return base[None, :] + twill[:, None]


def apply_ao(c, T, strength=0.14):
    ao = np.clip((1.0 - strength) + strength * np.clip((T['y'] - 0.08) / 0.26, 0.0, 1.0), 1.0 - strength, 1.0)
    c *= ao[:, None]
    return c


def carbon_und_ao(c, T, carbon_mask=None):
    c = apply_ao(c, T)
    carb = (T['unten'] | T['fluegel_blatt'] | T['stuetzen'] | T['kiemen']) if carbon_mask is None else carbon_mask
    cw = carbon_weave(T)
    c[carb] = cw[carb]
    return np.clip(c, 0, 255).astype(np.uint8)


# ==============================================================================
# HERO-LACKIERUNG 1: AF CORSE #33 (Photos 0-2, 2048x2048)
# ==============================================================================

def farbe_afcorse(pos, nrm):
    """AF Corse #33 Maserati MC12 GT1 (Blu Mediterraneo, Photos 0-2)."""
    T = zonen(pos, nrm)
    x, y, z, ax, nx, ny = T['x'], T['y'], T['z'], T['ax'], T['nx'], T['ny']
    c = np.empty((len(x), 3), np.float32)

    # Tiefes metallisches Maserati Blu Mediterraneo ueber die GESAMTE Karosserie
    # (KEINE weissen Schweller, KEINE Mittelstreifen!)
    sheen = np.clip((ny + 0.15) / 1.15, 0.0, 1.0)[:, None]
    c[:] = BLAU_AF_TIEF * (1.0 - sheen) + BLAU_AF * sheen
    hi = np.clip((ny - 0.65) / 0.35, 0.0, 1.0)[:, None]
    c = c * (1.0 - 0.22 * hi) + BLAU_AF_HELL * (0.22 * hi)

    # Subtile AO am ganz unteren Schweller
    c = apply_ao(c, T, strength=0.12)

    # Carbon-Aero: Splitter, flache Unterlippe, Canards, Diffusor, Kiemen, Fluegelstuetzen,
    # Heckfluegel-Blatt & Endplatten
    carb = T['unten'] | T['canards'] | T['fluegel'] | T['stuetzen'] | T['kiemen']
    cw = carbon_weave(T, base=np.array([21.0, 23.0, 27.0], np.float32), contrast=4.5)
    c[carb] = cw[carb]

    # Charakteristische bernstein-/orangefarbene Vorder- & Unterkante an den Carbon-Endplatten (Photo 0!)
    ep_trim = T['endplatte'] & (
        (z > -2.265)
        | ((z > -2.55) & (y < 0.940))
        | ((z > -2.35) & (y > 1.036))
    )
    c[ep_trim] = AMBER_KANTE

    # Spiegel voll in Maserati Blu Mediterraneo (Photo 2)
    c[T['spiegel']] = BLAU_AF

    # --- Hochaufloesende Decals (Photos 0-2) ---
    paint_ok = ~T['kiemen'] & ~T['unten'] & ~T['fluegel'] & ~T['canards']

    # 1. Fronthaube: riesiges zentriertes weisses rundes Maserati-Dreizack-Emblem (Photo 2)
    hood_emblem = make_afcorse_hood_emblem()
    proj_top_front(
        c, pos, nrm, hood_emblem,
        center=(0.0, 0.565, 1.84), tilt_deg=20.0,
        width_m=0.52, height_m=0.52, n_min=0.45,
        mask=paint_ok & (ax < 0.44) & (z > 1.50) & (z < 2.16),
    )

    # 2. Obere Fronthaube nahe Scheibe: weisse FIA-GT #33 Tafel mit roter 33 + Tricolore-Kopf (Photo 2)
    plate_hood = make_afcorse_plate_33(hood=True)
    proj_top_front(
        c, pos, nrm, plate_hood,
        center=(0.0, 0.695, 1.33), tilt_deg=11.0,
        width_m=0.58, height_m=0.39, n_min=0.45,
        mask=paint_ok & (ax < 0.44) & (z > 1.02) & (z < 1.56),
    )

    # 3. Frontnase unter Dreizack: breites fettes weisses PIRELLI-Banner (Photo 2)
    pirelli_w = make_pirelli_logo(fg=(248, 250, 252, 255))
    proj_top_front(
        c, pos, nrm, pirelli_w,
        center=(0.0, 0.405, 2.25), tilt_deg=44.0,
        width_m=0.92, height_m=0.185, n_min=0.32,
        mask=paint_ok & (ax < 0.56) & (z > 2.08) & (y > 0.25),
    )

    # 4. Linker Frontkotfluegel (+X, rechts im Frontfoto 2): italienische Tricolore
    tri = make_tricolore(600, 260)
    proj_top_front(
        c, pos, nrm, tri,
        center=(0.56, 0.535, 1.98), tilt_deg=26.0,
        width_m=0.25, height_m=0.115, n_min=0.35,
        mask=paint_ok & (x > 0.36) & (x < 0.78) & (z > 1.80) & (z < 2.18),
        angle_deg=-6.0,
    )

    # 5. Rechter Frontkotfluegel (-X, links im Frontfoto 2): kleines Maserati-90-Abzeichen
    badge90 = make_afcorse_90_badge()
    proj_top_front(
        c, pos, nrm, badge90,
        center=(-0.56, 0.535, 1.98), tilt_deg=26.0,
        width_m=0.23, height_m=0.105, n_min=0.35,
        mask=paint_ok & (x < -0.36) & (x > -0.78) & (z > 1.80) & (z < 2.18),
        angle_deg=6.0,
    )

    # 6. Beide aeusseren unteren Frontkotfluegel-Ecken: weisses PIRELLI (Photos 1 & 2)
    for side in (-1, 1):
        proj_side(
            c, pos, nrm, pirelli_w, side=side,
            z_center=1.84, y_center=0.285, width_m=0.38, height_m=0.095,
            n_min=0.35, mask=paint_ok & (z > 1.56) & (z < 2.12) & (y > 0.16) & (y < 0.44),
            x_ref=0.89,
        )

    # 7. Beide Tueren: italienische Tricolore direkt ueber weisser #33-Tafel (Photo 1)
    plate_door = make_afcorse_plate_33(hood=False)
    for side in (-1, 1):
        proj_side(
            c, pos, nrm, plate_door, side=side,
            z_center=0.12, y_center=0.455, width_m=0.52, height_m=0.47,
            n_min=0.42, mask=paint_ok & (z > -0.34) & (z < 0.64) & (y > 0.17) & (y < 0.72),
            x_ref=0.93,
        )

    # 8. Beide Seiten hinter dem Lufteinlass / vor dem Hinterrad: hohes weisses Maserati-Oval (Photo 1)
    side_oval = make_afcorse_side_oval_emblem()
    for side in (-1, 1):
        proj_side(
            c, pos, nrm, side_oval, side=side,
            z_center=-1.03, y_center=0.43, width_m=0.26, height_m=0.37,
            n_min=0.45, mask=paint_ok & (z > -1.24) & (z < -0.82) & (y > 0.18) & (y < 0.70),
            x_ref=0.98,
        )

    # 9. Heckfluegel-Blatt Oberseite: grosses weisses MASERATI ueber volle Breite (Photos 1 & 2)
    mas_wing = make_maserati_wordmark(color=(248, 250, 252, 255), with_tridents=False, W=1800, H=280, font_size=156, tracking=34.0)
    proj_top_front(
        c, pos, nrm, mas_wing,
        center=(0.0, 1.008, -2.515), tilt_deg=15.0,
        width_m=1.46, height_m=0.22, n_min=0.35,
        mask=T['fluegel_oben'] & (ax < 0.79),
        depth_max=0.25,
    )

    return np.clip(c, 0, 255).astype(np.uint8)


# ==============================================================================
# HERO-LACKIERUNG 2: VITAPHONE #2 (Photos 3-5, 2048x2048)
# ==============================================================================

def farbe_vitaphone(pos, nrm):
    """Vitaphone Racing Team #2 Maserati MC12 GT1 (Photos 3-5)."""
    T = zonen(pos, nrm)
    x, y, z, ax, nx, ny = T['x'], T['y'], T['z'], T['ax'], T['nx'], T['ny']
    c = np.empty((len(x), 3), np.float32)

    # Grundfarbe: Tiefes Hochglanz-Schwarz ueber Frontkotfluegel, Tueren, Flanken, Heckkotfluegel & Heck
    c[:] = SCHWARZ_VITA

    # --- Authentische Vitaphone-Tuerkis-Aufteilung (Photos 3-5) ---
    # 1. Vorderer Nasen- & Haubenkeil sauber entlang der Kiemen-/Kotfluegel-Talfurche:
    #    - an der Frontnase (z > 2.15): zwischen den Scheinwerfern (|x| <= 0.455), auch unten an der Mittel-Lippe
    #    - entlang der Haube (z in [0.85, 2.15]): sauber im Tal bei |x| = 0.455..0.520 (laesst Kotfluegel & Kiemen schwarz!)
    x_hood_lim = (
        0.455
        + 0.045 * np.clip((2.05 - z) / 0.90, 0.0, 1.0)
        + 0.055 * np.clip((1.15 - z) / 0.40, 0.0, 1.0)
    )
    tuerkis_haube = (z >= 0.70) & (ax < x_hood_lim) & (y > 0.14)
    # Schmale tuerkise Mittel-Kinnleiste unter dem Frontgrill (Photo 4)
    tuerkis_kinn = (z > 2.26) & (ax < 0.43) & (y > 0.10) & (y <= 0.16)

    # 2. Komplettes Dach, Lufthutze, A-Saeulen und Seitenfenster-Kabinenrahmen bis zur Guertellinie (Y > 0.722)
    tuerkis_kabine = (
        (z >= -0.76)
        & (z <= 0.76)
        & (y > 0.722)
        & (ax < 0.735)
        & ~T['spiegel']
    )

    # 3. Spitz zulaufender tuerkiser Tropfen ueber die erhoehte Motorhaube (z von -0.72 bis -2.38, Photo 3 & 4!)
    t_td = np.clip((-0.72 - z) / 1.66, 0.0, 1.0)
    x_td_lim = 0.61 * (np.maximum(0.0, 1.0 - t_td) ** 0.90)
    tuerkis_deck = (
        (z < -0.72)
        & (z > -2.38)
        & (ax < x_td_lim)
        & (y > 0.675)
        & ~T['fluegel']
        & ~T['stuetzen']
    )

    ist_tuerkis = (tuerkis_haube | tuerkis_kinn | tuerkis_kabine | tuerkis_deck) & ~T['unten'] & ~T['fluegel']
    # Subtile 3D-Metallic-Modulation auf Tuerkis
    t_sheen = np.clip((ny + 0.1) / 1.1, 0.0, 1.0)[:, None]
    c_tuerkis = TUERKIS_VITA_TIEF * (1.0 - t_sheen) + TUERKIS_VITA * t_sheen
    t_hi = np.clip((ny - 0.65) / 0.35, 0.0, 1.0)[:, None]
    c_tuerkis = c_tuerkis * (1.0 - 0.30 * t_hi) + TUERKIS_VITA_HELL * (0.30 * t_hi)
    c[ist_tuerkis] = c_tuerkis[ist_tuerkis]

    # Spiegelkappen in leuchtendem Neongelb, Spiegelstiele tiefschwarz (Photos 4 & 5!)
    c[T['spiegel_stiel']] = SCHWARZ_VITA
    c[T['spiegel_kappe']] = NEONGELB

    # Subtile AO + Carbon auf Splitter, Canards, Diffusor, Kiemen, Stuetzen, Heckfluegel
    c = apply_ao(c, T, strength=0.12)
    carb = T['unten'] | T['canards'] | T['fluegel'] | T['stuetzen'] | T['kiemen']
    cw = carbon_weave(T, base=np.array([18.0, 20.0, 24.0], np.float32), contrast=3.8)
    c[carb] = cw[carb]

    paint_ok = ~T['kiemen'] & ~T['unten'] & ~T['fluegel'] & ~T['canards']

    # --- 1. Fronthaube & Nase (tuerkiser Keil, Photos 4 & 5) ---
    pirelli_w = make_pirelli_logo(fg=(248, 250, 252, 255))
    # Weisses PIRELLI quer ueber die untere tuerkise Nase
    proj_top_front(
        c, pos, nrm, pirelli_w,
        center=(0.0, 0.40, 2.24), tilt_deg=44.0,
        width_m=0.80, height_m=0.165, n_min=0.32,
        mask=paint_ok & ist_tuerkis & (z > 2.08) & (y > 0.24),
    )

    # ALD Automotive (rot/schwarzes Quadrat + dunkles ALD / Automotive) auf mittlerer tuerkiser Haube
    ald_hood = make_ald_automotive_logo(dark_text=True, endplate=False)
    proj_top_front(
        c, pos, nrm, ald_hood,
        center=(0.0, 0.56, 1.85), tilt_deg=21.0,
        width_m=0.68, height_m=0.285, n_min=0.42,
        mask=paint_ok & ist_tuerkis & (z > 1.58) & (z < 2.08),
    )

    # vitaphone auf oberer tuerkiser Haube (dunkles vita + weisses phone, Photos 4 & 5)
    vita_hood = make_vitaphone_logo(vita_rgb=(16, 48, 56), phone_rgb=(248, 250, 252), subtitle=None, compact=True)
    proj_top_front(
        c, pos, nrm, vita_hood,
        center=(0.0, 0.665, 1.49), tilt_deg=14.0,
        width_m=0.62, height_m=0.185, n_min=0.42,
        mask=paint_ok & ist_tuerkis & (z > 1.32) & (z < 1.66),
    )

    # Deutsche Flagge darueber auf oberer Haube (Photos 4 & 5)
    de_flag = make_german_flag()
    proj_top_front(
        c, pos, nrm, de_flag,
        center=(0.04, 0.705, 1.28), tilt_deg=10.0,
        width_m=0.22, height_m=0.11, n_min=0.42,
        mask=paint_ok & ist_tuerkis & (z > 1.15) & (z < 1.38),
    )

    # Leicht schraeg gestellte weisse #2 Haubentafel rechts oben auf der Haube (-X = links in Photo 4 & 5)
    hood_num2 = make_vitaphone_hood_plate_2()
    proj_top_front(
        c, pos, nrm, hood_num2,
        center=(-0.27, 0.70, 1.16), tilt_deg=10.0,
        width_m=0.31, height_m=0.26, n_min=0.40,
        mask=paint_ok & (z > 0.96) & (z < 1.36) & (x < -0.04),
        angle_deg=-14.0,
    )

    # --- 2. Schwarze Frontkotfluegel (beide Seiten, Photos 4 & 5) ---
    forno = make_forno_dasolo_logo()
    toora = make_text_badge('TOORA', 'ariblk.ttf', 100, tracking=2.0, italic_shear=-0.22)
    rap = make_text_badge('RAP', 'ariblk.ttf', 106, tracking=4.0, italic_shear=-0.18)
    ap_logo = make_text_badge('AUDEMARS PIGUET', 'georgiab.ttf', 74, tracking=4.0)

    for side in (-1, 1):
        fender_m = paint_ok & ~ist_tuerkis & (z > 1.42) & (z < 2.22)
        # FORNO d'ASOLO an der vorderen unteren Ecke
        proj_side(
            c, pos, nrm, forno, side=side,
            z_center=2.01, y_center=0.225, width_m=0.28, height_m=0.125,
            n_min=0.28, mask=fender_m & (y > 0.14) & (y < 0.36), x_ref=0.83,
        )
        # TOORA + PIRELLI dahinter auf unterem Kotfluegel vor dem Vorderrad
        proj_side(
            c, pos, nrm, toora, side=side,
            z_center=1.76, y_center=0.275, width_m=0.17, height_m=0.055,
            n_min=0.35, mask=fender_m & (y > 0.18) & (y < 0.36), x_ref=0.90,
        )
        proj_side(
            c, pos, nrm, pirelli_w, side=side,
            z_center=1.60, y_center=0.295, width_m=0.14, height_m=0.042,
            n_min=0.35, mask=fender_m & (y > 0.20) & (y < 0.38), x_ref=0.93,
        )
        # RAP darueber hinter dem Scheinwerfer
        proj_side(
            c, pos, nrm, rap, side=side,
            z_center=1.66, y_center=0.41, width_m=0.16, height_m=0.062,
            n_min=0.35, mask=fender_m & (y > 0.32) & (y < 0.50), x_ref=0.93,
        )
        # AUDEMARS PIGUET oben ueber dem Scheinwerfer auf dem Kotfluegelkamm
        proj_top_front(
            c, pos, nrm, ap_logo,
            center=(side * 0.72, 0.61, 1.68), tilt_deg=24.0,
            width_m=0.22, height_m=0.048, n_min=0.35,
            mask=fender_m & ((x * side) > 0.52) & (y > 0.52),
            angle_deg=-side * 12.0,
        )

    # --- 3. Dach & Motorhauben-Tropfen (Photos 3-5) ---
    # vitaphone quer ueber das tuerkise Dach (Photo 4)
    vita_roof = make_vitaphone_logo(vita_rgb=(16, 22, 28), phone_rgb=(248, 250, 252), subtitle=None, compact=True)
    proj_top_front(
        c, pos, nrm, vita_roof,
        center=(0.0, 1.075, -0.08), tilt_deg=4.0,
        width_m=0.72, height_m=0.22, n_min=0.55,
        mask=paint_ok & ist_tuerkis & (z > -0.45) & (z < 0.26) & (y > 0.96),
    )

    # Sangari auf beiden Seitenflanken des tuerkisen Motorhauben-Tropfens (Photo 3!)
    sangari = make_sangari_logo()
    for side in (-1, 1):
        # Schraege Projektion normal zur Tropfenflanke (+X/+Y links, -X/+Y rechts)
        if side > 0:
            n_flank = _norm3((0.72, 0.68, -0.14))
            r_flank = _norm3((-0.18, 0.0, -0.98))
            d_flank = _norm3(np.cross(r_flank, n_flank))
        else:
            n_flank = _norm3((-0.72, 0.68, -0.14))
            r_flank = _norm3((-0.18, 0.0, 0.98))
            d_flank = _norm3(np.cross(r_flank, n_flank))
        proj_decal(
            c, pos, nrm, sangari,
            center=(side * 0.39, 0.895, -1.24),
            right_3d=r_flank, down_3d=d_flank, n_dir=n_flank,
            width_m=0.44, height_m=0.15, n_min=0.35,
            mask=paint_ok & ist_tuerkis & ((x * side) > 0.16) & (z < -0.82) & (z > -1.78),
            depth_max=0.32,
        )

    # --- 4. Schwarze Tueren & Seitenflanken (beide Seiten, Photos 3-5) ---
    # Grosses Signatur-vitaphone + Telemedizin · Notfallservice ueber die gesamte Tuer
    vita_door = make_vitaphone_logo(
        vita_rgb=(32, 214, 212),
        phone_rgb=(248, 250, 252),
        subtitle='Telemedizin · Notfallservice',
        W=1800, H=620,
    )
    plate_2 = make_vitaphone_plate_2(red_num=True)
    rocker_strip = make_vitaphone_rocker_strip()
    rear_stack = make_vitaphone_rear_stack()

    for side in (-1, 1):
        side_black = paint_ok & ~ist_tuerkis
        # Riesiges vitaphone + Telemedizin · Notfallservice auf der schwarzen Tuer
        proj_side(
            c, pos, nrm, vita_door, side=side,
            z_center=0.16, y_center=0.455, width_m=1.00, height_m=0.355,
            n_min=0.42, mask=side_black & (z > -0.36) & (z < 0.72) & (y > 0.22) & (y < 0.71),
            x_ref=0.93,
        )
        # Hohe weisse FIA-GT-Tafel mit grosser roter '2' hinter dem Einlass vor dem Hinterrad
        proj_side(
            c, pos, nrm, plate_2, side=side,
            z_center=-1.03, y_center=0.475, width_m=0.32, height_m=0.41,
            n_min=0.45, mask=side_black & (z > -1.24) & (z < -0.82) & (y > 0.22) & (y < 0.72),
            x_ref=0.98,
        )
        # Saubere weisse Sponsoren-Reihe am unteren schwarzen Schweller (incl. LIQUI MOLY)
        proj_side(
            c, pos, nrm, rocker_strip, side=side,
            z_center=-0.22, y_center=0.168, width_m=1.78, height_m=0.095,
            n_min=0.35, mask=side_black & (z > -1.20) & (z < 0.74) & (y > 0.11) & (y < 0.24),
            x_ref=0.94,
        )
        # Gestapelte weisse Sponsoren hinter dem Hinterrad (Agrimaster, VITARELLI GLASS, KESSEL, galp, MEDION)
        proj_side(
            c, pos, nrm, rear_stack, side=side,
            z_center=-2.26, y_center=0.385, width_m=0.38, height_m=0.49,
            n_min=0.42, mask=side_black & (z > -2.58) & (z < -1.98) & (y > 0.13) & (y < 0.66),
            x_ref=1.01,
        )

    # --- 5. Heckfluegel-Blatt & Endplatten (Photos 4 & 5) ---
    # Grosses tuerkis+weisses vitaphone ueber die gesamte Heckfluegel-Oberseite
    vita_wing = make_vitaphone_logo(
        vita_rgb=(32, 214, 212),
        phone_rgb=(248, 250, 252),
        subtitle=None,
        W=1800, H=420, compact=True,
    )
    proj_top_front(
        c, pos, nrm, vita_wing,
        center=(0.0, 1.008, -2.515), tilt_deg=15.0,
        width_m=1.50, height_m=0.32, n_min=0.35,
        mask=T['fluegel_oben'] & (ax < 0.79),
        depth_max=0.25,
    )

    # Beide schwarzen Endplatten aussen: rot/schwarzes Quadrat + weisses ALD Automotive (Photos 4 & 5)
    ald_ep = make_ald_automotive_logo(dark_text=False, endplate=True)
    for side in (-1, 1):
        proj_side(
            c, pos, nrm, ald_ep, side=side,
            z_center=-2.455, y_center=0.988, width_m=0.46, height_m=0.115,
            n_min=0.50, mask=T['endplatte_aussen'],
            x_ref=0.815,
        )

    return np.clip(c, 0, 255).astype(np.uint8)


# ==============================================================================
# VEREDELTE BASIS-LACKIERUNGEN (weissblau, schwarzsilber, blaugelb, rotweiss)
# ==============================================================================

def _smoothstep(edge0, edge1, val):
    t = np.clip((val - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def farbe_weissblau(pos, nrm):
    """Klassisches MC12 GT1 Weiss / Blau (Bianco Fuji + Blu Victory) - glatte Uebergaenge & Dreizack."""
    T = zonen(pos, nrm)
    x, y, z, ax = T['x'], T['y'], T['z'], T['ax']
    c = np.empty((len(x), 3), np.float32)
    c[:] = WEISS

    # Durchgaengiger glatter Blu-Victory-Schwung von der Frontlippe ueber die Flanken ins Heck
    # (kein harter Z=2.05-Sprung mehr!)
    grenze_y = (
        0.34
        + 0.12 * _smoothstep(0.60, -1.10, z)
        - 0.08 * _smoothstep(1.30, 2.35, z)
        + 0.14 * _smoothstep(1.90, 2.38, z) * np.clip(1.0 - ax / 0.62, 0.0, 1.0)
    )
    unten_blau = y < grenze_y
    c[unten_blau] = BLAU_CORSE

    # Feine hellblaue Akzentlinie glatt ueber der Trennkante
    d_trenn = y - grenze_y
    c[(d_trenn >= 0.0) & (d_trenn < 0.017) & (z > -2.55) & (z < 2.36) & ~T['fluegel']] = BLAU_HELL

    # Elegante schlanke Hauben-Doppellinie (sauber vor den Haubenschlitzen zentriert)
    haube = (T['oben'] | T['dach']) & (z > -2.30) & (z < 2.22)
    c[haube & (ax > 0.048) & (ax < 0.086)] = BLAU_CORSE
    c[haube & (ax > 0.094) & (ax < 0.109)] = BLAU_HELL

    # Dach-Lufthutze mit blauem Mittelakzent
    c[T['dach'] & (ax < 0.095)] = BLAU_CORSE

    # Heckblende, Spiegelkappen & korrigierte Fluegel-Endplatten
    c[T['heck'] & (y < 0.48)] = BLAU_CORSE
    c[T['spiegel_kappe']] = BLAU_CORSE
    c[T['endplatte']] = BLAU_CORSE
    c[T['endplatte'] & (y > 1.015)] = WEISS
    c[T['endplatte'] & (y > 1.000) & (y <= 1.015)] = BLAU_HELL

    c = carbon_und_ao(c, T).astype(np.float32)

    # Dezenter klassischer Maserati-Dreizack auf der Frontnase
    trid = make_small_trident_emblem(circle_bg=(246, 248, 252, 255), trident_color=(206, 24, 34, 255), ring_color=(15, 62, 158, 255))
    proj_top_front(
        c, pos, nrm, trid,
        center=(0.0, 0.495, 2.04), tilt_deg=26.0,
        width_m=0.22, height_m=0.22, n_min=0.45,
        mask=~T['kiemen'] & ~T['unten'] & (ax < 0.25),
    )
    return np.clip(c, 0, 255).astype(np.uint8)


def farbe_schwarzsilber(pos, nrm):
    """Schwarz / Silber GT1 mit fliessender Flankenwelle, roter Zierlinie & Dreizack."""
    T = zonen(pos, nrm)
    x, y, z, ax = T['x'], T['y'], T['z'], T['ax']
    c = np.empty((len(x), 3), np.float32)
    c[:] = SCHWARZ

    # Glatt auslaufende silberne Flankenwelle (tapered sauber hinter dem Vorderrad ohne Blockkante!)
    taper_v = _smoothstep(1.88, 1.38, z)
    welle_mid = 0.36 + 0.14 * _smoothstep(0.65, -1.65, z) - 0.12 * _smoothstep(0.95, 1.85, z)
    halb_h = (0.115 + 0.035 * _smoothstep(0.30, -1.50, z)) * taper_v
    flanke = T['seite'] & (z > -2.50) & (z < 1.88) & (np.abs(y - welle_mid) < halb_h) & (halb_h > 0.008)
    c[flanke] = SILBER
    # Scharfe rote Zierlinie entlang der Oberkante der silbernen Welle
    red_edge = T['seite'] & (z > -2.48) & (z < 1.84) & (halb_h > 0.015) & (np.abs(y - (welle_mid + halb_h + 0.008)) < 0.013)
    c[red_edge] = ROT_AKZ

    # Silberner Mittelstreifen ueber Nase, Haube, Dachhutze und Motordeck mit roter Kante
    mitte = (T['oben'] | T['front'] | T['dach']) & (z > -2.35) & (z < 2.38)
    c[mitte & (ax < 0.135)] = SILBER
    c[mitte & (ax >= 0.135) & (ax < 0.156)] = ROT_AKZ

    # Silberne Endplatten mit roter Oberkante & silberne Spiegelkappen
    c[T['endplatte']] = SILBER
    c[T['endplatte'] & (y > 1.015)] = ROT_AKZ
    c[T['spiegel_kappe']] = SILBER

    c = carbon_und_ao(c, T).astype(np.float32)
    trid = make_small_trident_emblem(circle_bg=(20, 22, 26, 255), trident_color=(216, 24, 34, 255), ring_color=(210, 214, 222, 255))
    proj_top_front(
        c, pos, nrm, trid,
        center=(0.0, 0.495, 2.04), tilt_deg=26.0,
        width_m=0.22, height_m=0.22, n_min=0.45,
        mask=~T['kiemen'] & ~T['unten'] & (ax < 0.25),
    )
    return np.clip(c, 0, 255).astype(np.uint8)


def farbe_blaugelb(pos, nrm):
    """Tiefes GT1-Nachtblau mit glattem parabolischem gelbem Frontkeil (ohne graues Kastenartefakt!)."""
    T = zonen(pos, nrm)
    x, y, z, ax = T['x'], T['y'], T['z'], T['ax']
    c = np.empty((len(x), 3), np.float32)
    c[:] = NACHTBLAU

    # Glatter, geschwungener gelber Nasenkeil (Signed-Distance-Parabel statt hartem Z-Schnitt!)
    z_curve = 1.84 + 0.62 * (ax ** 2)
    d_nase = z - z_curve
    nase = (d_nase > 0.0) & (ax < 0.72) & (y > 0.13)
    c[nase] = GELB
    # Gleichmaessige silberne Konturlinie exakt entlang der Parabelkurve
    c[(d_nase <= 0.0) & (d_nase > -0.022) & (ax < 0.74) & (y > 0.14)] = SILBER

    # Glatt zulaufende gelbe Diagonal-Speere an den Seitenflanken
    taper = _smoothstep(1.30, 0.95, z) * _smoothstep(-2.42, -2.05, z)
    speer_y = 0.28 + 0.24 * _smoothstep(0.85, -1.75, z)
    sh = 0.068 * taper
    c[T['seite'] & (sh > 0.008) & (np.abs(y - speer_y) < sh)] = GELB
    c[T['seite'] & (sh > 0.015) & (np.abs(y - (speer_y + sh + 0.009)) < 0.013)] = SILBER

    # Zwillings-Rennstreifen nahtlos aus dem gelben Frontkeil ueber Haube, Dach und Motordeck
    oben = (T['oben'] | T['dach']) & (z > -2.30) & (d_nase <= 0.02)
    c[oben & (ax > 0.028) & (ax < 0.105)] = GELB
    c[oben & (ax >= 0.118) & (ax < 0.136)] = SILBER

    # Gelbe Spiegelkappen & korrigierte gelbe Fluegel-Endplatten mit silberner Oberkante
    c[T['endplatte']] = GELB
    c[T['endplatte'] & (y > 1.015)] = SILBER
    c[T['spiegel_kappe']] = GELB

    c = carbon_und_ao(c, T).astype(np.float32)
    trid = make_small_trident_emblem(circle_bg=(14, 25, 74, 255), trident_color=(248, 200, 20, 255), ring_color=(230, 234, 240, 255))
    proj_top_front(
        c, pos, nrm, trid,
        center=(0.0, 0.495, 2.04), tilt_deg=26.0,
        width_m=0.22, height_m=0.22, n_min=0.45,
        mask=~T['kiemen'] & ~T['unten'] & (ax < 0.25),
    )
    return np.clip(c, 0, 255).astype(np.uint8)


def farbe_rotweiss(pos, nrm):
    """Sattes italienisches Rosso Corsa mit weissem Doppelstreifen, glatter Flanke & Goldfelgen."""
    T = zonen(pos, nrm)
    x, y, z, ax, ny = T['x'], T['y'], T['z'], T['ax'], T['ny']
    c = np.empty((len(x), 3), np.float32)
    # Sattes tiefes Rosso Corsa (verhindert Lachs-Aufhellung unter AgX!)
    gl = np.clip((ny - 0.5) / 0.5, 0.0, 1.0)[:, None]
    c[:] = ROSSO_CORSA * (1.0 - 0.15 * gl) + np.array([212.0, 22.0, 30.0], np.float32) * (0.15 * gl)

    # Weisser Doppel-Rennstreifen von Frontnase ueber Dach bis Heck
    streifen = (T['oben'] | T['front'] | T['dach']) & (z > -2.35) & (z < 2.40)
    c[streifen & (ax > 0.026) & (ax < 0.122)] = WEISS
    c[streifen & (ax > 0.136) & (ax < 0.154)] = WEISS

    # Glatt geschwungene weisse Seitenflanke (ohne harten Z=1.60-Schnitt!)
    taper_f = _smoothstep(1.88, 1.38, z)
    taper_r = _smoothstep(-2.48, -2.12, z)
    grenze = 0.17 + (0.18 + 0.10 * _smoothstep(0.35, -1.65, z)) * taper_f * taper_r
    c[T['seite'] & (y > 0.155) & (y < grenze) & ((grenze - 0.17) > 0.012)] = WEISS
    c[T['seite'] & ((grenze - 0.17) > 0.020) & (np.abs(y - (grenze + 0.018)) < 0.012)] = WEISS

    # Weisse Endplatten mit Rosso-Corsa-Streifen & weisse Spiegelkappen
    c[T['endplatte']] = WEISS
    c[T['endplatte'] & (y > 1.015)] = ROSSO_CORSA
    c[T['spiegel_kappe']] = WEISS

    c = carbon_und_ao(c, T).astype(np.float32)
    trid = make_small_trident_emblem(circle_bg=(246, 248, 252, 255), trident_color=(186, 16, 24, 255), ring_color=(186, 16, 24, 255))
    proj_top_front(
        c, pos, nrm, trid,
        center=(0.0, 0.495, 2.04), tilt_deg=26.0,
        width_m=0.22, height_m=0.22, n_min=0.45,
        mask=~T['kiemen'] & ~T['unten'] & (ax < 0.25),
    )
    return np.clip(c, 0, 255).astype(np.uint8)


# ==============================================================================
# Windschutzscheiben-Sonnenblenden (banner_ext, wrap_uv=True)
# ==============================================================================

def baue_sonnenblenden(meta, v, daten, ab, nur=None):
    """Erzeugt hochaufloesende [Dreizack] MASERATI [Dreizack] Sonnenblenden fuer banner_ext."""
    D_ban = teile_dreiecke(meta, v, daten, ab, ['banner_ext'])
    # banner_ext belegt nur U[0.387,0.449] x V[0.535,0.764] -> bei 2048x2048 sind das ~468x126 px!
    # Wir rastern bei 2048x2048 (auf 1024x1024 oder 2048x2048 speichern; flache Restflaeche -> <8 KB WebP!)
    G = 2048
    pos, nrm, m = karte(D_ban, G, wrap_uv=True)
    p_m = pos[m]
    n_m = nrm[m]

    # Mittlere Flaechennormale von banner_ext: (0, 0.871, 0.407) -> tilt ~ 25 deg
    mas_banner = make_maserati_wordmark(
        color=(244, 246, 250, 255), with_tridents=True,
        W=1800, H=280, font_size=136, tracking=28.0,
    )

    def render_banner(bg_rgb, out_name, top_strip_vitaphone=False, text_rgb=(244, 246, 250)):
        rgb = np.zeros((G, G, 3), np.float32)
        rgb[:] = bg_rgb
        c = np.empty((len(p_m), 3), np.float32)
        c[:] = bg_rgb

        # Feine obere & untere Konturlinie fuer edle Sonnenblenden-Optik
        z_m = p_m[:, 2]
        if top_strip_vitaphone:
            # Feine obere tuerkise & weiss/rote Akzentleiste (Photos 4 & 5)
            c[z_m < 0.285] = np.array([28.0, 198.0, 198.0], np.float32)
            c[(z_m >= 0.285) & (z_m < 0.302)] = np.array([240.0, 244.0, 248.0], np.float32)
            # Dezente rote/weisse Akzent-Markierung in der Mitte oben (wie Photo 4)
            c[(z_m < 0.285) & (np.abs(p_m[:, 0]) < 0.16)] = np.array([208.0, 26.0, 36.0], np.float32)
            c[(z_m < 0.285) & (np.abs(p_m[:, 0]) < 0.055)] = np.array([244.0, 246.0, 250.0], np.float32)

        wm = make_maserati_wordmark(
            color=(*text_rgb, 255), with_tridents=True,
            W=1800, H=280, font_size=136, tracking=28.0,
        )
        proj_top_front(
            c, p_m, n_m, wm,
            center=(0.0, 0.962, 0.415 if top_strip_vitaphone else 0.395),
            tilt_deg=25.0,
            width_m=0.88, height_m=0.145, n_min=0.30,
            depth_max=0.35,
        )
        rgb[m] = c
        rgb = auffuellen(rgb, m, schritte=10)
        im = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), 'RGB')
        pfad = ORD + out_name
        im.save(pfad, 'WEBP', quality=90, method=6)
        print(f'  banner -> {out_name} ({os.path.getsize(pfad) / 1024:.1f} KB)')

    if not nur or 'banner' in nur or 'weissblau' in nur:
        render_banner(np.array([20.0, 22.0, 27.0], np.float32), 'mc12gt1_banner.webp', False, (238, 242, 248))
    if not nur or 'banner' in nur or 'afcorse' in nur:
        render_banner(BLAU_AF, 'mc12gt1_banner_afcorse.webp', False, (248, 250, 252))
    if not nur or 'banner' in nur or 'vitaphone' in nur:
        render_banner(np.array([15.0, 17.0, 21.0], np.float32), 'mc12gt1_banner_vitaphone.webp', True, (236, 242, 248))


# ==============================================================================
# Felgen-Varianten & Lackierungs-Tabelle
# ==============================================================================

# (id, Name, fn, vorschau, radTex, anbauTex, target_size, quality)
LIVREEN = [
    (
        'weissblau',
        'Weiß / Blau',
        farbe_weissblau,
        'vorschau.webp',
        {'mc12gt1_felge.webp': 'mc12gt1_felge_silber.webp'},
        None,
        1024,
        86,
    ),
    (
        'afcorse',
        'Dunkelblau (AF Corse)',
        farbe_afcorse,
        'vorschau_afcorse.webp',
        {'mc12gt1_felge.webp': 'mc12gt1_felge_silber.webp'},
        {'mc12gt1_banner.webp': 'mc12gt1_banner_afcorse.webp'},
        2048,
        88,
    ),
    (
        'vitaphone',
        'Vitaphone (Schwarz / Türkis)',
        farbe_vitaphone,
        'vorschau_vitaphone.webp',
        None,  # Dunkle Gunmetal-/Schwarz-Felgen (mc12gt1_felge.webp) wie auf allen 3 Vitaphone-Fotos!
        {'mc12gt1_banner.webp': 'mc12gt1_banner_vitaphone.webp'},
        2048,
        88,
    ),
    (
        'schwarzsilber',
        'Schwarz / Silber',
        farbe_schwarzsilber,
        'vorschau_schwarzsilber.webp',
        None,
        None,
        1024,
        86,
    ),
    (
        'blaugelb',
        'Dunkelblau / Gelb',
        farbe_blaugelb,
        'vorschau_blaugelb.webp',
        None,
        None,
        1024,
        86,
    ),
    (
        'rotweiss',
        'Rot / Weiß',
        farbe_rotweiss,
        'vorschau_rotweiss.webp',
        {'mc12gt1_felge.webp': 'mc12gt1_felge_gold.webp'},
        None,
        1024,
        86,
    ),
]


def baue_felgen_varianten():
    """Erzeugt silberne und goldene Varianten der OZ-Felgentextur."""
    basis = Image.open(ORD + 'mc12gt1_felge.webp').convert('RGB')
    arr = np.asarray(basis).astype(np.float32)
    maske = arr.mean(axis=2) > 25
    silber = arr.copy()
    silber[maske] = np.clip(arr[maske] * np.array([2.55, 2.58, 2.65]), 0, 238)
    Image.fromarray(silber.astype(np.uint8), 'RGB').save(ORD + 'mc12gt1_felge_silber.webp', 'WEBP', quality=88, method=6)
    gold = arr.copy()
    gold[maske] = np.clip(arr[maske] * np.array([2.55, 2.05, 0.95]), 0, 235)
    Image.fromarray(gold.astype(np.uint8), 'RGB').save(ORD + 'mc12gt1_felge_gold.webp', 'WEBP', quality=88, method=6)


def malen(pos, nrm, m, fn, pfad, target_n, quality=88):
    G = pos.shape[0]
    rgb = np.zeros((G, G, 3), np.float32)
    rgb[:] = (24.0, 26.0, 30.0)
    rgb[m] = fn(pos[m], nrm[m])
    pad_steps = 12 if G >= 4096 else 8
    rgb = auffuellen(rgb, m, schritte=pad_steps)
    im = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), 'RGB').resize((target_n, target_n), Image.LANCZOS)
    im.save(pfad, 'WEBP', quality=quality, method=6)
    return os.path.getsize(pfad)


def aktualisiere_json(liste):
    liv_block = {'paint': 'mc12gt1_body.webp', 'list': liste}
    for jname in ('auto.json', 'auto_perf.json'):
        jp = ORD + jname
        if not os.path.isfile(jp):
            continue
        meta = json.load(open(jp, encoding='utf-8'))
        if jname == 'auto.json':
            meta['markenErsetzt'] = True
        meta['livree'] = liv_block
        with io.open(jp, 'w', encoding='utf-8', newline='\n') as f:
            json.dump(meta, f, ensure_ascii=False, indent=1)
        print(f'{jname} mit {len(liste)} Lackierungen aktualisiert.')


def main():
    t0 = time.time()
    nur = set(sys.argv[1:])
    meta, v, daten, ab = lade_modell()

    # body_2 zuerst, damit body bei ueberlappenden UV-Bereichen immer gewinnt!
    D = teile_dreiecke(meta, v, daten, ab, ['body_2', 'body'])

    if not nur or 'banner' in nur or 'afcorse' in nur or 'vitaphone' in nur:
        baue_sonnenblenden(meta, v, daten, ab, nur=nur)

    if not nur:
        baue_felgen_varianten()

    # Bedarf an Aufloesung ermitteln: 4096 fuer 2048-Hero-Liveries, 2048 fuer 1024-Basis-Liveries
    gewaehlt = [row for row in LIVREEN if (not nur or row[0] in nur)]
    braucht_4k = any(row[6] >= 2048 for row in gewaehlt)
    braucht_2k = any(row[6] <= 1024 for row in gewaehlt)

    pos4, nrm4, m4 = (None, None, None)
    pos2, nrm2, m2 = (None, None, None)
    if braucht_4k:
        print(f'Rastere {len(D)} Karosserie-Dreiecke bei 4096x4096 ...', flush=True)
        pos4, nrm4, m4 = karte(D, 4096)
        print(f'  4096x4096 fertig ({int(m4.sum()):,} Texel, {time.time() - t0:.1f}s)', flush=True)
    if braucht_2k:
        print(f'Rastere {len(D)} Karosserie-Dreiecke bei 2048x2048 ...', flush=True)
        pos2, nrm2, m2 = karte(D, 2048)
        print(f'  2048x2048 fertig ({int(m2.sum()):,} Texel, {time.time() - t0:.1f}s)', flush=True)

    liste = []
    for lid, name, fn, vorschau, rad_tex, anbau_tex, target_n, qual in LIVREEN:
        tex_name = f'mc12gt1_livree_{lid}.webp'
        pfad = ORD + tex_name
        if not nur or lid in nur:
            t_l = time.time()
            if target_n >= 2048:
                sz = malen(pos4, nrm4, m4, fn, pfad, target_n, quality=qual)
            else:
                sz = malen(pos2, nrm2, m2, fn, pfad, target_n, quality=qual)
            print(f'  {lid:14s} -> {tex_name} ({target_n}px, {sz / 1024:.1f} KB, {time.time() - t_l:.1f}s)', flush=True)
        eintrag = {'id': lid, 'name': name, 'tex': tex_name, 'vorschau': vorschau}
        if rad_tex:
            eintrag['radTex'] = rad_tex
        if anbau_tex:
            eintrag['anbauTex'] = anbau_tex
        liste.append(eintrag)

    # Standard-Body-Textur auf weissblau aktualisieren
    if not nur or 'weissblau' in nur:
        default_pfad = ORD + 'mc12gt1_livree_weissblau.webp'
        body_pfad = ORD + 'mc12gt1_body.webp'
        with open(default_pfad, 'rb') as fin, open(body_pfad, 'wb') as fout:
            fout.write(fin.read())

    aktualisiere_json(liste)
    print(f'Fertig in {time.time() - t0:.1f}s.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
