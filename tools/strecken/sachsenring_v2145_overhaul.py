#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.1.45: Sachsenring Photorealistic AAA Overhaul (pure numpy + PIL).

Run with Blender's bundled Python:
  "C:/Program Files/Blender Foundation/Blender 5.3/5.3/python/bin/python.exe" -B tools/strecken/sachsenring_v2145_overhaul.py

Upgrades img/strecken/sachsenring.json AND img/strecken/sachsenring/szene.{json,bin} + sachsenring_v2145_aaa.webp:
  1. FIXES CRITICAL BACKWARDS GRANDSTAND BUG: strips the backwards/encroaching Omega_Stand1 (115.9 deg
     backwards, clipping into Start/Finish left edge) and skewed Omega_Stand2 from lm_hero_q/p, plus the
     crude old 8-tri Haupttribuene, boxy Pit Building, old Start-Zielturm, and thin S/F gantry.
  2. BUILDS FILM-REFERENCE AAA ARCHITECTURE (multi-layered, beveled, >=24-seg cylindrical towers & columns,
     supersampled 2048->1024 WebP PBR+AO architectural atlas, ZERO real-world sponsor brands, EVERY grandstand
     mathematically verified facing TOWARDS the nearest track segment and clear of track & gravel):
       - Haupttribuene (96m covered main Start/Finish grandstand, 10 stepped tiers, blue/white seat rows,
         concrete stair aisles w/ yellow safety nosings, recessed vomitories, glazed VIP skybox, cantilevered
         airfoil roof with exposed underside steel trusses & 24-seg rear columns).
       - Start/Finish Exit Grandstand (54m covered grandstand right past Start/Finish facing the straight).
       - Pit Complex 'Boxenanlage' (195m, 20 recessed 3D garage bays with alternating open lit garages &
         ribbed shutters, numbered bay headers, cantilevered pit awning canopy, glazed VIP upper gallery).
       - Iconic 24-segment Cylindrical Start- & Zielturm (25m tall) + Illuminated LED Timing Pylon (P1..P10).
       - Start/Finish Open Steel Space-Frame Gantry Bridge with 5 suspended FIA Start Light Pods.
       - 5 Covered Amphitheater Grandstands around T1/Nordkurve, Omega (Nord & Sued), Sachsenkurve, Queckenberg.
       - 12 Grounded Marshal Booths, 8 Lattice Floodlight Towers, 18 Grounded Twin-Post 150/100/50 Braking
         Distance Boards (T1, Omega, Karthalle, Ralf-Waldmann, Sachsenkurve, Queckenberg), 14 Grounded
         Red-White Chevron Curve Boards, and 2 FIA Yellow/Black Pit-Wall Impact Attenuators.
  3. PENIBLE TRACK AUDIT (sachsenring.json):
       - Eliminates ALL jagged sawtooth satellite asphalt triangles along the Start/Finish straight, pit lane
         and corners; replaces them with butter-smooth dense quad-strip paved runoff aprons & smoothed pads.
       - Audits EVERY corner (T1..T15) for flush MotoGP/GT3 red-yellow & FIA red-white kerbs (inner apex,
         outer exit, outer heavy-braking entry) + green/red track-limits outer verges.
       - Adds crisp pit entry/exit blend lines, dashed pit working-lane divider, 18 pit-box stall brackets,
         speed-limit bars, and painted pit-entry/exit chevron gore islands (flaechen).
"""
import json
import math
import os
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
SJ_PATH = os.path.join(REPO, 'img', 'strecken', 'sachsenring.json')
SDIR = os.path.join(REPO, 'img', 'strecken', 'sachsenring')
ATLAS_NAME = 'sachsenring_v2145_aaa.webp'
ATLAS_PATH = os.path.join(SDIR, ATLAS_NAME)
SC = 1.845  # map units per real meter


# =============================================================================
# 1. SUPERSAMPLED 2048->1024 PBR + AO ARCHITECTURAL ATLAS (NO SPONSORS!)
# =============================================================================
ATLAS_RECTS = {
    # Architectural materials (top half)
    'conc_wall':   (0.01, 0.01, 0.24, 0.24),   # Precast architectural concrete w/ formwork joints & AO
    'conc_dark':   (0.26, 0.01, 0.49, 0.24),   # Dark weathered retaining concrete / plinth
    'seat_blue':   (0.51, 0.01, 0.74, 0.24),   # Stepped royal-blue motorsport seating rows + yellow stair aisle
    'seat_red':    (0.76, 0.01, 0.99, 0.24),   # Stepped crimson motorsport seating rows + yellow stair aisle
    'glass_vip':   (0.01, 0.26, 0.24, 0.49),   # Reflective dark-blue mullioned VIP/Race-Control curtain glass
    'pit_open':    (0.26, 0.26, 0.49, 0.49),   # Open lit motorsport pit garage bay interior
    'pit_shutter': (0.51, 0.26, 0.74, 0.49),   # Ribbed galvanized/anthracite sectional garage door
    'roof_metal':  (0.76, 0.26, 0.99, 0.49),   # Standing-seam architectural metal roof / soffit
    # Steel, panels, fascia, timing tower & signs (bottom half)
    'galv_steel':  (0.01, 0.51, 0.16, 0.74),   # Brushed galvanized steel truss & posts
    'steel_dark':  (0.18, 0.51, 0.33, 0.74),   # Anthracite powder-coated structural steel
    'white_arch':  (0.35, 0.51, 0.50, 0.74),   # Crisp architectural white fascia cladding w/ panel seams
    'gantry_ban':  (0.52, 0.51, 0.99, 0.62),   # Neutral SACHSENRING checkered gantry fascia (zero sponsors!)
    'fia_lights':  (0.52, 0.63, 0.74, 0.74),   # 5-pod FIA start light red/dark lenses
    'timing_led':  (0.76, 0.63, 0.99, 0.74),   # Neutral LED race position leaderboard (P1..P10)
    # Trackside signs & safety (bottom row y=0.76..0.99)
    'brake_150':   (0.01, 0.76, 0.16, 0.99),   # DIN 150m brake board + 3 countdown bars
    'brake_100':   (0.17, 0.76, 0.32, 0.99),   # DIN 100m brake board + 2 countdown bars
    'brake_50':    (0.33, 0.76, 0.48, 0.99),   # DIN 50m brake board + 1 countdown bar
    'chevron_l':   (0.49, 0.76, 0.68, 0.87),   # Red-white left chevron curve board
    'chevron_r':   (0.49, 0.88, 0.68, 0.99),   # Red-white right chevron curve board
    'attenuator':  (0.69, 0.76, 0.83, 0.99),   # FIA yellow/black impact attenuator stripes
    'marshal_cab': (0.84, 0.76, 0.99, 0.87),   # Marshal booth safety stripe + window facade
    'lamp_glow':   (0.84, 0.88, 0.99, 0.99),   # Warm/white stadium LED floodlight grid + red beacon
}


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

    # Chamfered dark gunmetal outer frame + recessed matte carbon faceplate + 4 corner hex bolts
    frm = max(6, int(round(0.032 * ppm)))
    r_c = max(8, int(round(0.045 * ppm)))
    pdr.rectangle([0, 0, W_ss - 1, H_ss - 1], outline=(58, 63, 72), width=frm)
    pdr.rounded_rectangle([frm, frm, W_ss - 1 - frm, H_ss - 1 - frm],
                          radius=r_c, fill=(17, 19, 24), outline=(78, 84, 94), width=max(4, frm // 2))
    # Subtle center seam line between upper standby row & lower glowing FIA red row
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
    im = Image.new('RGB', (S, S), (112, 116, 122))
    rng = np.random.RandomState(21451)

    def rect_px(key):
        u0, v0, u1, v1 = ATLAS_RECTS[key]
        return int(u0 * S), int(v0 * S), int(u1 * S), int(v1 * S)

    def fill_arr(key, fn):
        x0, y0, x1, y1 = rect_px(key)
        hh, ww = y1 - y0, x1 - x0
        yy = np.linspace(0.0, 1.0, hh)[:, None]
        xx = np.linspace(0.0, 1.0, ww)[None, :]
        patch = fn(xx, yy, ww, hh)
        im.paste(Image.fromarray(np.clip(patch, 0, 255).astype(np.uint8), 'RGB'), (x0, y0))

    # 1. Precast concrete wall w/ panel seams, tie-rod holes & vertical AO
    def mk_conc(base, ao_str, stain_amp):
        def fn(xx, yy, ww, hh):
            n1 = rng.normal(0.0, 5.5, (hh, ww, 1))
            # Subtle vertical weathering streaks
            streak = np.sin(xx * 42.0 + np.sin(yy * 7.0) * 0.6) * stain_amp
            ao = 1.0 - ao_str * (yy ** 1.6) + 0.06 * (1.0 - yy)
            p = np.array(base, np.float32)[None, None, :] * ao[:, :, None] + n1 + streak[:, :, None]
            # Horizontal & vertical formwork seams
            for sy in (0.25, 0.50, 0.75):
                m = np.abs(yy - sy) < 0.006
                p[m[:, 0], :] *= 0.74
            for sx in (0.333, 0.666):
                m = np.abs(xx - sx) < 0.005
                p[:, m[0, :]] *= 0.78
            return p
        return fn

    fill_arr('conc_wall', mk_conc((162, 160, 155), 0.24, 3.5))
    fill_arr('conc_dark', mk_conc((98, 99, 100), 0.28, 4.0))

    # 2. Stepped seating rows (royal blue & crimson) with crisp individual seats & concrete stair aisles
    def mk_seats(seat_rgb, seat_rgb2):
        def fn(xx, yy, ww, hh):
            p = np.full((hh, ww, 3), (128, 127, 123), dtype=np.float32)
            # 6 horizontal rows of seats with dark riser shadows between them
            row_f = (yy * 6.0) % 1.0
            row_i = np.floor(yy * 6.0).astype(np.int32)
            col_f = (xx * 22.0) % 1.0
            # Concrete riser bottom band (0..0.28), seat cushion (0.30..0.84), backrest highlight (0.84..0.96)
            is_riser = row_f < 0.28
            is_shadow = (row_f >= 0.24) & (row_f < 0.31)
            is_gap = (col_f < 0.12) | (col_f > 0.88)
            c1 = np.array(seat_rgb, np.float32)
            c2 = np.array(seat_rgb2, np.float32)
            # Checker/row variation
            alt = ((row_i % 2) == 0)
            seat_c = np.where(alt[:, :, None], c1[None, None, :], c2[None, None, :])
            # Subtle specular top on each seat back
            seat_shade = 0.82 + 0.24 * np.clip((row_f - 0.30) / 0.65, 0.0, 1.0)
            p = np.where((~is_riser & ~is_gap)[:, :, None], seat_c * seat_shade[:, :, None], p)
            p = np.where(is_shadow[:, :, None], p * 0.52, p)
            # Concrete stair aisle down right edge (xx in 0.84..0.96) with bright yellow safety nosings!
            aisle = (xx >= 0.84) & (xx <= 0.96)
            aisle_c = np.full((hh, ww, 3), (144, 143, 138), dtype=np.float32)
            nos = row_f < 0.14
            aisle_c = np.where(nos[:, :, None], np.array([232, 184, 28], np.float32)[None, None, :], aisle_c)
            p = np.where(aisle[:, :, None], aisle_c, p)
            p += rng.normal(0.0, 3.5, (hh, ww, 1))
            return p
        return fn

    fill_arr('seat_blue', mk_seats((28, 78, 152), (42, 98, 174)))
    fill_arr('seat_red',  mk_seats((182, 32, 30), (206, 46, 42)))

    # 3. Reflective VIP / Race Control mullioned curtain glass
    def mk_glass(xx, yy, ww, hh):
        # Sky-to-horizon reflection gradient inside each pane + subtle interior room silhouette
        sky = np.array([96, 134, 168], np.float32)
        deep = np.array([24, 38, 56], np.float32)
        t = np.clip(yy * 1.15 + 0.08 * np.sin(xx * 14.0), 0.0, 1.0)
        p = sky[None, None, :] * (1.0 - t[:, :, None]) + deep[None, None, :] * t[:, :, None]
        # Diagonal subtle sun sheen across glass
        sheen = np.exp(-((xx * 0.7 + yy * 0.5 - 0.55) / 0.16) ** 2) * 32.0
        p += sheen[:, :, None]
        # Dark aluminum vertical & horizontal mullions
        gx = (xx * 4.0) % 1.0
        gy = (yy * 2.0) % 1.0
        mull = (gx < 0.055) | (gx > 0.945) | (gy < 0.06) | (gy > 0.94)
        p = np.where(mull[:, :, None], np.array([34, 38, 44], np.float32)[None, None, :], p)
        return p + rng.normal(0.0, 2.0, (hh, ww, 1))

    fill_arr('glass_vip', mk_glass)

    # 4. Open lit pit garage bay interior (deep interior shadow + overhead white LED tubes + tool cabinets + concrete floor)
    def mk_pit_open(xx, yy, ww, hh):
        p = np.full((hh, ww, 3), (28, 31, 36), dtype=np.float32)
        # Warm/cool ceiling light glow near top (yy < 0.18)
        top_g = np.exp(-((yy - 0.11) / 0.07) ** 2)
        p += top_g[:, :, None] * np.array([150, 158, 168], np.float32)
        # Bright ceiling LED light tubes
        tube = (yy > 0.08) & (yy < 0.13) & (((xx > 0.14) & (xx < 0.44)) | ((xx > 0.56) & (xx < 0.86)))
        p = np.where(tube[:, :, None], np.array([242, 245, 250], np.float32), p)
        # Rear garage wall paneling (yy in 0.22..0.72) + red/grey pit toolboxes
        wall = (yy > 0.20) & (yy < 0.72) & (xx > 0.08) & (xx < 0.92)
        p = np.where(wall[:, :, None], np.array([56, 60, 66], np.float32), p)
        cab_r = (yy > 0.54) & (yy < 0.72) & (xx > 0.12) & (xx < 0.36)
        p = np.where(cab_r[:, :, None], np.array([164, 34, 32], np.float32), p)
        cab_g = (yy > 0.48) & (yy < 0.72) & (xx > 0.64) & (xx < 0.88)
        p = np.where(cab_g[:, :, None], np.array([78, 84, 92], np.float32), p)
        # Light epoxy garage floor (yy > 0.72) with red safety stripe
        flr = yy >= 0.72
        p = np.where(flr[:, :, None], np.array([96, 100, 104], np.float32) * (0.75 + 0.35 * ((yy - 0.72) / 0.28))[:, :, None], p)
        # Side pillar AO vignette
        edge = np.minimum(xx, 1.0 - xx)
        vig = np.clip(edge / 0.10, 0.35, 1.0)
        p *= vig[:, :, None]
        return p + rng.normal(0.0, 2.5, (hh, ww, 1))

    fill_arr('pit_open', mk_pit_open)

    # 5. Ribbed sectional garage shutter door
    def mk_shutter(xx, yy, ww, hh):
        rib = np.sin(yy * 26.0 * math.tau) * 14.0
        ao = 0.84 + 0.18 * (1.0 - yy)
        p = np.array([122, 127, 134], np.float32)[None, None, :] * ao[:, :, None] + rib[:, :, None]
        # Small horizontal glazed vision window row at yy 0.36..0.48
        win = (yy > 0.36) & (yy < 0.48) & (((xx * 4.0) % 1.0) > 0.14) & (((xx * 4.0) % 1.0) < 0.86)
        p = np.where(win[:, :, None], np.array([32, 46, 62], np.float32), p)
        # Dark frame border
        frm = (xx < 0.04) | (xx > 0.96) | (yy < 0.04) | (yy > 0.96)
        p = np.where(frm[:, :, None], np.array([42, 45, 50], np.float32), p)
        return p + rng.normal(0.0, 3.0, (hh, ww, 1))

    fill_arr('pit_shutter', mk_shutter)

    # 6. Standing-seam metal roof
    def mk_roof(xx, yy, ww, hh):
        seam = ((xx * 18.0) % 1.0)
        rib = np.where(seam < 0.08, -22.0, np.where(seam < 0.14, 12.0, 0.0))
        p = np.array([76, 80, 86], np.float32)[None, None, :] + rib[:, :, None] + rng.normal(0.0, 3.0, (hh, ww, 1))
        return p

    fill_arr('roof_metal', mk_roof)

    # 7. Galvanized steel, dark steel, white architectural panels
    fill_arr('galv_steel', lambda xx, yy, ww, hh: np.array([170, 176, 182], np.float32)[None, None, :] * (1.06 - 0.16 * yy[:, :, None]) + np.sin(xx * 90.0)[:, :, None] * 4.5 + rng.normal(0, 4.0, (hh, ww, 1)))
    fill_arr('steel_dark', lambda xx, yy, ww, hh: np.array([48, 52, 58], np.float32)[None, None, :] * (1.10 - 0.22 * yy[:, :, None]) + rng.normal(0, 3.0, (hh, ww, 1)))

    def mk_white(xx, yy, ww, hh):
        p = np.array([232, 233, 230], np.float32)[None, None, :] * (1.03 - 0.10 * yy[:, :, None]) + rng.normal(0, 2.5, (hh, ww, 1))
        gx = (xx * 3.0) % 1.0
        p[:, gx[0, :] < 0.015] *= 0.86
        return p

    fill_arr('white_arch', mk_white)

    # 8. Vector-drawn crisp motorsport signs, gantry banner, FIA start lights, LED timing pylon
    dr = ImageDraw.Draw(im)

    # Gantry banner (neutral motorsport SACHSENRING + checkered motif, ZERO sponsors!)
    x0, y0, x1, y1 = rect_px('gantry_ban')
    w, h = x1 - x0, y1 - y0
    dr.rectangle([x0, y0, x1, y1], fill=(22, 34, 58))
    dr.rectangle([x0, y0, x1, y0 + int(h * 0.12)], fill=(208, 30, 28))
    dr.rectangle([x0, y1 - int(h * 0.12), x1, y1], fill=(240, 192, 24))
    # Checkered side blocks (2 columns each side -> generous breathing room around SACHSENRING!)
    sq = max(10, h // 5)
    for side_x in (x0 + 16, x1 - 16 - sq * 2):
        for r in range(3):
            for c in range(2):
                col = (240, 240, 236) if (r + c) % 2 == 0 else (24, 26, 30)
                dr.rectangle([side_x + c * sq, y0 + int(h * 0.18) + r * sq, side_x + (c + 1) * sq, y0 + int(h * 0.18) + (r + 1) * sq], fill=col)
    f_gan = load_font(int(h * 0.28))
    txt = 'ERZGEBIRGSRING'
    bb = dr.textbbox((0, 0), txt, font=f_gan)
    dr.text((x0 + (w - (bb[2] - bb[0])) // 2 - bb[0], y0 + (h - (bb[3] - bb[1])) // 2 - bb[1]), txt, fill=(244, 245, 242), font=f_gan)

    # 5-pod FIA start light face (2 columns x 2 rows of circular optical red lenses in matte black housing)
    # 3D pod quad is 0.88m x 1.08m mapped to padded UV rect (pad=0.003); isotropic 880x1080 SS canvas -> EXACT 1.000:1.000 circles!
    x0, y0, x1, y1 = rect_px('fia_lights')
    dr.rectangle([x0, y0, x1, y1], fill=(19, 21, 26))
    u0_f, v0_f, u1_f, v1_f = ATLAS_RECTS['fia_lights']
    pad_f = 0.003
    ax0, ay0 = int(round((u0_f + pad_f) * S)), int(round((v0_f + pad_f) * S))
    ax1, ay1 = int(round((u1_f - pad_f) * S)), int(round((v1_f - pad_f) * S))
    fia_im = _render_fia_pod_face_ss(w_3d=0.88, h_3d=1.08, out_w=ax1 - ax0, out_h=ay1 - ay0, ss_ppm=1000.0)
    im.paste(fia_im, (ax0, ay0))

    # LED Timing Pylon (neutral motorsport positions 1..6, zero sponsor names, bold high-visibility digits)
    x0, y0, x1, y1 = rect_px('timing_led')
    w, h = x1 - x0, y1 - y0
    dr.rectangle([x0, y0, x1, y1], fill=(14, 16, 20))
    dr.rectangle([x0 + 6, y0 + 6, x1 - 6, y1 - 6], outline=(58, 62, 68), width=4)
    f_led = load_font(int(h * 0.13))
    rows = [('1', '01', (245, 58, 46)), ('2', '42', (248, 192, 32)), ('3', '17', (248, 192, 32)),
            ('4', '08', (238, 238, 232)), ('5', '23', (238, 238, 232))]
    for ri, (pos, num, col) in enumerate(rows):
        yy = y0 + int(h * (0.07 + ri * 0.175))
        dr.rectangle([x0 + 18, yy, x1 - 18, yy + int(h * 0.145)], fill=(24, 28, 34))
        lt = f'P{pos}   #{num}'
        lbb = dr.textbbox((0, 0), lt, font=f_led)
        dr.text((x0 + (w - (lbb[2] - lbb[0])) // 2 - lbb[0], yy + (int(h * 0.145) - (lbb[3] - lbb[1])) // 2 - lbb[1]), lt, fill=col, font=f_led)

    # Brake distance boards (150 / 100 / 50)
    f_num = load_font(int(S * 0.056))
    for key, num_str, bars in (('brake_150', '150', 3), ('brake_100', '100', 2), ('brake_50', '50', 1)):
        x0, y0, x1, y1 = rect_px(key)
        w, h = x1 - x0, y1 - y0
        dr.rectangle([x0, y0, x1, y1], fill=(166, 172, 178))
        pad = int(w * 0.055)
        dr.rectangle([x0 + pad, y0 + pad, x1 - pad, y1 - pad], fill=(242, 240, 234))
        dr.rectangle([x0 + pad, y0 + pad, x1 - pad, y1 - pad], outline=(24, 26, 30), width=max(4, int(w * 0.03)))
        by0 = y0 + int(h * 0.60)
        bh = int(h * 0.072)
        gap = int(h * 0.036)
        for bi in range(bars):
            yy = by0 + bi * (bh + gap)
            dr.rectangle([x0 + int(w * 0.15), yy, x1 - int(w * 0.15), yy + bh], fill=(20, 22, 26))
        bb = dr.textbbox((0, 0), num_str, font=f_num)
        dr.text((x0 + (w - (bb[2] - bb[0])) // 2 - bb[0], y0 + int(h * 0.14) - bb[1]), num_str, fill=(18, 20, 24), font=f_num)

    # Chevron curve boards (left & right)
    for key, flip in (('chevron_l', False), ('chevron_r', True)):
        x0, y0, x1, y1 = rect_px(key)
        w, h = x1 - x0, y1 - y0
        dr.rectangle([x0, y0, x1, y1], fill=(172, 178, 184))
        pad = int(h * 0.06)
        dr.rectangle([x0 + pad, y0 + pad, x1 - pad, y1 - pad], fill=(240, 238, 230))
        iw, ih = w - 2 * pad, h - 2 * pad
        cx0, cy0, cy1 = x0 + pad + int(iw * 0.04), y0 + pad + int(ih * 0.05), y1 - pad - int(ih * 0.05)
        iw_in = (x1 - pad - int(iw * 0.04)) - cx0
        ymid = (cy0 + cy1) // 2
        step = iw_in / 3.0
        arm = (cy1 - cy0) * 0.40
        bw = step * 0.44
        for k_ in range(3):
            if not flip:
                bx = cx0 + (k_ + 0.06) * step
                poly = [(bx + arm, cy0), (bx + arm + bw, cy0), (bx + bw, ymid), (bx + arm + bw, cy1), (bx + arm, cy1), (bx, ymid)]
            else:
                rx = cx0 + iw_in - (k_ + 0.06) * step
                poly = [(rx - arm, cy0), (rx - arm - bw, cy0), (rx - bw, ymid), (rx - arm - bw, cy1), (rx - arm, cy1), (rx, ymid)]
            dr.polygon(poly, fill=(204, 28, 26))
        dr.rectangle([x0 + pad, y0 + pad, x1 - pad, y1 - pad], outline=(204, 28, 26), width=max(4, int(h * 0.035)))

    # FIA yellow/black attenuator
    x0, y0, x1, y1 = rect_px('attenuator')
    w, h = x1 - x0, y1 - y0
    att_im = Image.new('RGB', (w, h), (228, 184, 22))
    adr = ImageDraw.Draw(att_im)
    for s_ in range(-h, w + h, max(16, int(w * 0.22))):
        adr.polygon([(s_, 0), (s_ + int(w * 0.11), 0), (s_ + int(w * 0.11) - h, h), (s_ - h, h)], fill=(24, 25, 28))
    adr.rectangle([0, 0, w - 1, h - 1], outline=(40, 42, 46), width=6)
    im.paste(att_im, (x0, y0))

    # Marshal booth facade (white base + yellow/red safety stripe + dark glass)
    x0, y0, x1, y1 = rect_px('marshal_cab')
    w, h = x1 - x0, y1 - y0
    dr.rectangle([x0, y0, x1, y1], fill=(228, 228, 224))
    dr.rectangle([x0, y0 + int(h * 0.08), x1, y0 + int(h * 0.52)], fill=(32, 46, 62))
    dr.rectangle([x0 + int(w * 0.48), y0 + int(h * 0.08), x0 + int(w * 0.52), y0 + int(h * 0.52)], fill=(44, 48, 54))
    dr.rectangle([x0, y0 + int(h * 0.56), x1, y0 + int(h * 0.72)], fill=(228, 178, 22))
    dr.rectangle([x0, y0 + int(h * 0.72), x1, y0 + int(h * 0.80)], fill=(198, 30, 28))

    # Stadium LED floodlight bank (top half warm white LEDs, bottom half crimson beacon glow)
    x0, y0, x1, y1 = rect_px('lamp_glow')
    w, h = x1 - x0, y1 - y0
    dr.rectangle([x0, y0, x1, y1], fill=(38, 42, 48))
    for r in range(3):
        for c in range(4):
            lx0 = x0 + int(w * (0.08 + c * 0.22))
            ly0 = y0 + int(h * (0.08 + r * 0.26))
            dr.rectangle([lx0, ly0, lx0 + int(w * 0.16), ly0 + int(h * 0.18)], fill=(252, 248, 234))

    out_im = im.resize((1024, 1024), Image.LANCZOS)
    out_im.save(ATLAS_PATH, 'WEBP', quality=90, method=6)
    print(f'  Saved AAA atlas: {ATLAS_PATH} ({os.path.getsize(ATLAS_PATH)/1024:.1f} KB)')


# =============================================================================
# 2. PURE-NUMPY AAA 3D MESH BUILDER (APP SPACE, CCW OUTWARD WINDING)
# =============================================================================
class MeshAAA:
    """Builds deduplicated, CCW-verified, smooth/split-normal 3D meshes in App coordinates (x, y_up, z)."""
    def __init__(self):
        self.tris = []  # list of (v0, v1, v2) where v = (ax/100, ay/100, az/100, nx, ny, nz, u, v_app)

    @staticmethod
    def _uv(rect_key, lu, lv):
        """Map local (lu in [0,1], lv in [0,1] where lv=0 bottom, lv=1 top) -> App UV (v=0 top, v=1 bottom)."""
        u0, v0, u1, v1 = ATLAS_RECTS[rect_key]
        pad = 0.003
        u = (u0 + pad) + lu * ((u1 - pad) - (u0 + pad))
        v_app = (v1 - pad) - lv * ((v1 - pad) - (v0 + pad))
        return u, v_app

    def add_tri(self, p0, p1, p2, n0, n1, n2, uv0, uv1, uv2):
        # Verify CCW winding matches average normal!
        e1 = (p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2])
        e2 = (p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2])
        cr = (e1[1]*e2[2] - e1[2]*e2[1], e1[2]*e2[0] - e1[0]*e2[2], e1[0]*e2[1] - e1[1]*e2[0])
        nav = (n0[0] + n1[0] + n2[0], n0[1] + n1[1] + n2[1], n0[2] + n1[2] + n2[2])
        if cr[0]*nav[0] + cr[1]*nav[1] + cr[2]*nav[2] < 0.0:
            p1, p2 = p2, p1
            n1, n2 = n2, n1
            uv1, uv2 = uv2, uv1
        v0 = (p0[0]/100.0, p0[1]/100.0, p0[2]/100.0, n0[0], n0[1], n0[2], uv0[0], uv0[1])
        v1 = (p1[0]/100.0, p1[1]/100.0, p1[2]/100.0, n1[0], n1[1], n1[2], uv1[0], uv1[1])
        v2 = (p2[0]/100.0, p2[1]/100.0, p2[2]/100.0, n2[0], n2[1], n2[2], uv2[0], uv2[1])
        self.tris.append((v0, v1, v2))

    def quad(self, a, b, c, d, nrm, rect_key, uv_box=(0.0, 0.0, 1.0, 1.0)):
        """Flat-normal quad a->b->c->d (a=BL, b=BR, c=TR, d=TL) with guaranteed outward CCW winding."""
        l = math.sqrt(nrm[0]**2 + nrm[1]**2 + nrm[2]**2) or 1.0
        n = (nrm[0]/l, nrm[1]/l, nrm[2]/l)
        u0, v0, u1, v1 = uv_box
        ua = self._uv(rect_key, u0, v0)
        ub = self._uv(rect_key, u1, v0)
        uc = self._uv(rect_key, u1, v1)
        ud = self._uv(rect_key, u0, v1)
        self.add_tri(a, b, c, n, n, n, ua, ub, uc)
        self.add_tri(a, c, d, n, n, n, ua, uc, ud)

    def box(self, cx, y0, cz, ux, uz, len_u, thick_v, h, rk_side, rk_top=None, rk_front=None, rk_back=None, rk_bot=None):
        """Oriented box: ux,uz = length axis; vx,vz = (-uz, ux) = front/depth axis (local +v = front!)."""
        vx, vz = -uz, ux
        hl, ht = len_u * 0.5, thick_v * 0.5
        y1 = y0 + h
        def P(su, sv, y):
            return (cx + ux * su + vx * sv, y, cz + uz * su + vz * sv)
        # Front face (+v), Back face (-v), Right (+u), Left (-u), Top (+y), optional Bottom (-y)
        pFL0, pFR0 = P(-hl,  ht, y0), P( hl,  ht, y0)
        pFL1, pFR1 = P(-hl,  ht, y1), P( hl,  ht, y1)
        pBL0, pBR0 = P(-hl, -ht, y0), P( hl, -ht, y0)
        pBL1, pBR1 = P(-hl, -ht, y1), P( hl, -ht, y1)
        self.quad(pFL0, pFR0, pFR1, pFL1, ( vx, 0.0,  vz), rk_front or rk_side)
        self.quad(pBR0, pBL0, pBL1, pBR1, (-vx, 0.0, -vz), rk_back or rk_side)
        self.quad(pFR0, pBR0, pBR1, pFR1, ( ux, 0.0,  uz), rk_side)
        self.quad(pBL0, pFL0, pFL1, pBL1, (-ux, 0.0, -uz), rk_side)
        self.quad(pFL1, pFR1, pBR1, pBL1, (0.0, 1.0, 0.0), rk_top or rk_side)
        if rk_bot is not None:
            self.quad(pBL0, pBR0, pFR0, pFL0, (0.0, -1.0, 0.0), rk_bot)

    def tilted_box(self, cx, yc, cz, ux, uz, len_u, depth_v, thick_h, pitch_rad, rk_side, rk_top=None, rk_bot=None, rk_front=None):
        """Box pitched around local u-axis (positive pitch raises the +v front edge upward)."""
        vx, vz = -uz, ux
        cp, sp = math.cos(pitch_rad), math.sin(pitch_rad)
        # Tilted local v' = (vx*cp, sp, vz*cp), tilted local y' = (-vx*sp, cp, -vz*sp)
        vpx, vpy, vpz = vx * cp, sp, vz * cp
        ypx, ypy, ypz = -vx * sp, cp, -vz * sp
        hl, hd, hh = len_u * 0.5, depth_v * 0.5, thick_h * 0.5
        def P(su, sv, sy):
            return (cx + ux*su + vpx*sv + ypx*sy, yc + vpy*sv + ypy*sy, cz + uz*su + vpz*sv + ypz*sy)
        fL0, fR0, fR1, fL1 = P(-hl, hd, -hh), P(hl, hd, -hh), P(hl, hd, hh), P(-hl, hd, hh)
        bL0, bR0, bR1, bL1 = P(-hl,-hd, -hh), P(hl,-hd, -hh), P(hl,-hd, hh), P(-hl,-hd, hh)
        self.quad(fL0, fR0, fR1, fL1, (vpx, vpy, vpz), rk_front or rk_side)
        self.quad(bR0, bL0, bL1, bR1, (-vpx,-vpy,-vpz), rk_side)
        self.quad(fR0, bR0, bR1, fR1, (ux, 0.0, uz), rk_side)
        self.quad(bL0, fL0, fL1, bL1, (-ux, 0.0, -uz), rk_side)
        self.quad(fL1, fR1, bR1, bL1, (ypx, ypy, ypz), rk_top or rk_side)
        if rk_bot is not None:
            self.quad(bL0, bR0, fR0, fL0, (-ypx, -ypy, -ypz), rk_bot)

    def cylinder(self, p0, p1, r0, r1, segs, rk, cap0=False, cap1=True, smooth=True):
        """Smooth cylinder/frustum between 3D points p0 and p1 in App space."""
        p0 = np.asarray(p0, float); p1 = np.asarray(p1, float)
        d = p1 - p0
        L = float(np.linalg.norm(d))
        if L < 1e-4:
            return
        u = d / L
        ref = np.array([0.0, 1.0, 0.0]) if abs(u[1]) < 0.9 else np.array([1.0, 0.0, 0.0])
        tx = np.cross(u, ref); tx /= np.linalg.norm(tx)
        ty = np.cross(u, tx)
        slope = (r0 - r1) / L
        ang_arr = np.linspace(0.0, math.tau, segs, endpoint=False)
        pts0, pts1, nrms = [], [], []
        for a in ang_arr:
            rad = tx * math.cos(a) + ty * math.sin(a)
            pts0.append(tuple(p0 + rad * r0))
            pts1.append(tuple(p1 + rad * r1))
            nn = rad + u * slope
            nn /= np.linalg.norm(nn) + 1e-12
            nrms.append(tuple(nn))
        for k in range(segs):
            nk = (k + 1) % segs
            a0, b0, b1, a1 = pts0[k], pts0[nk], pts1[nk], pts1[k]
            if smooth:
                na, nb = nrms[k], nrms[nk]
            else:
                nm = np.add(nrms[k], nrms[nk]); nm /= np.linalg.norm(nm) + 1e-12
                na = nb = tuple(nm)
            u0, u1 = k / segs, (k + 1) / segs
            uva, uvb = self._uv(rk, u0, 0.0), self._uv(rk, u1, 0.0)
            uvc, uvd = self._uv(rk, u1, 1.0), self._uv(rk, u0, 1.0)
            self.add_tri(a0, b0, b1, na, nb, nb, uva, uvb, uvc)
            self.add_tri(a0, b1, a1, na, nb, na, uva, uvc, uvd)
        if cap0:
            c0 = tuple(p0); n0 = tuple(-u); uvc = self._uv(rk, 0.5, 0.5)
            for k in range(segs):
                nk = (k + 1) % segs
                self.add_tri(c0, pts0[nk], pts0[k], n0, n0, n0, uvc, uvc, uvc)
        if cap1:
            c1 = tuple(p1); n1 = tuple(u); uvc = self._uv(rk, 0.5, 0.5)
            for k in range(segs):
                nk = (k + 1) % segs
                self.add_tri(c1, pts1[k], pts1[nk], n1, n1, n1, uvc, uvc, uvc)

    def pack_chunks(self, max_verts=52000):
        """Deduplicate vertices and split into uint16-safe chunks -> list of (V_f32 (N,8), I_u16 (M,))."""
        if not self.tris:
            return []
        chunks = []
        step = max_verts // 3
        for s0 in range(0, len(self.tris), step):
            sub = self.tris[s0:s0 + step]
            vmap = {}
            lv = []
            li = []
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
# 3. EXACT TERRAIN ENGINE (MATCHING src/60d3-echt-strecke.js vfGelG)
# =============================================================================
def build_terrain_ctx(tj):
    C = np.array([[p[0], p[1]] for p in tj['pts']], dtype=np.float64)
    Z = np.array([p[3] if len(p) > 3 else 0.0 for p in tj['pts']], dtype=np.float64)
    Q = np.array(tj['quer'], dtype=np.float64)
    B = np.array(tj.get('buchtPkt') or [0.0] * len(C), dtype=np.float64)
    n = len(C)
    dp = np.roll(C, -1, axis=0) - np.roll(C, 1, axis=0)
    tg = dp / (np.linalg.norm(dp, axis=1, keepdims=True) + 1e-12)
    nr = np.c_[-tg[:, 1], tg[:, 0]]  # +1 = right, -1 = left
    halb = float(tj['halb'])
    seite = 1 if (tj.get('boxSeite') or -1) < 0 else -1
    dem = tj['gelaende']
    Hdem = np.array(dem['h'], dtype=np.float64).reshape(int(dem['ny']), int(dem['nx']))

    def dem_at(x, z):
        fx = max(0.0, min(dem['nx'] - 1.0001, (x - dem['x0']) / dem['d']))
        fy = max(0.0, min(dem['ny'] - 1.0001, (z - dem['y0']) / dem['d']))
        ix, iy = int(fx), int(fy)
        ux, uy = fx - ix, fy - iy
        return (Hdem[iy, ix]*(1-ux)*(1-uy) + Hdem[iy, ix+1]*ux*(1-uy) +
                Hdem[iy+1, ix]*(1-ux)*uy + Hdem[iy+1, ix+1]*ux*uy)

    def sm(e0, e1, v):
        t = max(0.0, min(1.0, (v - e0) / (e1 - e0)))
        return t * t * (3.0 - 2.0 * t)

    def nearest(x, z):
        d2 = (C[:, 0] - x) ** 2 + (C[:, 1] - z) ** 2
        bi = int(np.argmin(d2))
        return math.sqrt(float(d2[bi])), bi

    def ground_y(x, z):
        D = dem_at(x, z)
        dist, bi = nearest(x, z)
        if dist > halb + 18.5 + 92.0 + 25.0:
            return D
        lat = (x - C[bi, 0]) * nr[bi, 0] + (z - C[bi, 1]) * nr[bi, 1]
        aq = abs(lat)
        kante = halb + (B[bi] if (lat >= 0) == (seite > 0) else 0.0)
        qc = max(-halb, min(halb, lat))
        Ht = Z[bi] + qc * Q[bi]
        w = sm(kante + 18.5, kante + 18.5 + 92.0, aq)
        H = Ht * (1.0 - w) + D * w
        dip = 0.30 * (1.0 - sm(kante + 14.0, kante + 22.0, aq))
        return H - dip

    def clearance_m(x, z):
        dist, bi = nearest(x, z)
        lat = (x - C[bi, 0]) * nr[bi, 0] + (z - C[bi, 1]) * nr[bi, 1]
        b_eff = B[bi] if (lat * seite > 0) else 0.0
        return (dist - halb - b_eff) / SC, bi

    return {'C': C, 'Z': Z, 'Q': Q, 'B': B, 'tg': tg, 'nr': nr, 'n': n, 'halb': halb, 'seite': seite,
            'ground_y': ground_y, 'nearest': nearest, 'clearance_m': clearance_m}


# =============================================================================
# 4. AAA MOTORSPORT ARCHITECTURAL BUILDERS (ORIENTATION-VERIFIED!)
# =============================================================================
def add_aaa_grandstand(M, ctx, idx, side_sg, lat_m, length_m, depth_m, h_m,
                       seat_rk='seat_blue', with_vip=True, lod='q'):
    """Multi-layered AAA covered motorsport grandstand mathematically forced to face TOWARDS the track!
    - side_sg = +1 (right of driving dir -> front faces -nr toward track)
    - side_sg = -1 (left of driving dir -> front faces +nr toward track)"""
    is_q = (lod == 'q')
    idx = idx % ctx['n']
    C, tg, nr = ctx['C'], ctx['tg'], ctx['nr']
    cx = float(C[idx, 0] + nr[idx, 0] * side_sg * lat_m * SC)
    cz = float(C[idx, 1] + nr[idx, 1] * side_sg * lat_m * SC)
    # Front vector (+v) points TOWARDS track (-side_sg * nr[idx])!
    fx, fz = float(-side_sg * nr[idx, 0]), float(-side_sg * nr[idx, 1])
    # Length vector (+u) perpendicular so vx,vz = (-uz, ux) == (fx, fz)!
    # Since vx = -uz, vz = ux => ux = fz, uz = -fx!
    ux, uz = fz, -fx
    assert abs((-uz) - fx) < 1e-6 and abs(ux - fz) < 1e-6

    # Verify mathematically that front faces nearest track point AND footprint is clear!
    _, bi = ctx['nearest'](cx, cz)
    to_t = C[bi] - np.array([cx, cz])
    to_t /= (np.linalg.norm(to_t) + 1e-12)
    dot_face = fx * to_t[0] + fz * to_t[1]
    assert dot_face > 0.85, f'Grandstand at idx={idx} NOT facing track! dot={dot_face:.2f}'

    # Compute min/max ground height across entire footprint so ZERO corners float on Sachsenring slopes!
    ys = []
    for su in np.linspace(-length_m * 0.48, length_m * 0.48, 7):
        for sv in (-depth_m * 0.45, 0.0, depth_m * 0.45):
            px = cx + ux * su * SC + fx * sv * SC
            pz = cz + uz * su * SC + fz * sv * SC
            ys.append(ctx['ground_y'](px, pz))
    y_min = min(ys)
    y_base = max(ys) - 0.35 * SC
    y_foot = y_min - 3.6 * SC

    L_u = length_m * SC
    D_u = depth_m * SC
    H_u = h_m * SC

    # 1. Grounded concrete plinth / concourse foundation + front parapet wall + galvanized handrail
    M.box(cx, y_foot, cz, ux, uz, L_u, D_u, (y_base + 1.6 * SC) - y_foot, 'conc_dark', 'conc_wall')
    # Front concrete retaining parapet facing track (+depth_m*0.48)
    fpx = cx + fx * (depth_m * 0.47 * SC)
    fpz = cz + fz * (depth_m * 0.47 * SC)
    M.box(fpx, y_base + 1.2 * SC, fpz, ux, uz, L_u, 0.55 * SC, 1.45 * SC, 'conc_wall', 'white_arch')
    if is_q:
        # Front galvanized safety handrail & stanchions
        n_st = max(6, int(length_m / 6.0))
        hr_y = y_base + 3.25 * SC
        p_hr0 = (fpx - ux * (L_u * 0.49), hr_y, fpz - uz * (L_u * 0.49))
        p_hr1 = (fpx + ux * (L_u * 0.49), hr_y, fpz + uz * (L_u * 0.49))
        M.cylinder(p_hr0, p_hr1, 0.06 * SC, 0.06 * SC, 8, 'galv_steel', cap0=True, cap1=True)
        for k in range(n_st + 1):
            su = -length_m * 0.48 + k * (length_m * 0.96 / n_st)
            sx, sz = fpx + ux * su * SC, fpz + uz * su * SC
            M.cylinder((sx, y_base + 2.55 * SC, sz), (sx, hr_y + 0.05 * SC, sz), 0.05 * SC, 0.05 * SC, 6, 'galv_steel')

    # 2. Stepped stadium seating tiers (10 in q, 5 in p) climbing smoothly from front (+v) to rear (-v)!
    n_tiers = 10 if is_q else 5
    bowl_h = h_m * (0.58 if with_vip else 0.72)
    t_dep = (depth_m * 0.84) / n_tiers
    for k in range(n_tiers):
        frac = k / float(n_tiers)
        sv_m = depth_m * 0.42 - (k + 0.5) * t_dep
        ty = y_base + (1.75 + frac * bowl_h) * SC
        tier_h = (bowl_h / n_tiers + 0.45) * SC
        tx = cx + fx * sv_m * SC
        tz = cz + fz * sv_m * SC
        # Concrete step riser + textured individual seats top deck
        M.box(tx, y_base + 1.0 * SC, tz, ux, uz, L_u - 1.4 * SC, (t_dep * 1.08) * SC, (ty - y_base - 1.0 * SC) + tier_h * 0.55,
              'conc_wall', seat_rk, rk_front='conc_wall')
        # Seat backrest/bench face facing track (+v)
        M.box(tx - fx * (t_dep * 0.12 * SC), ty + tier_h * 0.35, tz - fz * (t_dep * 0.12 * SC),
              ux, uz, L_u - 1.8 * SC, (t_dep * 0.62) * SC, 0.48 * SC, seat_rk, seat_rk, rk_front=seat_rk)

    # Recessed dark vomitory portals (q only)
    if is_q:
        n_vom = max(2, int(length_m / 24.0))
        for k in range(n_vom):
            su = -length_m * 0.32 + (k / max(1, n_vom - 1) if n_vom > 1 else 0.5) * (length_m * 0.64)
            vx_p = cx + ux * su * SC + fx * (depth_m * 0.18 * SC)
            vz_p = cz + uz * su * SC + fz * (depth_m * 0.18 * SC)
            M.box(vx_p, y_base + 3.2 * SC, vz_p, ux, uz, 3.2 * SC, 0.7 * SC, 2.5 * SC, 'steel_dark', 'conc_wall')

    # 3. Sloped side concrete cheek walls (matching tiered slope so no giant ugly rectangular walls!)
    for sgn_u in (-1.0, 1.0):
        wu = sgn_u * (length_m * 0.495) * SC
        # Step cheek wall in 3 segments matching seating profile
        for seg_i, (sv_a, sv_b, h_seg) in enumerate(((0.46, 0.14, 0.40), (0.14, -0.18, 0.66), (-0.18, -0.50, 0.94))):
            svm = (sv_a + sv_b) * 0.5 * depth_m * SC
            sdv = (sv_a - sv_b) * depth_m * SC
            M.box(cx + ux * wu + fx * svm, y_foot, cz + uz * wu + fz * svm,
                  ux, uz, 0.90 * SC, sdv, (y_base + h_m * h_seg * SC) - y_foot, 'conc_wall', 'white_arch')

    # 4. Rear concrete concourse wall + optional panoramic glazed VIP / Press skybox gallery!
    rx = cx - fx * (depth_m * 0.46 * SC)
    rz = cz - fz * (depth_m * 0.46 * SC)
    if with_vip:
        y_vip0 = y_base + (1.8 + bowl_h) * SC
        y_vip1 = y_base + (h_m - 0.6) * SC
        # Lower rear wall up to VIP floor
        M.box(rx, y_foot, rz, ux, uz, L_u, 1.1 * SC, y_vip0 - y_foot, 'conc_wall', 'conc_wall')
        # Glazed VIP/Press skybox projecting slightly forward over upper rows
        vx_g = cx - fx * (depth_m * 0.34 * SC)
        vz_g = cz - fz * (depth_m * 0.34 * SC)
        M.box(vx_g, y_vip0 - 0.35 * SC, vz_g, ux, uz, L_u - 1.2 * SC, 4.4 * SC, 0.48 * SC, 'white_arch', 'conc_wall')
        M.box(vx_g, y_vip0 + 0.10 * SC, vz_g, ux, uz, L_u - 1.8 * SC, 3.8 * SC, y_vip1 - y_vip0 - 0.2 * SC,
              'conc_wall', 'roof_metal', rk_front='glass_vip')
        # 3D vertical mullions along VIP glass front (q only)
        if is_q:
            n_m = max(6, int(length_m / 6.5))
            for k in range(n_m + 1):
                su = -length_m * 0.46 + k * (length_m * 0.92 / n_m)
                mx = vx_g + ux * su * SC + fx * (1.92 * SC)
                mz = vz_g + uz * su * SC + fz * (1.92 * SC)
                M.box(mx, y_vip0 + 0.1 * SC, mz, ux, uz, 0.18 * SC, 0.22 * SC, y_vip1 - y_vip0 - 0.2 * SC, 'steel_dark', 'steel_dark')
    else:
        M.box(rx, y_foot, rz, ux, uz, L_u, 1.1 * SC, (y_base + (h_m - 0.4) * SC) - y_foot, 'conc_wall', 'conc_wall')

    # 5. Deep cantilevered airfoil wing roof + exposed steel trusses + 24-seg rear columns + crisp white fascia!
    roof_y = y_base + (h_m + 0.65) * SC
    pitch = math.radians(6.5)  # slopes gracefully upward toward the track!
    roof_dep = (depth_m + 4.2) * SC
    rcx = cx + fx * (1.2 * SC)
    rcz = cz + fz * (1.2 * SC)
    M.tilted_box(rcx, roof_y, rcz, ux, uz, L_u + 2.2 * SC, roof_dep, 0.58 * SC, pitch,
                 'white_arch', rk_top='roof_metal', rk_bot='steel_dark', rk_front='white_arch')
    # Crisp protruding front architectural fascia lip + underside LED strip
    front_lip_x = rcx + fx * (roof_dep * 0.5 * math.cos(pitch))
    front_lip_z = rcz + fz * (roof_dep * 0.5 * math.cos(pitch))
    front_lip_y = roof_y + (roof_dep * 0.5 * math.sin(pitch)) - 0.45 * SC
    M.box(front_lip_x, front_lip_y, front_lip_z, ux, uz, L_u + 2.4 * SC, 0.42 * SC, 0.92 * SC, 'white_arch', 'white_arch')

    # Exposed structural cantilever trusses & 24-seg rear tubular steel support columns
    n_tr = max(4, int(length_m / 9.5)) if is_q else max(3, int(length_m / 18.0))
    col_segs = 24 if is_q else 10
    for k in range(n_tr + 1):
        su = -length_m * 0.46 + k * (length_m * 0.92 / n_tr)
        # Rear tubular steel column grounded to concourse
        col_x = cx + ux * su * SC - fx * (depth_m * 0.44 * SC)
        col_z = cz + uz * su * SC - fz * (depth_m * 0.44 * SC)
        y_col_top = roof_y - (depth_m * 0.44 * SC + 1.2 * SC) * math.sin(pitch)
        M.cylinder((col_x, y_base + 1.0 * SC, col_z), (col_x, y_col_top + 0.2 * SC, col_z),
                   0.34 * SC, 0.30 * SC, col_segs, 'galv_steel', cap0=False, cap1=True)
        if is_q:
            # Cantilever steel truss chord running underneath roof from rear column to front lip
            p_tr0 = (col_x, y_col_top - 0.9 * SC, col_z)
            p_tr1 = (front_lip_x + ux * su * SC, front_lip_y - 0.1 * SC, front_lip_z + uz * su * SC)
            M.cylinder(p_tr0, p_tr1, 0.22 * SC, 0.16 * SC, 8, 'steel_dark', cap0=True, cap1=True)
            # Diagonal knee brace from column to mid-roof
            p_kn0 = (col_x, y_col_top - 3.0 * SC, col_z)
            p_kn1 = (cx + ux * su * SC - fx * (depth_m * 0.08 * SC), roof_y - 0.35 * SC, cz + uz * su * SC - fz * (depth_m * 0.08 * SC))
            M.cylinder(p_kn0, p_kn1, 0.16 * SC, 0.16 * SC, 6, 'galv_steel', cap0=True, cap1=True)


def add_aaa_pit_building(M, ctx, idx, side_sg, lat_m, length_m, depth_m, n_bays, lod='q'):
    """2-story AAA Pit Complex with recessed 3D garage bays, concrete piers, cantilevered pit canopy,
    white mid-fascia, continuous mullioned VIP/Hospitality glass floor, rooftop railings & HVAC units."""
    is_q = (lod == 'q')
    idx = idx % ctx['n']
    C, nr = ctx['C'], ctx['nr']
    cx = float(C[idx, 0] + nr[idx, 0] * side_sg * lat_m * SC)
    cz = float(C[idx, 1] + nr[idx, 1] * side_sg * lat_m * SC)
    fx, fz = float(-side_sg * nr[idx, 0]), float(-side_sg * nr[idx, 1])  # faces pit lane & track!
    ux, uz = fz, -fx

    ys = [ctx['ground_y'](cx + ux * su * SC + fx * sv * SC, cz + uz * su * SC + fz * sv * SC)
          for su in np.linspace(-length_m * 0.48, length_m * 0.48, 9) for sv in (-depth_m * 0.45, depth_m * 0.45)]
    y_foot = min(ys) - 3.2 * SC
    y0 = max(ys) - 0.25 * SC

    L_u, D_u = length_m * SC, depth_m * SC
    h_eg = 4.3 * SC
    h_band = 1.05 * SC
    h_vip = 4.6 * SC
    h_par = 1.15 * SC

    # 1. Rear recessed structural core of ground floor (set back 1.8m from front piers -> real 3D recessed bays!)
    recess = 1.8 * SC
    core_cx = cx - fx * (recess * 0.5)
    core_cz = cz - fz * (recess * 0.5)
    M.box(core_cx, y_foot, core_cz, ux, uz, L_u - 0.4 * SC, D_u - recess, (y0 + h_eg) - y_foot,
          'conc_wall', 'conc_dark', rk_front='pit_shutter', rk_back='conc_wall')

    # Individual recessed garage bay front panels (alternating lit open bays & ribbed roller shutters!) + concrete piers
    bay_w = length_m / n_bays
    front_wall_x = cx + fx * (D_u * 0.5 - recess)
    front_wall_z = cz + fz * (D_u * 0.5 - recess)
    pier_x = cx + fx * (D_u * 0.5 - 0.65 * SC)
    pier_z = cz + fz * (D_u * 0.5 - 0.65 * SC)
    for bi in range(n_bays):
        su = (-length_m * 0.5 + (bi + 0.5) * bay_w) * SC
        rk = 'pit_open' if (bi % 3 != 1) else 'pit_shutter'
        if is_q:
            M.box(front_wall_x + ux * su + fx * (0.12 * SC), y0, front_wall_z + uz * su + fz * (0.12 * SC),
                  ux, uz, (bay_w - 0.95) * SC, 0.22 * SC, h_eg - 0.25 * SC, rk, rk, rk_front=rk)
    # Dividing chamfered concrete piers protruding in front of every garage bay
    step_p = 1 if is_q else 2
    for bi in range(0, n_bays + 1, step_p):
        su = (-length_m * 0.5 + bi * bay_w) * SC
        M.box(pier_x + ux * su, y_foot, pier_z + uz * su, ux, uz, 0.85 * SC, 1.45 * SC, (y0 + h_eg) - y_foot, 'white_arch', 'white_arch')

    # 2. Cantilevered pit-lane apron canopy extending +3.4m toward pit lane + crisp white fascia slab
    M.box(cx + fx * (1.7 * SC), y0 + h_eg, cz + fz * (1.7 * SC), ux, uz, L_u + 1.2 * SC, D_u + 3.4 * SC, h_band,
          'white_arch', 'conc_wall', rk_front='white_arch', rk_bot='steel_dark')
    # Underside steel awning support struts (q only)
    if is_q:
        for bi in range(0, n_bays + 1, 2):
            su = (-length_m * 0.5 + bi * bay_w) * SC
            p0 = (pier_x + ux * su, y0 + h_eg - 1.1 * SC, pier_z + uz * su)
            p1 = (cx + ux * su + fx * (D_u * 0.5 + 2.8 * SC), y0 + h_eg + 0.05 * SC, cz + uz * su + fz * (D_u * 0.5 + 2.8 * SC))
            M.cylinder(p0, p1, 0.12 * SC, 0.12 * SC, 6, 'steel_dark')

    # 3. 2nd-floor panoramic glazed VIP/Hospitality gallery + dark steel mullions + roof overhang parapet
    y_vip0 = y0 + h_eg + h_band
    M.box(cx, y_vip0, cz, ux, uz, L_u - 0.6 * SC, D_u - 0.4 * SC, h_vip, 'conc_wall', 'roof_metal', rk_front='glass_vip', rk_back='glass_vip')
    if is_q:
        for bi in range(0, n_bays + 1):
            su = (-length_m * 0.5 + bi * bay_w) * SC
            mx = cx + ux * su + fx * (D_u * 0.5 - 0.12 * SC)
            mz = cz + uz * su + fz * (D_u * 0.5 - 0.12 * SC)
            M.box(mx, y_vip0, mz, ux, uz, 0.24 * SC, 0.30 * SC, h_vip, 'steel_dark', 'steel_dark')

    # Upper roof fascia & rooftop HVAC units / safety railing
    y_roof = y_vip0 + h_vip
    M.box(cx + fx * (0.5 * SC), y_roof, cz + fz * (0.5 * SC), ux, uz, L_u + 1.4 * SC, D_u + 1.4 * SC, h_par,
          'white_arch', 'roof_metal', rk_front='white_arch')
    if is_q:
        # Rooftop parapet handrail & HVAC pods
        r_fx = cx + fx * (D_u * 0.5 + 0.9 * SC)
        r_fz = cz + fz * (D_u * 0.5 + 0.9 * SC)
        M.cylinder((r_fx - ux*(L_u*0.49), y_roof + h_par + 0.95*SC, r_fz - uz*(L_u*0.49)),
                   (r_fx + ux*(L_u*0.49), y_roof + h_par + 0.95*SC, r_fz + uz*(L_u*0.49)),
                   0.06 * SC, 0.06 * SC, 6, 'galv_steel')
        for hk in range(4):
            su = (-length_m * 0.36 + hk * length_m * 0.24) * SC
            M.box(cx + ux * su - fx * (1.8 * SC), y_roof + h_par, cz + uz * su - fz * (1.8 * SC),
                  ux, uz, 4.2 * SC, 2.8 * SC, 1.65 * SC, 'galv_steel', 'steel_dark')


def add_sachsenring_zielturm_and_pylon(M, ctx, idx, side_sg, lat_m, lod='q'):
    """Iconic 24-segment circular Sachsenring Start- & Zielturm (25m tall) + illuminated LED Timing Pylon."""
    is_q = (lod == 'q')
    idx = idx % ctx['n']
    C, tg, nr = ctx['C'], ctx['tg'], ctx['nr']
    cx = float(C[idx, 0] + nr[idx, 0] * side_sg * lat_m * SC)
    cz = float(C[idx, 1] + nr[idx, 1] * side_sg * lat_m * SC)
    y0 = ctx['ground_y'](cx, cz)
    y_foot = y0 - 3.5 * SC
    segs = 24 if is_q else 12

    # 1. Stepped circular concrete base plinth & lower 24-seg white cylindrical drum
    M.cylinder((cx, y_foot, cz), (cx, y0 + 2.4 * SC, cz), 7.8 * SC, 7.2 * SC, segs, 'conc_dark', cap1=True)
    M.cylinder((cx, y0 + 2.2 * SC, cz), (cx, y0 + 15.2 * SC, cz), 6.4 * SC, 6.2 * SC, segs, 'white_arch', cap1=True)
    # Architectural horizontal accent collar rings
    for ry in (6.5, 11.0, 15.0):
        M.cylinder((cx, y0 + ry * SC, cz), (cx, y0 + (ry + 0.55) * SC, cz), 6.65 * SC, 6.65 * SC, segs, 'conc_wall', cap1=True)
    # Vertical glass stair window strip & protruding ribs (q only)
    if is_q:
        for k in range(8):
            a = k * math.tau / 8
            rx, rz = cx + math.cos(a) * 6.32 * SC, cz + math.sin(a) * 6.32 * SC
            M.cylinder((rx, y0 + 2.4 * SC, rz), (rx, y0 + 15.2 * SC, rz), 0.18 * SC, 0.18 * SC, 6, 'steel_dark')

    # 2. Cantilevered 360-deg panoramic Race Control observation gallery (y=15.4..21.2m)
    M.cylinder((cx, y0 + 15.2 * SC, cz), (cx, y0 + 16.2 * SC, cz), 6.6 * SC, 8.2 * SC, segs, 'white_arch', cap1=True)
    M.cylinder((cx, y0 + 16.2 * SC, cz), (cx, y0 + 21.0 * SC, cz), 7.9 * SC, 8.4 * SC, segs, 'glass_vip', cap1=True)
    # Overhanging circular architectural roof disc + dark top cap + radar/radio masts
    M.cylinder((cx, y0 + 21.0 * SC, cz), (cx, y0 + 22.3 * SC, cz), 9.2 * SC, 9.0 * SC, segs, 'white_arch', cap1=True)
    M.cylinder((cx, y0 + 22.3 * SC, cz), (cx, y0 + 23.0 * SC, cz), 7.2 * SC, 7.0 * SC, segs, 'roof_metal', cap1=True)
    M.cylinder((cx, y0 + 22.8 * SC, cz), (cx, y0 + 31.5 * SC, cz), 0.24 * SC, 0.08 * SC, 10, 'galv_steel', cap1=True)
    M.cylinder((cx, y0 + 31.3 * SC, cz), (cx, y0 + 32.1 * SC, cz), 0.25 * SC, 0.18 * SC, 8, 'fia_lights', cap1=True)

    # 3. Illuminated LED Timing Pylon (18m tall) standing right beside Zielturm facing oncoming cars!
    px = cx + float(tg[idx, 0]) * (12.0 * SC) - float(nr[idx, 0] * side_sg) * (10.0 * SC)
    pz = cz + float(tg[idx, 1]) * (12.0 * SC) - float(nr[idx, 1] * side_sg) * (10.0 * SC)
    clr, _ = ctx['clearance_m'](px, pz)
    if clr >= 9.0:
        py0 = ctx['ground_y'](px, pz)
        # Front face (+v) points against driving dir (-tg) toward cars coming down S/F!
        fx, fz = float(-tg[idx, 0]), float(-tg[idx, 1])
        ux, uz = fz, -fx
        # Grounded concrete/steel pedestal + proportional 3.6m x 9.5m illuminated LED display board!
        M.box(px, py0 - 2.0 * SC, pz, ux, uz, 2.2 * SC, 1.5 * SC, 6.2 * SC, 'conc_dark', 'conc_wall')
        M.box(px, py0 + 4.2 * SC, pz, ux, uz, 3.8 * SC, 1.35 * SC, 9.6 * SC, 'steel_dark', 'white_arch',
              rk_front='timing_led', rk_back='timing_led')
        M.box(px, py0 + 13.8 * SC, pz, ux, uz, 4.0 * SC, 1.55 * SC, 0.7 * SC, 'white_arch', 'white_arch')


def add_aaa_start_gantry(M, ctx, idx, lod='q'):
    """Open galvanized steel space-frame Start/Finish Gantry Bridge with 5 suspended FIA Start Light Pods."""
    is_q = (lod == 'q')
    idx = idx % ctx['n']
    C, Z, tg, nr, B, halb = ctx['C'], ctx['Z'], ctx['tg'], ctx['nr'], ctx['B'], ctx['halb']
    seite = ctx['seite']
    gcx, gcz = float(C[idx, 0]), float(C[idx, 1])
    tx, tz = float(tg[idx, 0]), float(tg[idx, 1])
    rx, rz = float(nr[idx, 0]), float(nr[idx, 1])
    y_trk = float(Z[idx])
    y_cl = y_trk + 6.7 * SC

    lat_r = halb + (float(B[idx]) if seite > 0 else 0.0) + 4.8 * SC
    lat_l = halb + (float(B[idx]) if seite < 0 else 0.0) + 4.8 * SC
    cx_mid = gcx + rx * ((lat_r - lat_l) * 0.5)
    cz_mid = gcz + rz * ((lat_r - lat_l) * 0.5)
    span_u = lat_r + lat_l

    # Box axes: ux,uz along track right (+nr), so +v = (-rz, rx) = -tg (FACES ONCOMING CARS!)
    ux, uz = rx, rz
    assert abs((-uz) - (-tx)) < 1e-4 and abs(ux - (-tz)) < 1e-4

    # 1. Twin lattice support towers outside track & pit lane
    for lat_p in (-lat_l, lat_r):
        px, pz = gcx + rx * lat_p, gcz + rz * lat_p
        yp = ctx['ground_y'](px, pz)
        # Concrete plinth
        M.box(px, yp - 2.2 * SC, pz, ux, uz, 1.9 * SC, 2.0 * SC, 3.0 * SC, 'conc_dark', 'conc_wall')
        # 4 tubular steel tower legs + cross ties
        for su in (-0.65 * SC, 0.65 * SC):
            for sv in (-0.65 * SC, 0.65 * SC):
                lx = px + ux * su - tx * sv
                lz = pz + uz * su - tz * sv
                M.cylinder((lx, yp + 0.5 * SC, lz), (lx, y_cl + 2.4 * SC, lz), 0.16 * SC, 0.16 * SC, 8 if is_q else 6, 'galv_steel')
        if is_q:
            for yh in np.linspace(yp + 2.0 * SC, y_cl + 1.8 * SC, 4):
                M.box(px, yh, pz, ux, uz, 1.45 * SC, 1.45 * SC, 0.18 * SC, 'steel_dark', 'steel_dark')

    # 2. Overhead open space-frame steel truss bridge + motorsport timing fascia banner (SACHSENRING)
    # Lower deck & top truss chords
    M.box(cx_mid, y_cl, cz_mid, ux, uz, span_u + 1.8 * SC, 1.45 * SC, 0.34 * SC, 'steel_dark', 'galv_steel', rk_bot='steel_dark')
    M.box(cx_mid, y_cl + 2.05 * SC, cz_mid, ux, uz, span_u + 1.8 * SC, 1.45 * SC, 0.28 * SC, 'galv_steel', 'roof_metal')
    # Vertical & diagonal truss struts in q
    if is_q:
        n_seg = max(8, int((span_u / SC) / 3.2))
        for k in range(n_seg + 1):
            su = -span_u * 0.5 + k * (span_u / n_seg)
            sx, sz = cx_mid + ux * su, cz_mid + uz * su
            for sv in (-0.60 * SC, 0.60 * SC):
                M.cylinder((sx - tx*sv, y_cl + 0.2*SC, sz - tz*sv), (sx - tx*sv, y_cl + 2.1*SC, sz - tz*sv),
                           0.08 * SC, 0.08 * SC, 6, 'galv_steel')
    # Neutral SACHSENRING fascia banner on front (oncoming) & back
    M.box(cx_mid - tx * (0.82 * SC), y_cl + 0.25 * SC, cz_mid - tz * (0.82 * SC),
          ux, uz, span_u + 1.4 * SC, 0.22 * SC, 1.78 * SC, 'steel_dark', 'white_arch', rk_front='gantry_ban', rk_back='steel_dark')
    M.box(cx_mid + tx * (0.82 * SC), y_cl + 0.25 * SC, cz_mid + tz * (0.82 * SC),
          ux, uz, span_u + 1.4 * SC, 0.22 * SC, 1.78 * SC, 'steel_dark', 'white_arch', rk_back='gantry_ban', rk_front='steel_dark')

    # 3. 5 Suspended FIA Start Light Pods centered over the racing track (gcx, gcz)!
    for k_amp in range(-2, 3):
        ax = gcx + rx * (k_amp * 2.15 * SC) - tx * (1.15 * SC)
        az = gcz + rz * (k_amp * 2.15 * SC) - tz * (1.15 * SC)
        # Hanger bracket
        M.cylinder((ax, y_cl - 0.1 * SC, az), (ax, y_cl + 0.5 * SC, az), 0.08 * SC, 0.08 * SC, 6, 'galv_steel')
        # Light pod housing w/ front FIA 4-lens face facing oncoming cars (-tg = +v)!
        M.box(ax, y_cl - 1.05 * SC, az, ux, uz, 0.88 * SC, 0.45 * SC, 1.08 * SC, 'steel_dark', 'steel_dark', rk_front='fia_lights')
        # Top & side anti-glare sun visor hood
        if is_q:
            M.box(ax - tx * (0.34 * SC), y_cl - 0.04 * SC, az - tz * (0.34 * SC), ux, uz, 0.92 * SC, 0.32 * SC, 0.08 * SC, 'steel_dark', 'steel_dark')


def add_marshal_booth(M, ctx, idx, side_sg, lat_m, lod='q'):
    """Grounded AAA motorsport Marshal Post w/ concrete plinth, glazed observation cab, overhang roof & flagpole."""
    is_q = (lod == 'q')
    idx = idx % ctx['n']
    C, nr = ctx['C'], ctx['nr']
    px = float(C[idx, 0] + nr[idx, 0] * side_sg * lat_m * SC)
    pz = float(C[idx, 1] + nr[idx, 1] * side_sg * lat_m * SC)
    clr, _ = ctx['clearance_m'](px, pz)
    if clr < 6.5:
        return False
    fx, fz = float(-side_sg * nr[idx, 0]), float(-side_sg * nr[idx, 1])
    ux, uz = fz, -fx
    y0 = ctx['ground_y'](px, pz)
    M.box(px, y0 - 2.0 * SC, pz, ux, uz, 3.3 * SC, 2.5 * SC, 2.55 * SC, 'conc_dark', 'conc_wall')
    M.box(px, y0 + 0.55 * SC, pz, ux, uz, 3.1 * SC, 2.3 * SC, 2.25 * SC, 'marshal_cab', 'roof_metal', rk_front='marshal_cab')
    M.box(px + fx * (0.3 * SC), y0 + 2.80 * SC, pz + fz * (0.3 * SC), ux, uz, 3.7 * SC, 3.1 * SC, 0.32 * SC, 'white_arch', 'roof_metal')
    if is_q:
        M.cylinder((px + ux * 1.45 * SC, y0 + 2.8 * SC, pz + uz * 1.45 * SC),
                   (px + ux * 1.45 * SC, y0 + 6.6 * SC, pz + uz * 1.45 * SC), 0.06 * SC, 0.04 * SC, 6, 'galv_steel')
    return True


def add_floodlight_tower(M, ctx, idx, side_sg, lat_m, h_m=28.0, lod='q'):
    """4-leg galvanized steel lattice stadium floodlight tower facing the track."""
    is_q = (lod == 'q')
    idx = idx % ctx['n']
    C, nr = ctx['C'], ctx['nr']
    px = float(C[idx, 0] + nr[idx, 0] * side_sg * lat_m * SC)
    pz = float(C[idx, 1] + nr[idx, 1] * side_sg * lat_m * SC)
    clr, _ = ctx['clearance_m'](px, pz)
    if clr < 9.5:
        return False
    fx, fz = float(-side_sg * nr[idx, 0]), float(-side_sg * nr[idx, 1])
    ux, uz = fz, -fx
    y0 = ctx['ground_y'](px, pz)
    M.box(px, y0 - 2.2 * SC, pz, ux, uz, 4.2 * SC, 4.2 * SC, 3.2 * SC, 'conc_dark', 'conc_wall')
    for su in (-1.0, 1.0):
        for sv in (-1.0, 1.0):
            p0 = (px + ux * su * 1.5 * SC + fx * sv * 1.5 * SC, y0 + 0.8 * SC, pz + uz * su * 1.5 * SC + fz * sv * 1.5 * SC)
            p1 = (px + ux * su * 0.5 * SC + fx * sv * 0.5 * SC, y0 + h_m * SC, pz + uz * su * 0.5 * SC + fz * sv * 0.5 * SC)
            M.cylinder(p0, p1, 0.16 * SC, 0.11 * SC, 6, 'galv_steel')
    if is_q:
        for t_f in (0.25, 0.50, 0.75):
            hw = (1.5 * (1.0 - t_f) + 0.5 * t_f) * 2.0 * SC
            M.box(px, y0 + (0.8 + t_f * (h_m - 0.8)) * SC, pz, ux, uz, hw, hw, 0.16 * SC, 'steel_dark', 'steel_dark')
    # Tilted LED floodlight head facing +v (towards track)
    M.tilted_box(px + fx * (0.6 * SC), y0 + (h_m + 1.4) * SC, pz + fz * (0.6 * SC),
                 ux, uz, 6.2 * SC, 1.2 * SC, 3.4 * SC, math.radians(-24.0), 'steel_dark', rk_front='lamp_glow')
    return True


def add_grounded_sign(M, ctx, idx, side_sg, lat_m, w_m, h_m, bot_m, rk_front, lod='q'):
    """Grounded twin-post galvanized steel braking/chevron board facing oncoming cars (-tg)."""
    is_q = (lod == 'q')
    idx = idx % ctx['n']
    C, tg, nr = ctx['C'], ctx['tg'], ctx['nr']
    px = float(C[idx, 0] + nr[idx, 0] * side_sg * lat_m * SC)
    pz = float(C[idx, 1] + nr[idx, 1] * side_sg * lat_m * SC)
    clr, _ = ctx['clearance_m'](px, pz)
    if clr < 2.2:
        return False
    # Face normal (+v) = -tg (facing oncoming driver) => ux,uz = +nr!
    ux, uz = float(nr[idx, 0]), float(nr[idx, 1])
    tx, tz = float(tg[idx, 0]), float(tg[idx, 1])
    y0 = ctx['ground_y'](px, pz)
    z0 = y0 + bot_m * SC
    w_u, h_u = w_m * SC, h_m * SC
    # Twin grounded cylindrical galvanized posts behind board (+tg)
    for off in (-w_u * 0.34, w_u * 0.34):
        sx = px + ux * off + tx * (0.10 * SC)
        sz = pz + uz * off + tz * (0.10 * SC)
        M.cylinder((sx, y0 - 1.8 * SC, sz), (sx, z0 + h_u * 0.88, sz), 0.055 * SC, 0.055 * SC, 10 if is_q else 6, 'galv_steel')
    M.box(px, z0, pz, ux, uz, w_u, 0.08 * SC, h_u, 'galv_steel', 'galv_steel', rk_front=rk_front, rk_back='galv_steel')
    return True


def add_pit_attenuator(M, ctx, pt_end, dir_out, lod='q'):
    """Tapered FIA yellow/black pit-wall impact attenuator + 24-seg stacked tire buffer nose."""
    is_q = (lod == 'q')
    d = np.asarray(dir_out, float); d /= (np.linalg.norm(d) + 1e-12)
    nx_p = pt_end[0] + d[0] * 1.35 * SC
    nz_p = pt_end[1] + d[1] * 1.35 * SC
    y0 = ctx['ground_y'](nx_p, nz_p)
    # Front (+v) along d -> ux,uz = (d[1], -d[0])
    ux, uz = float(d[1]), float(-d[0])
    M.box(nx_p, y0 - 0.3 * SC, nz_p, ux, uz, 0.96 * SC, 2.3 * SC, 1.32 * SC, 'attenuator', 'attenuator', rk_front='attenuator')
    tx, tz = nx_p + d[0] * 1.35 * SC, nz_p + d[1] * 1.35 * SC
    segs = 24 if is_q else 10
    for k in range(3):
        M.cylinder((tx, y0 - 0.05 * SC + k * 0.34 * SC, tz), (tx, y0 + 0.27 * SC + k * 0.34 * SC, tz),
                   0.38 * SC, 0.38 * SC, segs, 'steel_dark', cap1=True)


# =============================================================================
# 5. PENIBLE sachsenring.json AUDIT (KERBS, MARKINGS, CLEAN RUNOFFS, BARRIERS)
# =============================================================================
def gauss1d_wrap(arr, sigma):
    r = max(1, int(math.ceil(sigma * 3.0)))
    x = np.arange(-r, r + 1, dtype=np.float64)
    k = np.exp(-0.5 * (x / sigma) ** 2); k /= k.sum()
    return np.convolve(np.concatenate([arr[-r:], arr, arr[:r]]), k, mode='valid')


def smooth_runoff_ribbon(C, nr, halb, B, seite, i0, i1, side_sg, w_start_m, w_peak_m, w_end_m, lat_divs=2):
    """Build butter-smooth dense quad-strip runoff apron triangles tucked cleanly under track edge!"""
    n = len(C)
    span = (i1 - i0) % n
    if span < 4:
        return []
    idxs = [(i0 + k) % n for k in range(span + 1)]
    # Subsample every 2 pts (~3.1m along track -> ultra-smooth curve, compact triangle count!)
    idxs = idxs[::2]
    if idxs[-1] != i1 % n:
        idxs.append(i1 % n)
    m = len(idxs)
    tris = []
    # Precompute inner (tucked at halb+1.7) and outer edge rings
    rings = [[] for _ in range(lat_divs + 1)]
    for k, ii in enumerate(idxs):
        u = k / float(max(1, m - 1))
        # Smooth ease-in / plateau / ease-out width profile
        if u < 0.16:
            t = u / 0.16
            wm = w_start_m + (w_peak_m - w_start_m) * (t * t * (3 - 2 * t))
        elif u > 0.84:
            t = (1.0 - u) / 0.16
            wm = w_end_m + (w_peak_m - w_end_m) * (t * t * (3 - 2 * t))
        else:
            wm = w_peak_m
        b_eff = B[ii] if (side_sg * seite > 0) else 0.0
        d_in = halb + b_eff + 1.65
        d_out = d_in + wm * SC
        for r in range(lat_divs + 1):
            frac = r / float(lat_divs)
            d = d_in + (d_out - d_in) * frac
            p = C[ii] + nr[ii] * (side_sg * d)
            rings[r].append((round(float(p[0]), 2), round(float(p[1]), 2)))
    for r in range(lat_divs):
        R0, R1 = rings[r], rings[r + 1]
        for k in range(m - 1):
            a, b, c, d = R0[k], R0[k + 1], R1[k + 1], R1[k]
            tris.extend([a[0], a[1], b[0], b[1], c[0], c[1], a[0], a[1], c[0], c[1], d[0], d[1]])
    return tris


def subdivide_tris_max_edge(tri_flat, max_edge_u):
    t = np.asarray(tri_flat, float).reshape(-1, 3, 2)
    out = []
    def rec(a, b, c, depth=0):
        l0 = math.hypot(b[0]-a[0], b[1]-a[1])
        l1 = math.hypot(c[0]-b[0], c[1]-b[1])
        l2 = math.hypot(a[0]-c[0], a[1]-c[1])
        if max(l0, l1, l2) <= max_edge_u or depth >= 3:
            out.extend([round(a[0], 2), round(a[1], 2), round(b[0], 2), round(b[1], 2), round(c[0], 2), round(c[1], 2)])
            return
        ab = ((a[0]+b[0])*0.5, (a[1]+b[1])*0.5)
        bc = ((b[0]+c[0])*0.5, (b[1]+c[1])*0.5)
        ca = ((c[0]+a[0])*0.5, (c[1]+a[1])*0.5)
        rec(a, ab, ca, depth+1); rec(ab, b, bc, depth+1); rec(ca, bc, c, depth+1); rec(ab, bc, ca, depth+1)
    for q in t:
        rec(tuple(q[0]), tuple(q[1]), tuple(q[2]))
    return out


def upgrade_track_json(tj, ctx):
    C, tg, nr, B, n, halb, seite = ctx['C'], ctx['tg'], ctx['nr'], ctx['B'], ctx['n'], ctx['halb'], ctx['seite']
    ds_m = np.hypot(*(np.roll(C, -1, axis=0) - C).T) / SC
    th = np.unwrap(np.arctan2(tg[:, 1], tg[:, 0]))
    kap = gauss1d_wrap(np.gradient(th) / np.maximum(0.2, ds_m), 5.5)

    # Pit bay span (left side, seite = -1 in nr coords)
    pit_nz = np.where(B > 0.2)[0]
    ip0, ip1 = int(pit_nz[0]), int(pit_nz[-1])

    # ---- A. CLEAN UP JAGGED SAWTOOTH BELAG ASPHALT TRIANGLES! ----
    new_belag = []
    kies_pts = []
    for bel in tj.get('belag') or []:
        if bel.get('art') == 'kies':
            # Keep OSM gravel traps cleanly subdivided (<= 16m edges)
            tri_clean = subdivide_tris_max_edge(bel.get('tri') or [], 16.0 * SC)
            new_belag.append({'art': 'kies', 'tri': tri_clean})
            kies_pts.append(np.array(tri_clean, float).reshape(-1, 2))
    kies_arr = np.vstack(kies_pts) if kies_pts else np.zeros((0, 2))

    # Build butter-smooth dense paved runoff aprons (ZERO jagged sawtooth shark-fins along straights/pit!)
    asph_tris = []
    # 1) Pit-lane outer paddock paved apron behind the pit bay (left side -1, smooth 11m working pad)
    asph_tris.extend(smooth_runoff_ribbon(C, nr, halb, B, seite, ip0 - 12, ip1 + 14, -1, 1.5, 13.0, 2.0, lat_divs=2))
    # 2) Clean paved FIA runoff verges at authentic Sachsenring asphalt runoff zones (never overlapping gravel!)
    runoff_specs = [
        # (i0, i1, side_sg, w_start_m, w_peak_m, w_end_m)
        (165,  248, -1, 1.2, 6.5, 1.2),   # T1 Nordkurve outer tarmac verge ahead of gravel
        (275,  375, +1, 1.2, 6.2, 1.2),   # T2 outer tarmac apron
        (420,  530, -1, 1.2, 7.0, 1.2),   # T3 Omega entry outer apron
        (595,  660, +1, 1.2, 6.5, 1.2),   # T5 Omega inner/outer paved apron
        (670,  735, +1, 1.2, 6.0, 1.2),   # T6 Karthalle outer verge
        (800,  915, +1, 1.2, 5.8, 1.2),   # T7/T8 fast left outer tarmac verge
        (1060, 1135, +1, 1.2, 6.2, 1.2),  # T9/T10 outer verge
        (1225, 1280, +1, 1.2, 6.8, 1.2),  # T11 Ralf-Waldmann outer verge
        (1310, 1375, +1, 1.2, 6.5, 1.2),  # T12 Waterfall entry outer verge
        (1450, 1510, -1, 1.2, 5.5, 1.2),  # T13 right kink outer verge
        (1780, 1890, +1, 1.2, 7.2, 1.2),  # T14 Sachsenkurve paved verge before gravel
        (2020, 2115, +1, 1.2, 7.5, 1.2),  # T15 Queckenberg paved exit runoff
    ]
    for i0, i1, sgn, ws, wp, we in runoff_specs:
        asph_tris.extend(smooth_runoff_ribbon(C, nr, halb, B, seite, i0, i1, sgn, ws, wp, we, lat_divs=2))

    # Filter out any asphalt triangle whose centroid overlaps a gravel trap (kies has priority!)
    if len(kies_arr) and asph_tris:
        at = np.array(asph_tris, float).reshape(-1, 3, 2)
        cen = at.mean(axis=1)
        keep_a = []
        # Fast coarse bbox check per triangle
        for ti in range(len(at)):
            cx, cy = cen[ti]
            d2 = (kies_arr[:, 0] - cx) ** 2 + (kies_arr[:, 1] - cy) ** 2
            if d2.min() > (3.2 * SC) ** 2:
                keep_a.append(at[ti])
        asph_tris = np.array(keep_a, float).reshape(-1).round(2).tolist() if keep_a else asph_tris

    new_belag.append({'art': 'asphalt', 'quelle': 'satellit', 'tri': asph_tris})
    tj['belag'] = new_belag

    # ---- B. PENIBLE KERB & TRACK MARKINGS AUDIT (markierungen + flaechen) ----
    KAPS = 1.0 / 185.0
    kurven = []
    i = 0
    while i < n:
        if abs(kap[i]) > KAPS:
            sg_k = 1 if kap[i] > 0 else -1
            j = i
            while j + 1 < n and kap[j + 1] * sg_k > KAPS:
                j += 1
            if (j - i) * ds_m.mean() >= 16.0:
                kurven.append((i, j, sg_k))
            i = j + 1
        else:
            i += 1

    # Track occupied index ranges per side to guarantee ZERO overlapping kerbs!
    used_kerb = {1: np.zeros(n, dtype=bool), -1: np.zeros(n, dtype=bool)}

    def kerb_pts(i0, i1, sg_k, lat_u):
        pts_out = []
        for k in range(i0, i1 + 1, 2):
            km = k % n
            if sg_k == seite and B[km] > 0.25:
                continue
            if used_kerb[sg_k][km]:
                continue
            used_kerb[sg_k][km] = True
            q = C[km] + nr[km] * (sg_k * lat_u)
            pts_out.append([round(float(q[0]), 2), round(float(q[1]), 2)])
        return pts_out

    def line_pts(i0, i1, lat_fn, step=2):
        pts_out = []
        span = (i1 - i0) % n
        for k in range(0, span + 1, step):
            km = (i0 + k) % n
            q = C[km] + nr[km] * lat_fn(km)
            pts_out.append([round(float(q[0]), 2), round(float(q[1]), 2)])
        return pts_out

    # Sachsenring authentic MotoGP/GT3 Red-Yellow kerbs + FIA Red-White accent exit kerbs
    KERB_ROT = [0.84, 0.14, 0.12]
    KERB_GELB = [0.96, 0.78, 0.10]
    KERB_WEISS = [0.94, 0.94, 0.92]
    VERGE_GRUEN = [0.10, 0.44, 0.18]
    VERGE_ROT = [0.76, 0.14, 0.13]
    mk = []
    flaechen = []
    kerb_lat = halb + 1.08  # width 2.16 -> [halb + 0.00 .. halb + 2.16] flush against white edge line!

    for ci, (i0, i1, sg_k) in enumerate(kurven):
        L1 = i1 - i0
        maxk = float(np.abs(kap[i0:i1 + 1]).max())
        # Inner apex kerb (classic Sachsenring red-yellow)
        z_in = kerb_pts(int(i0 + L1 * 0.08), int(i0 + L1 * 0.92), sg_k, kerb_lat)
        if len(z_in) > 3:
            mk.append({'b': 2.16, 'farbe': KERB_ROT, 'farbe2': KERB_GELB, 'streifen': 1.84, 'pts': z_in})
        # Outer exit kerb (extending smoothly down exit!)
        ex0, ex1 = int(i0 + L1 * 0.56), int(i0 + L1 * 1.0) + 18
        z_ex = kerb_pts(ex0, ex1, -sg_k, kerb_lat)
        if len(z_ex) > 3:
            c2 = KERB_WEISS if (maxk > 1.0 / 60.0) else KERB_GELB
            mk.append({'b': 2.16, 'farbe': KERB_ROT, 'farbe2': c2, 'streifen': 1.84, 'pts': z_ex})
            # MotoGP / FIA painted green track-limits outer apron right behind major exit kerbs!
            if maxk > 1.0 / 85.0:
                v_pts = []
                for k in range(ex0 + 2, ex1 - 2, 2):
                    km = k % n
                    if -sg_k == seite and B[km] > 0.25:
                        continue
                    q = C[km] + nr[km] * (-sg_k * (halb + 2.75))
                    v_pts.append([round(float(q[0]), 2), round(float(q[1]), 2)])
                if len(v_pts) > 3:
                    mk.append({'b': 1.15, 'farbe': VERGE_GRUEN, 'pts': v_pts})
        # Outer entry braking kerb before tight braking corners (T1, Omega, Karthalle, Ralf-Waldmann, Sachsenkurve, Queckenberg)
        if maxk > 1.0 / 82.0:
            z_en = kerb_pts(int(i0 - 16), int(i0 + L1 * 0.16), -sg_k, kerb_lat)
            if len(z_en) > 3:
                mk.append({'b': 2.16, 'farbe': KERB_ROT, 'farbe2': KERB_GELB, 'streifen': 1.84, 'pts': z_en})

    # ---- C. CRISP PIT LANE & TRACK MARKINGS (blend lines, working lane, 18 pit boxes, speed bars, gore) ----
    # 1. Pit-entry solid white blend line (left side entering pit bay)
    mk.append({'b': 0.36, 'farbe': [0.95, 0.95, 0.93],
               'pts': line_pts(ip0 - 28, ip0 + 18, lambda k: -(halb + max(0.0, B[k] * 0.22) + 0.35), step=2)})
    # 2. Pit-exit solid white blend line (extending smoothly down S/F straight past pit exit!)
    mk.append({'b': 0.36, 'farbe': [0.95, 0.95, 0.93],
               'pts': line_pts(ip1 - 14, (ip1 + 42) % n, lambda k: -(halb + max(0.0, B[k] * 0.22) + 0.35), step=2)})
    # 3. Pit-lane fast-lane / working-lane dashed white separator line along the pit straight
    mk.append({'b': 0.28, 'farbe': [0.94, 0.94, 0.92], 'strich': [3.2, 2.8],
               'pts': line_pts(ip0 + 14, ip1 - 14, lambda k: -(halb + B[k] * 0.62), step=2)})
    # 4. Pit-lane outer white curb line along pit garage apron
    mk.append({'b': 0.32, 'farbe': [0.94, 0.94, 0.92],
               'pts': line_pts(ip0 + 12, ip1 - 12, lambda k: -(halb + B[k] - 0.45), step=2)})
    # 5. Pit-entry & pit-exit transverse white/red speed-limit lines across pit lane
    for idx_sl, col_sl in ((ip0 + 15, [0.95, 0.95, 0.93]), (ip1 - 15, [0.95, 0.95, 0.93])):
        pA = C[idx_sl] - nr[idx_sl] * (halb + 3.6)
        pB = C[idx_sl] - nr[idx_sl] * (halb + B[idx_sl] - 0.4)
        mk.append({'b': 0.55, 'farbe': col_sl, 'pts': [[round(float(pA[0]), 2), round(float(pA[1]), 2)],
                                                      [round(float(pB[0]), 2), round(float(pB[1]), 2)]]})
    # 6. 16 crisp FIA Pit-Box Stall Brackets along the working lane (left side)
    pit_boxes = np.linspace(ip0 + 20, ip1 - 20, 16)
    for bi, fidx in enumerate(pit_boxes):
        ii = int(round(fidx)) % n
        lat_in = -(halb + B[ii] * 0.64)
        lat_out = -(halb + B[ii] - 0.60)
        p_c = C[ii]
        t_v, n_v = tg[ii], nr[ii]
        hl = 2.6 * SC
        p0 = p_c + n_v * lat_out - t_v * hl
        p1 = p_c + n_v * lat_in - t_v * hl
        p2 = p_c + n_v * lat_in + t_v * hl
        p3 = p_c + n_v * lat_out + t_v * hl
        col_b = [0.93, 0.93, 0.91] if (bi % 2 == 0) else [0.92, 0.76, 0.14]
        mk.append({'b': 0.24, 'farbe': col_b,
                   'pts': [[round(float(q[0]), 2), round(float(q[1]), 2)] for q in (p0, p1, p2, p3)]})

    # 7. Painted white gore triangles at pit-wall start & end (flaechen)
    gore_tris = []
    steg_pts = (tj.get('steg') or {}).get('pts') or []
    if len(steg_pts) >= 4:
        for (pa, pb) in ((np.array(steg_pts[0]), np.array(steg_pts[1])), (np.array(steg_pts[-1]), np.array(steg_pts[-2]))):
            d_v = pa - pb; d_v /= (np.linalg.norm(d_v) + 1e-12)
            perp = np.array([-d_v[1], d_v[0]])
            tip = pa + d_v * (6.0 * SC)
            wL = pa + perp * 1.35
            wR = pa - perp * 1.35
            gore_tris.append([round(float(wL[0]), 2), round(float(wL[1]), 2),
                              round(float(wR[0]), 2), round(float(wR[1]), 2),
                              round(float(tip[0]), 2), round(float(tip[1]), 2)])
    if gore_tris:
        flaechen.append({'farbe': [0.94, 0.94, 0.92], 'dreiecke': gore_tris})

    tj['markierungen'] = mk
    tj['flaechen'] = flaechen

    # ---- D. CLEAN UP STRAY OVERLAPPING BARRIER SHARDS ON RIGHT OF S/F ----
    p0_sf, t0_sf, n0_sf = C[0], tg[0], nr[0]
    mauern_clean = []
    removed_shards = 0
    for m in tj.get('mauern') or []:
        mp = np.array(m.get('pts') or [], float)
        if len(mp) < 2:
            continue
        # Check if it's a tiny stray floating fragment right in front of the new Haupttribuene / Zielturm on right of S/F
        seg_len_m = float(np.hypot(*np.diff(mp, axis=0).T).sum()) / SC
        cen = mp.mean(axis=0)
        dx, dz = cen[0] - p0_sf[0], cen[1] - p0_sf[1]
        s_m = (dx * t0_sf[0] + dz * t0_sf[1]) / SC
        lat_m = (dx * n0_sf[0] + dz * n0_sf[1]) / SC
        if seg_len_m < 14.0 and -225.0 < s_m < 30.0 and 14.0 < lat_m < 45.0:
            removed_shards += 1
            continue
        mauern_clean.append(m)
    tj['mauern'] = mauern_clean

    tj.setdefault('echt', {})['v'] = '2.1.45'
    tj['echt']['randsteine'] = 'v2.1.45: Penible Sachsenring MotoGP/GT3 Kerbs (T1-T15), Track-Limits-Verges & Pit-Markierungen'
    tj['echt']['auslauf'] = 'v2.1.45: Glaette dichte Asphalt-Auslaufstreifen ohne Saegezahn-Artefakte + OSM-Kiesbetten'

    kerb_cnt = sum(1 for x in mk if x.get('streifen'))
    print(f'  sachsenring.json: kerbs={kerb_cnt}, total_markierungen={len(mk)}, flaechen={len(flaechen)}, '
          f'asphalt_tris={len(asph_tris)//6}, removed_barrier_shards={removed_shards}')


# =============================================================================
# 6. SURGICAL SZENE.BIN UPGRADE (STRIP BACKWARDS STANDS + ADD AAA ARCHITECTURE)
# =============================================================================
def strip_and_upgrade_szene(tj, ctx):
    sj_path = os.path.join(SDIR, 'szene.json')
    sb_path = os.path.join(SDIR, 'szene.bin')
    meta = json.load(open(sj_path, encoding='utf-8'))
    raw = open(sb_path, 'rb').read()
    nv, ni = int(meta['ecken']), int(meta['indizes'])
    V_old = np.frombuffer(raw, dtype='<f4', count=nv * 8).reshape(nv, 8)
    I_old = np.frombuffer(raw, dtype='<u2', offset=nv * 32, count=ni).astype(np.int64)

    p0_sf, t0_sf, n0_sf = ctx['C'][0], ctx['tg'][0], ctx['nr'][0]

    # Build clean list of preserved existing teile (idempotent: drop previous v2145_* teile!)
    old_texs = list(meta.get('texturen') or [])
    # Map old tex idx -> kept tex idx (skip our own ATLAS_NAME so we append cleanly once)
    tex_remap = {}
    new_texs = []
    for ti, td in enumerate(old_texs):
        if td.get('datei') == ATLAS_NAME:
            continue
        tex_remap[ti] = len(new_texs)
        new_texs.append(td)
    aaa_tex_idx = len(new_texs)
    new_texs.append({'datei': ATLAS_NAME, 'wdh': False})

    out_V = []
    out_I = []
    out_teile = []
    tri_counts = {'q': 0, 'p': 0}
    e_cursor = 0
    i_cursor = 0
    stripped_total = 0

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

        # Compute triangle centroids in map coords (ax, az)
        P3 = vsub[fidx, :3] * 100.0
        cen = P3.mean(axis=1)  # (ntris, 3) = (ax, ay, az)
        ax, az = cen[:, 0], cen[:, 2]

        drop = np.zeros(len(fidx), dtype=bool)
        if nm.startswith('lm_hero'):
            # Strip ONLY the backwards Omega_Stand1 (40,-180), skewed Omega_Stand2 (620,-220) & old FL_1 (-120,95)!
            # Keep Ferris wheel (-480,-400), Fan Tower (276,253), Wind Turbines, Church Spire!
            d1 = np.hypot(ax - 40.0, az - (-180.0))
            d2 = np.hypot(ax - 620.0, az - (-220.0))
            d3 = np.hypot(ax - (-120.0), az - 95.0)
            drop |= (d1 < 44.0 * SC) | (d2 < 46.0 * SC) | (d3 < 14.0 * SC)
        else:
            # Strip old crude Haupttribuene, boxy Pit Building, boxy Zielturm, and thin S/F gantry
            dx, dz = ax - p0_sf[0], az - p0_sf[1]
            s_m = (dx * t0_sf[0] + dz * t0_sf[1]) / SC
            lat_m = (dx * n0_sf[0] + dz * n0_sf[1]) / SC
            # 1. Old Haupttribuene right of S/F
            drop |= (s_m >= -234.0) & (s_m <= -142.0) & (lat_m >= 18.0) & (lat_m <= 48.0)
            # 2. Old boxy Pit Building ('Start- und Zieltuerme') left of S/F
            drop |= (s_m >= -252.0) & (s_m <= 24.0) & (lat_m >= -52.0) & (lat_m <= -18.0)
            # 3. Old round Start-Zielturm right of S/F
            drop |= (s_m >= -134.0) & (s_m <= -104.0) & (lat_m >= 46.0) & (lat_m <= 74.0)
            # 4. Old thin Start/Finish Gantry across S/F
            drop |= (s_m >= 6.0) & (s_m <= 21.0) & (lat_m >= -38.0) & (lat_m <= 26.0)

        stripped_total += int(drop.sum())
        kept_f = fidx[~drop]
        if len(kept_f) == 0:
            continue
        # Compact vertices referenced by kept_f
        uverts, inv = np.unique(kept_f.reshape(-1), return_inverse=True)
        v_clean = vsub[uverts].astype('<f4')
        i_clean = inv.astype('<u2')
        out_V.append(v_clean)
        out_I.append(i_clean)
        out_teile.append({
            'name': nm,
            'variante': int(t.get('variante', 0)),
            'tex': tex_remap[old_ti],
            'ecke0': e_cursor,
            'ecken': int(len(v_clean)),
            'index0': i_cursor,
            'indizes': int(len(i_clean)),
            'stufe': st,
        })
        e_cursor += len(v_clean)
        i_cursor += len(i_clean)
        if st in tri_counts:
            tri_counts[st] += len(i_clean) // 3

    print(f'  Stripped {stripped_total} old/backwards/crude faces from Sachsenring szene.bin (preserving all other OSM & hero landmarks)')

    # Build NEW AAA Film-Reference Architecture for both 'q' and 'p' LODs!
    prop_stats = {}
    for lod in ('q', 'p'):
        M = MeshAAA()
        # 1. Covered Main Start/Finish Grandstand (Haupttribuene, right of S/F, facing LEFT towards track!)
        add_aaa_grandstand(M, ctx, 2235, +1, 31.0, 96.0, 16.0, 13.8, seat_rk='seat_blue', with_vip=True, lod=lod)
        # 2. Start/Finish Exit Covered Grandstand (right past S/F, facing LEFT towards acceleration straight!)
        add_aaa_grandstand(M, ctx, 35, +1, 36.0, 54.0, 14.0, 12.2, seat_rk='seat_red', with_vip=False, lod=lod)
        # 3. 2-story Pit Complex 'Boxenanlage' (left of pit lane, facing RIGHT towards pit lane & track!)
        add_aaa_pit_building(M, ctx, 2265, -1, 34.0, 195.0, 14.0, n_bays=20, lod=lod)
        # 4. Iconic 24-seg Cylindrical Start- & Zielturm + LED Timing Pylon (right of S/F)
        add_sachsenring_zielturm_and_pylon(M, ctx, 2290, +1, 44.0, lod=lod)
        # 5. Open Steel Space-Frame Start/Finish Gantry Bridge + 5 FIA Start Light Pods
        add_aaa_start_gantry(M, ctx, 8, lod=lod)
        # 6. Five Track-Facing Amphitheater Grandstands (T1, Omega Nord, Omega Sued, Sachsenkurve, Queckenberg)
        add_aaa_grandstand(M, ctx, 245, -1, 48.0, 56.0, 14.0, 12.4, seat_rk='seat_red', with_vip=False, lod=lod)
        add_aaa_grandstand(M, ctx, 645, +1, 44.0, 56.0, 14.0, 12.6, seat_rk='seat_blue', with_vip=True, lod=lod)
        add_aaa_grandstand(M, ctx, 850, +1, 58.0, 56.0, 14.0, 12.4, seat_rk='seat_red', with_vip=False, lod=lod)
        add_aaa_grandstand(M, ctx, 1845, +1, 88.0, 56.0, 14.0, 12.4, seat_rk='seat_blue', with_vip=False, lod=lod)
        add_aaa_grandstand(M, ctx, 2074, +1, 82.0, 54.0, 14.0, 12.2, seat_rk='seat_red', with_vip=False, lod=lod)

        # 7. Grounded Marshal Booths (12 key corners in q, 6 in p)
        marshal_specs = [
            (180, +1, 14.5), (340, -1, 14.5), (490, +1, 14.5), (620, -1, 14.5),
            (720, -1, 14.5), (880, -1, 14.5), (1085, -1, 14.5), (1250, -1, 14.5),
            (1345, -1, 14.5), (1540, +1, 14.5), (1840, -1, 14.5), (2070, -1, 14.5),
        ]
        n_m = 0
        for ki, (mi, sg, lm) in enumerate(marshal_specs):
            if lod == 'p' and ki % 2 == 1:
                continue
            if add_marshal_booth(M, ctx, mi, sg, lm, lod=lod):
                n_m += 1

        # 8. Stadium Floodlight Towers flanking Start/Finish, T1, Omega, Queckenberg
        fl_specs = [
            (2195, +1, 24.0), (2315, +1, 26.0), (2220, -1, 46.0), (2330, -1, 46.0),
            (205, +1, 24.0), (505, +1, 26.0), (690, -1, 24.0), (2060, -1, 24.0),
        ]
        n_fl = 0
        for ki, (fi, sg, lm) in enumerate(fl_specs):
            if lod == 'p' and ki % 2 == 1:
                continue
            if add_floodlight_tower(M, ctx, fi, sg, lm, h_m=28.0, lod=lod):
                n_fl += 1

        # 9. Crisp Grounded Twin-Post 150 / 100 / 50 Braking Distance Boards before ALL 6 major braking zones!
        # T1 (177), Omega T3 (465), Karthalle T6 (669), Ralf-Waldmann T11 (1238), Sachsenkurve T14 (1771), Queckenberg T15 (2033)
        seg_m = 3639.2 / ctx['n']
        brake_zones = [
            (182, -1),   # T1 Nordkurve (right turn -> braking boards on LEFT outside)
            (470, -1),   # T3 Omega (right turn -> LEFT outside)
            (672, +1),   # T6 Karthalle (left turn -> RIGHT outside)
            (1238, +1),  # T11 Ralf-Waldmann (left turn -> RIGHT outside)
            (1778, +1),  # T14 Sachsenkurve (left turn -> RIGHT outside)
            (2035, +1),  # T15 Queckenberg (left turn -> RIGHT outside)
        ]
        n_bb = 0
        if lod == 'q':
            for apex_i, sg_out in brake_zones:
                for dist_m, rk in ((150.0, 'brake_150'), (100.0, 'brake_100'), (50.0, 'brake_50')):
                    ib = int(round(apex_i - dist_m / seg_m)) % ctx['n']
                    if add_grounded_sign(M, ctx, ib, sg_out, 11.2, 1.25, 1.20, 1.05, rk, lod=lod):
                        n_bb += 1

        # 10. Crisp Grounded Red-White Reflective Chevron Curve Boards on outer apexes
        chevron_zones = [
            (205, -1, 'chevron_r'), (215, -1, 'chevron_r'),
            (496, -1, 'chevron_r'), (508, -1, 'chevron_r'),
            (684, +1, 'chevron_l'), (696, +1, 'chevron_l'),
            (1086, +1, 'chevron_l'), (1250, +1, 'chevron_l'),
            (1340, +1, 'chevron_l'), (1472, -1, 'chevron_r'),
            (1840, +1, 'chevron_l'), (1856, +1, 'chevron_l'),
            (2068, +1, 'chevron_l'), (2082, +1, 'chevron_l'),
        ]
        n_ch = 0
        for ki, (ci, sg_out, rk) in enumerate(chevron_zones):
            if lod == 'p' and ki % 2 == 1:
                continue
            if add_grounded_sign(M, ctx, ci, sg_out, 12.2, 2.40, 1.12, 1.10, rk, lod=lod):
                n_ch += 1

        # 11. FIA Yellow/Black Pit-Wall Impact Attenuators at both ends of steg
        steg_pts = (tj.get('steg') or {}).get('pts') or []
        if len(steg_pts) >= 4:
            add_pit_attenuator(M, ctx, np.array(steg_pts[0]), np.array(steg_pts[0]) - np.array(steg_pts[1]), lod=lod)
            add_pit_attenuator(M, ctx, np.array(steg_pts[-1]), np.array(steg_pts[-1]) - np.array(steg_pts[-2]), lod=lod)

        chunks = M.pack_chunks(max_verts=52000)
        for ci, (vc, ic) in enumerate(chunks):
            out_V.append(vc)
            out_I.append(ic)
            out_teile.append({
                'name': f'v2145_{lod}' if ci == 0 else f'v2145_{lod}_{ci}',
                'variante': 0,
                'tex': aaa_tex_idx,
                'ecke0': e_cursor,
                'ecken': int(len(vc)),
                'index0': i_cursor,
                'indizes': int(len(ic)),
                'stufe': lod,
            })
            e_cursor += len(vc)
            i_cursor += len(ic)
            tri_counts[lod] += len(ic) // 3
        if lod == 'q':
            prop_stats = {'marshals': n_m, 'floodlights': n_fl, 'brake_boards': n_bb, 'chevrons': n_ch, 'aaa_tris_q': len(M.tris)}

    E_bin = np.concatenate(out_V, axis=0).astype('<f4')
    I_bin = np.concatenate(out_I, axis=0).astype('<u2')
    with open(sb_path, 'wb') as f:
        f.write(E_bin.tobytes())
        f.write(I_bin.tobytes())

    meta['texturen'] = new_texs
    meta['teile'] = out_teile
    meta['ecken'] = int(len(E_bin))
    meta['indizes'] = int(len(I_bin))
    meta['dreiecke'] = tri_counts
    json.dump(meta, open(sj_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(f'  Exported Sachsenring szene.bin ({os.path.getsize(sb_path)/1024:.1f} KB) | dreiecke={tri_counts} | teile={len(out_teile)} | props={prop_stats}')


def main():
    print('=== OmegaSim v2.1.45: SACHSENRING Photorealistic AAA Overhaul ===')
    build_atlas()
    tj = json.load(open(SJ_PATH, encoding='utf-8'))
    ctx = build_terrain_ctx(tj)
    upgrade_track_json(tj, ctx)
    json.dump(tj, open(SJ_PATH, 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
    print(f'  Saved {SJ_PATH} ({os.path.getsize(SJ_PATH)/1024:.1f} KB)')
    strip_and_upgrade_szene(tj, ctx)
    print('=== SACHSENRING OVERHAUL COMPLETE ===')


if __name__ == '__main__':
    main()
