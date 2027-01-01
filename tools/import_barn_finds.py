#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim — Barn-Find Legends Blender 5.3 Importer & Filmreferenz PBR Artist.

Imports ALL 5 verified CC BY / CC BY-SA Barn-Find Legends into brand-free folders
under img/autos/<id>/:
  1. boxer_950    — Boxer 950 Gruppe-B (1986)     [Alexios_Apokaukos, CC BY-SA 4.0]
  2. mercora_300  — Mercora 300 Flügeltürer (1955)[Lexyc16, CC BY 4.0]
  3. kurogane_280 — Kurogane Z280 (1975)          [TinoD2 / Martin Trafas, CC BY 4.0]
  4. archer_64    — Archer DB Klassik (1964)      [oggphish3d, CC BY 4.0]
  5. torero_85    — Torero 85 Keil (1985)         [Denko45, CC BY 4.0]

Run via Blender 5.3:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background \
    --python tools/import_barn_finds.py -- \
    [--only boxer_950,mercora_300,kurogane_280,archer_64,torero_85] [--samples 32]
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
import bake_car_pbr_v2112 as pbr_baker
import vr_cockpit_waveA_gt3 as waveA
import vr_cockpit_waveB_classics as waveB

base.MAX_TEX = 1024
AUTOS_DIR = os.path.join(REPO, "img", "autos")

DEFAULT_WORK = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e\scratch\skfb_dl"
)
DEFAULT_PROOF = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e\scratch\barn_proof"
)


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", default=DEFAULT_WORK)
    ap.add_argument("--proof-dir", default=DEFAULT_PROOF)
    ap.add_argument("--only", default="boxer_950,mercora_300,kurogane_280,archer_64,torero_85")
    ap.add_argument("--skip-render", action="store_true")
    ap.add_argument("--samples", type=int, default=32)
    return ap.parse_args(argv)


# ==============================================================================
# Core Geometry, Coordinate & Texture Helpers
# ==============================================================================
def _mat_name(obj):
    if obj.data.materials and obj.data.materials[0]:
        return obj.data.materials[0].name
    return ""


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


def _bl_to_app(v):
    """Blender Z-up (nose -Y, left +X, up +Z) -> OmegaSim (+X left, +Y up, +Z front)."""
    return Vector((v.x, v.z, -v.y))


def _app_to_bl(v):
    """OmegaSim (+X left, +Y up, +Z front) -> Blender Z-up (nose -Y, left +X, up +Z)."""
    return Vector((v[0], -v[2], v[1]))


def _exact_vbounds_bl(objs):
    """Exact world vertex bounds in Blender Z-up (immune to rotated bound_box inflation)."""
    lo = np.array([1e9, 1e9, 1e9], dtype=np.float64)
    hi = np.array([-1e9, -1e9, -1e9], dtype=np.float64)
    found = False
    for o in objs:
        if o is None or o.type != "MESH" or len(o.data.vertices) == 0:
            continue
        n = len(o.data.vertices)
        co = np.empty(n * 3, dtype=np.float32)
        o.data.vertices.foreach_get("co", co)
        co = co.reshape(n, 3).astype(np.float64)
        M = np.array(o.matrix_world, dtype=np.float64)
        wp = co @ M[:3, :3].T + M[:3, 3]
        lo = np.minimum(lo, wp.min(axis=0))
        hi = np.maximum(hi, wp.max(axis=0))
        found = True
    if not found:
        return Vector((0, 0, 0)), Vector((0, 0, 0))
    return Vector(lo.tolist()), Vector(hi.tolist())


def _obj_vbbox_bl(o):
    lo, hi = _exact_vbounds_bl([o])
    return lo, hi, (lo + hi) * 0.5, hi - lo


def _ensure_solid_tex(out_dir, fname, rgba, sz=64):
    p = os.path.join(out_dir, fname)
    mode = "RGBA" if len(rgba) == 4 and rgba[3] < 255 else "RGB"
    col = rgba if mode == "RGBA" else rgba[:3]
    Image.new(mode, (sz, sz), col).save(p, "WEBP", quality=92, method=6)
    return fname


def _make_plate_tex(out_dir, fname, plate_text, dark_style=False):
    """Generates a crisp brand-free OmegaSim classic license plate texture."""
    p = os.path.join(out_dir, fname)
    if dark_style:
        # Classic 1960s British silver-on-black pressed aluminum plate
        pl = Image.new("RGB", (512, 160), (22, 24, 28))
        dp = ImageDraw.Draw(pl)
        dp.rectangle([6, 6, 505, 153], outline=(196, 200, 208), width=6)
        fg = (224, 228, 234)
        f_big = _font(96)
        bb = dp.textbbox((0, 0), plate_text, font=f_big)
        tw, th = bb[2] - bb[0], bb[3] - bb[1]
        dp.text(((512 - tw) // 2 - bb[0], (160 - th) // 2 - bb[1]), plate_text, font=f_big, fill=fg)
    else:
        # Classic European white/cream metal plate with subtle cobalt strip
        pl = Image.new("RGB", (512, 160), (236, 236, 230))
        dp = ImageDraw.Draw(pl)
        dp.rectangle([6, 6, 505, 153], outline=(24, 28, 34), width=6)
        dp.rectangle([10, 10, 56, 149], fill=(28, 66, 148))
        f_big = _font(92)
        bb = dp.textbbox((0, 0), plate_text, font=f_big)
        tw, th = bb[2] - bb[0], bb[3] - bb[1]
        tx = 64 + (438 - tw) // 2 - bb[0]
        ty = (160 - th) // 2 - bb[1]
        dp.text((tx, ty), plate_text, font=f_big, fill=(20, 22, 26))
    pl.save(p, "WEBP", quality=92, method=6)
    return fname


def _make_plate_mesh_app(center_app, width, height, facing_front=True, pitch_deg=0.0):
    """Builds a sleek beveled 3D license plate quad with backing in OmegaSim coords."""
    cx, cy, cz = center_app
    hw, hh = width * 0.5, height * 0.5
    d = 0.005
    sgn = 1.0 if facing_front else -1.0
    pitch = math.radians(pitch_deg)
    R = Matrix.Rotation(pitch, 4, "X")
    T = Matrix.Translation(Vector((cx, cy, cz))) @ R

    # Front/visible face with exact [0..1] UVs (OmegaSim V=0 top, V=1 bottom!)
    # When facing_front (+Z), viewer looks at -Z so +X is viewer's LEFT -> U=0 at +X, U=1 at -X!
    # When facing_rear (-Z), viewer looks at +Z so -X is viewer's LEFT -> U=0 at -X, U=1 at +X!
    z_f = sgn * d * 0.5
    z_b = -sgn * d * 0.5
    n_f = (R.to_3x3() @ Vector((0.0, 0.0, sgn))).normalized()

    if facing_front:
        # Standing in front of car looking toward -Z: -X (car right) is viewer LEFT (U=0), +X (car left) is viewer RIGHT (U=1)!
        corners_f = [
            (Vector((+hw, +hh, z_f)), (1.0, 0.0)),
            (Vector((-hw, +hh, z_f)), (0.0, 0.0)),
            (Vector((-hw, -hh, z_f)), (0.0, 1.0)),
            (Vector((+hw, -hh, z_f)), (1.0, 1.0)),
        ]
        tris = [(0, 1, 2), (0, 2, 3)]
    else:
        # Standing behind car looking toward +Z: +X (car left) is viewer LEFT (U=0), -X (car right) is viewer RIGHT (U=1)!
        corners_f = [
            (Vector((-hw, +hh, z_f)), (1.0, 0.0)),
            (Vector((+hw, +hh, z_f)), (0.0, 0.0)),
            (Vector((+hw, -hh, z_f)), (0.0, 1.0)),
            (Vector((-hw, -hh, z_f)), (1.0, 1.0)),
        ]
        tris = [(0, 1, 2), (0, 2, 3)]

    verts = []
    inds = []
    for p_loc, (u, v) in corners_f:
        pw = T @ p_loc
        verts.append([pw.x, pw.y, pw.z, n_f.x, n_f.y, n_f.z, u, v])
    for a, b, c in tris:
        inds.extend([a, b, c])

    # Thin dark border rim around edges (sampled from plate border pixel u=0.02, v=0.02)
    b_off = len(verts)
    for k in range(4):
        p0 = corners_f[k][0]
        p1 = corners_f[(k + 1) % 4][0]
        q0 = Vector((p0.x, p0.y, z_b))
        q1 = Vector((p1.x, p1.y, z_b))
        edge_n = (R.to_3x3() @ (p1 - p0).cross(Vector((0, 0, sgn)))).normalized()
        bi = len(verts)
        for pt in (p0, p1, q1, q0):
            pw = T @ pt
            verts.append([pw.x, pw.y, pw.z, edge_n.x, edge_n.y, edge_n.z, 0.015, 0.015])
        inds.extend([bi, bi + 1, bi + 2, bi, bi + 2, bi + 3])

    return np.asarray(verts, dtype=np.float32), np.asarray(inds, dtype=np.uint16)


def _decimate_in_place(obj, ratio):
    ratio = max(0.02, min(1.0, float(ratio)))
    if ratio >= 0.99 or len(obj.data.polygons) < 120:
        return
    mod = obj.modifiers.new("DecBF", "DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


def _join_objects(objs, new_name):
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
            me_q = bpy.data.meshes.new(f"{obj.name[:30]}_{k}")
            bm_q.to_mesh(me_q)
            if mat:
                me_q.materials.append(mat)
            ob_q = bpy.data.objects.new(f"{obj.name[:30]}_{k}", me_q)
            bpy.context.collection.objects.link(ob_q)
            ob_q.matrix_world = Matrix.Identity(4)
            out[k] = ob_q
        bm_q.free()
    bm_src.free()
    obj.hide_render = True
    obj.hide_viewport = True
    return out


def _split_islands_predicate(obj, island_pred, suffix_m="match", suffix_r="rest"):
    """Splits a mesh into (matched_obj, remainder_obj, largest_matched_pts_app) based on
    connected-component island_pred(n_faces, ctr_app, sz_app, lo_app, hi_app) -> bool."""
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
        me_q = bpy.data.meshes.new(f"{obj.name[:30]}_{suffix}")
        bm_q.to_mesh(me_q)
        if mat:
            me_q.materials.append(mat)
        ob_q = bpy.data.objects.new(f"{obj.name[:30]}_{suffix}", me_q)
        bpy.context.collection.objects.link(ob_q)
        ob_q.matrix_world = Matrix.Identity(4)
        bm_q.free()
        return ob_q

    ob_m = _build_sub(matched_faces, suffix_m)
    ob_r = _build_sub(rem_faces, suffix_r)
    bm_src.free()
    return ob_m, ob_r, largest_matched_pts


def _strip_islands_in_place(obj, drop_pred, label=""):
    """Removes connected-component islands matching drop_pred(nf, ctr_app, sz_app, lo_app, hi_app)."""
    dropped, kept, _ = _split_islands_predicate(obj, drop_pred, suffix_m="drop", suffix_r="clean")
    n_drop = len(dropped.data.polygons) if dropped else 0
    if dropped:
        bpy.data.objects.remove(dropped, do_unlink=True)
    if kept is None:
        return obj
    if n_drop > 0:
        print(f"  [STRIP] {label or obj.name}: removed {n_drop} badge/unwanted polys", flush=True)
        # Keep role property
        if "_bf_role" in obj:
            kept["_bf_role"] = obj["_bf_role"]
        if "_bf_tex_key" in obj:
            kept["_bf_tex_key"] = obj["_bf_tex_key"]
        old_name = obj.name
        obj.hide_render = True
        obj.hide_viewport = True
        kept.name = old_name + "_cln"
        return kept
    bpy.data.objects.remove(kept, do_unlink=True)
    return obj


def _pca_wheel_axis_and_radius(pts_app):
    arr = np.array([[p.x, p.y, p.z] for p in pts_app], dtype=np.float64)
    lo = arr.min(axis=0)
    hi = arr.max(axis=0)
    pivot = 0.5 * (lo + hi)
    centered = arr - pivot
    cov = np.cov(centered.T)
    _, eigvecs = np.linalg.eigh(cov)
    axis = eigvecs[:, 0]
    axis = axis / max(1e-9, np.linalg.norm(axis))
    if axis[2] > 0:
        axis = -axis
    tilt_deg = math.degrees(math.atan2(axis[1], max(1e-6, math.hypot(axis[0], axis[2]))))
    tilt_deg = max(6.0, min(40.0, tilt_deg))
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
    """Blender 5.3 corner-normal-preserving triangle extractor -> OmegaSim (+X left, +Y up, +Z front)."""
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


def _smart_uv_project_object(obj):
    """Smart-UV-projects a unified karosserie paint mesh into [0.01..0.99] via temporary copy
    so the original mesh keeps 100% of its factory glTF custom split normals!"""
    tmp_me = obj.data.copy()
    tmp = bpy.data.objects.new("_bf_uv_tmp", tmp_me)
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
    assert len(src_uv) == len(dst_uv)
    coords = np.empty(len(src_uv) * 2, dtype=np.float32)
    src_uv.foreach_get("uv", coords)
    dst_uv.foreach_set("uv", coords)

    bpy.data.objects.remove(tmp, do_unlink=True)
    bpy.data.meshes.remove(tmp_me)


def _export_brandfree_tex(cid, mat, out_dir, tex_cache, mat_idx_counter):
    """Exports material texture with a 100% brand-free tx_<cid>_m<N>.webp filename."""
    if mat is None:
        return _ensure_solid_tex(out_dir, f"tx_{cid}_default.webp", (150, 152, 158))
    if mat.name in tex_cache:
        return tex_cache[mat.name]
    idx = mat_idx_counter[0]
    mat_idx_counter[0] += 1
    fname = f"tx_{cid}_m{idx:02d}.webp"
    base_col = (0.72, 0.72, 0.72, 1.0)
    src_img = None
    if mat.use_nodes and mat.node_tree:
        bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf is not None:
            bc = bsdf.inputs["Base Color"]
            base_col = tuple(bc.default_value)
            if bc.is_linked:
                src_node = bc.links[0].from_node
                for _ in range(4):
                    if src_node.type == "TEX_IMAGE" and src_node.image is not None:
                        src_img = src_node.image
                        break
                    if src_node.inputs:
                        nxt = next(
                            (
                                inp.links[0].from_node
                                for inp in src_node.inputs
                                if inp.is_linked and inp.links[0].from_node.type in ("TEX_IMAGE", "MIX", "VALTORGB")
                            ),
                            None,
                        )
                        if nxt is None:
                            break
                        src_node = nxt
                    else:
                        break
    if src_img is not None:
        try:
            pil = None
            if src_img.packed_file and src_img.packed_file.data:
                pil = Image.open(io.BytesIO(bytes(src_img.packed_file.data)))
            elif src_img.filepath:
                fp = bpy.path.abspath(src_img.filepath)
                if os.path.isfile(fp):
                    pil = Image.open(fp)
            if pil is not None:
                has_a = pil.mode in ("RGBA", "LA") and pil.convert("RGBA").getextrema()[3][0] < 250
                pil = pil.convert("RGBA" if has_a else "RGB")
                if max(pil.size) > base.MAX_TEX:
                    pil.thumbnail((base.MAX_TEX, base.MAX_TEX), Image.Resampling.LANCZOS)
                out_p = os.path.join(out_dir, fname)
                if has_a:
                    pil.save(out_p, "WEBP", quality=86, alpha_quality=88, method=5)
                else:
                    pil.save(out_p, "WEBP", quality=86, method=5)
                tex_cache[mat.name] = fname
                return fname
        except Exception as exc:
            print(f"  WARN tex export {mat.name}: {exc}", flush=True)

    def lin2s(c):
        c = max(0.0, min(1.0, float(c)))
        return 12.92 * c if c <= 0.0031308 else 1.055 * (c ** (1.0 / 2.4)) - 0.055

    srgb = (
        int(round(lin2s(base_col[0]) * 255)),
        int(round(lin2s(base_col[1]) * 255)),
        int(round(lin2s(base_col[2]) * 255)),
    )
    fn = _ensure_solid_tex(out_dir, fname, srgb)
    tex_cache[mat.name] = fn
    return fn


def _straighten_wheel_group_bl(objs):
    """Straightens a wheel quadrant (rim + tire) around its own center so its axle lies
    strictly along Blender +X (zero baked-in steering yaw and zero camber wobble!)."""
    if not objs:
        return
    # Compute PCA axle on the rim/tire combined points
    pts_all = []
    for o in objs:
        me = o.data
        co = np.empty(len(me.vertices) * 3, dtype=np.float32)
        me.vertices.foreach_get("co", co)
        M = np.array(o.matrix_world, dtype=np.float64)
        wp = co.reshape(-1, 3).astype(np.float64) @ M[:3, :3].T + M[:3, 3]
        pts_all.append(wp)
    wp_all = np.vstack(pts_all)
    ctr = wp_all.mean(axis=0)
    cov = np.cov((wp_all - ctr).T)
    _, evec = np.linalg.eigh(cov)
    ax = evec[:, 0]
    if ax[0] < 0:
        ax = -ax
    ax_v = Vector(ax.tolist()).normalized()
    target = Vector((1.0, 0.0, 0.0))
    angle = ax_v.angle(target)
    if angle > math.radians(0.4):
        rot_q = ax_v.rotation_difference(target)
        piv = Vector(ctr.tolist())
        R = Matrix.Translation(piv) @ rot_q.to_matrix().to_4x4() @ Matrix.Translation(-piv)
        for o in objs:
            o.matrix_world = R @ o.matrix_world
        bpy.context.view_layer.update()
        print(f"  [WHEEL-ALIGN] straightened axle by {math.degrees(angle):.2f} deg -> +X", flush=True)


# ==============================================================================
# Pixel-Verified 100% Trademark-Free Texture Debranding
# ==============================================================================
def _debrand_textures(cid, out_dir, mat_tex_map):
    """Debrands EVERY exported texture containing real logos, tire brands, or emblems."""
    def get_p(mat_substr):
        for mn, fn in mat_tex_map.items():
            if mat_substr.lower() in mn.lower():
                p = os.path.join(out_dir, fn)
                if os.path.isfile(p):
                    return p, fn
        return None, None

    if cid == "boxer_950":
        # 1. Tire sidewall (mat 'Tyre' -> Image_18): wipe PIRELLI / P ZERO / 245/40 ZR17 cleanly!
        p, fn = get_p("tyre")
        if p:
            im = Image.open(p).convert("RGB")
            arr = np.asarray(im, dtype=np.float32)
            H, W = arr.shape[:2]
            yy, xx = np.mgrid[0:H, 0:W]
            rr = np.hypot((xx - W * 0.5) / W, (yy - H * 0.5) / H)
            # Keep central square tread block (x in [0.24..0.76], y in [0.22..0.78]), wipe outer sidewall!
            tread = (xx > W * 0.235) & (xx < W * 0.765) & (yy > H * 0.215) & (yy < H * 0.785)
            sidewall = (~tread) & (rr > 0.26)
            arr[sidewall] = [32.0, 33.0, 36.0]
            # Subtle realistic concentric sidewall groove rings (100% brand-free)
            ring1 = (rr > 0.410) & (rr < 0.416) & (~tread)
            ring2 = (rr > 0.455) & (rr < 0.461) & (~tread)
            arr[ring1 | ring2] = [24.0, 25.0, 28.0]
            Image.fromarray(arr.astype(np.uint8), "RGB").save(p, "WEBP", quality=88, method=6)
            print(f"  [DEBRAND] {cid}: wiped tire sidewall logos on {fn}", flush=True)

        # 2. Inner rim (mat 'inner_rim' -> Image_20): wipe Porsche crest in bottom-right [0.58..0.98, 0.58..0.98]
        p, fn = get_p("inner_rim")
        if p:
            im = Image.open(p).convert("RGB")
            W, H = im.size
            d = ImageDraw.Draw(im)
            d.rectangle([int(W * 0.60), int(H * 0.60), int(W * 0.96), int(H * 0.96)], fill=(66, 68, 72))
            # Subtle clean metallic center cap ring (ZERO crest!)
            cx, cy = int(W * 0.785), int(H * 0.785)
            r = int(W * 0.155)
            d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(72, 74, 78), outline=(28, 30, 34), width=4)
            im.save(p, "WEBP", quality=88, method=6)
            print(f"  [DEBRAND] {cid}: wiped rim crest on {fn}", flush=True)

        # 3. Light glass / rear reflector bar / headlight lens (mat 'headlights' & 'lightgalsss' -> Image_33)
        for key in ("headlights", "lightgalsss"):
            p, fn = get_p(key)
            if p:
                im = Image.open(p).convert("RGB")
                arr = np.asarray(im, dtype=np.uint8).copy()
                H, W = arr.shape[:2]
                # Replace top PORSCHE red reflector bar [0..1.0, 0..0.128] with ribbed ruby reflector!
                y0, y1 = int(H * 0.008), int(H * 0.125)
                for y in range(y0, y1):
                    v_norm = (y - y0) / max(1, y1 - y0)
                    rib = 0.85 + 0.15 * math.sin(v_norm * math.pi * 14.0)
                    grad = 0.75 + 0.25 * math.sin(v_norm * math.pi)
                    arr[y, int(W * 0.006):int(W * 0.994)] = [
                        int(142 * rib * grad),
                        int(10 * rib * grad),
                        int(12 * rib * grad),
                    ]
                # Wipe "BOSCH" embossed text on round headlight lens [0.075..0.125, 0.545..0.675]
                # by cloning clean adjacent fluted lens strip from [0.128..0.178]!
                bx0, bx1 = int(W * 0.075), int(W * 0.125)
                by0, by1 = int(H * 0.545), int(H * 0.675)
                src_x0 = int(W * 0.128)
                arr[by0:by1, bx0:bx1] = arr[by0:by1, src_x0:src_x0 + (bx1 - bx0)]
                Image.fromarray(arr, "RGB").save(p, "WEBP", quality=90, method=6)
                print(f"  [DEBRAND] {cid}: wiped rear PORSCHE bar & BOSCH lens text on {fn}", flush=True)

    elif cid == "torero_85":
        # 1. Exterior details (mat 'others_texture' -> Image_15): wipe nose bull shield, Bertone badge, Countach text!
        p, fn = get_p("others_texture")
        if p:
            im = Image.open(p).convert("RGB")
            W, H = im.size
            d = ImageDraw.Draw(im)
            # Nose golden bull shield [0.042..0.118, 0.492..0.556]
            d.rectangle([int(W * 0.042), int(H * 0.492), int(W * 0.118), int(H * 0.556)], fill=(26, 28, 32))
            # Silver Bertone side badge [0.175..0.295, 0.742..0.790]
            d.rectangle([int(W * 0.175), int(H * 0.742), int(W * 0.295), int(H * 0.790)], fill=(30, 32, 36))
            # Small "countach" rear script [0.540..0.605, 0.275..0.312]
            d.rectangle([int(W * 0.540), int(H * 0.275), int(W * 0.605), int(H * 0.312)], fill=(24, 26, 30))
            im.save(p, "WEBP", quality=90, method=6)
            print(f"  [DEBRAND] {cid}: wiped bull shield, Bertone & rear script on {fn}", flush=True)

        # 2. Interior texture (mat 'interier_texture' -> Image_0): wipe golden bull steering wheel horn cap!
        p, fn = get_p("interier_texture")
        if p:
            im = Image.open(p).convert("RGB")
            W, H = im.size
            d = ImageDraw.Draw(im)
            # Steering wheel horn cap golden bull at [0.560..0.618, 0.168..0.228] -> sleek dark satin + gold ring
            cx, cy = int(W * 0.589), int(H * 0.198)
            r0 = int(W * 0.030)
            r1 = int(W * 0.024)
            r2 = int(W * 0.019)
            d.ellipse([cx - r0, cy - r0, cx + r0, cy + r0], fill=(24, 26, 30))
            d.ellipse([cx - r1, cy - r1, cx + r1, cy + r1], fill=(182, 146, 52))
            d.ellipse([cx - r2, cy - r2, cx + r2, cy + r2], fill=(28, 30, 34))
            im.save(p, "WEBP", quality=90, method=6)
            print(f"  [DEBRAND] {cid}: replaced steering wheel horn cap on {fn}", flush=True)


# ==============================================================================
# Classic 6-DOF VR Cockpit Builders (Filmreferenz Blender 5.3)
# ==============================================================================
def _add_classic_3spoke_wheel(pb_rim, pb_spokes, pivot, tilt_deg, radius=0.175, rim_tile=waveB.T_WOOD, spoke_tile=waveB.T_ALU, horn_ring=False):
    """Sculpted Film-Reference classic 3-spoke drilled-aluminum & wood/leather steering wheel
    (>= 24 segments, zero brand badges, sleek anodized center horn cap)."""
    W = Matrix.Translation(Vector(pivot)) @ Matrix.Rotation(math.radians(tilt_deg), 4, "X")
    rot_w = (math.radians(tilt_deg), 0.0, 0.0)
    segs_maj = 44
    segs_min = 18
    r_tube = 0.0145 if rim_tile == waveB.T_WOOD else 0.0160
    rings = []
    for i in range(segs_maj):
        a = i * math.tau / segs_maj
        ca, sa = math.cos(a), math.sin(a)
        rx_c, ry_c = ca * radius, sa * radius
        ring = []
        for j in range(segs_min):
            b = j * math.tau / segs_min
            cb, sb = math.cos(b), math.sin(b)
            px = rx_c + ca * (r_tube * cb)
            py = ry_c + sa * (r_tube * cb)
            pz = r_tube * 0.92 * sb
            ring.append(pb_rim.bm.verts.new(W @ Vector((px, py, pz))))
        rings.append(ring)

    u0, v0, du, dv = waveB._tile_uv_bounds(rim_tile, pad=0.012)
    for i in range(segs_maj):
        inext = (i + 1) % segs_maj
        for j in range(segs_min):
            jnext = (j + 1) % segs_min
            f = pb_rim.bm.faces.new((rings[i][j], rings[inext][j], rings[inext][jnext], rings[i][jnext]))
            va = abs(((j / float(segs_min)) * 2.0) - 1.0)
            vb = abs((((j + 1) / float(segs_min)) * 2.0) - 1.0)
            ua = (i % 4) / 4.0
            ub = ((i % 4) + 1) / 4.0
            f.loops[0][pb_rim.uv_layer].uv = (u0 + ua * du, v0 + va * dv)
            f.loops[1][pb_rim.uv_layer].uv = (u0 + ub * du, v0 + va * dv)
            f.loops[2][pb_rim.uv_layer].uv = (u0 + ub * du, v0 + vb * dv)
            f.loops[3][pb_rim.uv_layer].uv = (u0 + ua * du, v0 + vb * dv)

    # Classic 3-spoke brushed chrome/aluminum spider (left, right, bottom — open top for 100% clear gauges!)
    # Deep dish (+0.036m toward dash)
    dish = 0.032
    for ang_deg in (192.0, -12.0, 270.0):
        ar = math.radians(ang_deg)
        ca, sa = math.cos(ar), math.sin(ar)
        p_in = W @ Vector((ca * 0.034, sa * 0.034, dish))
        p_out = W @ Vector((ca * (radius - 0.006), sa * (radius - 0.006), 0.002))
        pb_spokes.add_tube(p_in, p_out, 0.0115, spoke_tile, segs=24, r1=0.0085)
        # Decorative lightning-hole boss collars along each spoke
        for frac in (0.38, 0.66):
            pm = p_in.lerp(p_out, frac)
            pb_spokes.add_tube(pm, pm + (W.to_3x3() @ Vector((0, 0, -0.004))), 0.0052, waveB.T_TRIM, segs=24)

    # Optional classic 1955 half-circle chrome horn ring (iconic Gullwing touch!)
    if horn_ring:
        hr_r = radius * 0.62
        h_pts = []
        for k in range(17):
            a = math.radians(190.0 + k * (160.0 / 16.0))
            h_pts.append(W @ Vector((math.cos(a) * hr_r, math.sin(a) * hr_r, dish * 0.45)))
        pb_spokes.add_curved_tube(h_pts, 0.0045, spoke_tile, segs=24, cap_ends=True)

    # Center billet hub boss + clean matte-black horn cap + chrome ring (ZERO real brand badge!)
    pb_spokes.add_tube(W @ Vector((0.0, 0.0, dish)), W @ Vector((0.0, 0.0, dish + 0.068)), 0.036, waveB.T_TRIM, segs=28, r1=0.042)
    pb_spokes.add_tube(W @ Vector((0.0, 0.0, dish + 0.002)), W @ Vector((0.0, 0.0, dish - 0.014)), 0.033, waveB.T_TRIM, segs=28, r1=0.029)
    pb_spokes.add_ring_bezel(W @ Vector((0.0, 0.0, dish - 0.013)), 0.033, 0.026, 0.007, spoke_tile, rot_euler=rot_w, segs=28)


def _add_classic_5dial_cluster(pb_bezel, pb_gauge, cx, cy, z_dial, layout="classic_5", scale=1.0, bezel_tile=waveB.T_ALU, dial_tilt_deg=8.0):
    """Places 5 crisp 32-segment chamfered chrome/anodized bezels + live emissive classic dials."""
    rot = (math.radians(dial_tilt_deg), 0.0, 0.0)
    if layout == "gullwing":
        # 2 large chrome-bezel main dials (tach + speedo) + 3 smaller lower-center aux gauges!
        dials = [
            (cx + 0.068 * scale, cy + 0.010 * scale, 0.048 * scale, waveB.UV_CL_TACH),
            (cx - 0.068 * scale, cy + 0.010 * scale, 0.048 * scale, waveB.UV_CL_SPEEDO),
            (cx + 0.000 * scale, cy - 0.042 * scale, 0.023 * scale, waveB.UV_CL_OIL),
            (cx + 0.145 * scale, cy - 0.012 * scale, 0.024 * scale, waveB.UV_CL_WATER),
            (cx - 0.145 * scale, cy - 0.012 * scale, 0.024 * scale, waveB.UV_CL_FUEL),
        ]
    elif layout == "jdm_z":
        # Twin large deeply hooded dials behind wheel + 3 iconic center-dash auxiliary pods!
        dials = [
            (cx + 0.066 * scale, cy + 0.006 * scale, 0.048 * scale, waveB.UV_CL_SPEEDO),
            (cx - 0.066 * scale, cy + 0.006 * scale, 0.048 * scale, waveB.UV_CL_TACH),
        ]
    else:
        # Classic British GT / Smiths 5-dial (2 big outer + 3 small center/flanking)
        dials = [
            (cx + 0.072 * scale, cy + 0.008 * scale, 0.046 * scale, waveB.UV_CL_SPEEDO),
            (cx - 0.072 * scale, cy + 0.008 * scale, 0.046 * scale, waveB.UV_CL_TACH),
            (cx + 0.000 * scale, cy + 0.024 * scale, 0.023 * scale, waveB.UV_CL_OIL),
            (cx + 0.142 * scale, cy - 0.010 * scale, 0.023 * scale, waveB.UV_CL_WATER),
            (cx - 0.142 * scale, cy - 0.010 * scale, 0.023 * scale, waveB.UV_CL_FUEL),
        ]

    for dx_i, dy_i, rad, sub_uv in dials:
        pb_bezel.add_ring_bezel((dx_i, dy_i, z_dial - 0.005), rad + 0.0055, rad - 0.001, 0.014, bezel_tile, rot_euler=rot, segs=32)
        pb_gauge.add_disc((dx_i, dy_i, z_dial - 0.002), rad - 0.001, waveB.T_CLASSIC_GAUGE, sub=sub_uv, rot_euler=rot, segs=32)


def _add_drilled_pedals(pb_ctrl, dx, y_floor, z_fw):
    """3-pedal classic chrome/aluminum pedal assembly anchored to firewall."""
    for off_x, pw, ph in ((+0.085, 0.048, 0.068), (+0.005, 0.052, 0.068), (-0.078, 0.042, 0.105)):
        px = dx + off_x
        p_top = (px, y_floor + 0.24, z_fw - 0.03)
        p_pad = (px, y_floor + 0.095, z_fw - 0.10)
        pb_ctrl.add_tube(p_top, p_pad, 0.006, waveB.T_ALU, segs=24)
        pb_ctrl.add_box(p_pad, (pw, ph, 0.010), waveB.T_ALU, rot_euler=(math.radians(24.0), 0.0, 0.0), bevel=0.003, segs=1)


def _build_bespoke_classic_cockpit(cid, cfg, out_dir, hide_names):
    """Builds a bespoke, 100% sealed, Film-Reference 6-DOF VR classic cockpit in Blender 5.3
    tailored to the exact measured cabin geometry of mercora_300, kurogane_280, or archer_64.
    Also returns a compact exterior-visible interior mesh list for auto.bin!"""
    spec = cfg["classic_ck"]
    dx = spec["dx"]
    vr_eye = spec["vr_eye"]
    sw_p = spec["sw_pivot"]
    sw_tilt = spec["sw_tilt"]
    sw_r = spec["sw_radius"]
    cw = spec["cw"]
    yf = spec["y_floor"]
    yd_top = spec["y_dash_top"]
    z_df = spec["z_dash_front"]
    z_ws = spec["z_ws_base"]
    z_rear = spec["z_rear"]
    z_seat = spec["z_seat"]
    y_roof = spec["y_roof"]
    y_door_top = spec["y_door_top"]
    theme = spec["theme"]  # 'gullwing' | 'jdm_z' | 'british_gt'

    pb_cab = waveB.PartBuilder(f"INT_{cid}_Cabin", rough=0.80, metal=0.05)
    pb_dash = waveB.PartBuilder(f"INT_{cid}_Dash", rough=0.72, metal=0.08)
    pb_trim = waveB.PartBuilder(f"INT_{cid}_Trim", rough=0.28, metal=0.76)
    pb_seat = waveB.PartBuilder(f"INT_{cid}_Seats", rough=0.74, metal=0.04)
    pb_gauge = waveB.PartBuilder("INT_LiveDash", rolle="cockpit_emissive", rough=0.10, metal=0.04, open_driver_facing=True)
    pb_sw_rim = waveB.PartBuilder(f"INT_Wheel_{cid}_Rim", gruppe="lenkrad", rolle="cockpit", rough=0.38 if theme != "jdm_z" else 0.72, metal=0.06)
    pb_sw_spk = waveB.PartBuilder(f"INT_Wheel_{cid}_Spokes", gruppe="lenkrad", rolle="cockpit", rough=0.22, metal=0.84)

    # Material theme palettes from vr_cockpit_atlas.webp
    if theme == "gullwing":
        dash_top_tile = waveB.T_LEATHER
        fascia_tile = waveB.T_ALU
        seat_tile = waveB.T_HARNESS  # Iconic 1955 Gullwing classic red leather/tartan tone!
        card_tile = waveB.T_HARNESS
        sill_tile = waveB.T_LEATHER
        wheel_rim_tile = waveB.T_WOOD
        knob_tile = waveB.T_ALU
        horn_ring = True
    elif theme == "jdm_z":
        dash_top_tile = waveB.T_ALCANTARA
        fascia_tile = waveB.T_TRIM
        seat_tile = waveB.T_LEATHER
        card_tile = waveB.T_LEATHER
        sill_tile = waveB.T_TRIM
        wheel_rim_tile = waveB.T_WOOD
        knob_tile = waveB.T_WOOD
        horn_ring = False
    else:  # british_gt (archer_64)
        dash_top_tile = waveB.T_LEATHER
        fascia_tile = waveB.T_WOOD  # Rich British walnut/crinkle-leather GT dash!
        seat_tile = waveB.T_LEATHER
        card_tile = waveB.T_LEATHER
        sill_tile = waveB.T_WOOD
        wheel_rim_tile = waveB.T_WOOD
        knob_tile = waveB.T_WOOD
        horn_ring = False

    # 1. 100% SEALED FLOOR, FIREWALL, REAR BULKHEAD, CENTER TUNNEL & DOOR CARDS
    z_mid = 0.5 * (z_rear + z_ws)
    cab_len = (z_ws + 0.08) - z_rear
    pb_cab.add_box((0.0, yf, z_mid), (cw * 2.04, 0.040, cab_len), waveB.T_FLOOR, bevel=0.008, segs=1, u_scale=2.4, v_scale=2.4)
    # Front firewall & sloped toe-board (capped strictly below yd_top - 0.035 so it NEVER pokes above the cowl!)
    fw_h = max(0.32, (yd_top - 0.035) - yf)
    pb_cab.add_box((0.0, yf + fw_h * 0.5, z_ws + 0.06), (cw * 2.02, fw_h, 0.055), waveB.T_TRIM, bevel=0.010, segs=1)
    pb_cab.add_box((0.0, yf + 0.14, z_ws - 0.04), (cw * 1.94, 0.28, 0.045), waveB.T_FLOOR, rot_euler=(math.radians(-28.0), 0.0, 0.0), bevel=0.008, segs=1)
    # Rear luggage bulkhead behind seats
    pb_cab.add_box((0.0, yf + (y_roof - yf) * 0.48, z_rear), (cw * 1.96, (y_roof - yf) * 0.96, 0.050), waveB.T_ALCANTARA, bevel=0.012, segs=1)
    # Center transmission tunnel with stitched leather/vinyl top + carpet sides
    tun_w = 0.21 if theme != "gullwing" else 0.24
    tun_h = 0.23 if theme != "gullwing" else 0.26
    pb_cab.add_box((0.0, yf + tun_h * 0.5, z_mid + 0.04), (tun_w, tun_h, cab_len * 0.88), waveB.T_LEATHER, bevel=0.024, segs=3, u_scale=2.2, v_scale=2.2)

    # Classic gullwing high sills / side door cards
    for sg in (-1.0, 1.0):
        waveB.add_vintage_door_card(
            pb_cab, pb_trim, sg, cw, yf + 0.02, y_door_top, z_rear + 0.04, z_ws + 0.02,
            card_tile=card_tile, sill_tile=sill_tile, chrome_strip=True, window_crank=True, speaker=False,
        )
        if theme == "gullwing":
            # Iconic wide 300 SL tubular-frame side sill bolster!
            pb_cab.add_box((sg * (cw - 0.065), yf + 0.17, z_mid), (0.145, 0.30, cab_len * 0.84), waveB.T_HARNESS, bevel=0.024, segs=3)
            pb_trim.add_box((sg * (cw - 0.138), yf + 0.28, z_mid), (0.012, 0.018, cab_len * 0.78), waveB.T_ALU, bevel=0.003, segs=1)

    # Curved dark Alcantara roof headliner (kept gently above vr_eye + 0.12m, strictly under exterior roof!)
    # Only back half + subtle header strip so windshield view is 100% wide open!
    pb_cab.add_box((0.0, y_roof - 0.022, 0.5 * (z_rear + spec["z_ws_top"])), (cw * 1.56, 0.028, abs(spec["z_ws_top"] - z_rear) + 0.06), waveB.T_ALCANTARA, bevel=0.012, segs=2)
    # Windshield header sunvisor trim rail
    pb_dash.add_box((0.0, y_roof - 0.036, spec["z_ws_top"] + 0.015), (cw * 1.48, 0.026, 0.062), waveB.T_TRIM, bevel=0.008, segs=2)

    # 2. SCULPTED CLASSIC DASHBOARD + HOLLOW INSTRUMENT BINNACLE + LIVE 5-DIAL GAUGES!
    # Continuous curved upper cowl pad sealing cleanly up to windshield base
    z_cowl_mid = 0.5 * (z_df + z_ws + 0.05)
    cowl_d = (z_ws + 0.05) - z_df
    pb_dash.add_box((0.0, yd_top - 0.016, z_cowl_mid), (cw * 1.98, 0.044, cowl_d), dash_top_tile, bevel=0.014, segs=2, u_scale=2.4, v_scale=2.4)
    # Main sculpted lower dashboard fascia (recessed cleanly behind binnacle backplate so dials are 100% unobstructed!)
    pb_dash.add_box((0.0, yd_top - 0.130, z_df + 0.088), (cw * 1.94, 0.165, 0.105), fascia_tile, bevel=0.016, segs=2, u_scale=2.2, v_scale=2.2)
    # Lower padded knee bolster roll
    pb_dash.add_box((0.0, yd_top - 0.215, z_df + 0.092), (cw * 1.90, 0.045, 0.088), waveB.T_TRIM, bevel=0.014, segs=2)
    # Bright horizontal chrome dash molding bar across passenger side
    pb_trim.add_box((-0.26, yd_top - 0.095, z_df + 0.032), (cw * 0.88, 0.010, 0.012), waveB.T_ALU, bevel=0.002, segs=1)
    # Passenger glovebox door + chrome pull handle
    pb_dash.add_box((-0.36, yd_top - 0.140, z_df + 0.034), (0.34, 0.095, 0.016), dash_top_tile, bevel=0.006, segs=2)
    pb_trim.add_box((-0.36, yd_top - 0.115, z_df + 0.024), (0.064, 0.012, 0.012), waveB.T_ALU, bevel=0.002, segs=1)

    # Instrument binnacle + 5 live glowing classic gauges!
    bin_cy = yd_top - 0.034
    bin_cz = z_df - 0.008
    z_dial = bin_cz + 0.010
    if theme == "jdm_z":
        # Iconic 1975 280Z twin deeply-recessed round main pods + 3-pod angled center-dash gauge bank!
        pb_dash.add_hollow_binnacle((dx, bin_cy, bin_cz), inner_w=0.255, inner_h=0.118, depth=0.072,
                                    wall=0.014, tile=waveB.T_ALCANTARA, back_tile=waveB.T_TRIM, segs=28, visor_overhang=0.032, boxy=False)
        _add_classic_5dial_cluster(pb_trim, pb_gauge, dx, bin_cy - 0.006, z_dial, layout="jdm_z", scale=0.98, bezel_tile=waveB.T_ALU, dial_tilt_deg=8.0)
        # Iconic 3-pod center-dash auxiliary gauge hoods (Oil / Water / Fuel) angled toward driver!
        pod_rot = (math.radians(8.0), math.radians(-10.0), 0.0)
        for pi, (ox, sub_uv) in enumerate(((+0.074, waveB.UV_CL_OIL), (0.000, waveB.UV_CL_WATER), (-0.074, waveB.UV_CL_FUEL))):
            px, py, pz = -0.02 + ox, yd_top - 0.014, z_df + 0.002
            pb_dash.add_ring_bezel((px, py, pz - 0.014), 0.034, 0.027, 0.034, waveB.T_TRIM, rot_euler=pod_rot, segs=28)
            pb_trim.add_ring_bezel((px, py, pz - 0.004), 0.029, 0.024, 0.010, waveB.T_ALU, rot_euler=pod_rot, segs=28)
            pb_gauge.add_disc((px, py, pz - 0.006), 0.026, waveB.T_CLASSIC_GAUGE, sub=sub_uv, rot_euler=pod_rot, segs=28)
    else:
        # Classic sculpted arched Gullwing / British GT leather-wrapped binnacle with 5 chrome-bezel dials!
        pb_dash.add_hollow_binnacle((dx, bin_cy, bin_cz), inner_w=0.344, inner_h=0.130, depth=0.072,
                                    wall=0.015, tile=dash_top_tile, back_tile=waveB.T_TRIM, segs=28, visor_overhang=0.030, boxy=False)
        _add_classic_5dial_cluster(
            pb_trim, pb_gauge, dx, bin_cy - 0.008, z_dial,
            layout="gullwing" if theme == "gullwing" else "british_gt",
            scale=0.96, bezel_tile=waveB.T_ALU, dial_tilt_deg=8.0,
        )

    # Classic Center Console: toggle switch bank + rotary heater knobs + vintage radio!
    c_rot = (math.radians(14.0), 0.0, 0.0)
    c_y = yd_top - 0.145
    c_z = z_df - 0.006
    pb_dash.add_box((0.0, c_y, c_z + 0.016), (0.195, 0.135, 0.032), waveB.T_TRIM, rot_euler=c_rot, bevel=0.006, segs=2)
    pb_trim.add_box((0.0, c_y, c_z + 0.002), (0.178, 0.120, 0.006), waveB.T_ALU if theme != "jdm_z" else waveB.T_TRIM, rot_euler=c_rot, bevel=0.002, segs=1)
    for ti in range(5):
        tx = 0.062 - ti * 0.031
        pb_trim.add_toggle_switch((tx, c_y + 0.028, c_z - 0.002), rot_euler=c_rot, flipped_up=(ti % 2 == 0), guarded=(ti == 0))
    for rx in (+0.052, 0.0, -0.052):
        pb_trim.add_rotary_knob((rx, c_y - 0.026, c_z - 0.002), rot_euler=c_rot, radius=0.010, depth=0.012, tile=waveB.T_TRIM, cap_tile=waveB.T_ALU)

    # 3. STEERING COLUMN + CLASSIC 3-SPOKE ROTATING STEERING WHEEL + SHIFTER + PEDALS + SEATS
    col_dir = Vector((0.0, -math.sin(math.radians(sw_tilt)), math.cos(math.radians(sw_tilt))))
    pb_dash.add_tube(Vector(sw_p) + col_dir * 0.065, Vector(sw_p) + col_dir * 0.30, 0.028, waveB.T_TRIM, segs=24, r1=0.036)
    # Turn-signal & wiper chrome stalks
    for sg in (-1.0, 1.0):
        s0 = Vector(sw_p) + col_dir * 0.088 + Vector((sg * 0.025, 0.0, 0.0))
        s1 = s0 + Vector((sg * 0.105, 0.012, -0.010))
        pb_trim.add_tube(s0, s1, 0.0038, waveB.T_ALU, segs=24)
        pb_dash.add_sphere(s1, 0.0068, waveB.T_TRIM, segs=24, rings=10)

    _add_classic_3spoke_wheel(pb_sw_rim, pb_sw_spk, sw_p, sw_tilt, radius=sw_r, rim_tile=wheel_rim_tile, spoke_tile=waveB.T_ALU, horn_ring=horn_ring)

    # Classic gated/booted floor shifter on center tunnel!
    sh_z = sw_p[2] - 0.04
    y_tun_top = yf + tun_h
    waveB.add_gated_shifter(pb_trim, 0.0, y_tun_top, sh_z, height=0.175, knob_tile=knob_tile, knob_r=0.020)
    # Classic leather handbrake lever beside tunnel
    pb_trim.add_tube((-0.075, y_tun_top + 0.01, sh_z - 0.22), (-0.075, y_tun_top + 0.08, sh_z - 0.04), 0.0085, waveB.T_TRIM, segs=24)
    pb_trim.add_sphere((-0.075, y_tun_top + 0.08, sh_z - 0.035), 0.0085, waveB.T_ALU, segs=24, rings=10)

    _add_drilled_pedals(pb_trim, dx, yf + 0.02, z_ws)

    # Classic pleated leather vintage bucket seats (driver + passenger, safely aft of vr_eye!)
    waveB.add_vintage_bucket_seat(pb_seat, None, dx, yf + 0.01, z_seat, w_seat=0.41, h_back=0.50, tilt_deg=-18.0,
                                  with_harness=False, shell_tile=waveB.T_TRIM, cushion_tile=seat_tile, chrome_frame=True)
    waveB.add_vintage_bucket_seat(pb_seat, None, -dx, yf + 0.01, z_seat, w_seat=0.41, h_back=0.50, tilt_deg=-18.0,
                                  with_harness=False, shell_tile=waveB.T_TRIM, cushion_tile=seat_tile, chrome_frame=True)

    # 4. 3 LIVE 24-SEG SUPERELLIPSE MIRRORS (L, R, M) + CLASSIC CHROME HOUSINGS WHERE NEEDED!
    sp_meta = {}
    mir_parts = []
    for sk, mspec in cfg["mirrors"].items():
        mx, my, mz, rx, ry, yaw_d, p_exp, pitch_d, cam_pos = mspec
        # Add chrome mirror housing for center mirror M (and side mirrors on Gullwing which had none externally)
        if sk == "M" or spec.get("add_side_mirror_housings"):
            pb_trim.add_sculpted_mirror_housing(
                (mx, my, mz + 0.010), rx * 2.04, ry * 2.04, 0.026 if sk == "M" else 0.056,
                yaw_d, waveB.T_ALU, waveB.T_TRIM, bullet=(sk != "M"), segs=24,
            )
            if sk == "M":
                pb_trim.add_tube((mx, my + ry, mz + 0.012), (mx, y_roof - 0.032, mz + 0.036), 0.006, waveB.T_ALU, segs=24)
            else:
                sg_m = 1.0 if sk == "L" else -1.0
                pb_trim.add_tube((mx, my - ry, mz + 0.014), (mx - sg_m * 0.035, y_door_top + 0.010, mz + 0.022), 0.007, waveB.T_ALU, segs=24)
        mE, mI = waveA.build_superellipse_mirror(mx, my, mz, rx, ry, yaw_d, sk, p_exp=p_exp, segs=24, pitch_deg=pitch_d)
        mir_parts.append((f"INT_Spiegel_{sk}", f"spiegel_{sk.lower()}", "fest", mE, mI, 0.04))
        sp_meta[sk] = {"pos": [round(float(v), 3) for v in cam_pos], "yaw": round(float(yaw_d), 1)}

    # Assemble k16 cockpit.bin
    teile_out, all_E, all_I = [], [], []
    cabin_tris = 0
    wheel_tris = 0

    def push(name, rol, grp, E_p, I_p, rough, tex=None):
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
            if grp == "lenkrad":
                wheel_tris += len(Ic) // 3
            else:
                cabin_tris += len(Ic) // 3

    for pb in (pb_cab, pb_dash, pb_trim, pb_seat, pb_gauge, pb_sw_rim, pb_sw_spk):
        Ep, Ip = pb.finalize_to_arrays()
        push(pb.name, pb.rolle, pb.gruppe, Ep, Ip, pb.rough)

    for nm, rol, grp, mE, mI, rg in mir_parts:
        push(nm, rol, grp, mE, mI, rg)

    E_final = np.vstack(all_E).astype(np.float32)
    I_final = np.concatenate(all_I).astype(np.uint16)
    assert np.all(np.isfinite(E_final))

    tilt_r = math.radians(sw_tilt)
    sw_axis = [0.0, round(math.sin(tilt_r), 4), round(-math.cos(tilt_r), 4)]
    vr_eye_r = [round(float(x), 4) for x in vr_eye]
    cj_out = {
        "version": 3,
        "style": f"barnfind_classic_{theme}",
        "atlas": waveA.CK_ATLAS,
        "atlas_n": waveA.CK_ATLAS_N,
        "vr_eye": vr_eye_r,
        "sitz": vr_eye_r,
        "cockpitFov": int(cfg["cockpit_fov"]),
        "cockpitNeig": round(float(cfg["cockpit_neig"]), 2),
        "cockpitAusblenden": sorted(set(hide_names)),
        "vr_cut": [0, 0, 0, 0],
        "hide_old_interior": True,
        "ecken": int(len(E_final)),
        "indizes": int(len(I_final)),
        "teile": teile_out,
        "lenkrad": {
            "pivot": [round(float(x), 4) for x in sw_p],
            "tilt_deg": round(float(sw_tilt), 2),
            "faktor": float(cfg["sw_faktor"]),
        },
        "lenkradMitte": [round(float(x), 4) for x in sw_p],
        "lenkradAchse": sw_axis,
        "lenkradRadius": round(float(sw_r), 4),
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

    for jn in ("auto.json", "auto_perf.json"):
        jp_m = os.path.join(out_dir, jn)
        if not os.path.isfile(jp_m):
            continue
        am = json.load(open(jp_m, encoding="utf-8"))
        am["vr_eye"] = vr_eye_r
        am["cockpitFov"] = cj_out["cockpitFov"]
        am["cockpitNeig"] = cj_out["cockpitNeig"]
        am["cockpitAusblenden"] = cj_out["cockpitAusblenden"]
        with open(jp_m, "w", encoding="utf-8", newline="\n") as f:
            json.dump(am, f, ensure_ascii=False, indent=1)

    print(
        f"  COCKPIT {cid} (bespoke {theme}): cabin={cabin_tris}t | wheel={wheel_tris}t | "
        f"cockpit.bin={len(b_out)/1024:.1f} KB | eye={vr_eye_r} | hide={len(hide_names)}",
        flush=True,
    )
    return cabin_tris, wheel_tris, len(b_out)


def _build_ext_visible_classic_interior(cid, cfg, out_dir):
    """Builds a compact (~800 tri) exterior-visible interior shell (seats, dash, steering wheel)
    for hollow-cabin classics so looking through crystal-clear glass from outside shows rich cabin details!
    Named INT_ExtInterior_<cid> so cockpitAusblenden hides it automatically in VR cockpit mode."""
    spec = cfg["classic_ck"]
    theme = spec["theme"]
    dx = spec["dx"]
    sw_p = spec["sw_pivot"]
    sw_tilt = spec["sw_tilt"]
    cw = spec["cw"] * 0.96
    yf = spec["y_floor"]
    yd_top = spec["y_dash_top"] - 0.02
    z_df = spec["z_dash_front"]
    z_ws = spec["z_ws_base"]
    z_rear = spec["z_rear"]
    z_seat = spec["z_seat"]

    parts = []
    # Main dark tub & dashboard
    pb_dark = waveB.PartBuilder(f"INT_ExtInterior_{cid}_0", rough=0.80, metal=0.04)
    pb_dark.add_box((0.0, yf + 0.02, 0.5 * (z_rear + z_ws)), (cw * 1.94, 0.04, (z_ws - z_rear)), waveB.T_FLOOR)
    pb_dark.add_box((0.0, yd_top - 0.06, 0.5 * (z_df + z_ws)), (cw * 1.90, 0.16, (z_ws - z_df) + 0.06), waveB.T_TRIM, bevel=0.012, segs=1)
    pb_dark.add_box((0.0, yf + 0.34, z_rear + 0.02), (cw * 1.88, 0.64, 0.04), waveB.T_TRIM)
    # Compact steering wheel ring visible through windshield
    W = Matrix.Translation(Vector(sw_p)) @ Matrix.Rotation(math.radians(sw_tilt), 4, "X")
    pts_w = [W @ Vector((math.cos(i * math.tau / 20) * 0.17, math.sin(i * math.tau / 20) * 0.17, 0.0)) for i in range(21)]
    pb_dark.add_curved_tube(pts_w, 0.015, waveB.T_WOOD, segs=24, cap_ends=False)
    E0, I0 = pb_dark.finalize_to_arrays()
    tex_dark = _ensure_solid_tex(out_dir, f"tx_{cid}_extint_dark.webp", (34, 36, 40))
    parts.append(({"name": f"INT_ExtInterior_{cid}_0", "rolle": "anbau", "gruppe": "auto", "tex": tex_dark}, E0, I0))

    # Colored leather seats visible through side windows!
    pb_seats = waveB.PartBuilder(f"INT_ExtInterior_{cid}_1", rough=0.72, metal=0.04)
    tilt = math.radians(-18.0)
    for sx in (dx, -dx):
        pb_seats.add_box((sx, yf + 0.11, z_seat + 0.05), (0.40, 0.10, 0.44), waveB.T_LEATHER, bevel=0.016, segs=1)
        pb_seats.add_box((sx, yf + 0.35, z_seat - 0.19), (0.39, 0.48, 0.08), waveB.T_LEATHER, rot_euler=(tilt, 0.0, 0.0), bevel=0.016, segs=1)
    E1, I1 = pb_seats.finalize_to_arrays()
    seat_rgb = (146, 26, 28) if theme == "gullwing" else ((112, 68, 38) if theme == "british_gt" else (38, 40, 44))
    tex_seat = _ensure_solid_tex(out_dir, f"tx_{cid}_extint_seat.webp", seat_rgb)
    parts.append(({"name": f"INT_ExtInterior_{cid}_1", "rolle": "anbau", "gruppe": "auto", "tex": tex_seat}, E1, I1))
    return parts


def _build_native_cockpit(cid, cfg, out_dir, native_int_objs, native_sw_objs, sw_pivot, sw_axis, sw_tilt, sw_radius, get_tex_fn, hide_names):
    """Packs 100% full-detail native Sketchfab 3D interior + rotating native steering wheel +
    glowing live cockpit_emissive classic gauges + live 24-segment superellipse 3D mirrors
    into cockpit.bin (k16 compact) + cockpit.json."""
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

    # 1. Native Sketchfab interior parts grouped by brand-free texture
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

    # 2. Native Sketchfab steering wheel parts (gruppe='lenkrad')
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

    # On boxer_950, cover the embossed "PORSCHE" text on the native steering wheel center horn pad
    # with a sleek matching dark stitched-leather horn pad plate (rotates with lenkrad, ZERO brand text!)
    if cid == "boxer_950":
        pb_hp = waveB.PartBuilder("INT_Wheel_boxer_950_HornPad", gruppe="lenkrad", rolle="cockpit", rough=0.68, metal=0.04)
        W_hp = Matrix.Translation(Vector(sw_pivot)) @ Matrix.Rotation(math.radians(sw_tilt), 4, "X")
        c_hp = W_hp @ Vector((0.0, -0.022, -0.005))
        pb_hp.add_box(c_hp, (0.172, 0.074, 0.018), waveB.T_LEATHER, rot_euler=(math.radians(sw_tilt), 0.0, 0.0), bevel=0.006, segs=2)
        Ehp, Ihp = pb_hp.finalize_to_arrays()
        push("INT_Wheel_boxer_950_HornPad", "cockpit", "lenkrad", Ehp, Ihp, 0.68, tex=None, count_as="wheel")

    # 3. Glowing live cockpit_emissive classic gauge dials flush over native gauge rings!
    pb_gauge = waveB.PartBuilder("INT_LiveDash", rolle="cockpit_emissive", rough=0.08, metal=0.04, open_driver_facing=True)
    for gx, gy, gz, grad, sub_uv, gtilt in cfg["native_dials"]:
        pb_gauge.add_disc((gx, gy, gz), grad, waveB.T_CLASSIC_GAUGE, sub=sub_uv, rot_euler=(math.radians(gtilt), 0.0, 0.0), segs=32)
    Eg, Ig = pb_gauge.finalize_to_arrays()
    push("INT_LiveDash", "cockpit_emissive", "cockpit", Eg, Ig, 0.08, tex=None, count_as="cabin")

    # Optional center mirror housing on torero_85 (which has no native interior center mirror housing)
    if cfg.get("add_center_mirror_housing"):
        mx, my, mz, rx, ry, yaw_d, p_exp, pitch_d, _ = cfg["mirrors"]["M"]
        pb_mh = waveB.PartBuilder(f"INT_{cid}_MirHousing", rough=0.45, metal=0.15)
        pb_mh.add_sculpted_mirror_housing((mx, my, mz + 0.010), rx * 2.04, ry * 2.04, 0.024, yaw_d, waveB.T_TRIM, waveB.T_TRIM, bullet=False, segs=24)
        pb_mh.add_tube((mx, my + ry, mz + 0.012), (mx, my + ry + 0.052, mz + 0.036), 0.006, waveB.T_TRIM, segs=24)
        Emh, Imh = pb_mh.finalize_to_arrays()
        push(pb_mh.name, "cockpit", "cockpit", Emh, Imh, 0.45, tex=None, count_as="cabin")

    # 4. Live 24-segment superellipse 3D rear-view mirrors flush inside real mirror housings!
    sp_meta = {}
    for sk, mspec in cfg["mirrors"].items():
        mx, my, mz, rx, ry, yaw_d, p_exp, pitch_d, cam_pos = mspec
        mE, mI = waveA.build_superellipse_mirror(mx, my, mz, rx, ry, yaw_d, sk, p_exp=p_exp, segs=24, pitch_deg=pitch_d)
        push(f"INT_Spiegel_{sk}", f"spiegel_{sk.lower()}", "fest", mE, mI, 0.04, tex=None, count_as="cabin")
        sp_meta[sk] = {"pos": [round(float(v), 3) for v in cam_pos], "yaw": round(float(yaw_d), 1)}

    E_final = np.vstack(all_E).astype(np.float32)
    I_final = np.concatenate(all_I).astype(np.uint16)
    assert np.all(np.isfinite(E_final))

    vr_eye = [round(float(x), 4) for x in cfg["vr_eye"]]
    cj_out = {
        "version": 3,
        "style": "barnfind_native_v220",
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
        f"  COCKPIT {cid} (native): cabin={cabin_tris}t | wheel={wheel_tris}t | "
        f"cockpit.bin={len(b_out)/1024:.1f} KB | eye={vr_eye} | pivot={sw_pivot} | tilt={sw_tilt}deg | R={sw_radius}m",
        flush=True,
    )
    return cabin_tris, wheel_tris, len(b_out)


# ==============================================================================
# Per-Car Configurations (All 5 Barn-Find Legends)
# ==============================================================================
def _make_configs(work_dir):
    return {
        "boxer_950": {
            "id": "boxer_950",
            "name": "Boxer 950 Gruppe-B (1986)",
            "orig_title": "Porsche 959",
            "author": "Alexios_Apokaukos",
            "author_url": "https://sketchfab.com/Alexios_Apokaukos",
            "viewer_url": "https://sketchfab.com/3d-models/porsche-959-0530aa8fa4b74427a71c961a5bdd7087",
            "quelle": "Sketchfab: CC BY-SA 4.0 Community Asset by Alexios_Apokaukos (siehe LIZENZ.txt)",
            "lizenz": "CC BY-SA 4.0 (siehe LIZENZ.txt)",
            "license_full": "CC Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)",
            "src": os.path.join(work_dir, "barn_boxer_950", "barn_boxer_950.glb"),
            "target_len": 4.26,
            "paint_rgb": (92, 12, 22),  # Deep metallic crimson/burgundy
            "plate": "CC-950",
            "plate_dark": False,
            # Clean beveled license plates flush on front/rear bumpers (app coords)
            "extra_plates": [
                ((0.0, 0.340, 2.126), 0.42, 0.105, True, -6.0),
                ((0.0, 0.405, -2.132), 0.44, 0.110, False, 5.0),
            ],
            "mu": 1.20,
            "haube": {"vor": 0.72, "hoch": 0.99},
            "vr_eye": [0.311, 1.005, -0.145],
            "cockpit_fov": 68,
            "cockpit_neig": 3.5,
            "sw_faktor": 2.9,
            "has_native_cockpit": True,
            "native_dials": [
                # Exact measured 5-dial cluster inside Boxer 950 (app coords, 4mm proud of native rings!)
                (0.524, 0.818, 0.434, 0.034, waveB.UV_CL_FUEL, 6.0),
                (0.425, 0.819, 0.451, 0.044, waveB.UV_CL_OIL, 6.0),
                (0.309, 0.822, 0.459, 0.050, waveB.UV_CL_TACH, 6.0),
                (0.193, 0.819, 0.451, 0.044, waveB.UV_CL_SPEEDO, 6.0),
                (0.095, 0.818, 0.436, 0.032, waveB.UV_CL_WATER, 6.0),
            ],
            "mirrors": {
                "L": (0.788, 0.958, 0.282, 0.064, 0.048, 16.0, 2.6, 0.0, [0.875, 0.958, 0.255]),
                "R": (-0.788, 0.958, 0.282, 0.064, 0.048, -16.0, 2.6, 0.0, [-0.875, 0.958, 0.255]),
                "M": (0.000, 1.139, 0.246, 0.102, 0.025, -5.0, 2.6, 0.0, [0.0, 1.18, -2.12]),
            },
            "lichter": {
                "front": [[0.64, 0.62, 1.92, 0.14], [-0.64, 0.62, 1.92, 0.14]],
                "rueck": [[0.62, 0.63, -2.10, 0.13], [-0.62, 0.63, -2.10, 0.13]],
                "brems": [[0.52, 0.63, -2.10, 0.14], [-0.52, 0.63, -2.10, 0.14]],
            },
            "physik": {
                "masse": 1450.0, "gefedert": 1340.0, "schwerpunktHoehe": 0.36,
                "a": 1.32, "b": 0.95, "massenVerteilung": 0.68,
                "lenkGrad": 40.0, "bremsVorn": 0.58,
                "cw": 0.31, "cx": 0.31, "stirnflaeche": 1.88,
                "abtrieb": 0.18, "auftriebVorn": 0.08, "auftriebHinten": 0.16,
                "fluegelVorn": 0.04, "fluegelHinten": 0.14,
                "leistungKw": 331.0, "antrieb": "awd",
                "leerlauf": 950.0, "begrenzer": 7600.0,
                "feder": {
                    "vorn": {"k": 135000, "druck": 10200, "zug": 15600, "weg": 0.095, "stab": 48000},
                    "hinten": {"k": 155000, "druck": 11500, "zug": 17400, "weg": 0.095, "stab": 42000},
                },
            },
            "steckbrief": {
                "charakter": {
                    "de": "Hightech-Gruppe-B-Supersportwagen der 80er: Register-Biturbo-Boxer, variabler Allradantrieb und windkanalerprobte Leichtbau-Karosserie.",
                    "en": "High-tech 1980s Group-B supercar icon: sequential twin-turbo flat-six, active all-wheel drive and wind-tunnel sculpted composite bodywork.",
                    "es": "Superdeportivo Grupo-B de los 80: bóxer biturbo secuencial, tracción total activa y carrocería aerodinámica ligera.",
                },
                "motor": {
                    "de": "2,85 l Sechszylinder-Boxer Biturbo (450 PS / 331 kW)",
                    "en": "2.85 L Twin-Turbo Flat-6 (450 hp / 331 kW)",
                    "es": "2,85 L Bóxer 6 Biturbo (450 CV / 331 kW)",
                },
                "daten": {"hubraum": 2.85, "ps": 450},
            },
        },
        "mercora_300": {
            "id": "mercora_300",
            "name": "Mercora 300 Flügeltürer (1955)",
            "orig_title": "Mercedes-Benz 300 SL Gullwing",
            "author": "Lexyc16",
            "author_url": "https://sketchfab.com/Lexyc16",
            "viewer_url": "https://sketchfab.com/3d-models/mercedes-benz-300-sl-gullwing-505241c829c540a4921533000736904e",
            "quelle": "Sketchfab: CC BY 4.0 Community Asset by Lexyc16 (siehe LIZENZ.txt)",
            "lizenz": "CC BY 4.0 (siehe LIZENZ.txt)",
            "license_full": "CC Attribution 4.0 International (CC BY 4.0)",
            "src": os.path.join(work_dir, "barn_mercora_300", "barn_mercora_300.glb"),
            "target_len": 4.52,
            "paint_rgb": (126, 134, 144),  # Iconic classic Silver Metallic (rich under AgX!)
            "plate": "CC-300",
            "plate_dark": False,
            # Clean front & rear plates flush on bumper mounts
            "extra_plates": [
                ((0.0, 0.275, 2.255), 0.39, 0.115, True, -4.0),
                ((0.0, 0.310, -2.238), 0.39, 0.115, False, 5.0),
            ],
            "mu": 1.04,
            "haube": {"vor": 0.65, "hoch": 1.05},
            "vr_eye": [0.295, 1.035, -0.340],
            "cockpit_fov": 68,
            "cockpit_neig": 3.5,
            "sw_faktor": 3.1,
            "has_native_cockpit": False,
            "classic_ck": {
                "theme": "gullwing",
                "dx": 0.295,
                "vr_eye": [0.295, 1.035, -0.340],
                "sw_pivot": [0.295, 0.790, 0.085],
                "sw_tilt": 24.0,
                "sw_radius": 0.185,
                "cw": 0.590,
                "y_floor": 0.235,
                "y_door_top": 0.835,
                "y_dash_top": 0.865,
                "y_roof": 1.225,
                "z_dash_front": 0.255,
                "z_ws_base": 0.495,
                "z_ws_top": 0.165,
                "z_rear": -0.960,
                "z_seat": -0.440,
                "add_side_mirror_housings": True,
            },
            "mirrors": {
                "L": (0.715, 0.905, 0.425, 0.050, 0.038, 16.0, 2.2, 0.0, [0.800, 0.905, 0.400]),
                "R": (-0.715, 0.905, 0.425, 0.050, 0.038, -16.0, 2.2, 0.0, [-0.800, 0.905, 0.400]),
                "M": (0.000, 1.115, 0.215, 0.072, 0.022, -6.0, 2.6, 0.0, [0.0, 1.16, -2.20]),
            },
            "lichter": {
                "front": [[0.64, 0.61, 2.13, 0.14], [-0.64, 0.61, 2.13, 0.14]],
                "rueck": [[0.50, 0.35, -2.02, 0.11], [-0.50, 0.35, -2.02, 0.11]],
                "brems": [[0.50, 0.35, -2.02, 0.12], [-0.50, 0.35, -2.02, 0.12]],
            },
            "physik": {
                "masse": 1295.0, "gefedert": 1190.0, "schwerpunktHoehe": 0.40,
                "a": 1.18, "b": 1.22, "massenVerteilung": 0.56,
                "lenkGrad": 42.0, "bremsVorn": 0.60,
                "cw": 0.38, "cx": 0.38, "stirnflaeche": 1.80,
                "abtrieb": 0.02, "auftriebVorn": 0.01, "auftriebHinten": 0.02,
                "fluegelVorn": 0.0, "fluegelHinten": 0.0,
                "leistungKw": 158.0, "antrieb": "rwd",
                "leerlauf": 850.0, "begrenzer": 6200.0,
                "feder": {
                    "vorn": {"k": 72000, "druck": 6400, "zug": 9600, "weg": 0.12, "stab": 24000},
                    "hinten": {"k": 78000, "druck": 6800, "zug": 10200, "weg": 0.12, "stab": 18000},
                },
            },
            "steckbrief": {
                "charakter": {
                    "de": "Silberne 1955er Flügeltürer-Legende mit leichtem Gitterrohrrahmen, mechanischer Direkteinspritzung und ikonischen Kotflügel-Kiemen.",
                    "en": "Iconic 1955 silver gullwing coupe featuring a lightweight tubular spaceframe, direct-injected inline-six and sculpted fender louvers.",
                    "es": "Icónico coupé plateado alas de gaviota de 1955 con chasis tubular ligero, seis cilindros de inyección directa y branquias laterales.",
                },
                "motor": {
                    "de": "3,0 l Reihen-Sechszylinder (215 PS / 158 kW)",
                    "en": "3.0 L Direct-Injected Inline-6 (215 hp / 158 kW)",
                    "es": "3,0 L 6 en línea Inyección Directa (215 CV / 158 kW)",
                },
                "daten": {"hubraum": 3.0, "ps": 215},
            },
        },
        "kurogane_280": {
            "id": "kurogane_280",
            "name": "Kurogane Z280 (1975)",
            "orig_title": "[FREE] Datsun 280Z",
            "author": "TinoD2 (Martin Trafas)",
            "author_url": "https://sketchfab.com/TinoD2",
            "viewer_url": "https://sketchfab.com/3d-models/free-datsun-280z-0789ab2ece9442de94b3c41595e0ecbd",
            "quelle": "Sketchfab: CC BY 4.0 Community Asset by TinoD2 / Martin Trafas (siehe LIZENZ.txt)",
            "lizenz": "CC BY 4.0 (siehe LIZENZ.txt)",
            "license_full": "CC Attribution 4.0 International (CC BY 4.0)",
            "src": os.path.join(work_dir, "barn_kurogane_280", "barn_kurogane_280.glb"),
            "target_len": 4.40,
            "paint_rgb": (196, 124, 18),  # Iconic Safari Gold / Ochre paint
            "plate": "CC-280",
            "plate_dark": False,
            "extra_plates": [
                ((0.0, 0.555, -2.148), 0.34, 0.165, False, 5.0),
            ],
            "mu": 1.12,
            "haube": {"vor": 0.48, "hoch": 0.99},
            "vr_eye": [0.335, 1.025, -0.715],
            "cockpit_fov": 68,
            "cockpit_neig": 3.4,
            "sw_faktor": 2.9,
            "has_native_cockpit": False,
            "classic_ck": {
                "theme": "jdm_z",
                "dx": 0.335,
                "vr_eye": [0.335, 1.025, -0.715],
                "sw_pivot": [0.335, 0.775, -0.295],
                "sw_tilt": 22.0,
                "sw_radius": 0.172,
                "cw": 0.655,
                "y_floor": 0.215,
                "y_door_top": 0.845,
                "y_dash_top": 0.858,
                "y_roof": 1.220,
                "z_dash_front": -0.115,
                "z_ws_base": 0.270,
                "z_ws_top": -0.380,
                "z_rear": -1.320,
                "z_seat": -0.820,
                "add_side_mirror_housings": False,
            },
            "mirrors": {
                # Seated flush in real chrome side mirrors (MIR_9 at (±0.798, 0.900, -0.257)!)
                "L": (0.798, 0.900, -0.268, 0.047, 0.047, 16.0, 2.05, 0.0, [0.875, 0.900, -0.290]),
                "R": (-0.798, 0.900, -0.268, 0.047, 0.047, -16.0, 2.05, 0.0, [-0.875, 0.900, -0.290]),
                "M": (0.000, 1.132, -0.280, 0.074, 0.022, -6.0, 2.6, 0.0, [0.0, 1.16, -2.12]),
            },
            "lichter": {
                "front": [[0.62, 0.60, 1.72, 0.13], [-0.62, 0.60, 1.72, 0.13]],
                "rueck": [[0.52, 0.60, -2.14, 0.12], [-0.52, 0.60, -2.14, 0.12]],
                "brems": [[0.52, 0.60, -2.14, 0.13], [-0.52, 0.60, -2.14, 0.13]],
            },
            "physik": {
                "masse": 1240.0, "gefedert": 1140.0, "schwerpunktHoehe": 0.37,
                "a": 1.18, "b": 1.13, "massenVerteilung": 0.58,
                "lenkGrad": 42.0, "bremsVorn": 0.59,
                "cw": 0.39, "cx": 0.39, "stirnflaeche": 1.78,
                "abtrieb": 0.08, "auftriebVorn": 0.04, "auftriebHinten": 0.08,
                "fluegelVorn": 0.02, "fluegelHinten": 0.06,
                "leistungKw": 148.0, "antrieb": "rwd",
                "leerlauf": 850.0, "begrenzer": 7000.0,
                "feder": {
                    "vorn": {"k": 88000, "druck": 7400, "zug": 11200, "weg": 0.105, "stab": 32000},
                    "hinten": {"k": 96000, "druck": 8000, "zug": 12000, "weg": 0.105, "stab": 26000},
                },
            },
            "steckbrief": {
                "charakter": {
                    "de": "Goldgelber 70er-JDM-Klassiker mit endloser Motorhaube, verschraubten Breitbau-Kotflügeln, tiefen Mesh-Felgen und drehfreudigem Reihen-Sechser.",
                    "en": "Golden-ochre 1970s Japanese grand tourer with long-hood fastback silhouette, bolted overfenders, deep mesh wheels and a rev-happy inline-six.",
                    "es": "Clásico gran turismo japonés ocre de los 70 con capó largo, aletines atornillados, llantas multirradio y seis cilindros en línea.",
                },
                "motor": {
                    "de": "2,8 l Reihen-Sechszylinder (201 PS / 148 kW)",
                    "en": "2.8 L Inline-6 Twin-Cam Tune (201 hp / 148 kW)",
                    "es": "2,8 L 6 en línea Preparado (201 CV / 148 kW)",
                },
                "daten": {"hubraum": 2.8, "ps": 201},
            },
        },
        "archer_64": {
            "id": "archer_64",
            "name": "Archer DB Klassik (1964)",
            "orig_title": "Aston Martin DB5 (007)",
            "author": "oggphish3d",
            "author_url": "https://sketchfab.com/oggphish3d",
            "viewer_url": "https://sketchfab.com/3d-models/aston-martin-db5-007-ddaf22acac9a43e7831166609af26058",
            "quelle": "Sketchfab: CC BY 4.0 Community Asset by oggphish3d (siehe LIZENZ.txt)",
            "lizenz": "CC BY 4.0 (siehe LIZENZ.txt)",
            "license_full": "CC Attribution 4.0 International (CC BY 4.0)",
            "src": os.path.join(work_dir, "barn_archer_64", "barn_archer_64.glb"),
            "target_len": 4.57,
            "paint_rgb": (122, 129, 136),  # Iconic Silver Birch metallic (rich cool silver under AgX!)
            "plate": "CC-064",
            "plate_dark": True,  # Classic 1964 British silver-on-black pressed plate!
            "extra_plates": [
                ((0.0, 0.345, 2.244), 0.44, 0.115, True, -4.0),
                ((0.0, 0.655, -2.212), 0.44, 0.115, False, 5.0),
            ],
            "mu": 1.06,
            "haube": {"vor": 0.72, "hoch": 1.08},
            "vr_eye": [0.340, 1.085, -0.240],
            "cockpit_fov": 68,
            "cockpit_neig": 3.5,
            "sw_faktor": 3.0,
            "has_native_cockpit": False,
            "classic_ck": {
                "theme": "british_gt",
                "dx": 0.340,
                "vr_eye": [0.340, 1.085, -0.240],
                "sw_pivot": [0.340, 0.835, 0.215],
                "sw_tilt": 23.0,
                "sw_radius": 0.180,
                "cw": 0.695,
                "y_floor": 0.225,
                "y_door_top": 0.892,
                "y_dash_top": 0.905,
                "y_roof": 1.325,
                "z_dash_front": 0.385,
                "z_ws_base": 0.745,
                "z_ws_top": 0.285,
                "z_rear": -1.160,
                "z_seat": -0.350,
                "add_side_mirror_housings": False,
            },
            "mirrors": {
                # Seated flush in real chrome fender mirrors Object_47 at (±0.837, 0.992, +1.053)!
                "L": (0.837, 0.992, 1.045, 0.052, 0.052, 14.0, 2.05, 0.0, [0.920, 0.992, 1.020]),
                "R": (-0.837, 0.992, 1.045, 0.052, 0.052, -14.0, 2.05, 0.0, [-0.920, 0.992, 1.020]),
                "M": (0.000, 1.195, 0.345, 0.076, 0.023, -6.0, 2.6, 0.0, [0.0, 1.24, -2.24]),
            },
            "lichter": {
                "front": [[0.69, 0.72, 2.13, 0.14], [-0.69, 0.72, 2.13, 0.14]],
                "rueck": [[0.69, 0.69, -2.18, 0.12], [-0.69, 0.69, -2.18, 0.12]],
                "brems": [[0.69, 0.69, -2.18, 0.13], [-0.69, 0.69, -2.18, 0.13]],
            },
            "physik": {
                "masse": 1465.0, "gefedert": 1350.0, "schwerpunktHoehe": 0.42,
                "a": 1.24, "b": 1.25, "massenVerteilung": 0.56,
                "lenkGrad": 42.0, "bremsVorn": 0.59,
                "cw": 0.40, "cx": 0.40, "stirnflaeche": 1.92,
                "abtrieb": 0.02, "auftriebVorn": 0.01, "auftriebHinten": 0.02,
                "fluegelVorn": 0.0, "fluegelHinten": 0.0,
                "leistungKw": 210.0, "antrieb": "rwd",
                "leerlauf": 800.0, "begrenzer": 6000.0,
                "feder": {
                    "vorn": {"k": 76000, "druck": 6800, "zug": 10200, "weg": 0.115, "stab": 26000},
                    "hinten": {"k": 82000, "druck": 7200, "zug": 10800, "weg": 0.115, "stab": 22000},
                },
            },
            "steckbrief": {
                "charakter": {
                    "de": "Britischer Silver-Birch-Grand-Tourer von 1964 mit handgeformter Alu-Karosserie, verchromten Speichenrädern und kultiviertem 4-Liter-Reihensechser.",
                    "en": "Iconic 1964 Silver Birch British grand tourer with hand-formed aluminum coachwork, gleaming chrome wire wheels and a silky 4.0 L DOHC inline-six.",
                    "es": "Gran turismo británico Silver Birch de 1964 con carrocería artesanal de aluminio, llantas de radios cromados y seis cilindros de 4,0 litros.",
                },
                "motor": {
                    "de": "4,0 l DOHC Reihen-Sechszylinder (286 PS / 210 kW)",
                    "en": "4.0 L DOHC Inline-6 (286 hp / 210 kW)",
                    "es": "4,0 L DOHC 6 en línea (286 CV / 210 kW)",
                },
                "daten": {"hubraum": 4.0, "ps": 286},
            },
        },
        "torero_85": {
            "id": "torero_85",
            "name": "Torero 85 Keil (1985)",
            "orig_title": "Lamborghini Countach 1985",
            "author": "Denko45",
            "author_url": "https://sketchfab.com/Denko45",
            "viewer_url": "https://sketchfab.com/3d-models/lamborghini-countach-1985-free-download-999a8229d4ef43db9003377be41732b9",
            "quelle": "Sketchfab: CC BY 4.0 Community Asset by Denko45 (siehe LIZENZ.txt)",
            "lizenz": "CC BY 4.0 (siehe LIZENZ.txt)",
            "license_full": "CC Attribution 4.0 International (CC BY 4.0)",
            "src": os.path.join(work_dir, "barn_torero_85", "barn_torero_85.glb"),
            "target_len": 4.20,
            "paint_rgb": (7, 8, 10),  # Deep glossy obsidian black
            "plate": "CC-085",
            "plate_dark": False,
            # Flush over rear license plate recess
            "extra_plates": [
                ((0.0, 0.446, -1.992), 0.46, 0.100, False, 3.0),
            ],
            "mu": 1.18,
            "haube": {"vor": 0.78, "hoch": 0.94},
            "vr_eye": [0.356, 0.875, 0.030],
            "cockpit_fov": 68,
            "cockpit_neig": 3.2,
            "sw_faktor": 2.9,
            "has_native_cockpit": True,
            "add_center_mirror_housing": True,
            "native_dials": [
                # Exact measured 6 native Veglia dials in Torero 85 (app coords, 6mm proud of z=+0.670!)
                (0.459, 0.699, 0.662, 0.031, waveB.UV_CL_TACH, 2.0),
                (0.267, 0.699, 0.662, 0.031, waveB.UV_CL_SPEEDO, 2.0),
                (0.390, 0.718, 0.662, 0.016, waveB.UV_CL_OIL, 2.0),
                (0.328, 0.718, 0.662, 0.016, waveB.UV_CL_WATER, 2.0),
                (0.520, 0.689, 0.662, 0.016, waveB.UV_CL_FUEL, 2.0),
                (0.202, 0.684, 0.662, 0.016, waveB.UV_CL_OIL, 2.0),
            ],
            "mirrors": {
                "L": (0.892, 0.840, 0.718, 0.044, 0.025, 18.0, 2.6, 0.0, [0.965, 0.840, 0.695]),
                "R": (-0.892, 0.840, 0.718, 0.044, 0.025, -18.0, 2.6, 0.0, [-0.965, 0.840, 0.695]),
                "M": (0.000, 0.992, 0.365, 0.072, 0.021, -6.0, 2.6, 0.0, [0.0, 1.04, -2.08]),
            },
            "lichter": {
                "front": [[0.65, 0.67, 1.68, 0.13], [-0.65, 0.67, 1.68, 0.13]],
                "rueck": [[0.61, 0.67, -2.07, 0.13], [-0.61, 0.67, -2.07, 0.13]],
                "brems": [[0.61, 0.67, -2.07, 0.14], [-0.61, 0.67, -2.07, 0.14]],
            },
            "physik": {
                "masse": 1490.0, "gefedert": 1380.0, "schwerpunktHoehe": 0.30,
                "a": 1.42, "b": 1.03, "massenVerteilung": 0.72,
                "lenkGrad": 38.0, "bremsVorn": 0.56,
                "cw": 0.42, "cx": 0.42, "stirnflaeche": 1.92,
                "abtrieb": 0.22, "auftriebVorn": 0.08, "auftriebHinten": 0.20,
                "fluegelVorn": 0.02, "fluegelHinten": 0.18,
                "leistungKw": 335.0, "antrieb": "rwd",
                "leerlauf": 950.0, "begrenzer": 7600.0,
                "feder": {
                    "vorn": {"k": 145000, "druck": 10800, "zug": 16500, "weg": 0.080, "stab": 54000},
                    "hinten": {"k": 165000, "druck": 12200, "zug": 18200, "weg": 0.080, "stab": 48000},
                },
            },
            "steckbrief": {
                "charakter": {
                    "de": "Tiefschwarzer 80er-Keil-Supersportwagen mit goldenen Telefonscheiben-Felgen, gewaltigem V12-Mittelmotor, Heckflügel und rotem Leder-Cockpit.",
                    "en": "Obsidian-black 1980s Italian wedge supercar on gold telephone-dial wheels, howling mid-mounted V12, dramatic rear wing and crimson leather cabin.",
                    "es": "Superdeportivo italiano en cuña negro obsidiana de los 80 con llantas doradas, V12 central, gran alerón trasero e interior en cuero rojo.",
                },
                "motor": {
                    "de": "5,2 l V12 Vierventiler (455 PS / 335 kW)",
                    "en": "5.2 L Quad-Valve V12 (455 hp / 335 kW)",
                    "es": "5,2 L V12 4 válvulas (455 CV / 335 kW)",
                },
                "daten": {"hubraum": 5.2, "ps": 455},
            },
        },
    }


# ==============================================================================
# Proof Sheet Renderer (from EXPORTED auto.bin + cockpit.bin!)
# ==============================================================================
def _render_proof_sheet_from_exported(cid, out_dir, proof_path, samples=32):
    """Renders 2x2 Cycles verification proof sheet directly from EXPORTED auto.bin + cockpit.bin:
      TL: Hero 3/4 Front-Left   | TR: Hero 3/4 Rear-Right
      BL: Side Profile on Y=0   | BR: Real Driver-Eye Cockpit View (from vr_eye with cockpit.bin active!)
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

    # Build cockpit.bin parts (hidden in exterior shots, shown in driver-eye cockpit shot!)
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
        elif rol == "cockpit_emissive" and os.path.isfile(tex_path):
            mat = ve.make_material(f"ck_em_{i}", tex_path, "anbau", img_cache)
            nt_m = mat.node_tree
            bsdf = nt_m.nodes.get("Principled BSDF")
            tex_n = next((n for n in nt_m.nodes if n.type == "TEX_IMAGE"), None)
            if bsdf and tex_n and "Emission Color" in bsdf.inputs:
                nt_m.links.new(tex_n.outputs["Color"], bsdf.inputs["Emission Color"])
                bsdf.inputs["Emission Strength"].default_value = 1.4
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

    # Ground plane at exact Z = 0.0
    bpy.ops.mesh.primitive_plane_add(size=40.0, location=(c.x, c.y, 0.0))
    floor = bpy.context.active_object
    fm = bpy.data.materials.new("ProofFloor")
    fm.use_nodes = True
    fb = fm.node_tree.nodes.get("Principled BSDF")
    fb.inputs["Base Color"].default_value = (0.26, 0.28, 0.31, 1.0)
    fb.inputs["Roughness"].default_value = 0.48
    floor.data.materials.append(fm)

    def add_area(name, loc, tgt, energy, sx, sy, col):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.shape = "RECTANGLE"; ld.size = sx; ld.size_y = sy
        ld.energy = energy; ld.color = col
        lo_o = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(lo_o)
        lo_o.location = loc
        ve.look_at(lo_o, tgt)
        return lo_o

    add_area("KeyFL", (c.x + 4.4, c.y + 3.6, c.z + 3.8), c, 1250, 4.5, 2.5, (1.0, 0.97, 0.92))
    add_area("FillFR", (c.x + 3.8, c.y - 4.6, c.z + 2.6), c, 720, 4.5, 2.5, (0.86, 0.92, 1.0))
    add_area("RimRear", (c.x - 4.8, c.y - 2.6, c.z + 3.0), c, 900, 4.5, 2.2, (0.94, 0.97, 1.0))
    add_area("TopSoft", (c.x, c.y, c.z + 4.2), c, 650, 5.0, 2.4, (1.0, 0.99, 0.97))

    pt_d = bpy.data.lights.new("CockpitFill", type="POINT")
    pt_d.energy = 24.0
    pt_d.shadow_soft_size = 0.25
    pt_d.color = (1.0, 0.98, 0.94)
    ck_light = bpy.data.objects.new("CockpitFill", pt_d)
    scene.collection.objects.link(ck_light)
    eye_app = cj["vr_eye"]
    eye_bl = Vector((eye_app[2], eye_app[0], eye_app[1]))
    ck_light.location = eye_bl + Vector((0.20, -0.22, 0.08))
    ck_light.hide_render = True

    cam_d = bpy.data.cameras.new("Cam")
    cam_d.sensor_width = 36.0
    cam_d.clip_start = 0.03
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
        tp = os.path.join(tempfile.gettempdir(), f"bf_proof_{cid}_{os.getpid()}.png")
        scene.render.filepath = tp
        bpy.ops.render.render(write_still=True)
        im = Image.open(tp).convert("RGB")
        try:
            os.remove(tp)
        except OSError:
            pass
        return im

    im_fl = shoot((c.x + span * 1.12, c.y + span * 1.04, c.z + sz.z * 0.44), (c.x, c.y, c.z - sz.z * 0.02), 50.0)
    im_rr = shoot((c.x - span * 1.12, c.y - span * 1.04, c.z + sz.z * 0.48), (c.x, c.y, c.z - sz.z * 0.02), 50.0)
    im_side = shoot((c.x, c.y - span * 2.26, lo_v.z + sz.z * 0.42), (c.x, c.y, lo_v.z + sz.z * 0.42), 75.0)

    # Driver-eye cockpit shot
    for ob in ext_only_objs:
        ob.hide_render = True
    for ob in ck_only_objs:
        ob.hide_render = False
    ck_light.hide_render = False
    neig_rad = math.radians(float(cj.get("cockpitNeig", 3.5)))
    fov_v = math.radians(float(cj.get("cockpitFov", 68)))
    ck_lens = 20.25 / (2.0 * math.tan(fov_v * 0.5))
    ck_tgt = eye_bl + Vector((20.0, 0.0, -20.0 * math.tan(neig_rad)))
    im_ck = shoot(eye_bl, ck_tgt, ck_lens)

    sheet = Image.new("RGB", (1280, 720), (16, 18, 22))
    sheet.paste(im_fl, (0, 0))
    sheet.paste(im_rr, (640, 0))
    sheet.paste(im_side, (0, 360))
    sheet.paste(im_ck, (640, 360))
    dr = ImageDraw.Draw(sheet)
    f_lbl = _font(17)
    for txt, xy in [
        (f"{cid} | 3/4 FRONT", (12, 10)),
        ("3/4 REAR", (652, 10)),
        ("SIDE PROFILE (Y=0 GROUND)", (12, 370)),
        (f"DRIVER-EYE COCKPIT (vr_eye={eye_app})", (652, 370)),
    ]:
        dr.rectangle([xy[0] - 4, xy[1] - 2, xy[0] + len(txt) * 10 + 12, xy[1] + 24], fill=(12, 14, 18))
        dr.text(xy, txt, font=f_lbl, fill=(242, 246, 252))

    os.makedirs(os.path.dirname(os.path.abspath(proof_path)), exist_ok=True)
    sheet.save(proof_path)
    print(f"  PROOF SAVED ({dev}): {proof_path}", flush=True)


# ==============================================================================
# Main Per-Car Import Pipeline
# ==============================================================================
def _pack_perf_k16(out_dir):
    pj = os.path.join(out_dir, "auto_perf.json")
    pb = os.path.join(out_dir, "auto_perf.bin")
    meta, E, I = bin_kompakt.lesen(pj, pb)
    alt = os.path.getsize(pb)
    meta_k, raw_k = bin_kompakt.packen(meta, E, I)
    # Guarantee NO haube property in auto_perf.json!
    meta_k.pop("haube", None)
    with open(pb, "wb") as f:
        f.write(raw_k)
    with open(pj, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_k, f, ensure_ascii=False, indent=1)
    print(f"  PACKED auto_perf.bin k16: {alt/1e3:.1f} KB -> {len(raw_k)/1e3:.1f} KB", flush=True)
    return len(raw_k)


def _measure_lights(body_objs, fl_c, rl_c, hi, fallback_lights):
    front_pts, rear_pts = [], []
    for o in body_objs:
        r = o.get("_bf_role", "")
        if r not in ("scheinwerfer", "scheinwerferglas", "ruecklicht"):
            continue
        _, _, c, _ = _obj_vbbox_bl(o)
        if r in ("scheinwerfer", "scheinwerferglas") and c.y < fl_c.y - 0.12:
            front_pts.append(o)
        elif r == "ruecklicht" and c.y > rl_c.y + 0.12:
            rear_pts.append(o)

    lichter = {k: [list(x) for x in v] for k, v in fallback_lights.items()}
    if front_pts:
        flo, fhi = _exact_vbounds_bl(front_pts)
        y_f = flo.y
        z_f = (flo.z + fhi.z) * 0.5
        x_f = max(0.48, min(hi.x - 0.14, max(abs(flo.x), abs(fhi.x)) - 0.10))
        lichter["front"] = [
            [round(x_f, 3), round(z_f, 3), round(-y_f - 0.02, 3), 0.13],
            [round(-x_f, 3), round(z_f, 3), round(-y_f - 0.02, 3), 0.13],
        ]
    if rear_pts:
        rlo, rhi = _exact_vbounds_bl(rear_pts)
        y_r = rhi.y
        z_r = (rlo.z + rhi.z) * 0.5
        x_r = max(0.44, min(hi.x - 0.14, max(abs(rlo.x), abs(rhi.x)) - 0.12))
        lichter["rueck"] = [
            [round(x_r, 3), round(z_r, 3), round(-y_r + 0.02, 3), 0.12],
            [round(-x_r, 3), round(z_r, 3), round(-y_r + 0.02, 3), 0.12],
        ]
        lichter["brems"] = [
            [round(x_r, 3), round(z_r, 3), round(-y_r + 0.02, 3), 0.14],
            [round(-x_r, 3), round(z_r, 3), round(-y_r + 0.02, 3), 0.14],
        ]
    return lichter


def process_car(cfg, proof_dir, skip_render=False, samples=32):
    cid = cfg["id"]
    out_dir = os.path.join(AUTOS_DIR, cid)
    os.makedirs(out_dir, exist_ok=True)
    # Clean target directory before fresh export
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

    # Drop obvious brand-only / junk objects BEFORE global normalization
    keep_pre = []
    for o in all_meshes:
        nm = o.name
        mn = _mat_name(o)
        ml = mn.lower()
        drop = False
        if cid == "boxer_950":
            # Drop hood Porsche crest (emblem), 4 caliper badges (badge), and PORSCHE defrost decal (defrost_lines)
            if ml in ("emblem", "badge", "defrost_lines"):
                drop = True
        elif cid == "mercora_300":
            # Drop hood Mercedes-Benz badge (Object_5/6 -> Material.001/002) & blank black plate boxes (Object_3 -> material)
            if mn in ("Material.001", "Material.002", "material"):
                drop = True
        if drop:
            print(f"  [DROP] {cid}: dropped brand/replaced object {nm} ({mn})", flush=True)
            o.hide_render = True
            o.hide_viewport = True
            continue
        keep_pre.append(o)

    # Normalize to exact real-world length (Blender Z-up: nose -Y, left +X, up +Z) using exact vertex bounds!
    lo0, hi0 = _exact_vbounds_bl(keep_pre)
    scale_f = cfg["target_len"] / max(1e-5, hi0.y - lo0.y)
    center_xy = Vector(((lo0.x + hi0.x) * 0.5, (lo0.y + hi0.y) * 0.5, lo0.z))
    norm_m = Matrix.Diagonal((scale_f, scale_f, scale_f, 1.0)) @ Matrix.Translation(-center_xy)
    for o in keep_pre:
        o.matrix_world = norm_m @ o.matrix_world
    bpy.context.view_layer.update()
    print(f"  Normalized scale={scale_f:.4f} -> target_len={cfg['target_len']:.2f}m", flush=True)

    # ---- PER-CAR SURGICAL DEBRANDING, ROLE CLASSIFICATION & WHEEL SEPARATION ----
    wheel_groups = {"fl": [], "fr": [], "rl": [], "rr": []}
    body_objs = []
    native_int_srcs = []
    native_sw_objs = []
    extra_body_parts = []  # (info_dict, E, I) for clean beveled license plates / classic grille bar / ext interior!

    if cid == "boxer_950":
        for o in keep_pre:
            mn = _mat_name(o)
            ml = mn.lower()
            if ml in ("tyre", "inner_rim", "outer_rim", "wheel_black", "material_14", "rotor", "material"):
                _, _, c, _ = _obj_vbbox_bl(o)
                q = ("fl" if c.x > 0 else "fr") if c.y < 0 else ("rl" if c.x > 0 else "rr")
                o["_bf_role"] = "rad"
                if ml == "material":
                    o["_bf_tex_key"] = "hubcap_clean"
                elif ml == "tyre":
                    o["_bf_tex_key"] = "tire"
                elif ml in ("inner_rim", "outer_rim", "material_14"):
                    o["_bf_tex_key"] = f"rim_{ml}"
                wheel_groups[q].append(o)
            elif ml == "body":
                o["_bf_role"] = "karosserie"
                body_objs.append(o)
            elif ml == "window":
                o["_bf_role"] = "glas"
                body_objs.append(o)
            elif ml == "headlights":
                o["_bf_role"] = "scheinwerfer"
                body_objs.append(o)
            elif ml == "lightgalsss":
                # Split front round headlight covers -> scheinwerferglas, front bumper turns -> anbau, rear full lightbar -> ruecklicht!
                parts = _split_mesh_by_fn(
                    o,
                    lambda c: "scheinwerferglas" if (c.y < -1.50 and c.z > 0.49) else ("anbau" if c.y < 0.0 else "ruecklicht"),
                )
                for k, po in parts.items():
                    po["_bf_role"] = k
                    body_objs.append(po)
            elif ml in ("dorrmat", "cloth", "plasticmat", "seatleathermat", "bump_plastic", "headliner"):
                o["_bf_role"] = "anbau"
                native_int_srcs.append(o)
                body_objs.append(o)
            else:
                o["_bf_role"] = "anbau"
                body_objs.append(o)

    elif cid == "mercora_300":
        # Measure wheel split Y midpoint
        o_tire = next(o for o in keep_pre if _mat_name(o) == "tire")
        _, _, tc, _ = _obj_vbbox_bl(o_tire)
        mid_wy = tc.y

        for o in keep_pre:
            mn = _mat_name(o)
            if mn in ("tire", "mid-chrome"):
                parts = _split_mesh_by_fn(
                    o,
                    lambda c, my=mid_wy: ("fl" if c.x > 0 else "fr") if c.y < my else ("rl" if c.x > 0 else "rr"),
                )
                for q, po in parts.items():
                    po["_bf_role"] = "rad"
                    po["_bf_tex_key"] = "tire" if mn == "tire" else "rim_chrome"
                    wheel_groups[q].append(po)
            elif mn == "main_color":
                o["_bf_role"] = "karosserie"
                body_objs.append(o)
            elif mn == "Material.004":
                o["_bf_role"] = "glas"
                body_objs.append(o)
            elif mn == "Material":
                o["_bf_role"] = "scheinwerferglas"
                body_objs.append(o)
            elif mn == "Material.006":
                o["_bf_role"] = "ruecklicht"
                body_objs.append(o)
            elif mn == "chrome":
                # Strip 100% of ALL 3D Mercedes 3-pointed stars (grille + rear trunk + all 4 hubcap stars) AND "300 SL" script!
                if o.name == "Object_12":
                    o = _strip_islands_in_place(
                        o,
                        lambda nf, c, sz, lo, hi: (
                            (abs(c.x) < 0.135 and 0.33 < c.y < 0.56 and c.z > 2.12)  # front grille 3-pointed star + ring!
                            or (abs(c.x) < 0.16 and 0.60 < c.y < 0.78 and -2.02 < c.z < -1.82)  # rear "300 SL" script + rear trunk star!
                            or (abs(c.x) > 0.70 and c.y < 0.54 and max(sz) < 0.25)  # all 4 wheel-hub 3-pointed stars!
                        ),
                        label="mercora_300_stars_and_script",
                    )
                if o.name == "Object_13":
                    # Split front round headlight inner reflectors out as scheinwerfer!
                    parts = _split_mesh_by_fn(
                        o,
                        lambda c: "scheinwerfer" if (c.y < -2.05 and abs(c.x) > 0.50 and c.z > 0.48) else "anbau",
                    )
                    for k, po in parts.items():
                        po["_bf_role"] = k
                        po["_bf_tex_key"] = "chrome" if k == "anbau" else "headlight_refl"
                        body_objs.append(po)
                else:
                    o["_bf_role"] = "anbau"
                    o["_bf_tex_key"] = "chrome"
                    body_objs.append(o)
            elif mn in ("Material.003", "Material.005"):
                o["_bf_role"] = "anbau"
                o["_bf_tex_key"] = "amber_lamp"
                body_objs.append(o)
            else:
                # Strip crude blocking interior dash/cabin wall inside Object_11 ('black') so bespoke Gullwing VR cockpit & 5 VDO gauges shine 100% clear!
                if mn == "black":
                    o = _strip_islands_in_place(
                        o,
                        lambda nf, c, sz, lo, hi: (abs(c.x) < 0.65 and 0.35 < c.y < 1.15 and -0.95 < c.z < 0.45),
                        label="mercora_300_old_black_dash",
                    )
                o["_bf_role"] = "anbau"
                o["_bf_tex_key"] = "dark_trim"
                body_objs.append(o)

        # Add clean smooth chrome center horizontal grille bar bridging the stripped star gap (ZERO star!)
        pb_gbar = waveB.PartBuilder("Ext_mercora_300_Chrome_GrilleBar", rough=0.14, metal=0.92)
        pb_gbar.add_box((0.0, 0.443, 2.148), (0.310, 0.028, 0.048), waveB.T_ALU, bevel=0.006, segs=2)
        pb_gbar.add_box((0.0, 0.443, 2.172), (0.118, 0.044, 0.020), waveB.T_ALU, bevel=0.008, segs=2)
        Egb, Igb = pb_gbar.finalize_to_arrays()
        tex_chr = _ensure_solid_tex(out_dir, f"tx_{cid}_chrome.webp", (218, 222, 228))
        extra_body_parts.append(({"name": "Ext_mercora_300_Chrome_GrilleBar", "rolle": "anbau", "gruppe": "auto", "tex": tex_chr}, Egb, Igb))

    elif cid == "kurogane_280":
        # Measure tire Y midpoint & isolate straight wheel geometry
        o_tire = next(o for o in keep_pre if _mat_name(o) == "SSR_Tire")
        _, _, tc, _ = _obj_vbbox_bl(o_tire)
        mid_wy = tc.y

        for o in keep_pre:
            mn = _mat_name(o)
            if mn == "SSR_Rim":
                _, _, c, _ = _obj_vbbox_bl(o)
                q = ("fl" if c.x > 0 else "fr") if c.y < mid_wy else ("rl" if c.x > 0 else "rr")
                o["_bf_role"] = "rad"
                o["_bf_tex_key"] = "rim_ssr"
                wheel_groups[q].append(o)
            elif mn == "SSR_Tire":
                parts = _split_mesh_by_fn(
                    o,
                    lambda c, my=mid_wy: ("fl" if c.x > 0 else "fr") if c.y < my else ("rl" if c.x > 0 else "rr"),
                )
                for q, po in parts.items():
                    po["_bf_role"] = "rad"
                    po["_bf_tex_key"] = "tire"
                    wheel_groups[q].append(po)
            elif mn == "280z_CarPaint":
                o["_bf_role"] = "karosserie"
                body_objs.append(o)
            elif mn == "280z_Windows":
                o["_bf_role"] = "glas"
                body_objs.append(o)
            elif mn == "280z_Blackout":
                # Strip upper window blackout backing shells (y_app > 0.72) so cabin glass is 100% transparent!
                o = _strip_islands_in_place(
                    o,
                    lambda nf, c, sz, lo, hi: (c.y > 0.72),
                    label="kurogane_280_window_blackout",
                )
                o["_bf_role"] = "anbau"
                body_objs.append(o)
            elif mn in ("280z_Chrome", "280z_Plastic"):
                # Strip C-pillar "Z" emblem badges at (|x| ~ 0.65, y_app ~ 0.94, z_app ~ -1.45)!
                o = _strip_islands_in_place(
                    o,
                    lambda nf, c, sz, lo, hi: (abs(c.x) > 0.56 and 0.85 < c.y < 1.03 and -1.55 < c.z < -1.35 and max(sz) < 0.14),
                    label=f"kurogane_280_cpillar_badge_{mn}",
                )
                o["_bf_role"] = "anbau"
                if mn == "280z_Chrome":
                    o["_bf_tex_key"] = "chrome"
                body_objs.append(o)
            elif mn == "280z_Headlight_lamp":
                o["_bf_role"] = "scheinwerfer"
                body_objs.append(o)
            elif mn in ("280z_Brake_lamp", "280z_Reverse_lamp"):
                o["_bf_role"] = "ruecklicht"
                body_objs.append(o)
            elif mn == "280z_Lens":
                parts = _split_mesh_by_fn(o, lambda c: "scheinwerferglas" if c.y < 0.0 else "ruecklicht")
                for k, po in parts.items():
                    po["_bf_role"] = k
                    body_objs.append(po)
            elif mn == "280z_Turnsignal_lamp":
                parts = _split_mesh_by_fn(o, lambda c: "anbau" if c.y < 0.0 else "ruecklicht")
                for k, po in parts.items():
                    po["_bf_role"] = k
                    body_objs.append(po)
            elif mn == "280z_Brakes":
                # Straighten the steered front brake rotors so they align 100% inside the straightened front wheels!
                bparts = _split_mesh_by_fn(
                    o,
                    lambda c, my=mid_wy: ("fl" if c.x > 0 else "fr") if c.y < my else ("rl" if c.x > 0 else "rr"),
                )
                for q, po in bparts.items():
                    if q in ("fl", "fr"):
                        _straighten_wheel_group_bl([po])
                    po["_bf_role"] = "anbau"
                    body_objs.append(po)
            else:
                o["_bf_role"] = "anbau"
                body_objs.append(o)

        # Straighten ALL 4 wheels (removes the 30-deg steering turn on front wheels + camber wobble!)
        for q in ("fl", "fr", "rl", "rr"):
            _straighten_wheel_group_bl(wheel_groups[q])

    elif cid == "archer_64":
        # Clean per-object role & material assignment from exact 41-object X-ray!
        PAINT_OBJS = {"Object_4", "Object_5", "Object_9", "Object_11", "Object_13", "Object_49"}
        GLASS_OBJS = {"Object_15", "Object_25", "Object_39"}
        CHROME_OBJS = {"Object_17", "Object_19", "Object_27", "Object_33", "Object_35", "Object_37", "Object_43", "Object_45", "Object_47"}
        DARK_OBJS = {"Object_29", "Object_31", "Object_41", "Object_51"}
        FRONT_WHEEL_TIRE = {"Object_53"}
        FRONT_WHEEL_HUB = {"Object_55", "Object_57", "Object_64"}
        FRONT_WHEEL_SPOKES = {"Object_59", "Object_60", "Object_61", "Object_62"}
        REAR_WHEEL_TIRE = {"Object_66"}
        REAR_WHEEL_RIM = {"Object_68", "Object_70", "Object_72", "Object_74", "Object_75", "Object_76", "Object_77"}

        for o in keep_pre:
            nm = o.name
            if nm in PAINT_OBJS:
                o["_bf_role"] = "karosserie"
                body_objs.append(o)
            elif nm in GLASS_OBJS:
                o["_bf_role"] = "glas"
                body_objs.append(o)
            elif nm == "Object_7":
                o["_bf_role"] = "scheinwerferglas"
                body_objs.append(o)
            elif nm == "Object_21":
                o["_bf_role"] = "scheinwerfer"
                o["_bf_tex_key"] = "headlight_refl"
                body_objs.append(o)
            elif nm == "Object_23":
                o["_bf_role"] = "ruecklicht"
                # Keeps Image_0 atlas UV for authentic 3-stack red/amber/clear taillights!
                body_objs.append(o)
            elif nm in CHROME_OBJS:
                o["_bf_role"] = "anbau"
                o["_bf_tex_key"] = "chrome"
                body_objs.append(o)
            elif nm in DARK_OBJS:
                o["_bf_role"] = "anbau"
                o["_bf_tex_key"] = "dark_trim"
                body_objs.append(o)
            elif nm in FRONT_WHEEL_TIRE or nm in FRONT_WHEEL_HUB or nm in FRONT_WHEEL_SPOKES:
                tk_w = "tire" if nm in FRONT_WHEEL_TIRE else ("rim_hub" if nm in FRONT_WHEEL_HUB else "rim_spokes")
                parts = _split_mesh_by_fn(o, lambda c: "fl" if c.x > 0 else "fr")
                for q, po in parts.items():
                    po["_bf_role"] = "rad"
                    po["_bf_tex_key"] = tk_w
                    wheel_groups[q].append(po)
            elif nm in REAR_WHEEL_TIRE or nm in REAR_WHEEL_RIM:
                is_t = nm in REAR_WHEEL_TIRE
                parts = _split_mesh_by_fn(o, lambda c: "rl" if c.x > 0 else "rr")
                for q, po in parts.items():
                    po["_bf_role"] = "rad"
                    po["_bf_tex_key"] = "tire" if is_t else "rim_chrome"
                    wheel_groups[q].append(po)
            else:
                o["_bf_role"] = "anbau"
                body_objs.append(o)

    elif cid == "torero_85":
        for o in keep_pre:
            nl = o.name.lower()
            if "front_wheels" in nl:
                parts = _split_mesh_by_fn(o, lambda c: "fl" if c.x > 0 else "fr")
                for q, po in parts.items():
                    po["_bf_role"] = "rad"
                    wheel_groups[q].append(po)
            elif "rear_wheels" in nl:
                parts = _split_mesh_by_fn(o, lambda c: "rl" if c.x > 0 else "rr")
                for q, po in parts.items():
                    po["_bf_role"] = "rad"
                    wheel_groups[q].append(po)
            elif "carcase" in nl:
                o["_bf_role"] = "karosserie"
                body_objs.append(o)
            elif "steer" in nl:
                o["_bf_role"] = "anbau"
                native_sw_objs.append(o)
                native_int_srcs.append(o)
                body_objs.append(o)
            elif "interier" in nl:
                o["_bf_role"] = "anbau"
                native_int_srcs.append(o)
                body_objs.append(o)
            elif "glass" in nl:
                # Split front headlight/driving lenses -> scheinwerferglas, rear taillights -> ruecklicht, cabin glass -> glas!
                parts = _split_mesh_by_fn(
                    o,
                    lambda c: "scheinwerferglas" if c.y < -1.52 else ("ruecklicht" if c.y > 1.92 else "glas"),
                )
                for k, po in parts.items():
                    po["_bf_role"] = k
                    # Drop duplicate inner cabin glass layers (keep single outer pane for crystal clarity!)
                    if k == "glas":
                        po = _strip_islands_in_place(
                            po,
                            lambda nf, c, sz, lo, hi: (
                                # Inner windshield sheet sits ~4mm lower than outer sheet
                                (nf == 100 and hi.y < 1.069)
                                or (nf in (30, 24, 20, 13) and hi.y < 1.054 and lo.y < 0.925 and hi.y > 0.930)
                            ),
                            label="torero_85_inner_glass",
                        )
                    body_objs.append(po)
            elif "others" in nl:
                # Strip 3D nose Lamborghini bull badge, 3D rear deck script/emblems, AND Bertone side sill badges!
                o = _strip_islands_in_place(
                    o,
                    lambda nf, c, sz, lo, hi: (
                        (abs(c.x) < 0.04 and 0.40 < c.y < 0.48 and c.z > 1.92)  # nose bull shield!
                        or (abs(c.x) < 0.38 and 0.56 < c.y < 0.75 and c.z < -2.04)  # rear Lamborghini/Countach 3D script!
                        or (abs(c.x) > 0.92 and 0.38 < c.y < 0.45 and -0.58 < c.z < -0.35 and max(sz) < 0.20)  # Bertone side badges!
                    ),
                    label="torero_85_3d_badges",
                )
                # Split out front pop-up headlight reflectors -> scheinwerfer, rear taillight housings -> ruecklicht!
                parts = _split_mesh_by_fn(
                    o,
                    lambda c: (
                        "scheinwerfer"
                        if (c.y < -1.58 and c.z > 0.57 and abs(c.x) > 0.44)
                        else ("ruecklicht" if (c.y > 2.02 and 0.52 < c.z < 0.80 and abs(c.x) > 0.40) else "anbau")
                    ),
                )
                for k, po in parts.items():
                    po["_bf_role"] = k
                    body_objs.append(po)
            else:
                o["_bf_role"] = "anbau"
                body_objs.append(o)

    assert wheel_groups["fl"] and wheel_groups["rl"], f"Missing FL/RL wheels on {cid}"

    # Join wheel sub-objects per quadrant cleanly (preserving Tire vs Rim separation for crisp vorschau_einheitlich shaders!)
    for q in ("fl", "fr", "rl", "rr"):
        if not wheel_groups[q]:
            continue
        by_key = {}
        for o in wheel_groups[q]:
            tk = o.get("_bf_tex_key") or _mat_name(o)
            by_key.setdefault(tk, []).append(o)
        joined = []
        for mi, (tk, lst) in enumerate(sorted(by_key.items())):
            tl = tk.lower()
            if "tire" in tl or "tyre" in tl:
                wname = f"Wheel_{cid}_{q}_Tire"
            elif "rim" in tl or "chrome" in tl or "material_14" in tl:
                wname = f"Wheel_{cid}_{q}_Rim_{mi}"
            else:
                wname = f"Wheel_{cid}_{q}_{mi}"
            jo = _join_objects(lst, wname)
            jo["_bf_role"] = "rad"
            if lst[0].get("_bf_tex_key"):
                jo["_bf_tex_key"] = lst[0]["_bf_tex_key"]
            joined.append(jo)
        wheel_groups[q] = joined

    bpy.context.view_layer.update()
    render_objs = list(body_objs) + sum(wheel_groups.values(), [])

    def wheel_spec(objs_w):
        wlo, whi = _exact_vbounds_bl(objs_w)
        ctr = (wlo + whi) * 0.5
        diam = max(whi.y - wlo.y, whi.z - wlo.z)
        wid = max(0.14, whi.x - wlo.x)
        return ctr, diam, wid

    fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
    fr_c, _, _ = wheel_spec(wheel_groups["fr"])
    rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
    rr_c, _, _ = wheel_spec(wheel_groups["rr"])
    assert fl_c.y < -0.4 and fl_c.x > 0.40, f"Orientation check failed for {cid}: FL={fl_c}"
    assert rl_c.y > 0.4 and rl_c.x > 0.40, f"Orientation check failed for {cid}: RL={rl_c}"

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
        print(f"  Leveled rake {math.degrees(pitch):+.2f} deg", flush=True)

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

    # Brand-free texture exporter
    tex_cache = {}
    mat_idx_counter = [0]
    paint_tex_name = f"tx_{cid}_paint.webp"

    def get_tex(mat, role, obj_name="", tex_key=""):
        if role == "karosserie":
            if paint_tex_name not in tex_cache:
                Image.new("RGB", (512, 512), cfg["paint_rgb"]).save(
                    os.path.join(out_dir, paint_tex_name), "WEBP", quality=92, method=6
                )
                tex_cache[paint_tex_name] = paint_tex_name
            return paint_tex_name
        if role == "scheinwerferglas":
            return _ensure_solid_tex(out_dir, f"tx_{cid}_lightglass.webp", (234, 240, 248, 64))
        if role == "glas":
            return _ensure_solid_tex(out_dir, f"tx_{cid}_glass.webp", (202, 220, 234, 72))
        if tex_key == "chrome":
            return _ensure_solid_tex(out_dir, f"tx_{cid}_chrome.webp", (216, 220, 226))
        if tex_key in ("rim_chrome", "rim_hub", "rim_spokes"):
            return _ensure_solid_tex(out_dir, f"tx_{cid}_rim_chrome.webp", (212, 216, 222))
        if tex_key == "hubcap_clean":
            return _ensure_solid_tex(out_dir, f"tx_{cid}_hubcap.webp", (152, 156, 162))
        if tex_key == "tire" and cid in ("mercora_300", "archer_64"):
            return _ensure_solid_tex(out_dir, f"tx_{cid}_tire.webp", (28, 30, 34))
        if tex_key == "dark_trim":
            return _ensure_solid_tex(out_dir, f"tx_{cid}_trim_dark.webp", (26, 28, 32))
        if tex_key == "headlight_refl":
            return _ensure_solid_tex(out_dir, f"tx_{cid}_headlight_refl.webp", (236, 240, 246))
        if tex_key == "amber_lamp":
            return _ensure_solid_tex(out_dir, f"tx_{cid}_amber.webp", (232, 128, 18))
        return _export_brandfree_tex(cid, mat, out_dir, tex_cache, mat_idx_counter)

    # ---- EXTRACT NATIVE 3D INTERIOR & STEERING WHEEL BEFORE EXTERIOR DECIMATION ----
    native_int_objs = []
    rim_pts_all = []
    ext_interior_srcs = list(native_int_srcs)
    non_int_body = [o for o in body_objs if o not in set(native_int_srcs)]
    sw_pivot = sw_axis = sw_tilt = sw_radius = None

    if cfg["has_native_cockpit"]:
        if cid == "boxer_950":
            # Isolate steering wheel islands in Object_12 (app ctr ~ (+0.311, +0.784, +0.280))
            def sw_pred_950(nf, c, sz, lo, hi):
                return (
                    abs(c.x - 0.311) < 0.19
                    and 0.60 < c.y < 0.965
                    and 0.205 < c.z < 0.365
                    and max(sz) < 0.38
                )

            for o in native_int_srcs:
                sw_p, rest_p, rim_pts = _split_islands_predicate(o, sw_pred_950, suffix_m="sw", suffix_r="int")
                if sw_p is not None:
                    native_sw_objs.append(sw_p)
                if rest_p is not None:
                    native_int_objs.append(rest_p)
                if rim_pts and len(rim_pts) > len(rim_pts_all):
                    rim_pts_all = rim_pts
        elif cid == "torero_85":
            # Clone BOTH steering wheel and native interior BEFORE ext_interior_srcs joins/decimates originals!
            cloned_sw = []
            for o in native_int_srcs:
                me_c = o.data.copy()
                oc = bpy.data.objects.new(f"NativeCk_{cid}_{o.name[:16]}", me_c)
                oc.matrix_world = o.matrix_world.copy()
                bpy.context.collection.objects.link(oc)
                if o in native_sw_objs:
                    cloned_sw.append(oc)
                    co = np.empty(len(me_c.vertices) * 3, dtype=np.float32)
                    me_c.vertices.foreach_get("co", co)
                    M = np.array(oc.matrix_world, dtype=np.float64)
                    wp = co.reshape(-1, 3).astype(np.float64) @ M[:3, :3].T + M[:3, 3]
                    rim_pts_all = [_bl_to_app(Vector(p.tolist())) for p in wp]
                else:
                    native_int_objs.append(oc)
            native_sw_objs = cloned_sw

        assert native_sw_objs and rim_pts_all, f"{cid}: Failed to isolate native steering wheel!"
        sw_pivot, sw_axis, sw_tilt, sw_radius = _pca_wheel_axis_and_radius(rim_pts_all)
        print(f"  Isolated native SW: pivot={sw_pivot} axis={sw_axis} tilt={sw_tilt}deg R={sw_radius}m", flush=True)

    # ---- UNIFY PAINTED KAROSSERIE MESH ----
    karo_list = [o for o in non_int_body if o.get("_bf_role") == "karosserie"]
    other_ext = [o for o in non_int_body if o.get("_bf_role") != "karosserie"]
    karo_main = _join_objects(karo_list, f"Body_{cid}_Paint")
    karo_main["_bf_role"] = "karosserie"

    # Create compact exterior-visible interior parts for auto.bin (hidden in VR cockpit via cockpitAusblenden!)
    ext_int_objs = []
    if ext_interior_srcs:
        by_m = {}
        for o in ext_interior_srcs:
            by_m.setdefault(_mat_name(o), []).append(o)
        for idx, (mn, lst) in enumerate(sorted(by_m.items())):
            jo = _join_objects(lst, f"INT_ExtInterior_{cid}_{idx}")
            jo["_bf_role"] = "anbau"
            ext_int_objs.append(jo)

    # ---- EXTERIOR DECIMATION (auto.bin strictly <= 2.2 MB, glass-smooth karosserie!) ----
    if cid == "boxer_950":
        # 46k body -> ~26k silky smooth, 32k black trim -> ~6.5k, wheels -> crisp ~4.5k/axle
        _decimate_in_place(karo_main, 0.56)
        for o in other_ext:
            n = len(o.data.polygons)
            if n > 15000:
                _decimate_in_place(o, 0.20)
            elif n > 2000:
                _decimate_in_place(o, 0.42)
        for o in ext_int_objs:
            _decimate_in_place(o, 0.10 if len(o.data.polygons) > 3000 else 0.35)
        for q in ("fl", "rl"):
            for o in wheel_groups[q]:
                if len(o.data.polygons) > 1500:
                    _decimate_in_place(o, 0.44)
    elif cid == "mercora_300":
        # 28.4k body + 28k chrome -> ~1.8 MB total!
        _decimate_in_place(karo_main, 0.85)
        for o in other_ext:
            n = len(o.data.polygons)
            if n > 8000:
                _decimate_in_place(o, 0.42)
            elif n > 2500:
                _decimate_in_place(o, 0.65)
        for o in wheel_groups["fl"]:
            if len(o.data.polygons) > 2000:
                _decimate_in_place(o, 0.58)
    elif cid == "kurogane_280":
        # 20.4k body stays 100% undecimated!
        for o in other_ext:
            n = len(o.data.polygons)
            if n > 12000:
                _decimate_in_place(o, 0.36)
            elif n > 4000:
                _decimate_in_place(o, 0.52)
        for q in ("fl", "rl"):
            for o in wheel_groups[q]:
                if len(o.data.polygons) > 3000:
                    _decimate_in_place(o, 0.40)
    elif cid == "archer_64":
        # 858k -> ~50k tris (~2.02 MB)! 176k body -> ~24k smooth Silver Birch, 157k wire spokes -> ~3.2k!
        _decimate_in_place(karo_main, 0.135)
        for o in other_ext:
            n = len(o.data.polygons)
            if n > 4000:
                _decimate_in_place(o, 0.22)
            elif n > 1500:
                _decimate_in_place(o, 0.34)
            elif n > 700:
                _decimate_in_place(o, 0.50)
        for o in wheel_groups["fl"]:
            n = len(o.data.polygons)
            tk_w = o.get("_bf_tex_key", "")
            if "tire" in o.name.lower():
                _decimate_in_place(o, 0.34)
            elif tk_w == "rim_spokes" and n > 15000:
                _decimate_in_place(o, 3200.0 / float(n))
            elif tk_w == "rim_hub" and n > 1500:
                _decimate_in_place(o, 0.65)  # preserve crisp 3-ear chrome knock-off spinner!
            elif n > 800:
                _decimate_in_place(o, 0.45)
    elif cid == "torero_85":
        # 24.3k body stays ~21k!
        _decimate_in_place(karo_main, 0.88)
        for o in other_ext:
            n = len(o.data.polygons)
            if n > 15000:
                _decimate_in_place(o, 0.26)
            elif n > 3000:
                _decimate_in_place(o, 0.42)
        for o in ext_int_objs:
            _decimate_in_place(o, 0.10 if len(o.data.polygons) > 4000 else 0.35)
        for q in ("fl", "rl"):
            for o in wheel_groups[q]:
                if len(o.data.polygons) > 3000:
                    _decimate_in_place(o, 0.58)

    # Smart-UV-project karosserie AFTER decimation so UV islands have 100% clean gutters for 3D BVH PBR baking!
    _smart_uv_project_object(karo_main)

    bpy.context.view_layer.update()

    # Rename all exterior body objects cleanly to 100% brand-free names WITH shader hint tokens
    # (Chrome / Caliper / Exhaust / Matte so vorschau_einheitlich.py & Cycles render true metallic chrome!)
    for i, o in enumerate(other_ext):
        r = o.get("_bf_role", "anbau")
        tk = (o.get("_bf_tex_key") or "").lower()
        ml = _mat_name(o).lower()
        if tk == "chrome" or "chrome" in ml:
            tag = "Chrome"
        elif ml == "front" and cid == "boxer_950":
            tag = "Caliper"
        elif "exhaust" in ml or (cid == "mercora_300" and ml == "material.007"):
            tag = "Exhaust"
        elif tk == "dark_trim" or "black" in ml or "plastic" in ml:
            tag = "Schwarz"
        else:
            tag = r
        o.name = f"Ext_{cid}_{tag}_{i:02d}"

    # Add crisp beveled brand-free license plates (CC-950 / CC-300 / CC-280 / CC-064 / CC-085)
    plate_tex = _make_plate_tex(out_dir, f"tx_{cid}_plate.webp", cfg["plate"], dark_style=cfg.get("plate_dark", False))
    for pi, (pc, pw, ph, pfront, ppitch) in enumerate(cfg.get("extra_plates", [])):
        Ep, Ip = _make_plate_mesh_app(pc, pw, ph, facing_front=pfront, pitch_deg=ppitch)
        extra_body_parts.append(
            ({"name": f"Ext_{cid}_Plate_{pi}", "rolle": "anbau", "gruppe": "auto", "tex": plate_tex}, Ep, Ip)
        )

    # For hollow-cabin classics, add compact exterior-visible interior so clear glass looks rich from outside!
    ext_int_extra_names = []
    if not cfg["has_native_cockpit"]:
        for info_ei, E_ei, I_ei in _build_ext_visible_classic_interior(cid, cfg, out_dir):
            extra_body_parts.append((info_ei, E_ei, I_ei))
            ext_int_extra_names.append(info_ei["name"])

    final_body_objs = [karo_main] + other_ext + ext_int_objs
    all_render_objs = final_body_objs + wheel_groups["fl"] + wheel_groups["fr"] + wheel_groups["rl"] + wheel_groups["rr"]
    lo, hi = _exact_vbounds_bl(all_render_objs)
    _, khi = _exact_vbounds_bl([karo_main])

    # Export auto.bin & auto_perf.bin
    full_parts = []
    perf_parts = []
    shared_wheel = cid in ("mercora_300", "archer_64")
    body_tris_tot = sum(len(o.data.polygons) for o in final_body_objs)
    wheel_tris_l = sum(len(o.data.polygons) for o in (wheel_groups["fl"] if shared_wheel else (wheel_groups["fl"] + wheel_groups["rl"])))
    target_perf_body = max(11000, 22000 - min(wheel_tris_l, 9000))
    perf_ratio = min(0.65, max(0.20, float(target_perf_body) / max(1.0, body_tris_tot)))

    def append_obj_part(o, grp, role, tex_fn, extra_info, xform_extra=None):
        E, I = _extract_mesh_triangles_app(o, xform_extra=xform_extra)
        if E is None or len(I) < 3:
            return
        info = {"name": o.name[:48], "rolle": role, "gruppe": grp, "tex": tex_fn}
        info.update(extra_info)
        full_parts.append((info, E, I))
        if role in ("glas", "scheinwerferglas", "scheinwerfer", "ruecklicht") or len(o.data.polygons) < 350 or (grp == "rad" and len(o.data.polygons) < 3000):
            perf_parts.append((info, E, I))
        else:
            r_use = 0.48 if grp == "rad" else perf_ratio
            dec = base._decimate_copy(o, r_use)
            Ed, Id = _extract_mesh_triangles_app(dec, xform_extra=xform_extra)
            bpy.data.objects.remove(dec, do_unlink=True)
            if Ed is not None and len(Id) >= 3:
                perf_parts.append((info, Ed, Id))
            else:
                perf_parts.append((info, E, I))

    for o in final_body_objs:
        mat = o.data.materials[0] if o.data.materials else None
        role = o.get("_bf_role", "anbau")
        tk = o.get("_bf_tex_key", "")
        tex_fn = get_tex(mat, role, o.name, tk)
        append_obj_part(o, "auto", role, tex_fn, {})

    for info_ex, E_ex, I_ex in extra_body_parts:
        full_parts.append((info_ex, E_ex, I_ex))
        perf_parts.append((info_ex, E_ex, I_ex))

    if shared_wheel:
        ux = Matrix.Diagonal((1.0 / fl_w, 1.0 / fl_d, 1.0 / fl_d, 1.0)) @ Matrix.Translation(-fl_c)
        for o in wheel_groups["fl"]:
            mat = o.data.materials[0] if o.data.materials else None
            tk = o.get("_bf_tex_key", "")
            tex_fn = get_tex(mat, "rad", o.name, tk)
            append_obj_part(o, "rad", "rad", tex_fn, {}, xform_extra=ux)
        # On mercora_300, add a smooth domed chrome hubcap center medallion (unit wheel coords)
        # covering the faint embossed 3-pointed star relief in the center of the hubcap!
        if cid == "mercora_300":
            pb_cap = waveB.PartBuilder("Wheel_mercora_300_Rim_Cap", gruppe="rad", rolle="rad", rough=0.14, metal=0.90)
            pb_cap.add_tube((0.40, 0.0, 0.0), (0.515, 0.0, 0.0), 0.145, waveB.T_ALU, segs=24, r1=0.118)
            Ecap, Icap = pb_cap.finalize_to_arrays()
            tex_rc = _ensure_solid_tex(out_dir, f"tx_{cid}_rim_chrome.webp", (212, 216, 222))
            cap_info = {"name": "Wheel_mercora_300_Rim_Cap", "rolle": "rad", "gruppe": "rad", "tex": tex_rc}
            full_parts.append((cap_info, Ecap, Icap))
            perf_parts.append((cap_info, Ecap, Icap))
    else:
        for achse, wlist, ctr, diam, wid in (
            ("vorn", wheel_groups["fl"], fl_c, fl_d, fl_w),
            ("hinten", wheel_groups["rl"], rl_c, rl_d, rl_w),
        ):
            ux = Matrix.Diagonal((1.0 / wid, 1.0 / diam, 1.0 / diam, 1.0)) @ Matrix.Translation(-ctr)
            for o in wlist:
                mat = o.data.materials[0] if o.data.materials else None
                tk = o.get("_bf_tex_key", "")
                tex_fn = get_tex(mat, "rad", o.name, tk)
                append_obj_part(o, "rad", "rad", tex_fn, {"achse": achse}, xform_extra=ux)

    # Ensure native cockpit textures are exported BEFORE debranding pass!
    for o in native_int_objs + native_sw_objs:
        mat = o.data.materials[0] if o.data.materials else None
        get_tex(mat, "anbau", o.name)

    # Run pixel-verified texture debranding!
    _debrand_textures(cid, out_dir, tex_cache)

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

    # ---- BUILD 6-DOF VR COCKPIT (native or bespoke classic) ----
    hide_names = [o.name[:48] for o in ext_int_objs] + ext_int_extra_names
    if cid == "boxer_950":
        # Hide static mirror glass mesh in VR cockpit so live superellipse mirrors never z-fight!
        for o in other_ext:
            if _mat_name(o).lower() == "mirrormat":
                hide_names.append(o.name[:48])

    if cfg["has_native_cockpit"]:
        c_tris, w_tris, ck_bytes = _build_native_cockpit(
            cid, cfg, out_dir, native_int_objs, native_sw_objs,
            sw_pivot, sw_axis, sw_tilt, sw_radius, get_tex, hide_names
        )
    else:
        c_tris, w_tris, ck_bytes = _build_bespoke_classic_cockpit(cid, cfg, out_dir, hide_names)

    # ---- BAKE 3D BVH PBR MAPS (pbr_orm.webp + pbr_nrm.webp) & WIRE INTO auto.json AND auto_perf.json ----
    pbr_res = pbr_baker.bake_single_car(cid, out_dir, write_json=True)
    pbr_block = {"tex": pbr_res["tex"], "orm": "pbr_orm.webp", "nrm": "pbr_nrm.webp"}
    # Also wire pbr block into auto_perf.json AND re-verify NO haube in auto_perf.json!
    pj_path = os.path.join(out_dir, "auto_perf.json")
    pj_data = json.load(open(pj_path, encoding="utf-8"))
    pj_data["pbr"] = pbr_block
    pj_data.pop("haube", None)
    with open(pj_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(pj_data, f, ensure_ascii=False, indent=1)
    print(f"  PBR BAKED {cid}: tex={pbr_res['tex']} ORM={pbr_res['orm_kb']:.1f}KB NRM={pbr_res['nrm_kb']:.1f}KB (wired into auto.json + auto_perf.json)", flush=True)

    # ---- COMPLETE ATTRIBUTION LIZENZ.txt ----
    with open(os.path.join(out_dir, "LIZENZ.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write(
            f"{cfg['name']} ({cid})\n"
            f"Original-Modell: {cfg['orig_title']}\n"
            f"Autor: {cfg['author']} ({cfg['author_url']})\n"
            f"Sketchfab-URL: {cfg['viewer_url']}\n"
            f"Lizenz: {cfg['license_full']}\n"
            f"Bearbeitung fuer OmegaSim:\n"
            f"  - Vollstaendig markenfrei entbrandet (alle Markenembleme, Schriftzuege, Reifenmarken & Kennzeichen entfernt/ersetzt durch {cfg['plate']}).\n"
            f"  - Normalisiert auf OmegaSim-Koordinaten (+X links, +Y oben, +Z vorn; Raeder buendig auf Y=0.0).\n"
            f"  - Smart-UV-Lackmesh + gebackene 3D-BVH-PBR-Karten (pbr_orm.webp, pbr_nrm.webp).\n"
            f"  - Separate Radeinheiten, k16-Performance-LOD (auto_perf.bin) und 6-DOF-VR-Cockpit mit drehendem Lenkrad,\n"
            f"    3 Live-Spiegeln und beleuchteten Instrumenten (cockpit.bin) erstellt mit tools/import_barn_finds.py.\n"
        )

    # ---- STRICT INVARIANT & BUDGET VERIFICATION ----
    aj_chk = json.load(open(os.path.join(out_dir, "auto.json"), encoding="utf-8"))
    pj_chk = json.load(open(os.path.join(out_dir, "auto_perf.json"), encoding="utf-8"))
    cj_chk = json.load(open(os.path.join(out_dir, "cockpit.json"), encoding="utf-8"))

    roles_used = sorted({t.get("rolle") for t in aj_chk["teile"]})
    assert "licht" not in roles_used, f"{cid}: legacy rolle='licht' found!"
    assert "haube" not in pj_chk, f"{cid}: haube must NOT be in auto_perf.json!"
    assert pj_chk.get("format") == "k16", f"{cid}: auto_perf.json must be format k16!"
    assert cj_chk.get("format") == "k16", f"{cid}: cockpit.json must be format k16!"
    assert aj_chk.get("pbr") and pj_chk.get("pbr"), f"{cid}: pbr missing in auto.json or auto_perf.json!"
    ck_roles = {t.get("rolle") for t in cj_chk["teile"]}
    for req_r in ("cockpit_emissive", "spiegel_l", "spiegel_r", "spiegel_m"):
        assert req_r in ck_roles, f"{cid}: {req_r} missing in cockpit.json!"
    assert any(t.get("gruppe") == "lenkrad" for t in cj_chk["teile"]), f"{cid}: lenkrad missing in cockpit.json!"

    # Cleanup any unreferenced orphan textures
    ref_tex = {aj_chk["pbr"]["orm"], aj_chk["pbr"]["nrm"]}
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
    assert auto_bytes <= 2_300_000, f"{cid}: auto.bin {auto_bytes/1e6:.2f} MB exceeds 2.30 MB budget!"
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
    print("IMPORT_BARN_FINDS_DONE", flush=True)


if __name__ == "__main__":
    main()
