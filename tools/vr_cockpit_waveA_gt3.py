#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.0.32 — Wave A Film-Reference AAA 6-DOF VR Cockpits (Blender 5.3).

Upgrades all 7 Wave A race cars (6 GT3/DTM + 1 Formula 2026) to true 6-DOF VR-ready,
100% sealed, 12,000-22,000 cabin-tri Blender 5.3 interiors using shared
img/autos/vr_cockpit_atlas.webp (and preserving all v2.0.31 steering wheels / native bmwm4gt3 wheel):
  1. p992gt3r   — Sealed Porsche 992 GT3 R carbon cabin (eliminates upper-dash hole,
                  hides choking EXT_Banner & stray AUX_LIGHT strip, frames center mirror, preserves V31 wheel)
  2. gt3        — Sealed Porsche 911 GT3 cabin (eliminates white floating cowl bar, shell gaps,
                  and solid binnacle; centers LiveDash cleanly inside upper wheel window; fits exterior mirrors)
  3. amggt      — Sealed Mercedes-AMG GT3 long-hood cabin (eliminates detached red cowl/white hole,
                  repositions cabin/wheel cleanly behind windshield base, fits exterior AMG mirror pods)
  4. bmwm4gt3   — Sealed BMW M4 GT3 carbon cabin (replaces flat grey slab & rainbow bars, seals right
                  A-pillar/roof, frames native Tier-A BMW M4 GT3 steering wheel cleanly)
  5. audirs5    — Sealed Audi RS5 DTM carbon cabin (replaces raw low-poly INT_Dash & blocking INT_Cage,
                  tucks roll cage cleanly along A-pillars, frames center mirror cleanly)
  6. mustanggt3 — Sealed Ford Mustang GT3 carbon cabin (replaces crude carbon-brick dash & floating
                  black box over LiveDash, seals roof/A-pillar/sill gaps, tucks roll cage cleanly)
  7. formel26   — Detailed 15k+ tri F1 carbon monocoque cockpit aligned inside the real exterior F1
                  cockpit opening with SINGLE Halo (eliminates double overlapping Halos!),
                  sculpted FIA headrest collar, chassis switches, footwell/pedals, exterior-pod mirrors,
                  and translated V31 F1 butterfly wheel + lockstep LiveDash LCD.

Run via:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --python tools/vr_cockpit_waveA_gt3.py
  Optional: -- --only p992gt3r,formel26
"""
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

WAVE_A_CARS = ["p992gt3r", "gt3", "amggt", "bmwm4gt3", "audirs5", "mustanggt3", "formel26"]

# 4x4 Tile coordinates in vr_cockpit_atlas.webp (V=0 top, V=1 bottom)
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

UV_SHIFT_ROW = (0.052, 0.056, 0.948, 0.156)
UV_SWITCH_FULL = (0.022, 0.022, 0.978, 0.978)
UV_GT3_FULL = (0.020, 0.020, 0.980, 0.980)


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


def _tile_uv_scale(tile, u_scale, v_scale):
    """Raise UV density on fine woven materials (carbon twill, Alcantara, treadplate)."""
    if tile == T_CARBON:
        return max(float(u_scale), 7.0), max(float(v_scale), 7.0)
    if tile == T_ALCANTARA:
        return max(float(u_scale), 4.0), max(float(v_scale), 4.0)
    if tile == T_FLOOR:
        return max(float(u_scale), 5.0), max(float(v_scale), 5.0)
    return float(u_scale), float(v_scale)


def _uv_project(bm, uv_layer, tile, u_scale=3.2, v_scale=3.2, face_filter=None, sub=(0.0, 0.0, 1.0, 1.0)):
    u_scale, v_scale = _tile_uv_scale(tile, u_scale, v_scale)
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


def _build_grid_box_bmesh(size, nx, ny, nz, bevel, segs):
    """Build a surface-subdivided local box [-sx/2,+sx/2]x[-sy/2,+sy/2]x[-sz/2,+sz/2]
    with beveled outer 90-degree edges so every planar grid cell aligns to exact integer UV folds."""
    sx, sy, sz = float(size[0]), float(size[1]), float(size[2])
    tbm = bmesh.new()
    vcache = {}

    def gv(ix, iy, iz):
        key = (ix, iy, iz)
        v = vcache.get(key)
        if v is None:
            v = tbm.verts.new(Vector((
                (-0.5 + ix / float(nx)) * sx,
                (-0.5 + iy / float(ny)) * sy,
                (-0.5 + iz / float(nz)) * sz,
            )))
            vcache[key] = v
        return v

    # +X (ix=nx) and -X (ix=0)
    for iy in range(ny):
        for iz in range(nz):
            tbm.faces.new((gv(nx, iy, iz), gv(nx, iy + 1, iz), gv(nx, iy + 1, iz + 1), gv(nx, iy, iz + 1)))
            tbm.faces.new((gv(0, iy, iz), gv(0, iy, iz + 1), gv(0, iy + 1, iz + 1), gv(0, iy + 1, iz)))
    # +Y (iy=ny) and -Y (iy=0)
    for ix in range(nx):
        for iz in range(nz):
            tbm.faces.new((gv(ix, ny, iz), gv(ix, ny, iz + 1), gv(ix + 1, ny, iz + 1), gv(ix + 1, ny, iz)))
            tbm.faces.new((gv(ix, 0, iz), gv(ix + 1, 0, iz), gv(ix + 1, 0, iz + 1), gv(ix, 0, iz + 1)))
    # +Z (iz=nz) and -Z (iz=0)
    for ix in range(nx):
        for iy in range(ny):
            tbm.faces.new((gv(ix, iy, nz), gv(ix + 1, iy, nz), gv(ix + 1, iy + 1, nz), gv(ix, iy + 1, nz)))
            tbm.faces.new((gv(ix, iy, 0), gv(ix, iy + 1, 0), gv(ix + 1, iy + 1, 0), gv(ix + 1, iy, 0)))

    tbm.normal_update()
    if bevel > 0.0:
        b_edges = [
            e for e in tbm.edges
            if len(e.link_faces) == 2 and e.link_faces[0].normal.dot(e.link_faces[1].normal) < 0.5
        ]
        if b_edges:
            max_b = min(bevel, sx / (2.2 * nx), sy / (2.2 * ny), sz / (2.2 * nz))
            if max_b > 1e-4:
                bmesh.ops.bevel(
                    tbm, geom=b_edges, offset=max_b, offset_type="OFFSET",
                    segments=max(1, int(segs)), profile=0.55, affect="EDGES", clamp_overlap=True,
                )
    tbm.normal_update()
    return tbm


def _append_box_xform(dst_bm, dst_uv, xform_mat, size, tile, bevel=0.004, segs=2, u_scale=3.4, v_scale=3.4, sub=(0.0, 0.0, 1.0, 1.0)):
    sx, sy, sz = float(size[0]), float(size[1]), float(size[2])
    us, vs = _tile_uv_scale(tile, u_scale, v_scale)
    nx = max(1, min(18, int(round(sx * us)))) if sx > 0.24 else 1
    ny = max(1, min(18, int(round(sy * vs)))) if sy > 0.24 else 1
    nz = max(1, min(18, int(round(sz * us)))) if sz > 0.24 else 1
    # Effective integer repeat counts matching grid subdivisions so zero mid-quad UV folds occur!
    ru_x = float(nx) if nx > 1 else min(0.96, sx * us)
    ru_y = float(ny) if ny > 1 else min(0.96, sy * vs)
    ru_z = float(nz) if nz > 1 else min(0.96, sz * us)

    tbm = _build_grid_box_bmesh((sx, sy, sz), nx, ny, nz, bevel, segs)
    u0, v0, du, dv = _tile_uv_bounds(tile, sub=sub, pad=0.010)
    hx, hy, hz = max(1e-6, sx), max(1e-6, sy), max(1e-6, sz)

    vmap = {}
    for v in tbm.verts:
        vmap[v] = dst_bm.verts.new(xform_mat @ v.co)
    for f in tbm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        try:
            nf = dst_bm.faces.new([vmap[v] for v in f.verts])
        except ValueError:
            continue
        for src_v, lp in zip(f.verts, nf.loops):
            lx, ly, lz = src_v.co.x, src_v.co.y, src_v.co.z
            tx = (lx / hx + 0.5) * ru_x
            ty = (ly / hy + 0.5) * ru_y
            tz = (lz / hz + 0.5) * ru_z
            if ay >= ax and ay >= az:
                su, sv = tx, tz
            elif ax >= az:
                su, sv = tz, ty
            else:
                su, sv = tx, ty
            fu = abs(((su % 2.0) + 2.0) % 2.0 - 1.0)
            fv = abs(((sv % 2.0) + 2.0) % 2.0 - 1.0)
            lp[dst_uv].uv = (u0 + fu * du, v0 + fv * dv)
    tbm.free()


class AAApart:
    """High-craft Blender 5.3 bmesh builder for film-reference motorsport cockpits."""

    def __init__(self, name, gruppe="cockpit", rolle="cockpit", rough=0.65, metal=0.10, open_driver_facing=False):
        self.name = name
        self.gruppe = gruppe
        self.rolle = rolle
        self.rough = float(rough)
        self.metal = float(metal)
        self.open_driver_facing = open_driver_facing
        self.bm = bmesh.new()
        self.uv_layer = self.bm.loops.layers.uv.new("UVMap")

    def add_box(self, center, size, tile, rot_euler=(0.0, 0.0, 0.0), bevel=0.004, segs=2, u_scale=3.4, v_scale=3.4, sub=(0.0, 0.0, 1.0, 1.0)):
        xform = Matrix.Translation(Vector(center)) @ _rot_mat(rot_euler)
        _append_box_xform(self.bm, self.uv_layer, xform, size, tile, bevel=bevel, segs=segs, u_scale=u_scale, v_scale=v_scale, sub=sub)

    def add_box_mat(self, mat, size, tile, bevel=0.003, segs=1, u_scale=3.4, v_scale=3.4):
        _append_box_xform(self.bm, self.uv_layer, mat, size, tile, bevel=bevel, segs=segs, u_scale=u_scale, v_scale=v_scale)

    def add_tube(self, p0, p1, radius, tile, segs=24, r1=None, cap_ends=True, label_along_axis=False):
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
        u0, v0_uv, du, dv = _tile_uv_bounds(tile, pad=0.012)
        inv_mat = mat.inverted()
        for f in new_faces:
            for lp in f.loops:
                lp_co = inv_mat @ lp.vert.co
                ang = (math.atan2(lp_co.y, lp_co.x) + math.pi) / math.tau
                t_len = max(0.0, min(1.0, (lp_co.z / max(1e-4, length)) + 0.5))
                if label_along_axis:
                    # Map horizontal label text ("FIRE EXT.") cleanly centered facing upward toward driver!
                    fu = 1.0 - t_len
                    fv = (((ang + 0.25) % 1.0) + 1.0) % 1.0
                    lp[self.uv_layer].uv = (u0 + fu * du, v0_uv + fv * dv)
                else:
                    fu = abs(((ang * 2.0) % 2.0) - 1.0)
                    lp[self.uv_layer].uv = (u0 + fu * du, v0_uv + t_len * dv)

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
            r_loc = radii[idx] if radii is not None else radius
            ring = []
            for j in range(segs):
                a = j * math.tau / segs
                ring.append(self.bm.verts.new(pt + (n * math.cos(a) + b * math.sin(a)) * r_loc))
            rings.append(ring)

        u0, v0_uv, du, dv = _tile_uv_bounds(tile, pad=0.012)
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

    def add_sphere(self, center, radius, tile, segs=24, rings=10, scale=(1.0, 1.0, 1.0)):
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center)) @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
        faces_before = set(self.bm.faces)
        bmesh.ops.create_uvsphere(self.bm, u_segments=segs, v_segments=rings, radius=radius, matrix=mat)
        new_faces = [f for f in self.bm.faces if f not in faces_before]
        self.bm.normal_update()
        _uv_project(self.bm, self.uv_layer, tile, u_scale=3.4, v_scale=3.4, face_filter=new_faces)

    def add_loft(self, rings_pts, tile, closed_ring=True, cap_ends=True, u_scale=3.6, v_scale=3.6):
        if len(rings_pts) < 2:
            return
        us, vs = _tile_uv_scale(tile, u_scale, v_scale)
        n_rings = len(rings_pts)
        n_pts = len(rings_pts[0])
        # Compute arc-length parameterization along loft (U) and around profile (V)
        ring_ctrs = [sum((Vector(p) for p in r), Vector((0.0, 0.0, 0.0))) / float(n_pts) for r in rings_pts]
        u_arc = [0.0]
        for k in range(1, n_rings):
            u_arc.append(u_arc[-1] + (ring_ctrs[k] - ring_ctrs[k - 1]).length)
        total_u = max(1e-4, u_arc[-1])
        # Snap repeat count cleanly to integer grid so ping-pong folds never skip peaks (zero stripes!)
        max_ru = max(1, n_rings - 1)
        ru = max(1, min(max_ru, int(round(total_u * us))))
        # Pick closest divisor of (n_rings - 1) when possible so folds hit exact ring stations!
        divs = [d for d in range(1, max_ru + 1) if (n_rings - 1) % d == 0]
        if divs:
            ru = min(divs, key=lambda d: abs(d - total_u * us))

        mid_r = rings_pts[n_rings // 2]
        seg_count = n_pts if closed_ring else (n_pts - 1)
        v_arc = [0.0]
        for j in range(seg_count):
            jn = (j + 1) % n_pts
            v_arc.append(v_arc[-1] + (Vector(mid_r[jn]) - Vector(mid_r[j])).length)
        total_v = max(1e-4, v_arc[-1])

        v_rings = [[self.bm.verts.new(Vector(p)) for p in ring] for ring in rings_pts]
        u0, v0_uv, du, dv = _tile_uv_bounds(tile, pad=0.010)
        cap_faces = []
        for k in range(n_rings - 1):
            ra, rb = v_rings[k], v_rings[k + 1]
            ua = (k / float(n_rings - 1)) * ru
            ub = ((k + 1) / float(n_rings - 1)) * ru
            fua = abs(((ua % 2.0) + 2.0) % 2.0 - 1.0)
            fub = abs(((ub % 2.0) + 2.0) % 2.0 - 1.0)
            for j in range(seg_count):
                jn = (j + 1) % n_pts
                seg_len = max(1e-4, v_arc[j + 1] - v_arc[j])
                # Map each profile segment cleanly within [0,1] without mid-quad fold aliasing
                fva = 0.0 if (j % 2 == 0) else min(1.0, seg_len * vs)
                fvb = min(1.0, seg_len * vs) if (j % 2 == 0) else 0.0
                try:
                    f = self.bm.faces.new((ra[j], ra[jn], rb[jn], rb[j]))
                    f.loops[0][self.uv_layer].uv = (u0 + fua * du, v0_uv + fva * dv)
                    f.loops[1][self.uv_layer].uv = (u0 + fua * du, v0_uv + fvb * dv)
                    f.loops[2][self.uv_layer].uv = (u0 + fub * du, v0_uv + fvb * dv)
                    f.loops[3][self.uv_layer].uv = (u0 + fub * du, v0_uv + fva * dv)
                except ValueError:
                    pass
        if cap_ends and closed_ring and n_pts >= 3:
            for ring, rev in ((v_rings[0], True), (v_rings[-1], False)):
                try:
                    cap_faces.append(self.bm.faces.new(list(reversed(ring)) if rev else ring))
                except ValueError:
                    pass
        self.bm.normal_update()
        if cap_faces:
            _uv_project(self.bm, self.uv_layer, tile, u_scale=us, v_scale=vs, face_filter=cap_faces)

    def add_ring_bezel(self, center, outer_r, inner_r, depth, tile, rot_euler=(0.0, 0.0, 0.0), segs=24):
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

    def add_hollow_ddu_visor(self, center, inner_w, inner_h, depth, wall, tile_shell, tile_back=T_TRIM, tilt_deg=11.0, segs=24, brow_overhang=0.040):
        """Genuine OPEN-FRONT sculpted hollow U-shaped carbon visor hood around Bosch DDU10."""
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center)) @ Matrix.Rotation(math.radians(tilt_deg), 4, "X")
        hw = inner_w * 0.5
        hh = inner_h * 0.5
        z_back = +0.016
        z_front_bot = -depth * 0.55
        z_front_top = -depth * 0.55 - brow_overhang

        inner_pts, outer_pts = [], []
        cr = min(0.022, hw * 0.25, hh * 0.45)
        inner_pts.append((+hw, -hh))
        outer_pts.append((+hw + wall, -hh - wall * 0.4))
        inner_pts.append((+hw, +hh - cr))
        outer_pts.append((+hw + wall, +hh - cr))
        n_c = max(6, segs // 3)
        for i in range(1, n_c + 1):
            a = (i / float(n_c)) * (math.pi * 0.5)
            ca, sa = math.cos(a), math.sin(a)
            inner_pts.append(((hw - cr) + ca * cr, (hh - cr) + sa * cr))
            outer_pts.append(((hw - cr) + ca * (cr + wall), (hh - cr) + sa * (cr + wall)))
        for i in range(1, n_c):
            t = i / float(n_c)
            x = (hw - cr) * (1.0 - 2.0 * t)
            crown = 0.005 * math.sin(t * math.pi)
            inner_pts.append((x, hh + crown))
            outer_pts.append((x, hh + wall + crown * 1.3))
        for i in range(n_c + 1):
            a = math.pi * 0.5 + (i / float(n_c)) * (math.pi * 0.5)
            ca, sa = math.cos(a), math.sin(a)
            inner_pts.append((-(hw - cr) + ca * cr, (hh - cr) + sa * cr))
            outer_pts.append((-(hw - cr) + ca * (cr + wall), (hh - cr) + sa * (cr + wall)))
        inner_pts.append((-hw, -hh))
        outer_pts.append((-hw - wall, -hh - wall * 0.4))

        v_if, v_of, v_ib, v_ob = [], [], [], []
        for (ix, iy), (ox, oy) in zip(inner_pts, outer_pts):
            top_f = max(0.0, min(1.0, (iy + hh) / max(1e-4, inner_h + 0.01)))
            zf = z_front_bot + (z_front_top - z_front_bot) * (top_f ** 1.25)
            v_if.append(self.bm.verts.new(mat @ Vector((ix, iy, zf))))
            v_of.append(self.bm.verts.new(mat @ Vector((ox, oy, zf + 0.004))))
            v_ib.append(self.bm.verts.new(mat @ Vector((ix, iy, z_back))))
            v_ob.append(self.bm.verts.new(mat @ Vector((ox, oy, z_back + 0.022))))

        hood_faces = []
        n = len(inner_pts)
        for i in range(n - 1):
            hood_faces.append(self.bm.faces.new((v_of[i], v_if[i], v_if[i + 1], v_of[i + 1])))
            hood_faces.append(self.bm.faces.new((v_if[i], v_ib[i], v_ib[i + 1], v_if[i + 1])))
            hood_faces.append(self.bm.faces.new((v_ob[i], v_of[i], v_of[i + 1], v_ob[i + 1])))
            hood_faces.append(self.bm.faces.new((v_ib[i], v_ob[i], v_ob[i + 1], v_ib[i + 1])))
        hood_faces.append(self.bm.faces.new((v_if[-1], v_ib[-1], v_ib[0], v_if[0])))
        hood_faces.append(self.bm.faces.new((v_of[0], v_ob[0], v_ob[-1], v_of[-1])))
        hood_faces.append(self.bm.faces.new((v_of[-1], v_if[-1], v_if[0], v_of[0])))

        self.bm.normal_update()
        _uv_project(self.bm, self.uv_layer, tile_shell, u_scale=4.2, v_scale=4.2, face_filter=hood_faces)

        self.add_box_mat(
            mat @ Matrix.Translation(Vector((0.0, 0.0, 0.018))),
            (inner_w + wall * 1.3, inner_h + wall * 1.1, 0.018),
            tile_back, bevel=0.003, segs=1, u_scale=3.0, v_scale=3.0,
        )
        self.add_box_mat(
            mat @ Matrix.Translation(Vector((0.0, -0.004, 0.044))),
            (inner_w * 0.86, inner_h * 0.82, 0.036),
            T_TRIM, bevel=0.006, segs=1, u_scale=3.0, v_scale=3.0,
        )
        bw = 0.0055
        for cx_b, cy_b, sx_b, sy_b in (
            (0.0, hh - 0.002, inner_w + 0.004, bw),
            (0.0, -hh + 0.002, inner_w + 0.004, bw),
            (hw - 0.002, 0.0, bw, inner_h + 0.004),
            (-hw + 0.002, 0.0, bw, inner_h + 0.004),
        ):
            self.add_box_mat(
                mat @ Matrix.Translation(Vector((cx_b, cy_b, 0.004))),
                (sx_b, sy_b, 0.007), T_TRIM, bevel=0.0012, segs=1,
            )

    def add_sculpted_mirror_housing(self, center, rx, ry, depth, yaw_deg, tile_shell=T_CARBON, tile_bezel=T_TRIM, p_exp=3.4, segs=24):
        segs = max(24, int(segs))
        mat = Matrix.Translation(Vector(center)) @ Matrix.Rotation(math.radians(yaw_deg), 4, "Y")
        rim_t = 0.0070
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
            mx, my = _pt(a, (rx + rim_t) * 0.96, (ry + rim_t) * 0.95)
            tx, ty = _pt(a, (rx + rim_t) * 0.72, (ry + rim_t) * 0.70)
            in_f.append(self.bm.verts.new(mat @ Vector((ix, iy, z_front))))
            out_f.append(self.bm.verts.new(mat @ Vector((ox, oy, z_front + 0.0022))))
            in_c.append(self.bm.verts.new(mat @ Vector((ix * 0.97, iy * 0.97, z_cav))))
            mid_r.append(self.bm.verts.new(mat @ Vector((mx, my, z_front + depth * 0.54))))
            tail_r.append(self.bm.verts.new(mat @ Vector((tx, ty, z_rear))))

        v_bc = self.bm.verts.new(mat @ Vector((0.0, 0.0, z_cav + 0.002)))
        v_nc = self.bm.verts.new(mat @ Vector((0.0, 0.0, z_rear + 0.008)))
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
        _uv_project(self.bm, self.uv_layer, tile_bezel, u_scale=3.2, v_scale=3.2, face_filter=bezel_f)
        _uv_project(self.bm, self.uv_layer, tile_shell, u_scale=3.8, v_scale=3.8, face_filter=shell_f)

    def add_superellipse_bezel_collar(self, center, rx, ry, yaw_deg, pitch_deg=0.0, p_exp=2.4, rim_w=0.0058, depth=0.012, tile=T_TRIM, segs=24):
        segs = max(24, int(segs))
        yaw = math.radians(yaw_deg)
        pitch = math.radians(pitch_deg)
        nx = -math.sin(yaw) * math.cos(pitch)
        ny = math.sin(pitch)
        nz = -math.cos(yaw) * math.cos(pitch)
        N = Vector((nx, ny, nz)).normalized()
        up = Vector((0.0, 1.0, 0.0))
        R_vec = N.cross(up).normalized()
        u_ax = -R_vec
        v_ax = -u_ax.cross(N).normalized()
        c = Vector(center)

        r_in_f, r_out_f, r_out_b, r_in_b = [], [], [], []
        for k in range(segs):
            a = k * math.tau / segs
            ca, sa = math.cos(a), math.sin(a)
            ex = math.copysign(abs(ca) ** (2.0 / p_exp), ca)
            ey = math.copysign(abs(sa) ** (2.0 / p_exp), sa)
            p_in = c + u_ax * (ex * rx * 0.99) + v_ax * (ey * ry * 0.99)
            p_out = c + u_ax * (ex * (rx + rim_w)) + v_ax * (ey * (ry + rim_w))
            r_in_f.append(self.bm.verts.new(p_in + N * 0.002))
            r_out_f.append(self.bm.verts.new(p_out + N * 0.001))
            r_out_b.append(self.bm.verts.new(p_out - N * depth))
            r_in_b.append(self.bm.verts.new(p_in - N * depth))
        new_f = []
        for k in range(segs):
            k2 = (k + 1) % segs
            new_f.append(self.bm.faces.new((r_out_f[k], r_in_f[k], r_in_f[k2], r_out_f[k2])))
            new_f.append(self.bm.faces.new((r_in_f[k], r_in_b[k], r_in_b[k2], r_in_f[k2])))
            new_f.append(self.bm.faces.new((r_out_b[k], r_out_f[k], r_out_f[k2], r_out_b[k2])))
        self.bm.normal_update()
        _uv_project(self.bm, self.uv_layer, tile, u_scale=3.2, v_scale=3.2, face_filter=new_f)

    def add_pleated_boot(self, base_center, top_center, r_base, r_top, tile, folds=4, segs=24):
        segs = max(24, int(segs))
        p0, p1 = Vector(base_center), Vector(top_center)
        n_rings = folds * 2 + 1
        rings = []
        for k in range(n_rings):
            t = k / float(n_rings - 1)
            c = p0.lerp(p1, t)
            r = r_base + (r_top - r_base) * t
            if 0 < k < n_rings - 1:
                r += (0.0052 if (k % 2 == 1) else -0.0042) * (1.0 - 0.32 * t)
            rings.append([self.bm.verts.new(Vector((c.x + math.cos(j * math.tau / segs) * r, c.y, c.z + math.sin(j * math.tau / segs) * r))) for j in range(segs)])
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
        p_nut = mat @ Vector((0.0, 0.0, -0.0048))
        self.add_tube(p_base, p_nut, 0.0054, T_ALU, segs=24, r1=0.0046)
        dy_tip = 0.006 if flipped_up else -0.006
        p_tip = mat @ Vector((0.0, dy_tip, -0.0175))
        self.add_tube(p_nut, p_tip, 0.0020, T_ALU, segs=24, r1=0.0026)
        if guarded:
            g_c = mat @ Vector((0.0, 0.010, -0.013))
            self.add_box(g_c, (0.011, 0.018, 0.010), T_HARNESS, rot_euler=(rot_euler[0] + 0.55, rot_euler[1], rot_euler[2]), bevel=0.0016, segs=1)

    def add_rotary_knob(self, pos, rot_euler=(0.0, 0.0, 0.0), radius=0.0105, depth=0.0125, tile=T_TRIM, accent_tile=T_ALU):
        mat = Matrix.Translation(Vector(pos)) @ _rot_mat(rot_euler)
        p0 = mat @ Vector((0.0, 0.0, 0.001))
        p1 = mat @ Vector((0.0, 0.0, -depth))
        p_cap = mat @ Vector((0.0, 0.0, -depth - 0.0018))
        self.add_tube(p0, p1, radius, tile, segs=24, r1=radius * 0.90)
        self.add_tube(p1, p_cap, radius * 0.72, accent_tile, segs=24)
        self.add_box_mat(mat @ Matrix.Translation(Vector((0.0, radius * 0.28, -depth - 0.0012))), (0.0024, radius * 0.75, 0.0026), accent_tile, bevel=0.0, segs=1)

    def add_push_button(self, pos, rot_euler=(0.0, 0.0, 0.0), radius=0.0075, tile=T_HARNESS):
        mat = Matrix.Translation(Vector(pos)) @ _rot_mat(rot_euler)
        self.add_tube(mat @ Vector((0.0, 0.0, 0.001)), mat @ Vector((0.0, 0.0, -0.0055)), radius * 1.24, T_ALU, segs=24)
        self.add_tube(mat @ Vector((0.0, 0.0, -0.002)), mat @ Vector((0.0, 0.0, -0.0095)), radius * 0.88, tile, segs=24, r1=radius * 0.80)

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
        assert len(verts_out) <= 65535, f"{self.name}: {len(verts_out)} verts exceeds uint16!"
        return np.asarray(verts_out, dtype=np.float32), np.asarray(idx_out, dtype=np.uint16)


def _norm3(v):
    n = math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
    return (0.0, 0.0, -1.0) if n < 1e-9 else (v[0] / n, v[1] / n, v[2] / n)


def _cross3(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def build_superellipse_mirror(cx, cy, cz, rx, ry, yaw_deg, slot, p_exp=2.4, segs=24, pitch_deg=0.0):
    yaw = math.radians(yaw_deg)
    pitch = math.radians(pitch_deg)
    nx = -math.sin(yaw) * math.cos(pitch)
    ny = math.sin(pitch)
    nz = -math.cos(yaw) * math.cos(pitch)
    N = _norm3((nx, ny, nz))
    R_vec = _norm3(_cross3(N, (0.0, 1.0, 0.0)))
    u_axis = (-R_vec[0], -R_vec[1], -R_vec[2])
    v_axis = _norm3(_cross3(u_axis, N))
    v_axis = (-v_axis[0], -v_axis[1], -v_axis[2])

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


def _extract_part(E, I, t):
    e0 = int(t.get("ecke0", 0))
    i0, ni = int(t["index0"]), int(t["indizes"])
    loc_I = I[i0:i0 + ni].copy()
    uniq, inv = np.unique(loc_I, return_inverse=True)
    sub_E = E[e0 + uniq.astype(np.int64)].copy()
    sub_I = inv.astype(np.uint16)
    return sub_E, sub_I


def _translate_E(E, delta):
    out = E.copy()
    out[:, 0] += float(delta[0])
    out[:, 1] += float(delta[1])
    out[:, 2] += float(delta[2])
    return out


# ==============================================================================
# Shared AAA GT3 / DTM Cockpit Sub-Assemblies (target 16k-20k genuine cabin tris!)
# ==============================================================================
def _add_curved_gt3_dashboard(pb_dash, pb_trim, pb_gauge, pb_shift, cfg):
    """Multi-layered curved GT3 carbon/Alcantara dashboard sealing 100% under windshield base."""
    cw = cfg["cw"]
    dx = cfg["dx"]
    y_ws = cfg["y_ws_base"]
    z_ws_c = cfg["z_ws_base"]
    z_ws_o = cfg["z_ws_outer"]
    y_dash_top = cfg["y_dash_top"]
    z_dash_front = cfg["z_dash_front"]
    y_floor = cfg["y_floor"]
    ddu_c = cfg["ddu_center"]
    ddu_w, ddu_h = cfg["ddu_size"]
    ddu_tilt = cfg.get("ddu_tilt", 11.0)
    dash_tile = cfg.get("dash_tile", T_CARBON)
    top_tile = cfg.get("top_tile", T_ALCANTARA)

    # 1. FULL-WIDTH SMOOTH CURVED SEALED UPPER DASHBOARD + DEEP FORWARD COWL DECK
    # (Bug B fixed: smooth nx=24 curve with ZERO jagged V-notch; DDU seats cleanly proud of z_dash_front!)
    nx = 24
    half_x = cw + 0.036
    deck_rings = []
    for i in range(nx + 1):
        u = -1.0 + 2.0 * (i / float(nx))
        x = u * half_x
        u2 = u * u
        z_ws_x = z_ws_c - (z_ws_c - z_ws_o) * (u2 ** 0.92)
        z_fwd = z_ws_x + 0.055
        z_fr = z_dash_front + 0.020 * u2
        y_brow = y_dash_top - 0.008 * u2
        y_cowl = min(y_ws - 0.006, y_dash_top + 0.018)
        y_cowl = max(y_brow, y_cowl)

        z_mid = z_fr + (z_fwd - z_fr) * 0.52
        y_mid = y_brow + (y_cowl - y_brow) * 0.65
        ring = [
            (x, y_brow - 0.008, z_fr),
            (x, y_brow, z_fr + 0.014),
            (x, y_mid, z_mid),
            (x, y_cowl, z_ws_x - 0.010),
            (x, y_cowl - 0.006, z_fwd),
            (x, y_cowl - 0.078, z_fwd),
            (x, y_brow - 0.068, z_mid),
            (x, y_brow - 0.042, z_fr + 0.006),
        ]
        deck_rings.append(ring)
    pb_dash.add_loft(deck_rings, top_tile, closed_ring=True, cap_ends=True, u_scale=4.0, v_scale=4.0)

    # 2. SCULPTED 2x2 CARBON MAIN DASHBOARD FASCIA (fine weave scale 7.0, zero vertical stripes!)
    fascia_top = y_dash_top - 0.036
    if not cfg.get("skip_dash_ddu", False):
        fascia_top = min(fascia_top, ddu_c[1] - ddu_h * 0.5 - 0.012)
    fascia_bot = fascia_top - 0.148
    fascia_mid = 0.5 * (fascia_top + fascia_bot)
    fascia_rings = []
    for i in range(nx + 1):
        u = -1.0 + 2.0 * (i / float(nx))
        x = u * (cw + 0.030)
        u2 = u * u
        z_ws_x = z_ws_c - (z_ws_c - z_ws_o) * (u2 ** 0.92)
        z_fr = z_dash_front + 0.010 + 0.025 * u2
        z_bk = max(z_fr + 0.14, z_ws_x + 0.035)
        ring = [
            (x, fascia_top, z_fr + 0.008),
            (x, fascia_top - 0.012, z_fr),
            (x, fascia_mid, z_fr + 0.009),
            (x, fascia_bot + 0.018, z_fr + 0.018),
            (x, fascia_bot, z_fr + 0.048),
            (x, fascia_bot + 0.006, z_bk),
            (x, fascia_top + 0.010, z_bk),
        ]
        fascia_rings.append(ring)
    pb_dash.add_loft(fascia_rings, dash_tile, closed_ring=True, cap_ends=True, u_scale=7.0, v_scale=7.0)

    # Horizontal brushed-aluminum fascia accent spear trim
    trim_pts = []
    for i in range(13):
        u = -1.0 + 2.0 * (i / 12.0)
        x = u * (cw - 0.012)
        z_fr = z_dash_front + 0.004 + 0.025 * (u * u)
        trim_pts.append((x, fascia_top - 0.018, z_fr))
    pb_trim.add_curved_tube(trim_pts, 0.0052, T_ALU, segs=24, cap_ends=True)

    # 3. SEALED FULL-WIDTH OPAQUE FORWARD FIREWALL BULKHEAD
    fw_rings = []
    for i in range(12 + 1):
        u = -1.0 + 2.0 * (i / 12.0)
        x = u * (cw + 0.042)
        u2 = u * u
        z_ws_x = z_ws_c - (z_ws_c - z_ws_o) * (u2 ** 0.92)
        z_fw_x = z_ws_x + 0.042
        ring = [
            (x, y_ws - 0.012, z_fw_x - 0.032),
            (x, y_ws - 0.012, z_fw_x + 0.016),
            (x, y_floor - 0.035, z_fw_x + 0.016),
            (x, y_floor - 0.035, z_fw_x - 0.032),
        ]
        fw_rings.append(ring)
    pb_dash.add_loft(fw_rings, T_TRIM, closed_ring=True, cap_ends=True, u_scale=2.8, v_scale=2.8)

    # Lower under-dash sculpted knee bolster & valance (cleanly BEHIND center switchboard so TRIP is never clipped!)
    kn_h = max(0.16, (fascia_bot - y_floor) * 0.62)
    kn_y = fascia_bot - kn_h * 0.46
    pb_dash.add_box(
        (0.0, kn_y, z_dash_front + 0.132),
        (cw * 2.02, kn_h, 0.095), T_TRIM,
        rot_euler=(math.radians(-10.0), 0.0, 0.0), bevel=0.012, segs=2,
    )

    # 4. RECESSED DEFROSTER LOUVER VENTS ALONG TOP WINDSHIELD COWL
    for vx_frac in (-0.52, -0.18, 0.18, 0.52):
        vx = vx_frac * cw
        u = vx / half_x
        z_ws_x = z_ws_c - (z_ws_c - z_ws_o) * ((u * u) ** 0.92)
        vz = z_ws_x - 0.058
        vy = min(y_ws - 0.010, y_dash_top + 0.014)
        pb_trim.add_box((vx, vy, vz), (0.145, 0.010, 0.034), T_TRIM, bevel=0.0025, segs=1)
        for s_off in (-0.010, 0.0, 0.010):
            pb_trim.add_box((vx, vy + 0.004, vz + s_off), (0.132, 0.003, 0.004), T_ALU, bevel=0.0, segs=1)

    # 5. SCULPTED CIRCULAR GT3 AIR VENTS (24-seg chamfered bezels + louvered slats!)
    # (Bug A fixed: removed colliding 3rd vent over passenger badge; seated bezels cleanly proud of curved fascia!)
    vent_y = fascia_top - 0.062
    x_con = cfg.get("x_con", -0.045)
    vent_list = ((cw - 0.105, -0.14), (-cw + 0.105, 0.14))
    if cfg.get("lmh_narrow", False):
        vent_list = ((cw - 0.085, -0.10), (-cw + 0.085, 0.10))
    for vx, v_rot_y in vent_list:
        if abs(vx - dx) < 0.19:
            continue
        if cfg.get("lmh_narrow", False) and abs(vx - x_con) < 0.14:
            continue
        u = vx / (cw + 0.030)
        vz = z_dash_front + 0.004 + 0.025 * (u * u)
        pb_trim.add_ring_bezel((vx, vent_y, vz), 0.030, 0.023, 0.016, T_ALU, rot_euler=(0.0, v_rot_y, 0.0), segs=24)
        pb_trim.add_tube((vx, vent_y, vz + 0.004), (vx, vent_y, vz + 0.020), 0.0225, T_TRIM, segs=24)
        for lv in (-0.010, 0.0, 0.010):
            pb_trim.add_box((vx, vent_y + lv, vz + 0.002), (0.042, 0.0024, 0.008), T_TRIM, rot_euler=(0.0, v_rot_y, 0.0), bevel=0.0, segs=1)

    # Passenger-side motorsport telemetry badge panel (skipped on narrow LMH where endurance console sits!)
    if not cfg.get("lmh_narrow", False):
        px_pod = -dx * 0.90
        u_p = px_pod / (cw + 0.030)
        pz_pod = z_dash_front + 0.012 + 0.025 * (u_p * u_p)
        pb_dash.add_box((px_pod, fascia_top - 0.062, pz_pod + 0.006), (0.24, 0.072, 0.022), T_CARBON, bevel=0.006, segs=2, u_scale=7.0, v_scale=7.0)
        pb_trim.add_box((px_pod, fascia_top - 0.062, pz_pod - 0.006), (0.21, 0.044, 0.006), T_TRIM, bevel=0.002, segs=1)

    # 6. HOLLOW U-SHAPED SCULPTED CARBON VISOR + 100% UNOBSTRUCTED BOSCH DDU10 LIVEDASH!
    if not cfg.get("skip_dash_ddu", False):
        dcx, dcy, dcz = ddu_c
        # Guarantee DDU sits cleanly proud of curved dash lip so ZERO brow triangles ever clip INT_LiveDash!
        u_d = dcx / half_x
        z_lip_ddu = z_dash_front + 0.020 * (u_d * u_d)
        if dcz > z_lip_ddu - 0.004:
            dcz = z_lip_ddu - 0.004
        pb_dash.add_hollow_ddu_visor(
            (dcx, dcy, dcz), ddu_w + 0.018, ddu_h + 0.016,
            depth=0.066, wall=0.013, tile_shell=T_CARBON, tile_back=T_TRIM,
            tilt_deg=ddu_tilt, segs=24, brow_overhang=0.038,
        )
        pb_trim.add_box((dcx, dcy - ddu_h * 0.5 - 0.024, dcz + 0.028), (0.072, 0.036, 0.048), T_TRIM, bevel=0.004, segs=1)

        d_mat = Matrix.Translation(Vector((dcx, dcy, dcz))) @ Matrix.Rotation(math.radians(ddu_tilt), 4, "X")
        p_screen = d_mat @ Vector((0.0, 0.0, -0.001))
        pb_gauge.add_panel_quad(p_screen, ddu_w, ddu_h, T_GT3_DASH, sub=UV_GT3_FULL, rot_euler=(math.radians(ddu_tilt), 0.0, 0.0))

        p_sh_box = d_mat @ Vector((0.0, ddu_h * 0.5 + 0.004, -0.012))
        p_sh_led = d_mat @ Vector((0.0, ddu_h * 0.5 + 0.004, -0.019))
        pb_trim.add_box(p_sh_box, (ddu_w * 0.78, 0.010, 0.012), T_TRIM, rot_euler=(math.radians(ddu_tilt), 0.0, 0.0), bevel=0.002, segs=1)
        pb_shift.add_panel_quad(p_sh_led, ddu_w * 0.72, 0.0075, T_GT3_DASH, sub=UV_SHIFT_ROW, rot_euler=(math.radians(ddu_tilt), 0.0, 0.0))


def _add_gt3_center_console(pb_con, pb_ctrl, pb_gauge, cfg):
    """Authentic angled GT3 driver-cant carbon center switchboard + seamless carbon waterfall + tunnel."""
    y_floor = cfg["y_floor"]
    z_fw = cfg["z_ws_base"] - 0.04
    z_seat = cfg["z_seat"]
    z_dash_front = cfg["z_dash_front"]
    y_dash_top = cfg["y_dash_top"]
    x_con = cfg.get("x_con", -0.045)
    style = cfg.get("console_style", "gt3")

    # 1. Sculpted full-length carbon transmission tunnel with fine carbon weave
    tun_len = max(0.85, (z_fw - z_seat) + 0.25)
    tun_zc = 0.5 * (z_seat - 0.12 + z_fw)
    tun_h = 0.215
    tun_w = 0.255 if style == "amg" else 0.228
    pb_con.add_box((0.0, y_floor + tun_h * 0.5, tun_zc), (tun_w, tun_h, tun_len), T_CARBON, bevel=0.024, segs=2, u_scale=4.2, v_scale=4.2)
    pb_con.add_box((tun_w * 0.5 + 0.006, y_floor + tun_h * 0.68, z_dash_front - 0.10), (0.022, 0.115, 0.28), T_ALCANTARA, bevel=0.008, segs=2)

    # 2. Angled driver-cant motorsport switchboard + SEAMLESS CARBON WATERFALL bridging dash -> tunnel!
    con_w = 0.195 if style in ("amg", "bmw") else 0.178
    con_h = 0.185 if style in ("amg", "bmw") else 0.168
    con_rot = (math.radians(24.0), math.radians(-11.0), 0.0)
    con_y = min(y_dash_top - 0.108, y_floor + tun_h + con_h * 0.52)
    con_z = z_dash_front - 0.024
    c_mat = Matrix.Translation(Vector((x_con, con_y, con_z))) @ _rot_mat(con_rot)

    # Seamless structural carbon waterfall stack strictly BEHIND the switchboard (local z = +0.095..+0.205,
    # NEVER poking through the backlit faceplate at local z = -0.001!)
    pb_con.add_box_mat(
        c_mat @ Matrix.Translation(Vector((0.0, -0.018, 0.132))),
        (con_w + 0.036, con_h + 0.088, 0.115),
        T_CARBON, bevel=0.014, segs=2, u_scale=4.2, v_scale=4.2,
    )
    # Lower pedestal collar anchoring the switchboard cleanly down onto the transmission tunnel
    pb_con.add_box(
        (x_con * 0.55, y_floor + tun_h + 0.028, con_z + 0.075),
        (con_w + 0.015, 0.075, 0.145),
        T_CARBON, bevel=0.010, segs=2, u_scale=4.2, v_scale=4.2,
    )

    # Carbon switchboard enclosure strictly BEHIND local z = +0.003
    pb_con.add_box_mat(c_mat @ Matrix.Translation(Vector((0.0, 0.0, 0.052))), (con_w + 0.030, con_h + 0.026, 0.096), T_CARBON, bevel=0.012, segs=2, u_scale=4.4, v_scale=4.4)
    pb_con.add_box_mat(c_mat @ Matrix.Translation(Vector((0.0, 0.0, 0.005))), (con_w + 0.014, con_h + 0.012, 0.006), T_TRIM, bevel=0.002, segs=1)

    # Emissive backlit switch legend faceplate strictly PROUD at local z = -0.001
    pb_gauge.add_panel_quad(c_mat @ Vector((0.0, 0.0, -0.001)), con_w, con_h, T_SWITCHES, sub=UV_SWITCH_FULL, rot_euler=con_rot)

    # Physical 3D toggle switches (4 across middle row aligned to faceplate sockets!)
    for i in range(4):
        sx = con_w * (0.30 - i * 0.20)
        sy = -con_h * 0.03
        pb_ctrl.add_toggle_switch(c_mat @ Vector((sx, sy, -0.0018)), rot_euler=con_rot, flipped_up=(i in (0, 2, 3)), guarded=(i == 0))

    # Physical 3D knurled rotary knobs (BIAS / MAP)
    for rx in (con_w * 0.34, -con_w * 0.34):
        pb_ctrl.add_rotary_knob(c_mat @ Vector((rx, -con_h * 0.30, -0.0018)), rot_euler=con_rot, radius=0.0095, depth=0.0115, tile=T_TRIM)

    # Metallic safety guard frame around START button
    for dy_s in (-0.014, 0.014):
        pb_ctrl.add_box_mat(c_mat @ Matrix.Translation(Vector((0.0, -con_h * 0.33 + dy_s, -0.004))), (0.046, 0.003, 0.006), T_ALU, bevel=0.0, segs=1)
    for dx_s in (-0.023, 0.023):
        pb_ctrl.add_box_mat(c_mat @ Matrix.Translation(Vector((dx_s, -con_h * 0.33, -0.004))), (0.003, 0.028, 0.006), T_ALU, bevel=0.0, segs=1)

    # Secondary lower GT3 switchgear pod on flat tunnel top
    y_tt = y_floor + tun_h + 0.004
    z_pod = z_seat + 0.22
    pb_con.add_box((0.0, y_tt + 0.018, z_pod), (0.145, 0.038, 0.215), T_CARBON, bevel=0.008, segs=2, u_scale=4.2, v_scale=4.2)
    pb_ctrl.add_rotary_knob((0.040, y_tt + 0.038, z_pod + 0.055), rot_euler=(math.radians(90.0), 0.0, 0.0), radius=0.016, depth=0.016, tile=T_HARNESS)
    for bx, bz, bt in [
        (-0.038, 0.055, T_HARNESS), (-0.038, 0.005, T_ALU),
        (-0.038, -0.045, T_WHEEL_SUEDE), (0.038, -0.025, T_ALU),
    ]:
        pb_ctrl.add_push_button((bx, y_tt + 0.038, z_pod + bz), rot_euler=(math.radians(90.0), 0.0, 0.0), radius=0.008, tile=bt)

    # Low sculpted motorsport pit/sequential lever strictly BELOW console sightline
    sh_x = 0.068
    sh_z = z_seat + 0.065
    sh_top_y = min(con_y - con_h * 0.5 - 0.03, y_tt + 0.160)
    if sh_top_y > y_tt + 0.08:
        pb_ctrl.add_box((sh_x, y_tt + 0.012, sh_z), (0.058, 0.022, 0.066), T_ALU, bevel=0.004, segs=1)
        pb_ctrl.add_pleated_boot((sh_x, y_tt + 0.022, sh_z), (sh_x, y_tt + 0.070, sh_z), 0.026, 0.012, T_TRIM, folds=4, segs=24)
        pb_ctrl.add_tube((sh_x, y_tt + 0.065, sh_z), (sh_x, sh_top_y - 0.030, sh_z - 0.008), 0.0075, T_ALU, segs=24)
        pb_ctrl.add_tube((sh_x, sh_top_y - 0.034, sh_z - 0.008), (sh_x, sh_top_y, sh_z - 0.010), 0.0145, T_TRIM, segs=24, r1=0.013)


def _add_gt3_cabin_shell_doors_and_cage(pb_cab, pb_cage, pb_har, pb_trim, cfg):
    """Sealed floor pan, sculpted GT3 carbon door cards, interior A/B-pillars, headliner, tucked FIA cage."""
    cw = cfg["cw"]
    roof_hw = cfg["roof_hw"]
    y_floor = cfg["y_floor"]
    y_door_top = cfg["y_door_top"]
    y_hdr = cfg["y_hdr"]
    z_hdr = cfg["z_hdr"]
    y_ws = cfg["y_ws_base"]
    z_ws_c = cfg["z_ws_base"]
    z_ws_o = cfg["z_ws_outer"]
    z_rear = cfg["z_rear"]
    z_seat = cfg["z_seat"]

    # 1. Sealed floor pan + rear carbon safety-cell bulkhead
    z_fl_max = z_ws_c + 0.055
    fl_len = z_fl_max - z_rear + 0.14
    fl_zc = 0.5 * (z_rear - 0.06 + z_fl_max)
    pb_cab.add_box((0.0, y_floor - 0.012, fl_zc), (cw * 2.12, 0.040, fl_len), T_FLOOR, bevel=0.006, segs=1, u_scale=3.2, v_scale=3.2)
    bulk_h = max(0.75, y_hdr - y_floor + 0.05)
    pb_cab.add_box((0.0, y_floor + bulk_h * 0.5, z_rear - 0.03), (cw * 2.02, bulk_h, 0.048), T_CARBON, bevel=0.010, segs=1, u_scale=4.0, v_scale=4.0)

    # 2. Sculpted Multi-Layer Carbon GT3 Door Cards (fine carbon weave scale 4.4!)
    door_h = max(0.42, y_door_top - y_floor)
    door_z_max = z_ws_o + 0.14
    door_len = door_z_max - z_rear + 0.06
    door_zc = 0.5 * (z_rear - 0.02 + door_z_max)

    for sg in (-1.0, 1.0):
        pb_cab.add_box((sg * (cw + 0.012), y_floor + door_h * 0.5, door_zc), (0.056, door_h + 0.035, door_len), T_CARBON, bevel=0.014, segs=2, u_scale=4.4, v_scale=4.4)
        pb_cab.add_box((sg * (cw + 0.004), y_door_top, door_zc), (0.074, 0.036, door_len + 0.02), T_TRIM, bevel=0.011, segs=2, u_scale=3.0, v_scale=3.0)
        pb_cab.add_box((sg * (cw - 0.038), y_floor + 0.055, door_zc), (0.095, 0.115, door_len), T_CARBON, bevel=0.014, segs=2, u_scale=4.2, v_scale=4.2)
        pb_cab.add_box((sg * (cw - 0.012), y_floor + door_h * 0.50, z_ws_o + 0.02), (0.145, door_h + 0.06, 0.28), T_TRIM, bevel=0.010, segs=1)
        pb_trim.add_box((sg * (cw - 0.018), y_floor + door_h * 0.48, z_seat + 0.18), (0.018, door_h * 0.54, 0.58), T_TRIM, bevel=0.005, segs=1)
        pb_cab.add_box((sg * (cw - 0.032), y_floor + door_h * 0.62, z_seat + 0.22), (0.044, 0.048, 0.36), T_ALCANTARA, bevel=0.014, segs=2)
        pb_trim.add_box((sg * (cw - 0.024), y_floor + door_h * 0.72, z_seat + 0.32), (0.016, 0.044, 0.095), T_ALU, bevel=0.003, segs=1)
        pb_har.add_box((sg * (cw - 0.030), y_floor + door_h * 0.45, z_seat + 0.32), (0.012, 0.130, 0.032), T_HARNESS, bevel=0.002, segs=1)
        pb_cab.add_box((sg * (cw - 0.005), y_door_top + 0.045, z_ws_o - 0.04), (0.048, 0.095, 0.145), T_TRIM, bevel=0.008, segs=1)

    # 3. Sculpted Arched Roof Headliner, Interior A-Pillars, Roof Cant Rails, B-Pillars & Slim Sunstrip
    # Arched loft follows real curved GT3/DTM roof cross-section (higher at centerline, curving cleanly down
    # at outer cant rails so exterior painted roof flanges NEVER bleed into top cabin corners!)
    w_top = roof_hw
    roof_arch = float(cfg.get("roof_arch_y", 0.045))
    roof_rise = float(cfg.get("roof_rise_rear", 0.035))
    z_roof_front = z_hdr + 0.020
    z_roof_back = z_rear - 0.04
    y_cant = y_hdr - roof_arch

    hl_rings = []
    n_hl = 16
    for i in range(n_hl + 1):
        u = -1.0 + 2.0 * (i / float(n_hl))
        x = u * (w_top + 0.035)
        drop = roof_arch * (abs(u) ** 2.15)
        y_f = y_hdr - drop
        y_m = y_hdr + roof_rise * 0.78 - drop
        y_b = y_hdr + roof_rise - drop
        z_m = 0.5 * (z_roof_front + z_roof_back)
        ring = [
            (x, y_f, z_roof_front),
            (x, y_m, z_m),
            (x, y_b, z_roof_back),
            (x, y_b + 0.032, z_roof_back),
            (x, y_m + 0.032, z_m),
            (x, y_f + 0.032, z_roof_front),
        ]
        hl_rings.append(ring)
    pb_cab.add_loft(hl_rings, T_ALCANTARA, closed_ring=True, cap_ends=True, u_scale=4.0, v_scale=4.0)

    # Sculpted curved windshield header trim following roof arch
    hdr_pts = []
    for i in range(13):
        u = -1.0 + 2.0 * (i / 12.0)
        x = u * (w_top + 0.010)
        drop = roof_arch * (abs(u) ** 2.15)
        hdr_pts.append((x, y_hdr - drop + 0.002, z_hdr + 0.012))
    pb_cab.add_curved_tube(hdr_pts, 0.020, T_TRIM, segs=24, cap_ends=True)

    if cfg.get("add_sunstrip", True) and cfg.get("sunstrip_t", 0.09) > 0.02:
        t_sun = cfg.get("sunstrip_t", 0.09)
        z_sb = z_hdr + (z_ws_c - z_hdr) * t_sun
        y_sb = y_hdr + (y_ws - y_hdr) * t_sun
        w_sun = w_top + (cw - w_top) * t_sun
        sun_rings = []
        for i in range(12 + 1):
            u = -1.0 + 2.0 * (i / 12.0)
            drop = roof_arch * (abs(u) ** 2.15)
            x0 = u * (w_top + 0.015)
            x1 = u * (w_sun + 0.020)
            ring = [
                (x0, y_hdr - drop + 0.008, z_hdr),
                (x1, y_sb - drop * 0.72 + 0.008, z_sb),
                (x1, y_sb - drop * 0.72 - 0.008, z_sb),
                (x0, y_hdr - drop - 0.008, z_hdr),
            ]
            sun_rings.append(ring)
        pb_cab.add_loft(sun_rings, T_TRIM, closed_ring=True, cap_ends=True, u_scale=3.2, v_scale=3.2)

    ap_mid = cfg.get("a_pillar_mid")
    for sg in (-1.0, 1.0):
        p_a0 = (sg * (cw - 0.006), y_door_top - 0.012, z_ws_o + 0.012)
        if ap_mid is not None:
            p_a1 = (sg * float(ap_mid[0]), float(ap_mid[1]), float(ap_mid[2]))
        else:
            p_a1 = (sg * (cw + (w_top - cw) * 0.50), y_door_top + (y_cant - y_door_top) * 0.50, z_ws_o + (z_hdr - z_ws_o) * 0.50)
        p_a2 = (sg * (w_top - 0.006), y_cant - 0.004, z_hdr)
        p_b2 = (sg * (w_top - 0.006), y_cant + roof_rise * 0.85 - 0.004, z_rear + 0.08)
        p_b0 = (sg * (cw - 0.008), y_door_top, z_rear + 0.04)
        pb_cab.add_curved_tube([p_a0, p_a1, p_a2, p_b2], 0.026, T_TRIM, segs=24)
        pb_cab.add_tube(p_b0, p_b2, 0.030, T_TRIM, segs=24)

    # 4. TUCKED FIA MULTI-POINT WELDED ROLL CAGE
    # Hugs the REAL exterior A-pillar & arched cant-rail slope cleanly with zero double-pillar sky slits!
    rc_r = 0.0170
    cage_top_y = y_cant - 0.006
    cage_top_z = z_hdr - 0.014
    cage_w_top = w_top - 0.014
    cage_w_bot = cw - 0.022
    z_a_base = z_ws_o - 0.010

    for sg in (-1.0, 1.0):
        p_rb = (sg * cage_w_bot, y_floor + 0.035, z_rear + 0.10)
        p_rt = (sg * cage_w_top, cage_top_y + roof_rise * 0.82, z_rear + 0.12)
        p_ft = (sg * cage_w_top, cage_top_y, cage_top_z)
        if ap_mid is not None:
            p_fm = (sg * (float(ap_mid[0]) - 0.012), float(ap_mid[1]) - 0.004, float(ap_mid[2]) - 0.010)
        else:
            p_fm = (sg * (cage_w_top + (cage_w_bot - cage_w_top) * 0.52), y_door_top + (cage_top_y - y_door_top) * 0.48, z_a_base + (cage_top_z - z_a_base) * 0.48)
        p_fb = (sg * cage_w_bot, y_door_top - 0.035, z_a_base)
        p_f_floor = (sg * cage_w_bot, y_floor + 0.035, z_a_base)
        pb_cage.add_curved_tube([p_rb, p_rt, p_ft, p_fm, p_fb, p_f_floor], rc_r, T_CAGE, segs=24)
        # FIA safety foam padding along upper cant rail & A-pillar
        pb_cab.add_curved_tube([p_rt, p_ft, p_fm], rc_r + 0.0045, T_TRIM, segs=24, cap_ends=True)
        # Twin GT3 side-impact door bars strictly BELOW window sill (z_rear -> z_a_base)
        z_bar_fwd = min(z_a_base, cfg["z_dash_front"] + 0.14)
        pb_cage.add_tube((sg * cage_w_bot, y_floor + 0.11, z_rear + 0.12), (sg * cage_w_bot, y_door_top - 0.15, z_bar_fwd), 0.0155, T_CAGE, segs=24)
        pb_cage.add_tube((sg * cage_w_bot, y_door_top - 0.20, z_rear + 0.12), (sg * cage_w_bot, y_floor + 0.12, z_bar_fwd), 0.0145, T_CAGE, segs=24)

    # Curved upper cage header bars following arched roof headliner!
    rear_bar = [(-cage_w_top + 2.0 * cage_w_top * (k / 8.0), y_hdr + roof_rise * 0.85 - roof_arch * (abs(-1.0 + 2.0 * k / 8.0) ** 2.15) - 0.008, z_rear + 0.12) for k in range(9)]
    front_bar = [(-cage_w_top + 2.0 * cage_w_top * (k / 8.0), y_hdr - roof_arch * (abs(-1.0 + 2.0 * k / 8.0) ** 2.15) - 0.004, cage_top_z) for k in range(9)]
    pb_cage.add_curved_tube(rear_bar, rc_r, T_CAGE, segs=24, cap_ends=True)
    pb_cab.add_curved_tube(front_bar, 0.018, T_TRIM, segs=24, cap_ends=True)
    pb_cage.add_tube((-cage_w_bot, y_floor + 0.44, z_rear + 0.11), (cage_w_bot, y_floor + 0.44, z_rear + 0.11), 0.0165, T_CAGE, segs=24)
    pb_cage.add_tube((-cage_w_top * 0.90, cage_top_y + roof_rise * 0.80 - 0.02, z_rear + 0.12), (cage_w_bot - 0.02, y_floor + 0.09, z_rear + 0.10), 0.0155, T_CAGE, segs=24)
    pb_cage.add_tube((cage_w_top * 0.90, cage_top_y + roof_rise * 0.80 - 0.02, z_rear + 0.12), (-cage_w_bot + 0.02, y_floor + 0.09, z_rear + 0.10), 0.0155, T_CAGE, segs=24)


def _add_gt3_footwell_pedals_and_equipment(pb_ctrl, pb_har, pb_con, cfg):
    """Drilled billet aluminum Tilton 3-pedal race box, steering column, fire extinguisher, ECU."""
    dx = cfg["dx"]
    cw = cfg["cw"]
    y_floor = cfg["y_floor"]
    z_fw = cfg["z_ws_base"] - 0.02
    z_dash_front = cfg["z_dash_front"]
    z_seat = cfg["z_seat"]
    sw_pivot = cfg["sw_pivot"]
    tilt_deg = cfg["sw_tilt"]

    if not cfg.get("keep_native_column", False):
        col_dir = Vector((0.0, -math.sin(math.radians(tilt_deg)), math.cos(math.radians(tilt_deg))))
        p_c0 = Vector(sw_pivot) + col_dir * 0.075
        p_c1 = Vector(sw_pivot) + col_dir * 0.280
        pb_ctrl.add_tube(p_c0, p_c1, 0.036, T_TRIM, segs=24, r1=0.048)
        pb_ctrl.add_tube(Vector(sw_pivot) + col_dir * 0.055, p_c0, 0.028, T_ALU, segs=24, r1=0.032)
        p_sb = Vector(sw_pivot) + col_dir * 0.125
        for sg in (-1.0, 1.0):
            pb_ctrl.add_tube(p_sb + Vector((sg * 0.034, 0.008, 0.0)), p_sb + Vector((sg * 0.100, 0.022, -0.004)), 0.0055, T_TRIM, segs=24, r1=0.0072)

    ped_z = min(z_fw - 0.055, z_dash_front + 0.24)
    pb_ctrl.add_box((dx, y_floor + 0.012, ped_z - 0.12), (0.34, 0.010, 0.26), T_ALU, bevel=0.003, segs=1)
    for rx in (-0.12, -0.04, 0.04, 0.12):
        pb_ctrl.add_box((dx + rx, y_floor + 0.019, ped_z - 0.12), (0.012, 0.005, 0.22), T_TRIM, bevel=0.0, segs=1)

    pb_ctrl.add_box((dx, y_floor + 0.026, ped_z + 0.035), (0.28, 0.034, 0.115), T_TRIM, bevel=0.005, segs=1)
    for mx_off in (-0.045, 0.045):
        pb_ctrl.add_tube((dx + mx_off, y_floor + 0.052, ped_z + 0.02), (dx + mx_off, y_floor + 0.052, ped_z + 0.11), 0.015, T_ALU, segs=24)
    for px_off, pw, ph, p_tile in ((0.092, 0.046, 0.095, T_ALU), (0.0, 0.054, 0.102, T_ALU), (-0.090, 0.044, 0.130, T_ALU)):
        px = dx + px_off
        py_base = y_floor + 0.035
        py_pad = y_floor + 0.120 + (0.010 if px_off < 0 else 0.0)
        pb_ctrl.add_tube((px, py_base, ped_z + 0.020), (px, py_pad + 0.015, ped_z - 0.006), 0.0075, T_TRIM, segs=24)
        pb_ctrl.add_box((px, py_pad, ped_z - 0.012), (pw, ph, 0.012), p_tile, rot_euler=(math.radians(22.0), 0.0, 0.0), bevel=0.003, segs=1)
        for gy in (-0.024, 0.024):
            pb_ctrl.add_tube((px, py_pad + gy, ped_z - 0.0185), (px, py_pad + gy, ped_z - 0.0145), 0.0062, T_TRIM, segs=24)
    pb_ctrl.add_box((min(cw - 0.09, dx + 0.185), y_floor + 0.105, ped_z - 0.015), (0.068, 0.165, 0.014), T_ALU, rot_euler=(math.radians(32.0), 0.0, 0.0), bevel=0.003, segs=1)

    # FIA Red Fire Extinguisher with upright readable label + twin billet straps + carbon ECU box!
    px_ex = -dx * 0.88
    ex_z = z_dash_front - 0.04
    ex_y = y_floor + 0.078
    pb_har.add_tube((px_ex - 0.16, ex_y, ex_z), (px_ex + 0.16, ex_y, ex_z), 0.056, T_EXTING, segs=24, label_along_axis=True)
    pb_har.add_sphere((px_ex - 0.16, ex_y, ex_z), 0.056, T_HARNESS, segs=24, rings=8, scale=(0.50, 1.0, 1.0))
    pb_har.add_sphere((px_ex + 0.16, ex_y, ex_z), 0.056, T_HARNESS, segs=24, rings=8, scale=(0.50, 1.0, 1.0))
    pb_ctrl.add_tube((px_ex + 0.18, ex_y, ex_z), (px_ex + 0.24, ex_y, ex_z), 0.022, T_ALU, segs=24)
    for sx_st in (-0.08, 0.08):
        pb_ctrl.add_tube((px_ex + sx_st - 0.012, ex_y, ex_z), (px_ex + sx_st + 0.012, ex_y, ex_z), 0.060, T_ALU, segs=24)
    pb_con.add_box((-dx * 0.90, y_floor + 0.065, z_seat + 0.06), (0.34, 0.095, 0.40), T_CARBON, bevel=0.012, segs=2, u_scale=4.2, v_scale=4.2)
    pb_ctrl.add_box((-dx * 0.90, y_floor + 0.122, z_seat + 0.06), (0.24, 0.026, 0.26), T_TRIM, bevel=0.005, segs=1)
    pb_ctrl.add_curved_tube([
        (-dx * 0.72, y_floor + 0.08, z_seat + 0.20),
        (-dx * 0.50, y_floor + 0.08, z_dash_front - 0.02),
        (-dx * 0.35, y_floor + 0.14, z_dash_front + 0.12),
    ], 0.012, T_TRIM, segs=24)


def _add_gt3_bucket_seat_and_harness(pb_seat, pb_har, pb_trim, cfg):
    """Film-reference FIA carbon HANS bucket seat + 6-point racing harness cleanly behind vr_eye."""
    sx = cfg["dx"]
    y_floor = cfg["y_floor"]
    z_eye = cfg["vr_eye"][2]
    y_hdr = cfg["y_hdr"]
    z_seat = cfg["z_seat"]
    w_s = min(0.43, cfg["cw"] * 0.58)
    h_bk = max(0.62, min(0.76, (y_hdr - y_floor) * 0.72))
    tilt = math.radians(-16.0)

    for sg in (-1.0, 1.0):
        pb_trim.add_box((sx + sg * w_s * 0.42, y_floor + 0.042, z_seat + 0.04), (0.036, 0.075, 0.40), T_TRIM, bevel=0.004, segs=1)

    pb_seat.add_box((sx, y_floor + 0.095, z_seat + 0.08), (w_s * 0.94, 0.065, 0.46), T_CARBON, bevel=0.022, segs=2, u_scale=4.2, v_scale=4.2)
    for sg in (-1.0, 1.0):
        pb_seat.add_box((sx + sg * w_s * 0.20, y_floor + 0.132, z_seat + 0.11), (w_s * 0.36, 0.045, 0.42), T_ALCANTARA, bevel=0.018, segs=2)
        pb_seat.add_box((sx + sg * w_s * 0.46, y_floor + 0.178, z_seat + 0.08), (0.085, 0.150, 0.46), T_LEATHER, bevel=0.022, segs=2)

    z_bk = min(z_seat - 0.17, z_eye - 0.17)
    y_bk = y_floor + 0.12 + h_bk * 0.48
    pb_seat.add_box((sx, y_bk, z_bk - 0.038), (w_s * 0.94, h_bk, 0.052), T_CARBON, rot_euler=(tilt, 0.0, 0.0), bevel=0.022, segs=2, u_scale=4.2, v_scale=4.2)
    pb_seat.add_box((sx, y_bk, z_bk + 0.006), (w_s * 0.70, h_bk * 0.88, 0.046), T_LEATHER, rot_euler=(tilt, 0.0, 0.0), bevel=0.018, segs=2)
    for sg in (-1.0, 1.0):
        pb_trim.add_box((sx + sg * 0.095, y_bk + h_bk * 0.26, z_bk + 0.015), (0.072, 0.040, 0.022), T_TRIM, rot_euler=(tilt, 0.0, 0.0), bevel=0.004, segs=1)
        pb_seat.add_box((sx + sg * w_s * 0.44, y_bk - 0.06, z_bk + 0.075), (0.088, h_bk * 0.56, 0.175), T_ALCANTARA, rot_euler=(tilt, sg * 0.22, 0.0), bevel=0.022, segs=2)
        pb_seat.add_box((sx + sg * w_s * 0.40, y_bk + h_bk * 0.34, z_bk + 0.072), (0.076, h_bk * 0.24, 0.175), T_CARBON, rot_euler=(tilt, sg * 0.18, 0.0), bevel=0.020, segs=2, u_scale=4.2, v_scale=4.2)

    for sg in (-1.0, 1.0):
        pb_har.add_box((sx + sg * 0.095, y_bk + 0.02, z_bk + 0.042), (0.062, h_bk * 0.66, 0.014), T_HARNESS, rot_euler=(tilt, 0.0, 0.0), bevel=0.003, segs=1)
        pb_har.add_box((sx + sg * 0.125, y_floor + 0.165, z_seat + 0.06), (0.060, 0.014, 0.28), T_HARNESS, bevel=0.003, segs=1)
    pb_trim.add_tube((sx, y_floor + 0.175, z_seat + 0.04), (sx, y_floor + 0.195, z_seat + 0.04), 0.032, T_ALU, segs=24)
    pb_trim.add_tube((sx, y_floor + 0.194, z_seat + 0.04), (sx, y_floor + 0.202, z_seat + 0.04), 0.022, T_TRIM, segs=24)


def _add_center_mirror_and_housing(pb_cab, pb_mir_m_out, cfg):
    mcx, mcy, mcz = cfg["mir_m_center"]
    rx, ry = cfg.get("mir_m_r", (0.088, 0.023))
    m_yaw = cfg.get("mir_m_yaw", -6.0)
    m_d = 0.024
    y_hdr = cfg["y_hdr"]
    z_hdr = cfg["z_hdr"]

    pb_cab.add_sculpted_mirror_housing((mcx, mcy, mcz), rx, ry, m_d, m_yaw, tile_shell=T_CARBON, tile_bezel=T_TRIM, p_exp=3.4, segs=24)
    p_ball = (mcx, mcy + 0.008, mcz + m_d * 0.5 + 0.005)
    p_top = (mcx, max(mcy + 0.055, y_hdr + 0.004), min(mcz + 0.065, max(z_hdr + 0.008, mcz - 0.010)))
    pb_cab.add_sphere(p_ball, 0.010, T_TRIM, segs=24, rings=8)
    pb_cab.add_tube(p_ball, p_top, 0.0072, T_TRIM, segs=24, r1=0.0084)
    pb_cab.add_tube(p_top, (p_top[0], p_top[1] + 0.014, p_top[2] + 0.004), 0.018, T_TRIM, segs=24, r1=0.022)

    off_z = -m_d * 0.5 + 0.0025
    ang = math.radians(m_yaw)
    qx = mcx + off_z * math.sin(ang)
    qz = mcz + off_z * math.cos(ang)
    mE, mI = build_superellipse_mirror(qx, mcy, qz, rx - 0.002, ry - 0.002, m_yaw, "M", p_exp=3.4, segs=24)
    pb_mir_m_out.append((mE, mI))


# ==============================================================================
# Per-Car Measured Film-Reference Specifications (Pass 2 Zero-Defect Tuned!)
# ==============================================================================
GT3_CONFIGS = {
    "p992gt3r": dict(
        cw=0.724, roof_hw=0.555, roof_arch_y=0.082, roof_rise_rear=0.025, dx=0.299,
        y_floor=0.165, y_door_top=0.812, y_ws_base=0.828,
        z_ws_base=0.915, z_ws_outer=0.715,
        y_hdr=1.126, z_hdr=0.255, z_rear=-0.82,
        a_pillar_mid=(0.620, 0.960, 0.435),
        vr_eye=[0.299, 0.940, -0.185], cockpit_fov=66, cockpit_neig=3.5,
        sw_pivot=[0.2989, 0.7138, 0.212], sw_tilt=15.7, sw_fak=2.6,
        y_dash_top=0.806, z_dash_front=0.388, z_seat=-0.26,
        ddu_center=(0.299, 0.798, 0.382), ddu_size=(0.166, 0.078), ddu_tilt=12.0,
        dash_tile=T_CARBON, top_tile=T_ALCANTARA, console_style="porsche", x_con=-0.048,
        add_sunstrip=True, sunstrip_t=0.09,
        mir_m_center=(-0.035, 1.045, 0.290), mir_m_r=(0.088, 0.022), mir_m_yaw=-7.0,
        mir_m_cam=[0.0, 1.12, -2.15],
        side_mirrors="preserve",
        hide_old_interior=True,
        hide_auto_parts=[
            "MIRROR", "INT_Steer", "INT_Steer_Carbon",
            "INT_Carbon_1", "INT_Carbon_0", "INT_Carbon",
            "EXT_Banner", "AUX_LIGHT_Porsche992",
        ],
    ),
    "gt3": dict(
        cw=0.678, roof_hw=0.505, roof_arch_y=0.085, roof_rise_rear=0.065, dx=0.290,
        y_floor=0.160, y_door_top=0.905, y_ws_base=0.922,
        z_ws_base=0.738, z_ws_outer=0.535,
        y_hdr=1.145, z_hdr=0.205, z_rear=-1.05,
        a_pillar_mid=(0.592, 1.030, 0.285),
        vr_eye=[0.290, 0.990, -0.515], cockpit_fov=70, cockpit_neig=5.0,
        sw_pivot=[0.290, 0.716, -0.025], sw_tilt=16.0, sw_fak=2.6,
        y_dash_top=0.858, z_dash_front=0.250, z_seat=-0.61,
        # DDU10 raised cleanly ABOVE the round Porsche wheel rim for 100% unobstructed visibility!
        ddu_center=(0.290, 0.874, 0.244), ddu_size=(0.158, 0.072), ddu_tilt=12.0,
        dash_tile=T_CARBON, top_tile=T_ALCANTARA, console_style="porsche", x_con=-0.045,
        add_sunstrip=True, sunstrip_t=0.09,
        mir_m_center=(0.0, 1.078, 0.220), mir_m_r=(0.088, 0.022), mir_m_yaw=-6.0,
        mir_m_cam=[0.0, 1.24, -2.35],
        # Seated cleanly PROUD on rear face of exterior Porsche 911 GT3 wing mirror pod (within <46 deg HFOV)!
        side_mirrors={
            "L": (0.915, 0.964, 0.080, 0.056, 0.040, 17.2, 2.5, 0.0, [0.975, 0.964, 0.056]),
            "R": (-0.915, 0.964, 0.080, 0.056, 0.040, -17.2, 2.5, 0.0, [-0.975, 0.964, 0.056]),
        },
        hide_old_interior=False,
        hide_auto_parts=[],
    ),
    "amggt": dict(
        cw=0.690, roof_hw=0.510, roof_arch_y=0.078, roof_rise_rear=0.035, dx=0.305,
        y_floor=0.155, y_door_top=0.785, y_ws_base=0.788,
        z_ws_base=0.295, z_ws_outer=0.045,
        y_hdr=1.124, z_hdr=-0.340, z_rear=-1.38,
        a_pillar_mid=(0.602, 0.975, -0.220),
        vr_eye=[0.305, 0.955, -0.975], cockpit_fov=70, cockpit_neig=4.2,
        sw_pivot=[0.305, 0.732, -0.475], sw_tilt=16.0, sw_fak=2.6,
        y_dash_top=0.774, z_dash_front=-0.265, z_seat=-1.07,
        ddu_center=(0.305, 0.806, -0.270), ddu_size=(0.166, 0.076), ddu_tilt=12.0,
        dash_tile=T_CARBON, top_tile=T_ALCANTARA, console_style="amg", x_con=-0.040,
        add_sunstrip=True, sunstrip_t=0.09,
        mir_m_center=(0.0, 1.058, -0.310), mir_m_r=(0.088, 0.022), mir_m_yaw=-6.0,
        mir_m_cam=[0.0, 1.16, -2.25],
        # Seated cleanly PROUD on rear face of red exterior AMG GT3 wing mirror pod (fixes empty red plastic!)
        side_mirrors={
            "L": (0.918, 0.918, -0.384, 0.058, 0.040, 24.0, 2.5, 0.0, [0.975, 0.918, -0.415]),
            "R": (-0.918, 0.918, -0.384, 0.058, 0.040, -24.0, 2.5, 0.0, [-0.975, 0.918, -0.415]),
        },
        hide_old_interior=False,
        hide_auto_parts=[],
    ),
    "bmwm4gt3": dict(
        cw=0.822, roof_hw=0.585, roof_arch_y=0.058, roof_rise_rear=0.030, dx=0.392,
        y_floor=0.175, y_door_top=0.874, y_ws_base=0.878,
        z_ws_base=1.100, z_ws_outer=0.920,
        y_hdr=1.275, z_hdr=0.285, z_rear=-0.86,
        a_pillar_mid=(0.715, 1.060, 0.585),
        vr_eye=[0.392, 1.045, -0.175], cockpit_fov=68, cockpit_neig=7.0,
        sw_pivot=[0.3917, 0.7212, 0.3618], sw_tilt=4.0, sw_fak=2.6,
        tier_a_native_wheel=True, keep_native_column=True,
        y_dash_top=0.862, z_dash_front=0.515, z_seat=-0.26,
        ddu_center=(0.392, 0.858, 0.508), ddu_size=(0.172, 0.078), ddu_tilt=11.0,
        dash_tile=T_CARBON, top_tile=T_ALCANTARA, console_style="bmw", x_con=-0.035,
        add_sunstrip=True, sunstrip_t=0.08,
        mir_m_center=(0.0, 1.195, 0.375), mir_m_r=(0.088, 0.023), mir_m_yaw=-6.0,
        mir_m_cam=[0.0, 1.24, -2.25],
        side_mirrors="preserve",
        hide_old_interior=True,
        hide_auto_parts=[
            "Body-Mirror_n3d",
            "Inside-NetNylon_n3d", "Inside-NetRedAnodized_n3d", "Inside-NetSteel_n3d",
            "Inside-SeatAlcantara_n3d", "Inside-SeatAluminum_n3d", "Inside-SeatBel-Nylon_n3d",
            "Inside-SeatBeltBlackPaint_n3d", "Inside-SeatBeltSteel_n3d", "Inside-SeatBlackHole_n3d",
            "Inside-SeatBlackPaint_n3d", "Inside-SeatBlackPlastic_n3d", "Inside-SeatCarbonFiber_n3d",
            "Inside-SeatFabric_n3d", "Inside-SeatNylon_n3d",
            "Inside-BlackPaint_n3d", "Inside-BlackPlastic_n3d", "Inside-BlueAnodize_n3d",
            "Inside-CarbonFiber_n3d", "Inside-RedPaint_n3d", "Inside-Rubber_n3d", "Inside-Steel_n3d",
        ],
    ),
    "audirs5": dict(
        cw=0.812, roof_hw=0.612, roof_arch_y=0.052, roof_rise_rear=0.055, dx=0.253,
        y_floor=0.140, y_door_top=0.822, y_ws_base=0.824,
        z_ws_base=0.925, z_ws_outer=0.720,
        y_hdr=1.135, z_hdr=0.315, z_rear=-1.08,
        a_pillar_mid=(0.742, 0.965, 0.560),
        vr_eye=[0.253, 0.928, -0.495], cockpit_fov=66, cockpit_neig=3.2,
        sw_pivot=[0.2527, 0.7205, -0.0667], sw_tilt=9.4, sw_fak=2.5,
        y_dash_top=0.806, z_dash_front=0.145, z_seat=-0.59,
        ddu_center=(0.253, 0.796, 0.140), ddu_size=(0.165, 0.078), ddu_tilt=10.5,
        dash_tile=T_CARBON, top_tile=T_ALCANTARA, console_style="audi", x_con=-0.068,
        add_sunstrip=False, sunstrip_t=0.0,
        mir_m_center=(-0.030, 1.038, 0.365), mir_m_r=(0.086, 0.021), mir_m_yaw=-6.0,
        mir_m_cam=[0.0, 1.15, -2.30],
        side_mirrors="preserve",
        hide_old_interior=True,
        hide_auto_parts=["MIRROR", "INT_Steer_Carbon", "INT_Carbon", "INT_Cage", "INT_Dash"],
    ),
    "mustanggt3": dict(
        cw=0.810, roof_hw=0.655, roof_arch_y=0.055, roof_rise_rear=0.055, dx=0.321,
        y_floor=0.160, y_door_top=0.838, y_ws_base=0.844,
        z_ws_base=0.960, z_ws_outer=0.775,
        y_hdr=1.168, z_hdr=0.375, z_rear=-0.94,
        a_pillar_mid=(0.735, 0.995, 0.545),
        vr_eye=[0.321, 0.985, -0.385], cockpit_fov=66, cockpit_neig=4.0,
        sw_pivot=[0.3205, 0.7851, 0.0521], sw_tilt=10.9, sw_fak=2.6,
        y_dash_top=0.832, z_dash_front=0.228, z_seat=-0.48,
        ddu_center=(0.321, 0.858, 0.224), ddu_size=(0.168, 0.078), ddu_tilt=11.0,
        dash_tile=T_CARBON, top_tile=T_ALCANTARA, console_style="mustang", x_con=-0.055,
        add_sunstrip=False, sunstrip_t=0.0,
        mir_m_center=(0.0, 1.095, 0.415), mir_m_r=(0.088, 0.022), mir_m_yaw=-6.0,
        mir_m_cam=[0.0, 1.18, -2.25],
        side_mirrors="preserve",
        hide_old_interior=False,
        hide_auto_parts=["MUS_Glass_Mirror", "MUS_Cockpit_SteeringWheel", "MUS_Cockpit_Seat"],
    ),
}


def build_gt3_car(cid, cfg):
    cdir = os.path.join(AUTOS_DIR, cid)
    ap = os.path.join(cdir, "auto.json")
    cp = os.path.join(cdir, "cockpit.json")
    cb = os.path.join(cdir, "cockpit.bin")

    aj = json.load(open(ap, encoding="utf-8"))
    old_cj, old_E, old_I = bin_kompakt.lesen(cp, cb)

    preserved_wheel = []
    preserved_mirs = {}
    old_lr = old_cj.get("lenkrad") or {}
    old_pivot = old_lr.get("pivot") or cfg["sw_pivot"]
    delta_pivot = [
        cfg["sw_pivot"][0] - float(old_pivot[0]),
        cfg["sw_pivot"][1] - float(old_pivot[1]),
        cfg["sw_pivot"][2] - float(old_pivot[2]),
    ]

    for t in old_cj.get("teile", []):
        nm = t.get("name", "")
        rol = t.get("rolle", "")
        if not cfg.get("tier_a_native_wheel", False) and nm in ("INT_Wheel_V31_Matte", "INT_Wheel_V31_Trim"):
            sub_E, sub_I = _extract_part(old_E, old_I, t)
            if any(abs(d) > 1e-4 for d in delta_pivot):
                sub_E = _translate_E(sub_E, delta_pivot)
            preserved_wheel.append((nm, rol, t.get("gruppe", "lenkrad"), sub_E, sub_I, t.get("rough", 0.5), t.get("tex")))
        elif cfg["side_mirrors"] == "preserve" and rol in ("spiegel_l", "spiegel_r"):
            sub_E, sub_I = _extract_part(old_E, old_I, t)
            preserved_mirs[rol] = (nm, rol, t.get("gruppe", "fest"), sub_E, sub_I, t.get("rough", 0.04))

    pb_dash = AAApart("INT_VR_Dash", rough=0.80, metal=0.08)
    pb_trim = AAApart("INT_VR_Trim", rough=0.34, metal=0.58)
    pb_con = AAApart("INT_VR_Console", rough=0.40, metal=0.22)
    pb_gauge = AAApart("INT_LiveDash", rolle="cockpit_emissive", rough=0.06, metal=0.02, open_driver_facing=True)
    pb_shift = AAApart("INT_VR_ShiftLED", rolle="cockpit_shift", rough=0.10, metal=0.0, open_driver_facing=True)
    pb_ctrl = AAApart("INT_VR_Controls", rough=0.30, metal=0.72)
    pb_seat = AAApart("INT_VR_Seats", rough=0.78, metal=0.05)
    pb_har = AAApart("INT_VR_Harness", rough=0.82, metal=0.10)
    pb_cage = AAApart("INT_VR_RollCage", rough=0.34, metal=0.68)
    pb_cab = AAApart("INT_VR_Cabin", rough=0.84, metal=0.06)

    _add_curved_gt3_dashboard(pb_dash, pb_trim, pb_gauge, pb_shift, cfg)
    _add_gt3_center_console(pb_con, pb_ctrl, pb_gauge, cfg)
    _add_gt3_cabin_shell_doors_and_cage(pb_cab, pb_cage, pb_har, pb_trim, cfg)
    _add_gt3_footwell_pedals_and_equipment(pb_ctrl, pb_har, pb_con, cfg)
    _add_gt3_bucket_seat_and_harness(pb_seat, pb_har, pb_trim, cfg)

    mir_m_list = []
    _add_center_mirror_and_housing(pb_cab, mir_m_list, cfg)

    side_mir_parts = []
    sp_meta = dict(old_cj.get("spiegel") or {})
    sp_meta["M"] = {"pos": cfg["mir_m_cam"], "yaw": 0.0}

    if isinstance(cfg["side_mirrors"], dict):
        for sk in ("L", "R"):
            mx, my, mz, rx, ry, yaw_d, p_exp, pitch_d, cam_pos = cfg["side_mirrors"][sk]
            pb_cab.add_superellipse_bezel_collar((mx, my, mz), rx, ry, yaw_d, pitch_d, p_exp=p_exp, rim_w=0.0055, depth=0.012, tile=T_TRIM, segs=24)
            mE, mI = build_superellipse_mirror(mx, my, mz, rx, ry, yaw_d, sk, p_exp=p_exp, segs=24, pitch_deg=pitch_d)
            side_mir_parts.append((f"INT_Spiegel_{sk}", f"spiegel_{sk.lower()}", "fest", mE, mI, 0.04))
            sp_meta[sk] = {"pos": cam_pos, "yaw": round(yaw_d, 1)}

    teile_out, all_E, all_I = [], [], []
    cabin_tris = 0
    wheel_tris = 0

    def push(name, rol, grp, E_p, I_p, rough, tex=None, count_as="cabin"):
        nonlocal cabin_tris, wheel_tris
        if len(I_p) == 0:
            return
        e0 = sum(len(x) for x in all_E)
        i0 = sum(len(x) for x in all_I)
        all_E.append(E_p.astype(np.float32))
        all_I.append(I_p.astype(np.uint16))
        entry = {
            "name": name, "rolle": rol, "gruppe": grp,
            "ecke0": int(e0), "index0": int(i0), "indizes": int(len(I_p)),
            "rough": float(rough),
        }
        if tex:
            entry["tex"] = tex
        teile_out.append(entry)
        if count_as == "wheel":
            wheel_tris += len(I_p) // 3
        else:
            cabin_tris += len(I_p) // 3

    for pb in (pb_cab, pb_dash, pb_trim, pb_con, pb_ctrl, pb_seat, pb_har, pb_cage, pb_gauge, pb_shift):
        E_p, I_p = pb.finalize_to_arrays()
        push(pb.name, pb.rolle, pb.gruppe, E_p, I_p, pb.rough)

    for mE, mI in mir_m_list:
        push("INT_Spiegel_M", "spiegel_m", "fest", mE, mI, 0.04)

    if cfg["side_mirrors"] == "preserve":
        for rol in ("spiegel_l", "spiegel_r"):
            if rol in preserved_mirs:
                nm, r, grp, sE, sI, rg = preserved_mirs[rol]
                push(nm, r, grp, sE, sI, rg)
    else:
        for nm, r, grp, sE, sI, rg in side_mir_parts:
            push(nm, r, grp, sE, sI, rg)

    for nm, r, grp, sE, sI, rg, tx in preserved_wheel:
        push(nm, r, grp, sE, sI, rg, tex=tx, count_as="wheel")

    E_final = np.vstack(all_E).astype(np.float32)
    I_final = np.concatenate(all_I).astype(np.uint16)
    assert np.all(np.isfinite(E_final)), f"{cid}: non-finite vertices"

    avail = {t["name"] for t in aj.get("teile", [])}
    ca = list(aj.get("cockpitAusblenden") or [])
    for nm in cfg.get("hide_auto_parts", []):
        if nm in avail and nm not in ca:
            ca.append(nm)

    cj_out = {
        "version": 3,
        "style": "vr_waveA_gt3",
        "atlas": CK_ATLAS,
        "atlas_n": CK_ATLAS_N,
        "vr_eye": [round(float(x), 4) for x in cfg["vr_eye"]],
        "cockpitFov": int(cfg.get("cockpit_fov", 66)),
        "cockpitNeig": round(float(cfg.get("cockpit_neig", 3.5)), 2),
        "hide_old_interior": bool(cfg.get("hide_old_interior", False)),
        "ecken": int(len(E_final)),
        "indizes": int(len(I_final)),
        "teile": teile_out,
        "spiegel": sp_meta,
    }
    if ca:
        cj_out["cockpitAusblenden"] = ca
    if cfg.get("vr_cut") is not None:
        cj_out["vr_cut"] = list(cfg["vr_cut"])
    if not cfg.get("tier_a_native_wheel", False):
        cj_out["lenkrad"] = {
            "pivot": [round(float(x), 4) for x in cfg["sw_pivot"]],
            "tilt_deg": round(float(cfg["sw_tilt"]), 2),
            "faktor": float(cfg["sw_fak"]),
        }

    meta_out, b_out = bin_kompakt.packen(cj_out, E_final, I_final)
    meta_out.pop("schritt", None)
    assert len(b_out) == meta_out["indexAb"] + meta_out["indizes"] * 2
    _, E_chk, I_chk = bin_kompakt.lesen_aus(meta_out, b_out)
    assert np.array_equal(I_chk, I_final)
    assert np.max(np.abs(E_chk[:, :3] - E_final[:, :3])) <= max(meta_out["quant"]["pos"][3:]) * 0.51 + 1e-5

    with open(cb, "wb") as f:
        f.write(b_out)
    with open(cp, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_out, f, ensure_ascii=False, indent=1)

    return cabin_tris, wheel_tris, len(b_out) / 1024.0


# ==============================================================================
# Build Film-Reference 15k+ Tri F1 Monocoque Cockpit (formel26 — SINGLE HALO!)
# ==============================================================================
def build_formel26():
    cid = "formel26"
    cdir = os.path.join(AUTOS_DIR, cid)
    ap = os.path.join(cdir, "auto.json")
    cp = os.path.join(cdir, "cockpit.json")
    cb = os.path.join(cdir, "cockpit.bin")

    aj = json.load(open(ap, encoding="utf-8"))
    old_cj, old_E, old_I = bin_kompakt.lesen(cp, cb)

    vr_eye = [0.0, 0.766, -0.085]
    new_pivot = [0.0, 0.585, 0.312]
    tilt_deg = 10.0
    fak = 1.8

    old_pivot = (old_cj.get("lenkrad") or {}).get("pivot") or [0.0, 0.600, -0.496]
    delta_pivot = [
        new_pivot[0] - float(old_pivot[0]),
        new_pivot[1] - float(old_pivot[1]),
        new_pivot[2] - float(old_pivot[2]),
    ]

    preserved_lenkrad = []
    for t in old_cj.get("teile", []):
        nm = t.get("name", "")
        if nm in ("INT_Wheel_V31_Matte", "INT_Wheel_V31_Trim", "INT_LiveDash_Bezel", "INT_LiveDash"):
            sub_E, sub_I = _extract_part(old_E, old_I, t)
            sub_E = _translate_E(sub_E, delta_pivot)
            preserved_lenkrad.append((nm, t.get("rolle", "cockpit"), "lenkrad", sub_E, sub_I, t.get("rough", 0.5), t.get("tex")))

    pb_tub = AAApart("INT_VR_Cabin", rough=0.38, metal=0.18)
    pb_pad = AAApart("INT_VR_Headrest", rough=0.86, metal=0.04)
    pb_trim = AAApart("INT_VR_Trim", rough=0.30, metal=0.65)
    pb_ctrl = AAApart("INT_VR_Controls", rough=0.28, metal=0.75)
    pb_seat = AAApart("INT_VR_Seats", rough=0.80, metal=0.04)
    pb_har = AAApart("INT_VR_Harness", rough=0.82, metal=0.10)

    # 1. SCULPTED TAPERED 2x2 CARBON F1 MONOCOQUE SURVIVAL CELL
    stations = [
        (-0.22, 0.220, 0.280, 0.140, 0.660),
        (-0.12, 0.222, 0.276, 0.135, 0.656),
        ( 0.00, 0.216, 0.268, 0.132, 0.652),
        ( 0.12, 0.205, 0.252, 0.132, 0.650),
        ( 0.24, 0.192, 0.235, 0.138, 0.650),
        ( 0.36, 0.178, 0.218, 0.148, 0.654),
        ( 0.48, 0.164, 0.202, 0.160, 0.660),
        ( 0.62, 0.150, 0.184, 0.182, 0.654),
        ( 0.78, 0.140, 0.170, 0.205, 0.642),
        ( 0.96, 0.130, 0.158, 0.225, 0.622),
    ]
    tub_rings = []
    for z, wi, wo, yf, yr in stations:
        ym = yf + (yr - yf) * 0.48
        ring = [
            (+wi, yr, z),
            (+wi - 0.006, yr - 0.025, z),
            (+wi - 0.010, ym, z),
            (+wi * 0.78, yf + 0.022, z),
            (-wi * 0.78, yf + 0.022, z),
            (-wi + 0.010, ym, z),
            (-wi + 0.006, yr - 0.025, z),
            (-wi, yr, z),
            (-wo, yr - 0.010, z),
            (-wo, yf, z),
            (+wo, yf, z),
            (+wo, yr - 0.010, z),
        ]
        tub_rings.append(ring)
    pb_tub.add_loft(tub_rings, T_CARBON, closed_ring=True, cap_ends=True, u_scale=4.2, v_scale=4.2)

    canopy_rings = []
    for z, wi, wo, yf, yr in stations[6:]:
        ring = [
            (+wo, yr, z),
            (+wi * 0.65, yr + 0.012, z),
            (-wi * 0.65, yr + 0.012, z),
            (-wo, yr, z),
            (-wi, yr - 0.026, z),
            (+wi, yr - 0.026, z),
        ]
        canopy_rings.append(ring)
    pb_tub.add_loft(canopy_rings, T_CARBON, closed_ring=True, cap_ends=True, u_scale=4.2, v_scale=4.2)

    pb_tub.add_box((0.0, 0.42, 0.97), (0.34, 0.44, 0.04), T_CARBON, bevel=0.008, segs=1, u_scale=4.2, v_scale=4.2)
    pb_tub.add_box((0.0, 0.41, -0.23), (0.52, 0.56, 0.045), T_CARBON, bevel=0.010, segs=1, u_scale=4.2, v_scale=4.2)

    # 2. MOLDED FIA ENERGY-ABSORBING ALCANTARA HEADREST & SCULPTED COCKPIT COLLAR
    collar_pts_l, collar_pts_r = [], []
    for k in range(13):
        t = k / 12.0
        z = -0.18 + t * 0.62
        w_c = 0.204 - 0.038 * t
        y_c = 0.674 - 0.008 * math.sin(t * math.pi) + (0.044 * (1.0 - t) ** 2.2)
        collar_pts_l.append((+w_c, y_c, z))
        collar_pts_r.append((-w_c, y_c, z))
    radii_c = [0.028 * (1.0 - 0.34 * (k / 12.0)) for k in range(13)]
    pb_pad.add_curved_tube(collar_pts_l, 0.024, T_ALCANTARA, segs=32, cap_ends=True, radii=radii_c)
    pb_pad.add_curved_tube(collar_pts_r, 0.024, T_ALCANTARA, segs=32, cap_ends=True, radii=radii_c)
    # Flush inner carbon rim skirt below padded collar sealing any gap to exterior monocoque lip!
    for sg in (-1.0, 1.0):
        skirt_pts = [(sg * (0.206 - 0.038 * (k / 10.0)), 0.628, -0.16 + 0.58 * (k / 10.0)) for k in range(11)]
        pb_tub.add_curved_tube(skirt_pts, 0.022, T_CARBON, segs=32, cap_ends=True)
        # Sculpted FIA knee & thigh protection Alcantara bolsters inside the monocoque tub!
        pb_pad.add_box((sg * 0.172, 0.425, 0.310), (0.024, 0.125, 0.285), T_ALCANTARA, bevel=0.010, segs=2)
        # Machined billet headrest quick-release pins & retaining bezels along cockpit rim
        for tz_p in (-0.06, 0.10, 0.28):
            w_p = 0.206 - 0.038 * ((tz_p + 0.18) / 0.62)
            pb_trim.add_ring_bezel((sg * w_p, 0.668, tz_p), 0.011, 0.006, 0.008, T_ALU, rot_euler=(math.radians(90.0), 0.0, 0.0), segs=24)

    pb_pad.add_box((0.0, 0.668, -0.195), (0.38, 0.185, 0.058), T_ALCANTARA, rot_euler=(math.radians(-12.0), 0.0, 0.0), bevel=0.022, segs=3)

    coam_pts = []
    for k in range(19):
        u = -1.0 + 2.0 * (k / 18.0)
        x = u * 0.178
        z = 0.476 - 0.042 * (u * u)
        y = 0.666 - 0.008 * (u * u)
        coam_pts.append((x, y, z))
    pb_tub.add_curved_tube(coam_pts, 0.015, T_CARBON, segs=32, cap_ends=True)
    # Clean beveled carbon coaming lip & slim dark anti-glare cowl brow (removed 5 primitive silver rings!)
    lip_pts = []
    for k in range(19):
        u = -1.0 + 2.0 * (k / 18.0)
        x = u * 0.168
        z = 0.464 - 0.036 * (u * u)
        y = 0.652 - 0.006 * (u * u)
        lip_pts.append((x, y, z))
    pb_tub.add_curved_tube(lip_pts, 0.0095, T_CARBON, segs=24, cap_ends=True)
    pb_trim.add_box((0.0, 0.642, 0.466), (0.24, 0.012, 0.028), T_TRIM, bevel=0.003, segs=2)
    for sg in (-1.0, 1.0):
        for tz in (0.02, 0.18, 0.34, 0.44):
            w_f = 0.202 - 0.036 * ((tz + 0.18) / 0.62)
            pb_trim.add_tube((sg * w_f, 0.664, tz), (sg * w_f, 0.672, tz), 0.0045, T_ALU, segs=24)

    # 3. INTERNAL STRUCTURAL CARBON BULKHEAD RIBS + LEFT & RIGHT CHASSIS SWITCH PANELS!
    for z_rib in (0.04, 0.18, 0.32, 0.44):
        t = (z_rib + 0.22) / 1.18
        wi = 0.220 - 0.068 * t
        for sg in (-1.0, 1.0):
            pb_tub.add_box((sg * (wi - 0.006), 0.42, z_rib), (0.018, 0.38, 0.022), T_CARBON, bevel=0.004, segs=2, u_scale=4.2, v_scale=4.2)

    for sg in (-1.0, 1.0):
        px_sw = sg * 0.184
        sw_rot = (0.0, sg * math.radians(-82.0), 0.0)
        pb_trim.add_box((px_sw, 0.545, 0.245), (0.016, 0.095, 0.195), T_TRIM, bevel=0.004, segs=2)
        pb_tub.add_box((px_sw - sg * 0.005, 0.545, 0.245), (0.008, 0.082, 0.180), T_CARBON, bevel=0.002, segs=1, u_scale=4.4, v_scale=4.4)
        for dz_k, dy_k, tile_b in [(-0.055, 0.020, T_HARNESS), (-0.015, 0.020, T_WHEEL_SUEDE), (0.025, 0.020, T_ALU), (0.062, 0.020, T_TRIM)]:
            pb_ctrl.add_rotary_knob((px_sw - sg * 0.010, 0.545 + dy_k, 0.245 + dz_k), rot_euler=sw_rot, radius=0.009, depth=0.011, tile=tile_b)
        for k, dz_b in enumerate((-0.055, -0.018, 0.018, 0.055)):
            pb_ctrl.add_toggle_switch((px_sw - sg * 0.010, 0.520, 0.245 + dz_b), rot_euler=sw_rot, flipped_up=(k % 2 == 0), guarded=(k == 0 and sg > 0))
            pb_ctrl.add_push_button((px_sw - sg * 0.010, 0.495, 0.245 + dz_b), rot_euler=sw_rot, radius=0.0065, tile=T_HARNESS if k == 0 else T_ALU)
        # Dual braided telemetry & hydraulic umbilical conduits along inner tub walls
        pb_ctrl.add_curved_tube([
            (sg * 0.188, 0.44, 0.02),
            (sg * 0.175, 0.45, 0.22),
            (sg * 0.160, 0.47, 0.46),
            (sg * 0.145, 0.44, 0.70),
        ], 0.009, T_TRIM, segs=24)
        pb_ctrl.add_curved_tube([
            (sg * 0.190, 0.36, 0.02),
            (sg * 0.176, 0.36, 0.26),
            (sg * 0.158, 0.35, 0.52),
            (sg * 0.136, 0.32, 0.74),
        ], 0.0075, T_ALU, segs=24)

    # 4. CARBON STEERING COLUMN, QUICK-RELEASE SPLINE BOSS & FORWARD BULKHEAD SHROUD
    col_dir = Vector((0.0, -math.sin(math.radians(tilt_deg)), math.cos(math.radians(tilt_deg))))
    p_sw = Vector(new_pivot)
    p_qr0 = p_sw + col_dir * 0.032
    p_qr1 = p_sw + col_dir * 0.092
    p_col_end = p_sw + col_dir * 0.340
    pb_ctrl.add_tube(p_qr0, p_qr1, 0.026, T_ALU, segs=28, r1=0.028)
    pb_ctrl.add_tube(p_qr0 + col_dir * 0.015, p_qr0 + col_dir * 0.045, 0.032, T_TRIM, segs=28)
    pb_tub.add_tube(p_qr1, p_col_end, 0.021, T_CARBON, segs=28, r1=0.025)
    pb_tub.add_box((0.0, 0.565, 0.465), (0.30, 0.125, 0.068), T_CARBON, bevel=0.014, segs=2, u_scale=4.2, v_scale=4.2)
    pb_trim.add_ring_bezel((0.0, 0.558, 0.432), 0.040, 0.024, 0.016, T_ALU, rot_euler=(math.radians(tilt_deg), 0.0, 0.0), segs=28)
    for sg in (-1.0, 1.0):
        pb_ctrl.add_tube((sg * 0.075, 0.585, 0.435), (sg * 0.075, 0.585, 0.475), 0.011, T_ALU, segs=24)
        pb_ctrl.add_tube((sg * 0.112, 0.558, 0.435), (sg * 0.112, 0.558, 0.475), 0.009, T_HARNESS, segs=24)

    # 5. DEEP F1 CARBON FOOTWELL & VISIBLE BILLET 2-PEDAL CRADLE (clearly visible at -25° pitch down!)
    pb_tub.add_box((0.0, 0.225, 0.62), (0.26, 0.024, 0.40), T_FLOOR, rot_euler=(math.radians(-6.0), 0.0, 0.0), bevel=0.005, segs=2)
    # Brushed aluminum heel-rest plate & sculpted pedal cradle at z = 0.72!
    pb_ctrl.add_box((0.0, 0.240, 0.56), (0.21, 0.010, 0.20), T_ALU, bevel=0.003, segs=2)
    for rx in (-0.07, -0.023, 0.023, 0.07):
        pb_ctrl.add_box((rx, 0.246, 0.56), (0.010, 0.004, 0.16), T_TRIM, bevel=0.001, segs=1)
    pb_ctrl.add_box((0.0, 0.258, 0.74), (0.22, 0.028, 0.12), T_ALU, bevel=0.004, segs=2)
    # Twin horizontal F1 hydraulic brake master cylinders & bias balance bar behind pedals!
    for mx_mc in (-0.036, 0.036):
        pb_ctrl.add_tube((mx_mc, 0.295, 0.74), (mx_mc, 0.295, 0.86), 0.016, T_ALU, segs=24)
        pb_ctrl.add_tube((mx_mc, 0.295, 0.86), (mx_mc, 0.295, 0.89), 0.010, T_TRIM, segs=24)
    pb_ctrl.add_tube((-0.075, 0.295, 0.745), (0.075, 0.295, 0.745), 0.007, T_ALU, segs=24)
    for px_p, pw_p, ph_p, pt_p in ((0.056, 0.068, 0.140, T_ALU), (-0.056, 0.058, 0.154, T_ALU)):
        pb_ctrl.add_tube((px_p, 0.265, 0.76), (px_p, 0.378, 0.732), 0.0085, T_TRIM, segs=24)
        pb_ctrl.add_box((px_p, 0.368, 0.725), (pw_p, ph_p, 0.014), pt_p, rot_euler=(math.radians(16.0), 0.0, 0.0), bevel=0.003, segs=2)
        for gy in (-0.034, 0.0, 0.034):
            pb_ctrl.add_tube((px_p, 0.368 + gy, 0.717), (px_p, 0.368 + gy, 0.721), 0.007, T_TRIM, segs=24)
        pb_tub.add_box((px_p + (0.042 if px_p > 0 else -0.042), 0.355, 0.735), (0.008, 0.115, 0.045), T_CARBON, bevel=0.002, segs=1)

    # 6. MOLDED F1 CARBON BUCKET SEAT + 6-POINT FIA HARNESS & ROTARY CAMLOCK BUCKLE!
    pb_seat.add_box((0.0, 0.215, 0.12), (0.37, 0.052, 0.44), T_ALCANTARA, rot_euler=(math.radians(14.0), 0.0, 0.0), bevel=0.022, segs=2)
    pb_seat.add_box((0.0, 0.425, -0.145), (0.36, 0.46, 0.058), T_ALCANTARA, rot_euler=(math.radians(-30.0), 0.0, 0.0), bevel=0.024, segs=2)
    for sg in (-1.0, 1.0):
        pb_seat.add_box((sg * 0.175, 0.365, -0.02), (0.058, 0.24, 0.40), T_LEATHER, bevel=0.020, segs=2)
        pb_har.add_box((sg * 0.088, 0.465, -0.105), (0.062, 0.38, 0.014), T_HARNESS, rot_euler=(math.radians(-30.0), 0.0, 0.0), bevel=0.003, segs=1)
        pb_har.add_box((sg * 0.105, 0.275, 0.08), (0.056, 0.014, 0.24), T_HARNESS, bevel=0.003, segs=1)
    pb_trim.add_tube((0.0, 0.285, 0.04), (0.0, 0.304, 0.04), 0.032, T_ALU, segs=24)
    pb_trim.add_tube((0.0, 0.302, 0.04), (0.0, 0.310, 0.04), 0.020, T_TRIM, segs=24)

    # 7. 24-SEGMENT SUPERELLIPSE F1 SIDE MIRRORS SEATED TIGHTLY INSIDE REAL F1_LACK BLUE PODS!
    f1_mir_parts = []
    sp_meta = {}
    for sk, sg in (("L", 1.0), ("R", -1.0)):
        mx, my, mz = sg * 0.575, 0.722, 0.413
        rx, ry = 0.068, 0.026
        yaw_d = sg * 21.8
        pb_tub.add_superellipse_bezel_collar((mx, my, mz), rx, ry, yaw_d, 0.0, p_exp=2.8, rim_w=0.0042, depth=0.010, tile=T_TRIM, segs=24)
        mE, mI = build_superellipse_mirror(mx, my, mz, rx, ry, yaw_d, sk, p_exp=2.8, segs=24)
        f1_mir_parts.append((f"INT_Spiegel_{sk}", f"spiegel_{sk.lower()}", "fest", mE, mI, 0.04))
        sp_meta[sk] = {"pos": [round(sg * 0.620, 3), round(my, 3), round(mz - 0.02, 3)], "yaw": round(yaw_d, 1)}

    teile_out, all_E, all_I = [], [], []
    cabin_tris = 0
    wheel_tris = 0

    def push(name, rol, grp, E_p, I_p, rough, tex=None, count_as="cabin"):
        nonlocal cabin_tris, wheel_tris
        if len(I_p) == 0:
            return
        e0 = sum(len(x) for x in all_E)
        i0 = sum(len(x) for x in all_I)
        all_E.append(E_p.astype(np.float32))
        all_I.append(I_p.astype(np.uint16))
        entry = {
            "name": name, "rolle": rol, "gruppe": grp,
            "ecke0": int(e0), "index0": int(i0), "indizes": int(len(I_p)),
            "rough": float(rough),
        }
        if tex:
            entry["tex"] = tex
        teile_out.append(entry)
        if count_as == "wheel":
            wheel_tris += len(I_p) // 3
        else:
            cabin_tris += len(I_p) // 3

    for pb in (pb_tub, pb_pad, pb_trim, pb_ctrl, pb_seat, pb_har):
        E_p, I_p = pb.finalize_to_arrays()
        push(pb.name, pb.rolle, pb.gruppe, E_p, I_p, pb.rough)

    for nm, r, grp, sE, sI, rg in f1_mir_parts:
        push(nm, r, grp, sE, sI, rg)

    for nm, r, grp, sE, sI, rg, tx in preserved_lenkrad:
        push(nm, r, grp, sE, sI, rg, tex=tx, count_as="wheel")

    E_final = np.vstack(all_E).astype(np.float32)
    I_final = np.concatenate(all_I).astype(np.uint16)
    assert np.all(np.isfinite(E_final)), "formel26: non-finite vertices"

    cj_out = {
        "version": 3,
        "style": "vr_waveA_f1",
        "atlas": CK_ATLAS,
        "atlas_n": CK_ATLAS_N,
        "vr_eye": [round(float(x), 4) for x in vr_eye],
        "cockpitFov": 70,
        "cockpitNeig": 3.2,
        "vr_cut": [0, 0, 0, 0],
        "hide_old_interior": False,
        "ecken": int(len(E_final)),
        "indizes": int(len(I_final)),
        "teile": teile_out,
        "lenkrad": {
            "pivot": [round(float(x), 4) for x in new_pivot],
            "tilt_deg": round(float(tilt_deg), 2),
            "faktor": float(fak),
        },
        "spiegel": sp_meta,
    }

    meta_out, b_out = bin_kompakt.packen(cj_out, E_final, I_final)
    meta_out.pop("schritt", None)
    assert len(b_out) == meta_out["indexAb"] + meta_out["indizes"] * 2
    _, E_chk, I_chk = bin_kompakt.lesen_aus(meta_out, b_out)
    assert np.array_equal(I_chk, I_final)
    assert np.max(np.abs(E_chk[:, :3] - E_final[:, :3])) <= max(meta_out["quant"]["pos"][3:]) * 0.51 + 1e-5

    with open(cb, "wb") as f:
        f.write(b_out)
    with open(cp, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_out, f, ensure_ascii=False, indent=1)

    return cabin_tris, wheel_tris, len(b_out) / 1024.0


def main():
    argv = sys.argv
    extra = argv[argv.index("--") + 1:] if "--" in argv else []
    only = None
    i = 0
    while i < len(extra):
        if extra[i] == "--only" and i + 1 < len(extra):
            only = set(extra[i + 1].split(","))
            i += 2
        else:
            i += 1

    cars = [c for c in WAVE_A_CARS if (only is None or c in only)]
    print(f"OmegaSim v2.0.32 Wave A VR Cockpits ({len(cars)} cars)...")
    for cid in cars:
        if cid == "formel26":
            c_tris, w_tris, kb = build_formel26()
        else:
            c_tris, w_tris, kb = build_gt3_car(cid, GT3_CONFIGS[cid])
        print(f"  [OK] {cid:12s} | cabin_tris={c_tris:6d} | wheel_tris={w_tris:5d} | total={c_tris+w_tris:6d} | cockpit.bin={kb:6.1f} KB")
    print("Wave A build complete.")


if __name__ == "__main__":
    main()
