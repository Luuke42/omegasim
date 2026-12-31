#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.1.45: Nuerburgring Nordschleife Photorealistic AAA Overhaul (pure numpy + PIL).

Run with Blender's bundled Python:
  "C:/Program Files/Blender Foundation/Blender 5.3/5.3/python/bin/python.exe" -B tools/strecken/nordschleife_v2145_overhaul.py

Pushes the 20.7 km Nuerburgring Nordschleife to extreme photorealism while keeping szene.bin compact (<4.5 MB):
  1. SURGICAL AAA ARCHITECTURE UPGRADE (img/strecken/nordschleife/szene.{bin,json} + nordschleife_v2145_aaa.webp):
       - Preserves 100% of existing 24-seg Burg Nuerburg, GP Skyline, Kaiser-Wilhelm-Turm, Touristenfahrten
         toll canopy, Karussell 24h camping/motorhomes/pavilions/fences, Eifel villages & existing v37 props!
       - Strips crude old T13 boxes, boxy Antoniusbuche/Doettinger Hoehe bridges, and skewed Bruennchen stand.
       - Builds Film-Reference AAA replacements (beveled, >=24-seg columns, supersampled 2048->1024 PBR+AO atlas,
         ZERO real-world sponsor brands):
           * Tribuene 13 (68m covered Start/Finish grandstand, 8 stepped red/slate seating tiers, concrete stair
             aisles w/ yellow nosings, upper glazed commentary skybox, cantilevered wing roof & 24-seg columns).
           * T13 Pit & Race Control Building (78m, 10 recessed pit garage bays, pit apron canopy, glazed 2nd-floor
             Race Control gallery & corner timing tower).
           * T13 Open Steel Space-Frame Start/Finish Gantry Bridge ('NORDSCHLEIFE') + 5 FIA Start Light Pods.
           * Iconic Antoniusbuche Glazed Steel-Truss Pedestrian Bridge & Doettinger Hoehe Timing Gantry Bridge.
           * Re-oriented Track-Facing Bruennchen Eifel Spectator Viewing Terrace.
           * 13 Grounded Eifel Sector Marshal Huts (Hatzenbach, Flugplatz, Schwedenkreuz, Aremberg, Adenauer Forst,
             Breidscheid, Bergwerk, Karussell, Hohe Acht, Bruennchen, Pflanzgarten, Schwalbenschwanz, Galgenkopf).
           * ALL 20 Iconic Yellow/White Nordschleife Kilometer Markers ('1 km' .. '20 km') at exact km intervals!
           * Guaranteed Grounded Twin-Post 150 / 100 / 50 Braking Distance Boards before every key corner
             (Aremberg, Adenauer Forst, Wehrseifen, Bergwerk, Karussell, Hohe Acht, Bruennchen, Pflanzgarten,
             Schwalbenschwanz, Tiergarten/Hohenrain) with deduplication against existing v37 signs!
  2. PENIBLE nordschleife.json KERB & MARKINGS AUDIT:
       - Preserves all ~19,977 5-band Gruene Hoelle Eifel trees, continuous 2-tier Armco guardrails, catchfences,
         tire stacks, and Karussell banked concrete bowls.
       - Audits EVERY corner across all 20.7 km with strict zero-overlap occupancy tracking so EVERY famous high
         red-white Eifel curb sits 100% flush against the white track edge without gaps, overlaps, or intrusions.
       - Adds crisp T13 pit entry/exit blend lines, dashed pit working-lane divider, 8 pit-box stalls, and gore chevrons.
       - Subdivides oversized gravel/asphalt runoff triangles (>16m edges) for smooth Eifel slope conformance.
"""
import json
import math
import os
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
NJ_PATH = os.path.join(REPO, 'img', 'strecken', 'nordschleife.json')
NDIR = os.path.join(REPO, 'img', 'strecken', 'nordschleife')
ATLAS_NAME = 'nordschleife_v2145_aaa.webp'
ATLAS_PATH = os.path.join(NDIR, ATLAS_NAME)
SC = 1.845


# =============================================================================
# 1. SUPERSAMPLED 2048->1024 PBR + AO ARCHITECTURAL ATLAS + ALL 20 KM SIGNS
# =============================================================================
ATLAS_RECTS = {
    # Row 0 (y=0.01..0.24): Core architectural materials
    'conc_wall':     (0.01, 0.01, 0.19, 0.24),
    'conc_dark':     (0.21, 0.01, 0.39, 0.24),
    'seat_red':      (0.41, 0.01, 0.59, 0.24),
    'seat_slate':    (0.61, 0.01, 0.79, 0.24),
    'glass_vip':     (0.81, 0.01, 0.99, 0.24),
    # Row 1 (y=0.26..0.49): Pit bays, Eifel slate roof, steel, white cladding, FIA lights, marshal hut
    'pit_open':      (0.01, 0.26, 0.17, 0.49),
    'pit_shutter':   (0.18, 0.26, 0.34, 0.49),
    'roof_slate':    (0.35, 0.26, 0.51, 0.49),
    'galv_steel':    (0.52, 0.26, 0.63, 0.49),
    'steel_dark':    (0.64, 0.26, 0.75, 0.49),
    'white_arch':    (0.76, 0.26, 0.87, 0.49),
    'marshal_eifel': (0.88, 0.26, 0.99, 0.49),
    # Row 2 (y=0.51..0.72): Bridges, FIA lights & 150/100/50 brake boards
    'gantry_t13':    (0.01, 0.51, 0.49, 0.61),   # T13 Start/Finish Gantry banner (NORDSCHLEIFE)
    'gantry_bridge': (0.01, 0.62, 0.49, 0.72),   # Antoniusbuche / Doettinger Hoehe red-white bridge fascia
    'fia_lights':    (0.51, 0.51, 0.63, 0.61),   # FIA 4-lens start light pod
    'red_trim':      (0.51, 0.62, 0.63, 0.72),   # Weathered motorsport crimson architectural trim
    'brake_150':     (0.65, 0.51, 0.76, 0.72),
    'brake_100':     (0.77, 0.51, 0.88, 0.72),
    'brake_50':      (0.89, 0.51, 0.99, 0.72),
}
# Row 3 & 4 (y=0.74..0.99): 10 cols x 2 rows = ALL 20 crisp Nordschleife Kilometer Markers ('km_01'..'km_20')!
for km_i in range(1, 21):
    col_i = (km_i - 1) % 10
    row_i = (km_i - 1) // 10
    u0 = 0.005 + col_i * 0.099
    v0 = 0.745 + row_i * 0.125
    ATLAS_RECTS[f'km_{km_i:02d}'] = (u0, v0, u0 + 0.092, v0 + 0.115)


def load_font(size):
    for fn in ('C:/Windows/Fonts/arialbd.ttf', 'C:/Windows/Fonts/bahnschrift.ttf', 'C:/Windows/Fonts/segoeui.ttf'):
        if os.path.isfile(fn):
            try:
                return ImageFont.truetype(fn, size)
            except Exception:
                pass
    return ImageFont.load_default()


def _render_fia_pod_face_ss(w_3d, h_3d, out_w, out_h, ss_ppm=1000.0):
    """Renders a photorealistic 2x2 FIA start light pod face on an isotropic 3D-proportional canvas
    (>=4x supersampled in both axes) and LANCZOS-resamples to (out_w, out_h) for EXACT 1.000:1.000 circles!"""
    W_ss = int(round(float(w_3d) * ss_ppm))
    H_ss = int(round(float(h_3d) * ss_ppm))
    ppm = float(ss_ppm)

    yy = np.linspace(0.0, 1.0, H_ss, dtype=np.float32)[:, None]
    bg = np.array([19.0, 21.0, 26.0], np.float32)[None, None, :] * (1.06 - 0.14 * yy[:, :, None])
    pod_im = Image.fromarray(np.clip(np.broadcast_to(bg, (H_ss, W_ss, 3)).copy(), 0, 255).astype(np.uint8), 'RGB')
    pdr = ImageDraw.Draw(pod_im)

    frm = max(6, int(round(0.032 * ppm)))
    r_c = max(8, int(round(0.045 * ppm)))
    pdr.rectangle([0, 0, W_ss - 1, H_ss - 1], outline=(58, 63, 72), width=frm)
    pdr.rounded_rectangle([frm, frm, W_ss - 1 - frm, H_ss - 1 - frm],
                          radius=r_c, fill=(17, 19, 24), outline=(78, 84, 94), width=max(4, frm // 2))
    pdr.line([(frm * 2, H_ss // 2), (W_ss - frm * 2, H_ss // 2)], fill=(34, 38, 46), width=max(3, int(round(0.010 * ppm))))
    br = max(4, int(round(0.016 * ppm)))
    bo = frm + br * 2 + 6
    for bx in (bo, W_ss - 1 - bo):
        for by in (bo, H_ss - 1 - bo):
            pdr.ellipse([bx - br, by - br, bx + br, by + br], fill=(92, 98, 108), outline=(28, 30, 36), width=2)

    buf = np.asarray(pod_im, dtype=np.float32).copy()

    def ss(a, b, v):
        t = np.clip((v - a) / max(1e-6, b - a), 0.0, 1.0)
        return t * t * (3.0 - 2.0 * t)

    def paint_lens(cx, cy, r_bezel, lit):
        x0 = max(0, int(math.floor(cx - r_bezel * 1.14)))
        x1 = min(W_ss, int(math.ceil(cx + r_bezel * 1.14)))
        y0 = max(0, int(math.floor(cy - r_bezel * 1.14)))
        y1 = min(H_ss, int(math.ceil(cy + r_bezel * 1.14)))
        xx = (np.arange(x0, x1, dtype=np.float32) + 0.5 - cx) / float(r_bezel)
        yy_l = (np.arange(y0, y1, dtype=np.float32) + 0.5 - cy) / float(r_bezel)
        dx, dy = np.meshgrid(xx, yy_l)
        r = np.hypot(dx, dy)
        aa = max(1.35 / float(r_bezel), 0.010)
        sub = buf[y0:y1, x0:x1].copy()

        sh_m = (1.0 - ss(0.98, 1.13, r)) * ss(0.94, 1.01, r)
        sub *= (1.0 - 0.34 * sh_m * np.clip(0.55 + 0.45 * dy, 0.25, 1.0))[:, :, None]

        m_bez = 1.0 - ss(1.00 - aa, 1.00 + aa, r)
        rim_lit = np.clip(0.56 - 0.36 * dy - 0.14 * dx, 0.18, 1.0)
        bez_col = (np.array([26.0, 29.0, 34.0], np.float32)[None, None, :] +
                   np.array([42.0, 45.0, 52.0], np.float32)[None, None, :] * rim_lit[:, :, None])
        bev_hi = np.exp(-((r - 0.965) / 0.028) ** 2) * np.clip(0.65 - 0.55 * dy, 0.0, 1.0)
        bez_col += bev_hi[:, :, None] * np.array([26.0, 28.0, 34.0], np.float32)
        sub = sub * (1.0 - m_bez[:, :, None]) + bez_col * m_bez[:, :, None]

        m_cav = 1.0 - ss(0.90 - aa, 0.90 + aa, r)
        cav_col = np.full_like(sub, (9.0, 10.0, 12.0))
        if lit:
            spill = np.exp(-((r - 0.82) / 0.075) ** 2) * (0.45 + 0.55 * np.clip(dy + 0.4, 0.0, 1.0))
            cav_col += spill[:, :, None] * np.array([108.0, 14.0, 10.0], np.float32)
        else:
            bot_lip = np.clip((dy - 0.15) / 0.75, 0.0, 1.0) * ss(0.76, 0.90, r)
            cav_col += bot_lip[:, :, None] * np.array([16.0, 18.0, 22.0], np.float32)
        sub = sub * (1.0 - m_cav[:, :, None]) + cav_col * m_cav[:, :, None]

        r_lens = 0.82
        m_lens = 1.0 - ss(r_lens - aa, r_lens + aa, r)
        rn = np.clip(r / r_lens, 0.0, 1.2)
        led_grid = np.clip(0.5 + 0.5 * np.cos(dx * 21.0) * np.cos(dy * 21.0), 0.0, 1.0)
        fresnel = 0.5 + 0.5 * np.cos(rn * 17.0)
        diode_mod = 0.90 + 0.14 * led_grid * (1.0 - ss(0.72, 0.96, rn)) + 0.03 * fresnel

        if lit:
            c_rim  = np.array([118.0,   7.0,  10.0], np.float32)
            c_mid  = np.array([238.0,  22.0,  16.0], np.float32)
            c_core = np.array([255.0,  74.0,  34.0], np.float32)
            c_hot  = np.array([255.0, 152.0,  86.0], np.float32)
            t_rm = 1.0 - ss(0.54, 1.00, rn)
            lens_col = c_rim[None, None, :] * (1.0 - t_rm[:, :, None]) + c_mid[None, None, :] * t_rm[:, :, None]
            t_co = np.exp(-((rn / 0.50) ** 2.2))
            lens_col = lens_col * (1.0 - 0.72 * t_co[:, :, None]) + c_core[None, None, :] * (0.72 * t_co[:, :, None])
            t_ht = np.exp(-((rn / 0.25) ** 2.0))
            lens_col = lens_col * (1.0 - 0.58 * t_ht[:, :, None]) + c_hot[None, None, :] * (0.58 * t_ht[:, :, None])
            lens_col *= diode_mod[:, :, None]
        else:
            c_rim  = np.array([20.0,  5.0,  7.0], np.float32)
            c_core = np.array([62.0, 14.0, 14.0], np.float32)
            t_co = 1.0 - ss(0.15, 0.96, rn)
            lens_col = (c_rim[None, None, :] * (1.0 - t_co[:, :, None]) +
                        c_core[None, None, :] * t_co[:, :, None]) * (0.88 + 0.18 * led_grid[:, :, None])

        visor_d = dy + 0.66 - 0.16 * (dx * dx)
        visor_sh = (0.68 if lit else 0.42) + (0.32 if lit else 0.58) * ss(-0.14, 0.14, visor_d)
        lens_col *= visor_sh[:, :, None]

        spec_r = np.hypot((dx + 0.27) * 1.15, (dy + 0.26) * 1.65)
        spec = np.exp(-((spec_r / 0.145) ** 2.0)) * (1.0 - ss(0.68, 0.88, rn))
        spec_col = np.array([255.0, 228.0, 212.0], np.float32) if lit else np.array([148.0, 166.0, 192.0], np.float32)
        lens_col += spec[:, :, None] * (0.46 if lit else 0.36) * spec_col[None, None, :]

        sub = sub * (1.0 - m_lens[:, :, None]) + lens_col * m_lens[:, :, None]
        buf[y0:y1, x0:x1] = np.clip(sub, 0.0, 255.0)

    r_bezel = min(W_ss * 0.190, H_ss * 0.175)
    for r_i, cy_f in enumerate((0.285, 0.715)):
        for cx_f in (0.275, 0.725):
            paint_lens(W_ss * cx_f, H_ss * cy_f, r_bezel, lit=(r_i == 1))

    out_ss = Image.fromarray(np.clip(np.round(buf), 0, 255).astype(np.uint8), 'RGB')
    return out_ss.resize((int(out_w), int(out_h)), Image.LANCZOS)


def build_atlas():
    S = 2048
    im = Image.new('RGB', (S, S), (108, 112, 118))
    rng = np.random.RandomState(21453)

    def rect_px(key):
        u0, v0, u1, v1 = ATLAS_RECTS[key]
        return int(u0 * S), int(v0 * S), int(u1 * S), int(v1 * S)

    def fill_arr(key, fn):
        x0, y0, x1, y1 = rect_px(key)
        hh, ww = y1 - y0, x1 - x0
        yy = np.linspace(0.0, 1.0, hh)[:, None]
        xx = np.linspace(0.0, 1.0, ww)[None, :]
        im.paste(Image.fromarray(np.clip(fn(xx, yy, ww, hh), 0, 255).astype(np.uint8), 'RGB'), (x0, y0))

    def mk_conc(base, ao_str):
        def fn(xx, yy, ww, hh):
            ao = 1.0 - ao_str * (yy ** 1.6) + 0.06 * (1.0 - yy)
            p = np.array(base, np.float32)[None, None, :] * ao[:, :, None] + rng.normal(0, 5.5, (hh, ww, 1))
            for sy in (0.25, 0.50, 0.75):
                p[np.abs(yy[:, 0] - sy) < 0.006, :] *= 0.74
            for sx in (0.333, 0.666):
                p[:, np.abs(xx[0, :] - sx) < 0.006] *= 0.78
            return p
        return fn

    fill_arr('conc_wall', mk_conc((154, 152, 146), 0.25))
    fill_arr('conc_dark', mk_conc((84, 86, 88), 0.30))

    def mk_seats(c1, c2):
        def fn(xx, yy, ww, hh):
            p = np.full((hh, ww, 3), (124, 123, 120), dtype=np.float32)
            rf, ri, cf = (yy * 6.0) % 1.0, np.floor(yy * 6.0).astype(np.int32), (xx * 20.0) % 1.0
            seat_c = np.where(((ri % 2) == 0)[:, :, None], np.array(c1, np.float32), np.array(c2, np.float32))
            shade = 0.82 + 0.24 * np.clip((rf - 0.30) / 0.65, 0.0, 1.0)
            p = np.where(((rf >= 0.28) & (cf >= 0.12) & (cf <= 0.88))[:, :, None], seat_c * shade[:, :, None], p)
            p = np.where(((rf >= 0.24) & (rf < 0.31))[:, :, None], p * 0.52, p)
            aisle = (xx >= 0.84) & (xx <= 0.96)
            ac = np.where((rf < 0.14)[:, :, None], np.array([232, 184, 28], np.float32), np.array([140, 139, 134], np.float32))
            return np.where(aisle[:, :, None], ac, p) + rng.normal(0, 3.5, (hh, ww, 1))
        return fn

    fill_arr('seat_red',   mk_seats((178, 30, 28), (200, 44, 40)))
    fill_arr('seat_slate', mk_seats((52, 56, 64), (168, 172, 178)))

    def mk_glass(xx, yy, ww, hh):
        t = np.clip(yy * 1.15 + 0.08 * np.sin(xx * 14.0), 0.0, 1.0)
        p = np.array([92, 128, 162], np.float32) * (1.0 - t[:, :, None]) + np.array([20, 34, 50], np.float32) * t[:, :, None]
        p += np.exp(-((xx * 0.7 + yy * 0.5 - 0.55) / 0.16) ** 2)[:, :, None] * 30.0
        gx, gy = (xx * 4.0) % 1.0, (yy * 2.0) % 1.0
        mull = (gx < 0.055) | (gx > 0.945) | (gy < 0.06) | (gy > 0.94)
        return np.where(mull[:, :, None], np.array([32, 36, 42], np.float32), p) + rng.normal(0, 2.0, (hh, ww, 1))

    fill_arr('glass_vip', mk_glass)

    def mk_pit_open(xx, yy, ww, hh):
        p = np.full((hh, ww, 3), (26, 29, 34), dtype=np.float32)
        p += np.exp(-((yy - 0.11) / 0.07) ** 2)[:, :, None] * np.array([145, 152, 162], np.float32)
        tube = (yy > 0.08) & (yy < 0.13) & (((xx > 0.14) & (xx < 0.44)) | ((xx > 0.56) & (xx < 0.86)))
        p = np.where(tube[:, :, None], np.array([240, 244, 248], np.float32), p)
        wall = (yy > 0.20) & (yy < 0.72) & (xx > 0.08) & (xx < 0.92)
        p = np.where(wall[:, :, None], np.array([54, 58, 64], np.float32), p)
        cab = (yy > 0.52) & (yy < 0.72) & (xx > 0.14) & (xx < 0.40)
        p = np.where(cab[:, :, None], np.array([168, 32, 30], np.float32), p)
        flr = yy >= 0.72
        p = np.where(flr[:, :, None], np.array([94, 98, 102], np.float32) * (0.75 + 0.35 * ((yy - 0.72) / 0.28))[:, :, None], p)
        return p * np.clip(np.minimum(xx, 1.0 - xx) / 0.10, 0.35, 1.0)[:, :, None] + rng.normal(0, 2.5, (hh, ww, 1))

    fill_arr('pit_open', mk_pit_open)

    def mk_shutter(xx, yy, ww, hh):
        rib = np.sin(yy * 24.0 * math.tau) * 14.0
        p = np.array([118, 123, 130], np.float32) * (0.84 + 0.18 * (1.0 - yy))[:, :, None] + rib[:, :, None]
        win = (yy > 0.36) & (yy < 0.48) & (((xx * 4.0) % 1.0) > 0.14) & (((xx * 4.0) % 1.0) < 0.86)
        p = np.where(win[:, :, None], np.array([30, 44, 58], np.float32), p)
        frm = (xx < 0.04) | (xx > 0.96) | (yy < 0.04) | (yy > 0.96)
        return np.where(frm[:, :, None], np.array([40, 43, 48], np.float32), p) + rng.normal(0, 3.0, (hh, ww, 1))

    fill_arr('pit_shutter', mk_shutter)
    # Eifel dark slate shingled roof tiles
    def mk_slate(xx, yy, ww, hh):
        row = np.floor(yy * 14.0)
        sh = ((xx * 10.0 + (row % 2) * 0.5) % 1.0)
        ry = (yy * 14.0) % 1.0
        edge = (ry < 0.10) | (sh < 0.05)
        p = np.array([58, 62, 68], np.float32)[None, None, :] + np.where(edge[:, :, None], -16.0, 0.0) + rng.normal(0, 4.0, (hh, ww, 1))
        return p

    fill_arr('roof_slate', mk_slate)
    fill_arr('galv_steel', lambda xx, yy, ww, hh: np.array([164, 170, 176], np.float32) * (1.06 - 0.16 * yy[:, :, None]) + np.sin(xx * 80.0)[:, :, None] * 4.5 + rng.normal(0, 4.0, (hh, ww, 1)))
    fill_arr('steel_dark', lambda xx, yy, ww, hh: np.array([44, 48, 54], np.float32) * (1.10 - 0.22 * yy[:, :, None]) + rng.normal(0, 3.0, (hh, ww, 1)))
    fill_arr('white_arch', lambda xx, yy, ww, hh: np.array([232, 232, 228], np.float32) * (1.03 - 0.10 * yy[:, :, None]) + rng.normal(0, 2.5, (hh, ww, 1)))
    fill_arr('red_trim',   lambda xx, yy, ww, hh: np.array([186, 32, 30], np.float32) * (1.04 - 0.16 * yy[:, :, None]) + rng.normal(0, 3.5, (hh, ww, 1)))

    dr = ImageDraw.Draw(im)

    # Eifel Marshal Hut facade (traditional white stucco + red/yellow Eifel safety stripe + dark glass window)
    x0, y0, x1, y1 = rect_px('marshal_eifel')
    w, h = x1 - x0, y1 - y0
    dr.rectangle([x0, y0, x1, y1], fill=(224, 222, 214))
    dr.rectangle([x0 + 8, y0 + int(h * 0.12), x1 - 8, y0 + int(h * 0.48)], fill=(30, 44, 58))
    dr.rectangle([x0 + int(w * 0.47), y0 + int(h * 0.12), x0 + int(w * 0.53), y0 + int(h * 0.48)], fill=(42, 46, 52))
    dr.rectangle([x0, y0 + int(h * 0.54), x1, y0 + int(h * 0.68)], fill=(232, 182, 22))
    dr.rectangle([x0, y0 + int(h * 0.68), x1, y0 + int(h * 0.78)], fill=(192, 30, 28))
    dr.rectangle([x0, y0 + int(h * 0.86), x1, y1], fill=(118, 118, 114))

    # Gantry banners (T13 Start/Finish & Antoniusbuche/Doettinger Hoehe Bridge — strictly ZERO real-world sponsors!)
    for key, bg_c, acc_c, txt in (
        ('gantry_t13',    (24, 28, 36),   (198, 28, 26), 'EIFELSCHLEIFE'),
        ('gantry_bridge', (188, 28, 26),  (240, 240, 236), 'EIFELSCHLEIFE'),
    ):
        x0, y0, x1, y1 = rect_px(key)
        w, h = x1 - x0, y1 - y0
        dr.rectangle([x0, y0, x1, y1], fill=bg_c)
        dr.rectangle([x0, y0, x1, y0 + int(h * 0.13)], fill=acc_c)
        dr.rectangle([x0, y1 - int(h * 0.13), x1, y1], fill=acc_c)
        sq = max(10, h // 5)
        for side_x in (x0 + 16, x1 - 16 - sq * 2):
            for r in range(3):
                for c in range(2):
                    col = (242, 242, 238) if (r + c) % 2 == 0 else (24, 26, 30)
                    dr.rectangle([side_x + c * sq, y0 + int(h * 0.18) + r * sq, side_x + (c + 1) * sq, y0 + int(h * 0.18) + (r + 1) * sq], fill=col)
        fg = load_font(int(h * 0.31))
        bb = dr.textbbox((0, 0), txt, font=fg)
        dr.text((x0 + (w - (bb[2] - bb[0])) // 2 - bb[0], y0 + (h - (bb[3] - bb[1])) // 2 - bb[1]), txt, fill=(244, 245, 242), font=fg)

    # FIA start lights (3D pod quad 0.80m x 0.98m mapped to padded UV rect pad=0.0025 -> EXACT 1.000:1.000 circles!)
    x0, y0, x1, y1 = rect_px('fia_lights')
    dr.rectangle([x0, y0, x1, y1], fill=(19, 21, 26))
    u0_f, v0_f, u1_f, v1_f = ATLAS_RECTS['fia_lights']
    pad_f = 0.0025
    ax0, ay0 = int(round((u0_f + pad_f) * S)), int(round((v0_f + pad_f) * S))
    ax1, ay1 = int(round((u1_f - pad_f) * S)), int(round((v1_f - pad_f) * S))
    fia_im = _render_fia_pod_face_ss(w_3d=0.80, h_3d=0.98, out_w=ax1 - ax0, out_h=ay1 - ay0, ss_ppm=1000.0)
    im.paste(fia_im, (ax0, ay0))

    # Brake boards (150 / 100 / 50)
    f_br = load_font(int(S * 0.044))
    for key, num_str, bars in (('brake_150', '150', 3), ('brake_100', '100', 2), ('brake_50', '50', 1)):
        x0, y0, x1, y1 = rect_px(key)
        w, h = x1 - x0, y1 - y0
        dr.rectangle([x0, y0, x1, y1], fill=(166, 172, 178))
        pad = int(w * 0.06)
        dr.rectangle([x0 + pad, y0 + pad, x1 - pad, y1 - pad], fill=(242, 240, 234))
        dr.rectangle([x0 + pad, y0 + pad, x1 - pad, y1 - pad], outline=(24, 26, 30), width=max(4, int(w * 0.032)))
        by0, bh, gap = y0 + int(h * 0.58), int(h * 0.075), int(h * 0.038)
        for bi in range(bars):
            yy = by0 + bi * (bh + gap)
            dr.rectangle([x0 + int(w * 0.14), yy, x1 - int(w * 0.14), yy + bh], fill=(20, 22, 26))
        bb = dr.textbbox((0, 0), num_str, font=f_br)
        dr.text((x0 + (w - (bb[2] - bb[0])) // 2 - bb[0], y0 + int(h * 0.14) - bb[1]), num_str, fill=(18, 20, 24), font=f_br)

    # ALL 20 Iconic Yellow/White Nordschleife Kilometer Markers ('1 km' .. '20 km')!
    f_km_num = load_font(int(S * 0.042))
    f_km_sub = load_font(int(S * 0.022))
    for km_i in range(1, 21):
        x0, y0, x1, y1 = rect_px(f'km_{km_i:02d}')
        w, h = x1 - x0, y1 - y0
        # Steel outer frame
        dr.rectangle([x0, y0, x1, y1], fill=(162, 168, 174))
        pad = max(6, int(w * 0.055))
        # Iconic Nordschleife split yellow top / crisp white bottom kilometer sign with bold black DIN frame!
        split_y = y0 + int(h * 0.68)
        dr.rectangle([x0 + pad, y0 + pad, x1 - pad, split_y], fill=(242, 198, 22))
        dr.rectangle([x0 + pad, split_y, x1 - pad, y1 - pad], fill=(244, 244, 240))
        dr.rectangle([x0 + pad, y0 + pad, x1 - pad, y1 - pad], outline=(20, 22, 26), width=max(4, int(w * 0.032)))
        dr.line([(x0 + pad, split_y), (x1 - pad, split_y)], fill=(20, 22, 26), width=max(3, int(w * 0.022)))
        # Bold km numeral centered in yellow top field
        ns = str(km_i)
        bb = dr.textbbox((0, 0), ns, font=f_km_num)
        dr.text((x0 + (w - (bb[2] - bb[0])) // 2 - bb[0], y0 + pad + ((split_y - (y0 + pad)) - (bb[3] - bb[1])) // 2 - bb[1]),
                ns, fill=(16, 18, 22), font=f_km_num)
        # Bold 'km' centered in white bottom strip
        bb2 = dr.textbbox((0, 0), 'km', font=f_km_sub)
        dr.text((x0 + (w - (bb2[2] - bb2[0])) // 2 - bb2[0], split_y + ((y1 - pad - split_y) - (bb2[3] - bb2[1])) // 2 - bb2[1]),
                'km', fill=(16, 18, 22), font=f_km_sub)

    out_im = im.resize((1024, 1024), Image.LANCZOS)
    out_im.save(ATLAS_PATH, 'WEBP', quality=90, method=6)
    print(f'  Saved AAA atlas: {ATLAS_PATH} ({os.path.getsize(ATLAS_PATH)/1024:.1f} KB)')


# =============================================================================
# 2. PURE-NUMPY AAA 3D MESH BUILDER
# =============================================================================
class MeshAAA:
    def __init__(self):
        self.tris = []

    @staticmethod
    def _uv(rk, lu, lv):
        u0, v0, u1, v1 = ATLAS_RECTS[rk]
        pad = 0.0025
        return (u0 + pad) + lu * ((u1 - pad) - (u0 + pad)), (v1 - pad) - lv * ((v1 - pad) - (v0 + pad))

    def add_tri(self, p0, p1, p2, n0, n1, n2, uv0, uv1, uv2):
        e1 = (p1[0]-p0[0], p1[1]-p0[1], p1[2]-p0[2])
        e2 = (p2[0]-p0[0], p2[1]-p0[1], p2[2]-p0[2])
        cr = (e1[1]*e2[2]-e1[2]*e2[1], e1[2]*e2[0]-e1[0]*e2[2], e1[0]*e2[1]-e1[1]*e2[0])
        nav = (n0[0]+n1[0]+n2[0], n0[1]+n1[1]+n2[1], n0[2]+n1[2]+n2[2])
        if cr[0]*nav[0] + cr[1]*nav[1] + cr[2]*nav[2] < 0.0:
            p1, p2 = p2, p1; n1, n2 = n2, n1; uv1, uv2 = uv2, uv1
        self.tris.append((
            (p0[0]/100.0, p0[1]/100.0, p0[2]/100.0, n0[0], n0[1], n0[2], uv0[0], uv0[1]),
            (p1[0]/100.0, p1[1]/100.0, p1[2]/100.0, n1[0], n1[1], n1[2], uv1[0], uv1[1]),
            (p2[0]/100.0, p2[1]/100.0, p2[2]/100.0, n2[0], n2[1], n2[2], uv2[0], uv2[1]),
        ))

    def quad(self, a, b, c, d, nrm, rk, uv_box=(0.0, 0.0, 1.0, 1.0)):
        l = math.sqrt(nrm[0]**2 + nrm[1]**2 + nrm[2]**2) or 1.0
        n = (nrm[0]/l, nrm[1]/l, nrm[2]/l)
        u0, v0, u1, v1 = uv_box
        ua, ub, uc, ud = self._uv(rk, u0, v0), self._uv(rk, u1, v0), self._uv(rk, u1, v1), self._uv(rk, u0, v1)
        self.add_tri(a, b, c, n, n, n, ua, ub, uc)
        self.add_tri(a, c, d, n, n, n, ua, uc, ud)

    def box(self, cx, y0, cz, ux, uz, len_u, thick_v, h, rk_side, rk_top=None, rk_front=None, rk_back=None, rk_bot=None):
        vx, vz = -uz, ux; hl, ht, y1 = len_u * 0.5, thick_v * 0.5, y0 + h
        P = lambda su, sv, y: (cx + ux*su + vx*sv, y, cz + uz*su + vz*sv)
        pFL0, pFR0, pFL1, pFR1 = P(-hl, ht, y0), P(hl, ht, y0), P(-hl, ht, y1), P(hl, ht, y1)
        pBL0, pBR0, pBL1, pBR1 = P(-hl,-ht, y0), P(hl,-ht, y0), P(-hl,-ht, y1), P(hl,-ht, y1)
        self.quad(pFL0, pFR0, pFR1, pFL1, ( vx, 0,  vz), rk_front or rk_side)
        self.quad(pBR0, pBL0, pBL1, pBR1, (-vx, 0, -vz), rk_back or rk_side)
        self.quad(pFR0, pBR0, pBR1, pFR1, ( ux, 0,  uz), rk_side)
        self.quad(pBL0, pFL0, pFL1, pBL1, (-ux, 0, -uz), rk_side)
        self.quad(pFL1, pFR1, pBR1, pBL1, (0, 1, 0), rk_top or rk_side)
        if rk_bot is not None:
            self.quad(pBL0, pBR0, pFR0, pFL0, (0, -1, 0), rk_bot)

    def tilted_box(self, cx, yc, cz, ux, uz, len_u, depth_v, thick_h, pitch_rad, rk_side, rk_top=None, rk_bot=None, rk_front=None):
        vx, vz = -uz, ux; cp, sp = math.cos(pitch_rad), math.sin(pitch_rad)
        vpx, vpy, vpz = vx*cp, sp, vz*cp; ypx, ypy, ypz = -vx*sp, cp, -vz*sp
        hl, hd, hh = len_u*0.5, depth_v*0.5, thick_h*0.5
        P = lambda su, sv, sy: (cx + ux*su + vpx*sv + ypx*sy, yc + vpy*sv + ypy*sy, cz + uz*su + vpz*sv + ypz*sy)
        fL0, fR0, fR1, fL1 = P(-hl, hd,-hh), P(hl, hd,-hh), P(hl, hd, hh), P(-hl, hd, hh)
        bL0, bR0, bR1, bL1 = P(-hl,-hd,-hh), P(hl,-hd,-hh), P(hl,-hd, hh), P(-hl,-hd, hh)
        self.quad(fL0, fR0, fR1, fL1, (vpx, vpy, vpz), rk_front or rk_side)
        self.quad(bR0, bL0, bL1, bR1, (-vpx,-vpy,-vpz), rk_side)
        self.quad(fR0, bR0, bR1, fR1, (ux, 0, uz), rk_side)
        self.quad(bL0, fL0, fL1, bL1, (-ux, 0, -uz), rk_side)
        self.quad(fL1, fR1, bR1, bL1, (ypx, ypy, ypz), rk_top or rk_side)
        if rk_bot is not None:
            self.quad(bL0, bR0, fR0, fL0, (-ypx,-ypy,-ypz), rk_bot)

    def cylinder(self, p0, p1, r0, r1, segs, rk, cap0=False, cap1=True, smooth=True):
        p0 = np.asarray(p0, float); p1 = np.asarray(p1, float)
        d = p1 - p0; L = float(np.linalg.norm(d))
        if L < 1e-4: return
        u = d / L
        ref = np.array([0.0, 1.0, 0.0]) if abs(u[1]) < 0.9 else np.array([1.0, 0.0, 0.0])
        tx = np.cross(u, ref); tx /= np.linalg.norm(tx); ty = np.cross(u, tx)
        slope = (r0 - r1) / L
        pts0, pts1, nrms = [], [], []
        for k in range(segs):
            a = k * math.tau / segs; rad = tx * math.cos(a) + ty * math.sin(a)
            pts0.append(tuple(p0 + rad * r0)); pts1.append(tuple(p1 + rad * r1))
            nn = rad + u * slope; nn /= np.linalg.norm(nn) + 1e-12; nrms.append(tuple(nn))
        for k in range(segs):
            nk = (k + 1) % segs; na, nb = (nrms[k], nrms[nk]) if smooth else (tuple(np.add(nrms[k], nrms[nk])/2),)*2
            u0, u1 = k / segs, (k + 1) / segs
            self.add_tri(pts0[k], pts0[nk], pts1[nk], na, nb, nb, self._uv(rk, u0, 0), self._uv(rk, u1, 0), self._uv(rk, u1, 1))
            self.add_tri(pts0[k], pts1[nk], pts1[k], na, nb, na, self._uv(rk, u0, 0), self._uv(rk, u1, 1), self._uv(rk, u0, 1))
        if cap1:
            c1, n1, uvc = tuple(p1), tuple(u), self._uv(rk, 0.5, 0.5)
            for k in range(segs): self.add_tri(c1, pts1[k], pts1[(k+1)%segs], n1, n1, n1, uvc, uvc, uvc)

    def pack_chunks(self, max_verts=52000):
        if not self.tris: return []
        chunks, step = [], max_verts // 3
        for s0 in range(0, len(self.tris), step):
            sub = self.tris[s0:s0 + step]
            vmap, lv, li = {}, [], []
            for tri in sub:
                for v in tri:
                    k = (round(v[0], 5), round(v[1], 5), round(v[2], 5), round(v[3], 3), round(v[4], 3), round(v[5], 3), round(v[6], 4), round(v[7], 4))
                    vi = vmap.get(k)
                    if vi is None: vi = len(lv); vmap[k] = vi; lv.append(v)
                    li.append(vi)
            chunks.append((np.array(lv, dtype='<f4'), np.array(li, dtype='<u2')))
        return chunks


# =============================================================================
# 3. FAST SPATIAL-HASH TERRAIN ENGINE FOR 20.7 KM NORDSCHLEIFE
# =============================================================================
def build_terrain_ctx(nj):
    C = np.array([[p[0], p[1]] for p in nj['pts']], dtype=np.float64)
    Z = np.array([p[3] if len(p) > 3 else 0.0 for p in nj['pts']], dtype=np.float64)
    Q = np.array(nj['quer'], dtype=np.float64)
    B = np.array(nj.get('buchtPkt') or [0.0] * len(C), dtype=np.float64)
    n = len(C)
    dp = np.roll(C, -1, axis=0) - np.roll(C, 1, axis=0)
    tg = dp / (np.linalg.norm(dp, axis=1, keepdims=True) + 1e-12)
    nr = np.c_[-tg[:, 1], tg[:, 0]]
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
                if b is None: continue
                P = C[b]
                d2 = (P[:, 0] - x)**2 + (P[:, 1] - z)**2
                mi = int(np.argmin(d2))
                if d2[mi] < bd2:
                    bd2 = float(d2[mi]); bi = int(b[mi])
        return math.sqrt(bd2), bi

    def dem_at(x, z):
        fx = max(0.0, min(dem['nx'] - 1.0001, (x - dem['x0']) / dem['d']))
        fy = max(0.0, min(dem['ny'] - 1.0001, (z - dem['y0']) / dem['d']))
        ix, iy = int(fx), int(fy); ux, uy = fx - ix, fy - iy
        return Hdem[iy, ix]*(1-ux)*(1-uy) + Hdem[iy, ix+1]*ux*(1-uy) + Hdem[iy+1, ix]*(1-ux)*uy + Hdem[iy+1, ix+1]*ux*uy

    def sm(e0, e1, v):
        t = max(0.0, min(1.0, (v - e0) / (e1 - e0))); return t * t * (3.0 - 2.0 * t)

    def ground_y(x, z):
        D = dem_at(x, z); dist, bi = nearest(x, z)
        if bi < 0 or dist > halb + 18.5 + 92.0 + 25.0: return D
        lat = (x - C[bi, 0]) * nr[bi, 0] + (z - C[bi, 1]) * nr[bi, 1]
        aq = abs(lat); kante = halb + (B[bi] if (lat >= 0) == (seite > 0) else 0.0)
        Ht = Z[bi] + max(-halb, min(halb, lat)) * Q[bi]
        w = sm(kante + 18.5, kante + 18.5 + 92.0, aq)
        return Ht * (1.0 - w) + D * w - 0.44 * (1.0 - sm(kante + 2.6, kante + 10.7, aq))

    def clearance_m(x, z):
        dist, bi = nearest(x, z)
        if bi < 0: return 999.0, -1
        lat = (x - C[bi, 0]) * nr[bi, 0] + (z - C[bi, 1]) * nr[bi, 1]
        return (dist - halb - (B[bi] if lat * seite > 0 else 0.0)) / SC, bi

    return {'C': C, 'Z': Z, 'Q': Q, 'B': B, 'tg': tg, 'nr': nr, 'n': n, 'halb': halb, 'seite': seite,
            'ground_y': ground_y, 'nearest': nearest, 'clearance_m': clearance_m}


# =============================================================================
# 4. AAA NORDSCHLEIFE LANDMARK & INFRASTRUCTURE BUILDERS
# =============================================================================
def add_t13_grandstand(M, ctx, idx, side_sg, lat_m, length_m, depth_m, h_m, with_roof=True, lod='q'):
    """Tribuene 13 & Bruennchen Spectator Terrace — mathematically verified facing TOWARDS track."""
    is_q = (lod == 'q')
    idx = idx % ctx['n']; C, nr = ctx['C'], ctx['nr']
    cx, cz = float(C[idx, 0] + nr[idx, 0]*side_sg*lat_m*SC), float(C[idx, 1] + nr[idx, 1]*side_sg*lat_m*SC)
    fx, fz = float(-side_sg * nr[idx, 0]), float(-side_sg * nr[idx, 1])
    ux, uz = fz, -fx
    _, bi = ctx['nearest'](cx, cz)
    to_t = C[bi] - np.array([cx, cz]); to_t /= (np.linalg.norm(to_t) + 1e-12)
    assert fx*to_t[0] + fz*to_t[1] > 0.85, f'Nordschleife grandstand at idx={idx} NOT facing track!'

    ys = [ctx['ground_y'](cx + ux*su*SC + fx*sv*SC, cz + uz*su*SC + fz*sv*SC)
          for su in np.linspace(-length_m*0.48, length_m*0.48, 5) for sv in (-depth_m*0.45, depth_m*0.45)]
    y_foot, y_base = min(ys) - 3.8 * SC, max(ys) - 0.3 * SC
    L_u, D_u = length_m * SC, depth_m * SC

    M.box(cx, y_foot, cz, ux, uz, L_u, D_u, (y_base + 1.4*SC) - y_foot, 'conc_dark', 'conc_wall')
    fpx, fpz = cx + fx*(depth_m*0.47*SC), cz + fz*(depth_m*0.47*SC)
    M.box(fpx, y_base + 1.1*SC, fpz, ux, uz, L_u, 0.50*SC, 1.3*SC, 'conc_wall', 'white_arch')

    n_tiers = 8 if is_q else 4
    bowl_h = h_m * (0.58 if with_roof else 0.82)
    t_dep = (depth_m * 0.84) / n_tiers
    for k in range(n_tiers):
        frac = k / float(n_tiers); sv_m = depth_m * 0.42 - (k + 0.5) * t_dep
        ty = y_base + (1.6 + frac * bowl_h) * SC; tier_h = (bowl_h / n_tiers + 0.38) * SC
        tx, tz = cx + fx * sv_m * SC, cz + fz * sv_m * SC
        rk_s = 'seat_red' if (k % 2 == 0) else 'seat_slate'
        M.box(tx, y_base + 0.9*SC, tz, ux, uz, L_u - 1.2*SC, (t_dep*1.08)*SC, (ty - y_base - 0.9*SC) + tier_h*0.5,
              'conc_wall', rk_s, rk_front='conc_wall')
        M.box(tx - fx*(t_dep*0.12*SC), ty + tier_h*0.32, tz - fz*(t_dep*0.12*SC),
              ux, uz, L_u - 1.6*SC, (t_dep*0.58)*SC, 0.42*SC, rk_s, rk_s, rk_front=rk_s)

    for sgn_u in (-1.0, 1.0):
        wu = sgn_u * (length_m * 0.495) * SC
        for sv_a, sv_b, h_seg in ((0.46, 0.14, 0.42), (0.14, -0.18, 0.68), (-0.18, -0.50, 0.92)):
            svm = (sv_a + sv_b) * 0.5 * depth_m * SC
            M.box(cx + ux*wu + fx*svm, y_foot, cz + uz*wu + fz*svm, ux, uz, 0.82*SC, (sv_a - sv_b)*depth_m*SC,
                  (y_base + h_m*h_seg*SC) - y_foot, 'conc_wall', 'white_arch')

    if with_roof:
        rx, rz = cx - fx*(depth_m*0.46*SC), cz - fz*(depth_m*0.46*SC)
        y_vip0, y_vip1 = y_base + (1.7 + bowl_h)*SC, y_base + (h_m - 0.5)*SC
        M.box(rx, y_foot, rz, ux, uz, L_u, 1.0*SC, y_vip0 - y_foot, 'conc_wall', 'conc_wall')
        M.box(cx - fx*(depth_m*0.34*SC), y_vip0, cz - fz*(depth_m*0.34*SC), ux, uz, L_u - 1.6*SC, 3.6*SC, y_vip1 - y_vip0,
              'conc_wall', 'roof_slate', rk_front='glass_vip')
        roof_y, pitch, roof_dep = y_base + (h_m + 0.55)*SC, math.radians(6.0), (depth_m + 3.6)*SC
        rcx, rcz = cx + fx*(1.0*SC), cz + fz*(1.0*SC)
        M.tilted_box(rcx, roof_y, rcz, ux, uz, L_u + 1.8*SC, roof_dep, 0.54*SC, pitch,
                     'white_arch', rk_top='roof_slate', rk_bot='steel_dark', rk_front='white_arch')
        flx, flz = rcx + fx*(roof_dep*0.5*math.cos(pitch)), rcz + fz*(roof_dep*0.5*math.cos(pitch))
        fly = roof_y + (roof_dep*0.5*math.sin(pitch)) - 0.40*SC
        M.box(flx, fly, flz, ux, uz, L_u + 2.0*SC, 0.36*SC, 0.85*SC, 'white_arch', 'white_arch')
        n_tr = max(4, int(length_m / 9.5)) if is_q else 4
        for k in range(n_tr + 1):
            su = -length_m * 0.46 + k * (length_m * 0.92 / n_tr)
            col_x, col_z = cx + ux*su*SC - fx*(depth_m*0.44*SC), cz + uz*su*SC - fz*(depth_m*0.44*SC)
            y_top = roof_y - (depth_m*0.44*SC + 1.0*SC) * math.sin(pitch)
            M.cylinder((col_x, y_base + 0.9*SC, col_z), (col_x, y_top + 0.2*SC, col_z), 0.30*SC, 0.26*SC, 24 if is_q else 10, 'galv_steel')
            if is_q:
                M.cylinder((col_x, y_top - 0.8*SC, col_z), (flx + ux*su*SC, fly - 0.1*SC, flz + uz*su*SC), 0.20*SC, 0.15*SC, 8, 'steel_dark')


def add_t13_pit_complex(M, ctx, idx, side_sg, lat_m, length_m=76.0, depth_m=12.5, n_bays=10, lod='q'):
    """T13 Pit Building + Race Control Gallery & Timing Tower (right of T13 pit bay)."""
    is_q = (lod == 'q')
    idx = idx % ctx['n']; C, tg, nr = ctx['C'], ctx['tg'], ctx['nr']
    cx, cz = float(C[idx, 0] + nr[idx, 0]*side_sg*lat_m*SC), float(C[idx, 1] + nr[idx, 1]*side_sg*lat_m*SC)
    fx, fz = float(-side_sg * nr[idx, 0]), float(-side_sg * nr[idx, 1])
    ux, uz = fz, -fx
    ys = [ctx['ground_y'](cx + ux*su*SC + fx*sv*SC, cz + uz*su*SC + fz*sv*SC)
          for su in np.linspace(-length_m*0.48, length_m*0.48, 5) for sv in (-depth_m*0.45, depth_m*0.45)]
    y_foot, y0 = min(ys) - 3.6*SC, max(ys) - 0.25*SC
    L_u, D_u = length_m * SC, depth_m * SC
    h_eg, h_band, h_vip = 4.0*SC, 0.9*SC, 3.8*SC

    recess = 1.6 * SC
    M.box(cx - fx*(recess*0.5), y_foot, cz - fz*(recess*0.5), ux, uz, L_u - 0.4*SC, D_u - recess,
          (y0 + h_eg) - y_foot, 'conc_wall', 'conc_dark', rk_front='pit_shutter')
    bay_w = length_m / n_bays
    fwx, fwz = cx + fx*(D_u*0.5 - recess), cz + fz*(D_u*0.5 - recess)
    prx, prz = cx + fx*(D_u*0.5 - 0.55*SC), cz + fz*(D_u*0.5 - 0.55*SC)
    if is_q:
        for bi in range(n_bays):
            su = (-length_m*0.5 + (bi + 0.5)*bay_w) * SC
            rk = 'pit_open' if (bi % 3 != 1) else 'pit_shutter'
            M.box(fwx + ux*su + fx*(0.12*SC), y0, fwz + uz*su + fz*(0.12*SC), ux, uz, (bay_w - 0.85)*SC, 0.22*SC, h_eg - 0.2*SC, rk, rk, rk_front=rk)
    for bi in range(0, n_bays + 1, 1 if is_q else 2):
        su = (-length_m*0.5 + bi*bay_w) * SC
        M.box(prx + ux*su, y_foot, prz + uz*su, ux, uz, 0.75*SC, 1.35*SC, (y0 + h_eg) - y_foot, 'white_arch', 'white_arch')

    M.box(cx + fx*(1.5*SC), y0 + h_eg, cz + fz*(1.5*SC), ux, uz, L_u + 1.0*SC, D_u + 3.0*SC, h_band, 'white_arch', 'conc_wall', rk_bot='steel_dark')
    y_vip0 = y0 + h_eg + h_band
    M.box(cx, y_vip0, cz, ux, uz, L_u - 0.4*SC, D_u - 0.4*SC, h_vip, 'conc_wall', 'roof_slate', rk_front='glass_vip', rk_back='glass_vip')
    M.box(cx + fx*(0.4*SC), y_vip0 + h_vip, cz + fz*(0.4*SC), ux, uz, L_u + 1.2*SC, D_u + 1.2*SC, 1.05*SC, 'red_trim', 'roof_slate')

    # Race Control Glass Tower at pit exit end (+tg direction)
    tcx, tcz = cx + float(tg[idx, 0])*26.0*SC, cz + float(tg[idx, 1])*26.0*SC
    M.box(tcx, y_vip0 + h_vip + 0.8*SC, tcz, ux, uz, 11.5*SC, 11.0*SC, 5.2*SC, 'glass_vip', 'roof_slate', rk_front='glass_vip')
    M.box(tcx, y_vip0 + h_vip + 6.0*SC, tcz, ux, uz, 12.6*SC, 12.0*SC, 0.9*SC, 'white_arch', 'roof_slate')
    M.cylinder((tcx, y_vip0 + h_vip + 6.8*SC, tcz), (tcx, y_vip0 + h_vip + 14.0*SC, tcz), 0.20*SC, 0.08*SC, 8, 'galv_steel')


def add_nordschleife_bridge(M, ctx, idx, width_m, clear_h_m, deck_h_m, rk_banner, with_glass=True, with_lights=False, lod='q'):
    """Iconic Nordschleife multi-layered steel-truss pedestrian/timing bridge (T13, Antoniusbuche, Doettinger Hoehe)."""
    is_q = (lod == 'q')
    idx = idx % ctx['n']; C, Z, tg, nr, B, halb, seite = ctx['C'], ctx['Z'], ctx['tg'], ctx['nr'], ctx['B'], ctx['halb'], ctx['seite']
    gcx, gcz = float(C[idx, 0]), float(C[idx, 1])
    tx, tz = float(tg[idx, 0]), float(tg[idx, 1])
    rx, rz = float(nr[idx, 0]), float(nr[idx, 1])
    y_cl = float(Z[idx]) + clear_h_m * SC
    lat_r = halb + (float(B[idx]) if seite > 0 else 0.0) + 5.8 * SC
    lat_l = halb + (float(B[idx]) if seite < 0 else 0.0) + 5.8 * SC
    cx_mid, cz_mid = gcx + rx * ((lat_r - lat_l) * 0.5), gcz + rz * ((lat_r - lat_l) * 0.5)
    span_u = lat_r + lat_l
    ux, uz = rx, rz  # +v = -tg (faces oncoming driver!)
    w_u, dh = width_m * SC, deck_h_m * SC

    # Twin architectural stair towers / truss legs grounded -4m into Eifel slopes
    for lat_p in (-lat_l, lat_r):
        px, pz = gcx + rx * lat_p, gcz + rz * lat_p
        yp = ctx['ground_y'](px, pz)
        if with_glass:
            M.box(px, yp - 4.0*SC, pz, ux, uz, 2.8*SC, max(2.8*SC, w_u*0.95), (y_cl + dh + 0.6*SC) - (yp - 4.0*SC),
                  'conc_wall', 'roof_slate', rk_front='galv_steel')
        else:
            M.box(px, yp - 3.0*SC, pz, ux, uz, 1.8*SC, 1.8*SC, 3.6*SC, 'conc_dark', 'conc_wall')
            for su in (-0.58*SC, 0.58*SC):
                for sv in (-0.58*SC, 0.58*SC):
                    M.cylinder((px + ux*su - tx*sv, yp + 0.4*SC, pz + uz*su - tz*sv),
                               (px + ux*su - tx*sv, y_cl + dh + 0.4*SC, pz + uz*su - tz*sv), 0.15*SC, 0.15*SC, 6, 'galv_steel')

    # Lower steel structural girder deck
    M.box(cx_mid, y_cl, cz_mid, ux, uz, span_u + 2.0*SC, w_u*1.06, dh*0.24, 'steel_dark', 'galv_steel', rk_bot='steel_dark')
    if with_glass:
        # Glazed central pedestrian gallery + architectural fascia bands top & bottom!
        M.box(cx_mid, y_cl + dh*0.24, cz_mid, ux, uz, span_u + 1.6*SC, w_u*0.92, dh*0.42, 'glass_vip', 'roof_slate', rk_front='glass_vip', rk_back='glass_vip')
        M.box(cx_mid - tx*(w_u*0.50), y_cl + dh*0.64, cz_mid - tz*(w_u*0.50), ux, uz, span_u + 1.8*SC, 0.25*SC, dh*0.42,
              'red_trim', 'roof_slate', rk_front=rk_banner)
        M.box(cx_mid + tx*(w_u*0.50), y_cl + dh*0.64, cz_mid + tz*(w_u*0.50), ux, uz, span_u + 1.8*SC, 0.25*SC, dh*0.42,
              'red_trim', 'roof_slate', rk_back=rk_banner)
        M.box(cx_mid, y_cl + dh*0.98, cz_mid, ux, uz, span_u + 2.2*SC, w_u*1.12, 0.35*SC, 'white_arch', 'roof_slate')
    else:
        M.box(cx_mid, y_cl + dh - 0.26*SC, cz_mid, ux, uz, span_u + 1.8*SC, w_u, 0.26*SC, 'galv_steel', 'roof_slate')
        M.box(cx_mid - tx*(w_u*0.52), y_cl + dh*0.18, cz_mid - tz*(w_u*0.52), ux, uz, span_u + 1.4*SC, 0.22*SC, dh*0.82,
              'steel_dark', 'white_arch', rk_front=rk_banner)
        M.box(cx_mid + tx*(w_u*0.52), y_cl + dh*0.18, cz_mid + tz*(w_u*0.52), ux, uz, span_u + 1.4*SC, 0.22*SC, dh*0.82,
              'steel_dark', 'white_arch', rk_back=rk_banner)

    if with_lights:
        for k_amp in range(-2, 3):
            ax, az = gcx + rx*(k_amp*1.85*SC) - tx*(w_u*0.55 + 0.45*SC), gcz + rz*(k_amp*1.85*SC) - tz*(w_u*0.55 + 0.45*SC)
            M.cylinder((ax, y_cl - 0.1*SC, az), (ax, y_cl + 0.4*SC, az), 0.07*SC, 0.07*SC, 6, 'galv_steel')
            M.box(ax, y_cl - 0.98*SC, az, ux, uz, 0.80*SC, 0.42*SC, 0.98*SC, 'steel_dark', 'steel_dark', rk_front='fia_lights')


def add_eifel_marshal_hut(M, ctx, idx, side_sg, lat_m, lod='q'):
    """Authentic pitched-roof Eifel Marshal Cabin grounded deep into Nordschleife embankments."""
    is_q = (lod == 'q')
    idx = idx % ctx['n']; C, nr = ctx['C'], ctx['nr']
    px, pz = float(C[idx, 0] + nr[idx, 0]*side_sg*lat_m*SC), float(C[idx, 1] + nr[idx, 1]*side_sg*lat_m*SC)
    if ctx['clearance_m'](px, pz)[0] < 6.5: return False
    fx, fz = float(-side_sg * nr[idx, 0]), float(-side_sg * nr[idx, 1]); ux, uz = fz, -fx
    y0 = ctx['ground_y'](px, pz)
    # Deep concrete slope foundation + white/yellow/red cabin + pitched dark-slate Eifel roof + flagpole
    M.box(px, y0 - 3.2*SC, pz, ux, uz, 3.6*SC, 2.8*SC, 3.8*SC, 'conc_dark', 'conc_wall')
    M.box(px, y0 + 0.6*SC, pz, ux, uz, 3.4*SC, 2.6*SC, 2.45*SC, 'marshal_eifel', 'roof_slate', rk_front='marshal_eifel')
    # Pitched dark Eifel slate overhang roof
    M.tilted_box(px + fx*(0.25*SC), y0 + 3.25*SC, pz + fz*(0.25*SC), ux, uz, 4.1*SC, 3.5*SC, 0.34*SC,
                 math.radians(8.0), 'roof_slate', rk_top='roof_slate', rk_bot='steel_dark')
    if is_q:
        M.cylinder((px + ux*1.55*SC, y0 + 3.1*SC, pz + uz*1.55*SC),
                   (px + ux*1.55*SC, y0 + 7.2*SC, pz + uz*1.55*SC), 0.06*SC, 0.04*SC, 6, 'galv_steel')
    return True


def add_grounded_sign(M, ctx, idx, side_sg, lat_m, w_m, h_m, bot_m, rk_front, single_post=False, lod='q'):
    is_q = (lod == 'q')
    idx = idx % ctx['n']; C, tg, nr = ctx['C'], ctx['tg'], ctx['nr']
    px, pz = float(C[idx, 0] + nr[idx, 0]*side_sg*lat_m*SC), float(C[idx, 1] + nr[idx, 1]*side_sg*lat_m*SC)
    if ctx['clearance_m'](px, pz)[0] < 3.4: return False
    ux, uz = float(nr[idx, 0]), float(nr[idx, 1]); tx, tz = float(tg[idx, 0]), float(tg[idx, 1])
    y0 = ctx['ground_y'](px, pz); z0 = y0 + bot_m*SC; w_u, h_u = w_m*SC, h_m*SC
    offs = (0.0,) if single_post else (-w_u*0.34, w_u*0.34)
    for off in offs:
        sx, sz = px + ux*off + tx*(0.10*SC), pz + uz*off + tz*(0.10*SC)
        M.cylinder((sx, y0 - 2.0*SC, sz), (sx, z0 + h_u*0.88, sz), 0.055*SC, 0.055*SC, 8 if is_q else 6, 'galv_steel')
    M.box(px, z0, pz, ux, uz, w_u, 0.07*SC, h_u, 'galv_steel', 'galv_steel', rk_front=rk_front, rk_back='galv_steel')
    return True


# =============================================================================
# 5. PENIBLE nordschleife.json KERB, PIT MARKINGS & RUNOFF AUDIT
# =============================================================================
def gauss1d_wrap(arr, sigma):
    r = max(1, int(math.ceil(sigma * 3.0)))
    x = np.arange(-r, r + 1, dtype=np.float64)
    k = np.exp(-0.5 * (x / sigma) ** 2); k /= k.sum()
    return np.convolve(np.concatenate([arr[-r:], arr, arr[:r]]), k, mode='valid')


def subdivide_tris_max_edge(tri_flat, max_edge_u):
    t = np.asarray(tri_flat, float).reshape(-1, 3, 2); out = []
    def rec(a, b, c, depth=0):
        if max(math.hypot(b[0]-a[0], b[1]-a[1]), math.hypot(c[0]-b[0], c[1]-b[1]), math.hypot(a[0]-c[0], a[1]-c[1])) <= max_edge_u or depth >= 2:
            out.extend([round(a[0], 1), round(a[1], 1), round(b[0], 1), round(b[1], 1), round(c[0], 1), round(c[1], 1)]); return
        ab, bc, ca = ((a[0]+b[0])*0.5, (a[1]+b[1])*0.5), ((b[0]+c[0])*0.5, (b[1]+c[1])*0.5), ((c[0]+a[0])*0.5, (c[1]+a[1])*0.5)
        rec(a, ab, ca, depth+1); rec(ab, b, bc, depth+1); rec(ca, bc, c, depth+1); rec(ab, bc, ca, depth+1)
    for q in t: rec(tuple(q[0]), tuple(q[1]), tuple(q[2]))
    return out


def upgrade_track_json(nj, ctx):
    C, tg, nr, B, n, halb, seite = ctx['C'], ctx['tg'], ctx['nr'], ctx['B'], ctx['n'], ctx['halb'], ctx['seite']
    ds_m = np.hypot(*(np.roll(C, -1, axis=0) - C).T) / SC
    th = np.unwrap(np.arctan2(tg[:, 1], tg[:, 0]))
    kap = gauss1d_wrap(np.gradient(th) / np.maximum(0.2, ds_m), 5.5)

    # Karussell & Kleines Karussell concrete bowl spans (NEVER put kerbs inside the concrete bowls!)
    bank_sonder = nj.get('bankSonder') or [[5192, 5259, 18.0, -1, 0.56], [7358, 7425, 13.0, -1, 0.52]]
    in_kar = np.zeros(n, dtype=bool)
    for sp in bank_sonder:
        i0, i1 = int(sp[0]) % n, int(sp[1]) % n
        for k_ in range((i1 - i0) % n + 1):
            in_kar[(i0 + k_) % n] = True

    # ---- A. PENIBLE ZERO-OVERLAP FLUSH HIGH RED-WHITE EIFEL KERBS (markierungen) ----
    KAPS = 1.0 / 195.0
    kurven = []
    i = 0
    while i < n:
        if abs(kap[i]) > KAPS:
            sg_k = 1 if kap[i] > 0 else -1
            j = i
            while j + 1 < n and kap[j + 1] * sg_k > KAPS:
                j += 1
            if (j - i) * ds_m.mean() >= 20.0:
                kurven.append((i, j, sg_k))
            i = j + 1
        else:
            i += 1

    used_kerb = {1: np.zeros(n, dtype=bool), -1: np.zeros(n, dtype=bool)}

    def kerb_pts(i0, i1, sg_k, lat_u):
        out_p = []
        for k_ in range(i0, i1 + 1, 2):
            km = k_ % n
            if sg_k == seite and B[km] > 0.35:
                continue
            if in_kar[km] or used_kerb[sg_k][km]:
                continue
            used_kerb[sg_k][km] = True
            q = C[km] + nr[km] * (sg_k * lat_u)
            out_p.append([round(float(q[0]), 1), round(float(q[1]), 1)])
        return out_p

    KERB_ROT = [0.72, 0.14, 0.12]
    KERB_WEISS = [0.88, 0.87, 0.83]
    kerb_lat = halb + 1.16  # width 1.92 -> covers [halb + 0.20 .. halb + 2.12], flush with kw=2.2!
    mk = []

    # 1. Explicit authentic Caracciola-Karussell & Kleines Karussell approach/exit kerbs FIRST (priority!)
    for (k0, k1, sk) in [
        (5150, 5191, -1), (5162, 5191, 1),
        (5260, 5306, -1), (5260, 5298, 1),
        (7326, 7357, -1), (7426, 7462, -1),
    ]:
        zp = kerb_pts(k0, k1, sk, kerb_lat)
        if len(zp) > 3:
            mk.append({'b': 1.92, 'farbe': KERB_ROT, 'farbe2': KERB_WEISS, 'streifen': 1.80, 'pts': zp})

    # 2. Every corner across all 20.7 km: flush inner apex curb + outer exit curb (plus entry curb on sharp braking corners!)
    for (i0, i1, sg_k) in kurven:
        L_k = i1 - i0
        maxk = float(np.abs(kap[i0:i1 + 1]).max())
        spans = [(sg_k, 0.10, 0.90, 0)]
        if maxk > 1.0 / 120.0:
            spans.append((-sg_k, 0.58, 1.0, 8))
        if maxk > 1.0 / 56.0:
            spans.append((-sg_k, -0.14, 0.10, 0))
        for sk, a0, a1, extra in spans:
            zp = kerb_pts(int(i0 + L_k * a0), int(i0 + L_k * a1) + extra, sk, kerb_lat)
            if len(zp) > 3:
                mk.append({'b': 1.92, 'farbe': KERB_ROT, 'farbe2': KERB_WEISS, 'streifen': 1.80, 'pts': zp})

    # ---- B. CRISP T13 PIT LANE MARKINGS (RIGHT SIDE, seite = +1!) ----
    pit_nz = np.where(B > 0.2)[0]
    ip0, ip1 = int(pit_nz[0]), int(pit_nz[-1])

    def line_pts(i0, i1, lat_fn, step=2):
        out_p = []
        span = (i1 - i0) % n
        for k in range(0, span + 1, step):
            km = (i0 + k) % n
            q = C[km] + nr[km] * lat_fn(km)
            out_p.append([round(float(q[0]), 1), round(float(q[1]), 1)])
        return out_p

    # Pit-entry & pit-exit solid white blend lines (right side +nr)
    mk.append({'b': 0.34, 'farbe': [0.94, 0.94, 0.91],
               'pts': line_pts(ip0 - 20, ip0 + 14, lambda k: +(halb + max(0.0, B[k]*0.22) + 0.35), step=2)})
    mk.append({'b': 0.34, 'farbe': [0.94, 0.94, 0.91],
               'pts': line_pts(ip1 - 10, (ip1 + 26) % n, lambda k: +(halb + max(0.0, B[k]*0.22) + 0.35), step=2)})
    # Dashed pit fast-lane / working-lane separator
    mk.append({'b': 0.26, 'farbe': [0.93, 0.93, 0.90], 'strich': [3.0, 2.6],
               'pts': line_pts(ip0 + 10, ip1 - 10, lambda k: +(halb + B[k]*0.60), step=2)})
    # 8 crisp T13 pit-box stalls
    for bi, fidx in enumerate(np.linspace(ip0 + 14, ip1 - 14, 8)):
        ii = int(round(fidx)) % n
        lat_in, lat_out = +(halb + B[ii]*0.62), +(halb + B[ii] - 0.55)
        p_c, t_v, n_v, hl = C[ii], tg[ii], nr[ii], 2.2 * SC
        pts_box = [p_c + n_v*lat_out - t_v*hl, p_c + n_v*lat_in - t_v*hl, p_c + n_v*lat_in + t_v*hl, p_c + n_v*lat_out + t_v*hl]
        mk.append({'b': 0.22, 'farbe': [0.93, 0.93, 0.90] if (bi % 2 == 0) else [0.80, 0.14, 0.12],
                   'pts': [[round(float(q[0]), 1), round(float(q[1]), 1)] for q in pts_box]})

    # Painted T13 pit-wall gore chevrons (flaechen)
    flaechen = []
    steg_pts = (nj.get('steg') or {}).get('pts') or []
    if len(steg_pts) >= 4:
        gore = []
        for (pa, pb) in ((np.array(steg_pts[0]), np.array(steg_pts[1])), (np.array(steg_pts[-1]), np.array(steg_pts[-2]))):
            d_v = pa - pb; d_v /= (np.linalg.norm(d_v) + 1e-12)
            perp = np.array([-d_v[1], d_v[0]])
            tip = pa + d_v * (4.8 * SC); wL, wR = pa + perp * 1.15, pa - perp * 1.15
            gore.append([round(float(wL[0]), 1), round(float(wL[1]), 1), round(float(wR[0]), 1), round(float(wR[1]), 1),
                         round(float(tip[0]), 1), round(float(tip[1]), 1)])
        flaechen.append({'farbe': [0.93, 0.93, 0.90], 'dreiecke': gore})

    # ---- C. SUBDIVIDE COARSE BELAG RUNOFF TRIANGLES (>18m edges) FOR SMOOTH EIFEL HILLS ----
    new_belag = []
    for bel in nj.get('belag') or []:
        nb = dict(bel)
        nb['tri'] = subdivide_tris_max_edge(bel.get('tri') or [], 18.0 * SC)
        new_belag.append(nb)

    nj['belag'] = new_belag
    nj['markierungen'] = mk
    nj['flaechen'] = flaechen
    nj.setdefault('echt', {})['v'] = '2.1.45'
    nj['echt']['randsteine'] = 'v2.1.45: Ueberlappungsfreie buendige Eifel-Randsteine (20,7 km) + Karussell + T13 Boxenmarkierungen'
    print(f'  nordschleife.json: kerbs={sum(1 for x in mk if x.get("streifen"))}, total_markierungen={len(mk)}, flaechen={len(flaechen)}')


# =============================================================================
# 6. SURGICAL SZENE.BIN UPGRADE FOR NORDSCHLEIFE (FAST & LEAN!)
# =============================================================================
def strip_and_upgrade_szene(nj, ctx):
    sj_path = os.path.join(NDIR, 'szene.json')
    sb_path = os.path.join(NDIR, 'szene.bin')
    meta = json.load(open(sj_path, encoding='utf-8'))
    raw = open(sb_path, 'rb').read()
    nv, ni = int(meta['ecken']), int(meta['indizes'])
    V_old = np.frombuffer(raw, dtype='<f4', count=nv * 8).reshape(nv, 8)
    I_old = np.frombuffer(raw, dtype='<u2', offset=nv * 32, count=ni).astype(np.int64)

    C, tg, nr, n = ctx['C'], ctx['tg'], ctx['nr'], ctx['n']
    p0_sf, t0_sf, n0_sf = C[0], tg[0], nr[0]
    p_ant = C[8298]   # Antoniusbuche bridge
    p_tfg = C[8073]   # Doettinger Hoehe TF gantry

    # Collect existing props_v37_q sign positions so we never duplicate a brake board within 18m!
    existing_v37_pts = []

    old_texs = list(meta.get('texturen') or [])
    tex_remap, new_texs = {}, []
    for ti, td in enumerate(old_texs):
        if td.get('datei') == ATLAS_NAME:
            continue
        tex_remap[ti] = len(new_texs)
        new_texs.append(td)
    aaa_tex_idx = len(new_texs)
    new_texs.append({'datei': ATLAS_NAME, 'wdh': False})

    out_V, out_I, out_teile = [], [], []
    tri_counts = {'q': 0, 'p': 0}
    e_cursor = i_cursor = stripped_total = 0

    for t in meta.get('teile') or []:
        nm = t.get('name', '')
        if nm.startswith('v2145_'):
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
        ax, az = cen[:, 0], cen[:, 2]

        if nm == 'props_v37_q':
            existing_v37_pts.append(cen[::12, [0, 2]])

        drop = np.zeros(len(fidx), dtype=bool)
        if nm.startswith('lm_hero'):
            # Strip ONLY the skewed Bruennchen_Stand at (5506, +2955) [note bl_y=-mz -> map_z=+2955? Wait: phase5 passed br_mx=5506, br_mz=-2955 -> app_z=-2955!]
            drop |= np.hypot(ax - 5506.0, az - (-2955.0)) < 32.0 * SC
        elif not nm.startswith('props_v37'):
            # Strip crude old T13 grandstand/pit/gantry boxes & old boxy Antoniusbuche/Doettinger bridges from tex_0..tex_8
            dx, dz = ax - p0_sf[0], az - p0_sf[1]
            s_m = (dx * t0_sf[0] + dz * t0_sf[1]) / SC
            lat_m = (dx * n0_sf[0] + dz * n0_sf[1]) / SC
            # Old T13 grandstand (left), pit box (right), S/F gantry
            drop |= (s_m >= -132.0) & (s_m <= 20.0) & (lat_m >= -34.0) & (lat_m <= 48.0)
            # Old Antoniusbuche & Doettinger Hoehe boxy bridges
            drop |= np.hypot(ax - p_ant[0], az - p_ant[1]) < 24.0 * SC
            drop |= np.hypot(ax - p_tfg[0], az - p_tfg[1]) < 22.0 * SC

        stripped_total += int(drop.sum())
        kept_f = fidx[~drop]
        if len(kept_f) == 0:
            continue
        uverts, inv = np.unique(kept_f.reshape(-1), return_inverse=True)
        vc, ic = vsub[uverts].astype('<f4'), inv.astype('<u2')
        out_V.append(vc); out_I.append(ic)
        out_teile.append({'name': nm, 'variante': int(t.get('variante', 0)), 'tex': tex_remap[old_ti],
                          'ecke0': e_cursor, 'ecken': int(len(vc)), 'index0': i_cursor, 'indizes': int(len(ic)), 'stufe': st})
        e_cursor += len(vc); i_cursor += len(ic)
        if st in tri_counts: tri_counts[st] += len(ic) // 3

    v37_arr = np.vstack(existing_v37_pts) if existing_v37_pts else np.zeros((0, 2))
    print(f'  Stripped {stripped_total} old/boxy/skewed faces from Nordschleife szene.bin (preserving Burg Nuerburg, GP skyline, Karussell camp & v37 props)')

    ds_m = np.hypot(*(np.roll(C, -1, axis=0) - C).T) / SC
    s_m = np.r_[0.0, np.cumsum(ds_m[:-1])]
    seg_m = float(ds_m.mean())

    # Exact curvature for choosing outside side of braking corners
    th = np.unwrap(np.arctan2(tg[:, 1], tg[:, 0]))
    kap = gauss1d_wrap(np.gradient(th) / np.maximum(0.2, ds_m), 6.0)

    prop_stats = {}
    for lod in ('q', 'p'):
        M = MeshAAA()
        # 1. Upgraded Tribuene 13 (left of Start/Finish, 58m long, 100% clear of gravel trap, facing RIGHT onto T13 straight!)
        i_t13 = int(round((n - 40.0 / seg_m) % n))
        add_t13_grandstand(M, ctx, i_t13, -1, 21.5, 58.0, 13.0, 11.8, with_roof=True, lod=lod)
        # 2. Upgraded T13 Pit & Race Control Complex (right of T13 pit bay, 76m long, 10 recessed garage bays!)
        i_pit = int(round((n - 86.0 / seg_m) % n))
        add_t13_pit_complex(M, ctx, i_pit, +1, 30.5, length_m=76.0, depth_m=12.5, n_bays=10, lod=lod)
        # 3. Upgraded T13 Start/Finish Open Steel Space-Frame Gantry Bridge + 5 FIA Start Light Pods
        add_nordschleife_bridge(M, ctx, int(round(8.0 / seg_m)), width_m=1.8, clear_h_m=6.6, deck_h_m=1.85,
                                rk_banner='gantry_t13', with_glass=False, with_lights=True, lod=lod)
        # 4. Upgraded Iconic Antoniusbuche Glazed Steel-Truss Pedestrian Bridge (Doettinger Hoehe!)
        add_nordschleife_bridge(M, ctx, 8298, width_m=3.6, clear_h_m=6.9, deck_h_m=3.1,
                                rk_banner='gantry_bridge', with_glass=True, with_lights=False, lod=lod)
        # 5. Upgraded Doettinger Hoehe Touristenfahrten Timing Gantry Bridge!
        add_nordschleife_bridge(M, ctx, 8073, width_m=1.7, clear_h_m=6.7, deck_h_m=1.65,
                                rk_banner='gantry_t13', with_glass=False, with_lights=False, lod=lod)
        # 6. Properly Track-Facing Bruennchen Spectator Viewing Terrace (replaces skewed stand!)
        add_t13_grandstand(M, ctx, 6575, +1, 26.0, 44.0, 10.5, 7.6, with_roof=False, lod=lod)

        # 7. 13 Iconic Eifel Sector Marshal Huts (Hatzenbach, Flugplatz, Schwedenkreuz, Aremberg, Adenauer Forst,
        #    Breidscheid, Bergwerk, Karussell, Hohe Acht, Bruennchen, Pflanzgarten, Schwalbenschwanz, Galgenkopf)
        sector_marshals = [
            ( 496, +1, 14.0),   # Hatzenbach
            (1106, +1, 14.5),   # Flugplatz
            (1502, -1, 14.5),   # Schwedenkreuz
            (1988, -1, 15.5),   # Aremberg
            (2424, +1, 14.5),   # Adenauer Forst
            (3440, -1, 15.0),   # Breidscheid
            (4050, +1, 15.0),   # Bergwerk
            (5225, +1, 16.0),   # Caracciola-Karussell outer
            (5563, -1, 15.0),   # Hohe Acht
            (6590, +1, 16.5),   # Bruennchen
            (6932, +1, 15.5),   # Pflanzgarten
            (7560, -1, 15.0),   # Schwalbenschwanz
            (7770, +1, 15.0),   # Galgenkopf
        ]
        n_mh = sum(1 for ki, (mi, sg, lm) in enumerate(sector_marshals)
                   if not (lod == 'p' and ki % 2 == 1) and add_eifel_marshal_hut(M, ctx, mi, sg, lm, lod=lod))

        # 8. ALL 20 Iconic Yellow/White Nordschleife Kilometer Markers ('1 km' .. '20 km')!
        n_km = 0
        for km_i in range(1, 21):
            if lod == 'p' and km_i % 2 == 0:
                continue
            target_m = km_i * 1000.0
            ik = int(np.argmin(np.abs(s_m - target_m)))
            # Place cleanly on right roadside behind Armco (switch to left if inside Karussell/pit)
            sg_km = 1 if (ctx['B'][ik] < 0.5) else -1
            if add_grounded_sign(M, ctx, ik, sg_km, 11.2, 1.05, 1.32, 1.05, f'km_{km_i:02d}', single_post=True, lod=lod):
                n_km += 1

        # 9. Guaranteed Grounded Twin-Post 150 / 100 / 50 Braking Distance Boards at Key Famous Nordschleife Corners!
        #    (Aremberg, Adenauer Forst, Wehrseifen, Bergwerk, Karussell, Hohe Acht, Bruennchen, Pflanzgarten, Schwalbenschwanz, Tiergarten)
        key_braking_sectors = [1988, 2424, 3312, 4050, 5192, 5563, 6618, 6932, 7560, 8821]
        n_bb = 0
        if lod == 'q':
            for center_i in key_braking_sectors:
                # Find sharp curvature peak within +-70 indices of sector coordinate
                win = np.arange(center_i - 55, center_i + 55) % n
                apex_i = int(win[int(np.argmax(np.abs(kap[win])))])
                sg_out = -1 if kap[apex_i] > 0 else 1
                for dist_m, rk in ((150.0, 'brake_150'), (100.0, 'brake_100'), (50.0, 'brake_50')):
                    ib = int(round(apex_i - dist_m / seg_m)) % n
                    px = float(C[ib, 0] + nr[ib, 0] * sg_out * 11.4 * SC)
                    pz = float(C[ib, 1] + nr[ib, 1] * sg_out * 11.4 * SC)
                    # Skip if an existing v37 sign is already right here within 18m!
                    if len(v37_arr) and ((v37_arr[:, 0] - px)**2 + (v37_arr[:, 1] - pz)**2).min() < (18.0 * SC)**2:
                        continue
                    if add_grounded_sign(M, ctx, ib, sg_out, 11.4, 1.22, 1.18, 1.05, rk, single_post=False, lod=lod):
                        n_bb += 1

        chunks = M.pack_chunks(max_verts=52000)
        for ci, (vc, ic) in enumerate(chunks):
            out_V.append(vc); out_I.append(ic)
            out_teile.append({'name': f'v2145_{lod}' if ci == 0 else f'v2145_{lod}_{ci}', 'variante': 0, 'tex': aaa_tex_idx,
                              'ecke0': e_cursor, 'ecken': int(len(vc)), 'index0': i_cursor, 'indizes': int(len(ic)), 'stufe': lod})
            e_cursor += len(vc); i_cursor += len(ic)
            tri_counts[lod] += len(ic) // 3
        if lod == 'q':
            prop_stats = {'marshal_huts': n_mh, 'km_markers': n_km, 'added_brake_boards': n_bb, 'aaa_tris_q': len(M.tris)}

    E_bin = np.concatenate(out_V, axis=0).astype('<f4')
    I_bin = np.concatenate(out_I, axis=0).astype('<u2')
    with open(sb_path, 'wb') as f:
        f.write(E_bin.tobytes()); f.write(I_bin.tobytes())

    meta['texturen'] = new_texs
    meta['teile'] = out_teile
    meta['ecken'] = int(len(E_bin))
    meta['indizes'] = int(len(I_bin))
    meta['dreiecke'] = tri_counts
    json.dump(meta, open(sj_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(f'  Exported Nordschleife szene.bin ({os.path.getsize(sb_path)/1024:.1f} KB) | dreiecke={tri_counts} | teile={len(out_teile)} | props={prop_stats}')


def main():
    print('=== OmegaSim v2.1.45: NUERBURGRING NORDSCHLEIFE Photorealistic AAA Overhaul ===')
    build_atlas()
    nj = json.load(open(NJ_PATH, encoding='utf-8'))
    ctx = build_terrain_ctx(nj)
    upgrade_track_json(nj, ctx)
    json.dump(nj, open(NJ_PATH, 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
    print(f'  Saved {NJ_PATH} ({os.path.getsize(NJ_PATH)/1024:.1f} KB)')
    strip_and_upgrade_szene(nj, ctx)
    print('=== NORDSCHLEIFE OVERHAUL COMPLETE ===')


if __name__ == '__main__':
    main()
