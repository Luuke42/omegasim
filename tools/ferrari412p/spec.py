#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Shared parametric engineering blueprint, coordinate helpers, mesh primitives,
and unified non-overlapping UV atlas contracts for the 1967 Ferrari 412P (ferrari412p).

Every builder module (body.py, mechanics.py, wheels.py, cockpit.py, textures.py,
and tools/blender_ferrari412p.py) imports its dimensions, spline evaluators,
wheel-arch/headlight/window/tail cutouts, and UV coordinates from here so every
component mates to sub-millimeter precision.

Coordinate conventions:
  - OmegaSim world: +X = Left, +Y = Up (road = 0), +Z = Front
  - Blender world:  (-X, +Z, +Y)  [even permutation, det = +1]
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
OUT_DIR = os.path.join(REPO, "img", "autos", "ferrari412p")

# ---------------- Exact 1967 Ferrari 412P (Chassis 0844 / 0848 / 0854) Dimensions (V5 Pixel-Overlay Locked!) ----------------
# Calibrated 1:1 via pixel-on-pixel overlay against dead-level real 1967 Le Mans #26 side (p13) & #0854 front (p14)!
CAR_LEN = 4.010
Z_NOSE = 2.005
Z_TAIL = -2.005
Z_FRONT_AXLE = 1.180
Z_REAR_AXLE = -1.220
WHEELBASE = Z_FRONT_AXLE - Z_REAR_AXLE  # 2.400 m

CAR_WIDTH = 1.810
CAR_HEIGHT = 0.955  # Ultra-low real-car roof (H/W=0.528, ONLY 14-17 cm above rear haunch & ducktail!)
BODEN = 0.045  # OmegaSim WebGL ground-clearance lift for gruppe='auto'

# 15" Campagnolo Cast-Magnesium 5-Spoke Star Wheels + 1967 Racing Tires
FRONT_X = 0.748
FRONT_D = 0.596
FRONT_R = FRONT_D * 0.5  # 0.298 m
FRONT_W = 0.256

REAR_X = 0.736
REAR_D = 0.646
REAR_R = REAR_D * 0.5    # 0.323 m
REAR_W = 0.348

# Driver & VR Cockpit Anchors (Left-Hand Drive — synced to ultra-low V5 CAR_HEIGHT = 0.955 m!)
DRIVER_X = 0.268        # +X = Left seat in OmegaSim!
VR_EYE = (DRIVER_X, 0.728, -0.185)
WHEEL_PIVOT = (DRIVER_X, 0.535, 0.255)
WHEEL_TILT_DEG = 17.5

# Bullet Mirror Anchors (perched cleanly atop trailing slopes of V5 front pontoon fenders — p13 & p14!)
MIRROR_L_POS = (0.715, 0.745, 0.830)
MIRROR_R_POS = (-0.715, 0.745, 0.830)
MIRROR_M_POS = (0.0, 0.882, 0.195)

# Rear Lamp Positions (twin stacked Carello round lamps per side — calibrated to higher V5 0.782 m tail!)
TAILLIGHT_UPPER_X = 0.652
TAILLIGHT_UPPER_Y = 0.495
TAILLIGHT_UPPER_R = 0.058
TAILLIGHT_LOWER_X = 0.652
TAILLIGHT_LOWER_Y = 0.312
TAILLIGHT_LOWER_R = 0.032

# Quad Stacked White-Ceramic Exhaust Pipes (bonhams_05 & photo4!)
EXHAUST_X = 0.292
EXHAUST_Y_LOW = 0.155
EXHAUST_Y_HIGH = 0.218
EXHAUST_R = 0.027

# Open Rear Spare-Wheel Bay Envelope (synced to higher V5 0.782 m Kamm tail!)
REAR_BAY_HALF_W = 0.360
REAR_BAY_Y_BOT = 0.365
REAR_BAY_Y_TOP = 0.618

# Texture filenames inside img/autos/ferrari412p/
TEX_FILES = {
    "body_weissblau": "ferrari412p_body_weissblau.webp",
    "body_rotblau":   "ferrari412p_body_rotblau.webp",
    "body_rot":       "ferrari412p_body_rot.webp",
    "details":        "ferrari412p_details.webp",
    "glass":          "ferrari412p_glass.webp",
    "wheel_weissblau":"ferrari412p_wheel_weissblau.webp",
    "wheel_rotblau":  "ferrari412p_wheel_rotblau.webp",
    "wheel_rot":      "ferrari412p_wheel_rot.webp",
    "cockpit_atlas":  "cockpit_atlas.webp",
    "cockpit_atlas_n":"cockpit_atlas_n.webp",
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
    """Monotone cubic Hermite (Fritsch-Carlson) interpolation over ascending (z, val) control points."""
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


# ---------------- Shared 1967 Ferrari 412P Parametric Surface Profile Curves (V5 Pixel-Overlay Locked!) ----------------
# Calibrated 1:1 against real dead-level side #26 (p13), front #0854 (p14), & rear #25 (photo4):
#   L_body = 4.010 m (WB 2.400 m, F-OH 0.825 m, R-OH 0.785 m), W = 1.810 m, H = 0.955 m (H/W = 0.528!)
#   Roof (0.955 m) sits ONLY 14.1 cm above rear haunch (0.814 m), 15-17 cm above ducktail (0.782..0.802 m)
#   and 18.3 cm above front fender crest (0.772 m)!

# 1. Plan-view outer body half-width |x|(z) — broad planted front fenders + muscular Coke-bottle hourglass!
HALF_W_PTS = [
    (-2.005, 0.855),  # Wide Kamm tail base width (smooth ducktail reaches 0.885 at outer edge!)
    (-1.820, 0.884),
    (-1.540, 0.902),
    (-1.220, 0.905),  # Muscular wide rear haunch peak (1.810 m)
    (-0.780, 0.882),
    (-0.420, 0.834),  # Dramatic inward sweep behind door
    (-0.040, 0.808),  # Pronounced Coke-bottle hourglass waist at door center
    ( 0.440, 0.832),
    ( 0.820, 0.874),
    ( 1.180, 0.892),  # Broad planted front pontoon fender peak (1.784 m — p14!)
    ( 1.540, 0.876),  # Stays broad & full right up to outboard headlamps!
    ( 1.780, 0.830),
    ( 1.915, 0.735),
    ( 1.978, 0.560),
    ( 2.005, 0.310),  # Compact rounded Pininfarina nose tip
]

# 2. Lower rocker / underbody edge height y_bot(z) — authentic low stance + solid rounded lower chin below mouth!
Y_BOT_PTS = [
    (-2.005, 0.132),  # Crisp boxed lower rear apron (matches p13!)
    (-1.740, 0.124),
    (-1.460, 0.114),
    (-0.900, 0.108),  # Low horizontal aluminum rocker sill between axles
    ( 0.820, 0.108),
    ( 1.480, 0.114),  # Front wheel arch exit
    ( 1.760, 0.118),  # Solid rounded lower chin belly (~6.5 cm below y=0.180 mouth — p14!)
    ( 1.935, 0.138),
    ( 2.005, 0.186),  # Rounded shark-nose lower chin tip
]

# 3. Centerline deck height y_center(z) (x = 0: fuller concave hood valley -> thick rounded lip above wide mouth!)
Y_CENTER_NOSE_PTS = [
    ( 0.910, 0.642),  # Higher fuller wrap-around windshield cowl base (exact p13 & p14!)
    ( 1.080, 0.612),  # Rear lip of center radiator extractor bay
    ( 1.440, 0.562),  # Front edge of center radiator extractor bay
    ( 1.680, 0.490),
    ( 1.860, 0.405),
    ( 1.965, 0.340),  # Rounded upper nose brow right above eyebrow slot & 1.09 m mouth (p14!)
    ( 2.005, 0.272),  # Compact rounded nose leading edge
]

Y_ROOF_SPINE_PTS = [
    (-2.005, 0.782),  # High Kamm spoiler center lip — ONLY 17.3 cm below 0.955 m roof! (exact p13 & photo4!)
    (-1.840, 0.762),  # Clean rear deck ahead of ducktail upturn
    (-1.620, 0.800),  # Rear edge of curved teardrop Plexiglas engine window
    (-1.240, 0.876),  # HIGH taut sweeping fastback spine (exact p13!)
    (-0.800, 0.928),
    (-0.420, 0.952),  # Flat-crowned B-pillar roof rear header
    (-0.140, 0.955),  # Exact ultra-low 0.955 m Ferrari 412P roof apex (p13 & p14!)
    ( 0.180, 0.942),  # Sleek windshield top header
    ( 0.540, 0.805),  # Long sleek sweeping wrap-around bubble windshield
    ( 0.910, 0.642),  # Fuller cowl base
]

# 4. Outer fender / shoulder crest height y_fender(z) — FULL muscular Pininfarina wave (exact p13 & p14!)
Y_FENDER_CREST_PTS = [
    (-2.005, 0.794),  # Smoothly arched ducktail outer sweep (ONLY 16.1 cm below roof — ZERO bat-ear spike!)
    (-1.820, 0.786),
    (-1.550, 0.802),
    (-1.220, 0.814),  # Muscular full rear haunch peak (ONLY 14.1 cm below 0.955 m roof — p13 & p14!)
    (-0.800, 0.768),
    (-0.460, 0.706),  # High rear shoulder behind door
    (-0.040, 0.664),  # Authentic door beltline (exact p13 & p9!)
    ( 0.360, 0.672),
    ( 0.680, 0.718),  # Mirror shoulder rise
    ( 0.940, 0.758),
    ( 1.180, 0.772),  # Full high rounded front pontoon crest (ONLY 18.3 cm below roof — exact p13 & p14!)
    ( 1.440, 0.728),  # Stays full & high well past front axle!
    ( 1.660, 0.618),  # Sensuous steep drop over outboard teardrop headlamp
    ( 1.840, 0.455),
    ( 1.950, 0.312),
    ( 2.005, 0.232),
]

# 5. Cabin roof/greenhouse half-width at roof rail |x_cabin|(z) — WIDE, FLAT-CROWNED supercar greenhouse (p14!)
CABIN_HALF_W_PTS = [
    (-1.620, 0.415),  # Graceful rounded rear tip of teardrop Plexiglas canopy
    (-1.200, 0.485),
    (-0.760, 0.558),  # Sweeping B/C-pillar sail panel
    (-0.420, 0.620),  # Sturdy painted B-pillar
    (-0.050, 0.650),  # Broad planted mid cabin (eliminates narrow helmet/egg dome in front view!)
    ( 0.220, 0.642),  # Broad A-pillar top
    ( 0.600, 0.682),  # Wide wrap-around bubble windshield base (65% of car width — p14!)
    ( 0.910, 0.585),  # Broad curved forward cowl base
]


def half_width(z):
    return hermite(HALF_W_PTS, z)


def y_bot(z):
    return hermite(Y_BOT_PTS, z)


def y_fender_crest(z):
    return hermite(Y_FENDER_CREST_PTS, z)


def y_center_deck(z):
    if z >= 0.910:
        return hermite(Y_CENTER_NOSE_PTS, z)
    return hermite(Y_ROOF_SPINE_PTS, z)


def cabin_half_w(z):
    return hermite(CABIN_HALF_W_PTS, z)


def eval_body_deck_y(ax, z):
    """Evaluate exact outer upper body surface height y(abs_x, z) for the sculpted V5 412P shell."""
    hw = max(0.08, half_width(z))
    u = clamp(ax / hw, 0.0, 1.0)
    yf = y_fender_crest(z)

    if z >= 0.910:
        # Concave Pininfarina nose valley flanked by broad, full, vertical-shouldered front fenders (p14!)
        yc = hermite(Y_CENTER_NOSE_PTS, z)
        nose_fade = 1.0 - smoothstep(1.88, 2.005, z)
        pontoon = math.exp(-((u - 0.78) / 0.28) ** 2)
        valley = smoothstep(0.0, 0.62, u)
        outer_roll = smoothstep(0.84, 1.00, u)
        y_top = yc + (yf - yc) * (0.44 * valley + 0.56 * pontoon) * nose_fade
        y_top -= 0.048 * (outer_roll ** 2.10) * nose_fade
        return y_top

    # Mid & Rear deck (high beltline -> full muscular rear haunches -> high smooth arched ducktail)
    yc_deck = hermite([
        (-2.005, 0.782),
        (-1.840, 0.762),
        (-1.620, 0.774),
        (-1.220, 0.762),
        (-0.550, 0.698),
        ( 0.100, 0.658),
        ( 0.910, 0.642),
    ], z)
    haunch_u = smoothstep(0.28, 0.76, u)
    outer_roll = smoothstep(0.84, 1.00, u)
    duck_blend = smoothstep(-1.84, -2.005, z)
    y_top = yc_deck + (yf - yc_deck) * haunch_u
    y_top -= (0.056 * (1.0 - 0.80 * duck_blend)) * (outer_roll ** 1.90)
    return y_top


def teardrop_headlight_center(sx, z):
    """Exact V5 outboard teardrop centerline (cx, cz, t_fwd) locked to p14_front_car_grid.png!"""
    t_fwd = clamp((z - 1.545) / 0.400, 0.0, 1.0)
    cx_abs = 0.752 - 0.062 * (t_fwd ** 1.25)
    return (sx * cx_abs, 1.745, t_fwd)


def teardrop_headlight_contour(sx, theta):
    """Exact 3D-projected (x, z) outboard slim teardrop headlight perimeter (locked to p14_front_car_grid!)."""
    ct = math.cos(theta)  # +1 = front, -1 = rear
    st = math.sin(theta)  # +1 = outer, -1 = inner
    # V6 slightly fuller outboard teardrop: z in [1.540 .. 1.948], |x| in [0.61 .. 0.86] (exact p14_front_car_grid!)
    z = 1.744 + 0.204 * ct
    cx, _cz, t_fwd = teardrop_headlight_center(sx, z)
    hw_td = 0.112 * (0.74 + 0.30 * math.sin(math.pi * (0.16 + 0.76 * t_fwd)))
    x_abs = abs(cx) + hw_td * st
    return (sx * x_abs, z)


# ---------------- Unified Non-Overlapping 2048x2048 Body UV Atlas Layout ----------------
# Pixel coordinates (px, py) in [0..2048] top-down (PIL):
#   Island TOP   : px=[32..1632] (z: -2.14..+2.14), py=[32..752]    (x: +0.96..-0.96)
#   Island LEFT  : px=[32..1632] (z: +2.14..-2.14), py=[792..1172]  (y: 1.04..0.04)
#   Island RIGHT : px=[32..1632] (z: -2.14..+2.14), py=[1212..1592] (y: 1.04..0.04)
#   Island REAR  : px=[32..772]  (x: +0.96..-0.96), py=[1640..2016] (y: 0.90..0.04)  <- RIGHT-HANDED looking at rear!
#   Island FRONT : px=[820..1560](x: -0.96..+0.96), py=[1640..2016] (y: 0.90..0.04)  <- RIGHT-HANDED looking at front!
#   Island SWATCH: px=[1680..2016], py=[32..2016]   (pure base paint color for mirrors, inner lips & door jambs)
UV_SIZE = 2048.0


def px_to_bl_uv(px, py):
    """PIL top-down pixel coords -> Blender UV (u left->right, v bottom->top)."""
    return (clamp(px / UV_SIZE, 0.002, 0.998), clamp(1.0 - py / UV_SIZE, 0.002, 0.998))


def top_pt(x, z):
    return (32.0 + ((z + 2.14) / 4.28) * 1600.0, 32.0 + ((0.96 - x) / 1.92) * 720.0)


def left_pt(z, y):
    # Looking at LEFT (+X) side from outside: +Z (nose) is on the LEFT (px small), -Z (tail) is on the RIGHT!
    return (32.0 + ((2.14 - z) / 4.28) * 1600.0, 792.0 + ((1.10 - y) / 1.06) * 380.0)


def right_pt(z, y):
    # Looking at RIGHT (-X) side from outside: -Z (tail) is on the LEFT, +Z (nose) is on the RIGHT!
    return (32.0 + ((z + 2.14) / 4.28) * 1600.0, 1212.0 + ((1.10 - y) / 1.06) * 380.0)


def rear_pt(x, y):
    # Looking at REAR (-Z) from behind: +X (car left) is on viewer's LEFT (px small), -X (car right) is on viewer's RIGHT!
    return (32.0 + ((0.96 - x) / 1.92) * 740.0, 1640.0 + ((0.96 - y) / 0.92) * 376.0)


def front_pt(x, y):
    # Looking at FRONT (+Z) from front: -X (car right) is on viewer's LEFT (px small), +X (car left) is on viewer's RIGHT!
    return (820.0 + ((x + 0.96) / 1.92) * 740.0, 1640.0 + ((0.96 - y) / 0.92) * 376.0)


def body_uv_for_face(face_normal_os, pts_os, force_swatch=False):
    """Assign right-handed non-overlapping UV island per face (ZERO mirrored text on any panel!)."""
    if force_swatch:
        return [px_to_bl_uv(1848.0, 1024.0)] * len(pts_os)
    nx, ny, nz = face_normal_os
    ax, ay, az = abs(nx), abs(ny), abs(nz)
    z_avg = sum(p[2] for p in pts_os) / max(1, len(pts_os))

    if ny >= 0.42 or (ay >= ax and ay >= az and ny >= 0.0):
        island = "TOP"
    elif az >= ax and nz <= -0.45:
        island = "REAR" if z_avg < -1.78 else "SWATCH"
    elif az >= ax and nz >= 0.45:
        island = "FRONT" if z_avg > 1.72 else "SWATCH"
    elif ax >= 0.22:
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


def apply_body_uv_projection(bm, uv_layer, swatch_faces=None):
    swatch_faces = swatch_faces or set()
    bm.faces.ensure_lookup_table()
    for f in bm.faces:
        n_os = from_bl(f.normal)
        pts_os = [from_bl(lp.vert.co) for lp in f.loops]
        uvs = body_uv_for_face(n_os, pts_os, force_swatch=(f in swatch_faces))
        for lp, uvc in zip(f.loops, uvs):
            lp[uv_layer].uv = uvc


# ---------------- Details Atlas 4x4 Tile Contract (2048x2048 ferrari412p_details.webp) ----------------
# Row 0 (top):    (0,0) Brushed Aluminum     (1,0) Mirror Chrome       (2,0) Brass Velocity Stack (3,0) Cast Aluminum V12
# Row 1:          (0,1) Satin Matte Black    (1,1) Crinkle-Red CamCov  (2,1) White Ceramic Exh.   (3,1) Stainless Wire Mesh
# Row 2:          (0,2) Tan Stitched Leather (1,2) Fluted Headlamp     (2,2) Carello Red Lens     (3,2) Carello Amber Lens
# Row 3 (bottom): (0,3) Deep Charcoal Void   (1,3) Spare Tire Rubber   (2,3) Red/Black Cord Seat  (3,3) Dark Radiator Core
def tile_uv(col, row, u=0.5, v=0.5, cols=4, rows=4, margin=0.045):
    """Map local (u, v) in [0..1] into tile (col, row) (row=0 top) -> Blender UV (v bottom-up)."""
    uu = (col + margin + clamp(u, 0.0, 1.0) * (1.0 - 2.0 * margin)) / cols
    vv_top = (row + margin + clamp(v, 0.0, 1.0) * (1.0 - 2.0 * margin)) / rows
    return (uu, 1.0 - vv_top)


# ---------------- Wheel Atlas 2x2 Quadrant Contract (1024x1024 ferrari412p_wheel_*.webp) ----------------
# Top-Left     (0,0): Outer Tire Sidewall (radial ring with blue pinstripe + GOOD RACE + LF/LR!)
# Top-Right    (1,0): Tire Tread Pattern (1967 vintage grooved racing slick)
# Bottom-Left  (0,1): Campagnolo 5-Spoke Star Center (gold/bronze or electric sky-blue!) + Chrome Spinner hub center
# Bottom-Right (1,1): Rim Outer Barrel / Lip (sky-blue or polished aluminum!) + Brake Rotor (inner band)
def wheel_quad_uv(qx, qy, u=0.5, v=0.5, margin=0.025):
    return tile_uv(qx, qy, u, v, cols=2, rows=2, margin=margin)


# ---------------- Shared Blender BMesh Geometry Helpers ----------------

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
    """Sweep a circular cross-section along 3D OmegaSim centerline pts (scalar or per-point radius)."""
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
            n1 = (prev_n - t * prev_n.dot(t))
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
    # Build in a temp bmesh to bevel cleanly without touching existing geometry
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
    # Apply OmegaSim rotation & translation, then map to Blender coords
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


def finish_obj(bm, name, mat, rolle, grp="auto", tex_fn="", extra=None, sharp_deg=42.0, recalc_normals=True):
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


def fbm_2d(h, w, freqs=(4, 12, 32), seed=412):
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
