#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.0.32 — Maserati MC12 GT1 AAA 6-DOF VR Cockpit Overhaul (Blender 5.3).

Replaces the legacy 3,276-tri generic carbon-brick interior of img/autos/mc12gt1/
with a 15,000-22,000 tri film-reference Maserati MC12 GT1 FIA GT1 carbon cockpit
tailored to exact measured auto.bin windshield, A-pillar, roof, sill, cowl, and
floor geometry.

Key fixes & features:
  - Preserves mc12gt1's v2.0.31 Maserati Trident steering wheel (INT_Wheel_V31_Matte,
    INT_Wheel_V31_Trim, gruppe='lenkrad', tex='img/autos/vr_wheels_atlas.webp').
  - Eliminates the solid black top ~30% viewport slab (hides banner_ext, black_glass,
    headliner in cockpitAusblenden; adds sleek curved Alcantara roof header & slim visor).
  - Eliminates floating chrome vent rings & legacy interior clutter (hides chrome and
    carbon_fiber_no_env in cockpitAusblenden; models real recessed 24-seg dash vents).
  - Lofted curved teardrop anti-glare Alcantara upper dashboard + watertight curved
    carbon cowl/firewall bulkhead extending cleanly past the windshield base (ZERO holes).
  - HOLLOW U-shaped sculpted binnacle visor housing a 100% unobstructed live Bosch DDU10
    display (INT_LiveDash, rolle='cockpit_emissive', tile (1,2)) + upper shift-LED strip.
  - Driver-angled carbon switch console with live TRIP/switch faceplate (tile (3,2)),
    physical 3D toggle switches, guarded master-kill cover, rotary encoders, brake-bias
    wheel, and billet sequential shifter with pleated gaiter boot.
  - Billet 3-pedal floor box (drilled pedals, master cylinders, heel plate, footrest),
    steering column shroud + dual stalks, FIA fire extinguisher with billet straps in
    passenger footwell, carbon ECU/telemetry module, sculpted carbon door cards,
    smooth >=24-seg FIA tubular roll cage with foam padding, FIA carbon bucket seat
    with 6-point red harness behind vr_eye, and 24-seg shaped mirrors (L/R/M).
  - Packs cockpit.bin in k16 format via bin_kompakt with round-trip verification and
    updates cockpitAusblenden + vr_eye in auto.json & auto_perf.json while leaving
    the entire 'livree' block untouched.

Run via:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --python tools/vr_cockpit_waveD_mc12.py
"""
import io
import json
import math
import os
import sys

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import bin_kompakt

CAR_ID = "mc12gt1"
CAR_DIR = os.path.join(REPO, "img", "autos", CAR_ID)
ATLAS_URL = "img/autos/vr_cockpit_atlas.webp"
ATLAS_N_URL = "img/autos/vr_cockpit_atlas_n.webp"

# 4x4 atlas tile coordinates (col, row), matching tools/vr_cockpit_atlas.py (V=0 top)
T_ALCANTARA = (0, 0)
T_CARBON = (1, 0)
T_LEATHER = (2, 0)
T_ALU = (3, 0)
T_CAGE = (0, 1)
T_HARNESS = (1, 1)
T_WHEEL_SUEDE = (2, 1)
T_FLOOR = (3, 1)
T_GT3_DASH = (1, 2)
T_F1_WHEEL = (2, 2)
T_SWITCHES = (3, 2)
T_TRIM = (0, 3)
T_EXTING = (3, 3)

# Sub-tile UVs inside 512x512 tiles
UV_FULL = (0.0, 0.0, 1.0, 1.0)
UV_DDU10 = (0.020, 0.020, 0.980, 0.980)
UV_SHIFT_ROW = (0.052, 0.056, 0.948, 0.156)
UV_SWITCH_FULL = (0.022, 0.022, 0.978, 0.978)
UV_HARNESS_RED = (0.06, 0.06, 0.94, 0.34)     # pure red FIA woven webbing (no buckle)
UV_HARNESS_BUCKLE = (0.14, 0.37, 0.86, 0.63)  # silver/black camlock buckle band
UV_YELLOW_ACCENT = (0.465, 0.08, 0.535, 0.92) # vivid motorsport yellow strip
UV_RED_SOLID = (0.06, 0.06, 0.94, 0.24)       # solid FIA fire-red band from T_EXTING
UV_EXTING_LABEL = (0.02, 0.06, 0.98, 0.94)    # red bottle with white FIRE EXT. label

# Calibrated MC12 GT1 LHD driver eye point & preserved v2.0.31 steering wheel pivot (-1.5 cm Y to clear ShiftLED!)
VR_EYE = [0.346, 0.832, 0.105]
SW_PIVOT = [0.346, 0.650, 0.610]
SW_TILT_DEG = 16.0
SW_FAKTOR = 2.6

# Parts in auto.json / auto_perf.json to hide strictly inside cockpit camera
COCKPIT_HIDE_PARTS = [
    "mirrorLeft",
    "mirrorRight",
    "banner_ext",
    "black_glass",
    "chrome",
    "headliner",
    "carbon_fiber_no_env",
]


# ==============================================================================
# Geometry & UV Helpers
# ==============================================================================

def _tile_uv_bounds(tile, sub=UV_FULL, pad=0.008):
    col, row = tile
    tu0 = col * 0.25 + pad
    tv0 = row * 0.25 + pad
    tdu = 0.25 - 2.0 * pad
    tdv = 0.25 - 2.0 * pad
    su0, sv0, su1, sv1 = sub
    return tu0 + su0 * tdu, tv0 + sv0 * tdv, (su1 - su0) * tdu, (sv1 - sv0) * tdv


def _rot_mat(rot_euler):
    return (
        Matrix.Rotation(rot_euler[2], 4, "Z")
        @ Matrix.Rotation(rot_euler[1], 4, "Y")
        @ Matrix.Rotation(rot_euler[0], 4, "X")
    )


def _uv_triplanar(bm, uv_layer, tile, u_scale=2.2, v_scale=2.2, face_filter=None, sub=UV_FULL):
    u0, v0, du, dv = _tile_uv_bounds(tile, sub=sub, pad=0.008)
    faces = bm.faces if face_filter is None else face_filter
    for f in faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if ay >= ax and ay >= az:
                su, sv = co.x * u_scale, co.z * v_scale
            elif ax >= az:
                su, sv = co.z * u_scale, co.y * v_scale
            else:
                su, sv = co.x * u_scale, co.y * v_scale
            fu = abs(((su % 2.0) + 2.0) % 2.0 - 1.0)
            fv = abs(((sv % 2.0) + 2.0) % 2.0 - 1.0)
            loop[uv_layer].uv = (u0 + fu * du, v0 + fv * dv)


def _norm3(v):
    n = math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
    if n < 1e-9:
        return (0.0, 0.0, -1.0)
    return (v[0] / n, v[1] / n, v[2] / n)


def _cross3(a, b):
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def _measure_auto_hull():
    """Reads mc12gt1 auto.bin to verify exact windshield/roof/sill bounds."""
    aj, E, I = bin_kompakt.lesen(
        os.path.join(CAR_DIR, "auto.json"),
        os.path.join(CAR_DIR, "auto.bin"),
    )
    info = {}
    for nm in ("window", "mirrorLeft", "mirrorRight", "body", "undercarriage"):
        for t in aj.get("teile", []):
            if t.get("name") == nm:
                e0, i0, ni = int(t.get("ecke0", 0)), int(t["index0"]), int(t["indizes"])
                idx = np.unique(I[i0:i0 + ni].astype(np.int64)) + e0
                pts = E[idx, :3]
                info[nm] = (pts.min(axis=0), pts.max(axis=0))
    return aj, info


class PartBuilder:
    """High-detail Blender 5.3 bmesh builder for AAA cockpit assemblies."""

    def __init__(self, name, gruppe="cockpit", rolle="cockpit", rough=0.65, open_driver_facing=False):
        self.name = name
        self.gruppe = gruppe
        self.rolle = rolle
        self.rough = rough
        self.open_driver_facing = open_driver_facing
        self.bm = bmesh.new()
        self.uv_layer = self.bm.loops.layers.uv.new("UVMap")

    def add_box(self, center, size, tile, rot_euler=(0.0, 0.0, 0.0), bevel=0.0, segs=2,
                u_scale=2.2, v_scale=2.2, sub=UV_FULL):
        mat = Matrix.Translation(Vector(center)) @ _rot_mat(rot_euler) @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
        res = bmesh.ops.create_cube(self.bm, size=1.0, matrix=mat)
        vset = set(res["verts"])
        edges = [e for e in self.bm.edges if e.verts[0] in vset and e.verts[1] in vset]
        faces_before = set(self.bm.faces)
        if bevel > 0.0 and edges:
            bres = bmesh.ops.bevel(
                self.bm, geom=edges, offset=bevel, offset_type="OFFSET",
                segments=segs, profile=0.55, affect="EDGES", clamp_overlap=True,
            )
            for v in bres.get("verts", []):
                vset.add(v)
        new_faces = [f for f in self.bm.faces if f not in faces_before or all(v in vset for v in f.verts)]
        self.bm.normal_update()
        _uv_triplanar(self.bm, self.uv_layer, tile, u_scale=u_scale, v_scale=v_scale, face_filter=new_faces, sub=sub)

    def add_tube(self, p0, p1, radius, tile, segs=24, r1=None, cap_ends=True, sub=UV_FULL, wrap_label=False):
        segs = max(24, int(segs))
        v0, v1 = Vector(p0), Vector(p1)
        diff = v1 - v0
        length = diff.length
        if length < 1e-4:
            return
        mid = (v0 + v1) * 0.5
        rot = Vector((0.0, 0.0, 1.0)).rotation_difference(diff.normalized()).to_matrix().to_4x4()
        mat = Matrix.Translation(mid) @ rot
        faces_before = set(self.bm.faces)
        bmesh.ops.create_cone(
            self.bm, cap_ends=cap_ends, cap_tris=True, segments=segs,
            radius1=radius, radius2=radius if r1 is None else r1,
            depth=length, matrix=mat,
        )
        new_faces = [f for f in self.bm.faces if f not in faces_before]
        self.bm.normal_update()
        u0, v0_uv, du, dv = _tile_uv_bounds(tile, sub=sub, pad=0.008)
        inv_mat = mat.inverted()
        for f in new_faces:
            for loop in f.loops:
                lp = inv_mat @ loop.vert.co
                ang = (math.atan2(lp.y, lp.x) + math.pi) / math.tau
                t_len = max(0.0, min(1.0, (lp.z / max(1e-4, length)) + 0.5))
                if wrap_label:
                    fu = t_len
                    fv = abs(((ang * 2.0) % 2.0) - 1.0)
                else:
                    fu = abs(((ang * 2.0) % 2.0) - 1.0)
                    fv = t_len
                loop[self.uv_layer].uv = (u0 + fu * du, v0_uv + fv * dv)

    def add_curved_tube(self, points, radius, tile, segs=24, cap_ends=True, sub=UV_FULL):
        segs = max(24, int(segs))
        pts = [Vector(p) for p in points]
        if len(pts) < 2:
            return
        rings = []
        up_ref = Vector((0.0, 1.0, 0.0))
        prev_n = None
        for idx, pt in enumerate(pts):
            if idx == 0:
                tang = (pts[1] - pts[0]).normalized()
            elif idx == len(pts) - 1:
                tang = (pts[-1] - pts[-2]).normalized()
            else:
                t1 = (pts[idx] - pts[idx - 1]).normalized()
                t2 = (pts[idx + 1] - pts[idx]).normalized()
                tang = t1 + t2
                tang = tang.normalized() if tang.length > 1e-5 else t2
            if prev_n is None:
                ref = up_ref if abs(tang.dot(up_ref)) < 0.92 else Vector((1.0, 0.0, 0.0))
                n = tang.cross(ref).normalized()
            else:
                n = prev_n - tang * prev_n.dot(tang)
                n = n.normalized() if n.length > 1e-5 else tang.cross(Vector((0.0, 0.0, 1.0))).normalized()
            b = tang.cross(n).normalized()
            prev_n = n
            ring = [
                self.bm.verts.new(pt + (n * math.cos(j * math.tau / segs) + b * math.sin(j * math.tau / segs)) * radius)
                for j in range(segs)
            ]
            rings.append(ring)

        u0, v0_uv, du, dv = _tile_uv_bounds(tile, sub=sub, pad=0.008)
        for k in range(len(rings) - 1):
            ra, rb = rings[k], rings[k + 1]
            va, vb = k / float(len(rings) - 1), (k + 1) / float(len(rings) - 1)
            for j in range(segs):
                jn = (j + 1) % segs
                try:
                    f = self.bm.faces.new((ra[j], rb[j], rb[jn], ra[jn]))
                    ua = abs(((j / float(segs)) * 2.0) - 1.0)
                    ub = abs((((j + 1) / float(segs)) * 2.0) - 1.0)
                    f.loops[0][self.uv_layer].uv = (u0 + ua * du, v0_uv + va * dv)
                    f.loops[1][self.uv_layer].uv = (u0 + ua * du, v0_uv + vb * dv)
                    f.loops[2][self.uv_layer].uv = (u0 + ub * du, v0_uv + vb * dv)
                    f.loops[3][self.uv_layer].uv = (u0 + ub * du, v0_uv + va * dv)
                except ValueError:
                    pass
        if cap_ends:
            for ring, rev in ((rings[0], True), (rings[-1], False)):
                try:
                    f = self.bm.faces.new(list(reversed(ring)) if rev else ring)
                    for lp in f.loops:
                        lp[self.uv_layer].uv = (u0 + 0.5 * du, v0_uv + 0.5 * dv)
                except ValueError:
                    pass

    def add_sphere(self, center, radius, tile, segs=24, rings=12, scale=(1.0, 1.0, 1.0), sub=UV_FULL):
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center)) @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
        faces_before = set(self.bm.faces)
        bmesh.ops.create_uvsphere(self.bm, u_segments=segs, v_segments=rings, radius=radius, matrix=mat)
        new_faces = [f for f in self.bm.faces if f not in faces_before]
        self.bm.normal_update()
        _uv_triplanar(self.bm, self.uv_layer, tile, u_scale=3.0, v_scale=3.0, face_filter=new_faces, sub=sub)

    def add_lofted_shell(self, profiles, tile, close_u=False, cap_ends=True, u_scale=2.2, v_scale=2.2, sub=UV_FULL):
        """Lofts a smooth closed or open multi-section solid mesh from list of point rings."""
        rings = [[self.bm.verts.new(Vector(p)) for p in prof] for prof in profiles]
        n_r = len(rings)
        n_p = len(rings[0])
        new_faces = []
        for k in range(n_r - 1):
            ra, rb = rings[k], rings[k + 1]
            j_lim = n_p if close_u else (n_p - 1)
            for j in range(j_lim):
                jn = (j + 1) % n_p
                try:
                    new_faces.append(self.bm.faces.new((ra[j], rb[j], rb[jn], ra[jn])))
                except ValueError:
                    pass
        if cap_ends and close_u:
            for ring, rev in ((rings[0], True), (rings[-1], False)):
                try:
                    new_faces.append(self.bm.faces.new(list(reversed(ring)) if rev else ring))
                except ValueError:
                    pass
        self.bm.normal_update()
        _uv_triplanar(self.bm, self.uv_layer, tile, u_scale=u_scale, v_scale=v_scale, face_filter=new_faces, sub=sub)

    def add_ring_bezel(self, center, outer_r, inner_r, depth, tile, rot_euler=(0.0, 0.0, 0.0), segs=28, sub=UV_FULL):
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center)) @ _rot_mat(rot_euler)
        cham = min(0.0028, (outer_r - inner_r) * 0.42, depth * 0.35)
        prof = [
            (outer_r, depth * 0.5),
            (outer_r, -depth * 0.5 + cham),
            (outer_r - cham * 0.65, -depth * 0.5),
            (inner_r + cham * 0.65, -depth * 0.5),
            (inner_r, -depth * 0.5 + cham),
            (inner_r, depth * 0.5),
        ]
        n_p = len(prof)
        rings = []
        for i in range(segs):
            a = i * math.tau / segs
            ca, sa = math.cos(a), math.sin(a)
            rings.append([self.bm.verts.new(mat @ Vector((ca * r, sa * r, z))) for r, z in prof])
        u0, v0_uv, du, dv = _tile_uv_bounds(tile, sub=sub, pad=0.010)
        for i in range(segs):
            inext = (i + 1) % segs
            ua = abs(((i / float(segs)) * 2.0) - 1.0)
            ub = abs((((i + 1) / float(segs)) * 2.0) - 1.0)
            for k in range(n_p):
                kn = (k + 1) % n_p
                try:
                    f = self.bm.faces.new((rings[i][k], rings[inext][k], rings[inext][kn], rings[i][kn]))
                    va, vb = k / float(n_p), (k + 1) / float(n_p)
                    f.loops[0][self.uv_layer].uv = (u0 + ua * du, v0_uv + va * dv)
                    f.loops[1][self.uv_layer].uv = (u0 + ub * du, v0_uv + va * dv)
                    f.loops[2][self.uv_layer].uv = (u0 + ub * du, v0_uv + vb * dv)
                    f.loops[3][self.uv_layer].uv = (u0 + ua * du, v0_uv + vb * dv)
                except ValueError:
                    pass

    def add_panel_quad(self, center, width, height, tile, sub=UV_FULL, rot_euler=(0.0, 0.0, 0.0)):
        """Single flat driver-facing (-Z) quad mapped cleanly to sub-tile (V=0 top, +X left)."""
        mat = Matrix.Translation(Vector(center)) @ _rot_mat(rot_euler)
        u0, v0_uv, du, dv = _tile_uv_bounds(tile, sub=sub, pad=0.002)
        hw, hh = width * 0.5, height * 0.5
        pts = [
            (Vector((+hw, -hh, 0.0)), (u0, v0_uv + dv)),
            (Vector((-hw, -hh, 0.0)), (u0 + du, v0_uv + dv)),
            (Vector((-hw, +hh, 0.0)), (u0 + du, v0_uv)),
            (Vector((+hw, +hh, 0.0)), (u0, v0_uv)),
        ]
        vs = [self.bm.verts.new(mat @ p) for p, _ in pts]
        f = self.bm.faces.new(vs)
        for lp, (_, uv) in zip(f.loops, pts):
            lp[self.uv_layer].uv = uv

    def add_hollow_u_visor(self, center, inner_w, inner_h, depth, wall, tile, back_tile=T_TRIM,
                           segs=28, brow_overhang=0.042):
        """Genuine HOLLOW open-front sculpted U-shaped race visor hood (open toward -Z!).
        Backplate sits strictly at z_back = center[2] + depth*0.5 so recessed DDU10 is 100% unobstructed.
        """
        segs = max(24, int(segs))
        cx, cy, cz = center
        hw = inner_w * 0.5
        hh = inner_h * 0.5
        z_front_bot = cz - depth * 0.5
        z_front_top = cz - depth * 0.5 - brow_overhang
        z_back = cz + depth * 0.5

        # Sculpted rounded-trapezoid / superellipse upper arch U-profile (from +hw bottom -> top -> -hw bottom)
        inner_pts = []
        outer_pts = []
        corner_r = min(hw * 0.28, hh * 0.42)
        inner_pts.append((+hw, -hh))
        outer_pts.append((+hw + wall, -hh - wall * 0.25))
        # Left cheek up to top-left curve
        inner_pts.append((+hw, +hh - corner_r))
        outer_pts.append((+hw + wall, +hh - corner_r))
        # Smooth arched top brow (16+ smooth segments across rounded corners + gentle domed crown)
        for i in range(segs + 1):
            t = i / float(segs)  # 0 (left +hw) -> 1 (right -hw)
            ang = t * math.pi
            ca, sa = math.cos(ang), math.sin(ang)
            # Superellipse arch (power 0.62) for sculpted Italian motorsport binnacle silhouette!
            sx = 1.0 if ca >= 0 else -1.0
            ix = sx * (abs(ca) ** 0.60) * hw
            iy = (+hh - corner_r) + (sa ** 0.72) * (corner_r + 0.008)
            ox = sx * (abs(ca) ** 0.60) * (hw + wall)
            oy = (+hh - corner_r) + (sa ** 0.72) * (corner_r + 0.008 + wall)
            inner_pts.append((ix, iy))
            outer_pts.append((ox, oy))
        # Right cheek down to bottom
        inner_pts.append((-hw, +hh - corner_r))
        outer_pts.append((-hw - wall, +hh - corner_r))
        inner_pts.append((-hw, -hh))
        outer_pts.append((-hw - wall, -hh - wall * 0.25))

        n = len(inner_pts)
        v_in_f, v_out_f, v_in_b, v_out_b = [], [], [], []
        for (ix, iy), (ox, oy) in zip(inner_pts, outer_pts):
            top_frac = max(0.0, min(1.0, (iy + hh) / max(1e-4, inner_h + 0.008)))
            zf = z_front_bot + (z_front_top - z_front_bot) * (top_frac ** 1.25)
            # Subtle backward taper on rear outer shell so visor blends smoothly into curved dash
            v_in_f.append(self.bm.verts.new(Vector((cx + ix, cy + iy, zf))))
            v_out_f.append(self.bm.verts.new(Vector((cx + ox, cy + oy, zf + 0.005))))
            v_in_b.append(self.bm.verts.new(Vector((cx + ix, cy + iy, z_back))))
            v_out_b.append(self.bm.verts.new(Vector((cx + ox, cy + oy * 0.96, z_back + 0.020))))

        faces_hood = []
        for i in range(n - 1):
            faces_hood.append(self.bm.faces.new((v_out_f[i], v_in_f[i], v_in_f[i + 1], v_out_f[i + 1])))
            faces_hood.append(self.bm.faces.new((v_in_f[i], v_in_b[i], v_in_b[i + 1], v_in_f[i + 1])))
            faces_hood.append(self.bm.faces.new((v_out_b[i], v_out_f[i], v_out_f[i + 1], v_out_b[i + 1])))
            faces_hood.append(self.bm.faces.new((v_in_b[i], v_out_b[i], v_out_b[i + 1], v_in_b[i + 1])))

        # Bottom shelf of open U-visor cavity
        faces_hood.append(self.bm.faces.new((v_in_f[-1], v_in_b[-1], v_in_b[0], v_in_f[0])))
        faces_hood.append(self.bm.faces.new((v_out_f[0], v_out_b[0], v_out_b[-1], v_out_f[-1])))
        faces_hood.append(self.bm.faces.new((v_out_f[-1], v_in_f[-1], v_in_f[0], v_out_f[0])))

        self.bm.normal_update()
        _uv_triplanar(self.bm, self.uv_layer, tile, u_scale=2.4, v_scale=2.4, face_filter=faces_hood)

        # Solid recessed matte backplate strictly BEHIND z_back
        self.add_box(
            (cx, cy, z_back + 0.010),
            (inner_w + wall * 1.4, inner_h + wall * 0.8, 0.018),
            back_tile, bevel=0.003, segs=1, u_scale=2.0, v_scale=2.0,
        )

    def add_pleated_boot(self, base_center, top_center, r_base, r_top, tile, folds=5, segs=24):
        segs = max(24, int(segs))
        p0, p1 = Vector(base_center), Vector(top_center)
        n_rings = folds * 2 + 1
        rings = []
        for k in range(n_rings):
            t = k / float(n_rings - 1)
            c = p0.lerp(p1, t)
            r = r_base + (r_top - r_base) * t
            if 0 < k < n_rings - 1:
                r += (0.0055 if (k % 2 == 1) else -0.0042) * (1.0 - 0.30 * t)
            rings.append([
                self.bm.verts.new(Vector((c.x + math.cos(j * math.tau / segs) * r, c.y, c.z + math.sin(j * math.tau / segs) * r)))
                for j in range(segs)
            ])
        u0, v0_uv, du, dv = _tile_uv_bounds(tile, pad=0.010)
        for k in range(n_rings - 1):
            ra, rb = rings[k], rings[k + 1]
            va, vb = k / float(n_rings - 1), (k + 1) / float(n_rings - 1)
            for j in range(segs):
                jn = (j + 1) % segs
                f = self.bm.faces.new((ra[j], rb[j], rb[jn], ra[jn]))
                ua = abs(((j / float(segs)) * 2.0) - 1.0)
                ub = abs((((j + 1) / float(segs)) * 2.0) - 1.0)
                f.loops[0][self.uv_layer].uv = (u0 + ua * du, v0_uv + va * dv)
                f.loops[1][self.uv_layer].uv = (u0 + ua * du, v0_uv + vb * dv)
                f.loops[2][self.uv_layer].uv = (u0 + ub * du, v0_uv + vb * dv)
                f.loops[3][self.uv_layer].uv = (u0 + ub * du, v0_uv + va * dv)

    def add_toggle_switch(self, pos, rot_euler=(0.0, 0.0, 0.0), flipped_up=True, guarded=False):
        mat = Matrix.Translation(Vector(pos)) @ _rot_mat(rot_euler)
        p_base = mat @ Vector((0.0, 0.0, 0.001))
        p_nut = mat @ Vector((0.0, 0.0, -0.0050))
        self.add_tube(p_base, p_nut, 0.0055, T_ALU, segs=24, r1=0.0048)
        dy_tip = 0.0065 if flipped_up else -0.0065
        p_tip = mat @ Vector((0.0, dy_tip, -0.018))
        self.add_tube(p_nut, p_tip, 0.0020, T_ALU, segs=24, r1=0.0026)
        self.add_sphere(p_tip, 0.0027, T_ALU, segs=24, rings=10)
        if guarded:
            g_c = mat @ Vector((0.0, 0.011, -0.013))
            self.add_box(
                g_c, (0.012, 0.020, 0.011), T_HARNESS,
                rot_euler=(rot_euler[0] + 0.55, rot_euler[1], rot_euler[2]),
                bevel=0.0018, segs=1, sub=UV_HARNESS_RED,
            )

    def add_rotary_knob(self, pos, rot_euler=(0.0, 0.0, 0.0), radius=0.010, depth=0.012, tile=T_TRIM, cap_tile=T_ALU, cap_sub=UV_FULL):
        mat = Matrix.Translation(Vector(pos)) @ _rot_mat(rot_euler)
        p0 = mat @ Vector((0.0, 0.0, 0.001))
        p1 = mat @ Vector((0.0, 0.0, -depth))
        self.add_tube(p0, p1, radius, tile, segs=24, r1=radius * 0.88)
        p_cap = mat @ Vector((0.0, 0.0, -depth - 0.0018))
        self.add_tube(p1, p_cap, radius * 0.68, cap_tile, segs=24, sub=cap_sub)

    def add_sculpted_mirror_housing(self, center, w, h, depth, yaw_deg, tile_shell=T_TRIM, tile_bezel=T_TRIM, segs=28):
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center)) @ Matrix.Rotation(math.radians(yaw_deg), 4, "Y")
        hw, hh = w * 0.5, h * 0.5
        rim_t = 0.0068
        z_front = -depth * 0.5
        z_cavity = z_front + 0.0075
        z_rear = +depth * 0.5

        def _cpt(a, rx, ry, pwr=0.55):
            ca, sa = math.cos(a), math.sin(a)
            sx = 1.0 if ca >= 0 else -1.0
            sy = 1.0 if sa >= 0 else -1.0
            return sx * (abs(ca) ** pwr) * rx, sy * (abs(sa) ** pwr) * ry

        in_f, out_f, in_c, mid_r, tail_r = [], [], [], [], []
        for i in range(segs):
            a = i * math.tau / segs
            ix, iy = _cpt(a, hw, hh)
            ox, oy = _cpt(a, hw + rim_t, hh + rim_t)
            mx, my = _cpt(a, (hw + rim_t) * 0.94, (hh + rim_t) * 0.94)
            tx, ty = _cpt(a, (hw + rim_t) * 0.72, (hh + rim_t) * 0.68)
            in_f.append(self.bm.verts.new(mat @ Vector((ix, iy, z_front))))
            out_f.append(self.bm.verts.new(mat @ Vector((ox, oy, z_front + 0.002))))
            in_c.append(self.bm.verts.new(mat @ Vector((ix * 0.98, iy * 0.98, z_cavity))))
            mid_r.append(self.bm.verts.new(mat @ Vector((mx, my, z_front + depth * 0.56))))
            tail_r.append(self.bm.verts.new(mat @ Vector((tx, ty, z_rear))))

        v_back_c = self.bm.verts.new(mat @ Vector((0.0, 0.0, z_cavity + 0.002)))
        v_nose_c = self.bm.verts.new(mat @ Vector((0.0, 0.0, z_rear + 0.007)))

        bezel_faces, shell_faces = [], []
        for i in range(segs):
            inext = (i + 1) % segs
            bezel_faces.append(self.bm.faces.new((out_f[i], in_f[i], in_f[inext], out_f[inext])))
            bezel_faces.append(self.bm.faces.new((in_f[i], in_c[i], in_c[inext], in_f[inext])))
            bezel_faces.append(self.bm.faces.new((in_c[i], v_back_c, in_c[inext])))
            shell_faces.append(self.bm.faces.new((mid_r[i], out_f[i], out_f[inext], mid_r[inext])))
            shell_faces.append(self.bm.faces.new((tail_r[i], mid_r[i], mid_r[inext], tail_r[inext])))
            shell_faces.append(self.bm.faces.new((tail_r[i], tail_r[inext], v_nose_c)))

        self.bm.normal_update()
        _uv_triplanar(self.bm, self.uv_layer, tile_bezel, u_scale=2.5, v_scale=2.5, face_filter=bezel_faces)
        _uv_triplanar(self.bm, self.uv_layer, tile_shell, u_scale=2.2, v_scale=2.2, face_filter=shell_faces)

    def finalize_to_arrays(self):
        if self.open_driver_facing or self.rolle.startswith("spiegel_"):
            self.bm.normal_update()
            for f in self.bm.faces:
                if f.normal.z > 0.0:
                    f.normal_flip()
            self.bm.normal_update()
        else:
            bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
            sharp = [e for e in self.bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(56.0)]
            if sharp:
                bmesh.ops.split_edges(self.bm, edges=sharp)
        bmesh.ops.triangulate(self.bm, faces=self.bm.faces)

        me = bpy.data.meshes.new("tmp_" + self.name)
        self.bm.to_mesh(me)
        self.bm.free()
        me.update()

        uv_data = me.uv_layers.active.data if me.uv_layers.active else None
        verts_out = []
        idx_out = []
        v_map = {}

        for poly in me.polygons:
            if len(poly.loop_indices) != 3:
                continue
            tri_idx = []
            for li in poly.loop_indices:
                loop = me.loops[li]
                v = me.vertices[loop.vertex_index]
                co = v.co
                n = poly.normal if (self.open_driver_facing or self.rolle.startswith("spiegel_")) else v.normal
                uv = uv_data[li].uv if uv_data else (0.0, 0.0)
                key = (
                    round(co.x, 5), round(co.y, 5), round(co.z, 5),
                    round(n.x, 4), round(n.y, 4), round(n.z, 4),
                    round(uv[0], 4), round(uv[1], 4),
                )
                oi = v_map.get(key)
                if oi is None:
                    oi = len(verts_out)
                    v_map[key] = oi
                    verts_out.append((co.x, co.y, co.z, n.x, n.y, n.z, uv[0], uv[1]))
                tri_idx.append(oi)
            idx_out.extend(tri_idx)

        bpy.data.meshes.remove(me)
        return np.asarray(verts_out, dtype=np.float32), np.asarray(idx_out, dtype=np.uint16)


def _build_superellipse_mirror_disc(cx, cy, cz, rx, ry, yaw_deg, slot, p_exp=2.4, segs=24):
    """24-segment shaped mirror disc (25 verts, 72 indices) with aspect-correct mirror UVs."""
    yaw = math.radians(yaw_deg)
    N = _norm3((-math.sin(yaw), 0.0, -math.cos(yaw)))
    R_vec = _norm3(_cross3(N, (0.0, 1.0, 0.0)))
    u_axis = (-R_vec[0], -R_vec[1], -R_vec[2])
    v_tmp = _norm3(_cross3(u_axis, N))
    v_axis = (-v_tmp[0], -v_tmp[1], -v_tmp[2])

    fbo_asp = (320.0 / 112.0) if slot == "M" else (256.0 / 160.0)
    mir_asp = max(0.25, rx / max(1e-5, ry))
    if mir_asp >= fbo_asp:
        du = 0.49
        dv = 0.49 * (fbo_asp / mir_asp)
    else:
        dv = 0.49
        du = 0.49 * (mir_asp / fbo_asp)

    verts = [[cx, cy, cz, N[0], N[1], N[2], 0.5, 0.5]]
    for k in range(segs):
        ang = (2.0 * math.pi * k) / segs
        ca, sa = math.cos(ang), math.sin(ang)
        ex = math.copysign(abs(ca) ** (2.0 / p_exp), ca)
        ey = math.copysign(abs(sa) ** (2.0 / p_exp), sa)
        px = cx + u_axis[0] * (ex * rx) + v_axis[0] * (ey * ry)
        py = cy + u_axis[1] * (ex * rx) + v_axis[1] * (ey * ry)
        pz = cz + u_axis[2] * (ex * rx) + v_axis[2] * (ey * ry)
        verts.append([px, py, pz, N[0], N[1], N[2], 0.5 + ex * du, 0.5 + ey * dv])

    inds = []
    for k in range(segs):
        inds.extend([0, 1 + k, 1 + ((k + 1) % segs)])
    return np.asarray(verts, dtype=np.float32), np.asarray(inds, dtype=np.uint16)


# ==============================================================================
# Maserati MC12 GT1 Exact Teardrop Planform Curves (measured from auto.bin)
# ==============================================================================

def _mc12_cowl_xy(t):
    """Smooth parametric curve along the measured MC12 windshield base.
    t in [-1..+1]: -1 = right A-pillar base, 0 = front centerline, +1 = left A-pillar base.
    Returns (x, y_cowl, z_cowl) sitting cleanly sealed inside the exterior body shell.
    """
    # Measured auto.bin front windshield base:
    # (X=0.00, Z=0.981, Y=0.718), (0.413, 0.885, 0.707), (0.506, 0.804, 0.714),
    # (0.579, 0.696, 0.722), (0.652, 0.509, 0.750)
    a = abs(t)
    s = 1.0 if t >= 0 else -1.0
    # Smooth teardrop arc extending 4 cm forward of glass base at center for watertight seal
    x = s * (0.692 * math.sin(a * math.pi * 0.5))
    z = 0.495 + 0.525 * (math.cos(a * math.pi * 0.5) ** 0.82)
    y = 0.698 + 0.044 * (a ** 2.2)
    return x, y, z


def _mc12_dash_front_xy(t):
    """Driver-facing front lip of the sculpted MC12 GT1 carbon/Alcantara dashboard."""
    a = abs(t)
    s = 1.0 if t >= 0 else -1.0
    x = s * (0.688 * math.sin(a * math.pi * 0.5))
    # Gently swept cockpit wrap-around dash front at Z ≈ 0.725 at center/driver, curving back to 0.48 at doors
    z = 0.475 + 0.268 * (math.cos(a * math.pi * 0.5) ** 0.70)
    # Slightly raised cowl crown at Z_front, cleanly below sightline (Y ≈ 0.685..0.722)
    y = 0.686 + 0.038 * (a ** 2.0)
    return x, y, z


# ==============================================================================
# Build All Maserati MC12 GT1 AAA 6-DOF VR Cockpit Subsystems
# ==============================================================================

def build_mc12_cockpit():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _, hull_info = _measure_auto_hull()
    print("Measured auto.bin hull bounds:")
    for k, (mn, mx) in hull_info.items():
        print(f"  {k:14s}: X[{mn[0]:+.3f},{mx[0]:+.3f}] Y[{mn[1]:+.3f},{mx[1]:+.3f}] Z[{mn[2]:+.3f},{mx[2]:+.3f}]")

    dx = VR_EYE[0]      # +0.346 (LHD Maserati MC12 GT1)
    y_floor = 0.145     # cleanly above undercarriage Y=0.098
    z_rear = -0.520     # engine-bay carbon bulkhead behind seat
    z_fw_ctr = 1.045    # watertight forward cowl/firewall past windshield base Z=0.981

    pb_mono = PartBuilder("INT_MC12_Monocoque", rough=0.42)
    pb_dash = PartBuilder("INT_MC12_Dash", rough=0.86)
    pb_ctrim = PartBuilder("INT_MC12_CarbonTrim", rough=0.34)
    pb_hw = PartBuilder("INT_MC12_Hardware", rough=0.26)
    pb_cage = PartBuilder("INT_MC12_RollCage", rough=0.34)
    pb_seat = PartBuilder("INT_MC12_Seat", rough=0.78)
    pb_harn = PartBuilder("INT_MC12_Harness", rough=0.82)
    pb_emis = PartBuilder("INT_LiveDash", rolle="cockpit_emissive", rough=0.06, open_driver_facing=True)
    pb_shift = PartBuilder("INT_MC12_ShiftLED", rolle="cockpit_shift", rough=0.12, open_driver_facing=True)
    pb_mir_m_h = PartBuilder("INT_MirHousing_M", gruppe="fest", rolle="cockpit", rough=0.58)

    # --------------------------------------------------------------------------
    # 1. CARBON MONOCOQUE TUB: Floor, High Structural Sills, Curved Firewall,
    #    Center Spine Tunnel, Rear Bulkhead & Sculpted Carbon Door Cards
    # --------------------------------------------------------------------------
    # Textured anti-slip floor pan spanning full cabin from rear bulkhead to pedal box
    pb_mono.add_box((0.0, y_floor - 0.016, 0.24), (1.46, 0.034, 1.58), T_FLOOR, u_scale=3.2, v_scale=3.2)
    # Footwell forward floor extension (tapered safely inside front wheel wells |X|<=0.64)
    pb_mono.add_box((0.0, y_floor - 0.012, 0.90), (1.16, 0.034, 0.36), T_FLOOR, u_scale=3.0, v_scale=3.0)

    # Sloped watertight carbon firewall / toe-board following the exact curved MC12 cowl planform!
    n_fw = 20
    fw_profiles = []
    for k in range(n_fw + 1):
        t = -1.0 + 2.0 * (k / float(n_fw))
        cx, cy, cz = _mc12_cowl_xy(t)
        # Keep lower footwell tightly inside wheel arches (|X| <= 0.64 at Z~0.95, 0.74 at Z~0.50)
        fx_low = cx * 0.94
        fz_low = cz - 0.05
        # Closed quad cross-section of firewall bulkhead wall (3.5 cm thick)
        fw_profiles.append([
            (cx, cy + 0.022, cz + 0.030),
            (cx, cy + 0.022, cz - 0.012),
            (fx_low, y_floor - 0.015, fz_low - 0.012),
            (fx_low, y_floor - 0.015, fz_low + 0.030),
        ])
    pb_mono.add_lofted_shell(fw_profiles, T_CARBON, close_u=True, cap_ends=True, u_scale=6.5, v_scale=6.5)

    # Under-dash dark forward cowl sealing plate bridging footwell to lower dash (ZERO gap looking down!)
    pb_mono.add_box((0.0, 0.37, 0.96), (1.16, 0.48, 0.04), T_TRIM, rot_euler=(math.radians(-16.0), 0.0, 0.0), u_scale=2.4, v_scale=2.4)

    # Iconic Maserati MC12 structural wide carbon center spine tunnel (fine 6.5 carbon weave!)
    pb_mono.add_box((0.0, y_floor + 0.115, 0.14), (0.235, 0.225, 1.38), T_CARBON, bevel=0.024, segs=3, u_scale=6.5, v_scale=6.5)
    # Raised carbon tunnel top rail + brushed alu side trim strips
    pb_mono.add_box((0.0, y_floor + 0.232, 0.12), (0.185, 0.018, 1.18), T_CARBON, bevel=0.006, segs=2, u_scale=6.5, v_scale=6.5)
    for sg in (-1.0, 1.0):
        pb_hw.add_box((sg * 0.102, y_floor + 0.228, 0.12), (0.006, 0.010, 1.12), T_ALU, bevel=0.0015, segs=1)

    # Iconic MC12 high structural carbon chassis sills + sculpted multi-layer carbon door cards!
    # Door zone spans Z in [-0.52, +0.56], beltline Y = 0.745 at |X| = 0.690..0.715
    for sg in (-1.0, 1.0):
        # Wide structural lower carbon sill tub (seals floor to exterior lower rocker X~0.83)
        pb_mono.add_box((sg * 0.725, y_floor + 0.145, 0.02), (0.155, 0.29, 1.18), T_CARBON, bevel=0.020, segs=2, u_scale=6.5, v_scale=6.5)
        # Sloped upper sill shoulder pad transitioning inward toward door beltline
        pb_mono.add_box((sg * 0.748, 0.515, 0.02), (0.095, 0.44, 1.16), T_CARBON, rot_euler=(0.0, 0.0, sg * math.radians(10.0)), bevel=0.014, segs=2, u_scale=6.5, v_scale=6.5)
        # Sculpted upper door beltline sill & rubber window weatherstrip cap (seals flush up to side glass Y=0.751!)
        pb_mono.add_box((sg * 0.706, 0.742, 0.00), (0.088, 0.044, 1.14), T_TRIM, bevel=0.012, segs=2, u_scale=2.4, v_scale=2.4)
        # Outer door-card closeout wing behind beltline sealing completely to exterior body skin (ZERO sky/ground gaps!)
        pb_mono.add_box((sg * 0.775, 0.620, 0.02), (0.060, 0.28, 1.14), T_TRIM, bevel=0.006, segs=1)
        # Forward footwell / A-pillar corner cowl gusset sealing dash ends to sill & firewall!
        pb_mono.add_box((sg * 0.675, 0.445, 0.62), (0.135, 0.62, 0.34), T_CARBON, rot_euler=(0.0, sg * math.radians(-14.0), 0.0), bevel=0.012, segs=2, u_scale=6.5, v_scale=6.5)

        # Sculpted motorsport door card detail: carbon rib bolster, recessed pocket frame, leather elbow pad
        pb_mono.add_box((sg * 0.684, 0.545, 0.08), (0.036, 0.052, 0.66), T_CARBON, bevel=0.012, segs=2, u_scale=6.5, v_scale=6.5)
        pb_mono.add_box((sg * 0.668, 0.548, 0.06), (0.032, 0.038, 0.38), T_LEATHER, bevel=0.011, segs=2, u_scale=3.2, v_scale=3.2)
        pb_mono.add_box((sg * 0.690, 0.395, 0.14), (0.028, 0.022, 0.58), T_TRIM, bevel=0.005, segs=1)
        # Machined billet door-release latch bezel + lever + red FIA fabric door pull loop!
        pb_hw.add_box((sg * 0.676, 0.648, 0.26), (0.016, 0.048, 0.095), T_TRIM, bevel=0.004, segs=1)
        pb_hw.add_box((sg * 0.667, 0.648, 0.265), (0.010, 0.018, 0.068), T_ALU, bevel=0.002, segs=1)
        pb_harn.add_box((sg * 0.666, 0.505, 0.24), (0.012, 0.115, 0.030), T_HARNESS, bevel=0.002, segs=1, sub=UV_HARNESS_RED)
        pb_hw.add_tube((sg * 0.680, 0.555, 0.24), (sg * 0.658, 0.555, 0.24), 0.006, T_ALU, segs=24)
        # Exposed carbon door-card mounting bolts (6 per door)
        for bz in (-0.28, -0.06, 0.16, 0.38):
            pb_hw.add_tube((sg * 0.692, 0.710, bz), (sg * 0.664, 0.710, bz), 0.0042, T_ALU, segs=24)

    # Rear Carbon Engine Bulkhead (Z = -0.52) with sculpted stiffening ribs & rear window surround
    pb_mono.add_box((0.0, 0.58, z_rear), (1.46, 0.88, 0.048), T_CARBON, bevel=0.010, segs=2, u_scale=6.5, v_scale=6.5)
    # Recessed dark V12 engine-bay inspection window frame in upper center bulkhead
    pb_mono.add_box((0.0, 0.80, z_rear + 0.028), (0.58, 0.24, 0.020), T_TRIM, bevel=0.006, segs=2)
    pb_mono.add_box((0.0, 0.80, z_rear + 0.034), (0.52, 0.18, 0.010), T_FLOOR, bevel=0.002, segs=1)
    # Vertical structural carbon bulkhead ribs & aluminum rivets
    for rx in (-0.54, -0.34, 0.34, 0.54):
        pb_mono.add_box((rx, 0.56, z_rear + 0.030), (0.036, 0.76, 0.028), T_CARBON, bevel=0.006, segs=2, u_scale=6.5, v_scale=6.5)
    # Rear quarter interior side closeouts bridging bulkhead to B-pillars (seals behind side windows!)
    for sg in (-1.0, 1.0):
        pb_mono.add_box((sg * 0.62, 0.76, -0.45), (0.14, 0.52, 0.22), T_ALCANTARA, rot_euler=(0.0, 0.0, sg * math.radians(22.0)), bevel=0.010, segs=2)

    # --------------------------------------------------------------------------
    # 2. LOFTED CURVED TEARDROP ANTI-GLARE ALCANTARA DASHBOARD + HOLLOW VISOR
    #    + CURVED ROOF HEADLINER + A/B-PILLARS (ZERO BLACK TOP SLAB!)
    # --------------------------------------------------------------------------
    # Lofted continuous curved anti-glare upper dash pad hugging the exact windshield curve!
    # Carefully leaves a clean open recess for the hollow binnacle around driver X in [0.23, 0.46]!
    n_dash = 28
    dash_profiles = []
    for k in range(n_dash + 1):
        t = -1.0 + 2.0 * (k / float(n_dash))
        cx, cy, cz = _mc12_cowl_xy(t)
        fx, fy, fz = _mc12_dash_front_xy(t)
        # Sculpted rounded crown cross-section (6 points around perimeter: front lip -> top deck -> cowl edge -> underside)
        y_mid = 0.5 * (cy + fy) + 0.010
        z_mid = 0.5 * (cz + fz)
        dash_profiles.append([
            (fx, fy - 0.034, fz + 0.014),    # lower front edge
            (fx, fy - 0.006, fz - 0.004),    # rounded front nose
            (fx, fy + 0.012, fz + 0.018),    # upper front brow
            (0.5 * (fx + cx), y_mid, z_mid), # curved top deck
            (cx, cy + 0.006, cz + 0.024),    # rear cowl tucked under windshield base
            (cx, cy - 0.034, cz + 0.024),    # rear cowl bottom
        ])
    pb_dash.add_lofted_shell(dash_profiles, T_ALCANTARA, close_u=True, cap_ends=True, u_scale=2.6, v_scale=2.6)

    # Recessed carbon windshield defrost vent grilles along top cowl deck
    for vx in (-0.34, -0.14, 0.14, 0.34):
        pb_ctrim.add_box((vx, 0.706, 0.895), (0.145, 0.008, 0.036), T_TRIM, bevel=0.002, segs=1)
        for s_off in (-0.010, 0.0, 0.010):
            pb_ctrim.add_box((vx, 0.710, 0.895 + s_off), (0.132, 0.003, 0.004), T_ALU)

    # HOLLOW U-SHAPED SCULPTED ALCANTARA/CARBON BINNACLE VISOR around Bosch DDU10!
    # Driver sightline through wheel arch at Z=0.785 is Y in [0.660, 0.760], X in [0.240, 0.452].
    # Windshield glass at (X=0.346, Z=0.785) is Y = 0.795 -> visor outer top Y = 0.778 clears glass cleanly!
    bin_cx = dx          # 0.346
    bin_cy = 0.715       # cavity Y in [0.668, 0.762] -> 100% open window!
    bin_cz = 0.772       # z_front = 0.727 (brow overhang to 0.692), z_back = 0.817
    bin_in_w = 0.204
    bin_in_h = 0.094
    bin_depth = 0.090
    pb_dash.add_hollow_u_visor(
        (bin_cx, bin_cy, bin_cz), bin_in_w, bin_in_h, bin_depth,
        wall=0.014, tile=T_ALCANTARA, back_tile=T_TRIM, segs=32, brow_overhang=0.036,
    )
    # Sleek carbon inner bezel surround framing the Bosch DDU10 strictly OUTSIDE the active screen!
    ddu_cx, ddu_cy, ddu_cz = dx, 0.713, 0.786
    ddu_w, ddu_h = 0.172, 0.084
    ddu_tilt = math.radians(11.0)
    ddu_rot = (ddu_tilt, 0.0, 0.0)
    ddu_mat = Matrix.Translation(Vector((ddu_cx, ddu_cy, ddu_cz))) @ _rot_mat(ddu_rot)
    # Recessed DDU10 carbon housing backing + slim perimeter rim (strictly behind/outside screen quad!)
    pb_ctrim.add_box(ddu_mat @ Vector((0.0, 0.0, 0.011)), (ddu_w + 0.018, ddu_h + 0.016, 0.016), T_CARBON, rot_euler=ddu_rot, bevel=0.004, segs=2)
    for sy_b in (-(ddu_h * 0.5 + 0.0055), +(ddu_h * 0.5 + 0.0055)):
        pb_ctrim.add_box(ddu_mat @ Vector((0.0, sy_b, 0.001)), (ddu_w + 0.018, 0.009, 0.008), T_TRIM, rot_euler=ddu_rot, bevel=0.002, segs=1)
    for sx_b in (-(ddu_w * 0.5 + 0.0055), +(ddu_w * 0.5 + 0.0055)):
        pb_ctrim.add_box(ddu_mat @ Vector((sx_b, 0.0, 0.001)), (0.009, ddu_h + 0.018, 0.008), T_TRIM, rot_euler=ddu_rot, bevel=0.002, segs=1)
    # 4 corner anodized hex mounting screws on DDU10 housing
    for sx_s in (-1.0, 1.0):
        for sy_s in (-1.0, 1.0):
            p0 = ddu_mat @ Vector((sx_s * (ddu_w * 0.5 + 0.005), sy_s * (ddu_h * 0.5 + 0.004), 0.003))
            p1 = ddu_mat @ Vector((sx_s * (ddu_w * 0.5 + 0.005), sy_s * (ddu_h * 0.5 + 0.004), -0.0045))
            pb_hw.add_tube(p0, p1, 0.0028, T_ALU, segs=24)

    # 100% UNOBSTRUCTED Live Bosch DDU10 Display (`INT_LiveDash`, tile (1,2))!
    pb_emis.add_panel_quad(ddu_mat @ Vector((0.0, 0.0, -0.0018)), ddu_w, ddu_h, T_GT3_DASH, sub=UV_DDU10, rot_euler=ddu_rot)

    # Dedicated FIA Shift-LED Strip (`INT_MC12_ShiftLED`) tucked cleanly under upper visor brow!
    sh_c = (dx, 0.761, 0.758)
    pb_ctrim.add_box((sh_c[0], sh_c[1], sh_c[2] + 0.007), (0.128, 0.014, 0.012), T_TRIM, rot_euler=ddu_rot, bevel=0.0025, segs=1)
    pb_shift.add_panel_quad((sh_c[0], sh_c[1], sh_c[2] - 0.001), 0.118, 0.0095, T_GT3_DASH, sub=UV_SHIFT_ROW, rot_euler=ddu_rot)

    # Sculpted Interior Curved Alcantara Roof Headliner + Extended Windshield Header past Z=0.43!
    # Anchors the center rearview mirror puck solidly into the curved Alcantara header (ZERO floating puck!)
    n_rf = 16
    roof_profiles = []
    z_rf_vals = [-0.52, -0.34, -0.14, 0.06, 0.22, 0.315, 0.390, 0.448]
    y_rf_ctr = [1.028, 1.045, 1.052, 1.048, 1.032, 1.004, 0.980, 0.962]
    hw_rf_vals = [0.510, 0.505, 0.495, 0.495, 0.514, 0.535, 0.556, 0.576]
    for zr, yc, hwr in zip(z_rf_vals, y_rf_ctr, hw_rf_vals):
        ring = []
        # Domed underside + outer backing cap so headliner is a closed 1.8 cm thick sculpted shell
        for j in range(n_rf + 1):
            u = -1.0 + 2.0 * (j / float(n_rf))
            x = u * hwr
            y = yc - 0.036 * (u * u)
            ring.append((x, y, zr))
        for j in range(n_rf, -1, -1):
            u = -1.0 + 2.0 * (j / float(n_rf))
            x = u * (hwr + 0.012)
            y = yc - 0.036 * (u * u) + 0.022
            ring.append((x, y, zr))
        roof_profiles.append(ring)
    pb_dash.add_lofted_shell(roof_profiles, T_ALCANTARA, close_u=True, cap_ends=True, u_scale=2.2, v_scale=2.2)

    # Sculpted Curved Interior A-Pillars, Roof Cant Rails & B-Pillars hugging exact window contours!
    for sg in (-1.0, 1.0):
        # Exact measured A-pillar curve from roof corner -> mid A-pillar -> door beltline -> forward dash corner
        a_pts = [
            (sg * 0.505, 0.960, 0.265),
            (sg * 0.545, 0.915, 0.325),
            (sg * 0.588, 0.858, 0.392),
            (sg * 0.630, 0.798, 0.455),
            (sg * 0.658, 0.742, 0.512),
            (sg * 0.678, 0.698, 0.545),
        ]
        pb_dash.add_curved_tube(a_pts, 0.023, T_ALCANTARA, segs=24)
        # Roof cant rail trim along top edge of side window
        cant_pts = [
            (sg * 0.505, 0.960, 0.265),
            (sg * 0.492, 0.992, 0.100),
            (sg * 0.492, 1.000, -0.100),
            (sg * 0.498, 0.996, -0.320),
            (sg * 0.515, 0.978, -0.490),
        ]
        pb_dash.add_curved_tube(cant_pts, 0.022, T_ALCANTARA, segs=24)
        # Sculpted B-pillar cladding dropping from rear cant rail to beltline sill
        b_pts = [
            (sg * 0.515, 0.978, -0.420),
            (sg * 0.575, 0.900, -0.415),
            (sg * 0.640, 0.815, -0.405),
            (sg * 0.695, 0.740, -0.395),
        ]
        pb_dash.add_curved_tube(b_pts, 0.026, T_ALCANTARA, segs=24)

    # --------------------------------------------------------------------------
    # 3. LOWER CARBON DASHBOARD FASCIA, ANGLED SWITCH CONSOLE, RECESSED VENTS,
    #    STEERING COLUMN SHROUD & PASSENGER CARBON TELEMETRY/ECU MODULE
    # --------------------------------------------------------------------------
    # Sculpted curved lower carbon fascia panel following the dash front lip
    n_lo = 20
    lo_profiles = []
    for k in range(n_lo + 1):
        t = -1.0 + 2.0 * (k / float(n_lo))
        fx, fy, fz = _mc12_dash_front_xy(t)
        # Lower fascia drops from fy-0.028 down to knee bolster at Y=0.495
        lo_profiles.append([
            (fx, fy - 0.024, fz + 0.012),
            (fx, 0.515, fz + 0.072),
            (fx, 0.495, fz + 0.145),
            (fx, fy - 0.024, fz + 0.165),
        ])
    pb_ctrim.add_lofted_shell(lo_profiles, T_CARBON, close_u=True, cap_ends=True, u_scale=6.5, v_scale=6.5)

    # Padded lower driver/passenger knee bolster under-dash beam
    pb_dash.add_box((0.0, 0.498, 0.785), (1.18, 0.068, 0.115), T_TRIM, rot_euler=(math.radians(-16.0), 0.0, 0.0), bevel=0.018, segs=2)

    # REAL RECESSED MASERATI MC12 AIR VENT PODS (replaces the old floating chrome rings!)
    # Placed flush IN the sculpted carbon fascia on driver-left and passenger-right (ZERO floating!)
    for vx, vy, vz, vyaw in (
        (0.565, 0.625, 0.612, 22.0),
        (-0.565, 0.625, 0.612, -22.0),
        (-0.320, 0.612, 0.722, -8.0),
    ):
        vrot = (math.radians(8.0), math.radians(vyaw), 0.0)
        vmat = Matrix.Translation(Vector((vx, vy, vz))) @ _rot_mat(vrot)
        # Sculpted chamfered billet-dark bezel ring + recessed dark duct core + 3 horizontal louvers
        pb_ctrim.add_ring_bezel((vx, vy, vz), 0.032, 0.024, 0.016, T_TRIM, rot_euler=vrot, segs=28)
        pb_hw.add_ring_bezel((vx, vy, vz - 0.002), 0.0265, 0.0235, 0.008, T_ALU, rot_euler=vrot, segs=28)
        pb_ctrim.add_tube(vmat @ Vector((0.0, 0.0, 0.004)), vmat @ Vector((0.0, 0.0, 0.024)), 0.0235, T_TRIM, segs=24)
        for lv in (-0.010, 0.0, 0.010):
            pb_ctrim.add_box(vmat @ Vector((0.0, lv, 0.003)), (0.042, 0.0025, 0.010), T_TRIM, rot_euler=vrot)

    # DRIVER-ANGLED MASERATI MC12 GT1 CARBON CENTER SWITCH CONSOLE!
    # Positioned cleanly on the center spine (X = -0.025, Y = 0.560, Z = 0.675), angled +14 deg toward LHD driver!
    con_x, con_y, con_z = -0.025, 0.560, 0.665
    con_rot = (math.radians(24.0), math.radians(-14.0), 0.0)
    con_w, con_h = 0.190, 0.178
    c_mat = Matrix.Translation(Vector((con_x, con_y, con_z))) @ _rot_mat(con_rot)

    # Sculpted carbon console pod housing strictly BEHIND z_local = +0.004
    pb_ctrim.add_box(
        c_mat @ Vector((0.0, 0.0, 0.056)),
        (con_w + 0.034, con_h + 0.030, 0.104),
        T_CARBON, rot_euler=con_rot, bevel=0.014, segs=3, u_scale=3.0, v_scale=3.0,
    )
    # Brushed alu chamfered perimeter bezel rails flanking console faceplate
    for sy_r in (-(con_h * 0.5 + 0.006), +(con_h * 0.5 + 0.006)):
        pb_hw.add_box(c_mat @ Vector((0.0, sy_r, 0.001)), (con_w + 0.014, 0.006, 0.008), T_ALU, rot_euler=con_rot, bevel=0.0015, segs=1)
    for sx_r in (-(con_w * 0.5 + 0.006), +(con_w * 0.5 + 0.006)):
        pb_hw.add_box(c_mat @ Vector((sx_r, 0.0, 0.001)), (0.006, con_h + 0.014, 0.008), T_ALU, rot_euler=con_rot, bevel=0.0015, segs=1)
    # Lower carbon waterfall skirt linking angled console seamlessly into center spine tunnel!
    pb_ctrim.add_box((-0.020, 0.425, 0.640), (0.218, 0.155, 0.145), T_CARBON, rot_euler=(math.radians(18.0), math.radians(-8.0), 0.0), bevel=0.014, segs=2, u_scale=2.8, v_scale=2.8)

    # Live Motorsport Trip & Switch Faceplate (tile (3,2)) proud at z_local = -0.0015!
    pb_emis.add_panel_quad(c_mat @ Vector((0.0, 0.0, -0.0015)), con_w, con_h, T_SWITCHES, sub=UV_SWITCH_FULL, rot_euler=con_rot)

    # Physical 3D Switchgear aligned cleanly to faceplate sockets:
    # 4 metal toggle switches (IGN has red FIA safety flip-guard!)
    for i in range(4):
        sx_loc = con_w * (0.30 - i * 0.20)
        sy_loc = -con_h * 0.03
        pb_hw.add_toggle_switch(c_mat @ Vector((sx_loc, sy_loc, -0.002)), rot_euler=con_rot, flipped_up=(i in (0, 2, 3)), guarded=(i == 0))
    # 2 knurled rotary encoder dials (BIAS & MAP) flanking red START button
    pb_hw.add_rotary_knob(c_mat @ Vector((+con_w * 0.34, -con_h * 0.30, -0.002)), rot_euler=con_rot, radius=0.0095, depth=0.012, tile=T_TRIM, cap_tile=T_ALU)
    pb_hw.add_rotary_knob(c_mat @ Vector((-con_w * 0.34, -con_h * 0.30, -0.002)), rot_euler=con_rot, radius=0.0095, depth=0.012, tile=T_TRIM, cap_tile=T_WHEEL_SUEDE, cap_sub=UV_YELLOW_ACCENT)
    # Machined alu rectangular perimeter guard around START button (keeps text 100% readable!)
    for dy_s in (-0.015, 0.015):
        pb_hw.add_box(c_mat @ Vector((0.0, -con_h * 0.33 + dy_s, -0.004)), (0.050, 0.003, 0.006), T_ALU, rot_euler=con_rot)
    for dx_s in (-0.025, 0.025):
        pb_hw.add_box(c_mat @ Vector((dx_s, -con_h * 0.33, -0.004)), (0.003, 0.030, 0.006), T_ALU, rot_euler=con_rot)

    # Secondary upper-tunnel rotary TC/ABS/Brake-Bias control pod (aft of shifter on tunnel top!)
    pb_ctrim.add_box((0.0, y_floor + 0.252, 0.28), (0.145, 0.034, 0.165), T_CARBON, bevel=0.008, segs=2, u_scale=3.2, v_scale=3.2)
    # Machined billet brake-bias adjuster handwheel (angled vertically on left side of tunnel!)
    pb_hw.add_tube((0.045, y_floor + 0.265, 0.24), (0.045, y_floor + 0.295, 0.24), 0.008, T_ALU, segs=24)
    pb_hw.add_tube((0.045, y_floor + 0.292, 0.24), (0.045, y_floor + 0.308, 0.24), 0.024, T_TRIM, segs=24, r1=0.022)
    pb_hw.add_tube((0.045, y_floor + 0.306, 0.24), (0.045, y_floor + 0.312, 0.24), 0.014, T_ALU, segs=24)
    # Master battery kill-switch red T-handle + 2 secondary rotary dials on tunnel top
    pb_hw.add_tube((-0.035, y_floor + 0.266, 0.24), (-0.035, y_floor + 0.294, 0.24), 0.009, T_ALU, segs=24)
    pb_hw.add_box((-0.035, y_floor + 0.298, 0.24), (0.010, 0.012, 0.044), T_HARNESS, bevel=0.002, segs=1, sub=UV_HARNESS_RED)
    for rz in (0.315, 0.345):
        pb_hw.add_tube((-0.032, y_floor + 0.266, rz), (-0.032, y_floor + 0.282, rz), 0.0085, T_TRIM, segs=24)
        pb_hw.add_tube((+0.032, y_floor + 0.266, rz), (+0.032, y_floor + 0.282, rz), 0.0085, T_ALU, segs=24)

    # Passenger-side Maserati GT1 Telemetry / Magneti Marelli ECU Box + Carbon Support Strut + Wiring Harness!
    pb_ctrim.add_box((-0.34, 0.565, 0.675), (0.215, 0.072, 0.125), T_CARBON, rot_euler=(math.radians(10.0), 0.0, 0.0), bevel=0.008, segs=2)
    # Finned aluminum ECU heatsink & circular Deutsch motorsport Mil-Spec connectors
    pb_hw.add_box((-0.34, 0.565, 0.610), (0.185, 0.052, 0.014), T_ALU, rot_euler=(math.radians(10.0), 0.0, 0.0), bevel=0.002, segs=1)
    for cx_m in (-0.40, -0.35, -0.30):
        pb_hw.add_tube((cx_m, 0.558, 0.615), (cx_m, 0.554, 0.592), 0.010, T_TRIM, segs=24, r1=0.008)
        pb_hw.add_tube((cx_m, 0.555, 0.608), (cx_m, 0.554, 0.600), 0.0115, T_ALU, segs=24)
    # Braided black wiring loom sweeping cleanly from ECU box into passenger footwell sill
    pb_ctrim.add_curved_tube([
        (-0.40, 0.554, 0.595),
        (-0.49, 0.520, 0.580),
        (-0.58, 0.440, 0.565),
        (-0.62, 0.300, 0.540),
    ], 0.011, T_TRIM, segs=24)

    # --------------------------------------------------------------------------
    # 4. STEERING COLUMN SHROUD, DUAL STALKS, SEQUENTIAL SHIFTER, 3D DRILLED
    #    BILLET PEDALS & PASSENGER FIA FIRE EXTINGUISHER
    # --------------------------------------------------------------------------
    # Steering column shroud aligned along exact +16 deg axis connecting INT_Wheel_V31_* cleanly to dash!
    col_dir = Vector((0.0, -math.sin(math.radians(SW_TILT_DEG)), math.cos(math.radians(SW_TILT_DEG))))
    p_piv = Vector(SW_PIVOT)
    # Machined anodized quick-release hub collar right behind wheel shaft
    p_qr0 = p_piv + col_dir * 0.068
    p_qr1 = p_piv + col_dir * 0.112
    pb_hw.add_tube(p_qr0, p_qr1, 0.032, T_ALU, segs=28, r1=0.035)
    pb_hw.add_tube(p_piv + col_dir * 0.085, p_piv + col_dir * 0.098, 0.037, T_HARNESS, segs=28, sub=UV_HARNESS_RED)
    # Sculpted carbon upper/lower steering column shroud extending cleanly into dash bulkhead!
    p_sh0 = p_piv + col_dir * 0.105
    p_sh1 = p_piv + col_dir * 0.305
    pb_ctrim.add_tube(p_sh0, p_sh1, 0.044, T_CARBON, segs=28, r1=0.056)
    pb_ctrim.add_box(p_piv + col_dir * 0.175 + Vector((0.0, -0.020, 0.0)), (0.094, 0.068, 0.165), T_CARBON, rot_euler=(math.radians(SW_TILT_DEG), 0.0, 0.0), bevel=0.014, segs=2)

    # Dual sculpted motorsport column stalks (left turn/headlight flash, right wiper/pit)
    p_st_base = p_piv + col_dir * 0.125
    for sg in (-1.0, 1.0):
        p_s0 = p_st_base + Vector((sg * 0.036, 0.008, 0.0))
        p_s1 = p_st_base + Vector((sg * 0.108, 0.022, -0.008))
        pb_ctrim.add_tube(p_s0, p_s1, 0.0056, T_TRIM, segs=24, r1=0.0076)
        pb_ctrim.add_sphere(p_s1, 0.0080, T_TRIM, segs=24, rings=10)
        pb_hw.add_tube(p_st_base + Vector((sg * 0.082, 0.017, -0.005)), p_st_base + Vector((sg * 0.090, 0.019, -0.006)), 0.0072, T_ALU, segs=24)

    # Maserati MC12 GT1 Sequential Shifter Assembly on Center Tunnel (cleanly clear of switch panel!)
    sh_x, sh_z = 0.052, 0.455
    y_tun = y_floor + 0.242
    sh_top_y = 0.568  # ergonomic hand height, strictly BELOW bottom of switch panel & wheel centerline!
    # Billet machined shifter turret base plate + 4 corner bolts
    pb_hw.add_box((sh_x, y_tun + 0.016, sh_z), (0.084, 0.028, 0.105), T_ALU, bevel=0.005, segs=2)
    for bx in (-0.032, 0.032):
        for bz in (-0.042, 0.042):
            pb_hw.add_tube((sh_x + bx, y_tun + 0.028, sh_z + bz), (sh_x + bx, y_tun + 0.036, sh_z + bz), 0.0038, T_TRIM, segs=24)
    # Multi-fold pleated rubber gaiter boot + billet collar ring
    pb_ctrim.add_pleated_boot((sh_x, y_tun + 0.028, sh_z), (sh_x, y_tun + 0.095, sh_z), 0.032, 0.015, T_TRIM, folds=5, segs=24)
    pb_hw.add_tube((sh_x, y_tun + 0.092, sh_z), (sh_x, y_tun + 0.104, sh_z), 0.0165, T_ALU, segs=24)
    # Turned billet aluminum shaft with slight driver-ergonomic rake + sculpted carbon/alu sequential grip knob
    pb_hw.add_tube((sh_x, y_tun + 0.100, sh_z), (sh_x + 0.006, sh_top_y - 0.068, sh_z - 0.014), 0.0085, T_ALU, segs=24)
    pb_ctrim.add_tube((sh_x + 0.006, sh_top_y - 0.072, sh_z - 0.014), (sh_x + 0.008, sh_top_y - 0.006, sh_z - 0.020), 0.0155, T_CARBON, segs=24, r1=0.0175)
    pb_hw.add_sphere((sh_x + 0.008, sh_top_y - 0.004, sh_z - 0.020), 0.0175, T_ALU, segs=24, rings=12, scale=(1.0, 0.85, 1.0))

    # BILLET ALUMINUM FOOTWELL + 3D DRILLED GT1 PEDAL BOX + DEAD-PEDAL FOOTREST!
    # Anti-slip machined aluminum driver heel plate with recessed ribs
    pb_hw.add_box((dx + 0.01, y_floor + 0.006, 0.78), (0.34, 0.010, 0.34), T_ALU, bevel=0.002, segs=1, u_scale=3.5, v_scale=3.5)
    for rz_h in (0.68, 0.74, 0.80, 0.86):
        pb_hw.add_box((dx + 0.01, y_floor + 0.012, rz_h), (0.29, 0.004, 0.012), T_TRIM)
    # Left dead-pedal footrest angled along kickwall
    pb_hw.add_box((dx + 0.215, y_floor + 0.085, 0.84), (0.068, 0.185, 0.012), T_ALU, rot_euler=(math.radians(-32.0), math.radians(-10.0), 0.0), bevel=0.003, segs=1)

    # Floor-mounted GT1 pedal box frame + twin hydraulic master cylinders + 3 sculpted drilled pedals!
    pb_hw.add_box((dx + 0.01, y_floor + 0.024, 0.915), (0.28, 0.036, 0.095), T_TRIM, bevel=0.004, segs=1)
    for mx_c in (dx - 0.04, dx + 0.04):
        pb_hw.add_tube((mx_c, y_floor + 0.048, 0.90), (mx_c, y_floor + 0.048, 0.99), 0.014, T_ALU, segs=24)
    # Pedals: Clutch (+0.115), Brake (+0.010), Accelerator (-0.095)
    for px_off, pw, ph, tilt_p, z_off in (
        (+0.115, 0.056, 0.105, -20.0, 0.000),  # Clutch
        (+0.010, 0.068, 0.108, -22.0, -0.012), # Wide GT1 left-foot brake pedal
        (-0.092, 0.048, 0.145, -26.0, +0.022), # Tall billet organ-style throttle pedal
    ):
        px = dx + px_off
        pz = 0.880 + z_off
        py = y_floor + 0.115 + (0.018 if ph > 0.12 else 0.0)
        prot = (math.radians(tilt_p), 0.0, 0.0)
        pmat = Matrix.Translation(Vector((px, py, pz))) @ _rot_mat(prot)
        # Machined billet pedal face plate
        pb_hw.add_box((px, py, pz), (pw, ph, 0.009), T_ALU, rot_euler=prot, bevel=0.0025, segs=1)
        # Drilled lightening dimples (dark machined recesses on pedal face!)
        for dy_h in (-0.030, 0.0, 0.030):
            for dx_h in (-pw * 0.22, +pw * 0.22):
                p_a = pmat @ Vector((dx_h, dy_h, -0.0055))
                p_b = pmat @ Vector((dx_h, dy_h, 0.001))
                pb_hw.add_tube(p_a, p_b, 0.0052, T_TRIM, segs=24)
        # Curved billet pedal arm down to floor pivot clevis
        pb_hw.add_tube((px, y_floor + 0.030, 0.915), (px, py - 0.015, pz + 0.014), 0.0095, T_ALU, segs=24)
        pb_hw.add_tube((px - 0.014, y_floor + 0.030, 0.915), (px + 0.014, y_floor + 0.030, 0.915), 0.011, T_TRIM, segs=24)

    # FIA RED FIRE EXTINGUISHER SYSTEM IN PASSENGER FOOTWELL (visible when looking right +40 deg!)
    ext_p0 = (-0.23, y_floor + 0.088, 0.34)
    ext_p1 = (-0.51, y_floor + 0.088, 0.34)
    # Main red bottle cylinder with white FIRE EXT. label wrapped cleanly!
    pb_hw.add_tube(ext_p0, ext_p1, 0.062, T_EXTING, segs=28, sub=UV_EXTING_LABEL, wrap_label=True)
    # Rounded bottle shoulder & bottom dome
    pb_hw.add_sphere(ext_p0, 0.061, T_EXTING, segs=24, rings=12, scale=(0.55, 1.0, 1.0), sub=UV_RED_SOLID)
    pb_hw.add_sphere(ext_p1, 0.061, T_EXTING, segs=24, rings=12, scale=(0.45, 1.0, 1.0), sub=UV_RED_SOLID)
    # Machined billet valve head, pressure dial & quick-release mounting straps bolted to floor!
    pb_hw.add_tube((-0.20, y_floor + 0.088, 0.34), (-0.155, y_floor + 0.088, 0.34), 0.022, T_ALU, segs=24, r1=0.016)
    pb_hw.add_tube((-0.175, y_floor + 0.105, 0.34), (-0.175, y_floor + 0.132, 0.34), 0.015, T_ALU, segs=24)
    for sx_st in (-0.30, -0.44):
        pb_hw.add_tube((sx_st - 0.012, y_floor + 0.088, 0.34), (sx_st + 0.012, y_floor + 0.088, 0.34), 0.066, T_ALU, segs=28)
        pb_hw.add_box((sx_st, y_floor + 0.020, 0.34), (0.024, 0.036, 0.155), T_TRIM, bevel=0.003, segs=1)
    # Braided suppression line routing from extinguisher valve forward along tunnel
    pb_hw.add_curved_tube([
        (-0.158, y_floor + 0.088, 0.34),
        (-0.135, y_floor + 0.095, 0.42),
        (-0.135, y_floor + 0.145, 0.58),
        (-0.145, y_floor + 0.240, 0.72),
    ], 0.0065, T_ALU, segs=24)
    # Passenger-side carbon race ballast / battery tray & carbon footrest plate
    pb_ctrim.add_box((-0.37, y_floor + 0.028, 0.62), (0.28, 0.042, 0.22), T_CARBON, bevel=0.008, segs=2)
    pb_hw.add_box((-0.37, y_floor + 0.052, 0.62), (0.29, 0.008, 0.024), T_ALU, bevel=0.002, segs=1)

    # --------------------------------------------------------------------------
    # 5. FIA TUBULAR CHROMOLY ROLL CAGE (>=24-seg smooth tubes + FIA foam pads!)
    #    Moved outward to hug the white exterior A-pillar cleanly (opening left sightline & mirror!)
    # --------------------------------------------------------------------------
    rc_r = 0.0185
    for sg in (-1.0, 1.0):
        # Continuous FIA side-arch: rear floor -> main hoop top -> cant rail -> A-pillar hugged flush -> dash footplate
        arch_pts = [
            (sg * 0.630, y_floor + 0.030, -0.455),
            (sg * 0.618, 0.560, -0.450),
            (sg * 0.495, 0.952, -0.440),
            (sg * 0.482, 0.980, -0.140),
            (sg * 0.480, 0.974, 0.120),
            (sg * 0.492, 0.952, 0.262),
            (sg * 0.568, 0.855, 0.390),
            (sg * 0.635, 0.745, 0.506),
            (sg * 0.654, 0.620, 0.538),
            (sg * 0.652, y_floor + 0.035, 0.545),
        ]
        pb_cage.add_curved_tube(arch_pts, rc_r, T_CAGE, segs=24)
        # Black FIA high-density energy-absorbing roll-cage foam padding sleeve on cant rail ONLY (keeps A-pillar razor-slim & zero body z-fight!)
        pad_pts = arch_pts[2:6]
        pb_dash.add_curved_tube(pad_pts, rc_r + 0.0040, T_TRIM, segs=24, cap_ends=True)
        # Welded steel floor mounting plates + 4 hex bolts at front & rear cage feet
        pb_cage.add_box((sg * 0.658, y_floor + 0.018, 0.545), (0.075, 0.016, 0.085), T_CAGE, bevel=0.002, segs=1)
        pb_cage.add_box((sg * 0.630, y_floor + 0.018, -0.455), (0.075, 0.016, 0.085), T_CAGE, bevel=0.002, segs=1)
        # Twin FIA door-intrusion side-impact bars (low X-brace tucked strictly along carbon sills, below beltline!)
        pb_cage.add_tube((sg * 0.638, 0.245, -0.445), (sg * 0.652, 0.475, 0.520), 0.0160, T_CAGE, segs=24)
        pb_cage.add_tube((sg * 0.638, 0.495, -0.445), (sg * 0.652, 0.255, 0.520), 0.0160, T_CAGE, segs=24)
        # Welded center junction gusset collar on door X-bars
        pb_cage.add_sphere((sg * 0.645, 0.368, 0.038), 0.022, T_CAGE, segs=24, rings=10)

    # Main rear hoop top crossbar, harness bar & full FIA rear X-diagonal brace
    pb_cage.add_tube((-0.495, 0.952, -0.440), (+0.495, 0.952, -0.440), rc_r, T_CAGE, segs=24)
    pb_cage.add_tube((-0.605, 0.615, -0.445), (+0.605, 0.615, -0.445), 0.0175, T_CAGE, segs=24)
    pb_cage.add_tube((-0.480, 0.942, -0.440), (+0.615, 0.210, -0.452), 0.0165, T_CAGE, segs=24)
    pb_cage.add_tube((+0.480, 0.942, -0.440), (-0.615, 0.210, -0.452), 0.0165, T_CAGE, segs=24)
    pb_cage.add_sphere((0.0, 0.572, -0.446), 0.024, T_CAGE, segs=24, rings=10)
    # Tucked padded front roof header crossbar (Y = 0.985, Z = 0.265 -> cleanly inside extended roof headliner!)
    pb_dash.add_tube((-0.502, 0.985, 0.265), (+0.502, 0.985, 0.265), 0.020, T_TRIM, segs=24)

    # --------------------------------------------------------------------------
    # 6. SCULPTED FIA CARBON BUCKET SEAT + 6-POINT RED RACING HARNESS
    #    Positioned strictly behind VR_EYE=(0.346, 0.832, 0.105) -> ZERO clipping!
    # --------------------------------------------------------------------------
    sx = dx           # +0.346
    z_seat = -0.045   # cushion center; backrest reclined aft to Z ≈ -0.24..-0.36
    w_seat = 0.42
    h_back = 0.68
    recline = math.radians(-18.0)

    # Anodized FIA side mounting brackets & bolted floor rails
    for sg in (-1.0, 1.0):
        pb_hw.add_box((sx + sg * 0.195, y_floor + 0.034, z_seat + 0.04), (0.012, 0.058, 0.38), T_TRIM, bevel=0.002, segs=1)
        pb_hw.add_box((sx + sg * 0.195, y_floor + 0.008, z_seat + 0.04), (0.044, 0.010, 0.40), T_ALU, bevel=0.002, segs=1)
        for bz_s in (-0.11, 0.04, 0.18):
            pb_hw.add_tube((sx + sg * 0.205, y_floor + 0.045, z_seat + bz_s), (sx + sg * 0.182, y_floor + 0.045, z_seat + bz_s), 0.005, T_ALU, segs=24)

    # Contoured carbon monocoque seat pan + thigh bolsters + ribbed Alcantara/leather pads
    pb_seat.add_box((sx, y_floor + 0.088, z_seat + 0.065), (w_seat * 0.94, 0.045, 0.44), T_CARBON, bevel=0.016, segs=2)
    pb_seat.add_box((sx, y_floor + 0.124, z_seat + 0.075), (w_seat * 0.78, 0.048, 0.42), T_LEATHER, bevel=0.018, segs=2)
    # Forward leg-support bolster roll
    pb_seat.add_tube((sx - 0.155, y_floor + 0.130, z_seat + 0.275), (sx + 0.155, y_floor + 0.130, z_seat + 0.275), 0.036, T_ALCANTARA, segs=24)
    for sg in (-1.0, 1.0):
        pb_seat.add_box((sx + sg * 0.190, y_floor + 0.175, z_seat + 0.065), (0.082, 0.135, 0.46), T_ALCANTARA, rot_euler=(0.0, 0.0, sg * math.radians(-10.0)), bevel=0.024, segs=2)

    # Reclined sculpted carbon backrest shell + ribbed cushions + torso & HANS head-restraint wings
    z_bk = z_seat - 0.195
    y_bk = y_floor + 0.120 + h_back * 0.48
    pb_seat.add_box((sx, y_bk, z_bk - 0.036), (w_seat * 0.94, h_back, 0.048), T_CARBON, rot_euler=(recline, 0.0, 0.0), bevel=0.020, segs=2)
    pb_seat.add_box((sx, y_bk, z_bk + 0.004), (w_seat * 0.74, h_back * 0.90, 0.046), T_LEATHER, rot_euler=(recline, 0.0, 0.0), bevel=0.016, segs=2)
    # Horizontal lumbar & shoulder cushion ribs
    for ry_off in (-0.16, -0.05, 0.06, 0.18):
        pb_seat.add_box((sx, y_bk + ry_off, z_bk + 0.024 - ry_off * 0.32), (w_seat * 0.66, 0.072, 0.026), T_ALCANTARA, rot_euler=(recline, 0.0, 0.0), bevel=0.010, segs=2)
    for sg in (-1.0, 1.0):
        # Deep lateral rib/torso containment bolsters
        pb_seat.add_box((sx + sg * 0.185, y_bk - 0.04, z_bk + 0.095), (0.078, h_back * 0.56, 0.165), T_ALCANTARA, rot_euler=(recline, sg * 0.24, 0.0), bevel=0.022, segs=2)
        # HANS FIA head-containment halo wings (strictly Z <= -0.02 so ZERO camera clipping even at ±40 deg yaw!)
        pb_seat.add_box((sx + sg * 0.165, y_bk + h_back * 0.34, z_bk + 0.085), (0.055, h_back * 0.25, 0.165), T_CARBON, rot_euler=(recline, sg * 0.18, 0.0), bevel=0.016, segs=2)
        pb_seat.add_box((sx + sg * 0.148, y_bk + h_back * 0.34, z_bk + 0.085), (0.026, h_back * 0.22, 0.145), T_ALCANTARA, rot_euler=(recline, sg * 0.18, 0.0), bevel=0.008, segs=2)

    # Red 6-Point FIA Racing Harness (shoulder straps + rear cage loops + lap/sub straps + rotary camlock!)
    for sg in (-1.0, 1.0):
        hx = sx + sg * 0.092
        # Shoulder straps running down seat front & wrapping over top back to cage harness bar at Z=-0.445!
        pb_harn.add_box((hx, y_bk + 0.02, z_bk + 0.048), (0.064, h_back * 0.64, 0.012), T_HARNESS, rot_euler=(recline, 0.0, 0.0), bevel=0.002, segs=1, sub=UV_HARNESS_RED)
        # Rear shoulder belt anchor straps back to FIA harness bar
        pb_harn.add_box((hx, 0.645, -0.375), (0.058, 0.012, 0.165), T_HARNESS, rot_euler=(math.radians(-18.0), 0.0, 0.0), bevel=0.002, segs=1, sub=UV_HARNESS_RED)
        # Anodized metal strap length adjusters on shoulder straps
        pb_hw.add_box((hx, y_bk + 0.04, z_bk + 0.056), (0.072, 0.028, 0.009), T_ALU, rot_euler=(recline, 0.0, 0.0), bevel=0.002, segs=1)
        # Lap belts & anti-submarine crouch straps converging at rotary camlock buckle
        pb_harn.add_box((sx + sg * 0.105, y_floor + 0.158, z_seat + 0.075), (0.060, 0.012, 0.24), T_HARNESS, rot_euler=(0.0, sg * math.radians(-16.0), 0.0), bevel=0.002, segs=1, sub=UV_HARNESS_RED)
        pb_harn.add_box((sx + sg * 0.032, y_floor + 0.154, z_seat + 0.145), (0.042, 0.010, 0.12), T_HARNESS, bevel=0.002, segs=1, sub=UV_HARNESS_RED)
    # Central billet FIA rotary camlock buckle resting on seat cushion
    pb_hw.add_tube((sx, y_floor + 0.155, z_seat + 0.080), (sx, y_floor + 0.175, z_seat + 0.080), 0.030, T_TRIM, segs=24)
    pb_hw.add_tube((sx, y_floor + 0.174, z_seat + 0.080), (sx, y_floor + 0.180, z_seat + 0.080), 0.022, T_ALU, segs=24)
    pb_harn.add_box((sx, y_floor + 0.179, z_seat + 0.080), (0.032, 0.006, 0.012), T_HARNESS, bevel=0.001, segs=1, sub=UV_HARNESS_RED)

    # --------------------------------------------------------------------------
    # 7. 24-SEGMENT SHAPED MIRRORS (L, R, M) + BEVELED CENTER HOUSING & STALK
    # --------------------------------------------------------------------------
    # Side mirrors L/R seated cleanly inside native MC12 exterior painted mirror pods
    # (measured mirrorLeft: X[0.753,0.892] Y[0.768,0.844] Z[0.346,0.380], navg=(-0.22,0,-0.97))
    mir_l_E, mir_l_I = _build_superellipse_mirror_disc(0.822, 0.806, 0.344, 0.056, 0.031, 14.0, "L", p_exp=2.4, segs=24)
    mir_r_E, mir_r_I = _build_superellipse_mirror_disc(-0.822, 0.806, 0.344, 0.056, 0.031, -14.0, "R", p_exp=2.4, segs=24)

    # Center interior rearview mirror M: anchored solidly UP into the extended curved Alcantara roof header!
    mx_c, my_c, mz_c = 0.055, 0.922, 0.440
    m_yaw = -8.0
    m_w, m_h, m_d = 0.168, 0.044, 0.022
    pb_mir_m_h.add_sculpted_mirror_housing((mx_c, my_c, mz_c), m_w, m_h, m_d, m_yaw, T_TRIM, T_TRIM, segs=28)
    # Ball-joint swivel + sculpted stalk bonding cleanly up into extended Alcantara roof header!
    pb_mir_m_h.add_sphere((mx_c, my_c + 0.008, mz_c + 0.014), 0.009, T_TRIM, segs=24, rings=10)
    pb_mir_m_h.add_curved_tube([
        (mx_c, my_c + 0.010, mz_c + 0.014),
        (mx_c, my_c + 0.032, mz_c + 0.006),
        (mx_c, 0.974, 0.415),
    ], 0.0062, T_TRIM, segs=24)
    # Header mount flange seated solidly INTO extended curved Alcantara roof header (Z=0.415, Y=0.974)!
    pb_mir_m_h.add_box((mx_c, 0.974, 0.415), (0.040, 0.016, 0.042), T_TRIM, bevel=0.004, segs=1)

    # 24-segment shaped capsule mirror disc inset 3 mm inside beveled housing lip
    m_off_z = -m_d * 0.5 + 0.003
    ang_m = math.radians(m_yaw)
    mir_m_E, mir_m_I = _build_superellipse_mirror_disc(
        mx_c + m_off_z * math.sin(ang_m), my_c, mz_c + m_off_z * math.cos(ang_m),
        (m_w - 0.004) * 0.5, (m_h - 0.004) * 0.5, m_yaw, "M", p_exp=3.6, segs=24,
    )

    sp_meta = {
        "M": {"pos": [0.0, 1.050, -2.064], "yaw": 0.0},
        "L": {"pos": [0.852, 0.806, 0.324], "yaw": 14.0},
        "R": {"pos": [-0.852, 0.806, 0.324], "yaw": -14.0},
    }

    builders = [
        pb_mono, pb_dash, pb_ctrim, pb_hw, pb_cage,
        pb_seat, pb_harn, pb_emis, pb_shift, pb_mir_m_h,
    ]
    mirror_arrays = [
        ("INT_Spiegel_L", "spiegel_l", "fest", 0.04, mir_l_E, mir_l_I),
        ("INT_Spiegel_R", "spiegel_r", "fest", 0.04, mir_r_E, mir_r_I),
        ("INT_Spiegel_M", "spiegel_m", "fest", 0.04, mir_m_E, mir_m_I),
    ]
    return builders, mirror_arrays, sp_meta


# ==============================================================================
# Preserve v2.0.31 Wheel + Pack k16 + Update auto.json / auto_perf.json
# ==============================================================================

def _extract_v31_wheel_parts():
    """Reads preserved INT_Wheel_V31_* steering wheel meshes from existing cockpit.bin
    and aligns them idempotently onto SW_PIVOT!"""
    cp = os.path.join(CAR_DIR, "cockpit.json")
    cb = os.path.join(CAR_DIR, "cockpit.bin")
    cj, cE, cI = bin_kompakt.lesen(cp, cb)
    lr = dict(cj.get("lenkrad") or {"pivot": list(SW_PIVOT), "tilt_deg": SW_TILT_DEG, "faktor": SW_FAKTOR})
    old_piv = [float(x) for x in lr.get("pivot", SW_PIVOT)]
    delta = [float(SW_PIVOT[k]) - old_piv[k] for k in range(3)]
    lr["pivot"] = [round(float(x), 4) for x in SW_PIVOT]
    lr["tilt_deg"] = round(float(SW_TILT_DEG), 2)
    lr["faktor"] = float(SW_FAKTOR)
    wheel_parts = []
    for t in cj.get("teile", []):
        if t.get("gruppe") == "lenkrad" and str(t.get("name", "")).startswith("INT_Wheel_V31_"):
            e0 = int(t.get("ecke0", 0))
            i0 = int(t["index0"])
            ni = int(t["indizes"])
            loc_I = cI[i0:i0 + ni].copy()
            uniq, inv = np.unique(loc_I, return_inverse=True)
            sub_E = cE[e0 + uniq.astype(np.int64)].copy()
            if any(abs(d) > 1e-6 for d in delta):
                sub_E[:, 0] += delta[0]
                sub_E[:, 1] += delta[1]
                sub_E[:, 2] += delta[2]
            sub_I = inv.astype(np.uint16)
            wheel_parts.append((
                t["name"],
                t.get("rolle", "cockpit"),
                "lenkrad",
                float(t.get("rough", 0.5)),
                t.get("tex", "img/autos/vr_wheels_atlas.webp"),
                sub_E,
                sub_I,
            ))
    assert len(wheel_parts) >= 2, f"Expected INT_Wheel_V31_Matte & INT_Wheel_V31_Trim in {cp}, found {[w[0] for w in wheel_parts]}"
    return wheel_parts, lr


def _update_auto_metadata():
    """Updates cockpitAusblenden & vr_eye in auto.json (and cockpitAusblenden in auto_perf.json)
    while keeping the ENTIRE 'livree' block and all other keys untouched!
    """
    for jname in ("auto.json", "auto_perf.json"):
        jp = os.path.join(CAR_DIR, jname)
        if not os.path.isfile(jp):
            continue
        meta = json.load(open(jp, encoding="utf-8"))
        avail = {t["name"] for t in meta.get("teile", [])}
        aus = [nm for nm in COCKPIT_HIDE_PARTS if nm in avail]
        meta["cockpitAusblenden"] = aus
        if jname == "auto.json":
            meta["vr_eye"] = list(VR_EYE)
        with io.open(jp, "w", encoding="utf-8", newline="\n") as f:
            json.dump(meta, f, ensure_ascii=False, indent=1)
        print(f"Updated {jname}: cockpitAusblenden={aus}" + (f", vr_eye={VR_EYE}" if jname == "auto.json" else ""))


def main():
    print(f"Blender {bpy.app.version_string}: Building Maserati MC12 GT1 AAA 6-DOF VR Cockpit...")
    wheel_parts, lenkrad = _extract_v31_wheel_parts()
    builders, mirror_arrays, sp_meta = build_mc12_cockpit()

    all_E = []
    all_I = []
    teile = []
    e_off = 0
    i_off = 0
    cabin_tris = 0
    wheel_tris = 0

    def append_part(name, rolle, gruppe, rough, E_arr, I_arr, tex=None):
        nonlocal e_off, i_off
        assert len(E_arr) < 65536, f"{name}: vertex count {len(E_arr)} >= 65536"
        assert np.all(np.isfinite(E_arr)), f"{name}: NaN/Inf in vertices!"
        all_E.append(E_arr.astype(np.float32))
        all_I.append(I_arr.astype(np.uint16))
        entry = {
            "name": name,
            "rolle": rolle,
            "gruppe": gruppe,
            "ecke0": int(e_off),
            "ecken": int(len(E_arr)),
            "index0": int(i_off),
            "indizes": int(len(I_arr)),
            "rough": round(float(rough), 3),
        }
        if tex:
            entry["tex"] = tex
        teile.append(entry)
        e_off += len(E_arr)
        i_off += len(I_arr)
        return len(I_arr) // 3

    for pb in builders:
        if len(pb.bm.verts) == 0:
            pb.bm.free()
            continue
        E_arr, I_arr = pb.finalize_to_arrays()
        if len(I_arr) == 0:
            continue
        tr = append_part(pb.name, pb.rolle, pb.gruppe, pb.rough, E_arr, I_arr)
        cabin_tris += tr
        print(f"  + {pb.name:22s} [{pb.rolle:16s}] verts={len(E_arr):5d} tris={tr:5d}")

    for name, rolle, gruppe, rough, mE, mI in mirror_arrays:
        tr = append_part(name, rolle, gruppe, rough, mE, mI)
        cabin_tris += tr
        print(f"  + {name:22s} [{rolle:16s}] verts={len(mE):5d} tris={tr:5d}")

    for name, rolle, gruppe, rough, tex, wE, wI in wheel_parts:
        tr = append_part(name, rolle, gruppe, rough, wE, wI, tex=tex)
        wheel_tris += tr
        print(f"  * {name:22s} [preserved V31   ] verts={len(wE):5d} tris={tr:5d} tex={tex}")

    E_final = np.vstack(all_E).astype(np.float32)
    I_final = np.concatenate(all_I).astype(np.uint16)
    total_tris = cabin_tris + wheel_tris

    cj_out = {
        "version": 1,
        "style": "gt",
        "atlas": ATLAS_URL,
        "atlas_n": ATLAS_N_URL,
        "vr_eye": list(VR_EYE),
        "cockpitAusblenden": list(COCKPIT_HIDE_PARTS),
        "hide_old_interior": False,
        "lenkrad": lenkrad,
        "ecken": int(len(E_final)),
        "indizes": int(len(I_final)),
        "teile": teile,
        "spiegel": sp_meta,
    }

    meta_k16, bin_k16 = bin_kompakt.packen(cj_out, E_final, I_final)
    assert len(bin_k16) == meta_k16["indexAb"] + meta_k16["indizes"] * 2, "k16 size mismatch!"
    # Strict k16 round-trip verification
    _, E_chk, I_chk = bin_kompakt.lesen_aus(meta_k16, bin_k16)
    assert np.array_equal(I_chk, I_final), "k16 index round-trip mismatch!"
    max_pos_err = float(np.max(np.abs(E_chk[:, :3] - E_final[:, :3])))
    assert max_pos_err <= max(meta_k16["quant"]["pos"][3:]) * 0.51 + 1e-5, f"k16 pos error {max_pos_err}"

    cb_path = os.path.join(CAR_DIR, "cockpit.bin")
    cj_path = os.path.join(CAR_DIR, "cockpit.json")
    with open(cb_path, "wb") as f:
        f.write(bin_k16)
    with io.open(cj_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_k16, f, ensure_ascii=False, indent=1)

    print(
        f"\nDONE mc12gt1 AAA VR Cockpit: cabin_tris={cabin_tris:,} | wheel_tris={wheel_tris:,} | "
        f"total_tris={total_tris:,} | verts={len(E_final):,} | cockpit.bin={len(bin_k16)/1024:.1f} KB (k16, max_err={max_pos_err*1000:.3f}mm)"
    )


if __name__ == "__main__":
    main()
