#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""V3 Gran Turismo 7 Master Rebuild — 1967 Ferrari 412P Pininfarina Coachwork Sculptor.

Photo-calibrated directly against the $30.25M Bonhams Chassis #0854 360° HD turntable
(bonhams_00..04), photo7_exact_grid.png, photo4_rear_grid.png, and spec.py V3 curves:
  - CAR_HEIGHT = 1.055 m, FRONT_R = 0.288 m (arch R = 0.328 m), REAR_R = 0.320 m (arch R = 0.362 m)
  - Voluptuous barrel-sided Pininfarina pontoon fenders (0.798 m), lush door beltline (0.668 m),
    muscular rear haunches (0.844 m), high full rear deck & straight flat-topped ducktail spoiler
    (0.775 m center -> 0.802 m flared outer ears at |x| = 0.905 m)
  - Solid painted roof cant-rail (~9.2 cm tall) + sleek horizontal 2.1:1 rounded-trapezoid side
    windows with paper-thin flat flush brushed-aluminum perimeter ribbon (NO round pipe cage!)
  - Long low-raked wrap-around bubble windshield (cowl z = +0.950 m) + solid painted A-pillars
  - Real sculpted Pininfarina body-colored concave door scoop cove + slim vertical D-slot + sill blister
  - Graceful rounded-teardrop curved Plexiglas V12 rear canopy + twin rear-deck extraction slots
  - Crisp vertical flat-bottomed boxed lower rear valence (|x| <= 0.61 m, y = 0.135 m) + curved outer
    rear fenders + flush open central spare-wheel bay + 8/4/4 zero-artifact recessed cooling louvers

Public API:
    build_body(mats, tex_files) -> tuple[list, bpy.types.Object, dict]
        Returns (objs, bvh_ref_obj, anchors_dict)
"""
import math
import numpy as np

import bpy
import bmesh
from mathutils import Euler, Vector
from mathutils.bvhtree import BVHTree

try:
    from . import spec
except ImportError:
    import spec

# Tight concentric circular wheel-arch cutout radii (~40 mm radial clearance — photo7_exact_grid.png!)
FRONT_ARCH_R = 0.328
REAR_ARCH_R = 0.362


# ---------------- Low-Level BMesh Primitives (Open Grids, Thick Patches, Rounded Loops) ----------------

def _add_grid_patch(bm, uv_layer, grid, uv_fn=None, smooth=True, flip=False, mat_idx=0):
    """Build an open (non-wrapping) quad surface from 2D grid[row][col] of OmegaSim points."""
    nr = len(grid)
    if nr < 2 or len(grid[0]) < 2:
        return []
    nc = len(grid[0])
    verts = [[bm.verts.new(spec.to_bl(p)) for p in row] for row in grid]
    faces = []
    for r in range(nr - 1):
        for c in range(nc - 1):
            quad = (
                (verts[r][c], verts[r + 1][c], verts[r + 1][c + 1], verts[r][c + 1])
                if flip
                else (verts[r][c], verts[r][c + 1], verts[r + 1][c + 1], verts[r + 1][c])
            )
            try:
                f = bm.faces.new(quad)
            except ValueError:
                continue
            f.smooth = smooth
            f.material_index = mat_idx
            if uv_layer is not None and uv_fn is not None:
                uvs = (
                    (uv_fn(r, c, nr, nc), uv_fn(r + 1, c, nr, nc),
                     uv_fn(r + 1, c + 1, nr, nc), uv_fn(r, c + 1, nr, nc))
                    if flip
                    else (uv_fn(r, c, nr, nc), uv_fn(r, c + 1, nr, nc),
                          uv_fn(r + 1, c + 1, nr, nc), uv_fn(r + 1, c, nr, nc))
                )
                for lp, uvc in zip(f.loops, uvs):
                    lp[uv_layer].uv = uvc
            faces.append(f)
    return faces


def _add_thick_patch(bm, uv_layer, outer_grid, inner_grid, uv_fn=None, smooth_outer=True, smooth_rim=False):
    """Build a watertight two-sided thick curved shell from matching outer & inner grids."""
    nr = len(outer_grid)
    nc = len(outer_grid[0])
    vo = [[bm.verts.new(spec.to_bl(p)) for p in row] for row in outer_grid]
    vi = [[bm.verts.new(spec.to_bl(p)) for p in row] for row in inner_grid]
    outer_faces, inner_faces, rim_faces = [], [], []

    def _apply_uv(f, coords):
        if uv_layer is not None and uv_fn is not None:
            for lp, (u, v) in zip(f.loops, coords):
                lp[uv_layer].uv = uv_fn(u, v)

    for r in range(nr - 1):
        for c in range(nc - 1):
            u0, u1 = r / max(1, nr - 1), (r + 1) / max(1, nr - 1)
            v0, v1 = c / max(1, nc - 1), (c + 1) / max(1, nc - 1)
            try:
                fo = bm.faces.new((vo[r][c], vo[r][c + 1], vo[r + 1][c + 1], vo[r + 1][c]))
                fo.smooth = smooth_outer
                _apply_uv(fo, ((u0, v0), (u0, v1), (u1, v1), (u1, v0)))
                outer_faces.append(fo)
            except ValueError:
                pass
            try:
                fi = bm.faces.new((vi[r][c], vi[r + 1][c], vi[r + 1][c + 1], vi[r][c + 1]))
                fi.smooth = smooth_outer
                _apply_uv(fi, ((u0, v0), (u1, v0), (u1, v1), (u0, v1)))
                inner_faces.append(fi)
            except ValueError:
                pass

    for c in range(nc - 1):
        for q in (
            (vo[0][c], vi[0][c], vi[0][c + 1], vo[0][c + 1]),
            (vo[-1][c], vo[-1][c + 1], vi[-1][c + 1], vi[-1][c]),
        ):
            try:
                f = bm.faces.new(q)
                f.smooth = smooth_rim
                _apply_uv(f, ((0.5, 0.5),) * 4)
                rim_faces.append(f)
            except ValueError:
                pass
    for r in range(nr - 1):
        for q in (
            (vo[r][0], vo[r + 1][0], vi[r + 1][0], vi[r][0]),
            (vo[r][-1], vi[r][-1], vi[r + 1][-1], vo[r + 1][-1]),
        ):
            try:
                f = bm.faces.new(q)
                f.smooth = smooth_rim
                _apply_uv(f, ((0.5, 0.5),) * 4)
                rim_faces.append(f)
            except ValueError:
                pass

    return outer_faces, inner_faces, rim_faces


def _round_poly_2d(pts, r_corner=0.024, n_sub=4):
    """Round corners of a closed 2D polygon [(a, b), ...] using smooth quadratic Bezier arcs."""
    n = len(pts)
    out = []
    for i in range(n):
        p_prev = np.asarray(pts[(i - 1) % n], dtype=np.float64)
        p_cur = np.asarray(pts[i], dtype=np.float64)
        p_next = np.asarray(pts[(i + 1) % n], dtype=np.float64)
        v1 = p_prev - p_cur
        v2 = p_next - p_cur
        l1 = max(1e-6, float(np.linalg.norm(v1)))
        l2 = max(1e-6, float(np.linalg.norm(v2)))
        rc = min(r_corner, l1 * 0.44, l2 * 0.44)
        a = p_cur + (v1 / l1) * rc
        b = p_cur + (v2 / l2) * rc
        for k in range(n_sub + 1):
            t = k / float(n_sub)
            pt = (1.0 - t) ** 2 * a + 2.0 * (1.0 - t) * t * p_cur + (t ** 2) * b
            out.append((float(pt[0]), float(pt[1])))
    return out


def _add_rounded_prism(bm, uv_layer, p_start, p_end, half_w, half_h, corner_r, n_corner=8, uv_tile=(0, 1)):
    """Watertight manifold rounded-rectangle prism swept from p_start to p_end (OmegaSim coords)."""
    ps = np.asarray(p_start, dtype=np.float64)
    pe = np.asarray(p_end, dtype=np.float64)
    t = pe - ps
    t /= max(1e-9, float(np.linalg.norm(t)))
    ref = np.array([0.0, 1.0, 0.0]) if abs(t[1]) < 0.85 else np.array([1.0, 0.0, 0.0])
    u = np.cross(t, ref)
    u /= max(1e-9, float(np.linalg.norm(u)))
    v = np.cross(t, u)
    r = min(corner_r, half_w * 0.94, half_h * 0.94)
    pts2 = []
    for cx2, cy2, a0, a1 in (
        (half_w - r, half_h - r, 0.0, math.pi * 0.5),
        (-(half_w - r), half_h - r, math.pi * 0.5, math.pi),
        (-(half_w - r), -(half_h - r), math.pi, math.pi * 1.5),
        (half_w - r, -(half_h - r), math.pi * 1.5, math.pi * 2.0),
    ):
        for k in range(n_corner):
            ang = a0 + (a1 - a0) * (k / float(n_corner))
            pts2.append((cx2 + r * math.cos(ang), cy2 + r * math.sin(ang)))
    rings = []
    for frac in (0.0, 0.5, 1.0):
        c = ps + (pe - ps) * frac
        rings.append([tuple(c + u * px + v * py) for (px, py) in pts2])
    return spec.add_loft(
        bm, uv_layer, rings,
        uv_fn=lambda ir, j, nr, ns: spec.tile_uv(uv_tile[0], uv_tile[1], j / max(1, ns), ir / max(1, nr - 1)),
        cap_start=True, cap_end=True, smooth=True,
    )


def _add_ellip_tube(bm, uv_layer, pts, radii_uv, n_seg=20, cap_start=True, cap_end=True, uv_fn=None, smooth=True):
    """Sweep an elliptical cross-section (ru, rv) along 3D OmegaSim centerline pts."""
    if len(pts) < 2:
        return []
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
            t = Vector((0.0, 0.0, 1.0))
        if prev_n is None:
            ref = Vector((0.0, 1.0, 0.0)) if abs(t.y) < 0.88 else Vector((1.0, 0.0, 0.0))
            n1 = (ref - t * ref.dot(t)).normalized()
        else:
            n1 = prev_n - t * prev_n.dot(t)
            if n1.length < 1e-6:
                ref = Vector((0.0, 1.0, 0.0)) if abs(t.y) < 0.88 else Vector((1.0, 0.0, 0.0))
                n1 = (ref - t * ref.dot(t)).normalized()
            else:
                n1.normalize()
        prev_n = n1
        n2 = t.cross(n1).normalized()
        r = radii_uv[i] if isinstance(radii_uv, (list, tuple)) and len(radii_uv) == len(pts) else radii_uv
        ru, rv = (float(r[0]), float(r[1])) if isinstance(r, (list, tuple)) else (float(r), float(r))
        ring = []
        for k in range(n_seg):
            ang = 2.0 * math.pi * k / n_seg
            v = p + n1 * (math.cos(ang) * ru) + n2 * (math.sin(ang) * rv)
            ring.append((v.x, v.y, v.z))
        rings.append(ring)
    return spec.add_loft(
        bm, uv_layer, rings, uv_fn=uv_fn, cap_start=cap_start, cap_end=cap_end, smooth=smooth,
    )


def _add_flat_ribbon_strip(bm, uv_layer, pts_3d, nrms_3d, half_w, thick_out, thick_in, closed=False, uv_tile=(0, 0)):
    """Sweep a paper-thin FLAT rectangular aluminum ribbon flush on a curved surface (ZERO pipe-cage look!)."""
    n = len(pts_3d)
    if n < 2:
        return []
    rings = []
    for i in range(n):
        p = Vector(pts_3d[i])
        nrm = Vector(nrms_3d[i])
        if nrm.length < 1e-6:
            nrm = Vector((0.0, 1.0, 0.0))
        else:
            nrm.normalize()
        if closed:
            p_prev = Vector(pts_3d[(i - 1) % n])
            p_next = Vector(pts_3d[(i + 1) % n])
            tang = p_next - p_prev
        elif i == 0:
            tang = Vector(pts_3d[1]) - p
        elif i == n - 1:
            tang = p - Vector(pts_3d[-2])
        else:
            tang = Vector(pts_3d[i + 1]) - Vector(pts_3d[i - 1])
        if tang.length < 1e-7:
            tang = Vector((0.0, 0.0, 1.0))
        else:
            tang.normalize()
        side = nrm.cross(tang)
        if side.length < 1e-6:
            side = Vector((0.0, 1.0, 0.0))
        else:
            side.normalize()
        p0 = p - side * half_w - nrm * thick_in
        p1 = p - side * half_w + nrm * thick_out
        p2 = p + side * half_w + nrm * thick_out
        p3 = p + side * half_w - nrm * thick_in
        rings.append([(p0.x, p0.y, p0.z), (p1.x, p1.y, p1.z), (p2.x, p2.y, p2.z), (p3.x, p3.y, p3.z)])
    if closed:
        rings.append(rings[0])
    return spec.add_loft(
        bm, uv_layer, rings,
        uv_fn=lambda ir, j, nr, ns: spec.tile_uv(uv_tile[0], uv_tile[1], ir / max(1, nr - 1), j / max(1, ns)),
        cap_start=(not closed), cap_end=(not closed), smooth=False,
    )


def _add_rivet(bm, uv_layer, pos_os, nrm_os, r=0.0022, h=0.0010, uv_tile=(1, 0)):
    """Add a subtle crisp 10-seg micro aluminum rivet head flush on bezel/ribbon."""
    n = Vector(nrm_os)
    if n.length < 1e-6:
        n = Vector((0.0, 1.0, 0.0))
    else:
        n.normalize()
    ref = Vector((0.0, 1.0, 0.0)) if abs(n.y) < 0.85 else Vector((1.0, 0.0, 0.0))
    u = ref.cross(n).normalized()
    v = n.cross(u).normalized()
    c = Vector(pos_os)
    n_seg = 10
    rings = []
    for dh, rr in ((-0.0003, r), (h * 0.5, r * 0.86), (h, r * 0.35)):
        ring = []
        for k in range(n_seg):
            ang = 2.0 * math.pi * k / n_seg
            pt = c + n * dh + (u * math.cos(ang) + v * math.sin(ang)) * rr
            ring.append((pt.x, pt.y, pt.z))
        rings.append(ring)
    return spec.add_loft(
        bm, uv_layer, rings,
        uv_fn=lambda ir, j, nr, ns: spec.tile_uv(uv_tile[0], uv_tile[1], 0.5, 0.5),
        cap_start=False, cap_end=True, smooth=True,
    )


def _add_bevel_box(bm, uv_layer, center, size, rot_euler=(0.0, 0.0, 0.0), uv_tile=(0, 0), bevel_w=0.004, segs=2, mat_idx=0):
    """Create a chamfered/beveled box in OmegaSim coords inside bm with tile UVs."""
    cx, cy, cz = center
    sx, sy, sz = size
    tb = bmesh.new()
    bmesh.ops.create_cube(tb, size=1.0)
    for v in tb.verts:
        v.co.x *= sx
        v.co.y *= sy
        v.co.z *= sz
    if bevel_w > 0.0:
        bw = min(bevel_w, min(sx, sy, sz) * 0.32)
        bmesh.ops.bevel(
            tb, geom=list(tb.edges), offset=bw, segments=segs,
            profile=0.5, affect="EDGES", clamp_overlap=True,
        )
    R = Euler(rot_euler, "XYZ").to_matrix()
    c_v = Vector((cx, cy, cz))
    vmap = {}
    for v in tb.verts:
        po = R @ v.co + c_v
        vmap[v] = bm.verts.new(spec.to_bl(po))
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
                lp[uv_layer].uv = spec.tile_uv(col, row, 0.5 + 0.35 * math.cos(ang), 0.5 + 0.35 * math.sin(ang))
        faces.append(nf)
    tb.free()
    return faces


def _make_cutter_obj(name, bm):
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    return obj


# ---------------- Unified V3 Pininfarina 412P Analytical Coachwork & Canopy Math ----------------

def _teardrop_rear_plex_pt(theta, scale=1.0):
    """Graceful rounded-teardrop / oval rear Plexiglas V12 window perimeter (bonhams_04.png!).

    theta = 0 -> front roof arch (z = -0.45), theta = pi -> soft rounded rear tail (z = -1.68).
    """
    ct = math.cos(theta)
    st = math.sin(theta)
    z_raw = -1.065 + 0.615 * math.copysign(abs(ct) ** 0.80, ct)
    t_fwd = spec.clamp((z_raw - (-1.680)) / (1.230), 0.0, 1.0)
    # Fuller oval toward B-pillar header (0.388 m), tapering gracefully toward rear deck (0.315 m)
    hw_env = 0.315 + 0.073 * (t_fwd ** 0.72)
    x_raw = hw_env * math.copysign(abs(st) ** 0.86, st)
    x = x_raw * scale
    z = -1.065 + (z_raw - (-1.065)) * scale
    return (x, z)


def _canopy_belt_y(z):
    """Lush beltline base height where the fighter-jet bubble glasshouse meets the lower coachwork."""
    return spec.hermite([
        (-1.740, 0.764),
        (-1.320, 0.768),
        (-0.840, 0.735),
        (-0.440, 0.692),
        (-0.040, 0.668),
        ( 0.400, 0.672),
        ( 0.950, 0.665),
    ], z)


def _canopy_dome_y(ax, z):
    """Smooth convex Pininfarina bubble dome height y(abs_x, z) for roof, cant-rail & fastback canopy."""
    yc = spec.y_center_deck(z)
    yb = _canopy_belt_y(z)
    cw = max(0.12, spec.cabin_half_w(z))
    u = spec.clamp(ax / cw, 0.0, 1.0)
    dome = max(0.0, 1.0 - (u ** 2.24)) ** 0.55
    return yb + max(0.0, yc - yb) * dome


def _canopy_raw_pt(sz, sa):
    """Unified V3 fighter-jet bubble canopy point (x, y, z) calibrated to photo7_exact_grid.png & bonhams_01!

    sz in [0.0 (B-pillar edge z = -0.32) .. 1.0 (far-forward windshield cowl z = +0.950)]
    sa in [-1.0 (right beltline y = 0.67) .. 0.0 (roof apex y = 1.055) .. +1.0 (left beltline y = 0.67)]
    """
    zc_curve = [
        (0.00, -0.320),  # Wide painted B-pillar leading edge
        (0.14, -0.180),  # Roof crown apex (y = 1.055 m!)
        (0.32,  0.040),
        (0.46,  0.240),  # Windshield top header (y = 1.028 m!)
        (0.66,  0.520),  # Long low-raked wrap-around bubble windshield
        (0.84,  0.760),
        (1.00,  0.950),  # Far-forward windshield cowl base (y = 0.665 m!)
    ]
    zc = spec.hermite(zc_curve, sz)
    yc = spec.y_center_deck(zc)

    ang = abs(sa)
    sx = 1.0 if sa >= 0.0 else -1.0

    # Deep horseshoe wrap-around windshield sweep (z=+0.95 center -> z=+0.365 at A-pillar cowl base!)
    wrap_front = spec.smoothstep(0.42, 1.00, sz) * (0.585 * (ang ** 1.72))
    wrap_hdr = spec.smoothstep(0.28, 0.54, sz) * (1.0 - spec.smoothstep(0.54, 0.90, sz)) * (0.040 * (ang ** 1.5))
    rear_rake = (1.0 - spec.smoothstep(0.0, 0.30, sz)) * (0.015 * (ang ** 1.4))
    z = zc - wrap_front - wrap_hdr - rear_rake

    cw = spec.cabin_half_w(spec.clamp(z, -0.44, 0.95))
    if sz > 0.46:
        cw = max(cw, 0.618 - 0.030 * spec.smoothstep(0.48, 1.00, sz))

    yb = _canopy_belt_y(spec.clamp(z, -0.44, 0.95))
    x_abs = cw * (math.sin(ang * math.pi * 0.5) ** 0.84)
    u = spec.clamp(x_abs / max(0.12, cw), 0.0, 1.0)
    dome = max(0.0, 1.0 - (u ** 2.24)) ** 0.55
    y = yb + max(0.0, yc - yb) * dome
    return (sx * x_abs, y, z)


def canopy_pt(sz, sa, offset=0.0):
    """Evaluate exact bubble canopy surface point with orthogonal outward normal offset."""
    p = Vector(_canopy_raw_pt(sz, sa))
    if abs(offset) < 1e-7:
        return (p.x, p.y, p.z)
    eps = 0.003
    pz1 = Vector(_canopy_raw_pt(min(1.0, sz + eps), sa))
    pz0 = Vector(_canopy_raw_pt(max(0.0, sz - eps), sa))
    pa1 = Vector(_canopy_raw_pt(sz, min(1.0, sa + eps)))
    pa0 = Vector(_canopy_raw_pt(sz, max(-1.0, sa - eps)))
    n = (pz1 - pz0).cross(pa1 - pa0)
    if n.length < 1e-8:
        n = Vector((0.0, 1.0, 0.0))
    else:
        n.normalize()
    po = p + n * offset
    return (po.x, po.y, po.z)


def canopy_normal(sz, sa):
    """Outward unit normal on the canopy surface in OmegaSim coords."""
    eps = 0.003
    pz1 = Vector(_canopy_raw_pt(min(1.0, sz + eps), sa))
    pz0 = Vector(_canopy_raw_pt(max(0.0, sz - eps), sa))
    pa1 = Vector(_canopy_raw_pt(sz, min(1.0, sa + eps)))
    pa0 = Vector(_canopy_raw_pt(sz, max(-1.0, sa - eps)))
    n = (pz1 - pz0).cross(pa1 - pa0)
    if n.length < 1e-8:
        return (0.0, 1.0, 0.0)
    n.normalize()
    return (n.x, n.y, n.z)


def _body_upper_y(x_abs, z_nom, hw_eff):
    """Sculpted V3 upper Pininfarina deck, lush rounded fenders, integral fastback & flat-topped ducktail."""
    u = spec.clamp(x_abs / max(0.08, hw_eff), 0.0, 1.0)
    y_base = spec.eval_body_deck_y(x_abs, z_nom)

    # 1. Luscious full rounded domes over front pontoons (0.798 m) & muscular rear haunches (0.844 m)
    #    plus full front headlamp brow wrapping cleanly around spec.teardrop_headlight_contour!
    if z_nom > 0.72:
        f_arch_z = math.exp(-((z_nom - spec.Z_FRONT_AXLE) / 0.36) ** 2)
        f_arch_u = math.exp(-((u - 0.80) / 0.18) ** 2)
        y_base += 0.036 * f_arch_z * f_arch_u
        hl_z = math.exp(-((z_nom - 1.88) / 0.20) ** 2)
        hl_u = math.exp(-((u - 0.76) / 0.24) ** 2)
        y_base += 0.034 * hl_z * hl_u
    if z_nom < -0.68:
        r_arch_z = math.exp(-((z_nom - spec.Z_REAR_AXLE) / 0.42) ** 2)
        r_arch_u = math.exp(-((u - 0.82) / 0.18) ** 2)
        y_base += 0.042 * r_arch_z * r_arch_u

    # 2. Integral fastback B/C-pillar & flowing sail-panel canopy (z in [-1.74 .. -0.24])!
    #    Flows seamlessly out of the high swollen rear haunches with a sensual valley trough (bonhams_04!)
    if -1.74 < z_nom < -0.18:
        w_fb = spec.smoothstep(-1.74, -1.56, z_nom) * (1.0 - spec.smoothstep(-0.28, -0.18, z_nom))
        cw = spec.cabin_half_w(spec.clamp(z_nom, -1.70, -0.28))
        if x_abs < cw + 0.105:
            y_can = _canopy_dome_y(min(x_abs, cw), spec.clamp(z_nom, -1.70, -0.28))
            fillet = 1.0 - spec.smoothstep(cw - 0.025, cw + 0.105, x_abs)
            y_blend = max(y_base, y_base * (1.0 - fillet) + y_can * fillet)
            y_base = y_base * (1.0 - w_fb) + y_blend * w_fb

    # 3. Crisp, straight, flat-topped integral Kamm ducktail spoiler lip (bonhams_04 & photo4_rear_grid!)
    #    High full rear deck ahead of lip (0.752..0.785) kicking cleanly to 0.775 center -> 0.802 outer ears!
    if z_nom < -1.92:
        duck_k = spec.smoothstep(-1.92, -2.092, z_nom)
        y_duck_target = 0.775 + 0.027 * spec.smoothstep(0.32, 0.94, u)
        y_base = y_base * (1.0 - duck_k) + y_duck_target * duck_k

    return y_base


def _body_surface_point(z_nom, s_ring):
    """Evaluate exact Class-A V3 Pininfarina barrel-sided outer body shell point (x, y, z)."""
    if s_ring <= 0.5:
        sx = 1.0
        u = s_ring * 2.0  # 0 (top center) -> 1 (bottom center)
    else:
        sx = -1.0
        u = (1.0 - s_ring) * 2.0

    hw = spec.half_width(z_nom)
    # Subtle muscular fender swell + generous rounded front nose cheek wrapping 48/48 around V3 teardrop headlights!
    f_flare = 0.012 * math.exp(-((z_nom - spec.Z_FRONT_AXLE) / 0.32) ** 2)
    r_flare = 0.005 * math.exp(-((z_nom - spec.Z_REAR_AXLE) / 0.36) ** 2)
    nose_cheek = 0.132 * math.exp(-((z_nom - 1.96) / 0.20) ** 2)
    hw_eff = hw + f_flare + r_flare + nose_cheek

    # Keep front lower chin full & low under the smiling oval radiator mouth (solid painted lower lip — bonhams_00!)
    yb = spec.y_bot(z_nom) - 0.036 * math.exp(-((z_nom - 2.00) / 0.14) ** 2)
    # Flared outer ducktail spoiler ears reaching |x| = 0.905 m at trailing lip (bonhams_04 & photo4_rear_grid!)
    duck_ear_k = spec.smoothstep(-1.93, -2.092, z_nom)

    if u <= 0.48:
        t = u / 0.48
        ax_frac = math.sin(t * math.pi * 0.5) ** 0.88
        ear_extra = 0.068 * duck_ear_k * (ax_frac ** 3.0)
        x_abs = ax_frac * hw_eff + ear_extra
        y = _body_upper_y(min(x_abs, hw_eff), z_nom, hw_eff)
    elif u <= 0.84:
        t = (u - 0.48) / 0.36
        ear_top = 0.068 * duck_ear_k
        y_top = _body_upper_y(hw_eff, z_nom, hw_eff)

        # Outside |x|>0.61 at the rear tail, outer lower fenders curve cleanly UPWARD around bottom of fat rear tires!
        rear_cut_k = spec.smoothstep(-1.66, -2.092, z_nom)
        y_side_bot = yb + 0.115 * rear_cut_k

        ang = t * math.pi * 0.5
        s_y = math.sin(ang) ** 1.10
        y = y_top * (1.0 - s_y) + y_side_bot * s_y

        # VOLUPTUOUS BARREL-SIDED PININFARINA CROSS-SECTION (bonhams_00, bonhams_01, bonhams_02!):
        # Rounded convex mid-flank barrel swell + dramatic lower rocker inward undercut (NEVER slab-sided!)
        door_k = spec.smoothstep(-0.76, -0.26, z_nom) * (1.0 - spec.smoothstep(0.55, 0.95, z_nom))
        barrel_bulge = (0.028 + 0.012 * door_k) * (math.sin(t * math.pi) ** 0.85) * (1.0 - 0.65 * duck_ear_k)
        tuck = (0.088 + 0.056 * door_k + 0.030 * rear_cut_k) * (t ** 1.85)
        ear_fade = ear_top * (1.0 - spec.smoothstep(0.0, 0.14, t))
        x_abs = max(0.05, hw_eff + ear_fade + barrel_bulge - tuck)

        # REAL PININFARINA CONCAVE BODY-COLORED DOOR INTAKE COVE (bonhams_00 & photo7_exact_grid!):
        # Door trailing flank dips smoothly INWARD (~3.6 cm) toward z=-0.31, y=0.44..0.64 feeding the slim D-slot!
        if -0.38 < z_nom < 0.08 and 0.40 < y < 0.67:
            cove_z = spec.smoothstep(0.08, -0.30, z_nom) * (1.0 - spec.smoothstep(-0.32, -0.38, z_nom))
            cove_y = math.exp(-((y - 0.535) / 0.090) ** 2)
            x_abs -= 0.036 * cove_z * cove_y

        # TINY SMOOTH BODY-COLORED TEARDROP SILL BLISTER near z=-0.34, y=0.14..0.22 (photo7_exact_grid & bonhams_01!)
        if -0.46 < z_nom < -0.22 and 0.13 < y < 0.23:
            bl_z = math.exp(-((z_nom - (-0.34)) / 0.075) ** 2)
            bl_y = math.exp(-((y - 0.175) / 0.032) ** 2)
            x_abs += 0.019 * bl_z * bl_y

        # Smooth rolled concentric fender lip ridge right around front & rear wheel arches!
        for az, ya, ar in (
            (spec.Z_FRONT_AXLE, spec.FRONT_R, FRONT_ARCH_R),
            (spec.Z_REAR_AXLE, spec.REAR_R, REAR_ARCH_R),
        ):
            r_dist = math.hypot(z_nom - az, y - ya)
            if y > ya - 0.07 and abs(r_dist - (ar + 0.014)) < 0.080:
                lip = math.exp(-((r_dist - (ar + 0.014)) / 0.030) ** 2)
                x_abs += 0.008 * lip * (1.0 - 0.45 * t)
    else:
        t = spec.clamp((u - 0.84) / 0.16, 0.0, 1.0)
        rear_cut_k = spec.smoothstep(-1.66, -2.092, z_nom)
        door_k = spec.smoothstep(-0.76, -0.26, z_nom) * (1.0 - spec.smoothstep(0.55, 0.95, z_nom))
        x_side_bot = max(0.05, hw_eff - (0.088 + 0.056 * door_k + 0.030 * rear_cut_k))
        x_abs = max(0.0, x_side_bot * (1.0 - t))
        # Outer rear lower quarters stay smoothly lifted; crisp boxed central apron |x|<=0.61 is sculpted cleanly onto tail!
        y = yb + 0.115 * rear_cut_k * spec.smoothstep(0.54, 0.68, x_abs)

    # Longitudinal planform sculpting:
    z_out = z_nom

    # 1. Gentle Pininfarina front shark-nose rounding (HALF_W_PTS already rounds planform -> preserves full nose cheek!)
    if z_nom > 1.72:
        kf = spec.smoothstep(1.72, spec.Z_NOSE, z_nom)
        z_out -= kf * 0.024 * (max(0.0, x_abs / max(0.15, hw_eff)) ** 2.6)

    # 2. Cantilevered flat-topped Kamm ducktail overhang & DEAD-VERTICAL rear fascia (flush with boxed lower apron!)
    if z_nom < -1.80:
        kr = spec.smoothstep(-1.80, spec.Z_TAIL, z_nom)
        overhang = spec.smoothstep(0.765, 0.705, y)
        y_low_frac = spec.clamp((0.71 - y) / 0.58, 0.0, 1.0)
        z_out += kr * (0.042 * overhang + 0.003 * (y_low_frac ** 1.4))
        z_out += kr * 0.018 * (max(0.0, x_abs / 0.91) ** 3.2)

    return (sx * x_abs, y, z_out)


# ---------------- Master Catmull-Clark Body Shell & BVH Reference ----------------

def _build_master_shell_catmull_clark():
    """Build 100% closed, manifold Catmull-Clark Class-A outer body shell (~180 x 72 smooth verts)."""
    zs = sorted(set(
        [round(float(z), 5) for z in np.linspace(spec.Z_TAIL, spec.Z_NOSE - 0.024, 60)] +
        [
            -2.092, -2.078, -2.055, -2.015, -1.960, -1.910, -1.820, -1.720,
            -1.600, -1.420, -1.320, -1.220, -1.120, -1.020, -0.840, -0.660,
            -0.480, -0.380, -0.340, -0.300, -0.260, -0.180, -0.040,
             0.640,  0.800,  0.900,  0.960,  1.040,  1.110,  1.180,  1.250,
             1.320,  1.420,  1.580,  1.720,  1.850,  1.945,  2.015,  2.058,
        ]
    ))
    ns = 36  # x2 after Catmull-Clark level 1 = 72 circumferential points!

    bm = bmesh.new()
    bm.loops.layers.uv.new("UVMap")
    crease_layer = bm.edges.layers.float.get("crease_edge") or bm.edges.layers.float.new("crease_edge")

    rings = [[_body_surface_point(z_nom, k / float(ns)) for k in range(ns)] for z_nom in zs]
    b_rings = [[bm.verts.new(spec.to_bl(p)) for p in r] for r in rings]
    nr = len(b_rings)

    for ir in range(nr - 1):
        for j in range(ns):
            jn = (j + 1) % ns
            f = bm.faces.new((b_rings[ir][j], b_rings[ir][jn], b_rings[ir + 1][jn], b_rings[ir + 1][j]))
            f.smooth = True

    # Smooth rounded multi-ring shark-nose tip cap reaching exact spec.Z_NOSE = +2.093
    nose_ring = rings[-1]
    c_nose_y = float(np.mean([p[1] for p in nose_ring]))
    nose_tip = (0.0, 0.258, spec.Z_NOSE)
    prev_b = b_rings[-1]
    for frac_r, frac_z in ((0.68, 0.50), (0.34, 0.84)):
        mid_b = []
        for p in nose_ring:
            px = p[0] * frac_r
            py = c_nose_y + (p[1] - c_nose_y) * frac_r
            pz = p[2] + (nose_tip[2] - p[2]) * frac_z
            mid_b.append(bm.verts.new(spec.to_bl((px, py, pz))))
        for j in range(ns):
            jn = (j + 1) % ns
            f = bm.faces.new((prev_b[j], prev_b[jn], mid_b[jn], mid_b[j]))
            f.smooth = True
        prev_b = mid_b
    v_tip = bm.verts.new(spec.to_bl(nose_tip))
    for j in range(ns):
        jn = (j + 1) % ns
        f = bm.faces.new((prev_b[j], prev_b[jn], v_tip))
        f.smooth = True

    # Crisp flat Kamm tail closing cap (multi-ring for ultra-clean rear Booleans!)
    tail_ring = rings[0]
    c_tail_y = 0.470
    prev_t = b_rings[0]
    for frac_r in (0.72, 0.38):
        mid_t = []
        for p in tail_ring:
            px = p[0] * frac_r
            py = c_tail_y + (p[1] - c_tail_y) * frac_r
            overhang = spec.smoothstep(0.765, 0.705, py)
            y_low_frac = spec.clamp((0.71 - py) / 0.58, 0.0, 1.0)
            pz = spec.Z_TAIL + 0.042 * overhang + 0.003 * (y_low_frac ** 1.4)
            mid_t.append(bm.verts.new(spec.to_bl((px, py, pz))))
        for j in range(ns):
            jn = (j + 1) % ns
            f = bm.faces.new((prev_t[jn], prev_t[j], mid_t[j], mid_t[jn]))
            f.smooth = False
        prev_t = mid_t
    v_tc = bm.verts.new(spec.to_bl((0.0, c_tail_y, spec.Z_TAIL + 0.043)))
    for j in range(ns):
        jn = (j + 1) % ns
        f = bm.faces.new((prev_t[jn], prev_t[j], v_tc))
        f.smooth = False

    # Mark crisp Catmull-Clark crease ONLY on the trailing ducktail spoiler lip & Kamm tail rim!
    tail_vset = set(b_rings[0])
    for e in bm.edges:
        if e.verts[0] in tail_vset and e.verts[1] in tail_vset:
            e[crease_layer] = 1.0

    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))

    me_cage = bpy.data.meshes.new("_Ferrari412P_Cage")
    bm.to_mesh(me_cage)
    bm.free()
    obj_cage = bpy.data.objects.new("_Ferrari412P_Cage", me_cage)
    bpy.context.scene.collection.objects.link(obj_cage)

    sub = obj_cage.modifiers.new("CatmullClark", "SUBSURF")
    sub.subdivision_type = "CATMULL_CLARK"
    sub.levels = 1
    sub.render_levels = 1

    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_cage = obj_cage.evaluated_get(depsgraph)
    me_ref = bpy.data.meshes.new("_Ferrari412P_BVH_Ref")
    bm_sm = bmesh.new()
    bm_sm.from_mesh(eval_cage.to_mesh())
    eval_cage.to_mesh_clear()

    bpy.data.objects.remove(obj_cage, do_unlink=True)
    bpy.data.meshes.remove(me_cage, do_unlink=True)

    bmesh.ops.recalc_face_normals(bm_sm, faces=list(bm_sm.faces))
    bm_sm.to_mesh(me_ref)

    me_work = bpy.data.meshes.new("_Karosserie_Work")
    bm_sm.to_mesh(me_work)
    bm_sm.free()

    me_ref.polygons.foreach_set("use_smooth", [True] * len(me_ref.polygons))
    me_work.polygons.foreach_set("use_smooth", [True] * len(me_work.polygons))

    obj_ref = bpy.data.objects.new("_Ferrari412P_BVH_Ref", me_ref)
    bpy.context.scene.collection.objects.link(obj_ref)
    obj_ref["os_name"] = "_Ferrari412P_BVH_Ref"
    obj_ref["os_rolle"] = "karosserie"
    obj_ref["os_gruppe"] = "skip"
    obj_ref["os_tex"] = ""
    obj_ref["os_extra"] = '{"skip_export": true}'

    depsgraph = bpy.context.evaluated_depsgraph_get()
    bvh_ref = BVHTree.FromObject(obj_ref, depsgraph)

    obj_ref.hide_render = True
    try:
        obj_ref.hide_set(True)
    except Exception:
        obj_ref.hide_viewport = True
    return obj_ref, bvh_ref, me_work


# ---------------- BVH Surface Query Helpers ----------------

def _query_top_y(x_abs, z_world, bvh_ref, fallback=None):
    """Exact upper surface Y(abs_x, z_world) queried via BVHTree on the uncut Class-A shell."""
    orig = spec.to_bl((x_abs, 1.60, z_world))
    loc, _nrm, _idx, _dist = bvh_ref.ray_cast(orig, Vector((0.0, 0.0, -1.0)), 1.70)
    if loc is not None:
        return float(loc.z)
    if fallback is not None:
        return float(fallback)
    return spec.eval_body_deck_y(x_abs, z_world)


def _query_side_pt_nrm(sx, y_world, z_world, bvh_ref):
    """Exact outer side point & outward normal in OmegaSim coords at (y_world, z_world)."""
    orig = spec.to_bl((sx * 1.40, y_world, z_world))
    ray_dir = Vector((sx, 0.0, 0.0))
    loc, nrm, _idx, _dist = bvh_ref.ray_cast(orig, ray_dir, 1.35)
    if loc is not None:
        return spec.from_bl(loc), spec.from_bl(nrm)
    hw = spec.half_width(z_world)
    return (sx * hw, y_world, z_world), (sx, 0.0, 0.0)


# ---------------- Louver Pocket Planforms (photo7_exact_grid.png Calibrated — ZERO Bottom Blob!) ----------------

def _louver_pocket_spec():
    """Exact photo7_exact_grid.png louver bank positions (well above lower curves -> ZERO bottom blob!):
      - Front sill behind front wheel arch: 4 slots (y = 0.165..0.312)
      - Mid sill ahead of rear wheel arch:  4 slots (y = 0.165..0.312)
      - Rear fender behind rear wheel arch: 8 slots (y = 0.295..0.605, well above smooth lower fender y=0.15..0.28!)
    """
    return [
        # (name, z_rear, z_front, y_bot, y_top, n_slots, curve_front_arch, curve_rear_arch)
        ("front_sill",  0.635,  0.785, 0.165, 0.312, 4, False, False),
        ("mid_sill",   -0.785, -0.605, 0.165, 0.312, 4, False, True),
        ("rear_fender",-1.955, -1.620, 0.295, 0.605, 8, True,  False),
    ]


def _louver_z_bounds(y, z_rear, z_front, curve_front_arch, curve_rear_arch):
    """Exact (z_lo, z_hi) at height y matching concentric wheel-arch arcs in photo7_exact_grid.png."""
    z_lo, z_hi = z_rear, z_front
    if curve_rear_arch:
        t = spec.clamp((y - 0.165) / (0.312 - 0.165), 0.0, 1.0)
        z_hi = z_front + 0.044 * (t ** 1.15)
        dy = y - spec.REAR_R
        r_clear = REAR_ARCH_R + 0.048
        if abs(dy) < r_clear:
            z_arch = spec.Z_REAR_AXLE + math.sqrt(r_clear * r_clear - dy * dy)
            z_lo = max(z_lo, z_arch)
    if curve_front_arch:
        dy = y - spec.REAR_R
        r_clear = REAR_ARCH_R + 0.052
        if abs(dy) < r_clear:
            z_arch = spec.Z_REAR_AXLE - math.sqrt(r_clear * r_clear - dy * dy)
            z_hi = min(z_front, z_arch)
        # Clean vertical-ish rear trailing edge safely inside the rear quarter corner!
        t = spec.clamp((y - 0.295) / (0.605 - 0.295), 0.0, 1.0)
        z_lo = z_rear + 0.018 * ((1.0 - t) ** 1.3) - 0.014 * t
    return z_lo, z_hi


# ---------------- Exact Watertight Manifold Boolean Cutters ----------------

def _build_all_cutters(bvh_ref):
    """Build ordered list of 100% watertight manifold Boolean difference cutters."""
    cutters = []

    # 1. Four Ultra-Smooth 64-Seg Tight Concentric Wheel-Arch Cutouts (R_front=0.328, R_rear=0.362!)
    bm_wh = bmesh.new()
    uv_wh = bm_wh.loops.layers.uv.new("UVMap")
    for sx in (1.0, -1.0):
        for az, ya, ar, x_in, x_cap_end in (
            (spec.Z_FRONT_AXLE, spec.FRONT_R, FRONT_ARCH_R, 0.54, 0.76),
            (spec.Z_REAR_AXLE,  spec.REAR_R,  REAR_ARCH_R,  0.40, 0.72),
        ):
            n_arc = 64
            prof = []
            for k in range(n_arc + 1):
                ang = math.pi * k / n_arc
                prof.append((ya + ar * math.sin(ang), az + ar * math.cos(ang)))
            prof.append((-0.06, az - ar * 0.96))
            prof.append((-0.06, az + ar * 0.96))

            x_stations = [x_in, x_in + 0.08, (x_in + x_cap_end) * 0.5, x_cap_end, 0.84, 1.15]
            rings = []
            for xr in x_stations:
                ring = []
                for (py, pz) in prof:
                    py_eff = py
                    if xr <= x_cap_end + 0.01 and py > ya:
                        y_cap = _query_top_y(xr, pz, bvh_ref) - 0.024
                        py_eff = max(ya - 0.02, min(py, y_cap))
                    ring.append((sx * xr, py_eff, pz))
                rings.append(ring)
            spec.add_loft(bm_wh, uv_wh, rings, lambda ir, j, nr, ns: (0.5, 0.5), cap_start=True, cap_end=True)
    cutters.append(_make_cutter_obj("_Cut_WheelArches", bm_wh))

    # 2. Wide Smiling Oval Front Radiator Mouth (|x| <= 0.44, cleanly framed by solid painted lower chin lip!)
    #    + Crisp Upper Eyebrow Slot (y = 0.296) + Twin Horizontal Flanking Brake-Duct Cheek Slots (y = 0.264)
    bm_fm = bmesh.new()
    uv_fm = bm_fm.loops.layers.uv.new("UVMap")
    n_m = 48
    mouth_2d = []
    for k in range(n_m):
        ang = 2.0 * math.pi * k / n_m
        ca, sa = math.cos(ang), math.sin(ang)
        x_p = 0.440 * ca
        u_x = abs(ca)
        # Generous smiling oval opening (y ~ 0.175..0.273 at center -> solid ~2.5 cm painted lower chin lip!)
        y_ctr = 0.224 + 0.022 * (u_x ** 2.1)
        h_half = 0.049 * (1.0 - 0.24 * (u_x ** 2.2))
        s_sh = math.copysign(abs(sa) ** 0.80, sa)
        y_p = y_ctr + h_half * s_sh
        mouth_2d.append((x_p, y_p))
    r_back = [(px * 0.94, py, 1.72) for (px, py) in mouth_2d]
    r_mid = [(px, py, 2.04) for (px, py) in mouth_2d]
    r_fwd = [(px * 1.02, py, 2.28) for (px, py) in mouth_2d]
    spec.add_loft(bm_fm, uv_fm, [r_back, r_mid, r_fwd], lambda ir, j, nr, ns: (0.5, 0.5),
                  cap_start=True, cap_end=True)

    for sx in (1.0, -1.0):
        _add_rounded_prism(
            bm_fm, uv_fm,
            (sx * 0.485, 0.264, 1.74), (sx * 0.492, 0.267, 2.24),
            half_w=0.052, half_h=0.013, corner_r=0.011, n_corner=6,
        )
    _add_rounded_prism(
        bm_fm, uv_fm,
        (0.0, 0.296, 1.82), (0.0, 0.298, 2.26),
        half_w=0.092, half_h=0.0080, corner_r=0.0070, n_corner=6,
    )
    cutters.append(_make_cutter_obj("_Cut_FrontMouth", bm_fm))

    # 3. Deep Sunken Central Hood Hot-Air Radiator Extractor Bay (z in [1.04 .. 1.50], |x| < 0.24)
    bm_he = bmesh.new()
    uv_he = bm_he.loops.layers.uv.new("UVMap")
    he_poly = _round_poly_2d([
        (-0.236, 1.040), (0.236, 1.040),
        ( 0.218, 1.500), (-0.218, 1.500),
    ], r_corner=0.028, n_sub=5)
    he_bot, he_mid, he_top = [], [], []
    for (px, pz) in he_poly:
        t_z = spec.clamp((pz - 1.040) / (1.500 - 1.040), 0.0, 1.0)
        y_fl = 0.535 - 0.195 * (t_z ** 0.85)
        he_bot.append((px * 0.93, y_fl, pz))
        he_mid.append((px, y_fl + 0.16, pz))
        he_top.append((px * 1.02, 0.92, pz))
    spec.add_loft(bm_he, uv_he, [he_bot, he_mid, he_top], lambda ir, j, nr, ns: (0.5, 0.5),
                  cap_start=True, cap_end=True)
    cutters.append(_make_cutter_obj("_Cut_HoodExtractor", bm_he))

    # 4. Left & Right Recessed Teardrop Headlight Cavities (exact V3 spec.teardrop_headlight_contour!)
    bm_hl = bmesh.new()
    uv_hl = bm_hl.loops.layers.uv.new("UVMap")
    n_td = 48
    for sx in (1.0, -1.0):
        contour = [spec.teardrop_headlight_contour(sx, 2.0 * math.pi * k / n_td) for k in range(n_td)]
        r_bot, r_mid, r_top = [], [], []
        for (px, pz) in contour:
            yf = _query_top_y(abs(px), pz, bvh_ref)
            t_fwd = spec.clamp((pz - 1.585) / 0.445, 0.0, 1.0)
            cx_t = sx * (0.692 - 0.096 * (t_fwd ** 1.32))
            cz_t = 1.8075
            px_in = cx_t + (px - cx_t) * 0.86
            pz_in = cz_t + (pz - cz_t) * 0.88
            y_bot_lim = spec.y_bot(pz) + 0.072
            y_floor = max(y_bot_lim, yf - 0.160)
            r_bot.append((px_in, y_floor, pz_in))
            r_mid.append((px, yf + 0.008, pz))
            r_top.append((px * 1.01, yf + 0.28, pz))
        spec.add_loft(bm_hl, uv_hl, [r_bot, r_mid, r_top], lambda ir, j, nr, ns: (0.5, 0.5),
                      cap_start=True, cap_end=True)
    cutters.append(_make_cutter_obj("_Cut_Headlights", bm_hl))

    # 5. Open Cockpit Tub Cutout (Far-Forward Horseshoe Cowl z=+0.95 -> B-Pillar Front Edge z=-0.28!)
    bm_ck = bmesh.new()
    uv_ck = bm_ck.loops.layers.uv.new("UVMap")
    ck_2d = []
    for sa in np.linspace(-0.96, 0.96, 24):
        p = canopy_pt(0.985, float(sa), offset=-0.022)
        ck_2d.append((p[0], p[2]))
    for sa in np.linspace(0.96, -0.96, 16):
        p = canopy_pt(0.035, float(sa), offset=-0.022)
        ck_2d.append((p[0], p[2]))
    spec.add_loft(
        bm_ck, uv_ck,
        [
            [(x * 0.94, 0.185, z) for (x, z) in ck_2d],
            [(x,        0.650, z) for (x, z) in ck_2d],
            [(x,        1.200, z) for (x, z) in ck_2d],
        ],
        lambda ir, j, nr, ns: (0.5, 0.5), cap_start=True, cap_end=True,
    )
    cutters.append(_make_cutter_obj("_Cut_Cockpit", bm_ck))

    # 6. Graceful Rounded-Teardrop / Oval Rear Plexiglas V12 Engine Canopy Opening (bonhams_04.png!)
    bm_eng = bmesh.new()
    uv_eng = bm_eng.loops.layers.uv.new("UVMap")
    n_px = 48
    eng_poly = [_teardrop_rear_plex_pt(2.0 * math.pi * k / n_px, scale=1.0) for k in range(n_px)]
    spec.add_loft(
        bm_eng, uv_eng,
        [
            [(x * 0.94, 0.300, z) for (x, z) in eng_poly],
            [(x,        0.790, z) for (x, z) in eng_poly],
            [(x * 1.02, 1.220, z) for (x, z) in eng_poly],
        ],
        lambda ir, j, nr, ns: (0.5, 0.5), cap_start=True, cap_end=True,
    )
    cutters.append(_make_cutter_obj("_Cut_EngineCover", bm_eng))

    # 6b. Twin Crisp Thin Horizontal Rear-Deck Hot-Air Extraction Slots Ahead of Ducktail (z ~ -1.82, bonhams_04!)
    bm_dv = bmesh.new()
    uv_dv = bm_dv.loops.layers.uv.new("UVMap")
    for sx in (1.0, -1.0):
        slot_poly = _round_poly_2d([
            (sx * 0.055, -1.842), (sx * 0.345, -1.842),
            (sx * 0.345, -1.810), (sx * 0.055, -1.810),
        ], r_corner=0.011, n_sub=4)
        spec.add_loft(
            bm_dv, uv_dv,
            [
                [(x, 0.690, z) for (x, z) in slot_poly],
                [(x, 0.785, z) for (x, z) in slot_poly],
                [(x, 0.900, z) for (x, z) in slot_poly],
            ],
            lambda ir, j, nr, ns: (0.5, 0.5), cap_start=True, cap_end=True,
        )
    cutters.append(_make_cutter_obj("_Cut_RearDeckSlots", bm_dv))

    # 7. Real Pininfarina Slim Vertical Rounded-D Side Intake Slot Nestled Inside the Concave Door Cove!
    #    ONLY ~0.042 m wide x 0.155 m tall (bonhams_00 & photo7_exact_grid — NO ugly arrowhead!)
    bm_si = bmesh.new()
    uv_si = bm_si.loops.layers.uv.new("UVMap")
    for sx in (1.0, -1.0):
        n_d = 24
        d_rings = []
        # Slim forward-facing rounded-D slot opening right behind z=-0.305 concave door lip!
        for z_pos, x_in, x_out, y_lo, y_hi in (
            (-0.308, 0.720, 0.905, 0.458, 0.608),
            (-0.345, 0.695, 0.875, 0.464, 0.602),
            (-0.395, 0.680, 0.820, 0.478, 0.588),
        ):
            ym = 0.5 * (y_lo + y_hi)
            yh = 0.5 * (y_hi - y_lo)
            ring = []
            for k in range(n_d):
                ang = 2.0 * math.pi * k / n_d
                ca, sa = math.cos(ang), math.sin(ang)
                if ca >= 0.0:
                    x_a = x_in + (x_out - x_in) * (0.30 + 0.70 * (ca ** 0.82))
                else:
                    x_a = x_in + (x_out - x_in) * (0.30 * (1.0 + ca) ** 1.35)
                y_p = ym + yh * sa
                ring.append((sx * x_a, y_p, z_pos))
            d_rings.append(ring)
        spec.add_loft(bm_si, uv_si, d_rings, lambda ir, j, nr, ns: (0.5, 0.5), cap_start=True, cap_end=True)
    cutters.append(_make_cutter_obj("_Cut_SideIntakes", bm_si))

    # 8. Six Surface-Conformal Recessed Cooling Louver Pockets (4 front + 4 mid + 8 rear at y=0.295..0.605!)
    bm_lv = bmesh.new()
    uv_lv = bm_lv.loops.layers.uv.new("UVMap")
    for sx in (1.0, -1.0):
        for (_lname, z_r, z_f, y_b, y_t, _nsl, c_fa, c_ra) in _louver_pocket_spec():
            ny_p = 18
            ys_up = list(np.linspace(y_b, y_t, ny_p))
            perim_yz = []
            for yy in ys_up:
                z0, _ = _louver_z_bounds(yy, z_r, z_f, c_fa, c_ra)
                perim_yz.append((yy, z0))
            for yy in reversed(ys_up):
                _, z1 = _louver_z_bounds(yy, z_r, z_f, c_fa, c_ra)
                perim_yz.append((yy, z1))
            r_in, r_mid, r_out = [], [], []
            for (yy, zz) in perim_yz:
                p_s, n_s = _query_side_pt_nrm(sx, yy, zz, bvh_ref)
                pv = Vector(p_s)
                nv = Vector(n_s)
                if nv.length < 1e-6:
                    nv = Vector((sx, 0.0, 0.0))
                else:
                    nv.normalize()
                # Clean 26 mm pocket depth -> 22 mm dark backing sits 8 mm behind 14 mm slats (ZERO poke-through!)
                p_i = pv - nv * 0.026
                p_o = pv + nv * 0.055
                r_in.append((p_i.x, p_i.y, p_i.z))
                r_mid.append((pv.x, pv.y, pv.z))
                r_out.append((p_o.x, p_o.y, p_o.z))
            spec.add_loft(bm_lv, uv_lv, [r_in, r_mid, r_out], lambda ir, j, nr, ns: (0.5, 0.5),
                          cap_start=True, cap_end=True)
    cutters.append(_make_cutter_obj("_Cut_Louvers", bm_lv))

    # 9. Rear Fascia Open Spare-Wheel Bay + Twin Upper Curved Trapezoidal Grilles + Lower Vent & Exhaust Notches
    bm_rb = bmesh.new()
    uv_rb = bm_rb.loops.layers.uv.new("UVMap")

    # 9a. Crisp open central spare-wheel bay (|x| <= 0.365, y in [0.365 .. 0.615], R = 0.032 — clean behind V12!)
    _add_rounded_prism(
        bm_rb, uv_rb,
        (0.0, 0.5 * (spec.REAR_BAY_Y_BOT + spec.REAR_BAY_Y_TOP), -2.28),
        (0.0, 0.5 * (spec.REAR_BAY_Y_BOT + spec.REAR_BAY_Y_TOP), -1.68),
        half_w=spec.REAR_BAY_HALF_W,
        half_h=0.5 * (spec.REAR_BAY_Y_TOP - spec.REAR_BAY_Y_BOT),
        corner_r=0.032, n_corner=8,
    )

    # 9b. Twin upper curved-trapezoidal grille pockets right under the straight Kamm spoiler lip (photo4_rear_grid!)
    for sx in (1.0, -1.0):
        trap_2d = _round_poly_2d([
            (sx * 0.385, 0.652),
            (sx * 0.660, 0.644),
            (sx * 0.812, 0.594),
            (sx * 0.814, 0.728),
            (sx * 0.755, 0.748),
            (sx * 0.385, 0.748),
        ], r_corner=0.018, n_sub=4)
        spec.add_loft(
            bm_rb, uv_rb,
            [
                [(x, y, -2.26) for (x, y) in trap_2d],
                [(x, y, -2.04) for (x, y) in trap_2d],
                [(x * 0.99, y, -1.970) for (x, y) in trap_2d],
            ],
            lambda ir, j, nr, ns: (0.5, 0.5), cap_start=True, cap_end=True,
        )

        # Quad-exhaust clearance pockets behind lower boxed apron (EXHAUST_X = 0.292)
        _add_rounded_prism(
            bm_rb, uv_rb,
            (sx * spec.EXHAUST_X, 0.192, -2.24),
            (sx * spec.EXHAUST_X, 0.192, -1.86),
            half_w=0.038, half_h=0.072, corner_r=0.032, n_corner=6,
        )

    # 9c. Recessed central dark horizontal vent slot between tail straps (photo4_rear_grid!)
    _add_rounded_prism(
        bm_rb, uv_rb,
        (0.0, 0.242, -2.24), (0.0, 0.242, -1.95),
        half_w=0.182, half_h=0.016, corner_r=0.013, n_corner=6,
    )
    cutters.append(_make_cutter_obj("_Cut_RearBay", bm_rb))

    return cutters


# ---------------- Side Window Contour & Sculpted Body Additions ----------------

def _side_window_outline(sx, n_per_edge=12):
    """Sleek horizontal 2.1:1 rounded-trapezoid side window aperture (photo7_exact_grid & bonhams_01!).

    Sits cleanly BELOW the ~9.2 cm solid painted roof cant-rail (sa = 0.415 -> y = 0.960 m)
    and spans z ~ -0.28 .. +0.32 m (0.60 m long x 0.28 m tall!).
    """
    corners = [
        (0.042, 0.415),  # Rear top under painted roof cant-rail (z ~ -0.28, y ~ 0.960)
        (0.415, 0.415),  # Front top behind solid painted A-pillar (z ~ +0.19, y ~ 0.955)
        (0.840, 0.952),  # Front bottom behind solid painted A-pillar (z ~ +0.32, y ~ 0.680)
        (0.042, 0.952),  # Rear bottom ahead of wide painted B-pillar (z ~ -0.28, y ~ 0.682)
    ]
    poly = _round_poly_2d(corners, r_corner=0.045, n_sub=max(4, n_per_edge // 2))
    return [(sz, sx * sa) for (sz, sa) in poly]


def _add_boxed_lower_rear_apron(bm_body, uv_body):
    """Add crisp flat-bottomed vertical boxed lower rear valence (|x| <= 0.61 m, y = 0.135 m — photo4 & bonhams_04!).

    Flush coplanar with the vertical Kamm tail fascia at z = -2.049, with crisp vertical side edges at |x| = 0.608 m,
    flat horizontal bottom at y = 0.135 m, clean exhaust bays at x = +-0.292 m, and recessed central horizontal slot.
    """
    z_front = -2.045
    z_back = -1.945
    y_bot = 0.135
    y_top = 0.365
    ex_x = spec.EXHAUST_X  # 0.292
    ex_hw = 0.040
    ex_y_top = 0.258

    # 1. Left & Right outer skirt wings (|x| in [ex_x + ex_hw .. 0.608], full height y = 0.135..0.365)
    for sx in (1.0, -1.0):
        x0 = sx * (ex_x + ex_hw)
        x1 = sx * 0.608
        cx = 0.5 * (x0 + x1)
        wx = abs(x1 - x0)
        _add_bevel_box(
            bm_body, uv_body,
            (cx, 0.5 * (y_bot + y_top), 0.5 * (z_front + z_back)),
            (wx, y_top - y_bot, abs(z_front - z_back)),
            uv_tile=(0, 0), bevel_w=0.0025,
        )
        # Clean upper bridge strip directly above each exhaust notch (y = ex_y_top..y_top)
        _add_bevel_box(
            bm_body, uv_body,
            (sx * ex_x, 0.5 * (ex_y_top + y_top), 0.5 * (z_front + z_back)),
            (ex_hw * 2.0 + 0.004, y_top - ex_y_top, abs(z_front - z_back)),
            uv_tile=(0, 0), bevel_w=0.0020,
        )

    # 2. Central lower valance panel between the two exhaust pairs (|x| <= ex_x - ex_hw = 0.252)
    c_hw = ex_x - ex_hw  # 0.252
    _add_bevel_box(
        bm_body, uv_body,
        (0.0, 0.5 * (y_bot + 0.228), 0.5 * (z_front + z_back)),
        (c_hw * 2.0, 0.228 - y_bot, abs(z_front - z_back)),
        uv_tile=(0, 0), bevel_w=0.0025,
    )
    _add_bevel_box(
        bm_body, uv_body,
        (0.0, 0.5 * (0.256 + y_top), 0.5 * (z_front + z_back)),
        (c_hw * 2.0, y_top - 0.256, abs(z_front - z_back)),
        uv_tile=(0, 0), bevel_w=0.0025,
    )
    for sx in (1.0, -1.0):
        _add_bevel_box(
            bm_body, uv_body,
            (sx * 0.217, 0.242, 0.5 * (z_front + z_back)),
            (0.070, 0.034, abs(z_front - z_back)),
            uv_tile=(0, 0), bevel_w=0.0020,
        )


def _add_body_sculpted_additions(bm_body, uv_body, bvh_ref):
    """Add solid painted roof + cant-rail, solid painted A-pillars, boxed lower rear apron,
    central nose septum, sleek chin winglets, fender bullet mirrors & 8/4/4 beveled louver slats."""
    swatch_faces = set()

    # 1. Domed Cabin Roof Crown + Solid Painted Roof Cant-Rail (~9.2 cm tall above side window — bonhams_01!)
    #    Spans |sa| <= 0.415 (y = 0.960 .. 1.055 m!), meeting the integral B-pillar header seamlessly at sz=-0.03!
    roof_sz = np.linspace(-0.03, 0.465, 18)
    roof_sa = np.linspace(-0.420, 0.420, 26)
    roof_out = [[canopy_pt(float(sz), float(sa), offset=0.000) for sa in roof_sa] for sz in roof_sz]
    roof_in = [[canopy_pt(float(sz), float(sa), offset=-0.020) for sa in roof_sa] for sz in roof_sz]
    _ro, ri, _rr = _add_thick_patch(bm_body, uv_body, roof_out, roof_in, smooth_outer=True, smooth_rim=False)
    swatch_faces.update(ri)

    # 2. Solid Painted Body-Colored Curved A-Pillars (~4.6 cm wide — bonhams_00 & photo7_exact_grid!)
    #    Sweeps continuously from roof cant-rail corner (sz=0.445, |sa|=0.405) down into cowl (sz=0.915, |sa|=0.985)!
    for sx in (1.0, -1.0):
        a_t = np.linspace(0.0, 1.0, 16)
        w_t = np.linspace(-1.0, 1.0, 5)
        a_out, a_in = [], []
        for tt in a_t:
            sz_c = 0.438 + 0.465 * tt
            sa_c = 0.405 + 0.580 * (tt ** 0.94)
            row_o, row_i = [], []
            for wt in w_t:
                # Crisp ~4.6 cm solid painted curved Pininfarina A-pillar!
                sz_p = spec.clamp(sz_c + 0.034 * wt, 0.0, 1.0)
                sa_p = spec.clamp(sa_c - 0.022 * wt, 0.0, 1.0)
                row_o.append(canopy_pt(sz_p, sx * sa_p, offset=0.0012))
                row_i.append(canopy_pt(sz_p, sx * sa_p, offset=-0.020))
            a_out.append(row_o)
            a_in.append(row_i)
        _ao, ai, ar = _add_thick_patch(bm_body, uv_body, a_out, a_in, smooth_outer=True, smooth_rim=False)
        swatch_faces.update(ai)
        swatch_faces.update(ar)

        # Smooth painted rounded-corner gussets bridging roof cant-rail -> A-pillar & roof cant-rail -> B-pillar
        # so the painted side-window surround reads as one seamless stamped aluminum roof arch!
        for sz_g0, sz_g1 in ((0.00, 0.065), (0.390, 0.455)):
            g_out, g_in = [], []
            for u_g in np.linspace(0.0, 1.0, 5):
                sz_v = sz_g0 + (sz_g1 - sz_g0) * float(u_g)
                # Taper softly into window corner
                sa_hi = 0.470 if (sz_g0 < 0.1 and u_g < 0.4) or (sz_g0 > 0.2 and u_g > 0.6) else 0.425
                g_out.append([canopy_pt(sz_v, sx * float(sa), offset=0.0002) for sa in np.linspace(0.395, sa_hi, 4)])
                g_in.append([canopy_pt(sz_v, sx * float(sa), offset=-0.019) for sa in np.linspace(0.395, sa_hi, 4)])
            _go, gi, gr = _add_thick_patch(bm_body, uv_body, g_out, g_in, smooth_outer=True, smooth_rim=False)
            swatch_faces.update(gi)
            swatch_faces.update(gr)

    # 2b. Crisp Vertical Flat-Bottomed Boxed Lower Rear Valence (|x| <= 0.61 m, y = 0.135 m — photo4 & bonhams_04!)
    #     NOT added to swatch_faces so REAR UV island projects the blue center racing stripe straight down it!
    _add_boxed_lower_rear_apron(bm_body, uv_body)

    # 2c. Slender Vertical Central Body-Colored Radiator Mouth Septum (contained cleanly inside painted mouth lips!)
    faces_before_sep = set(bm_body.faces)
    _add_bevel_box(
        bm_body, uv_body,
        (0.0, 0.224, 2.012), (0.015, 0.094, 0.050),
        rot_euler=(-0.18, 0.0, 0.0), uv_tile=(0, 0), bevel_w=0.0022,
    )
    for f in bm_body.faces:
        if f not in faces_before_sep:
            swatch_faces.add(f)

    # 3. Sculpted Sleek Knife-Edge Lower Front Cheek Aero Winglets (z = 1.66 .. 2.02 — bonhams_00 & photo14!)
    faces_before_wings = set(bm_body.faces)
    for sx in (1.0, -1.0):
        w_rings = []
        n_w = 18
        for i in range(n_w):
            t = i / float(n_w - 1)
            z_w = 2.018 - 0.360 * t
            y_w = 0.195 + 0.044 * (t ** 1.05)
            p_side, _ = _query_side_pt_nrm(sx, y_w, z_w, bvh_ref)
            x_root = abs(p_side[0]) - 0.024
            span = 0.042 * (math.sin(math.pi * (0.06 + 0.88 * t)) ** 0.82)
            x_tip = abs(p_side[0]) + span
            th_root = 0.0058 * (1.0 - 0.25 * t)
            th_tip = 0.0016
            dy_tip = 0.009 * math.sin(math.pi * (0.12 + 0.78 * t))
            ring = [
                (sx * x_root,                 y_w + th_root, z_w),
                (sx * (x_root + span * 0.55), y_w + th_root * 0.72 + dy_tip * 0.45, z_w),
                (sx * (x_tip - 0.005),        y_w + th_tip * 1.45 + dy_tip * 0.92, z_w),
                (sx * x_tip,                  y_w + th_tip * 0.35 + dy_tip, z_w),
                (sx * x_tip,                  y_w - th_tip * 0.35 + dy_tip, z_w),
                (sx * (x_tip - 0.005),        y_w - th_tip * 1.35 + dy_tip * 0.92, z_w),
                (sx * (x_root + span * 0.55), y_w - th_root * 0.72 + dy_tip * 0.45, z_w),
                (sx * x_root,                 y_w - th_root, z_w),
            ]
            w_rings.append(ring)
        spec.add_loft(bm_body, uv_body, w_rings, lambda ir, j, nr, ns: (0.5, 0.5), cap_start=True, cap_end=True)
    for f in bm_body.faces:
        if f not in faces_before_wings:
            swatch_faces.add(f)

    # 4. Sleek Aerodynamic Teardrop Body-Colored Bullet Mirrors on Front Fender Crests (spec.MIRROR_L/R_POS!)
    faces_before_mirrors = set(bm_body.faces)
    mirror_glass_specs = []
    for sx, mpos in ((1.0, spec.MIRROR_L_POS), (-1.0, spec.MIRROR_R_POS)):
        mx, my, mz = mpos
        y_fender = _query_top_y(abs(mx), mz, bvh_ref) - 0.008
        _add_ellip_tube(
            bm_body, uv_body,
            [
                (mx, y_fender, mz + 0.004),
                (mx, 0.5 * (y_fender + my - 0.018), mz + 0.002),
                (mx, my - 0.020, mz),
            ],
            [(0.015, 0.028), (0.011, 0.022), (0.010, 0.018)],
            n_seg=20, uv_fn=lambda ir, j, nr, ns: (0.5, 0.5),
        )
        pod_c = np.array([mx, my, mz], dtype=np.float64)
        yaw = -sx * 0.13
        cyw, syw = math.cos(yaw), math.sin(yaw)
        pod_prof = [
            ( 0.062, 0.004, 0.003),
            ( 0.050, 0.019, 0.015),
            ( 0.032, 0.033, 0.026),
            ( 0.008, 0.042, 0.033),
            (-0.018, 0.045, 0.035),
            (-0.042, 0.043, 0.033),
            (-0.054, 0.039, 0.030),
            (-0.054, 0.035, 0.027),
            (-0.044, 0.034, 0.026),
        ]
        pod_rings = []
        for (dz_p, rx_p, ry_p) in pod_prof:
            ring = []
            for k in range(28):
                ang = 2.0 * math.pi * k / 28
                lx = rx_p * math.cos(ang)
                ly = ry_p * math.sin(ang)
                lz = dz_p
                ring.append((
                    float(pod_c[0] + lx * cyw + lz * syw),
                    float(pod_c[1] + ly),
                    float(pod_c[2] - lx * syw + lz * cyw),
                ))
            pod_rings.append(ring)
        spec.add_loft(bm_body, uv_body, pod_rings, lambda ir, j, nr, ns: (0.5, 0.5), cap_start=True, cap_end=True)
        mirror_glass_specs.append((pod_c, cyw, syw))

    for f in bm_body.faces:
        if f not in faces_before_mirrors:
            swatch_faces.add(f)

    # 5. Real 3D Surface-Conformal Beveled Painted Cooling Louver Slats (4 front + 4 mid + 8 rear at y=0.295..0.605!)
    for sx in (1.0, -1.0):
        for (_lname, z_r, z_f, y_b, y_t, n_slots, c_fa, c_ra) in _louver_pocket_spec():
            span_y = y_t - y_b
            step_y = span_y / float(n_slots)
            slat_h = step_y * 0.52
            for islat in range(1, n_slots):
                yc_slat = y_b + islat * step_y
                z0, z1 = _louver_z_bounds(yc_slat, z_r, z_f, c_fa, c_ra)
                if z1 - z0 < 0.04:
                    continue
                zs_slat = np.linspace(z0 - 0.003, z1 + 0.003, 11)
                slat_rings = []
                for zz in zs_slat:
                    p_s, n_s = _query_side_pt_nrm(sx, yc_slat, float(zz), bvh_ref)
                    pv = Vector(p_s)
                    nv = Vector(n_s)
                    if nv.length < 1e-6:
                        nv = Vector((sx, 0.0, 0.0))
                    else:
                        nv.normalize()
                    up = Vector((0.0, 1.0, 0.0))
                    hh = slat_h * 0.5
                    # Flush painted louver blade sitting cleanly ahead of -22 mm dark backing (8 mm clearance!)
                    pts_c = [
                        pv - nv * 0.0004 + up * (hh * 0.85),
                        pv + nv * 0.0006 + up * (hh * 0.15),
                        pv - nv * 0.0004 - up * (hh * 0.85),
                        pv - nv * 0.0135 - up * (hh * 0.48),
                        pv - nv * 0.0135 + up * (hh * 0.92),
                        pv - nv * 0.0030 + up * (hh * 1.02),
                    ]
                    slat_rings.append([(q.x, q.y, q.z) for q in pts_c])
                spec.add_loft(bm_body, uv_body, slat_rings, lambda ir, j, nr, ns: (0.5, 0.5),
                              cap_start=True, cap_end=True, smooth=False)

    return swatch_faces, mirror_glass_specs


# ---------------- Dark Inner Cavity Liners & Slim Flush Gaskets (Body_Liners) ----------------

def _build_body_liners(mats, tex_files, bvh_ref):
    """Build dark satin-black wheelwell liners, inner headlamp buckets, louver backings,
    full-height dark engine bay shroud, hood extractor bay & slim flush gaskets."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    # 1. Full-Height Dark Recessed Inner Wheelwell Liners (64-seg concentric to tight V3 arches!)
    for sx in (1.0, -1.0):
        for az, ya, ar, x_in, x_out_max in (
            (spec.Z_FRONT_AXLE, spec.FRONT_R, FRONT_ARCH_R - 0.004, 0.545, 0.850),
            (spec.Z_REAR_AXLE,  spec.REAR_R,  REAR_ARCH_R  - 0.004, 0.405, 0.880),
        ):
            n_arc = 56
            prof_yz = [(0.140, az + ar * 0.94)]
            for k in range(n_arc + 1):
                ang = math.pi * k / n_arc
                prof_yz.append((ya + math.sin(ang) * ar, az + math.cos(ang) * ar))
            prof_yz.append((0.140, az - ar * 0.94))

            grid = []
            for frac_x in (1.0, 0.5, 0.0):
                row = []
                for (py, pz) in prof_yz:
                    p_side, _ = _query_side_pt_nrm(sx, max(py, 0.18), pz, bvh_ref)
                    x_outer = min(x_out_max, abs(p_side[0]) - 0.015)
                    if py < ya:
                        t_lo = spec.clamp((ya - py) / max(0.05, ya - 0.13), 0.0, 1.0)
                        x_outer -= 0.032 * (t_lo ** 1.4)
                    xr = x_in + (max(x_in + 0.02, x_outer) - x_in) * frac_x
                    py_eff = py
                    if py > ya:
                        y_cap = _query_top_y(xr, pz, bvh_ref) - 0.024
                        py_eff = max(ya - 0.01, min(py, y_cap))
                    row.append((sx * xr, py_eff, pz))
                grid.append(row)
            _add_grid_patch(
                bm, uv, grid,
                uv_fn=lambda r, c, nr, nc: spec.tile_uv(0, 1, c / max(1, nc - 1), r / max(1, nr - 1)),
                smooth=True, flip=(sx < 0),
            )
            ri = grid[-1]
            v_ctr = bm.verts.new(spec.to_bl((sx * x_in, 0.150, az)))
            v_arc = [bm.verts.new(spec.to_bl(p)) for p in ri]
            for k in range(len(v_arc) - 1):
                tri = (v_ctr, v_arc[k], v_arc[k + 1]) if sx > 0 else (v_ctr, v_arc[k + 1], v_arc[k])
                try:
                    f = bm.faces.new(tri)
                    f.smooth = False
                    for lp in f.loops:
                        lp[uv].uv = spec.tile_uv(0, 3, 0.5, 0.5)
                except ValueError:
                    pass

    # 2. Smooth Satin-Black Inner Teardrop Headlight Bucket Liners (strictly nested inside Boolean walls!)
    n_td = 40
    for sx in (1.0, -1.0):
        contour = [spec.teardrop_headlight_contour(sx, 2.0 * math.pi * k / n_td) for k in range(n_td)]
        r_top, r_mid, r_bot = [], [], []
        for (px, pz) in contour:
            yf = _query_top_y(abs(px), pz, bvh_ref)
            t_fwd = spec.clamp((pz - 1.585) / 0.445, 0.0, 1.0)
            cx_t = sx * (0.692 - 0.096 * (t_fwd ** 1.32))
            cz_t = 1.8075
            px_t = cx_t + (px - cx_t) * 0.945
            pz_t = cz_t + (pz - cz_t) * 0.950
            px_m = cx_t + (px - cx_t) * 0.885
            pz_m = cz_t + (pz - cz_t) * 0.900
            px_b = cx_t + (px - cx_t) * 0.835
            pz_b = cz_t + (pz - cz_t) * 0.855
            y_fl = max(spec.y_bot(pz) + 0.082, yf - 0.150)
            r_top.append((px_t, yf - 0.005, pz_t))
            r_mid.append((px_m, 0.5 * (yf + y_fl), pz_m))
            r_bot.append((px_b, y_fl, pz_b))
        spec.add_loft(
            bm, uv, [r_bot, r_mid, r_top],
            uv_fn=lambda ir, j, nr, ns: spec.tile_uv(0, 1, j / max(1, ns), ir / max(1, nr - 1)),
            cap_start=True, cap_end=False, smooth=True,
        )

    # 3. Dark Charcoal Louver Backing Pockets (inset 4 mm inside borders & -22 mm deep -> ZERO bottom blob!)
    for sx in (1.0, -1.0):
        for (_lname, z_r, z_f, y_b, y_t, _nsl, c_fa, c_ra) in _louver_pocket_spec():
            grid_bk = []
            for yy in np.linspace(y_b + 0.004, y_t - 0.004, 12):
                z0, z1 = _louver_z_bounds(float(yy), z_r, z_f, c_fa, c_ra)
                row = []
                for zz in np.linspace(z0 + 0.004, z1 - 0.004, 9):
                    p_s, n_s = _query_side_pt_nrm(sx, float(yy), float(zz), bvh_ref)
                    pv = Vector(p_s)
                    nv = Vector(n_s)
                    if nv.length < 1e-6:
                        nv = Vector((sx, 0.0, 0.0))
                    else:
                        nv.normalize()
                    pb = pv - nv * 0.022
                    row.append((pb.x, pb.y, pb.z))
                grid_bk.append(row)
            _add_grid_patch(
                bm, uv, grid_bk,
                uv_fn=lambda r, c, nr, nc: spec.tile_uv(0, 3, 0.5, 0.5),
                smooth=True, flip=(sx < 0),
            )

    # 4. Dark Recessed Backing Baffle Strictly Inside Slim Pininfarina D-Intake Slot
    for sx in (1.0, -1.0):
        _add_bevel_box(bm, uv, (sx * 0.745, 0.533, -0.382), (0.095, 0.130, 0.016), uv_tile=(0, 3), bevel_w=0.002)

    # 4b. Full-Height Surface-Conformal Dark Satin Charcoal / Cast-Aluminum Rear V12 Engine Bay Shroud!
    n_px = 44
    eng_shroud_poly = [_teardrop_rear_plex_pt(2.0 * math.pi * k / n_px, scale=0.985) for k in range(n_px)]
    r_eb_top, r_eb_mid, r_eb_bot = [], [], []
    for (px, pz) in eng_shroud_poly:
        y_deck_p = _query_top_y(abs(px), pz, bvh_ref)
        r_eb_top.append((px, y_deck_p - 0.007, pz))
        r_eb_mid.append((px * 0.975, 0.60, pz))
        r_eb_bot.append((px * 0.945, 0.305, pz))
    spec.add_loft(
        bm, uv, [r_eb_bot, r_eb_mid, r_eb_top],
        uv_fn=lambda ir, j, nr, ns: spec.tile_uv(3 if ir == 2 else 0, 0 if ir == 2 else 3, j / max(1, ns), ir / 2.0),
        cap_start=True, cap_end=False, smooth=True,
    )
    # Pitch-black angled backing plates beneath twin rear-deck hot-air extraction slots (zero overhead glare!)
    for sx in (1.0, -1.0):
        _add_bevel_box(bm, uv, (sx * 0.200, 0.722, -1.826), (0.295, 0.014, 0.042),
                       rot_euler=(0.38, 0.0, 0.0), uv_tile=(0, 3), bevel_w=0.002)

    # 5. Full 5-Sided Dark Matte Recessed Hood Radiator Extractor Bay (surface-conformal rear wall!)
    _add_bevel_box(bm, uv, (0.0, 0.405, 1.270), (0.45, 0.020, 0.46), rot_euler=(-0.34, 0.0, 0.0),
                   uv_tile=(0, 3), bevel_w=0.003)
    for sx in (1.0, -1.0):
        _add_bevel_box(bm, uv, (sx * 0.228, 0.505, 1.270), (0.016, 0.22, 0.46), uv_tile=(0, 1), bevel_w=0.002)
    he_xs = np.linspace(-0.230, 0.230, 13)
    he_rear_top = [(float(x), _query_top_y(abs(float(x)), 1.046, bvh_ref) - 0.003, 1.046) for x in he_xs]
    he_rear_bot = [(float(x) * 0.94, 0.490, 1.046) for x in he_xs]
    _add_grid_patch(
        bm, uv, [he_rear_bot, he_rear_top],
        uv_fn=lambda r, c, nr, nc: spec.tile_uv(0, 1, c / max(1, nc - 1), r / max(1, nr - 1)),
        smooth=True, flip=False,
    )
    _add_bevel_box(bm, uv, (0.0, 0.455, 1.488), (0.430, 0.210, 0.018), uv_tile=(0, 1), bevel_w=0.002)

    # 6. Dark Front Radiator Mouth Inner Tunnel & Flanking Brake-Duct Backers (strictly inside chin!)
    _add_bevel_box(bm, uv, (0.0, 0.224, 1.78), (0.84, 0.094, 0.03), uv_tile=(3, 3), bevel_w=0.003)
    for sx in (1.0, -1.0):
        _add_bevel_box(bm, uv, (sx * 0.486, 0.265, 1.79), (0.112, 0.030, 0.025), uv_tile=(0, 3), bevel_w=0.002)
    _add_bevel_box(bm, uv, (0.0, 0.297, 1.85), (0.188, 0.020, 0.020), uv_tile=(0, 3), bevel_w=0.002)

    # 7. Flush Recessed Inner Spare-Wheel Bay Liner (cleanly behind V12 bay z=-1.68, NO protruding black frame!)
    _add_bevel_box(bm, uv, (0.0, 0.490, -1.685), (0.72, 0.252, 0.022), uv_tile=(0, 3), bevel_w=0.003)
    _add_bevel_box(bm, uv, (0.0, spec.REAR_BAY_Y_BOT + 0.004, -1.845), (0.71, 0.014, 0.34), uv_tile=(0, 3), bevel_w=0.002)
    _add_bevel_box(bm, uv, (0.0, spec.REAR_BAY_Y_TOP - 0.004, -1.845), (0.71, 0.014, 0.34), uv_tile=(0, 3), bevel_w=0.002)
    for sx in (1.0, -1.0):
        _add_bevel_box(bm, uv, (sx * (spec.REAR_BAY_HALF_W - 0.005), 0.490, -1.845), (0.014, 0.248, 0.34),
                       uv_tile=(0, 3), bevel_w=0.002)
        _add_bevel_box(bm, uv, (sx * 0.600, 0.680, -1.980), (0.41, 0.145, 0.020), uv_tile=(0, 3), bevel_w=0.002)
    _add_bevel_box(bm, uv, (0.0, 0.242, -1.965), (0.360, 0.032, 0.020), uv_tile=(0, 3), bevel_w=0.002)

    # 8. Slim Satin-Black Rubber Gaskets Flush Around Wrap-Around Windshield & Teardrop Rear Plexiglas Canopy
    ws_bot = [canopy_pt(0.992, float(sa), offset=0.0018) for sa in np.linspace(-0.98, 0.98, 34)]
    ws_top = [canopy_pt(0.456, float(sa), offset=0.0004) for sa in np.linspace(-0.42, 0.42, 20)]
    spec.add_tube(bm, uv, ws_bot, 0.0065, n_seg=12, uv_fn=lambda ir, j, nr, ns: spec.tile_uv(0, 1, 0.5, 0.5))
    spec.add_tube(bm, uv, ws_top, 0.0045, n_seg=12, uv_fn=lambda ir, j, nr, ns: spec.tile_uv(0, 1, 0.5, 0.5))

    # Ultra-slim flush black rubber gasket hugging the graceful rounded-teardrop rear Plexiglas canopy (bonhams_04!)
    plex_rim = []
    for k in range(49):
        px, pz = _teardrop_rear_plex_pt(2.0 * math.pi * (k % 48) / 48.0, scale=1.000)
        plex_rim.append((px, _query_top_y(abs(px), pz, bvh_ref) - 0.0004, pz))
    spec.add_tube(bm, uv, plex_rim, 0.0030, n_seg=10, cap_start=False, cap_end=False,
                  uv_fn=lambda ir, j, nr, ns: spec.tile_uv(0, 1, 0.5, 0.5))

    return spec.finish_obj(
        bm, "Body_Liners", mats["details"], "anbau",
        tex_fn=tex_files["details"], sharp_deg=44.0,
    )


# ---------------- Paper-Thin Flush Aluminum Ribbons, Headlamp Bezels & Mirror Discs (Body_Trim_Chrome) ----------------

def _build_body_trim_chrome(mats, tex_files, bvh_ref, mirror_glass_specs):
    """Build razor-slim flush headlamp bezels, PAPER-THIN flat flush aluminum side-window perimeter ribbons
    (ZERO pipe-cage look!), rear clamshell latches & reflective mirror glass discs."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    # 1. Razor-Slim Flush Riveted Brushed-Aluminum Teardrop Headlight Trim Rings (9 mm wide, +2.0 mm crisp lip!)
    n_td = 48
    for sx in (1.0, -1.0):
        contour = [spec.teardrop_headlight_contour(sx, 2.0 * math.pi * k / n_td) for k in range(n_td)]
        bez_rings = []
        for (px, pz) in contour:
            t_fwd = spec.clamp((pz - 1.585) / 0.445, 0.0, 1.0)
            cx_t = sx * (0.692 - 0.096 * (t_fwd ** 1.32))
            cz_t = 1.8075
            dx = px - cx_t
            dz = pz - cz_t
            dl = max(1e-5, math.hypot(dx, dz))
            ux, uz = dx / dl, dz / dl
            p_in = (px - ux * 0.0025, pz - uz * 0.0025)
            p_out = (px + ux * 0.0065, pz + uz * 0.0065)
            y_in = _query_top_y(abs(p_in[0]), p_in[1], bvh_ref)
            y_out = _query_top_y(abs(p_out[0]), p_out[1], bvh_ref)
            bez_rings.append([
                (p_in[0],  y_in  - 0.0005, p_in[1]),
                (p_in[0],  y_in  + 0.0024, p_in[1]),
                (p_out[0], y_out + 0.0020, p_out[1]),
                (p_out[0], y_out - 0.0008, p_out[1]),
            ])
        bez_rings.append(bez_rings[0])
        spec.add_loft(
            bm, uv, bez_rings,
            uv_fn=lambda ir, j, nr, ns: spec.tile_uv(0, 0, ir / max(1, nr - 1), j / max(1, ns)),
            cap_start=False, cap_end=False, smooth=True,
        )
        # 18 crisp micro aluminum rivets flush around teardrop bezel
        for kr in range(18):
            theta = 2.0 * math.pi * kr / 18.0
            rx, rz = spec.teardrop_headlight_contour(sx, theta)
            t_fwd = spec.clamp((rz - 1.585) / 0.445, 0.0, 1.0)
            cx_t = sx * (0.692 - 0.096 * (t_fwd ** 1.32))
            cz_t = 1.8075
            dx, dz = rx - cx_t, rz - cz_t
            dl = max(1e-5, math.hypot(dx, dz))
            px = rx + (dx / dl) * 0.0022
            pz = rz + (dz / dl) * 0.0022
            py = _query_top_y(abs(px), pz, bvh_ref) + 0.0022
            _add_rivet(bm, uv, (px, py, pz), (sx * 0.25, 0.94, 0.22), r=0.0020, h=0.0010, uv_tile=(1, 0))

    # 2. PAPER-THIN, FLAT, FLUSH BRUSHED-ALUMINUM SIDE-WINDOW PERIMETER RIBBON (bonhams_01 & photo7_exact_grid!)
    #    ZERO round pipes! Width = 12 mm, proud by ONLY 1.5 mm, plus ONE ultra-thin 4 mm x 1 mm flat middle slide strip!
    for sx in (1.0, -1.0):
        win_outline = _side_window_outline(sx, n_per_edge=12)
        pts_perim = [canopy_pt(sz_p, sa_p, offset=0.0) for (sz_p, sa_p) in win_outline]
        nrms_perim = [canopy_normal(sz_p, sa_p) for (sz_p, sa_p) in win_outline]
        _add_flat_ribbon_strip(
            bm, uv, pts_perim, nrms_perim,
            half_w=0.0060, thick_out=0.0015, thick_in=0.0022, closed=True, uv_tile=(0, 0),
        )

        # ONE ultra-thin (4 mm wide, 1 mm thick) flat horizontal middle slide strip (y ~ 0.875, photo7 & bonhams_01!)
        # Spans cleanly from rear window edge (sz=0.048) forward to front A-pillar glass edge (sz=0.530)
        sa_track = 0.560  # upper-middle dividing fixed top vent glass from large lower sliding Lexan pane!
        tr_szs = np.linspace(0.048, 0.515, 14)
        pts_tr = [canopy_pt(float(sz), sx * sa_track, offset=0.0) for sz in tr_szs]
        nrms_tr = [canopy_normal(float(sz), sx * sa_track) for sz in tr_szs]
        _add_flat_ribbon_strip(
            bm, uv, pts_tr, nrms_tr,
            half_w=0.0020, thick_out=0.0010, thick_in=0.0020, closed=False, uv_tile=(0, 0),
        )

        # Ultra-thin (3.5 mm wide, 1 mm thick) flat vertical leading edge of the ~45%-open recessed sliding Lexan pane!
        # Marks the clean split between closed front half & open rear dark cabin gap (z ~ 0.00 -> sz ~ 0.255!)
        vg_sas = np.linspace(sa_track, 0.946, 10)
        pts_vg = [canopy_pt(0.255, sx * float(sa), offset=-0.0065) for sa in vg_sas]
        nrms_vg = [canopy_normal(0.255, sx * float(sa)) for sa in vg_sas]
        _add_flat_ribbon_strip(
            bm, uv, pts_vg, nrms_vg,
            half_w=0.0018, thick_out=0.0010, thick_in=0.0014, closed=False, uv_tile=(0, 0),
        )

    # 3. Twin Classic Polished-Chrome Rear Clamshell Quick-Release Dzus Latches (photo4 & bonhams_04!)
    for sx in (1.0, -1.0):
        lx, lz = sx * 0.340, -1.875
        ly = _query_top_y(abs(lx), lz, bvh_ref) + 0.002
        spec.add_tube(bm, uv, [(lx, ly - 0.004, lz), (lx, ly + 0.007, lz)], [0.017, 0.014], n_seg=20,
                      uv_fn=lambda ir, j, nr, ns: spec.tile_uv(1, 0, j / max(1, ns), ir))
        _add_bevel_box(bm, uv, (lx, ly + 0.008, lz - 0.004), (0.008, 0.006, 0.028), uv_tile=(1, 0), bevel_w=0.0015)

    # 4. Reflective Mirror Glass Discs Inside Left & Right Body-Colored Bullet Mirrors
    for (pod_c, cyw, syw) in mirror_glass_specs:
        mg_r0, mg_r1 = [], []
        for k in range(24):
            ang = 2.0 * math.pi * k / 24
            lx = 0.034 * math.cos(ang)
            ly = 0.026 * math.sin(ang)
            mg_r0.append((
                float(pod_c[0] + lx * cyw - 0.049 * syw),
                float(pod_c[1] + ly),
                float(pod_c[2] - lx * syw - 0.049 * cyw),
            ))
            mg_r1.append((
                float(pod_c[0] + lx * cyw - 0.045 * syw),
                float(pod_c[1] + ly),
                float(pod_c[2] - lx * syw - 0.045 * cyw),
            ))
        spec.add_loft(
            bm, uv, [mg_r0, mg_r1],
            uv_fn=lambda ir, j, nr, ns: spec.tile_uv(1, 0, 0.5, 0.5),
            cap_start=True, cap_end=False, smooth=True,
        )

    return spec.finish_obj(
        bm, "Body_Trim_Chrome", mats["chrome"], "anbau",
        tex_fn=tex_files["details"], sharp_deg=40.0,
    )


# ---------------- Compound-Curved Glazing (Verglasung & HEADLIGHT_Glas) ----------------

def _build_verglasung(mats, tex_files, bvh_ref):
    """Build far-forward wrap-around bubble windshield, sleek horizontal 2.1:1 side windows with
    clean ~45%-open sliding Lexan pane, AND graceful rounded-teardrop Plexiglas V12 engine canopy!"""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    # 1. Far-Forward Wrap-Around Compound-Curved Bubble Windshield (z_cowl = +0.950 -> z_hdr = +0.240!)
    ws_sz = np.linspace(0.455, 0.995, 20)
    ws_sa = np.linspace(-1.0, 1.0, 38)
    ws_grid = []
    for sz in ws_sz:
        t_ap = spec.clamp((float(sz) - 0.438) / 0.465, 0.0, 1.0)
        sa_lim = 0.405 + 0.580 * (t_ap ** 0.94)
        row = [canopy_pt(float(sz), float(u_sa) * sa_lim, offset=-0.0015) for u_sa in ws_sa]
        ws_grid.append(row)
    _add_grid_patch(
        bm, uv, ws_grid,
        uv_fn=lambda r, c, nr, nc: (c / max(1, nc - 1), r / max(1, nr - 1)),
        smooth=True,
    )

    # 2. Sleek Horizontal 2.1:1 Side Windows with Clean ~45%-Open Recessed Sliding Lexan Pane (photo7 & bonhams_01!)
    sa_track = 0.560
    for sx in (1.0, -1.0):
        # 2a. Upper Fixed Clear Lexan Strip above the ultra-thin horizontal slide track (sa in [0.415 .. 0.560])
        top_grid = []
        for u_sa in np.linspace(0.0, 1.0, 6):
            sa_abs = 0.415 + (sa_track - 0.415) * float(u_sa)
            t_side = (sa_abs - 0.415) / (0.952 - 0.415)
            sz_front = 0.415 + (0.840 - 0.415) * t_side
            row = [
                canopy_pt(float(sz), sx * sa_abs, offset=-0.0018)
                for sz in np.linspace(0.044, sz_front, 12)
            ]
            top_grid.append(row)
        _add_grid_patch(
            bm, uv, top_grid,
            uv_fn=lambda r, c, nr, nc: (c / max(1, nc - 1), r / max(1, nr - 1)),
            smooth=True, flip=(sx < 0),
        )

        # 2b. Lower Recessed Sliding Lexan Pane (sa in [0.560 .. 0.950], offset = -0.0070 m!)
        #     Slid forward ~45% open: occupies front half (sz in [0.255 .. sz_front]), leaving a clean dark
        #     open rectangular cockpit ventilation opening in the rear half (sz in [0.044 .. 0.255]) — photo7 & bonhams_01!
        slide_grid = []
        for u_sa in np.linspace(0.0, 1.0, 10):
            sa_abs = sa_track + (0.950 - sa_track) * float(u_sa)
            t_side = (sa_abs - 0.415) / (0.952 - 0.415)
            sz_front = 0.415 + (0.840 - 0.415) * t_side
            row = [
                canopy_pt(float(sz), sx * sa_abs, offset=-0.0070)
                for sz in np.linspace(0.255, sz_front, 12)
            ]
            slide_grid.append(row)
        _add_grid_patch(
            bm, uv, slide_grid,
            uv_fn=lambda r, c, nr, nc: (c / max(1, nc - 1), r / max(1, nr - 1)),
            smooth=True, flip=(sx < 0),
        )

    # 3. Flush Curved Graceful Rounded-Teardrop Clear Plexiglas V12 Rear Engine Canopy (bonhams_04.png!)
    n_px = 48
    n_rad = 8
    plex_rings = []
    for ir in range(n_rad):
        sc = 1.002 * (1.0 - ir / float(n_rad))
        ring = []
        for k in range(n_px):
            px, pz = _teardrop_rear_plex_pt(2.0 * math.pi * k / n_px, scale=sc)
            py = _query_top_y(abs(px), pz, bvh_ref) - 0.0008 + 0.0015 * (1.0 - (sc / 1.002) ** 2)
            ring.append((px, py, pz))
        plex_rings.append(ring)
    spec.add_loft(
        bm, uv, plex_rings,
        uv_fn=lambda ir, j, nr, ns: (
            0.5 + 0.46 * (1.0 - ir / float(nr)) * math.cos(2.0 * math.pi * j / ns),
            0.5 + 0.46 * (1.0 - ir / float(nr)) * math.sin(2.0 * math.pi * j / ns),
        ),
        cap_start=False, cap_end=True, smooth=True,
    )

    return spec.finish_obj(
        bm, "Verglasung", mats["glass"], "glas",
        tex_fn=tex_files["glass"], sharp_deg=60.0,
    )


def _build_headlight_glass(mats, tex_files, bvh_ref):
    """Build glass-smooth flush curved polycarbonate teardrop covers conforming to V3 bvh_ref."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    n_td = 48
    n_rad = 7

    for sx in (1.0, -1.0):
        rings = []
        for ir in range(n_rad):
            scale = 0.990 * (1.0 - ir / float(n_rad))
            ring = []
            for k in range(n_td):
                theta = 2.0 * math.pi * k / n_td
                px_out, pz_out = spec.teardrop_headlight_contour(sx, theta)
                t_fwd = spec.clamp((pz_out - 1.585) / 0.445, 0.0, 1.0)
                cx_t = sx * (0.692 - 0.096 * (t_fwd ** 1.32))
                cz_t = 1.8075
                px = cx_t + (px_out - cx_t) * scale
                pz = cz_t + (pz_out - cz_t) * scale
                # Dead-flush Pininfarina pontoon contour (+0.8 mm at rim -> +1.9 mm gentle crown, zero bezel z-fight!)
                py = _query_top_y(abs(px), pz, bvh_ref) + 0.0008 + 0.0011 * (1.0 - (scale / 0.990) ** 2)
                ring.append((px, py, pz))
            rings.append(ring)
        spec.add_loft(
            bm, uv, rings,
            uv_fn=lambda ir, j, nr, ns: (
                0.5 + 0.45 * (1.0 - ir / float(nr)) * math.cos(2.0 * math.pi * j / ns),
                0.5 + 0.45 * (1.0 - ir / float(nr)) * math.sin(2.0 * math.pi * j / ns),
            ),
            cap_start=False, cap_end=True, smooth=True,
        )

    return spec.finish_obj(
        bm, "HEADLIGHT_Glas", mats["headlight_glass"], "scheinwerferglas",
        tex_fn=tex_files["glass"], sharp_deg=60.0,
    )


# ---------------- Lightweight Exterior-Visible Interior Shell (INT_Shell — CAR_HEIGHT = 1.055 m!) ----------------

def _build_int_shell(mats, tex_files):
    """Build lightweight exterior-visible dark interior tub, ribbed crimson/black seats,
    tubular roll bar, curved dash silhouette & LHD matte-black 3-spoke steering wheel."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    # 1. Dark Charcoal Floor Tub, Inner Sills & Canopy-Conformal Curved Dark Charcoal Rear Bulkhead!
    _add_bevel_box(bm, uv, (0.0, 0.205, 0.16), (1.08, 0.048, 1.04), uv_tile=(0, 3), bevel_w=0.008)
    bk_sa = np.linspace(-0.92, 0.92, 22)
    bk_f_top = [canopy_pt(0.036, float(sa), offset=-0.024) for sa in bk_sa]
    bk_f_bot = [(p[0] * 0.94, 0.205, p[2]) for p in bk_f_top]
    bk_b_top = [(p[0], p[1], p[2] - 0.018) for p in bk_f_top]
    bk_b_bot = [(p[0] * 0.94, 0.205, p[2] - 0.018) for p in bk_f_top]
    _add_thick_patch(
        bm, uv, [bk_f_bot, bk_f_top], [bk_b_bot, bk_b_top],
        uv_fn=lambda u, v: spec.tile_uv(0, 3, u, v), smooth_outer=True, smooth_rim=False,
    )
    # Dark satin-black central monocoque spine tunnel & rear center backbone
    _add_bevel_box(bm, uv, (0.0, 0.320, 0.14), (0.165, 0.200, 0.92), uv_tile=(0, 1), bevel_w=0.014)
    _add_bevel_box(bm, uv, (0.0, 0.545, -0.275), (0.140, 0.580, 0.028), uv_tile=(0, 1), bevel_w=0.008)
    for sx in (1.0, -1.0):
        _add_bevel_box(bm, uv, (sx * 0.545, 0.405, 0.08), (0.052, 0.380, 0.88), uv_tile=(0, 3), bevel_w=0.010)

    # 2. Curved Matte-Black Ferrari 412P Dashboard Cowl (tucked cleanly inside z=+0.95 horseshoe cowl!)
    dash_rings = []
    for xs in np.linspace(-0.52, 0.52, 13):
        xf = float(xs)
        u2 = (xf / 0.54) ** 2
        z_f = 0.770 - 0.290 * u2
        z_r = 0.395 - 0.050 * u2
        dash_rings.append([
            (xf, 0.545, z_r),
            (xf, 0.628, z_r + 0.022),
            (xf, 0.642, 0.5 * (z_r + z_f)),
            (xf, 0.618, z_f),
            (xf, 0.535, z_f - 0.015),
        ])
    spec.add_loft(
        bm, uv, dash_rings,
        uv_fn=lambda ir, j, nr, ns: spec.tile_uv(0, 1, ir / max(1, nr - 1), j / max(1, ns)),
        cap_start=True, cap_end=True, smooth=True,
    )
    # LHD Driver Gauge Binnacle Hood at +DRIVER_X
    _add_bevel_box(bm, uv, (spec.DRIVER_X, 0.648, 0.445), (0.31, 0.100, 0.150), uv_tile=(0, 1), bevel_w=0.015)
    for gx_off in (-0.068, 0.068):
        gx = spec.DRIVER_X + gx_off
        spec.add_tube(bm, uv, [(gx, 0.645, 0.372), (gx, 0.645, 0.362)], [0.036, 0.034], n_seg=18,
                      uv_fn=lambda ir, j, nr, ns: spec.tile_uv(1, 0, j / max(1, ns), ir))

    # 3. Twin Iconic Ribbed Crimson/Black Racing Bucket Seats (calibrated to CAR_HEIGHT = 1.055 m!)
    for sx in (1.0, -1.0):
        sx_c = sx * spec.DRIVER_X
        _add_bevel_box(bm, uv, (sx_c, 0.275, 0.02), (0.355, 0.070, 0.44), uv_tile=(2, 3), bevel_w=0.016)
        for rz in (-0.12, -0.02, 0.08, 0.18):
            spec.add_tube(bm, uv, [(sx_c - 0.125, 0.314, rz), (sx_c + 0.125, 0.314, rz)], 0.022, n_seg=12,
                          uv_fn=lambda ir, j, nr, ns: spec.tile_uv(2, 3, j / max(1, ns), ir))
        back_rings = [
            [(sx_c - 0.165, 0.295, -0.125), (sx_c + 0.165, 0.295, -0.125),
             (sx_c + 0.165, 0.295, -0.185), (sx_c - 0.165, 0.295, -0.185)],
            [(sx_c - 0.158, 0.530, -0.200), (sx_c + 0.158, 0.530, -0.200),
             (sx_c + 0.158, 0.530, -0.250), (sx_c - 0.158, 0.530, -0.250)],
            [(sx_c - 0.132, 0.775, -0.238), (sx_c + 0.132, 0.775, -0.238),
             (sx_c + 0.132, 0.775, -0.276), (sx_c - 0.132, 0.775, -0.276)],
        ]
        spec.add_loft(
            bm, uv, back_rings,
            uv_fn=lambda ir, j, nr, ns: spec.tile_uv(2, 3, j / max(1, ns), ir / 2.0),
            cap_start=True, cap_end=True, smooth=True,
        )
        for k_rib in range(5):
            t = (k_rib + 0.5) / 5.0
            ry = 0.340 + 0.400 * t
            rz = -0.140 - 0.102 * t
            rw = 0.135 - 0.022 * t
            spec.add_tube(bm, uv, [(sx_c - rw, ry, rz), (sx_c + rw, ry, rz)], 0.021, n_seg=12,
                          uv_fn=lambda ir, j, nr, ns: spec.tile_uv(2, 3, j / max(1, ns), ir))
        for bx in (-0.165, 0.165):
            _add_bevel_box(bm, uv, (sx_c + bx, 0.415, -0.115), (0.048, 0.270, 0.225),
                           rot_euler=(-0.34, 0.0, 0.0), uv_tile=(2, 3), bevel_w=0.014)

    # 4. Classic LHD 3-Spoke Brushed-Aluminum & Matte-Black Leather Steering Wheel (exact spec.WHEEL_PIVOT!)
    sw_c = np.asarray(spec.WHEEL_PIVOT, dtype=np.float64)
    tilt = math.radians(spec.WHEEL_TILT_DEG)
    sw_ax = np.array([0.0, -math.sin(tilt), math.cos(tilt)], dtype=np.float64)
    sw_u = np.array([1.0, 0.0, 0.0], dtype=np.float64)
    sw_v = np.array([0.0, math.cos(tilt), math.sin(tilt)], dtype=np.float64)

    spec.add_tube(bm, uv, [tuple(sw_c + sw_ax * 0.19), tuple(sw_c - sw_ax * 0.01)], 0.016, n_seg=14,
                  uv_fn=lambda ir, j, nr, ns: spec.tile_uv(0, 1, 0.5, 0.5))
    spec.add_tube(bm, uv, [tuple(sw_c + sw_ax * 0.015), tuple(sw_c - sw_ax * 0.024)], [0.036, 0.032], n_seg=18,
                  uv_fn=lambda ir, j, nr, ns: spec.tile_uv(0, 0, 0.5, 0.5))
    rim_r = 0.150
    rim_pts = [
        tuple(sw_c + (sw_u * math.cos(2.0 * math.pi * k / 32) + sw_v * math.sin(2.0 * math.pi * k / 32)) * rim_r)
        for k in range(33)
    ]
    spec.add_tube(bm, uv, rim_pts, 0.013, n_seg=12, cap_start=False, cap_end=False,
                  uv_fn=lambda ir, j, nr, ns: spec.tile_uv(0, 1, 0.5, 0.5))
    for ang_deg in (12.0, 168.0, -90.0):
        ar = math.radians(ang_deg)
        p_out = sw_c + (sw_u * math.cos(ar) + sw_v * math.sin(ar)) * (rim_r - 0.004)
        _add_ellip_tube(bm, uv, [tuple(sw_c), tuple(p_out)], [(0.014, 0.005), (0.011, 0.004)], n_seg=8,
                        uv_fn=lambda ir, j, nr, ns: spec.tile_uv(0, 0, 0.5, 0.5))

    # 5. Classic Ferrari Aluminum Gated Shift Lever & Interior Rearview Mirror (spec.MIRROR_M_POS!)
    spec.add_tube(bm, uv, [(0.04, 0.39, 0.11), (0.06, 0.54, 0.13)], 0.006, n_seg=10,
                  uv_fn=lambda ir, j, nr, ns: spec.tile_uv(1, 0, 0.5, 0.5))
    spec.add_tube(bm, uv, [(0.06, 0.535, 0.13), (0.06, 0.555, 0.13), (0.06, 0.575, 0.13)],
                  [0.009, 0.019, 0.007], n_seg=14, uv_fn=lambda ir, j, nr, ns: spec.tile_uv(0, 1, 0.5, 0.5))
    mx_m, my_m, mz_m = spec.MIRROR_M_POS
    spec.add_tube(bm, uv, [(mx_m, my_m + 0.045, mz_m - 0.01), (mx_m, my_m, mz_m)], 0.005, n_seg=10,
                  uv_fn=lambda ir, j, nr, ns: spec.tile_uv(1, 0, 0.5, 0.5))
    _add_bevel_box(bm, uv, (mx_m, my_m, mz_m), (0.145, 0.040, 0.022), uv_tile=(0, 1), bevel_w=0.005)

    # 6. Tubular Satin-Black Racing Roll Bar + Diagonal Brace Tucked Cleanly Inside 1.055 m Roof!
    rh_pts = [
        (-0.46, 0.30, -0.268),
        (-0.43, 0.77, -0.264),
        (-0.32, 0.93, -0.260),
        ( 0.00, 0.985, -0.258),
        ( 0.32, 0.93, -0.260),
        ( 0.43, 0.77, -0.264),
        ( 0.46, 0.30, -0.268),
    ]
    spec.add_tube(bm, uv, rh_pts, 0.019, n_seg=18, uv_fn=lambda ir, j, nr, ns: spec.tile_uv(0, 1, j / max(1, ns), ir))
    spec.add_tube(bm, uv, [(0.34, 0.90, -0.261), (-0.38, 0.40, -0.267)], 0.014, n_seg=14,
                  uv_fn=lambda ir, j, nr, ns: spec.tile_uv(0, 1, j / max(1, ns), ir))

    return spec.finish_obj(
        bm, "INT_Shell", mats["interior"], "anbau",
        tex_fn=tex_files["details"], sharp_deg=45.0,
    )


# ---------------- Public Entry Point ----------------

def build_body(mats, tex_files):
    """Build complete V3 GT7-grade 1967 Ferrari 412P Pininfarina coachwork, liners, flush aluminum trim,
    compound-curved glazing, teardrop polycarbonate covers, and exterior-visible interior shell.

    Args:
        mats: dict with keys "body", "details", "chrome", "interior", "glass", "headlight_glass".
        tex_files: spec.TEX_FILES dict.

    Returns:
        (objs, bvh_ref_obj, anchors_dict)
    """
    # 1. Build Catmull-Clark Class-A Uncut Master Shell (~180 x 72 smooth verts) + Hidden BVH Reference!
    bvh_ref_obj, bvh_ref, me_work = _build_master_shell_catmull_clark()

    obj_work = bpy.data.objects.new("_Karosserie_Work", me_work)
    bpy.context.scene.collection.objects.link(obj_work)

    # 2. Apply Clean Watertight Manifold Boolean Cutters
    cutters = _build_all_cutters(bvh_ref)
    for cut_obj in cutters:
        mod = obj_work.modifiers.new(f"Bool_{cut_obj.name}", "BOOLEAN")
        mod.operation = "DIFFERENCE"
        mod.object = cut_obj
        mod.solver = "MANIFOLD"

    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_work = obj_work.evaluated_get(depsgraph)
    bm_body = bmesh.new()
    bm_body.from_mesh(eval_work.to_mesh())
    eval_work.to_mesh_clear()

    bpy.data.objects.remove(obj_work, do_unlink=True)
    bpy.data.meshes.remove(me_work, do_unlink=True)
    for cut_obj in cutters:
        m_tmp = cut_obj.data
        bpy.data.objects.remove(cut_obj, do_unlink=True)
        bpy.data.meshes.remove(m_tmp, do_unlink=True)

    bmesh.ops.remove_doubles(bm_body, verts=list(bm_body.verts), dist=0.0004)
    bmesh.ops.recalc_face_normals(bm_body, faces=list(bm_body.faces))
    uv_body = bm_body.loops.layers.uv.verify()

    # Tag deep internal Boolean cavity wall faces (excluding flat rear Kamm fascia) as SWATCH
    swatch_faces = set()
    bm_body.faces.ensure_lookup_table()
    for f in bm_body.faces:
        fc_bl = f.calc_center_median()
        fc_os = spec.from_bl(fc_bl)
        loc, nrm, _idx, dist = bvh_ref.find_nearest(fc_bl)
        if dist is not None and dist > 0.0085:
            if fc_os[2] > -1.970:
                swatch_faces.add(f)

    # 3. Add Roof + Painted Cant-Rail, Solid Painted A-Pillars, Boxed Lower Rear Apron,
    #    Central Nose Septum, Sleek Cheek Winglets, Bullet Mirrors & 8/4/4 Louver Slats
    added_swatch, mirror_glass_specs = _add_body_sculpted_additions(bm_body, uv_body, bvh_ref)
    swatch_faces.update(added_swatch)

    bmesh.ops.recalc_face_normals(bm_body, faces=list(bm_body.faces))
    spec.apply_body_uv_projection(bm_body, uv_body, swatch_faces=swatch_faces)

    # 4. Finalize Karosserie + Attach Class-A Custom Normal Transfer from Uncut bvh_ref_obj!
    obj_karo = spec.finish_obj(
        bm_body, "Karosserie", mats["body"], "karosserie",
        tex_fn=tex_files["body_weissblau"], sharp_deg=36.0, recalc_normals=False,
    )
    vg_outer = obj_karo.vertex_groups.new(name="OuterSkin")
    outer_indices = []
    for v in obj_karo.data.vertices:
        v_os = spec.from_bl(v.co)
        # Preserve crisp planar normals on flat Kamm tail & vertical boxed lower rear apron!
        if v_os[2] < -1.995 and v_os[1] < 0.755:
            continue
        loc, nrm, _idx, dist = bvh_ref.find_nearest(v.co)
        if dist is not None and dist < 0.0045 and nrm.dot(v.normal) > 0.65:
            outer_indices.append(v.index)
    if outer_indices:
        vg_outer.add(outer_indices, 1.0, "REPLACE")

    dt_mod = obj_karo.modifiers.new("NormalTransfer", "DATA_TRANSFER")
    dt_mod.object = bvh_ref_obj
    dt_mod.vertex_group = "OuterSkin"
    dt_mod.use_loop_data = True
    dt_mod.data_types_loops = {"CUSTOM_NORMAL"}
    dt_mod.loop_mapping = "POLYINTERP_NEAREST"

    # 5. Build Dark Cavity Liners, Flush Flat Aluminum Trim, Glazing, Headlamp Covers & Interior Shell
    obj_liners = _build_body_liners(mats, tex_files, bvh_ref)
    obj_trim = _build_body_trim_chrome(mats, tex_files, bvh_ref, mirror_glass_specs)
    obj_glass = _build_verglasung(mats, tex_files, bvh_ref)
    obj_hl_glass = _build_headlight_glass(mats, tex_files, bvh_ref)
    obj_int = _build_int_shell(mats, tex_files)

    objs = [obj_karo, obj_liners, obj_trim, obj_glass, obj_hl_glass, obj_int]

    # 6. Compute Exact 3D OmegaSim Headlamp Anchors Inside the V3 Recessed Teardrop Buckets
    #    (Upper/Rear main Carello headlamp & Lower/Front auxiliary driving lamp on +X left side!)
    hl_up_x, hl_up_z = 0.668, 1.705
    hl_up_y = _query_top_y(hl_up_x, hl_up_z, bvh_ref) - 0.098
    hl_lo_x, hl_lo_z = 0.625, 1.915
    hl_lo_y = _query_top_y(hl_lo_x, hl_lo_z, bvh_ref) - 0.090

    anchors_dict = {
        "bvh_ref": bvh_ref,
        "headlamp_upper": (hl_up_x, float(hl_up_y), hl_up_z),
        "headlamp_lower": (hl_lo_x, float(hl_lo_y), hl_lo_z),
    }

    return objs, bvh_ref_obj, anchors_dict
