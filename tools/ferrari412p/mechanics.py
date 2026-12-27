#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Gran Turismo 7-grade mechanical, V12 engine bay, Kamm-tail rear hardware,
front radiator/headlamp, and greenhouse trim builder for the 1967 Ferrari 412P.

Builds four OmegaSim-tagged Blender objects sharing the 4x4 details atlas:
  1. Details_Technik (rolle="anbau")      — V12 block, Testa-Rossa cam covers,
     Weber 40 DCN/2 carbs, rear spaceframe & red helical coilovers, open spare-
     wheel bay & horizontal racing spare tire, twin rear wire-mesh vents, twin
     tan stitched leather straps & black rubber T-latches, quad white-ceramic
     exhaust pipes, front angled radiator & mouth grille, teardrop headlamp
     buckets, rubber window/headlamp seals, wiper blade.
  2. CHROME_Teile (rolle="anbau")         — 12 turned brass flared V12 velocity
     stacks, billet fuel rails & throttle linkage, riveted aluminum rear-grille
     frames, steel strap buckles, Monza flip-top fuel caps, door triggers,
     chrome headlamp parabolic reflectors & bezels, chrome Carello taillight
     bezels, conforming pantograph wiper hardware, Dzus & rear deck latches.
  3. Scheinwerfer (rolle="scheinwerfer")  — 4 stacked round fluted headlamp lenses.
  4. Ruecklichter (rolle="ruecklicht")    — 4 stacked round Carello rear lamps.

Coordinate convention:
  - OmegaSim world: +X = Left, +Y = Up (road = 0), +Z = Front
  - Blender world:  spec.to_bl((x, y, z)) -> (-x, +z, +y), det = +1
"""
import math
import numpy as np

import bmesh
from mathutils import Euler, Vector

from . import spec
from .spec import (
    EXHAUST_R,
    EXHAUST_X,
    EXHAUST_Y_HIGH,
    EXHAUST_Y_LOW,
    FRONT_R,
    REAR_BAY_HALF_W,
    REAR_BAY_Y_BOT,
    REAR_BAY_Y_TOP,
    REAR_R,
    TAILLIGHT_LOWER_R,
    TAILLIGHT_LOWER_X,
    TAILLIGHT_LOWER_Y,
    TAILLIGHT_UPPER_R,
    TAILLIGHT_UPPER_X,
    TAILLIGHT_UPPER_Y,
    Z_REAR_AXLE,
    Z_TAIL,
    add_loft,
    add_tube,
    cabin_half_w,
    clamp,
    eval_body_deck_y,
    finish_obj,
    half_width,
    smoothstep,
    teardrop_headlight_contour,
    tile_uv,
    to_bl,
    y_bot,
    y_center_deck,
)


# ---------------- Surface Evaluation Helpers (BVH + spec.py Analytic Fallback) ----------------

def _eval_fender_y(ax, z, bvh_ref=None):
    """Exact upper body deck height y(abs_x, z) via uncut BVH raycast or spec.eval_body_deck_y."""
    y_an = eval_body_deck_y(abs(ax), z)
    if bvh_ref is not None:
        orig = to_bl((abs(ax), 1.50, z))
        loc, _nrm, _idx, _dist = bvh_ref.ray_cast(orig, Vector((0.0, 0.0, -1.0)), 1.50)
        if loc is not None:
            y_hit = float(loc.z)
            if y_hit > 0.12 and abs(y_hit - y_an) < 0.16:
                return y_hit
    return y_an


def _plexiglas_half_w(z):
    """Graceful tapered teardrop half-width of the V3 clear Plexiglas engine window (bonhams_04.png)."""
    t = clamp((z - (-1.70)) / (-0.46 - (-1.70)), 0.0, 1.0)
    # Narrow rounded teardrop tail (0.265) widening smoothly into B-pillar header (0.375)
    return 0.265 + 0.110 * (t ** 0.78)


def _canopy_belt_y(z):
    """V3 beltline base height where the Pininfarina bubble glasshouse meets lower coachwork."""
    return spec.hermite([
        (-1.760, 0.755),
        (-1.350, 0.765),
        (-0.850, 0.735),
        (-0.460, 0.695),
        (-0.050, 0.662),
        ( 0.380, 0.665),
        ( 0.950, 0.665),
    ], z)


def _canopy_raw_pt(sz, sa):
    """V3 photo-calibrated Pininfarina bubble canopy surface point (OmegaSim coords).

    Aligned to V3 spec.py (CAR_HEIGHT=1.055, windshield header z=0.240, cowl base z=0.950).
    sz in [0.0 (rear B-pillar z=-0.38) .. 1.0 (wrap-around windshield cowl z=+0.95)]
    sa in [-1.0 (right beltline) .. 0.0 (centerline) .. +1.0 (left beltline)]
    """
    zc_curve = [
        (0.00, -0.380),
        (0.16, -0.180),
        (0.32,  0.030),
        (0.46,  0.240),  # V3 extended windshield top header
        (0.66,  0.520),
        (0.84,  0.750),
        (1.00,  0.950),  # V3 far-forward wrap-around cowl base
    ]
    zc = spec.hermite(zc_curve, sz)
    yc = y_center_deck(zc)

    ang = abs(sa)
    sx = 1.0 if sa >= 0.0 else -1.0

    wrap_front = smoothstep(0.42, 1.00, sz) * (0.465 * (ang ** 1.75))
    wrap_hdr = smoothstep(0.28, 0.54, sz) * (1.0 - smoothstep(0.54, 0.90, sz)) * (0.042 * (ang ** 1.5))
    rear_rake = (1.0 - smoothstep(0.0, 0.35, sz)) * (0.018 * (ang ** 1.4))
    z = zc - wrap_front - wrap_hdr - rear_rake

    cw = cabin_half_w(clamp(z, -0.48, 0.95))
    if sz > 0.46:
        cw = max(cw, 0.605 - 0.035 * smoothstep(0.48, 1.00, sz))

    yb = _canopy_belt_y(clamp(z, -0.48, 0.95))
    x_abs = cw * (math.sin(ang * math.pi * 0.5) ** 0.86)
    u = clamp(x_abs / max(0.12, cw), 0.0, 1.0)
    dome = max(0.0, 1.0 - (u ** 2.18)) ** 0.56
    y = yb + max(0.0, yc - yb) * dome
    return (sx * x_abs, y, z)


def _ws_canopy_pt_and_normal(sz, sa, offset=0.0, bvh_ref=None, snap_bvh=False):
    """Evaluate V3 wrap-around windshield surface point + outward normal.

    When snap_bvh=True and bvh_ref is available, snaps softly onto the actual windshield
    mesh within tight 18 mm bounds so the pantograph wiper always hugs V3 Verglasung.
    """
    p = Vector(_canopy_raw_pt(sz, sa))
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

    if snap_bvh and bvh_ref is not None:
        orig_os = p + n * 0.055
        dir_os = -n
        orig_bl = to_bl((orig_os.x, orig_os.y, orig_os.z))
        dir_bl = Vector((-dir_os.x, dir_os.z, dir_os.y)).normalized()
        loc, nrm_bl, _idx, _dist = bvh_ref.ray_cast(orig_bl, dir_bl, 0.110)
        if loc is not None:
            p_hit = Vector((-float(loc.x), float(loc.z), float(loc.y)))
            if (p_hit - p).length < 0.018:
                p = p_hit
                nh = Vector((-float(nrm_bl.x), float(nrm_bl.z), float(nrm_bl.y)))
                if nh.length > 1e-6:
                    nh.normalize()
                    if nh.dot(n) < 0.0:
                        nh = -nh
                    n = nh

    po = p + n * offset
    return (po.x, po.y, po.z), (n.x, n.y, n.z)


def _canopy_dome_y(ax, z):
    """Analytic fastback canopy dome height matching spec.Y_ROOF_SPINE_PTS & CABIN_HALF_W_PTS."""
    chw = max(0.08, cabin_half_w(z))
    y_spine = y_center_deck(z)
    y_belt = _canopy_belt_y(z)
    if y_spine <= y_belt + 0.002:
        return y_belt
    s = clamp(abs(ax) / chw, 0.0, 1.0)
    dome = (max(0.0, 1.0 - (s ** 2.18))) ** 0.56
    return y_belt + (y_spine - y_belt) * dome


def _eval_canopy_y(ax, z, bvh_ref=None):
    """Rear engine-canopy surface height via BVH or analytic dome."""
    y_an = _canopy_dome_y(abs(ax), z)
    if bvh_ref is not None:
        orig = to_bl((abs(ax), 1.45, z))
        loc, _nrm, _idx, _dist = bvh_ref.ray_cast(orig, Vector((0.0, 0.0, -1.0)), 1.40)
        if loc is not None:
            y_hit = float(loc.z)
            if y_hit >= eval_body_deck_y(abs(ax), z) - 0.015 and abs(y_hit - y_an) < 0.16:
                return y_hit
    return y_an


def _eval_tail_z(x, y, bvh_ref=None, default_z=-2.070):
    """Exact Kamm-tail rear vertical fascia z coordinate at (x, y) via BVH or fallback."""
    if bvh_ref is not None:
        orig = to_bl((x, y, -2.35))
        # +Z in OmegaSim is +Y in Blender
        loc, _nrm, _idx, _dist = bvh_ref.ray_cast(orig, Vector((0.0, 1.0, 0.0)), 0.45)
        if loc is not None:
            z_hit = float(loc.y)
            if -2.095 <= z_hit <= -2.045:
                return z_hit
    return default_z


# ---------------- Clean BMesh Mechanical Primitives ----------------

def _add_uv_bevel_box(
    bm, uv_layer, center, size, rot_euler=(0.0, 0.0, 0.0),
    uv_tile=(0, 0), bevel_w=0.003, segs=2, uv_repeat=(1.0, 1.0),
):
    """Chamfered box in OmegaSim coords with clean directional tri-planar tile UVs."""
    cx, cy, cz = center
    sx, sy, sz = size
    tb = bmesh.new()
    bmesh.ops.create_cube(tb, size=1.0)
    for v in tb.verts:
        v.co.x *= sx
        v.co.y *= sy
        v.co.z *= sz
    if bevel_w > 0.0:
        bmesh.ops.bevel(
            tb, geom=list(tb.edges), offset=bevel_w, segments=segs,
            profile=0.5, affect="EDGES", clamp_overlap=True,
        )
    R = Euler(rot_euler, "XYZ").to_matrix()
    c_v = Vector((cx, cy, cz))
    # Store local unrotated coords for clean box-projected UVs
    local_co = {v: v.co.copy() for v in tb.verts}
    vmap = {}
    for v in tb.verts:
        po = R @ v.co + c_v
        vmap[v] = bm.verts.new(to_bl(po))
    col, row = uv_tile
    hsx = max(1e-5, sx * 0.5)
    hsy = max(1e-5, sy * 0.5)
    hsz = max(1e-5, sz * 0.5)
    faces = []
    tb.faces.ensure_lookup_table()
    for f in tb.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        try:
            nf = bm.faces.new([vmap[v] for v in f.verts])
        except ValueError:
            continue
        nf.smooth = True
        if uv_layer is not None:
            for v, lp in zip(f.verts, nf.loops):
                lc = local_co[v]
                if az >= ax and az >= ay:
                    u = 0.5 + 0.5 * (lc.x / hsx)
                    vv = 0.5 - 0.5 * (lc.y / hsy)
                elif ay >= ax and ay >= az:
                    u = 0.5 + 0.5 * (lc.x / hsx)
                    vv = 0.5 + 0.5 * (lc.z / hsz)
                else:
                    u = 0.5 + 0.5 * (lc.z / hsz)
                    vv = 0.5 - 0.5 * (lc.y / hsy)
                lp[uv_layer].uv = tile_uv(col, row, clamp(u, 0.0, 1.0), clamp(vv, 0.0, 1.0))
        faces.append(nf)
    tb.free()
    return faces


def _add_lathe(
    bm, uv_layer, origin, axis_dir, profile, n_seg=28,
    cap_start=False, cap_end=False, smooth=True,
    tile_fn=None, radial_uv=False,
):
    """Build a revolved solid in OmegaSim coords around arbitrary axis_dir.

    profile: list of (dist_along_axis, radius) or (dist_along_axis, radius, tile_tuple).
    Maintains right-handed (u, v, axis_dir) frame so faces point outward.
    Assigns one consistent atlas tile per face so adjacent zone transitions
    (e.g. brass bell-mouth -> dark charcoal throat, ceramic exhaust -> dark bore)
    NEVER bleed across unrelated tiles in the 4x4 atlas.
    """
    t = Vector(axis_dir)
    if t.length < 1e-7:
        t = Vector((0.0, 1.0, 0.0))
    else:
        t.normalize()
    ref = Vector((1.0, 0.0, 0.0)) if abs(t.x) < 0.85 else Vector((0.0, 0.0, 1.0))
    u_ax = (ref - t * ref.dot(t)).normalized()
    v_ax = t.cross(u_ax).normalized()
    org = Vector(origin)

    v_rings = []
    tiles = []
    nr = len(profile)
    max_r = max(1e-5, max(p[1] for p in profile))
    for ir, item in enumerate(profile):
        d = item[0]
        r = item[1]
        tl = item[2] if len(item) >= 3 else (tile_fn(ir, nr) if tile_fn is not None else (0, 0))
        tiles.append(tl)
        ring = []
        for k in range(n_seg):
            ang = 2.0 * math.pi * k / n_seg
            p = org + t * d + (u_ax * math.cos(ang) + v_ax * math.sin(ang)) * r
            ring.append(bm.verts.new(to_bl((p.x, p.y, p.z))))
        v_rings.append(ring)

    def _loop_uv(tl, ir_val, j_val):
        col, row = tl
        if radial_uv:
            rn = clamp(profile[min(ir_val, nr - 1)][1] / max_r, 0.0, 1.0)
            ang = 2.0 * math.pi * j_val / n_seg
            return tile_uv(col, row, 0.5 + 0.44 * rn * math.cos(ang), 0.5 + 0.44 * rn * math.sin(ang))
        return tile_uv(col, row, clamp(j_val / max(1, n_seg), 0.0, 1.0), clamp(ir_val / max(1, nr - 1), 0.0, 1.0))

    faces = []
    for ir in range(nr - 1):
        r0, r1 = v_rings[ir], v_rings[ir + 1]
        # Face inherits tiles[ir + 1] when entering a new material zone cleanly!
        face_tl = tiles[ir + 1] if tiles[ir] != tiles[ir + 1] else tiles[ir]
        for j in range(n_seg):
            jn = (j + 1) % n_seg
            try:
                f = bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
            except ValueError:
                continue
            f.smooth = smooth
            if uv_layer is not None:
                uvs = [
                    _loop_uv(face_tl, ir, j),
                    _loop_uv(face_tl, ir, j + 1),
                    _loop_uv(face_tl, ir + 1, j + 1),
                    _loop_uv(face_tl, ir + 1, j),
                ]
                for lp, uvc in zip(f.loops, uvs):
                    lp[uv_layer].uv = uvc
            faces.append(f)

    if cap_start and n_seg >= 3:
        try:
            f = bm.faces.new(list(reversed(v_rings[0])))
            f.smooth = smooth
            if uv_layer is not None:
                tl0 = tiles[0]
                for k, lp in enumerate(f.loops):
                    ang = 2.0 * math.pi * k / n_seg
                    lp[uv_layer].uv = tile_uv(tl0[0], tl0[1], 0.5 + 0.35 * math.cos(ang), 0.5 + 0.35 * math.sin(ang))
            faces.append(f)
        except ValueError:
            pass
    if cap_end and n_seg >= 3:
        try:
            f = bm.faces.new(v_rings[-1])
            f.smooth = smooth
            if uv_layer is not None:
                tl1 = tiles[-1]
                for k, lp in enumerate(f.loops):
                    ang = 2.0 * math.pi * k / n_seg
                    lp[uv_layer].uv = tile_uv(tl1[0], tl1[1], 0.5 + 0.35 * math.cos(ang), 0.5 + 0.35 * math.sin(ang))
            faces.append(f)
        except ValueError:
            pass
    return faces


def _add_helix_spring(
    bm, uv_layer, p0, p1, coil_r, wire_r, turns=6.5,
    steps_per_turn=12, n_seg=24, uv_tile=(1, 1),
):
    """Build a true 3D helical coilover spring swept along p0 -> p1 with >=24-seg wire."""
    v0 = Vector(p0)
    v1 = Vector(p1)
    d = v1 - v0
    length = d.length
    if length < 1e-5:
        return []
    t = d / length
    ref = Vector((0.0, 0.0, 1.0)) if abs(t.z) < 0.85 else Vector((1.0, 0.0, 0.0))
    u = (ref - t * ref.dot(t)).normalized()
    v = t.cross(u).normalized()

    n_pts = max(24, int(turns * steps_per_turn))
    pts = []
    for i in range(n_pts + 1):
        frac = i / n_pts
        ang = 2.0 * math.pi * turns * frac
        # Slight flat seat wind at very top & bottom of coil spring
        z_local = length * (0.04 + 0.92 * frac)
        p = v0 + t * z_local + (u * math.cos(ang) + v * math.sin(ang)) * coil_r
        pts.append((p.x, p.y, p.z))

    col, row = uv_tile
    return add_tube(
        bm, uv_layer, pts, wire_r, n_seg=n_seg, cap_start=True, cap_end=True,
        uv_fn=lambda ir, j, nr, ns: tile_uv(col, row, j / max(1, ns), ir / max(1, nr - 1)),
    )


def _add_rivet(bm, uv_layer, pos, normal_dir, radius=0.0036, height=0.0022, n_seg=24, uv_tile=(0, 0)):
    """Add a crisp turned machined aluminum dome rivet at pos pointing along normal_dir."""
    prof = [
        (-0.0015, radius, uv_tile),
        (0.0004, radius, uv_tile),
        (height * 0.70, radius * 0.78, uv_tile),
        (height, radius * 0.30, uv_tile),
    ]
    return _add_lathe(
        bm, uv_layer, pos, normal_dir, prof, n_seg=n_seg,
        cap_start=True, cap_end=True, smooth=True,
    )


def _add_extruded_poly_panel(
    bm, uv_layer, pts_2d_xy, z_front, z_back, uv_tile=(3, 1),
    uv_scale=(2.0, 2.0), smooth=False,
):
    """Create a closed watertight 3D panel extruded between z_front and z_back with crisp planar UVs.

    pts_2d_xy: ordered CCW polygon vertices [(x, y), ...] when viewed from rear (-Z) or front (+Z).
    """
    n = len(pts_2d_xy)
    if n < 3:
        return []
    xs = [p[0] for p in pts_2d_xy]
    ys = [p[1] for p in pts_2d_xy]
    x_min, x_max = min(xs), max(xs)
    y_min, y_max = min(ys), max(ys)
    dx = max(1e-5, x_max - x_min)
    dy = max(1e-5, y_max - y_min)
    col, row = uv_tile
    su, sv = uv_scale

    # Create front & back rings plus center fan or clean quad grid if convex/star-shaped
    cx = sum(xs) / n
    cy = sum(ys) / n
    vf_ring = [bm.verts.new(to_bl((x, y, z_front))) for (x, y) in pts_2d_xy]
    vb_ring = [bm.verts.new(to_bl((x, y, z_back))) for (x, y) in pts_2d_xy]
    vf_c = bm.verts.new(to_bl((cx, cy, z_front)))
    vb_c = bm.verts.new(to_bl((cx, cy, z_back)))

    def _puv(x, y):
        u = clamp((x - x_min) / dx, 0.0, 1.0)
        v = clamp(1.0 - (y - y_min) / dy, 0.0, 1.0)
        return tile_uv(col, row, u, v)

    faces = []
    for k in range(n):
        kn = (k + 1) % n
        x0, y0 = pts_2d_xy[k]
        x1, y1 = pts_2d_xy[kn]
        # Front face triangle
        try:
            ff = bm.faces.new((vf_c, vf_ring[k], vf_ring[kn]))
            ff.smooth = smooth
            if uv_layer is not None:
                for pt_xy, lp in zip(((cx, cy), (x0, y0), (x1, y1)), ff.loops):
                    lp[uv_layer].uv = _puv(pt_xy[0], pt_xy[1])
            faces.append(ff)
        except ValueError:
            pass
        # Back face triangle
        try:
            fb = bm.faces.new((vb_c, vb_ring[kn], vb_ring[k]))
            fb.smooth = smooth
            if uv_layer is not None:
                for pt_xy, lp in zip(((cx, cy), (x1, y1), (x0, y0)), fb.loops):
                    lp[uv_layer].uv = _puv(pt_xy[0], pt_xy[1])
            faces.append(fb)
        except ValueError:
            pass
        # Rim quad
        try:
            fr = bm.faces.new((vf_ring[k], vb_ring[k], vb_ring[kn], vf_ring[kn]))
            fr.smooth = smooth
            if uv_layer is not None:
                for lp in fr.loops:
                    lp[uv_layer].uv = tile_uv(col, row, 0.5, 0.5)
            faces.append(fr)
        except ValueError:
            pass
    return faces


def _add_contour_bevel_frame(
    bm, uv_layer, outer_pts_xy, width_in, z_front, z_back,
    uv_tile=(0, 0), smooth=True,
):
    """Build a closed chamfered metallic perimeter frame along a 2D closed polygon contour (x, y)."""
    n = len(outer_pts_xy)
    if n < 3:
        return []
    cx = sum(p[0] for p in outer_pts_xy) / n
    cy = sum(p[1] for p in outer_pts_xy) / n

    # Compute clean inset contour along averaged inward edge normals
    inner_pts_xy = []
    for k in range(n):
        p_prev = outer_pts_xy[(k - 1) % n]
        p_cur = outer_pts_xy[k]
        p_next = outer_pts_xy[(k + 1) % n]
        e0 = Vector((p_cur[0] - p_prev[0], p_cur[1] - p_prev[1]))
        e1 = Vector((p_next[0] - p_cur[0], p_next[1] - p_cur[1]))
        if e0.length > 1e-6:
            e0.normalize()
        if e1.length > 1e-6:
            e1.normalize()
        n0 = Vector((-e0.y, e0.x))
        n1 = Vector((-e1.y, e1.x))
        to_c = Vector((cx - p_cur[0], cy - p_cur[1]))
        if n0.dot(to_c) < 0.0:
            n0 = -n0
        if n1.dot(to_c) < 0.0:
            n1 = -n1
        n_avg = n0 + n1
        if n_avg.length < 1e-6:
            n_avg = to_c.normalized()
        else:
            n_avg.normalize()
        # Miter clamp
        miter = clamp(1.0 / max(0.45, n_avg.dot(n0)), 1.0, 1.75)
        inset = width_in * miter
        inner_pts_xy.append((p_cur[0] + n_avg.x * inset, p_cur[1] + n_avg.y * inset))

    # Build a 6-point chamfered rectangular cross-section swept around the closed loop!
    cham = min(0.0028, abs(z_front - z_back) * 0.25, width_in * 0.25)
    z_dir = -1.0 if z_front < z_back else 1.0
    sec_rings = []
    for k in range(n):
        ox, oy = outer_pts_xy[k]
        ix, iy = inner_pts_xy[k]
        # Slight chamfer offsets between outer & inner
        dx, dy = ix - ox, iy - oy
        L = max(1e-5, math.hypot(dx, dy))
        ux, uy = dx / L, dy / L
        c_lat = min(cham, L * 0.28)
        sec_rings.append([
            (ox, oy, z_back),
            (ox, oy, z_front - z_dir * cham),
            (ox + ux * c_lat, oy + uy * c_lat, z_front),
            (ix - ux * c_lat, iy - uy * c_lat, z_front),
            (ix, iy, z_front - z_dir * cham),
            (ix, iy, z_back),
        ])
    # Close the loop cleanly by appending ring 0
    sec_rings.append(sec_rings[0])
    col, row = uv_tile
    return add_loft(
        bm, uv_layer, sec_rings,
        uv_fn=lambda ir, j, nr, ns: tile_uv(col, row, ir / max(1, nr - 1), j / max(1, ns)),
        cap_start=False, cap_end=False, smooth=smooth,
    )


def _add_swept_flat_strip(
    bm, uv_layer, center_pts, half_w, half_t, normal_hints,
    uv_tile=(0, 0), closed_loop=False, smooth=True,
):
    """Sweep a chamfered flat rectangular metallic/rubber strip along 3D OmegaSim points."""
    n = len(center_pts)
    if n < 2:
        return []
    pvecs = [Vector(p) for p in center_pts]
    rings = []
    for i in range(n):
        if closed_loop:
            t = (pvecs[(i + 1) % n] - pvecs[(i - 1) % n]).normalized()
        elif i == 0:
            t = (pvecs[1] - pvecs[0]).normalized()
        elif i == n - 1:
            t = (pvecs[-1] - pvecs[-2]).normalized()
        else:
            t = (pvecs[i + 1] - pvecs[i - 1]).normalized()
        if t.length < 1e-6:
            t = Vector((0.0, 0.0, 1.0))
        n_out = Vector(normal_hints[i])
        n_out = n_out - t * n_out.dot(t)
        if n_out.length < 1e-6:
            n_out = Vector((0.0, 1.0, 0.0))
        else:
            n_out.normalize()
        side = t.cross(n_out).normalized()
        p = pvecs[i]
        cw = half_w * 0.78
        ct = half_t * 0.70
        # 6-point beveled bar profile
        ring_v = [
            p - side * half_w - n_out * half_t,
            p - side * half_w + n_out * ct,
            p - side * cw + n_out * half_t,
            p + side * cw + n_out * half_t,
            p + side * half_w + n_out * ct,
            p + side * half_w - n_out * half_t,
        ]
        rings.append([(v.x, v.y, v.z) for v in ring_v])
    if closed_loop:
        rings.append(rings[0])
    col, row = uv_tile
    return add_loft(
        bm, uv_layer, rings,
        uv_fn=lambda ir, j, nr, ns: tile_uv(col, row, ir / max(1, nr - 1), j / max(1, ns)),
        cap_start=not closed_loop, cap_end=not closed_loop, smooth=smooth,
    )


# =============================================================================
# 1. COLOMBO 4.0L V12 ENGINE BAY, WEBER 40 DCN/2, 12 BRASS VELOCITY STACKS,
#    TUBULAR STEEL SPACEFRAME & REAR COILOVER SUSPENSION
# =============================================================================

def _build_v12_engine_bay(bm_det, uv_det, bm_chr, uv_chr):
    """Build museum-grade V3 60-deg Colombo 4.0L V12 visible through curved teardrop Plexiglas.

    Raised +0.058 m to match V3 CAR_HEIGHT=1.055 / y_deck=0.765..0.975 m.
    Uses true metallic sand-cast aluminum (CHROME_Teile + tile (3,0)) for Weber 40 DCN/2
    carburetors, curved intake runners, float chambers, hex bolts, throttle springs,
    braided fuel rails, and machined cam-cover cooling fins against a deep dark satin-charcoal
    engine bay & dark gunmetal manifold valley — ZERO flat pale-white Lego blocks!
    """
    v3_dy = 0.058  # V3 canopy lift matching y_deck = 0.765..0.975 m

    # --- 1a. Dark Satin-Charcoal Engine Bay Tub, Floor Pan, Side Walls & Ribbed Firewall ---
    _add_uv_bevel_box(bm_det, uv_det, (0.0, 0.340 + v3_dy, -1.04), (0.82, 0.022, 1.14), uv_tile=(0, 3), bevel_w=0.003)
    # Dark cockpit-to-engine firewall bulkhead (z = -0.505) with dark gunmetal vertical ribs
    _add_uv_bevel_box(bm_det, uv_det, (0.0, 0.545 + v3_dy, -0.505), (0.82, 0.42, 0.024), uv_tile=(0, 3), bevel_w=0.004)
    _add_uv_bevel_box(bm_det, uv_det, (0.0, 0.560 + v3_dy, -0.520), (0.64, 0.31, 0.008), uv_tile=(0, 1), bevel_w=0.002)
    for rx in (-0.26, -0.13, 0.0, 0.13, 0.26):
        _add_uv_bevel_box(bm_det, uv_det, (rx, 0.560 + v3_dy, -0.526), (0.013, 0.29, 0.012), uv_tile=(0, 1), bevel_w=0.002)
    # Dark inner splash walls tucked cleanly below the V3 fastback haunch deck
    for sx in (1.0, -1.0):
        _add_uv_bevel_box(bm_det, uv_det, (sx * 0.415, 0.470 + v3_dy, -1.04), (0.018, 0.28, 1.10), uv_tile=(0, 3), bevel_w=0.003)

    # --- 1b. 60-Degree V12 Cast Block, Finned Sump & 5-Speed Ribbed Transaxle ---
    eng_rake_rad = math.radians(-2.2)  # authentic nose-up Colombo V12 rake following canopy slope
    z_eng_mid = -0.990

    def _eng_y_drop(z):
        return (z - (-0.640)) * math.tan(math.radians(2.2))

    # Oil-weathered dark gunmetal crankcase + metallic sand-cast lower sump cooling fins
    _add_uv_bevel_box(
        bm_det, uv_det, (0.0, 0.440 + v3_dy, z_eng_mid), (0.28, 0.16, 0.88),
        rot_euler=(eng_rake_rad, 0.0, 0.0), uv_tile=(0, 1), bevel_w=0.010,
    )
    for xf in np.linspace(-0.105, 0.105, 5):
        _add_uv_bevel_box(
            bm_chr, uv_chr, (xf, 0.352 + v3_dy, z_eng_mid), (0.009, 0.018, 0.80),
            rot_euler=(eng_rake_rad, 0.0, 0.0), uv_tile=(3, 0), bevel_w=0.002,
        )
    # Metallic sand-cast front timing-chain housing casting
    _add_uv_bevel_box(
        bm_chr, uv_chr, (0.0, 0.515 + v3_dy, -0.555), (0.33, 0.19, 0.048),
        uv_tile=(3, 0), bevel_w=0.008,
    )

    # Rear bellhousing & 5-speed Ferrari ribbed sand-cast aluminum transaxle gearbox
    # Tucked cleanly below V3 REAR_BAY_Y_BOT = 0.365 so ZERO clipping with spare wheel bay!
    _add_lathe(
        bm_chr, uv_chr, (0.0, 0.342, -1.41), (0.0, -0.05, -1.0),
        [
            (0.00, 0.132, (3, 0)),
            (0.08, 0.124, (3, 0)),
            (0.16, 0.104, (3, 0)),
            (0.32, 0.094, (3, 0)),
            (0.42, 0.082, (3, 0)),
            (0.44, 0.068, (3, 0)),
        ],
        n_seg=28, cap_start=True, cap_end=True, smooth=True,
    )
    for ry in np.linspace(0.282, 0.346, 4):
        _add_uv_bevel_box(bm_chr, uv_chr, (0.0, ry, -1.852), (0.122, 0.0075, 0.014), uv_tile=(3, 0), bevel_w=0.002)

    # --- 1c. 60-Deg Cylinder Banks & Twin Ribbed Crinkle-Red "Testa Rossa" DOHC Cam Covers ---
    bank_tilt = math.radians(30.0)  # 60 deg included V-angle!
    for sx in (1.0, -1.0):
        roll = -sx * bank_tilt
        # Dark weathered gunmetal cylinder block base + metallic sand-cast head casting & cooling fins
        _add_uv_bevel_box(
            bm_det, uv_det, (sx * 0.168, 0.525 + v3_dy, z_eng_mid), (0.145, 0.125, 0.85),
            rot_euler=(eng_rake_rad, 0.0, roll), uv_tile=(0, 1), bevel_w=0.008,
        )
        # Cast-aluminum head cooling fins along the exposed side of each bank
        for zf in np.linspace(-0.62, -1.36, 8):
            yd_f = _eng_y_drop(zf)
            _add_uv_bevel_box(
                bm_chr, uv_chr, (sx * 0.215, 0.558 + v3_dy + yd_f, zf), (0.095, 0.012, 0.016),
                rot_euler=(eng_rake_rad, 0.0, roll), uv_tile=(3, 0), bevel_w=0.002,
            )
        # Sculpted Crinkle-Red Testa-Rossa DOHC Valve Cover (twin-cam stepped profile!)
        _add_uv_bevel_box(
            bm_det, uv_det, (sx * 0.236, 0.592 + v3_dy, z_eng_mid), (0.148, 0.032, 0.845),
            rot_euler=(eng_rake_rad, 0.0, roll), uv_tile=(1, 1), bevel_w=0.006,
        )
        # Twin parallel DOHC camshaft lobe domes (inner & outer cam lobes per bank!)
        for lobe_off in (-0.036, 0.036):
            lx = sx * 0.252 + lobe_off * math.cos(roll)
            ly = 0.618 + v3_dy + lobe_off * math.sin(roll)
            _add_uv_bevel_box(
                bm_det, uv_det, (lx, ly, z_eng_mid), (0.062, 0.044, 0.835),
                rot_euler=(eng_rake_rad, 0.0, roll), uv_tile=(1, 1), bevel_w=0.012, segs=3,
            )
            # Crisp narrow machined metallic brushed-aluminum cooling ribs on bm_chr (true gleaming metal!)
            for rib_off in (-0.015, 0.0, 0.015):
                rx = lx + rib_off * math.cos(roll) - 0.0235 * math.sin(roll)
                ry = ly + rib_off * math.sin(roll) + 0.0235 * math.cos(roll)
                _add_uv_bevel_box(
                    bm_chr, uv_chr, (rx, ry, z_eng_mid), (0.0044, 0.0052, 0.785),
                    rot_euler=(eng_rake_rad, 0.0, roll), uv_tile=(0, 0), bevel_w=0.0012,
                )
        # Chrome cam-cover perimeter acorn hold-down nuts (6 per bank)
        for zn in np.linspace(-0.62, -1.36, 6):
            yd = _eng_y_drop(zn)
            _add_rivet(
                bm_chr, uv_chr, (sx * 0.305, 0.578 + v3_dy + yd, zn),
                (sx * math.sin(bank_tilt), math.cos(bank_tilt), 0.0),
                radius=0.0052, height=0.0052, n_seg=24, uv_tile=(1, 0),
            )

    # Turned Knurled Aluminum Oil Filler Cap on Left-Front Cam Cover (+X bank)
    _add_lathe(
        bm_chr, uv_chr, (0.258, 0.652 + v3_dy, -0.635),
        (math.sin(bank_tilt), math.cos(bank_tilt), 0.0),
        [
            (-0.010, 0.022, (0, 0)),
            (0.008, 0.022, (0, 0)),
            (0.012, 0.026, (1, 0)),
            (0.024, 0.026, (1, 0)),
            (0.028, 0.022, (1, 0)),
            (0.030, 0.012, (1, 0)),
        ],
        n_seg=28, cap_start=True, cap_end=True, smooth=True,
    )

    # --- 1d. Sculpted Metallic Weber 40 DCN/2 Carburetors, Cast Runners, Float Chambers & Bolts ---
    stack_zs = (-0.64, -0.78, -0.92, -1.06, -1.20, -1.34)
    # Deep shadowed dark satin-black V-valley plenum floor (rich metallic contrast below Webers!)
    _add_uv_bevel_box(
        bm_det, uv_det, (0.0, 0.562 + v3_dy, z_eng_mid), (0.31, 0.042, 0.84),
        rot_euler=(eng_rake_rad, 0.0, 0.0), uv_tile=(0, 3), bevel_w=0.006,
    )
    # Dark gunmetal coolant crossover tube down center of V-valley
    add_tube(
        bm_det, uv_det,
        [(0.0, 0.594 + v3_dy + _eng_y_drop(-0.56), -0.560), (0.0, 0.594 + v3_dy + _eng_y_drop(-1.42), -1.420)],
        0.014, n_seg=24, uv_fn=lambda ir, j, nr, ns: tile_uv(0, 1, j / max(1, ns), ir),
    )

    for z_st in stack_zs:
        yd = _eng_y_drop(z_st)
        y_base = 0.618 + v3_dy + yd

        # Dark phenolic thermal insulator base flange beneath each Weber 40 DCN/2
        _add_uv_bevel_box(
            bm_det, uv_det, (0.0, y_base - 0.014, z_st), (0.242, 0.010, 0.068),
            uv_tile=(0, 1), bevel_w=0.002,
        )
        # Sculpted sand-cast metallic Weber central bridge & stepped float-bowl chamber (bm_chr + tile (3,0)!)
        _add_uv_bevel_box(
            bm_chr, uv_chr, (0.0, y_base - 0.002, z_st), (0.140, 0.022, 0.046),
            uv_tile=(3, 0), bevel_w=0.004,
        )
        _add_uv_bevel_box(
            bm_chr, uv_chr, (0.0, y_base + 0.016, z_st), (0.068, 0.032, 0.064),
            uv_tile=(3, 0), bevel_w=0.004,
        )
        # Machined float-bowl top cover plate with chamfered step + 4 corner hex screws
        _add_uv_bevel_box(
            bm_chr, uv_chr, (0.0, y_base + 0.034, z_st), (0.062, 0.007, 0.058),
            uv_tile=(0, 0), bevel_w=0.0018,
        )
        # Turned brass main-jet hex cap centered on each Weber float bowl!
        _add_lathe(
            bm_chr, uv_chr, (0.0, y_base + 0.037, z_st), (0.0, 1.0, 0.0),
            [(0.0, 0.0095, (2, 0)), (0.0075, 0.0095, (2, 0)), (0.011, 0.006, (2, 0))],
            n_seg=24, cap_start=True, cap_end=True,
        )
        # Individual L & R curved sand-cast intake runners + cylindrical Weber venturi barrels!
        for sx in (1.0, -1.0):
            xc = sx * 0.095
            # Curved cast-aluminum intake runner sweeping from Weber throat down into V12 head port
            add_tube(
                bm_chr, uv_chr,
                [
                    (sx * 0.145, y_base - 0.052, z_st),
                    (sx * 0.115, y_base - 0.030, z_st),
                    (xc, y_base - 0.012, z_st),
                ],
                [0.024, 0.026, 0.028], n_seg=24, cap_start=True, cap_end=True,
                uv_fn=lambda ir, j, nr, ns: tile_uv(3, 0, j / max(1, ns), ir / max(1, nr - 1)),
            )
            # Turned metallic cylindrical Weber choke barrel & stepped flange ring beneath brass stack!
            _add_lathe(
                bm_chr, uv_chr, (xc, y_base - 0.016, z_st), (0.0, 1.0, 0.0),
                [
                    (0.000, 0.031, (3, 0)),
                    (0.010, 0.027, (3, 0)),
                    (0.028, 0.0265, (3, 0)),
                    (0.036, 0.0315, (0, 0)),  # machined aluminum carb top mounting flange
                    (0.042, 0.0315, (0, 0)),
                ],
                n_seg=24, cap_start=True, cap_end=True, smooth=True,
            )
            # Dark anodized insulator gasket seam between carb flange & brass velocity stack!
            _add_lathe(
                bm_det, uv_det, (xc, y_base + 0.023, z_st), (0.0, 1.0, 0.0),
                [(0.0, 0.032, (0, 1)), (0.0045, 0.032, (0, 1))],
                n_seg=24, cap_start=True, cap_end=True,
            )
            # Side brass idle mixture screw boss + hex carb mounting stud
            _add_lathe(
                bm_chr, uv_chr, (sx * 0.125, y_base + 0.004, z_st), (sx, 0.0, 0.0),
                [(0.0, 0.0055, (2, 0)), (0.009, 0.0055, (2, 0)), (0.012, 0.0038, (2, 0))],
                n_seg=24, cap_start=True, cap_end=True,
            )

    # --- 1e. 12 GLEAMING TURNED BRASS FLARED BELL-MOUTH VELOCITY STACKS (2 Banks x 6!) ---
    # Raised cleanly with V3 canopy: front lip at y=0.826 m, rear lip at y=0.799 m (74+ mm under Plexiglas!)
    for sx in (1.0, -1.0):
        xc = sx * 0.095
        for z_st in stack_zs:
            yd = _eng_y_drop(z_st)
            y0 = 0.642 + v3_dy + yd
            stack_prof = [
                (0.000, 0.0295, (2, 0)),  # machined brass base flange
                (0.010, 0.0250, (2, 0)),  # neck collar
                (0.038, 0.0228, (2, 0)),  # tapered venturi stem
                (0.072, 0.0245, (2, 0)),  # upper stem
                (0.098, 0.0295, (2, 0)),  # bell flare start
                (0.116, 0.0370, (2, 0)),  # wide trumpet flare
                (0.124, 0.0398, (2, 0)),  # rolled outer bell lip
                (0.127, 0.0365, (2, 0)),  # lip crown highlight
                (0.122, 0.0312, (2, 0)),  # inner lip roll-in
                (0.104, 0.0242, (0, 3)),  # dark inner throat transition
                (0.048, 0.0195, (0, 3)),  # deep dark charcoal intake bore!
            ]
            _add_lathe(
                bm_chr, uv_chr, (xc, y0, z_st), (0.0, 1.0, 0.0),
                stack_prof, n_seg=28, cap_start=True, cap_end=True, smooth=True,
            )

        # Gleaming Braided-Steel / Billet Chrome Fuel Rails + Brass Banjo Unions along each V12 bank
        p_rail_f = (sx * 0.044, 0.688 + v3_dy + _eng_y_drop(-0.58), -0.580)
        p_rail_r = (sx * 0.044, 0.688 + v3_dy + _eng_y_drop(-1.39), -1.390)
        add_tube(
            bm_chr, uv_chr, [p_rail_f, p_rail_r], 0.0062, n_seg=24,
            cap_start=True, cap_end=True,
            uv_fn=lambda ir, j, nr, ns: tile_uv(0, 0, j / max(1, ns), ir),
        )
        for z_st in stack_zs:
            yd = _eng_y_drop(z_st)
            # Turned brass banjo nut fitting on rail + fuel drop into Weber float bowl
            _add_lathe(
                bm_chr, uv_chr, (sx * 0.044, 0.688 + v3_dy + yd, z_st), (sx, 0.0, 0.0),
                [(-0.008, 0.009, (2, 0)), (0.008, 0.009, (2, 0))],
                n_seg=24, cap_start=True, cap_end=True,
            )
            add_tube(
                bm_chr, uv_chr,
                [(sx * 0.044, 0.688 + v3_dy + yd, z_st), (sx * 0.026, 0.654 + v3_dy + yd, z_st)],
                0.0038, n_seg=24, cap_start=True, cap_end=True,
                uv_fn=lambda ir, j, nr, ns: tile_uv(2, 0, j / max(1, ns), ir),
            )

    # Curved Rear Braided Fuel Crossover Bridge + Central Throttle Balance Shaft & 3D Return Springs!
    y_xr = 0.688 + v3_dy + _eng_y_drop(-1.39)
    add_tube(
        bm_chr, uv_chr,
        [(-0.044, y_xr, -1.390), (-0.022, y_xr + 0.004, -1.412), (0.022, y_xr + 0.004, -1.412), (0.044, y_xr, -1.390)],
        0.0054, n_seg=24, uv_fn=lambda ir, j, nr, ns: tile_uv(0, 0, j / max(1, ns), ir / max(1, nr - 1)),
    )
    add_tube(
        bm_chr, uv_chr,
        [(0.0, 0.672 + v3_dy + _eng_y_drop(-0.59), -0.590), (0.0, 0.672 + v3_dy + _eng_y_drop(-1.38), -1.380)],
        0.0046, n_seg=24,
        uv_fn=lambda ir, j, nr, ns: tile_uv(1, 0, j / max(1, ns), ir),
    )
    for z_st in stack_zs:
        yd = _eng_y_drop(z_st)
        add_tube(
            bm_chr, uv_chr,
            [(-0.068, 0.664 + v3_dy + yd, z_st), (0.068, 0.664 + v3_dy + yd, z_st)],
            0.0034, n_seg=24,
            uv_fn=lambda ir, j, nr, ns: tile_uv(0, 0, j / max(1, ns), ir),
        )
    # Twin 3D helical steel throttle return springs right down the V12 center linkage!
    for z_s0, z_s1 in ((-0.74, -0.82), (-1.16, -1.24)):
        _add_helix_spring(
            bm_chr, uv_chr,
            (0.0, 0.672 + v3_dy + _eng_y_drop(z_s0), z_s0),
            (0.0, 0.672 + v3_dy + _eng_y_drop(z_s1), z_s1),
            coil_r=0.0085, wire_r=0.0016, turns=5.5, steps_per_turn=8, n_seg=24, uv_tile=(0, 0),
        )

    # --- 1f. Twin Rear Marelli V12 Distributors & Twin Curved Red Ignition Wire Looms ---
    for sx in (1.0, -1.0):
        # Turned metallic aluminum distributor base (bm_chr) + dark Bakelite cap (bm_det)!
        _add_lathe(
            bm_chr, uv_chr, (sx * 0.115, 0.555 + v3_dy, -1.435), (0.0, 0.94, -0.34),
            [(0.000, 0.021, (0, 0)), (0.042, 0.023, (0, 0))],
            n_seg=24, cap_start=True, cap_end=True, smooth=True,
        )
        _add_lathe(
            bm_det, uv_det, (sx * 0.115, 0.555 + v3_dy + 0.039, -1.435 - 0.014), (0.0, 0.94, -0.34),
            [(0.000, 0.0285, (0, 1)), (0.040, 0.0275, (0, 1)), (0.048, 0.019, (0, 1))],
            n_seg=24, cap_start=True, cap_end=True, smooth=True,
        )
        # Twin parallel curved red braided ignition wire looms fanning out cleanly along cam covers!
        for dy_l, dx_l in ((0.0, 0.0), (0.010, -0.012)):
            loom_pts = [
                (sx * (0.122 + dx_l * 0.4), 0.618 + v3_dy + dy_l, -1.452),
                (sx * (0.195 + dx_l), 0.620 + v3_dy + dy_l, -1.405),
                (sx * (0.214 + dx_l), 0.630 + v3_dy + dy_l, -1.240),
                (sx * (0.212 + dx_l), 0.646 + v3_dy + dy_l, -0.960),
                (sx * (0.208 + dx_l), 0.662 + v3_dy + dy_l, -0.660),
            ]
            add_tube(
                bm_det, uv_det, loom_pts, 0.0046, n_seg=24, cap_start=True, cap_end=True,
                uv_fn=lambda ir, j, nr, ns: tile_uv(1, 1, j / max(1, ns), ir / max(1, nr - 1)),
            )

    # --- 1g. Tubular Steel Rear Spaceframe Trusses, Wishbones, Halfshafts & Red Helical Coilovers ---
    # Rear shock-tower cross-brace behind V12 (visible right behind velocity stacks under glass!)
    add_tube(
        bm_det, uv_det, [(-0.395, 0.615 + v3_dy, -1.485), (0.395, 0.615 + v3_dy, -1.485)], 0.0145, n_seg=24,
        uv_fn=lambda ir, j, nr, ns: tile_uv(0, 1, j / max(1, ns), ir),
    )
    add_tube(
        bm_det, uv_det, [(-0.405, 0.625 + v3_dy, -0.540), (0.405, 0.625 + v3_dy, -0.540)], 0.0135, n_seg=24,
        uv_fn=lambda ir, j, nr, ns: tile_uv(0, 1, j / max(1, ns), ir),
    )
    for sx in (1.0, -1.0):
        # Upper & lower longitudinal spaceframe chassis rails
        add_tube(
            bm_det, uv_det,
            [(sx * 0.395, 0.625 + v3_dy, -0.530), (sx * 0.390, 0.615 + v3_dy, -1.220), (sx * 0.382, 0.590 + v3_dy, -1.620)],
            0.0145, n_seg=24, uv_fn=lambda ir, j, nr, ns: tile_uv(0, 1, j / max(1, ns), ir),
        )
        add_tube(
            bm_det, uv_det,
            [(sx * 0.380, 0.360, -0.530), (sx * 0.375, 0.355, -1.220), (sx * 0.365, 0.355, -1.620)],
            0.0145, n_seg=24, uv_fn=lambda ir, j, nr, ns: tile_uv(0, 1, j / max(1, ns), ir),
        )
        for (p_a, p_b) in (
            ((sx * 0.395, 0.620 + v3_dy, -0.60), (sx * 0.380, 0.360, -0.92)),
            ((sx * 0.390, 0.615 + v3_dy, -1.22), (sx * 0.380, 0.360, -0.92)),
            ((sx * 0.390, 0.615 + v3_dy, -1.22), (sx * 0.370, 0.355, -1.56)),
            ((sx * 0.390, 0.615 + v3_dy, -1.48), (sx * 0.240, 0.365, -1.56)),
        ):
            add_tube(
                bm_det, uv_det, [p_a, p_b], 0.011, n_seg=24,
                uv_fn=lambda ir, j, nr, ns: tile_uv(0, 1, j / max(1, ns), ir),
            )

        # Twin Angled Rear Coilover Damper Units (synced cleanly to V3 REAR_R=0.320!)
        p_sh_top = (sx * 0.380, 0.605 + v3_dy, Z_REAR_AXLE - 0.025)
        p_sh_bot = (sx * 0.515, REAR_R + 0.015, Z_REAR_AXLE - 0.025)
        add_tube(
            bm_chr, uv_chr, [p_sh_top, p_sh_bot], [0.016, 0.015], n_seg=24,
            uv_fn=lambda ir, j, nr, ns: tile_uv(0, 0, j / max(1, ns), ir),
        )
        sh_dir = (Vector(p_sh_bot) - Vector(p_sh_top)).normalized()
        for frac in (0.14, 0.86):
            pp = Vector(p_sh_top).lerp(Vector(p_sh_bot), frac)
            _add_lathe(
                bm_chr, uv_chr, (pp.x, pp.y, pp.z), (sh_dir.x, sh_dir.y, sh_dir.z),
                [(-0.008, 0.032, (0, 0)), (0.008, 0.032, (0, 0))],
                n_seg=24, cap_start=True, cap_end=True,
            )
        p_sp0 = tuple(Vector(p_sh_top).lerp(Vector(p_sh_bot), 0.15))
        p_sp1 = tuple(Vector(p_sh_top).lerp(Vector(p_sh_bot), 0.85))
        _add_helix_spring(
            bm_det, uv_det, p_sp0, p_sp1, coil_r=0.0285, wire_r=0.0052,
            turns=6.0, steps_per_turn=10, n_seg=24, uv_tile=(1, 1),
        )

        # Rear Upper & Lower A-Arm Wishbones + Drive Halfshaft connecting to V3 REAR_R=0.320 hub
        add_tube(
            bm_chr, uv_chr, [(sx * 0.135, 0.340, Z_REAR_AXLE), (sx * 0.545, REAR_R, Z_REAR_AXLE)],
            0.017, n_seg=24, uv_fn=lambda ir, j, nr, ns: tile_uv(3, 0, j / max(1, ns), ir),
        )
        for (wa, wb) in (
            ((sx * 0.370, 0.435, Z_REAR_AXLE + 0.14), (sx * 0.535, REAR_R + 0.095, Z_REAR_AXLE)),
            ((sx * 0.370, 0.435, Z_REAR_AXLE - 0.14), (sx * 0.535, REAR_R + 0.095, Z_REAR_AXLE)),
            ((sx * 0.365, 0.245, Z_REAR_AXLE + 0.16), (sx * 0.535, REAR_R - 0.080, Z_REAR_AXLE)),
            ((sx * 0.365, 0.245, Z_REAR_AXLE - 0.16), (sx * 0.535, REAR_R - 0.080, Z_REAR_AXLE)),
        ):
            add_tube(
                bm_det, uv_det, [wa, wb], 0.010, n_seg=24,
                uv_fn=lambda ir, j, nr, ns: tile_uv(0, 1, j / max(1, ns), ir),
            )

        # Swept White-Ceramic V12 Exhaust Headers curving below cylinder banks into V3 collectors
        hdr_pts = [
            (sx * 0.305, 0.435 + v3_dy, -0.78),
            (sx * 0.335, 0.365 + v3_dy * 0.6, -1.06),
            (sx * 0.325, 0.275, -1.42),
            (sx * EXHAUST_X, 0.5 * (EXHAUST_Y_LOW + EXHAUST_Y_HIGH), -1.75),
        ]
        add_tube(
            bm_det, uv_det, hdr_pts, [0.028, 0.032, 0.034, 0.030], n_seg=24,
            cap_start=True, cap_end=True,
            uv_fn=lambda ir, j, nr, ns: tile_uv(2, 1, j / max(1, ns), ir / max(1, nr - 1)),
        )


# =============================================================================
# 2. OPEN KAMM-TAIL REAR END: SPARE WHEEL BAY, TWIN WIRE-MESH GRILLES,
#    TAN LEATHER STRAPS & T-LATCHES, QUAD WHITE EXHAUSTS, CARELLO LAMPS
# =============================================================================

def _rear_grille_polygon(sx):
    """V3 photo-calibrated swept-trapezoid contour for twin rear wire-mesh grilles (photo4_rear_grid!).

    Sits cleanly right beneath the upturned V3 Kamm spoiler lip (0.775..0.802):
    |x| in [0.405 .. 0.812], y in [0.656 .. 0.752] with graceful outer shoulder curve down to ~0.618.
    """
    pts_abs = []
    # Top edge: outer 0.802 -> inner 0.405, hugging right beneath V3 upturned spoiler lip
    top_xs = np.linspace(0.802, 0.405, 10)
    for ax in top_xs:
        t = (ax - 0.405) / (0.802 - 0.405)
        y = 0.752 - 0.008 * (t ** 2.2)
        pts_abs.append((ax, y))
    # Inner straight vertical edge at |x| = 0.405
    for y in np.linspace(0.736, 0.662, 4):
        pts_abs.append((0.405, y))
    # Bottom edge: horizontal inner to 0.63, then sweeping gracefully down over outer fender!
    bot_xs = np.linspace(0.418, 0.798, 10)
    for ax in bot_xs:
        t_drop = smoothstep(0.62, 0.805, ax)
        y = 0.656 - 0.038 * (t_drop ** 1.35)
        pts_abs.append((ax, y))
    # Outer rounded curved end following V3 rear haunch contour
    for k in range(5):
        ang = -0.35 * math.pi + (0.85 * math.pi) * (k / 4.0)
        ax = 0.796 + 0.016 * math.cos(ang)
        y = 0.682 + 0.064 * math.sin(ang)
        pts_abs.append((ax, y))

    pts = [(sx * ax, y) for (ax, y) in pts_abs]
    if sx < 0.0:
        pts.reverse()
    return pts


def _build_kamm_tail_and_spare_bay(bm_det, uv_det, bm_chr, uv_chr, bm_rl, uv_rl, bvh_ref):
    """Build complete V3 GT7-detail Kamm-tail rear assembly calibrated to photo4_rear_grid & bonhams_04."""

    z_tail_ctr = _eval_tail_z(0.0, 0.30, bvh_ref=bvh_ref, default_z=-2.070)

    # --- 2a. Open Central Spare-Wheel Bay Housing & Ultra-Slim Inner Rubber Rim ---
    bw = REAR_BAY_HALF_W       # 0.365
    yb = REAR_BAY_Y_BOT        # 0.365
    yt = REAR_BAY_Y_TOP        # 0.615
    ym = 0.5 * (yb + yt)       # 0.490
    bh = yt - yb               # 0.250
    bay_z_back = -1.390
    bay_z_front = z_tail_ctr + 0.014  # recessed cleanly behind painted opening edge!
    bay_depth = abs(bay_z_front - bay_z_back)
    bay_zc = 0.5 * (bay_z_back + bay_z_front)

    # Dark charcoal recessed bay enclosure (strictly recessed inside opening — never protrudes!)
    _add_uv_bevel_box(bm_det, uv_det, (0.0, yb - 0.008, bay_zc), (bw * 2.02, 0.016, bay_depth), uv_tile=(0, 3), bevel_w=0.002)
    _add_uv_bevel_box(bm_det, uv_det, (0.0, yt + 0.008, bay_zc), (bw * 2.02, 0.016, bay_depth), uv_tile=(0, 3), bevel_w=0.002)
    _add_uv_bevel_box(bm_det, uv_det, (0.0, ym, bay_z_back), (bw * 2.02, bh + 0.020, 0.018), uv_tile=(0, 3), bevel_w=0.002)
    for sx in (1.0, -1.0):
        _add_uv_bevel_box(bm_det, uv_det, (sx * (bw + 0.008), ym, bay_zc), (0.016, bh + 0.020, bay_depth), uv_tile=(0, 3), bevel_w=0.002)

    # Ultra-slim inner edge beading tucked inside cutout (photo4_rear_grid: crisp painted edge, NO thick border!)
    r_crn = 0.036
    bay_rim_pts = []
    corners = [
        (bw - r_crn, yt - r_crn, 0.0, 0.5 * math.pi),
        (-(bw - r_crn), yt - r_crn, 0.5 * math.pi, math.pi),
        (-(bw - r_crn), yb + r_crn, math.pi, 1.5 * math.pi),
        (bw - r_crn, yb + r_crn, 1.5 * math.pi, 2.0 * math.pi),
    ]
    for (cx_c, cy_c, a0, a1) in corners:
        for k in range(7):
            ang = a0 + (a1 - a0) * (k / 6.0)
            bay_rim_pts.append((cx_c + r_crn * math.cos(ang), cy_c + r_crn * math.sin(ang), z_tail_ctr + 0.003))
    bay_rim_pts.append(bay_rim_pts[0])
    add_tube(
        bm_det, uv_det, bay_rim_pts, 0.0022, n_seg=24, cap_start=False, cap_end=False,
        uv_fn=lambda ir, j, nr, ns: tile_uv(0, 1, j / max(1, ns), ir / max(1, nr - 1)),
    )

    # --- 2b. HORIZONTAL MOUNTED RACING SPARE TIRE & WHEEL (V3 center=(0, 0.490, -1.700), R=0.288m!) ---
    sp_ctr = (0.0, 0.490, -1.700)
    sp_r = FRONT_R  # 0.288 m calibrated to V3 spec.py
    sp_hw = 0.106   # 0.212 m wide vintage racing tire cleanly inside [0.365..0.615]!
    sp_rim_r = 0.184
    tire_prof = [
        (-sp_hw * 0.86, sp_rim_r, (1, 3)),         # lower bead
        (-sp_hw * 0.98, sp_r * 0.78, (1, 3)),      # lower sidewall bulge
        (-sp_hw * 1.00, sp_r * 0.93, (1, 3)),      # lower shoulder
        (-sp_hw * 0.86, sp_r * 0.992, (1, 3)),     # outer tread edge
        (-sp_hw * 0.56, sp_r * 1.000, (1, 3)),     # tread rib 1
        (-sp_hw * 0.48, sp_r * 0.988, (1, 3)),     # circumferential rain groove 1
        (-sp_hw * 0.40, sp_r * 1.000, (1, 3)),     # tread rib 2
        (-sp_hw * 0.08, sp_r * 1.000, (1, 3)),     # center rib
        (0.00,          sp_r * 0.988, (1, 3)),     # center circumferential groove
        (sp_hw * 0.08,  sp_r * 1.000, (1, 3)),     # center rib
        (sp_hw * 0.40,  sp_r * 1.000, (1, 3)),     # tread rib 3
        (sp_hw * 0.48,  sp_r * 0.988, (1, 3)),     # circumferential rain groove 2
        (sp_hw * 0.56,  sp_r * 1.000, (1, 3)),     # tread rib 4
        (sp_hw * 0.86,  sp_r * 0.992, (1, 3)),     # upper tread edge
        (sp_hw * 1.00,  sp_r * 0.93, (1, 3)),      # upper shoulder
        (sp_hw * 0.98,  sp_r * 0.78, (1, 3)),      # upper sidewall bulge
        (sp_hw * 0.86,  sp_rim_r, (1, 3)),         # upper bead
    ]
    n_sp = 48
    sp_rings = []
    for (dy_p, rr, _tl) in tire_prof:
        ring = []
        for k in range(n_sp):
            ang = 2.0 * math.pi * k / n_sp
            ring.append((sp_ctr[0] + rr * math.cos(ang), sp_ctr[1] + dy_p, sp_ctr[2] - rr * math.sin(ang)))
        sp_rings.append(ring)
    add_loft(
        bm_det, uv_det, sp_rings,
        uv_fn=lambda ir, j, nr, ns: tile_uv(1, 3, clamp(j / max(1, ns), 0.0, 1.0), ir / max(1, nr - 1)),
        cap_start=False, cap_end=False, smooth=True,
    )
    # Recessed cast-alloy Campagnolo spare wheel barrel + hub center inside the spare tire
    _add_lathe(
        bm_chr, uv_chr, sp_ctr, (0.0, 1.0, 0.0),
        [
            (-sp_hw * 0.86, sp_rim_r, (3, 0)),
            (-sp_hw * 0.70, sp_rim_r * 0.90, (3, 0)),
            (-sp_hw * 0.15, sp_rim_r * 0.84, (3, 0)),
            (0.00,          sp_rim_r * 0.30, (3, 0)),
            (sp_hw * 0.25,  sp_rim_r * 0.84, (3, 0)),
            (sp_hw * 0.72,  sp_rim_r * 0.92, (3, 0)),
            (sp_hw * 0.86,  sp_rim_r, (3, 0)),
        ],
        n_seg=32, cap_start=True, cap_end=True, smooth=True,
    )
    _add_lathe(
        bm_chr, uv_chr, (0.0, sp_ctr[1] + 0.02, sp_ctr[2]), (0.0, 1.0, 0.0),
        [(0.0, 0.036, (0, 0)), (0.045, 0.030, (0, 0)), (0.060, 0.016, (1, 0))],
        n_seg=24, cap_start=True, cap_end=True,
    )

    # --- 2c. TWIN TRAPEZOIDAL STAINLESS WIRE-MESH REAR DECK GRILLES + RIVETED ALUMINUM FRAMES ---
    for sx in (1.0, -1.0):
        z_gr = _eval_tail_z(sx * 0.59, 0.700, bvh_ref=bvh_ref, default_z=-2.070)
        poly = _rear_grille_polygon(sx)

        # Deep recessed charcoal vent cavity box behind the stainless wire mesh
        _add_extruded_poly_panel(
            bm_det, uv_det, poly, z_front=z_gr + 0.028, z_back=z_gr + 0.060,
            uv_tile=(0, 3), uv_scale=(1.0, 1.0), smooth=False,
        )
        # Subtle internal dark horizontal baffle vanes inside the V3 vent cavity for parallax depth
        for yv in (0.680, 0.706, 0.730):
            _add_uv_bevel_box(
                bm_det, uv_det, (sx * 0.605, yv, z_gr + 0.018), (0.360, 0.005, 0.022),
                rot_euler=(math.radians(18.0), 0.0, 0.0), uv_tile=(0, 1), bevel_w=0.001,
            )
        # Fine Stainless Wire-Mesh Grille Screen (tile (3,1) with crisp uniform weave UVs!)
        _add_extruded_poly_panel(
            bm_det, uv_det, poly, z_front=z_gr - 0.003, z_back=z_gr + 0.004,
            uv_tile=(3, 1), uv_scale=(1.0, 1.0), smooth=False,
        )
        # Crisp Brushed-Aluminum Chamfered Perimeter Frame (CHROME_Teile, tile (0,0)!)
        _add_contour_bevel_frame(
            bm_chr, uv_chr, poly, width_in=0.0098,
            z_front=z_gr - 0.0070, z_back=z_gr + 0.014,
            uv_tile=(0, 0), smooth=True,
        )
        # Raised machined aluminum rivets around the grille perimeter frame
        rivet_indices = [0, 3, 6, 9, 12, 15, 18, 21, 24, 26]
        n_poly = len(poly)
        cx_g = sum(p[0] for p in poly) / n_poly
        cy_g = sum(p[1] for p in poly) / n_poly
        for idx in rivet_indices:
            px, py = poly[idx % n_poly]
            vx, vy = cx_g - px, cy_g - py
            L = max(1e-5, math.hypot(vx, vy))
            rx, ry = px + vx / L * 0.0050, py + vy / L * 0.0050
            _add_rivet(
                bm_chr, uv_chr, (rx, ry, z_gr - 0.0070), (0.0, 0.0, -1.0),
                radius=0.0026, height=0.0016, n_seg=24, uv_tile=(1, 0),
            )

    # --- 2d. TWIN TAN STITCHED LEATHER STRAPS + BUCKLES + BLACK RUBBER T-LATCHES + CENTER SLOT ---
    # V3 photo-calibrated heights (photo4_rear_grid: slot at y=0.275, bay bot at 0.365, exhaust top 0.256!)
    y_slot = 0.275
    z_slot = _eval_tail_z(0.0, y_slot, bvh_ref=bvh_ref, default_z=-2.070)
    _add_uv_bevel_box(bm_det, uv_det, (0.0, y_slot, z_slot + 0.004), (0.312, 0.021, 0.028), uv_tile=(0, 3), bevel_w=0.003)
    slot_pts = []
    r_sl = 0.0115
    for k in range(9):
        ang = -0.5 * math.pi + math.pi * (k / 8.0)
        slot_pts.append((0.152 + r_sl * math.cos(ang), y_slot + r_sl * math.sin(ang), z_slot - 0.0025))
    for k in range(9):
        ang = 0.5 * math.pi + math.pi * (k / 8.0)
        slot_pts.append((-0.152 + r_sl * math.cos(ang), y_slot + r_sl * math.sin(ang), z_slot - 0.0025))
    slot_pts.append(slot_pts[0])
    add_tube(
        bm_det, uv_det, slot_pts, 0.0036, n_seg=24, cap_start=False, cap_end=False,
        uv_fn=lambda ir, j, nr, ns: tile_uv(0, 1, j / max(1, ns), ir / max(1, nr - 1)),
    )

    for sx in (1.0, -1.0):
        # 1) TAN STITCHED LEATHER HOLD-DOWN STRAP (inboard at |x| = 0.238, photo4_rear_grid!)
        lx = sx * 0.238
        z_str = _eval_tail_z(lx, 0.310, bvh_ref=bvh_ref, default_z=-2.072)
        strap_ys = np.linspace(0.244, 0.376, 11)
        strap_pts = []
        strap_nrms = []
        for yv in strap_ys:
            t_mid = math.sin(math.pi * clamp((yv - 0.244) / 0.132, 0.0, 1.0))
            zv = z_str - 0.006 - 0.0045 * t_mid
            strap_pts.append((lx, yv, zv))
            strap_nrms.append((0.0, 0.0, -1.0))
        _add_swept_flat_strip(
            bm_det, uv_det, strap_pts, half_w=0.0125, half_t=0.0042,
            normal_hints=strap_nrms, uv_tile=(0, 2), closed_loop=False, smooth=True,
        )
        _add_uv_bevel_box(
            bm_det, uv_det, (lx, 0.258, z_str - 0.011), (0.021, 0.032, 0.0065),
            uv_tile=(0, 2), bevel_w=0.0022,
        )
        # Brushed Steel Roller Buckle Frame + Center Prong Pin (CHROME_Teile!)
        by_b = 0.294
        bz_b = z_str - 0.0125
        _add_uv_bevel_box(bm_chr, uv_chr, (lx, by_b + 0.013, bz_b), (0.032, 0.0055, 0.0065), uv_tile=(0, 0), bevel_w=0.0015)
        _add_uv_bevel_box(bm_chr, uv_chr, (lx, by_b - 0.013, bz_b), (0.032, 0.0055, 0.0065), uv_tile=(0, 0), bevel_w=0.0015)
        for ex_b in (-0.014, 0.014):
            _add_uv_bevel_box(bm_chr, uv_chr, (lx + ex_b, by_b, bz_b), (0.0055, 0.031, 0.0065), uv_tile=(0, 0), bevel_w=0.0015)
        add_tube(
            bm_chr, uv_chr, [(lx, by_b + 0.012, bz_b - 0.001), (lx, by_b - 0.011, bz_b - 0.002)],
            0.0020, n_seg=24, uv_fn=lambda ir, j, nr, ns: tile_uv(1, 0, j / max(1, ns), ir),
        )
        for (ay, az_off) in ((0.368, -0.007), (0.248, -0.007)):
            _add_uv_bevel_box(bm_chr, uv_chr, (lx, ay, z_str + az_off), (0.028, 0.014, 0.006), uv_tile=(0, 0), bevel_w=0.0018)
            _add_rivet(bm_chr, uv_chr, (lx, ay, z_str + az_off - 0.003), (0.0, 0.0, -1.0), radius=0.0030, height=0.0020, n_seg=24, uv_tile=(1, 0))

        # 2) BLACK RUBBER T-HANDLE HOLD-DOWN LATCH (outboard at |x|=0.285, cleanly above V3 upper exhaust!)
        tx = sx * 0.285
        z_tl = _eval_tail_z(tx, 0.325, bvh_ref=bvh_ref, default_z=-2.072)
        _add_uv_bevel_box(bm_det, uv_det, (tx, 0.282, z_tl - 0.007), (0.024, 0.016, 0.014), uv_tile=(0, 1), bevel_w=0.003)
        add_tube(
            bm_det, uv_det,
            [
                (tx, 0.286, z_tl - 0.011),
                (tx, 0.317, z_tl - 0.013),
                (tx, 0.348, z_tl - 0.013),
                (tx, 0.366, z_tl - 0.011),
            ],
            [0.0090, 0.0075, 0.0068, 0.0082], n_seg=24,
            cap_start=True, cap_end=True,
            uv_fn=lambda ir, j, nr, ns: tile_uv(0, 1, j / max(1, ns), ir / max(1, nr - 1)),
        )
        add_tube(
            bm_det, uv_det,
            [(tx - 0.017, 0.368, z_tl - 0.012), (tx + 0.017, 0.368, z_tl - 0.012)],
            0.0058, n_seg=24, cap_start=True, cap_end=True,
            uv_fn=lambda ir, j, nr, ns: tile_uv(0, 1, j / max(1, ns), ir),
        )
        _add_uv_bevel_box(bm_chr, uv_chr, (tx, 0.376, z_tl - 0.006), (0.018, 0.012, 0.010), uv_tile=(0, 0), bevel_w=0.002)

    # --- 2e. QUAD STACKED WHITE-CERAMIC EXHAUST PIPES (V3 EXHAUST_Y = 0.160 / 0.222, R = 0.027!) ---
    y_ex_mid = 0.5 * (EXHAUST_Y_LOW + EXHAUST_Y_HIGH)
    for sx in (1.0, -1.0):
        _add_uv_bevel_box(
            bm_chr, uv_chr, (sx * EXHAUST_X, y_ex_mid, -1.760), (0.072, 0.118, 0.042),
            uv_tile=(0, 0), bevel_w=0.006,
        )
        _add_uv_bevel_box(
            bm_chr, uv_chr, (sx * EXHAUST_X, EXHAUST_Y_HIGH + 0.040, -1.940), (0.016, 0.088, 0.018),
            uv_tile=(0, 0), bevel_w=0.002,
        )
        for (x_off, y_base, z_tip) in (
            (EXHAUST_X - 0.006, EXHAUST_Y_HIGH, -2.112),
            (EXHAUST_X + 0.006, EXHAUST_Y_LOW,  -2.118),
        ):
            ex_x = sx * x_off
            r_out = EXHAUST_R         # 0.027m
            r_in = EXHAUST_R - 0.0032 # crisp 3.2mm thin beveled white-ceramic wall!
            kick = 0.007
            p_org = (ex_x, y_base, -1.750)
            p_end = (ex_x, y_base + kick, z_tip)
            ax_v = Vector(p_end) - Vector(p_org)
            L_pipe = ax_v.length
            ax_dir = ax_v / max(1e-5, L_pipe)
            ex_prof = [
                (0.000,         r_out * 0.96, (2, 1)),  # collector weld joint
                (L_pipe * 0.88, r_out,        (2, 1)),  # white-ceramic pipe barrel
                (L_pipe - 0.004, r_out,       (2, 1)),  # outer tip chamfer start
                (L_pipe,        r_out - 0.0015, (2, 1)),# crisp beveled exit rim
                (L_pipe,        r_in + 0.0010,  (2, 1)),# inner rim crown
                (L_pipe - 0.004, r_in,        (0, 3)),  # soot-black inner throat
                (L_pipe - 0.140, r_in * 0.96, (0, 3)),  # deep dark hollow exhaust bore!
            ]
            _add_lathe(
                bm_det, uv_det, p_org, (ax_dir.x, ax_dir.y, ax_dir.z),
                ex_prof, n_seg=32, cap_start=True, cap_end=True, smooth=True,
            )
            # Gleaming stainless clamp collar ring around each exhaust tube near z = -1.94
            p_cl = Vector(p_org) + ax_dir * (L_pipe * 0.50)
            _add_lathe(
                bm_chr, uv_chr, (p_cl.x, p_cl.y, p_cl.z), (ax_dir.x, ax_dir.y, ax_dir.z),
                [(-0.010, r_out + 0.0032, (0, 0)), (0.010, r_out + 0.0032, (0, 0))],
                n_seg=28, cap_start=True, cap_end=True,
            )

    # --- 2f. TWIN STACKED ROUND CARELLO REAR LAMPS PER SIDE (32-seg Chrome Bezels + Grooved Lenses!) ---
    for sx in (1.0, -1.0):
        # 1) UPPER CARELLO MAIN REAR LAMP (X=+-0.642, Y=0.455, R=0.056m)
        ux = sx * TAILLIGHT_UPPER_X
        uy = TAILLIGHT_UPPER_Y
        ur = TAILLIGHT_UPPER_R
        uz = _eval_tail_z(ux, uy, bvh_ref=bvh_ref, default_z=-2.070)

        # Black rubber mounting plinth seated solidly into Kamm tail
        _add_lathe(
            bm_det, uv_det, (ux, uy, uz + 0.025), (0.0, 0.0, -1.0),
            [
                (0.000, ur * 1.08, (0, 1)),
                (0.026, ur * 1.06, (0, 1)),
                (0.031, ur * 1.00, (0, 1)),
            ],
            n_seg=32, cap_start=True, cap_end=True, smooth=True,
        )
        # 32-seg Turned Mirror-Chrome Carello Bezel Ring (CHROME_Teile!)
        _add_lathe(
            bm_chr, uv_chr, (ux, uy, uz), (0.0, 0.0, -1.0),
            [
                (-0.006, ur * 1.03, (1, 0)),
                (0.008,  ur * 1.04, (1, 0)),
                (0.015,  ur * 1.00, (1, 0)),
                (0.017,  ur * 0.92, (1, 0)),
                (0.011,  ur * 0.87, (1, 0)),
                (0.000,  ur * 0.86, (1, 0)),
            ],
            n_seg=32, cap_start=True, cap_end=True, smooth=True,
        )
        # Authentic two-tone Carello Grooved Domed Lens (Ruecklichter!):
        #   - Outer concentric grooved band -> Carello Amber Lens (3,2)
        #   - Raised inner bullseye ruby dome -> Carello Red Lens (2,2) (matching Photo 4!)
        _add_lathe(
            bm_rl, uv_rl, (ux, uy, uz - 0.006), (0.0, 0.0, -1.0),
            [
                (0.000, ur * 0.89, (3, 2)),
                (0.011, ur * 0.87, (3, 2)),
                (0.017, ur * 0.72, (3, 2)),
                (0.020, ur * 0.52, (3, 2)),
                (0.021, ur * 0.49, (2, 2)),  # crisp Carello inner ruby bullseye step!
                (0.025, ur * 0.34, (2, 2)),
                (0.027, ur * 0.14, (2, 2)),
            ],
            n_seg=32, cap_start=True, cap_end=True, smooth=True, radial_uv=True,
        )

        # 2) LOWER ROUND CARELLO RED LAMP / REFLECTOR (X=+-0.642, Y=0.285, R=0.030m)
        lx_r = sx * TAILLIGHT_LOWER_X
        ly_r = TAILLIGHT_LOWER_Y
        lr = TAILLIGHT_LOWER_R
        lz = _eval_tail_z(lx_r, ly_r, bvh_ref=bvh_ref, default_z=-2.070)

        # Black rubber mounting plinth
        _add_lathe(
            bm_det, uv_det, (lx_r, ly_r, lz + 0.022), (0.0, 0.0, -1.0),
            [
                (0.000, lr * 1.12, (0, 1)),
                (0.023, lr * 1.09, (0, 1)),
                (0.027, lr * 1.02, (0, 1)),
            ],
            n_seg=32, cap_start=True, cap_end=True, smooth=True,
        )
        # 32-seg Turned Mirror-Chrome Bezel Ring
        _add_lathe(
            bm_chr, uv_chr, (lx_r, ly_r, lz), (0.0, 0.0, -1.0),
            [
                (-0.005, lr * 1.06, (1, 0)),
                (0.006,  lr * 1.07, (1, 0)),
                (0.012,  lr * 1.01, (1, 0)),
                (0.013,  lr * 0.90, (1, 0)),
                (0.006,  lr * 0.85, (1, 0)),
                (0.000,  lr * 0.84, (1, 0)),
            ],
            n_seg=32, cap_start=True, cap_end=True, smooth=True,
        )
        # Domed Carello Ruby Red Reflector Lens (tile (2,2))
        _add_lathe(
            bm_rl, uv_rl, (lx_r, ly_r, lz - 0.005), (0.0, 0.0, -1.0),
            [
                (0.000, lr * 0.88, (2, 2)),
                (0.008, lr * 0.84, (2, 2)),
                (0.015, lr * 0.60, (2, 2)),
                (0.018, lr * 0.25, (2, 2)),
            ],
            n_seg=32, cap_start=True, cap_end=True, smooth=True, radial_uv=True,
        )

    # --- 2g. Rear Deck Quick-Release Clam Latches & Aluminum Dzus Fasteners (Photo 4!) ---
    for sx in (1.0, -1.0):
        # Twin upper rear deck clam pin catches right ahead of ducktail lip
        for ax_l, z_l in ((0.315, -1.945), (0.665, -1.955)):
            yl = _eval_fender_y(ax_l, z_l, bvh_ref=bvh_ref)
            # Brushed aluminum mounting escutcheon plate + chrome hood-pin boss
            _add_lathe(
                bm_chr, uv_chr, (sx * ax_l, yl - 0.003, z_l), (0.0, 1.0, 0.0),
                [
                    (0.000, 0.019, (0, 0)),
                    (0.005, 0.018, (0, 0)),
                    (0.006, 0.010, (1, 0)),
                    (0.016, 0.009, (1, 0)),
                    (0.019, 0.005, (1, 0)),
                ],
                n_seg=24, cap_start=True, cap_end=True, smooth=True,
            )
            # Chrome R-clip pin handle
            add_tube(
                bm_chr, uv_chr,
                [(sx * ax_l - 0.014, yl + 0.012, z_l), (sx * ax_l + 0.014, yl + 0.012, z_l)],
                0.0026, n_seg=24, uv_fn=lambda ir, j, nr, ns: tile_uv(1, 0, j / max(1, ns), ir),
            )
        # Flush machined aluminum Dzus fasteners along vertical rear valance seam (V3 heights!)
        for y_dz in (0.240, 0.325, 0.410, 0.495, 0.580):
            z_dz = _eval_tail_z(sx * 0.450, y_dz, bvh_ref=bvh_ref, default_z=-2.070)
            _add_rivet(
                bm_chr, uv_chr, (sx * 0.450, y_dz, z_dz - 0.002), (0.0, 0.0, -1.0),
                radius=0.0046, height=0.0024, n_seg=24, uv_tile=(0, 0),
            )


# =============================================================================
# 3. V3 FRONT RADIATOR CORE, SMILING MOUTH MESH, HOOD EXTRACTOR & LARGE
#    JEWELED DUAL PARABOLIC TEARDROP HEADLAMPS (bonhams_00 & photo14_front_grid!)
# =============================================================================

def _build_front_nose_and_headlamps(bm_det, uv_det, bm_chr, uv_chr, bm_sw, uv_sw, anchors):
    """Build V3 front nose cooling hardware and enlarged jeweled parabolic headlamp bays.

    Returns headlamps_list = [(x_abs_u, y_u, z_u, r_u), (x_abs_l, y_l, z_l, r_l)] in OmegaSim world coords.
    """
    bvh_ref = anchors.get("bvh_ref", None)

    # --- 3a. V3 Smiling Radiator Mouth (y=0.145..0.262, |x|<=0.44), Diamond Mesh & Finned Core ---
    _add_uv_bevel_box(bm_det, uv_det, (0.0, 0.144, 1.885), (0.88, 0.014, 0.28), uv_tile=(0, 3), bevel_w=0.002)
    _add_uv_bevel_box(bm_det, uv_det, (0.0, 0.266, 1.885), (0.88, 0.014, 0.28), uv_tile=(0, 3), bevel_w=0.002)
    for sx in (1.0, -1.0):
        _add_uv_bevel_box(bm_det, uv_det, (sx * 0.446, 0.205, 1.885), (0.018, 0.125, 0.27), uv_tile=(0, 3), bevel_w=0.002)
        # Signature outer horizontal brake-duct mouth dividers (photo14_front_grid & bonhams_00!)
        _add_uv_bevel_box(
            bm_det, uv_det, (sx * 0.375, 0.232, 1.985), (0.142, 0.010, 0.082),
            uv_tile=(0, 1), bevel_w=0.0025,
        )
        _add_uv_bevel_box(
            bm_chr, uv_chr, (sx * 0.375, 0.232, 2.024), (0.138, 0.0075, 0.0075),
            uv_tile=(0, 0), bevel_w=0.0018,
        )
        # Dark recessed brake-duct backing behind outer horizontal nose slots
        _add_uv_bevel_box(
            bm_det, uv_det, (sx * 0.415, 0.235, 1.860), (0.120, 0.042, 0.024),
            uv_tile=(0, 3), bevel_w=0.002,
        )

    # Iconic Center Vertical Nose Mouth Divider Strut (photo14_front_grid!)
    _add_uv_bevel_box(
        bm_det, uv_det, (0.0, 0.208, 2.012), (0.018, 0.118, 0.055),
        uv_tile=(0, 1), bevel_w=0.003,
    )

    # Angled High-Detail Finned Aluminum Radiator Core (tilted 24 deg rearward inside V3 nose!)
    rad_tilt = math.radians(-24.0)
    _add_uv_bevel_box(
        bm_det, uv_det, (0.0, 0.244, 1.775), (0.84, 0.215, 0.048),
        rot_euler=(rad_tilt, 0.0, 0.0), uv_tile=(3, 3), bevel_w=0.004,
    )
    # Cast metallic top & bottom radiator header tanks + side frame channels
    _add_uv_bevel_box(
        bm_chr, uv_chr, (0.0, 0.348, 1.730), (0.86, 0.036, 0.058),
        rot_euler=(rad_tilt, 0.0, 0.0), uv_tile=(3, 0), bevel_w=0.006,
    )
    _add_uv_bevel_box(
        bm_chr, uv_chr, (0.0, 0.145, 1.816), (0.86, 0.032, 0.056),
        rot_euler=(rad_tilt, 0.0, 0.0), uv_tile=(3, 0), bevel_w=0.006,
    )
    for sx in (1.0, -1.0):
        _add_uv_bevel_box(
            bm_chr, uv_chr, (sx * 0.428, 0.244, 1.775), (0.022, 0.228, 0.054),
            rot_euler=(rad_tilt, 0.0, 0.0), uv_tile=(0, 0), bevel_w=0.003,
        )

    # Recessed Dark Diamond Wire-Mesh Stone Guard aligned cleanly to V3 smiling mouth (|x|<=0.44, y=0.148..0.260)
    mouth_poly = [
        (-0.425, 0.150), (0.425, 0.150), (0.438, 0.205),
        (0.422, 0.260), (-0.422, 0.260), (-0.438, 0.205),
    ]
    _add_extruded_poly_panel(
        bm_det, uv_det, mouth_poly, z_front=1.946, z_back=1.940,
        uv_tile=(3, 1), uv_scale=(1.0, 1.0), smooth=False,
    )

    # --- 3b. Front Hood Central Radiator Extractor Duct (V3 z in [1.14 .. 1.46], |x| <= 0.26) ---
    y_hood_ext = eval_body_deck_y(0.0, 1.30)
    _add_uv_bevel_box(
        bm_det, uv_det, (0.0, y_hood_ext - 0.072, 1.30), (0.50, 0.018, 0.36),
        uv_tile=(0, 3), bevel_w=0.003,
    )
    _add_uv_bevel_box(
        bm_det, uv_det, (0.0, y_hood_ext - 0.056, 1.36), (0.46, 0.020, 0.20),
        rot_euler=(math.radians(-16.0), 0.0, 0.0), uv_tile=(3, 3), bevel_w=0.002,
    )
    for zv in np.linspace(1.16, 1.43, 5):
        yv = eval_body_deck_y(0.0, zv) - 0.030
        _add_uv_bevel_box(
            bm_det, uv_det, (0.0, yv, zv), (0.47, 0.008, 0.034),
            rot_euler=(math.radians(-26.0), 0.0, 0.0), uv_tile=(0, 1), bevel_w=0.002,
        )
    _add_uv_bevel_box(
        bm_det, uv_det, (0.0, y_hood_ext - 0.034, 1.30), (0.014, 0.048, 0.34),
        uv_tile=(0, 1), bevel_w=0.002,
    )
    for sx in (1.0, -1.0):
        _add_uv_bevel_box(
            bm_det, uv_det, (sx * 0.252, y_hood_ext - 0.030, 1.30), (0.014, 0.068, 0.36),
            uv_tile=(0, 1), bevel_w=0.002,
        )

    # --- 3c. LARGE JEWELED DUAL PARABOLIC CHROME HEADLAMPS FILLING V3 TEARDROP BAYS ---
    # R_upper = 0.080 m, R_lower = 0.068 m synced cleanly to V3 spec.teardrop_headlight_contour
    # (z in [1.585..2.030], cx_abs = 0.692 - 0.096 * t_fwd**1.32) with 16-point mathematical
    # clearance clamp keeping every rim/lens strictly 2-4 mm behind HEADLIGHT_Glas!
    def _resolve_hl(key, def_x, def_z, target_r, y_drop, tilt_deg, nudge_x=0.0, nudge_y=0.016, nudge_z=0.008):
        rr = target_r
        val = anchors.get(key, None)
        if val is not None and len(val) >= 3:
            ax = abs(float(val[0])) + nudge_x
            yy = float(val[1]) + nudge_y
            zz = float(val[2]) + nudge_z
        else:
            ax = def_x + nudge_x
            zz = def_z + nudge_z
            yy = _eval_fender_y(ax, def_z, bvh_ref=bvh_ref) - y_drop + nudge_y

        tr = math.radians(tilt_deg)
        t_v = Vector((0.0, math.sin(tr), math.cos(tr))).normalized()
        u_v = Vector((1.0, 0.0, 0.0))
        v_v = t_v.cross(u_v).normalized()
        max_excess = 0.0
        for dz_chk, r_chk in ((0.017, rr * 1.05), (0.024, rr * 0.98), (0.031, rr * 0.50), (0.034, 0.005)):
            for k in range(16):
                ang = 2.0 * math.pi * k / 16.0
                px = ax + (u_v.x * math.cos(ang) + v_v.x * math.sin(ang)) * r_chk
                py = yy + t_v.y * dz_chk + (u_v.y * math.cos(ang) + v_v.y * math.sin(ang)) * r_chk
                pz = zz + t_v.z * dz_chk + (u_v.z * math.cos(ang) + v_v.z * math.sin(ang)) * r_chk
                # HEADLIGHT_Glas crown sits ~+4.5 mm above y_surf -> strictly 2-4 mm clearance!
                y_glass_limit = _eval_fender_y(abs(px), pz, bvh_ref=bvh_ref) + 0.0002
                if py > y_glass_limit:
                    max_excess = max(max_excess, py - y_glass_limit)
        if max_excess > 0.0:
            yy -= max_excess
            zz -= max_excess * 0.15
        return (ax, yy, zz, rr)

    # Calibrated to V3 teardrop bay (z in [1.585..2.030]); slight inboard bias clears outer fender curve!
    hl_upper = _resolve_hl("headlamp_upper", 0.674, 1.695, 0.080, 0.095, -6.5, nudge_x=-0.012, nudge_y=0.018, nudge_z=0.008)
    hl_lower = _resolve_hl("headlamp_lower", 0.630, 1.900, 0.068, 0.088, -4.5, nudge_x=-0.016, nudge_y=0.016, nudge_z=0.006)
    headlamps_cfg = [
        (hl_upper[0], hl_upper[1], hl_upper[2], hl_upper[3], -6.5),  # Large 80mm upper parabolic headlamp
        (hl_lower[0], hl_lower[1], hl_lower[2], hl_lower[3], -4.5),  # Large 68mm lower driving lamp
    ]

    for sx in (1.0, -1.0):
        # 1) Satin-metallic contoured inner teardrop reflector pan & dark bucket floor (sparkles, NO black hole!)
        n_td = 36
        c_td = [teardrop_headlight_contour(sx, 2.0 * math.pi * k / n_td) for k in range(n_td)]
        plate_bot, plate_top = [], []
        shroud_bot, shroud_top = [], []
        rim_pts = []
        for (px, pz) in c_td:
            yf = _eval_fender_y(abs(px), pz, bvh_ref=bvh_ref)
            t_fwd = clamp((pz - 1.585) / 0.445, 0.0, 1.0)
            cx_t = sx * (0.692 - 0.096 * (t_fwd ** 1.32))
            cz_t = 1.8075
            px_in = cx_t + (px - cx_t) * 0.86
            pz_in = cz_t + (pz - cz_t) * 0.88
            depth_td = 0.146 - 0.032 * t_fwd
            y_fl = max(y_bot(pz) + 0.055, yf - depth_td)
            plate_bot.append((px_in, y_fl - 0.010, pz_in))
            plate_top.append((px_in, y_fl + 0.003, pz_in))
            # Slightly inset satin-metallic reflector cradle plate catching studio light inside bay!
            px_sh = cx_t + (px - cx_t) * 0.74
            pz_sh = cz_t + (pz - cz_t) * 0.78
            shroud_bot.append((px_sh, y_fl + 0.002, pz_sh))
            shroud_top.append((px_sh, y_fl + 0.008, pz_sh))
            rim_pts.append((px, yf + 0.0014, pz))

        add_loft(
            bm_det, uv_det, [plate_bot, plate_top],
            uv_fn=lambda ir, j, nr, ns: tile_uv(0, 1, j / max(1, ns), ir),
            cap_start=True, cap_end=True, smooth=True,
        )
        # Satin sand-cast aluminum metallic interior shroud pan on bm_chr so bay gleams softly like bonhams_00!
        add_loft(
            bm_chr, uv_chr, [shroud_bot, shroud_top],
            uv_fn=lambda ir, j, nr, ns: tile_uv(3, 0, j / max(1, ns), ir),
            cap_start=True, cap_end=True, smooth=True,
        )

        # 2) Ultra-slim black rubber inner seal tucked neatly beneath body.py's riveted teardrop bezel
        rim_pts.append(rim_pts[0])
        add_tube(
            bm_det, uv_det, rim_pts, 0.0024, n_seg=24, cap_start=False, cap_end=False,
            uv_fn=lambda ir, j, nr, ns: tile_uv(0, 1, j / max(1, ns), ir / max(1, nr - 1)),
        )

        # 3) Large Jeweled Parabolic Lamps: Satin Canister + Deep Chrome Reflector & Bezel + Fluted Lens!
        for (hx, hy, hz, hr, tilt_deg) in headlamps_cfg:
            tr = math.radians(tilt_deg)
            ax_dir = (0.0, math.sin(tr), math.cos(tr))
            ctr = (sx * hx, hy, hz)

            # Satin-black rear lamp housing canister (Details_Technik, 32-seg!)
            _add_lathe(
                bm_det, uv_det, ctr, ax_dir,
                [
                    (-0.074, hr * 0.56, (0, 1)),
                    (-0.060, hr * 0.84, (0, 1)),
                    (-0.020, hr * 1.01, (0, 1)),
                    (0.010,  hr * 1.03, (0, 1)),
                ],
                n_seg=32, cap_start=True, cap_end=True, smooth=True,
            )

            # Deep 32-segment Mirror-Chrome Parabolic Reflector Bowl & Proud Stepped Bezel (CHROME_Teile!)
            _add_lathe(
                bm_chr, uv_chr, ctr, ax_dir,
                [
                    (0.005,  hr * 1.04, (1, 0)),  # rear bezel skirt
                    (0.017,  hr * 1.05, (1, 0)),  # bezel outer rim
                    (0.024,  hr * 0.97, (1, 0)),  # bezel front crown
                    (0.019,  hr * 0.89, (1, 0)),  # inner bezel step
                    (-0.006, hr * 0.81, (1, 0)),  # parabolic reflector upper wall
                    (-0.030, hr * 0.56, (1, 0)),  # parabolic mid curve
                    (-0.048, hr * 0.22, (1, 0)),  # deep parabolic apex!
                ],
                n_seg=32, cap_start=True, cap_end=True, smooth=True,
            )

            # Central Chrome Bulb Filament Shield Cap inside parabolic reflector
            _add_lathe(
                bm_chr, uv_chr, ctr, ax_dir,
                [
                    (-0.040, hr * 0.14, (1, 0)),
                    (-0.012, hr * 0.16, (1, 0)),
                    (0.007,  hr * 0.21, (1, 0)),
                    (0.014,  hr * 0.15, (1, 0)),
                    (0.016,  hr * 0.05, (1, 0)),
                ],
                n_seg=24, cap_start=True, cap_end=True, smooth=True,
            )

            # Curved 32-Segment Fluted Crystal Headlamp Lens (Scheinwerfer, tile (1,2)!)
            t_v = Vector(ax_dir).normalized()
            u_v = Vector((1.0, 0.0, 0.0))
            v_v = t_v.cross(u_v).normalized()
            c_v = Vector(ctr)
            lens_stations = [
                (0.013, hr * 0.90),
                (0.020, hr * 0.86),
                (0.027, hr * 0.64),
                (0.031, hr * 0.34),
                (0.0330, hr * 0.10),
            ]
            lens_rings = []
            for (dz_l, rr_l) in lens_stations:
                ring = []
                for k in range(32):
                    ang = 2.0 * math.pi * k / 32
                    p = c_v + t_v * dz_l + (u_v * math.cos(ang) + v_v * math.sin(ang)) * rr_l
                    ring.append((p.x, p.y, p.z))
                lens_rings.append(ring)

            def _lens_uv(ir, j, nr, ns, _stations=lens_stations, _hr=hr):
                rn = _stations[min(ir, len(_stations) - 1)][1] / max(1e-5, _hr * 0.90)
                ang = 2.0 * math.pi * j / ns
                return tile_uv(1, 2, 0.5 + 0.44 * rn * math.cos(ang), 0.5 - 0.44 * rn * math.sin(ang))

            add_loft(
                bm_sw, uv_sw, lens_rings, uv_fn=_lens_uv,
                cap_start=True, cap_end=True, smooth=True,
            )

    headlamps_list = [
        (float(hl_upper[0]), float(hl_upper[1]), float(hl_upper[2]), float(hl_upper[3])),
        (float(hl_lower[0]), float(hl_lower[1]), float(hl_lower[2]), float(hl_lower[3])),
    ]
    return headlamps_list


# =============================================================================
# 4. V3 GREENHOUSE SEALS, CONFORMING PANTOGRAPH WIPER (z_cowl=0.950),
#    MONZA FUEL CAPS, DOOR LATCH TRIGGERS & SIDE LOUVER BAFFLES
#    (Side-window riveted aluminum perimeter & sliding vent rails are owned
#     exclusively by body.py!)
# =============================================================================

def _build_greenhouse_hardware(bm_det, uv_det, bm_chr, uv_chr, bvh_ref):
    """Build V3 conforming windshield/teardrop-canopy rubber seals, low-profile pantograph
    windshield wiper hugging Verglasung, Monza flip-top fuel caps, door triggers & louver backing."""

    # --- 4a. Wrap-Around Windshield Perimeter Black Rubber Gasket (synced to V3 z_cowl=0.950!) ---
    ws_bot = [_ws_canopy_pt_and_normal(0.992, float(sa), offset=0.0032, bvh_ref=bvh_ref, snap_bvh=False)[0] for sa in np.linspace(-0.98, 0.98, 32)]
    add_tube(
        bm_det, uv_det, ws_bot, 0.0072, n_seg=24, cap_start=True, cap_end=True,
        uv_fn=lambda ir, j, nr, ns: tile_uv(0, 1, j / max(1, ns), ir / max(1, nr - 1)),
    )
    ws_top = [_ws_canopy_pt_and_normal(0.470, float(sa), offset=0.0030, bvh_ref=bvh_ref, snap_bvh=False)[0] for sa in np.linspace(-0.415, 0.415, 20)]
    add_tube(
        bm_det, uv_det, ws_top, 0.0066, n_seg=24, cap_start=True, cap_end=True,
        uv_fn=lambda ir, j, nr, ns: tile_uv(0, 1, j / max(1, ns), ir / max(1, nr - 1)),
    )
    for sx in (1.0, -1.0):
        ap_pts = []
        for sz in np.linspace(0.470, 0.920, 14):
            t_ap = clamp((float(sz) - 0.455) / 0.450, 0.0, 1.0)
            sa_lim = sx * (0.400 + 0.585 * (t_ap ** 0.95))
            ap_pts.append(_ws_canopy_pt_and_normal(float(sz), sa_lim, offset=0.0028, bvh_ref=bvh_ref, snap_bvh=False)[0])
        add_tube(
            bm_det, uv_det, ap_pts, 0.0058, n_seg=24, cap_start=True, cap_end=True,
            uv_fn=lambda ir, j, nr, ns: tile_uv(0, 1, j / max(1, ns), ir / max(1, nr - 1)),
        )

    # --- 4b. Rear Teardrop Plexiglas Seal is owned exclusively by body.py (Body_Liners) to match the oval cutout cleanly. ---

    # --- 4c. Low-Profile Conforming V3 Pantograph Windshield Wiper (snapped to bvh_ref + 6mm!) ---
    p_piv, n_piv = _ws_canopy_pt_and_normal(0.978, -0.055, offset=0.002, bvh_ref=bvh_ref, snap_bvh=True)
    _add_lathe(
        bm_chr, uv_chr,
        (p_piv[0] - n_piv[0] * 0.008, p_piv[1] - n_piv[1] * 0.008, p_piv[2] - n_piv[2] * 0.008),
        n_piv,
        [
            (0.000, 0.011, (0, 1)),
            (0.009, 0.0095, (0, 0)),
            (0.015, 0.0065, (1, 0)),
            (0.018, 0.0040, (1, 0)),
        ],
        n_seg=24, cap_start=True, cap_end=True, smooth=True,
    )
    main_arm_pts = []
    tie_arm_pts = []
    for t in np.linspace(0.0, 1.0, 14):
        sz_m = 0.978 - 0.145 * t
        sa_m = -0.055 + 0.490 * t
        main_arm_pts.append(_ws_canopy_pt_and_normal(sz_m, sa_m, offset=0.0080 - 0.0014 * t, bvh_ref=bvh_ref, snap_bvh=True)[0])
        sz_t = min(0.990, sz_m + 0.015)
        sa_t = sa_m + 0.014 * (1.0 - t)
        tie_arm_pts.append(_ws_canopy_pt_and_normal(sz_t, sa_t, offset=0.0068 - 0.0012 * t, bvh_ref=bvh_ref, snap_bvh=True)[0])
    add_tube(
        bm_det, uv_det, main_arm_pts, 0.0034, n_seg=24, cap_start=True, cap_end=True,
        uv_fn=lambda ir, j, nr, ns: tile_uv(0, 1, j / max(1, ns), ir / max(1, nr - 1)),
    )
    add_tube(
        bm_chr, uv_chr, tie_arm_pts, 0.0022, n_seg=24, cap_start=True, cap_end=True,
        uv_fn=lambda ir, j, nr, ns: tile_uv(0, 0, j / max(1, ns), ir / max(1, nr - 1)),
    )
    bridge_pts, blade_pts = [], []
    for t in np.linspace(0.0, 1.0, 12):
        sz_b = 0.914 - 0.125 * t
        sa_b = 0.160 + 0.415 * t
        bridge_pts.append(_ws_canopy_pt_and_normal(sz_b, sa_b, offset=0.0068, bvh_ref=bvh_ref, snap_bvh=True)[0])
        blade_pts.append(_ws_canopy_pt_and_normal(sz_b, sa_b, offset=0.0030, bvh_ref=bvh_ref, snap_bvh=True)[0])
    add_tube(
        bm_chr, uv_chr, bridge_pts, 0.0026, n_seg=24, cap_start=True, cap_end=True,
        uv_fn=lambda ir, j, nr, ns: tile_uv(0, 0, j / max(1, ns), ir / max(1, nr - 1)),
    )
    add_tube(
        bm_det, uv_det, blade_pts, 0.0038, n_seg=24, cap_start=True, cap_end=True,
        uv_fn=lambda ir, j, nr, ns: tile_uv(0, 1, j / max(1, ns), ir / max(1, nr - 1)),
    )

    for sx in (1.0, -1.0):
        # --- 4d. Twin Monza Flip-Top Aluminum Fuel Filler Caps (V3 Rear Fender Shoulders!) ---
        fx_cap = sx * 0.635
        fz_cap = -0.525
        fy_cap = _eval_fender_y(abs(fx_cap), fz_cap, bvh_ref=bvh_ref)
        _add_lathe(
            bm_chr, uv_chr, (fx_cap, fy_cap - 0.008, fz_cap), (0.0, 1.0, 0.0),
            [
                (0.000, 0.042, (0, 0)),
                (0.009, 0.042, (0, 0)),
                (0.011, 0.036, (0, 0)),
                (0.012, 0.032, (1, 0)),
                (0.022, 0.033, (1, 0)),
                (0.028, 0.029, (1, 0)),
                (0.030, 0.015, (1, 0)),
            ],
            n_seg=32, cap_start=True, cap_end=True, smooth=True,
        )
        _add_uv_bevel_box(
            bm_chr, uv_chr, (fx_cap, fy_cap + 0.016, fz_cap - 0.033), (0.022, 0.014, 0.016),
            uv_tile=(1, 0), bevel_w=0.003,
        )
        _add_uv_bevel_box(
            bm_chr, uv_chr, (fx_cap, fy_cap + 0.022, fz_cap + 0.032), (0.018, 0.010, 0.026),
            rot_euler=(math.radians(-12.0), 0.0, 0.0), uv_tile=(1, 0), bevel_w=0.0025,
        )

        # --- 4e. Flush Chrome Racing Door Trigger Latch (below racing-cat badge — photo7_exact_grid.png!) ---
        z_dl = -0.545
        x_dl = sx * (half_width(z_dl) - 0.006)
        _add_uv_bevel_box(
            bm_chr, uv_chr, (x_dl, 0.455, z_dl), (0.012, 0.016, 0.062),
            uv_tile=(1, 0), bevel_w=0.0035,
        )
        _add_uv_bevel_box(
            bm_det, uv_det, (x_dl - sx * 0.004, 0.455, z_dl), (0.012, 0.022, 0.072),
            uv_tile=(0, 3), bevel_w=0.0025,
        )

        # --- 4f. Side/Rear Louver dark backings are owned exclusively by body.py (Body_Liners, inset -19mm cleanly). ---


# =============================================================================
# PUBLIC API
# =============================================================================

def build_mechanics(mats, tex_files, anchors=None):
    """Build all 1967 Ferrari 412P mechanical, V12 engine, Kamm-tail, headlamp,
    and exterior chrome/trim objects.

    Args:
        mats: dict containing Blender materials for keys:
              "details", "chrome", "lamp_front", "lamp_red".
        tex_files: dict mapping texture keys (uses tex_files["details"]).
        anchors: optional dict from body.py with keys:
                 {"headlamp_upper": (x,y,z), "headlamp_lower": (x,y,z), "bvh_ref": BVHTree}.

    Returns:
        (objs, headlamps_list) where:
          objs = [Details_Technik, CHROME_Teile, Scheinwerfer, Ruecklichter]
          headlamps_list = [(x_abs_u, y_u, z_u, r_u), (x_abs_l, y_l, z_l, r_l)]
    """
    anchors = anchors or {}
    bvh_ref = anchors.get("bvh_ref", None)
    det_tex = tex_files["details"]

    bm_det = bmesh.new()
    uv_det = bm_det.loops.layers.uv.new("UVMap")

    bm_chr = bmesh.new()
    uv_chr = bm_chr.loops.layers.uv.new("UVMap")

    bm_sw = bmesh.new()
    uv_sw = bm_sw.loops.layers.uv.new("UVMap")

    bm_rl = bmesh.new()
    uv_rl = bm_rl.loops.layers.uv.new("UVMap")

    # 1. Colombo 4.0L V12 Engine Bay, 12 Brass Velocity Stacks, Spaceframe & Coilovers
    _build_v12_engine_bay(bm_det, uv_det, bm_chr, uv_chr)

    # 2. Open Kamm-Tail Rear End, Horizontal Spare Tire, Twin Grilles, Straps, Quad Exhausts, Carello Lamps
    _build_kamm_tail_and_spare_bay(bm_det, uv_det, bm_chr, uv_chr, bm_rl, uv_rl, bvh_ref)

    # 3. Front Nose Radiator Core, Split Mouth Grille, Hood Extractor & Twin Stacked Teardrop Headlamps
    headlamps_list = _build_front_nose_and_headlamps(bm_det, uv_det, bm_chr, uv_chr, bm_sw, uv_sw, anchors)

    # 4. Greenhouse Rubber Seals, Pantograph Wiper, Riveted Side-Window Frames & Monza Fuel Caps
    _build_greenhouse_hardware(bm_det, uv_det, bm_chr, uv_chr, bvh_ref)

    objs = [
        finish_obj(bm_det, "Details_Technik", mats["details"], "anbau", tex_fn=det_tex, sharp_deg=44.0),
        finish_obj(bm_chr, "CHROME_Teile", mats["chrome"], "anbau", tex_fn=det_tex, sharp_deg=40.0),
        finish_obj(bm_sw, "Scheinwerfer", mats["lamp_front"], "scheinwerfer", tex_fn=det_tex, sharp_deg=55.0),
        finish_obj(bm_rl, "Ruecklichter", mats["lamp_red"], "ruecklicht", tex_fn=det_tex, sharp_deg=55.0),
    ]
    return objs, headlamps_list
