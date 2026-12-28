#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Gran Turismo 7-grade procedural PBR liveries, 4x4 details atlas, and glass textures
for the 1967 Ferrari 412P (ferrari412p) in OmegaSim.

Generates 5 textures:
  1. body_weissblau -> ferrari412p_body_weissblau.webp (2048x2048, 2x supersampled from 4096x4096)
  2. body_rotblau   -> ferrari412p_body_rotblau.webp   (2048x2048, 2x supersampled from 4096x4096)
  3. body_rot       -> ferrari412p_body_rot.webp       (2048x2048, 2x supersampled from 4096x4096)
  4. details        -> ferrari412p_details.webp        (2048x2048 4x4 PBR tile atlas)
  5. glass          -> ferrari412p_glass.webp          (1024x1024 RGBA tinted Perspex + riveted frame)

Every coordinate uses spec.py's exact 5-island + swatch right-handed non-overlapping UV layout
and 100% strictly de-branded vintage racing graphics (N.A.R.C., SCUDERIA, SOL, GOOD RACE, CORSA).
"""
import math
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

try:
    from . import spec
except ImportError:
    import spec


# ---------------- Supersampling & Island Metric Scale Constants ----------------
BODY_OUT_SIZE = 2048
SS = 2
BODY_SS_SIZE = BODY_OUT_SIZE * SS  # 4096x4096 supersampled master canvas

# Pixels-per-meter on the 4096x4096 supersampled canvas (derived directly from V8 spec.py!)
PPM_TOP_Z = (1600.0 / 4.48) * SS    # 714.29 px/m along +Z (+px)
PPM_TOP_X = (720.0 / 1.92) * SS     # 750.00 px/m along -X (+py)
PPM_SIDE_Z = (1600.0 / 4.48) * SS   # 714.29 px/m along Z (+-px)
PPM_SIDE_Y = (380.0 / 1.06) * SS    # 716.98 px/m along -Y (+py, V3 y: 1.10..0.04)
PPM_END_X = (740.0 / 1.92) * SS     # 770.83 px/m along X (REAR/FRONT)
PPM_END_Y = (376.0 / 0.92) * SS     # 817.39 px/m along Y (REAR/FRONT, V3 y: 0.96..0.04)


def _top(x, z):
    px, py = spec.top_pt(x, z)
    return (px * SS, py * SS)


def _left(z, y):
    px, py = spec.left_pt(z, y)
    return (px * SS, py * SS)


def _right(z, y):
    px, py = spec.right_pt(z, y)
    return (px * SS, py * SS)


def _rear(x, y):
    px, py = spec.rear_pt(x, y)
    return (px * SS, py * SS)


def _front(x, y):
    px, py = spec.front_pt(x, y)
    return (px * SS, py * SS)


# ---------------- Font & Compositing Utilities ----------------

_FONT_DIRS = [
    r"C:\Windows\Fonts",
    "/usr/share/fonts/truetype/dejavu",
    "/usr/share/fonts/truetype/liberation",
]


def _load_font(candidates, size):
    size = max(8, int(round(size)))
    for name in candidates:
        for d in _FONT_DIRS:
            p = os.path.join(d, name)
            if os.path.isfile(p):
                try:
                    return ImageFont.truetype(p, size)
                except Exception:
                    pass
    try:
        return ImageFont.load_default(size=size)
    except TypeError:
        return ImageFont.load_default()


def _paste_metric(base_img, stamp_rgba, cx_px, cy_px, w_m, h_m, ppm_x, ppm_y, rot_deg=0.0):
    """Paste an RGBA graphic onto base_img with exact physical meter proportions.

    rot_deg =   0: upright as-is (LEFT, RIGHT, REAR, FRONT; or TOP viewed from RIGHT -X)
    rot_deg = +90: 90 deg CCW -> upright on TOP when viewed from FRONT (+Z)
    rot_deg = -90: 90 deg CW  -> upright on TOP when viewed from REAR (-Z)
    rot_deg = 180: 180 deg    -> upright on TOP when viewed from LEFT (+X)
    """
    if abs(rot_deg - 90.0) < 1e-3:
        # Before rotation: stamp width maps along car X (-py), stamp height maps along car Z (+px)
        tw = max(4, int(round(w_m * ppm_y)))
        th = max(4, int(round(h_m * ppm_x)))
        resized = stamp_rgba.resize((tw, th), Image.LANCZOS).transpose(Image.ROTATE_90)
    elif abs(rot_deg + 90.0) < 1e-3:
        tw = max(4, int(round(w_m * ppm_y)))
        th = max(4, int(round(h_m * ppm_x)))
        resized = stamp_rgba.resize((tw, th), Image.LANCZOS).transpose(Image.ROTATE_270)
    elif abs(abs(rot_deg) - 180.0) < 1e-3:
        tw = max(4, int(round(w_m * ppm_x)))
        th = max(4, int(round(h_m * ppm_y)))
        resized = stamp_rgba.resize((tw, th), Image.LANCZOS).transpose(Image.ROTATE_180)
    else:
        tw = max(4, int(round(w_m * ppm_x)))
        th = max(4, int(round(h_m * ppm_y)))
        resized = stamp_rgba.resize((tw, th), Image.LANCZOS)
        if abs(rot_deg) > 1e-3:
            resized = resized.rotate(rot_deg, resample=Image.BICUBIC, expand=True)

    pw, ph = resized.size
    x0 = int(round(cx_px - pw * 0.5))
    y0 = int(round(cy_px - ph * 0.5))
    base_img.paste(resized, (x0, y0), resized)


# ---------------- Vector Cubic-Bezier SDF Engine (Razor-Sharp 1967 Racing Numerals) ----------------

def _sample_cubic(p0, p1, p2, p3, steps=28):
    t = np.linspace(0.0, 1.0, steps, dtype=np.float32)[:, None]
    omt = 1.0 - t
    pts = (
        (omt ** 3) * np.array(p0, dtype=np.float32)
        + 3.0 * (omt ** 2) * t * np.array(p1, dtype=np.float32)
        + 3.0 * omt * (t ** 2) * np.array(p2, dtype=np.float32)
        + (t ** 3) * np.array(p3, dtype=np.float32)
    )
    return pts


def _sample_chain(cubics, steps=24):
    parts = []
    for i, c in enumerate(cubics):
        pts = _sample_cubic(c[0], c[1], c[2], c[3], steps=steps)
        parts.append(pts if i == 0 else pts[1:])
    return np.vstack(parts)


def _polyline_sdf(gx, gy, pts, half_width, cap_start=None, cap_end=None):
    """Exact vectorized signed distance (dist - half_width) from grid (gx, gy) to polyline pts.
    Optional cap_start / cap_end = (point, outward_unit_normal) clip rounded ends into crisp brush cuts."""
    a = pts[:-1]  # (M, 2)
    b = pts[1:]   # (M, 2)
    ab = b - a    # (M, 2)
    ab_len2 = np.maximum(np.sum(ab * ab, axis=1), 1e-10)

    # Chunk over segments to keep peak memory tiny & cache-hot
    h, w = gx.shape
    min_d2 = np.full((h, w), 1e9, dtype=np.float32)
    chunk = 24
    for s0 in range(0, len(a), chunk):
        s1 = min(len(a), s0 + chunk)
        ax = a[s0:s1, 0][:, None, None]
        ay = a[s0:s1, 1][:, None, None]
        abx = ab[s0:s1, 0][:, None, None]
        aby = ab[s0:s1, 1][:, None, None]
        l2 = ab_len2[s0:s1][:, None, None]

        px = gx[None, :, :] - ax
        py = gy[None, :, :] - ay
        t = np.clip((px * abx + py * aby) / l2, 0.0, 1.0)
        dx = px - t * abx
        dy = py - t * aby
        d2 = np.min(dx * dx + dy * dy, axis=0)
        min_d2 = np.minimum(min_d2, d2)

    sdf = np.sqrt(min_d2) - half_width
    for cap in (cap_start, cap_end):
        if cap is not None:
            cp, cn = cap
            plane = (gx - cp[0]) * cn[0] + (gy - cp[1]) * cn[1]
            # Only apply flat brush cut near that endpoint so it never clips distant parts of the glyph
            d_end = np.hypot(gx - cp[0], gy - cp[1])
            local_mask = d_end < (half_width * 2.4)
            sdf = np.where(local_mask, np.maximum(sdf, plane), sdf)
    return sdf


def _smoothstep_arr(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _render_number_25(ivory_halo=False):
    """Render authentic 1967 Le Mans N.A.R.C. #25 hand-painted racing numerals (Photos 6, 7, 8).

    Returns a high-resolution RGBA PIL Image (640x480) with razor-sharp SDF anti-aliasing.
    """
    W, H = 640, 480
    # Normalized coordinates u in [0..1.333], v in [0..1.0], with graceful ~7 deg italic shear
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    u0 = (xx / H)  # [0 .. 1.333]
    v0 = (yy / H)  # [0 .. 1.000]
    shear = 0.095
    u = u0 + (v0 - 0.50) * shear
    v = v0

    hw = 0.063  # Bold vintage brush half-width (~12.6% of digit height, matching Photo 8!)

    # --- Digit '2' (left half: u in [0.10..0.60], v in [0.12..0.88]) ---
    # Upper graceful arch sweeping diagonally down-left into sharp bottom-left vertex
    pts_2_top = _sample_chain([
        ((0.15, 0.29), (0.19, 0.14), (0.38, 0.11), (0.50, 0.18)),
        ((0.50, 0.18), (0.60, 0.24), (0.59, 0.39), (0.48, 0.51)),
        ((0.48, 0.51), (0.37, 0.63), (0.24, 0.75), (0.15, 0.855)),
    ], steps=20)
    # Flat horizontal bottom bar of '2'
    pts_2_bot = np.array([[0.15, 0.855], [0.585, 0.855]], dtype=np.float32)

    sdf_2a = _polyline_sdf(
        u, v, pts_2_top, hw,
        cap_start=((0.15, 0.29), (-0.42, 0.91)),
        cap_end=((0.15, 0.855), (-0.75, 0.66)),
    )
    sdf_2b = _polyline_sdf(
        u, v, pts_2_bot, hw * 0.96,
        cap_start=((0.12, 0.855), (-1.0, 0.0)),
        cap_end=((0.595, 0.855), (1.0, 0.0)),
    )
    # Clean crisp bottom edge cut on '2'
    sdf_2 = np.minimum(sdf_2a, sdf_2b)
    sdf_2 = np.maximum(sdf_2, v - (0.855 + hw * 0.96))

    # --- Digit '5' (right half: u in [0.71..1.23], v in [0.12..0.88]) ---
    # Top horizontal bar (slight vintage hand-painted kick)
    pts_5_top = np.array([[0.77, 0.158], [1.16, 0.142]], dtype=np.float32)
    # Short vertical left stem
    pts_5_stem = np.array([[0.77, 0.158], [0.755, 0.455]], dtype=np.float32)
    # Big open curved lower belly sweeping round & kicking slightly up at bottom-left (Photo 8!)
    pts_5_bowl = _sample_chain([
        ((0.755, 0.455), (0.87, 0.375), (1.06, 0.395), (1.155, 0.505)),
        ((1.155, 0.505), (1.235, 0.605), (1.215, 0.775), (1.075, 0.855)),
        ((1.075, 0.855), (0.945, 0.922), (0.785, 0.892), (0.705, 0.812)),
    ], steps=22)

    sdf_5a = _polyline_sdf(
        u, v, pts_5_top, hw * 0.95,
        cap_start=((0.73, 0.158), (-1.0, 0.0)),
        cap_end=((1.175, 0.142), (1.0, -0.04)),
    )
    sdf_5b = _polyline_sdf(u, v, pts_5_stem, hw * 0.94)
    sdf_5c = _polyline_sdf(
        u, v, pts_5_bowl, hw * 1.00,
        cap_end=((0.705, 0.812), (-0.78, -0.62)),
    )
    sdf_5 = np.minimum(np.minimum(sdf_5a, sdf_5b), sdf_5c)

    sdf = np.minimum(sdf_2, sdf_5)
    aa = 1.6 / H

    # Composite RGBA
    out = np.zeros((H, W, 4), dtype=np.float32)
    charcoal = np.array([21.0, 23.0, 27.0], dtype=np.float32)  # #15171B

    if ivory_halo:
        # Subtle vintage ivory-cream keyline around front hood '25' so numerals pop cleanly across navy stripe
        halo_w = 0.026
        a_halo = _smoothstep_arr(halo_w + aa, halo_w - aa, sdf)
        ivory = np.array([239.0, 236.0, 226.0], dtype=np.float32)
        out[..., :3] = ivory
        out[..., 3] = a_halo

    a_fill = _smoothstep_arr(aa, -aa, sdf)
    if ivory_halo:
        # Alpha-over charcoal onto halo
        for c in range(3):
            out[..., c] = charcoal[c] * a_fill + out[..., c] * (1.0 - a_fill)
        out[..., 3] = np.maximum(out[..., 3], a_fill)
    else:
        out[..., :3] = charcoal
        out[..., 3] = a_fill

    arr_u8 = np.clip(np.round(out * np.array([1.0, 1.0, 1.0, 255.0])), 0, 255).astype(np.uint8)
    return Image.fromarray(arr_u8, "RGBA")


def _render_number_26_roundel():
    """Render authentic 1967 Daytona #26 crisp white circular roundel with bold black '26'
    and warm vermilion-orange outer keyline stroke (Photos 12 & 14!).

    Returns a square 768x768 RGBA PIL Image.
    """
    S = 768
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    u0 = xx / S  # [0..1]
    v0 = yy / S  # [0..1]

    # Slight crisp 2.5 deg vintage slant for the numerals inside the perfectly circular white disc
    u = u0 + (v0 - 0.50) * 0.035
    v = v0

    # Roundel disc mask (radius 0.478 centered at 0.5, 0.5)
    r_disc = np.hypot(u0 - 0.50, v0 - 0.50)
    aa = 1.6 / S
    disc_alpha = _smoothstep_arr(0.478 + aa, 0.478 - aa, r_disc)

    # Bold chunky 1967 Daytona '26' geometry
    hw_blk = 0.044   # Charcoal-black inner core half-width
    hw_org = 0.060   # Warm vermilion-orange outer stroke half-width (exact Photo 12 & 14 look!)

    # --- Digit '2' (left: u in [0.15..0.47], v in [0.22..0.78]) ---
    pts_2_top = _sample_chain([
        ((0.185, 0.375), (0.195, 0.225), (0.335, 0.195), (0.415, 0.255)),
        ((0.415, 0.255), (0.480, 0.305), (0.475, 0.435), (0.390, 0.530)),
        ((0.390, 0.530), (0.310, 0.620), (0.220, 0.695), (0.175, 0.762)),
    ], steps=20)
    pts_2_bot = np.array([[0.175, 0.762], [0.465, 0.762]], dtype=np.float32)

    sdf_2a = _polyline_sdf(
        u, v, pts_2_top, 0.0,
        cap_start=((0.185, 0.375), (-0.18, 0.98)),
        cap_end=((0.175, 0.762), (-0.70, 0.71)),
    )
    sdf_2b = _polyline_sdf(
        u, v, pts_2_bot, 0.0,
        cap_start=((0.155, 0.762), (-1.0, 0.0)),
        cap_end=((0.470, 0.762), (1.0, 0.0)),
    )
    d2 = np.minimum(sdf_2a, sdf_2b)

    # --- Digit '6' (right: u in [0.54..0.85], v in [0.22..0.78]) ---
    pts_6 = _sample_chain([
        ((0.805, 0.285), (0.765, 0.205), (0.640, 0.200), (0.580, 0.295)),
        ((0.580, 0.295), (0.525, 0.385), (0.515, 0.545), (0.555, 0.680)),
        ((0.555, 0.680), (0.590, 0.785), (0.715, 0.800), (0.795, 0.725)),
        ((0.795, 0.725), (0.855, 0.660), (0.855, 0.520), (0.775, 0.455)),
        ((0.775, 0.455), (0.705, 0.400), (0.595, 0.425), (0.548, 0.515)),
    ], steps=22)
    d6 = _polyline_sdf(
        u, v, pts_6, 0.0,
        cap_start=((0.805, 0.285), (0.45, 0.89)),
    )

    d_num = np.minimum(d2, d6)

    # Colors
    white = np.array([247.0, 246.0, 240.0], dtype=np.float32)      # Crisp racing white roundel
    edge_tint = np.array([228.0, 226.0, 220.0], dtype=np.float32)  # Subtle micro-depth at roundel edge
    vermilion = np.array([232.0, 74.0, 24.0], dtype=np.float32)    # Authentic Daytona #26 orange-red rim!
    black = np.array([18.0, 19.0, 23.0], dtype=np.float32)         # Rich deep charcoal-black numeral fill

    # Subtle radial crispness on white disc
    edge_blend = _smoothstep_arr(0.455, 0.478, r_disc)
    rgb = np.zeros((S, S, 3), dtype=np.float32)
    for c in range(3):
        rgb[..., c] = white[c] * (1.0 - 0.35 * edge_blend) + edge_tint[c] * (0.35 * edge_blend)

    a_org = _smoothstep_arr(hw_org + aa, hw_org - aa, d_num)
    a_blk = _smoothstep_arr(hw_blk + aa, hw_blk - aa, d_num)

    for c in range(3):
        rgb[..., c] = vermilion[c] * a_org + rgb[..., c] * (1.0 - a_org)
        rgb[..., c] = black[c] * a_blk + rgb[..., c] * (1.0 - a_blk)

    rgba = np.zeros((S, S, 4), dtype=np.uint8)
    rgba[..., :3] = np.clip(np.round(rgb), 0, 255).astype(np.uint8)
    rgba[..., 3] = np.clip(np.round(disc_alpha * 255.0), 0, 255).astype(np.uint8)
    return Image.fromarray(rgba, "RGBA")


def _digit_2_sdf(u, v, u_off=0.0):
    """Reusable crisp vintage 1967 Le Mans '2' SDF in normalized [0..1] square."""
    ul = u - u_off
    pts_top = _sample_chain([
        ((0.175, 0.365), (0.190, 0.220), (0.330, 0.195), (0.410, 0.255)),
        ((0.410, 0.255), (0.475, 0.305), (0.470, 0.435), (0.385, 0.530)),
        ((0.385, 0.530), (0.305, 0.620), (0.215, 0.695), (0.168, 0.762)),
    ], steps=20)
    pts_bot = np.array([[0.168, 0.762], [0.460, 0.762]], dtype=np.float32)
    s_a = _polyline_sdf(
        ul, v, pts_top, 0.0,
        cap_start=((0.175, 0.365), (-0.18, 0.98)),
        cap_end=((0.168, 0.762), (-0.70, 0.71)),
    )
    s_b = _polyline_sdf(
        ul, v, pts_bot, 0.0,
        cap_start=((0.148, 0.762), (-1.0, 0.0)),
        cap_end=((0.465, 0.762), (1.0, 0.0)),
    )
    return np.minimum(s_a, s_b)


def _render_number_22_roundel():
    """Render authentic 1967 Le Mans #22 crisp white circular roundel with bold charcoal '22'."""
    S = 768
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    u0 = xx / S
    v0 = yy / S
    u = u0 + (v0 - 0.50) * 0.042
    v = v0

    r_disc = np.hypot(u0 - 0.50, v0 - 0.50)
    aa = 1.6 / S
    disc_alpha = _smoothstep_arr(0.478 + aa, 0.478 - aa, r_disc)

    d_left = _digit_2_sdf(u, v, u_off=-0.015)
    d_right = _digit_2_sdf(u, v, u_off=0.355)
    d_num = np.minimum(d_left, d_right)

    white = np.array([247.0, 246.0, 240.0], dtype=np.float32)
    edge_tint = np.array([228.0, 226.0, 220.0], dtype=np.float32)
    black = np.array([18.0, 19.0, 23.0], dtype=np.float32)
    edge_blend = _smoothstep_arr(0.455, 0.478, r_disc)
    rgb = np.zeros((S, S, 3), dtype=np.float32)
    for c in range(3):
        rgb[..., c] = white[c] * (1.0 - 0.35 * edge_blend) + edge_tint[c] * (0.35 * edge_blend)
    a_blk = _smoothstep_arr(0.050 + aa, 0.050 - aa, d_num)
    for c in range(3):
        rgb[..., c] = black[c] * a_blk + rgb[..., c] * (1.0 - a_blk)

    rgba = np.zeros((S, S, 4), dtype=np.uint8)
    rgba[..., :3] = np.clip(np.round(rgb), 0, 255).astype(np.uint8)
    rgba[..., 3] = np.clip(np.round(disc_alpha * 255.0), 0, 255).astype(np.uint8)
    return Image.fromarray(rgba, "RGBA")


def _render_number_24_roundel():
    """Render authentic 1967 Le Mans #24 crisp white circular roundel with bold charcoal '24'."""
    S = 768
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    u0 = xx / S
    v0 = yy / S
    u = u0 + (v0 - 0.50) * 0.038
    v = v0

    r_disc = np.hypot(u0 - 0.50, v0 - 0.50)
    aa = 1.6 / S
    disc_alpha = _smoothstep_arr(0.478 + aa, 0.478 - aa, r_disc)

    d2 = _digit_2_sdf(u, v, u_off=-0.015)

    # Crisp angular racing '4' (right half: u in [0.51..0.85], v in [0.22..0.77])
    pts_4_diag = np.array([[0.740, 0.220], [0.515, 0.595]], dtype=np.float32)
    pts_4_bar = np.array([[0.515, 0.595], [0.855, 0.595]], dtype=np.float32)
    pts_4_stem = np.array([[0.740, 0.220], [0.740, 0.770]], dtype=np.float32)
    s4a = _polyline_sdf(u, v, pts_4_diag, 0.0, cap_start=((0.740, 0.220), (0.0, -1.0)))
    s4b = _polyline_sdf(u, v, pts_4_bar, 0.0, cap_start=((0.510, 0.595), (-1.0, 0.0)), cap_end=((0.858, 0.595), (1.0, 0.0)))
    s4c = _polyline_sdf(u, v, pts_4_stem, 0.0, cap_start=((0.740, 0.215), (0.0, -1.0)), cap_end=((0.740, 0.774), (0.0, 1.0)))
    d4 = np.minimum(np.minimum(s4a, s4b), s4c)
    d_num = np.minimum(d2, d4)

    white = np.array([247.0, 246.0, 240.0], dtype=np.float32)
    edge_tint = np.array([228.0, 226.0, 220.0], dtype=np.float32)
    black = np.array([18.0, 19.0, 23.0], dtype=np.float32)
    edge_blend = _smoothstep_arr(0.455, 0.478, r_disc)
    rgb = np.zeros((S, S, 3), dtype=np.float32)
    for c in range(3):
        rgb[..., c] = white[c] * (1.0 - 0.35 * edge_blend) + edge_tint[c] * (0.35 * edge_blend)
    a_blk = _smoothstep_arr(0.050 + aa, 0.050 - aa, d_num)
    for c in range(3):
        rgb[..., c] = black[c] * a_blk + rgb[..., c] * (1.0 - a_blk)

    rgba = np.zeros((S, S, 4), dtype=np.uint8)
    rgba[..., :3] = np.clip(np.round(rgb), 0, 255).astype(np.uint8)
    rgba[..., 3] = np.clip(np.round(disc_alpha * 255.0), 0, 255).astype(np.uint8)
    return Image.fromarray(rgba, "RGBA")


def _render_scuderia_corsa_script():
    """Render bold italic white de-branded 'SCUDERIA CORSA' rear-fender script for #22 White Roof."""
    W, H = 960, 160
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    font = _load_font(["ariblk.ttf", "arialbd.ttf", "impact.ttf"], 88)
    txt = "SCUDERIA CORSA"
    bb = dr.textbbox((0, 0), txt, font=font)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    dr.text(((W - tw) * 0.5 - bb[0], (H - th) * 0.5 - bb[1]), txt, fill=(248, 248, 244, 255), font=font)
    # Vintage forward racing slant
    img = img.transform(img.size, Image.AFFINE, (1.0, 0.22, -H * 0.11, 0.0, 1.0, 0.0), resample=Image.BICUBIC)
    return img


def _render_prova_plate():
    """Render authentic 1967 white stencil 'PROVA / MO-159' rear-fascia plate for #24."""
    W, H = 360, 220
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    font = _load_font(["georgia.ttf", "timesbd.ttf", "arialbd.ttf"], 72)
    for txt, cy in (("PROVA", 62), ("MO-159", 150)):
        bb = dr.textbbox((0, 0), txt, font=font)
        tw, th = bb[2] - bb[0], bb[3] - bb[1]
        dr.text(((W - tw) * 0.5 - bb[0], cy - th * 0.5 - bb[1]), txt, fill=(246, 246, 242, 248), font=font)
    return img


# ---------------- High-Res De-Branded Emblems & Vintage Racing Decals ----------------

def _draw_prancing_stallion(draw, x0, y0, w, h, color=(20, 21, 24)):
    """Draw a sharp, dynamic, 100% original stylized geometric prancing stallion silhouette."""
    def pt(nx, ny):
        return (x0 + nx * w, y0 + ny * h)

    # Sculpted rearing stallion silhouette polygon (normalized [0..1] x [0..1])
    body_poly = [
        # Rear planted hoof & hind leg
        pt(0.56, 0.94), pt(0.50, 0.94), pt(0.51, 0.87), pt(0.55, 0.78),
        pt(0.49, 0.69),
        # Raised second hind leg sweeping left-down
        pt(0.39, 0.76), pt(0.32, 0.84), pt(0.26, 0.82), pt(0.32, 0.72),
        pt(0.42, 0.62),
        # Belly & chest rising up to forelegs
        pt(0.38, 0.54), pt(0.34, 0.45),
        # Lower raised foreleg
        pt(0.24, 0.51), pt(0.16, 0.48), pt(0.14, 0.43), pt(0.23, 0.44),
        pt(0.31, 0.37),
        # Upper high raised foreleg
        pt(0.21, 0.35), pt(0.15, 0.28), pt(0.18, 0.24), pt(0.26, 0.29),
        pt(0.36, 0.31),
        # Throat, muzzle, head & pointed ears
        pt(0.35, 0.22), pt(0.27, 0.20), pt(0.26, 0.16), pt(0.34, 0.12),
        pt(0.38, 0.06), pt(0.43, 0.10), pt(0.47, 0.06), pt(0.48, 0.13),
        # Arched muscular neck & flying mane spikes
        pt(0.55, 0.17), pt(0.51, 0.21), pt(0.58, 0.25), pt(0.53, 0.29),
        pt(0.60, 0.34), pt(0.55, 0.38),
        # Back & powerful hindquarters
        pt(0.61, 0.46), pt(0.66, 0.56), pt(0.67, 0.66),
        # High sweeping S-curved tail
        pt(0.75, 0.62), pt(0.84, 0.52), pt(0.87, 0.40), pt(0.81, 0.33),
        pt(0.78, 0.38), pt(0.81, 0.46), pt(0.74, 0.56), pt(0.66, 0.61),
        # Back of planted hind leg down to hoof
        pt(0.65, 0.72), pt(0.60, 0.83), pt(0.58, 0.90),
    ]
    draw.polygon(body_poly, fill=color)


def _render_stallion_shield(variant="narc"):
    """Render de-branded yellow racing shield (ZERO 'Ferrari' or 'N.A.R.T.'!).

    variant='narc'     : Rectangular North American Racing Club badge (Photos 5, 7, 8)
    variant='scuderia' : Classic curved Italian tricolor Scuderia shield (Photos 12, 14)
    """
    W, H = 384, 480
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)

    yellow = (246, 208, 20, 255)
    navy = (24, 42, 104, 255)
    red = (204, 28, 34, 255)
    green = (0, 140, 69, 255)
    white = (248, 248, 244, 255)
    black = (18, 19, 22, 255)

    if variant == "narc":
        pad = 12
        # Crisp white outer border frame
        dr.rectangle([pad, pad, W - pad, H - pad], fill=white, outline=(42, 46, 54, 255), width=4)
        in_l, in_t, in_r, in_b = pad + 10, pad + 10, W - pad - 10, H - pad - 10
        in_w = in_r - in_l
        in_h = in_b - in_t

        # Top header bar (15% height): blue canton with tiny white dots + red/white racing bars
        hdr_b = in_t + int(in_h * 0.15)
        canton_r = in_l + int(in_w * 0.38)
        dr.rectangle([in_l, in_t, in_r, hdr_b], fill=white)
        n_stripes = 7
        sh = (hdr_b - in_t) / n_stripes
        for i in range(0, n_stripes, 2):
            dr.rectangle([canton_r, int(in_t + i * sh), in_r, int(in_t + (i + 1) * sh)], fill=red)
        dr.rectangle([in_l, in_t, canton_r, hdr_b], fill=navy)
        for ry in range(3):
            for rx in range(4):
                sx = in_l + int((rx + 0.5) * (canton_r - in_l) / 4.0)
                sy = in_t + int((ry + 0.5) * (hdr_b - in_t) / 3.0)
                dr.ellipse([sx - 3, sy - 3, sx + 3, sy + 3], fill=white)

        # Bottom navy N.A.R.C. bar (15% height)
        ftr_t = in_b - int(in_h * 0.155)
        dr.rectangle([in_l, ftr_t, in_r, in_b], fill=navy)

        # Bright yellow central field
        dr.rectangle([in_l, hdr_b + 3, in_r, ftr_t - 3], fill=yellow)
        _draw_prancing_stallion(
            dr,
            in_l + in_w * 0.10,
            hdr_b + (ftr_t - hdr_b) * 0.06,
            in_w * 0.80,
            (ftr_t - hdr_b) * 0.88,
            color=black,
        )

        # Crisp N.A.R.C. footer lettering
        font = _load_font(["ariblk.ttf", "arialbd.ttf", "impact.ttf"], int(in_h * 0.115))
        txt = "N.A.R.C."
        bb = dr.textbbox((0, 0), txt, font=font)
        tw, th = bb[2] - bb[0], bb[3] - bb[1]
        dr.text(
            (in_l + (in_w - tw) * 0.5 - bb[0], ftr_t + (in_b - ftr_t - th) * 0.5 - bb[1]),
            txt, fill=white, font=font,
        )
        return img

    # variant == "scuderia": classic curved yellow heraldic shield + Italian tricolor + SCUDERIA
    pad = 16
    # Build smooth shield silhouette polygon
    shield_pts = [
        (pad, pad), (W - pad, pad), (W - pad, int(H * 0.54)),
    ]
    # Curved lower taper to bottom point
    for k in range(1, 20):
        t = k / 20.0
        x = (W - pad) * (1.0 - t) + (W * 0.5) * t
        y = H * 0.54 + (H - pad - H * 0.54) * (t ** 0.72)
        shield_pts.append((x, y))
    for k in range(1, 20):
        t = k / 20.0
        x = (W * 0.5) * (1.0 - t) + pad * t
        y = (H - pad) - (H - pad - H * 0.54) * (t ** 1.38)
        shield_pts.append((x, y))

    # Draw via crisp shield mask
    mask = Image.new("L", (W, H), 0)
    mdr = ImageDraw.Draw(mask)
    mdr.polygon(shield_pts, fill=255)

    inner = Image.new("RGBA", (W, H), yellow)
    idr = ImageDraw.Draw(inner)
    # Top Italian tricolor horizontal bands (Green / White / Red)
    band_h = int((H - 2 * pad) * 0.048)
    idr.rectangle([0, pad, W, pad + band_h], fill=green)
    idr.rectangle([0, pad + band_h, W, pad + 2 * band_h], fill=white)
    idr.rectangle([0, pad + 2 * band_h, W, pad + 3 * band_h], fill=red)
    idr.line([(0, pad + 3 * band_h + 2), (W, pad + 3 * band_h + 2)], fill=black, width=3)

    # Stylized prancing stallion
    st_top = pad + 3 * band_h + 14
    _draw_prancing_stallion(idr, W * 0.14, st_top, W * 0.72, H * 0.56, color=black)

    # Subtle de-branded SCUDERIA lettering below stallion (NEVER 'Ferrari' or 'S F'!)
    font_s = _load_font(["arialbd.ttf", "ariblk.ttf"], 34)
    txt = "SCUDERIA"
    bb = idr.textbbox((0, 0), txt, font=font_s)
    tw = bb[2] - bb[0]
    idr.text(((W - tw) * 0.5 - bb[0], int(H * 0.77)), txt, fill=black, font=font_s)

    img.paste(inner, (0, 0), mask)
    # Crisp thin dark shield outline
    dr.line(shield_pts + [shield_pts[0]], fill=black, width=7, joint="curve")
    return img


def _render_roof_narc():
    """Bold vintage racing black 'N.A.R.C.' lengthwise roof-side lettering (matches Carrera #25 roof!)."""
    W, H = 960, 260
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)

    font = _load_font(["ariblk.ttf", "arialbd.ttf", "impact.ttf"], 188)
    txt = "N.A.R.C."
    bb = dr.textbbox((0, 0), txt, font=font)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    tx = (W - tw) * 0.5 - bb[0]
    ty = (H - th) * 0.5 - bb[1]
    dr.text((tx, ty), txt, fill=(18, 20, 24, 255), font=font)
    return img


def _render_tail_banner():
    """Crisp vintage black 'NORTH AMERICAN RACING CLUB' banner across rear Kamm spoiler lip!"""
    W, H = 1800, 140
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)

    font = _load_font(["arialbd.ttf", "ariblk.ttf", "impact.ttf"], 84)
    txt = "NORTH AMERICAN RACING CLUB"
    bb = dr.textbbox((0, 0), txt, font=font)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    tx = (W - tw) * 0.5 - bb[0]
    ty = (H - th) * 0.5 - bb[1]
    dr.text((tx, ty), txt, fill=(20, 22, 26, 255), font=font)
    return img


def _render_sol_scallop():
    """De-branded stylized yellow/red radiating 'SOL' scallop decal (replacing Shell)."""
    W, H = 320, 220
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)

    cx, cy = W * 0.5, H * 0.72
    red = (206, 24, 28, 255)
    yellow = (248, 208, 22, 255)

    # Scalloped fan silhouette
    outer_pts = [(cx - 38, H * 0.88), (cx + 38, H * 0.88)]
    for k in range(37):
        ang = math.radians(-10.0 + k * (200.0 / 36.0))
        lobe = 1.0 + 0.055 * abs(math.sin(k * math.pi / 4.5))
        rx = 122.0 * lobe
        ry = 120.0 * lobe
        outer_pts.append((cx + math.cos(ang) * rx, cy - math.sin(ang) * ry))
    dr.polygon(outer_pts, fill=red)

    inner_pts = [(cx - 26, H * 0.82), (cx + 26, H * 0.82)]
    for k in range(37):
        ang = math.radians(-6.0 + k * (192.0 / 36.0))
        lobe = 1.0 + 0.045 * abs(math.sin(k * math.pi / 4.5))
        inner_pts.append((cx + math.cos(ang) * 102.0 * lobe, cy - math.sin(ang) * 100.0 * lobe))
    dr.polygon(inner_pts, fill=yellow)

    # Radiating red scallop ribs
    for ang_deg in range(24, 160, 22):
        ar = math.radians(ang_deg)
        dr.line(
            [(cx + math.cos(ar) * 26, cy - math.sin(ar) * 24),
             (cx + math.cos(ar) * 96, cy - math.sin(ar) * 94)],
            fill=red, width=6,
        )

    # Tiny crisp SOL center badge
    font = _load_font(["ariblk.ttf", "arialbd.ttf"], 38)
    bb = dr.textbbox((0, 0), "SOL", font=font)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    dr.rectangle([cx - tw * 0.62, cy - th * 0.65, cx + tw * 0.62, cy + th * 0.55], fill=yellow)
    dr.text((cx - tw * 0.5 - bb[0], cy - th * 0.5 - bb[1]), "SOL", fill=red, font=font)
    return img


def _render_cat_flag_badge(facing_left=True):
    """Tiny black racing-cat emblem + waving checkered flag behind door (Photos 6, 7, 8).
    facing_left=True -> cat on left (forward on LEFT island), checkered flag trailing right!"""
    W, H = 360, 190
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)

    blk = (22, 24, 28, 255)
    wht = (246, 246, 242, 255)

    # Stylized racing cat head on left side of badge
    cat_poly = [
        (32, 138), (28, 80), (42, 34), (66, 62), (104, 62), (128, 34),
        (142, 80), (138, 138), (112, 152), (58, 152),
    ]
    dr.polygon(cat_poly, fill=blk)
    # Bright cat eyes & tiny nose
    dr.ellipse([54, 86, 74, 102], fill=wht)
    dr.ellipse([96, 86, 116, 102], fill=wht)
    dr.ellipse([61, 90, 68, 99], fill=blk)
    dr.ellipse([103, 90, 110, 99], fill=blk)
    dr.polygon([(80, 110), (90, 110), (85, 118)], fill=wht)
    # Subtle whiskers
    for dy in (-6, 4):
        dr.line([(16, 112 + dy), (48, 114 + dy)], fill=blk, width=4)
        dr.line([(122, 114 + dy), (154, 112 + dy)], fill=blk, width=4)

    # Waving 4x3 checkered flag trailing to the right
    cols, rows = 5, 3
    fx0, fy0 = 162, 42
    cw, ch = 34, 34
    for r in range(rows):
        for c in range(cols):
            wave_y0 = 10.0 * math.sin(c * 0.95)
            wave_y1 = 10.0 * math.sin((c + 1) * 0.95)
            x_l = fx0 + c * cw
            x_r = fx0 + (c + 1) * cw
            y_tl = fy0 + r * ch + wave_y0
            y_tr = fy0 + r * ch + wave_y1
            y_br = fy0 + (r + 1) * ch + wave_y1
            y_bl = fy0 + (r + 1) * ch + wave_y0
            col = blk if (r + c) % 2 == 0 else wht
            dr.polygon([(x_l, y_tl), (x_r, y_tr), (x_r, y_br), (x_l, y_bl)], fill=col, outline=blk)

    if not facing_left:
        img = img.transpose(Image.FLIP_LEFT_RIGHT)
    return img


def _render_good_race_diamond():
    """Crisp white diamond 'GOOD RACE' decal ahead of rear wheels on #26 (Photos 12 & 14!).
    Strictly de-branded (ZERO 'Goodyear'!)."""
    W, H = 480, 250
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)

    navy = (22, 42, 108, 255)
    white = (248, 248, 244, 255)

    # Outer crisp diamond lozenge
    outer = [(W * 0.5, 12), (W - 14, H * 0.5), (W * 0.5, H - 12), (14, H * 0.5)]
    inner = [(W * 0.5, 24), (W - 30, H * 0.5), (W * 0.5, H - 24), (30, H * 0.5)]
    dr.polygon(outer, fill=white, outline=(40, 44, 52, 255))
    dr.line(inner + [inner[0]], fill=navy, width=5)

    # Bold GOOD RACE text centered inside diamond
    font = _load_font(["ariblk.ttf", "arialbd.ttf", "impact.ttf"], 62)
    txt = "GOOD RACE"
    bb = dr.textbbox((0, 0), txt, font=font)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    dr.text(((W - tw) * 0.5 - bb[0], (H - th) * 0.5 - bb[1]), txt, fill=navy, font=font)
    return img


def _render_scrutineering_badge():
    """Tiny circular vintage technical scrutineering disc ahead of door (Photo 8)."""
    S = 160
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    dr.ellipse([10, 10, S - 10, S - 10], fill=(228, 230, 232, 245), outline=(64, 68, 76, 255), width=6)
    dr.ellipse([24, 24, S - 24, S - 24], outline=(98, 104, 114, 255), width=3)
    font = _load_font(["arialbd.ttf"], 28)
    for txt, yy in (("67", 42), ("CORSA", 82)):
        bb = dr.textbbox((0, 0), txt, font=font)
        tw = bb[2] - bb[0]
        dr.text(((S - tw) * 0.5 - bb[0], yy), txt, fill=(46, 50, 58, 255), font=font)
    return img


# ---------------- Shared 412P Body Panel Shutlines, Cooling Louvers & Micro-Rivets ----------------

def _draw_rivet(dr, px, py, radius, hi_col, sh_col, mid_col):
    """Draw a tiny embossed aluminum micro-rivet with subtle lower shadow & upper specular glint."""
    r = max(2, int(round(radius)))
    dr.ellipse([px - r, py - r + 1, px + r, py + r + 1], fill=sh_col)
    dr.ellipse([px - r, py - r, px + r, py + r], fill=mid_col)
    hr = max(1, r // 2)
    dr.ellipse([px - hr, py - hr - 1, px + hr, py + hr - 1], fill=hi_col)


def _draw_rivet_line(dr, p0, p1, count, radius, hi_col, sh_col, mid_col):
    if count < 2:
        return
    for i in range(count):
        t = i / (count - 1)
        px = p0[0] + (p1[0] - p0[0]) * t
        py = p0[1] + (p1[1] - p0[1]) * t
        _draw_rivet(dr, px, py, radius, hi_col, sh_col, mid_col)


def _paint_body_panel_details(img, dr, seam_col, recess_col, rivet_hi, rivet_sh, rivet_mid, draw_strong_rivets=True):
    """Paint authentic 1967 412P clamshell shutlines, door latches, and micro-rivets across
    TOP, LEFT, RIGHT, REAR, and FRONT islands.
    NOTE: All cooling louvers (4 front sill, 4 mid sill, 8 rear fender) are real 3D recessed
    geometry cut in body.py — NEVER paint duplicate 2D black louver stripes on top of them!"""
    w_seam = 4  # 2 px after 2x LANCZOS downsample -> razor crisp!

    # ---- 1. TOP Island Clamshell Shutlines & Fasteners (V3 Photo-Calibrated!) ----
    # Front clamshell shutline across cowl ahead of windshield (z = +0.96 / +0.78 fender sweep)
    dr.line([_top(-0.88, 0.78), _top(-0.56, 0.96), _top(0.56, 0.96), _top(0.88, 0.78)], fill=seam_col, width=w_seam)
    # Rear clamshell shutline behind B-pillar sail panel (aligned cleanly with V12 B-pillar z = -0.48 / -0.82!)
    for sx in (1.0, -1.0):
        dr.line([_top(sx * 0.42, -0.78), _top(sx * 0.89, -0.84)], fill=seam_col, width=w_seam)
        # Subtle roof door header split line (extended cleanly back to V12 B-pillar z=-0.49!)
        dr.line([_top(sx * 0.58, 0.30), _top(sx * 0.58, -0.49)], fill=seam_col, width=3)
        # Subtle front hood radiator-scoop recess border (z = +1.05..+1.26 — right ahead of windshield!)
        dr.line([_top(sx * 0.34, 1.05), _top(sx * 0.34, 1.26)], fill=seam_col, width=3)
        # Tiny Monza/Dzus fasteners on front cowl & rear deck
        for fx, fz in ((0.66, 0.84), (0.40, 0.95), (0.68, -0.86), (0.36, -1.94)):
            px, py = _top(sx * fx, fz)
            dr.ellipse([px - 7, py - 7, px + 7, py + 7], fill=(196, 200, 206), outline=seam_col, width=2)
            dr.line([(px - 4, py), (px + 4, py)], fill=(60, 64, 70), width=2)

    # ---- 2. LEFT & RIGHT Side Flanks: V4 Real-Car Calibrated Clamshells, Doors & Rivets (bonhams_01_grid.png!) ----
    for side_fn in (_left, _right):
        # Front clamshell vertical seam behind front wheel (z = +0.76 m!)
        dr.line([side_fn(0.76, 0.64), side_fn(0.76, 0.115)], fill=seam_col, width=w_seam)

        # Curved 412P door perimeter shutline (synced to V5 beltline y = 0.655 m!)
        door_front = [
            side_fn(0.56, 0.655),
            side_fn(0.58, 0.48),
            side_fn(0.55, 0.28),
            side_fn(0.49, 0.158),
        ]
        dr.line(door_front, fill=seam_col, width=w_seam)
        dr.line([side_fn(0.49, 0.158), side_fn(-0.26, 0.158)], fill=seam_col, width=w_seam)
        door_rear = [
            side_fn(-0.26, 0.158),
            side_fn(-0.29, 0.40),
            side_fn(-0.27, 0.56),
            side_fn(-0.26, 0.655),
        ]
        dr.line(door_rear, fill=seam_col, width=w_seam)
        dr.line([side_fn(0.56, 0.655), side_fn(-0.26, 0.655)], fill=seam_col, width=3)

        # Rear clamshell vertical seam right behind door/V12 B-pillar front edge (z = -0.47 m)
        dr.line([side_fn(-0.47, 0.94), side_fn(-0.47, 0.158)], fill=seam_col, width=w_seam)

        # Flush aluminum door latch release button
        lx, ly = side_fn(-0.34, 0.655)
        dr.rounded_rectangle([lx - 14, ly - 8, lx + 14, ly + 8], radius=4, fill=(186, 190, 196), outline=seam_col, width=2)
        dr.ellipse([lx - 5, ly - 5, lx + 5, ly + 5], fill=(56, 60, 66))

        # --- Delicate Embossed Micro-Rivet Rows (V12 real-car heights!) ---
        r_rad = 3.2 if draw_strong_rivets else 2.5
        _draw_rivet_line(dr, side_fn(0.72, 0.168), side_fn(-0.78, 0.168), 34, r_rad, rivet_hi, rivet_sh, rivet_mid)
        _draw_rivet_line(dr, side_fn(-0.36, 0.355), side_fn(-0.78, 0.355), 14, r_rad, rivet_hi, rivet_sh, rivet_mid)
        _draw_rivet_line(dr, side_fn(-0.495, 0.172), side_fn(-0.495, 0.92), 22, r_rad, rivet_hi, rivet_sh, rivet_mid)
        _draw_rivet_line(dr, side_fn(-0.76, 0.35), side_fn(-0.76, 0.74), 11, r_rad, rivet_hi, rivet_sh, rivet_mid)
        for k in range(12):
            t = k / 11.0
            rz = -0.78 - t * 0.74
            ry = 0.735 + 0.052 * math.sin(t * math.pi)
            rx_px, ry_px = side_fn(rz, ry)
            _draw_rivet(dr, rx_px, ry_px, r_rad, rivet_hi, rivet_sh, rivet_mid)
        s0 = side_fn(2.14, 0.090)
        s1 = side_fn(-2.14, 0.040)
        dr.rectangle([min(s0[0], s1[0]), min(s0[1], s1[1]), max(s0[0], s1[0]), max(s0[1], s1[1])], fill=seam_col)

    # ---- 3. REAR Tail Fascia: V7c Kamm-Tail Seams & Rivets (synced to REAR_BAY_Y_BOT=0.445, TOP=0.672, spoiler=0.790!) ----
    r_rad_rear = 3.4 if draw_strong_rivets else 2.6
    for y_row in (0.370, 0.415):
        _draw_rivet_line(dr, _rear(0.78, y_row), _rear(0.41, y_row), 9, r_rad_rear, rivet_hi, rivet_sh, rivet_mid)
        _draw_rivet_line(dr, _rear(-0.41, y_row), _rear(-0.78, y_row), 9, r_rad_rear, rivet_hi, rivet_sh, rivet_mid)
    for x_col in (0.64, 0.41, -0.41, -0.64):
        _draw_rivet_line(dr, _rear(x_col, 0.670), _rear(x_col, 0.340), 10, r_rad_rear, rivet_hi, rivet_sh, rivet_mid)
    _draw_rivet_line(dr, _rear(0.82, 0.700), _rear(-0.82, 0.700), 28, r_rad_rear * 0.85, rivet_hi, rivet_sh, rivet_mid)

    # ---- 4. FRONT Island Subtle Lower Underbody Shadow ----
    f0 = _front(-0.88, 0.075)
    f1 = _front(0.88, 0.040)
    dr.rectangle([min(f0[0], f1[0]), min(f0[1], f1[1]), max(f0[0], f1[0]), max(f0[1], f1[1])], fill=seam_col)


# ---------------- Base Paint Canvas Generator (4096x4096) ----------------

def _make_base_paint_canvas(base_rgb, seed, micro_amp=4.5):
    """Create a 4096x4096 base automotive paint canvas with subtle organic lacquer micro-variation."""
    # Generate fbm at 1024 and upsample smoothly (fast & silky paint grain!)
    n_lo = spec.fbm_2d(1024, 1024, freqs=(8, 24, 64), seed=seed)
    n_hi = np.asarray(
        Image.fromarray(np.clip(n_lo * 255.0, 0, 255).astype(np.uint8), "L").resize(
            (BODY_SS_SIZE, BODY_SS_SIZE), Image.BILINEAR
        ),
        dtype=np.float32,
    ) / 255.0

    arr = np.empty((BODY_SS_SIZE, BODY_SS_SIZE, 3), dtype=np.uint8)
    delta = (n_hi - 0.5) * micro_amp
    for c in range(3):
        arr[..., c] = np.clip(np.round(base_rgb[c] + delta), 0, 255).astype(np.uint8)
    return Image.fromarray(arr, "RGB")


# ---------------- Livery 1: body_weissblau (#25 N.A.R.C. Le Mans — Photos 5, 6, 7, 8) ----------------

def _paint_body_weissblau():
    # Base: Crisp Classic Racing White (#F2F1EC) matching Carrera Exclusiv N.A.R.C. #25!
    img = _make_base_paint_canvas((242.0, 241.0, 236.0), seed=4121, micro_amp=3.5)
    dr = ImageDraw.Draw(img)

    royal_blue = (8, 38, 128)   # Deep rich authentic N.A.R.C. Royal Racing Blue (#082680 — exact photo.jpg & 33850.jpg!)
    yellow_ov = (246, 206, 20)  # Yellow round side marker
    seam_col = (122, 120, 114)
    recess_col = (20, 22, 26)
    rivet_hi = (254, 253, 250)
    rivet_sh = (140, 138, 132)
    rivet_mid = (218, 216, 210)

    # 1. Iconic Royal Racing Blue center stripe (|x| <= 0.106 m!) on TOP ONLY:
    #    Runs cleanly from rear edge of hood radiator slot (z = +1.08) across roof & rear deck to Kamm tail (z = -2.06);
    #    rear vertical fascia stays pure racing white (exact rear_deadon.png!)
    w_half = 0.106
    t0 = _top(w_half, -2.14)
    t1 = _top(-w_half, 1.08)
    dr.rectangle([min(t0[0], t1[0]), min(t0[1], t1[1]), max(t0[0], t1[0]), max(t0[1], t1[1])], fill=royal_blue)

    # 2. Panel shutlines & embossed micro-rivet rows
    _paint_body_panel_details(img, dr, seam_col, recess_col, rivet_hi, rivet_sh, rivet_mid, draw_strong_rivets=True)

    # 3. High-res Vector Graphics & Decals (V7c 1:1 locked to side_right, top_down & rear_deadon!)
    num25_plain = _render_number_25(ivory_halo=False)
    roof_narc = _render_roof_narc()
    tail_banner = _render_tail_banner()
    narc_shield = _render_stallion_shield(variant="narc")
    cat_left = _render_cat_flag_badge(facing_left=True)
    cat_right = _render_cat_flag_badge(facing_left=False)

    # Center front hood '25' centered cleanly between extractor (1.24) and nose tip (2.165)
    hx, hy = _top(0.0, 1.68)
    _paste_metric(img, num25_plain, hx, hy, 0.50, 0.39, PPM_TOP_Z, PPM_TOP_X, rot_deg=90.0)

    # Tiny yellow stallion nose crest centered between '2' and '5' on front hood (TOP, x=0, z=+1.70)
    nx, ny = _top(0.0, 1.70)
    _paste_metric(img, narc_shield, nx, ny, 0.044, 0.056, PPM_TOP_Z, PPM_TOP_X, rot_deg=90.0)

    # Twin bold black lengthwise 'N.A.R.C.' graphics flanking the royal-blue roof stripe (exact photo.jpg!)
    for sx, rot_r in ((1.0, 180.0), (-1.0, 0.0)):
        rx, ry = _top(sx * 0.212, -0.15)
        _paste_metric(img, roof_narc, rx, ry, 0.58, 0.160, PPM_TOP_Z, PPM_TOP_X, rot_deg=rot_r)
        # Yellow stallion shield dead-center on V12 B-pillar between side window (-0.485) & rear glass (-0.825)!
        shx, shy = _top(sx * 0.44, -0.655)
        _paste_metric(img, narc_shield, shx, shy, 0.088, 0.104, PPM_TOP_Z, PPM_TOP_X, rot_deg=rot_r)

    # Asymmetric tilted rear fender deck '25' on left-rear haunch (TOP, x=+0.58, z=-1.68, matching top_down.png!)
    dx, dy = _top(0.58, -1.68)
    _paste_metric(img, num25_plain, dx, dy, 0.42, 0.32, PPM_TOP_Z, PPM_TOP_X, rot_deg=-58.0)

    # Both doors & flanks: locked 1:1 to V11 fuller door beltline (0.676 m)!
    for side_fn, cat_stamp in ((_left, cat_left), (_right, cat_right)):
        # Large bold door '25' centered cleanly on fuller door panel (z=+0.02, y=0.402 m)
        px, py = side_fn(0.02, 0.402)
        _paste_metric(img, num25_plain, px, py, 0.45, 0.34, PPM_SIDE_Z, PPM_SIDE_Y, rot_deg=0.0)

        # Bright yellow round side marker ahead of door '25' (z=+0.50, y=0.535 m)
        ox, oy = side_fn(0.50, 0.535)
        rx_ov = 0.040 * PPM_SIDE_Z
        ry_ov = 0.034 * PPM_SIDE_Y
        dr.ellipse(
            [ox - rx_ov, oy - ry_ov, ox + rx_ov, oy + ry_ov],
            fill=yellow_ov, outline=(190, 158, 16), width=3,
        )

        # Yellow stallion shield ahead of yellow dot behind front wheel (z=+0.72, y=0.478 m)
        sx_f, sy_f = side_fn(0.72, 0.478)
        _paste_metric(img, narc_shield, sx_f, sy_f, 0.070, 0.092, PPM_SIDE_Z, PPM_SIDE_Y, rot_deg=0.0)

        # Upright B-pillar yellow N.A.R.C. shield dead-center on B-pillar (photo.jpg: z=-0.655, y=0.878 m!)
        sx_b, sy_b = side_fn(-0.655, 0.878)
        _paste_metric(img, narc_shield, sx_b, sy_b, 0.086, 0.104, PPM_SIDE_Z, PPM_SIDE_Y, rot_deg=0.0)

        # Checkered racing-cat flag badge behind door (z=-0.66, y=0.482 m)
        cx, cy = side_fn(-0.66, 0.482)
        _paste_metric(img, cat_stamp, cx, cy, 0.122, 0.066, PPM_SIDE_Z, PPM_SIDE_Y, rot_deg=0.0)

    # Iconic crisp black 'NORTH AMERICAN RACING CLUB' banner across upper rear Kamm spoiler lip!
    bx_r, by_r = _rear(0.0, 0.742)
    _paste_metric(img, tail_banner, bx_r, by_r, 1.32, 0.092, PPM_END_X, PPM_END_Y, rot_deg=0.0)

    return img.resize((BODY_OUT_SIZE, BODY_OUT_SIZE), Image.LANCZOS)


# ---------------- Livery 2: body_rotblau (#26 Rot / Blau — Photos 10, 12, 14) ----------------

def _paint_body_rotblau():
    # Base: Deep Rich Glossy Rosso Corsa (#AC0A0E — deep museum Ferrari crimson under AgX!)
    img = _make_base_paint_canvas((172.0, 10.0, 14.0), seed=4122, micro_amp=3.8)
    dr = ImageDraw.Draw(img)

    sky_blue = (53, 164, 224)    # Vivid Electric Sky-Blue (#35A4E0) matching Campagnolo wheels!
    crisp_white = (248, 248, 244)
    seam_col = (94, 8, 12)
    recess_col = (18, 8, 10)
    rivet_hi = (232, 154, 156)
    rivet_sh = (82, 6, 10)
    rivet_mid = (186, 46, 52)

    # 1. Panel shutlines & subtle micro-rivets (NO 2D painted louver bars — real 3D louvers in body.py!)
    _paint_body_panel_details(img, dr, seam_col, recess_col, rivet_hi, rivet_sh, rivet_mid, draw_strong_rivets=False)

    # 2. Vivid Electric Sky-Blue (#35A4E0) lower front chin-lip valence (FRONT y=0.06..0.195 + side wrap!)
    f0 = _front(-0.92, 0.195)
    f1 = _front(0.92, 0.060)
    dr.rectangle([min(f0[0], f1[0]), min(f0[1], f1[1]), max(f0[0], f1[0]), max(f0[1], f1[1])], fill=sky_blue)
    for side_fn in (_left, _right):
        chin_poly = [
            side_fn(2.12, 0.195),
            side_fn(1.94, 0.190),
            side_fn(1.78, 0.175),
            side_fn(1.65, 0.142),
            side_fn(1.65, 0.060),
            side_fn(2.12, 0.060),
        ]
        dr.polygon(chin_poly, fill=sky_blue)

    # 3. Crisp White-Bordered Sky-Blue Winged Aero Dart on V12 pushed-back B-pillar (z=-0.48..-0.88!)
    for side_fn in (_left, _right):
        dart_outer = [
            side_fn(-0.48, 0.800),
            side_fn(-0.88, 0.842),
            side_fn(-0.74, 0.800),
            side_fn(-0.88, 0.758),
        ]
        dart_inner = [
            side_fn(-0.54, 0.800),
            side_fn(-0.82, 0.828),
            side_fn(-0.71, 0.800),
            side_fn(-0.82, 0.772),
        ]
        dr.polygon(dart_outer, fill=crisp_white)
        dr.polygon(dart_inner, fill=sky_blue)

    for sx in (1.0, -1.0):
        # Aligned winged aero dart backup on TOP B-pillar sail panel (V12 pushed back to z=-0.48..-0.88!)
        tdart_outer = [
            _top(sx * 0.560, -0.48),
            _top(sx * 0.512, -0.88),
            _top(sx * 0.560, -0.74),
            _top(sx * 0.608, -0.88),
        ]
        tdart_inner = [
            _top(sx * 0.560, -0.54),
            _top(sx * 0.528, -0.82),
            _top(sx * 0.560, -0.71),
            _top(sx * 0.592, -0.82),
        ]
        dr.polygon(tdart_outer, fill=crisp_white)
        dr.polygon(tdart_inner, fill=sky_blue)

    # 4. Iconic Large Crisp White Circular Roundels with #26 + Vermilion-Orange Rim (bonhams_01 & Photos 11, 13!)
    roundel26 = _render_number_26_roundel()
    good_race = _render_good_race_diamond()
    scud_shield = _render_stallion_shield(variant="scuderia")

    # Front hood roundel cleanly centered between extractor (1.24) and nose tip (2.165)
    hx, hy = _top(0.0, 1.68)
    _paste_metric(img, roundel26, hx, hy, 0.56, 0.56, PPM_TOP_Z, PPM_TOP_X, rot_deg=90.0)

    # Right rear fender top roundel (TOP, x=-0.56, z=-1.68, upright from REAR -> rot=-90)
    dx, dy = _top(-0.56, -1.68)
    _paste_metric(img, roundel26, dx, dy, 0.40, 0.40, PPM_TOP_Z, PPM_TOP_X, rot_deg=-90.0)

    # Both doors & side flanks (V10 sleek beltline heights!)
    for side_fn in (_left, _right):
        # Large crisp white door roundel (dia=0.455 m, z=+0.02, y=0.402 m — centered on fuller V11 door!)
        px, py = side_fn(0.02, 0.402)
        _paste_metric(img, roundel26, px, py, 0.455, 0.455, PPM_SIDE_Z, PPM_SIDE_Y, rot_deg=0.0)
        dr.line([side_fn(0.28, 0.152), side_fn(-0.24, 0.152)], fill=(120, 116, 114), width=2)

        # Crisp white diamond GOOD RACE decal cleanly between door intake & rear wheel arch (z=-0.68, y=0.495 m!)
        gx, gy = side_fn(-0.68, 0.495)
        _paste_metric(img, good_race, gx, gy, 0.175, 0.088, PPM_SIDE_Z, PPM_SIDE_Y, rot_deg=0.0)

        # Yellow SCUDERIA stallion shield on front fenders ahead of door (z=+0.48, y=0.542 m)
        sx, sy = side_fn(0.48, 0.542)
        _paste_metric(img, scud_shield, sx, sy, 0.090, 0.116, PPM_SIDE_Z, PPM_SIDE_Y, rot_deg=0.0)

    # Left rear panel yellow SCUDERIA shield (REAR, x=+0.468, y=0.490 m)
    rsx, rsy = _rear(0.468, 0.490)
    _paste_metric(img, scud_shield, rsx, rsy, 0.112, 0.140, PPM_END_X, PPM_END_Y, rot_deg=0.0)

    return img.resize((BODY_OUT_SIZE, BODY_OUT_SIZE), Image.LANCZOS)


# ---------------- Livery 3: body_rot (Pure Museum Rosso Corsa — Ganz Rot) ----------------

def _paint_body_rot():
    # Base: Pure Museum-Grade Deep Glossy Rosso Corsa (#AC0A0E) — ZERO numbers, roundels, or stripes!
    img = _make_base_paint_canvas((172.0, 10.0, 14.0), seed=4123, micro_amp=3.8)
    dr = ImageDraw.Draw(img)

    seam_col = (94, 7, 11)
    recess_col = (18, 7, 9)
    rivet_hi = (232, 152, 154)
    rivet_sh = (82, 5, 9)
    rivet_mid = (188, 44, 50)

    # Crisp panel shutlines, recessed cooling louvers/gills & delicate micro-rivets
    _paint_body_panel_details(img, dr, seam_col, recess_col, rivet_hi, rivet_sh, rivet_mid, draw_strong_rivets=False)

    # Tiny authentic yellow stallion nose crest at front hood tip (TOP, z=+2.00, x=0, upright from FRONT)
    scud_shield = _render_stallion_shield(variant="scuderia")
    nx, ny = _top(0.0, 2.00)
    _paste_metric(img, scud_shield, nx, ny, 0.064, 0.082, PPM_TOP_Z, PPM_TOP_X, rot_deg=90.0)

    return img.resize((BODY_OUT_SIZE, BODY_OUT_SIZE), Image.LANCZOS)


# ---------------- Livery 4: body_rotweiss (#22 Rot / Weiß — White Roof, 1967 Le Mans!) ----------------

def _paint_body_rotweiss():
    # Base: Deep Rich Glossy Rosso Corsa (#AC0A0E) + Iconic Crisp Racing White Roof & Hood/Tail Center Stripe!
    img = _make_base_paint_canvas((172.0, 10.0, 14.0), seed=4124, micro_amp=3.8)
    dr = ImageDraw.Draw(img)

    white = (245, 244, 240)
    yellow_ov = (246, 206, 20)
    seam_col = (94, 8, 12)
    recess_col = (18, 8, 10)
    rivet_hi = (232, 154, 156)
    rivet_sh = (82, 6, 10)
    rivet_mid = (186, 46, 52)

    # 1. Iconic FULL WHITE ROOF & B-PILLAR TOP on TOP island stopping cleanly at rear Plexiglas rim (z = -0.835!)
    r0 = _top(0.56, -0.835)
    r1 = _top(-0.56, 0.44)
    dr.rectangle([min(r0[0], r1[0]), min(r0[1], r1[1]), max(r0[0], r1[0]), max(r0[1], r1[1])], fill=white)

    # White hood center stripe from cowl through extractor into #22 roundel + rear deck tail stripe!
    s_hw = 0.112
    f0 = _top(s_hw, 0.88)
    f1 = _top(-s_hw, 1.66)
    dr.rectangle([min(f0[0], f1[0]), min(f0[1], f1[1]), max(f0[0], f1[0]), max(f0[1], f1[1])], fill=white)
    b0 = _top(s_hw, -2.14)
    b1 = _top(-s_hw, -1.74)
    dr.rectangle([min(b0[0], b1[0]), min(b0[1], b1[1]), max(b0[0], b1[0]), max(b0[1], b1[1])], fill=white)

    # White roof cant-rail & B-pillar upper side wrap on LEFT & RIGHT islands (exact #22 V12 side transition!)
    for side_fn in (_left, _right):
        roof_side_poly = [
            side_fn( 0.42, 1.05),
            side_fn(-0.84, 1.05),
            side_fn(-0.84, 0.790),
            side_fn(-0.68, 0.725),
            side_fn(-0.50, 0.672),
            side_fn( 0.42, 0.672),
        ]
        dr.polygon(roof_side_poly, fill=white)

    # 2. Panel shutlines & subtle micro-rivets
    _paint_body_panel_details(img, dr, seam_col, recess_col, rivet_hi, rivet_sh, rivet_mid, draw_strong_rivets=False)

    # 3. High-res Vector Roundels (#22), De-Branded 'SCUDERIA CORSA' Script, Shields & Checkered Flag
    roundel22 = _render_number_22_roundel()
    scud_script = _render_scuderia_corsa_script()
    scud_shield = _render_stallion_shield(variant="scuderia")
    cat_left = _render_cat_flag_badge(facing_left=True)
    cat_right = _render_cat_flag_badge(facing_left=False)

    # Front hood white #22 roundel cleanly centered between extractor (1.24) and nose tip (2.165)!
    hx, hy = _top(0.0, 1.68)
    _paste_metric(img, roundel22, hx, hy, 0.56, 0.56, PPM_TOP_Z, PPM_TOP_X, rot_deg=90.0)
    nx, ny = _top(0.0, 1.88)
    _paste_metric(img, scud_shield, nx, ny, 0.044, 0.056, PPM_TOP_Z, PPM_TOP_X, rot_deg=90.0)

    # Rear right fender top white #22 roundel (TOP, x=-0.56, z=-1.68)
    dx, dy = _top(-0.56, -1.68)
    _paste_metric(img, roundel22, dx, dy, 0.42, 0.42, PPM_TOP_Z, PPM_TOP_X, rot_deg=-90.0)

    # Both doors & rear haunch flanks
    for side_fn, cat_stamp in ((_left, cat_left), (_right, cat_right)):
        px, py = side_fn(0.02, 0.402)
        _paste_metric(img, roundel22, px, py, 0.455, 0.455, PPM_SIDE_Z, PPM_SIDE_Y, rot_deg=0.0)

        # Bright yellow round side marker & yellow shield ahead of door
        ox, oy = side_fn(0.50, 0.535)
        rx_ov = 0.038 * PPM_SIDE_Z
        ry_ov = 0.032 * PPM_SIDE_Y
        dr.ellipse([ox - rx_ov, oy - ry_ov, ox + rx_ov, oy + ry_ov], fill=yellow_ov, outline=(190, 158, 16), width=3)
        sx, sy = side_fn(0.71, 0.475)
        _paste_metric(img, scud_shield, sx, sy, 0.072, 0.094, PPM_SIDE_Z, PPM_SIDE_Y, rot_deg=0.0)

        # Checkered flag badge behind door
        cx, cy = side_fn(-0.62, 0.480)
        _paste_metric(img, cat_stamp, cx, cy, 0.118, 0.064, PPM_SIDE_Z, PPM_SIDE_Y, rot_deg=0.0)

        # Bold italic white 'SCUDERIA CORSA' script cleanly ABOVE rear wheel arch on haunch flank (exact #22 ref!)
        tx, ty = side_fn(-1.32, 0.742)
        _paste_metric(img, scud_script, tx, ty, 0.56, 0.078, PPM_SIDE_Z, PPM_SIDE_Y, rot_deg=0.0)

    # Also paint white 'SCUDERIA CORSA' along outer rear fender top shoulder so high 3/4 views read it cleanly too!
    for sx, rot_s in ((1.0, 180.0), (-1.0, 0.0)):
        tsx, tsy = _top(sx * 0.805, -1.32)
        _paste_metric(img, scud_script, tsx, tsy, 0.58, 0.082, PPM_TOP_Z, PPM_TOP_X, rot_deg=rot_s)

    return img.resize((BODY_OUT_SIZE, BODY_OUT_SIZE), Image.LANCZOS)


# ---------------- Livery 5: body_rotgelb (#24 Rot / Gelb — Bold Yellow Center Stripe, 1967 Le Mans!) ----------------

def _paint_body_rotgelb():
    # Base: Deep Rich Glossy Rosso Corsa (#AC0A0E) + Iconic Full-Length Le Mans Racing Yellow Center Stripe!
    img = _make_base_paint_canvas((172.0, 10.0, 14.0), seed=4125, micro_amp=3.8)
    dr = ImageDraw.Draw(img)

    race_yellow = (236, 188, 12)  # Iconic vivid deep Le Mans gold-yellow (#ECBC0C — matches #24 studio refs!)
    yellow_ov = (246, 206, 20)
    seam_col = (94, 8, 12)
    recess_col = (18, 8, 10)
    rivet_hi = (232, 154, 156)
    rivet_sh = (82, 6, 10)
    rivet_mid = (186, 46, 52)

    # 1. Full-length bold racing yellow center stripe (|x| <= 0.122 m) across TOP, FRONT nose lip & REAR fascia!
    y_hw = 0.122
    t0 = _top(y_hw, -2.14)
    t1 = _top(-y_hw, 2.18)
    dr.rectangle([min(t0[0], t1[0]), min(t0[1], t1[1]), max(t0[0], t1[0]), max(t0[1], t1[1])], fill=race_yellow)

    # Front nose vertical brow wrap above radiator mouth (FRONT island)
    ff0 = _front(-y_hw, 0.44)
    ff1 = _front(y_hw, 0.14)
    dr.rectangle([min(ff0[0], ff1[0]), min(ff0[1], ff1[1]), max(ff0[0], ff1[0]), max(ff0[1], ff1[1])], fill=race_yellow)

    # Rear Kamm fascia vertical stripe above & below open spare-wheel bay (REAR island — exact #24 rear!)
    rr0 = _rear(y_hw, 0.80)
    rr1 = _rear(-y_hw, 0.12)
    dr.rectangle([min(rr0[0], rr1[0]), min(rr0[1], rr1[1]), max(rr0[0], rr1[0]), max(rr0[1], rr1[1])], fill=race_yellow)

    # 2. Panel shutlines & embossed micro-rivet rows
    _paint_body_panel_details(img, dr, seam_col, recess_col, rivet_hi, rivet_sh, rivet_mid, draw_strong_rivets=True)

    # 3. High-res Vector Roundels (#24), Scuderia Shield, Checkered Flag & 'PROVA MO-159' Rear Plate
    roundel24 = _render_number_24_roundel()
    scud_shield = _render_stallion_shield(variant="scuderia")
    cat_left = _render_cat_flag_badge(facing_left=True)
    cat_right = _render_cat_flag_badge(facing_left=False)
    prova_plate = _render_prova_plate()

    # Front hood white #24 roundel cleanly centered between extractor (1.24) and nose tip (2.165)!
    hx, hy = _top(0.0, 1.68)
    _paste_metric(img, roundel24, hx, hy, 0.56, 0.56, PPM_TOP_Z, PPM_TOP_X, rot_deg=90.0)
    nx, ny = _top(0.0, 1.82)
    _paste_metric(img, scud_shield, nx, ny, 0.044, 0.056, PPM_TOP_Z, PPM_TOP_X, rot_deg=90.0)

    # Rear right fender top white #24 roundel (TOP, x=-0.56, z=-1.68 — exact #24 rear 3/4!)
    dx, dy = _top(-0.56, -1.68)
    _paste_metric(img, roundel24, dx, dy, 0.42, 0.42, PPM_TOP_Z, PPM_TOP_X, rot_deg=-90.0)

    # Both doors & flanks
    for side_fn, cat_stamp in ((_left, cat_left), (_right, cat_right)):
        px, py = side_fn(0.02, 0.402)
        _paste_metric(img, roundel24, px, py, 0.455, 0.455, PPM_SIDE_Z, PPM_SIDE_Y, rot_deg=0.0)

        # Bright yellow round side marker & Scuderia shield ahead of door
        ox, oy = side_fn(0.50, 0.535)
        rx_ov = 0.038 * PPM_SIDE_Z
        ry_ov = 0.032 * PPM_SIDE_Y
        dr.ellipse([ox - rx_ov, oy - ry_ov, ox + rx_ov, oy + ry_ov], fill=yellow_ov, outline=(190, 158, 16), width=3)
        sx, sy = side_fn(0.71, 0.475)
        _paste_metric(img, scud_shield, sx, sy, 0.074, 0.096, PPM_SIDE_Z, PPM_SIDE_Y, rot_deg=0.0)

        # Checkered flag badge behind door
        cx, cy = side_fn(-0.62, 0.440)
        _paste_metric(img, cat_stamp, cx, cy, 0.118, 0.064, PPM_SIDE_Z, PPM_SIDE_Y, rot_deg=0.0)

    # Authentic white stenciled 'PROVA / MO-159' on right rear panel beside spare bay (REAR, x=-0.525, y=0.610!)
    prx, pry = _rear(-0.525, 0.610)
    _paste_metric(img, prova_plate, prx, pry, 0.195, 0.118, PPM_END_X, PPM_END_Y, rot_deg=0.0)

    return img.resize((BODY_OUT_SIZE, BODY_OUT_SIZE), Image.LANCZOS)


# ---------------- 2048x2048 4x4 Details PBR Tile Atlas (512x512 per tile!) ----------------

def _paint_details_atlas():
    """Render 2048x2048 4x4 PBR tile atlas matching spec.py's exact 16-tile contract:
      Row 0: (0,0) Brushed Aluminum     (1,0) Mirror Chrome       (2,0) Brass Velocity Stack (3,0) Cast Aluminum V12
      Row 1: (0,1) Satin Matte Black    (1,1) Crinkle-Red CamCov  (2,1) White Ceramic Exh.   (3,1) Stainless Wire Mesh
      Row 2: (0,2) Tan Stitched Leather (1,2) Fluted Headlamp     (2,2) Carello Red Lens     (3,2) Carello Amber Lens
      Row 3: (0,3) Deep Charcoal Void   (1,3) Spare Tire Rubber   (2,3) Red/Black Cord Seat  (3,3) Dark Radiator Core
    """
    A = 2048
    T = A // 4  # 512x512 per tile
    atlas = Image.new("RGB", (A, A), (24, 26, 30))

    def paste_tile(col, row, tile_img):
        atlas.paste(tile_img.convert("RGB"), (col * T, row * T))

    yy, xx = np.mgrid[0:T, 0:T].astype(np.float32)
    u = xx / T
    v = yy / T

    # --- (0,0) Brushed Directional Aluminum with subtle rivet-line edge ---
    n_base = spec.fbm_2d(T, T, (4, 16, 48), seed=101)
    streak = spec.fbm_2d(T, 32, (16, 48, 128), seed=102)
    streak = np.repeat(streak.mean(axis=1, keepdims=True), T, axis=1)
    fine_x = np.random.default_rng(103).normal(0.0, 1.0, (T, 64)).astype(np.float32)
    fine_x = np.asarray(
        Image.fromarray(np.clip((fine_x * 0.25 + 0.5) * 255, 0, 255).astype(np.uint8)).resize((T, T), Image.BILINEAR),
        dtype=np.float32,
    ) / 255.0 - 0.5
    sheen = 12.0 * np.sin(v * math.pi * 2.0 + 0.4)
    lum = 188.0 + 22.0 * (n_base - 0.5) + 28.0 * (streak - 0.5) + 20.0 * fine_x + sheen
    t00 = np.stack([
        np.clip(lum - 2.0, 0, 255),
        np.clip(lum, 0, 255),
        np.clip(lum + 5.0, 0, 255),
    ], axis=-1).astype(np.uint8)
    img00 = Image.fromarray(t00, "RGB")
    d00 = ImageDraw.Draw(img00)
    # Subtle machined aluminum rivet-line along top & bottom tile margin edges
    for ry in (36, T - 36):
        d00.line([(0, ry + 14 if ry < 100 else ry - 14), (T, ry + 14 if ry < 100 else ry - 14)], fill=(142, 146, 152), width=2)
        for rx in range(28, T, 56):
            _draw_rivet(d00, rx, ry, 5, (242, 245, 250), (112, 116, 124), (192, 196, 202))
    paste_tile(0, 0, img00)

    # --- (1,0) Bright Polished Mirror Chrome Gradient ---
    n_ch = spec.fbm_2d(T, T, (4, 12), seed=110)
    # Studio-environment multi-band chrome reflection gradient
    band = (
        228.0
        + 28.0 * np.exp(-((v - 0.22) / 0.14) ** 2)
        - 62.0 * np.exp(-((v - 0.52) / 0.08) ** 2)
        + 22.0 * np.exp(-((v - 0.72) / 0.13) ** 2)
        - 22.0 * np.exp(-((v - 0.90) / 0.10) ** 2)
        + 10.0 * np.sin(u * math.pi * 2.0)
        + 8.0 * (n_ch - 0.5)
    )
    t10 = np.stack([
        np.clip(band - 2.0, 0, 255),
        np.clip(band + 1.0, 0, 255),
        np.clip(band + 7.0, 0, 255),
    ], axis=-1).astype(np.uint8)
    paste_tile(1, 0, Image.fromarray(t10, "RGB"))

    # --- (2,0) Gleaming Spun Brass / Gold Velocity-Stack Metallic ---
    n_br = spec.fbm_2d(T, T, (6, 24), seed=120)
    lathe = np.sin(v * math.pi * 110.0) * 6.0 + np.sin(v * math.pi * 38.0) * 4.0
    spec_band = (
        1.0
        + 0.26 * np.exp(-((u - 0.28) / 0.14) ** 2)
        - 0.28 * np.exp(-((u - 0.68) / 0.16) ** 2)
        + 0.14 * np.exp(-((u - 0.88) / 0.10) ** 2)
    )
    r_b = (206.0 * spec_band + 18.0 * (n_br - 0.5) + lathe)
    g_b = (162.0 * spec_band + 14.0 * (n_br - 0.5) + lathe * 0.85)
    b_b = (56.0 * spec_band + 10.0 * (n_br - 0.5) + lathe * 0.45)
    t20 = np.stack([np.clip(r_b, 0, 255), np.clip(g_b, 0, 255), np.clip(b_b, 0, 255)], axis=-1).astype(np.uint8)
    paste_tile(2, 0, Image.fromarray(t20, "RGB"))

    # --- (3,0) Dark Oil-Weathered Sand-Cast Aluminum (#6A6E75 — Weber Carbs, V12 Heads & Manifold!) ---
    n_ca1 = spec.fbm_2d(T, T, (6, 20, 64), seed=130)
    n_ca2 = spec.fbm_2d(T, T, (32, 96, 192), seed=132)
    n_oil = spec.fbm_2d(T, T, (4, 12), seed=133)
    gran = np.random.default_rng(131).normal(0.0, 1.0, (T, T)).astype(np.float32)
    pit = np.clip(gran, -2.5, 2.5) * 8.5
    # Mottled dark sand-cast gunmetal-grey (#6A6E75 = 106, 110, 117) with oil-stained casting depth
    oil_stain = np.clip((n_oil - 0.52) * 2.2, 0.0, 1.0)
    cast_base = 106.0 + 32.0 * (n_ca1 - 0.5) + 18.0 * (n_ca2 - 0.5) + pit - 22.0 * oil_stain
    t30 = np.stack([
        np.clip(cast_base + 1.5 * oil_stain, 44, 162),
        np.clip(cast_base + 4.0 - 1.5 * oil_stain, 46, 166),
        np.clip(cast_base + 11.0 - 6.0 * oil_stain, 50, 174),
    ], axis=-1).astype(np.uint8)
    paste_tile(3, 0, Image.fromarray(t30, "RGB"))

    # --- (0,1) Satin Matte Black Anodized Metal ---
    n_bk = spec.fbm_2d(T, T, (16, 48, 128), seed=140)
    bead = np.random.default_rng(141).normal(0.0, 2.2, (T, T)).astype(np.float32)
    bk = 26.0 + 11.0 * (n_bk - 0.5) + bead
    t01 = np.stack([np.clip(bk, 8, 60), np.clip(bk + 1.0, 9, 62), np.clip(bk + 3.5, 11, 66)], axis=-1).astype(np.uint8)
    paste_tile(0, 1, Image.fromarray(t01, "RGB"))

    # --- (1,1) Authentic Testa-Rossa Crinkle-Red Crackle-Enamel Cam Cover! (#B81218 + fine dark stipple!) ---
    cr1 = spec.fbm_2d(T, T, (16, 48, 128), seed=150)
    cr2 = spec.fbm_2d(T, T, (32, 96, 192), seed=151)
    stipple = np.random.default_rng(152).normal(0.0, 1.0, (T, T)).astype(np.float32)
    # Sharp crackle ridge folds + fine dark enamel stipple pits
    wrinkle = 1.0 - np.abs(cr1 * 2.0 - 1.0)
    pebble = 1.0 - np.abs(cr2 * 2.0 - 1.0)
    height = 0.54 * (wrinkle ** 1.45) + 0.32 * (pebble ** 1.25) + 0.14 * np.clip(stipple * 0.32 + 0.5, 0.0, 1.0)
    # Crisp directional micro-bump lighting + deep burgundy recessed stipple pits
    gx = np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)
    gy = np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)
    lit = np.clip((gx + gy) * 3.1, -0.55, 0.60)
    pit_dark = np.clip(-stipple - 0.65, 0.0, 2.0) * 18.0
    # Rich saturated metallic Colombo V12 crimson base (#B81218 = 184, 18, 24)
    r_cr = 184.0 + 46.0 * (height - 0.5) + 58.0 * lit - pit_dark * 1.4
    g_cr = 18.0 + 10.0 * (height - 0.5) + 20.0 * np.maximum(lit, 0.0) - pit_dark * 0.4
    b_cr = 24.0 + 12.0 * (height - 0.5) + 22.0 * np.maximum(lit, 0.0) - pit_dark * 0.4
    t11 = np.stack([np.clip(r_cr, 42, 242), np.clip(g_cr, 4, 58), np.clip(b_cr, 6, 68)], axis=-1).astype(np.uint8)
    paste_tile(1, 1, Image.fromarray(t11, "RGB"))

    # --- (2,1) Authentic Off-White Ceramic-Coated Racing Exhaust Paint (#E8E5DC + Heat Patina!) ---
    n_cer = spec.fbm_2d(T, T, (8, 32, 96), seed=160)
    grain_c = np.random.default_rng(161).normal(0.0, 2.8, (T, T)).astype(np.float32)
    # Subtle warm heat patina gradient along pipe length (v)
    heat = np.clip((v - 0.45) * 1.4, 0.0, 1.0) ** 1.5
    soot = np.exp(-((v - 0.96) / 0.08) ** 2)
    r_ce = 232.0 + 12.0 * (n_cer - 0.5) + grain_c - 10.0 * heat - 36.0 * soot
    g_ce = 229.0 + 12.0 * (n_cer - 0.5) + grain_c - 18.0 * heat - 40.0 * soot
    b_ce = 220.0 + 11.0 * (n_cer - 0.5) + grain_c - 30.0 * heat - 44.0 * soot
    t21 = np.stack([np.clip(r_ce, 80, 250), np.clip(g_ce, 76, 248), np.clip(b_ce, 70, 242)], axis=-1).astype(np.uint8)
    paste_tile(2, 1, Image.fromarray(t21, "RGB"))

    # --- (3,1) Ultra-Crisp Dark-Backed Woven Stainless Steel Diamond Wire Mesh (Photo 4 Rear Grilles!) ---
    # Deep dark charcoal cavities (#16181C) with fine crisp brushed-steel (#C8CED6) diamond grid wires
    pitch = 20.0
    d1 = (xx + yy) / pitch
    d2 = (xx - yy) / pitch
    f1 = np.abs((d1 - np.floor(d1)) - 0.5) * 2.0  # 0 at wire centerline, 1 at center of dark hole
    f2 = np.abs((d2 - np.floor(d2)) - 0.5) * 2.0
    wire_r = 0.185  # Fine crisp metallic wire grid leaving wide, dark open diamond cavities!
    w1_mask = np.clip((wire_r - f1) / 0.065 + 0.5, 0.0, 1.0)
    w2_mask = np.clip((wire_r - f2) / 0.065 + 0.5, 0.0, 1.0)
    # Cylindrical 3D brushed-steel highlight across each fine wire (#C8CED6 peak)
    cyl1 = np.sqrt(np.clip(1.0 - (f1 / max(wire_r, 1e-4)) ** 2, 0.0, 1.0))
    cyl2 = np.sqrt(np.clip(1.0 - (f2 / max(wire_r, 1e-4)) ** 2, 0.0, 1.0))
    parity = (np.floor(d1).astype(np.int32) + np.floor(d2).astype(np.int32)) & 1
    w1_over = parity == 0
    lum1 = 82.0 + 124.0 * cyl1 * (0.93 + 0.07 * np.sin(d2 * math.pi))
    lum2 = 78.0 + 120.0 * cyl2 * (0.93 + 0.07 * np.sin(d1 * math.pi))
    wire_lum = np.where(
        (w1_mask > 0.1) & (w2_mask > 0.1),
        np.where(w1_over, lum1, lum2),
        np.where(w1_mask >= w2_mask, lum1, lum2),
    )
    mesh_cov = np.maximum(w1_mask, w2_mask)
    # Deep dark charcoal cavity (#16181C -> darker core inside hole center for authentic perforated depth)
    hole_core = np.clip(np.minimum(f1, f2), 0.0, 1.0)
    bg_void = 22.0 - 9.0 * hole_core + 3.0 * spec.fbm_2d(T, T, (8, 24), seed=170)
    m_r = bg_void * (1.0 - mesh_cov) + (wire_lum - 3.0) * mesh_cov
    m_g = (bg_void + 2.0) * (1.0 - mesh_cov) + (wire_lum + 2.0) * mesh_cov
    m_b = (bg_void + 6.0) * (1.0 - mesh_cov) + (wire_lum + 9.0) * mesh_cov
    t31 = np.stack([np.clip(m_r, 0, 255), np.clip(m_g, 0, 255), np.clip(m_b, 0, 255)], axis=-1).astype(np.uint8)
    paste_tile(3, 1, Image.fromarray(t31, "RGB"))

    # --- (0,2) Rich Warm Tan Stitched Leather (Rear Hold-Down Straps — Photo 5!) ---
    n_l1 = spec.fbm_2d(T, T, (8, 24, 64), seed=180)
    n_l2 = spec.fbm_2d(T, T, (48, 128), seed=181)
    edge_burn = np.exp(-((u - 0.0) / 0.09) ** 2) + np.exp(-((u - 1.0) / 0.09) ** 2)
    r_lt = 152.0 + 26.0 * (n_l1 - 0.5) + 14.0 * (n_l2 - 0.5) - 46.0 * edge_burn
    g_lt = 86.0 + 18.0 * (n_l1 - 0.5) + 9.0 * (n_l2 - 0.5) - 32.0 * edge_burn
    b_lt = 44.0 + 11.0 * (n_l1 - 0.5) + 6.0 * (n_l2 - 0.5) - 20.0 * edge_burn
    t02 = np.stack([np.clip(r_lt, 24, 210), np.clip(g_lt, 14, 145), np.clip(b_lt, 8, 90)], axis=-1).astype(np.uint8)
    img02 = Image.fromarray(t02, "RGB")
    d02 = ImageDraw.Draw(img02)
    # Crisp waxed cream-linen saddle stitching down both strap edges
    for sx_st in (56, T - 56):
        d02.line([(sx_st, 0), (sx_st, T)], fill=(86, 44, 20), width=4)
        for sy_st in range(12, T, 28):
            d02.ellipse([sx_st - 3, sy_st - 3, sx_st + 3, sy_st + 3], fill=(58, 28, 12))
            d02.line([(sx_st, sy_st + 2), (sx_st, sy_st + 17)], fill=(236, 218, 182), width=4)
    paste_tile(0, 2, img02)

    # --- (1,2) Radial Fluted Crystal Glass & Concentric Chrome Headlamp Reflector Lens! ---
    cx, cy = T * 0.5, T * 0.5
    dx = (xx - cx) / (T * 0.48)
    dy = (yy - cy) / (T * 0.48)
    rad = np.hypot(dx, dy)
    ang = np.arctan2(dy, dx)
    # Parabolic silver-chrome optical bowl + subtle concentric Fresnel rings + radial crystal Carello flutes
    bowl = 206.0 + 44.0 * np.exp(-((rad) / 0.44) ** 2) - 42.0 * np.clip(rad - 0.74, 0.0, 0.5)
    fresnel = 10.0 * np.sin(rad * math.pi * 20.0) * (rad < 0.90)
    rad_flute = 11.0 * np.sin(ang * 32.0) * np.clip((rad - 0.26) * 2.4, 0.0, 1.0) * (rad < 0.90)
    vert_flute = 6.5 * np.sin(dx * math.pi * 14.0) * (rad < 0.88)
    bulb = 36.0 * np.exp(-((rad) / 0.17) ** 2)
    spec_glint = 42.0 * np.exp(-(((dx + 0.24) ** 2 + (dy + 0.24) ** 2) / 0.042))
    hl_r = bowl + fresnel + rad_flute + vert_flute + bulb * 1.15 + spec_glint
    hl_g = bowl + fresnel + rad_flute + vert_flute + bulb * 1.05 + spec_glint
    hl_b = bowl + 6.0 + fresnel + rad_flute + vert_flute + bulb * 0.78 + spec_glint
    # Dark outer housing ring outside chrome bezel
    bezel = (rad >= 0.91) & (rad <= 0.99)
    hl_r = np.where(bezel, 218.0 + 28.0 * np.cos(ang + 0.8), hl_r)
    hl_g = np.where(bezel, 222.0 + 28.0 * np.cos(ang + 0.8), hl_g)
    hl_b = np.where(bezel, 228.0 + 28.0 * np.cos(ang + 0.8), hl_b)
    t12 = np.stack([np.clip(hl_r, 40, 255), np.clip(hl_g, 42, 255), np.clip(hl_b, 46, 255)], axis=-1).astype(np.uint8)
    paste_tile(1, 2, Image.fromarray(t12, "RGB"))

    # --- (2,2) Deep Ferrari Ruby-Red Concentric-Grooved Carello Taillight Lens! (Photo 5 & #0854!) ---
    grooves = np.sin(rad * math.pi * 26.0)
    prism = np.sin(dx * math.pi * 38.0) * np.sin(dy * math.pi * 38.0)
    cat_eye = (rad > 0.26) & (rad < 0.66)
    center_glow = np.exp(-((rad) / 0.34) ** 2)
    glint_tl = np.exp(-(((dx + 0.26) ** 2 + (dy + 0.28) ** 2) / 0.024))
    rim_dark = np.clip((rad - 0.72) * 3.8, 0.0, 1.0)
    tl_r = 162.0 + 72.0 * center_glow + 24.0 * grooves + 16.0 * prism * cat_eye - 92.0 * rim_dark + 58.0 * glint_tl
    tl_g = 6.0 + 22.0 * (center_glow ** 1.8) + 8.0 * np.maximum(grooves, 0.0) + 6.0 * np.maximum(prism, 0.0) * cat_eye + 72.0 * glint_tl
    tl_b = 8.0 + 12.0 * (center_glow ** 2.0) + 4.0 * np.maximum(grooves, 0.0) + 65.0 * glint_tl
    # Thin bright chrome outer bezel rim
    tl_r = np.where(bezel, 206.0 + 34.0 * np.cos(ang + 0.7), tl_r)
    tl_g = np.where(bezel, 210.0 + 34.0 * np.cos(ang + 0.7), tl_g)
    tl_b = np.where(bezel, 216.0 + 34.0 * np.cos(ang + 0.7), tl_b)
    t22 = np.stack([np.clip(tl_r, 18, 255), np.clip(tl_g, 2, 240), np.clip(tl_b, 2, 240)], axis=-1).astype(np.uint8)
    paste_tile(2, 2, Image.fromarray(t22, "RGB"))

    # --- (3,2) Deep Amber-Ruby Concentric-Grooved Carello Turn Indicator Lens! ---
    am_r = 205.0 + 42.0 * center_glow + 22.0 * grooves + 14.0 * prism * cat_eye - 78.0 * rim_dark + 50.0 * glint_tl
    am_g = 78.0 + 62.0 * center_glow + 20.0 * grooves + 12.0 * prism * cat_eye - 48.0 * rim_dark + 68.0 * glint_tl
    am_b = 6.0 + 22.0 * (center_glow ** 2.0) + 6.0 * np.maximum(grooves, 0.0) + 60.0 * glint_tl
    am_r = np.where(bezel, 206.0 + 34.0 * np.cos(ang + 0.7), am_r)
    am_g = np.where(bezel, 210.0 + 34.0 * np.cos(ang + 0.7), am_g)
    am_b = np.where(bezel, 216.0 + 34.0 * np.cos(ang + 0.7), am_b)
    t32 = np.stack([np.clip(am_r, 32, 255), np.clip(am_g, 16, 252), np.clip(am_b, 4, 240)], axis=-1).astype(np.uint8)
    paste_tile(3, 2, Image.fromarray(t32, "RGB"))

    # --- (0,3) Deep Charcoal / Black Shadowed Void ---
    n_vd = spec.fbm_2d(T, T, (8, 32), seed=190)
    vd = 9.0 + 4.0 * n_vd
    t03 = np.stack([vd, vd + 0.5, vd + 1.8], axis=-1).astype(np.uint8)
    paste_tile(0, 3, Image.fromarray(t03, "RGB"))

    # --- (1,3) Vintage Racing Spare-Tire Black Rubber Tread / Sidewall (Photo 5!) ---
    n_rb = spec.fbm_2d(T, T, (16, 64, 160), seed=200)
    rb = 28.0 + 12.0 * (n_rb - 0.5)
    # 5 longitudinal 1967 racing tread grooves
    groove_mask = np.zeros((T, T), dtype=np.float32)
    for gx_c in (0.14, 0.32, 0.50, 0.68, 0.86):
        groove_mask = np.maximum(groove_mask, np.exp(-(((u - gx_c) / 0.016) ** 2)))
    # Diagonal vintage sipes across tread ribs
    sipe_ph = np.sin((v * 34.0 + np.abs(u - 0.5) * 14.0) * math.pi)
    sipe = np.clip((sipe_ph - 0.84) / 0.12, 0.0, 1.0) * (1.0 - groove_mask)
    tr_lum = rb * (1.0 - 0.65 * groove_mask - 0.35 * sipe)
    t13 = np.stack([np.clip(tr_lum, 6, 60), np.clip(tr_lum + 0.8, 7, 62), np.clip(tr_lum + 2.2, 8, 65)], axis=-1).astype(np.uint8)
    paste_tile(1, 3, Image.fromarray(t13, "RGB"))

    # --- (2,3) Ribbed Crimson-Red & Black Woven Corduroy Seat Fabric! ---
    n_fb = spec.fbm_2d(T, T, (16, 64, 160), seed=210)
    # Fine vertical corduroy wales (72 ribs across tile) + broad horizontal pleated bolsters (8 pleats)
    wale = 0.5 + 0.5 * np.cos(u * math.pi * 144.0)
    pleat = 1.0 - np.exp(-((np.abs(((v * 8.0) % 1.0) - 0.5) - 0.5) / 0.065) ** 2)
    weave = 0.5 + 0.5 * np.sin(v * math.pi * 220.0) * np.sin(u * math.pi * 144.0)
    velvet = (0.48 + 0.52 * (wale ** 0.7)) * (0.28 + 0.72 * pleat)
    # Crimson-red crests with deep black-crimson corduroy valleys
    r_cd = (178.0 * velvet + 22.0 * (n_fb - 0.5) + 10.0 * (weave - 0.5))
    g_cd = (22.0 * velvet + 5.0 * (n_fb - 0.5))
    b_cd = (26.0 * velvet + 6.0 * (n_fb - 0.5))
    t23 = np.stack([np.clip(r_cd, 14, 215), np.clip(g_cd, 4, 52), np.clip(b_cd, 5, 58)], axis=-1).astype(np.uint8)
    paste_tile(2, 3, Image.fromarray(t23, "RGB"))

    # --- (3,3) Fine Dark Finned Aluminum Radiator Core! ---
    # Dense horizontal cooling fins + vertical coolant tubes + subtle zig-zag micro-corrugation
    fin_y = np.abs(((yy / 8.0) % 1.0) - 0.5) * 2.0
    fin_mask = np.clip((0.28 - fin_y) / 0.12 + 0.5, 0.0, 1.0)
    zig = np.abs(((xx / 10.0 + np.floor(yy / 8.0) * 0.5) % 1.0) - 0.5) * 2.0
    zig_mask = np.clip((0.18 - zig) / 0.10 + 0.5, 0.0, 1.0) * (1.0 - fin_mask)
    tube_x = np.abs(((xx / 36.0) % 1.0) - 0.5) * 2.0
    tube_mask = np.clip((0.14 - tube_x) / 0.06 + 0.5, 0.0, 1.0)
    n_rd = spec.fbm_2d(T, T, (8, 32), seed=220)
    rd_lum = (
        10.0
        + 48.0 * fin_mask * (0.85 + 0.30 * n_rd)
        + 28.0 * zig_mask
        + 26.0 * tube_mask * (1.0 - 0.4 * fin_mask)
    )
    t33 = np.stack([
        np.clip(rd_lum - 1.0, 6, 120),
        np.clip(rd_lum + 1.0, 7, 125),
        np.clip(rd_lum + 5.0, 9, 134),
    ], axis=-1).astype(np.uint8)
    paste_tile(3, 3, Image.fromarray(t33, "RGB"))

    return atlas


# ---------------- 1024x1024 RGBA Glass + Riveted Window Frame Texture ----------------

def _paint_glass_texture():
    """Render 1024x1024 RGBA slightly green-blue tinted automotive Perspex acrylic (alpha ~ 38)
    with translucent studio reflection sheen, crisp dark rubber gasket border, and riveted aluminum frame."""
    S = 1024
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    u = xx / S
    v = yy / S

    # Soft diagonal automotive Perspex sky reflection sheen
    diag = (u * 0.72 + v * 0.69)
    sheen = (
        0.55 * np.exp(-((diag - 0.36) / 0.13) ** 2)
        + 0.32 * np.exp(-((diag - 0.78) / 0.16) ** 2)
    )
    # Subtle edge Fresnel darkening near window frame perimeter
    edge_d = np.minimum(np.minimum(u, 1.0 - u), np.minimum(v, 1.0 - v))
    fresnel = np.exp(-((edge_d) / 0.085) ** 2)

    r = 192.0 + 36.0 * sheen - 24.0 * fresnel
    g = 218.0 + 26.0 * sheen - 22.0 * fresnel
    b = 224.0 + 24.0 * sheen - 18.0 * fresnel
    a = 35.0 + 16.0 * sheen + 22.0 * fresnel  # Clean ~38 mean alpha across glass field!

    rgba = np.stack([
        np.clip(r, 0, 255),
        np.clip(g, 0, 255),
        np.clip(b, 0, 255),
        np.clip(a, 0, 255),
    ], axis=-1).astype(np.uint8)

    img = Image.fromarray(rgba, "RGBA")
    dr = ImageDraw.Draw(img)

    # Outer crisp dark EPDM rubber window gasket border
    dr.rectangle([0, 0, S - 1, S - 1], outline=(18, 20, 24, 236), width=16)
    # Inner slim anodized aluminum Plexiglas retaining bezel strip
    dr.rectangle([16, 16, S - 17, S - 17], outline=(176, 182, 190, 212), width=7)
    dr.rectangle([23, 23, S - 24, S - 24], outline=(42, 46, 52, 180), width=2)

    # Tiny authentic flush aluminum rivets along the Perspex frame perimeter (Photos 6 & 8!)
    step = 48
    for pos in range(36, S - 35, step):
        for rx, ry in ((pos, 19), (pos, S - 20), (19, pos), (S - 20, pos)):
            dr.ellipse([rx - 3, ry - 3, rx + 3, ry + 3], fill=(92, 98, 106, 230))
            dr.ellipse([rx - 2, ry - 2, rx + 2, ry + 2], fill=(234, 238, 244, 238))

    return img


# ---------------- Public API ----------------

def _save_webp_and_png(pil_img, webp_path, png_path, quality=92, alpha=False):
    os.makedirs(os.path.dirname(os.path.abspath(webp_path)), exist_ok=True)
    os.makedirs(os.path.dirname(os.path.abspath(png_path)), exist_ok=True)
    mode = "RGBA" if alpha else "RGB"
    out_im = pil_img.convert(mode)
    out_im.save(webp_path, "WEBP", quality=quality, method=6)
    out_im.save(png_path, "PNG")


def generate_all_textures(out_dir, tmp_dir):
    """Generate and save ALL 5 Ferrari 412P textures as WebP (out_dir) and lossless PNG (tmp_dir).

    Returns (tex_files_dict, tmp_png_dict) keyed by:
      'body_weissblau', 'body_rotblau', 'body_rot', 'details', 'glass'.
    """
    os.makedirs(out_dir, exist_ok=True)
    os.makedirs(tmp_dir, exist_ok=True)

    builders = [
        ("body_weissblau", _paint_body_weissblau, 92, False),
        ("body_rotblau",   _paint_body_rotblau,   92, False),
        ("body_rotweiss",  _paint_body_rotweiss,  92, False),
        ("body_rotgelb",   _paint_body_rotgelb,   92, False),
        ("body_rot",       _paint_body_rot,       92, False),
        ("details",        _paint_details_atlas,  90, False),
        ("glass",          _paint_glass_texture,  90, True),
    ]

    tex_files_dict = {}
    tmp_png_dict = {}

    for key, fn, qual, has_alpha in builders:
        fname = spec.TEX_FILES[key]
        webp_path = os.path.join(out_dir, fname)
        png_path = os.path.join(tmp_dir, f"{key}.png")
        img = fn()
        _save_webp_and_png(img, webp_path, png_path, quality=qual, alpha=has_alpha)
        tex_files_dict[key] = fname
        tmp_png_dict[key] = png_path

    return tex_files_dict, tmp_png_dict
