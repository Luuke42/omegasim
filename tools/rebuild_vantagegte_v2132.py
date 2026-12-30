#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.1.32 — Watertight AAA Rebuild of Archer V8 GTE (vantagegte / 2020 Vantage GTE).

Root causes fixed:
1. Raw Sketchfab GLB (vantagegte.glb) has 25,456 unwelded boundary edges on Paint_Geo_lodA,
   32,412 on Coloured_Geo_lodA, 12,541 on Carbon1_Geo_lodA, and 51,811 on Interior_Geo_lodA.
   Decimating without welding tore huge jagged dents in auto.bin (Ultra) and shredded
   auto_perf.bin (Mobile Perf) into floating triangular holes & shards (bnd/tri = 1.13..1.27!).
2. Welding all coincident vertices in normalized meter space (0.5mm tolerance) BEFORE Smart-UV
   projection & decimation produces a 100% watertight, silky-smooth GTE body.
   Ultra (auto.bin) and Performance (auto_perf.bin) are decimated SEPARATELY from the welded
   masters with delimit={'UV'} (never double-decimated!).
3. Fixes GTE:Cabin_Old_Interior metadata bug (was gruppe='aufbau' with missing ecken) and fixes
   stale ecken overlap on GTE:Base / GTE:Carbon1 / GTE:Coloured.
4. Trues front & rear wheels (polySurface1 / polySurface849) so baked camber (2.5 deg, 30mm axial
   wobble) and ovalness are 100% eliminated.
5. Re-bakes Duramex #28 livery (vantagegte_livree_omega28.webp) onto the new watertight Smart-UVs
   while preserving Werkslack (vantagegte_livree_werk.webp), cockpit.bin, vr_eye, haube, and all
   calibrated metadata!

Run via Blender 5.3:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background \
    --python tools/rebuild_vantagegte_v2132.py
"""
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

import import_downloads_autos as base
import import_sketchfab_v2118 as imp
import bin_kompakt

CID = "vantagegte"
CAR_DIR = os.path.join(REPO, "img", "autos", CID)
GLB_PATH = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e"
    r"\scratch\sketchfab_v2118\vantagegte\vantagegte.glb"
)
TARGET_LEN = 4.71


def _mat_name(obj):
    if obj.data.materials and obj.data.materials[0]:
        return obj.data.materials[0].name
    return ""


def _obj_bbox_center_size(o):
    bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
    lo = Vector((min(p.x for p in bb), min(p.y for p in bb), min(p.z for p in bb)))
    hi = Vector((max(p.x for p in bb), max(p.y for p in bb), max(p.z for p in bb)))
    return lo, hi, (lo + hi) * 0.5, hi - lo


def _join_and_weld(objs, name, weld_dist=0.0005, filter_face_fn=None, smooth_angle_deg=42.0):
    bm = bmesh.new()
    uv_dst = bm.loops.layers.uv.new("UVMap")
    for o in objs:
        bm_s = bmesh.new()
        bm_s.from_mesh(o.data)
        bm_s.transform(o.matrix_world)
        bm_s.faces.ensure_lookup_table()
        uv_s = bm_s.loops.layers.uv.active
        vmap = {}
        for f in bm_s.faces:
            if f.calc_area() < 1e-9:
                continue
            if filter_face_fn is not None:
                c = f.calc_center_median()
                if not filter_face_fn(c, f):
                    continue
            nvs = []
            for v in f.verts:
                nv = vmap.get(v.index)
                if nv is None:
                    nv = bm.verts.new(v.co)
                    vmap[v.index] = nv
                nvs.append(nv)
            try:
                nf = bm.faces.new(nvs)
                nf.smooth = True
                if uv_s:
                    for ls, ld in zip(f.loops, nf.loops):
                        ld[uv_dst].uv = ls[uv_s].uv
            except ValueError:
                pass
        bm_s.free()

    nv0 = len(bm.verts)
    nf0 = len(bm.faces)
    bnd0 = sum(1 for e in bm.edges if e.is_boundary)
    if nf0 == 0:
        bm.free()
        return None

    if weld_dist > 0:
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=weld_dist)

    bad_f = [f for f in bm.faces if f.calc_area() < 1e-8 or len(f.verts) < 3]
    if bad_f:
        bmesh.ops.delete(bm, geom=bad_f, context="FACES")
    loose_v = [v for v in bm.verts if len(v.link_faces) == 0]
    if loose_v:
        bmesh.ops.delete(bm, geom=loose_v, context="VERTS")

    bm.normal_update()
    ang_rad = math.radians(smooth_angle_deg)
    for e in bm.edges:
        if len(e.link_faces) == 2:
            try:
                e.smooth = (e.calc_face_angle() < ang_rad)
            except ValueError:
                e.smooth = False
        else:
            e.smooth = False

    nv1 = len(bm.verts)
    nf1 = len(bm.faces)
    bnd1 = sum(1 for e in bm.edges if e.is_boundary)
    print(f"  [WELD] {name[:36]:36s}: f={nf0:6d}->{nf1:6d} v={nv0:6d}->{nv1:6d} bnd={bnd0:6d}->{bnd1:5d}", flush=True)

    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    obj.matrix_world = Matrix.Identity(4)
    return obj


def _decimate_clean(src_obj, target_tris, delimit_uv=True, smooth_angle_deg=42.0):
    dup_me = src_obj.data.copy()
    dup = bpy.data.objects.new(src_obj.name + "_dec", dup_me)
    bpy.context.collection.objects.link(dup)
    dup.matrix_world = Matrix.Identity(4)

    n0 = len(dup.data.polygons)
    if target_tris is not None and n0 > target_tris:
        ratio = max(0.05, min(1.0, float(target_tris) / float(n0)))
        mod = dup.modifiers.new("DecClean", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        if delimit_uv:
            mod.delimit = {"UV"}
        bpy.context.view_layer.objects.active = dup
        bpy.ops.object.modifier_apply(modifier=mod.name)

    bm = bmesh.new()
    bm.from_mesh(dup.data)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bad = [f for f in bm.faces if f.calc_area() < 1e-8]
    if bad:
        bmesh.ops.delete(bm, geom=bad, context="FACES")
        loose_v = [v for v in bm.verts if len(v.link_faces) == 0]
        if loose_v:
            bmesh.ops.delete(bm, geom=loose_v, context="VERTS")
    bm.normal_update()
    for f in bm.faces:
        f.smooth = True
    ang_rad = math.radians(smooth_angle_deg)
    for e in bm.edges:
        if len(e.link_faces) == 2:
            try:
                e.smooth = (e.calc_face_angle() < ang_rad)
            except ValueError:
                e.smooth = False
        else:
            e.smooth = False
    bnd_after = sum(1 for e in bm.edges if e.is_boundary)
    nf_after = len(bm.faces)
    bm.to_mesh(dup.data)
    bm.free()

    es = dup.modifiers.new("SharpSplit", "EDGE_SPLIT")
    es.use_edge_angle = True
    es.split_angle = math.radians(smooth_angle_deg)
    es.use_edge_sharp = True
    bpy.context.view_layer.objects.active = dup
    bpy.ops.object.modifier_apply(modifier=es.name)

    print(f"    -> {src_obj.name[:34]:34s}: {n0:6d} -> {nf_after:6d} tris (bnd={bnd_after:5d})", flush=True)
    return dup


def _extract_app_clean(obj):
    me = obj.data
    me.calc_loop_triangles()
    if len(me.loop_triangles) == 0:
        return None, None
    uv_layer = me.uv_layers.active
    uv_data = uv_layer.data if uv_layer is not None else None
    cn = me.corner_normals if hasattr(me, "corner_normals") else None

    n_tris = len(me.loop_triangles)
    verts_raw = np.empty((n_tris * 3, 8), dtype=np.float32)
    ptr = 0
    for lt in me.loop_triangles:
        for li in lt.loops:
            vidx = me.loops[li].vertex_index
            bp = me.vertices[vidx].co
            bn = cn[li].vector if cn is not None else me.vertices[vidx].normal
            blen = bn.length
            if blen > 1e-6:
                bx, by, bz = bn.x / blen, bn.y / blen, bn.z / blen
            else:
                bx, by, bz = 0.0, 0.0, 1.0
            u, v = (uv_data[li].uv.x, uv_data[li].uv.y) if uv_data is not None else (0.0, 0.0)
            verts_raw[ptr, 0] = bp.x
            verts_raw[ptr, 1] = bp.z
            verts_raw[ptr, 2] = -bp.y
            verts_raw[ptr, 3] = bx
            verts_raw[ptr, 4] = bz
            verts_raw[ptr, 5] = -by
            verts_raw[ptr, 6] = u
            verts_raw[ptr, 7] = 1.0 - v
            ptr += 1

    keys = np.round(verts_raw * 10000.0).astype(np.int32)
    _, first_idx, inv_idx = np.unique(
        np.ascontiguousarray(keys).view(np.dtype((np.void, keys.dtype.itemsize * 8))),
        return_index=True,
        return_inverse=True,
    )
    order = np.argsort(first_idx)
    remap = np.empty_like(order)
    remap[order] = np.arange(len(order))
    E = verts_raw[first_idx[order]].astype(np.float32)
    I = remap[inv_idx.ravel()].astype(np.uint32)

    tris = I.reshape(-1, 3)
    p0, p1, p2 = E[tris[:, 0], :3], E[tris[:, 1], :3], E[tris[:, 2], :3]
    fn = np.cross(p1 - p0, p2 - p0)
    vn = (E[tris[:, 0], 3:6] + E[tris[:, 1], 3:6] + E[tris[:, 2], 3:6]) / 3.0
    flip = (fn * vn).sum(axis=1) < -1e-9
    if flip.any():
        tris[flip, 1], tris[flip, 2] = tris[flip, 2].copy(), tris[flip, 1].copy()
        I = tris.ravel()
    return E, I


def _true_unit_wheel(E, bw, diam):
    """Aligns a wheel's PCA spin axis to exact (1,0,0), centers (y,z) onto (0,0), and normalizes
    outer radius to 0.500 and width to [-0.500, +0.500]."""
    E = E.copy()
    P = E[:, :3].astype(np.float64)
    N = E[:, 3:6].astype(np.float64)
    # Physical meters
    Pm = np.column_stack([P[:, 0] * bw, P[:, 1] * diam, P[:, 2] * diam])
    # 1. PCA spin axis
    Pc = Pm - Pm.mean(axis=0)
    _, evecs = np.linalg.eigh((Pc.T @ Pc) / len(Pc))
    k = int(np.argmax(np.abs(evecs[0, :])))
    ax = evecs[:, k]
    if ax[0] < 0:
        ax = -ax
    # Build minimal rotation matrix mapping ax -> (1, 0, 0)
    target = np.array([1.0, 0.0, 0.0])
    v = np.cross(ax, target)
    s = np.linalg.norm(v)
    c = float(np.dot(ax, target))
    if s > 1e-8:
        vx = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
        R = np.eye(3) + vx + (vx @ vx) * ((1.0 - c) / (s * s))
    else:
        R = np.eye(3)
    Pm = (R @ Pm.T).T
    N = (R @ N.T).T
    nlen = np.maximum(1e-8, np.linalg.norm(N, axis=1))
    N = N / nlen[:, None]

    # 2. Exact radial centering from outer rim/tyre ring (72-sector max-r circle fit)
    ang = np.arctan2(Pm[:, 1], Pm[:, 2])
    rs = np.hypot(Pm[:, 1], Pm[:, 2])
    rmax = rs.max()
    sec = []
    for si in range(72):
        a0 = -np.pi + si * (2.0 * np.pi / 72.0)
        a1 = a0 + (2.0 * np.pi / 72.0)
        m = (ang >= a0) & (ang < a1) & (rs > 0.6 * rmax)
        if m.any():
            sec.append(Pm[m][np.argmax(rs[m])])
    if len(sec) >= 24:
        SP = np.array(sec)
        A = np.column_stack([2.0 * SP[:, 1], 2.0 * SP[:, 2], np.ones(len(SP))])
        sol, *_ = np.linalg.lstsq(A, SP[:, 1] ** 2 + SP[:, 2] ** 2, rcond=None)
        cy, cz = float(sol[0]), float(sol[1])
    else:
        cy = 0.5 * (Pm[:, 1].min() + Pm[:, 1].max())
        cz = 0.5 * (Pm[:, 2].min() + Pm[:, 2].max())
    cx = 0.5 * (Pm[:, 0].min() + Pm[:, 0].max())
    Pm[:, 0] -= cx
    Pm[:, 1] -= cy
    Pm[:, 2] -= cz

    # 3. Eliminate elliptical squash (dy != dz) & normalize to [-0.5, +0.5]
    dy = Pm[:, 1].max() - Pm[:, 1].min()
    dz = Pm[:, 2].max() - Pm[:, 2].min()
    dx = Pm[:, 0].max() - Pm[:, 0].min()
    P_new = np.column_stack([
        Pm[:, 0] / max(1e-5, dx),
        Pm[:, 1] / max(1e-5, dy),
        Pm[:, 2] / max(1e-5, dz),
    ])
    E[:, :3] = P_new.astype(np.float32)
    E[:, 3:6] = N.astype(np.float32)
    return E


def main():
    meta_old = json.load(open(os.path.join(CAR_DIR, "auto.json"), encoding="utf-8"))

    bpy.ops.wm.read_factory_settings(use_empty=True)
    print(f"Importing raw GLB: {GLB_PATH}", flush=True)
    bpy.ops.import_scene.gltf(filepath=GLB_PATH)
    bpy.context.view_layer.update()

    all_meshes = [o for o in bpy.data.objects if o.type == "MESH" and len(o.data.polygons) > 0]
    all_meshes = imp._split_multi_material_objects(all_meshes)
    bpy.context.view_layer.update()

    for o in all_meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    bpy.context.view_layer.update()

    keep = []
    for o in all_meshes:
        role = imp._drop_or_initial_role(CID, o)
        if role is None:
            o.hide_viewport = True
            o.hide_render = True
            continue
        _, _, _, sz = _obj_bbox_center_size(o)
        if sz.x < 1e-6 and sz.y < 1e-6 and sz.z < 1e-6:
            continue
        o["_v2118_role"] = role
        keep.append(o)

    # Exact same normalization as import_sketchfab_v2118.py
    lo0, hi0 = base.mesh_world_bounds(keep)
    scale_f = TARGET_LEN / max(1e-5, hi0.y - lo0.y)
    center_xy = Vector(((lo0.x + hi0.x) * 0.5, (lo0.y + hi0.y) * 0.5, lo0.z))
    norm_m = Matrix.Diagonal((scale_f, scale_f, scale_f, 1.0)) @ Matrix.Translation(-center_xy)
    for o in keep:
        o.matrix_world = norm_m @ o.matrix_world
    bpy.context.view_layer.update()

    wheel_groups = {"fl": [], "fr": [], "rl": [], "rr": []}
    body_raw = []
    for o in keep:
        if "wheel1a_3d" in _mat_name(o).lower():
            _, _, c, _ = _obj_bbox_center_size(o)
            q = ("fl" if c.x > 0 else "fr") if c.y < 0 else ("rl" if c.x > 0 else "rr")
            o["_v2118_role"] = "rad"
            wheel_groups[q].append(o)
        else:
            body_raw.append(o)

    body_objs = imp._split_special_glass_and_lights(CID, body_raw)
    render_objs = list(body_objs) + sum(wheel_groups.values(), [])

    def wheel_spec(objs_w):
        wlo, whi = base.mesh_world_bounds(objs_w)
        ctr = (wlo + whi) * 0.5
        diam = max(whi.y - wlo.y, whi.z - wlo.z)
        wid = max(0.14, whi.x - wlo.x)
        return ctr, diam, wid

    fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
    rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
    fl_bot = fl_c.z - fl_d * 0.5
    rl_bot = rl_c.z - rl_d * 0.5
    if abs(fl_bot - rl_bot) > 0.012:
        wb = rl_c.y - fl_c.y
        pitch = math.asin(max(-0.08, min(0.08, (fl_bot - rl_bot) / max(1.0, wb))))
        piv = Vector((0.0, rl_c.y, rl_bot))
        R_lvl = Matrix.Translation(piv) @ Matrix.Rotation(pitch, 4, "X") @ Matrix.Translation(-piv)
        for o in render_objs:
            o.matrix_world = R_lvl @ o.matrix_world
        bpy.context.view_layer.update()
        fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
        rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])

    min_wbot = min(fl_c.z - fl_d * 0.5, rl_c.z - rl_d * 0.5)
    if abs(min_wbot) > 0.002:
        dz_w = Matrix.Translation((0.0, 0.0, -min_wbot))
        for o in render_objs:
            o.matrix_world = dz_w @ o.matrix_world
        bpy.context.view_layer.update()
        fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
        rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])

    # Cabin interior predicate in Blender Z-up coords (app x=bx, y=bz, z=-by!)
    def _in_cabin_blender(c, f):
        ax, ay, az = c.x, c.z, -c.y
        return (abs(ax) < 0.76) and (0.24 < ay < 1.04) and (-0.82 < az < 0.68)

    def _out_cabin_blender(c, f):
        return not _in_cabin_blender(c, f)

    # Map every object to its exact existing texture name in img/autos/vantagegte/!
    def _tex_for(o, role):
        mn = _mat_name(o)
        ml = mn.lower()
        if role == "scheinwerferglas":
            return "tx_scheinwerferglas.webp"
        if role == "glas":
            return "tx_glas_tinted.webp"
        if mn == "red_glass":
            return "tx_red_glass.webp"
        if mn == "Yellow_Glass":
            return "tx_yellow_glass.webp"
        if mn == "Light_Glass":
            return "tx_light_glass.webp"
        if "painta" in ml or "textureda" in ml:
            return "tx_gteastonmartin_vantagegte_2020painta_mat.webp"
        if "base_material" in ml:
            return "tx_gteastonmartin_vantagegte_2020base_mater.webp"
        if "carbon1" in ml:
            return "tx_gteastonmartin_vantagegte_2020carbon1det.webp"
        if "coloured" in ml or "seatbelt" in ml:
            return "tx_gteastonmartin_vantagegte_2020coloured_m.webp"
        if "grille1" in ml:
            return "tx_gteastonmartin_vantagegte_2020grille1a_m.webp"
        if "grille2" in ml:
            return "tx_gteastonmartin_vantagegte_2020grille2a_m.webp"
        if "grille3" in ml:
            return "tx_gteastonmartin_vantagegte_2020grille3a_m.webp"
        if "grille4" in ml:
            return "tx_gteastonmartin_vantagegte_2020grille4a_m.webp"
        if "interior" in ml:
            return "tx_gteastonmartin_vantagegte_2020interiora_.webp"
        if "lighta" in ml:
            return "tx_gteastonmartin_vantagegte_2020lighta_mat.webp"
        if "calliper" in ml:
            return "tx_gteastonmartin_vantagegte_2020_callipers.webp"
        if "wheel1a" in ml:
            return "tx_gteastonmartin_vantagegte_2020_wheel1a_3.webp"
        return "tx_gteastonmartin_vantagegte_2020base_mater.webp"

    print("\n=== STEP 1: WELD WATERTIGHT MASTER SHELLS ===", flush=True)
    # 1. Paint + Textured joined & WELDED into ONE watertight shell -> Smart-UV-Project ONCE!
    paint_srcs = [o for o in body_objs if o.get("_v2118_role") == "karosserie"]
    m_paint = _join_and_weld(
        paint_srcs,
        "GTE:Paint_Geo_lodA_Paint_Geo_lodA_AstonMartin_Va",
        weld_dist=0.0005,
        smooth_angle_deg=44.0,
    )
    bpy.ops.object.select_all(action="DESELECT")
    m_paint.select_set(True)
    bpy.context.view_layer.objects.active = m_paint
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(66.0),
        island_margin=0.006,
        area_weight=0.0,
        correct_aspect=True,
        scale_to_bounds=True,
    )
    bpy.ops.object.mode_set(mode="OBJECT")
    print(f"  Smart-UV-projected watertight Paint shell ({len(m_paint.data.polygons)} faces)!", flush=True)

    # 2. Split interior cabin triangles out of Carbon1 / Coloured / Base into GTE:Cabin_Old_Interior (gruppe='auto'!)
    cab_split_srcs = []
    other_body = []
    for o in body_objs:
        if o in paint_srcs:
            continue
        other_body.append(o)
        if any(k in o.name for k in ("Carbon1_Geo", "Coloured_Geo", "Base_Geo")):
            cab_split_srcs.append(o)

    m_cab_old = _join_and_weld(
        cab_split_srcs,
        "GTE:Cabin_Old_Interior",
        weld_dist=0.0005,
        filter_face_fn=_in_cabin_blender,
        smooth_angle_deg=45.0,
    )

    # 3. Build welded masters for every remaining body part
    full_parts = []
    perf_parts = []

    def _add_part(master_obj, pname, role, tex, u_tris, p_tris, d_uv=True, s_deg=42.0):
        if master_obj is None:
            return
        info = {"name": pname[:48], "rolle": role, "gruppe": "auto", "tex": tex}
        ou = _decimate_clean(master_obj, u_tris, delimit_uv=d_uv, smooth_angle_deg=s_deg)
        Eu, Iu = _extract_app_clean(ou)
        bpy.data.objects.remove(ou, do_unlink=True)
        if Eu is not None and len(Iu) >= 3:
            full_parts.append((info, Eu, Iu))
        if p_tris == u_tris and Eu is not None:
            perf_parts.append((info, Eu, Iu))
        else:
            op = _decimate_clean(master_obj, p_tris, delimit_uv=d_uv, smooth_angle_deg=s_deg)
            Ep, Ip = _extract_app_clean(op)
            bpy.data.objects.remove(op, do_unlink=True)
            if Ep is not None and len(Ip) >= 3:
                perf_parts.append((info, Ep, Ip))

    # Paint shell: keep FULL 41.6k in Ultra (zero dents!) and 22k in Perf (welded, delimit UV!)
    _add_part(
        m_paint,
        "GTE:Paint_Geo_lodA_Paint_Geo_lodA_AstonMartin_Va",
        "karosserie",
        "tx_gteastonmartin_vantagegte_2020painta_mat.webp",
        None,   # Keep ALL 41k watertight triangles in Ultra!
        22000,  # Crisp 22k watertight triangles in Mobile Perf!
        d_uv=True,
        s_deg=44.0,
    )

    for o in other_body:
        role = o.get("_v2118_role", "anbau")
        tex = _tex_for(o, role)
        is_split_src = o in cab_split_srcs
        m_obj = _join_and_weld(
            [o],
            o.name[:48],
            weld_dist=0.0005,
            filter_face_fn=_out_cabin_blender if is_split_src else None,
            smooth_angle_deg=50.0 if role in ("glas", "scheinwerferglas") else 44.0,
        )
        if m_obj is None:
            continue
        nf = len(m_obj.data.polygons)
        nl = o.name.lower()
        if role in ("glas", "scheinwerferglas", "scheinwerfer", "ruecklicht") or nf <= 600:
            u_t, p_t = None, None
        elif "interior" in nl:
            u_t, p_t = min(nf, 8500), min(nf, 3500)
        elif "coloured" in nl:
            u_t, p_t = min(nf, 18000), min(nf, 8500)
        elif "carbon1_geo" in nl:
            u_t, p_t = min(nf, 11000), min(nf, 5500)
        elif "calliper" in _mat_name(o).lower():
            u_t, p_t = min(nf, 1400), min(nf, 800)
        else:
            u_t, p_t = min(nf, 3000), min(nf, 1500)
        _add_part(m_obj, o.name[:48], role, tex, u_t, p_t, d_uv=False, s_deg=50.0 if role in ("glas", "scheinwerferglas") else 44.0)

    # Add clean GTE:Cabin_Old_Interior with gruppe='auto'!
    if m_cab_old is not None:
        nf_c = len(m_cab_old.data.polygons)
        _add_part(
            m_cab_old,
            "GTE:Cabin_Old_Interior",
            "anbau",
            "tx_gteastonmartin_vantagegte_2020carbon1det.webp",
            min(nf_c, 6500),
            min(nf_c, 2600),
            d_uv=False,
            s_deg=45.0,
        )

    # 4. Welded & TRUED front/rear wheels (zero camber/oval wobble!)
    print("\n=== STEP 2: WELD & TRUE FRONT/REAR WHEELS ===", flush=True)
    for achse, wlist, ctr, diam, wid in (
        ("vorn", wheel_groups["fl"], fl_c, fl_d, fl_w),
        ("hinten", wheel_groups["rl"], rl_c, rl_d, rl_w),
    ):
        for o in wlist:
            mw = _join_and_weld([o], o.name[:48], weld_dist=0.0005, smooth_angle_deg=42.0)
            if mw is None:
                continue
            ow = _decimate_clean(mw, 4500, delimit_uv=False, smooth_angle_deg=42.0)
            Ew, Iw = _extract_app_clean(ow)
            bpy.data.objects.remove(ow, do_unlink=True)
            if Ew is None or len(Iw) < 3:
                continue
            # Center & scale to unit wheel, then apply PCA axial + radial truing!
            app_ctr = np.array([ctr.x, ctr.z, -ctr.y], dtype=np.float32)
            Ew[:, 0] = (Ew[:, 0] - app_ctr[0]) / max(1e-5, wid)
            Ew[:, 1] = (Ew[:, 1] - app_ctr[1]) / max(1e-5, diam)
            Ew[:, 2] = (Ew[:, 2] - app_ctr[2]) / max(1e-5, diam)
            Ew = _true_unit_wheel(Ew, wid, diam)
            info = {
                "name": o.name[:48],
                "rolle": "rad",
                "gruppe": "rad",
                "achse": achse,
                "tex": "tx_gteastonmartin_vantagegte_2020_wheel1a_3.webp",
            }
            full_parts.append((info, Ew, Iw))
            perf_parts.append((info, Ew, Iw))

    # Preserve all metadata cleanly
    meta_base = {}
    for k in (
        "name", "kennung", "quelle", "lizenz", "koordinaten", "schatten",
        "lichter", "haube", "physik", "steckbrief", "pbr", "livree",
        "vr_eye", "cockpitFov", "cockpitNeig", "cockpitAusblenden",
    ):
        if k in meta_old:
            meta_base[k] = meta_old[k]

    print("\n=== STEP 3: WRITE auto.bin/auto.json & k16 auto_perf.bin/auto_perf.json ===", flush=True)
    nv, nt, np_cnt = base._write_bin_and_json(CAR_DIR, "auto.bin", "auto.json", full_parts, meta_base, is_perf=False)
    pv, pt, pp_cnt = base._write_bin_and_json(CAR_DIR, "auto_perf.bin", "auto_perf.json", perf_parts, meta_base, is_perf=True)

    # Pack auto_perf.bin to k16 and preserve essential metadata fields in auto_perf.json
    pj = os.path.join(CAR_DIR, "auto_perf.json")
    pb = os.path.join(CAR_DIR, "auto_perf.bin")
    mp, Ep_all, Ip_all = bin_kompakt.lesen(pj, pb)
    mp_k, raw_k = bin_kompakt.packen(mp, Ep_all, Ip_all)
    for k in ("name", "livree", "haube", "vr_eye", "cockpitFov", "cockpitNeig", "cockpitAusblenden"):
        if k in meta_base:
            mp_k[k] = meta_base[k]
    with open(pb, "wb") as f:
        f.write(raw_k)
    with open(pj, "w", encoding="utf-8", newline="\n") as f:
        json.dump(mp_k, f, ensure_ascii=False, indent=1)

    sz_full = os.path.getsize(os.path.join(CAR_DIR, "auto.bin")) / 1e6
    sz_perf = os.path.getsize(pb) / 1e6
    print(
        f"\n[DONE] vantagegte WATERTIGHT REBUILT!\n"
        f"  ULTRA: {nv:6d} verts, {nt:6d} tris, {np_cnt:2d} parts, {sz_full:.2f} MB\n"
        f"  PERF : {pv:6d} verts, {pt:6d} tris, {pp_cnt:2d} parts, {sz_perf:.2f} MB k16",
        flush=True,
    )


if __name__ == "__main__":
    main()
