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

# ---------------- Exact 1967 Ferrari 412P (Chassis 0844 / 0848 / 0854) Dimensions ----------------
CAR_LEN = 4.185
Z_NOSE = 2.093
Z_TAIL = -2.092
Z_FRONT_AXLE = 1.180
Z_REAR_AXLE = -1.220
WHEELBASE = Z_FRONT_AXLE - Z_REAR_AXLE  # 2.400 m

CAR_WIDTH = 1.810
CAR_HEIGHT = 0.985
BODEN = 0.045  # OmegaSim WebGL ground-clearance lift for gruppe='auto'

# 15" Campagnolo Cast-Magnesium 5-Spoke Star Wheels + 1967 Racing Tires
# Calibrated directly to Real 1967 Ferrari 412P #0854 (bonhams_01_grid.png, photo14_front_grid.png & GT7 specs!)
FRONT_X = 0.742
FRONT_D = 0.600
FRONT_R = FRONT_D * 0.5  # 0.300 m
FRONT_W = 0.254

REAR_X = 0.734
REAR_D = 0.642
REAR_R = REAR_D * 0.5    # 0.321 m
REAR_W = 0.344

# Driver & VR Cockpit Anchors (Left-Hand Drive — calibrated to Real-Car CAR_HEIGHT = 0.985 m!)
DRIVER_X = 0.268        # +X = Left seat in OmegaSim!
VR_EYE = (DRIVER_X, 0.745, -0.175)
WHEEL_PIVOT = (DRIVER_X, 0.545, 0.265)
WHEEL_TILT_DEG = 17.5

# Bullet Mirror Anchors (atop trailing slopes of sleek low front pontoon fenders — bonhams_01_grid.png!)
MIRROR_L_POS = (0.708, 0.695, 0.840)
MIRROR_R_POS = (-0.708, 0.695, 0.840)
MIRROR_M_POS = (0.0, 0.905, 0.215)

# Rear Lamp Positions (twin stacked Carello round lamps per side — calibrated to bonhams_05 & photo4!)
TAILLIGHT_UPPER_X = 0.652
TAILLIGHT_UPPER_Y = 0.455
TAILLIGHT_UPPER_R = 0.056
TAILLIGHT_LOWER_X = 0.652
TAILLIGHT_LOWER_Y = 0.292
TAILLIGHT_LOWER_R = 0.031

# Quad Stacked White-Ceramic Exhaust Pipes (bonhams_05 & photo4!)
EXHAUST_X = 0.292
EXHAUST_Y_LOW = 0.145
EXHAUST_Y_HIGH = 0.205
EXHAUST_R = 0.027

# Open Rear Spare-Wheel Bay Envelope (calibrated to lower V4 Kamm tail!)
REAR_BAY_HALF_W = 0.360
REAR_BAY_Y_BOT = 0.338
REAR_BAY_Y_TOP = 0.572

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


# ---------------- Shared 1967 Ferrari 412P Parametric Surface Profile Curves (V4 Real-Car / GT7 Calibrated!) ----------------
# Calibrated directly to Real 1967 Ferrari 412P #0854 (bonhams_01_grid.png, bonhams_00..05, photo14_front_grid.png)
# & official Ferrari 412P / GT7 dimensions: L = 4.185 m, W = 1.810 m, H = 0.985 m (H/L = 23.5%, H/W = 54.4%!)

# 1. Plan-view outer body half-width |x|(z) — voluptuous Pininfarina Coke-bottle hourglass!
HALF_W_PTS = [
    (-2.092, 0.845),  # Wide Kamm tail base width (smooth arched ducktail reaches 0.883 at outer edge!)
    (-1.900, 0.878),
    (-1.580, 0.900),
    (-1.220, 0.905),  # Muscular wide rear haunch peak (1.810 m)
    (-0.780, 0.882),
    (-0.420, 0.832),  # Dramatic inward sweep behind door
    (-0.040, 0.806),  # Pronounced Coke-bottle hourglass waist at door center
    ( 0.440, 0.828),
    ( 0.820, 0.868),
    ( 1.180, 0.884),  # Sleek wide front pontoon fender peak (1.768 m)
    ( 1.560, 0.858),
    ( 1.840, 0.780),
    ( 1.995, 0.652),
    ( 2.065, 0.472),
    ( 2.093, 0.268),  # Graceful rounded Pininfarina nose tip
]

# 2. Lower rocker / underbody edge height y_bot(z) — authentic ultra-low race stance (bonhams_01_grid.png!)
Y_BOT_PTS = [
    (-2.092, 0.118),  # Low flat-bottomed vertical rear boxed apron (|x|<=0.61)
    (-1.820, 0.118),
    (-1.540, 0.114),
    (-0.900, 0.108),  # Crisp low horizontal aluminum rocker sill between axles!
    ( 0.820, 0.108),
    ( 1.540, 0.116),
    ( 1.840, 0.132),
    ( 2.010, 0.154),
    ( 2.093, 0.184),  # Sleek low-slung Pininfarina shark-nose lower chin!
]

# 3. Centerline deck height y_center(z) (x = 0: deep concave nose valley -> long low-raked windshield -> 0.985 m roof -> V12 canopy)
Y_CENTER_NOSE_PTS = [
    ( 0.940, 0.592),  # Far-forward low wrap-around windshield cowl base (bonhams_01_grid.png!)
    ( 1.120, 0.562),  # Rear lip of center radiator extractor bay
    ( 1.480, 0.514),  # Front edge of center radiator extractor bay
    ( 1.720, 0.454),
    ( 1.920, 0.376),
    ( 2.045, 0.302),
    ( 2.093, 0.258),  # Sleek low aerodynamic blade nose tip above wide smiling radiator mouth
]

Y_ROOF_SPINE_PTS = [
    (-2.092, 0.696),  # Crisp continuous upturned Kamm spoiler center lip (LOWER than 0.764 rear haunch — bonhams_01!)
    (-1.940, 0.678),  # Clean rear deck ahead of spoiler
    (-1.700, 0.718),  # Rear edge of curved teardrop Plexiglas engine window
    (-1.300, 0.812),  # Sleek low-sloping rear V12 canopy spine
    (-0.840, 0.914),
    (-0.460, 0.970),  # Sleek B-pillar roof rear header
    (-0.140, 0.985),  # Exact real 1967 Ferrari 412P roof apex (985 mm — bonhams_01 & factory spec!)
    ( 0.200, 0.960),  # Sleek low windshield top header
    ( 0.580, 0.785),  # Long low-raked wrap-around bubble windshield mid-curve
    ( 0.940, 0.592),  # Far-forward low windshield cowl base
]

# 4. Outer fender / shoulder crest height y_fender(z) — TAUT skin-wrapped Pininfarina wave (NO ballooning!)
Y_FENDER_CREST_PTS = [
    (-2.092, 0.718),  # Smoothly arched ducktail outer sweep (+2.2 cm over center — NO sharp bat-wings!)
    (-1.900, 0.708),
    (-1.600, 0.744),
    (-1.220, 0.764),  # Taut muscular rear haunch peak (12.2 cm over 0.642 m rear tire — exact bonhams_01!)
    (-0.800, 0.712),
    (-0.460, 0.646),  # Flowing smoothly down behind B-pillar & door intake
    (-0.040, 0.606),  # Sleek low door beltline right at front tire top (0.600 m — exact bonhams_01!)
    ( 0.360, 0.612),
    ( 0.680, 0.654),  # Mirror shoulder rise
    ( 0.940, 0.704),
    ( 1.180, 0.726),  # Taut sculpted front pontoon crest (12.6 cm over 0.600 m front tire — exact bonhams_01!)
    ( 1.480, 0.678),
    ( 1.720, 0.580),  # Low graceful teardrop headlamp brow
    ( 1.920, 0.448),
    ( 2.040, 0.332),
    ( 2.093, 0.258),
]

# 5. Cabin roof/greenhouse half-width at roof rail |x_cabin|(z) — wider, flatter, better-integrated greenhouse!
CABIN_HALF_W_PTS = [
    (-1.700, 0.390),  # Graceful rounded rear tip of teardrop Plexiglas canopy
    (-1.250, 0.455),
    (-0.780, 0.525),  # Sweeping B/C-pillar sail panel
    (-0.440, 0.588),  # Sturdy painted B-pillar
    (-0.050, 0.620),  # Mid cabin width (wider & lower-slung than V3!)
    ( 0.260, 0.604),  # Crisp A-pillar top
    ( 0.640, 0.656),  # Wide wrap-around bubble windshield base
    ( 0.940, 0.535),  # Curved forward cowl base
]


def half_width(z):
    return hermite(HALF_W_PTS, z)


def y_bot(z):
    return hermite(Y_BOT_PTS, z)


def y_fender_crest(z):
    return hermite(Y_FENDER_CREST_PTS, z)


def y_center_deck(z):
    if z >= 0.940:
        return hermite(Y_CENTER_NOSE_PTS, z)
    return hermite(Y_ROOF_SPINE_PTS, z)


def cabin_half_w(z):
    return hermite(CABIN_HALF_W_PTS, z)


def eval_body_deck_y(ax, z):
    """Evaluate exact outer upper body surface height y(abs_x, z) for the sculpted V4 412P shell."""
    hw = max(0.08, half_width(z))
    u = clamp(ax / hw, 0.0, 1.0)
    yf = y_fender_crest(z)

    if z >= 0.940:
        # Deep concave Pininfarina nose valley flanked by taut sculpted front pontoon fenders!
        yc = hermite(Y_CENTER_NOSE_PTS, z)
        nose_fade = 1.0 - smoothstep(1.94, 2.09, z)
        pontoon = math.exp(-((u - 0.74) / 0.30) ** 2)
        valley = smoothstep(0.0, 0.60, u)
        outer_roll = smoothstep(0.76, 1.00, u)
        y_top = yc + (yf - yc) * (0.42 * valley + 0.58 * pontoon) * nose_fade
        y_top -= 0.082 * (outer_roll ** 1.90) * nose_fade
        return y_top

    # Mid & Rear deck (sleek beltline -> central valley between taut rear haunches -> smooth arched ducktail)
    yc_deck = hermite([
        (-2.092, 0.696),
        (-1.940, 0.678),
        (-1.700, 0.692),
        (-1.220, 0.695),
        (-0.550, 0.642),
        ( 0.100, 0.602),
        ( 0.940, 0.592),
    ], z)
    haunch_u = smoothstep(0.28, 0.75, u)
    outer_roll = smoothstep(0.80, 1.00, u)
    duck_blend = smoothstep(-1.92, -2.092, z)
    y_top = yc_deck + (yf - yc_deck) * haunch_u
    y_top -= (0.072 * (1.0 - 0.80 * duck_blend)) * (outer_roll ** 1.80)
    return y_top


def teardrop_headlight_contour(sx, theta):
    """Exact 3D-projected (x, z) teardrop perimeter of the flush front headlight cover (bonhams_00 & photo14)."""
    ct = math.cos(theta)  # +1 = front, -1 = rear
    st = math.sin(theta)  # +1 = outer, -1 = inner
    # Sleek forward-sloping teardrop span: z in [1.600 .. 2.032]
    z = 1.816 + 0.216 * ct
    t_fwd = clamp((z - 1.600) / 0.432, 0.0, 1.0)
    cx_abs = 0.694 - 0.094 * (t_fwd ** 1.30)
    hw_td = 0.132 * (0.68 + 0.36 * math.sin(math.pi * (0.16 + 0.76 * t_fwd)))
    x_abs = cx_abs + hw_td * st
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
