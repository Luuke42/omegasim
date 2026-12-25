#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.0.32 — Wave D-Capri Film-Reference AAA 6-DOF VR Cockpit (Blender 5.3).

Constructs a 100% sealed, museum-grade 1981 Zakspeed Ford Capri Turbo Group 5
6-DOF VR cockpit (~18,000–24,000 cabin tris + preserved v2.0.31 Ford 3-spoke
steering wheel, k16 packed via bin_kompakt, shared img/autos/vr_cockpit_atlas.webp):

  - Preserves existing v2.0.31 steering wheel (INT_Wheel_V31_Matte, INT_Wheel_V31_Trim)
    with clean zero-wobble idempotent translation onto authentic low Group 5 column.
  - Builds 24-segment shaped superellipse live mirrors (INT_Spiegel_L/R/M) flush-seated
    inside the measured exterior Capri bullet wing mirrors (Object_41_MISC / 48_MISC)
    and a sculpted 28-segment beveled center mirror housing + header stalk anchored
    directly into the windshield header below the exterior sunstrip.
  - 100% sealed cabin shell: continuous curved flocked upper dashboard cowl deck,
    flanking seamless upper dash wings, curved opaque forward firewall & aluminum
    toe-board, diamond-tread floor pan, stripped-out Group 5 aluminum/flocked door
    cards with pull straps & FIA window net rails, multi-station curved Alcantara
    roof headliner sealing the windshield top seam (zero sky leaks at standard view
    or +/-0.25m 6-DOF VR head lean), and sheet-aluminum rear bulkhead.
  - Authentic 1981 Zakspeed Group 5 details:
      * Full welded tubular steel multi-point roll cage (>= 24 segs) tucked cleanly
        along A-pillars & high headliner roof rails with welded dimple-die gussets,
        FIA foam sleeves, rear X-brace, harness bar, and X door bars (zero view block!).
      * Hollow open-front angled flocked/brushed-aluminum instrument binnacle with
        5 real 32-seg chamfered aluminum gauge rings & live emissive dials
        (Center Tachometer + Gear pill, Live TURBO BOOST 0-2 BAR, Speedometer + Odo,
        Oil Pressure, Water Temp) + tell-tale shift light, 100% unobstructed from vr_eye.
      * Driver-cant toggle-switch center console cleanly proud of lower fascia with
        red safety flip-covers on Ignition & Fuel Pump + iconic Zakspeed knurled
        mechanical turbo boost knob ("Dampfrad") with twin braided pressure hoses.
      * Machined aluminum 5-speed gated race shifter with 5-fold rubber boot & delrin
        ball knob, drilled aluminum 3-pedal race box + dead pedal + heel plate,
        period Group 5 bucket seat with harness grommets & 6-pt red FIA harness, and
        stripped passenger-side red FIA fire extinguisher (upright FIRE EXT. label!)
        with billet clamps, pressure valve, braided discharge lines & Zakspeed ECU box.

Run via:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --python tools/vr_cockpit_waveD_capri.py
"""
import io
import json
import math
import os
import sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import bin_kompakt

import bpy
import bmesh
from mathutils import Matrix, Vector

AUTOS_DIR = os.path.join(REPO, "img", "autos")
CAR_ID = "capri_gr5"
CK_ATLAS = "img/autos/vr_cockpit_atlas.webp"
CK_ATLAS_N = "img/autos/vr_cockpit_atlas_n.webp"
WHEEL_ATLAS = "img/autos/vr_wheels_atlas.webp"

# 4x4 vr_cockpit_atlas.webp tile coordinates (col, row), V=0 top -> V=1 bottom
T_ALCANTARA = (0, 0)
T_CARBON = (1, 0)
T_LEATHER = (2, 0)
T_ALU = (3, 0)
T_CAGE = (0, 1)
T_HARNESS = (1, 1)
T_WHEEL_SUEDE = (2, 1)
T_FLOOR = (3, 1)
T_RALLY_GAUGE = (0, 2)
T_GT3_DASH = (1, 2)
T_F1_WHEEL = (2, 2)
T_SWITCHES = (3, 2)
T_TRIM = (0, 3)
T_CLASSIC_GAUGE = (1, 3)
T_WOOD = (2, 3)
T_EXTING = (3, 3)

# Sub-tile UV rects matching src/60e2-vr.js vfInstrDrawTile pixel layout!
UV_CL_TACH = (0.025, 0.025, 0.475, 0.475)      # Tile (1,3) Live Black-Face Tach + Gear pill
UV_CL_SPEEDO = (0.525, 0.025, 0.975, 0.475)    # Tile (1,3) Live Black-Face Speedo + KM/H odo
UV_CL_OIL = (0.030, 0.604, 0.322, 0.896)       # Tile (1,3) Live Oil Bar (0-8)
UV_CL_WATER = (0.354, 0.604, 0.646, 0.896)     # Tile (1,3) Live Water Temp (40-120C)
UV_CL_FUEL = (0.678, 0.604, 0.970, 0.896)      # Tile (1,3) Live Fuel
UV_RL_TURBO = (0.030, 0.604, 0.322, 0.896)     # Tile (0,2) Live TURBO BOOST (0-2 BAR)!
UV_SHIFT_ROW = (0.052, 0.056, 0.948, 0.156)    # Tile (1,2) Shift LEDs
UV_SWITCH_FULL = (0.022, 0.022, 0.978, 0.978)  # Tile (3,2) Live Trip + Toggle Legend Panel
UV_RED_FABRIC = (0.04, 0.04, 0.96, 0.30)       # Tile (1,1) Pure red FIA harness / safety cover
UV_EXTING_RED = (0.04, 0.04, 0.96, 0.24)       # Tile (3,3) Pure extinguisher red paint
UV_EXTING_LBL = (0.05, 0.33, 0.95, 0.67)       # Tile (3,3) FIRE EXT. label wrap

# Measured 1981 Zakspeed Ford Capri Gr. 5 Envelope (from auto.bin X-ray)
# Coordinates: +X = left (LHD driver), +Y = up, +Z = forward
SPEC = {
    "dx": 0.340,
    "vr_eye": [0.340, 0.858, -0.215],
    "cockpit_fov": 68,
    "cockpit_neig": 3.8,
    "sw_pivot": [0.340, 0.640, 0.220],
    "sw_tilt": 18.0,
    "sw_fak": 2.6,
    "cw": 0.708,            # inner door card X (strictly inside exterior door 0.757..0.893)
    "y_floor": 0.115,       # above chassis pan (0.030)
    "y_door_top": 0.648,    # flush with side window glass base (0.643..0.654)
    "z_rear": -0.780,       # rear bulkhead (behind B-pillar -0.575, sealing 100%)
    "z_b_pillar": -0.575,   # measured B-pillar between door glass (-0.558) & rear quarter (-0.592)
    "z_seat": -0.245,       # driver bucket seat base center (backrest safely aft of vr_eye!)
    "z_dash_front": 0.388,  # main dash brow Z
    "y_dash_top": 0.684,    # sleek Group 5 low dash cowl (sealing smoothly to WS base 0.701..0.716)
    "bin_cy": 0.674,        # hollow binnacle center Y (100% framed through upper wheel opening!)
    "z_dial": 0.456,        # recessed 3D gauge dial face Z
    # Measured exterior bullet wing mirrors (Object_41_MISC +X / Object_48_MISC -X) — snug recessed fit!
    "mir_lr": {
        "x": 0.834, "y": 0.790, "z": 0.178,
        "rx": 0.040, "ry": 0.040, "yaw": 12.0, "p_exp": 2.05,
    },
    # Center rearview mirror cleanly below exterior windshield sunstrip, stalk anchored into solid header!
    "mir_m": {
        "center": (-0.010, 0.922, 0.268),
        "rx": 0.082, "ry": 0.022, "yaw": -7.5, "p_exp": 3.4,
        "stalk_top": (-0.010, 0.976, 0.286),
        "cam_pos": [0.0, 1.18, -2.15],
    },
    # Hide ONLY the overlapping low-poly native interior tub/cage/crossbar in cockpit view;
    # exterior body, hood, fenders, doors, windshield, wiper, and mirrors stay 100% intact!
    "hide_auto_parts": ["Object_78_PAINT_FLAT1_CPIT"],
}


def ws_base_zy(x):
    """Exact measured bottom edge (z, y) of Capri front windshield Object_16_GLASS."""
    u = min(1.06, abs(float(x)) / 0.715)
    z = 0.624 - 0.138 * (u ** 2.8)
    y = 0.716 - 0.015 * (u * u)
    return z, y


def _tile_uv_bounds(tile, sub=(0.0, 0.0, 1.0, 1.0), pad=0.008):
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


def _norm3(v):
    ln = math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
    return (0.0, 0.0, -1.0) if ln < 1e-9 else (v[0] / ln, v[1] / ln, v[2] / ln)


def _cross3(a, b):
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def _uv_project(bm, uv_layer, tile, u_scale=2.2, v_scale=2.2, face_filter=None, sub=(0.0, 0.0, 1.0, 1.0)):
    u0, v0, du, dv = _tile_uv_bounds(tile, sub=sub, pad=0.010)
    faces = bm.faces if face_filter is None else face_filter
    for f in faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for lp in f.loops:
            co = lp.vert.co
            if ay >= ax and ay >= az:
                su, sv = co.x * u_scale, co.z * v_scale
            elif ax >= az:
                su, sv = co.z * u_scale, co.y * v_scale
            else:
                su, sv = co.x * u_scale, co.y * v_scale
            fu = abs(((su % 2.0) + 2.0) % 2.0 - 1.0)
            fv = abs(((sv % 2.0) + 2.0) % 2.0 - 1.0)
            lp[uv_layer].uv = (u0 + fu * du, v0 + fv * dv)


# ==============================================================================
# High-Craft Blender 5.3 BMesh Builder
# ==============================================================================
class AAApart:
    """Film-reference Blender 5.3 bmesh builder (>=24-seg cylinders, beveled solids, crisp normals)."""

    def __init__(self, name, gruppe="cockpit", rolle="cockpit", rough=0.65, metal=0.10, open_driver_facing=False):
        self.name = name
        self.gruppe = gruppe
        self.rolle = rolle
        self.rough = float(rough)
        self.metal = float(metal)
        self.open_driver_facing = open_driver_facing
        self.bm = bmesh.new()
        self.uv_layer = self.bm.loops.layers.uv.new("UVMap")

    def add_box(self, center, size, tile, rot_euler=(0.0, 0.0, 0.0), bevel=0.004, segs=2, u_scale=2.2, v_scale=2.2, sub=(0.0, 0.0, 1.0, 1.0)):
        mat = Matrix.Translation(Vector(center)) @ _rot_mat(rot_euler) @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
        faces_before = set(self.bm.faces)
        res = bmesh.ops.create_cube(self.bm, size=1.0, matrix=mat)
        vset = set(res["verts"])
        edges = [e for e in self.bm.edges if e.verts[0] in vset and e.verts[1] in vset]
        if bevel > 0.0 and edges:
            bres = bmesh.ops.bevel(
                self.bm, geom=edges, offset=bevel, offset_type="OFFSET",
                segments=max(1, int(segs)), profile=0.55, affect="EDGES", clamp_overlap=True,
            )
            for v in bres.get("verts", []):
                vset.add(v)
        new_faces = [f for f in self.bm.faces if f not in faces_before or all(v in vset for v in f.verts)]
        self.bm.normal_update()
        _uv_project(self.bm, self.uv_layer, tile, u_scale=u_scale, v_scale=v_scale, face_filter=new_faces, sub=sub)

    def add_box_mat(self, mat, size, tile, bevel=0.003, segs=2, u_scale=2.2, v_scale=2.2, sub=(0.0, 0.0, 1.0, 1.0)):
        full_m = mat @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
        faces_before = set(self.bm.faces)
        res = bmesh.ops.create_cube(self.bm, size=1.0, matrix=full_m)
        vset = set(res["verts"])
        edges = [e for e in self.bm.edges if e.verts[0] in vset and e.verts[1] in vset]
        if bevel > 0.0 and edges:
            bres = bmesh.ops.bevel(
                self.bm, geom=edges, offset=bevel, offset_type="OFFSET",
                segments=max(1, int(segs)), profile=0.55, affect="EDGES", clamp_overlap=True,
            )
            for v in bres.get("verts", []):
                vset.add(v)
        new_faces = [f for f in self.bm.faces if f not in faces_before or all(v in vset for v in f.verts)]
        self.bm.normal_update()
        _uv_project(self.bm, self.uv_layer, tile, u_scale=u_scale, v_scale=v_scale, face_filter=new_faces, sub=sub)

    def add_tube(self, p0, p1, radius, tile, segs=24, r1=None, cap_ends=True, sub=(0.0, 0.0, 1.0, 1.0)):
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
        u0, v0_uv, du, dv = _tile_uv_bounds(tile, sub=sub, pad=0.012)
        inv_mat = mat.inverted()
        for f in new_faces:
            for lp in f.loops:
                lp_co = inv_mat @ lp.vert.co
                ang = (math.atan2(lp_co.y, lp_co.x) + math.pi) / math.tau
                t_len = max(0.0, min(1.0, (lp_co.z / max(1e-4, length)) + 0.5))
                fu = abs(((ang * 2.0) % 2.0) - 1.0)
                lp[self.uv_layer].uv = (u0 + fu * du, v0_uv + t_len * dv)

    def add_label_sleeve_x(self, x_lo, x_hi, cy, cz, radius, tile, sub, segs=28):
        """Horizontal X-axis cylinder wrap with upright left-to-right text UVs centered toward driver (+Y/-Z)."""
        segs = max(24, int(segs))
        u0, v0_uv, du, dv = _tile_uv_bounds(tile, sub=sub, pad=0.004)
        # Center the upright text band around the upper-driver-facing 45 deg diagonal (+Y, -Z)!
        # a_center = +pi/4 -> text spans a in [-pi/4 .. +3pi/4] (v_loc 0 at top-front -> 1 at rear-bottom)
        ring_l, ring_r = [], []
        for j in range(segs):
            a = j * math.tau / segs
            py = cy + math.cos(a) * radius
            pz = cz - math.sin(a) * radius
            ring_l.append(self.bm.verts.new(Vector((x_hi, py, pz))))  # +X = screen-left (u=0)
            ring_r.append(self.bm.verts.new(Vector((x_lo, py, pz))))  # -X = screen-right (u=1)
        for j in range(segs):
            jn = (j + 1) % segs
            # Shift phase by +0.25*tau so v_loc=0.5 lands directly on a=+pi/4 (upper-driver face)!
            ta = (((j / float(segs)) + 0.125) % 1.0)
            tb = (((((j + 1) / float(segs)) + 0.125) % 1.0))
            # Mirror smoothly across the 180-deg seam so back half never stretches wildly
            va = 2.0 * ta if ta <= 0.5 else 2.0 * (1.0 - ta)
            vb = 2.0 * tb if tb <= 0.5 else 2.0 * (1.0 - tb)
            f = self.bm.faces.new((ring_l[j], ring_r[j], ring_r[jn], ring_l[jn]))
            f.loops[0][self.uv_layer].uv = (u0, v0_uv + va * dv)
            f.loops[1][self.uv_layer].uv = (u0 + du, v0_uv + va * dv)
            f.loops[2][self.uv_layer].uv = (u0 + du, v0_uv + vb * dv)
            f.loops[3][self.uv_layer].uv = (u0, v0_uv + vb * dv)

    def add_curved_tube(self, points, radius, tile, segs=24, cap_ends=True, radii=None, sub=(0.0, 0.0, 1.0, 1.0)):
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
            r_loc = radii[idx] if radii is not None else radius
            ring = []
            for j in range(segs):
                a = j * math.tau / segs
                ring.append(self.bm.verts.new(pt + (n * math.cos(a) + b * math.sin(a)) * r_loc))
            rings.append(ring)

        u0, v0_uv, du, dv = _tile_uv_bounds(tile, sub=sub, pad=0.012)
        for k in range(len(rings) - 1):
            ra, rb = rings[k], rings[k + 1]
            va = k / float(len(rings) - 1)
            vb = (k + 1) / float(len(rings) - 1)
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

    def add_sphere(self, center, radius, tile, segs=24, rings=10, scale=(1.0, 1.0, 1.0), sub=(0.0, 0.0, 1.0, 1.0)):
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center)) @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
        faces_before = set(self.bm.faces)
        bmesh.ops.create_uvsphere(self.bm, u_segments=segs, v_segments=rings, radius=radius, matrix=mat)
        new_faces = [f for f in self.bm.faces if f not in faces_before]
        self.bm.normal_update()
        _uv_project(self.bm, self.uv_layer, tile, u_scale=3.0, v_scale=3.0, face_filter=new_faces, sub=sub)

    def add_loft(self, rings_pts, tile, closed_ring=True, cap_ends=True, u_scale=2.2, v_scale=2.2, sub=(0.0, 0.0, 1.0, 1.0)):
        if len(rings_pts) < 2:
            return
        n_pts = len(rings_pts[0])
        v_rings = [[self.bm.verts.new(Vector(p)) for p in ring] for ring in rings_pts]
        new_faces = []
        seg_count = n_pts if closed_ring else (n_pts - 1)
        for k in range(len(v_rings) - 1):
            ra, rb = v_rings[k], v_rings[k + 1]
            for j in range(seg_count):
                jn = (j + 1) % n_pts
                try:
                    new_faces.append(self.bm.faces.new((ra[j], ra[jn], rb[jn], rb[j])))
                except ValueError:
                    pass
        if cap_ends and closed_ring and n_pts >= 3:
            for ring, rev in ((v_rings[0], True), (v_rings[-1], False)):
                try:
                    new_faces.append(self.bm.faces.new(list(reversed(ring)) if rev else ring))
                except ValueError:
                    pass
        self.bm.normal_update()
        _uv_project(self.bm, self.uv_layer, tile, u_scale=u_scale, v_scale=v_scale, face_filter=new_faces, sub=sub)

    def add_ring_bezel(self, center, outer_r, inner_r, depth, tile, rot_euler=(0.0, 0.0, 0.0), segs=32):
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
        u0, v0_uv, du, dv = _tile_uv_bounds(tile, pad=0.012)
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

    def add_disc(self, center, radius, tile, sub=(0.0, 0.0, 1.0, 1.0), rot_euler=(0.0, 0.0, 0.0), segs=32):
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center)) @ _rot_mat(rot_euler)
        u0, v0_uv, du, dv = _tile_uv_bounds(tile, sub=sub, pad=0.002)
        vc = self.bm.verts.new(mat @ Vector((0.0, 0.0, 0.0)))
        ring, uvs = [], []
        for i in range(segs):
            a = i * math.tau / segs
            lx = -math.cos(a) * radius
            ly = math.sin(a) * radius
            ring.append(self.bm.verts.new(mat @ Vector((lx, ly, 0.0))))
            lu = 0.5 - lx / (2.0 * radius)
            lv = 0.5 - ly / (2.0 * radius)
            uvs.append((u0 + lu * du, v0_uv + lv * dv))
        c_uv = (u0 + 0.5 * du, v0_uv + 0.5 * dv)
        for i in range(segs):
            inext = (i + 1) % segs
            try:
                f = self.bm.faces.new((vc, ring[i], ring[inext]))
                f.loops[0][self.uv_layer].uv = c_uv
                f.loops[1][self.uv_layer].uv = uvs[i]
                f.loops[2][self.uv_layer].uv = uvs[inext]
            except ValueError:
                pass

    def add_panel_quad(self, center, width, height, tile, sub=(0.0, 0.0, 1.0, 1.0), rot_euler=(0.0, 0.0, 0.0)):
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

    def add_hollow_binnacle(self, center, inner_w, inner_h, depth, wall, tile_shell, tile_back=T_ALU, segs=32, visor_overhang=0.044):
        """Genuine OPEN-FRONT sculpted Zakspeed Group 5 angled binnacle hood (100% open toward -Z)."""
        segs = max(24, int(segs))
        cx, cy, cz = center
        hw, hh = inner_w * 0.5, inner_h * 0.5
        z_front_bot = cz - depth * 0.5
        z_front_top = cz - depth * 0.5 - visor_overhang
        z_back = cz + depth * 0.5

        r_c = min(hw * 0.24, hh * 0.56)
        side_h = max(0.01, inner_h - r_c)
        inner_pts, outer_pts = [], []
        inner_pts.append((+hw, -hh))
        outer_pts.append((+hw + wall, -hh - wall * 0.35))
        n_q = max(8, segs // 3)
        for i in range(n_q + 1):
            a = i * (math.pi * 0.5) / n_q
            ix = (hw - r_c) + math.cos(a) * r_c
            iy = -hh + side_h + math.sin(a) * r_c
            ox = (hw - r_c) + math.cos(a) * (r_c + wall)
            oy = -hh + side_h + math.sin(a) * (r_c + wall)
            inner_pts.append((ix, iy))
            outer_pts.append((ox, oy))
        for i in range(1, n_q):
            t = i / float(n_q)
            x_top = (hw - r_c) * (1.0 - 2.0 * t)
            camber = 0.006 * math.sin(t * math.pi)
            inner_pts.append((x_top, hh + camber))
            outer_pts.append((x_top, hh + wall + camber * 1.25))
        for i in range(n_q + 1):
            a = math.pi * 0.5 + i * (math.pi * 0.5) / n_q
            ix = -(hw - r_c) + math.cos(a) * r_c
            iy = -hh + side_h + math.sin(a) * r_c
            ox = -(hw - r_c) + math.cos(a) * (r_c + wall)
            oy = -hh + side_h + math.sin(a) * (r_c + wall)
            inner_pts.append((ix, iy))
            outer_pts.append((ox, oy))
        inner_pts.append((-hw, -hh))
        outer_pts.append((-hw - wall, -hh - wall * 0.35))

        n = len(inner_pts)
        v_in_f, v_out_f, v_in_b, v_out_b = [], [], [], []
        for (ix, iy), (ox, oy) in zip(inner_pts, outer_pts):
            top_frac = max(0.0, min(1.0, (iy + hh) / max(1e-4, inner_h)))
            zf = z_front_bot + (z_front_top - z_front_bot) * (top_frac ** 1.25)
            v_in_f.append(self.bm.verts.new(Vector((cx + ix, cy + iy, zf))))
            v_out_f.append(self.bm.verts.new(Vector((cx + ox, cy + oy, zf + 0.005))))
            v_in_b.append(self.bm.verts.new(Vector((cx + ix, cy + iy, z_back))))
            v_out_b.append(self.bm.verts.new(Vector((cx + ox, cy + oy, z_back + 0.018))))

        faces_hood = []
        for i in range(n - 1):
            faces_hood.append(self.bm.faces.new((v_out_f[i], v_in_f[i], v_in_f[i + 1], v_out_f[i + 1])))
            faces_hood.append(self.bm.faces.new((v_in_f[i], v_in_b[i], v_in_b[i + 1], v_in_f[i + 1])))
            faces_hood.append(self.bm.faces.new((v_out_b[i], v_out_f[i], v_out_f[i + 1], v_out_b[i + 1])))
            faces_hood.append(self.bm.faces.new((v_in_b[i], v_out_b[i], v_out_b[i + 1], v_in_b[i + 1])))
        faces_hood.append(self.bm.faces.new((v_in_f[-1], v_in_b[-1], v_in_b[0], v_in_f[0])))
        faces_hood.append(self.bm.faces.new((v_out_f[0], v_out_b[0], v_out_b[-1], v_out_f[-1])))
        faces_hood.append(self.bm.faces.new((v_out_f[-1], v_in_f[-1], v_in_f[0], v_out_f[0])))

        self.bm.normal_update()
        _uv_project(self.bm, self.uv_layer, tile_shell, u_scale=2.4, v_scale=2.4, face_filter=faces_hood)

        # Solid recessed brushed-aluminum gauge carrier plate strictly BEHIND dials!
        self.add_box(
            (cx, cy, z_back + 0.009),
            (inner_w + wall * 1.4, inner_h + wall * 0.9, 0.016),
            tile_back, bevel=0.003, segs=1, u_scale=2.2, v_scale=2.2,
        )

    def add_sculpted_mirror_housing(self, center, rx, ry, depth, yaw_deg, tile_shell=T_TRIM, tile_bezel=T_TRIM, p_exp=3.4, segs=28):
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center)) @ Matrix.Rotation(math.radians(yaw_deg), 4, "Y")
        rim_t = 0.0068
        z_front = -depth * 0.5
        z_cav = z_front + 0.008
        z_rear = +depth * 0.5

        def _pt(a, ax, ay):
            ca, sa = math.cos(a), math.sin(a)
            return math.copysign(abs(ca) ** (2.0 / p_exp), ca) * ax, math.copysign(abs(sa) ** (2.0 / p_exp), sa) * ay

        in_f, out_f, in_c, mid_r, tail_r = [], [], [], [], []
        for i in range(segs):
            a = i * math.tau / segs
            ix, iy = _pt(a, rx, ry)
            ox, oy = _pt(a, rx + rim_t, ry + rim_t)
            mx, my = _pt(a, (rx + rim_t) * 0.95, (ry + rim_t) * 0.94)
            tx, ty = _pt(a, (rx + rim_t) * 0.72, (ry + rim_t) * 0.70)
            in_f.append(self.bm.verts.new(mat @ Vector((ix, iy, z_front))))
            out_f.append(self.bm.verts.new(mat @ Vector((ox, oy, z_front + 0.0022))))
            in_c.append(self.bm.verts.new(mat @ Vector((ix * 0.97, iy * 0.97, z_cav))))
            mid_r.append(self.bm.verts.new(mat @ Vector((mx, my, z_front + depth * 0.54))))
            tail_r.append(self.bm.verts.new(mat @ Vector((tx, ty, z_rear))))

        v_bc = self.bm.verts.new(mat @ Vector((0.0, 0.0, z_cav + 0.002)))
        v_nc = self.bm.verts.new(mat @ Vector((0.0, 0.0, z_rear + 0.007)))
        bezel_f, shell_f = [], []
        for i in range(segs):
            inext = (i + 1) % segs
            bezel_f.append(self.bm.faces.new((out_f[i], in_f[i], in_f[inext], out_f[inext])))
            bezel_f.append(self.bm.faces.new((in_f[i], in_c[i], in_c[inext], in_f[inext])))
            bezel_f.append(self.bm.faces.new((in_c[i], v_bc, in_c[inext])))
            shell_f.append(self.bm.faces.new((mid_r[i], out_f[i], out_f[inext], mid_r[inext])))
            shell_f.append(self.bm.faces.new((tail_r[i], mid_r[i], mid_r[inext], tail_r[inext])))
            shell_f.append(self.bm.faces.new((tail_r[i], tail_r[inext], v_nc)))
        self.bm.normal_update()
        _uv_project(self.bm, self.uv_layer, tile_bezel, u_scale=3.0, v_scale=3.0, face_filter=bezel_f)
        _uv_project(self.bm, self.uv_layer, tile_shell, u_scale=2.5, v_scale=2.5, face_filter=shell_f)

    def add_mirror_gasket_cup(self, center, rx, ry, yaw_deg, depth=0.015, rim_t=0.0052, p_exp=2.05, tile=T_TRIM, segs=24):
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center)) @ Matrix.Rotation(math.radians(yaw_deg), 4, "Y")
        pwr = 2.0 / p_exp

        def _cpt(a, ax, ay):
            ca, sa = math.cos(a), math.sin(a)
            return math.copysign(abs(ca) ** pwr, ca) * ax, math.copysign(abs(sa) ** pwr, sa) * ay

        r_in_f, r_out_f, r_out_b = [], [], []
        for i in range(segs):
            a = i * math.tau / segs
            ix, iy = _cpt(a, rx * 0.99, ry * 0.99)
            ox, oy = _cpt(a, rx + rim_t, ry + rim_t)
            r_in_f.append(self.bm.verts.new(mat @ Vector((ix, iy, 0.002))))
            r_out_f.append(self.bm.verts.new(mat @ Vector((ox, oy, -0.001))))
            r_out_b.append(self.bm.verts.new(mat @ Vector((ox * 0.94, oy * 0.94, depth))))
        vc_b = self.bm.verts.new(mat @ Vector((0.0, 0.0, depth + 0.002)))
        faces = []
        for i in range(segs):
            inext = (i + 1) % segs
            faces.append(self.bm.faces.new((r_out_f[i], r_in_f[i], r_in_f[inext], r_out_f[inext])))
            faces.append(self.bm.faces.new((r_out_b[i], r_out_f[i], r_out_f[inext], r_out_b[inext])))
            faces.append(self.bm.faces.new((r_out_b[i], r_out_b[inext], vc_b)))
        self.bm.normal_update()
        _uv_project(self.bm, self.uv_layer, tile, u_scale=2.5, v_scale=2.5, face_filter=faces)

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
                r += (0.0055 if (k % 2 == 1) else -0.0044) * (1.0 - 0.32 * t)
            rings.append([
                self.bm.verts.new(Vector((c.x + math.cos(j * math.tau / segs) * r, c.y, c.z + math.sin(j * math.tau / segs) * r)))
                for j in range(segs)
            ])
        u0, v0_uv, du, dv = _tile_uv_bounds(tile, pad=0.012)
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
        p_base = mat @ Vector((0.0, 0.0, 0.002))
        p_nut = mat @ Vector((0.0, 0.0, -0.005))
        self.add_tube(p_base, p_nut, 0.0056, T_ALU, segs=24, r1=0.0046)
        dy_tip = 0.0064 if flipped_up else -0.0064
        p_tip = mat @ Vector((0.0, dy_tip, -0.0185))
        self.add_tube(p_nut, p_tip, 0.0020, T_ALU, segs=24, r1=0.0029)
        if guarded:
            g_c = mat @ Vector((0.0, 0.0105, -0.0145))
            self.add_box(
                g_c, (0.0125, 0.021, 0.011), T_HARNESS,
                rot_euler=(rot_euler[0] + 0.58, rot_euler[1], rot_euler[2]),
                bevel=0.0018, segs=1, sub=UV_RED_FABRIC,
            )

    def add_rotary_knob(self, pos, rot_euler=(0.0, 0.0, 0.0), radius=0.011, depth=0.013, tile=T_TRIM, cap_tile=T_ALU, knurls=0, sub=(0.0, 0.0, 1.0, 1.0)):
        mat = Matrix.Translation(Vector(pos)) @ _rot_mat(rot_euler)
        p0 = mat @ Vector((0.0, 0.0, 0.002))
        p_col = mat @ Vector((0.0, 0.0, -0.003))
        p1 = mat @ Vector((0.0, 0.0, -depth))
        p_cap = mat @ Vector((0.0, 0.0, -depth - 0.0022))
        self.add_tube(p0, p_col, radius * 1.18, T_TRIM, segs=24, cap_ends=False)
        self.add_tube(p_col, p1, radius, tile, segs=24, r1=radius * 0.92, sub=sub)
        self.add_tube(p1, p_cap, radius * 0.72, cap_tile, segs=24)
        self.add_box_mat(
            mat @ Matrix.Translation(Vector((0.0, radius * 0.28, -depth - 0.0018))),
            (max(0.0024, radius * 0.14), radius * 0.72, 0.0028),
            cap_tile, bevel=0.0004, segs=1,
        )
        if knurls > 0:
            for k in range(knurls):
                a = k * math.tau / knurls
                kx = math.cos(a) * (radius * 0.96)
                ky = math.sin(a) * (radius * 0.96)
                ka_mat = mat @ Matrix.Translation(Vector((kx, ky, -depth * 0.55))) @ Matrix.Rotation(a, 4, "Z")
                self.add_box_mat(ka_mat, (0.0026, 0.0024, depth * 0.76), cap_tile, bevel=0.0, segs=1)

    def add_round_vent(self, pos, radius, rot_euler=(0.0, 0.0, 0.0), ring_tile=T_ALU, core_tile=T_TRIM):
        mat = Matrix.Translation(Vector(pos)) @ _rot_mat(rot_euler)
        self.add_ring_bezel(pos, radius, radius * 0.76, 0.015, ring_tile, rot_euler=rot_euler, segs=24)
        self.add_tube(mat @ Vector((0.0, 0.0, 0.002)), mat @ Vector((0.0, 0.0, 0.016)), radius * 0.78, core_tile, segs=24, cap_ends=False)
        for frac in (-0.42, -0.14, 0.14, 0.42):
            lc = mat @ Vector((0.0, frac * radius, 0.001))
            lw = 2.0 * math.sqrt(max(1e-5, (radius * 0.72) ** 2 - (frac * radius) ** 2))
            self.add_box(lc, (lw, 0.0024, 0.009), core_tile, rot_euler=rot_euler, bevel=0.0, segs=1)
        self.add_box(mat @ Vector((0.0, 0.0, -0.002)), (0.006, 0.008, 0.007), ring_tile, rot_euler=rot_euler, bevel=0.0, segs=1)

    def finalize_to_arrays(self):
        if len(self.bm.verts) == 0:
            self.bm.free()
            return np.zeros((0, 8), dtype=np.float32), np.zeros((0,), dtype=np.uint16)
        if self.open_driver_facing or self.rolle.startswith("spiegel_"):
            self.bm.normal_update()
            for f in self.bm.faces:
                if f.normal.z > 0.0:
                    f.normal_flip()
            self.bm.normal_update()
        else:
            bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
            sharp = [e for e in self.bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(52.0)]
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
        assert len(verts_out) <= 65535, f"{self.name}: {len(verts_out)} verts exceeds uint16 limit!"
        return np.asarray(verts_out, dtype=np.float32), np.asarray(idx_out, dtype=np.uint16)


def build_superellipse_mirror(cx, cy, cz, rx, ry, yaw_deg, slot, p_exp=2.4, segs=24, pitch_deg=0.0):
    """Crisp 24-segment shaped superellipse live mirror disc (25 verts, 72 indices) facing driver (-Z)."""
    yaw = math.radians(yaw_deg)
    pitch = math.radians(pitch_deg)
    nx = -math.sin(yaw) * math.cos(pitch)
    ny = math.sin(pitch)
    nz = -math.cos(yaw) * math.cos(pitch)
    N = _norm3((nx, ny, nz))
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
        ang = (math.tau * k) / segs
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
# 1981 Zakspeed Ford Capri Turbo Group 5 Cockpit Sub-Assemblies
# ==============================================================================
def build_sealed_cabin_shell(pb_cab, pb_metal, pb_har):
    """100% sealed floor pan, curved forward firewall, stripped Gr.5 doors, window net,
    multi-station curved Alcantara roof headliner, A-/B-pillars, and rear bulkhead."""
    cw = SPEC["cw"]
    yf = SPEC["y_floor"]
    y_dt = SPEC["y_door_top"]
    z_rear = SPEC["z_rear"]
    z_bp = SPEC["z_b_pillar"]
    z_seat = SPEC["z_seat"]
    dx = SPEC["dx"]

    # 1. FULL-LENGTH SEALED FLOOR PAN + STRUCTURAL CROSS-MEMBER RIBS + FOOTWELL MATS
    z_fl_fwd = 0.675
    fl_len = (z_fl_fwd - z_rear) + 0.08
    fl_zc = 0.5 * (z_rear - 0.02 + z_fl_fwd)
    pb_cab.add_box((0.0, yf - 0.016, fl_zc), (cw * 2.12, 0.036, fl_len), T_FLOOR, bevel=0.005, segs=1, u_scale=2.8, v_scale=2.8)
    for z_rib in (-0.54, -0.28, -0.02, 0.24):
        pb_cab.add_box((0.0, yf + 0.010, z_rib), (cw * 1.98, 0.022, 0.032), T_TRIM, bevel=0.003, segs=1)
    # Driver diamond-tread footwell floor mat & brushed aluminum heel plate
    pb_cab.add_box((dx, yf + 0.012, 0.30), (0.38, 0.012, 0.46), T_FLOOR, bevel=0.003, segs=1)
    pb_metal.add_box((dx, yf + 0.022, 0.39), (0.28, 0.008, 0.22), T_ALU, bevel=0.0025, segs=1)
    for rx in (-0.10, -0.035, 0.035, 0.10):
        pb_cab.add_box((dx + rx, yf + 0.028, 0.39), (0.011, 0.004, 0.18), T_TRIM, bevel=0.001, segs=1)

    # 2. CURVED 100% SEALED FORWARD FIREWALL BULKHEAD + SLOPED ALUMINUM TOE-BOARD
    fw_rings = []
    n_fw = 12
    for i in range(n_fw + 1):
        u = -1.0 + 2.0 * (i / float(n_fw))
        x = u * (cw + 0.042)
        z_ws, y_ws = ws_base_zy(x)
        z_fw_x = z_ws + 0.034
        y_hi = y_ws - 0.006
        y_lo = yf - 0.032
        ring = [
            (x, y_hi, z_fw_x - 0.038),
            (x, y_hi, z_fw_x + 0.018),
            (x, y_lo, z_fw_x + 0.018),
            (x, y_lo, z_fw_x - 0.038),
        ]
        fw_rings.append(ring)
    pb_cab.add_loft(fw_rings, T_TRIM, closed_ring=True, cap_ends=True, u_scale=2.2, v_scale=2.2)

    # Sloped sheet-aluminum Group 5 footwell toe-board + vertical riveted firewall heatshield
    pb_metal.add_box((0.0, yf + 0.105, 0.565), (cw * 1.94, 0.23, 0.028), T_ALU, rot_euler=(math.radians(-38.0), 0.0, 0.0), bevel=0.005, segs=1, u_scale=2.6, v_scale=2.6)
    pb_metal.add_box((0.0, yf + 0.300, 0.618), (cw * 1.78, 0.26, 0.016), T_ALU, bevel=0.004, segs=1, u_scale=2.4, v_scale=2.4)

    # 3. STRIPPED-OUT 1981 ZAKSPEED GROUP 5 DOOR CARDS, SILL ROCKERS, PULL STRAPS & FIA WINDOW NET
    door_h = y_dt - yf
    door_z0 = z_rear + 0.02
    door_z1 = 0.605
    door_len = door_z1 - door_z0
    door_zc = 0.5 * (door_z0 + door_z1)

    for sg in (-1.0, 1.0):
        # Main opaque inner door skin (tucked inside exterior door paint X=0.757..0.893)
        pb_cab.add_box((sg * (cw + 0.014), yf + door_h * 0.50, door_zc), (0.054, door_h + 0.026, door_len), T_TRIM, bevel=0.008, segs=1, u_scale=2.2, v_scale=2.2)
        # Upper beltline rubber weatherstrip cap sealing flush to side window glass (Y=0.648)
        pb_cab.add_box((sg * (cw + 0.004), y_dt - 0.006, door_zc), (0.072, 0.032, door_len + 0.015), T_ALCANTARA, bevel=0.008, segs=1)
        # Deep structural sheet-metal rocker sill box along cabin floor edge
        pb_cab.add_box((sg * (cw - 0.032), yf + 0.052, door_zc), (0.092, 0.104, door_len), T_TRIM, bevel=0.010, segs=1)
        pb_metal.add_box((sg * (cw - 0.036), yf + 0.106, z_seat + 0.26), (0.048, 0.007, 0.52), T_ALU, bevel=0.002, segs=1)
        # Tall forward footwell kick-panel & A-pillar corner cowl seal baffle (seals up to Y=0.708 -> ZERO corner sliver!)
        pb_cab.add_box((sg * (cw - 0.010), yf + (0.708 - yf) * 0.50, 0.498), (0.148, 0.708 - yf + 0.01, 0.29), T_TRIM, bevel=0.008, segs=1)
        # Door-corner mirror triangle sail panel
        pb_cab.add_box((sg * (cw + 0.006), y_dt + 0.038, 0.398), (0.054, 0.090, 0.145), T_TRIM, bevel=0.007, segs=1)

        # Stripped Group 5 flat brushed-aluminum inner door panel + stiffening inset panel
        pb_metal.add_box((sg * (cw - 0.014), yf + door_h * 0.52, -0.02), (0.014, door_h * 0.62, 0.86), T_ALU, bevel=0.004, segs=1, u_scale=2.2, v_scale=2.2)
        pb_cab.add_box((sg * (cw - 0.021), yf + door_h * 0.50, -0.02), (0.009, door_h * 0.44, 0.72), T_FLOOR, bevel=0.003, segs=1)
        # Machined billet door opener latch recess + red FIA woven nylon pull strap
        pb_cab.add_box((sg * (cw - 0.022), y_dt - 0.095, 0.14), (0.016, 0.048, 0.092), T_TRIM, bevel=0.004, segs=1)
        pb_metal.add_box((sg * (cw - 0.029), y_dt - 0.095, 0.135), (0.012, 0.016, 0.068), T_ALU, bevel=0.003, segs=1)
        pb_har.add_box((sg * (cw - 0.032), y_dt - 0.205, 0.08), (0.012, 0.125, 0.030), T_HARNESS, bevel=0.002, segs=1, sub=UV_RED_FABRIC)
        pb_metal.add_box((sg * (cw - 0.028), y_dt - 0.140, 0.08), (0.016, 0.018, 0.038), T_ALU, bevel=0.002, segs=1)

    # FIA Driver-Side (+X) Tubular Window Net Rails & Safety Webbing (behind mirror sightline!)
    pb_metal.add_tube((0.630, 0.965, -0.52), (0.650, 0.945, -0.18), 0.0065, T_ALU, segs=24)
    pb_metal.add_tube((0.692, 0.665, -0.52), (0.692, 0.665, -0.18), 0.0065, T_ALU, segs=24)
    for nz in (-0.48, -0.36, -0.24):
        t_n = (nz + 0.52) / 0.34
        pb_cab.add_box((0.665 + 0.010 * t_n, 0.812 - 0.010 * t_n, nz), (0.006, 0.29, 0.014), T_TRIM, rot_euler=(0.0, 0.0, 0.17), bevel=0.001, segs=1)
    for ny_f in (0.30, 0.65):
        x_b = 0.692 + (0.638 - 0.692) * ny_f
        y_b = 0.665 + (0.955 - 0.665) * ny_f
        pb_cab.add_box((x_b, y_b, -0.35), (0.006, 0.014, 0.32), T_TRIM, bevel=0.001, segs=1)

    # 4. MULTI-STATION CURVED ALCANTARA ROOF HEADLINER (EXACT CAPRI ROOFLINE -> ZERO SKY GAP!)
    roof_stations = [
        (-0.800, 1.104, 0.992, 0.615),
        (-0.560, 1.118, 0.996, 0.618),
        (-0.280, 1.120, 1.000, 0.612),
        (-0.020, 1.108, 0.986, 0.610),
        ( 0.110, 1.084, 0.962, 0.608),
        ( 0.200, 1.048, 0.938, 0.592),
        ( 0.268, 0.998, 0.924, 0.566),
        ( 0.298, 0.968, 0.920, 0.545),
    ]
    nx_r = 12
    thick_r = 0.012
    grid_in, grid_out = [], []
    for z_s, yc, ye, hw in roof_stations:
        row_in, row_out = [], []
        for ix in range(nx_r + 1):
            u = -1.0 + 2.0 * (ix / float(nx_r))
            x = u * hw
            y_in = ye + (yc - ye) * ((1.0 - u * u) ** 0.72)
            z_curv = z_s + (0.026 * (1.0 - u * u) if z_s > 0.18 else 0.0)
            row_in.append(pb_cab.bm.verts.new(Vector((x, y_in, z_curv))))
            row_out.append(pb_cab.bm.verts.new(Vector((x, y_in + thick_r, z_curv))))
        grid_in.append(row_in)
        grid_out.append(row_out)

    roof_faces = []
    nz_r = len(roof_stations) - 1
    for iz in range(nz_r):
        for ix in range(nx_r):
            roof_faces.append(pb_cab.bm.faces.new((grid_in[iz][ix], grid_in[iz][ix + 1], grid_in[iz + 1][ix + 1], grid_in[iz + 1][ix])))
            roof_faces.append(pb_cab.bm.faces.new((grid_out[iz][ix], grid_out[iz + 1][ix], grid_out[iz + 1][ix + 1], grid_out[iz][ix + 1])))
    for ix in range(nx_r):
        roof_faces.append(pb_cab.bm.faces.new((grid_in[0][ix], grid_out[0][ix], grid_out[0][ix + 1], grid_in[0][ix + 1])))
        roof_faces.append(pb_cab.bm.faces.new((grid_in[-1][ix + 1], grid_out[-1][ix + 1], grid_out[-1][ix], grid_in[-1][ix])))
    for iz in range(nz_r):
        roof_faces.append(pb_cab.bm.faces.new((grid_in[iz + 1][0], grid_out[iz + 1][0], grid_out[iz][0], grid_in[iz][0])))
        roof_faces.append(pb_cab.bm.faces.new((grid_in[iz][-1], grid_out[iz][-1], grid_out[iz + 1][-1], grid_in[iz + 1][-1])))
    pb_cab.bm.normal_update()
    _uv_project(pb_cab.bm, pb_cab.uv_layer, T_ALCANTARA, u_scale=2.0, v_scale=2.0, face_filter=roof_faces)

    # Molded matte-black windshield header trim bolster sealing front lip cleanly behind sunstrip!
    hdr_pts = []
    for ix in range(15):
        u = -1.0 + 2.0 * (ix / 14.0)
        x = u * 0.560
        y = 0.922 + (0.974 - 0.922) * ((1.0 - u * u) ** 0.72)
        z = 0.258 + 0.044 * (1.0 - u * u)
        hdr_pts.append((x, y, z))
    pb_cab.add_curved_tube(hdr_pts, 0.018, T_TRIM, segs=24, cap_ends=True)

    # 5. SCULPTED 24-SEGMENT INTERIOR A-PILLARS, CANT RAILS, B-PILLARS & REAR QUARTER PANELS
    for sg in (-1.0, 1.0):
        p_a0 = (sg * 0.688, y_dt + 0.015, 0.470)
        p_a1 = (sg * 0.652, 0.798, 0.375)
        p_a2 = (sg * 0.608, 0.922, 0.236)
        p_c1 = (sg * 0.606, 0.972, 0.060)
        p_b2 = (sg * 0.614, 0.992, z_bp)
        p_r2 = (sg * 0.612, 0.988, z_rear + 0.04)
        pb_cab.add_curved_tube([p_a0, p_a1, p_a2, p_c1, p_b2, p_r2], 0.025, T_TRIM, segs=24)
        pb_cab.add_tube((sg * 0.692, y_dt - 0.01, z_bp), (sg * 0.614, 0.990, z_bp), 0.028, T_TRIM, segs=24)
        pb_cab.add_box((sg * (cw - 0.008), 0.5 * (yf + y_dt), z_bp), (0.050, door_h + 0.03, 0.115), T_TRIM, bevel=0.008, segs=1)
        pb_cab.add_box((sg * 0.648, 0.815, 0.5 * (z_bp + z_rear)), (0.044, 0.38, abs(z_rear - z_bp) + 0.06), T_TRIM, rot_euler=(0.0, 0.0, -sg * 0.16), bevel=0.008, segs=1)

    # 6. SEALED REAR CABIN FIREWALL BULKHEAD (Sheet Aluminum + Stiffening Ribs)
    bh_h = 0.98
    pb_cab.add_box((0.0, yf + bh_h * 0.50, z_rear - 0.018), (cw * 2.02, bh_h, 0.048), T_TRIM, bevel=0.008, segs=1, u_scale=2.2, v_scale=2.2)
    pb_metal.add_box((0.0, yf + 0.46, z_rear + 0.012), (cw * 1.72, 0.72, 0.012), T_ALU, bevel=0.004, segs=1, u_scale=2.2, v_scale=2.2)
    for yb in (yf + 0.24, yf + 0.46, yf + 0.68):
        pb_metal.add_box((0.0, yb, z_rear + 0.022), (cw * 1.62, 0.016, 0.012), T_CAGE, bevel=0.003, segs=1)


def build_zakspeed_roll_cage(pb_cage, pb_cab, pb_metal):
    """Authentic 1981 Zakspeed welded steel multi-point Group 5 roll cage (>=24 segs).
    Hugged tightly inside A-pillars & high headliner roof rails -> ZERO obstruction of
    windshield sightline, center mirror, or +up/+fwd 6-DOF VR head lean!"""
    cw = SPEC["cw"]
    yf = SPEC["y_floor"]
    y_dt = SPEC["y_door_top"]
    z_bp = SPEC["z_b_pillar"]
    z_rear = SPEC["z_rear"]
    rc_r = 0.0185

    c_w_top = 0.558      # tucked cleanly along roof cant rails (strictly inside roof edge 0.61..0.64!)
    c_w_bot = cw - 0.062  # 0.646, tucked close against door cards
    c_y_top = 1.040      # tucked snugly against Alcantara headliner!
    c_z_main = z_bp + 0.025  # -0.550

    for sg in (-1.0, 1.0):
        # Main hoop leg -> roof cant rail -> A-pillar leg hugged tightly against inner A-pillar!
        p_m_fl = (sg * c_w_bot, yf + 0.032, c_z_main)
        p_m_mid = (sg * (c_w_bot - 0.015), y_dt - 0.02, c_z_main + 0.005)
        p_m_top = (sg * c_w_top, c_y_top, c_z_main + 0.015)
        p_r_mid = (sg * 0.562, 1.028, -0.050)
        p_f_top = (sg * 0.556, 0.946, 0.222)   # hugged snugly inside A-pillar top (0.608, 0.922, 0.236)
        p_f_mid = (sg * 0.616, 0.798, 0.352)   # hugged snugly inside A-pillar mid (0.652, 0.798, 0.375)
        p_f_dash = (sg * c_w_bot, 0.610, 0.448)
        p_f_fl = (sg * c_w_bot, yf + 0.032, 0.448)

        pb_cage.add_curved_tube([p_m_fl, p_m_mid, p_m_top, p_r_mid, p_f_top, p_f_mid, p_f_dash, p_f_fl], rc_r, T_CAGE, segs=24)

        # FIA black safety foam padding sleeve along upper cant rail & upper A-pillar!
        pb_cab.add_curved_tube([p_m_top, p_r_mid, p_f_top, p_f_mid], rc_r + 0.0052, T_TRIM, segs=24, cap_ends=True)

        # Bolted steel floor mounting footplates (front & rear)
        for z_fp in (c_z_main, 0.448):
            pb_metal.add_box((sg * c_w_bot, yf + 0.020, z_fp), (0.088, 0.012, 0.092), T_CAGE, bevel=0.003, segs=1)

        # Twin angled Group 5 side-impact X door intrusion bars strictly below window sill!
        pb_cage.add_tube((sg * c_w_bot, yf + 0.095, c_z_main + 0.01), (sg * c_w_bot, y_dt - 0.140, 0.442), 0.0160, T_CAGE, segs=24)
        pb_cage.add_tube((sg * c_w_bot, y_dt - 0.185, c_z_main + 0.01), (sg * c_w_bot, yf + 0.105, 0.442), 0.0150, T_CAGE, segs=24)
        pb_cage.add_sphere((sg * c_w_bot, 0.5 * (yf + 0.10 + y_dt - 0.16), 0.5 * (c_z_main + 0.442)), 0.021, T_CAGE, segs=24, rings=10)

        # Welded triangulated dimple-die corner gusset plates at A-pillar / roof header & main hoop!
        pb_cage.add_box((sg * 0.548, 0.918, 0.244), (0.007, 0.040, 0.062), T_CAGE, rot_euler=(0.48, 0.0, 0.0), bevel=0.002, segs=1)
        pb_cage.add_box((sg * 0.535, c_y_top - 0.030, c_z_main + 0.020), (0.048, 0.048, 0.008), T_CAGE, bevel=0.002, segs=1)

        # Rearward diagonal shock-tower support stays into rear bulkhead
        pb_cage.add_tube(p_m_top, (sg * (c_w_top - 0.03), yf + 0.48, z_rear + 0.02), 0.016, T_CAGE, segs=24)

    # High arched main hoop crossbar tucked against headliner
    pb_cage.add_curved_tube([
        (-c_w_top, c_y_top, c_z_main + 0.015),
        (-c_w_top * 0.5, c_y_top + 0.038, c_z_main + 0.015),
        (0.0, c_y_top + 0.052, c_z_main + 0.015),
        (c_w_top * 0.5, c_y_top + 0.038, c_z_main + 0.015),
        (c_w_top, c_y_top, c_z_main + 0.015),
    ], rc_r, T_CAGE, segs=24)

    # Curved padded front windshield header tie-bar tucked HIGH behind sunstrip (Y=0.985 center, 0.946 edges -> ZERO sightline/mirror block!)
    pb_cab.add_curved_tube([
        (-0.556, 0.946, 0.222),
        (-0.280, 0.974, 0.252),
        (0.0, 0.984, 0.264),
        (0.280, 0.974, 0.252),
        (0.556, 0.946, 0.222),
    ], 0.0175, T_TRIM, segs=24)

    # Harness crossbar + rear main-hoop diagonal X-braces
    hb_y = yf + 0.48
    pb_cage.add_tube((-c_w_bot + 0.01, hb_y, c_z_main + 0.01), (c_w_bot - 0.01, hb_y, c_z_main + 0.01), 0.0170, T_CAGE, segs=24)
    pb_cage.add_tube((-c_w_top * 0.92, c_y_top - 0.015, c_z_main + 0.015), (c_w_bot - 0.02, yf + 0.09, c_z_main), 0.0155, T_CAGE, segs=24)
    pb_cage.add_tube((c_w_top * 0.92, c_y_top - 0.015, c_z_main + 0.015), (-c_w_bot + 0.02, yf + 0.09, c_z_main), 0.0155, T_CAGE, segs=24)


def build_zakspeed_dashboard_and_gauges(pb_dash, pb_metal, pb_live, pb_shift, pb_ctrl):
    """100% seamless curved matte-black flocked Group 5 cowl, brushed-aluminum fascia,
    true hollow angled instrument binnacle, 5 live 3D-bezeled gauges (incl. TURBO BOOST!),
    and tell-tale shift light."""
    cw = SPEC["cw"]
    dx = SPEC["dx"]
    yf = SPEC["y_floor"]
    y_dash_top = SPEC["y_dash_top"]
    z_front = SPEC["z_dash_front"]
    bin_cy = SPEC["bin_cy"]
    z_dial = SPEC["z_dial"]

    bin_in_w = 0.330
    bin_in_h = 0.112
    bin_depth = 0.104
    bin_wall = 0.014
    bin_cz = z_dial - 0.036  # backplate at z_dial + 0.016 -> strictly behind dials!
    bin_x_hi = dx + bin_in_w * 0.5 + bin_wall  # +0.519
    bin_x_lo = dx - bin_in_w * 0.5 - bin_wall  # +0.161

    # 1A. CONTINUOUS UNBROKEN FORWARD COWL DECK (Z = 0.472 -> z_ws(x) + 0.048) ACROSS ENTIRE CABIN WIDTH!
    # Zero step-notch anywhere beside the binnacle -> 100% seals the windshield bottom corner at every VR lean!
    nx = 18
    half_x = cw + 0.036
    fwd_cowl_rings = []
    for i in range(nx + 1):
        u = -1.0 + 2.0 * (i / float(nx))
        x = u * half_x
        u2 = u * u
        z_ws, y_ws = ws_base_zy(x)
        z_rear_c = min(0.470, z_ws - 0.035)
        z_fwd_c = z_ws + 0.048
        y_top_r = y_dash_top - 0.010 * u2
        y_top_ws = min(y_ws - 0.004, y_dash_top + 0.022)
        y_top_ws = max(y_top_r, y_top_ws)
        ring = [
            (x, y_top_r - 0.008, z_rear_c),
            (x, y_top_r, z_rear_c + 0.012),
            (x, y_top_ws, z_ws - 0.006),
            (x, min(y_top_ws - 0.010, 0.660), z_fwd_c),
            (x, y_top_ws - 0.095, z_fwd_c),
            (x, y_top_r - 0.085, z_rear_c),
        ]
        fwd_cowl_rings.append(ring)
    pb_dash.add_loft(fwd_cowl_rings, T_ALCANTARA, closed_ring=True, cap_ends=True, u_scale=2.2, v_scale=2.2)

    # 1B. SEAMLESS LEFT & RIGHT UPPER CRASH-PAD WINGS BRIDGING z_front -> Z=0.495 STRICTLY OUTSIDE BINNACLE!
    # Overlapping 1.2 cm into binnacle outer walls & forward cowl deck -> ZERO corner gaps!
    for x_a, x_b in ((-half_x, bin_x_lo + 0.012), (bin_x_hi - 0.012, +half_x)):
        w_rings = []
        n_w = 8
        for i in range(n_w + 1):
            t = i / float(n_w)
            x = x_a + (x_b - x_a) * t
            u = x / half_x
            u2 = u * u
            z_fr = z_front + 0.020 * u2
            z_bk = 0.495
            y_br = y_dash_top - 0.012 * u2
            ring = [
                (x, y_br - 0.010, z_fr),
                (x, y_br, z_fr + 0.012),
                (x, y_br + 0.004, z_bk),
                (x, y_br - 0.068, z_bk),
                (x, y_br - 0.056, z_fr + 0.008),
            ]
            w_rings.append(ring)
        pb_dash.add_loft(w_rings, T_ALCANTARA, closed_ring=True, cap_ends=True, u_scale=2.2, v_scale=2.2)

    # Recessed windshield defroster louver vents along forward cowl deck
    for vx in (-0.42, -0.14, 0.14, 0.42):
        z_ws, y_ws = ws_base_zy(vx)
        vz = z_ws - 0.056
        vy = min(y_ws - 0.008, y_dash_top + 0.015)
        pb_dash.add_box((vx, vy, vz), (0.145, 0.010, 0.032), T_TRIM, bevel=0.002, segs=1)
        for s_off in (-0.009, 0.0, 0.009):
            pb_metal.add_box((vx, vy + 0.004, vz + s_off), (0.130, 0.003, 0.0035), T_ALU, bevel=0.0, segs=1)

    # 2. SCULPTED FOLDED SHEET-ALUMINUM & MATTE-BLACK MAIN GROUP 5 DASHBOARD FASCIA
    fascia_top = bin_cy - bin_in_h * 0.5 - 0.006  # 0.612 -> strictly below binnacle floor!
    fascia_bot = fascia_top - 0.145               # 0.467
    fascia_rings = []
    for i in range(nx + 1):
        u = -1.0 + 2.0 * (i / float(nx))
        x = u * (cw + 0.022)
        u2 = u * u
        z_ws, _ = ws_base_zy(x)
        z_fr = z_front + 0.010 + 0.024 * u2
        z_bk = max(z_fr + 0.14, z_ws + 0.025)
        ring = [
            (x, fascia_top, z_fr + 0.008),
            (x, fascia_top - 0.012, z_fr),
            (x, fascia_bot + 0.016, z_fr + 0.016),
            (x, fascia_bot, z_fr + 0.044),
            (x, fascia_bot + 0.006, z_bk),
            (x, fascia_top + 0.010, z_bk),
        ]
        fascia_rings.append(ring)
    pb_dash.add_loft(fascia_rings, T_TRIM, closed_ring=True, cap_ends=True, u_scale=2.4, v_scale=2.4)

    # Brushed-aluminum Zakspeed Group 5 horizontal fascia trim plate across passenger & outer driver dash!
    for tx0, tx1 in ((-cw * 0.94, bin_x_lo - 0.008), (bin_x_hi + 0.008, cw * 0.94)):
        if tx1 - tx0 > 0.06:
            cx_t = 0.5 * (tx0 + tx1)
            w_t = tx1 - tx0
            u_m = cx_t / half_x
            zf_t = z_front + 0.005 + 0.022 * (u_m * u_m)
            pb_metal.add_box((cx_t, fascia_top - 0.048, zf_t), (w_t, 0.072, 0.010), T_ALU, bevel=0.0025, segs=1, u_scale=2.6, v_scale=2.6)

    # Passenger-side Group 5 motorsport relay/fuse panel + outboard 28-seg eyeball vents
    px_d = -dx * 0.96
    zf_p = z_front + 0.010
    pb_dash.add_box((px_d, fascia_top - 0.048, zf_p - 0.006), (0.24, 0.052, 0.012), T_TRIM, bevel=0.003, segs=1)
    for fi in range(4):
        fx = px_d + 0.075 - fi * 0.050
        pb_ctrl.add_tube(
            (fx, fascia_top - 0.048, zf_p - 0.018), (fx, fascia_top - 0.048, zf_p - 0.008),
            0.0068, T_HARNESS if fi == 0 else T_TRIM, segs=24,
            sub=UV_RED_FABRIC if fi == 0 else (0.0, 0.0, 1.0, 1.0),
        )
    for vx, vyaw in ((cw - 0.088, -0.18), (-cw + 0.088, 0.18)):
        u_v = vx / half_x
        vz_v = z_front + 0.009 + 0.024 * (u_v * u_v)
        pb_metal.add_round_vent((vx, fascia_top - 0.050, vz_v), 0.027, rot_euler=(0.0, vyaw, 0.0), ring_tile=T_ALU, core_tile=T_TRIM)

    # Lower under-dash knee valance & bulkhead closure
    kn_h = max(0.11, fascia_bot - (yf + 0.25))
    kn_y = fascia_bot - kn_h * 0.42
    pb_dash.add_box(
        (0.0, kn_y, z_front + 0.095),
        (cw * 2.00, kn_h + 0.03, 0.125), T_TRIM,
        rot_euler=(math.radians(-16.0), 0.0, 0.0), bevel=0.012, segs=1,
    )

    # 3. HOLLOW ANGLED ZAKSPEED GROUP 5 INSTRUMENT BINNACLE + 5 LIVE 3D-BEZELED GAUGES!
    pb_dash.add_hollow_binnacle(
        (dx, bin_cy, bin_cz), bin_in_w, bin_in_h, bin_depth, wall=bin_wall,
        tile_shell=T_ALCANTARA, tile_back=T_ALU, segs=32, visor_overhang=0.044,
    )

    dial_rot = (math.radians(8.5), 0.0, 0.0)

    def _add_live_dial(gx, gy, gr, tile, uv_box, z_off=0.0):
        pb_dash.add_tube((gx, gy, z_dial + z_off + 0.001), (gx, gy, z_dial + z_off + 0.017), gr + 0.0046, T_TRIM, segs=24, cap_ends=False)
        pb_metal.add_ring_bezel((gx, gy, z_dial + z_off - 0.0035), gr + 0.0048, gr - 0.0005, 0.013, T_ALU, rot_euler=dial_rot, segs=28)
        pb_live.add_disc((gx, gy, z_dial + z_off - 0.0012), gr, tile, sub=uv_box, rot_euler=dial_rot, segs=32)

    # Authentic 1981 Zakspeed Capri Turbo 5-Gauge Motorsport Layout:
    #   [OIL BAR]  [TURBO BAR]  [LARGE RPM + GEAR]  [SPEEDO KM/H]  [WATER °C]
    _add_live_dial(dx + 0.000, bin_cy + 0.003, 0.039, T_CLASSIC_GAUGE, UV_CL_TACH, z_off=-0.002)
    _add_live_dial(dx + 0.081, bin_cy + 0.001, 0.028, T_RALLY_GAUGE, UV_RL_TURBO)
    _add_live_dial(dx - 0.080, bin_cy + 0.001, 0.028, T_CLASSIC_GAUGE, UV_CL_SPEEDO)
    _add_live_dial(dx + 0.138, bin_cy - 0.005, 0.019, T_CLASSIC_GAUGE, UV_CL_OIL)
    _add_live_dial(dx - 0.136, bin_cy - 0.005, 0.019, T_CLASSIC_GAUGE, UV_CL_WATER)

    # Period Group 5 warning tell-tale indicator lamps (Oil / Boost) along top carrier strip
    for lx, l_tile, l_sub in [
        (dx + 0.044, T_HARNESS, UV_RED_FABRIC),
        (dx - 0.044, T_WHEEL_SUEDE, (0.46, 0.20, 0.54, 0.80)),
    ]:
        pb_metal.add_ring_bezel((lx, bin_cy + 0.043, z_dial + 0.004), 0.0062, 0.0040, 0.008, T_ALU, rot_euler=dial_rot, segs=24)
        pb_ctrl.add_tube((lx, bin_cy + 0.043, z_dial + 0.001), (lx, bin_cy + 0.043, z_dial + 0.006), 0.0040, l_tile, segs=24, sub=l_sub)

    # Compact shift-light LED eyebrow tucked cleanly inside top center inner lip of binnacle!
    pb_dash.add_box((dx, bin_cy + bin_in_h * 0.5 - 0.006, z_dial - 0.028), (0.095, 0.009, 0.012), T_TRIM, rot_euler=dial_rot, bevel=0.002, segs=1)
    pb_shift.add_panel_quad((dx, bin_cy + bin_in_h * 0.5 - 0.006, z_dial - 0.035), 0.086, 0.0065, T_GT3_DASH, sub=UV_SHIFT_ROW, rot_euler=dial_rot)


def build_console_shifter_boost_and_pedals(pb_con, pb_ctrl, pb_metal, pb_live, pb_har):
    """Transmission tunnel, driver-cant toggle switchboard cleanly proud of fascia with red safety covers,
    knurled Zakspeed turbo boost knob ('Dampfrad'), 5-speed gated shifter, steering column,
    3-pedal aluminum race box, and passenger-side FIA fire extinguisher & ECU box."""
    dx = SPEC["dx"]
    cw = SPEC["cw"]
    yf = SPEC["y_floor"]
    z_seat = SPEC["z_seat"]
    z_front = SPEC["z_dash_front"]
    sw_pivot = SPEC["sw_pivot"]
    tilt_deg = SPEC["sw_tilt"]

    # 1. FULL-LENGTH TRANSMISSION TUNNEL
    tun_w = 0.235
    tun_h = 0.215
    tun_z0 = z_seat - 0.42
    tun_z1 = 0.625
    tun_len = tun_z1 - tun_z0
    tun_zc = 0.5 * (tun_z0 + tun_z1)
    pb_con.add_box((0.0, yf + tun_h * 0.50, tun_zc), (tun_w, tun_h, tun_len), T_TRIM, bevel=0.024, segs=2, u_scale=2.4, v_scale=2.4)
    y_tt = yf + tun_h + 0.004
    pb_metal.add_box((0.0, y_tt, 0.06), (tun_w * 0.78, 0.010, 0.56), T_ALU, bevel=0.003, segs=1, u_scale=2.6, v_scale=2.6)
    pb_con.add_box((tun_w * 0.50 + 0.008, yf + tun_h * 0.68, 0.22), (0.022, 0.105, 0.34), T_ALCANTARA, bevel=0.008, segs=2)

    # 2. DRIVER-CANT TOGGLE-SWITCH CENTER CONSOLE (100% PROUD OF DASH FASCIA -> ZERO CORNER CLIPPING!)
    con_w = 0.180
    con_h = 0.168
    con_rot = (math.radians(26.0), math.radians(-12.0), 0.0)
    con_x = -0.022
    con_y = 0.448
    con_z = 0.334  # top edge sits at Z=0.371 < dash fascia Z=0.393 -> 2.2cm clean clearance!
    c_mat = Matrix.Translation(Vector((con_x, con_y, con_z))) @ _rot_mat(con_rot)

    # Sloped folded sheet-metal housing bridging smoothly back into the lower dash/tunnel
    pb_con.add_box_mat(c_mat @ Matrix.Translation(Vector((0.0, 0.0, 0.056))), (con_w + 0.026, con_h + 0.022, 0.104), T_TRIM, bevel=0.008, segs=1)
    # Brushed-aluminum faceplate frame + 4 corner fasteners
    pb_metal.add_box_mat(c_mat @ Matrix.Translation(Vector((0.0, 0.0, 0.004))), (con_w + 0.014, con_h + 0.012, 0.007), T_ALU, bevel=0.002, segs=1)

    # Crisp backlit live tripmeter & toggle legend panel (INT_LiveDash!) at local z = -0.0015
    pb_live.add_panel_quad(c_mat @ Vector((0.0, 0.0, -0.0015)), con_w * 0.94, con_h * 0.94, T_SWITCHES, sub=UV_SWITCH_FULL, rot_euler=con_rot)

    # 4 Physical Chrome Toggle Switches aligned to IGN / FAN / FOG / FUEL sockets (red guards on IGN & FUEL!)
    for i in range(4):
        sx_l = con_w * (0.282 - i * 0.188)
        pb_ctrl.add_toggle_switch(
            c_mat @ Vector((sx_l, -con_h * 0.032, -0.0025)),
            rot_euler=con_rot, flipped_up=(i in (0, 2, 3)), guarded=(i in (0, 3)),
        )
    # Lower knurled BIAS & MAP rotary dials + brushed aluminum guard rails around START button
    for rx_l in (con_w * 0.33, -con_w * 0.33):
        pb_ctrl.add_rotary_knob(c_mat @ Vector((rx_l, -con_h * 0.30, -0.0022)), rot_euler=con_rot, radius=0.010, depth=0.012, tile=T_TRIM, cap_tile=T_ALU)
    for dy_s in (-0.013, 0.013):
        pb_metal.add_box_mat(c_mat @ Matrix.Translation(Vector((0.0, -con_h * 0.33 + dy_s, -0.004))), (0.046, 0.003, 0.006), T_ALU, bevel=0.0, segs=1)
    for dx_s in (-0.023, 0.023):
        pb_metal.add_box_mat(c_mat @ Matrix.Translation(Vector((dx_s, -con_h * 0.33, -0.004))), (0.003, 0.026, 0.006), T_ALU, bevel=0.0, segs=1)

    # 3. ICONIC 1981 ZAKSPEED KNURLED MECHANICAL TURBO BOOST KNOB ("DAMPFRAD") + BRAIDED HOSES!
    bk_pos = (0.072, y_tt + 0.032, 0.228)
    bk_rot = (math.radians(64.0), math.radians(-18.0), 0.0)
    bk_mat = Matrix.Translation(Vector(bk_pos)) @ _rot_mat(bk_rot)
    pb_metal.add_box_mat(bk_mat @ Matrix.Translation(Vector((0.0, 0.0, 0.022))), (0.068, 0.068, 0.044), T_ALU, bevel=0.005, segs=1)
    pb_metal.add_ring_bezel(bk_mat @ Vector((0.0, 0.0, -0.001)), 0.028, 0.022, 0.010, T_ALU, rot_euler=bk_rot, segs=24)
    pb_ctrl.add_rotary_knob(
        bk_mat @ Vector((0.0, 0.0, -0.003)), rot_euler=bk_rot,
        radius=0.0215, depth=0.022, tile=T_HARNESS, cap_tile=T_ALU, knurls=12, sub=UV_RED_FABRIC,
    )
    for h_off in (-0.014, 0.014):
        pb_metal.add_curved_tube([
            (0.072 + h_off, y_tt + 0.020, 0.258),
            (0.082 + h_off, y_tt + 0.018, 0.360),
            (0.068 + h_off, y_tt + 0.055, 0.485),
            (0.055 + h_off, y_tt + 0.085, 0.605),
        ], 0.0052, T_CAGE, segs=24, cap_ends=False)

    # 4. AUTHENTIC 5-SPEED GATED RACE SHIFTER WITH ROUND KNOB & 5-FOLD PLEATED BOOT!
    sh_x = 0.018
    sh_z = 0.075
    pb_metal.add_box((sh_x, y_tt + 0.014, sh_z), (0.094, 0.020, 0.118), T_ALU, bevel=0.004, segs=1)
    pb_ctrl.add_box((sh_x, y_tt + 0.021, sh_z), (0.068, 0.010, 0.092), T_TRIM, bevel=0.002, segs=1)
    for gx in (-0.020, 0.0, 0.020):
        for gz in (-0.026, 0.026):
            pb_metal.add_box((sh_x + gx, y_tt + 0.027, sh_z + gz), (0.007, 0.006, 0.032), T_ALU, bevel=0.0, segs=1)
    pb_ctrl.add_pleated_boot((sh_x, y_tt + 0.024, sh_z), (sh_x, y_tt + 0.098, sh_z - 0.004), 0.029, 0.012, T_TRIM, folds=5, segs=24)
    pb_metal.add_curved_tube([
        (sh_x, y_tt + 0.088, sh_z - 0.004),
        (sh_x + 0.008, y_tt + 0.148, sh_z - 0.012),
        (sh_x + 0.014, y_tt + 0.195, sh_z - 0.020),
    ], 0.0072, T_ALU, segs=24)
    pb_ctrl.add_sphere((sh_x + 0.014, y_tt + 0.212, sh_z - 0.022), 0.0225, T_TRIM, segs=28, rings=14)
    pb_metal.add_tube((sh_x + 0.014, y_tt + 0.232, sh_z - 0.022), (sh_x + 0.014, y_tt + 0.236, sh_z - 0.022), 0.011, T_ALU, segs=24)

    # Tunnel handbrake / line-lock lever aft of shifter
    hb_x = -0.058
    hb_z = -0.095
    pb_ctrl.add_box((hb_x, y_tt + 0.016, hb_z), (0.036, 0.028, 0.175), T_TRIM, bevel=0.005, segs=1)
    pb_ctrl.add_tube((hb_x, y_tt + 0.024, hb_z - 0.06), (hb_x, y_tt + 0.088, hb_z + 0.105), 0.0145, T_LEATHER, segs=24, r1=0.0125)
    pb_metal.add_tube((hb_x, y_tt + 0.088, hb_z + 0.105), (hb_x, y_tt + 0.095, hb_z + 0.120), 0.0072, T_ALU, segs=24)

    # 5. STATIONARY STEERING COLUMN SHROUD, BILLET COLLAR & TWIN FORD CAPRI COLUMN STALKS
    t_rad = math.radians(tilt_deg)
    col_dir = Vector((0.0, -math.sin(t_rad), math.cos(t_rad)))
    piv = Vector(sw_pivot)
    p_c0 = piv + col_dir * 0.105
    p_c1 = piv + col_dir * 0.310
    pb_ctrl.add_tube(p_c0, p_c1, 0.035, T_TRIM, segs=24, r1=0.046)
    pb_metal.add_tube(piv + col_dir * 0.088, p_c0, 0.027, T_ALU, segs=24, r1=0.032)
    pb_ctrl.add_box(p_c0 + col_dir * 0.042 + Vector((0.0, 0.014, 0.0)), (0.080, 0.044, 0.090), T_TRIM, rot_euler=(t_rad, 0.0, 0.0), bevel=0.010, segs=1)
    p_st = piv + col_dir * 0.125
    for sg in (-1.0, 1.0):
        s0 = p_st + Vector((sg * 0.033, 0.007, 0.0))
        s1 = p_st + Vector((sg * 0.105, 0.024, -0.008))
        pb_ctrl.add_tube(s0, s1, 0.0052, T_TRIM, segs=24, r1=0.0074)

    # 6. DRILLED ALUMINUM 3-PEDAL RACE BOX + TWIN BILLET MASTER CYLINDERS + DEAD PEDAL
    ped_z = 0.515
    pb_ctrl.add_box((dx, yf + 0.028, ped_z + 0.032), (0.285, 0.032, 0.115), T_TRIM, bevel=0.004, segs=1)
    for mx_off in (-0.048, 0.048):
        pb_metal.add_tube((dx + mx_off, yf + 0.056, ped_z + 0.020), (dx + mx_off, yf + 0.056, ped_z + 0.105), 0.0155, T_ALU, segs=24)
    for px_off, pw, ph, is_gas in ((0.088, 0.048, 0.092, False), (0.002, 0.056, 0.098, False), (-0.084, 0.044, 0.132, True)):
        px = dx + px_off
        py_pad = yf + 0.145 + (0.014 if is_gas else 0.0)
        pb_ctrl.add_curved_tube([
            (px, yf + 0.036, ped_z + 0.024),
            (px, py_pad - 0.030, ped_z + 0.004),
            (px, py_pad + 0.015, ped_z - 0.008),
        ], 0.0072, T_CAGE, segs=24)
        prot = (math.radians(-22.0), 0.0, 0.0)
        pb_metal.add_box((px, py_pad, ped_z - 0.014), (pw, ph, 0.010), T_ALU, rot_euler=prot, bevel=0.002, segs=1)
        for gy in (-0.026, 0.0, 0.026):
            pb_ctrl.add_box((px, py_pad + gy, ped_z - 0.019), (pw * 0.68, 0.008, 0.004), T_TRIM, rot_euler=prot, bevel=0.0, segs=1)
    pb_metal.add_box((min(cw - 0.095, dx + 0.178), yf + 0.125, ped_z - 0.012), (0.068, 0.165, 0.012), T_ALU, rot_euler=(math.radians(-30.0), 0.0, 0.0), bevel=0.003, segs=1)

    # 7. PASSENGER-SIDE RED FIA FIRE EXTINGUISHER (UPRIGHT 'FIRE EXT.' LABEL!) WITH CLAMPS & BRAIDED LINES
    px_ex = -dx * 0.92
    ex_z = 0.225
    ex_y = yf + 0.080
    pb_har.add_tube((px_ex - 0.165, ex_y, ex_z), (px_ex + 0.165, ex_y, ex_z), 0.056, T_EXTING, segs=24, cap_ends=False, sub=UV_EXTING_RED)
    # Upright left-to-right cylindrical label sleeve (reads 'FIRE EXT.' cleanly from driver view!)
    pb_har.add_label_sleeve_x(px_ex - 0.092, px_ex + 0.092, ex_y, ex_z, 0.0572, T_EXTING, UV_EXTING_LBL, segs=24)
    pb_har.add_sphere((px_ex - 0.165, ex_y, ex_z), 0.0555, T_EXTING, segs=24, rings=8, scale=(0.56, 1.0, 1.0), sub=UV_EXTING_RED)
    pb_har.add_sphere((px_ex + 0.165, ex_y, ex_z), 0.0555, T_EXTING, segs=24, rings=8, scale=(0.56, 1.0, 1.0), sub=UV_EXTING_RED)
    # Chrome brass valve head, pressure dial, trigger lever & twin billet aluminum cradle clamps!
    pb_metal.add_tube((px_ex + 0.185, ex_y, ex_z), (px_ex + 0.242, ex_y, ex_z), 0.019, T_ALU, segs=24)
    pb_metal.add_tube((px_ex + 0.215, ex_y, ex_z), (px_ex + 0.228, ex_y + 0.044, ex_z), 0.0085, T_ALU, segs=24)
    pb_metal.add_ring_bezel((px_ex + 0.215, ex_y + 0.022, ex_z - 0.018), 0.015, 0.011, 0.008, T_ALU, segs=24)
    for sx_c in (-0.105, 0.105):
        pb_metal.add_tube((px_ex + sx_c - 0.011, ex_y, ex_z), (px_ex + sx_c + 0.011, ex_y, ex_z), 0.060, T_ALU, segs=24, cap_ends=False)
        pb_ctrl.add_box((px_ex + sx_c, yf + 0.022, ex_z), (0.022, 0.024, 0.125), T_TRIM, bevel=0.002, segs=1)
    # Braided steel fire suppression discharge lines routing forward into firewall & aft along floor
    pb_metal.add_curved_tube([
        (px_ex + 0.235, ex_y + 0.008, ex_z),
        (px_ex + 0.250, ex_y + 0.022, ex_z + 0.12),
        (px_ex + 0.180, ex_y + 0.045, ex_z + 0.26),
        (px_ex + 0.120, ex_y + 0.095, 0.58),
    ], 0.0068, T_CAGE, segs=24, cap_ends=False)
    pb_metal.add_curved_tube([
        (px_ex + 0.235, ex_y - 0.008, ex_z),
        (px_ex + 0.220, yf + 0.045, ex_z - 0.16),
        (px_ex + 0.140, yf + 0.045, z_seat + 0.04),
    ], 0.0062, T_CAGE, segs=24, cap_ends=False)

    # Stripped passenger-side period Zakspeed aluminum ignition/fuel ECU box + cooling fins
    pb_metal.add_box((-dx * 0.96, yf + 0.056, z_seat - 0.02), (0.32, 0.088, 0.36), T_ALU, bevel=0.008, segs=1)
    pb_ctrl.add_box((-dx * 0.96, yf + 0.108, z_seat - 0.02), (0.23, 0.026, 0.24), T_TRIM, bevel=0.004, segs=1)
    for fi in range(5):
        pb_metal.add_box((-dx * 0.96 - 0.08 + fi * 0.04, yf + 0.124, z_seat - 0.02), (0.010, 0.010, 0.21), T_ALU, bevel=0.0, segs=1)


def build_group5_bucket_seat_and_harness(pb_seat, pb_har, pb_metal):
    """Authentic 1981 Group 5 deep race bucket seat shell with harness slots & 6-pt red FIA harness
    cleanly positioned strictly behind vr_eye so +/-0.25m 6-DOF lean never clips bolsters!"""
    sx = SPEC["dx"]
    yf = SPEC["y_floor"]
    z_seat = SPEC["z_seat"]
    z_eye = SPEC["vr_eye"][2]
    w_s = 0.415
    h_bk = 0.675
    tilt = math.radians(-17.0)

    for sg in (-1.0, 1.0):
        rx = sx + sg * w_s * 0.40
        pb_seat.add_box((rx, yf + 0.032, z_seat + 0.04), (0.036, 0.036, 0.42), T_TRIM, bevel=0.004, segs=1)
        pb_metal.add_box((rx, yf + 0.062, z_seat + 0.03), (0.012, 0.054, 0.34), T_ALU, bevel=0.002, segs=1)

    pb_seat.add_box((sx, yf + 0.095, z_seat + 0.08), (w_s * 0.92, 0.068, 0.46), T_TRIM, bevel=0.020, segs=2)
    for kb in (-0.11, 0.0, 0.11):
        pb_seat.add_box((sx, yf + 0.132, z_seat + 0.09 + kb), (w_s * 0.64, 0.026, 0.095), T_ALCANTARA, bevel=0.008, segs=1)
    for sg in (-1.0, 1.0):
        pb_seat.add_box((sx + sg * w_s * 0.44, yf + 0.172, z_seat + 0.08), (0.086, 0.145, 0.46), T_LEATHER, rot_euler=(0.0, 0.0, -sg * 0.12), bevel=0.022, segs=2)

    z_bk = min(z_seat - 0.185, z_eye - 0.195)
    y_bk = yf + 0.115 + h_bk * 0.48
    pb_seat.add_box((sx, y_bk, z_bk - 0.038), (w_s * 0.90, h_bk, 0.050), T_TRIM, rot_euler=(tilt, 0.0, 0.0), bevel=0.018, segs=2)
    pb_seat.add_box((sx, y_bk, z_bk + 0.004), (w_s * 0.68, h_bk * 0.88, 0.044), T_ALCANTARA, rot_euler=(tilt, 0.0, 0.0), bevel=0.014, segs=1)
    pb_seat.add_box((sx, y_bk + h_bk * 0.41, z_bk - 0.068), (w_s * 0.48, 0.145, 0.062), T_LEATHER, rot_euler=(tilt, 0.0, 0.0), bevel=0.020, segs=2)

    for sg in (-1.0, 1.0):
        pb_seat.add_box((sx + sg * w_s * 0.41, y_bk - 0.05, z_bk + 0.068), (0.084, h_bk * 0.56, 0.165), T_LEATHER, rot_euler=(tilt, sg * 0.22, 0.0), bevel=0.020, segs=2)
        pb_seat.add_box((sx + sg * w_s * 0.36, y_bk + h_bk * 0.28, z_bk + 0.022), (0.076, h_bk * 0.26, 0.128), T_LEATHER, rot_euler=(tilt, sg * 0.18, 0.0), bevel=0.018, segs=1)
        pb_metal.add_ring_bezel((sx + sg * 0.090, y_bk + h_bk * 0.24, z_bk - 0.018), 0.024, 0.016, 0.028, T_ALU, rot_euler=(tilt, 0.0, 0.0), segs=24)

    for sg in (-1.0, 1.0):
        pb_har.add_box((sx + sg * 0.090, y_bk + 0.02, z_bk + 0.034), (0.056, h_bk * 0.64, 0.013), T_HARNESS, rot_euler=(tilt, 0.0, 0.0), bevel=0.002, segs=1, sub=UV_RED_FABRIC)
        pb_har.add_box((sx + sg * 0.115, yf + 0.155, z_seat + 0.06), (0.054, 0.013, 0.27), T_HARNESS, bevel=0.002, segs=1, sub=UV_RED_FABRIC)
    pb_metal.add_tube((sx, yf + 0.156, z_seat + 0.03), (sx, yf + 0.176, z_seat + 0.03), 0.027, T_ALU, segs=24)
    pb_har.add_tube((sx, yf + 0.176, z_seat + 0.03), (sx, yf + 0.181, z_seat + 0.03), 0.016, T_HARNESS, segs=24, sub=UV_RED_FABRIC)


def build_mirrors(pb_cab, pb_mir_m_housing):
    """24-segment superellipse mirrors seated flush inside measured Capri wing mirrors
    (Object_41_MISC / Object_48_MISC) + sculpted 28-seg beveled center mirror housing & stalk."""
    # 1. Center Rearview Mirror cleanly anchored directly into solid windshield header bolster!
    mm = SPEC["mir_m"]
    mcx, mcy, mcz = mm["center"]
    mrx, mry, myaw, mp_exp = mm["rx"], mm["ry"], mm["yaw"], mm["p_exp"]
    m_d = 0.022
    st_top = mm["stalk_top"]

    pb_mir_m_housing.add_sculpted_mirror_housing((mcx, mcy, mcz), mrx, mry, m_d, myaw, tile_shell=T_TRIM, tile_bezel=T_TRIM, p_exp=mp_exp, segs=24)
    pb_mir_m_housing.add_sphere((mcx, mcy + 0.006, mcz + m_d * 0.54), 0.009, T_TRIM, segs=24, rings=8)
    pb_mir_m_housing.add_curved_tube([
        (mcx, mcy + 0.008, mcz + m_d * 0.58),
        (mcx, 0.5 * (mcy + st_top[1]) + 0.004, 0.5 * (mcz + st_top[2]) + 0.008),
        st_top,
    ], 0.0062, T_TRIM, segs=24, cap_ends=False)
    pb_mir_m_housing.add_box((st_top[0], st_top[1] + 0.002, st_top[2]), (0.034, 0.014, 0.036), T_TRIM, bevel=0.003, segs=1)

    ang_m = math.radians(myaw)
    m_off_z = -m_d * 0.5 + 0.0028
    disc_m = build_superellipse_mirror(
        mcx + m_off_z * math.sin(ang_m), mcy, mcz + m_off_z * math.cos(ang_m),
        mrx - 0.002, mry - 0.002, myaw, "M", p_exp=mp_exp, segs=24,
    )

    # 2. Left & Right Wing Mirrors seated flush inside measured Object_41_MISC & Object_48_MISC!
    mlr = SPEC["mir_lr"]
    sx, sy, sz = mlr["x"], mlr["y"], mlr["z"]
    srx, sry, syaw, sp_exp = mlr["rx"], mlr["ry"], mlr["yaw"], mlr["p_exp"]
    discs_lr = {}
    for slot, sg in (("L", 1.0), ("R", -1.0)):
        pb_cab.add_mirror_gasket_cup((sg * sx, sy, sz), srx, sry, sg * syaw, depth=0.014, rim_t=0.0050, p_exp=sp_exp, tile=T_TRIM, segs=24)
        ang_s = math.radians(sg * syaw)
        off_z = -0.0024
        discs_lr[slot] = build_superellipse_mirror(
            sg * sx + off_z * math.sin(ang_s), sy, sz + off_z * math.cos(ang_s),
            srx - 0.001, sry - 0.001, sg * syaw, slot, p_exp=sp_exp, segs=24,
        )

    sp_meta = {
        "L": {"pos": [round(+sx + 0.055, 3), round(sy, 3), round(sz - 0.015, 3)], "yaw": round(+syaw, 1)},
        "R": {"pos": [round(-sx - 0.055, 3), round(sy, 3), round(sz - 0.015, 3)], "yaw": round(-syaw, 1)},
        "M": {"pos": [round(x, 3) for x in mm["cam_pos"]], "yaw": 0.0},
    }
    return discs_lr["L"], discs_lr["R"], disc_m, sp_meta


# ==============================================================================
# Preserve v2.0.31 Steering Wheel + Assemble, k16 Pack & Update Configs
# ==============================================================================
def _extract_part(E, I, t):
    e0 = int(t.get("ecke0", 0))
    i0 = int(t["index0"])
    ni = int(t["indizes"])
    idx_abs = I[i0:i0 + ni].astype(np.int64) + e0
    used, inv = np.unique(idx_abs, return_inverse=True)
    return E[used].astype(np.float32), inv.astype(np.uint16)


def _translate_E(E, delta):
    out = E.copy()
    out[:, 0] += float(delta[0])
    out[:, 1] += float(delta[1])
    out[:, 2] += float(delta[2])
    return out


def _append_part(parts_out, all_E, all_I, name, rolle, gruppe, E, I, rough=0.55, metal=None, tex=None):
    if len(E) == 0 or len(I) == 0:
        return
    assert len(E) < 65536, f"{name}: vertex count {len(E)} exceeds uint16 limit"
    ecke0 = int(sum(len(x) for x in all_E))
    index0 = int(sum(len(x) for x in all_I))
    entry = {
        "name": name,
        "rolle": rolle,
        "gruppe": gruppe,
        "ecke0": ecke0,
        "ecken": int(len(E)),
        "index0": index0,
        "indizes": int(len(I)),
        "rough": round(float(rough), 3),
    }
    if metal is not None:
        entry["metal"] = round(float(metal), 3)
    if tex:
        entry["tex"] = tex
    parts_out.append(entry)
    all_E.append(E.astype(np.float32))
    all_I.append(I.astype(np.uint16))


def build_capri_cockpit():
    car_dir = os.path.join(AUTOS_DIR, CAR_ID)
    cp = os.path.join(car_dir, "cockpit.json")
    cb = os.path.join(car_dir, "cockpit.bin")
    ap = os.path.join(car_dir, "auto.json")
    app = os.path.join(car_dir, "auto_perf.json")

    # 1. Read existing cockpit.bin to preserve v2.0.31 steering wheel VERBATIM (idempotent pivot alignment!)
    old_cj, old_E, old_I = bin_kompakt.lesen(cp, cb)
    old_lr = dict(old_cj.get("lenkrad") or {})
    old_pivot = [float(x) for x in old_lr.get("pivot", [0.340, 0.680, 0.280])]
    new_pivot = [float(x) for x in SPEC["sw_pivot"]]
    delta_pivot = [new_pivot[k] - old_pivot[k] for k in range(3)]

    wheel_parts = []
    for t in old_cj.get("teile", []):
        if t.get("gruppe") == "lenkrad" and t.get("name", "").startswith("INT_Wheel_V31_"):
            wE, wI = _extract_part(old_E, old_I, t)
            if any(abs(d) > 1e-5 for d in delta_pivot):
                wE = _translate_E(wE, delta_pivot)
            wheel_parts.append((t["name"], t.get("rolle", "cockpit"), "lenkrad", wE, wI, t.get("rough", 0.5), t.get("tex", WHEEL_ATLAS)))
    assert len(wheel_parts) == 2, f"{CAR_ID}: expected 2 INT_Wheel_V31_* parts, found {len(wheel_parts)}"

    # 2. Build all AAA Blender 5.3 cabin sub-assemblies
    pb_cab = AAApart("INT_VR_Cabin", rough=0.84, metal=0.05)
    pb_dash = AAApart("INT_VR_Dash", rough=0.82, metal=0.06)
    pb_con = AAApart("INT_VR_Console", rough=0.68, metal=0.14)
    pb_live = AAApart("INT_LiveDash", gruppe="cockpit", rolle="cockpit_emissive", rough=0.08, metal=0.02, open_driver_facing=True)
    pb_shift = AAApart("INT_VR_ShiftLED", gruppe="cockpit", rolle="cockpit_shift", rough=0.10, metal=0.0, open_driver_facing=True)
    pb_ctrl = AAApart("INT_VR_Controls", rough=0.52, metal=0.26)
    pb_metal = AAApart("INT_VR_Metal", rough=0.28, metal=0.80)
    pb_seat = AAApart("INT_VR_Seats", rough=0.78, metal=0.05)
    pb_har = AAApart("INT_VR_Harness", rough=0.82, metal=0.08)
    pb_cage = AAApart("INT_VR_RollCage", rough=0.34, metal=0.74)
    pb_mir_m_h = AAApart("INT_MirHousing_M", gruppe="fest", rolle="cockpit", rough=0.60, metal=0.12)

    build_sealed_cabin_shell(pb_cab, pb_metal, pb_har)
    build_zakspeed_roll_cage(pb_cage, pb_cab, pb_metal)
    build_zakspeed_dashboard_and_gauges(pb_dash, pb_metal, pb_live, pb_shift, pb_ctrl)
    build_console_shifter_boost_and_pedals(pb_con, pb_ctrl, pb_metal, pb_live, pb_har)
    build_group5_bucket_seat_and_harness(pb_seat, pb_har, pb_metal)
    (mLE, mLI), (mRE, mRI), (mME, mMI), sp_meta = build_mirrors(pb_cab, pb_mir_m_h)

    # 3. Finalize & Pack All Parts
    parts_out, all_E, all_I = [], [], []
    cabin_tris = 0
    part_stats = []

    for pb in (pb_cab, pb_dash, pb_con, pb_live, pb_shift, pb_ctrl, pb_metal, pb_seat, pb_har, pb_cage, pb_mir_m_h):
        E_p, I_p = pb.finalize_to_arrays()
        if len(I_p) == 0:
            continue
        _append_part(parts_out, all_E, all_I, pb.name, pb.rolle, pb.gruppe, E_p, I_p, rough=pb.rough, metal=pb.metal)
        t_cnt = len(I_p) // 3
        cabin_tris += t_cnt
        part_stats.append((pb.name, len(E_p), t_cnt))

    for slot, (mE, mI) in (("L", (mLE, mLI)), ("R", (mRE, mRI)), ("M", (mME, mMI))):
        _append_part(parts_out, all_E, all_I, f"INT_Spiegel_{slot}", f"spiegel_{slot.lower()}", "fest", mE, mI, rough=0.04, metal=0.90)
        cabin_tris += len(mI) // 3
        part_stats.append((f"INT_Spiegel_{slot}", len(mE), len(mI) // 3))

    wheel_tris = 0
    for nm, rol, grp, wE, wI, rgh, tex in wheel_parts:
        _append_part(parts_out, all_E, all_I, nm, rol, grp, wE, wI, rough=rgh, tex=tex)
        wheel_tris += len(wI) // 3
        part_stats.append((nm, len(wE), len(wI) // 3))

    E_final = np.vstack(all_E).astype(np.float32)
    I_final = np.concatenate(all_I).astype(np.uint16)
    assert np.all(np.isfinite(E_final)), f"{CAR_ID}: non-finite vertices in cockpit!"

    lr_meta = {
        "pivot": [round(float(x), 4) for x in new_pivot],
        "tilt_deg": round(float(SPEC["sw_tilt"]), 2),
        "faktor": float(SPEC["sw_fak"]),
    }

    cj_out = {
        "version": 3,
        "style": "vr_waveD_capri_gr5",
        "atlas": CK_ATLAS,
        "atlas_n": CK_ATLAS_N,
        "vr_eye": [round(float(x), 4) for x in SPEC["vr_eye"]],
        "hide_old_interior": False,
        "ecken": int(len(E_final)),
        "indizes": int(len(I_final)),
        "teile": parts_out,
        "lenkrad": lr_meta,
        "spiegel": sp_meta,
    }

    meta_out, b_out = bin_kompakt.packen(cj_out, E_final, I_final)
    meta_out.pop("schritt", None)
    assert len(b_out) == meta_out["indexAb"] + meta_out["indizes"] * 2, "k16 byte-size mismatch"
    _, E_chk, I_chk = bin_kompakt.lesen_aus(meta_out, b_out)
    assert np.array_equal(I_chk, I_final), "k16 index round-trip mismatch"
    assert np.max(np.abs(E_chk[:, :3] - E_final[:, :3])) <= max(meta_out["quant"]["pos"][3:]) * 0.51 + 1e-5

    with open(cb, "wb") as f:
        f.write(b_out)
    with io.open(cp, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_out, f, ensure_ascii=False, indent=1)

    # 4. Update auto.json AND auto_perf.json cleanly
    for jpath, indent in ((ap, 2), (app, 1)):
        if not os.path.isfile(jpath):
            continue
        aj = json.load(open(jpath, encoding="utf-8"))
        avail = {t["name"] for t in aj.get("teile", [])}
        aj["vr_eye"] = [round(float(x), 4) for x in SPEC["vr_eye"]]
        aj["cockpitFov"] = int(SPEC["cockpit_fov"])
        aj["cockpitNeig"] = round(float(SPEC["cockpit_neig"]), 2)
        aj["lenkrad"] = dict(lr_meta)
        aj["spiegel3d"] = sp_meta
        ca = [nm for nm in SPEC["hide_auto_parts"] if nm in avail]
        if ca:
            aj["cockpitAusblenden"] = ca
        with io.open(jpath, "w", encoding="utf-8", newline="\n") as f:
            json.dump(aj, f, ensure_ascii=False, indent=indent)

    print(f"Blender {bpy.app.version_string}: Wave D-Capri 1981 Zakspeed Gr.5 6-DOF VR Cockpit Built!")
    for nm, vc, tc in part_stats:
        print(f"  {nm:24s} | verts={vc:5d} | tris={tc:5d}")
    print(
        f"TOTAL {CAR_ID}: cabin_tris={cabin_tris} | wheel_tris={wheel_tris} | "
        f"total_tris={cabin_tris + wheel_tris} | verts={len(E_final)} | "
        f"cockpit.bin={len(b_out)/1024.0:.1f} KB | eye={SPEC['vr_eye']} | pivot={new_pivot}"
    )


if __name__ == "__main__":
    build_capri_cockpit()
