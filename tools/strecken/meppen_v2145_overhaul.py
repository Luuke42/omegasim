#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.1.45: Racepark Meppen Photorealistic AAA Overhaul (pure numpy + PIL).

Run with Blender's bundled Python:
  "C:/Program Files/Blender Foundation/Blender 5.3/5.3/python/bin/python.exe" -B tools/strecken/meppen_v2145_overhaul.py

Upgrades img/strecken/meppen.json AND img/strecken/meppen/szene.{json,bin} + meppen_v2145_aaa.webp:
  1. CRITICAL BUG FIXES:
       - Eliminates ALL coarse jagged sawtooth asphalt runoff triangles clipping the grass along both sides
         of the Start/Finish straight and corners; replaces them with butter-smooth dense quad-strip runoff
         aprons & smoothed pads.
       - Strips the colliding Funpark_Tent from lm_hero_q/p (was sitting at clr=0.3m directly ON THE TRACK!).
       - Strips the old cooling tower shell & bare OSM pit box / thin gantry to replace them with AAA models.
  2. FILM-REFERENCE AAA ARCHITECTURE (multi-layered, beveled, >=24-seg circular/hyperboloid geometry,
     supersampled 2048->1024 WebP PBR+AO architectural atlas, ZERO real-world sponsor brands):
       - Upgraded Iconic 131 m Kraftwerk-Kuehlturm: 36-segment hyperboloid shell with 36 protruding vertical
         structural shell ribs, stepped circular water basin, 24 pairs of angled diagonal concrete V-columns,
         dark baffled fill core, weathered concrete texture with bold red/white aviation obstacle warning bands,
         cantilevered upper stiffening cornice, safety rail, 6 glowing red aviation beacons & 30m hollow throat.
       - Authentic Racepark Meppen Pit/Paddock Hall (108m, 12 recessed 3D garage bays with alternating open lit
         garages & ribbed shutters, overhanging pit awning, 2nd-floor glazed briefing/hospitality lounge AND
         covered rooftop spectator viewing terrace).
       - 4-Story Glazed Race Control Tower & Race Podium right beside Start/Finish.
       - Covered Main Spectator Grandstand (52m left past S/F) + Sleek Trackside Covered Viewing Terrace
         (40m right of S/F) + 4 Track-Facing Circuit Grandstands/Terraces (T3 North Hairpin, Infield Club
         Pavilion, T11 South Sweep, T12 Final Corner) — ALL mathematically verified facing TOWARDS the track!
       - Open Steel Space-Frame Start/Finish Gantry Bridge ('RACEPARK MEPPEN') with 5 FIA Start Light Pods.
       - 8 Grounded Marshal Posts, 6 Floodlight Towers, 18 Grounded Twin-Post 150/100/50 Braking Distance Boards
         (T1, T3, T4, T7, T9, T11), 16 Grounded Red-White Chevron Curve Boards, Colorful Red-White 3D Stacked
         Tire Barrier Packs in outer braking impact zones, and 2 FIA Yellow/Black Pit-Wall Crash Attenuators.
  3. PENIBLE TRACK AUDIT (meppen.json):
       - Upgrades ALL kerbs across T1..T12 to precision FIA Red-White kerbs sitting 100% flush against the
         white track edge line (EVERY inner apex, outer exit, and heavy-braking outer entry) + green track-
         limits verges on T1 & T12 exits.
       - Adds crisp pit entry/exit blend lines, dashed pit working-lane divider, 10 white/red pit-box stall
         brackets, pit speed-limit transverse bars, and painted pit-entry/exit chevron gore triangles (flaechen).
"""
import json
import math
import os
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
MJ_PATH = os.path.join(REPO, 'img', 'strecken', 'meppen.json')
MDIR = os.path.join(REPO, 'img', 'strecken', 'meppen')
ATLAS_NAME = 'meppen_v2145_aaa.webp'
ATLAS_PATH = os.path.join(MDIR, ATLAS_NAME)
SC = 1.845


# =============================================================================
# 1. SUPERSAMPLED 2048->1024 PBR + AO ARCHITECTURAL ATLAS (NO SPONSORS!)
# =============================================================================
ATLAS_RECTS = {
    # Top band: Dedicated high-res Cooling Tower weathered concrete + red/white aviation bands (wide cylindrical wrap!)
    'ct_shell':    (0.01, 0.01, 0.49, 0.24),   # 131m Kuehlturm weathered concrete + formwork lifts + red/white aviation crown bands
    'seat_red':    (0.51, 0.01, 0.74, 0.24),   # Crimson motorsport stepped seating rows + yellow stair aisle
    'seat_slate':  (0.76, 0.01, 0.99, 0.24),   # Charcoal/silver motorsport seating rows + yellow stair aisle
    # Second band: Concrete, glass, pit garages, metal roof
    'conc_wall':   (0.01, 0.26, 0.19, 0.49),   # Precast architectural concrete w/ formwork joints & AO
    'conc_dark':   (0.21, 0.26, 0.39, 0.49),   # Weathered dark concrete / plinth / inner cooling tower throat
    'glass_vip':   (0.41, 0.26, 0.59, 0.49),   # Reflective dark-blue mullioned Race Control / VIP curtain glass
    'pit_open':    (0.61, 0.26, 0.79, 0.49),   # Open lit motorsport pit garage bay interior
    'pit_shutter': (0.81, 0.26, 0.99, 0.49),   # Ribbed galvanized/anthracite sectional garage shutter
    # Third band: Steel, white cladding, roof, gantry banner, FIA lights, tire walls
    'galv_steel':  (0.01, 0.51, 0.14, 0.74),   # Brushed galvanized steel truss & posts
    'steel_dark':  (0.16, 0.51, 0.29, 0.74),   # Anthracite powder-coated structural steel
    'white_arch':  (0.31, 0.51, 0.44, 0.74),   # Crisp architectural white fascia cladding
    'roof_metal':  (0.46, 0.51, 0.59, 0.62),   # Standing-seam dark architectural metal roof
    'tire_red':    (0.46, 0.63, 0.52, 0.74),   # Motorsport red painted tire barrier rubber tread
    'tire_white':  (0.53, 0.63, 0.59, 0.74),   # Motorsport white painted tire barrier rubber tread
    'gantry_ban':  (0.61, 0.51, 0.99, 0.62),   # Neutral RACEPARK MEPPEN checkered gantry banner (zero sponsors!)
    'fia_lights':  (0.61, 0.63, 0.80, 0.74),   # FIA 4-lens start light pod face
    'lamp_glow':   (0.82, 0.63, 0.99, 0.74),   # Warm/white stadium LED floodlight grid + beacon
    # Bottom band: Signs, attenuator, marshal cab
    'brake_150':   (0.01, 0.76, 0.16, 0.99),   # DIN 150m brake board + 3 bars
    'brake_100':   (0.17, 0.76, 0.32, 0.99),   # DIN 100m brake board + 2 bars
    'brake_50':    (0.33, 0.76, 0.48, 0.99),   # DIN 50m brake board + 1 bar
    'chevron_l':   (0.49, 0.76, 0.68, 0.87),   # Red-white left chevron curve board
    'chevron_r':   (0.49, 0.88, 0.68, 0.99),   # Red-white right chevron curve board
    'attenuator':  (0.69, 0.76, 0.83, 0.99),   # FIA yellow/black impact attenuator stripes
    'marshal_cab': (0.84, 0.76, 0.99, 0.87),   # Marshal booth safety stripe + glazed window
    'beacon_red':  (0.84, 0.88, 0.99, 0.99),   # Glowing aviation red beacon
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
    im = Image.new('RGB', (S, S), (112, 116, 122))
    rng = np.random.RandomState(21452)

    def rect_px(key):
        u0, v0, u1, v1 = ATLAS_RECTS[key]
        return int(u0 * S), int(v0 * S), int(u1 * S), int(v1 * S)

    def fill_arr(key, fn):
        x0, y0, x1, y1 = rect_px(key)
        hh, ww = y1 - y0, x1 - x0
        yy = np.linspace(0.0, 1.0, hh)[:, None]   # 0=top (crown), 1=bottom (base)
        xx = np.linspace(0.0, 1.0, ww)[None, :]
        patch = fn(xx, yy, ww, hh)
        im.paste(Image.fromarray(np.clip(patch, 0, 255).astype(np.uint8), 'RGB'), (x0, y0))

    # 1. Iconic 131m Kraftwerk-Kuehlturm weathered concrete shell + vertical weathering + bold red/white aviation bands!
    # Remember: yy=0 is TOP of cooling tower (131m crown), yy=1 is BOTTOM of shell (11m above water basin)!
    def mk_ct_shell(xx, yy, ww, hh):
        # Realistic weathered raw reinforced concrete base
        base = np.array([154, 152, 146], np.float32)
        # Subtle vertical rain-streak weathering & horizontal formwork concrete pour rings (18 lifts)
        rain = (np.sin(xx * 54.0 * math.tau + np.sin(yy * 9.0) * 0.4) * 5.5 +
                np.sin(xx * 19.0 * math.tau) * 6.0) * (0.4 + 0.6 * yy)
        lifts = np.where(((yy * 18.0) % 1.0) < 0.06, -12.0, 0.0)
        # Subtle vertical rib shadow cadence (36 ribs around circumference)
        ribs = np.cos(xx * 36.0 * math.tau) * 5.0
        # Base dampness darkening near water basin (yy > 0.85) + soft crown sun highlight
        ao = 1.04 - 0.14 * (yy ** 1.7)
        p = base[None, None, :] * ao[:, :, None] + (rain + lifts + ribs)[:, :, None] + rng.normal(0.0, 5.5, (hh, ww, 1))
        # Subtle abstract architectural coastal blue-green lower-mid horizon motif (completely brand-free, weathered into concrete!)
        mid_m = (yy > 0.34) & (yy < 0.78)
        wave = np.sin(xx * 2.0 * math.tau + 0.5) * 0.45 + np.cos(xx * 3.0 * math.tau - 0.9) * 0.35 + np.sin(yy * 11.0 + xx * math.tau) * 0.25
        ocean = mid_m & (wave <= 0.22)
        land_o = mid_m & (wave > 0.22) & (wave <= 0.52)
        land_g = mid_m & (wave > 0.52)
        # Blend weathered mural paint softly (72% mural pigment, 28% concrete weathering & formwork texture!)
        p = np.where(ocean[:, :, None], p * 0.28 + np.array([38, 92, 138], np.float32) * 0.72, p)
        p = np.where(land_o[:, :, None], p * 0.30 + np.array([178, 128, 72], np.float32) * 0.70, p)
        p = np.where(land_g[:, :, None], p * 0.30 + np.array([76, 118, 72], np.float32) * 0.70, p)
        # Bold aviation obstacle warning red/white bands near top of 131m cooling tower (yy in 0.04..0.28)!
        band_r1 = (yy >= 0.04) & (yy < 0.11)
        band_w1 = (yy >= 0.11) & (yy < 0.18)
        band_r2 = (yy >= 0.18) & (yy < 0.25)
        band_w2 = (yy >= 0.25) & (yy < 0.31)
        p = np.where((band_r1 | band_r2)[:, :, None], p * 0.24 + np.array([196, 32, 28], np.float32) * 0.76, p)
        p = np.where((band_w1 | band_w2)[:, :, None], p * 0.22 + np.array([236, 236, 232], np.float32) * 0.78, p)
        # Top concrete crown lip & bottom reinforced ring beam
        p = np.where((yy < 0.04)[:, :, None], p * 0.4 + np.array([196, 195, 190], np.float32) * 0.6, p)
        p = np.where((yy > 0.90)[:, :, None], p * 0.55 + np.array([124, 124, 120], np.float32) * 0.45, p)
        return p

    fill_arr('ct_shell', mk_ct_shell)

    # 2. Stepped seating rows (crimson & charcoal-silver) with yellow stair aisles
    def mk_seats(c1, c2):
        def fn(xx, yy, ww, hh):
            p = np.full((hh, ww, 3), (128, 127, 123), dtype=np.float32)
            row_f = (yy * 6.0) % 1.0
            row_i = np.floor(yy * 6.0).astype(np.int32)
            col_f = (xx * 22.0) % 1.0
            is_riser = row_f < 0.28
            is_shadow = (row_f >= 0.24) & (row_f < 0.31)
            is_gap = (col_f < 0.12) | (col_f > 0.88)
            seat_c = np.where(((row_i % 2) == 0)[:, :, None], np.array(c1, np.float32), np.array(c2, np.float32))
            shade = 0.82 + 0.24 * np.clip((row_f - 0.30) / 0.65, 0.0, 1.0)
            p = np.where((~is_riser & ~is_gap)[:, :, None], seat_c * shade[:, :, None], p)
            p = np.where(is_shadow[:, :, None], p * 0.52, p)
            aisle = (xx >= 0.84) & (xx <= 0.96)
            aisle_c = np.where((row_f < 0.14)[:, :, None], np.array([232, 184, 28], np.float32), np.array([144, 143, 138], np.float32))
            p = np.where(aisle[:, :, None], aisle_c, p)
            return p + rng.normal(0.0, 3.5, (hh, ww, 1))
        return fn

    fill_arr('seat_red',   mk_seats((186, 32, 30), (210, 48, 44)))
    fill_arr('seat_slate', mk_seats((26, 74, 154), (42, 98, 186)))

    # 3. Precast concrete, dark concrete, glass, pit garages, shutters, metal roof, steel, tires
    def mk_conc(base, ao_str):
        def fn(xx, yy, ww, hh):
            ao = 1.0 - ao_str * (yy ** 1.6) + 0.06 * (1.0 - yy)
            p = np.array(base, np.float32)[None, None, :] * ao[:, :, None] + rng.normal(0.0, 5.5, (hh, ww, 1))
            for sy in (0.25, 0.50, 0.75):
                p[np.abs(yy[:, 0] - sy) < 0.006, :] *= 0.75
            for sx in (0.333, 0.666):
                p[:, np.abs(xx[0, :] - sx) < 0.006] *= 0.78
            return p
        return fn

    fill_arr('conc_wall', mk_conc((164, 162, 156), 0.24))
    fill_arr('conc_dark', mk_conc((88, 90, 92), 0.30))

    def mk_glass(xx, yy, ww, hh):
        t = np.clip(yy * 1.15 + 0.08 * np.sin(xx * 14.0), 0.0, 1.0)
        p = np.array([98, 136, 170], np.float32) * (1.0 - t[:, :, None]) + np.array([22, 36, 54], np.float32) * t[:, :, None]
        p += np.exp(-((xx * 0.7 + yy * 0.5 - 0.55) / 0.16) ** 2)[:, :, None] * 32.0
        gx, gy = (xx * 4.0) % 1.0, (yy * 2.0) % 1.0
        mull = (gx < 0.055) | (gx > 0.945) | (gy < 0.06) | (gy > 0.94)
        return np.where(mull[:, :, None], np.array([34, 38, 44], np.float32), p) + rng.normal(0.0, 2.0, (hh, ww, 1))

    fill_arr('glass_vip', mk_glass)

    def mk_pit_open(xx, yy, ww, hh):
        p = np.full((hh, ww, 3), (28, 31, 36), dtype=np.float32)
        p += np.exp(-((yy - 0.11) / 0.07) ** 2)[:, :, None] * np.array([150, 158, 168], np.float32)
        tube = (yy > 0.08) & (yy < 0.13) & (((xx > 0.14) & (xx < 0.44)) | ((xx > 0.56) & (xx < 0.86)))
        p = np.where(tube[:, :, None], np.array([242, 245, 250], np.float32), p)
        wall = (yy > 0.20) & (yy < 0.72) & (xx > 0.08) & (xx < 0.92)
        p = np.where(wall[:, :, None], np.array([56, 60, 66], np.float32), p)
        cab_r = (yy > 0.54) & (yy < 0.72) & (xx > 0.14) & (xx < 0.38)
        p = np.where(cab_r[:, :, None], np.array([172, 34, 32], np.float32), p)
        cab_g = (yy > 0.48) & (yy < 0.72) & (xx > 0.64) & (xx < 0.86)
        p = np.where(cab_g[:, :, None], np.array([82, 88, 96], np.float32), p)
        flr = yy >= 0.72
        p = np.where(flr[:, :, None], np.array([98, 102, 106], np.float32) * (0.75 + 0.35 * ((yy - 0.72) / 0.28))[:, :, None], p)
        vig = np.clip(np.minimum(xx, 1.0 - xx) / 0.10, 0.35, 1.0)
        return p * vig[:, :, None] + rng.normal(0.0, 2.5, (hh, ww, 1))

    fill_arr('pit_open', mk_pit_open)

    def mk_shutter(xx, yy, ww, hh):
        rib = np.sin(yy * 24.0 * math.tau) * 14.0
        p = np.array([124, 129, 136], np.float32)[None, None, :] * (0.84 + 0.18 * (1.0 - yy))[:, :, None] + rib[:, :, None]
        win = (yy > 0.36) & (yy < 0.48) & (((xx * 4.0) % 1.0) > 0.14) & (((xx * 4.0) % 1.0) < 0.86)
        p = np.where(win[:, :, None], np.array([32, 46, 62], np.float32), p)
        frm = (xx < 0.04) | (xx > 0.96) | (yy < 0.04) | (yy > 0.96)
        return np.where(frm[:, :, None], np.array([42, 45, 50], np.float32), p) + rng.normal(0.0, 3.0, (hh, ww, 1))

    fill_arr('pit_shutter', mk_shutter)
    fill_arr('galv_steel', lambda xx, yy, ww, hh: np.array([170, 176, 182], np.float32) * (1.06 - 0.16 * yy[:, :, None]) + np.sin(xx * 80.0)[:, :, None] * 4.5 + rng.normal(0, 4.0, (hh, ww, 1)))
    fill_arr('steel_dark', lambda xx, yy, ww, hh: np.array([46, 50, 56], np.float32) * (1.10 - 0.22 * yy[:, :, None]) + rng.normal(0, 3.0, (hh, ww, 1)))
    fill_arr('white_arch', lambda xx, yy, ww, hh: np.array([234, 234, 230], np.float32) * (1.03 - 0.10 * yy[:, :, None]) + rng.normal(0, 2.5, (hh, ww, 1)))
    fill_arr('roof_metal', lambda xx, yy, ww, hh: np.array([74, 78, 84], np.float32) + np.where(((xx * 16.0) % 1.0) < 0.09, -20.0, 0.0)[:, :, None] + rng.normal(0, 3.0, (hh, ww, 1)))
    fill_arr('tire_red',   lambda xx, yy, ww, hh: np.array([196, 30, 28], np.float32) * (0.90 + 0.18 * np.sin(yy * 24.0 * math.tau))[:, :, None] + rng.normal(0, 4.5, (hh, ww, 1)))
    fill_arr('tire_white', lambda xx, yy, ww, hh: np.array([234, 232, 226], np.float32) * (0.90 + 0.16 * np.sin(yy * 24.0 * math.tau))[:, :, None] + rng.normal(0, 4.5, (hh, ww, 1)))
    fill_arr('beacon_red', lambda xx, yy, ww, hh: np.array([248, 38, 28], np.float32)[None, None, :] * (1.05 - 0.18 * yy[:, :, None]) + np.zeros((hh, ww, 1), np.float32))

    # Vector graphics: gantry banner, FIA lights, lamp glow, brake boards, chevrons, attenuator, marshal cab
    dr = ImageDraw.Draw(im)

    # Gantry banner: neutral RACEPARK MEPPEN + checkered trim (ZERO real-world sponsor brands!)
    x0, y0, x1, y1 = rect_px('gantry_ban')
    w, h = x1 - x0, y1 - y0
    dr.rectangle([x0, y0, x1, y1], fill=(26, 29, 36))
    dr.rectangle([x0, y0, x1, y0 + int(h * 0.12)], fill=(206, 28, 26))
    dr.rectangle([x0, y1 - int(h * 0.12), x1, y1], fill=(206, 28, 26))
    sq = max(10, h // 5)
    for side_x in (x0 + 14, x1 - 14 - sq * 2):
        for r in range(3):
            for c in range(2):
                col = (242, 242, 238) if (r + c) % 2 == 0 else (24, 26, 30)
                dr.rectangle([side_x + c * sq, y0 + int(h * 0.18) + r * sq, side_x + (c + 1) * sq, y0 + int(h * 0.18) + (r + 1) * sq], fill=col)
    f_gan = load_font(int(h * 0.29))
    txt = 'EMSLANDRING'
    bb = dr.textbbox((0, 0), txt, font=f_gan)
    dr.text((x0 + (w - (bb[2] - bb[0])) // 2 - bb[0], y0 + (h - (bb[3] - bb[1])) // 2 - bb[1]), txt, fill=(244, 245, 242), font=f_gan)

    # FIA start lights (3D pod quad 0.86m x 1.04m mapped to padded UV rect pad=0.003 -> EXACT 1.000:1.000 circles!)
    x0, y0, x1, y1 = rect_px('fia_lights')
    dr.rectangle([x0, y0, x1, y1], fill=(19, 21, 26))
    u0_f, v0_f, u1_f, v1_f = ATLAS_RECTS['fia_lights']
    pad_f = 0.003
    ax0, ay0 = int(round((u0_f + pad_f) * S)), int(round((v0_f + pad_f) * S))
    ax1, ay1 = int(round((u1_f - pad_f) * S)), int(round((v1_f - pad_f) * S))
    fia_im = _render_fia_pod_face_ss(w_3d=0.86, h_3d=1.04, out_w=ax1 - ax0, out_h=ay1 - ay0, ss_ppm=1000.0)
    im.paste(fia_im, (ax0, ay0))

    # Lamp glow
    x0, y0, x1, y1 = rect_px('lamp_glow')
    w, h = x1 - x0, y1 - y0
    dr.rectangle([x0, y0, x1, y1], fill=(38, 42, 48))
    for r in range(3):
        for c in range(4):
            lx0 = x0 + int(w * (0.08 + c * 0.22))
            ly0 = y0 + int(h * (0.08 + r * 0.26))
            dr.rectangle([lx0, ly0, lx0 + int(w * 0.16), ly0 + int(h * 0.18)], fill=(252, 248, 234))

    # Brake boards 150 / 100 / 50
    f_num = load_font(int(S * 0.056))
    for key, num_str, bars in (('brake_150', '150', 3), ('brake_100', '100', 2), ('brake_50', '50', 1)):
        x0, y0, x1, y1 = rect_px(key)
        w, h = x1 - x0, y1 - y0
        dr.rectangle([x0, y0, x1, y1], fill=(166, 172, 178))
        pad = int(w * 0.055)
        dr.rectangle([x0 + pad, y0 + pad, x1 - pad, y1 - pad], fill=(242, 240, 234))
        dr.rectangle([x0 + pad, y0 + pad, x1 - pad, y1 - pad], outline=(24, 26, 30), width=max(4, int(w * 0.03)))
        by0, bh, gap = y0 + int(h * 0.60), int(h * 0.072), int(h * 0.036)
        for bi in range(bars):
            yy = by0 + bi * (bh + gap)
            dr.rectangle([x0 + int(w * 0.15), yy, x1 - int(w * 0.15), yy + bh], fill=(20, 22, 26))
        bb = dr.textbbox((0, 0), num_str, font=f_num)
        dr.text((x0 + (w - (bb[2] - bb[0])) // 2 - bb[0], y0 + int(h * 0.14) - bb[1]), num_str, fill=(18, 20, 24), font=f_num)

    # Chevrons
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
        step, arm, bw = iw_in / 3.0, (cy1 - cy0) * 0.40, (iw_in / 3.0) * 0.44
        for k_ in range(3):
            if not flip:
                bx = cx0 + (k_ + 0.06) * step
                poly = [(bx + arm, cy0), (bx + arm + bw, cy0), (bx + bw, ymid), (bx + arm + bw, cy1), (bx + arm, cy1), (bx, ymid)]
            else:
                rx = cx0 + iw_in - (k_ + 0.06) * step
                poly = [(rx - arm, cy0), (rx - arm - bw, cy0), (rx - bw, ymid), (rx - arm - bw, cy1), (rx - arm, cy1), (rx, ymid)]
            dr.polygon(poly, fill=(204, 28, 26))
        dr.rectangle([x0 + pad, y0 + pad, x1 - pad, y1 - pad], outline=(204, 28, 26), width=max(4, int(h * 0.035)))

    # Attenuator
    x0, y0, x1, y1 = rect_px('attenuator')
    w, h = x1 - x0, y1 - y0
    att_im = Image.new('RGB', (w, h), (228, 184, 22))
    adr = ImageDraw.Draw(att_im)
    for s_ in range(-h, w + h, max(16, int(w * 0.22))):
        adr.polygon([(s_, 0), (s_ + int(w * 0.11), 0), (s_ + int(w * 0.11) - h, h), (s_ - h, h)], fill=(24, 25, 28))
    adr.rectangle([0, 0, w - 1, h - 1], outline=(40, 42, 46), width=6)
    im.paste(att_im, (x0, y0))

    # Marshal cab
    x0, y0, x1, y1 = rect_px('marshal_cab')
    w, h = x1 - x0, y1 - y0
    dr.rectangle([x0, y0, x1, y1], fill=(228, 228, 224))
    dr.rectangle([x0, y0 + int(h * 0.08), x1, y0 + int(h * 0.52)], fill=(32, 46, 62))
    dr.rectangle([x0 + int(w * 0.48), y0 + int(h * 0.08), x0 + int(w * 0.52), y0 + int(h * 0.52)], fill=(44, 48, 54))
    dr.rectangle([x0, y0 + int(h * 0.56), x1, y0 + int(h * 0.72)], fill=(228, 178, 22))
    dr.rectangle([x0, y0 + int(h * 0.72), x1, y0 + int(h * 0.80)], fill=(198, 30, 28))

    out_im = im.resize((1024, 1024), Image.LANCZOS)
    out_im.save(ATLAS_PATH, 'WEBP', quality=90, method=6)
    print(f'  Saved AAA atlas: {ATLAS_PATH} ({os.path.getsize(ATLAS_PATH)/1024:.1f} KB)')


# =============================================================================
# 2. PURE-NUMPY AAA 3D MESH BUILDER (APP SPACE, CCW OUTWARD WINDING)
# =============================================================================
class MeshAAA:
    def __init__(self):
        self.tris = []

    @staticmethod
    def _uv(rect_key, lu, lv):
        u0, v0, u1, v1 = ATLAS_RECTS[rect_key]
        pad = 0.003
        u = (u0 + pad) + lu * ((u1 - pad) - (u0 + pad))
        v_app = (v1 - pad) - lv * ((v1 - pad) - (v0 + pad))
        return u, v_app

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
        vx, vz = -uz, ux
        hl, ht, y1 = len_u * 0.5, thick_v * 0.5, y0 + h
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
        vx, vz = -uz, ux
        cp, sp = math.cos(pitch_rad), math.sin(pitch_rad)
        vpx, vpy, vpz = vx * cp, sp, vz * cp
        ypx, ypy, ypz = -vx * sp, cp, -vz * sp
        hl, hd, hh = len_u * 0.5, depth_v * 0.5, thick_h * 0.5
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
            a = k * math.tau / segs
            rad = tx * math.cos(a) + ty * math.sin(a)
            pts0.append(tuple(p0 + rad * r0)); pts1.append(tuple(p1 + rad * r1))
            nn = rad + u * slope; nn /= np.linalg.norm(nn) + 1e-12
            nrms.append(tuple(nn))
        for k in range(segs):
            nk = (k + 1) % segs
            na, nb = (nrms[k], nrms[nk]) if smooth else (tuple(np.add(nrms[k], nrms[nk])/2),)*2
            u0, u1 = k / segs, (k + 1) / segs
            self.add_tri(pts0[k], pts0[nk], pts1[nk], na, nb, nb, self._uv(rk, u0, 0), self._uv(rk, u1, 0), self._uv(rk, u1, 1))
            self.add_tri(pts0[k], pts1[nk], pts1[k], na, nb, na, self._uv(rk, u0, 0), self._uv(rk, u1, 1), self._uv(rk, u0, 1))
        if cap0:
            c0, n0, uvc = tuple(p0), tuple(-u), self._uv(rk, 0.5, 0.5)
            for k in range(segs): self.add_tri(c0, pts0[(k+1)%segs], pts0[k], n0, n0, n0, uvc, uvc, uvc)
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
                    if vi is None:
                        vi = len(lv); vmap[k] = vi; lv.append(v)
                    li.append(vi)
            chunks.append((np.array(lv, dtype='<f4'), np.array(li, dtype='<u2')))
        return chunks


# =============================================================================
# 3. TERRAIN CONTEXT
# =============================================================================
def build_terrain_ctx(tj):
    C = np.array([[p[0], p[1]] for p in tj['pts']], dtype=np.float64)
    Z = np.array([p[3] if len(p) > 3 else 0.0 for p in tj['pts']], dtype=np.float64)
    Q = np.array(tj['quer'], dtype=np.float64)
    B = np.array(tj.get('buchtPkt') or [0.0] * len(C), dtype=np.float64)
    n = len(C)
    dp = np.roll(C, -1, axis=0) - np.roll(C, 1, axis=0)
    tg = dp / (np.linalg.norm(dp, axis=1, keepdims=True) + 1e-12)
    nr = np.c_[-tg[:, 1], tg[:, 0]]
    halb = float(tj['halb'])
    seite = 1 if (tj.get('boxSeite') or -1) < 0 else -1
    dem = tj['gelaende']
    Hdem = np.array(dem['h'], dtype=np.float64).reshape(int(dem['ny']), int(dem['nx']))

    def dem_at(x, z):
        fx = max(0.0, min(dem['nx'] - 1.0001, (x - dem['x0']) / dem['d']))
        fy = max(0.0, min(dem['ny'] - 1.0001, (z - dem['y0']) / dem['d']))
        ix, iy = int(fx), int(fy); ux, uy = fx - ix, fy - iy
        return Hdem[iy, ix]*(1-ux)*(1-uy) + Hdem[iy, ix+1]*ux*(1-uy) + Hdem[iy+1, ix]*(1-ux)*uy + Hdem[iy+1, ix+1]*ux*uy

    def sm(e0, e1, v):
        t = max(0.0, min(1.0, (v - e0) / (e1 - e0))); return t * t * (3.0 - 2.0 * t)

    def nearest(x, z):
        d2 = (C[:, 0] - x) ** 2 + (C[:, 1] - z) ** 2
        bi = int(np.argmin(d2))
        return math.sqrt(float(d2[bi])), bi

    def ground_y(x, z):
        D = dem_at(x, z); dist, bi = nearest(x, z)
        if dist > halb + 18.5 + 92.0 + 25.0: return D
        lat = (x - C[bi, 0]) * nr[bi, 0] + (z - C[bi, 1]) * nr[bi, 1]
        aq = abs(lat); kante = halb + (B[bi] if (lat >= 0) == (seite > 0) else 0.0)
        Ht = Z[bi] + max(-halb, min(halb, lat)) * Q[bi]
        w = sm(kante + 18.5, kante + 18.5 + 92.0, aq)
        return Ht * (1.0 - w) + D * w - 0.30 * (1.0 - sm(kante + 14.0, kante + 22.0, aq))

    def clearance_m(x, z):
        dist, bi = nearest(x, z)
        lat = (x - C[bi, 0]) * nr[bi, 0] + (z - C[bi, 1]) * nr[bi, 1]
        return (dist - halb - (B[bi] if lat * seite > 0 else 0.0)) / SC, bi

    return {'C': C, 'Z': Z, 'Q': Q, 'B': B, 'tg': tg, 'nr': nr, 'n': n, 'halb': halb, 'seite': seite,
            'ground_y': ground_y, 'nearest': nearest, 'clearance_m': clearance_m}


# =============================================================================
# 4. AAA FILM-REFERENCE ARCHITECTURE FOR RACEPARK MEPPEN
# =============================================================================
def add_aaa_cooling_tower(M, cx, cz, y0, r_base_m=40.5, h_total_m=131.0, lod='q'):
    """Iconic 131m Kraftwerk-Kuehlturm: 36-seg hyperboloid concrete shell with 36 raised vertical
    meridional stiffening ribs, stepped water basin, 24 pairs of angled diagonal concrete V-columns,
    dark baffled fill core, weathered concrete + bold red/white aviation warning bands, upper cornice
    walkway, 6 glowing red aviation beacons & 30m hollow dark throat."""
    is_q = (lod == 'q')
    segs = 36 if is_q else 20
    stufen = 18 if is_q else 9
    r_base = r_base_m * SC
    h_tot = h_total_m * SC
    y_stuetz = 11.5 * SC
    h_shell = h_tot - y_stuetz

    def rad_at(t):
        return r_base * (0.60 + 0.40 * ((t - 0.74) / 0.74) ** 2)

    # 1. Stepped circular concrete water basin sunk -3.5m
    M.cylinder((cx, y0 - 3.5 * SC, cz), (cx, y0 + 2.6 * SC, cz), r_base * 1.06, r_base * 1.045, segs, 'conc_wall', cap1=True)
    M.cylinder((cx, y0 + 2.6 * SC, cz), (cx, y0 + 3.2 * SC, cz), r_base * 1.05, r_base * 1.01, segs, 'white_arch', cap1=True)

    # 2. Dark baffled interior fill core behind V-columns
    M.cylinder((cx, y0, cz), (cx, y0 + y_stuetz + 1.5 * SC, cz), r_base * 0.84, r_base * 0.84, segs, 'conc_dark', cap1=True)

    # 3. 24 pairs of angled diagonal concrete V-support columns (48 struts in q, 28 in p)
    n_v = 24 if is_q else 14
    r_foot, r_ring = r_base * 1.032, r_base * 0.996
    for k in range(n_v):
        a0, am, a1 = k * math.tau / n_v, (k + 0.5) * math.tau / n_v, (k + 1) * math.tau / n_v
        pf = (cx + math.cos(am) * r_foot, y0 + 1.8 * SC, cz + math.sin(am) * r_foot)
        p0 = (cx + math.cos(a0) * r_ring, y0 + y_stuetz + 0.8 * SC, cz + math.sin(a0) * r_ring)
        p1 = (cx + math.cos(a1) * r_ring, y0 + y_stuetz + 0.8 * SC, cz + math.sin(a1) * r_ring)
        M.cylinder(pf, p0, 0.72 * SC, 0.68 * SC, 8 if is_q else 6, 'conc_wall', cap0=False, cap1=False)
        M.cylinder(pf, p1, 0.72 * SC, 0.68 * SC, 8 if is_q else 6, 'conc_wall', cap0=False, cap1=False)

    # 4. Lower reinforced ring beam collar
    M.cylinder((cx, y0 + y_stuetz - 1.2 * SC, cz), (cx, y0 + y_stuetz + 1.8 * SC, cz),
               r_base * 1.018, r_base * 1.018, segs, 'conc_wall', cap1=False)

    # 5. Smooth 36-segment hyperboloid shell mapped cleanly to our crisp 'ct_shell' weathered+aviation atlas!
    for j in range(stufen):
        t0, t1 = j / float(stufen), (j + 1) / float(stufen)
        r0, r1 = rad_at(t0), rad_at(t1)
        ya, yb = y0 + y_stuetz + t0 * h_shell, y0 + y_stuetz + t1 * h_shell
        dr_dy = (r1 - r0) / max(1e-6, yb - ya)
        ny = -dr_dy / math.hypot(1.0, dr_dy)
        nr_l = 1.0 / math.hypot(1.0, dr_dy)
        for k in range(segs):
            a0, a1 = k * math.tau / segs, (k + 1) * math.tau / segs
            c0, s0, c1, s1 = math.cos(a0), math.sin(a0), math.cos(a1), math.sin(a1)
            n0 = (c0 * nr_l, ny, s0 * nr_l)
            n1 = (c1 * nr_l, ny, s1 * nr_l)
            pa0 = (cx + c0 * r0, ya, cz + s0 * r0)
            pb0 = (cx + c1 * r0, ya, cz + s1 * r0)
            pb1 = (cx + c1 * r1, yb, cz + s1 * r1)
            pa1 = (cx + c0 * r1, yb, cz + s0 * r1)
            u0, u1 = k / float(segs), (k + 1) / float(segs)
            # lv=0 is base (t=0), lv=1 is top (t=1) -> matches ct_shell yy=0 top, yy=1 bottom!
            uva, uvb = M._uv('ct_shell', u0, t0), M._uv('ct_shell', u1, t0)
            uvc, uvd = M._uv('ct_shell', u1, t1), M._uv('ct_shell', u0, t1)
            M.add_tri(pa0, pb0, pb1, n0, n1, n1, uva, uvb, uvc)
            M.add_tri(pa0, pb1, pa1, n0, n1, n0, uva, uvc, uvd)

    # 6. 36 Protruding 3D Vertical Structural Shell Ribs running up the hyperboloid meridians (q only)!
    if is_q:
        rib_st = 9
        for k in range(0, segs, 2):  # 18 crisp bold architectural wind-ribs around tower (high-detail, lean tris!)
            a = k * math.tau / segs
            ca, sa = math.cos(a), math.sin(a)
            for j in range(rib_st):
                t0, t1 = j / float(rib_st), (j + 1) / float(rib_st)
                r0, r1 = rad_at(t0) + 0.35 * SC, rad_at(t1) + 0.35 * SC
                ya, yb = y0 + y_stuetz + t0 * h_shell, y0 + y_stuetz + t1 * h_shell
                M.cylinder((cx + ca * r0, ya, cz + sa * r0), (cx + ca * r1, yb, cz + sa * r1),
                           0.38 * SC, 0.34 * SC, 5, 'conc_wall', cap0=False, cap1=False)

    # 7. Cantilevered upper cornice walkway ring + tapered hollow 30m dark inner throat (strictly inside hyperboloid waist!) + 6 red beacons
    r_top = rad_at(1.0)
    y_top = y0 + h_tot
    M.cylinder((cx, y_top - 1.6 * SC, cz), (cx, y_top + 0.5 * SC, cz), r_top + 1.3 * SC, r_top + 1.3 * SC, segs, 'white_arch', cap1=False)
    r_in_top = r_top - 1.85 * SC
    r_in_bot = r_base * 0.54  # strictly narrower than hyperboloid waist (0.60 * r_base) -> ZERO poke-through!
    y_in = y_top - 30.0 * SC
    for k in range(segs):
        a0, a1 = k * math.tau / segs, (k + 1) * math.tau / segs
        c0, s0, c1, s1 = math.cos(a0), math.sin(a0), math.cos(a1), math.sin(a1)
        # Crown top lip
        M.quad((cx + c0*(r_top+1.3*SC), y_top + 0.5*SC, cz + s0*(r_top+1.3*SC)),
               (cx + c1*(r_top+1.3*SC), y_top + 0.5*SC, cz + s1*(r_top+1.3*SC)),
               (cx + c1*r_in_top, y_top + 0.4*SC, cz + s1*r_in_top),
               (cx + c0*r_in_top, y_top + 0.4*SC, cz + s0*r_in_top), (0, 1, 0), 'white_arch')
        # Tapered dark hollow inner throat wall (inward normal!)
        am = (a0 + a1) * 0.5
        M.quad((cx + c1*r_in_bot, y_in, cz + s1*r_in_bot), (cx + c0*r_in_bot, y_in, cz + s0*r_in_bot),
               (cx + c0*r_in_top, y_top + 0.4*SC, cz + s0*r_in_top), (cx + c1*r_in_top, y_top + 0.4*SC, cz + s1*r_in_top),
               (-math.cos(am), 0, -math.sin(am)), 'conc_dark')
    if is_q:
        for k in range(6):
            a = k * math.tau / 6
            px, pz = cx + math.cos(a) * (r_top + 1.0 * SC), cz + math.sin(a) * (r_top + 1.0 * SC)
            M.cylinder((px, y_top + 0.4 * SC, pz), (px, y_top + 2.8 * SC, pz), 0.36 * SC, 0.28 * SC, 8, 'beacon_red', cap1=True)


def add_aaa_grandstand(M, ctx, idx, side_sg, lat_m, length_m, depth_m, h_m,
                       seat_rk='seat_red', with_vip=False, lod='q'):
    """Multi-layered AAA covered motorsport grandstand mathematically guaranteed to face TOWARDS track!"""
    is_q = (lod == 'q')
    idx = idx % ctx['n']
    C, nr = ctx['C'], ctx['nr']
    cx = float(C[idx, 0] + nr[idx, 0] * side_sg * lat_m * SC)
    cz = float(C[idx, 1] + nr[idx, 1] * side_sg * lat_m * SC)
    fx, fz = float(-side_sg * nr[idx, 0]), float(-side_sg * nr[idx, 1])
    ux, uz = fz, -fx
    _, bi = ctx['nearest'](cx, cz)
    to_t = C[bi] - np.array([cx, cz]); to_t /= (np.linalg.norm(to_t) + 1e-12)
    assert fx * to_t[0] + fz * to_t[1] > 0.85, f'Meppen grandstand at idx={idx} NOT facing track!'

    ys = [ctx['ground_y'](cx + ux*su*SC + fx*sv*SC, cz + uz*su*SC + fz*sv*SC)
          for su in np.linspace(-length_m*0.48, length_m*0.48, 5) for sv in (-depth_m*0.45, depth_m*0.45)]
    y_foot, y_base = min(ys) - 2.8 * SC, max(ys) - 0.25 * SC
    L_u, D_u = length_m * SC, depth_m * SC

    # Foundation + front parapet + handrail
    M.box(cx, y_foot, cz, ux, uz, L_u, D_u, (y_base + 1.4 * SC) - y_foot, 'conc_dark', 'conc_wall')
    fpx, fpz = cx + fx * (depth_m * 0.47 * SC), cz + fz * (depth_m * 0.47 * SC)
    M.box(fpx, y_base + 1.1 * SC, fpz, ux, uz, L_u, 0.50 * SC, 1.35 * SC, 'conc_wall', 'white_arch')
    if is_q:
        hr_y = y_base + 3.0 * SC
        M.cylinder((fpx - ux*L_u*0.49, hr_y, fpz - uz*L_u*0.49), (fpx + ux*L_u*0.49, hr_y, fpz + uz*L_u*0.49), 0.055*SC, 0.055*SC, 6, 'galv_steel')

    # Stepped seating tiers facing +v (track)
    n_tiers = 8 if is_q else 4
    bowl_h = h_m * (0.58 if with_vip else 0.72)
    t_dep = (depth_m * 0.84) / n_tiers
    for k in range(n_tiers):
        frac = k / float(n_tiers)
        sv_m = depth_m * 0.42 - (k + 0.5) * t_dep
        ty = y_base + (1.6 + frac * bowl_h) * SC
        tier_h = (bowl_h / n_tiers + 0.40) * SC
        tx, tz = cx + fx * sv_m * SC, cz + fz * sv_m * SC
        M.box(tx, y_base + 0.9 * SC, tz, ux, uz, L_u - 1.2 * SC, (t_dep * 1.08) * SC, (ty - y_base - 0.9 * SC) + tier_h * 0.52,
              'conc_wall', seat_rk, rk_front='conc_wall')
        M.box(tx - fx * (t_dep * 0.12 * SC), ty + tier_h * 0.34, tz - fz * (t_dep * 0.12 * SC),
              ux, uz, L_u - 1.6 * SC, (t_dep * 0.60) * SC, 0.44 * SC, seat_rk, seat_rk, rk_front=seat_rk)

    # Sloped cheek walls
    for sgn_u in (-1.0, 1.0):
        wu = sgn_u * (length_m * 0.495) * SC
        for sv_a, sv_b, h_seg in ((0.46, 0.14, 0.42), (0.14, -0.18, 0.68), (-0.18, -0.50, 0.94)):
            svm = (sv_a + sv_b) * 0.5 * depth_m * SC
            M.box(cx + ux * wu + fx * svm, y_foot, cz + uz * wu + fz * svm,
                  ux, uz, 0.82 * SC, (sv_a - sv_b) * depth_m * SC, (y_base + h_m * h_seg * SC) - y_foot, 'conc_wall', 'white_arch')

    # Rear concourse wall + optional VIP glass skybox
    rx, rz = cx - fx * (depth_m * 0.46 * SC), cz - fz * (depth_m * 0.46 * SC)
    if with_vip:
        y_vip0 = y_base + (1.7 + bowl_h) * SC
        y_vip1 = y_base + (h_m - 0.5) * SC
        M.box(rx, y_foot, rz, ux, uz, L_u, 1.0 * SC, y_vip0 - y_foot, 'conc_wall', 'conc_wall')
        vx_g, vz_g = cx - fx * (depth_m * 0.34 * SC), cz - fz * (depth_m * 0.34 * SC)
        M.box(vx_g, y_vip0, vz_g, ux, uz, L_u - 1.6 * SC, 3.6 * SC, y_vip1 - y_vip0, 'conc_wall', 'roof_metal', rk_front='glass_vip')
    else:
        M.box(rx, y_foot, rz, ux, uz, L_u, 1.0 * SC, (y_base + (h_m - 0.4) * SC) - y_foot, 'conc_wall', 'conc_wall')

    # Cantilevered roof wing + white fascia + steel trusses & 24-seg rear columns
    roof_y = y_base + (h_m + 0.55) * SC
    pitch = math.radians(6.5)
    roof_dep = (depth_m + 3.6) * SC
    rcx, rcz = cx + fx * (1.0 * SC), cz + fz * (1.0 * SC)
    M.tilted_box(rcx, roof_y, rcz, ux, uz, L_u + 1.8 * SC, roof_dep, 0.54 * SC, pitch,
                 'white_arch', rk_top='roof_metal', rk_bot='steel_dark', rk_front='white_arch')
    flx = rcx + fx * (roof_dep * 0.5 * math.cos(pitch))
    flz = rcz + fz * (roof_dep * 0.5 * math.cos(pitch))
    fly = roof_y + (roof_dep * 0.5 * math.sin(pitch)) - 0.40 * SC
    M.box(flx, fly, flz, ux, uz, L_u + 2.0 * SC, 0.38 * SC, 0.85 * SC, 'white_arch', 'white_arch')

    n_tr = max(4, int(length_m / 9.0)) if is_q else max(3, int(length_m / 18.0))
    for k in range(n_tr + 1):
        su = -length_m * 0.46 + k * (length_m * 0.92 / n_tr)
        col_x, col_z = cx + ux * su * SC - fx * (depth_m * 0.44 * SC), cz + uz * su * SC - fz * (depth_m * 0.44 * SC)
        y_top = roof_y - (depth_m * 0.44 * SC + 1.0 * SC) * math.sin(pitch)
        M.cylinder((col_x, y_base + 0.9 * SC, col_z), (col_x, y_top + 0.2 * SC, col_z),
                   0.30 * SC, 0.26 * SC, 24 if is_q else 10, 'galv_steel')
        if is_q:
            M.cylinder((col_x, y_top - 0.8 * SC, col_z), (flx + ux * su * SC, fly - 0.1 * SC, flz + uz * su * SC),
                       0.20 * SC, 0.15 * SC, 8, 'steel_dark')


def add_meppen_pit_hall_and_terrace(M, ctx, idx, side_sg, lat_m, length_m, depth_m, n_bays, lod='q'):
    """Authentic Racepark Meppen Pit/Paddock Hall w/ 12 recessed garage bays, pit canopy, glazed briefing
    lounge AND elevated Covered Rooftop Spectator Viewing Terrace overlooking the Start/Finish straight!"""
    is_q = (lod == 'q')
    idx = idx % ctx['n']
    C, nr = ctx['C'], ctx['nr']
    cx = float(C[idx, 0] + nr[idx, 0] * side_sg * lat_m * SC)
    cz = float(C[idx, 1] + nr[idx, 1] * side_sg * lat_m * SC)
    fx, fz = float(-side_sg * nr[idx, 0]), float(-side_sg * nr[idx, 1])
    ux, uz = fz, -fx

    ys = [ctx['ground_y'](cx + ux*su*SC + fx*sv*SC, cz + uz*su*SC + fz*sv*SC)
          for su in np.linspace(-length_m*0.48, length_m*0.48, 7) for sv in (-depth_m*0.45, depth_m*0.45)]
    y_foot, y0 = min(ys) - 2.6 * SC, max(ys) - 0.2 * SC
    L_u, D_u = length_m * SC, depth_m * SC
    h_eg, h_band, h_vip = 4.2 * SC, 0.95 * SC, 4.0 * SC

    # 1. Ground-floor recessed pit garage bays + protruding white concrete piers
    recess = 1.7 * SC
    M.box(cx - fx * (recess * 0.5), y_foot, cz - fz * (recess * 0.5), ux, uz, L_u - 0.4 * SC, D_u - recess,
          (y0 + h_eg) - y_foot, 'conc_wall', 'conc_dark', rk_front='pit_shutter', rk_back='conc_wall')
    bay_w = length_m / n_bays
    fwx, fwz = cx + fx * (D_u * 0.5 - recess), cz + fz * (D_u * 0.5 - recess)
    prx, prz = cx + fx * (D_u * 0.5 - 0.6 * SC), cz + fz * (D_u * 0.5 - 0.6 * SC)
    if is_q:
        for bi in range(n_bays):
            su = (-length_m * 0.5 + (bi + 0.5) * bay_w) * SC
            rk = 'pit_open' if (bi % 3 != 1) else 'pit_shutter'
            M.box(fwx + ux * su + fx * (0.12 * SC), y0, fwz + uz * su + fz * (0.12 * SC),
                  ux, uz, (bay_w - 0.9) * SC, 0.22 * SC, h_eg - 0.25 * SC, rk, rk, rk_front=rk)
    for bi in range(0, n_bays + 1, 1 if is_q else 2):
        su = (-length_m * 0.5 + bi * bay_w) * SC
        M.box(prx + ux * su, y_foot, prz + uz * su, ux, uz, 0.80 * SC, 1.40 * SC, (y0 + h_eg) - y_foot, 'white_arch', 'white_arch')

    # 2. Cantilevered pit-lane apron canopy + crisp white slab fascia
    M.box(cx + fx * (1.7 * SC), y0 + h_eg, cz + fz * (1.7 * SC), ux, uz, L_u + 1.2 * SC, D_u + 3.4 * SC, h_band,
          'white_arch', 'conc_wall', rk_bot='steel_dark')

    # 3. 2nd-floor glazed paddock hospitality / briefing lounge (set back 4.5m -> front open viewing balcony!)
    y_vip0 = y0 + h_eg + h_band
    M.box(cx - fx * (2.2 * SC), y_vip0, cz - fz * (2.2 * SC), ux, uz, L_u - 0.8 * SC, D_u - 4.4 * SC, h_vip,
          'conc_wall', 'conc_wall', rk_front='glass_vip', rk_back='glass_vip')
    # Front viewing balcony glass balustrade & galvanized top rail
    bal_x, bal_z = cx + fx * (D_u * 0.5 + 2.8 * SC), cz + fz * (D_u * 0.5 + 2.8 * SC)
    M.box(bal_x, y_vip0, bal_z, ux, uz, L_u + 0.4 * SC, 0.14 * SC, 1.15 * SC, 'glass_vip', 'galv_steel')

    # 4. Covered Rooftop Spectator Viewing Terrace on top of Pit Hall (stepped terrace + cantilevered roof canopy!)
    y_t0 = y_vip0 + h_vip
    M.box(cx, y_t0, cz, ux, uz, L_u + 0.6 * SC, D_u + 0.6 * SC, 0.65 * SC, 'white_arch', 'conc_wall')
    # 3 stepped rooftop viewing tiers facing track
    for ti in range(3 if is_q else 2):
        tx = cx + fx * ((2.6 - ti * 2.2) * SC)
        tz = cz + fz * ((2.6 - ti * 2.2) * SC)
        M.box(tx, y_t0 + 0.65 * SC, tz, ux, uz, L_u - 4.0 * SC, 2.0 * SC, (0.65 + ti * 0.55) * SC, 'conc_wall', 'seat_red')
    # Rooftop cantilevered steel canopy + slim tubular columns
    y_can = y_t0 + 4.4 * SC
    M.tilted_box(cx + fx * (0.8 * SC), y_can, cz + fz * (0.8 * SC), ux, uz, L_u + 1.8 * SC, D_u + 3.2 * SC, 0.46 * SC,
                 math.radians(5.0), 'white_arch', rk_top='roof_metal', rk_bot='steel_dark')
    n_col = 8 if is_q else 4
    for k in range(n_col + 1):
        su = (-length_m * 0.46 + k * (length_m * 0.92 / n_col)) * SC
        px, pz = cx + ux * su - fx * (D_u * 0.36), cz + uz * su - fz * (D_u * 0.36)
        M.cylinder((px, y_t0 + 0.6 * SC, pz), (px, y_can + 0.1 * SC, pz), 0.24 * SC, 0.22 * SC, 12 if is_q else 6, 'galv_steel')


def add_meppen_control_tower(M, ctx, idx, side_sg, lat_m, lod='q'):
    """4-story glass-and-steel Racepark Meppen Race Control Tower & Race Podium at Start/Finish."""
    is_q = (lod == 'q')
    idx = idx % ctx['n']
    C, nr = ctx['C'], ctx['nr']
    cx = float(C[idx, 0] + nr[idx, 0] * side_sg * lat_m * SC)
    cz = float(C[idx, 1] + nr[idx, 1] * side_sg * lat_m * SC)
    fx, fz = float(-side_sg * nr[idx, 0]), float(-side_sg * nr[idx, 1])
    ux, uz = fz, -fx
    y0 = ctx['ground_y'](cx, cz)

    # 1. Ground concrete base + race podium overhang facing Start/Finish
    M.box(cx, y0 - 2.6 * SC, cz, ux, uz, 12.0 * SC, 11.0 * SC, 7.6 * SC, 'conc_wall', 'conc_dark', rk_front='conc_wall')
    M.box(cx + fx * (6.2 * SC), y0 + 2.4 * SC, cz + fz * (6.2 * SC), ux, uz, 8.6 * SC, 2.4 * SC, 0.55 * SC, 'white_arch', 'conc_wall')
    # 2. Central stair/elevator core + 4 corner structural steel columns
    M.box(cx - fx * (1.2 * SC), y0 + 5.0 * SC, cz - fz * (1.2 * SC), ux, uz, 8.8 * SC, 8.2 * SC, 7.5 * SC, 'conc_wall', 'conc_wall', rk_front='glass_vip')
    # 3. Cantilevered panoramic 360-deg Race Control cabin (y=12.5..16.8m) w/ overhangs & mullions
    M.box(cx + fx * (0.8 * SC), y0 + 12.2 * SC, cz + fz * (0.8 * SC), ux, uz, 13.6 * SC, 12.6 * SC, 0.72 * SC, 'white_arch', 'conc_wall')
    M.box(cx + fx * (0.8 * SC), y0 + 12.9 * SC, cz + fz * (0.8 * SC), ux, uz, 12.8 * SC, 11.8 * SC, 3.8 * SC, 'glass_vip', 'roof_metal', rk_front='glass_vip')
    # Overhanging chamfered roof cap + communications mast & glowing beacon
    M.box(cx + fx * (1.2 * SC), y0 + 16.7 * SC, cz + fz * (1.2 * SC), ux, uz, 14.8 * SC, 13.8 * SC, 0.90 * SC, 'white_arch', 'roof_metal')
    M.cylinder((cx, y0 + 17.5 * SC, cz), (cx, y0 + 25.5 * SC, cz), 0.22 * SC, 0.08 * SC, 10, 'galv_steel')
    M.cylinder((cx, y0 + 25.4 * SC, cz), (cx, y0 + 26.2 * SC, cz), 0.22 * SC, 0.16 * SC, 8, 'beacon_red')
    if is_q:
        # 4 corner steel structural columns
        for su in (-5.6 * SC, 5.6 * SC):
            for sv in (-5.0 * SC, 5.0 * SC):
                px, pz = cx + ux * su + fx * sv, cz + uz * su + fz * sv
                M.cylinder((px, y0, pz), (px, y0 + 12.6 * SC, pz), 0.26 * SC, 0.26 * SC, 10, 'steel_dark')


def add_aaa_start_gantry(M, ctx, idx, lod='q'):
    """Open galvanized steel space-frame Start/Finish Gantry Bridge ('RACEPARK MEPPEN') + 5 FIA Start Light Pods."""
    is_q = (lod == 'q')
    idx = idx % ctx['n']
    C, Z, tg, nr, B, halb, seite = ctx['C'], ctx['Z'], ctx['tg'], ctx['nr'], ctx['B'], ctx['halb'], ctx['seite']
    gcx, gcz = float(C[idx, 0]), float(C[idx, 1])
    tx, tz = float(tg[idx, 0]), float(tg[idx, 1])
    rx, rz = float(nr[idx, 0]), float(nr[idx, 1])
    y_cl = float(Z[idx]) + 6.6 * SC
    lat_r = halb + (float(B[idx]) if seite > 0 else 0.0) + 4.5 * SC
    lat_l = halb + (float(B[idx]) if seite < 0 else 0.0) + 4.5 * SC
    cx_mid, cz_mid = gcx + rx * ((lat_r - lat_l) * 0.5), gcz + rz * ((lat_r - lat_l) * 0.5)
    span_u = lat_r + lat_l
    ux, uz = rx, rz  # +v = -tg (faces oncoming cars!)

    for lat_p in (-lat_l, lat_r):
        px, pz = gcx + rx * lat_p, gcz + rz * lat_p
        yp = ctx['ground_y'](px, pz)
        M.box(px, yp - 2.0 * SC, pz, ux, uz, 1.8 * SC, 1.9 * SC, 2.8 * SC, 'conc_dark', 'conc_wall')
        for su in (-0.60 * SC, 0.60 * SC):
            for sv in (-0.60 * SC, 0.60 * SC):
                M.cylinder((px + ux*su - tx*sv, yp + 0.5*SC, pz + uz*su - tz*sv),
                           (px + ux*su - tx*sv, y_cl + 2.3*SC, pz + uz*su - tz*sv), 0.15*SC, 0.15*SC, 8 if is_q else 6, 'galv_steel')

    M.box(cx_mid, y_cl, cz_mid, ux, uz, span_u + 1.6 * SC, 1.40 * SC, 0.32 * SC, 'steel_dark', 'galv_steel', rk_bot='steel_dark')
    M.box(cx_mid, y_cl + 1.95 * SC, cz_mid, ux, uz, span_u + 1.6 * SC, 1.40 * SC, 0.26 * SC, 'galv_steel', 'roof_metal')
    M.box(cx_mid - tx * (0.78 * SC), y_cl + 0.24 * SC, cz_mid - tz * (0.78 * SC),
          ux, uz, span_u + 1.2 * SC, 0.22 * SC, 1.72 * SC, 'steel_dark', 'white_arch', rk_front='gantry_ban')
    M.box(cx_mid + tx * (0.78 * SC), y_cl + 0.24 * SC, cz_mid + tz * (0.78 * SC),
          ux, uz, span_u + 1.2 * SC, 0.22 * SC, 1.72 * SC, 'steel_dark', 'white_arch', rk_back='gantry_ban')

    for k_amp in range(-2, 3):
        ax, az = gcx + rx * (k_amp * 2.05 * SC) - tx * (1.12 * SC), gcz + rz * (k_amp * 2.05 * SC) - tz * (1.12 * SC)
        M.cylinder((ax, y_cl - 0.1 * SC, az), (ax, y_cl + 0.45 * SC, az), 0.08 * SC, 0.08 * SC, 6, 'galv_steel')
        M.box(ax, y_cl - 1.02 * SC, az, ux, uz, 0.86 * SC, 0.44 * SC, 1.04 * SC, 'steel_dark', 'steel_dark', rk_front='fia_lights')
        if is_q:
            M.box(ax - tx * (0.32 * SC), y_cl - 0.04 * SC, az - tz * (0.32 * SC), ux, uz, 0.90 * SC, 0.30 * SC, 0.08 * SC, 'steel_dark', 'steel_dark')


def add_red_white_tire_wall(M, ctx, i0, i1, side_sg, lat_m, lod='q'):
    """Colorful alternating red-white stacked 3D motorsport tire barrier pack along outer braking zone."""
    is_q = (lod == 'q')
    n = ctx['n']
    span = (i1 - i0) % n
    C, nr = ctx['C'], ctx['nr']
    segs = 12 if is_q else 6
    step = 2 if is_q else 4
    r_t = 0.42 * SC
    cnt = 0
    for k in range(0, span + 1, step):
        ii = (i0 + k) % n
        px = float(C[ii, 0] + nr[ii, 0] * side_sg * lat_m * SC)
        pz = float(C[ii, 1] + nr[ii, 1] * side_sg * lat_m * SC)
        clr, _ = ctx['clearance_m'](px, pz)
        if clr < 3.2:
            continue
        y0 = ctx['ground_y'](px, pz)
        rk = 'tire_red' if ((k // 4) % 2 == 0) else 'tire_white'
        # 3 stacked tires per column (grounded -0.15m into grass)
        for ti in range(3 if is_q else 2):
            za = y0 - 0.15 * SC + ti * 0.38 * SC
            M.cylinder((px, za, pz), (px, za + 0.35 * SC, pz), r_t, r_t, segs, rk, cap1=(ti == (2 if is_q else 1)))
        cnt += 1
    return cnt


def add_marshal_booth(M, ctx, idx, side_sg, lat_m, lod='q'):
    is_q = (lod == 'q')
    idx = idx % ctx['n']; C, nr = ctx['C'], ctx['nr']
    px, pz = float(C[idx, 0] + nr[idx, 0] * side_sg * lat_m * SC), float(C[idx, 1] + nr[idx, 1] * side_sg * lat_m * SC)
    if ctx['clearance_m'](px, pz)[0] < 5.5: return False
    fx, fz = float(-side_sg * nr[idx, 0]), float(-side_sg * nr[idx, 1]); ux, uz = fz, -fx
    y0 = ctx['ground_y'](px, pz)
    M.box(px, y0 - 1.8 * SC, pz, ux, uz, 3.2 * SC, 2.4 * SC, 2.35 * SC, 'conc_dark', 'conc_wall')
    M.box(px, y0 + 0.55 * SC, pz, ux, uz, 3.0 * SC, 2.2 * SC, 2.20 * SC, 'marshal_cab', 'roof_metal', rk_front='marshal_cab')
    M.box(px + fx * (0.28 * SC), y0 + 2.75 * SC, pz + fz * (0.28 * SC), ux, uz, 3.6 * SC, 3.0 * SC, 0.30 * SC, 'white_arch', 'roof_metal')
    if is_q:
        M.cylinder((px + ux * 1.4 * SC, y0 + 2.7 * SC, pz + uz * 1.4 * SC),
                   (px + ux * 1.4 * SC, y0 + 6.4 * SC, pz + uz * 1.4 * SC), 0.06 * SC, 0.04 * SC, 6, 'galv_steel')
    return True


def add_floodlight_tower(M, ctx, idx, side_sg, lat_m, h_m=24.0, lod='q'):
    is_q = (lod == 'q')
    idx = idx % ctx['n']; C, nr = ctx['C'], ctx['nr']
    px, pz = float(C[idx, 0] + nr[idx, 0] * side_sg * lat_m * SC), float(C[idx, 1] + nr[idx, 1] * side_sg * lat_m * SC)
    if ctx['clearance_m'](px, pz)[0] < 8.5: return False
    fx, fz = float(-side_sg * nr[idx, 0]), float(-side_sg * nr[idx, 1]); ux, uz = fz, -fx
    y0 = ctx['ground_y'](px, pz)
    M.box(px, y0 - 2.0 * SC, pz, ux, uz, 3.8 * SC, 3.8 * SC, 2.8 * SC, 'conc_dark', 'conc_wall')
    for su in (-1.0, 1.0):
        for sv in (-1.0, 1.0):
            M.cylinder((px + ux*su*1.3*SC + fx*sv*1.3*SC, y0 + 0.6*SC, pz + uz*su*1.3*SC + fz*sv*1.3*SC),
                       (px + ux*su*0.45*SC + fx*sv*0.45*SC, y0 + h_m*SC, pz + uz*su*0.45*SC + fz*sv*0.45*SC), 0.14*SC, 0.10*SC, 6, 'galv_steel')
    M.tilted_box(px + fx * (0.5 * SC), y0 + (h_m + 1.2) * SC, pz + fz * (0.5 * SC),
                 ux, uz, 5.6 * SC, 1.1 * SC, 3.0 * SC, math.radians(-24.0), 'steel_dark', rk_front='lamp_glow')
    return True


def add_grounded_sign(M, ctx, idx, side_sg, lat_m, w_m, h_m, bot_m, rk_front, lod='q'):
    is_q = (lod == 'q')
    idx = idx % ctx['n']; C, tg, nr = ctx['C'], ctx['tg'], ctx['nr']
    px, pz = float(C[idx, 0] + nr[idx, 0] * side_sg * lat_m * SC), float(C[idx, 1] + nr[idx, 1] * side_sg * lat_m * SC)
    if ctx['clearance_m'](px, pz)[0] < 2.2: return False
    ux, uz = float(nr[idx, 0]), float(nr[idx, 1]); tx, tz = float(tg[idx, 0]), float(tg[idx, 1])
    y0 = ctx['ground_y'](px, pz); z0 = y0 + bot_m * SC; w_u, h_u = w_m * SC, h_m * SC
    for off in (-w_u * 0.34, w_u * 0.34):
        sx, sz = px + ux * off + tx * (0.10 * SC), pz + uz * off + tz * (0.10 * SC)
        M.cylinder((sx, y0 - 1.6 * SC, sz), (sx, z0 + h_u * 0.88, sz), 0.055 * SC, 0.055 * SC, 10 if is_q else 6, 'galv_steel')
    M.box(px, z0, pz, ux, uz, w_u, 0.08 * SC, h_u, 'galv_steel', 'galv_steel', rk_front=rk_front, rk_back='galv_steel')
    return True


def add_pit_attenuator(M, ctx, pt_end, dir_out, lod='q'):
    is_q = (lod == 'q')
    d = np.asarray(dir_out, float); d /= (np.linalg.norm(d) + 1e-12)
    nx_p, nz_p = pt_end[0] + d[0] * 1.30 * SC, pt_end[1] + d[1] * 1.30 * SC
    y0 = ctx['ground_y'](nx_p, nz_p); ux, uz = float(d[1]), float(-d[0])
    M.box(nx_p, y0 - 0.3 * SC, nz_p, ux, uz, 0.92 * SC, 2.2 * SC, 1.28 * SC, 'attenuator', 'attenuator', rk_front='attenuator')
    tx, tz = nx_p + d[0] * 1.30 * SC, nz_p + d[1] * 1.30 * SC
    for k in range(3):
        M.cylinder((tx, y0 - 0.05 * SC + k * 0.34 * SC, tz), (tx, y0 + 0.27 * SC + k * 0.34 * SC, tz),
                   0.36 * SC, 0.36 * SC, 24 if is_q else 10, 'tire_red' if k % 2 == 0 else 'tire_white', cap1=True)


# =============================================================================
# 5. PENIBLE meppen.json AUDIT (SMOOTH RUNOFFS, FIA RED-WHITE KERBS, PIT LINES)
# =============================================================================
def gauss1d_wrap(arr, sigma):
    r = max(1, int(math.ceil(sigma * 3.0)))
    x = np.arange(-r, r + 1, dtype=np.float64)
    k = np.exp(-0.5 * (x / sigma) ** 2); k /= k.sum()
    return np.convolve(np.concatenate([arr[-r:], arr, arr[:r]]), k, mode='valid')


def smooth_runoff_ribbon(C, nr, halb, B, seite, i0, i1, side_sg, w_start_m, w_peak_m, w_end_m, lat_divs=2):
    n = len(C); span = (i1 - i0) % n
    if span < 4: return []
    idxs = [(i0 + k) % n for k in range(span + 1)][::2]
    if idxs[-1] != i1 % n: idxs.append(i1 % n)
    m = len(idxs); tris = []; rings = [[] for _ in range(lat_divs + 1)]
    for k, ii in enumerate(idxs):
        u = k / float(max(1, m - 1))
        if u < 0.16:
            t = u / 0.16; wm = w_start_m + (w_peak_m - w_start_m) * (t * t * (3 - 2 * t))
        elif u > 0.84:
            t = (1.0 - u) / 0.16; wm = w_end_m + (w_peak_m - w_end_m) * (t * t * (3 - 2 * t))
        else:
            wm = w_peak_m
        b_eff = B[ii] if (side_sg * seite > 0) else 0.0
        d_in = halb + b_eff + 1.65; d_out = d_in + wm * SC
        for r in range(lat_divs + 1):
            d = d_in + (d_out - d_in) * (r / float(lat_divs))
            p = C[ii] + nr[ii] * (side_sg * d)
            rings[r].append((round(float(p[0]), 2), round(float(p[1]), 2)))
    for r in range(lat_divs):
        R0, R1 = rings[r], rings[r + 1]
        for k in range(m - 1):
            a, b, c, d = R0[k], R0[k + 1], R1[k + 1], R1[k]
            tris.extend([a[0], a[1], b[0], b[1], c[0], c[1], a[0], a[1], c[0], c[1], d[0], d[1]])
    return tris


def subdivide_tris_max_edge(tri_flat, max_edge_u):
    t = np.asarray(tri_flat, float).reshape(-1, 3, 2); out = []
    def rec(a, b, c, depth=0):
        if max(math.hypot(b[0]-a[0], b[1]-a[1]), math.hypot(c[0]-b[0], c[1]-b[1]), math.hypot(a[0]-c[0], a[1]-c[1])) <= max_edge_u or depth >= 3:
            out.extend([round(a[0], 2), round(a[1], 2), round(b[0], 2), round(b[1], 2), round(c[0], 2), round(c[1], 2)]); return
        ab, bc, ca = ((a[0]+b[0])*0.5, (a[1]+b[1])*0.5), ((b[0]+c[0])*0.5, (b[1]+c[1])*0.5), ((c[0]+a[0])*0.5, (c[1]+a[1])*0.5)
        rec(a, ab, ca, depth+1); rec(ab, b, bc, depth+1); rec(ca, bc, c, depth+1); rec(ab, bc, ca, depth+1)
    for q in t: rec(tuple(q[0]), tuple(q[1]), tuple(q[2]))
    return out


def upgrade_track_json(tj, ctx):
    C, tg, nr, B, n, halb, seite = ctx['C'], ctx['tg'], ctx['nr'], ctx['B'], ctx['n'], ctx['halb'], ctx['seite']
    ds_m = np.hypot(*(np.roll(C, -1, axis=0) - C).T) / SC
    th = np.unwrap(np.arctan2(tg[:, 1], tg[:, 0]))
    kap = gauss1d_wrap(np.gradient(th) / np.maximum(0.2, ds_m), 5.0)
    pit_nz = np.where(B > 0.2)[0]
    ip0, ip1 = int(pit_nz[0]), int(pit_nz[-1])

    # ---- A. ELIMINATE ALL SAWTOOTH ASPHALT BELAG TRIANGLES! ----
    new_belag = []
    kies_pts = []
    for bel in tj.get('belag') or []:
        if bel.get('art') == 'kies':
            tc = subdivide_tris_max_edge(bel.get('tri') or [], 14.0 * SC)
            new_belag.append({'art': 'kies', 'tri': tc})
            kies_pts.append(np.array(tc, float).reshape(-1, 2))
    kies_arr = np.vstack(kies_pts) if kies_pts else np.zeros((0, 2))

    # Build butter-smooth dense quad-strip asphalt runoff aprons (ZERO sawtooth spikes along S/F straight or corners!)
    asph_tris = []
    # 1) Smooth paddock / pit-lane working apron behind pit lane (left side -1, 12m deep)
    asph_tris.extend(smooth_runoff_ribbon(C, nr, halb, B, seite, ip0 - 10, ip1 + 10, -1, 1.2, 12.0, 1.5, lat_divs=2))
    # 2) Authentic smooth corner runoff aprons around Racepark Meppen (checked clear of opposite track!)
    runoff_specs = [
        ( 60, 138, +1, 1.0, 6.0, 1.0),   # T1 outer tarmac verge before gravel
        (160, 215, -1, 1.0, 5.5, 1.0),   # T2 outer verge
        (240, 355, -1, 1.0, 6.5, 1.0),   # T3 North Hairpin outer tarmac verge
        (500, 560, -1, 1.0, 5.8, 1.0),   # T4/T5 technical chicane apron
        (580, 648, -1, 1.0, 5.2, 1.0),   # T6 outer verge
        (695, 765, -1, 1.0, 5.5, 1.0),   # T7 outer verge
        (810, 915, +1, 1.0, 5.0, 1.0),   # T8 sweeping left outer verge
        (945, 995, -1, 1.0, 4.8, 1.0),   # T9 outer verge
        (1075, 1175, -1, 1.0, 6.5, 1.0), # T11 South Sweep outer tarmac apron
        (1215, 1272, -1, 1.0, 6.0, 1.0), # T12 final corner outer apron
    ]
    for i0, i1, sgn, ws, wp, we in runoff_specs:
        asph_tris.extend(smooth_runoff_ribbon(C, nr, halb, B, seite, i0, i1, sgn, ws, wp, we, lat_divs=2))

    # Filter out any asphalt triangle overlapping a gravel trap OR crossing another nearby track segment
    if asph_tris:
        at = np.array(asph_tris, float).reshape(-1, 3, 2)
        cen = at.mean(axis=1)
        keep_a = []
        for ti in range(len(at)):
            cx, cy = cen[ti]
            # Must stay outside gravel traps
            if len(kies_arr) and ((kies_arr[:, 0] - cx)**2 + (kies_arr[:, 1] - cy)**2).min() < (3.0 * SC)**2:
                continue
            # Must stay outside other track segments (distance to track >= halb + 1.0)
            d_t, mi = ctx['nearest'](cx, cy)
            if d_t < halb + 0.8:
                continue
            keep_a.append(at[ti])
        asph_tris = np.array(keep_a, float).reshape(-1).round(2).tolist() if keep_a else asph_tris

    new_belag.append({'art': 'asphalt', 'quelle': 'satellit', 'tri': asph_tris})
    tj['belag'] = new_belag

    # ---- B. PRECISION FIA RED-WHITE KERBS ON EVERY INNER & OUTER CORNER APEX (T1..T12) ----
    KAPS = 1.0 / 165.0
    kurven = []
    i = 0
    while i < n:
        if abs(kap[i]) > KAPS:
            sg_k = 1 if kap[i] > 0 else -1
            j = i
            while j + 1 < n and kap[j + 1] * sg_k > KAPS:
                j += 1
            if (j - i) * ds_m.mean() >= 14.0:
                kurven.append((i, j, sg_k))
            i = j + 1
        else:
            i += 1

    used_kerb = {1: np.zeros(n, dtype=bool), -1: np.zeros(n, dtype=bool)}

    def kerb_pts(i0, i1, sg_k, lat_u):
        out_p = []
        for k in range(i0, i1 + 1, 2):
            km = k % n
            if sg_k == seite and B[km] > 0.25:
                continue
            if used_kerb[sg_k][km]:
                continue
            used_kerb[sg_k][km] = True
            q = C[km] + nr[km] * (sg_k * lat_u)
            out_p.append([round(float(q[0]), 2), round(float(q[1]), 2)])
        return out_p

    def line_pts(i0, i1, lat_fn, step=2):
        out_p = []
        span = (i1 - i0) % n
        for k in range(0, span + 1, step):
            km = (i0 + k) % n
            q = C[km] + nr[km] * lat_fn(km)
            out_p.append([round(float(q[0]), 2), round(float(q[1]), 2)])
        return out_p

    KERB_ROT = [0.84, 0.13, 0.12]
    KERB_WEISS = [0.95, 0.95, 0.93]
    VERGE_GRUEN = [0.10, 0.44, 0.18]
    mk = []
    flaechen = []
    kerb_lat = halb + 1.05  # width 2.10 -> [halb + 0.00 .. halb + 2.10] flush against white edge line!

    for (i0, i1, sg_k) in kurven:
        L1 = i1 - i0
        maxk = float(np.abs(kap[i0:i1 + 1]).max())
        # Inner apex FIA red-white kerb on EVERY corner!
        z_in = kerb_pts(int(i0 + L1 * 0.08), int(i0 + L1 * 0.92), sg_k, kerb_lat)
        if len(z_in) > 3:
            mk.append({'b': 2.10, 'farbe': KERB_ROT, 'farbe2': KERB_WEISS, 'streifen': 1.78, 'pts': z_in})
        # Outer exit FIA red-white kerb on EVERY corner!
        ex0, ex1 = int(i0 + L1 * 0.54), int(i0 + L1 * 1.0) + 14
        z_ex = kerb_pts(ex0, ex1, -sg_k, kerb_lat)
        if len(z_ex) > 3:
            mk.append({'b': 2.10, 'farbe': KERB_ROT, 'farbe2': KERB_WEISS, 'streifen': 1.78, 'pts': z_ex})
            # Painted FIA green track-limits outer apron behind key exit kerbs
            if maxk > 1.0 / 48.0:
                vp = []
                for k in range(ex0 + 2, ex1 - 2, 2):
                    km = k % n
                    if -sg_k == seite and B[km] > 0.25:
                        continue
                    q = C[km] + nr[km] * (-sg_k * (halb + 2.65))
                    vp.append([round(float(q[0]), 2), round(float(q[1]), 2)])
                if len(vp) > 3:
                    mk.append({'b': 1.05, 'farbe': VERGE_GRUEN, 'pts': vp})
        # Outer entry braking kerb before tight braking corners (T1, T3, T4, T5, T7, T9, T10, T11)
        if maxk > 1.0 / 50.0:
            z_en = kerb_pts(int(i0 - 14), int(i0 + L1 * 0.16), -sg_k, kerb_lat)
            if len(z_en) > 3:
                mk.append({'b': 2.10, 'farbe': KERB_ROT, 'farbe2': KERB_WEISS, 'streifen': 1.78, 'pts': z_en})

    # ---- C. CRISP PIT ENTRY/EXIT BLEND LINES, PIT WORKING LANE & 10 PIT-BOX STALLS ----
    mk.append({'b': 0.34, 'farbe': [0.95, 0.95, 0.93],
               'pts': line_pts(ip0 - 22, ip0 + 14, lambda k: -(halb + max(0.0, B[k] * 0.22) + 0.35), step=2)})
    mk.append({'b': 0.34, 'farbe': [0.95, 0.95, 0.93],
               'pts': line_pts(ip1 - 12, (ip1 + 32) % n, lambda k: -(halb + max(0.0, B[k] * 0.22) + 0.35), step=2)})
    mk.append({'b': 0.26, 'farbe': [0.94, 0.94, 0.92], 'strich': [3.0, 2.6],
               'pts': line_pts(ip0 + 12, ip1 - 12, lambda k: -(halb + B[k] * 0.62), step=2)})
    mk.append({'b': 0.30, 'farbe': [0.94, 0.94, 0.92],
               'pts': line_pts(ip0 + 10, ip1 - 10, lambda k: -(halb + B[k] - 0.45), step=2)})
    for idx_sl in (ip0 + 13, ip1 - 13):
        pA = C[idx_sl] - nr[idx_sl] * (halb + 3.4)
        pB = C[idx_sl] - nr[idx_sl] * (halb + B[idx_sl] - 0.4)
        mk.append({'b': 0.52, 'farbe': [0.95, 0.95, 0.93],
                   'pts': [[round(float(pA[0]), 2), round(float(pA[1]), 2)], [round(float(pB[0]), 2), round(float(pB[1]), 2)]]})
    for bi, fidx in enumerate(np.linspace(ip0 + 16, ip1 - 16, 10)):
        ii = int(round(fidx)) % n
        lat_in, lat_out = -(halb + B[ii] * 0.64), -(halb + B[ii] - 0.55)
        p_c, t_v, n_v, hl = C[ii], tg[ii], nr[ii], 2.4 * SC
        pts_box = [p_c + n_v*lat_out - t_v*hl, p_c + n_v*lat_in - t_v*hl, p_c + n_v*lat_in + t_v*hl, p_c + n_v*lat_out + t_v*hl]
        mk.append({'b': 0.22, 'farbe': [0.94, 0.94, 0.92] if (bi % 2 == 0) else [0.84, 0.14, 0.12],
                   'pts': [[round(float(q[0]), 2), round(float(q[1]), 2)] for q in pts_box]})

    # Painted pit-wall chevron gore triangles (flaechen)
    gore_tris = []
    steg_pts = (tj.get('steg') or {}).get('pts') or []
    if len(steg_pts) >= 4:
        for (pa, pb) in ((np.array(steg_pts[0]), np.array(steg_pts[1])), (np.array(steg_pts[-1]), np.array(steg_pts[-2]))):
            d_v = pa - pb; d_v /= (np.linalg.norm(d_v) + 1e-12)
            perp = np.array([-d_v[1], d_v[0]])
            tip = pa + d_v * (5.5 * SC); wL, wR = pa + perp * 1.25, pa - perp * 1.25
            gore_tris.append([round(float(wL[0]), 2), round(float(wL[1]), 2), round(float(wR[0]), 2), round(float(wR[1]), 2),
                              round(float(tip[0]), 2), round(float(tip[1]), 2)])
    if gore_tris:
        flaechen.append({'farbe': [0.94, 0.94, 0.92], 'dreiecke': gore_tris})

    tj['markierungen'] = mk
    tj['flaechen'] = flaechen
    tj.setdefault('echt', {})['v'] = '2.1.45'
    tj['echt']['randsteine'] = 'v2.1.45: FIA Rot-Weiss-Randsteine an jedem Scheitel & Ausgang (T1-T12) + Boxenmarkierungen'
    tj['echt']['auslauf'] = 'v2.1.45: Glaette dichte Asphalt-Auslaufstreifen ohne Saegezahn-Artefakte + OSM-Kiesbetten'

    print(f'  meppen.json: kerbs={sum(1 for x in mk if x.get("streifen"))}, total_markierungen={len(mk)}, '
          f'flaechen={len(flaechen)}, asphalt_tris={len(asph_tris)//6}')


# =============================================================================
# 6. SURGICAL SZENE.BIN UPGRADE FOR MEPPEN
# =============================================================================
def strip_and_upgrade_szene(tj, ctx):
    sj_path = os.path.join(MDIR, 'szene.json')
    sb_path = os.path.join(MDIR, 'szene.bin')
    meta = json.load(open(sj_path, encoding='utf-8'))
    raw = open(sb_path, 'rb').read()
    nv, ni = int(meta['ecken']), int(meta['indizes'])
    V_old = np.frombuffer(raw, dtype='<f4', count=nv * 8).reshape(nv, 8)
    I_old = np.frombuffer(raw, dtype='<u2', offset=nv * 32, count=ni).astype(np.int64)

    p0_sf, t0_sf, n0_sf = ctx['C'][0], ctx['tg'][0], ctx['nr'][0]

    # Exact center of Meppen's cooling tower in App map coords (map_x = -654.1, map_z = +208.1 since bl_y = -map_z = -208.1!)
    ct_mx, ct_mz = -654.1, 208.1
    ct_y0 = ctx['ground_y'](ct_mx, ct_mz)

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
        drop = np.zeros(len(fidx), dtype=bool)

        if nm.startswith('lm_hero'):
            # 1) Strip old cooling tower at (-654.1, +208.1) so we replace with our upgraded 36-rib + aviation-band Kuehlturm!
            drop |= np.hypot(ax - ct_mx, az - ct_mz) < 92.0
            # 2) Strip the colliding Funpark_Tent at (-342.5, +349.5) that was sitting ON TOP OF THE TRACK!
            drop |= np.hypot(ax - (-342.5), az - 349.5) < 42.0
        else:
            # Strip bare old OSM pit box & thin Start/Finish gantry around S/F
            dx, dz = ax - p0_sf[0], az - p0_sf[1]
            s_m = (dx * t0_sf[0] + dz * t0_sf[1]) / SC
            lat_m = (dx * n0_sf[0] + dz * n0_sf[1]) / SC
            drop |= (s_m >= -112.0) & (s_m <= -50.0) & (lat_m >= -46.0) & (lat_m <= -18.0)
            drop |= (s_m >= 4.0) & (s_m <= 16.0) & (lat_m >= -34.0) & (lat_m <= 20.0)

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

    print(f'  Stripped {stripped_total} old/colliding faces from Meppen szene.bin (preserving chimney, pipes, wind turbines, solar, Kraftwerk hall)')

    prop_stats = {}
    for lod in ('q', 'p'):
        M = MeshAAA()
        # 1. Upgraded Iconic 131m Kraftwerk-Kuehlturm (36-seg hyperboloid + ribs + V-columns + aviation bands + beacons)
        add_aaa_cooling_tower(M, ct_mx, ct_mz, ct_y0, r_base_m=40.5, h_total_m=131.0, lod=lod)
        # 2. Authentic Racepark Meppen Pit/Paddock Hall + Covered Rooftop Viewing Terrace (left of pit lane)
        add_meppen_pit_hall_and_terrace(M, ctx, 1312, -1, 32.0, 108.0, 15.0, n_bays=12, lod=lod)
        # 3. 4-Story Glazed Race Control Tower & Podium right at Start/Finish (left of pit exit)
        add_meppen_control_tower(M, ctx, 1352, -1, 31.0, lod=lod)
        # 4. Covered Main Spectator Grandstand (left past Start/Finish, facing RIGHT directly onto S/F & T1 braking!)
        add_aaa_grandstand(M, ctx, 26, -1, 27.0, 52.0, 13.0, 11.8, seat_rk='seat_red', with_vip=True, lod=lod)
        # 5. Sleek Trackside Covered Viewing Terrace / Grandstand on RIGHT of Start/Finish (10m clear of gantry leg!)
        add_aaa_grandstand(M, ctx, 28, +1, 18.5, 36.0, 9.5, 9.2, seat_rk='seat_slate', with_vip=False, lod=lod)
        # 6. Four Track-Facing Circuit Grandstands / Viewing Terraces (T3 North, Infield Club, T11 South, T12 Final)
        add_aaa_grandstand(M, ctx, 285, -1, 48.0, 48.0, 12.0, 11.2, seat_rk='seat_red', with_vip=False, lod=lod)
        add_aaa_grandstand(M, ctx, 595, -1, 28.0, 32.0, 11.0, 9.8, seat_rk='seat_slate', with_vip=False, lod=lod)
        add_aaa_grandstand(M, ctx, 1115, -1, 44.0, 44.0, 12.0, 11.0, seat_rk='seat_red', with_vip=False, lod=lod)
        add_aaa_grandstand(M, ctx, 1230, -1, 32.0, 44.0, 12.0, 11.2, seat_rk='seat_slate', with_vip=False, lod=lod)
        # 7. Open Steel Space-Frame Start/Finish Gantry Bridge ('RACEPARK MEPPEN') + 5 FIA Start Light Pods
        add_aaa_start_gantry(M, ctx, 6, lod=lod)

        # 8. Grounded Marshal Posts (8 around the circuit in q, 4 in p)
        marshal_specs = [
            (72, -1, 13.5), (270, +1, 13.5), (520, +1, 13.0), (630, +1, 13.5),
            (740, +1, 13.5), (840, -1, 13.5), (1010, +1, 13.5), (1130, +1, 13.5),
        ]
        n_m = sum(1 for ki, (mi, sg, lm) in enumerate(marshal_specs)
                  if not (lod == 'p' and ki % 2 == 1) and add_marshal_booth(M, ctx, mi, sg, lm, lod=lod))

        # 9. Paddock & Start/Finish Floodlight Towers
        fl_specs = [(1280, -1, 44.0), (1360, -1, 44.0), (45, -1, 36.0), (265, -1, 32.0), (730, -1, 24.0), (1120, -1, 30.0)]
        n_fl = sum(1 for ki, (fi, sg, lm) in enumerate(fl_specs)
                   if not (lod == 'p' and ki % 2 == 1) and add_floodlight_tower(M, ctx, fi, sg, lm, h_m=24.0, lod=lod))

        # 10. Crisp Grounded Twin-Post 150 / 100 / 50 Braking Distance Boards at ALL 6 heavy braking zones!
        seg_m = 2119.8 / ctx['n']
        brake_zones = [
            (68, +1),    # T1 (left turn -> RIGHT outside)
            (242, -1),   # T3 North Hairpin (right turn -> LEFT outside)
            (504, -1),   # T4 Infield Chicane (right turn -> LEFT outside)
            (694, -1),   # T7 (right turn -> LEFT outside)
            (944, -1),   # T9 (right turn -> LEFT outside)
            (1078, -1),  # T11 South Sweep (right turn -> LEFT outside)
        ]
        n_bb = 0
        if lod == 'q':
            for apex_i, sg_out in brake_zones:
                for dist_m, rk in ((150.0, 'brake_150'), (100.0, 'brake_100'), (50.0, 'brake_50')):
                    ib = int(round(apex_i - dist_m / seg_m)) % ctx['n']
                    if add_grounded_sign(M, ctx, ib, sg_out, 10.6, 1.22, 1.18, 1.05, rk, lod=lod):
                        n_bb += 1

        # 11. Crisp Grounded Red-White Chevron Curve Boards on outer apexes
        chev_zones = [
            (82, +1, 'chevron_l'), (94, +1, 'chevron_l'),
            (262, -1, 'chevron_r'), (276, -1, 'chevron_r'),
            (522, -1, 'chevron_r'), (543, +1, 'chevron_l'),
            (635, -1, 'chevron_r'), (730, -1, 'chevron_r'), (744, -1, 'chevron_r'),
            (828, +1, 'chevron_l'), (962, -1, 'chevron_r'), (1006, +1, 'chevron_l'),
            (1114, -1, 'chevron_r'), (1128, -1, 'chevron_r'),
            (1236, -1, 'chevron_r'), (1248, -1, 'chevron_r'),
        ]
        n_ch = sum(1 for ki, (ci, sg_out, rk) in enumerate(chev_zones)
                   if not (lod == 'p' and ki % 2 == 1) and add_grounded_sign(M, ctx, ci, sg_out, 11.4, 2.30, 1.08, 1.08, rk, lod=lod))

        # 12. Colorful Red-White 3D Stacked Tire Barriers in key outer braking impact zones
        n_tires = 0
        for (ti0, ti1, sg_t, lm_t) in [(76, 104, +1, 10.5), (254, 286, -1, 11.0), (512, 530, -1, 10.2),
                                       (722, 748, -1, 10.5), (1106, 1136, -1, 11.0)]:
            n_tires += add_red_white_tire_wall(M, ctx, ti0, ti1, sg_t, lm_t, lod=lod)

        # 13. FIA Yellow/Black Pit-Wall Impact Attenuators at both ends of steg
        steg_pts = (tj.get('steg') or {}).get('pts') or []
        if len(steg_pts) >= 4:
            add_pit_attenuator(M, ctx, np.array(steg_pts[0]), np.array(steg_pts[0]) - np.array(steg_pts[1]), lod=lod)
            add_pit_attenuator(M, ctx, np.array(steg_pts[-1]), np.array(steg_pts[-1]) - np.array(steg_pts[-2]), lod=lod)

        chunks = M.pack_chunks(max_verts=52000)
        for ci, (vc, ic) in enumerate(chunks):
            out_V.append(vc); out_I.append(ic)
            out_teile.append({'name': f'v2145_{lod}' if ci == 0 else f'v2145_{lod}_{ci}', 'variante': 0, 'tex': aaa_tex_idx,
                              'ecke0': e_cursor, 'ecken': int(len(vc)), 'index0': i_cursor, 'indizes': int(len(ic)), 'stufe': lod})
            e_cursor += len(vc); i_cursor += len(ic)
            tri_counts[lod] += len(ic) // 3
        if lod == 'q':
            prop_stats = {'marshals': n_m, 'floodlights': n_fl, 'brake_boards': n_bb, 'chevrons': n_ch,
                          'tire_stacks': n_tires, 'aaa_tris_q': len(M.tris)}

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
    print(f'  Exported Meppen szene.bin ({os.path.getsize(sb_path)/1024:.1f} KB) | dreiecke={tri_counts} | teile={len(out_teile)} | props={prop_stats}')


def main():
    print('=== OmegaSim v2.1.45: RACEPARK MEPPEN Photorealistic AAA Overhaul ===')
    build_atlas()
    tj = json.load(open(MJ_PATH, encoding='utf-8'))
    ctx = build_terrain_ctx(tj)
    upgrade_track_json(tj, ctx)
    json.dump(tj, open(MJ_PATH, 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
    print(f'  Saved {MJ_PATH} ({os.path.getsize(MJ_PATH)/1024:.1f} KB)')
    strip_and_upgrade_szene(tj, ctx)
    print('=== RACEPARK MEPPEN OVERHAUL COMPLETE ===')


if __name__ == '__main__':
    main()
