#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.1.69 — Batch 2 Importer, Debrander, VR Cockpit, Wipers, PBR & Proof Baker:
  1. vulture_zr    — Vulture ZR Supercar (C6 ZR1 street-performance supercar, andersonfo, CC BY 4.0)
  2. furai_eclipse — Furai Eclipse W16 (Fictional GT-Cup track car, fiendishfarlander76, CC BY 4.0)

(Note: torero_rsv skipped per forensic audit — hidden Shift2/pCARS game-rip signatures.)

Run via Blender 5.3:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background \
    --python C:/Users/roese/Documents/OmegaSim/tools/import_v2169_b2.py -- \
    [--only vulture_zr,furai_eclipse] [--samples 32]
"""
import argparse
import io
import json
import math
import os
import re
import shutil
import sys
import tempfile

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
AUTOS_DIR = os.path.join(REPO, "img", "autos")
if HERE not in sys.path:
    sys.path.insert(0, HERE)
if os.path.join(HERE, "blender") not in sys.path:
    sys.path.insert(0, os.path.join(HERE, "blender"))

import import_downloads_autos as base
import bin_kompakt
import cycles_utils
import bake_car_pbr_v2112 as pbr_baker
import vr_cockpit_waveA_gt3 as waveA
import wischer_aaa_neu as wischer_mod
import vorschau_einheitlich as ve

base.MAX_TEX = 1024

DEFAULT_WORK = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e\scratch\sketchfab_v2169"
)
DEFAULT_PROOF = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e\v2169_proof_b2.jpg"
)
DONOR_WHEEL_DIR = os.path.join(AUTOS_DIR, "vulture_v8")


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", default=DEFAULT_WORK)
    ap.add_argument("--proof", default=DEFAULT_PROOF)
    ap.add_argument("--only", default="vulture_zr,furai_eclipse")
    ap.add_argument("--samples", type=int, default=32)
    ap.add_argument("--skip-render", action="store_true")
    return ap.parse_args(argv)


# ==============================================================================
# Core Math, Mesh & Texture Helpers
# ==============================================================================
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


def _mat_name(obj):
    if obj.data.materials and obj.data.materials[0]:
        return obj.data.materials[0].name
    return ""


def _bl_to_app(v):
    """Blender Z-up (nose -Y, left +X, up +Z) -> OmegaSim (+X left, +Y up, +Z front)."""
    return Vector((v.x, v.z, -v.y))


def _exact_vbounds_bl(objs):
    lo = np.array([1e9, 1e9, 1e9], dtype=np.float64)
    hi = np.array([-1e9, -1e9, -1e9], dtype=np.float64)
    found = False
    for o in objs:
        if o is None or o.type != "MESH" or len(o.data.vertices) == 0:
            continue
        n = len(o.data.vertices)
        co = np.empty(n * 3, dtype=np.float32)
        o.data.vertices.foreach_get("co", co)
        M = np.array(o.matrix_world, dtype=np.float64)
        wp = co.reshape(n, 3).astype(np.float64) @ M[:3, :3].T + M[:3, 3]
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


def _decimate_in_place(obj, ratio):
    ratio = max(0.025, min(1.0, float(ratio)))
    if ratio >= 0.99 or len(obj.data.polygons) < 120:
        return
    mod = obj.modifiers.new("DecB2", "DECIMATE")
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


def _bake_evaluated_meshes():
    """Evaluates ALL meshes (including Armature / skinning modifiers!) into clean static
    world-space Blender mesh objects, preserving semantic parent/data names."""
    deps = bpy.context.evaluated_depsgraph_get()
    src_meshes = [o for o in list(bpy.data.objects) if o.type == "MESH"]
    baked = []
    for idx, o in enumerate(src_meshes):
        eo = o.evaluated_get(deps)
        me_new = bpy.data.meshes.new_from_object(eo, preserve_all_data_layers=True, depsgraph=deps)
        if len(me_new.polygons) == 0:
            bpy.data.meshes.remove(me_new)
            continue
        sem = o.parent.name if (o.parent and o.parent.name not in ("RootNode", "Sketchfab_model")) else o.data.name
        sem_clean = f"{sem}__{o.data.name}" if (o.data.name and o.data.name not in sem) else sem
        ob_new = bpy.data.objects.new(f"B_{idx:03d}_{o.name[:24]}", me_new)
        ob_new.matrix_world = eo.matrix_world.copy()
        ob_new["_sem_name"] = sem_clean
        bpy.context.collection.objects.link(ob_new)
        baked.append(ob_new)
    # Remove all old objects (including armatures & empties)
    baked_set = set(baked)
    for o in list(bpy.data.objects):
        if o not in baked_set:
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.context.view_layer.update()
    return baked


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
            me_q = bpy.data.meshes.new(f"{obj.name[:28]}_{k}")
            bm_q.to_mesh(me_q)
            if mat:
                me_q.materials.append(mat)
            ob_q = bpy.data.objects.new(f"{obj.name[:28]}_{k}", me_q)
            bpy.context.collection.objects.link(ob_q)
            ob_q.matrix_world = Matrix.Identity(4)
            out[k] = ob_q
        bm_q.free()
    bm_src.free()
    obj.hide_render = True
    obj.hide_viewport = True
    return out


def _split_islands_by_classifier(obj, classify_fn, img_arr=None):
    """Splits a mesh into connected components and groups them by classify_fn(info) -> bucket key (or None to drop).
    info dict contains: nf, lo_bl, hi_bl, ctr_bl, sz_bl, u_lo, u_hi, v_lo, v_hi, u_mean, v_mean, rgba_mean, a_min.
    v coords are top-down [0..1] (matching PIL image rows!).
    """
    mw = obj.matrix_world.copy()
    me = obj.data
    bm_src = bmesh.new()
    bm_src.from_mesh(me)
    bm_src.transform(mw)
    bm_src.faces.ensure_lookup_table()
    uv_src = bm_src.loops.layers.uv.active

    visited = set()
    buckets = {}
    stats = {}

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

        pts = np.array([[v.co.x, v.co.y, v.co.z] for cf in comp for v in cf.verts], dtype=np.float64)
        lo_bl = pts.min(axis=0)
        hi_bl = pts.max(axis=0)
        ctr_bl = 0.5 * (lo_bl + hi_bl)
        sz_bl = hi_bl - lo_bl

        if uv_src is not None:
            uvs = np.array([[lp[uv_src].uv.x, 1.0 - lp[uv_src].uv.y] for cf in comp for lp in cf.loops], dtype=np.float64)
        else:
            uvs = np.zeros((1, 2), dtype=np.float64)
        u_lo, v_lo = float(uvs[:, 0].min()), float(uvs[:, 1].min())
        u_hi, v_hi = float(uvs[:, 0].max()), float(uvs[:, 1].max())
        u_mean, v_mean = float(uvs[:, 0].mean()), float(uvs[:, 1].mean())

        rgba_mean = np.array([128.0, 128.0, 128.0, 255.0])
        a_min = 255
        if img_arr is not None:
            H, W = img_arr.shape[:2]
            xs = np.clip((uvs[:, 0] * (W - 1)).astype(np.int32), 0, W - 1)
            ys = np.clip((uvs[:, 1] * (H - 1)).astype(np.int32), 0, H - 1)
            samp = img_arr[ys, xs]
            rgba_mean = samp.mean(axis=0)
            a_min = int(samp[:, 3].min())

        info = {
            "nf": len(comp),
            "lo_bl": lo_bl, "hi_bl": hi_bl, "ctr_bl": ctr_bl, "sz_bl": sz_bl,
            "u_lo": u_lo, "u_hi": u_hi, "v_lo": v_lo, "v_hi": v_hi,
            "u_mean": u_mean, "v_mean": v_mean,
            "rgba_mean": rgba_mean, "a_min": a_min,
        }
        key = classify_fn(info)
        stats[str(key)] = stats.get(str(key), 0) + len(comp)
        if key is not None:
            buckets.setdefault(key, []).extend(comp)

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
            me_q = bpy.data.meshes.new(f"{obj.name[:24]}_{k}")
            bm_q.to_mesh(me_q)
            if mat:
                me_q.materials.append(mat)
            ob_q = bpy.data.objects.new(f"{obj.name[:24]}_{k}", me_q)
            bpy.context.collection.objects.link(ob_q)
            ob_q.matrix_world = Matrix.Identity(4)
            out[k] = ob_q
        bm_q.free()
    bm_src.free()
    obj.hide_render = True
    obj.hide_viewport = True
    return out, stats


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
    while keeping 100% of factory custom split normals intact."""
    tmp_me = obj.data.copy()
    tmp = bpy.data.objects.new("_b2_uv_tmp", tmp_me)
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


def _export_brandfree_solid_or_tex(cid, mat, out_dir, tex_cache, mat_idx_counter):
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
                            (inp.links[0].from_node for inp in src_node.inputs
                             if inp.is_linked and inp.links[0].from_node.type in ("TEX_IMAGE", "MIX", "VALTORGB")),
                            None,
                        )
                        if nxt is None:
                            break
                        src_node = nxt
                    else:
                        break
    if src_img is not None:
        pil = None
        if src_img.packed_file and src_img.packed_file.data:
            pil = Image.open(io.BytesIO(bytes(src_img.packed_file.data)))
        elif src_img.filepath:
            fp = bpy.path.abspath(src_img.filepath)
            if os.path.isfile(fp):
                pil = Image.open(fp)
        if pil is not None:
            pil = pil.convert("RGB")
            if max(pil.size) > base.MAX_TEX:
                pil.thumbnail((base.MAX_TEX, base.MAX_TEX), Image.Resampling.LANCZOS)
            pil.save(os.path.join(out_dir, fname), "WEBP", quality=88, method=6)
            tex_cache[mat.name] = fname
            return fname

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


def _measure_wheel_runout_mm(objs_w, ctr, diam):
    """Computes radial runout of the wheel outer tire vertices around hub center (ctr.y, ctr.z)."""
    pts = []
    for o in objs_w:
        me = o.data
        co = np.empty(len(me.vertices) * 3, dtype=np.float32)
        me.vertices.foreach_get("co", co)
        M = np.array(o.matrix_world, dtype=np.float64)
        wp = co.reshape(-1, 3).astype(np.float64) @ M[:3, :3].T + M[:3, 3]
        pts.append(wp)
    if not pts:
        return 0.0
    wp = np.vstack(pts)
    dy = wp[:, 1] - ctr.y
    dz = wp[:, 2] - ctr.z
    r = np.hypot(dy, dz)
    r_nom = diam * 0.5
    # Check outer tread ring vertices (>92% of nominal radius) for eccentricity
    outer = r > r_nom * 0.92
    if not np.any(outer):
        return 0.0
    # Compare max extent in +Y, -Y, +Z, -Z vs r_nom
    e_yp = abs(wp[:, 1].max() - ctr.y - r_nom)
    e_yn = abs(ctr.y - wp[:, 1].min() - r_nom)
    e_zp = abs(wp[:, 2].max() - ctr.z - r_nom)
    e_zn = abs(ctr.z - wp[:, 2].min() - r_nom)
    return float(max(e_yp, e_yn, e_zp, e_zn) * 1000.0)


def _pack_perf_k16(out_dir):
    pj = os.path.join(out_dir, "auto_perf.json")
    pb = os.path.join(out_dir, "auto_perf.bin")
    meta, E, I = bin_kompakt.lesen(pj, pb)
    meta_k, raw_k = bin_kompakt.packen(meta, E, I)
    meta_k.pop("haube", None)
    with open(pb, "wb") as f:
        f.write(raw_k)
    with open(pj, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_k, f, ensure_ascii=False, indent=1)
    return len(raw_k)


# ==============================================================================
# Vulture ZR 100% Pixel-Verified Debranding (Corvette C6 ZR1 -> Vulture ZR)
# ==============================================================================
def _debrand_vulture_zr_textures(out_dir, img0_pil, img2_pil):
    """Produces 100% brand-free details & wheel textures for vulture_zr:
      - tx_vulture_zr_details.webp:
          * Wipes ZR1 SUPERCHARGED logo (top-right)
          * Wipes Corvette crossed-flags badge (upper-right)
          * Replaces AND FOG4 / BRASIL license plate with vertically-matched 'OMEGA ZR' plate!
          * Wipes LS9 SUPERCHARGED text on supercharger hood window (bottom-left) -> clean machined ribs!
      - tx_vulture_zr_wheel.webp:
          * Wipes BOTH Corvette crossed-flags circles (top-right + bottom-right) -> sleek dark/silver Vulture 'V' cap!
    """
    # --- 1. Details texture (1024x1024 RGB from Image_0) ---
    im0 = img0_pil.convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
    d0 = ImageDraw.Draw(im0)

    # Wipe ZR1 SUPERCHARGED logo area [515..940, 5..142]
    d0.rectangle([515, 5, 940, 142], fill=(18, 22, 28))
    # Wipe Corvette crossed-flags emblem [705..1005, 170..305]
    d0.rectangle([705, 170, 1005, 305], fill=(20, 24, 30))

    # Replace Brazilian Mercosul plate 'AND FOG4' [536..996, 332..454] (full coverage, zero flag/edge bleed!)
    # IMPORTANT: Original Image_0 plate is VERTICALLY FLIPPED (top-to-bottom)!
    # We draw upright, then ImageOps.flip() so it renders 100% upright on the car!
    px0, py0, px1, py1 = 536, 332, 996, 454
    pw, ph = px1 - px0, py1 - py0  # 460 x 122
    pl = Image.new("RGB", (pw, ph), (242, 244, 248))
    dp = ImageDraw.Draw(pl)
    # Outer metallic border
    dp.rectangle([0, 0, pw - 1, ph - 1], outline=(24, 28, 34), width=6)
    # Top cobalt-blue OmegaSim header bar
    dp.rectangle([5, 5, pw - 6, 31], fill=(18, 56, 138))
    f_hdr = _font(16)
    bb_h = dp.textbbox((0, 0), "OMEGASIM  •  SUPERCAR", font=f_hdr)
    dp.text(((pw - (bb_h[2] - bb_h[0])) // 2 - bb_h[0], 9 - bb_h[1] // 2),
            "OMEGASIM  •  SUPERCAR", font=f_hdr, fill=(242, 246, 252))
    # Main crisp bold plate characters: OMEGA ZR
    f_pl = _font(66)
    bb_p = dp.textbbox((0, 0), "OMEGA ZR", font=f_pl)
    tw, th = bb_p[2] - bb_p[0], bb_p[3] - bb_p[1]
    dp.text(((pw - tw) // 2 - bb_p[0], 31 + (ph - 36 - th) // 2 - bb_p[1]),
            "OMEGA ZR", font=f_pl, fill=(16, 18, 22))
    pl_flipped = ImageOps.flip(pl)
    im0.paste(pl_flipped, (px0, py0))

    # Wipe ALL 'LS9 SUPERCHARGED' blue text pixels on bottom-left supercharger plenum!
    arr0 = np.asarray(im0, dtype=np.uint8).copy()
    med_grey = np.median(arr0[780:940, 120:190], axis=(0, 1)).astype(np.uint8)
    # Replace EVERY bluish pixel below the blue top cap (y in [748..986], x in [40..275]) with clean aluminum grey!
    sub = arr0[748:986, 40:275]
    blue_txt = (sub[:, :, 2].astype(np.int16) - sub[:, :, 0].astype(np.int16) > 20) & (sub[:, :, 2] > 75)
    sub[blue_txt] = med_grey
    arr0[748:986, 40:275] = sub
    arr0[752:972, 54:90] = med_grey
    arr0[752:972, 222:260] = med_grey
    # Add clean machined subtle intake ribs across the aluminum plenum (100% brand-free!)
    im0 = Image.fromarray(arr0, "RGB")
    d0 = ImageDraw.Draw(im0)
    for ry in range(775, 960, 26):
        d0.line([(72, ry), (242, ry)], fill=(122, 126, 132), width=2)
        d0.line([(72, ry + 2), (242, ry + 2)], fill=(182, 186, 192), width=1)
    d0.rectangle([66, 756, 74, 968], fill=(116, 120, 126))
    d0.rectangle([238, 756, 246, 968], fill=(116, 120, 126))

    det_fn = "tx_vulture_zr_details.webp"
    im0.save(os.path.join(out_dir, det_fn), "WEBP", quality=90, method=6)

    # --- 2. Wheel texture (1024x1024 RGB from Image_2) ---
    im2 = img2_pil.convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
    d2 = ImageDraw.Draw(im2)

    def _draw_vulture_cap(draw, cx, cy, r_outer):
        # Sleek dark satin gunmetal hub cap with silver beveled ring & minimalist Vulture 'V' chevron
        draw.ellipse([cx - r_outer, cy - r_outer, cx + r_outer, cy + r_outer], fill=(32, 36, 42))
        r1 = int(r_outer * 0.88)
        draw.ellipse([cx - r1, cy - r1, cx + r1, cy + r1], fill=(24, 28, 34), outline=(188, 194, 204), width=max(3, r_outer // 18))
        r2 = int(r_outer * 0.72)
        draw.ellipse([cx - r2, cy - r2, cx + r2, cy + r2], fill=(20, 23, 28), outline=(72, 78, 88), width=max(2, r_outer // 32))
        # Crisp metallic 'V' geometric emblem (brand-free Vulture mark)
        s = r_outer * 0.44
        pts_v = [
            (cx - s * 0.82, cy - s * 0.52),
            (cx - s * 0.42, cy - s * 0.52),
            (cx, cy + s * 0.34),
            (cx + s * 0.42, cy - s * 0.52),
            (cx + s * 0.82, cy - s * 0.52),
            (cx + s * 0.14, cy + s * 0.72),
            (cx - s * 0.14, cy + s * 0.72),
        ]
        draw.polygon(pts_v, fill=(214, 220, 230))

    # Wipe small top-right Corvette flags circle (center ~ (850, 168), r ~ 62)
    _draw_vulture_cap(d2, 850, 168, 66)
    # Wipe big bottom-right Corvette flags wheel center cap (center ~ (821, 825), r ~ 172)
    _draw_vulture_cap(d2, 821, 825, 178)

    wh_fn = "tx_vulture_zr_wheel.webp"
    im2.save(os.path.join(out_dir, wh_fn), "WEBP", quality=90, method=6)
    print(f"  [DEBRAND] vulture_zr: cleaned {det_fn} (OMEGA ZR plate, wiped ZR1/flags/LS9) & {wh_fn} (wiped 2x flags)", flush=True)
    return det_fn, wh_fn


# ==============================================================================
# Exterior-Visible Cabin Silhouette for Hollow-Cabin Vulture ZR
# ==============================================================================
def _build_ext_cabin_silhouette(cid, out_dir, cw, y_floor, y_dash, z_dash, z_rear, z_seat):
    """Builds a compact (~500 tri) dark Alcantara/carbon interior silhouette inside auto.bin
    (hidden in VR cockpit via cockpitAusblenden!) so translucent cabin glass looks rich from outside."""
    pb = waveA.AAApart(f"INT_EXT_Cabin_{cid}", gruppe="auto", rolle="anbau", rough=0.84, metal=0.05)
    # Floor pan & rear bulkhead
    pb.add_box((0.0, y_floor + 0.02, 0.5 * (z_rear + z_dash + 0.25)), (cw * 1.92, 0.04, (z_dash + 0.25) - z_rear), waveA.T_TRIM, bevel=0.004, segs=1)
    pb.add_box((0.0, y_floor + 0.36, z_rear + 0.04), (cw * 1.88, 0.68, 0.06), waveA.T_TRIM, bevel=0.008, segs=1)
    # Center tunnel + dashboard slab
    pb.add_box((0.0, y_floor + 0.16, 0.5 * (z_rear + z_dash + 0.18)), (0.24, 0.24, (z_dash + 0.20) - z_rear), waveA.T_TRIM, bevel=0.015, segs=1)
    pb.add_box((0.0, y_dash - 0.06, z_dash + 0.12), (cw * 1.92, 0.18, 0.36), waveA.T_TRIM, bevel=0.012, segs=1)
    # Twin dark sport bucket seat silhouettes (left + right, realistic high-back headrest height!)
    for sx in (0.34, -0.34):
        pb.add_box((sx, y_floor + 0.14, z_seat + 0.08), (0.42, 0.10, 0.44), waveA.T_TRIM, bevel=0.016, segs=1)
        pb.add_box((sx, y_floor + 0.52, z_seat - 0.16), (0.42, 0.76, 0.12), waveA.T_TRIM, rot_euler=(math.radians(-16.0), 0.0, 0.0), bevel=0.020, segs=1)
    # Dark interior B-pillar/headliner trim arch so side glass never exposes empty sky behind the cabin
    pb.add_box((0.0, y_floor + 0.72, z_rear + 0.05), (cw * 1.48, 0.36, 0.08), waveA.T_TRIM, bevel=0.010, segs=1)
    # Steering wheel dark silhouette on driver side (+X)
    pb.add_ring_bezel((0.35, y_dash - 0.04, z_dash - 0.12), 0.165, 0.138, 0.032, waveA.T_TRIM, rot_euler=(math.radians(16.0), 0.0, 0.0), segs=24)
    E, I = pb.finalize_to_arrays()
    tex_fn = _ensure_solid_tex(out_dir, f"tx_{cid}_extcabin.webp", (20, 22, 26))
    return {"name": f"INT_EXT_Cabin_{cid}", "rolle": "anbau", "gruppe": "auto", "tex": tex_fn}, E, I


# ==============================================================================
# Clean Donor Eigenbau Steering Wheel Loader (from vulture_v8/cockpit.bin!)
# ==============================================================================
def _load_clean_vulture_v8_wheel(target_pivot, scale=1.0):
    """Borrows the brand-free eigenbau carbon/suede/hardware steering wheel from
    img/autos/vulture_v8/cockpit.bin (uses shared vr_cockpit_atlas.webp — ZERO external brand emblems!)."""
    cj, E, I = bin_kompakt.lesen(
        os.path.join(DONOR_WHEEL_DIR, "cockpit.json"),
        os.path.join(DONOR_WHEEL_DIR, "cockpit.bin"),
    )
    src_piv = np.array((cj.get("lenkrad") or {}).get("pivot") or [0.316, 0.68, 0.148], dtype=np.float32)
    dst_piv = np.array(target_pivot, dtype=np.float32)
    out = []
    for t in cj.get("teile", []):
        if t.get("gruppe") != "lenkrad":
            continue
        sub_E, sub_I = waveA._extract_part(E, I, t)
        sub_E = sub_E.copy()
        sub_E[:, 0:3] = (sub_E[:, 0:3] - src_piv[None, :]) * float(scale) + dst_piv[None, :]
        out.append((
            t["name"].replace("Vulture", "Sport"),
            t.get("rolle", "cockpit"),
            "lenkrad",
            sub_E,
            sub_I,
            float(t.get("rough", 0.42)),
            t.get("tex"),  # None -> uses shared vr_cockpit_atlas.webp!
        ))
    assert out, "Failed to extract clean donor wheel from vulture_v8/cockpit.bin!"
    return [round(float(x), 4) for x in target_pivot], out


# ==============================================================================
# Dynamic Cabin Measurement & AAA 6-DOF VR Cockpit Builder
# ==============================================================================
def _measure_cabin_and_mirrors(cid, auto_dir):
    """Measures exact windshield, roof, cabin width & exterior side mirrors directly from exported auto.bin!"""
    meta, verts, idx_all = bin_kompakt.lesen(
        os.path.join(auto_dir, "auto.json"),
        os.path.join(auto_dir, "auto.bin"),
    )
    # 1. Windshield points (forward-sloped glass)
    ws_pts = []
    glass_pts = []
    body_pts = []
    for t in meta["teile"]:
        if t.get("gruppe") == "rad":
            continue
        e0 = int(t.get("ecke0", 0))
        i0, ni = int(t["index0"]), int(t["indizes"])
        if ni < 3:
            continue
        ind = (idx_all[i0:i0 + ni].astype(np.int64) + e0).reshape(-1, 3)
        tri = verts[ind, :3]
        r = t.get("rolle", "")
        if r == "glas":
            glass_pts.append(tri.reshape(-1, 3))
            a, b, c = tri[:, 0], tri[:, 1], tri[:, 2]
            m = (a + b + c) / 3.0
            n = np.cross(b - a, c - a)
            nl = np.linalg.norm(n, axis=1, keepdims=True)
            ok = nl[:, 0] > 1e-6
            n = np.where(ok[:, None], n / np.maximum(nl, 1e-8), 0.0)
            n[n[:, 1] < 0] *= -1
            # Forward-facing windshield faces (n_z > 0.25, n_y > 0.20, |n_x| < 0.48)
            mask = ok & (n[:, 2] > 0.25) & (n[:, 1] > 0.20) & (np.abs(n[:, 0]) < 0.48) & (m[:, 2] > -0.30)
            if np.any(mask):
                ws_pts.append(tri[mask].reshape(-1, 3))
        elif r in ("karosserie", "anbau") and not t["name"].startswith("INT_"):
            body_pts.append(tri.reshape(-1, 3))

    ws = np.vstack(ws_pts) if ws_pts else np.zeros((0, 3))
    gl = np.vstack(glass_pts) if glass_pts else np.zeros((0, 3))
    bd = np.vstack(body_pts) if body_pts else np.zeros((0, 3))

    assert len(ws) >= 12, f"{cid}: Could not measure windshield geometry from glas!"

    # Center strip of windshield (|x| < 0.28)
    ws_mid = ws[np.abs(ws[:, 0]) < 0.28]
    if len(ws_mid) < 6:
        ws_mid = ws
    y_ws_base = float(np.percentile(ws_mid[:, 1], 4))
    y_ws_top = float(np.percentile(ws_mid[:, 1], 97))
    z_ws_base = float(np.median(ws_mid[ws_mid[:, 1] <= y_ws_base + 0.08, 2]))
    z_ws_top = float(np.median(ws_mid[ws_mid[:, 1] >= y_ws_top - 0.08, 2]))

    # Outer edge of windshield (|x| > 75% of max |x|)
    ws_max_x = float(np.percentile(np.abs(ws[:, 0]), 98))
    ws_outer = ws[np.abs(ws[:, 0]) > ws_max_x * 0.80]
    ws_out_bot = ws_outer[ws_outer[:, 1] <= y_ws_base + 0.14]
    z_ws_outer = float(np.median(ws_out_bot[:, 2])) if len(ws_out_bot) >= 3 else (z_ws_base - 0.26)

    ws_top_band = ws[ws[:, 1] >= y_ws_top - 0.09]
    roof_hw = float(np.percentile(np.abs(ws_top_band[:, 0]), 96)) if len(ws_top_band) >= 6 else ws_max_x * 0.82
    roof_hw = max(0.46, min(0.62, roof_hw - 0.02))

    # Mid A-pillar point
    y_mid = 0.5 * (y_ws_base + y_ws_top)
    ws_mid_y = ws[(np.abs(ws[:, 1] - y_mid) < 0.08) & (np.abs(ws[:, 0]) > roof_hw * 0.75)]
    if len(ws_mid_y) >= 4:
        ap_x = float(np.percentile(np.abs(ws_mid_y[:, 0]), 95))
        ap_z = float(np.median(ws_mid_y[:, 2]))
    else:
        ap_x = 0.5 * (ws_max_x + roof_hw)
        ap_z = 0.5 * (z_ws_outer + z_ws_top)

    # Cabin width from side glass lower band
    side_gl = gl[(np.abs(gl[:, 0]) > roof_hw * 0.90) & (gl[:, 2] < z_ws_outer + 0.05) & (gl[:, 2] > z_ws_top - 0.90)]
    if len(side_gl) >= 12:
        cw = float(np.percentile(np.abs(side_gl[:, 0]), 92)) + 0.015
        y_door_top = float(np.percentile(side_gl[:, 1], 8))
    else:
        cw = ws_max_x + 0.05
        y_door_top = y_ws_base - 0.01

    cw = max(0.66, min(0.84, cw))
    y_door_top = max(0.64, min(y_ws_base + 0.02, y_door_top))

    # Measure exterior side mirror pods: body vertices with highest |x| near windshield base (z in [z_ws_top-0.25 .. z_ws_base+0.10], y in [y_door_top-0.08 .. y_ws_top])
    mir_cand = bd[
        (bd[:, 0] > cw + 0.07)
        & (bd[:, 1] > y_door_top - 0.12)
        & (bd[:, 1] < y_ws_top + 0.02)
        & (bd[:, 2] > z_ws_top - 0.35)
        & (bd[:, 2] < z_ws_base + 0.15)
    ]
    if len(mir_cand) >= 10:
        # Take outermost 60% of mirror pod points
        x_cut = float(np.percentile(mir_cand[:, 0], 45))
        mp = mir_cand[mir_cand[:, 0] >= x_cut]
        mx = float(0.5 * (mp[:, 0].min() + mp[:, 0].max()))
        my = float(0.5 * (mp[:, 1].min() + mp[:, 1].max()))
        # Rear face of mirror pod (driver-facing side is min z!)
        mz = float(np.percentile(mp[:, 2], 6)) - 0.008
    else:
        mx = cw + 0.18
        my = y_door_top + 0.06
        mz = z_ws_outer - 0.08

    # Roof height above cabin
    roof_cand = bd[(np.abs(bd[:, 0]) < 0.35) & (bd[:, 2] > z_ws_top - 0.65) & (bd[:, 2] < z_ws_top + 0.05) & (bd[:, 1] > y_ws_top - 0.08)]
    y_roof_ext = float(np.percentile(roof_cand[:, 1], 95)) if len(roof_cand) >= 10 else (y_ws_top + 0.04)

    res = {
        "cw": round(cw, 4),
        "roof_hw": round(roof_hw, 4),
        "y_ws_base": round(y_ws_base, 4),
        "z_ws_base": round(z_ws_base, 4),
        "z_ws_outer": round(z_ws_outer, 4),
        "y_ws_top": round(y_ws_top, 4),
        "z_ws_top": round(z_ws_top, 4),
        "y_roof_ext": round(y_roof_ext, 4),
        "y_door_top": round(y_door_top, 4),
        "ap_mid": (round(ap_x, 4), round(y_mid, 4), round(ap_z, 4)),
        "mir_L": (round(mx, 4), round(my, 4), round(mz, 4)),
    }
    print(f"  [CABIN-MEAS] {cid}: {res}", flush=True)
    return res


def _build_vr_cockpit_for_car(cid, out_dir, hide_names, is_gt_cup=True):
    """Builds a 100% sealed, >=15k-tri AAA 6-DOF VR Cockpit (k16) tailored to the car's exact measured cabin!"""
    m = _measure_cabin_and_mirrors(cid, out_dir)
    cw = m["cw"]
    roof_hw = m["roof_hw"]
    y_ws_base = m["y_ws_base"]
    z_ws_base = m["z_ws_base"]
    z_ws_outer = m["z_ws_outer"]
    y_ws_top = m["y_ws_top"]
    z_ws_top = m["z_ws_top"]
    y_roof_ext = m["y_roof_ext"]
    y_door_top = m["y_door_top"]
    mx, my, mz = m["mir_L"]

    dx = round(min(0.365, max(0.315, cw * 0.47)), 4)
    y_floor = 0.145 if is_gt_cup else 0.165
    y_hdr = round(min(y_ws_top - (0.002 if is_gt_cup else 0.010), y_roof_ext - 0.028), 4)
    z_hdr = round(z_ws_top + 0.015, 4)

    # Ergonomic GT/Supercar layout strictly inside the measured cabin envelope
    y_dash_top = round(min(y_ws_base - 0.015, y_door_top - 0.008), 4)
    z_dash_front = round(min(z_ws_outer - 0.06, z_ws_base - 0.34), 4)
    sw_z = round(z_dash_front - 0.185, 4)
    sw_y = round(y_dash_top - (0.075 if is_gt_cup else 0.074), 4)
    eye_z = round(sw_z - 0.355, 4)
    # Eye comfortably below header & roof, cleanly above dash & steering wheel hub!
    eye_y = round(min(y_hdr - 0.088, max(y_dash_top + 0.125, 0.52 * y_ws_base + 0.48 * y_hdr)), 4)
    z_seat = round(eye_z - 0.13, 4)
    z_rear = round(z_seat - 0.46, 4)

    ddu_y = round(y_dash_top + (0.022 if is_gt_cup else 0.048), 4)
    ddu_z = round(z_dash_front + 0.010, 4)

    cfg = dict(
        cw=cw,
        roof_hw=roof_hw,
        roof_arch_y=0.042,
        roof_rise_rear=max(0.012, round(y_roof_ext - y_ws_top, 4)),
        dx=dx,
        y_floor=y_floor,
        y_door_top=y_door_top,
        y_ws_base=y_ws_base,
        z_ws_base=z_ws_base,
        z_ws_outer=z_ws_outer,
        y_hdr=y_hdr,
        z_hdr=z_hdr,
        z_rear=z_rear,
        a_pillar_mid=m["ap_mid"],
        vr_eye=[dx, eye_y, eye_z],
        cockpit_fov=68,
        cockpit_neig=3.8,
        sw_pivot=[dx, sw_y, sw_z],
        sw_tilt=14.0 if is_gt_cup else 16.0,
        sw_fak=2.6 if is_gt_cup else 2.8,
        y_dash_top=y_dash_top,
        z_dash_front=z_dash_front,
        z_seat=z_seat,
        ddu_center=(dx, ddu_y, ddu_z),
        ddu_size=(0.162, 0.074),
        ddu_tilt=12.0,
        dash_tile=waveA.T_CARBON if is_gt_cup else waveA.T_LEATHER,
        top_tile=waveA.T_ALCANTARA,
        console_style="gt3",
        x_con=-0.032,
        add_sunstrip=False,
        sunstrip_t=0.0,
        mir_m_center=(0.0, round(y_hdr - 0.052, 4), round(z_hdr - 0.020, 4)),
        mir_m_r=(0.082, 0.020),
        mir_m_yaw=-6.0,
        mir_m_cam=[0.0, round(y_roof_ext + 0.04, 3), -2.25],
        side_mirrors={
            "L": (mx, my, mz, 0.056, 0.031, 18.0, 2.5, 0.0, [round(mx + 0.065, 4), my, round(mz - 0.030, 4)]),
            "R": (-mx, my, mz, 0.056, 0.031, -18.0, 2.5, 0.0, [round(-mx - 0.065, 4), my, round(mz - 0.030, 4)]),
        },
    )

    sw_piv, wheel_parts = _load_clean_vulture_v8_wheel(cfg["sw_pivot"], scale=0.96)
    cfg["sw_pivot"] = sw_piv

    pb_dash = waveA.AAApart("INT_VR_Dash", rough=0.80, metal=0.08)
    pb_trim = waveA.AAApart("INT_VR_Trim", rough=0.34, metal=0.58)
    pb_con = waveA.AAApart("INT_VR_Console", rough=0.40, metal=0.22)
    pb_gauge = waveA.AAApart("INT_LiveDash", rolle="cockpit_emissive", rough=0.06, metal=0.02, open_driver_facing=True)
    pb_shift = waveA.AAApart("INT_VR_ShiftLED", rolle="cockpit_shift", rough=0.10, metal=0.0, open_driver_facing=True)
    pb_ctrl = waveA.AAApart("INT_VR_Controls", rough=0.30, metal=0.72)
    pb_seat = waveA.AAApart("INT_VR_Seats", rough=0.78, metal=0.05)
    pb_har = waveA.AAApart("INT_VR_Harness", rough=0.82, metal=0.10)
    pb_cage = waveA.AAApart("INT_VR_RollCage", rough=0.34, metal=0.68)
    pb_cab = waveA.AAApart("INT_VR_Cabin", rough=0.84, metal=0.06)

    waveA._add_curved_gt3_dashboard(pb_dash, pb_trim, pb_gauge, pb_shift, cfg)
    waveA._add_gt3_cabin_shell_doors_and_cage(pb_cab, pb_cage, pb_har, pb_trim, cfg)

    # Seal front A-pillar / door-cowl cheeks cleanly (zero sky/asphalt leak!)
    cheek_len = max(0.30, (z_ws_base - z_ws_outer) + 0.24)
    cheek_zc = 0.5 * (z_ws_outer - 0.12 + z_ws_base + 0.12)
    cheek_h = max(0.46, y_door_top - y_floor + 0.05)
    for sg in (-1.0, 1.0):
        pb_cab.add_box(
            (sg * (cw + 0.036), y_floor + cheek_h * 0.5 - 0.02, cheek_zc),
            (0.105, cheek_h, cheek_len), waveA.T_TRIM, bevel=0.008, segs=1,
        )
        pb_cab.add_box(
            (sg * (cw + 0.048), y_door_top - 0.006, 0.5 * (z_rear + z_ws_outer + 0.08)),
            (0.105, 0.038, max(0.88, (z_ws_outer + 0.14) - z_rear)), waveA.T_TRIM, bevel=0.006, segs=1,
        )

    waveA._add_gt3_center_console(pb_con, pb_ctrl, pb_gauge, cfg)
    waveA._add_gt3_footwell_pedals_and_equipment(pb_ctrl, pb_har, pb_con, cfg)
    waveA._add_gt3_bucket_seat_and_harness(pb_seat, pb_har, pb_trim, cfg)

    mir_m_list = []
    waveA._add_center_mirror_and_housing(pb_cab, mir_m_list, cfg)

    side_mir_parts = []
    sp_meta = {"M": {"pos": cfg["mir_m_cam"], "yaw": 0.0}}
    for sk in ("L", "R"):
        mx_i, my_i, mz_i, rx, ry, yaw_d, p_exp, pitch_d, cam_pos = cfg["side_mirrors"][sk]
        pb_cab.add_superellipse_bezel_collar((mx_i, my_i, mz_i), rx, ry, yaw_d, pitch_d, p_exp=p_exp, rim_w=0.0055, depth=0.012, tile=waveA.T_TRIM, segs=24)
        mE, mI = waveA.build_superellipse_mirror(mx_i, my_i, mz_i, rx, ry, yaw_d, sk, p_exp=p_exp, segs=24, pitch_deg=pitch_d)
        side_mir_parts.append((f"INT_Spiegel_{sk}", f"spiegel_{sk.lower()}", "fest", mE, mI, 0.04))
        sp_meta[sk] = {"pos": cam_pos, "yaw": round(yaw_d, 1)}

    teile_out, all_E, all_I = [], [], []
    cabin_tris = wheel_tris = 0

    def push(name, rol, grp, E_p, I_p, rough, tex=None, count_as="cabin"):
        nonlocal cabin_tris, wheel_tris
        if len(I_p) == 0:
            return
        e0 = sum(len(x) for x in all_E)
        i0 = sum(len(x) for x in all_I)
        all_E.append(E_p.astype(np.float32))
        all_I.append(I_p.astype(np.uint16))
        entry = {
            "name": name, "rolle": rol, "gruppe": grp,
            "ecke0": int(e0), "ecken": int(len(E_p)),
            "index0": int(i0), "indizes": int(len(I_p)),
            "rough": float(rough),
        }
        if tex:
            entry["tex"] = tex
        teile_out.append(entry)
        if count_as == "wheel":
            wheel_tris += len(I_p) // 3
        else:
            cabin_tris += len(I_p) // 3

    for pb in (pb_cab, pb_dash, pb_trim, pb_con, pb_ctrl, pb_seat, pb_har, pb_cage, pb_gauge, pb_shift):
        E_p, I_p = pb.finalize_to_arrays()
        push(pb.name, pb.rolle, pb.gruppe, E_p, I_p, pb.rough)

    for mE, mI in mir_m_list:
        push("INT_Spiegel_M", "spiegel_m", "fest", mE, mI, 0.04)
    for nm, r, grp, sE, sI, rg in side_mir_parts:
        push(nm, r, grp, sE, sI, rg)
    for nm, r, grp, sE, sI, rg, tx in wheel_parts:
        push(nm, r, grp, sE, sI, rg, tex=tx, count_as="wheel")

    E_final = np.vstack(all_E).astype(np.float32)
    I_final = np.concatenate(all_I).astype(np.uint16)
    assert np.all(np.isfinite(E_final)), f"{cid}: non-finite cockpit vertices!"

    hide_sorted = sorted(set(hide_names))
    cj_out = {
        "version": 3,
        "style": "vr_v2169_gt" if is_gt_cup else "vr_v2169_supercar",
        "atlas": waveA.CK_ATLAS,
        "atlas_n": waveA.CK_ATLAS_N,
        "vr_eye": [round(float(x), 4) for x in cfg["vr_eye"]],
        "cockpitFov": int(cfg["cockpit_fov"]),
        "cockpitNeig": round(float(cfg["cockpit_neig"]), 2),
        "cockpitAusblenden": hide_sorted,
        "vr_cut": [0, 0, 0, 0],
        "hide_old_interior": True,
        "ecken": int(len(E_final)),
        "indizes": int(len(I_final)),
        "teile": teile_out,
        "lenkrad": {
            "pivot": [round(float(x), 4) for x in cfg["sw_pivot"]],
            "tilt_deg": round(float(cfg["sw_tilt"]), 2),
            "faktor": float(cfg["sw_fak"]),
        },
        "spiegel": sp_meta,
    }

    meta_out, b_out = bin_kompakt.packen(cj_out, E_final, I_final)
    meta_out.pop("schritt", None)
    assert len(b_out) == meta_out["indexAb"] + meta_out["indizes"] * 2

    cp = os.path.join(out_dir, "cockpit.json")
    cb = os.path.join(out_dir, "cockpit.bin")
    with open(cb, "wb") as f:
        f.write(b_out)
    with open(cp, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_out, f, ensure_ascii=False, indent=1)

    # Run 3D sightline camera optimizer so vr_eye + cockpitNeig are guaranteed roof/wheel/dash clear!
    try:
        import optimize_cockpit_cameras_v2112 as opt_cam
        res_opt = opt_cam.optimize_car(out_dir, cid, dry_run=False)
        if res_opt:
            cj_re = json.load(open(cp, encoding="utf-8"))
            cfg["vr_eye"] = cj_re["vr_eye"]
            cfg["cockpit_neig"] = cj_re["cockpitNeig"]
            print(f"  [CAM-OPT] {cid}: vr_eye {res_opt['old']} -> {res_opt['new']} neig={res_opt['neig']} open={res_opt['a_open']:.1f}deg", flush=True)
    except Exception as exc:
        print(f"  [CAM-OPT] skipped ({exc})", flush=True)

    # Mirror vr_eye / cockpitFov / cockpitNeig / cockpitAusblenden into BOTH auto.json & auto_perf.json
    # AND calibrate haube: { vor, hoch, seite } from exact windshield base!
    haube_cal = {
        "vor": round(z_ws_base - 0.10, 3),
        "hoch": round(y_ws_base + 0.16, 3),
        "seite": 0.0,
    }
    for jn in ("auto.json", "auto_perf.json"):
        jp_m = os.path.join(out_dir, jn)
        if not os.path.isfile(jp_m):
            continue
        am = json.load(open(jp_m, encoding="utf-8"))
        am["vr_eye"] = cfg["vr_eye"]
        am["cockpitFov"] = int(cfg["cockpit_fov"])
        am["cockpitNeig"] = round(float(cfg["cockpit_neig"]), 2)
        am["cockpitAusblenden"] = hide_sorted
        if jn == "auto.json":
            am["haube"] = haube_cal
        else:
            am.pop("haube", None)
        with open(jp_m, "w", encoding="utf-8", newline="\n") as f:
            json.dump(am, f, ensure_ascii=False, indent=1)

    return cabin_tris, wheel_tris, len(b_out) / 1024.0, cfg, haube_cal


# ==============================================================================
# Light Measurement
# ==============================================================================
def _measure_lights(body_objs, fl_c, rl_c, hi, fallback_lights):
    front_pts, rear_pts = [], []
    for o in body_objs:
        r = o.get("_b2_role", "")
        if r not in ("scheinwerfer", "scheinwerferglas", "ruecklicht"):
            continue
        _, _, c, _ = _obj_vbbox_bl(o)
        if r in ("scheinwerfer", "scheinwerferglas") and c.y < fl_c.y - 0.10:
            front_pts.append(o)
        elif r == "ruecklicht" and c.y > rl_c.y + 0.10:
            rear_pts.append(o)

    lichter = {k: [list(x) for x in v] for k, v in fallback_lights.items()}
    if front_pts:
        flo, fhi = _exact_vbounds_bl(front_pts)
        y_f = flo.y
        z_f = (flo.z + fhi.z) * 0.5
        x_f = max(0.55, min(hi.x - 0.12, max(abs(flo.x), abs(fhi.x)) - 0.14))
        lichter["front"] = [
            [round(x_f, 3), round(z_f, 3), round(-y_f - 0.03, 3), 0.13],
            [round(-x_f, 3), round(z_f, 3), round(-y_f - 0.03, 3), 0.13],
        ]
    if rear_pts:
        rlo, rhi = _exact_vbounds_bl(rear_pts)
        y_r = rhi.y
        z_r = (rlo.z + rhi.z) * 0.5
        x_r = max(0.50, min(hi.x - 0.14, max(abs(rlo.x), abs(rhi.x)) - 0.14))
        lichter["rueck"] = [
            [round(x_r, 3), round(z_r, 3), round(-y_r + 0.03, 3), 0.12],
            [round(-x_r, 3), round(z_r, 3), round(-y_r + 0.03, 3), 0.12],
        ]
        lichter["brems"] = [
            [round(x_r, 3), round(z_r, 3), round(-y_r + 0.03, 3), 0.14],
            [round(-x_r, 3), round(z_r, 3), round(-y_r + 0.03, 3), 0.14],
        ]
    return lichter


# ==============================================================================
# Per-Car Import Pipelines
# ==============================================================================
def import_vulture_zr(work_dir):
    cid = "vulture_zr"
    out_dir = os.path.join(AUTOS_DIR, cid)
    os.makedirs(out_dir, exist_ok=True)
    # Clean stale files
    for fn in list(os.listdir(out_dir)):
        fp = os.path.join(out_dir, fn)
        if os.path.isfile(fp):
            os.remove(fp)

    meta_sf = json.load(open(os.path.join(work_dir, cid, "sketchfab_meta.json"), encoding="utf-8"))
    glb = os.path.join(work_dir, cid, "model.glb")
    print(f"\n==================== IMPORTING {cid} ====================", flush=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=glb)
    bpy.context.view_layer.update()

    # Load packed PIL images for pixel-exact classification & debranding
    pil_by_name = {}
    for im in bpy.data.images:
        if im.packed_file and im.packed_file.data:
            pil_by_name[im.name] = Image.open(io.BytesIO(bytes(im.packed_file.data))).convert("RGBA")
    img0_arr = np.asarray(pil_by_name["Image_0"], dtype=np.uint8)
    img2_arr = np.asarray(pil_by_name["Image_2"], dtype=np.uint8)

    # Generate debranded textures right away
    det_tex, wheel_tex = _debrand_vulture_zr_textures(out_dir, pil_by_name["Image_0"], pil_by_name["Image_2"])
    paint_tex = "tx_vulture_zr_paint.webp"
    # Rich Jetstream Blue metallic base paint
    Image.new("RGB", (512, 512), (16, 102, 182)).save(os.path.join(out_dir, paint_tex), "WEBP", quality=92, method=6)
    glass_tex = _ensure_solid_tex(out_dir, "tx_vulture_zr_glass.webp", (32, 42, 54, 178))
    lglass_tex = _ensure_solid_tex(out_dir, "tx_vulture_zr_lightglass.webp", (234, 240, 248, 52))
    carbon_tex = _ensure_solid_tex(out_dir, "tx_vulture_zr_carbon.webp", (22, 24, 28))
    mirror_tex = _ensure_solid_tex(out_dir, "tx_vulture_zr_mirror.webp", (210, 218, 226))

    # Bake hierarchy & normalize to exact length 4.476 m (already nose -Y, tail +Y, left +X, up +Z!)
    all_meshes = _bake_evaluated_meshes()
    all_meshes = _split_multi_material_objects(all_meshes)
    lo0, hi0 = _exact_vbounds_bl(all_meshes)
    scale_f = 4.476 / max(1e-5, float(hi0.y - lo0.y))
    ctr0 = Vector(((lo0.x + hi0.x) * 0.5, (lo0.y + hi0.y) * 0.5, lo0.z))
    norm_m = Matrix.Diagonal((scale_f, scale_f, scale_f, 1.0)) @ Matrix.Translation(-ctr0)
    for o in all_meshes:
        o.matrix_world = norm_m @ o.matrix_world
    bpy.context.view_layer.update()

    # Locate exact tire center midpoint Y from Wheel objects
    wheel_raw = [o for o in all_meshes if _mat_name(o).lower() == "wheel"]
    body_raw = [o for o in all_meshes if _mat_name(o).lower() != "wheel"]
    wlo_all, whi_all = _exact_vbounds_bl(wheel_raw)
    mid_wy = 0.5 * (wlo_all.y + whi_all.y)
    print(f"  Wheel raw bounds: lo={[round(x,3) for x in wlo_all]} hi={[round(x,3) for x in whi_all]} mid_wy={mid_wy:.3f}", flush=True)

    # ---- Step 1: Partition Wheel objects into stationary blue brake calipers vs 4 rotating wheels (tire + rim/rotor)! ----
    wheel_groups = {"fl": [], "fr": [], "rl": [], "rr": []}
    caliper_objs = []

    def classify_wheel_island(info):
        u_m, v_m = info["u_mean"], info["v_mean"]
        r, g, b, _ = info["rgba_mean"]
        ctr = info["ctr_bl"]
        sz = info["sz_bl"]
        # Blue brake calipers & dark grey brake pads/brackets sit in right half (u > 0.62, v in [0.22..0.68])
        # and are NOT wheel center caps (caps sit at (0.85, 0.17) and (0.82, 0.825))!
        is_blue_caliper = (b > r + 35.0 and b > 90.0)
        is_pad_bracket = (u_m > 0.62 and 0.22 < v_m < 0.66 and max(sz[1], sz[2]) < 0.36)
        if is_blue_caliper or is_pad_bracket:
            return "caliper"
        q = ("fl" if ctr[0] >= 0.0 else "fr") if ctr[1] < mid_wy else ("rl" if ctr[0] >= 0.0 else "rr")
        # Distinguish Tire vs Rim/Rotor for crisp matte rubber vs metallic alloy shader in vorschau_einheitlich!
        # Tire tread is left vertical strip (u_hi < 0.11); tire sidewall is dark charcoal (lum < 48) in outer ring!
        lum = 0.299 * r + 0.587 * g + 0.114 * b
        if info["u_hi"] < 0.12 or (lum < 48.0 and info["u_lo"] > 0.07 and info["u_hi"] < 0.68 and info["v_lo"] > 0.40):
            return f"{q}_tire"
        return f"{q}_rim"

    for o in wheel_raw:
        parts, st = _split_islands_by_classifier(o, classify_wheel_island, img_arr=img2_arr)
        print(f"  Wheel split '{o.name}': {st}", flush=True)
        for k, po in parts.items():
            if k == "caliper":
                po["_b2_role"] = "anbau"
                po["_b2_tex"] = wheel_tex
                caliper_objs.append(po)
            else:
                q, kind = k.split("_", 1)
                po["_b2_role"] = "rad"
                po["_b2_tex"] = wheel_tex
                po["_b2_wkind"] = kind
                wheel_groups[q].append(po)

    # ---- Step 2: Partition Body objects (Corvette material) into Paint, Carbon, Glass, HeadlightGlass, Headlight, Taillight, Mirror, Details, DROP Badges! ----
    body_buckets = {
        "karosserie": [],
        "carbon": [],
        "plate": [],
        "native_int": [],
        "glas": [],
        "scheinwerferglas": [],
        "scheinwerfer": [],
        "ruecklicht": [],
        "mirror": [],
        "anbau": [],
        "exhaust": [],
    }

    def classify_body_island(info):
        u0, u1 = info["u_lo"], info["u_hi"]
        v0, v1 = info["v_lo"], info["v_hi"]
        um, vm = info["u_mean"], info["v_mean"]
        r, g, b, a = info["rgba_mean"]
        ctr = info["ctr_bl"]
        sz = info["sz_bl"]

        # 1. DROP ZR1 side fender badges AND their 8 chrome side-bezel strips!
        if um > 0.52 and um < 0.93 and vm < 0.14:
            return None
        if abs(ctr[0]) > 0.85 and -0.84 < ctr[1] < -0.62 and 0.60 < ctr[2] < 0.68 and max(sz) < 0.20:
            return None
        # 2. DROP Corvette crossed-flags badges (u in [0.71..0.99], v in [0.17..0.30])!
        if um > 0.71 and 0.17 < vm < 0.30:
            return None
        # 3. Cabin glass & headlight lens covers (top-left translucent glass islands u < 0.39, v < 0.30)
        is_hl_cover = (u0 > 0.28 and u1 < 0.39 and v1 < 0.12 and ctr[1] < -1.10)
        is_dark_glass = (u1 < 0.34 and v1 < 0.30 and info["a_min"] < 245)
        if is_hl_cover:
            return "scheinwerferglas"
        if is_dark_glass:
            if ctr[1] < -1.15 and abs(ctr[0]) > 0.42:
                return "scheinwerferglas"
            # Polycarbonate supercharger hood window (centered X, front hood)
            if abs(ctr[0]) < 0.35 and ctr[1] < -0.45 and ctr[2] < 0.88:
                return "scheinwerferglas"
            return "glas"
        # 4. Rear taillights & 3rd brake light (red pixels at rear y > 1.45)
        if ctr[1] > 1.45 and r > 135 and g < 75 and b < 75:
            return "ruecklicht"
        # 5. Front headlight projector housings (bright white/silver at front y < -1.25, |x| > 0.42, z > 0.38)
        if ctr[1] < -1.25 and abs(ctr[0]) > 0.42 and ctr[2] > 0.38 and r > 155 and g > 155 and b > 155:
            return "scheinwerfer"
        # 6. Blue painted bodywork (bottom-right solid Jetstream Blue islands: u > 0.44, v > 0.44, B > R + 55)
        if u0 > 0.44 and v0 > 0.44 and b > 125 and (b - r) > 55 and (b - g) > 25:
            return "karosserie"
        # 7. Exterior side mirror reflective glass (tiny bright white quads inside mirror pods)
        if abs(ctr[0]) > 0.84 and -0.07 < ctr[1] < 0.03 and 0.80 < ctr[2] < 0.89 and r > 220 and g > 220 and b > 220:
            return "mirror"
        # 7b. Rear license plate ('OMEGA ZR' in debranded det_tex) — MUST run BEFORE carbon check
        # because the plate's 4 corner vertices sit on the dark metallic border (mean RGB ~15.8)!
        if ctr[1] > 2.10 and abs(ctr[0]) < 0.35 and 0.44 < ctr[2] < 0.68 and u0 > 0.52 and v0 > 0.31 and v1 < 0.47:
            return "plate"
        # 7c. DROP native static windshield wipers (replaced by animated 3D dual_tandem aero wipers!)
        if (
            info["lo_bl"][1] >= -0.785 and info["hi_bl"][1] <= -0.440
            and info["lo_bl"][2] >= 0.750 and info["hi_bl"][2] <= 0.825
            and sz[0] < 0.75 and max(r, g, b) < 16.0
        ):
            return None
        # 7d. Route native crude cabin interior (dashboard slab, steering wheel/hub, seats) to INT_NativeCabin
        # so it stays hidden in VR cockpit mode (cockpitAusblenden) and NEVER obstructs INT_LiveDash!
        is_native_dash = (
            abs(ctr[0]) < 0.10 and -0.55 < ctr[1] < -0.30 and 0.60 < ctr[2] < 0.82
            and info["hi_bl"][1] > -0.25 and info["lo_bl"][2] < 0.68
        )
        is_native_wheel = (
            0.15 < ctr[0] < 0.56 and -0.25 < ctr[1] < 0.05 and 0.45 < ctr[2] < 0.86 and sz[0] < 0.50
        )
        is_native_seat = (
            0.20 < abs(ctr[0]) < 0.55 and 0.60 < ctr[1] < 0.88 and 0.52 < ctr[2] < 0.99 and sz[1] < 0.30
        )
        if (is_native_dash or is_native_wheel or is_native_seat) and max(r, g, b) < 16.0:
            return "native_int"
        # 8. Pure-black carbon roof, B-pillar halo, A-pillars, window frames, splitter, skirts & diffuser!
        # Giving them dedicated solid satin-carbon texture prevents ANY UV bleed from adjacent light patches!
        if max(r, g, b) < 16.0 and info["a_min"] >= 160:
            return "carbon"
        # 9. Exhaust tips at rear lower center (y > 1.70, |x| < 0.38, z < 0.42)
        if ctr[1] > 1.70 and abs(ctr[0]) < 0.38 and ctr[2] < 0.42:
            return "exhaust"
        return "anbau"

    for o in body_raw:
        parts, st = _split_islands_by_classifier(o, classify_body_island, img_arr=img0_arr)
        print(f"  Body split '{o.name}': {st}", flush=True)
        for k, po in parts.items():
            body_buckets[k].append(po)

    # Join each wheel quadrant cleanly into Tire + Rim
    for q in ("fl", "fr", "rl", "rr"):
        tires = [o for o in wheel_groups[q] if o.get("_b2_wkind") == "tire"]
        rims = [o for o in wheel_groups[q] if o.get("_b2_wkind") != "tire"]
        joined = []
        if tires:
            jt = _join_objects(tires, f"Wheel_{cid}_{q}_Tire")
            jt["_b2_role"] = "rad"
            jt["_b2_tex"] = wheel_tex
            joined.append(jt)
        if rims:
            jr = _join_objects(rims, f"Wheel_{cid}_{q}_Rim")
            jr["_b2_role"] = "rad"
            jr["_b2_tex"] = wheel_tex
            joined.append(jr)
        wheel_groups[q] = joined

    # Join body buckets cleanly
    body_objs = []
    karo_main = _join_objects(body_buckets["karosserie"], f"Body_{cid}_Paint")
    assert karo_main is not None, "vulture_zr: no karosserie polygons found!"
    karo_main["_b2_role"] = "karosserie"
    karo_main["_b2_tex"] = paint_tex
    body_objs.append(karo_main)

    hide_zr = []
    for bkey, bname, brole, btex in [
        ("carbon", f"Ext_{cid}_Carbon", "anbau", carbon_tex),
        ("plate", f"Ext_{cid}_Plate", "anbau", det_tex),
        ("native_int", f"INT_NativeCabin_{cid}", "anbau", carbon_tex),
        ("glas", f"Ext_{cid}_Glas", "glas", glass_tex),
        ("scheinwerferglas", f"Ext_{cid}_HeadlightGlass", "scheinwerferglas", lglass_tex),
        ("scheinwerfer", f"Ext_{cid}_Scheinwerfer", "scheinwerfer", det_tex),
        ("ruecklicht", f"Ext_{cid}_Ruecklicht", "ruecklicht", det_tex),
        ("mirror", f"Ext_{cid}_Mirror", "anbau", mirror_tex),
        ("anbau", f"Ext_{cid}_Details", "anbau", det_tex),
        ("exhaust", f"Ext_{cid}_Exhaust", "anbau", det_tex),
    ]:
        if body_buckets[bkey]:
            jo = _join_objects(body_buckets[bkey], bname)
            jo["_b2_role"] = brole
            jo["_b2_tex"] = btex
            body_objs.append(jo)
            if bkey in ("mirror", "native_int"):
                hide_zr.append(jo.name[:48])

    if caliper_objs:
        jcal = _join_objects(caliper_objs, f"Ext_{cid}_Caliper")
        jcal["_b2_role"] = "anbau"
        jcal["_b2_tex"] = wheel_tex
        body_objs.append(jcal)

    bpy.context.view_layer.update()
    all_objs = list(body_objs) + sum(wheel_groups.values(), [])

    # Measure wheel specs strictly from TIRE bounds (exact outer diameter & hub center!)
    def wheel_spec(objs_w):
        tire_only = [o for o in objs_w if "tire" in o.name.lower()]
        wlo, whi = _exact_vbounds_bl(tire_only or objs_w)
        ctr = (wlo + whi) * 0.5
        diam = max(whi.y - wlo.y, whi.z - wlo.z)
        # Width from full wheel assembly
        flo, fhi = _exact_vbounds_bl(objs_w)
        wid = max(0.18, fhi.x - flo.x)
        return ctr, diam, wid

    fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
    fr_c, _, _ = wheel_spec(wheel_groups["fr"])
    rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
    rr_c, _, _ = wheel_spec(wheel_groups["rr"])
    assert fl_c.y < -0.5 and fl_c.x > 0.45, f"vulture_zr orientation error: FL={fl_c}"
    assert rl_c.y > 0.5 and rl_c.x > 0.45, f"vulture_zr orientation error: RL={rl_c}"

    # Level rake so FL & RL tire bottoms sit flush on Z = 0.0
    fl_bot = fl_c.z - fl_d * 0.5
    rl_bot = rl_c.z - rl_d * 0.5
    if abs(fl_bot - rl_bot) > 0.002:
        wb = rl_c.y - fl_c.y
        pitch = math.asin(max(-0.08, min(0.08, (fl_bot - rl_bot) / max(1.0, wb))))
        piv = Vector((0.0, rl_c.y, rl_bot))
        R_lvl = Matrix.Translation(piv) @ Matrix.Rotation(pitch, 4, "X") @ Matrix.Translation(-piv)
        for o in all_objs:
            o.matrix_world = R_lvl @ o.matrix_world
        bpy.context.view_layer.update()
        fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
        fr_c, _, _ = wheel_spec(wheel_groups["fr"])
        rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
        rr_c, _, _ = wheel_spec(wheel_groups["rr"])

    min_wbot = min(fl_c.z - fl_d * 0.5, rl_c.z - rl_d * 0.5)
    if abs(min_wbot) > 0.0002:
        dz_w = Matrix.Translation((0.0, 0.0, -min_wbot))
        for o in all_objs:
            o.matrix_world = dz_w @ o.matrix_world
        bpy.context.view_layer.update()
        fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
        fr_c, _, _ = wheel_spec(wheel_groups["fr"])
        rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
        rr_c, _, _ = wheel_spec(wheel_groups["rr"])

    fl_run = _measure_wheel_runout_mm(wheel_groups["fl"], fl_c, fl_d)
    rl_run = _measure_wheel_runout_mm(wheel_groups["rl"], rl_c, rl_d)
    print(f"  Wheels grounded: FL ctr={[round(x,3) for x in fl_c]} D={fl_d:.3f} W={fl_w:.3f} runout={fl_run:.2f}mm", flush=True)
    print(f"                   RL ctr={[round(x,3) for x in rl_c]} D={rl_d:.3f} W={rl_w:.3f} runout={rl_run:.2f}mm", flush=True)

    # Decimate smoothly to target ~40k-45k full tris (including +4.6k dual wipers -> strictly <= 48k!)
    # NEVER decimate Ext_vulture_zr_Carbon (preserves crisp roof, B-pillar & window frames with zero bridge artifacts!)
    for o in body_objs:
        n = len(o.data.polygons)
        r = o.get("_b2_role", "anbau")
        nl = o.name.lower()
        if r == "karosserie" and n > 10800:
            _decimate_in_place(o, 10500.0 / n)
        elif "caliper" in nl and n > 1800:
            _decimate_in_place(o, 1600.0 / n)
        elif "exhaust" in nl and n > 1100:
            _decimate_in_place(o, 950.0 / n)
        elif "details" in nl and n > 4200:
            _decimate_in_place(o, 3800.0 / n)
    for q in ("fl", "rl"):
        for o in wheel_groups[q]:
            n = len(o.data.polygons)
            if "rim" in o.name.lower() and n > 2400:
                _decimate_in_place(o, 2200.0 / n)
            elif "tire" in o.name.lower() and n > 1400:
                _decimate_in_place(o, 1300.0 / n)

    # Smart-UV-project unified karosserie AFTER decimation for crisp 3D BVH PBR baking!
    _smart_uv_project_object(karo_main)
    bpy.context.view_layer.update()

    # Build compact exterior-visible interior silhouette so translucent windows look great from outside!
    ext_cab_info, ext_cab_E, ext_cab_I = _build_ext_cabin_silhouette(
        cid, out_dir, cw=0.68, y_floor=0.18, y_dash=0.73, z_dash=0.10, z_rear=-0.90, z_seat=-0.46
    )

    lo, hi = _exact_vbounds_bl(all_objs)
    roof_objs = [o for o in body_objs if o.get("_b2_role") in ("karosserie", "glas") or "carbon" in o.name.lower()]
    _, khi = _exact_vbounds_bl(roof_objs)

    # Export full (~40k-44k incl wipers) and perf (~13.5k-15k incl +4.6k dual wipers!)
    full_parts, perf_parts = [], []
    body_tris_tot = sum(len(o.data.polygons) for o in body_objs)
    wheel_tris_l = sum(len(o.data.polygons) for o in (wheel_groups["fl"] + wheel_groups["rl"]))
    # Pre-wiper perf target ~9,200 tris (+4,632 dual wipers = ~13,800 tris, dead-center in 10k..16k!)
    perf_body_ratio = min(0.32, max(0.14, 5200.0 / max(1.0, body_tris_tot)))
    perf_wheel_ratio = min(0.36, max(0.22, 2600.0 / max(1.0, wheel_tris_l)))
    print(f"  Post-decimate raw tris: body={body_tris_tot}, wheels(FL+RL)={wheel_tris_l} | perf_ratios=({perf_body_ratio:.2f}, {perf_wheel_ratio:.2f})", flush=True)

    def push_obj(o, grp, role, tex_fn, extra_info, xform_extra=None):
        E, I = _extract_mesh_triangles_app(o, xform_extra=xform_extra)
        if E is None or len(I) < 3:
            return
        info = {"name": o.name[:48], "rolle": role, "gruppe": grp, "tex": tex_fn}
        info.update(extra_info)
        full_parts.append((info, E, I))
        # Preserve small glass/mirror/lamp parts cleanly, decimate larger body/wheel/carbon meshes for crisp perf LOD
        if role in ("glas", "scheinwerferglas") or len(o.data.polygons) < 260:
            perf_parts.append((info, E, I))
        else:
            if grp == "rad":
                r_use = perf_wheel_ratio
            elif "carbon" in o.name.lower():
                r_use = 0.18
            elif role == "karosserie":
                r_use = 0.22
            else:
                r_use = perf_body_ratio
            dec = base._decimate_copy(o, r_use)
            Ed, Id = _extract_mesh_triangles_app(dec, xform_extra=xform_extra)
            bpy.data.objects.remove(dec, do_unlink=True)
            if Ed is not None and len(Id) >= 3:
                perf_parts.append((info, Ed, Id))
            else:
                perf_parts.append((info, E, I))

    for o in body_objs:
        push_obj(o, "auto", o.get("_b2_role", "anbau"), o["_b2_tex"], {})
    full_parts.append((ext_cab_info, ext_cab_E, ext_cab_I))
    perf_parts.append((ext_cab_info, ext_cab_E, ext_cab_I))

    for achse, wlist, ctr, diam, wid in (
        ("vorn", wheel_groups["fl"], fl_c, fl_d, fl_w),
        ("hinten", wheel_groups["rl"], rl_c, rl_d, rl_w),
    ):
        ux = Matrix.Diagonal((1.0 / wid, 1.0 / diam, 1.0 / diam, 1.0)) @ Matrix.Translation(-ctr)
        for o in wlist:
            push_obj(o, "rad", "rad", o["_b2_tex"], {"achse": achse}, xform_extra=ux)

    v_achse = -fl_c.y
    h_achse = -rl_c.y
    laenge = float(hi.y - lo.y)
    breite = float(hi.x - lo.x)
    hoehe = float(khi.z - max(0.0, lo.z))
    radstand = float(v_achse - h_achse)
    spur_v = float(abs(fl_c.x) + abs(fr_c.x))
    spur_h = float(abs(rl_c.x) + abs(rr_c.x))

    lichter = _measure_lights(body_objs, fl_c, rl_c, hi, {
        "front": [[0.72, 0.56, 1.94, 0.13], [-0.72, 0.56, 1.94, 0.13]],
        "rueck": [[0.62, 0.72, -2.14, 0.12], [-0.62, 0.72, -2.14, 0.12]],
        "brems": [[0.62, 0.72, -2.14, 0.14], [-0.62, 0.72, -2.14, 0.14]],
    })

    # Street-performance Supercar suspension (NOT GT3!)
    phys = {
        "masse": 1515.0, "gefedert": 1405.0, "schwerpunktHoehe": 0.34,
        "a": round(abs(v_achse), 3), "b": round(abs(h_achse), 3),
        "massenVerteilung": 0.52,
        "lenkGrad": 40.0, "bremsVorn": 0.58,
        "cw": 0.35, "cx": 0.35, "stirnflaeche": 1.94,
        "abtrieb": 0.16, "auftriebVorn": 0.06, "auftriebHinten": 0.12,
        "fluegelVorn": 0.03, "fluegelHinten": 0.09,
        "leistungKw": 476.0, "antrieb": "rwd",
        "leerlauf": 800.0, "begrenzer": 6600.0,
        "feder": {
            "vorn": {"k": 145000, "druck": 11000, "zug": 17000, "weg": 0.085, "stab": 54000},
            "hinten": {"k": 162000, "druck": 12000, "zug": 18500, "weg": 0.085, "stab": 44000},
        },
        "radstand": round(radstand, 4),
        "vorderachse": round(v_achse, 4),
        "hinterachse": round(h_achse, 4),
        "laenge": round(laenge, 4),
        "breite": round(breite, 4),
        "hoehe": round(hoehe, 4),
        "reifen": {
            "vorn": {"radius": round(fl_d * 0.5, 4), "breite": round(fl_w, 4), "spur": round(spur_v, 4), "bodenfreiheit": 0.0, "mu": 1.24},
            "hinten": {"radius": round(rl_d * 0.5, 4), "breite": round(rl_w, 4), "spur": round(spur_h, 4), "bodenfreiheit": 0.0, "mu": 1.24},
        },
    }

    base._make_shadow_png(out_dir, breite, laenge)
    meta_base = {
        "name": "Vulture ZR Supercar",
        "kennung": "vulturezr",
        "quelle": f"Sketchfab: CC BY 4.0 Community Asset by {meta_sf['user']['username']} (siehe LIZENZ.txt)",
        "lizenz": "CC BY 4.0 (siehe LIZENZ.txt)",
        "koordinaten": "m; +x links, +y oben, +z vorn",
        "uvV": "app",
        "markenErsetzt": True,
        "schatten": "shadow.png",
        "glas": {"alpha": 0.28, "tint": [0.68, 0.76, 0.84], "glanz": 0.94},
        "lichter": lichter,
        "haube": {"vor": 0.65, "hoch": 0.96, "seite": 0.0},
        "physik": phys,
        "steckbrief": {
            "charakter": {
                "de": "Amerikanischer Frontmotor-Supersportwagen mit Kompressor-V8 unter transparentem Haubenfenster, Carbon-Aero-Paket und präziser Straßen-Performance-Abstimmung.",
                "en": "Front-engine American supercar with a supercharged V8 visible beneath the polycarbonate hood window, carbon aero accents and agile street-performance suspension.",
                "es": "Superdeportivo americano de motor delantero con V8 sobrealimentado bajo ventana transparente en el capó, detalles en carbono y suspensión deportiva de calle.",
            },
            "motor": {
                "de": "6,2 l V8 Kompressor (647 PS / 476 kW)",
                "en": "6.2 L Supercharged V8 (647 hp / 476 kW)",
                "es": "6,2 L V8 Sobrealimentado (647 CV / 476 kW)",
            },
            "daten": {"hubraum": 6.2, "ps": 647},
        },
    }

    nv, nt, np_cnt = base._write_bin_and_json(out_dir, "auto.bin", "auto.json", full_parts, meta_base, is_perf=False)
    pv, pt, pp_cnt = base._write_bin_and_json(out_dir, "auto_perf.bin", "auto_perf.json", perf_parts, meta_base, is_perf=True)
    perf_bytes = _pack_perf_k16(out_dir)

    # Build AAA 6-DOF VR Cockpit
    c_tris, w_tris, ck_kb, ck_cfg, haube_cal = _build_vr_cockpit_for_car(
        cid, out_dir, hide_names=[ext_cab_info["name"]] + hide_zr, is_gt_cup=False
    )

    # Inject clean dual_tandem aero 3D windshield wipers
    wischer_mod.CAR_SPECS[cid] = ("dual_tandem", "aero")
    wischer_mod.process_car(cid)

    # Write LIZENZ.txt
    with open(os.path.join(out_dir, "LIZENZ.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write(
            f"Vulture ZR Supercar (vulture_zr)\n"
            f"Original-Modell: {meta_sf['name']}\n"
            f"Autor: {meta_sf['user']['displayName']} (@{meta_sf['user']['username']}, {meta_sf['user']['profileUrl']})\n"
            f"Sketchfab-URL: {meta_sf['viewerUrl']}\n"
            f"Lizenz: Creative Commons Attribution 4.0 International (CC BY 4.0) — {meta_sf['license']['url']}\n"
            f"Bearbeitung fuer OmegaSim:\n"
            f"  - Vollstaendig markenfrei entbrandet (alle Markenembleme, Schriftzuege, Nabendeckel, LS9-Aufdrucke & Kennzeichen entfernt/ersetzt durch OMEGA ZR).\n"
            f"  - Normalisiert auf OmegaSim-Koordinaten (+X links, +Y oben, +Z vorn; Raeder buendig auf Y=0.0, bodenfreiheit=0).\n"
            f"  - 4 separate rotierende Radeinheiten (Bremssaettel stationaer), k16-Performance-LOD (auto_perf.bin), 3D-Scheibenwischer (dual_tandem aero),\n"
            f"    gebackene 3D-BVH-PBR-Karten (pbr_orm.webp, pbr_nrm.webp) und 6-DOF-VR-Cockpit (cockpit.bin) erstellt mit tools/import_v2169_b2.py.\n"
        )

    return {
        "cid": cid, "nv": nv, "nt": nt, "np": np_cnt, "pv": pv, "pt": pt,
        "perf_kb": perf_bytes / 1024.0, "c_tris": c_tris, "w_tris": w_tris, "ck_kb": ck_kb,
        "fl_run_mm": fl_run, "rl_run_mm": rl_run, "haube": haube_cal, "vr_eye": ck_cfg["vr_eye"],
        "laenge": laenge, "breite": breite, "hoehe": hoehe, "radstand": radstand,
    }


def import_furai_eclipse(work_dir):
    cid = "furai_eclipse"
    out_dir = os.path.join(AUTOS_DIR, cid)
    os.makedirs(out_dir, exist_ok=True)
    for fn in list(os.listdir(out_dir)):
        fp = os.path.join(out_dir, fn)
        if os.path.isfile(fp):
            os.remove(fp)

    meta_sf = json.load(open(os.path.join(work_dir, cid, "sketchfab_meta.json"), encoding="utf-8"))
    glb = os.path.join(work_dir, cid, "model.glb")
    print(f"\n==================== IMPORTING {cid} ====================", flush=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=glb)
    bpy.context.view_layer.update()

    # CRITICAL: Evaluate Armature / rigging modifiers into static Z-up world-space meshes!
    all_meshes_raw = _bake_evaluated_meshes()
    all_meshes_raw = _split_multi_material_objects(all_meshes_raw)
    bpy.context.view_layer.update()

    # Evaluated furai_eclipse has nose at +Y, tail at -Y -> rotate 180 deg around Z so nose is -Y, tail is +Y!
    rot_m = Matrix.Rotation(math.pi, 4, "Z")
    for o in all_meshes_raw:
        o.matrix_world = rot_m @ o.matrix_world
    bpy.context.view_layer.update()

    # PURGE stray Blender rig / bone-shape widget meshes (e.g. Icosphere at Z=-1..+1 with no material!)
    tlo_raw, thi_raw = _exact_vbounds_bl([o for o in all_meshes_raw if _mat_name(o).lower() == "tire"])
    all_meshes = []
    for o in all_meshes_raw:
        mn = _mat_name(o)
        sem = (o.get("_sem_name") or "").lower()
        nl = o.name.lower()
        olo, ohi, _, _ = _obj_vbbox_bl(o)
        if (
            not mn
            or any(k in nl or k in sem for k in ("icosphere", "wgt_", "widget", "gizmo", "bone"))
            or olo.z < tlo_raw.z - 0.08
            or olo.z > thi_raw.z + 1.20
        ):
            print(f"  [PURGE-RIG] dropped '{o.name}' sem='{o.get('_sem_name')}' mat='{mn}' z=[{olo.z:.2f}..{ohi.z:.2f}]", flush=True)
            o.hide_render = True
            o.hide_viewport = True
            continue
        all_meshes.append(o)

    # Scale to exact target length 4.680 m & center XY
    lo0, hi0 = _exact_vbounds_bl(all_meshes)
    scale_f = 4.680 / max(1e-5, float(hi0.y - lo0.y))
    ctr0 = Vector(((lo0.x + hi0.x) * 0.5, (lo0.y + hi0.y) * 0.5, lo0.z))
    norm_m = Matrix.Diagonal((scale_f, scale_f, scale_f, 1.0)) @ Matrix.Translation(-ctr0)
    for o in all_meshes:
        o.matrix_world = norm_m @ o.matrix_world
    bpy.context.view_layer.update()

    # Partition objects cleanly by material & semantic name
    wheel_groups = {"fl": [], "fr": [], "rl": [], "rr": []}
    paint_objs = []
    glass_objs = []
    headlight_objs = []
    taillight_objs = []
    int_objs = []
    ext_by_group = {}  # group_key -> list of objs

    # Determine wheel Y midpoint from Tire objects
    tire_objs_tmp = [o for o in all_meshes if _mat_name(o).lower() == "tire"]
    tlo_a, thi_a = _exact_vbounds_bl(tire_objs_tmp)
    mid_wy = 0.5 * (tlo_a.y + thi_a.y)

    for o in all_meshes:
        mn = _mat_name(o)
        ml = mn.lower()
        sem = (o.get("_sem_name") or "").lower()
        _, _, ctr, sz = _obj_vbbox_bl(o)

        # Drop 3D emblem/logo letter meshes to guarantee 100% clean brand-free presentation & save ~4k tris
        if ml in ("logomain", "logosecondary"):
            o.hide_render = True
            o.hide_viewport = True
            continue

        # Rotating wheels: Tire & RimPaint* & Brake_Disk (KEEP BrakePad calipers stationary in body!)
        if ml == "tire" or ml.startswith("rimpaint"):
            q = ("fl" if ctr.x >= 0.0 else "fr") if ctr.y < mid_wy else ("rl" if ctr.x >= 0.0 else "rr")
            o["_b2_role"] = "rad"
            o["_b2_wkind"] = "tire" if ml == "tire" else f"rim_{ml}"
            wheel_groups[q].append(o)
            continue

        if ml in ("brake_disk", "brake disk"):
            # Brake disks span left+right on front or rear axle -> split cleanly into L/R rotating discs!
            is_front = ctr.y < mid_wy
            parts = _split_mesh_by_fn(o, lambda c, f=is_front: ("fl" if c.x >= 0 else "fr") if f else ("rl" if c.x >= 0 else "rr"))
            for q, po in parts.items():
                po["_b2_role"] = "rad"
                po["_b2_wkind"] = "rim_disc"
                wheel_groups[q].append(po)
            continue

        # Stationary brake calipers (BrakePad) -> keep in body!
        if ml == "brakepad":
            ext_by_group.setdefault("Caliper", []).append(o)
            continue

        if ml == "carpaint":
            paint_objs.append(o)
            continue

        if ml == "glass":
            # Split front headlight glass covers (y < -1.42) vs cabin/engine glass!
            parts = _split_mesh_by_fn(o, lambda c: "scheinwerferglas" if c.y < -1.42 else "glas")
            for k, po in parts.items():
                po["_b2_role"] = k
                glass_objs.append(po)
            continue

        if ml in ("redtintglass", "taillight", "reverselight"):
            o["_b2_role"] = "ruecklicht"
            taillight_objs.append(o)
            continue

        if ml == "headlight":
            o["_b2_role"] = "scheinwerfer"
            headlight_objs.append(o)
            continue

        # Interior objects -> lightweight exterior-visible cabin (hidden in VR cockpit!)
        if (
            "int_" in sem
            or "steeringwheel" in sem
            or ml in ("interiorfabric", "interiorfabriccolortrim", "interiorplastic", "interiorlight",
                      "cockpitscreen", "steeringwheelscreen", "aluminuminterior", "stickerlabels")
        ):
            int_objs.append(o)
            continue

        # Group exterior anbau parts by shader/visual category so material classification & draw calls stay super clean!
        if ml == "mirror":
            ext_by_group.setdefault("Mirror", []).append(o)
        elif ml in ("exhaustmetal", "exhaustmetaldark"):
            ext_by_group.setdefault("Exhaust", []).append(o)
        elif ml in ("chrome", "enginemetal", "enginealuminum", "chassisaluminium", "suspensionspring"):
            ext_by_group.setdefault(f"Chrome_{mn}", []).append(o)
        elif ml in ("carbonaccent", "chassiscarbon", "enginecarbon"):
            ext_by_group.setdefault("Carbon", []).append(o)
        elif ml in ("blackrubber", "radiator", "battery", "enginecoveraccent1", "enginedarkmetal"):
            ext_by_group.setdefault("Schwarz", []).append(o)
        elif ml == "enginecoveraccent2":
            ext_by_group.setdefault("EngineAccent", []).append(o)
        else:
            ext_by_group.setdefault(f"Trim_{mn[:12]}", []).append(o)

    # Join wheels cleanly per quadrant (Tire + RimMain + RimAccent/Secondary + BrakeDisc)
    tex_cache = {}
    mat_idx = [0]
    paint_tex = "tx_furai_eclipse_paint.webp"
    Image.new("RGB", (512, 512), (236, 240, 246)).save(os.path.join(out_dir, paint_tex), "WEBP", quality=92, method=6)
    glass_tex = _ensure_solid_tex(out_dir, "tx_furai_eclipse_glass.webp", (175, 198, 218, 78))
    lglass_tex = _ensure_solid_tex(out_dir, "tx_furai_eclipse_lightglass.webp", (234, 240, 248, 52))
    hl_tex = _ensure_solid_tex(out_dir, "tx_furai_eclipse_headlight.webp", (242, 246, 252))
    tl_tex = _ensure_solid_tex(out_dir, "tx_furai_eclipse_taillight.webp", (222, 24, 34))
    tire_tex = _ensure_solid_tex(out_dir, "tx_furai_eclipse_tire.webp", (26, 28, 32))
    rim_main_tex = _ensure_solid_tex(out_dir, "tx_furai_eclipse_rim_main.webp", (118, 124, 134))
    rim_dark_tex = _ensure_solid_tex(out_dir, "tx_furai_eclipse_rim_dark.webp", (34, 36, 42))
    disc_tex = _ensure_solid_tex(out_dir, "tx_furai_eclipse_disc.webp", (184, 188, 196))
    caliper_tex = _ensure_solid_tex(out_dir, "tx_furai_eclipse_caliper.webp", (206, 26, 46))  # Sport motorsport crimson caliper!
    carbon_tex = _ensure_solid_tex(out_dir, "tx_furai_eclipse_carbon.webp", (26, 28, 32))
    schwarz_tex = _ensure_solid_tex(out_dir, "tx_furai_eclipse_schwarz.webp", (20, 22, 26))
    exhaust_tex = _ensure_solid_tex(out_dir, "tx_furai_eclipse_exhaust.webp", (172, 168, 164))
    chrome_tex = _ensure_solid_tex(out_dir, "tx_furai_eclipse_chrome.webp", (208, 212, 218))
    int_tex = _ensure_solid_tex(out_dir, "tx_furai_eclipse_extcabin.webp", (24, 26, 30))

    for q in ("fl", "fr", "rl", "rr"):
        by_wk = {}
        for o in wheel_groups[q]:
            wk = o.get("_b2_wkind", "rim_main")
            if wk == "tire":
                gk, gtex = "Tire", tire_tex
            elif wk == "rim_disc":
                gk, gtex = "Rim_Disc", disc_tex
            elif "accent" in wk or "secondary" in wk:
                gk, gtex = "Rim_Accent", rim_dark_tex
            else:
                gk, gtex = "Rim_Main", rim_main_tex
            by_wk.setdefault((gk, gtex), []).append(o)
        joined = []
        for (gk, gtex), lst in sorted(by_wk.items()):
            jo = _join_objects(lst, f"Wheel_{cid}_{q}_{gk}")
            jo["_b2_role"] = "rad"
            jo["_b2_tex"] = gtex
            joined.append(jo)
        wheel_groups[q] = joined

    # Join body parts cleanly
    body_objs = []
    karo_main = _join_objects(paint_objs, f"Body_{cid}_Paint")
    assert karo_main is not None, "furai_eclipse: no CarPaint mesh found!"
    karo_main["_b2_role"] = "karosserie"
    karo_main["_b2_tex"] = paint_tex
    body_objs.append(karo_main)

    g_cab = [o for o in glass_objs if o.get("_b2_role") == "glas"]
    g_hl = [o for o in glass_objs if o.get("_b2_role") == "scheinwerferglas"]
    if g_cab:
        jg = _join_objects(g_cab, f"Ext_{cid}_Glas")
        jg["_b2_role"] = "glas"; jg["_b2_tex"] = glass_tex
        body_objs.append(jg)
    if g_hl:
        jgh = _join_objects(g_hl, f"Ext_{cid}_HeadlightGlass")
        jgh["_b2_role"] = "scheinwerferglas"; jgh["_b2_tex"] = lglass_tex
        body_objs.append(jgh)
    if headlight_objs:
        jhl = _join_objects(headlight_objs, f"Ext_{cid}_Scheinwerfer")
        jhl["_b2_role"] = "scheinwerfer"; jhl["_b2_tex"] = hl_tex
        body_objs.append(jhl)
    if taillight_objs:
        jtl = _join_objects(taillight_objs, f"Ext_{cid}_Ruecklicht")
        jtl["_b2_role"] = "ruecklicht"; jtl["_b2_tex"] = tl_tex
        body_objs.append(jtl)

    hide_names = []
    for gk, lst in sorted(ext_by_group.items()):
        jo = _join_objects(lst, f"Ext_{cid}_{gk}")
        jo["_b2_role"] = "anbau"
        if gk == "Caliper":
            jo["_b2_tex"] = caliper_tex
        elif gk == "Carbon":
            jo["_b2_tex"] = carbon_tex
        elif gk == "Schwarz":
            jo["_b2_tex"] = schwarz_tex
        elif gk == "Exhaust":
            jo["_b2_tex"] = exhaust_tex
        elif gk == "Mirror":
            jo["_b2_tex"] = chrome_tex
            hide_names.append(jo.name[:48])  # hide static mirror glass in VR cockpit so live mirrors never z-fight!
        elif gk.startswith("Chrome"):
            jo["_b2_tex"] = chrome_tex
        else:
            mat0 = lst[0].data.materials[0] if lst[0].data.materials else None
            jo["_b2_tex"] = _export_brandfree_solid_or_tex(cid, mat0, out_dir, tex_cache, mat_idx)
        body_objs.append(jo)

    if int_objs:
        ji = _join_objects(int_objs, f"INT_ExtInterior_{cid}")
        ji["_b2_role"] = "anbau"
        ji["_b2_tex"] = int_tex
        body_objs.append(ji)
        hide_names.append(ji.name[:48])

    bpy.context.view_layer.update()
    all_objs = list(body_objs) + sum(wheel_groups.values(), [])

    def wheel_spec(objs_w):
        tire_only = [o for o in objs_w if "tire" in o.name.lower()]
        wlo, whi = _exact_vbounds_bl(tire_only or objs_w)
        ctr = (wlo + whi) * 0.5
        diam = max(whi.y - wlo.y, whi.z - wlo.z)
        flo, fhi = _exact_vbounds_bl(objs_w)
        wid = max(0.20, fhi.x - flo.x)
        return ctr, diam, wid

    fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
    fr_c, _, _ = wheel_spec(wheel_groups["fr"])
    rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
    rr_c, _, _ = wheel_spec(wheel_groups["rr"])
    assert fl_c.y < -0.5 and fl_c.x > 0.45, f"furai_eclipse orientation error: FL={fl_c}"
    assert rl_c.y > 0.5 and rl_c.x > 0.45, f"furai_eclipse orientation error: RL={rl_c}"

    # Level rake & seat FL/RL tire bottoms flush on Z = 0.0
    fl_bot = fl_c.z - fl_d * 0.5
    rl_bot = rl_c.z - rl_d * 0.5
    if abs(fl_bot - rl_bot) > 0.002:
        wb = rl_c.y - fl_c.y
        pitch = math.asin(max(-0.08, min(0.08, (fl_bot - rl_bot) / max(1.0, wb))))
        piv = Vector((0.0, rl_c.y, rl_bot))
        R_lvl = Matrix.Translation(piv) @ Matrix.Rotation(pitch, 4, "X") @ Matrix.Translation(-piv)
        for o in all_objs:
            o.matrix_world = R_lvl @ o.matrix_world
        bpy.context.view_layer.update()
        fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
        fr_c, _, _ = wheel_spec(wheel_groups["fr"])
        rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
        rr_c, _, _ = wheel_spec(wheel_groups["rr"])

    min_wbot = min(fl_c.z - fl_d * 0.5, rl_c.z - rl_d * 0.5)
    if abs(min_wbot) > 0.0002:
        dz_w = Matrix.Translation((0.0, 0.0, -min_wbot))
        for o in all_objs:
            o.matrix_world = dz_w @ o.matrix_world
        bpy.context.view_layer.update()
        fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
        fr_c, _, _ = wheel_spec(wheel_groups["fr"])
        rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
        rr_c, _, _ = wheel_spec(wheel_groups["rr"])

    fl_run = _measure_wheel_runout_mm(wheel_groups["fl"], fl_c, fl_d)
    rl_run = _measure_wheel_runout_mm(wheel_groups["rl"], rl_c, rl_d)
    print(f"  Wheels grounded: FL ctr={[round(x,3) for x in fl_c]} D={fl_d:.3f} W={fl_w:.3f} runout={fl_run:.2f}mm", flush=True)
    print(f"                   RL ctr={[round(x,3) for x in rl_c]} D={rl_d:.3f} W={rl_w:.3f} runout={rl_run:.2f}mm", flush=True)

    # Thoughtful decimation from 194k raw -> ~39k crisp full tris (+2.3k mono wiper -> ~41.5k, strictly <= 48k!)
    for o in body_objs:
        n = len(o.data.polygons)
        nm = o.name.lower()
        r = o.get("_b2_role", "anbau")
        if r == "karosserie" and n > 10000:
            _decimate_in_place(o, 9800.0 / n)
        elif "int_extinterior" in nm and n > 1600:
            _decimate_in_place(o, 1400.0 / n)
        elif "carbon" in nm and n > 7200:
            _decimate_in_place(o, 6800.0 / n)
        elif "schwarz" in nm and n > 2400:
            _decimate_in_place(o, 2100.0 / n)
        elif "chrome_enginemetal" in nm and n > 1800:
            _decimate_in_place(o, 1600.0 / n)
        elif "chrome_" in nm and n > 1400:
            _decimate_in_place(o, 1250.0 / n)
        elif "exhaust" in nm and n > 1300:
            _decimate_in_place(o, 1150.0 / n)
        elif r == "ruecklicht" and n > 1800:
            _decimate_in_place(o, 1600.0 / n)
        elif n > 1800 and r not in ("glas", "scheinwerferglas", "scheinwerfer"):
            _decimate_in_place(o, 1600.0 / n)

    for q in ("fl", "rl"):
        for o in wheel_groups[q]:
            n = len(o.data.polygons)
            nl = o.name.lower()
            if "tire" in nl and n > 1200:
                _decimate_in_place(o, 1100.0 / n)
            elif "rim_main" in nl and n > 1200:
                _decimate_in_place(o, 1100.0 / n)
            elif "rim_accent" in nl and n > 750:
                _decimate_in_place(o, 700.0 / n)
            elif "rim_disc" in nl and n > 500:
                _decimate_in_place(o, 450.0 / n)

    _smart_uv_project_object(karo_main)
    bpy.context.view_layer.update()

    lo, hi = _exact_vbounds_bl(all_objs)
    _, khi = _exact_vbounds_bl([karo_main])

    full_parts, perf_parts = [], []
    body_tris_tot = sum(len(o.data.polygons) for o in body_objs)
    wheel_tris_l = sum(len(o.data.polygons) for o in (wheel_groups["fl"] + wheel_groups["rl"]))
    # Pre-wiper perf target ~11,200 tris (+2,316 mono wiper -> ~13,500 tris, dead-center in 10k..16k!)
    perf_body_ratio = min(0.35, max(0.14, 7200.0 / max(1.0, body_tris_tot)))
    perf_wheel_ratio = min(0.42, max(0.24, 2800.0 / max(1.0, wheel_tris_l)))
    print(f"  Post-decimate raw tris: body={body_tris_tot}, wheels(FL+RL)={wheel_tris_l} | perf_ratios=({perf_body_ratio:.2f}, {perf_wheel_ratio:.2f})", flush=True)

    def push_obj(o, grp, role, tex_fn, extra_info, xform_extra=None):
        E, I = _extract_mesh_triangles_app(o, xform_extra=xform_extra)
        if E is None or len(I) < 3:
            return
        info = {"name": o.name[:48], "rolle": role, "gruppe": grp, "tex": tex_fn}
        info.update(extra_info)
        full_parts.append((info, E, I))
        if role in ("glas", "scheinwerferglas", "scheinwerfer") or len(o.data.polygons) < 260:
            perf_parts.append((info, E, I))
        else:
            r_use = perf_wheel_ratio if grp == "rad" else perf_body_ratio
            dec = base._decimate_copy(o, r_use)
            Ed, Id = _extract_mesh_triangles_app(dec, xform_extra=xform_extra)
            bpy.data.objects.remove(dec, do_unlink=True)
            if Ed is not None and len(Id) >= 3:
                perf_parts.append((info, Ed, Id))
            else:
                perf_parts.append((info, E, I))

    for o in body_objs:
        push_obj(o, "auto", o.get("_b2_role", "anbau"), o["_b2_tex"], {})

    for achse, wlist, ctr, diam, wid in (
        ("vorn", wheel_groups["fl"], fl_c, fl_d, fl_w),
        ("hinten", wheel_groups["rl"], rl_c, rl_d, rl_w),
    ):
        ux = Matrix.Diagonal((1.0 / wid, 1.0 / diam, 1.0 / diam, 1.0)) @ Matrix.Translation(-ctr)
        for o in wlist:
            push_obj(o, "rad", "rad", o["_b2_tex"], {"achse": achse}, xform_extra=ux)

    v_achse = -fl_c.y
    h_achse = -rl_c.y
    laenge = float(hi.y - lo.y)
    breite = float(hi.x - lo.x)
    hoehe = float(khi.z - max(0.0, lo.z))
    radstand = float(v_achse - h_achse)
    spur_v = float(abs(fl_c.x) + abs(fr_c.x))
    spur_h = float(abs(rl_c.x) + abs(rr_c.x))

    lichter = _measure_lights(body_objs, fl_c, rl_c, hi, {
        "front": [[0.68, 0.34, 2.08, 0.13], [-0.68, 0.34, 2.08, 0.13]],
        "rueck": [[0.66, 0.62, -2.14, 0.13], [-0.66, 0.62, -2.14, 0.13]],
        "brems": [[0.66, 0.62, -2.14, 0.15], [-0.66, 0.62, -2.14, 0.15]],
    })

    phys = {
        "masse": 1210.0, "gefedert": 1115.0, "schwerpunktHoehe": 0.25,
        "a": round(abs(v_achse), 3), "b": round(abs(h_achse), 3),
        "massenVerteilung": 0.72,
        "lenkGrad": 42.0, "bremsVorn": 0.54,
        "cw": 0.44, "cx": 0.44, "stirnflaeche": 1.88,
        "abtrieb": 0.92, "auftriebVorn": 0.48, "auftriebHinten": 0.58,
        "fluegelVorn": 0.32, "fluegelHinten": 0.62,
        "leistungKw": 699.0, "antrieb": "rwd",
        "leerlauf": 1400.0, "begrenzer": 8800.0,
        "feder": {
            "vorn": {"k": 285000, "druck": 18200, "zug": 27200, "weg": 0.055, "stab": 118000},
            "hinten": {"k": 305000, "druck": 19200, "zug": 28800, "weg": 0.055, "stab": 92000},
        },
        "radstand": round(radstand, 4),
        "vorderachse": round(v_achse, 4),
        "hinterachse": round(h_achse, 4),
        "laenge": round(laenge, 4),
        "breite": round(breite, 4),
        "hoehe": round(hoehe, 4),
        "reifen": {
            "vorn": {"radius": round(fl_d * 0.5, 4), "breite": round(fl_w, 4), "spur": round(spur_v, 4), "bodenfreiheit": 0.0, "mu": 1.36},
            "hinten": {"radius": round(rl_d * 0.5, 4), "breite": round(rl_w, 4), "spur": round(spur_h, 4), "bodenfreiheit": 0.0, "mu": 1.36},
        },
    }

    base._make_shadow_png(out_dir, breite, laenge)
    meta_base = {
        "name": "Furai Eclipse W16",
        "kennung": "furaieclipse",
        "quelle": f"Sketchfab: CC BY 4.0 Community Asset by {meta_sf['user']['username']} (siehe LIZENZ.txt)",
        "lizenz": "CC BY 4.0 (siehe LIZENZ.txt)",
        "koordinaten": "m; +x links, +y oben, +z vorn",
        "uvV": "app",
        "markenErsetzt": True,
        "schatten": "shadow.png",
        "glas": {"alpha": 0.24, "tint": [0.76, 0.84, 0.90], "glanz": 0.94},
        "lichter": lichter,
        "haube": {"vor": 0.72, "hoch": 0.88, "seite": 0.0},
        "physik": phys,
        "steckbrief": {
            "charakter": {
                "de": "Kompromissloser fiktiver GT-Cup-Rennwagen mit Carbon-Monocoque, extremem Heckflügel, freiliegendem W16-Kompressor-Triebwerk und maximalem Abtrieb.",
                "en": "Uncompromising fictional GT-Cup track weapon with carbon monocoque, aggressive rear wing aero, exposed supercharged W16 powertrain and ferocious downforce.",
                "es": "Deportivo ficticio de circuito GT-Cup con monocasco de carbono, alerón trasero extremo, motor W16 sobrealimentado a la vista y máxima carga aerodinámica.",
            },
            "motor": {
                "de": "W16 Kompressor (950 PS / 699 kW)",
                "en": "Supercharged W16 (950 hp / 699 kW)",
                "es": "W16 Sobrealimentado (950 CV / 699 kW)",
            },
            "daten": {"hubraum": 8.0, "ps": 950},
        },
    }

    nv, nt, np_cnt = base._write_bin_and_json(out_dir, "auto.bin", "auto.json", full_parts, meta_base, is_perf=False)
    pv, pt, pp_cnt = base._write_bin_and_json(out_dir, "auto_perf.bin", "auto_perf.json", perf_parts, meta_base, is_perf=True)
    perf_bytes = _pack_perf_k16(out_dir)

    # Build AAA 6-DOF VR Cockpit
    c_tris, w_tris, ck_kb, ck_cfg, haube_cal = _build_vr_cockpit_for_car(
        cid, out_dir, hide_names=hide_names, is_gt_cup=True
    )

    # Inject clean mono_center aero 3D windshield wiper with sleek hypercar slope-safe fitter (ny_max=0.97!)
    _inject_custom_mono_wiper(cid, out_dir, z_lo=0.66, z_hi=1.24, y_lo=0.60, y_hi=0.94, ny_min=0.22, ny_max=0.97, nz_min=0.20)

    # Write LIZENZ.txt
    with open(os.path.join(out_dir, "LIZENZ.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write(
            f"Furai Eclipse W16 (furai_eclipse)\n"
            f"Original-Modell: {meta_sf['name']}\n"
            f"Autor: {meta_sf['user']['displayName']} (@{meta_sf['user']['username']}, {meta_sf['user']['profileUrl']})\n"
            f"Sketchfab-URL: {meta_sf['viewerUrl']}\n"
            f"Lizenz: Creative Commons Attribution 4.0 International (CC BY 4.0) — {meta_sf['license']['url']}\n"
            f"Bearbeitung fuer OmegaSim:\n"
            f"  - 100% markenfreies fiktives GT-Cup-Design (Emblem-Meshes entfernt, markenfreie Texturen & IDs).\n"
            f"  - Armature-Rig in statische Weltkoordinaten gebacken und auf OmegaSim-Koordinaten (+X links, +Y oben, +Z vorn; Raeder buendig auf Y=0.0, bodenfreiheit=0) normalisiert.\n"
            f"  - 4 separate rotierende Radeinheiten (Bremssaettel stationaer), k16-Performance-LOD (auto_perf.bin), 3D-Scheibenwischer (mono_center aero),\n"
            f"    gebackene 3D-BVH-PBR-Karten (pbr_orm.webp, pbr_nrm.webp) und 6-DOF-VR-Cockpit (cockpit.bin) erstellt mit tools/import_v2169_b2.py.\n"
        )

    return {
        "cid": cid, "nv": nv, "nt": nt, "np": np_cnt, "pv": pv, "pt": pt,
        "perf_kb": perf_bytes / 1024.0, "c_tris": c_tris, "w_tris": w_tris, "ck_kb": ck_kb,
        "fl_run_mm": fl_run, "rl_run_mm": rl_run, "haube": haube_cal, "vr_eye": ck_cfg["vr_eye"],
        "laenge": laenge, "breite": breite, "hoehe": hoehe, "radstand": radstand,
    }


def _inject_custom_mono_wiper(cid, car_dir, z_lo, z_hi, y_lo, y_hi, ny_min=0.22, ny_max=0.97, nz_min=0.20):
    """Fits a low-slung hypercar windshield (where normal ny can exceed 0.89!) cleanly with
    well-conditioned 2D quad surface fit, builds a mono_center aero wiper via wischer_aaa_neu,
    and injects it into auto.bin/json + auto_perf.bin/json (preserving k16!)."""
    tex_name = "wischer_aaa.webp"
    wischer_mod.make_wiper_texture(os.path.join(car_dir, tex_name))

    meta = json.load(open(os.path.join(car_dir, "auto.json"), "r", encoding="utf-8"))
    raw = open(os.path.join(car_dir, "auto.bin"), "rb").read()
    verts = np.frombuffer(raw, dtype="<f4", count=meta["ecken"] * 8, offset=0).reshape(-1, 8).copy()
    idx_all = np.frombuffer(raw, dtype="<u2", count=meta["indizes"], offset=meta["indexAb"]).astype(np.int64).copy()
    meta, verts, idx_all = wischer_mod.strip_old_generated_wipers(meta, verts, idx_all)

    # Collect windshield triangles from rolle == 'glas' within [z_lo..z_hi, y_lo..y_hi]
    tris_all = []
    for t in meta.get("teile", []):
        if t.get("rolle") != "glas":
            continue
        e0 = t.get("ecke0", 0); i0 = t.get("index0", 0); ni = t.get("indizes", 0)
        if ni < 3:
            continue
        ind = (idx_all[i0:i0 + ni] + e0).reshape(-1, 3)
        tri = verts[ind, :3]
        a, b, c = tri[:, 0], tri[:, 1], tri[:, 2]
        m = (a + b + c) / 3.0
        n = np.cross(b - a, c - a)
        nl = np.linalg.norm(n, axis=1, keepdims=True)
        ok = nl[:, 0] > 1e-6
        n = np.where(ok[:, None], n / np.maximum(nl, 1e-8), 0.0)
        n[n[:, 1] < 0] *= -1
        mask = (
            ok & (m[:, 2] >= z_lo) & (m[:, 2] <= z_hi) & (m[:, 1] >= y_lo) & (m[:, 1] <= y_hi)
            & (np.abs(n[:, 0]) < 0.44) & (n[:, 1] > ny_min) & (n[:, 1] < ny_max) & (n[:, 2] > nz_min)
        )
        if np.any(mask):
            tris_all.append(tri[mask])
    assert tris_all, f"{cid}: No windshield triangles found in custom fitter!"
    tri_cat = np.concatenate(tris_all, axis=0)
    # Barycentric oversample so quad fit is super stable even on sleek curved glass
    samples_l = [tri_cat[:, 0], tri_cat[:, 1], tri_cat[:, 2]]
    for u in (0.15, 0.35, 0.55, 0.75):
        for v in (0.15, 0.35, 0.55, 0.75):
            if u + v <= 0.95:
                samples_l.append(tri_cat[:, 0] * (1.0 - u - v) + tri_cat[:, 1] * u + tri_cat[:, 2] * v)
    pts = np.concatenate(samples_l, axis=0)

    z0 = float(np.median(pts[:, 2]))
    d = pts[:, 2] - z0
    x = pts[:, 0]
    x2 = x * x
    # Ridge-regularized fit so high-order terms never explode outside data bounds!
    A = np.column_stack([np.ones_like(d), d, d * d, x2, x2 * d, x2 * x2])
    reg = np.diag([0.0, 0.0, 0.02, 0.02, 0.08, 0.08])
    coef = np.linalg.solve(A.T @ A + reg, A.T @ pts[:, 1])
    rmse = float(np.sqrt(np.mean((pts[:, 1] - A @ coef) ** 2)))

    mid = pts[np.abs(pts[:, 0]) < 0.30]
    if len(mid) < 12:
        mid = pts
    yBot = float(np.percentile(mid[:, 1], 3))
    yTop = float(np.percentile(mid[:, 1], 97))
    zBot = float(np.median(mid[mid[:, 1] <= yBot + (yTop - yBot) * 0.16, 2]))
    zTop = float(np.median(mid[mid[:, 1] >= yTop - (yTop - yBot) * 0.16, 2]))
    hw = float(np.percentile(np.abs(pts[:, 0]), 96))
    top_pts = pts[pts[:, 1] >= yBot + (yTop - yBot) * 0.65]
    hwTop = float(np.percentile(np.abs(top_pts[:, 0]), 94)) if len(top_pts) >= 8 else hw * 0.84
    spanH = math.hypot(yTop - yBot, zBot - zTop)
    ws = {
        "z0": z0, "coef": [float(v) for v in coef],
        "yBot": yBot, "yTop": yTop, "zBot": zBot, "zTop": zTop,
        "halfW": hw, "halfWTop": hwTop, "spanH": spanH, "rmse": rmse,
    }
    specs = wischer_mod.plan_units(ws, "mono_center")
    sp = specs[0]
    arm_mb, blatt_mb, u_meta = wischer_mod.build_single_wiper_meshes(ws, sp, "aero")
    u_meta["arm"] = "WIPER_ARM_0"
    u_meta["blatt"] = "WIPER_BLATT_0"
    wmin, wmax, mx, my = wischer_mod.verify_unit_sweep(ws, u_meta)
    if my > ws["yTop"] + 0.025 and sp["phi_min"] < -35.0:
        shrink = max(0.70, (ws["yTop"] - ws["yBot"]) / max(0.20, my - ws["yBot"]))
        sp["phi_min"] = round(sp["phi_min"] * shrink, 1)
        sp["phi_max"] = round(sp["phi_max"] * shrink, 1)
        u_meta["winkel"] = [sp["phi_min"], sp["phi_max"]]
        wmin, wmax, mx, my = wischer_mod.verify_unit_sweep(ws, u_meta)

    # Sanity check: wiper MUST sit right on the windshield!
    arm_ys = [v[1] for v in arm_mb.verts]
    assert y_lo - 0.08 <= min(arm_ys) and max(arm_ys) <= y_hi + 0.12, f"{cid}: bad wiper Y [{min(arm_ys):.3f}..{max(arm_ys):.3f}]"

    wischer_cfg = dict(u_meta)
    wischer_cfg["art"] = "mono"
    wischer_cfg["glasZ0"] = round(ws["z0"], 4)
    wischer_cfg["glasY"] = [round(v, 6) for v in ws["coef"]]
    wischer_cfg["neuGebaut"] = True

    built_parts = [("WIPER_ARM_0", arm_mb), ("WIPER_BLATT_0", blatt_mb)]
    for pname, mb in built_parts:
        verts, idx_all = wischer_mod.append_mesh_to_bin(meta, verts, idx_all, pname, tex_name, mb)
    meta["wischer"] = wischer_cfg
    wischer_mod.write_auto_bin_and_json(car_dir, "auto.bin", "auto.json", meta, verts, idx_all)

    perf_json = os.path.join(car_dir, "auto_perf.json")
    perf_bin = os.path.join(car_dir, "auto_perf.bin")
    pmeta, pverts, pidx = bin_kompakt.lesen(perf_json, perf_bin)
    pidx = pidx.astype(np.int64).copy()
    pmeta, pverts, pidx = wischer_mod.strip_old_generated_wipers(pmeta, pverts, pidx)
    for pname, mb in built_parts:
        pverts, pidx = wischer_mod.append_mesh_to_bin(pmeta, pverts, pidx, pname, tex_name, mb)
    pmeta["wischer"] = wischer_cfg
    pmeta["ecken"] = int(len(pverts))
    pmeta["indizes"] = int(len(pidx))
    pmeta, pbytes = bin_kompakt.packen(pmeta, pverts, pidx.astype(np.uint16))
    pmeta.pop("haube", None)
    with open(perf_bin, "wb") as f:
        f.write(pbytes)
    with open(perf_json, "w", encoding="utf-8", newline="\n") as f:
        json.dump(pmeta, f, ensure_ascii=False, indent=1)
    print(f"[OK] {cid:18s} mono_center  aero (custom)  ws_rmse={rmse*1000:4.1f}mm | Y=[{min(arm_ys):.3f}..{max(arm_ys):.3f}] | gap={wmin*1000:.1f}..{wmax*1000:.1f}mm", flush=True)


# ==============================================================================
# Strict Validation & Proof Collage Renderer
# ==============================================================================
def verify_car_package(cid):
    cdir = os.path.join(AUTOS_DIR, cid)
    aj = json.load(open(os.path.join(cdir, "auto.json"), encoding="utf-8"))
    pj = json.load(open(os.path.join(cdir, "auto_perf.json"), encoding="utf-8"))
    cj = json.load(open(os.path.join(cdir, "cockpit.json"), encoding="utf-8"))

    # Check auto.json invariants
    assert aj.get("markenErsetzt") is True, f"{cid}: markenErsetzt != True"
    assert aj.get("uvV") == "app", f"{cid}: uvV != 'app'"
    assert aj.get("perf") == "auto_perf", f"{cid}: perf != 'auto_perf'"
    hb = aj.get("haube") or {}
    assert all(k in hb for k in ("vor", "hoch", "seite")), f"{cid}: haube missing vor/hoch/seite: {hb}"
    assert "haube" not in pj, f"{cid}: haube must NOT be in auto_perf.json"
    li = aj.get("lichter") or {}
    assert all(len(li.get(k) or []) >= 2 for k in ("front", "rueck", "brems")), f"{cid}: invalid lichter"

    for lbl, meta in (("auto", aj), ("auto_perf", pj)):
        cursor = 0
        tot_tris = 0
        for t in meta["teile"]:
            assert t.get("gruppe") != "aufbau", f"{cid}/{lbl}: gruppe == 'aufbau'"
            assert t.get("rolle") != "licht", f"{cid}/{lbl}: legacy rolle == 'licht'"
            assert t.get("ecken", 0) > 0 and t.get("ecken", 0) <= 65535, f"{cid}/{lbl}: bad ecken on {t['name']}"
            assert t.get("ecke0") == cursor, f"{cid}/{lbl}: overlapping/gap ecke0 on {t['name']} ({t.get('ecke0')} != {cursor})"
            cursor += t["ecken"]
            tot_tris += t["indizes"] // 3
        assert cursor == meta["ecken"], f"{cid}/{lbl}: total ecken mismatch ({cursor} != {meta['ecken']})"
        if lbl == "auto":
            auto_tris = tot_tris
        else:
            perf_tris = tot_tris

    assert 20000 <= auto_tris <= 48000, f"{cid}: auto_tris {auto_tris} out of [20k..48k]"
    assert 10000 <= perf_tris <= 16000, f"{cid}: perf_tris {perf_tris} out of [10k..16k]"
    assert pj.get("format") == "k16", f"{cid}: auto_perf not k16"
    assert cj.get("format") == "k16", f"{cid}: cockpit not k16"
    ck_tris = cj["indizes"] // 3
    assert ck_tris >= 12000, f"{cid}: cockpit tris {ck_tris} < 12000"
    ck_roles = {t.get("rolle"): t for t in cj["teile"]}
    for mr in ("spiegel_l", "spiegel_r", "spiegel_m"):
        assert mr in ck_roles and ck_roles[mr]["indizes"] >= 72, f"{cid}: mirror {mr} missing or indizes < 72"
    assert any(t.get("name") == "INT_LiveDash" and t.get("rolle") == "cockpit_emissive" for t in cj["teile"]), f"{cid}: INT_LiveDash missing"
    assert any(t.get("gruppe") == "lenkrad" for t in cj["teile"]), f"{cid}: lenkrad missing"
    assert aj.get("pbr") and pj.get("pbr"), f"{cid}: pbr missing"
    for fn in ("shadow.png", "LIZENZ.txt", "pbr_orm.webp", "pbr_nrm.webp", "vorschau.webp"):
        assert os.path.isfile(os.path.join(cdir, fn)), f"{cid}: missing {fn}"

    v_bytes = os.path.getsize(os.path.join(cdir, "vorschau.webp"))
    with Image.open(os.path.join(cdir, "vorschau.webp")) as vim:
        v_sz = vim.size
    assert 4096 < v_bytes <= 39500, f"{cid}: vorschau.webp size {v_bytes} out of (4KB..39.5KB]"
    assert v_sz == (640, 360), f"{cid}: vorschau.webp size {v_sz} != (640, 360)"

    # Check tire bodenfreiheit == 0 AND no floating stray geometry above roof (Y > 1.50 m)!
    for ax in ("vorn", "hinten"):
        assert aj["physik"]["reifen"][ax]["bodenfreiheit"] == 0.0, f"{cid}: bodenfreiheit != 0"
    _, E_chk, _ = bin_kompakt.lesen(os.path.join(cdir, "auto.json"), os.path.join(cdir, "auto.bin"))
    body_e_max = max(t["ecke0"] + t["ecken"] for t in aj["teile"] if t.get("gruppe") == "auto")
    max_body_y = float(E_chk[:body_e_max, 1].max())
    assert max_body_y < 1.50, f"{cid}: stray floating body/wiper geometry at Y={max_body_y:.3f}m!"

    return {
        "auto_tris": auto_tris,
        "perf_tris": perf_tris,
        "ck_tris": ck_tris,
        "auto_kb": os.path.getsize(os.path.join(cdir, "auto.bin")) / 1024.0,
        "perf_kb": os.path.getsize(os.path.join(cdir, "auto_perf.bin")) / 1024.0,
        "ck_kb": os.path.getsize(os.path.join(cdir, "cockpit.bin")) / 1024.0,
        "vorschau_kb": v_bytes / 1024.0,
        "parts_auto": len(aj["teile"]),
        "wischer": aj.get("wischer", {}).get("art"),
    }


def _render_car_4tiles(cid, samples=32):
    """Renders 4 tiles (640x360 each): [Front-3/4, Rear-3/4, Side Preview (vorschau.webp), VR Cockpit]
    directly from EXPORTED auto.bin + cockpit.bin!"""
    out_dir = os.path.join(AUTOS_DIR, cid)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    cycles_utils.setup_cycles(scene, samples=samples, use_denoise=True, prefer_gpu=True)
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
    ext_only_objs, ck_only_objs = [], []

    def track(pos_bl):
        nonlocal lo_b, hi_b
        lo_b = np.minimum(lo_b, pos_bl.min(axis=0))
        hi_b = np.maximum(hi_b, pos_bl.max(axis=0))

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
                bsdf.inputs["Base Color"].default_value = (0.72, 0.80, 0.88, 1.0)
                if "Alpha" in bsdf.inputs:
                    for lk in list(bsdf.inputs["Alpha"].links):
                        mat.node_tree.links.remove(lk)
                    bsdf.inputs["Alpha"].default_value = 0.24
        ext = ve.extract_part_mesh(verts, idx_all, part)
        if ext is None:
            continue
        pos_bl, nrm_bl, uv, faces, fw_flag = ext
        track(pos_bl)
        ob = ve.build_mesh_object(f"auto_{i}_{part['name'][:20]}", pos_bl, nrm_bl, uv, faces, mat, flip_winding=fw_flag)
        if part["name"] in hide_in_ck or part["name"].startswith("INT_"):
            ext_only_objs.append(ob)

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
        ob = ve.build_mesh_object(f"ck_{i}_{part['name'][:20]}", pos_bl, nrm_bl, uv, faces, mat, flip_winding=fw_flag)
        ob.hide_render = True
        ck_only_objs.append(ob)

    lo_v, hi_v = Vector(lo_b.tolist()), Vector(hi_b.tolist())
    c = (lo_v + hi_v) * 0.5
    sz = hi_v - lo_v
    span = max(sz.x, sz.y)

    bpy.ops.mesh.primitive_plane_add(size=40.0, location=(c.x, c.y, 0.0))
    floor = bpy.context.active_object
    fm = bpy.data.materials.new("ProofFloor")
    fm.use_nodes = True
    fb = fm.node_tree.nodes.get("Principled BSDF")
    fb.inputs["Base Color"].default_value = (0.24, 0.26, 0.30, 1.0)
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

    add_area("KeyFL", (c.x + 4.4, c.y + 3.6, c.z + 3.8), c, 1250, 4.5, 2.5, (1.0, 0.97, 0.92))
    add_area("FillFR", (c.x + 3.8, c.y - 4.6, c.z + 2.6), c, 720, 4.5, 2.5, (0.86, 0.92, 1.0))
    add_area("RimRear", (c.x - 4.8, c.y - 2.6, c.z + 3.0), c, 900, 4.5, 2.2, (0.94, 0.97, 1.0))
    add_area("TopSoft", (c.x, c.y, c.z + 4.2), c, 650, 5.0, 2.4, (1.0, 0.99, 0.97))

    pt_d = bpy.data.lights.new("CockpitFill", type="POINT")
    pt_d.energy = 26.0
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
        tp = os.path.join(tempfile.gettempdir(), f"b2_proof_{cid}_{os.getpid()}.png")
        scene.render.filepath = tp
        bpy.ops.render.render(write_still=True)
        im = Image.open(tp).convert("RGB")
        try:
            os.remove(tp)
        except OSError:
            pass
        return im

    # Blender coords in ve.vf_to_bl: +X front, +Y left, +Z up
    im_fl = shoot((c.x + span * 1.05, c.y + span * 0.95, c.z + sz.z * 0.44), (c.x, c.y, c.z - sz.z * 0.02), 50.0)
    im_rr = shoot((c.x - span * 1.05, c.y - span * 0.95, c.z + sz.z * 0.48), (c.x, c.y, c.z - sz.z * 0.02), 50.0)
    im_side = Image.open(os.path.join(out_dir, "vorschau.webp")).convert("RGB").resize((640, 360), Image.Resampling.LANCZOS)

    for ob in ext_only_objs:
        ob.hide_render = True
    for ob in ck_only_objs:
        ob.hide_render = False
    ck_light.hide_render = False
    neig_rad = math.radians(float(cj.get("cockpitNeig", 3.8)))
    fov_v = math.radians(float(cj.get("cockpitFov", 68)))
    ck_lens = 20.25 / (2.0 * math.tan(fov_v * 0.5))
    ck_tgt = eye_bl + Vector((20.0, 0.0, -20.0 * math.tan(neig_rad)))
    im_ck = shoot(eye_bl, ck_tgt, ck_lens)

    return [im_fl, im_rr, im_side, im_ck], eye_app


def render_batch_proof_collage(cids, proof_path, samples=32):
    rows = len(cids)
    collage = Image.new("RGB", (640 * 4, 360 * rows), (14, 16, 20))
    dr = ImageDraw.Draw(collage)
    f_lbl = _font(18)
    for ri, cid in enumerate(cids):
        tiles, eye_app = _render_car_4tiles(cid, samples=samples)
        labels = [
            f"{cid} | FRONT 3/4",
            f"{cid} | REAR 3/4",
            f"{cid} | SIDE PREVIEW (vorschau.webp)",
            f"{cid} | VR COCKPIT (eye={[round(x,2) for x in eye_app]})",
        ]
        for ci, (im, txt) in enumerate(zip(tiles, labels)):
            x0, y0 = ci * 640, ri * 360
            collage.paste(im, (x0, y0))
            dr.rectangle([x0 + 8, y0 + 8, x0 + 18 + len(txt) * 10, y0 + 34], fill=(10, 12, 16))
            dr.text((x0 + 14, y0 + 11), txt, font=f_lbl, fill=(242, 246, 252))
    os.makedirs(os.path.dirname(os.path.abspath(proof_path)), exist_ok=True)
    collage.save(proof_path, "JPEG", quality=92)
    print(f"\nSAVED BATCH 2 PROOF COLLAGE: {proof_path} ({collage.size})", flush=True)


def main():
    args = parse_args()
    keys = [k.strip() for k in args.only.split(",") if k.strip()]
    # Ensure torero_rsv is NEVER processed or created
    assert "torero_rsv" not in keys, "torero_rsv is blocked by forensic audit!"

    results = {}
    for cid in keys:
        if cid == "vulture_zr":
            results[cid] = import_vulture_zr(args.work)
        elif cid == "furai_eclipse":
            results[cid] = import_furai_eclipse(args.work)
        else:
            raise SystemExit(f"Unsupported car: {cid}")

        # Bake PBR ORM + Normal maps and wire into BOTH auto.json & auto_perf.json!
        cdir = os.path.join(AUTOS_DIR, cid)
        pbr_res = pbr_baker.bake_single_car(cid, cdir, write_json=True)
        pbr_block = {"tex": pbr_res["tex"], "orm": "pbr_orm.webp", "nrm": "pbr_nrm.webp"}
        pj_path = os.path.join(cdir, "auto_perf.json")
        pj_data = json.load(open(pj_path, encoding="utf-8"))
        pj_data["pbr"] = pbr_block
        pj_data.pop("haube", None)
        with open(pj_path, "w", encoding="utf-8", newline="\n") as f:
            json.dump(pj_data, f, ensure_ascii=False, indent=1)
        print(f"  [PBR] {cid}: tex={pbr_res['tex']} ORM={pbr_res['orm_kb']:.1f}KB NRM={pbr_res['nrm_kb']:.1f}KB", flush=True)

    # Render official unified dark-slate studio previews (vorschau.webp)
    fb_wheel = ve.load_fallback_wheel()
    for cid in keys:
        ve.render_car_all_liveries(os.path.join(AUTOS_DIR, cid), fb_wheel, samples=args.samples)

    # Verify all invariants & print exact stats
    print("\n==================== FINAL VERIFICATION SUMMARY ====================", flush=True)
    for cid in keys:
        st = verify_car_package(cid)
        r = results[cid]
        print(
            f"  [PASS] {cid:14s} | auto={st['auto_tris']:5d}t ({st['auto_kb']:.0f}KB, {st['parts_auto']}p) | "
            f"perf(k16)={st['perf_tris']:5d}t ({st['perf_kb']:.0f}KB) | "
            f"cockpit(k16)={st['ck_tris']:5d}t ({st['ck_kb']:.0f}KB) | "
            f"vorschau={st['vorschau_kb']:.1f}KB | wischer={st['wischer']} | "
            f"runout=FL:{r['fl_run_mm']:.2f}mm RL:{r['rl_run_mm']:.2f}mm | "
            f"L={r['laenge']:.3f}m W={r['breite']:.3f}m H={r['hoehe']:.3f}m WB={r['radstand']:.3f}m | "
            f"haube={r['haube']} | vr_eye={r['vr_eye']}",
            flush=True,
        )

    if not args.skip_render and args.proof:
        render_batch_proof_collage(keys, args.proof, samples=args.samples)

    print("IMPORT_V2169_B2_DONE", flush=True)


if __name__ == "__main__":
    main()
