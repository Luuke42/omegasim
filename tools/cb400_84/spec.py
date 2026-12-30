#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Dimension-locked 1984 Honda CB400N Euro-Spec (debranded: Murasama CB400) specification & mesh utilities.

All geometry authored/exported in OmegaSim coordinates (meters):
  +X = Left, +Y = Up (ground y = 0.0), +Z = Front.
In Blender world space (via to_bl()):
  -X = Left, +Y = Front, +Z = Up.

Source CC-BY 4.0 Sketchfab bases:
  - Bike base:  Honda CB 750 F Super Sport 1970 (Alex.Ka., f121301624174b179ca4d50158797b03)
                Un-steered (-29.988 deg around true steering-head axis), normalized to exact
                1984 CB400N dimensions, converted to 5-twin-spoke Reverse-Comstar alloys,
                dual front hydraulic discs, symmetrical 2-into-2 upswept chrome megaphones,
                compact parallel-twin silhouette, Euro bodywork & zero trademarks.
  - Rider base: race driver (asset_for_games, e4e97df9865d466c8359fbb23e757308)
                83-bone rigged humanoid posed via analytical 2-bone IK directly onto exact
                CB400N seat, footpegs & handlebar grips, partitioned into 5 live-animated parts.
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
TOOLS_DIR = os.path.dirname(HERE)
REPO_DIR = os.path.dirname(TOOLS_DIR)
OUT_DIR = os.path.join(REPO_DIR, "img", "autos", "cb400_84")

# Downloaded CC-BY 4.0 Sketchfab GLBs
_SF_BASE = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e\scratch\sf_dl"
)
BIKE_GLB = os.path.join(_SF_BASE, "bike_cb750f", "bike_cb750f.glb")
RIDER_GLB = os.path.join(_SF_BASE, "rider_assetgames", "rider_assetgames.glb")

# Exact 1984 CB400N Euro-Spec dimensions (meters, ground y = 0.0)
WHEELBASE = 1.390
Z_FRONT_AXLE = 0.7131
Z_REAR_AXLE = -0.6770
Z_NOSE = 1.045
Z_TAIL = -1.040
TOTAL_LEN = Z_NOSE - Z_TAIL             # 2.085 m
TOTAL_WIDTH = 0.745
SEAT_H = 0.815
TANK_TOP_H = 0.960
OVERALL_H = 1.245
BODEN = 0.0

FRONT_R = 0.3318
FRONT_RIM_R = 0.244
FRONT_W = 0.104

REAR_R = 0.3314
REAR_RIM_R = 0.244
REAR_W = 0.132

# Solved exact un-steering & normalization parameters for bike_cb750f.glb (raw Blender world coords)
RAW_XC = 0.03933
RAW_STEER_PIV = Vector((RAW_XC, -0.44130, 0.84860))
RAW_RAKE_DEG = 29.361
RAW_UNSTEER_DEG = -29.988
RAW_FRONT_AXLE = Vector((RAW_XC, -0.7359, 0.3283))
RAW_REAR_AXLE = Vector((RAW_XC, +0.6868, 0.3364))
RAW_WHEELBASE = RAW_REAR_AXLE.y - RAW_FRONT_AXLE.y  # 1.42270 m
RAW_SCALE = WHEELBASE / RAW_WHEELBASE               # 0.97702
RAW_Y_MID = 0.5 * (RAW_FRONT_AXLE.y + RAW_REAR_AXLE.y)
RAW_PITCH_FIX = math.atan2(-0.0030 - (-0.0115), RAW_WHEELBASE)
_M_PITCH = Matrix.Rotation(-RAW_PITCH_FIX, 4, "X")
RAW_Z_FLOOR = 0.5 * (
    (_M_PITCH @ Vector((0.0, RAW_FRONT_AXLE.y, -0.0115))).z
    + (_M_PITCH @ Vector((0.0, RAW_REAR_AXLE.y, -0.0030))).z
)

# Matrix to un-steer front fork & front wheel in raw GLB space
M_RAW_UNSTEER = (
    Matrix.Translation(RAW_STEER_PIV)
    @ Matrix.Rotation(
        math.radians(RAW_UNSTEER_DEG),
        4,
        Vector((0.0, math.sin(math.radians(RAW_RAKE_DEG)), math.cos(math.radians(RAW_RAKE_DEG)))).normalized(),
    )
    @ Matrix.Translation(-RAW_STEER_PIV)
)

# Matrix converting raw GLB world coords -> normalized Blender to_bl() coords (+Y Front, -X Left, +Z Up)
M_RAW_TO_BL = (
    Matrix.Translation((0.0, 0.0180, 0.0))
    @ Matrix.Scale(RAW_SCALE, 4)
    @ Matrix.Rotation(math.pi, 4, "Z")
    @ Matrix.Translation((0.0, 0.0, -RAW_Z_FLOOR))
    @ _M_PITCH
    @ Matrix.Translation((-RAW_XC, -RAW_Y_MID, 0.0))
)

# Effective OmegaSim steering-head pivot & rake (matching real fork angle!)
RAKE_DEG = 26.0
RAKE_RAD = math.radians(RAKE_DEG)
_sh_bl = M_RAW_TO_BL @ RAW_STEER_PIV
STEER_HEAD = (-float(_sh_bl.x), float(_sh_bl.z), float(_sh_bl.y))  # (0.0, ~0.8385, ~0.4202)
STEER_AXIS = (0.0, math.cos(RAKE_RAD), -math.sin(RAKE_RAD))

# Exact measured rider contact points on the normalized CB400N (OmegaSim meters: +X Left, +Y Up, +Z Front)
SEAT_POCKET = (0.0, 0.840, -0.255)
FOOTPEG_L = ( 0.228, 0.299, -0.149)
FOOTPEG_R = (-0.228, 0.299, -0.149)
GRIP_L = ( 0.316, 1.031, 0.269)
GRIP_R = (-0.316, 1.031, 0.269)

# Default articulated 3D rider pivots (overridden dynamically by exact posed armature bone heads!)
RIDER_PELVIS = (0.0, 0.895, -0.260)
RIDER_TORSO = (0.0, 0.985, -0.235)
RIDER_NECK = (0.0, 1.345, -0.055)
RIDER_HIP_L = ( 0.092, 0.895, -0.250)
RIDER_HIP_R = (-0.092, 0.895, -0.250)

# First-person Helmet / Cockpit camera eye & exact mirror positions (OmegaSim m)
VR_EYE = (0.0, 1.445, -0.045)
MIRROR_L_POS = ( 0.417, 1.226, 0.246)
MIRROR_R_POS = (-0.417, 1.226, 0.246)

TEX_FILES = {
    "paint_rot":     "cb400_rot.webp",
    "paint_schwarz": "cb400_schwarz.webp",
    "paint_racing":  "cb400_racing.webp",
    "metal":         "cb400_metal.webp",
    "rider":         "cb400_rider.webp",
    "glass":         "cb400_glass.webp",
}

LIVERIES = [
    ("rot",     "Monza Rot / Weiß",                   (186, 18, 24),  (242, 243, 245), (218, 174, 58)),
    ("schwarz", "Jet Schwarz / Gold",                 (18, 20, 24),   (222, 174, 58),  (196, 28, 30)),
    ("racing",  "Endurance #40 (Weiß / Blau / Rot)",  (238, 240, 244), (18, 56, 146),  (206, 22, 28)),
]


def clamp(v, lo, hi):
    return lo if v < lo else (hi if v > hi else v)


def to_bl(pt):
    """OmegaSim (+X left, +Y up, +Z front) -> Blender (-X, +Z, +Y)."""
    return Vector((-float(pt[0]), float(pt[2]), float(pt[1])))


def from_bl(v):
    """Blender -> OmegaSim (+X left, +Y up, +Z front)."""
    return (-float(v[0]), float(v[2]), float(v[1]))


def link_obj(name, mesh, mat=None, smooth=True):
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if mat is not None:
        obj.data.materials.append(mat)
    if smooth and len(mesh.polygons):
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.update()
    return obj


def tag_obj(obj, tex, name=None, gruppe="auto", rolle=None, licht=None, cockpit_hide=False):
    obj["os_tex"] = tex
    obj["os_gruppe"] = gruppe
    if name:
        obj["os_name"] = name
    if rolle:
        obj["os_rolle"] = rolle
    if licht:
        obj["os_licht"] = licht
    if cockpit_hide:
        obj["os_cockpit_hide"] = True
    return obj


def uv_box(u0, v0, u1, v1, tu, tv):
    return (u0 + (u1 - u0) * clamp(tu, 0.0, 1.0), v0 + (v1 - v0) * clamp(tv, 0.0, 1.0))


def add_tube(bm, uv_layer, pts_os, radii, segs=24, uv_rect=(0.05, 0.05, 0.45, 0.45), cap_start=True, cap_end=True):
    """Sweep a smooth multi-segment round tube along a 3D polyline in OmegaSim coordinates."""
    pts = [to_bl(p) for p in pts_os]
    if isinstance(radii, (int, float)):
        rads = [float(radii)] * len(pts)
    else:
        rads = [float(r) for r in radii]
    rings = []
    prev_n = None
    for i, p in enumerate(pts):
        if i == 0:
            t = (pts[1] - pts[0]).normalized()
        elif i == len(pts) - 1:
            t = (pts[-1] - pts[-2]).normalized()
        else:
            t = (pts[i + 1] - pts[i - 1]).normalized()
        if t.length < 1e-6:
            t = Vector((0, 1, 0))
        if prev_n is None:
            ref = Vector((1, 0, 0)) if abs(t.x) < 0.85 else Vector((0, 0, 1))
            n = (ref - t * ref.dot(t)).normalized()
        else:
            n = prev_n - t * prev_n.dot(t)
            if n.length < 1e-5:
                ref = Vector((1, 0, 0)) if abs(t.x) < 0.85 else Vector((0, 0, 1))
                n = (ref - t * ref.dot(t)).normalized()
            else:
                n.normalize()
        b = t.cross(n).normalized()
        prev_n = n
        r = rads[i]
        ring = []
        for s in range(segs):
            a = 2.0 * math.pi * s / segs
            v = p + (n * math.cos(a) + b * math.sin(a)) * r
            ring.append(bm.verts.new(v))
        rings.append(ring)

    u0, v0, u1, v1 = uv_rect
    n_p = len(rings)
    for i in range(n_p - 1):
        tv0 = i / float(n_p - 1)
        tv1 = (i + 1) / float(n_p - 1)
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((rings[i][s], rings[i][sn], rings[i + 1][sn], rings[i + 1][s]))
            tu0, tu1 = s / float(segs), (s + 1) / float(segs)
            uvs = ((tu0, tv0), (tu1, tv0), (tu1, tv1), (tu0, tv1))
            for lp, (tu, tv) in zip(f.loops, uvs):
                lp[uv_layer].uv = uv_box(u0, v0, u1, v1, tu, tv)
    if cap_start:
        c0 = bm.verts.new(pts[0])
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((c0, rings[0][sn], rings[0][s]))
            for lp in f.loops:
                lp[uv_layer].uv = uv_box(u0, v0, u1, v1, 0.5, 0.0)
    if cap_end:
        c1 = bm.verts.new(pts[-1])
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((c1, rings[-1][s], rings[-1][sn]))
            for lp in f.loops:
                lp[uv_layer].uv = uv_box(u0, v0, u1, v1, 0.5, 1.0)


def add_box(bm, uv_layer, center_os, size_os, rot_deg=(0, 0, 0), bevel=0.004, uv_rect=(0.05, 0.05, 0.45, 0.45)):
    """Add a beveled box into an existing bmesh with clean UV mapping."""
    tmp = bmesh.new()
    bmesh.ops.create_cube(tmp, size=1.0)
    sx, sy, sz = size_os
    for v in tmp.verts:
        v.co.x *= sx
        v.co.y *= sz
        v.co.z *= sy
    if bevel > 0.0:
        bmesh.ops.bevel(tmp, geom=list(tmp.edges), offset=bevel, segments=2, affect="EDGES", clamp_overlap=True)
    ax, ay, az = [math.radians(a) for a in rot_deg]
    rm = Matrix.Rotation(ax, 4, "X") @ Matrix.Rotation(ay, 4, "Z") @ Matrix.Rotation(az, 4, "Y")
    bmesh.ops.transform(tmp, matrix=rm, verts=tmp.verts)
    off = to_bl(center_os)
    bmesh.ops.translate(tmp, vec=off, verts=tmp.verts)
    tmp.normal_update()

    u0, v0, u1, v1 = uv_rect
    vmap = {v: bm.verts.new(v.co) for v in tmp.verts}
    for f in tmp.faces:
        n = f.normal
        axn, ayn, azn = abs(n.x), abs(n.y), abs(n.z)
        nf = bm.faces.new([vmap[v] for v in f.verts])
        for lp in nf.loops:
            p = lp.vert.co - off
            if ayn >= axn and ayn >= azn:
                tu = clamp((0.5 - p.x / max(1e-4, sx)) if n.y >= 0.0 else (0.5 + p.x / max(1e-4, sx)), 0.0, 1.0)
                tv = clamp(0.5 + p.z / max(1e-4, sy), 0.0, 1.0)
            elif axn >= ayn and axn >= azn:
                tu = clamp(0.5 + (-p.y if n.x < 0 else p.y) / max(1e-4, sz), 0.0, 1.0)
                tv = clamp(0.5 + p.z / max(1e-4, sy), 0.0, 1.0)
            else:
                tu = clamp(0.5 - p.x / max(1e-4, sx), 0.0, 1.0)
                tv = clamp(0.5 + p.y / max(1e-4, sz), 0.0, 1.0)
            lp[uv_layer].uv = uv_box(u0, v0, u1, v1, tu, tv)
    tmp.free()


def add_cylinder_x(bm, uv_layer, center_os, radius, width, segs=32, uv_rect=(0.05, 0.05, 0.45, 0.45), cap_uv_rect=None):
    """Add a wheel/disc/engine cylinder whose axis is along OmegaSim X (left-right)."""
    cx, cy, cz = center_os
    hw = width * 0.5
    r_l, r_r = [], []
    for i in range(segs):
        a = 2.0 * math.pi * i / segs
        r_l.append(bm.verts.new(to_bl((cx + hw, cy + radius * math.sin(a), cz + radius * math.cos(a)))))
        r_r.append(bm.verts.new(to_bl((cx - hw, cy + radius * math.sin(a), cz + radius * math.cos(a)))))
    u0, v0, u1, v1 = uv_rect
    for i in range(segs):
        j = (i + 1) % segs
        f = bm.faces.new((r_l[i], r_l[j], r_r[j], r_r[i]))
        for lp in f.loops:
            lp[uv_layer].uv = uv_box(u0, v0, u1, v1, i / float(segs), 0.5)
    cu0, cv0, cu1, cv1 = cap_uv_rect if cap_uv_rect else uv_rect
    cl = bm.verts.new(to_bl((cx + hw, cy, cz)))
    cr = bm.verts.new(to_bl((cx - hw, cy, cz)))
    for i in range(segs):
        j = (i + 1) % segs
        fl = bm.faces.new((cl, r_l[j], r_l[i]))
        fr = bm.faces.new((cr, r_r[i], r_r[j]))
        for side_sgn, f in ((1.0, fl), (-1.0, fr)):
            for lp in f.loops:
                _, oy, oz = from_bl(lp.vert.co)
                # Non-mirrored circular cap UVs!
                tu = clamp(0.5 + side_sgn * (cz - oz) / max(1e-4, 2.0 * radius), 0.0, 1.0)
                tv = clamp(0.5 + (oy - cy) / max(1e-4, 2.0 * radius), 0.0, 1.0)
                lp[uv_layer].uv = uv_box(cu0, cv0, cu1, cv1, tu, tv)
