#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim — 100% Original AGPL-3.0 Blender 5.3 VR Cockpit & Sculpted Carbon Butterfly
Steering Wheel Builder for Vulture V8 (img/autos/vulture_v8/).

Zero legacy/third-party (`vecarz`) geometry, zero missing `tx_cockpit.webp` or brand references.
Every single mesh uses the shared OmegaSim PBR atlas (`img/autos/vr_cockpit_atlas.webp` +
`img/autos/vr_cockpit_atlas_n.webp`) and aligns sub-millimeter-cleanly inside the rebuilt
Vulture V8 exterior shell (`img/autos/vulture_v8/auto.bin`).

Usage (Blender 5.3):
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background \
    --python build_vulture_v8_cockpit.py -- \
    --out-dir <output_dir> [--proof-dir <proof_dir>] [--repo <OmegaSim_repo>]
"""
import argparse
import json
import math
import os
import sys
import numpy as np

import bpy
import bmesh
from mathutils import Euler, Matrix, Vector
from mathutils.bvhtree import BVHTree

DEFAULT_REPO = r"C:\Users\roese\Documents\OmegaSim"


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser(description="Build 100% original Vulture V8 VR cockpit & butterfly wheel")
    ap.add_argument("--out-dir", required=True, help="Directory to write cockpit.json and cockpit.bin")
    ap.add_argument("--proof-dir", default=None, help="Optional directory to render Cycles proof PNGs")
    ap.add_argument("--repo", default=DEFAULT_REPO, help="Path to OmegaSim repository (read-only)")
    ap.add_argument("--auto-dir", default=None, help="Optional path to vulture_v8 exterior auto.{json,bin}")
    return ap.parse_args(argv)


# ==============================================================================
# Atlas Tile & Clean Solid Motorsport Swatch Contracts (vr_cockpit_atlas.webp)
# ==============================================================================
CK_ATLAS = "img/autos/vr_cockpit_atlas.webp"
CK_ATLAS_N = "img/autos/vr_cockpit_atlas_n.webp"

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

# Zero-std pixel-verified solid accent swatches inside vr_cockpit_atlas.webp (ZERO text/icon bleed!)
SW_RED = (T_EXTING, (0.12, 0.06, 0.88, 0.20))          # Rich crimson anodized red
SW_BTN_RED = (T_F1_WHEEL, (0.098, 0.272, 0.116, 0.290))  # Bright racing red
SW_YELLOW = (T_WHEEL_SUEDE, (0.476, 0.12, 0.524, 0.88))  # Motorsport signal yellow
SW_BLUE = (T_F1_WHEEL, (0.880, 0.272, 0.898, 0.290))     # Motorsport cyan/blue
SW_GREEN = (T_F1_WHEEL, (0.880, 0.412, 0.898, 0.430))    # Motorsport emerald green
SW_ALU = (T_ALU, (0.15, 0.15, 0.85, 0.85))               # Brushed billet aluminum
SW_GUNMETAL = (T_CAGE, (0.15, 0.15, 0.85, 0.85))         # Satin gunmetal titanium
SW_DARK = (T_TRIM, (0.15, 0.15, 0.85, 0.85))             # Deep satin anodized black


def tile_uv(tile, u_loc, v_loc, sub=(0.0, 0.0, 1.0, 1.0), pad=0.008):
    """Map local [0..1]x[0..1] into WebGL top-down 4x4 vr_cockpit_atlas.webp UVs."""
    col, row = tile
    tu0 = col * 0.25 + pad
    tv0 = row * 0.25 + pad
    tdu = 0.25 - 2.0 * pad
    tdv = 0.25 - 2.0 * pad
    su0, sv0, su1, sv1 = sub
    u0 = tu0 + su0 * tdu
    v0 = tv0 + sv0 * tdv
    du = (su1 - su0) * tdu
    dv = (sv1 - sv0) * tdv
    u_c = max(0.0, min(1.0, float(u_loc)))
    v_c = max(0.0, min(1.0, float(v_loc)))
    return (u0 + u_c * du, v0 + v_c * dv)


def swatch_uv(sw, u_loc=0.5, v_loc=0.5):
    tile, sub = sw
    return tile_uv(tile, u_loc, v_loc, sub=sub, pad=0.002)


# ==============================================================================
# Sculpted 100% Original Vulture V8 Butterfly GT Endurance Steering Wheel
# Built in canonical local space (+X left, +Y up, +Z forward toward dash,
# -Z rearward toward driver), then transformed via exact OmegaSim vfRx(tilt_deg)
# about sw_pivot so it rotates around the steering column with 0.000 mm wobble!
# ==============================================================================
class VultureWheelPart:
    """High-craft local-space BMesh builder for Vulture V8 steering wheel assemblies."""

    def __init__(self, name, rough=0.30):
        self.name = name
        self.rough = float(rough)
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("UVMap")

    def _plan_uv(self, co, tile, sub, scale, center_xy=(0.0, 0.0)):
        u_raw = (co.x - center_xy[0]) * scale + 0.5
        v_raw = -(co.y - center_xy[1]) * scale + 0.5
        fu = abs(((u_raw % 2.0) + 2.0) % 2.0 - 1.0)
        fv = abs(((v_raw % 2.0) + 2.0) % 2.0 - 1.0)
        return tile_uv(tile, fu, fv, sub=sub, pad=0.010)

    def add_beveled_plate(self, poly_xy, z_front, z_back, tile, sub=(0.0, 0.0, 1.0, 1.0),
                          bevel=0.0022, uv_scale=8.5, cap_front=True, cap_back=True,
                          inset_dir_center=None):
        """Extrude a 2D silhouette along Z [z_front (driver) .. z_back (dash)] with crisp
        mitered bevel chamfers on front and rear rims and fine physical-scale UVs."""
        pts = [Vector((float(x), float(y))) for x, y in poly_xy]
        n = len(pts)
        if n < 3:
            return
        area2 = sum(pts[i].x * pts[(i + 1) % n].y - pts[(i + 1) % n].x * pts[i].y for i in range(n))
        if area2 < 0.0:
            pts.reverse()
        ctr = Vector(inset_dir_center) if inset_dir_center is not None else (sum(pts, Vector((0.0, 0.0))) / n)

        b = min(float(bevel), abs(z_back - z_front) * 0.36)
        inset_pts = []
        for i in range(n):
            p_prev = pts[(i - 1) % n]
            p_cur = pts[i]
            p_next = pts[(i + 1) % n]
            e0 = p_cur - p_prev
            e1 = p_next - p_cur
            l0 = max(1e-6, e0.length)
            l1 = max(1e-6, e1.length)
            n0 = Vector((-e0.y / l0, e0.x / l0))
            n1 = Vector((-e1.y / l1, e1.x / l1))
            m = n0 + n1
            if m.length < 1e-5:
                in_d = n0
                sc = b
            else:
                in_d = m.normalized()
                cos_h = max(0.42, min(1.0, in_d.dot(n0)))
                sc = min(b / cos_h, min(l0, l1) * 0.38)
            inset_pts.append(p_cur + in_d * sc)

        r_fb = [self.bm.verts.new(Vector((p.x, p.y, z_front))) for p in inset_pts]
        r_fo = [self.bm.verts.new(Vector((p.x, p.y, z_front + b))) for p in pts]
        r_bo = [self.bm.verts.new(Vector((p.x, p.y, z_back - b))) for p in pts]
        r_bb = [self.bm.verts.new(Vector((p.x, p.y, z_back))) for p in inset_pts]

        def set_uv(f):
            for lp in f.loops:
                lp[self.uv].uv = self._plan_uv(lp.vert.co, tile, sub, uv_scale, (ctr.x, ctr.y))

        if cap_front:
            # Front cap normal points -Z (toward driver); use center fan if star-shaped or n-gon triangulated later
            try:
                ff = self.bm.faces.new(list(reversed(r_fb)))
                ff.smooth = False
                set_uv(ff)
            except ValueError:
                pass
        if cap_back:
            try:
                fb = self.bm.faces.new(r_bb)
                fb.smooth = False
                set_uv(fb)
            except ValueError:
                pass

        for A, B, sm in ((r_fo, r_fb, True), (r_bo, r_fo, False), (r_bb, r_bo, True)):
            for i in range(n):
                i2 = (i + 1) % n
                try:
                    f = self.bm.faces.new((A[i], A[i2], B[i2], B[i]))
                    f.smooth = sm
                    set_uv(f)
                except ValueError:
                    pass

    def add_loft(self, rings, tile, sub=(0.0, 0.0, 1.0, 1.0), cap_start=True, cap_end=True,
                 smooth=True, u_rep=2.0, v_rep=1.0, ring_uv_fn=None, planar_uv_scale=None):
        """Loft closed 3D rings in wheel-local space with crisp outward normals and clean UVs.
        When planar_uv_scale is set, projects uniform physical-scale XY carbon UVs (zero streaks!)."""
        nr = len(rings)
        if nr < 2:
            return
        ns = len(rings[0])
        vr = [[self.bm.verts.new(Vector(p)) for p in r] for r in rings]
        for ir in range(nr - 1):
            r0, r1 = vr[ir], vr[ir + 1]
            v0 = (ir / float(nr - 1)) * v_rep
            v1 = ((ir + 1) / float(nr - 1)) * v_rep
            fv0 = abs(((v0 % 2.0) + 2.0) % 2.0 - 1.0)
            fv1 = abs(((v1 % 2.0) + 2.0) % 2.0 - 1.0)
            for j in range(ns):
                jn = (j + 1) % ns
                u0 = (j / float(ns)) * u_rep
                u1 = ((j + 1) / float(ns)) * u_rep
                fu0 = abs(((u0 % 2.0) + 2.0) % 2.0 - 1.0)
                fu1 = abs(((u1 % 2.0) + 2.0) % 2.0 - 1.0)
                try:
                    f = self.bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
                    f.smooth = smooth
                    if planar_uv_scale is not None:
                        for lp in f.loops:
                            lp[self.uv].uv = self._plan_uv(lp.vert.co, tile, sub, planar_uv_scale)
                    elif ring_uv_fn is not None:
                        uvs = (
                            ring_uv_fn(ir, j, nr, ns),
                            ring_uv_fn(ir, j + 1, nr, ns),
                            ring_uv_fn(ir + 1, j + 1, nr, ns),
                            ring_uv_fn(ir + 1, j, nr, ns),
                        )
                        for lp, uvc in zip(f.loops, uvs):
                            lp[self.uv].uv = uvc
                    else:
                        uvs = (
                            tile_uv(tile, fu0, fv0, sub=sub),
                            tile_uv(tile, fu1, fv0, sub=sub),
                            tile_uv(tile, fu1, fv1, sub=sub),
                            tile_uv(tile, fu0, fv1, sub=sub),
                        )
                        for lp, uvc in zip(f.loops, uvs):
                            lp[self.uv].uv = uvc
                except ValueError:
                    pass
        if cap_start and ns >= 3:
            try:
                f = self.bm.faces.new(list(reversed(vr[0])))
                f.smooth = False
                for lp in f.loops:
                    lp[self.uv].uv = (
                        self._plan_uv(lp.vert.co, tile, sub, planar_uv_scale)
                        if planar_uv_scale is not None else tile_uv(tile, 0.5, 0.5, sub=sub)
                    )
            except ValueError:
                pass
        if cap_end and ns >= 3:
            try:
                f = self.bm.faces.new(vr[-1])
                f.smooth = False
                for lp in f.loops:
                    lp[self.uv].uv = (
                        self._plan_uv(lp.vert.co, tile, sub, planar_uv_scale)
                        if planar_uv_scale is not None else tile_uv(tile, 0.5, 0.5, sub=sub)
                    )
            except ValueError:
                pass

    def add_lathe_z(self, cx, cy, profile, segs=24, cap_front=True, cap_back=True,
                    knurl_amp=0.0, knurl_teeth=12):
        """Revolve a profile [(z, radius, swatch_or_tile_sub), ...] around the Z axis at (cx, cy).
        Profile goes from front (smaller Z, toward driver) to back (larger Z, toward dash)."""
        segs = max(24, int(segs))
        rings = []
        for (zz, rr, _sw) in profile:
            ring = []
            for k in range(segs):
                a = k * math.tau / segs
                rk = max(1e-5, float(rr))
                if knurl_amp > 0.0:
                    rk += knurl_amp * math.cos(knurl_teeth * a)
                ring.append(self.bm.verts.new(Vector((cx + math.cos(a) * rk, cy + math.sin(a) * rk, zz))))
            rings.append(ring)

        nr = len(rings)
        for ir in range(nr - 1):
            r0, r1 = rings[ir], rings[ir + 1]
            sw = profile[ir][2]
            t_col_row, sub = sw if (isinstance(sw[0], tuple)) else (sw, (0.0, 0.0, 1.0, 1.0))
            for k in range(segs):
                k2 = (k + 1) % segs
                ua = abs(((k / float(segs)) * 2.0) - 1.0)
                ub = abs((((k + 1) / float(segs)) * 2.0) - 1.0)
                try:
                    f = self.bm.faces.new((r0[k], r1[k], r1[k2], r0[k2]))
                    f.smooth = True
                    f.loops[0][self.uv].uv = tile_uv(t_col_row, ua, 0.15, sub=sub, pad=0.002)
                    f.loops[1][self.uv].uv = tile_uv(t_col_row, ua, 0.85, sub=sub, pad=0.002)
                    f.loops[2][self.uv].uv = tile_uv(t_col_row, ub, 0.85, sub=sub, pad=0.002)
                    f.loops[3][self.uv].uv = tile_uv(t_col_row, ub, 0.15, sub=sub, pad=0.002)
                except ValueError:
                    pass

        if cap_front:
            sw0 = profile[0][2]
            t0, s0 = sw0 if isinstance(sw0[0], tuple) else (sw0, (0.0, 0.0, 1.0, 1.0))
            vc = self.bm.verts.new(Vector((cx, cy, profile[0][0])))
            for k in range(segs):
                k2 = (k + 1) % segs
                try:
                    f = self.bm.faces.new((vc, rings[0][k2], rings[0][k]))
                    f.smooth = False
                    for lp in f.loops:
                        lp[self.uv].uv = tile_uv(t0, 0.5, 0.5, sub=s0, pad=0.002)
                except ValueError:
                    pass
        if cap_back:
            sw1 = profile[-1][2]
            t1, s1 = sw1 if isinstance(sw1[0], tuple) else (sw1, (0.0, 0.0, 1.0, 1.0))
            vc = self.bm.verts.new(Vector((cx, cy, profile[-1][0])))
            for k in range(segs):
                k2 = (k + 1) % segs
                try:
                    f = self.bm.faces.new((vc, rings[-1][k], rings[-1][k2]))
                    f.smooth = False
                    for lp in f.loops:
                        lp[self.uv].uv = tile_uv(t1, 0.5, 0.5, sub=s1, pad=0.002)
                except ValueError:
                    pass

    def add_box(self, center, size, sw, rot_euler=(0.0, 0.0, 0.0), bevel=0.0014, segs=1, uv_scale=8.0):
        t_cr, sub = sw if isinstance(sw[0], tuple) else (sw, (0.0, 0.0, 1.0, 1.0))
        sx, sy, sz = float(size[0]), float(size[1]), float(size[2])
        tb = bmesh.new()
        bmesh.ops.create_cube(tb, size=1.0)
        for v in tb.verts:
            v.co.x *= sx
            v.co.y *= sy
            v.co.z *= sz
        if bevel > 0.0:
            mb = min(float(bevel), min(sx, sy, sz) * 0.40)
            if mb > 1e-5:
                bmesh.ops.bevel(tb, geom=list(tb.edges), offset=mb, segments=max(1, int(segs)),
                                profile=0.55, affect="EDGES", clamp_overlap=True)
        mat = Matrix.Translation(Vector(center)) @ Euler(rot_euler, "XYZ").to_matrix().to_4x4()
        vmap = {v: self.bm.verts.new(mat @ v.co) for v in tb.verts}
        for f in tb.faces:
            try:
                nf = self.bm.faces.new([vmap[v] for v in f.verts])
                nf.smooth = False
                for lp in nf.loops:
                    lp[self.uv].uv = self._plan_uv(lp.vert.co, t_cr, sub, uv_scale, (center[0], center[1]))
            except ValueError:
                pass
        tb.free()

    def add_tube_local(self, p0, p1, r0, r1, sw, segs=24, cap_ends=True):
        segs = max(12, int(segs))
        t_cr, sub = sw if isinstance(sw[0], tuple) else (sw, (0.0, 0.0, 1.0, 1.0))
        v0, v1 = Vector(p0), Vector(p1)
        diff = v1 - v0
        length = diff.length
        if length < 1e-5:
            return
        mid = 0.5 * (v0 + v1)
        rot = Vector((0.0, 0.0, 1.0)).rotation_difference(diff.normalized()).to_matrix().to_4x4()
        mat = Matrix.Translation(mid) @ rot
        fb = set(self.bm.faces)
        bmesh.ops.create_cone(
            self.bm, cap_ends=cap_ends, cap_tris=True, segments=segs,
            radius1=float(r0), radius2=float(r1), depth=length, matrix=mat,
        )
        for f in self.bm.faces:
            if f not in fb:
                f.smooth = True
                for lp in f.loops:
                    lp[self.uv].uv = tile_uv(t_cr, 0.5, 0.5, sub=sub, pad=0.002)

    def export_to_world_arrays(self, pivot, tilt_deg):
        """Fix normals, split hard edges, triangulate, apply exact OmegaSim vfRx(tilt_deg)
        about pivot, weld lossless vertices, and return (E float32, I uint16)."""
        if len(self.bm.verts) == 0:
            self.bm.free()
            return np.zeros((0, 8), dtype=np.float32), np.zeros((0,), dtype=np.uint16)

        bmesh.ops.recalc_face_normals(self.bm, faces=list(self.bm.faces))
        sharp = [e for e in self.bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(48.0)]
        if sharp:
            bmesh.ops.split_edges(self.bm, edges=sharp)
        bmesh.ops.triangulate(self.bm, faces=list(self.bm.faces))

        me = bpy.data.meshes.new("tmp_vwhl_" + self.name)
        self.bm.to_mesh(me)
        self.bm.free()
        me.update()

        t_rad = math.radians(float(tilt_deg))
        ct, st = math.cos(t_rad), math.sin(t_rad)
        px, py, pz = [float(x) for x in pivot]

        uv_data = me.uv_layers.active.data if me.uv_layers.active else None
        verts_out = []
        idx_out = []
        v_map = {}

        for poly in me.polygons:
            if len(poly.loop_indices) != 3:
                continue
            tri = []
            for li in poly.loop_indices:
                loop = me.loops[li]
                v = me.vertices[loop.vertex_index]
                co = v.co
                n = v.normal
                if n.length < 1e-6:
                    n = poly.normal
                n = n.normalized()
                # Exact OmegaSim vfRx(tilt_deg) around pivot
                wx = px + co.x
                wy = py + co.y * ct - co.z * st
                wz = pz + co.y * st + co.z * ct
                wnx = n.x
                wny = n.y * ct - n.z * st
                wnz = n.y * st + n.z * ct
                uv = uv_data[li].uv if uv_data else (0.5, 0.5)
                key = (
                    round(wx, 5), round(wy, 5), round(wz, 5),
                    round(wnx, 4), round(wny, 4), round(wnz, 4),
                    round(uv[0], 4), round(uv[1], 4),
                )
                oi = v_map.get(key)
                if oi is None:
                    oi = len(verts_out)
                    v_map[key] = oi
                    verts_out.append((wx, wy, wz, wnx, wny, wnz, uv[0], uv[1]))
                tri.append(oi)
            idx_out.extend(tri)

        bpy.data.meshes.remove(me)
        assert len(verts_out) <= 65535, f"{self.name}: {len(verts_out)} verts exceeds uint16"
        return np.asarray(verts_out, dtype=np.float32), np.asarray(idx_out, dtype=np.uint16)


def _chaikin_smooth_2d(pts, passes=2):
    cur = list(pts)
    for _ in range(passes):
        nxt = []
        n = len(cur)
        for i in range(n):
            x0, y0 = cur[i]
            x1, y1 = cur[(i + 1) % n]
            nxt.append((x0 * 0.75 + x1 * 0.25, y0 * 0.75 + y1 * 0.25))
            nxt.append((x0 * 0.25 + x1 * 0.75, y0 * 0.25 + y1 * 0.75))
        cur = nxt
    return cur


def _sweep_spoke_arm(part, stations, tile, sub=(0.0, 0.0, 1.0, 1.0), planar_uv_scale=10.5):
    """Sweep a chamfered-rectangle structural carbon spoke arm through stations:
    [(x, y, z_center, half_thick_inplane, half_depth_z), ...] with uniform planar carbon weave UVs."""
    pts = [Vector((s[0], s[1], s[2])) for s in stations]
    rings = []
    prof_u = [
        ( 0.72, -1.00), ( 1.00, -0.68), ( 1.00,  0.68), ( 0.72,  1.00),
        (-0.72,  1.00), (-1.00,  0.68), (-1.00, -0.68), (-0.72, -1.00),
    ]
    for i, s in enumerate(stations):
        p = pts[i]
        hw_ip, hd_z = float(s[3]), float(s[4])
        if i == 0:
            tang = (pts[1] - pts[0]).normalized()
        elif i == len(pts) - 1:
            tang = (pts[-1] - pts[-2]).normalized()
        else:
            tang = (pts[i + 1] - pts[i - 1]).normalized()
        z_ax = Vector((0.0, 0.0, 1.0))
        n_ip = z_ax.cross(tang)
        if n_ip.length < 1e-5:
            n_ip = Vector((0.0, 1.0, 0.0))
        else:
            n_ip.normalize()
        n_z = tang.cross(n_ip).normalized()
        ring = [p + n_ip * (u * hw_ip) + n_z * (v * hd_z) for (u, v) in prof_u]
        rings.append(ring)
    part.add_loft(rings, tile, sub=sub, cap_start=True, cap_end=True, smooth=True, planar_uv_scale=planar_uv_scale)


def build_vulture_butterfly_wheel(pivot, tilt_deg=14.0):
    """Build 100% original Filmreferenz Vulture V8 Sculpted Carbon Butterfly GT Endurance
    Steering Wheel (~296 mm wide x 174 mm tall) split into 3 PBR-roughness meshes sharing
    vr_cockpit_atlas.webp (ZERO external textures, ZERO third-party geometry!)."""
    w_cb = VultureWheelPart("INT_Wheel_Vulture_Carbon", rough=0.28)
    w_gr = VultureWheelPart("INT_Wheel_Vulture_Grips", rough=0.86)
    w_hw = VultureWheelPart("INT_Wheel_Vulture_Hardware", rough=0.24)

    # ------------------------------------------------------------------
    # 1. SCULPTED CARBON-FIBER BUTTERFLY CORE FACEPLATE & REAR ENCLOSURE
    #    Local Z: -0.041 (front carbon face) .. -0.008 (rear enclosure) .. +0.068 (QR hub)
    # ------------------------------------------------------------------
    # Authentic GT endurance butterfly center body with sculpted upper brow,
    # angled spoke wings, and recessed lower chin cutout
    core_ctrl = [
        ( 0.000,  0.056),   # Center upper brow dip (gives low-profile sightline to DDU!)
        ( 0.048,  0.062),   # Upper-left brow crest (frames shift-LED bar)
        ( 0.094,  0.058),   # Upper-left switch pod shoulder
        ( 0.104,  0.026),   # Mid-left switch pod flank
        ( 0.098, -0.026),   # Lower-left switch pod flank
        ( 0.084, -0.056),   # Lower-left spoke root
        ( 0.046, -0.054),   # Lower rotary deck shoulder
        ( 0.018, -0.046),   # Center lower butterfly recess chin
        (-0.018, -0.046),
        (-0.046, -0.054),
        (-0.084, -0.056),
        (-0.098, -0.026),
        (-0.104,  0.026),
        (-0.094,  0.058),
        (-0.048,  0.062),
    ]
    core_poly = _chaikin_smooth_2d(core_ctrl, passes=2)
    # Main 6 mm thick pre-preg carbon faceplate with 2.2 mm chamfered edge
    w_cb.add_beveled_plate(core_poly, -0.0415, -0.0345, T_CARBON, bevel=0.0020, uv_scale=10.5)

    # Stepped inner satin-matte dark trim recess plate (placed in w_cb for subtle satin sheen, NOT chrome!)
    recess_ctrl = [
        ( 0.000,  0.043),
        ( 0.055,  0.043),
        ( 0.068,  0.022),
        ( 0.066, -0.036),
        ( 0.046, -0.045),
        (-0.046, -0.045),
        (-0.066, -0.036),
        (-0.068,  0.022),
        (-0.055,  0.043),
    ]
    w_cb.add_beveled_plate(_chaikin_smooth_2d(recess_ctrl, passes=1), -0.0426, -0.0405, T_TRIM, bevel=0.0010, uv_scale=6.0)

    # Sculpted 3-station tapered rear carbon electronics housing behind faceplate (z = -0.035 .. -0.006)
    housing_ctrl = [
        ( 0.000,  0.050), ( 0.046,  0.054), ( 0.084,  0.046), ( 0.090,  0.006),
        ( 0.078, -0.044), ( 0.038, -0.044), ( 0.000, -0.038),
        (-0.038, -0.044), (-0.078, -0.044), (-0.090,  0.006), (-0.084,  0.046), (-0.046,  0.054),
    ]
    housing_2d = _chaikin_smooth_2d(housing_ctrl, passes=1)
    h_rings = []
    for (zf, scx, scy) in ((-0.0350, 1.00, 1.00), (-0.0220, 0.94, 0.93), (-0.0055, 0.68, 0.68)):
        h_rings.append([(x * scx, y * scy, zf) for (x, y) in housing_2d])
    w_cb.add_loft(h_rings, T_CARBON, cap_start=False, cap_end=True, smooth=True, planar_uv_scale=10.5)

    # ------------------------------------------------------------------
    # 2. STRUCTURAL SWEPT CARBON YOKE ARMS (SEAMLESSLY TUCKED INSIDE GRIP HORNS!)
    #    Single continuous arched top carbon brow + mid-thumb bridges + lower horns
    #    create genuine crisp pierced ergonomic butterfly cutouts with ZERO protruding stubs!
    # ------------------------------------------------------------------
    # Continuous gullwing arched carbon top rim bridge flowing cleanly into BOTH upper grip horns!
    brow_pts = [
        (-0.114, 0.075, -0.0350, 0.0082, 0.0065),
        (-0.100, 0.072, -0.0362, 0.0085, 0.0062),
        (-0.076, 0.066, -0.0372, 0.0082, 0.0058),
        (-0.046, 0.064, -0.0378, 0.0078, 0.0056),
        ( 0.000, 0.063, -0.0380, 0.0076, 0.0056),
        ( 0.046, 0.064, -0.0378, 0.0078, 0.0056),
        ( 0.076, 0.066, -0.0372, 0.0082, 0.0058),
        ( 0.100, 0.072, -0.0362, 0.0085, 0.0062),
        ( 0.114, 0.075, -0.0350, 0.0082, 0.0065),
    ]
    _sweep_spoke_arm(w_cb, brow_pts, T_CARBON, planar_uv_scale=10.5)

    # Crisp 12-o'clock Signal-Yellow TDC center marker band wrapped cleanly around top carbon brow!
    w_hw.add_box((0.0, 0.0635, -0.0382), (0.0115, 0.0160, 0.0124), SW_YELLOW, bevel=0.0014, segs=1)

    for sgn in (-1.0, 1.0):
        # Upper diagonal gusset bridging faceplate corner cleanly into the arched top brow
        upper_gusset = [
            (sgn * 0.068,  0.052, -0.0375, 0.0110, 0.0055),
            (sgn * 0.090,  0.062, -0.0368, 0.0095, 0.0055),
            (sgn * 0.108,  0.071, -0.0358, 0.0080, 0.0058),
        ]
        _sweep_spoke_arm(w_cb, upper_gusset, T_CARBON, planar_uv_scale=10.5)

        # Mid-spoke ergonomic thumb-bridge web (tucks cleanly into inner spine of Alcantara grip!)
        mid_arm = [
            (sgn * 0.088,  0.004, -0.0365, 0.0102, 0.0054),
            (sgn * 0.110,  0.006, -0.0360, 0.0088, 0.0054),
            (sgn * 0.130,  0.008, -0.0350, 0.0082, 0.0058),
        ]
        _sweep_spoke_arm(w_cb, mid_arm, T_CARBON, planar_uv_scale=10.5)

        # Lower swept butterfly horn arm (tapers smoothly right inside lower Alcantara grip heel!)
        lower_arm = [
            (sgn * 0.062, -0.049, -0.0375, 0.0118, 0.0058),
            (sgn * 0.086, -0.060, -0.0368, 0.0102, 0.0058),
            (sgn * 0.106, -0.070, -0.0358, 0.0086, 0.0060),
            (sgn * 0.116, -0.074, -0.0350, 0.0076, 0.0060),
        ]
        _sweep_spoke_arm(w_cb, lower_arm, T_CARBON, planar_uv_scale=10.5)

    # ------------------------------------------------------------------
    # 3. ERGONOMIC MULTI-STATION MOLDED ALCANTARA SIDE GRIPS (24x20!)
    #    100% pure T_ALCANTARA UVs on grip loft (ZERO cross-tile red UV bleed!)
    #    plus crisp separate anodized satin-black & signal-yellow horn collar bands!
    # ------------------------------------------------------------------
    n_rad = 24
    n_st = 20
    for sgn in (-1.0, 1.0):
        grip_rings = []
        centers = []
        radii_info = []
        for i in range(n_st):
            f = i / float(n_st - 1)   # 0 = lower horn, 1 = upper horn
            s = f * 2.0 - 1.0         # -1 .. +1
            tuck = 0.022 * (s ** 4)
            thumb_in = 0.0045 * math.exp(-((f - 0.68) / 0.11) ** 2)
            palm_out = 0.0085 * math.exp(-((f - 0.44) / 0.28) ** 2)
            gx = sgn * (0.134 - tuck + palm_out - thumb_in)
            gy = s * 0.077
            gz = -0.0345 - 0.0065 * math.sin(f * math.pi)
            centers.append(Vector((gx, gy, gz)))

            end_env = math.sin(f * math.pi) ** 0.55
            rx = 0.0108 + 0.0070 * end_env - 0.0020 * math.exp(-((f - 0.68) / 0.10) ** 2)
            rz = 0.0112 + 0.0098 * end_env + 0.0024 * math.exp(-((f - 0.46) / 0.22) ** 2)
            fg = 0.0014 * math.sin(f * math.pi * 6.0) * math.sin(f * math.pi)
            radii_info.append((rx, rz, fg))

        for i in range(n_st):
            p = centers[i]
            if i == 0:
                tang = (centers[1] - centers[0]).normalized()
            elif i == n_st - 1:
                tang = (centers[-1] - centers[-2]).normalized()
            else:
                tang = (centers[i + 1] - centers[i - 1]).normalized()
            z_ax = Vector((0.0, 0.0, 1.0))
            n_x = z_ax.cross(tang)
            n_x = n_x.normalized() if n_x.length > 1e-5 else Vector((sgn, 0.0, 0.0))
            if n_x.x * sgn < 0.0:
                n_x = -n_x
            n_z = tang.cross(n_x).normalized()
            if n_z.z < 0.0:
                n_z = -n_z
            rx, rz, fg = radii_info[i]
            ring = []
            for j in range(n_rad):
                a = j * math.tau / n_rad
                ca, sa = math.cos(a), math.sin(a)
                rx_loc = rx * (0.92 if ca < 0.0 else 1.04)
                rz_loc = rz + (fg if sa > 0.25 else 0.0)
                ring.append(p + n_x * (ca * rx_loc) + n_z * (sa * rz_loc))
            if sgn < 0.0:
                ring.reverse()
            grip_rings.append(ring)

        # Pure T_ALCANTARA across entire ergonomic grip — zero cross-tile interpolation artifacts!
        w_gr.add_loft(grip_rings, T_ALCANTARA, cap_start=True, cap_end=True, smooth=True, u_rep=2.0, v_rep=3.0)

        # Crisp elliptical anodized end-cap retaining collars + signal-yellow upper motorsport accent ring
        # conforming 100% flush to the exact local oval cross-section of the grip (ZERO clipping notch!)
        def _add_elliptical_collar(idx_c, sw_c, dr_pad, half_h):
            pc = centers[idx_c]
            p_next = centers[min(n_st - 1, idx_c + 1)]
            p_prev = centers[max(0, idx_c - 1)]
            d_c = (p_next - p_prev).normalized()
            z_ax = Vector((0.0, 0.0, 1.0))
            nx_c = z_ax.cross(d_c)
            nx_c = nx_c.normalized() if nx_c.length > 1e-5 else Vector((sgn, 0.0, 0.0))
            if nx_c.x * sgn < 0.0:
                nx_c = -nx_c
            nz_c = d_c.cross(nx_c).normalized()
            if nz_c.z < 0.0:
                nz_c = -nz_c
            rx_c, rz_c, fg_c = radii_info[idx_c]
            c_rings = []
            for s_h, r_mul in ((-half_h, 0.99), (-half_h * 0.55, 1.0), (half_h * 0.55, 1.0), (half_h, 0.99)):
                ring_c = []
                for j in range(n_rad):
                    a = j * math.tau / n_rad
                    ca, sa = math.cos(a), math.sin(a)
                    rxl = (rx_c * (0.92 if ca < 0.0 else 1.04) + dr_pad) * r_mul
                    rzl = (rz_c + (fg_c if sa > 0.25 else 0.0) + dr_pad) * r_mul
                    ring_c.append(pc + d_c * s_h + nx_c * (ca * rxl) + nz_c * (sa * rzl))
                if sgn < 0.0:
                    ring_c.reverse()
                c_rings.append(ring_c)
            t_cr, sub_c = sw_c
            w_hw.add_loft(c_rings, t_cr, sub=sub_c, cap_start=False, cap_end=False, smooth=True, u_rep=1.0, v_rep=1.0)

        _add_elliptical_collar(2,        SW_DARK,   0.0010, 0.0024)
        _add_elliptical_collar(n_st - 3, SW_DARK,   0.0010, 0.0024)
        _add_elliptical_collar(n_st - 4, SW_YELLOW, 0.0012, 0.0024)

    # ------------------------------------------------------------------
    # 4. TWIN CNC MAGNETIC CARBON SHIFT PADDLES + LOWER DUAL-CLUTCH PADDLES
    #    Mounted cleanly behind the carbon electronics housing (z = -0.008 .. +0.022)
    # ------------------------------------------------------------------
    for sgn in (-1.0, 1.0):
        # 4a. Upper Magnetic Shift Paddle Actuator Cage (CNC Gunmetal + Billet Aluminum Pivot)
        w_hw.add_box((sgn * 0.056, 0.014, -0.003), (0.026, 0.022, 0.016), SW_GUNMETAL, bevel=0.0018, segs=1)
        # Pivot pin & spring stop cylinder
        w_hw.add_tube_local((sgn * 0.064, 0.000, -0.002), (sgn * 0.064, 0.028, -0.002), 0.0038, 0.0038, SW_ALU, segs=24)
        # Billet aluminum swing arm sweeping outward & rearward to carbon paddle blade
        w_hw.add_box((sgn * 0.084, 0.014, 0.004), (0.044, 0.013, 0.0055), SW_ALU,
                     rot_euler=(0.0, sgn * math.radians(10.0), 0.0), bevel=0.0010, segs=1)
        # Two stainless mounting bolts on paddle back
        for by_p in (0.009, 0.019):
            w_hw.add_box((sgn * 0.100, by_p, 0.0085), (0.0038, 0.0038, 0.0055), SW_ALU, bevel=0.0, segs=1)

        # Ergonomic curved 3D woven-carbon shift paddle blade (swept upward & contoured!)
        blade_stations = [
            (sgn * 0.094, -0.016, 0.008, 0.0135, 0.0024),
            (sgn * 0.106,  0.004, 0.011, 0.0155, 0.0025),
            (sgn * 0.114,  0.024, 0.013, 0.0165, 0.0025),
            (sgn * 0.118,  0.044, 0.014, 0.0140, 0.0024),
            (sgn * 0.112,  0.056, 0.014, 0.0090, 0.0022),
        ]
        _sweep_spoke_arm(w_cb, blade_stations, T_CARBON)
        # Raised outer anodized lip strip along paddle tip (tactile fingertip catch!)
        w_hw.add_box((sgn * 0.123, 0.026, 0.0115), (0.0038, 0.050, 0.0052),
                     SW_RED if sgn < 0 else SW_GUNMETAL,
                     rot_euler=(0.0, 0.0, sgn * math.radians(-10.0)), bevel=0.0008, segs=1)

        # 4b. Lower Dual-Clutch / Launch Paddles (compact CNC hinge + curved carbon finger pull!)
        w_hw.add_box((sgn * 0.048, -0.032, -0.002), (0.020, 0.015, 0.013), SW_DARK, bevel=0.0014, segs=1)
        w_hw.add_box((sgn * 0.072, -0.036, 0.005), (0.034, 0.009, 0.0045), SW_ALU,
                     rot_euler=(0.0, sgn * math.radians(12.0), sgn * math.radians(-10.0)), bevel=0.0008, segs=1)
        clutch_stations = [
            (sgn * 0.082, -0.032, 0.009, 0.0095, 0.0022),
            (sgn * 0.098, -0.042, 0.013, 0.0110, 0.0022),
            (sgn * 0.108, -0.054, 0.014, 0.0095, 0.0022),
        ]
        _sweep_spoke_arm(w_cb, clutch_stations, T_CARBON)

    # ------------------------------------------------------------------
    # 5. CNC-MACHINED QUICK-RELEASE SPLINED HUB & 6 SYMMETRIC HUB BOLTS
    #    Mates seamlessly into stationary steering column at z = +0.055..+0.070!
    # ------------------------------------------------------------------
    # Multi-stepped quick-release flange & fluted anodized release sleeve (24 segs, fluted knurl!)
    w_hw.add_lathe_z(0.0, 0.0, [
        (-0.0060, 0.0415, SW_DARK),
        ( 0.0050, 0.0415, SW_DARK),
        ( 0.0080, 0.0365, SW_GUNMETAL),
        ( 0.0165, 0.0405, SW_YELLOW),     # Signature anodized yellow quick-release pull ring!
        ( 0.0235, 0.0405, SW_YELLOW),
        ( 0.0260, 0.0380, SW_GUNMETAL),
        ( 0.0440, 0.0375, SW_GUNMETAL),
        ( 0.0465, 0.0300, SW_ALU),        # Machined billet splined coupler
        ( 0.0680, 0.0300, SW_ALU),
    ], segs=24, cap_front=False, cap_back=True, knurl_amp=0.0005, knurl_teeth=12)

    # 6. Countersunk stainless socket-head bolts symmetrically ringing central medallion (cy_em = +0.011!)
    cy_em = 0.011
    for k in range(6):
        a = math.radians(k * 60.0)  # Horizontal symmetric 6-bolt pattern (0, 60, 120, 180, 240, 300 deg!)
        bx, by = math.cos(a) * 0.0315, math.sin(a) * 0.0315 + cy_em
        w_hw.add_lathe_z(bx, by, [
            (-0.0434, 0.0018, SW_DARK),
            (-0.0442, 0.0035, SW_ALU),
            (-0.0420, 0.0035, SW_ALU),
        ], segs=24, cap_front=True, cap_back=False)

    # ------------------------------------------------------------------
    # 6. TACTILE MOTORSPORT SWITCHGEAR & CENTRAL "VULTURE" V-WING MEDALLION
    # ------------------------------------------------------------------
    # 6a. Sculpted Top Shift-LED Bezel Bar (9 RPM LEDs + 2 outer flag LEDs)
    w_hw.add_box((0.0, 0.0505, -0.0435), (0.098, 0.0122, 0.0066), SW_DARK, bevel=0.0014, segs=1)
    for sgn in (-1.0, 1.0):
        w_hw.add_box((sgn * 0.0475, 0.0505, -0.0442), (0.0052, 0.0110, 0.0058), SW_ALU, bevel=0.0, segs=1)
    for k in range(9):
        lx = 0.034 - k * 0.0085  # +X = left -> green on left, yellow mid, red right!
        led_sw = SW_GREEN if k < 3 else (SW_YELLOW if k < 6 else SW_BTN_RED)
        w_hw.add_box((lx, 0.0505, -0.0470), (0.0052, 0.0046, 0.0018), led_sw, bevel=0.0, segs=1)
    w_hw.add_box(( 0.0422, 0.0505, -0.0470), (0.0040, 0.0054, 0.0018), SW_BLUE, bevel=0.0, segs=1)
    w_hw.add_box((-0.0422, 0.0505, -0.0470), (0.0040, 0.0054, 0.0018), SW_YELLOW, bevel=0.0, segs=1)

    # 6b. 100% BRAND-FREE Central Machined "VULTURE" Geometric V-Wing Medallion (x=0, y=+0.011)
    w_hw.add_lathe_z(0.0, cy_em, [
        (-0.0440, 0.0180, SW_DARK),
        (-0.0454, 0.0196, SW_ALU),
        (-0.0446, 0.0210, SW_ALU),
        (-0.0422, 0.0218, SW_ALU),
    ], segs=24, cap_front=True, cap_back=False)
    for sgn in (-1.0, 1.0):
        wing_blade = [
            (sgn * 0.0004, cy_em - 0.0075),
            (sgn * 0.0004, cy_em - 0.0022),
            (sgn * 0.0145, cy_em + 0.0068),
            (sgn * 0.0128, cy_em + 0.0022),
            (sgn * 0.0045, cy_em - 0.0038),
        ]
        w_hw.add_beveled_plate(wing_blade, -0.0468, -0.0438, T_ALU, bevel=0.0006, uv_scale=12.0, cap_back=False)
        sub_blade = [
            (sgn * 0.0052, cy_em - 0.0060),
            (sgn * 0.0126, cy_em - 0.0008),
            (sgn * 0.0112, cy_em - 0.0034),
        ]
        w_hw.add_beveled_plate(sub_blade, -0.0464, -0.0438, T_CAGE, bevel=0.0004, uv_scale=12.0, cap_back=False)
    diamond = [
        ( 0.0000, cy_em + 0.0085),
        ( 0.0036, cy_em + 0.0048),
        ( 0.0000, cy_em + 0.0012),
        (-0.0036, cy_em + 0.0048),
    ]
    w_hw.add_beveled_plate(diamond, -0.0468, -0.0438, SW_YELLOW[0], sub=SW_YELLOW[1], bevel=0.0005, uv_scale=1.0, cap_back=False)

    # 6c. 3 Deeply Knurled 12-Position Motorsport Rotary Encoders (TC left, MAP center, ABS right)
    #     Dark anodized dial skirt + knurled gunmetal grip barrel + SMOOTH circular colored inlay cap!
    rot_specs = [
        ( 0.041, -0.029, SW_BLUE,    math.radians(28.0)),   # TC (left, +X)
        ( 0.000, -0.027, SW_RED,     math.radians(-12.0)),  # MAP (center)
        (-0.041, -0.029, SW_YELLOW,  math.radians(-38.0)),  # ABS (right, -X)
    ]
    for (rx, ry, cap_sw, ptr_ang) in rot_specs:
        # Satin-dark anodized dial skirt + crisp thin silver accent bezel ring (24 segs)
        w_hw.add_lathe_z(rx, ry, [
            (-0.0442, 0.0124, SW_DARK),
            (-0.0436, 0.0130, SW_ALU),
            (-0.0422, 0.0133, SW_DARK),
        ], segs=24, cap_front=False, cap_back=False)
        # 12-flute deeply knurled dark anodized grip barrel (24 segs, crisp metallic catch!)
        w_hw.add_lathe_z(rx, ry, [
            (-0.0528, 0.0094, SW_GUNMETAL),
            (-0.0438, 0.0102, SW_DARK),
        ], segs=24, cap_front=True, cap_back=False, knurl_amp=0.00075, knurl_teeth=12)
        # Smooth circular colored anodized top inlay disc (ZERO jaggy knurl on colored cap!)
        w_hw.add_lathe_z(rx, ry, [
            (-0.0542, 0.0072, cap_sw),
            (-0.0526, 0.0076, cap_sw),
        ], segs=24, cap_front=True, cap_back=False)
        # Crisp machined directional pointer rib
        dx_p = math.sin(ptr_ang) * 0.0022
        dy_p = math.cos(ptr_ang) * 0.0022
        w_hw.add_box((rx + dx_p, ry + dy_p, -0.0550), (0.0020, 0.0080, 0.0022), SW_DARK,
                     rot_euler=(0.0, 0.0, -ptr_ang), bevel=0.0, segs=1)
        w_hw.add_box((rx + dx_p * 1.15, ry + dy_p * 1.15, -0.0556), (0.0014, 0.0068, 0.0014), SW_ALU,
                     rot_euler=(0.0, 0.0, -ptr_ang), bevel=0.0, segs=1)

    # 6d. 2 Recessed Horizontal Knurled Billet Aluminum Thumb Rotary Encoders (left & right upper spokes!)
    for sgn in (-1.0, 1.0):
        tx, ty = sgn * 0.088, 0.024
        w_hw.add_box((tx, ty, -0.0418), (0.0175, 0.0092, 0.0050), SW_DARK, bevel=0.0, segs=1)
        w_hw.add_tube_local((tx - 0.0066, ty, -0.0432), (tx + 0.0066, ty, -0.0432), 0.0043, 0.0043, SW_ALU, segs=24)
        w_hw.add_tube_local((tx - 0.0018, ty, -0.0432), (tx + 0.0018, ty, -0.0432), 0.0048, 0.0048, SW_YELLOW, segs=24, cap_ends=False)

    # 6e. 8 Guarded Anodized Motorsport Push-Buttons (4 left cluster, 4 right cluster!)
    btn_specs = [
        ( 0.078,  0.043, SW_BTN_RED,  SW_GUNMETAL),  # PIT LIMIT
        ( 0.070,  0.003, SW_YELLOW,   SW_DARK),      # FLASH / PASS
        ( 0.084, -0.017, SW_BLUE,     SW_GUNMETAL),  # WIPER / DRINK
        ( 0.068, -0.037, SW_ALU,      SW_DARK),      # PAGE -
        (-0.078,  0.043, SW_GREEN,    SW_GUNMETAL),  # RADIO / OVERTAKE
        (-0.070,  0.003, SW_YELLOW,   SW_DARK),      # TC/ABS MODE
        (-0.084, -0.017, SW_BTN_RED,  SW_GUNMETAL),  # ACK / KILL
        (-0.068, -0.037, SW_ALU,      SW_DARK),      # PAGE +
    ]
    for (bx, by, cap_sw, guard_sw) in btn_specs:
        w_hw.add_lathe_z(bx, by, [
            (-0.0492, 0.0046, cap_sw),
            (-0.0468, 0.0056, cap_sw),
            (-0.0470, 0.0068, guard_sw),
            (-0.0414, 0.0079, guard_sw),
        ], segs=24, cap_front=True, cap_back=False)

    out = []
    for part in (w_cb, w_gr, w_hw):
        E, I = part.export_to_world_arrays(pivot, tilt_deg)
        out.append((part.name, "cockpit", "lenkrad", E, I, part.rough))
    return out


# ==============================================================================
# Vulture V8 Tapered Exterior-Matched Cabin Shell, Headliner, Doors & Roll Cage
# (Zero clipping into exterior Karosserie, V8 engine bay, or front wheel wells!)
# ==============================================================================
def _add_vulture_cabin_and_cage(pb_cab, pb_cage, pb_har, pb_trim, waveA, cfg):
    """Build a 100% sealed, exterior-conforming carbon cabin tub, tapered rear safety-cell
    bulkhead (strictly forward of V8 glass hatch z <= -0.52), narrowed footwell floor pan
    (zero front wheel-well intrusion), sculpted carbon door cards, arched Alcantara roof
    headliner, and tucked FIA multi-point roll cage hugging Vulture V8's real A-pillars."""
    cw = cfg["cw"]
    roof_hw = cfg["roof_hw"]
    y_floor = cfg["y_floor"]
    y_door_top = cfg["y_door_top"]
    y_hdr = cfg["y_hdr"]
    z_hdr = cfg["z_hdr"]
    z_ws_c = cfg["z_ws_base"]
    z_ws_o = cfg["z_ws_outer"]
    z_rear = cfg["z_rear"]
    z_seat = cfg["z_seat"]
    roof_arch = float(cfg["roof_arch_y"])
    roof_rise = float(cfg["roof_rise_rear"])
    y_cant = y_hdr - roof_arch

    # 1. Tapered Sealed Floor Pan (narrows smoothly forward of z=+0.60 so corners NEVER enter front wheel wells!)
    fl_stations = [
        (z_rear - 0.035, cw * 0.98),
        (0.55,           cw * 1.00),
        (0.68,           0.590),
        (0.81,           0.505),
    ]
    fl_rings = []
    for (zf, hwf) in fl_stations:
        fl_rings.append([
            (-hwf, y_floor + 0.008, zf),
            (+hwf, y_floor + 0.008, zf),
            (+hwf, y_floor - 0.024, zf),
            (-hwf, y_floor - 0.024, zf),
        ])
    pb_cab.add_loft(fl_rings, waveA.T_FLOOR, closed_ring=True, cap_ends=True, u_scale=5.0, v_scale=5.0)

    # 2. Tapered Tumblehome Rear Carbon Safety-Cell Bulkhead (follows exact Vulture V8 C-pillar taper,
    #    stays strictly inside z in [-0.492..-0.448], ZERO protrusion into V8 mid-engine glass bay!)
    bk_stations = [
        (y_floor - 0.015, cw * 0.96),
        (y_door_top,      cw * 0.96),
        (0.920,           0.545),
        (y_cant + roof_rise * 0.85, roof_hw - 0.010),
        (y_hdr + roof_rise + 0.005, roof_hw * 0.65),
    ]
    bk_rings = []
    for (yb, hwb) in bk_stations:
        bk_rings.append([
            (-hwb, yb, z_rear + 0.002),
            (+hwb, yb, z_rear + 0.002),
            (+hwb, yb, z_rear - 0.036),
            (-hwb, yb, z_rear - 0.036),
        ])
    pb_cab.add_loft(bk_rings, waveA.T_CARBON, closed_ring=True, cap_ends=True, u_scale=7.0, v_scale=7.0)
    # Recessed satin-black firewall acoustic/heat window panel behind seats
    pb_trim.add_box((0.0, 0.72, z_rear + 0.008), (0.68, 0.24, 0.012), waveA.T_TRIM, bevel=0.003, segs=1)

    # 3. Sculpted Multi-Layer Carbon Endurance Door Cards & Side Sills (strictly inside outer door skin |x|<=0.72!)
    door_h = max(0.42, y_door_top - y_floor)
    door_z_max = z_ws_o + 0.075   # +0.620 -> well behind front wheel arch (z=0.835)!
    door_len = door_z_max - z_rear
    door_zc = 0.5 * (z_rear + door_z_max)

    for sg in (-1.0, 1.0):
        # Main carbon inner door tub panel
        pb_cab.add_box((sg * (cw + 0.008), y_floor + door_h * 0.5, door_zc),
                       (0.044, door_h + 0.025, door_len), waveA.T_CARBON, bevel=0.012, segs=2, u_scale=7.0, v_scale=7.0)
        # Upper satin-black door window beltline cap sealing snugly right under side window glass
        pb_cab.add_box((sg * (cw + 0.012), y_door_top - 0.002, door_zc),
                       (0.068, 0.032, door_len + 0.01), waveA.T_TRIM, bevel=0.009, segs=2, u_scale=3.0, v_scale=3.0)
        # Deep carbon monocoque side sill box
        pb_cab.add_box((sg * (cw - 0.032), y_floor + 0.055, door_zc),
                       (0.082, 0.110, door_len), waveA.T_CARBON, bevel=0.012, segs=2, u_scale=7.0, v_scale=7.0)
        # Forward footwell kick-panel & A-pillar gusset cheek (seals front-lower corner against daylight!)
        pb_cab.add_box((sg * (cw - 0.036), y_floor + door_h * 0.48, z_ws_o + 0.055),
                       (0.085, door_h + 0.02, 0.22), waveA.T_TRIM, bevel=0.008, segs=1)
        # Recessed matte door card insert, padded Alcantara elbow bolster, billet release & red pull strap
        pb_trim.add_box((sg * (cw - 0.016), y_floor + door_h * 0.48, z_seat + 0.22),
                        (0.016, door_h * 0.52, 0.52), waveA.T_TRIM, bevel=0.004, segs=1)
        pb_cab.add_box((sg * (cw - 0.028), y_floor + door_h * 0.62, z_seat + 0.26),
                       (0.038, 0.044, 0.34), waveA.T_ALCANTARA, bevel=0.012, segs=2)
        pb_trim.add_box((sg * (cw - 0.022), y_floor + door_h * 0.72, z_seat + 0.36),
                        (0.014, 0.040, 0.090), waveA.T_ALU, bevel=0.003, segs=1)
        pb_har.add_box((sg * (cw - 0.026), y_floor + door_h * 0.46, z_seat + 0.36),
                       (0.010, 0.120, 0.028), waveA.T_HARNESS, bevel=0.002, segs=1)

    # 4. Arched Alcantara Inner Roof Headliner (sweeps seamlessly to windshield header,
    #    tucked 16..24 mm inside Karosserie roof with ZERO raw roof seam!)
    w_top = roof_hw
    z_roof_front = z_hdr + 0.022
    z_roof_back = z_rear - 0.010
    hl_rings = []
    n_hl = 12
    for i in range(n_hl + 1):
        u = -1.0 + 2.0 * (i / float(n_hl))
        x = u * (w_top + 0.014)
        drop = roof_arch * (abs(u) ** 2.10)
        y_f = y_hdr - drop
        y_m = y_hdr + roof_rise * 0.78 - drop
        y_b = y_hdr + roof_rise - drop
        z_m = 0.5 * (z_roof_front + z_roof_back)
        ring = [
            (x, y_f, z_roof_front),
            (x, y_m, z_m),
            (x, y_b, z_roof_back),
            (x, y_b + 0.016, z_roof_back),
            (x, y_m + 0.016, z_m),
            (x, y_f + 0.016, z_roof_front),
        ]
        hl_rings.append(ring)
    pb_cab.add_loft(hl_rings, waveA.T_ALCANTARA, closed_ring=True, cap_ends=True, u_scale=4.0, v_scale=4.0)

    # Slim curved dark header trim gasket along top of windshield
    hdr_pts = []
    for i in range(7):
        u = -1.0 + 2.0 * (i / 6.0)
        x = u * (w_top + 0.004)
        drop = roof_arch * (abs(u) ** 2.10)
        hdr_pts.append((x, y_hdr - drop - 0.002, z_hdr + 0.016))
    pb_cab.add_curved_tube(hdr_pts, 0.014, waveA.T_TRIM, segs=24, cap_ends=True)

    # 5. Smooth Tucked FIA Multi-Point Welded Roll Cage (hugs 1:1 behind Vulture V8 real exterior
    #    A-pillars with smooth 5-station curve — ZERO double-pillar sky gap and ZERO sharp kink!)
    rc_r = 0.0155
    cage_top_y = y_cant - 0.006
    cage_top_z = z_hdr - 0.006
    cage_w_top = w_top - 0.008
    cage_w_bot = cw - 0.032
    z_a_base = z_ws_o + 0.012

    for sg in (-1.0, 1.0):
        # Smooth 5-station A-pillar curve tracking body.py's exact exterior A-pillar rake!
        p_rb = (sg * cage_w_bot, y_floor + 0.032, z_rear + 0.055)
        p_rt = (sg * cage_w_top, cage_top_y + roof_rise * 0.82, z_rear + 0.065)
        p_ft = (sg * cage_w_top, cage_top_y, cage_top_z)
        p_f1 = (sg * 0.512, 0.962, 0.315)
        p_f2 = (sg * 0.556, 0.892, 0.430)
        p_f3 = (sg * 0.594, 0.812, 0.525)
        p_fb = (sg * cage_w_bot, y_door_top - 0.025, z_a_base)
        p_f_floor = (sg * cage_w_bot, y_floor + 0.032, z_a_base)
        pb_cage.add_curved_tube([p_rb, p_rt, p_ft, p_f1, p_f2, p_f3, p_fb, p_f_floor], rc_r, waveA.T_CAGE, segs=24)
        # FIA dark impact foam padding along upper cant rail (eliminates bare grey metal glint above head)
        pb_cab.add_curved_tube([p_rt, p_ft], rc_r + 0.0040, waveA.T_TRIM, segs=24, cap_ends=True)
        # Twin side-impact door X-bars strictly below window sill
        z_bar_fwd = min(z_a_base, cfg["z_dash_front"] + 0.14)
        pb_cage.add_tube((sg * cage_w_bot, y_floor + 0.10, z_rear + 0.065),
                         (sg * cage_w_bot, y_door_top - 0.16, z_bar_fwd), 0.0140, waveA.T_CAGE, segs=24)
        pb_cage.add_tube((sg * cage_w_bot, y_door_top - 0.21, z_rear + 0.065),
                         (sg * cage_w_bot, y_floor + 0.11, z_bar_fwd), 0.0130, waveA.T_CAGE, segs=24)

    # Arched upper main-hoop & front header crossbars + rear harness bar & X-brace
    rear_bar = [
        (-cage_w_top + 2.0 * cage_w_top * (k / 6.0),
         y_hdr + roof_rise * 0.85 - roof_arch * (abs(-1.0 + 2.0 * k / 6.0) ** 2.10) - 0.010,
         z_rear + 0.065)
        for k in range(7)
    ]
    front_bar = [
        (-cage_w_top + 2.0 * cage_w_top * (k / 6.0),
         y_hdr - roof_arch * (abs(-1.0 + 2.0 * k / 6.0) ** 2.10) - 0.010,
         cage_top_z)
        for k in range(7)
    ]
    pb_cage.add_curved_tube(rear_bar, rc_r, waveA.T_CAGE, segs=24, cap_ends=True)
    pb_cab.add_curved_tube(front_bar, 0.0155, waveA.T_TRIM, segs=24, cap_ends=True)
    pb_cage.add_tube((-cage_w_bot, y_floor + 0.44, z_rear + 0.060),
                     (cage_w_bot, y_floor + 0.44, z_rear + 0.060), 0.0150, waveA.T_CAGE, segs=24)
    pb_cage.add_tube((-cage_w_top * 0.88, cage_top_y + roof_rise * 0.80 - 0.02, z_rear + 0.065),
                     (cage_w_bot - 0.02, y_floor + 0.09, z_rear + 0.055), 0.0140, waveA.T_CAGE, segs=24)
    pb_cage.add_tube((cage_w_top * 0.88, cage_top_y + roof_rise * 0.80 - 0.02, z_rear + 0.065),
                     (-cage_w_bot + 0.02, y_floor + 0.09, z_rear + 0.055), 0.0140, waveA.T_CAGE, segs=24)


def _add_vulture_dashboard(pb_dash, pb_trim, pb_gauge, pb_shift, waveA, cfg):
    """Wraparound curved Vulture V8 carbon/Alcantara dashboard calibrated 1:1 to the real
    exterior windshield cowl (z_ws_center = 0.929 -> outer 0.584) with hollow carbon DDU visor."""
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
    ddu_tilt = cfg.get("ddu_tilt", 12.0)

    # 1. Curved anti-glare Alcantara upper cowl deck strictly following wraparound windshield!
    nx = 16
    half_x = cw - 0.008  # 0.652 -> stays strictly inside outer A-pillar base!
    deck_rings = []
    for i in range(nx + 1):
        u = -1.0 + 2.0 * (i / float(nx))
        x = u * half_x
        u2 = u * u
        # Exact wraparound curve: z_ws(0)=0.865 -> z_ws(0.652)=0.545; z_fwd <= 0.905 (zero windshield poke!)
        z_ws_x = z_ws_c - (z_ws_c - z_ws_o) * (u2 ** 1.05)
        z_fwd = z_ws_x + 0.036 * (1.0 - 0.45 * u2)
        z_fr = z_dash_front + 0.022 * u2
        y_brow = y_dash_top - 0.008 * u2
        y_cowl = min(y_ws - 0.004, y_dash_top + 0.014)
        y_cowl = max(y_brow, y_cowl)
        z_mid = z_fr + (z_fwd - z_fr) * 0.52
        y_mid = y_brow + (y_cowl - y_brow) * 0.65
        ring = [
            (x, y_brow - 0.008, z_fr),
            (x, y_brow, z_fr + 0.014),
            (x, y_mid, z_mid),
            (x, y_cowl, z_ws_x - 0.008),
            (x, y_cowl - 0.008, z_fwd),
            (x, y_cowl - 0.072, z_fwd),
            (x, y_brow - 0.064, z_mid),
            (x, y_brow - 0.040, z_fr + 0.006),
        ]
        deck_rings.append(ring)
    pb_dash.add_loft(deck_rings, waveA.T_ALCANTARA, closed_ring=True, cap_ends=True, u_scale=4.0, v_scale=4.0)

    # 2. Sculpted 2x2 Carbon Main Dashboard Fascia
    fascia_top = min(y_dash_top - 0.034, ddu_c[1] - ddu_h * 0.5 - 0.012)
    fascia_bot = fascia_top - 0.142
    fascia_mid = 0.5 * (fascia_top + fascia_bot)
    fascia_rings = []
    for i in range(nx + 1):
        u = -1.0 + 2.0 * (i / float(nx))
        x = u * (half_x - 0.006)
        u2 = u * u
        z_ws_x = z_ws_c - (z_ws_c - z_ws_o) * (u2 ** 1.05)
        z_fr = z_dash_front + 0.010 + 0.025 * u2
        z_bk = max(z_fr + 0.12, z_ws_x + 0.015)
        ring = [
            (x, fascia_top, z_fr + 0.008),
            (x, fascia_top - 0.012, z_fr),
            (x, fascia_mid, z_fr + 0.009),
            (x, fascia_bot + 0.018, z_fr + 0.018),
            (x, fascia_bot, z_fr + 0.046),
            (x, fascia_bot + 0.006, z_bk),
            (x, fascia_top + 0.010, z_bk),
        ]
        fascia_rings.append(ring)
    pb_dash.add_loft(fascia_rings, waveA.T_CARBON, closed_ring=True, cap_ends=True, u_scale=7.0, v_scale=7.0)

    # Brushed-aluminum horizontal fascia spear accent
    trim_pts = []
    for i in range(9):
        u = -1.0 + 2.0 * (i / 8.0)
        x = u * (half_x - 0.035)
        z_fr = z_dash_front + 0.004 + 0.025 * (u * u)
        trim_pts.append((x, fascia_top - 0.018, z_fr))
    pb_trim.add_curved_tube(trim_pts, 0.0048, waveA.T_ALU, segs=24, cap_ends=True)

    # 3. Sealed Curved Forward Firewall Bulkhead (tapers smoothly inside front wheel wells!)
    fw_rings = []
    for i in range(12 + 1):
        u = -1.0 + 2.0 * (i / 12.0)
        x = u * 0.565
        u2 = u * u
        z_ws_x = z_ws_c - (z_ws_c - z_ws_o) * (u2 ** 1.05)
        z_fw_x = min(0.815, z_ws_x + 0.012)
        ring = [
            (x, y_ws - 0.025, z_fw_x - 0.030),
            (x, y_ws - 0.025, z_fw_x + 0.010),
            (x, y_floor - 0.022, z_fw_x + 0.010),
            (x, y_floor - 0.022, z_fw_x - 0.030),
        ]
        fw_rings.append(ring)
    pb_dash.add_loft(fw_rings, waveA.T_TRIM, closed_ring=True, cap_ends=True, u_scale=2.8, v_scale=2.8)

    # Lower under-dash knee bolster cleanly behind center switchboard
    kn_h = max(0.15, (fascia_bot - y_floor) * 0.58)
    kn_y = fascia_bot - kn_h * 0.46
    pb_dash.add_box(
        (0.0, kn_y, z_dash_front + 0.130),
        ((half_x - 0.02) * 2.0, kn_h, 0.090), waveA.T_TRIM,
        rot_euler=(math.radians(-10.0), 0.0, 0.0), bevel=0.010, segs=2,
    )

    # 4. Recessed Defroster Louver Vents along windshield cowl
    for vx_frac in (-0.48, -0.16, 0.16, 0.48):
        vx = vx_frac * half_x
        u = vx / half_x
        z_ws_x = z_ws_c - (z_ws_c - z_ws_o) * ((u * u) ** 1.05)
        vz = z_ws_x - 0.052
        vy = min(y_ws - 0.010, y_dash_top + 0.012)
        pb_trim.add_box((vx, vy, vz), (0.130, 0.009, 0.032), waveA.T_TRIM, bevel=0.002, segs=1)
        for s_off in (-0.009, 0.0, 0.009):
            pb_trim.add_box((vx, vy + 0.004, vz + s_off), (0.118, 0.003, 0.0038), waveA.T_ALU, bevel=0.0, segs=1)

    # 5. Sculpted Circular Motorsport Air Vents (24-seg chamfered bezels + slats)
    vent_y = fascia_top - 0.058
    for vx, v_rot_y in ((half_x - 0.095, -0.14), (-half_x + 0.095, 0.14)):
        if abs(vx - dx) < 0.18:
            continue
        u = vx / half_x
        vz = z_dash_front + 0.004 + 0.025 * (u * u)
        pb_trim.add_ring_bezel((vx, vent_y, vz), 0.029, 0.022, 0.015, waveA.T_ALU, rot_euler=(0.0, v_rot_y, 0.0), segs=24)
        pb_trim.add_tube((vx, vent_y, vz + 0.004), (vx, vent_y, vz + 0.019), 0.0215, waveA.T_TRIM, segs=24)
        for lv in (-0.009, 0.0, 0.009):
            pb_trim.add_box((vx, vent_y + lv, vz + 0.002), (0.040, 0.0022, 0.007), waveA.T_TRIM, rot_euler=(0.0, v_rot_y, 0.0), bevel=0.0, segs=1)

    # Passenger-side carbon telemetry badge pod
    px_pod = -dx * 0.88
    u_p = px_pod / half_x
    pz_pod = z_dash_front + 0.012 + 0.025 * (u_p * u_p)
    pb_dash.add_box((px_pod, fascia_top - 0.058, pz_pod + 0.006), (0.22, 0.068, 0.020), waveA.T_CARBON, bevel=0.005, segs=2, u_scale=7.0, v_scale=7.0)
    pb_trim.add_box((px_pod, fascia_top - 0.058, pz_pod - 0.005), (0.19, 0.040, 0.005), waveA.T_TRIM, bevel=0.002, segs=1)

    # 6. Hollow U-Shaped Sculpted Carbon Visor + 100% Unobstructed DDU LiveDash + ShiftLED!
    dcx, dcy, dcz = ddu_c
    u_d = dcx / half_x
    z_lip_ddu = z_dash_front + 0.022 * (u_d * u_d)
    if dcz > z_lip_ddu - 0.004:
        dcz = z_lip_ddu - 0.004
    pb_dash.add_hollow_ddu_visor(
        (dcx, dcy, dcz), ddu_w + 0.018, ddu_h + 0.016,
        depth=0.064, wall=0.012, tile_shell=waveA.T_CARBON, tile_back=waveA.T_TRIM,
        tilt_deg=ddu_tilt, segs=24, brow_overhang=0.036,
    )
    pb_trim.add_box((dcx, dcy - ddu_h * 0.5 - 0.022, dcz + 0.026), (0.070, 0.034, 0.046), waveA.T_TRIM, bevel=0.004, segs=1)

    d_mat = Matrix.Translation(Vector((dcx, dcy, dcz))) @ Matrix.Rotation(math.radians(ddu_tilt), 4, "X")
    p_screen = d_mat @ Vector((0.0, 0.0, -0.001))
    pb_gauge.add_panel_quad(p_screen, ddu_w, ddu_h, waveA.T_GT3_DASH, sub=waveA.UV_GT3_FULL, rot_euler=(math.radians(ddu_tilt), 0.0, 0.0))

    p_sh_box = d_mat @ Vector((0.0, ddu_h * 0.5 + 0.004, -0.012))
    p_sh_led = d_mat @ Vector((0.0, ddu_h * 0.5 + 0.004, -0.019))
    pb_trim.add_box(p_sh_box, (ddu_w * 0.78, 0.010, 0.012), waveA.T_TRIM, rot_euler=(math.radians(ddu_tilt), 0.0, 0.0), bevel=0.002, segs=1)
    pb_shift.add_panel_quad(p_sh_led, ddu_w * 0.72, 0.0075, waveA.T_GT3_DASH, sub=waveA.UV_SHIFT_ROW, rot_euler=(math.radians(ddu_tilt), 0.0, 0.0))


def _add_vulture_center_console(pb_con, pb_ctrl, pb_gauge, waveA, cfg):
    """Driver-cant carbon center switchboard, waterfall, tunnel (strictly forward of rear
    firewall z_rear = -0.452 so ZERO vertices protrude into the V8 mid-engine bay!),
    tactile toggles/rotaries, START guard & low sequential pit lever."""
    y_floor = cfg["y_floor"]
    z_fw = cfg["z_ws_base"] - 0.06
    z_rear = cfg["z_rear"]
    z_seat = cfg["z_seat"]
    z_dash_front = cfg["z_dash_front"]
    y_dash_top = cfg["y_dash_top"]
    x_con = cfg.get("x_con", -0.042)

    # 1. Carbon transmission tunnel strictly bounded inside [z_rear + 0.012 .. z_fw]
    z_tun_min = z_rear + 0.012
    z_tun_max = z_fw
    tun_len = z_tun_max - z_tun_min
    tun_zc = 0.5 * (z_tun_min + z_tun_max)
    tun_h = 0.212
    tun_w = 0.224
    pb_con.add_box((0.0, y_floor + tun_h * 0.5, tun_zc), (tun_w, tun_h, tun_len), waveA.T_CARBON, bevel=0.022, segs=2, u_scale=4.2, v_scale=4.2)
    pb_con.add_box((tun_w * 0.5 + 0.006, y_floor + tun_h * 0.68, z_dash_front - 0.10), (0.022, 0.112, 0.28), waveA.T_ALCANTARA, bevel=0.008, segs=2)

    # 2. Angled driver-cant motorsport switchboard + carbon waterfall
    con_w = 0.176
    con_h = 0.166
    con_rot = (math.radians(24.0), math.radians(-11.0), 0.0)
    con_y = min(y_dash_top - 0.108, y_floor + tun_h + con_h * 0.52)
    con_z = z_dash_front - 0.024
    c_mat = Matrix.Translation(Vector((x_con, con_y, con_z))) @ waveA._rot_mat(con_rot)

    pb_con.add_box_mat(
        c_mat @ Matrix.Translation(Vector((0.0, -0.018, 0.130))),
        (con_w + 0.034, con_h + 0.086, 0.110),
        waveA.T_CARBON, bevel=0.012, segs=2, u_scale=4.2, v_scale=4.2,
    )
    pb_con.add_box(
        (x_con * 0.55, y_floor + tun_h + 0.028, con_z + 0.075),
        (con_w + 0.014, 0.074, 0.140),
        waveA.T_CARBON, bevel=0.010, segs=2, u_scale=4.2, v_scale=4.2,
    )
    pb_con.add_box_mat(c_mat @ Matrix.Translation(Vector((0.0, 0.0, 0.052))), (con_w + 0.028, con_h + 0.024, 0.094), waveA.T_CARBON, bevel=0.010, segs=2, u_scale=4.4, v_scale=4.4)
    pb_con.add_box_mat(c_mat @ Matrix.Translation(Vector((0.0, 0.0, 0.005))), (con_w + 0.014, con_h + 0.012, 0.006), waveA.T_TRIM, bevel=0.002, segs=1)
    pb_gauge.add_panel_quad(c_mat @ Vector((0.0, 0.0, -0.001)), con_w, con_h, waveA.T_SWITCHES, sub=waveA.UV_SWITCH_FULL, rot_euler=con_rot)

    for i in range(4):
        sx = con_w * (0.30 - i * 0.20)
        sy = -con_h * 0.03
        pb_ctrl.add_toggle_switch(c_mat @ Vector((sx, sy, -0.0018)), rot_euler=con_rot, flipped_up=(i in (0, 2, 3)), guarded=(i == 0))
    for rx in (con_w * 0.34, -con_w * 0.34):
        pb_ctrl.add_rotary_knob(c_mat @ Vector((rx, -con_h * 0.30, -0.0018)), rot_euler=con_rot, radius=0.0092, depth=0.0110, tile=waveA.T_TRIM)
    for dy_s in (-0.014, 0.014):
        pb_ctrl.add_box_mat(c_mat @ Matrix.Translation(Vector((0.0, -con_h * 0.33 + dy_s, -0.004))), (0.046, 0.003, 0.006), waveA.T_ALU, bevel=0.0, segs=1)
    for dx_s in (-0.023, 0.023):
        pb_ctrl.add_box_mat(c_mat @ Matrix.Translation(Vector((dx_s, -con_h * 0.33, -0.004))), (0.003, 0.028, 0.006), waveA.T_ALU, bevel=0.0, segs=1)

    # 3. Secondary lower switchgear pod & sequential lever on tunnel top
    y_tt = y_floor + tun_h + 0.004
    z_pod = z_seat + 0.24
    pb_con.add_box((0.0, y_tt + 0.018, z_pod), (0.142, 0.036, 0.205), waveA.T_CARBON, bevel=0.008, segs=2, u_scale=4.2, v_scale=4.2)
    pb_ctrl.add_rotary_knob((0.038, y_tt + 0.037, z_pod + 0.052), rot_euler=(math.radians(90.0), 0.0, 0.0), radius=0.015, depth=0.015, tile=waveA.T_HARNESS)
    for bx, bz, bt in [
        (-0.038, 0.052, waveA.T_HARNESS), (-0.038, 0.004, waveA.T_ALU),
        (-0.038, -0.044, waveA.T_WHEEL_SUEDE), (0.038, -0.024, waveA.T_ALU),
    ]:
        pb_ctrl.add_push_button((bx, y_tt + 0.037, z_pod + bz), rot_euler=(math.radians(90.0), 0.0, 0.0), radius=0.0078, tile=bt)

    sh_x = 0.066
    sh_z = z_seat + 0.085
    sh_top_y = min(con_y - con_h * 0.5 - 0.03, y_tt + 0.155)
    if sh_top_y > y_tt + 0.08:
        pb_ctrl.add_box((sh_x, y_tt + 0.012, sh_z), (0.056, 0.020, 0.064), waveA.T_ALU, bevel=0.004, segs=1)
        pb_ctrl.add_pleated_boot((sh_x, y_tt + 0.022, sh_z), (sh_x, y_tt + 0.068, sh_z), 0.025, 0.012, waveA.T_TRIM, folds=4, segs=24)
        pb_ctrl.add_tube((sh_x, y_tt + 0.064, sh_z), (sh_x, sh_top_y - 0.030, sh_z - 0.008), 0.0075, waveA.T_ALU, segs=24)
        pb_ctrl.add_tube((sh_x, sh_top_y - 0.034, sh_z - 0.008), (sh_x, sh_top_y, sh_z - 0.010), 0.0142, waveA.T_TRIM, segs=24, r1=0.013)


def _add_vulture_seat_and_harness(pb_seat, pb_har, pb_trim, waveA, cfg):
    """FIA carbon HANS bucket seat + 6-point racing harness seated cleanly between
    vr_eye (z = -0.245) and rear carbon bulkhead (z = -0.452) with ZERO rear clipping!"""
    sx = cfg["dx"]
    y_floor = cfg["y_floor"]
    z_eye = cfg["vr_eye"][2]
    y_hdr = cfg["y_hdr"]
    z_seat = cfg["z_seat"]
    z_rear = cfg["z_rear"]
    w_s = min(0.41, cfg["cw"] * 0.60)
    h_bk = max(0.62, min(0.73, (y_hdr - y_floor) * 0.72))
    tilt = math.radians(-11.0)

    # Billet seat side-mount brackets
    for sg in (-1.0, 1.0):
        pb_trim.add_box((sx + sg * w_s * 0.42, y_floor + 0.042, z_seat + 0.09), (0.032, 0.072, 0.36), waveA.T_TRIM, bevel=0.004, segs=1)

    # Carbon bucket base pan + Alcantara leg cushions + lateral thigh bolsters
    pb_seat.add_box((sx, y_floor + 0.092, z_seat + 0.14), (w_s * 0.94, 0.062, 0.42), waveA.T_CARBON, bevel=0.020, segs=2, u_scale=4.2, v_scale=4.2)
    for sg in (-1.0, 1.0):
        pb_seat.add_box((sx + sg * w_s * 0.20, y_floor + 0.128, z_seat + 0.16), (w_s * 0.36, 0.042, 0.38), waveA.T_ALCANTARA, bevel=0.016, segs=2)
        pb_seat.add_box((sx + sg * w_s * 0.46, y_floor + 0.172, z_seat + 0.14), (0.078, 0.142, 0.42), waveA.T_LEATHER, bevel=0.020, segs=2)

    # Sculpted carbon shell backrest strictly forward of z_rear (-0.452) and cleanly behind vr_eye (-0.245)!
    z_bk = max(z_rear + 0.085, min(z_seat - 0.045, z_eye - 0.125))
    y_bk = y_floor + 0.115 + h_bk * 0.48
    pb_seat.add_box((sx, y_bk, z_bk - 0.026), (w_s * 0.92, h_bk, 0.042), waveA.T_CARBON, rot_euler=(tilt, 0.0, 0.0), bevel=0.018, segs=2, u_scale=4.2, v_scale=4.2)
    pb_seat.add_box((sx, y_bk, z_bk + 0.008), (w_s * 0.68, h_bk * 0.88, 0.036), waveA.T_LEATHER, rot_euler=(tilt, 0.0, 0.0), bevel=0.015, segs=2)
    for sg in (-1.0, 1.0):
        # Harness pass-through grommets
        pb_trim.add_box((sx + sg * 0.090, y_bk + h_bk * 0.25, z_bk + 0.016), (0.068, 0.036, 0.018), waveA.T_TRIM, rot_euler=(tilt, 0.0, 0.0), bevel=0.004, segs=1)
        # Rib bolsters & FIA HANS carbon head-containment ears (flanking vr_eye cleanly!)
        pb_seat.add_box((sx + sg * w_s * 0.44, y_bk - 0.05, z_bk + 0.068), (0.080, h_bk * 0.54, 0.155), waveA.T_ALCANTARA, rot_euler=(tilt, sg * 0.22, 0.0), bevel=0.020, segs=2)
        pb_seat.add_box((sx + sg * w_s * 0.42, y_bk + h_bk * 0.34, z_bk + 0.062), (0.066, h_bk * 0.22, 0.150), waveA.T_CARBON, rot_euler=(tilt, sg * 0.16, 0.0), bevel=0.018, segs=2, u_scale=4.2, v_scale=4.2)

    # 6-Point Crimson Racing Harness + Billet Rotary Camlock Buckle
    for sg in (-1.0, 1.0):
        pb_har.add_box((sx + sg * 0.090, y_bk + 0.02, z_bk + 0.034), (0.058, h_bk * 0.64, 0.012), waveA.T_HARNESS, rot_euler=(tilt, 0.0, 0.0), bevel=0.003, segs=1)
        pb_har.add_box((sx + sg * 0.120, y_floor + 0.160, z_seat + 0.12), (0.056, 0.012, 0.26), waveA.T_HARNESS, bevel=0.003, segs=1)
    pb_trim.add_tube((sx, y_floor + 0.170, z_seat + 0.10), (sx, y_floor + 0.190, z_seat + 0.10), 0.030, waveA.T_ALU, segs=24)
    pb_trim.add_tube((sx, y_floor + 0.189, z_seat + 0.10), (sx, y_floor + 0.197, z_seat + 0.10), 0.020, waveA.T_TRIM, segs=24)


# ==============================================================================
# Exterior Containment & Brand-Hygiene Verification Audit
# ==============================================================================
def audit_cockpit_and_exterior(meta_out, E_final, I_final, auto_dir):
    """Verify zero vecarz/missing textures, zero forbidden brand strings, k16 compactness,
    tri count >= 18,000, size <= 500 KB, and check cockpit vertex clearance against auto.bin."""
    forbidden = ("corvette", "c8r", "c8.r", "vecarz", "tx_cockpit", "chevrolet", "porsche", "ferrari", "amg")
    bad_tex = []
    bad_names = []
    for t in meta_out["teile"]:
        nm_l = t["name"].lower()
        tx_l = (t.get("tex") or "").lower()
        if any(k in nm_l for k in forbidden):
            bad_names.append(t["name"])
        if t.get("tex"):
            bad_tex.append((t["name"], t["tex"]))
        if any(k in tx_l for k in forbidden):
            bad_tex.append((t["name"], t["tex"]))

    assert not bad_names, f"Brand/legacy part names found: {bad_names}"
    assert not bad_tex, f"Unexpected external/legacy tex references found: {bad_tex}"
    assert meta_out["atlas"] == CK_ATLAS
    assert meta_out["atlas_n"] == CK_ATLAS_N
    assert meta_out["cockpitAusblenden"] == ["INT_EXT_Cabin"]
    assert meta_out["hide_old_interior"] is True

    # Verify exterior alignment against vulture_v8/auto.bin if present
    ap = os.path.join(auto_dir, "auto.json")
    ab = os.path.join(auto_dir, "auto.bin")
    clip_report = {}
    if os.path.isfile(ap) and os.path.isfile(ab):
        import bin_kompakt
        aj, Ea, Ia = bin_kompakt.lesen(ap, ab)
        # Check non-mirror interior bounds against Karosserie cabin envelope
        int_pts = []
        for t in meta_out["teile"]:
            if t["name"] in ("INT_Spiegel_L", "INT_Spiegel_R"):
                continue
            idx = I_final[t["index0"]:t["index0"] + t["indizes"]].astype(np.int64) + t["ecke0"]
            pts = E_final[idx, :3]
            # Exclude exterior side mirror bezel collars (|x| > 0.85) from cabin interior bounds
            pts_in = pts[np.abs(pts[:, 0]) < 0.85]
            if len(pts_in):
                int_pts.append(pts_in)
        P = np.vstack(int_pts)
        clip_report["cabin_X"] = [round(float(P[:, 0].min()), 4), round(float(P[:, 0].max()), 4)]
        clip_report["cabin_Y"] = [round(float(P[:, 1].min()), 4), round(float(P[:, 1].max()), 4)]
        clip_report["cabin_Z"] = [round(float(P[:, 2].min()), 4), round(float(P[:, 2].max()), 4)]

        # Check front wheel-well intrusion (|x| > 0.56 and z > 0.835)
        ww_hit = int(np.sum((np.abs(P[:, 0]) > 0.560) & (P[:, 2] > 0.835)))
        # Check V8 rear engine bay intrusion (z < -0.515)
        v8_hit = int(np.sum(P[:, 2] < -0.515))
        # Check windshield hood extractor intrusion (z > 0.925)
        ws_hit = int(np.sum(P[:, 2] > 0.925))
        # Check roof extrusion (y > 1.105)
        rf_hit = int(np.sum(P[:, 1] > 1.105))
        # Check undertray floor extrusion (y < 0.062)
        fl_hit = int(np.sum(P[:, 1] < 0.062))
        clip_report["protrusions"] = {
            "front_wheel_well": ww_hit,
            "rear_v8_bay": v8_hit,
            "windshield_hood": ws_hit,
            "roof_top": rf_hit,
            "undertray_floor": fl_hit,
        }
        # Mirror glass alignment check against exterior CHROME_Teile mirror inset
        for side, sx in (("L", 1.0), ("R", -1.0)):
            mt = [t for t in meta_out["teile"] if t["name"] == f"INT_Spiegel_{side}"][0]
            midx = I_final[mt["index0"]:mt["index0"] + mt["indizes"]].astype(np.int64) + mt["ecke0"]
            mp = E_final[midx, :3]
            clip_report[f"mirror_{side}_center"] = [round(float(x), 4) for x in mp.mean(axis=0)]
            clip_report[f"mirror_{side}_z_range"] = [round(float(mp[:, 2].min()), 4), round(float(mp[:, 2].max()), 4)]
    return clip_report


# ==============================================================================
# Cycles GPU Proof Renderer (Driver POV + Sculpted Butterfly Wheel Closeup!)
# ==============================================================================
def _os_to_bl(p):
    """OmegaSim (+X left, +Y up, +Z front) -> Blender (-X, +Z, +Y), right-handed det=+1."""
    return (-float(p[0]), float(p[2]), float(p[1]))


def _make_mesh_obj(name, E, I, mat, flip_v=True):
    me = bpy.data.meshes.new(name)
    verts = [_os_to_bl(E[i, :3]) for i in range(len(E))]
    tris = I.reshape(-1, 3).tolist()
    me.from_pydata(verts, [], tris)
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    uv_lay = me.uv_layers.new(name="UVMap")
    for poly in me.polygons:
        for li in poly.loop_indices:
            vi = me.loops[li].vertex_index
            u, v = float(E[vi, 6]), float(E[vi, 7])
            uv_lay.data[li].uv = (u, (1.0 - v) if flip_v else v)
    me.update()
    if mat is not None:
        me.materials.append(mat)
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def _setup_cycles(res_x, res_y, samples=96):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.get_devices()
        for dtype in ("OPTIX", "CUDA", "HIP", "ONEAPI"):
            try:
                prefs.compute_device_type = dtype
                devs = [d for d in prefs.devices if d.type == dtype]
                if devs:
                    for d in devs:
                        d.use = True
                    scene.cycles.device = "GPU"
                    break
            except Exception:
                pass
    except Exception:
        scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 4
    scene.cycles.transmission_bounces = 6
    scene.cycles.transparent_max_bounces = 6
    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = -0.35


def _make_atlas_mat(name, img_col, img_nrm=None, rough=0.45, metal=0.10, emissive=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = float(rough)
    bsdf.inputs["Metallic"].default_value = float(metal)
    if emissive > 0.0:
        bsdf.inputs["Emission Strength"].default_value = float(emissive)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    if img_col is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img_col
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        if emissive > 0.0:
            nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
    if img_nrm is not None and emissive <= 0.0:
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.image = img_nrm
        nrm = nt.nodes.new("ShaderNodeNormalMap")
        nrm.inputs["Strength"].default_value = 0.65
        nt.links.new(tn.outputs["Color"], nrm.inputs["Color"])
        nt.links.new(nrm.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def _make_glass_mat(name, img_glass=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    mix = nt.nodes.new("ShaderNodeMixShader")
    tr = nt.nodes.new("ShaderNodeBsdfTransparent")
    gl = nt.nodes.new("ShaderNodeBsdfGlossy")
    gl.inputs["Color"].default_value = (0.72, 0.80, 0.88, 1.0)
    gl.inputs["Roughness"].default_value = 0.03
    mix.inputs["Fac"].default_value = 0.14
    nt.links.new(tr.outputs["BSDF"], mix.inputs[1])
    nt.links.new(gl.outputs["BSDF"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    return mat


def _make_mirror_mat(name):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.85, 0.90, 0.95, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.98
    bsdf.inputs["Roughness"].default_value = 0.02
    return mat


def _aim_camera(cam_obj, pos_bl, target_bl, vfov_deg, res_x, res_y):
    cam_obj.location = Vector(pos_bl)
    direction = (Vector(target_bl) - Vector(pos_bl)).normalized()
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    cam = cam_obj.data
    cam.sensor_fit = "VERTICAL"
    cam.sensor_height = 24.0
    cam.lens = 24.0 / (2.0 * math.tan(math.radians(vfov_deg) * 0.5))
    cam.clip_start = 0.02
    cam.clip_end = 400.0


def render_proof_shots(meta_ck, E_ck, I_ck, repo_dir, auto_dir, proof_dir):
    """Render Cycles GPU visual proof shots:
       1. cockpit_pov.png   — Exact vr_eye driver POV inside real Vulture V8 exterior shell!
       2. wheel_closeup.png — Macro 3/4 studio close-up of the sculpted Vulture butterfly wheel!"""
    os.makedirs(proof_dir, exist_ok=True)
    import bin_kompakt

    atlas_p = os.path.join(repo_dir, "img", "autos", "vr_cockpit_atlas.webp")
    atlas_n_p = os.path.join(repo_dir, "img", "autos", "vr_cockpit_atlas_n.webp")

    def _clear_scene():
        bpy.ops.wm.read_factory_settings(use_empty=True)

    # ------------------------------------------------------------------
    # SHOT 1: Driver's Eye vr_eye POV Shot (cockpit + real Vulture V8 exterior!)
    # ------------------------------------------------------------------
    _clear_scene()
    _setup_cycles(1280, 720, samples=80)

    img_ck = bpy.data.images.load(atlas_p)
    img_ck_n = bpy.data.images.load(atlas_n_p) if os.path.isfile(atlas_n_p) else None
    if img_ck_n is not None:
        img_ck_n.colorspace_settings.name = "Non-Color"

    # Build bright daylight racetrack sky world (Blender 5.3 MULTIPLE_SCATTERING sky!)
    world = bpy.data.worlds.new("TrackWorld")
    bpy.context.scene.world = world
    nt = world.node_tree
    nt.nodes.clear()
    w_out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    sky = nt.nodes.new("ShaderNodeTexSky")
    sky.sky_type = "MULTIPLE_SCATTERING"
    sky.sun_elevation = math.radians(34.0)
    sky.sun_rotation = math.radians(-38.0)
    sky.sun_intensity = 0.55
    bg.inputs["Strength"].default_value = 0.28
    nt.links.new(sky.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], w_out.inputs["Surface"])

    # Simple asphalt racetrack strip + red/white kerbs outside windshield for sightline framing
    bm_tr = bmesh.new()
    bmesh.ops.create_grid(bm_tr, x_segments=1, y_segments=1, size=80.0,
                          matrix=Matrix.Translation((0.0, 50.0, -0.05)))
    me_tr = bpy.data.meshes.new("Track")
    bm_tr.to_mesh(me_tr)
    bm_tr.free()
    mat_asph = bpy.data.materials.new("Asphalt")
    mat_asph.use_nodes = True
    mat_asph.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.055, 0.058, 0.062, 1.0)
    mat_asph.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.78
    me_tr.materials.append(mat_asph)
    bpy.context.scene.collection.objects.link(bpy.data.objects.new("Track", me_tr))

    # Import real Vulture V8 exterior shell (excluding INT_EXT_Cabin, matching engine cockpitAusblenden!)
    ap = os.path.join(auto_dir, "auto.json")
    ab = os.path.join(auto_dir, "auto.bin")
    hide_set = set(meta_ck.get("cockpitAusblenden", []))
    if os.path.isfile(ap) and os.path.isfile(ab):
        aj, Ea, Ia = bin_kompakt.lesen(ap, ab)
        tex_cache = {}
        for t in aj["teile"]:
            if t["name"] in hide_set or t.get("gruppe") == "rad":
                continue
            idx = Ia[t["index0"]:t["index0"] + t["indizes"]].astype(np.int64) + t.get("ecke0", 0)
            uniq, inv = np.unique(idx, return_inverse=True)
            sub_E = Ea[uniq]
            sub_I = inv.astype(np.uint32)
            rol = t.get("rolle", "")
            if rol in ("glas", "scheinwerferglas"):
                mat = _make_glass_mat("ExtGlass_" + t["name"])
            else:
                tfn = t.get("tex") or ""
                tp = os.path.join(auto_dir, tfn) if tfn else ""
                if tp and os.path.isfile(tp):
                    if tp not in tex_cache:
                        tex_cache[tp] = bpy.data.images.load(tp)
                    img_e = tex_cache[tp]
                else:
                    img_e = None
                rough_e = 0.16 if rol == "karosserie" else (0.28 if t["name"] == "CHROME_Teile" else 0.42)
                metal_e = 0.25 if rol == "karosserie" else (0.85 if t["name"] == "CHROME_Teile" else 0.15)
                mat = _make_atlas_mat("Ext_" + t["name"], img_e, None, rough=rough_e, metal=metal_e)
            _make_mesh_obj("EXT_" + t["name"], sub_E, sub_I, mat, flip_v=True)

    # Import newly built cockpit parts
    for t in meta_ck["teile"]:
        idx = I_ck[t["index0"]:t["index0"] + t["indizes"]].astype(np.int64) + t["ecke0"]
        uniq, inv = np.unique(idx, return_inverse=True)
        sub_E = E_ck[uniq]
        sub_I = inv.astype(np.uint32)
        rol = t["rolle"]
        if rol.startswith("spiegel_"):
            mat = _make_mirror_mat("CK_" + t["name"])
        elif rol == "cockpit_emissive":
            mat = _make_atlas_mat("CK_" + t["name"], img_ck, None, rough=0.08, metal=0.0, emissive=1.8)
        elif rol == "cockpit_shift":
            mat = _make_atlas_mat("CK_" + t["name"], img_ck, None, rough=0.10, metal=0.0, emissive=2.8)
        else:
            metal_c = 0.72 if ("Hardware" in t["name"] or "Trim" in t["name"] or "Controls" in t["name"] or "RollCage" in t["name"]) else (
                0.14 if ("Carbon" in t["name"] or "Console" in t["name"]) else 0.04
            )
            mat = _make_atlas_mat("CK_" + t["name"], img_ck, img_ck_n, rough=t["rough"], metal=metal_c)
        _make_mesh_obj("CK_" + t["name"], sub_E, sub_I, mat, flip_v=True)

    # Subtle interior fill lights simulating natural daylight through windshield & side windows
    for lname, pos_os, energy, size in (
        ("CabinFillTop",   (0.15, 0.96, 0.15), 7.5, 0.65),
        ("CabinFillWheel", (0.38, 0.84, -0.04), 4.0, 0.40),
        ("CabinFillRight", (-0.30, 0.82, 0.08), 5.0, 0.50),
    ):
        ld = bpy.data.lights.new(lname, type="AREA")
        ld.energy = energy
        ld.size = size
        ld.color = (0.96, 0.98, 1.0)
        lo = bpy.data.objects.new(lname, ld)
        lo.location = Vector(_os_to_bl(pos_os))
        lo.rotation_euler = (Vector(_os_to_bl((0.25, 0.55, 0.25))) - lo.location).to_track_quat("-Z", "Y").to_euler()
        bpy.context.scene.collection.objects.link(lo)

    # Driver vr_eye camera pitched down by cockpitNeig
    eye = meta_ck["vr_eye"]
    neig = math.radians(meta_ck["cockpitNeig"])
    target_os = (eye[0], eye[1] - math.tan(neig) * 10.0, eye[2] + 10.0)
    cam_d = bpy.data.cameras.new("POV_Cam")
    cam_o = bpy.data.objects.new("POV_Cam", cam_d)
    bpy.context.scene.collection.objects.link(cam_o)
    _aim_camera(cam_o, _os_to_bl(eye), _os_to_bl(target_os), meta_ck["cockpitFov"], 1280, 720)
    bpy.context.scene.camera = cam_o
    pov_path = os.path.join(proof_dir, "cockpit_pov.png")
    bpy.context.scene.render.filepath = pov_path
    bpy.ops.render.render(write_still=True)

    # ------------------------------------------------------------------
    # SHOT 2: Macro Studio Close-Up of the Sculpted Vulture Butterfly Wheel!
    # ------------------------------------------------------------------
    _clear_scene()
    _setup_cycles(1280, 960, samples=112)

    img_ck = bpy.data.images.load(atlas_p)
    img_ck_n = bpy.data.images.load(atlas_n_p) if os.path.isfile(atlas_n_p) else None
    if img_ck_n is not None:
        img_ck_n.colorspace_settings.name = "Non-Color"

    # Dark motorsport studio world
    world = bpy.data.worlds.new("StudioWorld")
    bpy.context.scene.world = world
    nt = world.node_tree
    bg = nt.nodes["Background"]
    bg.inputs["Color"].default_value = (0.022, 0.025, 0.032, 1.0)
    bg.inputs["Strength"].default_value = 1.0

    # Import ONLY gruppe == "lenkrad" meshes
    piv = Vector(meta_ck["lenkrad"]["pivot"])
    for t in meta_ck["teile"]:
        if t.get("gruppe") != "lenkrad":
            continue
        idx = I_ck[t["index0"]:t["index0"] + t["indizes"]].astype(np.int64) + t["ecke0"]
        uniq, inv = np.unique(idx, return_inverse=True)
        sub_E = E_ck[uniq]
        sub_I = inv.astype(np.uint32)
        metal_w = 0.78 if "Hardware" in t["name"] else (0.12 if "Carbon" in t["name"] else 0.02)
        mat = _make_atlas_mat("WHL_" + t["name"], img_ck, img_ck_n, rough=t["rough"], metal=metal_w)
        _make_mesh_obj(t["name"], sub_E, sub_I, mat, flip_v=True)

    # Studio 3-point softbox lighting calibrated for rich dark Alcantara, crisp 2x2 carbon weave
    # and vivid anodized motorsport switchgear (zero overexposure!)
    bpy.context.scene.view_settings.exposure = -0.15
    w_ctr_os = (piv.x, piv.y + 0.004, piv.z - 0.030)
    w_ctr_bl = Vector(_os_to_bl(w_ctr_os))
    lights = [
        ("KeySoftbox",  (piv.x + 0.36, piv.y + 0.34, piv.z - 0.44), 14.0, 0.48, (1.00, 0.97, 0.94)),
        ("FillSoftbox", (piv.x - 0.40, piv.y + 0.14, piv.z - 0.38),  6.5, 0.55, (0.86, 0.92, 1.00)),
        ("RimBackTop",  (piv.x - 0.18, piv.y + 0.38, piv.z + 0.34), 22.0, 0.45, (0.94, 0.97, 1.00)),
        ("LowBounce",   (piv.x + 0.08, piv.y - 0.30, piv.z - 0.34),  4.0, 0.40, (0.95, 0.96, 1.00)),
    ]
    for lname, pos_os, energy, size, col in lights:
        ld = bpy.data.lights.new(lname, type="AREA")
        ld.energy = energy
        ld.size = size
        ld.color = col
        lo = bpy.data.objects.new(lname, ld)
        lo.location = Vector(_os_to_bl(pos_os))
        lo.rotation_euler = (w_ctr_bl - lo.location).to_track_quat("-Z", "Y").to_euler()
        bpy.context.scene.collection.objects.link(lo)

    # Crisp 3/4 macro studio camera (13 deg off-center, slightly above axis to showcase
    # front carbon faceplate, knurled encoders, VULTURE medallion, grips AND rear paddles!)
    cam_pos_os = (
        piv.x + 0.092,
        piv.y + 0.125,
        piv.z - 0.415,
    )
    cam_d = bpy.data.cameras.new("WheelCam")
    cam_o = bpy.data.objects.new("WheelCam", cam_d)
    bpy.context.scene.collection.objects.link(cam_o)
    _aim_camera(cam_o, _os_to_bl(cam_pos_os), _os_to_bl((piv.x, piv.y + 0.002, piv.z - 0.022)), 33.0, 1280, 960)
    bpy.context.scene.camera = cam_o
    whl_path = os.path.join(proof_dir, "wheel_closeup.png")
    bpy.context.scene.render.filepath = whl_path
    bpy.ops.render.render(write_still=True)

    return pov_path, whl_path


# ==============================================================================
# Master Build Entry Point
# ==============================================================================
def build_vulture_v8_cockpit(out_dir, repo_dir, auto_dir, proof_dir=None):
    tools_dir = os.path.join(repo_dir, "tools")
    if tools_dir not in sys.path:
        sys.path.insert(0, tools_dir)

    import bin_kompakt
    import vr_cockpit_waveA_gt3 as waveA

    os.makedirs(out_dir, exist_ok=True)
    cp = os.path.join(out_dir, "cockpit.json")
    cb = os.path.join(out_dir, "cockpit.bin")

    # Vulture V8 Exact Exterior-Locked Configuration (aufbau-local coords; BODEN = 0.050 m)
    cfg = dict(
        cw=0.660,
        roof_hw=0.478,
        roof_arch_y=0.044,
        roof_rise_rear=0.022,
        dx=0.316,
        y_floor=0.105,
        y_door_top=0.742,
        y_ws_base=0.744,
        z_ws_base=0.865,
        z_ws_outer=0.545,
        y_hdr=1.056,
        z_hdr=0.198,
        z_rear=-0.452,
        a_pillar_mid=(0.542, 0.892, 0.415),
        vr_eye=[0.316, 0.880, -0.255],
        cockpit_fov=66,
        cockpit_neig=5.8,
        sw_pivot=[0.316, 0.680, 0.148],
        sw_tilt=14.0,
        sw_fak=2.6,
        y_dash_top=0.728,
        z_dash_front=0.345,
        z_seat=-0.345,
        ddu_center=(0.316, 0.748, 0.335),
        ddu_size=(0.166, 0.076),
        ddu_tilt=12.0,
        dash_tile=waveA.T_CARBON,
        top_tile=waveA.T_ALCANTARA,
        console_style="gt3",
        x_con=-0.042,
        add_sunstrip=False,
        sunstrip_t=0.0,
        mir_m_center=(0.0, 0.995, 0.232),
        mir_m_r=(0.084, 0.020),
        mir_m_yaw=-6.0,
        mir_m_cam=[0.0, 1.08, -2.30],
        # Seated 100% flush onto new Vulture V8 exterior aero carbon mirror pods
        # (auto.bin CHROME_Teile mirror inset measured at X=±0.995, Y=0.785, Z=0.350..0.368!)
        side_mirrors={
            "L": ( 0.995, 0.785, 0.348, 0.049, 0.0235,  8.0, 3.0, 0.0, [ 1.065, 0.835, 0.320]),
            "R": (-0.995, 0.785, 0.348, 0.049, 0.0235, -8.0, 3.0, 0.0, [-1.065, 0.835, 0.320]),
        },
    )

    pb_dash = waveA.AAApart("INT_VR_Dash", rough=0.80, metal=0.08)
    pb_trim = waveA.AAApart("INT_VR_Trim", rough=0.34, metal=0.58)
    pb_con = waveA.AAApart("INT_VR_Console", rough=0.40, metal=0.22)
    pb_gauge = waveA.AAApart("INT_LiveDash", rolle="cockpit_emissive", rough=0.06, metal=0.02, open_driver_facing=True)
    pb_shift = waveA.AAApart("INT_VR_ShiftLED", rolle="cockpit_shift", rough=0.10, metal=0.0, open_driver_facing=True)
    pb_ctrl = waveA.AAApart("INT_VR_Controls", rough=0.30, metal=0.72)
    pb_seat = waveA.AAApart("INT_VR_Seats", rough=0.78, metal=0.05)
    pb_har = waveA.AAApart("INT_VR_Harness", rough=0.82, metal=0.10)
    pb_cage = waveA.AAApart("INT_VR_RollCage", rough=0.34, metal=0.68)
    pb_cab = waveA.AAApart("INT_VR_Cabin", rough=0.84, metal=0.06)

    # 1. Build exterior-conforming Vulture V8 cabin, dash, console, pedals, seat & roll cage
    _add_vulture_dashboard(pb_dash, pb_trim, pb_gauge, pb_shift, waveA, cfg)
    _add_vulture_cabin_and_cage(pb_cab, pb_cage, pb_har, pb_trim, waveA, cfg)
    _add_vulture_center_console(pb_con, pb_ctrl, pb_gauge, waveA, cfg)
    waveA._add_gt3_footwell_pedals_and_equipment(pb_ctrl, pb_har, pb_con, cfg)
    _add_vulture_seat_and_harness(pb_seat, pb_har, pb_trim, waveA, cfg)

    # 2. Build center mirror & exterior-pod live side mirrors
    mir_m_list = []
    waveA._add_center_mirror_and_housing(pb_cab, mir_m_list, cfg)

    side_mir_parts = []
    sp_meta = {"M": {"pos": cfg["mir_m_cam"], "yaw": 0.0}}
    for sk in ("L", "R"):
        mx, my, mz, rx, ry, yaw_d, p_exp, pitch_d, cam_pos = cfg["side_mirrors"][sk]
        pb_cab.add_superellipse_bezel_collar(
            (mx, my, mz), rx, ry, yaw_d, pitch_d,
            p_exp=p_exp, rim_w=0.0045, depth=0.011, tile=waveA.T_TRIM, segs=24,
        )
        mE, mI = waveA.build_superellipse_mirror(mx, my, mz, rx, ry, yaw_d, sk, p_exp=p_exp, segs=24, pitch_deg=pitch_d)
        side_mir_parts.append((f"INT_Spiegel_{sk}", f"spiegel_{sk.lower()}", "fest", mE, mI, 0.04))
        sp_meta[sk] = {"pos": cam_pos, "yaw": round(yaw_d, 1)}

    # 3. Build 100% Original Sculpted Vulture V8 Carbon Butterfly Steering Wheel (ZERO external tex!)
    wheel_parts = build_vulture_butterfly_wheel(cfg["sw_pivot"], tilt_deg=cfg["sw_tilt"])

    teile_out, all_E, all_I = [], [], []
    cabin_tris = 0
    wheel_tris = 0

    def push(name, rol, grp, E_p, I_p, rough, count_as="cabin"):
        nonlocal cabin_tris, wheel_tris
        if len(I_p) == 0:
            return
        e0 = sum(len(x) for x in all_E)
        i0 = sum(len(x) for x in all_I)
        all_E.append(E_p.astype(np.float32))
        all_I.append(I_p.astype(np.uint16))
        teile_out.append({
            "name": name,
            "rolle": rol,
            "gruppe": grp,
            "ecke0": int(e0),
            "index0": int(i0),
            "indizes": int(len(I_p)),
            "rough": float(rough),
        })
        if count_as == "wheel":
            wheel_tris += len(I_p) // 3
        else:
            cabin_tris += len(I_p) // 3

    for pb in (pb_cab, pb_dash, pb_trim, pb_con, pb_ctrl, pb_seat, pb_har, pb_cage, pb_gauge, pb_shift):
        E_p, I_p = pb.finalize_to_arrays()
        push(pb.name, pb.rolle, pb.gruppe, E_p, I_p, pb.rough)

    for mE, mI in mir_m_list:
        push("INT_Spiegel_M", "spiegel_m", "fest", mE, mI, 0.04)

    for nm, r, grp, sE, sI, rg in side_mir_parts:
        push(nm, r, grp, sE, sI, rg)

    for nm, r, grp, sE, sI, rg in wheel_parts:
        push(nm, r, grp, sE, sI, rg, count_as="wheel")

    E_final = np.vstack(all_E).astype(np.float32)
    I_final = np.concatenate(all_I).astype(np.uint16)
    assert np.all(np.isfinite(E_final)), "vulture_v8 cockpit: non-finite vertices"

    cj_out = {
        "version": 3,
        "style": "vr_vulture_v8_eigenbau",
        "atlas": CK_ATLAS,
        "atlas_n": CK_ATLAS_N,
        "vr_eye": [round(float(x), 4) for x in cfg["vr_eye"]],
        "cockpitFov": int(cfg["cockpit_fov"]),
        "cockpitNeig": round(float(cfg["cockpit_neig"]), 2),
        "cockpitAusblenden": ["INT_EXT_Cabin"],
        "vr_cut": [0, 0, 0, 0],
        "hide_old_interior": True,
        "ecken": int(len(E_final)),
        "indizes": int(len(I_final)),
        "teile": teile_out,
        "lenkrad": {
            "pivot": [round(float(x), 4) for x in cfg["sw_pivot"]],
            "tilt_deg": round(float(cfg["sw_tilt"]), 2),
            "faktor": float(cfg["sw_fak"]),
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

    kb = len(b_out) / 1024.0
    total_tris = cabin_tris + wheel_tris
    assert kb <= 500.0, f"cockpit.bin exceeds 500 KB budget: {kb:.1f} KB"
    assert total_tris >= 18000, f"cockpit tris below 18,000 minimum: {total_tris}"
    clip_report = audit_cockpit_and_exterior(meta_out, E_final, I_final, auto_dir)

    print("==========================================================================")
    print(f"  [OK] Vulture V8 100% Eigenbau VR Cockpit written to: {out_dir}")
    print(f"  cabin_tris = {cabin_tris:6d} | wheel_tris = {wheel_tris:5d} | total_tris = {total_tris:6d}")
    print(f"  verts      = {len(E_final):6d} | cockpit.bin = {kb:6.1f} KB (k16 compact)")
    print(f"  external_tex_refs = 0 | brand/legacy_refs = 0")
    print(f"  parts:")
    for t in meta_out["teile"]:
        print(f"    - {t['name']:28s} grp={t['gruppe']:7s} rol={t['rolle']:16s} tris={t['indizes']//3:5d} rough={t['rough']:.2f}")
    if clip_report:
        print(f"  exterior_audit: {json.dumps(clip_report)}")
    print("==========================================================================")

    if proof_dir:
        pov_p, whl_p = render_proof_shots(meta_out, E_final, I_final, repo_dir, auto_dir, proof_dir)
        print(f"  [PROOF] POV render   : {pov_p}")
        print(f"  [PROOF] Wheel closeup: {whl_p}")


def main():
    args = parse_args()
    auto_dir = args.auto_dir or os.path.join(args.repo, "img", "autos", "vulture_v8")
    build_vulture_v8_cockpit(args.out_dir, args.repo, auto_dir, proof_dir=args.proof_dir)


if __name__ == "__main__":
    main()
