#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Builds film-reference AAA 3D cockpits for ALL 5 OmegaSim aircraft in Blender 5.3
with a dedicated 2048x2048 2x-supersampled PBR atlas (img/autos/vr_aircraft_cockpit_atlas.webp).

Aircraft (built in exact native auto.bin coordinates):
  - rcflug_p51   : WW2 P-51D Mustang (olive-drab ribbed tub, contoured glare shield, K-14 gyro sight + single-quad amber combiner, 1:1 6-pack + 32-seg bezels, KG-13 stick, left-wall throttle quadrant)
  - rcflug_jet   : ViperJet Sport EDF (enclosed tub + sills + forward nose deck, 36-chord canopy bow, single-quad green HUD + collimator frame, 1:1 dual MFDs + 20 OSB buttons + UFC, HOTAS stick & split throttle)
  - rcflug_stunt : Extra-330SC Aerobatic (32-seg arched carbon glare shield + sealed firewall, clean cylindrical-UV steel truss, 1:1 aerobatic dials + 32-seg bezels, sculpted carbon stick, left-wall throttle quadrant)
  - rcflug       : Classic Balsa/Oracover High-Wing Trainer (panoramic windshield view, solid firewall, low leather door sills, 24-seg A-pillars, 1:1 vintage cream dials + 32-seg metallic brass bezels, wet compass, wooden stick, throttle quadrant)
  - rcheli_ec135 : Airbus H135 Helionix (enclosed sills + chin-window mullions + 24-seg A-pillars/center post, recessed XZ-mapped overhead panel, T-shaped Helionix binnacle with 1:1 FND/NAVD/IESI + 3D bezels/softkeys, low sloped FMS console, gooseneck cyclic, left-hip collective)

Run via:
  "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" --background --python tools/vr_aircraft_cockpits_blender.py
"""
import io
import json
import math
import os
import struct
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

import bpy
import bmesh
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
AUTOS_DIR = os.path.join(REPO, "img", "autos")
SCRATCH = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e"
    r"\scratch\v2024\audit56\work_aircraft5"
)

SIZE = 2048
TILE = 512

# 4x4 tile map: either (col, row) or sub-tile (col, row, u0, v0, u1, v1)
A_OLIVE     = (0, 0)  # WW2 olive-drab zinc-chromate riveted aluminum
A_TACTICAL  = (1, 0)  # Dark matte slate aerospace avionics metal
A_CARBON    = (2, 0)  # Woven 2x2 twill carbon fiber
A_WOOD      = (3, 0)  # Varnished mahogany/walnut aircraft panel wood
A_LEATHER   = (0, 1)  # Stitched dark saddle leather
A_ALU       = (1, 1)  # Fine directional brushed anodized aluminum
A_RUBBER    = (2, 1)  # Anti-glare matte black felt / tactile grip rubber
A_OVERHEAD  = (3, 1)  # H135 overhead breaker & switch panel (XZ-mapped)
A_P51_PANEL = (0, 2)  # P-51D 6-pack circular dials (3x2) + lower placard
A_P51_SIGHT = (1, 2)  # K-14 amber gyro reflector reticle (pure black bg for additive HUD)
A_JET_HUD   = (2, 2)  # Fighter HUD bright green pitch ladder (pure black bg for additive HUD)
A_JET_MFD   = (3, 2)  # 2x2 Jet avionics: TL=PFD, TR=RADAR/SYS, BL=UFC/GEAR, BR=SIDE CONSOLE
A_STUNT_PNL = (0, 3)  # 2x2 Extra-330SC aerobatic circular dials (KTS, G-METER, ALT, RPM)
A_TRAIN_PNL = (1, 3)  # 2x2 Classic vintage cream dials (ASI, COMPASS, RPM, ALT)
A_H135_MFD  = (2, 3)  # 2x2 Airbus H135 Helionix: TL=FND, TR=NAVD, BL=IESI, BR=FMS/RADIO
A_SWATCH    = (3, 3)  # 2x2 AAA material swatches (zero hazard stripes!)

# Precision sub-tile regions (col, row, u0, v0, u1, v1)
A_BRASS     = (3, 3, 0.03, 0.03, 0.47, 0.47)  # Warm brushed metallic brass/gold
A_CRIMSON   = (3, 3, 0.53, 0.03, 0.97, 0.47)  # Anodized crimson red buttons/knobs
A_GUNMETAL  = (3, 3, 0.03, 0.53, 0.47, 0.97)  # Dark machined charcoal gunmetal
A_ANNUNC    = (3, 3, 0.53, 0.53, 0.97, 0.97)  # Compact avionics transponder / annunciator

# Jet MFD / UFC / Console sub-tiles inside (3, 2)
A_JET_PFD   = (3, 2, 0.015, 0.015, 0.485, 0.485)
A_JET_RADAR = (3, 2, 0.515, 0.015, 0.985, 0.485)
A_JET_UFC   = (3, 2, 0.015, 0.515, 0.485, 0.985)
A_JET_SIDE  = (3, 2, 0.515, 0.515, 0.985, 0.985)

# H135 Helionix sub-tiles inside (2, 3)
A_H135_FND  = (2, 3, 0.015, 0.015, 0.485, 0.485)
A_H135_NAVD = (2, 3, 0.515, 0.015, 0.985, 0.485)
A_H135_IESI = (2, 3, 0.015, 0.515, 0.485, 0.985)
A_H135_FMS  = (2, 3, 0.515, 0.515, 0.985, 0.985)

# Individual 1:1 circular dial sub-tiles for Stunt (0, 3) & Trainer (1, 3)
A_STUNT_KTS = (0, 3, 0.03, 0.03, 0.47, 0.47)
A_STUNT_G   = (0, 3, 0.53, 0.03, 0.97, 0.47)
A_STUNT_ALT = (0, 3, 0.03, 0.53, 0.47, 0.97)
A_STUNT_RPM = (0, 3, 0.53, 0.53, 0.97, 0.97)

A_TRAIN_ASI = (1, 3, 0.03, 0.03, 0.47, 0.47)
A_TRAIN_CMP = (1, 3, 0.53, 0.03, 0.97, 0.47)
A_TRAIN_RPM = (1, 3, 0.03, 0.53, 0.47, 0.97)
A_TRAIN_ALT = (1, 3, 0.53, 0.53, 0.97, 0.97)

# Individual 1:1 circular dial sub-tiles for P-51D (0, 2)
# Drawn in 3 columns x 2 rows across v in [0.02..0.72] (each 0.313 x 0.313 square!) + bottom placard v in [0.78..0.96]
A_P51_ASI   = (0, 2, 0.015, 0.025, 0.328, 0.338)
A_P51_ATT   = (0, 2, 0.343, 0.025, 0.656, 0.338)
A_P51_ALT   = (0, 2, 0.672, 0.025, 0.985, 0.338)
A_P51_RPM   = (0, 2, 0.015, 0.375, 0.328, 0.688)
A_P51_MAN   = (0, 2, 0.343, 0.375, 0.656, 0.688)
A_P51_TMP   = (0, 2, 0.672, 0.375, 0.985, 0.688)
A_P51_PLAC  = (0, 2, 0.040, 0.775, 0.960, 0.955)


def _load_font(sz, mono=False):
    fps = (
        [r"C:\Windows\Fonts\consolab.ttf", r"C:\Windows\Fonts\arialbd.ttf"]
        if mono
        else [r"C:\Windows\Fonts\arialbd.ttf", r"C:\Windows\Fonts\seguisb.ttf", r"C:\Windows\Fonts\consolab.ttf"]
    )
    for fp in fps:
        if os.path.exists(fp):
            try:
                return ImageFont.truetype(fp, int(sz))
            except Exception:
                pass
    return ImageFont.load_default()


def _text_centered(dr, cx, cy, txt, font, fill):
    bb = dr.textbbox((0, 0), txt, font=font)
    w, h = bb[2] - bb[0], bb[3] - bb[1]
    dr.text((cx - w * 0.5 - bb[0], cy - h * 0.5 - bb[1]), txt, fill=fill, font=font)


def _put(canvas, col, row, im_or_arr):
    x0, y0 = col * TILE, row * TILE
    if isinstance(im_or_arr, Image.Image):
        if im_or_arr.size != (TILE, TILE):
            im_or_arr = im_or_arr.resize((TILE, TILE), Image.Resampling.LANCZOS)
        arr = np.asarray(im_or_arr, dtype=np.uint8)
    else:
        arr = np.clip(im_or_arr, 0, 255).astype(np.uint8)
    canvas[y0:y0 + TILE, x0:x0 + TILE] = arr[:, :, :3]


def _make_riveted(base_rgb, seed=1):
    rng = np.random.default_rng(seed)
    n_lo = np.asarray(
        Image.fromarray(np.clip(128 + rng.normal(0, 22, (TILE, TILE)), 0, 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(2.4)),
        dtype=np.float32,
    ) / 255.0 - 0.5
    n_hi = rng.normal(0, 0.025, (TILE, TILE)).astype(np.float32)
    rgb = np.zeros((TILE, TILE, 3), dtype=np.float32)
    for c in range(3):
        rgb[:, :, c] = base_rgb[c] + (n_lo * 22.0 + n_hi * 36.0)
    # Subtle per-quadrant tonal shift
    rgb[:256, :256] += 3.5
    rgb[256:, 256:] -= 3.5
    im = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), "RGB")
    dr = ImageDraw.Draw(im)
    seam_dark = tuple(max(0, x - 24) for x in base_rgb)
    seam_hi = tuple(min(255, x + 16) for x in base_rgb)
    for p in (0, 256):
        dr.line([(p, 0), (p, TILE)], fill=seam_dark, width=3)
        dr.line([(p + 2, 0), (p + 2, TILE)], fill=seam_hi, width=1)
        dr.line([(0, p), (TILE, p)], fill=seam_dark, width=3)
        dr.line([(0, p + 2), (TILE, p + 2)], fill=seam_hi, width=1)
        for k in range(18, TILE, 32):
            for rx, ry in [(p + 12, k), (k, p + 12), ((p - 12) % TILE, k), (k, (p - 12) % TILE)]:
                dr.ellipse([rx - 3, ry - 3, rx + 3, ry + 3], fill=seam_hi, outline=seam_dark)
    return im


def _draw_crisp_dial(dr, cx, cy, r, title, unit="", nums=None, needle_deg=230, needle2_deg=None,
                     face_col=(14, 16, 18), arcs=None, red_tail=False, compass=False, attitude=False):
    """High-resolution (2x supersampled) aircraft analog dial filling circle radius r."""
    light = (face_col[0] + face_col[1] + face_col[2]) > 380
    fg = (24, 26, 30) if light else (238, 240, 232)
    sub = (70, 68, 62) if light else (172, 178, 184)
    # Dark inner recessed shadow ring + clean face
    dr.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(32, 34, 38) if not light else (142, 126, 86))
    r_in = int(r * 0.94)
    dr.ellipse([cx - r_in, cy - r_in, cx + r_in, cy + r_in], fill=face_col)

    if attitude:
        # Artificial horizon gyro ball
        sky_col = (26, 102, 184)
        gnd_col = (118, 72, 34)
        dr.pieslice([cx - r_in, cy - r_in, cx + r_in, cy + r_in], start=180, end=360, fill=sky_col)
        dr.pieslice([cx - r_in, cy - r_in, cx + r_in, cy + r_in], start=0, end=180, fill=gnd_col)
        dr.line([(cx - r_in + 6, cy), (cx + r_in - 6, cy)], fill=(250, 252, 255), width=max(4, r // 24))
        for dy_f, w_f in ((-0.42, 0.28), (-0.22, 0.18), (0.22, 0.18), (0.42, 0.28)):
            y_l = cy + dy_f * r_in
            dr.line([(cx - w_f * r_in, y_l), (cx + w_f * r_in, y_l)], fill=(240, 244, 248), width=max(3, r // 34))
        # Roll index marks at top arc
        for deg in (-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60):
            a = math.radians(-90 + deg)
            r0 = r_in * (0.76 if deg % 30 == 0 else 0.83)
            dr.line([(cx + math.cos(a) * r0, cy + math.sin(a) * r0), (cx + math.cos(a) * r_in * 0.96, cy + math.sin(a) * r_in * 0.96)],
                    fill=(255, 255, 255), width=max(3, r // 32))
        # Orange aircraft miniature wings
        oc = (255, 162, 28)
        lw = max(5, r // 18)
        dr.line([(cx - r_in * 0.56, cy), (cx - r_in * 0.16, cy)], fill=oc, width=lw)
        dr.line([(cx - r_in * 0.16, cy), (cx - r_in * 0.16, cy + r_in * 0.11)], fill=oc, width=lw)
        dr.line([(cx + r_in * 0.16, cy), (cx + r_in * 0.56, cy)], fill=oc, width=lw)
        dr.line([(cx + r_in * 0.16, cy), (cx + r_in * 0.16, cy + r_in * 0.11)], fill=oc, width=lw)
        dr.ellipse([cx - lw, cy - lw, cx + lw, cy + lw], fill=oc)
        # Outer dark mask ring
        dr.ellipse([cx - r_in, cy - r_in, cx + r_in, cy + r_in], outline=(24, 26, 30), width=max(6, r // 16))
        return

    # Color operating arcs (list of (start_deg, end_deg, color))
    if arcs:
        aw = max(6, int(r * 0.085))
        ra = r_in - int(r * 0.07)
        for s_d, e_d, col in arcs:
            dr.arc([cx - ra, cy - ra, cx + ra, cy + ra], start=s_d, end=e_d, fill=col, width=aw)

    if compass:
        f_card = _load_font(max(18, int(r * 0.24)))
        f_num = _load_font(max(14, int(r * 0.17)))
        for k in range(36):
            a = math.radians(-90 + k * 10)
            maj = (k % 3 == 0)
            r0 = r_in * (0.76 if maj else 0.84)
            dr.line([(cx + math.cos(a) * r0, cy + math.sin(a) * r0), (cx + math.cos(a) * r_in * 0.94, cy + math.sin(a) * r_in * 0.94)],
                    fill=fg, width=max(3, r // 34) if maj else max(2, r // 54))
        for deg, lbl in ((0, "N"), (90, "E"), (180, "S"), (270, "W")):
            a = math.radians(-90 + deg)
            _text_centered(dr, cx + math.cos(a) * r_in * 0.58, cy + math.sin(a) * r_in * 0.58, lbl, f_card, (205, 36, 26) if lbl == "N" else fg)
        for deg, lbl in ((30, "3"), (60, "6"), (120, "12"), (150, "15"), (210, "21"), (240, "24"), (300, "30"), (330, "33")):
            a = math.radians(-90 + deg)
            _text_centered(dr, cx + math.cos(a) * r_in * 0.62, cy + math.sin(a) * r_in * 0.62, lbl, f_num, sub)
        # Center airplane silhouette
        ac = (205, 36, 26) if light else (246, 186, 38)
        lw = max(4, r // 24)
        dr.line([(cx, cy - r_in * 0.30), (cx, cy + r_in * 0.26)], fill=ac, width=lw)
        dr.line([(cx - r_in * 0.26, cy - r_in * 0.04), (cx + r_in * 0.26, cy - r_in * 0.04)], fill=ac, width=lw)
        dr.line([(cx - r_in * 0.12, cy + r_in * 0.20), (cx + r_in * 0.12, cy + r_in * 0.20)], fill=ac, width=max(3, lw - 1))
        return

    # Major & minor ticks around 270 deg sweep (135 -> 405) or full 360 if 10 nums (altimeter)
    full_360 = (nums is not None and len(nums) == 10)
    if full_360:
        n_minor = 50
        for k in range(n_minor):
            a = math.radians(-90 + k * (360.0 / n_minor))
            maj = (k % 5 == 0)
            r0 = r_in * (0.74 if maj else 0.84)
            dr.line([(cx + math.cos(a) * r0, cy + math.sin(a) * r0), (cx + math.cos(a) * r_in * 0.94, cy + math.sin(a) * r_in * 0.94)],
                    fill=fg, width=max(4, r // 28) if maj else max(2, r // 50))
        f_num = _load_font(max(16, int(r * 0.21)))
        for idx, txt in enumerate(nums):
            a = math.radians(-90 + idx * 36.0)
            _text_centered(dr, cx + math.cos(a) * r_in * 0.58, cy + math.sin(a) * r_in * 0.58, txt, f_num, fg)
    else:
        n_maj = len(nums) if nums else 9
        n_steps = max(1, n_maj - 1) * 4
        for k in range(n_steps + 1):
            a = math.radians(135.0 + 270.0 * k / n_steps)
            maj = (k % 4 == 0)
            r0 = r_in * (0.73 if maj else 0.83)
            tc = (218, 42, 34) if (k >= n_steps - 2) else fg
            dr.line([(cx + math.cos(a) * r0, cy + math.sin(a) * r0), (cx + math.cos(a) * r_in * 0.94, cy + math.sin(a) * r_in * 0.94)],
                    fill=tc, width=max(4, r // 28) if maj else max(2, r // 52))
        if nums:
            f_num = _load_font(max(13, int(r * 0.165)))
            for idx, txt in enumerate(nums):
                a = math.radians(135.0 + 270.0 * idx / max(1, len(nums) - 1))
                _text_centered(dr, cx + math.cos(a) * r_in * 0.60, cy + math.sin(a) * r_in * 0.60, txt, f_num, fg)

    # Dial title & unit (compact & centered clear of outer numerals)
    f_t = _load_font(max(12, int(r * 0.132)))
    f_u = _load_font(max(11, int(r * 0.115)))
    _text_centered(dr, cx, cy - r_in * 0.25, title, f_t, fg)
    if unit:
        _text_centered(dr, cx, cy + r_in * 0.35, unit, f_u, sub)

    # Optional secondary short pointer (altimeter / G-meter peak)
    if needle2_deg is not None:
        a2 = math.radians(needle2_deg)
        c2 = (224, 48, 36) if red_tail else ((38, 42, 48) if light else (225, 228, 220))
        dr.line([(cx - math.cos(a2) * r * 0.12, cy - math.sin(a2) * r * 0.12),
                 (cx + math.cos(a2) * r_in * 0.56, cy + math.sin(a2) * r_in * 0.56)], fill=c2, width=max(6, r // 18))

    # Tapered primary needle
    na = math.radians(needle_deg)
    ca, sa = math.cos(na), math.sin(na)
    px_, py_ = -sa, ca
    ncol = (208, 34, 24) if light else (248, 246, 236)
    w_base = max(4.0, r * 0.045)
    tip = (cx + ca * r_in * 0.84, cy + sa * r_in * 0.84)
    tail = (cx - ca * r_in * 0.22, cy - sa * r_in * 0.22)
    poly = [
        tip,
        (cx + px_ * w_base, cy + py_ * w_base),
        tail,
        (cx - px_ * w_base, cy - py_ * w_base),
    ]
    dr.polygon(poly, fill=ncol)
    cap_r = max(8, int(r * 0.11))
    dr.ellipse([cx - cap_r, cy - cap_r, cx + cap_r, cy + cap_r], fill=(56, 60, 66) if light else (78, 82, 88), outline=(20, 22, 26), width=3)
    dr.ellipse([cx - cap_r // 2, cy - cap_r // 2, cx + cap_r // 2, cy + cap_r // 2], fill=(120, 124, 130))


def generate_aircraft_atlas():
    os.makedirs(AUTOS_DIR, exist_ok=True)
    canvas = np.zeros((SIZE, SIZE, 3), dtype=np.uint8)
    S2 = TILE * 2  # 1024x1024 supersampled working canvas for crisp antialiased graphics!

    # Row 0: Base PBR material tiles
    _put(canvas, *A_OLIVE, _make_riveted((62, 76, 50), 11))
    _put(canvas, *A_TACTICAL, _make_riveted((36, 41, 48), 12))

    # Woven 2x2 twill carbon fiber
    yy, xx = np.mgrid[0:TILE, 0:TILE]
    cell = 20
    over = ((xx // (cell // 2) + yy // (cell // 2)) % 4) < 2
    ridge = np.where(over, np.sin((xx % (cell // 2)) / (cell // 2) * math.pi), np.sin((yy % (cell // 2)) / (cell // 2) * math.pi))
    lum = np.where(over, 22 + 34 * ridge, 12 + 22 * ridge)
    _put(canvas, *A_CARBON, np.stack([lum * 0.96, lum * 1.0, lum * 1.07], axis=-1))

    # Varnished mahogany / walnut aircraft wood grain
    nx, ny = xx / float(TILE), yy / float(TILE)
    rng_w = np.random.default_rng(77)
    st = np.repeat(rng_w.normal(0.0, 1.0, (TILE, 1)), TILE, axis=1)
    st_sm = np.asarray(Image.fromarray(np.clip(128 + st * 34, 0, 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(radius=(1.0, 0.0))), dtype=np.float32) / 255.0 - 0.5
    wg = np.clip(0.5 + st_sm * 0.55 + np.sin((ny * 20.0 + np.sin(nx * 6.283) * 0.14) * 3.1416) * 0.12 + rng_w.normal(0, 0.025, (TILE, TILE)), 0, 1)
    _put(canvas, *A_WOOD, np.stack([102 + wg * 54, 54 + wg * 30, 24 + wg * 14], axis=-1))

    # Row 1: Leather, Brushed Alu, Anti-glare Felt/Rubber, Overhead Breaker Panel
    rng = np.random.default_rng(14)
    gr = np.asarray(Image.fromarray(np.clip(128 + rng.normal(0, 24, (TILE, TILE)), 0, 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(1.1)), dtype=np.float32) / 255.0 - 0.5
    im_l = Image.fromarray(np.clip(np.stack([72 + gr * 20, 44 + gr * 14, 28 + gr * 10], axis=-1), 0, 255).astype(np.uint8), "RGB")
    dr_l = ImageDraw.Draw(im_l)
    for x in (22, TILE - 22):
        for y in range(10, TILE, 22):
            dr_l.line([(x, y), (x, y + 10)], fill=(198, 178, 134), width=2)
    _put(canvas, *A_LEATHER, im_l)

    br = np.repeat(rng.normal(0, 1, (TILE, 1)), TILE, axis=1) * 14 + rng.normal(0, 4, (TILE, TILE))
    _put(canvas, *A_ALU, np.stack([186 + br, 190 + br, 198 + br], axis=-1))
    _put(canvas, *A_RUBBER, np.stack([22 + gr * 10, 24 + gr * 10, 27 + gr * 10], axis=-1))

    # (3, 1) H135 Overhead Breaker & Switch Panel (2x supersampled, XZ-mapped!)
    im_oh = Image.new("RGB", (S2, S2), (24, 28, 34))
    dr = ImageDraw.Draw(im_oh)
    f_oh_hd = _load_font(28, mono=True)
    f_oh_sm = _load_font(20, mono=True)
    dr.rectangle([16, 16, S2 - 16, S2 - 16], outline=(68, 76, 88), width=4)
    _text_centered(dr, S2 // 2, 54, "OVERHEAD  CB / ELECTRICAL  PANEL", f_oh_hd, (215, 224, 236))
    dr.line([(40, 82), (S2 - 40, 82)], fill=(78, 86, 98), width=3)
    labels_oh = [
        ["BAT MSTR", "GEN 1", "GEN 2", "AVIONIC", "INV 1"],
        ["FUEL P1", "FUEL P2", "HYD SYS", "ENG 1", "ENG 2"],
        ["NAV LT", "STROBE", "LAND LT", "INST LT", "PITOT"],
        ["WINCH", "EMER", "BLEED", "ECS", "TEST"],
    ]
    for row in range(4):
        for col in range(5):
            sx, sy = 56 + col * 186, 108 + row * 192
            dr.rounded_rectangle([sx, sy, sx + 156, sy + 162], radius=12, fill=(36, 42, 50), outline=(92, 102, 116), width=3)
            _text_centered(dr, sx + 78, sy + 24, labels_oh[row][col], f_oh_sm, (200, 210, 222))
            if row == 0 or (row == 2 and col < 3):
                # Illuminated Korry pushbutton (green ON / amber STBY)
                kc = (42, 220, 105) if col != 4 else (240, 184, 34)
                dr.rounded_rectangle([sx + 34, sy + 48, sx + 122, sy + 92], radius=8, fill=(18, 22, 26), outline=kc, width=4)
                _text_centered(dr, sx + 78, sy + 70, "ON" if col != 4 else "STBY", f_oh_sm, kc)
                # Circuit breaker pop-button below
                dr.ellipse([sx + 58, sy + 106, sx + 98, sy + 146], fill=(168, 174, 184), outline=(22, 24, 28), width=4)
                dr.ellipse([sx + 68, sy + 116, sx + 88, sy + 136], fill=(38, 42, 48))
            else:
                # Metallic toggle switch + collar
                dr.ellipse([sx + 52, sy + 52, sx + 104, sy + 104], fill=(142, 148, 158), outline=(26, 30, 36), width=4)
                dr.rounded_rectangle([sx + 68, sy + 76, sx + 88, sy + 144], radius=6, fill=(208, 214, 222), outline=(48, 52, 58), width=3)
    # Compact bottom rotor-brake placard
    dr.rounded_rectangle([240, 898, 784, 982], radius=12, fill=(178, 36, 26), outline=(245, 225, 210), width=4)
    _text_centered(dr, 512, 940, "ROTOR BRAKE  /  FIRE PULL", f_oh_hd, (255, 255, 255))
    _put(canvas, *A_OVERHEAD, im_oh)

    # (0, 2) P-51D Mustang 3x2 true 1:1 circular dials + lower placard (2x supersampled)
    im_p51 = Image.new("RGB", (S2, S2), (18, 20, 18))
    dr = ImageDraw.Draw(im_p51)
    # Exact centers matching A_P51_* sub-tiles:
    # u centers: (0.015+0.328)/2 = 0.1715, 0.4995, 0.8285 -> *1024 = 176, 512, 848
    # v centers: (0.025+0.338)/2 = 0.1815, (0.375+0.688)/2 = 0.5315 -> *1024 = 186, 544
    # radius = 0.156 * 1024 = 160 px (fills exact circle inscribed in each sub-tile!)
    r_p = 152
    _draw_crisp_dial(dr, 176, 186, r_p, "AIRSPEED", "MPH", ["50", "100", "200", "300", "400", "500"],
                     needle_deg=210, arcs=[(155, 310, (48, 188, 78)), (310, 385, (232, 184, 34)), (385, 405, (220, 44, 34))])
    _draw_crisp_dial(dr, 512, 186, r_p, "HORIZ", attitude=True)
    _draw_crisp_dial(dr, 848, 186, r_p, "ALT", "x1000 FT", ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"],
                     needle_deg=312, needle2_deg=198)
    _draw_crisp_dial(dr, 176, 544, r_p, "RPM", "x100", ["5", "10", "15", "20", "25", "30", "35"],
                     needle_deg=252, arcs=[(230, 330, (48, 188, 78)), (330, 385, (236, 186, 36)), (385, 405, (220, 44, 34))])
    _draw_crisp_dial(dr, 512, 544, r_p, "MAN PRESS", "IN HG", ["10", "20", "30", "40", "50", "60", "75"],
                     needle_deg=278, arcs=[(235, 340, (48, 188, 78)), (340, 405, (220, 44, 34))])
    _draw_crisp_dial(dr, 848, 544, r_p, "COOLANT", "DEG C", ["40", "60", "80", "100", "120", "140"],
                     needle_deg=225, arcs=[(195, 320, (48, 188, 78)), (320, 405, (220, 44, 34))])
    # Lower USAAF switch placard (v in [0.775..0.955] -> y in [794..978])
    dr.rounded_rectangle([42, 796, 982, 976], radius=14, fill=(24, 27, 23), outline=(108, 114, 96), width=5)
    _text_centered(dr, 512, 854, "MAGS  BOTH   •   GEAR  DOWN   •   FLAPS  UP", _load_font(34, mono=True), (236, 228, 192))
    _text_centered(dr, 512, 924, "GUNS  SAFE     BATT  ON     GEN  ON     PITOT  OFF", _load_font(28, mono=True), (188, 192, 174))
    _put(canvas, *A_P51_PANEL, im_p51)

    # (1, 2) K-14 Amber Gyro Gunsight Reticle (pure black bg for additive HUD — high daytime brilliance!)
    im_ks = Image.new("RGB", (S2, S2), (0, 0, 0))
    dr_g = ImageDraw.Draw(im_ks)
    amb_glow = (255, 162, 24)
    amb_core = (255, 226, 92)
    # Soft outer halo pass
    dr_g.ellipse([212, 212, 812, 812], outline=amb_glow, width=28)
    dr_g.ellipse([362, 362, 662, 662], outline=amb_glow, width=14)
    dr_g.ellipse([484, 484, 540, 540], fill=amb_glow)
    for k in range(0, 360, 60):
        a = math.radians(k)
        px, py = 512 + math.cos(a) * 150, 512 + math.sin(a) * 150
        dr_g.polygon([(px, py - 28), (px + 22, py), (px, py + 28), (px - 22, py)], fill=amb_glow)
    im_ks = im_ks.filter(ImageFilter.GaussianBlur(7))
    dr = ImageDraw.Draw(im_ks)
    dr.ellipse([212, 212, 812, 812], outline=amb_core, width=14)
    dr.ellipse([362, 362, 662, 662], outline=amb_core, width=8)
    dr.ellipse([494, 494, 530, 530], fill=(255, 248, 175))
    # 6 iconic K-14 ranging diamonds
    for k in range(0, 360, 60):
        a = math.radians(k)
        px, py = 512 + math.cos(a) * 150, 512 + math.sin(a) * 150
        dr.polygon([(px, py - 20), (px + 15, py), (px, py + 20), (px - 15, py)], fill=amb_core)
    # Cardinal range stadia lines
    for dx0, dy0, dx1, dy1 in ((-355, 0, -210, 0), (210, 0, 355, 0), (0, -355, 0, -210), (0, 210, 0, 355)):
        dr.line([(512 + dx0, 512 + dy0), (512 + dx1, 512 + dy1)], fill=amb_core, width=11)
    _put(canvas, *A_P51_SIGHT, im_ks)

    # (2, 2) Fighter Jet Green HUD Combiner (pure black bg, crisp high-brightness daytime contrast!)
    im_hud = Image.new("RGB", (S2, S2), (0, 0, 0))
    dr = ImageDraw.Draw(im_hud)
    gc_halo = (36, 224, 96)
    gc = (128, 255, 172)
    f_hud_lg = _load_font(58, mono=True)
    f_hud_md = _load_font(36, mono=True)
    f_hud_sm = _load_font(28, mono=True)

    def draw_hud_layer(draw, col, extra_w=0):
        # Heading tape at top
        draw.line([(240, 118), (784, 118)], fill=col, width=8 + extra_w)
        for tx, hdg in ((312, "080"), (512, "090"), (712, "100")):
            draw.line([(tx, 94), (tx, 118)], fill=col, width=7 + extra_w)
            _text_centered(draw, tx, 64, hdg, f_hud_md, col)
        draw.polygon([(512, 128), (490, 160), (534, 160)], outline=col, width=6 + extra_w)
        # Horizon line + Flight Path Marker (velocity vector)
        draw.line([(226, 512), (434, 512)], fill=col, width=10 + extra_w)
        draw.line([(590, 512), (798, 512)], fill=col, width=10 + extra_w)
        draw.ellipse([468, 468, 556, 556], outline=col, width=10 + extra_w)
        draw.line([(512, 434), (512, 468)], fill=col, width=9 + extra_w)
        # Positive pitch ladder (+5, +10 solid with downward tips)
        for dy, lbl in ((-160, "5"), (-310, "10")):
            y = 512 + dy
            draw.line([(316, y), (432, y)], fill=col, width=8 + extra_w)
            draw.line([(432, y), (432, y + 28)], fill=col, width=8 + extra_w)
            draw.line([(592, y), (708, y)], fill=col, width=8 + extra_w)
            draw.line([(592, y), (592, y + 28)], fill=col, width=8 + extra_w)
            _text_centered(draw, 282, y, lbl, f_hud_sm, col)
            _text_centered(draw, 744, y, lbl, f_hud_sm, col)
        # Negative pitch ladder (-5, -10 dashed with upward tips)
        for dy, lbl in ((160, "5"), (310, "10")):
            y = 512 + dy
            for sx0, sx1 in ((316, 362), (384, 432), (592, 640), (662, 708)):
                draw.line([(sx0, y), (sx1, y)], fill=col, width=8 + extra_w)
            draw.line([(432, y), (432, y - 28)], fill=col, width=8 + extra_w)
            draw.line([(592, y), (592, y - 28)], fill=col, width=8 + extra_w)
            _text_centered(draw, 282, y, lbl, f_hud_sm, col)
            _text_centered(draw, 744, y, lbl, f_hud_sm, col)
        # Airspeed box (left) & Altitude box (right)
        draw.rectangle([34, 462, 208, 562], outline=col, width=8 + extra_w)
        _text_centered(draw, 121, 512, "285", f_hud_lg, col)
        _text_centered(draw, 118, 604, "M 0.84", f_hud_sm, col)
        _text_centered(draw, 118, 648, "G 1.0", f_hud_sm, col)
        draw.rectangle([816, 462, 990, 562], outline=col, width=8 + extra_w)
        _text_centered(draw, 903, 512, "0420", f_hud_lg, col)
        _text_centered(draw, 902, 604, "R 000", f_hud_sm, col)
        _text_centered(draw, 512, 920, "NAV   A/A   GEAR DN", f_hud_md, col)

    draw_hud_layer(dr, gc_halo, extra_w=10)
    im_hud = im_hud.filter(ImageFilter.GaussianBlur(5))
    draw_hud_layer(ImageDraw.Draw(im_hud), gc, extra_w=0)
    _put(canvas, *A_JET_HUD, im_hud)

    # (3, 2) Jet 2x2 Avionics Tile (2x supersampled -> each 512x512 = true 1:1!)
    im_jm = Image.new("RGB", (S2, S2), (10, 14, 20))
    dr = ImageDraw.Draw(im_jm)
    f_j_hd = _load_font(26, mono=True)
    f_j_md = _load_font(22, mono=True)
    f_j_sm = _load_font(17, mono=True)

    # TL (0..512, 0..512): 1:1 Fighter PFD
    dr.rectangle([16, 16, 496, 496], fill=(8, 16, 26), outline=(56, 72, 90), width=4)
    # Sky / ground horizon square inside tapes
    dr.rectangle([108, 72, 404, 232], fill=(24, 114, 204))
    dr.rectangle([108, 232, 404, 392], fill=(122, 76, 36))
    dr.line([(108, 232), (404, 232)], fill=(255, 255, 255), width=5)
    for dy, w_ in ((-96, 68), (-48, 40), (48, 40), (96, 68)):
        dr.line([(256 - w_, 232 + dy), (256 + w_, 232 + dy)], fill=(240, 248, 255), width=3)
    # Yellow flight director chevron
    dr.line([(188, 232), (236, 232), (236, 248)], fill=(255, 214, 42), width=6)
    dr.line([(324, 232), (276, 232), (276, 248)], fill=(255, 214, 42), width=6)
    dr.rectangle([251, 227, 261, 237], fill=(255, 214, 42))
    # Left speed tape & right alt tape
    dr.rectangle([26, 72, 102, 392], fill=(16, 24, 34), outline=(88, 110, 134), width=2)
    dr.rectangle([410, 72, 486, 392], fill=(16, 24, 34), outline=(88, 110, 134), width=2)
    for y_t in range(96, 380, 34):
        dr.line([(86, y_t), (102, y_t)], fill=(200, 215, 230), width=2)
        dr.line([(410, y_t), (426, y_t)], fill=(200, 215, 230), width=2)
    dr.rectangle([28, 212, 100, 252], fill=(8, 12, 18), outline=(72, 240, 132), width=3)
    _text_centered(dr, 64, 232, "285", f_j_md, (72, 245, 138))
    dr.rectangle([412, 212, 484, 252], fill=(8, 12, 18), outline=(72, 240, 132), width=3)
    _text_centered(dr, 448, 232, "0420", f_j_md, (72, 245, 138))
    # Top heading bar & bottom status / OSB legend
    _text_centered(dr, 256, 44, "PFD   HDG 090   M 0.84", f_j_md, (84, 234, 255))
    dr.arc([156, 380, 356, 540], start=200, end=340, fill=(76, 228, 255), width=4)
    _text_centered(dr, 256, 434, "W   270   N   090   E", f_j_sm, (215, 230, 242))
    _text_centered(dr, 256, 470, "ADI   HSI   NAV   HUD   NORM", f_j_sm, (148, 220, 172))

    # TR (512..1024, 0..512): 1:1 Tactical Radar / Engine MFD
    ox = 512
    dr.rectangle([ox + 16, 16, ox + 496, 496], fill=(6, 18, 18), outline=(56, 78, 84), width=4)
    _text_centered(dr, ox + 256, 44, "RWS  40NM   SYS / ENG", f_j_md, (76, 245, 152))
    rcx, rcy = ox + 256, 224
    for rr, lw_ in ((144, 4), (96, 2), (48, 2)):
        dr.ellipse([rcx - rr, rcy - rr, rcx + rr, rcy + rr], outline=(42, 218, 118), width=lw_)
    dr.line([(rcx - 148, rcy), (rcx + 148, rcy)], fill=(28, 128, 72), width=2)
    dr.line([(rcx, rcy - 148), (rcx, rcy + 148)], fill=(28, 128, 72), width=2)
    # Radar sweep wedge + blips
    dr.polygon([(rcx, rcy), (rcx + 102, rcy - 102), (rcx + 128, rcy - 66)], fill=(18, 92, 50))
    dr.line([(rcx, rcy), (rcx + 114, rcy - 88)], fill=(96, 255, 158), width=5)
    for bx, by in ((rcx + 56, rcy - 64), (rcx - 74, rcy - 42)):
        dr.rectangle([bx - 8, by - 8, bx + 8, by + 8], fill=(255, 215, 48))
    # Bottom crisp engine telemetry block
    dr.rectangle([ox + 28, 386, ox + 484, 480], fill=(10, 22, 26), outline=(64, 96, 98), width=2)
    _text_centered(dr, ox + 256, 412, "THR 88%   EGT 640C   FF 1240", f_j_md, (255, 210, 56))
    _text_centered(dr, ox + 256, 454, "GEAR  3-GRN    FLAP 0    OK", f_j_md, (74, 245, 138))

    # BL (0..512, 512..1024): Center UFC / Gear & Master Caution Panel
    oy = 512
    dr.rectangle([16, oy + 16, 496, oy + 496], fill=(18, 22, 28), outline=(72, 80, 92), width=4)
    dr.rounded_rectangle([38, oy + 36, 474, oy + 122], radius=10, fill=(8, 28, 18), outline=(56, 178, 98), width=3)
    _text_centered(dr, 256, oy + 78, "COM1  128.45   CH 04", _load_font(30, mono=True), (82, 255, 138))
    # 3-Green landing gear status indicators
    for gx, glbl in ((110, "NOSE"), (256, "LEFT"), (402, "RIGHT")):
        dr.rounded_rectangle([gx - 58, oy + 148, gx + 58, oy + 216], radius=8, fill=(18, 86, 42), outline=(88, 255, 138), width=4)
        _text_centered(dr, gx, oy + 182, glbl, f_j_md, (190, 255, 206))
    # UFC keypad grid
    keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "CLR", "0", "ENT"]
    for idx, k in enumerate(keys):
        kx = 62 + (idx % 3) * 136
        ky = oy + 242 + (idx // 3) * 60
        dr.rounded_rectangle([kx, ky, kx + 116, ky + 48], radius=6, fill=(36, 42, 52), outline=(104, 114, 128), width=2)
        _text_centered(dr, kx + 58, ky + 24, k, f_j_md, (230, 238, 248))

    # BR (512..1024, 512..1024): Jet Left/Right Side Avionics Console (XZ-mapped!)
    dr.rectangle([ox + 16, oy + 16, ox + 496, oy + 496], fill=(22, 26, 32), outline=(74, 82, 94), width=4)
    _text_centered(dr, ox + 256, oy + 52, "AUX AVIONICS / ECS / FUEL", f_j_md, (215, 224, 236))
    side_lbls = ["ENG STR", "FUEL P", "APU", "BLEED", "RADAR", "ECM", "EXT LT", "ANTI-G", "OXY"]
    for idx, sl in enumerate(side_lbls):
        sx = ox + 44 + (idx % 3) * 148
        sy = oy + 92 + (idx // 3) * 128
        dr.rounded_rectangle([sx, sy, sx + 128, sy + 106], radius=8, fill=(34, 40, 48), outline=(92, 102, 114), width=2)
        _text_centered(dr, sx + 64, sy + 24, sl, f_j_sm, (206, 216, 226))
        col_led = (68, 238, 124) if idx % 3 != 2 else (245, 192, 42)
        dr.ellipse([sx + 48, sy + 46, sx + 80, sy + 78], fill=col_led, outline=(20, 24, 28), width=3)
    _put(canvas, *A_JET_MFD, im_jm)

    # (0, 3) Extra-330SC 2x2 true 1:1 circular aerobatic dials (2x supersampled)
    im_st = Image.new("RGB", (S2, S2), (16, 18, 22))
    dr = ImageDraw.Draw(im_st)
    # Exact centers of 4 sub-tiles (0.25, 0.75) * 1024 = 256, 768; radius = 216 px!
    r_s = 216
    _draw_crisp_dial(dr, 256, 256, r_s, "AIRSPEED", "KNOTS", ["40", "70", "100", "130", "160", "190", "220"],
                     needle_deg=245, arcs=[(165, 315, (48, 210, 92)), (315, 385, (242, 196, 36)), (385, 405, (232, 46, 34))])
    _draw_crisp_dial(dr, 768, 256, r_s, "G-METER", "LOAD G", ["-10", "-6", "-2", "0", "+2", "+6", "+10"],
                     needle_deg=270, needle2_deg=355, red_tail=True,
                     arcs=[(135, 195, (232, 46, 34)), (195, 345, (48, 210, 92)), (345, 405, (232, 46, 34))])
    _draw_crisp_dial(dr, 256, 768, r_s, "ALTITUDE", "x100 FT", ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"],
                     needle_deg=212, needle2_deg=118)
    _draw_crisp_dial(dr, 768, 768, r_s, "RPM", "x100", ["0", "5", "10", "15", "20", "25", "30"],
                     needle_deg=288, arcs=[(270, 365, (48, 210, 92)), (365, 405, (232, 46, 34))])
    _put(canvas, *A_STUNT_PNL, im_st)

    # (1, 3) Classic Trainer 2x2 true 1:1 vintage cream dials (2x supersampled)
    im_tr = Image.new("RGB", (S2, S2), (56, 34, 18))
    dr = ImageDraw.Draw(im_tr)
    cream = (242, 235, 214)
    _draw_crisp_dial(dr, 256, 256, r_s, "AIRSPEED", "KTS", ["20", "40", "60", "80", "100", "120"],
                     needle_deg=205, face_col=cream, arcs=[(165, 330, (44, 152, 68)), (330, 405, (206, 42, 32))])
    _draw_crisp_dial(dr, 768, 256, r_s, "COMPASS", face_col=cream, compass=True)
    _draw_crisp_dial(dr, 256, 768, r_s, "RPM", "x100", ["5", "10", "15", "20", "25", "30"],
                     needle_deg=248, face_col=cream, arcs=[(235, 340, (44, 152, 68)), (340, 405, (206, 42, 32))])
    _draw_crisp_dial(dr, 768, 768, r_s, "ALT", "x100 FT", ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"],
                     needle_deg=298, needle2_deg=142, face_col=cream)
    _put(canvas, *A_TRAIN_PNL, im_tr)

    # (2, 3) Airbus H135 Helionix 2x2 Tile: TL=FND, TR=NAVD, BL=IESI, BR=FMS/RADIO (2x supersampled)
    im_h = Image.new("RGB", (S2, S2), (14, 18, 24))
    dr = ImageDraw.Draw(im_h)
    # TL (0..512, 0..512): HELIONIX FND (1:1!)
    dr.rectangle([14, 14, 498, 498], fill=(8, 16, 24), outline=(66, 80, 96), width=4)
    _text_centered(dr, 256, 40, "HELIONIX  FND   HDG 290", f_j_md, (72, 228, 255))
    # Horizon ball upper half
    dr.rectangle([104, 66, 408, 182], fill=(28, 124, 214))
    dr.rectangle([104, 182, 408, 294], fill=(128, 86, 40))
    dr.line([(104, 182), (408, 182)], fill=(255, 255, 255), width=5)
    for dy, w_ in ((-64, 52), (-32, 30), (32, 30), (64, 52)):
        dr.line([(256 - w_, 182 + dy), (256 + w_, 182 + dy)], fill=(242, 248, 255), width=3)
    dr.line([(198, 182), (240, 182), (240, 196)], fill=(255, 216, 44), width=6)
    dr.line([(314, 182), (272, 182), (272, 196)], fill=(255, 216, 44), width=6)
    # Speed & Alt tapes
    dr.rectangle([24, 66, 98, 294], fill=(14, 22, 32), outline=(80, 98, 118), width=2)
    dr.rectangle([414, 66, 488, 294], fill=(14, 22, 32), outline=(80, 98, 118), width=2)
    dr.rectangle([26, 164, 96, 200], fill=(6, 12, 18), outline=(72, 240, 132), width=3)
    _text_centered(dr, 61, 182, "000", f_j_md, (72, 245, 138))
    dr.rectangle([416, 164, 486, 200], fill=(6, 12, 18), outline=(72, 240, 132), width=3)
    _text_centered(dr, 451, 182, "0120", f_j_md, (72, 245, 138))
    # Airbus First Limit Indicator (FLI) arc + Torque / NR / TOT readout
    dr.rectangle([24, 308, 488, 482], fill=(10, 20, 28), outline=(56, 76, 94), width=2)
    dr.arc([48, 324, 204, 472], start=150, end=330, fill=(64, 236, 124), width=12)
    dr.arc([48, 324, 204, 472], start=330, end=375, fill=(248, 196, 38), width=12)
    dr.line([(126, 398), (168, 354)], fill=(255, 255, 255), width=6)
    _text_centered(dr, 126, 434, "FLI 6.4", f_j_sm, (82, 245, 138))
    dr.text((224, 330), "TQ  64%   NR 100%", fill=(72, 245, 136), font=f_j_md)
    dr.text((224, 374), "TOT 690C  N1  84%", fill=(255, 212, 52), font=f_j_md)
    dr.text((224, 418), "FUEL 78%  HYD OK", fill=(104, 224, 255), font=f_j_md)

    # TR (512..1024, 0..512): HELIONIX NAVD (1:1 circular HSI!)
    ox = 512
    dr.rectangle([ox + 14, 14, ox + 498, 498], fill=(8, 16, 26), outline=(66, 80, 96), width=4)
    _text_centered(dr, ox + 256, 40, "HELIONIX  NAVD   MAP", f_j_md, (72, 228, 255))
    hcx, hcy = ox + 256, 226
    dr.ellipse([hcx - 140, hcy - 140, hcx + 140, hcy + 140], outline=(68, 224, 255), width=5)
    dr.ellipse([hcx - 72, hcy - 72, hcx + 72, hcy + 72], outline=(38, 118, 148), width=2)
    for k in range(12):
        a = math.radians(-90 + k * 30)
        dr.line([(hcx + math.cos(a) * 122, hcy + math.sin(a) * 122), (hcx + math.cos(a) * 140, hcy + math.sin(a) * 140)], fill=(195, 232, 248), width=4)
    for deg, lbl in ((0, "N"), (90, "E"), (180, "S"), (270, "W")):
        a = math.radians(-90 + deg)
        _text_centered(dr, hcx + math.cos(a) * 106, hcy + math.sin(a) * 106, lbl, f_j_md, (242, 248, 255))
    # Magenta flight route + yellow helicopter symbol
    dr.line([(hcx, hcy), (hcx + 84, hcy - 98)], fill=(238, 86, 232), width=5)
    dr.polygon([(hcx, hcy - 26), (hcx - 18, hcy + 20), (hcx + 18, hcy + 20)], fill=(255, 218, 46), outline=(20, 24, 28))
    dr.rectangle([ox + 26, 386, ox + 486, 480], fill=(10, 20, 30), outline=(56, 76, 96), width=2)
    _text_centered(dr, ox + 256, 412, "GS 118 KT   HDG 290   EDDM", f_j_md, (238, 246, 252))
    _text_centered(dr, ox + 256, 454, "RESCUE  WINCH  STBY   SAR", f_j_md, (255, 202, 44))

    # BL (0..512, 512..1024): Standby IESI (1:1!)
    oy = 512
    dr.rectangle([16, oy + 16, 496, oy + 496], fill=(10, 16, 24), outline=(74, 88, 102), width=6)
    dr.rectangle([86, oy + 78, 426, oy + 256], fill=(28, 122, 208))
    dr.rectangle([86, oy + 256, 426, oy + 426], fill=(124, 80, 38))
    dr.line([(86, oy + 256), (426, oy + 256)], fill=(255, 255, 255), width=6)
    dr.line([(178, oy + 256), (232, oy + 256)], fill=(255, 218, 42), width=8)
    dr.line([(280, oy + 256), (334, oy + 256)], fill=(255, 218, 42), width=8)
    _text_centered(dr, 256, oy + 48, "IESI  STBY", f_j_hd, (190, 232, 255))
    _text_centered(dr, 256, oy + 458, "QNH 1013   OK", f_j_md, (84, 245, 138))

    # BR (512..1024, 512..1024): Center Pedestal FMS / Radio Stack (XZ-mapped!)
    dr.rectangle([ox + 16, oy + 16, ox + 496, oy + 496], fill=(20, 24, 30), outline=(78, 86, 98), width=4)
    _text_centered(dr, ox + 256, oy + 50, "GTN 750  /  COM-NAV  FMS", f_j_md, (84, 224, 255))
    dr.rounded_rectangle([ox + 40, oy + 82, ox + 472, oy + 224], radius=10, fill=(8, 22, 32), outline=(62, 166, 204), width=3)
    dr.text((ox + 58, oy + 98), "COM1  123.450   ACT", fill=(74, 245, 138), font=f_j_md)
    dr.text((ox + 58, oy + 138), "NAV1  114.200   EDDM", fill=(84, 224, 255), font=f_j_md)
    dr.text((ox + 58, oy + 178), "XPDR  7000  ALT  AP ON", fill=(255, 212, 52), font=f_j_md)
    for row in range(3):
        for col in range(4):
            bx = ox + 46 + col * 108
            by = oy + 252 + row * 74
            dr.rounded_rectangle([bx, by, bx + 92, by + 56], radius=8, fill=(38, 44, 54), outline=(108, 118, 132), width=2)
            lbl = ["HDG", "ALT", "VS", "IAS", "NAV", "APP", "DIR", "FPL", "MSG", "PROC", "ENT", "CLR"][row * 4 + col]
            _text_centered(dr, bx + 46, by + 28, lbl, f_j_sm, (226, 234, 242))
    _put(canvas, *A_H135_MFD, im_h)

    # (3, 3) 2x2 Material Swatches (NO hazard stripes!):
    # TL: Brushed Brass Gold, TR: Anodized Crimson, BL: Dark Machined Gunmetal, BR: Avionics Annunciator/Transponder
    im_sw = np.zeros((TILE, TILE, 3), dtype=np.uint8)
    ht = TILE // 2
    br_h = np.repeat(rng.normal(0, 1, (ht, 1)), ht, axis=1) * 14 + rng.normal(0, 4, (ht, ht))
    # TL: Warm Brushed Metallic Brass
    im_sw[:ht, :ht] = np.clip(np.stack([204 + br_h, 162 + br_h * 0.85, 76 + br_h * 0.5], axis=-1), 0, 255).astype(np.uint8)
    # TR: Anodized Crimson Red
    im_sw[:ht, ht:] = np.clip(np.stack([186 + br_h * 0.6, 30 + br_h * 0.3, 28 + br_h * 0.3], axis=-1), 0, 255).astype(np.uint8)
    # BL: Dark Anodized Machined Gunmetal
    im_sw[ht:, :ht] = np.clip(np.stack([42 + br_h * 0.45, 46 + br_h * 0.48, 52 + br_h * 0.52], axis=-1), 0, 255).astype(np.uint8)
    # BR: Compact Avionics Transponder / Annunciator Panel
    im_an = Image.new("RGB", (ht * 2, ht * 2), (18, 22, 28))
    dra = ImageDraw.Draw(im_an)
    dra.rectangle([12, 12, ht * 2 - 12, ht * 2 - 12], outline=(84, 92, 104), width=4)
    dra.rounded_rectangle([32, 34, ht * 2 - 32, 154], radius=10, fill=(8, 26, 18), outline=(58, 178, 96), width=3)
    _text_centered(dra, ht, 72, "COM 122.80", _load_font(34, mono=True), (78, 252, 138))
    _text_centered(dra, ht, 122, "XPDR  7000  ALT", _load_font(26, mono=True), (255, 212, 52))
    for i, (lbl, col) in enumerate([("MSTR", (236, 56, 42)), ("FUEL", (244, 188, 36)), ("ALT", (52, 224, 108)), ("AVN", (76, 216, 255))]):
        bx = 38 + (i % 2) * 224
        by = 190 + (i // 2) * 136
        dra.rounded_rectangle([bx, by, bx + 206, by + 106], radius=10, fill=(32, 38, 46), outline=col, width=4)
        _text_centered(dra, bx + 103, by + 53, lbl, _load_font(30, mono=True), col)
    im_sw[ht:, ht:] = np.asarray(im_an.resize((ht, ht), Image.Resampling.LANCZOS), dtype=np.uint8)
    _put(canvas, *A_SWATCH, im_sw)

    out = os.path.join(AUTOS_DIR, "vr_aircraft_cockpit_atlas.webp")
    Image.fromarray(canvas, "RGB").save(out, "WEBP", quality=90, method=6)
    print(f"Generated {out} ({os.path.getsize(out)//1024} KB)")


def _tile_bounds(tile, pad=0.005):
    if len(tile) == 6:
        col, row, su0, sv0, su1, sv1 = tile
        u0 = (col + su0) * 0.25 + pad * 0.35
        v0 = (row + sv0) * 0.25 + pad * 0.35
        du = (su1 - su0) * 0.25 - pad * 0.70
        dv = (sv1 - sv0) * 0.25 - pad * 0.70
        return u0, v0, max(1e-4, du), max(1e-4, dv)
    col, row = tile
    return col * 0.25 + pad, row * 0.25 + pad, 0.25 - 2.0 * pad, 0.25 - 2.0 * pad


def _uv_tile(bm, uv_layer, tile, u_scale=1.5, v_scale=1.5, full_fit=False, face_filter=None):
    u0, v0, du, dv = _tile_bounds(tile)
    faces = bm.faces if face_filter is None else face_filter
    if not faces:
        return
    if full_fit:
        xs = [v.co.x for f in faces for v in f.verts]
        ys = [v.co.y for f in faces for v in f.verts]
        zs = [v.co.z for f in faces for v in f.verts]
        xr, yr, zr = max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs)
        x0, y0, z0 = min(xs), min(ys), min(zs)
        thin_y = yr < 0.25 * min(max(xr, 1e-5), max(zr, 1e-5))
        for f in faces:
            horiz = abs(f.normal.y) > 0.7 or thin_y
            for loop in f.loops:
                co = loop.vert.co
                if horiz:
                    # Horizontal consoles (facing +Y) & overhead panels (facing -Y) project from (X, Z) — ZERO 1D smear!
                    # Looking UP at ceiling (-Y): aft (-Z) is higher on screen (v=0), forward (+Z) is lower (v=1).
                    # Looking DOWN at console (+Y): forward (+Z) is higher on screen (v=0), aft (-Z) is lower (v=1).
                    lu = 1.0 - (co.x - x0) / max(1e-5, xr)
                    lv = ((co.z - z0) / max(1e-5, zr)) if f.normal.y < -0.2 else (1.0 - (co.z - z0) / max(1e-5, zr))
                else:
                    lu = (co.x - x0) / max(1e-5, xr) if xr >= zr else (co.z - z0) / max(1e-5, zr)
                    lv = 1.0 - (co.y - y0) / max(1e-5, yr)
                    if f.normal.z < -0.2:
                        lu = 1.0 - lu
                loop[uv_layer].uv = (u0 + max(0.0, min(1.0, lu)) * du, v0 + max(0.0, min(1.0, lv)) * dv)
    else:
        for f in faces:
            n = f.normal
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            for loop in f.loops:
                co = loop.vert.co
                su, sv = (
                    (co.x * u_scale, co.z * v_scale)
                    if (ay >= ax and ay >= az)
                    else ((co.z * u_scale, co.y * v_scale) if ax >= az else (co.x * u_scale, co.y * v_scale))
                )
                loop[uv_layer].uv = (u0 + (su - math.floor(su)) * du, v0 + (sv - math.floor(sv)) * dv)


class AirPart:
    def __init__(self, name, gruppe="fest", rolle="cockpit", rough=0.65, metal=0.25, keep_normals=False):
        self.name = name
        self.gruppe = gruppe
        self.rolle = rolle
        self.rough = rough
        self.metal = metal
        self.keep_normals = keep_normals
        self.bm = bmesh.new()
        self.uv_layer = self.bm.loops.layers.uv.new("UVMap")

    def add_box(self, center, size, tile, rot=(0, 0, 0), bevel=0.0, segs=2, full_fit=False, u_scale=1.5, v_scale=1.5):
        mat = (
            Matrix.Translation(Vector(center))
            @ Matrix.Rotation(rot[2], 4, "Z")
            @ Matrix.Rotation(rot[1], 4, "Y")
            @ Matrix.Rotation(rot[0], 4, "X")
            @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
        )
        res = bmesh.ops.create_cube(self.bm, size=1.0, matrix=mat)
        vset = set(res["verts"])
        faces_before = set(self.bm.faces)
        if bevel > 0:
            edges = [e for e in self.bm.edges if e.verts[0] in vset and e.verts[1] in vset]
            bres = bmesh.ops.bevel(
                self.bm, geom=edges, offset=bevel, offset_type="OFFSET",
                segments=segs, profile=0.55, affect="EDGES", clamp_overlap=True,
            )
            for v in bres.get("verts", []):
                vset.add(v)
        new_f = [f for f in self.bm.faces if f not in faces_before or all(v in vset for v in f.verts)]
        self.bm.normal_update()
        _uv_tile(self.bm, self.uv_layer, tile, u_scale=u_scale, v_scale=v_scale, full_fit=full_fit, face_filter=new_f)

    def add_quad(self, center, width, height, tile, rot=(0, 0, 0)):
        """Single pilot-facing quad (4 verts, 2 tris, normal facing -Z) for HUD/combiner glass or flat displays."""
        u0, v0, du, dv = _tile_bounds(tile, pad=0.004)
        hw, hh = width * 0.5, height * 0.5
        mat = (
            Matrix.Translation(Vector(center))
            @ Matrix.Rotation(rot[2], 4, "Z")
            @ Matrix.Rotation(rot[1], 4, "Y")
            @ Matrix.Rotation(rot[0], 4, "X")
        )
        # Pilot looking +Z sees +X on left, -X on right; (TL, BL, BR, TR) winds normal to -Z!
        pts = [
            (Vector((+hw, +hh, 0.0)), (u0, v0)),
            (Vector((+hw, -hh, 0.0)), (u0, v0 + dv)),
            (Vector((-hw, -hh, 0.0)), (u0 + du, v0 + dv)),
            (Vector((-hw, +hh, 0.0)), (u0 + du, v0)),
        ]
        vs = [self.bm.verts.new(mat @ p) for p, _ in pts]
        f = self.bm.faces.new(vs)
        for lp, (_, uv) in zip(f.loops, pts):
            lp[self.uv_layer].uv = uv

    def add_disc(self, center, radius, tile, segs=32, rot=(0, 0, 0)):
        """True 1:1 circular pilot-facing dial disc (>=32 segs, normal facing -Z)."""
        u0, v0, du, dv = _tile_bounds(tile, pad=0.002)
        mat = (
            Matrix.Translation(Vector(center))
            @ Matrix.Rotation(rot[2], 4, "Z")
            @ Matrix.Rotation(rot[1], 4, "Y")
            @ Matrix.Rotation(rot[0], 4, "X")
        )
        vc = self.bm.verts.new(mat @ Vector((0.0, 0.0, 0.0)))
        ring = []
        uvs = []
        for k in range(segs):
            a = math.tau * k / segs
            ca, sa = math.cos(a), math.sin(a)
            # -cos(a) -> pilot's right at a=0 (u=1), pilot's left at a=pi (u=0); +sin(a) -> top at pi/2 (v=0)
            ring.append(self.bm.verts.new(mat @ Vector((-radius * ca, radius * sa, 0.0))))
            uvs.append((u0 + (0.5 + 0.5 * ca) * du, v0 + (0.5 - 0.5 * sa) * dv))
        uvc = (u0 + 0.5 * du, v0 + 0.5 * dv)
        for k in range(segs):
            kn = (k + 1) % segs
            f = self.bm.faces.new((vc, ring[k], ring[kn]))
            for lp, uv in zip(f.loops, (uvc, uvs[k], uvs[kn])):
                lp[self.uv_layer].uv = uv

    def add_tube(self, p0, p1, r0, tile, segs=24, r1=None, cap_start=True, cap_end=True):
        """Smooth cylinder/frustum with clean cylindrical (angle, axial) UVs — zero barber-pole tearing!"""
        v0, v1 = Vector(p0), Vector(p1)
        diff = v1 - v0
        L = diff.length
        if L < 1e-4:
            return
        r1 = r0 if r1 is None else r1
        self.add_curved_tube([p0, p1], [r0, r1], tile, segs=segs, cap_start=cap_start, cap_end=cap_end)

    def add_curved_tube(self, pts, radii, tile, segs=28, cap_start=True, cap_end=True):
        """Continuous parallel-transport lofted tube with clean seam-free cylindrical UVs."""
        if len(pts) < 2:
            return
        if isinstance(radii, (int, float)):
            radii = [float(radii)] * len(pts)
        u0, v0, du, dv = _tile_bounds(tile)
        P = [Vector(p) for p in pts]
        # Parallel-transport frames so curved arches/goosenecks never twist!
        T0 = (P[1] - P[0]).normalized()
        ref = Vector((0.0, 1.0, 0.0)) if abs(T0.y) < 0.88 else Vector((1.0, 0.0, 0.0))
        U = T0.cross(ref).normalized()
        V = T0.cross(U).normalized()
        rings = []
        cum_s = [0.0]
        for i in range(1, len(P)):
            cum_s.append(cum_s[-1] + (P[i] - P[i - 1]).length)
        tot_s = max(1e-4, cum_s[-1])
        T_prev = T0
        for i, p in enumerate(P):
            if i == 0:
                T = T0
            elif i == len(P) - 1:
                T = (P[i] - P[i - 1]).normalized()
            else:
                T = (P[i + 1] - P[i - 1]).normalized()
            if i > 0:
                q = T_prev.rotation_difference(T)
                U = (q @ U).normalized()
                U = (U - T * U.dot(T)).normalized()
                V = T.cross(U).normalized()
                T_prev = T
            r = radii[i]
            ring = []
            for k in range(segs):
                a = math.tau * k / segs
                ring.append(self.bm.verts.new(p + (U * math.cos(a) + V * math.sin(a)) * r))
            rings.append(ring)

        nr = len(rings)
        for ir in range(nr - 1):
            va = cum_s[ir] / tot_s
            vb = cum_s[ir + 1] / tot_s
            for k in range(segs):
                kn = (k + 1) % segs
                ua = k / float(segs)
                ub = (k + 1) / float(segs)
                f = self.bm.faces.new((rings[ir][k], rings[ir][kn], rings[ir + 1][kn], rings[ir + 1][k]))
                for lp, (uu, vv) in zip(f.loops, ((ua, va), (ub, va), (ub, vb), (ua, vb))):
                    lp[self.uv_layer].uv = (u0 + uu * du, v0 + vv * dv)
        if cap_start:
            vc = self.bm.verts.new(P[0])
            for k in range(segs):
                kn = (k + 1) % segs
                f = self.bm.faces.new((vc, rings[0][kn], rings[0][k]))
                a0, a1 = math.tau * k / segs, math.tau * kn / segs
                for lp, (uu, vv) in zip(f.loops, ((0.5, 0.5), (0.5 + 0.4 * math.cos(a1), 0.5 + 0.4 * math.sin(a1)), (0.5 + 0.4 * math.cos(a0), 0.5 + 0.4 * math.sin(a0)))):
                    lp[self.uv_layer].uv = (u0 + uu * du, v0 + vv * dv)
        if cap_end:
            vc = self.bm.verts.new(P[-1])
            for k in range(segs):
                kn = (k + 1) % segs
                f = self.bm.faces.new((vc, rings[-1][k], rings[-1][kn]))
                a0, a1 = math.tau * k / segs, math.tau * kn / segs
                for lp, (uu, vv) in zip(f.loops, ((0.5, 0.5), (0.5 + 0.4 * math.cos(a0), 0.5 + 0.4 * math.sin(a0)), (0.5 + 0.4 * math.cos(a1), 0.5 + 0.4 * math.sin(a1)))):
                    lp[self.uv_layer].uv = (u0 + uu * du, v0 + vv * dv)

    def add_lathe(self, center, profile_rh, tile, segs=28, rot=(0, 0, 0), cap_bot=True, cap_top=True):
        """Revolved multi-ring 3D body around local +Y axis: profile_rh = [(radius, y_local), ...]."""
        u0, v0, du, dv = _tile_bounds(tile)
        mat = (
            Matrix.Translation(Vector(center))
            @ Matrix.Rotation(rot[2], 4, "Z")
            @ Matrix.Rotation(rot[1], 4, "Y")
            @ Matrix.Rotation(rot[0], 4, "X")
        )
        rings = []
        ys = [h for _, h in profile_rh]
        y_min, y_rng = min(ys), max(1e-4, max(ys) - min(ys))
        for r, h in profile_rh:
            ring = []
            for k in range(segs):
                a = math.tau * k / segs
                ring.append(self.bm.verts.new(mat @ Vector((math.cos(a) * r, h, math.sin(a) * r))))
            rings.append(ring)
        nr = len(rings)
        for ir in range(nr - 1):
            va = 1.0 - (profile_rh[ir][1] - y_min) / y_rng
            vb = 1.0 - (profile_rh[ir + 1][1] - y_min) / y_rng
            for k in range(segs):
                kn = (k + 1) % segs
                ua, ub = k / float(segs), (k + 1) / float(segs)
                f = self.bm.faces.new((rings[ir][k], rings[ir][kn], rings[ir + 1][kn], rings[ir + 1][k]))
                for lp, (uu, vv) in zip(f.loops, ((ua, va), (ub, va), (ub, vb), (ua, vb))):
                    lp[self.uv_layer].uv = (u0 + uu * du, v0 + vv * dv)
        if cap_bot and profile_rh[0][0] > 1e-4:
            vc = self.bm.verts.new(mat @ Vector((0.0, profile_rh[0][1], 0.0)))
            for k in range(segs):
                kn = (k + 1) % segs
                f = self.bm.faces.new((vc, rings[0][kn], rings[0][k]))
                for lp in f.loops:
                    lp[self.uv_layer].uv = (u0 + 0.5 * du, v0 + 0.5 * dv)
        if cap_top and profile_rh[-1][0] > 1e-4:
            vc = self.bm.verts.new(mat @ Vector((0.0, profile_rh[-1][1], 0.0)))
            for k in range(segs):
                kn = (k + 1) % segs
                f = self.bm.faces.new((vc, rings[-1][k], rings[-1][kn]))
                for lp in f.loops:
                    lp[self.uv_layer].uv = (u0 + 0.5 * du, v0 + 0.5 * dv)

    def add_bezel_ring(self, center, radius, thickness, tile, segs=32, screws=True, rot=(0, 0, 0)):
        """Stepped, chamfered 3D circular instrument bezel ring in XY plane with proper annular UVs & corner screws."""
        u0, v0, du, dv = _tile_bounds(tile)
        mat = (
            Matrix.Translation(Vector(center))
            @ Matrix.Rotation(rot[2], 4, "Z")
            @ Matrix.Rotation(rot[1], 4, "Y")
            @ Matrix.Rotation(rot[0], 4, "X")
        )
        # Stepped metallic bezel cross-section: (radial_offset from radius, z_offset where -Z is toward pilot)
        t = thickness
        prof = [
            (-t * 0.15, +t * 0.65),
            (-t * 0.15, -t * 0.30),
            (+t * 0.25, -t * 1.15),
            (+t * 0.88, -t * 1.15),
            (+t * 1.25, -t * 0.55),
            (+t * 1.35, +t * 0.65),
        ]
        np_ = len(prof)
        rings = []
        for i in range(segs):
            a = math.tau * i / segs
            ca, sa = math.cos(a), math.sin(a)
            pts = []
            for dr_, dz_ in prof:
                rr = radius + dr_
                pts.append(self.bm.verts.new(mat @ Vector((rr * ca, rr * sa, dz_))))
            rings.append(pts)
        for i in range(segs):
            ra, rb = rings[i], rings[(i + 1) % segs]
            ua, ub = i / float(segs), (i + 1) / float(segs)
            for j in range(np_):
                jn = (j + 1) % np_
                va, vb = j / float(np_), (j + 1) / float(np_)
                f = self.bm.faces.new((ra[j], rb[j], rb[jn], ra[jn]))
                for lp, (uu, vv) in zip(f.loops, ((ua, va), (ub, va), (ub, vb), (ua, vb))):
                    lp[self.uv_layer].uv = (u0 + uu * du, v0 + vv * dv)
        # 4 recessed corner mounting screws
        if screws:
            sr = radius * 1.07
            for deg in (45, 135, 225, 315):
                a = math.radians(deg)
                p_back = mat @ Vector((math.cos(a) * sr, math.sin(a) * sr, +t * 0.3))
                p_front = mat @ Vector((math.cos(a) * sr, math.sin(a) * sr, -t * 0.7))
                self.add_tube(p_back, p_front, t * 0.42, tile, segs=12)

    def add_mfd_bezel(self, center, width, height, frame_tile, btn_tile, rot=(0, 0, 0), osb_per_side=5, depth=0.014):
        """Beveled 3D MFD frame with recessed screen lip, perimeter OSB pushbuttons, and corner rotary knobs."""
        mat = (
            Matrix.Translation(Vector(center))
            @ Matrix.Rotation(rot[2], 4, "Z")
            @ Matrix.Rotation(rot[1], 4, "Y")
            @ Matrix.Rotation(rot[0], 4, "X")
        )
        bw = 0.015
        hw, hh = width * 0.5, height * 0.5
        # 4 beveled frame bars around recessed screen opening
        bars = [
            ((0.0, +(hh + bw * 0.5), -depth * 0.35), (width + bw * 2.0, bw, depth)),
            ((0.0, -(hh + bw * 0.5), -depth * 0.35), (width + bw * 2.0, bw, depth)),
            ((+(hw + bw * 0.5), 0.0, -depth * 0.35), (bw, height, depth)),
            ((-(hw + bw * 0.5), 0.0, -depth * 0.35), (bw, height, depth)),
        ]
        for lc, sz in bars:
            self.add_box(mat @ Vector(lc), sz, frame_tile, rot=rot, bevel=0.0025, segs=2)
        # Perimeter 3D OSB pushbuttons
        if osb_per_side > 0:
            for k in range(osb_per_side):
                t = -0.36 + 0.72 * k / max(1, osb_per_side - 1)
                for sg in (-1.0, 1.0):
                    # Top/bottom buttons
                    p_tb = mat @ Vector((t * width, sg * (hh + bw * 0.52), -depth * 0.92))
                    self.add_box(p_tb, (0.010, 0.007, 0.005), btn_tile, rot=rot, bevel=0.0012, segs=1)
                    # Left/right buttons
                    p_lr = mat @ Vector((sg * (hw + bw * 0.52), t * height, -depth * 0.92))
                    self.add_box(p_lr, (0.007, 0.010, 0.005), btn_tile, rot=rot, bevel=0.0012, segs=1)
        # Bottom-corner rotary brightness/gain knobs
        for sg in (-1.0, 1.0):
            p0 = mat @ Vector((sg * (hw + bw * 0.45), -(hh + bw * 0.45), -depth * 0.6))
            p1 = mat @ Vector((sg * (hw + bw * 0.45), -(hh + bw * 0.45), -depth * 1.45))
            self.add_tube(p0, p1, 0.0055, btn_tile, segs=24)

    def add_loft_shell(self, rings, tile, closed=False, cap_start=False, cap_end=False):
        """Loft an open or closed sequence of 3D point rows (for arched glare shields & curved sidewalls)."""
        u0, v0, du, dv = _tile_bounds(tile)
        v_grid = [[self.bm.verts.new(Vector(p)) for p in row] for row in rings]
        nr, ns = len(v_grid), len(v_grid[0])
        j_lim = ns if closed else (ns - 1)
        for ir in range(nr - 1):
            va, vb = ir / float(max(1, nr - 1)), (ir + 1) / float(max(1, nr - 1))
            for j in range(j_lim):
                jn = (j + 1) % ns
                ua, ub = j / float(max(1, j_lim)), (j + 1) / float(max(1, j_lim))
                f = self.bm.faces.new((v_grid[ir][j], v_grid[ir][jn], v_grid[ir + 1][jn], v_grid[ir + 1][j]))
                for lp, (uu, vv) in zip(f.loops, ((ua, va), (ub, va), (ub, vb), (ua, vb))):
                    lp[self.uv_layer].uv = (u0 + uu * du, v0 + vv * dv)
        if cap_start and closed:
            vc = self.bm.verts.new(sum((v.co for v in v_grid[0]), Vector()) / ns)
            for j in range(ns):
                jn = (j + 1) % ns
                f = self.bm.faces.new((vc, v_grid[0][jn], v_grid[0][j]))
                for lp in f.loops:
                    lp[self.uv_layer].uv = (u0 + 0.5 * du, v0 + 0.5 * dv)
        if cap_end and closed:
            vc = self.bm.verts.new(sum((v.co for v in v_grid[-1]), Vector()) / ns)
            for j in range(ns):
                jn = (j + 1) % ns
                f = self.bm.faces.new((vc, v_grid[-1][j], v_grid[-1][jn]))
                for lp in f.loops:
                    lp[self.uv_layer].uv = (u0 + 0.5 * du, v0 + 0.5 * dv)

    def add_arched_coaming(self, z_back, z_front, hw_back, hw_front, y_crown_back, y_crown_front,
                           y_edge_back, y_edge_front, thickness, tile, n_arc=32):
        """Smooth >=32-seg HOLLOW arched glare shield hood (caps ONLY the thin hood rim — never seals the arch cavity!)."""
        u0, v0, du, dv = _tile_bounds(tile)

        def arch_row(z, hw, yc, ye, dy_off=0.0):
            pts = []
            for k in range(n_arc + 1):
                th = math.pi * k / float(n_arc)  # 0 (+hw) -> pi (-hw)
                x = math.cos(th) * hw
                y = ye + math.sin(th) * (yc - ye) + dy_off
                pts.append((x, y, z))
            return pts

        z_stations = [
            (z_back, hw_back, y_crown_back, y_edge_back),
            (z_back + 0.25 * (z_front - z_back), hw_back * 0.92 + hw_front * 0.08, y_crown_back * 0.8 + y_crown_front * 0.2, y_edge_back * 0.8 + y_edge_front * 0.2),
            (z_back + 0.65 * (z_front - z_back), hw_back * 0.45 + hw_front * 0.55, y_crown_back * 0.35 + y_crown_front * 0.65, y_edge_back * 0.35 + y_edge_front * 0.65),
            (z_front, hw_front, y_crown_front, y_edge_front),
        ]
        # Build top and bottom vertex grids explicitly so front/rear end rims are quad ribbons (NOT a solid fan!)
        top_g = [[self.bm.verts.new(Vector(p)) for p in arch_row(z, hw, yc, ye, 0.0)] for z, hw, yc, ye in z_stations]
        bot_g = [[self.bm.verts.new(Vector(p)) for p in arch_row(z, hw * 0.97, yc - thickness, ye - thickness * 0.65, 0.0)] for z, hw, yc, ye in z_stations]
        nr = len(z_stations)
        for ir in range(nr - 1):
            va, vb = ir / float(nr - 1), (ir + 1) / float(nr - 1)
            for k in range(n_arc):
                ua, ub = k / float(n_arc), (k + 1) / float(n_arc)
                # Outer top skin
                ft = self.bm.faces.new((top_g[ir][k], top_g[ir][k + 1], top_g[ir + 1][k + 1], top_g[ir + 1][k]))
                for lp, (uu, vv) in zip(ft.loops, ((ua, va), (ub, va), (ub, vb), (ua, vb))):
                    lp[self.uv_layer].uv = (u0 + uu * du, v0 + vv * dv)
                # Inner underside skin (open hollow arch!)
                fb = self.bm.faces.new((bot_g[ir][k + 1], bot_g[ir][k], bot_g[ir + 1][k], bot_g[ir + 1][k + 1]))
                for lp, (uu, vv) in zip(fb.loops, ((ub, va), (ua, va), (ua, vb), (ub, vb))):
                    lp[self.uv_layer].uv = (u0 + uu * du, v0 + vv * dv)
            # Left & right thin side edges
            for k_edge, flip in ((0, False), (n_arc, True)):
                verts_e = (top_g[ir][k_edge], top_g[ir + 1][k_edge], bot_g[ir + 1][k_edge], bot_g[ir][k_edge])
                if flip:
                    verts_e = tuple(reversed(verts_e))
                fe = self.bm.faces.new(verts_e)
                for lp in fe.loops:
                    lp[self.uv_layer].uv = (u0 + 0.5 * du, v0 + 0.5 * dv)
        # Thin ribbon caps along the rear (-Z) lip and front (+Z) lip — leaves the arch 100% HOLLOW!
        for k in range(n_arc):
            ua, ub = k / float(n_arc), (k + 1) / float(n_arc)
            f_back = self.bm.faces.new((top_g[0][k], bot_g[0][k], bot_g[0][k + 1], top_g[0][k + 1]))
            for lp, (uu, vv) in zip(f_back.loops, ((ua, 0.0), (ua, 0.12), (ub, 0.12), (ub, 0.0))):
                lp[self.uv_layer].uv = (u0 + uu * du, v0 + vv * dv)
            f_front = self.bm.faces.new((top_g[-1][k + 1], bot_g[-1][k + 1], bot_g[-1][k], top_g[-1][k]))
            for lp, (uu, vv) in zip(f_front.loops, ((ub, 0.0), (ub, 0.12), (ua, 0.12), (ua, 0.0))):
                lp[self.uv_layer].uv = (u0 + uu * du, v0 + vv * dv)

    def add_arched_panel(self, z_back, z_front, hw, y_bot, y_crown, y_edge, tile, n_arc=32):
        """Arched solid instrument panel bulkhead conforming cleanly underneath an arched glare shield (zero square corners!)."""
        u0, v0, du, dv = _tile_bounds(tile)
        top_b, bot_b, top_f, bot_f = [], [], [], []
        for k in range(n_arc + 1):
            th = math.pi * k / float(n_arc)
            x = math.cos(th) * hw
            yt = y_edge + math.sin(th) * (y_crown - y_edge)
            top_b.append(self.bm.verts.new(Vector((x, yt, z_back))))
            bot_b.append(self.bm.verts.new(Vector((x, y_bot, z_back))))
            top_f.append(self.bm.verts.new(Vector((x, yt, z_front))))
            bot_f.append(self.bm.verts.new(Vector((x, y_bot, z_front))))
        yr = max(1e-4, y_crown - y_bot)
        for k in range(n_arc):
            ua, ub = k / float(n_arc), (k + 1) / float(n_arc)
            va_t = 1.0 - (top_b[k].co.y - y_bot) / yr
            vb_t = 1.0 - (top_b[k + 1].co.y - y_bot) / yr
            # Pilot-facing (-Z) face
            fb = self.bm.faces.new((top_b[k], bot_b[k], bot_b[k + 1], top_b[k + 1]))
            for lp, (uu, vv) in zip(fb.loops, ((ua, va_t), (ua, 1.0), (ub, 1.0), (ub, vb_t))):
                lp[self.uv_layer].uv = (u0 + uu * du, v0 + vv * dv)
            # Forward (+Z) face
            ff = self.bm.faces.new((top_f[k + 1], bot_f[k + 1], bot_f[k], top_f[k]))
            for lp in ff.loops:
                lp[self.uv_layer].uv = (u0 + 0.5 * du, v0 + 0.5 * dv)
            # Top & bottom rims
            ft = self.bm.faces.new((top_b[k], top_b[k + 1], top_f[k + 1], top_f[k]))
            for lp in ft.loops:
                lp[self.uv_layer].uv = (u0 + 0.5 * du, v0 + 0.5 * dv)
            fbot = self.bm.faces.new((bot_b[k + 1], bot_b[k], bot_f[k], bot_f[k + 1]))
            for lp in fbot.loops:
                lp[self.uv_layer].uv = (u0 + 0.5 * du, v0 + 0.5 * dv)

    def add_toggle_switch(self, base_pos, length=0.018, tile_nut=A_ALU, tile_bat=A_ALU, tilt_x=0.22):
        """Detailed 3D aviation toggle switch (hex collar + tapered bat handle pointing toward -Z)."""
        bx, by, bz = base_pos
        self.add_tube((bx, by, bz + 0.004), (bx, by, bz - 0.004), 0.0045, tile_nut, segs=12)
        tip = (bx, by + math.sin(tilt_x) * length, bz - math.cos(tilt_x) * length)
        self.add_tube((bx, by, bz - 0.003), tip, 0.0020, tile_bat, segs=16, r1=0.0032)

    def add_rotary_knob(self, base_pos, radius=0.009, height=0.012, tile=A_GUNMETAL, cap_tile=A_ALU, axis="-Z"):
        bx, by, bz = base_pos
        if axis == "-Z":
            self.add_tube((bx, by, bz + 0.002), (bx, by, bz - height), radius, tile, segs=24, r1=radius * 0.88)
            self.add_tube((bx, by, bz - height), (bx, by, bz - height - 0.002), radius * 0.65, cap_tile, segs=24)
        else:
            self.add_tube((bx, by - 0.002, bz), (bx, by + height, bz), radius, tile, segs=24, r1=radius * 0.88)
            self.add_tube((bx, by + height, bz), (bx, by + height + 0.002, bz), radius * 0.65, cap_tile, segs=24)

    def finalize(self):
        if not self.keep_normals:
            bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        sharp = [e for e in self.bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(40)]
        if sharp:
            bmesh.ops.split_edges(self.bm, edges=sharp)
        bmesh.ops.triangulate(self.bm, faces=self.bm.faces)
        me = bpy.data.meshes.new("air_" + self.name)
        self.bm.to_mesh(me)
        self.bm.free()
        me.update()
        uvd = me.uv_layers.active.data
        vs, idxs, vmap = [], [], {}
        for poly in me.polygons:
            if len(poly.loop_indices) != 3:
                continue
            for li in poly.loop_indices:
                lp = me.loops[li]
                v = me.vertices[lp.vertex_index]
                uv = uvd[li].uv
                key = (
                    round(v.co.x, 5), round(v.co.y, 5), round(v.co.z, 5),
                    round(v.normal.x, 4), round(v.normal.y, 4), round(v.normal.z, 4),
                    round(uv[0], 4), round(uv[1], 4),
                )
                oi = vmap.get(key)
                if oi is None:
                    oi = len(vs)
                    vmap[key] = oi
                    vs.append((v.co.x, v.co.y, v.co.z, v.normal.x, v.normal.y, v.normal.z, uv[0], uv[1]))
                idxs.append(oi)
        bpy.data.meshes.remove(me)
        if len(vs) > 65535:
            raise RuntimeError(f"Cockpit part {self.name} exceeds uint16 vertex limit: {len(vs)}")
        return vs, idxs


# ---------------- Reusable AAA Sculpted Flight Controls ----------------

def _add_accordion_boot(pb, pivot, r_base=0.044, h_boot=0.056):
    """Multi-pleat >=24-seg rubber gaiter boot + anodized floor flange."""
    px, py, pz = pivot
    # Mounting collar ring at floor
    pb.add_tube((px, py - 0.008, pz), (px, py + 0.006, pz), r_base * 1.12, A_GUNMETAL, segs=28)
    prof = []
    n_steps = 12
    for i in range(n_steps + 1):
        t = i / float(n_steps)
        r_lin = r_base * (1.0 - t) + 0.017 * t
        pleat = 0.0045 * math.sin(t * math.pi * 6.0)
        prof.append((max(0.014, r_lin + pleat), t * h_boot))
    pb.add_lathe((px, py, pz), prof, A_RUBBER, segs=28)


def _build_sculpted_stick(pivot, height, style="hotas", tile_grip=A_RUBBER, tile_shaft=A_GUNMETAL):
    """AAA sculpted multi-part flight stick (>=24 segs, zero hazard stripes!)."""
    pb = AirPart("AIR_Stick", gruppe="knueppel", rolle="cockpit", rough=0.62, metal=0.28)
    px, py, pz = pivot
    _add_accordion_boot(pb, pivot, r_base=0.042, h_boot=min(0.055, height * 0.24))

    if style == "cyclic":
        # Airbus H135 S-bend gooseneck cyclic curving aft toward pilot then upright
        pts = [
            (px, py + 0.02, pz),
            (px, py + height * 0.36, pz - 0.015),
            (px, py + height * 0.56, pz - 0.052),
            (px, py + height * 0.72, pz - 0.060),
        ]
        pb.add_curved_tube(pts, [0.013, 0.012, 0.0115, 0.012], tile_shaft, segs=24)
        gx, gy, gz = px, py + height * 0.72, pz - 0.060
    else:
        # Subtle ergonomic curve aft toward pilot
        pts = [
            (px, py + 0.02, pz),
            (px, py + height * 0.40, pz - 0.008),
            (px, py + height * 0.70, pz - 0.020),
        ]
        pb.add_curved_tube(pts, [0.014, 0.0125, 0.012], tile_shaft, segs=24)
        gx, gy, gz = px, py + height * 0.70, pz - 0.020

    gh = height * 0.30
    # Chrome / brass ferrule collar below grip
    ferrule_tile = A_BRASS if style == "wood" else A_ALU
    pb.add_tube((gx, gy - 0.004, gz), (gx, gy + 0.010, gz), 0.0155, ferrule_tile, segs=24)

    # Sculpted contoured grip body (lathe profile with palm swell & finger taper)
    g_prof = [
        (0.014, 0.008),
        (0.020, gh * 0.22),
        (0.022, gh * 0.52),
        (0.019, gh * 0.78),
        (0.024, gh * 0.94),
        (0.021, gh * 1.00),
    ]
    pb.add_lathe((gx, gy, gz), g_prof, tile_grip, segs=28, rot=(0.12, 0.0, 0.0))

    # Ergonomic palm rest shelf on outer/right side + forward trigger
    if style in ("hotas", "cyclic"):
        pb.add_box((gx - 0.014, gy + gh * 0.18, gz - 0.004), (0.024, 0.010, 0.036), A_GUNMETAL, rot=(0.12, 0, -0.18), bevel=0.003, segs=2)
    pb.add_box((gx, gy + gh * 0.68, gz + 0.020), (0.008, 0.024, 0.014), A_CRIMSON if style != "wood" else A_BRASS, rot=(0.25, 0, 0), bevel=0.002, segs=1)

    # Top head switch cluster (dark castle hat + crimson weapon/PTT button — ZERO yellow/black stripes!)
    top_y = gy + gh * 0.98
    pb.add_tube((gx + 0.008, top_y, gz - 0.002), (gx + 0.008, top_y + 0.012, gz - 0.004), 0.009, A_GUNMETAL, segs=24, r1=0.011)
    pb.add_tube((gx - 0.008, top_y - 0.002, gz - 0.004), (gx - 0.008, top_y + 0.009, gz - 0.006), 0.0055, A_CRIMSON, segs=24)
    return pb


def _build_quadrant_housing(tub, trim, center, size_z=0.18, tile_box=A_TACTICAL, tile_gate=A_ALU, mix_knob=True):
    """Multi-layered beveled left-wall throttle quadrant housing with slotted gate, friction wheel & optional mixture lever."""
    cx, cy, cz = center
    # Main beveled console housing
    tub.add_box((cx, cy, cz), (0.068, 0.082, size_z), tile_box, bevel=0.010, segs=2)
    # Brushed metal top gate plate with dark throttle slot
    trim.add_box((cx, cy + 0.043, cz), (0.056, 0.006, size_z * 0.86), tile_gate, bevel=0.0018, segs=1)
    tub.add_box((cx - 0.006, cy + 0.0465, cz), (0.012, 0.003, size_z * 0.72), A_RUBBER)
    # Knurled side friction wheel (>=24 segs) facing inboard (-X)
    trim.add_tube((cx - 0.032, cy + 0.006, cz + 0.01), (cx - 0.048, cy + 0.006, cz + 0.01), 0.024, A_GUNMETAL, segs=28)
    trim.add_tube((cx - 0.047, cy + 0.006, cz + 0.01), (cx - 0.052, cy + 0.006, cz + 0.01), 0.014, tile_gate, segs=24)
    # Optional companion mixture / prop lever (crimson knob)
    if mix_knob:
        mx = cx + 0.016
        trim.add_tube((mx, cy + 0.02, cz - 0.018), (mx, cy + 0.095, cz - 0.025), 0.0045, tile_gate, segs=16)
        trim.add_lathe((mx, cy + 0.095, cz - 0.025), [(0.005, 0.0), (0.012, 0.008), (0.012, 0.018), (0.006, 0.024)], A_CRIMSON, segs=24)


def _build_throttle_lever(pivot, height, style="quadrant", tile_arm=A_ALU, tile_grip=A_GUNMETAL):
    """AAA sculpted throttle lever (zero hazard stripes!)."""
    pb = AirPart("AIR_Throttle", gruppe="schub", rolle="cockpit", rough=0.45, metal=0.42)
    px, py, pz = pivot
    if style == "hotas":
        # Twin-barrel split fighter HOTAS throttle grip
        pb.add_curved_tube([(px, py, pz), (px - 0.008, py + height * 0.55, pz + 0.006), (px - 0.016, py + height * 0.90, pz + 0.012)],
                           [0.010, 0.009, 0.009], tile_arm, segs=24)
        gx, gy, gz = px - 0.028, py + height * 0.92, pz + 0.012
        # Left & right split throttle grip halves
        pb.add_tube((gx - 0.030, gy, gz - 0.006), (gx + 0.026, gy, gz - 0.006), 0.017, A_RUBBER, segs=24, r1=0.015)
        pb.add_tube((gx - 0.028, gy + 0.006, gz + 0.014), (gx + 0.024, gy + 0.006, gz + 0.014), 0.014, A_GUNMETAL, segs=24)
        # Thumb slew hat & crimson speedbrake toggle
        pb.add_tube((gx - 0.028, gy + 0.004, gz), (gx - 0.040, gy + 0.004, gz), 0.008, A_GUNMETAL, segs=24)
        pb.add_box((gx + 0.002, gy + 0.018, gz + 0.004), (0.012, 0.008, 0.010), A_CRIMSON, bevel=0.002, segs=1)
    else:
        pb.add_curved_tube([(px, py, pz), (px - 0.004, py + height * 0.88, pz + 0.005)], [0.007, 0.0065], tile_arm, segs=24)
        gx, gy, gz = px - 0.006, py + height * 0.90, pz + 0.005
        # Sculpted ribbed aviation throttle barrel knob
        pb.add_tube((gx - 0.028, gy, gz), (gx + 0.026, gy, gz), 0.017, tile_grip, segs=28, r1=0.015)
        for ox in (-0.018, 0.0, 0.016):
            pb.add_tube((gx + ox - 0.002, gy, gz), (gx + ox + 0.002, gy, gz), 0.0185, A_RUBBER, segs=24)
        # End cap medallion
        pb.add_tube((gx - 0.027, gy, gz), (gx - 0.031, gy, gz), 0.012, A_CRIMSON if style == "stunt" else A_BRASS, segs=24)
    return pb


def _build_pedals(center_x, z_ped, y_ped, width=0.34, tile_pad=A_GUNMETAL, tile_bar=A_ALU):
    """Multi-part cast-aluminum aircraft rudder pedals with >=24-seg pivot tubes, stirrups & return springs."""
    pb = AirPart("AIR_Pedals", gruppe="pedale", rolle="cockpit", rough=0.42, metal=0.68)
    for sg in (-1.0, 1.0):
        px = center_x + sg * width * 0.36
        # Cast pedal plate + ribbed toe-brake treads
        pb.add_box((px, y_ped, z_ped), (0.078, 0.112, 0.014), tile_pad, rot=(0.26, 0, 0), bevel=0.004, segs=2)
        for ry in (-0.034, -0.012, 0.010, 0.032):
            pb.add_box((px, y_ped + ry, z_ped - 0.007 + ry * 0.25), (0.066, 0.008, 0.004), A_RUBBER, rot=(0.26, 0, 0))
        # Heel stirrup bar & torque tube linkage (>=24 segs)
        pb.add_tube((px - 0.038, y_ped - 0.052, z_ped - 0.014), (px + 0.038, y_ped - 0.052, z_ped - 0.014), 0.006, tile_bar, segs=24)
        pb.add_tube((px, y_ped - 0.030, z_ped + 0.010), (px, y_ped - 0.030, z_ped + 0.095), 0.009, tile_bar, segs=24)
        pb.add_tube((px, y_ped + 0.025, z_ped + 0.012), (px, y_ped + 0.015, z_ped + 0.088), 0.0065, A_GUNMETAL, segs=24)
    return pb


# ==============================================================================
# 1. WW2 P-51D MUSTANG (rcflug_p51)
# ==============================================================================

def build_p51():
    tub = AirPart("P51_Tub", rough=0.64, metal=0.42)
    pnl = AirPart("P51_Panel", rolle="cockpit_emissive", rough=0.18, metal=0.05, keep_normals=True)
    hud = AirPart("P51_K14Sight", rolle="cockpit_hud", rough=0.05, metal=0.0, keep_normals=True)
    trim = AirPart("P51_Frame", rough=0.36, metal=0.72)

    # Ribbed olive-drab zinc-chromate sidewalls + full flared outer sill skirts meeting Rumpf (vr_cut y=0.42) seamlessly!
    for sg in (-1.0, 1.0):
        # Inner cockpit wall
        tub.add_box((sg * 0.315, 0.545, -0.16), (0.042, 0.33, 1.12), A_OLIVE, bevel=0.008, segs=2)
        # Flared upper sill decking + outer flank skirt sealing down to y=0.40 at x=±0.47 (zero silver wedges & zero side gap!)
        tub.add_box((sg * 0.395, 0.668, -0.16), (0.165, 0.088, 1.12), A_OLIVE, rot=(0, 0, sg * -0.14), bevel=0.012, segs=2)
        tub.add_box((sg * 0.460, 0.530, -0.16), (0.042, 0.28, 1.12), A_OLIVE, bevel=0.008, segs=1)
        # Structural vertical fuselage formers + longitudinal stringers
        for z_rib in (-0.54, -0.28, -0.02, 0.22):
            tub.add_box((sg * 0.285, 0.545, z_rib), (0.024, 0.31, 0.022), A_OLIVE, bevel=0.004, segs=1)
        tub.add_box((sg * 0.292, 0.56, -0.16), (0.016, 0.020, 1.06), A_OLIVE, bevel=0.003, segs=1)
        # Brushed canopy slide rail on inner sill
        trim.add_tube((sg * 0.315, 0.712, -0.68), (sg * 0.315, 0.712, 0.34), 0.012, A_GUNMETAL, segs=24)

    # Floorboard + heel boards + solid front firewall sealing behind panel
    tub.add_box((0.0, 0.375, -0.16), (0.64, 0.04, 1.12), A_OLIVE, bevel=0.008, segs=1)
    for sg in (-1.0, 1.0):
        tub.add_box((sg * 0.14, 0.402, 0.14), (0.14, 0.014, 0.44), A_GUNMETAL, bevel=0.003, segs=1)
    tub.add_box((0.0, 0.54, 0.365), (0.66, 0.35, 0.045), A_OLIVE, bevel=0.01, segs=1)

    # Contoured tapered matte-black glare shield (y_top=0.725, tucked cleanly inside Frontscheibe -> reveals full P-51D nose!)
    tub.add_arched_coaming(
        z_back=0.258, z_front=0.455,
        hw_back=0.318, hw_front=0.215,
        y_crown_back=0.725, y_crown_front=0.718,
        y_edge_back=0.698, y_edge_front=0.695,
        thickness=0.020, tile=A_RUBBER, n_arc=32,
    )

    # Recessed dark charcoal arched instrument panel face conforming smoothly beneath glare shield
    tub.add_arched_panel(0.285, 0.325, 0.295, 0.475, 0.710, 0.688, A_GUNMETAL, n_arc=32)

    # 6 true 1:1 circular WW2 USAAF gauges (32-seg discs aligned 1:1 with 32-seg beveled 3D bezels!)
    p51_dials = [
        (+0.132, 0.654, A_P51_ASI), (0.000, 0.654, A_P51_ATT), (-0.132, 0.654, A_P51_ALT),
        (+0.132, 0.566, A_P51_RPM), (0.000, 0.566, A_P51_MAN), (-0.132, 0.566, A_P51_TMP),
    ]
    for bx, by, dtile in p51_dials:
        pnl.add_disc((bx, by, 0.281), 0.032, dtile, segs=32)
        trim.add_bezel_ring((bx, by, 0.281), 0.0322, 0.0048, A_GUNMETAL, segs=32, screws=True)

    # Lower USAAF switch placard + 6 crisp 3D toggle switches + guarded red master/starter switch
    pnl.add_quad((0.0, 0.506, 0.281), 0.36, 0.036, A_P51_PLAC)
    for sx in (-0.15, -0.09, -0.03, 0.03, 0.09, 0.15):
        trim.add_toggle_switch((sx, 0.494, 0.282), length=0.016, tile_nut=A_ALU, tile_bat=A_ALU)
    trim.add_box((+0.22, 0.58, 0.282), (0.024, 0.046, 0.018), A_CRIMSON, bevel=0.003, segs=1)
    trim.add_rotary_knob((-0.22, 0.58, 0.282), radius=0.012, height=0.014, tile=A_GUNMETAL, cap_tile=A_ALU)

    # Sculpted multi-part K-14 Gyro Gunsight body (>=28-seg drum + range dial + leather crash pad + glass brackets)
    # Positioned at y=0.724..0.785, z=0.27..0.35; NO duplicate box behind glass (Cockpit_Alt is hidden!)
    trim.add_box((0.0, 0.748, 0.305), (0.092, 0.044, 0.095), A_GUNMETAL, bevel=0.008, segs=2)
    trim.add_lathe((0.0, 0.752, 0.312), [(0.036, 0.0), (0.036, 0.034), (0.030, 0.042), (0.024, 0.042)], A_TACTICAL, segs=28)
    # Recessed collimator optical glass ring on top of gyro drum
    trim.add_bezel_ring((0.0, 0.793, 0.312), 0.026, 0.0035, A_ALU, segs=28, screws=False, rot=(math.radians(90), 0, 0))
    # Pilot-facing leather forehead crash pad on rear of gunsight
    tub.add_box((0.0, 0.758, 0.252), (0.068, 0.034, 0.020), A_LEATHER, bevel=0.008, segs=2)
    # Side range-adjustment knurled dial
    trim.add_tube((-0.044, 0.752, 0.295), (-0.062, 0.752, 0.295), 0.014, A_BRASS, segs=24)
    # Twin slanted metallic combiner glass brackets
    for sg in (-1.0, 1.0):
        trim.add_tube((sg * 0.044, 0.786, 0.310), (sg * 0.044, 0.864, 0.246), 0.0042, A_GUNMETAL, segs=24)
    # SINGLE pilot-facing quad (4 verts / 2 tris!) for additive amber K-14 reticle — ZERO ghosting, ZERO black box behind it!
    hud.add_quad((0.0, 0.832, 0.276), 0.088, 0.084, A_P51_SIGHT, rot=(math.radians(-38), 0, 0))

    # Authentic left-wall P-51D throttle quadrant console (zero floating hazard-striped bar!)
    _build_quadrant_housing(tub, trim, (0.255, 0.555, 0.02), size_z=0.19, tile_box=A_OLIVE, tile_gate=A_ALU, mix_knob=True)

    # Sculpted KG-13 stick framed cleanly in bottom center while staying 100% clear below all 6 gauges!
    stick = _build_sculpted_stick((0.0, 0.415, 0.05), 0.220, style="kg13", tile_grip=A_RUBBER, tile_shaft=A_GUNMETAL)
    thr = _build_throttle_lever((0.248, 0.565, 0.02), 0.115, style="quadrant", tile_arm=A_ALU, tile_grip=A_GUNMETAL)
    ped = _build_pedals(0.0, 0.28, 0.45, width=0.34, tile_pad=A_ALU, tile_bar=A_GUNMETAL)

    return (
        [tub, pnl, hud, trim, stick, thr, ped],
        [0.0, 0.90, -0.36],
        [-0.78, 0.42, 0.36, 1.0],
        {"pivot": [0.0, 0.415, 0.05]},
        {"pivot": [0.248, 0.565, 0.02]},
        {"pivot": [0.0, 0.45, 0.28]},
        ["Steuerknueppel", "Cockpit_Alt"],
    )


# ==============================================================================
# 2. VIPERJET SPORT EDF FIGHTER JET (rcflug_jet)
# ==============================================================================

def build_jet():
    tub = AirPart("JET_Tub", rough=0.52, metal=0.44)
    pnl = AirPart("JET_MFDs", rolle="cockpit_emissive", rough=0.14, metal=0.05, keep_normals=True)
    hud = AirPart("JET_HUD", rolle="cockpit_hud", rough=0.05, metal=0.0, keep_normals=True)
    trim = AirPart("JET_CanopyBow", rough=0.34, metal=0.70)

    # Enclosed cockpit tub floor & arched forward firewall bulkhead (zero open-air gaps, zero square shoulders!)
    tub.add_box((0.0, 0.28, 1.24), (0.86, 0.045, 1.62), A_TACTICAL, bevel=0.01, segs=1)
    tub.add_arched_panel(1.91, 1.97, 0.355, 0.28, 0.610, 0.495, A_TACTICAL, n_arc=32)

    # Sloped outer fuselage-hugging sidewalls + padded gunmetal canopy sill rails + latches
    for sg in (-1.0, 1.0):
        # Continuous lofted outer sidewall closing fuselage flanks from z=0.45 to z=2.12
        wall_st = [
            (0.45, 0.465, 0.440, 0.28, 0.565),
            (1.05, 0.465, 0.435, 0.28, 0.555),
            (1.54, 0.430, 0.400, 0.28, 0.535),
            (1.94, 0.370, 0.345, 0.28, 0.505),
            (2.14, 0.325, 0.300, 0.28, 0.450),
        ]
        w_rings = []
        for wz, xo, xi, yb, yt in wall_st:
            # Closed quadrilateral section per station
            w_rings.append([(sg * xi, yb, wz), (sg * xo, yb, wz), (sg * xo, yt, wz), (sg * xi, yt, wz)])
        tub.add_loft_shell(w_rings, A_TACTICAL, closed=True, cap_start=True, cap_end=True)

        # Padded gunmetal canopy sill rail conforming to Kabine edge (>=24 segs)
        sill_pts = [
            (sg * 0.445, 0.568, 0.45),
            (sg * 0.445, 0.560, 1.05),
            (sg * 0.415, 0.540, 1.54),
            (sg * 0.360, 0.510, 1.92),
            (sg * 0.310, 0.455, 2.14),
        ]
        trim.add_curved_tube(sill_pts, 0.020, A_GUNMETAL, segs=24)
        # Canopy locking latch hooks along sill
        for lz in (0.95, 1.38):
            trim.add_box((sg * 0.412, 0.555, lz), (0.026, 0.018, 0.048), A_ALU, bevel=0.003, segs=1)

        # Side avionics console boxes + XZ-mapped 2D switch panels (ZERO 1D smear!)
        tub.add_box((sg * 0.325, 0.415, 1.24), (0.165, 0.21, 1.18), A_TACTICAL, bevel=0.018, segs=2)
        tub.add_box((sg * 0.320, 0.525, 1.24), (0.135, 0.012, 0.86), A_JET_SIDE, full_fit=True)
        # 3D rotary knobs & guarded toggle switches on each side console
        for kz in (1.10, 1.24, 1.38, 1.54, 1.66):
            trim.add_rotary_knob((sg * 0.345, 0.532, kz), radius=0.0085, height=0.011, tile=A_GUNMETAL, cap_tile=A_ALU, axis="+Y")
            trim.add_tube((sg * 0.285, 0.530, kz), (sg * 0.285, 0.545, kz - 0.004), 0.0025, A_ALU, segs=12)

    # Curved matte-black glare shield coaming + sloped forward nose deck extending smoothly to z=2.38 inside Kabine!
    tub.add_arched_coaming(
        z_back=1.728, z_front=1.96,
        hw_back=0.382, hw_front=0.345,
        y_crown_back=0.658, y_crown_front=0.630,
        y_edge_back=0.585, y_edge_front=0.515,
        thickness=0.020, tile=A_RUBBER, n_arc=36,
    )
    # Sloped nose coaming deck forward to z=2.38 (seals forward gap beneath bubble windshield!)
    tub.add_arched_coaming(
        z_back=1.95, z_front=2.36,
        hw_back=0.345, hw_front=0.205,
        y_crown_back=0.625, y_crown_front=0.375,
        y_edge_back=0.510, y_edge_front=0.305,
        thickness=0.020, tile=A_RUBBER, n_arc=28,
    )

    # Recessed arched main avionics bulkhead conforming cleanly beneath glare shield (zero square corners!)
    tub.add_arched_panel(1.755, 1.815, 0.355, 0.365, 0.642, 0.575, A_TACTICAL, n_arc=36)

    # Split 1:1 Left PFD + Right Radar/Sys MFD (0.165 x 0.165 m each!) flanking Central UFC/Gear Panel!
    # Glare shield lip ends at z=1.728, y_bottom=0.630 -> sightline clears MFD top (y=0.6025) by >2 cm!
    mfd_z = 1.745
    pnl.add_quad((+0.155, 0.520, mfd_z), 0.165, 0.165, A_JET_PFD)
    pnl.add_quad((-0.155, 0.520, mfd_z), 0.165, 0.165, A_JET_RADAR)
    # 1:1 square central UFC panel (0.098 x 0.098 m -> stretch = 1.00x, zero vertical distortion!)
    pnl.add_quad((0.000, 0.546, mfd_z), 0.098, 0.098, A_JET_UFC)

    # Beveled 3D MFD frames with 20 OSB perimeter buttons + corner knobs on BOTH MFDs
    trim.add_mfd_bezel((+0.155, 0.520, mfd_z), 0.165, 0.165, A_GUNMETAL, A_ALU, osb_per_side=5, depth=0.013)
    trim.add_mfd_bezel((-0.155, 0.520, mfd_z), 0.165, 0.165, A_GUNMETAL, A_ALU, osb_per_side=5, depth=0.013)
    # Central 1:1 UFC frame + lower landing-gear / flap switch subpanel + Master Caution / Master Arm pushbuttons
    trim.add_mfd_bezel((0.000, 0.546, mfd_z), 0.098, 0.098, A_GUNMETAL, A_ALU, osb_per_side=0, depth=0.010)
    trim.add_box((0.000, 0.466, mfd_z + 0.002), (0.098, 0.044, 0.012), A_GUNMETAL, bevel=0.003, segs=2)
    for sx in (-0.028, 0.0, 0.028):
        trim.add_rotary_knob((sx, 0.466, mfd_z - 0.004), radius=0.008, height=0.010, tile=A_GUNMETAL, cap_tile=A_ALU, axis="-Z")
    trim.add_box((+0.036, 0.614, mfd_z - 0.005), (0.022, 0.014, 0.010), A_CRIMSON, bevel=0.002, segs=1)
    trim.add_box((-0.036, 0.614, mfd_z - 0.005), (0.022, 0.014, 0.010), A_BRASS, bevel=0.002, segs=1)

    # 3D HUD Projector Base + Recessed Collimator Lens + Dual-Strut Combiner Frame + SINGLE-QUAD JET_HUD!
    trim.add_box((0.0, 0.668, 1.76), (0.175, 0.036, 0.135), A_GUNMETAL, bevel=0.008, segs=2)
    trim.add_bezel_ring((0.0, 0.686, 1.75), 0.044, 0.005, A_ALU, segs=32, screws=False, rot=(math.radians(90), 0, 0))
    for sg in (-1.0, 1.0):
        trim.add_curved_tube([
            (sg * 0.078, 0.680, 1.745),
            (sg * 0.078, 0.740, 1.702),
            (sg * 0.078, 0.816, 1.648),
        ], [0.0065, 0.0055, 0.0050], A_ALU, segs=24)
        # Small corner clamping bracket
        trim.add_box((sg * 0.078, 0.692, 1.738), (0.014, 0.020, 0.018), A_GUNMETAL, bevel=0.002, segs=1)
    # SINGLE pilot-facing quad (4 verts, 2 tris!) — ZERO double-mirrored additive ghosting!
    hud.add_quad((0.0, 0.766, 1.682), 0.148, 0.118, A_JET_HUD, rot=(math.radians(-35), 0, 0))

    # Smooth continuous 36-chord x 28-seg lofted Canopy Bow Arch seated cleanly onto sills at z=1.54 (INSIDE Kabine yt=0.888!)
    bow_pts = []
    n_bow = 36
    for k in range(n_bow + 1):
        a = math.pi * k / float(n_bow)
        bow_pts.append((0.412 * math.cos(a), 0.535 + 0.322 * math.sin(a), 1.54))
    trim.add_curved_tube(bow_pts, 0.016, A_GUNMETAL, segs=28, cap_start=True, cap_end=True)
    # Subtle inner metallic trim lip + canopy bow grab handles
    bow_in = [(0.398 * math.cos(math.pi * k / 36.0), 0.535 + 0.308 * math.sin(math.pi * k / 36.0), 1.54) for k in range(37)]
    trim.add_curved_tube(bow_in, 0.006, A_TACTICAL, segs=20, cap_start=True, cap_end=True)
    for sg in (-1.0, 1.0):
        trim.add_curved_tube([
            (sg * 0.365, 0.62, 1.54),
            (sg * 0.335, 0.66, 1.54),
            (sg * 0.325, 0.71, 1.54),
        ], 0.0055, A_ALU, segs=16)

    # Left-console slotted HOTAS throttle quadrant base
    _build_quadrant_housing(tub, trim, (0.315, 0.525, 1.46), size_z=0.22, tile_box=A_GUNMETAL, tile_gate=A_ALU, mix_knob=False)

    # Sculpted HOTAS stick (y_max <= 0.605 -> clears both MFDs & UFC keypad!), split HOTAS throttle, low footwell pedals (y_max <= 0.39!)
    stick = _build_sculpted_stick((0.0, 0.370, 1.50), 0.228, style="hotas", tile_grip=A_RUBBER, tile_shaft=A_GUNMETAL)
    thr = _build_throttle_lever((0.310, 0.540, 1.46), 0.105, style="hotas", tile_arm=A_GUNMETAL, tile_grip=A_RUBBER)
    ped = _build_pedals(0.0, 1.82, 0.335, width=0.34, tile_pad=A_GUNMETAL, tile_bar=A_ALU)

    return (
        [tub, pnl, hud, trim, stick, thr, ped],
        [0.0, 0.80, 1.04],
        [0.45, 0.48, 1.96, 1.0],
        {"pivot": [0.0, 0.370, 1.50]},
        {"pivot": [0.310, 0.540, 1.46]},
        {"pivot": [0.0, 0.335, 1.82]},
        ["Steuerknueppel", "Cockpit_Innen"],
    )


# ==============================================================================
# 3. EXTRA 330SC AEROBATIC (rcflug_stunt)
# ==============================================================================

def build_stunt():
    tub = AirPart("STUNT_Tub", rough=0.36, metal=0.18)
    pnl = AirPart("STUNT_Dials", rolle="cockpit_emissive", rough=0.16, metal=0.05, keep_normals=True)
    truss = AirPart("STUNT_Truss", rough=0.28, metal=0.78)

    # Carbon cockpit floor + flared canopy-sill cheeks covering vr_cut shoulders cleanly!
    tub.add_box((0.0, 0.345, 0.24), (0.88, 0.04, 1.44), A_CARBON, bevel=0.01, segs=1)
    for sg in (-1.0, 1.0):
        # Inner carbon sidewall
        tub.add_box((sg * 0.365, 0.465, 0.24), (0.045, 0.24, 1.44), A_CARBON, bevel=0.012, segs=2)
        # Flared outer canopy-sill cheek sealing out to |x|=0.465 (eliminates red hull chop bleed!)
        tub.add_box((sg * 0.425, 0.475, 0.24), (0.095, 0.19, 1.44), A_CARBON, rot=(0, 0, sg * -0.18), bevel=0.014, segs=2)
        # Matte carbon canopy rail sill lip
        tub.add_curved_tube([
            (sg * 0.445, 0.555, -0.42),
            (sg * 0.450, 0.545, 0.35),
            (sg * 0.445, 0.515, 0.92),
        ], 0.018, A_RUBBER, segs=24)

    # Full-width arched dark carbon firewall bulkhead sealing 100% of footwell livery bleed-through (zero square box corners!)
    tub.add_arched_panel(0.865, 0.940, 0.455, 0.340, 0.665, 0.495, A_CARBON, n_arc=32)

    # Smooth 32-segment HOLLOW Extra-330SC arched carbon/Alcantara glare shield (y_crown=0.695 -> reveals Extra nose cowling & prop!)
    tub.add_arched_coaming(
        z_back=0.710, z_front=0.950,
        hw_back=0.445, hw_front=0.420,
        y_crown_back=0.695, y_crown_front=0.655,
        y_edge_back=0.515, y_edge_front=0.490,
        thickness=0.020, tile=A_RUBBER, n_arc=32,
    )

    # Contoured arched woven-carbon instrument panel backing board conforming smoothly beneath the arched glare shield!
    tub.add_arched_panel(0.782, 0.822, 0.415, 0.440, 0.678, 0.510, A_CARBON, n_arc=32)

    # Clean cylindrical-UV welded steel tubular fuselage truss along inner sidewalls (NO barber-pole stripes, NO canopy-piercing sight posts!)
    for sg in (-1.0, 1.0):
        truss.add_tube((sg * 0.345, 0.385, -0.40), (sg * 0.345, 0.560, 0.86), 0.014, A_ALU, segs=24)
        truss.add_tube((sg * 0.345, 0.560, -0.40), (sg * 0.345, 0.385, 0.86), 0.013, A_ALU, segs=24)
        truss.add_tube((sg * 0.345, 0.560, -0.40), (sg * 0.345, 0.560, 0.86), 0.015, A_ALU, segs=24)
        # Welded truss cluster gusset collar at mid-node
        truss.add_box((sg * 0.345, 0.472, 0.23), (0.022, 0.036, 0.036), A_GUNMETAL, bevel=0.004, segs=1)

    # 4 true 1:1 circular Extra-330SC aerobatic gauges (32-seg discs aligned 1:1 with 32-seg beveled anodized bezels!)
    stunt_dials = [
        (+0.092, 0.612, A_STUNT_KTS), (-0.092, 0.612, A_STUNT_G),
        (+0.092, 0.506, A_STUNT_ALT), (-0.092, 0.506, A_STUNT_RPM),
    ]
    for bx, by, dtile in stunt_dials:
        pnl.add_disc((bx, by, 0.776), 0.043, dtile, segs=32)
        truss.add_bezel_ring((bx, by, 0.776), 0.0435, 0.0052, A_ALU, segs=32, screws=True)

    # Side avionics flanking the 4-pack: left slip-ball + switches + G-reset, right digital COM/XPDR + crimson smoke toggle
    truss.add_box((+0.215, 0.610, 0.778), (0.072, 0.020, 0.014), A_GUNMETAL, bevel=0.004, segs=2)
    truss.add_tube((+0.188, 0.610, 0.770), (+0.242, 0.610, 0.770), 0.0045, A_ALU, segs=24)
    for sy in (0.555, 0.515, 0.478):
        truss.add_toggle_switch((+0.205, sy, 0.778), length=0.016, tile_nut=A_ALU, tile_bat=A_ALU)
    truss.add_rotary_knob((+0.248, 0.540, 0.778), radius=0.011, height=0.014, tile=A_CRIMSON, cap_tile=A_GUNMETAL)

    pnl.add_quad((-0.218, 0.562, 0.776), 0.098, 0.098, A_ANNUNC)
    truss.add_mfd_bezel((-0.218, 0.562, 0.776), 0.098, 0.098, A_GUNMETAL, A_ALU, osb_per_side=0, depth=0.010)
    for sx in (-0.245, -0.215, -0.185):
        truss.add_toggle_switch((sx, 0.482, 0.778), length=0.015, tile_nut=A_GUNMETAL, tile_bat=A_CRIMSON if sx == -0.185 else A_ALU)

    # Left-wall beveled carbon throttle quadrant housing (brought forward into clear 16:9 view!)
    _build_quadrant_housing(tub, truss, (0.312, 0.495, 0.48), size_z=0.18, tile_box=A_CARBON, tile_gate=A_ALU, mix_knob=True)

    # Sculpted shorter carbon stick (y_max <= 0.585 -> zero gauge occlusion!), visible throttle, recessed dark pedals
    stick = _build_sculpted_stick((0.0, 0.365, 0.45), 0.215, style="hotas", tile_grip=A_RUBBER, tile_shaft=A_CARBON)
    thr = _build_throttle_lever((0.304, 0.510, 0.48), 0.105, style="stunt", tile_arm=A_ALU, tile_grip=A_GUNMETAL)
    ped = _build_pedals(0.0, 0.81, 0.395, width=0.34, tile_pad=A_GUNMETAL, tile_bar=A_GUNMETAL)

    return (
        [tub, pnl, truss, stick, thr, ped],
        [0.0, 0.83, -0.02],
        [-0.55, 0.34, 0.92, 1.0],
        {"pivot": [0.0, 0.365, 0.45]},
        {"pivot": [0.304, 0.510, 0.48]},
        {"pivot": [0.0, 0.395, 0.81]},
        ["Steuerknueppel"],
    )


# ==============================================================================
# 4. CLASSIC HIGH-WING BALSA/ORACOVER TRAINER (rcflug)
# ==============================================================================

def build_trainer():
    tub = AirPart("TRAIN_Wood", rough=0.40, metal=0.06)
    pnl = AirPart("TRAIN_BrassPanel", rolle="cockpit_emissive", rough=0.16, metal=0.05, keep_normals=True)
    trim = AirPart("TRAIN_Leather", rough=0.72, metal=0.05)
    brass = AirPart("TRAIN_BrassTrim", rough=0.22, metal=0.88)

    # Cabin floor (y=0.06, z=0.45..1.98) + solid firewall bulkhead (z=1.97) sealing 100% of hollow Rumpf backfaces!
    tub.add_box((0.0, 0.055, 1.215), (0.86, 0.036, 1.54), A_WOOD, bevel=0.008, segs=1)
    tub.add_box((0.0, 0.28, 1.968), (0.90, 0.45, 0.045), A_RUBBER, bevel=0.010, segs=1)
    # Central varnished mahogany floor keel strip
    tub.add_box((0.0, 0.078, 1.24), (0.10, 0.016, 1.44), A_WOOD, bevel=0.004, segs=1)

    # Low wood/leather door sills (y=0.06..0.24) leaving side cabin windows WIDE OPEN!
    for sg in (-1.0, 1.0):
        tub.add_box((sg * 0.425, 0.145, 1.215), (0.044, 0.175, 1.54), A_WOOD, bevel=0.008, segs=2)
        trim.add_box((sg * 0.422, 0.238, 1.215), (0.062, 0.034, 1.54), A_LEATHER, bevel=0.014, segs=2)
        # Front lower corner posts from door sill to glare shield
        brass.add_tube((sg * 0.42, 0.24, 1.94), (sg * 0.42, 0.495, 1.94), 0.016, A_GUNMETAL, segs=24)
        # >=24-seg tubular cabin A-pillars sweeping cleanly from firewall deck up to high-wing leading edge
        brass.add_curved_tube([
            (sg * 0.420, 0.495, 1.94),
            (sg * 0.425, 0.605, 1.68),
            (sg * 0.432, 0.708, 1.42),
        ], 0.014, A_GUNMETAL, segs=24)

    # Slim high-wing carry-through headliner spar tucked flush under wing leading edge (y=0.704 -> opens full panoramic sky!)
    tub.add_box((0.0, 0.706, 1.425), (0.88, 0.020, 0.044), A_WOOD, bevel=0.006, segs=2)
    brass.add_tube((-0.43, 0.696, 1.425), (+0.43, 0.696, 1.425), 0.0065, A_BRASS, segs=24)

    # Curved leather-coamed glare shield flush with Rumpf firewall deck (y_top=0.508 at z=1.70..1.98 -> panoramic nose & prop view!)
    trim.add_arched_coaming(
        z_back=1.695, z_front=1.975,
        hw_back=0.432, hw_front=0.440,
        y_crown_back=0.506, y_crown_front=0.502,
        y_edge_back=0.478, y_edge_front=0.478,
        thickness=0.026, tile=A_LEATHER, n_arc=32,
    )

    # Multi-part 3D wet magnetic compass mounted atop center glare shield (>=24 segs, metallic brass ring!)
    trim.add_box((0.0, 0.514, 1.82), (0.044, 0.016, 0.044), A_GUNMETAL, bevel=0.004, segs=2)
    brass.add_lathe((0.0, 0.518, 1.82), [(0.020, 0.0), (0.026, 0.012), (0.026, 0.032), (0.020, 0.040), (0.010, 0.044)], A_GUNMETAL, segs=28)
    brass.add_bezel_ring((0.0, 0.538, 1.794), 0.016, 0.0032, A_BRASS, segs=28, screws=False)

    # Varnished mahogany instrument panel face (z=1.74, y=0.235..0.492, x=-0.41..+0.41)
    tub.add_box((0.0, 0.365, 1.748), (0.82, 0.255, 0.042), A_WOOD, bevel=0.014, segs=2)
    # Recessed lower dark kick-panel bridging down to floor (closes under-panel gap!)
    tub.add_box((0.0, 0.165, 1.855), (0.84, 0.22, 0.035), A_RUBBER, bevel=0.006, segs=1)

    # 4 true 1:1 circular vintage cream dials (32-seg discs aligned 1:1 with metallic brushed-brass 32-seg 3D bezels!)
    train_dials = [
        (+0.112, 0.426, A_TRAIN_ASI), (-0.112, 0.426, A_TRAIN_CMP),
        (+0.112, 0.312, A_TRAIN_RPM), (-0.112, 0.312, A_TRAIN_ALT),
    ]
    for bx, by, dtile in train_dials:
        pnl.add_disc((bx, by, 1.724), 0.047, dtile, segs=32)
        brass.add_bezel_ring((bx, by, 1.724), 0.0475, 0.0058, A_BRASS, segs=32, screws=True)

    # Flanking vintage brass switchgear: left ignition key + master/mag toggles + breakers, right primer/avionics/radio
    brass.add_bezel_ring((+0.255, 0.425, 1.725), 0.020, 0.004, A_BRASS, segs=28, screws=False)
    brass.add_box((+0.255, 0.425, 1.710), (0.006, 0.024, 0.024), A_BRASS, rot=(0, 0, 0.35), bevel=0.0015, segs=1)
    for sx in (+0.215, +0.255, +0.295):
        brass.add_toggle_switch((sx, 0.352, 1.725), length=0.018, tile_nut=A_BRASS, tile_bat=A_ALU)
    for sx in (+0.215, +0.255, +0.295):
        brass.add_tube((sx, 0.295, 1.728), (sx, 0.295, 1.714), 0.007, A_GUNMETAL, segs=24)

    pnl.add_quad((-0.265, 0.405, 1.724), 0.115, 0.095, A_ANNUNC)
    brass.add_mfd_bezel((-0.265, 0.405, 1.724), 0.115, 0.095, A_GUNMETAL, A_BRASS, osb_per_side=0, depth=0.010)
    # Fuel primer brass T-handle & cabin-heat pull knob
    brass.add_tube((-0.235, 0.310, 1.728), (-0.235, 0.310, 1.700), 0.005, A_BRASS, segs=24)
    brass.add_tube((-0.255, 0.310, 1.698), (-0.215, 0.310, 1.698), 0.007, A_BRASS, segs=24)
    brass.add_rotary_knob((-0.295, 0.310, 1.726), radius=0.012, height=0.016, tile=A_CRIMSON, cap_tile=A_BRASS)

    # Visible left-wall throttle quadrant inside 16:9 frustum (x=+0.28, y=0.27, z=1.60 -> cleanly visible!)
    _build_quadrant_housing(tub, brass, (0.285, 0.255, 1.60), size_z=0.17, tile_box=A_WOOD, tile_gate=A_BRASS, mix_knob=True)

    # Sculpted wooden/leather flight stick (y_top <= 0.375 -> 100% below all 4 brass gauges!), throttle, cast-alu pedals
    stick = _build_sculpted_stick((0.0, 0.075, 1.50), 0.285, style="wood", tile_grip=A_WOOD, tile_shaft=A_ALU)
    thr = _build_throttle_lever((0.278, 0.270, 1.60), 0.105, style="quadrant", tile_arm=A_ALU, tile_grip=A_WOOD)
    ped = _build_pedals(0.0, 1.83, 0.155, width=0.38, tile_pad=A_ALU, tile_bar=A_GUNMETAL)

    return (
        [tub, pnl, trim, brass, stick, thr, ped],
        [0.0, 0.57, 1.15],
        [-0.45, 0.22, 1.98, 1.0],
        {"pivot": [0.0, 0.075, 1.50]},
        {"pivot": [0.278, 0.270, 1.60]},
        {"pivot": [0.0, 0.155, 1.83]},
        ["Kabine"],
    )


# ==============================================================================
# 5. AIRBUS H135 HELIONIX RESCUE HELICOPTER (rcheli_ec135)
# ==============================================================================

def build_ec135():
    tub = AirPart("H135_Tub", rough=0.52, metal=0.28)
    pnl = AirPart("H135_Helionix", rolle="cockpit_emissive", rough=0.14, metal=0.05, keep_normals=True)
    oh = AirPart("H135_Overhead", rolle="cockpit_emissive", rough=0.20, metal=0.10)
    trim = AirPart("H135_Trim", rough=0.34, metal=0.68)

    # Non-slip cabin floor (y=0.32, z=-0.22..0.94)
    tub.add_box((0.0, 0.320, 0.36), (0.76, 0.032, 1.18), A_TACTICAL, bevel=0.008, segs=1)

    # Enclosed left/right lower door sills (x=±0.375) + forward chin-window mullions sealing cleanly down to nose hull (z=0.92)!
    for sg in (-1.0, 1.0):
        # Lower door card + padded sill rail
        tub.add_box((sg * 0.378, 0.440, 0.32), (0.044, 0.240, 1.08), A_TACTICAL, bevel=0.010, segs=2)
        tub.add_box((sg * 0.372, 0.562, 0.32), (0.056, 0.028, 1.08), A_RUBBER, bevel=0.010, segs=2)
        # Emergency door-jettison crimson pull handle on door sill
        trim.add_box((sg * 0.348, 0.495, 0.52), (0.014, 0.020, 0.068), A_CRIMSON, bevel=0.003, segs=1)
        # Forward chin-window frame mullion connecting floor -> nose hull deck at z=0.92..1.05 (nothing floats!)
        tub.add_curved_tube([
            (sg * 0.368, 0.335, 0.86),
            (sg * 0.362, 0.445, 0.90),
            (sg * 0.352, 0.558, 0.88),
        ], 0.018, A_TACTICAL, segs=24)
        # Lower chin sill bar extending forward to nose bulkhead
        tub.add_curved_tube([
            (sg * 0.358, 0.558, 0.86),
            (sg * 0.330, 0.552, 1.02),
            (sg * 0.240, 0.535, 1.18),
            (0.0, 0.545, 1.20),
        ], 0.017, A_TACTICAL, segs=24)
        # Smooth >=24-seg curved interior A-pillar hugging inside of Verglasung up into raised roof brow
        tub.add_curved_tube([
            (sg * 0.358, 0.558, 0.85),
            (sg * 0.342, 0.740, 0.77),
            (sg * 0.312, 0.875, 0.64),
            (sg * 0.295, 0.940, 0.48),
        ], 0.016, A_TACTICAL, segs=24)
        # Side roof rail connecting A-pillar aft to cabin roof
        tub.add_curved_tube([
            (sg * 0.295, 0.940, 0.48),
            (sg * 0.340, 0.955, 0.15),
            (sg * 0.350, 0.955, -0.18),
        ], 0.017, A_TACTICAL, segs=24)

    # Lower forward chin cross-member + dark chin apron closing the tiny red exterior stripe sliver under NAVD/IESI!
    tub.add_box((0.0, 0.345, 0.925), (0.72, 0.048, 0.055), A_TACTICAL, bevel=0.008, segs=2)
    tub.add_box((0.0, 0.445, 0.895), (0.66, 0.095, 0.115), A_TACTICAL, bevel=0.008, segs=1)

    # Smooth >=24-seg curved center windscreen post joining seamlessly into raised upper canopy brow front lip (zero stub!)
    tub.add_curved_tube([
        (0.0, 0.545, 1.19),
        (0.0, 0.735, 1.00),
        (0.0, 0.865, 0.82),
        (0.0, 0.938, 0.61),
    ], 0.014, A_TACTICAL, segs=24)

    # Raised, sleek arched upper canopy brow / headliner (z_front=0.62 -> opens panoramic helicopter sky view!)
    tub.add_arched_coaming(
        z_back=0.14, z_front=0.62,
        hw_back=0.355, hw_front=0.305,
        y_crown_back=0.978, y_crown_front=0.952,
        y_edge_back=0.938, y_edge_front=0.912,
        thickness=0.020, tile=A_TACTICAL, n_arc=28,
    )

    # Recessed upright XZ-mapped Overhead Switch & Circuit-Breaker Panel (top ~9% brow, ZERO red 1D smear!)
    tub.add_box((0.0, 0.946, 0.35), (0.35, 0.022, 0.26), A_TACTICAL, bevel=0.006, segs=2)
    oh.add_box((0.0, 0.932, 0.35), (0.32, 0.008, 0.23), A_OVERHEAD, full_fit=True)
    # 3D overhead Rotor-Brake crimson pull lever at forward edge of overhead panel
    trim.add_box((0.0, 0.920, 0.44), (0.088, 0.012, 0.016), A_CRIMSON, bevel=0.003, segs=1)

    # Authentic Airbus H135 T-shaped Helionix Instrument Binnacle (supported cleanly by central structural column!)
    # Main T-console box: X=[-0.30, +0.26], Y=[0.478, 0.674], Z=[0.720, 0.880]
    tub.add_box((-0.02, 0.576, 0.800), (0.56, 0.196, 0.155), A_TACTICAL, bevel=0.016, segs=2)
    # Central forward support column grounding the T-console down to the cabin floor (zero floating plank!)
    tub.add_box((0.0, 0.405, 0.815), (0.20, 0.165, 0.160), A_TACTICAL, bevel=0.012, segs=2)
    # Compact contoured glare shield overhanging ONLY 1.8 cm in front of Z=0.72 MFD face (ZERO MFD top occlusion!)
    tub.add_arched_coaming(
        z_back=0.702, z_front=0.885,
        hw_back=0.295, hw_front=0.270,
        y_crown_back=0.698, y_crown_front=0.688,
        y_edge_back=0.670, y_edge_front=0.660,
        thickness=0.024, tile=A_RUBBER, n_arc=32,
    )

    # Crisp 1:1 Helionix Dual MFDs + Standby IESI (100% unoccluded from vr_eye=[-0.17, 0.74, 0.16]!)
    mfd_z = 0.718
    # Pilot-primary FND directly in front of right-hand pilot (-0.175), NAVD center-left (+0.022), IESI far-left (+0.175)
    pnl.add_quad((-0.175, 0.576, mfd_z), 0.162, 0.162, A_H135_FND)
    pnl.add_quad((+0.022, 0.576, mfd_z), 0.162, 0.162, A_H135_NAVD)
    pnl.add_quad((+0.176, 0.586, mfd_z), 0.072, 0.072, A_H135_IESI)

    # 3D beveled Helionix MFD frames + perimeter softkeys + corner rotary knobs + IESI bezel
    trim.add_mfd_bezel((-0.175, 0.576, mfd_z), 0.162, 0.162, A_GUNMETAL, A_ALU, osb_per_side=4, depth=0.012)
    trim.add_mfd_bezel((+0.022, 0.576, mfd_z), 0.162, 0.162, A_GUNMETAL, A_ALU, osb_per_side=4, depth=0.012)
    trim.add_mfd_bezel((+0.176, 0.586, mfd_z), 0.072, 0.072, A_GUNMETAL, A_ALU, osb_per_side=0, depth=0.010)
    # Master Warning / Caution annunciator pushbuttons above FND & IESI rotary baro knob
    trim.add_box((-0.235, 0.668, mfd_z - 0.006), (0.026, 0.012, 0.010), A_CRIMSON, bevel=0.002, segs=1)
    trim.add_box((-0.202, 0.668, mfd_z - 0.006), (0.026, 0.012, 0.010), A_BRASS, bevel=0.002, segs=1)
    trim.add_rotary_knob((+0.176, 0.515, mfd_z), radius=0.010, height=0.012, tile=A_GUNMETAL, cap_tile=A_ALU)

    # Low-profile sloped center avionics pedestal (y <= 0.455 -> 100% CLEAR below NAVD MFD!)
    tub.add_box((0.0, 0.382, 0.47), (0.135, 0.115, 0.52), A_TACTICAL, rot=(math.radians(-4), 0, 0), bevel=0.012, segs=2)
    # XZ-mapped FMS / Radio Stack top face (ZERO 1D smear!)
    pnl.add_box((0.0, 0.444, 0.48), (0.116, 0.008, 0.36), A_H135_FMS, rot=(math.radians(-4), 0, 0), full_fit=True)
    # 3D concentric COM/NAV rotary knobs along sides of center pedestal
    for kz in (0.36, 0.44, 0.52, 0.60):
        trim.add_rotary_knob((-0.048, 0.448 + (kz - 0.48) * 0.07, kz), radius=0.0075, height=0.011, tile=A_GUNMETAL, cap_tile=A_ALU, axis="+Y")
        trim.add_rotary_knob((+0.048, 0.448 + (kz - 0.48) * 0.07, kz), radius=0.0075, height=0.011, tile=A_GUNMETAL, cap_tile=A_ALU, axis="+Y")

    # Sculpted gooseneck cyclic stick (right-seat pilot x=-0.17, y_top<=0.515 -> 100% below MFDs!)
    stick = _build_sculpted_stick((-0.17, 0.330, 0.54), 0.185, style="cyclic", tile_grip=A_RUBBER, tile_shaft=A_GUNMETAL)

    # Visible left-hip Airbus H135 Collective lever with twist throttle grip & multi-button switch-box head!
    # Negative maxWinkel (-0.34) so parked collective=0 lowers nicely and raising collective lifts UP!
    col_pb = AirPart("H135_Collective", gruppe="schub", rolle="cockpit", rough=0.45, metal=0.42)
    col_pb.add_box((-0.078, 0.348, 0.24), (0.036, 0.048, 0.068), A_GUNMETAL, bevel=0.006, segs=2)
    col_pb.add_curved_tube([
        (-0.078, 0.362, 0.24),
        (-0.078, 0.435, 0.37),
        (-0.078, 0.510, 0.49),
    ], [0.013, 0.012, 0.013], A_GUNMETAL, segs=24)
    # Ribbed rubber twist-throttle grip sleeve
    col_pb.add_tube((-0.078, 0.460, 0.41), (-0.078, 0.505, 0.485), 0.0175, A_RUBBER, segs=24)
    # Angled H135 collective switch-box head with searchlight/hoist switches
    col_pb.add_box((-0.078, 0.530, 0.525), (0.046, 0.034, 0.076), A_TACTICAL, rot=(math.radians(-30), 0, 0), bevel=0.008, segs=2)
    col_pb.add_tube((-0.078, 0.546, 0.528), (-0.078, 0.556, 0.522), 0.007, A_CRIMSON, segs=24)
    col_pb.add_tube((-0.062, 0.540, 0.515), (-0.062, 0.550, 0.510), 0.006, A_ALU, segs=24)

    # Anti-torque tail-rotor pedals centered on pilot seat (-0.17)
    ped = _build_pedals(-0.17, 0.80, 0.375, width=0.26, tile_pad=A_GUNMETAL, tile_bar=A_ALU)

    return (
        [tub, pnl, oh, trim, stick, col_pb, ped],
        [-0.17, 0.74, 0.16],
        [-0.20, 0.32, 0.92, 1.0],
        {"pivot": [-0.17, 0.330, 0.54]},
        {"pivot": [-0.078, 0.350, 0.24], "maxWinkel": -0.34},
        {"pivot": [-0.17, 0.375, 0.80]},
        ["Cockpit_Innen", "Cockpit_Knueppel", "Scheibenrahmen"],
    )


def export_aircraft(cid, builder):
    parts, eye, vr_cut, kn_meta, schub_meta, ped_meta, hide_list = builder()
    ecken, indizes, teile = [], [], []
    for pb in parts:
        vs, idxs = pb.finalize()
        e0, i0 = len(ecken), len(indizes)
        ecken.extend(vs)
        indizes.extend(idxs)
        teile.append({
            "name": pb.name, "gruppe": pb.gruppe, "rolle": pb.rolle,
            "ecke0": e0, "ecken": len(vs), "index0": i0, "indizes": len(idxs),
            "rough": pb.rough, "metal": pb.metal,
        })
    car_dir = os.path.join(AUTOS_DIR, cid)
    roh = b"".join(struct.pack("<8f", *e) for e in ecken)
    pad = (-len(roh)) % 4
    roh += b"\0" * pad
    idx_ab = len(roh)
    roh += struct.pack(f"<{len(indizes)}H", *indizes)
    open(os.path.join(car_dir, "cockpit.bin"), "wb").write(roh)
    ck_meta = {
        "version": 2,
        "style": f"aircraft_{cid}",
        "atlas": "img/autos/vr_aircraft_cockpit_atlas.webp",
        "vr_eye": eye,
        "vr_cut": vr_cut,
        "hide_old_interior": False,
        "knueppel": kn_meta,
        "schub": schub_meta,
        "pedale": ped_meta,
        "ecken": len(ecken),
        "indizes": len(indizes),
        "indexAb": idx_ab,
        "schritt": 32,
        "teile": teile,
    }
    with io.open(os.path.join(car_dir, "cockpit.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(ck_meta, f, ensure_ascii=False, indent=1)
    ap = os.path.join(car_dir, "auto.json")
    am = json.load(open(ap, encoding="utf-8"))
    am["vr_eye"] = eye
    am["cockpitFov"] = 74
    am["cockpitAusblenden"] = hide_list
    with io.open(ap, "w", encoding="utf-8", newline="\n") as f:
        json.dump(am, f, ensure_ascii=False, indent=2)
    print(f"  OK {cid:14s}: parts={len(teile)} tris={len(indizes)//3:5d} bin={len(roh)//1024:3d}KB eye={eye} cut={vr_cut}")
    return ecken, indizes, eye, teile


def render_proof_sheet(exported):
    os.makedirs(SCRATCH, exist_ok=True)
    shots = []
    for cid, (ecken, indizes, eye, teile) in exported:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        sc = bpy.context.scene
        sc.render.engine = "CYCLES"
        sc.cycles.device = "CPU"
        sc.cycles.samples = 16
        sc.render.resolution_x = 512
        sc.render.resolution_y = 320
        sc.world = bpy.data.worlds.new("W")
        sc.world.use_nodes = True
        bg = sc.world.node_tree.nodes.get("Background")
        bg.inputs[0].default_value = (0.38, 0.56, 0.78, 1.0)
        bg.inputs[1].default_value = 1.15

        global_tris = []
        hud_face_mask = []
        emis_face_mask = []
        for t in teile:
            e0, i0, ni = t["ecke0"], t["index0"], t["indizes"]
            is_hud = (t["rolle"] == "cockpit_hud")
            is_emis = (t["rolle"] == "cockpit_emissive")
            for k in range(0, ni, 3):
                global_tris.append((e0 + indizes[i0 + k], e0 + indizes[i0 + k + 1], e0 + indizes[i0 + k + 2]))
                hud_face_mask.append(is_hud)
                emis_face_mask.append(is_emis)

        def to_b(p):
            return (-p[0], p[2], p[1])

        me = bpy.data.meshes.new(cid)
        me.from_pydata([to_b(e[:3]) for e in ecken], [], global_tris)
        uv_l = me.uv_layers.new(name="UVMap")
        for poly in me.polygons:
            for li in poly.loop_indices:
                vi = me.loops[li].vertex_index
                uv_l.data[li].uv = (ecken[vi][6], 1.0 - ecken[vi][7])
        me.update()
        obj = bpy.data.objects.new(cid, me)
        sc.collection.objects.link(obj)

        img_atlas = bpy.data.images.load(os.path.join(AUTOS_DIR, "vr_aircraft_cockpit_atlas.webp"))
        def make_mat(name, emis_str=0.0, add_trans=False):
            m = bpy.data.materials.new(name)
            m.use_nodes = True
            nt = m.node_tree
            bsdf = nt.nodes.get("Principled BSDF")
            tex = nt.nodes.new("ShaderNodeTexImage")
            tex.image = img_atlas
            nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
            if emis_str > 0:
                nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
                bsdf.inputs["Emission Strength"].default_value = emis_str
            if add_trans:
                bsdf.inputs["Alpha"].default_value = 0.0
                out_n = nt.nodes.get("Material Output")
                em = nt.nodes.new("ShaderNodeEmission")
                em.inputs["Strength"].default_value = 1.6
                nt.links.new(tex.outputs["Color"], em.inputs["Color"])
                tr = nt.nodes.new("ShaderNodeBsdfTransparent")
                ad = nt.nodes.new("ShaderNodeAddShader")
                nt.links.new(tr.outputs[0], ad.inputs[0])
                nt.links.new(em.outputs[0], ad.inputs[1])
                nt.links.new(ad.outputs[0], out_n.inputs["Surface"])
            return m

        obj.data.materials.append(make_mat("M_base", 0.0, False))
        obj.data.materials.append(make_mat("M_emis", 0.75, False))
        obj.data.materials.append(make_mat("M_hud", 1.5, True))
        for fi, poly in enumerate(me.polygons):
            if hud_face_mask[fi]:
                poly.material_index = 2
            elif emis_face_mask[fi]:
                poly.material_index = 1

        ld = bpy.data.lights.new("Sun", "SUN")
        ld.energy = 2.6
        lo = bpy.data.objects.new("Sun", ld)
        lo.rotation_euler = (0.7, 0.2, 0.5)
        sc.collection.objects.link(lo)
        pl = bpy.data.lights.new("Fill", "POINT")
        pl.energy = 28.0
        po = bpy.data.objects.new("Fill", pl)
        po.location = Vector(to_b((eye[0], eye[1] + 0.14, eye[2] + 0.18)))
        sc.collection.objects.link(po)

        cd = bpy.data.cameras.new("Cam")
        cd.lens = 19.0
        co = bpy.data.objects.new("Cam", cd)
        eb = Vector(to_b(eye))
        tb = Vector(to_b((eye[0], eye[1] - 0.19, eye[2] + 0.65)))
        co.location = eb
        co.rotation_euler = (tb - eb).to_track_quat("-Z", "Y").to_euler()
        sc.collection.objects.link(co)
        sc.camera = co
        out_png = os.path.join(SCRATCH, f"ck_{cid}.png")
        sc.render.filepath = out_png
        bpy.ops.render.render(write_still=True)
        shots.append((cid, Image.open(out_png).convert("RGB")))

    sheet = Image.new("RGB", (512 * 3, 320 * 2), (18, 22, 28))
    dr = ImageDraw.Draw(sheet)
    for i, (cid, im) in enumerate(shots):
        x, y = (i % 3) * 512, (i // 3) * 320
        sheet.paste(im, (x, y))
        dr.rectangle([x, y, x + 165, y + 26], fill=(0, 0, 0))
        dr.text((x + 8, y + 6), cid, fill=(255, 255, 255))
    sheet_path = os.path.join(SCRATCH, "aircraft_cockpits_proof.png")
    sheet.save(sheet_path)
    print(f"Rendered proof sheet: {sheet_path}")


def main():
    generate_aircraft_atlas()
    print(f"Blender {bpy.app.version_string}: Building 5 film-reference AAA aircraft cockpits...")
    exported = []
    for cid, fn in [
        ("rcflug_p51", build_p51),
        ("rcflug_jet", build_jet),
        ("rcflug_stunt", build_stunt),
        ("rcflug", build_trainer),
        ("rcheli_ec135", build_ec135),
    ]:
        exported.append((cid, export_aircraft(cid, fn)))
    if "--no-render" not in sys.argv:
        render_proof_sheet(exported)
    print("DONE: 5/5 aircraft cockpits exported.")


if __name__ == "__main__":
    main()
