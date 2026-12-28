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

# Tight concentric circular wheel-arch cutout radii (V10: matched to 0.656/0.706 studio tires — ZERO top arch notch!)
FRONT_ARCH_R = 0.344
REAR_ARCH_R = 0.369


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


# ---------------- Unified V7 Pininfarina 412P Analytical Coachwork & Canopy Math ----------------

def _teardrop_rear_plex_pt(theta, scale=1.0):
    """Exact V12 continuous-fastback rear Plexiglas V12 engine window (photo.jpg Dachwoelbung!).
    Starts immediately aft of narrow B-pillar hoop at z = -0.825 m (half-w = 0.435 m) -> rear edge z = -1.805 m (half-w = 0.285 m)!"""
    ct = math.cos(theta)  # +1 = front (-0.825), -1 = rear (-1.805)
    st = math.sin(theta)
    z_mid = -1.315
    z_raw = z_mid + 0.490 * math.copysign(abs(ct) ** 0.46, ct)
    t_fwd = spec.clamp((z_raw - (-1.805)) / (0.980), 0.0, 1.0)
    hw_env = 0.285 + 0.150 * (t_fwd ** 0.86)
    x_raw = hw_env * math.copysign(abs(st) ** 0.46, st)
    x = x_raw * scale
    z = z_mid + (z_raw - z_mid) * scale
    return (x, z)


def _canopy_belt_y(z):
    """V12 full muscular door beltline base height matching #7 & #24 studio side profiles!"""
    return spec.hermite([
        (-1.820, 0.758),
        (-1.200, 0.782),
        (-0.860, 0.738),
        (-0.485, 0.688),
        ( 0.020, 0.676),
        ( 0.480, 0.664),
        ( 0.920, 0.652),
    ], z)


def _canopy_dome_y(ax, z):
    """V11b sleek wide aircraft-canopy bubble dome height y(abs_x, z) synced 1:1 to _canopy_raw_pt!"""
    yc = spec.y_center_deck(z)
    yb = _canopy_belt_y(z)
    cw = max(0.12, spec.cabin_half_w(z))
    u = spec.clamp(ax / cw, 0.0, 1.0)
    dome = max(0.0, 1.0 - (u ** 2.22)) ** 0.52
    return yb + max(0.0, yc - yb) * dome


def _canopy_raw_pt(sz, sa):
    """Unified V7b Pininfarina bubble canopy point (x, y, z) locked 1:1 to all 4 telephoto views!

    sz in [0.0 (B-pillar front edge z = -0.375) .. 1.0 (semicircular windshield cowl apex z = +0.895)]
    sa in [-1.0 (right beltline y = 0.674) .. 0.0 (roof apex y = 0.992) .. +1.0 (left beltline y = 0.674)]
    """
    zc_curve = [
        (-0.22, -0.730),  # Smooth B-pillar continuation (eliminates roof/B-pillar step!)
        ( 0.00, -0.485),  # B-pillar front edge 11 cm further BACK behind longer sleek side window!
        ( 0.18, -0.200),  # Roof apex (y = 0.992 m!)
        ( 0.30,  0.000),
        ( 0.42,  0.170),  # Windshield top header (z = +0.170 m, y = 0.968 m!)
        ( 0.62,  0.440),  # Sleek low-raked spherical bubble windshield
        ( 0.82,  0.700),
        ( 1.00,  0.920),  # Exact semicircular windshield cowl apex (only 15.5 cm from hood extractor!)
    ]
    zc = spec.hermite(zc_curve, sz)
    yc = spec.y_center_deck(zc)

    ang = abs(sa)
    sx = 1.0 if sa >= 0.0 else -1.0

    # Exact semicircular wrap-around windshield planform (ZERO rear_rake step at B-pillar sz<=0!)
    wrap_front = spec.smoothstep(0.42, 1.00, sz) * (0.595 * (1.0 - math.cos(ang * math.pi * 0.5)))
    wrap_hdr = spec.smoothstep(0.28, 0.48, sz) * (1.0 - spec.smoothstep(0.48, 0.85, sz)) * (0.018 * (ang ** 1.3))
    z = zc - wrap_front - wrap_hdr

    # Use exact spec.cabin_half_w(z) so roof & B-pillar match to 0.0 mm across z = -0.485!
    cw_side = spec.cabin_half_w(spec.clamp(z, -0.75, 0.36))
    x_abs = cw_side * math.sin(ang * math.pi * 0.5)

    yb = _canopy_belt_y(spec.clamp(z, -0.75, 0.920))
    u = spec.clamp(x_abs / max(0.12, cw_side), 0.0, 1.0)
    dome = max(0.0, 1.0 - (u ** 2.22)) ** 0.52
    y = yb + max(0.0, yc - yb) * dome
    return (sx * x_abs, y, z)


def canopy_pt(sz, sa, offset=0.0):
    """Evaluate exact bubble canopy surface point with orthogonal outward normal offset (valid for sz in [-0.22..1.0]!)."""
    p = Vector(_canopy_raw_pt(sz, sa))
    if abs(offset) < 1e-7:
        return (p.x, p.y, p.z)
    eps = 0.003
    pz1 = Vector(_canopy_raw_pt(min(1.0, sz + eps), sa))
    pz0 = Vector(_canopy_raw_pt(max(-0.22, sz - eps), sa))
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
    """Outward unit normal on the canopy surface in OmegaSim coords (valid for sz in [-0.22..1.0]!)."""
    eps = 0.003
    pz1 = Vector(_canopy_raw_pt(min(1.0, sz + eps), sa))
    pz0 = Vector(_canopy_raw_pt(max(-0.22, sz - eps), sa))
    pa1 = Vector(_canopy_raw_pt(sz, min(1.0, sa + eps)))
    pa0 = Vector(_canopy_raw_pt(sz, max(-1.0, sa - eps)))
    n = (pz1 - pz0).cross(pa1 - pa0)
    if n.length < 1e-8:
        return (0.0, 1.0, 0.0)
    n.normalize()
    return (n.x, n.y, n.z)


def _body_upper_y(x_abs, z_nom, hw_eff):
    """Sculpted V11b Pininfarina upper deck, voluptuous fenders, smooth CONVEX fastback rear glass dome & Kamm spoiler!"""
    u = spec.clamp(x_abs / max(0.08, hw_eff), 0.0, 1.0)
    y_base = spec.eval_body_deck_y(x_abs, z_nom)

    # 1. Integral painted B-pillar roof dome flowing 100% SEAMLESSLY from roof (z=-0.485) down straight fastback slope!
    if -1.84 < z_nom < -0.28:
        w_fb = spec.smoothstep(-1.84, -1.66, z_nom) * (1.0 - spec.smoothstep(-0.43, -0.28, z_nom))
        cw = spec.cabin_half_w(spec.clamp(z_nom, -1.82, -0.43))
        if x_abs < cw + 0.125:
            y_can = _canopy_dome_y(min(x_abs, cw), spec.clamp(z_nom, -1.82, -0.43))
            fillet = 1.0 - spec.smoothstep(cw - 0.025, cw + 0.125, x_abs)
            y_blend = max(y_base, y_base * (1.0 - fillet) + y_can * fillet)
            y_base = y_base * (1.0 - w_fb) + y_blend * w_fb

    # 2. Upturned crisp gently-curved Kamm ducktail spoiler lip across entire rear (0.778 center -> softly tapered outer tip!)
    if z_nom < -1.86:
        duck_k = spec.smoothstep(-1.86, spec.Z_TAIL, z_nom)
        y_duck_target = 0.778 - 0.016 * spec.smoothstep(0.76, 1.00, u)
        y_base = y_base * (1.0 - duck_k) + y_duck_target * duck_k

    return y_base


def _body_surface_point(z_nom, s_ring):
    """Evaluate exact Class-A V7 Pininfarina sculpted outer body shell point (x, y, z)."""
    if s_ring <= 0.5:
        sx = 1.0
        u = s_ring * 2.0  # 0 (top center) -> 1 (bottom center)
    else:
        sx = -1.0
        u = (1.0 - s_ring) * 2.0

    hw_eff = spec.half_width(z_nom)
    yb = spec.y_bot(z_nom)
    # Crisp flared Kamm spoiler lip flaring ~3.6 cm outward over rear side flanks (exact rear_deadon.png!)
    duck_ear_k = spec.smoothstep(-1.88, spec.Z_TAIL, z_nom)
    # Smooth lower outer tire-clearance sweeps at BOTH front & rear!
    front_cut_k = spec.smoothstep(1.62, 2.11, z_nom)
    rear_cut_k = spec.smoothstep(-1.64, spec.Z_TAIL, z_nom)

    if u <= 0.48:
        t = u / 0.48
        ax_frac = math.sin(t * math.pi * 0.5) ** 0.86
        ear_extra = 0.036 * duck_ear_k * (ax_frac ** 2.8)
        x_abs = ax_frac * hw_eff + ear_extra
        y = _body_upper_y(min(x_abs, hw_eff), z_nom, hw_eff)
    elif u <= 0.84:
        t = (u - 0.48) / 0.36
        ear_top = 0.036 * duck_ear_k
        y_top = _body_upper_y(hw_eff, z_nom, hw_eff)

        # Outside |x| > 0.62 at rear & front, outer lower body sweeps smoothly UPWARD exposing fat tires!
        y_side_bot = yb + 0.145 * rear_cut_k + 0.068 * front_cut_k

        ang = t * math.pi * 0.5
        s_y = math.sin(ang) ** 1.08
        y = y_top * (1.0 - s_y) + y_side_bot * s_y

        # VOLUPTUOUS ROUNDED PININFARINA CROSS-SECTION WITH AUTHENTIC UNDER-TUCK (ZERO square box!)
        door_k = spec.smoothstep(-0.76, -0.26, z_nom) * (1.0 - spec.smoothstep(0.55, 0.95, z_nom))
        barrel_bulge = (0.020 + 0.010 * door_k) * (math.sin(t * math.pi) ** 0.90) * (1.0 - 0.80 * duck_ear_k)
        tuck = (0.095 + 0.045 * door_k + 0.055 * rear_cut_k + 0.068 * front_cut_k) * (t ** 1.75)
        # Sharp crisp underside step directly beneath flared Kamm spoiler lip!
        ear_fade = ear_top * (1.0 - spec.smoothstep(0.0, 0.14, t))
        x_abs = max(0.05, hw_eff + ear_fade + barrel_bulge - tuck)

        # REAL PININFARINA CONCAVE BODY-COLORED DOOR INTAKE COVE
        if -0.40 < z_nom < 0.06 and 0.42 < y < 0.66:
            cove_z = spec.smoothstep(0.06, -0.32, z_nom) * (1.0 - spec.smoothstep(-0.34, -0.40, z_nom))
            cove_y = math.exp(-((y - 0.535) / 0.082) ** 2)
            x_abs -= 0.026 * cove_z * cove_y

        # TEARDROP SILL JACKING / NACA BLISTER near z=-0.34, y=0.14..0.24 (visible in side_right.png x=1000..1075!)
        if -0.48 < z_nom < -0.20 and 0.13 < y < 0.25:
            bl_z = math.exp(-((z_nom - (-0.34)) / 0.080) ** 2)
            bl_y = math.exp(-((y - 0.185) / 0.034) ** 2)
            x_abs += 0.022 * bl_z * bl_y

        # Smooth rolled concentric fender lip ridge right around front & rear wheel arches!
        for az, ya, ar in (
            (spec.Z_FRONT_AXLE, spec.FRONT_R, FRONT_ARCH_R),
            (spec.Z_REAR_AXLE, spec.REAR_R, REAR_ARCH_R),
        ):
            r_dist = math.hypot(z_nom - az, y - ya)
            if y > ya - 0.07 and abs(r_dist - (ar + 0.012)) < 0.075:
                lip = math.exp(-((r_dist - (ar + 0.012)) / 0.028) ** 2)
                x_abs += 0.008 * lip * (1.0 - 0.45 * t)
    else:
        t = spec.clamp((u - 0.84) / 0.16, 0.0, 1.0)
        door_k = spec.smoothstep(-0.76, -0.26, z_nom) * (1.0 - spec.smoothstep(0.55, 0.95, z_nom))
        x_side_bot = max(0.05, hw_eff - (0.095 + 0.045 * door_k + 0.055 * rear_cut_k + 0.068 * front_cut_k))
        x_abs = max(0.0, x_side_bot * (1.0 - t))
        y = (
            yb
            + 0.145 * rear_cut_k * spec.smoothstep(0.58, 0.72, x_abs)
            + 0.068 * front_cut_k * spec.smoothstep(0.58, 0.72, x_abs)
        )

    z_out = z_nom
    if z_nom > 1.80:
        kf = spec.smoothstep(1.80, spec.Z_NOSE, z_nom)
        z_out -= kf * 0.026 * (max(0.0, x_abs / max(0.15, hw_eff)) ** 2.4)

    if z_nom < -1.76:
        kr = spec.smoothstep(-1.76, spec.Z_TAIL, z_nom)
        overhang = spec.smoothstep(0.768, 0.700, y)
        y_low_frac = spec.clamp((0.70 - y) / 0.56, 0.0, 1.0)
        z_out += kr * (0.046 * overhang + 0.004 * (y_low_frac ** 1.4))
        z_out += kr * 0.014 * (max(0.0, x_abs / 0.91) ** 3.2)

    return (sx * x_abs, y, z_out)


# ---------------- Master Catmull-Clark Body Shell & BVH Reference ----------------

def _build_master_shell_catmull_clark():
    """Build 100% closed, manifold Catmull-Clark Class-A outer body shell (~180 x 72 smooth verts)."""
    zs = sorted(set(
        [round(float(z), 5) for z in np.linspace(spec.Z_TAIL, spec.Z_NOSE - 0.022, 68)] +
        [
            -2.052, -2.035, -2.005, -1.960, -1.900, -1.855, -1.780, -1.660,
            -1.540, -1.420, -1.320, -1.204, -1.080, -0.980, -0.900, -0.820,
            -0.740, -0.620, -0.540, -0.485, -0.420, -0.300, -0.150,  0.050,  0.310,
             0.500,  0.740,  0.880,  0.960,  1.080,  1.196,  1.320,  1.460,
             1.600,  1.740,  1.880,  1.980,  2.055,  2.105,  2.138,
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

    # Smooth rounded multi-ring shark-nose tip cap reaching exact spec.Z_NOSE = +2.165 (V10 low blade!)
    nose_ring = rings[-1]
    c_nose_y = float(np.mean([p[1] for p in nose_ring]))
    nose_tip = (0.0, 0.218, spec.Z_NOSE)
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
    c_tail_y = 0.490
    prev_t = b_rings[0]
    for frac_r in (0.72, 0.38):
        mid_t = []
        for p in tail_ring:
            px = p[0] * frac_r
            py = c_tail_y + (p[1] - c_tail_y) * frac_r
            overhang = spec.smoothstep(0.768, 0.700, py)
            y_low_frac = spec.clamp((0.70 - py) / 0.56, 0.0, 1.0)
            pz = spec.Z_TAIL + 0.046 * overhang + 0.004 * (y_low_frac ** 1.4)
            mid_t.append(bm.verts.new(spec.to_bl((px, py, pz))))
        for j in range(ns):
            jn = (j + 1) % ns
            f = bm.faces.new((prev_t[jn], prev_t[j], mid_t[j], mid_t[jn]))
            f.smooth = False
        prev_t = mid_t
    v_tc = bm.verts.new(spec.to_bl((0.0, c_tail_y, spec.Z_TAIL + 0.048)))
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
    """Exact V7 side-photo louver bank positions (5 front sill + 5 stepped mid sill + 9 rear fender!)."""
    return [
        # (name, z_rear, z_front, y_bot, y_top, n_slots, curve_front_arch, curve_rear_arch)
        ("front_sill",  0.665,  0.775, 0.168, 0.305, 5, False, False),
        ("mid_sill",   -0.775, -0.585, 0.162, 0.312, 5, False, True),
        ("rear_fender",-1.938, -1.665, 0.305, 0.595, 8, True,  False),
    ]


def _louver_z_bounds(y, z_rear, z_front, curve_front_arch, curve_rear_arch):
    """Exact (z_lo, z_hi) at height y matching concentric wheel-arch arcs in side_right.png."""
    z_lo, z_hi = z_rear, z_front
    if curve_rear_arch:
        t = spec.clamp((y - 0.168) / (0.320 - 0.168), 0.0, 1.0)
        z_hi = z_front + 0.135 * (t ** 1.05)  # Iconic stepped wedge slots before rear wheel!
        dy = y - spec.REAR_R
        r_clear = REAR_ARCH_R + 0.044
        if abs(dy) < r_clear:
            z_arch = spec.Z_REAR_AXLE + math.sqrt(r_clear * r_clear - dy * dy)
            z_lo = max(z_lo, z_arch)
    if curve_front_arch:
        dy = y - spec.REAR_R
        r_clear = REAR_ARCH_R + 0.046
        if abs(dy) < r_clear:
            z_arch = spec.Z_REAR_AXLE - math.sqrt(r_clear * r_clear - dy * dy)
            z_hi = min(z_front, z_arch)
        t = spec.clamp((y - 0.315) / (0.650 - 0.315), 0.0, 1.0)
        z_lo = z_rear + 0.055 * ((1.0 - t) ** 1.15) - 0.015 * t
    return z_lo, z_hi


# ---------------- Exact Watertight Manifold Boolean Cutters ----------------

def _build_all_cutters(bvh_ref):
    """Build ordered list of 100% watertight manifold Boolean difference cutters."""
    cutters = []

    # 1. Four 100% MATHEMATICALLY CIRCULAR Concentric Wheel-Arch Cutouts (V11: ZERO flattening & ZERO top arch notch!)
    #    Inboard tub stations (xr <= 0.74) stay safely below sloping inner hood; ALL outer arch stations (xr >= 0.80)
    #    carve an exact pure circle concentric to the front & rear tires!
    bm_wh = bmesh.new()
    uv_wh = bm_wh.loops.layers.uv.new("UVMap")
    for sx in (1.0, -1.0):
        for az, ya, ar, x_in, x_cap_end in (
            (spec.Z_FRONT_AXLE, spec.FRONT_R, FRONT_ARCH_R, 0.52, 0.74),
            (spec.Z_REAR_AXLE,  spec.REAR_R,  REAR_ARCH_R,  0.40, 0.72),
        ):
            n_arc = 72
            prof = []
            # Extend circular arc slightly below axle height (-16 deg .. +196 deg) so wheel arch enters sill cleanly round!
            a0 = -math.radians(18.0)
            a1 = math.pi + math.radians(18.0)
            for k in range(n_arc + 1):
                ang = a0 + (a1 - a0) * (k / float(n_arc))
                prof.append((ya + ar * math.sin(ang), az + ar * math.cos(ang)))
            prof.append((-0.06, az - ar * 0.94))
            prof.append((-0.06, az + ar * 0.94))

            x_stations = [x_in, x_in + 0.08, (x_in + x_cap_end) * 0.5, x_cap_end, 0.80, 0.88, 0.96, 1.15]
            rings = []
            for xr in x_stations:
                ring = []
                for (py, pz) in prof:
                    py_eff = py
                    if py > ya and xr <= x_cap_end:
                        # Clamp ONLY inner wheelwell tub roof safely below sloping inner hood valley!
                        y_cap = _query_top_y(xr, pz, bvh_ref) - 0.026
                        py_eff = max(ya + 0.02, min(py, y_cap))
                    ring.append((sx * xr, py_eff, pz))
                rings.append(ring)
            spec.add_loft(bm_wh, uv_wh, rings, lambda ir, j, nr, ns: (0.5, 0.5), cap_start=True, cap_end=True)
    cutters.append(_make_cutter_obj("_Cut_WheelArches", bm_wh))

    # 2. V12c Exact 33850.jpg Central Radiator Mouth + Sculpted L-Shaped Side Brake-Duct Bridges!
    #    Main center radiator mouth (|x| <= 0.354, y = 0.178..0.280) + crisp slim 26 mm L-stem +
    #    continuous horizontal painted L-foot (y = 0.178..0.232) cradling sleek horizontal rectangular
    #    upper brake ducts (|x| = 0.380..0.562, y = 0.232..0.278 — flush with main mouth upper brow!)
    bm_fm = bmesh.new()
    uv_fm = bm_fm.loops.layers.uv.new("UVMap")
    n_m = 60
    mouth_2d = []
    for k in range(n_m):
        ang = 2.0 * math.pi * k / n_m
        ca, sa = math.cos(ang), math.sin(ang)
        x_p = 0.354 * math.copysign(abs(ca) ** 0.52, ca)
        u_x = spec.clamp(abs(x_p) / 0.354, 0.0, 1.0)
        y_top_m = 0.280 - 0.004 * (u_x ** 2.2)
        y_bot_m = 0.178 + 0.006 * (u_x ** 2.2)
        y_ctr = 0.5 * (y_top_m + y_bot_m)
        h_half = 0.5 * (y_top_m - y_bot_m)
        y_p = y_ctr + h_half * math.copysign(abs(sa) ** 0.52, sa)
        mouth_2d.append((x_p, y_p))
    r_back = [(px * 0.94, py, 1.82) for (px, py) in mouth_2d]
    r_mid = [(px, py, 2.09) for (px, py) in mouth_2d]
    r_fwd = [(px * 1.01, py, 2.38) for (px, py) in mouth_2d]
    spec.add_loft(bm_fm, uv_fm, [r_back, r_mid, r_fwd], lambda ir, j, nr, ns: (0.5, 0.5),
                  cap_start=True, cap_end=True)

    # Twin crisp horizontal rectangular outer brake ducts sitting cleanly ON TOP of the L-shaped lower sill (33850.jpg!)
    n_bd = 44
    for sx in (1.0, -1.0):
        duct_2d = []
        for k in range(n_bd):
            ang = 2.0 * math.pi * k / n_bd
            ca, sa = math.cos(ang), math.sin(ang)
            x_d = sx * (0.471 + 0.091 * math.copysign(abs(ca) ** 0.46, ca))
            y_d = 0.255 + 0.023 * math.copysign(abs(sa) ** 0.48, sa)
            duct_2d.append((x_d, y_d))
        d_back = [(px * 0.96, py, 1.84) for (px, py) in duct_2d]
        d_mid = [(px, py, 2.07) for (px, py) in duct_2d]
        d_fwd = [(px * 1.005, py, 2.34) for (px, py) in duct_2d]
        spec.add_loft(bm_fm, uv_fm, [d_back, d_mid, d_fwd], lambda ir, j, nr, ns: (0.5, 0.5),
                      cap_start=True, cap_end=True)
    cutters.append(_make_cutter_obj("_Cut_FrontMouth", bm_fm))

    # 3. Sleek Wide Transverse Front Hood Hot-Air Radiator Extractor Slot (z in [1.075 .. 1.240], ONLY 15.5 cm from windshield!)
    bm_he = bmesh.new()
    uv_he = bm_he.loops.layers.uv.new("UVMap")
    he_poly = _round_poly_2d([
        (-0.340, 1.075), (0.340, 1.075),
        ( 0.340, 1.240), (-0.340, 1.240),
    ], r_corner=0.018, n_sub=4)
    he_bot, he_mid, he_top = [], [], []
    for (px, pz) in he_poly:
        t_z = spec.clamp((pz - 1.075) / (1.240 - 1.075), 0.0, 1.0)
        y_fl = 0.535 - 0.065 * t_z
        he_bot.append((px * 0.96, y_fl, pz))
        he_mid.append((px, y_fl + 0.14, pz))
        he_top.append((px * 1.02, 0.95, pz))
    spec.add_loft(bm_he, uv_he, [he_bot, he_mid, he_top], lambda ir, j, nr, ns: (0.5, 0.5),
                  cap_start=True, cap_end=True)
    cutters.append(_make_cutter_obj("_Cut_HoodExtractor", bm_he))

    # 4. Left & Right Recessed Outboard Teardrop Headlight Cavities (exact V5 spec.teardrop_headlight_contour!)
    bm_hl = bmesh.new()
    uv_hl = bm_hl.loops.layers.uv.new("UVMap")
    n_td = 48
    for sx in (1.0, -1.0):
        contour = [spec.teardrop_headlight_contour(sx, 2.0 * math.pi * k / n_td) for k in range(n_td)]
        r_bot, r_mid, r_top = [], [], []
        for (px, pz) in contour:
            yf = _query_top_y(abs(px), pz, bvh_ref)
            cx_t, cz_t, _tf = spec.teardrop_headlight_center(sx, pz)
            px_in = cx_t + (px - cx_t) * 0.86
            pz_in = cz_t + (pz - cz_t) * 0.88
            y_bot_lim = spec.y_bot(pz) + 0.075
            y_floor = max(y_bot_lim, yf - 0.148)
            r_bot.append((px_in, y_floor, pz_in))
            r_mid.append((px, yf + 0.008, pz))
            r_top.append((px * 1.01, yf + 0.26, pz))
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

    # (V6: real 1967 412P rear deck between Plexiglas canopy and Kamm ducktail is 100% smooth unbroken bodywork!)

    # 7. Real Pininfarina Slim Vertical Rounded-D Side Intake Slot Nestled Inside the Concave Door Cove!
    bm_si = bmesh.new()
    uv_si = bm_si.loops.layers.uv.new("UVMap")
    for sx in (1.0, -1.0):
        n_d = 24
        d_rings = []
        for z_pos, x_in, x_out, y_lo, y_hi in (
            (-0.308, 0.770, 0.945, 0.455, 0.585),
            (-0.345, 0.745, 0.915, 0.462, 0.578),
            (-0.390, 0.725, 0.865, 0.474, 0.566),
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

    # 9. Rear Fascia Open Spare-Wheel Bay + Lower Vent & Exhaust Notches (V7: CLEAN SMOOTH PAINTED UPPER REAR FASCIA!)
    bm_rb = bmesh.new()
    uv_rb = bm_rb.loops.layers.uv.new("UVMap")

    # 9a. Crisp wide open central spare-wheel bay (|x| <= 0.395, y in [0.445 .. 0.672], R = 0.028)
    _add_rounded_prism(
        bm_rb, uv_rb,
        (0.0, 0.5 * (spec.REAR_BAY_Y_BOT + spec.REAR_BAY_Y_TOP), -2.26),
        (0.0, 0.5 * (spec.REAR_BAY_Y_BOT + spec.REAR_BAY_Y_TOP), -1.66),
        half_w=spec.REAR_BAY_HALF_W,
        half_h=0.5 * (spec.REAR_BAY_Y_TOP - spec.REAR_BAY_Y_BOT),
        corner_r=0.028, n_corner=8,
    )

    # 9b. Twin small elongated dark rear-deck latch pockets directly behind V12 Plexiglas window (top_down x=1758 -> z=-1.905!)
    for sx in (1.0, -1.0):
        _add_rounded_prism(
            bm_rb, uv_rb,
            (sx * 0.245, 0.660, -1.905),
            (sx * 0.245, 0.900, -1.905),
            half_w=0.026, half_h=0.052, corner_r=0.018, n_corner=6,
        )
        # Quad-exhaust clearance pockets between lower rectangular white aprons (EXHAUST_X = 0.318)
        _add_rounded_prism(
            bm_rb, uv_rb,
            (sx * spec.EXHAUST_X, 0.182, -2.24),
            (sx * spec.EXHAUST_X, 0.182, -1.80),
            half_w=0.052, half_h=0.075, corner_r=0.032, n_corner=6,
        )

    # 9c. Recessed central dark horizontal vent slot between tail straps (y = 0.295, |x| <= 0.225 — exact rear_deadon!)
    _add_rounded_prism(
        bm_rb, uv_rb,
        (0.0, 0.295, -2.24), (0.0, 0.295, -1.90),
        half_w=0.225, half_h=0.018, corner_r=0.014, n_corner=6,
    )
    cutters.append(_make_cutter_obj("_Cut_RearBay", bm_rb))

    return cutters


# ---------------- Side Window Contour & Sculpted Body Additions ----------------

def _side_window_outline(sx, n_per_edge=12):
    """Exact V7 sleek compact trapezoidal side window aperture (locked 1:1 to side_right & top_down!).
    Sits cleanly BELOW painted roof crown (sa = 0.44 -> |x| = 0.38 m, y = 0.94 m)
    with steep painted A-pillar (z = +0.18..+0.30) and near-vertical B-pillar (z = -0.37..-0.32)!
    """
    corners = [
        (0.032, 0.435),  # Rear top under sleek roof cant-rail
        (0.402, 0.435),  # Front top cleanly behind continuous arched A-pillar (photo.jpg!)
        (0.402, 0.960),  # Front bottom cleanly behind continuous arched A-pillar (ZERO diagonal kink!)
        (0.032, 0.960),  # Rear bottom ahead of B-pillar
    ]
    poly = _round_poly_2d(corners, r_corner=0.016, n_sub=max(4, n_per_edge // 2))
    return [(sz, sx * sa) for (sz, sa) in poly]


def _add_boxed_lower_rear_apron(bm_body, uv_body):
    """Exact V7 Ferrari 412P twin crisp rectangular white lower rear aprons (|x| = 0.405..0.635, y = 0.130..0.325)
    flanking the quad stacked exhausts (|x| = 0.318) + central bridge under horizontal slot (exact rear_deadon.png!)"""
    z_front = -2.005
    z_back = -1.895
    y_bot = 0.132
    y_top = 0.345
    ex_x = spec.EXHAUST_X  # 0.318
    ex_hw = 0.056
    ex_y_top = 0.262

    for sx in (1.0, -1.0):
        # Twin signature crisp rectangular white lower rear valance flaps outside exhausts!
        x0 = sx * (ex_x + ex_hw)  # 0.374
        x1 = sx * 0.632
        cx = 0.5 * (x0 + x1)
        wx = abs(x1 - x0)
        _add_bevel_box(
            bm_body, uv_body,
            (cx, 0.5 * (y_bot + y_top), 0.5 * (z_front + z_back)),
            (wx, y_top - y_bot, abs(z_front - z_back)),
            uv_tile=(0, 0), bevel_w=0.0045,
        )
        # Upper bridge directly above exhaust notch
        _add_bevel_box(
            bm_body, uv_body,
            (sx * ex_x, 0.5 * (ex_y_top + y_top), 0.5 * (z_front + z_back)),
            (ex_hw * 2.0 + 0.004, y_top - ex_y_top, abs(z_front - z_back)),
            uv_tile=(0, 0), bevel_w=0.0030,
        )

    # Center rear valance bridge above & below horizontal vent slot (y = 0.295, |x| <= 0.225)
    c_hw = ex_x - ex_hw
    _add_bevel_box(
        bm_body, uv_body,
        (0.0, 0.5 * (0.225 + 0.275), 0.5 * (z_front + z_back)),
        (c_hw * 2.0, 0.050, abs(z_front - z_back)),
        uv_tile=(0, 0), bevel_w=0.0025,
    )
    _add_bevel_box(
        bm_body, uv_body,
        (0.0, 0.5 * (0.315 + y_top), 0.5 * (z_front + z_back)),
        (c_hw * 2.0, y_top - 0.315, abs(z_front - z_back)),
        uv_tile=(0, 0), bevel_w=0.0025,
    )
    for sx in (1.0, -1.0):
        _add_bevel_box(
            bm_body, uv_body,
            (sx * 0.244, 0.295, 0.5 * (z_front + z_back)),
            (0.044, 0.042, abs(z_front - z_back)),
            uv_tile=(0, 0), bevel_w=0.0020,
        )


def _add_body_sculpted_additions(bm_body, uv_body, bvh_ref):
    """Add V7 narrow semicircular bubble roof crown, crisp steep painted A-pillars, twin rectangular
    lower rear aprons, central nose septum, outer cheek winglets, bullet mirrors & 5/5/9 louver slats."""
    swatch_faces = set()

    # 1. V11b 100% Seamless Bubble Roof Crown kissing Catmull-Clark B-pillar to 0.0 mm (ZERO step, ZERO flipped normals!)
    roof_sz = np.linspace(-0.08, 0.440, 26)
    roof_sa_base = np.linspace(-1.0, 1.0, 26)
    roof_out, roof_in = [], []
    for sz_v in roof_sz:
        sz_f = float(sz_v)
        # Gracefully flare cant-rail slightly into B-pillar behind side window so top-down silhouette has ZERO sharp step!
        sa_lim = 0.440 + 0.085 * spec.smoothstep(0.05, -0.08, sz_f)
        k_bvh = spec.smoothstep(0.06, -0.02, sz_f)
        tuck_rear = 0.0020 * spec.smoothstep(0.00, -0.08, sz_f)
        row_o, row_i = [], []
        for s_norm in roof_sa_base:
            sa_f = float(s_norm) * sa_lim
            po = list(canopy_pt(sz_f, sa_f, offset=0.0))
            pi = list(canopy_pt(sz_f, sa_f, offset=-0.0075))
            if k_bvh > 0.0:
                y_bvh = _query_top_y(abs(po[0]), po[2], bvh_ref, fallback=po[1])
                y_target = y_bvh - tuck_rear
                dy = (y_target - po[1]) * k_bvh
                po[1] += dy
                pi[1] += dy
            row_o.append(tuple(po))
            row_i.append(tuple(pi))
        roof_out.append(row_o)
        roof_in.append(row_i)
    _ro, ri, _rr = _add_thick_patch(bm_body, uv_body, roof_out, roof_in, smooth_outer=True, smooth_rim=False)
    swatch_faces.update(ri)

    # 2. V12b Continuous Arched Painted A-Pillars seamlessly continuing the exact roof front header line (photo.jpg!)
    #    Runs along constant transverse canopy arch sz_c = 0.420 (sz in [0.400..0.440], flush with roof_sz[-1] = 0.440!)
    #    from roof edge (sa=0.415) cleanly down to door beltline (sa=0.990) — ZERO forward diagonal kink, ZERO seam!
    for sx in (1.0, -1.0):
        a_t = np.linspace(0.0, 1.0, 18)
        w_t = np.linspace(-1.0, 1.0, 5)
        a_out, a_in = [], []
        for tt in a_t:
            sz_c = 0.420
            sa_c = 0.415 + 0.575 * float(tt)
            row_o, row_i = [], []
            for wt in w_t:
                sz_p = spec.clamp(sz_c + 0.020 * float(wt), 0.0, 1.0)
                row_o.append(canopy_pt(sz_p, sx * sa_c, offset=0.0))
                row_i.append(canopy_pt(sz_p, sx * sa_c, offset=-0.0075))
            a_out.append(row_o)
            a_in.append(row_i)
        _ao, ai, ar = _add_thick_patch(bm_body, uv_body, a_out, a_in, smooth_outer=True, smooth_rim=False)
        swatch_faces.update(ai)
        swatch_faces.update(ar)

        # Clean subtle corner fillets bridging roof cant-rail -> arched A-pillar & B-pillar
        for sz_g0, sz_g1 in ((0.00, 0.048), (0.375, 0.420)):
            g_out, g_in = [], []
            for u_g in np.linspace(0.0, 1.0, 5):
                sz_v = sz_g0 + (sz_g1 - sz_g0) * float(u_g)
                sa_hi = 0.462 if (sz_g0 < 0.1 and u_g < 0.4) or (sz_g0 > 0.2 and u_g > 0.6) else 0.442
                g_out.append([canopy_pt(sz_v, sx * float(sa), offset=0.0) for sa in np.linspace(0.425, sa_hi, 4)])
                g_in.append([canopy_pt(sz_v, sx * float(sa), offset=-0.0075) for sa in np.linspace(0.425, sa_hi, 4)])
            _go, gi, gr = _add_thick_patch(bm_body, uv_body, g_out, g_in, smooth_outer=True, smooth_rim=False)
            swatch_faces.update(gi)
            swatch_faces.update(gr)

    # 2b. Twin Rectangular White Lower Rear Valance Aprons flanking quad exhausts!
    _add_boxed_lower_rear_apron(bm_body, uv_body)

    # 2c. Crisp Vertical Central Radiator Septum (16 mm wide — outer L-shaped dividers are solid sculpted Karosserie!)
    faces_before_sep = set(bm_body.faces)
    _add_bevel_box(
        bm_body, uv_body,
        (0.0, 0.229, 2.072), (0.016, 0.100, 0.068),
        rot_euler=(-0.10, 0.0, 0.0), uv_tile=(0, 0), bevel_w=0.0020,
    )
    for f in bm_body.faces:
        if f not in faces_before_sep:
            swatch_faces.add(f)

    # 3. Sculpted Thin Knife-Edge Front Cheek Aero Winglets / Dive Planes strictly BELOW headlamps (exact #24/#22!)
    faces_before_wings = set(bm_body.faces)
    for sx in (1.0, -1.0):
        w_rings = []
        n_w = 20
        for i in range(n_w):
            t = i / float(n_w - 1)
            z_w = 2.075 - 0.420 * t
            y_w = 0.190 + 0.046 * (t ** 1.05)
            p_side, _ = _query_side_pt_nrm(sx, y_w, z_w, bvh_ref)
            x_root = abs(p_side[0]) - 0.025
            span = 0.056 * (math.sin(math.pi * (0.10 + 0.85 * t)) ** 0.80)
            x_tip = abs(p_side[0]) + span
            th_root = 0.0068 * (1.0 - 0.22 * t)
            th_tip = 0.0018
            dy_tip = 0.005 * math.sin(math.pi * (0.12 + 0.78 * t))
            ring = [
                (sx * x_root,                 y_w + th_root, z_w),
                (sx * (x_root + span * 0.55), y_w + th_root * 0.72 + dy_tip * 0.45, z_w),
                (sx * (x_tip - 0.006),        y_w + th_tip * 1.45 + dy_tip * 0.92, z_w),
                (sx * x_tip,                  y_w + th_tip * 0.35 + dy_tip, z_w),
                (sx * x_tip,                  y_w - th_tip * 0.35 + dy_tip, z_w),
                (sx * (x_tip - 0.006),        y_w - th_tip * 1.35 + dy_tip * 0.92, z_w),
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

    # 5. Real 3D Surface-Conformal Beveled Painted Cooling Louver Slats (sleek 72% body-colored ribs — bonhams_01 & 03!)
    for sx in (1.0, -1.0):
        for (_lname, z_r, z_f, y_b, y_t, n_slots, c_fa, c_ra) in _louver_pocket_spec():
            span_y = y_t - y_b
            step_y = span_y / float(n_slots)
            slat_h = step_y * 0.80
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
                    # Stamped outward-angled body-colored louver blade casting crisp thin horizontal shadow slot!
                    pts_c = [
                        pv - nv * 0.0014 + up * (hh * 0.88),
                        pv + nv * 0.0010 + up * (hh * 0.05),
                        pv + nv * 0.0026 - up * (hh * 0.82),
                        pv - nv * 0.0135 - up * (hh * 0.45),
                        pv - nv * 0.0135 + up * (hh * 0.94),
                        pv - nv * 0.0032 + up * (hh * 1.02),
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
                    x_outer = min(x_out_max, abs(p_side[0]) - 0.020)
                    if py < ya:
                        t_lo = spec.clamp((ya - py) / max(0.05, ya - 0.13), 0.0, 1.0)
                        x_outer -= 0.032 * (t_lo ** 1.4)
                    xr = x_in + (max(x_in + 0.02, x_outer) - x_in) * frac_x
                    py_eff = py
                    if py > ya:
                        hw_loc = spec.half_width(pz)
                        y_cap = _query_top_y(min(xr, hw_loc - 0.025), pz, bvh_ref) - 0.024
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

    # 2. Bright Satin Cast-Aluminum Inner Teardrop Headlight Bucket Liners (gleams like photo14 & bonhams_00 — NO black pits!)
    n_td = 40
    for sx in (1.0, -1.0):
        contour = [spec.teardrop_headlight_contour(sx, 2.0 * math.pi * k / n_td) for k in range(n_td)]
        r_top, r_mid, r_bot = [], [], []
        for (px, pz) in contour:
            yf = _query_top_y(abs(px), pz, bvh_ref)
            cx_t, cz_t, _tf = spec.teardrop_headlight_center(sx, pz)
            px_t = cx_t + (px - cx_t) * 0.945
            pz_t = cz_t + (pz - cz_t) * 0.950
            px_m = cx_t + (px - cx_t) * 0.885
            pz_m = cz_t + (pz - cz_t) * 0.900
            px_b = cx_t + (px - cx_t) * 0.835
            pz_b = cz_t + (pz - cz_t) * 0.855
            y_fl = max(spec.y_bot(pz) + 0.075, yf - 0.146)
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
        _add_bevel_box(bm, uv, (sx * 0.785, 0.520, -0.378), (0.095, 0.120, 0.016), uv_tile=(0, 3), bevel_w=0.002)

    # 4a. Dark Flocked Satin-Charcoal Inner Roof Headliner & Inner A-Pillar Liners (synced to V7 sa=0.440!)
    hl_sz = np.linspace(-0.04, 0.440, 12)
    hl_sa = np.linspace(-0.438, 0.438, 18)
    hl_grid = [[canopy_pt(float(sz), float(sa), offset=-0.011) for sa in hl_sa] for sz in hl_sz]
    _add_grid_patch(
        bm, uv, hl_grid,
        uv_fn=lambda r, c, nr, nc: spec.tile_uv(0, 3, c / max(1, nc - 1), r / max(1, nr - 1)),
        smooth=True, flip=True,
    )
    for sx in (1.0, -1.0):
        ap_in_grid = []
        for tt in np.linspace(0.0, 1.0, 14):
            sz_c = 0.420
            sa_c = 0.415 + 0.575 * float(tt)
            ap_in_grid.append([
                canopy_pt(spec.clamp(sz_c + 0.019 * float(wt), 0.0, 1.0),
                          sx * sa_c,
                          offset=-0.011)
                for wt in np.linspace(-1.0, 1.0, 4)
            ])
        _add_grid_patch(
            bm, uv, ap_in_grid,
            uv_fn=lambda r, c, nr, nc: spec.tile_uv(0, 3, 0.5, 0.5),
            smooth=True, flip=(sx > 0),
        )

    # 4b. Full-Height Surface-Conformal PURE DARK CHARCOAL Rear V12 Engine Bay Shroud!
    n_px = 44
    eng_shroud_poly = [_teardrop_rear_plex_pt(2.0 * math.pi * k / n_px, scale=0.985) for k in range(n_px)]
    r_eb_top, r_eb_mid, r_eb_bot = [], [], []
    for (px, pz) in eng_shroud_poly:
        y_deck_p = _query_top_y(abs(px), pz, bvh_ref)
        r_eb_top.append((px, y_deck_p - 0.007, pz))
        r_eb_mid.append((px * 0.975, 0.58, pz))
        r_eb_bot.append((px * 0.945, 0.305, pz))
    spec.add_loft(
        bm, uv, [r_eb_bot, r_eb_mid, r_eb_top],
        uv_fn=lambda ir, j, nr, ns: spec.tile_uv(0, 3, j / max(1, ns), ir / 2.0),
        cap_start=True, cap_end=False, smooth=True,
    )
    # Dark floors for the twin tiny rear-deck latch pockets directly behind V12 Plexiglas!
    for sx in (1.0, -1.0):
        _add_bevel_box(bm, uv, (sx * 0.245, 0.720, -1.905), (0.056, 0.018, 0.110), uv_tile=(0, 3), bevel_w=0.002)

    # 5. Full 5-Sided Dark Matte Recessed Wide Transverse Hood Radiator Extractor Slot (z in [1.075..1.240], |x|<=0.340!)
    _add_bevel_box(bm, uv, (0.0, 0.525, 1.158), (0.68, 0.020, 0.165), rot_euler=(-0.22, 0.0, 0.0),
                   uv_tile=(0, 3), bevel_w=0.003)
    for sx in (1.0, -1.0):
        _add_bevel_box(bm, uv, (sx * 0.337, 0.585, 1.158), (0.016, 0.14, 0.165), uv_tile=(0, 1), bevel_w=0.002)
    he_xs = np.linspace(-0.335, 0.335, 15)
    he_rear_top = [(float(x), _query_top_y(abs(float(x)), 1.079, bvh_ref) - 0.003, 1.079) for x in he_xs]
    he_rear_bot = [(float(x) * 0.96, 0.525, 1.079) for x in he_xs]
    _add_grid_patch(
        bm, uv, [he_rear_bot, he_rear_top],
        uv_fn=lambda r, c, nr, nc: spec.tile_uv(0, 1, c / max(1, nc - 1), r / max(1, nr - 1)),
        smooth=True, flip=False,
    )
    _add_bevel_box(bm, uv, (0.0, 0.570, 1.236), (0.670, 0.140, 0.018), uv_tile=(0, 1), bevel_w=0.002)

    # 6. Deep Dark Front Radiator Mouth + Twin Outer Brake-Duct Backing Tunnel (ZERO chin poke-through!)
    _add_bevel_box(bm, uv, (0.0, 0.232, 1.85), (1.16, 0.105, 0.03), uv_tile=(0, 3), bevel_w=0.003)

    # 7. Flush Recessed Inner Spare-Wheel Bay Liner + Lower Vent Slot Backing (ZERO upper rear grilles!)
    ym_rb = 0.5 * (spec.REAR_BAY_Y_BOT + spec.REAR_BAY_Y_TOP)
    bh_rb = spec.REAR_BAY_Y_TOP - spec.REAR_BAY_Y_BOT
    _add_bevel_box(bm, uv, (0.0, ym_rb, -1.665), (spec.REAR_BAY_HALF_W * 2.0, bh_rb + 0.006, 0.022), uv_tile=(0, 3), bevel_w=0.003)
    _add_bevel_box(bm, uv, (0.0, spec.REAR_BAY_Y_BOT + 0.004, -1.830), (spec.REAR_BAY_HALF_W * 1.98, 0.014, 0.34), uv_tile=(0, 3), bevel_w=0.002)
    _add_bevel_box(bm, uv, (0.0, spec.REAR_BAY_Y_TOP - 0.004, -1.830), (spec.REAR_BAY_HALF_W * 1.98, 0.014, 0.34), uv_tile=(0, 3), bevel_w=0.002)
    for sx in (1.0, -1.0):
        _add_bevel_box(bm, uv, (sx * (spec.REAR_BAY_HALF_W - 0.005), ym_rb, -1.830), (0.014, bh_rb, 0.34),
                       uv_tile=(0, 3), bevel_w=0.002)
    _add_bevel_box(bm, uv, (0.0, 0.295, -1.925), (0.450, 0.036, 0.020), uv_tile=(0, 3), bevel_w=0.002)

    # 8. Slim Satin-Black Rubber Gaskets Flush Around Full Wrap-Around Windshield Arch & Rear Plexiglas Canopy
    ws_bot = [canopy_pt(0.992, float(sa), offset=0.0018) for sa in np.linspace(-0.98, 0.98, 34)]
    ws_top = [canopy_pt(0.440, float(sa), offset=0.0005) for sa in np.linspace(-0.98, 0.98, 34)]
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
            cx_t, cz_t, _tf = spec.teardrop_headlight_center(sx, pz)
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
            cx_t, cz_t, _tf = spec.teardrop_headlight_center(sx, rz)
            dx, dz = rx - cx_t, rz - cz_t
            dl = max(1e-5, math.hypot(dx, dz))
            px = rx + (dx / dl) * 0.0022
            pz = rz + (dz / dl) * 0.0022
            py = _query_top_y(abs(px), pz, bvh_ref) + 0.0022
            _add_rivet(bm, uv, (px, py, pz), (sx * 0.25, 0.94, 0.22), r=0.0020, h=0.0010, uv_tile=(1, 0))

    # 2. PAPER-THIN, FLAT, FLUSH BRUSHED-ALUMINUM SIDE-WINDOW PERIMETER RIBBON (exact p13 & p9!)
    for sx in (1.0, -1.0):
        win_outline = _side_window_outline(sx, n_per_edge=12)
        pts_perim = [canopy_pt(sz_p, sa_p, offset=0.0) for (sz_p, sa_p) in win_outline]
        nrms_perim = [canopy_normal(sz_p, sa_p) for (sz_p, sa_p) in win_outline]
        _add_flat_ribbon_strip(
            bm, uv, pts_perim, nrms_perim,
            half_w=0.0062, thick_out=0.0016, thick_in=0.0022, closed=True, uv_tile=(0, 0),
        )

        # Authentic 1967 412P flush-framed sliding Perspex vent rectangle (synced to V12b rectangular side window!)
        vent_corners = [
            (0.110, 0.650),
            (0.378, 0.650),
            (0.378, 0.935),
            (0.110, 0.935),
        ]
        vent_poly = _round_poly_2d(vent_corners, r_corner=0.014, n_sub=4)
        pts_vt = [canopy_pt(sz_p, sx * sa_p, offset=-0.0005) for (sz_p, sa_p) in vent_poly]
        nrms_vt = [canopy_normal(sz_p, sx * sa_p) for (sz_p, sa_p) in vent_poly]
        _add_flat_ribbon_strip(
            bm, uv, pts_vt, nrms_vt,
            half_w=0.0024, thick_out=0.0012, thick_in=0.0018, closed=True, uv_tile=(0, 0),
        )
        # Tiny machined aluminum finger-pull stud on sliding vent pane
        p_kn = canopy_pt(0.175, sx * 0.790, offset=0.0012)
        n_kn = canopy_normal(0.175, sx * 0.790)
        _add_rivet(bm, uv, p_kn, n_kn, r=0.0065, h=0.0038, uv_tile=(1, 0))

    # 2b. Razor-Slim Flush Riveted Brushed-Aluminum Teardrop Rear Plexiglas Canopy Bezel (24 rivets!)
    n_px_b = 48
    px_bez_rings = []
    for k in range(n_px_b):
        th = 2.0 * math.pi * k / n_px_b
        p_in = _teardrop_rear_plex_pt(th, scale=0.992)
        p_out = _teardrop_rear_plex_pt(th, scale=1.018)
        yi = _query_top_y(abs(p_in[0]), p_in[1], bvh_ref)
        yo = _query_top_y(abs(p_out[0]), p_out[1], bvh_ref)
        px_bez_rings.append([
            (p_in[0],  yi - 0.0005, p_in[1]),
            (p_in[0],  yi + 0.0016, p_in[1]),
            (p_out[0], yo + 0.0014, p_out[1]),
            (p_out[0], yo - 0.0008, p_out[1]),
        ])
    px_bez_rings.append(px_bez_rings[0])
    spec.add_loft(
        bm, uv, px_bez_rings,
        uv_fn=lambda ir, j, nr, ns: spec.tile_uv(0, 0, ir / max(1, nr - 1), j / max(1, ns)),
        cap_start=False, cap_end=False, smooth=True,
    )
    for kr in range(24):
        th = 2.0 * math.pi * kr / 24.0
        rx, rz = _teardrop_rear_plex_pt(th, scale=1.006)
        ry = _query_top_y(abs(rx), rz, bvh_ref) + 0.0016
        _add_rivet(bm, uv, (rx, ry, rz), (0.0, 1.0, 0.0), r=0.0022, h=0.0010, uv_tile=(1, 0))

    # 3. Twin Classic Polished-Chrome Rear Clamshell Quick-Release Dzus Latches (tucked cleanly outboard of rear deck slots!)
    for sx in (1.0, -1.0):
        lx, lz = sx * 0.380, -1.895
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

    # 1. Semicircular Wrap-Around Compound-Curved Bubble Windshield cleanly meeting continuous transverse A-pillar arch!
    ws_sz = np.linspace(0.436, 0.995, 24)
    ws_sa = np.linspace(-1.0, 1.0, 44)
    ws_grid = []
    for sz in ws_sz:
        row = [canopy_pt(float(sz), float(u_sa) * 0.975, offset=-0.0015) for u_sa in ws_sa]
        ws_grid.append(row)
    _add_grid_patch(
        bm, uv, ws_grid,
        uv_fn=lambda r, c, nr, nc: (c / max(1, nc - 1), r / max(1, nr - 1)),
        smooth=True,
    )

    # 2. Full Seamless Flush Compound-Curved Side Windows (V12b clean rectangular aperture matching photo.jpg!)
    for sx in (1.0, -1.0):
        full_grid = []
        for u_sa in np.linspace(0.0, 1.0, 14):
            sa_abs = 0.435 + (0.958 - 0.435) * float(u_sa)
            row = [
                canopy_pt(float(sz), sx * sa_abs, offset=-0.0020)
                for sz in np.linspace(0.032, 0.402, 16)
            ]
            full_grid.append(row)
        _add_grid_patch(
            bm, uv, full_grid,
            uv_fn=lambda r, c, nr, nc: (c / max(1, nc - 1), r / max(1, nr - 1)),
            smooth=True, flip=(sx < 0),
        )

    # 3. Flush Smoothly CONVEX Domed Rear Plexiglas V12 Engine Canopy naturally continuing the roof arch (photo.jpg!)
    n_px = 48
    n_rad = 10
    plex_rings = []
    for ir in range(n_rad):
        sc = 1.004 * (1.0 - ir / float(n_rad))
        ring = []
        for k in range(n_px):
            px, pz = _teardrop_rear_plex_pt(2.0 * math.pi * k / n_px, scale=sc)
            # Subtle +8 mm flush dome lift over the already-arched continuous bvh_ref fastback spine!
            crown_lift = 0.0015 + 0.0085 * (1.0 - (sc / 1.004) ** 2)
            py = _query_top_y(abs(px), pz, bvh_ref) + crown_lift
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
                cx_t, cz_t, _tf = spec.teardrop_headlight_center(sx, pz_out)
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


# ---------------- Lightweight Exterior-Visible Interior Shell (INT_Shell — Real-Car CAR_HEIGHT = 0.985 m!) ----------------

def _build_int_shell(mats, tex_files):
    """Build lightweight exterior-visible dark interior tub, solid dark rear bulkhead (ZERO white keyhole!),
    ribbed crimson/black seats, tubular roll bar, curved dash silhouette & LHD matte-black 3-spoke wheel."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    # 1. Dark Charcoal Floor Tub, Inner Sills & Solid Canopy-Conformal Dark Rear Bulkhead!
    #    Positioned at sz=0.056 (z=-0.250), cleanly +23 mm IN FRONT of Karosserie's rear Boolean cut wall (z=-0.273)
    #    so ZERO white/body-colored wall ever appears behind the seats through the windshield!
    _add_bevel_box(bm, uv, (0.0, 0.165, 0.10), (1.08, 0.044, 1.16), uv_tile=(0, 3), bevel_w=0.008)
    bk_sa = np.linspace(-0.98, 0.98, 24)
    bk_f_top = [canopy_pt(0.056, float(sa), offset=-0.008) for sa in bk_sa]
    bk_f_bot = [(p[0] * 0.96, 0.165, p[2]) for p in bk_f_top]
    bk_b_top = [(p[0], p[1], p[2] - 0.018) for p in bk_f_top]
    bk_b_bot = [(p[0] * 0.96, 0.165, p[2] - 0.018) for p in bk_f_top]
    _add_thick_patch(
        bm, uv, [bk_f_bot, bk_f_top], [bk_b_bot, bk_b_top],
        uv_fn=lambda u, v: spec.tile_uv(0, 3, u, v), smooth_outer=True, smooth_rim=False,
    )
    # Dark satin-black central monocoque spine tunnel & rear center backbone
    _add_bevel_box(bm, uv, (0.0, 0.275, 0.08), (0.165, 0.185, 1.04), uv_tile=(0, 1), bevel_w=0.014)
    _add_bevel_box(bm, uv, (0.0, 0.500, -0.355), (0.140, 0.540, 0.024), uv_tile=(0, 1), bevel_w=0.008)
    for sx in (1.0, -1.0):
        _add_bevel_box(bm, uv, (sx * 0.545, 0.365, 0.02), (0.052, 0.350, 1.00), uv_tile=(0, 3), bevel_w=0.010)

    # 2. Curved Matte-Black Ferrari 412P Dashboard Cowl (tucked cleanly inside V4 z=+0.94 low horseshoe cowl!)
    dash_rings = []
    for xs in np.linspace(-0.52, 0.52, 13):
        xf = float(xs)
        u2 = (xf / 0.54) ** 2
        z_f = 0.760 - 0.285 * u2
        z_r = 0.390 - 0.048 * u2
        dash_rings.append([
            (xf, 0.490, z_r),
            (xf, 0.568, z_r + 0.022),
            (xf, 0.580, 0.5 * (z_r + z_f)),
            (xf, 0.558, z_f),
            (xf, 0.482, z_f - 0.015),
        ])
    spec.add_loft(
        bm, uv, dash_rings,
        uv_fn=lambda ir, j, nr, ns: spec.tile_uv(0, 1, ir / max(1, nr - 1), j / max(1, ns)),
        cap_start=True, cap_end=True, smooth=True,
    )
    # LHD Driver Gauge Binnacle Hood at +DRIVER_X
    _add_bevel_box(bm, uv, (spec.DRIVER_X, 0.592, 0.440), (0.31, 0.095, 0.145), uv_tile=(0, 1), bevel_w=0.014)
    for gx_off in (-0.068, 0.068):
        gx = spec.DRIVER_X + gx_off
        spec.add_tube(bm, uv, [(gx, 0.590, 0.368), (gx, 0.590, 0.358)], [0.035, 0.033], n_seg=18,
                      uv_fn=lambda ir, j, nr, ns: spec.tile_uv(1, 0, j / max(1, ns), ir))

    # 3. Twin Iconic Ribbed Crimson/Black Racing Bucket Seats (calibrated to V4 CAR_HEIGHT = 0.985 m!)
    for sx in (1.0, -1.0):
        sx_c = sx * spec.DRIVER_X
        _add_bevel_box(bm, uv, (sx_c, 0.232, 0.02), (0.355, 0.065, 0.44), uv_tile=(2, 3), bevel_w=0.015)
        for rz in (-0.12, -0.02, 0.08, 0.18):
            spec.add_tube(bm, uv, [(sx_c - 0.125, 0.268, rz), (sx_c + 0.125, 0.268, rz)], 0.020, n_seg=12,
                          uv_fn=lambda ir, j, nr, ns: spec.tile_uv(2, 3, j / max(1, ns), ir))
        back_rings = [
            [(sx_c - 0.165, 0.252, -0.125), (sx_c + 0.165, 0.252, -0.125),
             (sx_c + 0.165, 0.252, -0.185), (sx_c - 0.165, 0.252, -0.185)],
            [(sx_c - 0.158, 0.480, -0.200), (sx_c + 0.158, 0.480, -0.200),
             (sx_c + 0.158, 0.480, -0.250), (sx_c - 0.158, 0.480, -0.250)],
            [(sx_c - 0.132, 0.718, -0.238), (sx_c + 0.132, 0.718, -0.238),
             (sx_c + 0.132, 0.718, -0.276), (sx_c - 0.132, 0.718, -0.276)],
        ]
        spec.add_loft(
            bm, uv, back_rings,
            uv_fn=lambda ir, j, nr, ns: spec.tile_uv(2, 3, j / max(1, ns), ir / 2.0),
            cap_start=True, cap_end=True, smooth=True,
        )
        for k_rib in range(5):
            t = (k_rib + 0.5) / 5.0
            ry = 0.295 + 0.388 * t
            rz = -0.140 - 0.102 * t
            rw = 0.135 - 0.022 * t
            spec.add_tube(bm, uv, [(sx_c - rw, ry, rz), (sx_c + rw, ry, rz)], 0.020, n_seg=12,
                          uv_fn=lambda ir, j, nr, ns: spec.tile_uv(2, 3, j / max(1, ns), ir))
        for bx in (-0.165, 0.165):
            _add_bevel_box(bm, uv, (sx_c + bx, 0.370, -0.115), (0.048, 0.255, 0.225),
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
    rim_r = 0.148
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
    spec.add_tube(bm, uv, [(0.04, 0.35, 0.11), (0.06, 0.495, 0.13)], 0.006, n_seg=10,
                  uv_fn=lambda ir, j, nr, ns: spec.tile_uv(1, 0, 0.5, 0.5))
    spec.add_tube(bm, uv, [(0.06, 0.490, 0.13), (0.06, 0.510, 0.13), (0.06, 0.530, 0.13)],
                  [0.009, 0.019, 0.007], n_seg=14, uv_fn=lambda ir, j, nr, ns: spec.tile_uv(0, 1, 0.5, 0.5))
    mx_m, my_m, mz_m = spec.MIRROR_M_POS
    spec.add_tube(bm, uv, [(mx_m, my_m + 0.042, mz_m - 0.01), (mx_m, my_m, mz_m)], 0.005, n_seg=10,
                  uv_fn=lambda ir, j, nr, ns: spec.tile_uv(1, 0, 0.5, 0.5))
    _add_bevel_box(bm, uv, (mx_m, my_m, mz_m), (0.140, 0.038, 0.022), uv_tile=(0, 1), bevel_w=0.005)

    # 6. Tubular Satin-Black Racing Roll Bar + Diagonal Brace Tucked Cleanly Inside Narrow V7 Bubble Dome!
    rh_pts = [
        (-0.42, 0.26, -0.280),
        (-0.39, 0.72, -0.276),
        (-0.27, 0.885, -0.272),
        ( 0.00, 0.945, -0.270),
        ( 0.27, 0.885, -0.272),
        ( 0.39, 0.72, -0.276),
        ( 0.42, 0.26, -0.280),
    ]
    spec.add_tube(bm, uv, rh_pts, 0.018, n_seg=18, uv_fn=lambda ir, j, nr, ns: spec.tile_uv(0, 1, j / max(1, ns), ir))
    spec.add_tube(bm, uv, [(0.29, 0.870, -0.273), (-0.35, 0.38, -0.279)], 0.013, n_seg=14,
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
            if fc_os[2] > -1.890:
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
        if v_os[2] < -1.915 and v_os[1] < 0.820:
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

    # 6. Compute Exact 3D OmegaSim Headlamp Anchors Inside V11b #21-Locked Wide Ovoid Buckets (164mm + 124mm Carello!)
    hl_up_x, hl_up_z = 0.728, 1.748
    hl_up_y = _query_top_y(hl_up_x, hl_up_z, bvh_ref) - 0.092
    hl_lo_x, hl_lo_z = 0.694, 1.942
    hl_lo_y = max(0.280, _query_top_y(hl_lo_x, hl_lo_z, bvh_ref) - 0.074)

    anchors_dict = {
        "bvh_ref": bvh_ref,
        "headlamp_upper": (hl_up_x, float(hl_up_y), hl_up_z),
        "headlamp_lower": (hl_lo_x, float(hl_lo_y), hl_lo_z),
    }

    return objs, bvh_ref_obj, anchors_dict
