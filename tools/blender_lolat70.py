#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Film-Reference Blender 5.3 rebuild (v5) of the 1969 Lola T70 Mk3B GT Coupe
for OmegaSim (img/autos/lolat70/).

Built directly from real Lola T70 Mk3B reference photography (side profile,
dead-on front & rear, David Piper Goodwood 3/4, high 3/4 engine bay):
  - Authentic 1969 Le Mans Group 4 prototype proportions:
    4.26 m length, 1.88 m width, 0.97 m height, 2.41 m wheelbase
  - Continuous high fastback twin rear buttresses flowing cleanly from the
    slanted B-pillar (~22 deg rake) in a sleek almost-straight line back to
    the wide horizontal Kamm tail, with sunken flat central rear deck
  - Deep open central engine channel directly behind rear cabin window revealing
    8 gleaming polished-chrome V8 intake velocity stacks (2x4 banks) with dark
    throats, intake manifold, fuel rails & valve cover detail
  - Sleeker low wedge nose, taut front fenders hugging 15" wheels, wide low
    organically rounded chin radiator mouth with recessed louvered core, and the
    signature recessed rectangular central hood hot-air radiator extractor duct
  - Narrow-elongated teardrop Plexiglas headlight fairings along outer front
    fender corners housing twin stacked chrome parabolic lamps, plus twin
    recessed Monza fuel filler caps ahead of the doors and body-colored bullet
    wing mirrors on the front fender crests
  - Compact sculpted side air intake scoops tucked behind the doors, sleek
    upper rear-deck NACA cooling scoops, and crisp diagonal rear fender slash
    sweeping from behind the rear wheel arch up to the upper Kamm tail corner
  - Authentic wide low Kamm tail: split riveted bare-aluminum spoiler tabs on
    the outer buttress decks only (open sunken center), wide rectangular
    transaxle bay with fine dark wire mesh over exposed Hewland gearbox and
    spaceframe, recessed outer taillight pods (inner red + outer amber Lucas
    lenses above dark mesh brake vents), twin low exhausts, jacking bar/tow
    loop, and dark lower valance panels with 4 circular cooling holes per side
  - 15" Lola 5-spoke cast-magnesium center-lock wheels (deep-dish rear,
    medium-dish front) in both dark gunmetal (lolat70_wheel.webp) and Piper
    Gold with polished aluminum outer rim lip & silver center-lock nut
    (lolat70_wheel_gold.webp via radTex)
  - Unified 2048x2048 non-overlapping body UV atlas with THREE 100% brand-free,
    sponsor-free, plate-free, number-free liveries:
      1. rot   ("Rot / Weiss"): Lola Racing Red (#C20B12) + crisp white center stripe
      2. piper ("Piper Gruen"): All-over vivid David Piper Green (#009A44), NO nose band, GOLD 5-spoke wheels
      3. brg   ("British Racing Green"): Deep BRG (#0E3A24) + twin broad silver-white center stripes

Usage:
  blender.exe --background --python tools/blender_lolat70.py -- --proof-dir <scratch_dir>
"""
import argparse
import json
import math
import os
import sys
import tempfile

import bpy
import bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
if os.path.join(HERE, "blender") not in sys.path:
    sys.path.insert(0, os.path.join(HERE, "blender"))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import cycles_utils
import vorschau_bilder

OUT_DIR = os.path.join(REPO, "img", "autos", "lolat70")
MAX_VERTS_PER_PART = 56000

# ---------------- Exact Lola T70 Mk3B Physical Dimensions ----------------
CAR_LEN = 4.26
Z_TAIL = -2.13
Z_NOSE = 2.13
Z_FRONT_AXLE = 1.18
Z_REAR_AXLE = -1.23
WHEELBASE = Z_FRONT_AXLE - Z_REAR_AXLE  # 2.41 m

FRONT_X = 0.770
FRONT_D = 0.604
FRONT_R = FRONT_D * 0.5  # 0.302 m
FRONT_W = 0.265

REAR_X = 0.748
REAR_D = 0.654
REAR_R = REAR_D * 0.5    # 0.327 m
REAR_W = 0.355

BODEN = 0.04             # OmegaSim WebGL ground-clearance lift for gruppe='auto'


def to_bl(p):
    """OmegaSim (+x left, +y up, +z front) -> Blender (-x, +z, +y), det = +1."""
    return Vector((-float(p[0]), float(p[2]), float(p[1])))


def from_bl(v):
    """Blender (bx, by, bz) -> OmegaSim (ax, ay, az)."""
    return (-float(v.x), float(v.z), float(v.y))


def _clamp(v, lo, hi):
    return lo if v < lo else (hi if v > hi else v)


def _smoothstep(edge0, edge1, x):
    span = edge1 - edge0
    if abs(span) < 1e-7:
        return 1.0 if x >= edge1 else 0.0
    t = _clamp((x - edge0) / span, 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _interp(pts, z):
    """Monotone cubic Hermite (Fritsch-Carlson) interpolation over (z, val) control points."""
    if z <= pts[0][0]:
        return pts[0][1]
    if z >= pts[-1][0]:
        return pts[-1][1]
    n = len(pts)
    for i in range(n - 1):
        z0, y0 = pts[i]
        z1, y1 = pts[i + 1]
        if z0 <= z <= z1:
            t = (z - z0) / max(1e-7, z1 - z0)
            if i == 0:
                m0 = (y1 - y0) / max(1e-7, z1 - z0)
            else:
                zm, ym = pts[i - 1]
                s0 = (y0 - ym) / max(1e-7, z0 - zm)
                s1 = (y1 - y0) / max(1e-7, z1 - z0)
                m0 = 0.0 if s0 * s1 <= 0 else 2.0 * s0 * s1 / (s0 + s1)
            if i + 2 >= n:
                m1 = (y1 - y0) / max(1e-7, z1 - z0)
            else:
                zp, yp = pts[i + 2]
                s0 = (y1 - y0) / max(1e-7, z1 - z0)
                s1 = (yp - y1) / max(1e-7, zp - z1)
                m1 = 0.0 if s0 * s1 <= 0 else 2.0 * s0 * s1 / (s0 + s1)
            h = z1 - z0
            t2 = t * t
            t3 = t2 * t
            return ((2 * t3 - 3 * t2 + 1) * y0 +
                    (t3 - 2 * t2 + t) * h * m0 +
                    (-2 * t3 + 3 * t2) * y1 +
                    (t3 - t2) * h * m1)
    return pts[-1][1]


def _fbm(h, w, freqs=(4, 12, 32), seed=7):
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    amp, tot = 0.5, 0.0
    yy = np.arange(h, dtype=np.float32)
    xx = np.arange(w, dtype=np.float32)
    for f in freqs:
        g = rng.random((f, f), dtype=np.float32)
        fy, fx = yy * (f / h), xx * (f / w)
        yi, xi = np.floor(fy).astype(np.int32), np.floor(fx).astype(np.int32)
        ty, tx = fy - yi, fx - xi
        sy, sx = ty * ty * (3.0 - 2.0 * ty), tx * tx * (3.0 - 2.0 * tx)
        y0, y1 = yi % f, (yi + 1) % f
        x0, x1 = xi % f, (xi + 1) % f
        a = g[np.ix_(y0, x0)] + (g[np.ix_(y0, x1)] - g[np.ix_(y0, x0)]) * sx[None, :]
        b = g[np.ix_(y1, x0)] + (g[np.ix_(y1, x1)] - g[np.ix_(y1, x0)]) * sx[None, :]
        acc += (a + (b - a) * sy[:, None]) * amp
        tot += amp
        amp *= 0.5
    return acc / max(tot, 1e-6)


# ---------------- Unified Non-Overlapping 5-Island + Swatch Body UV Projection ----------------
# 2048x2048 atlas layout (pixel coords px in [0..2048], py in [0..2048] top-down):
#   Island TOP   : px=[32..1632] (z: -2.18..+2.18), py=[32..752]   (x: +0.98..-0.98)
#   Island LEFT  : px=[32..1632] (z: +2.18..-2.18), py=[792..1172] (y: 1.04..0.02)
#   Island RIGHT : px=[32..1632] (z: -2.18..+2.18), py=[1212..1592](y: 1.04..0.02)
#   Island REAR  : px=[32..772]  (x: -0.98..+0.98), py=[1640..2016](y: 1.02..0.04)
#   Island FRONT : px=[820..1560](x: +0.98..-0.98), py=[1640..2016](y: 1.02..0.04)
#   Island SWATCH: px=[1680..2016], py=[32..2016] (pure base body color for mirrors & inner lips)

UV_SIZE = 2048.0


def _px_to_bl_uv(px, py):
    """PIL top-down pixel coords -> Blender UV (u left->right, v bottom->top)."""
    return (_clamp(px / UV_SIZE, 0.002, 0.998), _clamp(1.0 - py / UV_SIZE, 0.002, 0.998))


def body_uv_for_face(face_normal_os, pts_os, force_swatch=False):
    """Choose optimal non-overlapping island per face (no UV stretching across seams)."""
    if force_swatch:
        return [_px_to_bl_uv(1840.0, 1024.0)] * len(pts_os)
    nx, ny, nz = face_normal_os
    ax, ay, az = abs(nx), abs(ny), abs(nz)
    z_avg = sum(p[2] for p in pts_os) / max(1, len(pts_os))
    # Prefer TOP for upward-facing surfaces (hood, recessed extractor ramp, fenders, roof, buttresses, sunken center deck)
    if ny >= 0.40 or (ay >= ax and ay >= az and ny >= 0.0):
        island = "TOP"
    elif az >= ax and nz <= -0.45:
        island = "REAR" if z_avg < -1.70 else "SWATCH"
    elif az >= ax and nz >= 0.45:
        island = "FRONT" if z_avg > 1.72 else "SWATCH"
    elif ax >= 0.25:
        island = "LEFT" if nx >= 0.0 else "RIGHT"
    else:
        island = "SWATCH"

    uvs = []
    for (x, y, z) in pts_os:
        if island == "TOP":
            px = 32.0 + ((z + 2.18) / 4.36) * 1600.0
            py = 32.0 + ((0.98 - x) / 1.96) * 720.0
        elif island == "LEFT":
            px = 32.0 + ((2.18 - z) / 4.36) * 1600.0
            py = 792.0 + ((1.04 - y) / 1.02) * 380.0
        elif island == "RIGHT":
            px = 32.0 + ((z + 2.18) / 4.36) * 1600.0
            py = 1212.0 + ((1.04 - y) / 1.02) * 380.0
        elif island == "REAR":
            px = 32.0 + ((x + 0.98) / 1.96) * 740.0
            py = 1640.0 + ((1.02 - y) / 0.98) * 376.0
        elif island == "FRONT":
            px = 820.0 + ((0.98 - x) / 1.96) * 740.0
            py = 1640.0 + ((1.02 - y) / 0.98) * 376.0
        else:  # SWATCH: pure painted base-color island
            px = 1840.0
            py = 1024.0
        uvs.append(_px_to_bl_uv(px, py))
    return uvs


def apply_body_uv_projection(bm, uv_layer, swatch_faces=None):
    """Assign unified 5-island + swatch UV map to every face of the painted Karosserie bmesh."""
    swatch_faces = swatch_faces or set()
    bm.faces.ensure_lookup_table()
    for f in bm.faces:
        n_os = from_bl(f.normal)
        pts_os = [from_bl(lp.vert.co) for lp in f.loops]
        uvs = body_uv_for_face(n_os, pts_os, force_swatch=(f in swatch_faces))
        for lp, uvc in zip(f.loops, uvs):
            lp[uv_layer].uv = uvc


# ---------------- Procedural PBR Textures (2048x2048 Body x3 + Details + Wheels x2 + Glass) ----------------

def _paint_body_livery(livery_id):
    """Render clean 2048x2048 brand-free, sponsor-free, plate-free, number-free Lola T70 Mk3B texture."""
    S = 2048
    seed_map = {"rot": 70, "piper": 71, "brg": 72}
    n_micro = _fbm(S, S, (16, 48, 128), seed=seed_map.get(livery_id, 70))

    if livery_id == "rot":
        # Classic glossy Lola Racing Red (#C20B12)
        base_rgb = np.array([194.0, 11.0, 18.0], dtype=np.float32)
        seam_col = (98, 6, 10)
        dzus_col = (186, 190, 196)
        dzus_ring = (78, 6, 10)
    elif livery_id == "piper":
        # Authentic David Piper Emerald/Kelly Racing Green (#009A44) — ALL-OVER pure green, NO white nose band!
        base_rgb = np.array([0.0, 154.0, 68.0], dtype=np.float32)
        seam_col = (0, 80, 34)
        dzus_col = (188, 194, 200)
        dzus_ring = (0, 58, 25)
    else:  # "brg"
        # Deep British Racing Green (#0E3A24) — inspired by SDE 119G (32608 / 32609)
        base_rgb = np.array([14.0, 58.0, 36.0], dtype=np.float32)
        seam_col = (5, 24, 14)
        dzus_col = (182, 188, 194)
        dzus_ring = (4, 18, 11)

    arr = np.zeros((S, S, 3), dtype=np.float32)
    for c in range(3):
        arr[..., c] = base_rgb[c] + (n_micro - 0.5) * 5.0
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")
    dr = ImageDraw.Draw(img)

    # Coordinate mappers matching body_uv_for_face EXACTLY:
    def top_pt(x, z):
        return (32.0 + ((z + 2.18) / 4.36) * 1600.0, 32.0 + ((0.98 - x) / 1.96) * 720.0)

    def left_pt(z, y):
        return (32.0 + ((2.18 - z) / 4.36) * 1600.0, 792.0 + ((1.04 - y) / 1.02) * 380.0)

    def right_pt(z, y):
        return (32.0 + ((z + 2.18) / 4.36) * 1600.0, 1212.0 + ((1.04 - y) / 1.02) * 380.0)

    def rear_pt(x, y):
        return (32.0 + ((x + 0.98) / 1.96) * 740.0, 1640.0 + ((1.02 - y) / 0.98) * 376.0)

    def front_pt(x, y):
        return (820.0 + ((0.98 - x) / 1.96) * 740.0, 1640.0 + ((1.02 - y) / 0.98) * 376.0)

    white = (244, 243, 238)
    silver_white = (228, 232, 236)

    if livery_id == "rot":
        # Crisp clean neutral white center racing stripe over nose, hood, roof, sunken center deck & Kamm tail
        w_half = 0.088
        poly_top = []
        zs_stripe = np.linspace(-2.18, 2.18, 80)
        for z in zs_stripe:
            hw = w_half + 0.028 * _smoothstep(1.35, 2.12, z)
            poly_top.append(top_pt(hw, z))
        for z in reversed(zs_stripe):
            hw = w_half + 0.028 * _smoothstep(1.35, 2.12, z)
            poly_top.append(top_pt(-hw, z))
        dr.polygon(poly_top, fill=white)

        hw_front = w_half + 0.028
        f0 = front_pt(hw_front, 0.55)
        f1 = front_pt(-hw_front, 0.04)
        dr.rectangle([min(f0[0], f1[0]), min(f0[1], f1[1]), max(f0[0], f1[0]), max(f0[1], f1[1])], fill=white)

        r0 = rear_pt(-w_half, 0.94)
        r1 = rear_pt(w_half, 0.06)
        dr.rectangle([min(r0[0], r1[0]), min(r0[1], r1[1]), max(r0[0], r1[0]), max(r0[1], r1[1])], fill=white)

    elif livery_id == "piper":
        # Authentic David Piper Green (32605 / 32606): PURE all-over vivid Piper Green — ZERO white nose band!
        pass

    elif livery_id == "brg":
        # Twin broad silver-white center racing stripes (32608 / 32609):
        # Clean narrow dark BRG center gap |x| < 0.042, twin broad stripes |x| in [0.042 .. 0.228]
        x_in = 0.042
        x_out = 0.228
        for sx in (1.0, -1.0):
            # TOP island: nose tip (+2.18) -> hood -> roof -> sunken center rear deck -> tail (-2.18)
            p0 = top_pt(sx * x_in, -2.18)
            p1 = top_pt(sx * x_out, 2.18)
            dr.rectangle([min(p0[0], p1[0]), min(p0[1], p1[1]), max(p0[0], p1[0]), max(p0[1], p1[1])], fill=silver_white)
            # FRONT island: wrapping right over nose tip & lower chin mouth lip (32608!)
            f0 = front_pt(sx * x_in, 0.55)
            f1 = front_pt(sx * x_out, 0.04)
            dr.rectangle([min(f0[0], f1[0]), min(f0[1], f1[1]), max(f0[0], f1[0]), max(f0[1], f1[1])], fill=silver_white)
            # REAR island: wrapping onto upper lip of sunken center deck above transaxle grille (32609!)
            r0 = rear_pt(sx * x_in, 0.90)
            r1 = rear_pt(sx * x_out, 0.72)
            dr.rectangle([min(r0[0], r1[0]), min(r0[1], r1[1]), max(r0[0], r1[0]), max(r0[1], r1[1])], fill=silver_white)

    # ---------------- Delicate Realistic Fiberglass Clamshell & Gullwing Door Panel Seams ----------------
    # Front clamshell shutline (z = +0.69 across cowl) & rear clamshell shutline (slanted behind B-pillar!)
    dr.line([top_pt(-0.88, 0.69), top_pt(0.88, 0.69)], fill=seam_col, width=2)
    for sx in (1.0, -1.0):
        # Slanted clamshell shutline from roof edge (|x|=0.38, z=-0.34) out to rear waist (|x|=0.88, z=-0.46)
        dr.line([top_pt(sx * 0.36, -0.34), top_pt(sx * 0.88, -0.46)], fill=seam_col, width=2)
        # Gullwing roof door split seams
        dr.line([top_pt(sx * 0.21, 0.14), top_pt(sx * 0.21, -0.34)], fill=seam_col, width=2)
        # Subtle inner buttress crease line along top edge of sunken channel
        dr.line([top_pt(sx * 0.31, -0.36), top_pt(sx * 0.31, -2.08)], fill=seam_col, width=1)

    # Side flank subtle panel seams (curved gullwing door contour + slanted rear clamshell seam!)
    for side_fn in (left_pt, right_pt):
        # Front clamshell vertical seam behind front wheel arch
        dr.line([side_fn(0.69, 0.61), side_fn(0.69, 0.10)], fill=seam_col, width=2)
        # Gullwing door front seam, lower rocker sill line, and slanted rear B-pillar/clamshell seam
        door_front = [side_fn(0.45, 0.60), side_fn(0.48, 0.43), side_fn(0.46, 0.26), side_fn(0.41, 0.23)]
        dr.line(door_front, fill=seam_col, width=2)
        dr.line([side_fn(-0.46, 0.63), side_fn(-0.47, 0.23)], fill=seam_col, width=2)
        dr.line([side_fn(0.41, 0.23), side_fn(-0.47, 0.23)], fill=seam_col, width=2)
        # Subtle flush push-button door latch
        bx, by = side_fn(-0.37, 0.54)
        dr.ellipse([bx - 4, by - 4, bx + 4, by + 4], fill=(38, 40, 44), outline=(175, 180, 188), width=1)
        # Tiny Dzus quick-release fasteners along clamshell seams
        for fz, fy in ((0.67, 0.46), (0.67, 0.23), (-0.49, 0.41), (-0.49, 0.22)):
            dx, dy = side_fn(fz, fy)
            dr.ellipse([dx - 3, dy - 3, dx + 3, dy + 3], fill=dzus_col, outline=dzus_ring, width=1)
        # Subtle lower underbody shadow right at bottom edge (y < 0.08)
        s0 = side_fn(2.15, 0.08)
        s1 = side_fn(-2.15, 0.02)
        dr.rectangle([min(s0[0], s1[0]), min(s0[1], s1[1]), max(s0[0], s1[0]), max(s0[1], s1[1])], fill=seam_col)

    for sx in (1.0, -1.0):
        for fx, fz in ((0.62, 0.71), (0.38, 0.71), (0.64, -0.45)):
            dx, dy = top_pt(sx * fx, fz)
            dr.ellipse([dx - 3, dy - 3, dx + 3, dy + 3], fill=dzus_col, outline=dzus_ring, width=1)

    return img


def _paint_wheel_texture(gold=False):
    """Render 1024x1024 wheel atlas (identical UV layout for gunmetal & Piper gold!).

    UV layout:
      - Left half  u in [0.0..0.5], py in [0..1024]: matte unmarked 1969 racing slick tire rubber
      - Top-right  u in [0.5..1.0], py in [0..256] : bright machined silver aluminum outer rim lip & hex center-lock nut
      - Mid-right  u in [0.5..1.0], py in [256..512]: deep-dish barrel (silver aluminum on gunmetal; metallic gold on Piper!)
      - Bot-right  u in [0.5..1.0], py in [512..1024]: 5-spoke cast-magnesium star (dark gunmetal OR vivid Piper racing gold!)
    """
    wh = Image.new("RGB", (1024, 1024), (24, 25, 28))
    wd = ImageDraw.Draw(wh)

    # 1. Left half: matte vulcanized unmarked 1969 racing slick tire rubber (ZERO brand text!)
    rn = _fbm(1024, 512, (12, 36, 96), seed=55)
    tr_u8 = np.clip(22 + 12 * rn, 0, 255).astype(np.uint8)
    wh.paste(Image.fromarray(np.stack([tr_u8, tr_u8, np.clip(tr_u8.astype(np.int32) + 2, 0, 255).astype(np.uint8)], -1)), (0, 0))
    for gx in (152, 208, 266, 322):
        wd.rectangle([gx, 0, gx + 7, 1024], fill=(12, 13, 15))
    for sx_line in (68, 86, 426, 444):
        wd.line([(sx_line, 0), (sx_line, 1024)], fill=(34, 36, 40), width=3)

    # 2. Top-right (py in 0..256): ALWAYS bright machined polished silver aluminum outer rim lip & hex center-lock nut!
    al_n = _fbm(256, 512, (8, 32), seed=61)
    al_u8 = np.clip(214 + 24 * al_n, 0, 255).astype(np.uint8)
    wh.paste(Image.fromarray(np.stack([al_u8, al_u8, np.clip(al_u8.astype(np.int32) + 6, 0, 255).astype(np.uint8)], -1)), (512, 0))

    # 3. Mid-right (py in 256..512): deep-dish inner rim barrel
    if gold:
        gn_d = _fbm(256, 512, (8, 32), seed=62)
        r_d = np.clip(204 + 22 * gn_d, 0, 255).astype(np.uint8)
        g_d = np.clip(154 + 18 * gn_d, 0, 255).astype(np.uint8)
        b_d = np.clip(38 + 12 * gn_d, 0, 255).astype(np.uint8)
        wh.paste(Image.fromarray(np.stack([r_d, g_d, b_d], -1)), (512, 256))
    else:
        al_d = np.clip(208 + 24 * _fbm(256, 512, (8, 32), seed=62), 0, 255).astype(np.uint8)
        wh.paste(Image.fromarray(np.stack([al_d, al_d, np.clip(al_d.astype(np.int32) + 6, 0, 255).astype(np.uint8)], -1)), (512, 256))

    # 4. Bot-right (py in 512..1024): cast-magnesium 5-spoke center star
    gm_n = _fbm(512, 512, (16, 48, 96), seed=63)
    if gold:
        # Authentic David Piper bright warm magnesium racing gold (32605 / 32606!)
        r_g = np.clip(214 + 24 * gm_n, 0, 255).astype(np.uint8)
        g_g = np.clip(166 + 20 * gm_n, 0, 255).astype(np.uint8)
        b_g = np.clip(36 + 14 * gm_n, 0, 255).astype(np.uint8)
        wh.paste(Image.fromarray(np.stack([r_g, g_g, b_g], -1)), (512, 512))
    else:
        # Classic dark gunmetal/anthracite cast magnesium (#363A40)
        gm_u8 = np.clip(50 + 20 * gm_n, 0, 255).astype(np.uint8)
        wh.paste(Image.fromarray(np.stack([
            gm_u8,
            np.clip(gm_u8.astype(np.int32) + 2, 0, 255).astype(np.uint8),
            np.clip(gm_u8.astype(np.int32) + 6, 0, 255).astype(np.uint8),
        ], -1)), (512, 512))

    return wh


def generate_textures(tex_dir):
    """Generate all WebP textures in img/autos/lolat70/ and PNG copies for Blender Cycles."""
    files, tmp_pngs = {}, {}

    # 1. Three clean brand-free / sponsor-free / plate-free / number-free body liveries
    for key, liv_id, fname in (
        ("body", "rot", "lolat70_body.webp"),
        ("piper", "piper", "lolat70_livree_piper.webp"),
        ("brg", "brg", "lolat70_livree_brg.webp"),
    ):
        img = _paint_body_livery(liv_id)
        cycles_utils.save_webp(img, os.path.join(OUT_DIR, fname), quality=90, max_size=2048)
        files[key] = fname

    # 2. Details 4x4 PBR Atlas (1024x1024)
    A = 1024
    T = A // 4  # 256 px per tile
    at = Image.new("RGB", (A, A), (30, 32, 36))
    ad = ImageDraw.Draw(at)

    def tb(ix, iy):
        return (ix * T, iy * T, (ix + 1) * T, (iy + 1) * T)

    an = _fbm(T, T, (4, 16, 64), seed=11)
    # (0,0) Raw brushed bare aluminum (split Gurney spoiler tabs, monocoque panels, intake manifold)
    alu_streak = np.repeat(_fbm(T, 32, (8, 24), seed=17).mean(axis=1, keepdims=True), T, axis=1)
    alu = np.clip(154 + 28 * an + 18 * (alu_streak - 0.5), 0, 255).astype(np.uint8)
    at.paste(Image.fromarray(np.stack([alu, alu, np.clip(alu.astype(np.int32) + 4, 0, 255).astype(np.uint8)], -1)), (0, 0))

    # (1,0) Mirror polished chrome (8 V8 velocity stacks, headlamp bezels, reflectors, Monza caps)
    ch = np.clip(230 + 20 * _fbm(T, T, (4, 12), seed=19), 0, 255).astype(np.uint8)
    at.paste(Image.fromarray(np.stack([ch, ch, np.clip(ch.astype(np.int32) + 5, 0, 255).astype(np.uint8)], -1)), (T, 0))
    ad.rectangle([T + 26, 0, T + 88, T], fill=(252, 253, 255))
    ad.rectangle([T + 150, 0, T + 204, T], fill=(192, 198, 210))

    # (2,0) Cast dark magnesium / Hewland transaxle housing
    mag = np.clip(62 + 22 * _fbm(T, T, (16, 48), seed=23), 0, 255).astype(np.uint8)
    at.paste(Image.fromarray(np.stack([mag, mag, np.clip(mag.astype(np.int32) - 4, 0, 255).astype(np.uint8)], -1)), (2 * T, 0))

    # (3,0) Fine dark radiator core / wire mesh screen
    ad.rectangle(tb(3, 0), fill=(11, 13, 16))
    for gy in range(0, T, 10):
        ad.line([(3 * T, gy), (4 * T, gy)], fill=(48, 52, 60), width=2)
    for gx in range(0, T, 18):
        ad.line([(3 * T + gx, 0), (3 * T + gx, T)], fill=(34, 38, 44), width=2)

    # (0,1) Satin matte black (window rubber gaskets, dark wheel wells, lower valance, intake ducts)
    blk = np.clip(18 + 9 * _fbm(T, T, (24, 64), seed=31), 0, 255).astype(np.uint8)
    at.paste(Image.fromarray(np.stack([blk, blk, np.clip(blk.astype(np.int32) + 2, 0, 255).astype(np.uint8)], -1)), (0, T))

    # (1,1) Parabolic headlamp chrome reflector + fluted bright crystal lens
    ad.rectangle(tb(1, 1), fill=(214, 220, 228))
    cx_t, cy_t = T + T // 2, T + T // 2
    for r_ in range(122, 6, -8):
        c_ = int(218 + (122 - r_) * 0.34)
        ad.ellipse([cx_t - r_, cy_t - r_, cx_t + r_, cy_t + r_], fill=(min(255, c_), min(255, c_), min(255, c_ + 4)))
    for fx in range(T + 14, 2 * T - 14, 14):
        ad.line([(fx, T + 12), (fx, 2 * T - 12)], fill=(244, 248, 252), width=2)
    ad.ellipse([cx_t - 34, cy_t - 34, cx_t + 34, cy_t + 34], fill=(255, 252, 240))

    # (2,1) Classic Lucas ruby-red taillight lens
    ad.rectangle(tb(2, 1), fill=(128, 10, 12))
    cx_r, cy_r = 2 * T + T // 2, T + T // 2
    for r_ in range(118, 8, -11):
        ad.ellipse([cx_r - r_, cy_r - r_, cx_r + r_, cy_r + r_], fill=(168, 16, 16), outline=(240, 38, 28), width=4)
    ad.ellipse([cx_r - 42, cy_r - 42, cx_r + 42, cy_r + 42], fill=(246, 52, 34))

    # (3,1) Classic Lucas amber turn-signal lens
    ad.rectangle(tb(3, 1), fill=(182, 86, 6))
    cx_a, cy_a = 3 * T + T // 2, T + T // 2
    for r_ in range(116, 10, -12):
        ad.ellipse([cx_a - r_, cy_a - r_, cx_a + r_, cy_a + r_], fill=(224, 126, 14), outline=(255, 178, 38), width=4)
    ad.ellipse([cx_a - 40, cy_a - 40, cx_a + 40, cy_a + 40], fill=(255, 190, 52))

    # (0,2) Heat-tinted steel exhaust pipe
    ex = np.zeros((T, T, 3), dtype=np.float32)
    tr = np.linspace(0, 1, T)[:, None]
    ex[..., 0] = 114 + 22 * an + 20 * tr
    ex[..., 1] = 104 + 18 * an - 8 * tr
    ex[..., 2] = 98 + 16 * an - 14 * tr
    at.paste(Image.fromarray(np.clip(ex, 0, 255).astype(np.uint8)), (0, 2 * T))

    # (1,2) Dark charcoal leather/vinyl bucket seats & dashboard
    lth = np.clip(26 + 10 * _fbm(T, T, (32, 96), seed=41), 0, 255).astype(np.uint8)
    at.paste(Image.fromarray(np.stack([lth, lth, np.clip(lth.astype(np.int32) + 2, 0, 255).astype(np.uint8)], -1)), (T, 2 * T))
    for sy in range(2 * T + 16, 3 * T - 16, 26):
        ad.line([(T + 8, sy), (2 * T - 8, sy)], fill=(15, 16, 18), width=3)

    # (2,2) Dark anodized Girling brake caliper / suspension coilover body
    ad.rectangle(tb(2, 2), fill=(56, 60, 66))

    # (3,2) Classic Smiths cockpit dashboard gauges
    ad.rectangle(tb(3, 2), fill=(18, 20, 24))
    for gx, gy, gr in (
        (3 * T + 48, 2 * T + 132, 34),
        (3 * T + 114, 2 * T + 124, 42),
        (3 * T + 182, 2 * T + 128, 36),
        (3 * T + 230, 2 * T + 140, 22),
    ):
        ad.ellipse([gx - gr, gy - gr, gx + gr, gy + gr], fill=(12, 13, 16), outline=(212, 216, 222), width=4)
        for ang_deg in range(-135, 136, 30):
            ar = math.radians(ang_deg - 90)
            ad.line([(gx + math.cos(ar) * (gr - 9), gy + math.sin(ar) * (gr - 9)),
                     (gx + math.cos(ar) * (gr - 3), gy + math.sin(ar) * (gr - 3))], fill=(236, 238, 242), width=2)
        ad.line([(gx, gy), (gx + gr * 0.52, gy - gr * 0.42)], fill=(238, 62, 38), width=3)

    # (0,3) Pitch black exhaust interior / velocity stack throat / deep recess shadow
    ad.rectangle(tb(0, 3), fill=(5, 6, 8))

    # (1,3) Ventilated cast-iron brake rotor disc
    ad.rectangle(tb(1, 3), fill=(112, 116, 122))
    cx_b, cy_b = T + T // 2, 3 * T + T // 2
    for r_ in range(114, 44, -8):
        c_ = 136 if (r_ // 8) % 2 else 102
        ad.ellipse([cx_b - r_, cy_b - r_, cx_b + r_, cy_b + r_], outline=(c_, c_ + 2, c_ + 4), width=3)
    ad.ellipse([cx_b - 42, cy_b - 42, cx_b + 42, cy_b + 42], fill=(54, 56, 60))

    # (2,3) Dark steel suspension spaceframe / rollbar / wire mesh rods
    ad.rectangle(tb(2, 3), fill=(48, 52, 58))

    # (3,3) Reflective mirror glass
    ad.rectangle(tb(3, 3), fill=(192, 206, 220))

    cycles_utils.save_webp(at, os.path.join(OUT_DIR, "lolat70_details.webp"), quality=88, max_size=1024)
    files["details"] = "lolat70_details.webp"

    # 3. Wheel Textures: Gunmetal (default) + Piper Gold (via radTex!)
    wh_std = _paint_wheel_texture(gold=False)
    cycles_utils.save_webp(wh_std, os.path.join(OUT_DIR, "lolat70_wheel.webp"), quality=90, max_size=1024)
    files["wheel"] = "lolat70_wheel.webp"

    wh_gold = _paint_wheel_texture(gold=True)
    cycles_utils.save_webp(wh_gold, os.path.join(OUT_DIR, "lolat70_wheel_gold.webp"), quality=90, max_size=1024)
    files["wheel_gold"] = "lolat70_wheel_gold.webp"

    # 4. Crystal-clear slightly cool-tinted Perspex glass (RGBA 512x512)
    gl = Image.new("RGBA", (512, 512), (204, 220, 232, 52))
    gdr = ImageDraw.Draw(gl)
    gdr.rectangle([0, 0, 511, 511], outline=(18, 22, 28, 210), width=10)
    cycles_utils.save_webp(gl, os.path.join(OUT_DIR, "lolat70_glass.webp"), quality=88, alpha=True, max_size=512)
    files["glass"] = "lolat70_glass.webp"

    for k, fn in files.items():
        tp = os.path.join(tex_dir, f"{k}.png")
        Image.open(os.path.join(OUT_DIR, fn)).save(tp)
        tmp_pngs[k] = tp
    return files, tmp_pngs


def tile_uv(ix, iy, u, v):
    return ((ix + 0.04 + 0.92 * u) * 0.25, 1.0 - (iy + 0.04 + 0.92 * v) * 0.25)


# ---------------- Cycles Materials ----------------

def make_pbr_mat(name, png_path, rough=0.12, metal=0.05, coat=0.0, coat_rough=0.03, spec=0.5, is_glass=False, glass_alpha=0.16):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tn = nt.nodes.new("ShaderNodeTexImage")
    tn.image = bpy.data.images.load(png_path, check_existing=True)
    tn.name = "BaseTex"
    nt.links.new(tn.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = spec
    if "Coat Weight" in bsdf.inputs and coat > 0:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = coat_rough
    if is_glass:
        bsdf.inputs["Base Color"].default_value = (0.92, 0.96, 1.0, 1.0)
        nt.links.clear()
        out = nt.nodes.get("Material Output")
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        bsdf.inputs["Roughness"].default_value = 0.015
        bsdf.inputs["IOR"].default_value = 1.49
        bsdf.inputs["Alpha"].default_value = glass_alpha
        if "Transmission Weight" in bsdf.inputs:
            bsdf.inputs["Transmission Weight"].default_value = 0.88
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = 1.0
            bsdf.inputs["Coat Roughness"].default_value = 0.01
    return mat


def swap_mat_tex(mat, png_path, rough=None, metal=None):
    """Switch image texture (and optionally roughness/metallic) on a Cycles PBR material."""
    tn = mat.node_tree.nodes.get("BaseTex")
    if tn is not None:
        tn.image = bpy.data.images.load(png_path, check_existing=True)
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf is not None:
        if rough is not None:
            bsdf.inputs["Roughness"].default_value = rough
        if metal is not None:
            bsdf.inputs["Metallic"].default_value = metal


def set_wheel_finish(mats, tmp_pngs, gold=False):
    """Toggle Cycles wheel finish between classic dark gunmetal and David Piper Gold."""
    png = tmp_pngs["wheel_gold"] if gold else tmp_pngs["wheel"]
    swap_mat_tex(mats["tire"], png)
    swap_mat_tex(mats["rim_alu"], png, rough=0.10, metal=0.96)
    swap_mat_tex(mats["rim_dish"], png, rough=0.18 if gold else 0.11, metal=0.92 if gold else 0.96)
    swap_mat_tex(mats["rim_mag"], png, rough=0.22 if gold else 0.34, metal=0.88 if gold else 0.78)


# ---------------- BMesh Geometry Helpers ----------------

def _add_loft(bm, uv_layer, rings, uv_fn, cap_start=True, cap_end=True, smooth=True, close_ring=True):
    b_rings = [[bm.verts.new(to_bl(p)) for p in r] for r in rings]
    nr, ns = len(b_rings), len(b_rings[0])
    for ir in range(nr - 1):
        lim = ns if close_ring else ns - 1
        for j in range(lim):
            jn = (j + 1) % ns
            verts = (b_rings[ir][j], b_rings[ir][jn], b_rings[ir + 1][jn], b_rings[ir + 1][j])
            try:
                f = bm.faces.new(verts)
            except ValueError:
                continue
            f.smooth = smooth
            for lp, (ii, jj) in zip(f.loops, ((ir, j), (ir, jn), (ir + 1, jn), (ir + 1, j))):
                lp[uv_layer].uv = uv_fn(ii, jj, nr, ns)
    if cap_start and close_ring and ns >= 3:
        vc = bm.verts.new(sum((v.co for v in b_rings[0]), Vector()) / ns)
        for j in range(ns):
            jn = (j + 1) % ns
            try:
                f = bm.faces.new((vc, b_rings[0][jn], b_rings[0][j]))
            except ValueError:
                continue
            f.smooth = False
            for lp in f.loops:
                lp[uv_layer].uv = uv_fn(0, j, nr, ns)
    if cap_end and close_ring and ns >= 3:
        vc = bm.verts.new(sum((v.co for v in b_rings[-1]), Vector()) / ns)
        for j in range(ns):
            jn = (j + 1) % ns
            try:
                f = bm.faces.new((vc, b_rings[-1][j], b_rings[-1][jn]))
            except ValueError:
                continue
            f.smooth = False
            for lp in f.loops:
                lp[uv_layer].uv = uv_fn(nr - 1, j, nr, ns)


def _add_tube(bm, uv_layer, pts, radii, n_seg=32, uv_fn=None, cap_start=True, cap_end=True, smooth=True):
    if isinstance(radii, (int, float)):
        radii = [float(radii)] * len(pts)
    uv_fn = uv_fn or (lambda ir, j, nr, ns: tile_uv(0, 0, j / ns, ir / max(1, nr - 1)))
    rings = []
    prev_u = None
    for i, p in enumerate(pts):
        p = np.asarray(p, dtype=np.float64)
        if i == 0:
            t = np.asarray(pts[1], dtype=np.float64) - p
        elif i == len(pts) - 1:
            t = p - np.asarray(pts[-2], dtype=np.float64)
        else:
            t = np.asarray(pts[i + 1], dtype=np.float64) - np.asarray(pts[i - 1], dtype=np.float64)
        t /= max(1e-9, np.linalg.norm(t))
        if prev_u is None:
            ref = np.array([0.0, 1.0, 0.0]) if abs(t[1]) < 0.85 else np.array([1.0, 0.0, 0.0])
            u = np.cross(t, ref)
        else:
            u = prev_u - np.dot(prev_u, t) * t
            if np.linalg.norm(u) < 1e-6:
                ref = np.array([0.0, 1.0, 0.0]) if abs(t[1]) < 0.85 else np.array([1.0, 0.0, 0.0])
                u = np.cross(t, ref)
        u /= max(1e-9, np.linalg.norm(u))
        prev_u = u
        v = np.cross(t, u)
        r = radii[i]
        if isinstance(r, (tuple, list)):
            ru, rv = float(r[0]), float(r[1])
        else:
            ru = rv = float(r)
        rings.append([
            tuple(p + u * (math.cos(2 * math.pi * k / n_seg) * ru) + v * (math.sin(2 * math.pi * k / n_seg) * rv))
            for k in range(n_seg)
        ])
    _add_loft(bm, uv_layer, rings, uv_fn, cap_start=cap_start, cap_end=cap_end, smooth=smooth)


def _add_bevel_box(bm, uv_layer, center, size, uv_tile=(0, 0), bevel_w=0.004):
    """Box with clean beveled edges (never raw un-beveled primitive boxes)."""
    cx, cy, cz = center
    hx, hy, hz = size[0] * 0.5, size[1] * 0.5, size[2] * 0.5
    corners = [
        (cx - hx, cy - hy, cz - hz), (cx + hx, cy - hy, cz - hz),
        (cx + hx, cy + hy, cz - hz), (cx - hx, cy + hy, cz - hz),
        (cx - hx, cy - hy, cz + hz), (cx + hx, cy - hy, cz + hz),
        (cx + hx, cy + hy, cz + hz), (cx - hx, cy + hy, cz + hz),
    ]
    existing_faces = set(bm.faces)
    vs = [bm.verts.new(to_bl(p)) for p in corners]
    box_faces = []
    for idxs in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (1, 2, 6, 5), (3, 0, 4, 7)):
        f = bm.faces.new([vs[i] for i in idxs])
        f.smooth = False
        box_faces.append(f)
    if bevel_w > 0:
        edges = list({e for f in box_faces for e in f.edges})
        bw = min(bevel_w, min(size) * 0.28)
        bmesh.ops.bevel(bm, geom=edges, offset=bw, segments=2, profile=0.5, affect='EDGES')
    uvs = [tile_uv(uv_tile[0], uv_tile[1], u, v) for u, v in ((0.1, 0.1), (0.9, 0.1), (0.9, 0.9), (0.1, 0.9))]
    for f in bm.faces:
        if f in existing_faces:
            continue
        f.smooth = (f.calc_area() < (min(size) * min(size) * 0.18))
        for i, lp in enumerate(f.loops):
            lp[uv_layer].uv = uvs[i % 4]


def _add_rounded_prism(bm, uv_layer, p_start, p_end, half_w, half_h, corner_r, n_corner=8, uv_tile=(0, 1)):
    """Closed manifold rounded-rectangle prism along axis from p_start to p_end."""
    ps = np.asarray(p_start, dtype=np.float64)
    pe = np.asarray(p_end, dtype=np.float64)
    t = pe - ps
    t /= max(1e-9, np.linalg.norm(t))
    ref = np.array([0.0, 1.0, 0.0]) if abs(t[1]) < 0.85 else np.array([1.0, 0.0, 0.0])
    u = np.cross(t, ref)
    u /= max(1e-9, np.linalg.norm(u))
    v = np.cross(t, u)
    r = min(corner_r, half_w * 0.95, half_h * 0.95)
    pts2 = []
    centers = [
        (half_w - r, half_h - r, 0.0, math.pi * 0.5),
        (-(half_w - r), half_h - r, math.pi * 0.5, math.pi),
        (-(half_w - r), -(half_h - r), math.pi, math.pi * 1.5),
        (half_w - r, -(half_h - r), math.pi * 1.5, math.pi * 2.0),
    ]
    for cx2, cy2, a0, a1 in centers:
        for k in range(n_corner):
            a = a0 + (a1 - a0) * (k / n_corner)
            pts2.append((cx2 + r * math.cos(a), cy2 + r * math.sin(a)))
    rings = []
    for frac in (0.0, 0.5, 1.0):
        c = ps + (pe - ps) * frac
        rings.append([tuple(c + u * px + v * py) for (px, py) in pts2])
    _add_loft(bm, uv_layer, rings, lambda ir, j, nr, ns: tile_uv(uv_tile[0], uv_tile[1], j / ns, ir / max(1, nr - 1)),
              cap_start=True, cap_end=True, smooth=True)


def _finish_obj(bm, name, mat, role, grp="auto", tex_fn="", extra=None, smooth=True, sharp_deg=44):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    if sharp_deg is not None and sharp_deg < 179:
        mod = obj.modifiers.new("EdgeSplit", "EDGE_SPLIT")
        mod.split_angle = math.radians(sharp_deg)
    obj["os_name"] = name
    obj["os_rolle"] = role
    obj["os_gruppe"] = grp
    obj["os_tex"] = tex_fn
    obj["os_extra"] = json.dumps(extra or {})
    return obj


# ---------------- Lola T70 Mk3B Class-A Analytical Coachwork Surfaces (v5) ----------------
# Calibrated directly against 32605-32612 reference photos:
#   - 32607.jpg (side): continuous near-straight roofline-to-Kamm-tail buttress line (0.956 -> 0.914)
#   - 32608.jpg (front): taut low front fenders (0.678), wide flat hood, wide low chin mouth
#   - 32609.jpg (rear): wide flat Kamm tail (1.84 m wide), sunken center deck (0.834) between tall buttresses (0.916)

CURVE_HALF_W = [
    (-2.13, 0.914), (-1.90, 0.922), (-1.58, 0.932), (-1.23, 0.940),
    (-0.86, 0.916), (-0.54, 0.888), (-0.36, 0.870), (0.05, 0.862),
    (0.48, 0.874),  (0.84, 0.896),  (1.18, 0.912),  (1.48, 0.896),
    (1.74, 0.868),  (1.94, 0.824),  (2.06, 0.748),  (2.13, 0.610),
]

# Front & mid central hood/beltline height (rear uses dedicated sunken center + tall twin buttresses!)
CURVE_FRONT_CENTER_H = [
    (-0.50, 0.612), (0.00, 0.608),  (0.48, 0.596),  (0.70, 0.564),
    (0.94, 0.534),  (1.18, 0.494),  (1.46, 0.436),  (1.74, 0.358),
    (1.94, 0.278),  (2.06, 0.214),  (2.13, 0.168),
]

# Taut sculpted front fender crest & waist shoulder height (hugs 0.604 m front tire closely!)
CURVE_FRONT_FENDER_H = [
    (-0.50, 0.630), (-0.34, 0.618), (0.00, 0.608),  (0.40, 0.610),
    (0.66, 0.630),  (0.92, 0.664),  (1.18, 0.678),  (1.45, 0.638),
    (1.72, 0.538),  (1.92, 0.404),  (2.06, 0.278),  (2.13, 0.180),
]

# Continuous straight-flowing rear fastback buttress crest (32607.jpg gold standard!)
CURVE_BUTTRESS_H = [
    (-2.13, 0.916), (-2.01, 0.910), (-1.75, 0.918), (-1.45, 0.927),
    (-1.10, 0.937), (-0.72, 0.948), (-0.34, 0.958),
]

# Sunken flat central rear deck between the two tall buttresses (32609.jpg!)
CURVE_REAR_CENTER_H = [
    (-2.13, 0.834), (-1.70, 0.840), (-1.12, 0.848), (-0.34, 0.858),
]

# Outer rear fender deck shoulder (hugs 0.654 m rear tire, sweeps straight up to wide flat Kamm tail!)
CURVE_REAR_SHOULDER_H = [
    (-2.13, 0.896), (-1.92, 0.864), (-1.62, 0.808), (-1.23, 0.772),
    (-0.88, 0.752), (-0.58, 0.710), (-0.44, 0.652), (-0.34, 0.618),
]

CURVE_BOTTOM_Y = [
    (-2.13, 0.116), (-1.95, 0.110), (-1.65, 0.098), (-1.23, 0.094),
    (-0.40, 0.094), (0.50, 0.094),  (1.18, 0.094),  (1.80, 0.095),
    (2.04, 0.102),  (2.13, 0.146),
]


def _body_raw_upper(z_nom, u):
    """Evaluate raw upper-deck (x_abs, y) for u in [0.0 (top center) .. 0.48 (outer shoulder)]."""
    hw = _interp(CURVE_HALF_W, z_nom)
    f_flare = 0.015 * math.exp(-((z_nom - Z_FRONT_AXLE) / 0.34) ** 2)
    r_flare = 0.020 * math.exp(-((z_nom - Z_REAR_AXLE) / 0.38) ** 2)
    hw_eff = hw + f_flare + r_flare

    t = _clamp(u / 0.48, 0.0, 1.0)
    # Use smooth parameterization with gentle density around buttress inner wall (ax ~ 0.32..0.44)
    ax = math.sin(t * math.pi * 0.5) ** 0.88
    x_abs = ax * hw_eff

    yc_f = _interp(CURVE_FRONT_CENTER_H, z_nom)
    yf_f = _interp(CURVE_FRONT_FENDER_H, z_nom)
    y_but = _interp(CURVE_BUTTRESS_H, z_nom)
    y_rc = _interp(CURVE_REAR_CENTER_H, z_nom)
    y_rs = _interp(CURVE_REAR_SHOULDER_H, z_nom)

    # 1) Front nose & fenders profile (z > +0.50): wide flat-ish central hood + taut rounded pontoon fenders
    f_dom = math.exp(-((ax - 0.75) / 0.30) ** 2)
    f_base = _smoothstep(0.28, 0.72, ax)
    y_front = yc_f + (yf_f - yc_f) * (0.44 * f_base + 0.56 * f_dom)
    if ax > 0.85:
        tr = (ax - 0.85) / 0.15
        # Subtle outer fender roll-over (kept shallow over front wheel arch so arch cutout never breaks top!)
        y_front -= (0.024 + 0.026 * _smoothstep(2.02, 1.35, z_nom)) * (tr * tr)

    # 2) Cockpit door waist profile: sleek smooth flat-ish beltline shoulder
    y_mid = yc_f * (1.0 - 0.04 * ax * ax) + (yf_f - yc_f) * (ax ** 1.2)
    if ax > 0.82:
        tr = (ax - 0.82) / 0.18
        y_mid -= 0.052 * (tr * tr)

    # 3) Rear fastback clamshell profile (32609.jpg & 32607.jpg):
    #    - Center sunken flat channel (ax < 0.29): flat at y_rc (~0.834)
    #    - Crisp inner buttress wall (ax 0.29..0.38): climbs steeply to tall buttress crest y_but (~0.916..0.958)
    #    - Outer buttress & rear fender deck (ax 0.38..1.00):
    #        * Near Kamm tail (tail_k -> 1): wide flat horizontal outer deck (y_but -> y_rs = 0.896)
    #        * Mid-rear over wheel arch (tail_k -> 0): tall inner buttress ridge (ax 0.38..0.52) sweeping
    #          smoothly down over the sculpted rear fender haunch to y_rs (0.772)!
    tail_k = _smoothstep(-1.25, -2.06, z_nom)
    wall_up = _smoothstep(0.275, 0.385, ax)
    if ax <= 0.395:
        y_rear = y_rc + (y_but - y_rc) * wall_up
    else:
        # Distance outboard from inner buttress crest (0 at ax=0.395 -> 1 at ax=1.0)
        out_t = _clamp((ax - 0.395) / 0.605, 0.0, 1.0)
        # Forward of Kamm tail: hold flat buttress crest slightly wider (~ax 0.48), then drop gracefully onto rear haunch
        drop_fwd = _smoothstep(0.06, 0.88, out_t) ** 1.15
        # At Kamm tail: very gentle nearly flat horizontal outer deck (just 2 cm crown across 55 cm!)
        drop_tail = out_t ** 1.25
        drop_blend = drop_fwd * (1.0 - tail_k) + drop_tail * tail_k
        y_rear = y_but * (1.0 - drop_blend) + y_rs * drop_blend
        # Subtle muscular haunch crown over rear wheel center
        haunch_swell = 0.018 * (1.0 - tail_k) * math.exp(-((ax - 0.78) / 0.20) ** 2) * math.exp(-((z_nom - Z_REAR_AXLE) / 0.45) ** 2)
        y_rear += haunch_swell
        # Outer edge roll-over: smooth over rear wheel, razor-crisp at Kamm tail corner
        if ax > 0.87:
            tr = (ax - 0.87) / 0.13
            y_rear -= (0.044 * (1.0 - 0.84 * tail_k)) * (tr * tr)

    # Slanted B-pillar blend boundary:
    # Inner buttress spine (ax <= 0.50) begins flush behind roof at z = -0.34!
    # Outer flank (ax -> 1.00) begins behind slanted B-pillar at z = -0.47!
    z_bp = -0.335 - 0.135 * _smoothstep(0.46, 0.92, ax)
    w_rear = _smoothstep(z_bp + 0.025, z_bp - 0.115, z_nom)
    w_front = _smoothstep(0.44, 0.92, z_nom)
    w_mid = max(0.0, 1.0 - w_front - w_rear)
    y = w_front * y_front + w_mid * y_mid + w_rear * y_rear
    return x_abs, y


def _body_surface_point(z_nom, s_ring):
    """Evaluate exact Class-A outer body surface point (x, y, z) in OmegaSim coords."""
    if s_ring <= 0.5:
        sx = 1.0
        u = s_ring * 2.0  # 0 (top center) -> 1 (bottom center)
    else:
        sx = -1.0
        u = (1.0 - s_ring) * 2.0

    yb = _interp(CURVE_BOTTOM_Y, z_nom)

    if u <= 0.48:
        x_abs, y = _body_raw_upper(z_nom, u)
    elif u <= 0.80:
        t = (u - 0.48) / 0.32
        x_top, y_top = _body_raw_upper(z_nom, 0.48)
        ang = t * math.pi * 0.5
        y = y_top * (1.0 - (math.sin(ang) ** 1.15)) + yb * (math.sin(ang) ** 1.15)
        door_k = _smoothstep(-0.78, -0.34, z_nom) * (1.0 - _smoothstep(0.55, 0.95, z_nom))
        tuck = (0.088 + 0.044 * door_k) * (t ** 2.05)
        bulge = 0.016 * math.sin(t * math.pi)
        x_abs = max(0.05, x_top + bulge - tuck)
    else:
        t = (u - 0.80) / 0.20
        x_top, _ = _body_raw_upper(z_nom, 0.48)
        door_k = _smoothstep(-0.78, -0.34, z_nom) * (1.0 - _smoothstep(0.55, 0.95, z_nom))
        x_bot = max(0.05, x_top - (0.088 + 0.044 * door_k))
        x_abs = x_bot * (1.0 - t)
        y = yb

    # ---- Signature Feature 1: Crisp Diagonal Rear Fender Aero Slash (32607.jpg & 32610.jpg!) ----
    # Sweeps straight from behind upper rear wheel arch (z=-1.46, y=0.56) up to Kamm tail outer corner (z=-2.13, y=0.895).
    if z_nom < -1.42 and u > 0.38 and u < 0.88:
        k_z = _smoothstep(-1.42, -2.10, z_nom)
        y_crease = 0.56 + 0.330 * k_z
        dy_c = y - y_crease
        side_mask = _smoothstep(0.38, 0.50, u) * (1.0 - _smoothstep(0.78, 0.88, u))
        if dy_c < 0.0:
            # Crisp inward-angled lower rear quarter face below the diagonal slash!
            under_t = _clamp(-dy_c / 0.34, 0.0, 1.0)
            tuck_rear = (0.115 * k_z) * (under_t ** 0.82)
            x_abs = max(0.20, x_abs - tuck_rear * side_mask)
        # Sharp narrow diagonal highlight ridge catching side sunlight
        ridge_mask = math.exp(-((dy_c) / 0.036) ** 2) * k_z * _smoothstep(0.40, 0.50, u) * (1.0 - _smoothstep(0.64, 0.76, u))
        x_abs += 0.020 * ridge_mask
        y += 0.008 * ridge_mask

    # ---- Signature Feature 2: Rearward-Raked Kamm Tail Slant & Rounded Sleek Nose Tip Planform ----
    z_out = z_nom
    if z_nom < -1.58:
        kt = _smoothstep(-1.58, -2.13, z_nom)
        y_frac = _clamp((y - 0.11) / 0.78, 0.0, 1.0)
        # Clean subtle forward slant at lower rear valance (~15 cm forward at bottom vs crisp top edge)
        z_out += kt * 0.155 * ((1.0 - y_frac) ** 1.18)
        z_out += kt * 0.022 * ((x_abs / 0.92) ** 3.0)

    if z_nom > 1.52:
        kf = _smoothstep(1.52, 2.13, z_nom)
        z_out -= kf * 0.175 * ((x_abs / 0.90) ** 2.35)

    return (sx * x_abs, y, z_out)


def _build_master_shell_bmesh(nz=124, ns=96):
    """Build 100% closed, manifold, smooth Class-A outer body shell bmesh."""
    bm = bmesh.new()
    bm.loops.layers.uv.new("UVMap")

    zs = sorted(set(
        list(np.linspace(Z_TAIL, Z_NOSE, nz)) +
        [-2.10, -2.02, -1.90, -1.75, -1.56, -1.42, -1.12, -0.74, -0.48, -0.40, -0.35, -0.32,
         0.56, 0.70, 1.00, 1.28, 1.54, 1.78, 1.94, 2.05, 2.09, 2.115]
    ))

    rings = [[_body_surface_point(z_nom, k / ns) for k in range(ns)] for z_nom in zs]
    b_rings = [[bm.verts.new(to_bl(p)) for p in r] for r in rings]
    nr = len(b_rings)
    for ir in range(nr - 1):
        for j in range(ns):
            jn = (j + 1) % ns
            f = bm.faces.new((b_rings[ir][j], b_rings[ir][jn], b_rings[ir + 1][jn], b_rings[ir + 1][j]))
            f.smooth = True

    # Smooth rounded multi-ring cap on front nose tip
    nose_ring = rings[-1]
    c_nose = np.mean(nose_ring, axis=0)
    nose_tip = (0.0, 0.160, Z_NOSE + 0.022)
    prev_b = b_rings[-1]
    for frac_r, frac_z in ((0.65, 0.55), (0.30, 0.88)):
        mid_b = []
        for p in nose_ring:
            px = p[0] * frac_r
            py = c_nose[1] + (p[1] - c_nose[1]) * frac_r
            pz = p[2] + (nose_tip[2] - p[2]) * frac_z
            mid_b.append(bm.verts.new(to_bl((px, py, pz))))
        for j in range(ns):
            jn = (j + 1) % ns
            f = bm.faces.new((prev_b[j], prev_b[jn], mid_b[jn], mid_b[j]))
            f.smooth = True
        prev_b = mid_b
    v_tip = bm.verts.new(to_bl(nose_tip))
    for j in range(ns):
        jn = (j + 1) % ns
        f = bm.faces.new((prev_b[j], prev_b[jn], v_tip))
        f.smooth = True

    # Crisp flat recessed Kamm tail closing cap (multi-ring for clean booleans!)
    tail_ring = rings[0]
    c_tail = np.mean(tail_ring, axis=0)
    prev_t = b_rings[0]
    for frac_r in (0.72, 0.40):
        mid_t = []
        for p in tail_ring:
            px = p[0] * frac_r
            py = c_tail[1] + (p[1] - c_tail[1]) * frac_r
            y_frac = _clamp((py - 0.11) / 0.78, 0.0, 1.0)
            pz = Z_TAIL + 0.155 * ((1.0 - y_frac) ** 1.18)
            mid_t.append(bm.verts.new(to_bl((px, py, pz))))
        for j in range(ns):
            jn = (j + 1) % ns
            f = bm.faces.new((prev_t[jn], prev_t[j], mid_t[j], mid_t[jn]))
            f.smooth = False
        prev_t = mid_t
    v_tc = bm.verts.new(to_bl((0.0, c_tail[1], Z_TAIL + 0.080)))
    for j in range(ns):
        jn = (j + 1) % ns
        f = bm.faces.new((prev_t[jn], prev_t[j], v_tc))
        f.smooth = False

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


# ---------------- Exact Sleek Low Teardrop Canopy with Slanted B-Pillar (v5) ----------------

def canopy_pt(s_z, s_ang, offset=0.0):
    """Unified sleek low teardrop greenhouse surface matching 32607.jpg & 32608.jpg!

    s_z in [0.0 (slanted B-pillar rear edge) .. 1.0 (front windshield base z=+0.69)]
    s_ang in [-1.0 (right beltline) .. 0.0 (roof center) .. +1.0 (left beltline)]
    """
    # Centerline silhouette: ultra-low sleek roof (~0.968 m), long raked teardrop windshield!
    z_top_curve = [
        (0.00, -0.34), (0.24, -0.14), (0.48, 0.07), (0.60, 0.19),
        (0.78, 0.40),  (0.91, 0.56),  (1.00, 0.69),
    ]
    y_top_curve = [
        (0.00, 0.964), (0.24, 0.970), (0.48, 0.958), (0.60, 0.922),
        (0.78, 0.784), (0.91, 0.668), (1.00, 0.576),
    ]
    zc = _interp(z_top_curve, s_z)
    yc = _interp(y_top_curve, s_z)

    # Beltline half-width along cockpit (~0.585 m) tapering gently at front cowl
    hw_base = 0.590 - 0.038 * _smoothstep(0.55, 1.0, s_z)
    y_base = 0.608 - 0.025 * _smoothstep(0.60, 1.0, s_z)

    ang = abs(s_ang)
    sx = 1.0 if s_ang >= 0.0 else -1.0

    # Sleek low dome cross-section meeting outer buttress crests seamlessly at ang ~ 0.52 (|x| ~ 0.39 m)
    x_abs = hw_base * (math.sin(ang * math.pi * 0.5) ** 0.78)
    y_drop = (yc - y_base) * ((1.0 - math.cos(ang * math.pi * 0.5)) ** 1.32)
    y = yc - y_drop

    # 1) Wrap-around teardrop front windshield sweep (forward zone s_z > 0.45)
    wrap_front = _smoothstep(0.45, 1.0, s_z) * (0.23 * (ang ** 1.85))
    # 2) Signature SLANTED B-PILLAR (~22 deg rake -> trapezoidal side window, wider at bottom sill! 32607/32605/32610!)
    #    At s_z = 0.0: roof edge (ang <= 0.52) sits at z = -0.34, slanting rearward to z = -0.47 at beltline (ang = 1.0)!
    slant_rear = (1.0 - _smoothstep(0.0, 0.42, s_z)) * (0.132 * _smoothstep(0.48, 1.0, ang))
    z = zc - wrap_front - slant_rear

    if abs(offset) > 1e-6:
        nx = sx * math.sin(ang * math.pi * 0.5) * 0.85
        ny = math.cos(ang * math.pi * 0.5) * 0.95
        nz = 0.35 * _smoothstep(0.52, 0.90, s_z)
        nl = math.sqrt(nx * nx + ny * ny + nz * nz) + 1e-9
        x_abs += abs(offset * nx / nl) * (1.0 if offset > 0 else -1.0)
        y += offset * ny / nl
        z += offset * nz / nl

    return (sx * x_abs, y, z)


def _add_canopy_shell_patch(bm, uv_layer, sz_vals, sa_vals, thick=0.022, uv_fn=None):
    """Build solid two-sided thick panel directly on canopy_pt() surface."""
    outer = [[canopy_pt(sz, sa, offset=0.0) for sa in sa_vals] for sz in sz_vals]
    inner = [[canopy_pt(sz, sa, offset=-thick) for sa in sa_vals] for sz in sz_vals]
    nr, nc = len(sz_vals), len(sa_vals)
    vo = [[bm.verts.new(to_bl(p)) for p in r] for r in outer]
    vi = [[bm.verts.new(to_bl(p)) for p in r] for r in inner]

    def _set_uv(f, pts):
        if uv_fn is not None:
            for lp, uvc in zip(f.loops, pts):
                lp[uv_layer].uv = uv_fn(uvc[0], uvc[1])

    for r in range(nr - 1):
        for c in range(nc - 1):
            f = bm.faces.new((vo[r][c], vo[r][c + 1], vo[r + 1][c + 1], vo[r + 1][c]))
            f.smooth = True
            _set_uv(f, ((r / (nr - 1), c / (nc - 1)), (r / (nr - 1), (c + 1) / (nc - 1)),
                        ((r + 1) / (nr - 1), (c + 1) / (nc - 1)), ((r + 1) / (nr - 1), c / (nc - 1))))
    for r in range(nr - 1):
        for c in range(nc - 1):
            f = bm.faces.new((vi[r][c], vi[r + 1][c], vi[r + 1][c + 1], vi[r][c + 1]))
            f.smooth = True
            _set_uv(f, ((r / (nr - 1), c / (nc - 1)), ((r + 1) / (nr - 1), c / (nc - 1)),
                        ((r + 1) / (nr - 1), (c + 1) / (nc - 1)), (r / (nr - 1), (c + 1) / (nc - 1))))
    for c in range(nc - 1):
        f1 = bm.faces.new((vo[0][c], vi[0][c], vi[0][c + 1], vo[0][c + 1]))
        f2 = bm.faces.new((vo[-1][c], vo[-1][c + 1], vi[-1][c + 1], vi[-1][c]))
        for f in (f1, f2):
            f.smooth = False
            _set_uv(f, ((0.5, 0.5),) * 4)
    for r in range(nr - 1):
        f1 = bm.faces.new((vo[r][0], vo[r + 1][0], vi[r + 1][0], vi[r][0]))
        f2 = bm.faces.new((vo[r][-1], vi[r][-1], vi[r + 1][-1], vo[r + 1][-1]))
        for f in (f1, f2):
            f.smooth = False
            _set_uv(f, ((0.5, 0.5),) * 4)


# ---------------- Sleek Narrow-Elongated Teardrop Headlight Bay Contour (v5) ----------------

def _teardrop_contour_xz(sx, t_ang):
    """Sleek narrow-elongated teardrop contour along outer front fender corner (32608 & 32605!).

    Spans z in [1.54 .. 2.04] along outer fender crest (x_ctr ~ 0.688 -> 0.654),
    narrow half-width 0.104 tapering smoothly to 0.074 at nose tip so central hood stays wide & clean!
    """
    c = math.cos(t_ang)
    s = math.sin(t_ang)
    z = 1.79 + 0.250 * c
    frac_fwd = (c + 1.0) * 0.5
    w_half = 0.104 * (1.0 - 0.28 * (frac_fwd ** 1.25))
    x_ctr = 0.688 - 0.034 * frac_fwd
    x = sx * (x_ctr + w_half * s)
    return (x, z)


def _eval_fender_y_top(x_abs, z_world, bvh_ref=None):
    """Exact outer upper surface height y(x_abs, z_world) via BVH raycast on uncut Class-A shell."""
    if bvh_ref is not None:
        orig = to_bl((x_abs, 1.50, z_world))
        loc, nrm, idx, dist = bvh_ref.ray_cast(orig, Vector((0.0, 0.0, -1.0)), 1.50)
        if loc is not None:
            return float(loc.z)
    z_nom = z_world
    for _ in range(3):
        kf = _smoothstep(1.52, 2.13, z_nom)
        z_est = z_nom - kf * 0.175 * ((x_abs / 0.90) ** 2.35)
        z_nom += (z_world - z_est)
    z_nom = _clamp(z_nom, Z_TAIL, Z_NOSE)
    lo, hi = 0.0, 0.24
    for _ in range(14):
        mid = 0.5 * (lo + hi)
        px, _, _ = _body_surface_point(z_nom, mid)
        if px < x_abs:
            lo = mid
        else:
            hi = mid
    _, py, _ = _body_surface_point(z_nom, 0.5 * (lo + hi))
    return py


# ---------------- Exact Manifold Boolean Cutter Builder (v5) ----------------

def _make_cutter_obj(name, bm):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def _round_quad_2d(pts_4, r_c=0.025, n_sub=4):
    """Round the 4 corners of a 3D quad loop cleanly."""
    out = []
    for i in range(4):
        p_prev = np.array(pts_4[(i - 1) % 4], dtype=np.float64)
        p_cur = np.array(pts_4[i], dtype=np.float64)
        p_next = np.array(pts_4[(i + 1) % 4], dtype=np.float64)
        d1 = p_prev - p_cur; d1 /= max(1e-6, np.linalg.norm(d1))
        d2 = p_next - p_cur; d2 /= max(1e-6, np.linalg.norm(d2))
        a = p_cur + d1 * r_c
        b = p_cur + d2 * r_c
        for k in range(n_sub + 1):
            t = k / float(n_sub)
            pt = (1 - t) ** 2 * a + 2 * (1 - t) * t * p_cur + t ** 2 * b
            out.append(tuple(pt))
    return out


def _build_all_cutters(bvh_ref=None):
    """Build ordered list of 100% manifold, mutually non-overlapping Boolean cutter meshes."""
    cutters = []

    # 1. Four Wheel Arch Stadium-Top Cutters (48-seg ultra-smooth circular arches!)
    bm_wh = bmesh.new()
    uv_wh = bm_wh.loops.layers.uv.new("UVMap")
    for sx in (1.0, -1.0):
        for az, ya, ar, x_in, is_front in (
            (Z_FRONT_AXLE, FRONT_R, FRONT_R + 0.032, 0.60, True),
            (Z_REAR_AXLE, REAR_R, REAR_R + 0.036, 0.39, False),
        ):
            prof = []
            n_arc = 48
            for k in range(n_arc + 1):
                ang = math.pi * k / n_arc
                prof.append((ya + ar * math.sin(ang), az + ar * math.cos(ang)))
            prof.append((-0.05, az - ar * 0.96))
            prof.append((-0.05, az + ar * 0.96))
            if is_front:
                rings = []
                for xr in (x_in, 0.65, 0.70, 0.76, 1.18):
                    ring = []
                    for (py, pz) in prof:
                        if xr <= 0.70 and py > ya:
                            y_cap = _eval_fender_y_top(xr, pz, bvh_ref=bvh_ref) - 0.020
                            py = max(ya - 0.01, min(py, y_cap))
                        ring.append((sx * xr, py, pz))
                    rings.append(ring)
            else:
                rings = [
                    [(sx * x_in, py, pz) for (py, pz) in prof],
                    [(sx * 1.18, py, pz) for (py, pz) in prof],
                ]
            _add_loft(bm_wh, uv_wh, rings, lambda ir, j, nr, ns: (0.5, 0.5), cap_start=True, cap_end=True)
    cutters.append(_make_cutter_obj("_Cut_Arches", bm_wh))

    # 2. WIDE, LOW, ORGANICALLY ROUNDED Front Chin Radiator Mouth (32608 & 32605!)
    bm_rad = bmesh.new()
    uv_rad = bm_rad.loops.layers.uv.new("UVMap")
    _add_rounded_prism(bm_rad, uv_rad, (0.0, 0.164, 1.72), (0.0, 0.160, 2.34),
                       half_w=0.560, half_h=0.046, corner_r=0.038, n_corner=10)
    cutters.append(_make_cutter_obj("_Cut_NoseMouth", bm_rad))

    # 3. Signature Recessed Rectangular Central Hood Radiator Extractor Duct (32608, 32605, 32610, 32612!)
    #    Clean crisp rectangular pocket directly ahead of windshield base (|x| <= 0.325, z in [0.72 .. 1.29])
    #    Deep front drop at z=1.29 (~8 cm below hood), ramping smoothly back up toward windshield base z=0.72!
    bm_hv = bmesh.new()
    uv_hv = bm_hv.loops.layers.uv.new("UVMap")
    hv_hw = 0.325
    hv_r = 0.028
    # Build 2D rounded-rectangle planform in (x, z), extruded smoothly from sloped recessed floor up above hood
    hv_plan = _round_quad_2d([
        (-hv_hw, 0.0, 0.73), (hv_hw, 0.0, 0.73),
        (hv_hw, 0.0, 1.29), (-hv_hw, 0.0, 1.29),
    ], r_c=hv_r, n_sub=5)
    hv_bot, hv_mid, hv_top = [], [], []
    for (px, _, pz) in hv_plan:
        # Sloped exit floor: deep dark slot at front (z=1.29 -> y=0.395), ramping gently up toward windshield (z=0.73 -> y=0.525)
        t_z = _clamp((pz - 0.73) / (1.29 - 0.73), 0.0, 1.0)
        y_fl = 0.528 - 0.135 * (t_z ** 0.85)
        # Taper floor slightly inward so side walls have subtle automotive draft angle
        px_in = px * 0.96
        hv_bot.append((px_in, y_fl, pz))
        hv_mid.append((px, y_fl + 0.14, pz))
        hv_top.append((px, 0.85, pz))
    _add_loft(bm_hv, uv_hv, [hv_bot, hv_mid, hv_top], lambda ir, j, nr, ns: (0.5, 0.5), cap_start=True, cap_end=True)
    cutters.append(_make_cutter_obj("_Cut_HoodExtractor", bm_hv))

    # 4. Left & Right Sleek Narrow-Elongated Teardrop Headlight Cavities (32608 & 32605!)
    bm_hl = bmesh.new()
    uv_hl = bm_hl.loops.layers.uv.new("UVMap")
    n_td = 48
    for sx in (1.0, -1.0):
        contour = [_teardrop_contour_xz(sx, 2.0 * math.pi * k / n_td) for k in range(n_td)]
        r_bot, r_mid, r_top = [], [], []
        for (px, pz) in contour:
            yf = _eval_fender_y_top(abs(px), pz, bvh_ref=bvh_ref)
            cx_t = sx * (0.688 - 0.034 * _clamp((pz - 1.54) / 0.50, 0.0, 1.0))
            cz_t = 1.79
            px_in = cx_t + (px - cx_t) * 0.87
            pz_in = cz_t + (pz - cz_t) * 0.90
            y_floor = max(0.175, yf - 0.148)
            r_bot.append((px_in, y_floor, pz_in))
            r_mid.append((px, yf + 0.006, pz))
            r_top.append((px, yf + 0.22, pz))
        _add_loft(bm_hl, uv_hl, [r_bot, r_mid, r_top], lambda ir, j, nr, ns: (0.5, 0.5), cap_start=True, cap_end=True)
    cutters.append(_make_cutter_obj("_Cut_Headlights", bm_hl))

    # 5. Cockpit Open Interior Cutout (cleanly bounded ahead of slanted B-pillar!)
    bm_ck = bmesh.new()
    uv_ck = bm_ck.loops.layers.uv.new("UVMap")
    ck_pts = []
    for a in np.linspace(-1.0, 1.0, 18):
        p = canopy_pt(0.98, a, offset=-0.025)
        ck_pts.append((p[0], p[2]))
    # Rear edge stays cleanly ahead of rear buttress inner bulkhead
    ck_pts.append((0.550, -0.44))
    ck_pts.append((0.330, -0.34))
    ck_pts.append((-0.330, -0.34))
    ck_pts.append((-0.550, -0.44))
    rings_ck = [
        [(x, 0.18, z) for (x, z) in ck_pts],
        [(x, 1.06, z) for (x, z) in ck_pts],
    ]
    _add_loft(bm_ck, uv_ck, rings_ck, lambda ir, j, nr, ns: (0.5, 0.5), cap_start=True, cap_end=True)
    cutters.append(_make_cutter_obj("_Cut_Cockpit", bm_ck))

    # 6. Deep Open Central V8 Engine Bay Channel for 8 Chrome Velocity Stacks (32609, 32610, 32611, 32612!)
    #    Positioned directly behind rear cabin bulkhead (z in [-1.09 .. -0.36], |x| <= 0.285), carved down to y = 0.625!
    bm_eng = bmesh.new()
    uv_eng = bm_eng.loops.layers.uv.new("UVMap")
    eng_plan = _round_quad_2d([
        (-0.285, 0.0, -1.09), (0.285, 0.0, -1.09),
        (0.285, 0.0, -0.365), (-0.285, 0.0, -0.365),
    ], r_c=0.024, n_sub=4)
    eng_bot = [(px * 0.97, 0.625, pz) for (px, _, pz) in eng_plan]
    eng_mid = [(px, 0.85, pz) for (px, _, pz) in eng_plan]
    eng_top = [(px * 1.02, 1.12, pz) for (px, _, pz) in eng_plan]
    _add_loft(bm_eng, uv_eng, [eng_bot, eng_mid, eng_top], lambda ir, j, nr, ns: (0.5, 0.5), cap_start=True, cap_end=True)
    cutters.append(_make_cutter_obj("_Cut_EngineBay", bm_eng))

    # 7. Compact Sleek Sculpted Side Air Intake Scoops Tucked Behind Doors (32605, 32607, 32610!)
    bm_si = bmesh.new()
    uv_si = bm_si.loops.layers.uv.new("UVMap")
    for sx in (1.0, -1.0):
        # Compact curved teardrop/D-shaped scoop tucked tightly behind slanted door line (z=-0.47 .. -0.71)
        r0 = [
            (sx * 0.96, 0.568, -0.465), (sx * 0.96, 0.692, -0.465),
            (sx * 0.72, 0.692, -0.495), (sx * 0.72, 0.568, -0.495),
        ]
        r1 = [
            (sx * 0.90, 0.585, -0.705), (sx * 0.90, 0.675, -0.705),
            (sx * 0.66, 0.675, -0.720), (sx * 0.66, 0.585, -0.720),
        ]
        _add_loft(bm_si, uv_si, [_round_quad_2d(r0, 0.032, 4), _round_quad_2d(r1, 0.024, 4)],
                  lambda ir, j, nr, ns: (0.5, 0.5), cap_start=True, cap_end=True)
    cutters.append(_make_cutter_obj("_Cut_SideIntakes", bm_si))

    # 8. Sleek Tapered Upper Rear-Deck Teardrop/NACA Cooling Scoops (32609, 32610, 32612!)
    bm_naca = bmesh.new()
    uv_naca = bm_naca.loops.layers.uv.new("UVMap")
    for sx in (1.0, -1.0):
        # Subtle sleek teardrop-NACA recess on outer buttress slope (|x| ~ 0.54..0.64, z = -0.80 .. -1.16)
        nr0 = [(sx * 0.575, 0.855, -0.80), (sx * 0.615, 0.855, -0.80),
               (sx * 0.615, 0.98, -0.80), (sx * 0.575, 0.98, -0.80)]
        nr1 = [(sx * 0.535, 0.790, -1.14), (sx * 0.645, 0.790, -1.14),
               (sx * 0.645, 0.98, -1.14), (sx * 0.535, 0.98, -1.14)]
        _add_loft(bm_naca, uv_naca, [nr0, nr1], lambda ir, j, nr, ns: (0.5, 0.5), cap_start=True, cap_end=True)
    cutters.append(_make_cutter_obj("_Cut_NACA", bm_naca))

    # 9a. Wide Authentic Kamm Tail Main Bays: Wide Central Transaxle Grille Bay + Outer Taillight Pods (32609.jpg!)
    bm_kt1 = bmesh.new()
    uv_kt1 = bm_kt1.loops.layers.uv.new("UVMap")
    _add_rounded_prism(bm_kt1, uv_kt1, (0.0, 0.535, -2.38), (0.0, 0.535, -1.66),
                       half_w=0.435, half_h=0.185, corner_r=0.022, n_corner=8)
    for sx in (1.0, -1.0):
        _add_rounded_prism(bm_kt1, uv_kt1, (sx * 0.652, 0.540, -2.38), (sx * 0.652, 0.540, -1.94),
                           half_w=0.155, half_h=0.175, corner_r=0.032, n_corner=8)
    cutters.append(_make_cutter_obj("_Cut_KammMain", bm_kt1))

    # 9b. Deeper Rounded-Rectangle Lower Brake-Cooling Vents Inside Taillight Pods (32609.jpg!)
    bm_kt2 = bmesh.new()
    uv_kt2 = bm_kt2.loops.layers.uv.new("UVMap")
    for sx in (1.0, -1.0):
        _add_rounded_prism(bm_kt2, uv_kt2, (sx * 0.652, 0.460, -2.38), (sx * 0.652, 0.460, -1.78),
                           half_w=0.122, half_h=0.072, corner_r=0.024, n_corner=6)
    cutters.append(_make_cutter_obj("_Cut_BrakeVents", bm_kt2))

    # 9c. Lower Rear Valance Cutout: Open Center Exhaust/Jacking Arch + Recessed Dark Lower Side Valance Bays (32609.jpg!)
    bm_kt3 = bmesh.new()
    uv_kt3 = bm_kt3.loops.layers.uv.new("UVMap")
    # Center open lower bay for twin exhausts, jacking bar & tow loop
    _add_rounded_prism(bm_kt3, uv_kt3, (0.0, 0.165, -2.34), (0.0, 0.165, -1.74),
                       half_w=0.335, half_h=0.140, corner_r=0.022, n_corner=6)
    # Recessed lower valance pockets left & right (dark valance inserts with 4 holes per side sit cleanly inside!)
    for sx in (1.0, -1.0):
        _add_rounded_prism(bm_kt3, uv_kt3, (sx * 0.560, 0.178, -2.32), (sx * 0.560, 0.178, -1.80),
                           half_w=0.205, half_h=0.068, corner_r=0.022, n_corner=6)
    cutters.append(_make_cutter_obj("_Cut_LowerValance", bm_kt3))

    return cutters


# ---------------- Build Complete Lola T70 Mk3B (v5) ----------------

def build_lolat70(mats, tex_files):
    objs = []

    # =========================================================================
    # 1. KAROSSERIE: Master Class-A Body + Exact Booleans + Normal Transfer
    #    + Sleek Canopy Frame + Slanted B-Pillar + Painted Bullet Wing Mirrors
    # =========================================================================
    bm_master = _build_master_shell_bmesh(nz=124, ns=96)
    me_ref = bpy.data.meshes.new("_Master_Normal_Ref")
    bm_master.to_mesh(me_ref)
    obj_ref = bpy.data.objects.new("_Master_Normal_Ref", me_ref)
    bpy.context.scene.collection.objects.link(obj_ref)
    for p in me_ref.polygons:
        p.use_smooth = True

    bvh_ref = BVHTree.FromObject(obj_ref, bpy.context.evaluated_depsgraph_get())

    me_body = bpy.data.meshes.new("Karosserie_Work")
    bm_master.to_mesh(me_body)
    bm_master.free()
    obj_body = bpy.data.objects.new("Karosserie_Work", me_body)
    bpy.context.scene.collection.objects.link(obj_body)
    for p in me_body.polygons:
        p.use_smooth = True

    cutters = _build_all_cutters(bvh_ref=bvh_ref)
    for cut_obj in cutters:
        bm_mod = obj_body.modifiers.new(f"Bool_{cut_obj.name}", "BOOLEAN")
        bm_mod.operation = "DIFFERENCE"
        bm_mod.object = cut_obj
        bm_mod.solver = "MANIFOLD"

    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_body = obj_body.evaluated_get(depsgraph)
    me_cut = bpy.data.meshes.new("Karosserie_Cut")
    bm_cut = bmesh.new()
    bm_cut.from_mesh(eval_body.to_mesh())
    eval_body.to_mesh_clear()

    bpy.data.objects.remove(obj_body, do_unlink=True)
    bpy.data.meshes.remove(me_body, do_unlink=True)
    for cut_obj in cutters:
        m_tmp = cut_obj.data
        bpy.data.objects.remove(cut_obj, do_unlink=True)
        bpy.data.meshes.remove(m_tmp, do_unlink=True)

    bmesh.ops.remove_doubles(bm_cut, verts=bm_cut.verts, dist=0.0005)
    bmesh.ops.recalc_face_normals(bm_cut, faces=bm_cut.faces)

    uv_cut = bm_cut.loops.layers.uv.verify()
    swatch_faces = set()

    # a) Sleek Low Gullwing Roof Cap (s_z in [0.00 .. 0.60], s_ang in [-0.54 .. +0.54])
    _add_canopy_shell_patch(
        bm_cut, uv_cut,
        sz_vals=np.linspace(0.00, 0.600, 16),
        sa_vals=np.linspace(-0.540, 0.540, 22),
        thick=0.022,
    )

    # b) Slender Flush Swept A-Pillars & Slanted Trapezoidal B-Pillars (22 deg rake!)
    for sx in (1.0, -1.0):
        # Swept A-pillar
        sa_a = np.linspace(0.535, 0.625, 4) if sx > 0 else np.linspace(-0.625, -0.535, 4)
        _add_canopy_shell_patch(
            bm_cut, uv_cut,
            sz_vals=np.linspace(0.56, 1.02, 14),
            sa_vals=sa_a,
            thick=0.024,
        )
        # Slanted B-pillar post (s_z in [-0.03 .. +0.06], flowing directly into buttress flank!)
        sa_b = np.linspace(0.515, 1.03, 14) if sx > 0 else np.linspace(-1.03, -0.515, 14)
        _add_canopy_shell_patch(
            bm_cut, uv_cut,
            sz_vals=np.linspace(-0.03, 0.060, 5),
            sa_vals=sa_b,
            thick=0.036,
        )

    # c) Rear Roof Header & Upper Bulkhead Frame Framing the Recessed Rear Cabin Window (32609.jpg!)
    #    Leaves a clean horizontal window aperture (|x| < 0.27, y in [0.77..0.92]) looking from engine bay into cabin!
    hdr_top = [canopy_pt(0.0, sa, offset=-0.001) for sa in np.linspace(-0.54, 0.54, 22)]
    hdr_mid = [(p[0], p[1] - 0.042, p[2] - 0.015) for p in hdr_top]
    hdr_in_m = [(p[0], p[1] - 0.042, p[2] + 0.028) for p in hdr_top]
    hdr_in_t = [(p[0], p[1] - 0.016, p[2] + 0.028) for p in hdr_top]
    _add_loft(bm_cut, uv_cut, [hdr_top, hdr_mid, hdr_in_m, hdr_in_t],
              lambda ir, j, nr, ns: (0.5, 0.5), cap_start=True, cap_end=True, close_ring=False)

    # d) Smooth Painted Buttress-to-Roof Transition Fairing Wedges (eliminates any micro-step behind slanted B-pillar!)
    for sx in (1.0, -1.0):
        fair_rings = []
        for s_frac in np.linspace(0.0, 1.0, 10):
            sa = sx * (0.48 + 0.50 * s_frac)
            p_front = canopy_pt(0.00, sa, offset=-0.002)
            # Bridge cleanly backward 10 cm into the buttress leading edge
            p_back = (p_front[0] + sx * (0.018 * s_frac), p_front[1] - 0.006 * s_frac, p_front[2] - 0.11)
            p_in_b = (p_back[0] - sx * 0.045, p_back[1] - 0.038, p_back[2])
            p_in_f = (p_front[0] - sx * 0.035, p_front[1] - 0.035, p_front[2] + 0.01)
            fair_rings.append([p_front, p_back, p_in_b, p_in_f])
        _add_loft(bm_cut, uv_cut, fair_rings, lambda ir, j, nr, ns: (0.5, 0.5),
                  cap_start=True, cap_end=True, smooth=True)

    # e) BODY-COLORED Streamlined Bullet Wing Mirrors perched low on front fender crests (32605.jpg!)
    #    Marked as swatch_faces so they ALWAYS render in pure solid body paint (green on Piper, red on Rot, BRG on BRG!)
    faces_before_mirrors = set(bm_cut.faces)
    mirror_glass_centers = []
    for sx in (1.0, -1.0):
        mx = sx * 0.675
        mz = 0.870
        my_base = _eval_fender_y_top(abs(mx), mz, bvh_ref=bvh_ref) - 0.006
        # Compact streamlined mounting plinth
        _add_tube(bm_cut, uv_cut,
                  [(mx, my_base, mz), (mx, my_base + 0.012, mz)],
                  [(0.016, 0.030), (0.012, 0.022)], n_seg=24,
                  uv_fn=lambda ir, j, nr, ns: (0.5, 0.5))
        # Compact low swept stalk (~4.8 cm tall above fender crest — matches 32605.jpg!)
        _add_tube(bm_cut, uv_cut,
                  [(mx, my_base + 0.008, mz), (mx + sx * 0.012, my_base + 0.034, mz - 0.008),
                   (mx + sx * 0.018, my_base + 0.052, mz - 0.014)],
                  [(0.010, 0.016), (0.008, 0.013), (0.009, 0.013)], n_seg=20,
                  uv_fn=lambda ir, j, nr, ns: (0.5, 0.5))
        # Aerodynamic ogive teardrop bullet mirror shell (28 radial segs)
        pod_c = np.array([mx + sx * 0.020, my_base + 0.068, mz - 0.010])
        yaw = -sx * 0.14
        cyw, syw = math.cos(yaw), math.sin(yaw)
        pod_prof = [
            (0.064, 0.005, 0.004), (0.052, 0.021, 0.016), (0.034, 0.036, 0.028),
            (0.010, 0.044, 0.034), (-0.016, 0.047, 0.036), (-0.042, 0.045, 0.034),
            (-0.056, 0.041, 0.031),
        ]
        pod_rings = []
        for (dz_p, rx_p, ry_p) in pod_prof:
            ring = []
            for k in range(28):
                a = 2.0 * math.pi * k / 28
                lx = rx_p * math.cos(a)
                ly = ry_p * math.sin(a)
                lz = dz_p
                ring.append((pod_c[0] + lx * cyw + lz * syw, pod_c[1] + ly, pod_c[2] - lx * syw + lz * cyw))
            pod_rings.append(ring)
        _add_loft(bm_cut, uv_cut, pod_rings, lambda ir, j, nr, ns: (0.5, 0.5), cap_start=True, cap_end=False)
        mirror_glass_centers.append((pod_c, cyw, syw))
    for f in bm_cut.faces:
        if f not in faces_before_mirrors:
            swatch_faces.add(f)

    bmesh.ops.recalc_face_normals(bm_cut, faces=bm_cut.faces)
    apply_body_uv_projection(bm_cut, uv_cut, swatch_faces=swatch_faces)

    bm_cut.to_mesh(me_cut)
    bm_cut.free()

    obj_karo = bpy.data.objects.new("Karosserie", me_cut)
    bpy.context.scene.collection.objects.link(obj_karo)
    obj_karo.data.materials.append(mats["body"])
    for p in me_cut.polygons:
        p.use_smooth = True

    # Transfer Class-A custom smooth normals from uncut Master_Normal_Ref onto OuterSkin vertices!
    vg_outer = obj_karo.vertex_groups.new(name="OuterSkin")
    outer_indices = []
    for v in me_cut.vertices:
        loc, nrm, idx, dist = bvh_ref.find_nearest(v.co)
        if dist is not None and dist < 0.0025:
            if nrm.dot(v.normal) > 0.78:
                outer_indices.append(v.index)
    if outer_indices:
        vg_outer.add(outer_indices, 1.0, "REPLACE")

    es_mod = obj_karo.modifiers.new("EdgeSplit", "EDGE_SPLIT")
    es_mod.split_angle = math.radians(34.0)

    dt_mod = obj_karo.modifiers.new("NormalTransfer", "DATA_TRANSFER")
    dt_mod.object = obj_ref
    dt_mod.vertex_group = "OuterSkin"
    dt_mod.use_loop_data = True
    dt_mod.data_types_loops = {"CUSTOM_NORMAL"}
    dt_mod.loop_mapping = "POLYINTERP_NEAREST"

    obj_ref.hide_render = True
    obj_ref.hide_viewport = True

    obj_karo["os_name"] = "Karosserie"
    obj_karo["os_rolle"] = "karosserie"
    obj_karo["os_gruppe"] = "auto"
    obj_karo["os_tex"] = tex_files["body"]
    obj_karo["os_extra"] = json.dumps({})
    objs.append(obj_karo)

    # =========================================================================
    # 2. SATIN BLACK EXTERIOR DETAILS & MECHANICALS (Details_Technik)
    #    - Mirror glass discs, window rubber gaskets, wiper, wide chin radiator
    #      core & center stay, recessed hood extractor duct louvers, wheel wells
    #      & brakes, V8 engine bay dark tub & valve covers, fine dark wire mesh
    #      transaxle grille + brake vent meshes, exposed Hewland transaxle &
    #      spaceframe, dark 4-hole lower rear valance inserts, taillight pods
    # =========================================================================
    bm_det = bmesh.new()
    uv_det = bm_det.loops.layers.uv.new("UVMap")

    # 2a. Reflective Mirror Glass Discs inside the body-colored bullet mirror shells
    for (pod_c, cyw, syw) in mirror_glass_centers:
        mg_ring1, mg_ring2 = [], []
        for k in range(24):
            a = 2.0 * math.pi * k / 24
            lx = 0.036 * math.cos(a); ly = 0.027 * math.sin(a)
            mg_ring1.append((pod_c[0] + lx * cyw - 0.052 * syw, pod_c[1] + ly, pod_c[2] - lx * syw - 0.052 * cyw))
            mg_ring2.append((pod_c[0] + lx * cyw - 0.048 * syw, pod_c[1] + ly, pod_c[2] - lx * syw - 0.048 * cyw))
        _add_loft(bm_det, uv_det, [mg_ring1, mg_ring2], lambda ir, j, nr, ns: tile_uv(3, 3, 0.5, 0.5),
                  cap_start=True, cap_end=False)

    # 2b. Dark Rubber Window Gaskets, Side Window Frames & Rear Engine-Bay Cabin Window Frame
    ws_bot_g = [canopy_pt(0.99, a, offset=0.004) for a in np.linspace(-0.98, 0.98, 28)]
    ws_top_g = [canopy_pt(0.59, a, offset=0.004) for a in np.linspace(-0.56, 0.56, 20)]
    _add_tube(bm_det, uv_det, ws_bot_g, 0.0095, n_seg=12, uv_fn=lambda ir, j, nr, ns: tile_uv(0, 1, 0.5, 0.5))
    _add_tube(bm_det, uv_det, ws_top_g, 0.0085, n_seg=12, uv_fn=lambda ir, j, nr, ns: tile_uv(0, 1, 0.5, 0.5))
    for sx in (1.0, -1.0):
        sw_bot = [canopy_pt(sz, sx * 0.99, offset=0.004) for sz in np.linspace(0.03, 0.96, 16)]
        sw_top = [canopy_pt(sz, sx * 0.545, offset=0.004) for sz in np.linspace(0.03, 0.59, 12)]
        sw_rear = [canopy_pt(0.045, sx * sa, offset=0.004) for sa in np.linspace(0.545, 0.99, 10)]
        sw_div = [canopy_pt(0.35, sx * sa, offset=0.005) for sa in np.linspace(0.55, 0.99, 10)]
        for curve, rad_g in ((sw_bot, 0.009), (sw_top, 0.008), (sw_rear, 0.009), (sw_div, 0.0055)):
            _add_tube(bm_det, uv_det, curve, rad_g, n_seg=10, uv_fn=lambda ir, j, nr, ns: tile_uv(0, 1, 0.5, 0.5))
        # Ultra-slim dark rubber surround framing flush Plexiglas teardrop headlamp cover
        td_rim = []
        for k in range(49):
            px, pz = _teardrop_contour_xz(sx, 2.0 * math.pi * k / 48)
            py = _eval_fender_y_top(abs(px), pz, bvh_ref=bvh_ref) + 0.0025
            td_rim.append((px, py, pz))
        _add_tube(bm_det, uv_det, td_rim, 0.0028, n_seg=8, cap_start=False, cap_end=False,
                  uv_fn=lambda ir, j, nr, ns: tile_uv(0, 1, 0.5, 0.5))

    # Rear cockpit window dark rubber surround framing the glass between cab & V8 velocity stacks (32609.jpg!)
    rw_frame = [(-0.275, 0.922, -0.352), (0.275, 0.922, -0.352), (0.275, 0.775, -0.352),
                (-0.275, 0.775, -0.352), (-0.275, 0.922, -0.352)]
    _add_tube(bm_det, uv_det, rw_frame, 0.010, n_seg=10, cap_start=False, cap_end=False,
              uv_fn=lambda ir, j, nr, ns: tile_uv(0, 1, 0.5, 0.5))

    # 2c. Single Parked Black Windshield Wiper (32608.jpg!)
    wp_pts = [canopy_pt(0.95 - 0.14 * t, -0.06 + 0.54 * t, offset=0.014) for t in np.linspace(0.0, 1.0, 10)]
    _add_tube(bm_det, uv_det, wp_pts, [0.0085] + [0.0048] * 9, n_seg=10,
              uv_fn=lambda ir, j, nr, ns: tile_uv(0, 1, 0.5, 0.5))
    wb_pts = [canopy_pt(0.84 - 0.07 * t, 0.14 + 0.42 * t, offset=0.010) for t in np.linspace(0.0, 1.0, 8)]
    _add_tube(bm_det, uv_det, wb_pts, 0.0042, n_seg=8, uv_fn=lambda ir, j, nr, ns: tile_uv(0, 1, 0.5, 0.5))

    # 2d. Wide Recessed Front Chin Radiator Core, Duct Walls & Center Support Stay (32608 & 32605!)
    _add_bevel_box(bm_det, uv_det, (0.0, 0.162, 1.80), (1.10, 0.10, 0.05), uv_tile=(3, 0), bevel_w=0.004)
    for ry in np.linspace(0.128, 0.194, 6):
        _add_bevel_box(bm_det, uv_det, (0.0, ry, 1.84), (1.08, 0.0055, 0.03), uv_tile=(0, 1), bevel_w=0.001)
    # Center vertical nose mouth stay (clearly visible in 32608.jpg!)
    _add_bevel_box(bm_det, uv_det, (0.0, 0.162, 2.02), (0.016, 0.095, 0.025), uv_tile=(0, 1), bevel_w=0.002)
    for sx in (1.0, -1.0):
        _add_bevel_box(bm_det, uv_det, (sx * 0.555, 0.162, 1.90), (0.024, 0.10, 0.24), uv_tile=(0, 1), bevel_w=0.002)

    # 2e. Recessed Central Hood Radiator Extractor Duct Dark Exit Vanes & Grille (32608, 32605, 32610, 32612!)
    #     Dark recessed front heat-exchanger exit slot (z in [1.14 .. 1.29]) with angled aluminum/black louvers
    _add_bevel_box(bm_det, uv_det, (0.0, 0.398, 1.215), (0.61, 0.018, 0.165), uv_tile=(0, 3), bevel_w=0.002)
    for zl in np.linspace(1.145, 1.265, 5):
        _add_bevel_box(bm_det, uv_det, (0.0, 0.415, zl), (0.59, 0.012, 0.012), uv_tile=(0, 1), bevel_w=0.002)
    # Dark vertical side trim liners along front half of hood extractor walls
    for sx in (1.0, -1.0):
        _add_bevel_box(bm_det, uv_det, (sx * 0.312, 0.445, 1.20), (0.014, 0.075, 0.17), uv_tile=(0, 1), bevel_w=0.002)
    # Subtle center longitudinal vane inside extractor slot
    _add_bevel_box(bm_det, uv_det, (0.0, 0.422, 1.21), (0.012, 0.036, 0.155), uv_tile=(0, 1), bevel_w=0.002)

    # 2f. Dark Recessed Inner Wheel-Well Liners & Ventilated Brake Rotors + Girling Calipers
    for sx in (1.0, -1.0):
        for az, ar, x_in, x_out, wr, wx, br_r in (
            (Z_FRONT_AXLE, FRONT_R + 0.028, 0.60, 0.855, FRONT_R, FRONT_X, 0.148),
            (Z_REAR_AXLE, REAR_R + 0.032, 0.39, 0.875, REAR_R, REAR_X, 0.156),
        ):
            ro, ri = [], []
            for k in range(49):
                ang = math.pi * k / 48
                pz = az + math.cos(ang) * ar
                py_arc = wr + math.sin(ang) * ar
                po_x = sx * x_out
                pi_x = sx * x_in
                ro.append((po_x, max(wr - 0.01, min(py_arc, _eval_fender_y_top(abs(po_x), pz, bvh_ref=bvh_ref) - 0.020)), pz))
                ri.append((pi_x, max(wr - 0.01, min(py_arc, _eval_fender_y_top(abs(pi_x), pz, bvh_ref=bvh_ref) - 0.020)), pz))
            _add_loft(bm_det, uv_det, [ro, ri], lambda ir, j, nr, ns: tile_uv(0, 1, j / ns, ir),
                      cap_start=False, cap_end=False, close_ring=False)
            cb = bm_det.verts.new(to_bl((sx * x_in, wr, az)))
            rb = [bm_det.verts.new(to_bl(p)) for p in ri]
            for k in range(len(rb) - 1):
                f = bm_det.faces.new((cb, rb[k], rb[k + 1]) if sx > 0 else (cb, rb[k + 1], rb[k]))
                f.smooth = False
                for lp in f.loops:
                    lp[uv_det].uv = tile_uv(0, 1, 0.5, 0.5)
            dx = sx * (wx - (0.055 if az > 0 else 0.075))
            _add_tube(bm_det, uv_det, [(dx - sx * 0.015, wr, az), (dx + sx * 0.015, wr, az)], br_r, n_seg=36,
                      uv_fn=lambda ir, j, nr, ns: tile_uv(1, 3, 0.5 + 0.44 * math.cos(2 * math.pi * j / ns),
                                                          0.5 + 0.44 * math.sin(2 * math.pi * j / ns)))
            _add_bevel_box(bm_det, uv_det, (dx + sx * 0.008, wr + 0.015, az - br_r * 0.72),
                           (0.058, 0.115, 0.078), uv_tile=(2, 2), bevel_w=0.008)

    # 2g. Open Central V8 Engine Bay Tub, Cast Intake Manifold & Valve Covers (32609, 32610, 32611, 32612!)
    #     Dark engine-bay floor & walls inside _Cut_EngineBay (z in [-1.09..-0.365], |x| <= 0.285)
    _add_bevel_box(bm_det, uv_det, (0.0, 0.625, -0.725), (0.56, 0.018, 0.72), uv_tile=(0, 3), bevel_w=0.003)
    # Cast magnesium/aluminum V8 intake manifold base plate & individual runner bosses
    _add_bevel_box(bm_det, uv_det, (0.0, 0.660, -0.720), (0.34, 0.055, 0.61), uv_tile=(2, 0), bevel_w=0.008)
    for sx in (1.0, -1.0):
        # Twin ribbed dark cast-alloy Chevrolet V8 valve covers flanking the intake valley!
        _add_bevel_box(bm_det, uv_det, (sx * 0.228, 0.678, -0.720), (0.088, 0.072, 0.58), uv_tile=(0, 1), bevel_w=0.008)
        for rx_v in (-0.022, 0.0, 0.022):
            _add_bevel_box(bm_det, uv_det, (sx * (0.228 + rx_v), 0.716, -0.720), (0.008, 0.008, 0.54), uv_tile=(0, 0), bevel_w=0.001)
        # Throttle-body manifold bases underneath the 4 velocity stacks per side
        for z_st in (-0.505, -0.648, -0.792, -0.935):
            _add_tube(bm_det, uv_det, [(sx * 0.105, 0.665, z_st), (sx * 0.105, 0.708, z_st)],
                      [0.036, 0.032], n_seg=24, uv_fn=lambda ir, j, nr, ns: tile_uv(2, 0, j / ns, ir))
    # Dark interior wall behind the velocity stack bay (z = -1.08) + subtle tubular brace
    _add_bevel_box(bm_det, uv_det, (0.0, 0.735, -1.085), (0.56, 0.22, 0.018), uv_tile=(0, 1), bevel_w=0.002)

    # 2h. Dark Mesh Backing Inside Side Intakes, NACA Vents & Recessed Brake Cooling Vents
    for sx in (1.0, -1.0):
        # Compact side intake mesh baffle
        _add_bevel_box(bm_det, uv_det, (sx * 0.74, 0.630, -0.685), (0.15, 0.11, 0.035), uv_tile=(3, 0), bevel_w=0.003)
        # Upper rear deck teardrop/NACA scoop mesh baffle
        _add_bevel_box(bm_det, uv_det, (sx * 0.590, 0.796, -1.08), (0.085, 0.014, 0.115), uv_tile=(3, 0), bevel_w=0.002)
        # Recessed outer brake-cooling vent backing + fine physical dark wire mesh bars (32609.jpg!)
        _add_bevel_box(bm_det, uv_det, (sx * 0.652, 0.460, -1.80), (0.24, 0.145, 0.025), uv_tile=(0, 3), bevel_w=0.002)
        for mx_b in np.linspace(0.550, 0.754, 7):
            _add_tube(bm_det, uv_det, [(sx * mx_b, 0.395, -1.965), (sx * mx_b, 0.525, -1.965)], 0.0018, n_seg=6,
                      uv_fn=lambda ir, j, nr, ns: tile_uv(2, 3, 0.5, 0.5))
        for my_b in np.linspace(0.410, 0.510, 5):
            _add_tube(bm_det, uv_det, [(sx * 0.535, my_b, -1.965), (sx * 0.769, my_b, -1.965)], 0.0018, n_seg=6,
                      uv_fn=lambda ir, j, nr, ns: tile_uv(2, 3, 0.5, 0.5))

    # 2i. Wide Central Kamm-Tail Transaxle Bay: Exposed Hewland LG600, Spaceframe & FINE WIRE MESH GRILLE (32609.jpg!)
    _add_bevel_box(bm_det, uv_det, (0.0, 0.535, -1.66), (0.88, 0.39, 0.05), uv_tile=(0, 3), bevel_w=0.004)
    _add_bevel_box(bm_det, uv_det, (0.0, 0.355, -1.84), (0.86, 0.020, 0.34), uv_tile=(0, 3), bevel_w=0.002)
    _add_bevel_box(bm_det, uv_det, (0.0, 0.715, -1.84), (0.86, 0.020, 0.34), uv_tile=(0, 3), bevel_w=0.002)
    for sx in (1.0, -1.0):
        _add_bevel_box(bm_det, uv_det, (sx * 0.430, 0.535, -1.84), (0.018, 0.37, 0.34), uv_tile=(0, 3), bevel_w=0.002)
    # Hewland LG600 cast magnesium ribbed transaxle gearbox housing
    _add_tube(bm_det, uv_det, [(0.0, 0.45, -1.66), (0.0, 0.45, -1.94)],
              [(0.155, 0.125), (0.115, 0.105)], n_seg=24,
              uv_fn=lambda ir, j, nr, ns: tile_uv(2, 0, j / ns, ir))
    _add_bevel_box(bm_det, uv_det, (0.0, 0.45, -1.955), (0.18, 0.17, 0.032), uv_tile=(2, 0), bevel_w=0.006)
    for ry_rib in np.linspace(0.38, 0.52, 5):
        _add_bevel_box(bm_det, uv_det, (0.0, ry_rib, -1.972), (0.15, 0.009, 0.012), uv_tile=(2, 0), bevel_w=0.002)
    # Spaceframe cross-braces, suspension wishbones, drive halfshafts & coilover dampers
    _add_tube(bm_det, uv_det, [(-0.42, 0.65, -1.84), (0.42, 0.65, -1.84)], 0.015, n_seg=16,
              uv_fn=lambda ir, j, nr, ns: tile_uv(2, 3, j / ns, ir))
    for sx in (1.0, -1.0):
        _add_tube(bm_det, uv_det, [(0.0, 0.52, -1.92), (sx * 0.38, 0.65, -1.84)], 0.013, n_seg=14,
                  uv_fn=lambda ir, j, nr, ns: tile_uv(2, 3, j / ns, ir))
        _add_tube(bm_det, uv_det, [(sx * 0.10, 0.43, -1.78), (sx * 0.42, 0.39, -1.76)], 0.017, n_seg=16,
                  uv_fn=lambda ir, j, nr, ns: tile_uv(2, 3, j / ns, ir))
        _add_tube(bm_det, uv_det, [(sx * 0.14, 0.21, -1.92), (sx * 0.36, 0.21, -1.84)], 0.013, n_seg=14,
                  uv_fn=lambda ir, j, nr, ns: tile_uv(2, 3, j / ns, ir))
        _add_tube(bm_det, uv_det, [(sx * 0.27, 0.34, -1.83), (sx * 0.20, 0.62, -1.83)], 0.025, n_seg=18,
                  uv_fn=lambda ir, j, nr, ns: tile_uv(2, 2, j / ns, ir))

    # Fine Dark Wire Mesh Transaxle Grille spanning the wide Kamm-tail center bay (32609.jpg!)
    # Physical thin intersecting steel mesh wires (see-through to gearbox & spaceframe behind!)
    mesh_z = -2.012
    for gx in np.linspace(-0.415, 0.415, 25):
        _add_tube(bm_det, uv_det, [(gx, 0.362, mesh_z), (gx, 0.708, mesh_z)], 0.0020, n_seg=6,
                  uv_fn=lambda ir, j, nr, ns: tile_uv(2, 3, 0.5, 0.5))
    for gy in np.linspace(0.375, 0.695, 11):
        _add_tube(bm_det, uv_det, [(-0.425, gy, mesh_z), (0.425, gy, mesh_z)], 0.0020, n_seg=6,
                  uv_fn=lambda ir, j, nr, ns: tile_uv(2, 3, 0.5, 0.5))
    # Slim outer perimeter frame around the wire mesh grille
    mg_frame = [(-0.428, 0.360, mesh_z), (0.428, 0.360, mesh_z), (0.428, 0.710, mesh_z),
                (-0.428, 0.710, mesh_z), (-0.428, 0.360, mesh_z)]
    _add_tube(bm_det, uv_det, mg_frame, 0.0055, n_seg=8, cap_start=False, cap_end=False,
              uv_fn=lambda ir, j, nr, ns: tile_uv(0, 1, 0.5, 0.5))

    # 2j. Dark Satin-Black Recessed Lower Valance Panels with 4 Circular Cooling Holes per Side (32609.jpg!)
    for sx in (1.0, -1.0):
        # Outer dark valance box shell framing the 4 holes
        _add_bevel_box(bm_det, uv_det, (sx * 0.560, 0.178, -1.84), (0.415, 0.132, 0.04), uv_tile=(0, 3), bevel_w=0.003)
        # Top & bottom horizontal matte-black valance flange rails
        _add_bevel_box(bm_det, uv_det, (sx * 0.560, 0.234, -1.945), (0.405, 0.024, 0.16), uv_tile=(0, 1), bevel_w=0.003)
        _add_bevel_box(bm_det, uv_det, (sx * 0.560, 0.124, -1.945), (0.405, 0.024, 0.16), uv_tile=(0, 1), bevel_w=0.003)
        # Side end-caps of dark valance
        for ex_v in (0.362, 0.758):
            _add_bevel_box(bm_det, uv_det, (sx * ex_v, 0.178, -1.945), (0.022, 0.128, 0.16), uv_tile=(0, 1), bevel_w=0.003)
        # 4 crisp recessed circular cooling-hole bezel rings per side (matching 32609.jpg!)
        for hx in (0.416, 0.512, 0.608, 0.704):
            h_prof = [(-1.90, 0.036), (-1.996, 0.037), (-1.998, 0.030), (-1.90, 0.029)]
            h_rings = [
                [(sx * hx + r * math.cos(2 * math.pi * k / 24), 0.178 + r * math.sin(2 * math.pi * k / 24), z)
                 for k in range(24)]
                for (z, r) in h_prof
            ]
            _add_loft(bm_det, uv_det, h_rings,
                      lambda ir, j, nr, ns: tile_uv(0, 1 if ir <= 2 else 3, j / ns, ir / 3.0),
                      cap_start=False, cap_end=False, smooth=True)
            # Dark vertical webs separating the 4 holes flush on front face
            if hx < 0.70:
                _add_bevel_box(bm_det, uv_det, (sx * (hx + 0.048), 0.178, -1.988), (0.028, 0.105, 0.022), uv_tile=(0, 1), bevel_w=0.002)

    # Exposed Lower Rear Jacking Frame Bar & Subtle Tow Ring (32609.jpg!)
    _add_tube(bm_det, uv_det, [(-0.26, 0.165, -2.01), (0.26, 0.165, -2.01)], 0.012, n_seg=16,
              uv_fn=lambda ir, j, nr, ns: tile_uv(0, 0, j / ns, ir))
    for sx in (1.0, -1.0):
        _add_tube(bm_det, uv_det, [(sx * 0.21, 0.165, -2.01), (sx * 0.17, 0.25, -1.87)], 0.011, n_seg=14,
                  uv_fn=lambda ir, j, nr, ns: tile_uv(2, 3, j / ns, ir))
        _add_bevel_box(bm_det, uv_det, (sx * 0.23, 0.165, -2.022), (0.024, 0.050, 0.032), uv_tile=(0, 0), bevel_w=0.004)
    # Compact tow loop under left-center jacking bar
    _add_tube(bm_det, uv_det,
              [(0.14, 0.165, -2.01), (0.16, 0.125, -2.04), (0.18, 0.100, -2.02), (0.16, 0.122, -1.98), (0.14, 0.165, -2.01)],
              0.007, n_seg=10, uv_fn=lambda ir, j, nr, ns: tile_uv(0, 1, 0.5, 0.5))

    # 2k. Stacked Twin Headlamps inside Sleek Narrow Dark Charcoal Teardrop Buckets (32608 & 32605!)
    #     Compute exact y from uncut outer fender BVH so lamps sit cleanly inside the teardrop recess!
    hl_y_upper = _eval_fender_y_top(0.680, 1.655, bvh_ref=bvh_ref) - 0.088
    hl_y_lower = _eval_fender_y_top(0.660, 1.878, bvh_ref=bvh_ref) - 0.082
    HEADLAMPS = [
        # (abs_x, y_world, z_world, radius, tilt_down_deg)
        (0.680, hl_y_upper, 1.655, 0.072, -7.0),  # Upper/Rear 6.5" Main Headlamp
        (0.660, hl_y_lower, 1.878, 0.062, -5.0),  # Lower/Front 5.5" Driving Lamp
    ]
    for sx in (1.0, -1.0):
        # Dark charcoal contoured inner mounting plate lining the bottom of each teardrop headlamp bay
        c_td = [_teardrop_contour_xz(sx, 2.0 * math.pi * k / 32) for k in range(32)]
        inner_plate_bot, inner_plate_top = [], []
        for (px, pz) in c_td:
            yf = _eval_fender_y_top(abs(px), pz, bvh_ref=bvh_ref)
            cx_t = sx * (0.688 - 0.034 * _clamp((pz - 1.54) / 0.50, 0.0, 1.0))
            cz_t = 1.79
            px_in = cx_t + (px - cx_t) * 0.85
            pz_in = cz_t + (pz - cz_t) * 0.88
            y_fl = max(0.180, yf - 0.140)
            inner_plate_bot.append((px_in, y_fl - 0.010, pz_in))
            inner_plate_top.append((px_in, y_fl + 0.006, pz_in))
        _add_loft(bm_det, uv_det, [inner_plate_bot, inner_plate_top],
                  lambda ir, j, nr, ns: tile_uv(0, 1, j / ns, ir), cap_start=True, cap_end=True)

        for (hx, hy, hz, hr, tilt_d) in HEADLAMPS:
            tr = math.radians(tilt_d)
            dz_a = math.cos(tr)
            dy_a = -math.sin(tr)
            p_back = (sx * hx, hy - dy_a * 0.060, hz - dz_a * 0.060)
            p_mid = (sx * hx, hy + dy_a * 0.010, hz + dz_a * 0.010)
            _add_tube(bm_det, uv_det, [p_back, p_mid], [hr * 0.72, hr * 1.04], n_seg=32,
                      uv_fn=lambda ir, j, nr, ns: tile_uv(0, 1, j / ns, ir))

        # Lucas taillight dark rubber mounting plinths inside Kamm tail outer pods (32609.jpg!)
        for (tx_off, ty_pos) in ((0.578, 0.628), (0.716, 0.628)):
            _add_tube(bm_det, uv_det,
                      [(sx * tx_off, ty_pos, -1.93), (sx * tx_off, ty_pos, -2.005)],
                      [0.047, 0.044], n_seg=32,
                      uv_fn=lambda ir, j, nr, ns: tile_uv(0, 1, j / ns, ir))

        # Outer Amber Lucas Turn-Signal Lenses (32609.jpg: outer=amber, inner=red!)
        tx_a = sx * 0.716
        _add_tube(bm_det, uv_det,
                  [(tx_a, 0.628, -1.995), (tx_a, 0.628, -2.022), (tx_a, 0.628, -2.034)],
                  [0.040, 0.037, 0.021], n_seg=32,
                  uv_fn=lambda ir, j, nr, ns: tile_uv(3, 1, 0.5 + 0.42 * math.cos(2 * math.pi * j / ns),
                                                      0.5 + 0.42 * math.sin(2 * math.pi * j / ns)))

    objs.append(_finish_obj(bm_det, "Details_Technik", mats["details"], "anbau",
                            tex_fn=tex_files["details"], sharp_deg=44))

    # =========================================================================
    # 3. CHROME & RAW ALUMINUM HARDWARE (CHROME_Teile -> high metallic gleam!)
    #    - 8 GLEAMING POLISHED CHROME V8 INTAKE VELOCITY STACKS (2x4 banks) + Fuel Rails (32609-32612!)
    #    - Split Riveted Bare-Aluminum Spoiler Tabs on outer buttress decks ONLY (32609!)
    #    - Twin Low Round Thick-Walled Steel Exhaust Pipes (32609!)
    #    - Chrome Headlamp Bezel Rings & Parabolic Reflector Bowls
    #    - Chrome Lucas Taillight Bezel Rings
    #    - Twin Recessed Chrome Monza Flip-Top Fuel Filler Caps Ahead of Door Flank (32610 & 32612!)
    # =========================================================================
    bm_chr = bmesh.new()
    uv_chr = bm_chr.loops.layers.uv.new("UVMap")

    # 3a. 8 GLEAMING POLISHED CHROME V8 INTAKE VELOCITY STACKS (4 Left + 4 Right) + Chrome Fuel Rails!
    #     Positioned cleanly inside the deep open engine bay (z = -0.505 .. -0.935, x = +-0.105 m)
    stack_zs = (-0.505, -0.648, -0.792, -0.935)
    for sx in (1.0, -1.0):
        # Gleaming chrome fuel rail & throttle linkage rod along each V8 bank
        _add_tube(bm_chr, uv_chr, [(sx * 0.042, 0.728, -0.46), (sx * 0.042, 0.728, -0.98)],
                  0.0085, n_seg=14, uv_fn=lambda ir, j, nr, ns: tile_uv(1, 0, j / ns, ir))
        _add_tube(bm_chr, uv_chr, [(sx * 0.168, 0.715, -0.47), (sx * 0.168, 0.715, -0.97)],
                  0.0065, n_seg=12, uv_fn=lambda ir, j, nr, ns: tile_uv(0, 0, j / ns, ir))
        for z_st in stack_zs:
            xc = sx * 0.105
            # Turned 32-segment lathe bell-mouth trumpet profile:
            # flange base -> cylindrical throat -> flared chrome bell mouth -> rolled lip -> dark hollow interior!
            tr_prof = [
                (0.702, 0.032, True),   # base collar
                (0.720, 0.026, True),   # lower stem
                (0.785, 0.027, True),   # upper stem
                (0.818, 0.033, True),   # bell flare start
                (0.838, 0.042, True),   # rolled trumpet outer lip
                (0.844, 0.040, True),   # lip crown
                (0.839, 0.033, True),   # inner lip turn-in
                (0.815, 0.025, False),  # inner throat transition
                (0.725, 0.022, False),  # deep dark hollow intake throat!
            ]
            tr_rings = [
                [(xc + r * math.cos(2 * math.pi * k / 32), yy, z_st + r * math.sin(2 * math.pi * k / 32))
                 for k in range(32)]
                for (yy, r, _) in tr_prof
            ]
            _add_loft(bm_chr, uv_chr, tr_rings,
                      lambda ir, j, nr, ns: tile_uv(1 if tr_prof[ir][2] else 0, 0 if tr_prof[ir][2] else 3, j / ns, ir / max(1, nr - 1)),
                      cap_start=False, cap_end=True, smooth=True)
    # Cross-bank chrome throttle balance bar between left & right banks
    for z_bar in (-0.575, -0.865):
        _add_tube(bm_chr, uv_chr, [(-0.105, 0.728, z_bar), (0.105, 0.728, z_bar)], 0.006, n_seg=12,
                  uv_fn=lambda ir, j, nr, ns: tile_uv(1, 0, j / ns, ir))

    # 3b. SPLIT RIVETED BARE-ALUMINUM SPOILER TABS ON OUTER BUTTRESS DECKS ONLY (32609.jpg & 32607.jpg!)
    #     Spans |x| in [0.315 .. 0.905] cleanly on top of each wide flat outer buttress trailing edge,
    #     leaving the sunken central deck (|x| < 0.315) wide open!
    for sx in (1.0, -1.0):
        x_vals = np.linspace(0.315, 0.905, 22) if sx > 0 else np.linspace(-0.905, -0.315, 22)
        tab_rings = []
        for xv in x_vals:
            t_out = _clamp((abs(xv) - 0.315) / (0.905 - 0.315), 0.0, 1.0)
            y_base = 0.916 - 0.020 * (t_out ** 1.25)
            z_base = Z_TAIL + 0.022 * ((abs(xv) / 0.92) ** 3.0)
            h_tab = 0.068
            t_tab = 0.0065
            dz_top = -0.022  # crisp sporty ~18 deg rearward rake matching 32607.jpg & 32609.jpg!
            tab_rings.append([
                (xv, y_base - 0.008, z_base + 0.036),
                (xv, y_base + 0.003, z_base + 0.036),
                (xv, y_base + 0.005, z_base + t_tab),
                (xv, y_base + h_tab, z_base + dz_top + t_tab),
                (xv, y_base + h_tab, z_base + dz_top),
                (xv, y_base - 0.008, z_base),
            ])
        _add_loft(bm_chr, uv_chr, tab_rings,
                  lambda ir, j, nr, ns: tile_uv(0, 0, ir / max(1, nr - 1), j / ns),
                  cap_start=True, cap_end=True, smooth=False)
        # Crisp small aluminum side endplate gussets on inner & outer ends of each spoiler tab (32609.jpg!)
        for x_end in (0.315, 0.905):
            xe = sx * x_end
            t_out = _clamp((x_end - 0.315) / (0.905 - 0.315), 0.0, 1.0)
            yb = 0.916 - 0.020 * (t_out ** 1.25)
            zb = Z_TAIL + 0.022 * ((x_end / 0.92) ** 3.0)
            _add_bevel_box(bm_chr, uv_chr, (xe, yb + 0.028, zb + 0.028), (0.007, 0.056, 0.072), uv_tile=(0, 0), bevel_w=0.0015)
        # Row of 7 crisp raised cylindrical aluminum rivets along each spoiler tab
        for xr in np.linspace(0.355, 0.865, 7):
            xv = sx * xr
            t_out = _clamp((xr - 0.315) / (0.905 - 0.315), 0.0, 1.0)
            y_base = 0.916 - 0.020 * (t_out ** 1.25)
            z_base = Z_TAIL + 0.022 * ((xr / 0.92) ** 3.0)
            _add_tube(bm_chr, uv_chr,
                      [(xv, y_base + 0.018, z_base + 0.004), (xv, y_base + 0.018, z_base - 0.007)],
                      [0.0052, 0.0040], n_seg=12,
                      uv_fn=lambda ir, j, nr, ns: tile_uv(1, 0, 0.5, 0.5))

    # 3c. Twin Low Round Thick-Walled Exhaust Tailpipes (32609.jpg!)
    for sx in (1.0, -1.0):
        ex_x = sx * 0.245
        ex_y = 0.232
        p_prof = [
            (-1.76, 0.040), (-2.055, 0.041), (-2.062, 0.038),
            (-2.062, 0.033), (-1.92, 0.032),
        ]
        ex_rings = [
            [(ex_x + r * math.cos(2 * math.pi * k / 32), ex_y + r * math.sin(2 * math.pi * k / 32), z)
             for k in range(32)]
            for (z, r) in p_prof
        ]
        _add_loft(bm_chr, uv_chr, ex_rings,
                  lambda ir, j, nr, ns: tile_uv(0, 2 if ir <= 2 else 3, j / ns, ir / 4.0),
                  cap_start=False, cap_end=True, smooth=True)

    # 3d. Polished Chrome Headlamp Bezel Rings & Deep Parabolic Reflectors (32-seg!)
    for sx in (1.0, -1.0):
        for (hx, hy, hz, hr, tilt_d) in HEADLAMPS:
            tr = math.radians(tilt_d)
            t_vec = np.array([0.0, -math.sin(tr), math.cos(tr)])
            u_vec = np.array([1.0, 0.0, 0.0])
            v_vec = np.cross(t_vec, u_vec)
            ctr = np.array([sx * hx, hy, hz])
            bez_prof = [
                (0.006, hr * 1.03), (0.018, hr * 1.04), (0.024, hr * 0.96),
                (0.018, hr * 0.89), (-0.004, hr * 0.80), (-0.026, hr * 0.54),
                (-0.038, hr * 0.20),
            ]
            bez_rings = [
                [tuple(ctr + t_vec * dz + (u_vec * math.cos(2 * math.pi * k / 32) + v_vec * math.sin(2 * math.pi * k / 32)) * rr)
                 for k in range(32)]
                for (dz, rr) in bez_prof
            ]
            _add_loft(bm_chr, uv_chr, bez_rings,
                      lambda ir, j, nr, ns: tile_uv(1, 0, j / ns, ir / max(1, nr - 1)),
                      cap_start=False, cap_end=True, smooth=True)
            _add_tube(bm_chr, uv_chr,
                      [tuple(ctr - t_vec * 0.032), tuple(ctr + t_vec * 0.006), tuple(ctr + t_vec * 0.014)],
                      [hr * 0.14, hr * 0.19, hr * 0.06], n_seg=20,
                      uv_fn=lambda ir, j, nr, ns: tile_uv(1, 0, j / ns, ir))

        # Chrome bezel rings around all 4 rear Lucas taillights (32609.jpg!)
        for tx_off in (0.578, 0.716):
            tx = sx * tx_off
            tb_prof = [(-1.998, 0.044), (-2.012, 0.045), (-2.014, 0.039), (-2.002, 0.038)]
            tb_rings = [
                [(tx + r * math.cos(2 * math.pi * k / 32), 0.628 + r * math.sin(2 * math.pi * k / 32), z)
                 for k in range(32)]
                for (z, r) in tb_prof
            ]
            _add_loft(bm_chr, uv_chr, tb_rings,
                      lambda ir, j, nr, ns: tile_uv(1, 0, j / ns, ir / 3.0),
                      cap_start=False, cap_end=False, smooth=True)

        # Twin Recessed Chrome Monza Flip-Top Fuel Filler Caps Ahead of Door Flank (32610 & 32612!)
        for fz_cap in (0.555, 0.655):
            fx_cap = sx * 0.725
            fy_cap = _eval_fender_y_top(abs(fx_cap), fz_cap, bvh_ref=bvh_ref) + 0.001
            # Low chrome collar & flip-top dome cap
            _add_tube(bm_chr, uv_chr,
                      [(fx_cap, fy_cap - 0.010, fz_cap), (fx_cap, fy_cap + 0.009, fz_cap),
                       (fx_cap, fy_cap + 0.016, fz_cap)],
                      [0.034, 0.032, 0.026], n_seg=24,
                      uv_fn=lambda ir, j, nr, ns: tile_uv(1, 0, j / ns, ir))
            _add_bevel_box(bm_chr, uv_chr, (fx_cap, fy_cap + 0.016, fz_cap + 0.012),
                           (0.016, 0.009, 0.030), uv_tile=(1, 0), bevel_w=0.002)

    objs.append(_finish_obj(bm_chr, "CHROME_Teile", mats["chrome"], "anbau",
                            tex_fn=tex_files["details"], sharp_deg=42))

    # =========================================================================
    # 4. EMISSIVE LIGHT LENSES: Scheinwerfer (4 stacked front lenses) & Ruecklichter (2 inner red Lucas)
    # =========================================================================
    bm_sw = bmesh.new()
    uv_sw = bm_sw.loops.layers.uv.new("UVMap")
    for sx in (1.0, -1.0):
        for (hx, hy, hz, hr, tilt_d) in HEADLAMPS:
            tr = math.radians(tilt_d)
            t_vec = np.array([0.0, -math.sin(tr), math.cos(tr)])
            u_vec = np.array([1.0, 0.0, 0.0])
            v_vec = np.cross(t_vec, u_vec)
            ctr = np.array([sx * hx, hy, hz])
            lens_rings = []
            for (dz, rr) in ((0.014, hr * 0.90), (0.022, hr * 0.62), (0.026, hr * 0.25)):
                lens_rings.append([
                    tuple(ctr + t_vec * dz + (u_vec * math.cos(2 * math.pi * k / 32) + v_vec * math.sin(2 * math.pi * k / 32)) * rr)
                    for k in range(32)
                ])
            _add_loft(bm_sw, uv_sw, lens_rings,
                      lambda ir, j, nr, ns: tile_uv(1, 1,
                                                    0.5 + 0.44 * (1.0 - ir * 0.35) * math.cos(2 * math.pi * j / ns),
                                                    0.5 + 0.44 * (1.0 - ir * 0.35) * math.sin(2 * math.pi * j / ns)),
                      cap_start=False, cap_end=True, smooth=True)
    objs.append(_finish_obj(bm_sw, "Scheinwerfer", mats["lamp_front"], "scheinwerfer",
                            tex_fn=tex_files["details"], sharp_deg=55))

    bm_rl = bmesh.new()
    uv_rl = bm_rl.loops.layers.uv.new("UVMap")
    for sx in (1.0, -1.0):
        tx_r = sx * 0.578
        _add_tube(bm_rl, uv_rl,
                  [(tx_r, 0.628, -1.995), (tx_r, 0.628, -2.022), (tx_r, 0.628, -2.034)],
                  [0.040, 0.037, 0.021], n_seg=32,
                  uv_fn=lambda ir, j, nr, ns: tile_uv(2, 1, 0.5 + 0.42 * math.cos(2 * math.pi * j / ns),
                                                      0.5 + 0.42 * math.sin(2 * math.pi * j / ns)))
    objs.append(_finish_obj(bm_rl, "Ruecklichter", mats["lamp_red"], "ruecklicht",
                            tex_fn=tex_files["details"], sharp_deg=55))

    # =========================================================================
    # 5. FULL VISIBLE COCKPIT INTERIOR (INT_Cockpit -> matte interior, no shadow cast)
    # =========================================================================
    bm_int = bmesh.new()
    uv_int = bm_int.loops.layers.uv.new("UVMap")

    # Cockpit floor & lower rear firewall (stops cleanly below the rear cabin window y=0.77!)
    _add_bevel_box(bm_int, uv_int, (0.0, 0.21, 0.08), (1.02, 0.06, 0.94), uv_tile=(0, 1), bevel_w=0.008)
    _add_bevel_box(bm_int, uv_int, (0.0, 0.49, -0.365), (0.86, 0.54, 0.038), uv_tile=(0, 1), bevel_w=0.008)
    # Central riveted aluminum monocoque tunnel
    _add_bevel_box(bm_int, uv_int, (0.0, 0.33, 0.06), (0.17, 0.21, 0.86), uv_tile=(0, 0), bevel_w=0.014)
    # Sculpted curved dashboard cowl
    _add_bevel_box(bm_int, uv_int, (0.0, 0.57, 0.40), (1.04, 0.13, 0.24), uv_tile=(1, 2), bevel_w=0.020)
    # Smiths gauge binnacle & crisp instrument face on RHD side (-x = right!)
    _add_bevel_box(bm_int, uv_int, (-0.255, 0.625, 0.34), (0.37, 0.130, 0.14), uv_tile=(0, 1), bevel_w=0.015)
    _add_bevel_box(bm_int, uv_int, (-0.255, 0.618, 0.268), (0.33, 0.100, 0.014), uv_tile=(3, 2), bevel_w=0.002)

    # Bolstered 1969 fiberglass racing bucket seats (left passenger & right driver!)
    for sx in (1.0, -1.0):
        seat_x = sx * 0.270
        _add_bevel_box(bm_int, uv_int, (seat_x, 0.28, -0.02), (0.35, 0.082, 0.44), uv_tile=(1, 2), bevel_w=0.018)
        sr = [
            [(seat_x - 0.165, 0.29, -0.18), (seat_x + 0.165, 0.29, -0.18),
             (seat_x + 0.165, 0.29, -0.25), (seat_x - 0.165, 0.29, -0.25)],
            [(seat_x - 0.155, 0.54, -0.26), (seat_x + 0.155, 0.54, -0.26),
             (seat_x + 0.155, 0.54, -0.32), (seat_x - 0.155, 0.54, -0.32)],
            [(seat_x - 0.125, 0.72, -0.30), (seat_x + 0.125, 0.72, -0.30),
             (seat_x + 0.125, 0.72, -0.345), (seat_x - 0.125, 0.72, -0.345)],
        ]
        _add_loft(bm_int, uv_int, sr, lambda ir, j, nr, ns: tile_uv(1, 2, j / ns, ir / 2.0),
                  cap_start=True, cap_end=True)
        for bx in (-0.165, 0.165):
            _add_bevel_box(bm_int, uv_int, (seat_x + bx, 0.41, -0.16), (0.052, 0.25, 0.22), uv_tile=(1, 2), bevel_w=0.014)

    # 3-Spoke Brushed-Aluminum Moto-Lita Steering Wheel (RHD at x = -0.255!)
    sw_c = np.array([-0.255, 0.598, 0.155])
    _add_tube(bm_int, uv_int, [(-0.255, 0.565, 0.33), tuple(sw_c)], 0.017, n_seg=16,
              uv_fn=lambda ir, j, nr, ns: tile_uv(0, 1, 0.5, 0.5))
    _add_tube(bm_int, uv_int, [tuple(sw_c + np.array([0, 0, 0.01])), tuple(sw_c - np.array([0, 0, 0.024]))],
              [0.035, 0.031], n_seg=20, uv_fn=lambda ir, j, nr, ns: tile_uv(0, 0, 0.5, 0.5))
    sw_tilt = math.radians(18.0)
    sw_u = np.array([1.0, 0.0, 0.0])
    sw_v = np.array([0.0, math.cos(sw_tilt), math.sin(sw_tilt)])
    sw_rim = [tuple(sw_c + (sw_u * math.cos(2 * math.pi * k / 32) + sw_v * math.sin(2 * math.pi * k / 32)) * 0.142)
              for k in range(33)]
    _add_tube(bm_int, uv_int, sw_rim, 0.0135, n_seg=12, cap_start=False, cap_end=False,
              uv_fn=lambda ir, j, nr, ns: tile_uv(1, 2, 0.5, 0.5))
    for ang_deg in (0.0, 180.0, -90.0):
        ar = math.radians(ang_deg)
        p_out = sw_c + (sw_u * math.cos(ar) + sw_v * math.sin(ar)) * 0.138
        _add_tube(bm_int, uv_int, [tuple(sw_c), tuple(p_out)], [(0.014, 0.005), (0.011, 0.004)], n_seg=8,
                  uv_fn=lambda ir, j, nr, ns: tile_uv(0, 0, 0.5, 0.5))

    # Gear lever & classic spherical black shift knob
    _add_tube(bm_int, uv_int, [(-0.47, 0.33, 0.02), (-0.44, 0.52, 0.06)], 0.007, n_seg=10,
              uv_fn=lambda ir, j, nr, ns: tile_uv(1, 0, 0.5, 0.5))
    _add_tube(bm_int, uv_int, [(-0.44, 0.515, 0.06), (-0.44, 0.535, 0.06), (-0.44, 0.555, 0.06)],
              [0.010, 0.020, 0.008], n_seg=16, uv_fn=lambda ir, j, nr, ns: tile_uv(0, 1, 0.5, 0.5))

    # Tubular Roll Hoop + Diagonal Brace cleanly inside low roof behind seats
    rh_pts = [(-0.44, 0.31, -0.32), (-0.40, 0.78, -0.31), (-0.27, 0.89, -0.30),
              (0.0, 0.918, -0.30), (0.27, 0.89, -0.30), (0.40, 0.78, -0.31), (0.44, 0.31, -0.32)]
    _add_tube(bm_int, uv_int, rh_pts, 0.020, n_seg=18, uv_fn=lambda ir, j, nr, ns: tile_uv(2, 3, j / ns, ir))
    _add_tube(bm_int, uv_int, [(-0.31, 0.86, -0.305), (0.35, 0.42, -0.315)], 0.015, n_seg=14,
              uv_fn=lambda ir, j, nr, ns: tile_uv(2, 3, j / ns, ir))

    objs.append(_finish_obj(bm_int, "INT_Cockpit", mats["interior"], "anbau",
                            tex_fn=tex_files["details"], sharp_deg=45))

    # =========================================================================
    # 6. TRANSPARENT PERSPEX GLASS:
    #    a) Verglasung (wrap-around windshield + flush trapezoidal side windows + rear cabin window!)
    #    b) HEADLIGHT_Glas (flush curved crystal-clear narrow teardrop headlamp fairings)
    # =========================================================================
    bm_gl = bmesh.new()
    uv_gl = bm_gl.loops.layers.uv.new("UVMap")

    # 6a. Wrap-Around Teardrop Windshield
    ws_sz = np.linspace(0.590, 1.00, 14)
    ws_sa = np.linspace(-0.545, 0.545, 28)
    ws_rows = [[canopy_pt(sz, sa, offset=-0.002) for sa in ws_sa] for sz in ws_sz]
    _add_loft(bm_gl, uv_gl, ws_rows,
              lambda ir, j, nr, ns: (j / max(1, ns - 1), ir / max(1, nr - 1)),
              cap_start=False, cap_end=False, close_ring=False)

    # 6b. Sleek Flush Trapezoidal Side Windows (matching slanted B-pillar!)
    for sx in (1.0, -1.0):
        sd_sz = np.linspace(0.045, 0.96, 14)
        sd_sa = np.linspace(0.545, 0.995, 10) if sx > 0 else np.linspace(-0.995, -0.545, 10)
        sd_rows = []
        for sz in sd_sz:
            row = []
            for sa in sd_sa:
                sa_min_abs = 0.545 if sz <= 0.590 else 0.545 + 0.075 * _clamp((sz - 0.590) / 0.410, 0.0, 1.0)
                sa_eff = sx * max(abs(sa), sa_min_abs)
                row.append(canopy_pt(sz, sa_eff, offset=-0.002))
            sd_rows.append(row)
        _add_loft(bm_gl, uv_gl, sd_rows,
                  lambda ir, j, nr, ns: (j / max(1, ns - 1), ir / max(1, nr - 1)),
                  cap_start=False, cap_end=False, close_ring=False)

    # 6c. Recessed Horizontal Rear Cabin Perspex Window ahead of the 8 V8 Velocity Stacks (32609.jpg!)
    rw_rows = [
        [(-0.270, 0.780, -0.354), (0.270, 0.780, -0.354)],
        [(-0.270, 0.918, -0.354), (0.270, 0.918, -0.354)],
    ]
    _add_loft(bm_gl, uv_gl, rw_rows,
              lambda ir, j, nr, ns: (j / max(1, ns - 1), ir / max(1, nr - 1)),
              cap_start=False, cap_end=False, close_ring=False)

    objs.append(_finish_obj(bm_gl, "Verglasung", mats["glass"], "glas",
                            tex_fn=tex_files["glass"], sharp_deg=60))

    # 6d. Flush Curved Crystal-Clear Narrow-Teardrop Plexiglas Headlight Fairing Covers!
    bm_hgl = bmesh.new()
    uv_hgl = bm_hgl.loops.layers.uv.new("UVMap")
    n_td_g = 40
    n_rad_g = 6
    for sx in (1.0, -1.0):
        rings_g = []
        for ir in range(n_rad_g):
            scale = 1.0 - ir / n_rad_g
            ring = []
            for k in range(n_td_g):
                px_out, pz_out = _teardrop_contour_xz(sx, 2.0 * math.pi * k / n_td_g)
                cx_t = sx * (0.688 - 0.034 * _clamp((pz_out - 1.54) / 0.50, 0.0, 1.0))
                cz_t = 1.79
                px = cx_t + (px_out - cx_t) * scale
                pz = cz_t + (pz_out - cz_t) * scale
                py = _eval_fender_y_top(abs(px), pz, bvh_ref=bvh_ref) + 0.0022 + 0.0028 * (1.0 - scale * scale)
                ring.append((px, py, pz))
            rings_g.append(ring)
        _add_loft(bm_hgl, uv_hgl, rings_g,
                  lambda ir, j, nr, ns: (0.5 + 0.45 * (1.0 - ir / nr) * math.cos(2 * math.pi * j / ns),
                                         0.5 + 0.45 * (1.0 - ir / nr) * math.sin(2 * math.pi * j / ns)),
                  cap_start=False, cap_end=True, smooth=True)
    objs.append(_finish_obj(bm_hgl, "HEADLIGHT_Glas", mats["headlight_glass"], "scheinwerferglas",
                            tex_fn=tex_files["glass"], sharp_deg=60))

    # =========================================================================
    # 7. ICONIC 15" LOLA 5-SPOKE MAGNESIUM CENTER-LOCK WHEELS & FAT 1969 SLICKS
    #    3 UV zones on wheel atlas (identical for dark gunmetal & Piper Gold!):
    #      - Outer rim bead lip & hex center-lock nut -> Top-right (ALWAYS polished bright aluminum!)
    #      - Deep-dish inner barrel                   -> Mid-right (silver on gunmetal, gold on Piper!)
    #      - 5 ribbed cast-magnesium spokes & hub     -> Bot-right (gunmetal OR Piper racing gold!)
    # =========================================================================
    n_w = 48
    for w_suf, achse, ctr, diam, wid, dish_depth, export_rad in (
        ("VL", "vorn",   (FRONT_X, FRONT_R, Z_FRONT_AXLE), FRONT_D, FRONT_W, 0.055, True),
        ("VR", "vorn",   (-FRONT_X, FRONT_R, Z_FRONT_AXLE), FRONT_D, FRONT_W, 0.055, False),
        ("HL", "hinten", (REAR_X, REAR_R, Z_REAR_AXLE),    REAR_D,  REAR_W,  0.105, True),
        ("HR", "hinten", (-REAR_X, REAR_R, Z_REAR_AXLE),   REAR_D,  REAR_W,  0.105, False),
    ):
        cx, cy, cz = ctr
        rad = diam * 0.5
        sx_out = 1.0 if cx > 0 else -1.0
        rim_r = 0.198
        hw_t = wid * 0.5

        extra = {"achse": achse, "unit_ctr": list(ctr), "unit_diam": diam, "unit_wid": wid} if export_rad else {"skip_export": True}
        grp_w = "rad" if export_rad else "skip"

        # ---- 7a. Fat-Sidewall 1969 Bias-Ply Racing Slick Tire (Reifen_*) ----
        bm_t = bmesh.new()
        uv_t = bm_t.loops.layers.uv.new("UVMap")
        t_prof = [
            (-hw_t * 0.84, rim_r * 0.96),
            (-hw_t * 0.90, rim_r * 1.01),
            (-hw_t * 0.98, rim_r + (rad - rim_r) * 0.25),
            (-hw_t * 1.02, rim_r + (rad - rim_r) * 0.54),
            (-hw_t * 0.99, rim_r + (rad - rim_r) * 0.78),
            (-hw_t * 0.90, rad * 0.968),
            (-hw_t * 0.76, rad * 0.992),
            (-hw_t * 0.45, rad * 0.999),
            (0.0,          rad * 1.000),
            (hw_t * 0.45,  rad * 0.999),
            (hw_t * 0.76,  rad * 0.992),
            (hw_t * 0.90,  rad * 0.968),
            (hw_t * 0.99,  rim_r + (rad - rim_r) * 0.78),
            (hw_t * 1.02,  rim_r + (rad - rim_r) * 0.54),
            (hw_t * 0.98,  rim_r + (rad - rim_r) * 0.25),
            (hw_t * 0.90,  rim_r * 1.01),
            (hw_t * 0.84,  rim_r * 0.96),
        ]
        t_rings = [
            [(cx + sx_out * px, cy + pr * math.cos(2 * math.pi * k / n_w), cz + pr * math.sin(2 * math.pi * k / n_w))
             for (px, pr) in t_prof]
            for k in range(n_w)
        ]
        vt = [[bm_t.verts.new(to_bl(p)) for p in r] for r in t_rings]
        np_t = len(t_prof)
        for k in range(n_w):
            kn = (k + 1) % n_w
            for j in range(np_t - 1):
                f = bm_t.faces.new((vt[k][j], vt[kn][j], vt[kn][j + 1], vt[k][j + 1]))
                f.smooth = True
                u0 = 0.02 + 0.45 * (j / (np_t - 1))
                u1 = 0.02 + 0.45 * ((j + 1) / (np_t - 1))
                v0 = 1.0 - k / n_w
                v1 = 1.0 - (k + 1) / n_w
                for lp, uvc in zip(f.loops, ((u0, v0), (u0, v1), (u1, v1), (u1, v0))):
                    lp[uv_t].uv = uvc
        objs.append(_finish_obj(bm_t, f"Reifen_{w_suf}", mats["tire"], "rad",
                                grp=grp_w, tex_fn=tex_files["wheel"], extra=extra, sharp_deg=55))

        # ---- 7b. 15" Lola Deep-Dish 5-Spoke Center-Lock Rim (Felge_*) ----
        bm_r = bmesh.new()
        uv_r = bm_r.loops.layers.uv.new("UVMap")

        def uv_lip_alu(u, v):
            return (0.54 + 0.42 * u, 0.78 + 0.19 * v)  # Top-right: ALWAYS bright machined silver aluminum!

        def uv_dish(u, v):
            return (0.54 + 0.42 * u, 0.53 + 0.19 * v)  # Mid-right: deep-dish barrel (silver or Piper gold!)

        def uv_mag(u, v):
            return (0.54 + 0.42 * u, 0.04 + 0.42 * v)  # Bot-right: 5-spoke cast-magnesium star!

        lip_x = cx + sx_out * (hw_t * 0.87)
        dish_x = lip_x - sx_out * dish_depth
        inner_x = cx - sx_out * (hw_t * 0.84)

        # 1) Stepped Rim Barrel (inner dish = mat_index 1 / uv_dish; outer machined flange lip = mat_index 0 / uv_lip_alu!)
        b_prof = [
            (inner_x,                rim_r * 0.96, 1),
            (inner_x + sx_out * 0.015, rim_r * 0.86, 1),
            (dish_x - sx_out * 0.020, rim_r * 0.84, 1),
            (dish_x + sx_out * 0.010, rim_r * 0.87, 1),
            (lip_x - sx_out * 0.020, rim_r * 0.93, 1),
            (lip_x,                  rim_r * 0.97, 0),
            (lip_x + sx_out * 0.012, rim_r * 1.005, 0),
            (lip_x + sx_out * 0.010, rim_r * 1.022, 0),
            (lip_x - sx_out * 0.008, rim_r * 1.022, 0),
            (lip_x - sx_out * 0.016, rim_r * 0.96, 0),
        ]
        vb = [[bm_r.verts.new(to_bl((px, cy + pr * math.cos(2 * math.pi * k / n_w), cz + pr * math.sin(2 * math.pi * k / n_w))))
               for (px, pr, _) in b_prof] for k in range(n_w)]
        for k in range(n_w):
            kn = (k + 1) % n_w
            for j in range(len(b_prof) - 1):
                f = bm_r.faces.new((vb[k][j], vb[kn][j], vb[kn][j + 1], vb[k][j + 1]))
                f.smooth = True
                is_outer_lip = (b_prof[j][2] == 0 and b_prof[j + 1][2] == 0)
                f.material_index = 0 if is_outer_lip else 1
                uv_choice = uv_lip_alu(0.5, 0.5) if is_outer_lip else uv_dish(0.5, 0.5)
                for lp in f.loops:
                    lp[uv_r].uv = uv_choice

        # 2) Cast-Magnesium Center Hub Collar & 5 Ribbed I-Beam Spokes (mat_index = 2 / uv_mag)
        f_before_mag = len(bm_r.faces)
        hub_prof = [
            (dish_x - sx_out * 0.028, rim_r * 0.34),
            (dish_x + sx_out * 0.018, rim_r * 0.34),
            (dish_x + sx_out * 0.024, rim_r * 0.27),
            (dish_x + sx_out * 0.008, rim_r * 0.22),
        ]
        vh = [[bm_r.verts.new(to_bl((px, cy + pr * math.cos(2 * math.pi * k / 32), cz + pr * math.sin(2 * math.pi * k / 32))))
               for (px, pr) in hub_prof] for k in range(32)]
        for k in range(32):
            kn = (k + 1) % 32
            for j in range(len(hub_prof) - 1):
                f = bm_r.faces.new((vh[k][j], vh[kn][j], vh[kn][j + 1], vh[k][j + 1]))
                f.smooth = True
                f.material_index = 2
                for lp in f.loops:
                    lp[uv_r].uv = uv_mag(0.5, 0.5)

        ring_prof = [
            (dish_x - sx_out * 0.022, rim_r * 0.855),
            (dish_x + sx_out * 0.016, rim_r * 0.855),
            (dish_x + sx_out * 0.012, rim_r * 0.785),
            (dish_x - sx_out * 0.022, rim_r * 0.785),
        ]
        vr = [[bm_r.verts.new(to_bl((px, cy + pr * math.cos(2 * math.pi * k / 40), cz + pr * math.sin(2 * math.pi * k / 40))))
               for (px, pr) in ring_prof] for k in range(40)]
        for k in range(40):
            kn = (k + 1) % 40
            for j in range(len(ring_prof) - 1):
                f = bm_r.faces.new((vr[k][j], vr[kn][j], vr[kn][j + 1], vr[k][j + 1]))
                f.smooth = True
                f.material_index = 2
                for lp in f.loops:
                    lp[uv_r].uv = uv_mag(0.5, 0.5)

        for sp in range(5):
            ang = 2.0 * math.pi * sp / 5.0 + 0.18
            ca, sa = math.cos(ang), math.sin(ang)
            ta, tb = -sa, ca

            def _spoke_box_ring(rf, wt, x_back, x_front):
                return [
                    (x_back,  cy + ca * rf - ta * wt, cz + sa * rf - tb * wt),
                    (x_back,  cy + ca * rf + ta * wt, cz + sa * rf + tb * wt),
                    (x_front, cy + ca * rf + ta * wt * 0.90, cz + sa * rf + tb * wt * 0.90),
                    (x_front, cy + ca * rf - ta * wt * 0.90, cz + sa * rf - tb * wt * 0.90),
                ]
            web_rings = [
                _spoke_box_ring(rim_r * 0.28, rim_r * 0.125, dish_x - sx_out * 0.020, dish_x + sx_out * 0.008),
                _spoke_box_ring(rim_r * 0.56, rim_r * 0.115, dish_x - sx_out * 0.020, dish_x + sx_out * 0.006),
                _spoke_box_ring(rim_r * 0.84, rim_r * 0.138, dish_x - sx_out * 0.020, dish_x + sx_out * 0.005),
            ]
            _add_loft(bm_r, uv_r, web_rings, lambda ir, j, nr, ns: uv_mag(0.5, 0.5), cap_start=True, cap_end=True)

            for rib_s in (-1.0, 1.0):
                def _rib_ring(rf, off_t, wt, x_back, x_front):
                    c_y = cy + ca * rf + ta * (rib_s * off_t)
                    c_z = cz + sa * rf + tb * (rib_s * off_t)
                    return [
                        (x_back,  c_y - ta * wt, c_z - tb * wt),
                        (x_back,  c_y + ta * wt, c_z + tb * wt),
                        (x_front, c_y + ta * wt * 0.72, c_z + tb * wt * 0.72),
                        (x_front, c_y - ta * wt * 0.72, c_z - tb * wt * 0.72),
                    ]
                rib_rings = [
                    _rib_ring(rim_r * 0.29, rim_r * 0.112, rim_r * 0.028, dish_x - sx_out * 0.006, dish_x + sx_out * 0.024),
                    _rib_ring(rim_r * 0.56, rim_r * 0.104, rim_r * 0.024, dish_x - sx_out * 0.006, dish_x + sx_out * 0.022),
                    _rib_ring(rim_r * 0.84, rim_r * 0.128, rim_r * 0.028, dish_x - sx_out * 0.006, dish_x + sx_out * 0.018),
                ]
                _add_loft(bm_r, uv_r, rib_rings, lambda ir, j, nr, ns: uv_mag(0.5, 0.5), cap_start=True, cap_end=True)

        bm_r.faces.ensure_lookup_table()
        for f in bm_r.faces[f_before_mag:]:
            f.material_index = 2

        # 3) Bright Machined Silver Center-Lock Nut & Stepped Collar (mat_index = 0 / uv_lip_alu!)
        f_before_nut = len(bm_r.faces)
        _add_tube(bm_r, uv_r,
                  [(dish_x + sx_out * 0.005, cy, cz), (dish_x + sx_out * 0.026, cy, cz)],
                  [rim_r * 0.23, rim_r * 0.21], n_seg=24,
                  uv_fn=lambda ir, j, nr, ns: uv_lip_alu(0.5, 0.5))
        nut_prof = [
            (dish_x + sx_out * 0.020, rim_r * 0.185),
            (dish_x + sx_out * 0.044, rim_r * 0.180),
            (dish_x + sx_out * 0.048, rim_r * 0.140),
            (dish_x + sx_out * 0.046, rim_r * 0.105),
            (dish_x + sx_out * 0.012, rim_r * 0.095),
        ]
        vn = [[bm_r.verts.new(to_bl((px, cy + pr * math.cos(2 * math.pi * k / 6), cz + pr * math.sin(2 * math.pi * k / 6))))
               for (px, pr) in nut_prof] for k in range(6)]
        for k in range(6):
            kn = (k + 1) % 6
            for j in range(len(nut_prof) - 1):
                f = bm_r.faces.new((vn[k][j], vn[kn][j], vn[kn][j + 1], vn[k][j + 1]))
                f.smooth = False
                f.material_index = 0
                for lp in f.loops:
                    lp[uv_r].uv = uv_lip_alu(0.5, 0.5)
        bm_r.faces.ensure_lookup_table()
        for f in bm_r.faces[f_before_nut:]:
            f.material_index = 0

        obj_rim = _finish_obj(bm_r, f"Felge_{w_suf}", mats["rim_alu"], "rad",
                              grp=grp_w, tex_fn=tex_files["wheel"], extra=extra, sharp_deg=40)
        obj_rim.data.materials.append(mats["rim_dish"])
        obj_rim.data.materials.append(mats["rim_mag"])
        objs.append(obj_rim)

    return objs, obj_ref, HEADLAMPS


# ---------------- OmegaSim Binary + JSON Export (auto + auto_perf) ----------------

def _extract_mesh_buffers(objs, depsgraph, decimate_ratio=None):
    """Extract OmegaSim (E, I, teile) from Blender objects, shifting gruppe='auto' by -BODEN."""
    ecken_all, idx_all, teile = [], [], []
    e0 = i0 = 0

    for obj in objs:
        extra = json.loads(obj.get("os_extra", "{}"))
        if extra.get("skip_export"):
            continue
        is_rad = obj.get("os_gruppe") == "rad"
        uc, ud, uw = extra.get("unit_ctr"), extra.get("unit_diam"), extra.get("unit_wid")

        dec_mod = None
        if decimate_ratio is not None and decimate_ratio < 0.99:
            role = obj.get("os_rolle", "")
            if role not in ("glas", "scheinwerferglas", "scheinwerfer", "ruecklicht"):
                dec_mod = obj.modifiers.new("_TempLOD", "DECIMATE")
                dec_mod.ratio = decimate_ratio
                dec_mod.use_collapse_triangulate = True
                depsgraph.update()

        oe = obj.evaluated_get(depsgraph)
        me = oe.to_mesh()
        me.calc_loop_triangles()
        uv_layer = me.uv_layers.active.data if me.uv_layers.active else None
        cn_arr = me.corner_normals if hasattr(me, "corner_normals") and len(me.corner_normals) == len(me.loops) else None

        vert_map, verts, tris = {}, [], []
        for tri in me.loop_triangles:
            fi = []
            for li in tri.loops:
                lp = me.loops[li]
                v = me.vertices[lp.vertex_index]
                cn = cn_arr[li].vector if cn_arr is not None else (lp.normal if hasattr(lp, "normal") else v.normal)
                ax, ay, az = -v.co.x, v.co.z, v.co.y
                nx, ny, nz = -cn.x, cn.z, cn.y
                if is_rad:
                    ax, ay, az = (ax - uc[0]) / uw, (ay - uc[1]) / ud, (az - uc[2]) / ud
                    nl = math.sqrt(nx * nx * uw * uw + ny * ny * ud * ud + nz * nz * ud * ud) + 1e-9
                    nx, ny, nz = nx * uw / nl, ny * ud / nl, nz * ud / nl
                else:
                    ay -= BODEN
                u, vv = (uv_layer[li].uv[0], 1.0 - uv_layer[li].uv[1]) if uv_layer else (0.5, 0.5)
                key = (
                    lp.vertex_index,
                    int(round(nx * 400)), int(round(ny * 400)), int(round(nz * 400)),
                    int(round(u * 2000)), int(round(vv * 2000)),
                )
                vi = vert_map.get(key)
                if vi is None:
                    vi = len(verts)
                    vert_map[key] = vi
                    verts.append((ax, ay, az, nx, ny, nz, u, vv))
                fi.append(vi)
            if fi[0] != fi[1] and fi[1] != fi[2] and fi[0] != fi[2]:
                tris.extend(fi)

        oe.to_mesh_clear()
        if dec_mod is not None:
            obj.modifiers.remove(dec_mod)
            depsgraph.update()

        if not verts or not tris:
            continue

        if len(verts) <= MAX_VERTS_PER_PART:
            E = np.asarray(verts, dtype="<f4")
            I = np.asarray(tris, dtype="<u2")
            ecken_all.append(E)
            idx_all.append(I)
            t = {
                "name": obj.get("os_name", obj.name),
                "rolle": obj.get("os_rolle", "karosserie"),
                "gruppe": obj.get("os_gruppe", "auto"),
                "tex": obj.get("os_tex", ""),
                "ecke0": int(e0), "ecken": int(len(E)),
                "index0": int(i0), "indizes": int(len(I)),
            }
            if "achse" in extra:
                t["achse"] = extra["achse"]
            teile.append(t)
            e0 += len(E)
            i0 += len(I)
        else:
            tri_arr = np.asarray(tris, dtype=np.int32).reshape(-1, 3)
            chunk_idx = 0
            cur_map, cur_v, cur_i = {}, [], []
            for a, b, c in tri_arr:
                if len(cur_v) + 3 > MAX_VERTS_PER_PART:
                    E = np.asarray(cur_v, dtype="<f4")
                    I = np.asarray(cur_i, dtype="<u2")
                    ecken_all.append(E)
                    idx_all.append(I)
                    t = {
                        "name": f"{obj.get('os_name', obj.name)}_{chunk_idx}",
                        "rolle": obj.get("os_rolle", "karosserie"),
                        "gruppe": obj.get("os_gruppe", "auto"),
                        "tex": obj.get("os_tex", ""),
                        "ecke0": int(e0), "ecken": int(len(E)),
                        "index0": int(i0), "indizes": int(len(I)),
                    }
                    if "achse" in extra:
                        t["achse"] = extra["achse"]
                    teile.append(t)
                    e0 += len(E)
                    i0 += len(I)
                    chunk_idx += 1
                    cur_map, cur_v, cur_i = {}, [], []
                for idx_v in (int(a), int(b), int(c)):
                    nv = cur_map.get(idx_v)
                    if nv is None:
                        nv = len(cur_v)
                        cur_map[idx_v] = nv
                        cur_v.append(verts[idx_v])
                    cur_i.append(nv)
            if cur_i:
                E = np.asarray(cur_v, dtype="<f4")
                I = np.asarray(cur_i, dtype="<u2")
                ecken_all.append(E)
                idx_all.append(I)
                t = {
                    "name": f"{obj.get('os_name', obj.name)}_{chunk_idx}",
                    "rolle": obj.get("os_rolle", "karosserie"),
                    "gruppe": obj.get("os_gruppe", "auto"),
                    "tex": obj.get("os_tex", ""),
                    "ecke0": int(e0), "ecken": int(len(E)),
                    "index0": int(i0), "indizes": int(len(I)),
                }
                if "achse" in extra:
                    t["achse"] = extra["achse"]
                teile.append(t)
                e0 += len(E)
                i0 += len(I)

    E_tot = np.concatenate(ecken_all, axis=0)
    I_tot = np.concatenate(idx_all, axis=0)
    return E_tot, I_tot, teile


def export_omegasim(objs, headlamps):
    os.makedirs(OUT_DIR, exist_ok=True)
    depsgraph = bpy.context.evaluated_depsgraph_get()

    E_full, I_full, teile_full = _extract_mesh_buffers(objs, depsgraph, decimate_ratio=None)
    E_perf, I_perf, teile_perf = _extract_mesh_buffers(objs, depsgraph, decimate_ratio=0.52)

    with open(os.path.join(OUT_DIR, "auto.bin"), "wb") as f:
        f.write(E_full.tobytes())
        f.write(I_full.tobytes())
    with open(os.path.join(OUT_DIR, "auto_perf.bin"), "wb") as f:
        f.write(E_perf.tobytes())
        f.write(I_perf.tobytes())

    # 3 authentic, 100% brand-free / sponsor-free / plate-free / number-free liveries
    # Matches img/autos/p992gt3r/auto.json exact radTex schema!
    livree_block = {
        "paint": "lolat70_body.webp",
        "list": [
            {
                "id": "rot",
                "name": "Rot / Weiß",
                "tex": "lolat70_body.webp",
                "vorschau": "vorschau.webp",
            },
            {
                "id": "piper",
                "name": "Piper Grün",
                "tex": "lolat70_livree_piper.webp",
                "vorschau": "vorschau_piper.webp",
                "radTex": {
                    "lolat70_wheel.webp": "lolat70_wheel_gold.webp",
                },
            },
            {
                "id": "brg",
                "name": "British Racing Green",
                "tex": "lolat70_livree_brg.webp",
                "vorschau": "vorschau_brg.webp",
            },
        ],
    }

    physik_block = {
        "masse": 880.0,
        "schwerpunktHoehe": 0.25,
        "radstand": round(WHEELBASE, 4),
        "a": 1.29,
        "b": 1.12,
        "vorderachse": Z_FRONT_AXLE,
        "hinterachse": Z_REAR_AXLE,
        "laenge": CAR_LEN,
        "breite": 1.88,
        "hoehe": 0.97,
        "massenVerteilung": 0.68,
        "lenkGrad": 40.0,
        "bremsVorn": 0.56,
        "cx": 0.43,
        "stirnflaeche": 1.44,
        "auftriebVorn": 0.22,
        "auftriebHinten": 0.34,
        "fluegelVorn": 0.12,
        "fluegelHinten": 0.24,
        "leerlauf": 1500.0,
        "begrenzer": 7200.0,
        "reifen": {
            "vorn": {"radius": round(FRONT_R, 4), "breite": FRONT_W, "spur": round(FRONT_X * 2.0, 4), "bodenfreiheit": BODEN, "mu": 1.24},
            "hinten": {"radius": round(REAR_R, 4), "breite": REAR_W, "spur": round(REAR_X * 2.0, 4), "bodenfreiheit": BODEN, "mu": 1.24},
        },
        "gefedert": 800.0,
        "feder": {
            "vorn": {"k": 115000.0, "druck": 9500.0, "zug": 14000.0, "weg": 0.08, "stab": 42000.0},
            "hinten": {"k": 125000.0, "druck": 10000.0, "zug": 15000.0, "weg": 0.08, "stab": 32000.0},
        },
    }

    # Exact calibrated light coordinates in aufbau-local frame (y_world - BODEN!)
    hl0, hl1 = headlamps[0], headlamps[1]
    lichter_block = {
        "front": [
            [round(hl0[0], 3), round(hl0[1] - BODEN, 3), round(hl0[2] + 0.025, 3), 0.10],
            [round(-hl0[0], 3), round(hl0[1] - BODEN, 3), round(hl0[2] + 0.025, 3), 0.10],
            [round(hl1[0], 3), round(hl1[1] - BODEN, 3), round(hl1[2] + 0.025, 3), 0.085],
            [round(-hl1[0], 3), round(hl1[1] - BODEN, 3), round(hl1[2] + 0.025, 3), 0.085],
        ],
        "rueck": [
            [0.578, round(0.628 - BODEN, 3), -2.035, 0.09],
            [-0.578, round(0.628 - BODEN, 3), -2.035, 0.09],
        ],
        "brems": [
            [0.578, round(0.628 - BODEN, 3), -2.035, 0.12],
            [-0.578, round(0.628 - BODEN, 3), -2.035, 0.12],
        ],
    }

    steckbrief_block = {
        "charakter": {
            "de": "Legendärer 1969er Le-Mans-Sportprototyp mit extrem flacher Keilnase, hochgezogenen Fastback-Streben, sichtbaren V8-Ansaugtrichtern, Kamm-Heck mit geteiltem Alu-Spoiler und 5-Speichen-Magnesiumfelgen.",
            "en": "Iconic 1969 Le Mans sports prototype with razor-low wedge nose, high fastback buttresses, exposed V8 velocity stacks, Kamm tail with split aluminum spoiler tabs, and 5-spoke magnesium wheels.",
            "es": "Legendario prototipo de Le Mans de 1969 con morro ultrabajo, contrafuertes fastback altos, trompetas V8 visibles, cola Kamm con alerones partidos de aluminio y llantas de magnesio de 5 radios.",
        },
        "motor": {
            "de": "5,0 l V8 Sauger (ca. 450 PS)",
            "en": "5.0 L V8 NA (~450 hp)",
            "es": "5,0 L V8 atmosférico (~450 CV)",
        },
    }

    meta_full = {
        "name": "Lola T70 Mk3B",
        "kennung": "lolat70",
        "quelle": "Eigenbau in Blender 5.3 (tools/blender_lolat70.py) nach Lola-T70-Mk3B-Referenzfotos",
        "lizenz": "AGPL-3.0 (eigenes OmegaSim-Modell, siehe LIZENZ.txt)",
        "koordinaten": "m; +x links, +y oben, +z vorn",
        "ecken": int(len(E_full)),
        "indizes": int(len(I_full)),
        "indexAb": int(E_full.nbytes),
        "schritt": 32,
        "schatten": "shadow.png",
        "lichter": lichter_block,
        "haube": {"vor": 0.78, "hoch": 0.72},
        "physik": physik_block,
        "teile": teile_full,
        "perf": "auto_perf",
        "livree": livree_block,
        "steckbrief": steckbrief_block,
    }

    # auto_perf.json MUST NOT contain "haube" (verified by kamera_audit.py!)
    meta_perf = {
        "name": "Lola T70 Mk3B",
        "kennung": "lolat70",
        "quelle": "Eigenbau in Blender 5.3 (tools/blender_lolat70.py) nach Lola-T70-Mk3B-Referenzfotos",
        "lizenz": "AGPL-3.0 (eigenes OmegaSim-Modell, siehe LIZENZ.txt)",
        "koordinaten": "m; +x links, +y oben, +z vorn",
        "ecken": int(len(E_perf)),
        "indizes": int(len(I_perf)),
        "indexAb": int(E_perf.nbytes),
        "schritt": 32,
        "schatten": "shadow.png",
        "lichter": lichter_block,
        "physik": physik_block,
        "teile": teile_perf,
        "livree": livree_block,
        "steckbrief": steckbrief_block,
    }

    with open(os.path.join(OUT_DIR, "auto.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_full, f, ensure_ascii=False, indent=1)
    with open(os.path.join(OUT_DIR, "auto_perf.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_perf, f, ensure_ascii=False, indent=1)

    # Clean contact shadow PNG
    im = Image.new("RGBA", (256, 512), (0, 0, 0, 0))
    ImageDraw.Draw(im).rounded_rectangle([24, 18, 232, 494], radius=58, fill=(0, 0, 0, 215))
    im.filter(ImageFilter.GaussianBlur(18)).save(os.path.join(OUT_DIR, "shadow.png"))

    with open(os.path.join(OUT_DIR, "LIZENZ.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write(
            "Lola T70 Mk3B (lolat70)\n"
            "Eigenbau fuer OmegaSim in Blender 5.3 (tools/blender_lolat70.py) nach Lola-T70-Mk3B-Referenzfotos.\n"
            "Markenfreie Lackierungen: Rot / Weiss (Standard), Piper Gruen (Goldfelgen) und British Racing Green.\n"
            "Lizenz: AGPL-3.0 (wie OmegaSim).\n"
        )

    print(f"LOLA T70 Mk3B EXPORT (auto):      {len(E_full)} verts, {len(I_full)//3} tris, {len(teile_full)} parts")
    print(f"LOLA T70 Mk3B EXPORT (auto_perf): {len(E_perf)} verts, {len(I_perf)//3} tris, {len(teile_perf)} parts")


# ---------------- High-Res Cycles Studio & Reference Comparison Renders ----------------

def _look_at(cam, tgt):
    cam.rotation_euler = (Vector(tgt) - cam.location).to_track_quat("-Z", "Y").to_euler()


def _setup_studio_scene():
    scene = bpy.context.scene
    dev = cycles_utils.setup_cycles(scene, samples=64, use_denoise=True, prefer_gpu=True)
    scene.cycles.max_bounces = 8
    scene.cycles.glossy_bounces = 4
    scene.cycles.transmission_bounces = 6
    scene.cycles.transparent_max_bounces = 8
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = -0.15

    # Balanced daylight-studio gradient dome (brings out deep BRG emerald, Piper green, scarlet red & gleaming chrome!)
    world = bpy.data.worlds.new("LolaWorld")
    scene.world = world
    if not world.use_nodes:
        world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sp = nt.nodes.new("ShaderNodeSeparateXYZ")
    rm = nt.nodes.new("ShaderNodeValToRGB")
    rm.color_ramp.elements[0].position = 0.0
    rm.color_ramp.elements[0].color = (0.10, 0.11, 0.13, 1.0)
    e_hor = rm.color_ramp.elements.new(0.47)
    e_hor.color = (0.26, 0.28, 0.32, 1.0)
    e_sky = rm.color_ramp.elements.new(0.55)
    e_sky.color = (0.58, 0.62, 0.68, 1.0)
    rm.color_ramp.elements[-1].position = 1.0
    rm.color_ramp.elements[-1].color = (0.36, 0.42, 0.52, 1.0)
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(tc.outputs["Generated"], sp.inputs["Vector"])
    nt.links.new(sp.outputs["Z"], rm.inputs["Fac"])
    nt.links.new(rm.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 0.85
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    # Balanced automotive studio softboxes lighting front, sides, rear Kamm tail & open V8 velocity stacks!
    for name, loc, tgt, en, sx_l, sy_l, col in (
        ("OverheadRibbon", (0.0,  0.1, 4.8),  (0.0, -0.2, 0.48), 210, 0.70, 3.6, (1.0, 0.99, 0.97)),
        ("KeyFrontLeft",   (-5.0, 5.0, 2.8),  (0.0,  0.2, 0.45), 390, 2.8,  1.8, (1.0, 0.97, 0.93)),
        ("FillFrontRight", (5.2,  3.8, 2.5),  (0.0,  0.1, 0.45), 340, 3.2,  1.8, (0.94, 0.97, 1.0)),
        ("RearKey",        (1.6, -5.8, 3.0),  (0.0, -1.2, 0.50), 340, 3.4,  1.4, (0.98, 0.99, 1.0)),
        ("RearLowFill",    (-2.2,-4.6, 1.2),  (0.0, -1.8, 0.45), 140, 2.4,  0.9, (0.95, 0.97, 1.0)),
    ):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.shape = "RECTANGLE"
        ld.energy = en
        ld.size = sx_l
        ld.size_y = sy_l
        ld.color = col
        lo = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(lo)
        lo.location = loc
        _look_at(lo, tgt)

    # Neutral matte studio floor
    bpy.ops.mesh.primitive_plane_add(size=50.0, location=(0.0, 0.0, 0.0))
    floor = bpy.context.active_object
    fm = bpy.data.materials.new("LolaFloor")
    if not fm.use_nodes:
        fm.use_nodes = True
    fb = fm.node_tree.nodes.get("Principled BSDF")
    fb.inputs["Base Color"].default_value = (0.28, 0.29, 0.31, 1.0)
    fb.inputs["Roughness"].default_value = 0.72
    floor.data.materials.append(fm)

    cd = bpy.data.cameras.new("Cam")
    cam = bpy.data.objects.new("Cam", cd)
    scene.collection.objects.link(cam)
    scene.camera = cam
    return scene, cam, cd, floor, dev


def render_previews_and_proofs(mats, tmp_pngs, proof_dir):
    scene, cam, cd, floor, dev = _setup_studio_scene()

    def shoot(path, loc, tgt, lens, w, h, transp=False, samples=64):
        scene.cycles.samples = samples
        cd.lens = lens
        cam.location = loc
        _look_at(cam, tgt)
        scene.render.resolution_x = w
        scene.render.resolution_y = h
        scene.render.film_transparent = transp
        scene.render.image_settings.file_format = "PNG"
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)

    def render_vorschau(out_webp_path):
        floor.hide_render = True
        ptmp = os.path.join(tempfile.gettempdir(), "lola_prev_v5.png")
        shoot(ptmp, (-5.1, 4.1, 1.28), (0.0, 0.0, 0.42), 52.0, 640, 360, transp=True, samples=56)
        rgba = Image.open(ptmp).convert("RGBA")
        sh = Image.new("RGBA", rgba.size, (0, 0, 0, 0))
        ys, xs = np.nonzero(np.asarray(rgba.getchannel("A"), dtype=np.float32) > 25)
        if len(xs):
            m = Image.new("L", rgba.size, 0)
            ImageDraw.Draw(m).ellipse(
                [int(xs.min()) + 16, int(ys.max()) - 22, int(xs.max()) - 16, int(ys.max()) + 6],
                fill=135,
            )
            sh.putalpha(m.filter(ImageFilter.GaussianBlur(10)))
        sh.alpha_composite(rgba)
        vorschau_bilder.auf_hintergrund(sh).save(out_webp_path, "WEBP", quality=88, method=6)
        try:
            os.remove(ptmp)
        except OSError:
            pass

    # 1. Studio Garage Previews (identical Cycles studio framing for all 3 liveries; Piper WITH GOLD wheels!)
    swap_mat_tex(mats["body"], tmp_pngs["body"])
    set_wheel_finish(mats, tmp_pngs, gold=False)
    render_vorschau(os.path.join(OUT_DIR, "vorschau.webp"))

    swap_mat_tex(mats["body"], tmp_pngs["piper"])
    set_wheel_finish(mats, tmp_pngs, gold=True)
    render_vorschau(os.path.join(OUT_DIR, "vorschau_piper.webp"))

    swap_mat_tex(mats["body"], tmp_pngs["brg"])
    set_wheel_finish(mats, tmp_pngs, gold=False)
    render_vorschau(os.path.join(OUT_DIR, "vorschau_brg.webp"))

    # 2. High-Resolution Dead-On Reference-Matched Comparison Renders (matching 32605-32612!)
    if proof_dir:
        os.makedirs(proof_dir, exist_ok=True)
        floor.hide_render = False

        # BRG livery dead-on front (vs 32608.jpg) & dead-on rear (vs 32609.jpg)
        swap_mat_tex(mats["body"], tmp_pngs["brg"])
        set_wheel_finish(mats, tmp_pngs, gold=False)
        shoot(os.path.join(proof_dir, "v3_front_deadon.png"),
              (0.0, 6.45, 0.72), (0.0, 0.25, 0.42), 78.0, 1024, 680, samples=72)
        shoot(os.path.join(proof_dir, "v3_rear_deadon.png"),
              (0.0, -5.25, 1.32), (0.0, -0.85, 0.50), 62.0, 1024, 680, samples=72)

        # Pure side profile (vs 32607.jpg — nose RIGHT, tail LEFT!)
        shoot(os.path.join(proof_dir, "v3_side_pure.png"),
              (9.60, 0.0, 0.56), (0.0, 0.0, 0.46), 68.0, 1024, 640, samples=64)

        # PIPER GREEN with GOLD 5-spoke wheels (vs 32605.jpg & 32606.jpg!)
        swap_mat_tex(mats["body"], tmp_pngs["piper"])
        set_wheel_finish(mats, tmp_pngs, gold=True)
        shoot(os.path.join(proof_dir, "v3_piper_front34.png"),
              (4.55, 4.15, 0.92), (0.0, 0.05, 0.44), 56.0, 1024, 640, samples=72)
        shoot(os.path.join(proof_dir, "v3_piper_side34.png"),
              (-4.85, 3.65, 0.96), (0.0, 0.02, 0.44), 56.0, 1024, 640, samples=64)

        # ROT livery high rear 3/4 (vs 32611/32610) & high front 3/4 (vs 32612)
        swap_mat_tex(mats["body"], tmp_pngs["body"])
        set_wheel_finish(mats, tmp_pngs, gold=False)
        shoot(os.path.join(proof_dir, "v3_rot_rear34_high.png"),
              (3.25, -4.35, 1.98), (0.0, -0.22, 0.48), 54.0, 1024, 640, samples=72)
        shoot(os.path.join(proof_dir, "v3_rot_front34.png"),
              (-3.25, 4.05, 2.02), (0.0, 0.04, 0.46), 54.0, 1024, 640, samples=72)

    print(f"Lola T70 Mk3B v5 studio & reference comparison renders done on {dev}")


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--proof-dir", default="")
    args = ap.parse_args(argv)

    os.makedirs(OUT_DIR, exist_ok=True)
    cycles_utils.clear_scene()

    with tempfile.TemporaryDirectory() as tex_dir:
        tex_files, tmp_pngs = generate_textures(tex_dir)
        mats = {
            "body": make_pbr_mat("Lola_Body", tmp_pngs["body"], rough=0.085, metal=0.02, coat=0.92, coat_rough=0.026, spec=0.54),
            "details": make_pbr_mat("Lola_Details", tmp_pngs["details"], rough=0.46, metal=0.14, coat=0.04, spec=0.40),
            "chrome": make_pbr_mat("Lola_Chrome", tmp_pngs["details"], rough=0.14, metal=0.95, coat=0.10, spec=0.85),
            "interior": make_pbr_mat("Lola_Interior", tmp_pngs["details"], rough=0.72, metal=0.04, coat=0.0, spec=0.25),
            "lamp_front": make_pbr_mat("Lola_LampFront", tmp_pngs["details"], rough=0.06, metal=0.65, coat=1.0, coat_rough=0.01),
            "lamp_red": make_pbr_mat("Lola_LampRed", tmp_pngs["details"], rough=0.08, metal=0.05, coat=1.0, coat_rough=0.01),
            "tire": make_pbr_mat("Lola_Tire", tmp_pngs["wheel"], rough=0.82, metal=0.0, coat=0.0, spec=0.20),
            "rim_alu": make_pbr_mat("Lola_RimAlu", tmp_pngs["wheel"], rough=0.10, metal=0.96, coat=0.15, spec=0.90),
            "rim_dish": make_pbr_mat("Lola_RimDish", tmp_pngs["wheel"], rough=0.11, metal=0.96, coat=0.12, spec=0.85),
            "rim_mag": make_pbr_mat("Lola_RimMag", tmp_pngs["wheel"], rough=0.34, metal=0.78, coat=0.0, spec=0.50),
            "glass": make_pbr_mat("Lola_Glass", tmp_pngs["glass"], is_glass=True, glass_alpha=0.15),
            "headlight_glass": make_pbr_mat("Lola_HeadlightGlass", tmp_pngs["glass"], is_glass=True, glass_alpha=0.07),
        }
        objs, _obj_ref, headlamps = build_lolat70(mats, tex_files)
        export_omegasim(objs, headlamps)
        render_previews_and_proofs(mats, tmp_pngs, args.proof_dir)


if __name__ == "__main__":
    main()
