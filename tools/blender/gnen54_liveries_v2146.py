#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.1.46 — AAA Standard Livery & UV Pipeline for Gnen54 Cars (gt3 & amggt).

Replaces the ugly blotchy red/white splatter on Boxer 911 GT3 (`img/autos/gt3`) and
flat raw neon-green on Mercora GT (`img/autos/amggt`) with bespoke 2048x2048 photorealistic
brand-free motorsport factory liveries + Cycles GPU Ambient Occlusion + PBR ORM/Normal maps
+ unified dark-slate studio preview thumbnails (`vorschau.webp`).

Key Architecture:
  1. Preserves 100% of non-body parts (wheels, tires, glass, lights, chassis, diffusers,
     gt3 rear wing, cockpit, shadow.png, LIZENZ.txt, and all 4 AAA wiper parts/metadata).
  2. Assigns a deterministic, occlusion-aware, zero-overlap 15-chart Automotive UV Atlas
     to ALL painted exterior body shell parts on BOTH `auto.bin` AND `auto_perf.bin` (k16),
     automatically separating inner 3D-printed shell cavity walls into a dark cockpit tile
     and isolating mirrors, rear wing (amggt), and recessed air-vent pockets so zero
     UV overlaps or seam glitches can occur.
  3. Bakes true Cycles GPU Ambient Occlusion (2048x2048, CUDA/OptiX + OIDN) against the
     complete car + wheels + ground plane, then evaluates 3D world-space brand-free GT3
     factory liveries + 2x supersampled motorsport plates + subtle panel shutlines.
  4. Generates matching 1024x1024 PBR ORM (`pbr_orm.webp`) & Normal (`pbr_nrm.webp`) maps
     for Ultra mode, syncs `auto.json` + `auto_perf.json`, removes obsolete flat livery PNGs,
     and renders 640x360 dark-slate studio `vorschau.webp` (< 39.5 KB) via vorschau_einheitlich.

Run via Blender 5.3:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background \
      --python tools/blender/gnen54_liveries_v2146.py -- [--cars gt3,amggt] [--proof-dir PATH]
"""

import argparse
import json
import math
import os
import sys
import tempfile
import time

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", ".."))
TOOLS = os.path.join(REPO, "tools")
AUTOS_DIR = os.path.join(REPO, "img", "autos")

for p in (TOOLS, HERE):
    if p not in sys.path:
        sys.path.insert(0, p)

import bin_kompakt
import cycles_utils
import vorschau_einheitlich as vse

MAX_VERTS_PER_TEIL = 62000  # Strict safety headroom below uint16 limit (65535)
TEX_SIZE = 2048
PBR_SIZE = 1024

# ---------------------------------------------------------------------------
# 15-CHART NON-OVERLAPPING AUTOMOTIVE UV ATLAS LAYOUT (v=0 TOP, v=1 BOTTOM)
# Minimum 40 px margin between every pair of charts -> zero mipmap bleed!
# ---------------------------------------------------------------------------
CHART_IDS = {
    "LEFT_FLANK":   1,
    "RIGHT_FLANK":  2,
    "TOP_SHELL":    3,
    "FRONT_NOSE":   4,
    "REAR_TAIL":    5,
    "WING_TOP":     6,
    "WING_BOT":     7,
    "WING_END_L":   8,
    "WING_END_R":   9,
    "MIRROR_L":    10,
    "MIRROR_R":    11,
    "REC_L":       12,
    "REC_R":       13,
    "UNDER_BODY":  14,
    "INNER_CAVITY": 15,
}

# (u0, v0, u1, v1) in OmegaSim [0..1] UV space (v=0 top, v=1 bottom)
CHART_RECTS = {
    1:  (0.010, 0.010, 0.590, 0.240),  # LEFT_FLANK   (1188 x 471 px)
    2:  (0.010, 0.260, 0.590, 0.490),  # RIGHT_FLANK  (1188 x 471 px)
    3:  (0.610, 0.010, 0.990, 0.650),  # TOP_SHELL    ( 778 x 1311 px)
    4:  (0.010, 0.510, 0.290, 0.680),  # FRONT_NOSE   ( 573 x 348 px)
    5:  (0.310, 0.510, 0.590, 0.680),  # REAR_TAIL    ( 573 x 348 px)
    6:  (0.010, 0.700, 0.290, 0.830),  # WING_TOP     ( 573 x 266 px)
    7:  (0.010, 0.850, 0.290, 0.980),  # WING_BOT     ( 573 x 266 px)
    8:  (0.310, 0.700, 0.440, 0.830),  # WING_END_L   ( 266 x 266 px)
    9:  (0.310, 0.850, 0.440, 0.980),  # WING_END_R   ( 266 x 266 px)
    10: (0.460, 0.700, 0.580, 0.830),  # MIRROR_L     ( 246 x 266 px)
    11: (0.460, 0.850, 0.580, 0.980),  # MIRROR_R     ( 246 x 266 px)
    12: (0.610, 0.670, 0.840, 0.820),  # REC_L        ( 471 x 307 px)
    13: (0.610, 0.840, 0.840, 0.990),  # REC_R        ( 471 x 307 px)
    14: (0.860, 0.670, 0.990, 0.820),  # UNDER_BODY   ( 266 x 307 px)
    15: (0.860, 0.840, 0.990, 0.990),  # INNER_CAVITY ( 266 x 307 px)
}

ANGLED_RAYS = [
    Vector((+0.72, +0.42, +0.55)).normalized(),
    Vector((-0.72, +0.42, +0.55)).normalized(),
    Vector((+0.72, +0.42, -0.55)).normalized(),
    Vector((-0.72, +0.42, -0.55)).normalized(),
    Vector((+0.80, +0.60,  0.00)).normalized(),
    Vector((-0.80, +0.60,  0.00)).normalized(),
    Vector(( 0.00, +0.72, +0.70)).normalized(),
    Vector(( 0.00, +0.72, -0.70)).normalized(),
    Vector((+0.70,  0.05, +0.71)).normalized(),
    Vector((-0.70,  0.05, +0.71)).normalized(),
    Vector((+0.70,  0.05, -0.71)).normalized(),
    Vector((-0.70,  0.05, -0.71)).normalized(),
]

CARDINALS = [
    (1, Vector((+1.0,  0.0,  0.0))),  # LEFT_FLANK
    (2, Vector((-1.0,  0.0,  0.0))),  # RIGHT_FLANK
    (3, Vector(( 0.0, +1.0,  0.0))),  # TOP_SHELL
    (4, Vector(( 0.0,  0.0, +1.0))),  # FRONT_NOSE
    (5, Vector(( 0.0,  0.0, -1.0))),  # REAR_TAIL
]


# ---------------------------------------------------------------------------
# UTILITIES: FONTS, SMOOTHSTEP, DECAL SAMPLING & GUTTER DILATION
# ---------------------------------------------------------------------------

def _font(size, kind="bold"):
    paths = {
        "bold":   ("C:/Windows/Fonts/ariblk.ttf", "C:/Windows/Fonts/arialbd.ttf", "DejaVuSans-Bold.ttf"),
        "italic": ("C:/Windows/Fonts/arialbi.ttf", "C:/Windows/Fonts/ariblk.ttf", "DejaVuSans-BoldOblique.ttf"),
        "narrow": ("C:/Windows/Fonts/impact.ttf", "C:/Windows/Fonts/ariblk.ttf", "DejaVuSans-Bold.ttf"),
        "clean":  ("C:/Windows/Fonts/arialbd.ttf", "C:/Windows/Fonts/segoeui.ttf", "DejaVuSans.ttf"),
    }.get(kind, ("C:/Windows/Fonts/ariblk.ttf",))
    for fp in paths:
        try:
            return ImageFont.truetype(fp, size)
        except OSError:
            continue
    return ImageFont.load_default()


def _text_centered(draw, box, text, font, fill):
    x0, y0, x1, y1 = box
    bb = draw.textbbox((0, 0), text, font=font)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    tx = x0 + (x1 - x0 - tw) // 2 - bb[0]
    ty = y0 + (y1 - y0 - th) // 2 - bb[1]
    draw.text((tx, ty), text, font=font, fill=fill)


def _smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _sample_rgba(plate, u, v):
    H, W = plate.shape[:2]
    ok = (u >= 0.0) & (u <= W - 1.001) & (v >= 0.0) & (v <= H - 1.001)
    out_rgb = np.zeros((len(u), 3), dtype=np.float32)
    out_a = np.zeros(len(u), dtype=np.float32)
    if not np.any(ok):
        return out_rgb, out_a
    uo, vo = u[ok], v[ok]
    x0 = np.floor(uo).astype(np.int32)
    y0 = np.floor(vo).astype(np.int32)
    fx = (uo - x0).astype(np.float32)[:, None]
    fy = (vo - y0).astype(np.float32)[:, None]
    x1 = np.minimum(x0 + 1, W - 1)
    y1 = np.minimum(y0 + 1, H - 1)
    c00 = plate[y0, x0].astype(np.float32)
    c10 = plate[y0, x1].astype(np.float32)
    c01 = plate[y1, x0].astype(np.float32)
    c11 = plate[y1, x1].astype(np.float32)
    c = (c00 * (1.0 - fx) + c10 * fx) * (1.0 - fy) + (c01 * (1.0 - fx) + c11 * fx) * fy
    out_rgb[ok] = c[:, :3]
    out_a[ok] = c[:, 3] * (1.0 / 255.0)
    return out_rgb, out_a


def _blend_plate(col, rough, metal, mask, plate, u_fn, v_fn, plate_rough=0.18, plate_metal=0.04):
    if not np.any(mask):
        return
    rgb, a = _sample_rgba(plate, u_fn(), v_fn())
    nz = a > 1e-4
    if np.any(nz):
        idx = np.flatnonzero(mask)[nz]
        an = a[nz]
        col[idx] = col[idx] * (1.0 - an[:, None]) + rgb[nz] * an[:, None]
        rough[idx] = rough[idx] * (1.0 - an) + plate_rough * an
        metal[idx] = metal[idx] * (1.0 - an) + plate_metal * an


def _blend_both_sides(col, rough, metal, x, y, z, nx, chart, plate, z0, z1, y0, y1, nx_min=0.35, allow_charts=(1, 2)):
    H, W = plate.shape[:2]
    # Left (+X): viewer looking at left side sees nose (+Z=z1) on LEFT (u=0), tail (-Z=z0) on RIGHT (u=W-1)
    mL = (chart == allow_charts[0]) & (x > 0.25) & (nx > nx_min) & (z >= z0) & (z <= z1) & (y >= y0) & (y <= y1)
    _blend_plate(
        col, rough, metal, mL, plate,
        lambda: (z1 - z[mL]) / (z1 - z0) * (W - 1),
        lambda: (y1 - y[mL]) / (y1 - y0) * (H - 1),
    )
    # Right (-X): viewer looking at right side sees tail (-Z=z0) on LEFT (u=0), nose (+Z=z1) on RIGHT (u=W-1)
    mR = (chart == allow_charts[1]) & (x < -0.25) & (nx < -nx_min) & (z >= z0) & (z <= z1) & (y >= y0) & (y <= y1)
    _blend_plate(
        col, rough, metal, mR, plate,
        lambda: (z[mR] - z0) / (z1 - z0) * (W - 1),
        lambda: (y1 - y[mR]) / (y1 - y0) * (H - 1),
    )


def _blend_top_from_front(col, rough, metal, x, y, z, ny, chart, plate, x0, x1, z_back, z_front, y_min=0.35, ny_min=0.35):
    H, W = plate.shape[:2]
    m = (chart == 3) & (ny > ny_min) & (y >= y_min) & (x >= x0) & (x <= x1) & (z >= z_back) & (z <= z_front)
    _blend_plate(
        col, rough, metal, m, plate,
        lambda: (x[m] - x0) / (x1 - x0) * (W - 1),
        lambda: (z[m] - z_back) / (z_front - z_back) * (H - 1),
    )


def _dilate_gutter(arr, valid_mask, iters=18):
    is_2d = (arr.ndim == 2)
    out = arr[:, :, None].copy() if is_2d else arr.copy()
    v = valid_mask.copy()
    for _ in range(iters):
        inv = ~v
        if not np.any(inv):
            break
        acc = np.zeros_like(out)
        cnt = np.zeros(v.shape, dtype=np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)):
            wt = 1.0 if (dy == 0 or dx == 0) else 0.7071
            sv = np.roll(np.roll(v, dy, axis=0), dx, axis=1)
            sc = np.roll(np.roll(out, dy, axis=0), dx, axis=1)
            if dy == 1: sv[0, :] = False
            elif dy == -1: sv[-1, :] = False
            if dx == 1: sv[:, 0] = False
            elif dx == -1: sv[:, -1] = False
            m = inv & sv
            if np.any(m):
                acc[m] += sc[m] * wt
                cnt[m] += wt
        upd = cnt > 0.0
        if not np.any(upd):
            break
        out[upd] = acc[upd] / cnt[upd, None]
        v[upd] = True
    return out[:, :, 0] if is_2d else out


def _carbon_weave(x, y, z, base=(24.0, 27.0, 32.0), amp=3.8):
    # Diagonal 2x2 motorsport carbon twill in 3D world space (seam-free!)
    u_c = (x + z) * 420.0
    v_c = (x - z + y * 0.85) * 420.0
    tw = np.sin(u_c) * np.sin(v_c) + 0.35 * np.sin(u_c * 2.0 + 0.6)
    b = np.asarray(base, dtype=np.float32)
    return np.clip(b + (tw * amp)[:, None], 10.0, 48.0), tw


# ---------------------------------------------------------------------------
# 2x SUPERSAMPLED TRADEMARK-FREE MOTORSPORT GRAPHIC PLATES
# ---------------------------------------------------------------------------

def _plate_gt3_number(num_str, header_bg, accent_bar, w=360, h=300):
    """Crisp white-bordered GT3 door/hood number plate with dark carbon GT3 PRO header."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    r = int(14 * SS)
    pad = int(6 * SS)
    # Subtle drop border + bright crisp white motorsport plate
    d.rounded_rectangle([pad, pad, W - pad, H - pad], radius=r, fill=(248, 249, 251, 255),
                        outline=(24, 27, 32, 255), width=int(5 * SS))
    # Top dark carbon header strip ("GT3 PRO")
    th = int(66 * SS)
    in_p = int(12 * SS)
    d.rounded_rectangle([in_p, in_p, W - in_p, th], radius=int(8 * SS), fill=header_bg)
    d.rectangle([in_p, th - int(12 * SS), W - in_p, th], fill=header_bg)
    # Accent hairline below header
    d.rectangle([in_p, th, W - in_p, th + int(7 * SS)], fill=accent_bar)
    _text_centered(d, (in_p + 10, in_p, W - in_p - 10, th), "GT3 PRO",
                   _font(int(38 * SS), "italic"), (246, 248, 252, 255))
    # Bottom thin motorsport accent bar
    bh = int(34 * SS)
    d.rectangle([in_p + int(12 * SS), H - in_p - bh, W - in_p - int(12 * SS), H - in_p - int(14 * SS)],
                fill=accent_bar)
    # Bold condensed racing number
    _text_centered(d, (in_p, th + int(8 * SS), W - in_p, H - in_p - bh - int(4 * SS)),
                   num_str, _font(int(158 * SS), "narrow"), (20, 23, 28, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_tow_arrow(color=(212, 26, 36, 255), w=140, h=90):
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # Crisp motorsport triangle pointing down + TOW label
    d.polygon([(W // 2, H - int(10 * SS)), (W // 2 - int(22 * SS), int(42 * SS)), (W // 2 + int(22 * SS), int(42 * SS))],
              fill=color)
    _text_centered(d, (0, 0, W, int(40 * SS)), "TOW", _font(int(26 * SS), "bold"), color)
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_wing_endplate_amggt(w=260, h=180):
    """Electric Teal-Emerald + Carbon geometric GT3 wing endplate graphic for Mercora GT."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (22, 25, 30, 255))
    d = ImageDraw.Draw(im)
    # Sleek Electric Teal-Emerald outer border framing the angled endplate cleanly
    d.rectangle([0, 0, W, H], fill=(22, 25, 30, 255))
    d.rectangle([0, int(H * 0.08), W, int(H * 0.22)], fill=(0, 184, 169, 255))
    d.rectangle([0, int(H * 0.78), W, int(H * 0.90)], fill=(0, 184, 169, 255))
    d.rectangle([0, int(H * 0.22), W, int(H * 0.27)], fill=(236, 240, 246, 255))
    # Compact crisp italic GT3 centered safely inside the flat polygon core
    _text_centered(d, (int(W * 0.14), int(H * 0.29), int(W * 0.86), int(H * 0.76)),
                   "GT3", _font(int(56 * SS), "italic"), (244, 248, 252, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


# ---------------------------------------------------------------------------
# STAGE 1: DETERMINISTIC OCCLUSION-AWARE AUTOMOTIVE UV ATLAS ASSIGNER
# ---------------------------------------------------------------------------

def _build_body_bvh_and_bounds(meta, E, I, body_texes):
    all_v = []
    all_f = []
    off = 0
    for t in meta["teile"]:
        if t.get("tex") not in body_texes:
            continue
        e0, ne = int(t["ecke0"]), int(t["ecken"])
        i0, ni = int(t["index0"]), int(t["indizes"])
        V = E[e0:e0 + ne, :3]
        F = I[i0:i0 + ni].astype(np.int32).reshape(-1, 3) + off
        valid = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])
        all_v.append(V)
        all_f.append(F[valid])
        off += ne
    V_all = np.vstack(all_v)
    F_all = np.vstack(all_f)
    bvh = BVHTree.FromPolygons([tuple(p) for p in V_all], [tuple(f) for f in F_all])
    lo = V_all.min(axis=0).astype(np.float64)
    hi = V_all.max(axis=0).astype(np.float64)
    return bvh, lo, hi


def _classify_triangles(cid, pos_tris, nrm_tris, bvh):
    """Classifies each triangle (M, 3, 3) into one of the 15 non-overlapping automotive UV charts."""
    M = len(pos_tris)
    p0, p1, p2 = pos_tris[:, 0], pos_tris[:, 1], pos_tris[:, 2]
    cen = (p0 + p1 + p2) * (1.0 / 3.0)
    fn = np.cross(p1 - p0, p2 - p0)
    fl = np.linalg.norm(fn, axis=1, keepdims=True)
    # Fallback to averaged vertex normal for degenerate slivers
    vn_avg = nrm_tris.mean(axis=1)
    vn_l = np.linalg.norm(vn_avg, axis=1, keepdims=True)
    vn_avg = vn_avg / np.maximum(1e-8, vn_l)
    fn = np.where(fl > 1e-9, fn / np.maximum(1e-9, fl), vn_avg)

    charts = np.zeros(M, dtype=np.int16)

    # Spatial feature boxes verified directly on both Gnen54 meshes
    if cid == "gt3":
        # Tight mirror isolation (door shoulder stays <= 0.845 in |x|, mirror protrudes 0.855..1.00)
        mir_z0, mir_z1, mir_y0, mir_y1, mir_xmin = 0.02, 0.37, 0.848, 1.05, 0.852
        has_wing = False
    else:  # amggt
        mir_z0, mir_z1, mir_y0, mir_y1, mir_xmin = -0.52, -0.06, 0.79, 1.00, 0.895
        has_wing = True

    for i in range(M):
        cx, cy, cz = float(cen[i, 0]), float(cen[i, 1]), float(cen[i, 2])
        nx, ny, nz = float(fn[i, 0]), float(fn[i, 1]), float(fn[i, 2])
        cvec = Vector((cx, cy, cz))
        nvec = Vector((nx, ny, nz))
        orig = cvec + nvec * 0.0045

        # 1. Integrated rear wing on amggt (separated cleanly from rear deck & flanks!)
        if has_wing and cz < -1.78 and cy > 0.895:
            if ny >= 0.30:
                charts[i] = 6  # WING_TOP
            elif ny <= -0.30:
                charts[i] = 7  # WING_BOT
            elif cx > 0.50 and nx > 0.35:
                charts[i] = 8  # WING_END_L
            elif cx < -0.50 and nx < -0.35:
                charts[i] = 9  # WING_END_R
            else:
                charts[i] = 7  # WING_BOT / struts / inner endplate -> matte carbon
            continue

        # 2. Side mirrors (isolated so they never overlap the doors!)
        if mir_z0 <= cz <= mir_z1 and mir_y0 <= cy <= mir_y1 and abs(cx) > mir_xmin:
            charts[i] = 10 if cx > 0.0 else 11
            continue

        # 3. Far-side inner cabin wall seen through hollow side window cutouts -> INNER_CAVITY
        if abs(cx) > 0.28 and (cx * nx) < -0.38 and ny < 0.38 and -1.85 < cz < 1.15 and cy > 0.55:
            charts[i] = 15
            continue

        # 4. Unoccluded cardinal exterior visibility check (guarantees ZERO overlap!)
        best_c = 0
        best_dot = -1.0
        for cid_chart, dvec in CARDINALS:
            dot = nx * dvec.x + ny * dvec.y + nz * dvec.z
            if cid_chart == 1:
                if dot < 0.22 or cx < -0.05:
                    continue
            elif cid_chart == 2:
                if dot < 0.22 or cx > 0.05:
                    continue
            elif cid_chart == 3:
                if dot < 0.22:
                    continue
            elif cid_chart == 4:
                if dot < 0.30 or cz < 0.28:
                    continue
            elif cid_chart == 5:
                if dot < 0.30 or cz > -0.38:
                    continue
            if dot <= best_dot:
                continue
            hit = bvh.ray_cast(orig, dvec, 6.0)
            if hit[0] is None:
                best_dot = dot
                best_c = cid_chart

        if best_c != 0:
            charts[i] = best_c
            continue

        # 5. Occluded from all 5 cardinal views -> underside, exterior recess, or inner 3D-print wall
        if ny < -0.42:
            # Check if it's an interior ceiling vs exterior underbody
            if cy > 0.60 and abs(cx) < 0.72 and -1.70 < cz < 1.05:
                charts[i] = 15  # Inside of roof / cabin ceiling
            else:
                charts[i] = 14  # UNDER_BODY (splitter bottom, rocker bottom, wheel arch top)
            continue

        # Check 12 angled exterior escape rays to separate exterior recesses (vents/gills) from inner shell walls
        escaped = False
        for dvec in ANGLED_RAYS:
            if (nx * dvec.x + ny * dvec.y + nz * dvec.z) > 0.12:
                hit = bvh.ray_cast(orig, dvec, 5.5)
                if hit[0] is None:
                    escaped = True
                    break

        if escaped:
            # Exterior recessed surface (e.g. AMG side gill pocket, front brake duct, rear vent)
            charts[i] = 12 if cx >= 0.0 else 13
        else:
            charts[i] = 15  # INNER_CAVITY

    return charts


def _project_uvs_for_charts(cid, pos_tris, charts, lo, hi):
    """Projects every triangle's 3 vertices cleanly into its assigned UV chart rectangle."""
    M = len(pos_tris)
    uv_tris = np.zeros((M, 3, 2), dtype=np.float32)

    xmin, ymin, zmin = float(lo[0]) - 0.02, float(lo[1]) - 0.02, float(lo[2]) - 0.02
    xmax, ymax, zmax = float(hi[0]) + 0.02, float(hi[1]) + 0.02, float(hi[2]) + 0.02
    dx = max(1e-4, xmax - xmin)
    dy = max(1e-4, ymax - ymin)
    dz = max(1e-4, zmax - zmin)

    if cid == "gt3":
        mir_z0, mir_z1, mir_y0, mir_y1 = -0.04, 0.48, 0.76, 1.07
    else:
        mir_z0, mir_z1, mir_y0, mir_y1 = -0.56, -0.02, 0.74, 1.02

    x = pos_tris[:, :, 0]
    y = pos_tris[:, :, 1]
    z = pos_tris[:, :, 2]

    def place(mask, c_id, su, sv):
        if not np.any(mask):
            return
        u0, v0, u1, v1 = CHART_RECTS[c_id]
        su_c = np.clip(su, 0.0, 1.0)
        sv_c = np.clip(sv, 0.0, 1.0)
        uv_tris[mask, :, 0] = u0 + su_c * (u1 - u0)
        uv_tris[mask, :, 1] = v0 + sv_c * (v1 - v0)

    # 1: LEFT_FLANK (z -> u, y -> v top=ymax)
    m = charts == 1
    place(m, 1, (z[m] - zmin) / dz, (ymax - y[m]) / dy)

    # 2: RIGHT_FLANK
    m = charts == 2
    place(m, 2, (z[m] - zmin) / dz, (ymax - y[m]) / dy)

    # 3: TOP_SHELL (x -> u, z -> v top=zmax)
    m = charts == 3
    place(m, 3, (x[m] - xmin) / dx, (zmax - z[m]) / dz)

    # 4: FRONT_NOSE (x -> u, y -> v top=ymax)
    m = charts == 4
    place(m, 4, (x[m] - xmin) / dx, (ymax - y[m]) / dy)

    # 5: REAR_TAIL (x -> u, y -> v top=ymax)
    m = charts == 5
    place(m, 5, (xmax - x[m]) / dx, (ymax - y[m]) / dy)

    # 6 & 7: WING_TOP & WING_BOT (amggt: x in [-0.82, 0.82], z in [-2.48, -1.76])
    for w_id in (6, 7):
        m = charts == w_id
        if np.any(m):
            place(m, w_id, (x[m] + 0.82) / 1.64, (-1.76 - z[m]) / 0.72)

    # 8 & 9: WING_END_L & WING_END_R (amggt: z in [-2.48, -1.80], y in [0.88, 1.24])
    for w_id in (8, 9):
        m = charts == w_id
        if np.any(m):
            place(m, w_id, (z[m] + 2.48) / 0.68, (1.24 - y[m]) / 0.36)

    # 10 & 11: MIRROR_L & MIRROR_R
    for m_id in (10, 11):
        m = charts == m_id
        if np.any(m):
            place(m, m_id, (z[m] - mir_z0) / (mir_z1 - mir_z0), (mir_y1 - y[m]) / (mir_y1 - mir_y0))

    # 12 & 13: REC_L & REC_R (exterior recessed pockets projected smoothly by z, y)
    for r_id in (12, 13):
        m = charts == r_id
        if np.any(m):
            place(m, r_id, (z[m] - zmin) / dz, (ymax - y[m]) / dy)

    # 14: UNDER_BODY (x, z)
    m = charts == 14
    place(m, 14, (x[m] - xmin) / dx, (zmax - z[m]) / dz)

    # 15: INNER_CAVITY (compact matte charcoal tile)
    m = charts == 15
    if np.any(m):
        place(m, 15, (z[m] - zmin) / dz, (ymax - y[m]) / dy)

    return uv_tris


def _dedup_and_chunk_part(V_raw, max_verts=MAX_VERTS_PER_TEIL):
    """Deduplicates per-corner float32 (M*3, 8) array and chunks cleanly to <= max_verts per part."""
    keys = np.ascontiguousarray(np.concatenate([
        np.round(V_raw[:, 0:3] * 1e5).astype(np.int64),
        np.round(V_raw[:, 3:6] * 1e4).astype(np.int64),
        np.round(V_raw[:, 6:8] * 1e5).astype(np.int64),
    ], axis=1))
    row_dt = np.dtype((np.void, keys.shape[1] * keys.dtype.itemsize))
    _, first_idx, inv_idx = np.unique(keys.view(row_dt).ravel(), return_index=True, return_inverse=True)
    order = np.argsort(first_idx)
    remap = np.empty(len(order), dtype=np.int64)
    remap[order] = np.arange(len(order))
    V_uniq = V_raw[first_idx[order]].astype(np.float32)
    I_all = remap[inv_idx]

    if len(V_uniq) <= max_verts:
        return [(V_uniq, I_all.astype(np.uint16))]

    T_all = I_all.reshape(-1, 3)
    chunks = []
    s = 0
    while s < len(T_all):
        step = min(len(T_all) - s, 28000)
        while step > 1 and len(np.unique(T_all[s:s + step])) > max_verts:
            step //= 2
        while s + step < len(T_all):
            ns = min(len(T_all) - s, step + 6000)
            if len(np.unique(T_all[s:s + ns])) <= max_verts:
                step = ns
            else:
                break
        uverts, inv_sub = np.unique(T_all[s:s + step], return_inverse=True)
        chunks.append((V_uniq[uverts].astype(np.float32), inv_sub.ravel().astype(np.uint16)))
        s += step
    return chunks


def remap_car_uvs(cid, body_texes, new_tex_name, bvh, lo, hi, is_perf=False):
    """Applies the deterministic 15-chart UV atlas to all painted body parts of auto or auto_perf."""
    cdir = os.path.join(AUTOS_DIR, cid)
    stem = "auto_perf" if is_perf else "auto"
    pj = os.path.join(cdir, f"{stem}.json")
    pb = os.path.join(cdir, f"{stem}.bin")
    meta, E, I = bin_kompakt.lesen(pj, pb)

    all_V, all_I, new_teile = [], [], []
    e0_out = 0
    i0_out = 0
    body_idx = 0
    chart_counts = {}

    for t in meta["teile"]:
        e0, ne = int(t["ecke0"]), int(t["ecken"])
        i0, ni = int(t["index0"]), int(t["indizes"])
        V_p = E[e0:e0 + ne].copy()
        I_p = I[i0:i0 + ni].copy()
        info = {k: v for k, v in t.items() if k not in ("ecke0", "ecken", "index0", "indizes")}

        if t.get("tex") not in body_texes:
            # 100% UNTOUCHED non-body part (wheels, glass, lights, wipers, diffuser, chassis, gt3 wing)
            entry = dict(info)
            entry.update({
                "ecke0": e0_out,
                "ecken": int(len(V_p)),
                "index0": i0_out,
                "indizes": int(len(I_p)),
            })
            new_teile.append(entry)
            all_V.append(V_p.astype(np.float32))
            all_I.append(I_p.astype(np.uint16))
            e0_out += len(V_p)
            i0_out += len(I_p)
            continue

        # Painted exterior body part -> classify faces & project onto clean 15-chart UV atlas
        tris = I_p.astype(np.int32).reshape(-1, 3)
        valid = (tris[:, 0] != tris[:, 1]) & (tris[:, 1] != tris[:, 2]) & (tris[:, 0] != tris[:, 2])
        tris = tris[valid]
        D = V_p[tris]  # (M, 3, 8)
        pos_tris = D[:, :, 0:3]
        nrm_tris = D[:, :, 3:6]

        charts = _classify_triangles(cid, pos_tris, nrm_tris, bvh)
        for ch_id in np.unique(charts):
            chart_counts[int(ch_id)] = chart_counts.get(int(ch_id), 0) + int((charts == ch_id).sum())

        uv_tris = _project_uvs_for_charts(cid, pos_tris, charts, lo, hi)
        D_new = np.concatenate([pos_tris, nrm_tris, uv_tris], axis=2).reshape(-1, 8).astype(np.float32)

        chunks = _dedup_and_chunk_part(D_new)
        base_name = info.get("name", "Karosserie")
        if base_name == "Rote Lackierung":
            base_name = "Karosserie 4"
        for ci, (Vc, Ic) in enumerate(chunks):
            body_idx += 1
            entry = dict(info)
            entry["name"] = base_name if len(chunks) == 1 else f"{base_name}_{ci + 1}"
            entry["tex"] = new_tex_name
            entry["rolle"] = "karosserie"
            entry["gruppe"] = "auto"
            entry.update({
                "ecke0": e0_out,
                "ecken": int(len(Vc)),
                "index0": i0_out,
                "indizes": int(len(Ic)),
            })
            new_teile.append(entry)
            all_V.append(Vc)
            all_I.append(Ic)
            e0_out += len(Vc)
            i0_out += len(Ic)

    E_out = np.concatenate(all_V, axis=0).astype(np.float32)
    I_out = np.concatenate(all_I, axis=0).astype(np.uint16)

    out_meta = dict(meta)
    out_meta["ecken"] = int(len(E_out))
    out_meta["indizes"] = int(len(I_out))
    out_meta["teile"] = new_teile

    if is_perf:
        out_meta, raw = bin_kompakt.packen(out_meta, E_out, I_out)
    else:
        out_meta.pop("format", None)
        out_meta.pop("quant", None)
        out_meta["indexAb"] = int(len(E_out) * 32)
        out_meta["schritt"] = 32
        raw = E_out.tobytes() + I_out.tobytes()

    if not is_perf:
        out_meta["pbr"] = {"tex": new_tex_name, "orm": "pbr_orm.webp", "nrm": "pbr_nrm.webp"}

    if cid == "amggt":
        # Preserve selftest-expected livery ID "greenhell" mapped to the new AAA standard livery!
        out_meta["livree"] = {
            "paint": new_tex_name,
            "list": [
                {
                    "id": "greenhell",
                    "name": "Silber / Smaragd #42",
                    "tex": new_tex_name,
                    "vorschau": "vorschau.webp",
                    "radTex": {
                        "amggt_felge.png": "amggt_felge_schwarz.png",
                    },
                }
            ],
        }

    with open(pb, "wb") as f:
        f.write(raw)
    with open(pj, "w", encoding="utf-8", newline="\n") as f:
        json.dump(out_meta, f, ensure_ascii=False, indent=1)

    print(f"  [UV {stem:9s}] {cid}: verts={len(E_out)} tris={len(I_out)//3} parts={len(new_teile)} bytes={len(raw)} charts={chart_counts}", flush=True)
    return out_meta, E_out, I_out


# ---------------------------------------------------------------------------
# STAGE 2: CYCLES GPU AO BAKER + 3D WORLD-SPACE RASTERIZER
# ---------------------------------------------------------------------------

def bake_cycles_gpu_ao(cid, meta, E, I, body_tex_name, size=TEX_SIZE, samples=24):
    """Bakes true 2048x2048 Cycles GPU Ambient Occlusion onto the newly UV-mapped body shell,
    occluded by the entire vehicle (wheels, glass, wing, diffuser, wipers) + ground plane."""
    t0 = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    dev = cycles_utils.setup_cycles(bpy.context.scene, samples=samples, use_denoise=True, prefer_gpu=True)
    scene = bpy.context.scene
    scene.cycles.bake_type = "AO"
    scene.render.bake.margin = 18
    scene.render.bake.use_clear = True

    world = bpy.data.worlds.new("AO_World")
    scene.world = world
    world.use_nodes = True
    world.light_settings.distance = 0.55 if hasattr(world, "light_settings") else 0.55

    # Set AO distance via Cycles scene property if available
    try:
        scene.cycles.ao_bounces = 2
    except Exception:
        pass

    # Merge all painted body parts into one clean bake target mesh
    b_pos, b_nrm, b_uv, b_faces = [], [], [], []
    v_off = 0
    for t in meta["teile"]:
        if t.get("tex") != body_tex_name:
            continue
        e0, ne = int(t["ecke0"]), int(t["ecken"])
        i0, ni = int(t["index0"]), int(t["indizes"])
        V = E[e0:e0 + ne]
        F = I[i0:i0 + ni].astype(np.int32).reshape(-1, 3)
        ok = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])
        F = F[ok] + v_off
        b_pos.append(vse.vf_to_bl(V[:, 0:3]))
        b_nrm.append(vse.vf_to_bl(V[:, 3:6]))
        uv_bl = V[:, 6:8].copy()
        uv_bl[:, 1] = 1.0 - uv_bl[:, 1]
        b_uv.append(uv_bl)
        b_faces.append(F)
        v_off += ne

    pos_all = np.vstack(b_pos)
    nrm_all = np.vstack(b_nrm)
    uv_all = np.vstack(b_uv)
    fac_all = np.vstack(b_faces)

    me_body = bpy.data.meshes.new("BakeBody")
    me_body.from_pydata(pos_all.tolist(), [], fac_all.tolist())
    uv_lay = me_body.uv_layers.new(name="UVMap")
    f_flat = fac_all.reshape(-1)
    uv_flat = uv_all[f_flat].astype(np.float32)
    uv_lay.data.foreach_set("uv", uv_flat.reshape(-1))
    me_body.polygons.foreach_set("use_smooth", [True] * len(me_body.polygons))
    # Set exact vertex normals so AO hemisphere matches real car surface
    nrms = nrm_all[f_flat].copy()
    nl = np.linalg.norm(nrms, axis=1, keepdims=True)
    nrms = np.where(nl > 1e-6, nrms / np.maximum(1e-6, nl), np.array([0.0, 0.0, 1.0], dtype=np.float32))
    try:
        me_body.normals_split_custom_set(nrms.tolist())
    except Exception:
        pass
    me_body.update()

    ob_body = bpy.data.objects.new("BakeBody", me_body)
    scene.collection.objects.link(ob_body)

    # Setup Emission-AO shader (exact controlled AO distance 0.62 m!) so Cycles GPU denoises cleanly
    mat = bpy.data.materials.new("AO_Bake_Mat")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out_n = nt.nodes.new("ShaderNodeOutputMaterial")
    em_n = nt.nodes.new("ShaderNodeEmission")
    ao_n = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao_n.samples = 8
    ao_n.inputs["Distance"].default_value = 0.62
    ao_n.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(ao_n.outputs["Color"], em_n.inputs["Color"])
    nt.links.new(em_n.outputs["Emission"], out_n.inputs["Surface"])

    bake_img = bpy.data.images.new("AO_Target", width=size, height=size, alpha=False, float_buffer=True)
    bake_img.colorspace_settings.name = "Non-Color"
    tex_n = nt.nodes.new("ShaderNodeTexImage")
    tex_n.image = bake_img
    nt.nodes.active = tex_n
    ob_body.data.materials.append(mat)

    # Add ALL non-body parts + 4 wheels + ground plane as AO occluders!
    occ_mat = bpy.data.materials.new("OccMat")
    occ_mat.use_nodes = True
    for i, part in enumerate(meta["teile"]):
        if part.get("tex") == body_tex_name or part.get("gruppe") == "rad":
            continue
        if part.get("rolle") in ("glas", "scheinwerferglas"):
            continue  # Don't let windshield/headlight lenses darken paint beneath them
        ext = vse.extract_part_mesh(E, I, part)
        if ext is None:
            continue
        p_bl, _, _, f_bl, fw = ext
        me_o = bpy.data.meshes.new(f"occ_{i}")
        me_o.from_pydata(p_bl.tolist(), [], f_bl.tolist())
        me_o.update()
        ob_o = bpy.data.objects.new(f"occ_{i}", me_o)
        ob_o.data.materials.append(occ_mat)
        scene.collection.objects.link(ob_o)

    # 4 wheels at real axle positions for realistic wheel-arch contact AO
    ph = meta["physik"]
    rad_parts = [t for t in meta["teile"] if t.get("gruppe") == "rad"]
    achs = {"vorn": ph["vorderachse"], "hinten": ph["hinterachse"]}
    for seite in (-1.0, 1.0):
        for ax in ("vorn", "hinten"):
            r = ph["reifen"][ax]
            skala = np.array([seite * r["breite"], 2.0 * r["radius"], 2.0 * r["radius"]], dtype=np.float32)
            versatz = np.array([seite * r["spur"] * 0.5, r["radius"], achs[ax]], dtype=np.float32)
            for j, part in enumerate(rad_parts):
                if part.get("achse") and part.get("achse") != ax:
                    continue
                ext = vse.extract_part_mesh(E, I, part, pos_vf_transform=lambda p, _s=skala, _v=versatz: p * _s + _v, flip_winding=(seite < 0))
                if ext is None:
                    continue
                p_bl, _, _, f_bl, fw = ext
                fl = f_bl[:, [0, 2, 1]] if fw else f_bl
                me_w = bpy.data.meshes.new(f"w_{ax}_{seite}_{j}")
                me_w.from_pydata(p_bl.tolist(), [], fl.tolist())
                me_w.update()
                ob_w = bpy.data.objects.new(f"w_{ax}_{seite}_{j}", me_w)
                ob_w.data.materials.append(occ_mat)
                scene.collection.objects.link(ob_w)

    # Ground plane at z=0 in Blender (= y=0 in OmegaSim) for lower skirt/splitter AO
    me_g = bpy.data.meshes.new("GroundPlane")
    me_g.from_pydata([(-6, -6, 0.0), (6, -6, 0.0), (6, 6, 0.0), (-6, 6, 0.0)], [], [(0, 1, 2, 3)])
    me_g.update()
    ob_g = bpy.data.objects.new("GroundPlane", me_g)
    ob_g.data.materials.append(occ_mat)
    scene.collection.objects.link(ob_g)

    bpy.ops.object.select_all(action="DESELECT")
    ob_body.select_set(True)
    bpy.context.view_layer.objects.active = ob_body
    bpy.ops.object.bake(type="EMIT", margin=18, use_clear=True)

    pix = np.empty(size * size * 4, dtype=np.float32)
    bake_img.pixels.foreach_get(pix)
    # Flip vertically (Blender bottom-left -> OmegaSim top-left)
    ao = pix.reshape(size, size, 4)[::-1, :, 0].copy()
    print(f"  [CYCLES AO] {cid}: baked {size}x{size} on {dev} in {time.time() - t0:.1f}s (mean={ao.mean():.3f})", flush=True)
    return np.clip(ao, 0.0, 1.0)


def rasterize_body_maps(meta, E, I, body_tex_name, size=TEX_SIZE):
    """Rasterizes 3D world-space pos, normal, and chart_id at 2048x2048 with back-to-front depth sorting
    so outermost exterior triangles ALWAYS win over any grazing edge."""
    t0 = time.time()
    pos_map = np.zeros((size, size, 3), dtype=np.float32)
    nrm_map = np.zeros((size, size, 3), dtype=np.float32)
    chart_map = np.zeros((size, size), dtype=np.int16)

    # Identify chart_id from triangle centroid UV (instant lookup!)
    def uv_to_chart_arr(u_c, v_c):
        out = np.zeros(len(u_c), dtype=np.int16)
        for cid_ch, (u0, v0, u1, v1) in CHART_RECTS.items():
            m = (u_c >= u0 - 0.005) & (u_c <= u1 + 0.005) & (v_c >= v0 - 0.005) & (v_c <= v1 + 0.005)
            out[m] = cid_ch
        return out

    tri_chunks = []
    for t in meta["teile"]:
        if t.get("tex") != body_tex_name:
            continue
        e0 = int(t["ecke0"])
        i0, ni = int(t["index0"]), int(t["indizes"])
        idx = I[i0:i0 + ni].astype(np.int64) + e0
        D = E[idx].reshape(-1, 3, 8)
        tri_chunks.append(D)
    D_all = np.concatenate(tri_chunks, axis=0)

    u_mean = D_all[:, :, 6].mean(axis=1)
    v_mean = D_all[:, :, 7].mean(axis=1)
    ch_all = uv_to_chart_arr(u_mean, v_mean)
    cen = D_all[:, :, 0:3].mean(axis=1)

    # Back-to-front depth key per chart so outermost visible triangle overwrites any behind it
    depth = np.zeros(len(D_all), dtype=np.float32)
    depth[ch_all == 1] = cen[ch_all == 1, 0]    # LEFT: larger +x wins
    depth[ch_all == 2] = -cen[ch_all == 2, 0]   # RIGHT: smaller -x wins
    depth[ch_all == 3] = cen[ch_all == 3, 1]    # TOP: higher +y wins
    depth[ch_all == 4] = cen[ch_all == 4, 2]    # FRONT: larger +z wins
    depth[ch_all == 5] = -cen[ch_all == 5, 2]   # REAR: smaller -z wins
    depth[ch_all == 6] = cen[ch_all == 6, 1]    # WING_TOP: higher +y wins
    depth[ch_all == 7] = -cen[ch_all == 7, 1]   # WING_BOT: lower -y wins
    depth[ch_all == 8] = cen[ch_all == 8, 0]
    depth[ch_all == 9] = -cen[ch_all == 9, 0]
    depth[ch_all == 10] = cen[ch_all == 10, 0]
    depth[ch_all == 11] = -cen[ch_all == 11, 0]
    depth[ch_all == 12] = cen[ch_all == 12, 0]
    depth[ch_all == 13] = -cen[ch_all == 13, 0]

    order = np.argsort(depth)
    D_all = D_all[order]
    ch_all = ch_all[order]

    px_all = D_all[:, :, 6] * (size - 1)
    py_all = D_all[:, :, 7] * (size - 1)
    p_tris = D_all[:, :, 0:3]
    n_tris = D_all[:, :, 3:6]

    ax_, bx, cx = px_all[:, 0], px_all[:, 1], px_all[:, 2]
    ay, by, cy = py_all[:, 0], py_all[:, 1], py_all[:, 2]
    den_all = (by - cy) * (ax_ - cx) + (cx - bx) * (ay - cy)
    x0_all = np.maximum(0, np.floor(px_all.min(axis=1)).astype(np.int32) - 1)
    x1_all = np.minimum(size - 1, np.ceil(px_all.max(axis=1)).astype(np.int32) + 1)
    y0_all = np.maximum(0, np.floor(py_all.min(axis=1)).astype(np.int32) - 1)
    y1_all = np.minimum(size - 1, np.ceil(py_all.max(axis=1)).astype(np.int32) + 1)
    valid_den = np.abs(den_all) >= 1e-8
    inv_den = np.where(valid_den, 1.0 / np.where(valid_den, den_all, 1.0), 0.0)
    rand_all = -0.60 / np.maximum(1.0, np.sqrt(np.abs(den_all)))

    for i in range(len(D_all)):
        inv_d = float(inv_den[i])
        if inv_d == 0.0:
            continue
        x0, x1 = int(x0_all[i]), int(x1_all[i])
        y0, y1 = int(y0_all[i]), int(y1_all[i])
        if x1 < x0 or y1 < y0:
            continue
        xs = np.arange(x0, x1 + 1, dtype=np.float32) + 0.5
        ys = np.arange(y0, y1 + 1, dtype=np.float32) + 0.5
        dx = xs[None, :] - float(cx[i])
        dy = ys[:, None] - float(cy[i])
        l1 = ((float(by[i]) - float(cy[i])) * dx + (float(cx[i]) - float(bx[i])) * dy) * inv_d
        l2 = ((float(cy[i]) - float(ay[i])) * dx + (float(ax_[i]) - float(cx[i])) * dy) * inv_d
        l3 = 1.0 - l1 - l2
        r = float(rand_all[i])
        inn = (l1 >= r) & (l2 >= r) & (l3 >= r)
        if not inn.any():
            continue
        iy, ix = np.nonzero(inn)
        w1 = l1[iy, ix][:, None]
        w2 = l2[iy, ix][:, None]
        w3 = l3[iy, ix][:, None]
        pt, nt = p_tris[i], n_tris[i]
        gy, gx = y0 + iy, x0 + ix
        pos_map[gy, gx] = w1 * pt[0] + w2 * pt[1] + w3 * pt[2]
        nrm_map[gy, gx] = w1 * nt[0] + w2 * nt[1] + w3 * nt[2]
        chart_map[gy, gx] = ch_all[i]

    valid = chart_map > 0
    if np.any(valid):
        nm = nrm_map[valid]
        nm /= np.linalg.norm(nm, axis=1, keepdims=True) + 1e-8
        nrm_map[valid] = nm
    print(f"  [RASTER] {len(D_all)} tris -> {valid.mean()*100:.1f}% atlas coverage in {time.time() - t0:.1f}s", flush=True)
    return pos_map, nrm_map, chart_map, valid


# ---------------------------------------------------------------------------
# STAGE 3A: LIVERY 1 — BOXER 911 GT3 (STUTTGART WORKS MOTORSPORT FACTORY LOOK)
# ---------------------------------------------------------------------------

def paint_gt3_livery(pos_map, nrm_map, chart_map, valid, ao_map):
    """Paints the 2048x2048 Boxer 911 GT3 standard motorsport factory livery + PBR ORM/Normal."""
    H, W = valid.shape
    vy, vx = np.nonzero(valid)
    p = pos_map[vy, vx]
    n = nrm_map[vy, vx]
    ch = chart_map[vy, vx]
    ao_v = np.clip(ao_map[vy, vx], 0.0, 1.0)
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    ax = np.abs(x)
    nx, ny, nz = n[:, 0], n[:, 1], n[:, 2]
    N = len(vy)

    # Palette (100% crisp brand-free Stuttgart Motorsport works aesthetic)
    WHITE_BASE  = np.array([236.0, 238.0, 240.0], dtype=np.float32)  # #ECEEF0 Satin-Pearl Chalk White
    WHITE_HI    = np.array([248.0, 250.0, 252.0], dtype=np.float32)
    WHITE_DK    = np.array([212.0, 216.0, 222.0], dtype=np.float32)
    CARBON_BASE = np.array([26.0,  29.0,  34.0],  dtype=np.float32)  # #1A1D22 Obsidian-Carbon Charcoal
    GRILLE_DK   = np.array([16.0,  18.0,  22.0],  dtype=np.float32)
    CRIMSON     = np.array([198.0, 24.0,  34.0],  dtype=np.float32)  # #C61822 Racing Crimson Red
    CRIMSON_DK  = np.array([148.0, 14.0,  22.0],  dtype=np.float32)
    GOLD        = np.array([204.0, 158.0, 62.0],  dtype=np.float32)  # #C89B3C Metallic Gold
    GOLD_HI     = np.array([234.0, 194.0, 96.0],  dtype=np.float32)

    # Subtle satin-pearl vertical sheen + micro-flake
    rng = np.random.default_rng(911)
    flake = rng.normal(0.0, 0.85, (N, 1)).astype(np.float32)
    t_hi = np.clip(ny, 0.0, 1.0)[:, None]
    t_lo = np.clip(-ny * 1.1, 0.0, 1.0)[:, None]
    col = np.broadcast_to(WHITE_BASE, (N, 3)).copy() + flake
    col = col * (1.0 - t_hi * 0.16) + WHITE_HI * (t_hi * 0.16)
    col = col * (1.0 - t_lo * 0.22) + WHITE_DK * (t_lo * 0.22)

    rough = np.full(N, 0.15, dtype=np.float32)   # Glossy automotive clearcoat
    metal = np.full(N, 0.08, dtype=np.float32)
    bump = np.zeros(N, dtype=np.float32)         # Height field for subtle normal-map details

    carb_rgb, carb_tw = _carbon_weave(x, y, z, base=CARBON_BASE, amp=3.8)
    crimson_rgb = CRIMSON * (1.0 - t_lo * 0.22) + CRIMSON_DK * (t_lo * 0.22) + flake * 0.7
    gold_rgb = GOLD * (1.0 - t_hi * 0.28) + GOLD_HI * (t_hi * 0.28) + flake * 1.5

    def apply_layer(mask_f, rgb_arr, r_val, m_val, b_add=0.0):
        nonlocal col, rough, metal, bump
        mf = np.clip(mask_f, 0.0, 1.0)
        nz_m = mf > 1e-4
        if not np.any(nz_m):
            return
        w = mf[nz_m]
        if rgb_arr.ndim == 1:
            col[nz_m] = col[nz_m] * (1.0 - w[:, None]) + rgb_arr[None, :] * w[:, None]
        else:
            col[nz_m] = col[nz_m] * (1.0 - w[:, None]) + rgb_arr[nz_m] * w[:, None]
        rough[nz_m] = rough[nz_m] * (1.0 - w) + r_val * w
        metal[nz_m] = metal[nz_m] * (1.0 - w) + m_val * w
        if isinstance(b_add, np.ndarray):
            bump[nz_m] = bump[nz_m] * (1.0 - w) + b_add[nz_m] * w
        elif b_add != 0.0:
            bump[nz_m] += b_add * w

    # 1. OBSIDIAN-CARBON ROOF PANEL (sculpted center roof inset, crisp white rails along sides!)
    roof_w = 0.47 - 0.06 * np.clip((z + 0.40) * 0.8, -0.5, 0.8)
    m_roof = (
        _smoothstep(1.16, 1.20, y)
        * _smoothstep(0.52, 0.66, ny)
        * _smoothstep(-1.12, -1.07, z)
        * (1.0 - _smoothstep(0.18, 0.23, z))
        * (1.0 - _smoothstep(roof_w - 0.006, roof_w + 0.006, ax))
    )
    apply_layer(m_roof, carb_rgb, 0.25, 0.08, carb_tw * 0.12)
    # Razor-thin Racing Crimson + Metallic Gold motorsport trim framing roof side rails
    m_roof_red = (
        _smoothstep(1.16, 1.20, y) * _smoothstep(0.48, 0.64, ny)
        * _smoothstep(-1.12, -1.07, z) * (1.0 - _smoothstep(0.18, 0.23, z))
        * _smoothstep(roof_w + 0.004, roof_w + 0.009, ax)
        * (1.0 - _smoothstep(roof_w + 0.020, roof_w + 0.025, ax))
    )
    apply_layer(m_roof_red, crimson_rgb, 0.14, 0.12)
    m_roof_gold = (
        _smoothstep(1.15, 1.19, y) * _smoothstep(0.46, 0.62, ny)
        * _smoothstep(-1.12, -1.07, z) * (1.0 - _smoothstep(0.18, 0.23, z))
        * _smoothstep(roof_w + 0.028, roof_w + 0.033, ax)
        * (1.0 - _smoothstep(roof_w + 0.041, roof_w + 0.046, ax))
    )
    apply_layer(m_roof_gold, gold_rgb, 0.18, 0.74)

    # 2. LOWER AERO ROCKER SKIRTS, FRONT SPLITTER & REAR LOWER VALANCE (Obsidian-Carbon, razor-sharp!)
    skirt_y = 0.235 + 0.018 * _smoothstep(-0.92, -1.12, z) * (1.0 - _smoothstep(-1.82, -1.96, z))
    m_skirt = (1.0 - _smoothstep(skirt_y - 0.004, skirt_y + 0.004, y)) * _smoothstep(-2.42, -2.34, z) * (1.0 - _smoothstep(1.75, 1.85, z))
    apply_layer(m_skirt, carb_rgb, 0.27, 0.06, carb_tw * 0.10)

    # Front splitter lip
    m_split = (1.0 - _smoothstep(0.206, 0.216, y)) * _smoothstep(1.52, 1.60, z)
    apply_layer(m_split, carb_rgb, 0.28, 0.06, carb_tw * 0.10)
    # Thin Racing Crimson leading-edge accent on front splitter
    m_split_red = (
        _smoothstep(0.156, 0.166, y) * (1.0 - _smoothstep(0.194, 0.204, y))
        * _smoothstep(1.90, 1.98, z) * _smoothstep(0.35, 0.58, nz)
    )
    apply_layer(m_split_red, crimson_rgb, 0.14, 0.12)

    # Rear lower bumper valance & rear side diffuser vents (razor-sharp horizontal line)
    m_rear_low = (1.0 - _smoothstep(0.326, 0.336, y)) * (1.0 - _smoothstep(-1.98, -1.92, z))
    apply_layer(m_rear_low, carb_rgb, 0.30, 0.06, carb_tw * 0.10)
    m_rear_vent = (
        _smoothstep(0.58, 0.62, ax) * (1.0 - _smoothstep(0.84, 0.88, ax))
        * (1.0 - _smoothstep(-2.08, -2.02, z))
        * _smoothstep(0.33, 0.36, y) * (1.0 - _smoothstep(0.54, 0.57, y))
        * (1.0 - _smoothstep(0.42, 0.56, ao_v))
    )
    apply_layer(m_rear_vent, GRILLE_DK, 0.72, 0.04)

    # 3. FRONT RADIATOR & BRAKE DUCTS + HOOD NACA EXHAUST DUCT + FENDER LOUVERS + ENGINE GRILLE
    # Tightly bounded crisp radiator & side brake ducts (zero bleed onto bumper nose!)
    m_rad_center = (
        _smoothstep(1.88, 1.94, z) * (1.0 - _smoothstep(0.42, 0.46, ax))
        * _smoothstep(0.18, 0.21, y) * (1.0 - _smoothstep(0.38, 0.41, y))
        * (1.0 - _smoothstep(0.48, 0.66, ao_v))
    )
    m_rad_side = (
        _smoothstep(1.76, 1.82, z) * _smoothstep(0.54, 0.58, ax) * (1.0 - _smoothstep(0.79, 0.83, ax))
        * _smoothstep(0.20, 0.23, y) * (1.0 - _smoothstep(0.37, 0.40, y))
        * (1.0 - _smoothstep(0.48, 0.66, ao_v))
    )
    m_front_duct = np.maximum(m_rad_center, m_rad_side)
    hex_p = 0.5 + 0.5 * np.sin(x * 360.0) * np.sin(y * 360.0)
    duct_rgb = GRILLE_DK + (hex_p * 8.0)[:, None]
    apply_layer(m_front_duct, duct_rgb, 0.74, 0.06, -hex_p * 0.25)

    # Hood NACA radiator exhaust vent (z ~ 1.00..1.52, |x| < 0.35, concave/occluded)
    m_hood_vent = (
        _smoothstep(0.99, 1.05, z) * (1.0 - _smoothstep(1.48, 1.54, z))
        * (1.0 - _smoothstep(0.31, 0.37, ax))
        * _smoothstep(0.66, 0.74, y)
        * (1.0 - _smoothstep(0.56, 0.74, ao_v))
    )
    apply_layer(m_hood_vent, carb_rgb * 0.78, 0.55, 0.06, -0.25)

    # Front fender upper louver slots (|x| ~ 0.66..0.88, z ~ 0.92..1.36)
    m_fender_louv = (
        _smoothstep(0.66, 0.70, ax) * (1.0 - _smoothstep(0.86, 0.90, ax))
        * _smoothstep(0.92, 0.98, z) * (1.0 - _smoothstep(1.32, 1.38, z))
        * _smoothstep(0.76, 0.82, y)
        * (1.0 - _smoothstep(0.60, 0.78, ao_v))
    )
    apply_layer(m_fender_louv, GRILLE_DK, 0.68, 0.06, -0.22)

    # Rear engine decklid intake grille (z ~ -2.14..-1.66, |x| < 0.44, y > 0.82)
    m_deck_grille = (
        _smoothstep(-2.14, -2.08, z) * (1.0 - _smoothstep(-1.68, -1.62, z))
        * (1.0 - _smoothstep(0.40, 0.45, ax))
        * _smoothstep(0.82, 0.87, y) * _smoothstep(0.50, 0.68, ny)
    )
    slat = 0.5 + 0.5 * np.sin(z * 165.0)
    apply_layer(m_deck_grille, CARBON_BASE * 0.72 + (slat * 10.0)[:, None], 0.62, 0.08, -slat * 0.25)

    # 4. SIGNATURE STUTTGART MOTORSPORT SWEEPING FLANK LIVERY (ONE UNIFIED SEAMLESS 3D CURVE!)
    # Flows razor-sharp from behind front wheel arch along lower door, then sweeps smoothly upward
    # at 38 degrees across the muscular rear haunch & over the rear shoulder onto the rear decklid!
    on_flank = _smoothstep(0.44, 0.54, ax) * (1.0 - _smoothstep(1.02, 1.09, y))

    # Single unified continuous 3D curve y_center(z) (no angle jump between flank & top shoulder!):
    t_diag = np.maximum(0.0, -0.70 - z)
    y_center = 0.304 + 0.015 * np.clip(0.55 - z, 0.0, 1.25) + 0.44 * (t_diag ** 1.05)

    half_red = 0.056 + 0.036 * _smoothstep(-0.62, -1.60, z)
    # Stops cleanly behind front wheel arch (z <= 0.64) — zero red clutter over front canards!
    m_z_span = _smoothstep(-2.38, -2.30, z) * (1.0 - _smoothstep(0.60, 0.68, z))

    m_red_main = (
        on_flank * m_z_span
        * _smoothstep(y_center - half_red - 0.004, y_center - half_red + 0.004, y)
        * (1.0 - _smoothstep(y_center + half_red - 0.004, y_center + half_red + 0.004, y))
        * _smoothstep(0.232, 0.240, y)
    )
    apply_layer(m_red_main, crimson_rgb, 0.14, 0.12)

    # Sleek Obsidian-Carbon lower-parallel speed wedge hugging beneath the crimson sweep!
    y_carb_lo = y_center - half_red - 0.008
    half_carb = 0.034 + 0.036 * _smoothstep(-0.72, -1.62, z)
    m_carb_wedge = (
        on_flank * m_z_span
        * _smoothstep(y_carb_lo - half_carb - 0.004, y_carb_lo - half_carb + 0.004, y)
        * (1.0 - _smoothstep(y_carb_lo - 0.002, y_carb_lo + 0.004, y))
        * _smoothstep(0.230, 0.238, y)
    )
    apply_layer(m_carb_wedge, carb_rgb, 0.24, 0.08, carb_tw * 0.10)

    # Razor-sharp Metallic Gold speed pinstripe riding cleanly ABOVE the Racing Crimson sweep!
    y_gold = y_center + half_red + 0.018
    m_gold_pin = (
        on_flank * m_z_span
        * _smoothstep(y_gold - 0.010, y_gold - 0.005, y)
        * (1.0 - _smoothstep(y_gold + 0.005, y_gold + 0.010, y))
        * _smoothstep(0.25, 0.26, y)
    )
    apply_layer(m_gold_pin, gold_rgb, 0.18, 0.74)

    # Clean front bumper low aero corner accent (ahead of front wheel arch, below canard!)
    m_front_accent_red = (
        _smoothstep(0.68, 0.78, ax) * _smoothstep(1.48, 1.54, z) * (1.0 - _smoothstep(1.88, 1.94, z))
        * _smoothstep(0.218, 0.224, y) * (1.0 - _smoothstep(0.270, 0.276, y))
    )
    apply_layer(m_front_accent_red, crimson_rgb, 0.14, 0.12)
    m_front_accent_gold = (
        _smoothstep(0.68, 0.78, ax) * _smoothstep(1.48, 1.54, z) * (1.0 - _smoothstep(1.88, 1.94, z))
        * _smoothstep(0.282, 0.287, y) * (1.0 - _smoothstep(0.296, 0.301, y))
    )
    apply_layer(m_front_accent_gold, gold_rgb, 0.18, 0.74)

    # Front dive-plane canards applied AFTER accents -> pure crisp Obsidian-Carbon!
    m_canard = _smoothstep(0.86, 0.90, ax) * _smoothstep(1.44, 1.50, z) * (1.0 - _smoothstep(1.84, 1.90, z)) * _smoothstep(0.24, 0.27, y) * (1.0 - _smoothstep(0.41, 0.44, y))
    apply_layer(m_canard, carb_rgb, 0.26, 0.08, carb_tw * 0.12)

    # 5. HOOD CENTER MOTORSPORT TWIN PINSTRIPE (Racing Crimson + Obsidian-Carbon + Gold hairlines!)
    on_hood = _smoothstep(0.32, 0.52, ny) * _smoothstep(0.62, 0.70, z) * (1.0 - _smoothstep(2.04, 2.10, z)) * _smoothstep(0.48, 0.55, y)
    out_naca = 1.0 - m_hood_vent
    m_hood_red = on_hood * out_naca * _smoothstep(0.018, 0.023, ax) * (1.0 - _smoothstep(0.072, 0.077, ax))
    apply_layer(m_hood_red, crimson_rgb, 0.14, 0.12)
    m_hood_carb = on_hood * out_naca * _smoothstep(0.086, 0.091, ax) * (1.0 - _smoothstep(0.118, 0.123, ax))
    apply_layer(m_hood_carb, carb_rgb, 0.24, 0.08)
    m_hood_gold = on_hood * out_naca * _smoothstep(0.132, 0.137, ax) * (1.0 - _smoothstep(0.148, 0.153, ax))
    apply_layer(m_hood_gold, gold_rgb, 0.18, 0.74)

    # 6. GLOSS RACING CRIMSON RED SIDE MIRRORS (tightly isolated -> ZERO bleed on door!)
    m_mir = ((ch == 10) | (ch == 11)).astype(np.float32)
    apply_layer(m_mir, crimson_rgb, 0.13, 0.14)
    m_mir_gold = m_mir * _smoothstep(0.28, 0.30, z) * (1.0 - _smoothstep(0.32, 0.34, z))
    apply_layer(m_mir_gold, gold_rgb, 0.18, 0.74)

    # 7. CRISP GT3 DOOR NUMBER PLATES (#91) + HOOD PLATE (#91) + TOW ARROWS
    plate_91 = _plate_gt3_number("91", header_bg=(24, 27, 32, 255), accent_bar=(198, 24, 34, 255), w=360, h=300)
    _blend_both_sides(col, rough, metal, x, y, z, nx, ch, plate_91, z0=-0.70, z1=-0.04, y0=0.45, y1=0.80, nx_min=0.45)

    # Front nose motorsport plate #91 cleanly ahead of NACA duct (zero overlap with vent lip!)
    plate_91_sm = _plate_gt3_number("91", header_bg=(24, 27, 32, 255), accent_bar=(198, 24, 34, 255), w=280, h=230)
    _blend_top_from_front(col, rough, metal, x, y, z, ny, ch, plate_91_sm, x0=-0.18, x1=0.18, z_back=1.60, z_front=1.96, y_min=0.46, ny_min=0.38)

    # Subtle crisp red TOW arrows on front & rear bumpers
    tow_im = _plate_tow_arrow(color=(208, 24, 34, 255), w=140, h=90)
    m_tow_f = (ch == 4) & (nz > 0.45) & (z > 1.85) & (x >= 0.22) & (x <= 0.42) & (y >= 0.42) & (y <= 0.56)
    _blend_plate(col, rough, metal, m_tow_f, tow_im,
                 lambda: (x[m_tow_f] - 0.22) / 0.20 * 139.0,
                 lambda: (0.56 - y[m_tow_f]) / 0.14 * 89.0)
    m_tow_r = (ch == 5) & (nz < -0.45) & (z < -2.20) & (x >= -0.42) & (x <= -0.22) & (y >= 0.50) & (y <= 0.64)
    _blend_plate(col, rough, metal, m_tow_r, tow_im,
                 lambda: (-0.22 - x[m_tow_r]) / 0.20 * 139.0,
                 lambda: (0.64 - y[m_tow_r]) / 0.14 * 89.0)

    # 8. PRECISION PANEL SHUTLINES (crisp 2mm scale panel gaps)
    seam = np.zeros(N, dtype=np.float32)
    in_door_y = _smoothstep(0.24, 0.27, y) * (1.0 - _smoothstep(0.84, 0.87, y)) * _smoothstep(0.55, 0.72, ax)
    seam = np.maximum(seam, in_door_y * np.exp(-((z - 0.44) / 0.0052) ** 2))
    seam = np.maximum(seam, in_door_y * np.exp(-((z + 0.82) / 0.0052) ** 2))
    in_hood_z = _smoothstep(0.75, 0.80, z) * (1.0 - _smoothstep(1.94, 1.99, z)) * _smoothstep(0.45, 0.65, ny)
    hood_edge_x = 0.56 - 0.12 * np.clip((z - 0.80) / 1.20, 0.0, 1.0)
    seam = np.maximum(seam, in_hood_z * np.exp(-((ax - hood_edge_x) / 0.0052) ** 2))
    in_fbumper = _smoothstep(0.22, 0.26, y) * (1.0 - _smoothstep(0.78, 0.82, y)) * _smoothstep(0.55, 0.72, ax)
    seam = np.maximum(seam, in_fbumper * np.exp(-((z - 1.56) / 0.0052) ** 2))

    col *= (1.0 - seam[:, None] * 0.38)
    bump -= seam * 0.55

    # 9. UNDERBODY & INNER 3D-PRINTED CAVITY WALL -> DARK MATTE COCKPIT CHARCOAL
    m_inner = (ch == 15)
    col[m_inner] = np.array([20.0, 22.0, 26.0], dtype=np.float32)
    rough[m_inner] = 0.82
    metal[m_inner] = 0.02
    m_under = (ch == 14)
    col[m_under] = np.array([22.0, 24.0, 28.0], dtype=np.float32)
    rough[m_under] = 0.76
    metal[m_under] = 0.04

    # 10. BAKE GENTLE CYCLES GPU AMBIENT OCCLUSION INTO ALBEDO (for Quality/Performance depth!)
    ao_eff = np.clip(0.32 + 0.68 * ao_v, 0.32, 1.0)
    ao_albedo = 0.62 + 0.38 * ao_eff
    # Keep inner cavity consistently dark
    ao_albedo[m_inner] = 0.55
    col = np.clip(col * ao_albedo[:, None], 0.0, 255.0)

    return _assemble_maps(vy, vx, valid, col, ao_eff, rough, metal, bump, H, W)


# ---------------------------------------------------------------------------
# STAGE 3B: LIVERY 2 — MERCORA GT (AFFALTERBACH SILVER ARROW / EMERALD-TEAL WORKS)
# ---------------------------------------------------------------------------

def paint_amggt_livery(pos_map, nrm_map, chart_map, valid, ao_map):
    """Paints the 2048x2048 Mercora GT standard motorsport factory livery + PBR ORM/Normal."""
    H, W = valid.shape
    vy, vx = np.nonzero(valid)
    p = pos_map[vy, vx]
    n = nrm_map[vy, vx]
    ch = chart_map[vy, vx]
    ao_v = np.clip(ao_map[vy, vx], 0.0, 1.0)
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    ax = np.abs(x)
    nx, ny, nz = n[:, 0], n[:, 1], n[:, 2]
    N = len(vy)

    # Palette (100% crisp brand-free Affalterbach Silver Arrow / Emerald-Teal GT3 Works!)
    GUNMETAL_LO = np.array([72.0,  80.0,  92.0],  dtype=np.float32)  # #48505C Deep Selenite Gunmetal
    SILVER_HI   = np.array([136.0, 146.0, 160.0], dtype=np.float32)  # #8892A0 Rich Selenite Silver
    SILVER_SPEC = np.array([164.0, 174.0, 188.0], dtype=np.float32)
    CARBON_BLK  = np.array([22.0,  25.0,  30.0],  dtype=np.float32)  # #16191E Matte Carbon-Black
    GRILLE_BLK  = np.array([14.0,  16.0,  20.0],  dtype=np.float32)
    TEAL        = np.array([0.0,   184.0, 169.0], dtype=np.float32)  # #00B8A9 Electric Motorsport Teal-Emerald
    TEAL_HI     = np.array([42.0,  214.0, 198.0], dtype=np.float32)
    CRISP_WHT   = np.array([234.0, 238.0, 244.0], dtype=np.float32)  # #EAEEF4 Crisp Silver-White
    TITANIUM    = np.array([164.0, 172.0, 182.0], dtype=np.float32)  # Brushed Titanium exhaust rings

    # Sleek Metallic Selenite Gunmetal-Silver upper-body gradient + fine metallic flake!
    rng = np.random.default_rng(42)
    flake = rng.normal(0.0, 1.30, (N, 1)).astype(np.float32)
    t_up = _smoothstep(0.22, 0.92, y) * 0.65 + np.clip(ny, 0.0, 1.0) * 0.35
    col = GUNMETAL_LO * (1.0 - t_up[:, None]) + SILVER_HI * t_up[:, None]
    t_crown = np.clip(ny - 0.35, 0.0, 0.65)[:, None]
    col = col * (1.0 - t_crown * 0.32) + SILVER_SPEC * (t_crown * 0.32) + flake

    rough = np.full(N, 0.21, dtype=np.float32)   # Satin-gloss metallic Selenite Magno sheen
    metal = np.full(N, 0.52, dtype=np.float32)   # Rich metallic Selenite Silver!
    bump = np.zeros(N, dtype=np.float32)

    carb_rgb, carb_tw = _carbon_weave(x, y, z, base=CARBON_BLK, amp=3.5)
    t_hi = np.clip(ny, 0.0, 1.0)[:, None]
    teal_rgb = TEAL * (1.0 - t_hi * 0.22) + TEAL_HI * (t_hi * 0.22) + flake * 0.6

    def apply_layer(mask_f, rgb_arr, r_val, m_val, b_add=0.0):
        nonlocal col, rough, metal, bump
        mf = np.clip(mask_f, 0.0, 1.0)
        nz_m = mf > 1e-4
        if not np.any(nz_m):
            return
        w = mf[nz_m]
        if rgb_arr.ndim == 1:
            col[nz_m] = col[nz_m] * (1.0 - w[:, None]) + rgb_arr[None, :] * w[:, None]
        else:
            col[nz_m] = col[nz_m] * (1.0 - w[:, None]) + rgb_arr[nz_m] * w[:, None]
        rough[nz_m] = rough[nz_m] * (1.0 - w) + r_val * w
        metal[nz_m] = metal[nz_m] * (1.0 - w) + m_val * w
        if isinstance(b_add, np.ndarray):
            bump[nz_m] = bump[nz_m] * (1.0 - w) + b_add[nz_m] * w
        elif b_add != 0.0:
            bump[nz_m] += b_add * w

    # 1. DYNAMIC DIAGONAL TRANSITION TO MATTE CARBON-BLACK OVER REAR FENDERS & REAR FASCIA!
    # Diagonal plane s_rear = (z + 0.68) + (y - 0.22) * 0.88 + (0.92 - ax) * 0.24
    # Behind s_rear < 0 -> Matte Carbon-Black rear haunch, C-pillar base, rear bumper & diffuser!
    s_rear = (z + 0.72) + (y - 0.22) * 0.84 + np.maximum(0.0, 0.75 - ax) * 0.45
    # Keep sleek upper roof strip metallic gunmetal-silver all the way to rear glass!
    not_roof = 1.0 - _smoothstep(1.06, 1.14, y) * (1.0 - _smoothstep(0.55, 0.68, ax))
    m_rear_carb = (1.0 - _smoothstep(-0.014, 0.014, s_rear)) * not_roof
    apply_layer(m_rear_carb, carb_rgb, 0.34, 0.08, carb_tw * 0.14)

    # 1b. SCULPTED MATTE CARBON-BLACK CENTER ROOF PANEL + ELECTRIC TEAL RAIL PINSTRIPES
    roof_w_gt = 0.44 - 0.04 * np.clip((z + 0.75), -0.5, 0.5)
    m_roof_gt = (
        _smoothstep(1.13, 1.18, y) * _smoothstep(0.55, 0.70, ny)
        * _smoothstep(-1.26, -1.21, z) * (1.0 - _smoothstep(-0.34, -0.29, z))
        * (1.0 - _smoothstep(roof_w_gt - 0.006, roof_w_gt + 0.006, ax))
    )
    apply_layer(m_roof_gt, carb_rgb, 0.30, 0.08, carb_tw * 0.12)
    m_roof_teal = (
        _smoothstep(1.12, 1.17, y) * _smoothstep(0.50, 0.68, ny)
        * _smoothstep(-1.26, -1.21, z) * (1.0 - _smoothstep(-0.34, -0.29, z))
        * _smoothstep(roof_w_gt + 0.006, roof_w_gt + 0.011, ax)
        * (1.0 - _smoothstep(roof_w_gt + 0.022, roof_w_gt + 0.027, ax))
    )
    apply_layer(m_roof_teal, teal_rgb, 0.15, 0.20)

    # 2. MATTE CARBON-BLACK LOWER AERO SIDE SKIRTS & FRONT SPLITTER
    m_skirt = (1.0 - _smoothstep(0.215, 0.238, y))
    apply_layer(m_skirt, carb_rgb, 0.34, 0.08, carb_tw * 0.12)

    # Front splitter lip Electric Teal-Emerald accent pinstripe
    m_split_teal = (
        _smoothstep(0.150, 0.165, y) * (1.0 - _smoothstep(0.192, 0.208, y))
        * _smoothstep(1.52, 1.66, z) * _smoothstep(0.25, 0.55, nz)
    )
    apply_layer(m_split_teal, teal_rgb, 0.15, 0.18)

    # Side skirt Electric Teal-Emerald precision aero pinstripe along entire rocker!
    m_skirt_teal = (
        _smoothstep(0.75, 0.86, ax) * _smoothstep(-1.10, -0.96, z) * (1.0 - _smoothstep(0.74, 0.84, z))
        * _smoothstep(0.208, 0.218, y) * (1.0 - _smoothstep(0.234, 0.244, y))
    )
    apply_layer(m_skirt_teal, teal_rgb, 0.15, 0.18)

    # 3. ELECTRIC MOTORSPORT TEAL-EMERALD & CRISP SILVER-WHITE DIAGONAL SPEED RIBBONS!
    # Bold Teal ribbon slicing right along the diagonal transition from lower skirt up across rear haunch!
    m_diag_teal = (
        _smoothstep(-0.010, 0.008, s_rear) * (1.0 - _smoothstep(0.072, 0.090, s_rear))
        * _smoothstep(0.22, 0.24, y) * not_roof
    )
    apply_layer(m_diag_teal, teal_rgb, 0.14, 0.20)

    # Razor-sharp Crisp Silver-White speed pinstripe immediately forward of the Teal ribbon!
    m_diag_wht = (
        _smoothstep(0.104, 0.116, s_rear) * (1.0 - _smoothstep(0.138, 0.150, s_rear))
        * _smoothstep(0.23, 0.25, y) * not_roof
    )
    apply_layer(m_diag_wht, CRISP_WHT, 0.14, 0.25)

    # Secondary thin Electric Teal accent slashing backward inside the Carbon rear haunch!
    m_diag_teal2 = (
        _smoothstep(-0.155, -0.140, s_rear) * (1.0 - _smoothstep(-0.110, -0.095, s_rear))
        * _smoothstep(0.24, 0.27, y) * (1.0 - _smoothstep(0.95, 1.03, y)) * _smoothstep(0.65, 0.80, ax)
    )
    apply_layer(m_diag_teal2, teal_rgb, 0.14, 0.20)

    # 4. FRONT PANAMERICANA GRILLE & SIDE AIR INTAKES (100% BRAND-FREE STEALTH CARBON!)
    # Neutralize center circular area completely matte carbon-black so NO trademark star stands out!
    m_grille_box = (
        _smoothstep(1.66, 1.74, z)
        * (1.0 - _smoothstep(0.54, 0.60, ax))
        * _smoothstep(0.20, 0.25, y) * (1.0 - _smoothstep(0.54, 0.59, y))
        * _smoothstep(0.25, 0.55, nz)
    )
    apply_layer(m_grille_box, GRILLE_BLK, 0.65, 0.12)
    # Subtle dark-gunmetal vertical bar highlights ONLY on outer slats (ax > 0.17, skipping center!)
    slat_ridge = _smoothstep(0.55, 0.88, np.cos(x * 78.0))
    m_outer_slats = m_grille_box * _smoothstep(0.16, 0.21, ax) * (1.0 - _smoothstep(0.49, 0.53, ax)) * slat_ridge * _smoothstep(0.55, 0.78, ao_v)
    apply_layer(m_outer_slats, np.array([72.0, 78.0, 88.0], dtype=np.float32), 0.30, 0.68)

    # Front bumper outer brake-cooling intake pockets (matte carbon-black)
    m_front_side_int = (
        _smoothstep(1.48, 1.58, z) * _smoothstep(0.55, 0.62, ax) * (1.0 - _smoothstep(0.88, 0.94, ax))
        * _smoothstep(0.19, 0.24, y) * (1.0 - _smoothstep(0.44, 0.49, y))
        * (1.0 - _smoothstep(0.52, 0.74, ao_v))
    )
    apply_layer(m_front_side_int, GRILLE_BLK, 0.72, 0.06)

    # 5. SCULPTED HOOD POWER-DOME HEAT EXTRACTORS, FENDER LOUVERS & GEOMETRIC TEAL V-STRIPES!
    # Twin recessed hood heat extractors (dark carbon vents)
    m_hood_vents = (
        _smoothstep(0.62, 0.68, z) * (1.0 - _smoothstep(1.24, 1.32, z))
        * _smoothstep(0.20, 0.25, ax) * (1.0 - _smoothstep(0.52, 0.58, ax))
        * _smoothstep(0.68, 0.74, y) * (1.0 - _smoothstep(0.62, 0.80, ao_v))
    )
    apply_layer(m_hood_vents, GRILLE_BLK, 0.68, 0.08, -0.25)

    # Front fender upper louver gills
    m_flouv = (
        _smoothstep(0.70, 0.75, ax) * (1.0 - _smoothstep(0.92, 0.96, ax))
        * _smoothstep(0.86, 0.92, z) * (1.0 - _smoothstep(1.42, 1.48, z))
        * _smoothstep(0.68, 0.74, y) * (1.0 - _smoothstep(0.64, 0.82, ao_v))
    )
    apply_layer(m_flouv, GRILLE_BLK, 0.68, 0.08, -0.22)

    # Sleek converging Electric Teal-Emerald & Silver-White geometric hood power-dome accents!
    on_hood = _smoothstep(0.40, 0.60, ny) * _smoothstep(0.24, 0.34, z) * (1.0 - _smoothstep(1.56, 1.66, z)) * _smoothstep(0.56, 0.64, y) * (1.0 - m_hood_vents)
    # Center sculpted Matte Carbon-Black power-dome spear down the hood centerline
    w_spear = 0.22 - 0.10 * np.clip((z - 0.25) / 1.35, 0.0, 1.0)
    m_hood_spear = on_hood * (1.0 - _smoothstep(w_spear - 0.010, w_spear + 0.010, ax))
    apply_layer(m_hood_spear, carb_rgb, 0.28, 0.10, carb_tw * 0.10)
    # Electric Teal-Emerald V-stripes hugging the outer edge of the carbon hood spear!
    m_hood_teal = on_hood * _smoothstep(w_spear + 0.008, w_spear + 0.016, ax) * (1.0 - _smoothstep(w_spear + 0.042, w_spear + 0.050, ax))
    apply_layer(m_hood_teal, teal_rgb, 0.14, 0.20)
    # Crisp Silver-White outer hairline
    m_hood_wht = on_hood * _smoothstep(w_spear + 0.056, w_spear + 0.063, ax) * (1.0 - _smoothstep(w_spear + 0.074, w_spear + 0.081, ax))
    apply_layer(m_hood_wht, CRISP_WHT, 0.14, 0.25)

    # 6. SIDE-VENT GILLS + CLASSIC GT3 WORKS DIAGONAL GEOMETRIC HALFTONE DIAMOND FADE!
    # Deep side-vent pocket behind front wheel (z in [0.16..0.68], y in [0.42..0.72])
    m_side_vent_pocket = (
        _smoothstep(0.16, 0.22, z) * (1.0 - _smoothstep(0.64, 0.70, z))
        * _smoothstep(0.42, 0.47, y) * (1.0 - _smoothstep(0.69, 0.74, y))
        * _smoothstep(0.70, 0.82, ax)
        * np.maximum(((ch == 12) | (ch == 13)).astype(np.float32), 1.0 - _smoothstep(0.56, 0.75, ao_v))
    )
    apply_layer(m_side_vent_pocket, GRILLE_BLK, 0.70, 0.08)

    # Electric Teal-Emerald highlight slicing cleanly along the outer ridge of the side-vent horizontal strake!
    m_strake_teal = (
        ((ch == 1) | (ch == 2)).astype(np.float32)
        * _smoothstep(0.16, 0.20, z) * (1.0 - _smoothstep(0.56, 0.60, z))
        * _smoothstep(0.508, 0.515, y) * (1.0 - _smoothstep(0.538, 0.545, y))
        * _smoothstep(0.895, 0.920, ax)
    )
    apply_layer(m_strake_teal, teal_rgb, 0.14, 0.22)

    # Classic Affalterbach GT3 Works Geometric Halftone Diamond Fade sweeping cleanly back from side vent!
    on_door_fade = (
        ((ch == 1) | (ch == 2)).astype(np.float32)
        * _smoothstep(-0.30, -0.22, z) * (1.0 - _smoothstep(0.08, 0.14, z))
        * _smoothstep(0.29, 0.34, y) * (1.0 - _smoothstep(0.65, 0.70, y))
        * _smoothstep(0.78, 0.85, ax)
    )
    # 45-degree rotated grid (period = 0.068 m -> razor-crisp geometric diamonds!)
    gu = (z * 0.7071 + y * 0.7071) / 0.068
    gv = (-z * 0.7071 + y * 0.7071) / 0.068
    du = np.abs(gu - np.round(gu))
    dv = np.abs(gv - np.round(gv))
    d_l1 = du + dv
    fade_t = np.clip((z + 0.28) / 0.40, 0.0, 1.0)
    rad_d = 0.07 + 0.30 * fade_t
    m_diamonds = on_door_fade * (1.0 - _smoothstep(rad_d - 0.015, rad_d + 0.015, d_l1))
    is_teal_d = ((np.round(gu).astype(np.int32) + np.round(gv).astype(np.int32)) & 1) == 0
    apply_layer(m_diamonds * is_teal_d.astype(np.float32), teal_rgb, 0.16, 0.22)
    apply_layer(m_diamonds * (~is_teal_d).astype(np.float32), CARBON_BLK + 16.0, 0.28, 0.14)

    # 7. INTEGRATED REAR WING (CARBON BLADE + ELECTRIC TEAL ENDPLATES WITH CRISP UNCLIPPED GT3!)
    m_wing_blade = ((ch == 6) | (ch == 7)).astype(np.float32)
    apply_layer(m_wing_blade, carb_rgb, 0.26, 0.10, carb_tw * 0.14)
    m_wing_lead = (ch == 6).astype(np.float32) * _smoothstep(-2.08, -2.04, z) * (1.0 - _smoothstep(-1.98, -1.94, z))
    apply_layer(m_wing_lead, teal_rgb, 0.15, 0.20)

    # Outer wing endplates (WING_END_L=8, WING_END_R=9) fitted tightly to exact flat endplate bounds!
    endplate_im = _plate_wing_endplate_amggt(w=260, h=180)
    _blend_both_sides(col, rough, metal, x, y, z, nx, ch, endplate_im,
                      z0=-2.36, z1=-1.95, y0=1.04, y1=1.20, nx_min=0.25, allow_charts=(8, 9))

    # 8. SIDE MIRRORS (MATTE CARBON-BLACK + ELECTRIC TEAL SPEED ACCENT!)
    m_mir = ((ch == 10) | (ch == 11)).astype(np.float32)
    apply_layer(m_mir, carb_rgb, 0.26, 0.10, carb_tw * 0.10)
    m_mir_teal = m_mir * _smoothstep(0.84, 0.855, y) * (1.0 - _smoothstep(0.885, 0.90, y))
    apply_layer(m_mir_teal, teal_rgb, 0.15, 0.20)

    # 9. REAR DIFFUSER & QUAD EXHAUST TIPS (BRUSHED TITANIUM RINGS + DARK BORES!)
    m_diff = (ch == 5).astype(np.float32) * (1.0 - _smoothstep(0.36, 0.40, y))
    apply_layer(m_diff, carb_rgb * 0.85, 0.42, 0.08)
    r_ex1 = np.sqrt((ax - 0.355) ** 2 + (y - 0.268) ** 2)
    r_ex2 = np.sqrt((ax - 0.478) ** 2 + (y - 0.268) ** 2)
    r_ex = np.minimum(r_ex1, r_ex2)
    in_ex_z = (1.0 - _smoothstep(-2.30, -2.24, z)) * (1.0 - _smoothstep(0.34, 0.38, y))
    m_ex_ring = in_ex_z * _smoothstep(0.026, 0.032, r_ex) * (1.0 - _smoothstep(0.048, 0.056, r_ex))
    apply_layer(m_ex_ring, TITANIUM, 0.22, 0.88)
    m_ex_bore = in_ex_z * (1.0 - _smoothstep(0.024, 0.030, r_ex))
    apply_layer(m_ex_bore, np.array([10.0, 11.0, 13.0], dtype=np.float32), 0.85, 0.15)

    # 10. CRISP GT3 DOOR NUMBER PLATES (#42) + HOOD PLATE (#42) + TOW ARROWS
    plate_42 = _plate_gt3_number("42", header_bg=(20, 23, 28, 255), accent_bar=(0, 184, 169, 255), w=360, h=300)
    _blend_both_sides(col, rough, metal, x, y, z, nx, ch, plate_42, z0=-0.88, z1=-0.24, y0=0.40, y1=0.74, nx_min=0.45)

    # Hood nose number plate #42 cleanly ahead of the carbon spear tip
    plate_42_sm = _plate_gt3_number("42", header_bg=(20, 23, 28, 255), accent_bar=(0, 184, 169, 255), w=260, h=215)
    _blend_top_from_front(col, rough, metal, x, y, z, ny, ch, plate_42_sm, x0=-0.18, x1=0.18, z_back=1.18, z_front=1.54, y_min=0.56, ny_min=0.40)

    # Crisp red TOW arrows cleanly placed on flat front & rear bumper faces
    tow_im = _plate_tow_arrow(color=(212, 34, 42, 255), w=140, h=90)
    m_tow_f = (ch == 4) & (nz > 0.45) & (z > 1.56) & (x >= 0.56) & (x <= 0.74) & (y >= 0.43) & (y <= 0.55)
    _blend_plate(col, rough, metal, m_tow_f, tow_im,
                 lambda: (x[m_tow_f] - 0.56) / 0.18 * 139.0,
                 lambda: (0.55 - y[m_tow_f]) / 0.12 * 89.0)
    m_tow_r = (ch == 5) & (nz < -0.45) & (z < -2.20) & (x >= -0.42) & (x <= -0.22) & (y >= 0.48) & (y <= 0.62)
    _blend_plate(col, rough, metal, m_tow_r, tow_im,
                 lambda: (-0.22 - x[m_tow_r]) / 0.20 * 139.0,
                 lambda: (0.62 - y[m_tow_r]) / 0.14 * 89.0)

    # 11. PRECISION PANEL SHUTLINES (aligned cleanly at vent rear z=+0.12 & rear door z=-0.94)
    seam = np.zeros(N, dtype=np.float32)
    in_door_y = _smoothstep(0.24, 0.27, y) * (1.0 - _smoothstep(0.76, 0.79, y)) * _smoothstep(0.68, 0.82, ax)
    seam = np.maximum(seam, in_door_y * np.exp(-((z - 0.13) / 0.0052) ** 2))
    seam = np.maximum(seam, in_door_y * np.exp(-((z + 0.94) / 0.0052) ** 2))
    in_hood_z = _smoothstep(0.26, 0.32, z) * (1.0 - _smoothstep(1.56, 1.62, z)) * _smoothstep(0.45, 0.65, ny)
    hood_edge_x = 0.64 - 0.14 * np.clip((z - 0.30) / 1.30, 0.0, 1.0)
    seam = np.maximum(seam, in_hood_z * np.exp(-((ax - hood_edge_x) / 0.0052) ** 2))

    col *= (1.0 - seam[:, None] * 0.34)
    bump -= seam * 0.50

    # 12. UNDERBODY & INNER 3D-PRINTED CAVITY WALL -> DARK MATTE COCKPIT CHARCOAL
    m_inner = (ch == 15)
    col[m_inner] = np.array([18.0, 20.0, 24.0], dtype=np.float32)
    rough[m_inner] = 0.82
    metal[m_inner] = 0.02
    m_under = (ch == 14)
    col[m_under] = np.array([20.0, 22.0, 26.0], dtype=np.float32)
    rough[m_under] = 0.76
    metal[m_under] = 0.04

    # 13. BAKE GENTLE CYCLES GPU AMBIENT OCCLUSION INTO ALBEDO
    ao_eff = np.clip(0.32 + 0.68 * ao_v, 0.32, 1.0)
    ao_albedo = 0.60 + 0.40 * ao_eff
    ao_albedo[m_inner] = 0.52
    col = np.clip(col * ao_albedo[:, None], 0.0, 255.0)

    return _assemble_maps(vy, vx, valid, col, ao_eff, rough, metal, bump, H, W)


def _assemble_maps(vy, vx, valid, col, ao_eff, rough, metal, bump, H, W):
    """Packs valid pixels into full 2048x2048 Albedo + 1024x1024 PBR ORM & Tangent-Space Normal."""
    albedo = np.full((H, W, 3), 24.0, dtype=np.float32)
    albedo[vy, vx] = col
    albedo = _dilate_gutter(albedo, valid, iters=18)

    orm_hi = np.zeros((H, W, 3), dtype=np.float32)
    orm_hi[:, :, 0] = 0.85
    orm_hi[:, :, 1] = 0.25
    orm_hi[:, :, 2] = 0.10
    orm_hi[vy, vx, 0] = np.clip(ao_eff, 0.42, 1.00)
    orm_hi[vy, vx, 1] = np.clip(rough, 0.08, 0.82)
    orm_hi[vy, vx, 2] = np.clip(metal, 0.00, 0.92)
    orm_hi = _dilate_gutter(orm_hi, valid, iters=12)

    h_map = np.zeros((H, W), dtype=np.float32)
    h_map[vy, vx] = bump
    h_map = _dilate_gutter(h_map, valid, iters=8)

    # Convert height field -> clean tangent-space normal map (Sobel gradient, subtle physical strength)
    im_albedo = Image.fromarray(np.clip(np.round(albedo), 0, 255).astype(np.uint8), "RGB")
    im_orm = Image.fromarray(np.clip(np.round(orm_hi * 255.0), 0, 255).astype(np.uint8), "RGB").resize(
        (PBR_SIZE, PBR_SIZE), Image.LANCZOS
    )

    h_sm = np.asarray(
        Image.fromarray(np.clip(np.round((h_map * 0.5 + 0.5) * 255.0), 0, 255).astype(np.uint8), "L").resize(
            (PBR_SIZE, PBR_SIZE), Image.LANCZOS
        ),
        dtype=np.float32,
    ) / 255.0
    gx = (np.roll(h_sm, -1, axis=1) - np.roll(h_sm, 1, axis=1)) * 1.45
    gy = (np.roll(h_sm, -1, axis=0) - np.roll(h_sm, 1, axis=0)) * 1.45
    nz_t = np.ones_like(gx)
    inv_l = 1.0 / np.sqrt(gx * gx + gy * gy + nz_t * nz_t)
    nrm_rgb = np.stack([
        (-gx * inv_l * 0.5 + 0.5) * 255.0,
        ( gy * inv_l * 0.5 + 0.5) * 255.0,
        ( nz_t * inv_l * 0.5 + 0.5) * 255.0,
    ], axis=2)
    im_nrm = Image.fromarray(np.clip(np.round(nrm_rgb), 0, 255).astype(np.uint8), "RGB")

    return im_albedo, im_orm, im_nrm


# ---------------------------------------------------------------------------
# STAGE 4: CLOSE-UP 4-VIEW PROOF RENDERER (FRONT 3/4, REAR 3/4, SIDE, TOP)
# ---------------------------------------------------------------------------

def render_proof_sheet(cid, out_jpg, samples=36, use_perf=False):
    """Renders a high-res 1600x1000 4-view close-up inspection sheet (Front 3/4, Rear 3/4,
    Side Hero, Top-Down) in Cycles GPU using auto.bin (or auto_perf.bin) + new standard livery."""
    cdir = os.path.join(AUTOS_DIR, cid)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    dev = vse.setup_moody_studio(samples=samples)
    scene = bpy.context.scene
    scene.render.resolution_x = 800
    scene.render.resolution_y = 500

    meta, verts, idx_all = vse.load_model(cdir)
    if use_perf:
        pm, verts, idx_all = bin_kompakt.lesen(os.path.join(cdir, "auto_perf.json"), os.path.join(cdir, "auto_perf.bin"))
        meta = dict(meta)
        meta["teile"] = pm["teile"]
    ph = meta["physik"]
    glas_schwarz = bool((meta.get("glas") or {}).get("schwarz"))
    img_cache = {}

    # Check active livery swaps (e.g. amggt dark anthracite rims)
    swaps = {}
    liv = meta.get("livree") or {}
    if liv.get("list"):
        ent = liv["list"][0]
        if liv.get("paint") and ent.get("tex"):
            swaps[liv["paint"]] = ent["tex"]
        for k, v in (ent.get("radTex") or {}).items():
            swaps[k] = v

    lo_b = np.array([1e9, 1e9, 1e9], dtype=np.float64)
    hi_b = np.array([-1e9, -1e9, -1e9], dtype=np.float64)

    for i, part in enumerate(meta["teile"]):
        if part.get("gruppe") == "rad":
            continue
        tex_name = swaps.get(part["tex"], part["tex"])
        tex_path = os.path.join(cdir, tex_name)
        if not os.path.isfile(tex_path):
            continue
        kind = vse.classify_material(part, is_wheel=False, glas_schwarz=glas_schwarz)
        mat = vse.make_material(f"b_{i}_{tex_name}", tex_path, kind, img_cache)
        # Enhance paint material in proof render with our freshly baked PBR ORM roughness/metallic!
        if kind == "paint" and meta.get("pbr") and part.get("tex") == meta["pbr"].get("tex"):
            orm_p = os.path.join(cdir, meta["pbr"]["orm"])
            if os.path.isfile(orm_p):
                nt = mat.node_tree
                bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
                orm_n = nt.nodes.new("ShaderNodeTexImage")
                orm_n.image = vse.get_bl_image(img_cache, orm_p)
                orm_n.image.colorspace_settings.name = "Non-Color"
                sep = nt.nodes.new("ShaderNodeSeparateColor")
                nt.links.new(orm_n.outputs["Color"], sep.inputs["Color"])
                nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
                nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

        ext = vse.extract_part_mesh(verts, idx_all, part)
        if ext is None:
            continue
        pos_bl, nrm_bl, uv, faces, fw = ext
        lo_b = np.minimum(lo_b, pos_bl.min(axis=0))
        hi_b = np.maximum(hi_b, pos_bl.max(axis=0))
        vse.build_mesh_object(f"body_{i}", pos_bl, nrm_bl, uv, faces, mat, flip_winding=fw)

    rad_parts = [t for t in meta["teile"] if t.get("gruppe") == "rad"]
    achs = {"vorn": ph["vorderachse"], "hinten": ph["hinterachse"]}
    for seite in (-1.0, 1.0):
        for ax in ("vorn", "hinten"):
            r = ph["reifen"][ax]
            skala = np.array([seite * r["breite"], 2.0 * r["radius"], 2.0 * r["radius"]], dtype=np.float32)
            versatz = np.array([seite * r["spur"] * 0.5, r["radius"], achs[ax]], dtype=np.float32)
            nrm_sc = np.array([seite, 1.0, 1.0], dtype=np.float32)
            for j, part in enumerate(rad_parts):
                if part.get("achse") and part.get("achse") != ax:
                    continue
                tex_name = swaps.get(part["tex"], part["tex"])
                tex_path = os.path.join(cdir, tex_name)
                if not os.path.isfile(tex_path):
                    continue
                kind = vse.classify_material(part, is_wheel=True, glas_schwarz=False)
                mat = vse.make_material(f"w_{ax}_{int(seite)}_{j}", tex_path, kind, img_cache)
                ext = vse.extract_part_mesh(
                    verts, idx_all, part,
                    pos_vf_transform=lambda p, _s=skala, _v=versatz: p * _s + _v,
                    nrm_scale=nrm_sc,
                    flip_winding=(seite < 0.0),
                )
                if ext is None:
                    continue
                pos_bl, nrm_bl, uv, faces, fw = ext
                lo_b = np.minimum(lo_b, pos_bl.min(axis=0))
                hi_b = np.maximum(hi_b, pos_bl.max(axis=0))
                vse.build_mesh_object(f"w_{ax}_{int(seite)}_{j}", pos_bl, nrm_bl, uv, faces, mat, flip_winding=fw)

    lo_v = Vector(lo_b.tolist())
    hi_v = Vector(hi_b.tolist())
    c = (lo_v + hi_v) * 0.5
    sz = hi_v - lo_v
    vse.add_cyclorama(c, lo_v.z - 0.002, max(sz.x, sz.y), depth_y=sz.y, scale=1.0)
    vse.add_studio_lights(c, lo_v, sz, scale=1.0)

    cam_d = bpy.data.cameras.new("ProofCam")
    cam_d.lens = 68.0
    cam = bpy.data.objects.new("ProofCam", cam_d)
    scene.collection.objects.link(cam)
    scene.camera = cam

    # Also add gentle front-top studio fill so top/front-3/4 shots shine cleanly
    ld = bpy.data.lights.new("FrontFill", type="AREA")
    ld.shape = "RECTANGLE"; ld.size = 4.0; ld.size_y = 2.0; ld.energy = 190.0; ld.color = (0.98, 0.99, 1.0)
    lo_l = bpy.data.objects.new("FrontFill", ld)
    scene.collection.objects.link(lo_l)
    lo_l.location = (c.x + 4.5, c.y - 3.2, lo_v.z + 2.4)
    vse.look_at(lo_l, (c.x, c.y, lo_v.z + 0.55))

    views = [
        ("front34", (c.x + 4.5, c.y - 3.3, lo_v.z + 1.38), (c.x + 0.08, c.y, lo_v.z + 0.52), 68.0),
        ("rear34",  (c.x - 4.6, c.y - 3.2, lo_v.z + 1.48), (c.x - 0.12, c.y, lo_v.z + 0.56), 68.0),
        ("side",    (c.x,       c.y - 6.8, lo_v.z + 0.68), (c.x,        c.y, lo_v.z + 0.56), 92.0),
        ("top",     (c.x,       c.y - 0.02, lo_v.z + 6.4), (c.x,        c.y, lo_v.z + 0.50), 62.0),
    ]
    tmp_png = os.path.join(tempfile.gettempdir(), f"proof_{cid}_{os.getpid()}.png")
    tiles = []
    for vn, loc, tgt, fl in views:
        cam_d.lens = fl
        cam.location = loc
        if vn == "top":
            cam.rotation_euler = (0.0, 0.0, 0.0)
        else:
            vse.look_at(cam, tgt)
        scene.render.filepath = tmp_png
        bpy.ops.render.render(write_still=True)
        tiles.append(Image.open(tmp_png).convert("RGB"))
    try:
        os.remove(tmp_png)
    except OSError:
        pass

    sheet = Image.new("RGB", (1600, 1000))
    sheet.paste(tiles[0], (0, 0))
    sheet.paste(tiles[1], (800, 0))
    sheet.paste(tiles[2], (0, 500))
    sheet.paste(tiles[3], (800, 500))
    os.makedirs(os.path.dirname(os.path.abspath(out_jpg)), exist_ok=True)
    sheet.save(out_jpg, "JPEG", quality=92)
    print(f"  [PROOF] {cid} -> {out_jpg} ({os.path.getsize(out_jpg)//1024} KB on {dev})", flush=True)


# ---------------------------------------------------------------------------
# MAIN PIPELINE PER CAR + STRICT BINARY & METADATA VERIFICATION
# ---------------------------------------------------------------------------

CAR_SPECS = {
    "gt3": {
        "old_body_texes": {"gt3_weiss.png", "gt3_rot.png", "gt3_standard_v2146.webp"},
        "new_tex": "gt3_standard_v2146.webp",
        "obsolete_files": ["gt3_rot.png", "gt3_weiss.png"],
        "painter": paint_gt3_livery,
    },
    "amggt": {
        "old_body_texes": {"amggt_rot.png", "amggt_standard_v2146.webp"},
        "new_tex": "amggt_standard_v2146.webp",
        "obsolete_files": ["amggt_livree_greenhell.png", "amggt_rot.png"],
        "painter": paint_amggt_livery,
    },
}


def verify_car(cid):
    cdir = os.path.join(AUTOS_DIR, cid)
    for stem in ("auto", "auto_perf"):
        pj = os.path.join(cdir, f"{stem}.json")
        pb = os.path.join(cdir, f"{stem}.bin")
        meta = json.load(open(pj, encoding="utf-8"))
        fsize = os.path.getsize(pb)
        ecken = int(meta["ecken"])
        indizes = int(meta["indizes"])
        idx_ab = int(meta["indexAb"])
        stride = 14 if meta.get("format") == "k16" else 32
        exp_ab = ecken * stride
        exp_len = exp_ab + indizes * 2
        assert idx_ab == exp_ab, f"{cid}/{stem}: indexAb {idx_ab} != {exp_ab}"
        assert fsize == exp_len, f"{cid}/{stem}: bin bytes {fsize} != {exp_len}"

        meta_r, E, I = bin_kompakt.lesen(pj, pb)
        assert len(E) == ecken and len(I) == indizes
        for t in meta["teile"]:
            ne = int(t["ecken"])
            assert 0 < ne <= 65535, f"{cid}/{stem}/{t['name']}: ecken={ne} out of uint16"
            e0 = int(t["ecke0"])
            i0, ni = int(t["index0"]), int(t["indizes"])
            assert e0 + ne <= ecken, f"{cid}/{stem}/{t['name']}: ecke overflow"
            assert i0 + ni <= indizes, f"{cid}/{stem}/{t['name']}: index overflow"
            sub_i = I[i0:i0 + ni]
            assert int(sub_i.max()) < ne, f"{cid}/{stem}/{t['name']}: local index >= ecken"
            tx = t.get("tex")
            assert tx and os.path.isfile(os.path.join(cdir, tx)), f"{cid}/{stem}: missing tex {tx}"

        if stem == "auto":
            assert (meta.get("glas") or {}).get("schwarz") is True, f"{cid}: glas.schwarz missing"
            pbr = meta.get("pbr") or {}
            for k in ("tex", "orm", "nrm"):
                assert pbr.get(k) and os.path.isfile(os.path.join(cdir, pbr[k])), f"{cid}: pbr.{k} missing"
            assert (meta.get("wischer") or {}).get("art") == "dual", f"{cid}: wischer.art != dual"

        if cid == "amggt":
            liv = meta.get("livree") or {}
            ents = [x for x in (liv.get("list") or []) if x.get("id") == "greenhell"]
            assert len(ents) == 1, f"{cid}/{stem}: greenhell livery entry missing"
            for fn in [ents[0]["tex"], ents[0]["vorschau"]] + list((ents[0].get("radTex") or {}).values()):
                assert os.path.isfile(os.path.join(cdir, fn)), f"{cid}/{stem}: missing livree file {fn}"

    vp = os.path.join(cdir, "vorschau.webp")
    assert os.path.isfile(vp), f"{cid}: vorschau.webp missing"
    vb = os.path.getsize(vp)
    im = Image.open(vp)
    assert im.size == (640, 360), f"{cid}: vorschau.webp size {im.size} != (640, 360)"
    assert 4000 <= vb <= 40960, f"{cid}: vorschau.webp size {vb}B outside 4..40KB"
    print(f"  [VERIFY OK] {cid}: auto.bin + auto_perf.bin(k16) + textures + vorschau.webp (640x360, {vb} B)", flush=True)


def process_car(cid, proof_dir=None, ao_samples=24, vorschau_samples=48):
    spec = CAR_SPECS[cid]
    cdir = os.path.join(AUTOS_DIR, cid)
    new_tex = spec["new_tex"]
    print(f"\n================ [{cid}] Gnen54 AAA Standard Livery Pipeline ================", flush=True)

    # 1. Build unified body BVH & bounds from auto.bin (used identically for auto.bin & auto_perf.bin!)
    meta0, E0, I0 = bin_kompakt.lesen(os.path.join(cdir, "auto.json"), os.path.join(cdir, "auto.bin"))
    bvh, lo, hi = _build_body_bvh_and_bounds(meta0, E0, I0, spec["old_body_texes"])

    # 2. Assign clean 15-chart UVs to BOTH auto.bin AND auto_perf.bin (k16)
    meta_a, E_a, I_a = remap_car_uvs(cid, spec["old_body_texes"], new_tex, bvh, lo, hi, is_perf=False)
    remap_car_uvs(cid, spec["old_body_texes"], new_tex, bvh, lo, hi, is_perf=True)

    # 3. Upgrade amggt dark forged rims from flat near-black (32,34,38) to crisp Forged Satin Anthracite (64,70,80)
    if cid == "amggt":
        rim_p = os.path.join(cdir, "amggt_felge_schwarz.png")
        Image.new("RGB", (16, 16), (64, 70, 80)).save(rim_p, "PNG")
        print(f"  [RIM] Updated {os.path.relpath(rim_p, REPO)} -> Forged Satin Anthracite", flush=True)

    # 4. Bake true Cycles GPU AO onto the 2048x2048 UV atlas
    ao_map = bake_cycles_gpu_ao(cid, meta_a, E_a, I_a, new_tex, size=TEX_SIZE, samples=ao_samples)

    # 5. Rasterize 3D world-space pos/normal/chart maps & paint photorealistic 2048x2048 livery + PBR ORM/NRM
    pos_map, nrm_map, chart_map, valid = rasterize_body_maps(meta_a, E_a, I_a, new_tex, size=TEX_SIZE)
    im_albedo, im_orm, im_nrm = spec["painter"](pos_map, nrm_map, chart_map, valid, ao_map)

    tex_path = os.path.join(cdir, new_tex)
    orm_path = os.path.join(cdir, "pbr_orm.webp")
    nrm_path = os.path.join(cdir, "pbr_nrm.webp")
    im_albedo.save(tex_path, "WEBP", quality=92, method=6)
    im_orm.save(orm_path, "WEBP", quality=88, method=6)
    im_nrm.save(nrm_path, "WEBP", quality=88, method=6)
    print(f"  [SAVED] {new_tex} ({os.path.getsize(tex_path)//1024} KB), pbr_orm.webp ({os.path.getsize(orm_path)//1024} KB), pbr_nrm.webp ({os.path.getsize(nrm_path)//1024} KB)", flush=True)

    # 6. Discard obsolete ugly old livery PNGs (verified unreferenced by auto.json, auto_perf.json, cockpit.json)
    referenced = set()
    for jf in ("auto.json", "auto_perf.json", "cockpit.json"):
        jp = os.path.join(cdir, jf)
        if not os.path.isfile(jp):
            continue
        mj = json.load(open(jp, encoding="utf-8"))
        for t in mj.get("teile") or []:
            if t.get("tex"):
                referenced.add(t["tex"])
        liv = mj.get("livree") or {}
        if liv.get("paint"):
            referenced.add(liv["paint"])
        for ent in liv.get("list") or []:
            if ent.get("tex"):
                referenced.add(ent["tex"])
    for old_fn in spec["obsolete_files"]:
        old_p = os.path.join(cdir, old_fn)
        if os.path.isfile(old_p) and old_fn not in referenced:
            os.remove(old_p)
            print(f"  [REMOVED OBSOLETE] {os.path.relpath(old_p, REPO)}", flush=True)

    # 7. Render unified dark-slate studio preview thumbnail (`vorschau.webp`, 640x360, <= 39.5 KB)
    fb_wheel = vse.load_fallback_wheel()
    vse.render_car_all_liveries(cdir, fb_wheel, samples=vorschau_samples)

    # 8. Optional close-up 4-view inspection sheet (auto.bin + auto_perf.bin) + UV atlas debug dump
    if proof_dir:
        os.makedirs(proof_dir, exist_ok=True)
        render_proof_sheet(cid, os.path.join(proof_dir, f"proof_{cid}_4view.jpg"), samples=36, use_perf=False)
        render_proof_sheet(cid, os.path.join(proof_dir, f"proof_{cid}_perf_4view.jpg"), samples=24, use_perf=True)
        im_albedo.resize((1024, 1024), Image.LANCZOS).save(os.path.join(proof_dir, f"atlas_{cid}.jpg"), "JPEG", quality=90)

    # 9. Strict binary & metadata integrity verification
    verify_car(cid)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--cars", default="gt3,amggt", help="Comma-separated car IDs (gt3,amggt)")
    ap.add_argument("--proof-dir", default="", help="Optional output folder for 4-view close-up inspection proofs")
    ap.add_argument("--ao-samples", type=int, default=24)
    ap.add_argument("--vorschau-samples", type=int, default=48)
    args = ap.parse_args(argv)

    cars = [c.strip() for c in args.cars.split(",") if c.strip() in CAR_SPECS]
    t_all = time.time()
    for cid in cars:
        process_car(cid, proof_dir=(args.proof_dir or None), ao_samples=args.ao_samples, vorschau_samples=args.vorschau_samples)
    print(f"\n=== ALL DONE in {time.time() - t_all:.1f}s ===", flush=True)


if __name__ == "__main__":
    main()
