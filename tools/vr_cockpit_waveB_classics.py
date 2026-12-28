#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.0.32 — Wave B Classics Film-Reference AAA 6-DOF VR Cockpits (Blender 5.3).

Rebuilds 6 classic/vintage cars to true 6-DOF VR film-reference AAA quality
(12,000-22,000 cabin tris each + preserved v2.0.31 steering wheels, k16 packed,
shared img/autos/vr_cockpit_atlas.webp):
  - porsche917k : 1970 Porsche 917K fiberglass tub, spaceframe, 5-dial VDO, birch knob
  - lolat70     : 1969 Lola T70 Mk3B riveted aluminum monocoque, Smiths 5-dial, R-sill gate
  - spider      : Vintage open-top Italian sports racer, chrome windshield, gated shifter
  - caravelle   : 1980s VW T3 Caravelle cab, VDO pod, HVAC sliders, Blaupunkt radio, captain seats
  - kaefer      : Classic VW Beetle 1303 VR interior, chrome-bezel VDO, door cards, headliner
  - fusca       : Classic VW Fusca 1500 VR interior, walnut/chrome VDO, door cards, headliner

Polishes 2 existing 17.8k-tri Blender WRC Rally cockpits:
  - fmccentre04 : Seals white exterior A-pillar & upper door-frame slivers cleanly
  - saxxon      : Seals beige exterior A-pillar slivers & footwell corner gaps, hides all legacy meshes

Run via:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --python tools/vr_cockpit_waveB_classics.py
  Optional: -- --only porsche917k,lolat70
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
CK_ATLAS = "img/autos/vr_cockpit_atlas.webp"
CK_ATLAS_N = "img/autos/vr_cockpit_atlas_n.webp"
WHEEL_ATLAS = "img/autos/vr_wheels_atlas.webp"

WAVE_B_CARS = [
    "porsche917k", "lolat70", "spider", "caravelle",
    "kaefer", "fusca", "fmccentre04", "saxxon",
]

# 4x4 tile coords in img/autos/vr_cockpit_atlas.webp (V=0 top, V=1 bottom)
T_ALCANTARA = (0, 0)      # Matte dark Alcantara / flocked dash suede
T_CARBON = (1, 0)         # Woven 2x2 twill carbon fiber
T_LEATHER = (2, 0)        # Perforated dark racing leather
T_ALU = (3, 0)            # Brushed anodized aluminum / chrome trim
T_CAGE = (0, 1)           # Satin gunmetal/silver tubular steel
T_HARNESS = (1, 1)        # Red racing harness webbing
T_WHEEL_SUEDE = (2, 1)    # Dark suede + yellow center band (avoid for trim!)
T_FLOOR = (3, 1)          # Dark matte diamond-tread rubber floor mat
T_RALLY_GAUGE = (0, 2)    # WRC Stack tach + OLED + 3 aux dials
T_GT3_DASH = (1, 2)       # GT3 Bosch DDU10
T_F1_WHEEL = (2, 2)       # F1 wheel LCD
T_SWITCHES = (3, 2)       # Rally tripmeter + backlit toggle legend
T_TRIM = (0, 3)           # Clean matte-black anodized / rubberized trim
T_CLASSIC_GAUGE = (1, 3)  # Classic Veglia / VDO / Smiths 5-dial cluster
T_WOOD = (2, 3)           # Rich varnished walnut / birch wood grain
T_EXTING = (3, 3)         # Red FIA fire extinguisher (extinguisher ONLY)

# Exact 1:1 sub-tile UV boxes inside tile (1,3) T_CLASSIC_GAUGE matching vfCockpitInstrTex
UV_CL_TACH = (0.025, 0.025, 0.475, 0.475)
UV_CL_SPEEDO = (0.525, 0.025, 0.975, 0.475)
UV_CL_OIL = (0.030, 0.604, 0.322, 0.896)
UV_CL_WATER = (0.354, 0.604, 0.646, 0.896)
UV_CL_FUEL = (0.678, 0.604, 0.970, 0.896)
UV_SWITCH_FULL = (0.022, 0.022, 0.978, 0.978)
UV_DDU10 = (0.020, 0.020, 0.980, 0.980)
UV_SHIFT_ROW = (0.052, 0.056, 0.948, 0.156)
UV_YELLOW_STRIPE = (0.465, 0.08, 0.535, 0.92)
UV_HARNESS_RED = (0.06, 0.06, 0.94, 0.34)


# ==============================================================================
# Core Math, UV & Blender 5.3 BMesh Builder Helpers
# ==============================================================================
def _tile_uv_bounds(tile, sub=(0.0, 0.0, 1.0, 1.0), pad=0.008):
    col, row = tile
    tu0 = col * 0.25 + pad
    tv0 = row * 0.25 + pad
    tdu = 0.25 - 2.0 * pad
    tdv = 0.25 - 2.0 * pad
    su0, sv0, su1, sv1 = sub
    return tu0 + su0 * tdu, tv0 + sv0 * tdv, (su1 - su0) * tdu, (sv1 - sv0) * tdv


def _uv_tile(bm, uv_layer, tile, u_scale=1.8, v_scale=1.8, full_fit=False, face_filter=None, sub=(0.0, 0.0, 1.0, 1.0)):
    u0, v0, du, dv = _tile_uv_bounds(tile, sub=sub, pad=0.009)
    faces = bm.faces if face_filter is None else face_filter
    if not faces:
        return
    if full_fit:
        xs = [v.co.x for f in faces for v in f.verts]
        ys = [v.co.y for f in faces for v in f.verts]
        zs = [v.co.z for f in faces for v in f.verts]
        xr, yr, zr = max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs)
        x0, y0, z0 = min(xs), min(ys), min(zs)
        for f in faces:
            for loop in f.loops:
                co = loop.vert.co
                lu = (co.x - x0) / max(1e-5, xr) if xr >= zr else (co.z - z0) / max(1e-5, zr)
                lv = 1.0 - (co.y - y0) / max(1e-5, yr)
                if f.normal.z < -0.2:
                    lu = 1.0 - lu
                loop[uv_layer].uv = (u0 + max(0.0, min(1.0, lu)) * du, v0 + max(0.0, min(1.0, lv)) * dv)
    else:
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


def _rot_mat(rot_euler):
    return (
        Matrix.Rotation(rot_euler[2], 4, "Z")
        @ Matrix.Rotation(rot_euler[1], 4, "Y")
        @ Matrix.Rotation(rot_euler[0], 4, "X")
    )


def _norm3(v):
    ln = math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
    if ln < 1e-9:
        return (0.0, 0.0, -1.0)
    return (v[0] / ln, v[1] / ln, v[2] / ln)


def _cross3(a, b):
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def _interp_curve(pts, s):
    if s <= pts[0][0]:
        return pts[0][1]
    if s >= pts[-1][0]:
        return pts[-1][1]
    for i in range(len(pts) - 1):
        s0, v0 = pts[i]
        s1, v1 = pts[i + 1]
        if s0 <= s <= s1:
            t = (s - s0) / max(1e-9, s1 - s0)
            return v0 + (v1 - v0) * t
    return pts[-1][1]


def _smoothstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / max(1e-9, b - a)))
    return t * t * (3.0 - 2.0 * t)


class PartBuilder:
    def __init__(self, name, gruppe="cockpit", rolle="cockpit", rough=0.78, metal=0.06, open_driver_facing=False, tex=None):
        self.name = name
        self.gruppe = gruppe
        self.rolle = rolle
        self.rough = rough
        self.metal = metal
        self.open_driver_facing = open_driver_facing
        self.tex = tex
        self.bm = bmesh.new()
        self.uv_layer = self.bm.loops.layers.uv.new("UVMap")

    def add_box(self, center, size, tile, rot_euler=(0.0, 0.0, 0.0), bevel=0.0, segs=2, u_scale=1.8, v_scale=1.8, full_fit=False, sub=(0.0, 0.0, 1.0, 1.0)):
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
        _uv_tile(self.bm, self.uv_layer, tile, u_scale=u_scale, v_scale=v_scale, full_fit=full_fit, face_filter=new_faces, sub=sub)

    def add_tube(self, p0, p1, radius, tile, segs=24, r1=None, cap_ends=True):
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
        u0, v0_uv, du, dv = _tile_uv_bounds(tile, pad=0.010)
        inv_mat = mat.inverted()
        for f in new_faces:
            for loop in f.loops:
                lp = inv_mat @ loop.vert.co
                ang = (math.atan2(lp.y, lp.x) + math.pi) / math.tau
                t_len = (lp.z / max(1e-4, length)) + 0.5
                fu = abs(((ang * 2.0) % 2.0) - 1.0)
                fv = max(0.0, min(1.0, t_len))
                loop[self.uv_layer].uv = (u0 + fu * du, v0_uv + fv * dv)

    def add_curved_tube(self, points, radius, tile, segs=24, cap_ends=True, radii=None):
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
            r_here = radii[idx] if radii is not None else radius
            ring = []
            for j in range(segs):
                a = j * math.tau / segs
                p = pt + (n * math.cos(a) + b * math.sin(a)) * r_here
                ring.append(self.bm.verts.new(p))
            rings.append(ring)

        u0, v0_uv, du, dv = _tile_uv_bounds(tile, pad=0.010)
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

    def add_sphere(self, center, radius, tile, segs=24, rings=14, scale=(1.0, 1.0, 1.0)):
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center)) @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
        faces_before = set(self.bm.faces)
        bmesh.ops.create_uvsphere(self.bm, u_segments=segs, v_segments=rings, radius=radius, matrix=mat)
        new_faces = [f for f in self.bm.faces if f not in faces_before]
        self.bm.normal_update()
        _uv_tile(self.bm, self.uv_layer, tile, u_scale=3.0, v_scale=3.0, face_filter=new_faces)

    def add_rivet_row(self, p0, p1, count, radius=0.0042, tile=T_ALU, normal_dir=(0.0, 1.0, 0.0)):
        """Row of 3D domed aluminum aircraft/monocoque rivets along p0..p1."""
        v0, v1 = Vector(p0), Vector(p1)
        nd = Vector(normal_dir).normalized()
        for k in range(count):
            t = (k + 0.5) / float(count)
            c = v0.lerp(v1, t)
            self.add_tube(c - nd * 0.001, c + nd * 0.0022, radius, tile, segs=24, r1=radius * 0.68)

    def add_curved_shell(self, grid_outer, grid_inner, tile, u_scale=1.8, v_scale=1.8):
        """Builds a solid closed double-sided curved shell from two (nr x nc) point grids."""
        nr, nc = len(grid_outer), len(grid_outer[0])
        vo = [[self.bm.verts.new(Vector(p)) for p in row] for row in grid_outer]
        vi = [[self.bm.verts.new(Vector(p)) for p in row] for row in grid_inner]
        faces = []
        for r in range(nr - 1):
            for c in range(nc - 1):
                try:
                    faces.append(self.bm.faces.new((vo[r][c], vo[r][c + 1], vo[r + 1][c + 1], vo[r + 1][c])))
                except ValueError:
                    pass
                try:
                    faces.append(self.bm.faces.new((vi[r][c], vi[r + 1][c], vi[r + 1][c + 1], vi[r][c + 1])))
                except ValueError:
                    pass
        # Stitch 4 boundary edges
        for c in range(nc - 1):
            for r, rev in ((0, False), (nr - 1, True)):
                quad = (vo[r][c], vi[r][c], vi[r][c + 1], vo[r][c + 1])
                try:
                    faces.append(self.bm.faces.new(list(reversed(quad)) if rev else quad))
                except ValueError:
                    pass
        for r in range(nr - 1):
            for c, rev in ((0, True), (nc - 1, False)):
                quad = (vo[r][c], vi[r][c], vi[r + 1][c], vo[r + 1][c])
                try:
                    faces.append(self.bm.faces.new(list(reversed(quad)) if rev else quad))
                except ValueError:
                    pass
        self.bm.normal_update()
        _uv_tile(self.bm, self.uv_layer, tile, u_scale=u_scale, v_scale=v_scale, face_filter=faces)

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
                    va = k / float(n_p)
                    vb = (k + 1) / float(n_p)
                    f.loops[0][self.uv_layer].uv = (u0 + ua * du, v0_uv + va * dv)
                    f.loops[1][self.uv_layer].uv = (u0 + ub * du, v0_uv + va * dv)
                    f.loops[2][self.uv_layer].uv = (u0 + ub * du, v0_uv + vb * dv)
                    f.loops[3][self.uv_layer].uv = (u0 + ua * du, v0_uv + vb * dv)
                except ValueError:
                    pass

    def add_disc(self, center, radius, tile, sub=(0.0, 0.0, 1.0, 1.0), rot_euler=(0.0, 0.0, 0.0), segs=32):
        """Crisp 1:1 circular live gauge dial face facing -Z (driver) with pixel-accurate sub-tile UV."""
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center)) @ _rot_mat(rot_euler)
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

    def add_hollow_binnacle(self, center, inner_w, inner_h, depth, wall, tile, back_tile=None, segs=28, visor_overhang=0.042, boxy=False):
        """Genuine OPEN-FRONT U-shaped / arched or boxy sculpted instrument visor hood (open toward -Z).
        Backplate sits strictly behind gauges at z_back = center.z + depth*0.5.
        """
        segs = max(24, int(segs))
        cx, cy, cz = center
        hw, hh = inner_w * 0.5, inner_h * 0.5
        z_front_bot = cz - depth * 0.5
        z_front_top = cz - depth * 0.5 - visor_overhang
        z_back = cz + depth * 0.5

        inner_pts, outer_pts = [], []
        if boxy:
            # Iconic VW T3 / rally boxy chamfered arch (superellipse top corners)
            inner_pts.append((+hw, -hh))
            outer_pts.append((+hw + wall, -hh - wall * 0.35))
            r_c = min(hw * 0.24, hh * 0.35)
            # Left corner arc (0..pi/2), top flat, right corner arc (pi/2..pi)
            for i in range(segs + 1):
                t = i / float(segs)
                ang = t * math.pi
                ca, sa = math.cos(ang), math.sin(ang)
                sx = 1.0 if ca >= 0 else -1.0
                # Superellipse power 0.32 -> sleek boxy hood with rounded top corners
                ix = sx * (abs(ca) ** 0.32) * hw
                iy = -hh + (sa ** 0.32) * inner_h
                ox = sx * (abs(ca) ** 0.32) * (hw + wall)
                oy = -hh + (sa ** 0.32) * (inner_h + wall)
                inner_pts.append((ix, iy))
                outer_pts.append((ox, oy))
            inner_pts.append((-hw, -hh))
            outer_pts.append((-hw - wall, -hh - wall * 0.35))
        else:
            arch_r = min(hw, hh * 0.85)
            side_h = max(0.01, inner_h - arch_r)
            inner_pts.append((+hw, -hh))
            outer_pts.append((+hw + wall, -hh - wall * 0.35))
            y_arch_c = -hh + side_h
            for i in range(segs + 1):
                t = i / float(segs)
                ang = t * math.pi
                ca, sa = math.cos(ang), math.sin(ang)
                inner_pts.append((ca * hw, y_arch_c + sa * arch_r))
                outer_pts.append((ca * (hw + wall), y_arch_c + sa * (arch_r + wall)))
            inner_pts.append((-hw, -hh))
            outer_pts.append((-hw - wall, -hh - wall * 0.35))

        n = len(inner_pts)
        v_in_f, v_out_f, v_in_b, v_out_b = [], [], [], []
        for (ix, iy), (ox, oy) in zip(inner_pts, outer_pts):
            top_frac = max(0.0, min(1.0, (iy + hh) / max(1e-4, inner_h)))
            zf = z_front_bot + (z_front_top - z_front_bot) * (top_frac ** 1.3)
            v_in_f.append(self.bm.verts.new(Vector((cx + ix, cy + iy, zf))))
            v_out_f.append(self.bm.verts.new(Vector((cx + ox, cy + oy, zf + 0.004))))
            v_in_b.append(self.bm.verts.new(Vector((cx + ix, cy + iy, z_back))))
            v_out_b.append(self.bm.verts.new(Vector((cx + ox, cy + oy, z_back + 0.014))))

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
        _uv_tile(self.bm, self.uv_layer, tile, u_scale=2.2, v_scale=2.2, face_filter=faces_hood)

        bt = back_tile if back_tile is not None else T_TRIM
        self.add_box((cx, cy, z_back + 0.008), (inner_w + wall * 1.4, inner_h + wall * 0.8, 0.016), bt, bevel=0.003, segs=1, u_scale=2.0, v_scale=2.0)

    def add_sculpted_mirror_housing(self, center, w, h, depth, yaw_deg, tile_shell, tile_bezel=T_TRIM, bullet=False, segs=28, pwr_override=None):
        """Hollowed 3D beveled mirror housing rotated by yaw_deg with recessed cavity.
        Live mirror disc sits cleanly at local z = -depth*0.5 + 0.003.
        """
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center)) @ Matrix.Rotation(math.radians(yaw_deg), 4, "Y")
        hw, hh = w * 0.5, h * 0.5
        rim_t = 0.0070
        z_front = -depth * 0.5
        z_cavity = z_front + 0.0080
        z_rear = +depth * 0.5

        def _cpt(a, rx, ry, power):
            ca, sa = math.cos(a), math.sin(a)
            sx = 1.0 if ca >= 0 else -1.0
            sy = 1.0 if sa >= 0 else -1.0
            return sx * (abs(ca) ** power) * rx, sy * (abs(sa) ** power) * ry

        pwr = pwr_override if pwr_override is not None else (1.0 if bullet else 0.56)
        in_f, out_f, in_c, mid_r, tail_r = [], [], [], [], []
        for i in range(segs):
            a = i * math.tau / segs
            ix, iy = _cpt(a, hw, hh, pwr)
            ox, oy = _cpt(a, hw + rim_t, hh + rim_t, pwr)
            mx, my = _cpt(a, (hw + rim_t) * (0.86 if bullet else 0.94), (hh + rim_t) * (0.86 if bullet else 0.94), pwr)
            tx, ty = _cpt(a, (hw + rim_t) * (0.42 if bullet else 0.72), (hh + rim_t) * (0.42 if bullet else 0.70), pwr)
            in_f.append(self.bm.verts.new(mat @ Vector((ix, iy, z_front))))
            out_f.append(self.bm.verts.new(mat @ Vector((ox, oy, z_front + 0.002))))
            in_c.append(self.bm.verts.new(mat @ Vector((ix * 0.98, iy * 0.98, z_cavity))))
            mid_r.append(self.bm.verts.new(mat @ Vector((mx, my, z_front + depth * 0.56))))
            tail_r.append(self.bm.verts.new(mat @ Vector((tx, ty, z_rear))))

        v_back_c = self.bm.verts.new(mat @ Vector((0.0, 0.0, z_cavity + 0.002)))
        v_nose_c = self.bm.verts.new(mat @ Vector((0.0, 0.0, z_rear + (0.018 if bullet else 0.006))))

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
        _uv_tile(self.bm, self.uv_layer, tile_bezel, u_scale=2.5, v_scale=2.5, face_filter=bezel_faces)
        _uv_tile(self.bm, self.uv_layer, tile_shell, u_scale=2.0, v_scale=2.0, face_filter=shell_faces)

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
                r += (0.0055 if (k % 2 == 1) else -0.0045) * (1.0 - 0.35 * t)
            ring = []
            for j in range(segs):
                a = j * math.tau / segs
                ring.append(self.bm.verts.new(Vector((c.x + math.cos(a) * r, c.y, c.z + math.sin(a) * r))))
            rings.append(ring)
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
        p_base = mat @ Vector((0.0, 0.0, 0.001))
        p_nut = mat @ Vector((0.0, 0.0, -0.0045))
        self.add_tube(p_base, p_nut, 0.0050, T_ALU, segs=24, r1=0.0044)
        dy_tip = 0.006 if flipped_up else -0.006
        p_tip = mat @ Vector((0.0, dy_tip, -0.016))
        self.add_tube(p_nut, p_tip, 0.0019, T_ALU, segs=24, r1=0.0025)
        self.add_sphere(p_tip, 0.0025, T_ALU, segs=24, rings=10)
        if guarded:
            g_c = mat @ Vector((0.0, 0.009, -0.012))
            self.add_box(g_c, (0.010, 0.017, 0.009), T_HARNESS, rot_euler=(rot_euler[0] + 0.55, rot_euler[1], rot_euler[2]), bevel=0.0015, segs=1)

    def add_rotary_knob(self, pos, rot_euler=(0.0, 0.0, 0.0), radius=0.010, depth=0.012, tile=T_TRIM, cap_tile=T_ALU):
        mat = Matrix.Translation(Vector(pos)) @ _rot_mat(rot_euler)
        p0 = mat @ Vector((0.0, 0.0, 0.001))
        p1 = mat @ Vector((0.0, 0.0, -depth))
        self.add_tube(p0, p1, radius, tile, segs=24, r1=radius * 0.88)
        p_cap = mat @ Vector((0.0, 0.0, -depth - 0.0018))
        self.add_tube(p1, p_cap, radius * 0.68, cap_tile, segs=24)

    def add_warning_jewel(self, pos, rot_euler=(0.0, 0.0, 0.0), radius=0.0052, jewel_tile=T_HARNESS):
        mat = Matrix.Translation(Vector(pos)) @ _rot_mat(rot_euler)
        p0 = mat @ Vector((0.0, 0.0, 0.001))
        p1 = mat @ Vector((0.0, 0.0, -0.004))
        self.add_tube(p0, p1, radius * 1.35, T_ALU, segs=24, r1=radius * 1.15)
        self.add_sphere(p1, radius, jewel_tile, segs=24, rings=10)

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
            sharp = [e for e in self.bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(58.0)]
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
                vi = loop.vertex_index
                v = me.vertices[vi]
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


# ==============================================================================
# Superellipse 24-Segment Shaped Mirror Discs (Aspect-Correct FBO UVs)
# ==============================================================================
def build_superellipse_mirror_disc(cx, cy, cz, rx, ry, yaw_deg, slot, p_exp=2.4, segs=24, pitch_deg=0.0):
    """Build 24-segment shaped mirror disc (25 verts, 72 inds >= 48) facing driver (-Z)."""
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
        ang = (2.0 * math.pi * k) / segs
        ca, sa = math.cos(ang), math.sin(ang)
        ex = math.copysign(abs(ca) ** (2.0 / p_exp), ca)
        ey = math.copysign(abs(sa) ** (2.0 / p_exp), sa)
        px = cx + u_axis[0] * (ex * rx) + v_axis[0] * (ey * ry)
        py = cy + u_axis[1] * (ex * rx) + v_axis[1] * (ey * ry)
        pz = cz + u_axis[2] * (ex * rx) + v_axis[2] * (ey * ry)
        u = 0.5 + ex * du
        v = 0.5 + ey * dv
        verts.append([px, py, pz, N[0], N[1], N[2], u, v])

    inds = []
    for k in range(segs):
        inds.extend([0, 1 + k, 1 + ((k + 1) % segs)])
    return np.asarray(verts, dtype=np.float32), np.asarray(inds, dtype=np.uint16)


# ==============================================================================
# High-Detail Vintage / Classic Reusable Assemblies
# ==============================================================================
def add_vintage_bucket_seat(pb_seat, pb_harness, sx, y_floor, z_seat, w_seat=0.39, h_back=0.52,
                            tilt_deg=-20.0, with_harness=True, shell_tile=T_TRIM, cushion_tile=T_LEATHER, chrome_frame=False):
    """Authentic 1960s/70s low-back ribbed/pleated vintage racing or road seat (ZERO eye-blocking HANS wings!)."""
    # Anodized/chrome seat rails & side mounting brackets
    rail_tile = T_ALU if chrome_frame else T_TRIM
    for sg in (-1.0, 1.0):
        pb_seat.add_box((sx + sg * w_seat * 0.38, y_floor + 0.025, z_seat + 0.04), (0.032, 0.045, 0.38), rail_tile, bevel=0.005, segs=1)
        if chrome_frame:
            pb_seat.add_tube((sx + sg * w_seat * 0.44, y_floor + 0.05, z_seat - 0.14), (sx + sg * w_seat * 0.44, y_floor + 0.15, z_seat - 0.14), 0.009, T_ALU, segs=24)

    # Lower contoured seat pan + 4 ribbed vintage cushion pleats + side thigh bolsters
    pb_seat.add_box((sx, y_floor + 0.068, z_seat + 0.06), (w_seat * 0.90, 0.055, 0.42), shell_tile, bevel=0.016, segs=2)
    for k in range(4):
        z_rib = z_seat - 0.08 + k * 0.095
        pb_seat.add_box((sx, y_floor + 0.105, z_rib), (w_seat * 0.68, 0.042, 0.082), cushion_tile, bevel=0.014, segs=2)
    for sg in (-1.0, 1.0):
        pb_seat.add_box((sx + sg * w_seat * 0.42, y_floor + 0.135, z_seat + 0.06), (0.075, 0.105, 0.42), cushion_tile, bevel=0.022, segs=2)

    # Reclined low-back contoured shell + 5 horizontal pleated ribs + low side bolsters (end below shoulders!)
    tilt = math.radians(tilt_deg)
    z_bk = z_seat - 0.19
    y_bk = y_floor + 0.09 + h_back * 0.46
    pb_seat.add_box((sx, y_bk, z_bk - 0.028), (w_seat * 0.88, h_back, 0.044), shell_tile, rot_euler=(tilt, 0.0, 0.0), bevel=0.016, segs=2)
    mat_bk = Matrix.Translation(Vector((sx, y_bk, z_bk))) @ _rot_mat((tilt, 0.0, 0.0))
    for k in range(5):
        y_loc = -h_back * 0.36 + k * (h_back * 0.18)
        c_rib = mat_bk @ Vector((0.0, y_loc, 0.012))
        pb_seat.add_box(c_rib, (w_seat * 0.66, h_back * 0.155, 0.036), cushion_tile, rot_euler=(tilt, 0.0, 0.0), bevel=0.012, segs=2)
    # Torso side bolsters (strictly lower 65% of backrest, never protruding beside driver head!)
    for sg in (-1.0, 1.0):
        b_c = mat_bk @ Vector((sg * w_seat * 0.41, -h_back * 0.10, 0.052))
        pb_seat.add_box(b_c, (0.068, h_back * 0.62, 0.115), cushion_tile, rot_euler=(tilt, sg * 0.20, 0.0), bevel=0.018, segs=2)
        if with_harness and pb_harness is not None:
            # Classic 4-point red racing harness straps + metal buckle plates
            hs_c = mat_bk @ Vector((sg * 0.092, 0.02, 0.036))
            pb_harness.add_box(hs_c, (0.052, h_back * 0.68, 0.012), T_HARNESS, rot_euler=(tilt, 0.0, 0.0), bevel=0.003, segs=1)
            pb_harness.add_box((sx + sg * 0.105, y_floor + 0.132, z_seat + 0.06), (0.052, 0.012, 0.25), T_HARNESS, bevel=0.003, segs=1)


def add_captain_seat(pb_seat, pb_trim, sx, y_floor, z_seat, w_seat=0.45, h_back=0.58):
    """Authentic 1980s VW T3 Caravelle captain seat with pedestal, pleated cushion & folding armrests."""
    # Steel box pedestal base
    pb_trim.add_box((sx, y_floor + 0.09, z_seat), (w_seat * 0.84, 0.18, 0.40), T_TRIM, bevel=0.012, segs=2)
    # Thick pleated seat cushion
    pb_seat.add_box((sx, y_floor + 0.22, z_seat + 0.03), (w_seat, 0.11, 0.46), T_ALCANTARA, bevel=0.024, segs=2)
    for k in range(4):
        pb_seat.add_box((sx, y_floor + 0.272, z_seat - 0.11 + k * 0.095), (w_seat * 0.72, 0.030, 0.080), T_LEATHER, bevel=0.010, segs=2)
    # Reclined backrest
    tilt = math.radians(-14.0)
    z_bk = z_seat - 0.20
    y_bk = y_floor + 0.25 + h_back * 0.48
    pb_seat.add_box((sx, y_bk, z_bk), (w_seat * 0.94, h_back, 0.095), T_ALCANTARA, rot_euler=(tilt, 0.0, 0.0), bevel=0.024, segs=2)
    mat_bk = Matrix.Translation(Vector((sx, y_bk, z_bk))) @ _rot_mat((tilt, 0.0, 0.0))
    for k in range(5):
        c_r = mat_bk @ Vector((0.0, -h_back * 0.34 + k * (h_back * 0.17), 0.044))
        pb_seat.add_box(c_r, (w_seat * 0.68, h_back * 0.145, 0.028), T_LEATHER, rot_euler=(tilt, 0.0, 0.0), bevel=0.009, segs=2)
    # Twin chrome headrest posts + padded T3 headrest well behind driver eye
    for sg in (-1.0, 1.0):
        p0 = mat_bk @ Vector((sg * 0.075, h_back * 0.46, 0.0))
        p1 = mat_bk @ Vector((sg * 0.075, h_back * 0.62, 0.0))
        pb_trim.add_tube(p0, p1, 0.007, T_ALU, segs=24)
    hr_c = mat_bk @ Vector((0.0, h_back * 0.70, 0.010))
    pb_seat.add_box(hr_c, (0.24, 0.15, 0.085), T_ALCANTARA, rot_euler=(tilt, 0.0, 0.0), bevel=0.024, segs=2)
    # Folding VW Caravelle captain armrests (inner + outer)
    for sg in (-1.0, 1.0):
        pb_seat.add_box((sx + sg * (w_seat * 0.54), y_floor + 0.42, z_seat + 0.03), (0.058, 0.068, 0.32), T_LEATHER, bevel=0.016, segs=2)
        pb_trim.add_tube((sx + sg * (w_seat * 0.47), y_floor + 0.42, z_seat - 0.11), (sx + sg * (w_seat * 0.56), y_floor + 0.42, z_seat - 0.11), 0.014, T_TRIM, segs=24)


def add_gated_shifter(pb_ctrl, cx, y_base, cz, height=0.145, knob_tile=T_ALU, knob_r=0.019,
                      knob_scale=(1.0, 1.0, 1.0), gate_w=0.076, gate_l=0.096, lean_z=-0.012):
    """Authentic machined aluminum H-pattern open gated shifter with recessed slots, corner bolts & shaft."""
    # Recessed black inner gate housing
    pb_ctrl.add_box((cx, y_base + 0.008, cz), (gate_w + 0.010, 0.022, gate_l + 0.010), T_TRIM, bevel=0.004, segs=2)
    # Top brushed aluminum perimeter gate bezel & 3 slot divider fingers
    pb_ctrl.add_box((cx, y_base + 0.021, cz + gate_l * 0.44), (gate_w, 0.005, 0.014), T_ALU, bevel=0.001, segs=1)
    pb_ctrl.add_box((cx, y_base + 0.021, cz - gate_l * 0.44), (gate_w, 0.005, 0.014), T_ALU, bevel=0.001, segs=1)
    for sg in (-1.0, 1.0):
        pb_ctrl.add_box((cx + sg * gate_w * 0.44, y_base + 0.021, cz), (0.012, 0.005, gate_l), T_ALU, bevel=0.001, segs=1)
    for sx_f in (-0.014, 0.014):
        pb_ctrl.add_box((cx + sx_f, y_base + 0.021, cz + gate_l * 0.22), (0.005, 0.005, gate_l * 0.34), T_ALU, bevel=0.001, segs=1)
        pb_ctrl.add_box((cx + sx_f, y_base + 0.021, cz - gate_l * 0.22), (0.005, 0.005, gate_l * 0.34), T_ALU, bevel=0.001, segs=1)
    # 4 corner socket bolts
    for sx_b in (-1.0, 1.0):
        for sz_b in (-1.0, 1.0):
            pb_ctrl.add_tube((cx + sx_b * gate_w * 0.38, y_base + 0.022, cz + sz_b * gate_l * 0.39),
                             (cx + sx_b * gate_w * 0.38, y_base + 0.026, cz + sz_b * gate_l * 0.39), 0.003, T_TRIM, segs=24)
    # Chrome shift shaft + collar + turned knob
    p_top = (cx, y_base + height, cz + lean_z)
    pb_ctrl.add_tube((cx, y_base + 0.014, cz), p_top, 0.0058, T_ALU, segs=24, r1=0.0068)
    pb_ctrl.add_tube((cx, y_base + height - 0.028, cz + lean_z * 0.8), (cx, y_base + height - 0.016, cz + lean_z * 0.9), 0.010, T_ALU, segs=24)
    pb_ctrl.add_sphere(p_top, knob_r, knob_tile, segs=24, rings=14, scale=knob_scale)


def add_vintage_door_card(pb_cab, pb_ctrl, sg, x_card, y_bot, y_top, z_min, z_max,
                          card_tile=T_LEATHER, sill_tile=T_TRIM, chrome_strip=True, window_crank=True, speaker=False):
    """Multi-layered classic pleated vinyl door card with weatherstrip roll, armrest, pull handle & window crank."""
    h = y_top - y_bot
    zc = 0.5 * (z_min + z_max)
    d_len = z_max - z_min
    inward = -sg  # +X left door points -X inward; -X right door points +X inward

    # Main contoured door card backing + upper padded sill roll
    pb_cab.add_box((sg * x_card, y_bot + h * 0.5, zc), (0.042, h, d_len), card_tile, bevel=0.010, segs=2, u_scale=2.0, v_scale=2.0)
    pb_cab.add_box((sg * (x_card - 0.008), y_top, zc), (0.056, 0.036, d_len + 0.01), sill_tile, bevel=0.012, segs=2)

    # Vertical pleated vinyl cushion ribs in lower-mid panel
    n_pleats = max(5, int(d_len / 0.13))
    for k in range(n_pleats):
        pz = z_min + 0.09 + (d_len - 0.18) * (k / float(max(1, n_pleats - 1)))
        pb_cab.add_box((sg * (x_card - 0.022), y_bot + h * 0.42, pz), (0.014, h * 0.46, 0.068), card_tile, bevel=0.005, segs=2)

    # Horizontal bright chrome/aluminum waist molding bar
    if chrome_strip:
        pb_ctrl.add_box((sg * (x_card - 0.024), y_bot + h * 0.72, zc), (0.008, 0.012, d_len * 0.88), T_ALU, bevel=0.002, segs=1)

    # Molded armrest bolster + door grab recess
    arm_z = zc + d_len * 0.04
    arm_y = y_bot + h * 0.54
    pb_cab.add_box((sg * (x_card - 0.042), arm_y, arm_z), (0.052, 0.052, min(0.34, d_len * 0.36)), T_TRIM, bevel=0.014, segs=2)
    # Chrome interior door release handle
    hdl_z = zc + d_len * 0.22
    hdl_y = y_bot + h * 0.78
    pb_ctrl.add_box((sg * (x_card - 0.026), hdl_y, hdl_z), (0.014, 0.032, 0.078), T_TRIM, bevel=0.004, segs=1)
    pb_ctrl.add_tube((sg * (x_card - 0.030), hdl_y, hdl_z + 0.022), (sg * (x_card - 0.036), hdl_y, hdl_z - 0.024), 0.006, T_ALU, segs=24)

    # Classic manual window crank handle with rotating black knob!
    if window_crank:
        cr_z = zc + d_len * 0.14
        cr_y = y_bot + h * 0.65
        p_hub = (sg * (x_card - 0.020), cr_y, cr_z)
        p_out = (sg * (x_card - 0.038), cr_y, cr_z)
        p_tip = (sg * (x_card - 0.040), cr_y - 0.048, cr_z + 0.046)
        p_knob = (sg * (x_card - 0.062), cr_y - 0.048, cr_z + 0.046)
        pb_ctrl.add_tube(p_hub, p_out, 0.014, T_ALU, segs=24, r1=0.011)
        pb_ctrl.add_tube(p_out, p_tip, 0.0065, T_ALU, segs=24, r1=0.0055)
        pb_ctrl.add_tube(p_tip, p_knob, 0.0085, T_TRIM, segs=24, r1=0.0115)
        pb_ctrl.add_sphere(p_knob, 0.0115, T_TRIM, segs=24, rings=10)

    # Optional circular door speaker grille (for VW T3 Caravelle)
    if speaker:
        sp_z = zc + d_len * 0.28
        sp_y = y_bot + h * 0.30
        pb_ctrl.add_ring_bezel((sg * (x_card - 0.024), sp_y, sp_z), 0.062, 0.052, 0.010, T_TRIM, rot_euler=(0.0, sg * math.pi * 0.5, 0.0), segs=24)
        pb_cab.add_tube((sg * (x_card - 0.020), sp_y, sp_z), (sg * (x_card - 0.026), sp_y, sp_z), 0.052, T_FLOOR, segs=24)


def add_drilled_pedals(pb_ctrl, dx, y_floor, z_fw, floor_hinged=False, alu_pads=True):
    """3D tubular pedal arms + perforated aluminum or rubber-pad clutch/brake/gas pedals + dead pedal."""
    pad_tile = T_ALU if alu_pads else T_TRIM
    for idx, (px_off, pw, ph) in enumerate(((+0.092, 0.044, 0.078), (0.0, 0.048, 0.082), (-0.092, 0.036, 0.118))):
        px = dx + px_off
        if floor_hinged:
            py = y_floor + 0.025 + ph * 0.5
            pz = z_fw - 0.055
            pb_ctrl.add_tube((px, y_floor + 0.01, pz + 0.015), (px, py + ph * 0.35, pz + 0.010), 0.0065, T_TRIM, segs=24)
            pb_ctrl.add_box((px, py, pz), (pw, ph, 0.011), pad_tile, rot_euler=(math.radians(24.0), 0.0, 0.0), bevel=0.003, segs=2)
        else:
            py = y_floor + 0.115
            pz = z_fw - 0.055
            pb_ctrl.add_tube((px, py + ph * 0.3, pz + 0.015), (px, py + ph + 0.14, pz + 0.035), 0.0065, T_TRIM, segs=24)
            pb_ctrl.add_box((px, py, pz), (pw, ph, 0.012), pad_tile, rot_euler=(math.radians(22.0), 0.0, 0.0), bevel=0.003, segs=2)
        # Grip ribs/dimples on pedal pad
        for rj in range(3):
            ry = (y_floor + 0.025 + ph * 0.5 if floor_hinged else y_floor + 0.115) + (rj - 1) * (ph * 0.25)
            pb_ctrl.add_box((px, ry, z_fw - 0.062), (pw * 0.72, 0.005, 0.004), T_TRIM if alu_pads else T_FLOOR, rot_euler=(math.radians(22.0), 0.0, 0.0))


def add_classic_5dial_cluster(pb_dash, pb_gauge, cx, cy, z_dial, layout="vdo5", scale=1.0,
                              bezel_tile=T_ALU, dial_tilt_deg=8.0):
    """Adds 5 crisp 1:1 circular live-needle VDO/Smiths/Veglia dials (INT_LiveDash) + 32-seg 3D bezels!"""
    rot = (math.radians(dial_tilt_deg), 0.0, 0.0)

    def _dial(ox, oy, r, uv_box):
        gx, gy = cx + ox * scale, cy + oy * scale
        gr = r * scale
        pb_dash.add_ring_bezel((gx, gy, z_dial - 0.0035), gr + 0.0042, gr - 0.0005, 0.011, bezel_tile, rot_euler=rot, segs=32)
        pb_gauge.add_disc((gx, gy, z_dial - 0.0012), gr, T_CLASSIC_GAUGE, sub=uv_box, rot_euler=rot, segs=32)

    if layout == "porsche5":
        # Iconic 1970 Porsche 917K 5-dial VDO sweep: large central Tach + 4 flanking round VDOs!
        _dial(0.000, +0.004, 0.036, UV_CL_TACH)
        _dial(+0.066, +0.001, 0.029, UV_CL_SPEEDO)
        _dial(-0.066, +0.001, 0.027, UV_CL_OIL)
        _dial(+0.117, -0.005, 0.021, UV_CL_WATER)
        _dial(-0.117, -0.005, 0.021, UV_CL_FUEL)
    elif layout == "twin_plus_3":
        # Classic twin large Speedo/Tach + 3 lower/flanking aux dials (Lola T70 / T3 / Beetle)
        _dial(+0.044, +0.008, 0.034, UV_CL_TACH)
        _dial(-0.044, +0.008, 0.034, UV_CL_SPEEDO)
        _dial(+0.103, +0.001, 0.019, UV_CL_OIL)
        _dial(-0.103, +0.001, 0.019, UV_CL_WATER)
        _dial(0.000, -0.031, 0.016, UV_CL_FUEL)
    elif layout == "beetle_vdo":
        # Classic VW Beetle / Fusca cluster: large Speedo + sport Tach + 3 flanking VDOs
        _dial(+0.042, +0.006, 0.035, UV_CL_TACH)
        _dial(-0.042, +0.006, 0.035, UV_CL_SPEEDO)
        _dial(+0.104, -0.002, 0.019, UV_CL_OIL)
        _dial(-0.104, -0.002, 0.019, UV_CL_WATER)
        _dial(0.000, -0.030, 0.016, UV_CL_FUEL)
    else:
        # Spider: twin deep-recessed main dials inside driver binnacle (aux dials placed in center stack!)
        _dial(+0.048, +0.002, 0.038, UV_CL_TACH)
        _dial(-0.048, +0.002, 0.038, UV_CL_SPEEDO)


def add_din_radio(pb_con, pb_ctrl, cx, cy, cz, rot_euler=(0.0, 0.0, 0.0)):
    """1980s Blaupunkt DIN cassette radio with recessed tape deck, dial scale, twin knobs & preset buttons."""
    mat = Matrix.Translation(Vector((cx, cy, cz))) @ _rot_mat(rot_euler)
    pb_con.add_box(mat @ Vector((0.0, 0.0, 0.012)), (0.178, 0.052, 0.024), T_TRIM, rot_euler=rot_euler, bevel=0.003, segs=1)
    # Cassette slot + backlit green/amber scale bezel
    pb_con.add_box(mat @ Vector((0.0, 0.010, -0.001)), (0.095, 0.014, 0.006), T_FLOOR, rot_euler=rot_euler, bevel=0.001, segs=1)
    pb_ctrl.add_box(mat @ Vector((0.0, -0.010, -0.001)), (0.092, 0.012, 0.005), T_ALU, rot_euler=rot_euler, bevel=0.001, segs=1)
    # 5 preset pushbuttons
    for k in range(5):
        bx = -0.034 + k * 0.017
        pb_ctrl.add_box(mat @ Vector((bx, -0.010, -0.004)), (0.012, 0.007, 0.007), T_TRIM, rot_euler=rot_euler, bevel=0.001, segs=1)
    # Twin rotary volume/tuning knobs
    for sg in (-1.0, 1.0):
        pb_ctrl.add_rotary_knob(mat @ Vector((sg * 0.068, 0.0, -0.001)), rot_euler=rot_euler, radius=0.011, depth=0.014, tile=T_TRIM, cap_tile=T_ALU)


def add_hvac_sliders(pb_con, pb_ctrl, cx, cy, cz, rot_euler=(0.0, 0.0, 0.0)):
    """Authentic 1980s VW T3 4-lever horizontal HVAC slider control block."""
    mat = Matrix.Translation(Vector((cx, cy, cz))) @ _rot_mat(rot_euler)
    pb_con.add_box(mat @ Vector((0.0, 0.0, 0.010)), (0.178, 0.072, 0.020), T_TRIM, rot_euler=rot_euler, bevel=0.003, segs=1)
    slider_x = (-0.025, +0.030, -0.010, +0.018)
    for idx, sy in enumerate((+0.022, +0.007, -0.008, -0.023)):
        # Recessed horizontal slot channel
        pb_con.add_box(mat @ Vector((0.0, sy, -0.001)), (0.132, 0.005, 0.005), T_FLOOR, rot_euler=rot_euler)
        # Slider lever knob (red-tipped warm lever on row 0)
        kt = T_HARNESS if idx == 0 else T_ALU
        pb_ctrl.add_box(mat @ Vector((slider_x[idx], sy, -0.008)), (0.012, 0.010, 0.014), kt, rot_euler=rot_euler, bevel=0.002, segs=1)


# ==============================================================================
# Wheel Preservation & K16 Pack / Export Utilities
# ==============================================================================
def extract_part(E, I, t):
    e0 = int(t.get("ecke0", 0))
    i0 = int(t["index0"])
    ni = int(t["indizes"])
    sub_I_raw = I[i0:i0 + ni].astype(np.int64)
    if len(sub_I_raw) == 0:
        return np.zeros((0, 8), dtype=np.float32), np.zeros((0,), dtype=np.uint16)
    uniq, inv = np.unique(sub_I_raw, return_inverse=True)
    sub_E = E[e0 + uniq].copy()
    sub_I = inv.astype(np.uint16)
    return sub_E, sub_I


def extract_v31_wheel(car_dir, delta_pivot=(0.0, 0.0, 0.0), target_pivot=None):
    """Preserves exact v2.0.31 steering wheel (INT_Wheel_V31_Matte & INT_Wheel_V31_Trim) & lenkrad meta.
    Pass target_pivot=(x, y, z) for idempotent absolute placement across repeated exports.
    """
    cp = os.path.join(car_dir, "cockpit.json")
    cb = os.path.join(car_dir, "cockpit.bin")
    cj, cE, cI = bin_kompakt.lesen(cp, cb)
    lr = dict(cj.get("lenkrad") or {})
    if target_pivot is not None and lr.get("pivot"):
        dx = float(target_pivot[0]) - float(lr["pivot"][0])
        dy = float(target_pivot[1]) - float(lr["pivot"][1])
        dz = float(target_pivot[2]) - float(lr["pivot"][2])
    else:
        dx, dy, dz = delta_pivot
    if lr.get("pivot"):
        lr["pivot"] = [round(float(lr["pivot"][0]) + dx, 4),
                       round(float(lr["pivot"][1]) + dy, 4),
                       round(float(lr["pivot"][2]) + dz, 4)]
    wheel_parts = []
    for t in cj.get("teile", []):
        if t.get("name") in ("INT_Wheel_V31_Matte", "INT_Wheel_V31_Trim") and t.get("gruppe") == "lenkrad":
            sub_E, sub_I = extract_part(cE, cI, t)
            if abs(dx) > 1e-6 or abs(dy) > 1e-6 or abs(dz) > 1e-6:
                sub_E[:, 0] += dx
                sub_E[:, 1] += dy
                sub_E[:, 2] += dz
            wheel_parts.append({
                "name": t["name"],
                "gruppe": "lenkrad",
                "rolle": t.get("rolle", "cockpit"),
                "rough": t.get("rough", 0.5),
                "metal": t.get("metal", 0.15),
                "tex": t.get("tex", WHEEL_ATLAS),
                "E": sub_E,
                "I": sub_I,
            })
    assert len(wheel_parts) == 2, f"{car_dir}: expected 2 V31 wheel parts, got {len(wheel_parts)}"
    return wheel_parts, lr


def append_raw_part(teile, all_E, all_I, name, rolle, gruppe, E, I, rough=0.5, metal=0.1, tex=None):
    if len(E) == 0 or len(I) == 0:
        return
    assert len(E) < 65536, f"{name}: >65535 verts ({len(E)})"
    ecke0 = sum(len(x) for x in all_E)
    index0 = sum(len(x) for x in all_I)
    all_E.append(E.astype(np.float32))
    all_I.append(I.astype(np.uint16))
    entry = {
        "name": name,
        "gruppe": gruppe,
        "rolle": rolle,
        "ecke0": ecke0,
        "ecken": int(len(E)),
        "index0": index0,
        "indizes": int(len(I)),
        "rough": round(float(rough), 3),
        "metal": round(float(metal), 3),
    }
    if tex:
        entry["tex"] = tex
    teile.append(entry)


def export_k16_cockpit(car_dir, style, vr_eye, lenkrad, spiegel, builders, mirror_discs, wheel_parts,
                       hide_old_interior=False, vr_cut=None, cutout_win=None,
                       cockpit_fov=None, cockpit_neig=None, cockpit_ausblenden=None):
    """Packs Blender PartBuilders + 24-seg superellipse mirrors + wheel into k16 cockpit.{bin,json}.
    Writes cockpitFov, cockpitNeig, and cockpitAusblenden directly into cockpit.json (never edits auto.json!)."""
    teile, all_E, all_I = [], [], []
    cabin_tris = 0
    wheel_tris = 0

    for pb in builders:
        E, I = pb.finalize_to_arrays()
        if len(I) == 0:
            continue
        append_raw_part(teile, all_E, all_I, pb.name, pb.rolle, pb.gruppe, E, I, pb.rough, pb.metal, pb.tex)
        if pb.gruppe == "lenkrad":
            wheel_tris += len(I) // 3
        else:
            cabin_tris += len(I) // 3

    for slot, mE, mI in mirror_discs:
        append_raw_part(teile, all_E, all_I, f"INT_Spiegel_{slot}", f"spiegel_{slot.lower()}", "fest", mE, mI, rough=0.04, metal=0.92)
        cabin_tris += len(mI) // 3

    for wp in wheel_parts:
        append_raw_part(teile, all_E, all_I, wp["name"], wp["rolle"], wp["gruppe"], wp["E"], wp["I"], wp["rough"], wp["metal"], wp["tex"])
        wheel_tris += len(wp["I"]) // 3

    E_final = np.vstack(all_E).astype(np.float32)
    I_final = np.concatenate(all_I).astype(np.uint16)
    assert np.all(np.isfinite(E_final)), f"{car_dir}: NaN/Inf in vertices"

    cj_out = {
        "version": 2,
        "style": style,
        "atlas": CK_ATLAS,
        "atlas_n": CK_ATLAS_N,
        "vr_eye": [round(float(x), 4) for x in vr_eye],
        "hide_old_interior": bool(hide_old_interior),
        "lenkrad": lenkrad,
        "spiegel": spiegel,
        "ecken": int(len(E_final)),
        "indizes": int(len(I_final)),
        "teile": teile,
    }
    if cockpit_fov is not None:
        cj_out["cockpitFov"] = int(cockpit_fov)
    if cockpit_neig is not None:
        cj_out["cockpitNeig"] = round(float(cockpit_neig), 2)
    if cockpit_ausblenden is not None:
        cj_out["cockpitAusblenden"] = list(cockpit_ausblenden)
    if vr_cut is not None:
        cj_out["vr_cut"] = [round(float(x), 4) for x in vr_cut]
    if cutout_win is not None:
        cj_out["cutout_win"] = cutout_win

    meta_out, b_out = bin_kompakt.packen(cj_out, E_final, I_final)
    meta_out.pop("schritt", None)
    assert len(b_out) == meta_out["indexAb"] + meta_out["indizes"] * 2
    _, E_chk, I_chk = bin_kompakt.lesen_aus(meta_out, b_out)
    assert np.array_equal(I_chk, I_final)
    assert np.max(np.abs(E_chk[:, :3] - E_final[:, :3])) <= max(meta_out["quant"]["pos"][3:]) * 0.51 + 1e-5

    cp = os.path.join(car_dir, "cockpit.json")
    cb = os.path.join(car_dir, "cockpit.bin")
    with open(cb, "wb") as f:
        f.write(b_out)
    with io.open(cp, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_out, f, ensure_ascii=False, indent=1)

    return cabin_tris, wheel_tris, len(b_out)


def update_auto_meta(car_dir, vr_eye=None, spiegel3d=None, hide_add=None, cockpit_fov=None, cockpit_neig=None):
    """Updates auto.json (and syncs cockpitAusblenden into auto_perf.json if present & applicable)."""
    ap = os.path.join(car_dir, "auto.json")
    aj = json.load(open(ap, encoding="utf-8"))
    if vr_eye is not None:
        aj["vr_eye"] = [round(float(x), 4) for x in vr_eye]
    if spiegel3d is not None:
        aj["spiegel3d"] = spiegel3d
    if cockpit_fov is not None:
        aj["cockpitFov"] = cockpit_fov
    if cockpit_neig is not None:
        aj["cockpitNeig"] = cockpit_neig
    if hide_add:
        avail = {t["name"] for t in aj.get("teile", [])}
        aus = list(aj.get("cockpitAusblenden") or [])
        for nm in hide_add:
            if nm in avail and nm not in aus:
                aus.append(nm)
        aj["cockpitAusblenden"] = aus
    with io.open(ap, "w", encoding="utf-8", newline="\n") as f:
        json.dump(aj, f, ensure_ascii=False, indent=1)

    # Also keep auto_perf.json cockpitAusblenden synced if it exists
    app = os.path.join(car_dir, "auto_perf.json")
    if os.path.isfile(app) and hide_add:
        apj = json.load(open(app, encoding="utf-8"))
        avail_p = {t["name"] for t in apj.get("teile", [])}
        aus_p = list(apj.get("cockpitAusblenden") or [])
        changed = False
        for nm in hide_add:
            if nm in avail_p and nm not in aus_p:
                aus_p.append(nm)
                changed = True
        if changed:
            apj["cockpitAusblenden"] = aus_p
            with io.open(app, "w", encoding="utf-8", newline="\n") as f:
                json.dump(apj, f, ensure_ascii=False, indent=1)


# ==============================================================================
# CAR 1: 1970 PORSCHE 917K (RHD)
# ==============================================================================
def build_porsche917k():
    cid = "porsche917k"
    car_dir = os.path.join(AUTOS_DIR, cid)
    wheel_parts, lenkrad = extract_v31_wheel(car_dir)

    vr_eye = [-0.280, 0.785, 0.020]
    dx, sw_y, sw_z = -0.280, 0.600, 0.440  # RHD
    yf = 0.145

    pb_tub = PartBuilder("INT_917K_Tub", rough=0.80, metal=0.06)
    pb_dash = PartBuilder("INT_917K_Dash", rough=0.86, metal=0.05)
    pb_gauge = PartBuilder("INT_LiveDash", rolle="cockpit_emissive", rough=0.14, metal=0.05, open_driver_facing=True)
    pb_frame = PartBuilder("INT_917K_Spaceframe", rough=0.30, metal=0.82)
    pb_ctrl = PartBuilder("INT_917K_Controls", rough=0.32, metal=0.72)
    pb_seat = PartBuilder("INT_917K_Seats", rough=0.78, metal=0.04)
    pb_harn = PartBuilder("INT_917K_Harness", rough=0.82, metal=0.10)

    # 1. Fiberglass Cockpit Tub: ribbed floor pan, wide pontoon sills, deep sealed cowl bulkhead & rear engine wall
    pb_tub.add_box((0.0, yf, 0.30), (1.08, 0.036, 1.34), T_FLOOR, bevel=0.008, segs=1, u_scale=2.4, v_scale=2.4)
    # Footwell anti-slip aluminum heel plate under driver pedals
    pb_frame.add_box((dx, yf + 0.022, 0.66), (0.34, 0.008, 0.36), T_ALU, bevel=0.003, segs=1)
    # Central fiberglass chassis tunnel spine housing gearshift rod & oil lines
    pb_tub.add_box((0.0, yf + 0.095, 0.28), (0.17, 0.155, 1.24), T_ALCANTARA, bevel=0.022, segs=2)
    pb_frame.add_rivet_row((0.072, yf + 0.172, -0.24), (0.072, yf + 0.172, 0.78), 12, radius=0.0040, tile=T_ALU)
    pb_frame.add_rivet_row((-0.072, yf + 0.172, -0.24), (-0.072, yf + 0.172, 0.78), 12, radius=0.0040, tile=T_ALU)

    # Wide 917K side fiberglass pontoon sills (|X| in [0.465, 0.62], cleanly clearing wheel at -0.453!)
    for sg in (-1.0, 1.0):
        pb_tub.add_box((sg * 0.545, yf + 0.21, 0.28), (0.155, 0.42, 1.28), T_ALCANTARA, bevel=0.022, segs=2, u_scale=2.0, v_scale=2.0)
        # Upper sill coaming lip sealing flush to gullwing door sills
        pb_tub.add_box((sg * 0.530, yf + 0.435, 0.28), (0.175, 0.045, 1.26), T_TRIM, bevel=0.014, segs=2)
        # Forward footwell side kick panel sealing out front suspension/wheels completely
        pb_tub.add_box((sg * 0.495, yf + 0.24, 0.84), (0.12, 0.44, 0.42), T_TRIM, bevel=0.010, segs=1)

    # Deep sealed front firewall bulkhead + sloped toe-board + upper cowl deck up to windshield base (Z=1.18)
    pb_tub.add_box((0.0, yf + 0.28, 0.94), (1.06, 0.54, 0.05), T_TRIM, bevel=0.010, segs=1)
    pb_tub.add_box((0.0, yf + 0.13, 0.86), (1.04, 0.24, 0.06), T_FLOOR, rot_euler=(math.radians(-32.0), 0.0, 0.0), bevel=0.008, segs=1)
    # Rear engine firewall bulkhead behind seats with heat-shield ribs & intake shroud peek
    pb_tub.add_box((0.0, yf + 0.36, -0.34), (1.06, 0.70, 0.045), T_ALU, bevel=0.012, segs=1, u_scale=2.2, v_scale=2.2)
    for k in range(5):
        pb_frame.add_box((0.0, yf + 0.16 + k * 0.11, -0.315), (0.86, 0.014, 0.012), T_TRIM, bevel=0.003, segs=1)
    pb_frame.add_rivet_row((-0.44, yf + 0.66, -0.315), (0.44, yf + 0.66, -0.315), 14, radius=0.0042, normal_dir=(0.0, 0.0, 1.0))

    # 2. Authentic 1970 Porsche 917K Welded Aluminum Tubular Spaceframe (STRICTLY below eye line & along sills/bulkhead!)
    # Lower & upper sill chassis tubes + triangulated footwell truss + rear bulkhead cross-bracing
    for sg in (-1.0, 1.0):
        tx = sg * 0.458
        # Lower & upper longitudinal aluminum chassis rails hugging sills
        pb_frame.add_tube((tx, yf + 0.06, -0.30), (tx, yf + 0.06, 0.88), 0.015, T_ALU, segs=24)
        pb_frame.add_tube((tx, yf + 0.39, -0.30), (tx, yf + 0.39, 0.82), 0.015, T_ALU, segs=24)
        # Triangulated sill diagonals (authentic 917 aluminum truss!)
        pb_frame.add_tube((tx, yf + 0.06, -0.26), (tx, yf + 0.39, 0.18), 0.012, T_ALU, segs=24)
        pb_frame.add_tube((tx, yf + 0.39, 0.18), (tx, yf + 0.06, 0.62), 0.012, T_ALU, segs=24)
        pb_frame.add_tube((tx, yf + 0.06, 0.62), (tx, yf + 0.39, 0.84), 0.012, T_ALU, segs=24)
        # Welded joint gusset collars
        for zj, yj in ((-0.26, yf + 0.06), (0.18, yf + 0.39), (0.62, yf + 0.06)):
            pb_frame.add_sphere((tx, yj, zj), 0.018, T_CAGE, segs=24, rings=10)
        # Rear roll-hoop behind seats (Z=-0.28, cleanly behind driver head!)
        pb_frame.add_curved_tube([
            (sg * 0.45, yf + 0.39, -0.28),
            (sg * 0.41, 0.72, -0.26),
            (sg * 0.30, 0.84, -0.24),
        ], 0.016, T_ALU, segs=24)
    # Rear roll-hoop top bar & harness bar (behind eye line at Z=-0.24!)
    pb_frame.add_tube((-0.30, 0.84, -0.24), (0.30, 0.84, -0.24), 0.016, T_ALU, segs=24)
    pb_frame.add_tube((-0.44, 0.56, -0.29), (0.44, 0.56, -0.29), 0.014, T_ALU, segs=24)
    # Front under-dash chassis cross-tube & steering column support brace
    pb_frame.add_tube((-0.45, 0.53, 0.66), (0.45, 0.53, 0.66), 0.014, T_ALU, segs=24)
    pb_frame.add_tube((dx, 0.53, 0.66), (dx - 0.14, yf + 0.06, 0.84), 0.011, T_ALU, segs=24)
    pb_frame.add_tube((dx, 0.53, 0.66), (dx + 0.14, yf + 0.06, 0.84), 0.011, T_ALU, segs=24)
    # Iconic 917K chassis gas-pressure gauge pod on left spaceframe tube (shows tube-crack pressure!)
    pb_frame.add_tube((0.36, 0.56, 0.58), (0.36, 0.56, 0.63), 0.018, T_ALU, segs=24)
    pb_dash.add_ring_bezel((0.36, 0.56, 0.578), 0.018, 0.014, 0.006, T_ALU, segs=24)

    # 3. Sculpted 1970 Porsche 917K Fiberglass Dashboard, Deep Sealed Cowl & HOLLOW 5-Dial VDO Binnacle
    dash_top = 0.662
    z_dash_front = 0.595
    z_cowl_fwd = 1.18
    # Continuous anti-glare fiberglass cowl deck sealing windshield base cleanly (behind binnacle backplate!)
    pb_dash.add_box((0.0, dash_top - 0.016, 0.5 * (0.695 + z_cowl_fwd)), (0.98, 0.044, z_cowl_fwd - 0.695), T_ALCANTARA, bevel=0.014, segs=2)
    # Left & right upper dash wings flanking binnacle recess (binnacle X in [-0.435, -0.125])
    pb_dash.add_box((0.185, dash_top - 0.016, 0.655), (0.61, 0.044, 0.135), T_ALCANTARA, bevel=0.014, segs=2)
    pb_dash.add_box((-0.468, dash_top - 0.016, 0.655), (0.065, 0.044, 0.135), T_ALCANTARA, bevel=0.010, segs=2)
    # Lower sculpted dash fascia + knee bolster lip
    pb_dash.add_box((0.0, 0.565, 0.665), (0.96, 0.125, 0.145), T_ALCANTARA, bevel=0.018, segs=2)
    pb_dash.add_box((0.0, 0.495, 0.720), (0.94, 0.085, 0.115), T_TRIM, rot_euler=(math.radians(-18.0), 0.0, 0.0), bevel=0.014, segs=2)
    # Defroster duct vents on cowl top
    for vx in (-0.28, 0.0, 0.28):
        pb_dash.add_box((vx, dash_top + 0.008, 0.86), (0.14, 0.010, 0.036), T_TRIM, bevel=0.002, segs=1)

    # HOLLOW arched 5-dial Porsche VDO binnacle centered at dx=-0.28!
    bin_cy = sw_y + 0.072  # 0.672 -> cavity Y in [0.620, 0.724], crystal clear through top arch of wheel!
    bin_cz = 0.630         # backplate at Z = 0.685
    pb_dash.add_hollow_binnacle((dx, bin_cy, bin_cz), inner_w=0.295, inner_h=0.104, depth=0.110,
                                wall=0.014, tile=T_ALCANTARA, back_tile=T_TRIM, segs=28, visor_overhang=0.040)
    # 5 individual 3D-bezeled live circular VDO dials recessed inside open binnacle!
    add_classic_5dial_cluster(pb_dash, pb_gauge, dx, bin_cy - 0.004, z_dial=0.676,
                              layout="porsche5", scale=1.0, bezel_tile=T_TRIM, dial_tilt_deg=8.0)

    # Center-left Porsche 917K motorsport toggle switch & circuit-breaker panel (X=+0.05..+0.26)
    sw_mat = Matrix.Translation(Vector((0.08, 0.578, 0.594))) @ _rot_mat((math.radians(10.0), 0.0, 0.0))
    pb_dash.add_box(sw_mat @ Vector((0.0, 0.0, 0.010)), (0.24, 0.092, 0.020), T_TRIM, rot_euler=(math.radians(10.0), 0.0, 0.0), bevel=0.004, segs=1)
    pb_frame.add_box(sw_mat @ Vector((0.0, 0.0, 0.001)), (0.224, 0.076, 0.004), T_ALU, rot_euler=(math.radians(10.0), 0.0, 0.0), bevel=0.001, segs=1)
    for i in range(6):
        tx = 0.085 - i * 0.034
        pb_ctrl.add_toggle_switch(sw_mat @ Vector((tx, -0.010, -0.002)), rot_euler=(math.radians(10.0), 0.0, 0.0),
                                  flipped_up=(i in (0, 2, 3)), guarded=(i == 0))
        pb_ctrl.add_warning_jewel(sw_mat @ Vector((tx, +0.020, -0.002)), rot_euler=(math.radians(10.0), 0.0, 0.0),
                                  radius=0.0044, jewel_tile=T_HARNESS if i < 2 else T_ALU)
    # Red master kill switch key & rotary brake balance knob
    pb_ctrl.add_rotary_knob(sw_mat @ Vector((-0.075, -0.058, -0.002)), rot_euler=(math.radians(10.0), 0.0, 0.0), radius=0.013, depth=0.015, tile=T_HARNESS, cap_tile=T_ALU)

    # 4. Steering Column, Iconic Birchwood Shift Knob on Right Tubular Linkage & Drilled Pedals
    col_dir = Vector((0.0, -math.sin(math.radians(16.0)), math.cos(math.radians(16.0))))
    pb_ctrl.add_tube(Vector((dx, sw_y, sw_z)) + col_dir * 0.095, Vector((dx, sw_y, sw_z)) + col_dir * 0.34, 0.026, T_ALU, segs=24, r1=0.032)
    pb_ctrl.add_tube(Vector((dx, sw_y, sw_z)) + col_dir * 0.16, Vector((dx, sw_y, sw_z)) + col_dir * 0.25, 0.036, T_TRIM, segs=24)
    # Iconic 1970 Porsche 917K BIRCH-WOOD (balsa) teardrop gear knob on right-sill tubular linkage!
    sh_x, sh_z = -0.455, 0.425
    add_gated_shifter(pb_ctrl, sh_x, yf + 0.435, sh_z, height=0.135, knob_tile=T_WOOD, knob_r=0.021,
                      knob_scale=(1.0, 1.28, 1.0), gate_w=0.062, gate_l=0.088, lean_z=-0.010)
    # Exposed longitudinal chrome shift linkage rod running rearward along right sill!
    pb_ctrl.add_tube((sh_x + 0.035, yf + 0.415, -0.30), (sh_x + 0.035, yf + 0.415, sh_z + 0.02), 0.0075, T_ALU, segs=24)
    for z_br in (-0.12, 0.16, 0.36):
        pb_ctrl.add_box((sh_x + 0.022, yf + 0.415, z_br), (0.034, 0.020, 0.016), T_TRIM, bevel=0.003, segs=1)
    # Floor-hinged drilled aluminum Porsche racing pedals
    add_drilled_pedals(pb_ctrl, dx, yf + 0.015, z_fw=0.86, floor_hinged=True, alu_pads=True)

    # 5. Low-Back 917K Fiberglass Bucket Seats, 4-Point Harness & Fire Extinguisher
    add_vintage_bucket_seat(pb_seat, pb_harn, dx, yf + 0.015, -0.02, w_seat=0.38, h_back=0.52, tilt_deg=-22.0, with_harness=True)
    add_vintage_bucket_seat(pb_seat, pb_harn, +0.26, yf + 0.015, -0.04, w_seat=0.36, h_back=0.48, tilt_deg=-22.0, with_harness=True)
    pb_harn.add_tube((0.12, yf + 0.065, 0.56), (0.42, yf + 0.065, 0.56), 0.044, T_EXTING, segs=24)
    pb_ctrl.add_tube((0.12, yf + 0.065, 0.56), (0.07, yf + 0.065, 0.56), 0.018, T_ALU, segs=24)

    # 6. Sealed Canopy Roof Headliner & Tucked A-Pillar Interior Trim (ZERO triangular sky hole & ZERO detached A-pillar!)
    # Widened hw_r (0.430 -> 0.390) & extended forward to Z=+0.395 to seal cleanly past red Object013 roof/A-pillar lip!
    n_z, n_x = 12, 16
    z_roof_vals = np.linspace(-0.28, 0.395, n_z)
    u_ang = np.linspace(-1.0, 1.0, n_x)
    g_out, g_in = [], []
    for zv in z_roof_vals:
        t_fwd = _smoothstep(-0.25, 0.395, zv)
        y_ctr = 0.908 - 0.020 * (t_fwd ** 1.45)
        hw_r = 0.432 - 0.042 * t_fwd
        row_o, row_i = [], []
        for u in u_ang:
            xv = u * hw_r
            yv = y_ctr - 0.056 * (u * u)
            row_o.append((xv, yv + 0.012, zv))
            row_i.append((xv, yv, zv))
        g_out.append(row_o)
        g_in.append(row_i)
    pb_tub.add_curved_shell(g_out, g_in, T_ALCANTARA, u_scale=2.2, v_scale=2.2)

    # Slender dark interior A-pillar trim tucked STRICTLY INSIDE measured red Object013 exterior body pillar!
    # Measured Object013 R A-pillar: (-0.442, 0.728, 0.432) -> (-0.404, 0.780, 0.409) -> (-0.346, 0.831, 0.428) -> (-0.254, 0.875, 0.433)
    for sg in (-1.0, 1.0):
        pb_tub.add_curved_tube([
            (sg * 0.452, 0.670, 0.460),
            (sg * 0.435, 0.730, 0.430),
            (sg * 0.398, 0.785, 0.408),
            (sg * 0.342, 0.840, 0.415),
            (sg * 0.365, 0.862, 0.140),
            (sg * 0.375, 0.858, -0.220),
        ], 0.015, T_TRIM, segs=24)

    # 7. Mirrors: Snugly Seated Right Fender Mirror + Matching Sculpted Left Aero Mirror + Framed Header Center Mirror
    # Center interior mirror mounted cleanly to upper canopy header (Y=0.862, Z=0.355 -> stalk anchored into extended header at Y=0.896, Z=0.32!)
    mx_c, my_c, mz_c = -0.020, 0.855, 0.355
    mw_c, mh_c, md_c = 0.150, 0.040, 0.020
    m_yaw = 10.0  # angled slightly toward RHD driver (-X)!
    pb_tub.add_sculpted_mirror_housing((mx_c, my_c, mz_c), mw_c, mh_c, md_c, m_yaw, T_TRIM, T_TRIM, bullet=False, segs=28)
    pb_ctrl.add_sphere((mx_c, my_c + 0.010, mz_c + 0.012), 0.008, T_ALU, segs=24, rings=10)
    pb_ctrl.add_tube((mx_c, my_c + 0.012, mz_c + 0.012), (mx_c, my_c + 0.044, mz_c - 0.020), 0.0055, T_ALU, segs=24)
    pb_tub.add_box((mx_c, my_c + 0.046, mz_c - 0.022), (0.036, 0.012, 0.036), T_TRIM, bevel=0.003, segs=1)
    # Inset mirror disc M (3mm inside housing lip)
    ang_m = math.radians(m_yaw)
    mz_off = -md_c * 0.5 + 0.003
    mM_E, mM_I = build_superellipse_mirror_disc(
        mx_c + mz_off * math.sin(ang_m), my_c, mz_c + mz_off * math.cos(ang_m),
        (mw_c - 0.004) * 0.5, (mh_c - 0.004) * 0.5, m_yaw, "M", p_exp=3.4, segs=24,
    )

    # Right native red fender mirror pod (`por_17_962c_87_cockpit_mirrorR_misc_`):
    # Exact plane fit to native `por_17_962c_87_cockpit_mirrorR_mirrorRight_`:
    #   ctr=(-0.541, 0.747, 0.344), yaw=-38.0 deg, pitch=-7.0 deg, rx=0.068, ry=0.037!
    # Fills 100% of the red exterior mirror pod opening cleanly!
    mR_E, mR_I = build_superellipse_mirror_disc(
        -0.541, 0.747, 0.342, 0.068, 0.037, -38.0, "R", p_exp=2.6, segs=24, pitch_deg=-7.0,
    )
    # Matching sculpted 3D matte-black/carbon aero fender mirror pod + mounting stalk on LEFT!
    ml_x, ml_y, ml_z = +0.542, 0.748, 0.355
    pb_tub.add_sculpted_mirror_housing((ml_x, ml_y, ml_z), 0.094, 0.068, 0.088, +14.0, T_CARBON, T_TRIM, bullet=False, segs=28)
    pb_ctrl.add_tube((+0.495, 0.675, 0.375), (ml_x, ml_y - 0.026, ml_z + 0.010), 0.012, T_TRIM, segs=24, r1=0.010)
    ang_l = math.radians(+14.0)
    lz_off = -0.088 * 0.5 + 0.003
    mL_E, mL_I = build_superellipse_mirror_disc(
        ml_x + lz_off * math.sin(ang_l), ml_y, ml_z + lz_off * math.cos(ang_l),
        0.044, 0.031, +14.0, "L", p_exp=2.6, segs=24,
    )

    spiegel = {
        "L": {"pos": [0.575, 0.748, 0.290], "yaw": 14.0},
        "R": {"pos": [-0.575, 0.748, 0.290], "yaw": -14.0},
        "M": {"pos": [0.0, 0.980, -2.060], "yaw": 0.0},
    }
    hide_917 = [
        "Object002", "Object002_001", "Object015", "Object001", "Object018", "Object023",
        "Box001", "Sphere001", "Sphere002",
        "por_17_962c_87_cockpit_mirrorR_mirrorRight_",
        "por_17_962c_87_cockpit_steering_wheel_plastic_",
        "por_17_962c_87_cockpit_interior_metal_",
        "por_17_962c_87_cockpit_interior_metal__001",
        "por_17_962c_87_cockpit_interior_mottled_",
        "por_17_962c_87_cockpit_interior_mottled__001",
        "por_17_962c_87_cockpit_interior_plastic_",
        "por_17_962c_87_cockpit_interior_plastic__001",
        "por_17_962c_87_cockpit_interior_solid_",
        "por_17_962c_87_cockpit_interior_leather_",
        "por_17_962c_87_cockpit_seatR_metal_",
    ]
    cabin_tris, wheel_tris, bsz = export_k16_cockpit(
        car_dir, "waveB_classic_917k", vr_eye, lenkrad, spiegel,
        [pb_tub, pb_dash, pb_gauge, pb_frame, pb_ctrl, pb_seat, pb_harn],
        [("L", mL_E, mL_I), ("R", mR_E, mR_I), ("M", mM_E, mM_I)],
        wheel_parts, hide_old_interior=False,
        cockpit_fov=66, cockpit_ausblenden=hide_917,
    )
    return cabin_tris, wheel_tris, bsz


# ==============================================================================
# CAR 2: 1969 LOLA T70 Mk3B (RHD)
# ==============================================================================
def _lola_canopy_pt(s_z, s_ang, offset=0.0):
    """Exact analytic Lola T70 Mk3B teardrop greenhouse surface matched 1:1 to lolat70/auto.bin
    aufbau-local Karosserie (y_aufbau = y_world - 0.040m BODEN -> ZERO red roof/pillar bleed!)."""
    z_top_curve = [
        (0.00, -0.34), (0.24, -0.14), (0.48, 0.07), (0.60, 0.19),
        (0.78, 0.40),  (0.91, 0.56),  (1.00, 0.69),
    ]
    # Exact aufbau-local Y measured directly from lolat70/auto.bin Karosserie (shifted -0.040m from world!)
    y_top_curve = [
        (0.00, 0.924), (0.24, 0.930), (0.48, 0.918), (0.60, 0.882),
        (0.78, 0.744), (0.91, 0.628), (1.00, 0.536),
    ]
    zc = _interp_curve(z_top_curve, s_z)
    yc = _interp_curve(y_top_curve, s_z)
    hw_base = 0.590 - 0.038 * _smoothstep(0.55, 1.0, s_z)
    y_base = 0.568 - 0.025 * _smoothstep(0.60, 1.0, s_z)
    ang = abs(s_ang)
    sx = 1.0 if s_ang >= 0.0 else -1.0
    x_abs = hw_base * (math.sin(ang * math.pi * 0.5) ** 0.78)
    y_drop = (yc - y_base) * ((1.0 - math.cos(ang * math.pi * 0.5)) ** 1.32)
    y = yc - y_drop
    wrap_front = _smoothstep(0.45, 1.0, s_z) * (0.23 * (ang ** 1.85))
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


def build_lolat70():
    cid = "lolat70"
    car_dir = os.path.join(AUTOS_DIR, cid)
    # Idempotent placement at (-0.252, 0.505, 0.235) so right wheel rim has generous clearance from right pontoon sill!
    wheel_parts, lenkrad = extract_v31_wheel(car_dir, target_pivot=(-0.252, 0.505, 0.235))

    vr_eye = [-0.252, 0.700, -0.175]
    dx, sw_y, sw_z = -0.252, 0.505, 0.235  # RHD
    yf = 0.142

    pb_tub = PartBuilder("INT_LOLA_Tub", rough=0.34, metal=0.82)
    pb_canopy = PartBuilder("INT_LOLA_Canopy", rough=0.86, metal=0.04)
    pb_dash = PartBuilder("INT_LOLA_Dash", rough=0.86, metal=0.05)
    pb_gauge = PartBuilder("INT_LiveDash", rolle="cockpit_emissive", rough=0.14, metal=0.05, open_driver_facing=True)
    pb_ctrl = PartBuilder("INT_LOLA_Controls", rough=0.30, metal=0.80)
    pb_seat = PartBuilder("INT_LOLA_Seats", rough=0.78, metal=0.04)
    pb_harn = PartBuilder("INT_LOLA_Harness", rough=0.82, metal=0.10)

    # 1. Authentic 1969 Lola T70 Mk3B Riveted Brushed-Aluminum Monocoque Tub (fine u_scale=6.5 -> ZERO horizontal stripes!)
    # Floor pan + stiffener ribs + heel tray
    pb_tub.add_box((0.0, yf, 0.12), (1.04, 0.036, 1.06), T_ALU, bevel=0.008, segs=1, u_scale=6.5, v_scale=6.5)
    for rx in (-0.34, -0.14, 0.14, 0.34):
        pb_tub.add_box((rx, yf + 0.022, 0.12), (0.018, 0.012, 0.96), T_TRIM, bevel=0.003, segs=1)
    # Central riveted aluminum spine/backbone tunnel + braided coolant tubes
    pb_tub.add_box((0.0, yf + 0.088, 0.12), (0.145, 0.140, 1.02), T_ALU, bevel=0.018, segs=2, u_scale=6.5, v_scale=6.5)
    pb_tub.add_rivet_row((+0.055, yf + 0.158, -0.32), (+0.055, yf + 0.158, 0.56), 12, radius=0.0040)
    pb_tub.add_rivet_row((-0.055, yf + 0.158, -0.32), (-0.055, yf + 0.158, 0.56), 12, radius=0.0040)
    pb_ctrl.add_tube((+0.082, yf + 0.055, -0.34), (+0.082, yf + 0.055, 0.58), 0.012, T_CAGE, segs=24)
    pb_ctrl.add_tube((-0.082, yf + 0.055, -0.34), (-0.082, yf + 0.055, 0.58), 0.012, T_CAGE, segs=24)

    # Wide structural riveted aluminum fuel-tank pontoon sills (|X| in [0.432, 0.585] -> 2.6cm clear of wheel rim at -0.406!)
    for sg in (-1.0, 1.0):
        pb_tub.add_box((sg * 0.508, yf + 0.195, 0.12), (0.152, 0.365, 1.06), T_ALU, bevel=0.018, segs=2, u_scale=6.5, v_scale=6.5)
        # Beveled dark rubber inner door-sill seal cap hugging below side window
        pb_canopy.add_box((sg * 0.520, yf + 0.392, 0.10), (0.155, 0.044, 1.02), T_TRIM, bevel=0.012, segs=2)
        # Rows of domed monocoque aluminum rivets along top inner edge & vertical flange!
        pb_tub.add_rivet_row((sg * 0.442, yf + 0.378, -0.34), (sg * 0.442, yf + 0.378, 0.56), 14, radius=0.0042)
        pb_tub.add_rivet_row((sg * 0.432, yf + 0.280, -0.34), (sg * 0.432, yf + 0.280, 0.56), 14, radius=0.0042, normal_dir=(-sg, 0.0, 0.0))
        # Forward footwell aluminum wheel-arch kick box sealing out exterior body completely
        pb_tub.add_box((sg * 0.465, yf + 0.22, 0.54), (0.14, 0.42, 0.26), T_ALU, bevel=0.010, segs=1, u_scale=6.5, v_scale=6.5)

    # SEALED riveted aluminum front footwell bulkhead & sloped pedal firewall (strictly behind binnacle backplate Z>=0.455!)
    pb_tub.add_box((0.0, yf + 0.23, 0.495), (0.96, 0.45, 0.045), T_ALU, bevel=0.010, segs=1, u_scale=6.5, v_scale=6.5)
    pb_tub.add_box((0.0, yf + 0.34, 0.472), (0.92, 0.14, 0.030), T_TRIM, bevel=0.008, segs=1)
    pb_tub.add_rivet_row((-0.40, yf + 0.39, 0.456), (+0.40, yf + 0.39, 0.456), 14, radius=0.0040, normal_dir=(0.0, 0.0, -1.0))
    # Rear riveted aluminum engine firewall bulkhead (Z=-0.37) + rear roll bar
    pb_tub.add_box((0.0, yf + 0.37, -0.37), (1.06, 0.72, 0.045), T_ALU, bevel=0.012, segs=1, u_scale=6.5, v_scale=6.5)
    pb_tub.add_rivet_row((-0.44, yf + 0.64, -0.346), (+0.44, yf + 0.64, -0.346), 14, radius=0.0042, normal_dir=(0.0, 0.0, 1.0))
    pb_ctrl.add_curved_tube([(-0.42, yf + 0.36, -0.34), (-0.38, 0.78, -0.31), (0.0, 0.88, -0.30), (0.38, 0.78, -0.31), (0.42, yf + 0.36, -0.34)], 0.017, T_CAGE, segs=24)

    # 2. Precision-Lofted Interior Canopy Headliner & Seamless A-Pillars locked 1:1 to lolat70/auto.bin Karosserie!
    # Clean uniform inward offset (-0.015m outer / -0.028m inner) inside actual Karosserie inner roof/pillars
    # -> ZERO red exterior roof/A-pillar bleed-through AND ZERO upper-right black step-notch!
    sz_roof = np.linspace(0.00, 0.60, 14)
    sa_roof = np.linspace(-0.61, 0.61, 18)
    g_ro = [[_lola_canopy_pt(sz, sa, offset=-0.015) for sa in sa_roof] for sz in sz_roof]
    g_ri = [[_lola_canopy_pt(sz, sa, offset=-0.028) for sa in sa_roof] for sz in sz_roof]
    pb_canopy.add_curved_shell(g_ro, g_ri, T_ALCANTARA, u_scale=2.2, v_scale=2.2)

    # Smooth continuous swept dark trim A-pillar fairings starting seamlessly at s_z=0.56 with matching offset (-0.015..-0.028)
    for sg in (-1.0, 1.0):
        sz_ap = np.linspace(0.54, 0.99, 14)
        sa_ap = np.linspace(sg * 0.49, sg * 0.68, 6) if sg > 0 else np.linspace(sg * 0.68, sg * 0.49, 6)
        g_ao = [[_lola_canopy_pt(sz, sa, offset=-0.015) for sa in sa_ap] for sz in sz_ap]
        g_ai = [[_lola_canopy_pt(sz, sa, offset=-0.028) for sa in sa_ap] for sz in sz_ap]
        pb_canopy.add_curved_shell(g_ao, g_ai, T_TRIM, u_scale=2.2, v_scale=2.2)

        # Slanted B-pillar interior trim fairing
        sz_bp = np.linspace(-0.02, 0.08, 5)
        sa_bp = np.linspace(sg * 0.52, sg * 1.00, 8) if sg > 0 else np.linspace(sg * 1.00, sg * 0.52, 8)
        g_bo = [[_lola_canopy_pt(sz, sa, offset=-0.015) for sa in sa_bp] for sz in sz_bp]
        g_bi = [[_lola_canopy_pt(sz, sa, offset=-0.028) for sa in sa_bp] for sz in sz_bp]
        pb_canopy.add_curved_shell(g_bo, g_bi, T_TRIM, u_scale=2.2, v_scale=2.2)

        # Continuous slim interior cant-rail weatherstrip tube along gullwing window top (ZERO step-notch!)
        pts_cant = [_lola_canopy_pt(sz, sg * 0.555, offset=-0.024) for sz in np.linspace(0.02, 0.97, 16)]
        pb_canopy.add_curved_tube(pts_cant, 0.012, T_TRIM, segs=24)

    # Smooth curved windshield header finish lip matching exact roof front edge (s_z=0.60)
    hdr_pts = [_lola_canopy_pt(0.60, sa, offset=-0.025) for sa in np.linspace(-0.555, 0.555, 16)]
    pb_canopy.add_curved_tube(hdr_pts, 0.011, T_TRIM, segs=24)

    # 3. Curved Anti-Glare Crinkle-Black Lola Dashboard + HOLLOW Smiths 5-Dial Binnacle + Aluminum Switch Plate
    dash_top = 0.602
    z_dash_front = 0.372
    z_cowl_fwd = 0.695
    # Continuous rear cowl deck strictly behind binnacle backplate (seals windshield base cleanly!)
    pb_dash.add_box((0.0, dash_top - 0.014, 0.5 * (0.455 + z_cowl_fwd)), (0.98, 0.042, z_cowl_fwd - 0.455), T_ALCANTARA, bevel=0.012, segs=2)
    # Upper dash wings left & right of binnacle (binnacle centered at dx=-0.252, width 0.28 -> [-0.392, -0.112])
    pb_dash.add_box((+0.19, dash_top - 0.014, 0.422), (0.60, 0.042, 0.115), T_ALCANTARA, bevel=0.012, segs=2)
    pb_dash.add_box((-0.44, dash_top - 0.014, 0.422), (0.09, 0.042, 0.115), T_ALCANTARA, bevel=0.010, segs=2)
    # Main sculpted lower dashboard fascia split cleanly around binnacle recess so NOTHING clips Smiths dials!
    # Left/center fascia (X in [-0.105, +0.470]) + far-right cap (X in [-0.470, -0.395]) + lowered under-binnacle shelf (Y_max=0.514!)
    pb_dash.add_box((+0.1825, 0.525, 0.435), (0.575, 0.115, 0.135), T_ALCANTARA, bevel=0.016, segs=2)
    pb_dash.add_box((-0.4325, 0.525, 0.435), (0.075, 0.115, 0.135), T_ALCANTARA, bevel=0.012, segs=2)
    pb_dash.add_box((dx, 0.486, 0.438), (0.305, 0.056, 0.125), T_ALCANTARA, bevel=0.012, segs=2)
    pb_dash.add_box((0.0, 0.462, 0.445), (0.90, 0.045, 0.085), T_TRIM, bevel=0.012, segs=2)

    # HOLLOW arched Smiths 5-dial binnacle centered behind wheel (`dx=-0.252`) — 100% unobstructed through upper wheel opening!
    bin_cy = sw_y + 0.078  # 0.583 -> cavity Y in [0.530, 0.636], zero lower-lip or upper-rim clipping!
    bin_cz = 0.398         # backplate at Z = 0.448
    pb_dash.add_hollow_binnacle((dx, bin_cy, bin_cz), inner_w=0.268, inner_h=0.106, depth=0.100,
                                wall=0.014, tile=T_ALCANTARA, back_tile=T_TRIM, segs=28, visor_overhang=0.032)
    # 5 individual 3D chrome-bezeled Smiths analog dials cleanly centered inside wheel window [0.484, 0.617]!
    add_classic_5dial_cluster(pb_dash, pb_gauge, dx, bin_cy - 0.008, z_dial=0.436,
                              layout="twin_plus_3", scale=0.94, bezel_tile=T_ALU, dial_tilt_deg=8.0)

    # Brushed-aluminum vintage Lola T70 center toggle-switch & warning-lamp panel (X in [-0.05, +0.20])
    sw_mat = Matrix.Translation(Vector((0.08, 0.538, 0.372))) @ _rot_mat((math.radians(10.0), 0.0, 0.0))
    pb_dash.add_box(sw_mat @ Vector((0.0, 0.0, 0.010)), (0.215, 0.088, 0.020), T_TRIM, rot_euler=(math.radians(10.0), 0.0, 0.0), bevel=0.004, segs=1)
    pb_tub.add_box(sw_mat @ Vector((0.0, 0.0, 0.001)), (0.200, 0.074, 0.004), T_ALU, rot_euler=(math.radians(10.0), 0.0, 0.0), bevel=0.001, segs=1)
    for i in range(5):
        tx = 0.072 - i * 0.036
        pb_ctrl.add_toggle_switch(sw_mat @ Vector((tx, -0.010, -0.002)), rot_euler=(math.radians(10.0), 0.0, 0.0),
                                  flipped_up=(i in (0, 2, 4)), guarded=(i == 0))
        pb_ctrl.add_warning_jewel(sw_mat @ Vector((tx, +0.020, -0.002)), rot_euler=(math.radians(10.0), 0.0, 0.0),
                                  radius=0.0044, jewel_tile=T_HARNESS if i in (0, 1) else T_ALU)
    # Passenger-side aluminum grab rail + vintage Lucas fuse box detail
    pb_ctrl.add_curved_tube([(+0.36, 0.54, 0.38), (+0.35, 0.54, 0.33), (+0.21, 0.54, 0.33), (+0.20, 0.54, 0.38)], 0.0085, T_ALU, segs=24)

    # 4. Steering Column, Right-Hand Sill Gated Shifter & Drilled Pedals
    col_dir = Vector((0.0, -math.sin(math.radians(16.0)), math.cos(math.radians(16.0))))
    pb_ctrl.add_tube(Vector((dx, sw_y, sw_z)) + col_dir * 0.095, Vector((dx, sw_y, sw_z)) + col_dir * 0.28, 0.024, T_ALU, segs=24, r1=0.030)
    # Iconic 1969 Lola T70 RIGHT-SILL gated gearshift (`X=-0.468`, cleanly outboard of wheel rim!)
    add_gated_shifter(pb_ctrl, -0.468, yf + 0.395, 0.085, height=0.125, knob_tile=T_TRIM, knob_r=0.019,
                      gate_w=0.064, gate_l=0.088, lean_z=-0.014)
    # Exposed aluminum linkage rod along right pontoon sill
    pb_ctrl.add_tube((-0.440, yf + 0.398, -0.34), (-0.440, yf + 0.398, 0.08), 0.007, T_ALU, segs=24)
    # Floor-hinged Lola aluminum pedal box
    add_drilled_pedals(pb_ctrl, dx, yf + 0.015, z_fw=0.46, floor_hinged=True, alu_pads=True)

    # 5. Low-Back 1969 Vintage Pleated Lola Racing Seats (NO giant head-blocking HANS bolsters!) + Harness
    add_vintage_bucket_seat(pb_seat, pb_harn, dx, yf + 0.015, -0.15, w_seat=0.35, h_back=0.47, tilt_deg=-24.0, with_harness=True)
    add_vintage_bucket_seat(pb_seat, pb_harn, +0.25, yf + 0.015, -0.15, w_seat=0.34, h_back=0.45, tilt_deg=-24.0, with_harness=True)
    pb_harn.add_tube((0.12, yf + 0.060, 0.30), (0.38, yf + 0.060, 0.30), 0.042, T_EXTING, segs=24)
    pb_ctrl.add_tube((0.12, yf + 0.060, 0.30), (0.07, yf + 0.060, 0.30), 0.017, T_ALU, segs=24)

    # 6. Stalk-Mounted Framed Dash Mirror (ZERO floating roof/sky mirror!) + Front-Fender Bullet Wing Mirrors
    # Dash-top pedestal mirror at center cowl (`X=0.02, Y=0.692, Z=0.405`) with solid chrome pedestal foot on dash top (`Y=0.602, Z=0.44`)!
    mx_c, my_c, mz_c = 0.020, 0.694, 0.405
    mw_c, mh_c, md_c = 0.146, 0.040, 0.020
    m_yaw = 10.0  # angled toward RHD driver
    pb_canopy.add_sculpted_mirror_housing((mx_c, my_c, mz_c), mw_c, mh_c, md_c, m_yaw, T_ALU, T_TRIM, bullet=False, segs=28)
    pb_ctrl.add_sphere((mx_c, my_c - 0.014, mz_c + 0.010), 0.0085, T_ALU, segs=24, rings=10)
    pb_ctrl.add_tube((mx_c, my_c - 0.014, mz_c + 0.010), (mx_c, dash_top + 0.004, mz_c + 0.036), 0.0065, T_ALU, segs=24, r1=0.0085)
    pb_ctrl.add_box((mx_c, dash_top + 0.006, mz_c + 0.036), (0.044, 0.012, 0.044), T_TRIM, bevel=0.003, segs=1)
    ang_m = math.radians(m_yaw)
    mz_off = -md_c * 0.5 + 0.003
    mM_E, mM_I = build_superellipse_mirror_disc(
        mx_c + mz_off * math.sin(ang_m), my_c, mz_c + mz_off * math.cos(ang_m),
        (mw_c - 0.004) * 0.5, (mh_c - 0.004) * 0.5, m_yaw, "M", p_exp=3.4, segs=24,
    )

    # Exterior front-fender bullet wing mirrors shifted rearward proud of Karosserie bullet rim (Z=0.7988)
    # & Details_Technik static disc (Z=0.8035) -> BOTH L & R show crisp live reflections!
    for sg in (+1.0, -1.0):
        pb_canopy.add_ring_bezel((sg * 0.701, 0.679, 0.792), 0.036, 0.032, 0.008, T_TRIM, rot_euler=(0.0, math.radians(sg * 8.0), 0.0), segs=28)
    mL_E, mL_I = build_superellipse_mirror_disc(+0.701, 0.679, 0.789, 0.033, 0.028, +8.0, "L", p_exp=2.0, segs=24)
    mR_E, mR_I = build_superellipse_mirror_disc(-0.701, 0.679, 0.789, 0.033, 0.028, -8.0, "R", p_exp=2.0, segs=24)

    spiegel = {
        "L": {"pos": [0.732, 0.679, 0.780], "yaw": 14.0},
        "R": {"pos": [-0.732, 0.679, 0.780], "yaw": -14.0},
        "M": {"pos": [0.0, 0.950, -2.064], "yaw": 0.0},
    }
    cabin_tris, wheel_tris, bsz = export_k16_cockpit(
        car_dir, "waveB_classic_lolat70", vr_eye, lenkrad, spiegel,
        [pb_tub, pb_canopy, pb_dash, pb_gauge, pb_ctrl, pb_seat, pb_harn],
        [("L", mL_E, mL_I), ("R", mR_E, mR_I), ("M", mM_E, mM_I)],
        wheel_parts, hide_old_interior=True,
        cockpit_fov=66, cockpit_ausblenden=["INT_Cockpit"],
    )
    return cabin_tris, wheel_tris, bsz


# ==============================================================================
# CAR 3: MODERN YELLOW LMP / TRACKDAY BARCHETTA (`spider`, LHD — Spider NG1!)
# ==============================================================================
def _add_spider_lmp_steering_wheel(pb_rim, pb_spokes, pb_accent, pivot, tilt_deg):
    """Unbranded modern flat-bottom suede motorsport steering wheel (36x14 rim + yellow 12-o'clock band,
    3 sculpted carbon/alu spokes, billet QR hub, 4 thumb pushbuttons — ZERO wood, ZERO Alfa badge!)."""
    W = Matrix.Translation(Vector(pivot)) @ Matrix.Rotation(math.radians(tilt_deg), 4, "X")
    R = 0.155
    segs_maj = 36
    segs_min = 14

    rings = []
    for i in range(segs_maj):
        a = i * math.tau / segs_maj
        ca, sa = math.cos(a), math.sin(a)
        # Modern flat-bottom D-shaped motorsport rim (clamps lower Y at -0.132!)
        rx_c = R * ca
        ry_c = max(-0.132, R * sa)
        # Smooth normal direction in wheel XY plane
        rad_len = max(1e-5, math.hypot(rx_c, ry_c))
        nx, ny = rx_c / rad_len, ry_c / rad_len
        # Ergonomic 10-and-2 thumb swellings
        deg = math.degrees(a)
        g10 = math.exp(-((deg - 154.0) / 18.0) ** 2)
        g2 = math.exp(-((deg - 26.0) / 18.0) ** 2)
        r_tube = 0.0168 + 0.0036 * (g10 + g2)
        ring = []
        for j in range(segs_min):
            b = j * math.tau / segs_min
            cb, sb = math.cos(b), math.sin(b)
            px = rx_c + nx * (r_tube * cb)
            py = ry_c + ny * (r_tube * cb)
            pz = r_tube * 0.92 * sb
            ring.append(pb_rim.bm.verts.new(W @ Vector((px, py, pz))))
        rings.append(ring)

    u0_s, v0_s, du_s, dv_s = _tile_uv_bounds(T_ALCANTARA, pad=0.012)
    u0_y, v0_y, du_y, dv_y = _tile_uv_bounds(T_WHEEL_SUEDE, sub=UV_YELLOW_STRIPE, pad=0.005)
    for i in range(segs_maj):
        inext = (i + 1) % segs_maj
        a_mid = (i + 0.5) * 360.0 / segs_maj
        is_top_mark = abs(a_mid - 90.0) < 6.8
        u0, v0, du, dv = (u0_y, v0_y, du_y, dv_y) if is_top_mark else (u0_s, v0_s, du_s, dv_s)
        for j in range(segs_min):
            jnext = (j + 1) % segs_min
            f = pb_rim.bm.faces.new((rings[i][j], rings[inext][j], rings[inext][jnext], rings[i][jnext]))
            va = abs(((j / float(segs_min)) * 2.0) - 1.0)
            vb = abs((((j + 1) / float(segs_min)) * 2.0) - 1.0)
            ua = 0.5 if is_top_mark else ((i % 4) / 4.0)
            ub = 0.5 if is_top_mark else (((i % 4) + 1) / 4.0)
            f.loops[0][pb_rim.uv_layer].uv = (u0 + ua * du, v0 + va * dv)
            f.loops[1][pb_rim.uv_layer].uv = (u0 + ub * du, v0 + va * dv)
            f.loops[2][pb_rim.uv_layer].uv = (u0 + ub * du, v0 + vb * dv)
            f.loops[3][pb_rim.uv_layer].uv = (u0 + ua * du, v0 + vb * dv)

    # Sculpted matte-carbon 3-spoke center spider & chamfered 6-bolt billet hub (ZERO brand badge!)
    rot_w = (math.radians(tilt_deg), 0.0, 0.0)
    # Central carbon mounting hub plate
    pb_spokes.add_box(W @ Vector((0.0, -0.004, 0.012)), (0.115, 0.088, 0.011), T_CARBON, rot_euler=rot_w, bevel=0.004, segs=2, u_scale=6.0, v_scale=6.0)
    # Left & right horizontal motorsport spokes (slight ergonomic dip)
    for sg in (-1.0, 1.0):
        s_rot = (math.radians(tilt_deg), 0.0, math.radians(sg * 6.0))
        pb_spokes.add_box(W @ Vector((sg * 0.095, -0.008, 0.010)), (0.102, 0.030, 0.010), T_CARBON, rot_euler=s_rot, bevel=0.0035, segs=2, u_scale=6.0, v_scale=6.0)
        # Thumb pushbutton switches (radio / pit-limiter) on spoke wings
        pb_accent.add_tube(W @ Vector((sg * 0.078, +0.014, 0.006)), W @ Vector((sg * 0.078, +0.014, -0.004)), 0.0065, T_HARNESS if sg > 0 else T_WHEEL_SUEDE, segs=24)
    # Lower 6-o'clock twin-rail split motorsport spoke meeting flat bottom rim
    for sg in (-1.0, 1.0):
        pb_spokes.add_box(W @ Vector((sg * 0.018, -0.078, 0.010)), (0.014, 0.108, 0.010), T_CARBON, rot_euler=rot_w, bevel=0.003, segs=2, u_scale=6.0, v_scale=6.0)
    pb_spokes.add_box(W @ Vector((0.0, -0.125, 0.008)), (0.058, 0.020, 0.011), T_CARBON, rot_euler=rot_w, bevel=0.003, segs=1, u_scale=6.0, v_scale=6.0)

    # Billet quick-release hub boss + 6 socket bolts + clean matte-black motorsport center cap!
    pb_spokes.add_tube(W @ Vector((0.0, 0.0, 0.016)), W @ Vector((0.0, 0.0, 0.078)), 0.036, T_TRIM, segs=28, r1=0.042)
    pb_spokes.add_tube(W @ Vector((0.0, 0.0, 0.036)), W @ Vector((0.0, 0.0, 0.052)), 0.041, T_ALU, segs=28)
    pb_rim.add_tube(W @ Vector((0.0, 0.0, 0.009)), W @ Vector((0.0, 0.0, -0.004)), 0.029, T_TRIM, segs=28, r1=0.026)
    pb_spokes.add_ring_bezel(W @ Vector((0.0, 0.0, -0.003)), 0.032, 0.026, 0.007, T_ALU, rot_euler=rot_w, segs=28)
    for k in range(6):
        ab = math.radians(30.0 + k * 60.0)
        p0 = W @ Vector((0.037 * math.cos(ab), 0.037 * math.sin(ab), 0.009))
        p1 = W @ Vector((0.037 * math.cos(ab), 0.037 * math.sin(ab), 0.002))
        pb_spokes.add_tube(p0, p1, 0.0028, T_ALU, segs=24)


def build_spider():
    cid = "spider"
    car_dir = os.path.join(AUTOS_DIR, cid)
    # Modern yellow Spider NG1 LMP/trackday barchetta (open cockpit well Z=[0.00,+0.96], |X|<=0.60).
    # ZERO 1960s Alfa windshield frame, ZERO wood wheel, ZERO Alfa badge!
    dx, sw_y, sw_z = 0.310, 0.678, 0.505  # LHD (open upper arch maps to Y=[0.628..0.774] at Z=0.688!)
    sw_tilt = 18.0
    vr_eye = [0.310, 0.920, 0.135]
    yf = 0.215

    pb_tub = PartBuilder("INT_SPIDER_Tub", rough=0.42, metal=0.18)
    pb_dash = PartBuilder("INT_SPIDER_Dash", rough=0.84, metal=0.06)
    pb_aero = PartBuilder("INT_SPIDER_Aero", rough=0.22, metal=0.28)
    pb_gauge = PartBuilder("INT_LiveDash", rolle="cockpit_emissive", rough=0.06, metal=0.02, open_driver_facing=True)
    pb_shift = PartBuilder("INT_SPIDER_ShiftLED", rolle="cockpit_shift", rough=0.10, metal=0.0, open_driver_facing=True)
    pb_ctrl = PartBuilder("INT_SPIDER_Controls", rough=0.28, metal=0.78)
    pb_seat = PartBuilder("INT_SPIDER_Seats", rough=0.76, metal=0.05)
    pb_harn = PartBuilder("INT_SPIDER_Harness", rough=0.82, metal=0.10)
    pb_sw_rim = PartBuilder("INT_Wheel_SPIDER_Rim", gruppe="lenkrad", rolle="cockpit", rough=0.84, metal=0.04)
    pb_sw_spk = PartBuilder("INT_Wheel_SPIDER_Spokes", gruppe="lenkrad", rolle="cockpit", rough=0.34, metal=0.58)
    pb_sw_acc = PartBuilder("INT_Wheel_SPIDER_Accent", gruppe="lenkrad", rolle="cockpit", rough=0.32, metal=0.15)

    _add_spider_lmp_steering_wheel(pb_sw_rim, pb_sw_spk, pb_sw_acc, (dx, sw_y, sw_z), sw_tilt)
    lenkrad = {
        "pivot": [round(dx, 4), round(sw_y, 4), round(sw_z, 4)],
        "tilt_deg": round(sw_tilt, 2),
        "faktor": 2.6,
    }

    # 1. 100% Sealed Modern Carbon LMP Monocoque Tub inside yellow Karosserie well (Z in [-0.02, +0.92])
    pb_tub.add_box((0.0, yf, 0.45), (1.18, 0.040, 0.96), T_FLOOR, bevel=0.010, segs=1, u_scale=3.0, v_scale=3.0)
    # Anti-slip machined billet driver heel plate
    pb_ctrl.add_box((dx, yf + 0.023, 0.68), (0.30, 0.008, 0.28), T_ALU, bevel=0.002, segs=1, u_scale=4.0, v_scale=4.0)
    # Sculpted matte-carbon LMP central spine tunnel with Alcantara knee bolsters!
    pb_tub.add_box((0.0, yf + 0.135, 0.44), (0.215, 0.250, 0.92), T_CARBON, bevel=0.024, segs=3, u_scale=6.0, v_scale=6.0)
    for sg in (-1.0, 1.0):
        pb_dash.add_box((sg * 0.114, yf + 0.195, 0.54), (0.022, 0.125, 0.46), T_ALCANTARA, bevel=0.010, segs=2)
    # Deep sealed carbon front firewall bulkhead + sloped toe-board (Z=0.92 -> ZERO tire peek!)
    pb_tub.add_box((0.0, yf + 0.25, 0.92), (1.04, 0.50, 0.060), T_CARBON, bevel=0.012, segs=1, u_scale=6.0, v_scale=6.0)
    pb_tub.add_box((0.0, yf + 0.13, 0.84), (0.98, 0.24, 0.052), T_FLOOR, rot_euler=(math.radians(-30.0), 0.0, 0.0), bevel=0.010, segs=1)
    # Tapered dark under-hood cowl tray cleanly beneath yellow Karosserie nose coaming
    pb_dash.add_box((0.0, 0.655, 0.78), (0.92, 0.072, 0.22), T_ALCANTARA, bevel=0.014, segs=2)
    pb_dash.add_box((0.0, 0.665, 0.90), (0.72, 0.062, 0.14), T_ALCANTARA, bevel=0.012, segs=2)
    # Carbon rear engine firewall bulkhead right ahead of yellow rear engine deck (Z=-0.02)
    pb_tub.add_box((0.0, yf + 0.34, -0.02), (1.16, 0.66, 0.048), T_CARBON, bevel=0.014, segs=2, u_scale=6.0, v_scale=6.0)

    # High structural carbon monocoque side sills & modern Alcantara cockpit coaming rolls (|X| ~ 0.57)
    for sg in (-1.0, 1.0):
        pb_tub.add_box((sg * 0.568, yf + 0.225, 0.32), (0.052, 0.440, 0.66), T_CARBON, bevel=0.014, segs=2, u_scale=6.0, v_scale=6.0)
        pb_dash.add_box((sg * 0.560, 0.662, 0.34), (0.068, 0.042, 0.68), T_ALCANTARA, bevel=0.014, segs=2)
        pb_tub.add_box((sg * 0.525, yf + 0.22, 0.76), (0.12, 0.44, 0.36), T_CARBON, bevel=0.010, segs=1, u_scale=6.0, v_scale=6.0)
        # Modern twin LMP tubular rollover hoops & sculpted Alcantara headrest pads behind driver & passenger
        pb_ctrl.add_curved_tube([
            (sg * 0.16, 0.65, 0.01),
            (sg * 0.19, 0.86, 0.00),
            (sg * 0.31, 0.94, 0.00),
            (sg * 0.43, 0.86, 0.00),
            (sg * 0.46, 0.65, 0.01),
        ], 0.017, T_CAGE, segs=24)
        pb_seat.add_box((sg * 0.31, 0.815, 0.022), (0.20, 0.145, 0.065), T_ALCANTARA, bevel=0.022, segs=2)

    # 2. SLEEK MODERN LOW CURVED DARK AERO WINDSCREEN COAMING (MATCHES EXTERIOR SPIDER NG1 BARCHETTA!)
    # Smoothly sweeps over the yellow cowl front edge (Z=0.76..0.98) up to a low aero wind-deflector lip
    # at Y=0.815 center, dropping gracefully to Y=0.705 at |X|=0.54 — ZERO tall 1960s chrome windshield frame!
    n_u_as = 20
    n_s_as = 6
    as_out, as_in = [], []
    for k_s in range(n_s_as):
        t_s = k_s / float(n_s_as - 1)  # 0 = front cowl base, 1 = rear aero deflector lip
        ro, ri = [], []
        for k_u in range(n_u_as + 1):
            u = -1.0 + 2.0 * (k_u / float(n_u_as))
            u2 = u * u
            x = u * (0.545 - 0.045 * t_s)
            z_base = 0.985 - 0.320 * u2
            z_lip = 0.785 - 0.240 * u2
            z = z_base + (z_lip - z_base) * t_s
            y_base = 0.728 - 0.050 * u2
            # Sleek curved LMP barchetta aeroscreen crest (rises +8.8 cm at center, blends cleanly into sills!)
            arch = max(0.0, 1.0 - 1.12 * u2) ** 0.75
            y_lip = y_base + 0.092 * arch
            y = y_base + (y_lip - y_base) * (t_s ** 0.82)
            ro.append((x, y + 0.010, z + 0.005))
            ri.append((x, y, z))
        as_out.append(ro)
        as_in.append(ri)
    pb_aero.add_curved_shell(as_out, as_in, T_CARBON, u_scale=6.0, v_scale=6.0)
    # Matte rubberized top aero deflector edge molding along trailing lip
    lip_as = [as_in[-1][k] for k in range(n_u_as + 1)]
    pb_dash.add_curved_tube(lip_as, 0.0075, T_TRIM, segs=24, cap_ends=True)

    # 3. SCULPTED MATTE-CARBON & ALCANTARA LMP MOTORSPORT DASHBOARD + DIGITAL CLUSTER + SWITCH CONSOLE!
    dash_top = 0.715
    # Continuous matte-Alcantara anti-glare upper cowl deck
    pb_dash.add_box((0.0, dash_top - 0.016, 0.760), (0.98, 0.044, 0.16), T_ALCANTARA, bevel=0.014, segs=2)
    # Sculpted curved carbon fascia wings & lower knee bolster
    pb_tub.add_box((-0.170, 0.625, 0.696), (0.69, 0.145, 0.115), T_CARBON, bevel=0.016, segs=2, u_scale=6.0, v_scale=6.0)
    pb_tub.add_box((+0.478, 0.625, 0.678), (0.085, 0.145, 0.125), T_CARBON, bevel=0.014, segs=2, u_scale=6.0, v_scale=6.0)
    pb_tub.add_box((dx, 0.592, 0.685), (0.275, 0.092, 0.120), T_CARBON, bevel=0.014, segs=2, u_scale=6.0, v_scale=6.0)
    pb_dash.add_box((0.0, 0.535, 0.708), (1.02, 0.056, 0.105), T_TRIM, bevel=0.016, segs=2)

    # HOLLOW sculpted carbon/Alcantara binnacle visor housing a crisp LIVE Bosch DDU10 Digital Motorsport Cluster!
    # 100% centered inside open upper steering wheel arch (Y=[0.628..0.774]) AND cleanly proud of dash deck (Z<0.680)!
    bin_cy = 0.710  # DDU10 Y=[0.661..0.743], Shift-LED Y=0.748 -> 100% unobstructed through wheel arch & binnacle brow!
    bin_cz = 0.632
    pb_dash.add_hollow_binnacle((dx, bin_cy + 0.004, bin_cz), inner_w=0.214, inner_h=0.110, depth=0.076,
                                wall=0.012, tile=T_ALCANTARA, back_tile=T_TRIM, segs=28, visor_overhang=0.012, boxy=True)
    ddu_rot = (math.radians(8.0), 0.0, 0.0)
    ddu_mat = Matrix.Translation(Vector((dx, bin_cy - 0.008, 0.652))) @ _rot_mat(ddu_rot)
    # Recessed carbon bezel frame around DDU10
    pb_tub.add_box(ddu_mat @ Vector((0.0, 0.0, 0.008)), (0.184, 0.092, 0.010), T_CARBON, rot_euler=ddu_rot, bevel=0.003, segs=2, u_scale=6.0, v_scale=6.0)
    pb_gauge.add_panel_quad(ddu_mat @ Vector((0.0, 0.0, -0.0018)), 0.172, 0.082, T_GT3_DASH, sub=UV_DDU10, rot_euler=ddu_rot)
    # Dedicated FIA live Shift-LED strip tucked cleanly above DDU10 inside binnacle!
    pb_dash.add_box((dx, bin_cy + 0.042, 0.648), (0.128, 0.011, 0.010), T_TRIM, rot_euler=ddu_rot, bevel=0.002, segs=1)
    pb_shift.add_panel_quad((dx, bin_cy + 0.042, 0.642), 0.118, 0.008, T_GT3_DASH, sub=UV_SHIFT_ROW, rot_euler=ddu_rot)

    # Driver-cant Carbon Motorsport Center Switch Console (cleanly proud of fascia, ZERO clipped dials or dash overlap!)
    cs_rot = (math.radians(18.0), math.radians(-10.0), 0.0)
    cs_mat = Matrix.Translation(Vector((-0.015, 0.610, 0.584))) @ _rot_mat(cs_rot)
    pb_tub.add_box(cs_mat @ Vector((0.0, 0.0, 0.018)), (0.202, 0.164, 0.036), T_CARBON, rot_euler=cs_rot, bevel=0.008, segs=2, u_scale=6.0, v_scale=6.0)
    pb_ctrl.add_box(cs_mat @ Vector((0.0, 0.0, 0.002)), (0.186, 0.148, 0.005), T_ALU, rot_euler=cs_rot, bevel=0.002, segs=1)
    pb_gauge.add_panel_quad(cs_mat @ Vector((0.0, 0.0, -0.0015)), 0.178, 0.140, T_SWITCHES, sub=UV_SWITCH_FULL, rot_euler=cs_rot)
    for i in range(4):
        sx_l = 0.052 - i * 0.035
        pb_ctrl.add_toggle_switch(cs_mat @ Vector((sx_l, -0.005, -0.0025)), rot_euler=cs_rot, flipped_up=(i in (0, 2, 3)), guarded=(i == 0))
    for rx_l in (+0.056, -0.056):
        pb_ctrl.add_rotary_knob(cs_mat @ Vector((rx_l, -0.044, -0.0022)), rot_euler=cs_rot, radius=0.0095, depth=0.012, tile=T_TRIM, cap_tile=T_ALU)

    # Passenger-side carbon telemetry/ECU module & grab rail
    pb_tub.add_box((-0.34, 0.628, 0.625), (0.22, 0.082, 0.028), T_CARBON, bevel=0.006, segs=2, u_scale=6.0, v_scale=6.0)
    pb_ctrl.add_box((-0.34, 0.628, 0.608), (0.19, 0.056, 0.008), T_ALU, bevel=0.002, segs=1)

    # 4. Steering Column Shroud, Sequential Carbon Shifter, Drilled Billet Pedals & FIA Fire Extinguisher
    col_dir = Vector((0.0, -math.sin(math.radians(sw_tilt)), math.cos(math.radians(sw_tilt))))
    pb_tub.add_tube(Vector((dx, sw_y, sw_z)) + col_dir * 0.075, Vector((dx, sw_y, sw_z)) + col_dir * 0.26, 0.036, T_CARBON, segs=24, r1=0.044)
    # Modern billet LMP sequential shifter on carbon tunnel!
    sh_x, sh_z = 0.032, 0.475
    y_tun = yf + 0.262
    pb_ctrl.add_box((sh_x, y_tun + 0.012, sh_z), (0.078, 0.024, 0.098), T_ALU, bevel=0.004, segs=2)
    pb_dash.add_pleated_boot((sh_x, y_tun + 0.024, sh_z), (sh_x, y_tun + 0.088, sh_z), 0.028, 0.013, T_TRIM, folds=5, segs=24)
    pb_ctrl.add_tube((sh_x, y_tun + 0.086, sh_z), (sh_x, y_tun + 0.185, sh_z - 0.014), 0.0075, T_ALU, segs=24)
    pb_tub.add_tube((sh_x, y_tun + 0.165, sh_z - 0.012), (sh_x, y_tun + 0.225, sh_z - 0.018), 0.0155, T_CARBON, segs=24, r1=0.0170)
    pb_ctrl.add_sphere((sh_x, y_tun + 0.226, sh_z - 0.018), 0.0170, T_ALU, segs=24, rings=12, scale=(1.0, 0.85, 1.0))
    # Drilled aluminum 3-pedal race box
    add_drilled_pedals(pb_ctrl, dx, yf + 0.015, z_fw=0.88, floor_hinged=False, alu_pads=True)
    # Passenger footwell FIA red fire extinguisher
    pb_harn.add_tube((-0.20, yf + 0.072, 0.64), (-0.46, yf + 0.072, 0.64), 0.048, T_EXTING, segs=24)
    pb_ctrl.add_tube((-0.16, yf + 0.072, 0.64), (-0.20, yf + 0.072, 0.64), 0.018, T_ALU, segs=24)

    # 5. Modern Carbon-Shell FIA Bucket Seats + 6-Pt Red Harnesses (cleanly inside Z=[0.00,+0.42])
    add_vintage_bucket_seat(pb_seat, pb_harn, dx, yf + 0.015, 0.21, w_seat=0.39, h_back=0.50, tilt_deg=-16.0,
                            with_harness=True, shell_tile=T_CARBON, cushion_tile=T_ALCANTARA, chrome_frame=False)
    add_vintage_bucket_seat(pb_seat, pb_harn, -dx, yf + 0.015, 0.21, w_seat=0.39, h_back=0.50, tilt_deg=-16.0,
                            with_harness=True, shell_tile=T_CARBON, cushion_tile=T_ALCANTARA, chrome_frame=False)

    # 6. Clean Modern Matte-Carbon Aero Mirrors (L, M, R — ZERO tension rod impaling M!)
    # Center aero mirror on sculpted low carbon pedestal anchored directly onto center cowl!
    mx_c, my_c, mz_c = 0.0, 0.852, 0.725
    mw_c, mh_c, md_c = 0.148, 0.040, 0.022
    m_yaw = -10.0
    pb_aero.add_sculpted_mirror_housing((mx_c, my_c, mz_c), mw_c, mh_c, md_c, m_yaw, T_CARBON, T_TRIM, bullet=False, segs=28)
    pb_aero.add_sphere((mx_c, my_c - 0.014, mz_c + 0.010), 0.0085, T_TRIM, segs=24, rings=10)
    pb_aero.add_curved_tube([
        (mx_c, my_c - 0.014, mz_c + 0.010),
        (mx_c, my_c - 0.055, mz_c + 0.032),
        (mx_c, dash_top + 0.002, mz_c + 0.045),
    ], 0.0075, T_CARBON, segs=24)
    pb_aero.add_box((mx_c, dash_top + 0.004, mz_c + 0.045), (0.044, 0.012, 0.050), T_TRIM, bevel=0.004, segs=1)
    ang_m = math.radians(m_yaw)
    mz_off = -md_c * 0.5 + 0.003
    mM_E, mM_I = build_superellipse_mirror_disc(
        mx_c + mz_off * math.sin(ang_m), my_c, mz_c + mz_off * math.cos(ang_m),
        (mw_c - 0.004) * 0.5, (mh_c - 0.004) * 0.5, m_yaw, "M", p_exp=3.4, segs=24,
    )

    # Modern Matte-Carbon LMP Aero Wing Mirrors mounted cleanly on swept carbon stalks on front fenders!
    mir_discs = [("M", mM_E, mM_I)]
    spiegel = {"M": {"pos": [0.0, 1.080, -2.250], "yaw": 0.0}}
    for sg, sk in ((+1.0, "L"), (-1.0, "R")):
        sm_x, sm_y, sm_z = sg * 0.720, 0.805, 0.755
        sm_yaw = sg * 14.0
        # Swept aerodynamic twin-post carbon wing-mirror stalk anchored cleanly to fender crest (Y=0.722)
        pb_aero.add_box((sg * 0.700, 0.722, sm_z + 0.015), (0.040, 0.012, 0.095), T_TRIM, bevel=0.004, segs=1)
        pb_aero.add_curved_tube([
            (sg * 0.695, 0.726, sm_z + 0.025),
            (sg * 0.715, 0.766, sm_z + 0.015),
            (sm_x, sm_y - 0.024, sm_z + 0.010),
        ], 0.0095, T_CARBON, segs=24)
        pb_aero.add_sculpted_mirror_housing((sm_x, sm_y, sm_z), 0.106, 0.056, 0.072, sm_yaw, T_CARBON, T_TRIM, bullet=False, segs=28, pwr_override=0.65)
        ang_s = math.radians(sm_yaw)
        qz_off = -0.072 * 0.5 + 0.003
        mE, mI = build_superellipse_mirror_disc(
            sm_x + qz_off * math.sin(ang_s), sm_y, sm_z + qz_off * math.cos(ang_s),
            0.050, 0.025, sm_yaw, sk, p_exp=2.8, segs=24,
        )
        mir_discs.append((sk, mE, mI))
        spiegel[sk] = {"pos": [round(sm_x + sg * 0.03, 3), round(sm_y, 3), round(sm_z - 0.02, 3)], "yaw": round(sg * 14.0, 1)}

    cabin_tris, wheel_tris, bsz = export_k16_cockpit(
        car_dir, "waveB_lmp_spider", vr_eye, lenkrad, spiegel,
        [pb_tub, pb_dash, pb_aero, pb_gauge, pb_shift, pb_ctrl, pb_seat, pb_harn, pb_sw_rim, pb_sw_spk, pb_sw_acc],
        mir_discs, [], hide_old_interior=False, vr_cut=None,
        cockpit_fov=68, cockpit_ausblenden=["Cockpit"],
    )
    return cabin_tris, wheel_tris, bsz


# ==============================================================================
# CAR 4: 1980s VW T3 CARAVELLE (`caravelle`, LHD)
# ==============================================================================
def build_caravelle():
    cid = "caravelle"
    car_dir = os.path.join(AUTOS_DIR, cid)
    wheel_parts, lenkrad = extract_v31_wheel(car_dir)

    vr_eye = [0.440, 1.310, 0.165]
    dx, sw_y, sw_z = 0.440, 1.020, 0.805  # LHD
    yf = 0.485

    pb_cab = PartBuilder("INT_T3_Cabin", rough=0.84, metal=0.04)
    pb_dash = PartBuilder("INT_T3_Dash", rough=0.82, metal=0.05)
    pb_gauge = PartBuilder("INT_LiveDash", rolle="cockpit_emissive", rough=0.14, metal=0.05, open_driver_facing=True)
    pb_ctrl = PartBuilder("INT_T3_Controls", rough=0.38, metal=0.62)
    pb_seat = PartBuilder("INT_T3_Seats", rough=0.80, metal=0.04)

    # 1. 100% Sealed VW T3 Cab Floor, Front Wheel-Arch Doghouses & Firewall (ELIMINATES open floor/tires in DOWN -25!)
    pb_cab.add_box((0.0, yf, 0.42), (1.72, 0.044, 1.72), T_FLOOR, bevel=0.010, segs=1, u_scale=2.2, v_scale=2.2)
    # Front cab firewall bulkhead (`Z=1.24`, full height from floor to windshield base `Y=1.18`!)
    pb_cab.add_box((0.0, yf + 0.36, 1.24), (1.72, 0.72, 0.065), T_TRIM, bevel=0.012, segs=1)
    # Sloped toe-board & lower front heater box shroud (center)
    pb_cab.add_box((0.0, yf + 0.16, 1.14), (1.64, 0.34, 0.055), T_FLOOR, rot_euler=(math.radians(-26.0), 0.0, 0.0), bevel=0.010, segs=1)
    pb_cab.add_box((0.0, yf + 0.32, 1.05), (0.38, 0.34, 0.34), T_TRIM, bevel=0.016, segs=2)
    # Iconic VW T3 front wheel-arch seat-box humps (left & right beneath captain seats & doors — seals wheel wells 100%!)
    for sg in (-1.0, 1.0):
        pb_cab.add_box((sg * 0.64, yf + 0.15, 0.96), (0.44, 0.30, 0.56), T_FLOOR, bevel=0.022, segs=2)
        pb_cab.add_box((sg * 0.80, yf + 0.32, 1.12), (0.14, 0.64, 0.30), T_TRIM, bevel=0.010, segs=1)
    # Rear cab partition / luggage bulkheads behind front captain seats
    pb_cab.add_box((0.0, yf + 0.46, -0.45), (1.66, 0.90, 0.045), T_ALCANTARA, bevel=0.012, segs=1)

    # 2. Sculpted Textured Dark-Vinyl 1980s VW T3 Dashboard + Slim Matte VDO Binnacle + HVAC Sliders + Blaupunkt Radio
    # Raised dash_top +1.8 cm (1.158 -> 1.176) to seal the white exterior cowl stripe cleanly!
    dash_top = 1.176
    z_dash_front = 0.895
    z_cowl_fwd = 1.275
    # Continuous rear cowl deck strictly behind binnacle backplate (seals white exterior cowl stripe 100%!)
    pb_dash.add_box((0.0, dash_top - 0.014, 0.5 * (0.985 + z_cowl_fwd)), (1.66, 0.052, z_cowl_fwd - 0.985), T_ALCANTARA, bevel=0.014, segs=2)
    # Iconic VW T3 recessed upper parcel tray lip on passenger side & center
    pb_dash.add_box((-0.26, dash_top + 0.014, 1.07), (0.86, 0.024, 0.022), T_TRIM, bevel=0.006, segs=1)
    # Upper dash wings left & right of binnacle (binnacle at dx=+0.44, inner_w=0.292 -> [+0.276, +0.604])
    pb_dash.add_box((+0.718, dash_top - 0.014, 0.945), (0.22, 0.052, 0.135), T_ALCANTARA, bevel=0.012, segs=2)
    pb_dash.add_box((-0.275, dash_top - 0.014, 0.945), (1.09, 0.052, 0.135), T_ALCANTARA, bevel=0.014, segs=2)
    # Main sculpted VW T3 dashboard fascia split cleanly around binnacle recess so NOTHING blocks VDO dials!
    pb_dash.add_box((-0.270, 1.020, 1.050), (1.100, 0.225, 0.300), T_TRIM, bevel=0.022, segs=2, u_scale=1.8, v_scale=1.8)
    pb_dash.add_box((+0.712, 1.020, 1.050), (0.225, 0.225, 0.300), T_TRIM, bevel=0.018, segs=2, u_scale=1.8, v_scale=1.8)
    pb_dash.add_box((dx, 0.960, 1.045), (0.330, 0.106, 0.285), T_TRIM, bevel=0.014, segs=2, u_scale=1.8, v_scale=1.8)
    pb_dash.add_box((0.0, 0.875, 1.095), (1.60, 0.095, 0.215), T_ALCANTARA, bevel=0.016, segs=2)
    # Defroster slots along cowl top
    for vx in (-0.42, -0.14, 0.14, 0.42):
        pb_dash.add_box((vx, dash_top + 0.012, 1.16), (0.18, 0.010, 0.032), T_TRIM, bevel=0.002, segs=1)

    # Slim matte-dark boxy-beveled HOLLOW VW T3 Instrument Binnacle (`depth`: 0.120 -> 0.075, `z_dial` -> 0.948, matte T_TRIM!)
    bin_cy = sw_y + 0.078  # 1.098 -> cavity Y in [1.028, 1.168], crisp unobstructed VDO dials!
    bin_cz = 0.922         # depth=0.075 -> front at 0.885, backplate at 0.960 strictly behind z_dial=0.948!
    pb_dash.add_hollow_binnacle((dx, bin_cy, bin_cz), inner_w=0.292, inner_h=0.140, depth=0.075,
                                wall=0.016, tile=T_TRIM, back_tile=T_TRIM, segs=28, visor_overhang=0.026, boxy=True)
    # 5 crisp 32-seg VDO dials brought forward cleanly to z_dial=0.948 + vertical LED warning column!
    add_classic_5dial_cluster(pb_dash, pb_gauge, dx, 1.080, z_dial=0.948,
                              layout="twin_plus_3", scale=1.02, bezel_tile=T_ALU, dial_tilt_deg=8.0)
    for k in range(4):
        pb_ctrl.add_warning_jewel((dx, 1.114 - k * 0.014, 0.945), rot_euler=(math.radians(8.0), 0.0, 0.0),
                                  radius=0.0036, jewel_tile=T_HARNESS if k == 0 else T_ALU)

    # Authentic Center VW T3 Dash Pod: 4-Lever HVAC Sliders + Blaupunkt Cassette Radio + Rocker Switches + Ashtray!
    con_rot = (math.radians(8.0), 0.0, 0.0)
    pb_dash.add_box((-0.02, 1.035, 0.915), (0.235, 0.250, 0.068), T_ALCANTARA, rot_euler=con_rot, bevel=0.012, segs=2)
    add_hvac_sliders(pb_dash, pb_ctrl, -0.02, 1.100, 0.882, rot_euler=con_rot)
    add_din_radio(pb_dash, pb_ctrl, -0.02, 1.018, 0.892, rot_euler=con_rot)
    # Recessed ashtray + 3 rocker switches + 12V cigar lighter below radio
    pb_dash.add_box((-0.02, 0.952, 0.900), (0.145, 0.040, 0.022), T_TRIM, rot_euler=con_rot, bevel=0.004, segs=1)
    pb_ctrl.add_box((-0.02, 0.964, 0.888), (0.072, 0.008, 0.008), T_ALU, rot_euler=con_rot, bevel=0.002, segs=1)
    for sx_r in (+0.072, +0.036, -0.072):
        pb_ctrl.add_box((-0.02 + sx_r, 1.150, 0.882), (0.022, 0.016, 0.014), T_HARNESS if sx_r < 0 else T_TRIM, rot_euler=con_rot, bevel=0.002, segs=1)

    # Passenger side: Lockable VW T3 Glovebox Door + Latch + Stout T3 Passenger Grab Bar + Circular Fresh-Air Vents!
    pb_dash.add_box((-0.48, 0.995, 0.895), (0.44, 0.145, 0.024), T_ALCANTARA, bevel=0.008, segs=2)
    pb_ctrl.add_box((-0.48, 1.045, 0.882), (0.064, 0.018, 0.014), T_TRIM, bevel=0.003, segs=1)
    pb_ctrl.add_curved_tube([(-0.28, 1.105, 0.91), (-0.30, 1.105, 0.845), (-0.64, 1.105, 0.845), (-0.66, 1.105, 0.91)], 0.014, T_TRIM, segs=24)
    for vx in (+0.72, -0.72):
        pb_dash.add_ring_bezel((vx, 1.075, 0.896), 0.036, 0.029, 0.014, T_TRIM, segs=24)
        pb_dash.add_tube((vx, 1.075, 0.898), (vx, 1.075, 0.912), 0.029, T_FLOOR, segs=24)
        for lv in (-0.012, 0.0, 0.012):
            pb_dash.add_box((vx, 1.075 + lv, 0.896), (0.052, 0.003, 0.008), T_TRIM)

    # 3. Steering Column Cowl, Dual Stalks, Iconic Tall VW T3 Floor Gearshift, Handbrake & Van Pedals
    col_dir = Vector((0.0, -math.sin(math.radians(26.0)), math.cos(math.radians(26.0))))
    pb_ctrl.add_tube(Vector((dx, sw_y, sw_z)) + col_dir * 0.08, Vector((dx, sw_y, sw_z)) + col_dir * 0.34, 0.044, T_TRIM, segs=24, r1=0.052)
    p_st = Vector((dx, sw_y, sw_z)) + col_dir * 0.115
    for sg in (-1.0, 1.0):
        pb_ctrl.add_tube(p_st + Vector((sg * 0.036, 0.008, 0.0)), p_st + Vector((sg * 0.145, 0.026, -0.006)), 0.0065, T_TRIM, segs=24, r1=0.0085)
        pb_ctrl.add_sphere(p_st + Vector((sg * 0.145, 0.026, -0.006)), 0.009, T_TRIM, segs=24, rings=10)
    # Iconic TALL forward-angled VW T3 floor gearshift lever rising from step-through floor!
    sh_base = (0.06, yf + 0.02, 0.86)
    sh_mid = (0.06, yf + 0.24, 0.82)
    sh_top = (0.06, yf + 0.44, 0.72)
    pb_ctrl.add_box((0.06, yf + 0.03, 0.86), (0.12, 0.05, 0.14), T_TRIM, bevel=0.012, segs=2)
    pb_ctrl.add_pleated_boot(sh_base, (0.06, yf + 0.14, 0.84), 0.046, 0.016, T_TRIM, folds=5, segs=24)
    pb_ctrl.add_curved_tube([(0.06, yf + 0.13, 0.84), sh_mid, sh_top], 0.009, T_TRIM, segs=24)
    pb_ctrl.add_sphere(sh_top, 0.024, T_TRIM, segs=24, rings=14, scale=(1.0, 1.12, 1.0))
    # Floor handbrake lever right of driver seat
    pb_ctrl.add_box((0.12, yf + 0.06, 0.45), (0.044, 0.10, 0.14), T_TRIM, bevel=0.008, segs=1)
    pb_ctrl.add_tube((0.12, yf + 0.10, 0.42), (0.12, yf + 0.28, 0.56), 0.011, T_TRIM, segs=24)
    pb_ctrl.add_sphere((0.12, yf + 0.286, 0.566), 0.008, T_ALU, segs=24, rings=10)
    # Suspended rubber-pad VW T3 van pedals
    add_drilled_pedals(pb_ctrl, dx, yf + 0.05, z_fw=1.20, floor_hinged=False, alu_pads=False)

    # 4. Sculpted Pleated VW T3 Door Cards (with armrests, window cranks & speakers) + Captain Seats (pulled back behind vr_eye[2]=0.165!)
    for sg in (-1.0, 1.0):
        add_vintage_door_card(pb_cab, pb_ctrl, sg, x_card=0.818, y_bot=yf + 0.01, y_top=1.135,
                              z_min=-0.22, z_max=1.18, card_tile=T_ALCANTARA, sill_tile=T_TRIM,
                              chrome_strip=False, window_crank=True, speaker=True)
    add_captain_seat(pb_seat, pb_ctrl, dx, yf + 0.01, 0.14, w_seat=0.46, h_back=0.58)
    add_captain_seat(pb_seat, pb_ctrl, -dx, yf + 0.01, 0.14, w_seat=0.46, h_back=0.58)

    # 5. Contoured Matte-Dark Interior A-Pillar & Upper-Door-Frame Cladding (X=[0.640..0.810] -> SEALS giant flat-white exterior wall!)
    # Full cab ceiling headliner (`Y=1.580`)
    pb_cab.add_box((0.0, 1.582, 0.08), (1.52, 0.036, 1.14), T_ALCANTARA, bevel=0.012, segs=1, u_scale=1.8, v_scale=1.8)
    # Upper windshield header bolster (`Y=1.558, Z=0.55..0.68`) + sun visors FOLDED FLUSH UP (Y=1.552, Z=0.580, tilt 6 deg!)
    pb_cab.add_box((0.0, 1.558, 0.605), (1.48, 0.052, 0.165), T_TRIM, bevel=0.014, segs=2)
    for sg in (-1.0, 1.0):
        pb_cab.add_box((sg * 0.36, 1.552, 0.580), (0.44, 0.018, 0.115), T_ALCANTARA, rot_euler=(math.radians(6.0), 0.0, 0.0), bevel=0.008, segs=2)
        # Wide contoured matte-dark interior A-pillar & upper-door-frame cladding spanning X=[0.640..0.810]
        # Seals the entire flat-white Karosserie 2 A-pillar wall cleanly while keeping side window & left mirror open!
        ap_pts = [
            (sg * 0.785, 1.145, 1.155),
            (sg * 0.760, 1.255, 0.960),
            (sg * 0.728, 1.385, 0.755),
            (sg * 0.695, 1.535, 0.560),
        ]
        for k in range(len(ap_pts) - 1):
            p0, p1 = Vector(ap_pts[k]), Vector(ap_pts[k + 1])
            mid = (p0 + p1) * 0.5
            d = p1 - p0
            ln = d.length
            pit = math.atan2(d.y, max(1e-4, -d.z))
            yw = math.atan2(d.x, max(1e-4, -d.z))
            # Contoured cladding bar covering full X=[0.640..0.810] pillar width!
            pb_cab.add_box(
                (sg * (0.725 + 0.035 * (1.0 - k / 2.0)), mid.y, mid.z - 0.018),
                (0.145, 0.072, ln + 0.055), T_TRIM,
                rot_euler=(pit, yw * 0.35, 0.0), bevel=0.014, segs=2,
            )
        # Upper side-window door-frame cant rail cladding spanning X=[0.640..0.810] from A-pillar back to B-pillar!
        pb_cab.add_box((sg * 0.725, 1.548, 0.18), (0.165, 0.068, 0.82), T_TRIM, bevel=0.014, segs=2)
        # Lower A-pillar-to-dash corner closeout sealing white sill corner
        pb_cab.add_box((sg * 0.775, 1.175, 1.125), (0.125, 0.088, 0.165), T_TRIM, bevel=0.010, segs=1)
        # B-pillar vertical dark trim behind doors
        pb_cab.add_tube((sg * 0.79, 1.135, -0.18), (sg * 0.72, 1.555, -0.18), 0.044, T_TRIM, segs=24)

    # 6. Stalk-Mounted Framed Header Rear-View Mirror moved forward to (0.02, 1.470, 0.780) + Live T3 Wing Mirrors!
    mx_c, my_c, mz_c = 0.020, 1.470, 0.780
    mw_c, mh_c, md_c = 0.172, 0.048, 0.022
    m_yaw = -12.0  # angled cleanly toward LHD driver (X=+0.44)
    pb_cab.add_sculpted_mirror_housing((mx_c, my_c, mz_c), mw_c, mh_c, md_c, m_yaw, T_TRIM, T_TRIM, bullet=False, segs=28)
    pb_ctrl.add_sphere((mx_c, my_c + 0.012, mz_c + 0.012), 0.009, T_TRIM, segs=24, rings=10)
    pb_ctrl.add_curved_tube([
        (mx_c, my_c + 0.012, mz_c + 0.012),
        (mx_c, 1.515, 0.725),
        (mx_c, 1.552, 0.645),
    ], 0.007, T_TRIM, segs=24)
    pb_cab.add_box((mx_c, 1.550, 0.645), (0.046, 0.016, 0.046), T_TRIM, bevel=0.004, segs=1)
    ang_m = math.radians(m_yaw)
    mz_off = -md_c * 0.5 + 0.003
    mM_E, mM_I = build_superellipse_mirror_disc(
        mx_c + mz_off * math.sin(ang_m), my_c, mz_c + mz_off * math.cos(ang_m),
        (mw_c - 0.004) * 0.5, (mh_c - 0.004) * 0.5, m_yaw, "M", p_exp=3.6, segs=24,
    )

    # Left & Right VW T3 exterior wing mirrors exact face fit in Karosserie 2:
    mir_discs = [("M", mM_E, mM_I)]
    spiegel = {"M": {"pos": [0.0, 1.540, -2.350], "yaw": 0.0}}
    for sg, sk in ((+1.0, "L"), (-1.0, "R")):
        wm_x, wm_y, wm_z = sg * 1.030, 1.204, 0.594
        wm_yaw = sg * 12.2
        pb_cab.add_sculpted_mirror_housing((wm_x, wm_y, wm_z + 0.011), 0.140, 0.130, 0.022, wm_yaw, T_TRIM, T_TRIM, bullet=False, segs=28)
        ang_w = math.radians(wm_yaw)
        wz_off = -0.022 * 0.5 + 0.0025
        mE, mI = build_superellipse_mirror_disc(
            wm_x + wz_off * math.sin(ang_w), wm_y, (wm_z + 0.011) + wz_off * math.cos(ang_w),
            0.066, 0.061, wm_yaw, sk, p_exp=3.4, segs=24,
        )
        mir_discs.append((sk, mE, mI))
        spiegel[sk] = {"pos": [round(sg * 1.08, 3), round(wm_y, 3), round(wm_z - 0.02, 3)], "yaw": round(sg * 14.0, 1)}

    cabin_tris, wheel_tris, bsz = export_k16_cockpit(
        car_dir, "waveB_classic_caravelle", vr_eye, lenkrad, spiegel,
        [pb_cab, pb_dash, pb_gauge, pb_ctrl, pb_seat],
        mir_discs, wheel_parts, hide_old_interior=False,
        cockpit_fov=70, cockpit_ausblenden=["Fahrer", "Armaturenbrett", "Innenraum"],
    )
    return cabin_tris, wheel_tris, bsz


# ==============================================================================
# CARS 5 & 6: CLASSIC VW BEETLE (`kaefer`) & VW FUSCA (`fusca`) — LHD
# ==============================================================================
def build_beetle_family(cid):
    is_fusca = (cid == "fusca")
    car_dir = os.path.join(AUTOS_DIR, cid)
    wheel_parts, lenkrad = extract_v31_wheel(car_dir)

    vr_eye = [0.375, 1.128, -0.022]
    dx = 0.375
    sw_y = 0.892 if is_fusca else 0.870
    sw_z = 0.415
    yf = 0.225

    pb_cab = PartBuilder(f"INT_{cid.upper()}_Cabin", rough=0.82, metal=0.05)
    pb_dash = PartBuilder(f"INT_{cid.upper()}_Dash", rough=0.52 if is_fusca else 0.78, metal=0.14 if is_fusca else 0.08)
    pb_gauge = PartBuilder("INT_LiveDash", rolle="cockpit_emissive", rough=0.14, metal=0.05, open_driver_facing=True)
    pb_ctrl = PartBuilder(f"INT_{cid.upper()}_Controls", rough=0.28, metal=0.82)
    pb_seat = PartBuilder(f"INT_{cid.upper()}_Seats", rough=0.76, metal=0.04)

    # 1. 100% Sealed Beetle Floor Pan, Iconic Central Backbone Tunnel & Front Bulkhead Firewall
    pb_cab.add_box((0.0, yf, 0.06), (1.30, 0.042, 1.44), T_FLOOR, bevel=0.010, segs=1, u_scale=2.4, v_scale=2.4)
    # Iconic curved VW Beetle central backbone tunnel (Y=0.23..0.37)
    pb_cab.add_box((0.0, yf + 0.075, 0.04), (0.21, 0.145, 1.38), T_FLOOR, bevel=0.032, segs=2)
    # Deep sealed front firewall bulkhead & wheel-well kick panels (Z=0.68..0.72 -> 100% blocks tires & gaps in DOWN -25!)
    pb_cab.add_box((0.0, yf + 0.36, 0.70), (1.32, 0.72, 0.060), T_TRIM, bevel=0.012, segs=1)
    pb_cab.add_box((0.0, yf + 0.15, 0.62), (1.24, 0.28, 0.050), T_FLOOR, rot_euler=(math.radians(-28.0), 0.0, 0.0), bevel=0.010, segs=1)
    for sg in (-1.0, 1.0):
        # Forward footwell side kick panels sealing out yellow/blue raw exterior shell completely!
        pb_cab.add_box((sg * 0.60, yf + 0.34, 0.54), (0.14, 0.66, 0.38), T_TRIM, bevel=0.012, segs=1)
        # Side rocker sill carpets along door bottoms
        pb_cab.add_box((sg * 0.61, yf + 0.06, -0.02), (0.10, 0.12, 1.24), T_FLOOR, bevel=0.014, segs=2)
    # Rear Beetle bench seat & rear parcel shelf behind front seats
    pb_seat.add_box((0.0, yf + 0.18, -0.78), (1.16, 0.18, 0.44), T_LEATHER, bevel=0.026, segs=2)
    pb_seat.add_box((0.0, yf + 0.48, -1.02), (1.16, 0.56, 0.10), T_LEATHER, rot_euler=(math.radians(-14.0), 0.0, 0.0), bevel=0.024, segs=2)

    # 2. Authentic Multi-Layered VW Beetle / Fusca Dashboard (100% ENVELOPES & CONCEALS lumpy toy CAD shell at Z=0.585..0.640!)
    # Main dashboard fascia sits cleanly at Z_front = 0.528 (6 cm ahead of toy CAD lumps, 4+ cm behind tilted wheel rim!)
    dash_top = 1.045
    z_dash_front = 0.528
    z_cowl_fwd = 0.680
    # Upper curved matte-black padded crash pad sealing flush up to windshield base (Y=1.03..1.05, Z=0.53..0.68)!
    pb_dash.add_box((0.0, dash_top - 0.014, 0.618), (1.26, 0.044, 0.165), T_ALCANTARA, bevel=0.014, segs=2)
    # Main sculpted Beetle fascia (walnut/classic satin panel on Fusca, sporty matte-black/alu on Kaefer!)
    fascia_tile = T_WOOD if is_fusca else T_ALCANTARA
    pb_dash.add_box((0.0, 0.915, 0.600), (1.26, 0.215, 0.148), fascia_tile, bevel=0.018, segs=2, u_scale=1.8, v_scale=1.8)
    # Padded lower safety knee rail (classic 1970s Beetle dash bottom trim)
    pb_dash.add_box((0.0, 0.798, 0.578), (1.24, 0.046, 0.115), T_TRIM, bevel=0.014, segs=2)
    # Under-dash parcel shelf / bamboo-style dark valance tray sealing view into under-dash wiring!
    pb_cab.add_box((0.0, 0.735, 0.635), (1.22, 0.028, 0.165), T_TRIM, bevel=0.008, segs=1)
    # Iconic horizontal Beetle chrome/aluminum spear trim strip split cleanly around driver VDO gauge pod!
    pb_ctrl.add_box((-0.195, 0.920, z_dash_front - 0.002), (0.81, 0.011, 0.010), T_ALU, bevel=0.002, segs=1)
    pb_ctrl.add_box((+0.565, 0.920, z_dash_front - 0.002), (0.08, 0.011, 0.010), T_ALU, bevel=0.002, segs=1)

    # Classic VW Beetle / Fusca Chrome-Bezeled VDO Instrument Cluster pulled cleanly IN FRONT of flat dash face (z_dash_front=0.528)!
    # Dark recessed pod backing sits at Z=0.519 (-9mm proud of dash face), 5 live VDO dials at Z=0.509 (-19mm proud, zero z-fighting!),
    # clearing steering wheel rim (Z<=0.486) cleanly and centered dead-middle inside the upper steering wheel window!
    dial_cy = 0.962 if is_fusca else 0.942
    z_dial_front = 0.511
    # Beveled dark recessed dial backing housing + slim brushed-chrome perimeter frame
    pb_dash.add_box((dx, dial_cy, 0.522), (0.258, 0.096, 0.012), T_TRIM, bevel=0.003, segs=2)
    pb_ctrl.add_box((dx, dial_cy + 0.048, 0.515), (0.262, 0.005, 0.009), T_ALU, bevel=0.0015, segs=1)
    pb_ctrl.add_box((dx, dial_cy - 0.048, 0.515), (0.262, 0.005, 0.009), T_ALU, bevel=0.0015, segs=1)
    for sg_f in (-1.0, 1.0):
        pb_ctrl.add_box((dx + sg_f * 0.129, dial_cy, 0.515), (0.005, 0.096, 0.009), T_ALU, bevel=0.0015, segs=1)
    # Compact arched glare-visor eyebrow cleanly behind tilted wheel top rim (Z_front=0.506 > wheel Z_max=0.502!)
    pb_dash.add_hollow_binnacle((dx, dial_cy + 0.004, 0.518), inner_w=0.256, inner_h=0.094, depth=0.024,
                                wall=0.010, tile=T_ALCANTARA, back_tile=T_TRIM, segs=28, visor_overhang=0.002)
    # 5 crisp 32-seg chrome-bezeled VDO dials (Speedo + Tach + Oil + Water + Fuel) 100% unobstructed in front of dash face!
    add_classic_5dial_cluster(pb_dash, pb_gauge, dx, dial_cy, z_dial=z_dial_front,
                              layout="beetle_vdo", scale=0.92, bezel_tile=T_ALU, dial_tilt_deg=5.0)

    # Center Beetle Dashboard Details: Slatted Chrome Speaker Grille, Vintage AM Radio, Pull Knobs & Chrome Ashtray!
    # Slatted oval-framed speaker grille (X=+0.03, Y=0.98)
    pb_dash.add_box((0.02, 0.980, z_dash_front + 0.002), (0.175, 0.056, 0.012), T_TRIM, bevel=0.004, segs=1)
    for k in range(6):
        pb_ctrl.add_box((0.02, 0.958 + k * 0.0085, z_dash_front - 0.004), (0.155, 0.003, 0.004), T_ALU)
    # Classic vintage VW Blaupunkt push-button radio (`X=0.02, Y=0.892`)
    add_din_radio(pb_dash, pb_ctrl, 0.02, 0.892, z_dash_front - 0.001)
    # 3 classic chrome-capped Beetle pull knobs (lights, wipers, hazard) + recessed chrome-handle ashtray below radio
    for kx in (+0.155, +0.115, -0.115):
        pb_ctrl.add_rotary_knob((kx, 0.840, z_dash_front - 0.002), radius=0.010, depth=0.016, tile=T_TRIM, cap_tile=T_ALU)
    pb_dash.add_box((0.02, 0.836, z_dash_front - 0.002), (0.092, 0.034, 0.016), T_TRIM, bevel=0.004, segs=1)
    pb_ctrl.add_box((0.02, 0.844, z_dash_front - 0.011), (0.052, 0.008, 0.008), T_ALU, bevel=0.002, segs=1)

    # Passenger Side: Recessed Glovebox Lid with Chrome Push-Button + Iconic Curved Chrome Beetle Grab Handle!
    pb_dash.add_box((-0.34, 0.905, z_dash_front - 0.002), (0.36, 0.125, 0.016), fascia_tile, bevel=0.006, segs=2)
    pb_ctrl.add_ring_bezel((-0.19, 0.905, z_dash_front - 0.012), 0.014, 0.008, 0.008, T_ALU, segs=24)
    pb_ctrl.add_tube((-0.19, 0.905, z_dash_front - 0.016), (-0.19, 0.905, z_dash_front - 0.008), 0.008, T_ALU, segs=24)
    # Iconic curved chrome passenger grab handle above glovebox!
    pb_ctrl.add_curved_tube([
        (-0.20, 0.992, z_dash_front + 0.004),
        (-0.21, 0.992, z_dash_front - 0.044),
        (-0.46, 0.992, z_dash_front - 0.044),
        (-0.47, 0.992, z_dash_front + 0.004),
    ], 0.0095, T_ALU, segs=24)
    for gx in (-0.20, -0.47):
        pb_ctrl.add_tube((gx, 0.992, z_dash_front + 0.006), (gx, 0.992, z_dash_front - 0.006), 0.015, T_ALU, segs=24)

    # 3. Steering Column Tube (wraps cleanly over native column boss!), Classic Floor Shifter, Handbrake & Beetle Pedals
    col_dir = Vector((0.0, -math.sin(math.radians(25.0)), math.cos(math.radians(25.0))))
    pb_ctrl.add_tube(Vector((dx, sw_y, sw_z)) + col_dir * 0.06, Vector((dx, sw_y, sw_z)) + col_dir * 0.25, 0.036, T_TRIM, segs=24, r1=0.048)
    # Chrome indicator stalk (left) + ignition lock boss (right)
    p_st = Vector((dx, sw_y, sw_z)) + col_dir * 0.095
    pb_ctrl.add_tube(p_st + Vector((0.030, 0.005, 0.0)), p_st + Vector((0.125, 0.022, -0.004)), 0.0048, T_ALU, segs=24)
    pb_ctrl.add_sphere(p_st + Vector((0.125, 0.022, -0.004)), 0.0082, T_TRIM, segs=24, rings=10)
    # Iconic LONG CURVED VW Beetle floor shifter rising from central backbone tunnel!
    sh_b = (0.0, yf + 0.148, 0.30)
    sh_m = (0.0, yf + 0.320, 0.27)
    sh_t = (0.0, yf + 0.485, 0.18)
    pb_ctrl.add_ring_bezel((0.0, yf + 0.150, 0.30), 0.046, 0.034, 0.010, T_ALU, rot_euler=(math.radians(90.0), 0.0, 0.0), segs=24)
    pb_ctrl.add_pleated_boot(sh_b, (0.0, yf + 0.245, 0.29), 0.038, 0.013, T_TRIM, folds=5, segs=24)
    pb_ctrl.add_curved_tube([(0.0, yf + 0.235, 0.29), sh_m, sh_t], 0.0068, T_ALU if is_fusca else T_TRIM, segs=24)
    pb_ctrl.add_sphere(sh_t, 0.022, T_ALU if is_fusca else T_TRIM, segs=24, rings=14, scale=(1.0, 1.06, 1.0))
    # Classic Beetle pull-up handbrake lever with chrome release button between seats
    pb_ctrl.add_pleated_boot((0.0, yf + 0.148, -0.08), (0.0, yf + 0.195, -0.04), 0.032, 0.015, T_TRIM, folds=3, segs=24)
    pb_ctrl.add_tube((0.0, yf + 0.185, -0.05), (0.0, yf + 0.300, 0.09), 0.010, T_TRIM, segs=24)
    pb_ctrl.add_sphere((0.0, yf + 0.305, 0.096), 0.007, T_ALU, segs=24, rings=10)
    # Floor-hinged classic VW Beetle pedals (clutch, brake, accelerator)
    add_drilled_pedals(pb_ctrl, dx, yf + 0.015, z_fw=0.66, floor_hinged=True, alu_pads=False)

    # 4. Sculpted Pleated Vinyl Beetle Door Cards (hides yellow/blue raw exterior shell!) + Low-Back Vintage Seats
    for sg in (-1.0, 1.0):
        add_vintage_door_card(pb_cab, pb_ctrl, sg, x_card=0.618, y_bot=yf + 0.01, y_top=0.915,
                              z_min=-0.46, z_max=0.58, card_tile=T_LEATHER, sill_tile=T_TRIM,
                              chrome_strip=True, window_crank=True)
        # Rear quarter vinyl trim panels behind doors
        pb_cab.add_box((sg * 0.625, yf + 0.36, -0.78), (0.044, 0.68, 0.64), T_LEATHER, bevel=0.012, segs=2)

    add_vintage_bucket_seat(pb_seat, None, dx, yf + 0.015, -0.10, w_seat=0.40, h_back=0.54, tilt_deg=-15.0,
                            with_harness=False, shell_tile=T_TRIM, cushion_tile=T_LEATHER, chrome_frame=True)
    add_vintage_bucket_seat(pb_seat, None, -dx, yf + 0.015, -0.10, w_seat=0.40, h_back=0.54, tilt_deg=-15.0,
                            with_harness=False, shell_tile=T_TRIM, cushion_tile=T_LEATHER, chrome_frame=True)

    # 5. Smooth Curved Interior Fabric Headliner (CONCEALS hollow roof ribs on fusca/kaefer!) + A-Pillar Trim + Sun Visors
    n_z, n_x = 10, 14
    z_hl = np.linspace(-0.78, 0.43, n_z)
    u_hl = np.linspace(-1.0, 1.0, n_x)
    g_ho, g_hi = [], []
    for zv in z_hl:
        # Beetle domed roof curve (highest at Z=-0.12, curves down forward to windshield header Z=0.42)
        t_f = _smoothstep(-0.15, 0.43, zv)
        t_r = _smoothstep(-0.15, -0.78, zv)
        y_top = 1.402 - 0.056 * (t_f ** 1.4) - 0.045 * (t_r ** 1.5)
        hw = 0.59 - 0.06 * t_f
        ro, ri = [], []
        for u in u_hl:
            xv = u * hw
            yv = y_top - 0.072 * (u * u)
            ro.append((xv, yv + 0.014, zv))
            ri.append((xv, yv, zv))
        g_ho.append(ro)
        g_hi.append(ri)
    pb_cab.add_curved_shell(g_ho, g_hi, T_ALCANTARA, u_scale=2.0, v_scale=2.0)

    # Windshield top header bolster + twin classic padded VW sun visors + interior A-pillar trim
    pb_cab.add_box((0.0, 1.345, 0.425), (1.06, 0.044, 0.072), T_TRIM, bevel=0.012, segs=2)
    for sg in (-1.0, 1.0):
        pb_cab.add_box((sg * 0.27, 1.318, 0.435), (0.36, 0.016, 0.095), T_ALCANTARA, rot_euler=(math.radians(36.0), 0.0, 0.0), bevel=0.006, segs=2)
        # Slender curved interior A-pillar trim along Beetle windshield posts
        pb_cab.add_curved_tube([
            (sg * 0.605, 0.920, 0.625),
            (sg * 0.585, 1.125, 0.540),
            (sg * 0.535, 1.315, 0.430),
            (sg * 0.545, 1.335, -0.450),
        ], 0.022, T_TRIM, segs=24)

    # 6. Sleek Compact Framed Vintage Chrome-Backed Rear-View Mirror + Flush Native Round Wing Mirrors!
    # Compact vintage Beetle mirror mounted HIGH at Y=1.278, Z=0.445 on slender chrome stalk anchored into windshield header!
    mx_c, my_c, mz_c = 0.0, 1.278, 0.442
    mw_c, mh_c, md_c = 0.146, 0.039, 0.018
    m_yaw = -9.0  # angled toward LHD driver
    pb_cab.add_sculpted_mirror_housing((mx_c, my_c, mz_c), mw_c, mh_c, md_c, m_yaw, T_ALU, T_TRIM, bullet=False, segs=28)
    pb_ctrl.add_sphere((mx_c, my_c + 0.010, mz_c + 0.010), 0.0075, T_ALU, segs=24, rings=10)
    pb_ctrl.add_tube((mx_c, my_c + 0.010, mz_c + 0.010), (mx_c, 1.342, 0.425), 0.0052, T_ALU, segs=24)
    pb_ctrl.add_box((mx_c, 1.340, 0.425), (0.036, 0.012, 0.032), T_ALU, bevel=0.003, segs=1)
    ang_m = math.radians(m_yaw)
    mz_off = -md_c * 0.5 + 0.0028
    mM_E, mM_I = build_superellipse_mirror_disc(
        mx_c + mz_off * math.sin(ang_m), my_c, mz_c + mz_off * math.cos(ang_m),
        (mw_c - 0.004) * 0.5, (mh_c - 0.004) * 0.5, m_yaw, "M", p_exp=3.4, segs=24,
    )

    # Crisp vintage 28-segment chrome round VW Beetle door mirrors + curved chrome stalks
    # Shifted forward to mc_z=0.555 (stalk plinth at mc_z+0.015 + matte-black rubber plinth gasket) so
    # round chrome INT_Spiegel_L/R clears the exterior vent-window post 100%!
    mir_discs = [("M", mM_E, mM_I)]
    spiegel = {"M": {"pos": [0.0, 1.340, -2.064], "yaw": 0.0}}
    for sk, sg in (("L", +1.0), ("R", -1.0)):
        mc_x, mc_y, mc_z = sg * 0.785, 1.038, 0.555
        m_yaw_s = sg * 16.0
        # Thin matte-black rubber plinth gasket (T_TRIM) cleanly under chrome door-top mounting plinth!
        pb_cab.add_box((sg * 0.692, 0.922, mc_z + 0.015), (0.044, 0.006, 0.062), T_TRIM, bevel=0.002, segs=1)
        # Beveled chrome door-top mounting plinth + high-arch 24-segment chrome mirror stalk!
        pb_ctrl.add_box((sg * 0.692, 0.931, mc_z + 0.015), (0.038, 0.014, 0.056), T_ALU, bevel=0.003, segs=1)
        pb_ctrl.add_curved_tube([
            (sg * 0.698, 0.936, mc_z + 0.015),
            (sg * 0.742, 0.988, mc_z + 0.015),
            (mc_x, mc_y - 0.042, mc_z + 0.018),
        ], 0.009, T_ALU, segs=24)
        pb_ctrl.add_sphere((mc_x, mc_y - 0.040, mc_z + 0.018), 0.0115, T_ALU, segs=24, rings=10)
        # Sculpted 28-segment round chrome vintage Beetle mirror housing + recessed black gasket
        pb_ctrl.add_sculpted_mirror_housing((mc_x, mc_y, mc_z + 0.026), 0.098, 0.098, 0.054, m_yaw_s, T_ALU, T_TRIM, bullet=True, segs=28)
        ang_s = math.radians(m_yaw_s)
        sz_off = -0.054 * 0.5 + 0.003
        mE, mI = build_superellipse_mirror_disc(
            mc_x + sz_off * math.sin(ang_s), mc_y, (mc_z + 0.026) + sz_off * math.cos(ang_s),
            0.047, 0.047, m_yaw_s, sk, p_exp=2.0, segs=24,
        )
        mir_discs.append((sk, mE, mI))
        spiegel[sk] = {"pos": [round(mc_x + sg * 0.03, 3), round(mc_y, 3), round(mc_z - 0.02, 3)], "yaw": round(sg * 14.0, 1)}

    hide_list = ["Fahrer", "Lenkrad", "Innenraum", "Kasten Kofferraum", "Außenspiegel" if is_fusca else "Spiegel"]
    cabin_tris, wheel_tris, bsz = export_k16_cockpit(
        car_dir, f"waveB_classic_{cid}", vr_eye, lenkrad, spiegel,
        [pb_cab, pb_dash, pb_gauge, pb_ctrl, pb_seat],
        mir_discs, wheel_parts, hide_old_interior=False,
        cockpit_fov=68, cockpit_ausblenden=hide_list,
    )
    return cabin_tris, wheel_tris, bsz


# ==============================================================================
# CARS 7 & 8: POLISH EXISTING 17.8k-TRI BLENDER RALLY COCKPITS (`fmccentre04`, `saxxon`)
# ==============================================================================
def polish_rally_car(cid):
    """Preserves ALL existing 17.8k-tri Blender rally cockpit parts + V31 wheel,
    adds precision-fitted matte-dark A-pillar / header / door-frame / footwell seals (INT_VR_SealTrim),
    and hides all legacy co-driver/driver/cage meshes on saxxon!
    """
    car_dir = os.path.join(AUTOS_DIR, cid)
    cp = os.path.join(car_dir, "cockpit.json")
    cb = os.path.join(car_dir, "cockpit.bin")
    cj, cE, cI = bin_kompakt.lesen(cp, cb)

    pb_seal = PartBuilder("INT_VR_SealTrim", gruppe="cockpit", rolle="cockpit", rough=0.88, metal=0.04)

    if cid == "fmccentre04":
        # Measured white exterior A-pillar (`BODY_s_13`, `DOOR_s_3`, `BODYSPACER_s_1`):
        #   y=0.77..1.24, X=±0.75..±0.54, Z=0.82..0.16!
        # Seal left & right A-pillars + upper door-frame white sliver + roof cant rails cleanly!
        for sg in (-1.0, 1.0):
            # Sculpted matte-dark A-pillar fairing shell hugging right over the white exterior pillar strip
            # Outer/inner curve points from dash beltline (y=0.77) up to roof header (y=1.24)
            pts_ap = [
                (sg * 0.745, 0.770, 0.760),
                (sg * 0.715, 0.895, 0.595),
                (sg * 0.660, 1.035, 0.415),
                (sg * 0.595, 1.155, 0.255),
                (sg * 0.548, 1.225, 0.165),
            ]
            # Wrap sleek oval/boxy dark pillar trim strip covering the entire white inner face cleanly
            pb_seal.add_curved_tube(pts_ap, 0.042, T_TRIM, segs=24)
            # Secondary inboard flat flange bridging gap between white A-pillar and foam roll-cage bar!
            for k in range(len(pts_ap) - 1):
                p0 = Vector(pts_ap[k])
                p1 = Vector(pts_ap[k + 1])
                mid = (p0 + p1) * 0.5
                d = p1 - p0
                ln = d.length
                pitch = math.atan2(d.y, max(1e-4, -d.z))
                yaw = math.atan2(d.x, max(1e-4, -d.z))
                pb_seal.add_box(
                    (mid.x - sg * 0.010, mid.y, mid.z - 0.015),
                    (0.068, 0.048, ln + 0.04),
                    T_ALCANTARA, rot_euler=(pitch, yaw * 0.35, 0.0), bevel=0.010, segs=2,
                )
            # Upper side-window cant-rail & door-frame header trim (seals white top-right strip in RIGHT +40!)
            pb_seal.add_curved_tube([
                (sg * 0.548, 1.225, 0.165),
                (sg * 0.640, 1.235, -0.020),
                (sg * 0.715, 1.225, -0.300),
                (sg * 0.745, 1.205, -0.580),
            ], 0.042, T_TRIM, segs=24)
            # B-pillar vertical dark cover
            pb_seal.add_tube((sg * 0.755, 0.770, -0.560), (sg * 0.735, 1.210, -0.560), 0.042, T_TRIM, segs=24)
            # Lower dash-to-A-pillar corner gusset (stays strictly inside X<=0.745 so wing mirror stays 100% visible!)
            pb_seal.add_box((sg * 0.718, 0.805, 0.790), (0.095, 0.115, 0.145), T_TRIM, bevel=0.008, segs=1)

        # Continuous matte-dark upper windshield header & roof headliner sealing top of cabin cleanly!
        pb_seal.add_box((0.0, 1.238, 0.215), (1.16, 0.056, 0.185), T_ALCANTARA, rot_euler=(math.radians(24.0), 0.0, 0.0), bevel=0.012, segs=2)
        pb_seal.add_box((0.0, 1.258, -0.220), (1.28, 0.044, 0.780), T_ALCANTARA, bevel=0.012, segs=1)

    elif cid == "saxxon":
        # Measured beige/tan exterior A-pillar (`TRENNER2_s_0`, `RECT_s_1`, `FRAMES_s_4`, `BODY_s_15`):
        #   y=0.76..1.16, X=±0.73..±0.58, Z=0.80..0.17!
        for sg in (-1.0, 1.0):
            pts_ap = [
                (sg * 0.725, 0.760, 0.780),
                (sg * 0.695, 0.880, 0.595),
                (sg * 0.648, 1.005, 0.400),
                (sg * 0.605, 1.115, 0.235),
                (sg * 0.585, 1.158, 0.170),
            ]
            pb_seal.add_curved_tube(pts_ap, 0.042, T_TRIM, segs=24)
            for k in range(len(pts_ap) - 1):
                p0 = Vector(pts_ap[k])
                p1 = Vector(pts_ap[k + 1])
                mid = (p0 + p1) * 0.5
                d = p1 - p0
                ln = d.length
                pitch = math.atan2(d.y, max(1e-4, -d.z))
                yaw = math.atan2(d.x, max(1e-4, -d.z))
                pb_seal.add_box(
                    (mid.x - sg * 0.008, mid.y, mid.z - 0.014),
                    (0.068, 0.046, ln + 0.04),
                    T_ALCANTARA, rot_euler=(pitch, yaw * 0.35, 0.0), bevel=0.010, segs=2,
                )
            # Upper door-frame cant-rail & B-pillar trim (seals beige upper rail in LEFT/RIGHT!)
            pb_seal.add_curved_tube([
                (sg * 0.585, 1.158, 0.170),
                (sg * 0.655, 1.155, -0.050),
                (sg * 0.710, 1.140, -0.320),
                (sg * 0.730, 1.125, -0.560),
            ], 0.042, T_TRIM, segs=24)
            pb_seal.add_tube((sg * 0.745, 0.760, -0.520), (sg * 0.725, 1.130, -0.520), 0.040, T_TRIM, segs=24)
            # Lower footwell kick-panel & under-dash corner seals (ELIMINATES blue floor-corner triangle in FRONT & DOWN -25!)
            pb_seal.add_box((sg * 0.715, 0.340, 0.640), (0.145, 0.440, 0.620), T_TRIM, bevel=0.010, segs=1)
            pb_seal.add_box((sg * 0.580, 0.320, 0.895), (0.360, 0.420, 0.140), T_TRIM, bevel=0.010, segs=1)

        # Continuous matte-dark windshield header bolster & roof headliner
        pb_seal.add_box((0.0, 1.162, 0.220), (1.22, 0.054, 0.185), T_ALCANTARA, rot_euler=(math.radians(22.0), 0.0, 0.0), bevel=0.012, segs=2)
        pb_seal.add_box((0.0, 1.175, -0.200), (1.30, 0.042, 0.740), T_ALCANTARA, bevel=0.012, segs=1)

        # Ensure ALL legacy saxxon interior/co-driver/driver/cage meshes are hidden in auto.json cockpitAusblenden!
        hide_saxxon = [
            "CDRBODY1_s_0", "CDRBODY2_s_1", "CDRBODY3_s_1", "CDRBODY4_s_4", "CDRBODY5_s_9", "CDRBODY6_s_0",
            "HELMETCDRP1_s_2", "HELMETCDRP2_s_3", "HELMETDRP1_s_2", "HELMETDRP2_s_5",
            "ROLLCAGE_s_13", "GEARSHIFTER_s_2", "HANDBRAKE_s_1",
            "FACEDR_s_0", "FACECDR_s_1", "OBJECT_s_4",
            "DRBODY1_s_0", "DRBODY2_s_0", "DRBODY3_s_1", "DRBODY4_s_1", "DRBODY5_s_4", "DRBODY6_s_9",
            "SEATSP1_s_2", "SEATSP2_s_3", "STEERWHEELP_s_2",
            "TABLEAU_s_6", "TABLEAUP1_s_10", "TABLEAUSIDE_s_8", "RVMIRRORIN_s_3",
        ]
        update_auto_meta(car_dir, hide_add=hide_saxxon)

    # Rebuild cockpit buffer preserving ALL existing parts idempotently + adding fresh INT_VR_SealTrim!
    teile, all_E, all_I = [], [], []
    cabin_tris, wheel_tris = 0, 0
    for t in cj.get("teile", []):
        if t.get("name") == "INT_VR_SealTrim":
            continue
        sub_E, sub_I = extract_part(cE, cI, t)
        if len(sub_I) == 0:
            continue
        append_raw_part(teile, all_E, all_I, t["name"], t.get("rolle", "cockpit"), t.get("gruppe", "cockpit"),
                        sub_E, sub_I, t.get("rough", 0.5), t.get("metal", 0.1), t.get("tex"))
        if t.get("gruppe") == "lenkrad":
            wheel_tris += len(sub_I) // 3
        else:
            cabin_tris += len(sub_I) // 3

    sE, sI = pb_seal.finalize_to_arrays()
    append_raw_part(teile, all_E, all_I, pb_seal.name, pb_seal.rolle, pb_seal.gruppe, sE, sI, pb_seal.rough, pb_seal.metal)
    cabin_tris += len(sI) // 3

    E_final = np.vstack(all_E).astype(np.float32)
    I_final = np.concatenate(all_I).astype(np.uint16)
    cj_out = dict(cj)
    cj_out["ecken"] = int(len(E_final))
    cj_out["indizes"] = int(len(I_final))
    cj_out["teile"] = teile

    meta_out, b_out = bin_kompakt.packen(cj_out, E_final, I_final)
    assert len(b_out) == meta_out["indexAb"] + meta_out["indizes"] * 2
    _, E_chk, I_chk = bin_kompakt.lesen_aus(meta_out, b_out)
    assert np.array_equal(I_chk, I_final)
    assert np.max(np.abs(E_chk[:, :3] - E_final[:, :3])) <= max(meta_out["quant"]["pos"][3:]) * 0.51 + 1e-5

    with open(cb, "wb") as f:
        f.write(b_out)
    with io.open(cp, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_out, f, ensure_ascii=False, indent=1)

    return cabin_tris, wheel_tris, len(b_out)


# ==============================================================================
# Main CLI Dispatcher
# ==============================================================================
BUILDERS = {
    "porsche917k": build_porsche917k,
    "lolat70": build_lolat70,
    "spider": build_spider,
    "caravelle": build_caravelle,
    "kaefer": lambda: build_beetle_family("kaefer"),
    "fusca": lambda: build_beetle_family("fusca"),
    "fmccentre04": lambda: polish_rally_car("fmccentre04"),
    "saxxon": lambda: polish_rally_car("saxxon"),
}


def _parse_only():
    argv = sys.argv
    if "--" not in argv:
        return None
    extra = argv[argv.index("--") + 1:]
    only = []
    i = 0
    while i < len(extra):
        if extra[i] == "--only" and i + 1 < len(extra):
            only.extend(x.strip() for x in extra[i + 1].split(",") if x.strip())
            i += 2
        elif extra[i].startswith("--only="):
            only.extend(x.strip() for x in extra[i].split("=", 1)[1].split(",") if x.strip())
            i += 1
        else:
            i += 1
    return set(only) if only else None


def main():
    only = _parse_only()
    targets = [c for c in WAVE_B_CARS if only is None or c in only]
    if only is not None:
        unknown = sorted(only - set(WAVE_B_CARS))
        if unknown:
            raise SystemExit(f"ERROR: unknown Wave B car(s): {unknown}")

    print(f"Blender {bpy.app.version_string} — OmegaSim Wave B Classics VR Cockpits ({len(targets)} cars)...")
    for cid in targets:
        cabin_tris, wheel_tris, bsz = BUILDERS[cid]()
        print(f"  OK {cid:14s}: cabin_tris={cabin_tris:5d} | wheel_tris={wheel_tris:4d} | total={cabin_tris+wheel_tris:5d} | bin={bsz/1024:6.1f} KB")
    print("DONE.")


if __name__ == "__main__":
    main()
