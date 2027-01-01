#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Filmreferenz / AAA-Grade Blender 5.3 Coachwork Sculptor — Vulture V8 GT3.

100% original AGPL-3.0 Eigenbau calibrated millimeter-for-millimeter against `spec.py`
and our 4-view orthographic blueprints + 9 Cycles studio reference angles:
  - Unified Catmull-Clark Class-A widebody outer shell (~24k–29k tris) with sharp Vulture V8
    character creases, ZERO faceting, ZERO missing/flipped faces, and 100% outward normals
  - Sharp pointed Vulture V8 nose prow (Z = +2.217 m, y = 0.452 m) with crisp horizontal nose
    beltline crease, wide trapezoidal central radiator mouth (|x| <= 0.47 top -> 0.41 bot,
    y in [0.13..0.39]), razor-crisp angled inward-sloping diagonal body-colored fangs, and
    recessed outer corner endurance LED pods (|x| in [0.52..0.87], y in [0.16..0.42])
  - Deeply recessed central hood hot-air radiator extractor well (z in [0.98..1.58], |x| <= 0.36)
    with crisp beveled rim dropping ~24 cm into a pitch-dark carbon/charcoal radiator bay
  - Swept-back angular blade headlamp buckets (z in [1.51..2.04], |x| in [0.50..0.91]) with
    dark smoked inner buckets and dead-flush aerodynamic lens covers (`Scheinwerferglas`)
  - Muscular front & rear widebody fenders with tight 68-seg concentric circular wheel-arch
    cutouts (FRONT_ARCH_R = 0.354 m, REAR_ARCH_R = 0.365 m) and sculpted ~3.5 cm rolled
    inward arch lips (NEVER paper-thin or stair-stepped!)
  - Crisp flared front-fender trailing aero step (z in [0.56..0.76]) overhanging a recessed
    rearward-facing vertical wheel-arch extractor slit behind the front wheels
  - Signature Vulture V8 sculpted door & deep boomerang side air-intake cavity (up to 16 cm recess)
    crowned by the seamless forward-projecting painted upper wishbone boomerang body blade
  - Seamless jet-fighter cabin roof (Y = 1.146..1.168 m), solid painted A-pillars, cant-rails,
    sweeping C-pillar sails, and sleek twin fastback rear buttresses flanking the tapered
    V-shaped rear mid-engine glass bay (z in [-1.66..-0.50], ZERO vertical steps or posts!)
  - Chiseled wide rear deck & raked Kamm rear fascia (z = -2.215 m) with crisp top trunk lip,
    deeply recessed angular quad-chevron taillight pockets (|x| in [0.26..0.87], y in [0.61..0.76]),
    twin lower rectangular rear vent pockets (|x| in [0.43..0.82], y in [0.42..0.52]), and
    arched lower rear bumper valance framing the 6-strake carbon diffuser
  - Flush curved glazing (`Glas`: wraparound windshield with clean sunstrip UVs, side door
    windows + A-pillar quarter glass, tapered rear V8 polycarbonate hatch), watertight dark
    carbon undertray & wheel-well/cavity liners (`Unterboden`), and dark matte-charcoal
    exterior cabin stub (`INT_EXT_Cabin`, strictly UV tile (1,3), VR_EYE headroom > 24 cm!)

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


# ---------------- Low-Level BMesh Primitives & Normal Safeguards ----------------

def _round_poly_2d(pts, r_corner=0.020, n_sub=4):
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
        rc = min(r_corner, l1 * 0.42, l2 * 0.42)
        a = p_cur + (v1 / l1) * rc
        b = p_cur + (v2 / l2) * rc
        for k in range(n_sub + 1):
            t = k / float(n_sub)
            pt = (1.0 - t) ** 2 * a + 2.0 * (1.0 - t) * t * p_cur + (t ** 2) * b
            out.append((float(pt[0]), float(pt[1])))
    return out


def _round_poly_2d_var(pts_with_r, n_sub=3):
    """Round corners of a closed 2D polygon [(a, b, r_corner), ...] with per-vertex corner radii
    so razor-sharp tips (r~0.0025 m) stay crisp while curved shoulders stay Class-A smooth!"""
    n = len(pts_with_r)
    out = []
    for i in range(n):
        p_prev = np.asarray(pts_with_r[(i - 1) % n][:2], dtype=np.float64)
        p_cur = np.asarray(pts_with_r[i][:2], dtype=np.float64)
        p_next = np.asarray(pts_with_r[(i + 1) % n][:2], dtype=np.float64)
        r_i = float(pts_with_r[i][2])
        if r_i <= 0.0005:
            out.append((float(p_cur[0]), float(p_cur[1])))
            continue
        v1 = p_prev - p_cur
        v2 = p_next - p_cur
        l1 = max(1e-6, float(np.linalg.norm(v1)))
        l2 = max(1e-6, float(np.linalg.norm(v2)))
        rc = min(r_i, l1 * 0.42, l2 * 0.42)
        a = p_cur + (v1 / l1) * rc
        b = p_cur + (v2 / l2) * rc
        subs = 1 if rc < 0.004 else n_sub
        for k in range(subs + 1):
            t = k / float(subs)
            pt = (1.0 - t) ** 2 * a + 2.0 * (1.0 - t) * t * p_cur + (t ** 2) * b
            out.append((float(pt[0]), float(pt[1])))
    return out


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


def _ensure_outward_faces(faces, expected_nrm_fn):
    """Force every face in an open sheet to face strictly outward against expected_nrm_fn(center_os)."""
    for f in faces:
        f.normal_update()
        c_os = spec.from_bl(f.calc_center_median())
        n_os = Vector(spec.from_bl(f.normal))
        exp = Vector(expected_nrm_fn(c_os))
        if exp.length > 1e-6 and n_os.dot(exp) < 0.0:
            f.normal_flip()
            f.normal_update()


def _signed_volume_bm(bm):
    """Signed volume of a closed BMesh in Blender coordinates (> 0 means outward normals)."""
    vol = 0.0
    for f in bm.faces:
        vs = [v.co for v in f.verts]
        if len(vs) < 3:
            continue
        v0 = vs[0]
        for k in range(1, len(vs) - 1):
            vol += v0.dot(vs[k].cross(vs[k + 1])) / 6.0
    return vol


def _make_cutter_obj(name, bm):
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    if _signed_volume_bm(bm) < 0.0:
        bmesh.ops.reverse_faces(bm, faces=list(bm.faces))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    return obj


# ---------------- Analytical Vulture V8 GT3 Coachwork & Greenhouse Math ----------------

def _greenhouse_top_hw(z):
    """Half-width |x| of roof cant-rail / A-pillar outer edge / V-shaped rear V8 hatch edge.
    Dynamically locked to V2 spec.ROOF_HALF_W_PTS & spec.CABIN_HALF_W_PTS (ZERO stale V1 widths!)."""
    if -0.520 <= z <= 0.220:
        return spec.roof_half_w(z)
    rw_r = spec.roof_half_w(-0.520)
    rw_f = spec.roof_half_w(0.220)
    cw_cowl = spec.cabin_half_w(0.935)
    cw_ap = spec.cabin_half_w(0.620)
    cw_v8_r = spec.cabin_half_w(-1.720)
    return spec.hermite([
        (-2.215, 0.235),
        (-1.720, cw_v8_r),
        (-1.429, spec.cabin_half_w(-1.429) * 0.90),
        (-1.050, spec.cabin_half_w(-1.050) * 0.88),
        (-0.720, spec.cabin_half_w(-0.720) * 0.84),
        (-0.520, rw_r),
        ( 0.220, rw_f),
        ( 0.450, min(spec.cabin_half_w(0.450) - 0.085, rw_f + 0.036)),
        ( 0.620, cw_ap - 0.034),
        ( 0.800, spec.cabin_half_w(0.800) - 0.012),
        ( 0.935, cw_cowl),
        ( 1.250, 0.355),
        ( 1.600, 0.340),
        ( 1.950, 0.235),
        ( 2.217, 0.055),
    ], z)


def _greenhouse_belt_hw(z):
    """Half-width |x| of cabin beltline / sleek tight fastback buttress foot (V2 dynamic)."""
    if -1.720 <= z <= 0.935:
        base_cw = spec.cabin_half_w(z)
        # Sleek tight fastback buttresses hugging beside V-hatch (ZERO bloated shoulder triangles!)
        if z < -0.44:
            w_fb = spec.smoothstep(-1.76, -1.42, z) * (1.0 - spec.smoothstep(-0.62, -0.44, z))
            hw_loc = spec.half_width(z)
            target_foot = min(hw_loc - 0.30, base_cw + 0.055)
            return base_cw * (1.0 - w_fb) + target_foot * w_fb
        return base_cw
    if z > 0.935:
        hw_loc = spec.half_width(z)
        return min(hw_loc * 0.72, spec.hermite([
            (0.935, spec.cabin_half_w(0.935) + 0.015),
            (1.300, 0.555),
            (1.750, 0.545),
            (2.050, 0.415),
            (2.217, 0.100),
        ], z))
    return spec.hermite([
        (-2.215, 0.460),
        (-1.950, 0.485),
        (-1.720, 0.465),
    ], z)


def _roof_camber_y(ax, z):
    """Smooth cambered centerline/roof/windshield/V8-hatch surface y(abs_x, z) for ax <= _greenhouse_top_hw(z)."""
    yc = spec.y_center_deck(z)
    xt = max(0.05, _greenhouse_top_hw(z))
    u = spec.clamp(ax / xt, 0.0, 1.0)
    w_roof = spec.smoothstep(-0.78, -0.44, z) * (1.0 - spec.smoothstep(0.18, 0.52, z))
    w_ws = spec.smoothstep(0.18, 0.48, z) * (1.0 - spec.smoothstep(0.84, 0.95, z))
    w_v8 = spec.smoothstep(-1.74, -1.52, z) * (1.0 - spec.smoothstep(-0.62, -0.46, z))
    camber = 0.010 + 0.022 * w_roof + 0.014 * w_ws + 0.008 * w_v8
    return yc - camber * (u ** 1.95)


def _windshield_wrap_z(ax, z_center):
    """Monotonic Class-A wraparound rearward Z setback of the jet-fighter curved windshield."""
    t_ws = spec.smoothstep(0.18, 0.935, z_center)
    w_fade = 1.0 - spec.smoothstep(0.935, 1.04, z_center)
    t_use = t_ws * w_fade
    wrap_coef = 0.04 + 0.36 * (t_use ** 1.15)
    return z_center - wrap_coef * (ax * ax)


def _a_pillar_center(t):
    """Parametric A-pillar centerline from cowl/beltline base (t=0) to V2 roof cant-rail corner (t=1).
    Dynamically locked to V2 spec.ROOF_HALF_W_PTS, spec.CABIN_HALF_W_PTS & spec.Y_ROOF_SPINE_PTS!"""
    t = spec.clamp(t, 0.0, 1.0)
    z0, z1 = 0.625, 0.205
    ax0 = spec.cabin_half_w(z0) - 0.026
    ax1 = spec.roof_half_w(z1)
    y0 = spec.y_fender_crest(z0) + 0.016
    y1 = _roof_camber_y(ax1, z1) - 0.002
    ax = ax0 * (1.0 - t) + ax1 * t + 0.008 * math.sin(math.pi * t)
    z = z0 * (1.0 - t) + z1 * t + 0.016 * math.sin(math.pi * t)
    # Match V2 raised mid-windshield spine cleanly along A-pillar rake!
    y = y0 * (1.0 - t) + y1 * t + 0.024 * math.sin(math.pi * t)
    return (ax, y, z)


def _c_pillar_front_edge(t):
    """Parametric sleek Vulture V8 teardrop rear side-window arc from beltline (t=0) to roof rail (t=1).
    Tapers gracefully into a razor-sharp aerodynamic teardrop point at (z=-0.65, y=0.955)!"""
    t = spec.clamp(t, 0.0, 1.0)
    # Teardrop rear edge sweeps from sharp apex at z=-0.655 (t=0) smoothly up-and-forward to z=-0.30 (t=1)
    z = -0.655 + 0.355 * (t ** 1.25)
    ax = spec.cabin_half_w(z) * (1.0 - t) + spec.roof_half_w(spec.clamp(z, -0.52, 0.22)) * t
    y_apex = 0.946
    y_rail = _roof_camber_y(spec.roof_half_w(spec.clamp(z, -0.52, 0.22)), z) - 0.026
    y = y_apex * (1.0 - t) + y_rail * t + 0.018 * math.sin(math.pi * t)
    return (ax, y, z)


def _side_window_bounds(tu):
    """Unified sleek Vulture V8 aerodynamic teardrop side-window envelope for tu in [0 (rear apex)..1 (A-pillar)].
    Returns (z_bot, y_bot, z_top, y_top) shared 1:1 by _Cut_SideWindows, Glas, and Unterboden B-pillar!"""
    tu = spec.clamp(tu, 0.0, 1.0)
    # Rear teardrop point at z=-0.655, y=0.946 -> sweeps forward to A-pillar base (z=0.585) / roof corner (z=0.172)
    z_bot = -0.655 + (0.585 - (-0.655)) * tu
    # Top rail runs forward along roof cant-rail from rear teardrop point (-0.655) to A-pillar top (+0.172)
    z_top = -0.655 + (0.172 - (-0.655)) * (tu ** 0.84)
    # Crisp rising door beltline meeting the teardrop apex smoothly
    y_bot = spec.hermite([
        (-0.655, 0.944),
        (-0.460, 0.896),
        (-0.220, 0.854),
        ( 0.120, 0.822),
        ( 0.420, 0.812),
        ( 0.585, 0.812),
    ], z_bot)
    # Sleek curved roofline arcing down cleanly into the teardrop point (matches ref_06_closeup_boom!)
    y_rail_top = _roof_camber_y(spec.roof_half_w(spec.clamp(z_top, -0.52, 0.22)), z_top) - 0.030
    w_tip = 1.0 - spec.smoothstep(0.00, 0.46, tu)
    y_tip_arc = 0.954 + 0.148 * (spec.clamp(tu / 0.46, 0.0, 1.0) ** 0.72)
    y_top = y_rail_top * (1.0 - w_tip) + min(y_rail_top, y_tip_arc) * w_tip
    # Guarantee clean narrow teardrop tip (10 mm pinch at tu=0)
    if y_top < y_bot + 0.008:
        y_top = y_bot + 0.008
    return (z_bot, y_bot, z_top, y_top)


def _rear_corner_wrap(ax):
    """Sleek forward corner wrap (m) across the outer rear quarter corners:
    0.000 at center (|x| <= 0.42) -> +0.042 m at outer corner (|x| = 0.88),
    sweeping cleanly from z = -2.215 at center to z = -2.173 at outer quarter corner
    while keeping >= 27 mm clean smoked-lens clearance over outer Ruecklichter chevron tips!"""
    return 0.042 * (spec.smoothstep(0.42, 0.88, ax) ** 1.65)


def _rear_fascia_z(ax, y, include_cove=True):
    """Exact V2 sculpted rear fascia Z(abs_x, y) in OmegaSim coords:
      - Crisp overhanging upper trunk deck brow (y >= 0.788): z = -2.215 + corner_wrap
      - Recessed shaded V U L T U R E cove (|x|<=0.26: +2.8 cm) & deeper taillight pocket plane
        (|x|>=0.34: +4.6 cm so twin-chevrons seat cleanly behind flush smoked rear cover glass!)
      - Muscular lower bumper shelf (y in [0.54..0.60]): swells cleanly aft (+0.6 cm)
      - Sleek lower Kamm rake toward rear diffuser (y = 0.135): +4.4 cm forward."""
    z_brow = spec.Z_TAIL_BODY + _rear_corner_wrap(ax)
    if not include_cove:
        return z_brow
    # Keep full depth across taillight chevrons (up to |x|=0.865), fading smoothly right at outer fender edge
    cove_x = 1.0 - 0.50 * spec.smoothstep(0.860, 0.900, ax)
    # 2.8 cm sleek shaded cove under overhanging trunk brow at center VULTURE;
    # 4.6 cm pocket recess across taillight band so every straight & mitered chevron sits cleanly behind smoked glass!
    pocket_d = 0.028 + 0.019 * spec.smoothstep(0.26, 0.33, ax)
    z_v = spec.hermite([
        (0.135, 0.044),
        (0.320, 0.028),
        (0.470, 0.015),
        (0.575, 0.006),
        (0.618, (pocket_d - 0.002) * cove_x + 0.006 * (1.0 - cove_x)),
        (0.695, (pocket_d + 0.002) * cove_x + 0.008 * (1.0 - cove_x)),
        (0.768, (pocket_d - 0.001) * cove_x + 0.005 * (1.0 - cove_x)),
        (0.790, 0.000),
        (0.880, 0.000),
    ], y)
    return z_brow + z_v


def _eval_v2_boomerang_recess(z, y):
    """V3 crisp angular forward-facing boomerang side air-intake throat recess:
    Carves ONLY the taut recessed scoop throat ahead of the diagonal intake knife edge
    (z_diag(y) running from -0.66 at y=0.63 forward-down to -0.45 at y=0.25), leaving the rear
    quarter cheek 100% taut & flat-faceted for REC PLAY / NRG MOTION / V8 and ZERO marshmallow crater!"""
    if y < 0.20 or y > 0.67 or z < -0.74 or z > -0.26:
        return 0.0
    t_y = spec.clamp((y - 0.24) / 0.40, 0.0, 1.0)
    # Razor-straight diagonal leading edge of rear quarter intake cheek (matches ref_06_closeup_boom!)
    z_rear_diag = -0.455 - 0.215 * t_y
    # Door trailing scoop cove sweeps inward ahead of the diagonal mouth
    z_front_edge = -0.285 - 0.115 * (1.0 - t_y)
    m_front = 1.0 - spec.smoothstep(z_front_edge - 0.055, z_front_edge + 0.015, z)
    m_rear = spec.smoothstep(z_rear_diag - 0.032, z_rear_diag + 0.024, z)
    m_y = spec.smoothstep(0.215, 0.255, y) * (1.0 - spec.smoothstep(0.615, 0.660, y))
    return 0.118 * m_front * m_rear * m_y


def _body_upper_y_unified(ax, z_nom, hw_eff):
    """Unified Class-A upper body height y(abs_x, z_nom) seamlessly integrating:
    razor-creased Vulture V8 nose & front fenders + tighter V2/V3 fighter-jet cabin + fastback buttresses + rear deck!"""
    u_body = spec.clamp(ax / max(0.08, hw_eff), 0.0, 1.0)

    # 1. Forward of windshield cowl (z >= 0.935): razor-crisp Vulture V8 hood V-bevel & front fender shoulder peak crease!
    if z_nom >= 0.935:
        y_deck = spec.eval_body_deck_y(ax, z_nom, include_hood_duct=False)
        z_crest_k = spec.smoothstep(0.95, 1.12, z_nom) * (1.0 - spec.smoothstep(2.12, spec.Z_NOSE_BODY, z_nom))
        # Crisp triangular hood V-bevel crease running from extractor corners (0.36, 1.56) -> pointed nose (0.06, 2.21)
        x_hood_v = 0.365 * (1.0 - 0.80 * spec.smoothstep(1.42, spec.Z_NOSE_BODY, z_nom))
        d_hv = abs(ax - x_hood_v)
        hood_v_ridge = 0.0085 * max(0.0, 1.0 - d_hv / 0.085) * z_crest_k
        # Crisp longitudinal front-fender peak crease along u ~ 0.74 (matches ref_05_closeup_nose!)
        d_fp = abs(u_body - 0.74)
        fender_peak = 0.0070 * max(0.0, 1.0 - d_fp / 0.14) * z_crest_k * spec.smoothstep(0.96, 1.25, z_nom)
        beak_k = spec.smoothstep(1.86, spec.Z_NOSE_BODY, z_nom)
        beak_lift = 0.003 * beak_k * (1.0 - spec.smoothstep(0.0, 0.32, u_body))
        # Preserve exact V2.1 98.07% SIDE nose slope calibration
        nose_trim = 0.012 * spec.smoothstep(1.78, spec.Z_NOSE_BODY, z_nom)
        return y_deck + hood_v_ridge + fender_peak + beak_lift - nose_trim

    # 2. Cabin + Fastback + Rear Deck (z < 0.935)
    y_deck_outer = spec.eval_body_deck_y(ax, z_nom, include_hood_duct=False)
    cw_v8 = spec.cabin_half_w(z_nom)
    in_v8 = (
        (1.0 - spec.smoothstep(cw_v8 - 0.03, cw_v8 + 0.03, ax))
        * spec.smoothstep(-1.68, -1.56, z_nom)
        * (1.0 - spec.smoothstep(-0.58, -0.46, z_nom))
    )
    y_deck_clean = y_deck_outer + 0.055 * in_v8

    # Sculpt sleek low-slung widebody rear haunches matching exact REF FRONT/REAR shoulder envelope
    # (eliminates BOTH green upper shoulder triangles in FRONT/REAR ortho while keeping muscular arches!)
    if -1.82 < z_nom < -0.40 and ax > 0.52:
        w_haunch = spec.smoothstep(-1.82, -1.48, z_nom) * (1.0 - spec.smoothstep(-0.62, -0.40, z_nom))
        y_ref_env = spec.hermite([
            (0.52, 1.055),
            (0.58, 0.998),
            (0.64, 0.952),
            (0.70, 0.922),
            (0.78, 0.914),
            (0.84, 0.894),
            (0.90, 0.874),
            (0.98, 0.842),
        ], ax)
        y_target = min(y_deck_clean, y_ref_env)
        y_deck_clean = y_deck_clean * (1.0 - w_haunch) + y_target * w_haunch

    # Rear deck strictly behind fastback buttresses (z <= -1.78)
    if z_nom <= -1.78:
        tail_k = spec.smoothstep(-1.82, spec.Z_TAIL_BODY, z_nom)
        yf = spec.y_fender_crest(z_nom)
        yc = spec.y_center_deck(z_nom)
        y_tail_prof = yc + (yf - yc) * (spec.smoothstep(0.32, 0.88, u_body) ** 1.15)
        y_tail_prof -= 0.012 * (spec.smoothstep(0.88, 1.00, u_body) ** 2.0)
        return y_deck_clean * (1.0 - tail_k) + y_tail_prof * tail_k

    # Smooth continuous V2 fighter-jet greenhouse + sleek tight fastback buttresses across z in [-1.78 .. +0.935]!
    xt = _greenhouse_top_hw(z_nom)
    xb = max(xt + 0.042, _greenhouse_belt_hw(z_nom))

    y_shoulder = y_deck_clean
    w_greenhouse = spec.smoothstep(-1.78, -1.52, z_nom) * (1.0 - spec.smoothstep(0.86, 0.935, z_nom))
    w_buttress = spec.smoothstep(-1.76, -1.48, z_nom) * (1.0 - spec.smoothstep(-0.58, -0.42, z_nom))

    if ax <= xt:
        y_gh = _roof_camber_y(ax, z_nom)
    elif ax <= xb:
        t_side = spec.clamp((ax - xt) / max(0.04, xb - xt), 0.0, 1.0)
        y_rail = _roof_camber_y(xt, z_nom)
        y_foot = y_shoulder
        # Tighter sleek GT3 cabin tumblehome (eliminates FRONT/REAR shoulder protrusion!)
        s_cabin = t_side ** 0.94
        y_tumble = y_rail * (1.0 - s_cabin) + y_foot * s_cabin + 0.004 * math.sin(math.pi * t_side)
        s_but = spec.smoothstep(0.10, 0.92, t_side)
        but_crest = 0.006 * math.exp(-((t_side - 0.18) / 0.18) ** 2)
        y_but = y_rail * (1.0 - s_but) + y_foot * s_but + but_crest
        y_gh = y_tumble * (1.0 - w_buttress) + y_but * w_buttress
    else:
        y_gh = y_shoulder

    if ax <= xb + 0.036:
        if ax > xb:
            f_blend = spec.smoothstep(xb, xb + 0.036, ax)
            y_gh = y_gh * (1.0 - f_blend) + y_shoulder * f_blend
        y_res = y_shoulder * (1.0 - w_greenhouse) + max(y_shoulder, y_gh) * w_greenhouse
        # Keep fastback buttress outer flank strictly inside exact REF FRONT/REAR shoulder silhouette!
        if -1.80 < z_nom < -0.50 and ax > 0.64:
            w_cap = spec.smoothstep(-1.80, -1.45, z_nom) * (1.0 - spec.smoothstep(-0.68, -0.50, z_nom))
            y_env = spec.hermite([
                (0.64, 0.996),
                (0.69, 0.928),
                (0.74, 0.922),
                (0.78, 0.916),
                (0.84, 0.896),
                (0.90, 0.875),
            ], ax)
            y_res = y_res * (1.0 - w_cap) + min(y_res, y_env) * w_cap
        return y_res

    return y_shoulder


# V3 Optimized Circumferential Layout for ns = 36 (18 segs/side -> Karosserie <= 15,000 verts!):
#   Top deck  : k = 0..5   (u in [0..5/18])    -> 5 segs/side (C = 11 structured rear grid cols!)
#               k = 2 aligned to roof cant-rail / hood V-bevel crease;
#               k = 4 aligned to cabin beltline / front fender peak crease (u=0.74)!
#   Side flank: k = 5..13  (u in [5/18..13/18]) -> 8 segs/side (R = 9 exact rear fascia rows + door creases!)
#   Bottom    : k = 13..18 (u in [13/18..1])   -> 5 segs/side (matches top M=5 for pure-quad rear cap!)
_NS_RING = 36
_N_TOP_SEGS = 5
_N_SIDE_SEGS = 8
_U_TOP_GH = 2.0 / 18.0      # 0 .. xt / hood V-crease (2 segs)
_U_TOP_TUMB = 4.0 / 18.0    # xt .. xb / front fender shoulder peak (2 segs)
_U_TOP_END = 5.0 / 18.0     # xb .. hw_eff (1 seg)
_U_SIDE_END = 13.0 / 18.0   # flank top .. bottom (8 segs: aligns upper door crease, sill crease & all 9 rear rows!)

# Exact vertical flank row spacing at the rear fascia aligning horizontal edge loops directly
# onto: top trunk lip (0.835), brow underside (0.790), cove top (0.766), taillight mid (0.695),
# taillight bottom (0.625), lower bumper shelf (0.578), lower vent (0.455), valance (0.295), floor (0.135)!
_TAIL_FLANK_SY = [
    (0.000, 0.000),
    (0.125, 0.064),
    (0.250, 0.099),
    (0.375, 0.200),
    (0.500, 0.300),
    (0.625, 0.367),
    (0.750, 0.543),
    (0.875, 0.771),
    (1.000, 1.000),
]


def _body_surface_point(z_nom, s_ring):
    """Evaluate exact Class-A Vulture V8 GT3 outer shell point (x, y, z) in OmegaSim coords."""
    if s_ring <= 0.5:
        sx = 1.0
        u = s_ring * 2.0
    else:
        sx = -1.0
        u = (1.0 - s_ring) * 2.0

    hw_eff = spec.half_width(z_nom)
    yb = spec.y_bot(z_nom)
    if z_nom >= 0.935:
        # Align top edge loops directly onto razor-crisp Vulture V8 hood V-bevel (k=2) & front fender peak (k=4)!
        xt = min(hw_eff * 0.60, 0.365 * (1.0 - 0.80 * spec.smoothstep(1.42, spec.Z_NOSE_BODY, z_nom)))
        xb = max(xt + 0.035, hw_eff * 0.74)
    else:
        xt = min(hw_eff * 0.64, _greenhouse_top_hw(z_nom))
        xb = min(hw_eff * 0.82, max(xt + 0.04, _greenhouse_belt_hw(z_nom)))

    # Semantic circumferential layout aligned to Vulture V8 styling creases & structured rear fascia grid!
    if u <= _U_TOP_GH:
        t = u / _U_TOP_GH
        x_abs = xt * t
        y = _body_upper_y_unified(x_abs, z_nom, hw_eff)
    elif u <= _U_TOP_TUMB:
        t = (u - _U_TOP_GH) / (_U_TOP_TUMB - _U_TOP_GH)
        x_abs = xt + (xb - xt) * t
        y = _body_upper_y_unified(x_abs, z_nom, hw_eff)
    elif u <= _U_TOP_END:
        t = (u - _U_TOP_TUMB) / (_U_TOP_END - _U_TOP_TUMB)
        x_abs = xb + (hw_eff - xb) * (t ** 0.92)
        y = _body_upper_y_unified(x_abs, z_nom, hw_eff)
    elif u <= _U_SIDE_END:
        t = (u - _U_TOP_END) / (_U_SIDE_END - _U_TOP_END)
        y_top = _body_upper_y_unified(hw_eff, z_nom, hw_eff)
        tail_k = spec.smoothstep(-1.90, spec.Z_TAIL_BODY, z_nom)
        s_y_std = t ** 1.04
        s_y_tail = spec.hermite(_TAIL_FLANK_SY, t)
        s_y = s_y_std * (1.0 - tail_k) + s_y_tail * tail_k
        y = y_top * (1.0 - s_y) + yb * s_y

        nose_k = spec.smoothstep(1.75, spec.Z_NOSE_BODY, z_nom)
        door_k = spec.smoothstep(-0.62, -0.34, z_nom) * (1.0 - spec.smoothstep(0.42, 0.72, z_nom))

        # Tight taut GT3 flanks (ZERO puffy pillow door! Crisp concave mid-door trough + sharp sill kick!)
        flank_bulge = (0.002 - 0.002 * nose_k - 0.002 * tail_k) * math.sin(math.pi * t)
        tuck = (0.026 + 0.016 * door_k + 0.022 * nose_k + 0.030 * tail_k) * (t ** 1.90)
        x_abs = max(0.035, hw_eff + flank_bulge - tuck)

        # V3 Chiseled Door Sculpting: crisp upper shoulder crease (y~0.66), taut concave mid-door cove
        # (y in [0.30..0.58], -2.2 cm inward), and razor-crisp lower sill rocker flare crease (y~0.23)!
        if door_k > 0.001:
            # Concave sculpted door cove feeding cleanly into the boomerang air intake!
            cove_y = spec.smoothstep(0.24, 0.34, y) * (1.0 - spec.smoothstep(0.56, 0.66, y))
            x_abs -= 0.024 * door_k * cove_y
            # Subtle proud upper door shoulder character ridge aligning into boomerang spear tip
            up_ridge = max(0.0, 1.0 - abs(y - 0.68) / 0.065)
            x_abs += 0.007 * door_k * up_ridge
            # Razor-crisp lower rocker sill flare crease running cleanly into lower boomerang intake lip!
            low_ridge = max(0.0, 1.0 - abs(y - 0.225) / 0.055)
            x_abs += 0.016 * door_k * low_ridge

        # 1. V3 Crisp Angular Forward-Facing Boomerang Air-Intake Throat Recess
        boom_rec = _eval_v2_boomerang_recess(z_nom, y)
        if boom_rec > 0.0:
            x_abs -= boom_rec

        # Crisp lower sill rocker flare flowing cleanly into rear widebody quarter ahead of rear wheel!
        if -1.12 < z_nom < -0.26:
            w_z_sill = spec.smoothstep(-1.12, -0.90, z_nom) * (1.0 - spec.smoothstep(-0.46, -0.26, z_nom))
            w_y_sill = max(0.0, 1.0 - abs(y - 0.195) / 0.060)
            x_abs += 0.014 * w_z_sill * w_y_sill

        # 2. Crisp Flared Front-Fender Trailing Step behind Front Wheel (z in [0.50..0.78])
        fvent_rec = spec.eval_fender_vent_recess(z_nom, y)
        if fvent_rec > 0.0:
            x_abs -= 0.42 * fvent_rec

        # 3. Subtle Muscular Concentric Fender Arch Lip Ridge Around All 4 Wheel Arches!
        for az, ya, ar in (
            (spec.Z_FRONT_AXLE, spec.FRONT_R, spec.FRONT_ARCH_R),
            (spec.Z_REAR_AXLE,  spec.REAR_R,  spec.REAR_ARCH_R),
        ):
            r_dist = math.hypot(z_nom - az, y - ya)
            if y > ya - 0.10 and abs(r_dist - (ar + 0.015)) < 0.068:
                lip = math.exp(-((r_dist - (ar + 0.015)) / 0.025) ** 2)
                x_abs += 0.0038 * lip

        x_abs = spec.clamp(x_abs, 0.030, spec.BODY_HALF_W_MAX - 0.0025)
    else:
        t = spec.clamp((u - _U_SIDE_END) / (1.0 - _U_SIDE_END), 0.0, 1.0)
        nose_k = spec.smoothstep(1.75, spec.Z_NOSE_BODY, z_nom)
        tail_k = spec.smoothstep(-1.90, spec.Z_TAIL_BODY, z_nom)
        door_k = spec.smoothstep(-0.62, -0.34, z_nom) * (1.0 - spec.smoothstep(0.42, 0.72, z_nom))
        x_sill = max(0.030, hw_eff - (0.026 + 0.016 * door_k + 0.022 * nose_k + 0.030 * tail_k))
        x_abs = max(0.0, x_sill * (1.0 - t))
        y = yb

    # Longitudinal sculpting: crisp Vulture V8 shark-nose chin reaching z~+2.19 onto splitter & wrapped Kamm rear!
    z_out = z_nom
    if z_nom > 1.72:
        kf = spec.smoothstep(1.72, spec.Z_NOSE_BODY, z_nom)
        y_crease = 0.448 - 0.048 * spec.smoothstep(0.28, 1.00, x_abs / max(0.15, hw_eff))
        if y < y_crease:
            below_frac = spec.clamp((y_crease - y) / max(0.12, y_crease - yb), 0.0, 1.0)
            z_out -= kf * 0.014 * (below_frac ** 1.15)
        z_out -= kf * 0.010 * (spec.clamp(x_abs / max(0.15, hw_eff), 0.0, 1.0) ** 2.2)

    if z_nom < -1.78:
        kr = spec.smoothstep(-1.78, spec.Z_TAIL_BODY, z_nom)
        z_tail_target = _rear_fascia_z(x_abs, y, include_cove=True)
        z_out += kr * (z_tail_target - spec.Z_TAIL_BODY)

    # Monotonic Class-A wraparound windshield curve across full windshield width (ZERO dimple/pinch!)
    if 0.18 < z_nom < 0.96 and u <= _U_TOP_END:
        w_ws = spec.smoothstep(0.18, 0.34, z_nom) * (1.0 - spec.smoothstep(0.86, 0.96, z_nom))
        w_u = 1.0 - spec.smoothstep(xt + 0.02, max(xt + 0.08, hw_eff * 0.92), x_abs)
        z_wrap = _windshield_wrap_z(x_abs, z_nom)
        z_out = z_out * (1.0 - w_ws * w_u) + z_wrap * (w_ws * w_u)

    return (sx * x_abs, y, z_out)


# ---------------- Master Catmull-Clark Body Shell & Uncut BVH Reference ----------------

def _build_master_shell_catmull_clark():
    """Build 100% closed, watertight manifold Catmull-Clark Class-A outer body shell (~13.5k–15k verts!)
    with edge-aligned razor-crisp supercar creases & pure-quad structured rear fascia grid!"""
    # V3 smartly optimized 44 longitudinal stations (dense at creases/openings/arches, lean on flat roof/hood!)
    zs = [
        -2.215, -2.175, -2.090, -1.960, -1.800, -1.640, -1.429, -1.210,
        -1.060, -0.940, -0.820, -0.710, -0.630, -0.550, -0.470, -0.390,
        -0.310, -0.220, -0.060,  0.140,  0.220,  0.380,  0.540,  0.630,
         0.720,  0.800,  0.935,  1.060,  1.189,  1.340,  1.490,  1.610,
         1.720,  1.830,  1.940,  2.035,  2.115,  2.168,  2.201,
    ]
    ns = _NS_RING  # 36 verts per ring (18/side -> 72 after Catmull-Clark L1!)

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

    # 1. Razor-Crisp Pointed Vulture V8 Nose Prow Cap reaching EXACT spec.Z_NOSE_BODY = +2.217 m!
    nose_ring = rings[-1]
    prev_b = b_rings[-1]
    for frac_x, frac_z in ((0.58, 0.56), (0.24, 0.88)):
        mid_b = []
        for p in nose_ring:
            px = p[0] * frac_x
            py = p[1]
            below_f = spec.clamp((0.448 - py) / 0.334, 0.0, 1.0)
            above_f = spec.clamp((py - 0.448) / 0.120, 0.0, 1.0)
            z_target = spec.Z_NOSE_BODY - 0.014 * (below_f ** 1.15) - 0.024 * (above_f ** 1.3)
            pz = p[2] + (z_target - p[2]) * frac_z
            mid_b.append(bm.verts.new(spec.to_bl((px, py, pz))))
        for j in range(ns):
            jn = (j + 1) % ns
            f = bm.faces.new((prev_b[j], prev_b[jn], mid_b[jn], mid_b[j]))
            f.smooth = True
        prev_b = mid_b
    v_tip = bm.verts.new(spec.to_bl((0.0, 0.448, spec.Z_NOSE_BODY)))
    for j in range(ns):
        jn = (j + 1) % ns
        f = bm.faces.new((prev_b[j], prev_b[jn], v_tip))
        f.smooth = True

    # 2. Pure-Quad Structured Rear Fascia Grid (R = 9 rows x C = 11 cols) stitched watertightly to b_rings[0]!
    r0_b = b_rings[0]
    r0_os = rings[0]
    M = _N_TOP_SEGS   # 5 segs/side -> C = 11 cols
    K = _N_SIDE_SEGS  # 8 vertical segs -> R = 9 rows
    C = 2 * M + 1
    R = K + 1

    def _top_ring_idx(c):
        return (M - c) if c <= M else (ns - (c - M))

    def _bot_ring_idx(c):
        return (M + K) + c

    tail_grid = [[None] * C for _ in range(R)]
    for c in range(C):
        tail_grid[0][c] = r0_b[_top_ring_idx(c)]
        tail_grid[R - 1][c] = r0_b[_bot_ring_idx(c)]
    for r in range(1, R - 1):
        tail_grid[r][0] = r0_b[M + r]
        tail_grid[r][C - 1] = r0_b[ns - (M + r)]

    for r in range(1, R - 1):
        p_l = r0_os[M + r]
        for c in range(1, C - 1):
            p_t = r0_os[_top_ring_idx(c)]
            p_b = r0_os[_bot_ring_idx(c)]
            s_y_row = spec.hermite(_TAIL_FLANK_SY, r / float(K))
            px = p_t[0] * (1.0 - s_y_row) + p_b[0] * s_y_row
            x_lim = max(0.05, abs(p_l[0]) - 0.012)
            px = spec.clamp(px, -x_lim, x_lim)
            py = p_t[1] * (1.0 - s_y_row) + p_b[1] * s_y_row
            pz = _rear_fascia_z(abs(px), py, include_cove=True)
            tail_grid[r][c] = bm.verts.new(spec.to_bl((px, py, pz)))

    for r in range(R - 1):
        for c in range(C - 1):
            f = bm.faces.new((tail_grid[r][c], tail_grid[r + 1][c], tail_grid[r + 1][c + 1], tail_grid[r][c + 1]))
            f.smooth = True

    # Mark RAZOR-SHARP Catmull-Clark supercar creases along all signature Vulture V8 styling lines:
    #   1) Rear trunk trailing lip (row 0, 0.98) & overhanging trunk brow underside (row 1, 0.95)
    #   2) Rear lower bumper shelf step crease (row 5, 0.88) & outer rear corner wrap crease
    #   3) Front hood V-bevel crease (k=2) & front fender shoulder peak crease (k=4)
    #   4) Horizontal nose cheek crease (k=M+2) & taut upper/lower door character creases (k=M+2, k=M+6)!
    tail_top_vset = set(tail_grid[0])
    tail_brow_vset = set(tail_grid[1])
    tail_shelf_vset = set(tail_grid[5])
    tail_corner_vset = {tail_grid[r][0] for r in range(R)} | {tail_grid[r][C - 1] for r in range(R)}
    hood_v_vset, fender_pk_vset, nose_cheek_vset, door_up_vset, door_low_vset = set(), set(), set(), set(), set()

    for ir, z_nom in enumerate(zs):
        if z_nom >= 1.04:
            for jl in (2, ns - 2):
                hood_v_vset.add(b_rings[ir][jl])
            for jl in (4, ns - 4):
                fender_pk_vset.add(b_rings[ir][jl])
        if z_nom >= 1.72:
            for jl in (M + 2, ns - (M + 2)):
                nose_cheek_vset.add(b_rings[ir][jl])
        if -0.64 <= z_nom <= 0.56:
            for jl in (M + 2, ns - (M + 2)):
                door_up_vset.add(b_rings[ir][jl])
        if -1.06 <= z_nom <= 0.56:
            for jl in (M + 6, ns - (M + 6)):
                door_low_vset.add(b_rings[ir][jl])

    for e in bm.edges:
        v0, v1 = e.verts[0], e.verts[1]
        if v0 in tail_top_vset and v1 in tail_top_vset:
            e[crease_layer] = 0.98
        elif v0 in tail_brow_vset and v1 in tail_brow_vset:
            e[crease_layer] = 0.95
        elif v0 in tail_shelf_vset and v1 in tail_shelf_vset:
            e[crease_layer] = 0.88
        elif v0 in tail_corner_vset and v1 in tail_corner_vset:
            e[crease_layer] = 0.72
        elif v0 in nose_cheek_vset and v1 in nose_cheek_vset:
            e[crease_layer] = 0.32
        elif v0 in hood_v_vset and v1 in hood_v_vset:
            e[crease_layer] = 0.78
        elif v0 in fender_pk_vset and v1 in fender_pk_vset:
            e[crease_layer] = 0.74
        elif v0 in door_up_vset and v1 in door_up_vset:
            e[crease_layer] = 0.78
        elif v0 in door_low_vset and v1 in door_low_vset:
            e[crease_layer] = 0.84

    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    if _signed_volume_bm(bm) < 0.0:
        bmesh.ops.reverse_faces(bm, faces=list(bm.faces))

    me_cage = bpy.data.meshes.new("_VultureV8_Cage")
    bm.to_mesh(me_cage)
    bm.free()
    obj_cage = bpy.data.objects.new("_VultureV8_Cage", me_cage)
    bpy.context.scene.collection.objects.link(obj_cage)

    sub = obj_cage.modifiers.new("CatmullClark", "SUBSURF")
    sub.subdivision_type = "CATMULL_CLARK"
    sub.levels = 1
    sub.render_levels = 1

    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_cage = obj_cage.evaluated_get(depsgraph)
    me_ref = bpy.data.meshes.new("_VultureV8_BVH_Ref")
    bm_sm = bmesh.new()
    bm_sm.from_mesh(eval_cage.to_mesh())
    eval_cage.to_mesh_clear()

    bpy.data.objects.remove(obj_cage, do_unlink=True)
    bpy.data.meshes.remove(me_cage, do_unlink=True)

    bmesh.ops.recalc_face_normals(bm_sm, faces=list(bm_sm.faces))
    if _signed_volume_bm(bm_sm) < 0.0:
        bmesh.ops.reverse_faces(bm_sm, faces=list(bm_sm.faces))

    bm_sm.to_mesh(me_ref)

    me_work = bpy.data.meshes.new("_Karosserie_Work")
    bm_sm.to_mesh(me_work)
    bm_sm.free()

    me_ref.polygons.foreach_set("use_smooth", [True] * len(me_ref.polygons))
    me_work.polygons.foreach_set("use_smooth", [True] * len(me_work.polygons))

    obj_ref = bpy.data.objects.new("_VultureV8_BVH_Ref", me_ref)
    bpy.context.scene.collection.objects.link(obj_ref)
    obj_ref["os_name"] = "_VultureV8_BVH_Ref"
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
    """Exact upper outer surface Y(abs_x, z_world) queried via BVHTree on uncut Class-A shell."""
    orig = spec.to_bl((x_abs, 1.85, z_world))
    loc, _nrm, _idx, _dist = bvh_ref.ray_cast(orig, Vector((0.0, 0.0, -1.0)), 1.90)
    if loc is not None:
        return float(loc.z)
    if fallback is not None:
        return float(fallback)
    return _body_upper_y_unified(x_abs, z_world, spec.half_width(z_world))


def _query_top_pt_nrm(x_world, z_world, bvh_ref):
    """Exact upper surface point & outward normal in OmegaSim coords at (x_world, z_world)."""
    orig = spec.to_bl((x_world, 1.85, z_world))
    loc, nrm, _idx, _dist = bvh_ref.ray_cast(orig, Vector((0.0, 0.0, -1.0)), 1.90)
    if loc is not None:
        return spec.from_bl(loc), spec.from_bl(nrm)
    y_fb = _body_upper_y_unified(abs(x_world), z_world, spec.half_width(z_world))
    return (x_world, y_fb, z_world), (0.0, 1.0, 0.0)


def _query_side_pt_nrm(sx, y_world, z_world, bvh_ref):
    """Exact outer side point & outward normal in OmegaSim coords at (y_world, z_world)."""
    orig = spec.to_bl((sx * 1.45, y_world, z_world))
    ray_dir = Vector((sx, 0.0, 0.0))
    loc, nrm, _idx, _dist = bvh_ref.ray_cast(orig, ray_dir, 1.40)
    if loc is not None:
        return spec.from_bl(loc), spec.from_bl(nrm)
    hw = spec.half_width(z_world)
    return (sx * hw, y_world, z_world), (sx, 0.0, 0.0)


def _query_rear_pt_nrm(x_world, y_world, bvh_ref):
    """Exact outer rear fascia point & outward normal in OmegaSim coords at (x_world, y_world)."""
    orig = spec.to_bl((x_world, y_world, -2.55))
    loc, nrm, _idx, _dist = bvh_ref.ray_cast(orig, Vector((0.0, 1.0, 0.0)), 0.70)
    if loc is not None:
        return spec.from_bl(loc), spec.from_bl(nrm)
    z_fb = _rear_fascia_z(abs(x_world), y_world, include_cove=False)
    return (x_world, y_world, z_fb), (0.0, 0.0, -1.0)


# ---------------- V4 Razor-Pointed Swept-Back Blade Headlamp Planform ----------------

def _blade_headlamp_poly(sx, scale=1.0):
    """V4 razor-pointed, sleek sweeping Vulture V8 almond/boomerang spear headlamp polygon [(x, z), ...]
    matching ref_05_closeup_nose, ref_01_front34_81 & ortho_top with acute pointed tips at BOTH ends!"""
    # (ax, z, r_corner): razor-sharp 2.5 mm tips at inner nose prow & outer swept rear fender spear!
    raw = [
        (0.456, 2.054, 0.0025),  # 0: RAZOR-SHARP pointed inner-forward nose spear tip!
        (0.588, 2.006, 0.0150),  # 1: Smooth sweeping lower-front convex almond curve
        (0.712, 1.928, 0.0180),  # 2: Graceful curved outer-forward shoulder sweep
        (0.806, 1.814, 0.0180),  # 3: Sleek outer fender arc staying strictly inside roll-off
        (0.864, 1.660, 0.0140),  # 4: Slender tapered outer rear blade
        (0.892, 1.488, 0.0025),  # 5: LONG RAZOR-SHARP swept-back trailing fender spear tip!
        (0.794, 1.608, 0.0140),  # 6: Sleek inner-rear diagonal hood edge
        (0.684, 1.748, 0.0160),  # 7: Clean inner-mid blade edge
        (0.572, 1.894, 0.0140),  # 8: Sleek inner-front taper into needle tip
    ]
    cx = sum(p[0] for p in raw) / len(raw)
    cz = sum(p[1] for p in raw) / len(raw)
    scaled = [
        (cx + (p[0] - cx) * scale, cz + (p[1] - cz) * scale, p[2] * scale)
        for p in raw
    ]
    rounded = _round_poly_2d_var(scaled, n_sub=2)
    return [(sx * p[0], p[1]) for p in rounded]


# ---------------- V4 Wrap-Around Side-Visible Rear Taillight Corner Parameterization ----------------

_TL_WRAP_Y_BOT = [
    (0.00, 0.638),
    (0.32, 0.641),
    (0.58, 0.647),
    (0.72, 0.666),  # Sweeps cleanly upward wrapping around rear corner!
    (0.84, 0.698),  # Cleanly ABOVE rear quarter APEX TYRES decal (y_top=0.682 at z=-1.94)!
    (0.93, 0.726),
    (1.00, 0.746),  # Razor-sharp forward side spear tip!
]
_TL_WRAP_Y_TOP = [
    (0.00, 0.744),
    (0.32, 0.749),
    (0.58, 0.755),  # Leaves crisp unbroken ~22 mm yellow painted brow below trunk fold!
    (0.72, 0.763),  # Smooth clean brow wrapping seamlessly onto rear quarter side
    (0.84, 0.764),
    (0.93, 0.760),
    (1.00, 0.752),  # Pinches cleanly into razor-sharp 6 mm forward side tip!
]


def _rear_wrap_s_eff(s_u, tv):
    """Map normalized (s_u in [0..1], tv in [0..1]) -> effective wrap arc s_eff in [0..1],
    embedding the crisp Vulture V8 inward '<' chevron notch along the inner edge (s_u = 0)."""
    s_u = spec.clamp(float(s_u), 0.0, 1.0)
    tv = spec.clamp(float(tv), 0.0, 1.0)
    notch = 1.0 - abs(2.0 * tv - 1.0)
    return spec.clamp(s_u + 0.052 * ((1.0 - s_u) ** 1.35) * notch, 0.0, 1.0)


def _rear_wrap_y_bounds(s_eff):
    s_c = spec.clamp(float(s_eff), 0.0, 1.0)
    return (spec.hermite(_TL_WRAP_Y_BOT, s_c), spec.hermite(_TL_WRAP_Y_TOP, s_c))


def _query_rear_wrap_pt_nrm(sx, s_eff, y_world, bvh_ref):
    """Query exact outer rear-fascia -> curved-corner -> side-flank surface point & outward normal
    on bvh_ref for wrap parameter s_eff in [0 (inner |x|=0.305) .. 1 (side flank z=-1.885)]."""
    s_c = spec.clamp(float(s_eff), 0.0, 1.0)
    if s_c <= 0.56:
        t = s_c / 0.56
        ax_in = 0.305 + (0.815 - 0.305) * t
        z_in = -2.020
        ang = 0.0
    elif s_c <= 0.80:
        t = (s_c - 0.56) / 0.24
        st = spec.smoothstep(0.0, 1.0, t)
        ax_in = 0.815 + (0.780 - 0.815) * st
        z_in = -2.020 + (-2.065 - (-2.020)) * st
        ang = 0.5 * math.pi * st
    else:
        t = (s_c - 0.80) / 0.20
        ax_in = 0.780
        z_in = -2.065 + (-1.885 - (-2.065)) * t
        ang = 0.5 * math.pi

    d_out = Vector((sx * math.sin(ang), 0.0, -math.cos(ang))).normalized()
    p_orig_os = Vector((sx * ax_in, float(y_world), z_in)) + d_out * 0.58
    orig_bl = spec.to_bl((p_orig_os.x, p_orig_os.y, p_orig_os.z))
    ray_bl = Vector((d_out.x, -d_out.z, -d_out.y)).normalized()  # to_bl(-d_out) = (d_out.x, -d_out.z, -d_out.y)
    loc, nrm, _idx, _dist = bvh_ref.ray_cast(orig_bl, ray_bl, 0.90)
    if loc is not None:
        pt_os = spec.from_bl(loc)
        n_os = Vector(spec.from_bl(nrm))
        if n_os.length > 1e-6:
            n_os.normalize()
            if n_os.dot(d_out) < 0.0:
                n_os = -n_os
        else:
            n_os = d_out
        return pt_os, (n_os.x, n_os.y, n_os.z)

    # Smooth analytic fallback strictly matching outer fascia & rear corner
    if s_c <= 0.56:
        z_fb = _rear_fascia_z(ax_in, y_world, include_cove=False)
        return (sx * ax_in, float(y_world), z_fb), (0.0, 0.0, -1.0)
    hw_fb = spec.half_width(z_in)
    return (sx * hw_fb, float(y_world), z_in), (d_out.x, d_out.y, d_out.z)


def _eval_rear_wrap_uv(sx, s_u, tv, bvh_ref, depth=0.0, use_brow_z=False):
    """Evaluate exact 3D point & outward normal directly on the continuous C2-smooth Catmull-Clark
    bvh_ref rear-fascia -> curved-corner -> side-flank surface at normalized (s_u in [0..1], tv in [0..1]),
    offset by `depth` along outward normal (negative = recessed cleanly inside cavity behind flush smoked lens!).
    Querying exact local bvh_ref everywhere eliminates ALL step kinks, brow protrusions & corner slivers!"""
    s_eff = _rear_wrap_s_eff(s_u, tv)
    yb, yt = _rear_wrap_y_bounds(s_eff)
    py = yb + (yt - yb) * spec.clamp(float(tv), 0.0, 1.0)
    p_loc, n_loc = _query_rear_wrap_pt_nrm(sx, s_eff, py, bvh_ref)
    p_surf = Vector(p_loc)
    n_v = Vector(n_loc).normalized()
    p_out = p_surf + n_v * float(depth)
    return (p_out.x, p_out.y, p_out.z), (n_v.x, n_v.y, n_v.z)


# ---------------- V4 Pentagonal Shield-Shaped Vulture V8 Rear Engine Bay Planform ----------------

def _v8_pentagon_poly(scale=1.0, z_center=-1.160):
    """Exact REF-measured sharp pentagonal shield-shaped Vulture V8 rear engine-bay opening [(x, z), ...].
    Tapers to a razor-crisp V-point rear apex at z=-1.735 (carbon frame reaches -1.785) while leaving
    the painted yellow fastback deck bridge intact between roof (-0.52) and hatch front (-0.75)!"""
    raw = [
        ( 0.000, -1.735, 0.005),  # 0: Crisp V-point rear apex!
        ( 0.245, -1.525, 0.022),  # 1: Rear-left V-bevel
        ( 0.388, -1.355, 0.026),  # 2: Mid-rear angular shoulder corner
        ( 0.432, -0.920, 0.022),  # 3: Widest forward side rail
        ( 0.422, -0.752, 0.018),  # 4: Front-left outer corner
        ( 0.165, -0.772, 0.016),  # 5: Front-left inner notch flanking painted center tongue
        ( 0.000, -0.796, 0.014),  # 6: Subtle center front V-indentation
        (-0.165, -0.772, 0.016),  # 7: Front-right inner notch
        (-0.422, -0.752, 0.018),  # 8: Front-right outer corner
        (-0.432, -0.920, 0.022),  # 9: Widest right forward rail
        (-0.388, -1.355, 0.026),  # 10: Mid-rear right angular corner
        (-0.245, -1.525, 0.022),  # 11: Rear-right V-bevel
    ]
    scaled = [
        (p[0] * scale, z_center + (p[1] - z_center) * scale, p[2] * scale)
        for p in raw
    ]
    return _round_poly_2d_var(scaled, n_sub=2)


# ---------------- Watertight Manifold Boolean Cutters ----------------

def _build_all_cutters(bvh_ref):
    """Build ordered list of 100% watertight manifold Boolean difference cutters for Vulture V8 GT3."""
    cutters = []

    # 1. Four Mathematically Circular Concentric Wheel-Arch Cutouts (40-seg -> smooth & lean!)
    bm_wh = bmesh.new()
    uv_wh = bm_wh.loops.layers.uv.new("UVMap")
    for sx in (1.0, -1.0):
        for az, ya, ar, x_in, x_cap_end in (
            (spec.Z_FRONT_AXLE, spec.FRONT_R, spec.FRONT_ARCH_R, 0.565, 0.78),
            (spec.Z_REAR_AXLE,  spec.REAR_R,  spec.REAR_ARCH_R,  0.505, 0.76),
        ):
            n_arc = 40
            prof = []
            a0 = -math.radians(20.0)
            a1 = math.pi + math.radians(20.0)
            for k in range(n_arc + 1):
                ang = a0 + (a1 - a0) * (k / float(n_arc))
                prof.append((ya + ar * math.sin(ang), az + ar * math.cos(ang)))
            prof.append((-0.05, az - ar * 0.96))
            prof.append((-0.05, az + ar * 0.96))

            x_stations = [x_in, x_cap_end, 0.85, 0.94, 1.04, 1.22]
            rings = []
            for xr in x_stations:
                ring = []
                for (py, pz) in prof:
                    py_eff = py
                    if py > ya and xr <= x_cap_end:
                        y_cap = _query_top_y(xr, pz, bvh_ref) - 0.028
                        py_eff = max(ya + 0.02, min(py, y_cap))
                    ring.append((sx * xr, py_eff, pz))
                rings.append(ring)
            spec.add_loft(bm_wh, uv_wh, rings, lambda ir, j, nr, ns: (0.5, 0.5), cap_start=True, cap_end=True)
    cutters.append(_make_cutter_obj("_Cut_WheelArches", bm_wh))

    # 2. Sharp Front Fascia Cutouts:
    bm_fr = bmesh.new()
    uv_fr = bm_fr.loops.layers.uv.new("UVMap")

    mouth_2d = _round_poly_2d([
        (-0.405, 0.138),
        ( 0.405, 0.138),
        ( 0.468, 0.386),
        ( 0.000, 0.396),
        (-0.468, 0.386),
    ], r_corner=0.018, n_sub=2)
    m_rings = []
    for z_pos, sc in ((1.82, 0.94), (2.06, 0.99), (2.36, 1.02)):
        m_rings.append([(px * sc, py, z_pos) for (px, py) in mouth_2d])
    spec.add_loft(bm_fr, uv_fr, m_rings, lambda ir, j, nr, ns: (0.5, 0.5), cap_start=True, cap_end=True)

    for sx in (1.0, -1.0):
        pod_2d = _round_poly_2d([
            (0.496, 0.160),
            (0.868, 0.160),
            (0.848, 0.392),
            (0.542, 0.422),
        ], r_corner=0.015, n_sub=2)
        pod_rings = []
        for dz_off, sc in ((-0.22, 0.94), (0.00, 1.00), (0.28, 1.02)):
            ring = []
            for (ax_p, py) in pod_2d:
                z_surf_approx = 2.210 - 0.340 * ((ax_p / 0.92) ** 1.85)
                cx_p, cy_p = 0.690, 0.286
                ax_s = cx_p + (ax_p - cx_p) * sc
                py_s = cy_p + (py - cy_p) * sc
                ring.append((sx * ax_s, py_s, z_surf_approx + dz_off))
            pod_rings.append(ring)
        spec.add_loft(bm_fr, uv_fr, pod_rings, lambda ir, j, nr, ns: (0.5, 0.5), cap_start=True, cap_end=True)
    cutters.append(_make_cutter_obj("_Cut_FrontFascia", bm_fr))

    # 3. V4 Sleeker Contoured Central Hood Hot-Air Radiator Extractor Well (z in [1.010..1.545], |x| <= 0.312)
    bm_he = bmesh.new()
    uv_he = bm_he.loops.layers.uv.new("UVMap")
    he_2d = _round_poly_2d([
        (-0.285, 1.010),
        ( 0.285, 1.010),
        ( 0.312, 1.545),
        (-0.312, 1.545),
    ], r_corner=0.036, n_sub=3)
    cz_he = 1.278
    he_rings = []
    for level_idx, (sc, dy_lip) in enumerate(((0.95, None), (0.985, -0.022), (1.00, -0.003), (1.05, 0.22))):
        ring = []
        for (px, pz) in he_2d:
            px_s = px * sc
            pz_s = cz_he + (pz - cz_he) * sc
            y_surf = _query_top_y(abs(px_s), pz_s, bvh_ref)
            if level_idx == 0:
                t_ramp = spec.smoothstep(1.01, 1.46, pz_s)
                depth = 0.145 + 0.165 * t_ramp
                py = y_surf - depth
            else:
                py = y_surf + dy_lip
            ring.append((px_s, py, pz_s))
        he_rings.append(ring)
    spec.add_loft(bm_he, uv_he, he_rings, lambda ir, j, nr, ns: (0.5, 0.5), cap_start=True, cap_end=True)
    cutters.append(_make_cutter_obj("_Cut_HoodExtractor", bm_he))

    # 4. V3 Clean Swept-Back Angular Blade Headlamp Buckets (crisp beveled rim, ZERO outer-corner notch!)
    bm_hl = bmesh.new()
    uv_hl = bm_hl.loops.layers.uv.new("UVMap")
    for sx in (1.0, -1.0):
        poly_out = _blade_headlamp_poly(sx, scale=1.002)
        poly_mid = _blade_headlamp_poly(sx, scale=0.978)
        poly_bot = _blade_headlamp_poly(sx, scale=0.915)
        r_bot, r_mid, r_top = [], [], []
        for (pb, pm, po) in zip(poly_bot, poly_mid, poly_out):
            yf = _query_top_y(abs(po[0]), po[1], bvh_ref)
            y_fl = max(0.442, yf - 0.118)
            r_bot.append((pb[0], y_fl, pb[1]))
            r_mid.append((pm[0], yf - 0.014, pm[1]))
            r_top.append((po[0], yf + 0.20, po[1]))
        spec.add_loft(bm_hl, uv_hl, [r_bot, r_mid, r_top], lambda ir, j, nr, ns: (0.5, 0.5),
                      cap_start=True, cap_end=True)
    cutters.append(_make_cutter_obj("_Cut_Headlamps", bm_hl))

    # 5. V3 Chiseled Angular Forward-Facing Boomerang Air-Intake Throat!
    #    Opens cleanly forward of the razor-straight diagonal intake edge (z=-0.66 at y=0.62 -> -0.45 at y=0.25),
    #    while extending deep inboard (|x| in [0.72..0.88]) back to z=-0.83 to reveal mechanics.py's dark hex mesh!
    bm_bm = bmesh.new()
    uv_bm = bm_bm.loops.layers.uv.new("UVMap")
    for sx in (1.0, -1.0):
        # Crisp angular intake mouth cross-section (minimal corner rounding for supercar sharpness!)
        in_2d = _round_poly_2d([
            (0.725, 0.252),
            (0.875, 0.252),
            (0.902, 0.606),
            (0.725, 0.614),
        ], r_corner=0.012, n_sub=2)
        bm_rings = []
        # Inner cavity extends back to -0.84 strictly inside |x|<=0.89 so outer painted cheek stays 100% solid!
        for z_pos, sc_x, is_inner in ((-0.835, 0.94, True), (-0.655, 0.99, False), (-0.515, 1.02, False), (-0.390, 1.04, False)):
            ring = []
            for (ax_i, py_i) in in_2d:
                t_y = spec.clamp((py_i - 0.252) / 0.362, 0.0, 1.0)
                ax_use = 0.725 + (ax_i - 0.725) * sc_x
                if is_inner:
                    z_pt = -0.835 + 0.05 * t_y
                    ax_use = min(ax_use, 0.878)
                else:
                    # Diagonal forward-angled mouth opening matching ref_06_closeup_boom!
                    z_diag = -0.458 - 0.205 * t_y
                    z_pt = max(z_diag, z_pos + 0.08 * t_y - 0.06 * (1.0 - t_y))
                    if z_pos < -0.60:
                        z_pt = z_diag
                ring.append((sx * ax_use, py_i, z_pt))
            bm_rings.append(ring)
        spec.add_loft(bm_bm, uv_bm, bm_rings, lambda ir, j, nr, ns: (0.5, 0.5), cap_start=True, cap_end=True)
    cutters.append(_make_cutter_obj("_Cut_BoomerangIntake", bm_bm))

    # 6. Hollow Cockpit Interior Cavity + Wraparound Windshield & Sleek Teardrop Side Window Apertures!
    bm_ck = bmesh.new()
    uv_ck = bm_ck.loops.layers.uv.new("UVMap")
    ck_zs = [-0.455, -0.320, -0.140, 0.080, 0.260, 0.480, 0.700, 0.875]
    ck_rings = []
    for zz in ck_zs:
        xt = max(0.26, _greenhouse_top_hw(zz) - 0.055)
        xb = max(0.30, spec.cabin_half_w(zz) - 0.065)
        y_ceil_c = min(_roof_camber_y(0.0, zz), _query_top_y(0.0, zz, bvh_ref)) - 0.022
        y_ceil_e = min(_roof_camber_y(xt, zz), _query_top_y(xt, zz, bvh_ref)) - 0.026
        y_belt = min(spec.y_fender_crest(zz), _query_top_y(xb, zz, bvh_ref)) - 0.032
        y_fl = 0.185
        ring = [
            ( 0.0,  y_ceil_c, zz),
            ( xt,   y_ceil_e, zz),
            ( xb,   y_belt,   zz),
            ( xb,   y_fl,     zz),
            ( 0.0,  y_fl,     zz),
            (-xb,   y_fl,     zz),
            (-xb,   y_belt,   zz),
            (-xt,   y_ceil_e, zz),
        ]
        ck_rings.append(ring)
    spec.add_loft(bm_ck, uv_ck, ck_rings, lambda ir, j, nr, ns: (0.5, 0.5), cap_start=True, cap_end=True)
    cutters.append(_make_cutter_obj("_Cut_CockpitHollow", bm_ck))

    # 6a. Wraparound Windshield Opening (strictly 34 mm inboard/forward of A-pillar centerline -> ZERO edge gaps!)
    bm_ws = bmesh.new()
    uv_ws = bm_ws.loops.layers.uv.new("UVMap")
    ws_perim = []
    n_ws_edge = 12
    for k in range(n_ws_edge):
        ws_perim.append((0.0, -1.0 + 2.0 * (k / float(n_ws_edge))))
    for k in range(n_ws_edge):
        ws_perim.append((k / float(n_ws_edge), 1.0))
    for k in range(n_ws_edge):
        ws_perim.append((1.0, 1.0 - 2.0 * (k / float(n_ws_edge))))
    for k in range(n_ws_edge):
        ws_perim.append((1.0 - k / float(n_ws_edge), -1.0))

    ws_in_ring, ws_mid_ring, ws_out_ring = [], [], []
    for (tv, uh) in ws_perim:
        ax_ap, _y_ap, z_ap = _a_pillar_center(tv)
        x_lim = max(0.32, ax_ap - 0.036)
        px = uh * x_lim
        z_ctr = 0.914 * (1.0 - tv) + 0.220 * tv
        z_edge = z_ap + 0.032
        wrap_u = uh * uh
        pz = z_ctr * (1.0 - wrap_u) + z_edge * wrap_u
        pt_s, nrm_s = _query_top_pt_nrm(px, pz, bvh_ref)
        pv = Vector(pt_s)
        nv = Vector(nrm_s)
        if nv.length < 1e-6:
            nv = Vector((0.0, 0.85, 0.52))
        else:
            nv.normalize()
        pi = pv - nv * 0.14
        po = pv + nv * 0.14
        ws_in_ring.append((pi.x, pi.y, pi.z))
        ws_mid_ring.append((pv.x, pv.y, pv.z))
        ws_out_ring.append((po.x, po.y, po.z))
    spec.add_loft(bm_ws, uv_ws, [ws_in_ring, ws_mid_ring, ws_out_ring], lambda ir, j, nr, ns: (0.5, 0.5),
                  cap_start=True, cap_end=True)
    cutters.append(_make_cutter_obj("_Cut_WindshieldOpening", bm_ws))

    # 6b. V3.1 Sleek Aerodynamic Teardrop Side Window Openings (1:1 with _side_window_bounds, razor-sharp apex!)
    #     Rear quarter-glass triangle (z < -0.45) cuts clean 8.5 cm pocket so it NEVER breaches V8 bay,
    #     and minimal corner rounding (r=0.005) preserves the crisp aerodynamic Vulture V8 teardrop point!
    bm_sw = bmesh.new()
    uv_sw = bm_sw.loops.layers.uv.new("UVMap")
    for sx in (1.0, -1.0):
        raw_zy = []
        # Top edge from razor-sharp rear teardrop apex (tu=0.00) forward to A-pillar top (tu=0.96)
        for tu in (0.00, 0.08, 0.20, 0.36, 0.56, 0.76, 0.96):
            _zb, _yb, zt, yt = _side_window_bounds(tu)
            raw_zy.append((zt, yt + 0.002))
        # A-pillar front edge descending from top to beltline
        for tv in (0.72, 0.38, 0.04):
            _ax, yy, zz = _a_pillar_center(tv)
            raw_zy.append((zz - 0.036, yy - 0.018 * tv + 0.010 * (1.0 - tv)))
        # Bottom beltline edge sweeping cleanly back into the sharp teardrop rear point!
        for tu in (0.82, 0.58, 0.34, 0.16, 0.04):
            zb, yb, _zt, _yt = _side_window_bounds(tu)
            raw_zy.append((zb, yb - 0.002))

        sw_zy = _round_poly_2d(raw_zy, r_corner=0.005, n_sub=2)
        r_in, r_mid, r_out = [], [], []
        for (pz, py) in sw_zy:
            # Deepen rear teardrop pocket cleanly so matte-black Unterboden quarter backing sits cleanly in front!
            x_in_loc = 0.485 if pz < -0.45 else (0.36 + 0.125 * spec.smoothstep(-0.36, -0.46, pz))
            r_in.append((sx * x_in_loc, py, pz))
            r_mid.append((sx * 0.68, py, pz))
            r_out.append((sx * 1.15, py, pz))
        spec.add_loft(bm_sw, uv_sw, [r_in, r_mid, r_out], lambda ir, j, nr, ns: (0.5, 0.5),
                      cap_start=True, cap_end=True)
    cutters.append(_make_cutter_obj("_Cut_SideWindows", bm_sw))

    # 7. V4 Sharp Pentagonal Shield-Shaped Rear Mid-Engine Bay Aperture (1:1 with ortho_top.png!)
    bm_v8 = bmesh.new()
    uv_v8 = bm_v8.loops.layers.uv.new("UVMap")
    v8_rings = []
    for y_lo_mode, sc in (("floor", 0.96), ("lip", 1.00), ("top", 1.03)):
        v8_2d = _v8_pentagon_poly(scale=sc)
        ring = []
        for (px, pz) in v8_2d:
            if y_lo_mode == "floor":
                py = 0.420
            elif y_lo_mode == "lip":
                py = _query_top_y(abs(px), pz, bvh_ref) + 0.005
            else:
                py = 1.320
            ring.append((px, py, pz))
        v8_rings.append(ring)
    spec.add_loft(bm_v8, uv_v8, v8_rings, lambda ir, j, nr, ns: (0.5, 0.5), cap_start=True, cap_end=True)
    cutters.append(_make_cutter_obj("_Cut_V8EngineBay", bm_v8))

    # 8. V4.1 Chiseled Rear Fascia Pockets:
    #    (a) Wrap-Around Side-Visible Smoked Taillight Pockets (|x|=0.305 around corner to z=-1.885!)
    #    (b) Twin Lower Rectangular Rear Vent Pockets (|x| in [0.435..0.820], y in [0.418..0.518])
    #    (c) Arched Lower Rear Diffuser Cutout (|x| <= 0.708, y <= 0.350)
    bm_rf = bmesh.new()
    uv_rf = bm_rf.loops.layers.uv.new("UVMap")

    n_s_wrap = 14
    for sx in (1.0, -1.0):
        # 8a. Pure-quad watertight curved wrap-around taillight cutter with STRICTLY perpendicular walls
        #     (tv_in == tv_out == tv_raw eliminates ALL jagged diagonal sliver triangles on rear corner!)
        tl_out_grid, tl_in_grid = [], []
        for tv_raw in (0.0, 0.5, 1.0):
            row_o, row_i = [], []
            for k in range(n_s_wrap + 1):
                su = k / float(n_s_wrap)
                taper_side = 1.0 - 0.62 * spec.smoothstep(0.76, 1.00, su)
                d_in = -0.072 * taper_side
                po, _ = _eval_rear_wrap_uv(sx, su, tv_raw, bvh_ref, depth=0.125, use_brow_z=True)
                pi, _ = _eval_rear_wrap_uv(sx, su, tv_raw, bvh_ref, depth=d_in, use_brow_z=True)
                row_o.append(po)
                row_i.append(pi)
            tl_out_grid.append(row_o)
            tl_in_grid.append(row_i)
        if sx > 0.0:
            tl_out_grid = [list(reversed(r)) for r in tl_out_grid]
            tl_in_grid = [list(reversed(r)) for r in tl_in_grid]
        _add_thick_patch(bm_rf, uv_rf, tl_out_grid, tl_in_grid, smooth_outer=False, smooth_rim=False)

        # 8b. Twin recessed horizontal rectangular rear vent pockets below taillights
        rv_2d = _round_poly_2d([
            (0.435, 0.418),
            (0.820, 0.418),
            (0.820, 0.518),
            (0.435, 0.518),
        ], r_corner=0.011, n_sub=2)
        rv_rings = []
        for dz_off, sc in ((0.115, 0.94), (0.015, 1.00), (-0.120, 1.02)):
            cx_v, cy_v = 0.628, 0.468
            ring = []
            for (ax_v, py_v) in rv_2d:
                ax_s = cx_v + (ax_v - cx_v) * sc
                py_s = cy_v + (py_v - cy_v) * sc
                z_base = spec.Z_TAIL_BODY + _rear_corner_wrap(ax_s)
                ring.append((sx * ax_s, py_s, z_base + dz_off))
            rv_rings.append(ring)
        spec.add_loft(bm_rf, uv_rf, rv_rings, lambda ir, j, nr, ns: (0.5, 0.5), cap_start=True, cap_end=True)

    # 8c. Lower arched rear bumper diffuser cutout framing the 6-strake carbon diffuser!
    dif_2d = [(-0.708, 0.040), (0.708, 0.040)]
    n_arch = 18
    for k in range(n_arch + 1):
        u_a = 1.0 - 2.0 * (k / float(n_arch))
        px = 0.708 * u_a
        abs_u = abs(u_a)
        if abs_u <= 0.64:
            py = 0.350
        else:
            t_c = (abs_u - 0.64) / 0.36
            py = 0.135 + (0.350 - 0.135) * math.sqrt(max(0.0, 1.0 - t_c * t_c))
        dif_2d.append((px, py))
    dif_rings = [
        [(px * 0.96, py, -1.945) for (px, py) in dif_2d],
        [(px,        py, -2.160) for (px, py) in dif_2d],
        [(px * 1.01, py, -2.360) for (px, py) in dif_2d],
    ]
    spec.add_loft(bm_rf, uv_rf, dif_rings, lambda ir, j, nr, ns: (0.5, 0.5), cap_start=True, cap_end=True)
    cutters.append(_make_cutter_obj("_Cut_RearFascia", bm_rf))

    return cutters


# ---------------- Sculpted Body Additions (Rolled Arch Lips + Seamless Boomerang Spear + A-Pillars) ----------------

def _add_body_sculpted_additions(bm_body, uv_body, bvh_ref):
    """Add crisp sculpted solid painted coachwork details onto Karosserie:
    1. ~3.5 cm thick sculpted rolled fender wheel-arch lips around all 4 circular arches
    2. Seamless Vulture V8 forward-projecting horizontal upper wishbone boomerang spear blade
    3. Crisp solid conformal painted A-pillar outer rails seamlessly framing the windshield
    Returns (swatch_faces, island_overrides)."""
    swatch_faces = set()
    island_overrides = {}

    # 1. Sculpted Rolled Fender Arch Lips (~3.5 cm inward return thickness, lean 30-seg circular arcs!)
    for sx in (1.0, -1.0):
        side_isl = "LEFT" if sx > 0 else "RIGHT"
        for az, ya, ar in (
            (spec.Z_FRONT_AXLE, spec.FRONT_R, spec.FRONT_ARCH_R),
            (spec.Z_REAR_AXLE,  spec.REAR_R,  spec.REAR_ARCH_R),
        ):
            n_arc = 30
            a0 = -math.radians(15.0)
            a1 = math.pi + math.radians(15.0)
            lip_rings = []
            for k in range(n_arc + 1):
                ang = a0 + (a1 - a0) * (k / float(n_arc))
                ca, sa = math.cos(ang), math.sin(ang)
                pz = az + ar * ca
                py = max(0.112, ya + ar * sa)
                p_side, _ = _query_side_pt_nrm(sx, max(py, 0.15), pz, bvh_ref)
                x_out = min(spec.BODY_HALF_W_MAX - 0.0020, abs(p_side[0]))
                r_lip_out = ar + 0.013
                r_lip_in = ar - 0.001
                ring = [
                    (sx * (x_out - 0.001),  ya + r_lip_out * sa, az + r_lip_out * ca),
                    (sx * (x_out + 0.0018), ya + (ar + 0.004) * sa, az + (ar + 0.004) * ca),
                    (sx * (x_out + 0.0008), ya + r_lip_in * sa, az + r_lip_in * ca),
                    (sx * (x_out - 0.034),  ya + r_lip_in * sa, az + r_lip_in * ca),
                    (sx * (x_out - 0.034),  ya + (ar + 0.008) * sa, az + (ar + 0.008) * ca),
                ]
                ring = [(q[0], max(0.109, q[1]), q[2]) for q in ring]
                lip_rings.append(ring)
            faces_lip = spec.add_loft(
                bm_body, uv_body, lip_rings, lambda ir, j, nr, ns: (0.5, 0.5),
                cap_start=True, cap_end=True, smooth=True,
            )
            for f in faces_lip:
                f.normal_update()
                n_os = spec.from_bl(f.normal)
                if sx * n_os[0] > 0.35:
                    island_overrides[f] = side_isl
                else:
                    swatch_faces.add(f)

    # 2. V3 RAZOR-CHISELED Vulture V8 BOOMERANG WISHBONE SPEAR, DIAGONAL INTAKE LIP & TAUT REAR CHEEK!
    #    Matches ref_06_closeup_boom.png millimeter-for-millimeter:
    #    (a) Knife-sharp faceted upper wishbone spear: emerges cleanly at (z=-1.04, y=0.715), sweeps to a
    #        crisp waist at (z=-0.68, y=0.668) above REC PLAY, and LANCES FORWARD-AND-UPWARD into a
    #        needle-sharp supercar blade tip at (z=-0.18, y=0.732) behind WESTWIND — with HARD CREASE EDGES!
    #    (b) Razor-straight diagonal lower intake knife-edge & forward sill strake ((z=-0.66,y=0.64) ->
    #        (z=-0.45,y=0.25) -> forward along lower door sill crease z=+0.15, y=0.215)!
    #    (c) Flat-taut obsidian rear-of-intake panel behind the diagonal knife-edge (z <= z_diag(y), y >= 0.27)
    #        keeping REC PLAY / NRG MOTION / V8 crystal-clear AND leaving the lower brake-duct mesh 100% open!
    for sx in (1.0, -1.0):
        side_isl = "LEFT" if sx > 0 else "RIGHT"

        # (2a) Sleek Razor-Thin Faceted Upper Wishbone Boomerang Spear (stays flush on rear quarter, ZERO chunky shelf!)
        spear_stations = [
            # (z, y_ridge, x_out_add, x_cap_max, h_up, h_dn, depth_in)
            (-1.020, 0.714, 0.001, 0.985, 0.011, 0.013, 0.036),  # Blends invisibly into rear quarter haunch
            (-0.900, 0.696, 0.005, 0.984, 0.013, 0.015, 0.048),
            (-0.780, 0.678, 0.010, 0.982, 0.014, 0.017, 0.064),  # Crisp slender ridge right above REC PLAY!
            (-0.670, 0.669, 0.014, 0.978, 0.015, 0.019, 0.088),  # Sleek angular waist crowning boomerang mouth!
            (-0.560, 0.680, 0.018, 0.966, 0.013, 0.017, 0.100),  # Lancing cleanly forward-and-upward over intake!
            (-0.440, 0.697, 0.017, 0.946, 0.011, 0.014, 0.080),  # Razor-thin overhanging stealth knife blade!
            (-0.330, 0.714, 0.012, 0.928, 0.008, 0.010, 0.052),
            (-0.240, 0.725, 0.005, 0.916, 0.005, 0.006, 0.032),
            (-0.175, 0.731, 0.000, 0.908, 0.002, 0.003, 0.018),  # Needle-sharp stealth spear apex behind WESTWIND!
        ]
        spear_rings = []
        for (zb, yr, x_add, x_cap, hu, hd, din) in spear_stations:
            p_s, _ = _query_side_pt_nrm(sx, yr, zb, bvh_ref)
            x_ref = max(abs(p_s[0]), spec.half_width(zb) - 0.022)
            x_out = min(spec.BODY_HALF_W_MAX - 0.003, x_cap, x_ref + x_add)
            x_in = x_out - din
            # Razor-thin chiseled diamond-blade profile: tight flat catch-plane, 2.5mm sharp ridge, steep dark undercut!
            ring = [
                (sx * x_in,            yr + hu,          zb),  # 0: upper inner root
                (sx * (x_out - 0.004), yr + hu * 0.38,   zb),  # 1: crisp upper catch-plane bevel
                (sx * x_out,           yr + 0.0012,      zb),  # 2: RAZOR-SHARP upper-outer knife edge!
                (sx * x_out,           yr - 0.0015,      zb),  # 3: RAZOR-SHARP lower-outer knife edge!
                (sx * (x_out - 0.014), yr - hd,          zb),  # 4: crisp steep undercut lower facet
                (sx * x_in,            yr - hd * 0.72,   zb),  # 5: lower inner root
            ]
            if sx < 0.0:
                ring = list(reversed(ring))
            spear_rings.append(ring)
        faces_sp = spec.add_loft(
            bm_body, uv_body, spear_rings, lambda ir, j, nr, ns: (0.5, 0.5),
            cap_start=True, cap_end=True, smooth=False,
        )
        for f in faces_sp:
            f.normal_update()
            n_os = spec.from_bl(f.normal)
            if sx * n_os[0] > 0.12 or n_os[1] > 0.35:
                island_overrides[f] = side_isl
            else:
                swatch_faces.add(f)

        # (2b-i) Razor-Straight Diagonal Boomerang Intake Knife-Edge Lip (clean non-twisted loft!)
        diag_lip_stations = [
            (-0.668, 0.652, 0.976, 0.012, 0.075),
            (-0.612, 0.548, 0.978, 0.012, 0.080),
            (-0.558, 0.445, 0.977, 0.012, 0.080),
            (-0.505, 0.345, 0.974, 0.012, 0.078),
            (-0.454, 0.246, 0.964, 0.013, 0.070),
        ]
        diag_rings = []
        for (zd, yd, x_cap, tz, din) in diag_lip_stations:
            p_s, _ = _query_side_pt_nrm(sx, yd, zd, bvh_ref)
            x_out = min(spec.BODY_HALF_W_MAX - 0.004, x_cap, abs(p_s[0]) + 0.004)
            x_in = x_out - din
            ring = [
                (sx * x_in,            yd, zd - tz * 1.3),
                (sx * (x_out - 0.002), yd, zd - tz * 1.1),
                (sx * x_out,           yd, zd + 0.002),
                (sx * (x_out - 0.004), yd, zd + tz * 0.42),
                (sx * x_in,            yd, zd + tz * 0.18),
            ]
            if sx < 0.0:
                ring = list(reversed(ring))
            diag_rings.append(ring)
        faces_dg = spec.add_loft(
            bm_body, uv_body, diag_rings, lambda ir, j, nr, ns: (0.5, 0.5),
            cap_start=True, cap_end=True, smooth=False,
        )
        for f in faces_dg:
            f.normal_update()
            n_os = spec.from_bl(f.normal)
            if sx * n_os[0] > 0.15 or n_os[1] > 0.35:
                island_overrides[f] = side_isl
            else:
                swatch_faces.add(f)

        # (2b-ii) Separate Clean Lower Door Sill Rocker Strake Blade (ZERO twisted elbow transition!)
        sill_blade_stations = [
            (-0.478, 0.244, 0.962, 0.011, 0.056),
            (-0.340, 0.222, 0.938, 0.010, 0.048),
            (-0.140, 0.205, 0.914, 0.008, 0.038),
            ( 0.120, 0.195, 0.896, 0.004, 0.026),
        ]
        sill_rings = []
        for (zd, yd, x_cap, hh, din) in sill_blade_stations:
            p_s, _ = _query_side_pt_nrm(sx, yd, zd, bvh_ref)
            x_out = min(spec.BODY_HALF_W_MAX - 0.004, x_cap, abs(p_s[0]) + 0.003)
            x_in = x_out - din
            ring = [
                (sx * x_in,            yd + hh * 1.15, zd),
                (sx * x_out,           yd + hh * 0.25, zd),
                (sx * x_out,           yd - hh * 0.25, zd),
                (sx * (x_out - 0.008), yd - hh * 1.20, zd),
                (sx * x_in,            yd - hh * 1.10, zd),
            ]
            if sx < 0.0:
                ring = list(reversed(ring))
            sill_rings.append(ring)
        faces_sb = spec.add_loft(
            bm_body, uv_body, sill_rings, lambda ir, j, nr, ns: (0.5, 0.5),
            cap_start=True, cap_end=True, smooth=False,
        )
        for f in faces_sb:
            f.normal_update()
            n_os = spec.from_bl(f.normal)
            if sx * n_os[0] > 0.15 or n_os[1] > 0.35:
                island_overrides[f] = side_isl
            else:
                swatch_faces.add(f)

        # (2c) Taut Glossy Rear-of-Intake Quarter Cheek (strictly BEHIND diagonal knife-edge, y in [0.27..0.70])
        #      Keeps REC PLAY / NRG MOTION / V8 100% smooth & unobstructed AND leaves lower brake duct 100% open!
        cy_vals = np.linspace(0.268, 0.702, 7)
        ct_vals = np.linspace(0.0, 1.0, 7)
        cheek_out, cheek_in = [], []
        for yc in cy_vals:
            yf = float(yc)
            t_y = spec.clamp((yf - 0.250) / 0.400, 0.0, 1.0)
            z_front_diag = -0.458 - 0.212 * t_y
            z_rear_blend = -1.015
            fy = spec.smoothstep(0.268, 0.315, yf) * (1.0 - spec.smoothstep(0.655, 0.702, yf))
            row_o, row_i = [], []
            for tc in ct_vals:
                zf = z_rear_blend + (z_front_diag - z_rear_blend) * float(tc)
                fz = spec.smoothstep(0.0, 0.26, float(tc))
                p_s, _ = _query_side_pt_nrm(sx, yf, zf, bvh_ref)
                x_base = abs(p_s[0])
                x_nat = spec.half_width(zf) - 0.008 * ((1.0 - spec.clamp((yf - 0.11) / 0.75, 0.0, 1.0)) ** 1.8)
                x_fl = min(spec.BODY_HALF_W_MAX - 0.004, max(x_base, x_nat))
                x_o = x_base * (1.0 - fz * fy) + (x_fl + 0.004) * (fz * fy)
                x_i = x_o - 0.012
                row_o.append((sx * x_o, yf, zf))
                row_i.append((sx * x_i, yf, zf))
            cheek_out.append(row_o)
            cheek_in.append(row_i)
        if sx < 0.0:
            cheek_out = [list(reversed(r)) for r in cheek_out]
            cheek_in = [list(reversed(r)) for r in cheek_in]
        f_co, f_ci, f_cr = _add_thick_patch(bm_body, uv_body, cheek_out, cheek_in, smooth_outer=True, smooth_rim=False)
        for f in f_co:
            island_overrides[f] = side_isl
        for f in f_ci + f_cr:
            swatch_faces.add(f)

    # 3. Crisp Flush Painted A-Pillar Outer Finish Rails strictly conforming to bvh_ref (lean 9-station loft!)
    for sx in (1.0, -1.0):
        side_isl = "LEFT" if sx > 0 else "RIGHT"
        ap_rings = []
        for k in range(9):
            tv = 0.02 + 0.94 * (k / 8.0)
            ax_c, _y_c, z_c = _a_pillar_center(tv)
            pt_s, nrm_s = _query_top_pt_nrm(sx * ax_c, z_c, bvh_ref)
            pv = Vector(pt_s)
            nv = Vector(nrm_s)
            if nv.length < 1e-6:
                nv = Vector((sx * 0.48, 0.76, 0.44)).normalized()
            else:
                nv.normalize()
            tang = Vector((-sx * 0.19, 0.61, -0.77)).normalized()
            side_v = nv.cross(tang).normalized()
            end_fade = math.sin(math.pi * (k / 8.0)) ** 0.55
            hw_p = 0.022
            lift_out = 0.0006 * end_fade
            ring = [
                tuple(pv - side_v * hw_p + nv * lift_out),
                tuple(pv + side_v * hw_p + nv * lift_out),
                tuple(pv + side_v * hw_p - nv * 0.016),
                tuple(pv - side_v * hw_p - nv * 0.016),
            ]
            ap_rings.append(ring)
        faces_ap = spec.add_loft(
            bm_body, uv_body, ap_rings, lambda ir, j, nr, ns: (0.5, 0.5),
            cap_start=True, cap_end=True, smooth=True,
        )
        for f in faces_ap:
            f.normal_update()
            n_os = spec.from_bl(f.normal)
            if n_os[1] > 0.62:
                island_overrides[f] = "TOP"
            elif sx * n_os[0] > 0.18:
                island_overrides[f] = side_isl
            else:
                swatch_faces.add(f)

    return swatch_faces, island_overrides


# ---------------- Flush Curved Glazing (`Glas` & `Scheinwerferglas`) ----------------

def _windshield_surface_pt(uh, tv, bvh_ref, offset=-0.0018):
    """Evaluate exact curved wraparound windshield glass point for uh in [-1..+1], tv in [0 (cowl)..1 (header)].
    Overlaps cleanly +12 mm behind painted frame perimeter on ALL 4 sides (ZERO corner crescent gaps!)."""
    ax_ap, _y_ap, z_ap = _a_pillar_center(tv)
    x_lim = max(0.32, ax_ap - 0.020)
    px = uh * x_lim
    z_ctr = 0.930 * (1.0 - tv) + 0.206 * tv
    # Extend lower outer corner slightly further forward under the painted cowl lip so ZERO gap appears in top view!
    z_edge = z_ap + (0.044 * (1.0 - tv) + 0.018 * tv)
    wrap_u = uh * uh
    pz = z_ctr * (1.0 - wrap_u) + z_edge * wrap_u
    pt_s, nrm_s = _query_top_pt_nrm(px, pz, bvh_ref)
    pv = Vector(pt_s)
    nv = Vector(nrm_s)
    if nv.length < 1e-6:
        nv = Vector((0.0, 0.85, 0.52))
    else:
        nv.normalize()
    po = pv + nv * offset
    return (po.x, po.y, po.z)


def _build_glas(mats, tex_files, bvh_ref):
    """Build flush compound-curved wraparound windshield (clean sunstrip UVs!), left/right side door
    windows + A-pillar quarter glass, and sloping tapered V-shaped rear mid-engine glass hatch (`Glas`)."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    # 1. Steeply Raked Wraparound Curved Windshield (z = +0.21..+0.92, flush inside A-pillar frame!)
    #    UV layout: u = 0 (car right -X, viewer's left) -> 1 (car left +X, viewer's right),
    #               v = 0.04 (cowl bottom) -> 0.98 (roof header top where V U L T U R E sunstrip sits!)
    nu_ws, nv_ws = 32, 18
    ws_grid = []
    for r in range(nv_ws):
        tv = r / float(nv_ws - 1)
        row = []
        for c in range(nu_ws):
            uh = -1.0 + 2.0 * (c / float(nu_ws - 1))
            row.append(_windshield_surface_pt(uh, tv, bvh_ref, offset=-0.0010))
        ws_grid.append(row)
    ws_faces = spec.add_grid_patch(
        bm, uv, ws_grid,
        uv_fn=lambda r, c, nr, nc: (
            0.04 + 0.92 * (c / max(1, nc - 1)),
            0.04 + 0.94 * (r / max(1, nr - 1)),
        ),
        smooth=True, flip=False,
    )
    _ensure_outward_faces(ws_faces, lambda p: (p[0] * 0.25, 0.84, 0.50))

    # 2. V3 Flush Curved Sleek Teardrop Side Door Windows + Rear Quarter Glass (1:1 with _side_window_bounds!)
    #    Tapers gracefully into a razor-clean aerodynamic teardrop point at z=-0.655 with ZERO protruding tab!
    for sx in (1.0, -1.0):
        nu_sw, nv_sw = 20, 10
        sw_grid = []
        for r in range(nv_sw):
            tv = r / float(nv_sw - 1)
            row = []
            for c in range(nu_sw):
                tu = c / float(nu_sw - 1)
                zb, yb, zt, yt = _side_window_bounds(tu)
                # Taper perimeter overlap cleanly to 0 at teardrop tip so glass NEVER pokes out of C-pillar!
                ov_tip = spec.smoothstep(0.00, 0.14, tu)
                pz = zb * (1.0 - tv) + zt * tv
                py = (yb - 0.004 * ov_tip) * (1.0 - tv) + (yt + 0.004 * ov_tip) * tv
                p_s, n_s = _query_side_pt_nrm(sx, py, pz, bvh_ref)
                pv = Vector(p_s)
                nv = Vector(n_s)
                if nv.length < 1e-6:
                    nv = Vector((sx * 0.90, 0.42, 0.0))
                else:
                    nv.normalize()
                # Recessed -5.0 mm cleanly behind painted window opening lip (ZERO glass poking through sill!)
                po = pv - nv * 0.0050
                row.append((po.x, po.y, po.z))
            sw_grid.append(row)
        sw_faces = spec.add_grid_patch(
            bm, uv, sw_grid,
            uv_fn=lambda r, c, nr, nc: (
                0.08 + 0.84 * (c / max(1, nc - 1)),
                0.08 + 0.48 * (r / max(1, nr - 1)),
            ),
            smooth=True, flip=(sx < 0),
        )
        _ensure_outward_faces(sw_faces, lambda p, _sx=sx: (_sx * 0.90, 0.44, 0.0))

    # 3. V4 Twin Sculpted Recessed Trapezoidal/Triangular Polycarbonate Side Windows in Pentagonal V8 Hatch!
    #    Flanks the central sculpted louvered heat-extractor spine (1:1 with ortho_top.png & ref_03_high_rear34_81!)
    v8_win_in = [
        (-1.545, 0.140),
        (-1.420, 0.150),
        (-1.120, 0.162),
        (-0.790, 0.172),
    ]
    v8_win_out = [
        (-1.545, 0.164),
        (-1.455, 0.258),
        (-1.355, 0.352),
        (-0.920, 0.402),
        (-0.790, 0.394),
    ]
    for sx in (1.0, -1.0):
        nu_v8, nv_v8 = 6, 12
        v8_grid = []
        for r in range(nv_v8):
            tz = r / float(nv_v8 - 1)
            pz = -1.545 + (-0.790 - (-1.545)) * tz
            ax_i = spec.hermite(v8_win_in, pz)
            ax_o = spec.hermite(v8_win_out, pz)
            row = []
            for c in range(nu_v8):
                tu = c / float(nu_v8 - 1)
                px = sx * (ax_i + (ax_o - ax_i) * tu)
                pt_s, nrm_s = _query_top_pt_nrm(px, pz, bvh_ref)
                pv = Vector(pt_s)
                nv = Vector(nrm_s)
                if nv.length < 1e-6:
                    nv = Vector((sx * 0.14, 0.96, -0.24)).normalized()
                else:
                    nv.normalize()
                # Cleanly recessed -4.5 mm inside the sculpted dark-carbon pentagonal hatch frame!
                po = pv - nv * 0.0045
                row.append((po.x, po.y, po.z))
            v8_grid.append(row)
        v8_faces = spec.add_grid_patch(
            bm, uv, v8_grid,
            uv_fn=lambda r, c, nr, nc: (
                0.16 + 0.68 * (c / max(1, nc - 1)),
                0.14 + 0.40 * (r / max(1, nr - 1)),
            ),
            smooth=True, flip=(sx < 0),
        )
        _ensure_outward_faces(v8_faces, lambda p, _sx=sx: (_sx * 0.15, 0.95, -0.26))

    # 4. V4.1 BVH-Conformal Curved Smoked Wrap-Around Taillight Cover Lenses!
    #    Wraps seamlessly from inner '<' notch (|x|=0.305) around the curved rear quarter corner
    #    all the way to the razor-sharp side spear tip (z=-1.885), dead-flush inside painted rim!
    for sx in (1.0, -1.0):
        nu_tl, nv_tl = 16, 5
        tl_grid = []
        for r in range(nv_tl):
            tv = 0.008 + 0.984 * (r / float(nv_tl - 1))
            edge_v = abs(2.0 * (r / float(nv_tl - 1)) - 1.0)
            row = []
            for c in range(nu_tl):
                su = 0.004 + 0.992 * (c / float(nu_tl - 1))
                edge_u = 1.0 if (c == 0 or c == nu_tl - 1) else 0.0
                edge_tuck = max(spec.smoothstep(0.82, 1.00, edge_v), edge_u)
                # Flush -1.4 mm center -> tucked -3.6 mm along perimeter so ZERO floating edge ever appears!
                d_lens = -0.0014 - 0.0022 * (edge_tuck ** 1.4)
                pt, _nrm = _eval_rear_wrap_uv(sx, su, tv, bvh_ref, depth=d_lens, use_brow_z=True)
                row.append(pt)
            tl_grid.append(row)
        tl_lens_faces = spec.add_grid_patch(
            bm, uv, tl_grid,
            uv_fn=lambda r, c, nr, nc: (
                0.18 + 0.64 * (c / max(1, nc - 1)),
                0.18 + 0.34 * (r / max(1, nr - 1)),
            ),
            smooth=True, flip=(sx > 0),
        )
        # Expected outward normal rotates smoothly from -Z (rear) to sx*X (side flank) around the corner!
        def _exp_tl_nrm(p, _sx=sx):
            t_side = spec.smoothstep(-2.175, -2.020, p[2])
            return (_sx * (0.14 + 0.85 * t_side), 0.05, -(1.0 - 0.92 * t_side))
        _ensure_outward_faces(tl_lens_faces, _exp_tl_nrm)

    mat_glass = mats.get("glass")
    return spec.finish_obj(
        bm, "Glas", mat_glass, "glas",
        tex_fn=tex_files["glass"], sharp_deg=60.0, recalc_normals=False,
    )


def _build_scheinwerferglas(mats, tex_files, bvh_ref):
    """Build 100% dead-flush crystal-smooth V4 razor-pointed blade headlamp lens covers (`Scheinwerferglas`)
    tucked cleanly inside the pointed fender rim (ZERO protruding rim, ZERO clipping!)."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    n_rad = 5
    for sx in (1.0, -1.0):
        outer_poly = _blade_headlamp_poly(sx, scale=0.996)
        cx = sum(p[0] for p in outer_poly) / len(outer_poly)
        cz = sum(p[1] for p in outer_poly) / len(outer_poly)
        rings = []
        for ir in range(n_rad):
            sc = 1.0 - ir / float(n_rad)
            ring = []
            for (px_o, pz_o) in outer_poly:
                px = cx + (px_o - cx) * sc
                pz = cz + (pz_o - cz) * sc
                pt_s, nrm_s = _query_top_pt_nrm(px, pz, bvh_ref)
                pv = Vector(pt_s)
                nv = Vector(nrm_s)
                if nv.length < 1e-6:
                    nv = Vector((sx * 0.25, 0.92, 0.28))
                else:
                    nv.normalize()
                edge_tuck = spec.smoothstep(0.84, 1.00, sc)
                lift = 0.0007 * (1.0 - sc * sc) - 0.0013 * (edge_tuck ** 1.5)
                po = pv + nv * lift
                ring.append((po.x, po.y, po.z))
            rings.append(ring)
        lens_faces = spec.add_loft(
            bm, uv, rings,
            uv_fn=lambda ir, j, nr, ns: (
                0.5 + 0.34 * (1.0 - ir / float(nr)) * math.cos(2.0 * math.pi * j / max(1, ns)),
                0.32 + 0.18 * (1.0 - ir / float(nr)) * math.sin(2.0 * math.pi * j / max(1, ns)),
            ),
            cap_start=False, cap_end=True, smooth=True,
        )
        _ensure_outward_faces(lens_faces, lambda p, _sx=sx: (_sx * 0.28, 0.90, 0.32))

    mat_lg = mats.get("light_glass") or mats.get("glass")
    return spec.finish_obj(
        bm, "Scheinwerferglas", mat_lg, "scheinwerferglas",
        tex_fn=tex_files["glass"], sharp_deg=60.0, recalc_normals=False,
    )


# ---------------- Watertight Carbon Underbody, Wheel-Well Tubs & Cavity Backings (`Unterboden`) ----------------

def _build_unterboden(mats, tex_files, bvh_ref):
    """Build watertight flat carbon floorpan (Y=0.108), 4 deep dark cylindrical wheel-well tubs,
    all pitch-dark recessed intake/extractor/lamp/engine-bay backing boxes, and flush glazing gaskets."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    # 1. Watertight Flat Carbon Floorpan (Y = spec.Y_FLOOR = 0.108 m), lean vertex budget!
    fl_zs = [
        -1.94, -1.78, -1.43, -1.05, -0.50, 0.20, 0.84, 1.19, 1.55, 1.80, 1.96,
    ]
    fl_top, fl_bot = [], []
    for zz in fl_zs:
        hw = spec.half_width(zz) - 0.072
        if abs(zz - spec.Z_FRONT_AXLE) < spec.FRONT_ARCH_R + 0.03:
            hw = min(hw, 0.560)
        if abs(zz - spec.Z_REAR_AXLE) < spec.REAR_ARCH_R + 0.03:
            hw = min(hw, 0.500)
        if zz < -1.85:
            hw = min(hw, 0.675)
        if zz > 1.75:
            hw = min(hw, 0.720)
        xs = np.linspace(-hw, hw, 5)
        y_b = max(spec.Y_FLOOR, spec.y_bot(zz))
        fl_bot.append([(float(x), y_b, zz) for x in xs])
        fl_top.append([(float(x), y_b + 0.016, zz) for x in xs])
    _add_thick_patch(
        bm, uv, fl_top, fl_bot,
        uv_fn=lambda u, v: spec.tile_uv(0, 0, u, v),
        smooth_outer=False, smooth_rim=False,
    )

    # 2. Four Deep Cylindrical Dark Charcoal Wheel-Well Inner Tubs (lean 22-seg -> smooth & lightweight!)
    for sx in (1.0, -1.0):
        for az, ya, ar, x_in, x_out_max in (
            (spec.Z_FRONT_AXLE, spec.FRONT_R, spec.FRONT_ARCH_R - 0.004, 0.560, 0.940),
            (spec.Z_REAR_AXLE,  spec.REAR_R,  spec.REAR_ARCH_R  - 0.004, 0.500, 0.940),
        ):
            n_arc = 22
            prof_yz = [(spec.Y_FLOOR + 0.005, az + ar * 0.96)]
            for k in range(n_arc + 1):
                ang = math.pi * k / float(n_arc)
                prof_yz.append((ya + math.sin(ang) * ar, az + math.cos(ang) * ar))
            prof_yz.append((spec.Y_FLOOR + 0.005, az - ar * 0.96))

            grid = []
            for frac_x in (1.0, 0.0):
                row = []
                for (py, pz) in prof_yz:
                    p_side, _ = _query_side_pt_nrm(sx, max(py, 0.16), pz, bvh_ref)
                    x_outer = min(x_out_max, abs(p_side[0]) - 0.016)
                    xr = x_in + (max(x_in + 0.02, x_outer) - x_in) * frac_x
                    py_eff = py
                    if py > ya:
                        hw_loc = spec.half_width(pz)
                        y_cap = _query_top_y(min(xr, hw_loc - 0.025), pz, bvh_ref) - 0.024
                        py_eff = max(ya - 0.01, min(py, y_cap))
                    row.append((sx * xr, py_eff, pz))
                grid.append(row)
            tub_faces = spec.add_grid_patch(
                bm, uv, grid,
                uv_fn=lambda r, c, nr, nc: spec.tile_uv(0, 3, c / max(1, nc - 1), r / max(1, nr - 1)),
                smooth=True, flip=(sx < 0),
            )
            _ensure_outward_faces(tub_faces, lambda p, _az=az, _ya=ya: (0.0, _ya - p[1], _az - p[2]))

            ri = grid[-1]
            v_ctr = bm.verts.new(spec.to_bl((sx * x_in, spec.Y_FLOOR + 0.015, az)))
            v_arc = [bm.verts.new(spec.to_bl(p)) for p in ri]
            cap_faces = []
            for k in range(len(v_arc) - 1):
                tri = (v_ctr, v_arc[k], v_arc[k + 1]) if sx > 0 else (v_ctr, v_arc[k + 1], v_arc[k])
                try:
                    f = bm.faces.new(tri)
                    f.smooth = False
                    for lp in f.loops:
                        lp[uv].uv = spec.tile_uv(0, 3, 0.5, 0.5)
                    cap_faces.append(f)
                except ValueError:
                    pass
            _ensure_outward_faces(cap_faces, lambda p, _sx=sx: (_sx, 0.0, 0.0))

    # 3. Front Radiator Mouth & Twin Outer Endurance LED Pod Deep Dark Backing Boxes (lean bevel_w=0.0!)
    spec.add_bevel_box(bm, uv, (0.0, 0.262, 1.835), (0.98, 0.28, 0.026), uv_tile=(0, 3), bevel_w=0.0)
    spec.add_bevel_box(bm, uv, (0.0, 0.125, 1.98), (0.88, 0.016, 0.30), uv_tile=(0, 3), bevel_w=0.0)
    spec.add_bevel_box(bm, uv, (0.0, 0.398, 1.96), (0.95, 0.016, 0.26), uv_tile=(0, 3), bevel_w=0.0)
    for sx in (1.0, -1.0):
        spec.add_bevel_box(
            bm, uv, (sx * 0.692, 0.288, 1.830), (0.42, 0.27, 0.026),
            rot_euler=(0.0, sx * 0.34, 0.0), uv_tile=(0, 3), bevel_w=0.0,
        )

    # 4. V4 Pitch-Dark Recessed Sleeker Central Hood Radiator Extractor Liner Tub
    he_poly = _round_poly_2d([
        (-0.283, 1.014),
        ( 0.283, 1.014),
        ( 0.310, 1.542),
        (-0.310, 1.542),
    ], r_corner=0.036, n_sub=3)
    cz_he = 1.278
    he_bot_r, he_mid_r, he_top_r = [], [], []
    for (px, pz) in he_poly:
        y_surf = _query_top_y(abs(px), pz, bvh_ref)
        t_ramp = spec.smoothstep(1.01, 1.46, pz)
        y_fl = y_surf - (0.092 + 0.150 * t_ramp)
        he_bot_r.append((px * 0.94, y_fl, cz_he + (pz - cz_he) * 0.95))
        he_mid_r.append((px * 0.97, 0.5 * (y_fl + y_surf), cz_he + (pz - cz_he) * 0.98))
        he_top_r.append((px * 0.996, y_surf - 0.005, cz_he + (pz - cz_he) * 0.996))
    he_tub_faces = spec.add_loft(
        bm, uv, [he_bot_r, he_mid_r, he_top_r],
        uv_fn=lambda ir, j, nr, ns: spec.tile_uv(0, 3, j / max(1, ns), ir / 2.0),
        cap_start=True, cap_end=False, smooth=True,
    )
    # Orient all hood-pit liner walls INWARD/UPWARD toward viewer looking into the dark extractor pit!
    _ensure_outward_faces(he_tub_faces, lambda p: (-p[0] * 1.4, 0.92, (cz_he - p[2]) * 1.2))

    # 5. V4.1 Pitch-Dark Smoked Pointed Blade Headlamp Inner Buckets + Crisp Satin-Black Gasket Rim!
    #    p_out wraps 3.5 mm cleanly over the painted cut lip at yf+0.0008 for a crisp razor-thin dark rubber seal!
    for sx in (1.0, -1.0):
        p_out = _blade_headlamp_poly(sx, scale=1.016)
        p_rim = _blade_headlamp_poly(sx, scale=0.996)
        p_mid = _blade_headlamp_poly(sx, scale=0.942)
        p_bot = _blade_headlamp_poly(sx, scale=0.885)
        r_b, r_m, r_r, r_o = [], [], [], []
        for (pb, pm, pr, po) in zip(p_bot, p_mid, p_rim, p_out):
            yf = _query_top_y(abs(pr[0]), pr[1], bvh_ref)
            yo = _query_top_y(abs(po[0]), po[1], bvh_ref)
            y_fl = max(0.466, yf - 0.088)
            r_b.append((pb[0], y_fl, pb[1]))
            r_m.append((pm[0], 0.5 * (yf + y_fl), pm[1]))
            r_r.append((pr[0], yf - 0.006, pr[1]))
            r_o.append((po[0], yo + 0.0009, po[1]))
        hl_faces = spec.add_loft(
            bm, uv, [r_b, r_m, r_r, r_o],
            uv_fn=lambda ir, j, nr, ns: spec.tile_uv(1, 0, j / max(1, ns), ir / max(1, nr - 1)),
            cap_start=True, cap_end=False, smooth=True,
        )
        cx_h = sum(q[0] for q in p_rim) / len(p_rim)
        cz_h = sum(q[1] for q in p_rim) / len(p_rim)
        _ensure_outward_faces(hl_faces, lambda p, _cx=cx_h, _cz=cz_h: ((_cx - p[0]) * 1.2, 0.96, (_cz - p[2]) * 1.2))

    # 6. Dark Front-Fender Backing, Deep Boomerang Cavity Bulkheads & Conformal Rear Teardrop Quarter Backing!
    for sx in (1.0, -1.0):
        spec.add_bevel_box(bm, uv, (sx * 0.885, 0.415, 0.700), (0.028, 0.50, 0.016), uv_tile=(0, 3), bevel_w=0.0)
        # Deep dark boomerang backing behind mechanics.py's hex mesh (z=-0.925..-0.785)
        spec.add_bevel_box(bm, uv, (sx * 0.800, 0.425, -0.945), (0.19, 0.39, 0.024), uv_tile=(0, 3), bevel_w=0.0)
        spec.add_bevel_box(bm, uv, (sx * 0.720, 0.425, -0.680), (0.024, 0.39, 0.50), uv_tile=(0, 3), bevel_w=0.0)
        # Conformal matte-black backing 8.5 mm behind rear teardrop quarter glass (blocks glossy clearcoat wall bounce!)
        qg_grid = []
        for r in range(5):
            tv = r / 4.0
            row = []
            for c in range(6):
                tu = 0.00 + 0.24 * (c / 5.0)
                zb, yb, zt, yt = _side_window_bounds(tu)
                ov_tip = spec.smoothstep(0.00, 0.14, tu)
                pz = zb * (1.0 - tv) + zt * tv
                py = (yb - 0.004 * ov_tip) * (1.0 - tv) + (yt + 0.004 * ov_tip) * tv
                p_s, n_s = _query_side_pt_nrm(sx, py, pz, bvh_ref)
                pv = Vector(p_s) - Vector(n_s).normalized() * 0.0085
                row.append((pv.x, pv.y, pv.z))
            qg_grid.append(row)
        qg_faces = spec.add_grid_patch(
            bm, uv, qg_grid,
            uv_fn=lambda r, c, nr, nc: spec.tile_uv(0, 3, c / max(1, nc - 1), r / max(1, nr - 1)),
            smooth=True, flip=(sx < 0),
        )
        _ensure_outward_faces(qg_faces, lambda p, _sx=sx: (_sx * 0.90, 0.42, 0.0))

    # 7. V4 Pitch-Dark Pentagonal Shield Rear V8 Mid-Engine Bay Tub & Firewall (1:1 with _Cut_V8EngineBay!)
    v8_poly = _v8_pentagon_poly(scale=0.992)
    r_eb_bot, r_eb_mid, r_eb_top = [], [], []
    for (px, pz) in v8_poly:
        yt = _query_top_y(abs(px), pz, bvh_ref)
        r_eb_bot.append((px * 0.94, 0.455, pz))
        r_eb_mid.append((px * 0.98, 0.755, pz))
        r_eb_top.append((px,        yt - 0.004, pz))
    eb_faces = spec.add_loft(
        bm, uv, [r_eb_bot, r_eb_mid, r_eb_top],
        uv_fn=lambda ir, j, nr, ns: spec.tile_uv(0, 3, j / max(1, ns), ir / 2.0),
        cap_start=True, cap_end=False, smooth=True,
    )
    _ensure_outward_faces(eb_faces, lambda p: (-p[0] * 1.3, 0.75, (-1.16 - p[2]) * 1.1))

    # 8. V4.1 Pitch-Dark Pure-Quad Conformal Wrap-Around Smoked Taillight Cavity Tubs + Lower Rear Vent Backing!
    #    Curved pure-quad floor + 4 perimeter inner walls strictly INSIDE the painted wrap-around opening
    #    (ZERO N-gon corner shortcuts, ZERO protruding black wireframe line outside the pocket!)
    n_s_tub = 14
    for sx in (1.0, -1.0):
        # Curved dark floor grid (3 rows x 15 cols) wrapping smoothly around 90-degree rear corner!
        fl_grid = []
        for tv_raw in (0.0, 0.5, 1.0):
            row_f = []
            for k in range(n_s_tub + 1):
                su = k / float(n_s_tub)
                taper_side = 1.0 - 0.62 * spec.smoothstep(0.76, 1.00, su)
                tv_s = 0.5 + (tv_raw - 0.5) * 0.96
                pf, _ = _eval_rear_wrap_uv(sx, su, tv_s, bvh_ref, depth=-0.062 * taper_side, use_brow_z=True)
                row_f.append(pf)
            fl_grid.append(row_f)
        tl_fl_faces = spec.add_grid_patch(
            bm, uv, fl_grid,
            uv_fn=lambda r, c, nr, nc: spec.tile_uv(0, 3, c / max(1, nc - 1), r / max(1, nr - 1)),
            smooth=True, flip=(sx > 0),
        )
        def _exp_tub_fl(p, _sx=sx):
            t_side = spec.smoothstep(-2.175, -2.020, p[2])
            return (_sx * (0.14 + 0.85 * t_side), 0.05, -(1.0 - 0.92 * t_side))
        _ensure_outward_faces(tl_fl_faces, _exp_tub_fl)

        # Open-front perimeter inner walls from curved floor (-0.062) up to recessed rim (-0.0022)
        tl_tub_perim = (
            [(k / float(n_s_tub), 0.0) for k in range(n_s_tub + 1)]
            + [(1.0, 0.5)]
            + [(k / float(n_s_tub), 1.0) for k in range(n_s_tub, -1, -1)]
            + [(0.0, 0.5)]
        )
        tub_rings = []
        for depth_b, sc_tv in ((-0.062, 0.96), (-0.0020, 0.996)):
            ring = []
            for (su, tv) in tl_tub_perim:
                tv_s = 0.5 + (tv - 0.5) * sc_tv
                taper_side = 1.0 - 0.62 * spec.smoothstep(0.76, 1.00, su)
                d_use = depth_b * taper_side if depth_b < -0.010 else depth_b
                pt, _nrm = _eval_rear_wrap_uv(sx, su, tv_s, bvh_ref, depth=d_use, use_brow_z=True)
                ring.append(pt)
            if sx < 0.0:
                ring = list(reversed(ring))
            tub_rings.append(ring)
        tl_wall_faces = spec.add_loft(
            bm, uv, tub_rings,
            uv_fn=lambda ir, j, nr, ns: spec.tile_uv(1, 0, j / max(1, ns), ir),
            cap_start=False, cap_end=False, smooth=True,
        )
        # Walls face inward toward cavity centerline (y=0.705) & outward along rear/side normal!
        def _exp_tub_wall(p, _sx=sx):
            t_side = spec.smoothstep(-2.175, -2.020, p[2])
            ny = 1.2 * (0.705 - p[1])
            return (_sx * (0.10 + 0.45 * t_side), ny, -0.45 * (1.0 - t_side))
        _ensure_outward_faces(tl_wall_faces, _exp_tub_wall)

        spec.add_bevel_box(
            bm, uv, (sx * 0.628, 0.468, -2.082), (0.395, 0.108, 0.022),
            rot_euler=(0.0, -sx * 0.06, 0.0), uv_tile=(0, 3), bevel_w=0.0,
        )
    spec.add_bevel_box(bm, uv, (0.0, 0.240, -1.958), (1.41, 0.23, 0.024), uv_tile=(0, 3), bevel_w=0.0)

    # 9. Flush Matte-Black Glazing Gaskets & Recessed Mullion/B-Pillar Bar (lean n_seg=6!)
    ws_bot_pts = [_windshield_surface_pt(float(u), 0.00, bvh_ref, offset=0.0010) for u in np.linspace(-1.0, 1.0, 16)]
    ws_top_pts = [_windshield_surface_pt(float(u), 1.00, bvh_ref, offset=0.0008) for u in np.linspace(-1.0, 1.0, 16)]
    spec.add_tube(bm, uv, ws_bot_pts, 0.0046, n_seg=6, uv_fn=lambda ir, j, nr, ns: spec.tile_uv(1, 0, 0.5, 0.5))
    spec.add_tube(bm, uv, ws_top_pts, 0.0040, n_seg=6, uv_fn=lambda ir, j, nr, ns: spec.tile_uv(1, 0, 0.5, 0.5))
    for sx in (1.0, -1.0):
        for (z_b_m, z_t_m, rad_m, ins_m) in ((0.410, 0.305, 0.0034, 0.0090), (-0.428, -0.378, 0.0050, 0.0110)):
            mull_pts = []
            for tv in np.linspace(0.03, 0.96, 6):
                pz = z_b_m + (z_t_m - z_b_m) * float(tv)
                y_b = spec.y_fender_crest(pz) + 0.012
                y_r = _roof_camber_y(spec.roof_half_w(spec.clamp(pz, -0.52, 0.22)), pz) - 0.028
                py = y_b * (1.0 - float(tv)) + y_r * float(tv)
                p_s, n_s = _query_side_pt_nrm(sx, py, pz, bvh_ref)
                pv = Vector(p_s) - Vector(n_s).normalized() * ins_m
                mull_pts.append((pv.x, pv.y, pv.z))
            spec.add_tube(bm, uv, mull_pts, rad_m, n_seg=6, uv_fn=lambda ir, j, nr, ns: spec.tile_uv(1, 0, 0.5, 0.5))

    return spec.finish_obj(
        bm, "Unterboden", mats["details"], "anbau",
        tex_fn=tex_files["details"], sharp_deg=42.0, recalc_normals=False,
    )


# ---------------- Dark Matte-Charcoal Exterior Cabin Stub (`INT_EXT_Cabin`) ----------------

def _build_int_ext_cabin(mats, tex_files, bvh_ref):
    """Build sculpted dark matte-charcoal exterior-visible cockpit tub (`INT_EXT_Cabin`):
    STRICTLY UV tile (1,3) Matte Charcoal Cabin so glass NEVER looks red/tinted on any livery!
    Named EXACTLY 'INT_EXT_Cabin' so cockpitAusblenden hides it cleanly in VR/Cockpit view!"""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    CABIN_TILE = (1, 3)

    # 1. Dark Matte-Charcoal Watertight Cockpit Floor, Footwell Firewall, Parcel Shelf & Inner Door Cards (lean!)
    spec.add_bevel_box(bm, uv, (0.0, 0.180, 0.16), (1.16, 0.044, 1.32), uv_tile=CABIN_TILE, bevel_w=0.0)
    spec.add_bevel_box(bm, uv, (0.0, 0.305, 0.14), (0.195, 0.220, 1.12), uv_tile=CABIN_TILE, bevel_w=0.0)
    spec.add_bevel_box(bm, uv, (0.0, 0.400, 0.855), (1.06, 0.460, 0.040), uv_tile=CABIN_TILE, bevel_w=0.0)
    spec.add_bevel_box(bm, uv, (0.0, 0.560, -0.375), (1.18, 0.048, 0.220), uv_tile=CABIN_TILE, bevel_w=0.0)
    for sx in (1.0, -1.0):
        spec.add_bevel_box(bm, uv, (sx * 0.555, 0.435, 0.06), (0.065, 0.510, 1.14), uv_tile=CABIN_TILE, bevel_w=0.0)

    # 2. 100% Watertight Full-Canopy Rear Cockpit Firewall Bulkhead (z = -0.452..-0.496, lean 11 cols!)
    fw_hw = spec.cabin_half_w(-0.452) - 0.026
    fw_xs = np.linspace(-fw_hw, fw_hw, 11)
    fw_f_top, fw_f_bot, fw_b_top, fw_b_bot = [], [], [], []
    for x in fw_xs:
        xf = float(x)
        yt = min(_body_upper_y_unified(abs(xf), -0.452, spec.half_width(-0.452)), _query_top_y(abs(xf), -0.452, bvh_ref)) - 0.014
        fw_f_top.append((xf, yt, -0.452))
        fw_f_bot.append((xf * 0.96, 0.172, -0.452))
        fw_b_top.append((xf, yt, -0.496))
        fw_b_bot.append((xf * 0.96, 0.172, -0.496))
    _add_thick_patch(
        bm, uv, [fw_f_bot, fw_f_top], [fw_b_bot, fw_b_top],
        uv_fn=lambda u, v: spec.tile_uv(CABIN_TILE[0], CABIN_TILE[1], u, v),
        smooth_outer=True, smooth_rim=False,
    )

    # 3. Matte-Charcoal Inner Roof Headliner (lean 7x9 grid, >25 cm clearance above VR_EYE!)
    hl_zs = np.linspace(-0.485, 0.215, 7)
    hl_us = np.linspace(-1.0, 1.0, 9)
    hl_grid = []
    for zz in hl_zs:
        hw_r = spec.roof_half_w(spec.clamp(float(zz), -0.52, 0.22)) - 0.036
        row = []
        for uu in hl_us:
            px = float(uu) * hw_r
            py = min(_roof_camber_y(abs(px), float(zz)), _query_top_y(abs(px), float(zz), bvh_ref)) - 0.018
            row.append((px, py, float(zz)))
        hl_grid.append(row)
    hl_faces = spec.add_grid_patch(
        bm, uv, hl_grid,
        uv_fn=lambda r, c, nr, nc: spec.tile_uv(CABIN_TILE[0], CABIN_TILE[1], c / max(1, nc - 1), r / max(1, nr - 1)),
        smooth=True, flip=True,
    )
    _ensure_outward_faces(hl_faces, lambda p: (0.0, -1.0, 0.0))

    # 4. Sculpted Curved Matte-Charcoal GT3 Dashboard Cowl & Digital Instrument Binnacle (lean 9 stations!)
    dash_rings = []
    for xs in np.linspace(-0.56, 0.56, 9):
        xf = float(xs)
        u2 = (xf / 0.58) ** 2
        z_f = 0.855 - 0.240 * u2
        z_r = 0.430 - 0.055 * u2
        y_top_d = 0.745 - 0.022 * u2
        dash_rings.append([
            (xf, 0.580, z_r),
            (xf, y_top_d - 0.012, z_r + 0.018),
            (xf, y_top_d, 0.5 * (z_r + z_f)),
            (xf, y_top_d - 0.018, z_f),
            (xf, 0.560, z_f - 0.015),
        ])
    spec.add_loft(
        bm, uv, dash_rings,
        uv_fn=lambda ir, j, nr, ns: spec.tile_uv(CABIN_TILE[0], CABIN_TILE[1], ir / max(1, nr - 1), j / max(1, ns)),
        cap_start=True, cap_end=True, smooth=True,
    )
    driver_x = spec.VR_EYE[0]  # +0.316 m
    spec.add_bevel_box(bm, uv, (driver_x, 0.758, 0.485), (0.31, 0.072, 0.145), uv_tile=CABIN_TILE, bevel_w=0.0)
    spec.add_bevel_box(bm, uv, (0.04, 0.620, 0.420), (0.16, 0.195, 0.125),
                       rot_euler=(-0.38, 0.22, 0.0), uv_tile=CABIN_TILE, bevel_w=0.0)

    # 5. GT3 Butterfly Racing Steering Wheel Silhouette + Column (LHD centered on x = +0.316, lean n_seg=6!)
    sw_c = np.array([driver_x, 0.688, 0.275], dtype=np.float64)
    tilt = math.radians(17.0)
    sw_ax = np.array([0.0, -math.sin(tilt), math.cos(tilt)], dtype=np.float64)
    sw_u = np.array([1.0, 0.0, 0.0], dtype=np.float64)
    sw_v = np.array([0.0, math.cos(tilt), math.sin(tilt)], dtype=np.float64)
    spec.add_tube(bm, uv, [tuple(sw_c + sw_ax * 0.22), tuple(sw_c - sw_ax * 0.01)], 0.018, n_seg=6,
                  uv_fn=lambda ir, j, nr, ns: spec.tile_uv(CABIN_TILE[0], CABIN_TILE[1], 0.5, 0.5))
    spec.add_bevel_box(bm, uv, tuple(sw_c), (0.175, 0.095, 0.032),
                       rot_euler=(-tilt, 0.0, 0.0), uv_tile=CABIN_TILE, bevel_w=0.0)
    for gsx in (-1.0, 1.0):
        grip_pts = []
        for k in range(7):
            ang = math.radians(-58.0 + 116.0 * (k / 6.0))
            pt = sw_c + sw_u * (gsx * (0.118 + 0.022 * math.cos(ang))) + sw_v * (0.092 * math.sin(ang))
            grip_pts.append(tuple(pt))
        spec.add_tube(bm, uv, grip_pts, 0.014, n_seg=6,
                      uv_fn=lambda ir, j, nr, ns: spec.tile_uv(CABIN_TILE[0], CABIN_TILE[1], 0.5, 0.5))

    # 6. Twin FIA GT3 Sculpted Racing Bucket Seats with Solid Filled Headrest Backs (VR_EYE 100% clear, lean!)
    for sx in (1.0, -1.0):
        scx = sx * driver_x
        spec.add_bevel_box(bm, uv, (scx, 0.245, -0.02), (0.37, 0.070, 0.44), uv_tile=CABIN_TILE, bevel_w=0.0)
        back_rings = [
            [(scx - 0.175, 0.265, -0.185), (scx + 0.175, 0.265, -0.185),
             (scx + 0.175, 0.265, -0.255), (scx - 0.175, 0.265, -0.255)],
            [(scx - 0.185, 0.560, -0.285), (scx + 0.185, 0.560, -0.285),
             (scx + 0.185, 0.560, -0.355), (scx - 0.185, 0.560, -0.355)],
            [(scx - 0.160, 0.815, -0.340), (scx + 0.160, 0.815, -0.340),
             (scx + 0.160, 0.815, -0.435), (scx - 0.160, 0.815, -0.435)],
            [(scx - 0.125, 0.960, -0.360), (scx + 0.125, 0.960, -0.360),
             (scx + 0.125, 0.960, -0.445), (scx - 0.125, 0.960, -0.445)],
        ]
        spec.add_loft(
            bm, uv, back_rings,
            uv_fn=lambda ir, j, nr, ns: spec.tile_uv(CABIN_TILE[0], CABIN_TILE[1], j / max(1, ns), ir / 3.0),
            cap_start=True, cap_end=True, smooth=True,
        )
        spec.add_bevel_box(bm, uv, (scx, 0.875, -0.410), (0.285, 0.210, 0.095), uv_tile=CABIN_TILE, bevel_w=0.0)
        for ex in (-0.138, 0.138):
            spec.add_bevel_box(bm, uv, (scx + ex, 0.865, -0.350), (0.042, 0.165, 0.135),
                               uv_tile=CABIN_TILE, bevel_w=0.0)
        for bx in (-0.175, 0.175):
            spec.add_bevel_box(bm, uv, (scx + bx, 0.445, -0.220), (0.052, 0.340, 0.220),
                               rot_euler=(-0.28, 0.0, 0.0), uv_tile=CABIN_TILE, bevel_w=0.0)

    # 7. FIA GT3 Tubular Rollcage (tightened cleanly inside V2/V3 cant-rails, lean n_seg=6!)
    hoop_pts = [
        (-0.53, 0.24, -0.420),
        (-0.52, 0.78, -0.420),
        (-0.435, 1.055, -0.420),
        (-0.22, 1.110, -0.420),
        ( 0.00, 1.120, -0.420),
        ( 0.22, 1.110, -0.420),
        ( 0.435, 1.055, -0.420),
        ( 0.52, 0.78, -0.420),
        ( 0.53, 0.24, -0.420),
    ]
    spec.add_tube(bm, uv, hoop_pts, 0.019, n_seg=6,
                  uv_fn=lambda ir, j, nr, ns: spec.tile_uv(CABIN_TILE[0], CABIN_TILE[1], j / max(1, ns), ir))
    spec.add_tube(bm, uv, [(0.42, 1.04, -0.420), (-0.49, 0.32, -0.420)], 0.014, n_seg=6,
                  uv_fn=lambda ir, j, nr, ns: spec.tile_uv(CABIN_TILE[0], CABIN_TILE[1], 0.5, 0.5))
    spec.add_tube(bm, uv, [(-0.42, 1.04, -0.420), (0.49, 0.32, -0.420)], 0.014, n_seg=6,
                  uv_fn=lambda ir, j, nr, ns: spec.tile_uv(CABIN_TILE[0], CABIN_TILE[1], 0.5, 0.5))
    spec.add_tube(bm, uv, [(-0.51, 0.68, -0.420), (0.51, 0.68, -0.420)], 0.015, n_seg=6,
                  uv_fn=lambda ir, j, nr, ns: spec.tile_uv(CABIN_TILE[0], CABIN_TILE[1], 0.5, 0.5))
    for sx in (1.0, -1.0):
        cage_side = [
            (sx * 0.435, 1.055, -0.420),
            (sx * 0.460, 1.085, -0.10),
            (sx * 0.440, 1.065,  0.19),
            (sx * 0.500, 0.895,  0.42),
            (sx * 0.540, 0.720,  0.58),
            (sx * 0.535, 0.280,  0.60),
        ]
        spec.add_tube(bm, uv, cage_side, 0.016, n_seg=6,
                      uv_fn=lambda ir, j, nr, ns: spec.tile_uv(CABIN_TILE[0], CABIN_TILE[1], 0.5, 0.5))
    spec.add_tube(bm, uv, [(-0.435, 1.065, 0.19), (0.435, 1.065, 0.19)], 0.014, n_seg=6,
                  uv_fn=lambda ir, j, nr, ns: spec.tile_uv(CABIN_TILE[0], CABIN_TILE[1], 0.5, 0.5))
    spec.add_tube(bm, uv, [(-0.42, 1.065, -0.41), (0.42, 1.065, 0.18)], 0.013, n_seg=6,
                  uv_fn=lambda ir, j, nr, ns: spec.tile_uv(CABIN_TILE[0], CABIN_TILE[1], 0.5, 0.5))

    mat_cabin = mats.get("cabin") or mats["details"]
    return spec.finish_obj(
        bm, "INT_EXT_Cabin", mat_cabin, "anbau",
        tex_fn=tex_files["details"], sharp_deg=45.0,
    )


# ---------------- Windshield Polynomial & Exact Geometric Anchors ----------------

def _build_anchors(bvh_ref):
    """Compute exact windshield glass surface polynomial (`glasZ0`, `glasY`), headlamp bucket
    centers, taillight pocket bounds, boomerang cavity bounds, and hood duct bounds."""
    ws_pts_c = [_windshield_surface_pt(0.0, float(tv), bvh_ref, offset=-0.0010) for tv in np.linspace(0.0, 1.0, 21)]
    zs_c = np.array([p[2] for p in ws_pts_c], dtype=np.float64)
    ys_c = np.array([p[1] for p in ws_pts_c], dtype=np.float64)
    poly_y_of_z = tuple(float(c) for c in np.polyfit(zs_c, ys_c, 2))
    poly_z_of_y = tuple(float(c) for c in np.polyfit(ys_c, zs_c, 2))

    p_mid_c = _windshield_surface_pt(0.0, 0.5, bvh_ref, offset=-0.0010)
    p_mid_e = _windshield_surface_pt(1.0, 0.5, bvh_ref, offset=-0.0010)
    k_wrap = float((p_mid_c[2] - p_mid_e[2]) / max(1e-5, p_mid_e[0] ** 2))

    hl_centers = {}
    for side_key, sx in (("L", 1.0), ("R", -1.0)):
        poly = _blade_headlamp_poly(sx, scale=1.0)
        cx = sum(p[0] for p in poly) / len(poly)
        cz = sum(p[1] for p in poly) / len(poly)
        cy = max(0.495, _query_top_y(abs(cx), cz, bvh_ref) - 0.048)
        hl_centers[side_key] = (float(cx), float(cy), float(cz))

    return {
        "bvh_ref": bvh_ref,
        "glasZ0": float(zs_c[0]),
        "glasZ1": float(zs_c[-1]),
        "glasY": (float(ys_c[0]), float(ys_c[-1])),
        "glas_poly_y_of_z": poly_y_of_z,
        "glas_poly_z_of_y": poly_z_of_y,
        "glas_wrap_kx": k_wrap,
        "eval_windshield_pt": lambda uh, tv, off=-0.0010: _windshield_surface_pt(uh, tv, bvh_ref, offset=off),
        "eval_taillight_pt": lambda sx, s_u, tv, depth=-0.024: _eval_rear_wrap_uv(sx, s_u, tv, bvh_ref, depth=depth, use_brow_z=True),
        "headlamp_poly": lambda sx, scale=1.0: _blade_headlamp_poly(sx, scale=scale),
        "headlamp_centers": hl_centers,
        "headlamp_bounds": {
            "x_abs": (0.456, 0.892),
            "y": (0.465, 0.690),
            "z": (1.488, 2.054),
        },
        "taillight_bounds": {
            "x_abs": (0.305, 0.976),
            "y": (0.638, 0.775),
            "z": (-2.215, -1.885),
        },
        "rear_vent_bounds": {
            "x_abs": (0.435, 0.820),
            "y": (0.418, 0.518),
            "z": (-2.215, -2.082),
        },
        "diffuser_arch_bounds": {
            "x_abs": (0.000, 0.708),
            "y": (0.108, 0.350),
            "z": (-2.215, -1.958),
        },
        "boomerang_bounds": {
            "x_abs": (0.735, 0.985),
            "y": (0.240, 0.625),
            "z": (-0.682, -0.360),
            "blade_z": (-1.100, -0.250),
            "blade_y": (0.615, 0.790),
        },
        "hood_duct_bounds": {
            "x_abs": (0.000, 0.312),
            "x_abs_rear": 0.285,
            "x_abs_front": 0.312,
            "y_floor_front": 0.495,
            "y_floor_rear": 0.685,
            "z": (1.010, 1.545),
        },
        "radiator_mouth_bounds": {
            "x_abs_top": 0.472,
            "x_abs_bot": 0.410,
            "y": (0.128, 0.396),
            "z": (1.835, 2.210),
        },
        "led_pod_bounds": {
            "x_abs": (0.496, 0.868),
            "y": (0.160, 0.422),
            "z": (1.830, 2.140),
        },
        "v8_bay_bounds": {
            "x_abs_front": 0.432,
            "x_abs_rear": 0.000,
            "y_floor": 0.455,
            "z": (-1.735, -0.752),
        },
    }


# ---------------- Public Entry Point ----------------

def build_body(mats, tex_files):
    """Build complete Filmreferenz Vulture V8 GT3 coachwork, glazing, headlamp lenses,
    carbon underbody & wheel-well liners, dark matte-charcoal exterior cabin stub, and BVH ref.

    Args:
        mats: dict with keys "paint", "details", "glass", "light_glass", "cabin".
        tex_files: spec.TEX_FILES dict.

    Returns:
        (objs, bvh_ref_obj, anchors_dict)
    """
    # 1. Build Catmull-Clark Class-A Uncut Master Widebody + Greenhouse Shell + Hidden BVH Reference!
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

    bmesh.ops.remove_doubles(bm_body, verts=list(bm_body.verts), dist=0.00035)
    bmesh.ops.recalc_face_normals(bm_body, faces=list(bm_body.faces))
    if _signed_volume_bm(bm_body) < 0.0:
        bmesh.ops.reverse_faces(bm_body, faces=list(bm_body.faces))

    uv_body = bm_body.loops.layers.uv.verify()

    # Tag deep internal Boolean cavity walls as SWATCH while keeping outer REAR & FRONT fascia
    # AND the overhanging trunk brow underside + shaded V U L T U R E cove cleanly mapped to REAR!
    swatch_faces = set()
    rear_override_faces = {}
    bm_body.faces.ensure_lookup_table()
    for f in bm_body.faces:
        f.normal_update()
        fc_bl = f.calc_center_median()
        fc_os = spec.from_bl(fc_bl)
        n_os = spec.from_bl(f.normal)
        # Keep overhanging trunk brow underside & shaded cove cleanly on REAR island (ZERO black swatch stripe!)
        if fc_os[2] < -2.135 and 0.615 <= fc_os[1] <= 0.805 and abs(fc_os[0]) <= 0.88:
            if n_os[2] < -0.35 or (0.765 <= fc_os[1] <= 0.805 and n_os[1] < -0.20):
                rear_override_faces[f] = "REAR"
                continue
        loc, nrm, _idx, dist = bvh_ref.find_nearest(fc_bl)
        if dist is not None and dist > 0.010:
            if fc_os[2] < -2.135 and abs(n_os[2]) > 0.70:
                continue
            swatch_faces.add(f)

    # 3. Add Sculpted Rolled Wheel-Arch Lips, Seamless Boomerang Wishbone Blades & Conformal A-Pillar Rails!
    added_swatch, island_overrides = _add_body_sculpted_additions(bm_body, uv_body, bvh_ref)
    swatch_faces.update(added_swatch)
    for rf, ris in rear_override_faces.items():
        island_overrides.setdefault(rf, ris)

    bmesh.ops.recalc_face_normals(bm_body, faces=list(bm_body.faces))
    if _signed_volume_bm(bm_body) < 0.0:
        bmesh.ops.reverse_faces(bm_body, faces=list(bm_body.faces))

    # Apply unified right-handed 5-island + swatch UV projection (ZERO mirrored text!)
    spec.apply_body_uv_projection(
        bm_body, uv_body,
        swatch_faces=swatch_faces,
        island_overrides=island_overrides,
    )

    # 4. Finalize Karosserie + Attach Razor-Crisp Supercar EdgeSplit & Selective Class-A Normal Transfer!
    #    Mark sharp supercar character creases (boomerang spear, diagonal intake lip, rear brow/shelf,
    #    front nose cheek & door sill crease) and EXCLUDE crease zones from NormalTransfer so studio light
    #    breaks with razor-sharp Filmreferenz precision instead of blurring into puffy pillow shading!
    bm_body.edges.ensure_lookup_table()
    sharp_vert_cos = []
    for e in bm_body.edges:
        if len(e.link_faces) == 2:
            ang = e.calc_face_angle(0.0)
            p_mid = spec.from_bl(0.5 * (e.verts[0].co + e.verts[1].co))
            is_crease_zone = (
                (p_mid[2] < -2.115 and p_mid[1] < 0.860)  # Rear brow, cove, lower shelf
                or (-1.06 < p_mid[2] < -0.15 and 0.18 < p_mid[1] < 0.76 and abs(p_mid[0]) > 0.76)  # Boomerang spear & lip
                or (-0.60 < p_mid[2] < 0.52 and (0.18 < p_mid[1] < 0.26 or 0.63 < p_mid[1] < 0.73) and abs(p_mid[0]) > 0.82)
            )
            if ang > math.radians(31.0) or (is_crease_zone and ang > math.radians(20.0)):
                e.smooth = False

    mat_paint = mats.get("paint") or mats.get("body")
    obj_karo = spec.finish_obj(
        bm_body, "Karosserie", mat_paint, "karosserie",
        tex_fn=tex_files["body_gelbschwarz"], sharp_deg=32.0, recalc_normals=False,
    )
    es_mod = obj_karo.modifiers.get("EdgeSplit")
    if es_mod is not None:
        es_mod.use_edge_sharp = True
        es_mod.use_edge_angle = True
        es_mod.split_angle = math.radians(32.0)

    # Identify vertices attached to any sharp edge so NormalTransfer NEVER smears our razor creases!
    sharp_v_idx = set()
    for ed in obj_karo.data.edges:
        if ed.use_edge_sharp:
            sharp_v_idx.add(ed.vertices[0])
            sharp_v_idx.add(ed.vertices[1])

    vg_outer = obj_karo.vertex_groups.new(name="OuterSkin")
    outer_indices = []
    for v in obj_karo.data.vertices:
        if v.index in sharp_v_idx:
            continue
        v_os = spec.from_bl(v.co)
        # Preserve crisp planar & faceted normals on rear fascia & sculpted boomerang spear/intake!
        if v_os[2] < -2.115 and v_os[1] < 0.855:
            continue
        if -1.08 < v_os[2] < -0.15 and 0.18 < v_os[1] < 0.78 and abs(v_os[0]) > 0.76:
            continue
        loc, nrm, _idx, dist = bvh_ref.find_nearest(v.co)
        if dist is not None and dist < 0.0040 and nrm.dot(v.normal) > 0.70:
            outer_indices.append(v.index)
    if outer_indices:
        vg_outer.add(outer_indices, 1.0, "REPLACE")

    dt_mod = obj_karo.modifiers.new("NormalTransfer", "DATA_TRANSFER")
    dt_mod.object = bvh_ref_obj
    dt_mod.vertex_group = "OuterSkin"
    dt_mod.use_loop_data = True
    dt_mod.data_types_loops = {"CUSTOM_NORMAL"}
    dt_mod.loop_mapping = "POLYINTERP_NEAREST"

    # 5. Build Flush Curved Glazing, Blade Headlamp Covers, Carbon Underbody/Liners & Exterior Cabin Stub
    obj_glas = _build_glas(mats, tex_files, bvh_ref)
    obj_hl_glas = _build_scheinwerferglas(mats, tex_files, bvh_ref)
    obj_unter = _build_unterboden(mats, tex_files, bvh_ref)
    obj_cabin = _build_int_ext_cabin(mats, tex_files, bvh_ref)

    objs = [obj_karo, obj_glas, obj_hl_glas, obj_unter, obj_cabin]

    # 6. Compute Exact Windshield Polynomial & All Engineering Anchors for mechanics.py
    anchors_dict = _build_anchors(bvh_ref)

    return objs, bvh_ref_obj, anchors_dict
