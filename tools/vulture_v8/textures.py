#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""AAA 2x-supersampled procedural PBR liveries, 4x4 details atlas, and glass textures
for the 100% original AGPL-3.0 Eigenbau of the Vulture V8 GT3 (img/autos/vulture_v8/).

Generates 5 textures (WebP in out_dir + lossless PNG in tmp_dir for Cycles):
  1. body_gelbschwarz -> c8r_livree_gelbschwarz.webp (2048x2048, 2x SS from 4096x4096 — #81 Obsidian & Faceted Metallic Gold)
  2. body_schwarzgelb -> c8r_livree_schwarzgelb.webp (2048x2048, 2x SS from 4096x4096 — #82 Inverted Obsidian & Electric Yellow)
  3. body_weissrot    -> c8r_livree_weissrot.webp    (2048x2048, 2x SS from 4096x4096 — #24 Pearl White, Crimson & Carbon)
  4. details          -> vulture_v8_details.webp     (2048x2048 4x4 PBR tile atlas, 512x512 per tile)
  5. glass            -> vulture_v8_glass.webp       (1024x1024 RGBA smoked polycarbonate + ceramic frit + VULTURE sunstrip)

Every coordinate uses spec.py's exact 5-island + swatch right-handed non-overlapping UV layout,
3D world-space faceted paint continuity across all 5 islands (ZERO seam mismatches, ZERO mirrored text),
and 100% brand-free OmegaSim motorsport graphics (Solangol, Vulture, Westwind, Rec Play, NRG Motion,
Apex Tyres, Skylinevents, ignition, Omega Oils, Cloudspark, Rowa, Omega 1, Franelli, DXL).
"""
import math
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

try:
    from . import spec
except ImportError:
    import spec


# ---------------- Supersampling & Exact Island Metric Constants ----------------
BODY_OUT_SIZE = 2048
SS = 2
BODY_SS_SIZE = BODY_OUT_SIZE * SS  # 4096x4096 supersampled master canvas

# Exact pixels-per-meter on the 4096x4096 supersampled canvas (derived directly from spec.py!)
PPM_TOP_Z = (1600.0 / 4.70) * SS    # 680.851 px/m along +Z (+px)
PPM_TOP_X = (720.0 / 2.04) * SS     # 705.882 px/m along -X (+py)
PPM_SIDE_Z = (1600.0 / 4.70) * SS   # 680.851 px/m along +-Z (+px)
PPM_SIDE_Y = (380.0 / 1.18) * SS    # 644.068 px/m along -Y (+py)
PPM_END_X = (740.0 / 2.04) * SS     # 725.490 px/m along X (REAR/FRONT)
PPM_END_Y = (376.0 / 0.98) * SS     # 767.347 px/m along Y (REAR/FRONT)

# Island padded pixel boxes on 4096x4096 canvas (generous bleed without touching neighbors!)
_PAD = 30  # 15px in 2048 space (gaps between islands are 80..96px in 4096 space!)
ISLAND_BOXES_SS = {
    "TOP":    (64 - _PAD,   64 - _PAD,   3264 + _PAD, 1504 + _PAD),
    "LEFT":   (64 - _PAD,   1584 - _PAD, 3264 + _PAD, 2344 + _PAD),
    "RIGHT":  (64 - _PAD,   2424 - _PAD, 3264 + _PAD, 3184 + _PAD),
    "REAR":   (64 - _PAD,   3280 - _PAD, 1544 + _PAD, 4032 + _PAD),
    "FRONT":  (1640 - _PAD, 3280 - _PAD, 3120 + _PAD, 4032 + _PAD),
    "SWATCH": (3360 - _PAD, 64 - _PAD,   4032 + _PAD, 4032 + _PAD),
}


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


# ---------------- Font & Metric Stamp Compositing Utilities ----------------

_FONT_DIRS = [
    r"C:\Windows\Fonts",
    "/usr/share/fonts/truetype/dejavu",
    "/usr/share/fonts/truetype/liberation",
]

_FONT_CACHE = {}


def _load_font(candidates, size):
    size = max(8, int(round(size)))
    key = (tuple(candidates), size)
    if key in _FONT_CACHE:
        return _FONT_CACHE[key]
    for name in candidates:
        for d in _FONT_DIRS:
            p = os.path.join(d, name)
            if os.path.isfile(p):
                try:
                    f = ImageFont.truetype(p, size)
                    _FONT_CACHE[key] = f
                    return f
                except Exception:
                    pass
    try:
        f = ImageFont.load_default(size=size)
    except TypeError:
        f = ImageFont.load_default()
    _FONT_CACHE[key] = f
    return f


FONT_BLACK = ("ariblk.ttf", "impact.ttf", "arialbd.ttf", "DejaVuSans-Bold.ttf")
FONT_BOLD = ("arialbd.ttf", "segoeuib.ttf", "bahnschrift.ttf", "DejaVuSans-Bold.ttf")
FONT_BOLD_ITALIC = ("arialbi.ttf", "framdit.ttf", "segoeuiz.ttf", "verdanaz.ttf", "DejaVuSans-BoldOblique.ttf")
FONT_CONDENSED = ("impact.ttf", "bahnschrift.ttf", "framd.ttf", "arialbd.ttf", "DejaVuSans-Bold.ttf")
FONT_CLEAN = ("bahnschrift.ttf", "segoeuib.ttf", "trebucbd.ttf", "arialbd.ttf", "DejaVuSans-Bold.ttf")
FONT_REG = ("segoeuib.ttf", "arial.ttf", "DejaVuSans.ttf")


def _draw_text_centered(draw, cx, cy, text, font, fill, stroke_w=0, stroke_fill=None):
    bbox = draw.textbbox((0, 0), text, font=font, stroke_width=stroke_w)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    x = cx - tw * 0.5 - bbox[0]
    y = cy - th * 0.5 - bbox[1]
    if stroke_w > 0 and stroke_fill is not None:
        draw.text((x, y), text, font=font, fill=fill, stroke_width=stroke_w, stroke_fill=stroke_fill)
    else:
        draw.text((x, y), text, font=font, fill=fill)


def _draw_tracked_text(draw, cx, cy, text, font, fill, tracking=0.0, stroke_w=0, stroke_fill=None):
    """Draw horizontally letter-spaced text centered at (cx, cy)."""
    chars = list(text)
    if not chars:
        return
    widths = []
    min_top = 1e9
    max_bot = -1e9
    for ch in chars:
        bb = draw.textbbox((0, 0), ch, font=font, stroke_width=stroke_w)
        w = max(4.0, (bb[2] - bb[0]) if ch != " " else font.size * 0.35)
        widths.append((w, bb[0]))
        if ch != " ":
            min_top = min(min_top, bb[1])
            max_bot = max(max_bot, bb[3])
    if min_top > max_bot:
        min_top, max_bot = 0.0, float(font.size)
    total_w = sum(w for w, _ in widths) + tracking * max(0, len(chars) - 1)
    cur_x = cx - total_w * 0.5
    base_y = cy - (min_top + max_bot) * 0.5
    for (ch, (w, xoff)) in zip(chars, widths):
        if ch != " ":
            if stroke_w > 0 and stroke_fill is not None:
                draw.text((cur_x - xoff, base_y), ch, font=font, fill=fill,
                          stroke_width=stroke_w, stroke_fill=stroke_fill)
            else:
                draw.text((cur_x - xoff, base_y), ch, font=font, fill=fill)
        cur_x += w + tracking


def _shear_rgba(img, shear_x=-0.20):
    """Apply clean horizontal italic shear to an RGBA stamp without clipping."""
    w, h = img.size
    pad = int(abs(shear_x) * h) + 12
    nw = w + pad * 2
    canvas = Image.new("RGBA", (nw, h), (0, 0, 0, 0))
    canvas.paste(img, (pad, 0))
    # Affine maps output (x, y) -> input (x + shear_x*(y - h/2), y)
    x_shift = -shear_x * (h * 0.5)
    sheared = canvas.transform(
        (nw, h),
        Image.AFFINE,
        (1.0, shear_x, x_shift, 0.0, 1.0, 0.0),
        resample=Image.BICUBIC,
    )
    bbox = sheared.getbbox()
    if bbox is not None:
        m = 4
        return sheared.crop((max(0, bbox[0] - m), max(0, bbox[1] - m),
                             min(nw, bbox[2] + m), min(h, bbox[3] + m)))
    return sheared


def _paste_metric(base_img, stamp_rgba, cx_px, cy_px, w_m, h_m, ppm_x, ppm_y, rot_deg=0.0):
    """Paste an RGBA graphic onto base_img with exact physical meter proportions.

    rot_deg =   0: upright as-is (LEFT, RIGHT, REAR, FRONT; or TOP viewed from RIGHT -X)
    rot_deg = +90: 90 deg CCW -> upright on TOP when viewed from FRONT (+Z)
    rot_deg = -90: 90 deg CW  -> upright on TOP when viewed from REAR (-Z)
    rot_deg = 180: 180 deg    -> upright on TOP when viewed from LEFT (+X)
    """
    if abs(rot_deg - 90.0) < 1e-3:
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


def _paste_both_sides(img, stamp_rgba, z, y, w_m, h_m, tilt_left_deg=0.0):
    """Paste identical upright stamp on both LEFT (+X) and RIGHT (-X) islands.
    tilt_left_deg > 0 rotates CCW on LEFT (tilting tail-end up); mirrored cleanly on RIGHT!"""
    lx, ly = _left(z, y)
    rx, ry = _right(z, y)
    _paste_metric(img, stamp_rgba, lx, ly, w_m, h_m, PPM_SIDE_Z, PPM_SIDE_Y, rot_deg=tilt_left_deg)
    _paste_metric(img, stamp_rgba, rx, ry, w_m, h_m, PPM_SIDE_Z, PPM_SIDE_Y, rot_deg=-tilt_left_deg)


# ---------------- Vectorized 3D Surface Coordinate Cache for All 5 Islands ----------------

_ISLAND_COORD_CACHE = None


def _smoothstep_np(e0, e1, x):
    t = np.clip((x - e0) / np.maximum(1e-7, e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _get_island_coords():
    """Precompute exact 3D OmegaSim surface coordinates (ax, y, z, x_signed) for every pixel
    of TOP, LEFT, RIGHT, REAR, and FRONT so faceted shards & paint zones match seamlessly in 3D!"""
    global _ISLAND_COORD_CACHE
    if _ISLAND_COORD_CACHE is not None:
        return _ISLAND_COORD_CACHE

    # Pre-sample spec.py profile splines into fast 1D LUTs
    z_lut = np.linspace(-2.35, 2.35, 320, dtype=np.float32)
    hw_lut = np.array([spec.half_width(float(zz)) for zz in z_lut], dtype=np.float32)
    yf_lut = np.array([spec.y_fender_crest(float(zz)) for zz in z_lut], dtype=np.float32)
    yc_lut = np.array([spec.y_center_deck(float(zz)) for zz in z_lut], dtype=np.float32)
    cw_lut = np.array([spec.cabin_half_w(float(zz)) for zz in z_lut], dtype=np.float32)

    coords = {}

    # 1. TOP island: px -> z, py -> x
    x0, y0, x1, y1 = ISLAND_BOXES_SS["TOP"]
    px_g = np.arange(x0, x1, dtype=np.float32) / SS
    py_g = np.arange(y0, y1, dtype=np.float32) / SS
    z_1d = -2.35 + ((px_g - 32.0) / 1600.0) * 4.70
    x_1d = 1.02 - ((py_g - 32.0) / 720.0) * 2.04
    z_top = np.broadcast_to(z_1d[None, :], (len(py_g), len(px_g)))
    x_top = np.broadcast_to(x_1d[:, None], (len(py_g), len(px_g)))
    ax_top = np.abs(x_top)
    hw_1d = np.maximum(0.08, np.interp(z_1d, z_lut, hw_lut))
    yf_1d = np.interp(z_1d, z_lut, yf_lut)
    yc_1d = np.interp(z_1d, z_lut, yc_lut)
    cw_1d = np.interp(z_1d, z_lut, cw_lut)
    u_top = np.clip(ax_top / hw_1d[None, :], 0.0, 1.0)
    in_cab = (z_top > -0.62) & (z_top < 0.88) & (ax_top < cw_1d[None, :])
    y_top = np.where(
        in_cab,
        yc_1d[None, :] - 0.14 * (ax_top / np.maximum(0.15, cw_1d[None, :])) ** 2,
        yc_1d[None, :] + (yf_1d[None, :] - yc_1d[None, :]) * np.clip(u_top * 1.15, 0.0, 1.0)
        - 0.07 * np.maximum(0.0, (u_top - 0.82) / 0.18) ** 2,
    ).astype(np.float32)
    coords["TOP"] = (x0, y0, x1, y1, ax_top.astype(np.float32), y_top, z_top.astype(np.float32), x_top.astype(np.float32))

    # 2. LEFT island (+X): px -> z (nose left, tail right), py -> y
    x0, y0, x1, y1 = ISLAND_BOXES_SS["LEFT"]
    px_g = np.arange(x0, x1, dtype=np.float32) / SS
    py_g = np.arange(y0, y1, dtype=np.float32) / SS
    z_1d = 2.35 - ((px_g - 32.0) / 1600.0) * 4.70
    y_1d = 1.24 - ((py_g - 792.0) / 380.0) * 1.18
    z_l = np.broadcast_to(z_1d[None, :], (len(py_g), len(px_g)))
    y_l = np.broadcast_to(y_1d[:, None], (len(py_g), len(px_g)))
    hw_1d = np.interp(z_1d, z_lut, hw_lut)
    # Tumblehome inward pull on upper greenhouse (y > 0.80) so side roof rails meet TOP cleanly!
    tumble = 1.0 - 0.34 * _smoothstep_np(0.82, 1.18, y_l) * ((z_l > -1.25) & (z_l < 0.88))
    ax_l = (hw_1d[None, :] * tumble).astype(np.float32)
    coords["LEFT"] = (x0, y0, x1, y1, ax_l, y_l.astype(np.float32), z_l.astype(np.float32), ax_l)

    # 3. RIGHT island (-X): px -> z (tail left, nose right), py -> y
    x0, y0, x1, y1 = ISLAND_BOXES_SS["RIGHT"]
    px_g = np.arange(x0, x1, dtype=np.float32) / SS
    py_g = np.arange(y0, y1, dtype=np.float32) / SS
    z_1d = -2.35 + ((px_g - 32.0) / 1600.0) * 4.70
    y_1d = 1.24 - ((py_g - 1212.0) / 380.0) * 1.18
    z_r = np.broadcast_to(z_1d[None, :], (len(py_g), len(px_g)))
    y_r = np.broadcast_to(y_1d[:, None], (len(py_g), len(px_g)))
    hw_1d = np.interp(z_1d, z_lut, hw_lut)
    tumble = 1.0 - 0.34 * _smoothstep_np(0.82, 1.18, y_r) * ((z_r > -1.25) & (z_r < 0.88))
    ax_r = (hw_1d[None, :] * tumble).astype(np.float32)
    coords["RIGHT"] = (x0, y0, x1, y1, ax_r, y_r.astype(np.float32), z_r.astype(np.float32), -ax_r)

    # 4. REAR island (-Z): px -> x (car left on viewer left), py -> y
    x0, y0, x1, y1 = ISLAND_BOXES_SS["REAR"]
    px_g = np.arange(x0, x1, dtype=np.float32) / SS
    py_g = np.arange(y0, y1, dtype=np.float32) / SS
    x_1d = 1.02 - ((px_g - 32.0) / 740.0) * 2.04
    y_1d = 1.04 - ((py_g - 1640.0) / 376.0) * 0.98
    x_re = np.broadcast_to(x_1d[None, :], (len(py_g), len(px_g)))
    y_re = np.broadcast_to(y_1d[:, None], (len(py_g), len(px_g)))
    ax_re = np.abs(x_re)
    # Rear corner planform sweep matching spec.HALF_W_PTS (-2.215 at center -> -2.02 at outer cheek)
    z_re = (-2.215 + 0.17 * np.clip(ax_re / 0.96, 0.0, 1.0) ** 2.6).astype(np.float32)
    coords["REAR"] = (x0, y0, x1, y1, ax_re.astype(np.float32), y_re.astype(np.float32), z_re, x_re.astype(np.float32))

    # 5. FRONT island (+Z): px -> x (car right on viewer left), py -> y
    x0, y0, x1, y1 = ISLAND_BOXES_SS["FRONT"]
    px_g = np.arange(x0, x1, dtype=np.float32) / SS
    py_g = np.arange(y0, y1, dtype=np.float32) / SS
    x_1d = -1.02 + ((px_g - 820.0) / 740.0) * 2.04
    y_1d = 1.04 - ((py_g - 1640.0) / 376.0) * 0.98
    x_fr = np.broadcast_to(x_1d[None, :], (len(py_g), len(px_g)))
    y_fr = np.broadcast_to(y_1d[:, None], (len(py_g), len(px_g)))
    ax_fr = np.abs(x_fr)
    # Pointed C8 nose planform curve (+2.217 prow -> +1.785 outer corner) so facets wrap 1:1 with TOP/SIDE!
    z_fr = (2.217 - 0.43 * np.clip(ax_fr / 0.99, 0.0, 1.0) ** 2.15).astype(np.float32)
    coords["FRONT"] = (x0, y0, x1, y1, ax_fr.astype(np.float32), y_fr.astype(np.float32), z_fr, x_fr.astype(np.float32))

    _ISLAND_COORD_CACHE = coords
    return coords


# ---------------- 3D Faceted Geometric Metallic Paint Synthesizer ----------------

def _eval_faceted_metallic_3d(ax, y, z, palette_rgb, seed=81, sheen_amp=0.075, scale=1.0):
    """Evaluate razor-sharp, sweeping angular geometric chevron/parallelogram/crystal facets
    in 3D symmetric world space (ax, y, z) — guaranteeing 100% seamless wrap across all 5 islands!

    Returns float32 RGB array of shape (*ax.shape, 3) in [0..255].
    """
    pal = np.asarray(palette_rgb, dtype=np.float32)
    n_col = len(pal)

    # Three aggressive diagonal sweeping motorsport plane families (angled ~40..55 deg forward!)
    s1 = (z * 0.84 - ax * 0.78 + y * 0.56) / (0.285 * scale)
    s2 = (z * 0.28 + ax * 0.94 - y * 0.74) / (0.375 * scale)
    s3 = (z * 0.54 - ax * 0.30 - y * 0.96) / (0.435 * scale)

    i1 = np.floor(s1).astype(np.int32).view(np.uint32)
    i2 = np.floor(s2).astype(np.int32).view(np.uint32)
    i3 = np.floor(s3).astype(np.int32).view(np.uint32)

    f1 = s1 - np.floor(s1)
    f2 = s2 - np.floor(s2)
    f3 = s3 - np.floor(s3)

    # Diagonal triangle split inside cells creates razor-sharp angular shards & racing chevrons!
    tri = ((f1 * 0.92 + f2 * 0.78) > 1.02).astype(np.uint32)
    # Secondary sleek diagonal ribbon slashes cutting cleanly across major shards
    ribbon = (np.floor((z * 0.68 - ax * 0.92 + y * 0.44) / (0.54 * scale)).astype(np.int32).view(np.uint32)) & np.uint32(1)

    # Ultra-fast uint32 deterministic hash -> rich well-distributed facet index
    with np.errstate(over="ignore"):
        h = (
            (i1 * np.uint32(73856093))
            ^ (i2 * np.uint32(19349663))
            ^ (i3 * np.uint32(83492791))
            ^ (tri * np.uint32(2654435761))
            ^ (ribbon * np.uint32(1597334677))
            ^ np.uint32((int(seed) * 374761393) & 0xFFFFFFFF)
        )
        h = ((h >> np.uint32(13)) ^ h) * np.uint32(1274126177)
        h = (h >> np.uint32(16)) ^ h
    idx = (h % np.uint32(n_col)).astype(np.int32)

    rgb = pal[idx].copy()

    # Subtle anisotropic directional sheen gradient across each facet (authentic metallic vinyl wrap!)
    sheen_dir = (h >> np.uint32(5)) & np.uint32(3)
    grad = np.where(
        sheen_dir == 0, f1 - 0.5,
        np.where(sheen_dir == 1, f2 - 0.5,
                 np.where(sheen_dir == 2, f3 - 0.5, (f1 - f2) * 0.65))
    )
    rgb *= (1.0 + sheen_amp * grad)[..., None]

    # Subtle metallic micro-flake clearcoat shimmer (high-frequency deterministic sparkle)
    with np.errstate(over="ignore"):
        h_fl = (
            (np.floor(z * 420.0).astype(np.int32).view(np.uint32) * np.uint32(374761))
            ^ (np.floor(ax * 420.0).astype(np.int32).view(np.uint32) * np.uint32(668265))
            ^ (np.floor(y * 420.0).astype(np.int32).view(np.uint32) * np.uint32(214748))
        ) & np.uint32(255)
    flake = (h_fl.astype(np.float32) * (1.0 / 255.0) - 0.5) * 4.5
    rgb += flake[..., None]

    return np.clip(rgb, 0.0, 255.0)


def _eval_solid_metallic_3d(ax, y, z, base_rgb, flake_amp=3.5):
    """Deep automotive clearcoat solid/pearl metallic base with subtle micro-flake depth."""
    with np.errstate(over="ignore"):
        h_fl = (
            (np.floor(z * 480.0).astype(np.int32).view(np.uint32) * np.uint32(224682))
            ^ (np.floor(ax * 480.0).astype(np.int32).view(np.uint32) * np.uint32(326648))
            ^ (np.floor(y * 480.0).astype(np.int32).view(np.uint32) * np.uint32(668265))
        ) & np.uint32(255)
    flake = (h_fl.astype(np.float32) / 255.0 - 0.5) * flake_amp
    # Gentle studio vertical sheen curve
    sheen = 1.0 + 0.025 * np.sin((y * 4.5 + z * 0.8))
    rgb = np.empty(ax.shape + (3,), dtype=np.float32)
    rgb[..., 0] = base_rgb[0] * sheen + flake
    rgb[..., 1] = base_rgb[1] * sheen + flake
    rgb[..., 2] = base_rgb[2] * sheen + flake
    return np.clip(rgb, 0.0, 255.0)


def _compose_body_canvas(swatch_rgb, eval_island_fn):
    """Assemble a 4096x4096 RGB PIL master image by evaluating eval_island_fn(island_name, ax, y, z, x_s)
    across all 5 right-handed UV islands plus a clean swatch panel."""
    canvas = np.empty((BODY_SS_SIZE, BODY_SS_SIZE, 3), dtype=np.uint8)
    canvas[:, :, 0] = int(swatch_rgb[0])
    canvas[:, :, 1] = int(swatch_rgb[1])
    canvas[:, :, 2] = int(swatch_rgb[2])

    coords = _get_island_coords()
    for name in ("TOP", "LEFT", "RIGHT", "REAR", "FRONT"):
        x0, y0, x1, y1, ax, y, z, x_s = coords[name]
        rgb_f = eval_island_fn(name, ax, y, z, x_s)
        canvas[y0:y1, x0:x1] = np.clip(rgb_f, 0.0, 255.0).astype(np.uint8)

    return Image.fromarray(canvas, "RGB")


# ---------------- Shared Panel Seams, Fuel Cap, Hood Pins & Micro-Details ----------------

def _stamp_fuel_cap():
    """Machined endurance quick-fill circular fuel cap with socket bolts (flush dark/silver)."""
    S = 256
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    c = S // 2
    # Recessed black surround ring
    dr.ellipse([c - 108, c - 108, c + 108, c + 108], fill=(16, 18, 22, 235), outline=(8, 9, 12, 255), width=6)
    # Machined anodized silver outer flange
    dr.ellipse([c - 94, c - 94, c + 94, c + 94], fill=(184, 190, 198, 255), outline=(68, 72, 80, 255), width=4)
    # Brushed inner bezel ring
    dr.ellipse([c - 72, c - 72, c + 72, c + 72], fill=(138, 144, 152, 255), outline=(42, 46, 52, 255), width=4)
    # Dark endurance dry-break center valve
    dr.ellipse([c - 48, c - 48, c + 48, c + 48], fill=(32, 36, 44, 255), outline=(212, 218, 226, 255), width=4)
    dr.ellipse([c - 22, c - 22, c + 22, c + 22], fill=(116, 122, 130, 255), outline=(22, 24, 28, 255), width=3)
    # 8 radial Allen socket bolts around flange
    for k in range(8):
        ang = k * (math.pi / 4.0) + math.pi / 8.0
        bx = c + 83 * math.cos(ang)
        by = c + 83 * math.sin(ang)
        dr.ellipse([bx - 6, by - 6, bx + 6, by + 6], fill=(36, 40, 46, 255), outline=(224, 228, 236, 255), width=2)
    return img


def _stamp_hood_pin():
    """Flush machined aluminum/dark aero hood latch pin (visible on front hood in close-ups!)."""
    W, H = 120, 180
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    dr.rounded_rectangle([14, 14, W - 14, H - 14], radius=16, fill=(198, 204, 212, 245),
                         outline=(32, 36, 42, 255), width=6)
    dr.rounded_rectangle([32, 36, W - 32, H - 54], radius=8, fill=(28, 32, 38, 255))
    dr.ellipse([W // 2 - 12, H - 42, W // 2 + 12, H - 18], fill=(70, 74, 82, 255), outline=(228, 232, 238, 255), width=3)
    return img


def _stamp_tow_arrow(color=(218, 22, 28)):
    """Crisp racing crimson tow-hook indicator triangle + TOW label."""
    W, H = 180, 140
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    f = _load_font(FONT_BOLD, 34)
    _draw_text_centered(dr, W * 0.5, 28, "TOW", f, (*color, 245), stroke_w=2, stroke_fill=(255, 255, 255, 210))
    dr.polygon([(W * 0.5, 126), (W * 0.5 - 32, 62), (W * 0.5 + 32, 62)],
               fill=(*color, 250), outline=(255, 255, 255, 220))
    return img


def _draw_panel_seams(img, dark_body=False):
    """Draw razor-thin GT7-grade automotive body panel cutlines & aero hardware on all 5 islands."""
    dr = ImageDraw.Draw(img)
    seam = (8, 9, 12) if not dark_body else (4, 5, 7)
    hi = (255, 255, 255) if not dark_body else (62, 68, 78)
    w_main = 3  # 1.5px after 2x LANCZOS downsample!
    w_fine = 2

    # --- TOP island panel seams ---
    # Front hood perimeter cutline curving cleanly forward along fenders around headlights & nose
    for sgn in (1.0, -1.0):
        pts_hood = [
            _top(sgn * 0.54, 0.94),
            _top(sgn * 0.56, 1.24),
            _top(sgn * 0.54, 1.52),
            _top(sgn * 0.48, 1.76),
            _top(sgn * 0.36, 1.94),
            _top(sgn * 0.18, 2.04),
            _top(0.0, 2.07),
        ]
        dr.line(pts_hood, fill=seam, width=w_main)
        # Rear engine-bay hatch cutline along twin fastback buttresses
        pts_hatch = [
            _top(sgn * 0.54, -0.52),
            _top(sgn * 0.52, -0.82),
            _top(sgn * 0.46, -1.16),
            _top(sgn * 0.38, -1.48),
            _top(sgn * 0.30, -1.68),
            _top(0.0, -1.70),
        ]
        dr.line(pts_hatch, fill=seam, width=w_main)
        # Rear trunk & quarter seam (cleanly outside the |x| <= 0.68 rear checkerboard!)
        pts_rq = [
            _top(sgn * 0.96, -1.86),
            _top(sgn * 0.78, -1.96),
            _top(sgn * 0.70, -2.14),
        ]
        dr.line(pts_rq, fill=seam, width=w_fine)

    # Flush machined aero hood pins flanking front nose hood!
    pin = _stamp_hood_pin()
    for sgn in (1.0, -1.0):
        px, py = _top(sgn * 0.25, 1.72)
        _paste_metric(img, pin, px, py, 0.048, 0.072, PPM_TOP_Z, PPM_TOP_X, rot_deg=90.0)

    # --- LEFT & RIGHT island panel seams ---
    for pt_fn in (_left, _right):
        # Door front vertical seam (behind front fender extractor vent)
        dr.line([pt_fn(0.60, 0.20), pt_fn(0.58, 0.52), pt_fn(0.56, 0.79)], fill=seam, width=w_main)
        # Door lower rocker horizontal cutline
        dr.line([pt_fn(0.60, 0.21), pt_fn(-0.38, 0.21)], fill=seam, width=w_main)
        # Door trailing boomerang diagonal cutline
        dr.line([pt_fn(-0.38, 0.21), pt_fn(-0.28, 0.56), pt_fn(-0.42, 0.84)], fill=seam, width=w_main)
        # Front bumper vertical panel seam forward of wheel arch
        dr.line([pt_fn(1.56, 0.44), pt_fn(1.66, 0.68)], fill=seam, width=w_fine)
        # Rear bumper vertical panel seam behind rear wheel arch
        dr.line([pt_fn(-1.82, 0.40), pt_fn(-1.88, 0.74), pt_fn(-1.92, 0.90)], fill=seam, width=w_fine)

    # Flush endurance dry-break fuel cap on upper rear quarter shoulder (both sides!)
    fcap = _stamp_fuel_cap()
    _paste_both_sides(img, fcap, z=-0.82, y=0.885, w_m=0.115, h_m=0.115)

    # --- REAR island panel seams ---
    # Keep seams strictly inside the central cove (|x| <= 0.265) so ZERO painted lines touch the
    # taillight housings (|x| in [0.300..0.870], y in [0.633..0.754])!
    dr.line([_rear(0.265, 0.818), _rear(-0.265, 0.818)], fill=seam, width=w_fine)
    dr.line([_rear(0.265, 0.602), _rear(-0.265, 0.602)], fill=seam, width=w_fine)

    # --- FRONT island subtle nose beak crease highlight ---
    if not dark_body:
        dr.line([_front(-0.78, 0.45), _front(0.0, 0.46), _front(0.78, 0.45)], fill=hi, width=2)


# ---------------- Crisp Brand-Free Motorsport Decal Stamp Library ----------------

def _stamp_solangol(dark_text=False):
    """Iconic OmegaSim 'Solangol' motorsport logo: rounded amber-gold badge with crimson stylized 'S'
    bars + razor-sharp modern sans-serif 'Solangol' wordmark."""
    W, H = 980, 210
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)

    # Left rounded golden-amber square badge (#F4BA20)
    bx0, by0, bx1, by1 = 18, 26, 174, 182
    dr.rounded_rectangle([bx0, by0, bx1, by1], radius=24, fill=(244, 186, 32, 255),
                         outline=(22, 24, 28, 220) if dark_text else (255, 214, 78, 255), width=4)
    # Stylized bold crimson geometric 'S' stacked bars inside badge (matches Close-Up 06!)
    red = (196, 18, 24, 255)
    # Top bar
    dr.rounded_rectangle([bx0 + 26, by0 + 26, bx1 - 24, by0 + 56], radius=8, fill=red)
    # Left upper connector
    dr.rectangle([bx0 + 26, by0 + 46, bx0 + 58, by0 + 84], fill=red)
    # Middle bar
    dr.rounded_rectangle([bx0 + 26, by0 + 66, bx1 - 24, by0 + 94], radius=7, fill=red)
    # Right lower connector
    dr.rectangle([bx1 - 56, by0 + 84, bx1 - 24, by0 + 120], fill=red)
    # Bottom bar
    dr.rounded_rectangle([bx0 + 26, by0 + 104, bx1 - 24, by0 + 132], radius=8, fill=red)

    # Crisp bold 'Solangol' typography
    fg = (18, 20, 24, 255) if dark_text else (248, 250, 255, 255)
    font = _load_font(FONT_BOLD, 146)
    bb = dr.textbbox((0, 0), "Solangol", font=font)
    tx = 208 - bb[0]
    ty = (H - (bb[3] - bb[1])) * 0.5 - bb[1] - 4
    dr.text((tx, ty), "Solangol", font=font, fill=fg)
    return img


def _stamp_dxl_plate(num_str="81", hood_mode=False):
    """Crisp endurance race numberplate: DXL warm-gold/white top bar with 3 crimson speed bars,
    bold crimson number square with crisp white frame & giant bold white numeral, and white LM GT box."""
    W = 540
    H = 600 if hood_mode else 720
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)

    red = (204, 24, 20, 255)
    white = (250, 252, 255, 255)
    gold_hdr = (246, 198, 40, 255)
    dark = (22, 24, 30, 255)

    # Top header strip (DXL endurance sponsor bar)
    hdr_h = 112
    dr.rectangle([18, 16, W - 18, 16 + hdr_h], fill=gold_hdr if not hood_mode else white, outline=white, width=6)
    # 3 crisp red speed dashes on left of DXL header
    for k in range(3):
        yy = 38 + k * 24
        dr.rectangle([38, yy, 118 - k * 8, yy + 11], fill=red)
    f_dxl = _load_font(FONT_BLACK, 82)
    _draw_text_centered(dr, W * 0.59, 16 + hdr_h * 0.5, "DXL", f_dxl, red)

    # Main bold crimson-red number box with crisp white frame
    box_y0 = 16 + hdr_h + 10
    box_y1 = (H - 18) if hood_mode else 578
    dr.rectangle([18, box_y0, W - 18, box_y1], fill=red, outline=white, width=14)
    f_num = _load_font(FONT_CONDENSED, 330 if not hood_mode else 340)
    _draw_text_centered(dr, W * 0.5, (box_y0 + box_y1) * 0.5 - 4, num_str, f_num, white)

    # Bottom crisp white LM GT class sub-plate (doors)
    if not hood_mode:
        cls_y0 = box_y1 + 10
        cls_y1 = H - 16
        dr.rectangle([168, cls_y0, W - 18, cls_y1], fill=white, outline=dark, width=4)
        f_cls = _load_font(FONT_BOLD, 48)
        _draw_text_centered(dr, (168 + W - 18) * 0.5, cls_y0 + 36, "LM", f_cls, dark)
        _draw_text_centered(dr, (168 + W - 18) * 0.5, cls_y1 - 36, "GT", f_cls, red)

    return img


def _stamp_westwind(color=(248, 250, 255)):
    """Bold italic 'WESTWIND' over crisp tracked 'RACING SERVICES'."""
    W, H = 760, 185
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    f1 = _load_font(FONT_BOLD_ITALIC, 96)
    f2 = _load_font(FONT_CLEAN, 42)
    _draw_text_centered(dr, W * 0.5, 62, "WESTWIND", f1, (*color, 255))
    _draw_tracked_text(dr, W * 0.5, 144, "RACING SERVICES", f2, (*color, 232), tracking=8.0)
    return img


def _stamp_rec_play(color=(248, 250, 255)):
    """Stacked forward-leaning bold 'REC / PLAY' motorsport logo (hood & boomerang rear)."""
    W, H = 560, 310
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    f = _load_font(FONT_BLACK, 132)
    _draw_text_centered(dr, W * 0.5, 84, "REC", f, (*color, 255))
    _draw_text_centered(dr, W * 0.5, 224, "PLAY", f, (*color, 255))
    # Subtle dynamic motorsport speed slash accent bar
    dr.polygon([(W - 115, 36), (W - 72, 36), (W - 92, 118), (W - 135, 118)], fill=(216, 26, 28, 255))
    return _shear_rgba(img, shear_x=-0.16)


def _stamp_nrg_motion(color=(242, 246, 252)):
    """Clean 'NRG MOTION / PERFORMANCE' secondary door-aft decal."""
    W, H = 540, 140
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    f1 = _load_font(FONT_BOLD_ITALIC, 64)
    f2 = _load_font(FONT_CLEAN, 28)
    _draw_text_centered(dr, W * 0.5, 50, "NRG MOTION", f1, (*color, 245))
    _draw_tracked_text(dr, W * 0.5, 106, "PERFORMANCE", f2, (*color, 200), tracking=6.0)
    return img


def _stamp_v8_gtcup():
    """Bold white 'V8' over crimson 'GT-CUP' boomerang lower quarter badge."""
    W, H = 360, 190
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    f1 = _load_font(FONT_BLACK, 92)
    f2 = _load_font(FONT_BOLD, 48)
    _draw_text_centered(dr, W * 0.5, 62, "V8", f1, (246, 248, 252, 245))
    _draw_tracked_text(dr, W * 0.5, 142, "GT-CUP", f2, (218, 28, 34, 245), tracking=5.0)
    return _shear_rgba(img, shear_x=-0.14)


def _stamp_apex_tyres(dark=True):
    """Crisp 'APEX [chevron] TYRES' brand-free tire sponsor decal."""
    W, H = 740, 130
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    fg = (18, 20, 24, 255) if dark else (248, 250, 254, 255)
    f = _load_font(FONT_BLACK, 82)
    _draw_text_centered(dr, 178, H * 0.5, "APEX", f, fg)
    # Sharp dynamic motorsport lightning-wing chevron separator
    cx = 366
    dr.polygon([(cx - 46, 40), (cx + 12, 40), (cx - 12, 68), (cx + 38, 68), (cx - 26, 102), (cx - 4, 72), (cx - 52, 72)],
               fill=(216, 24, 28, 255) if not dark else (18, 20, 24, 255))
    _draw_text_centered(dr, 566, H * 0.5, "TYRES", f, fg)
    return _shear_rgba(img, shear_x=-0.12)


def _stamp_skylinevents(dark=True):
    """Crisp high-contrast rectangular bordered 'SKYLINEVENTS.ORG / YOUR WAY TO THE TRACK' rear quarter decal."""
    W, H = 720, 210
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    fg = (14, 16, 20, 255) if dark else (248, 250, 255, 255)
    # Subtle translucent backing tint keeps text razor-sharp over faceted metallic shards
    bg = (248, 198, 46, 82) if dark else (14, 16, 22, 92)
    dr.rounded_rectangle([14, 14, W - 14, H - 14], radius=16, fill=bg, outline=fg, width=10)
    dr.line([(36, 126), (W - 36, 126)], fill=fg, width=5)
    f1 = _load_font(FONT_BLACK, 58)
    f2 = _load_font(FONT_BOLD, 34)
    _draw_text_centered(dr, W * 0.5, 72, "SKYLINEVENTS.ORG", f1, fg)
    _draw_tracked_text(dr, W * 0.5, 164, "YOUR WAY TO THE TRACK", f2, fg, tracking=5.0)
    return img


def _stamp_roof_emblem(dark_bg=True):
    """100% original OmegaSim geometric faceted angular roof racing emblem (V4 Filmreferenz).

    Oriented directly in TOP-island space (apex pointing LEFT toward -Z / rear engine bay,
    matching the roof '<' chevrons 1:1 with zero rotation resampling loss!).
    """
    S = 840
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    cx, cy = S * 0.5, S * 0.5

    obs = (16, 18, 23, 255)
    if dark_bg:
        halo_col = obs
        c_bright = (255, 218, 70, 255)
        c_mid = (246, 192, 34, 255)
        c_warm = (226, 158, 20, 255)
        cut_col = obs
    else:
        halo_col = (244, 200, 36, 255)
        c_bright = (36, 40, 50, 255)
        c_mid = (20, 22, 28, 255)
        c_warm = (12, 14, 18, 255)
        cut_col = (244, 200, 36, 255)

    # Outer clean cutout diamond halo separating the emblem crisply from the roof chevrons
    halo_pts = [
        (cx - 338, cy),
        (cx - 12,  cy - 306),
        (cx + 324, cy),
        (cx - 12,  cy + 306),
    ]
    dr.polygon(halo_pts, fill=halo_col)

    # Primary outer faceted diamond-arrowhead shield (pointing LEFT -Z)
    # Upper-left & lower-left forward-swept wing facets
    dr.polygon([
        (cx - 282, cy),
        (cx - 10,  cy - 256),
        (cx + 68,  cy - 182),
        (cx - 128, cy),
        (cx + 68,  cy + 182),
        (cx - 10,  cy + 256),
    ], fill=c_mid)
    # Upper bright champagne-gold catch-plane facet
    dr.polygon([
        (cx - 282, cy),
        (cx - 10,  cy - 256),
        (cx + 42,  cy - 208),
        (cx - 178, cy),
    ], fill=c_bright)
    # Lower warm metallic gold shadow facet
    dr.polygon([
        (cx - 282, cy),
        (cx - 178, cy),
        (cx + 42,  cy + 208),
        (cx - 10,  cy + 256),
    ], fill=c_warm)

    # Right interlocking angular trailing wedge facets (completing the diamond racing crest!)
    dr.polygon([
        (cx + 18,  cy - 134),
        (cx + 256, cy),
        (cx + 18,  cy + 134),
        (cx - 72,  cy),
    ], fill=c_mid)
    dr.polygon([
        (cx + 18,  cy - 134),
        (cx + 256, cy),
        (cx + 46,  cy),
        (cx - 72,  cy),
    ], fill=c_bright)
    dr.polygon([
        (cx - 72,  cy),
        (cx + 46,  cy),
        (cx + 256, cy),
        (cx + 18,  cy + 134),
    ], fill=c_warm)

    # Crisp inner cutout geometric channels & angular tech motif (razor-sharp high contrast!)
    dr.polygon([
        (cx - 148, cy),
        (cx - 4,   cy - 134),
        (cx + 24,  cy - 108),
        (cx - 92,  cy),
        (cx + 24,  cy + 108),
        (cx - 4,   cy + 134),
    ], fill=cut_col)
    # Central nested geometric diamond core
    dr.polygon([
        (cx - 42,  cy),
        (cx + 48,  cy - 76),
        (cx + 148, cy),
        (cx + 48,  cy + 76),
    ], fill=cut_col)
    dr.polygon([
        (cx - 8,   cy),
        (cx + 50,  cy - 44),
        (cx + 104, cy),
        (cx + 50,  cy + 44),
    ], fill=c_bright)

    # Crisp geometric micro-block racing accents inside the upper/lower wings (matches ortho_top rhythm!)
    for sgn in (-1, 1):
        dr.polygon([
            (cx - 136, cy + sgn * 84),
            (cx - 96,  cy + sgn * 122),
            (cx - 66,  cy + sgn * 94),
            (cx - 106, cy + sgn * 56),
        ], fill=cut_col)
        dr.polygon([
            (cx + 76,  cy + sgn * 72),
            (cx + 114, cy + sgn * 96),
            (cx + 140, cy + sgn * 68),
            (cx + 102, cy + sgn * 44),
        ], fill=cut_col)

    return img


def _stamp_vulture_wordmark(color=(16, 18, 22), wide=True):
    """Ultra-crisp geometric spaced 'V U L T U R E' rear deck & windshield wordmark."""
    W, H = 1280, 150
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    f = _load_font(FONT_BOLD, 104)
    _draw_tracked_text(dr, W * 0.5, H * 0.5, "VULTURE", f, (*color, 255),
                       tracking=86.0 if wide else 46.0)
    return img


def _stamp_vulture_crest(crimson_mode=False):
    """100% original OmegaSim geometric V-wing angular nose shield crest (ZERO crossed flags!)."""
    W, H = 300, 220
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    cx = W * 0.5
    c_left = (212, 20, 28, 255)
    c_right = (242, 184, 28, 255) if not crimson_mode else (34, 38, 46, 255)
    outline = (22, 24, 30, 255)
    # Left sharp aerodynamic wing blade
    dr.polygon([(cx - 122, 34), (cx - 14, 96), (cx - 6, 186), (cx - 72, 134)], fill=c_left, outline=outline)
    # Right sharp aerodynamic wing blade
    dr.polygon([(cx + 122, 34), (cx + 14, 96), (cx + 6, 186), (cx + 72, 134)], fill=c_right, outline=outline)
    # Inner metallic chrome V-chevron core
    dr.polygon([(cx - 94, 52), (cx, 128), (cx + 94, 52), (cx + 68, 92), (cx, 156), (cx - 68, 92)],
               fill=(236, 240, 246, 255), outline=outline)
    return img


def _stamp_racing_pennant():
    """100% original OmegaSim red/navy/white geometric racing chevron pennant for right front fender."""
    W, H = 560, 360
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    navy = (20, 42, 108, 255)
    red = (212, 24, 32, 255)
    white = (248, 250, 255, 255)

    # Dynamic skewed flag banner body
    dr.rounded_rectangle([24, 24, W - 24, H - 72], radius=10, fill=navy, outline=white, width=8)
    # Diagonal crisp white cross bands
    dr.line([(32, 32), (W - 32, H - 80)], fill=white, width=42)
    dr.line([(32, H - 80), (W - 32, 32)], fill=white, width=42)
    dr.line([(32, 32), (W - 32, H - 80)], fill=red, width=18)
    dr.line([(32, H - 80), (W - 32, 32)], fill=red, width=18)
    # Horizontal & vertical cross
    my = (24 + H - 72) * 0.5
    dr.line([(28, my), (W - 28, my)], fill=white, width=54)
    dr.line([(W * 0.5, 28), (W * 0.5, H - 76)], fill=white, width=54)
    dr.line([(28, my), (W - 28, my)], fill=red, width=28)
    dr.line([(W * 0.5, 28), (W * 0.5, H - 76)], fill=red, width=28)

    # Crisp bottom 'LM GT' ribbon tab
    dr.rounded_rectangle([140, H - 76, W - 140, H - 14], radius=10, fill=white, outline=navy, width=5)
    f = _load_font(FONT_BOLD, 38)
    _draw_tracked_text(dr, W * 0.5, H - 45, "LM GT", f, red, tracking=6.0)
    return _shear_rgba(img, shear_x=-0.12)


def _stamp_ignition(dark=True):
    """Sleek forward-italicized 'ignition' motorsport script with speed swoosh (for #82!)."""
    W, H = 920, 250
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    fg = (16, 18, 24, 255) if dark else (248, 250, 255, 255)
    accent = (212, 28, 28, 255) if dark else (244, 200, 36, 255)
    f = _load_font(FONT_BOLD_ITALIC, 168)
    _draw_text_centered(dr, W * 0.5, 108, "ignition", f, fg)
    # Sharp speed underline swoosh + spark dot over 'i'
    dr.polygon([(96, 198), (W - 76, 182), (W - 110, 206), (72, 212)], fill=accent)
    return _shear_rgba(img, shear_x=-0.14)


def _stamp_omega_oils(color=(248, 250, 255), accent=(244, 200, 36)):
    """Bold motorsport 'OMEGA OILS' sponsor graphic (for #82!)."""
    W, H = 820, 180
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    f1 = _load_font(FONT_BLACK, 94)
    f2 = _load_font(FONT_BOLD_ITALIC, 94)
    _draw_text_centered(dr, 258, H * 0.5, "OMEGA", f1, (*color, 255))
    # Stylized golden/red racing oil-drop chevron divider
    dr.polygon([(476, 36), (512, 36), (488, 144), (452, 144)], fill=(*accent, 255))
    _draw_text_centered(dr, 650, H * 0.5, "OILS", f2, (*accent, 255))
    return _shear_rgba(img, shear_x=-0.10)


def _stamp_24_door_stack(hood_mode=False):
    """Crisp #24 endurance door & hood number stack: CLOUDSPARK / 24H GT crimson bar / bold charcoal 24 / ROWA."""
    W = 540
    H = 560 if hood_mode else 720
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    charcoal = (30, 34, 42, 255)
    crimson = (206, 22, 30, 255)
    slate = (82, 90, 102, 255)
    white = (252, 254, 255, 255)

    # Crisp white rounded numberplate panel backing on hood so #24 pops with 100% contrast over crimson fender!
    if hood_mode:
        dr.rounded_rectangle([14, 10, W - 14, H - 10], radius=22, fill=(246, 248, 252, 255),
                             outline=(28, 32, 40, 230), width=6)

    # Top 'CLOUDSPARK' crisp grey wordmark
    f_cs = _load_font(FONT_BOLD, 54 if hood_mode else 56)
    _draw_tracked_text(dr, W * 0.5, 56 if hood_mode else 48, "CLOUDSPARK", f_cs, slate, tracking=3.0)

    # Crimson '24H GT' horizontal endurance bar
    bar_y0 = 98 if hood_mode else 92
    dr.rectangle([42, bar_y0, W - 42, bar_y0 + 66], fill=crimson)
    f_bar = _load_font(FONT_BOLD, 46)
    _draw_tracked_text(dr, W * 0.5, bar_y0 + 33, "24H GT", f_bar, white, tracking=10.0)

    # Giant athletic bold charcoal '24'
    f_num = _load_font(FONT_CONDENSED, 328 if not hood_mode else 310)
    _draw_text_centered(dr, W * 0.5, 344 if not hood_mode else 356, "24", f_num, charcoal)

    # Crisp crimson 'ROWA' below 24 (doors)
    if not hood_mode:
        f_rowa = _load_font(FONT_BLACK, 92)
        _draw_tracked_text(dr, W * 0.5, 616, "ROWA", f_rowa, crimson, tracking=8.0)

    return img


def _stamp_omega_1(light_text=False):
    """Clean motorsport 'Omega [1]' badge (slate-blue or crisp white 'Omega' + dark rounded square with white '1')."""
    W, H = 640, 160
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    f_om = _load_font(FONT_BOLD, 98)
    om_col = (248, 250, 255, 255) if light_text else (74, 88, 108, 255)
    _draw_text_centered(dr, 232, H * 0.5, "Omega", f_om, om_col)
    dr.rounded_rectangle([442, 22, 578, 138], radius=16, fill=(24, 28, 36, 255),
                         outline=(248, 250, 255, 235) if light_text else None, width=5 if light_text else 0)
    f_1 = _load_font(FONT_BLACK, 92)
    _draw_text_centered(dr, 510, H * 0.5, "1", f_1, (250, 252, 255, 255))
    return _shear_rgba(img, shear_x=-0.10)


def _stamp_race_for_science():
    """Crisp royal-blue stacked 'RACE / FOR / SCIENCE' door graphic for #24."""
    W, H = 480, 340
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    blue = (28, 78, 152, 255)
    orange = (224, 92, 28, 255)
    # Tiny orange-crimson science orbital dots above
    dr.ellipse([W * 0.5 - 32, 16, W * 0.5 - 12, 36], fill=orange)
    dr.ellipse([W * 0.5 - 6, 12, W * 0.5 + 14, 32], fill=blue)
    dr.ellipse([W * 0.5 + 18, 18, W * 0.5 + 34, 34], fill=orange)
    f_lg = _load_font(FONT_BOLD, 74)
    f_sm = _load_font(FONT_BOLD, 56)
    _draw_tracked_text(dr, W * 0.5, 96, "RACE", f_lg, blue, tracking=6.0)
    _draw_tracked_text(dr, W * 0.5, 174, "FOR", f_sm, blue, tracking=8.0)
    _draw_tracked_text(dr, W * 0.5, 254, "SCIENCE", f_lg, blue, tracking=4.0)
    return img


def _stamp_omega_racing():
    """Clean slate-grey hexagonal motorsport badge over 'OMEGA RACING' for #24."""
    W, H = 440, 280
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    slate = (68, 78, 92, 240)
    cx, cy, r = W * 0.5, 92, 56
    hex_pts = [(cx + r * math.cos(math.radians(60 * k - 30)),
                cy + r * math.sin(math.radians(60 * k - 30))) for k in range(6)]
    dr.polygon(hex_pts, outline=slate, width=10)
    dr.ellipse([cx - 24, cy - 24, cx + 24, cy + 24], outline=(206, 22, 30, 235), width=8)
    f = _load_font(FONT_BOLD, 46)
    f2 = _load_font(FONT_CLEAN, 30)
    _draw_tracked_text(dr, W * 0.5, 194, "OMEGA RACING", f, slate, tracking=3.0)
    _draw_tracked_text(dr, W * 0.5, 240, "ENDURANCE TEAM", f2, (112, 120, 132, 225), tracking=5.0)
    return img


def _stamp_franelli():
    """Crisp yellow & crimson-striped 'FRANELLI' tire sponsor corner badge (100% brand-free!)."""
    W, H = 680, 180
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    yellow = (246, 202, 24, 255)
    red = (212, 22, 28, 255)
    dr.rounded_rectangle([12, 12, W - 12, H - 12], radius=12, fill=yellow, outline=(28, 30, 36, 220), width=5)
    dr.rectangle([16, 22, W - 16, 42], fill=red)
    dr.rectangle([16, H - 42, W - 16, H - 22], fill=red)
    f = _load_font(FONT_BLACK, 88)
    _draw_tracked_text(dr, W * 0.5, H * 0.5, "FRANELLI", f, red, tracking=6.0)
    return img


def _stamp_cloudspark(color=(34, 38, 46)):
    """Crisp clean 'CLOUDSPARK' wordmark."""
    W, H = 760, 130
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    f = _load_font(FONT_BOLD, 80)
    _draw_tracked_text(dr, W * 0.5, H * 0.5, "CLOUDSPARK", f, (*color, 255), tracking=8.0)
    return img


# ---------------- Livery 1: #81 Stealth Obsidian & Faceted Metallic Gold/Amber ----------------

def _paint_body_gelbschwarz():
    """SHOWPIECE #81 Stealth Obsidian (#101217) & 6-Tone Faceted Metallic Gold/Amber/Saffron (V4 Filmreferenz)."""
    gold_palette = [
        (214, 142, 16),   # Rich Honey-Amber Gold
        (232, 166, 22),   # Warm Racing Gold
        (246, 192, 32),   # Signature Vulture Metallic Gold
        (252, 208, 48),   # Luminous Metallic Saffron
        (255, 224, 66),   # Bright Champagne-Gold Highlight Shard
        (224, 154, 18),   # Warm Metallic Ochre-Gold
    ]
    obsidian_rgb = (15, 17, 22)

    def eval_island(name, ax, y, z, x_s):
        gold = _eval_faceted_metallic_3d(ax, y, z, gold_palette, seed=81, sheen_amp=0.075, scale=1.0)
        obs = _eval_solid_metallic_3d(ax, y, z, obsidian_rgb, flake_amp=2.6)

        # --- Continuous 3D Obsidian Black Mask (identical across TOP, LEFT, RIGHT, REAR, FRONT!) ---
        # 1. Door, boomerang bay & lower rear quarter behind boomerang (matches Ortho Side & Close-Up 06!)
        z_front_cut = 0.15 + 0.74 * np.clip(y - 0.12, 0.0, 0.85)
        z_rear_cut = -1.14 + 0.78 * _smoothstep_np(0.66, 0.96, y)
        m_door = (
            _smoothstep_np(z_rear_cut - 0.010, z_rear_cut + 0.010, z)
            * (1.0 - _smoothstep_np(z_front_cut - 0.010, z_front_cut + 0.010, z))
            * _smoothstep_np(0.42, 0.50, ax)
        )

        # 2. Cabin roof outer A-pillars & cant rails (connects cleanly to black door!)
        m_rail = (
            _smoothstep_np(-0.58, -0.52, z)
            * (1.0 - _smoothstep_np(0.58, 0.68, z))
            * _smoothstep_np(0.44, 0.50, ax)
            * _smoothstep_np(0.76, 0.84, y)
        )

        # 3. Tight Recessed Central Hood Radiator Extractor Surround & Cowl Band (NO bulky extra border!)
        t_duct = np.clip((z - 0.985) / 0.580, 0.0, 1.0)
        hw_cut = 0.305 + 0.053 * t_duct
        hw_duct = hw_cut + 0.012  # Sleek 1.2 cm carbon recess collar hugging actual cutout!
        m_duct = (
            (1.0 - _smoothstep_np(hw_duct - 0.004, hw_duct + 0.004, ax))
            * _smoothstep_np(0.840, 0.850, z)
            * (1.0 - _smoothstep_np(1.574, 1.582, z))
            * _smoothstep_np(0.55, 0.62, y)
        )

        # 4. Lower carbon-black rocker lip & rear diffuser recess margin
        m_sill = 1.0 - _smoothstep_np(0.125, 0.148, y)
        m_rear_diff = (1.0 - _smoothstep_np(0.32, 0.36, y)) * (1.0 - _smoothstep_np(-2.05, -1.96, z))

        black_mask = np.clip(np.maximum.reduce([m_door, m_rail, m_duct, m_sill, m_rear_diff]), 0.0, 1.0)

        # --- V4 TOP-Down Livery Perfection: Glossy Obsidian Roof + Chevrons + White Rails,
        #     Full-Width Rear Trunk Checkerboard & Crisp Cowl Louver + Dotted Motorsport Graphic ---
        rgb = gold * (1.0 - black_mask[..., None]) + obs * black_mask[..., None]

        if name == "TOP":
            white_col = np.array([246.0, 248.0, 252.0], dtype=np.float32)
            roof_obs = np.array([15.0, 17.0, 22.0], dtype=np.float32)
            roof_gold_hi = np.array([250.0, 200.0, 40.0], dtype=np.float32)

            # A. Glossy Obsidian-Black Roof Panel + Razor-Sharp Golden-Yellow Chevrons + Crisp White Side Rails!
            #    Exact roof half-width profile matching spec.ROOF_HALF_W_PTS
            rw_z = np.interp(
                z,
                np.array([-0.54, -0.52, -0.22, 0.08, 0.22, 0.26], dtype=np.float32),
                np.array([0.512, 0.515, 0.538, 0.532, 0.512, 0.506], dtype=np.float32),
            )
            in_roof_z = _smoothstep_np(-0.548, -0.540, z) * (1.0 - _smoothstep_np(0.240, 0.248, z))
            in_roof_full = in_roof_z * (1.0 - _smoothstep_np(rw_z - 0.008, rw_z, ax))

            # Razor-sharp '<' golden-yellow chevron bars matching ortho_top.png 1:1 (|x| <= 0.394)
            in_chev_x = 1.0 - _smoothstep_np(0.390, 0.396, ax)
            c_chev = (z + 0.585) - ax * 0.94
            phase = (c_chev / 0.205) % 1.0
            is_gold_band = (
                _smoothstep_np(0.055, 0.072, phase)
                * (1.0 - _smoothstep_np(0.475, 0.492, phase))
                * in_chev_x
            )
            # Luminous high-contrast golden-yellow bars with subtle faceted metallic depth
            chev_gold = 0.68 * roof_gold_hi + 0.32 * gold
            roof_rgb = roof_obs * (1.0 - is_gold_band[..., None]) + chev_gold * is_gold_band[..., None]

            # Clean bright-white racing cant-rails flanking both roof side edges (|x| ~ rw_z - 0.068 .. rw_z - 0.016)
            in_white_rail = (
                _smoothstep_np(rw_z - 0.068, rw_z - 0.062, ax)
                * (1.0 - _smoothstep_np(rw_z - 0.018, rw_z - 0.012, ax))
                * _smoothstep_np(-0.530, -0.515, z)
                * (1.0 - _smoothstep_np(0.222, 0.236, z))
            )
            roof_rgb = roof_rgb * (1.0 - in_white_rail[..., None]) + white_col * in_white_rail[..., None]
            rgb = rgb * (1.0 - in_roof_full[..., None]) + roof_rgb * in_roof_full[..., None]

            # B. Full-Span Rear Trunk Deck Yellow/Black Endurance Checkerboard (|x| <= 0.68, z in [-2.16..-1.65])
            #    Exact 16 x 6 whole-cell 8.5 cm checks flanking swan-neck stanchions cleanly!
            in_chk = (
                _smoothstep_np(-2.162, -2.158, z)
                * (1.0 - _smoothstep_np(-1.652, -1.648, z))
                * (1.0 - _smoothstep_np(0.678, 0.682, ax))
            )
            cz = np.floor((z + 2.160) / 0.085).astype(np.int32)
            cx = np.floor((x_s + 0.680) / 0.085).astype(np.int32)
            chk_dark = (((cz + cx) & 1) == 0).astype(np.float32)
            chk_gold = np.empty_like(gold)
            chk_gold[..., 0] = 246.0
            chk_gold[..., 1] = 192.0
            chk_gold[..., 2] = 32.0
            chk_rgb = chk_gold * (1.0 - chk_dark[..., None]) + obs * chk_dark[..., None]
            rgb = rgb * (1.0 - in_chk[..., None]) + chk_rgb * in_chk[..., None]

            # C. Crisp Black-and-White Horizontal Racing Louver Stripe Band + Dotted Motorsport Cowl Graphic
            #    Strictly on the painted obsidian cowl bridge (z in [0.855..0.986]) behind the hood extractor —
            #    NO bulky white rectangular box around the hood extractor sides/front!
            in_cowl_stripes = (
                _smoothstep_np(0.860, 0.866, z)
                * (1.0 - _smoothstep_np(0.958, 0.964, z))
                * (1.0 - _smoothstep_np(0.304, 0.310, ax))
            )
            # 11 razor-crisp white longitudinal louver stripes across |x| <= 0.304
            stripe_ph = ((np.abs(x_s) / 0.056) + 0.24) % 1.0
            w_stripe = (
                _smoothstep_np(0.02, 0.06, stripe_ph)
                * (1.0 - _smoothstep_np(0.46, 0.50, stripe_ph))
            )
            # Sleek thin white outer framing rail strictly along the rear cowl graphic sides (NOT front hood!)
            cowl_side_rail = (
                _smoothstep_np(0.295, 0.299, ax)
                * (1.0 - _smoothstep_np(0.311, 0.315, ax))
                * _smoothstep_np(0.860, 0.868, z)
                * (1.0 - _smoothstep_np(0.988, 0.996, z))
            )
            cowl_w_mask = np.clip(np.maximum(in_cowl_stripes * w_stripe, cowl_side_rail), 0.0, 1.0)
            rgb = rgb * (1.0 - cowl_w_mask[..., None]) + white_col * cowl_w_mask[..., None]

            # Crisp golden-yellow motorsport dot-matrix accent rows cleanly forward of white louver bars
            in_cowl_dots = (
                _smoothstep_np(0.962, 0.966, z)
                * (1.0 - _smoothstep_np(0.986, 0.990, z))
                * (1.0 - _smoothstep_np(0.290, 0.296, ax))
            )
            dx_dot = ((x_s + 0.308) % 0.044) - 0.022
            dz_dot = ((z - 0.964) % 0.012) - 0.006
            dot_r = np.hypot(dx_dot, dz_dot)
            dot_mask = in_cowl_dots * (1.0 - _smoothstep_np(0.0036, 0.0052, dot_r))
            dot_gold = np.array([252.0, 206.0, 46.0], dtype=np.float32)
            rgb = rgb * (1.0 - dot_mask[..., None]) + dot_gold * dot_mask[..., None]

        # Crisp thin gold-white accent pinstripe along the front door diagonal gold/black boundary!
        if name in ("LEFT", "RIGHT"):
            d_diag = np.abs(z - z_front_cut)
            pin_m = (1.0 - _smoothstep_np(0.005, 0.012, d_diag)) * _smoothstep_np(0.15, 0.20, y) * (1.0 - _smoothstep_np(0.75, 0.80, y))
            rgb = rgb * (1.0 - pin_m[..., None]) + np.array([255.0, 218.0, 82.0], dtype=np.float32) * pin_m[..., None]

        return rgb

    img = _compose_body_canvas(obsidian_rgb, eval_island)
    _draw_panel_seams(img, dark_body=False)

    # ---------------- Crisp Brand-Free #81 Motorsport Graphics ----------------
    sol_w = _stamp_solangol(dark_text=False)
    sol_d = _stamp_solangol(dark_text=True)
    dxl_door = _stamp_dxl_plate("81", hood_mode=False)
    dxl_hood = _stamp_dxl_plate("81", hood_mode=True)
    west_w = _stamp_westwind((248, 250, 255))
    rec_w = _stamp_rec_play((248, 250, 255))
    rec_d = _stamp_rec_play((16, 18, 22))
    nrg_w = _stamp_nrg_motion()
    v8_w = _stamp_v8_gtcup()
    apex_d = _stamp_apex_tyres(dark=True)
    sky_d = _stamp_skylinevents(dark=True)
    vult_d = _stamp_vulture_wordmark((16, 18, 22), wide=True)
    crest = _stamp_vulture_crest(crimson_mode=False)
    roof_emb = _stamp_roof_emblem(dark_bg=True)
    pennant = _stamp_racing_pennant()
    tow = _stamp_tow_arrow()

    # 1. DOORS & SIDES (LEFT & RIGHT — 100% right-handed upright!)
    _paste_both_sides(img, dxl_door, z=0.45, y=0.49, w_m=0.27, h_m=0.355)
    _paste_both_sides(img, sol_w,    z=0.01, y=0.49, w_m=0.50, h_m=0.108, tilt_left_deg=4.0)
    _paste_both_sides(img, west_w,   z=0.05, y=0.67, w_m=0.31, h_m=0.075, tilt_left_deg=2.0)
    # Aft of boomerang scoop on smooth glossy Obsidian Black panel (cleanly aft of boom_rear -0.84 & ahead of rear arch!)
    _paste_both_sides(img, rec_w,    z=-0.980, y=0.615, w_m=0.150, h_m=0.084)
    _paste_both_sides(img, nrg_w,    z=-0.975, y=0.485, w_m=0.148, h_m=0.042)
    _paste_both_sides(img, v8_w,     z=-0.965, y=0.365, w_m=0.108, h_m=0.058)
    # Lower front-door gold wedge under 81 plate
    _paste_both_sides(img, apex_d,   z=0.44, y=0.24, w_m=0.25, h_m=0.046)
    # Rear quarter flank (SKYLINEVENTS.ORG cleanly forward/above; APEX TYRES cleanly below y<=0.60 & aft of bumper seam so wraparound taillight corner stays 100% clean!)
    _paste_both_sides(img, sky_d,    z=-1.48, y=0.835, w_m=0.29, h_m=0.084, tilt_left_deg=-5.0)
    _paste_both_sides(img, apex_d,   z=-1.965, y=0.570, w_m=0.21, h_m=0.040)
    # Front fender side cheek (cleanly between front wheel-arch seam & nose corner bevel, right below swept headlamp!)
    _paste_both_sides(img, apex_d,   z=1.66, y=0.415, w_m=0.155, h_m=0.034)
    _paste_both_sides(img, sol_d,    z=1.74, y=0.505, w_m=0.250, h_m=0.056, tilt_left_deg=10.0)

    # 2. TOP (Roof Emblem, Hood, Fenders, Cabin Rails, Rear Haunches)
    # Crisp central angular geometric golden-yellow racing emblem nested cleanly into obsidian roof center!
    px, py = _top(0.0, -0.175)
    _paste_metric(img, roof_emb, px, py, 0.48, 0.48, PPM_TOP_Z, PPM_TOP_X, rot_deg=0.0)
    # Bold black REC PLAY centered on front hood (upright viewed from FRONT -> rot_deg=+90!)
    px, py = _top(0.0, 1.82)
    _paste_metric(img, rec_d, px, py, 0.42, 0.23, PPM_TOP_Z, PPM_TOP_X, rot_deg=90.0)
    # Asymmetric red DXL / 81 hood plate on LEFT front fender (+X)
    px, py = _top(0.59, 1.36)
    _paste_metric(img, dxl_hood, px, py, 0.30, 0.34, PPM_TOP_Z, PPM_TOP_X, rot_deg=90.0)
    # Asymmetric original racing chevron pennant on RIGHT front fender (-X)
    px, py = _top(-0.59, 1.36)
    _paste_metric(img, pennant, px, py, 0.28, 0.185, PPM_TOP_Z, PPM_TOP_X, rot_deg=90.0)
    # Original Vulture V-crest on pointed nose prow
    px, py = _top(0.0, 2.125)
    _paste_metric(img, crest, px, py, 0.115, 0.085, PPM_TOP_Z, PPM_TOP_X, rot_deg=90.0)
    # Crisp white WESTWIND centered cleanly on both obsidian door shoulders (zero window clipping!)
    px, py = _top(0.80, -0.06)
    _paste_metric(img, west_w, px, py, 0.26, 0.062, PPM_TOP_Z, PPM_TOP_X, rot_deg=180.0)
    px, py = _top(-0.80, -0.06)
    _paste_metric(img, west_w, px, py, 0.26, 0.062, PPM_TOP_Z, PPM_TOP_X, rot_deg=0.0)
    # SKYLINEVENTS.ORG crisp & bold on outer upper rear haunch (matches Ortho Top-Down!)
    px, py = _top(0.82, -1.52)
    _paste_metric(img, sky_d, px, py, 0.29, 0.084, PPM_TOP_Z, PPM_TOP_X, rot_deg=180.0)
    px, py = _top(-0.82, -1.52)
    _paste_metric(img, sky_d, px, py, 0.29, 0.084, PPM_TOP_Z, PPM_TOP_X, rot_deg=0.0)

    # 3. REAR FASCIA (V U L T U R E centered cleanly in flat cove below 0.742 bevel + Solangol on outer cheeks!)
    px, py = _rear(0.0, 0.695)
    _paste_metric(img, vult_d, px, py, 0.56, 0.056, PPM_END_X, PPM_END_Y)
    for sgn in (1.0, -1.0):
        px, py = _rear(sgn * 0.64, 0.562)
        _paste_metric(img, sol_d, px, py, 0.26, 0.058, PPM_END_X, PPM_END_Y)

    # 4. FRONT FASCIA (Vulture V-crest on nose prow + crisp crimson TOW arrow on lower right cheek)
    px, py = _front(0.0, 0.475)
    _paste_metric(img, crest, px, py, 0.11, 0.082, PPM_END_X, PPM_END_Y)
    px, py = _front(-0.46, 0.22)
    _paste_metric(img, tow, px, py, 0.075, 0.058, PPM_END_X, PPM_END_Y)

    return img.resize((BODY_OUT_SIZE, BODY_OUT_SIZE), Image.LANCZOS)


# ---------------- Livery 2: #82 Inverted Obsidian & Electric Racing Yellow ----------------

def _paint_body_schwarzgelb():
    """#82 Inverted Stealth Scheme: Gloss Carbon-Obsidian with dark charcoal geometric facets across
    nose, hood & rear haunches — slashed sharply by Electric Racing Yellow (#F4C824) across doors,
    A-pillars, cabin roof, upper boomerang blade & rear haunch accent stripe!"""
    stealth_palette = [
        (14, 16, 21),
        (22, 25, 33),
        (30, 34, 44),
        (17, 19, 25),
        (38, 43, 54),
        (12, 14, 18),
    ]
    yellow_palette = [
        (234, 184, 20),
        (246, 204, 34),
        (252, 220, 56),
        (224, 170, 16),
        (242, 196, 28),
        (255, 228, 76),
    ]
    obsidian_rgb = (15, 17, 22)

    def eval_island(name, ax, y, z, x_s):
        stealth = _eval_faceted_metallic_3d(ax, y, z, stealth_palette, seed=82, sheen_amp=0.09, scale=1.0)
        yellow = _eval_faceted_metallic_3d(ax, y, z, yellow_palette, seed=182, sheen_amp=0.055, scale=1.15)
        obs = _eval_solid_metallic_3d(ax, y, z, obsidian_rgb, flake_amp=2.8)

        # --- Continuous 3D Electric Racing Yellow Mask (matches Close-Up 08!) ---
        # 1. Entire door, A-pillar, roof & upper boomerang blade sweep
        z_front_y = 0.62 + 0.16 * _smoothstep_np(0.55, 0.92, y)
        # Below boomerang apex (y < 0.62): stops cleanly at boomerang mouth (z ~ -0.44)
        # Above boomerang apex (y >= 0.62): sweeps smoothly back over upper rear shoulder!
        z_rear_y = -0.44 - 0.56 * _smoothstep_np(0.54, 0.84, y)
        m_door_y = (
            _smoothstep_np(z_rear_y - 0.014, z_rear_y + 0.014, z)
            * (1.0 - _smoothstep_np(z_front_y - 0.014, z_front_y + 0.014, z))
            * _smoothstep_np(0.14, 0.17, y)
        )

        # 2. Cabin roof & A-pillars (z in [-0.58..+0.78] on TOP)
        m_roof_y = (
            _smoothstep_np(-0.60, -0.54, z)
            * (1.0 - _smoothstep_np(0.68, 0.78, z))
            * _smoothstep_np(0.76, 0.84, y)
        )

        # 3. Sleek Electric Yellow boomerang upper shoulder taper (ends cleanly at z=-1.14 before OMEGA OILS!)
        t_tip = np.clip((z + 1.14) / 0.34, 0.0, 1.0)
        m_rear_stripe = (
            _smoothstep_np(-1.14, -1.10, z)
            * (1.0 - _smoothstep_np(-0.82, -0.78, z))
            * _smoothstep_np(0.76 + 0.06 * (1.0 - t_tip), 0.79 + 0.06 * (1.0 - t_tip), y)
            * (1.0 - _smoothstep_np(0.89, 0.92, y))
            * _smoothstep_np(0.72, 0.78, ax)
        )

        y_mask = np.clip(np.maximum.reduce([m_door_y, m_roof_y, m_rear_stripe]), 0.0, 1.0)
        # Lower sill stays deep obsidian carbon
        m_sill = 1.0 - _smoothstep_np(0.135, 0.155, y)
        y_mask = y_mask * (1.0 - m_sill)

        rgb = stealth * (1.0 - y_mask[..., None]) + yellow * y_mask[..., None]

        if name == "TOP":
            white_col = np.array([246.0, 248.0, 252.0], dtype=np.float32)

            # Central roof bold obsidian '<' chevrons + crisp obsidian/white side cant-rails on Electric Yellow roof!
            rw_z = np.interp(
                z,
                np.array([-0.54, -0.52, -0.22, 0.08, 0.22, 0.26], dtype=np.float32),
                np.array([0.512, 0.515, 0.538, 0.532, 0.512, 0.506], dtype=np.float32),
            )
            in_roof_z = _smoothstep_np(-0.548, -0.540, z) * (1.0 - _smoothstep_np(0.240, 0.248, z))
            in_roof = in_roof_z * (1.0 - _smoothstep_np(0.390, 0.396, ax))
            c_chev = (z + 0.585) - ax * 0.94
            phase = (c_chev / 0.205) % 1.0
            is_dark_band = _smoothstep_np(0.055, 0.072, phase) * (1.0 - _smoothstep_np(0.475, 0.492, phase))
            roof_rgb = yellow * (1.0 - is_dark_band[..., None]) + obs * is_dark_band[..., None]
            rgb = rgb * (1.0 - in_roof[..., None]) + roof_rgb * in_roof[..., None]
            in_obs_rail = (
                _smoothstep_np(rw_z - 0.058, rw_z - 0.052, ax)
                * (1.0 - _smoothstep_np(rw_z - 0.014, rw_z - 0.008, ax))
                * _smoothstep_np(-0.530, -0.515, z)
                * (1.0 - _smoothstep_np(0.222, 0.236, z))
            )
            rgb = rgb * (1.0 - in_obs_rail[..., None]) + obs * in_obs_rail[..., None]

            # Full-Span Rear Trunk Deck Electric Yellow & Obsidian Checkerboard (|x| <= 0.68, z in [-2.16..-1.65])
            in_chk = (
                _smoothstep_np(-2.162, -2.158, z)
                * (1.0 - _smoothstep_np(-1.652, -1.648, z))
                * (1.0 - _smoothstep_np(0.678, 0.682, ax))
            )
            cz = np.floor((z + 2.160) / 0.085).astype(np.int32)
            cx = np.floor((x_s + 0.680) / 0.085).astype(np.int32)
            chk_dark = (((cz + cx) & 1) == 0).astype(np.float32)
            chk_yel = np.array([246.0, 202.0, 34.0], dtype=np.float32)
            chk_rgb = chk_yel * (1.0 - chk_dark[..., None]) + obs * chk_dark[..., None]
            rgb = rgb * (1.0 - in_chk[..., None]) + chk_rgb * in_chk[..., None]

            # Crisp white longitudinal cowl louver stripes + electric-yellow motorsport cowl dots (NO bulky hood square!)
            in_cowl_stripes = (
                _smoothstep_np(0.860, 0.866, z)
                * (1.0 - _smoothstep_np(0.958, 0.964, z))
                * (1.0 - _smoothstep_np(0.304, 0.310, ax))
            )
            stripe_ph = ((np.abs(x_s) / 0.056) + 0.24) % 1.0
            w_stripe = _smoothstep_np(0.02, 0.06, stripe_ph) * (1.0 - _smoothstep_np(0.46, 0.50, stripe_ph))
            cowl_side_rail = (
                _smoothstep_np(0.295, 0.299, ax)
                * (1.0 - _smoothstep_np(0.311, 0.315, ax))
                * _smoothstep_np(0.860, 0.868, z)
                * (1.0 - _smoothstep_np(0.988, 0.996, z))
            )
            cowl_w_mask = np.clip(np.maximum(in_cowl_stripes * w_stripe, cowl_side_rail), 0.0, 1.0)
            rgb = rgb * (1.0 - cowl_w_mask[..., None]) + white_col * cowl_w_mask[..., None]

            in_cowl_dots = (
                _smoothstep_np(0.962, 0.966, z)
                * (1.0 - _smoothstep_np(0.986, 0.990, z))
                * (1.0 - _smoothstep_np(0.290, 0.296, ax))
            )
            dx_dot = ((x_s + 0.308) % 0.044) - 0.022
            dz_dot = ((z - 0.964) % 0.012) - 0.006
            dot_r = np.hypot(dx_dot, dz_dot)
            dot_mask = in_cowl_dots * (1.0 - _smoothstep_np(0.0036, 0.0052, dot_r))
            rgb = rgb * (1.0 - dot_mask[..., None]) + chk_yel * dot_mask[..., None]

        # Crisp thin electric-yellow speed pinstripe accent along lower rear fender & front splitter lip
        if name in ("LEFT", "RIGHT"):
            p_low = (1.0 - _smoothstep_np(0.005, 0.011, np.abs(y - 0.165))) * (z < -0.45)
            rgb = rgb * (1.0 - p_low[..., None]) + np.array([244.0, 200.0, 36.0], dtype=np.float32) * p_low[..., None]

        if name == "REAR":
            # Sleek electric-yellow upper deck trim bar above VULTURE lettering
            bar_y = (1.0 - _smoothstep_np(0.008, 0.014, np.abs(y - 0.825))) * (ax < 0.86)
            rgb = rgb * (1.0 - bar_y[..., None]) + np.array([244.0, 200.0, 36.0], dtype=np.float32) * bar_y[..., None]

        return rgb

    img = _compose_body_canvas(obsidian_rgb, eval_island)
    _draw_panel_seams(img, dark_body=True)

    # ---------------- Crisp Brand-Free #82 Motorsport Graphics ----------------
    dxl_door = _stamp_dxl_plate("82", hood_mode=False)
    dxl_hood = _stamp_dxl_plate("82", hood_mode=True)
    ign_d = _stamp_ignition(dark=True)
    ign_w = _stamp_ignition(dark=False)
    oils_w = _stamp_omega_oils((248, 250, 255), (244, 200, 36))
    west_d = _stamp_westwind((18, 20, 24))
    apex_w = _stamp_apex_tyres(dark=False)
    apex_d = _stamp_apex_tyres(dark=True)
    vult_y = _stamp_vulture_wordmark((244, 200, 36), wide=True)
    crest = _stamp_vulture_crest(crimson_mode=False)
    pennant = _stamp_racing_pennant()
    tow = _stamp_tow_arrow()

    # 1. DOORS & SIDES (LEFT & RIGHT)
    _paste_both_sides(img, dxl_door, z=0.45, y=0.49, w_m=0.27, h_m=0.355)
    _paste_both_sides(img, ign_d,    z=0.01, y=0.48, w_m=0.48, h_m=0.135, tilt_left_deg=3.0)
    _paste_both_sides(img, west_d,   z=0.05, y=0.67, w_m=0.30, h_m=0.072)
    _paste_both_sides(img, apex_d,   z=0.44, y=0.24, w_m=0.24, h_m=0.044)
    # Front fender cheek on Obsidian Black (cleanly between wheel-arch seam & front corner bevel!)
    _paste_both_sides(img, ign_w,    z=1.735, y=0.500, w_m=0.265, h_m=0.076, tilt_left_deg=9.0)
    _paste_both_sides(img, apex_w,   z=1.66,  y=0.415, w_m=0.155, h_m=0.034)
    # Rear quarter haunch on Obsidian Black (APEX TYRES cleanly below y<=0.60 & aft of bumper seam so wraparound taillight corner stays clean!)
    _paste_both_sides(img, oils_w,   z=-1.46, y=0.815, w_m=0.33, h_m=0.074, tilt_left_deg=-5.0)
    _paste_both_sides(img, apex_w,   z=-1.965, y=0.570, w_m=0.21, h_m=0.040)

    # 2. TOP (Roof Emblem, Hood, Fenders, Rear Quarter)
    roof_emb82 = _stamp_roof_emblem(dark_bg=False)
    px, py = _top(0.0, -0.175)
    _paste_metric(img, roof_emb82, px, py, 0.44, 0.44, PPM_TOP_Z, PPM_TOP_X, rot_deg=0.0)
    px, py = _top(0.0, 1.83)
    _paste_metric(img, oils_w, px, py, 0.56, 0.125, PPM_TOP_Z, PPM_TOP_X, rot_deg=90.0)
    px, py = _top(0.59, 1.36)
    _paste_metric(img, dxl_hood, px, py, 0.30, 0.34, PPM_TOP_Z, PPM_TOP_X, rot_deg=90.0)
    px, py = _top(-0.59, 1.36)
    _paste_metric(img, pennant, px, py, 0.28, 0.185, PPM_TOP_Z, PPM_TOP_X, rot_deg=90.0)
    px, py = _top(0.0, 2.125)
    _paste_metric(img, crest, px, py, 0.115, 0.085, PPM_TOP_Z, PPM_TOP_X, rot_deg=90.0)
    px, py = _top(0.84, -1.50)
    _paste_metric(img, oils_w, px, py, 0.32, 0.072, PPM_TOP_Z, PPM_TOP_X, rot_deg=180.0)
    px, py = _top(-0.84, -1.50)
    _paste_metric(img, oils_w, px, py, 0.32, 0.072, PPM_TOP_Z, PPM_TOP_X, rot_deg=0.0)

    # 3. REAR FASCIA (Electric Yellow V U L T U R E cleanly below 0.742 bevel + OMEGA OILS on obsidian cheeks!)
    px, py = _rear(0.0, 0.695)
    _paste_metric(img, vult_y, px, py, 0.56, 0.056, PPM_END_X, PPM_END_Y)
    for sgn in (1.0, -1.0):
        px, py = _rear(sgn * 0.64, 0.562)
        _paste_metric(img, oils_w, px, py, 0.28, 0.062, PPM_END_X, PPM_END_Y)

    # 4. FRONT FASCIA
    px, py = _front(0.0, 0.475)
    _paste_metric(img, crest, px, py, 0.11, 0.082, PPM_END_X, PPM_END_Y)
    px, py = _front(-0.46, 0.22)
    _paste_metric(img, tow, px, py, 0.075, 0.058, PPM_END_X, PPM_END_Y)

    return img.resize((BODY_OUT_SIZE, BODY_OUT_SIZE), Image.LANCZOS)


# ---------------- Livery 3: #24 Pearl White, Racing Crimson & Carbon Endurance ----------------

def _paint_body_weissrot():
    """#24 Pearl White (#F1F3F7), Vibrant Racing Crimson (#CF161E) & Carbon Endurance GT3!
    Matches ref_09_front34_24.png: Pearl white nose, hood, doors & center roof slashed by racing
    crimson over front fender shoulders, A-pillars, rear buttresses & widebody rear haunches with
    razor-sharp white geometric speed-arrow cutouts!"""
    pearl_rgb = (242, 244, 248)
    carbon_rgb = (20, 22, 28)
    crimson_palette = [
        (206, 20, 28),
        (218, 26, 34),
        (188, 15, 22),
        (212, 22, 30),
        (198, 18, 25),
    ]

    def eval_island(name, ax, y, z, x_s):
        white = _eval_solid_metallic_3d(ax, y, z, pearl_rgb, flake_amp=2.6)
        crim = _eval_faceted_metallic_3d(ax, y, z, crimson_palette, seed=24, sheen_amp=0.055, scale=1.35)
        carb = _eval_solid_metallic_3d(ax, y, z, carbon_rgb, flake_amp=3.0)

        # --- Continuous 3D Racing Crimson Sweeping Overlays (matches ref_09_front34_24.png!) ---
        # 1. Razor-sharp sweeping front fender shoulder stripe arcing cleanly over front wheel arch into A-pillar!
        y_arch_curve = 0.60 + 0.085 * np.clip((z - 1.15) / 0.52, -1.0, 1.0) ** 2
        z_front_crim = 1.56 + 0.42 * np.clip(y - 0.58, 0.0, 0.35)
        m_front_shoulder = (
            _smoothstep_np(0.58, 0.60, z)
            * (1.0 - _smoothstep_np(z_front_crim - 0.010, z_front_crim + 0.010, z))
            * _smoothstep_np(y_arch_curve - 0.008, y_arch_curve + 0.008, y)
            * _smoothstep_np(0.47, 0.49, ax)
        )

        # 2. A-Pillars, roof cant rails & fastback buttresses (leaving central roof crisp Pearl White!)
        m_pillar = (
            _smoothstep_np(-0.90, -0.86, z)
            * (1.0 - _smoothstep_np(0.86, 0.89, z))
            * _smoothstep_np(0.40, 0.42, ax)
            * _smoothstep_np(0.75, 0.77, y)
        )

        # 3. Full widebody rear haunches, rear buttresses & rear fascia (z < -0.78, sweeping forward at top)
        z_rear_crim = -0.82 + 0.34 * _smoothstep_np(0.72, 0.96, y)
        m_rear_full = 1.0 - _smoothstep_np(z_rear_crim - 0.010, z_rear_crim + 0.010, z)

        crim_mask = np.clip(np.maximum.reduce([m_front_shoulder, m_pillar, m_rear_full]), 0.0, 1.0)

        # 4. Crisp Pearl White geometric speed-arrow cutouts across the crimson rear haunch & boomerang blade!
        # A) White boomerang upper arrow extending smoothly from the white door into the rear haunch
        d_boom = np.abs((y - 0.70) - 0.14 * (z + 0.60))
        m_white_boom = (
            (1.0 - _smoothstep_np(0.068, 0.075, d_boom))
            * _smoothstep_np(-1.02, -0.99, z)
            * (1.0 - _smoothstep_np(-0.32, -0.29, z))
            * _smoothstep_np(0.66, 0.70, ax)
        )
        # B) Dramatic forward-swept angular white chevron speed-shards slashing across rear fender haunch!
        s_sh1 = (z + 1.38) + (y - 0.74) * 1.15 - (ax - 0.85) * 0.45
        m_shard1 = (
            (1.0 - _smoothstep_np(0.098, 0.105, np.abs(s_sh1)))
            * _smoothstep_np(-1.76, -1.73, z)
            * (1.0 - _smoothstep_np(-1.02, -0.99, z))
            * _smoothstep_np(0.62, 0.64, y)
        )
        s_sh2 = (z + 1.72) + (y - 0.80) * 1.10 - (ax - 0.82) * 0.40
        m_shard2 = (
            (1.0 - _smoothstep_np(0.068, 0.075, np.abs(s_sh2)))
            * _smoothstep_np(-2.02, -1.99, z)
            * (1.0 - _smoothstep_np(-1.40, -1.37, z))
            * _smoothstep_np(0.66, 0.68, y)
        )
        white_cut = np.clip(np.maximum.reduce([m_white_boom, m_shard1, m_shard2]), 0.0, 1.0)
        crim_mask = crim_mask * (1.0 - white_cut)

        # 5. Tight Carbon hood extractor well + thin crimson racing collar around extractor + lower sill
        t_duct = np.clip((z - 0.985) / 0.580, 0.0, 1.0)
        hw_duct = 0.305 + 0.053 * t_duct + 0.012
        m_duct = (
            (1.0 - _smoothstep_np(hw_duct - 0.005, hw_duct + 0.005, ax))
            * _smoothstep_np(0.968, 0.976, z)
            * (1.0 - _smoothstep_np(1.574, 1.582, z))
            * _smoothstep_np(0.55, 0.62, y)
        )
        m_duct_rim = (
            (1.0 - _smoothstep_np(hw_duct + 0.016, hw_duct + 0.024, ax))
            * _smoothstep_np(0.946, 0.956, z)
            * (1.0 - _smoothstep_np(1.594, 1.604, z))
            * _smoothstep_np(0.55, 0.62, y)
            * (1.0 - m_duct)
        )
        m_sill = 1.0 - _smoothstep_np(0.130, 0.148, y)
        m_sill_pin = (1.0 - _smoothstep_np(0.155, 0.172, y)) * (1.0 - m_sill)

        crim_mask = np.clip(np.maximum.reduce([crim_mask, m_duct_rim, m_sill_pin]), 0.0, 1.0)
        carb_mask = np.clip(np.maximum(m_duct, m_sill), 0.0, 1.0)

        rgb = white * (1.0 - crim_mask[..., None]) + crim * crim_mask[..., None]
        rgb = rgb * (1.0 - carb_mask[..., None]) + carb * carb_mask[..., None]

        # Rear deck crisp pearl white center stripe between taillights so VULTURE reads with maximum contrast!
        if name == "REAR":
            m_bar = (
                _smoothstep_np(0.64, 0.66, y)
                * (1.0 - _smoothstep_np(0.75, 0.77, y))
                * (1.0 - _smoothstep_np(0.32, 0.35, ax))
            )
            rgb = rgb * (1.0 - m_bar[..., None]) + white * m_bar[..., None]
            # Crisp pearl-white horizontal lower bumper highlight bar cleanly below CLOUDSPARK & above rear vents
            m_low_w = (1.0 - _smoothstep_np(0.010, 0.016, np.abs(y - 0.526))) * (ax < 0.88)
            rgb = rgb * (1.0 - m_low_w[..., None]) + white * m_low_w[..., None]

        if name == "TOP":
            # Crisp crimson forward roof header bar across white center roof
            m_rbar = (
                _smoothstep_np(-0.08, -0.05, z)
                * (1.0 - _smoothstep_np(0.14, 0.17, z))
                * (1.0 - _smoothstep_np(0.42, 0.45, ax))
            )
            rgb = rgb * (1.0 - m_rbar[..., None]) + crim * m_rbar[..., None]

        return rgb

    img = _compose_body_canvas(pearl_rgb, eval_island)
    _draw_panel_seams(img, dark_body=False)

    # ---------------- Crisp Brand-Free #24 Motorsport Graphics ----------------
    p24_door = _stamp_24_door_stack(hood_mode=False)
    p24_hood = _stamp_24_door_stack(hood_mode=True)
    omega1 = _stamp_omega_1(light_text=False)
    omega1_w = _stamp_omega_1(light_text=True)
    rfs = _stamp_race_for_science()
    orac = _stamp_omega_racing()
    fran = _stamp_franelli()
    cspark_d = _stamp_cloudspark((34, 38, 46))
    cspark_w = _stamp_cloudspark((250, 252, 255))
    vult_d = _stamp_vulture_wordmark((26, 30, 38), wide=True)
    crest_r = _stamp_vulture_crest(crimson_mode=True)
    tow = _stamp_tow_arrow()

    # 1. DOORS & SIDES (LEFT & RIGHT — matches ref_09_front34_24.png!)
    _paste_both_sides(img, p24_door, z=0.45, y=0.44, w_m=0.25, h_m=0.335)
    _paste_both_sides(img, omega1,   z=0.45, y=0.68, w_m=0.22, h_m=0.056)
    _paste_both_sides(img, rfs,      z=0.08, y=0.47, w_m=0.24, h_m=0.175)
    _paste_both_sides(img, orac,     z=-0.20, y=0.48, w_m=0.21, h_m=0.135)
    # Iconic yellow/red FRANELLI front fender corner & rear quarter tip (cleanly below y<=0.61 wraparound taillight!)
    _paste_both_sides(img, fran,     z=1.745, y=0.455, w_m=0.235, h_m=0.064, tilt_left_deg=7.0)
    _paste_both_sides(img, fran,     z=-2.00, y=0.555, w_m=0.19,  h_m=0.052)

    # 2. TOP (Hood, Fenders, Nose)
    px, py = _top(0.0, 1.66)
    _paste_metric(img, cspark_d, px, py, 0.36, 0.062, PPM_TOP_Z, PPM_TOP_X, rot_deg=90.0)
    px, py = _top(0.0, 1.88)
    _paste_metric(img, omega1, px, py, 0.34, 0.086, PPM_TOP_Z, PPM_TOP_X, rot_deg=90.0)
    px, py = _top(0.64, 1.32)
    _paste_metric(img, p24_hood, px, py, 0.28, 0.30, PPM_TOP_Z, PPM_TOP_X, rot_deg=90.0)
    px, py = _top(-0.64, 1.32)
    _paste_metric(img, omega1_w, px, py, 0.28, 0.072, PPM_TOP_Z, PPM_TOP_X, rot_deg=90.0)
    px, py = _top(0.0, 2.125)
    _paste_metric(img, crest_r, px, py, 0.115, 0.085, PPM_TOP_Z, PPM_TOP_X, rot_deg=90.0)

    # 3. REAR FASCIA (Crisp charcoal V U L T U R E cleanly below 0.742 bevel + CLOUDSPARK on crimson cheeks!)
    px, py = _rear(0.0, 0.695)
    _paste_metric(img, vult_d, px, py, 0.56, 0.056, PPM_END_X, PPM_END_Y)
    for sgn in (1.0, -1.0):
        px, py = _rear(sgn * 0.64, 0.568)
        _paste_metric(img, cspark_w, px, py, 0.26, 0.046, PPM_END_X, PPM_END_Y)

    # 4. FRONT FASCIA (Nose V-crest + FRANELLI edge peek + TOW arrow)
    px, py = _front(0.0, 0.475)
    _paste_metric(img, crest_r, px, py, 0.11, 0.082, PPM_END_X, PPM_END_Y)
    px, py = _front(-0.46, 0.22)
    _paste_metric(img, tow, px, py, 0.075, 0.058, PPM_END_X, PPM_END_Y)

    return img.resize((BODY_OUT_SIZE, BODY_OUT_SIZE), Image.LANCZOS)


# ---------------- 2048x2048 4x4 PBR Details Atlas (Exact spec.py Tile Contract!) ----------------

def _paint_details_atlas():
    """Render 2048x2048 4x4 PBR tile atlas (512x512 per tile) matching spec.py's exact 4x4 grid:
      Row 0: (0,0) 2x2 Twill Carbon Fiber   (1,0) Satin Matte Black Trim   (2,0) Hex Radiator Mesh       (3,0) Brushed Billet Aluminum
      Row 1: (0,1) Mirror Chrome Reflector   (1,1) Heat-Tinted Exhaust      (2,1) Cast Alloy V8 Plenum    (3,1) Crinkle Racing Crimson
      Row 2: (0,2) Pure White 24h LED Lens   (1,2) Smoked Headlamp + DRL    (2,2) Glowing Ruby Chevron    (3,2) Rear Rain LED Grid
      Row 3: (0,3) Charcoal Wheel Liner      (1,3) Pure Matte Charcoal Cabin(2,3) Slotted Brake Rotor     (3,3) Gold/Amber Brake Caliper
    """
    T = 512
    atlas = Image.new("RGB", (T * 4, T * 4), (18, 20, 24))
    yy, xx = np.mgrid[0:T, 0:T].astype(np.float32)
    u = xx / T
    v = yy / T

    def paste_tile(col, row, tile_im):
        atlas.paste(tile_im, (col * T, row * T))

    # --- (0,0) Rich Glossy Autoclave Motorsport 2x2 Diagonal Twill Carbon Fiber (V4 Filmreferenz)! ---
    # 2x supersampled (1024 -> 512 LANCZOS) with 48 periodic tows (divisible by 4 -> 100% seamless 2x2 twill,
    # 10.67 px/tow at 512px -> legible real autoclave carbon from top-down AND close-up, NEVER flat grey!)
    T_cf = T * 2  # 1024x1024 supersampled synthesis
    yy_cf, xx_cf = np.mgrid[0:T_cf, 0:T_cf].astype(np.float32)
    tow_cf = T_cf / 48.0  # 48 tows -> 21.33 px at 1024 -> 10.67 px per tow at 512px!
    gx = xx_cf / tow_cf
    gy = yy_cf / tow_cf
    ix = np.floor(gx).astype(np.int32)
    iy = np.floor(gy).astype(np.int32)
    fx = gx - ix  # [0..1] across tow width
    fy = gy - iy  # [0..1] along tow length
    phase = (ix + iy) & 3
    is_warp = phase < 2  # 2 over, 2 under -> authentic 2x2 diagonal twill!

    # Sculpted cylindrical anisotropic carbon fiber tow crowns + realistic micro-filament striations
    warp_arch = (np.sin(fx * math.pi) ** 0.72) * (0.72 + 0.28 * np.sin((fy + (phase == 1) * 0.5) * math.pi * 0.85))
    weft_arch = (np.sin(fy * math.pi) ** 0.72) * (0.72 + 0.28 * np.sin((fx + (phase == 3) * 0.5) * math.pi * 0.85))
    fil_warp = 2.6 * np.sin(fx * math.pi * 10.0) * (np.sin(fx * math.pi) ** 0.5)
    fil_weft = 2.0 * np.sin(fy * math.pi * 10.0) * (np.sin(fy * math.pi) ** 0.5)

    # Crisp dark epoxy resin inter-tow crevices giving genuine 3D autoclave weave relief
    crev_x = 1.0 - np.exp(-((np.minimum(fx, 1.0 - fx)) / 0.13) ** 2)
    crev_y = 1.0 - np.exp(-((np.minimum(fy, 1.0 - fy)) / 0.13) ** 2)
    crev = 0.56 + 0.44 * (crev_x * crev_y)

    # Subtle glossy autoclave clearcoat diagonal sheen & organic resin variation
    u_cf = xx_cf / T_cf
    v_cf = yy_cf / T_cf
    clearcoat = 2.2 * np.sin((u_cf + v_cf) * math.pi * 2.0 + 0.4)
    n_cf = (spec.fbm_2d(T_cf, T_cf, (8, 32), seed=301) - 0.5) * 2.0

    # Deep rich autoclave charcoal (#16191F resin/weft -> #282D36..#2F3642 crisp warp sheen!)
    lum_warp = (16.5 + 28.0 * warp_arch + fil_warp) * crev
    lum_weft = (13.0 + 14.0 * weft_arch + fil_weft) * crev
    cf_lum = np.where(is_warp, lum_warp, lum_weft) + clearcoat + n_cf
    t00_ss = np.stack([
        np.clip(cf_lum - 2.0, 10, 46),
        np.clip(cf_lum,       12, 50),
        np.clip(cf_lum + 5.5, 15, 58),
    ], axis=-1).astype(np.uint8)
    paste_tile(0, 0, Image.fromarray(t00_ss, "RGB").resize((T, T), Image.LANCZOS))

    # --- (1,0) Satin Matte Black Trim & Rubber Seals ---
    n_bk = spec.fbm_2d(T, T, (16, 48, 128), seed=310)
    grain = np.random.default_rng(311).normal(0.0, 2.0, (T, T)).astype(np.float32)
    bk = 22.0 + 10.0 * (n_bk - 0.5) + grain
    t10 = np.stack([
        np.clip(bk, 8, 52),
        np.clip(bk + 1.0, 9, 54),
        np.clip(bk + 3.0, 11, 58),
    ], axis=-1).astype(np.uint8)
    paste_tile(1, 0, Image.fromarray(t10, "RGB"))

    # --- (2,0) Deep High-Contrast Hexagonal Dark Metal Radiator & Intake Mesh! ---
    # Exact periodic 2D Euclidean Voronoi hexagonal honeycomb lattice (16 cols x 9 double-rows -> 512x512 exact tile!)
    hx = 512.0 / 24.0   # 21.333 px horizontal hex pitch
    hy = 512.0 / 14.0   # 36.571 px vertical double-row pitch (~ sqrt(3)*21.33 = 36.95 -> near-perfect regular hexagons!)
    px1 = ((xx + hx * 0.5) % hx) - hx * 0.5
    py1 = ((yy + hy * 0.5) % hy) - hy * 0.5
    px2 = (xx % hx) - hx * 0.5
    py2 = (yy % hy) - hy * 0.5

    # Compute exact distance to nearest & second-nearest hex cell center -> razor-sharp continuous 6-sided walls!
    r1 = np.hypot(px1, py1)
    r2 = np.hypot(px2, py2)
    # Also check adjacent horizontal neighbors on same sub-lattice for vertical hex walls
    r1_l = np.hypot(px1 + hx, py1)
    r1_r = np.hypot(px1 - hx, py1)
    r2_l = np.hypot(px2 + hx, py2)
    r2_r = np.hypot(px2 - hx, py2)
    all_d = np.stack([r1, r2, r1_l, r1_r, r2_l, r2_r], axis=0)
    part = np.partition(all_d, 1, axis=0)
    d_near = part[0]
    d_second = part[1]
    # Exact distance to nearest Voronoi hexagon wall (0.0 at rib centerline, increases toward cell hole center!)
    wall_dist = (d_second - d_near) * 0.5
    # Crisp 2.4px thick beveled anodized dark-gunmetal hex ribs leaving deep open black radiator cavities!
    rib_half_w = 2.15
    rib_mask = 1.0 - _smoothstep_np(rib_half_w - 0.75, rib_half_w + 0.55, wall_dist)
    # 3D cylindrical crown + top-lit bevel specular highlight across each hex rib
    rib_crown = np.clip(1.0 - (wall_dist / (rib_half_w + 0.4)) ** 2, 0.0, 1.0)
    dy_near = np.where(r1 <= r2, py1, py2)
    top_lit = np.clip(-dy_near / (hy * 0.30), -0.45, 1.0)
    void_lum = 5.0 + 4.0 * np.clip(d_near / (hx * 0.55), 0.0, 1.0) ** 2
    rib_lum = 44.0 + 48.0 * rib_crown + 28.0 * np.maximum(top_lit, 0.0) - 10.0 * np.maximum(-top_lit, 0.0)
    hlum = void_lum * (1.0 - rib_mask) + rib_lum * rib_mask
    t20 = np.stack([
        np.clip(hlum - 1.5, 4, 138),
        np.clip(hlum, 5, 142),
        np.clip(hlum + 5.5, 7, 154),
    ], axis=-1).astype(np.uint8)
    paste_tile(2, 0, Image.fromarray(t20, "RGB"))

    # --- (3,0) Fine Brushed Anodized Aluminum / Billet Titanium ---
    n_al = spec.fbm_2d(T, T, (4, 16, 48), seed=320)
    streak_1d = np.random.default_rng(321).normal(0.0, 1.0, (T, 1)).astype(np.float32)
    streak_2d = np.random.default_rng(322).normal(0.0, 1.0, (T, 16)).astype(np.float32)
    streak_up = np.asarray(Image.fromarray(np.clip(streak_2d * 40 + 128, 0, 255).astype(np.uint8)).resize((T, T), Image.BILINEAR), dtype=np.float32) / 255.0 - 0.5
    sheen = 16.0 * np.sin(v * math.pi * 2.0 + 0.35)
    al_lum = 180.0 + 18.0 * (n_al - 0.5) + 12.0 * streak_1d + 32.0 * streak_up + sheen
    t30 = np.stack([
        np.clip(al_lum - 2.0, 80, 245),
        np.clip(al_lum + 0.5, 84, 248),
        np.clip(al_lum + 6.0, 90, 254),
    ], axis=-1).astype(np.uint8)
    paste_tile(3, 0, Image.fromarray(t30, "RGB"))

    # --- (0,1) Mirror Chrome Reflector / Wing Mirror Glass ---
    n_ch = spec.fbm_2d(T, T, (4, 12), seed=330)
    band = (
        220.0
        + 32.0 * np.exp(-((v - 0.20) / 0.14) ** 2)
        - 74.0 * np.exp(-((v - 0.50) / 0.08) ** 2)
        + 26.0 * np.exp(-((v - 0.72) / 0.13) ** 2)
        - 22.0 * np.exp(-((v - 0.90) / 0.10) ** 2)
        + 10.0 * np.sin(u * math.pi * 2.0)
        + 6.0 * (n_ch - 0.5)
    )
    t01 = np.stack([
        np.clip(band - 4.0, 38, 252),
        np.clip(band, 42, 254),
        np.clip(band + 8.0, 50, 255),
    ], axis=-1).astype(np.uint8)
    paste_tile(0, 1, Image.fromarray(t01, "RGB"))

    # --- (1,1) Heat-Tinted Brushed Stainless / Inconel Racing Exhaust Gradient ---
    n_ex = spec.fbm_2d(T, T, (6, 24, 64), seed=340)
    ex_br = np.random.default_rng(341).normal(0.0, 5.5, (T, 1)).astype(np.float32)
    # Authentic titanium/stainless temper spectrum along v: raw -> straw gold -> bronze -> violet-blue -> soot
    g_gold = np.exp(-((v - 0.36) / 0.18) ** 2)
    g_bronze = np.exp(-((v - 0.56) / 0.14) ** 2)
    g_blue = np.exp(-((v - 0.74) / 0.12) ** 2)
    g_soot = np.exp(-((v - 0.95) / 0.09) ** 2)
    # Subtle circular TIG weld rings
    weld = np.exp(-((np.abs(v - 0.25)) / 0.012) ** 2) + np.exp(-((np.abs(v - 0.65)) / 0.012) ** 2)
    spec_u = 1.0 + 0.18 * np.cos((u - 0.30) * math.pi * 2.0)
    ex_r = (164.0 + 44.0 * g_gold + 20.0 * g_bronze - 72.0 * g_blue - 108.0 * g_soot + 18.0 * weld + 18.0 * (n_ex - 0.5) + ex_br) * spec_u
    ex_g = (158.0 + 18.0 * g_gold - 28.0 * g_bronze - 52.0 * g_blue - 106.0 * g_soot + 14.0 * weld + 16.0 * (n_ex - 0.5) + ex_br) * spec_u
    ex_b = (152.0 - 46.0 * g_gold - 54.0 * g_bronze + 22.0 * g_blue - 98.0 * g_soot + 10.0 * weld + 15.0 * (n_ex - 0.5) + ex_br) * spec_u
    t11 = np.stack([np.clip(ex_r, 18, 244), np.clip(ex_g, 16, 236), np.clip(ex_b, 18, 234)], axis=-1).astype(np.uint8)
    paste_tile(1, 1, Image.fromarray(t11, "RGB"))

    # --- (2,1) Cast Sandblasted Alloy V8 Intake Plenum Texture ---
    n_c1 = spec.fbm_2d(T, T, (6, 24, 64), seed=350)
    n_c2 = spec.fbm_2d(T, T, (32, 96, 192), seed=351)
    peb = np.clip(np.random.default_rng(352).normal(0.0, 1.0, (T, T)).astype(np.float32), -2.5, 2.5) * 7.5
    # Subtle machined casting ribs across plenum
    rib_p = 10.0 * np.exp(-((((v * 6.0) % 1.0) - 0.5) / 0.08) ** 2)
    cast = 148.0 + 26.0 * (n_c1 - 0.5) + 16.0 * (n_c2 - 0.5) + peb + rib_p
    t21 = np.stack([
        np.clip(cast - 2.0, 72, 224),
        np.clip(cast, 75, 226),
        np.clip(cast + 5.0, 80, 234),
    ], axis=-1).astype(np.uint8)
    paste_tile(2, 1, Image.fromarray(t21, "RGB"))

    # --- (3,1) Crinkle Racing Crimson (V8 Valve Covers & Front Tow Strap Weave!) ---
    cr1 = spec.fbm_2d(T, T, (16, 48, 128), seed=360)
    cr2 = spec.fbm_2d(T, T, (32, 96, 192), seed=361)
    stip = np.random.default_rng(362).normal(0.0, 1.0, (T, T)).astype(np.float32)
    wrinkle = 1.0 - np.abs(cr1 * 2.0 - 1.0)
    pebble = 1.0 - np.abs(cr2 * 2.0 - 1.0)
    h_cr = 0.52 * (wrinkle ** 1.4) + 0.32 * (pebble ** 1.2) + 0.16 * np.clip(stip * 0.3 + 0.5, 0.0, 1.0)
    gx_c = np.roll(h_cr, -1, axis=1) - np.roll(h_cr, 1, axis=1)
    gy_c = np.roll(h_cr, -1, axis=0) - np.roll(h_cr, 1, axis=0)
    lit = np.clip((gx_c + gy_c) * 3.0, -0.5, 0.55)
    # Subtle fine high-tensile fabric micro-weave overlay so tow straps ALSO read crisp!
    weave = 6.0 * np.sin(xx * math.pi / 4.0) * np.sin(yy * math.pi / 4.0)
    r_cr = 198.0 + 42.0 * (h_cr - 0.5) + 52.0 * lit + weave
    g_cr = 20.0 + 10.0 * (h_cr - 0.5) + 18.0 * np.maximum(lit, 0.0)
    b_cr = 26.0 + 12.0 * (h_cr - 0.5) + 20.0 * np.maximum(lit, 0.0)
    t31 = np.stack([np.clip(r_cr, 56, 248), np.clip(g_cr, 6, 62), np.clip(b_cr, 8, 70)], axis=-1).astype(np.uint8)
    paste_tile(3, 1, Image.fromarray(t31, "RGB"))

    # --- (0,2) Pure Luminous White 24h Endurance LED Crystal Optics (+ clean luminous edge for J-blade DRL!) ---
    cx, cy = T * 0.5, T * 0.5
    dx = (xx - cx) / (T * 0.48)
    dy = (yy - cy) / (T * 0.48)
    rad = np.hypot(dx, dy)
    ang = np.arctan2(dy, dx)

    # Intense pure-white central LED SMD emitter die + precision concentric Fresnel lens rings + crystal micro-bevel halo
    core_die = np.exp(-((rad) / 0.38) ** 2.4)
    # Crisp sawtooth optical Fresnel crystal lens steps (zero blurry cellular dots!)
    fr_saw = (rad * 9.0) % 1.0
    in_fres = _smoothstep_np(0.20, 0.30, rad) * (1.0 - _smoothstep_np(0.80, 0.85, rad))
    fresnel_opt = (9.5 * (1.0 - fr_saw) - 4.0) * in_fres
    # Delicate crisp 16-facet diamond reflector prism glints inside mid optical ring
    prism_16 = 6.0 * (np.abs(np.cos(ang * 8.0)) - 0.5) * _smoothstep_np(0.34, 0.44, rad) * (1.0 - _smoothstep_np(0.78, 0.84, rad))
    # Razor-fine optical refraction bevel hairline right inside outer micro-bevel ring (rad ~ 0.845)
    inner_groove = np.exp(-((rad - 0.845) / 0.015) ** 2)
    # Sleek luminous silver-crystal micro-bevel halo ring (rad in [0.855..0.935] — aligns cleanly to LED dome edge!)
    halo_ring = _smoothstep_np(0.850, 0.865, rad) * (1.0 - _smoothstep_np(0.925, 0.942, rad))
    halo_val = 212.0 + 30.0 * np.cos(ang + 0.65)
    # Frosted luminous cool-white outer optic edge (rad > 0.935) keeps J-blade DRL 100% uniformly pure luminous white!
    outer_frost = _smoothstep_np(0.925, 0.945, rad)

    base_lens = 230.0 + 25.0 * core_die + fresnel_opt + prism_16 - 34.0 * inner_groove
    lens_r = base_lens - 6.0 * (1.0 - core_die)
    lens_g = base_lens - 1.5 * (1.0 - core_die)
    lens_b = base_lens + 8.0 * (1.0 - core_die)

    lr = lens_r * (1.0 - halo_ring) + (halo_val - 4.0) * halo_ring
    lg = lens_g * (1.0 - halo_ring) + halo_val * halo_ring
    lb = lens_b * (1.0 - halo_ring) + (halo_val + 10.0) * halo_ring

    lr = lr * (1.0 - outer_frost) + 236.0 * outer_frost
    lg = lg * (1.0 - outer_frost) + 242.0 * outer_frost
    lb = lb * (1.0 - outer_frost) + 252.0 * outer_frost

    t02 = np.stack([np.clip(lr, 140, 255), np.clip(lg, 146, 255), np.clip(lb, 158, 255)], axis=-1).astype(np.uint8)
    paste_tile(0, 2, Image.fromarray(t02, "RGB"))

    # --- (1,2) Smoked Headlamp Deep Obsidian Bezel + Brushed-Aluminum Projector Rings + Razor-Crisp White DRL! ---
    n_hl = spec.fbm_2d(T, T, (8, 32), seed=370)
    # Subtle micro-milled dark satin obsidian cooling fins (deep luxury contrast, never pale grey stripes!)
    micro_fin = 3.2 * np.sin(v * math.pi * 64.0)
    diag_gloss = 10.0 * np.exp(-(((u * 0.65 + v * 0.75) - 0.56) / 0.14) ** 2)
    base_hl = 13.5 + 4.5 * (n_hl - 0.5) + micro_fin + diag_gloss
    sr = base_hl.copy()
    sg = base_hl + 1.5
    sb = base_hl + 4.5

    # Twin recessed optical LED projector lenses + crisp machined brushed-aluminum reflector rings!
    for u_p, v_p in ((0.33, 0.44), (0.67, 0.44)):
        du_p = u - u_p
        dv_p = v - v_p
        rp = np.hypot(du_p, dv_p)
        ap = np.arctan2(dv_p, du_p)

        # Recessed smoked obsidian-sapphire projector glass dome (rp < 0.116)
        in_dome = 1.0 - _smoothstep_np(0.112, 0.118, rp)
        dome_grad = np.clip(1.0 - (rp / 0.116) ** 2, 0.0, 1.0)
        # Cool sapphire-cyan multi-coat anti-reflective crescent + pinpoint optical glint
        ar_glint = np.exp(-(((du_p + 0.032) ** 2 + (dv_p + 0.034) ** 2) / 0.0022))
        hot_spec = np.exp(-(((du_p + 0.042) ** 2 + (dv_p + 0.044) ** 2) / 0.00022))
        dome_r = 9.0 + 18.0 * dome_grad + 34.0 * ar_glint + 195.0 * hot_spec
        dome_g = 11.0 + 22.0 * dome_grad + 62.0 * ar_glint + 210.0 * hot_spec
        dome_b = 18.0 + 36.0 * dome_grad + 112.0 * ar_glint + 232.0 * hot_spec
        sr = sr * (1.0 - in_dome) + dome_r * in_dome
        sg = sg * (1.0 - in_dome) + dome_g * in_dome
        sb = sb * (1.0 - in_dome) + dome_b * in_dome

        # Crisp brushed-aluminum chamfered projector reflector ring (rp in [0.116..0.160])
        in_ring = _smoothstep_np(0.114, 0.120, rp) * (1.0 - _smoothstep_np(0.156, 0.162, rp))
        chamfer_groove = np.exp(-((rp - 0.138) / 0.004) ** 2)
        brushed_aniso = 26.0 * np.cos(ap * 2.0 + 0.75) + 12.0 * np.sin(rp * math.pi * 120.0)
        ring_lum = 196.0 + brushed_aniso - 44.0 * chamfer_groove
        sr = sr * (1.0 - in_ring) + (ring_lum - 4.0) * in_ring
        sg = sg * (1.0 - in_ring) + ring_lum * in_ring
        sb = sb * (1.0 - in_ring) + (ring_lum + 10.0) * in_ring

    # Razor-crisp high-contrast brilliant pure-white DRL fiber-optic light-guide blade (v in [0.835..0.905])
    drl_x = _smoothstep_np(0.035, 0.052, u) * (1.0 - _smoothstep_np(0.948, 0.965, u))
    drl_blade = _smoothstep_np(0.832, 0.844, v) * (1.0 - _smoothstep_np(0.896, 0.908, v)) * drl_x
    drl_halo = np.exp(-((v - 0.870) / 0.042) ** 2) * _smoothstep_np(0.02, 0.06, u) * (1.0 - _smoothstep_np(0.94, 0.98, u))
    # Precision vertical micro-prism fiber-optic lines inside the glowing DRL bar
    drl_prism = 6.0 * np.cos(xx * math.pi / 4.0)
    sr = sr + 96.0 * drl_halo * (1.0 - drl_blade)
    sg = sg + 114.0 * drl_halo * (1.0 - drl_blade)
    sb = sb + 148.0 * drl_halo * (1.0 - drl_blade)
    sr = sr * (1.0 - drl_blade) + (252.0 + drl_prism) * drl_blade
    sg = sg * (1.0 - drl_blade) + (254.0 + drl_prism) * drl_blade
    sb = sb * (1.0 - drl_blade) + 255.0 * drl_blade

    t12 = np.stack([np.clip(sr, 8, 255), np.clip(sg, 10, 255), np.clip(sb, 14, 255)], axis=-1).astype(np.uint8)
    paste_tile(1, 2, Image.fromarray(t12, "RGB"))

    # --- (2,2) Jewel-Like Luminous Ruby-Crimson Optical Chevron Taillight Guide (V4 Filmreferenz)! ---
    # Calibrated 1:1 to mechanics.py _v_prof (v_tile=0.118 dark smoked cherry bevel -> v_tile=0.354..0.50
    # intense luminous pure ruby-crimson core!) with cool ruby-blue balance preventing Cycles AgX coral/orange shift!
    dv_ruby = np.abs(v - 0.50)
    # Rich dark-cherry edges (dv ~ 0.38..0.50) -> jewel-bright ruby optical core (dv <= 0.16, hits _v_prof=0.34!)
    core_v = 1.0 - _smoothstep_np(0.135, 0.415, dv_ruby)
    # Near-uniform full-length illumination across u so wraparound side-visible chevron tips glow brightly!
    core_u = 0.92 + 0.08 * (1.0 - _smoothstep_np(0.42, 0.50, np.abs(u - 0.50)))
    ruby_grad = np.clip((core_v ** 1.15) * core_u, 0.0, 1.0)
    # Subtle jewel PMMA optical micro-prism vertical flutes + fine crystalline lens facet sparkle
    flutes = 0.65 * np.cos(xx * math.pi / 4.0) + 0.35 * np.sin(xx * math.pi / 6.0) * np.sin(yy * math.pi / 6.0)
    tr = 62.0 + 168.0 * ruby_grad + 11.0 * flutes * (0.28 + 0.72 * ruby_grad)
    tg = 2.0 + 4.5 * (ruby_grad ** 1.6) + 1.0 * np.maximum(flutes, 0.0) * ruby_grad
    tb = 7.5 + 12.0 * (ruby_grad ** 1.25) + 1.5 * np.maximum(flutes, 0.0) * ruby_grad
    t22 = np.stack([np.clip(tr, 54, 238), np.clip(tg, 2, 8), np.clip(tb, 6, 22)], axis=-1).astype(np.uint8)
    paste_tile(2, 2, Image.fromarray(t22, "RGB"))

    # --- (3,2) Intense Ruby-Crimson FIA Rain Light LED Grid! ---
    # 5x5 matrix of intense glowing FIA ruby-crimson LED diodes in dark reflector bezel
    n_led = 5.0
    lu = ((u * n_led) % 1.0) - 0.5
    lv = ((v * n_led) % 1.0) - 0.5
    ld = np.hypot(lu, lv)
    diode_halo = np.exp(-((ld) / 0.29) ** 2)
    diode_hot = np.exp(-((ld) / 0.11) ** 2)
    in_housing = (u > 0.04) & (u < 0.96) & (v > 0.04) & (v < 0.96)
    rr = np.where(in_housing, 24.0 + 225.0 * diode_halo + 42.0 * diode_hot, 14.0)
    rg = np.where(in_housing, 3.0 + 12.0 * diode_halo + 105.0 * diode_hot, 12.0)
    rb = np.where(in_housing, 6.0 + 16.0 * diode_halo + 95.0 * diode_hot, 14.0)
    t32 = np.stack([np.clip(rr, 8, 255), np.clip(rg, 3, 165), np.clip(rb, 5, 155)], axis=-1).astype(np.uint8)
    paste_tile(3, 2, Image.fromarray(t32, "RGB"))

    # --- (0,3) Deep Charcoal Wheel-Well Liner Void ---
    n_wl = spec.fbm_2d(T, T, (12, 48), seed=380)
    wl = 10.0 + 5.0 * n_wl
    t03 = np.stack([wl, wl + 0.5, wl + 1.5], axis=-1).astype(np.uint8)
    paste_tile(0, 3, Image.fromarray(t03, "RGB"))

    # --- (1,3) Pure Dark Matte Charcoal Cockpit Interior (#121418, ZERO red tint!) ---
    n_cb = spec.fbm_2d(T, T, (16, 64, 160), seed=390)
    suede = np.random.default_rng(391).normal(0.0, 1.8, (T, T)).astype(np.float32)
    cb = 18.0 + 6.5 * (n_cb - 0.5) + suede
    t13 = np.stack([
        np.clip(cb, 10, 34),
        np.clip(cb + 2.0, 12, 36),
        np.clip(cb + 6.0, 15, 42),
    ], axis=-1).astype(np.uint8)
    paste_tile(1, 3, Image.fromarray(t13, "RGB"))

    # --- (2,3) Radial-Turned Metallic Steel Brake Rotor with Dark Cooling Slots! ---
    # Concentric brushed brake disc surface + curved dark J-slots + dark anodized center hat
    score = 10.0 * np.sin(rad * math.pi * 68.0) + 6.0 * np.sin(rad * math.pi * 145.0)
    aniso = 22.0 * np.cos(ang * 2.0 + 0.7)
    rotor_lum = 152.0 + score + aniso + 10.0 * (spec.fbm_2d(T, T, (8, 32), seed=400) - 0.5)
    # 12 angled radial dark endurance cooling slots across friction ring (rad in [0.44..0.94])
    slot_ph = np.sin(ang * 12.0 + rad * 4.2)
    in_friction = (rad >= 0.42) & (rad <= 0.95)
    is_slot = in_friction & (slot_ph > 0.91)
    # Dark anodized central rotor bell hat (rad < 0.40) + outer dark rim (rad > 0.96)
    is_hat = rad < 0.40
    is_outer = rad > 0.96
    # 10 machined hat mounting bobbins at rad ~ 0.37
    bobbin = (np.abs(rad - 0.36) < 0.032) & (np.cos(ang * 10.0) > 0.78)
    rot_r = np.where(is_outer, 24.0, np.where(is_hat, 34.0 + 8.0 * np.cos(ang), np.where(is_slot, 28.0, rotor_lum)))
    rot_g = np.where(is_outer, 26.0, np.where(is_hat, 36.0 + 8.0 * np.cos(ang), np.where(is_slot, 30.0, rotor_lum + 2.0)))
    rot_b = np.where(is_outer, 30.0, np.where(is_hat, 42.0 + 8.0 * np.cos(ang), np.where(is_slot, 34.0, rotor_lum + 7.0)))
    rot_r = np.where(bobbin, 186.0, rot_r)
    rot_g = np.where(bobbin, 190.0, rot_g)
    rot_b = np.where(bobbin, 198.0, rot_b)
    t23 = np.stack([np.clip(rot_r, 12, 245), np.clip(rot_g, 14, 248), np.clip(rot_b, 16, 252)], axis=-1).astype(np.uint8)
    paste_tile(2, 3, Image.fromarray(t23, "RGB"))

    # --- (3,3) Anodized Metallic Endurance Gold/Amber Brake Caliper Finish! ---
    n_cal = spec.fbm_2d(T, T, (8, 32, 96), seed=410)
    bead_c = np.random.default_rng(411).normal(0.0, 2.5, (T, T)).astype(np.float32)
    cal_sheen = (
        1.0
        + 0.22 * np.exp(-((v - 0.28) / 0.16) ** 2)
        - 0.20 * np.exp(-((v - 0.74) / 0.18) ** 2)
        + 0.08 * np.sin(u * math.pi * 2.0)
    )
    cal_r = 218.0 * cal_sheen + 16.0 * (n_cal - 0.5) + bead_c
    cal_g = 158.0 * cal_sheen + 12.0 * (n_cal - 0.5) + bead_c * 0.8
    cal_b = 30.0 * cal_sheen + 6.0 * (n_cal - 0.5) + bead_c * 0.4
    t33 = np.stack([np.clip(cal_r, 85, 252), np.clip(cal_g, 56, 212), np.clip(cal_b, 8, 92)], axis=-1).astype(np.uint8)
    paste_tile(3, 3, Image.fromarray(t33, "RGB"))

    return atlas


# ---------------- 1024x1024 RGBA Smoked Glass + Ceramic Frit + VULTURE Sunstrip ----------------

def _paint_glass_texture():
    """Render 1024x1024 RGBA smoked dark automotive polycarbonate glass (alpha strictly < 0.78 on clear/smoked
    glazing!) with opaque black ceramic frit perimeter border + dot-matrix fade AND a smoothly arched concave
    wraparound opaque windshield sunstrip + curved bold white 'V U L T U R E' lettering (alpha >= 0.96)!"""
    S = 1024
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    u = xx / S
    v = yy / S  # PIL top-down: v=0 is TOP of windshield (roof header, Blender v=1.0!)

    # Diagonal subtle sky-reflection sheen across dark smoked polycarbonate
    diag = u * 0.70 + v * 0.71
    sheen = (
        0.55 * np.exp(-((diag - 0.38) / 0.14) ** 2)
        + 0.30 * np.exp(-((diag - 0.76) / 0.16) ** 2)
    )
    edge_d = np.minimum(np.minimum(u, 1.0 - u), np.minimum(v, 1.0 - v))
    fresnel = np.exp(-((edge_d) / 0.09) ** 2)

    # Rich dark cool charcoal-slate automotive polycarbonate tint (strictly alpha in [138..184] -> [0.54..0.72] < 0.78!)
    r = 22.0 + 48.0 * sheen - 8.0 * fresnel
    g = 26.0 + 54.0 * sheen - 8.0 * fresnel
    b = 34.0 + 64.0 * sheen - 6.0 * fresnel
    a = np.clip(142.0 + 18.0 * sheen + 22.0 * fresnel, 138.0, 184.0)

    # Smooth concave wraparound parabolic arch for the windshield sunstrip lower edge:
    # Deepest at center (py=232), curving smoothly up toward roof header at A-pillar edges (py=150)
    # so in top-down view V U L T U R E hugs the curved roof header naturally! (Strictly clear of side/V8 glass py>=430!)
    du = (u - 0.5) * 2.0
    strip_y = 232.0 - 82.0 * (du ** 2)

    # Authentic ceramic frit halftone dot-matrix transition following the curved sunstrip edge & perimeter border!
    dot_grid = np.hypot(((xx % 8.0) - 4.0) / 4.0, ((yy % 8.0) - 4.0) / 4.0)
    t_strip = np.clip((yy - strip_y) / 34.0, 0.0, 1.0)
    in_strip_dots = (yy >= strip_y) & (yy <= strip_y + 34.0) & (dot_grid < (1.0 - t_strip) * 0.85)
    edge_px = np.minimum(np.minimum(xx, S - 1 - xx), S - 1 - yy)
    t_edge = np.clip((edge_px - 24.0) / 24.0, 0.0, 1.0)
    in_edge_dots = (edge_px >= 24.0) & (edge_px <= 48.0) & (dot_grid < (1.0 - t_edge) * 0.82)

    frit_dots = in_strip_dots | in_edge_dots
    r = np.where(frit_dots, 11.0, r)
    g = np.where(frit_dots, 13.0, g)
    b = np.where(frit_dots, 17.0, b)
    a = np.where(frit_dots, 248.0, a)

    # Opaque glossy obsidian arched windshield sunstrip (alpha = 254 >= 0.96, razor-clean 1.5px AA edge)
    in_sunstrip = yy <= strip_y
    # Subtle satin-graphite curved pinline accent hugging the lower edge of the sunstrip
    in_pin = (yy >= strip_y - 2.5) & (yy <= strip_y) & (xx >= 26.0) & (xx <= S - 27.0)
    r = np.where(in_sunstrip, np.where(in_pin, 56.0, 10.0), r)
    g = np.where(in_sunstrip, np.where(in_pin, 62.0, 12.0), g)
    b = np.where(in_sunstrip, np.where(in_pin, 72.0, 16.0), b)
    a = np.where(in_sunstrip, 254.0, a)

    # Opaque black ceramic frit border around all 4 glass perimeter edges (alpha = 252 >= 0.96)
    in_border = (xx < 26.0) | (xx >= S - 26.0) | (yy < 26.0) | (yy >= S - 26.0)
    r = np.where(in_border, 10.0, r)
    g = np.where(in_border, 12.0, g)
    b = np.where(in_border, 16.0, b)
    a = np.where(in_border, 252.0, a)

    rgba = np.stack([
        np.clip(r, 0, 255),
        np.clip(g, 0, 255),
        np.clip(b, 0, 255),
        np.clip(a, 0, 255),
    ], axis=-1).astype(np.uint8)

    img = Image.fromarray(rgba, "RGBA")

    # Bold widely-tracked pure-white 'V U L T U R E' curving smoothly along the wraparound windshield arch!
    # Rendered per-letter at 2x supersampled resolution with exact tangent rotation for razor-sharp curves.
    letters = "VULTURE"
    n_ch = len(letters)
    u_start, u_end = 0.145, 0.855
    f_sun_2x = _load_font(FONT_BLACK, 192)  # 2x supersampled -> crisp ~96pt bold letters on 1024px glass!
    patch_sz = 320

    for idx, ch in enumerate(letters):
        t_ch = idx / float(max(1, n_ch - 1))
        u_ch = u_start + (u_end - u_start) * t_ch
        du_ch = (u_ch - 0.5) * 2.0
        cx_ch = u_ch * S
        cy_ch = 144.0 - 66.0 * (du_ch ** 2)
        # Tangent slope dy/dx along arch y(x) = 144 - 66 * ((2x/S - 1)^2)
        dy_dx = -66.0 * 2.0 * du_ch * (2.0 / S)
        # Negative atan angle in PIL (y-down) aligns baseline cleanly tangent to concave arch!
        rot_deg = -math.degrees(math.atan(dy_dx))

        p2 = Image.new("RGBA", (patch_sz, patch_sz), (0, 0, 0, 0))
        d2 = ImageDraw.Draw(p2)
        _draw_text_centered(d2, patch_sz * 0.5, patch_sz * 0.5, ch, f_sun_2x, (252, 253, 255, 255))
        p2_rot = p2.rotate(rot_deg, resample=Image.BICUBIC, expand=False)
        p1 = p2_rot.resize((patch_sz // 2, patch_sz // 2), Image.LANCZOS)
        x0 = int(round(cx_ch - p1.width * 0.5))
        y0 = int(round(cy_ch - p1.height * 0.5))
        # Alpha-composite directly onto the opaque obsidian sunstrip (preserves alpha >= 254 across entire banner!)
        img.alpha_composite(p1, (x0, y0))

    return img


# ---------------- Public API ----------------

def _save_webp_and_png(pil_img, webp_path, png_path, quality=92, alpha=False):
    os.makedirs(os.path.dirname(os.path.abspath(webp_path)), exist_ok=True)
    os.makedirs(os.path.dirname(os.path.abspath(png_path)), exist_ok=True)
    mode = "RGBA" if alpha else "RGB"
    out_im = pil_img.convert(mode)
    out_im.save(webp_path, "WEBP", quality=quality, method=4)
    out_im.save(png_path, "PNG")


def generate_all_textures(out_dir, tmp_dir):
    """Generates all 5 textures into out_dir (.webp) and tmp_dir (.png for Cycles):
      - body_gelbschwarz -> c8r_livree_gelbschwarz.webp (2048x2048)
      - body_schwarzgelb -> c8r_livree_schwarzgelb.webp (2048x2048)
      - body_weissrot    -> c8r_livree_weissrot.webp    (2048x2048)
      - details          -> vulture_v8_details.webp     (2048x2048 4x4 PBR atlas)
      - glass            -> vulture_v8_glass.webp       (1024x1024 RGBA)
    Returns (webp_map, png_map)."""
    os.makedirs(out_dir, exist_ok=True)
    os.makedirs(tmp_dir, exist_ok=True)

    builders = [
        ("body_gelbschwarz", _paint_body_gelbschwarz, 92, False),
        ("body_schwarzgelb", _paint_body_schwarzgelb, 92, False),
        ("body_weissrot",    _paint_body_weissrot,    92, False),
        ("details",          _paint_details_atlas,    90, False),
        ("glass",            _paint_glass_texture,    90, True),
    ]

    webp_map = {}
    png_map = {}

    for key, fn, qual, has_alpha in builders:
        fname = spec.TEX_FILES[key]
        webp_path = os.path.join(out_dir, fname)
        png_path = os.path.join(tmp_dir, f"{key}.png")
        img = fn()
        _save_webp_and_png(img, webp_path, png_path, quality=qual, alpha=has_alpha)
        webp_map[key] = fname
        png_map[key] = png_path

    return webp_map, png_map


if __name__ == "__main__":
    import sys
    out_d = sys.argv[1] if len(sys.argv) > 1 else os.path.join(spec.HERE, "_tex_out")
    tmp_d = sys.argv[2] if len(sys.argv) > 2 else os.path.join(spec.HERE, "_tex_tmp")
    wm, pm = generate_all_textures(out_d, tmp_d)
    print("Generated textures:", wm)
    print("PNG temp files:", pm)
