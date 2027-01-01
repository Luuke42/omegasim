#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Film-reference aerodynamic package, 24h endurance lighting, 5.5L flat-plane V8
engine bay, twin-chevron taillights, 6-strake Venturi diffuser, swan-neck GT3
rear wing, wing mirrors, roof telemetry cluster, and conforming mono windshield
wiper for the 100% original AGPL-3.0 Blender 5.3 Eigenbau of the Vulture V8 GT3.

Builds seven OmegaSim-tagged Blender objects sharing the 4x4 details atlas:
  1. Aero_Carbon     (rolle="anbau")        - Protruding carbon front splitter &
     endplates, dual curved swept front dive-plane canards, central radiator
     mouth surround, deep hood extractor louvers & surround, widebody side skirts
     with front bargeboards & rear-arch fins, boomerang wishbone intake trim,
     lower brake-duct bezels, recessed LED pod & headlamp housings, fastback
     heat-extraction louver slats, 6-strake Venturi diffuser & exhaust shroud,
     tall dual-pylon swan-neck GT3 rear wing & pentagon endplates, aero mirrors.
  2. Details_Technik (rolle="anbau")        - Angled fine hex-mesh radiator &
     boomerang/brake/rear-vent screens with dark shadow backings, crimson front
     fabric tow strap & rear tow ring, hood AeroCatch recessed bases, 5.5L V8
     engine bay floor/firewall, cast-alloy central intake plenum, twin crinkle-red
     DOHC cam covers & coil packs, carbon airbox, smoked headlamp/taillight
     internal reflector buckets, rear camera housing, roof GPS puck & whip antenna.
  3. CHROME_Teile    (rolle="anbau")        - 22 beveled chrome LED projector rims
     & 2x2 quad bezels, upper headlamp projector rings, twin large hollow beveled
     stainless racing exhaust pipes, 8 gleaming curved V8 intake runners & rear
     X-brace struts, recessed brushed-aluminum quick-fill endurance fuel caps,
     billet swan-neck wing upper brackets & hardware, splitter/diffuser tie-rods,
     AeroCatch latches, wing mirror glass insets, roof L-shaped pitot probe.
  4. Scheinwerfer    (rolle="scheinwerfer") - Lower 7-LED honeycomb + 2x2 quad
     glowing white projector lenses & upper swept blade projector lenses + DRLs.
  5. Ruecklichter    (rolle="ruecklicht")   - Quad outward-pointing 3D beveled
     crimson LED twin-chevron blades & central vertical rear rain-light LED array.
  6. WISCHER_Arm     (rolle="anbau")        - Single center-parked GT3 mono wiper arm.
  7. WISCHER_Blatt   (rolle="anbau")        - Conforming aero wiper blade & lip.

Coordinate convention:
  - OmegaSim world: +X = Left, +Y = Up (road = 0), +Z = Front
  - Blender world:  spec.to_bl((x, y, z)) -> (-x, +z, +y), det = +1
"""
import math

import bpy
import bmesh
import numpy as np
from mathutils import Euler, Vector
from mathutils.bvhtree import BVHTree

from . import spec
from .spec import (
    BODEN,
    CAR_HEIGHT_ROOF,
    FRONT_ARCH_R,
    FRONT_X,
    MIRROR_L_POS,
    REAR_ARCH_R,
    REAR_X,
    SPLITTER_HALF_W,
    SPLITTER_Y,
    SPLITTER_Z_LEAD,
    WING_HALF_SPAN,
    WING_Y_BASE,
    WING_Y_TOP,
    WING_Z_LEAD,
    WING_Z_TRAIL,
    Y_FLOOR,
    Z_FRONT_AXLE,
    Z_NOSE_BODY,
    Z_NOSE_EXT,
    Z_REAR_AXLE,
    Z_TAIL_BODY,
    Z_TAIL_EXT,
    add_grid_patch,
    add_loft,
    add_tube,
    cabin_half_w,
    clamp,
    eval_body_deck_y,
    eval_boomerang_recess,
    eval_fender_vent_recess,
    eval_hood_extractor_depth,
    finish_obj,
    half_width,
    hermite,
    roof_half_w,
    smoothstep,
    tile_uv,
    to_bl,
    y_bot,
    y_center_deck,
    y_fender_crest,
)


# =============================================================================
# 0. SURFACE EVALUATION & BVH CONFORMING HELPERS
# =============================================================================

def _make_bvh(bvh_ref_obj, anchors):
    """Convert an optional Blender mesh object or BVHTree into a ready BVHTree."""
    ref = bvh_ref_obj if bvh_ref_obj is not None else (anchors or {}).get("bvh_ref")
    if ref is None:
        return None
    if isinstance(ref, BVHTree):
        return ref
    if hasattr(ref, "type") and ref.type == "MESH":
        try:
            depsgraph = bpy.context.evaluated_depsgraph_get()
            return BVHTree.FromObject(ref, depsgraph)
        except Exception:
            bm_tmp = bmesh.new()
            bm_tmp.from_mesh(ref.data)
            tree = BVHTree.FromBMesh(bm_tmp)
            bm_tmp.free()
            return tree
    return None


def _eval_deck_y(ax, z, bvh=None, include_hood_duct=True):
    """Evaluate upper body deck height y(|x|, z) via BVH raycast or spec.py fallback."""
    ax_abs = abs(float(ax))
    y_an = eval_body_deck_y(ax_abs, z, include_hood_duct=include_hood_duct)
    if bvh is not None:
        orig = to_bl((ax_abs, 1.55, z))
        loc, _nrm, _idx, _dist = bvh.ray_cast(orig, Vector((0.0, 0.0, -1.0)), 1.50)
        if loc is not None:
            y_hit = float(loc.z)
            if y_hit > 0.14 and abs(y_hit - y_an) < 0.16:
                return y_hit
    return y_an


def _eval_roof_y(x, z, bvh=None):
    """Evaluate greenhouse roof crown height y(x, z) cleanly."""
    yc = y_center_deck(z)
    rw = max(0.18, roof_half_w(clamp(z, -0.52, 0.22)))
    u = clamp(abs(x) / rw, 0.0, 1.0)
    y_an = yc - 0.024 * (u * u)
    if bvh is not None:
        orig = to_bl((x, 1.55, z))
        loc, _nrm, _idx, _dist = bvh.ray_cast(orig, Vector((0.0, 0.0, -1.0)), 0.80)
        if loc is not None:
            y_hit = float(loc.z)
            if abs(y_hit - y_an) < 0.10:
                return y_hit
    return y_an


def _eval_side_x(z, y, sx=1.0, bvh=None, include_recess=True):
    """Evaluate outer body half-width |x|(z, y) via lateral BVH raycast or spec.py curve."""
    hw = half_width(z)
    yb = y_bot(z)
    yt = max(yb + 0.15, y_fender_crest(z))
    t = clamp((y - yb) / (yt - yb), 0.0, 1.0)
    # Gentle lower rocker tuck and upper shoulder tumblehome matching GT3 widebody
    tuck_low = 0.018 * ((1.0 - smoothstep(0.0, 0.18, t)) ** 1.6)
    tuck_top = 0.055 * (smoothstep(0.76, 1.0, t) ** 1.8)
    x_an = max(0.12, hw - tuck_low - tuck_top)
    if include_recess:
        x_an -= eval_boomerang_recess(z, y)
        x_an -= eval_fender_vent_recess(z, y)
    if bvh is not None:
        orig = to_bl((sx * 1.35, y, z))
        # Inward direction in OmegaSim is (-sx, 0, 0) -> in Blender (+sx, 0, 0)
        ray_dir = Vector((float(sx), 0.0, 0.0))
        loc, _nrm, _idx, _dist = bvh.ray_cast(orig, ray_dir, 0.70)
        if loc is not None:
            x_hit = abs(float(loc.x))
            if abs(x_hit - x_an) < 0.14:
                return x_hit
    return x_an


# Analytic front nose prow Z(ax) inverted from V2 spec.HALF_W_PTS for z >= 1.530
_NOSE_Z_BY_AX = [
    (0.000, 2.217),
    (0.135, 2.217),
    (0.320, 2.175),
    (0.545, 2.105),
    (0.742, 2.000),
    (0.878, 1.880),
    (0.962, 1.740),
    (0.988, 1.530),
]


def _eval_nose_z(x, y, bvh=None):
    """Evaluate front bumper outer Z surface at (x, y) via BVH or V2 prow curve."""
    ax = abs(float(x))
    z_base = hermite(_NOSE_Z_BY_AX, ax)
    # Match body.py V2 shark-nose undercut below nose crease (y ~ 0.448)
    y_crease = 0.448 - 0.052 * smoothstep(0.28, 1.00, clamp(ax / 0.96, 0.0, 1.0))
    below_f = clamp((y_crease - y) / max(0.12, y_crease - 0.108), 0.0, 1.0)
    z_an = z_base - 0.050 * (below_f ** 1.12)
    if bvh is not None:
        orig = to_bl((x, y, 2.45))
        # OmegaSim -Z -> Blender -Y
        loc, _nrm, _idx, _dist = bvh.ray_cast(orig, Vector((0.0, -1.0, 0.0)), 0.75)
        if loc is not None:
            z_hit = float(loc.y)
            if 1.62 <= z_hit <= 2.26 and abs(z_hit - z_an) < 0.14:
                return z_hit
    return z_an


def _eval_tail_z(x, y, bvh=None):
    """Evaluate rear fascia Z coordinate at (x, y) via BVH or V2 curved Kamm rear fascia fallback."""
    ax = abs(float(x))
    # Match body.py V2 raked Kamm overhang & graceful outer corner wrap (z = -2.215 -> -2.155 at |x|=0.86)
    overhang = 0.062 * (clamp((0.835 - y) / 0.700, 0.0, 1.0) ** 1.18)
    wrap = 0.055 * (smoothstep(0.46, 0.88, ax) ** 1.75)
    z_an = Z_TAIL_BODY + overhang + wrap
    if bvh is not None:
        orig = to_bl((x, y, -2.42))
        # OmegaSim +Z -> Blender +Y
        loc, _nrm, _idx, _dist = bvh.ray_cast(orig, Vector((0.0, 1.0, 0.0)), 0.45)
        if loc is not None:
            z_hit = float(loc.y)
            if -2.26 <= z_hit <= -2.06 and abs(z_hit - z_an) < 0.12:
                return z_hit
    return z_an


def _eval_windshield_y_analytic(x, z):
    """Analytic wraparound jet-fighter windshield height y(x, z) matching spec.py."""
    zc = clamp(float(z), 0.190, 0.935)
    yc = y_center_deck(zc)
    ax = abs(float(x))
    # Wraparound lateral crown drop consistent with A-pillar sweep & cabin width
    cw = max(0.32, cabin_half_w(zc))
    u = clamp(ax / cw, 0.0, 1.15)
    # Slight flatter wrap near cowl, slightly more curved toward upper wrap corners
    t_z = clamp((zc - 0.190) / (0.935 - 0.190), 0.0, 1.0)
    k_drop = 0.042 + 0.018 * (1.0 - t_z)
    return yc - k_drop * (u * u) - 0.012 * (u ** 4)


def _eval_windshield_pt_normal(x, z, offset=0.0, bvh=None):
    """Evaluate windshield surface point & outward normal (+Y/+Z) with optional BVH snap."""
    y_an = _eval_windshield_y_analytic(x, z)
    eps = 0.008
    dydx = (_eval_windshield_y_analytic(x + eps, z) - _eval_windshield_y_analytic(x - eps, z)) / (2.0 * eps)
    dydz = (_eval_windshield_y_analytic(x, z + eps) - _eval_windshield_y_analytic(x, z - eps)) / (2.0 * eps)
    n = Vector((-dydx, 1.0, -dydz)).normalized()
    p = Vector((float(x), y_an, float(z)))

    if bvh is not None:
        orig_os = p + n * 0.065
        dir_os = -n
        orig_bl = to_bl((orig_os.x, orig_os.y, orig_os.z))
        dir_bl = Vector((-dir_os.x, dir_os.z, dir_os.y)).normalized()
        loc, nrm_bl, _idx, _dist = bvh.ray_cast(orig_bl, dir_bl, 0.130)
        if loc is not None:
            p_hit = Vector((-float(loc.x), float(loc.z), float(loc.y)))
            if (p_hit - p).length < 0.032:
                p = p_hit
                nh = Vector((-float(nrm_bl.x), float(nrm_bl.z), float(nrm_bl.y)))
                if nh.length > 1e-6:
                    nh.normalize()
                    if nh.dot(n) < 0.0:
                        nh = -nh
                    n = nh

    po = p + n * offset
    return (po.x, po.y, po.z), (n.x, n.y, n.z)


# =============================================================================
# 1. CLEAN BMESH GEOMETRY PRIMITIVES (WATERTIGHT, BEVELED, ZERO ATLAS BLEED)
# =============================================================================

def _tile_uv_fn(col, row):
    return lambda ir, j, nr, ns: tile_uv(col, row, j / max(1, ns), ir / max(1, nr - 1))


def _add_uv_box(
    bm, uv_layer, center, size, rot_euler=(0.0, 0.0, 0.0), uv_tile=(0, 0), smooth=False,
):
    """Lean 8-vertex oriented box in OmegaSim coords with clean tri-planar tile UVs
    (ideal for hidden shadow backing plates, internal louvers & structural ribs)."""
    cx, cy, cz = center
    sx, sy, sz = size
    hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
    corners_loc = [
        Vector((-hx, -hy, -hz)),
        Vector(( hx, -hy, -hz)),
        Vector(( hx,  hy, -hz)),
        Vector((-hx,  hy, -hz)),
        Vector((-hx, -hy,  hz)),
        Vector(( hx, -hy,  hz)),
        Vector(( hx,  hy,  hz)),
        Vector((-hx,  hy,  hz)),
    ]
    R = Euler(rot_euler, "XYZ").to_matrix()
    c_v = Vector((cx, cy, cz))
    vs = [bm.verts.new(to_bl(R @ p + c_v)) for p in corners_loc]
    col, row = uv_tile
    quad_idx = (
        (0, 3, 2, 1),  # -Z
        (4, 5, 6, 7),  # +Z
        (0, 1, 5, 4),  # -Y
        (2, 3, 7, 6),  # +Y
        (0, 4, 7, 3),  # -X
        (1, 2, 6, 5),  # +X
    )
    uv_q = (
        tile_uv(col, row, 0.1, 0.1),
        tile_uv(col, row, 0.9, 0.1),
        tile_uv(col, row, 0.9, 0.9),
        tile_uv(col, row, 0.1, 0.9),
    )
    faces = []
    for qi in quad_idx:
        try:
            f = bm.faces.new((vs[qi[0]], vs[qi[1]], vs[qi[2]], vs[qi[3]]))
            f.smooth = smooth
            if uv_layer is not None:
                for lp, uvc in zip(f.loops, uv_q):
                    lp[uv_layer].uv = uvc
            faces.append(f)
        except ValueError:
            pass
    return faces


def _add_uv_bevel_box(
    bm, uv_layer, center, size, rot_euler=(0.0, 0.0, 0.0),
    uv_tile=(0, 0), bevel_w=0.003, segs=1,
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
            tb, geom=list(tb.edges), offset=min(bevel_w, min(sx, sy, sz) * 0.42),
            segments=segs, profile=0.5, affect="EDGES", clamp_overlap=True,
        )
    R = Euler(rot_euler, "XYZ").to_matrix()
    c_v = Vector((cx, cy, cz))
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
            for lp, orig_v in zip(nf.loops, f.verts):
                lc = local_co[orig_v]
                if ay >= ax and ay >= az:
                    u = 0.5 + 0.46 * clamp(lc.x / hsx, -1.0, 1.0)
                    v = 0.5 + 0.46 * clamp(lc.z / hsz, -1.0, 1.0)
                elif ax >= az:
                    u = 0.5 + 0.46 * clamp(lc.z / hsz, -1.0, 1.0)
                    v = 0.5 + 0.46 * clamp(lc.y / hsy, -1.0, 1.0)
                else:
                    u = 0.5 + 0.46 * clamp(lc.x / hsx, -1.0, 1.0)
                    v = 0.5 + 0.46 * clamp(lc.y / hsy, -1.0, 1.0)
                lp[uv_layer].uv = tile_uv(col, row, u, v)
        faces.append(nf)
    tb.free()
    return faces


def _add_lathe(
    bm, uv_layer, origin, axis_dir, profile, n_seg=24,
    cap_start=True, cap_end=True, smooth=True,
):
    """Revolve a list of (axial_offset, radius, (tile_col, tile_row)) around axis_dir."""
    if len(profile) < 2:
        return []
    orig = Vector(origin)
    t_v = Vector(axis_dir).normalized()
    ref = Vector((0.0, 1.0, 0.0)) if abs(t_v.y) < 0.9 else Vector((1.0, 0.0, 0.0))
    u_v = (ref - t_v * ref.dot(t_v)).normalized()
    v_v = t_v.cross(u_v).normalized()

    v_rings = []
    for (ax_off, rad, _tile) in profile:
        rr = max(1e-5, float(rad))
        ring = []
        for k in range(n_seg):
            ang = 2.0 * math.pi * k / n_seg
            p = orig + t_v * float(ax_off) + (u_v * math.cos(ang) + v_v * math.sin(ang)) * rr
            ring.append(bm.verts.new(to_bl(p)))
        v_rings.append(ring)

    faces = []
    nr = len(v_rings)
    for ir in range(nr - 1):
        r0, r1 = v_rings[ir], v_rings[ir + 1]
        col, row = profile[ir][2]
        v0 = ir / max(1, nr - 1)
        v1 = (ir + 1) / max(1, nr - 1)
        for j in range(n_seg):
            jn = (j + 1) % n_seg
            try:
                f = bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
            except ValueError:
                continue
            f.smooth = smooth
            if uv_layer is not None:
                u0 = j / n_seg
                u1 = (j + 1) / n_seg
                f.loops[0][uv_layer].uv = tile_uv(col, row, u0, v0)
                f.loops[1][uv_layer].uv = tile_uv(col, row, u1, v0)
                f.loops[2][uv_layer].uv = tile_uv(col, row, u1, v1)
                f.loops[3][uv_layer].uv = tile_uv(col, row, u0, v1)
            faces.append(f)

    if cap_start and n_seg >= 3:
        col, row = profile[0][2]
        try:
            f = bm.faces.new(list(reversed(v_rings[0])))
            f.smooth = smooth
            if uv_layer is not None:
                for k, lp in enumerate(f.loops):
                    ang = 2.0 * math.pi * k / n_seg
                    lp[uv_layer].uv = tile_uv(col, row, 0.5 + 0.42 * math.cos(ang), 0.5 + 0.42 * math.sin(ang))
            faces.append(f)
        except ValueError:
            pass

    if cap_end and n_seg >= 3:
        col, row = profile[-1][2]
        try:
            f = bm.faces.new(v_rings[-1])
            f.smooth = smooth
            if uv_layer is not None:
                for k, lp in enumerate(f.loops):
                    ang = 2.0 * math.pi * k / n_seg
                    lp[uv_layer].uv = tile_uv(col, row, 0.5 + 0.42 * math.cos(ang), 0.5 + 0.42 * math.sin(ang))
            faces.append(f)
        except ValueError:
            pass
    return faces


def _add_led_lens_lathe(bm, uv_layer, origin, axis_dir, profile, n_seg=14, uv_tile=(0, 2)):
    """Revolve a convex LED lens around axis_dir with centered front-projected circular radial UVs
    so multi-faceted crystal prism LED textures (tile (0,2)) render razor-sharp on every lens."""
    if len(profile) < 2:
        return []
    orig = Vector(origin)
    t_v = Vector(axis_dir).normalized()
    ref = Vector((0.0, 1.0, 0.0)) if abs(t_v.y) < 0.9 else Vector((1.0, 0.0, 0.0))
    u_v = (ref - t_v * ref.dot(t_v)).normalized()
    v_v = t_v.cross(u_v).normalized()

    max_r = max(1e-5, max(float(rad) for (_ax, rad) in profile))
    col, row = uv_tile
    v_rings = []
    uv_rings = []
    for (ax_off, rad) in profile:
        rr = max(1e-5, float(rad))
        rn = clamp(rr / max_r, 0.0, 1.0) * 0.44
        ring = []
        uv_r = []
        for k in range(n_seg):
            ang = 2.0 * math.pi * k / n_seg
            p = orig + t_v * float(ax_off) + (u_v * math.cos(ang) + v_v * math.sin(ang)) * rr
            ring.append(bm.verts.new(to_bl(p)))
            uv_r.append(tile_uv(col, row, 0.5 + rn * math.cos(ang), 0.5 + rn * math.sin(ang)))
        v_rings.append(ring)
        uv_rings.append(uv_r)

    faces = []
    nr = len(v_rings)
    for ir in range(nr - 1):
        r0, r1 = v_rings[ir], v_rings[ir + 1]
        u0, u1 = uv_rings[ir], uv_rings[ir + 1]
        for j in range(n_seg):
            jn = (j + 1) % n_seg
            try:
                f = bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
            except ValueError:
                continue
            f.smooth = True
            if uv_layer is not None:
                f.loops[0][uv_layer].uv = u0[j]
                f.loops[1][uv_layer].uv = u0[jn]
                f.loops[2][uv_layer].uv = u1[jn]
                f.loops[3][uv_layer].uv = u1[j]
            faces.append(f)

    # Center-apex fan cap on front lens dome (zero pinching, exact concentric optics!)
    apex_off = profile[-1][0] + 0.0018
    v_tip = bm.verts.new(to_bl(orig + t_v * apex_off))
    r_last = v_rings[-1]
    u_last = uv_rings[-1]
    uv_ctr = tile_uv(col, row, 0.5, 0.5)
    for j in range(n_seg):
        jn = (j + 1) % n_seg
        try:
            f = bm.faces.new((v_tip, r_last[j], r_last[jn]))
            f.smooth = True
            if uv_layer is not None:
                f.loops[0][uv_layer].uv = uv_ctr
                f.loops[1][uv_layer].uv = u_last[j]
                f.loops[2][uv_layer].uv = u_last[jn]
            faces.append(f)
        except ValueError:
            pass
    return faces


def _add_carbon_loft(
    bm, uv_layer, rings, tile_period=0.13, uv_tile=(0, 0),
    cap_start=True, cap_end=True, smooth=True,
):
    """Loft closed 3D rings with uniform physical-scale modular tile UVs (ZERO stretched giant weave
    and ZERO reversed wrap-back stripes across large carbon surfaces like wing, splitter & skirts)."""
    nr = len(rings)
    if nr < 2:
        return []
    n_seg = len(rings[0])
    v_rings = [[bm.verts.new(to_bl(p)) for p in r] for r in rings]
    # Precompute cumulative arc length along span (ir) and along ring perimeter (j)
    centers = [
        Vector((
            sum(p[0] for p in r) / n_seg,
            sum(p[1] for p in r) / n_seg,
            sum(p[2] for p in r) / n_seg,
        ))
        for r in rings
    ]
    s_span = [0.0]
    for ir in range(1, nr):
        s_span.append(s_span[-1] + (centers[ir] - centers[ir - 1]).length)

    s_perim = []
    for ir in range(nr):
        r = rings[ir]
        sp = [0.0]
        for j in range(n_seg):
            jn = (j + 1) % n_seg
            sp.append(sp[-1] + (Vector(r[jn]) - Vector(r[j])).length)
        s_perim.append(sp)

    col, row = uv_tile
    tp = max(0.04, float(tile_period))
    faces = []
    for ir in range(nr - 1):
        r0, r1 = v_rings[ir], v_rings[ir + 1]
        du_m = max(1e-4, s_span[ir + 1] - s_span[ir])
        u0_raw = (s_span[ir] % tp) / tp
        du_uv = min(1.0, du_m / tp)
        if u0_raw + du_uv > 1.0:
            u0_raw = 0.0
        u1_raw = min(1.0, u0_raw + du_uv)

        for j in range(n_seg):
            jn = (j + 1) % n_seg
            try:
                f = bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
            except ValueError:
                continue
            f.smooth = smooth
            if uv_layer is not None:
                dv_m = 0.5 * (
                    (s_perim[ir][j + 1] - s_perim[ir][j])
                    + (s_perim[ir + 1][j + 1] - s_perim[ir + 1][j])
                )
                s_avg = 0.5 * (s_perim[ir][j] + s_perim[ir + 1][j])
                v0_raw = (s_avg % tp) / tp
                dv_uv = min(1.0, max(1e-4, dv_m) / tp)
                if v0_raw + dv_uv > 1.0:
                    v0_raw = 0.0
                v1_raw = min(1.0, v0_raw + dv_uv)
                f.loops[0][uv_layer].uv = tile_uv(col, row, u0_raw, v0_raw)
                f.loops[1][uv_layer].uv = tile_uv(col, row, u0_raw, v1_raw)
                f.loops[2][uv_layer].uv = tile_uv(col, row, u1_raw, v1_raw)
                f.loops[3][uv_layer].uv = tile_uv(col, row, u1_raw, v0_raw)
            faces.append(f)

    if cap_start and n_seg >= 3:
        try:
            f = bm.faces.new(list(reversed(v_rings[0])))
            f.smooth = smooth
            if uv_layer is not None:
                for k, lp in enumerate(f.loops):
                    ang = 2.0 * math.pi * k / n_seg
                    lp[uv_layer].uv = tile_uv(col, row, 0.5 + 0.35 * math.cos(ang), 0.5 + 0.35 * math.sin(ang))
            faces.append(f)
        except ValueError:
            pass
    if cap_end and n_seg >= 3:
        try:
            f = bm.faces.new(v_rings[-1])
            f.smooth = smooth
            if uv_layer is not None:
                for k, lp in enumerate(f.loops):
                    ang = 2.0 * math.pi * k / n_seg
                    lp[uv_layer].uv = tile_uv(col, row, 0.5 + 0.35 * math.cos(ang), 0.5 + 0.35 * math.sin(ang))
            faces.append(f)
        except ValueError:
            pass
    return faces


def _add_carbon_subdivided_plate(
    bm, uv_layer, z_cols, y_bot_cols, y_top_cols, x_inner, x_outer,
    n_v=3, bevel=0.0025, uv_tile=(0, 0), tile_period=0.12,
):
    """Build a watertight beveled vertical carbon plate (e.g. rear wing endplate) as a clean
    subdivided quad grid so every ~9 cm x 6 cm quad maps crisp, uniform fine 2x2 twill carbon."""
    n_u = len(z_cols) - 1
    if n_u < 1 or n_v < 1:
        return []
    col, row = uv_tile
    tp = max(0.04, float(tile_period))

    def _sample(i, j):
        z = float(z_cols[i])
        tv = j / float(n_v)
        y = float(y_bot_cols[i]) * (1.0 - tv) + float(y_top_cols[i]) * tv
        return (y, z)

    # Build inner and outer subdivided face grids (with slight inset bevel perimeter)
    g_in = [
        [bm.verts.new(to_bl((x_inner, *_sample(i, j)))) for i in range(n_u + 1)]
        for j in range(n_v + 1)
    ]
    g_out = [
        [bm.verts.new(to_bl((x_outer, *_sample(i, j)))) for i in range(n_u + 1)]
        for j in range(n_v + 1)
    ]

    faces = []
    # Outward orientation depends on sign of (x_outer - x_inner)
    flip_out = (x_outer < x_inner)

    for j in range(n_v):
        for i in range(n_u):
            # Physical cell dimensions for uniform fine weave pitch
            y00, z00 = _sample(i, j)
            y10, z10 = _sample(i + 1, j)
            y01, z01 = _sample(i, j + 1)
            du = clamp(math.hypot(z10 - z00, y10 - y00) / tp, 0.12, 1.0)
            dv = clamp(math.hypot(z01 - z00, y01 - y00) / tp, 0.12, 1.0)
            u0 = ((abs(z00 - z_cols[0])) % tp) / tp
            if u0 + du > 1.0:
                u0 = 0.0
            v0 = ((j * abs(y01 - y00)) % tp) / tp
            if v0 + dv > 1.0:
                v0 = 0.0
            uvs_q = (
                tile_uv(col, row, u0, v0),
                tile_uv(col, row, min(1.0, u0 + du), v0),
                tile_uv(col, row, min(1.0, u0 + du), min(1.0, v0 + dv)),
                tile_uv(col, row, u0, min(1.0, v0 + dv)),
            )

            # Outer face
            q_out = (
                (g_out[j][i], g_out[j + 1][i], g_out[j + 1][i + 1], g_out[j][i + 1])
                if flip_out
                else (g_out[j][i], g_out[j][i + 1], g_out[j + 1][i + 1], g_out[j + 1][i])
            )
            try:
                fo = bm.faces.new(q_out)
                fo.smooth = False
                if uv_layer is not None:
                    u_ord = (uvs_q[0], uvs_q[3], uvs_q[2], uvs_q[1]) if flip_out else uvs_q
                    for lp, uvc in zip(fo.loops, u_ord):
                        lp[uv_layer].uv = uvc
                faces.append(fo)
            except ValueError:
                pass

            # Inner face (opposite winding)
            q_in = (
                (g_in[j][i], g_in[j][i + 1], g_in[j + 1][i + 1], g_in[j + 1][i])
                if flip_out
                else (g_in[j][i], g_in[j + 1][i], g_in[j + 1][i + 1], g_in[j][i + 1])
            )
            try:
                fi = bm.faces.new(q_in)
                fi.smooth = False
                if uv_layer is not None:
                    u_ord = uvs_q if flip_out else (uvs_q[0], uvs_q[3], uvs_q[2], uvs_q[1])
                    for lp, uvc in zip(fi.loops, u_ord):
                        lp[uv_layer].uv = uvc
                faces.append(fi)
            except ValueError:
                pass

    # Stitch perimeter edges cleanly with thin beveled rim
    perim_in = (
        [g_in[0][i] for i in range(n_u)]
        + [g_in[j][n_u] for j in range(n_v)]
        + [g_in[n_v][i] for i in range(n_u, 0, -1)]
        + [g_in[j][0] for j in range(n_v, 0, -1)]
    )
    perim_out = (
        [g_out[0][i] for i in range(n_u)]
        + [g_out[j][n_u] for j in range(n_v)]
        + [g_out[n_v][i] for i in range(n_u, 0, -1)]
        + [g_out[j][0] for j in range(n_v, 0, -1)]
    )
    np_len = len(perim_in)
    for k in range(np_len):
        kn = (k + 1) % np_len
        q_rim = (
            (perim_out[k], perim_out[kn], perim_in[kn], perim_in[k])
            if flip_out
            else (perim_in[k], perim_in[kn], perim_out[kn], perim_out[k])
        )
        try:
            fr = bm.faces.new(q_rim)
            fr.smooth = True
            if uv_layer is not None:
                fr.loops[0][uv_layer].uv = tile_uv(col, row, 0.10, 0.10)
                fr.loops[1][uv_layer].uv = tile_uv(col, row, 0.90, 0.10)
                fr.loops[2][uv_layer].uv = tile_uv(col, row, 0.90, 0.25)
                fr.loops[3][uv_layer].uv = tile_uv(col, row, 0.10, 0.25)
            faces.append(fr)
        except ValueError:
            pass

    return faces


def _add_beveled_extrusion(
    bm, uv_layer, poly_2d, origin, u_axis, v_axis, n_axis,
    depth, bevel=0.003, uv_tile=(0, 0), cap_start=True, cap_end=True, tile_period=0.14,
):
    """Extrude a convex/star-shaped 2D polygon along n_axis with chamfered front/back bevels
    and fine physical-scale subdivided carbon cap UVs (ZERO coarse giant weave!)."""
    n_pts = len(poly_2d)
    if n_pts < 3:
        return []
    # Ensure consistent winding in (u, v) plane using signed area
    area2 = 0.0
    for i in range(n_pts):
        x0, y0 = poly_2d[i]
        x1, y1 = poly_2d[(i + 1) % n_pts]
        area2 += x0 * y1 - x1 * y0
    pts = list(poly_2d) if area2 >= 0.0 else list(reversed(poly_2d))

    # Compute clamped inward miter offset for chamfer rings
    inset_pts = []
    bev = min(bevel, abs(depth) * 0.38)
    for i in range(n_pts):
        p_prev = pts[(i - 1) % n_pts]
        p_curr = pts[i]
        p_next = pts[(i + 1) % n_pts]
        e0 = (p_curr[0] - p_prev[0], p_curr[1] - p_prev[1])
        e1 = (p_next[0] - p_curr[0], p_next[1] - p_curr[1])
        l0 = max(1e-7, math.hypot(e0[0], e0[1]))
        l1 = max(1e-7, math.hypot(e1[0], e1[1]))
        # Leftward (inward for CCW) normals
        n0 = (-e0[1] / l0, e0[0] / l0)
        n1 = (-e1[1] / l1, e1[0] / l1)
        mx, my = n0[0] + n1[0], n0[1] + n1[1]
        ml = math.hypot(mx, my)
        if ml < 1e-6:
            in_dir = n0
            scale = bev
        else:
            in_dir = (mx / ml, my / ml)
            cos_half = clamp(in_dir[0] * n0[0] + in_dir[1] * n0[1], 0.45, 1.0)
            scale = min(bev / cos_half, min(l0, l1) * 0.35)
        inset_pts.append((p_curr[0] + in_dir[0] * scale, p_curr[1] + in_dir[1] * scale))

    orig = Vector(origin)
    ua = Vector(u_axis).normalized()
    va = Vector(v_axis).normalized()
    na = Vector(n_axis).normalized()

    us = [p[0] for p in pts]
    vs = [p[1] for p in pts]
    u_min, u_max = min(us), max(us)
    v_min, v_max = min(vs), max(vs)
    u_span = max(1e-5, u_max - u_min)
    v_span = max(1e-5, v_max - v_min)

    def _to_3d(pt2, d):
        p = orig + ua * pt2[0] + va * pt2[1] + na * d
        return (p.x, p.y, p.z)

    if bev > 1e-5:
        rings = [
            [_to_3d(p, 0.0) for p in inset_pts],
            [_to_3d(p, bev) for p in pts],
            [_to_3d(p, depth - bev) for p in pts],
            [_to_3d(p, depth) for p in inset_pts],
        ]
    else:
        rings = [
            [_to_3d(p, 0.0) for p in pts],
            [_to_3d(p, depth) for p in pts],
        ]

    col, row = uv_tile
    tp = max(0.05, float(tile_period))
    v_rings = [[bm.verts.new(to_bl(p)) for p in r] for r in rings]
    faces = []
    nr = len(v_rings)
    for ir in range(nr - 1):
        r0, r1 = v_rings[ir], v_rings[ir + 1]
        for j in range(n_pts):
            jn = (j + 1) % n_pts
            try:
                f = bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
            except ValueError:
                continue
            f.smooth = True
            if uv_layer is not None:
                el = math.hypot(pts[jn][0] - pts[j][0], pts[jn][1] - pts[j][1])
                du_e = clamp(el / tp, 0.15, 1.0)
                vv0 = ir / max(1, nr - 1)
                vv1 = (ir + 1) / max(1, nr - 1)
                f.loops[0][uv_layer].uv = tile_uv(col, row, 0.0, vv0)
                f.loops[1][uv_layer].uv = tile_uv(col, row, du_e, vv0)
                f.loops[2][uv_layer].uv = tile_uv(col, row, du_e, vv1)
                f.loops[3][uv_layer].uv = tile_uv(col, row, 0.0, vv1)
            faces.append(f)

    def _cap_face_uvs(pts_2d_list):
        """Map local cap polygon coordinates into tile (col, row) at fine physical tile_period."""
        uc = sum(p[0] for p in pts_2d_list) / len(pts_2d_list)
        vc = sum(p[1] for p in pts_2d_list) / len(pts_2d_list)
        span_u = max(tp, max(p[0] for p in pts_2d_list) - min(p[0] for p in pts_2d_list))
        span_v = max(tp, max(p[1] for p in pts_2d_list) - min(p[1] for p in pts_2d_list))
        sc = max(span_u, span_v)
        return [
            tile_uv(col, row, clamp(0.5 + (p[0] - uc) / sc, 0.02, 0.98), clamp(0.5 + (p[1] - vc) / sc, 0.02, 0.98))
            for p in pts_2d_list
        ]

    # Cap with 2-ring radial subdivision on large carbon plates (strakes/cheeks) for fine crisp weave!
    c2 = (sum(p[0] for p in inset_pts) / n_pts, sum(p[1] for p in inset_pts) / n_pts)
    mid_pts = [(0.5 * (p[0] + c2[0]), 0.5 * (p[1] + c2[1])) for p in inset_pts]
    use_sub = (max(u_span, v_span) > 0.28)

    for (do_cap, d_val, ring_v, rev_wind) in [
        (cap_start, 0.0, v_rings[0], True),
        (cap_end, depth, v_rings[-1], False),
    ]:
        if not do_cap:
            continue
        vc = bm.verts.new(to_bl(_to_3d(c2, d_val)))
        if use_sub:
            vm = [bm.verts.new(to_bl(_to_3d(p, d_val))) for p in mid_pts]
            for j in range(n_pts):
                jn = (j + 1) % n_pts
                # Outer ring quad
                q_v = (vm[j], vm[jn], ring_v[jn], ring_v[j]) if not rev_wind else (vm[j], ring_v[j], ring_v[jn], vm[jn])
                q_2 = (mid_pts[j], mid_pts[jn], inset_pts[jn], inset_pts[j]) if not rev_wind else (mid_pts[j], inset_pts[j], inset_pts[jn], mid_pts[jn])
                try:
                    fq = bm.faces.new(q_v)
                    fq.smooth = True
                    if uv_layer is not None:
                        for lp, uvc in zip(fq.loops, _cap_face_uvs(q_2)):
                            lp[uv_layer].uv = uvc
                    faces.append(fq)
                except ValueError:
                    pass
                # Inner triangle fan
                t_v = (vc, vm[j], vm[jn]) if not rev_wind else (vc, vm[jn], vm[j])
                t_2 = (c2, mid_pts[j], mid_pts[jn]) if not rev_wind else (c2, mid_pts[jn], mid_pts[j])
                try:
                    ft = bm.faces.new(t_v)
                    ft.smooth = True
                    if uv_layer is not None:
                        for lp, uvc in zip(ft.loops, _cap_face_uvs(t_2)):
                            lp[uv_layer].uv = uvc
                    faces.append(ft)
                except ValueError:
                    pass
        else:
            for j in range(n_pts):
                jn = (j + 1) % n_pts
                t_v = (vc, ring_v[j], ring_v[jn]) if not rev_wind else (vc, ring_v[jn], ring_v[j])
                t_2 = (c2, inset_pts[j], inset_pts[jn]) if not rev_wind else (c2, inset_pts[jn], inset_pts[j])
                try:
                    f = bm.faces.new(t_v)
                    f.smooth = True
                    if uv_layer is not None:
                        for lp, uvc in zip(f.loops, _cap_face_uvs(t_2)):
                            lp[uv_layer].uv = uvc
                    faces.append(f)
                except ValueError:
                    pass

    return faces


def _add_chamfered_ribbon(
    bm, uv_layer, centerline, up_hints, half_w, half_h, bevel=0.0025,
    uv_tile=(0, 0), cap_start=True, cap_end=True, closed=False, uv_cross_v=False,
):
    """Sweep an 8-point chamfered rectangular profile along a 3D OmegaSim centerline.
    When uv_cross_v=True, maps cross-section j across tile V (ideal for ruby LED chevrons tile (2,2)
    so front face hits rich crimson core while beveled top/bottom edges hit dark smoked crimson!)."""
    n_pts = len(centerline)
    if n_pts < 2:
        return []
    pvecs = [Vector(p) for p in centerline]
    w_list = [half_w] * n_pts if isinstance(half_w, (int, float)) else list(half_w)
    h_list = [half_h] * n_pts if isinstance(half_h, (int, float)) else list(half_h)
    if isinstance(up_hints, Vector) or (
        isinstance(up_hints, (tuple, list)) and len(up_hints) == 3 and isinstance(up_hints[0], (int, float))
    ):
        u_list = [Vector(up_hints)] * n_pts
    else:
        u_list = [Vector(u) for u in up_hints]

    rings = []
    for i, p in enumerate(pvecs):
        if closed:
            t = (pvecs[(i + 1) % n_pts] - pvecs[(i - 1) % n_pts]).normalized()
        elif i == 0:
            t = (pvecs[1] - pvecs[0]).normalized()
        elif i == n_pts - 1:
            t = (pvecs[-1] - pvecs[-2]).normalized()
        else:
            t0 = (pvecs[i] - pvecs[i - 1]).normalized()
            t1 = (pvecs[i + 1] - pvecs[i]).normalized()
            t = (t0 + t1)
            t = t.normalized() if t.length > 1e-6 else t1
        if t.length < 1e-7:
            t = Vector((1.0, 0.0, 0.0))

        up = u_list[i]
        n2 = up - t * up.dot(t)
        if n2.length < 1e-5:
            alt = Vector((0.0, 1.0, 0.0)) if abs(t.y) < 0.85 else Vector((0.0, 0.0, 1.0))
            n2 = (alt - t * alt.dot(t)).normalized()
        else:
            n2.normalize()
        n1 = t.cross(n2).normalized()

        # Miter expansion at interior sharp turns so corners stay crisp & non-pinched
        miter = 1.0
        if (0 < i < n_pts - 1) or closed:
            d0 = (pvecs[i] - pvecs[(i - 1) % n_pts]).normalized()
            d1 = (pvecs[(i + 1) % n_pts] - pvecs[i]).normalized()
            cos_h = math.sqrt(max(0.25, 0.5 * (1.0 + clamp(d0.dot(d1), -0.9, 1.0))))
            miter = min(1.55, 1.0 / cos_h)

        hw = max(0.001, float(w_list[i]))
        hh = max(0.001, float(h_list[i])) * miter
        bw = min(bevel, hw * 0.42)
        bh = min(bevel, hh * 0.42)
        prof = [
            (-hw + bw, -hh),
            ( hw - bw, -hh),
            ( hw,      -hh + bh),
            ( hw,       hh - bh),
            ( hw - bw,  hh),
            (-hw + bw,  hh),
            (-hw,       hh - bh),
            (-hw,      -hh + bh),
        ]
        ring = []
        for (a, b) in prof:
            v = p + n1 * a + n2 * b
            ring.append((v.x, v.y, v.z))
        rings.append(ring)

    if closed:
        rings.append(rings[0])
        cap_start = False
        cap_end = False

    col, row = uv_tile
    if uv_cross_v:
        # Map cross-section perimeter cleanly into deep rich ruby-crimson bands of tile (2,2)
        # (v=0.22..0.36 gives rich glossy ruby-red under AgX emission without salmon washout,
        # while beveled top/bottom edges at v=0.08 catch deep smoked burgundy shadows!)
        _v_prof = (0.08, 0.08, 0.20, 0.28, 0.34, 0.34, 0.28, 0.20)
        uv_fn_use = lambda ir, j, nr, ns: tile_uv(col, row, ir / max(1, nr - 1), _v_prof[j % 8])
    else:
        uv_fn_use = _tile_uv_fn(col, row)
    return add_loft(
        bm, uv_layer, rings,
        uv_fn=uv_fn_use,
        cap_start=cap_start, cap_end=cap_end, smooth=True,
    )


def _add_tiled_mesh_panel(bm, uv_layer, p00, p10, p11, p01, n_u=4, n_v=3, thickness=0.006, uv_tile=(2, 0)):
    """Closed slightly thick mesh grille panel with per-quad repeating tile UVs (crisp hex mesh, zero bleed!)."""
    v00, v10, v11, v01 = Vector(p00), Vector(p10), Vector(p11), Vector(p01)
    n_face = (v10 - v00).cross(v01 - v00)
    n_face = n_face.normalized() if n_face.length > 1e-7 else Vector((0.0, 0.0, 1.0))

    def _pt(u, v, off=0.0):
        a = v00.lerp(v10, u)
        b = v01.lerp(v11, u)
        p = a.lerp(b, v) + n_face * off
        return (p.x, p.y, p.z)

    col, row = uv_tile
    # Front face grid
    f_verts = [
        [bm.verts.new(to_bl(_pt(c / n_u, r / n_v, 0.0))) for c in range(n_u + 1)]
        for r in range(n_v + 1)
    ]
    # Back face grid (offset behind by -thickness so panel is a closed watertight thin slab)
    b_verts = [
        [bm.verts.new(to_bl(_pt(c / n_u, r / n_v, -thickness))) for c in range(n_u + 1)]
        for r in range(n_v + 1)
    ]

    faces = []
    for r in range(n_v):
        for c in range(n_u):
            # Front quad with full [0..1] tile UVs per cell for crisp fine hex mesh!
            try:
                ff = bm.faces.new((f_verts[r][c], f_verts[r][c + 1], f_verts[r + 1][c + 1], f_verts[r + 1][c]))
                ff.smooth = False
                if uv_layer is not None:
                    ff.loops[0][uv_layer].uv = tile_uv(col, row, 0.0, 0.0)
                    ff.loops[1][uv_layer].uv = tile_uv(col, row, 1.0, 0.0)
                    ff.loops[2][uv_layer].uv = tile_uv(col, row, 1.0, 1.0)
                    ff.loops[3][uv_layer].uv = tile_uv(col, row, 0.0, 1.0)
                faces.append(ff)
            except ValueError:
                pass
            # Back quad (reversed winding)
            try:
                fb = bm.faces.new((b_verts[r][c], b_verts[r + 1][c], b_verts[r + 1][c + 1], b_verts[r][c + 1]))
                fb.smooth = False
                if uv_layer is not None:
                    for lp in fb.loops:
                        lp[uv_layer].uv = tile_uv(0, 3, 0.5, 0.5)
                faces.append(fb)
            except ValueError:
                pass

    # Stitch 4 thin perimeter walls
    edges = [
        ([(f_verts[0][c], b_verts[0][c]) for c in range(n_u + 1)], False),
        ([(f_verts[n_v][c], b_verts[n_v][c]) for c in range(n_u + 1)], True),
        ([(f_verts[r][0], b_verts[r][0]) for r in range(n_v + 1)], True),
        ([(f_verts[r][n_u], b_verts[r][n_u]) for r in range(n_v + 1)], False),
    ]
    for strip, rev in edges:
        for i in range(len(strip) - 1):
            f0, b0 = strip[i]
            f1, b1 = strip[i + 1]
            quad = (f0, b0, b1, f1) if rev else (f0, f1, b1, b0)
            try:
                fw = bm.faces.new(quad)
                fw.smooth = False
                if uv_layer is not None:
                    for lp in fw.loops:
                        lp[uv_layer].uv = tile_uv(1, 0, 0.5, 0.5)
                faces.append(fw)
            except ValueError:
                pass
    return faces


# =============================================================================
# 2. FRONT AERO PACKAGE (SPLITTER, CANARDS, RADIATOR MOUTH, HOOD LOUVERS,
#    SIDE SKIRTS, BOOMERANG INTAKE & QUICK-FILL FUEL CAPS)
# =============================================================================

# V2 Pixel-Locked Tapered Front Splitter Leading Edge z_lead(|x|):
# Closely hugs V2 spec.half_width(z) + 0.015..0.028 & matches Ortho Top-Down 1:1 (ZERO corner bulge!)
_SPLITTER_LEAD_PTS = [
    (0.000, SPLITTER_Z_LEAD),  # 2.312 m sharp center prow
    (0.100, 2.290),
    (0.200, 2.265),
    (0.320, 2.244),
    (0.450, 2.234),
    (0.515, 2.215),
    (0.585, 2.155),
    (0.665, 2.085),
    (0.750, 2.012),
    (0.835, 1.942),
    (0.905, 1.886),
    (0.955, 1.832),
    (SPLITTER_HALF_W, 1.765),  # 0.980 m sleek tapered outer corner!
]


def _splitter_lead_z(ax):
    return hermite(_SPLITTER_LEAD_PTS, clamp(abs(ax), 0.0, SPLITTER_HALF_W))


def _build_front_aero_and_skirts(bm_cb, uv_cb, bm_det, uv_det, bm_chr, uv_chr, bvh):
    """Build tapered front carbon splitter & tucked endplates, tow strap, sleek flush dive-plane
    canards, central radiator mouth & hex core, deep hood extractor louvers, AeroCatch latches,
    widebody side skirts, front-fender extractor vanes, clean recessed boomerang intake & fuel caps."""

    # --- 2a. Sleek Tapered Protruding Carbon Front Splitter (Z = +1.585..+2.312, X = ±0.980) ---
    xs_sp = np.linspace(-SPLITTER_HALF_W, SPLITTER_HALF_W, 15)
    sp_rings = []
    for x in xs_sp:
        ax = abs(float(x))
        z_f = _splitter_lead_z(ax)
        # Rear edge stays cleanly ahead of front tire (Z_FRONT_AXLE + FRONT_R = 1.518 -> use 1.585)
        z_r = 1.585 + 0.045 * smoothstep(0.55, 0.96, ax)
        y_b = SPLITTER_Y
        # Sculpted bullnose air-dam lip thickness matching side-ortho nose prow (y=0.106..0.152 center -> 0.132 outer)
        thick = 0.044 - 0.018 * smoothstep(0.45, 0.92, ax)
        y_t = y_b + thick
        z_lip = z_f - 0.026
        # 8-point bullnose beveled airfoil-plank cross-section in (y, z)
        ring = [
            (x, y_b,           z_r),
            (x, y_b,           z_lip),
            (x, y_b + 0.006,   z_f - 0.005),
            (x, y_b + 0.014,   z_f),
            (x, y_t - 0.006,   z_f - 0.006),
            (x, y_t,           z_lip),
            (x, y_t + 0.002,   z_r + 0.04),
            (x, y_t,           z_r),
        ]
        sp_rings.append(ring)

    # Loft splitter with clean physical-scale 2x2 twill carbon UVs (ZERO stretched giant tiles!)
    _add_carbon_loft(
        bm_cb, uv_cb, sp_rings, tile_period=0.12, uv_tile=(0, 0),
        cap_start=True, cap_end=True, smooth=True,
    )

    # Sleek tucked upturned outer splitter endplates hugging tapered corner (z = 1.60..1.785, |x| <= 0.980)
    ep_poly = [
        (1.605, SPLITTER_Y),
        (1.755, SPLITTER_Y),
        (1.788, SPLITTER_Y + 0.030),
        (1.760, SPLITTER_Y + 0.068),
        (1.675, SPLITTER_Y + 0.098),
        (1.608, SPLITTER_Y + 0.108),
    ]
    for sx in (1.0, -1.0):
        _add_beveled_extrusion(
            bm_cb, uv_cb, ep_poly,
            origin=(sx * (SPLITTER_HALF_W - 0.011), 0.0, 0.0),
            u_axis=(0.0, 0.0, 1.0),
            v_axis=(0.0, 1.0, 0.0),
            n_axis=(sx, 0.0, 0.0),
            depth=0.010, bevel=0.0022, uv_tile=(0, 0), tile_period=0.12,
        )

    # Vertical angled splitter tie-rods inside front mouth (CHROME_Teile)
    for sx in (1.0, -1.0):
        p_bot = (sx * 0.355, SPLITTER_Y + 0.036, 2.155)
        p_top = (sx * 0.375, 0.255, 2.055)
        add_tube(bm_chr, uv_chr, [p_bot, p_top], 0.0040, n_seg=8, uv_fn=_tile_uv_fn(3, 0))
        _add_uv_box(bm_chr, uv_chr, p_bot, (0.013, 0.011, 0.015), uv_tile=(3, 0))
        _add_uv_box(bm_chr, uv_chr, p_top, (0.013, 0.011, 0.015), uv_tile=(3, 0))

    # Crisp crimson front fabric tow strap jutting from right splitter slot (x=-0.46, aligned with TOW decal!)
    tow_x = -0.460
    z_tow_base = _splitter_lead_z(abs(tow_x)) - 0.055
    _add_uv_box(
        bm_det, uv_det, (tow_x, SPLITTER_Y + 0.040, z_tow_base), (0.058, 0.012, 0.038),
        uv_tile=(1, 0),
    )
    tow_pts = [
        (tow_x, SPLITTER_Y + 0.042, z_tow_base),
        (tow_x, SPLITTER_Y + 0.041, z_tow_base + 0.036),
        (tow_x, SPLITTER_Y + 0.038, z_tow_base + 0.068),
        (tow_x, SPLITTER_Y + 0.034, z_tow_base + 0.088),
        (tow_x, SPLITTER_Y + 0.030, z_tow_base + 0.084),
        (tow_x, SPLITTER_Y + 0.033, z_tow_base + 0.050),
        (tow_x, SPLITTER_Y + 0.036, z_tow_base + 0.006),
    ]
    _add_chamfered_ribbon(
        bm_det, uv_det, tow_pts, up_hints=(0.0, 1.0, 0.0),
        half_w=0.020, half_h=0.0036, bevel=0.0011, uv_tile=(3, 1),
    )
    _add_lathe(
        bm_chr, uv_chr, (tow_x, SPLITTER_Y + 0.042, z_tow_base + 0.032), (0.0, 1.0, 0.0),
        [(0.0, 0.0065, (3, 0)), (0.0045, 0.0065, (3, 0)), (0.0055, 0.0038, (0, 1))],
        n_seg=16,
    )

    # --- 2b. Dual Sleek Curved Swept Carbon Front Dive-Planes (Canards) per side ---
    # Tight against V2 narrowed front bumper cheeks: embedded 22 mm inside skin (ZERO gap, ZERO green bulge!)
    canard_specs = [
        # (z_stations, y_stations, span_out_stations, tilt_deg)
        (
            [1.905, 1.850, 1.790, 1.725, 1.660, 1.595],
            [0.190, 0.200, 0.215, 0.238, 0.268, 0.302],
            [0.014, 0.025, 0.035, 0.038, 0.034, 0.022],
            14.0,
        ),
        (
            [1.860, 1.810, 1.755, 1.698, 1.645, 1.595],
            [0.278, 0.292, 0.314, 0.344, 0.378, 0.412],
            [0.012, 0.023, 0.032, 0.035, 0.031, 0.020],
            16.0,
        ),
    ]
    for sx in (1.0, -1.0):
        for (zs_c, ys_c, spans_c, tilt_deg) in canard_specs:
            rings = []
            for zc, yc, sp_out in zip(zs_c, ys_c, spans_c):
                x_body = _eval_side_x(zc, yc, sx=sx, bvh=bvh, include_recess=False)
                # Embed inner root 22 mm inside V2 bumper skin for 100% flush zero-gap fit!
                x_in = sx * (x_body - 0.022)
                x_out = sx * min(0.993, x_body + sp_out)
                # Graceful upturned outer fence edge
                y_out = yc + 0.012 + 0.005 * math.sin(math.radians(tilt_deg))
                th = 0.0038
                xm = 0.5 * (x_in + x_out)
                ym = 0.5 * (yc + y_out)
                ring = [
                    (x_in,  yc - th,          zc),
                    (xm,    ym - th * 0.9,    zc),
                    (x_out, y_out - th * 0.5, zc),
                    (x_out, y_out + th * 0.9, zc),
                    (xm,    ym + th * 0.9,    zc),
                    (x_in,  yc + th,          zc),
                ]
                if sx < 0.0:
                    ring = list(reversed(ring))
                rings.append(ring)
            _add_carbon_loft(
                bm_cb, uv_cb, rings, tile_period=0.11, uv_tile=(0, 0),
                cap_start=True, cap_end=True, smooth=True,
            )

    # --- 2c. Wide Recessed Trapezoidal Central Front Radiator Mouth + Fine Hex Core ---
    # Strictly matches body.py V2 cutout (|x| <= 0.410 bot -> 0.472 top, y in [0.128..0.396])!
    mouth_loop = [
        ( 0.408, 0.132),
        ( 0.466, 0.382),
        ( 0.000, 0.393),
        (-0.466, 0.382),
        (-0.408, 0.132),
        ( 0.000, 0.130),
    ]
    # Deep matte-black recessed intake duct tunnel (satin black tile (1,0), ZERO poking bar!)
    m_rings = []
    for (z_off, scale_xy) in [(-0.004, 1.005), (-0.018, 0.995), (-0.115, 0.955), (-0.145, 0.945)]:
        ring = []
        for (mx, my) in mouth_loop:
            x_p = mx * scale_xy
            y_p = 0.262 + (my - 0.262) * scale_xy
            z_front = _eval_nose_z(x_p, y_p, bvh=bvh)
            ring.append((x_p, y_p, z_front + z_off))
        m_rings.append(ring)
    add_loft(bm_det, uv_det, m_rings, uv_fn=_tile_uv_fn(1, 0), cap_start=False, cap_end=False, smooth=True)

    # Sleek flush thin satin-black lip framing mouth edge (cleanly flush with yellow prow!)
    mouth_lip_pts = [(mx, my, _eval_nose_z(mx, my, bvh=bvh) - 0.004) for (mx, my) in mouth_loop]
    _add_chamfered_ribbon(
        bm_det, uv_det, mouth_lip_pts, up_hints=(0.0, 0.0, 1.0),
        half_w=0.0065, half_h=0.0070, bevel=0.0018, uv_tile=(1, 0), closed=True,
    )

    # Angled fine hexagonal dark mesh radiator core filling full opening + dark charcoal shadow backing
    _add_tiled_mesh_panel(
        bm_det, uv_det,
        p00=(-0.415, 0.132, 2.045),
        p10=( 0.415, 0.132, 2.045),
        p11=( 0.468, 0.390, 1.985),
        p01=(-0.468, 0.390, 1.985),
        n_u=6, n_v=3, thickness=0.008, uv_tile=(2, 0),
    )
    # Dark radiator shadow plate 4 cm behind mesh + 3 subtle dark internal core fins
    _add_uv_box(
        bm_det, uv_det, (0.0, 0.262, 1.965), (0.91, 0.27, 0.016),
        rot_euler=(math.radians(-11.0), 0.0, 0.0), uv_tile=(0, 3),
    )
    for y_bar in (0.198, 0.262, 0.326):
        _add_uv_box(
            bm_det, uv_det, (0.0, y_bar, 1.988), (0.83, 0.009, 0.014),
            uv_tile=(1, 0),
        )

    # --- 2d. V4 Sleeker Contoured Dark-Carbon Central Hood Radiator Extractor & Louvers ---
    # Conforms 1:1 to body.py V4 sleeker rounded cutout (z in [1.010..1.545], |x| <= 0.285 rear -> 0.312 front)
    def _hood_rounded_loop(hx_r, hx_f, z_r, z_f, r_c=0.036, n_arc=3):
        raw_c = [
            (-hx_r, z_r),
            ( hx_r, z_r),
            ( hx_f, z_f),
            (-hx_f, z_f),
        ]
        out_l = []
        for i in range(4):
            p0 = np.asarray(raw_c[(i - 1) % 4], dtype=np.float64)
            pc = np.asarray(raw_c[i], dtype=np.float64)
            p1 = np.asarray(raw_c[(i + 1) % 4], dtype=np.float64)
            v0 = p0 - pc; l0 = max(1e-6, float(np.linalg.norm(v0)))
            v1 = p1 - pc; l1 = max(1e-6, float(np.linalg.norm(v1)))
            rc = min(r_c, l0 * 0.40, l1 * 0.40)
            a = pc + (v0 / l0) * rc
            b = pc + (v1 / l1) * rc
            for k in range(n_arc + 1):
                t = k / float(n_arc)
                pt = (1.0 - t) ** 2 * a + 2.0 * (1.0 - t) * t * pc + (t ** 2) * b
                out_l.append((float(pt[0]), float(pt[1])))
        return out_l

    # Contoured satin-carbon bezel flange wrapping smoothly from painted hood down into the dark duct recess
    # (lean 3-ring loft -> crisp dark weave + saves ~300 verts!)
    he_outer_2d = _hood_rounded_loop(0.326, 0.354, 0.990, 1.564, r_c=0.044, n_arc=2)
    he_crest_2d = _hood_rounded_loop(0.292, 0.320, 1.006, 1.548, r_c=0.038, n_arc=2)
    he_inner_2d = _hood_rounded_loop(0.278, 0.304, 1.018, 1.536, r_c=0.034, n_arc=2)
    he_bz_rings = []
    for (loop_2d, dy_off) in (
        (he_outer_2d, -0.0020),
        (he_crest_2d,  0.0018),
        (he_inner_2d, -0.0300),
    ):
        ring = [
            (hx, _eval_deck_y(abs(hx), hz, bvh=bvh, include_hood_duct=False) + dy_off, hz)
            for (hx, hz) in loop_2d
        ]
        he_bz_rings.append(ring)
    _add_carbon_loft(
        bm_cb, uv_cb, he_bz_rings, tile_period=0.14, uv_tile=(0, 0),
        cap_start=False, cap_end=False, smooth=True,
    )

    # Deep recessed angled radiator core hex mesh cleanly visible inside the sleeker hood extractor well
    _add_tiled_mesh_panel(
        bm_det, uv_det,
        p00=(-0.292, 0.562, 1.485),
        p10=( 0.292, 0.562, 1.485),
        p11=( 0.268, 0.678, 1.042),
        p01=(-0.268, 0.678, 1.042),
        n_u=4, n_v=3, thickness=0.008, uv_tile=(2, 0),
    )
    _add_uv_box(
        bm_det, uv_det, (0.0, 0.596, 1.268), (0.58, 0.018, 0.44),
        rot_euler=(math.radians(-15.0), 0.0, 0.0), uv_tile=(0, 3),
    )

    # 6 sculpted steeply-angled (-28 deg) curved dark-carbon extraction louver blades (lean 5 span stations!)
    for iz in range(6):
        t_l = iz / 5.0
        zl = 1.072 + t_l * 0.382
        hw_l = 0.270 + 0.028 * t_l
        y_sur = _eval_deck_y(0.0, zl, bvh=bvh, include_hood_duct=False)
        y_mid = y_sur - 0.044 - 0.042 * smoothstep(0.0, 1.0, t_l)
        xs_lv = np.linspace(-hw_l, hw_l, 5)
        lv_rings = []
        for x in xs_lv:
            u = abs(float(x)) / hw_l
            y_c = y_mid + 0.010 * (u * u)
            z_c = zl + 0.012 * (1.0 - u * u)
            lv_rings.append([
                (x, y_c - 0.017, z_c + 0.020),
                (x, y_c - 0.011, z_c + 0.024),
                (x, y_c + 0.016, z_c - 0.018),
                (x, y_c + 0.011, z_c - 0.023),
            ])
        _add_carbon_loft(bm_cb, uv_cb, lv_rings, tile_period=0.14, uv_tile=(0, 0), cap_start=True, cap_end=True, smooth=True)

    # Sleek peaked matte-black central structural spine inside hood extractor (stays dark in top view!)
    sp_rings = []
    for zl in np.linspace(1.022, 1.518, 7):
        zf = float(zl)
        y_s = _eval_deck_y(0.0, zf, bvh=bvh, include_hood_duct=False) - 0.036 - 0.038 * smoothstep(1.022, 1.518, zf)
        # Sharp triangular/peaked roof cross-section so overhead light never washes it out flat grey!
        sp_rings.append([
            (-0.008, y_s - 0.020, zf),
            ( 0.008, y_s - 0.020, zf),
            ( 0.007, y_s + 0.008, zf),
            ( 0.000, y_s + 0.018, zf),
            (-0.007, y_s + 0.008, zf),
        ])
    add_loft(bm_det, uv_det, sp_rings, uv_fn=_tile_uv_fn(1, 0), cap_start=True, cap_end=True, smooth=False)

    # Twin Hood Quick-Release AeroCatch Latches (front pair z=1.72, rear cowl pins z=0.98)
    for sx in (1.0, -1.0):
        ax_f, z_f = 0.275, 1.715
        y_f = _eval_deck_y(ax_f, z_f, bvh=bvh, include_hood_duct=False)
        slope_f = math.atan2(
            _eval_deck_y(ax_f, z_f + 0.03, bvh=bvh, include_hood_duct=False)
            - _eval_deck_y(ax_f, z_f - 0.03, bvh=bvh, include_hood_duct=False),
            0.06,
        )
        _add_uv_bevel_box(
            bm_det, uv_det, (sx * ax_f, y_f + 0.002, z_f), (0.044, 0.008, 0.092),
            rot_euler=(-slope_f, 0.0, 0.0), uv_tile=(1, 0), bevel_w=0.0025,
        )
        _add_uv_bevel_box(
            bm_chr, uv_chr, (sx * ax_f, y_f + 0.006, z_f + 0.004), (0.024, 0.006, 0.060),
            rot_euler=(-slope_f, 0.0, 0.0), uv_tile=(3, 0), bevel_w=0.002,
        )
        ax_r, z_r = 0.495, 0.990
        y_r = _eval_deck_y(ax_r, z_r, bvh=bvh, include_hood_duct=False)
        _add_lathe(
            bm_chr, uv_chr, (sx * ax_r, y_r - 0.002, z_r), (0.0, 1.0, 0.0),
            [(0.0, 0.015, (3, 0)), (0.004, 0.015, (3, 0)), (0.007, 0.008, (0, 1))],
            n_seg=12,
        )

    # --- 2e. Sculpted Widebody Carbon Side Skirts, Front-Fender Trailing Bargeboard & Rear Fins ---
    # Wheel clearances: Front arch rear = 1.189 - 0.354 = 0.835; Rear arch front = -1.429 + 0.365 = -1.064
    zs_sk = np.linspace(-1.045, 0.810, 13)
    for sx in (1.0, -1.0):
        sk_rings = []
        for z in zs_sk:
            zf = float(z)
            # Outer skirt edge tracks reference rocker planform cleanly (0.968..0.986 — exact V2 IoU!)
            x_out_abs = clamp(half_width(zf) + 0.012, 0.968, 0.986)
            x_in_abs = 0.805
            y_b = SPLITTER_Y
            y_t = 0.136 + 0.006 * smoothstep(-0.30, -1.04, zf)
            ring = [
                (sx * x_in_abs,  y_b,         zf),
                (sx * x_out_abs, y_b,         zf),
                (sx * x_out_abs, y_b + 0.008, zf),
                (sx * (x_out_abs - 0.006), y_t, zf),
                (sx * (x_out_abs - 0.045), y_t + 0.004, zf),
                (sx * x_in_abs,  y_t,         zf),
            ]
            if sx < 0.0:
                ring = list(reversed(ring))
            sk_rings.append(ring)
        _add_carbon_loft(
            bm_cb, uv_cb, sk_rings, tile_period=0.13, uv_tile=(0, 0),
            cap_start=True, cap_end=True, smooth=True,
        )

        # V3 Crisp Sculpted Angled Carbon Lower Front-Fender Trailing Aero Bargeboard/Winglet (z = +0.58..+0.78)
        # Seamlessly bridges the carbon side skirt (y=0.112) up into the flared front-fender step (|x| <= 0.985!)
        barge_poly = [
            (0.580, 0.116),
            (0.785, 0.116),
            (0.798, 0.438),
            (0.742, 0.462),
            (0.675, 0.340),
            (0.610, 0.215),
        ]
        _add_beveled_extrusion(
            bm_cb, uv_cb, barge_poly,
            origin=(sx * 0.968, 0.0, 0.0),
            u_axis=(0.0, 0.0, 1.0),
            v_axis=(0.0, 1.0, 0.0),
            n_axis=(sx, 0.0, 0.0),
            depth=0.011, bevel=0.0022, uv_tile=(0, 0), tile_period=0.12,
        )
        # Angled lower carbon floor-joining bargeboard winglet bridging skirt to fender step (z = 0.58..0.77)
        winglet_rings = []
        for (zw, x_in_w, x_out_w, y_in_w, y_out_w) in [
            (0.775, 0.905, 0.982, 0.132, 0.146),
            (0.710, 0.892, 0.982, 0.138, 0.174),
            (0.640, 0.888, 0.978, 0.136, 0.192),
            (0.582, 0.885, 0.970, 0.128, 0.155),
        ]:
            ring = [
                (sx * x_in_w,  y_in_w - 0.004,  zw),
                (sx * x_out_w, y_out_w - 0.004, zw),
                (sx * x_out_w, y_out_w + 0.005, zw),
                (sx * x_in_w,  y_in_w + 0.004,  zw),
            ]
            if sx < 0.0:
                ring = list(reversed(ring))
            winglet_rings.append(ring)
        _add_carbon_loft(bm_cb, uv_cb, winglet_rings, tile_period=0.11, uv_tile=(0, 0), cap_start=True, cap_end=True, smooth=True)

        # Dual carbon extractor turning louvers inside front-fender vent pocket (z = 0.58..0.72)
        for y_lv in (0.355, 0.525):
            x_lv = _eval_side_x(0.64, y_lv, sx=sx, bvh=bvh, include_recess=True)
            _add_uv_box(
                bm_cb, uv_cb, (sx * min(0.960, x_lv + 0.015), y_lv, 0.640),
                (0.032, 0.010, 0.128), rot_euler=(0.0, sx * math.radians(-14.0), 0.0),
                uv_tile=(0, 0),
            )

        # Upturned carbon aero fin ahead of rear wheel (z = -0.89..-1.045, |x| <= 0.986)
        rfin_poly = [
            (-1.045, 0.126),
            (-0.885, 0.126),
            (-0.915, 0.185),
            (-1.005, 0.280),
            (-1.045, 0.270),
        ]
        _add_beveled_extrusion(
            bm_cb, uv_cb, rfin_poly,
            origin=(sx * 0.975, 0.0, 0.0),
            u_axis=(0.0, 0.0, 1.0),
            v_axis=(0.0, 1.0, 0.0),
            n_axis=(sx, 0.0, 0.0),
            depth=0.010, bevel=0.0022, uv_tile=(0, 0), tile_period=0.12,
        )

    # --- 2f. Side Boomerang Air Intake (V3 Realigned to V2.1 body.py z in [-0.68..-0.38] + Carbon Splitter Vane!) ---
    # Strictly inside body.py's forward-facing mouth (ZERO blockage of REC PLAY / NRG MOTION / V8!)
    for sx in (1.0, -1.0):
        # Razor-thin flush satin-black (tile (1,0)) aero lip framing strictly body.py's intake mouth rim
        boom_lip = [
            (sx * 0.738, 0.252, -0.625),
            (sx * 0.858, 0.252, -0.610),
            (sx * 0.888, 0.435, -0.525),
            (sx * 0.892, 0.606, -0.450),
            (sx * 0.738, 0.612, -0.475),
        ]
        _add_chamfered_ribbon(
            bm_det, uv_det, boom_lip, up_hints=(0.0, 0.0, 1.0),
            half_w=0.0040, half_h=0.0045, bevel=0.0012, uv_tile=(1, 0), closed=True,
        )

        # Crisp recessed forward-outward angled dark hex-mesh intake screen cleanly visible from side!
        if sx > 0.0:
            _add_tiled_mesh_panel(
                bm_det, uv_det,
                p00=(sx * 0.742, 0.254, -0.642),
                p10=(sx * 0.868, 0.254, -0.614),
                p11=(sx * 0.892, 0.604, -0.506),
                p01=(sx * 0.742, 0.604, -0.556),
                n_u=4, n_v=5, thickness=0.006, uv_tile=(2, 0),
            )
        else:
            _add_tiled_mesh_panel(
                bm_det, uv_det,
                p00=(sx * 0.868, 0.254, -0.614),
                p10=(sx * 0.742, 0.254, -0.642),
                p11=(sx * 0.742, 0.604, -0.556),
                p01=(sx * 0.892, 0.604, -0.506),
                n_u=4, n_v=5, thickness=0.006, uv_tile=(2, 0),
            )
        # Pitch-dark shadow backing plate cleanly behind mesh (eliminates any oblique yellow peek!)
        _add_uv_box(
            bm_det, uv_det, (sx * 0.810, 0.430, -0.674), (0.165, 0.375, 0.016),
            uv_tile=(0, 3),
        )

        # V3 Sleek Thin Recessed Dark Carbon Horizontal Splitter Vane cleanly dividing boomerang intake!
        vane_pts = [
            (sx * 0.746, 0.432, -0.558),
            (sx * 0.818, 0.436, -0.538),
            (sx * 0.880, 0.440, -0.518),
        ]
        _add_chamfered_ribbon(
            bm_cb, uv_cb, vane_pts, up_hints=(0.0, 1.0, 0.0),
            half_w=0.022, half_h=0.0042, bevel=0.0012, uv_tile=(0, 0),
        )

        # Sleek flush lower triangular rear-brake cooling duct mesh vent ahead of rear wheel!
        # Matches ref_06_closeup_boom.png lower sill vent (z in [-1.04..-0.80], y in [0.165..0.265])
        bd_zy = [
            (-1.032, 0.166),
            (-0.815, 0.166),
            (-0.885, 0.264),
            (-1.028, 0.248),
        ]
        bd_loop = [
            (sx * (_eval_side_x(pz, py, sx=sx, bvh=bvh, include_recess=False) + 0.002), py, pz)
            for (pz, py) in bd_zy
        ]
        _add_chamfered_ribbon(
            bm_det, uv_det, bd_loop, up_hints=(sx, 0.0, 0.0),
            half_w=0.0042, half_h=0.0042, bevel=0.0012, uv_tile=(1, 0), closed=True,
        )
        p_bd = [
            (sx * (_eval_side_x(pz, py, sx=sx, bvh=bvh, include_recess=False) + 0.0005), py, pz)
            for (pz, py) in [(-1.024, 0.172), (-0.828, 0.172), (-0.892, 0.256), (-1.020, 0.242)]
        ]
        if sx < 0.0:
            p_bd = [p_bd[1], p_bd[0], p_bd[3], p_bd[2]]
        _add_tiled_mesh_panel(
            bm_det, uv_det, p_bd[0], p_bd[1], p_bd[2], p_bd[3],
            n_u=3, n_v=2, thickness=0.005, uv_tile=(2, 0),
        )

        # Flush recessed brushed-aluminum endurance quick-fill dry-break fuel cap on C-pillar sail (z=-0.82, y=0.888)
        fz_cap = -0.820
        fy_cap = 0.888
        fx_abs = _eval_side_x(fz_cap, fy_cap, sx=sx, bvh=bvh, include_recess=False)
        fx_cap = sx * clamp(fx_abs, 0.72, 0.86)
        cap_dir = Vector((sx * 0.76, 0.62, -0.18)).normalized()
        _add_lathe(
            bm_det, uv_det, (fx_cap - cap_dir.x * 0.014, fy_cap - cap_dir.y * 0.014, fz_cap - cap_dir.z * 0.014),
            cap_dir,
            [
                (0.000, 0.050, (1, 0)),
                (0.016, 0.051, (1, 0)),
                (0.015, 0.041, (1, 0)),
                (0.005, 0.040, (0, 3)),
            ],
            n_seg=24,
        )
        _add_lathe(
            bm_chr, uv_chr, (fx_cap - cap_dir.x * 0.010, fy_cap - cap_dir.y * 0.010, fz_cap - cap_dir.z * 0.010),
            cap_dir,
            [
                (0.000, 0.037, (3, 0)),
                (0.013, 0.036, (3, 0)),
                (0.012, 0.022, (0, 1)),
                (0.016, 0.018, (0, 1)),
                (0.017, 0.006, (3, 0)),
            ],
            n_seg=24,
        )


# =============================================================================
# 3. V3 FILMREFERENZ 24H ENDURANCE LIGHTING SYSTEM (DEEP PARABOLIC CUPS &
#    MULTI-LAYERED OPTICAL BLADE HEADLIGHTS)
# =============================================================================

def _add_rect_projector_shroud(bm, uv_layer, origin, fwd_dir, up_hint, w, h, depth, wall=0.0045, uv_tile=(3, 0)):
    """Build a lean sculpted open-front rectangular metallic LED projector shroud (32 verts!).
    Catches razor-sharp studio highlights inside swept GT3 blade headlights."""
    orig = Vector(origin)
    t_v = Vector(fwd_dir).normalized()
    u_hint = Vector(up_hint)
    v_v = (u_hint - t_v * u_hint.dot(t_v)).normalized()
    u_v = t_v.cross(v_v).normalized()

    hw, hh = w * 0.5, h * 0.5
    iw, ih = max(0.002, hw - wall), max(0.002, hh - wall)
    # 4 rings: rear outer -> front outer chamfer -> front inner lip -> recessed inner throat
    specs = [
        (-depth * 0.65, hw * 0.96, hh * 0.96),
        ( depth * 0.35, hw,        hh       ),
        ( depth * 0.38, iw,        ih       ),
        (-depth * 0.45, iw * 0.92, ih * 0.92),
    ]
    rings = []
    for (dz, rx, ry) in specs:
        c = orig + t_v * dz
        # Slight aggressive GT3 trapezoidal taper (narrower top)
        ring = [
            tuple(c - u_v * rx         - v_v * ry),
            tuple(c + u_v * rx         - v_v * ry),
            tuple(c + u_v * (rx * 0.92) + v_v * ry),
            tuple(c - u_v * (rx * 0.92) + v_v * ry),
        ]
        rings.append(ring)
    col, row = uv_tile
    return add_loft(bm, uv_layer, rings, uv_fn=_tile_uv_fn(col, row), cap_start=False, cap_end=False, smooth=False)


def _build_endurance_headlights(bm_cb, uv_cb, bm_det, uv_det, bm_chr, uv_chr, bm_sw, uv_sw, bvh):
    """Build V4 Filmreferenz 24h endurance lighting matching ref_05_closeup_nose.png & ref_01_front34_81.png:
    - Lower corner 7+4 LED pods: flush-contoured satin-carbon duct housing (ZERO blocky corners!),
      layered dark beveled outer collars, gleaming mirror-chrome parabolic reflector bowls, prominent
      bright crystal-white convex LED lens domes (Scheinwerfer), and crisp brushed-silver rounded-square
      outer trim frame on the inner 2x2 quad pod!
    - Upper razor-pointed blade headlights: sleek dark stepped interior matching body.py's pointed almond
      cutout, prominent unmistakable bright white glowing curved J/L-shaped fiber-optic LED DRL blade
      hugging the full lower-outer curve (>= 4mm clearance below Scheinwerferglas!), crisp dual optical
      projectors in glossy dark smoked shrouds + brushed-silver bezels + bright inner optic cores, and
      6 gleaming angled metallic internal cooling fins stepping smoothly back into the rear spear tip!
    Returns 4 world-space [x, y, z, radius] headlamp coordinates matching lichter.front."""

    for sx in (1.0, -1.0):
        # --- 3a. Lower Front Endurance Corner LED Pods (V4 Flush Contoured Carbon Duct + Crisp 7+4 Optics!) ---
        # Strictly recessed flush inside body.py's swept bumper cutout (ZERO blocky sticking-out corners!)
        pod_corners = [
            (0.498, 0.162),  # Bottom-inner (hugging sleek diagonal painted fang!)
            (0.866, 0.162),  # Bottom-outer (cleanly above splitter & canards)
            (0.846, 0.390),  # Top-outer (swept sleekly inward following front bumper corner!)
            (0.542, 0.418),  # Top-inner (angled inward along painted fang!)
        ]
        # Flush recessed satin-carbon outer duct tunnel (starts at z_off=-0.003 inside cut rim!)
        h_rings = []
        for (z_off, sc) in [(-0.003, 0.998), (-0.011, 0.988), (-0.026, 0.968), (-0.036, 0.955)]:
            ring = []
            for (px, py) in pod_corners:
                cx_p = 0.690 + (px - 0.690) * sc
                cy_p = 0.285 + (py - 0.285) * sc
                zf = _eval_nose_z(cx_p, cy_p, bvh=bvh)
                ring.append((sx * cx_p, cy_p, zf + z_off))
            if sx < 0.0:
                ring = list(reversed(ring))
            h_rings.append(ring)
        _add_carbon_loft(
            bm_cb, uv_cb, h_rings, tile_period=0.12, uv_tile=(0, 0),
            cap_start=False, cap_end=True, smooth=True,
        )

        # Dark satin-charcoal recessed inner carrier plate sitting cleanly at -2.2 cm
        bp_pts = [
            (sx * 0.504, 0.166, _eval_nose_z(0.504, 0.166, bvh=bvh) - 0.022),
            (sx * 0.860, 0.166, _eval_nose_z(0.860, 0.166, bvh=bvh) - 0.022),
            (sx * 0.840, 0.386, _eval_nose_z(0.840, 0.386, bvh=bvh) - 0.022),
            (sx * 0.546, 0.412, _eval_nose_z(0.546, 0.412, bvh=bvh) - 0.022),
        ]
        if sx < 0.0:
            bp_pts = [bp_pts[1], bp_pts[0], bp_pts[3], bp_pts[2]]
        _add_tiled_mesh_panel(
            bm_det, uv_det, bp_pts[0], bp_pts[1], bp_pts[2], bp_pts[3],
            n_u=1, n_v=1, thickness=0.010, uv_tile=(1, 0),
        )
        # Subtle recessed vertical divider step strictly tucked onto the dark carrier plate (-2.3cm)
        step_pts = [
            (sx * 0.656, 0.178, _eval_nose_z(0.656, 0.178, bvh=bvh) - 0.023),
            (sx * 0.662, 0.376, _eval_nose_z(0.662, 0.376, bvh=bvh) - 0.023),
        ]
        _add_chamfered_ribbon(
            bm_det, uv_det, step_pts, up_hints=(0.0, 0.0, 1.0),
            half_w=0.0032, half_h=0.0036, bevel=0.0010, uv_tile=(1, 0),
        )

        # LED forward beam aim direction (points cleanly down track with subtle 9 deg outward cant)
        led_dir = Vector((sx * 0.16, 0.02, 0.987)).normalized()

        # (A) Outer Vertical 7-LED Hexagonal Honeycomb Cluster (2-3-2) — UNIFIED DARK-COLLAR + PARABOLIC BOWLS!
        hex_cx, hex_cy = 0.742, 0.284
        pitch = 0.0445
        dx_hex = pitch * math.cos(math.radians(30.0))  # 0.0385 m
        dy_hex = pitch * 0.5                           # 0.0223 m
        hex_offsets = [
            ( dx_hex,  dy_hex),
            ( dx_hex, -dy_hex),
            ( 0.0,     pitch),
            ( 0.0,     0.0),
            ( 0.0,    -pitch),
            (-dx_hex,  dy_hex),
            (-dx_hex, -dy_hex),
        ]
        for (ox, oy) in hex_offsets:
            lx_abs = hex_cx + ox
            ly = hex_cy + oy
            lz = _eval_nose_z(lx_abs, ly, bvh=bvh) - 0.016
            l_orig = (sx * lx_abs, ly, lz)
            # Unified dark outer collar + brushed metallic lip + concave mirror-chrome parabolic bowl (lean 12-seg!)
            _add_lathe(
                bm_chr, uv_chr, l_orig, led_dir,
                [
                    (-0.006, 0.0216, (1, 0)),  # Dark beveled outer shroud collar
                    ( 0.0052, 0.0214, (1, 0)), # Crisp dark perimeter ring
                    ( 0.0066, 0.0196, (3, 0)), # Chamfered brushed-silver front lip
                    ( 0.0005, 0.0160, (0, 1)), # Concave parabolic mirror dish
                    (-0.0065, 0.0114, (0, 1)), # Parabolic focal throat hugging LED dome!
                ],
                n_seg=12, cap_start=False, cap_end=False,
            )
            # Prominent bright crystal-white convex LED optical lens dome (Scheinwerfer, tile (0,2))
            _add_led_lens_lathe(
                bm_sw, uv_sw, l_orig, led_dir,
                [
                    (-0.0062, 0.0122),
                    (-0.0012, 0.0114),
                    ( 0.0022, 0.0086),
                ],
                n_seg=10, uv_tile=(0, 2),
            )

        # (B) Inner 2x2 Quad Endurance Pod (q_cx=0.592, q_cy=0.244 — matches ref_05_closeup_nose!)
        q_cx, q_cy = 0.592, 0.244
        q_cz = _eval_nose_z(q_cx, q_cy, bvh=bvh) - 0.017
        q_hw = 0.0465
        q_ch = 0.0125
        quad_bezel_2d = [
            (-q_hw + q_ch, -q_hw),
            ( q_hw - q_ch, -q_hw),
            ( q_hw,        -q_hw + q_ch),
            ( q_hw,         q_hw - q_ch),
            ( q_hw - q_ch,  q_hw),
            (-q_hw + q_ch,  q_hw),
            (-q_hw,         q_hw - q_ch),
            (-q_hw,        -q_hw + q_ch),
        ]
        u_q = Vector((sx * 0.93, 0.0, -0.36)).normalized()
        v_q = Vector((0.0, 1.0, 0.0))
        q_center_v = Vector((sx * q_cx, q_cy, q_cz + 0.004))
        q_bezel_pts = [
            tuple(q_center_v + u_q * bx + v_q * by)
            for (bx, by) in quad_bezel_2d
        ]
        # Clean prominent brushed-silver rounded-square outer trim frame (CHROME_Teile, tile (3,0))
        _add_chamfered_ribbon(
            bm_chr, uv_chr, q_bezel_pts, up_hints=led_dir,
            half_w=0.0048, half_h=0.0074, bevel=0.0016, uv_tile=(3, 0), closed=True,
        )
        # 4 gleaming unified dark-collar + parabolic chrome reflector bowls + crystal-white LED domes!
        q_pitch = 0.0390
        for ix_q in (-0.5, 0.5):
            for iy_q in (-0.5, 0.5):
                ql_pos = q_center_v + u_q * (ix_q * q_pitch) + v_q * (iy_q * q_pitch) - led_dir * 0.002
                _add_lathe(
                    bm_chr, uv_chr, tuple(ql_pos), led_dir,
                    [
                        (-0.006, 0.0180, (1, 0)),
                        ( 0.0044, 0.0178, (1, 0)),
                        ( 0.0056, 0.0160, (3, 0)),
                        ( 0.0005, 0.0132, (0, 1)),
                        (-0.0062, 0.0098, (0, 1)),
                    ],
                    n_seg=12, cap_start=False, cap_end=False,
                )
                _add_led_lens_lathe(
                    bm_sw, uv_sw, tuple(ql_pos), led_dir,
                    [
                        (-0.0058, 0.0108),
                        (-0.0012, 0.0100),
                        ( 0.0020, 0.0076),
                    ],
                    n_seg=10, uv_tile=(0, 2),
                )

        # --- 3b. Upper Razor-Pointed Swept-Back Blade Headlights — V4.1 FILMREFERENZ OPTICS! ---
        # Strictly aligned inside body.py V4.1 razor-pointed almond spear [(0.456,2.054)..(0.892,1.488)]
        # (1) Deep stepped glossy-black internal optical floor & angled optical bulkhead (lean!)
        terrace_specs = [
            (0.610, 1.908, 0.080, 0.008, 0.115, 0.044, -32.0),
            (0.700, 1.788, 0.088, 0.010, 0.125, 0.040, -28.0),
            (0.788, 1.656, 0.074, 0.010, 0.125, 0.036, -22.0),
        ]
        for (tx, tz, tw, th, tl, tdrop, tyaw) in terrace_specs:
            ty = _eval_deck_y(tx, tz, bvh=bvh, include_hood_duct=False) - tdrop
            _add_uv_box(
                bm_det, uv_det, (sx * tx, ty, tz), (tw, th, tl),
                rot_euler=(math.radians(10.0), sx * math.radians(tyaw), 0.0),
                uv_tile=(1, 0),
            )

        # (2) Dual Sleek Circular/Conical Dark Smoked Optical Projectors + Crisp Mirror-Chrome Ring Bezels!
        #     (Replaces bulky light-grey rectangular boxes with crisp REF-accurate dark GT3 projector pods!)
        proj_dir = Vector((sx * 0.15, -0.04, 0.988)).normalized()
        for (px, pz, pr) in [
            (0.628, 1.880, 0.0135),  # Forward low-beam projector
            (0.728, 1.748, 0.0150),  # Rear main high-beam projector
        ]:
            py = _eval_deck_y(px, pz, bvh=bvh, include_hood_duct=False) - 0.028
            p_orig = (sx * px, py, pz)
            # Sleek tapered glossy-dark smoked projector housing cone + thin mirror-chrome optical rim!
            _add_lathe(
                bm_det, uv_det, p_orig, proj_dir,
                [
                    (-0.022, pr * 1.48, (1, 0)),
                    ( 0.002, pr * 1.38, (1, 0)),
                    ( 0.010, pr * 1.18, (1, 0)),
                    ( 0.004, pr * 0.96, (0, 3)),
                ],
                n_seg=14, cap_start=False, cap_end=False,
            )
            # Razor-crisp thin mirror-chrome circular optical lens collar catching studio glint!
            _add_lathe(
                bm_chr, uv_chr, p_orig, proj_dir,
                [
                    ( 0.006, pr * 1.16, (3, 0)),
                    ( 0.011, pr * 1.12, (0, 1)),
                    ( 0.011, pr * 0.98, (0, 1)),
                    ( 0.005, pr * 0.94, (3, 0)),
                ],
                n_seg=14, cap_start=False, cap_end=False,
            )
            # Dark smoked optical glass collar + crisp bright-white optical inner projector lens core!
            _add_lathe(
                bm_det, uv_det, p_orig, proj_dir,
                [
                    (0.002, pr * 0.95, (0, 3)),
                    (0.009, pr * 0.92, (1, 0)),
                    (0.012, pr * 0.66, (0, 3)),
                ],
                n_seg=12, cap_start=False, cap_end=False,
            )
            _add_led_lens_lathe(
                bm_sw, uv_sw, p_orig, proj_dir,
                [
                    (0.0095, pr * 0.64),
                    (0.0130, pr * 0.54),
                    (0.0150, pr * 0.34),
                ],
                n_seg=10, uv_tile=(0, 2),
            )

        # (3) 5 Gleaming Angled Metallic Internal Cooling Fins stepping gracefully back into the rear spear tip!
        for (fx, fz, flen, fdrop) in [
            (0.766, 1.766, 0.036, 0.015),
            (0.790, 1.716, 0.036, 0.014),
            (0.812, 1.666, 0.034, 0.013),
            (0.832, 1.616, 0.030, 0.012),
            (0.850, 1.568, 0.024, 0.011),
        ]:
            fy = _eval_deck_y(fx, fz, bvh=bvh, include_hood_duct=False) - fdrop - 0.006 * smoothstep(0.78, 0.87, fx)
            _add_uv_box(
                bm_chr, uv_chr, (sx * fx, fy, fz), (0.0038, 0.014, flen),
                rot_euler=(math.radians(12.0), sx * math.radians(-26.0), sx * math.radians(-16.0)),
                uv_tile=(3, 0),
            )

        # (4) PROMINENT BRIGHT WHITE GLOWING CURVED J/L-SHAPED LED DRL FIBER-OPTIC BLADE!
        # Positioned cleanly 12mm inboard of the crisp dark rubber gasket & ~11mm below Scheinwerferglas
        # so the glowing white fiber-optic blade stands out sharply against the dark smoked housing!
        drl_xz = [
            (0.542, 1.964),  # Clean inner J-hook return inside dark pocket (separated cleanly from gasket!)
            (0.494, 2.022),  # Crisp pointed inner nose knee inside dark pocket!
            (0.596, 1.982),  # Smooth sweeping lower-front convex almond curve
            (0.702, 1.914),  # Mid-front almond sweep
            (0.786, 1.812),  # Outer-mid sweeping fender arc
            (0.840, 1.676),  # Slender swept-back outer blade
            (0.868, 1.536),  # Long razor-sharp outer trailing DRL spear tip!
        ]
        drl_pts = [
            (
                sx * dx,
                _eval_deck_y(dx, dz, bvh=bvh, include_hood_duct=False)
                - 0.0115
                - 0.0065 * smoothstep(0.74, 0.87, dx),
                dz,
            )
            for (dx, dz) in drl_xz
        ]
        # Gleaming chrome parabolic backing channel directly underneath the bright white DRL blade
        drl_tray_pts = [(p[0], p[1] - 0.0040, p[2]) for p in drl_pts]
        _add_chamfered_ribbon(
            bm_chr, uv_chr, drl_tray_pts, up_hints=(0.0, 1.0, 0.0),
            half_w=[0.0034, 0.0048, 0.0064, 0.0068, 0.0064, 0.0048, 0.0032],
            half_h=0.0028, bevel=0.0008, uv_tile=(0, 1),
        )
        # Unmistakable glowing crystal-white curved J/L-shaped fiber-optic LED DRL blade (Scheinwerfer, tile (0,2))
        _add_chamfered_ribbon(
            bm_sw, uv_sw, drl_pts, up_hints=(0.0, 1.0, 0.0),
            half_w=[0.0028, 0.0040, 0.0054, 0.0060, 0.0054, 0.0040, 0.0026],
            half_h=[0.0034, 0.0044, 0.0048, 0.0050, 0.0046, 0.0038, 0.0028],
            bevel=0.0012, uv_tile=(0, 2),
        )

    # Exact 4 world-space [x, y, z, radius] front headlamp coordinates matching lichter.front
    headlamps_list = [
        [ 0.720, 0.590, 1.775, 0.100],
        [-0.720, 0.590, 1.775, 0.100],
        [ 0.680, 0.290, 1.970, 0.080],
        [-0.680, 0.290, 1.970, 0.080],
    ]
    return headlamps_list


# =============================================================================
# 4. 5.5L FLAT-PLANE V8 MID-ENGINE BAY & FASTBACK HEAT-EXTRACTION LOUVERS
# =============================================================================

def _build_v8_engine_bay_and_louvers(bm_cb, uv_cb, bm_det, uv_det, bm_chr, uv_chr, bvh):
    """Build the 5.5L flat-plane V8 visible right through the tapered V-shaped rear glass
    hatch (cast-alloy plenum, 8 gleaming curved intake runners, crinkle-red cam covers,
    carbon cold-air box & rear X-brace struts) plus longitudinal fastback louver vents."""

    # --- 4a. Engine Bay Floor & Bulkhead Shadow Pan (prevents seeing road through hatch!) ---
    _add_uv_box(
        bm_det, uv_det, (0.0, 0.640, -1.110), (0.86, 0.024, 1.04),
        uv_tile=(0, 3),
    )
    # Forward cabin firewall bulkhead behind seats
    _add_uv_box(
        bm_det, uv_det, (0.0, 0.835, -0.590), (0.88, 0.40, 0.032),
        rot_euler=(math.radians(10.0), 0.0, 0.0), uv_tile=(1, 3),
    )

    # --- 4b. Sculpted Cast-Alloy Central V8 Intake Plenum (slopes cleanly under hatch glass!) ---
    # Hatch glass spine drops from y=1.098 at z=-0.82 to y=0.936 at z=-1.62 -> keep V8 <= y_glass - 0.08 m!
    plenum_zs = np.linspace(-0.78, -1.44, 7)
    plenum_rings = []
    for z in plenum_zs:
        zf = float(z)
        t = (zf - (-0.78)) / (-1.44 - (-0.78))  # 0 front -> 1 rear
        y_top = 0.905 - 0.068 * t
        y_bot_p = 0.780 - 0.045 * t
        w_top = 0.118 - 0.022 * t
        w_mid = 0.135 - 0.024 * t
        ring = [
            (-w_top * 0.85, y_bot_p,        zf),
            ( w_top * 0.85, y_bot_p,        zf),
            ( w_mid,        y_bot_p + 0.045, zf),
            ( w_top,        y_top - 0.012,  zf),
            ( 0.045,        y_top + 0.006,  zf),
            (-0.045,        y_top + 0.006,  zf),
            (-w_top,        y_top - 0.012,  zf),
            (-w_mid,        y_bot_p + 0.045, zf),
        ]
        plenum_rings.append(ring)
    add_loft(bm_det, uv_det, plenum_rings, uv_fn=_tile_uv_fn(2, 1), cap_start=True, cap_end=True, smooth=True)

    # Sculpted cast-alloy longitudinal center plenum crest rib
    _add_uv_bevel_box(
        bm_chr, uv_chr, (0.0, 0.880, -1.110), (0.056, 0.016, 0.62),
        rot_euler=(math.radians(5.8), 0.0, 0.0), uv_tile=(2, 1), bevel_w=0.004,
    )

    # --- 4c. 8 Gleaming Curved Metallic Intake Runner Ribs (4 per bank, lean 8-seg under spine!) ---
    runner_zs = (-0.870, -1.030, -1.190, -1.350)
    for sx in (1.0, -1.0):
        for rz in runner_zs:
            t = (rz - (-0.78)) / (-1.44 - (-0.78))
            y_crest = 0.902 - 0.066 * t
            pts_r = [
                (sx * 0.032, y_crest + 0.006, rz),
                (sx * 0.115, y_crest + 0.010, rz),
                (sx * 0.195, y_crest - 0.022, rz),
                (sx * 0.238, y_crest - 0.082, rz),
            ]
            add_tube(
                bm_chr, uv_chr, pts_r,
                radius=[0.017, 0.019, 0.017, 0.015],
                n_seg=8, cap_start=True, cap_end=True, uv_fn=_tile_uv_fn(2, 1),
            )
            _add_uv_box(
                bm_chr, uv_chr, (sx * 0.145, y_crest + 0.002, rz), (0.022, 0.044, 0.044),
                rot_euler=(0.0, 0.0, sx * math.radians(-18.0)), uv_tile=(3, 0),
            )

        # Billet aluminum fuel rail running along each bank
        rail_pts = [
            (sx * 0.195, 0.875, -0.820),
            (sx * 0.195, 0.815, -1.410),
        ]
        add_tube(bm_chr, uv_chr, rail_pts, 0.0085, n_seg=8, uv_fn=_tile_uv_fn(3, 0))

        # --- 4d. Twin Crinkle-Red DOHC Cam Covers (tile (3,1)) + 4 Ignition Coils per bank ---
        _add_uv_bevel_box(
            bm_det, uv_det, (sx * 0.275, 0.780, -1.115), (0.115, 0.068, 0.650),
            rot_euler=(math.radians(5.5), 0.0, sx * math.radians(-30.0)),
            uv_tile=(3, 1), bevel_w=0.008, segs=1,
        )
        # Raised twin DOHC cam-lobe ridges along each red valve cover
        for dx_r in (-0.024, 0.024):
            _add_uv_box(
                bm_det, uv_det, (sx * (0.275 + dx_r), 0.812 - dx_r * 0.45, -1.115),
                (0.032, 0.020, 0.610),
                rot_euler=(math.radians(5.5), 0.0, sx * math.radians(-30.0)),
                uv_tile=(3, 1),
            )
        # 4 matte-black coil-on-plug ignition packs per bank
        for rz in runner_zs:
            t = (rz - (-0.78)) / (-1.44 - (-0.78))
            y_coil = 0.838 - 0.056 * t
            _add_uv_box(
                bm_det, uv_det, (sx * 0.272, y_coil, rz), (0.036, 0.024, 0.044),
                rot_euler=(math.radians(5.5), 0.0, sx * math.radians(-30.0)),
                uv_tile=(1, 0),
            )

    # Billet aluminum oil filler cap on left (+X) forward cam cover
    _add_lathe(
        bm_chr, uv_chr, (0.265, 0.845, -0.825), (0.42, 0.90, 0.08),
        [(0.0, 0.022, (3, 0)), (0.014, 0.022, (3, 0)), (0.018, 0.018, (0, 1))],
        n_seg=14,
    )

    # --- 4e. Carbon Cold-Air Intake Box, Twin Snorkels & Structural Silver X-Brace Visible Through Twin Glass ---
    _add_uv_bevel_box(
        bm_cb, uv_cb, (0.0, 0.890, -0.740), (0.370, 0.095, 0.155),
        rot_euler=(math.radians(8.0), 0.0, 0.0), uv_tile=(0, 0), bevel_w=0.010,
    )
    for sx in (1.0, -1.0):
        # Twin rear-swept carbon intake ducts feeding the airbox
        add_tube(
            bm_cb, uv_cb,
            [(sx * 0.16, 0.895, -0.75), (sx * 0.27, 0.875, -0.80), (sx * 0.34, 0.825, -0.88)],
            radius=[0.030, 0.028, 0.024], n_seg=10, uv_fn=_tile_uv_fn(0, 0),
        )
        # Gleaming structural diagonal X-brace / V-brace aluminum struts clearly visible under twin glass panes!
        add_tube(
            bm_chr, uv_chr,
            [(sx * 0.355, 0.932, -0.815), (sx * 0.195, 0.862, -1.495)],
            radius=0.012, n_seg=8, uv_fn=_tile_uv_fn(3, 0),
        )
        add_tube(
            bm_chr, uv_chr,
            [(sx * 0.185, 0.925, -0.835), (sx * 0.335, 0.868, -1.355)],
            radius=0.010, n_seg=8, uv_fn=_tile_uv_fn(3, 0),
        )
        # Transverse aluminum shock-tower cross-rib visible cleanly across each side window!
        add_tube(
            bm_chr, uv_chr,
            [(sx * 0.180, 0.900, -1.125), (sx * 0.365, 0.892, -1.125)],
            radius=0.0095, n_seg=8, uv_fn=_tile_uv_fn(3, 0),
        )
        _add_uv_box(
            bm_chr, uv_chr, (sx * 0.195, 0.862, -1.500), (0.034, 0.022, 0.038),
            uv_tile=(3, 0),
        )

    # Rear transaxle cross-strut bar connecting left & right engine bay towers
    add_tube(
        bm_chr, uv_chr,
        [(-0.24, 0.862, -1.495), (0.0, 0.876, -1.515), (0.24, 0.862, -1.495)],
        radius=0.011, n_seg=8, uv_fn=_tile_uv_fn(3, 0),
    )

    # --- 4f. V4 PENTAGONAL SHIELD-SHAPED Vulture V8 ENGINE BAY HATCH BEZEL + CENTRAL LOUVERED SPINE! ---
    # Matches ortho_top.png & ref_03_high_rear34_81.png 1:1 (ZERO external ladders on yellow rear fenders!):
    #   1) Sculpted beveled dark-carbon pentagonal outer bezel frame tapering to crisp V-point at z=-1.785
    #   2) Solid beveled woven-carbon triangular V-cap filling the sharp rear point (z=-1.535..-1.785)
    #   3) Twin longitudinal carbon spine rails flanking 8 sculpted dark-carbon + cast-alloy central louver ribs!
    pent_outer_xz = [
        ( 0.000, -1.785),  # 0: Razor-sharp pentagonal V-point apex poking cleanly into rear deck!
        ( 0.258, -1.565),  # 1: Rear-left sharp V-bevel
        ( 0.415, -1.365),  # 2: Mid-rear angular pentagon shoulder
        ( 0.460, -0.920),  # 3: Widest forward side bezel rail
        ( 0.448, -0.718),  # 4: Front-left outer corner
        ( 0.168, -0.742),  # 5: Front-left inner corner framing yellow center tongue
        ( 0.000, -0.772),  # 6: Front-center indentation
        (-0.168, -0.742),  # 7: Front-right inner corner
        (-0.448, -0.718),  # 8: Front-right outer corner
        (-0.460, -0.920),  # 9: Widest forward right rail
        (-0.415, -1.365),  # 10: Mid-rear right angular shoulder
        (-0.258, -1.565),  # 11: Rear-right sharp V-bevel
    ]
    pent_inner_xz = [
        ( 0.000, -1.665),
        ( 0.212, -1.515),
        ( 0.352, -1.350),
        ( 0.402, -0.920),
        ( 0.394, -0.778),
        ( 0.164, -0.790),
        ( 0.000, -0.812),
        (-0.164, -0.790),
        (-0.394, -0.778),
        (-0.402, -0.920),
        (-0.352, -1.350),
        (-0.212, -1.515),
    ]
    # Lean crisp beveled pentagonal dark-carbon surround ring (16 well-placed stations x 4 rings -> deep dark carbon, lean budget!)
    po_pts = pent_outer_xz
    pi_pts = pent_inner_xz
    pm_pts = [(0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1])) for (a, b) in zip(po_pts, pi_pts)]

    # Angle crest cleanly inward so overhead softbox never washes the frame flat grey!
    bz_rings = []
    for (pts_l, dy_o) in (
        (po_pts, -0.0025),
        (pm_pts,  0.0038),
        (pi_pts, -0.0010),
        (pi_pts, -0.0160),
    ):
        bz_rings.append([
            (px, _eval_deck_y(abs(px), pz, bvh=bvh, include_hood_duct=False) + dy_o, pz)
            for (px, pz) in pts_l
        ])
    _add_carbon_loft(
        bm_cb, uv_cb, bz_rings, tile_period=0.14, uv_tile=(0, 0),
        cap_start=False, cap_end=False, smooth=True,
    )

    # Solid beveled woven-carbon triangular V-cap filling the sharp rear apex behind the windows (z=-1.525..-1.780)!
    vcap_zs = np.linspace(-1.775, -1.525, 4)
    vcap_top, vcap_bot = [], []
    for vz in vcap_zs:
        zf = float(vz)
        t_v = clamp((zf - (-1.775)) / (-1.525 - (-1.775)), 0.0, 1.0)
        hw_v = 0.006 + 0.228 * t_v
        row_t, row_b = [], []
        for u_c in (-1.0, 0.0, 1.0):
            px = u_c * hw_v
            yd = _eval_deck_y(abs(px), zf, bvh=bvh, include_hood_duct=False)
            row_t.append((px, yd + 0.0028 - 0.0020 * (u_c * u_c), zf))
            row_b.append((px, yd - 0.0100, zf))
        vcap_top.append(row_t)
        vcap_bot.append(row_b)
    add_grid_patch(bm_cb, uv_cb, vcap_top, uv_fn=lambda r, c, nr, nc: tile_uv(0, 0, c / 2.0, r / 3.0), smooth=True, flip=False)
    add_grid_patch(bm_cb, uv_cb, vcap_bot, uv_fn=lambda r, c, nr, nc: tile_uv(0, 0, c / 2.0, r / 3.0), smooth=True, flip=True)

    # Twin longitudinal beveled carbon divider rails framing the central louvered spine (separating left/right glass!)
    spine_hw_pts = [
        (-1.545, 0.136),
        (-1.350, 0.152),
        (-1.050, 0.164),
        (-0.780, 0.172),
    ]
    for sx in (1.0, -1.0):
        rail_pts = []
        for zr in np.linspace(-0.775, -1.545, 6):
            zf = float(zr)
            xr = hermite(spine_hw_pts, zf)
            yr = _eval_deck_y(xr, zf, bvh=bvh, include_hood_duct=False) + 0.0015
            rail_pts.append((sx * xr, yr, zf))
        _add_chamfered_ribbon(
            bm_cb, uv_cb, rail_pts, up_hints=(0.0, 1.0, 0.0),
            half_w=0.012, half_h=0.0080, bevel=0.0022, uv_tile=(0, 0),
        )

    # Dark recessed structural backing channel under the central louvered spine (deep shadow between ribs!)
    sp_back_top = []
    for zb in np.linspace(-1.530, -0.790, 5):
        zf = float(zb)
        hw_b = hermite(spine_hw_pts, zf) - 0.006
        sp_back_top.append([
            (u_b * hw_b, _eval_deck_y(abs(u_b * hw_b), zf, bvh=bvh, include_hood_duct=False) - 0.034, zf)
            for u_b in (-1.0, 0.0, 1.0)
        ])
    add_grid_patch(bm_det, uv_det, sp_back_top, uv_fn=lambda r, c, nr, nc: tile_uv(0, 3, c / 2.0, r / 4.0), smooth=False, flip=False)

    # 8 Sculpted Recessed Horizontal Heat-Extractor Louver Ribs Down the Central Spine (crisp high-contrast slots!)
    n_ribs = 8
    for k in range(n_ribs):
        tk = k / float(n_ribs - 1)
        zk = -0.835 + tk * (-1.495 - (-0.835))
        hw_k = hermite(spine_hw_pts, zk) - 0.008
        xs_r = np.linspace(-hw_k, hw_k, 5)
        cb_rings = []
        met_rings = []
        for x in xs_r:
            xf = float(x)
            u = abs(xf) / max(0.04, hw_k)
            yd = _eval_deck_y(abs(xf), zk, bvh=bvh, include_hood_duct=False)
            y_c = yd - 0.008 - 0.005 * (u * u)
            z_c = zk - 0.008 * (u * u)
            # Dark carbon angled heat-extractor louver body (tilted rearward -26 deg -> crisp deep dark slots!)
            cb_rings.append([
                (xf, y_c - 0.011, z_c + 0.016),
                (xf, y_c - 0.005, z_c + 0.019),
                (xf, y_c + 0.005, z_c - 0.013),
                (xf, y_c + 0.000, z_c - 0.017),
            ])
            # Sleek slimmer cast-alloy/silver leading-crest highlight rib!
            met_rings.append([
                (xf, y_c + 0.001, z_c - 0.004),
                (xf, y_c + 0.0058, z_c - 0.007),
                (xf, y_c + 0.0062, z_c - 0.013),
                (xf, y_c + 0.0018, z_c - 0.015),
            ])
        _add_carbon_loft(bm_cb, uv_cb, cb_rings, tile_period=0.14, uv_tile=(0, 0), cap_start=True, cap_end=True, smooth=True)
        add_loft(bm_chr, uv_chr, met_rings, uv_fn=_tile_uv_fn(2, 1), cap_start=True, cap_end=True, smooth=True)

    # Slim central longitudinal matte-black spine bar tying all 8 heat-extractor ribs cleanly together
    c_spine_pts = [
        (0.0, _eval_deck_y(0.0, float(zc), bvh=bvh, include_hood_duct=False) - 0.004, float(zc))
        for zc in np.linspace(-0.790, -1.535, 6)
    ]
    _add_chamfered_ribbon(
        bm_det, uv_det, c_spine_pts, up_hints=(0.0, 1.0, 0.0),
        half_w=0.0065, half_h=0.0060, bevel=0.0015, uv_tile=(1, 0),
    )


# =============================================================================
# 5. V4.1 WRAP-AROUND SIDE-VISIBLE TWIN-CHEVRON TAILLIGHTS, REAR VENTS & RAIN LIGHT
# =============================================================================

def _build_rear_chevrons_and_fascia(bm_cb, uv_cb, bm_det, uv_det, bm_chr, uv_chr, bm_rl, uv_rl, bvh, anchors=None):
    """Build V4.1 Filmreferenz wrap-around side-visible quad interlocking ruby-crimson LED twin-chevron
    taillights matching ref_07_closeup_rear.png, ref_02_rear34_81.png & ortho_side.png:
    - ZERO protruding black outer polygon line (body.py's Unterboden seals the exact wrap-around cavity!)
    - Razor-sharp crisp mitered interlocking ruby LED twin chevrons (Ruecklichter, >= 20mm behind smoked Glas!)
    - Outer chevron wraps seamlessly around rear quarter corner + sleek glowing ruby side-marker blade
      extending forward along the tapered side flank to z=-1.91 (clearly visible from pure side view!)
    - Deep dark stepped smoked optical prism blades + ultra-slim dark-chrome precision accents."""

    eval_tl = (anchors or {}).get("eval_taillight_pt")

    def _tl_pt_nrm(sx, s_u, tv, depth=-0.024):
        if eval_tl is not None:
            return eval_tl(sx, s_u, tv, depth=depth)
        ax = 0.305 + (0.875 - 0.305) * clamp(s_u / 0.72, 0.0, 1.0)
        yb = 0.638 + 0.110 * smoothstep(0.62, 1.00, s_u)
        yt = 0.744 + 0.020 * math.sin(math.pi * clamp(s_u, 0.0, 1.0))
        py = yb + (yt - yb) * tv
        pz = _eval_tail_z(sx * ax, py, bvh=bvh) - depth
        return (sx * ax, py, pz), (sx * 0.25, 0.0, -0.96)

    for sx in (1.0, -1.0):
        # --- 5a. TWO Razor-Sharp Mitered 3D Interlocking Ruby-Crimson LED Chevrons (`>` `>`) ---
        # Follows the continuous curved bvh_ref rear corner smoothly (ZERO Z-kink, ZERO corner clip!)
        chevron_specs = [
            # Inner razor-sharp ruby chevron: straight lower bar -> crisp arrowhead apex -> sleek upper eyebrow
            (
                [
                    (0.055, 0.145, -0.021),
                    (0.200, 0.145, -0.020),
                    (0.345, 0.145, -0.019),
                    (0.478, 0.545, -0.016),  # Razor-sharp proud 3D arrowhead apex!
                    (0.352, 0.855, -0.020),  # Sleek upper folded tip cleanly inside smooth brow!
                ],
                [0.0056, 0.0062, 0.0068, 0.0062, 0.0046],
                [0.0076, 0.0084, 0.0092, 0.0086, 0.0062],
            ),
            # Outer wrap-around ruby chevron: conforms smoothly around curved rear corner (visible rear + side!)
            (
                [
                    (0.455, 0.148, -0.021),
                    (0.585, 0.152, -0.020),
                    (0.692, 0.160, -0.019),
                    (0.768, 0.365, -0.017),  # Conformal corner waypoint preventing chord shortcut!
                    (0.835, 0.560, -0.015),  # Side-visible sharp corner arrowhead apex (z ~ -2.10)!
                    (0.772, 0.725, -0.017),
                    (0.704, 0.855, -0.020),  # Sleek upper eyebrow wrapping cleanly around corner
                ],
                [0.0056, 0.0062, 0.0066, 0.0064, 0.0060, 0.0052, 0.0044],
                [0.0076, 0.0084, 0.0090, 0.0086, 0.0082, 0.0070, 0.0058],
            ),
        ]
        for (ch_uvs, hw_list, hh_list) in chevron_specs:
            ch_pts, ch_nrms = [], []
            for (su, tv, d_rel) in ch_uvs:
                pt, nrm = _tl_pt_nrm(sx, su, tv, depth=d_rel)
                ch_pts.append(pt)
                ch_nrms.append(nrm)
            _add_chamfered_ribbon(
                bm_rl, uv_rl, ch_pts, up_hints=ch_nrms,
                half_w=hw_list, half_h=hh_list, bevel=0.0022, uv_tile=(2, 2), uv_cross_v=True,
            )

        # --- 5a2. Sleek Side-Visible Wrap-Around Ruby LED Side-Marker Blade (s_u in [0.79..0.95]) ---
        side_blade_uvs = [
            (0.798, 0.45, -0.018),
            (0.855, 0.47, -0.016),
            (0.910, 0.49, -0.014),
            (0.952, 0.50, -0.012),
        ]
        sb_pts, sb_nrms = [], []
        for (su, tv, d_rel) in side_blade_uvs:
            pt, nrm = _tl_pt_nrm(sx, su, tv, depth=d_rel)
            sb_pts.append(pt)
            sb_nrms.append(nrm)
        _add_chamfered_ribbon(
            bm_rl, uv_rl, sb_pts, up_hints=sb_nrms,
            half_w=[0.0044, 0.0038, 0.0028, 0.0018],
            half_h=[0.0052, 0.0044, 0.0032, 0.0020],
            bevel=0.0011, uv_tile=(2, 2), uv_cross_v=True,
        )

        # --- 5b. Deep Dark Recessed Smoked Optical Core Blades Nested Inside Each Chevron Hollow ---
        for (s0, s1) in ((0.08, 0.36), (0.50, 0.75)):
            for (tv_sl, d_sl, hh_sl) in ((0.39, -0.036, 0.010), (0.68, -0.034, 0.011)):
                sl_pts, sl_nrms = [], []
                for ts in (0.0, 0.50, 1.0):
                    su = s0 + (s1 - s0) * ts
                    pt, nrm = _tl_pt_nrm(sx, su, tv_sl, depth=d_sl)
                    sl_pts.append(pt)
                    sl_nrms.append(nrm)
                _add_chamfered_ribbon(
                    bm_det, uv_det, sl_pts, up_hints=sl_nrms,
                    half_w=0.0085, half_h=hh_sl, bevel=0.0018, uv_tile=(1, 0),
                )

        # --- 5b2. Ultra-Slim Refined Dark-Chrome Precision Inner Optical Accents (CHROME_Teile!) ---
        chrome_uv_ribs = [
            [(0.028, 0.16, -0.025), (0.056, 0.52, -0.023), (0.028, 0.85, -0.025)],
            [(0.425, 0.16, -0.025), (0.508, 0.55, -0.022), (0.425, 0.85, -0.025)],
            [(0.055, 0.86, -0.025), (0.340, 0.86, -0.025)],
            [(0.455, 0.86, -0.025), (0.695, 0.86, -0.024), (0.835, 0.73, -0.021)],
        ]
        for rib in chrome_uv_ribs:
            r_pts, r_nrms = [], []
            for (su, tv, d_rel) in rib:
                pt, nrm = _tl_pt_nrm(sx, su, tv, depth=d_rel)
                r_pts.append(pt)
                r_nrms.append(nrm)
            _add_chamfered_ribbon(
                bm_chr, uv_chr, r_pts, up_hints=r_nrms,
                half_w=0.0017, half_h=0.0022, bevel=0.0005, uv_tile=(3, 0),
            )

        # --- 5c. Lower Rear Bumper Horizontal Heat-Extraction Mesh Vent (FLUSH Matte-Black!) ---
        rv_corners = [
            (0.436, 0.419),
            (0.818, 0.420),
            (0.819, 0.516),
            (0.436, 0.515),
        ]
        rv_rings = []
        for (z_off, sc) in [(0.003, 1.002), (0.016, 0.992), (0.052, 0.960)]:
            ring = []
            for (px, py) in rv_corners:
                cx_v = 0.628 + (px - 0.628) * sc
                cy_v = 0.468 + (py - 0.468) * sc
                ring.append((sx * cx_v, cy_v, _eval_tail_z(sx * cx_v, cy_v, bvh=bvh) + z_off))
            if sx > 0.0:
                ring = list(reversed(ring))
            rv_rings.append(ring)
        add_loft(bm_det, uv_det, rv_rings, uv_fn=_tile_uv_fn(1, 0), cap_start=False, cap_end=True, smooth=False)

        p_rv = [
            (sx * 0.440, 0.424, _eval_tail_z(sx * 0.440, 0.424, bvh=bvh) + 0.028),
            (sx * 0.814, 0.425, _eval_tail_z(sx * 0.814, 0.425, bvh=bvh) + 0.028),
            (sx * 0.815, 0.511, _eval_tail_z(sx * 0.815, 0.511, bvh=bvh) + 0.028),
            (sx * 0.440, 0.510, _eval_tail_z(sx * 0.440, 0.510, bvh=bvh) + 0.028),
        ]
        if sx > 0.0:
            p_rv = [p_rv[1], p_rv[0], p_rv[3], p_rv[2]]
        _add_tiled_mesh_panel(
            bm_det, uv_det, p_rv[0], p_rv[1], p_rv[2], p_rv[3],
            n_u=4, n_v=2, thickness=0.008, uv_tile=(2, 0),
        )

    # --- 5d. Recessed Dark Circular Rear Tow/Air-Jack Bezel Below Inner Taillight (ref_07_closeup_rear.png!) ---
    # Flush matte-black circular port with dark recessed center disc at x = -0.335, y = 0.502!
    z_tp_r = _eval_tail_z(-0.335, 0.502, bvh=bvh)
    _add_lathe(
        bm_det, uv_det, (-0.335, 0.502, z_tp_r + 0.006), (0.0, 0.0, -1.0),
        [
            (0.000, 0.026, (1, 0)),  # Embedded base collar
            (0.009, 0.026, (1, 0)),  # Outer matte-black bezel rim (proud 3mm on fascia)
            (0.010, 0.023, (1, 0)),  # Crisp chamfered inner edge
            (0.007, 0.020, (0, 3)),  # Recessed dark pitch-black center socket!
        ],
        n_seg=20, cap_start=False, cap_end=True,
    )

    # Central Rear Camera Pod, Tow-Eye Port & Low Central FIA Rain-Light LED
    z_tc = _eval_tail_z(0.0, 0.485, bvh=bvh)
    _add_uv_bevel_box(
        bm_det, uv_det, (0.0, 0.485, z_tc + 0.006), (0.084, 0.050, 0.022),
        uv_tile=(1, 0), bevel_w=0.004,
    )
    _add_lathe(
        bm_chr, uv_chr, (0.0, 0.485, z_tc - 0.003), (0.0, 0.0, -1.0),
        [(0.0, 0.013, (1, 0)), (0.006, 0.012, (0, 1)), (0.009, 0.007, (0, 1))],
        n_seg=16,
    )
    _add_lathe(
        bm_det, uv_det, (0.0, 0.578, z_tc + 0.012), (0.0, 0.0, -1.0),
        [(0.0, 0.018, (0, 3)), (0.011, 0.020, (1, 0)), (0.013, 0.016, (1, 0))],
        n_seg=16,
    )

    # Crisp low central rear FIA/endurance rain-light LED array right above diffuser arch!
    _add_uv_bevel_box(
        bm_cb, uv_cb, (0.0, 0.342, -2.226), (0.050, 0.084, 0.024),
        uv_tile=(0, 0), bevel_w=0.004,
    )
    _add_uv_box(
        bm_rl, uv_rl, (0.0, 0.342, -2.238), (0.034, 0.068, 0.010),
        uv_tile=(3, 2),
    )


# =============================================================================
# 6. MASSIVE 6-STRAKE CARBON VENTURI REAR DIFFUSER & TWIN CENTER EXHAUSTS
# =============================================================================

def _build_diffuser_and_exhausts(bm_cb, uv_cb, bm_det, uv_det, bm_chr, uv_chr, bvh):
    """Build sculpted woven-carbon Venturi rear diffuser tray (clean fine carbon UVs),
    6 tall curved vertical carbon Venturi strake fins (|x| = 0.16, 0.44, 0.74), metallic rear
    tie-rods, and twin large hollow beveled center stainless racing exhausts under carbon shroud."""

    # --- 6a. Sculpted Carbon Diffuser Tray (z = -1.64..-2.295, |x| <= 0.89, y = 0.11..0.38) ---
    xs_df = np.linspace(-0.880, 0.880, 15)
    zs_t = np.linspace(0.0, 1.0, 6)  # 14x5 quads (~12 cm each -> crisp fine 2x2 twill carbon!)

    def _df_surface(x, t_z):
        ax = abs(float(x))
        z_lead = -1.640 - 0.165 * smoothstep(0.56, 0.68, ax)
        z_trail = -2.292 + 0.048 * (smoothstep(0.55, 0.88, ax) ** 1.6)
        z = z_lead + t_z * (z_trail - z_lead)
        y_exit = 0.372 - 0.110 * (smoothstep(0.28, 0.88, ax) ** 1.45)
        y_start = 0.122 + 0.014 * smoothstep(0.62, 0.88, ax)
        y = y_start + (y_exit - y_start) * (t_z ** 1.65)
        return (float(x), y, z)

    top_grid = [[_df_surface(x, tz) for x in xs_df] for tz in zs_t]
    bot_grid = [[(p[0], p[1] - 0.014, p[2]) for p in row] for row in top_grid]

    # Build top & bottom grids with clean per-quad [0..1] fine carbon tile UVs (ZERO backward stripes!)
    for (grid_use, flip_g) in [(top_grid, False), (bot_grid, True)]:
        nr, nc = len(grid_use), len(grid_use[0])
        vg = [[bm_cb.verts.new(to_bl(p)) for p in row] for row in grid_use]
        for r in range(nr - 1):
            for c in range(nc - 1):
                q = (
                    (vg[r][c], vg[r + 1][c], vg[r + 1][c + 1], vg[r][c + 1])
                    if flip_g
                    else (vg[r][c], vg[r][c + 1], vg[r + 1][c + 1], vg[r + 1][c])
                )
                try:
                    f = bm_cb.faces.new(q)
                    f.smooth = True
                    uv_q = (
                        (tile_uv(0, 0, 0.0, 0.0), tile_uv(0, 0, 0.0, 0.92), tile_uv(0, 0, 0.92, 0.92), tile_uv(0, 0, 0.92, 0.0))
                        if flip_g
                        else (tile_uv(0, 0, 0.0, 0.0), tile_uv(0, 0, 0.92, 0.0), tile_uv(0, 0, 0.92, 0.92), tile_uv(0, 0, 0.0, 0.92))
                    )
                    for lp, uvc in zip(f.loops, uv_q):
                        lp[uv_cb].uv = uvc
                except ValueError:
                    pass

    # Close trailing & leading edges of diffuser tray cleanly
    for (row_idx, flip_e) in [(0, True), (-1, False)]:
        edge_grid = [top_grid[row_idx], bot_grid[row_idx]]
        add_grid_patch(bm_cb, uv_cb, edge_grid, uv_fn=lambda r, c, nr, nc: tile_uv(0, 0, (c % 2) * 0.8, r * 0.25), flip=flip_e)

    # Outer carbon diffuser side-cheek surrounds wrapping cleanly up to rear bumper lower corners
    for sx in (1.0, -1.0):
        cheek_poly = [
            (-1.805, 0.125),
            (-2.240, 0.135),
            (-2.250, 0.275),
            (-2.120, 0.340),
            (-1.855, 0.285),
            (-1.805, 0.195),
        ]
        _add_beveled_extrusion(
            bm_cb, uv_cb, cheek_poly,
            origin=(sx * 0.878, 0.0, 0.0),
            u_axis=(0.0, 0.0, 1.0),
            v_axis=(0.0, 1.0, 0.0),
            n_axis=(sx, 0.0, 0.0),
            depth=0.016, bevel=0.0035, uv_tile=(0, 0), tile_period=0.12,
        )

    # --- 6b. 6 Tall Curved Vertical Carbon Venturi Strake Fins (|x| = 0.16, 0.44, 0.74) ---
    strake_specs = [
        (0.160, -1.680, -2.304, 0.128, 0.0),
        (0.440, -1.700, -2.295, 0.126, 2.0),
        (0.740, -1.810, -2.275, 0.130, 4.5),
    ]
    for sx in (1.0, -1.0):
        for (ax_s, z_f, z_r, y_br, cant_deg) in strake_specs:
            poly_s = []
            poly_s.append((z_f, 0.112))
            poly_s.append((z_r, y_br))
            for tz in (1.0, 0.72, 0.42, 0.15, 0.0):
                _px, py_c, pz_c = _df_surface(ax_s, tz)
                zc = clamp(pz_c, z_r, z_f)
                poly_s.append((zc, max(0.140, py_c + 0.012)))
            rad_c = sx * math.radians(cant_deg)
            u_ax = Vector((-math.sin(rad_c), 0.0, math.cos(rad_c))).normalized()
            n_ax = Vector((sx * math.cos(rad_c), 0.0, sx * math.sin(rad_c))).normalized()
            _add_beveled_extrusion(
                bm_cb, uv_cb, poly_s,
                origin=(sx * (ax_s - 0.006), 0.0, 0.0),
                u_axis=u_ax,
                v_axis=(0.0, 1.0, 0.0),
                n_axis=n_ax,
                depth=0.012, bevel=0.0028, uv_tile=(0, 0), tile_period=0.12,
            )

        p_t0 = (sx * 0.755, 0.175, -2.248)
        p_t1 = (sx * 0.835, 0.305, -2.175)
        add_tube(bm_chr, uv_chr, [p_t0, p_t1], 0.0048, n_seg=8, uv_fn=_tile_uv_fn(3, 0))
        _add_uv_bevel_box(bm_chr, uv_chr, p_t0, (0.015, 0.015, 0.015), uv_tile=(3, 0), bevel_w=0.002)

    # --- 6c. Twin Large Round Center-Mounted Stainless Racing Exhaust Pipes + Carbon Shroud ---
    for sx in (1.0, -1.0):
        ex_orig = (sx * 0.185, 0.305, -1.960)
        ex_dir = (0.0, 0.0, -1.0)
        _add_lathe(
            bm_chr, uv_chr, ex_orig, ex_dir,
            [
                (0.000, 0.046, (1, 1)),
                (0.240, 0.047, (1, 1)),
                (0.296, 0.049, (1, 1)),
                (0.305, 0.048, (1, 1)),
                (0.304, 0.043, (1, 1)),
                (0.294, 0.041, (1, 1)),
                (0.110, 0.039, (1, 1)),
                (0.095, 0.010, (0, 3)),
            ],
            n_seg=24, cap_start=True, cap_end=True, smooth=True,
        )
        _add_lathe(
            bm_chr, uv_chr, (sx * 0.185, 0.305, -2.145), ex_dir,
            [(0.0, 0.055, (3, 0)), (0.014, 0.055, (3, 0)), (0.016, 0.047, (3, 0))],
            n_seg=14,
        )

    shroud_pts = [
        (-0.370, 0.315, -2.215),
        (-0.315, 0.372, -2.238),
        (-0.185, 0.392, -2.248),
        ( 0.000, 0.398, -2.250),
        ( 0.185, 0.392, -2.248),
        ( 0.315, 0.372, -2.238),
        ( 0.370, 0.315, -2.215),
    ]
    _add_chamfered_ribbon(
        bm_cb, uv_cb, shroud_pts, up_hints=(0.0, 1.0, 0.0),
        half_w=0.034, half_h=0.012, bevel=0.0032, uv_tile=(0, 0),
    )


# =============================================================================
# 7. TALL DUAL-PYLON SWAN-NECK CARBON GT3 REAR WING (V2 IoU-LOCKED TO spec.py!)
# =============================================================================

def _inverted_gt3_airfoil_2d(n_side=13):
    """Return 2D closed high-downforce inverted cambered NACA-style GT3 airfoil profile.
    Normalized chord s in [0..1] (0 = leading edge, 1 = trailing edge), y_local inverted
    (cambered suction belly downward, flat-convex upper pressure surface)."""
    betas = np.linspace(0.0, math.pi, n_side)
    s_vals = 0.5 * (1.0 - np.cos(betas))
    t_max = 0.114
    camber = -0.066
    p_c = 0.38

    upper = []
    lower = []
    for s in s_vals:
        yt = 5.0 * t_max * (
            0.2969 * math.sqrt(max(0.0, s))
            - 0.1260 * s
            - 0.3516 * (s ** 2)
            + 0.2843 * (s ** 3)
            - 0.0950 * (s ** 4)
        )
        if s < p_c:
            yc = (camber / (p_c ** 2)) * (2.0 * p_c * s - s * s)
        else:
            yc = (camber / ((1.0 - p_c) ** 2)) * ((1.0 - 2.0 * p_c) + 2.0 * p_c * s - s * s)
        upper.append((float(s), float(yc + yt)))
        lower.append((float(s), float(yc - yt)))

    return upper + list(reversed(lower[1:]))


def _build_swan_neck_rear_wing(bm_cb, uv_cb, bm_chr, uv_chr, bvh):
    """Build dual-pylon swan-neck GT3 carbon rear wing strictly derived from V2 spec.py constants
    (WING_Y_BASE=1.032, WING_Y_TOP=1.102, WING_HALF_SPAN=0.846, WING_Z_LEAD=-1.940, WING_Z_TRAIL=-2.305)
    with crisp fine physical-scale 2x2 twill carbon UVs across mainplane, pylons & endplates."""

    # --- 7a. Cambered Inverted Airfoil Mainplane (100% derived from V2 WING_Y_BASE / WING_Y_TOP!) ---
    foil_2d = _inverted_gt3_airfoil_2d(n_side=9)  # 17 smooth loop points (exact V2 silhouette!)
    span_in = WING_HALF_SPAN - 0.008  # Seats cleanly 3 mm inside endplates (outer face = exact WING_HALF_SPAN!)
    xs_w = np.linspace(-span_in, span_in, 13)  # 12 spanwise segments (~14 cm each -> fine carbon weave!)
    wing_rings = []
    gurney_pts = []
    wing_rise = WING_Y_TOP - WING_Y_BASE  # 0.070 m

    for x in xs_w:
        xf = float(x)
        u = abs(xf) / max(1e-5, span_in)
        chord = 0.344 - 0.026 * (u ** 1.7)
        z_le = WING_Z_LEAD - 0.018 * (u ** 1.6)
        # Suction belly dips ~18 mm below y_le -> y_le = WING_Y_BASE + 0.015 places belly at 1.028 m (Ref: 1.026 m!)
        y_le = WING_Y_BASE + 0.015 + 0.003 * (u ** 1.6)
        # AoA places trailing edge at WING_Y_TOP + 0.010 (+ Gurney reaches 1.123 m; Ref FRONT: 1.124 m!)
        aoa = math.atan2(wing_rise - 0.005, chord)
        ca, sa = math.cos(aoa), math.sin(aoa)

        ring = []
        for (s, yl) in foil_2d:
            dz = -(s * ca - yl * sa) * chord
            dy = (s * sa + yl * ca) * chord
            ring.append((xf, y_le + dy, max(WING_Z_TRAIL, z_le + dz)))
        wing_rings.append(ring)

        te_z = max(WING_Z_TRAIL, z_le - chord * ca)
        te_y = y_le + chord * sa
        gurney_pts.append((xf, te_y + 0.0055, te_z + 0.002))

    # Map rear wing mainplane cleanly onto details atlas tile (0, 0) [2x2 Twill Carbon Fiber]
    _add_carbon_loft(
        bm_cb, uv_cb, wing_rings, tile_period=0.12, uv_tile=(0, 0),
        cap_start=True, cap_end=True, smooth=True,
    )

    # Crisp upturned trailing-edge Gurney flap along full span (reaches exact Ref wing top ~1.123 m!)
    _add_chamfered_ribbon(
        bm_cb, uv_cb, gurney_pts, up_hints=(0.0, 1.0, 0.0),
        half_w=0.0032, half_h=0.0062, bevel=0.0010, uv_tile=(0, 0),
    )

    # --- 7b. Two Sculpted Top-Mounted Carbon Swan-Neck Pylons (derived strictly from WING_Y_BASE/TOP!) ---
    def _pylon_section(cx, cy, cz, normal_yz, chord_p, thick_p):
        ny, nz = normal_yz
        pts_sec = []
        for k in range(10):
            ang = 2.0 * math.pi * k / 10
            sc = 0.5 * math.cos(ang)
            taper = 0.72 + 0.28 * clamp((sc + 0.5), 0.0, 1.0)
            wx = 0.5 * thick_p * math.sin(ang) * taper
            pts_sec.append((cx + wx, cy + ny * sc * chord_p, cz + nz * sc * chord_p))
        return pts_sec

    for sx in (1.0, -1.0):
        px = sx * 0.340
        y_deck = _eval_deck_y(0.340, -1.815, bvh=bvh)
        # Every station height derived cleanly from WING_Y_BASE / WING_Y_TOP (arch crest ~1.151 m matching Ref 1.153 m!)
        spine_yz = [
            (y_deck - 0.018,      -1.805, 0.105, 0.020),
            (y_deck + 0.028,      -1.825, 0.096, 0.019),
            (y_deck + 0.088,      -1.852, 0.088, 0.019),
            (WING_Y_BASE + 0.010, -1.880, 0.080, 0.018),
            (WING_Y_BASE + 0.062, -1.908, 0.072, 0.018),
            (WING_Y_TOP + 0.012,  -1.936, 0.058, 0.018),  # Rising cleanly ahead of leading edge
            (WING_Y_TOP + 0.024,  -1.970, 0.050, 0.018),  # Smooth swan-neck arch crest (top=1.152 m == Ref 1.153!)
            (WING_Y_TOP + 0.020,  -2.012, 0.044, 0.017),
            (WING_Y_TOP + 0.008,  -2.055, 0.038, 0.017),
            (WING_Y_TOP - 0.002,  -2.095, 0.036, 0.017),
            (WING_Y_TOP - 0.012,  -2.132, 0.032, 0.016),  # Bolts flush onto top wing skin!
        ]
        pylon_rings = []
        for i, (yy, zz, chp, thp) in enumerate(spine_yz):
            if i == 0:
                dy, dz = spine_yz[1][0] - yy, spine_yz[1][1] - zz
            elif i == len(spine_yz) - 1:
                dy, dz = yy - spine_yz[-2][0], zz - spine_yz[-2][1]
            else:
                dy, dz = spine_yz[i + 1][0] - spine_yz[i - 1][0], spine_yz[i + 1][1] - spine_yz[i - 1][1]
            tl = max(1e-6, math.hypot(dy, dz))
            ty, tz = dy / tl, dz / tl
            ny, nz = -tz, ty
            pylon_rings.append(_pylon_section(px, yy, zz, (ny, nz), chp, thp))

        _add_carbon_loft(
            bm_cb, uv_cb, pylon_rings, tile_period=0.12, uv_tile=(0, 0),
            cap_start=True, cap_end=True, smooth=True,
        )

        # Beveled rear-deck mounting base plate shoe
        _add_uv_bevel_box(
            bm_cb, uv_cb, (px, y_deck + 0.004, -1.810), (0.046, 0.015, 0.135),
            rot_euler=(math.radians(-6.5), 0.0, 0.0), uv_tile=(0, 0), bevel_w=0.0032,
        )

        # Machined billet aluminum swan-neck upper mounting clevis bracket & twin bolts (derived from WING_Y_TOP!)
        y_clev = WING_Y_TOP - 0.014
        for bx_off in (-0.013, 0.013):
            _add_uv_bevel_box(
                bm_chr, uv_chr, (px + bx_off, y_clev, -2.075), (0.0065, 0.028, 0.128),
                rot_euler=(math.radians(-10.0), 0.0, 0.0), uv_tile=(3, 0), bevel_w=0.002,
            )
        for bz_bolt in (-2.025, -2.115):
            _add_lathe(
                bm_chr, uv_chr, (px - 0.020, y_clev + 0.002 - (-2.075 - bz_bolt) * 0.17, bz_bolt), (1.0, 0.0, 0.0),
                [(0.0, 0.0070, (0, 1)), (0.040, 0.0070, (0, 1))],
                n_seg=8,
            )

    # --- 7c. Pixel-Locked Angular Pentagon Carbon Endplates (Exact V2 spec.py + Fine 4x3 Carbon UVs!) ---
    # Matches Ref SIDE & FRONT endplate silhouette to +/-2 mm (Y in [0.960..1.143], |x|_out = EXACT WING_HALF_SPAN!)
    ep_z_cols = [WING_Z_LEAD + 0.016, WING_Z_LEAD - 0.006, -2.075, -2.145, -2.275, Z_TAIL_EXT]
    ep_y_bot = [
        WING_Y_BASE + 0.046,  # 1.078 m leading front bevel
        WING_Y_BASE - 0.052,  # 0.980 m leading lower chin
        WING_Y_BASE - 0.072,  # 0.960 m flat lower belly
        WING_Y_BASE - 0.072,  # 0.960 m mid-rear belly
        WING_Y_BASE - 0.012,  # 1.020 m angled lower rear cutout
        WING_Y_TOP + 0.010,   # 1.112 m sleek trailing rear tip
    ]
    ep_y_top = [
        WING_Y_TOP + 0.036,   # 1.138 m leading upper corner
        WING_Y_TOP + 0.038,   # 1.140 m
        WING_Y_TOP + 0.038,   # 1.140 m
        WING_Y_TOP + 0.040,   # 1.142 m
        WING_Y_TOP + 0.041,   # 1.143 m
        WING_Y_TOP + 0.041,   # 1.143 m trailing upper corner (Ref: 1.143 m!)
    ]
    for sx in (1.0, -1.0):
        x_in_ep = sx * (WING_HALF_SPAN - 0.011)
        x_out_ep = sx * WING_HALF_SPAN
        _add_carbon_subdivided_plate(
            bm_cb, uv_cb, ep_z_cols, ep_y_bot, ep_y_top,
            x_inner=x_in_ep, x_outer=x_out_ep, n_v=3,
            uv_tile=(0, 0), tile_period=0.12,
        )
        # 4 countersunk stainless wing-to-endplate mounting bolts along chord (derived from WING_Y_BASE/TOP!)
        for (bz, by) in [
            (-2.005, WING_Y_BASE + 0.025),
            (-2.105, WING_Y_BASE + 0.044),
            (-2.210, WING_Y_TOP - 0.008),
            (-2.060, WING_Y_BASE - 0.006),
        ]:
            _add_lathe(
                bm_chr, uv_chr, (x_out_ep, by, bz), (sx, 0.0, 0.0),
                [(0.0, 0.0055, (0, 1)), (0.0025, 0.0050, (0, 1))],
                n_seg=8,
            )


# =============================================================================
# 8. WING MIRRORS, ROOF TELEMETRY PODS & SINGLE MONO WINDSHIELD WIPER
# =============================================================================

def _build_mirrors_and_roof_telemetry(bm_cb, uv_cb, bm_det, uv_det, bm_chr, uv_chr, bvh):
    """Build sleek forward-swept aero carbon wing mirrors anchored strictly to V2 spec.MIRROR_L_POS
    (0.985, 0.830, 0.415 -> vertical span [0.800..0.870], outer tip |x|=1.060 m) with chrome glass
    insets, plus pixel-locked roof GPS puck, L-shaped pitot probe (y=1.378 m), whip antenna & rear pod."""

    # --- 8a. Sleek Angular Aero Carbon Wing Mirrors (100% anchored to V2 spec.MIRROR_L_POS!) ---
    mx_c, my_c, mz_c = MIRROR_L_POS  # (0.985, 0.830, 0.415)
    for sx in (1.0, -1.0):
        # Triangular carbon door mounting base embedded cleanly into door beltline shoulder
        z_base = mz_c + 0.020
        y_base = my_c - 0.036  # 0.794 m
        x_door = _eval_side_x(z_base, y_base, sx=sx, bvh=bvh, include_recess=False)
        _add_uv_bevel_box(
            bm_cb, uv_cb, (sx * (x_door - 0.008), y_base, z_base), (0.030, 0.024, 0.084),
            rot_euler=(0.0, sx * math.radians(-10.0), sx * math.radians(-18.0)),
            uv_tile=(0, 0), bevel_w=0.0038,
        )

        # Low sleek forward-swept aero carbon stalk sweeping horizontally to mirror shell underside
        stalk_pts = [
            (sx * (x_door - 0.005), my_c - 0.034, mz_c + 0.022),
            (sx * (x_door + 0.038), my_c - 0.024, mz_c + 0.012),
            (sx * (mx_c - 0.022),   my_c - 0.014, mz_c + 0.000),
        ]
        _add_chamfered_ribbon(
            bm_cb, uv_cb, stalk_pts, up_hints=(0.0, 1.0, 0.0),
            half_w=[0.022, 0.018, 0.016], half_h=[0.008, 0.0075, 0.0075],
            bevel=0.0022, uv_tile=(0, 0),
        )

        # V4 Sleek Swept-Back Blade Aero Mirror Shell centered on MIRROR_L_POS (matches ortho_top.png!)
        # Narrower top-view chord (~6.4cm) sweeping sharply rearward (-5.6cm from root to outer tip |x|=1.060!)
        # Preserves exact vertical span [0.800..0.870] & outer tip |x|=1.060 for 100% locked FRONT/TOP IoU!
        m_stations = [
            # (ax, yc, z_front, z_rear, half_h)
            (mx_c - 0.068, my_c + 0.002, mz_c + 0.044, mz_c - 0.016, 0.015),
            (mx_c - 0.036, my_c + 0.005, mz_c + 0.046, mz_c - 0.022, 0.029),
            (mx_c + 0.008, my_c + 0.006, mz_c + 0.034, mz_c - 0.034, 0.033),
            (mx_c + 0.048, my_c + 0.005, mz_c + 0.012, mz_c - 0.050, 0.028),
            (mx_c + 0.075, my_c + 0.003, mz_c - 0.012, mz_c - 0.062, 0.013),
        ]
        m_rings = []
        for (ax_m, ym, zf, zr, hh) in m_stations:
            zm = 0.5 * (zf + zr)
            ring = [
                (sx * ax_m, ym - hh * 0.72, zr),
                (sx * ax_m, ym - hh * 0.96, zm),
                (sx * ax_m, ym - hh * 0.45, zf - 0.005),
                (sx * ax_m, ym + hh * 0.15, zf),
                (sx * ax_m, ym + hh * 0.82, zf - 0.010),
                (sx * ax_m, ym + hh * 0.98, zm),
                (sx * ax_m, ym + hh * 0.80, zr),
            ]
            if sx < 0.0:
                ring = list(reversed(ring))
            m_rings.append(ring)
        _add_carbon_loft(
            bm_cb, uv_cb, m_rings, tile_period=0.10, uv_tile=(0, 0),
            cap_start=True, cap_end=True, smooth=True,
        )

        # Recessed reflective chrome mirror glass inset swept cleanly along mirror rear face
        _add_uv_bevel_box(
            bm_chr, uv_chr, (sx * (mx_c + 0.008), my_c + 0.005, mz_c - 0.034), (0.106, 0.048, 0.007),
            rot_euler=(0.0, sx * math.radians(21.0), 0.0),
            uv_tile=(0, 1), bevel_w=0.002,
        )

    # --- 8b. Roof Telemetry Cluster (Pixel-Locked to Ref FRONT & SIDE Orthos!) ---
    # 1. Compact cylindrical GPS / telemetry puck on right roof shoulder (x = -0.275, z = -0.015, y_top = 1.198)
    y_gps = _eval_roof_y(-0.275, -0.015, bvh=bvh)
    _add_lathe(
        bm_det, uv_det, (-0.275, y_gps - 0.004, -0.015), (0.0, 1.0, 0.0),
        [
            (0.000, 0.036, (1, 0)),
            (0.006, 0.035, (1, 0)),
            (0.026, 0.033, (1, 0)),
            (0.032, 0.028, (1, 0)),
        ],
        n_seg=24,
    )
    _add_lathe(
        bm_chr, uv_chr, (-0.275, y_gps + 0.028, -0.015), (0.0, 1.0, 0.0),
        [(0.000, 0.028, (3, 0)), (0.006, 0.026, (3, 0)), (0.009, 0.014, (0, 1))],
        n_seg=24,
    )

    # 2. Slim L-shaped metallic pitot probe rising cleanly to y = 1.378 m (x = 0.0, z = +0.068 -> tip +0.162)
    y_pit = _eval_roof_y(0.0, 0.068, bvh=bvh)
    _add_lathe(
        bm_det, uv_det, (0.0, y_pit - 0.003, 0.068), (0.0, 1.0, 0.0),
        [(0.000, 0.013, (1, 0)), (0.009, 0.009, (1, 0)), (0.014, 0.0055, (3, 0))],
        n_seg=20,
    )
    pitot_pts = [
        (0.0, y_pit + 0.005, 0.068),
        (0.0, 1.295,         0.069),
        (0.0, 1.368,         0.072),
        (0.0, 1.377,         0.080),
        (0.0, 1.378,         0.115),
        (0.0, 1.378,         0.162),  # Forward-pointing horizontal static/pitot tip
    ]
    add_tube(
        bm_chr, uv_chr, pitot_pts,
        radius=[0.0040, 0.0032, 0.0028, 0.0026, 0.0024, 0.0018],
        n_seg=10, cap_start=True, cap_end=True, uv_fn=_tile_uv_fn(3, 0),
    )

    # 3. Slim short whip telemetry antenna aft-left of pitot (x = +0.037, z = -0.010, y_top = 1.280)
    y_ant = _eval_roof_y(0.037, -0.010, bvh=bvh)
    _add_lathe(
        bm_det, uv_det, (0.037, y_ant - 0.003, -0.010), (0.0, 1.0, 0.0),
        [(0.000, 0.012, (1, 0)), (0.010, 0.0085, (1, 0)), (0.016, 0.0048, (1, 0))],
        n_seg=12,
    )
    add_tube(
        bm_det, uv_det,
        [(0.037, y_ant + 0.012, -0.010), (0.037, 1.235, -0.010), (0.037, 1.280, -0.011)],
        radius=[0.0030, 0.0022, 0.0014],
        n_seg=8, uv_fn=_tile_uv_fn(1, 0),
    )

    # 4. Compact aerodynamic rear roof transponder / camera pod (x = 0.0, z = -0.290)
    y_tp = _eval_roof_y(0.0, -0.290, bvh=bvh)
    _add_uv_bevel_box(
        bm_cb, uv_cb, (0.0, y_tp + 0.010, -0.290), (0.042, 0.020, 0.078),
        uv_tile=(0, 0), bevel_w=0.005,
    )


def _fit_windshield_glas_poly(bvh=None, z0=0.650):
    """Least-squares fit OmegaSim 6-coeff symmetric windshield polynomial in aufbau-local coords:
        y_local(x, z) = c0 + c1*d + c2*d^2 + c3*x^2 + c4*x^2*d + c5*x^4,   d = z - z0."""
    rows = []
    rhs = []
    for z in np.linspace(0.340, 0.920, 15):
        zf = float(z)
        cw_lim = min(0.54, cabin_half_w(zf) * 0.92)
        for u in np.linspace(-1.0, 1.0, 11):
            xf = float(u * cw_lim)
            p_w, _n = _eval_windshield_pt_normal(xf, zf, offset=0.0, bvh=bvh)
            d = zf - z0
            x2 = xf * xf
            rows.append([1.0, d, d * d, x2, x2 * d, x2 * x2])
            rhs.append(p_w[1] - BODEN)
    A = np.asarray(rows, dtype=np.float64)
    b = np.asarray(rhs, dtype=np.float64)
    coeffs, *_ = np.linalg.lstsq(A, b, rcond=None)
    return [round(float(c), 6) for c in coeffs]


def _build_mono_wiper(bm_arm, uv_arm, bm_blatt, uv_blatt, bvh):
    """Build single center-pivoted GT3 mono windshield wiper (WISCHER_Arm + WISCHER_Blatt)
    resting cleanly along the base of the steeply raked windshield, and return exact
    OmegaSim wischer_meta dict (all coords in aufbau-local y_world - spec.BODEN)."""

    # Fit exact 6-coefficient polynomial to the swept windshield surface (local y = y_world - BODEN)
    glas_z0 = 0.650
    glas_y = _fit_windshield_glas_poly(bvh=bvh, z0=glas_z0)

    # Center cowl pivot base (x = 0.02, z = 0.918) + right-parked resting pose along lower cowl
    # (keeps driver's +X VR sightline 100% unobstructed and matches studio reference photos!)
    p_piv_w, n_piv = _eval_windshield_pt_normal(0.020, 0.918, offset=0.011, bvh=bvh)
    # Rotation axis is the smooth upward/forward windshield normal at the pivot
    achse = Vector(n_piv).normalized()

    # Arm spans from center pivot to mid-blade joint gelenk along right cowl base
    p_gel_w, _n_gel = _eval_windshield_pt_normal(-0.275, 0.838, offset=0.013, bvh=bvh)
    # Blade spans along lower-right windshield curve from inner tip (unten) to outer tip (oben)
    # Radial reach from pivot to oben ~0.55 m -> sweeps up to z~0.37 (18 cm below top roof header!)
    blade_t = np.linspace(0.0, 1.0, 11)
    xs_b = -0.055 + (-0.515 - (-0.055)) * blade_t
    zs_b = 0.900 + (0.730 - 0.900) * blade_t - 0.014 * np.sin(math.pi * blade_t)

    lip_pts_w = []
    spine_pts_w = []
    spoiler_pts_w = []
    for xb, zb in zip(xs_b, zs_b):
        pl, nl = _eval_windshield_pt_normal(float(xb), float(zb), offset=0.0025, bvh=bvh)
        ps, _ = _eval_windshield_pt_normal(float(xb), float(zb), offset=0.0105, bvh=bvh)
        pf, _ = _eval_windshield_pt_normal(float(xb), float(zb), offset=0.0165, bvh=bvh)
        lip_pts_w.append(pl)
        spine_pts_w.append(ps)
        spoiler_pts_w.append(pf)

    # --- WISCHER_Arm geometry ---
    # Cylindrical pivot spindle boss + nut cap
    p_piv_base = (
        p_piv_w[0] - achse.x * 0.015,
        p_piv_w[1] - achse.y * 0.015,
        p_piv_w[2] - achse.z * 0.015,
    )
    _add_lathe(
        bm_arm, uv_arm, p_piv_base, achse,
        [
            (0.000, 0.0155, (1, 0)),
            (0.012, 0.0145, (1, 0)),
            (0.020, 0.0115, (1, 0)),
            (0.023, 0.0065, (3, 0)),
        ],
        n_seg=20,
    )
    # Sculpted curved wiper arm shank conforming cleanly along windshield glass
    arm_pts = []
    for t in np.linspace(0.0, 1.0, 9):
        xa = 0.020 + (-0.275 - 0.020) * t
        za = 0.918 + (0.838 - 0.918) * t + 0.008 * math.sin(math.pi * t)
        pa, _ = _eval_windshield_pt_normal(float(xa), float(za), offset=0.016 - 0.003 * t, bvh=bvh)
        arm_pts.append(pa)
    _add_chamfered_ribbon(
        bm_arm, uv_arm, arm_pts, up_hints=achse,
        half_w=[0.0095, 0.0085, 0.0075, 0.0068, 0.0062, 0.0058, 0.0055, 0.0052, 0.0058],
        half_h=[0.0065, 0.0055, 0.0046, 0.0042, 0.0040, 0.0038, 0.0038, 0.0038, 0.0044],
        bevel=0.0014, uv_tile=(1, 0),
    )
    # Spring hinge housing & blade-hook clevis at gelenk
    _add_uv_bevel_box(
        bm_arm, uv_arm, p_gel_w, (0.024, 0.012, 0.018),
        uv_tile=(1, 0), bevel_w=0.0025,
    )

    # --- WISCHER_Blatt geometry ---
    # Thin rubber squeegee lip hugging glass + structural beam spine + aerodynamic spoiler rib
    _add_chamfered_ribbon(
        bm_blatt, uv_blatt, lip_pts_w, up_hints=achse,
        half_w=0.0026, half_h=0.0042, bevel=0.0008, uv_tile=(1, 0),
    )
    _add_chamfered_ribbon(
        bm_blatt, uv_blatt, spine_pts_w, up_hints=achse,
        half_w=0.0052, half_h=0.0045, bevel=0.0012, uv_tile=(1, 0),
    )
    _add_chamfered_ribbon(
        bm_blatt, uv_blatt, spoiler_pts_w[1:-1], up_hints=achse,
        half_w=0.0068, half_h=0.0036, bevel=0.0010, uv_tile=(0, 0),
    )

    # Convert reference anchors to OmegaSim aufbau-local coordinates (y_local = y_world - BODEN)
    def _to_local_list(pt):
        return [round(float(pt[0]), 4), round(float(pt[1]) - BODEN, 4), round(float(pt[2]), 4)]

    # 5 evenly spaced lippen samples from unten (idx 0) to oben (idx 10)
    lippen_idx = (0, 2, 5, 8, 10)
    lippen_local = [_to_local_list(lip_pts_w[i]) for i in lippen_idx]

    wischer_meta = {
        "art": "mono",
        "arm": "WISCHER_Arm",
        "blatt": "WISCHER_Blatt",
        "pivot": _to_local_list(p_piv_w),
        "gelenk": _to_local_list(p_gel_w),
        "unten": _to_local_list(lip_pts_w[0]),
        "oben": _to_local_list(lip_pts_w[-1]),
        "achse": [round(float(achse.x), 4), round(float(achse.y), 4), round(float(achse.z), 4)],
        "winkel": [-114.0, 0.0],
        "park": 0.0,
        "lippen": lippen_local,
        "glasZ0": round(glas_z0, 4),
        "glasY": glas_y,
    }
    return wischer_meta


# =============================================================================
# PUBLIC API
# =============================================================================

def build_mechanics(mats, tex_files, bvh_ref_obj=None, anchors=None):
    """Build all Vulture V8 GT3 aerodynamic, endurance lighting, 5.5L V8 engine bay,
    rear diffuser/exhaust, swan-neck wing, mirror, roof telemetry & mono wiper objects.

    Args:
        mats: dict containing Blender materials for keys:
              "carbon", "details", "chrome", "headlight", "taillight"
              (missing optional keys gracefully fall back to "details").
        tex_files: dict mapping texture keys (uses tex_files["details"]).
        bvh_ref_obj: optional Blender body mesh Object or BVHTree for surface conforming.
        anchors: optional dict from body.py (may contain "bvh_ref" or custom offsets).

    Returns:
        (objs, headlamps_list, wischer_meta) where:
          objs           = [Aero_Carbon, Details_Technik, CHROME_Teile,
                            Scheinwerfer, Ruecklichter, WISCHER_Arm, WISCHER_Blatt]
          headlamps_list = 4 world-space [x, y, z, radius] front lamp coords
          wischer_meta   = complete OmegaSim mono wiper JSON dict
    """
    anchors = anchors or {}
    bvh = _make_bvh(bvh_ref_obj, anchors)

    mat_details = mats["details"]
    mat_carbon = mats.get("carbon") or mat_details
    mat_chrome = mats.get("chrome") or mat_details
    mat_headlight = mats.get("headlight") or mats.get("lamp_front") or mat_details
    mat_taillight = mats.get("taillight") or mats.get("lamp_red") or mat_details
    det_tex = (tex_files or {}).get("details", spec.TEX_FILES["details"])

    bm_cb = bmesh.new()
    uv_cb = bm_cb.loops.layers.uv.new("UVMap")

    bm_det = bmesh.new()
    uv_det = bm_det.loops.layers.uv.new("UVMap")

    bm_chr = bmesh.new()
    uv_chr = bm_chr.loops.layers.uv.new("UVMap")

    bm_sw = bmesh.new()
    uv_sw = bm_sw.loops.layers.uv.new("UVMap")

    bm_rl = bmesh.new()
    uv_rl = bm_rl.loops.layers.uv.new("UVMap")

    bm_arm = bmesh.new()
    uv_arm = bm_arm.loops.layers.uv.new("UVMap")

    bm_blatt = bmesh.new()
    uv_blatt = bm_blatt.loops.layers.uv.new("UVMap")

    # 1. Front Aero Package, Hood Extractor, Side Skirts, Boomerang Intake & Quick-Fill Caps
    _build_front_aero_and_skirts(bm_cb, uv_cb, bm_det, uv_det, bm_chr, uv_chr, bvh)

    # 2. Iconic 24h Endurance Lighting System (Lower 7-LED + 2x2 Pods & Upper Swept Blades)
    headlamps_list = _build_endurance_headlights(bm_cb, uv_cb, bm_det, uv_det, bm_chr, uv_chr, bm_sw, uv_sw, bvh)

    # 3. 5.5L Flat-Plane V8 Mid-Engine Bay & Fastback Heat-Extraction Louvers
    _build_v8_engine_bay_and_louvers(bm_cb, uv_cb, bm_det, uv_det, bm_chr, uv_chr, bvh)

    # 4. Iconic Quad Angular Twin-Chevron Red LED Taillights, Rear Vents & Rain Light
    _build_rear_chevrons_and_fascia(bm_cb, uv_cb, bm_det, uv_det, bm_chr, uv_chr, bm_rl, uv_rl, bvh, anchors=anchors)

    # 5. Massive 6-Strake Carbon Venturi Rear Diffuser & Twin Center Exhausts
    _build_diffuser_and_exhausts(bm_cb, uv_cb, bm_det, uv_det, bm_chr, uv_chr, bvh)

    # 6. Tall Dual-Pylon Swan-Neck Carbon GT3 Rear Wing & Pentagon Endplates
    _build_swan_neck_rear_wing(bm_cb, uv_cb, bm_chr, uv_chr, bvh)

    # 7. Wing Mirrors, Roof Telemetry Cluster & Single Mono Windshield Wiper
    _build_mirrors_and_roof_telemetry(bm_cb, uv_cb, bm_det, uv_det, bm_chr, uv_chr, bvh)
    wischer_meta = _build_mono_wiper(bm_arm, uv_arm, bm_blatt, uv_blatt, bvh)

    objs = [
        finish_obj(bm_cb,    "Aero_Carbon",     mat_carbon,    "anbau",        tex_fn=det_tex, sharp_deg=42.0),
        finish_obj(bm_det,   "Details_Technik", mat_details,   "anbau",        tex_fn=det_tex, sharp_deg=44.0),
        finish_obj(bm_chr,   "CHROME_Teile",    mat_chrome,    "anbau",        tex_fn=det_tex, sharp_deg=38.0),
        finish_obj(bm_sw,    "Scheinwerfer",    mat_headlight, "scheinwerfer", tex_fn=det_tex, sharp_deg=55.0),
        finish_obj(bm_rl,    "Ruecklichter",    mat_taillight, "ruecklicht",   tex_fn=det_tex, sharp_deg=50.0),
        finish_obj(bm_arm,   "WISCHER_Arm",     mat_details,   "anbau",        tex_fn=det_tex, sharp_deg=42.0),
        finish_obj(bm_blatt, "WISCHER_Blatt",   mat_details,   "anbau",        tex_fn=det_tex, sharp_deg=42.0),
    ]
    return objs, headlamps_list, wischer_meta
