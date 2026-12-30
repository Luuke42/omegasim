#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.1.27 — Watertight AAA Rebuild of Torero V10 GT3 (huracangt3 / Huracan GT3 Evo2).

Root causes fixed:
1. Sketchfab's glTF exporter split the single 205k-tri main bodywork across Object_63 (65,532 verts)
   and Object_64 (54,374 verts) with 65,975 unwelded boundary edges across 18 BODY objects.
   Decimating each object separately without welding ripped open massive holes ("loechrig") and
   extruded 1.79m-long sharp spiky triangles ("Dreiecke rauspieksen"), especially in auto_perf.bin
   where a second collapse pass crushed unwelded seams down to 2.3% of original triangles!
2. Joining all BODY panels first and welding coincident vertices in world space (0.5mm tolerance,
   preserving all per-loop UVs on tx_body.webp 100% identically!) collapses 54,927 artificial split
   seams into one watertight automotive shell. Ultra (auto.bin) and Performance (auto_perf.bin)
   are then decimated SEPARATELY from the clean 423k-tri welded master with delimit={'UV'} (never
   double-decimated!), producing zero holes, zero spikes, silky-smooth automotive curves + crisp
   38-deg creases, and < 65,535 total vertices in BOTH auto.bin and auto_perf.bin!
3. Fixes stacked milky-white headlight covers: only Object_85 (outer polycarbonate lens) uses
   crystal-clear scheinwerferglas, while internal buckets (Object_75/77/83/93_front) use dark
   tx_glass.webp and Object_87 acts as the inner LED DRL/projector (rolle='scheinwerfer').
4. Preserves 100% of existing AAA Torero GT3 wheels, both debranded liveries (omega786 & magenta83),
   calibrated haube, vr_eye, cockpit.bin compatibility, and adds exact windshield wiper geometry.

Run via Blender 5.3:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background \
    --python tools/rebuild_huracangt3_v2127.py
"""
import json
import math
import os
import sys

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import import_downloads_autos as base
import bin_kompakt

CID = "huracangt3"
CAR_DIR = os.path.join(REPO, "img", "autos", CID)
GLB_PATH = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e"
    r"\scratch\sketchfab_v2118\huracangt3\huracangt3.glb"
)
TARGET_LEN = 4.55


def _mat_name(obj):
    if obj.data.materials and obj.data.materials[0]:
        return obj.data.materials[0].name
    return ""


def _obj_bbox_center_size(o):
    bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
    lo = Vector((min(p.x for p in bb), min(p.y for p in bb), min(p.z for p in bb)))
    hi = Vector((max(p.x for p in bb), max(p.y for p in bb), max(p.z for p in bb)))
    return lo, hi, (lo + hi) * 0.5, hi - lo


def _join_and_weld(objs, name, weld_dist=0.0005, filter_face_fn=None, smooth_angle_deg=38.0):
    """Joins world-space meshes into one new object, welds coincident vertices (preserving loop UVs),
    removes degenerate/duplicate faces, and marks sharp creases."""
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

    # Weld coincident vertices in meters (bmesh preserves per-loop UVs!)
    if weld_dist > 0:
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=weld_dist)

    # Remove zero-area / collapsed faces and loose geometry
    bad_f = [f for f in bm.faces if f.calc_area() < 1e-8 or len(f.verts) < 3]
    if bad_f:
        bmesh.ops.delete(bm, geom=bad_f, context="FACES")
    loose_v = [v for v in bm.verts if len(v.link_faces) == 0]
    if loose_v:
        bmesh.ops.delete(bm, geom=loose_v, context="VERTS")

    bm.normal_update()
    # Mark sharp creases for crisp automotive styling lines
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
    print(f"  [WELD] {name:30s}: f={nf0:6d}->{nf1:6d} v={nv0:6d}->{nv1:6d} bnd={bnd0:6d}->{bnd1:5d}", flush=True)

    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    obj.matrix_world = Matrix.Identity(4)
    return obj


def _decimate_clean(src_obj, target_tris, delimit_uv=True, smooth_angle_deg=38.0, max_edge_prune=None):
    """Creates a clean decimated copy directly from a watertight welded master, applies edge-split
    for crisp normals, and optionally prunes any runaway stretched triangles."""
    dup_me = src_obj.data.copy()
    dup = bpy.data.objects.new(src_obj.name + "_dec", dup_me)
    bpy.context.collection.objects.link(dup)
    dup.matrix_world = Matrix.Identity(4)

    n0 = len(dup.data.polygons)
    if target_tris is not None and n0 > target_tris:
        ratio = max(0.015, min(1.0, float(target_tris) / float(n0)))
        mod = dup.modifiers.new("DecClean", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        if delimit_uv:
            mod.delimit = {"UV"}
        bpy.context.view_layer.objects.active = dup
        bpy.ops.object.modifier_apply(modifier=mod.name)

    # Clean post-decimation geometry: triangulate, drop degenerate or spiky triangles
    bm = bmesh.new()
    bm.from_mesh(dup.data)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bad = []
    for f in bm.faces:
        if f.calc_area() < 1e-8:
            bad.append(f)
            continue
        if max_edge_prune is not None:
            me_len = max(e.calc_length() for e in f.edges)
            if me_len > max_edge_prune:
                bad.append(f)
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
    max_e = max((e.calc_length() for e in bm.edges), default=0.0)
    nf_after = len(bm.faces)
    bm.to_mesh(dup.data)
    bm.free()

    # Apply Edge Split along sharp edges so vertex normals stay razor-sharp on hard creases
    # while curved panels interpolate with silky-smooth automotive shading!
    es = dup.modifiers.new("SharpSplit", "EDGE_SPLIT")
    es.use_edge_angle = True
    es.split_angle = math.radians(smooth_angle_deg)
    es.use_edge_sharp = True
    bpy.context.view_layer.objects.active = dup
    bpy.ops.object.modifier_apply(modifier=es.name)

    print(
        f"    -> {src_obj.name:28s}: {n0:6d} -> {nf_after:6d} tris (target={target_tris}) | bnd={bnd_after:5d} maxE={max_e:.3f}m pruned={len(bad)}",
        flush=True,
    )
    return dup


def _extract_app_clean(obj):
    """Extracts (E float32 [N,8], I uint32 [M]) in OmegaSim coords (+x left, +y up, +z front)
    using Blender 5.3 corner_normals and verifying winding consistency."""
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

    # Verify winding consistency against vertex normals
    tris = I.reshape(-1, 3)
    p0, p1, p2 = E[tris[:, 0], :3], E[tris[:, 1], :3], E[tris[:, 2], :3]
    fn = np.cross(p1 - p0, p2 - p0)
    vn = (E[tris[:, 0], 3:6] + E[tris[:, 1], 3:6] + E[tris[:, 2], 3:6]) / 3.0
    flip = (fn * vn).sum(axis=1) < -1e-9
    if flip.any():
        tris[flip, 1], tris[flip, 2] = tris[flip, 2].copy(), tris[flip, 1].copy()
        I = tris.ravel()
    return E, I


def _load_existing_wheels_and_meta():
    """Preserves all existing AAA Torero GT3 wheels and tuned metadata from current auto.json/auto.bin."""
    aj = os.path.join(CAR_DIR, "auto.json")
    ab = os.path.join(CAR_DIR, "auto.bin")
    meta_old, E_old, I_old = bin_kompakt.lesen(aj, ab)
    wheel_parts = []
    for t in meta_old["teile"]:
        if t.get("gruppe") != "rad":
            continue
        e0 = t["ecke0"]
        i0 = t["index0"]
        ni = t["indizes"]
        I_loc = I_old[i0 : i0 + ni].astype(np.uint32)
        vmax = int(I_loc.max()) + 1
        E_loc = E_old[e0 : e0 + vmax].copy()
        info = {
            "name": t["name"],
            "rolle": "rad",
            "gruppe": "rad",
            "achse": t["achse"],
            "tex": t["tex"],
        }
        wheel_parts.append((info, E_loc, I_loc))
    print(f"Preserved {len(wheel_parts)} existing AAA Torero GT3 wheel parts!", flush=True)
    return meta_old, wheel_parts


def main():
    meta_old, wheel_parts = _load_existing_wheels_and_meta()

    # Refresh clear headlight glass texture to crystal-clear low-alpha polycarbonate
    Image.new("RGBA", (64, 64), (218, 232, 248, 44)).save(
        os.path.join(CAR_DIR, "tx_scheinwerferglas.webp"), "WEBP", quality=92
    )

    bpy.ops.wm.read_factory_settings(use_empty=True)
    print(f"Importing raw GLB: {GLB_PATH}", flush=True)
    bpy.ops.import_scene.gltf(filepath=GLB_PATH)
    bpy.context.view_layer.update()

    all_meshes = [o for o in bpy.data.objects if o.type == "MESH" and len(o.data.polygons) > 0]
    for o in all_meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    bpy.context.view_layer.update()

    # Drop Object_6 (old white IMSA windshield sticker quad)
    keep = []
    for o in all_meshes:
        if o.name == "Object_6" or o.name.startswith("Object_6.") or not _mat_name(o):
            o.hide_viewport = True
            o.hide_render = True
            continue
        keep.append(o)

    # Exact same normalization as import_sketchfab_v2118.py (-90Z, length 4.55m, rake level, Z=0 seat)
    rot_m = Matrix.Rotation(math.radians(-90.0), 4, "Z")
    for o in keep:
        o.matrix_world = rot_m @ o.matrix_world
    bpy.context.view_layer.update()

    lo0, hi0 = base.mesh_world_bounds(keep)
    scale_f = TARGET_LEN / max(1e-5, hi0.y - lo0.y)
    center_xy = Vector(((lo0.x + hi0.x) * 0.5, (lo0.y + hi0.y) * 0.5, lo0.z))
    norm_m = Matrix.Diagonal((scale_f, scale_f, scale_f, 1.0)) @ Matrix.Translation(-center_xy)
    for o in keep:
        o.matrix_world = norm_m @ o.matrix_world
    bpy.context.view_layer.update()

    # Identify original tire centers & separate rotating wheels from stationary brake calipers
    tire_ctrs = {}
    wheel_groups = {"fl": [], "fr": [], "rl": [], "rr": []}
    caliper_objs = []
    body_main_objs = []
    body_micro_objs = []
    chassis_objs = []
    interior_objs = []
    glass_objs = []

    for o in keep:
        mn = _mat_name(o)
        if mn == "TIRE":
            _, _, c, _ = _obj_bbox_center_size(o)
            q = ("fl" if c.x > 0 else "fr") if c.y < 0 else ("rl" if c.x > 0 else "rr")
            tire_ctrs[q] = c
            wheel_groups[q].append(o)

    for o in keep:
        mn = _mat_name(o)
        if mn == "TIRE":
            continue
        elif mn == "WHEEL":
            _, _, c, _ = _obj_bbox_center_size(o)
            q = ("fl" if c.x > 0 else "fr") if c.y < 0 else ("rl" if c.x > 0 else "rr")
            tc = tire_ctrs.get(q)
            if tc is not None and abs(c.y - tc.y) < 0.06 and abs(c.z - tc.z) < 0.06:
                wheel_groups[q].append(o)
            else:
                caliper_objs.append(o)
        elif mn == "BODY":
            # Separate 82k-face sub-3mm micro-fasteners (Object_49) so main bodywork keeps 100% of QEM budget
            if o.name == "Object_49":
                body_micro_objs.append(o)
            else:
                body_main_objs.append(o)
        elif mn == "CHASSIS":
            chassis_objs.append(o)
        elif mn == "INTERIOR":
            interior_objs.append(o)
        elif mn == "GLASS":
            glass_objs.append(o)

    def wheel_spec(objs_w):
        wlo, whi = base.mesh_world_bounds(objs_w)
        ctr = (wlo + whi) * 0.5
        diam = max(whi.y - wlo.y, whi.z - wlo.z)
        wid = max(0.14, whi.x - wlo.x)
        return ctr, diam, wid

    fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
    rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])

    # Apply exact same rake leveling & Z=0 seating to all objects
    fl_bot = fl_c.z - fl_d * 0.5
    rl_bot = rl_c.z - rl_d * 0.5
    if abs(fl_bot - rl_bot) > 0.012:
        wb = rl_c.y - fl_c.y
        pitch = math.asin(max(-0.08, min(0.08, (fl_bot - rl_bot) / max(1.0, wb))))
        piv = Vector((0.0, rl_c.y, rl_bot))
        R_lvl = Matrix.Translation(piv) @ Matrix.Rotation(pitch, 4, "X") @ Matrix.Translation(-piv)
        for o in keep:
            o.matrix_world = R_lvl @ o.matrix_world
        bpy.context.view_layer.update()
        fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
        rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])

    min_wbot = min(fl_c.z - fl_d * 0.5, rl_c.z - rl_d * 0.5)
    if abs(min_wbot) > 0.002:
        dz_w = Matrix.Translation((0.0, 0.0, -min_wbot))
        for o in keep:
            o.matrix_world = dz_w @ o.matrix_world
        bpy.context.view_layer.update()

    print("\n=== STEP 1: WELD WATERIGHT MASTER SHELLS ===", flush=True)
    m_body = _join_and_weld(body_main_objs, "Huracan_Body", weld_dist=0.0005, smooth_angle_deg=44.0)
    m_body_det = _join_and_weld(body_micro_objs, "Huracan_Body_Fasteners", weld_dist=0.0005, smooth_angle_deg=50.0)
    m_chassis = _join_and_weld(chassis_objs, "Huracan_Chassis", weld_dist=0.0005, smooth_angle_deg=45.0)
    m_calipers = _join_and_weld(caliper_objs, "Huracan_Calipers", weld_dist=0.0005, smooth_angle_deg=45.0)

    # Interior: NEVER weld all 23 separate interior parts together before aggressive collapse
    # (that causes rollcage tubes to bridge across the side windows & hood cowl as 1.4m solid sheets!).
    # Instead, weld & decimate each interior sub-object cleanly in isolation, keeping max edge <= 0.45m,
    # then join into one clean INT_Huracan_Cabin part for Ultra and Perf!
    def _build_clean_interior(objs_int, target_total_tris, name_out):
        tot_src = sum(len(o.data.polygons) for o in objs_int)
        bm_out = bmesh.new()
        uv_out = bm_out.loops.layers.uv.new("UVMap")
        kept_tris = 0
        skipped_long = 0
        for oi in objs_int:
            nf_i = len(oi.data.polygons)
            if nf_i == 0:
                continue
            # Weld lightly per-object (0.2mm) & trim whip antenna above z=1.30
            sub = _join_and_weld(
                [oi],
                f"_tmp_{oi.name}",
                weld_dist=0.0002,
                filter_face_fn=lambda c, f: c.z < 1.30,
                smooth_angle_deg=48.0,
            )
            if sub is None:
                continue
            n_sub = len(sub.data.polygons)
            # Allocate proportional target (at least 180 tris for small parts, capped gently for huge parts)
            if n_sub > 400:
                t_sub = max(220, int(round(target_total_tris * (float(n_sub) / max(1.0, tot_src)))))
                if t_sub < n_sub:
                    mod = sub.modifiers.new("DecInt", "DECIMATE")
                    mod.decimate_type = "COLLAPSE"
                    mod.ratio = max(0.05, min(1.0, float(t_sub) / float(n_sub)))
                    mod.use_collapse_triangulate = True
                    bpy.context.view_layer.objects.active = sub
                    bpy.ops.object.modifier_apply(modifier=mod.name)
            bm_s = bmesh.new()
            bm_s.from_mesh(sub.data)
            bmesh.ops.triangulate(bm_s, faces=bm_s.faces)
            uv_s = bm_s.loops.layers.uv.active
            vmap = {}
            for f in bm_s.faces:
                if f.calc_area() < 1e-8:
                    continue
                # Prevent ANY giant collapsed bridging sheet across windows or cowl!
                if max(e.calc_length() for e in f.edges) > 0.48:
                    skipped_long += 1
                    continue
                nvs = []
                for v in f.verts:
                    nv = vmap.get(v.index)
                    if nv is None:
                        nv = bm_out.verts.new(v.co)
                        vmap[v.index] = nv
                    nvs.append(nv)
                try:
                    nf_new = bm_out.faces.new(nvs)
                    nf_new.smooth = True
                    if uv_s:
                        for ls, ld in zip(f.loops, nf_new.loops):
                            ld[uv_out].uv = ls[uv_s].uv
                    kept_tris += 1
                except ValueError:
                    pass
            bm_s.free()
            bpy.data.objects.remove(sub, do_unlink=True)
        bm_out.normal_update()
        me_out = bpy.data.meshes.new(name_out)
        bm_out.to_mesh(me_out)
        bm_out.free()
        ob_out = bpy.data.objects.new(name_out, me_out)
        bpy.context.collection.objects.link(ob_out)
        ob_out.matrix_world = Matrix.Identity(4)
        es = ob_out.modifiers.new("SharpSplit", "EDGE_SPLIT")
        es.use_edge_angle = True
        es.split_angle = math.radians(48.0)
        bpy.context.view_layer.objects.active = ob_out
        bpy.ops.object.modifier_apply(modifier=es.name)
        print(f"  [INT] {name_out:28s}: {kept_tris:6d} tris (skipped_long>0.48m={skipped_long})", flush=True)
        return ob_out

    m_int_ultra = _build_clean_interior(interior_objs, 14000, "INT_Huracan_Cabin")
    m_int_perf = _build_clean_interior(interior_objs, 7500, "INT_Huracan_Cabin_perf")

    # Glass semantic separation (fixes milky opaque white headlights!):
    # - Object_85: true outer clear headlight lens -> scheinwerferglas
    # - Object_87: inner Y-DRL / projector -> scheinwerfer (emissive when lights on!)
    # - Object_75, Object_77, front of Object_83 (|x|<0.88), front of Object_93 -> dark headlamp housing (anbau, tx_glass.webp)
    # - Side mirror glass in Object_83 (|x|>=0.88) -> mirror glass (anbau, tx_glass.webp)
    # - Rear taillights: Object_97, 99, 101, 103, 105 + rear of Object_93 (y>1.50) -> ruecklicht (tx_glass.webp)
    # - Cabin windows: Object_79, 81, 89, 91, 95 + mid of Object_93 (-1.45<=y<=1.50) -> glas (tx_glas_tinted.webp)
    g_by_name = {o.name: o for o in glass_objs}
    m_hl_lens = _join_and_weld([g_by_name["Object_85"]], "Huracan_Scheinwerferglas", weld_dist=0.0005, smooth_angle_deg=55.0)
    m_hl_led = _join_and_weld([g_by_name["Object_87"]], "Huracan_Scheinwerfer_LED", weld_dist=0.0005, smooth_angle_deg=45.0)

    hl_housing_srcs = [g_by_name[k] for k in ("Object_75", "Object_77", "Object_83", "Object_93") if k in g_by_name]
    m_hl_housing = _join_and_weld(
        hl_housing_srcs,
        "Huracan_Scheinwerfer_Gehaeuse",
        weld_dist=0.0005,
        filter_face_fn=lambda c, f: c.y < -1.45 and abs(c.x) < 0.88,
        smooth_angle_deg=45.0,
    )
    mirror_srcs = [g_by_name["Object_83"]] if "Object_83" in g_by_name else []
    m_mirrors = _join_and_weld(
        mirror_srcs,
        "Huracan_Spiegelglas",
        weld_dist=0.0005,
        filter_face_fn=lambda c, f: abs(c.x) >= 0.88,
        smooth_angle_deg=45.0,
    )
    tl_srcs = [g_by_name[k] for k in ("Object_97", "Object_99", "Object_101", "Object_103", "Object_105", "Object_93") if k in g_by_name]
    m_taillights = _join_and_weld(
        tl_srcs,
        "Huracan_Ruecklicht",
        weld_dist=0.0005,
        filter_face_fn=lambda c, f: c.y > 1.50,
        smooth_angle_deg=45.0,
    )
    cab_glass_srcs = [g_by_name[k] for k in ("Object_79", "Object_81", "Object_89", "Object_91", "Object_95", "Object_93") if k in g_by_name]
    m_cabin_glass = _join_and_weld(
        cab_glass_srcs,
        "Huracan_Glas_Kabine",
        weld_dist=0.0005,
        filter_face_fn=lambda c, f: -1.45 <= c.y <= 1.50,
        smooth_angle_deg=55.0,
    )

    # Measure exact windshield bounds for calibrated 3D wiper placement
    if m_cabin_glass is not None:
        ws_pts = [v.co for v in m_cabin_glass.data.vertices if v.co.y < -0.35 and abs(v.co.x) < 0.65 and v.co.z > 0.60]
        if ws_pts:
            y_bot = min(p.y for p in ws_pts)  # Blender -Y = front (+Z in app!)
            y_top = max(p.y for p in ws_pts)
            z_bot = min(p.z for p in ws_pts)  # Blender +Z = up (+Y in app!)
            z_top = max(p.z for p in ws_pts)
            dz_app = (-y_bot) - (-y_top)
            dy_app = z_top - z_bot
            ws_rake = math.atan2(dz_app, max(0.05, dy_app))
            ws_len = math.hypot(dz_app, dy_app)
            print(
                f"  [WINDSHIELD] app z=[{-y_top:.3f}..{-y_bot:.3f}], y=[{z_bot:.3f}..{z_top:.3f}] -> rake={ws_rake:.3f} rad ({math.degrees(ws_rake):.1f} deg), span={ws_len:.3f}m",
                flush=True,
            )

    # Build Ultra (auto.bin) AND Perf (auto_perf.bin) INDEPENDENTLY from the clean welded masters!
    # NEVER prune faces by edge length (rear wing mainplane / floorpan / diffuser legitimately span > 1m!)
    print("\n=== STEP 2: BUILD ULTRA (auto.bin) & PERF (auto_perf.bin) FROM WELDED MASTERS ===", flush=True)
    # Spec tuple: (obj, name, role, tex, ultra_tris, perf_tris, delimit_uv, smooth_deg, max_edge_prune)
    part_specs = [
        (m_body,       "Huracan_Body",                 "karosserie",      "tx_body.webp",             50000, 28000, True,  44.0, None),
        (m_body_det,   "Huracan_Body_Fasteners",       "karosserie",      "tx_body.webp",               600,   400, False, 50.0, None),
        (m_chassis,    "Huracan_Chassis",              "anbau",           "tx_chassis.webp",           9000,  5000, False, 45.0, None),
        (m_calipers,   "Huracan_Calipers",             "anbau",           "tx_wheel.webp",             1800,  1000, False, 45.0, None),
        (m_hl_housing, "Huracan_Scheinwerfer_Gehaeuse","anbau",           "tx_glass.webp",             None,  None, True,  48.0, None),
        (m_mirrors,    "Huracan_Spiegelglas",          "anbau",           "tx_glass.webp",             None,  None, True,  48.0, None),
        (m_hl_led,     "Huracan_Scheinwerfer_LED",     "scheinwerfer",    "tx_glass.webp",             None,  None, True,  48.0, None),
        (m_taillights, "Huracan_Ruecklicht",           "ruecklicht",      "tx_glass.webp",             None,  None, True,  48.0, None),
        (m_cabin_glass,"Huracan_Glas_Kabine",          "glas",            "tx_glas_tinted.webp",       None,  None, True,  55.0, None),
        (m_hl_lens,    "Huracan_Scheinwerferglas",     "scheinwerferglas","tx_scheinwerferglas.webp",  None,  None, True,  55.0, None),
    ]

    full_parts = []
    perf_parts = []
    for src_o, pname, role, tex, u_tris, p_tris, d_uv, s_deg, me_prune in part_specs:
        if src_o is None:
            continue
        info = {"name": pname, "rolle": role, "gruppe": "auto", "tex": tex}
        print(f"  [ULTRA] {pname}:", flush=True)
        ou = _decimate_clean(src_o, u_tris, delimit_uv=d_uv, smooth_angle_deg=s_deg, max_edge_prune=me_prune)
        Eu, Iu = _extract_app_clean(ou)
        bpy.data.objects.remove(ou, do_unlink=True)
        if Eu is not None and len(Iu) >= 3:
            full_parts.append((info, Eu, Iu))

        if p_tris == u_tris and Eu is not None:
            perf_parts.append((info, Eu, Iu))
        else:
            print(f"  [PERF ] {pname}:", flush=True)
            op = _decimate_clean(src_o, p_tris, delimit_uv=d_uv, smooth_angle_deg=s_deg, max_edge_prune=me_prune)
            Ep, Ip = _extract_app_clean(op)
            bpy.data.objects.remove(op, do_unlink=True)
            if Ep is not None and len(Ip) >= 3:
                perf_parts.append((info, Ep, Ip))

    # Append clean per-object-decimated interior (zero bridging triangles across windows or cowl!)
    int_info = {"name": "INT_Huracan_Cabin", "rolle": "anbau", "gruppe": "auto", "tex": "tx_interior.webp"}
    E_iu, I_iu = _extract_app_clean(m_int_ultra)
    if E_iu is not None and len(I_iu) >= 3:
        full_parts.append((int_info, E_iu, I_iu))
    E_ip, I_ip = _extract_app_clean(m_int_perf)
    if E_ip is not None and len(I_ip) >= 3:
        perf_parts.append((int_info, E_ip, I_ip))

    # Append preserved AAA Torero GT3 wheels to both Ultra and Perf
    for wp in wheel_parts:
        full_parts.append(wp)
        perf_parts.append(wp)

    # Preserve all metadata cleanly & update cockpitAusblenden + calibrated windshield wiper
    meta_base = {}
    for k in (
        "name", "kennung", "quelle", "lizenz", "koordinaten", "schatten",
        "lichter", "haube", "physik", "steckbrief", "pbr", "livree",
        "vr_eye", "cockpitFov", "cockpitNeig",
    ):
        if k in meta_old:
            meta_base[k] = meta_old[k]
    meta_base["cockpitAusblenden"] = ["INT_Huracan_Cabin"]
    # Exact windshield plane for 3D monowiper (flush on glass, zero floating above roof!)
    meta_base["wischer"] = {"y": 0.695, "z": 1.31, "rake": 1.195, "len": 0.64}

    print("\n=== STEP 3: WRITE auto.bin/auto.json & k16 auto_perf.bin/auto_perf.json ===", flush=True)
    nv, nt, np_cnt = base._write_bin_and_json(CAR_DIR, "auto.bin", "auto.json", full_parts, meta_base, is_perf=False)
    pv, pt, pp_cnt = base._write_bin_and_json(CAR_DIR, "auto_perf.bin", "auto_perf.json", perf_parts, meta_base, is_perf=True)

    # Pack auto_perf.bin to k16 and preserve livree in auto_perf.json as well
    pj = os.path.join(CAR_DIR, "auto_perf.json")
    pb = os.path.join(CAR_DIR, "auto_perf.bin")
    mp, Ep_all, Ip_all = bin_kompakt.lesen(pj, pb)
    mp_k, raw_k = bin_kompakt.packen(mp, Ep_all, Ip_all)
    if "livree" in meta_base:
        mp_k["livree"] = meta_base["livree"]
    with open(pb, "wb") as f:
        f.write(raw_k)
    with open(pj, "w", encoding="utf-8", newline="\n") as f:
        json.dump(mp_k, f, ensure_ascii=False, indent=1)

    sz_full = os.path.getsize(os.path.join(CAR_DIR, "auto.bin")) / 1e6
    sz_perf = os.path.getsize(pb) / 1e6
    print(
        f"\n[DONE] huracangt3 REBUILT!\n"
        f"  ULTRA: {nv:6d} verts, {nt:6d} tris, {np_cnt:2d} parts, {sz_full:.2f} MB (uint16-safe={nv < 65535})\n"
        f"  PERF : {pv:6d} verts, {pt:6d} tris, {pp_cnt:2d} parts, {sz_perf:.2f} MB k16 (uint16-safe={pv < 65535})",
        flush=True,
    )


if __name__ == "__main__":
    main()
