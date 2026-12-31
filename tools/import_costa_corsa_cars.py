#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.2.0 — Costa Corsa 3-Car Sketchfab Importer (Blender 5.3):
  1. corsa40    — Bellini Quaranta V8 (1987)      [1987 Ferrari F40, Ddiaz Design, CC BY 4.0]
  2. highland90 — Caledonia 90 Expedition (1997)  [1997 Land Rover Defender 90, Ddiaz Design, CC BY-NC-SA 4.0]
  3. charger70  — Ironblock 70 Blower V8 (1970)   [1970 Dodge Charger R/T F&F, Ddiaz Design, CC BY-NC-SA 4.0]

Features:
- Exact OmegaSim coordinate normalization (+X left, +Y up, +Z front), centered X=0, Z=0,
  all 4 tires flush at Y=0.0 with bodenfreiheit=0.0 so body & arches align to 0.1 mm.
- Crystal-clear single-layer cabin glass (rolle='glas'), clear headlight lenses
  (rolle='scheinwerferglas'), front reflectors (rolle='scheinwerfer'), rear taillights
  (rolle='ruecklicht'). ZERO legacy rolle='licht'!
- 100% trademark-free debranding of ALL badges, license plates, tire sidewalls, engine plaques,
  spare-tire cover, steering wheel emblems, and gauge brand text.
- Preserves the REAL 100% undecimated Sketchfab 3D interior in cockpit.bin (k16 compact) with:
  * Cleanly isolated native rotating 3D steering wheel (gruppe='lenkrad') + exact PCA pivot/axis/radius.
  * Live 24-segment superellipse 3D mirrors (spiegel_l/spiegel_r/spiegel_m) flush in real housings.
  * Calibrated driver eye (vr_eye / sitz) verified with Cycles driver-eye proof renders.
- Smart-UV-projected unified karosserie paint mesh for crisp non-overlapping 3D BVH PBR baking.
- Produces auto.bin (<=2.2 MB), auto_perf.bin (k16 <=900 KB), cockpit.bin (k16 <=900 KB),
  shadow.png, LIZENZ.txt, plus 2x2 Cycles proof sheets (3/4 front, 3/4 rear, side, driver-eye cockpit).

Run via Blender 5.3:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background \
    --python tools/import_costa_corsa_cars.py -- \
    --work <dir_with_glbs> --proof-dir <proof_dir> [--only corsa40,highland90,charger70]
"""
import argparse
import io
import json
import math
import os
import re
import sys
import tempfile

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
if HERE not in sys.path:
    sys.path.insert(0, HERE)
if os.path.join(HERE, "blender") not in sys.path:
    sys.path.insert(0, os.path.join(HERE, "blender"))

import import_downloads_autos as base
import bin_kompakt
import cycles_utils
import vr_cockpit_waveA_gt3 as waveA

base.MAX_TEX = 1024
AUTOS_DIR = os.path.join(REPO, "img", "autos")

DEFAULT_WORK = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e\scratch\cc_cars_work"
)
DEFAULT_PROOF = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e\scratch\cc_cars_proof"
)


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", default=DEFAULT_WORK)
    ap.add_argument("--proof-dir", default=DEFAULT_PROOF)
    ap.add_argument("--only", default="corsa40,highland90,charger70")
    ap.add_argument("--skip-render", action="store_true")
    ap.add_argument("--samples", type=int, default=32)
    return ap.parse_args(argv)


def _mat_name(obj):
    if obj.data.materials and obj.data.materials[0]:
        return obj.data.materials[0].name
    return ""


def _ensure_solid_tex(out_dir, fname, rgba, sz=64):
    p = os.path.join(out_dir, fname)
    mode = "RGBA" if len(rgba) == 4 and rgba[3] < 255 else "RGB"
    col = rgba if mode == "RGBA" else rgba[:3]
    Image.new(mode, (sz, sz), col).save(p, "WEBP", quality=92, method=6)
    return fname


def _font(sz):
    for fp in (
        "C:/Windows/Fonts/ariblk.ttf",
        "C:/Windows/Fonts/arialbd.ttf",
        "C:/Windows/Fonts/impact.ttf",
        "DejaVuSans-Bold.ttf",
    ):
        try:
            return ImageFont.truetype(fp, sz)
        except OSError:
            pass
    return ImageFont.load_default()


def _obj_bbox_bl(o):
    bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
    lo = Vector((min(p.x for p in bb), min(p.y for p in bb), min(p.z for p in bb)))
    hi = Vector((max(p.x for p in bb), max(p.y for p in bb), max(p.z for p in bb)))
    return lo, hi, (lo + hi) * 0.5, hi - lo


def _bl_to_app(v):
    """Blender Z-up (nose -Y, left +X, up +Z) -> OmegaSim (+X left, +Y up, +Z front)."""
    return Vector((v.x, v.z, -v.y))


def _app_to_bl(v):
    """OmegaSim (+X left, +Y up, +Z front) -> Blender Z-up (nose -Y, left +X, up +Z)."""
    return Vector((v[0], -v[2], v[1]))


def _decimate_in_place(obj, ratio):
    ratio = max(0.03, min(1.0, float(ratio)))
    if ratio >= 0.99 or len(obj.data.polygons) < 120:
        return
    mod = obj.modifiers.new("DecCC", "DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


def _join_objects(objs, new_name):
    """Joins a list of mesh objects cleanly in world space, preserving materials & UVs."""
    valid = [o for o in objs if o is not None and o.type == "MESH" and len(o.data.polygons) > 0]
    if not valid:
        return None
    if len(valid) == 1:
        valid[0].name = new_name
        return valid[0]
    bpy.ops.object.select_all(action="DESELECT")
    for o in valid:
        o.select_set(True)
    bpy.context.view_layer.objects.active = valid[0]
    bpy.ops.object.join()
    res = bpy.context.view_layer.objects.active
    res.name = new_name
    return res


def _split_multi_material_objects(objs):
    out = []
    for o in objs:
        mats = [m for m in o.data.materials if m is not None]
        if len(mats) <= 1:
            out.append(o)
            continue
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        before = set(bpy.data.objects)
        bpy.ops.mesh.separate(type="MATERIAL")
        after = [x for x in bpy.data.objects if x not in before or x == o]
        for x in after:
            if x.type == "MESH" and len(x.data.polygons) > 0:
                out.append(x)
    return out


def _split_mesh_by_fn(obj, bucket_fn):
    """Splits a mesh into new world-baked objects based on face centroid (Blender Z-up) -> bucket key."""
    mw = obj.matrix_world.copy()
    me = obj.data
    bm_src = bmesh.new()
    bm_src.from_mesh(me)
    bm_src.transform(mw)
    bm_src.faces.ensure_lookup_table()
    uv_src = bm_src.loops.layers.uv.active

    buckets = {}
    for f in bm_src.faces:
        c = f.calc_center_median()
        k = bucket_fn(c)
        if k is not None:
            buckets.setdefault(k, []).append(f)

    out = {}
    mat = me.materials[0] if me.materials else None
    for k, flist in buckets.items():
        bm_q = bmesh.new()
        uv_q = bm_q.loops.layers.uv.new("UVMap") if uv_src else None
        vmap = {}
        for f in flist:
            new_vs = []
            for v in f.verts:
                nv = vmap.get(v.index)
                if nv is None:
                    nv = bm_q.verts.new(v.co)
                    vmap[v.index] = nv
                new_vs.append(nv)
            try:
                nf = bm_q.faces.new(new_vs)
                nf.smooth = f.smooth
                if uv_src and uv_q:
                    for lp_s, lp_d in zip(f.loops, nf.loops):
                        lp_d[uv_q].uv = lp_s[uv_src].uv
            except ValueError:
                pass
        if len(bm_q.faces) > 0:
            bm_q.normal_update()
            me_q = bpy.data.meshes.new(f"{obj.name[:34]}_{k}")
            bm_q.to_mesh(me_q)
            if mat:
                me_q.materials.append(mat)
            ob_q = bpy.data.objects.new(f"{obj.name[:34]}_{k}", me_q)
            bpy.context.collection.objects.link(ob_q)
            ob_q.matrix_world = Matrix.Identity(4)
            out[k] = ob_q
        bm_q.free()
    bm_src.free()
    obj.hide_render = True
    obj.hide_viewport = True
    return out


def _split_islands_predicate(obj, island_pred):
    """Splits a mesh into (matched_obj, remainder_obj) in world space based on connected-component
    island_pred(n_faces, ctr_app, sz_app, lo_app, hi_app) -> bool.
    Returns (matched_obj_or_None, remainder_obj_or_None, rim_pts_app_list).
    """
    mw = obj.matrix_world.copy()
    me = obj.data
    bm_src = bmesh.new()
    bm_src.from_mesh(me)
    bm_src.transform(mw)
    bm_src.faces.ensure_lookup_table()
    uv_src = bm_src.loops.layers.uv.active

    visited = set()
    matched_faces = []
    rem_faces = []
    largest_matched_pts = []
    largest_matched_nf = 0

    for f in bm_src.faces:
        if f.index in visited:
            continue
        stack = [f]
        comp = []
        visited.add(f.index)
        while stack:
            cur = stack.pop()
            comp.append(cur)
            for e in cur.edges:
                for lf in e.link_faces:
                    if lf.index not in visited:
                        visited.add(lf.index)
                        stack.append(lf)
        pts = [_bl_to_app(v.co) for cf in comp for v in cf.verts]
        lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
        hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
        ctr = (lo + hi) * 0.5
        sz = hi - lo
        if island_pred(len(comp), ctr, sz, lo, hi):
            matched_faces.extend(comp)
            if len(comp) > largest_matched_nf:
                largest_matched_nf = len(comp)
                # unique vertex points of rim island
                uniq_v = {v.index: _bl_to_app(v.co) for cf in comp for v in cf.verts}
                largest_matched_pts = list(uniq_v.values())
        else:
            rem_faces.extend(comp)

    mat = me.materials[0] if me.materials else None

    def _build_sub(flist, suffix):
        if not flist:
            return None
        bm_q = bmesh.new()
        uv_q = bm_q.loops.layers.uv.new("UVMap") if uv_src else None
        vmap = {}
        for f in flist:
            new_vs = []
            for v in f.verts:
                nv = vmap.get(v.index)
                if nv is None:
                    nv = bm_q.verts.new(v.co)
                    vmap[v.index] = nv
                new_vs.append(nv)
            try:
                nf = bm_q.faces.new(new_vs)
                nf.smooth = f.smooth
                if uv_src and uv_q:
                    for lp_s, lp_d in zip(f.loops, nf.loops):
                        lp_d[uv_q].uv = lp_s[uv_src].uv
            except ValueError:
                pass
        if len(bm_q.faces) == 0:
            bm_q.free()
            return None
        bm_q.normal_update()
        me_q = bpy.data.meshes.new(f"{obj.name[:34]}_{suffix}")
        bm_q.to_mesh(me_q)
        if mat:
            me_q.materials.append(mat)
        ob_q = bpy.data.objects.new(f"{obj.name[:34]}_{suffix}", me_q)
        bpy.context.collection.objects.link(ob_q)
        ob_q.matrix_world = Matrix.Identity(4)
        bm_q.free()
        return ob_q

    ob_m = _build_sub(matched_faces, "sw")
    ob_r = _build_sub(rem_faces, "rest")
    bm_src.free()
    return ob_m, ob_r, largest_matched_pts


def _pca_wheel_axis_and_radius(pts_app):
    """Computes steering wheel center, column axis pointing toward driver (-Z/+Y),
    tilt_deg (elevation above -Z horizontal), and outer rim radius from 3D rim points."""
    arr = np.array([[p.x, p.y, p.z] for p in pts_app], dtype=np.float64)
    lo = arr.min(axis=0)
    hi = arr.max(axis=0)
    pivot = 0.5 * (lo + hi)
    centered = arr - pivot
    cov = np.cov(centered.T)
    eigvals, eigvecs = np.linalg.eigh(cov)
    # Smallest eigenvalue eigenvector = normal to the steering wheel rim plane (= steering column axis!)
    axis = eigvecs[:, 0]
    axis = axis / max(1e-9, np.linalg.norm(axis))
    # Ensure axis points rearward toward the driver (-Z) and slightly upward (+Y)
    if axis[2] > 0:
        axis = -axis
    # Tilt angle: angle of column axis above horizontal (-Z)
    tilt_deg = math.degrees(math.atan2(axis[1], max(1e-6, math.hypot(axis[0], axis[2]))))
    tilt_deg = max(4.0, min(42.0, tilt_deg))
    # Outer radius in wheel plane (perpendicular to axis)
    proj = centered - np.outer(centered @ axis, axis)
    radii = np.linalg.norm(proj, axis=1)
    radius = float(np.percentile(radii, 98))
    return (
        [round(float(x), 4) for x in pivot],
        [round(float(x), 4) for x in axis],
        round(float(tilt_deg), 2),
        round(float(radius), 4),
    )


def _extract_mesh_triangles_app(obj, xform_extra=None):
    """Blender 5.3 corner-normal-preserving triangle extractor -> OmegaSim (+X left, +Y up, +Z front).
    Uses me.corner_normals (Blender 4.1+/5.3 split normals) so curved car doors & sharp panel creases
    keep 100% factory studio automotive shading instead of falling back to averaged vertex normals!
    """
    me = obj.data
    me.calc_loop_triangles()
    n_tris = len(me.loop_triangles)
    if n_tris == 0:
        return None, None
    M = (xform_extra @ obj.matrix_world) if xform_extra is not None else obj.matrix_world
    M_np = np.array(M, dtype=np.float64)
    Nmat = M.to_3x3().inverted_safe().transposed()
    N_np = np.array(Nmat, dtype=np.float64)

    n_v = len(me.vertices)
    n_l = len(me.loops)
    v_co = np.empty(n_v * 3, dtype=np.float32)
    me.vertices.foreach_get("co", v_co)
    v_co = v_co.reshape(n_v, 3)

    l_vi = np.empty(n_l, dtype=np.int32)
    me.loops.foreach_get("vertex_index", l_vi)

    if hasattr(me, "corner_normals") and len(me.corner_normals) == n_l:
        l_nrm = np.empty(n_l * 3, dtype=np.float32)
        me.corner_normals.foreach_get("vector", l_nrm)
        l_nrm = l_nrm.reshape(n_l, 3)
    else:
        v_nrm = np.empty(n_v * 3, dtype=np.float32)
        me.vertices.foreach_get("normal", v_nrm)
        l_nrm = v_nrm.reshape(n_v, 3)[l_vi]

    uv_layer = me.uv_layers.active
    if uv_layer is not None and len(uv_layer.data) == n_l:
        l_uv = np.empty(n_l * 2, dtype=np.float32)
        uv_layer.data.foreach_get("uv", l_uv)
        l_uv = l_uv.reshape(n_l, 2)
    else:
        l_uv = np.zeros((n_l, 2), dtype=np.float32)

    tri_loops = np.empty(n_tris * 3, dtype=np.int32)
    me.loop_triangles.foreach_get("loops", tri_loops)

    vi_tri = l_vi[tri_loops]
    bp = v_co[vi_tri].astype(np.float64) @ M_np[:3, :3].T + M_np[:3, 3]
    bn = l_nrm[tri_loops].astype(np.float64) @ N_np.T
    bn_len = np.linalg.norm(bn, axis=1, keepdims=True)
    bad = bn_len[:, 0] < 1e-6
    bn[bad] = [0.0, 0.0, 1.0]
    bn_len[bad] = 1.0
    bn /= bn_len
    uv_t = l_uv[tri_loops]

    verts_raw = np.empty((n_tris * 3, 8), dtype=np.float32)
    verts_raw[:, 0] = bp[:, 0]
    verts_raw[:, 1] = bp[:, 2]
    verts_raw[:, 2] = -bp[:, 1]
    verts_raw[:, 3] = bn[:, 0]
    verts_raw[:, 4] = bn[:, 2]
    verts_raw[:, 5] = -bn[:, 1]
    verts_raw[:, 6] = uv_t[:, 0]
    verts_raw[:, 7] = 1.0 - uv_t[:, 1]

    keys = np.round(verts_raw * 10000.0).astype(np.int32)
    _, first_idx, inv_idx = np.unique(
        np.ascontiguousarray(keys).view(np.dtype((np.void, keys.dtype.itemsize * 8))),
        return_index=True, return_inverse=True,
    )
    order = np.argsort(first_idx)
    remap = np.empty_like(order)
    remap[order] = np.arange(len(order))
    E = verts_raw[first_idx[order]]
    I = remap[inv_idx.ravel()].astype(np.uint32)
    return E, I


def _flatten_corsa40_wing_emboss(E):
    """Smoothly removes the embossed 'F40' relief on the right outer rear wing endplate (X<0, Z<-1.55)
    by fitting a smooth quadratic surface X_L(Y, Z) to the clean un-embossed LEFT wing outer endplate
    and projecting the right outer endplate relief vertices onto its exact mirror -X_L(Y, Z) with
    analytical smooth surface normals!"""
    E_out = E.copy()
    X, Y, Z, NX = E_out[:, 0], E_out[:, 1], E_out[:, 2], E_out[:, 3]
    # Clean left wing outer endplate (X > 0.78, outward normal NX > 0.80)
    left_outer = (
        (X > 0.78)
        & (Z > -2.14)
        & (Z < -1.56)
        & (Y > 0.73)
        & (Y < 1.08)
        & (NX > 0.80)
    )
    if int(np.sum(left_outer)) < 20:
        return E_out
    yl = Y[left_outer].astype(np.float64)
    zl = Z[left_outer].astype(np.float64)
    xl = X[left_outer].astype(np.float64)
    A = np.column_stack([np.ones_like(yl), yl, zl, yl * yl, yl * zl, zl * zl])
    c, _, _, _ = np.linalg.lstsq(A, xl, rcond=None)
    err = float(np.max(np.abs(A @ c - xl)))

    # Mirror quadratic surface to right wing: X_R(Y, Z) = -(c0 + c1*Y + c2*Z + c3*Y^2 + c4*Y*Z + c5*Z^2)
    yr = Y.astype(np.float64)
    zr = Z.astype(np.float64)
    xr_pred = -(c[0] + c[1] * yr + c[2] * zr + c[3] * yr * yr + c[4] * yr * zr + c[5] * zr * zr)
    # Outward normal to F(X,Y,Z) = -X - X_L(Y,Z) = 0 is grad = (-1, -dX_L/dY, -dX_L/dZ)
    dxl_dy = c[1] + 2.0 * c[3] * yr + c[4] * zr
    dxl_dz = c[2] + c[4] * yr + 2.0 * c[5] * zr
    # Match ALL embossed vertices on the right outer wing endplate (within 18mm of clean mirrored surface!)
    relief = (
        (X < -0.76)
        & (Z > -2.10)
        & (Z < -1.64)
        & (Y > 0.745)
        & (Y < 1.035)
        & (np.abs(X.astype(np.float64) - xr_pred) < 0.018)
    )
    cnt = int(np.sum(relief))
    if cnt > 0:
        E_out[relief, 0] = xr_pred[relief].astype(np.float32)
        nrm = np.column_stack([
            -np.ones(cnt, dtype=np.float64),
            -dxl_dy[relief],
            -dxl_dz[relief],
        ])
        nrm /= np.maximum(1e-9, np.linalg.norm(nrm, axis=1, keepdims=True))
        E_out[relief, 3] = nrm[:, 0].astype(np.float32)
        E_out[relief, 4] = nrm[:, 1].astype(np.float32)
        E_out[relief, 5] = nrm[:, 2].astype(np.float32)
        print(f"  [DEBRAND] corsa40: flattened {cnt} right wing-endplate emboss verts (quad fit err={err*1000:.2f}mm)", flush=True)
    return E_out


def _smart_uv_project_object(obj):
    """Smart-UV-projects a solid-color karosserie paint mesh into [0.01..0.99] via a temporary copy
    so the original mesh NEVER enters Edit Mode and keeps 100% of its factory glTF custom split normals!"""
    tmp_me = obj.data.copy()
    tmp = bpy.data.objects.new("_cc_uv_tmp", tmp_me)
    bpy.context.collection.objects.link(tmp)
    bpy.ops.object.select_all(action="DESELECT")
    tmp.select_set(True)
    bpy.context.view_layer.objects.active = tmp
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(66.0),
        island_margin=0.008,
        area_weight=0.0,
        correct_aspect=True,
        scale_to_bounds=True,
    )
    bpy.ops.object.mode_set(mode="OBJECT")

    dst_me = obj.data
    if not dst_me.uv_layers:
        dst_me.uv_layers.new(name="UVMap")
    src_uv = tmp_me.uv_layers.active.data
    dst_uv = dst_me.uv_layers.active.data
    assert len(src_uv) == len(dst_uv), f"UV copy loop count mismatch: {len(src_uv)} vs {len(dst_uv)}"
    coords = np.empty(len(src_uv) * 2, dtype=np.float32)
    src_uv.foreach_get("uv", coords)
    dst_uv.foreach_set("uv", coords)

    bpy.data.objects.remove(tmp, do_unlink=True)
    bpy.data.meshes.remove(tmp_me)


def _debrand_textures(cid, out_dir):
    """Pixel-verified 100% trademark-free debranding of ALL exported textures per car."""
    files = os.listdir(out_dir)

    def find_tex(*subs):
        for fn in files:
            fl = fn.lower()
            if fl.endswith(".webp") and all(s in fl for s in subs):
                return os.path.join(out_dir, fn)
        return None

    if cid == "corsa40":
        # 1. Engine bay plaques (tx_*enginea*): strip Ferrari/Agip/Glasurit/prancing horse stickers
        p_eng = find_tex("enginea")
        if p_eng:
            im = Image.open(p_eng).convert("RGB")
            W, H = im.size
            d = ImageDraw.Draw(im)
            # Top tiny blue/red badge
            d.rectangle([int(W * 0.56), int(H * 0.01), int(W * 0.68), int(H * 0.13)], fill=(24, 24, 26))
            # "FERRARI S.p.A. / Agip" bottom bar of oil table
            d.rectangle([int(W * 0.225), int(H * 0.365), int(W * 0.605), int(H * 0.422)], fill=(18, 20, 22))
            # Yellow Ferrari + Glasurit paint sticker -> clean brushed gunmetal technical spec plaque
            d.rectangle([int(W * 0.22), int(H * 0.425), int(W * 0.502), int(H * 0.588)], fill=(44, 48, 54), outline=(145, 150, 158), width=3)
            for ry in (0.46, 0.50, 0.54):
                d.line([(int(W * 0.25), int(H * ry)), (int(W * 0.47), int(H * ry))], fill=(115, 120, 128), width=2)
            # "FERRARI F120 AB" row on silver approval plate
            d.rectangle([int(W * 0.52), int(H * 0.545), int(W * 0.785), int(H * 0.580)], fill=(214, 216, 220))
            # "FERRARI 137460" silver plate -> clean flipped "BELLINI 40"
            d.rectangle([int(W * 0.525), int(H * 0.690), int(W * 0.790), int(H * 0.735)], fill=(216, 218, 222))
            pl_strip = Image.new("RGB", (int(W * 0.265), int(H * 0.045)), (216, 218, 222))
            dp = ImageDraw.Draw(pl_strip)
            f_pl = _font(max(12, int(H * 0.030)))
            dp.text((10, 2), "BELLINI 40", font=f_pl, fill=(24, 26, 30))
            im.paste(ImageOps.flip(pl_strip), (int(W * 0.525), int(H * 0.690)))
            # Tiny prancing horse on bottom assembly plaque
            d.rectangle([int(W * 0.515), int(H * 0.930), int(W * 0.590), int(H * 0.985)], fill=(104, 124, 142))
            im.save(p_eng, "WEBP", quality=88, method=6)
            print(f"  [DEBRAND] {cid}: cleaned {os.path.basename(p_eng)}", flush=True)

        # 2. Interior texture (tx_*interiora*): replace yellow prancing-horse horn button with clean dark metallic/red ring + wipe dial horses
        p_int = find_tex("interiora")
        if p_int:
            im = Image.open(p_int).convert("RGB")
            W, H = im.size
            d = ImageDraw.Draw(im)
            # Replace circular yellow Ferrari steering-wheel horn button [0.03..0.26, 0.65..0.88] -> clean dark metallic disc + thin red ring (ZERO logo!)
            cx, cy = int(W * 0.144), int(H * 0.766)
            r_out = int(W * 0.112)
            r_mid = int(W * 0.098)
            r_in = int(W * 0.082)
            d.ellipse([cx - r_out, cy - r_out, cx + r_out, cy + r_out], fill=(18, 20, 24))
            d.ellipse([cx - r_mid, cy - r_mid, cx + r_mid, cy + r_mid], fill=(176, 18, 16), outline=(124, 128, 136), width=3)
            d.ellipse([cx - r_in, cy - r_in, cx + r_in, cy + r_in], fill=(28, 30, 35), outline=(56, 58, 64), width=3)
            # Erase tiny white prancing horses inside speedo & tach dials
            d.rectangle([int(W * 0.452), int(H * 0.822), int(W * 0.488), int(H * 0.864)], fill=(22, 22, 24))
            d.rectangle([int(W * 0.798), int(H * 0.822), int(W * 0.836), int(H * 0.864)], fill=(22, 22, 24))
            im.save(p_int, "WEBP", quality=90, method=6)
            print(f"  [DEBRAND] {cid}: cleaned {os.path.basename(p_int)}", flush=True)

        # 3. License plate (tx_*manufactu* — truncated at 40 chars!): replace "F40" -> clean brand-free "CC-40"
        p_plt = find_tex("manufactu")
        assert p_plt, f"{cid}: license plate texture not found in {files}"
        pl = Image.new("RGB", (512, 256), (238, 238, 234))
        dp = ImageDraw.Draw(pl)
        dp.rectangle([8, 8, 503, 247], outline=(24, 28, 34), width=8)
        dp.rectangle([12, 12, 68, 243], fill=(26, 62, 144))
        f_big = _font(112)
        txt = "CC-40"
        bb = dp.textbbox((0, 0), txt, font=f_big)
        tw, th = bb[2] - bb[0], bb[3] - bb[1]
        tx = 76 + (420 - tw) // 2 - bb[0]
        ty = (256 - th) // 2 - bb[1]
        dp.text((tx, ty), txt, font=f_big, fill=(20, 22, 26))
        ImageOps.flip(pl).save(p_plt, "WEBP", quality=92, method=6)
        print(f"  [DEBRAND] {cid}: replaced license plate {os.path.basename(p_plt)} -> CC-40", flush=True)

        # 4. Wheel texture (tx_*wheel1a*): erase PIRELLI sidewall lettering + wheel hubcap/center-lock logo cleanly
        p_wh = find_tex("wheel1a")
        assert p_wh, f"{cid}: wheel texture not found"
        im = Image.open(p_wh).convert("RGB")
        arr = np.asarray(im, dtype=np.float32)
        H, W = arr.shape[:2]
        yy, xx = np.mgrid[0:H, 0:W]
        rr = np.hypot((xx - W * 0.5) / W, (yy - H * 0.5) / H)
        # Keep top-right rim/bolt color swatches (x>0.80, y<0.25) untouched!
        swatches = (xx > W * 0.80) & (yy < H * 0.25)
        sidewall = (rr > 0.225) & (rr < 0.435) & (~swatches)
        arr[sidewall] = [28.0, 30.0, 34.0]
        # Clean bottom wheel-cap/center-lock text patch [0.24..0.42, 0.94..1.00] to clean dark gunmetal + subtle red ring
        im_w = Image.fromarray(arr.astype(np.uint8), "RGB")
        dw = ImageDraw.Draw(im_w)
        dw.rectangle([int(W * 0.24), int(H * 0.94), int(W * 0.42), H], fill=(38, 40, 44))
        dw.rectangle([int(W * 0.255), int(H * 0.952), int(W * 0.405), int(H * 0.992)], outline=(168, 22, 20), width=3)
        im_w.save(p_wh, "WEBP", quality=88, method=6)
        print(f"  [DEBRAND] {cid}: cleaned tire sidewall & hubcap on {os.path.basename(p_wh)}", flush=True)

        # 5. Headliner/tiling texture (tx_*interiort*): darken raw untinted light-grey to authentic charcoal Alcantara!
        p_it = find_tex("interiort")
        assert p_it, f"{cid}: interiortilling texture not found"
        Image.new("RGB", (64, 64), (50, 52, 56)).save(p_it, "WEBP", quality=90, method=6)
        print(f"  [DEBRAND] {cid}: darkened headliner {os.path.basename(p_it)}", flush=True)
        assert p_eng and p_int, f"{cid}: missing enginea/interiora texture"

    elif cid == "highland90":
        # 1. Badge_Mat1: erase ALL LAND ROVER / DEFENDER 90 / Tdi / 4.0 logos; keep interior HVAC & speaker icons!
        p_bdg = find_tex("badge_mat")
        assert p_bdg, f"{cid}: badge_mat texture not found"
        if p_bdg:
            im = Image.open(p_bdg).convert("RGBA")
            W, H = im.size
            d = ImageDraw.Draw(im)
            # Top "LAND ROVER" banner [0..1.0, 0..0.10]
            d.rectangle([0, 0, W, int(H * 0.102)], fill=(24, 26, 30, 255))
            # Big "DEFENDER 90 / LAND ROVER SOLIHULL ENGLAND" plaque [0.46..0.99, 0.24..0.56]
            d.rectangle([int(W * 0.46), int(H * 0.24), W, int(H * 0.565)], fill=(24, 26, 30, 255))
            # Small steering-wheel "LAND ROVER" oval [0.30..0.455, 0.405..0.495] -> clean dark/silver mountain crest
            ox0, oy0, ox1, oy1 = int(W * 0.305), int(H * 0.408), int(W * 0.452), int(H * 0.492)
            d.rectangle([ox0 - 2, oy0 - 2, ox1 + 2, oy1 + 2], fill=(24, 26, 30, 255))
            d.ellipse([ox0 + 2, oy0 + 2, ox1 - 2, oy1 - 2], fill=(28, 36, 32, 255), outline=(196, 202, 208, 255), width=3)
            ocx, ocy = (ox0 + ox1) // 2, (oy0 + oy1) // 2
            d.polygon([
                (ocx - 18, ocy + 8), (ocx - 5, ocy - 9), (ocx + 4, ocy + 2),
                (ocx + 11, ocy - 7), (ocx + 20, ocy + 8),
            ], fill=(208, 214, 218, 255))
            # "LAND ROVER 4.0" grille badge [0.45..0.64, 0.575..0.775]
            d.rectangle([int(W * 0.452), int(H * 0.575), int(W * 0.645), int(H * 0.775)], fill=(24, 26, 30, 255))
            # Faint "Tdi" badge [0.76..0.99, 0.575..0.725]
            d.rectangle([int(W * 0.76), int(H * 0.575), W, int(H * 0.725)], fill=(24, 26, 30, 255))
            im.save(p_bdg, "WEBP", quality=90, method=6)
            print(f"  [DEBRAND] {cid}: cleaned {os.path.basename(p_bdg)}", flush=True)

        # 2. TyreCover_Y_Mat1: erase center green "LAND ROVER" oval cleanly into textured dark vinyl cover
        p_tc = find_tex("tyrecover")
        assert p_tc, f"{cid}: tyrecover texture not found"
        if p_tc:
            im = Image.open(p_tc).convert("RGB")
            arr = np.asarray(im, dtype=np.float32)
            H, W = arr.shape[:2]
            yy, xx = np.mgrid[0:H, 0:W]
            ex = (xx - W * 0.525) / (W * 0.088)
            ey = (yy - H * 0.505) / (H * 0.165)
            ring = ((ex * ex + ey * ey) > 1.20) & ((ex * ex + ey * ey) < 2.10)
            med_col = np.median(arr[ring], axis=0) if np.any(ring) else np.array([32.0, 34.0, 36.0])
            rng = np.random.default_rng(90)
            noise = rng.normal(0.0, 2.8, size=(H, W, 3)).astype(np.float32)
            blend = np.clip((1.0 - (ex * ex + ey * ey)) * 4.5, 0.0, 1.0)[:, :, None]
            fill_rgb = np.clip(med_col[None, None, :] + noise, 14.0, 62.0)
            arr = arr * (1.0 - blend) + fill_rgb * blend
            Image.fromarray(arr.astype(np.uint8), "RGB").save(p_tc, "WEBP", quality=88, method=6)
            print(f"  [DEBRAND] {cid}: wiped spare-tire green oval on {os.path.basename(p_tc)}", flush=True)

        # 3. Wheel sidewall (RAM_1500TRX): erase GOODYEAR / WRANGLER lettering cleanly
        p_wh = find_tex("wheel1a")
        assert p_wh, f"{cid}: wheel1a texture not found"
        if p_wh:
            im = Image.open(p_wh).convert("RGB")
            arr = np.asarray(im, dtype=np.float32)
            H, W = arr.shape[:2]
            yy, xx = np.mgrid[0:H, 0:W]
            rr = np.hypot((xx - W * 0.50) / W, (yy - H * 0.53) / H)
            sidewall = (rr > 0.145) & (rr < 0.345)
            arr[sidewall] = [28.0, 30.0, 33.0]
            Image.fromarray(arr.astype(np.uint8), "RGB").save(p_wh, "WEBP", quality=88, method=6)
            print(f"  [DEBRAND] {cid}: cleaned offroad tire sidewall {os.path.basename(p_wh)}", flush=True)

    elif cid == "charger70":
        # 1. InteriorA: erase GRANT GT, B&M, Auto Meter, SPORT-COMP AND tint untinted light-grey vinyl swatches to black muscle vinyl!
        p_int = find_tex("interiora")
        assert p_int, f"{cid}: interiora texture not found"
        im = Image.open(p_int).convert("RGB")
        arr = np.asarray(im, dtype=np.uint8).copy()
        H, W = arr.shape[:2]

        # Wipe yellow "Auto Meter" + "SPORT-COMP" brand text inside all 6 dials while preserving 100% of red-orange needles!
        def clean_dial_box(x0f, y0f, x1f, y1f, keep_needle=True):
            x0, y0, x1, y1 = int(W * x0f), int(H * y0f), int(W * x1f), int(H * y1f)
            sub = arr[y0:y1, x0:x1, :]
            if keep_needle:
                r_c = sub[:, :, 0].astype(np.int16)
                g_c = sub[:, :, 1].astype(np.int16)
                needle = (r_c > 125) & ((r_c - g_c) > 35)
                sub[~needle] = [18, 20, 22]
            else:
                sub[:, :] = [18, 20, 22]

        # Top 4 small dials (Auto Meter yellow text + Sport-Comp text)
        for bx0, bx1 in ((0.090, 0.172), (0.336, 0.418), (0.582, 0.664), (0.826, 0.908)):
            clean_dial_box(bx0, 0.420, bx1, 0.450, keep_needle=True)
            clean_dial_box(bx0 - 0.004, 0.454, bx1 + 0.004, 0.475, keep_needle=True)
        # Bottom 2 big dials (MPH & RPM: Auto Meter yellow text + Sport-Comp text)
        clean_dial_box(0.192, 0.688, 0.324, 0.724, keep_needle=True)
        clean_dial_box(0.682, 0.688, 0.818, 0.724, keep_needle=True)
        clean_dial_box(0.172, 0.832, 0.342, 0.866, keep_needle=False)
        clean_dial_box(0.668, 0.832, 0.838, 0.866, keep_needle=False)

        im = Image.fromarray(arr, "RGB")
        d = ImageDraw.Draw(im)
        # Erase "GRANT GT" yellow logo [0..0.282, 0.11..0.325]
        d.rectangle([0, int(H * 0.110), int(W * 0.282), int(H * 0.325)], fill=(24, 26, 30))
        # Darken CSR2 untinted light-grey/white customizable leather/vinyl swatches -> classic 1970 Charger black muscle vinyl!
        # (Dash pad, door cards, A-pillars, and rollbar wrap map to x in [0.488..0.542], y in [0.122..0.224]!)
        d.rectangle([0, int(H * 0.072), int(W * 0.488), int(H * 0.110)], fill=(34, 36, 40))
        d.rectangle([int(W * 0.488), int(H * 0.122), int(W * 0.542), int(H * 0.174)], fill=(38, 40, 45))
        d.rectangle([int(W * 0.488), int(H * 0.174), int(W * 0.542), int(H * 0.224)], fill=(24, 26, 30))
        d.rectangle([int(W * 0.488), int(H * 0.268), int(W * 0.542), int(H * 0.322)], fill=(30, 32, 36))
        # Erase red/silver "B&M" shifter box logo [0.398..0.602, 0.93..1.00]
        d.rectangle([int(W * 0.398), int(H * 0.930), int(W * 0.602), H], fill=(42, 46, 52), outline=(104, 110, 118), width=2)
        im.save(p_int, "WEBP", quality=90, method=6)
        print(f"  [DEBRAND] {cid}: cleaned & tinted black vinyl on {os.path.basename(p_int)}", flush=True)

        # 2. License plate (tx_*manufactur* — truncated at 40 chars!): replace "FAST & FURIOUS" -> clean light plate "CC-70"
        p_plt = find_tex("manufactur")
        assert p_plt, f"{cid}: license plate texture not found in {files}"
        pl = Image.new("RGB", (512, 256), (236, 236, 232))
        dp = ImageDraw.Draw(pl)
        dp.rectangle([8, 8, 503, 247], outline=(24, 28, 34), width=8)
        f_big = _font(118)
        txt = "CC-70"
        bb = dp.textbbox((0, 0), txt, font=f_big)
        tw, th = bb[2] - bb[0], bb[3] - bb[1]
        tx = (512 - tw) // 2 - bb[0]
        ty = (256 - th) // 2 - bb[1]
        dp.text((tx, ty), txt, font=f_big, fill=(20, 22, 26))
        ImageOps.flip(pl).save(p_plt, "WEBP", quality=92, method=6)
        print(f"  [DEBRAND] {cid}: replaced license plate {os.path.basename(p_plt)} -> CC-70", flush=True)

        # 3. Wheel texture: erase "American Racing", "MICKEY THOMPSON / SPORTSMAN", and "B&M"
        p_wh = find_tex("wheel1a")
        assert p_wh, f"{cid}: wheel1a texture not found"
        im = Image.open(p_wh).convert("RGB")
        W, H = im.size
        d = ImageDraw.Draw(im)
        # Top-left "American" wing logo -> brushed alloy grey
        d.rectangle([0, 0, int(W * 0.40), int(H * 0.175)], fill=(148, 152, 158))
        # Top-right "Racing" logo -> brushed alloy grey
        d.rectangle([int(W * 0.61), 0, W, int(H * 0.118)], fill=(148, 152, 158))
        # Bottom "B&M" tiny box -> clean grey
        d.rectangle([int(W * 0.255), int(H * 0.945), int(W * 0.400), H], fill=(136, 140, 146))
        # Erase MICKEY THOMPSON / SPORTSMAN tire sidewall text while keeping center rotor & right swatches!
        arr = np.asarray(im, dtype=np.float32)
        yy, xx = np.mgrid[0:H, 0:W]
        rr = np.hypot((xx - W * 0.50) / W, (yy - H * 0.50) / H)
        right_swatch = (xx > W * 0.935) & (yy < H * 0.335)
        top_alloy = (yy < H * 0.178) & ((xx < W * 0.405) | (xx > W * 0.605))
        bot_box = (yy > H * 0.942) & (xx > W * 0.25) & (xx < W * 0.405)
        sidewall = (rr > 0.228) & (~right_swatch) & (~top_alloy) & (~bot_box)
        arr[sidewall] = [26.0, 28.0, 32.0]
        Image.fromarray(arr.astype(np.uint8), "RGB").save(p_wh, "WEBP", quality=88, method=6)
        print(f"  [DEBRAND] {cid}: cleaned {os.path.basename(p_wh)}", flush=True)


def _make_configs(work_dir):
    return {
        "corsa40": {
            "id": "corsa40",
            "name": "Bellini Quaranta V8 (1987)",
            "orig_title": "1987 Ferrari F40",
            "author": "Ddiaz Design",
            "author_url": "https://sketchfab.com/ddiaz-design",
            "viewer_url": "https://sketchfab.com/3d-models/1987-ferrari-f40-80b0cdeb364b4223a006f3be12f16dc4",
            "quelle": "Sketchfab: 1987 Ferrari F40 by Ddiaz Design (80b0cdeb364b4223a006f3be12f16dc4)",
            "lizenz": "CC BY 4.0 (siehe LIZENZ.txt)",
            "license_full": "CC Attribution 4.0 International (CC BY 4.0)",
            "src": os.path.join(work_dir, "corsa40.glb"),
            "target_len": 4.36,
            "paint_rgb": (168, 10, 8),
            "mu": 1.18,
            "haube": {"vor": 0.72, "hoch": 0.96},
            "vr_eye": [0.312, 0.935, -0.040],
            "cockpit_fov": 68,
            "cockpit_neig": 3.5,
            "sw_faktor": 2.9,
            "mirrors": {
                "L": (0.896, 0.788, 0.456, 0.056, 0.036, 18.0, 2.6, 0.0, [0.965, 0.788, 0.420]),
                "R": (-0.896, 0.788, 0.456, 0.056, 0.036, -18.0, 2.6, 0.0, [-0.965, 0.788, 0.420]),
                "M": (0.012, 0.965, 0.186, 0.072, 0.022, -6.0, 2.4, 0.0, [0.0, 1.05, -2.18]),
            },
            "lichter": {
                "front": [[0.65, 0.45, 1.94, 0.13], [-0.65, 0.45, 1.94, 0.13]],
                "rueck": [[0.63, 0.65, -2.13, 0.12], [-0.63, 0.65, -2.13, 0.12]],
                "brems": [[0.54, 0.65, -2.13, 0.14], [-0.54, 0.65, -2.13, 0.14]],
            },
            "physik": {
                "masse": 1250.0, "gefedert": 1150.0, "schwerpunktHoehe": 0.30,
                "a": 1.42, "b": 1.02, "massenVerteilung": 0.72,
                "lenkGrad": 40.0, "bremsVorn": 0.56,
                "cw": 0.34, "cx": 0.34, "stirnflaeche": 1.88,
                "abtrieb": 0.28, "auftriebVorn": 0.14, "auftriebHinten": 0.24,
                "fluegelVorn": 0.08, "fluegelHinten": 0.20,
                "leistungKw": 352.0, "antrieb": "rwd",
                "leerlauf": 1000.0, "begrenzer": 7800.0,
                "feder": {
                    "vorn": {"k": 165000, "druck": 12000, "zug": 18500, "weg": 0.075, "stab": 62000},
                    "hinten": {"k": 185000, "druck": 13200, "zug": 20000, "weg": 0.075, "stab": 52000},
                },
            },
            "steckbrief": {
                "charakter": {
                    "de": "Kompromisslose italienische 80er-Biturbo-Ikone: federleichtes Kevlar-Chassis, rohes Turbo-Ansprechverhalten und sichtbarer V8 unter der Lamellenhaube.",
                    "en": "Uncompromising 1980s Italian twin-turbo supercar icon: featherweight Kevlar tub, explosive boost delivery and a visible V8 under its louvered rear deck.",
                    "es": "Icono superdeportivo italiano biturbo de los 80: chasis ligero de Kevlar, entrega explosiva y V8 visible bajo la tapa trasera ventilada.",
                },
                "motor": {
                    "de": "2,9 l V8 Biturbo (478 PS / 352 kW)",
                    "en": "2.9 L Twin-Turbo V8 (478 hp / 352 kW)",
                    "es": "2,9 L V8 Biturbo (478 CV / 352 kW)",
                },
                "daten": {"hubraum": 2.9, "ps": 478},
            },
        },
        "highland90": {
            "id": "highland90",
            "name": "Caledonia 90 Expedition (1997)",
            "orig_title": "1997 Land Rover Defender 90",
            "author": "Ddiaz Design",
            "author_url": "https://sketchfab.com/ddiaz-design",
            "viewer_url": "https://sketchfab.com/3d-models/1997-land-rover-defender-90-8896fdfcb98542d290c04f198766e61c",
            "quelle": "Sketchfab: 1997 Land Rover Defender 90 by Ddiaz Design (8896fdfcb98542d290c04f198766e61c)",
            "lizenz": "CC BY-NC-SA 4.0 (siehe LIZENZ.txt)",
            "license_full": "CC Attribution-NonCommercial-ShareAlike 4.0 International (CC BY-NC-SA 4.0)",
            "src": os.path.join(work_dir, "highland90.glb"),
            "target_len": 3.89,
            "paint_rgb": (232, 228, 214),
            "mu": 1.05,
            "haube": {"vor": 0.52, "hoch": 1.54},
            "vr_eye": [0.415, 1.602, -0.140],
            "cockpit_fov": 68,
            "cockpit_neig": 4.2,
            "sw_faktor": 3.2,
            "mirrors": {
                "L": (0.866, 1.369, 0.448, 0.048, 0.088, 16.0, 2.8, 0.0, [0.945, 1.369, 0.420]),
                "R": (-0.866, 1.369, 0.448, 0.048, 0.088, -16.0, 2.8, 0.0, [-0.945, 1.369, 0.420]),
                "M": (0.008, 1.667, 0.324, 0.086, 0.025, -5.0, 2.6, 0.0, [0.0, 1.72, -1.96]),
            },
            "lichter": {
                "front": [[0.53, 0.905, 1.81, 0.13], [-0.53, 0.905, 1.81, 0.13]],
                "rueck": [[0.68, 0.80, -1.69, 0.11], [-0.68, 0.80, -1.69, 0.11]],
                "brems": [[0.68, 0.80, -1.69, 0.13], [-0.68, 0.80, -1.69, 0.13]],
            },
            "physik": {
                "masse": 1780.0, "gefedert": 1620.0, "schwerpunktHoehe": 0.62,
                "a": 1.10, "b": 1.22, "massenVerteilung": 0.56,
                "lenkGrad": 44.0, "bremsVorn": 0.60,
                "cw": 0.58, "cx": 0.58, "stirnflaeche": 2.85,
                "abtrieb": 0.02, "auftriebVorn": 0.02, "auftriebHinten": 0.04,
                "fluegelVorn": 0.0, "fluegelHinten": 0.0,
                "leistungKw": 142.0, "antrieb": "awd",
                "leerlauf": 800.0, "begrenzer": 5200.0,
                "feder": {
                    "vorn": {"k": 48000, "druck": 4600, "zug": 6200, "weg": 0.20, "stab": 14000},
                    "hinten": {"k": 54000, "druck": 5000, "zug": 6800, "weg": 0.20, "stab": 11000},
                },
            },
            "steckbrief": {
                "charakter": {
                    "de": "Klassischer 4x4-Expeditions-Geländewagen mit langem Schraubenfederweg, Schnorchel, Außenkäfig und groben Geländereifen für Schotter, Strand und Küstenpisten.",
                    "en": "Classic short-wheelbase 4x4 expedition off-roader with plush long-travel coil springs, snorkel, exterior roll cage and chunky all-terrain rubber.",
                    "es": "Todoterreno clásico 4x4 de expedición con suspensión de largo recorrido, esnórquel, jaula exterior y neumáticos de tacos.",
                },
                "motor": {
                    "de": "4,0 l V8 Expedition 4x4 (193 PS / 142 kW)",
                    "en": "4.0 L V8 Expedition 4x4 (193 hp / 142 kW)",
                    "es": "4,0 L V8 Expedición 4x4 (193 CV / 142 kW)",
                },
                "daten": {"hubraum": 4.0, "ps": 193},
            },
        },
        "charger70": {
            "id": "charger70",
            "name": "Ironblock 70 Blower V8 (1970)",
            "orig_title": "1970 Dodge Charger R/T Fast & Furious",
            "author": "Ddiaz Design",
            "author_url": "https://sketchfab.com/ddiaz-design",
            "viewer_url": "https://sketchfab.com/3d-models/1970-dodge-charger-rt-fast-furious-cb4c12fc416f456188f3048b9a3bc08d",
            "quelle": "Sketchfab: 1970 Dodge Charger R/T Fast & Furious by Ddiaz Design (cb4c12fc416f456188f3048b9a3bc08d)",
            "lizenz": "CC BY-NC-SA 4.0 (siehe LIZENZ.txt)",
            "license_full": "CC Attribution-NonCommercial-ShareAlike 4.0 International (CC BY-NC-SA 4.0)",
            "src": os.path.join(work_dir, "charger70.glb"),
            "target_len": 5.28,
            "paint_rgb": (10, 11, 14),
            "mu": 1.14,
            "haube": {"vor": 0.92, "hoch": 1.24},
            "vr_eye": [0.384, 1.155, 0.095],
            "cockpit_fov": 68,
            "cockpit_neig": 3.4,
            "sw_faktor": 3.0,
            "mirrors": {
                "L": (0.874, 1.020, 0.324, 0.058, 0.040, 16.0, 2.5, 0.0, [0.955, 1.020, 0.295]),
                "M": (0.005, 1.240, 0.452, 0.112, 0.028, -5.0, 2.4, 0.0, [0.0, 1.28, -2.58]),
            },
            "lichter": {
                "front": [[0.60, 0.63, 2.44, 0.14], [-0.60, 0.63, 2.44, 0.14]],
                "rueck": [[0.45, 0.82, -2.45, 0.13], [-0.45, 0.82, -2.45, 0.13]],
                "brems": [[0.45, 0.82, -2.45, 0.15], [-0.45, 0.82, -2.45, 0.15]],
            },
            "physik": {
                "masse": 1680.0, "gefedert": 1560.0, "schwerpunktHoehe": 0.42,
                "a": 1.32, "b": 1.61, "massenVerteilung": 0.66,
                "lenkGrad": 40.0, "bremsVorn": 0.58,
                "cw": 0.44, "cx": 0.44, "stirnflaeche": 2.18,
                "abtrieb": 0.08, "auftriebVorn": 0.04, "auftriebHinten": 0.10,
                "fluegelVorn": 0.0, "fluegelHinten": 0.06,
                "leistungKw": 595.0, "antrieb": "rwd",
                "leerlauf": 850.0, "begrenzer": 6500.0,
                "feder": {
                    "vorn": {"k": 92000, "druck": 7800, "zug": 11800, "weg": 0.11, "stab": 36000},
                    "hinten": {"k": 108000, "druck": 8600, "zug": 13000, "weg": 0.11, "stab": 28000},
                },
            },
            "steckbrief": {
                "charakter": {
                    "de": "Tiefschwarze US-Muscle-Car-Legende mit hoch aufragendem Chrom-Kompressor-Blower, brutalem Big-Block-Drehmoment und Überrollkäfig.",
                    "en": "Sinister gloss-black American muscle icon crowned by a towering chrome hood supercharger blower, earth-shaking V8 torque and full roll cage.",
                    "es": "Icono muscle car americano en negro brillante con compresor cromado sobresaliendo del capó, par brutal V8 y jaula antivuelco.",
                },
                "motor": {
                    "de": "7,0 l V8 Kompressor-Blower (810 PS / 595 kW)",
                    "en": "7.0 L Supercharged V8 Blower (810 hp / 595 kW)",
                    "es": "7,0 L V8 con Compresor (810 CV / 595 kW)",
                },
                "daten": {"hubraum": 7.0, "ps": 810},
            },
        },
    }


def _steering_wheel_pred(cid):
    if cid == "corsa40":
        def pred(nf, c, sz, lo, hi):
            return abs(c.x - 0.312) < 0.085 and 0.60 < c.y < 0.78 and 0.34 < c.z < 0.462 and max(sz) < 0.42
        return pred
    if cid == "highland90":
        def pred(nf, c, sz, lo, hi):
            return abs(c.x - 0.415) < 0.12 and 1.24 < c.y < 1.45 and 0.16 < c.z < 0.285 and max(sz) < 0.46
        return pred
    if cid == "charger70":
        def pred(nf, c, sz, lo, hi):
            return abs(c.x - 0.384) < 0.13 and 0.74 < c.y < 0.975 and 0.46 < c.z < 0.588 and max(sz) < 0.45
        return pred
    return lambda nf, c, sz, lo, hi: False


def _is_interior_source(cid, o):
    nl = o.name.lower()
    ml = _mat_name(o).lower()
    if cid == "corsa40":
        return any(k in nl for k in ("interior_geo", "interiortilling_geo", "seatbelt_geo"))
    if cid == "highland90":
        return "defender:interior_xyz" in nl and "glass_y_mat1" not in ml
    if cid == "charger70":
        return "interior_geo" in nl
    return False


def _drop_or_initial_role(cid, o):
    nm = o.name
    nl = nm.lower()
    mn = _mat_name(o)
    ml = mn.lower()

    if nl.startswith("icosphere") or not mn:
        return None
    if any(k in nl or k in ml for k in ("rim_blur", "ground_ao", "shadow_plane", "internal_ground")):
        return None

    if cid == "corsa40":
        if "badgea_material" in ml or "badge_geo" in nl:
            return None  # strip ALL 3D Ferrari shields / Pininfarina / rear script badges!
        if "windowinside_geo" in nl and "window_material" in ml:
            return None  # drop duplicate inner cabin glass (outer single-layer glas renders double-sided cleanly!)
        if "paint_material" in ml:
            return "karosserie"
        if "window_material" in ml:
            return "split_f40_window"
        if mn == "red_glass":
            return "ruecklicht"
        if mn == "orange_glass":
            return "split_f40_orange"
        if "lighta_material" in ml:
            return "split_light_body"
        return "anbau"

    if cid == "highland90":
        # Drop duplicate cargo bay interior mesh
        if "trunkinterior_xyz_bumperrear_c" in nl:
            return None
        # Drop ALL exterior Land Rover / Defender 90 / Tdi badge meshes (keep interior HVAC/speakers/wheel hub)
        if mn == "Badge_Mat1" and any(k in nl for k in ("grille_xya", "fendersrear", "fendersfront", "bumperrear")):
            return None
        # Drop duplicate Trunk_XY BodyColour/PaintSatinBlack if overlapping Trunk_Z (keep TyreCover!)
        if "trunk_xy" in nl and mn in ("BodyColour_Mat1", "PaintSatinBlack_Y_Mat1"):
            return None
        if mn in ("BodyColour_Mat1", "Roof_Color") and "interior_xyz" not in nl and "trunkinterior" not in nl:
            return "karosserie"
        if mn == "Glass_Y_Mat1":
            return "glas"
        if mn == "HeadlightsGlass_Mat1":
            return "scheinwerferglas"
        if mn == "Headlights_Mat1":
            return "scheinwerfer"
        if mn in ("TaillightsGlass_Mat1", "Taillights_Mat1"):
            return "ruecklicht"
        return "anbau"

    if cid == "charger70":
        if "windowinside_geo" in nl and "window_material" in ml:
            return None  # single-layer crystal-clear cabin glass
        if "paint_material" in ml:
            return "karosserie"
        if "window_material" in ml:
            return "glas"
        if mn == "Glass_light":
            return "split_chg_lightglass"
        if mn == "red_glass":
            return "ruecklicht"
        if mn == "orange_glass":
            return "anbau"
        if "lighta_material" in ml:
            return "split_light_body"
        return "anbau"

    return "anbau"


def _split_special_glass_and_lights(cid, body_objs):
    """Splits combined glass/light meshes cleanly in normalized Blender space (nose -Y, tail +Y)."""
    out = []
    for o in body_objs:
        role = o.get("_cc_role", "anbau")
        if role == "split_light_body":
            parts = _split_mesh_by_fn(o, lambda c: "scheinwerfer" if c.y < 0.0 else "ruecklicht")
            for k, po in parts.items():
                po["_cc_role"] = k
                out.append(po)
        elif role == "split_f40_window":
            # F40 normalized length 4.36m: front headlight covers y < -1.25 (app z > 1.25),
            # rear tiny reverse lamp discs y > 2.02, everything else = crystal-clear cabin + rear Lexan glass!
            def f40_w(c):
                if c.y < -1.25:
                    return "scheinwerferglas"
                if c.y > 2.02:
                    return "ruecklicht"
                return "glas"
            parts = _split_mesh_by_fn(o, f40_w)
            for k, po in parts.items():
                po["_cc_role"] = k
                out.append(po)
        elif role == "split_f40_orange":
            parts = _split_mesh_by_fn(o, lambda c: "anbau" if c.y < 0.0 else "ruecklicht")
            for k, po in parts.items():
                po["_cc_role"] = k
                out.append(po)
        elif role == "split_chg_lightglass":
            # Charger70 Glass_light: front quad headlight lenses y < 0.0, rear tiny plate lens y > 0.0
            parts = _split_mesh_by_fn(o, lambda c: "scheinwerferglas" if c.y < 0.0 else "anbau")
            for k, po in parts.items():
                po["_cc_role"] = k
                out.append(po)
        else:
            out.append(o)
    bpy.context.view_layer.update()
    return out


def _pack_perf_k16(out_dir):
    pj = os.path.join(out_dir, "auto_perf.json")
    pb = os.path.join(out_dir, "auto_perf.bin")
    meta, E, I = bin_kompakt.lesen(pj, pb)
    alt = os.path.getsize(pb)
    meta_k, raw_k = bin_kompakt.packen(meta, E, I)
    with open(pb, "wb") as f:
        f.write(raw_k)
    with open(pj, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_k, f, ensure_ascii=False, indent=1)
    print(f"  PACKED auto_perf.bin k16: {alt/1e3:.1f} KB -> {len(raw_k)/1e3:.1f} KB", flush=True)
    return len(raw_k)


def _measure_lights(body_objs, fl_c, rl_c, hi, fallback_lights):
    front_pts, rear_pts = [], []
    for o in body_objs:
        r = o.get("_cc_role", "")
        if r not in ("scheinwerfer", "scheinwerferglas", "ruecklicht"):
            continue
        _, _, c, _ = _obj_bbox_bl(o)
        if r in ("scheinwerfer", "scheinwerferglas") and c.y < fl_c.y - 0.15:
            front_pts.append(o)
        elif r == "ruecklicht" and c.y > rl_c.y + 0.15:
            rear_pts.append(o)

    lichter = {k: [list(x) for x in v] for k, v in fallback_lights.items()}
    if front_pts:
        flo, fhi = base.mesh_world_bounds(front_pts)
        y_f = flo.y
        z_f = (flo.z + fhi.z) * 0.5
        x_f = max(0.48, min(hi.x - 0.14, max(abs(flo.x), abs(fhi.x)) - 0.12))
        lichter["front"] = [
            [round(x_f, 3), round(z_f, 3), round(-y_f - 0.02, 3), 0.13],
            [round(-x_f, 3), round(z_f, 3), round(-y_f - 0.02, 3), 0.13],
        ]
    if rear_pts:
        rlo, rhi = base.mesh_world_bounds(rear_pts)
        y_r = rhi.y
        z_r = (rlo.z + rhi.z) * 0.5
        x_r = max(0.44, min(hi.x - 0.14, max(abs(rlo.x), abs(rhi.x)) - 0.14))
        lichter["rueck"] = [
            [round(x_r, 3), round(z_r, 3), round(-y_r + 0.02, 3), 0.12],
            [round(-x_r, 3), round(z_r, 3), round(-y_r + 0.02, 3), 0.12],
        ]
        lichter["brems"] = [
            [round(x_r, 3), round(z_r, 3), round(-y_r + 0.02, 3), 0.14],
            [round(-x_r, 3), round(z_r, 3), round(-y_r + 0.02, 3), 0.14],
        ]
    return lichter


def _build_native_cockpit(cid, cfg, out_dir, native_int_objs, native_sw_objs, sw_pivot, sw_axis, sw_tilt, sw_radius, get_tex_fn, hide_names):
    """Packs 100% full-detail native Sketchfab 3D interior + rotating native steering wheel +
    live 24-segment superellipse 3D mirrors into cockpit.bin (k16 compact) + cockpit.json."""
    teile_out, all_E, all_I = [], [], []
    cabin_tris = 0
    wheel_tris = 0

    def push(name, rol, grp, E_p, I_p, rough, tex=None, count_as="cabin"):
        nonlocal cabin_tris, wheel_tris
        if E_p is None or len(I_p) < 3:
            return
        for ch_i, (Ec, Ic) in enumerate(base._split_part_chunks(E_p, I_p)):
            e0 = sum(len(x) for x in all_E)
            i0 = sum(len(x) for x in all_I)
            all_E.append(Ec.astype(np.float32))
            all_I.append(Ic.astype(np.uint16))
            nm = f"{name}_{ch_i}" if ch_i > 0 else name
            entry = {
                "name": nm,
                "rolle": rol,
                "gruppe": grp,
                "ecke0": int(e0),
                "ecken": int(len(Ec)),
                "index0": int(i0),
                "indizes": int(len(Ic)),
                "rough": float(rough),
            }
            if tex:
                entry["tex"] = tex
            teile_out.append(entry)
            if count_as == "wheel":
                wheel_tris += len(Ic) // 3
            else:
                cabin_tris += len(Ic) // 3

    # 1. Native undecimated Sketchfab interior parts (grouped by texture for minimal draw calls!)
    int_by_tex = {}
    for o in native_int_objs:
        mat = o.data.materials[0] if o.data.materials else None
        tx = get_tex_fn(mat, "anbau", o.name)
        E, I = _extract_mesh_triangles_app(o)
        if E is None or len(I) < 3:
            continue
        int_by_tex.setdefault(tx, []).append((E, I))

    for idx, (tx, chunks) in enumerate(sorted(int_by_tex.items())):
        e_l, i_l, v_off = [], [], 0
        for E, I in chunks:
            e_l.append(E)
            i_l.append(I.astype(np.uint32) + v_off)
            v_off += len(E)
        push(
            f"INT_Native_{cid}_{idx}",
            "cockpit",
            "cockpit",
            np.vstack(e_l),
            np.concatenate(i_l),
            0.72,
            tex=f"img/autos/{cid}/{tx}",
            count_as="cabin",
        )

    # 2. Native undecimated Sketchfab steering wheel parts (gruppe='lenkrad')
    sw_by_tex = {}
    for o in native_sw_objs:
        mat = o.data.materials[0] if o.data.materials else None
        tx = get_tex_fn(mat, "anbau", o.name)
        E, I = _extract_mesh_triangles_app(o)
        if E is None or len(I) < 3:
            continue
        sw_by_tex.setdefault(tx, []).append((E, I))

    for idx, (tx, chunks) in enumerate(sorted(sw_by_tex.items())):
        e_l, i_l, v_off = [], [], 0
        for E, I in chunks:
            e_l.append(E)
            i_l.append(I.astype(np.uint32) + v_off)
            v_off += len(E)
        push(
            f"INT_Wheel_{cid}_{idx}",
            "cockpit",
            "lenkrad",
            np.vstack(e_l),
            np.concatenate(i_l),
            0.46,
            tex=f"img/autos/{cid}/{tx}",
            count_as="wheel",
        )

    # 3. Live 24-segment superellipse 3D rear-view mirrors flush inside real mirror housings!
    sp_meta = {}
    for sk, mspec in cfg["mirrors"].items():
        mx, my, mz, rx, ry, yaw_d, p_exp, pitch_d, cam_pos = mspec
        mE, mI = waveA.build_superellipse_mirror(mx, my, mz, rx, ry, yaw_d, sk, p_exp=p_exp, segs=24, pitch_deg=pitch_d)
        push(f"INT_Spiegel_{sk}", f"spiegel_{sk.lower()}", "fest", mE, mI, 0.04, tex=None, count_as="cabin")
        sp_meta[sk] = {"pos": [round(float(v), 3) for v in cam_pos], "yaw": round(float(yaw_d), 1)}

    E_final = np.vstack(all_E).astype(np.float32)
    I_final = np.concatenate(all_I).astype(np.uint16)
    assert np.all(np.isfinite(E_final)), f"{cid}: non-finite cockpit vertices"

    vr_eye = [round(float(x), 4) for x in cfg["vr_eye"]]
    cj_out = {
        "version": 3,
        "style": "native_sketchfab_v220",
        "atlas": waveA.CK_ATLAS,
        "atlas_n": waveA.CK_ATLAS_N,
        "vr_eye": vr_eye,
        "sitz": vr_eye,
        "cockpitFov": int(cfg["cockpit_fov"]),
        "cockpitNeig": round(float(cfg["cockpit_neig"]), 2),
        "cockpitAusblenden": sorted(set(hide_names)),
        "vr_cut": [0, 0, 0, 0],
        "hide_old_interior": True,
        "ecken": int(len(E_final)),
        "indizes": int(len(I_final)),
        "teile": teile_out,
        "lenkrad": {
            "pivot": sw_pivot,
            "tilt_deg": sw_tilt,
            "faktor": float(cfg["sw_faktor"]),
        },
        "lenkradMitte": sw_pivot,
        "lenkradAchse": sw_axis,
        "lenkradRadius": sw_radius,
        "spiegel": sp_meta,
    }

    meta_out, b_out = bin_kompakt.packen(cj_out, E_final, I_final)
    meta_out.pop("schritt", None)
    assert len(b_out) == meta_out["indexAb"] + meta_out["indizes"] * 2

    cb = os.path.join(out_dir, "cockpit.bin")
    cp = os.path.join(out_dir, "cockpit.json")
    with open(cb, "wb") as f:
        f.write(b_out)
    with open(cp, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_out, f, ensure_ascii=False, indent=1)

    # Mirror vr_eye / cockpitFov / cockpitNeig / cockpitAusblenden into auto.json & auto_perf.json
    for jn in ("auto.json", "auto_perf.json"):
        jp_m = os.path.join(out_dir, jn)
        if not os.path.isfile(jp_m):
            continue
        am = json.load(open(jp_m, encoding="utf-8"))
        am["vr_eye"] = vr_eye
        am["cockpitFov"] = cj_out["cockpitFov"]
        am["cockpitNeig"] = cj_out["cockpitNeig"]
        am["cockpitAusblenden"] = cj_out["cockpitAusblenden"]
        with open(jp_m, "w", encoding="utf-8", newline="\n") as f:
            json.dump(am, f, ensure_ascii=False, indent=1)

    print(
        f"  COCKPIT {cid}: cabin={cabin_tris}t | wheel={wheel_tris}t | cockpit.bin={len(b_out)/1024:.1f} KB "
        f"| eye={vr_eye} | pivot={sw_pivot} | tilt={sw_tilt}deg | R={sw_radius}m | hide={len(hide_names)}",
        flush=True,
    )
    return cabin_tris, wheel_tris, len(b_out)


def _render_proof_sheet_from_exported(cid, out_dir, proof_path, samples=32):
    """Renders 2x2 Cycles verification proof sheet directly from the EXPORTED auto.bin + cockpit.bin:
      TL: Hero 3/4 Front-Left   | TR: Hero 3/4 Rear-Right
      BL: Side Profile on Z=0   | BR: Real Driver-Eye Cockpit View (from vr_eye with cockpit.bin active!)
    """
    import vorschau_einheitlich as ve

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    dev = cycles_utils.setup_cycles(scene, samples=samples, use_denoise=True, prefer_gpu=True)
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = -0.15

    # Clean bright daylight automotive studio world (so interior is naturally lit through clear windows!)
    world = bpy.data.worlds.new("ProofWorld")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    rmp = nt.nodes.new("ShaderNodeValToRGB")
    rmp.color_ramp.elements[0].position = 0.0
    rmp.color_ramp.elements[0].color = (0.18, 0.22, 0.28, 1.0)
    rmp.color_ramp.elements[1].position = 0.55
    rmp.color_ramp.elements[1].color = (0.76, 0.84, 0.94, 1.0)
    out_n = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], rmp.inputs["Fac"])
    nt.links.new(rmp.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 1.15
    nt.links.new(bg.outputs["Background"], out_n.inputs["Surface"])

    meta, verts, idx_all = ve.load_model(out_dir)
    cj, ck_verts, ck_idx = bin_kompakt.lesen(os.path.join(out_dir, "cockpit.json"), os.path.join(out_dir, "cockpit.bin"))
    ph = meta["physik"]
    hide_in_ck = set(cj.get("cockpitAusblenden") or [])
    img_cache = {}

    lo_b = np.array([1e9, 1e9, 1e9], dtype=np.float64)
    hi_b = np.array([-1e9, -1e9, -1e9], dtype=np.float64)

    ext_only_objs = []
    ck_only_objs = []

    def track(pos_bl):
        nonlocal lo_b, hi_b
        lo_b = np.minimum(lo_b, pos_bl.min(axis=0))
        hi_b = np.maximum(hi_b, pos_bl.max(axis=0))

    # Build auto.bin body parts
    for i, part in enumerate(meta["teile"]):
        if part.get("gruppe") == "rad":
            continue
        tex_path = os.path.join(out_dir, part["tex"])
        if not os.path.isfile(tex_path):
            continue
        kind = ve.classify_material(part, is_wheel=False, glas_schwarz=False)
        mat = ve.make_material(f"p_{i}_{part['tex']}", tex_path, kind, img_cache)
        # Keep cabin glass crystal clear in Cycles proof too!
        if kind == "glass":
            bsdf = mat.node_tree.nodes.get("Principled BSDF")
            if bsdf:
                bsdf.inputs["Base Color"].default_value = (0.76, 0.84, 0.90, 1.0)
                if "Alpha" in bsdf.inputs:
                    for lk in list(bsdf.inputs["Alpha"].links):
                        mat.node_tree.links.remove(lk)
                    bsdf.inputs["Alpha"].default_value = 0.22
        ext = ve.extract_part_mesh(verts, idx_all, part)
        if ext is None:
            continue
        pos_bl, nrm_bl, uv, faces, fw_flag = ext
        track(pos_bl)
        ob = ve.build_mesh_object(f"auto_{i}_{part['name'][:24]}", pos_bl, nrm_bl, uv, faces, mat, flip_winding=fw_flag)
        if part["name"] in hide_in_ck or part["name"].startswith("INT_"):
            ext_only_objs.append(ob)

    # Build 4 wheels from auto.bin unit wheels
    w_parts = [t for t in meta["teile"] if t.get("gruppe") == "rad"]
    achs = {"vorn": ph["vorderachse"], "hinten": ph["hinterachse"]}
    for seite in (-1.0, 1.0):
        for ax in ("vorn", "hinten"):
            r = ph["reifen"][ax]
            z_ax = achs[ax]
            x_w = seite * r["spur"] * 0.5
            skala = np.array([seite * r["breite"], 2.0 * r["radius"], 2.0 * r["radius"]], dtype=np.float32)
            versatz = np.array([x_w, r["radius"], z_ax], dtype=np.float32)
            nrm_sc = np.array([seite, 1.0, 1.0], dtype=np.float32)
            flip_w = seite < 0.0
            for j, part in enumerate(w_parts):
                if part.get("achse") and part.get("achse") != ax:
                    continue
                tex_path = os.path.join(out_dir, part["tex"])
                if not os.path.isfile(tex_path):
                    continue
                kind = ve.classify_material(part, is_wheel=True, glas_schwarz=False)
                mat = ve.make_material(f"w_{ax}_{int(seite)}_{j}", tex_path, kind, img_cache)
                ext = ve.extract_part_mesh(
                    verts, idx_all, part,
                    pos_vf_transform=lambda p, _s=skala, _v=versatz: p * _s + _v,
                    nrm_scale=nrm_sc,
                    flip_winding=flip_w,
                )
                if ext is None:
                    continue
                pos_bl, nrm_bl, uv, faces, fw_flag = ext
                track(pos_bl)
                ve.build_mesh_object(f"wheel_{ax}_{int(seite)}_{j}", pos_bl, nrm_bl, uv, faces, mat, flip_winding=fw_flag)

    # Build cockpit.bin parts (hidden in exterior shots, shown in cockpit shot!)
    for i, part in enumerate(cj.get("teile", [])):
        tx_rel = part.get("tex") or cj.get("atlas")
        tex_path = os.path.join(REPO, tx_rel) if tx_rel and "/" in tx_rel else os.path.join(out_dir, tx_rel or "")
        rol = part.get("rolle", "cockpit")
        if rol.startswith("spiegel_"):
            mat = bpy.data.materials.new(f"ck_mir_{i}")
            mat.use_nodes = True
            bsdf = mat.node_tree.nodes.get("Principled BSDF")
            bsdf.inputs["Base Color"].default_value = (0.78, 0.84, 0.90, 1.0)
            bsdf.inputs["Metallic"].default_value = 0.95
            bsdf.inputs["Roughness"].default_value = 0.04
        elif os.path.isfile(tex_path):
            mat = ve.make_material(f"ck_{i}", tex_path, "anbau", img_cache)
        else:
            continue
        ext = ve.extract_part_mesh(ck_verts, ck_idx, part)
        if ext is None:
            continue
        pos_bl, nrm_bl, uv, faces, fw_flag = ext
        ob = ve.build_mesh_object(f"ck_{i}_{part['name'][:24]}", pos_bl, nrm_bl, uv, faces, mat, flip_winding=fw_flag)
        ob.hide_render = True
        ck_only_objs.append(ob)

    lo_v = Vector(lo_b.tolist())
    hi_v = Vector(hi_b.tolist())
    c = (lo_v + hi_v) * 0.5
    sz = hi_v - lo_v
    span = max(sz.x, sz.y)

    # Ground plane at exact Z = 0.0 (with grid lines to spot any hovering/clipping immediately!)
    bpy.ops.mesh.primitive_plane_add(size=40.0, location=(c.x, c.y, 0.0))
    floor = bpy.context.active_object
    fm = bpy.data.materials.new("ProofFloor")
    fm.use_nodes = True
    fnt = fm.node_tree
    fb = fnt.nodes.get("Principled BSDF")
    fb.inputs["Base Color"].default_value = (0.26, 0.28, 0.31, 1.0)
    fb.inputs["Roughness"].default_value = 0.48
    floor.data.materials.append(fm)

    # Studio lights (+ soft cabin fill for interior visibility)
    def add_area(name, loc, tgt, energy, sx, sy, col):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.shape = "RECTANGLE"; ld.size = sx; ld.size_y = sy
        ld.energy = energy; ld.color = col
        lo_o = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(lo_o)
        lo_o.location = loc
        ve.look_at(lo_o, tgt)
        return lo_o

    # Remember: vorschau_einheitlich.vf_to_bl maps OmegaSim (+X left, +Y up, +Z front) -> Blender (+X front, +Y left, +Z up)!
    add_area("KeyFL", (c.x + 4.4, c.y + 3.6, c.z + 3.8), c, 1250, 4.5, 2.5, (1.0, 0.97, 0.92))
    add_area("FillFR", (c.x + 3.8, c.y - 4.6, c.z + 2.6), c, 720, 4.5, 2.5, (0.86, 0.92, 1.0))
    add_area("RimRear", (c.x - 4.8, c.y - 2.6, c.z + 3.0), c, 900, 4.5, 2.2, (0.94, 0.97, 1.0))
    add_area("TopSoft", (c.x, c.y, c.z + 4.2), c, 650, 5.0, 2.4, (1.0, 0.99, 0.97))

    # Gentle interior fill light enabled ONLY in the driver-eye cockpit shot so dark dash details read clearly
    pt_d = bpy.data.lights.new("CockpitFill", type="POINT")
    pt_d.energy = 18.0
    pt_d.shadow_soft_size = 0.25
    pt_d.color = (1.0, 0.98, 0.94)
    ck_light = bpy.data.objects.new("CockpitFill", pt_d)
    scene.collection.objects.link(ck_light)
    eye_app = cj["vr_eye"]
    # Convert eye_app (+X left, +Y up, +Z front) -> vf_to_bl (+X front, +Y left, +Z up)
    eye_bl = Vector((eye_app[2], eye_app[0], eye_app[1]))
    ck_light.location = eye_bl + Vector((0.18, -0.22, 0.08))
    ck_light.hide_render = True

    cam_d = bpy.data.cameras.new("Cam")
    cam_d.sensor_width = 36.0
    cam_d.clip_start = 0.04
    cam = bpy.data.objects.new("Cam", cam_d)
    scene.collection.objects.link(cam)
    scene.camera = cam

    def shoot(loc, tgt, lens):
        cam_d.lens = lens
        cam.location = loc
        ve.look_at(cam, tgt)
        scene.render.resolution_x = 640
        scene.render.resolution_y = 360
        scene.render.film_transparent = False
        scene.render.image_settings.file_format = "PNG"
        tp = os.path.join(tempfile.gettempdir(), f"cc_proof_{cid}_{os.getpid()}.png")
        scene.render.filepath = tp
        bpy.ops.render.render(write_still=True)
        im = Image.open(tp).convert("RGB")
        try:
            os.remove(tp)
        except OSError:
            pass
        return im

    # Exterior shots (auto.bin active, cockpit.bin hidden) — framed nose-to-tail with clean studio margin!
    # Note vf_to_bl: +X is FRONT, +Y is LEFT, +Z is UP
    im_fl = shoot((c.x + span * 1.12, c.y + span * 1.04, c.z + sz.z * 0.44), (c.x, c.y, c.z - sz.z * 0.02), 50.0)
    im_rr = shoot((c.x - span * 1.12, c.y - span * 1.04, c.z + sz.z * 0.48), (c.x, c.y, c.z - sz.z * 0.02), 50.0)
    im_side = shoot((c.x, c.y - span * 2.26, lo_v.z + sz.z * 0.42), (c.x, c.y, lo_v.z + sz.z * 0.42), 75.0)

    # Driver-eye cockpit shot (swap to cockpit.bin + hide cockpitAusblenden, exact vr_eye + cockpitNeig + cockpitFov!)
    for ob in ext_only_objs:
        ob.hide_render = True
    for ob in ck_only_objs:
        ob.hide_render = False
    ck_light.hide_render = False
    neig_rad = math.radians(float(cj.get("cockpitNeig", 3.5)))
    fov_v = math.radians(float(cj.get("cockpitFov", 68)))
    # Blender horizontal sensor_width=36mm, 16:9 aspect -> sensor_height=20.25mm
    ck_lens = 20.25 / (2.0 * math.tan(fov_v * 0.5))
    ck_tgt = eye_bl + Vector((20.0, 0.0, -20.0 * math.tan(neig_rad)))
    im_ck = shoot(eye_bl, ck_tgt, ck_lens)

    sheet = Image.new("RGB", (1280, 720), (16, 18, 22))
    sheet.paste(im_fl, (0, 0))
    sheet.paste(im_rr, (640, 0))
    sheet.paste(im_side, (0, 360))
    sheet.paste(im_ck, (640, 360))
    dr = ImageDraw.Draw(sheet)
    f_lbl = _font(18)
    for txt, xy in [
        (f"{cid} | 3/4 FRONT", (12, 10)),
        ("3/4 REAR", (652, 10)),
        ("SIDE PROFILE (Y=0 GROUND)", (12, 370)),
        (f"DRIVER-EYE COCKPIT (vr_eye={eye_app})", (652, 370)),
    ]:
        dr.rectangle([xy[0] - 4, xy[1] - 2, xy[0] + len(txt) * 11 + 8, xy[1] + 24], fill=(12, 14, 18))
        dr.text(xy, txt, font=f_lbl, fill=(242, 246, 252))

    os.makedirs(os.path.dirname(os.path.abspath(proof_path)), exist_ok=True)
    sheet.save(proof_path)
    print(f"  PROOF SAVED ({dev}): {proof_path}", flush=True)


def process_car(cfg, proof_dir, skip_render=False, samples=32):
    cid = cfg["id"]
    out_dir = os.path.join(AUTOS_DIR, cid)
    os.makedirs(out_dir, exist_ok=True)
    # Clean stale textures/bins in target folder before fresh export
    for fn in os.listdir(out_dir):
        if fn.endswith((".webp", ".bin", ".json", ".png", ".txt")):
            try:
                os.remove(os.path.join(out_dir, fn))
            except OSError:
                pass

    bpy.ops.wm.read_factory_settings(use_empty=True)
    print(f"\n==================== IMPORTING {cid} ({cfg['name']}) ====================", flush=True)

    bpy.ops.import_scene.gltf(filepath=cfg["src"])
    bpy.context.view_layer.update()

    all_meshes = [o for o in bpy.data.objects if o.type == "MESH" and len(o.data.polygons) > 0]
    all_meshes = _split_multi_material_objects(all_meshes)
    bpy.context.view_layer.update()

    for o in all_meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    bpy.context.view_layer.update()

    keep = []
    for o in all_meshes:
        role = _drop_or_initial_role(cid, o)
        if role is None:
            o.hide_render = True
            o.hide_viewport = True
            continue
        _, _, _, sz = _obj_bbox_bl(o)
        if sz.x < 1e-6 and sz.y < 1e-6 and sz.z < 1e-6:
            o.hide_render = True
            o.hide_viewport = True
            continue
        o["_cc_role"] = role
        keep.append(o)

    # Normalize to exact real-world length (Blender Z-up: nose -Y, left +X, up +Z)
    lo0, hi0 = base.mesh_world_bounds(keep)
    scale_f = cfg["target_len"] / max(1e-5, hi0.y - lo0.y)
    center_xy = Vector(((lo0.x + hi0.x) * 0.5, (lo0.y + hi0.y) * 0.5, lo0.z))
    norm_m = Matrix.Diagonal((scale_f, scale_f, scale_f, 1.0)) @ Matrix.Translation(-center_xy)
    for o in keep:
        o.matrix_world = norm_m @ o.matrix_world
    bpy.context.view_layer.update()

    # Partition rotating wheels vs body (keeping brake calipers stationary on body!)
    wheel_groups = {"fl": [], "fr": [], "rl": [], "rr": []}
    body_raw = []

    for o in keep:
        mn = _mat_name(o)
        ml = mn.lower()
        nl = o.name.lower()
        is_wheel = False
        if cid == "corsa40" and "wheel1a_3d" in ml:
            is_wheel = True
        elif cid == "highland90" and ("trx_2021_wheel" in ml or "wheelwheel_customisable" in ml):
            is_wheel = True
        elif cid == "charger70" and "wheel1a_3d" in ml:
            is_wheel = True

        if is_wheel:
            _, _, c, _ = _obj_bbox_bl(o)
            q = ("fl" if c.x > 0 else "fr") if c.y < 0 else ("rl" if c.x > 0 else "rr")
            o["_cc_role"] = "rad"
            wheel_groups[q].append(o)
        else:
            body_raw.append(o)

    assert wheel_groups["fl"] and wheel_groups["rl"], f"Missing FL/RL wheels on {cid}"

    # Join fragmented wheel sub-objects per quadrant cleanly (crucial for corsa40's 182/197 parts!)
    for q in ("fl", "fr", "rl", "rr"):
        if not wheel_groups[q]:
            continue
        by_m = {}
        for o in wheel_groups[q]:
            by_m.setdefault(_mat_name(o), []).append(o)
        joined = []
        for mi, (mn, lst) in enumerate(sorted(by_m.items())):
            ml_w = mn.lower()
            if cid == "highland90" and "trx_2021_wheel" in ml_w:
                wname = f"Wheel_{cid}_{q}_Tire"
            elif cid == "highland90" and "wheelwheel" in ml_w:
                wname = f"Wheel_{cid}_{q}_Rim"
            else:
                wname = f"Wheel_{cid}_{q}_{mi}"
            jo = _join_objects(lst, wname)
            jo["_cc_role"] = "rad"
            joined.append(jo)
        wheel_groups[q] = joined

    # Split combined glass / headlight / taillight meshes cleanly
    body_objs = _split_special_glass_and_lights(cid, body_raw)
    render_objs = list(body_objs) + sum(wheel_groups.values(), [])

    def wheel_spec(objs_w):
        wlo, whi = base.mesh_world_bounds(objs_w)
        ctr = (wlo + whi) * 0.5
        diam = max(whi.y - wlo.y, whi.z - wlo.z)
        wid = max(0.14, whi.x - wlo.x)
        return ctr, diam, wid

    fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
    fr_c, _, _ = wheel_spec(wheel_groups["fr"])
    rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
    rr_c, _, _ = wheel_spec(wheel_groups["rr"])
    assert fl_c.y < -0.5 and fl_c.x > 0.45, f"Orientation check failed for {cid}: FL={fl_c}"
    assert rl_c.y > 0.5 and rl_c.x > 0.45, f"Orientation check failed for {cid}: RL={rl_c}"

    # Level gentle rake so front & rear tire bottoms sit flush on Z=0.0
    fl_bot = fl_c.z - fl_d * 0.5
    rl_bot = rl_c.z - rl_d * 0.5
    if abs(fl_bot - rl_bot) > 0.004:
        wb = rl_c.y - fl_c.y
        pitch = math.asin(max(-0.08, min(0.08, (fl_bot - rl_bot) / max(1.0, wb))))
        piv = Vector((0.0, rl_c.y, rl_bot))
        R_lvl = Matrix.Translation(piv) @ Matrix.Rotation(pitch, 4, "X") @ Matrix.Translation(-piv)
        for o in render_objs:
            o.matrix_world = R_lvl @ o.matrix_world
        bpy.context.view_layer.update()
        fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
        fr_c, _, _ = wheel_spec(wheel_groups["fr"])
        rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
        rr_c, _, _ = wheel_spec(wheel_groups["rr"])
        print(f"  Leveled rake {math.degrees(pitch):+.2f} deg -> fl_bot={fl_c.z-fl_d*0.5:.4f}, rl_bot={rl_c.z-rl_d*0.5:.4f}", flush=True)

    # Seat tire bottoms flush at Z=0.0
    min_wbot = min(fl_c.z - fl_d * 0.5, rl_c.z - rl_d * 0.5)
    if abs(min_wbot) > 0.0005:
        dz_w = Matrix.Translation((0.0, 0.0, -min_wbot))
        for o in render_objs:
            o.matrix_world = dz_w @ o.matrix_world
        bpy.context.view_layer.update()
        fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
        fr_c, _, _ = wheel_spec(wheel_groups["fr"])
        rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
        rr_c, _, _ = wheel_spec(wheel_groups["rr"])

    # Texture exporter with clean paint/glass/light overrides
    tex_cache = {}
    paint_tex_name = f"tx_{cid}_paint.webp"

    def get_tex(mat, role, obj_name=""):
        mn = mat.name if mat else ""
        ml = mn.lower()
        if role == "karosserie":
            if paint_tex_name not in tex_cache:
                Image.new("RGB", (512, 512), cfg["paint_rgb"]).save(
                    os.path.join(out_dir, paint_tex_name), "WEBP", quality=92, method=6
                )
                tex_cache[paint_tex_name] = paint_tex_name
            return paint_tex_name
        if role == "scheinwerferglas":
            return _ensure_solid_tex(out_dir, "tx_scheinwerferglas.webp", (234, 240, 248, 64))
        if role == "glas":
            return _ensure_solid_tex(out_dir, "tx_glas_clear.webp", (200, 218, 232, 72))
        if mn == "red_glass":
            return _ensure_solid_tex(out_dir, "tx_red_glass.webp", (204, 18, 22, 240))
        if mn == "orange_glass":
            return _ensure_solid_tex(out_dir, "tx_orange_glass.webp", (228, 112, 14, 240))
        return base.export_material_texture(mat, out_dir, tex_cache)

    # ---- EXTRACT FULL-DETAIL NATIVE SKETCHFAB 3D INTERIOR & STEERING WHEEL BEFORE DECIMATION! ----
    sw_pred = _steering_wheel_pred(cid)
    native_int_objs = []
    native_sw_objs = []
    rim_pts_all = []
    ext_interior_srcs = []
    non_int_body = []

    for o in body_objs:
        if _is_interior_source(cid, o):
            ext_interior_srcs.append(o)
            sw_part, rest_part, rim_pts = _split_islands_predicate(o, sw_pred)
            if sw_part is not None:
                native_sw_objs.append(sw_part)
            if rest_part is not None:
                native_int_objs.append(rest_part)
            if rim_pts and len(rim_pts) > len(rim_pts_all):
                rim_pts_all = rim_pts
        else:
            non_int_body.append(o)

    assert native_sw_objs and rim_pts_all, f"{cid}: Failed to isolate native 3D steering wheel!"
    sw_pivot, sw_axis, sw_tilt, sw_radius = _pca_wheel_axis_and_radius(rim_pts_all)
    print(f"  Isolated native SW ({len(native_sw_objs)} objs, {sum(len(x.data.polygons) for x in native_sw_objs)} polys): pivot={sw_pivot} axis={sw_axis} tilt={sw_tilt}deg R={sw_radius}m", flush=True)

    # For exterior auto.bin, unify painted karosserie panels & Smart-UV-project for crisp PBR AO!
    karo_list = [o for o in non_int_body if o.get("_cc_role") == "karosserie"]
    other_ext = [o for o in non_int_body if o.get("_cc_role") != "karosserie"]
    karo_main = _join_objects(karo_list, f"Body_{cid}_Paint")
    karo_main["_cc_role"] = "karosserie"
    _smart_uv_project_object(karo_main)

    # Group fragmented same-material exterior anbau objects (calipers on corsa40/charger70, trim on highland90)
    if cid in ("corsa40", "charger70"):
        cal_objs = [o for o in other_ext if "calliper" in _mat_name(o).lower()]
        rest_ext = [o for o in other_ext if "calliper" not in _mat_name(o).lower()]
        if cal_objs:
            jcal = _join_objects(cal_objs, f"Ext_{cid}_Caliper")
            jcal["_cc_role"] = "anbau"
            rest_ext.append(jcal)
        if cid == "charger70":
            # Split Coloured_Geo_lodA into high-detail chrome hood blower (z > 0.94, y < -0.25) vs lower trim/underbody!
            new_rest = []
            for o in rest_ext:
                if "coloured" in _mat_name(o).lower() and len(o.data.polygons) > 10000:
                    parts = _split_mesh_by_fn(
                        o,
                        lambda c: "Blower_Chrome" if (c.z > 0.94 and c.y < -0.25) else "Coloured_Rest",
                    )
                    for k, po in parts.items():
                        po.name = f"Ext_charger70_{k}"
                        po["_cc_role"] = "anbau"
                        new_rest.append(po)
                else:
                    new_rest.append(o)
            rest_ext = new_rest
        other_ext = rest_ext
    elif cid == "highland90":
        grouped_ext = []
        by_key = {}
        for o in other_ext:
            r = o.get("_cc_role", "anbau")
            mn = _mat_name(o)
            # Keep DefenderMirror_Mat1 separate so we can hide it cleanly in cockpitAusblenden!
            if mn == "DefenderMirror_Mat1":
                grouped_ext.append(o)
                continue
            by_key.setdefault((r, mn), []).append(o)
        for (r, mn), lst in sorted(by_key.items()):
            safe = re.sub(r"[^A-Za-z0-9_]+", "_", mn)[:30]
            jo = _join_objects(lst, f"Ext_{r}_{safe}")
            jo["_cc_role"] = r
            grouped_ext.append(jo)
        other_ext = grouped_ext

    # Create compact exterior-visible interior parts (named INT_ExtInterior_* so hidden cleanly in cockpit!)
    ext_int_objs = []
    if ext_interior_srcs:
        by_m = {}
        for o in ext_interior_srcs:
            by_m.setdefault(_mat_name(o), []).append(o)
        for idx, (mn, lst) in enumerate(sorted(by_m.items())):
            jo = _join_objects(lst, f"INT_ExtInterior_{cid}_{idx}")
            jo["_cc_role"] = "anbau"
            ext_int_objs.append(jo)

    # ---- EXTERIOR DECIMATION (100% UNDECIMATED karo_main for glass-smooth normals, <= 2.2 MB auto.bin!) ----
    # Note: native_int_objs and native_sw_objs are ALREADY cloned & untouched at 100% full LOD for cockpit.bin!
    if cid == "corsa40":
        # karo_main stays 100% UNDECIMATED (20.8k polys) for mirror-smooth studio body reflections!
        for o in other_ext:
            mn = _mat_name(o).lower()
            n = len(o.data.polygons)
            if "enginea" in mn:
                _decimate_in_place(o, 0.14)  # 34.5k -> ~4.8k visible V8
            elif "coloured" in mn:
                _decimate_in_place(o, 0.22)  # 27.2k -> ~6.0k crisp trim/vents
            elif "calliper" in mn:
                _decimate_in_place(o, 0.30)
            elif "kevlar" in mn or "carbon" in mn:
                _decimate_in_place(o, 0.42)
            elif "lighta" in mn:
                _decimate_in_place(o, 0.45)
            elif n > 2000:
                _decimate_in_place(o, 0.45)
        for o in ext_int_objs:
            _decimate_in_place(o, 0.12 if len(o.data.polygons) > 4000 else 0.40)
        for q in ("fl", "rl"):
            for o in wheel_groups[q]:
                _decimate_in_place(o, 0.68)  # silky round tires & 5-spoke star wheels
    elif cid == "highland90":
        # karo_main stays 100% UNDECIMATED (14.7k polys) + shared single undecimated offroad tire unit wheel!
        for o in other_ext:
            mn = _mat_name(o).lower()
            n = len(o.data.polygons)
            if "brakescolour" in mn:
                _decimate_in_place(o, 0.08)
            elif "paintsatinblack" in mn:
                _decimate_in_place(o, 0.15)
            elif "plasticroughblack" in mn:
                _decimate_in_place(o, 0.21)
            elif "plasticsmoothblack" in mn:
                _decimate_in_place(o, 0.32)
            elif "exhauststeel" in mn:
                _decimate_in_place(o, 0.24)
            elif "screw" in mn:
                _decimate_in_place(o, 0.20)
            elif "chrome" in mn:
                _decimate_in_place(o, 0.40)
            elif "rubber" in mn:
                _decimate_in_place(o, 0.26)
            elif "metaldiamond" in mn:
                _decimate_in_place(o, 0.40)
            elif n > 1200:
                _decimate_in_place(o, 0.38)
        for o in ext_int_objs:
            _decimate_in_place(o, 0.10 if len(o.data.polygons) > 800 else 0.30)
        for o in wheel_groups["fl"]:
            if "tire" in o.name.lower():
                pass  # 100% UNDECIMATED silky-round chunky offroad tire!
            else:
                _decimate_in_place(o, 0.65)  # crisp 5-spoke alloy rim
    elif cid == "charger70":
        # karo_main stays 100% UNDECIMATED (27.7k polys) for mirror-flat 1970 Charger doors & fenders!
        for o in other_ext:
            mn = _mat_name(o).lower()
            nl = o.name.lower()
            n = len(o.data.polygons)
            if "blower_chrome" in nl:
                _decimate_in_place(o, 0.40)  # crisp chrome supercharger blower & intake scoop!
            elif "coloured_rest" in nl or "coloured" in mn:
                _decimate_in_place(o, 0.14)  # bumpers, trim, hidden chassis
            elif "calliper" in mn:
                _decimate_in_place(o, 0.30)
            elif n > 2000:
                _decimate_in_place(o, 0.45)
        for o in ext_int_objs:
            _decimate_in_place(o, 0.10 if len(o.data.polygons) > 4000 else 0.35)
        for q in ("fl", "rl"):
            for o in wheel_groups[q]:
                _decimate_in_place(o, 0.58)  # silky round skinny front & fat rear drag tires!

    bpy.context.view_layer.update()

    final_body_objs = [karo_main] + other_ext + ext_int_objs
    all_render_objs = final_body_objs + wheel_groups["fl"] + wheel_groups["fr"] + wheel_groups["rl"] + wheel_groups["rr"]
    lo, hi = base.mesh_world_bounds(all_render_objs)
    _, khi = base.mesh_world_bounds([karo_main])

    # Export auto.bin & auto_perf.bin (with Blender 5.3 corner_normals preserved!)
    full_parts = []
    perf_parts = []
    body_tris_tot = sum(len(o.data.polygons) for o in final_body_objs)
    shared_wheel = (cid == "highland90")
    wheel_tris_l = sum(len(o.data.polygons) for o in (wheel_groups["fl"] if shared_wheel else (wheel_groups["fl"] + wheel_groups["rl"])))
    target_perf_body = max(12000, 23000 - min(wheel_tris_l, 9000))
    perf_ratio = min(0.68, max(0.22, float(target_perf_body) / max(1.0, body_tris_tot)))

    def append_obj_part(o, grp, role, tex_fn, extra_info, xform_extra=None):
        E, I = _extract_mesh_triangles_app(o, xform_extra=xform_extra)
        if E is None or len(I) < 3:
            return
        if cid == "corsa40" and role == "karosserie":
            E = _flatten_corsa40_wing_emboss(E)
        info = {"name": o.name[:48], "rolle": role, "gruppe": grp, "tex": tex_fn}
        info.update(extra_info)
        full_parts.append((info, E, I))
        if role in ("glas", "scheinwerferglas", "scheinwerfer", "ruecklicht") or len(o.data.polygons) < 350 or (grp == "rad" and len(o.data.polygons) < 6000):
            perf_parts.append((info, E, I))
        else:
            r_use = 0.55 if grp == "rad" else perf_ratio
            dec = base._decimate_copy(o, r_use)
            Ed, Id = _extract_mesh_triangles_app(dec, xform_extra=xform_extra)
            bpy.data.objects.remove(dec, do_unlink=True)
            if Ed is not None and len(Id) >= 3:
                if cid == "corsa40" and role == "karosserie":
                    Ed = _flatten_corsa40_wing_emboss(Ed)
                perf_parts.append((info, Ed, Id))
            else:
                perf_parts.append((info, E, I))

    for o in final_body_objs:
        mat = o.data.materials[0] if o.data.materials else None
        role = o.get("_cc_role", "anbau")
        tex_fn = get_tex(mat, role, o.name)
        append_obj_part(o, "auto", role, tex_fn, {})

    if shared_wheel:
        ux = Matrix.Diagonal((1.0 / fl_w, 1.0 / fl_d, 1.0 / fl_d, 1.0)) @ Matrix.Translation(-fl_c)
        for o in wheel_groups["fl"]:
            mat = o.data.materials[0] if o.data.materials else None
            tex_fn = get_tex(mat, "rad", o.name)
            append_obj_part(o, "rad", "rad", tex_fn, {}, xform_extra=ux)
    else:
        for achse, wlist, ctr, diam, wid in (
            ("vorn", wheel_groups["fl"], fl_c, fl_d, fl_w),
            ("hinten", wheel_groups["rl"], rl_c, rl_d, rl_w),
        ):
            ux = Matrix.Diagonal((1.0 / wid, 1.0 / diam, 1.0 / diam, 1.0)) @ Matrix.Translation(-ctr)
            for o in wlist:
                mat = o.data.materials[0] if o.data.materials else None
                tex_fn = get_tex(mat, "rad", o.name)
                append_obj_part(o, "rad", "rad", tex_fn, {"achse": achse}, xform_extra=ux)

    # Also ensure all native cockpit textures are exported BEFORE debranding pass!
    for o in native_int_objs + native_sw_objs:
        mat = o.data.materials[0] if o.data.materials else None
        get_tex(mat, "anbau", o.name)

    # Apply 100% trademark-free texture debranding!
    _debrand_textures(cid, out_dir)

    # Compute exact vehicle physics dimensions
    v_achse = -fl_c.y
    h_achse = -rl_c.y
    laenge = float(hi.y - lo.y)
    breite = float(hi.x - lo.x)
    hoehe = float(khi.z - max(0.0, lo.z))
    radstand = float(v_achse - h_achse)
    spur_v = float(abs(fl_c.x) + abs(fr_c.x))
    spur_h = float(abs(rl_c.x) + abs(rr_c.x))

    lichter = _measure_lights(final_body_objs, fl_c, rl_c, hi, cfg["lichter"])
    phys = dict(cfg["physik"])
    phys["radstand"] = round(radstand, 4)
    phys["vorderachse"] = round(v_achse, 4)
    phys["hinterachse"] = round(h_achse, 4)
    phys["laenge"] = round(laenge, 4)
    phys["breite"] = round(breite, 4)
    phys["hoehe"] = round(hoehe, 4)
    # bodenfreiheit=0.0 because body vertices are ALREADY at exact real-world ground height (tires at Y=0.0)!
    phys["reifen"] = {
        "vorn": {"radius": round(fl_d * 0.5, 4), "breite": round(fl_w, 4), "spur": round(spur_v, 4), "bodenfreiheit": 0.0, "mu": cfg["mu"]},
        "hinten": {"radius": round(rl_d * 0.5, 4), "breite": round(rl_w, 4), "spur": round(spur_h, 4), "bodenfreiheit": 0.0, "mu": cfg["mu"]},
    }

    base._make_shadow_png(out_dir, breite, laenge)
    meta_base = {
        "name": cfg["name"],
        "kennung": cid,
        "quelle": cfg["quelle"],
        "lizenz": cfg["lizenz"],
        "koordinaten": "m; +x links, +y oben, +z vorn",
        "schatten": "shadow.png",
        "glas": {"alpha": 0.24, "tint": [0.76, 0.84, 0.90], "glanz": 0.94},
        "lichter": lichter,
        "haube": dict(cfg["haube"]),
        "physik": phys,
        "steckbrief": cfg["steckbrief"],
    }

    nv, nt, np_cnt = base._write_bin_and_json(out_dir, "auto.bin", "auto.json", full_parts, meta_base, is_perf=False)
    pv, pt, pp_cnt = base._write_bin_and_json(out_dir, "auto_perf.bin", "auto_perf.json", perf_parts, meta_base, is_perf=True)
    perf_bytes = _pack_perf_k16(out_dir)
    auto_bytes = os.path.getsize(os.path.join(out_dir, "auto.bin"))

    # Build 100% full-LOD native Sketchfab 6-DOF VR cockpit!
    hide_names = [o.name[:48] for o in ext_int_objs]
    for o in other_ext:
        if _mat_name(o) == "DefenderMirror_Mat1":
            hide_names.append(o.name[:48])
    c_tris, w_tris, ck_bytes = _build_native_cockpit(
        cid, cfg, out_dir, native_int_objs, native_sw_objs,
        sw_pivot, sw_axis, sw_tilt, sw_radius, get_tex, hide_names
    )

    # Complete attribution LIZENZ.txt
    with open(os.path.join(out_dir, "LIZENZ.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write(
            f"{cfg['name']} ({cid})\n"
            f"Original-Modell: {cfg['orig_title']}\n"
            f"Autor: {cfg['author']} ({cfg['author_url']})\n"
            f"Sketchfab-URL: {cfg['viewer_url']}\n"
            f"Lizenz: {cfg['license_full']}\n"
            f"Bearbeitung: Markenfrei entbrandet, normalisiert auf OmegaSim-Koordinaten (+X links, +Y oben, +Z vorn),\n"
            f"  Radeinheiten & natives 6-DOF-Cockpit extrahiert mit tools/import_costa_corsa_cars.py.\n"
        )

    # Verify ZERO legacy rolle='licht', clean up any orphan textures, and enforce ALL strict file budgets!
    aj_chk = json.load(open(os.path.join(out_dir, "auto.json"), encoding="utf-8"))
    pj_chk = json.load(open(os.path.join(out_dir, "auto_perf.json"), encoding="utf-8"))
    cj_chk = json.load(open(os.path.join(out_dir, "cockpit.json"), encoding="utf-8"))
    roles_used = sorted({t.get("rolle") for t in aj_chk["teile"]})
    assert "licht" not in roles_used, f"{cid}: legacy rolle='licht' found!"

    ref_tex = set()
    for d_j in (aj_chk, pj_chk, cj_chk):
        for t in d_j.get("teile", []):
            tx = t.get("tex")
            if tx:
                ref_tex.add(os.path.basename(tx))
    for fn in list(os.listdir(out_dir)):
        if fn.startswith("tx_") and fn.endswith(".webp") and fn not in ref_tex:
            try:
                os.remove(os.path.join(out_dir, fn))
                print(f"  CLEANUP orphan tex: {fn}", flush=True)
            except OSError:
                pass

    for fn in os.listdir(out_dir):
        if fn.endswith(".webp"):
            with Image.open(os.path.join(out_dir, fn)) as im_chk:
                assert max(im_chk.size) <= 1024, f"{cid}: {fn} exceeds 1024px ({im_chk.size})"

    print(
        f"  SUMMARY {cid}: auto.bin={auto_bytes/1e6:.2f} MB ({nv}v/{nt}t/{np_cnt}p) | "
        f"auto_perf.bin={perf_bytes/1e3:.1f} KB ({pv}v/{pt}t) | "
        f"cockpit.bin={ck_bytes/1e3:.1f} KB ({c_tris}t+{w_tris}t) | "
        f"L={laenge:.3f}m W={breite:.3f}m H={hoehe:.3f}m WB={radstand:.3f}m | roles={roles_used}",
        flush=True,
    )
    assert auto_bytes <= 2_200_000, f"{cid}: auto.bin {auto_bytes/1e6:.2f} MB exceeds 2.20 MB budget!"
    assert perf_bytes <= 900_000, f"{cid}: auto_perf.bin {perf_bytes/1e3:.1f} KB exceeds 900 KB budget!"
    assert ck_bytes <= 900_000, f"{cid}: cockpit.bin {ck_bytes/1e3:.1f} KB exceeds 900 KB budget!"

    if not skip_render and proof_dir:
        proof_p = os.path.join(proof_dir, f"proof_{cid}.png")
        _render_proof_sheet_from_exported(cid, out_dir, proof_p, samples=samples)


def main():
    args = parse_args()
    cfgs = _make_configs(args.work)
    keys = [k.strip() for k in args.only.split(",") if k.strip()]
    for k in keys:
        if k not in cfgs:
            raise SystemExit(f"Unknown car key: {k}")
        process_car(cfgs[k], args.proof_dir, skip_render=args.skip_render, samples=args.samples)
    print("IMPORT_COSTA_CORSA_CARS_DONE", flush=True)


if __name__ == "__main__":
    main()
