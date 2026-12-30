#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""AAA 2013 FMC B-Max LHD 6-DOF VR Cockpit (`cockpit.bin` + `cockpit.json`, version 2, k16).

Built directly from the real sculpted 2013 Ford Fiesta/B-Max dashboard, twin hooded gauge pods,
curved trapezoid Sony center console with angled flanking vents, gear shifter, door cards &
two-tone Saddle-Brown/Cognac seats (`car_fiesta13.glb` `M_Internal_Interior_High`), upgraded with:
  1. High-resolution 1024x2048 B-Max Titanium repainted interior atlas (ice-blue glowing gauges,
     gloss piano-black Sony console + brushed chrome central dial, 21.0°C climate, cognac seats & doors!)
  2. Ultra-smooth 48-seg contoured leather steering wheel + sculpted brushed satin-silver V-spoke +
     smooth airbag boss + un-mirrored blue `FMC` oval emblem (`gruppe: "lenkrad"`, rotating smoothly
     around its exact measured steering column pivot!)
  3. LIVE OmegaSim telemetry display (`VR_Anzeige`, `rolle: "cockpit_emissive"`, NO `"tex"`, mapped to
     `vr_cockpit_atlas.webp` tile col=1, row=2) flush inside the hooded top SYNC screen binnacle!
  4. LIVE 3D mirrors (`spiegel_m`, `spiegel_l`, `spiegel_r`) + enclosed B-Max A-pillars & roof header!
"""
import json
import math
import os
import numpy as np
import bpy
import bmesh
from mathutils import Vector, Matrix

from . import spec
from .body import (
    _import_glb_meshes,
    _extract_islands,
    _island_bbox,
    _uv_box,
    UV_FMC_OVAL,
    UV_UTIL_DASH,
    UV_UTIL_SILVER,
    UV_UTIL_COGNAC,
    UV_UTIL_BLACK,
    UV_UTIL_HEADLINER,
    UV_UTIL_VENT,
    UV_UTIL_CARPET,
)

TEX_INT = spec.TEX_FILES["interior"]
TEX_DET = spec.TEX_FILES["details"]


def _make_driver_quad(name, center, w, h, tilt_x_deg, yaw_y_deg, mat, tex, uv_rect=(0, 0, 1, 1), gruppe="cockpit", rolle="cockpit"):
    """Create a guaranteed driver-facing quad (normal pointing toward -Z OmegaSim = driver, non-mirrored UVs!)."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    hw, hh = w * 0.5, h * 0.5
    pts = [
        Vector(( hw, -hh, 0.0)),  # bottom-left from driver POV -> (u0, v0)
        Vector((-hw, -hh, 0.0)),  # bottom-right from driver POV -> (u1, v0)
        Vector((-hw,  hh, 0.0)),  # top-right -> (u1, v1)
        Vector(( hw,  hh, 0.0)),  # top-left -> (u0, v1)
    ]
    rx = math.radians(tilt_x_deg)
    ry = math.radians(yaw_y_deg)
    cx, cy, cz = center
    verts = []
    for p in pts:
        y1 = p.y * math.cos(rx) - p.z * math.sin(rx)
        z1 = p.y * math.sin(rx) + p.z * math.cos(rx)
        x2 = p.x * math.cos(ry) + z1 * math.sin(ry)
        z2 = -p.x * math.sin(ry) + z1 * math.cos(ry)
        verts.append(bm.verts.new(spec.to_bl((cx + x2, cy + y1, cz + z2))))
    f = bm.faces.new((verts[0], verts[3], verts[2], verts[1]))
    bm.normal_update()
    if f.normal.y > 0.0:
        bmesh.ops.reverse_faces(bm, faces=[f])
    u0, v0, u1, v1 = uv_rect
    uv_map = {verts[0]: (u0, v0), verts[1]: (u1, v0), verts[2]: (u1, v1), verts[3]: (u0, v1)}
    for lp in f.loops:
        lp[uv_layer].uv = uv_map[lp.vert]
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = spec.link_obj(name, me, mat=mat, smooth=False)
    return spec.set_mat_tag(obj, tex, gruppe=gruppe, rolle=rolle)


def _build_aaa_steering_wheel(mats, pivot_os, tilt_deg):
    """Build ultra-smooth 48-seg 2013 B-Max 3-spoke leather steering wheel with curved satin-silver
    V-spokes, ergonomic thumb grips, button pods & un-mirrored blue FMC oval (`gruppe='lenkrad'`)."""
    objs = []
    tilt = math.radians(tilt_deg)

    def _xform_wheel(bm):
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(-tilt, 3, "X"), verts=bm.verts)
        bmesh.ops.translate(bm, vec=spec.to_bl(pivot_os), verts=bm.verts)

    # 1. Silky 48x16 Contoured Leather Steering Rim with ergonomic 10 & 2 o'clock thumb bolsters
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    R_w, r_t = 0.174, 0.0175
    n_u, n_v = 48, 16
    rings = []
    for iu in range(n_u):
        a = 2.0 * math.pi * iu / n_u
        thumb = 0.0042 * (math.exp(-((a - 0.56) / 0.24) ** 2) + math.exp(-((a - (math.pi - 0.56)) / 0.24) ** 2))
        ca, sa = math.cos(a), math.sin(a)
        rings.append([
            bm.verts.new((
                (R_w + (r_t + thumb) * math.cos(2 * math.pi * iv / n_v)) * ca,
                (r_t + thumb) * math.sin(2 * math.pi * iv / n_v),
                (R_w + (r_t + thumb) * math.cos(2 * math.pi * iv / n_v)) * sa,
            ))
            for iv in range(n_v)
        ])
    ud = _uv_box(*UV_UTIL_DASH, 0.5, 0.5)
    for iu in range(n_u):
        ju = (iu + 1) % n_u
        for iv in range(n_v):
            jv = (iv + 1) % n_v
            f = bm.faces.new((rings[iu][iv], rings[ju][iv], rings[ju][jv], rings[iu][jv]))
            for lp in f.loops:
                lp[uv_layer].uv = ud
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    _xform_wheel(bm)
    me = bpy.data.meshes.new("VR_Lenkrad_Rim")
    bm.to_mesh(me)
    bm.free()
    objs.append(spec.set_mat_tag(spec.link_obj("VR_Lenkrad_Rim", me, mat=mats["interior"], smooth=True), TEX_INT, gruppe="lenkrad", rolle="cockpit"))

    # 2. Iconic 2013 B-Max Sleek Curved Brushed Satin-Silver Hollow V-Spoke Insert (matches uploaded_media_1 & 2!)
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    v_pts = [
        (-0.168,  0.006, 0.017),
        (-0.114,  0.003, 0.022),
        (-0.082, -0.024, 0.016),
        (-0.056, -0.088, 0.013),
        (-0.030, -0.150, 0.011),
        ( 0.000, -0.162, 0.011),
        ( 0.030, -0.150, 0.011),
        ( 0.056, -0.088, 0.013),
        ( 0.082, -0.024, 0.016),
        ( 0.114,  0.003, 0.022),
        ( 0.168,  0.006, 0.017),
    ]
    path_rings = []
    for i, (px, pz, rad) in enumerate(v_pts):
        p_prev = Vector((v_pts[max(0, i - 1)][0], 0.0, v_pts[max(0, i - 1)][1]))
        p_next = Vector((v_pts[min(len(v_pts) - 1, i + 1)][0], 0.0, v_pts[min(len(v_pts) - 1, i + 1)][1]))
        tang = (p_next - p_prev).normalized()
        nrm = Vector((-tang.z, 0.0, tang.x))
        ring = []
        for s in range(12):
            ang = 2.0 * math.pi * s / 12
            off_n = nrm * (rad * math.cos(ang)) + Vector((0.0, 0.011 * math.sin(ang), 0.0))
            ring.append(bm.verts.new(Vector((px, -0.002, pz)) + off_n))
        path_rings.append(ring)
    us = _uv_box(*UV_UTIL_SILVER, 0.5, 0.5)
    for i in range(len(path_rings) - 1):
        for s in range(12):
            sn = (s + 1) % 12
            f = bm.faces.new((path_rings[i][s], path_rings[i + 1][s], path_rings[i + 1][sn], path_rings[i][sn]))
            for lp in f.loops:
                lp[uv_layer].uv = us
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    _xform_wheel(bm)
    me = bpy.data.meshes.new("VR_Lenkrad_SilverV")
    bm.to_mesh(me)
    bm.free()
    objs.append(spec.set_mat_tag(spec.link_obj("VR_Lenkrad_SilverV", me, mat=mats["interior"], smooth=True), TEX_INT, gruppe="lenkrad", rolle="cockpit"))

    # 3. Sculpted Trapezoid Leather Airbag Boss + Left/Right Audio & Cruise Button Pods
    for sname, loc_l, dim_l, uv_r in (
        ("HubBoss",     (0.0,   -0.016,  0.004), (0.134, 0.122, 0.050), UV_UTIL_DASH),
        ("BtnPodLeft",  (0.118,  0.005, -0.010), (0.044, 0.032, 0.015), UV_UTIL_VENT),
        ("BtnPodRight", (-0.118, 0.005, -0.010), (0.044, 0.032, 0.015), UV_UTIL_VENT),
    ):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        for v in bm.verts:
            v.co.x *= dim_l[0]
            v.co.y *= dim_l[2]
            v.co.z *= dim_l[1]
            # Taper bottom of airbag boss slightly into Ford shield silhouette!
            if sname == "HubBoss" and v.co.z < 0:
                v.co.x *= 0.80
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.014 if sname == "HubBoss" else 0.004, segments=3, affect="EDGES", clamp_overlap=True)
        bmesh.ops.translate(bm, vec=(-loc_l[0], loc_l[2], loc_l[1]), verts=bm.verts)
        uv_layer = bm.loops.layers.uv.new("UVMap")
        u_c = _uv_box(*uv_r, 0.5, 0.5)
        for f in bm.faces:
            for lp in f.loops:
                lp[uv_layer].uv = u_c
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        _xform_wheel(bm)
        me = bpy.data.meshes.new(f"VR_Lenkrad_{sname}")
        bm.to_mesh(me)
        bm.free()
        objs.append(spec.set_mat_tag(spec.link_obj(f"VR_Lenkrad_{sname}", me, mat=mats["interior"], smooth=True), TEX_INT, gruppe="lenkrad", rolle="cockpit"))

    # 4. Crisp Un-Mirrored Blue FMC Oval Emblem on Steering Boss (facing driver -Y_bl!)
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    rx, ry = 0.034, 0.015
    y_face = -0.034
    v0 = bm.verts.new((0.0, y_face - 0.003, -0.006))
    vr = [bm.verts.new((-rx * math.cos(2 * math.pi * i / 28), y_face, -0.006 + ry * math.sin(2 * math.pi * i / 28))) for i in range(28)]
    for i in range(28):
        j = (i + 1) % 28
        f = bm.faces.new((v0, vr[j], vr[i]))
        bm.normal_update()
        if f.normal.y > 0.0:
            bmesh.ops.reverse_faces(bm, faces=[f])
        for lp in f.loops:
            tu = spec.clamp(0.5 + lp.vert.co.x / (2.0 * rx), 0.0, 1.0)
            tv = spec.clamp(0.5 + (lp.vert.co.z + 0.006) / (2.0 * ry), 0.0, 1.0)
            lp[uv_layer].uv = _uv_box(*UV_FMC_OVAL, tu, tv)
    _xform_wheel(bm)
    me = bpy.data.meshes.new("VR_Lenkrad_FMCBadge")
    bm.to_mesh(me)
    bm.free()
    objs.append(spec.set_mat_tag(spec.link_obj("VR_Lenkrad_FMCBadge", me, mat=mats["details"], smooth=True), TEX_DET, gruppe="lenkrad", rolle="cockpit"))

    return objs


def build_cockpit_scene(mats):
    """Build complete AAA 2013 FMC B-Max LHD VR cockpit from real Fiesta13 dashboard & cabin geometry!"""
    objs = []

    # 1. Import real sculpted 2013 Ford Fiesta/B-Max interior (`M_Internal_Interior_High`)!
    f_meshes, f_empties = _import_glb_meshes(spec.FIESTA_GLB, scale_mult=100.0)
    int_src = None
    for nm, o in f_meshes.items():
        if "Internal_Interior" in nm:
            int_src = o
            break

    steer_pivot_os = spec.WHEEL_PIVOT
    sync_ctr_os = (0.0, 1.062, 0.720)
    sync_size = (0.190, 0.088)

    if int_src is not None:
        bm = bmesh.new()
        bm.from_mesh(int_src.data)
        bmesh.ops.transform(bm, matrix=int_src.matrix_world, verts=bm.verts)

        # Remove engine bay (Y < -1.06) AND remove Fiesta's faceted donor steering wheel
        # (X in [0.13..0.54], Y in [-0.41..-0.19], Z in [0.55..0.94]) so our ultra-smooth 48-seg
        # steerable `gruppe="lenkrad"` wheel sits at the EXACT measured pivot!
        sw_pts = []
        del_faces = []
        for f in bm.faces:
            c = f.calc_center_median()
            if c.y < -1.06:
                del_faces.append(f)
            elif 0.13 <= c.x <= 0.54 and -0.41 <= c.y <= -0.19 and 0.55 <= c.z <= 0.94:
                sw_pts.append(c.copy())
                del_faces.append(f)
        if sw_pts:
            sx = sum(p.x for p in sw_pts) / len(sw_pts)
            sy = sum(p.y for p in sw_pts) / len(sw_pts)
            sz = sum(p.z for p in sw_pts) / len(sw_pts)
            steer_pivot_os = spec.deform_fiesta_interior_to_bmax(sx, sy, sz)
            # Slightly lower (-2.5 cm) so twin ice-blue gauge pods sit 100% unobstructed above wheel hub!
            steer_pivot_os = (steer_pivot_os[0], steer_pivot_os[1] - 0.025, steer_pivot_os[2] - 0.015)

        if del_faces:
            bmesh.ops.delete(bm, geom=del_faces, context="FACES")
        loose = [v for v in bm.verts if not v.link_faces]
        if loose:
            bmesh.ops.delete(bm, geom=loose, context="VERTS")

        # Measure exact SYNC screen cavity inside transformed dashboard!
        sync_pts = []
        for v in bm.verts:
            # Capture SYNC screen recess vertices in raw Fiesta coords before transform
            if -0.105 <= v.co.x <= 0.105 and -0.665 <= v.co.y <= -0.555 and 0.765 <= v.co.z <= 0.855:
                sync_pts.append(spec.deform_fiesta_interior_to_bmax(v.co.x, v.co.y, v.co.z))
            ox, oy, oz = spec.deform_fiesta_interior_to_bmax(v.co.x, v.co.y, v.co.z)
            v.co = spec.to_bl((ox, oy, oz))

        if sync_pts:
            sx0, sx1 = min(p[0] for p in sync_pts), max(p[0] for p in sync_pts)
            sy0, sy1 = min(p[1] for p in sync_pts), max(p[1] for p in sync_pts)
            sz_front = min(p[2] for p in sync_pts)  # closest to driver (-Z)!
            sync_ctr_os = (0.5 * (sx0 + sx1), 0.5 * (sy0 + sy1), sz_front - 0.008)
            sync_size = (max(0.145, (sx1 - sx0) * 0.86), max(0.072, (sy1 - sy0) * 0.82))

        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me_in = bpy.data.meshes.new("CK_FiestaBMaxInterior")
        bm.to_mesh(me_in)
        bm.free()
        obj_in = spec.link_obj("CK_FiestaBMaxInterior", me_in, mat=mats["interior"], smooth=True)
        objs.append(spec.set_mat_tag(obj_in, TEX_INT, gruppe="cockpit", rolle="cockpit"))

    for o in list(f_meshes.values()) + f_empties:
        if o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)

    # 2. Clean Steering Column Shroud + Indicator & Wiper Stalks behind the steering wheel!
    px, py, pz = steer_pivot_os
    objs.append(spec.make_beveled_box(
        "CK_SteerColumn", (px, py - 0.020, pz + 0.115), (0.112, 0.104, 0.210),
        mats["interior"], TEX_INT, UV_UTIL_DASH, bevel=0.022, rot_deg=(-spec.WHEEL_TILT_DEG, 0, 0), gruppe="cockpit", rolle="cockpit",
    ))
    for side, sname in ((1.0, "L"), (-1.0, "R")):
        objs.append(spec.make_beveled_box(
            f"CK_Stalk_{sname}", (px + side * 0.112, py + 0.010, pz + 0.085), (0.118, 0.017, 0.017),
            mats["interior"], TEX_INT, UV_UTIL_BLACK, bevel=0.005, rot_deg=(0, 0, side * 12.0), gruppe="cockpit", rolle="cockpit",
        ))

    # 3. LIVE OmegaSim Telemetry Screen ('VR_Anzeige') mapped to vr_cockpit_atlas.webp tile (col=1, row=2)!
    #    NO "tex" property (empty string -> exporter omits "tex" so OmegaSim binds vr_cockpit_atlas.webp!)
    disp_obj = _make_driver_quad(
        "VR_Anzeige", sync_ctr_os, sync_size[0], sync_size[1], -12.0, 0.0,
        mats.get("screen", mats["interior"]), "", uv_rect=(0.255, 0.255, 0.495, 0.495),
        gruppe="cockpit", rolle="cockpit_emissive",
    )
    objs.append(disp_obj)

    # 4. Crisp B-Max MPV Upper A-Pillar Trim, Sun Visors, Roof Header & Rearview Mirror Housing!
    for side, sname in ((1.0, "L"), (-1.0, "R")):
        objs.append(spec.make_beveled_box(
            f"CK_SunVisor_{sname}", (side * 0.355, 1.485, 0.295), (0.370, 0.024, 0.150),
            mats["interior"], TEX_INT, UV_UTIL_HEADLINER, bevel=0.009, rot_deg=(12.0, 0, 0), gruppe="cockpit", rolle="cockpit",
        ))
    objs.append(spec.make_beveled_box(
        "CK_RoofHeader", (0.0, 1.515, 0.255), (1.280, 0.056, 0.220),
        mats["interior"], TEX_INT, UV_UTIL_HEADLINER, bevel=0.018, gruppe="cockpit", rolle="cockpit",
    ))
    # Enclosed dark charcoal footwell carpet & firewall + 3 brushed-metal 5-speed pedals!
    objs.append(spec.make_beveled_box(
        "CK_FootwellFloor", (0.0, 0.295, 0.350), (1.420, 0.040, 1.550),
        mats["interior"], TEX_INT, UV_UTIL_CARPET, bevel=0.006, gruppe="cockpit", rolle="cockpit",
    ))
    objs.append(spec.make_beveled_box(
        "CK_FootwellFirewall", (0.0, 0.560, 0.980), (1.420, 0.580, 0.045),
        mats["interior"], TEX_INT, UV_UTIL_CARPET, bevel=0.006, gruppe="cockpit", rolle="cockpit",
    ))
    for p_nm, px_off in (("Clutch", 0.11), ("Brake", 0.02), ("Throttle", -0.07)):
        objs.append(spec.make_beveled_box(
            f"CK_Pedal_{p_nm}", (spec.DRIVER_X + px_off, 0.445, 0.855), (0.052, 0.078, 0.014),
            mats["interior"], TEX_INT, UV_UTIL_SILVER, bevel=0.003, rot_deg=(-30.0, 0, 0), gruppe="cockpit", rolle="cockpit",
        ))

    # 5. LIVE 3D Rearview Mirror (spiegel_m) + Exterior Side Mirrors (spiegel_l / spiegel_r)!
    objs.append(spec.make_beveled_box(
        "CK_MirrorM_Housing", (0.0, spec.MIRROR_M_POS[1], spec.MIRROR_M_POS[2] + 0.020), (0.215, 0.062, 0.032),
        mats["interior"], TEX_INT, UV_UTIL_BLACK, bevel=0.011, gruppe="cockpit", rolle="cockpit",
    ))
    objs.append(_make_driver_quad(
        "VR_Spiegel_M", (0.0, spec.MIRROR_M_POS[1], spec.MIRROR_M_POS[2]), 0.194, 0.050, 0.0, 0.0,
        mats.get("mirror", mats["details"]), "", uv_rect=(0, 0, 1, 1), gruppe="fest", rolle="spiegel_m",
    ))
    for side, rolle_s, yaw in ((1.0, "spiegel_l", -14.0), (-1.0, "spiegel_r", 14.0)):
        mx, my, mz = (spec.MIRROR_L_POS if side > 0 else spec.MIRROR_R_POS)
        objs.append(_make_driver_quad(
            f"VR_Spiegel_{rolle_s[-1].upper()}", (mx, my, mz - 0.045), 0.148, 0.082, 0.0, yaw,
            mats.get("mirror", mats["details"]), "", uv_rect=(0, 0, 1, 1), gruppe="fest", rolle=rolle_s,
        ))

    # 6. Ultra-Smooth Steerable 3-Spoke Leather Steering Wheel (`gruppe='lenkrad'`)!
    objs.extend(_build_aaa_steering_wheel(mats, steer_pivot_os, spec.WHEEL_TILT_DEG))

    return objs, steer_pivot_os


def export_cockpit_bin(objs, out_dir, steer_pivot_os=None):
    """Export Blender cockpit objects in OmegaSim version 2 cockpit.bin + cockpit.json schema (<u2 local indices)."""
    os.makedirs(out_dir, exist_ok=True)
    piv = steer_pivot_os or spec.WHEEL_PIVOT
    verts_list, idx_list, teile = [], [], []
    e0, i0 = 0, 0
    deps = bpy.context.evaluated_depsgraph_get()

    groups = {}
    for obj in objs:
        if obj.type != "MESH":
            continue
        tex = obj.get("os_tex", TEX_INT)
        grp = obj.get("os_gruppe", "cockpit")
        if grp == "auto":
            grp = "cockpit"
        rolle = obj.get("os_rolle", "cockpit")
        groups.setdefault((tex, grp, rolle), []).append(obj)

    for (tex, grp, rolle), glist in groups.items():
        g_verts, g_idx = [], []
        vert_map = {}
        for obj in glist:
            ev = obj.evaluated_get(deps)
            me = ev.to_mesh()
            bm = bmesh.new()
            bm.from_mesh(me)
            bmesh.ops.transform(bm, matrix=obj.matrix_world, verts=bm.verts)
            bmesh.ops.triangulate(bm, faces=bm.faces)
            bm.normal_update()
            uv_layer = bm.loops.layers.uv.active
            for f in bm.faces:
                if len(f.loops) != 3:
                    continue
                tri_i = []
                for lp in f.loops:
                    ox, oy, oz = spec.from_bl(lp.vert.co)
                    oy -= spec.BODEN
                    nx, ny, nz = spec.from_bl(lp.vert.normal)
                    nl = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
                    nx, ny, nz = nx / nl, ny / nl, nz / nl
                    u, v = (lp[uv_layer].uv.x, 1.0 - lp[uv_layer].uv.y) if uv_layer else (0.5, 0.5)
                    key = (
                        int(round(ox * 4000)), int(round(oy * 4000)), int(round(oz * 4000)),
                        int(round(nx * 200)), int(round(ny * 200)), int(round(nz * 200)),
                        int(round(u * 2000)), int(round(v * 2000)),
                    )
                    vi = vert_map.get(key)
                    if vi is None:
                        vi = len(g_verts)
                        vert_map[key] = vi
                        g_verts.append((ox, oy, oz, nx, ny, nz, u, v))
                    tri_i.append(vi)
                if tri_i[0] != tri_i[1] and tri_i[1] != tri_i[2] and tri_i[0] != tri_i[2]:
                    g_idx.extend(tri_i)
            bm.free()
            ev.to_mesh_clear()

        if not g_verts or not g_idx:
            continue
        arr_v = np.asarray(g_verts, dtype="<f4")
        arr_i = np.asarray(g_idx, dtype="<u2")
        verts_list.append(arr_v)
        idx_list.append(arr_i)
        pname = f"INT_BMax_{grp}_{rolle}"
        if tex:
            pname += f"_{os.path.splitext(tex)[0]}"
        part = {
            "name": pname,
            "gruppe": grp,
            "rolle": rolle,
            "ecke0": int(e0),
            "ecken": int(len(arr_v)),
            "index0": int(i0),
            "indizes": int(len(arr_i)),
            "rough": 0.04 if rolle.startswith("spiegel") else (0.14 if rolle == "cockpit_emissive" else 0.58),
            "metal": 0.92 if rolle.startswith("spiegel") else (0.18 if grp == "lenkrad" else 0.08),
        }
        if tex:
            part["tex"] = tex
        teile.append(part)
        e0 += len(arr_v)
        i0 += len(arr_i)

    V = np.concatenate(verts_list, axis=0) if verts_list else np.zeros((0, 8), dtype="<f4")
    I = np.concatenate(idx_list, axis=0) if idx_list else np.zeros((0,), dtype="<u2")
    with open(os.path.join(out_dir, "cockpit.bin"), "wb") as f:
        f.write(V.tobytes())
        f.write(I.tobytes())

    meta = {
        "version": 2,
        "style": "street_2013_fmc_bmax",
        "atlas": "img/autos/vr_cockpit_atlas.webp",
        "vr_eye": [round(spec.VR_EYE[0], 4), round(spec.VR_EYE[1] - spec.BODEN, 4), round(spec.VR_EYE[2], 4)],
        "cockpitFov": 66,
        "cockpitNeig": 4.5,
        "cockpitAusblenden": ["INT_Cabin"],
        "hide_old_interior": True,
        "lenkrad": {
            "pivot": [round(piv[0], 4), round(piv[1] - spec.BODEN, 4), round(piv[2], 4)],
            "tilt_deg": spec.WHEEL_TILT_DEG,
            "faktor": 2.6,
        },
        "spiegel": {
            "L": {"pos": [round(spec.MIRROR_L_POS[0], 4), round(spec.MIRROR_L_POS[1] - spec.BODEN, 4), round(spec.MIRROR_L_POS[2], 4)], "yaw": 14.0},
            "R": {"pos": [round(spec.MIRROR_R_POS[0], 4), round(spec.MIRROR_R_POS[1] - spec.BODEN, 4), round(spec.MIRROR_R_POS[2], 4)], "yaw": -14.0},
            "M": {"pos": [0.0, round(spec.MIRROR_M_POS[1] - spec.BODEN, 4), round(spec.Z_TAIL + 0.06, 4)], "yaw": 0.0},
        },
        "ecken": int(len(V)),
        "indizes": int(len(I)),
        "indexAb": int(V.nbytes),
        "schritt": 32,
        "teile": teile,
    }
    with open(os.path.join(out_dir, "cockpit.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    print(f"FMC B-MAX COCKPIT EXPORT: {len(V)} verts, {len(I)//3} tris, {len(teile)} parts, pivot={[round(c,3) for c in piv]}")
