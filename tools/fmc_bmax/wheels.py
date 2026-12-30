#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""AAA 48-segment 17" Titanium 5-Double-Spoke Y-Alloy Wheels + Ventilated Brakes + Cast Silver Calipers.

Matches the exact iconic 2013 Ford B-Max Titanium 17" 5-split-Y snowflake/clover alloy wheels
seen in uploaded_media_3, 7, 9, 10!
  - Smooth 48-segment radial tire with contoured shoulder & sidewall bulge
  - Sculpted curved Y-spokes with wide machined beveled faces & curved outer rim junctions
  - Deep recessed 5-lug hub bowl + 5 chrome hex lug nuts + domed blue FMC center cap
  - Ventilated brushed-steel brake rotor + cast metallic silver brake caliper (NO red ST calipers!)
  - Primary FL wheel exported unit-normalized (gruppe='rad', os_unit_ctr/diam/wid)
"""
import math
import bpy
import bmesh
from mathutils import Vector

from . import spec

TEX_WHEEL = spec.TEX_FILES["wheel"]

# UV tiles inside fmc_bmax_wheel.webp (u left->right, v bottom->top)
UV_ALLOY   = (0.04, 0.54, 0.46, 0.96)
UV_TIRE    = (0.52, 0.52, 0.98, 0.98)
UV_ROTOR   = (0.04, 0.04, 0.46, 0.46)
UV_HUB_CAP = (0.64, 0.27, 0.86, 0.48)
UV_CALIPER = (0.54, 0.04, 0.96, 0.20)


def _uv_box(u0, v0, u1, v1, tu, tv):
    return (u0 + (u1 - u0) * tu, v0 + (v1 - v0) * tv)


def _build_single_wheel(name, cx, cy, cz, side, mats, is_primary=False):
    """Build one complete 48-segment tire + sculpted 17" B-Max Y-alloy rim + rotor + silver caliper."""
    R_t = spec.WHEEL_R     # 0.309 m outer tire radius
    R_r = spec.RIM_R       # 0.214 m outer alloy rim radius
    W = spec.TIRE_W        # 0.205 m tire width
    hw = W * 0.5
    n_seg = 48

    def _add_lathe(bm, uv_layer, profile_rx, uv_rect, wrap_u=True, flip=False):
        rings = []
        for x_loc, rad in profile_rx:
            ring = []
            for i in range(n_seg):
                a = 2.0 * math.pi * i / n_seg
                ox = cx + side * x_loc
                oy = cy + rad * math.sin(a)
                oz = cz + rad * math.cos(a)
                ring.append(bm.verts.new(spec.to_bl((ox, oy, oz))))
            rings.append(ring)
        u0, v0, u1, v1 = uv_rect
        for p in range(len(rings) - 1):
            t0 = p / float(len(rings) - 1)
            t1 = (p + 1) / float(len(rings) - 1)
            for i in range(n_seg):
                j = (i + 1) % n_seg
                q = (rings[p][i], rings[p][j], rings[p + 1][j], rings[p + 1][i])
                if (side < 0) ^ flip:
                    q = (q[0], q[3], q[2], q[1])
                f = bm.faces.new(q)
                for idx_l, lp in enumerate(f.loops):
                    su = (i / float(n_seg)) if wrap_u else 0.5
                    sv = t0 if idx_l in (0, 1) else t1
                    lp[uv_layer].uv = _uv_box(u0, v0, u1, v1, su, sv)

    # ---- Part A: 48-Seg Contoured Radial Tire (Matte Rubber) ----
    bm_t = bmesh.new()
    uv_t = bm_t.loops.layers.uv.new("UVMap")
    tire_prof = [
        (-hw * 0.88, R_r - 0.006),
        (-hw * 1.00, R_r + 0.024),
        (-hw * 1.04, R_r + 0.056),
        (-hw * 1.00, R_t - 0.020),
        (-hw * 0.86, R_t - 0.004),
        (-hw * 0.52, R_t),
        ( 0.00,      R_t + 0.001),
        ( hw * 0.52, R_t),
        ( hw * 0.86, R_t - 0.004),
        ( hw * 1.00, R_t - 0.020),
        ( hw * 1.04, R_r + 0.056),
        ( hw * 1.00, R_r + 0.024),
        ( hw * 0.88, R_r - 0.006),
    ]
    _add_lathe(bm_t, uv_t, tire_prof, UV_TIRE, wrap_u=True, flip=False)
    bmesh.ops.recalc_face_normals(bm_t, faces=bm_t.faces)
    me_t = bpy.data.meshes.new(f"{name}_Tire")
    bm_t.to_mesh(me_t)
    bm_t.free()
    obj_t = spec.link_obj(f"{name}_Tire", me_t, mat=mats["wheel"], smooth=True)
    spec.set_mat_tag(obj_t, TEX_WHEEL, gruppe="rad", rolle="rad")
    obj_t["os_name"] = "Reifen_BMax"
    if is_primary:
        obj_t["os_unit_ctr"] = [cx, cy, cz]
        obj_t["os_unit_diam"] = 2.0 * R_t
        obj_t["os_unit_wid"] = W
    else:
        obj_t["os_skip_export"] = True

    # ---- Part B: Sculpted 17" Titanium 5-Double-Spoke Y-Alloy Rim + Rotor + Cast Silver Caliper ----
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    # Outer & inner barrel lip with crisp machined chamfer
    rim_prof = [
        ( hw * 0.87, R_r - 0.003),
        ( hw * 0.94, R_r + 0.004),
        ( hw * 0.96, R_r - 0.006),
        ( hw * 0.86, R_r - 0.017),
        ( hw * 0.68, R_r - 0.022),
        (-hw * 0.80, R_r - 0.026),
        (-hw * 0.88, R_r - 0.003),
    ]
    _add_lathe(bm, uv_layer, rim_prof, UV_ALLOY, wrap_u=False, flip=False)

    # Sculpted 5-lug center hub dish
    hub_prof = [
        ( hw * 0.56, 0.002),
        ( hw * 0.65, 0.030),
        ( hw * 0.62, 0.037),
        ( hw * 0.45, 0.044),
        ( hw * 0.52, 0.072),
        ( hw * 0.36, 0.080),
        ( hw * 0.22, 0.076),
    ]
    _add_lathe(bm, uv_layer, hub_prof, UV_ALLOY, wrap_u=False, flip=True)

    # Domed Blue FMC Center Hub Cap Disc
    cap_r = 0.034
    cap_x = cx + side * (hw * 0.66)
    v_cc = bm.verts.new(spec.to_bl((cap_x + side * 0.005, cy, cz)))
    v_cr = []
    for i in range(24):
        a = 2.0 * math.pi * i / 24
        v_cr.append(bm.verts.new(spec.to_bl((cap_x, cy + cap_r * math.sin(a), cz + cap_r * math.cos(a)))))
    for i in range(24):
        j = (i + 1) % 24
        tri = (v_cc, v_cr[i], v_cr[j]) if side > 0 else (v_cc, v_cr[j], v_cr[i])
        f = bm.faces.new(tri)
        for lp in f.loops:
            _, oy, oz = spec.from_bl(lp.vert.co)
            tu = spec.clamp(0.5 + (oz - cz) / (2.0 * cap_r), 0.0, 1.0)
            tv = spec.clamp(0.5 + (oy - cy) / (2.0 * cap_r), 0.0, 1.0)
            lp[uv_layer].uv = _uv_box(*UV_HUB_CAP, tu, tv)

    # Sculpted Curved Multi-Segment Beveled Y-Spokes (true 2013 B-Max Titanium clover-Y alloy!)
    def _add_curved_spoke(samples, thick=0.022):
        """Loft a beveled trapezoidal cross-section along [(r, ang, width, x_out), ...] samples."""
        sec_rings = []
        for idx_s, (rad, ang, wid, x_out) in enumerate(samples):
            p = Vector((rad * math.cos(ang), rad * math.sin(ang)))
            if idx_s == 0:
                p_n = Vector((samples[1][0] * math.cos(samples[1][1]), samples[1][0] * math.sin(samples[1][1])))
                tang = (p_n - p).normalized()
            elif idx_s == len(samples) - 1:
                p_p = Vector((samples[-2][0] * math.cos(samples[-2][1]), samples[-2][0] * math.sin(samples[-2][1])))
                tang = (p - p_p).normalized()
            else:
                p_p = Vector((samples[idx_s - 1][0] * math.cos(samples[idx_s - 1][1]), samples[idx_s - 1][0] * math.sin(samples[idx_s - 1][1])))
                p_n = Vector((samples[idx_s + 1][0] * math.cos(samples[idx_s + 1][1]), samples[idx_s + 1][0] * math.sin(samples[idx_s + 1][1])))
                tang = (p_n - p_p).normalized()
            nrm = Vector((-tang.y, tang.x))
            hw_f = wid * 0.50
            hw_c = wid * 0.34
            hw_b = wid * 0.38
            # 6-point chamfered machined automotive spoke cross-section (flat crowned face + beveled flanks + back)
            pts_sec = [
                (x_out + 0.002, p - nrm * hw_c),
                (x_out + 0.002, p + nrm * hw_c),
                (x_out - 0.004, p + nrm * hw_f),
                (x_out - thick, p + nrm * hw_b),
                (x_out - thick, p - nrm * hw_b),
                (x_out - 0.004, p - nrm * hw_f),
            ]
            sec_rings.append([bm.verts.new(spec.to_bl((cx + side * xl, cy + pt.y, cz + pt.x))) for xl, pt in pts_sec])

        ns = len(sec_rings[0])
        for k in range(len(sec_rings) - 1):
            for s in range(ns):
                sn = (s + 1) % ns
                q = (sec_rings[k][s], sec_rings[k][sn], sec_rings[k + 1][sn], sec_rings[k + 1][s])
                if side < 0:
                    q = (q[0], q[3], q[2], q[1])
                f = bm.faces.new(q)
                for lp in f.loops:
                    lp[uv_layer].uv = _uv_box(*UV_ALLOY, 0.5, 0.5)
        # End caps
        for cap_r_verts, flip_cap in ((sec_rings[0], True), (sec_rings[-1], False)):
            vc = list(reversed(cap_r_verts)) if ((side < 0) ^ flip_cap) else cap_r_verts
            f = bm.faces.new(vc)
            for lp in f.loops:
                lp[uv_layer].uv = _uv_box(*UV_ALLOY, 0.5, 0.5)

    for k in range(5):
        a0 = k * (2.0 * math.pi / 5.0)
        # Sculpted wide central Y-stem rising gracefully outward from lug hub
        _add_curved_spoke([
            (0.056, a0, 0.044, hw * 0.58),
            (0.088, a0, 0.038, hw * 0.69),
            (0.118, a0, 0.036, hw * 0.77),
        ], thick=0.024)
        # Paired sweeping Y-forks curving smoothly outward to form the signature rounded B-Max clover windows!
        for br in (-1.0, 1.0):
            _add_curved_spoke([
                (0.106, a0 + br * 0.03, 0.026, hw * 0.74),
                (0.138, a0 + br * 0.14, 0.024, hw * 0.80),
                (0.172, a0 + br * 0.27, 0.026, hw * 0.85),
                (R_r - 0.012, a0 + br * 0.36, 0.032, hw * 0.88),
            ], thick=0.021)

        # Recessed chrome hex lug nut between the 5 stems
        a_lug = a0 + math.pi / 5.0
        rl = 0.056
        v_lc = bm.verts.new(spec.to_bl((cx + side * (hw * 0.60), cy + rl * math.sin(a_lug), cz + rl * math.cos(a_lug))))
        v_lr = []
        for s_i in range(6):
            sa = s_i * math.pi / 3.0
            v_lr.append(bm.verts.new(spec.to_bl((
                cx + side * (hw * 0.51),
                cy + rl * math.sin(a_lug) + 0.011 * math.sin(sa),
                cz + rl * math.cos(a_lug) + 0.011 * math.cos(sa),
            ))))
        for s_i in range(6):
            sj = (s_i + 1) % 6
            tri = (v_lc, v_lr[s_i], v_lr[sj]) if side > 0 else (v_lc, v_lr[sj], v_lr[s_i])
            f = bm.faces.new(tri)
            for lp in f.loops:
                lp[uv_layer].uv = _uv_box(*UV_ALLOY, 0.5, 0.5)

    # Ventilated Steel Brake Rotor behind spokes
    rot_r = 0.152
    rot_x = cx + side * (hw * 0.14)
    v_rc = bm.verts.new(spec.to_bl((rot_x, cy, cz)))
    v_rr = [bm.verts.new(spec.to_bl((rot_x, cy + rot_r * math.sin(2 * math.pi * i / 36), cz + rot_r * math.cos(2 * math.pi * i / 36)))) for i in range(36)]
    for i in range(36):
        j = (i + 1) % 36
        tri = (v_rc, v_rr[i], v_rr[j]) if side > 0 else (v_rc, v_rr[j], v_rr[i])
        f = bm.faces.new(tri)
        for lp in f.loops:
            _, oy, oz = spec.from_bl(lp.vert.co)
            tu = spec.clamp(0.5 + (oz - cz) / (2.0 * rot_r), 0.0, 1.0)
            tv = spec.clamp(0.5 + (oy - cy) / (2.0 * rot_r), 0.0, 1.0)
            lp[uv_layer].uv = _uv_box(*UV_ROTOR, tu, tv)

    # Clean Cast Metallic Silver Brake Caliper behind spokes (NO red ST caliper!)
    bm_cal = bmesh.new()
    bmesh.ops.create_cube(bm_cal, size=1.0)
    for v in bm_cal.verts:
        v.co.x *= 0.056
        v.co.y *= 0.068
        v.co.z *= 0.118
    bmesh.ops.bevel(bm_cal, geom=list(bm_cal.edges), offset=0.010, segments=2, affect="EDGES", clamp_overlap=True)
    bmesh.ops.translate(bm_cal, vec=spec.to_bl((cx + side * (hw * 0.24), cy + 0.032, cz - 0.122)), verts=bm_cal.verts)
    cal_verts = [bm.verts.new(v.co) for v in bm_cal.verts]
    for f in bm_cal.faces:
        nf = bm.faces.new([cal_verts[v.index] for v in f.verts])
        for lp in nf.loops:
            lp[uv_layer].uv = _uv_box(*UV_CALIPER, 0.5, 0.5)
    bm_cal.free()

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(f"{name}_Rim")
    bm.to_mesh(me)
    bm.free()
    obj_r = spec.link_obj(f"{name}_Rim", me, mat=mats["wheel"], smooth=True)
    spec.set_mat_tag(obj_r, TEX_WHEEL, gruppe="rad", rolle="rad")
    obj_r["os_name"] = "Felge_BMax"
    if is_primary:
        obj_r["os_unit_ctr"] = [cx, cy, cz]
        obj_r["os_unit_diam"] = 2.0 * R_t
        obj_r["os_unit_wid"] = W
    else:
        obj_r["os_skip_export"] = True
    return [obj_t, obj_r]


def build_wheels(mats):
    """Build all 4 AAA 17" Titanium Y-spoke wheels (FL exported unit-normalized as OmegaSim gruppe='rad')."""
    objs = []
    for name, cx, cz, side, is_prim in (
        ("BMax_Wheel_FL",  spec.FRONT_X, spec.Z_FRONT_AXLE,  1.0, True),
        ("BMax_Wheel_FR", -spec.FRONT_X, spec.Z_FRONT_AXLE, -1.0, False),
        ("BMax_Wheel_RL",  spec.REAR_X,  spec.Z_REAR_AXLE,   1.0, False),
        ("BMax_Wheel_RR", -spec.REAR_X,  spec.Z_REAR_AXLE,  -1.0, False),
    ):
        objs.extend(_build_single_wheel(name, cx, spec.WHEEL_R, cz, side, mats, is_primary=is_prim))
    return objs
