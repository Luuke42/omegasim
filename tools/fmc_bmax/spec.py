#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Exact 2013 FMC B-Max (Ford B-Max JK8, debranded) engineering blueprint & C-Max->B-Max 3D calibration.

Pass 2 pixel-locked against `overlay_side_vs_ref.jpg` vs `ref_side_grid.jpg`:
  - Length:      4.077 m (Z_NOSE = +2.0385 m, Z_TAIL = -2.0385 m)
  - Wheelbase:   2.489 m (Z_FRONT_AXLE = +1.2965 m, Z_REAR_AXLE = -1.1925 m)
  - Overhangs:   Front 0.742 m, Rear 0.846 m
  - Body Width:  1.751 m (half-width 0.8755 m, with mirrors ~2.06 m)
  - Height:      1.604 m (roof apex at z ~ -0.50 m)
  - Track Width: Front 1.504 m, Rear 1.496 m
  - Wheels:      17" Titanium 5-double-spoke Y-alloy (OD = 0.618 m, R = 0.309 m, W = 0.205 m)
"""
import math
import os

try:
    import bpy
    import bmesh
    from mathutils import Vector, Matrix, Euler
except ImportError:
    bpy = None
    bmesh = None
    Vector = None
    Matrix = None
    Euler = None

HERE = os.path.dirname(os.path.abspath(__file__))
TOOLS_DIR = os.path.dirname(HERE)
REPO = os.path.dirname(TOOLS_DIR)
OUT_DIR = os.path.join(REPO, "img", "autos", "fmc_bmax")

# ---------------- Donor Asset Paths ----------------
_SF_BASE = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e\scratch"
)
CMAX_GLB = os.path.join(_SF_BASE, "sf_dl", "car_cmax13", "car_cmax13.glb")
FIESTA_GLB = os.path.join(_SF_BASE, "sf_dl", "car_fiesta13", "car_fiesta13.glb")
REF_SIDE_GRID = os.path.join(_SF_BASE, "bmax_proofs", "ref_side_grid.jpg")

# ---------------- Exact 2013 B-Max Master Dimensions (meters) ----------------
CAR_LEN = 4.077
Z_NOSE = 2.0385
Z_TAIL = -2.0385
Z_FRONT_AXLE = 1.2965
Z_REAR_AXLE = -1.1925
WHEELBASE = Z_FRONT_AXLE - Z_REAR_AXLE  # 2.489 m

CAR_WIDTH = 1.751
HALF_W_MAX = 0.8755
CAR_HEIGHT = 1.604
BODEN = 0.045

# Wheels & Tires (17" Titanium 5-double-spoke Y-alloy)
WHEEL_D = 0.618
WHEEL_R = 0.309
RIM_R = 0.214
TIRE_W = 0.205
FRONT_X = 0.752
REAR_X = 0.748
ARCH_R = 0.354
ARCH_CY = 0.309

# Driver & VR Cockpit Anchors (Left-Hand Drive MPV upright seating)
DRIVER_X = 0.345
VR_EYE = (DRIVER_X, 1.255, -0.060)
WHEEL_PIVOT = (DRIVER_X, 0.968, 0.420)
WHEEL_TILT_DEG = 24.5

# Door-mounted Aero Mirrors
MIRROR_L_POS = (0.935, 1.035, 0.630)
MIRROR_R_POS = (-0.935, 1.035, 0.630)
MIRROR_M_POS = (0.0, 1.385, 0.350)

# Texture filenames inside img/autos/fmc_bmax/ (exact names expected by src/60d-virtuell.js)
TEX_FILES = {
    "paint_weiss":   "fmc_bmax_weiss.webp",
    "paint_braun":   "fmc_bmax_braun.webp",
    "paint_silber":  "fmc_bmax_silber.webp",
    "paint_blau":    "fmc_bmax_blau.webp",
    "paint_rot":     "fmc_bmax_rot.webp",
    "paint_schwarz": "fmc_bmax_schwarz.webp",
    "details":       "fmc_bmax_details.webp",
    "interior":      "fmc_bmax_interior.webp",
    "wheel":         "fmc_bmax_wheel.webp",
    "glass":         "fmc_bmax_glass.webp",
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


# ---------------- Wheel-Arch-Preserving 3D C-Max -> 2013 B-Max Deformation ----------------
CMAX_CY_FA = -1.7499
CMAX_CY_RA = 0.0305
CMAX_CZ_AXLE = 0.2169
CMAX_S_WB = WHEELBASE / (CMAX_CY_RA - CMAX_CY_FA)  # 1.39800045
CMAX_S_X = HALF_W_MAX / 0.601                      # 1.45673877

# Pass 2 pixel-calibrated height curve against overlay_side_vs_ref.jpg:
#   - Slightly lifts the front nose & hood lip (+3.0 cm) to lock 1:1 to real upright B-Max nose!
#   - Locks roof apex cleanly to 1.604 m and flat rear spoiler back to oz = -1.61 m!
_ROOF_DY_PTS = [
    (-2.05, 0.038),  # Rear bumper / lower tailgate
    (-1.80, 0.078),  # Tailgate / taillight zone
    (-1.60, 0.144),  # Rear spoiler trailing edge
    (-1.35, 0.138),  # Rear quarter / D-pillar top
    (-0.95, 0.100),  # Rear cabin roof
    (-0.50, 0.094),  # Roof apex (1.604 m!)
    ( 0.05, 0.084),  # Front cabin roof
    ( 0.30, 0.068),  # Windshield header / front antenna
    ( 0.85, 0.042),  # Mid windshield
    ( 1.30, 0.038),  # Cowl / windshield base
    ( 1.72, 0.026),  # Mid hood (crisp upright B-Max hood!)
    ( 2.05, 0.032),  # Nose tip (locks pixel-on-pixel to ref_side_grid.jpg!)
]

_REAR_SQUAREOFF_DZ_PTS = [
    (-2.05,  0.000),
    (-1.75, -0.048),
    (-1.45, -0.098),
    (-1.15, -0.062),
    (-0.75, -0.015),
    (-0.35,  0.000),
]


def deform_cmax_to_bmax(cx, cy, cz, preserve_arches=True):
    """Transform a raw car_cmax13.glb world coordinate (cx, cy, cz) into exact 2013 FMC B-Max
    OmegaSim world coordinate (ox, oy, oz) with 100% circular wheel arches!"""
    ox = float(cx) * CMAX_S_X
    oz_base = Z_FRONT_AXLE + (CMAX_CY_FA - float(cy)) * CMAX_S_WB
    oy_base = (float(cz) - CMAX_CZ_AXLE) * CMAX_S_WB + WHEEL_R

    # 1. Smooth overhang calibration ONLY outside the wheel-arch bands!
    oz = oz_base
    if oz_base > 1.63:
        t_f = smoothstep(1.63, 2.158, oz_base)
        oz -= 0.1193 * (t_f ** 1.15)
    elif oz_base < -1.53:
        t_r = smoothstep(-1.53, -1.938, oz_base)
        oz -= 0.1002 * (t_r ** 1.15)

    # 2. Wheel-arch-preserving MPV greenhouse & upright nose elevation (ZERO change below oy_base = 0.68 m!)
    w_roof = smoothstep(0.68, 1.30, oy_base)
    dy_roof = hermite(_ROOF_DY_PTS, oz)
    oy = oy_base + w_roof * dy_roof

    # 3. Gentle upright front nose lip lift (ahead of front wheel arch oz > 1.66, oy_base in 0.45..0.85)
    #    Eliminates the slight Pass 1 nose droop and makes the front bumper tall & upright like real B-Max!
    if oz > 1.66 and oy_base > 0.42:
        w_front = smoothstep(1.66, 1.98, oz) * smoothstep(0.42, 0.68, oy_base) * (1.0 - smoothstep(0.82, 1.05, oy_base))
        oy += 0.022 * w_front

    # 4. Rear MPV roof square-off & D-pillar extension (ONLY above beltline oy_base > 0.92 m!)
    w_rear_top = smoothstep(0.92, 1.36, oy_base)
    if oz < -0.35 and w_rear_top > 0.0:
        oz += w_rear_top * hermite(_REAR_SQUAREOFF_DZ_PTS, oz)

    # 5. Subtle isotropic radial wheel-arch lip clearance (stays 100.00% circular!)
    if preserve_arches and abs(ox) > 0.56 and oy < 0.72:
        for az in (Z_FRONT_AXLE, Z_REAR_AXLE):
            dz = oz - az
            dy = oy - ARCH_CY
            r = math.hypot(dz, dy)
            if 0.285 < r < 0.415 and dy > -0.14:
                w_lip = math.exp(-((r - 0.322) / 0.042) ** 2) * smoothstep(0.56, 0.72, abs(ox))
                dr = 0.026 * w_lip
                inv_r = 1.0 / max(r, 1e-6)
                oz += dz * inv_r * dr
                oy += dy * inv_r * dr

    # 6. Tighten C-Max's upper grille lower bridge slightly upward (+2.8 cm) so the upper black grille
    #    becomes B-Max's authentic slim horizontal upper emblem slit right under the hood lip!
    if oz > 1.88 and abs(ox) < 0.44 and 0.64 < oy < 0.76:
        w_slit = smoothstep(1.88, 1.98, oz) * (1.0 - smoothstep(0.32, 0.44, abs(ox)))
        w_y = smoothstep(0.64, 0.68, oy) * (1.0 - smoothstep(0.72, 0.76, oy))
        oy += 0.028 * w_slit * w_y

    return (ox, oy, oz)


def deform_fiesta_interior_to_bmax(fx, fy, fz):
    """Map Fiesta13 interior world coords (100x scaled: +X=Left, -Y=Front, +Z=Up) into
    exact 2013 FMC B-Max cabin OmegaSim coords (+X=Left, +Y=Up, +Z=Front)."""
    ox = float(fx) * 0.985
    oz = -float(fy) * 0.990 + 0.130
    oy = float(fz) * 1.050 + 0.210
    return (ox, oy, oz)


# ---------------- Shared Blender Mesh Utilities ----------------

def link_obj(name, mesh, mat=None, smooth=True):
    """Create and link a Blender mesh object with optional material and smooth shading."""
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if mat is not None:
        if len(mesh.materials) == 0:
            mesh.materials.append(mat)
        else:
            mesh.materials[0] = mat
    if smooth and len(mesh.polygons) > 0:
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.update()
    return obj


def set_mat_tag(obj, tex_name, gruppe="auto", licht=None, spiegel=None, rolle=None):
    """Attach OmegaSim exporter metadata custom properties to a Blender object."""
    obj["os_tex"] = tex_name
    obj["os_gruppe"] = gruppe
    if licht:
        obj["os_licht"] = licht
    if spiegel:
        obj["os_spiegel"] = spiegel
    if rolle:
        obj["os_rolle"] = rolle
    return obj


def make_beveled_box(name, center, dims, mat, tex, uv_rect, bevel=0.010, rot_deg=(0.0, 0.0, 0.0), gruppe="auto", rolle=None):
    """Create a beveled box centered at OmegaSim `center` with OmegaSim `dims=(wx, hy, lz)`."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    wx, hy, lz = dims
    for v in bm.verts:
        v.co.x *= wx
        v.co.y *= lz
        v.co.z *= hy
    if bevel > 0.0:
        bmesh.ops.bevel(
            bm, geom=list(bm.edges),
            offset=min(bevel, wx * 0.42, hy * 0.42, lz * 0.42),
            segments=3, affect="EDGES", clamp_overlap=True,
        )
    if any(abs(a) > 1e-4 for a in rot_deg):
        rx, ry, rz = (math.radians(a) for a in rot_deg)
        rot_m = Euler((-rx, rz, ry), "XYZ").to_matrix()
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=rot_m, verts=bm.verts)
    bmesh.ops.translate(bm, vec=to_bl(center), verts=bm.verts)
    uv_layer = bm.loops.layers.uv.new("UVMap")
    u0, v0, u1, v1 = uv_rect
    um, vm = 0.5 * (u0 + u1), 0.5 * (v0 + v1)
    for f in bm.faces:
        for lp in f.loops:
            lp[uv_layer].uv = (um, vm)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = link_obj(name, me, mat=mat, smooth=True)
    return set_mat_tag(obj, tex, gruppe=gruppe, rolle=rolle)
