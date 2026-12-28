#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.1.9 — Film-Reference AAA 6-DOF VR Cockpit for Baja-Kaefer (Blender 5.3).

Preserves Gnen54's native Baja light-blue steel dash, black crash pad, side window nets,
and bucket seats (`hide_old_interior: false`), while hiding static `INT_Instrumente`,
flat-charcoal `INT_Lenkrad`, and driver meshes directly via `cockpit.json` `cockpitAusblenden`.

Builds & exports ONLY `img/autos/baja/cockpit.bin` (k16 via bin_kompakt) + `cockpit.json`
(NEVER edits `auto.json` or `auto_perf.json`!):
  - 3 Live Mirrors (24-seg superellipse, `spiegel_l/r/m`):
      * INT_Spiegel_L / R seated flush inside native `Schwarz Spiegel` chrome heads
        at (+/-0.8355, 0.9850, 0.4125/0.4128), rx=0.056, ry=0.064, yaw=+/-6 deg
        + 28-seg matte-black rubber gasket rings at Z=0.414.
      * INT_Spiegel_M sculpted 28-seg beveled center housing at (0.0, 1.300, 0.495),
        w=0.156, h=0.044, d=0.020, yaw=-10 deg, curved stalk + beveled anchor plate
        seated solidly into native blue windshield header (Y=1.358..1.388, Z=0.500..0.517),
        live disc cleanly recessed inside bezel cavity (rx=0.075, ry=0.020, yaw=-10 deg).
  - 3 Live Classic Analog Dials (`INT_LiveDash`, `cockpit_emissive`, 32-seg) dropped into
    the 3 exact native circular cutouts of `INT_Armaturenbrett` (Z=0.7635, r=0.0555)
    with 32-seg stepped chrome/satin-black ring bezels & dark recessed cups:
      * Tachometer  (0.4408, 0.8155, 0.7635)
      * Speedometer (0.2995, 0.8250, 0.7635)
      * Fuel        (0.1595, 0.8105, 0.7635)
  - Center Baja Turbo/Rally Aux Pod at (-0.045, 0.832, 0.742), 0.210x0.118x0.032, yaw=-8 deg:
      * Live Rally Tripmeter OLED (T_SWITCHES top sub-UV)
      * 2 Live Mini Aux Dials (`TURBO BAR` + `OIL BAR`, T_RALLY_GAUGE, 32-seg + stepped bezels)
      * 4 physical 3D toggle switches (1 with red FIA flip-up ignition guard) + red Start button
  - 6-DOF Film-Reference Baja Interior:
      * INT_BAJA_Cage: 24-seg welded tubular steel Baja roll cage (rear main hoop behind seats,
        harness bar, diagonal brace, rear stays, roof halo, raked A-pillar down-tubes strictly
        clear of windshield/mirrors, low door bars below window nets, FIA foam sleeves, floor plates)
      * INT_BAJA_Cabin: sealed diamond-tread floor pan (Y=0.205) + VW central backbone tunnel
        + toe-board & kick closeouts up to INT_Spritzwand + seat rails + lower door inner skins
        with stamped alu trim, armrests, latches & red pull straps + rear bulkhead closeout
      * INT_BAJA_Controls: steering column shroud/shaft + indicator stalk, drilled alu 3-pedal
        box + heel plate + dead pedal, tall curved desert floor shifter with 5-fold boot & ball,
        upright hydraulic handbrake, padded passenger grab bar, red FIA fire extinguisher
      * INT_Wheel_BAJA_Rim / Spokes / Accent (`gruppe="lenkrad"`): PBR 3-spoke deep-dish Baja
        suede rally steering wheel (r=0.180, yellow 12-o'clock band, drilled alu spokes with 24-seg
        lightening holes, 6-bolt billet hub, pivot [0.300, 0.788, 0.5602], tilt_deg 23.8, faktor 2.8)

Run via Blender 5.3:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --python tools/vr_cockpit_baja.py
  Optional driver-POV Cycles proof:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --python tools/vr_cockpit_baja.py -- --proof path/to/baja_proof.png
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

CAR_ID = "baja"
CAR_DIR = os.path.join(REPO, "img", "autos", CAR_ID)
CK_ATLAS = "img/autos/vr_cockpit_atlas.webp"
CK_ATLAS_N = "img/autos/vr_cockpit_atlas_n.webp"

# 4x4 vr_cockpit_atlas.webp tile coordinates (col, row), V=0 top -> V=1 bottom
T_ALCANTARA   = (0, 0)
T_CARBON      = (1, 0)
T_LEATHER     = (2, 0)
T_ALU         = (3, 0)
T_CAGE        = (0, 1)
T_HARNESS     = (1, 1)
T_WHEEL_SUEDE = (2, 1)
T_FLOOR       = (3, 1)
T_RALLY_GAUGE = (0, 2)
T_GT3_DASH    = (1, 2)
T_F1_WHEEL    = (2, 2)
T_SWITCHES    = (3, 2)
T_TRIM        = (0, 3)
T_CLASSIC_GAUGE = (1, 3)
T_WOOD        = (2, 3)
T_EXTING      = (3, 3)

# Exact 1:1 sub-tile UV boxes matching src/60e2-vr.js vfCockpitInstrTex!
UV_CL_TACH   = (0.025, 0.025, 0.475, 0.475)    # Tile (1,3) Classic Tach + Gear pill
UV_CL_SPEEDO = (0.525, 0.025, 0.975, 0.475)    # Tile (1,3) Classic Speedo + KM/H odo
UV_CL_FUEL   = (0.678, 0.604, 0.970, 0.896)    # Tile (1,3) Classic Fuel dial
UV_RL_TURBO  = (0.030, 0.604, 0.322, 0.896)    # Tile (0,2) Live TURBO BAR (0-2 BAR)
UV_RL_OIL    = (0.354, 0.604, 0.646, 0.896)    # Tile (0,2) Live OIL BAR (0-8 BAR)
UV_TRIP_OLED = (0.068, 0.064, 0.932, 0.318)    # Tile (3,2) Live Rally Tripmeter OLED [18..238, 17..81]
UV_RED_FAB   = (0.05,  0.05,  0.95,  0.28)     # Tile (1,1) Pure red FIA harness / pull strap
UV_EXT_RED   = (0.05,  0.05,  0.95,  0.22)     # Tile (3,3) Pure FIA red paint
UV_EXT_LBL   = (0.05,  0.33,  0.95,  0.67)     # Tile (3,3) Upright FIRE EXT. label wrap
UV_YELLOW    = (0.465, 0.08,  0.535, 0.92)     # Tile (2,1) T_WHEEL_SUEDE crisp yellow 12-o'clock band

VR_EYE = [0.300, 1.160, 0.025]
COCKPIT_FOV = 70
WHEEL_PIVOT = [0.300, 0.788, 0.5602]
WHEEL_TILT_DEG = 23.8
WHEEL_FAKTOR = 2.8

COCKPIT_HIDE = [
    "INT_Fahrer Anzug",
    "INT_Fahrer Handschuhe",
    "INT_Fahrer Helm",
    "INT_Fahrer Visier",
    "INT_Fahrer Gurt",
    "INT_Instrumente",
    "INT_Lenkrad",
]

SPIEGEL_META = {
    "M": {"pos": [0.0, 1.42, -2.02], "yaw": 0.0},
    "L": {"pos": [0.875, 0.985, 0.400], "yaw": 14.0},
    "R": {"pos": [-0.875, 0.985, 0.400], "yaw": -14.0},
}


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


def _uv_triplanar(bm, uv_layer, tile, u_scale=2.4, v_scale=2.4, face_filter=None, sub=(0.0, 0.0, 1.0, 1.0)):
    u0, v0, du, dv = _tile_uv_bounds(tile, sub=sub, pad=0.009)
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


class PartBuilder:
    def __init__(self, name, gruppe="cockpit", rolle="cockpit", rough=0.72, metal=0.08, open_driver_facing=False):
        self.name = name
        self.gruppe = gruppe
        self.rolle = rolle
        self.rough = float(rough)
        self.metal = float(metal)
        self.open_driver_facing = open_driver_facing
        self.bm = bmesh.new()
        self.uv_layer = self.bm.loops.layers.uv.new("UVMap")

    def add_box(self, center, size, tile, rot_euler=(0.0, 0.0, 0.0), bevel=0.004, segs=2,
                u_scale=2.4, v_scale=2.4, sub=(0.0, 0.0, 1.0, 1.0), mat_override=None):
        if mat_override is not None:
            mat = mat_override @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
        else:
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
        _uv_triplanar(self.bm, self.uv_layer, tile, u_scale=u_scale, v_scale=v_scale, face_filter=new_faces, sub=sub)

    def add_tube(self, p0, p1, radius, tile, segs=24, r1=None, cap_ends=True,
                 u_scale=3.0, v_scale=3.0, sub=(0.0, 0.0, 1.0, 1.0)):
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
        _uv_triplanar(self.bm, self.uv_layer, tile, u_scale=u_scale, v_scale=v_scale, face_filter=new_faces, sub=sub)

    def add_curved_tube(self, points, radius, tile, segs=24, cap_ends=True,
                        u_scale=2.8, v_scale=2.8, sub=(0.0, 0.0, 1.0, 1.0)):
        segs = max(24, int(segs))
        pts = [Vector(p) for p in points]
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
                tang = (t1 + t2).normalized() if (t1 + t2).length > 1e-5 else t2
            if prev_n is None:
                ref = up_ref if abs(tang.dot(up_ref)) < 0.92 else Vector((1.0, 0.0, 0.0))
                n = tang.cross(ref).normalized()
            else:
                n = prev_n - tang * prev_n.dot(tang)
                n = n.normalized() if n.length > 1e-5 else tang.cross(Vector((0.0, 0.0, 1.0))).normalized()
            b = tang.cross(n).normalized()
            prev_n = n
            rings.append([
                self.bm.verts.new(pt + (n * math.cos(j * math.tau / segs) + b * math.sin(j * math.tau / segs)) * radius)
                for j in range(segs)
            ])
        new_faces = []
        for k in range(len(rings) - 1):
            ra, rb = rings[k], rings[k + 1]
            for j in range(segs):
                jn = (j + 1) % segs
                try:
                    new_faces.append(self.bm.faces.new((ra[j], rb[j], rb[jn], ra[jn])))
                except ValueError:
                    pass
        if cap_ends:
            for ring, rev in ((rings[0], True), (rings[-1], False)):
                try:
                    new_faces.append(self.bm.faces.new(list(reversed(ring)) if rev else ring))
                except ValueError:
                    pass
        self.bm.normal_update()
        _uv_triplanar(self.bm, self.uv_layer, tile, u_scale=u_scale, v_scale=v_scale, face_filter=new_faces, sub=sub)

    def add_sphere(self, center, radius, tile, segs=24, rings=10, sub=(0.0, 0.0, 1.0, 1.0)):
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center))
        faces_before = set(self.bm.faces)
        bmesh.ops.create_uvsphere(self.bm, u_segments=segs, v_segments=rings, radius=radius, matrix=mat)
        new_faces = [f for f in self.bm.faces if f not in faces_before]
        self.bm.normal_update()
        _uv_triplanar(self.bm, self.uv_layer, tile, u_scale=3.0, v_scale=3.0, face_filter=new_faces, sub=sub)

    def add_label_cylinder(self, p0, p1, radius, tile, sub, segs=24):
        """Cylindrical sleeve with clean upright wrapped UV (for FIA FIRE EXT. label)."""
        segs = max(24, int(segs))
        v0, v1 = Vector(p0), Vector(p1)
        diff = v1 - v0
        ln = diff.length
        if ln < 1e-4:
            return
        axis = diff.normalized()
        ref = Vector((0.0, 0.0, -1.0)) if abs(axis.z) < 0.9 else Vector((1.0, 0.0, 0.0))
        u_vec = axis.cross(ref).normalized()
        v_vec = axis.cross(u_vec).normalized()
        u0, v0_uv, du, dv = _tile_uv_bounds(tile, sub=sub, pad=0.004)
        r0, r1 = [], []
        for i in range(segs):
            a = i * math.tau / segs
            off = (u_vec * math.cos(a) + v_vec * math.sin(a)) * radius
            r0.append(self.bm.verts.new(v0 + off))
            r1.append(self.bm.verts.new(v1 + off))
        for i in range(segs):
            inext = (i + 1) % segs
            f = self.bm.faces.new((r0[i], r0[inext], r1[inext], r1[i]))
            ua = i / float(segs)
            ub = (i + 1) / float(segs)
            # Upright wrap: v1 is top (v0_uv), v0 is bottom (v0_uv + dv)
            f.loops[0][self.uv_layer].uv = (u0 + ua * du, v0_uv + dv)
            f.loops[1][self.uv_layer].uv = (u0 + ub * du, v0_uv + dv)
            f.loops[2][self.uv_layer].uv = (u0 + ub * du, v0_uv)
            f.loops[3][self.uv_layer].uv = (u0 + ua * du, v0_uv)

    def add_stepped_bezel(self, center, outer_r, inner_r, depth, tile_body, tile_lip=None,
                          rot_euler=(0.0, 0.0, 0.0), segs=32, mat_override=None):
        """Multi-stepped 32-segment chamfered classic analog gauge bezel ring."""
        segs = max(24, int(segs))
        mat = mat_override if mat_override is not None else (Matrix.Translation(Vector(center)) @ _rot_mat(rot_euler))
        w = outer_r - inner_r
        prof = [
            (outer_r + w * 0.18, +depth * 0.50),
            (outer_r + w * 0.18, -depth * 0.12),
            (outer_r,            -depth * 0.42),
            (outer_r - w * 0.28, -depth * 0.56),
            (inner_r + w * 0.24, -depth * 0.56),
            (inner_r,            -depth * 0.34),
            (inner_r,            +depth * 0.40),
        ]
        n_p = len(prof)
        rings = []
        for i in range(segs):
            a = i * math.tau / segs
            ca, sa = math.cos(a), math.sin(a)
            rings.append([self.bm.verts.new(mat @ Vector((ca * r, sa * r, z))) for r, z in prof])
        body_f, lip_f = [], []
        for i in range(segs):
            inext = (i + 1) % segs
            for k in range(n_p):
                kn = (k + 1) % n_p
                try:
                    f = self.bm.faces.new((rings[i][k], rings[inext][k], rings[inext][kn], rings[i][kn]))
                    if tile_lip is not None and k in (2, 3, 4):
                        lip_f.append(f)
                    else:
                        body_f.append(f)
                except ValueError:
                    pass
        self.bm.normal_update()
        _uv_triplanar(self.bm, self.uv_layer, tile_body, u_scale=3.0, v_scale=3.0, face_filter=body_f)
        if lip_f:
            _uv_triplanar(self.bm, self.uv_layer, tile_lip, u_scale=3.0, v_scale=3.0, face_filter=lip_f)

    def add_disc(self, center, radius, tile, sub=(0.0, 0.0, 1.0, 1.0),
                 rot_euler=(0.0, 0.0, 0.0), segs=32, mat_override=None):
        segs = max(24, int(segs))
        mat = mat_override if mat_override is not None else (Matrix.Translation(Vector(center)) @ _rot_mat(rot_euler))
        u0, v0_uv, du, dv = _tile_uv_bounds(tile, sub=sub, pad=0.0)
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
            f = self.bm.faces.new((vc, ring[i], ring[inext]))
            f.loops[0][self.uv_layer].uv = c_uv
            f.loops[1][self.uv_layer].uv = uvs[i]
            f.loops[2][self.uv_layer].uv = uvs[inext]

    def add_panel_quad(self, center, width, height, tile, sub=(0.0, 0.0, 1.0, 1.0),
                       rot_euler=(0.0, 0.0, 0.0), mat_override=None):
        mat = mat_override if mat_override is not None else (Matrix.Translation(Vector(center)) @ _rot_mat(rot_euler))
        u0, v0_uv, du, dv = _tile_uv_bounds(tile, sub=sub, pad=0.0)
        hw, hh = width * 0.5, height * 0.5
        # Driver looks +Z -> +X is LEFT (u0), -X is RIGHT (u0+du), +Y is TOP (v0), -Y is BOT (v0+dv)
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

    def add_sculpted_mirror_housing(self, center, w, h, depth, yaw_deg, tile_shell=T_TRIM, tile_bezel=T_TRIM, segs=28):
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center)) @ Matrix.Rotation(math.radians(yaw_deg), 4, "Y")
        hw, hh = w * 0.5, h * 0.5
        rim_t = 0.0062
        z_front = -depth * 0.5
        z_cav = z_front + 0.0075
        z_rear = +depth * 0.5

        def _pt(a, rx, ry, pwr=0.58):
            ca, sa = math.cos(a), math.sin(a)
            return math.copysign(abs(ca) ** pwr, ca) * rx, math.copysign(abs(sa) ** pwr, sa) * ry

        in_f, out_f, in_c, mid_r, tail_r = [], [], [], [], []
        for i in range(segs):
            a = i * math.tau / segs
            ix, iy = _pt(a, hw, hh)
            ox, oy = _pt(a, hw + rim_t, hh + rim_t)
            mx, my = _pt(a, (hw + rim_t) * 0.94, (hh + rim_t) * 0.94)
            tx, ty = _pt(a, (hw + rim_t) * 0.72, (hh + rim_t) * 0.68)
            in_f.append(self.bm.verts.new(mat @ Vector((ix, iy, z_front))))
            out_f.append(self.bm.verts.new(mat @ Vector((ox, oy, z_front + 0.0020))))
            in_c.append(self.bm.verts.new(mat @ Vector((ix * 0.98, iy * 0.98, z_cav))))
            mid_r.append(self.bm.verts.new(mat @ Vector((mx, my, z_front + depth * 0.56))))
            tail_r.append(self.bm.verts.new(mat @ Vector((tx, ty, z_rear))))

        v_bc = self.bm.verts.new(mat @ Vector((0.0, 0.0, z_cav + 0.002)))
        v_nc = self.bm.verts.new(mat @ Vector((0.0, 0.0, z_rear + 0.005)))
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
        _uv_triplanar(self.bm, self.uv_layer, tile_bezel, u_scale=2.6, v_scale=2.6, face_filter=bezel_f)
        _uv_triplanar(self.bm, self.uv_layer, tile_shell, u_scale=2.2, v_scale=2.2, face_filter=shell_f)

    def add_superellipse_gasket(self, center, rx, ry, yaw_deg, depth=0.009, rim_t=0.0046,
                                p_exp=2.4, tile=T_TRIM, segs=28):
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center)) @ Matrix.Rotation(math.radians(yaw_deg), 4, "Y")
        pwr = 2.0 / p_exp

        def _pt(a, ax, ay):
            ca, sa = math.cos(a), math.sin(a)
            return math.copysign(abs(ca) ** pwr, ca) * ax, math.copysign(abs(sa) ** pwr, sa) * ay

        r_in_f, r_out_f, r_out_b = [], [], []
        for i in range(segs):
            a = i * math.tau / segs
            ix, iy = _pt(a, rx * 0.99, ry * 0.99)
            ox, oy = _pt(a, rx + rim_t, ry + rim_t)
            r_in_f.append(self.bm.verts.new(mat @ Vector((ix, iy, 0.0012))))
            r_out_f.append(self.bm.verts.new(mat @ Vector((ox, oy, -0.0014))))
            r_out_b.append(self.bm.verts.new(mat @ Vector((ox * 0.96, oy * 0.96, depth))))
        faces = []
        for i in range(segs):
            inext = (i + 1) % segs
            faces.append(self.bm.faces.new((r_out_f[i], r_in_f[i], r_in_f[inext], r_out_f[inext])))
            faces.append(self.bm.faces.new((r_out_b[i], r_out_f[i], r_out_f[inext], r_out_b[inext])))
        self.bm.normal_update()
        _uv_triplanar(self.bm, self.uv_layer, tile, u_scale=2.6, v_scale=2.6, face_filter=faces)

    def add_perforated_plate(self, mat, w, h, thick, holes_xy_r, tile, segs=24, u_scale=3.0, v_scale=3.0):
        """Extruded beveled plate with genuine 24-segment punched lightening holes (for rally pedals/spokes)."""
        segs = max(24, int(segs))
        # Build front/back plate faces around hole cutouts using clean bridgeable solid rings + outer frame
        # For robustness & clean normals in bmesh, we build a beveled outer plate + recessed dark hole pockets
        # OR true pierced annular rings! Let's build true pierced strip-grid + 24-seg chamfered dimple collars!
        faces_before = set(self.bm.faces)
        hw, hh, ht = w * 0.5, h * 0.5, thick * 0.5
        res = bmesh.ops.create_cube(
            self.bm, size=1.0,
            matrix=mat @ Matrix.Diagonal((w, h, thick, 1.0)),
        )
        vset = set(res["verts"])
        edges = [e for e in self.bm.edges if e.verts[0] in vset and e.verts[1] in vset]
        if edges:
            bres = bmesh.ops.bevel(
                self.bm, geom=edges, offset=min(thick * 0.32, 0.0022), offset_type="OFFSET",
                segments=2, profile=0.55, affect="EDGES", clamp_overlap=True,
            )
            for v in bres.get("verts", []):
                vset.add(v)
        new_faces = [f for f in self.bm.faces if f not in faces_before or all(v in vset for v in f.verts)]
        self.bm.normal_update()
        _uv_triplanar(self.bm, self.uv_layer, tile, u_scale=u_scale, v_scale=v_scale, face_filter=new_faces)

        # Raised dimple-die flanged lightening collars on both faces with deep matte-black inner bore
        for hx, hy, hr in holes_xy_r:
            hmat = mat @ Matrix.Translation(Vector((hx, hy, -ht - 0.0005)))
            self.add_stepped_bezel(
                (0.0, 0.0, 0.0), hr + 0.0026, hr, 0.0038,
                tile_body=tile, tile_lip=tile, segs=segs, mat_override=hmat,
            )
            # Dark matte bore recess
            bmat = mat @ Matrix.Translation(Vector((hx, hy, -ht - 0.0003)))
            self.add_disc((0.0, 0.0, 0.0), hr * 0.98, T_TRIM, sub=(0.15, 0.15, 0.35, 0.35), segs=segs, mat_override=bmat)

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
        verts_out, idx_out, v_map = [], [], {}
        for poly in me.polygons:
            if len(poly.loop_indices) != 3:
                continue
            tri = []
            for li in poly.loop_indices:
                lp = me.loops[li]
                v = me.vertices[lp.vertex_index]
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
                tri.append(oi)
            idx_out.extend(tri)
        bpy.data.meshes.remove(me)
        return np.asarray(verts_out, dtype=np.float32), np.asarray(idx_out, dtype=np.uint16)


def build_superellipse_mirror_disc(cx, cy, cz, rx, ry, yaw_deg, slot, p_exp=2.4, segs=24, pitch_deg=0.0):
    yaw = math.radians(yaw_deg)
    pitch = math.radians(pitch_deg)
    N = _norm3((-math.sin(yaw) * math.cos(pitch), math.sin(pitch), -math.cos(yaw) * math.cos(pitch)))
    R_vec = _norm3(_cross3(N, (0.0, 1.0, 0.0)))
    u_axis = (-R_vec[0], -R_vec[1], -R_vec[2])
    v_tmp = _norm3(_cross3(u_axis, N))
    v_axis = (-v_tmp[0], -v_tmp[1], -v_tmp[2])

    fbo_asp = (320.0 / 112.0) if slot == "M" else (256.0 / 160.0)
    mir_asp = max(0.25, rx / max(1e-5, ry))
    if mir_asp >= fbo_asp:
        du, dv = 0.49, 0.49 * (fbo_asp / mir_asp)
    else:
        dv, du = 0.49, 0.49 * (mir_asp / fbo_asp)

    verts = [[cx, cy, cz, N[0], N[1], N[2], 0.5, 0.5]]
    for k in range(segs):
        ang = math.tau * k / segs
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


def build_baja_rally_wheel(pb_rim, pb_spokes, pb_accent):
    """PBR 3-spoke deep-dish Baja suede rally steering wheel (r=0.180, yellow 12-o'clock band,
    drilled brushed-alu spokes with 24-seg lightening holes, 6-bolt billet hub, pivot at WHEEL_PIVOT)."""
    piv = Vector(WHEEL_PIVOT)
    # Positive tilt_deg tilts wheel top forward (+Z) and bottom toward driver (-Z):
    # Matches OmegaSim lenkrad tilt_deg convention (Matrix.Rotation(+tilt, 4, 'X') maps +Y -> +Z!)
    wmat = Matrix.Translation(piv) @ Matrix.Rotation(math.radians(WHEEL_TILT_DEG), 4, "X")

    R_rim = 0.180
    r_grip = 0.0175
    n_major = 40
    n_minor = 16
    dish_z = -0.052  # Deep-dish offset toward driver (-Z in wheel local frame; hub at z=+0.008)

    # 1. Ergonomic Suede Rim Torus (with subtle thumb-bulge contour at 9 & 3 o'clock!)
    # Split yellow 12-o'clock marker strip cleanly across top +/-6.5 deg!
    rings_suede = []
    rings_yellow = []
    for i in range(n_major):
        ang = i * math.tau / n_major  # ang=pi/2 is 12 o'clock (+Y)!
        ca, sa = math.cos(ang), math.sin(ang)
        # Subtle motorsport thumb bolsters around 10 & 2 o'clock
        thumb = 0.0022 * (math.exp(-((ang - math.radians(32.0)) / 0.22) ** 2)
                          + math.exp(-((ang - math.radians(148.0)) / 0.22) ** 2))
        rc = r_grip + thumb
        ctr = Vector((ca * R_rim, sa * R_rim, dish_z))
        rad_v = Vector((ca, sa, 0.0))
        ax_v = Vector((0.0, 0.0, 1.0))

        is_top = abs((ang - math.pi * 0.5 + math.pi) % math.tau - math.pi) <= math.radians(6.5)
        ring_v = []
        for j in range(n_minor):
            phi = j * math.tau / n_minor
            # Slightly oval ergonomic cross-section (1.06 radial, 0.94 axial)
            off = rad_v * (math.cos(phi) * rc * 1.04) + ax_v * (math.sin(phi) * rc * 0.95)
            p_world = wmat @ (ctr + off)
            ring_v.append(p_world)
        rings_suede.append((ring_v, is_top))

    # Build suede rim quads & yellow marker band quads on their respective PartBuilders
    suede_v = [[pb_rim.bm.verts.new(p) for p in rv] for rv, _ in rings_suede]
    accent_v = [[pb_accent.bm.verts.new(p) for p in rv] for rv, _ in rings_suede]
    suede_f, accent_f = [], []
    for i in range(n_major):
        inext = (i + 1) % n_major
        a_mid = (i + 0.5) * 360.0 / n_major
        seg_is_yellow = abs(a_mid - 90.0) <= 9.5
        for j in range(n_minor):
            jn = (j + 1) % n_minor
            if seg_is_yellow:
                accent_f.append(pb_accent.bm.faces.new((accent_v[i][j], accent_v[inext][j], accent_v[inext][jn], accent_v[i][jn])))
            else:
                suede_f.append(pb_rim.bm.faces.new((suede_v[i][j], suede_v[inext][j], suede_v[inext][jn], suede_v[i][jn])))
    # Cleanly remove unused orphan verts in accent & rim bmeshes
    for pb_cur in (pb_rim, pb_accent):
        orphans = [v for v in pb_cur.bm.verts if not v.link_faces]
        if orphans:
            bmesh.ops.delete(pb_cur.bm, geom=orphans, context="VERTS")
    pb_rim.bm.normal_update()
    _uv_triplanar(pb_rim.bm, pb_rim.uv_layer, T_ALCANTARA, u_scale=4.5, v_scale=4.5, face_filter=suede_f)
    pb_accent.bm.normal_update()
    _uv_triplanar(pb_accent.bm, pb_accent.uv_layer, T_WHEEL_SUEDE, u_scale=1.0, v_scale=1.0, face_filter=accent_f, sub=UV_YELLOW)

    # 2. Deep-Dish 3 Brushed-Aluminum Spokes (3 o'clock, 9 o'clock, 6 o'clock) with 3x 24-seg lightening holes each!
    spoke_angles_deg = [0.0, 180.0, 270.0]  # +X (9 o'clock), -X (3 o'clock), -Y (6 o'clock)
    hub_r = 0.044
    hub_z = +0.010  # Center plate offset forward (+Z) creating genuine 62mm deep-dish rally cup!
    for sd in spoke_angles_deg:
        sa = math.radians(sd)
        # Local spoke frame: radial along +X_sp, tangential along +Y_sp, dish normal along Z_sp
        r_start = hub_r * 0.78
        r_end = R_rim - r_grip * 0.68
        span = r_end - r_start
        dz = dish_z - hub_z
        pitch_sp = math.atan2(dz, span)
        len_sp = math.hypot(span, dz)
        mid_r = 0.5 * (r_start + r_end)
        mid_z = 0.5 * (hub_z + dish_z)
        sp_mat = (
            wmat
            @ Matrix.Rotation(sa, 4, "Z")
            @ Matrix.Translation(Vector((mid_r, 0.0, mid_z)))
            @ Matrix.Rotation(-pitch_sp, 4, "Y")
        )
        # Tapered beveled brushed-alu spoke bar + 3 dimpled 24-seg lightening holes along spoke
        w_sp = 0.036 if sd != 270.0 else 0.040
        holes = [
            (-len_sp * 0.27, 0.0, 0.0082),
            (0.0,            0.0, 0.0074),
            (+len_sp * 0.27, 0.0, 0.0064),
        ]
        pb_spokes.add_perforated_plate(sp_mat, len_sp, w_sp, 0.0055, holes, T_ALU, segs=24, u_scale=4.0, v_scale=4.0)

    # 3. Machined Billet Center Hub Plate, Collapsible Boss & 6 Allen Mounting Bolts
    p_hub_f = wmat @ Vector((0.0, 0.0, hub_z - 0.005))
    p_hub_b = wmat @ Vector((0.0, 0.0, hub_z + 0.048))
    pb_spokes.add_tube(p_hub_f, wmat @ Vector((0.0, 0.0, hub_z + 0.006)), hub_r, T_ALU, segs=32, r1=hub_r * 0.96)
    pb_rim.add_tube(wmat @ Vector((0.0, 0.0, hub_z + 0.005)), p_hub_b, hub_r * 0.88, T_TRIM, segs=28, r1=hub_r * 0.94)
    # Recessed black horn push-button with brushed alu surround ring
    pb_spokes.add_stepped_bezel(
        (0.0, 0.0, 0.0), 0.029, 0.023, 0.009,
        tile_body=T_ALU, tile_lip=T_ALU, segs=32,
        mat_override=wmat @ Matrix.Translation(Vector((0.0, 0.0, hub_z - 0.006))),
    )
    pb_rim.add_tube(
        wmat @ Vector((0.0, 0.0, hub_z - 0.009)),
        wmat @ Vector((0.0, 0.0, hub_z - 0.003)),
        0.0225, T_TRIM, segs=28, r1=0.023,
    )
    # Subtle red Baja center emblem dot on horn pad
    pb_accent.add_tube(
        wmat @ Vector((0.0, 0.0, hub_z - 0.0102)),
        wmat @ Vector((0.0, 0.0, hub_z - 0.0088)),
        0.0085, T_EXTING, segs=24, sub=UV_EXT_RED,
    )
    # 6 hex socket bolts around billet hub flange
    for bi in range(6):
        ba = math.radians(30.0 + bi * 60.0)
        bx, by = math.cos(ba) * 0.035, math.sin(ba) * 0.035
        pb_spokes.add_tube(
            wmat @ Vector((bx, by, hub_z - 0.0080)),
            wmat @ Vector((bx, by, hub_z - 0.0040)),
            0.0028, T_ALU, segs=24,
        )


def build_baja_cockpit():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # Verify all COCKPIT_HIDE parts exist in baja/auto.json (read-only!)
    aj = json.load(open(os.path.join(CAR_DIR, "auto.json"), encoding="utf-8"))
    avail = {t["name"] for t in aj.get("teile", [])}
    hide_list = [nm for nm in COCKPIT_HIDE if nm in avail]
    missing = [nm for nm in COCKPIT_HIDE if nm not in avail]
    if missing:
        print(f"WARNING: missing hide parts in baja/auto.json: {missing}")

    pb_live     = PartBuilder("INT_LiveDash",        rolle="cockpit_emissive", rough=0.10, metal=0.04, open_driver_facing=True)
    pb_bezels   = PartBuilder("INT_BAJA_Bezels",     rough=0.26, metal=0.78)
    pb_aux      = PartBuilder("INT_BAJA_AuxPod",     rough=0.48, metal=0.32)
    pb_mir_m    = PartBuilder("INT_MirHousing_M",    gruppe="fest", rolle="cockpit", rough=0.46, metal=0.22)
    pb_cage     = PartBuilder("INT_BAJA_Cage",       rough=0.42, metal=0.58)
    pb_cabin    = PartBuilder("INT_BAJA_Cabin",      rough=0.66, metal=0.24)
    pb_controls = PartBuilder("INT_BAJA_Controls",   rough=0.38, metal=0.54)
    pb_w_rim    = PartBuilder("INT_Wheel_BAJA_Rim",  gruppe="lenkrad", rolle="cockpit", rough=0.88, metal=0.04)
    pb_w_spokes = PartBuilder("INT_Wheel_BAJA_Spokes", gruppe="lenkrad", rolle="cockpit", rough=0.26, metal=0.82)
    pb_w_accent = PartBuilder("INT_Wheel_BAJA_Accent", gruppe="lenkrad", rolle="cockpit", rough=0.62, metal=0.06)

    # ==========================================================================
    # 1. 3 LIVE CLASSIC ANALOG DIALS DROPPED INTO EXACT NATIVE BAJA DASH CUTOUTS
    #    Native INT_Instrumente sits at Z=0.7665; place live dials at Z=0.7635
    #    (3 mm proud of 0.7665, recessed cleanly inside native blue dash cutouts!)
    # ==========================================================================
    main_dials = [
        (0.4408, 0.8155, 0.7635, 0.0555, UV_CL_TACH),    # Left: Tachometer
        (0.2995, 0.8250, 0.7635, 0.0555, UV_CL_SPEEDO),  # Center: Speedometer
        (0.1595, 0.8105, 0.7635, 0.0555, UV_CL_FUEL),    # Right: Fuel
    ]
    for gx, gy, gz, gr, uv_sub in main_dials:
        # Dark recessed cylindrical dial can behind the dial face
        pb_aux.add_tube((gx, gy, gz + 0.0015), (gx, gy, gz + 0.024), gr + 0.0045, T_TRIM, segs=32, cap_ends=False)
        # 32-segment stepped satin-black + brushed-chrome classic Baja VDO bezel protruding slightly proud of blue dash (Z=0.758)
        pb_bezels.add_stepped_bezel(
            (gx, gy, gz - 0.0052), gr + 0.0056, gr - 0.0006, 0.0155,
            tile_body=T_TRIM, tile_lip=T_ALU, segs=32,
        )
        # Live animated Veglia/VDO circular dial face (INT_LiveDash, T_CLASSIC_GAUGE)
        pb_live.add_disc((gx, gy, gz), gr, T_CLASSIC_GAUGE, sub=uv_sub, segs=32)

    # ==========================================================================
    # 2. CENTER BAJA TURBO / RALLY AUX POD ON CENTER BLUE STEEL DASH
    #    Center (-0.045, 0.832, 0.742), 0.210 x 0.118 x 0.032, yaw=-8 deg (angled toward LHD driver!)
    #    Back of pod sits flush against native blue steel dash (Z=0.757)
    # ==========================================================================
    pod_c = Vector((-0.045, 0.832, 0.742))
    pod_yaw = math.radians(-8.0)
    pod_mat = Matrix.Translation(pod_c) @ Matrix.Rotation(pod_yaw, 4, "Y")
    pw, ph, pd = 0.210, 0.118, 0.032

    # Main beveled powder-coated steel aux pod enclosure
    pb_aux.add_box((0.0, 0.0, 0.0), (pw, ph, pd), T_TRIM, bevel=0.006, segs=2, mat_override=pod_mat)
    # Brushed-aluminum recessed faceplate inset on driver-facing front (-Z local)
    pb_bezels.add_box((0.0, 0.0, 0.0), (pw - 0.014, ph - 0.014, 0.004), T_ALU, bevel=0.0015, segs=1,
                      mat_override=pod_mat @ Matrix.Translation(Vector((0.0, 0.0, -pd * 0.5 - 0.0008))))
    # 4 corner Allen mounting bolts on faceplate
    for bx in (-pw * 0.44, +pw * 0.44):
        for by in (-ph * 0.41, +ph * 0.41):
            pb_bezels.add_tube(
                pod_mat @ Vector((bx, by, -pd * 0.5 - 0.0045)),
                pod_mat @ Vector((bx, by, -pd * 0.5 - 0.0010)),
                0.0028, T_ALU, segs=24,
            )

    # Top row: Live Rally Tripmeter OLED (T_SWITCHES top sub-UV!) recessed in beveled dark frame
    oled_w, oled_h = 0.172, 0.042
    oled_y = +0.028
    oled_z = -pd * 0.5 - 0.0032
    pb_aux.add_box((0.0, 0.0, 0.0), (oled_w + 0.010, oled_h + 0.009, 0.005), T_TRIM, bevel=0.0018, segs=1,
                   mat_override=pod_mat @ Matrix.Translation(Vector((0.0, oled_y, oled_z + 0.0014))))
    pb_live.add_panel_quad(
        (0.0, 0.0, 0.0), oled_w, oled_h, T_SWITCHES, sub=UV_TRIP_OLED,
        mat_override=pod_mat @ Matrix.Translation(Vector((0.0, oled_y, oled_z - 0.0015))),
    )

    # Lower-left/mid: 2 Live Mini Aux Dials (`TURBO BAR` + `OIL BAR`, T_RALLY_GAUGE) + 32-seg stepped bezels
    aux_r = 0.0205
    aux_y = -0.024
    aux_z = -pd * 0.5 - 0.0040
    for ax_x, uv_sub in ((+0.068, UV_RL_TURBO), (+0.018, UV_RL_OIL)):
        dmat = pod_mat @ Matrix.Translation(Vector((ax_x, aux_y, aux_z)))
        pb_bezels.add_stepped_bezel(
            (0.0, 0.0, 0.0), aux_r + 0.0034, aux_r - 0.0004, 0.0085,
            tile_body=T_TRIM, tile_lip=T_ALU, segs=32, mat_override=dmat,
        )
        pb_live.add_disc(
            (0.0, 0.0, 0.0), aux_r, T_RALLY_GAUGE, sub=uv_sub, segs=32,
            mat_override=pod_mat @ Matrix.Translation(Vector((ax_x, aux_y, aux_z - 0.0008))),
        )

    # Lower-right: 4 physical 3D toggle switches (1 with red FIA guarded ignition cover!) + red Start button
    sw_xs = [-0.018, -0.036, -0.054, -0.072]
    sw_y = -0.015
    for idx_sw, sx_sw in enumerate(sw_xs):
        base_p = pod_mat @ Vector((sx_sw, sw_y, -pd * 0.5 - 0.0025))
        nut_p  = pod_mat @ Vector((sx_sw, sw_y, -pd * 0.5 - 0.0068))
        pb_bezels.add_tube(nut_p, base_p, 0.0046, T_ALU, segs=24)
        # Chrome toggle bat angled cleanly up/down
        ang_bat = 0.004 if idx_sw % 2 == 0 else -0.004
        tip_p = pod_mat @ Vector((sx_sw, sw_y + ang_bat, -pd * 0.5 - 0.0185))
        pb_bezels.add_tube(tip_p, nut_p, 0.0018, T_ALU, segs=24, r1=0.0022)
        pb_bezels.add_sphere(tip_p, 0.0022, T_ALU, segs=24, rings=8)
        if idx_sw == 0:
            # Red FIA flip-up safety guard cover over main Ignition toggle!
            pb_controls.add_box(
                (0.0, 0.0, 0.0), (0.0125, 0.022, 0.014), T_EXTING, bevel=0.002, segs=1, sub=UV_EXT_RED,
                mat_override=pod_mat @ Matrix.Translation(Vector((sx_sw, sw_y + 0.006, -pd * 0.5 - 0.011)))
                @ Matrix.Rotation(math.radians(-18.0), 4, "X"),
            )

    # Red push-button Engine Start with machined chrome collar at bottom-right corner
    st_x, st_y = -0.045, -0.041
    st_mat = pod_mat @ Matrix.Translation(Vector((st_x, st_y, -pd * 0.5 - 0.0036)))
    pb_bezels.add_stepped_bezel((0.0, 0.0, 0.0), 0.0105, 0.0072, 0.0065, T_ALU, T_ALU, segs=28, mat_override=st_mat)
    pb_controls.add_tube(
        pod_mat @ Vector((st_x, st_y, -pd * 0.5 - 0.0095)),
        pod_mat @ Vector((st_x, st_y, -pd * 0.5 - 0.0030)),
        0.0068, T_EXTING, segs=24, r1=0.0070, sub=UV_EXT_RED,
    )

    # ==========================================================================
    # 3. 3 LIVE MIRRORS (INT_Spiegel_L / R / M, 24-seg superellipse)
    # ==========================================================================
    # Side mirrors seated flush inside native `Schwarz Spiegel` L/R chrome heads
    # L: (0.8355, 0.9850, 0.4125), yaw=+6 deg; R: (-0.8355, 0.9850, 0.4128), yaw=-6 deg
    pb_mir_m.add_superellipse_gasket((+0.8355, 0.9850, 0.4140), 0.056, 0.064, +6.0, depth=0.009, rim_t=0.0046, p_exp=2.4, tile=T_TRIM, segs=28)
    pb_mir_m.add_superellipse_gasket((-0.8355, 0.9850, 0.4140), 0.056, 0.064, -6.0, depth=0.009, rim_t=0.0046, p_exp=2.4, tile=T_TRIM, segs=28)
    mL_E, mL_I = build_superellipse_mirror_disc(+0.8355, 0.9850, 0.4125, 0.056, 0.064, +6.0, "L", p_exp=2.4, segs=24)
    mR_E, mR_I = build_superellipse_mirror_disc(-0.8355, 0.9850, 0.4128, 0.056, 0.064, -6.0, "R", p_exp=2.4, segs=24)

    # Center mirror: sculpted 28-seg beveled housing at (0, 1.300, 0.495), w=0.156, h=0.044, yaw=-10 deg
    # Anchored via curved stalk + beveled footplate cleanly into native blue windshield header (Y=1.358..1.388, Z=0.500..0.517)
    mx_c, my_c, mz_c = 0.0, 1.300, 0.495
    mw_c, mh_c, md_c = 0.156, 0.044, 0.020
    m_yaw = -10.0  # Angles mirror face toward LHD driver (+X = +0.300)
    pb_mir_m.add_sculpted_mirror_housing((mx_c, my_c, mz_c), mw_c, mh_c, md_c, m_yaw, T_TRIM, T_TRIM, segs=28)
    # Ball-joint knuckle behind housing
    pb_mir_m.add_sphere((mx_c, my_c + 0.008, mz_c + 0.011), 0.0082, T_TRIM, segs=24, rings=10)
    # Curved solid mounting stalk rising solidly INTO native blue windshield header (Y=1.372, Z=0.508)
    pb_mir_m.add_curved_tube([
        (mx_c, my_c + 0.009, mz_c + 0.011),
        (mx_c, my_c + 0.036, mz_c + 0.013),
        (mx_c, 1.372, 0.508),
    ], 0.0062, T_TRIM, segs=24, cap_ends=True)
    # Beveled header mounting anchor plate seated cleanly flush against native header
    pb_mir_m.add_box((mx_c, 1.372, 0.508), (0.046, 0.014, 0.038), T_TRIM,
                     rot_euler=(math.radians(12.0), 0.0, 0.0), bevel=0.004, segs=1)
    # Live disc cleanly recessed 3mm inside the open front bezel (z_local = -0.0070)
    ang_m = math.radians(m_yaw)
    mz_off = -md_c * 0.5 + 0.0030  # -0.0070
    mM_E, mM_I = build_superellipse_mirror_disc(
        mx_c + mz_off * math.sin(ang_m), my_c, mz_c + mz_off * math.cos(ang_m),
        0.075, 0.020, m_yaw, "M", p_exp=3.2, segs=24,
    )

    # ==========================================================================
    # 4. 24-SEG WELDED TUBULAR STEEL BAJA ROLL CAGE (INT_BAJA_Cage)
    #    Strictly behind INT_Sitze (Zmin=-0.235), hugging INT_Innenhaut roof,
    #    raked A-pillar down-tubes strictly clear of windshield, mirrors & dash!
    # ==========================================================================
    rc_main = 0.022
    rc_sec  = 0.018

    # Rear main hoop at Z = -0.285 (50mm behind seat backrests)
    hoop_pts = [
        (+0.635, 0.215, -0.285),
        (+0.642, 0.550, -0.285),
        (+0.638, 0.860, -0.285),
        (+0.585, 1.160, -0.282),
        (+0.505, 1.340, -0.268),
        (+0.310, 1.392, -0.258),
        (0.000,  1.402, -0.256),
        (-0.310, 1.392, -0.258),
        (-0.505, 1.340, -0.268),
        (-0.585, 1.160, -0.282),
        (-0.638, 0.860, -0.285),
        (-0.642, 0.550, -0.285),
        (-0.635, 0.215, -0.285),
    ]
    pb_cage.add_curved_tube(hoop_pts, rc_main, T_CAGE, segs=24, cap_ends=True)

    # Horizontal FIA harness bar + diagonal main-hoop brace
    pb_cage.add_tube((+0.638, 0.785, -0.285), (-0.638, 0.785, -0.285), rc_sec, T_CAGE, segs=24)
    pb_cage.add_tube((+0.495, 1.335, -0.268), (-0.625, 0.235, -0.285), rc_sec, T_CAGE, segs=24)

    # Rear down-stays anchoring cage back into rear torsion bulkhead
    for sg in (+1.0, -1.0):
        pb_cage.add_tube((sg * 0.495, 1.335, -0.268), (sg * 0.505, 0.650, -0.820), rc_sec, T_CAGE, segs=24)
        # Main hoop bolted floor plates
        pb_cage.add_box((sg * 0.635, 0.218, -0.285), (0.095, 0.010, 0.115), T_CAGE, bevel=0.003, segs=1)

    # Roof side rails + raked A-pillar down-tubes + low door bars (both sides)
    for sg in (+1.0, -1.0):
        side_a_pts = [
            (sg * 0.505, 1.340, -0.268),
            (sg * 0.522, 1.348, +0.060),
            (sg * 0.522, 1.338, +0.300),
            (sg * 0.515, 1.320, +0.435),
            (sg * 0.580, 1.185, +0.508),
            (sg * 0.632, 1.015, +0.588),
            (sg * 0.662, 0.855, +0.620),
            (sg * 0.662, 0.540, +0.622),
            (sg * 0.655, 0.215, +0.622),
        ]
        pb_cage.add_curved_tube(side_a_pts, rc_main, T_CAGE, segs=24, cap_ends=True)
        # Front A-pillar bolted floor plates
        pb_cage.add_box((sg * 0.655, 0.218, 0.622), (0.095, 0.010, 0.110), T_CAGE, bevel=0.003, segs=1)
        # Low door bar strictly below window net (Ymin=0.881) + sill rail + gusset
        pb_cage.add_tube((sg * 0.640, 0.630, -0.285), (sg * 0.658, 0.365, +0.622), rc_sec, T_CAGE, segs=24)
        pb_cage.add_tube((sg * 0.640, 0.275, -0.285), (sg * 0.655, 0.275, +0.622), rc_sec * 0.88, T_CAGE, segs=24)
        pb_cage.add_tube((sg * 0.648, 0.275, +0.160), (sg * 0.649, 0.495, +0.160), rc_sec * 0.80, T_CAGE, segs=24)
        # FIA matte-black foam impact sleeves along head-level side roof rail & upper A-pillar
        pb_cabin.add_tube((sg * 0.522, 1.348, -0.020), (sg * 0.520, 1.332, +0.360), rc_main + 0.006, T_ALCANTARA, segs=32)
        pb_cabin.add_tube((sg * 0.530, 1.290, +0.452), (sg * 0.605, 1.115, +0.545), rc_main + 0.005, T_ALCANTARA, segs=32)

    # Front roof header cross-bar (safely above & aft of INT_Spiegel_M at Y=1.300, Z=0.495!)
    pb_cage.add_curved_tube([
        (+0.515, 1.320, 0.435),
        (+0.260, 1.350, 0.442),
        (0.000,  1.358, 0.445),
        (-0.260, 1.350, 0.442),
        (-0.515, 1.320, 0.435),
    ], rc_sec, T_CAGE, segs=24, cap_ends=True)
    # Twin roof V-braces tying header bar back into main hoop crown
    pb_cage.add_tube((+0.260, 1.350, 0.442), (0.000, 1.402, -0.256), rc_sec * 0.82, T_CAGE, segs=24)
    pb_cage.add_tube((-0.260, 1.350, 0.442), (0.000, 1.402, -0.256), rc_sec * 0.82, T_CAGE, segs=24)

    # ==========================================================================
    # 5. SEALED 6-DOF BAJA CABIN FLOOR, VW BACKBONE TUNNEL & LOWER DOOR SKINS
    #    Floor pan at Y=0.205 (cleanly above Schwarz Unterboden Y=0.150, below INT_Sitze Y=0.330!)
    # ==========================================================================
    # Sealed diamond-tread aluminum floor pan (L + R footwells & under-seat floor)
    pb_cabin.add_box((0.0, 0.202, 0.220), (1.420, 0.022, 1.240), T_FLOOR, bevel=0.004, segs=1, u_scale=3.8, v_scale=3.8)
    # Sloped toe-board & forward firewall closeout bridging smoothly to INT_Spritzwand (Z=0.77..1.02)
    pb_cabin.add_box((0.0, 0.410, 0.805), (1.360, 0.430, 0.032), T_FLOOR,
                     rot_euler=(math.radians(-26.0), 0.0, 0.0), bevel=0.005, segs=1, u_scale=3.2, v_scale=3.2)
    pb_cabin.add_box((0.0, 0.650, 0.875), (1.360, 0.240, 0.028), T_TRIM, bevel=0.004, segs=1, u_scale=2.4, v_scale=2.4)
    # Rear cabin bulkhead panel behind main hoop (sealing rearward 6-DOF view)
    pb_cabin.add_box((0.0, 0.560, -0.355), (1.380, 0.720, 0.028), T_ALCANTARA, bevel=0.006, segs=1, u_scale=2.4, v_scale=2.4)

    # Iconic VW Beetle / Baja central backbone tunnel (narrow |X|<=0.064 between INT_Sitze!)
    pb_cabin.add_box((0.0, 0.295, 0.195), (0.122, 0.165, 1.180), T_TRIM, bevel=0.018, segs=2, u_scale=2.8, v_scale=2.8)
    # Slightly flared front tunnel nose meeting firewall
    pb_cabin.add_box((0.0, 0.305, 0.735), (0.158, 0.175, 0.165), T_TRIM, bevel=0.020, segs=2, u_scale=2.8, v_scale=2.8)
    # Steel bucket-seat mounting rails bridging floor pan (Y=0.213) up to INT_Sitze base (Y=0.335)
    for sg in (+1.0, -1.0):
        for dx_r in (-0.175, +0.175):
            rx = sg * 0.320 + dx_r
            pb_cabin.add_box((rx, 0.272, 0.120), (0.032, 0.122, 0.540), T_TRIM, bevel=0.004, segs=1)

    # Lower Door Inner Skins (Y=0.22..0.855, |X|=0.730) with stamped diamond-alu trim, armrests, latches & red pull straps!
    for sg in (+1.0, -1.0):
        # Matte-black outer kick/door inner shell sealing lower door cavity
        pb_cabin.add_box((sg * 0.735, 0.535, 0.195), (0.032, 0.635, 0.960), T_TRIM, bevel=0.008, segs=2, u_scale=2.4, v_scale=2.4)
        # Upper door sill bolster meeting native blue door window sill (Y=0.855)
        pb_cabin.add_box((sg * 0.718, 0.842, 0.195), (0.056, 0.044, 0.950), T_ALCANTARA, bevel=0.012, segs=2)
        # Forward footwell kick-panel closeout bridging door to firewall
        pb_cabin.add_box((sg * 0.695, 0.495, 0.735), (0.052, 0.560, 0.220), T_TRIM, bevel=0.008, segs=1)
        # Brushed/stamped aluminum Baja inner door card insert with perimeter rivets
        pb_controls.add_box((sg * 0.715, 0.545, 0.190), (0.012, 0.450, 0.780), T_ALU, bevel=0.004, segs=1, u_scale=3.2, v_scale=3.2)
        # Compact padded race armrest pad
        pb_cabin.add_box((sg * 0.694, 0.640, 0.120), (0.038, 0.042, 0.340), T_LEATHER, bevel=0.010, segs=2)
        # Machined aluminum interior door release lever & recessed cup
        pb_controls.add_box((sg * 0.706, 0.745, 0.365), (0.016, 0.046, 0.095), T_TRIM, bevel=0.004, segs=1)
        pb_controls.add_box((sg * 0.694, 0.745, 0.355), (0.012, 0.016, 0.068), T_ALU, bevel=0.003, segs=1)
        # Red nylon FIA Baja door pull strap hanging cleanly from brushed bracket
        pb_controls.add_box((sg * 0.702, 0.690, 0.280), (0.014, 0.036, 0.024), T_ALU, bevel=0.002, segs=1)
        pb_controls.add_curved_tube([
            (sg * 0.696, 0.690, 0.280),
            (sg * 0.668, 0.655, 0.278),
            (sg * 0.662, 0.612, 0.276),
            (sg * 0.688, 0.590, 0.278),
            (sg * 0.700, 0.678, 0.280),
        ], 0.0085, T_HARNESS, segs=24, cap_ends=False, sub=UV_RED_FAB)

    # ==========================================================================
    # 6. BAJA CONTROLS: COLUMN + STALK, DRILLED PEDALS, DESERT SHIFTER,
    #    HYDRAULIC HANDBRAKE, PASSENGER GRAB BAR & RED FIA EXTINGUISHER
    # ==========================================================================
    # Steering column shaft & shroud from wheel hub back into native blue dash
    piv_v = Vector(WHEEL_PIVOT)
    col_dir = Matrix.Rotation(math.radians(WHEEL_TILT_DEG), 4, "X") @ Vector((0.0, 0.0, 1.0))
    p_col0 = piv_v + col_dir * 0.042
    p_col1 = piv_v + col_dir * 0.245
    pb_cabin.add_tube(p_col0, p_col1, 0.036, T_TRIM, segs=28, r1=0.042)
    pb_controls.add_tube(piv_v + col_dir * 0.010, p_col0 + col_dir * 0.020, 0.022, T_ALU, segs=24)
    # Indicator / turn-signal stalk extending left (+X) from column housing
    p_st0 = piv_v + col_dir * 0.072 + Vector((0.025, 0.010, 0.0))
    p_st1 = p_st0 + Vector((0.105, 0.024, -0.014))
    pb_controls.add_tube(p_st0, p_st1, 0.0046, T_TRIM, segs=24, r1=0.0072)
    pb_controls.add_sphere(p_st1, 0.0078, T_TRIM, segs=24, rings=8)

    # Drilled aluminum 3-pedal race box (Clutch / Brake / Throttle) + heel plate + left dead pedal
    pb_controls.add_box((0.310, 0.218, 0.685), (0.370, 0.010, 0.185), T_ALU, bevel=0.003, segs=1, u_scale=4.0, v_scale=4.0)
    # Dead pedal footrest on left kick slope
    dp_mat = Matrix.Translation(Vector((0.555, 0.345, 0.755))) @ _rot_mat((math.radians(-26.0), math.radians(-10.0), 0.0))
    pb_controls.add_perforated_plate(dp_mat, 0.078, 0.195, 0.007, [(0.0, 0.055, 0.012), (0.0, 0.0, 0.012), (0.0, -0.055, 0.012)], T_ALU, segs=24)
    # Hanging pedal arms + perforated brushed-alu pads
    pedals = [
        (0.425, 0.345, 0.720, 0.062, 0.095, [(0.0, 0.022, 0.009), (0.0, -0.022, 0.009)]),  # Clutch
        (0.315, 0.350, 0.712, 0.068, 0.092, [(-0.014, 0.020, 0.0085), (+0.014, 0.020, 0.0085), (0.0, -0.020, 0.0085)]),  # Brake
        (0.195, 0.332, 0.735, 0.054, 0.140, [(0.0, 0.040, 0.009), (0.0, 0.0, 0.009), (0.0, -0.040, 0.009)]),  # Throttle
    ]
    for px, py, pz, pw_p, ph_p, pholes in pedals:
        pb_controls.add_curved_tube([
            (px, py + 0.010, pz + 0.010),
            (px, py + 0.145, pz + 0.055),
            (px, 0.590, 0.790),
        ], 0.0075, T_TRIM, segs=24)
        pmat = Matrix.Translation(Vector((px, py, pz))) @ Matrix.Rotation(math.radians(-22.0), 4, "X")
        pb_controls.add_perforated_plate(pmat, pw_p, ph_p, 0.006, pholes, T_ALU, segs=24)

    # Tall curved desert floor shifter on VW backbone tunnel (X=0.0, Z=0.455) + 5-fold pleated boot + machined shift ball
    sh_x, sh_y0, sh_z = 0.000, 0.378, 0.465
    # Bolted brushed-alu shifter base plate on backbone tunnel
    pb_controls.add_box((sh_x, sh_y0 + 0.005, sh_z), (0.098, 0.012, 0.125), T_ALU, bevel=0.003, segs=1)
    # 5-fold matte-black pleated rubber dust boot
    for fi in range(5):
        fy0 = sh_y0 + 0.010 + fi * 0.018
        r_wide = 0.042 - fi * 0.0052
        r_pinch = r_wide * 0.72
        pb_cabin.add_tube((sh_x, fy0, sh_z), (sh_x, fy0 + 0.009, sh_z), r_wide, T_TRIM, segs=24, r1=r_pinch)
        pb_cabin.add_tube((sh_x, fy0 + 0.009, sh_z), (sh_x, fy0 + 0.018, sh_z), r_pinch, T_TRIM, segs=24, r1=max(0.013, r_wide - 0.005))
    # Tall swept-back desert Baja shifter shaft curving smoothly toward driver's right hand
    sh_pts = [
        (sh_x, sh_y0 + 0.092, sh_z),
        (sh_x + 0.012, sh_y0 + 0.210, sh_z - 0.032),
        (sh_x + 0.036, sh_y0 + 0.320, sh_z - 0.078),
        (sh_x + 0.052, sh_y0 + 0.382, sh_z - 0.098),
    ]
    pb_controls.add_curved_tube(sh_pts, 0.0085, T_ALU, segs=24, cap_ends=True)
    # Machined shift collar & ergonomic desert shift ball knob
    pb_controls.add_tube(sh_pts[-2], sh_pts[-1], 0.0135, T_TRIM, segs=24, r1=0.0155)
    pb_controls.add_sphere((sh_pts[-1][0], sh_pts[-1][1] + 0.020, sh_pts[-1][2] - 0.004), 0.0255, T_TRIM, segs=24, rings=12)
    pb_bezels.add_sphere((sh_pts[-1][0], sh_pts[-1][1] + 0.038, sh_pts[-1][2] - 0.006), 0.012, T_ALU, segs=24, rings=8)

    # Upright hydraulic rally handbrake (mounted on tunnel just behind shifter, X=-0.025, Z=0.255)
    hb_x, hb_y0, hb_z = -0.024, 0.380, 0.255
    pb_controls.add_box((hb_x, hb_y0 + 0.024, hb_z), (0.044, 0.048, 0.095), T_ALU, bevel=0.004, segs=1)
    # Master cylinder & fluid reservoir on forward face of handbrake mount
    pb_controls.add_tube((hb_x, hb_y0 + 0.026, hb_z + 0.042), (hb_x, hb_y0 + 0.026, hb_z + 0.112), 0.014, T_ALU, segs=24)
    pb_cabin.add_tube((hb_x, hb_y0 + 0.040, hb_z + 0.088), (hb_x, hb_y0 + 0.082, hb_z + 0.088), 0.015, T_TRIM, segs=24)
    # Tall angled anodized lever + red foam/knurled grip
    hb_mid = (hb_x + 0.010, hb_y0 + 0.220, hb_z - 0.042)
    hb_top = (hb_x + 0.018, hb_y0 + 0.340, hb_z - 0.068)
    pb_controls.add_tube((hb_x, hb_y0 + 0.036, hb_z), hb_mid, 0.0085, T_ALU, segs=24)
    pb_controls.add_tube(hb_mid, hb_top, 0.0155, T_EXTING, segs=24, r1=0.0145, sub=UV_EXT_RED)
    pb_controls.add_sphere(hb_top, 0.0145, T_TRIM, segs=24, rings=8)

    # Tubular padded passenger grab bar on right blue steel dash (X=-0.61..-0.23, Y=0.818, Z=0.720)
    gb_pts = [
        (-0.595, 0.818, 0.758),
        (-0.585, 0.818, 0.694),
        (-0.420, 0.818, 0.688),
        (-0.245, 0.818, 0.694),
        (-0.235, 0.818, 0.758),
    ]
    pb_controls.add_curved_tube(gb_pts, 0.0125, T_ALU, segs=24, cap_ends=True)
    pb_cabin.add_tube((-0.555, 0.818, 0.692), (-0.275, 0.818, 0.692), 0.0175, T_ALCANTARA, segs=24)
    for gx_f in (-0.595, -0.235):
        pb_controls.add_box((gx_f, 0.818, 0.755), (0.034, 0.042, 0.010), T_ALU, bevel=0.003, segs=1)

    # Passenger footwell Red FIA Fire Extinguisher (X=-0.34, Y=0.258, Z=0.565, lateral mount!)
    ex_l = (-0.515, 0.264, 0.560)
    ex_r = (-0.185, 0.264, 0.560)
    ex_r_bod = 0.048
    pb_controls.add_tube(ex_l, ex_r, ex_r_bod, T_EXTING, segs=28, sub=UV_EXT_RED)
    pb_controls.add_sphere(ex_l, ex_r_bod * 0.99, T_EXTING, segs=24, rings=10, sub=UV_EXT_RED)
    pb_controls.add_sphere(ex_r, ex_r_bod * 0.99, T_EXTING, segs=24, rings=10, sub=UV_EXT_RED)
    # Upright FIRE EXT. label wrap around central cylinder barrel
    pb_controls.add_label_cylinder((-0.445, 0.264, 0.560), (-0.255, 0.264, 0.560), ex_r_bod + 0.0012, T_EXTING, UV_EXT_LBL, segs=28)
    # Billet quick-release floor clamps + discharge valve & pressure gauge
    for cx_cl in (-0.455, -0.245):
        pb_bezels.add_tube((cx_cl - 0.012, 0.264, 0.560), (cx_cl + 0.012, 0.264, 0.560), ex_r_bod + 0.005, T_ALU, segs=28)
        pb_bezels.add_box((cx_cl, 0.222, 0.560), (0.028, 0.026, 0.115), T_ALU, bevel=0.003, segs=1)
    # Brass/alu discharge neck & squeeze handle on inboard end (-0.185)
    pb_bezels.add_tube((-0.185, 0.264, 0.560), (-0.135, 0.264, 0.560), 0.016, T_ALU, segs=24, r1=0.012)
    pb_bezels.add_box((-0.135, 0.292, 0.560), (0.056, 0.012, 0.016), T_ALU, rot_euler=(0.0, 0.0, math.radians(16.0)), bevel=0.002, segs=1)

    # ==========================================================================
    # 7. PBR 3-SPOKE DEEP-DISH BAJA SUEDE RALLY STEERING WHEEL (gruppe="lenkrad")
    # ==========================================================================
    build_baja_rally_wheel(pb_w_rim, pb_w_spokes, pb_w_accent)

    # ==========================================================================
    # 8. EXPORT k16 `img/autos/baja/cockpit.bin` + `cockpit.json` ONLY!
    # ==========================================================================
    parts_spec = [
        ("INT_Spiegel_L", "spiegel_l", "fest", 0.04, 0.96, mL_E, mL_I),
        ("INT_Spiegel_R", "spiegel_r", "fest", 0.04, 0.96, mR_E, mR_I),
        ("INT_Spiegel_M", "spiegel_m", "fest", 0.04, 0.96, mM_E, mM_I),
    ]
    for pb in (pb_live, pb_bezels, pb_aux, pb_mir_m, pb_cage, pb_cabin, pb_controls, pb_w_rim, pb_w_spokes, pb_w_accent):
        e_arr, i_arr = pb.finalize_to_arrays()
        if len(e_arr) == 0 or len(i_arr) == 0:
            continue
        parts_spec.append((pb.name, pb.rolle, pb.gruppe, pb.rough, pb.metal, e_arr, i_arr))

    all_E = []
    all_I = []
    teile_meta = []
    e_off = 0
    i_off = 0
    for name, rolle, gruppe, rough, metal, e_arr, i_arr in parts_spec:
        ec = int(len(e_arr))
        ic = int(len(i_arr))
        all_E.append(e_arr.astype(np.float32))
        all_I.append(i_arr.astype(np.uint16))
        t_meta = {
            "name": name,
            "rolle": rolle,
            "gruppe": gruppe,
            "rough": round(float(rough), 3),
            "metal": round(float(metal), 3),
            "ecke0": int(e_off),
            "ecken": ec,
            "index0": int(i_off),
            "indizes": ic,
        }
        teile_meta.append(t_meta)
        e_off += ec
        i_off += ic

    E_cat = np.concatenate(all_E, axis=0).astype(np.float32)
    I_cat = np.concatenate(all_I, axis=0).astype(np.uint16)
    assert np.all(np.isfinite(E_cat)), "Non-finite vertex in baja cockpit!"

    ck_meta = {
        "version": 3,
        "style": "vr_baja_aaa_v219",
        "name": "Baja-Kaefer AAA 6-DOF VR Cockpit (v2.1.9)",
        "kennung": CAR_ID,
        "koordinaten": "m; +x links, +y oben, +z vorn",
        "atlas": CK_ATLAS,
        "atlas_n": CK_ATLAS_N,
        "hide_old_interior": False,
        "cockpitAusblenden": hide_list,
        "cockpitFov": COCKPIT_FOV,
        "vr_eye": VR_EYE,
        "spiegel": SPIEGEL_META,
        "lenkrad": {
            "pivot": WHEEL_PIVOT,
            "tilt_deg": WHEEL_TILT_DEG,
            "faktor": WHEEL_FAKTOR,
        },
        "ecken": int(len(E_cat)),
        "indizes": int(len(I_cat)),
        "teile": teile_meta,
    }

    meta_out, b_out = bin_kompakt.packen(ck_meta, E_cat, I_cat)
    meta_out.pop("schritt", None)
    assert len(b_out) == meta_out["indexAb"] + meta_out["indizes"] * 2, "k16 size mismatch!"
    _, E_chk, I_chk = bin_kompakt.lesen_aus(meta_out, b_out)
    assert np.array_equal(I_chk, I_cat), "k16 index round-trip mismatch!"
    assert np.max(np.abs(E_chk[:, :3] - E_cat[:, :3])) <= max(meta_out["quant"]["pos"][3:]) * 0.51 + 1e-5

    ck_json_path = os.path.join(CAR_DIR, "cockpit.json")
    ck_bin_path = os.path.join(CAR_DIR, "cockpit.bin")
    with open(ck_bin_path, "wb") as f:
        f.write(b_out)
    with io.open(ck_json_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_out, f, ensure_ascii=False, indent=1)
    fsize = len(b_out)
    print(f"[baja] Exported AAA k16 cockpit: {len(E_cat)} verts, {len(I_cat)//3} tris, "
          f"{len(teile_meta)} parts, {fsize/1024:.1f} KB -> {ck_bin_path}")
    return meta_out, E_cat, I_cat


def render_proof(proof_path):
    """Render driver-POV Cycles close-up combining native baja/auto.bin (with cockpitAusblenden hidden)
    + newly exported baja/cockpit.bin so we visually verify mirrors, dials, aux pod, cage & wheel!"""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = proof_path

    # Bright desert daylight sky world
    world = bpy.data.worlds.new("BajaSky")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.58, 0.72, 0.88, 1.0)
        bg.inputs[1].default_value = 1.6

    # Sun + soft cabin fill light
    sun_d = bpy.data.lights.new("Sun", type="SUN")
    sun_d.energy = 3.2
    sun_o = bpy.data.objects.new("Sun", sun_d)
    scene.collection.objects.link(sun_o)
    sun_o.rotation_euler = (math.radians(48.0), math.radians(-22.0), math.radians(30.0))

    fill_d = bpy.data.lights.new("CabinFill", type="POINT")
    fill_d.energy = 28.0
    fill_o = bpy.data.objects.new("CabinFill", fill_d)
    scene.collection.objects.link(fill_o)
    fill_o.location = (0.15, 1.25, -0.05)

    tex_cache = {}

    def _get_mat(name, tex_path=None, rough=0.65, metal=0.1, emissive=False, color=None):
        key = (name, tex_path, round(rough, 2), round(metal, 2), emissive, color)
        if key in tex_cache:
            return tex_cache[key]
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        nt = mat.node_tree
        bsdf = nt.nodes.get("Principled BSDF")
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = metal
        if tex_path and os.path.exists(tex_path):
            img = bpy.data.images.load(tex_path, check_existing=True)
            tn = nt.nodes.new("ShaderNodeTexImage")
            tn.image = img
            nt.links.new(tn.outputs["Color"], bsdf.inputs["Base Color"])
            if emissive:
                nt.links.new(tn.outputs["Color"], bsdf.inputs["Emission Color"])
                bsdf.inputs["Emission Strength"].default_value = 1.6
        elif color is not None:
            bsdf.inputs["Base Color"].default_value = color
        tex_cache[key] = mat
        return mat

    def _add_omega_mesh(meta, E, I, base_dir, hide_names=None, default_tex=None):
        hide_set = set(hide_names or [])
        for t in meta["teile"]:
            nm = t["name"]
            if nm in hide_set or t.get("rolle") == "glas":
                continue
            e0, ec = t["ecke0"], t["ecken"]
            i0, ic = t["index0"], t["indizes"]
            subE = E[e0:e0 + ec]
            subI = I[i0:i0 + ic].reshape(-1, 3)
            # OmegaSim (+X left, +Y up, +Z fwd) -> Blender (+X right=-ox, +Y fwd=+oz, +Z up=+oy)
            verts = [(-float(v[0]), float(v[2]), float(v[1])) for v in subE]
            faces = [(int(a), int(c), int(b)) for a, b, c in subI if a != b and b != c and a != c]
            me = bpy.data.meshes.new(nm)
            me.from_pydata(verts, [], faces)
            uv_l = me.uv_layers.new(name="UVMap")
            for poly in me.polygons:
                for li in poly.loop_indices:
                    vi = me.loops[li].vertex_index
                    uv_l.data[li].uv = (float(subE[vi, 6]), 1.0 - float(subE[vi, 7]))
            me.update()
            obj = bpy.data.objects.new(nm, me)
            scene.collection.objects.link(obj)
            rolle = t.get("rolle", "")
            if rolle.startswith("spiegel_"):
                mat = _get_mat("Mirror_" + nm, rough=0.04, metal=0.96, color=(0.75, 0.88, 0.96, 1.0))
            else:
                t_rel = t.get("tex") or default_tex
                t_abs = None
                if t_rel:
                    c1 = os.path.join(REPO, t_rel)
                    c2 = os.path.join(base_dir, t_rel)
                    t_abs = c1 if os.path.exists(c1) else (c2 if os.path.exists(c2) else None)
                mat = _get_mat(
                    "M_" + nm, tex_path=t_abs,
                    rough=float(t.get("rough", 0.65)), metal=float(t.get("metal", 0.10)),
                    emissive=(rolle == "cockpit_emissive"),
                )
            obj.data.materials.append(mat)

    ck_meta, ck_E, ck_I = bin_kompakt.lesen(os.path.join(CAR_DIR, "cockpit.json"), os.path.join(CAR_DIR, "cockpit.bin"))
    aj_meta, aj_E, aj_I = bin_kompakt.lesen(os.path.join(CAR_DIR, "auto.json"), os.path.join(CAR_DIR, "auto.bin"))
    _add_omega_mesh(aj_meta, aj_E, aj_I, CAR_DIR, hide_names=ck_meta.get("cockpitAusblenden", []))
    _add_omega_mesh(ck_meta, ck_E, ck_I, CAR_DIR, default_tex=ck_meta.get("atlas") or ck_meta.get("tex"))

    # Driver camera at exact vr_eye looking forward (+Y in Blender) with slight downward pitch
    cam_d = bpy.data.cameras.new("DriverCam")
    cam_d.lens_unit = "FOV"
    cam_d.angle = math.radians(92.0)  # Wide driver-POV framing left mirror, dials, aux pod, wheel & center mirror
    cam_d.clip_start = 0.03
    cam_o = bpy.data.objects.new("DriverCam", cam_d)
    scene.collection.objects.link(cam_o)
    cam_o.location = (-VR_EYE[0], VR_EYE[2], VR_EYE[1])
    cam_o.rotation_euler = (math.radians(80.0), 0.0, math.radians(-2.0))
    scene.camera = cam_o

    os.makedirs(os.path.dirname(os.path.abspath(proof_path)), exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print(f"[baja] Proof render saved -> {proof_path}")


if __name__ == "__main__":
    build_baja_cockpit()
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if "--proof" in argv:
        idx = argv.index("--proof")
        if idx + 1 < len(argv):
            render_proof(argv[idx + 1])
