#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Corvette Z06 GT3.R (corvettec8r) 3-livery generator (de-branded, AAA 3D projection).

Generates three 2048x2048 (2x supersampled from 4096x4096) liveries in img/autos/corvettec8r/:
  1. c8r_livree_gelbschwarz.webp  -- Gelb / Schwarz #81  (2025 TF Sport #81 style, de-branded)
  2. c8r_livree_schwarzgelb.webp  -- Schwarz / Gelb #82  (2025 TF Sport #82 inverted sister car, de-branded)
  3. c8r_livree_weissrot.webp     -- Weiss / Rot #24     (2025 Steller Motorsport 24h GT style, de-branded)

Uses 3D-space per-part triangle rasterization into UV space + right-handed anti-mirroring
proj_decal() projection (OmegaSim coords: +X = Left, +Y = Up, +Z = Front).
All non-body structural/carbon/metal parts (splitters, diveplanes, vents, tow hooks,
fuel cap, silver wing struts) preserve their original tx_body.webp detail untouched.

Usage:
    python -B tools/corvettec8r_livree.py                       # all 3 liveries
    python -B tools/corvettec8r_livree.py gelbschwarz weissrot  # selected liveries
"""
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
ORD = os.path.join(REPO, "img", "autos", "corvettec8r")

if HERE not in sys.path:
    sys.path.insert(0, HERE)

import bin_kompakt  # noqa: E402

N = 2048
UEBER = 2
G = N * UEBER  # 4096x4096 supersampled canvas

FONTS_DIR = r"C:\Windows\Fonts"

# Paint & decal palette (deepened slightly so AgX clearcoat AND WebGL HDR stay richly saturated)
YELLOW_MAIN = np.array([242.0, 186.0, 0.0], dtype=np.float32)
YELLOW_LIGHT = np.array([255.0, 214.0, 10.0], dtype=np.float32)
YELLOW_AMBER = np.array([204.0, 128.0, 0.0], dtype=np.float32)
YELLOW_DEEP = np.array([176.0, 98.0, 0.0], dtype=np.float32)

BLACK_SATIN = np.array([12.0, 13.0, 16.0], dtype=np.float32)
BLACK_CHARCOAL = np.array([28.0, 31.0, 37.0], dtype=np.float32)
BLACK_GRAPHITE = np.array([54.0, 59.0, 68.0], dtype=np.float32)
BLACK_SILVER = np.array([96.0, 102.0, 112.0], dtype=np.float32)
CARBON_BASE = np.array([18.0, 20.0, 24.0], dtype=np.float32)
CARBON_ANTHRACITE = np.array([26.0, 29.0, 35.0], dtype=np.float32)

WHITE_PURE = np.array([244.0, 246.0, 249.0], dtype=np.float32)
RED_ORANGE = np.array([226.0, 36.0, 4.0], dtype=np.float32)
RED_CRIMSON = np.array([192.0, 12.0, 16.0], dtype=np.float32)
RED_BRIGHT = np.array([214.0, 24.0, 14.0], dtype=np.float32)

# RGBA decal inks
C_WHITE = (248, 250, 252, 255)
C_BLACK = (10, 12, 16, 255)
C_DARK_GREY = (26, 29, 36, 255)
C_SILVER = (224, 230, 238, 255)
C_YELLOW = (244, 192, 0, 255)
C_AMBER = (210, 134, 0, 255)
C_ORANGE = (224, 68, 14, 255)
C_RED = (206, 18, 22, 255)
C_RED_ORANGE = (228, 40, 8, 255)
C_PINK_NUM = (232, 72, 132, 255)
C_MOBIX_BLUE = (10, 66, 162, 255)
C_NAVY = (14, 34, 96, 255)

PAINT_PARTS = ("Object_147", "Object_169", "Object_155", "Object_161")


def load_font(names, size):
    if isinstance(names, str):
        names = [names]
    for nm in names:
        p = os.path.join(FONTS_DIR, nm)
        if os.path.isfile(p):
            return ImageFont.truetype(p, int(max(8, round(size))))
    return ImageFont.load_default()


# ---------------------------------------------------------------------------
# 3D-space UV rasterization & safe island padding
# ---------------------------------------------------------------------------
def load_body_parts():
    meta, verts, idx_all = bin_kompakt.lesen(
        os.path.join(ORD, "auto.json"), os.path.join(ORD, "auto.bin")
    )
    parts = {}
    for t in meta["teile"]:
        if t.get("tex") != "tx_body.webp":
            continue
        e0, i0, ni = t["ecke0"], t["index0"], t["indizes"]
        idx = idx_all[i0 : i0 + ni].astype(np.int64) + e0
        parts[t["name"]] = verts[idx].reshape(-1, 3, 8).copy()
    return parts


def rasterize_body(parts, size):
    """Rasterize PAINT_PARTS into (pos, nrm, part_id, paint_mask) and all other parts into keep_mask."""
    pos = np.zeros((size, size, 3), np.float32)
    nrm = np.zeros((size, size, 3), np.float32)
    part_id = np.full((size, size), -1, np.int16)
    paint_mask = np.zeros((size, size), bool)
    keep_mask = np.zeros((size, size), bool)

    pid_map = {name: i for i, name in enumerate(PAINT_PARTS)}

    for name, tris in parts.items():
        is_paint = name in pid_map
        pid = pid_map.get(name, -1)
        for tri in tris:
            px = tri[:, 6] * size - 0.5
            py = tri[:, 7] * size - 0.5
            x0 = max(0, int(np.floor(px.min())) - 1)
            x1 = min(size - 1, int(np.ceil(px.max())) + 1)
            y0 = max(0, int(np.floor(py.min())) - 1)
            y1 = min(size - 1, int(np.ceil(py.max())) + 1)
            if x1 < x0 or y1 < y0:
                continue
            (ax, bx, cx), (ay, by, cy) = px, py
            den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
            if abs(den) < 1e-12:
                continue
            xs = np.arange(x0, x1 + 1, dtype=np.float64)[None, :]
            ys = np.arange(y0, y1 + 1, dtype=np.float64)[:, None]
            inv_den = 1.0 / den
            l1 = ((by - cy) * (xs - cx) + (cx - bx) * (ys - cy)) * inv_den
            l2 = ((cy - ay) * (xs - cx) + (ax - cx) * (ys - cy)) * inv_den
            l3 = 1.0 - l1 - l2
            rand = -0.55 / max(1.0, abs(den) ** 0.5)
            inn = (l1 >= rand) & (l2 >= rand) & (l3 >= rand)
            if not inn.any():
                continue
            iy, ix = np.nonzero(inn)
            yy = iy + y0
            xx = ix + x0
            if not is_paint:
                keep_mask[yy, xx] = True
                continue
            w0 = l1[iy, ix]
            w1 = l2[iy, ix]
            w2 = l3[iy, ix]
            pos[yy, xx] = (
                w0[:, None] * tri[0, 0:3]
                + w1[:, None] * tri[1, 0:3]
                + w2[:, None] * tri[2, 0:3]
            )
            q = (
                w0[:, None] * tri[0, 3:6]
                + w1[:, None] * tri[1, 3:6]
                + w2[:, None] * tri[2, 3:6]
            )
            qn = np.linalg.norm(q, axis=1, keepdims=True)
            nrm[yy, xx] = q / np.maximum(qn, 1e-9)
            part_id[yy, xx] = pid
            paint_mask[yy, xx] = True

    return pos, nrm, part_id, paint_mask, keep_mask, pid_map


def dilate_into_gutter(rgb, paint_mask, keep_mask, steps=10):
    """Dilate painted UV islands into empty gutter pixels without overwriting kept structural parts."""
    out = rgb.copy()
    filled = paint_mask.copy()
    blocked = keep_mask & (~paint_mask)
    for _ in range(steps):
        if filled.all():
            break
        acc = np.zeros_like(out)
        cnt = np.zeros(filled.shape, np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            y0s = max(0, -dy)
            y1s = filled.shape[0] - max(0, dy)
            x0s = max(0, -dx)
            x1s = filled.shape[1] - max(0, dx)
            y0d = max(0, dy)
            y1d = filled.shape[0] - max(0, -dy)
            x0d = max(0, dx)
            x1d = filled.shape[1] - max(0, -dx)
            src_m = filled[y0s:y1s, x0s:x1s]
            acc[y0d:y1d, x0d:x1d] += out[y0s:y1s, x0s:x1s] * src_m[:, :, None]
            cnt[y0d:y1d, x0d:x1d] += src_m
        upd = (~filled) & (~blocked) & (cnt > 0)
        if not upd.any():
            break
        out[upd] = acc[upd] / cnt[upd, None]
        filled[upd] = True
    return out


# ---------------------------------------------------------------------------
# Right-handed anti-mirroring 3D decal projection (bilinearly filtered)
# ---------------------------------------------------------------------------
def proj_decal(
    rgb,
    pos,
    nrm,
    base_mask,
    decal_rgba,
    center_3d,
    right_3d,
    down_3d,
    n_dir,
    w_m,
    h_m,
    min_ndot=0.32,
    max_depth=0.28,
    region_mask=None,
):
    """Project RGBA PIL Image onto 3D surface in UV space with guaranteed non-mirrored orientation."""
    r = np.asarray(right_3d, dtype=np.float64)
    r /= np.linalg.norm(r)
    d = np.asarray(down_3d, dtype=np.float64)
    d /= np.linalg.norm(d)
    n = np.asarray(n_dir, dtype=np.float64)
    n /= np.linalg.norm(n)
    handed = float(np.dot(np.cross(d, r), n))
    assert handed > 0.5, f"Non-right-handed decal basis! dot(cross(d,r),n) = {handed:.4f}"

    c = np.asarray(center_3d, dtype=np.float32)
    r32 = r.astype(np.float32)
    d32 = d.astype(np.float32)
    n32 = n.astype(np.float32)

    m = base_mask if region_mask is None else (base_mask & region_mask)
    if not m.any():
        return

    yy, xx = np.nonzero(m)
    P = pos[yy, xx]
    N_v = nrm[yy, xx]

    ndot = N_v[:, 0] * n32[0] + N_v[:, 1] * n32[1] + N_v[:, 2] * n32[2]
    ok = ndot >= min_ndot
    if not ok.any():
        return
    yy, xx, P = yy[ok], xx[ok], P[ok]

    rel = P - c
    if max_depth is not None:
        dep = np.abs(rel[:, 0] * n32[0] + rel[:, 1] * n32[1] + rel[:, 2] * n32[2])
        ok2 = dep <= max_depth
        if not ok2.any():
            return
        yy, xx, rel = yy[ok2], xx[ok2], rel[ok2]

    u = (rel[:, 0] * r32[0] + rel[:, 1] * r32[1] + rel[:, 2] * r32[2]) / w_m + 0.5
    v = (rel[:, 0] * d32[0] + rel[:, 1] * d32[1] + rel[:, 2] * d32[2]) / h_m + 0.5
    in_b = (u >= 0.0) & (u <= 1.0) & (v >= 0.0) & (v <= 1.0)
    if not in_b.any():
        return
    yy, xx, u, v = yy[in_b], xx[in_b], u[in_b], v[in_b]

    arr = np.asarray(decal_rgba.convert("RGBA"), dtype=np.float32)
    dh, dw = arr.shape[:2]
    fx = np.clip(u * (dw - 1), 0.0, dw - 1.0001)
    fy = np.clip(v * (dh - 1), 0.0, dh - 1.0001)
    x0 = fx.astype(np.int32)
    y0 = fy.astype(np.int32)
    x1 = np.minimum(x0 + 1, dw - 1)
    y1 = np.minimum(y0 + 1, dh - 1)
    wx = (fx - x0)[:, None]
    wy = (fy - y0)[:, None]

    c00 = arr[y0, x0]
    c10 = arr[y0, x1]
    c01 = arr[y1, x0]
    c11 = arr[y1, x1]
    samp = (
        c00 * (1.0 - wx) * (1.0 - wy)
        + c10 * wx * (1.0 - wy)
        + c01 * (1.0 - wx) * wy
        + c11 * wx * wy
    )
    a = samp[:, 3:4] / 255.0
    nz = a[:, 0] > 1e-3
    if not nz.any():
        return
    yy, xx, samp, a = yy[nz], xx[nz], samp[nz], a[nz]
    rgb[yy, xx] = rgb[yy, xx] * (1.0 - a) + samp[:, :3] * a


def proj_both_sides(
    rgb,
    pos,
    nrm,
    base_mask,
    decal_rgba,
    y_c,
    z_c,
    w_m,
    h_m,
    x_abs=0.95,
    tilt_deg=0.0,
    min_ndot=0.40,
    max_depth=0.30,
    region_mask=None,
):
    """Project a decal symmetrically onto both LEFT (+X) and RIGHT (-X) sides without mirroring."""
    rad = math.radians(tilt_deg)
    ct, st = math.cos(rad), math.sin(rad)
    # LEFT (+X): right = -Z, down = -Y; positive tilt_deg tilts right end UP (+Y)
    r_l = (0.0, st, -ct)
    d_l = (0.0, -ct, -st)
    proj_decal(
        rgb, pos, nrm, base_mask, decal_rgba,
        center_3d=(+x_abs, y_c, z_c), right_3d=r_l, down_3d=d_l, n_dir=(+1.0, 0.0, 0.0),
        w_m=w_m, h_m=h_m, min_ndot=min_ndot, max_depth=max_depth,
        region_mask=(pos[:, :, 0] > 0.1) if region_mask is None else (region_mask & (pos[:, :, 0] > 0.1)),
    )
    # RIGHT (-X): right = +Z, down = -Y; opposite tilt so front-to-rear slope matches symmetrically!
    # Wait: if tilt_deg tilts rear UP on left (+Y along -Z), on right rear is -Z (= -right), so left end tilts UP -> negative tilt_deg!
    r_r = (0.0, -st, +ct)
    d_r = (0.0, -ct, -st)
    proj_decal(
        rgb, pos, nrm, base_mask, decal_rgba,
        center_3d=(-x_abs, y_c, z_c), right_3d=r_r, down_3d=d_r, n_dir=(-1.0, 0.0, 0.0),
        w_m=w_m, h_m=h_m, min_ndot=min_ndot, max_depth=max_depth,
        region_mask=(pos[:, :, 0] < -0.1) if region_mask is None else (region_mask & (pos[:, :, 0] < -0.1)),
    )


# ---------------------------------------------------------------------------
# Procedural micro-textures (carbon weave & diagonal geometric racing camo)
# ---------------------------------------------------------------------------
def carbon_weave_mod(pos_sub):
    """Fine 3D-projected twill carbon-fiber modulation in [-1, +1] (scale ~1.4 cm)."""
    u = (pos_sub[:, 0] + pos_sub[:, 2]) * 145.0
    v = (pos_sub[:, 1] * 1.15 + pos_sub[:, 0] * 0.45 - pos_sub[:, 2] * 0.65) * 145.0
    iu = np.floor(u).astype(np.int32)
    iv = np.floor(v).astype(np.int32)
    twill = ((iu + iv) & 3) < 2
    wave = 0.55 * np.sin((u - iu) * math.pi) * np.sin((v - iv) * math.pi)
    return np.where(twill, 0.45 + wave, -0.45 - wave * 0.6).astype(np.float32)


def geom_camo_levels(x, y, z):
    """Multi-scale sharp diagonal motorsport geometric camo (3 levels: 0=base, 1=mid, 2=accent, 3=highlight).

    Produces crisp angular chevron/faceted racing graphics matching the 2025 TF Sport Corvettes.
    Symmetric left-to-right via abs(x).
    """
    ax = np.abs(x)
    # Primary diagonal bands sweeping up & rearward along body
    s1 = z * 3.1 - y * 2.4 - ax * 1.45
    # Secondary crossing facets for angular polygon blocks
    s2 = z * 1.85 + y * 2.9 + ax * 1.2
    s3 = z * 4.8 - y * 1.6 + ax * 2.1

    b1 = np.floor(s1).astype(np.int32)
    b2 = np.floor(s2).astype(np.int32)
    b3 = np.floor(s3).astype(np.int32)

    f1 = s1 - b1
    f2 = s2 - b2
    f3 = s3 - b3

    # Hash cell parity for crisp irregular angular facets (deterministic & symmetric!)
    h = ((b1 * 73856093) ^ (b2 * 19349663) ^ (b3 * 83492791)) & 15

    lvl = np.zeros(len(x), dtype=np.int8)
    # Wide warm diagonal shards
    m_mid = ((f1 < 0.44) & ((h & 3) != 0)) | ((f2 < 0.30) & ((h & 7) < 3))
    lvl[m_mid] = 1
    # Deeper angular chevrons
    m_deep = (f1 > 0.10) & (f1 < 0.34) & (f2 > 0.28) & (f2 < 0.78) & ((h & 3) == 1)
    lvl[m_deep] = 2
    # Crisp bright thin diagonal accent strips
    m_hi = (f1 > 0.62) & (f1 < 0.78) & (f3 < 0.55) & ((h & 7) in (0, 2, 5) if False else ((h == 0) | (h == 2) | (h == 5)))
    lvl[m_hi] = 3
    return lvl


# ---------------------------------------------------------------------------
# High-resolution vector/PIL de-branded decal generators (ZERO real brands!)
# ---------------------------------------------------------------------------
def make_solangol(w=1200, h=280, text_col=C_WHITE, dark_mode=True):
    """De-branded 'Solangol' (replaces Sonangol) with iconic yellow/red geometric S badge."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # Square rounded badge on left
    pad = int(h * 0.14)
    bsz = h - 2 * pad
    bx0, by0, bx1, by1 = pad, pad, pad + bsz, pad + bsz
    rad = int(bsz * 0.14)
    badge_bg = C_YELLOW if dark_mode else C_YELLOW
    d.rounded_rectangle([bx0, by0, bx1, by1], radius=rad, fill=badge_bg)
    # Stylized S inside badge (red top half, dark bottom half)
    mx = (bx0 + bx1) / 2
    my = (by0 + by1) / 2
    r_in = bsz * 0.30
    lw = max(8, int(bsz * 0.14))
    # Top S sweep (crimson red)
    d.polygon([
        (bx0 + bsz * 0.22, by0 + bsz * 0.20),
        (bx1 - bsz * 0.16, by0 + bsz * 0.20),
        (bx1 - bsz * 0.26, by0 + bsz * 0.38),
        (bx0 + bsz * 0.36, by0 + bsz * 0.38),
        (bx0 + bsz * 0.36, by0 + bsz * 0.48),
        (bx1 - bsz * 0.18, by0 + bsz * 0.48),
        (bx1 - bsz * 0.26, by0 + bsz * 0.60),
        (bx0 + bsz * 0.18, by0 + bsz * 0.60),
    ], fill=C_RED)
    # Bottom S sweep (black)
    d.polygon([
        (bx0 + bsz * 0.24, by0 + bsz * 0.56),
        (bx1 - bsz * 0.18, by0 + bsz * 0.56),
        (bx1 - bsz * 0.18, by1 - bsz * 0.16),
        (bx0 + bsz * 0.16, by1 - bsz * 0.16),
        (bx0 + bsz * 0.26, by1 - bsz * 0.34),
        (bx1 - bsz * 0.36, by1 - bsz * 0.34),
        (bx1 - bsz * 0.36, by0 + bsz * 0.64),
        (bx0 + bsz * 0.24, by0 + bsz * 0.64),
    ], fill=C_BLACK)

    fnt = load_font(["arialbd.ttf", "segoeuib.ttf", "calibrib.ttf"], h * 0.64)
    tx = bx1 + int(h * 0.18)
    ty = int(h * 0.50)
    d.text((tx, ty), "Solangol", font=fnt, fill=text_col, anchor="lm")
    return im


def make_wec_plate(num_str, w=540, h=760):
    """Authentic 2025 endurance GT3 orange/white number panel: DXL top, orange #num center, LM GT3 bottom."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)

    # Top DXL yellow header strip (replaces DHL)
    dxl_h = int(h * 0.19)
    d.rectangle([int(w * 0.04), int(h * 0.02), int(w * 0.96), dxl_h], fill=C_YELLOW)
    # Speed lines left & right of DXL
    for sy in (0.06, 0.10, 0.14):
        yy = int(h * sy)
        d.rectangle([int(w * 0.06), yy, int(w * 0.18), yy + 6], fill=C_RED)
        d.rectangle([int(w * 0.82), yy, int(w * 0.94), yy + 6], fill=C_RED)
    f_dxl = load_font(["arialbi.ttf", "ariblk.ttf", "arialbd.ttf"], dxl_h * 0.80)
    d.text((w * 0.50, dxl_h * 0.54), "DXL", font=f_dxl, fill=C_RED, anchor="mm")

    # Main orange/white number block
    ny0 = dxl_h + int(h * 0.02)
    ny1 = int(h * 0.74)
    d.rectangle([int(w * 0.04), ny0, int(w * 0.96), ny1], fill=C_WHITE)
    pad = int(w * 0.03)
    d.rectangle([int(w * 0.04) + pad, ny0 + pad, int(w * 0.96) - pad, ny1 - pad], fill=C_ORANGE)
    f_num = load_font(["bahnschrift.ttf", "arialbd.ttf", "ariblk.ttf"], (ny1 - ny0) * 0.82)
    d.text((w * 0.50, (ny0 + ny1) * 0.52), num_str, font=f_num, fill=C_WHITE, anchor="mm",
           stroke_width=4, stroke_fill=C_WHITE)

    # Bottom LM GT3 class badge
    by0 = ny1 + int(h * 0.04)
    by1 = int(h * 0.96)
    bx0, bx1 = int(w * 0.24), int(w * 0.76)
    d.rectangle([bx0, by0, bx1, by1], fill=C_WHITE, outline=(190, 195, 204, 255), width=4)
    f_lm = load_font(["arialbd.ttf", "segoeuib.ttf"], (by1 - by0) * 0.36)
    d.text((w * 0.50, by0 + (by1 - by0) * 0.30), "LM", font=f_lm, fill=C_ORANGE, anchor="mm")
    d.text((w * 0.50, by0 + (by1 - by0) * 0.72), "GT3", font=f_lm, fill=C_ORANGE, anchor="mm")
    return im


def make_hood_plate(num_str, w=560, h=520):
    """Compact endurance hood number plate (DXL + orange #num)."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    dxl_h = int(h * 0.25)
    d.rectangle([int(w * 0.04), int(h * 0.03), int(w * 0.96), dxl_h], fill=C_YELLOW, outline=C_RED, width=4)
    f_dxl = load_font(["arialbi.ttf", "ariblk.ttf", "arialbd.ttf"], dxl_h * 0.80)
    d.text((w * 0.50, dxl_h * 0.56), "DXL", font=f_dxl, fill=C_RED, anchor="mm")
    ny0 = dxl_h + int(h * 0.03)
    ny1 = int(h * 0.96)
    d.rectangle([int(w * 0.04), ny0, int(w * 0.96), ny1], fill=C_WHITE)
    pad = int(w * 0.035)
    d.rectangle([int(w * 0.04) + pad, ny0 + pad, int(w * 0.96) - pad, ny1 - pad], fill=C_ORANGE)
    f_num = load_font(["bahnschrift.ttf", "arialbd.ttf", "ariblk.ttf"], (ny1 - ny0) * 0.84)
    d.text((w * 0.50, (ny0 + ny1) * 0.52), num_str, font=f_num, fill=C_WHITE, anchor="mm",
           stroke_width=4, stroke_fill=C_WHITE)
    return im


def make_good_race(w=720, h=140, fg=C_BLACK, accent=C_YELLOW):
    """De-branded 'GOOD RACE' (replaces GOODYEAR) with crisp winged-wheel motif."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f = load_font(["arialbi.ttf", "segoeuib.ttf", "arialbd.ttf"], h * 0.62)
    d.text((w * 0.23, h * 0.52), "GOOD", font=f, fill=fg, anchor="mm")
    d.text((w * 0.77, h * 0.52), "RACE", font=f, fill=fg, anchor="mm")
    # Stylized wing icon in center
    cx, cy = w * 0.50, h * 0.52
    d.polygon([
        (cx - 42, cy + 12), (cx - 10, cy - 22), (cx + 42, cy - 16),
        (cx + 12, cy + 4), (cx + 32, cy + 18), (cx - 24, cy + 20)
    ], fill=fg)
    return im


def make_rec_play(w=360, h=300, fg=C_WHITE):
    """De-branded stacked 'REC / PLAY' (replaces REP / LAY)."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f = load_font(["ariblk.ttf", "arialbi.ttf", "arialbd.ttf"], h * 0.42)
    d.text((w * 0.50, h * 0.30), "REC", font=f, fill=fg, anchor="mm")
    d.text((w * 0.50, h * 0.72), "PLAY", font=f, fill=fg, anchor="mm")
    return im


def make_ignition(w=1320, h=300, fg=C_BLACK):
    """De-branded 'ignition' (replaces innovation) in crisp commanding bold serif motorsport style."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f = load_font(["georgiab.ttf", "timesbd.ttf", "georgia.ttf"], h * 0.74)
    d.text((w * 0.50, h * 0.52), "ignition", font=f, fill=fg, anchor="mm",
           stroke_width=2, stroke_fill=fg)
    return im


def make_o8_oils(w=1280, h=340):
    """De-branded 'O8 [sail] Oils' (replaces Q8 Oils) for black rear quarter of #82."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f = load_font(["ariblk.ttf", "arialbi.ttf", "arialbd.ttf"], h * 0.72)
    d.text((w * 0.19, h * 0.52), "O8", font=f, fill=C_WHITE, anchor="mm")
    # Iconic geometric double-sail badge in center (yellow + red + white)
    cx, cy = w * 0.46, h * 0.50
    s = h * 0.38
    d.polygon([(cx - s * 0.9, cy + s * 0.65), (cx - s * 0.1, cy - s * 0.85), (cx + s * 0.45, cy + s * 0.15)], fill=C_YELLOW)
    d.polygon([(cx - s * 0.2, cy + s * 0.80), (cx + s * 0.55, cy - s * 0.65), (cx + s * 1.0, cy + s * 0.55)], fill=C_RED)
    d.polygon([(cx - s * 0.35, cy + s * 0.30), (cx + s * 0.15, cy - s * 0.35), (cx + s * 0.52, cy + s * 0.42)], fill=C_WHITE)
    d.text((w * 0.79, h * 0.52), "Oils", font=f, fill=C_WHITE, anchor="mm")
    return im


def make_wing_tr_sport(w=2200, h=420):
    """Crisp bold white '( TR ) SPORT' rear wing blade wordmark (replaces TF SPORT)."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f = load_font(["ariblk.ttf", "arialbi.ttf", "arialbd.ttf"], h * 0.66)
    # Stylized curved brackets around TR
    d.arc([int(w * 0.07), int(h * 0.12), int(w * 0.19), int(h * 0.88)], start=115, end=245, fill=C_WHITE, width=18)
    d.arc([int(w * 0.30), int(h * 0.12), int(w * 0.42), int(h * 0.88)], start=295, end=65, fill=C_WHITE, width=18)
    d.text((w * 0.245, h * 0.52), "TR", font=f, fill=C_WHITE, anchor="mm")
    d.text((w * 0.68, h * 0.52), "SPORT", font=f, fill=C_WHITE, anchor="mm")
    return im


def make_wing_stellar(w=2200, h=420):
    """Crisp bold white 'STELLAR' rear wing blade wordmark with red-orange E accent (replaces STELLER)."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f = load_font(["ariblk.ttf", "arialbi.ttf", "arialbd.ttf"], h * 0.72)
    letters = "STELLAR"
    xs = np.linspace(w * 0.13, w * 0.87, len(letters))
    for i, ch in enumerate(letters):
        col = C_RED_ORANGE if i == 2 else C_WHITE
        d.text((xs[i], h * 0.52), ch, font=f, fill=col, anchor="mm")
    return im


def make_corvara_script(w=1200, h=200, fg=C_BLACK):
    """Wide-tracked sleek italic 'CORVARA' rear script (replaces CORVETTE)."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f = load_font(["arialbi.ttf", "segoeuib.ttf", "arialbd.ttf"], h * 0.54)
    txt = "CORVARA"
    xs = np.linspace(w * 0.08, w * 0.92, len(txt))
    for x, ch in zip(xs, txt):
        d.text((x, h * 0.52), ch, font=f, fill=fg, anchor="mm")
    return im


def make_twin_flag_crest(w=720, h=640, primary=C_YELLOW, secondary=C_BLACK, accent=C_RED):
    """Stylized motorsport twin-flag V-crest (de-branded Corvette-style crossed flags for roof/nose)."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    cx, cy = w * 0.50, h * 0.58
    # Outer V chevron outline
    outer = [
        (cx, cy + h * 0.34),
        (cx - w * 0.44, cy - h * 0.24),
        (cx - w * 0.24, cy - h * 0.44),
        (cx, cy - h * 0.02),
        (cx + w * 0.24, cy - h * 0.44),
        (cx + w * 0.44, cy - h * 0.24),
    ]
    d.polygon(outer, fill=secondary, outline=primary)
    # Left wing (checkered racing flag pattern)
    l_wing = [
        (cx - w * 0.03, cy + h * 0.22),
        (cx - w * 0.36, cy - h * 0.21),
        (cx - w * 0.21, cy - h * 0.36),
        (cx - w * 0.03, cy - h * 0.06),
    ]
    d.polygon(l_wing, fill=primary)
    # Checkered squares on left wing
    for i in range(3):
        for j in range(2):
            if (i + j) % 2 == 0:
                tx = cx - w * (0.10 + i * 0.075)
                ty = cy + h * (0.04 - i * 0.095 - j * 0.07)
                d.polygon([(tx, ty), (tx - 34, ty - 28), (tx - 10, ty - 54), (tx + 24, ty - 26)], fill=secondary)
    # Right wing (bold motorsport chevron bar)
    r_wing = [
        (cx + w * 0.03, cy + h * 0.22),
        (cx + w * 0.36, cy - h * 0.21),
        (cx + w * 0.21, cy - h * 0.36),
        (cx + w * 0.03, cy - h * 0.06),
    ]
    d.polygon(r_wing, fill=accent)
    # Inner speed stripe on right wing
    d.polygon([
        (cx + w * 0.12, cy + h * 0.05),
        (cx + w * 0.28, cy - h * 0.17),
        (cx + w * 0.22, cy - h * 0.24),
        (cx + w * 0.08, cy - h * 0.03),
    ], fill=primary)
    return im


def make_skyline_box(w=660, h=190, fg=C_BLACK):
    """De-branded 'SKYLINEVENTS.ORG / YOUR WAY TO TRACK' box decal."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([10, 10, w - 10, h - 10], outline=fg, width=7)
    f1 = load_font(["arialbd.ttf", "segoeuib.ttf"], h * 0.28)
    f2 = load_font(["arial.ttf", "segoeui.ttf"], h * 0.18)
    d.text((w * 0.50, h * 0.38), "SKYLINEVENTS.ORG", font=f1, fill=fg, anchor="mm")
    d.text((w * 0.50, h * 0.72), "YOUR WAY TO THE TRACK", font=f2, fill=fg, anchor="mm")
    return im


def make_text_badge(text, w=640, h=160, fg=C_WHITE, italic=False, subtext=None, bg=None, border=None):
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if bg is not None:
        d.rounded_rectangle([8, 8, w - 8, h - 8], radius=14, fill=bg, outline=border, width=5 if border else 0)
    f_main = load_font(["arialbi.ttf", "arialbd.ttf"] if italic else ["arialbd.ttf", "segoeuib.ttf"],
                       h * (0.44 if subtext else 0.62))
    if subtext:
        f_sub = load_font(["arial.ttf", "segoeui.ttf"], h * 0.22)
        d.text((w * 0.50, h * 0.36), text, font=f_main, fill=fg, anchor="mm")
        d.text((w * 0.50, h * 0.74), subtext, font=f_sub, fill=fg, anchor="mm")
    else:
        d.text((w * 0.50, h * 0.52), text, font=f_main, fill=fg, anchor="mm")
    return im


def make_z08_badge(w=500, h=180, fg=C_WHITE):
    """De-branded 'Z08 / GT3' badge (replaces Z06 GT3.R)."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f1 = load_font(["arialbi.ttf", "ariblk.ttf"], h * 0.54)
    f2 = load_font(["arialbi.ttf", "arialbd.ttf"], h * 0.32)
    d.text((w * 0.45, h * 0.36), "Z08", font=f1, fill=fg, anchor="mm")
    d.text((w * 0.62, h * 0.76), "GT3", font=f2, fill=C_RED, anchor="mm")
    return im


def make_hood_flag_badge(w=480, h=340):
    """Stylized motorsport checkered/union racing flag + LM GT3 for right hood of #81/#82."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # Racing cross flag top
    fx0, fy0, fx1, fy1 = 40, 20, w - 40, int(h * 0.60)
    d.rectangle([fx0, fy0, fx1, fy1], fill=C_NAVY)
    cx, cy = (fx0 + fx1) / 2, (fy0 + fy1) / 2
    d.line([(fx0, fy0), (fx1, fy1)], fill=C_WHITE, width=32)
    d.line([(fx0, fy1), (fx1, fy0)], fill=C_WHITE, width=32)
    d.line([(fx0, fy0), (fx1, fy1)], fill=C_RED, width=14)
    d.line([(fx0, fy1), (fx1, fy0)], fill=C_RED, width=14)
    d.rectangle([cx - 28, fy0, cx + 28, fy1], fill=C_WHITE)
    d.rectangle([fx0, cy - 28, fx1, cy + 28], fill=C_WHITE)
    d.rectangle([cx - 14, fy0, cx + 14, fy1], fill=C_RED)
    d.rectangle([fx0, cy - 14, fx1, cy + 14], fill=C_RED)
    # LM GT3 badge below
    by0, by1 = int(h * 0.66), h - 16
    d.rectangle([int(w * 0.28), by0, int(w * 0.72), by1], fill=C_WHITE, outline=C_ORANGE, width=5)
    f = load_font(["arialbd.ttf", "segoeuib.ttf"], (by1 - by0) * 0.44)
    d.text((w * 0.50, (by0 + by1) * 0.52), "LM GT3", font=f, fill=C_ORANGE, anchor="mm")
    return im


def make_mobix1(w=740, h=200, with_box=False):
    """De-branded 'Mobix 1' (replaces Mobil 1): blue Mobix with red 'o' + dark square white '1'."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if with_box:
        d.rounded_rectangle([8, 8, w - 8, h - 8], radius=16, fill=C_WHITE, outline=(210, 214, 222, 255), width=4)
    f = load_font(["arialbd.ttf", "segoeuib.ttf"], h * 0.64)
    # Draw letter-by-letter to color the 'o' crimson red!
    parts = [("M", C_MOBIX_BLUE), ("o", C_RED), ("b", C_MOBIX_BLUE), ("i", C_MOBIX_BLUE), ("x", C_MOBIX_BLUE)]
    cur_x = int(w * 0.08)
    cy = int(h * 0.52)
    for ch, col in parts:
        d.text((cur_x, cy), ch, font=f, fill=col, anchor="lm")
        bb = d.textbbox((0, 0), ch, font=f)
        cur_x += (bb[2] - bb[0]) + int(h * 0.025)
    # Dark square box with crisp bold '1'
    bx0 = cur_x + int(h * 0.14)
    bx1 = min(w - 22, bx0 + int(h * 0.68))
    d.rounded_rectangle([bx0, int(h * 0.16), bx1, int(h * 0.84)], radius=10, fill=C_BLACK)
    f1 = load_font(["ariblk.ttf", "arialbd.ttf"], h * 0.58)
    d.text(((bx0 + bx1) * 0.5, cy), "1", font=f1, fill=C_WHITE, anchor="mm")
    return im


def make_pistelli(w=620, h=190):
    """De-branded 'PISTELLI' (replaces PIRELLI): bold red uppercase inside bright yellow box."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([10, 10, w - 10, h - 10], fill=C_YELLOW, outline=C_BLACK, width=4)
    # Signature top horizontal bar extending from the P
    d.rectangle([int(w * 0.08), int(h * 0.22), int(w * 0.92), int(h * 0.34)], fill=C_RED)
    f = load_font(["ariblk.ttf", "arialbd.ttf"], h * 0.48)
    d.text((w * 0.51, h * 0.62), "PISTELLI", font=f, fill=C_RED, anchor="mm")
    return im


def make_spa24_door_stack(w=640, h=860):
    """Complete door front stack for #24 Weiss/Rot: Mobix 1, CLOUDSPARK / 24H GT, bold #24, ROWA."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # Mobix 1 on top
    mb = make_mobix1(w=int(w * 0.78), h=int(h * 0.16), with_box=False)
    im.alpha_composite(mb, (int(w * 0.11), int(h * 0.03)))
    # CLOUDSPARK + 24H GT bar
    f_cs = load_font(["arialbd.ttf", "segoeuib.ttf"], h * 0.055)
    d.text((w * 0.50, h * 0.25), "CLOUDSPARK", font=f_cs, fill=C_BLACK, anchor="mm")
    d.rectangle([int(w * 0.16), int(h * 0.295), int(w * 0.84), int(h * 0.355)], fill=C_RED)
    f_gt = load_font(["arialbi.ttf", "arialbd.ttf"], h * 0.052)
    d.text((w * 0.50, h * 0.326), "24H GT", font=f_gt, fill=C_WHITE, anchor="mm")
    # Huge bold black '24'
    f_num = load_font(["ariblk.ttf", "bahnschrift.ttf", "arialbd.ttf"], h * 0.40)
    d.text((w * 0.50, h * 0.58), "24", font=f_num, fill=C_BLACK, anchor="mm")
    # Bold red 'ROWA' underneath
    f_rw = load_font(["ariblk.ttf", "arialbi.ttf", "arialbd.ttf"], h * 0.12)
    d.text((w * 0.50, h * 0.86), "ROWA", font=f_rw, fill=C_RED, anchor="mm")
    return im


def make_hood_24_stack(w=600, h=560):
    """Hood #24 + CLOUDSPARK + 24H GT + ROWA decal block."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f_cs = load_font(["arialbd.ttf", "segoeuib.ttf"], h * 0.08)
    d.text((w * 0.50, h * 0.10), "CLOUDSPARK", font=f_cs, fill=C_BLACK, anchor="mm")
    d.rectangle([int(w * 0.18), int(h * 0.16), int(w * 0.82), int(h * 0.25)], fill=C_RED)
    f_gt = load_font(["arialbi.ttf", "arialbd.ttf"], h * 0.078)
    d.text((w * 0.50, h * 0.206), "24H GT", font=f_gt, fill=C_WHITE, anchor="mm")
    f_num = load_font(["ariblk.ttf", "arialbd.ttf"], h * 0.50)
    d.text((w * 0.50, h * 0.54), "24", font=f_num, fill=C_BLACK, anchor="mm")
    f_rw = load_font(["ariblk.ttf", "arialbi.ttf", "arialbd.ttf"], h * 0.16)
    d.text((w * 0.50, h * 0.87), "ROWA", font=f_rw, fill=C_RED, anchor="mm")
    return im


def make_door_science_block(w=1080, h=420):
    """White door sponsor block for #24: OMEGA RACING emblem (left) + RACE FOR SCIENCE (right)."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # Left geometric rosette emblem + OMEGA RACING
    cx, cy = int(w * 0.22), int(h * 0.34)
    for ang in range(0, 360, 45):
        a = math.radians(ang)
        px = cx + math.cos(a) * 38
        py = cy + math.sin(a) * 38
        d.ellipse([px - 16, py - 16, px + 16, py + 16], fill=C_NAVY)
    d.ellipse([cx - 20, cy - 20, cx + 20, cy + 20], fill=C_WHITE)
    f_om = load_font(["georgiab.ttf", "georgia.ttf", "arialbd.ttf"], h * 0.145)
    f_sub = load_font(["arialbd.ttf", "segoeui.ttf"], h * 0.075)
    d.text((cx, h * 0.67), "OMEGA RACING", font=f_om, fill=C_BLACK, anchor="mm")
    d.text((cx, h * 0.81), "ENDURANCE TEAM", font=f_sub, fill=(68, 74, 86, 255), anchor="mm")

    # Right stacked motorsport typography: IN SUPPORT OF / RACE / FOR / SCIENCE
    rx = int(w * 0.70)
    f_top = load_font(["arialbd.ttf", "segoeuib.ttf"], h * 0.09)
    f_big = load_font(["ariblk.ttf", "arialbi.ttf", "arialbd.ttf"], h * 0.21)
    d.text((rx, h * 0.15), "IN SUPPORT OF", font=f_top, fill=C_RED_ORANGE, anchor="mm")
    d.text((rx, h * 0.36), "RACE", font=f_big, fill=C_MOBIX_BLUE, anchor="mm")
    d.text((rx, h * 0.59), "FOR", font=f_big, fill=C_MOBIX_BLUE, anchor="mm")
    d.text((rx, h * 0.82), "SCIENCE", font=f_big, fill=C_NAVY, anchor="mm")
    return im


def make_torqenergy_plate(w=620, h=200):
    """De-branded 'TORQENERGY' (replaces TotalEnergies) on crisp white plate."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([8, 8, w - 8, h - 8], radius=14, fill=C_WHITE)
    # Colorful swirl ribbon mark on left
    cx, cy = int(w * 0.13), int(h * 0.50)
    d.arc([cx - 38, cy - 38, cx + 38, cy + 38], start=190, end=350, fill=C_RED, width=14)
    d.arc([cx - 34, cy - 34, cx + 34, cy + 34], start=10, end=170, fill=C_MOBIX_BLUE, width=14)
    d.arc([cx - 22, cy - 22, cx + 22, cy + 22], start=90, end=270, fill=C_ORANGE, width=10)
    f = load_font(["arialbd.ttf", "segoeuib.ttf"], h * 0.36)
    d.text((w * 0.58, h * 0.52), "TORQENERGY", font=f, fill=C_RED, anchor="mm")
    return im


def make_os_endplate(w=420, h=220):
    """De-branded 'OS' + curved orange arrow (replaces aws) for #24 wing endplates."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f = load_font(["ariblk.ttf", "arialbd.ttf"], h * 0.54)
    d.text((w * 0.50, h * 0.38), "OS", font=f, fill=C_WHITE, anchor="mm")
    d.arc([int(w * 0.16), int(h * 0.35), int(w * 0.84), int(h * 0.86)], start=20, end=160, fill=C_RED_ORANGE, width=12)
    d.polygon([(int(w * 0.82), int(h * 0.65)), (int(w * 0.72), int(h * 0.59)), (int(w * 0.75), int(h * 0.75))], fill=C_RED_ORANGE)
    return im


def make_stellar_roof_emblem(size=720):
    """Red-orange circular motorsport crest for the white roof of #24 (de-branded)."""
    im = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    c = size // 2
    r1 = int(size * 0.37)
    r2 = int(size * 0.28)
    cy = int(size * 0.44)
    d.ellipse([c - r1, cy - r1, c + r1, cy + r1], outline=C_RED_ORANGE, width=20)
    d.ellipse([c - r2, cy - r2, c + r2, cy + r2], outline=C_RED_ORANGE, width=10)
    f = load_font(["ariblk.ttf", "arialbi.ttf"], size * 0.36)
    d.text((c, cy), "S", font=f, fill=C_RED_ORANGE, anchor="mm")
    f2 = load_font(["arialbd.ttf", "segoeuib.ttf"], size * 0.068)
    d.text((c, int(size * 0.89)), "STELLAR MOTORSPORT", font=f2, fill=C_BLACK, anchor="mm")
    return im


def make_hood_stars_stripes(w=720, h=840, stripe_col=C_WHITE, star_col=C_YELLOW):
    """Motorsport stars & vertical stripes graphic for the dark front hood vent recess."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # 7 vertical motorsport stripes
    n_st = 7
    gap = w / (n_st * 2.0)
    for i in range(n_st):
        x0 = int(w * 0.08 + i * (w * 0.84) / n_st)
        x1 = int(x0 + gap * 0.76)
        # Starfield canton in lower-center of vent (or top-center)
        d.rectangle([x0, int(h * 0.04), x1, int(h * 0.96)], fill=stripe_col)
    # Dark square starfield mask in center-lower section
    sx0, sy0, sx1, sy1 = int(w * 0.22), int(h * 0.34), int(w * 0.78), int(h * 0.96)
    d.rectangle([sx0, sy0, sx1, sy1], fill=(22, 24, 28, 255))
    # Crisp 5-point stars grid
    for row in range(6):
        cols = 5 if row % 2 == 0 else 4
        for col in range(cols):
            cx = sx0 + (sx1 - sx0) * ((col + (0.5 if row % 2 == 0 else 1.0)) / 5.0)
            cy = sy0 + (sy1 - sy0) * ((row + 0.5) / 6.0)
            r_o, r_i = 15, 6
            pts = []
            for k in range(10):
                ang = -math.pi / 2 + k * math.pi / 5
                rr = r_o if k % 2 == 0 else r_i
                pts.append((cx + math.cos(ang) * rr, cy + math.sin(ang) * rr))
            d.polygon(pts, fill=star_col)
    return im


# ---------------------------------------------------------------------------
# Livery 1: Gelb / Schwarz #81 (2025 TF Sport #81 style, de-branded)
# ---------------------------------------------------------------------------
def build_gelbschwarz(base_orig, pos, nrm, part_id, paint_mask, keep_mask, pid_map):
    rgb = base_orig.copy()
    m_body = part_id == pid_map["Object_147"]
    m_wing = part_id == pid_map["Object_169"]
    m_endp = part_id == pid_map["Object_155"]
    m_mirr = part_id == pid_map["Object_161"]

    # --- 1. Main Body Base Paint + Diagonal Geometric Camo ---
    yy, xx = np.nonzero(m_body)
    P = pos[yy, xx]
    N_v = nrm[yy, xx]
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    ax = np.abs(x)
    nx, ny, nz = N_v[:, 0], N_v[:, 1], N_v[:, 2]

    # Start with Racing Yellow + crisp golden-amber diagonal geometric camo
    lvl = geom_camo_levels(x, y, z)
    col = np.empty((len(x), 3), np.float32)
    col[:] = YELLOW_MAIN
    col[lvl == 1] = YELLOW_AMBER
    col[lvl == 2] = YELLOW_DEEP
    col[lvl == 3] = YELLOW_LIGHT

    # Satin Black door & side-pod block (exact diagonal cutlines from Ref Photos 1, 3, 4)
    # Front cutline behind front wheel arch: (z=+0.12 at y=0.16) slanting up-forward to (z=+0.54 at y=0.72)
    z_front_cut = 0.12 + 0.75 * (y - 0.16)
    # Rear cutline rising diagonally from rear wheel arch (z=-1.04, y=0.64) to C-pillar (z=-0.60, y=0.96)
    y_rear_cut = 0.64 + np.maximum(0.0, z + 1.04) * 0.74

    in_black_side = (
        (z < z_front_cut)
        & (z > -1.05)
        & (y < y_rear_cut)
        & (ax > 0.52)
    )
    # Black A-pillars, side window surrounds, and outer roof rails
    in_black_pillars = (
        (z > -0.64) & (z < 0.94)
        & (y > 0.68)
        & (ax > 0.34)
    )
    # Black roof center base with bold yellow diagonal racing stripes (Ref Photo 3)
    in_roof_center = (z > -0.58) & (z < 0.34) & (y > 0.96) & (ax <= 0.36)
    # Black hood vent recess (1.04 < Z < 1.56, |X| < 0.36, Y < 0.74)
    in_hood_vent = (z > 1.02) & (z < 1.58) & (ax < 0.36) & (y < 0.75)
    # Dark underside & deep lower rocker edges
    in_underside = (y < 0.125) | ((ny < -0.75) & (y < 0.32))

    # Apply Satin Black with subtle graphite diagonal racing sheen
    cw = carbon_weave_mod(P)
    black_sheen = BLACK_SATIN[None, :] + (cw[:, None] * 2.2)
    # Subtle diagonal satin graphite stripe texture inside black door/rear-quarter
    satin_stripe = np.sin((z * 4.5 - y * 3.2) * math.pi) > 0.45
    black_sheen = np.where(satin_stripe[:, None], black_sheen + 4.5, black_sheen)

    is_black = in_black_side | in_black_pillars | in_hood_vent | in_underside
    col[is_black] = black_sheen[is_black]

    # Roof center: bold alternating diagonal yellow & satin-black racing stripes!
    if in_roof_center.any():
        rc_z = z[in_roof_center]
        rc_x = ax[in_roof_center]
        stripe_phase = np.mod((rc_z * 5.2 - rc_x * 2.4), 1.0)
        rc_col = np.where((stripe_phase < 0.52)[:, None], YELLOW_MAIN, BLACK_SATIN + cw[in_roof_center, None] * 2.5)
        col[in_roof_center] = rc_col

    # Subtle black/yellow checker accent strip behind rear engine louver (Ref Photo 3: Z in [-2.02, -1.68])
    in_deck_check = (z > -2.02) & (z < -1.66) & (ax < 0.42) & (y > 0.78) & (ny > 0.55)
    if in_deck_check.any():
        cz = np.floor((z[in_deck_check] + 2.02) / 0.085).astype(np.int32)
        cx = np.floor((x[in_deck_check] + 0.42) / 0.085).astype(np.int32)
        chk = ((cz + cx) & 1) == 0
        col[in_deck_check] = np.where(chk[:, None], BLACK_SATIN + 3.0, YELLOW_MAIN)

    rgb[yy, xx] = np.clip(col, 0.0, 255.0)

    # --- 2. Mirrors (Satin Black), Wing Blade & Endplates (Carbon Satin Black) ---
    for mask_p, base_c, amp in ((m_mirr, BLACK_SATIN, 3.0), (m_wing, CARBON_BASE, 4.5), (m_endp, CARBON_BASE, 4.5)):
        py, px = np.nonzero(mask_p)
        if len(py):
            rgb[py, px] = np.clip(base_c[None, :] + carbon_weave_mod(pos[py, px])[:, None] * amp, 0.0, 255.0)

    # --- 3. 3D Projected De-Branded Decals (ZERO real brands!) ---
    # Side doors: Solangol (white on black door)
    dec_sol_w = make_solangol(text_col=C_WHITE, dark_mode=True)
    proj_both_sides(rgb, pos, nrm, m_body, dec_sol_w, y_c=0.45, z_c=-0.04, w_m=0.66, h_m=0.16, tilt_deg=4.5)

    # Upper door beltline: WESTWIND
    dec_ww = make_text_badge("WESTWIND", w=600, h=140, fg=C_SILVER, italic=True, subtext="RACING SERVICES")
    proj_both_sides(rgb, pos, nrm, m_body, dec_ww, y_c=0.62, z_c=0.04, w_m=0.44, h_m=0.10, tilt_deg=3.0)

    # Front door endurance plate #81 + DXL + LM GT3
    dec_p81 = make_wec_plate("81")
    proj_both_sides(rgb, pos, nrm, m_body, dec_p81, y_c=0.45, z_c=0.44, w_m=0.29, h_m=0.41, tilt_deg=0.0)

    # Lower door yellow wedge: GOOD RACE
    dec_gr_b = make_good_race(fg=C_BLACK)
    proj_both_sides(rgb, pos, nrm, m_body, dec_gr_b, y_c=0.22, z_c=0.31, w_m=0.32, h_m=0.062, tilt_deg=0.0)

    # Rear quarter black panel: REC PLAY, NRG MOTION, Z08 GT3 (cleanly inside satin-black rear quarter)
    dec_rp_w = make_rec_play(fg=C_WHITE)
    proj_both_sides(rgb, pos, nrm, m_body, dec_rp_w, y_c=0.60, z_c=-0.74, w_m=0.145, h_m=0.120)
    dec_nrg = make_text_badge("NRG MOTION", w=520, h=140, fg=C_WHITE, italic=True, subtext="PERFORMANCE")
    proj_both_sides(rgb, pos, nrm, m_body, dec_nrg, y_c=0.47, z_c=-0.79, w_m=0.23, h_m=0.065)
    dec_z08 = make_z08_badge(fg=C_WHITE)
    proj_both_sides(rgb, pos, nrm, m_body, dec_z08, y_c=0.34, z_c=-0.81, w_m=0.21, h_m=0.075)

    # Rear fender yellow shoulder: SKYLINEVENTS.ORG + GOOD RACE
    dec_sky = make_skyline_box(fg=C_BLACK)
    proj_both_sides(rgb, pos, nrm, m_body, dec_sky, y_c=0.77, z_c=-1.38, w_m=0.34, h_m=0.095, min_ndot=0.25)
    proj_both_sides(rgb, pos, nrm, m_body, dec_gr_b, y_c=0.66, z_c=-1.86, w_m=0.26, h_m=0.052, min_ndot=0.28)

    # Front fender yellow: GOOD RACE (cleanly above canard) + Solangol cleanly below headlight
    proj_both_sides(rgb, pos, nrm, m_body, dec_gr_b, y_c=0.435, z_c=1.62, w_m=0.22, h_m=0.044, min_ndot=0.25)
    dec_sol_b = make_solangol(text_col=C_BLACK, dark_mode=False)
    proj_both_sides(rgb, pos, nrm, m_body, dec_sol_b, y_c=0.495, z_c=1.83, w_m=0.28, h_m=0.065, min_ndot=0.20)

    # Hood vent: vertical white/yellow stripes & gold stars!
    dec_stars = make_hood_stars_stripes(stripe_col=C_WHITE, star_col=C_YELLOW)
    proj_decal(
        rgb, pos, nrm, m_body, dec_stars,
        center_3d=(0.0, 0.65, 1.32), right_3d=(1.0, 0.0, 0.0), down_3d=(0.0, -0.22, 0.975),
        n_dir=(0.0, 0.975, 0.22), w_m=0.58, h_m=0.50, min_ndot=0.35, max_depth=0.25,
        region_mask=(pos[:, :, 2] > 1.04) & (pos[:, :, 2] < 1.57) & (np.abs(pos[:, :, 0]) < 0.35),
    )

    # Front center hood: REC PLAY + nose twin-flag crest
    dec_rp_b = make_rec_play(fg=C_BLACK)
    proj_decal(
        rgb, pos, nrm, m_body, dec_rp_b,
        center_3d=(0.0, 0.60, 1.77), right_3d=(1.0, 0.0, 0.0), down_3d=(0.0, -0.28, 0.96),
        n_dir=(0.0, 0.96, 0.28), w_m=0.28, h_m=0.23, min_ndot=0.45, max_depth=0.22,
    )
    dec_crest = make_twin_flag_crest(primary=C_YELLOW, secondary=C_BLACK, accent=C_RED)
    proj_decal(
        rgb, pos, nrm, m_body, dec_crest,
        center_3d=(0.0, 0.50, 2.06), right_3d=(1.0, 0.0, 0.0), down_3d=(0.0, -0.35, 0.936),
        n_dir=(0.0, 0.936, 0.35), w_m=0.17, h_m=0.15, min_ndot=0.40, max_depth=0.20,
    )

    # Left & Right Hood fenders: #81 plate on left (+X), racing flag + LM GT3 on right (-X)
    dec_h81 = make_hood_plate("81")
    proj_decal(
        rgb, pos, nrm, m_body, dec_h81,
        center_3d=(+0.56, 0.69, 1.33), right_3d=(1.0, 0.0, 0.0), down_3d=(0.0, -0.20, 0.98),
        n_dir=(0.0, 0.98, 0.20), w_m=0.33, h_m=0.31, min_ndot=0.45, max_depth=0.22,
    )
    dec_flag = make_hood_flag_badge()
    proj_decal(
        rgb, pos, nrm, m_body, dec_flag,
        center_3d=(-0.56, 0.69, 1.33), right_3d=(1.0, 0.0, 0.0), down_3d=(0.0, -0.20, 0.98),
        n_dir=(0.0, 0.98, 0.20), w_m=0.31, h_m=0.22, min_ndot=0.45, max_depth=0.22,
    )

    # Roof twin-flag emblem (large crisp golden-yellow & black V-crest!)
    dec_roof_crest = make_twin_flag_crest(primary=C_YELLOW, secondary=C_BLACK, accent=C_AMBER)
    proj_decal(
        rgb, pos, nrm, m_body, dec_roof_crest,
        center_3d=(0.0, 1.09, -0.14), right_3d=(1.0, 0.0, 0.0), down_3d=(0.0, 0.0, 1.0),
        n_dir=(0.0, 1.0, 0.0), w_m=0.62, h_m=0.56, min_ndot=0.55, max_depth=0.20,
        region_mask=(pos[:, :, 1] > 0.95) & (pos[:, :, 2] > -0.58) & (pos[:, :, 2] < 0.34),
    )

    # Rear fascia: CORVARA script (cleanly below deck lip crease) + left & right Solangol under taillights
    dec_corv_b = make_corvara_script(fg=C_BLACK)
    proj_decal(
        rgb, pos, nrm, m_body, dec_corv_b,
        center_3d=(0.0, 0.708, -2.23), right_3d=(-1.0, 0.0, 0.0), down_3d=(0.0, -0.99, -0.14),
        n_dir=(0.0, 0.14, -0.99), w_m=0.58, h_m=0.088, min_ndot=0.25, max_depth=0.24,
        region_mask=(pos[:, :, 2] < -2.05) & (pos[:, :, 1] > 0.65) & (pos[:, :, 1] < 0.755),
    )
    for sx in (+0.62, -0.62):
        proj_decal(
            rgb, pos, nrm, m_body, dec_sol_b,
            center_3d=(sx, 0.60, -2.22), right_3d=(-1.0, 0.0, 0.0), down_3d=(0.0, -1.0, 0.0),
            n_dir=(0.0, 0.0, -1.0), w_m=0.31, h_m=0.072, min_ndot=0.35, max_depth=0.24,
            region_mask=(pos[:, :, 2] < -2.02),
        )

    # Rear Wing Blade top: bold white '( TR ) SPORT'
    dec_wing = make_wing_tr_sport()
    proj_decal(
        rgb, pos, nrm, m_wing, dec_wing,
        center_3d=(0.0, 1.04, -2.14), right_3d=(1.0, 0.0, 0.0), down_3d=(0.0, 0.0, 1.0),
        n_dir=(0.0, 1.0, 0.0), w_m=1.46, h_m=0.28, min_ndot=0.35, max_depth=0.20,
    )

    return dilate_into_gutter(rgb, paint_mask, keep_mask)


# ---------------------------------------------------------------------------
# Livery 2: Schwarz / Gelb #82 (2025 TF Sport #82 inverted sister car, de-branded)
# ---------------------------------------------------------------------------
def build_schwarzgelb(base_orig, pos, nrm, part_id, paint_mask, keep_mask, pid_map):
    rgb = base_orig.copy()
    m_body = part_id == pid_map["Object_147"]
    m_wing = part_id == pid_map["Object_169"]
    m_endp = part_id == pid_map["Object_155"]
    m_mirr = part_id == pid_map["Object_161"]

    # --- 1. Main Body Base Paint: Inverted Black Front/Rear + Vibrant Yellow Mid/Doors/Roof ---
    yy, xx = np.nonzero(m_body)
    P = pos[yy, xx]
    N_v = nrm[yy, xx]
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    ax = np.abs(x)
    nx, ny, nz = N_v[:, 0], N_v[:, 1], N_v[:, 2]

    lvl = geom_camo_levels(x, y, z)
    cw = carbon_weave_mod(P)

    # Satin Black + sharp charcoal/graphite/silver diagonal racing camo (matches Ref Photo 1 bottom!)
    black_camo = np.empty((len(x), 3), np.float32)
    black_camo[:] = BLACK_SATIN + cw[:, None] * 2.5
    black_camo[lvl == 1] = BLACK_CHARCOAL + cw[lvl == 1, None] * 2.5
    black_camo[lvl == 2] = BLACK_GRAPHITE + cw[lvl == 2, None] * 2.0
    # Crisp subtle silver-grey geometric shards on deep satin-black front fenders & nose
    front_accent = (lvl == 3) & (z > 0.55)
    black_camo[front_accent] = BLACK_SILVER + 16.0
    rear_accent = (lvl == 3) & (z <= 0.55)
    black_camo[rear_accent] = BLACK_GRAPHITE + 12.0

    # Racing Yellow for doors, A-pillars, roof, and lower rear quarter ahead of rear wheel arch!
    yellow_body = np.empty((len(x), 3), np.float32)
    yellow_body[:] = YELLOW_MAIN
    # Subtle warm tone variation on door curves (very clean solid yellow like Photo 1 bottom)
    yellow_body[lvl == 3] = YELLOW_LIGHT * 0.45 + YELLOW_MAIN * 0.55

    # Front cutline behind front wheel arch: (z=+0.34 at y=0.16) slanting forward to (z=+0.62 at y=0.68)
    z_front_cut = 0.34 + 0.54 * (y - 0.16)
    # Rear cutline from C-pillar base (z=-0.68, y=0.92) down-back to rear wheel arch (z=-1.08, y=0.62)
    y_rear_cut = 0.62 + np.maximum(0.0, z + 1.08) * 0.75

    # Yellow mid-section: doors, lower rear quarter ahead of rear wheel, A-pillars, and roof!
    in_yellow_door = (z < z_front_cut) & (z > -1.07) & (y < y_rear_cut) & (y > 0.235) & (ax > 0.48)
    in_yellow_apillar_roof = (z > -0.68) & (z < 0.88) & (y > 0.68)
    # Keep lower side rocker strip below Y=0.235 satin black (carries crisp white GOOD RACE!)
    in_underside = (y < 0.125) | ((ny < -0.75) & (y < 0.32))
    # Keep hood vent dark carbon
    in_hood_vent = (z > 1.02) & (z < 1.58) & (ax < 0.36) & (y < 0.75)

    is_yellow = (in_yellow_door | in_yellow_apillar_roof) & (~in_underside) & (~in_hood_vent)

    col = black_camo.copy()
    col[is_yellow] = yellow_body[is_yellow]

    # Roof center: sleek satin-black diagonal racing stripes over yellow roof!
    in_roof_center = (z > -0.56) & (z < 0.32) & (y > 0.98) & (ax < 0.30)
    if in_roof_center.any():
        rc_z = z[in_roof_center]
        rc_x = ax[in_roof_center]
        stripe_phase = np.mod((rc_z * 5.0 - rc_x * 2.2), 1.0)
        rc_col = np.where((stripe_phase < 0.32)[:, None], BLACK_SATIN + 4.0, YELLOW_MAIN)
        col[in_roof_center] = rc_col

    rgb[yy, xx] = np.clip(col, 0.0, 255.0)

    # --- 2. Mirrors (Racing Yellow!), Wing Blade (Carbon Black), Endplates (Yellow outer / Black inner!) ---
    py, px = np.nonzero(m_mirr)
    if len(py):
        rgb[py, px] = YELLOW_MAIN
    py, px = np.nonzero(m_wing)
    if len(py):
        rgb[py, px] = np.clip(CARBON_BASE[None, :] + carbon_weave_mod(pos[py, px])[:, None] * 4.5, 0.0, 255.0)
    py, px = np.nonzero(m_endp)
    if len(py):
        enx = np.abs(nrm[py, px, 0])
        # Outer faces of wing endplates = Racing Yellow (matches Ref Photo 2 track shot of #82!)
        ec = np.where((enx > 0.50)[:, None], YELLOW_MAIN, CARBON_BASE + carbon_weave_mod(pos[py, px])[:, None] * 4.0)
        rgb[py, px] = np.clip(ec, 0.0, 255.0)

    # --- 3. 3D Projected De-Branded Decals (ZERO real brands!) ---
    # Yellow doors: clean commanding bold serif 'ignition' wordmark (replaces innovation)
    dec_ign_b = make_ignition(fg=C_BLACK)
    proj_both_sides(rgb, pos, nrm, m_body, dec_ign_b, y_c=0.455, z_c=-0.02, w_m=0.70, h_m=0.165, tilt_deg=2.8)

    # Front door endurance plate #82 + DXL + LM GT3
    dec_p82 = make_wec_plate("82")
    proj_both_sides(rgb, pos, nrm, m_body, dec_p82, y_c=0.45, z_c=0.44, w_m=0.29, h_m=0.41)

    # Black lower rocker strip under door: crisp white GOOD RACE
    dec_gr_w = make_good_race(fg=C_WHITE)
    proj_both_sides(rgb, pos, nrm, m_body, dec_gr_w, y_c=0.19, z_c=0.22, w_m=0.32, h_m=0.062)

    # Black upper rear quarter above rear wheel: iconic bold white 'O8 [sail] Oils' (replaces Q8 Oils)
    dec_o8 = make_o8_oils()
    proj_both_sides(rgb, pos, nrm, m_body, dec_o8, y_c=0.77, z_c=-1.38, w_m=0.64, h_m=0.17, tilt_deg=-2.5, min_ndot=0.22)

    # Yellow lower rear quarter: sleek dark Z08 GT3 badge
    dec_z08_b = make_z08_badge(fg=C_BLACK)
    proj_both_sides(rgb, pos, nrm, m_body, dec_z08_b, y_c=0.42, z_c=-0.81, w_m=0.21, h_m=0.075)

    # Black front fender & nose: white GOOD RACE (above canard) + white 'ignition' cleanly below headlights
    proj_both_sides(rgb, pos, nrm, m_body, dec_gr_w, y_c=0.435, z_c=1.62, w_m=0.22, h_m=0.044, min_ndot=0.25)
    dec_ign_w = make_ignition(fg=C_WHITE)
    proj_both_sides(rgb, pos, nrm, m_body, dec_ign_w, y_c=0.495, z_c=1.83, w_m=0.29, h_m=0.068, min_ndot=0.20)

    # Hood vent: vertical silver-white stripes & yellow stars
    dec_stars = make_hood_stars_stripes(stripe_col=C_SILVER, star_col=C_YELLOW)
    proj_decal(
        rgb, pos, nrm, m_body, dec_stars,
        center_3d=(0.0, 0.65, 1.32), right_3d=(1.0, 0.0, 0.0), down_3d=(0.0, -0.22, 0.975),
        n_dir=(0.0, 0.975, 0.22), w_m=0.58, h_m=0.50, min_ndot=0.35, max_depth=0.25,
        region_mask=(pos[:, :, 2] > 1.04) & (pos[:, :, 2] < 1.57) & (np.abs(pos[:, :, 0]) < 0.35),
    )

    # Front center hood: crisp white 'O8 Oils' + golden nose twin-flag crest
    proj_decal(
        rgb, pos, nrm, m_body, dec_o8,
        center_3d=(0.0, 0.60, 1.77), right_3d=(1.0, 0.0, 0.0), down_3d=(0.0, -0.28, 0.96),
        n_dir=(0.0, 0.96, 0.28), w_m=0.48, h_m=0.13, min_ndot=0.45, max_depth=0.22,
    )
    dec_crest = make_twin_flag_crest(primary=C_YELLOW, secondary=C_BLACK, accent=C_RED)
    proj_decal(
        rgb, pos, nrm, m_body, dec_crest,
        center_3d=(0.0, 0.50, 2.06), right_3d=(1.0, 0.0, 0.0), down_3d=(0.0, -0.35, 0.936),
        n_dir=(0.0, 0.936, 0.35), w_m=0.17, h_m=0.15, min_ndot=0.40, max_depth=0.20,
    )

    # Hood fenders: #82 plate on left (+X), racing flag + LM GT3 on right (-X)
    dec_h82 = make_hood_plate("82")
    proj_decal(
        rgb, pos, nrm, m_body, dec_h82,
        center_3d=(+0.56, 0.69, 1.33), right_3d=(1.0, 0.0, 0.0), down_3d=(0.0, -0.20, 0.98),
        n_dir=(0.0, 0.98, 0.20), w_m=0.33, h_m=0.31, min_ndot=0.45, max_depth=0.22,
    )
    dec_flag = make_hood_flag_badge()
    proj_decal(
        rgb, pos, nrm, m_body, dec_flag,
        center_3d=(-0.56, 0.69, 1.33), right_3d=(1.0, 0.0, 0.0), down_3d=(0.0, -0.20, 0.98),
        n_dir=(0.0, 0.98, 0.20), w_m=0.31, h_m=0.22, min_ndot=0.45, max_depth=0.22,
    )

    # Roof twin-flag emblem (dark/yellow inverted crest on yellow roof!)
    dec_roof_crest = make_twin_flag_crest(primary=C_BLACK, secondary=C_YELLOW, accent=C_RED)
    proj_decal(
        rgb, pos, nrm, m_body, dec_roof_crest,
        center_3d=(0.0, 1.09, -0.14), right_3d=(1.0, 0.0, 0.0), down_3d=(0.0, 0.0, 1.0),
        n_dir=(0.0, 1.0, 0.0), w_m=0.60, h_m=0.54, min_ndot=0.55, max_depth=0.20,
        region_mask=(pos[:, :, 1] > 0.95) & (pos[:, :, 2] > -0.58) & (pos[:, :, 2] < 0.34),
    )

    # Rear black fascia: crisp white CORVARA script (cleanly below deck lip) + white 'ignition' & 'O8 Oils'
    dec_corv_w = make_corvara_script(fg=C_WHITE)
    proj_decal(
        rgb, pos, nrm, m_body, dec_corv_w,
        center_3d=(0.0, 0.708, -2.23), right_3d=(-1.0, 0.0, 0.0), down_3d=(0.0, -0.99, -0.14),
        n_dir=(0.0, 0.14, -0.99), w_m=0.58, h_m=0.088, min_ndot=0.25, max_depth=0.24,
        region_mask=(pos[:, :, 2] < -2.05) & (pos[:, :, 1] > 0.65) & (pos[:, :, 1] < 0.755),
    )
    proj_decal(
        rgb, pos, nrm, m_body, dec_ign_w,
        center_3d=(+0.62, 0.60, -2.22), right_3d=(-1.0, 0.0, 0.0), down_3d=(0.0, -1.0, 0.0),
        n_dir=(0.0, 0.0, -1.0), w_m=0.32, h_m=0.072, min_ndot=0.35, max_depth=0.24,
        region_mask=(pos[:, :, 2] < -2.02),
    )
    proj_decal(
        rgb, pos, nrm, m_body, dec_o8,
        center_3d=(-0.62, 0.60, -2.22), right_3d=(-1.0, 0.0, 0.0), down_3d=(0.0, -1.0, 0.0),
        n_dir=(0.0, 0.0, -1.0), w_m=0.33, h_m=0.088, min_ndot=0.35, max_depth=0.24,
        region_mask=(pos[:, :, 2] < -2.02),
    )

    # Rear Wing Blade top: bold white '( TR ) SPORT'
    dec_wing = make_wing_tr_sport()
    proj_decal(
        rgb, pos, nrm, m_wing, dec_wing,
        center_3d=(0.0, 1.04, -2.14), right_3d=(1.0, 0.0, 0.0), down_3d=(0.0, 0.0, 1.0),
        n_dir=(0.0, 1.0, 0.0), w_m=1.46, h_m=0.28, min_ndot=0.35, max_depth=0.20,
    )

    return dilate_into_gutter(rgb, paint_mask, keep_mask)


# ---------------------------------------------------------------------------
# Livery 3: Weiss / Rot #24 (2025 Steller Motorsport 24h GT style, de-branded)
# ---------------------------------------------------------------------------
def build_weissrot(base_orig, pos, nrm, part_id, paint_mask, keep_mask, pid_map):
    rgb = base_orig.copy()
    m_body = part_id == pid_map["Object_147"]
    m_wing = part_id == pid_map["Object_169"]
    m_endp = part_id == pid_map["Object_155"]
    m_mirr = part_id == pid_map["Object_161"]

    # --- 1. Main Body: Crisp White + Sweeping Vivid Red-Orange & Crimson Aero Graphics ---
    yy, xx = np.nonzero(m_body)
    P = pos[yy, xx]
    N_v = nrm[yy, xx]
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    ax = np.abs(x)
    nx, ny, nz = N_v[:, 0], N_v[:, 1], N_v[:, 2]
    cw = carbon_weave_mod(P)

    col = np.empty((len(x), 3), np.float32)
    col[:] = WHITE_PURE

    # A. Sweeping Red-Orange A-pillar, roof-rail, side-window beltline & C-pillar ribbon (Photos 5 & 6)
    # 1) Roof rails + A-pillars + C-pillars
    in_roof_rail = (z > -1.05) & (z < 0.96) & (y > 0.72) & (ax > 0.34) & (ax < 0.76)
    # Taper roof rail inward smoothly at front & rear corners of roof
    in_roof_front_curve = (z > 0.05) & (z < 0.42) & (y > 0.96) & (ax > 0.28 - (z - 0.05) * 0.30)
    in_roof_rear_curve = (z > -0.82) & (z < -0.35) & (y > 0.92) & (ax > 0.32 - (-0.35 - z) * 0.25)

    # 2) Lower side-window beltline flame/ribbon sweeping forward from C-pillar to front fender top
    belt_y_lo = 0.64 + np.clip((0.35 - z) * 0.14, 0.0, 0.12)
    in_belt_ribbon = (z > 0.10) & (z < 0.96) & (y > belt_y_lo) & (y < 0.84) & (ax > 0.66)
    # Tapered spear tip running forward onto door upper sill behind mirror
    spear_hi = 0.72 - np.maximum(0.0, 0.35 - z) * 0.08
    spear_lo = 0.64 + np.maximum(0.0, 0.35 - z) * 0.05
    in_door_spear = (z > -0.45) & (z <= 0.35) & (y > spear_lo) & (y < spear_hi) & (ax > 0.78)

    # 3) Sweeping Red-Orange V-arrow behind rear engine window (Photo 5 & 6!)
    # Starts wide along engine bay sides (Z=-1.15..-1.75, |X|~0.44..0.68) and converges to a sharp V at (X=0, Z=-2.10)!
    v_width = np.maximum(0.0, (z + 2.11) * 1.45)
    in_rear_v = (z > -2.11) & (z < -1.62) & (y > 0.76) & (ax < v_width) & (ax < 0.64)
    in_engine_border = (z >= -1.62) & (z < -0.78) & (y > 0.78) & (ax > 0.36) & (ax < 0.68)

    # 4) Front hood & fender vivid red-orange sweeping aero slashes (Photo 6!)
    # Sleek curved slash hugging outer edge of hood vent leaving clean white panels for #24 & SPRINT
    slash_center_x = 0.38 + (1.60 - z) * 0.64
    in_hood_slash = (
        (z > 0.84) & (z < 1.62)
        & (y > 0.56)
        & (np.abs(ax - slash_center_x) < 0.058)
    )
    # Secondary outer red-orange eyebrow sweep above front wheel arch
    arch_arc_y = 0.66 + 0.05 * np.cos((z - 1.18) * 3.8)
    in_front_arch_sweep = (
        (z > 0.76) & (z < 1.62)
        & (ax > 0.74)
        & (y > arch_arc_y - 0.055) & (y < arch_arc_y + 0.065)
    )

    is_red_orange = (
        in_roof_rail | in_roof_front_curve | in_roof_rear_curve
        | in_belt_ribbon | in_door_spear
        | in_rear_v | in_engine_border
        | in_hood_slash | in_front_arch_sweep
    )
    col[is_red_orange] = RED_ORANGE

    # B. Bold Crimson-Red Rear Quarter Swoop around Rear Wheel Arch (Photos 5 & 6!)
    # Curved swoop rising from behind door intake (Z=-0.62, Y=0.16) up & over rear wheel arch to Z=-1.75
    swoop_front = -0.62 - (y - 0.20) * 0.52
    swoop_rear = -1.78 + np.maximum(0.0, y - 0.55) * 0.90
    in_rear_swoop = (
        (z < swoop_front) & (z > swoop_rear)
        & (ax > 0.72)
        & (y > 0.14) & (y < 0.84)
    )
    # Sharp white aerodynamic cutout lightning slice across upper rear fender (Photo 6!)
    cut_line = 0.68 - (z + 1.10) * 0.42
    in_white_cutout = (
        (z < -1.18) & (z > -1.76)
        & (y > cut_line) & (y < cut_line + 0.14)
        & (ax > 0.76)
    )
    # Small crisp red fender slash on rear fender shoulder (Photo 5 & 6: behind C-pillar, Z in [-1.58, -1.25], top)
    in_rear_top_slash = (
        (z > -1.62) & (z < -1.18)
        & (ax > 0.66) & (ax < 0.88)
        & (y > 0.79)
        & (np.abs((z + 1.40) * 0.8 + (ax - 0.76)) < 0.10)
    )

    is_crimson = (in_rear_swoop & (~in_white_cutout)) | in_rear_top_slash
    col[is_crimson] = RED_CRIMSON

    # Smooth subtle red-orange -> crimson gradient transition along C-pillar/rear quarter junction
    blend_zone = is_red_orange & (z < -0.80) & (z > -1.35) & (ax > 0.64)
    if blend_zone.any():
        t = np.clip((-0.80 - z[blend_zone]) / 0.55, 0.0, 1.0)[:, None]
        col[blend_zone] = RED_ORANGE * (1.0 - t) + RED_CRIMSON * t

    # C. Dark Satin Anthracite/Carbon Zones:
    # 1) Hood vent interior (Photo 6: dark matte carbon!)
    in_hood_vent = (z > 1.02) & (z < 1.58) & (ax < 0.36) & (y < 0.74)
    # 2) Rear lower bumper fascia & license recess (Photo 5: dark satin anthracite below Y=0.61!)
    in_rear_fascia = (z < -2.02) & (y < 0.61) & (ax < 0.86)
    # 3) Lower black side skirt rocker strip (carries white METATAPE!)
    in_side_skirt = (y < 0.215) & (z > -0.78) & (z < 0.66) & (ax > 0.80)
    # 4) Underside lip
    in_underside = (y < 0.125) | ((ny < -0.75) & (y < 0.32))

    col[in_hood_vent | in_underside] = CARBON_BASE[None, :] + cw[in_hood_vent | in_underside, None] * 3.5
    col[in_rear_fascia] = CARBON_ANTHRACITE[None, :] + cw[in_rear_fascia, None] * 2.5
    col[in_side_skirt] = BLACK_SATIN[None, :] + cw[in_side_skirt, None] * 2.5

    # Crisp thin dark carbon accent stripe along front lower fender vent behind front wheel
    in_fender_vent = (z > 0.60) & (z < 0.77) & (y > 0.18) & (y < 0.58) & (ax > 0.82)
    col[in_fender_vent] = BLACK_SATIN + 4.0

    rgb[yy, xx] = np.clip(col, 0.0, 255.0)

    # --- 2. Mirrors (White cap with Red-Orange upper accent & black base), Wing & Endplates (Carbon Black) ---
    py, px = np.nonzero(m_mirr)
    if len(py):
        my = pos[py, px, 1]
        mc = np.where((my > 0.785)[:, None], WHITE_PURE, np.where((my > 0.745)[:, None], RED_ORANGE, BLACK_SATIN))
        rgb[py, px] = mc
    for mask_p in (m_wing, m_endp):
        py, px = np.nonzero(mask_p)
        if len(py):
            rgb[py, px] = np.clip(CARBON_BASE[None, :] + carbon_weave_mod(pos[py, px])[:, None] * 4.5, 0.0, 255.0)

    # --- 3. 3D Projected De-Branded Decals (ZERO real brands!) ---
    # Front door stack: Mobix 1 + CLOUDSPARK / 24H GT + #24 + ROWA
    dec_d24 = make_spa24_door_stack()
    proj_both_sides(rgb, pos, nrm, m_body, dec_d24, y_c=0.44, z_c=0.41, w_m=0.33, h_m=0.44)

    # White main door: OMEGA RACING + RACE FOR SCIENCE (clean breathing room away from intake)
    dec_sci = make_door_science_block()
    proj_both_sides(rgb, pos, nrm, m_body, dec_sci, y_c=0.43, z_c=-0.01, w_m=0.50, h_m=0.21, tilt_deg=2.0)

    # Black lower rocker skirt: white METATAPE
    dec_meta = make_text_badge("METATAPE", w=540, h=120, fg=C_WHITE, italic=True, subtext="MOTORSPORT FILMS")
    proj_both_sides(rgb, pos, nrm, m_body, dec_meta, y_c=0.175, z_c=0.06, w_m=0.30, h_m=0.065)

    # Rear quarter red panel: crisp white VINTEC (clear of intake) + yellow-box PISTELLI behind rear wheel arch
    dec_vin = make_text_badge("VINTEC", w=420, h=120, fg=C_WHITE, italic=True)
    proj_both_sides(rgb, pos, nrm, m_body, dec_vin, y_c=0.56, z_c=-0.95, w_m=0.18, h_m=0.052)
    dec_pis = make_pistelli()
    proj_both_sides(rgb, pos, nrm, m_body, dec_pis, y_c=0.57, z_c=-1.80, w_m=0.23, h_m=0.070, min_ndot=0.28)
    # Front fender outer: yellow-box PISTELLI (Photo 6!)
    proj_both_sides(rgb, pos, nrm, m_body, dec_pis, y_c=0.44, z_c=1.68, w_m=0.26, h_m=0.078, min_ndot=0.25)

    # Hood: Mobix 1 on front nose, CLOUDSPARK behind it, #24+ROWA on right fender (-X), SPRINT on left (+X)
    dec_mb_clean = make_mobix1(with_box=False)
    proj_decal(
        rgb, pos, nrm, m_body, dec_mb_clean,
        center_3d=(0.0, 0.56, 1.86), right_3d=(1.0, 0.0, 0.0), down_3d=(0.0, -0.30, 0.954),
        n_dir=(0.0, 0.954, 0.30), w_m=0.38, h_m=0.105, min_ndot=0.45, max_depth=0.22,
    )
    dec_cs = make_text_badge("CLOUDSPARK", w=560, h=120, fg=C_BLACK)
    proj_decal(
        rgb, pos, nrm, m_body, dec_cs,
        center_3d=(0.0, 0.62, 1.69), right_3d=(1.0, 0.0, 0.0), down_3d=(0.0, -0.25, 0.968),
        n_dir=(0.0, 0.968, 0.25), w_m=0.34, h_m=0.072, min_ndot=0.45, max_depth=0.22,
    )
    dec_h24 = make_hood_24_stack()
    proj_decal(
        rgb, pos, nrm, m_body, dec_h24,
        center_3d=(-0.56, 0.69, 1.33), right_3d=(1.0, 0.0, 0.0), down_3d=(0.0, -0.20, 0.98),
        n_dir=(0.0, 0.98, 0.20), w_m=0.34, h_m=0.32, min_ndot=0.45, max_depth=0.22,
    )
    dec_spr = make_text_badge("SPRINT", w=600, h=160, fg=C_DARK_GREY, italic=True)
    proj_decal(
        rgb, pos, nrm, m_body, dec_spr,
        center_3d=(+0.55, 0.69, 1.34), right_3d=(1.0, 0.0, 0.0), down_3d=(0.0, -0.20, 0.98),
        n_dir=(0.0, 0.98, 0.20), w_m=0.36, h_m=0.095, min_ndot=0.45, max_depth=0.22,
    )
    # Nose tip twin-flag crest (dark/red)
    dec_crest_r = make_twin_flag_crest(primary=C_DARK_GREY, secondary=C_WHITE, accent=C_RED)
    proj_decal(
        rgb, pos, nrm, m_body, dec_crest_r,
        center_3d=(0.0, 0.50, 2.06), right_3d=(1.0, 0.0, 0.0), down_3d=(0.0, -0.35, 0.936),
        n_dir=(0.0, 0.936, 0.35), w_m=0.16, h_m=0.14, min_ndot=0.40, max_depth=0.20,
    )

    # White Roof Center: Red-orange Stellar circular motorsport emblem (Photo 5!)
    dec_roof_s = make_stellar_roof_emblem()
    proj_decal(
        rgb, pos, nrm, m_body, dec_roof_s,
        center_3d=(0.0, 1.09, -0.14), right_3d=(1.0, 0.0, 0.0), down_3d=(0.0, 0.0, 1.0),
        n_dir=(0.0, 1.0, 0.0), w_m=0.52, h_m=0.52, min_ndot=0.55, max_depth=0.20,
        region_mask=(pos[:, :, 1] > 0.95) & (pos[:, :, 2] > -0.58) & (pos[:, :, 2] < 0.34),
    )

    # Rear White Lip: Crisp Red CORVARA script (cleanly below deck lip crease)
    dec_corv_r = make_corvara_script(fg=C_RED)
    proj_decal(
        rgb, pos, nrm, m_body, dec_corv_r,
        center_3d=(0.0, 0.708, -2.23), right_3d=(-1.0, 0.0, 0.0), down_3d=(0.0, -0.99, -0.14),
        n_dir=(0.0, 0.14, -0.99), w_m=0.58, h_m=0.088, min_ndot=0.25, max_depth=0.24,
        region_mask=(pos[:, :, 2] < -2.05) & (pos[:, :, 1] > 0.65) & (pos[:, :, 1] < 0.755),
    )

    # Rear Dark Anthracite Fascia: TORQENERGY (left), #24 (right), Mobix 1 (lower center — fully framed!)
    dec_tq = make_torqenergy_plate()
    proj_decal(
        rgb, pos, nrm, m_body, dec_tq,
        center_3d=(+0.21, 0.588, -2.24), right_3d=(-1.0, 0.0, 0.0), down_3d=(0.0, -1.0, 0.0),
        n_dir=(0.0, 0.0, -1.0), w_m=0.31, h_m=0.095, min_ndot=0.35, max_depth=0.24,
        region_mask=(pos[:, :, 2] < -2.05),
    )
    dec_r24 = make_text_badge("24", w=320, h=200, fg=C_PINK_NUM, italic=True)
    proj_decal(
        rgb, pos, nrm, m_body, dec_r24,
        center_3d=(-0.22, 0.588, -2.24), right_3d=(-1.0, 0.0, 0.0), down_3d=(0.0, -1.0, 0.0),
        n_dir=(0.0, 0.0, -1.0), w_m=0.19, h_m=0.120, min_ndot=0.35, max_depth=0.24,
        region_mask=(pos[:, :, 2] < -2.05),
    )
    dec_mb_box = make_mobix1(with_box=True)
    proj_decal(
        rgb, pos, nrm, m_body, dec_mb_box,
        center_3d=(0.0, 0.482, -2.24), right_3d=(-1.0, 0.0, 0.0), down_3d=(0.0, -1.0, 0.0),
        n_dir=(0.0, 0.0, -1.0), w_m=0.26, h_m=0.068, min_ndot=0.35, max_depth=0.24,
        region_mask=(pos[:, :, 2] < -2.05),
    )

    # Rear Wing Blade top: bold white 'STELLAR' with red-orange 'E'
    dec_wing = make_wing_stellar()
    proj_decal(
        rgb, pos, nrm, m_wing, dec_wing,
        center_3d=(0.0, 1.04, -2.14), right_3d=(1.0, 0.0, 0.0), down_3d=(0.0, 0.0, 1.0),
        n_dir=(0.0, 1.0, 0.0), w_m=1.48, h_m=0.28, min_ndot=0.35, max_depth=0.20,
    )

    # Rear Wing Endplates (outer +X & -X faces): crisp white 'OS' + orange arrow (replaces aws)
    dec_os = make_os_endplate()
    proj_decal(
        rgb, pos, nrm, m_endp, dec_os,
        center_3d=(+0.84, 1.00, -2.12), right_3d=(0.0, 0.0, -1.0), down_3d=(0.0, -1.0, 0.0),
        n_dir=(+1.0, 0.0, 0.0), w_m=0.24, h_m=0.125, min_ndot=0.50, max_depth=0.12,
    )
    proj_decal(
        rgb, pos, nrm, m_endp, dec_os,
        center_3d=(-0.84, 1.00, -2.12), right_3d=(0.0, 0.0, +1.0), down_3d=(0.0, -1.0, 0.0),
        n_dir=(-1.0, 0.0, 0.0), w_m=0.24, h_m=0.125, min_ndot=0.50, max_depth=0.12,
    )

    return dilate_into_gutter(rgb, paint_mask, keep_mask)


BUILDERS = {
    "gelbschwarz": ("c8r_livree_gelbschwarz.webp", build_gelbschwarz),
    "schwarzgelb": ("c8r_livree_schwarzgelb.webp", build_schwarzgelb),
    "weissrot": ("c8r_livree_weissrot.webp", build_weissrot),
}


def main():
    wanted = [a.lower() for a in sys.argv[1:]] or list(BUILDERS.keys())
    unknown = [w for w in wanted if w not in BUILDERS]
    if unknown:
        print("Unknown livery id(s):", unknown, "Available:", list(BUILDERS.keys()))
        return 1

    print(f"Loading corvettec8r mesh and rasterizing {G}x{G} UV surface map...")
    parts = load_body_parts()
    pos, nrm, part_id, paint_mask, keep_mask, pid_map = rasterize_body(parts, G)
    print(f"  Rasterized paint_mask={int(paint_mask.sum()):,} px, keep_mask={int(keep_mask.sum()):,} px")

    orig_im = Image.open(os.path.join(ORD, "tx_body.webp")).convert("RGB")
    base_orig = np.asarray(orig_im.resize((G, G), Image.LANCZOS), dtype=np.float32)

    for lid in wanted:
        fname, fn = BUILDERS[lid]
        print(f"Generating {lid} -> {fname} ...")
        hi = fn(base_orig, pos, nrm, part_id, paint_mask, keep_mask, pid_map)
        im_out = Image.fromarray(np.clip(hi, 0, 255).astype(np.uint8), "RGB").resize((N, N), Image.LANCZOS)
        out_path = os.path.join(ORD, fname)
        im_out.save(out_path, "WEBP", quality=92, method=6)
        kb = os.path.getsize(out_path) / 1024.0
        print(f"  saved {out_path} ({N}x{N}, {kb:.1f} KB)")

    return 0


if __name__ == "__main__":
    sys.exit(main())
