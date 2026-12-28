#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.1.9 — Ferrari 512 BB LM AAA Cockpit Fix (Blender 5.3).

Fixes all P0 cockpit defects on img/autos/ferrari512bb/ while preserving its native
high-detail Ferrari 512 BB LM cabin, steering wheel, seats & dash architecture:
  1. Hides duplicate native static gauges & needles directly via cockpit.json `cockpitAusblenden`:
       z_gaugecluster_a.001, RPM_SUB0, RPM_SUB1, RPM_SUB2, OILTEMP.001, WATERTEMP.001,
       Object124.001, Object131.001, Object130.001, Object140.001
     (plus existing EXT_WINDOWS.001, INT_WINDOWS.001, MIRRORS.001, Object118.001).
  2. Replaces the crude floating rectangular black INT_LiveDash_Bezel slab with sculpted
     individual 32-segment chamfered chrome/satin-black analog gauge bezels + 5 live
     T_CLASSIC_GAUGE (1,3) circular dials recessed flush inside the native 512 BB binnacle!
  3. Adds a sleek curved dark Alcantara windshield top header strip & folded sun visors
     hugging the measured windows_SUB0 contour from Z=0.16..0.40 so INT_MirHousing_M and
     its curved stalk anchor solidly into a real roof header instead of floating in sky!
  4. Seals the jagged bottom-left (and symmetric right) native door-sill corner gap with
     a contoured beveled dark Alcantara sill bolster tucked strictly inside exterior sills.
  5. Fixes spiegel.L.yaw = 14.0 / spiegel.R.yaw = -14.0 and seats 24-segment shaped live
     side mirrors (INT_Spiegel_L/R) flush inside native wingmirrorl_a.001 / wingmirrorr_a.001
     with slim matte-black inner gasket rings.
  6. Exports ONLY img/autos/ferrari512bb/cockpit.bin (k16) + cockpit.json (never edits auto.json!).

Run via Blender 5.3:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --python tools/fix_f512bb_cockpit_v219.py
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

CAR_ID = "ferrari512bb"
CAR_DIR = os.path.join(REPO, "img", "autos", CAR_ID)
CK_ATLAS = "img/autos/vr_cockpit_atlas.webp"
CK_ATLAS_N = "img/autos/vr_cockpit_atlas_n.webp"

# 4x4 vr_cockpit_atlas.webp tile coordinates (V=0 top)
T_ALCANTARA = (0, 0)
T_LEATHER = (2, 0)
T_ALU = (3, 0)
T_TRIM = (0, 3)
T_CLASSIC_GAUGE = (1, 3)

# Exact 1:1 sub-tile UV boxes in tile (1, 3) matching src/60e2-vr.js vfCockpitInstrTex!
UV_CL_TACH   = (0.025, 0.025, 0.475, 0.475)
UV_CL_SPEEDO = (0.525, 0.025, 0.975, 0.475)
UV_CL_OIL    = (0.030, 0.604, 0.322, 0.896)
UV_CL_WATER  = (0.354, 0.604, 0.646, 0.896)
UV_CL_FUEL   = (0.678, 0.604, 0.970, 0.896)

VR_EYE = [0.252, 0.860, -0.048]
COCKPIT_FOV = 66

# Verified exact part names in img/autos/ferrari512bb/auto.json
COCKPIT_HIDE = [
    "EXT_WINDOWS.001",
    "INT_WINDOWS.001",
    "MIRRORS.001",
    "Object118.001",
    "z_gaugecluster_a.001",
    "RPM_SUB0",
    "RPM_SUB1",
    "RPM_SUB2",
    "OILTEMP.001",
    "WATERTEMP.001",
    "Object124.001",
    "Object131.001",
    "Object130.001",
    "Object140.001",
]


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
    def __init__(self, name, gruppe="cockpit", rolle="cockpit", rough=0.78, metal=0.06, open_driver_facing=False):
        self.name = name
        self.gruppe = gruppe
        self.rolle = rolle
        self.rough = float(rough)
        self.metal = float(metal)
        self.open_driver_facing = open_driver_facing
        self.bm = bmesh.new()
        self.uv_layer = self.bm.loops.layers.uv.new("UVMap")

    def add_box(self, center, size, tile, rot_euler=(0.0, 0.0, 0.0), bevel=0.004, segs=2, u_scale=2.4, v_scale=2.4):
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
        _uv_triplanar(self.bm, self.uv_layer, tile, u_scale=u_scale, v_scale=v_scale, face_filter=new_faces)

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
        _uv_triplanar(self.bm, self.uv_layer, tile, u_scale=3.0, v_scale=3.0, face_filter=new_faces)

    def add_curved_tube(self, points, radius, tile, segs=24, cap_ends=True):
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
        _uv_triplanar(self.bm, self.uv_layer, tile, u_scale=2.8, v_scale=2.8, face_filter=new_faces)

    def add_sphere(self, center, radius, tile, segs=24, rings=10):
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center))
        faces_before = set(self.bm.faces)
        bmesh.ops.create_uvsphere(self.bm, u_segments=segs, v_segments=rings, radius=radius, matrix=mat)
        new_faces = [f for f in self.bm.faces if f not in faces_before]
        self.bm.normal_update()
        _uv_triplanar(self.bm, self.uv_layer, tile, u_scale=3.0, v_scale=3.0, face_filter=new_faces)

    def add_curved_shell(self, grid_outer, grid_inner, tile, u_scale=2.2, v_scale=2.2):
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
        _uv_triplanar(self.bm, self.uv_layer, tile, u_scale=u_scale, v_scale=v_scale, face_filter=faces)

    def add_stepped_bezel(self, center, outer_r, inner_r, depth, tile_body, tile_lip=None, rot_euler=(0.0, 0.0, 0.0), segs=32):
        """Multi-stepped 32-segment chamfered classic analog gauge bezel ring (Veglia/512 BB style!)."""
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center)) @ _rot_mat(rot_euler)
        w = outer_r - inner_r
        prof = [
            (outer_r + w * 0.20, +depth * 0.50),
            (outer_r + w * 0.20, -depth * 0.10),
            (outer_r,            -depth * 0.42),
            (outer_r - w * 0.30, -depth * 0.56),
            (inner_r + w * 0.25, -depth * 0.56),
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

    def add_disc(self, center, radius, tile, sub=(0.0, 0.0, 1.0, 1.0), rot_euler=(0.0, 0.0, 0.0), segs=32):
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
            f = self.bm.faces.new((vc, ring[i], ring[inext]))
            f.loops[0][self.uv_layer].uv = c_uv
            f.loops[1][self.uv_layer].uv = uvs[i]
            f.loops[2][self.uv_layer].uv = uvs[inext]

    def add_sculpted_mirror_housing(self, center, w, h, depth, yaw_deg, tile_shell=T_TRIM, tile_bezel=T_TRIM, segs=28):
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center)) @ Matrix.Rotation(math.radians(yaw_deg), 4, "Y")
        hw, hh = w * 0.5, h * 0.5
        rim_t = 0.0068
        z_front = -depth * 0.5
        z_cav = z_front + 0.0080
        z_rear = +depth * 0.5

        def _pt(a, rx, ry, pwr=0.56):
            ca, sa = math.cos(a), math.sin(a)
            return math.copysign(abs(ca) ** pwr, ca) * rx, math.copysign(abs(sa) ** pwr, sa) * ry

        in_f, out_f, in_c, mid_r, tail_r = [], [], [], [], []
        for i in range(segs):
            a = i * math.tau / segs
            ix, iy = _pt(a, hw, hh)
            ox, oy = _pt(a, hw + rim_t, hh + rim_t)
            mx, my = _pt(a, (hw + rim_t) * 0.94, (hh + rim_t) * 0.94)
            tx, ty = _pt(a, (hw + rim_t) * 0.72, (hh + rim_t) * 0.70)
            in_f.append(self.bm.verts.new(mat @ Vector((ix, iy, z_front))))
            out_f.append(self.bm.verts.new(mat @ Vector((ox, oy, z_front + 0.0022))))
            in_c.append(self.bm.verts.new(mat @ Vector((ix * 0.98, iy * 0.98, z_cav))))
            mid_r.append(self.bm.verts.new(mat @ Vector((mx, my, z_front + depth * 0.56))))
            tail_r.append(self.bm.verts.new(mat @ Vector((tx, ty, z_rear))))

        v_bc = self.bm.verts.new(mat @ Vector((0.0, 0.0, z_cav + 0.002)))
        v_nc = self.bm.verts.new(mat @ Vector((0.0, 0.0, z_rear + 0.006)))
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
        _uv_triplanar(self.bm, self.uv_layer, tile_bezel, u_scale=2.5, v_scale=2.5, face_filter=bezel_f)
        _uv_triplanar(self.bm, self.uv_layer, tile_shell, u_scale=2.2, v_scale=2.2, face_filter=shell_f)

    def add_superellipse_gasket(self, center, rx, ry, yaw_deg, depth=0.010, rim_t=0.0048, p_exp=2.8, tile=T_TRIM, segs=28):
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
            r_in_f.append(self.bm.verts.new(mat @ Vector((ix, iy, 0.002))))
            r_out_f.append(self.bm.verts.new(mat @ Vector((ox, oy, -0.001))))
            r_out_b.append(self.bm.verts.new(mat @ Vector((ox * 0.96, oy * 0.96, depth))))
        faces = []
        for i in range(segs):
            inext = (i + 1) % segs
            faces.append(self.bm.faces.new((r_out_f[i], r_in_f[i], r_in_f[inext], r_out_f[inext])))
            faces.append(self.bm.faces.new((r_out_b[i], r_out_f[i], r_out_f[inext], r_out_b[inext])))
        self.bm.normal_update()
        _uv_triplanar(self.bm, self.uv_layer, tile, u_scale=2.5, v_scale=2.5, face_filter=faces)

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
            sharp = [e for e in self.bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(54.0)]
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


def build_superellipse_mirror_disc(cx, cy, cz, rx, ry, yaw_deg, slot, p_exp=2.8, segs=24, pitch_deg=0.0):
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


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # Verify all COCKPIT_HIDE parts exist in auto.json (read-only!)
    aj = json.load(open(os.path.join(CAR_DIR, "auto.json"), encoding="utf-8"))
    avail = {t["name"] for t in aj.get("teile", [])}
    hide_list = [nm for nm in COCKPIT_HIDE if nm in avail]
    missing = [nm for nm in COCKPIT_HIDE if nm not in avail]
    if missing:
        print(f"WARNING: missing hide parts in ferrari512bb/auto.json: {missing}")

    pb_bezels = PartBuilder("INT_512BB_Bezels", rough=0.30, metal=0.72)
    pb_live   = PartBuilder("INT_LiveDash", rolle="cockpit_emissive", rough=0.10, metal=0.04, open_driver_facing=True)
    pb_header = PartBuilder("INT_512BB_Header", rough=0.86, metal=0.04)
    pb_sill   = PartBuilder("INT_512BB_SillSeal", rough=0.84, metal=0.04)
    pb_mir_m  = PartBuilder("INT_MirHousing_M", gruppe="fest", rolle="cockpit", rough=0.52, metal=0.18)

    # --------------------------------------------------------------------------
    # 1. SCULPTED INDIVIDUAL ROUND ANALOG GAUGE BEZELS + LIVE T_CLASSIC_GAUGE DIALS
    #    Recessed flush inside native 512 BB binnacle (Object056_SUB0 Z[0.521,0.619]
    #    & Object056_SUB14 Z[0.526,0.596]) — ZERO crude floating rectangular slab!
    # --------------------------------------------------------------------------
    dial_rot = (math.radians(13.0), 0.0, 0.0)
    # Recessed contoured dark matte instrument backing strictly behind dials inside native binnacle
    pb_header.add_box((0.248, 0.720, 0.556), (0.352, 0.078, 0.012), T_TRIM, rot_euler=dial_rot, bevel=0.004, segs=2)

    # Exact native 512 BB 5-gauge horizontal spread measured from z_gaugecluster_a.001 & needles:
    #   [OIL +0.393]  [SPEEDO +0.329]  [LARGE TACH +0.248]  [WATER +0.165]  [FUEL +0.104]
    dials_512bb = [
        (0.248, 0.728, 0.538, 0.0385, UV_CL_TACH),    # Center large Tachometer (100% clear through wheel!)
        (0.329, 0.716, 0.533, 0.0265, UV_CL_SPEEDO),  # Left-center Speedometer
        (0.165, 0.715, 0.533, 0.0265, UV_CL_WATER),   # Right-center Water Temp
        (0.393, 0.714, 0.535, 0.0215, UV_CL_OIL),     # Far-left Oil Pressure
        (0.104, 0.712, 0.535, 0.0215, UV_CL_FUEL),    # Far-right Fuel
    ]
    for gx, gy, gz, gr, uv_sub in dials_512bb:
        # Individual cylindrical dark dial cup seating cleanly back into binnacle recess
        pb_header.add_tube((gx, gy, gz + 0.001), (gx, gy, gz + 0.020), gr + 0.0042, T_TRIM, segs=32, cap_ends=False)
        # Sculpted 32-seg stepped matte-black bezel body with crisp brushed-chrome inner rim lip!
        pb_bezels.add_stepped_bezel(
            (gx, gy, gz - 0.003), gr + 0.0048, gr - 0.0005, 0.013,
            tile_body=T_TRIM, tile_lip=T_ALU, rot_euler=dial_rot, segs=32,
        )
        # Live animated Veglia/VDO circular dial face (INT_LiveDash, T_CLASSIC_GAUGE)
        pb_live.add_disc((gx, gy, gz - 0.0012), gr, T_CLASSIC_GAUGE, sub=uv_sub, rot_euler=dial_rot, segs=32)

    # --------------------------------------------------------------------------
    # 2. SLEEK DARK ALCANTARA CURVED WINDSHIELD TOP HEADER STRIP + SUN VISORS
    #    Anchors INT_MirHousing_M & its stalk solidly into a real curved roof header
    #    (measured windows_SUB0: Z=0.16..0.40, Y=1.044..0.992, |X|<=0.575)!
    # --------------------------------------------------------------------------
    hdr_stations = [
        (0.155, 1.046, 0.562),
        (0.220, 1.038, 0.566),
        (0.285, 1.024, 0.570),
        (0.345, 1.008, 0.574),
        (0.398, 0.992, 0.578),
    ]
    nx_h = 16
    g_out, g_in = [], []
    for zs, yc, hw in hdr_stations:
        ro, ri = [], []
        for ix in range(nx_h + 1):
            u = -1.0 + 2.0 * (ix / float(nx_h))
            x = u * hw
            # Subtle domed windshield header arch matching Ferrari 512 BB canopy
            y_bot = yc - 0.032 * (u * u)
            z_arc = zs - 0.025 * (u * u)
            ri.append((x, y_bot, z_arc))
            ro.append((x, y_bot + 0.016, z_arc))
        g_in.append(ri)
        g_out.append(ro)
    pb_header.add_curved_shell(g_out, g_in, T_ALCANTARA, u_scale=2.4, v_scale=2.4)

    # Molded front matte-black rubberized header finishing lip along Z ~ 0.398
    lip_pts = []
    for ix in range(15):
        u = -1.0 + 2.0 * (ix / 14.0)
        x = u * 0.575
        y = 0.994 - 0.032 * (u * u)
        z = 0.398 - 0.025 * (u * u)
        lip_pts.append((x, y, z))
    pb_header.add_curved_tube(lip_pts, 0.011, T_TRIM, segs=24, cap_ends=True)

    # Compact folded matte Alcantara sun visors tucked flush against curved header
    for sg in (-1.0, 1.0):
        pb_header.add_box((sg * 0.285, 1.018, 0.285), (0.31, 0.012, 0.095), T_ALCANTARA,
                          rot_euler=(math.radians(14.0), 0.0, sg * math.radians(-4.0)), bevel=0.004, segs=2)

    # --------------------------------------------------------------------------
    # 3. SCULPTED CENTER REARVIEW MIRROR ANCHORED SOLIDLY INTO HEADER STRIP
    # --------------------------------------------------------------------------
    mx_c, my_c, mz_c = 0.000, 0.956, 0.348
    mw_c, mh_c, md_c = 0.166, 0.044, 0.022
    m_yaw = -8.0  # subtly angled toward LHD driver (+X = 0.252)
    pb_mir_m.add_sculpted_mirror_housing((mx_c, my_c, mz_c), mw_c, mh_c, md_c, m_yaw, T_TRIM, T_TRIM, segs=28)
    pb_mir_m.add_sphere((mx_c, my_c + 0.009, mz_c + 0.013), 0.0085, T_TRIM, segs=24, rings=10)
    # Curved solid mounting stalk rising directly INTO the curved Alcantara roof header at (0.0, 1.014, 0.332)!
    pb_mir_m.add_curved_tube([
        (mx_c, my_c + 0.010, mz_c + 0.013),
        (mx_c, my_c + 0.034, mz_c + 0.006),
        (mx_c, 1.014, 0.332),
    ], 0.0062, T_TRIM, segs=24, cap_ends=True)
    # Beveled header anchor footplate seated solidly inside the Alcantara header strip
    pb_mir_m.add_box((mx_c, 1.014, 0.332), (0.042, 0.014, 0.040), T_TRIM, bevel=0.004, segs=1)

    ang_m = math.radians(m_yaw)
    mz_off = -md_c * 0.5 + 0.0030
    mM_E, mM_I = build_superellipse_mirror_disc(
        mx_c + mz_off * math.sin(ang_m), my_c, mz_c + mz_off * math.cos(ang_m),
        (mw_c - 0.004) * 0.5, (mh_c - 0.004) * 0.5, m_yaw, "M", p_exp=3.4, segs=24,
    )

    # --------------------------------------------------------------------------
    # 4. BEVELED DARK ALCANTARA DOOR-SILL CORNER BOLSTER SEALING LEFT & RIGHT SILL GAP
    #    Measured native gap zone: |X| in [0.65..0.77], Y in [0.24..0.69], Z in [0.30..0.72]
    #    Strictly inside exterior doorsill_a_SUB0 (|X| = 0.87..0.91 -> ZERO exterior bleed!)
    # --------------------------------------------------------------------------
    for sg in (+1.0, -1.0):
        # Contoured beveled Alcantara sill bolster sealing lower-outer door/kick-panel corner
        pb_sill.add_box((sg * 0.722, 0.445, 0.540), (0.088, 0.420, 0.460), T_ALCANTARA, bevel=0.018, segs=2, u_scale=2.4, v_scale=2.4)
        # Upper beveled sill lip bridging cleanly up to window beltline (Y=0.69) & A-pillar foot
        pb_sill.add_box((sg * 0.715, 0.655, 0.560), (0.072, 0.095, 0.380), T_ALCANTARA, bevel=0.014, segs=2, u_scale=2.4, v_scale=2.4)
        # Forward footwell outer kick closeout sealing front-lower corner completely
        pb_sill.add_box((sg * 0.695, 0.410, 0.710), (0.105, 0.360, 0.145), T_TRIM, bevel=0.012, segs=2, u_scale=2.4, v_scale=2.4)

    # --------------------------------------------------------------------------
    # 5. LIVE SIDE MIRRORS (INT_Spiegel_L/R) FLUSH INSIDE wingmirrorl/r_a.001
    #    Measured MIRRORS.001 L: ctr=(0.855, 0.785, 0.457), half=(0.079, 0.048), yaw=+2.2 deg
    #    Measured wingmirrorl rear rim: Z=0.446..0.468
    #    Seat 24-seg live glass cleanly proud at Z=0.450, yaw=±4.0 deg + slim dark rubber gasket!
    # --------------------------------------------------------------------------
    mir_lr_discs = []
    for slot, sg in (("L", +1.0), ("R", -1.0)):
        sx_m, sy_m, sz_m = sg * 0.858, 0.786, 0.450
        syaw_mesh = sg * 4.0
        pb_mir_m.add_superellipse_gasket((sx_m, sy_m, sz_m + 0.002), 0.068, 0.041, syaw_mesh, depth=0.010, rim_t=0.005, p_exp=2.8, tile=T_TRIM, segs=28)
        mE, mI = build_superellipse_mirror_disc(sx_m, sy_m, sz_m - 0.001, 0.067, 0.040, syaw_mesh, slot, p_exp=2.8, segs=24)
        mir_lr_discs.append((slot, mE, mI))

    spiegel = {
        "L": {"pos": [0.915, 0.786, 0.430], "yaw": 14.0},
        "R": {"pos": [-0.915, 0.786, 0.430], "yaw": -14.0},
        "M": {"pos": [0.0, 1.055, -2.064], "yaw": 0.0},
    }

    # --------------------------------------------------------------------------
    # 6. PACK K16 COCKPIT.BIN + COCKPIT.JSON (DO NOT TOUCH AUTO.JSON!)
    # --------------------------------------------------------------------------
    teile, all_E, all_I = [], [], []

    def push(name, rolle, gruppe, E_p, I_p, rough, metal):
        if len(I_p) == 0:
            return
        assert len(E_p) < 65536
        e0 = sum(len(x) for x in all_E)
        i0 = sum(len(x) for x in all_I)
        all_E.append(E_p.astype(np.float32))
        all_I.append(I_p.astype(np.uint16))
        teile.append({
            "name": name,
            "gruppe": gruppe,
            "rolle": rolle,
            "ecke0": int(e0),
            "ecken": int(len(E_p)),
            "index0": int(i0),
            "indizes": int(len(I_p)),
            "rough": round(float(rough), 3),
            "metal": round(float(metal), 3),
        })

    for slot, mE, mI in mir_lr_discs:
        push(f"INT_Spiegel_{slot}", f"spiegel_{slot.lower()}", "fest", mE, mI, 0.04, 0.92)
    push("INT_Spiegel_M", "spiegel_m", "fest", mM_E, mM_I, 0.04, 0.92)

    for pb in (pb_mir_m, pb_header, pb_sill, pb_bezels, pb_live):
        Ep, Ip = pb.finalize_to_arrays()
        push(pb.name, pb.rolle, pb.gruppe, Ep, Ip, pb.rough, pb.metal)

    E_final = np.vstack(all_E).astype(np.float32)
    I_final = np.concatenate(all_I).astype(np.uint16)
    assert np.all(np.isfinite(E_final)), "Non-finite vertex in ferrari512bb cockpit!"

    cj_out = {
        "version": 2,
        "style": "v219_f512bb_classic",
        "atlas": CK_ATLAS,
        "atlas_n": CK_ATLAS_N,
        "vr_eye": list(VR_EYE),
        "cockpitFov": int(COCKPIT_FOV),
        "cockpitAusblenden": hide_list,
        "hide_old_interior": False,
        "ecken": int(len(E_final)),
        "indizes": int(len(I_final)),
        "teile": teile,
        "spiegel": spiegel,
    }

    meta_out, b_out = bin_kompakt.packen(cj_out, E_final, I_final)
    meta_out.pop("schritt", None)
    assert len(b_out) == meta_out["indexAb"] + meta_out["indizes"] * 2
    _, E_chk, I_chk = bin_kompakt.lesen_aus(meta_out, b_out)
    assert np.array_equal(I_chk, I_final)
    assert np.max(np.abs(E_chk[:, :3] - E_final[:, :3])) <= max(meta_out["quant"]["pos"][3:]) * 0.51 + 1e-5

    cb = os.path.join(CAR_DIR, "cockpit.bin")
    cp = os.path.join(CAR_DIR, "cockpit.json")
    with open(cb, "wb") as f:
        f.write(b_out)
    with io.open(cp, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_out, f, ensure_ascii=False, indent=1)

    print(
        f"FERRARI512BB_v219_DONE: verts={len(E_final)} tris={len(I_final)//3} "
        f"bin={len(b_out)/1024:.1f}KB hide={len(hide_list)} parts={len(teile)}"
    )


if __name__ == "__main__":
    main()
