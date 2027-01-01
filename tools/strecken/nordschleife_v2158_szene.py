#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.1.58: Nuerburgring Nordschleife Film-Reference AAA 3D Landmarks, Bridges & Props.

Run with Blender's bundled Python:
  "C:/Program Files/Blender Foundation/Blender 5.3/5.3/python/bin/python.exe" -B tools/strecken/nordschleife_v2158_szene.py

Builds Film-Reference AAA 3D landmarks, bridges, gantries, grandstands, marshal huts,
FIA digital LED flag panels, geographic Eifel sector signs, 1..20 km posts, radio/camera
towers, rescue SUV, and deep-valley Breidscheid village from the 1-fps video audit
(audit_merged.json, 133 audited landmarks/props across all 8 sectors of the real 6:56.4 lap)
and exports:
  - img/strecken/nordschleife/nordschleife_v2158_aaa.webp (supersampled 2048->1024 PBR+AO atlas)
  - img/strecken/nordschleife/szene.bin
  - img/strecken/nordschleife/szene.json

STRICT RULES:
  - ZERO real-world sponsor brands/logos anywhere! Automated assertion verifies every text string.
  - Film-reference multi-layer beveled geometry, >=24 segs on hero round columns/masts/arches/wheels.
  - Idempotent backup-driven stripping: always reads pristine szene_backup_v2157.{bin,json}.
  - Track clearance: NEVER places any non-bridge/non-gantry prop closer than halb + 2.2*SC to spline.
  - Performance budget: szene.bin <= 4.5 MB, dreiecke.q <= 75,000, dreiecke.p <= 22,000.
"""
import json
import math
import os
import shutil
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
NJ_PATH = os.path.join(REPO, 'img', 'strecken', 'nordschleife.json')
NDIR = os.path.join(REPO, 'img', 'strecken', 'nordschleife')
ATLAS_NAME = 'nordschleife_v2158_aaa.webp'
ATLAS_PATH = os.path.join(NDIR, ATLAS_NAME)

# Primary scratch/reference dir containing audit_merged.json & pristine v2.1.57 backup
BRAIN_REF_DIR = (
    r'C:\Users\roese\.t3\userdata\providers\antigravity'
    r'\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32'
    r'\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e\scratch\nord_ref'
)
AUDIT_PATH = os.path.join(BRAIN_REF_DIR, 'audit_merged.json')
SC = 1.845

# Strictly forbidden real-world sponsor brands (checked automatically on every rendered string!)
FORBIDDEN_BRANDS = (
    'audi', 'bilstein', 'michelin', 'yokohama', 'falken', 'porsche', 'adac', 'pirelli',
    'bmw', 'mercedes', 'amg', 'continental', 'dunlop', 'hankook', 'shell', 'castrol',
    'total', 'mobil', 'zurich', 'allianz', 'warsteiner', 'bitburger', 'dekra', 'tuv',
    'recaro', 'sparco', 'brembo', 'rolex', 'monster', 'red bull', 'gt3', 'r8', 'bbs',
    'nürburgring', 'nuerburgring', 'antoniusbuche', 'sabine', 'schmitz', 'caracciola',
    'touristenfahrten', 'aremberg', 'karussell', 'döttinger', 'hatzenbach', 'brünnchen',
    'pflanzgarten', 'fuchsröhre', 'devils diner',
)


# =============================================================================
# 1. SUPERSAMPLED 2048->1024 PBR + AO ATLAS LAYOUT & GENERATOR
# =============================================================================
# 28 crisp blue-white fictional Eifel motorsport sector signs (7 cols x 4 rows, 100% trademark-free!)
SECTOR_SIGN_SPECS = [
    ('sec_sabine',   'STARTBOGEN'),
    ('sec_hatzen',   'TALWEG'),
    ('sec_hocheich', 'EICHENKUPPE'),
    ('sec_flugpl',   'NORDKUPPE'),
    ('sec_schweden', 'WEGKREUZ'),
    ('sec_aremberg', 'WALDBOGEN'),
    ('sec_fuchs',    'WALDSENKE'),
    ('sec_adenauer', 'FORSTKEHRE'),
    ('sec_metzges',  'FELDKURVE'),
    ('sec_kallen',   'HANGKURVE'),
    ('sec_wehrseif', 'BACHKEHRE'),
    ('sec_breid',    'TALBRÜCKE'),
    ('sec_exmuehle', 'MÜHLSTEIG'),
    ('sec_bergwerk', 'STOLLECK'),
    ('sec_kessel',   'KESSELBOGEN'),
    ('sec_mutkurve', 'SCHNELLBOGEN'),
    ('sec_kloster',  'TALSENKE'),
    ('sec_karuss',   'STEILKEHRE'),
    ('sec_hoheacht', 'HOCHPUNKT'),
    ('sec_hedwig',   'WALDHÖHE'),
    ('sec_wipper',   'S-BOGEN'),
    ('sec_eschbach', 'BACHBOGEN'),
    ('sec_bruenn',   'QUELLBOGEN'),
    ('sec_pflanz',   'HEIDEKUPPE'),
    ('sec_schwalb',  'DOPPELBOGEN'),
    ('sec_galgen',   'KUPPENECK'),
    ('sec_doett',    'LANGGERADE'),
    ('sec_tierg',    'ZIELSENKE'),
]

ATLAS_RECTS = {
    # Row 0 (v=0.004..0.136): 8 core PBR architectural materials
    'conc_wall':       (0.004, 0.004, 0.123, 0.136),
    'conc_dark':       (0.129, 0.004, 0.248, 0.136),
    'seat_red':        (0.254, 0.004, 0.373, 0.136),
    'seat_slate':      (0.379, 0.004, 0.498, 0.136),
    'glass_vip':       (0.504, 0.004, 0.623, 0.136),
    'roof_slate':      (0.629, 0.004, 0.748, 0.136),
    'galv_steel':      (0.754, 0.004, 0.873, 0.136),
    'steel_dark':      (0.879, 0.004, 0.996, 0.136),

    # Row 1 (v=0.142..0.268): 8 facades, pit bays, huts, village, rescue SUV
    'pit_open':        (0.004, 0.142, 0.123, 0.268),
    'pit_shutter':     (0.129, 0.142, 0.248, 0.268),
    'white_arch':      (0.254, 0.142, 0.373, 0.268),
    'red_trim':        (0.379, 0.142, 0.498, 0.268),
    'marshal_eifel':   (0.504, 0.142, 0.623, 0.268),
    'marshal_timber':  (0.629, 0.142, 0.748, 0.268),
    'village_eifel':   (0.754, 0.142, 0.873, 0.268),
    'rescue_suv':      (0.879, 0.142, 0.996, 0.268),

    # Row 2 (v=0.274..0.362): 2 wide hero bridge/gantry banners
    'gantry_galgen':   (0.004, 0.274, 0.496, 0.362),
    'bridge_antonius': (0.504, 0.274, 0.996, 0.362),

    # Row 3 (v=0.368..0.456): 2 wide hero concrete/banner walls
    'wall_t13':        (0.004, 0.368, 0.496, 0.456),
    'wall_karussell':  (0.504, 0.368, 0.996, 0.456),

    # Row 4 (v=0.462..0.554): Aremberg bridge, TF pylon, Hohenrain mesh, DigiFlag, Warning triangle, Chevron
    'bridge_aremberg': (0.004, 0.462, 0.278, 0.554),
    'tf_pylon':        (0.284, 0.462, 0.518, 0.554),
    'hohenrain_mesh':  (0.524, 0.462, 0.672, 0.554),
    'digiflag_amber':  (0.678, 0.462, 0.778, 0.554),
    'warn_kuppe':      (0.784, 0.462, 0.886, 0.554),
    'chevron_rw':      (0.892, 0.462, 0.996, 0.554),

    # Row 5 (v=0.560..0.642): Solar, Orange stripe, T13 timing box, Camper van, Exit TF, Brake boards, Signal disc
    'solar_cell':      (0.004, 0.560, 0.112, 0.642),
    'orange_stripe':   (0.118, 0.560, 0.226, 0.642),
    't13_timing_box':  (0.232, 0.560, 0.368, 0.642),
    'camper_van':      (0.374, 0.560, 0.524, 0.642),
    'sign_exit_tf':    (0.530, 0.560, 0.716, 0.642),
    'brake_202':       (0.722, 0.560, 0.808, 0.642),
    'brake_100':       (0.814, 0.560, 0.900, 0.642),
    'signal_disc':     (0.906, 0.560, 0.996, 0.642),
}

# Rows 6..9 (v=0.648..0.826): 7 cols x 4 rows = 28 Blue-White Geographic Eifel Sector Signs
for si, (skey, _stxt) in enumerate(SECTOR_SIGN_SPECS):
    c_i = si % 7
    r_i = si // 7
    u0 = 0.004 + c_i * 0.142
    v0 = 0.648 + r_i * 0.0445
    ATLAS_RECTS[skey] = (u0, v0, u0 + 0.137, v0 + 0.0405)

# Rows 10..11 (v=0.832..0.996): 10 cols x 2 rows = ALL 20 Iconic Yellow-White Kilometer Posts ('km_01'..'km_20')
for km_i in range(1, 21):
    col_i = (km_i - 1) % 10
    row_i = (km_i - 1) // 10
    u0 = 0.004 + col_i * 0.0994
    v0 = 0.832 + row_i * 0.082
    ATLAS_RECTS[f'km_{km_i:02d}'] = (u0, v0, u0 + 0.094, v0 + 0.077)


def load_font(size):
    for fn in ('C:/Windows/Fonts/arialbd.ttf', 'C:/Windows/Fonts/bahnschrift.ttf', 'C:/Windows/Fonts/segoeui.ttf'):
        if os.path.isfile(fn):
            try:
                return ImageFont.truetype(fn, max(8, int(size)))
            except Exception:
                pass
    return ImageFont.load_default()


def _assert_brand_free(text_list):
    for txt in text_list:
        low = txt.lower()
        for bad in FORBIDDEN_BRANDS:
            # Word-boundary or exact token match so e.g. "MOTORSPORT" isn't tripped
            if bad in low.replace('-', ' ').replace('·', ' ').split() or (len(bad) >= 4 and bad in low):
                raise ValueError(f'FORBIDDEN REAL-WORLD BRAND "{bad}" DETECTED IN ATLAS TEXT: {txt!r}')


def _fit_text(dr, txt, max_w, max_h, start_sz):
    sz = int(start_sz)
    while sz > 10:
        f = load_font(sz)
        bb = dr.textbbox((0, 0), txt, font=f)
        tw, th = bb[2] - bb[0], bb[3] - bb[1]
        if tw <= max_w and th <= max_h:
            return f, bb, tw, th
        sz -= 2
    f = load_font(10)
    bb = dr.textbbox((0, 0), txt, font=f)
    return f, bb, bb[2] - bb[0], bb[3] - bb[1]


def _render_digiflag_ss(out_w, out_h):
    """Supersampled exact 1:1 FIA Digital LED Flag Panel (amber-yellow/green LED dot matrix + black housing)."""
    W, H = 512, 512
    yy = np.linspace(0.0, 1.0, H, dtype=np.float32)[:, None]
    bg = np.array([18.0, 20.0, 24.0], np.float32)[None, None, :] * (1.08 - 0.16 * yy[:, :, None])
    im = Image.fromarray(np.clip(np.broadcast_to(bg, (H, W, 3)).copy(), 0, 255).astype(np.uint8), 'RGB')
    dr = ImageDraw.Draw(im)
    # Recessed matte aluminum housing & visor bevel
    dr.rectangle([0, 0, W - 1, H - 1], outline=(70, 76, 84), width=14)
    dr.rounded_rectangle([18, 18, W - 19, H - 19], radius=22, fill=(11, 13, 16), outline=(92, 98, 108), width=6)
    # Corner mounting bolts
    for bx in (42, W - 43):
        for by in (42, H - 43):
            dr.ellipse([bx - 10, by - 10, bx + 10, by + 10], fill=(120, 126, 136), outline=(28, 30, 36), width=3)
    # Crisp glowing 10x10 circular amber-yellow + green border FIA LED matrix (EXACT 1:1 circles!)
    buf = np.asarray(im, dtype=np.float32).copy()
    grid_n = 10
    xs = np.linspace(86, W - 86, grid_n)
    ys = np.linspace(86, H - 86, grid_n)
    rad = 14.5
    yy_g, xx_g = np.mgrid[0:H, 0:W].astype(np.float32)
    for ri, cy in enumerate(ys):
        for ci, cx in enumerate(xs):
            # Bright amber-yellow active flag field with glowing core + subtle outer ring
            is_border = (ri in (0, grid_n - 1)) or (ci in (0, grid_n - 1))
            is_flag = (2 <= ri <= 7) and (2 <= ci <= 7)
            r = np.hypot(xx_g - cx, yy_g - cy) / rad
            m = np.clip(1.0 - np.clip((r - 0.72) / 0.32, 0.0, 1.0), 0.0, 1.0)
            glow = np.exp(-((r / 1.35) ** 2.2))
            if is_flag:
                core_c = np.array([255.0, 214.0, 26.0], np.float32)
                hot_c = np.array([255.0, 246.0, 165.0], np.float32)
                buf += glow[:, :, None] * np.array([62.0, 44.0, 4.0], np.float32)
                hot = np.exp(-((r / 0.45) ** 2.0))
                col = core_c[None, None, :] * (1.0 - 0.55 * hot[:, :, None]) + hot_c[None, None, :] * (0.55 * hot[:, :, None])
                buf = buf * (1.0 - m[:, :, None]) + col * m[:, :, None]
            elif is_border:
                core_c = np.array([36.0, 224.0, 74.0], np.float32)
                buf += glow[:, :, None] * np.array([6.0, 48.0, 14.0], np.float32)
                buf = buf * (1.0 - m[:, :, None]) + core_c[None, None, :] * m[:, :, None]
            else:
                dim_c = np.array([38.0, 32.0, 22.0], np.float32)
                buf = buf * (1.0 - m[:, :, None]) + dim_c[None, None, :] * m[:, :, None]
    out_im = Image.fromarray(np.clip(np.round(buf), 0, 255).astype(np.uint8), 'RGB')
    return out_im.resize((int(out_w), int(out_h)), Image.LANCZOS)


def _render_signal_disc_ss(out_w, out_h):
    """Supersampled exact 1:1 round motorsport signal disc (white center + bold red ring + steel bezel)."""
    W = 384
    yy, xx = np.mgrid[0:W, 0:W].astype(np.float32)
    cx = cy = (W - 1) * 0.5
    r = np.hypot(xx - cx, yy - cy) / (W * 0.48)
    buf = np.full((W, W, 3), (146.0, 152.0, 158.0), dtype=np.float32)
    # Outer dark bezel ring
    m_out = r <= 1.0
    m_red = r <= 0.93
    m_wht = r <= 0.64
    m_ctr = r <= 0.22
    buf[m_out] = (46.0, 50.0, 56.0)
    buf[m_red] = (206.0, 28.0, 26.0)
    buf[m_wht] = (242.0, 242.0, 236.0)
    buf[m_ctr] = (26.0, 30.0, 36.0)
    # Subtle top-down directional lighting
    shade = 1.05 - 0.14 * (yy / W)
    buf *= shade[:, :, None]
    return Image.fromarray(np.clip(buf, 0, 255).astype(np.uint8), 'RGB').resize((int(out_w), int(out_h)), Image.LANCZOS)


def build_atlas():
    S = 2048
    im = Image.new('RGB', (S, S), (104, 108, 114))
    rng = np.random.RandomState(21580)
    rendered_texts = []

    def rect_px(key):
        u0, v0, u1, v1 = ATLAS_RECTS[key]
        return int(round(u0 * S)), int(round(v0 * S)), int(round(u1 * S)), int(round(v1 * S))

    def fill_arr(key, fn):
        x0, y0, x1, y1 = rect_px(key)
        hh, ww = y1 - y0, x1 - x0
        yy = np.linspace(0.0, 1.0, hh, dtype=np.float32)[:, None]
        xx = np.linspace(0.0, 1.0, ww, dtype=np.float32)[None, :]
        im.paste(Image.fromarray(np.clip(fn(xx, yy, ww, hh), 0, 255).astype(np.uint8), 'RGB'), (x0, y0))

    # ---- Row 0: Core Architectural PBR+AO Materials ----
    def mk_conc(base, ao_str):
        def fn(xx, yy, ww, hh):
            ao = 1.0 - ao_str * (yy ** 1.55) + 0.05 * (1.0 - yy)
            streaks = np.sin(xx * 29.0 + np.sin(xx * 7.0)) * 3.5 * (yy ** 0.7)
            p = np.array(base, np.float32)[None, None, :] * ao[:, :, None] - streaks[:, :, None] + rng.normal(0, 5.0, (hh, ww, 1))
            for sy in (0.25, 0.50, 0.75):
                p[np.abs(yy[:, 0] - sy) < 0.008, :] *= 0.73
            for sx in (0.333, 0.666):
                p[:, np.abs(xx[0, :] - sx) < 0.008] *= 0.77
            # Subtle tie-rod dimples on poured concrete
            for sy in (0.125, 0.375, 0.625, 0.875):
                for sx in (0.166, 0.50, 0.833):
                    d2 = (xx - sx) ** 2 + (yy - sy) ** 2
                    p[d2 < 0.00018] *= 0.62
            return p
        return fn

    fill_arr('conc_wall', mk_conc((162, 160, 152), 0.24))
    fill_arr('conc_dark', mk_conc((82, 84, 86), 0.30))

    def mk_seats(c1, c2):
        def fn(xx, yy, ww, hh):
            p = np.full((hh, ww, 3), (122, 121, 118), dtype=np.float32)
            rf, ri, cf = (yy * 6.0) % 1.0, np.floor(yy * 6.0).astype(np.int32), (xx * 18.0) % 1.0
            seat_c = np.where(((ri % 2) == 0)[:, :, None], np.array(c1, np.float32), np.array(c2, np.float32))
            shade = 0.80 + 0.26 * np.clip((rf - 0.28) / 0.65, 0.0, 1.0)
            p = np.where(((rf >= 0.26) & (cf >= 0.11) & (cf <= 0.89))[:, :, None], seat_c * shade[:, :, None], p)
            p = np.where(((rf >= 0.22) & (rf < 0.29))[:, :, None], p * 0.50, p)
            aisle = (xx >= 0.84) & (xx <= 0.96)
            ac = np.where((rf < 0.15)[:, :, None], np.array([234, 186, 26], np.float32), np.array([138, 137, 132], np.float32))
            return np.where(aisle[:, :, None], ac, p) + rng.normal(0, 3.2, (hh, ww, 1))
        return fn

    fill_arr('seat_red',   mk_seats((154, 34, 30), (178, 46, 42)))
    fill_arr('seat_slate', mk_seats((50, 54, 62), (146, 150, 156)))

    def mk_glass(xx, yy, ww, hh):
        t = np.clip(yy * 1.12 + 0.07 * np.sin(xx * 13.0), 0.0, 1.0)
        p = np.array([86, 122, 158], np.float32) * (1.0 - t[:, :, None]) + np.array([18, 30, 46], np.float32) * t[:, :, None]
        p += np.exp(-((xx * 0.72 + yy * 0.48 - 0.52) / 0.15) ** 2)[:, :, None] * 34.0
        gx, gy = (xx * 4.0) % 1.0, (yy * 2.0) % 1.0
        mull = (gx < 0.055) | (gx > 0.945) | (gy < 0.065) | (gy > 0.935)
        return np.where(mull[:, :, None], np.array([30, 34, 40], np.float32), p) + rng.normal(0, 2.0, (hh, ww, 1))

    fill_arr('glass_vip', mk_glass)

    def mk_slate(xx, yy, ww, hh):
        row = np.floor(yy * 14.0)
        sh = ((xx * 10.0 + (row % 2) * 0.5) % 1.0)
        ry = (yy * 14.0) % 1.0
        edge = (ry < 0.11) | (sh < 0.055)
        p = np.array([54, 58, 66], np.float32)[None, None, :] + np.where(edge[:, :, None], -17.0, 0.0) + rng.normal(0, 4.0, (hh, ww, 1))
        return p

    fill_arr('roof_slate', mk_slate)
    fill_arr('galv_steel', lambda xx, yy, ww, hh: np.array([168, 174, 180], np.float32) * (1.07 - 0.16 * yy[:, :, None]) + np.sin(xx * 72.0)[:, :, None] * 4.5 + rng.normal(0, 4.2, (hh, ww, 1)))
    fill_arr('steel_dark', lambda xx, yy, ww, hh: np.array([42, 46, 52], np.float32) * (1.10 - 0.22 * yy[:, :, None]) + rng.normal(0, 3.0, (hh, ww, 1)))

    # ---- Row 1: Pit Bays, White Cladding, Crimson Steel, Huts, Village, Rescue SUV ----
    def mk_pit_open(xx, yy, ww, hh):
        p = np.full((hh, ww, 3), (24, 27, 32), dtype=np.float32)
        p += np.exp(-((yy - 0.11) / 0.07) ** 2)[:, :, None] * np.array([148, 155, 166], np.float32)
        tube = (yy > 0.08) & (yy < 0.13) & (((xx > 0.14) & (xx < 0.44)) | ((xx > 0.56) & (xx < 0.86)))
        p = np.where(tube[:, :, None], np.array([242, 246, 250], np.float32), p)
        wall = (yy > 0.20) & (yy < 0.72) & (xx > 0.08) & (xx < 0.92)
        p = np.where(wall[:, :, None], np.array([52, 56, 62], np.float32), p)
        cab = (yy > 0.52) & (yy < 0.72) & (xx > 0.14) & (xx < 0.42)
        p = np.where(cab[:, :, None], np.array([174, 32, 30], np.float32), p)
        flr = yy >= 0.72
        p = np.where(flr[:, :, None], np.array([92, 96, 100], np.float32) * (0.74 + 0.36 * ((yy - 0.72) / 0.28))[:, :, None], p)
        return p * np.clip(np.minimum(xx, 1.0 - xx) / 0.10, 0.35, 1.0)[:, :, None] + rng.normal(0, 2.5, (hh, ww, 1))

    fill_arr('pit_open', mk_pit_open)

    def mk_shutter(xx, yy, ww, hh):
        rib = np.sin(yy * 24.0 * math.tau) * 14.0
        p = np.array([122, 127, 134], np.float32) * (0.85 + 0.17 * (1.0 - yy))[:, :, None] + rib[:, :, None]
        win = (yy > 0.34) & (yy < 0.47) & (((xx * 4.0) % 1.0) > 0.14) & (((xx * 4.0) % 1.0) < 0.86)
        p = np.where(win[:, :, None], np.array([28, 42, 56], np.float32), p)
        frm = (xx < 0.04) | (xx > 0.96) | (yy < 0.04) | (yy > 0.96)
        return np.where(frm[:, :, None], np.array([38, 41, 46], np.float32), p) + rng.normal(0, 3.0, (hh, ww, 1))

    fill_arr('pit_shutter', mk_shutter)
    fill_arr('white_arch', lambda xx, yy, ww, hh: np.array([234, 234, 228], np.float32) * (1.03 - 0.10 * yy[:, :, None]) - np.where((np.abs(xx - 0.5) < 0.008), 22.0, 0.0)[:, :, None] + rng.normal(0, 2.5, (hh, ww, 1)))
    fill_arr('red_trim',   lambda xx, yy, ww, hh: np.array([178, 28, 30], np.float32) * (1.06 - 0.18 * yy[:, :, None]) + rng.normal(0, 3.2, (hh, ww, 1)))

    # Solar cell tile (Row 5)
    def mk_solar(xx, yy, ww, hh):
        p = np.array([22, 42, 82], np.float32)[None, None, :] * (1.12 - 0.24 * yy[:, :, None])
        gx, gy = (xx * 6.0) % 1.0, (yy * 4.0) % 1.0
        bus = (gx < 0.06) | (gy < 0.07)
        p = np.where(bus[:, :, None], np.array([162, 178, 198], np.float32), p)
        frm = (xx < 0.05) | (xx > 0.95) | (yy < 0.06) | (yy > 0.94)
        return np.where(frm[:, :, None], np.array([174, 180, 186], np.float32), p) + rng.normal(0, 2.0, (hh, ww, 1))

    fill_arr('solar_cell', mk_solar)

    dr = ImageDraw.Draw(im)

    # Eifel white stucco marshal hut facade
    x0, y0, x1, y1 = rect_px('marshal_eifel')
    w, h = x1 - x0, y1 - y0
    dr.rectangle([x0, y0, x1, y1], fill=(224, 222, 214))
    dr.rectangle([x0 + 10, y0 + int(h * 0.12), x1 - 10, y0 + int(h * 0.48)], fill=(26, 40, 56), outline=(56, 60, 68), width=4)
    dr.rectangle([x0 + int(w * 0.48), y0 + int(h * 0.12), x0 + int(w * 0.52), y0 + int(h * 0.48)], fill=(48, 52, 60))
    dr.rectangle([x0, y0 + int(h * 0.54), x1, y0 + int(h * 0.67)], fill=(234, 186, 22))
    dr.rectangle([x0, y0 + int(h * 0.67), x1, y0 + int(h * 0.77)], fill=(192, 30, 28))
    dr.rectangle([x0, y0 + int(h * 0.85), x1, y1], fill=(116, 116, 112))

    # Dark Eifel timber/slate forest marshal cabin
    x0, y0, x1, y1 = rect_px('marshal_timber')
    w, h = x1 - x0, y1 - y0
    dr.rectangle([x0, y0, x1, y1], fill=(78, 66, 56))
    for py in range(y0 + 12, y1, 18):
        dr.line([(x0, py), (x1, py)], fill=(54, 45, 38), width=3)
    dr.rectangle([x0 + 14, y0 + int(h * 0.14), x1 - 14, y0 + int(h * 0.48)], fill=(24, 38, 52), outline=(146, 148, 142), width=4)
    dr.rectangle([x0 + int(w * 0.48), y0 + int(h * 0.14), x0 + int(w * 0.52), y0 + int(h * 0.48)], fill=(146, 148, 142))
    dr.rectangle([x0, y0 + int(h * 0.56), x1, y0 + int(h * 0.66)], fill=(234, 186, 22))
    dr.rectangle([x0, y0 + int(h * 0.66), x1, y0 + int(h * 0.74)], fill=(188, 30, 28))
    dr.rectangle([x0, y0 + int(h * 0.84), x1, y1], fill=(96, 96, 92))

    # Breidscheid / Eifel village house facade (warm plaster + casement windows + timber beams + stone plinth)
    x0, y0, x1, y1 = rect_px('village_eifel')
    w, h = x1 - x0, y1 - y0
    dr.rectangle([x0, y0, x1, y1], fill=(224, 218, 204))
    dr.rectangle([x0, y0 + int(h * 0.82), x1, y1], fill=(104, 102, 98))
    dr.line([(x0, y0 + int(h * 0.46)), (x1, y0 + int(h * 0.46))], fill=(88, 70, 56), width=6)
    for row_y in (0.14, 0.54):
        for col_x in (0.12, 0.56):
            wx0, wy0 = x0 + int(w * col_x), y0 + int(h * row_y)
            wx1, wy1 = wx0 + int(w * 0.30), wy0 + int(h * 0.24)
            dr.rectangle([wx0, wy0, wx1, wy1], fill=(32, 46, 62), outline=(238, 236, 230), width=4)
            dr.line([(wx0 + (wx1 - wx0) // 2, wy0), (wx0 + (wx1 - wx0) // 2, wy1)], fill=(230, 228, 222), width=3)
            dr.line([(wx0, wy0 + (wy1 - wy0) // 2), (wx1, wy0 + (wy1 - wy0) // 2)], fill=(230, 228, 222), width=3)

    # White/Red E-Unit Medical Rescue SUV side texture (ZERO brands!)
    x0, y0, x1, y1 = rect_px('rescue_suv')
    w, h = x1 - x0, y1 - y0
    dr.rectangle([x0, y0, x1, y1], fill=(238, 238, 234))
    # Dark greenhouse band top
    dr.rectangle([x0 + int(w * 0.14), y0 + int(h * 0.08), x1 - int(w * 0.10), y0 + int(h * 0.40)], fill=(26, 36, 48), outline=(42, 46, 52), width=4)
    dr.line([(x0 + int(w * 0.45), y0 + int(h * 0.08)), (x0 + int(w * 0.45), y0 + int(h * 0.40))], fill=(224, 224, 220), width=5)
    dr.line([(x0 + int(w * 0.72), y0 + int(h * 0.08)), (x0 + int(w * 0.72), y0 + int(h * 0.40))], fill=(224, 224, 220), width=5)
    # Bold crimson rescue diagonal sash + medical cross emblem
    dr.polygon([
        (x0 + int(w * 0.20), y0 + int(h * 0.44)),
        (x0 + int(w * 0.46), y0 + int(h * 0.44)),
        (x0 + int(w * 0.34), y0 + int(h * 0.86)),
        (x0 + int(w * 0.08), y0 + int(h * 0.86)),
    ], fill=(208, 26, 26))
    dr.rectangle([x0, y0 + int(h * 0.76), x1, y0 + int(h * 0.88)], fill=(208, 26, 26))
    dr.rectangle([x0, y0 + int(h * 0.88), x1, y1], fill=(38, 42, 48))
    # Medical cross on rear quarter
    mx, my, arm, thk = x0 + int(w * 0.70), y0 + int(h * 0.58), int(w * 0.10), int(w * 0.036)
    dr.rectangle([mx - arm, my - thk, mx + arm, my + thk], fill=(208, 26, 26))
    dr.rectangle([mx - thk, my - arm, mx + thk, my + arm], fill=(208, 26, 26))

    # ---- Row 2: HERO GALGENKOPF RED ARCH GANTRY & ANTONIUSBUCHE BRIDGE ----
    # 1. Galgenkopf Crimson-Red Arch Gantry Fascia ('OMEGASIM MOTORSPORT' + white speed parallelograms!)
    x0, y0, x1, y1 = rect_px('gantry_galgen')
    w, h = x1 - x0, y1 - y0
    # Rich crimson vertical gradient
    yy_g = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    grad = np.array([188.0, 24.0, 30.0], np.float32)[None, None, :] * (1.08 - 0.22 * yy_g[:, :, None]) + rng.normal(0, 2.2, (h, w, 1))
    im.paste(Image.fromarray(np.clip(grad, 0, 255).astype(np.uint8), 'RGB'), (x0, y0))
    dr.rectangle([x0, y0, x1, y0 + int(h * 0.08)], fill=(238, 238, 234))
    dr.rectangle([x0, y1 - int(h * 0.08), x1, y1], fill=(122, 16, 20))
    # Flanking slanted motorsport parallelogram emblems (left & right, brand-free!)
    for sx_f in (0.06, 0.13, 0.84, 0.91):
        px_ = x0 + int(w * sx_f)
        dr.polygon([
            (px_ + 18, y0 + int(h * 0.20)),
            (px_ + 52, y0 + int(h * 0.20)),
            (px_ + 30, y0 + int(h * 0.80)),
            (px_ - 4,  y0 + int(h * 0.80)),
        ], outline=(242, 242, 238), width=7)
    txt = 'OMEGASIM MOTORSPORT'
    rendered_texts.append(txt)
    f, bb, tw, th = _fit_text(dr, txt, int(w * 0.62), int(h * 0.56), int(h * 0.52))
    dr.text((x0 + (w - tw) // 2 - bb[0], y0 + (h - th) // 2 - bb[1]), txt, fill=(246, 246, 242), font=f)

    # 2. Eifel Bogen Highway Bridge Fascia ('EIFELSCHLEIFE · EIFEL BOGEN' — OmegaSim navy/crimson/white, ZERO Bilstein livery!)
    x0, y0, x1, y1 = rect_px('bridge_antonius')
    w, h = x1 - x0, y1 - y0
    dr.rectangle([x0, y0, x1, y1], fill=(240, 240, 236))
    # Original OmegaSim deep navy & crimson motorsport end blocks (NO blue/yellow Bilstein trade dress!)
    dr.rectangle([x0, y0, x0 + int(w * 0.08), y1 - int(h * 0.12)], fill=(18, 36, 76))
    dr.rectangle([x0 + int(w * 0.08), y0, x0 + int(w * 0.12), y1 - int(h * 0.12)], fill=(198, 28, 30))
    dr.rectangle([x1 - int(w * 0.08), y0, x1, y1 - int(h * 0.12)], fill=(18, 36, 76))
    dr.rectangle([x1 - int(w * 0.12), y0, x1 - int(w * 0.08), y1 - int(h * 0.12)], fill=(198, 28, 30))
    dr.rectangle([x0, y0, x1, y0 + int(h * 0.09)], fill=(138, 138, 132))
    dr.rectangle([x0, y1 - int(h * 0.12), x1, y1], fill=(18, 36, 76))
    txt = 'EIFELSCHLEIFE · EIFEL BOGEN'
    rendered_texts.append(txt)
    f, bb, tw, th = _fit_text(dr, txt, int(w * 0.70), int(h * 0.52), int(h * 0.44))
    dr.text((x0 + (w - tw) // 2 - bb[0], y0 + int(h * 0.46) - th // 2 - bb[1]), txt, fill=(18, 36, 76), font=f)

    # ---- Row 3: HERO T13 CONCRETE BANNER WALL & STEILKEHRE OUTER BANNER WALL ----
    # 1. T13 Painted Concrete Banner Wall (original OmegaSim navy/gold/crimson stripes, NO BMW M tri-color!)
    x0, y0, x1, y1 = rect_px('wall_t13')
    w, h = x1 - x0, y1 - y0
    t_im = Image.new('RGB', (w, h), (236, 236, 232))
    tdr = ImageDraw.Draw(t_im)
    split = int(h * 0.58)
    tdr.rectangle([0, 0, w, split], fill=(238, 238, 234))
    tdr.rectangle([0, split, w, h], fill=(228, 228, 224))
    stripe_cols = [(22, 34, 58), (236, 184, 24), (196, 28, 30), (236, 236, 232)]
    sw = int(w * 0.085)
    slant = int((h - split) * 0.44)
    for si in range(-2, int(w / sw) + 3):
        sx = si * sw
        col = stripe_cols[si % len(stripe_cols)]
        tdr.polygon([(sx + slant, split), (sx + sw + slant, split), (sx + sw, h), (sx, h)], fill=col)
    for frac in (0.25, 0.50, 0.75):
        jx = int(w * frac)
        tdr.line([(jx, 0), (jx, h)], fill=(140, 142, 144), width=3)
    txt = 'EIFELSCHLEIFE · OMEGASIM MOTORSPORT'
    rendered_texts.append(txt)
    f, bb, tw, th = _fit_text(tdr, txt, int(w * 0.88), int(split * 0.68), int(split * 0.60))
    tdr.text(((w - tw) // 2 - bb[0], (split - th) // 2 - bb[1]), txt, fill=(24, 28, 34), font=f)
    im.paste(t_im, (x0, y0))

    # 2. Steilkehre Outer White Double Banner Wall ('APEX TYRES' & 'OMEGA OILS', original chevron badges, ZERO real brands!)
    x0, y0, x1, y1 = rect_px('wall_karussell')
    w, h = x1 - x0, y1 - y0
    dr.rectangle([x0, y0, x1, y1], fill=(242, 242, 238))
    dr.rectangle([x0, y0, x1, y0 + 10], fill=(176, 180, 184))
    dr.rectangle([x0, y1 - 12, x1, y1], fill=(42, 46, 52))
    dr.rectangle([x0 + w // 2 - 4, y0, x0 + w // 2 + 4, y1], fill=(186, 188, 190))
    for half_i, hx0 in enumerate((x0, x0 + w // 2)):
        hw = w // 2
        # Original geometric motorsport diamond/chevron badge (NOT Yokohama bars!)
        bcx = hx0 + int(hw * 0.12)
        bcy = y0 + h // 2
        bs = int(h * 0.24)
        if half_i == 0:
            dr.polygon([(bcx, bcy - bs), (bcx + bs, bcy + bs), (bcx + int(bs * 0.45), bcy + bs),
                        (bcx, bcy - int(bs * 0.15)), (bcx - int(bs * 0.45), bcy + bs), (bcx - bs, bcy + bs)],
                       fill=(204, 26, 28))
            dr.polygon([(bcx, bcy + int(bs * 0.10)), (bcx + int(bs * 0.35), bcy + bs), (bcx - int(bs * 0.35), bcy + bs)],
                       fill=(242, 196, 24))
            txt = 'APEX TYRES'
        else:
            dr.ellipse([bcx - bs, bcy - bs, bcx + bs, bcy + bs], fill=(22, 44, 92), outline=(236, 186, 24), width=5)
            dr.ellipse([bcx - int(bs * 0.45), bcy - int(bs * 0.45), bcx + int(bs * 0.45), bcy + int(bs * 0.45)], fill=(242, 242, 238))
            txt = 'OMEGA OILS'
        rendered_texts.append(txt)
        f, bb, tw, th = _fit_text(dr, txt, int(hw * 0.70), int(h * 0.48), int(h * 0.44))
        dr.text((hx0 + int(hw * 0.22) + (int(hw * 0.72) - tw) // 2 - bb[0],
                 y0 + (h - th) // 2 - bb[1]), txt, fill=(24, 28, 34), font=f)

    # ---- Row 4: Waldbogen Bridge, Track Operations Pylon, Hohenrain Mesh, DigiFlag, Warning Triangle, Chevron ----
    # Waldbogen Bridge dark anthracite concrete fascia
    x0, y0, x1, y1 = rect_px('bridge_aremberg')
    w, h = x1 - x0, y1 - y0
    dr.rectangle([x0, y0, x1, y1], fill=(32, 35, 40))
    dr.rectangle([x0, y0, x1, y0 + int(h * 0.12)], fill=(142, 142, 138))
    dr.rectangle([x0, y1 - int(h * 0.10), x1, y1], fill=(184, 30, 30))
    txt = 'EIFELSCHLEIFE · WALDBOGEN'
    rendered_texts.append(txt)
    f, bb, tw, th = _fit_text(dr, txt, int(w * 0.88), int(h * 0.48), int(h * 0.42))
    dr.text((x0 + (w - tw) // 2 - bb[0], y0 + (h - th) // 2 - bb[1]), txt, fill=(238, 240, 238), font=f)

    # Track Operations Tall Red/White Arrival Pylon
    x0, y0, x1, y1 = rect_px('tf_pylon')
    w, h = x1 - x0, y1 - y0
    dr.rectangle([x0, y0, x1, y1], fill=(192, 28, 30))
    dr.rectangle([x0, y0, x1, y0 + int(h * 0.12)], fill=(238, 238, 234))
    dr.rectangle([x0, y1 - int(h * 0.34), x1, y1], fill=(238, 238, 234))
    dr.rectangle([x0 + 8, y0 + 8, x1 - 8, y1 - 8], outline=(244, 244, 240), width=5)
    t1, t2 = 'EIFELSCHLEIFE', 'STRECKENBETRIEB'
    rendered_texts.extend([t1, t2])
    f1, bb1, tw1, th1 = _fit_text(dr, t1, int(w * 0.86), int(h * 0.44), int(h * 0.40))
    dr.text((x0 + (w - tw1) // 2 - bb1[0], y0 + int(h * 0.14) + (int(h * 0.50) - th1) // 2 - bb1[1]), t1, fill=(248, 248, 244), font=f1)
    f2, bb2, tw2, th2 = _fit_text(dr, t2, int(w * 0.88), int(h * 0.24), int(h * 0.22))
    dr.text((x0 + (w - tw2) // 2 - bb2[0], y1 - int(h * 0.34) + (int(h * 0.34) - th2) // 2 - bb2[1]), t2, fill=(24, 28, 34), font=f2)

    # Hohenrain translucent white/silver steel mesh panel + round red-white center marker
    x0, y0, x1, y1 = rect_px('hohenrain_mesh')
    w, h = x1 - x0, y1 - y0
    dr.rectangle([x0, y0, x1, y1], fill=(214, 220, 226))
    for gx in range(x0, x1, 14):
        dr.line([(gx, y0), (gx, y1)], fill=(154, 162, 170), width=2)
    for gy in range(y0, y1, 14):
        dr.line([(x0, gy), (x1, gy)], fill=(154, 162, 170), width=2)
    dr.rectangle([x0, y0, x1, y1], outline=(112, 118, 126), width=10)
    cx_m, cy_m, rm = (x0 + x1) // 2, (y0 + y1) // 2, int(min(w, h) * 0.26)
    dr.ellipse([cx_m - rm, cy_m - rm, cx_m + rm, cy_m + rm], fill=(204, 30, 30), outline=(242, 242, 238), width=6)
    dr.ellipse([cx_m - rm // 2, cy_m - rm // 2, cx_m + rm // 2, cy_m + rm // 2], fill=(242, 242, 238))

    # Supersampled FIA DigiFlag LED matrix
    x0, y0, x1, y1 = rect_px('digiflag_amber')
    im.paste(_render_digiflag_ss(x1 - x0, y1 - y0), (x0, y0))

    # Schwedenkreuz German Crest Warning Triangle ('!' + 'ACHTUNG KUPPE' plate — matches sec_0071 1:1!)
    x0, y0, x1, y1 = rect_px('warn_kuppe')
    w, h = x1 - x0, y1 - y0
    dr.rectangle([x0, y0, x1, y1], fill=(158, 164, 170))
    # Upper equilateral warning triangle (red border + bright yellow/white center + bold '!')
    tri_top = (x0 + w // 2, y0 + int(h * 0.06))
    tri_bl  = (x0 + int(w * 0.12), y0 + int(h * 0.68))
    tri_br  = (x0 + int(w * 0.88), y0 + int(h * 0.68))
    dr.polygon([tri_top, tri_br, tri_bl], fill=(206, 26, 26))
    dr.polygon([
        (x0 + w // 2, y0 + int(h * 0.18)),
        (x0 + int(w * 0.77), y0 + int(h * 0.62)),
        (x0 + int(w * 0.23), y0 + int(h * 0.62)),
    ], fill=(246, 234, 134))
    # Crisp black exclamation mark
    ex_x = x0 + w // 2
    dr.rectangle([ex_x - 8, y0 + int(h * 0.28), ex_x + 8, y0 + int(h * 0.49)], fill=(18, 20, 24))
    dr.ellipse([ex_x - 9, y0 + int(h * 0.52), ex_x + 9, y0 + int(h * 0.59)], fill=(18, 20, 24))
    # Lower white rectangular supplementary plate ('KUPPE')
    dr.rectangle([x0 + int(w * 0.12), y0 + int(h * 0.73), x0 + int(w * 0.88), y0 + int(h * 0.94)],
                 fill=(244, 244, 240), outline=(24, 26, 30), width=4)
    txt = 'KUPPE'
    rendered_texts.append(txt)
    f, bb, tw, th = _fit_text(dr, txt, int(w * 0.68), int(h * 0.16), int(h * 0.15))
    dr.text((x0 + (w - tw) // 2 - bb[0], y0 + int(h * 0.835) - th // 2 - bb[1]), txt, fill=(18, 20, 24), font=f)

    # Red-white diagonal chevron barrier (drawn on clipped local tile — ZERO bleed onto warn_kuppe!)
    x0, y0, x1, y1 = rect_px('chevron_rw')
    w, h = x1 - x0, y1 - y0
    ch_im = Image.new('RGB', (w, h), (242, 242, 238))
    ch_dr = ImageDraw.Draw(ch_im)
    step = max(24, w // 5)
    for cx_ in range(-h, w + h, step * 2):
        ch_dr.polygon([(cx_, h), (cx_ + step, h), (cx_ + step + h // 2, 0), (cx_ + h // 2, 0)], fill=(204, 28, 26))
    ch_dr.rectangle([0, 0, w - 1, h - 1], outline=(34, 38, 44), width=8)
    im.paste(ch_im, (x0, y0))

    # ---- Row 5: Orange Stripe, T13 Timing Box, Camper Van, Exit TF, Brake 202/100, Signal Disc ----
    # Orange-white high-vis impact barrier / marshal gate stripe (clipped local tile — ZERO bleed onto solar_cell!)
    x0, y0, x1, y1 = rect_px('orange_stripe')
    w, h = x1 - x0, y1 - y0
    os_im = Image.new('RGB', (w, h), (244, 244, 240))
    os_dr = ImageDraw.Draw(os_im)
    step = max(22, w // 5)
    for cx_ in range(-h, w + h, step * 2):
        os_dr.polygon([(cx_, h), (cx_ + step, h), (cx_ + step + h // 2, 0), (cx_ + h // 2, 0)], fill=(238, 108, 18))
    os_dr.rectangle([0, 0, w - 1, h - 1], outline=(40, 44, 48), width=6)
    im.paste(os_im, (x0, y0))

    # T13 Dark-Blue & Red-White Timing Container Box (sec_0425 left!)
    x0, y0, x1, y1 = rect_px('t13_timing_box')
    w, h = x1 - x0, y1 - y0
    dr.rectangle([x0, y0, x1, y1], fill=(26, 48, 86))
    dr.rectangle([x0, y0, x1, y0 + int(h * 0.14)], fill=(204, 28, 30))
    dr.rectangle([x0, y0 + int(h * 0.14), x1, y0 + int(h * 0.22)], fill=(242, 242, 238))
    dr.rectangle([x0 + int(w * 0.12), y0 + int(h * 0.28), x0 + int(w * 0.56), y0 + int(h * 0.66)],
                 fill=(24, 38, 52), outline=(224, 226, 228), width=5)
    dr.rectangle([x0 + int(w * 0.68), y0 + int(h * 0.28), x0 + int(w * 0.88), y0 + int(h * 0.90)],
                 fill=(216, 220, 226), outline=(44, 48, 54), width=4)
    dr.rectangle([x0, y0 + int(h * 0.88), x1, y1], fill=(64, 68, 74))

    # Authentic White European Camper Van / Motorhome (for Bruennchen s299!)
    x0, y0, x1, y1 = rect_px('camper_van')
    w, h = x1 - x0, y1 - y0
    dr.rectangle([x0, y0, x1, y1], fill=(236, 235, 228))
    dr.rectangle([x0, y0 + int(h * 0.56), x1, y0 + int(h * 0.66)], fill=(122, 134, 148))
    dr.rectangle([x0, y0 + int(h * 0.66), x1, y0 + int(h * 0.72)], fill=(192, 42, 38))
    dr.rectangle([x0, y0 + int(h * 0.82), x1, y1], fill=(74, 78, 84))
    for wx in (0.10, 0.42, 0.72):
        dr.rounded_rectangle([x0 + int(w * wx), y0 + int(h * 0.18), x0 + int(w * (wx + 0.20)), y0 + int(h * 0.46)],
                             radius=8, fill=(28, 38, 50), outline=(48, 52, 58), width=4)

    # Yellow Highway Exit Sign ('AUSFAHRT · STRECKE')
    x0, y0, x1, y1 = rect_px('sign_exit_tf')
    w, h = x1 - x0, y1 - y0
    dr.rectangle([x0, y0, x1, y1], fill=(244, 198, 20))
    dr.rectangle([x0 + 8, y0 + 8, x1 - 8, y1 - 8], outline=(20, 22, 26), width=6)
    t1, t2 = 'AUSFAHRT', 'STRECKE'
    rendered_texts.extend([t1, t2])
    f1, bb1, tw1, th1 = _fit_text(dr, t1, int(w * 0.84), int(h * 0.36), int(h * 0.34))
    dr.text((x0 + (w - tw1) // 2 - bb1[0], y0 + int(h * 0.14) - bb1[1]), t1, fill=(18, 20, 24), font=f1)
    f2, bb2, tw2, th2 = _fit_text(dr, t2, int(w * 0.86), int(h * 0.30), int(h * 0.26))
    dr.text((x0 + (w - tw2) // 2 - bb2[0], y0 + int(h * 0.56) - bb2[1]), t2, fill=(18, 20, 24), font=f2)

    # Verified Brake/Reference Boards ('202' at Hohenrain s413 & '100' at Bergwerk s187)
    for key, num_str, bars in (('brake_202', '202', 0), ('brake_100', '100', 2)):
        x0, y0, x1, y1 = rect_px(key)
        w, h = x1 - x0, y1 - y0
        dr.rectangle([x0, y0, x1, y1], fill=(166, 172, 178))
        pad = int(w * 0.06)
        dr.rectangle([x0 + pad, y0 + pad, x1 - pad, y1 - pad], fill=(244, 244, 240), outline=(20, 22, 26), width=6)
        rendered_texts.append(num_str)
        if bars == 0:
            f, bb, tw, th = _fit_text(dr, num_str, int(w * 0.78), int(h * 0.58), int(h * 0.52))
            dr.text((x0 + (w - tw) // 2 - bb[0], y0 + (h - th) // 2 - bb[1]), num_str, fill=(18, 20, 24), font=f)
        else:
            f, bb, tw, th = _fit_text(dr, num_str, int(w * 0.76), int(h * 0.42), int(h * 0.38))
            dr.text((x0 + (w - tw) // 2 - bb[0], y0 + int(h * 0.14) - bb[1]), num_str, fill=(18, 20, 24), font=f)
            by0, bh, gap = y0 + int(h * 0.60), int(h * 0.10), int(h * 0.05)
            for bi in range(bars):
                yy_b = by0 + bi * (bh + gap)
                dr.rectangle([x0 + int(w * 0.14), yy_b, x1 - int(w * 0.14), yy_b + bh], fill=(20, 22, 26))

    # Supersampled exact 1:1 round signal disc (T13 s005)
    x0, y0, x1, y1 = rect_px('signal_disc')
    im.paste(_render_signal_disc_ss(x1 - x0, y1 - y0), (x0, y0))

    # ---- Rows 6..9: 28 Crisp Blue-White Geographic Eifel Sector Name Signs ----
    for skey, stxt in SECTOR_SIGN_SPECS:
        rendered_texts.append(stxt)
        x0, y0, x1, y1 = rect_px(skey)
        w, h = x1 - x0, y1 - y0
        # Classic German Eifel blue-white DIN motorsport sector sign
        dr.rectangle([x0, y0, x1, y1], fill=(240, 242, 244))
        dr.rectangle([x0 + 5, y0 + 5, x1 - 5, y1 - 5], fill=(18, 66, 128), outline=(244, 246, 248), width=4)
        dr.rectangle([x0 + 9, y0 + 9, x1 - 9, y1 - 9], outline=(240, 244, 248), width=2)
        f, bb, tw, th = _fit_text(dr, stxt, int(w * 0.86), int(h * 0.56), int(h * 0.48))
        dr.text((x0 + (w - tw) // 2 - bb[0], y0 + (h - th) // 2 - bb[1]), stxt, fill=(248, 250, 252), font=f)

    # ---- Rows 10..11: ALL 20 Iconic Yellow-White Kilometer Posts ('1 km' .. '20 km') ----
    f_km_num = load_font(int(S * 0.032))
    f_km_sub = load_font(int(S * 0.017))
    for km_i in range(1, 21):
        rendered_texts.append(f'{km_i} km')
        x0, y0, x1, y1 = rect_px(f'km_{km_i:02d}')
        w, h = x1 - x0, y1 - y0
        dr.rectangle([x0, y0, x1, y1], fill=(162, 168, 174))
        pad = max(5, int(w * 0.055))
        split_y = y0 + int(h * 0.66)
        dr.rectangle([x0 + pad, y0 + pad, x1 - pad, split_y], fill=(244, 200, 20))
        dr.rectangle([x0 + pad, split_y, x1 - pad, y1 - pad], fill=(244, 244, 240))
        dr.rectangle([x0 + pad, y0 + pad, x1 - pad, y1 - pad], outline=(18, 20, 24), width=max(4, int(w * 0.030)))
        dr.line([(x0 + pad, split_y), (x1 - pad, split_y)], fill=(18, 20, 24), width=max(3, int(w * 0.022)))
        ns = str(km_i)
        bb = dr.textbbox((0, 0), ns, font=f_km_num)
        dr.text((x0 + (w - (bb[2] - bb[0])) // 2 - bb[0],
                 y0 + pad + ((split_y - (y0 + pad)) - (bb[3] - bb[1])) // 2 - bb[1]),
                ns, fill=(16, 18, 22), font=f_km_num)
        bb2 = dr.textbbox((0, 0), 'km', font=f_km_sub)
        dr.text((x0 + (w - (bb2[2] - bb2[0])) // 2 - bb2[0],
                 split_y + ((y1 - pad - split_y) - (bb2[3] - bb2[1])) // 2 - bb2[1]),
                'km', fill=(16, 18, 22), font=f_km_sub)

    # Mandatory automated ZERO-SPONSOR-BRAND verification!
    _assert_brand_free(rendered_texts)

    out_im = im.resize((1024, 1024), Image.LANCZOS)
    out_im.save(ATLAS_PATH, 'WEBP', quality=90, method=6)
    print(f'  Saved supersampled 2048->1024 AAA atlas: {ATLAS_PATH} ({os.path.getsize(ATLAS_PATH)/1024:.1f} KB, {len(rendered_texts)} verified brand-free labels)')
    return rendered_texts


# =============================================================================
# 2. PURE-NUMPY FILM-REFERENCE AAA 3D MESH BUILDER
# =============================================================================
class MeshAAA:
    def __init__(self):
        self.tris = []

    @staticmethod
    def _uv(rk, lu, lv):
        u0, v0, u1, v1 = ATLAS_RECTS[rk]
        pad = 0.0014
        return (u0 + pad) + lu * ((u1 - pad) - (u0 + pad)), (v1 - pad) - lv * ((v1 - pad) - (v0 + pad))

    def add_tri(self, p0, p1, p2, n0, n1, n2, uv0, uv1, uv2):
        e1 = (p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2])
        e2 = (p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2])
        cr = (e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0])
        nav = (n0[0] + n1[0] + n2[0], n0[1] + n1[1] + n2[1], n0[2] + n1[2] + n2[2])
        if cr[0] * nav[0] + cr[1] * nav[1] + cr[2] * nav[2] < 0.0:
            p1, p2 = p2, p1
            n1, n2 = n2, n1
            uv1, uv2 = uv2, uv1
        self.tris.append((
            (p0[0] / 100.0, p0[1] / 100.0, p0[2] / 100.0, n0[0], n0[1], n0[2], uv0[0], uv0[1]),
            (p1[0] / 100.0, p1[1] / 100.0, p1[2] / 100.0, n1[0], n1[1], n1[2], uv1[0], uv1[1]),
            (p2[0] / 100.0, p2[1] / 100.0, p2[2] / 100.0, n2[0], n2[1], n2[2], uv2[0], uv2[1]),
        ))

    def quad(self, a, b, c, d, nrm, rk, uv_box=(0.0, 0.0, 1.0, 1.0)):
        l = math.sqrt(nrm[0] ** 2 + nrm[1] ** 2 + nrm[2] ** 2) or 1.0
        n = (nrm[0] / l, nrm[1] / l, nrm[2] / l)
        u0, v0, u1, v1 = uv_box
        ua, ub, uc, ud = self._uv(rk, u0, v0), self._uv(rk, u1, v0), self._uv(rk, u1, v1), self._uv(rk, u0, v1)
        self.add_tri(a, b, c, n, n, n, ua, ub, uc)
        self.add_tri(a, c, d, n, n, n, ua, uc, ud)

    def box(self, cx, y0, cz, ux, uz, len_u, thick_v, h, rk_side, rk_top=None, rk_front=None, rk_back=None, rk_bot=None,
            uv_front=(0.0, 0.0, 1.0, 1.0), uv_back=(0.0, 0.0, 1.0, 1.0)):
        vx, vz = -uz, ux
        hl, ht, y1 = len_u * 0.5, thick_v * 0.5, y0 + h
        P = lambda su, sv, y: (cx + ux * su + vx * sv, y, cz + uz * su + vz * sv)
        pFL0, pFR0, pFL1, pFR1 = P(-hl, ht, y0), P(hl, ht, y0), P(-hl, ht, y1), P(hl, ht, y1)
        pBL0, pBR0, pBL1, pBR1 = P(-hl, -ht, y0), P(hl, -ht, y0), P(-hl, -ht, y1), P(hl, -ht, y1)
        self.quad(pFL0, pFR0, pFR1, pFL1, (vx, 0, vz), rk_front or rk_side, uv_front)
        self.quad(pBR0, pBL0, pBL1, pBR1, (-vx, 0, -vz), rk_back or rk_side, uv_back)
        self.quad(pFR0, pBR0, pBR1, pFR1, (ux, 0, uz), rk_side)
        self.quad(pBL0, pFL0, pFL1, pBL1, (-ux, 0, -uz), rk_side)
        if rk_top is not False:
            self.quad(pFL1, pFR1, pBR1, pBL1, (0, 1, 0), rk_top or rk_side)
        if rk_bot is not None:
            self.quad(pBL0, pBR0, pFR0, pFL0, (0, -1, 0), rk_bot)

    def tilted_box(self, cx, yc, cz, ux, uz, len_u, depth_v, thick_h, pitch_rad, rk_side, rk_top=None, rk_bot=None, rk_front=None):
        vx, vz = -uz, ux
        cp, sp = math.cos(pitch_rad), math.sin(pitch_rad)
        vpx, vpy, vpz = vx * cp, sp, vz * cp
        ypx, ypy, ypz = -vx * sp, cp, -vz * sp
        hl, hd, hh = len_u * 0.5, depth_v * 0.5, thick_h * 0.5
        P = lambda su, sv, sy: (cx + ux * su + vpx * sv + ypx * sy, yc + vpy * sv + ypy * sy, cz + uz * su + vpz * sv + ypz * sy)
        fL0, fR0, fR1, fL1 = P(-hl, hd, -hh), P(hl, hd, -hh), P(hl, hd, hh), P(-hl, hd, hh)
        bL0, bR0, bR1, bL1 = P(-hl, -hd, -hh), P(hl, -hd, -hh), P(hl, -hd, hh), P(-hl, -hd, hh)
        self.quad(fL0, fR0, fR1, fL1, (vpx, vpy, vpz), rk_front or rk_side)
        self.quad(bR0, bL0, bL1, bR1, (-vpx, -vpy, -vpz), rk_side)
        self.quad(fR0, bR0, bR1, fR1, (ux, 0, uz), rk_side)
        self.quad(bL0, fL0, fL1, bL1, (-ux, 0, -uz), rk_side)
        self.quad(fL1, fR1, bR1, bL1, (ypx, ypy, ypz), rk_top or rk_side)
        if rk_bot is not None:
            self.quad(bL0, bR0, fR0, fL0, (-ypx, -ypy, -ypz), rk_bot)

    def gable_roof(self, cx, y0, cz, ux, uz, len_u, span_v, ridge_h, ovh_u, ovh_v, rk_roof, rk_gable):
        """Authentic pitched Eifel saddle/gable roof with overhanging eaves & gable end walls."""
        vx, vz = -uz, ux
        hl, hs = len_u * 0.5 + ovh_u, span_v * 0.5 + ovh_v
        gl, gs = len_u * 0.5, span_v * 0.5
        P = lambda su, sv, y: (cx + ux * su + vx * sv, y, cz + uz * su + vz * sv)
        rL, rR = P(-hl, 0.0, y0 + ridge_h), P(hl, 0.0, y0 + ridge_h)
        eFL, eFR = P(-hl, hs, y0 - 0.12 * SC), P(hl, hs, y0 - 0.12 * SC)
        eBL, eBR = P(-hl, -hs, y0 - 0.12 * SC), P(hl, -hs, y0 - 0.12 * SC)
        # Front & back sloped roof planes
        nf = (vx * ridge_h, hs, vz * ridge_h)
        nb = (-vx * ridge_h, hs, -vz * ridge_h)
        self.quad(eFL, eFR, rR, rL, nf, rk_roof)
        self.quad(eBR, eBL, rL, rR, nb, rk_roof)
        # Gable triangles flush with building ends
        gL_r, gR_r = P(-gl, 0.0, y0 + ridge_h), P(gl, 0.0, y0 + ridge_h)
        uv0, uv1, uv2 = self._uv(rk_gable, 0.0, 0.0), self._uv(rk_gable, 1.0, 0.0), self._uv(rk_gable, 0.5, 1.0)
        self.add_tri(P(-gl, -gs, y0), P(-gl, gs, y0), gL_r, (-ux, 0, -uz), (-ux, 0, -uz), (-ux, 0, -uz), uv0, uv1, uv2)
        self.add_tri(P(gl, gs, y0), P(gl, -gs, y0), gR_r, (ux, 0, uz), (ux, 0, uz), (ux, 0, uz), uv0, uv1, uv2)

    def cylinder(self, p0, p1, r0, r1, segs, rk, cap0=False, cap1=False, smooth=True):
        p0 = np.asarray(p0, float)
        p1 = np.asarray(p1, float)
        d = p1 - p0
        L = float(np.linalg.norm(d))
        if L < 1e-4:
            return
        u = d / L
        ref = np.array([0.0, 1.0, 0.0]) if abs(u[1]) < 0.9 else np.array([1.0, 0.0, 0.0])
        tx = np.cross(u, ref)
        tx /= np.linalg.norm(tx)
        ty = np.cross(u, tx)
        slope = (r0 - r1) / L
        pts0, pts1, nrms = [], [], []
        for k in range(segs):
            a = k * math.tau / segs
            rad = tx * math.cos(a) + ty * math.sin(a)
            pts0.append(tuple(p0 + rad * r0))
            pts1.append(tuple(p1 + rad * r1))
            nn = rad + u * slope
            nn /= np.linalg.norm(nn) + 1e-12
            nrms.append(tuple(nn))
        for k in range(segs):
            nk = (k + 1) % segs
            na, nb = (nrms[k], nrms[nk]) if smooth else (tuple(np.add(nrms[k], nrms[nk]) / 2),) * 2
            u0, u1 = k / segs, (k + 1) / segs
            self.add_tri(pts0[k], pts0[nk], pts1[nk], na, nb, nb, self._uv(rk, u0, 0), self._uv(rk, u1, 0), self._uv(rk, u1, 1))
            self.add_tri(pts0[k], pts1[nk], pts1[k], na, nb, na, self._uv(rk, u0, 0), self._uv(rk, u1, 1), self._uv(rk, u0, 1))
        if cap1:
            c1, n1, uvc = tuple(p1), tuple(u), self._uv(rk, 0.5, 0.5)
            for k in range(segs):
                self.add_tri(c1, pts1[k], pts1[(k + 1) % segs], n1, n1, n1, uvc, uvc, uvc)
        if cap0:
            c0, n0, uvc = tuple(p0), tuple(-u), self._uv(rk, 0.5, 0.5)
            for k in range(segs):
                self.add_tri(c0, pts0[(k + 1) % segs], pts0[k], n0, n0, n0, uvc, uvc, uvc)

    def disc_sign(self, cx, cy, cz, ux, uz, radius, thick, segs, rk_face, rk_rim='galv_steel'):
        """True 3D beveled circular signal disc (>=24 segs) with exact 1:1 circular UVs."""
        vx, vz = -uz, ux
        ht = thick * 0.5
        c_f = (cx + vx * ht, cy, cz + vz * ht)
        c_b = (cx - vx * ht, cy, cz - vz * ht)
        pf, pb, uvs = [], [], []
        for k in range(segs):
            a = k * math.tau / segs
            ca, sa = math.cos(a), math.sin(a)
            pf.append((cx + ux * (ca * radius) + vx * ht, cy + sa * radius, cz + uz * (ca * radius) + vz * ht))
            pb.append((cx + ux * (ca * radius) - vx * ht, cy + sa * radius, cz + uz * (ca * radius) - vz * ht))
            uvs.append(self._uv(rk_face, 0.5 + 0.49 * ca, 0.5 + 0.49 * sa))
        uvc = self._uv(rk_face, 0.5, 0.5)
        nf, nb = (vx, 0.0, vz), (-vx, 0.0, -vz)
        for k in range(segs):
            nk = (k + 1) % segs
            self.add_tri(c_f, pf[k], pf[nk], nf, nf, nf, uvc, uvs[k], uvs[nk])
            self.add_tri(c_b, pb[nk], pb[k], nb, nb, nb, uvc, uvs[nk], uvs[k])
            a_m = (k + 0.5) * math.tau / segs
            nr_m = (ux * math.cos(a_m), math.sin(a_m), uz * math.cos(a_m))
            self.quad(pb[k], pf[k], pf[nk], pb[nk], nr_m, rk_rim)

    def pack_chunks(self, max_verts=52000):
        if not self.tris:
            return []
        chunks, step = [], max_verts // 3
        for s0 in range(0, len(self.tris), step):
            sub = self.tris[s0:s0 + step]
            vmap, lv, li = {}, [], []
            for tri in sub:
                for v in tri:
                    k = (round(v[0], 5), round(v[1], 5), round(v[2], 5),
                         round(v[3], 3), round(v[4], 3), round(v[5], 3),
                         round(v[6], 4), round(v[7], 4))
                    vi = vmap.get(k)
                    if vi is None:
                        vi = len(lv)
                        vmap[k] = vi
                        lv.append(v)
                    li.append(vi)
            chunks.append((np.array(lv, dtype='<f4'), np.array(li, dtype='<u2')))
        return chunks


# =============================================================================
# 3. FAST SPATIAL-HASH TERRAIN & TRACK CLEARANCE ENGINE
# =============================================================================
def build_terrain_ctx(nj):
    C = np.array([[p[0], p[1]] for p in nj['pts']], dtype=np.float64)
    Z = np.array([p[3] if len(p) > 3 else 0.0 for p in nj['pts']], dtype=np.float64)
    Q = np.array(nj['quer'], dtype=np.float64)
    B = np.array(nj.get('buchtPkt') or [0.0] * len(C), dtype=np.float64)
    n = len(C)
    dp = np.roll(C, -1, axis=0) - np.roll(C, 1, axis=0)
    tg = dp / (np.linalg.norm(dp, axis=1, keepdims=True) + 1e-12)
    nr = np.c_[-tg[:, 1], tg[:, 0]]  # +nr = RIGHT, -nr = LEFT
    ds_m = np.hypot(*(np.roll(C, -1, axis=0) - C).T) / SC
    s_m = np.r_[0.0, np.cumsum(ds_m[:-1])]
    halb = float(nj['halb'])
    seite = 1 if (nj.get('boxSeite') or -1) < 0 else -1
    dem = nj['gelaende']
    Hdem = np.array(dem['h'], dtype=np.float64).reshape(int(dem['ny']), int(dem['nx']))

    CELL = 45.0
    grid = {}
    for i in range(n):
        k = (int(math.floor(C[i, 0] / CELL)), int(math.floor(C[i, 1] / CELL)))
        grid.setdefault(k, []).append(i)
    buckets = {k: np.array(v, dtype=np.int32) for k, v in grid.items()}

    def nearest(x, z):
        cx, cz = int(math.floor(x / CELL)), int(math.floor(z / CELL))
        bd2, bi = 1e30, -1
        for ox in range(-3, 4):
            for oz in range(-3, 4):
                b = buckets.get((cx + ox, cz + oz))
                if b is None:
                    continue
                P = C[b]
                d2 = (P[:, 0] - x) ** 2 + (P[:, 1] - z) ** 2
                mi = int(np.argmin(d2))
                if d2[mi] < bd2:
                    bd2 = float(d2[mi])
                    bi = int(b[mi])
        return math.sqrt(bd2), bi

    def dem_at(x, z):
        fx = max(0.0, min(dem['nx'] - 1.0001, (x - dem['x0']) / dem['d']))
        fy = max(0.0, min(dem['ny'] - 1.0001, (z - dem['y0']) / dem['d']))
        ix, iy = int(fx), int(fy)
        ux, uy = fx - ix, fy - iy
        return (Hdem[iy, ix] * (1 - ux) * (1 - uy) + Hdem[iy, ix + 1] * ux * (1 - uy) +
                Hdem[iy + 1, ix] * (1 - ux) * uy + Hdem[iy + 1, ix + 1] * ux * uy)

    def sm(e0, e1, v):
        t = max(0.0, min(1.0, (v - e0) / (e1 - e0)))
        return t * t * (3.0 - 2.0 * t)

    def ground_y(x, z):
        D = dem_at(x, z)
        dist, bi = nearest(x, z)
        if bi < 0 or dist > halb + 18.5 + 92.0 + 25.0:
            return D
        lat = (x - C[bi, 0]) * nr[bi, 0] + (z - C[bi, 1]) * nr[bi, 1]
        aq = abs(lat)
        kante = halb + (B[bi] if (lat >= 0) == (seite > 0) else 0.0)
        Ht = Z[bi] + max(-halb, min(halb, lat)) * Q[bi]
        w = sm(kante + 18.5, kante + 18.5 + 92.0, aq)
        return Ht * (1.0 - w) + D * w - 0.44 * (1.0 - sm(kante + 2.6, kante + 10.7, aq))

    def edge_clearance_m(x, z):
        """Returns clearance in meters outside (halb + side_bucht) to nearest spline point."""
        dist, bi = nearest(x, z)
        if bi < 0:
            return 999.0, -1
        lat = (x - C[bi, 0]) * nr[bi, 0] + (z - C[bi, 1]) * nr[bi, 1]
        extra = B[bi] if (lat * seite > 0) else 0.0
        return (dist - halb - extra) / SC, bi

    def safe_lat_m(idx, side_sg, req_edge_m, half_depth_m=0.0):
        """Computes safe centerline offset (m) guaranteeing >= 2.35m clear of halb+bucht for ALL vertices."""
        idx = idx % n
        b_side_m = (float(B[idx]) / SC) if (side_sg * seite > 0) else 0.0
        edge_m = max(2.45 + half_depth_m, float(req_edge_m) + half_depth_m * 0.5)
        lat_m = (halb / SC) + b_side_m + edge_m
        # Verify against ALL spline points (handles tight hairpins & wide signs!)
        for _ in range(10):
            px = float(C[idx, 0] + nr[idx, 0] * side_sg * lat_m * SC)
            pz = float(C[idx, 1] + nr[idx, 1] * side_sg * lat_m * SC)
            clr, _ = edge_clearance_m(px, pz)
            if clr >= 2.40 + half_depth_m:
                return lat_m, px, pz
            lat_m += 0.8
        return lat_m, float(C[idx, 0] + nr[idx, 0] * side_sg * lat_m * SC), float(C[idx, 1] + nr[idx, 1] * side_sg * lat_m * SC)

    return {
        'C': C, 'Z': Z, 'Q': Q, 'B': B, 'tg': tg, 'nr': nr, 'n': n,
        'ds_m': ds_m, 's_m': s_m, 'halb': halb, 'seite': seite,
        'ground_y': ground_y, 'nearest': nearest, 'edge_clearance_m': edge_clearance_m,
        'safe_lat_m': safe_lat_m,
    }


# =============================================================================
# 4. FILM-REFERENCE AAA HERO LANDMARK BUILDERS
# =============================================================================
def add_galgenkopf_red_arch_gantry(M, ctx, idx=7800, lod='q'):
    """HERO 1: Iconic Galgenkopf Crimson-Red Curved Arch Steel-Truss Gantry (idx 7800 = +36m ahead of s380!)."""
    is_q = (lod == 'q')
    idx = idx % ctx['n']
    C, Z, tg, nr = ctx['C'], ctx['Z'], ctx['tg'], ctx['nr']
    gcx, gcz, y_tr = float(C[idx, 0]), float(C[idx, 1]), float(Z[idx])
    tx, tz = float(tg[idx, 0]), float(tg[idx, 1])
    rx, rz = float(nr[idx, 0]), float(nr[idx, 1])
    ux, uz = rx, rz  # +v = -tg (faces oncoming driver!)

    half_span_m = 10.4
    clear_side_m = 5.55
    arch_rise_m = 1.75
    fascia_h_m = 1.72
    truss_dep_m = 1.28
    truss_drop_m = 0.72  # open silver truss hangs visibly below the crimson arch fascia!

    def arch_y(s_norm):
        # Smooth parabolic arch: 0 at edges (+-1), +arch_rise_m at center (0)
        return y_tr + (clear_side_m + arch_rise_m * (1.0 - s_norm * s_norm)) * SC

    # Left support tower: sturdy silver/grey pylon box base + twin 24-seg tubular steel legs (sec_0380 left!)
    px_l, pz_l = gcx - rx * (half_span_m * SC), gcz - rz * (half_span_m * SC)
    yl = ctx['ground_y'](px_l, pz_l)
    y_edge_top = y_tr + (clear_side_m + fascia_h_m + 0.25) * SC
    M.box(px_l, yl - 4.5 * SC, pz_l, ux, uz, 2.2 * SC, 1.9 * SC, (y_tr + 4.3 * SC) - (yl - 4.5 * SC),
          'conc_dark', 'galv_steel', rk_front='conc_dark')
    for sv in (-0.55 * SC, 0.55 * SC):
        for su in (-0.55 * SC, 0.55 * SC):
            M.cylinder((px_l + ux * su - tx * sv, y_tr + 4.0 * SC, pz_l + uz * su - tz * sv),
                       (px_l + ux * su - tx * sv, y_edge_top, pz_l + uz * su - tz * sv),
                       0.14 * SC, 0.14 * SC, 24 if is_q else 10, 'galv_steel', cap1=True)

    # Right support tower: tall twin-post open galvanized steel lattice leg (sec_0380 right!)
    px_r, pz_r = gcx + rx * (half_span_m * SC), gcz + rz * (half_span_m * SC)
    yr = ctx['ground_y'](px_r, pz_r)
    M.box(px_r, yr - 4.5 * SC, pz_r, ux, uz, 2.0 * SC, 1.9 * SC, 5.1 * SC, 'conc_dark', 'conc_wall')
    r_leg_pts = []
    for su in (-0.45 * SC, 0.45 * SC):
        for sv in (-0.55 * SC, 0.55 * SC):
            lx, lz = px_r + ux * su - tx * sv, pz_r + uz * su - tz * sv
            M.cylinder((lx, yr + 0.4 * SC, lz), (lx, y_edge_top + 0.65 * SC, lz),
                       0.13 * SC, 0.12 * SC, 24 if is_q else 10, 'galv_steel', cap1=True)
            r_leg_pts.append((lx, lz))
    if is_q:
        # Cross braces on right lattice leg
        for k_lv in range(3):
            ya = yr + (1.2 + k_lv * 2.1) * SC
            yb = ya + 2.0 * SC
            M.cylinder((r_leg_pts[0][0], ya, r_leg_pts[0][1]), (r_leg_pts[2][0], yb, r_leg_pts[2][1]), 0.06 * SC, 0.06 * SC, 8, 'galv_steel')
            M.cylinder((r_leg_pts[2][0], ya, r_leg_pts[2][1]), (r_leg_pts[0][0], yb, r_leg_pts[0][1]), 0.06 * SC, 0.06 * SC, 8, 'galv_steel')

    # Sweeping curved 3D arch space-frame truss + continuous crimson banner fascia
    n_seg = 12 if is_q else 6
    ht = (truss_dep_m * 0.5) * SC
    for k in range(n_seg):
        t0, t1 = k / float(n_seg), (k + 1) / float(n_seg)
        s0, s1 = -1.0 + 2.0 * t0, -1.0 + 2.0 * t1
        x0, z0 = gcx + rx * (s0 * half_span_m * SC), gcz + rz * (s0 * half_span_m * SC)
        x1, z1 = gcx + rx * (s1 * half_span_m * SC), gcz + rz * (s1 * half_span_m * SC)
        ya0, ya1 = arch_y(s0), arch_y(s1)
        yb0, yb1 = ya0 + fascia_h_m * SC, ya1 + fascia_h_m * SC
        yl0, yl1 = ya0 - truss_drop_m * SC, ya1 - truss_drop_m * SC

        # Front & back crimson arch banner fascia panels (smooth UV strip across gantry_galgen!)
        # +v = -tg (front facing oncoming driver), -v = +tg (back)
        pFL0 = (x0 - tx * ht, ya0, z0 - tz * ht)
        pFR0 = (x1 - tx * ht, ya1, z1 - tz * ht)
        pFR1 = (x1 - tx * ht, yb1, z1 - tz * ht)
        pFL1 = (x0 - tx * ht, yb0, z0 - tz * ht)
        pBL0 = (x0 + tx * ht, ya0, z0 + tz * ht)
        pBR0 = (x1 + tx * ht, ya1, z1 + tz * ht)
        pBR1 = (x1 + tx * ht, yb1, z1 + tz * ht)
        pBL1 = (x0 + tx * ht, yb0, z0 + tz * ht)

        M.quad(pFL0, pFR0, pFR1, pFL1, (-tx, 0.0, -tz), 'gantry_galgen', (t0, 0.0, t1, 1.0))
        M.quad(pBR0, pBL0, pBL1, pBR1, (tx, 0.0, tz), 'gantry_galgen', (1.0 - t1, 0.0, 1.0 - t0, 1.0))
        M.quad(pFL1, pFR1, pBR1, pBL1, (0.0, 1.0, 0.0), 'red_trim')
        M.quad(pBL0, pBR0, pFR0, pFL0, (0.0, -1.0, 0.0), 'steel_dark')

        # Exposed open silver-galvanized triangular steel space-frame truss underneath crimson banner!
        tr_segs = 12 if is_q else 6
        M.cylinder((x0 - tx * ht, yl0, z0 - tz * ht), (x1 - tx * ht, yl1, z1 - tz * ht), 0.08 * SC, 0.08 * SC, tr_segs, 'galv_steel')
        M.cylinder((x0 + tx * ht, yl0, z0 + tz * ht), (x1 + tx * ht, yl1, z1 + tz * ht), 0.08 * SC, 0.08 * SC, tr_segs, 'galv_steel')
        if is_q:
            # Diagonal web struts between lower chord and banner base
            M.cylinder((x0 - tx * ht, yl0, z0 - tz * ht), (x1 - tx * ht, ya1, z1 - tz * ht), 0.045 * SC, 0.045 * SC, 6, 'galv_steel')
            M.cylinder((x0 + tx * ht, yl0, z0 + tz * ht), (x1 + tx * ht, ya1, z1 + tz * ht), 0.045 * SC, 0.045 * SC, 6, 'galv_steel')
            M.cylinder((x0 - tx * ht, yl0, z0 - tz * ht), (x0 + tx * ht, yl0, z0 + tz * ht), 0.05 * SC, 0.05 * SC, 6, 'galv_steel')


def add_concrete_overpass_bridge(M, ctx, idx, road_w_m, clear_h_m, deck_h_m, rk_banner, with_red_lip=True, lod='q'):
    """HERO 2 & 7: Massive Weathered Concrete B258 Highway Overpass (Antoniusbuche s403 & Aremberg s083)."""
    is_q = (lod == 'q')
    idx = idx % ctx['n']
    C, Z, tg, nr = ctx['C'], ctx['Z'], ctx['tg'], ctx['nr']
    gcx, gcz, y_tr = float(C[idx, 0]), float(C[idx, 1]), float(Z[idx])
    tx, tz = float(tg[idx, 0]), float(tg[idx, 1])
    rx, rz = float(nr[idx, 0]), float(nr[idx, 1])
    ux, uz = rx, rz  # +v = -tg (faces oncoming driver!)

    half_span_m = 10.6
    span_u = (half_span_m * 2.0 + 3.0) * SC
    w_u = road_w_m * SC
    dh = deck_h_m * SC
    y_cl = y_tr + clear_h_m * SC

    # Heavy battered concrete abutments + sloped wing walls grounded -5.5m into BOTH Eifel banks!
    for sgn in (-1.0, 1.0):
        ax = gcx + rx * (sgn * (half_span_m + 1.8) * SC)
        az = gcz + rz * (sgn * (half_span_m + 1.8) * SC)
        ya = ctx['ground_y'](ax, az)
        # Main abutment pier
        M.box(ax, ya - 5.5 * SC, az, ux, uz, 4.2 * SC, w_u * 1.12, (y_cl + dh + 0.5 * SC) - (ya - 5.5 * SC),
              'conc_wall', 'conc_dark', rk_front='conc_wall', rk_back='conc_wall')
        # Stepped wing-wall embankment buttress extending further outward into hillside
        wx = gcx + rx * (sgn * (half_span_m + 6.2) * SC)
        wz = gcz + rz * (sgn * (half_span_m + 6.2) * SC)
        yw = ctx['ground_y'](wx, wz)
        M.box(wx, yw - 5.0 * SC, wz, ux, uz, 5.4 * SC, w_u * 1.04, (y_cl + dh + 0.2 * SC) - (yw - 5.0 * SC),
              'conc_dark', 'conc_wall')

    # Main heavy poured-concrete highway deck slab & soffit
    M.box(gcx, y_cl, gcz, ux, uz, span_u + 10.0 * SC, w_u, dh * 0.56,
          'conc_wall', 'conc_dark', rk_front='conc_wall', rk_back='conc_wall', rk_bot='conc_dark')

    # Optional iconic crimson underside fascia trim edge (sec_0403 Antoniusbuche!)
    if with_red_lip:
        for sgn_v in (-1.0, 1.0):
            M.box(gcx + tx * (sgn_v * (w_u * 0.50 + 0.14 * SC)), y_cl + dh * 0.44, gcz + tz * (sgn_v * (w_u * 0.50 + 0.14 * SC)),
                  ux, uz, span_u + 10.0 * SC, 0.26 * SC, 0.24 * SC, 'red_trim', 'red_trim')

    # Raised concrete bridge parapets on both road edges + centered brand-free fascia banner!
    par_h = dh * 0.62
    for sgn_v in (-1.0, 1.0):
        px = gcx + tx * (sgn_v * (w_u * 0.47))
        pz = gcz + tz * (sgn_v * (w_u * 0.47))
        M.box(px, y_cl + dh * 0.55, pz, ux, uz, span_u + 11.0 * SC, 0.55 * SC, par_h,
              'conc_wall', 'conc_dark', rk_front='conc_wall', rk_back='conc_wall')
        # Centered motorsport banner panel mounted proud of parapet
        bfx = gcx + tx * (sgn_v * (w_u * 0.50 + 0.18 * SC))
        bfz = gcz + tz * (sgn_v * (w_u * 0.50 + 0.18 * SC))
        M.box(bfx, y_cl + dh * 0.52, bfz, ux, uz, (half_span_m * 1.92) * SC, 0.18 * SC, par_h * 1.05,
              'conc_wall', 'conc_dark',
              rk_front=rk_banner if sgn_v < 0 else 'conc_wall',
              rk_back=rk_banner if sgn_v > 0 else 'conc_wall')
        # Galvanized steel highway handrail atop concrete parapet
        if is_q:
            M.cylinder((px - ux * (half_span_m + 5.0) * SC, y_cl + dh * 0.55 + par_h + 0.42 * SC, pz - uz * (half_span_m + 5.0) * SC),
                       (px + ux * (half_span_m + 5.0) * SC, y_cl + dh * 0.55 + par_h + 0.42 * SC, pz + uz * (half_span_m + 5.0) * SC),
                       0.055 * SC, 0.055 * SC, 8, 'galv_steel')
            for pk in range(-4, 5):
                post_x = px + ux * (pk * 3.4 * SC)
                post_z = pz + uz * (pk * 3.4 * SC)
                M.cylinder((post_x, y_cl + dh * 0.55 + par_h - 0.05 * SC, post_z),
                           (post_x, y_cl + dh * 0.55 + par_h + 0.45 * SC, post_z), 0.045 * SC, 0.045 * SC, 6, 'galv_steel')


def add_hohenrain_truss_bridge_and_tower(M, ctx, idx=9001, lod='q'):
    """HERO 4: Hohenrain Silver Open Steel-Truss Pedestrian Bridge + Concrete Camera Tower RIGHT (sec_0420 1:1!)."""
    is_q = (lod == 'q')
    idx = idx % ctx['n']
    C, Z, tg, nr = ctx['C'], ctx['Z'], ctx['tg'], ctx['nr']
    gcx, gcz, y_tr = float(C[idx, 0]), float(C[idx, 1]), float(Z[idx])
    tx, tz = float(tg[idx, 0]), float(tg[idx, 1])
    rx, rz = float(nr[idx, 0]), float(nr[idx, 1])
    ux, uz = rx, rz

    # Asymmetric span clearing pit-entry widening on right cleanly!
    lat_l_m, lat_r_m = 10.2, 13.8
    span_m = lat_l_m + lat_r_m
    cx_m = gcx + rx * ((lat_r_m - lat_l_m) * 0.5 * SC)
    cz_m = gcz + rz * ((lat_r_m - lat_l_m) * 0.5 * SC)
    clear_m = 5.75
    arch_m = 1.05
    truss_h_m = 1.75
    w_m = 2.65
    ht = (w_m * 0.5) * SC

    # Twin galvanized portal support frames + stair towers at both ends grounded -4.5m deep
    for lat_p in (-lat_l_m, lat_r_m):
        px, pz = gcx + rx * (lat_p * SC), gcz + rz * (lat_p * SC)
        yp = ctx['ground_y'](px, pz)
        M.box(px, yp - 4.5 * SC, pz, ux, uz, 2.2 * SC, 3.0 * SC, 5.1 * SC, 'conc_dark', 'conc_wall')
        for sv in (-ht, ht):
            for su in (-0.65 * SC, 0.65 * SC):
                M.cylinder((px + ux * su - tx * sv, yp + 0.4 * SC, pz + uz * su - tz * sv),
                           (px + ux * su - tx * sv, y_tr + (clear_m + truss_h_m + 0.25) * SC, pz + uz * su - tz * sv),
                           0.14 * SC, 0.14 * SC, 24 if is_q else 10, 'galv_steel', cap1=True)

    # Open arched silver space-frame truss + translucent white mesh side panels
    n_seg = 10 if is_q else 5
    for k in range(n_seg):
        t0, t1 = k / float(n_seg), (k + 1) / float(n_seg)
        s0, s1 = -1.0 + 2.0 * t0, -1.0 + 2.0 * t1
        x0, z0 = cx_m + rx * (s0 * span_m * 0.5 * SC), cz_m + rz * (s0 * span_m * 0.5 * SC)
        x1, z1 = cx_m + rx * (s1 * span_m * 0.5 * SC), cz_m + rz * (s1 * span_m * 0.5 * SC)
        ya0 = y_tr + (clear_m + arch_m * (1.0 - s0 * s0)) * SC
        ya1 = y_tr + (clear_m + arch_m * (1.0 - s1 * s1)) * SC
        yb0, yb1 = ya0 + truss_h_m * SC, ya1 + truss_h_m * SC

        # Walkway floor deck
        M.quad((x0 - tx * ht, ya0, z0 - tz * ht), (x1 - tx * ht, ya1, z1 - tz * ht),
               (x1 + tx * ht, ya1, z1 + tz * ht), (x0 + tx * ht, ya0, z0 + tz * ht), (0, 1, 0), 'galv_steel')
        M.quad((x0 + tx * ht, ya0 - 0.12 * SC, z0 + tz * ht), (x1 + tx * ht, ya1 - 0.12 * SC, z1 + tz * ht),
               (x1 - tx * ht, ya1 - 0.12 * SC, z1 - tz * ht), (x0 - tx * ht, ya0 - 0.12 * SC, z0 - tz * ht), (0, -1, 0), 'steel_dark')

        # Translucent white/silver mesh side balustrade (centered round emblem on middle panels!)
        rk_p = 'hohenrain_mesh' if (k == n_seg // 2 or k == n_seg // 2 - 1) else 'white_arch'
        M.quad((x0 - tx * ht, ya0 + 0.12 * SC, z0 - tz * ht), (x1 - tx * ht, ya1 + 0.12 * SC, z1 - tz * ht),
               (x1 - tx * ht, yb1 - 0.25 * SC, z1 - tz * ht), (x0 - tx * ht, yb0 - 0.25 * SC, z0 - tz * ht),
               (-tx, 0, -tz), rk_p)
        M.quad((x1 + tx * ht, ya1 + 0.12 * SC, z1 + tz * ht), (x0 + tx * ht, ya0 + 0.12 * SC, z0 + tz * ht),
               (x0 + tx * ht, yb0 - 0.25 * SC, z0 + tz * ht), (x1 + tx * ht, yb1 - 0.25 * SC, z1 + tz * ht),
               (tx, 0, tz), rk_p)

        # Tubular steel lower & upper chords + diagonal W-truss bracing
        cs = 10 if is_q else 6
        for sv in (-ht, ht):
            M.cylinder((x0 - tx * sv, ya0, z0 - tz * sv), (x1 - tx * sv, ya1, z1 - tz * sv), 0.08 * SC, 0.08 * SC, cs, 'galv_steel')
            M.cylinder((x0 - tx * sv, yb0, z0 - tz * sv), (x1 - tx * sv, yb1, z1 - tz * sv), 0.08 * SC, 0.08 * SC, cs, 'galv_steel')
            if is_q:
                if k % 2 == 0:
                    M.cylinder((x0 - tx * sv, ya0, z0 - tz * sv), (x1 - tx * sv, yb1, z1 - tz * sv), 0.048 * SC, 0.048 * SC, 6, 'galv_steel')
                else:
                    M.cylinder((x0 - tx * sv, yb0, z0 - tz * sv), (x1 - tx * sv, ya1, z1 - tz * sv), 0.048 * SC, 0.048 * SC, 6, 'galv_steel')
        if is_q:
            M.cylinder((x0 - tx * ht, yb0, z0 - tz * ht), (x0 + tx * ht, yb0, z0 + tz * ht), 0.055 * SC, 0.055 * SC, 6, 'galv_steel')

    # Hohenrain Elevated Concrete TV/Marshal Camera Tower RIGHT (sec_0420 right hillside!)
    it = (idx + 4) % ctx['n']
    lat_t, tcx, tcz = ctx['safe_lat_m'](it, +1, 14.5, 2.5)
    yt = ctx['ground_y'](tcx, tcz)
    tux, tuz = float(-nr[it, 1]), float(nr[it, 0])
    # Heavy battered concrete bunker tower + cantilevered viewing platform + steel safety rail + broadcast mast
    M.box(tcx, yt - 4.0 * SC, tcz, tux, tuz, 4.6 * SC, 4.2 * SC, 10.2 * SC, 'conc_wall', 'conc_dark')
    M.box(tcx, yt + 6.2 * SC, tcz, tux, tuz, 5.4 * SC, 5.0 * SC, 0.55 * SC, 'conc_dark', 'conc_wall', rk_bot='conc_dark')
    if is_q:
        # Perimeter steel platform railing + elevated 24-seg broadcast camera mast
        y_r = yt + 7.75 * SC
        for sx in (-2.4 * SC, 2.4 * SC):
            for sz in (-2.2 * SC, 2.2 * SC):
                px_ = tcx + tux * sx - tuz * sz
                pz_ = tcz + tuz * sx + tux * sz
                M.cylinder((px_, yt + 6.7 * SC, pz_), (px_, y_r, pz_), 0.055 * SC, 0.055 * SC, 6, 'steel_dark')
        M.cylinder((tcx, yt + 6.7 * SC, tcz), (tcx, yt + 14.8 * SC, tcz), 0.14 * SC, 0.07 * SC, 24, 'galv_steel', cap1=True)


def add_touristenfahrten_plaza(M, ctx, lod='q'):
    """HERO 3: True Touristenfahrten Access Plaza on RIGHT side of Doettinger Hoehe (s395-398, idx 8371..8505)."""
    is_q = (lod == 'q')
    C, nr, tg = ctx['C'], ctx['nr'], ctx['tg']

    # 1. Iconic Barrel-Vault Diner & Visitor Pavilion (idx 8411, side=+1, lat ~25m — matches sec_0396 1:1!)
    ip = 8411
    _, px, pz = ctx['safe_lat_m'](ip, +1, 20.5, 6.0)
    fx, fz = float(-nr[ip, 0]), float(-nr[ip, 1])  # faces track!
    ux, uz = fz, -fx
    yp = ctx['ground_y'](px, pz)
    L_u, D_u = 18.5 * SC, 11.0 * SC

    # Deep concrete plinth + recessed ground arcade + glazed 2nd floor + wrap-around balcony!
    M.box(px, yp - 4.0 * SC, pz, ux, uz, L_u, D_u, 4.0 * SC + 3.4 * SC, 'conc_wall', 'conc_dark', rk_front='pit_open')
    M.box(px + fx * (1.2 * SC), yp + 3.4 * SC, pz + fz * (1.2 * SC), ux, uz, L_u + 2.4 * SC, D_u + 2.4 * SC, 0.45 * SC,
          'white_arch', 'conc_wall', rk_bot='steel_dark')
    # Balcony front parapet rail
    M.box(px + fx * (D_u * 0.5 + 2.2 * SC), yp + 3.85 * SC, pz + fz * (D_u * 0.5 + 2.2 * SC), ux, uz, L_u + 2.4 * SC, 0.22 * SC, 1.05 * SC,
          'galv_steel', 'white_arch', rk_front='hohenrain_mesh')
    # Upper glazed diner floor
    M.box(px, yp + 3.85 * SC, pz, ux, uz, L_u - 0.8 * SC, D_u - 0.8 * SC, 3.6 * SC, 'white_arch', 'conc_dark', rk_front='glass_vip')

    # Curved ribbed-steel barrel-vault roof (sec_0396 signature silhouette!)
    n_arc = 12 if is_q else 6
    y_eave = yp + 7.35 * SC
    arch_h = 2.65 * SC
    half_d = (D_u * 0.5 + 1.8 * SC)
    hl_r = (L_u * 0.5 + 1.1 * SC)
    for k in range(n_arc):
        a0 = -math.pi * 0.46 + (k / float(n_arc)) * (math.pi * 0.92)
        a1 = -math.pi * 0.46 + ((k + 1) / float(n_arc)) * (math.pi * 0.92)
        sv0, sy0 = math.sin(a0) * half_d, y_eave + math.cos(a0) * arch_h
        sv1, sy1 = math.sin(a1) * half_d, y_eave + math.cos(a1) * arch_h
        pL0 = (px - ux * hl_r + fx * sv0, sy0, pz - uz * hl_r + fz * sv0)
        pR0 = (px + ux * hl_r + fx * sv0, sy0, pz + uz * hl_r + fz * sv0)
        pR1 = (px + ux * hl_r + fx * sv1, sy1, pz + uz * hl_r + fz * sv1)
        pL1 = (px - ux * hl_r + fx * sv1, sy1, pz - uz * hl_r + fz * sv1)
        am = (a0 + a1) * 0.5
        nrm_r = (fx * math.sin(am), math.cos(am), fz * math.sin(am))
        M.quad(pL0, pR0, pR1, pL1, nrm_r, 'roof_slate')
        # End arch fascia ribs
        c_end_L = (px - ux * hl_r, y_eave, pz - uz * hl_r)
        c_end_R = (px + ux * hl_r, y_eave, pz + uz * hl_r)
        uv0, uv1, uv2 = M._uv('glass_vip', 0.2, 0.2), M._uv('glass_vip', 0.8, 0.2), M._uv('glass_vip', 0.5, 0.8)
        M.add_tri(c_end_L, pL0, pL1, (-ux, 0, -uz), (-ux, 0, -uz), (-ux, 0, -uz), uv0, uv1, uv2)
        M.add_tri(c_end_R, pR1, pR0, (ux, 0, uz), (ux, 0, uz), (ux, 0, uz), uv0, uv1, uv2)

    # 2. Iconic Tall Arrival Pylon Billboard ('EIFEL RING · TOURISTENFAHRTEN', idx 8415, sec_0396!)
    ipy = 8415
    _, pyx, pyz = ctx['safe_lat_m'](ipy, +1, 14.0, 2.0)
    ypy = ctx['ground_y'](pyx, pyz)
    pux, puz = float(nr[ipy, 0]), float(nr[ipy, 1])  # faces oncoming driver along -tg!
    M.box(pyx, ypy - 3.5 * SC, pyz, pux, puz, 1.8 * SC, 1.8 * SC, 4.1 * SC, 'conc_dark', 'conc_wall')
    M.cylinder((pyx, ypy + 0.4 * SC, pyz), (pyx, ypy + 9.2 * SC, pyz), 0.42 * SC, 0.36 * SC, 24 if is_q else 10, 'conc_wall', cap1=True)
    M.box(pyx, ypy + 8.8 * SC, pyz, pux, puz, 6.2 * SC, 0.85 * SC, 3.1 * SC,
          'steel_dark', 'steel_dark', rk_front='tf_pylon', rk_back='tf_pylon')

    # Second Circuit-Info Pylon (idx 8455)
    ip2 = 8455
    _, p2x, p2z = ctx['safe_lat_m'](ip2, +1, 14.5, 1.5)
    yp2 = ctx['ground_y'](p2x, p2z)
    M.cylinder((p2x, yp2 - 2.5 * SC, p2z), (p2x, yp2 + 7.2 * SC, p2z), 0.22 * SC, 0.18 * SC, 24 if is_q else 10, 'galv_steel', cap1=True)
    M.box(p2x, yp2 + 4.8 * SC, p2z, float(nr[ip2, 0]), float(nr[ip2, 1]), 3.0 * SC, 0.36 * SC, 2.2 * SC,
          'steel_dark', 'steel_dark', rk_front='sec_doett', rk_back='steel_dark')

    # 3. Multi-Lane Ticket/Toll Canopy & Control Booths (idx 8438, side=+1, lat ~19m)
    itc = 8438
    _, tcx, tcz = ctx['safe_lat_m'](itc, +1, 15.5, 4.5)
    ytc = ctx['ground_y'](tcx, tcz)
    tux, tuz = float(-nr[itc, 1]), float(nr[itc, 0])
    # Ribbed canopy roof on 6 24-seg steel columns + 3 glazed toll kiosks + red-white barrier arms
    M.box(tcx, ytc + 4.6 * SC, tcz, tux, tuz, 15.0 * SC, 7.6 * SC, 0.65 * SC, 'red_trim', 'roof_slate', rk_bot='steel_dark')
    for su in (-6.4 * SC, 0.0, 6.4 * SC):
        for sv in (-2.8 * SC, 2.8 * SC):
            cx_ = tcx + tux * su - tuz * sv
            cz_ = tcz + tuz * su + tux * sv
            M.cylinder((cx_, ytc - 2.5 * SC, cz_), (cx_, ytc + 4.7 * SC, cz_), 0.18 * SC, 0.16 * SC, 24 if is_q else 8, 'galv_steel')
    if is_q:
        for bi in (-4.2, 0.0, 4.2):
            bx_ = tcx + tux * (bi * SC)
            bz_ = tcz + tuz * (bi * SC)
            M.box(bx_, ytc - 2.0 * SC, bz_, tux, tuz, 1.5 * SC, 2.6 * SC, 4.6 * SC, 'white_arch', 'steel_dark', rk_front='glass_vip')
            # Striped barrier arm
            M.box(bx_ + tux * (1.7 * SC), ytc + 0.95 * SC, bz_ + tuz * (1.7 * SC), tux, tuz, 2.2 * SC, 0.12 * SC, 0.16 * SC, 'chevron_rw', 'chevron_rw')

    # 4. Row of 2 White Beveled Service & Workshop Halls (idx 8466 & 8488, side=+1)
    for ih, hl_m in ((8466, 17.0), (8488, 15.0)):
        _, hx, hz = ctx['safe_lat_m'](ih, +1, 20.0, 5.0)
        yh = ctx['ground_y'](hx, hz)
        hfx, hfz = float(-nr[ih, 0]), float(-nr[ih, 1])
        hux, huz = hfz, -hfx
        M.box(hx, yh - 3.5 * SC, hz, hux, huz, hl_m * SC, 9.5 * SC, 3.5 * SC + 4.6 * SC,
              'white_arch', False, rk_front='pit_shutter')
        M.gable_roof(hx, yh + 4.6 * SC, hz, hux, huz, hl_m * SC, 9.5 * SC, 2.4 * SC, 0.6 * SC, 0.7 * SC, 'roof_slate', 'white_arch')


def add_t13_complex(M, ctx, lod='q'):
    """HERO 5: T13 Start/Finish Complex (ZERO gantry at s425! Banner wall, Tribuene 13, 6 Floodlight Masts, Pit Garages, Rescue SUV, Timing/Containers)."""
    is_q = (lod == 'q')
    C, Z, B, tg, nr, n, halb = ctx['C'], ctx['Z'], ctx['B'], ctx['tg'], ctx['nr'], ctx['n'], ctx['halb']

    # 1. Continuous Painted Concrete T13 Banner Wall RIGHT (idx 9034..9090 ONLY — ends cleanly at finish line!)
    #    Uses exact left-to-right arc-length UV stepping with integer-boundary splits + separate underground footing
    #    so EVERY panel reads 'OMEGASIM NORDLOOP · EIFEL FINALE' cleanly above the blue/navy/red/white diagonal stripes!
    wall_idxs = list(range(9034, 9091, 2))
    wall_pts = []
    s_cum = [0.0]
    for wi in wall_idxs:
        # Smoothly hugs right asphalt edge outside playable pit lane (halb + B + 2.45m!)
        lat_w = halb + float(B[wi]) + 2.45 * SC
        px = float(C[wi, 0] + nr[wi, 0] * lat_w)
        pz = float(C[wi, 1] + nr[wi, 1] * lat_w)
        py = ctx['ground_y'](px, pz)
        if wall_pts:
            s_cum.append(s_cum[-1] + math.hypot(px - wall_pts[-1][0], pz - wall_pts[-1][2]))
        wall_pts.append((px, py, pz, float(nr[wi, 0]), float(nr[wi, 1])))

    wh, wt, wf = 2.05 * SC, 0.48 * SC, 2.6 * SC
    L_tot = max(1e-3, s_cum[-1])
    n_panels = max(1, int(round(L_tot / (21.0 * SC))))
    panel_len = L_tot / float(n_panels)

    def _emit_t13_front(p_left, p_right, u_left, u_right):
        """Emits one front banner quad (y0..y0+wh) + underground conc_dark footing (y0-wf..y0).
        p_left is further ahead (+tg, viewer's LEFT); p_right is behind (-tg, viewer's RIGHT)."""
        lx, ly, lz, nlx, nlz = p_left
        rx_, ry_, rz_, nrx, nrz = p_right
        nrm_f = (-(nlx + nrx) * 0.5, 0.0, -(nlz + nrz) * 0.5)
        # Banner face strictly above ground (v=0 at road level -> blue/red/white stripes 100% visible!)
        M.quad((lx, ly, lz), (rx_, ry_, rz_), (rx_, ry_ + wh, rz_), (lx, ly + wh, lz),
               nrm_f, 'wall_t13', (u_left, 0.0, u_right, 1.0))
        # Separate plain dark-concrete foundation skirt underground
        M.quad((lx, ly - wf, lz), (rx_, ry_ - wf, rz_), (rx_, ry_, rz_), (lx, ly, lz), nrm_f, 'conc_dark')

    for k in range(len(wall_pts) - 1):
        pa = wall_pts[k]       # lower s -> viewer's RIGHT
        pb = wall_pts[k + 1]   # higher s -> viewer's LEFT
        ax, ay, az, nax, naz = pa
        bx, by, bz, nbx, nbz = pb
        # As viewer scans LEFT (higher s) -> RIGHT (lower s), u increases strictly monotonically!
        uL_raw = (L_tot - s_cum[k + 1]) / panel_len
        uR_raw = (L_tot - s_cum[k]) / panel_len
        fl_L = int(math.floor(uL_raw + 1e-7))
        fl_R = int(math.floor(uR_raw - 1e-7))
        if fl_L == fl_R:
            _emit_t13_front(pb, pa, uL_raw - fl_L, uR_raw - fl_L)
        else:
            # Exact split at integer panel boundary m so ZERO wrapped UVs ever occur!
            m_b = fl_L + 1
            t_sp = (m_b - uL_raw) / max(1e-7, uR_raw - uL_raw)  # 0 at pb (left), 1 at pa (right)
            pm = (
                bx + (ax - bx) * t_sp, by + (ay - by) * t_sp, bz + (az - bz) * t_sp,
                nbx + (nax - nbx) * t_sp, nbz + (naz - nbz) * t_sp,
            )
            _emit_t13_front(pb, pm, uL_raw - fl_L, 1.0)
            _emit_t13_front(pm, pa, 0.0, uR_raw - m_b)
        # Back face & top coping cap
        ax2, az2 = ax + nax * wt, az + naz * wt
        bx2, bz2 = bx + nbx * wt, bz + nbz * wt
        M.quad((ax2, ay - wf, az2), (bx2, by - wf, bz2), (bx2, by + wh, bz2), (ax2, ay + wh, az2), (nax, 0, naz), 'conc_wall')
        M.quad((bx, by + wh, bz), (ax, ay + wh, az), (ax2, ay + wh, az2), (bx2, by + wh, bz2), (0, 1, 0), 'white_arch')

    # Clean architectural end-caps at idx 9034 (start) and idx 9090 (finish line opening!)
    for (ex, ey, ez, enx, enz), sgn_t in ((wall_pts[0], -1.0), (wall_pts[-1], +1.0)):
        ex2, ez2 = ex + enx * wt, ez + enz * wt
        etx, etz = -enz * sgn_t, enx * sgn_t
        M.quad((ex, ey - wf, ez), (ex2, ey - wf, ez2), (ex2, ey + wh, ez2), (ex, ey + wh, ez), (etx, 0, etz), 'conc_wall')

    # 2. Iconic Tribuene 13 Grandstand RIGHT (idx 9045..9088, behind banner wall, facing track!)
    i_t13 = 9065
    length_m, depth_m, h_m = 62.0, 13.0, 12.6
    _, cx, cz = ctx['safe_lat_m'](i_t13, +1, 11.5, depth_m * 0.5)
    fx, fz = float(-nr[i_t13, 0]), float(-nr[i_t13, 1])  # faces track!
    ux, uz = fz, -fx
    ys = [ctx['ground_y'](cx + ux * su * SC + fx * sv * SC, cz + uz * su * SC + fz * sv * SC)
          for su in np.linspace(-length_m * 0.45, length_m * 0.45, 5) for sv in (-depth_m * 0.4, depth_m * 0.4)]
    y_foot, y_base = min(ys) - 4.2 * SC, max(ys) - 0.25 * SC
    L_u, D_u = length_m * SC, depth_m * SC

    M.box(cx, y_foot, cz, ux, uz, L_u, D_u, (y_base + 1.5 * SC) - y_foot, 'conc_dark', 'conc_wall')
    n_tiers = 7 if is_q else 4
    bowl_h = h_m * 0.58
    t_dep = (depth_m * 0.84) / n_tiers
    for k in range(n_tiers):
        frac = k / float(n_tiers)
        sv_m = depth_m * 0.42 - (k + 0.5) * t_dep
        ty = y_base + (1.6 + frac * bowl_h) * SC
        tier_h = (bowl_h / n_tiers + 0.35) * SC
        tx_, tz_ = cx + fx * sv_m * SC, cz + fz * sv_m * SC
        rk_s = 'seat_red' if (k % 2 == 0) else 'seat_slate'
        M.box(tx_, y_base + 0.9 * SC, tz_, ux, uz, L_u - 1.0 * SC, (t_dep * 1.06) * SC, (ty - y_base - 0.9 * SC) + tier_h * 0.65,
              'conc_wall', rk_s, rk_front='conc_wall')
    # Stepped concrete side cheek walls
    for sgn_u in (-1.0, 1.0):
        wu = sgn_u * (length_m * 0.495) * SC
        for sv_a, sv_b, h_seg in ((0.46, 0.05, 0.46), (0.05, -0.50, 0.90)):
            svm = (sv_a + sv_b) * 0.5 * depth_m * SC
            M.box(cx + ux * wu + fx * svm, y_foot, cz + uz * wu + fz * svm, ux, uz, 0.85 * SC, (sv_a - sv_b) * depth_m * SC,
                  (y_base + h_m * h_seg * SC) - y_foot, 'conc_wall', 'white_arch')
    # Glazed upper commentary skybox + cantilevered overhanging wing roof + 24-seg columns!
    y_vip0, y_vip1 = y_base + (1.7 + bowl_h) * SC, y_base + (h_m - 0.4) * SC
    M.box(cx - fx * (depth_m * 0.36 * SC), y_vip0, cz - fz * (depth_m * 0.36 * SC), ux, uz, L_u - 1.2 * SC, 3.4 * SC, y_vip1 - y_vip0,
          'conc_wall', 'roof_slate', rk_front='glass_vip')
    roof_y, pitch, roof_dep = y_base + (h_m + 0.55) * SC, math.radians(6.5), (depth_m + 3.8) * SC
    rcx, rcz = cx + fx * (1.2 * SC), cz + fz * (1.2 * SC)
    M.tilted_box(rcx, roof_y, rcz, ux, uz, L_u + 1.8 * SC, roof_dep, 0.52 * SC, pitch,
                 'white_arch', rk_top='roof_slate', rk_bot='steel_dark', rk_front='white_arch')
    n_col = 7 if is_q else 4
    for k in range(n_col):
        su = -length_m * 0.46 + k * (length_m * 0.92 / (n_col - 1))
        col_x = cx + ux * su * SC - fx * (depth_m * 0.42 * SC)
        col_z = cz + uz * su * SC - fz * (depth_m * 0.42 * SC)
        y_top = roof_y - (depth_m * 0.42 * SC + 1.2 * SC) * math.sin(pitch)
        M.cylinder((col_x, y_base + 1.0 * SC, col_z), (col_x, y_top + 0.2 * SC, col_z), 0.28 * SC, 0.24 * SC, 24 if is_q else 10, 'galv_steel')

    # 3. 6 Iconic Tall Angled T13 Stadium Floodlight / PA Masts (silhouetted against open sky in sec_0423 & sec_0425!)
    for m_idx in (9040, 9050, 9060, 9070, 9080, 9090):
        lat_m_ = (halb + float(B[m_idx])) / SC + 3.4
        mx = float(C[m_idx, 0] + nr[m_idx, 0] * lat_m_ * SC)
        mz = float(C[m_idx, 1] + nr[m_idx, 1] * lat_m_ * SC)
        ym = ctx['ground_y'](mx, mz)
        # Tall slightly angled 24-seg tapered pole leaning gently away from track (exact sec_0425 angle!)
        h_pole = 16.5 * SC
        lean = 1.6 * SC
        top_x, top_z = mx + float(nr[m_idx, 0]) * lean, mz + float(nr[m_idx, 1]) * lean
        M.cylinder((mx, ym - 2.0 * SC, mz), (top_x, ym + h_pole, top_z), 0.20 * SC, 0.10 * SC, 24 if is_q else 10, 'galv_steel', cap1=True)
        # Twin floodlight/PA head assembly at mast top facing track
        pux, puz = float(-nr[m_idx, 1]), float(nr[m_idx, 0])
        M.box(top_x - float(nr[m_idx, 0]) * 0.35 * SC, ym + h_pole - 0.55 * SC, top_z - float(nr[m_idx, 1]) * 0.35 * SC,
              pux, puz, 1.55 * SC, 0.65 * SC, 0.62 * SC, 'steel_dark', 'galv_steel', rk_front='white_arch')

    # 4. T13 Right Recessed Pit Garages & Apron (idx 4..18, side=+1, matches sec_0005!)
    ipg = 11
    _, pgx, pgz = ctx['safe_lat_m'](ipg, +1, 10.5, 4.5)
    pfx, pfz = float(-nr[ipg, 0]), float(-nr[ipg, 1])
    pux, puz = pfz, -pfx
    ypg = ctx['ground_y'](pgx, pgz)
    M.box(pgx, ypg - 3.5 * SC, pgz, pux, puz, 32.0 * SC, 8.8 * SC, 3.5 * SC + 4.4 * SC,
          'conc_wall', 'roof_slate', rk_front='pit_open')
    M.box(pgx + pfx * (1.2 * SC), ypg + 4.4 * SC, pgz + pfz * (1.2 * SC), pux, puz, 33.2 * SC, 10.8 * SC, 0.65 * SC,
          'white_arch', 'roof_slate', rk_bot='steel_dark')
    if is_q:
        for bi in range(5):
            su = (-12.8 + bi * 6.4) * SC
            M.box(pgx + pux * su + pfx * (4.3 * SC), ypg - 2.0 * SC, pgz + puz * su + pfz * (4.3 * SC),
                  pux, puz, 0.72 * SC, 0.85 * SC, 6.4 * SC, 'conc_wall', 'white_arch')

    # 5. Film-Reference White/Red E-Unit Medical Rescue SUV ('ambulance', idx 7, side=+1, dist_m=4.2 — clearly visible in s005!)
    irv = 7
    _, rvx, rvz = ctx['safe_lat_m'](irv, +1, 4.2, 1.15)
    yrv = max(ctx['ground_y'](rvx, rvz), float(Z[irv]) - 0.12 * SC)
    # Orient parked forward along track (+tg), facing track with right side/left side
    rux, ruz = float(tg[irv, 0]), float(tg[irv, 1])
    rv_n = (-ruz, rux)  # lateral axis
    # Sculpted lower chassis + tapered nose hood + recessed dark cabin greenhouse + roof lightbar + 4 24-seg wheels!
    M.box(rvx, yrv + 0.38 * SC, rvz, rux, ruz, 4.75 * SC, 1.98 * SC, 0.82 * SC, 'white_arch', 'white_arch', rk_front='rescue_suv', rk_back='rescue_suv')
    M.box(rvx - rux * (0.45 * SC), yrv + 1.18 * SC, rvz - ruz * (0.45 * SC), rux, ruz, 2.75 * SC, 1.66 * SC, 0.64 * SC,
          'glass_vip', 'white_arch', rk_front='glass_vip', rk_back='glass_vip')
    # Hood bevel & roof emergency red-blue lightbar
    M.tilted_box(rvx + rux * (1.42 * SC), yrv + 1.16 * SC, rvz + ruz * (1.42 * SC), rv_n[0], rv_n[1], 1.72 * SC, 1.18 * SC, 0.18 * SC,
                 math.radians(-11.0), 'white_arch', rk_top='white_arch')
    M.box(rvx - rux * (0.15 * SC), yrv + 1.82 * SC, rvz - ruz * (0.15 * SC), rv_n[0], rv_n[1], 1.25 * SC, 0.34 * SC, 0.22 * SC, 'red_trim', 'red_trim')
    # 4 true cylindrical 24-seg wheels!
    w_segs = 24 if is_q else 10
    for wx in (-1.42 * SC, 1.42 * SC):
        for wy in (-0.98 * SC, 0.98 * SC):
            wcx = rvx + rux * wx + rv_n[0] * wy
            wcz = rvz + ruz * wx + rv_n[1] * wy
            sgn_w = 1.0 if wy > 0 else -1.0
            M.cylinder((wcx - rv_n[0] * sgn_w * 0.16 * SC, yrv + 0.38 * SC, wcz - rv_n[1] * sgn_w * 0.16 * SC),
                       (wcx + rv_n[0] * sgn_w * 0.14 * SC, yrv + 0.38 * SC, wcz + rv_n[1] * sgn_w * 0.14 * SC),
                       0.38 * SC, 0.38 * SC, w_segs, 'steel_dark', cap0=True, cap1=True)

    # 6. T13 Left Timing/Finish Containers, White Cabin, Paddock Containers & 4 Bare Flagpoles (sec_0425 & sec_0005!)
    # a) idx 9091 (s425): Dark-blue & red-white modular T13 Finish Timing Container Booth
    i_tb = 9091
    _, tbx, tbz = ctx['safe_lat_m'](i_tb, -1, 5.0, 2.2)
    ytb = ctx['ground_y'](tbx, tbz)
    tbfx, tbfz = float(nr[i_tb, 0]), float(nr[i_tb, 1])  # faces track (+nr)!
    tbux, tbuz = tbfz, -tbfx
    M.box(tbx, ytb - 2.5 * SC, tbz, tbux, tbuz, 9.2 * SC, 3.8 * SC, 2.5 * SC + 3.0 * SC,
          't13_timing_box', 'steel_dark', rk_front='t13_timing_box')
    M.box(tbx, ytb + 3.0 * SC, tbz, tbux, tbuz, 9.6 * SC, 4.2 * SC, 0.32 * SC, 'red_trim', 'roof_slate')

    # b) idx 0 (s005): White timing cabin with crimson roof trim & dark square window
    i_wc = 0
    _, wcx, wcz = ctx['safe_lat_m'](i_wc, -1, 4.8, 1.8)
    ywc = ctx['ground_y'](wcx, wcz)
    wcfx, wcfz = float(nr[i_wc, 0]), float(nr[i_wc, 1])
    wcux, wcuz = wcfz, -wcfx
    M.box(wcx, ywc - 2.5 * SC, wcz, wcux, wcuz, 5.2 * SC, 3.4 * SC, 2.5 * SC + 2.75 * SC,
          'white_arch', 'roof_slate', rk_front='marshal_eifel')
    M.box(wcx, ywc + 2.75 * SC, wcz, wcux, wcuz, 5.6 * SC, 3.8 * SC, 0.34 * SC, 'red_trim', 'roof_slate')

    # c) idx 5 (s005): White modular paddock utility containers + row of 4 tall bare vertical 24-seg flagpoles!
    i_pc = 5
    _, pcx, pcz = ctx['safe_lat_m'](i_pc, -1, 8.2, 2.4)
    ypc = ctx['ground_y'](pcx, pcz)
    pcfx, pcfz = float(nr[i_pc, 0]), float(nr[i_pc, 1])
    pcux, pcuz = pcfz, -pcfx
    for off_u in (-4.4 * SC, 4.4 * SC):
        M.box(pcx + pcux * off_u, ypc - 2.5 * SC, pcz + pcuz * off_u, pcux, pcuz, 7.2 * SC, 3.2 * SC, 2.5 * SC + 2.75 * SC,
              'white_arch', 'galv_steel', rk_front='white_arch')
    for fi in range(4):
        f_idx = (3 + fi * 2) % n
        _, fx_, fz_ = ctx['safe_lat_m'](f_idx, -1, 5.6, 0.3)
        yf_ = ctx['ground_y'](fx_, fz_)
        M.cylinder((fx_, yf_ - 1.5 * SC, fz_), (fx_, yf_ + 11.2 * SC, fz_), 0.085 * SC, 0.045 * SC, 24 if is_q else 8, 'galv_steel', cap1=True)

    # d) idx 7 (s005): Round Warning/Signal Disc on tall slender 24-seg pole!
    i_sd = 7
    _, sdx, sdz = ctx['safe_lat_m'](i_sd, -1, 4.8, 0.4)
    ysd = ctx['ground_y'](sdx, sdz)
    M.cylinder((sdx, ysd - 1.8 * SC, sdz), (sdx, ysd + 4.4 * SC, sdz), 0.065 * SC, 0.055 * SC, 24 if is_q else 8, 'galv_steel')
    M.disc_sign(sdx, ysd + 4.4 * SC, sdz, float(nr[i_sd, 0]), float(nr[i_sd, 1]), 0.52 * SC, 0.10 * SC, 24 if is_q else 12, 'signal_disc')


def add_lattice_radio_tower(M, ctx, idx, side_sg, edge_dist_m, height_m, base_w_m, red_white=True, lod='q'):
    """HERO 6, 8, 11: Iconic Eifel Tall Steel-Lattice Radio/Telecom Tower (Quiddelbacher 28m, Metzgesfeld 44m, Hohe Acht 24m)."""
    is_q = (lod == 'q')
    idx = idx % ctx['n']
    _, px, pz = ctx['safe_lat_m'](idx, side_sg, edge_dist_m, base_w_m * 0.6)
    y0 = ctx['ground_y'](px, pz)
    ux, uz = float(ctx['nr'][idx, 0]), float(ctx['nr'][idx, 1])
    vx, vz = -uz, ux

    # Heavy concrete foundation pedestal grounded deep into steep Eifel ridge
    M.box(px, y0 - 5.5 * SC, pz, ux, uz, (base_w_m * 1.45) * SC, (base_w_m * 1.45) * SC, 6.2 * SC, 'conc_dark', 'conc_wall')

    n_tiers = max(4, int(round(height_m / 4.2))) if is_q else 4
    r_bot = (base_w_m * 0.5) * SC
    r_top = max(0.32, base_w_m * 0.16) * SC
    h_u = height_m * SC

    def corner(t_frac, sx, sy):
        r = r_bot * (1.0 - t_frac) + r_top * t_frac
        return (px + ux * (sx * r) + vx * (sy * r), y0 + 0.6 * SC + t_frac * h_u, pz + uz * (sx * r) + vz * (sy * r))

    corners_s = ((-1, -1), (1, -1), (1, 1), (-1, 1))
    # 4 continuous tapered steel corner legs + alternating red-white striped lattice tiers!
    leg_s = 10 if is_q else 6
    for ti in range(n_tiers):
        f0, f1 = ti / float(n_tiers), (ti + 1) / float(n_tiers)
        rk = ('red_trim' if (ti % 2 == 0) else 'white_arch') if red_white else 'galv_steel'
        pts0 = [corner(f0, sx, sy) for sx, sy in corners_s]
        pts1 = [corner(f1, sx, sy) for sx, sy in corners_s]
        for ci in range(4):
            M.cylinder(pts0[ci], pts1[ci], 0.11 * SC, 0.095 * SC, leg_s, rk)
            # Horizontal ring & diagonal X-bracing on each face
            nci = (ci + 1) % 4
            M.cylinder(pts1[ci], pts1[nci], 0.065 * SC, 0.065 * SC, 6, rk)
            if is_q:
                M.cylinder(pts0[ci], pts1[nci], 0.055 * SC, 0.055 * SC, 6, rk)
                if ti % 2 == 0:
                    M.cylinder(pts0[nci], pts1[ci], 0.055 * SC, 0.055 * SC, 6, rk)

    # Top circular antenna platform gallery (24-seg!) + broadcast needle spire
    y_top = y0 + 0.6 * SC + h_u
    M.cylinder((px, y_top - 0.18 * SC, pz), (px, y_top + 0.18 * SC, pz), r_top * 2.1, r_top * 2.1, 24 if is_q else 10, 'galv_steel', cap0=True, cap1=True)
    M.cylinder((px, y_top, pz), (px, y_top + (height_m * 0.18) * SC, pz), 0.14 * SC, 0.04 * SC, 24 if is_q else 8, 'red_trim' if red_white else 'galv_steel', cap1=True)


def add_deck_bridge_parapets(M, ctx, idx0, idx1, left_h_m, right_h_m, deep_skirt_m=7.5, lod='q'):
    """HERO 6 & 9: Track-Deck Road Underpass Bridge Concrete Parapets (Quiddelbacher Hoehe & Breidscheid)."""
    C, Z, nr, n, halb = ctx['C'], ctx['Z'], ctx['nr'], ctx['n'], ctx['halb']
    step = 2 if lod == 'q' else 4
    idxs = list(range(idx0, idx1 + 1, step))
    if idxs[-1] != idx1:
        idxs.append(idx1)

    for side_sg, h_m, rk_w in ((-1, left_h_m, 'conc_wall'), (+1, right_h_m, 'conc_wall')):
        if h_m <= 0.0:
            continue
        pts = []
        for ii in idxs:
            lat = halb + 2.55 * SC
            px = float(C[ii % n, 0] + nr[ii % n, 0] * side_sg * lat)
            pz = float(C[ii % n, 1] + nr[ii % n, 1] * side_sg * lat)
            py = float(Z[ii % n])
            pts.append((px, py, pz, float(nr[ii % n, 0] * side_sg), float(nr[ii % n, 1] * side_sg)))
        wh, wt, wf = h_m * SC, 0.58 * SC, deep_skirt_m * SC
        for k in range(len(pts) - 1):
            ax, ay, az, nax, naz = pts[k]
            bx, by, bz, nbx, nbz = pts[k + 1]
            # Inner face facing track (-side_sg * nr)
            M.quad((ax, ay - wf, az), (bx, by - wf, bz), (bx, by + wh, bz), (ax, ay + wh, az), (-nax, 0, -naz), rk_w)
            ax2, az2 = ax + nax * wt, az + naz * wt
            bx2, bz2 = bx + nbx * wt, bz + nbz * wt
            M.quad((bx2, by - wf, bz2), (ax2, ay - wf, az2), (ax2, ay + wh, az2), (bx2, by + wh, bz2), (nax, 0, naz), 'conc_dark')
            M.quad((ax, ay + wh, az), (bx, by + wh, bz), (bx2, by + wh, bz2), (ax2, ay + wh, az2), (0, 1, 0), 'conc_wall')


def add_breidscheid_valley_village(M, ctx, lod='q'):
    """HERO 9: Picturesque Deep-Valley Breidscheid Eifel Village strictly LOW below bridge deck (sec_0170)."""
    is_q = (lod == 'q')
    C, Z, nr = ctx['C'], ctx['Z'], ctx['nr']
    # 9 charming pitched-slate-roof German Eifel houses tucked -11..-15m BELOW bridge deck on LEFT (-1)!
    houses = [
        (3368, 34.0, 11.5, 8.5, 6.2, 2.8, 'roof_slate'),
        (3382, 46.0, 13.0, 9.0, 6.6, 3.0, 'red_trim'),
        (3396, 30.0, 10.5, 8.0, 5.8, 2.6, 'roof_slate'),
        (3412, 42.0, 14.0, 9.5, 6.8, 3.1, 'roof_slate'),
        (3428, 29.0, 11.0, 8.2, 5.6, 2.6, 'red_trim'),
        (3442, 38.0, 13.5, 9.2, 6.4, 2.9, 'roof_slate'),
        (3455, 28.0, 10.0, 7.8, 5.4, 2.5, 'roof_slate'),
        (3468, 44.0, 12.5, 8.8, 6.2, 2.8, 'red_trim'),
        (3478, 33.0, 11.0, 8.0, 5.6, 2.6, 'roof_slate'),
    ]
    for hi, (idx, lat_m, lw, dw, hw, rh, rk_r) in enumerate(houses):
        if not is_q and hi % 2 == 1:
            continue
        px = float(C[idx, 0] - nr[idx, 0] * lat_m * SC)
        pz = float(C[idx, 1] - nr[idx, 1] * lat_m * SC)
        y_ground = ctx['ground_y'](px, pz)
        # Strictly enforce valley elevation below Breidscheid road/bridge deck!
        y_deck_cap = float(Z[idx]) - (hw + rh + 2.2) * SC
        y_base = min(y_ground, y_deck_cap)
        ang = (hi * 0.42) + 0.15
        ux, uz = math.cos(ang), math.sin(ang)
        M.box(px, y_base - 4.5 * SC, pz, ux, uz, lw * SC, dw * SC, (4.5 + hw) * SC, 'village_eifel', False)
        M.gable_roof(px, y_base + hw * SC, pz, ux, uz, lw * SC, dw * SC, rh * SC, 0.55 * SC, 0.65 * SC, rk_r, 'village_eifel')
        if is_q:
            # Small Eifel brick/stone chimney
            M.box(px + ux * (lw * 0.25 * SC), y_base + (hw + rh * 0.5) * SC, pz + uz * (lw * 0.25 * SC),
                  ux, uz, 0.9 * SC, 0.9 * SC, (rh * 0.85) * SC, 'conc_dark', 'conc_dark')

    # Breidscheid Access Control Booth (idx 3488, side=+1)
    ib = 3488
    _, bx, bz = ctx['safe_lat_m'](ib, +1, 8.5, 2.5)
    yb = ctx['ground_y'](bx, bz)
    bfx, bfz = float(-nr[ib, 0]), float(-nr[ib, 1])
    bux, buz = bfz, -bfx
    M.box(bx, yb - 3.0 * SC, bz, bux, buz, 5.2 * SC, 3.6 * SC, 3.0 * SC + 2.9 * SC, 'white_arch', False, rk_front='marshal_eifel')
    M.gable_roof(bx, yb + 2.9 * SC, bz, bux, buz, 5.2 * SC, 3.6 * SC, 1.35 * SC, 0.45 * SC, 0.5 * SC, 'red_trim', 'white_arch')


def add_karussell_banner_and_terrace(M, ctx, lod='q'):
    """HERO 10: Caracciola-Karussell Curved White Double Banner Wall & Raised Spectator Terrace (sec_0248 1:1!)."""
    is_q = (lod == 'q')
    C, nr, halb = ctx['C'], ctx['nr'], ctx['halb']

    # Curved white motorsport banner wall on outer crest (+1 right side, idx 5216..5246!)
    idxs = list(range(5216, 5247, 2 if is_q else 4))
    bpts = []
    for ii in idxs:
        lat_u = halb + 4.9 * SC  # cleanly behind 4-tier Armco!
        px = float(C[ii, 0] + nr[ii, 0] * lat_u)
        pz = float(C[ii, 1] + nr[ii, 1] * lat_u)
        py = ctx['ground_y'](px, pz)
        bpts.append((px, py, pz, float(nr[ii, 0]), float(nr[ii, 1])))

    y_bot_off, bh = 1.05 * SC, 2.65 * SC
    n_seg = len(bpts) - 1
    for k in range(n_seg):
        ax, ay, az, nax, naz = bpts[k]
        bx, by, bz, nbx, nbz = bpts[k + 1]
        # Left-to-right reading order facing track (-nr): higher k = viewer's LEFT (smaller u), lower k = viewer's RIGHT (larger u)!
        u0, u1 = (n_seg - 1 - k) / float(n_seg), (n_seg - k) / float(n_seg)
        # Front face facing track (-nr), crisp white 'OMEGASIM EIFEL / NORDLOOP MOTORSPORT'
        M.quad((bx, by + y_bot_off, bz), (ax, ay + y_bot_off, az), (ax, ay + y_bot_off + bh, az), (bx, by + y_bot_off + bh, bz),
               (-nax, 0, -naz), 'wall_karussell', (u0, 0.0, u1, 1.0))
        # Structural steel back panel + support I-posts + angled back struts
        ax2, az2 = ax + nax * 0.22 * SC, az + naz * 0.22 * SC
        bx2, bz2 = bx + nbx * 0.22 * SC, bz + nbz * 0.22 * SC
        M.quad((ax2, ay + y_bot_off, az2), (bx2, by + y_bot_off, bz2), (bx2, by + y_bot_off + bh, bz2), (ax2, ay + y_bot_off + bh, az2),
               (nax, 0, naz), 'galv_steel')
        M.quad((bx, by + y_bot_off + bh, bz), (ax, ay + y_bot_off + bh, az), (ax2, ay + y_bot_off + bh, az2), (bx2, by + y_bot_off + bh, bz2),
               (0, 1, 0), 'white_arch')
        if is_q and k % 2 == 0:
            M.cylinder((ax2, ay - 2.0 * SC, az2), (ax2, ay + y_bot_off + bh, az2), 0.09 * SC, 0.09 * SC, 8, 'galv_steel')
            M.cylinder((ax2 + nax * 1.4 * SC, ay - 1.5 * SC, az2 + naz * 1.4 * SC),
                       (ax2, ay + y_bot_off + bh * 0.8, az2), 0.07 * SC, 0.07 * SC, 6, 'galv_steel')

    # Adjacent Raised Spectator Viewing Terrace & Marshal Cage (idx 5211, side=+1)
    it = 5211
    _, tx_, tz_ = ctx['safe_lat_m'](it, +1, 6.2, 2.2)
    yt = ctx['ground_y'](tx_, tz_)
    fx, fz = float(-nr[it, 0]), float(-nr[it, 1])
    ux, uz = fz, -fx
    M.box(tx_, yt - 3.5 * SC, tz_, ux, uz, 8.5 * SC, 4.4 * SC, 3.5 * SC + 2.1 * SC, 'conc_dark', 'conc_wall')
    M.box(tx_ + fx * (2.0 * SC), yt + 2.1 * SC, tz_ + fz * (2.0 * SC), ux, uz, 8.5 * SC, 0.22 * SC, 1.15 * SC, 'galv_steel', 'galv_steel', rk_front='hohenrain_mesh')
    M.box(tx_ - fx * (0.4 * SC), yt + 2.1 * SC, tz_ - fz * (0.4 * SC), ux, uz, 3.2 * SC, 2.4 * SC, 2.35 * SC, 'marshal_eifel', 'roof_slate', rk_front='marshal_eifel')


def add_hohe_acht_station(M, ctx, lod='q'):
    """HERO 11: Hohe Acht Marshal Station, 24m Red-White Radio Mast & Orange-White Impact Barrier (sec_0271 1:1!)."""
    is_q = (lod == 'q')
    nr = ctx['nr']

    # 1. Hohe Acht Marshal & Rescue Station (idx 5778, side=-1)
    ih = 5778
    _, hx, hz = ctx['safe_lat_m'](ih, -1, 6.8, 2.5)
    yh = ctx['ground_y'](hx, hz)
    fx, fz = float(nr[ih, 0]), float(nr[ih, 1])
    ux, uz = fz, -fx
    M.box(hx, yh - 3.5 * SC, hz, ux, uz, 7.6 * SC, 4.4 * SC, 3.5 * SC + 0.6 * SC, 'conc_dark', 'conc_wall')
    M.box(hx - ux * (1.2 * SC), yh + 0.6 * SC, hz - uz * (1.2 * SC), ux, uz, 4.2 * SC, 3.2 * SC, 2.6 * SC,
          'marshal_timber', False, rk_front='marshal_timber')
    M.tilted_box(hx - ux * (1.2 * SC) + fx * (0.25 * SC), yh + 3.45 * SC, hz - uz * (1.2 * SC) + fz * (0.25 * SC),
                 ux, uz, 4.9 * SC, 4.1 * SC, 0.30 * SC, math.radians(8.0), 'roof_slate', rk_top='roof_slate', rk_bot='steel_dark')
    # Adjacent white sanitary/utility cabin
    M.box(hx + ux * (2.4 * SC), yh + 0.6 * SC, hz + uz * (2.4 * SC), ux, uz, 2.2 * SC, 2.2 * SC, 2.35 * SC, 'white_arch', 'steel_dark')

    # 2. Iconic Orange-White Striped Impact Barrier / Crash Cushion right at left Armco gate (idx 5785, sec_0271!)
    ib = 5785
    _, bx, bz = ctx['safe_lat_m'](ib, -1, 2.6, 0.6)
    yb = ctx['ground_y'](bx, bz)
    M.box(bx, yb - 1.0 * SC, bz, float(ctx['tg'][ib, 0]), float(ctx['tg'][ib, 1]), 3.8 * SC, 0.95 * SC, 1.0 * SC + 1.15 * SC,
          'orange_stripe', 'steel_dark', rk_front='orange_stripe', rk_back='orange_stripe')

    # 3. Iconic 24m Red-White Striped Radio Mast LEFT (idx 5798, sec_0271!)
    add_lattice_radio_tower(M, ctx, 5798, -1, 14.0, 24.0, 2.1, red_white=True, lod=lod)


def add_bruennchen_plateau(M, ctx, lod='q'):
    """HERO 12: Bruennchen Open Spectator Plateau, Track-Facing Terrace, Cabins & Camper Vans (sec_0299 1:1!)."""
    is_q = (lod == 'q')
    nr = ctx['nr']

    # 1. Track-Facing Open Spectator Viewing Terrace (idx 6245, side=-1, NO roof!)
    it = 6245
    _, cx, cz = ctx['safe_lat_m'](it, -1, 18.0, 4.5)
    fx, fz = float(nr[it, 0]), float(nr[it, 1])  # faces track (+nr)!
    ux, uz = fz, -fx
    yc = ctx['ground_y'](cx, cz)
    L_u, D_u = 28.0 * SC, 8.5 * SC
    M.box(cx, yc - 4.0 * SC, cz, ux, uz, L_u, D_u, 4.8 * SC, 'conc_dark', 'conc_wall')
    n_t = 4 if is_q else 2
    for k in range(n_t):
        sv = (3.2 - k * 2.0) * SC
        M.box(cx + fx * sv, yc + 0.8 * SC, cz + fz * sv, ux, uz, L_u - 1.0 * SC, 1.9 * SC, (0.7 + k * 0.75) * SC,
              'conc_wall', 'seat_slate' if k % 2 == 0 else 'conc_wall')

    # 2. Iconic Blue-Grey Service Cabin + White Utility Container (idx 6232, side=-1 — exact sec_0299 pair!)
    ic = 6232
    _, cbx, cbz = ctx['safe_lat_m'](ic, -1, 17.5, 3.0)
    ycb = ctx['ground_y'](cbx, cbz)
    cfx, cfz = float(nr[ic, 0]), float(nr[ic, 1])
    cux, cuz = cfz, -cfx
    M.box(cbx, ycb - 3.0 * SC, cbz, cux, cuz, 6.2 * SC, 4.2 * SC, 3.0 * SC + 3.1 * SC, 't13_timing_box', 'roof_slate', rk_front='t13_timing_box')
    M.box(cbx + cux * (6.2 * SC), ycb - 3.0 * SC, cbz + cuz * (6.2 * SC), cux, cuz, 4.8 * SC, 3.0 * SC, 3.0 * SC + 2.6 * SC, 'white_arch', 'galv_steel')

    # 3. 4 European Camper Vans / Motorhomes parked along the Bruennchen spectator plateau!
    campers = [(6238, 26.0, 0.2), (6248, 29.0, -0.35), (6256, 25.0, 0.15), (6265, 28.0, 0.45)]
    w_segs = 24 if is_q else 8
    for ci, (idx_c, lat_c, yaw_off) in enumerate(campers):
        if not is_q and ci % 2 == 1:
            continue
        _, vx_, vz_ = ctx['safe_lat_m'](idx_c, -1, lat_c, 3.2)
        yv = ctx['ground_y'](vx_, vz_)
        ang = math.atan2(float(ctx['tg'][idx_c, 1]), float(ctx['tg'][idx_c, 0])) + yaw_off
        cux, cuz = math.cos(ang), math.sin(ang)
        cn = (-cuz, cux)
        # Main camper body + cab nose + overcab sleeping alcove + 4 cylindrical wheels
        M.box(vx_ - cux * (0.65 * SC), yv + 0.42 * SC, vz_ - cuz * (0.65 * SC), cux, cuz, 5.2 * SC, 2.28 * SC, 2.45 * SC,
              'white_arch', 'white_arch', rk_front='camper_van', rk_back='camper_van')
        M.box(vx_ + cux * (2.45 * SC), yv + 0.42 * SC, vz_ + cuz * (2.45 * SC), cux, cuz, 1.35 * SC, 2.05 * SC, 1.55 * SC,
              'white_arch', 'white_arch', rk_front='glass_vip', rk_back='glass_vip')
        M.box(vx_ + cux * (2.25 * SC), yv + 1.95 * SC, vz_ + cuz * (2.25 * SC), cux, cuz, 1.45 * SC, 2.24 * SC, 0.88 * SC,
              'white_arch', 'white_arch')
        if is_q:
            for wx in (-1.9 * SC, 1.85 * SC):
                for wy in (-1.08 * SC, 1.08 * SC):
                    wcx, wcz = vx_ + cux * wx + cn[0] * wy, vz_ + cuz * wx + cn[1] * wy
                    sg = 1.0 if wy > 0 else -1.0
                    M.cylinder((wcx - cn[0] * sg * 0.14 * SC, yv + 0.40 * SC, wcz - cn[1] * sg * 0.14 * SC),
                               (wcx + cn[0] * sg * 0.14 * SC, yv + 0.40 * SC, wcz + cn[1] * sg * 0.14 * SC),
                               0.40 * SC, 0.40 * SC, w_segs, 'steel_dark', cap0=True, cap1=True)


def add_pflanzgarten_and_schwalbenschwanz_heroes(M, ctx, lod='q'):
    """HERO 13: Pflanzgarten 1 White Wall (s325), Pflanzgarten 2 Concrete Marshal Bldg (s341) & Schwalbenschwanz White Tower (s352)."""
    is_q = (lod == 'q')
    nr = ctx['nr']

    # 1. Pflanzgarten 1 Iconic ~4.5m Smooth White Structural Wall RIGHT (idx 6651, sec_0325!)
    i1 = 6651
    _, wx, wz = ctx['safe_lat_m'](i1, +1, 3.6, 0.5)
    yw = ctx['ground_y'](wx, wz)
    fx, fz = float(-nr[i1, 0]), float(-nr[i1, 1])
    ux, uz = fz, -fx
    M.box(wx, yw - 2.5 * SC, wz, ux, uz, 17.5 * SC, 0.52 * SC, 2.5 * SC + 4.55 * SC, 'white_arch', 'conc_wall', rk_front='white_arch')
    M.box(wx, yw + 4.55 * SC, wz, ux, uz, 17.8 * SC, 0.72 * SC, 0.24 * SC, 'conc_wall', 'conc_dark')
    if is_q:
        for bu in (-6.5 * SC, 0.0, 6.5 * SC):
            M.box(wx + ux * bu - fx * (0.75 * SC), yw - 2.5 * SC, wz + uz * bu - fz * (0.75 * SC),
                  ux, uz, 0.65 * SC, 1.2 * SC, 2.5 * SC + 4.1 * SC, 'conc_dark', 'conc_wall')

    # 2. Pflanzgarten 2 Concrete Overhanging-Roof Marshal Building RIGHT (idx 6980, sec_0341!)
    i2 = 6980
    _, px, pz = ctx['safe_lat_m'](i2, +1, 5.8, 3.35)
    yp = ctx['ground_y'](px, pz)
    fx2, fz2 = float(-nr[i2, 0]), float(-nr[i2, 1])
    ux2, uz2 = fz2, -fx2
    M.box(px, yp - 3.5 * SC, pz, ux2, uz2, 5.8 * SC, 3.8 * SC, 3.5 * SC + 3.1 * SC, 'conc_wall', 'conc_dark', rk_front='marshal_eifel')
    M.tilted_box(px + fx2 * (0.55 * SC), yp + 3.35 * SC, pz + fz2 * (0.55 * SC), ux2, uz2, 7.2 * SC, 5.2 * SC, 0.34 * SC,
                 math.radians(9.0), 'conc_dark', rk_top='roof_slate', rk_bot='steel_dark')
    M.cylinder((px + ux2 * (2.6 * SC), yp + 3.2 * SC, pz + uz2 * (2.6 * SC)),
               (px + ux2 * (2.6 * SC), yp + 8.5 * SC, pz + uz2 * (2.6 * SC)), 0.065 * SC, 0.04 * SC, 24 if is_q else 8, 'galv_steel', cap1=True)

    # 3. Schwalbenschwanz Iconic Elevated White Observation Tower LEFT (idx 7241, sec_0352!)
    i3 = 7241
    _, sx, sz = ctx['safe_lat_m'](i3, -1, 11.5, 2.2)
    ys = ctx['ground_y'](sx, sz)
    fx3, fz3 = float(nr[i3, 0]), float(nr[i3, 1])
    ux3, uz3 = fz3, -fx3
    # Concrete base plinth + 4 tall 24-seg white columns + elevated white gallery + overhanging roof!
    M.box(sx, ys - 4.0 * SC, sz, ux3, uz3, 4.4 * SC, 4.0 * SC, 4.5 * SC, 'conc_dark', 'conc_wall')
    for su in (-1.65 * SC, 1.65 * SC):
        for sv in (-1.45 * SC, 1.45 * SC):
            cx_ = sx + ux3 * su + fx3 * sv
            cz_ = sz + uz3 * su + fz3 * sv
            M.cylinder((cx_, ys + 0.4 * SC, cz_), (cx_, ys + 7.2 * SC, cz_), 0.16 * SC, 0.14 * SC, 24 if is_q else 8, 'white_arch')
    # Elevated viewing deck slab + white waist parapet + glazed corner strip + cantilevered pitched dark roof
    M.box(sx, ys + 4.3 * SC, sz, ux3, uz3, 4.3 * SC, 3.9 * SC, 0.35 * SC, 'white_arch', 'conc_wall', rk_bot='steel_dark')
    M.box(sx, ys + 4.65 * SC, sz, ux3, uz3, 4.1 * SC, 3.7 * SC, 1.15 * SC, 'white_arch', 'white_arch', rk_front='white_arch')
    M.box(sx, ys + 5.80 * SC, sz, ux3, uz3, 3.8 * SC, 3.4 * SC, 1.30 * SC, 'glass_vip', 'roof_slate', rk_front='glass_vip')
    M.tilted_box(sx + fx3 * (0.3 * SC), ys + 7.30 * SC, sz + fz3 * (0.3 * SC), ux3, uz3, 5.4 * SC, 5.0 * SC, 0.32 * SC,
                 math.radians(7.0), 'white_arch', rk_top='roof_slate', rk_bot='white_arch')


# =============================================================================
# 5. FILM-REFERENCE TRACKSIDE PROP BUILDERS (HUTS, DIGIFLAGS, SIGNS, KM, TOWERS)
# =============================================================================
def add_eifel_marshal_hut(M, ctx, idx, side_sg, edge_dist_m, timber=False, with_cage=False, lod='q'):
    """Grounded multi-layer Eifel Marshal Hut with concrete slope skirt, pitched slate roof & flagpole."""
    is_q = (lod == 'q')
    idx = idx % ctx['n']
    _, px, pz = ctx['safe_lat_m'](idx, side_sg, edge_dist_m, 2.35)
    fx, fz = float(-side_sg * ctx['nr'][idx, 0]), float(-side_sg * ctx['nr'][idx, 1])
    ux, uz = fz, -fx
    y0 = ctx['ground_y'](px, pz)
    rk_w = 'marshal_timber' if timber else 'marshal_eifel'

    M.box(px, y0 - 3.6 * SC, pz, ux, uz, 3.5 * SC, 2.7 * SC, 4.15 * SC, 'conc_dark', 'conc_wall')
    M.box(px, y0 + 0.55 * SC, pz, ux, uz, 3.3 * SC, 2.5 * SC, 2.45 * SC, rk_w, 'roof_slate', rk_front=rk_w)
    M.tilted_box(px + fx * (0.28 * SC), y0 + 3.22 * SC, pz + fz * (0.28 * SC), ux, uz, 4.2 * SC, 3.6 * SC, 0.28 * SC,
                 math.radians(8.5), 'roof_slate', rk_top='roof_slate', rk_bot='steel_dark')
    if is_q:
        M.cylinder((px + ux * 1.55 * SC, y0 + 3.0 * SC, pz + uz * 1.55 * SC),
                   (px + ux * 1.55 * SC, y0 + 7.2 * SC, pz + uz * 1.55 * SC), 0.055 * SC, 0.038 * SC, 12, 'galv_steel')
        if with_cage:
            for su in (-1.9 * SC, 1.9 * SC):
                cx_ = px + ux * su + fx * (1.8 * SC)
                cz_ = pz + uz * su + fz * (1.8 * SC)
                M.cylinder((cx_, y0 - 1.5 * SC, cz_), (cx_, y0 + 3.6 * SC, cz_), 0.05 * SC, 0.05 * SC, 8, 'galv_steel')
            M.box(px + fx * (1.8 * SC), y0 + 0.7 * SC, pz + fz * (1.8 * SC), ux, uz, 3.8 * SC, 0.08 * SC, 2.6 * SC,
                  'galv_steel', 'galv_steel', rk_front='hohenrain_mesh', rk_back='hohenrain_mesh')


def add_fia_digiflag(M, ctx, idx, side_sg, edge_dist_m, lod='q'):
    """FIA Digital LED Flag Panel: black aluminum housing + glowing LED matrix + top solar panel + 24-seg pole!"""
    is_q = (lod == 'q')
    idx = idx % ctx['n']
    _, px, pz = ctx['safe_lat_m'](idx, side_sg, edge_dist_m, 0.5)
    ux, uz = float(ctx['nr'][idx, 0]), float(ctx['nr'][idx, 1])  # +v = -tg (faces oncoming driver!)
    tx, tz = float(ctx['tg'][idx, 0]), float(ctx['tg'][idx, 1])
    y0 = ctx['ground_y'](px, pz)
    post_h = 3.15 * SC

    # 24-seg galvanized steel mounting pole grounded -2.2m deep
    M.cylinder((px + tx * 0.14 * SC, y0 - 2.2 * SC, pz + tz * 0.14 * SC),
               (px + tx * 0.14 * SC, y0 + post_h + 0.95 * SC, pz + tz * 0.14 * SC),
               0.075 * SC, 0.065 * SC, 24 if is_q else 8, 'galv_steel', cap1=True)
    # Beveled matte-black FIA LED housing (exact 1:1 square face!)
    M.box(px, y0 + post_h - 0.65 * SC, pz, ux, uz, 0.92 * SC, 0.24 * SC, 0.92 * SC,
          'steel_dark', 'steel_dark', rk_front='digiflag_amber', rk_back='steel_dark')
    # Angled photovoltaic solar panel mounted above LED panel
    if is_q:
        M.tilted_box(px + tx * 0.08 * SC, y0 + post_h + 1.05 * SC, pz + tz * 0.08 * SC, ux, uz,
                     0.98 * SC, 0.72 * SC, 0.07 * SC, math.radians(-26.0), 'galv_steel', rk_top='solar_cell', rk_bot='steel_dark')


def add_grounded_sign(M, ctx, idx, side_sg, edge_dist_m, w_m, h_m, bot_m, rk_front, twin_post=True, lod='q'):
    """Crisp beveled aluminum-framed trackside sign grounded -2.2m deep on galvanized post(s)."""
    is_q = (lod == 'q')
    idx = idx % ctx['n']
    # Sign spans w_m perpendicular to track (along nr), so inner corner is w_m*0.5 closer to track!
    _, px, pz = ctx['safe_lat_m'](idx, side_sg, edge_dist_m, w_m * 0.5 + 0.25)
    ux, uz = float(ctx['nr'][idx, 0]), float(ctx['nr'][idx, 1])  # +v = -tg (faces oncoming driver!)
    tx, tz = float(ctx['tg'][idx, 0]), float(ctx['tg'][idx, 1])
    y0 = ctx['ground_y'](px, pz)
    z0 = y0 + bot_m * SC
    w_u, h_u = w_m * SC, h_m * SC
    offs = (-w_u * 0.34, w_u * 0.34) if twin_post else (0.0,)
    segs = 12 if is_q else 6
    for off in offs:
        sx, sz = px + ux * off + tx * (0.10 * SC), pz + uz * off + tz * (0.10 * SC)
        M.cylinder((sx, y0 - 2.2 * SC, sz), (sx, z0 + h_u * 0.90, sz), 0.055 * SC, 0.050 * SC, segs, 'galv_steel')
    M.box(px, z0, pz, ux, uz, w_u, 0.09 * SC, h_u, 'galv_steel', 'galv_steel', rk_front=rk_front, rk_back='galv_steel')


def add_camera_mast(M, ctx, idx, side_sg, edge_dist_m, height_m=10.5, a_frame=False, lod='q'):
    """Grounded 24-seg galvanized steel Camera / PA / Floodlight Mast with twin head fixture."""
    is_q = (lod == 'q')
    idx = idx % ctx['n']
    _, px, pz = ctx['safe_lat_m'](idx, side_sg, edge_dist_m, 0.6)
    y0 = ctx['ground_y'](px, pz)
    ux, uz = float(ctx['nr'][idx, 0]), float(ctx['nr'][idx, 1])
    tx, tz = float(ctx['tg'][idx, 0]), float(ctx['tg'][idx, 1])
    h_u = height_m * SC

    if a_frame:
        # Distinctive Klostertal/Hohe Acht silver steel A-frame tripod support (idx 5548!)
        for su in (-1.1 * SC, 1.1 * SC):
            M.cylinder((px + tx * su, y0 - 2.0 * SC, pz + tz * su), (px, y0 + h_u, pz), 0.10 * SC, 0.08 * SC, 16 if is_q else 6, 'galv_steel')
        M.cylinder((px + ux * (side_sg * 1.4 * SC), y0 - 2.0 * SC, pz + uz * (side_sg * 1.4 * SC)),
                   (px, y0 + h_u, pz), 0.10 * SC, 0.08 * SC, 16 if is_q else 6, 'galv_steel')
    else:
        M.cylinder((px, y0 - 2.2 * SC, pz), (px, y0 + h_u, pz), 0.13 * SC, 0.075 * SC, 24 if is_q else 8, 'galv_steel', cap1=True)

    # Twin camera / PA speaker cross-arm head at mast top
    M.box(px, y0 + h_u - 0.25 * SC, pz, ux, uz, 1.35 * SC, 0.26 * SC, 0.26 * SC, 'galv_steel', 'galv_steel')
    if is_q:
        for so in (-0.52 * SC, 0.52 * SC):
            M.box(px + ux * so, y0 + h_u - 0.55 * SC, pz + uz * so, ux, uz, 0.34 * SC, 0.44 * SC, 0.34 * SC, 'steel_dark', 'white_arch')


def add_orange_gate_post(M, ctx, idx, side_sg, edge_dist_m, lod='q'):
    """High-visibility orange-white vertical Armco marshal access gate marker post."""
    idx = idx % ctx['n']
    _, px, pz = ctx['safe_lat_m'](idx, side_sg, edge_dist_m, 0.25)
    y0 = ctx['ground_y'](px, pz)
    ux, uz = float(ctx['nr'][idx, 0]), float(ctx['nr'][idx, 1])
    M.box(px, y0 - 1.2 * SC, pz, ux, uz, 0.28 * SC, 0.28 * SC, 2.75 * SC, 'orange_stripe', 'steel_dark', rk_front='orange_stripe')


# =============================================================================
# 6. AUDIT-DRIVEN SECTOR SIGN MAPPER (ALL 26 FAMOUS EIFEL SECTORS + ALL 133 AUDITED PROPS)
# =============================================================================
def pick_sector_sign_key(idx, label, note):
    """Maps any audited sector_sign to its exact crisp geographic Eifel sector tile (100% brand-free!)."""
    s = f'{label} {note}'.lower()
    mapping = [
        ('sabine', 'sec_sabine'),
        ('hatzen', 'sec_hatzen'),
        ('hocheich', 'sec_hocheich'),
        ('flugplatz', 'sec_flugpl'),
        ('schweden', 'sec_schweden'),
        ('aremberg', 'sec_aremberg'),
        ('fuchsr', 'sec_fuchs'),
        ('adenauer', 'sec_adenauer'),
        ('metzges', 'sec_metzges'),
        ('kallenhard', 'sec_kallen'),
        ('wehrseif', 'sec_wehrseif'),
        ('breidscheid', 'sec_breid'),
        ('ex-m', 'sec_exmuehle'),
        ('bergwerk', 'sec_bergwerk'),
        ('kesselchen', 'sec_kessel'),
        ('mutkurve', 'sec_mutkurve'),
        ('klostertal', 'sec_kloster'),
        ('steilstrecke', 'sec_kloster'),
        ('karussell', 'sec_karuss'),
        ('hohe acht', 'sec_hoheacht'),
        ('hedwig', 'sec_hedwig'),
        ('wipper', 'sec_wipper'),
        ('eschbach', 'sec_eschbach'),
        ('brünnchen', 'sec_bruenn'),
        ('bruennchen', 'sec_bruenn'),
        ('pflanzgarten', 'sec_pflanz'),
        ('schwalbenschwanz', 'sec_schwalb'),
        ('galgenkopf', 'sec_galgen'),
        ('döttinger', 'sec_doett'),
        ('doettinger', 'sec_doett'),
        ('tiergarten', 'sec_tierg'),
    ]
    for kw, rk in mapping:
        if kw in s:
            return rk
    # Geographic index fallback along the 20.7 km lap
    idx_bands = [
        (160, 'sec_sabine'), (690, 'sec_hatzen'), (890, 'sec_hocheich'), (1200, 'sec_flugpl'),
        (1560, 'sec_schweden'), (1740, 'sec_aremberg'), (2100, 'sec_fuchs'), (2520, 'sec_adenauer'),
        (2730, 'sec_metzges'), (2900, 'sec_kallen'), (3320, 'sec_wehrseif'), (3500, 'sec_breid'),
        (3720, 'sec_exmuehle'), (3950, 'sec_bergwerk'), (4840, 'sec_kessel'), (4960, 'sec_mutkurve'),
        (5160, 'sec_kloster'), (5350, 'sec_karuss'), (5840, 'sec_hoheacht'), (5990, 'sec_hedwig'),
        (6120, 'sec_wipper'), (6200, 'sec_eschbach'), (6460, 'sec_bruenn'), (7180, 'sec_pflanz'),
        (7450, 'sec_schwalb'), (7800, 'sec_galgen'), (8690, 'sec_doett'), (9999, 'sec_tierg'),
    ]
    for hi, rk in idx_bands:
        if idx <= hi:
            return rk
    return 'sec_tierg'


# Guaranteed placements for any of the 26 famous geographic Eifel sectors not directly named in audit sector_sign
FAMOUS_SECTOR_GUARANTEES = [
    ('sec_hatzen',   400, +1, 4.5),
    ('sec_hocheich', 766, -1, 4.5),
    ('sec_flugpl',  1150, +1, 3.8),
    ('sec_schweden',1433, -1, 4.0),
    ('sec_aremberg',1620, +1, 4.5),
    ('sec_fuchs',   1865, +1, 3.8),
    ('sec_adenauer',2215, -1, 5.2),
    ('sec_metzges', 2600, +1, 4.5),
    ('sec_kallen',  2739, -1, 4.5),
    ('sec_wehrseif',3079, +1, 6.5),
    ('sec_breid',   3409, +1, 6.5),
    ('sec_exmuehle',3544, +1, 5.0),
    ('sec_bergwerk',3778, +1, 5.2),
    ('sec_kessel',  4061, +1, 5.5),
    ('sec_kloster', 5008, -1, 5.0),
    ('sec_karuss',  5195, +1, 4.5),
    ('sec_hoheacht',5628, -1, 3.8),
    ('sec_hedwig',  5900, +1, 4.5),
    ('sec_wipper',  6030, +1, 4.5),
    ('sec_eschbach',6146, +1, 4.5),
    ('sec_bruenn',  6265, +1, 4.2),
    ('sec_pflanz',  6918, -1, 5.2),
    ('sec_schwalb', 7218, +1, 4.2),
    ('sec_galgen',  7510, +1, 4.5),
    ('sec_doett',   7870, +1, 5.2),
    ('sec_tierg',   8745, +1, 4.8),
]


# =============================================================================
# 7. BACKUP-SAFE SURGICAL STRIPPING & FULL v2.1.58 SCENE EXPORT
# =============================================================================
def ensure_pristine_backup():
    """Guarantees idempotent reads from pristine v2.1.57 baseline szene.{bin,json}."""
    sj_live = os.path.join(NDIR, 'szene.json')
    sb_live = os.path.join(NDIR, 'szene.bin')
    os.makedirs(BRAIN_REF_DIR, exist_ok=True)
    sj_bak = os.path.join(BRAIN_REF_DIR, 'szene_backup_v2157.json')
    sb_bak = os.path.join(BRAIN_REF_DIR, 'szene_backup_v2157.bin')
    if not (os.path.isfile(sb_bak) and os.path.isfile(sj_bak)):
        # Sanity check: ensure we aren't backing up an already-v2158 scene
        meta_chk = json.load(open(sj_live, encoding='utf-8'))
        if any(t.get('name', '').startswith('v2158_') for t in meta_chk.get('teile', [])):
            raise RuntimeError(f'Live szene.json already has v2158 parts but backup {sb_bak} is missing!')
        shutil.copy2(sb_live, sb_bak)
        shutil.copy2(sj_live, sj_bak)
        print(f'  Created pristine v2.1.57 backup -> {sb_bak} ({os.path.getsize(sb_bak)/1024:.1f} KB)')
    else:
        print(f'  Reading pristine v2.1.57 backup <- {sb_bak} ({os.path.getsize(sb_bak)/1024:.1f} KB)')
    return sj_bak, sb_bak


def strip_and_build_szene(nj, ctx, audit_lps):
    sj_bak, sb_bak = ensure_pristine_backup()
    sj_out = os.path.join(NDIR, 'szene.json')
    sb_out = os.path.join(NDIR, 'szene.bin')

    meta = json.load(open(sj_bak, encoding='utf-8'))
    raw = open(sb_bak, 'rb').read()
    nv, ni = int(meta['ecken']), int(meta['indizes'])
    V_old = np.frombuffer(raw, dtype='<f4', count=nv * 8).reshape(nv, 8)
    I_old = np.frombuffer(raw, dtype='<u2', offset=nv * 32, count=ni).astype(np.int64)

    C, Z, nr, n = ctx['C'], ctx['Z'], ctx['nr'], ctx['n']
    C2 = C[::2]

    # Remap textures: drop old v2145/v2158 atlas entries and append fresh nordschleife_v2158_aaa.webp!
    old_texs = list(meta.get('texturen') or [])
    tex_remap, new_texs = {}, []
    for ti, td in enumerate(old_texs):
        fn = td.get('datei', '')
        if fn in ('nordschleife_v2145_aaa.webp', ATLAS_NAME):
            continue
        tex_remap[ti] = len(new_texs)
        new_texs.append(td)
    aaa_tex_idx = len(new_texs)
    new_texs.append({'datei': ATLAS_NAME, 'wdh': False})

    # Confirmed false/hallucinated prop windows (idx_lo, idx_hi, max_dist_m) from all 8 sector audits + compare_before!
    false_prop_windows = [
        (2015, 2055, 22.0),   # s098 Fuchsröhre chevron
        (2205, 2270, 22.0),   # s108/s109 Adenauer Forst '100' board & sign
        (2695, 2745, 22.0),   # s129 Metzgesfeld '150' board
        (3270, 3320, 22.0),   # s161 Wehrseifen '150' board
        (4610, 4715, 24.0),   # s223 Kesselchen hut + chevron
        (4820, 4985, 22.0),   # s233 Kesselchen white sign
        (5085, 5180, 22.0),   # s244 Klostertal sign (stops strictly BEFORE Karussell camp 5185..5285!)
        (5330, 5410, 22.0),   # s254 Karussell exit white sign
        (5620, 5670, 25.0),   # s264 Hohe Acht chevron + road-axis chalet
        (6505, 6560, 24.0),   # s316/s317 Eiskurve hut + chevron
        (6935, 6960, 24.0),   # s337 Pflanzgarten false hut
        (7485, 7535, 22.0),   # s369 Galgenkopf white sign
    ]

    # Precompute track points for misplaced bridges to strip from tex_0..8
    p_old_quidd = C[835]
    p_old_galg  = C[7770]
    p_old_tfg   = C[8073]
    p_old_ant   = C[8298]
    p_old_hoh   = C[8821]

    out_V, out_I, out_teile = [], [], []
    tri_counts = {'q': 0, 'p': 0}
    e_cursor = i_cursor = 0
    strip_log = {}

    for t in meta.get('teile') or []:
        nm = t.get('name', '')
        if nm.startswith('v2145_') or nm.startswith('v2158_'):
            strip_log[nm] = strip_log.get(nm, 0) + int(t['indizes']) // 3
            continue
        old_ti = int(t.get('tex', 0))
        if old_ti not in tex_remap:
            continue
        st = t.get('stufe', 'q')
        e0, ne = int(t['ecke0']), int(t['ecken'])
        i0, nind = int(t['index0']), int(t['indizes'])
        vsub = V_old[e0:e0 + ne]
        fidx = I_old[i0:i0 + nind].reshape(-1, 3)

        P3 = vsub[fidx, :3] * 100.0
        cen = P3.mean(axis=1)
        ax, ay, az = cen[:, 0], cen[:, 1], cen[:, 2]

        # Fast nearest spline index (stride 2 -> ~4.5m accuracy, <0.2s total!)
        d2 = (ax[:, None] - C2[None, :, 0]) ** 2 + (az[:, None] - C2[None, :, 1]) ** 2
        bi2 = np.argmin(d2, axis=1)
        bi = bi2 * 2
        dm = np.sqrt(d2[np.arange(len(ax)), bi2]) / SC

        drop = np.zeros(len(fidx), dtype=bool)

        if nm.startswith('lm_hero'):
            # 1. Strip skewed old Bruennchen stand near (5506, -2955) (extends to ~5626,-3008 -> 72m radius; KWT is 450m+ away!)
            drop |= np.hypot(ax - 5506.0, az - (-2955.0)) < 72.0 * SC
            # 2. Strip misplaced red-roofed TF toll kiosk sitting on LEFT at Doettinger Hoehe mid (idx 8060..8315)
            drop |= (bi >= 8060) & (bi <= 8315) & (dm < 46.0)
            # Preserves 100% of Burg Nuerburg, distant GP Skyline, Kaiser-Wilhelm-Turm, distant villages!

        elif nm.startswith('props_v37'):
            # 1. Strip old T13 props (idx 9025..9092, 0..38)
            drop |= ((bi >= 9025) | (bi <= 38)) & (dm < 34.0)
            # 2. Strip misplaced Doettinger Hoehe mid props (idx 8060..8315)
            drop |= (bi >= 8060) & (bi <= 8315) & (dm < 26.0)
            # 3. Strip ALL audited false-prop windows (preserving Karussell infield camp at 5185..5285!)
            for w0, w1, rmax in false_prop_windows:
                drop |= (bi >= w0) & (bi <= w1) & (dm < rmax)
            # 4. Also strip road-level Breidscheid props colliding with new Breidscheid parapets
            drop |= (bi >= 3425) & (bi <= 3495) & (dm < 24.0)

        else:
            # tex_0..8 (old OSM buildings, boxy bridges, old T13 boxes, primitive huts)
            # 1. Strip ALL old T13 buildings/gantry near Start/Finish (idx 9025..9092, 0..38)
            drop |= ((bi >= 9025) | (bi <= 38)) & (dm < 54.0)
            # 2. Strip ALL misplaced/boxy old bridges (Quiddelbacher 835, Galgenkopf 7770, TF 8073, Ant 8298, Hohenrain 8821)
            drop |= np.hypot(ax - p_old_quidd[0], az - p_old_quidd[1]) < 26.0 * SC
            drop |= np.hypot(ax - p_old_galg[0],  az - p_old_galg[1])  < 28.0 * SC
            drop |= np.hypot(ax - p_old_tfg[0],   az - p_old_tfg[1])   < 28.0 * SC
            drop |= np.hypot(ax - p_old_ant[0],   az - p_old_ant[1])   < 30.0 * SC
            drop |= np.hypot(ax - p_old_hoh[0],   az - p_old_hoh[1])   < 28.0 * SC
            # 3. Strip misplaced Doettinger Hoehe mid structures (idx 8060..8315)
            drop |= (bi >= 8060) & (bi <= 8315) & (dm < 34.0)
            # 4. Strip Breidscheid fake overhead bridge & road-level houses (idx 3420..3500 within 38m & above Z[bi]-3*SC!)
            drop |= (bi >= 3420) & (bi <= 3500) & (dm < 38.0) & (ay > (Z[bi] - 3.0 * SC))
            # 5. Strip old boxes overlapping our new Galgenkopf gantry (7800), Antoniusbuche bridge (8704), Hohenrain (9001), TF plaza (8371..8505), Aremberg (1686)
            drop |= (bi >= 7760) & (bi <= 7815) & (dm < 28.0)
            drop |= (bi >= 8665) & (bi <= 8722) & (dm < 26.0)
            drop |= (bi >= 8990) & (bi <= 9024) & (dm < 32.0)
            drop |= (bi >= 8370) & (bi <= 8505) & (dm < 34.0)
            drop |= (bi >= 1672) & (bi <= 1700) & (dm < 24.0)
            # 6. Strip false-prop huts/chalets/chevrons from tex_0..8 at all audited false-prop windows
            for w0, w1, rmax in false_prop_windows:
                drop |= (bi >= w0) & (bi <= w1) & (dm < rmax)

        n_drop = int(drop.sum())
        if n_drop:
            strip_log[nm] = strip_log.get(nm, 0) + n_drop

        kept_f = fidx[~drop]
        if len(kept_f) == 0:
            continue
        uverts, inv = np.unique(kept_f.reshape(-1), return_inverse=True)
        vc, ic = vsub[uverts].astype('<f4'), inv.astype('<u2')
        out_V.append(vc)
        out_I.append(ic)
        out_teile.append({
            'name': nm, 'variante': int(t.get('variante', 0)), 'tex': tex_remap[old_ti],
            'ecke0': e_cursor, 'ecken': int(len(vc)), 'index0': i_cursor, 'indizes': int(len(ic)), 'stufe': st,
        })
        e_cursor += len(vc)
        i_cursor += len(ic)
        if st in tri_counts:
            tri_counts[st] += len(ic) // 3

    print(f'  Baseline preserved after surgical stripping: dreiecke={tri_counts} | stripped_by_part={strip_log}')

    # =========================================================================
    # BUILD ALL FILM-REFERENCE AAA v2.1.58 HERO LANDMARKS & AUDITED PROPS
    # =========================================================================
    # Indices already represented by specialized hero builds (avoid duplicate generic props on top of heroes!)
    hero_hut_idxs = {0, 5215, 5778, 6980, 7241, 9092}
    hero_cam_idxs = {30, 948, 2659, 5798, 9004}
    hero_sig_idxs = {1490, 8345, 8415, 8455}

    counts_q = {}
    for lod in ('q', 'p'):
        is_q = (lod == 'q')
        M = MeshAAA()
        c = {
            'bridges_gantries': 0, 'hero_complexes': 0, 'marshal_huts': 0,
            'digiflags': 0, 'sector_signs': 0, 'km_posts': 0,
            'camera_radio_towers': 0, 'verified_chevrons_brakes': 0, 'rescue_vehicles': 0,
        }

        # --- HERO 1: Galgenkopf Crimson-Red Arched Steel-Truss Gantry (idx 7800 = +36m ahead of s380!) ---
        add_galgenkopf_red_arch_gantry(M, ctx, idx=7800, lod=lod)
        c['bridges_gantries'] += 1

        # --- HERO 2: Antoniusbuche B258 Concrete Overpass Bridge (idx 8704 = +50m ahead of s403!) ---
        add_concrete_overpass_bridge(M, ctx, idx=8704, road_w_m=11.0, clear_h_m=5.65, deck_h_m=1.85,
                                     rk_banner='bridge_antonius', with_red_lip=True, lod=lod)
        c['bridges_gantries'] += 1

        # --- HERO 3: True Touristenfahrten Access Plaza RIGHT (s395-398, idx 8371..8505) ---
        add_touristenfahrten_plaza(M, ctx, lod=lod)
        c['hero_complexes'] += 1

        # --- HERO 4: Hohenrain Silver Steel-Truss Pedestrian Bridge + Concrete Camera Tower RIGHT (s420, idx 9001) ---
        add_hohenrain_truss_bridge_and_tower(M, ctx, idx=9001, lod=lod)
        c['bridges_gantries'] += 1
        c['camera_radio_towers'] += 1

        # --- HERO 5: T13 Start/Finish Complex (NO gantry at s425! Banner wall, Tribuene 13, 6 Floodlights, Pit, Rescue SUV, Timing/Containers) ---
        add_t13_complex(M, ctx, lod=lod)
        c['hero_complexes'] += 1
        c['rescue_vehicles'] += 1
        c['marshal_huts'] += 2  # T13 Finish Timing Box (9091) & T13 White/Red Cabin (0)

        # --- HERO 6: Quiddelbacher Hoehe Road-Underpass Bridge Parapets + 28m Red-White Lattice Mast + Utility Bldg (s047-049) ---
        add_deck_bridge_parapets(M, ctx, 935, 955, left_h_m=1.55, right_h_m=1.55, deep_skirt_m=7.0, lod=lod)
        add_lattice_radio_tower(M, ctx, 948, +1, 10.5, 28.0, 2.2, red_white=True, lod=lod)
        # Quiddelbacher utility building left (idx 965)
        _, qbx, qbz = ctx['safe_lat_m'](965, -1, 19.0, 3.5)
        yqb = ctx['ground_y'](qbx, qbz)
        qux, quz = float(nr[965, 1]), float(-nr[965, 0])
        M.box(qbx, yqb - 3.5 * SC, qbz, qux, quz, 9.0 * SC, 6.2 * SC, 3.5 * SC + 4.2 * SC, 'conc_wall', False)
        M.gable_roof(qbx, yqb + 4.2 * SC, qbz, qux, quz, 9.0 * SC, 6.2 * SC, 1.9 * SC, 0.5 * SC, 0.5 * SC, 'roof_slate', 'conc_wall')
        c['bridges_gantries'] += 1
        c['camera_radio_towers'] += 1

        # --- HERO 7: Aremberg Weathered Concrete Overpass Bridge (s083, idx 1686) ---
        add_concrete_overpass_bridge(M, ctx, idx=1686, road_w_m=9.5, clear_h_m=5.7, deck_h_m=1.65,
                                     rk_banner='bridge_aremberg', with_red_lip=False, lod=lod)
        c['bridges_gantries'] += 1

        # --- HERO 8: Metzgesfeld Distant 44m Tall Lattice Telecom/Radio Tower (s125, idx 2659) ---
        add_lattice_radio_tower(M, ctx, 2659, +1, 95.0, 44.0, 3.6, red_white=True, lod=lod)
        c['camera_radio_towers'] += 1

        # --- HERO 9: Breidscheid Bridge Concrete Parapets & Deep-Valley Eifel Village (s165-172) ---
        add_deck_bridge_parapets(M, ctx, 3425, 3485, left_h_m=3.55, right_h_m=1.60, deep_skirt_m=8.0, lod=lod)
        add_breidscheid_valley_village(M, ctx, lod=lod)
        c['bridges_gantries'] += 1
        c['hero_complexes'] += 1

        # --- HERO 10: Caracciola-Karussell Curved White Double Banner Wall & Viewing Terrace (s248-250, idx 5210..5248) ---
        add_karussell_banner_and_terrace(M, ctx, lod=lod)
        c['hero_complexes'] += 1
        c['marshal_huts'] += 1

        # --- HERO 11: Hohe Acht Marshal Station, 24m Red-White Radio Mast & Orange-White Impact Barrier (s271-272) ---
        add_hohe_acht_station(M, ctx, lod=lod)
        c['hero_complexes'] += 1
        c['marshal_huts'] += 1
        c['camera_radio_towers'] += 1

        # --- HERO 12: Bruennchen Open Spectator Plateau, Track-Facing Terrace, Cabins & Camper Vans (s299-300) ---
        add_bruennchen_plateau(M, ctx, lod=lod)
        c['hero_complexes'] += 1

        # --- HERO 13: Pflanzgarten 1 White Wall (s325), Pflanzgarten 2 Concrete Marshal Bldg (s341) & Schwalbenschwanz White Tower (s352) ---
        add_pflanzgarten_and_schwalbenschwanz_heroes(M, ctx, lod=lod)
        c['hero_complexes'] += 1
        c['marshal_huts'] += 2

        # --- T13 / Sabine-Schmitz Tall Silver Steel Lattice Telemetry Mast (s008, idx 30, side=+1) ---
        add_lattice_radio_tower(M, ctx, 30, +1, 14.5, 22.0, 1.8, red_white=False, lod=lod)
        c['camera_radio_towers'] += 1

        # --- SCHWEDENKREUZ TWIN SYMMETRICAL YELLOW CREST WARNING TRIANGLES (s071, idx 1490, BOTH LEFT & RIGHT!) ---
        for sg_w in (-1, +1):
            add_grounded_sign(M, ctx, 1490, sg_w, 4.4, 1.45, 1.75, 1.25, 'warn_kuppe', twin_post=False, lod=lod)
            c['sector_signs'] += 1

        # --- TOURISTENFAHRTEN YELLOW HIGHWAY EXIT ADVANCE SIGN (s394, idx 8345, RIGHT!) ---
        add_grounded_sign(M, ctx, 8345, +1, 4.8, 2.55, 1.15, 1.35, 'sign_exit_tf', twin_post=True, lod=lod)
        c['sector_signs'] += 1

        # =====================================================================
        # ALL AUDITED TRACKSIDE PROPS FROM audit_merged.json (133 entries!)
        # =====================================================================
        placed_sector_keys = set()
        placed_sign_idxs = []

        hut_i = 0
        dig_i = 0
        cam_i = 0
        for lp in audit_lps:
            kind = lp.get('kind', '')
            idx = int(lp.get('idx', 0)) % n
            side = int(lp.get('side', 1))
            if side == 0:
                continue
            dist_m = float(lp.get('dist_m', 4.5))
            label = str(lp.get('label', ''))
            note = str(lp.get('note', ''))
            low_n = f'{label} {note}'.lower()

            if kind == 'marshal_hut':
                if idx in hero_hut_idxs:
                    continue
                if not is_q and (hut_i % 2 == 1):
                    hut_i += 1
                    continue
                # Keep Galgenkopf red arched gantry approach (idx 7775..7815) 100% unobstructed -> nudge hut back to Galgenkopf exit (idx 7755)!
                if 7775 <= idx <= 7815:
                    idx = 7755
                is_timber = any(k in low_n for k in ('timber', 'holz', 'dunkl', 'dark', 'grey', 'gray', 'grau'))
                has_cage = any(k in low_n for k in ('cage', 'käfig', 'kaefig', 'fenced', 'eingezäun', 'eingezaeun'))
                add_eifel_marshal_hut(M, ctx, idx, side, max(4.2, dist_m), timber=is_timber, with_cage=has_cage, lod=lod)
                c['marshal_huts'] += 1
                hut_i += 1

            elif kind == 'digiflag':
                if idx == 6:  # Already built as T13 round signal disc!
                    c['digiflags'] += 1
                    continue
                if not is_q and (dig_i % 2 == 1):
                    dig_i += 1
                    continue
                add_fia_digiflag(M, ctx, idx, side, max(3.2, dist_m), lod=lod)
                c['digiflags'] += 1
                dig_i += 1

            elif kind == 'camera_tower':
                if idx in hero_cam_idxs:
                    continue
                if not is_q and (cam_i % 2 == 1):
                    cam_i += 1
                    continue
                is_af = ('a-rahmen' in low_n) or ('dreibein' in low_n)
                h_m = 13.5 if ('floodlight' in low_n or 'licht' in low_n) else 10.5
                add_camera_mast(M, ctx, idx, side, max(3.8, dist_m), height_m=h_m, a_frame=is_af, lod=lod)
                c['camera_radio_towers'] += 1
                cam_i += 1

            elif kind == 'sector_sign':
                if idx in hero_sig_idxs:
                    continue
                if not is_q and (len(placed_sign_idxs) % 2 == 1):
                    placed_sign_idxs.append((idx, side))
                    continue
                # Deduplicate signs within 18 indices on same side
                if any(abs(idx - pi) < 18 and side == ps for pi, ps in placed_sign_idxs):
                    continue
                rk_sec = pick_sector_sign_key(idx, label, note)
                placed_sector_keys.add(rk_sec)
                placed_sign_idxs.append((idx, side))
                add_grounded_sign(M, ctx, idx, side, max(3.2, dist_m), 2.35, 0.78, 1.30, rk_sec, twin_post=True, lod=lod)
                c['sector_signs'] += 1

            elif kind == 'chevron':
                rk_ch = 'orange_stripe' if 'orange' in low_n else 'chevron_rw'
                add_grounded_sign(M, ctx, idx, side, max(2.6, dist_m), 2.60, 0.85, 0.75, rk_ch, twin_post=True, lod=lod)
                c['verified_chevrons_brakes'] += 1

            elif kind == 'brake_board':
                rk_bb = 'brake_202' if '202' in label else 'brake_100'
                add_grounded_sign(M, ctx, idx, side, max(3.0, dist_m), 1.15, 1.15, 1.15, rk_bb, twin_post=False, lod=lod)
                c['verified_chevrons_brakes'] += 1

            elif kind == 'barrier_gate':
                if is_q:
                    add_orange_gate_post(M, ctx, idx, side, max(2.8, dist_m), lod=lod)
                    c['verified_chevrons_brakes'] += 1

        # Guarantee EVERY ONE of the 26 famous geographic Eifel sector signs appears along the lap!
        for skey, g_idx, g_side, g_dist in FAMOUS_SECTOR_GUARANTEES:
            if skey not in placed_sector_keys:
                if not is_q and (len(placed_sector_keys) % 2 == 1):
                    placed_sector_keys.add(skey)
                    continue
                add_grounded_sign(M, ctx, g_idx, g_side, g_dist, 2.35, 0.78, 1.30, skey, twin_post=True, lod=lod)
                placed_sector_keys.add(skey)
                c['sector_signs'] += 1

        # --- ALL 20 ICONIC YELLOW-WHITE KILOMETER POSTS ('1 km' .. '20 km') ---
        s_m_arr = ctx['s_m']
        for km_i in range(1, 21):
            if not is_q and (km_i % 2 == 0):
                continue
            ik = int(np.argmin(np.abs(s_m_arr - km_i * 1000.0)))
            sg_km = +1 if (ctx['B'][ik] < 0.5) else -1
            # Slight +6 idx nudge if directly atop an audited sign on same side
            if any(abs(ik - pi) < 10 and sg_km == ps for pi, ps in placed_sign_idxs):
                ik = (ik + 10) % n
            add_grounded_sign(M, ctx, ik, sg_km, 3.6, 0.96, 1.20, 1.15, f'km_{km_i:02d}', twin_post=False, lod=lod)
            c['km_posts'] += 1

        # Pack into <=52k-vert chunks for <u2 index buffer safety
        chunks = M.pack_chunks(max_verts=52000)
        for ci, (vc, ic) in enumerate(chunks):
            out_V.append(vc)
            out_I.append(ic)
            out_teile.append({
                'name': f'v2158_{lod}' if ci == 0 else f'v2158_{lod}_{ci}',
                'variante': 0, 'tex': aaa_tex_idx,
                'ecke0': e_cursor, 'ecken': int(len(vc)),
                'index0': i_cursor, 'indizes': int(len(ic)), 'stufe': lod,
            })
            e_cursor += len(vc)
            i_cursor += len(ic)
            tri_counts[lod] += len(ic) // 3
        if is_q:
            c['v2158_tris_q'] = len(M.tris)
            counts_q = c
        else:
            counts_q['v2158_tris_p'] = len(M.tris)

    # Export szene.bin & szene.json
    E_bin = np.concatenate(out_V, axis=0).astype('<f4')
    I_bin = np.concatenate(out_I, axis=0).astype('<u2')
    with open(sb_out, 'wb') as f:
        f.write(E_bin.tobytes())
        f.write(I_bin.tobytes())

    meta['texturen'] = new_texs
    meta['teile'] = out_teile
    meta['ecken'] = int(len(E_bin))
    meta['indizes'] = int(len(I_bin))
    meta['dreiecke'] = tri_counts
    with open(sj_out, 'w', encoding='utf-8') as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)

    sz_bytes = os.path.getsize(sb_out)
    sz_mb = sz_bytes / (1024.0 * 1024.0)
    print('\n=== QA & BUDGET REPORT (v2.1.58) ===')
    print(f'  szene.bin size : {sz_bytes:,} bytes ({sz_mb:.3f} MiB / {sz_bytes/1e6:.3f} MB) [budget <= 4.5 MB]')
    print(f'  dreiecke       : q={tri_counts["q"]:,} [<= 75,000], p={tri_counts["p"]:,} [<= 22,000]')
    print(f'  ecken / indizes: {len(E_bin):,} verts / {len(I_bin):,} indices | teile={len(out_teile)}')
    print(f'  built counts   : {json.dumps(counts_q, indent=2)}')

    # Hard budget & safety assertions
    assert sz_bytes <= 4_500_000, f'szene.bin EXCEEDED 4.5 MB budget ({sz_bytes:,} bytes)!'
    assert tri_counts['q'] <= 75000, f'dreiecke.q EXCEEDED 75,000 budget ({tri_counts["q"]})!'
    assert tri_counts['p'] <= 22000, f'dreiecke.p EXCEEDED 22,000 budget ({tri_counts["p"]})!'

    # Track-clearance QA audit: verify ZERO low vertices intrude inside halb + 2.2*SC (7.20m) of ANY spline point!
    print('  Running strict track-clearance QA on all v2158_q geometry...')
    v_all = np.vstack([v for t, v in zip(out_teile, out_V) if t['name'].startswith('v2158_q')])
    P = v_all[:, :3] * 100.0
    n_intr = 0
    bad_idx = []
    min_d = 999.0
    for pi in range(len(P)):
        px_, py_, pz_ = float(P[pi, 0]), float(P[pi, 1]), float(P[pi, 2])
        dist_u, bi_ = ctx['nearest'](px_, pz_)
        if bi_ < 0:
            continue
        dy_m = (py_ - float(Z[bi_])) / SC
        # Check low vertices (-1.5m .. +5.2m above road) against exact halb + 2.2*SC rule!
        if -1.5 < dy_m < 5.2 and dist_u < (ctx['halb'] + 2.2 * SC):
            n_intr += 1
            if dist_u / SC < min_d:
                min_d = dist_u / SC
            if len(bad_idx) < 12 and bi_ not in bad_idx:
                bad_idx.append(bi_)
    print(f'  Track-clearance check: {n_intr} low vertices within halb+2.2*SC ({(ctx["halb"]/SC + 2.2):.2f}m) (target = 0)')
    if n_intr > 0:
        print(f'  WARNING: intrusion indices={bad_idx}, min_dist={min_d:.2f}m')
    assert n_intr == 0, f'TRACK INTRUSION DETECTED: {n_intr} low vertices closer than halb+2.2*SC!'
    print('  QA PASSED: 100% brand-free, 0 track intrusions, all budgets green!')


def main():
    print('=== OmegaSim v2.1.58: NORDSCHLEIFE FILM-REFERENCE AAA LANDMARKS, BRIDGES & PROPS ===')
    build_atlas()
    nj = json.load(open(NJ_PATH, encoding='utf-8'))
    ctx = build_terrain_ctx(nj)
    if not os.path.isfile(AUDIT_PATH):
        raise FileNotFoundError(f'Missing video audit file: {AUDIT_PATH}')
    audit = json.load(open(AUDIT_PATH, encoding='utf-8'))
    audit_lps = list(audit.get('landmarks_props') or [])
    print(f'  Loaded {len(audit_lps)} audited landmarks_props from {AUDIT_PATH}')
    strip_and_build_szene(nj, ctx, audit_lps)
    print('=== NORDSCHLEIFE v2.1.58 SCENE EXPORT COMPLETE ===')


if __name__ == '__main__':
    main()
