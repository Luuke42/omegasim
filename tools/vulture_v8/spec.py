#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Shared parametric engineering blueprint, coordinate helpers, spline evaluators,
non-overlapping 5-island + swatch UV atlas contract, and BMesh primitives for the
100% original AGPL-3.0 Blender 5.3 Eigenbau of the Vulture V8 GT3 (img/autos/vulture_v8/).

Every specialist builder module (body.py, mechanics.py, wheels.py, textures.py,
and tools/blender_vulture_v8.py) imports its exact dimensions, spline profiles,
cutout envelopes, and UV coordinate maps from here so every component mates to
sub-millimeter precision against our 4-view orthographic blueprints and 9 studio
reference angles.

Coordinate conventions:
  - OmegaSim world: +X = Left, +Y = Up (road = 0), +Z = Front
  - Blender world:  to_bl((x, y, z)) -> (-x, +z, +y)  [even permutation, det = +1]
"""
import json
import math
import os

import numpy as np

try:
    import bpy
    import bmesh
    from mathutils import Euler, Matrix, Vector
except ImportError:
    bpy = None
    bmesh = None
    Euler = None
    Matrix = None
    Vector = None

HERE = os.path.dirname(os.path.abspath(__file__))
TOOLS_DIR = os.path.dirname(HERE)
REPO = os.path.dirname(TOOLS_DIR)
OUT_DIR = os.path.join(REPO, "img", "autos", "vulture_v8")

# ---------------- Exact Vulture V8 GT3 Master Dimensions (Blueprint-Locked!) ----------------
CAR_LEN = 4.630
Z_TAIL_BODY = -2.215     # Painted rear fascia trailing edge
Z_TAIL_EXT = -2.315      # Rear wing / diffuser aft-most plane
Z_NOSE_BODY = 2.217      # Pointed painted nose prow
Z_NOSE_EXT = 2.315       # Carbon front splitter leading edge

Z_FRONT_AXLE = 1.1888
Z_REAR_AXLE = -1.4289
WHEELBASE = Z_FRONT_AXLE - Z_REAR_AXLE  # 2.6177 m

CAR_WIDTH = 2.1309       # Including wing mirrors (body width = 1.992 m)
BODY_HALF_W_MAX = 0.996
CAR_HEIGHT_ROOF = 1.168  # Roofline apex (roof pitot antenna reaches 1.380 m)
CAR_HEIGHT_TOTAL = 1.3822
BODEN = 0.050            # OmegaSim WebGL ground-clearance lift for gruppe='auto'
Y_FLOOR = 0.108          # Flat carbon undertray bottom in world coords (local y = 0.058 m)

# 18" Forged 10-Y-Spoke Center-Lock GT3 Wheels + Racing Slicks
FRONT_X = 0.8346         # spur / 2 (1.6692 / 2)
FRONT_R = 0.3290
FRONT_D = FRONT_R * 2.0
FRONT_W = 0.3140
FRONT_ARCH_R = 0.354     # Tight circular wheel-arch cutout radius

REAR_X = 0.8261          # spur / 2 (1.6522 / 2)
REAR_R = 0.3389
REAR_D = REAR_R * 2.0
REAR_W = 0.3335
REAR_ARCH_R = 0.365      # Tight circular wheel-arch cutout radius

# Driver, Hood Camera & VR Cockpit Anchors (Preserved 1:1 with existing cockpit.bin!)
VR_EYE = (0.316, 0.878, -0.275)
HAUBE_VOR = 0.85
HAUBE_HOCH = 1.04

# Wing, Splitter, Boomerang, Lamp & V8 Bay Envelopes (World Coords — V2 IoU-Locked!)
WING_HALF_SPAN = 0.846
WING_Y_BASE = 1.032
WING_Y_TOP = 1.102
WING_Z_LEAD = -1.940
WING_Z_TRAIL = -2.305

SPLITTER_HALF_W = 0.980
SPLITTER_Y = 0.106
SPLITTER_Z_LEAD = 2.312

# Mirror Anchors (V2 IoU-Locked: lowered 3.5 cm onto exact ref mirror!)
MIRROR_L_POS = (0.985, 0.830, 0.415)
MIRROR_R_POS = (-0.985, 0.830, 0.415)

# Texture filenames inside img/autos/vulture_v8/ (Preserves exact VF_LIVREES contract!)
TEX_FILES = {
    "body_gelbschwarz": "c8r_livree_gelbschwarz.webp",
    "body_schwarzgelb": "c8r_livree_schwarzgelb.webp",
    "body_weissrot":    "c8r_livree_weissrot.webp",
    "details":          "vulture_v8_details.webp",
    "glass":            "vulture_v8_glass.webp",
    "wheel":            "vulture_v8_wheel.webp",
}

MAX_VERTS_PER_PART = 54000


# ---------------- Math & Spline Helpers ----------------

def to_bl(p):
    """OmegaSim (+x left, +y up, +z front) -> Blender (-x, +z, +y), det = +1."""
    return Vector((-float(p[0]), float(p[2]), float(p[1])))


def from_bl(v):
    """Blender (bx, by, bz) -> OmegaSim (ax, ay, az)."""
    return (-float(v.x), float(v.z), float(v.y))


def clamp(v, lo, hi):
    return lo if v < lo else (hi if v > hi else v)


def smoothstep(e0, e1, x):
    sp = e1 - e0
    if abs(sp) < 1e-8:
        return 1.0 if x >= e1 else 0.0
    t = clamp((x - e0) / sp, 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def hermite(pts, z):
    """Monotone cubic Hermite (Fritsch-Carlson) interpolation over ascending (z, val) points."""
    if z <= pts[0][0]:
        return pts[0][1]
    if z >= pts[-1][0]:
        return pts[-1][1]
    n = len(pts)
    for i in range(n - 1):
        z0, y0 = pts[i]
        z1, y1 = pts[i + 1]
        if z0 <= z <= z1:
            h = max(1e-7, z1 - z0)
            t = (z - z0) / h
            if i == 0:
                m0 = (y1 - y0) / h
            else:
                zm, ym = pts[i - 1]
                s0 = (y0 - ym) / max(1e-7, z0 - zm)
                s1 = (y1 - y0) / h
                m0 = 0.0 if s0 * s1 <= 0.0 else 2.0 * s0 * s1 / (s0 + s1)
            if i + 2 >= n:
                m1 = (y1 - y0) / h
            else:
                zp, yp = pts[i + 2]
                s0 = (y1 - y0) / h
                s1 = (yp - y1) / max(1e-7, zp - z1)
                m1 = 0.0 if s0 * s1 <= 0.0 else 2.0 * s0 * s1 / (s0 + s1)
            t2 = t * t
            t3 = t2 * t
            return (
                (2 * t3 - 3 * t2 + 1) * y0
                + (t3 - 2 * t2 + t) * h * m0
                + (-2 * t3 + 3 * t2) * y1
                + (t3 - t2) * h * m1
            )
    return pts[-1][1]


# ---------------- Blueprint-Locked Vulture V8 GT3 Profile Curves (Calibrated to 4-View Ortho!) ----------------

# 1. Plan-view outer body half-width |x|(z) (mirrors excluded — mirrors attach at z=0.41)
HALF_W_PTS = [
    (-2.215, 0.878),  # Crisp chiseled outer rear fascia corner
    (-2.120, 0.922),
    (-1.960, 0.968),
    (-1.750, 0.989),  # Broad muscular rear widebody quarter
    (-1.429, 0.989),  # Rear axle arch peak
    (-1.050, 0.989),  # Leading edge of muscular rear haunch / boomerang intake mouth
    (-0.820, 0.976),  # Upper boomerang blade overhang
    (-0.560, 0.960),
    (-0.340, 0.922),  # Sweeping inward behind door
    (-0.080, 0.904),  # Taut sculpted mid-door waist
    ( 0.250, 0.892),  # Forward door panel
    ( 0.560, 0.902),  # Trailing pocket behind front-fender extractor vent
    ( 0.720, 0.978),  # Wide flared front-fender aero trailing blade
    ( 0.960, 0.989),
    ( 1.189, 0.989),  # Front axle widebody arch peak
    ( 1.530, 0.988),  # Broad front fender cheek
    ( 1.740, 0.962),  # Sleek tapered outer front bumper corner (V2: removed green top-down bulge!)
    ( 1.880, 0.878),  # Angular C8 front bumper bevel
    ( 2.000, 0.742),
    ( 2.105, 0.545),
    ( 2.175, 0.320),
    ( 2.217, 0.135),  # Sharp signature C8 pointed center prow
]

# 2. Lower rocker / floor edge height y_bot(z)
Y_BOT_PTS = [
    (-2.215, 0.135),  # Lower rear diffuser edge
    (-1.850, 0.115),
    (-1.200, 0.108),  # Flat GT3 carbon side-skirt bottom
    ( 0.900, 0.108),
    ( 1.650, 0.108),
    ( 2.050, 0.108),
    ( 2.217, 0.114),  # Meets flat carbon splitter cleanly
]

# 3. Centerline upper body spine y_center(z) (x = 0, excluding roof antenna)
Y_CENTER_NOSE_PTS = [
    ( 0.935, 0.785),  # Windshield cowl base
    ( 1.120, 0.782),  # Hood bridge behind extractor
    ( 1.380, 0.752),  # Centerline reference surface (carved down inside hood extractor well!)
    ( 1.615, 0.708),  # Front lip of hood extractor duct
    ( 1.785, 0.658),  # Sculpted sloping C8 nose hood
    ( 1.955, 0.602),
    ( 2.085, 0.546),
    ( 2.165, 0.498),
    ( 2.217, 0.452),  # Razor-crisp C8 nose beak crease!
]

Y_ROOF_SPINE_PTS = [
    (-2.215, 0.835),  # Rear trunk lip above VULTURE bar & taillights
    (-2.040, 0.876),  # Checkered rear deck under swan-neck wing
    (-1.820, 0.910),
    (-1.620, 0.936),  # Rear edge of tapered V8 engine window
    (-1.429, 0.984),  # Sloping mid-engine glass hatch
    (-1.150, 1.040),
    (-0.820, 1.098),
    (-0.520, 1.148),  # Rear roof header / engine hatch front lip
    (-0.260, 1.168),  # Roof crown apex (matches 1.168 m ortho side!)
    ( 0.000, 1.166),
    ( 0.190, 1.152),  # Windshield top header (V2: locked to ref windshield!)
    ( 0.420, 1.084),  # Steeply raked jet-fighter wraparound windshield (+2.9 cm to eliminate side red sliver!)
    ( 0.680, 0.946),
    ( 0.935, 0.790),  # Windshield cowl base
]

# 4. Outer fender / shoulder crestline height y_fender(z) (around |x| ~ 0.70..0.92)
Y_FENDER_CREST_PTS = [
    (-2.215, 0.858),  # Crisp angular outer tail corner above chevron taillights
    (-2.020, 0.892),
    (-1.760, 0.916),
    (-1.429, 0.926),  # Muscular rear wheel-arch crown (encloses 0.339 m tire cleanly!)
    (-1.140, 0.978),  # High swept rear buttress shoulder
    (-0.860, 0.968),  # Sweeping forward over boomerang intake mouth
    (-0.560, 0.898),  # Crisp downward sweep into door top
    (-0.220, 0.836),  # Taut door beltline
    ( 0.220, 0.806),  # Forward door shoulder under wing mirror
    ( 0.580, 0.792),  # Base of A-pillar / front-fender extractor crease
    ( 0.900, 0.786),
    ( 1.189, 0.787),  # Front wheel-arch crest peak (matches 0.787 m blueprint!)
    ( 1.480, 0.752),
    ( 1.720, 0.682),  # Sweeping sharply over angular blade headlights
    ( 1.920, 0.582),
    ( 2.060, 0.492),
    ( 2.165, 0.426),
    ( 2.217, 0.386),  # Outer front nose corner bevel
]

# 5. Cabin greenhouse / fastback buttress inner half-width |x_cabin|(z) (V2: sleeker tumblehome!)
CABIN_HALF_W_PTS = [
    (-1.720, 0.255),  # Rear apex of tapered V-shaped mid-engine window
    (-1.380, 0.375),
    (-1.020, 0.485),  # Fastback buttress inner glass rail
    (-0.680, 0.595),  # Rear C-pillar / quarter sail
    (-0.420, 0.672),  # Rear edge of side window
    (-0.080, 0.690),  # Widest cabin beltline (V2: -2.5 cm tighter shoulder tumblehome!)
    ( 0.260, 0.686),  # A-pillar beltline base
    ( 0.580, 0.642),  # Wraparound windshield lower sweep
    ( 0.780, 0.562),
    ( 0.935, 0.468),  # Windshield cowl corner width
]

# 6. Roof cant-rail / top greenhouse half-width |x_roof|(z) (V2: tighter sleek fighter-jet canopy!)
ROOF_HALF_W_PTS = [
    (-0.520, 0.515),  # Rear roof header corner
    (-0.220, 0.538),  # Mid-roof width
    ( 0.080, 0.532),
    ( 0.220, 0.512),  # Windshield top header corner
]


def half_width(z):
    return hermite(HALF_W_PTS, z)


def y_bot(z):
    return hermite(Y_BOT_PTS, z)


def y_fender_crest(z):
    return hermite(Y_FENDER_CREST_PTS, z)


def y_center_deck(z):
    if z >= 0.935:
        return hermite(Y_CENTER_NOSE_PTS, z)
    return hermite(Y_ROOF_SPINE_PTS, z)


def cabin_half_w(z):
    return hermite(CABIN_HALF_W_PTS, z)


def roof_half_w(z):
    return hermite(ROOF_HALF_W_PTS, z)


def eval_hood_extractor_depth(ax, z):
    """Depth (m) of the iconic deeply recessed central C8.R hood hot-air radiator extractor well.
    Spans z in [0.98..1.58], |x| <= 0.35 (wider at front, tapering gently toward cowl).
    Returns positive depression in meters (0 outside)."""
    if z < 0.94 or z > 1.62 or ax > 0.42:
        return 0.0
    # Slight trapezoidal taper: half-width 0.355 at front (z=1.50), 0.305 at rear (z=1.02)
    t_z = clamp((z - 1.00) / 0.54, 0.0, 1.0)
    hw_duct = 0.305 + 0.055 * t_z
    mx = 1.0 - smoothstep(hw_duct - 0.045, hw_duct + 0.015, ax)
    mz_rear = smoothstep(0.96, 1.06, z)
    mz_front = 1.0 - smoothstep(1.48, 1.59, z)
    # Deeper toward front radiator core (up to 24 cm drop at z=1.45), ramping smoothly up to rear cowl
    ramp = 0.32 + 0.68 * smoothstep(1.00, 1.44, z)
    return 0.245 * mx * mz_rear * mz_front * ramp


def eval_boomerang_recess(z, y):
    """Inward lateral carving (m) of the signature C8.R side boomerang air-intake bay & door sculpt.
    Returns positive inward X-offset (0 outside)."""
    # Primary deep triangular/trapezoidal intake mouth behind door: z in [-1.02..-0.34], y in [0.16..0.76]
    # Forward edge angles sharply forward as y rises (classic C8 boomerang arrow pointing forward at y~0.62!)
    apex_y = 0.62
    z_front_edge = -0.32 - 0.46 * abs(y - apex_y) / 0.46
    z_rear_edge = -0.96 + 0.14 * clamp((y - 0.20) / 0.55, 0.0, 1.0)
    if z > z_front_edge + 0.08 or z < z_rear_edge - 0.08 or y < 0.14 or y > 0.80:
        return 0.0
    m_front = 1.0 - smoothstep(z_front_edge - 0.09, z_front_edge + 0.03, z)
    m_rear = smoothstep(z_rear_edge - 0.04, z_rear_edge + 0.08, z)
    m_y = smoothstep(0.16, 0.24, y) * (1.0 - smoothstep(0.69, 0.77, y))
    # Deepest right inside the mesh mouth (z ~ -0.78..-0.55): up to 16 cm carved inward!
    deep = 0.155 * m_front * m_rear * m_y
    return deep


def eval_fender_vent_recess(z, y):
    """Inward carving (m) of the vertical front-fender trailing brake/arch extractor behind front wheel."""
    if z < 0.48 or z > 0.82 or y < 0.13 or y > 0.78:
        return 0.0
    m_z = smoothstep(0.50, 0.58, z) * (1.0 - smoothstep(0.70, 0.79, z))
    m_y = smoothstep(0.14, 0.21, y) * (1.0 - smoothstep(0.69, 0.76, y))
    return 0.075 * m_z * m_y


def eval_body_deck_y(ax, z, include_hood_duct=True):
    """Evaluate exact outer upper body deck height y(abs_x, z) for the sculpted Vulture V8 GT3."""
    hw = max(0.08, half_width(z))
    u = clamp(ax / hw, 0.0, 1.0)
    yf = y_fender_crest(z)

    if z >= 0.935:
        yc = hermite(Y_CENTER_NOSE_PTS, z)
        nose_fade = 1.0 - smoothstep(2.10, Z_NOSE_BODY, z)
        # Chiseled C8 front fenders: proud muscular fender peaks at u~0.72, crisp center crease!
        fender_ridge = math.exp(-((u - 0.74) / 0.29) ** 2)
        shoulder_blend = smoothstep(0.28, 0.68, u)
        outer_roll = smoothstep(0.84, 1.00, u)
        f_arch_guard = math.exp(-((z - Z_FRONT_AXLE) / 0.38) ** 2)
        roll_amp = 0.095 - 0.045 * f_arch_guard
        y_top = yc + (yf - yc) * clamp(0.32 * shoulder_blend + 0.72 * fender_ridge, 0.0, 1.0) * (0.35 + 0.65 * nose_fade)
        y_top -= max(0.020, roll_amp) * (outer_roll ** 2.1) * nose_fade
        if include_hood_duct:
            y_top -= eval_hood_extractor_depth(ax, z)
        return y_top

    # Mid & Rear deck (fastback twin buttresses flanking tapered V8 hatch + muscular rear haunches!)
    yc_deck = hermite([
        (-2.215, 0.835),
        (-2.020, 0.876),
        (-1.760, 0.916),
        (-1.429, 0.958),
        (-1.050, 1.015),
        (-0.680, 1.068),
        (-0.420, 0.875),
        ( 0.000, 0.818),
        ( 0.450, 0.790),
        ( 0.935, 0.785),
    ], z)
    # Sculpted twin fastback buttresses over z in [-1.72..-0.42] rising proud outside the V8 glass!
    buttress_z = smoothstep(-1.82, -1.50, z) * (1.0 - smoothstep(-0.56, -0.38, z))
    cw_v8 = cabin_half_w(z)
    u_v8 = clamp(cw_v8 / hw, 0.20, 0.78)
    buttress_ridge = math.exp(-((u - (u_v8 + 0.14)) / 0.18) ** 2) * buttress_z
    # Gentle recessed engine-bay trough inside |x| < cw_v8 for z in [-1.66..-0.54]
    in_v8 = (1.0 - smoothstep(cw_v8 - 0.03, cw_v8 + 0.03, ax)) * smoothstep(-1.68, -1.56, z) * (1.0 - smoothstep(-0.58, -0.46, z))

    haunch_u = smoothstep(0.45, 0.80, u)
    outer_roll = smoothstep(0.84, 1.00, u)
    r_arch_guard = math.exp(-((z - Z_REAR_AXLE) / 0.38) ** 2)
    tail_sharp = smoothstep(-1.95, -2.215, z)
    roll_amp = (0.105 - 0.055 * r_arch_guard) * (1.0 - 0.75 * tail_sharp)

    y_top = yc_deck + (yf - yc_deck) * haunch_u + 0.038 * buttress_ridge - 0.055 * in_v8
    y_top -= max(0.015, roll_amp) * (outer_roll ** 2.2)
    return y_top


# ---------------- Unified Non-Overlapping 2048x2048 Body UV Atlas Layout ----------------
# Pixel coordinates (px, py) in [0..2048] top-down (PIL) — 100% right-handed (ZERO mirrored text!):
#   Island TOP   : px=[32..1632] (z: -2.35..+2.35), py=[32..752]    (x: +1.02..-1.02)
#   Island LEFT  : px=[32..1632] (z: +2.35..-2.35), py=[792..1172]  (y: 1.24..0.06)
#   Island RIGHT : px=[32..1632] (z: -2.35..+2.35), py=[1212..1592] (y: 1.24..0.06)
#   Island REAR  : px=[32..772]  (x: +1.02..-1.02), py=[1640..2016] (y: 1.04..0.06)
#   Island FRONT : px=[820..1560](x: -1.02..+1.02), py=[1640..2016] (y: 1.04..0.06)
#   Island SWATCH: px=[1680..2016], py=[32..2016]   (base paint / accent swatches for mirrors & jambs)
UV_SIZE = 2048.0


def px_to_bl_uv(px, py):
    """PIL top-down pixel coords -> Blender UV (u left->right, v bottom->top)."""
    return (clamp(px / UV_SIZE, 0.002, 0.998), clamp(1.0 - py / UV_SIZE, 0.002, 0.998))


def top_pt(x, z):
    # Viewed from above with nose (+Z) to the RIGHT (+px), car left (+X) to the TOP (py small)
    return (32.0 + ((z + 2.35) / 4.70) * 1600.0, 32.0 + ((1.02 - x) / 2.04) * 720.0)


def left_pt(z, y):
    # Looking at LEFT (+X) side from outside: nose (+Z) is on LEFT (px small), tail (-Z) on RIGHT!
    return (32.0 + ((2.35 - z) / 4.70) * 1600.0, 792.0 + ((1.24 - y) / 1.18) * 380.0)


def right_pt(z, y):
    # Looking at RIGHT (-X) side from outside: tail (-Z) is on LEFT (px small), nose (+Z) on RIGHT!
    return (32.0 + ((z + 2.35) / 4.70) * 1600.0, 1212.0 + ((1.24 - y) / 1.18) * 380.0)


def rear_pt(x, y):
    # Looking at REAR (-Z) from behind: car left (+X) is on viewer's LEFT (px small)!
    return (32.0 + ((1.02 - x) / 2.04) * 740.0, 1640.0 + ((1.04 - y) / 0.98) * 376.0)


def front_pt(x, y):
    # Looking at FRONT (+Z) from front: car right (-X) is on viewer's LEFT (px small)!
    return (820.0 + ((x + 1.02) / 2.04) * 740.0, 1640.0 + ((1.04 - y) / 0.98) * 376.0)


def body_uv_for_face(face_normal_os, pts_os, force_swatch=False, force_island=None):
    """Assign right-handed non-overlapping UV island per face (ZERO mirrored text!)."""
    if force_swatch:
        return [px_to_bl_uv(1848.0, 1024.0)] * len(pts_os)
    if force_island is not None:
        island = force_island
    else:
        nx, ny, nz = face_normal_os
        ax, ay, az = abs(nx), abs(ny), abs(nz)
        z_avg = sum(p[2] for p in pts_os) / max(1, len(pts_os))
        if ny >= 0.62 or (ay >= ax * 1.10 and ay >= az and ny >= 0.0):
            island = "TOP"
        elif az >= ax * 1.15 and nz <= -0.48:
            island = "REAR" if z_avg < -1.85 else "SWATCH"
        elif az >= ax * 1.15 and nz >= 0.48:
            island = "FRONT" if z_avg > 1.72 else "SWATCH"
        elif ax >= 0.20:
            island = "LEFT" if nx >= 0.0 else "RIGHT"
        else:
            island = "SWATCH"

    uvs = []
    for (x, y, z) in pts_os:
        if island == "TOP":
            px, py = top_pt(x, z)
        elif island == "LEFT":
            px, py = left_pt(z, y)
        elif island == "RIGHT":
            px, py = right_pt(z, y)
        elif island == "REAR":
            px, py = rear_pt(x, y)
        elif island == "FRONT":
            px, py = front_pt(x, y)
        else:
            px, py = 1848.0, 1024.0
        uvs.append(px_to_bl_uv(px, py))
    return uvs


def apply_body_uv_projection(bm, uv_layer, swatch_faces=None, island_overrides=None):
    swatch_faces = swatch_faces or set()
    island_overrides = island_overrides or {}
    bm.faces.ensure_lookup_table()
    for f in bm.faces:
        n_os = from_bl(f.normal)
        pts_os = [from_bl(lp.vert.co) for lp in f.loops]
        uvs = body_uv_for_face(
            n_os,
            pts_os,
            force_swatch=(f in swatch_faces),
            force_island=island_overrides.get(f),
        )
        for lp, uvc in zip(f.loops, uvs):
            lp[uv_layer].uv = uvc


# ---------------- Details Atlas 4x4 Tile Contract (2048x2048 vulture_v8_details.webp) ----------------
# Row 0 (top):    (0,0) 2x2 Twill Carbon Fiber   (1,0) Satin Matte Black Trim   (2,0) Fine Hex Grille Mesh     (3,0) Brushed Anodized Aluminum
# Row 1:          (0,1) Mirror Chrome Reflector   (1,1) Heat-Tinted Exhaust      (2,1) Cast Alloy V8 Plenum     (3,1) Racing Crimson (Tow/Valve)
# Row 2:          (0,2) Pure White 24h LED Lens   (1,2) Smoked Headlamp + DRL    (2,2) Glowing Crimson Chevron  (3,2) Rear Rain LED / Amber
# Row 3 (bottom): (0,3) Deep Charcoal Wheel Liner (1,3) Matte Charcoal Cabin     (2,3) Slotted Brake Rotor      (3,3) Gold/Red Brake Caliper
def tile_uv(col, row, u=0.5, v=0.5, cols=4, rows=4, margin=0.045):
    uu = (col + margin + clamp(u, 0.0, 1.0) * (1.0 - 2.0 * margin)) / cols
    vv_top = (row + margin + clamp(v, 0.0, 1.0) * (1.0 - 2.0 * margin)) / rows
    return (uu, 1.0 - vv_top)


# ---------------- Wheel Atlas 2x2 Quadrant Contract (1024x1024 vulture_v8_wheel.webp) ----------------
# Top-Left     (0,0): Outer Tire Sidewall (APEX TYRES + VULTURE yellow curved typography!)
# Top-Right    (1,0): Racing Slick Tire Tread (subtle rubber grain & wear bands)
# Bottom-Left  (0,1): Satin-Black Forged 10-Y-Spoke Rim + Silver Center-Lock Nut (v in [0.74..1.00])
# Bottom-Right (1,1): Dark Inner Barrel (v in [0.0..0.46]) + Slotted Rotor (v in [0.50..0.78]) + Caliper (v in [0.80..1.00])
def wheel_quad_uv(qx, qy, u=0.5, v=0.5, margin=0.025):
    return tile_uv(qx, qy, u, v, cols=2, rows=2, margin=margin)


# ---------------- Shared Blender BMesh Geometry Helpers ----------------

def add_grid_patch(bm, uv_layer, grid, uv_fn=None, smooth=True, flip=False, mat_idx=0):
    """Build an open quad surface from 2D grid[row][col] of OmegaSim points."""
    nr = len(grid)
    if nr < 2 or len(grid[0]) < 2:
        return []
    nc = len(grid[0])
    verts = [[bm.verts.new(to_bl(p)) for p in row] for row in grid]
    faces = []
    for r in range(nr - 1):
        for c in range(nc - 1):
            quad = (
                (verts[r][c], verts[r + 1][c], verts[r + 1][c + 1], verts[r][c + 1])
                if flip
                else (verts[r][c], verts[r][c + 1], verts[r + 1][c + 1], verts[r + 1][c])
            )
            try:
                f = bm.faces.new(quad)
            except ValueError:
                continue
            f.smooth = smooth
            f.material_index = mat_idx
            if uv_layer is not None and uv_fn is not None:
                uvs = (
                    (uv_fn(r, c, nr, nc), uv_fn(r + 1, c, nr, nc),
                     uv_fn(r + 1, c + 1, nr, nc), uv_fn(r, c + 1, nr, nc))
                    if flip
                    else (uv_fn(r, c, nr, nc), uv_fn(r, c + 1, nr, nc),
                          uv_fn(r + 1, c + 1, nr, nc), uv_fn(r + 1, c, nr, nc))
                )
                for lp, uvc in zip(f.loops, uvs):
                    lp[uv_layer].uv = uvc
            faces.append(f)
    return faces


def add_loft(bm, uv_layer, rings, uv_fn=None, cap_start=False, cap_end=False, smooth=True, mat_idx=0):
    """Loft a list of closed 3D point rings (OmegaSim coords) with clean quads & outward normals."""
    if len(rings) < 2:
        return []
    n_seg = len(rings[0])
    v_rings = [[bm.verts.new(to_bl(p)) for p in r] for r in rings]
    faces = []
    nr = len(v_rings)
    for ir in range(nr - 1):
        r0, r1 = v_rings[ir], v_rings[ir + 1]
        for j in range(n_seg):
            jn = (j + 1) % n_seg
            try:
                f = bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
            except ValueError:
                continue
            f.smooth = smooth
            f.material_index = mat_idx
            if uv_layer is not None and uv_fn is not None:
                uvs = [
                    uv_fn(ir, j, nr, n_seg),
                    uv_fn(ir, j + 1, nr, n_seg),
                    uv_fn(ir + 1, j + 1, nr, n_seg),
                    uv_fn(ir + 1, j, nr, n_seg),
                ]
                for lp, uvc in zip(f.loops, uvs):
                    lp[uv_layer].uv = uvc
            faces.append(f)

    if cap_start and n_seg >= 3:
        try:
            f = bm.faces.new(list(reversed(v_rings[0])))
            f.smooth = smooth
            f.material_index = mat_idx
            if uv_layer is not None and uv_fn is not None:
                for k, lp in enumerate(f.loops):
                    lp[uv_layer].uv = uv_fn(0, k, nr, n_seg)
            faces.append(f)
        except ValueError:
            pass
    if cap_end and n_seg >= 3:
        try:
            f = bm.faces.new(v_rings[-1])
            f.smooth = smooth
            f.material_index = mat_idx
            if uv_layer is not None and uv_fn is not None:
                for k, lp in enumerate(f.loops):
                    lp[uv_layer].uv = uv_fn(nr - 1, k, nr, n_seg)
            faces.append(f)
        except ValueError:
            pass
    return faces


def add_tube(bm, uv_layer, pts, radius, n_seg=24, cap_start=True, cap_end=True, uv_fn=None, smooth=True, mat_idx=0):
    """Sweep a circular cross-section along 3D OmegaSim centerline pts."""
    if len(pts) < 2:
        return []
    radii = [radius] * len(pts) if isinstance(radius, (int, float)) else list(radius)
    pvecs = [Vector(p) for p in pts]
    rings = []
    prev_n = None
    for i, p in enumerate(pvecs):
        if i == 0:
            t = (pvecs[1] - pvecs[0]).normalized()
        elif i == len(pvecs) - 1:
            t = (pvecs[-1] - pvecs[-2]).normalized()
        else:
            t = (pvecs[i + 1] - pvecs[i - 1]).normalized()
        if t.length < 1e-7:
            t = Vector((0, 0, 1))
        if prev_n is None:
            ref = Vector((0, 1, 0)) if abs(t.y) < 0.9 else Vector((1, 0, 0))
            n1 = (ref - t * ref.dot(t)).normalized()
        else:
            n1 = prev_n - t * prev_n.dot(t)
            if n1.length < 1e-6:
                ref = Vector((0, 1, 0)) if abs(t.y) < 0.9 else Vector((1, 0, 0))
                n1 = (ref - t * ref.dot(t)).normalized()
            else:
                n1.normalize()
        prev_n = n1
        n2 = t.cross(n1).normalized()
        rr = radii[i]
        ring = []
        for k in range(n_seg):
            ang = 2.0 * math.pi * k / n_seg
            v = p + (n1 * math.cos(ang) + n2 * math.sin(ang)) * rr
            ring.append((v.x, v.y, v.z))
        rings.append(ring)
    return add_loft(bm, uv_layer, rings, uv_fn=uv_fn, cap_start=cap_start, cap_end=cap_end, smooth=smooth, mat_idx=mat_idx)


def add_bevel_box(bm, uv_layer, center, size, rot_euler=(0.0, 0.0, 0.0), uv_tile=(0, 0), bevel_w=0.004, segs=2, mat_idx=0):
    """Create a chamfered/beveled box in OmegaSim coords inside bm with tile UVs."""
    cx, cy, cz = center
    sx, sy, sz = size
    tb = bmesh.new()
    bmesh.ops.create_cube(tb, size=1.0)
    for v in tb.verts:
        v.co.x *= sx
        v.co.y *= sy
        v.co.z *= sz
    if bevel_w > 0.0:
        bmesh.ops.bevel(
            tb, geom=list(tb.edges), offset=bevel_w, segments=segs,
            profile=0.5, affect="EDGES", clamp_overlap=True,
        )
    R = Euler(rot_euler, "XYZ").to_matrix()
    c_v = Vector((cx, cy, cz))
    vmap = {}
    for v in tb.verts:
        po = R @ v.co + c_v
        vmap[v] = bm.verts.new(to_bl(po))
    faces = []
    col, row = uv_tile
    for f in tb.faces:
        try:
            nf = bm.faces.new([vmap[v] for v in f.verts])
        except ValueError:
            continue
        nf.smooth = True
        nf.material_index = mat_idx
        if uv_layer is not None:
            for k, lp in enumerate(nf.loops):
                ang = 2.0 * math.pi * k / max(3, len(nf.loops))
                lp[uv_layer].uv = tile_uv(col, row, 0.5 + 0.35 * math.cos(ang), 0.5 + 0.35 * math.sin(ang))
        faces.append(nf)
    tb.free()
    return faces


def finish_obj(bm, name, mat, rolle, grp="auto", tex_fn="", extra=None, sharp_deg=38.0, recalc_normals=True):
    """Finalize a BMesh into a Blender Object tagged with OmegaSim export custom properties."""
    if recalc_normals:
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    if mat is not None:
        me.materials.append(mat)
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    obj["os_name"] = name
    obj["os_rolle"] = rolle
    obj["os_gruppe"] = grp
    obj["os_tex"] = tex_fn
    obj["os_extra"] = json.dumps(extra or {})
    if sharp_deg is not None and sharp_deg > 0:
        mod = obj.modifiers.new("EdgeSplit", "EDGE_SPLIT")
        mod.split_angle = math.radians(sharp_deg)
        mod.use_edge_angle = True
    return obj


def fbm_2d(h, w, freqs=(4, 12, 32), seed=81):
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
