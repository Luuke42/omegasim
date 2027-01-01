#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.1.69 — Batch 3 Blender 5.3 Importer & Filmreferenz Rigging Pipeline:
  1. boxer_919  — Boxer 919 Hybrid LMP1 (kennung: "boxer919", 4.650 m, mudkipz321, CC BY 4.0)
  2. voltara_61 — Voltara #61 F1 (kennung: "voltara61", 5.550 m, sahl-ahmed, CC BY 4.0)
  (bavaria_csl skipped per forensic audit: Project CARS Madness Engine rip)

Features:
- OmegaSim coordinates (+X left, +Y up, +Z front), centered X=0, Z~0, all 4 tyres flush on Y=0.
- Clean seam-welded decimation of boxer_919 (3.97M raw -> ~44k high auto.bin / ~14k k16 auto_perf.bin,
  zero holes/spikes, smooth split normals) and crisp optimization of voltara_61.
- 100% brand & sponsor debranding (all real Porsche/Michelin/DHL/DMG Mori/Chopard/Mobil1/
  Schaeffler/Adidas/WEC decal meshes dropped on boxer_919; unified 1024x1024 white/red/black
  livery atlas; voltara_61 verified 100% fictional VOLTARA/TORO/NORDHAVN/HELIX/KITE).
- Clean 4-wheel unit extraction (calipers stay with body, radial wheel runout < 5 mm).
- Film-reference AAA 6-DOF VR cockpits (>= 12k tris, k16, vr_eye, lenkrad, 3 live 24-seg
  superellipse mirrors L/R/M, INT_LiveDash cockpit_emissive; voltara_61 lockstep in lenkrad).
- Animated 3D aero mono_center wiper on boxer_919 via wischer_aaa_neu; NO wiper & NO headlights
  on voltara_61 F1.
- Baked 3D BVH PBR maps (bake_car_pbr_v2112.py), unified Cycles studio previews
  (vorschau_einheitlich.py), shadow.png, exact CC BY 4.0 LIZENZ.txt, and multi-view
  verification proof sheet v2169_proof_b3.jpg.

Run via Blender 5.3:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background \
    --python tools/import_v2169_b3.py -- [--only boxer_919,voltara_61] [--samples 32]
"""
import argparse
import io
import json
import math
import os
import sys
import tempfile

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image, ImageDraw, ImageFont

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
import wischer_aaa_neu as wischer_mod
import vorschau_einheitlich as ve

base.MAX_TEX = 1024
AUTOS_DIR = os.path.join(REPO, "img", "autos")

DEFAULT_WORK = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e\scratch\sketchfab_v2169"
)
DEFAULT_PROOF = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e\v2169_proof_b3.jpg"
)


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", default=DEFAULT_WORK)
    ap.add_argument("--proof", default=DEFAULT_PROOF)
    ap.add_argument("--only", default="boxer_919,voltara_61")
    ap.add_argument("--proof-cars", default="boxer_919,voltara_61")
    ap.add_argument("--skip-render", action="store_true")
    ap.add_argument("--samples", type=int, default=32)
    return ap.parse_args(argv)


# ==============================================================================
# Core Geometry, Coordinate & Material Helpers
# ==============================================================================
def _mat_name(obj):
    if obj.data.materials and obj.data.materials[0]:
        return obj.data.materials[0].name
    return ""


def _font(sz):
    for fp in ("C:/Windows/Fonts/ariblk.ttf", "C:/Windows/Fonts/arialbd.ttf", "DejaVuSans-Bold.ttf"):
        try:
            return ImageFont.truetype(fp, sz)
        except OSError:
            pass
    return ImageFont.load_default()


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
        co = co.reshape(n, 3).astype(np.float64)
        M = np.array(o.matrix_world, dtype=np.float64)
        wp = co @ M[:3, :3].T + M[:3, 3]
        lo = np.minimum(lo, wp.min(axis=0))
        hi = np.maximum(hi, wp.max(axis=0))
        found = True
    if not found:
        return Vector((0, 0, 0)), Vector((0, 0, 0))
    return Vector(lo.tolist()), Vector(hi.tolist())


def _ensure_solid_tex(out_dir, fname, rgba, sz=64):
    p = os.path.join(out_dir, fname)
    mode = "RGBA" if len(rgba) == 4 and rgba[3] < 255 else "RGB"
    col = rgba if mode == "RGBA" else rgba[:3]
    Image.new(mode, (sz, sz), col).save(p, "WEBP", quality=92, method=6)
    return fname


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


def _weld_and_decimate(obj, target_tris, weld_dist=0.00025, edge_split_deg=44.0, preserve_uv=False):
    """Welds glTF 65k-chunk seam duplicates, cleanly collapses to target_tris (respecting UV seams
    when preserve_uv=True so livery stripes never smear!), and restores smooth + sharp-crease normals."""
    me = obj.data
    n_cur = len(me.polygons)
    if n_cur == 0:
        return

    sc = max(1e-4, obj.matrix_world.to_scale().length / math.sqrt(3.0))
    bm = bmesh.new()
    bm.from_mesh(me)
    if weld_dist > 0.0:
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=weld_dist / sc)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(me)
    bm.free()
    me.update()

    n_after = len(me.polygons)
    ratio = min(1.0, float(target_tris) / max(1.0, float(n_after)))
    if ratio < 0.98 and n_after > 120:
        mod = obj.modifiers.new("DecB3", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = max(0.002, ratio)
        mod.use_collapse_triangulate = True
        if preserve_uv and len(me.uv_layers) > 0:
            mod.delimit = {"UV"}
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)

        # If strict UV delimit stalled well above target_tris, gently collapse remaining excess
        n_post = len(obj.data.polygons)
        if preserve_uv and n_post > int(target_tris * 1.45):
            mod2 = obj.modifiers.new("DecB3Fallback", "DECIMATE")
            mod2.decimate_type = "COLLAPSE"
            mod2.ratio = max(0.05, float(target_tris) / float(n_post))
            mod2.use_collapse_triangulate = True
            bpy.context.view_layer.objects.active = obj
            bpy.ops.object.modifier_apply(modifier=mod2.name)

    # Smooth shading + crisp aerodynamic creases via EdgeSplit
    if len(obj.data.polygons) > 0:
        obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
        if edge_split_deg and edge_split_deg < 179.0:
            es = obj.modifiers.new("EdgeSplitB3", "EDGE_SPLIT")
            es.use_edge_angle = True
            es.split_angle = math.radians(edge_split_deg)
            es.use_edge_sharp = False
            bpy.context.view_layer.objects.active = obj
            bpy.ops.object.modifier_apply(modifier=es.name)
    obj.data.update()


def _decimate_copy_uv(obj, ratio, preserve_uv=False):
    """Creates a temporary decimated copy for auto_perf.bin, preserving UV seams on painted parts."""
    dup = obj.copy()
    dup.data = obj.data.copy()
    bpy.context.collection.objects.link(dup)
    bpy.context.view_layer.objects.active = dup
    mod = dup.modifiers.new("DecPerfB3", "DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = max(0.05, min(0.99, float(ratio)))
    mod.use_collapse_triangulate = True
    if preserve_uv and len(dup.data.uv_layers) > 0:
        mod.delimit = {"UV"}
    bpy.ops.object.modifier_apply(modifier=mod.name)
    return dup


def _decimate_preserve_normals(obj, target_tris):
    """Gentle decimation for already-clean meshes (e.g. voltara_61 rims)."""
    n_cur = len(obj.data.polygons)
    if n_cur <= target_tris or n_cur < 120:
        return
    mod = obj.modifiers.new("DecLight", "DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = max(0.05, float(target_tris) / float(n_cur))
    mod.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


def _split_mesh_by_fn(obj, bucket_fn):
    """Splits a mesh into world-baked objects based on face centroid (Blender Z-up) -> bucket key."""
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


def _extract_mesh_triangles_app(obj, xform_extra=None):
    """Blender 5.3 corner-normal-preserving triangle extractor -> OmegaSim (+X left, +Y up, +Z front, uvV='app')."""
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


def _pil_from_bl_img(bl_img):
    if bl_img is None:
        return None
    if bl_img.packed_file and bl_img.packed_file.data:
        return Image.open(io.BytesIO(bytes(bl_img.packed_file.data)))
    if bl_img.filepath:
        fp = bpy.path.abspath(bl_img.filepath)
        if os.path.isfile(fp):
            return Image.open(fp)
    return None


def _lin2s(c):
    c = max(0.0, min(1.0, float(c)))
    return 12.92 * c if c <= 0.0031308 else 1.055 * (c ** (1.0 / 2.4)) - 0.055


def _resolve_mat_image_or_rgb(mat):
    """Finds linked TEX_IMAGE or RGB/BaseColor on a Principled BSDF (walks Mix/Multiply nodes)."""
    if mat is None or not mat.node_tree:
        return None, (140, 144, 150)
    bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        return None, (140, 144, 150)
    bc = bsdf.inputs["Base Color"]
    base_col = tuple(bc.default_value)
    if bc.is_linked:
        visited = set()
        stack = [bc.links[0].from_node]
        while stack:
            sn = stack.pop()
            if sn in visited:
                continue
            visited.add(sn)
            if sn.type == "TEX_IMAGE" and sn.image is not None:
                return sn.image, None
            if sn.type == "RGB":
                base_col = tuple(sn.outputs[0].default_value)
            for inp in sn.inputs:
                if inp.is_linked:
                    stack.append(inp.links[0].from_node)
    srgb = (
        int(round(_lin2s(base_col[0]) * 255)),
        int(round(_lin2s(base_col[1]) * 255)),
        int(round(_lin2s(base_col[2]) * 255)),
    )
    return None, srgb


def _remap_uv_to_rect(obj, x0, y0_pil, x1, y1_pil, pad=0.005):
    """Remaps object UVMap [0..1]x[0..1] cleanly into atlas rectangle (x0,y0_pil,x1,y1_pil)
    in normalized PIL coordinates (y=0 top, y=1 bottom)."""
    me = obj.data
    if not me.uv_layers:
        me.uv_layers.new(name="UVMap")
    uv_data = me.uv_layers.active.data
    n = len(uv_data)
    if n == 0:
        return
    coords = np.empty(n * 2, dtype=np.float32)
    uv_data.foreach_get("uv", coords)
    coords = coords.reshape(n, 2)
    u = np.where((coords[:, 0] >= 0.0) & (coords[:, 0] <= 1.0), coords[:, 0], np.mod(coords[:, 0], 1.0))
    v = np.where((coords[:, 1] >= 0.0) & (coords[:, 1] <= 1.0), coords[:, 1], np.mod(coords[:, 1], 1.0))
    pw = (x1 - x0) * pad
    ph = (y1_pil - y0_pil) * pad
    u0, u1 = x0 + pw, x1 - pw
    # Blender V=1 is PIL y=0 (top), Blender V=0 is PIL y=1 (bottom)
    v_top = 1.0 - (y0_pil + ph)
    v_bot = 1.0 - (y1_pil - ph)
    coords[:, 0] = u0 + u * (u1 - u0)
    coords[:, 1] = v_bot + v * (v_top - v_bot)
    uv_data.foreach_set("uv", coords.reshape(-1))


def _set_constant_uv_rect(obj, x0, y0_pil, x1, y1_pil):
    """Projects a solid-color karosserie part smoothly into atlas rectangle via Smart UV so
    BVH PBR AO baking captures full 3D ambient occlusion across white/roof panels too!"""
    me = obj.data
    tmp_me = me.copy()
    tmp = bpy.data.objects.new("_uv_tile_tmp", tmp_me)
    bpy.context.collection.objects.link(tmp)
    bpy.ops.object.select_all(action="DESELECT")
    tmp.select_set(True)
    bpy.context.view_layer.objects.active = tmp
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(66.0),
        island_margin=0.012,
        area_weight=0.0,
        correct_aspect=True,
        scale_to_bounds=True,
    )
    bpy.ops.object.mode_set(mode="OBJECT")
    if not me.uv_layers:
        me.uv_layers.new(name="UVMap")
    src_uv = tmp_me.uv_layers.active.data
    dst_uv = me.uv_layers.active.data
    coords = np.empty(len(src_uv) * 2, dtype=np.float32)
    src_uv.foreach_get("uv", coords)
    dst_uv.foreach_set("uv", coords)
    bpy.data.objects.remove(tmp, do_unlink=True)
    bpy.data.meshes.remove(tmp_me)
    _remap_uv_to_rect(obj, x0, y0_pil, x1, y1_pil, pad=0.025)


def _check_wheel_runout_mm(tire_obj, ctr_bl, diam_m):
    """Computes radial runout (max_r - min_r of outer tread vertices around ctr_bl) in mm."""
    me = tire_obj.data
    n = len(me.vertices)
    co = np.empty(n * 3, dtype=np.float32)
    me.vertices.foreach_get("co", co)
    M = np.array(tire_obj.matrix_world, dtype=np.float64)
    wp = co.reshape(n, 3).astype(np.float64) @ M[:3, :3].T + M[:3, 3]
    dy = wp[:, 1] - ctr_bl.y
    dz = wp[:, 2] - ctr_bl.z
    r = np.hypot(dy, dz)
    # Outer tread band (top 15% of radii -> actual tire outer circumference)
    r_max = float(r.max())
    tread = r[r > r_max * 0.96]
    if len(tread) < 16:
        return 0.0
    # Bin by 36 angular sectors around the tire and check max radius per sector!
    ang = np.arctan2(dz[r > r_max * 0.96], dy[r > r_max * 0.96])
    bins = np.floor((ang + math.pi) / (math.tau / 36.0)).astype(np.int32) % 36
    sec_max = [float(tread[bins == b].max()) for b in range(36) if np.any(bins == b)]
    if len(sec_max) < 12:
        return 0.0
    return (max(sec_max) - min(sec_max)) * 1000.0


def _pack_perf_k16(out_dir):
    pj = os.path.join(out_dir, "auto_perf.json")
    pb = os.path.join(out_dir, "auto_perf.bin")
    meta, E, I = bin_kompakt.lesen(pj, pb)
    alt = os.path.getsize(pb)
    meta_k, raw_k = bin_kompakt.packen(meta, E, I)
    meta_k.pop("haube", None)
    with open(pb, "wb") as f:
        f.write(raw_k)
    with open(pj, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_k, f, ensure_ascii=False, indent=1)
    print(f"  PACKED auto_perf.bin k16: {alt/1e3:.1f} KB -> {len(raw_k)/1e3:.1f} KB", flush=True)
    return len(raw_k)


def _verify_bin_invariants(label, jp, bp, check_perf=False, check_cockpit=False):
    meta = json.load(open(jp, encoding="utf-8"))
    raw = open(bp, "rb").read()
    ecken = int(meta["ecken"])
    indizes = int(meta["indizes"])
    idx_ab = int(meta["indexAb"])
    assert ecken > 0 and indizes > 0, f"{label}: empty bin"
    assert len(raw) == idx_ab + indizes * 2, f"{label}: size mismatch {len(raw)} != {idx_ab + indizes*2}"

    if check_perf or check_cockpit:
        assert meta.get("format") == "k16", f"{label}: must be k16"
        assert idx_ab == ecken * 14, f"{label}: k16 indexAb mismatch"
    else:
        assert idx_ab == ecken * 32, f"{label}: float32 indexAb mismatch"

    _, E, I = bin_kompakt.lesen(jp, bp)
    assert np.all(np.isfinite(E)), f"{label}: non-finite vertices"

    prev_e_end = 0
    prev_i_end = 0
    for t in meta["teile"]:
        grp = t.get("gruppe")
        rol = t.get("rolle")
        assert grp != "aufbau", f"{label}: forbidden gruppe='aufbau' in {t.get('name')}"
        assert rol != "licht", f"{label}: forbidden legacy rolle='licht' in {t.get('name')}"
        e0 = int(t["ecke0"])
        ec = int(t["ecken"])
        i0 = int(t["index0"])
        ic = int(t["indizes"])
        assert ec > 0 and ec <= 65535, f"{label}: invalid ecken={ec} on {t.get('name')}"
        assert ic >= 3 and ic % 3 == 0, f"{label}: invalid indizes={ic} on {t.get('name')}"
        assert e0 == prev_e_end, f"{label}: overlapping/gap ecke0 {e0} != {prev_e_end} on {t.get('name')}"
        assert i0 == prev_i_end, f"{label}: overlapping/gap index0 {i0} != {prev_i_end} on {t.get('name')}"
        sub_i = I[i0:i0 + ic]
        assert int(sub_i.max()) < ec, f"{label}: local index {sub_i.max()} >= ecken {ec} on {t.get('name')}"
        prev_e_end = e0 + ec
        prev_i_end = i0 + ic
    assert prev_e_end == ecken, f"{label}: teile ecken sum {prev_e_end} != {ecken}"
    assert prev_i_end == indizes, f"{label}: teile indizes sum {prev_i_end} != {indizes}"
    print(f"  [INVARIANT OK] {label}: {ecken}v / {indizes//3}t / {len(meta['teile'])}p / {len(raw)/1024:.1f} KB", flush=True)


# ==============================================================================
# Donor Steering Wheel Extractors (ONLY from clean OmegaSim assets!)
# ==============================================================================
def _load_vulture_wheel(target_pivot, scale=0.88):
    """Loads OmegaSim Eigenbau brand-free carbon butterfly wheel from img/autos/vulture_v8/cockpit.bin,
    scales around its pivot (tighter LMP1 wheel!), and translates to target_pivot."""
    vdir = os.path.join(AUTOS_DIR, "vulture_v8")
    cj, E, I = bin_kompakt.lesen(os.path.join(vdir, "cockpit.json"), os.path.join(vdir, "cockpit.bin"))
    src_piv = np.array((cj.get("lenkrad") or {}).get("pivot") or [0.316, 0.68, 0.148], dtype=np.float64)
    dst_piv = np.array(target_pivot, dtype=np.float64)
    out = []
    for t in cj.get("teile", []):
        if t.get("gruppe") != "lenkrad":
            continue
        sub_E, sub_I = waveA._extract_part(E, I, t)
        pos = sub_E[:, :3].astype(np.float64)
        pos = (pos - src_piv) * float(scale) + dst_piv
        sub_E[:, :3] = pos.astype(np.float32)
        nm = t["name"].replace("Vulture", "Boxer919")
        out.append((nm, t.get("rolle", "cockpit"), "lenkrad", sub_E, sub_I, float(t.get("rough", 0.4)), t.get("tex")))
    assert out, "Failed to load brand-free wheel from vulture_v8"
    return out


def _load_formel26_f1_wheel(target_pivot, scale=0.98):
    """Loads clean brand-free F1 butterfly wheel + lockstep INT_LiveDash (gruppe='lenkrad')
    from img/autos/formel26/cockpit.bin, translated cleanly to target_pivot."""
    fdir = os.path.join(AUTOS_DIR, "formel26")
    cj, E, I = bin_kompakt.lesen(os.path.join(fdir, "cockpit.json"), os.path.join(fdir, "cockpit.bin"))
    src_piv = np.array((cj.get("lenkrad") or {}).get("pivot") or [0.0, 0.585, 0.312], dtype=np.float64)
    dst_piv = np.array(target_pivot, dtype=np.float64)
    out = []
    for t in cj.get("teile", []):
        if t.get("gruppe") != "lenkrad":
            continue
        sub_E, sub_I = waveA._extract_part(E, I, t)
        pos = sub_E[:, :3].astype(np.float64)
        pos = (pos - src_piv) * float(scale) + dst_piv
        sub_E[:, :3] = pos.astype(np.float32)
        out.append((t["name"], t.get("rolle", "cockpit"), "lenkrad", sub_E, sub_I, float(t.get("rough", 0.4)), t.get("tex")))
    assert any(x[1] == "cockpit_emissive" for x in out), "formel26 wheel missing lockstep INT_LiveDash"
    return out


# ==============================================================================
# AAA 6-DOF VR Cockpit Builders (Boxer 919 LMP1 & Voltara 61 F1)
# ==============================================================================
def _write_cockpit_k16(cid, out_dir, teile_specs, cj_meta):
    """Packs cockpit parts with strict non-overlapping ecke0 and ecken <= 65535 into k16 cockpit.bin."""
    teile_out, all_E, all_I = [], [], []
    cabin_tris = 0
    wheel_tris = 0
    for name, rol, grp, E_p, I_p, rough, tex in teile_specs:
        if E_p is None or len(I_p) < 3:
            continue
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

    E_final = np.vstack(all_E).astype(np.float32)
    I_final = np.concatenate(all_I).astype(np.uint16)
    assert np.all(np.isfinite(E_final)), f"{cid}: non-finite cockpit verts"

    cj_out = dict(cj_meta)
    cj_out["ecken"] = int(len(E_final))
    cj_out["indizes"] = int(len(I_final))
    cj_out["teile"] = teile_out

    meta_out, b_out = bin_kompakt.packen(cj_out, E_final, I_final)
    meta_out.pop("schritt", None)
    assert len(b_out) == meta_out["indexAb"] + meta_out["indizes"] * 2

    cb = os.path.join(out_dir, "cockpit.bin")
    cp = os.path.join(out_dir, "cockpit.json")
    with open(cb, "wb") as f:
        f.write(b_out)
    with open(cp, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_out, f, ensure_ascii=False, indent=1)

    _verify_bin_invariants(f"{cid}/cockpit", cp, cb, check_cockpit=True)
    tot_tris = cabin_tris + wheel_tris
    assert tot_tris >= 12000, f"{cid}: cockpit tris {tot_tris} < 12000!"
    assert len(b_out) <= 900_000, f"{cid}: cockpit.bin {len(b_out)} exceeds 900 KB!"

    # Sync VR eye + cockpit camera + hide list into auto.json & auto_perf.json
    for jn in ("auto.json", "auto_perf.json"):
        jp = os.path.join(out_dir, jn)
        if not os.path.isfile(jp):
            continue
        am = json.load(open(jp, encoding="utf-8"))
        am["vr_eye"] = cj_out["vr_eye"]
        am["cockpitFov"] = cj_out["cockpitFov"]
        am["cockpitNeig"] = cj_out["cockpitNeig"]
        if cj_out.get("cockpitAusblenden"):
            am["cockpitAusblenden"] = cj_out["cockpitAusblenden"]
        with open(jp, "w", encoding="utf-8", newline="\n") as f:
            json.dump(am, f, ensure_ascii=False, indent=1)

    print(
        f"  COCKPIT {cid}: cabin={cabin_tris}t + wheel={wheel_tris}t = {tot_tris}t | "
        f"cockpit.bin={len(b_out)/1024:.1f} KB | eye={cj_out['vr_eye']}",
        flush=True,
    )
    return cabin_tris, wheel_tris, len(b_out)


def _build_boxer919_ext_interior(out_dir):
    """Compact dark LMP1 interior shell visible through clear canopy glass in exterior view
    (hidden automatically in VR cockpit via cockpitAusblenden)."""
    pb = waveA.AAApart("INT_ExtInterior_boxer_919", rough=0.80, metal=0.06)
    pb.add_box((0.0, 0.16, 0.42), (0.82, 0.04, 1.35), waveA.T_FLOOR)
    pb.add_box((0.0, 0.56, 0.96), (0.78, 0.16, 0.34), waveA.T_CARBON, bevel=0.014, segs=1)
    pb.add_box((0.0, 0.48, -0.24), (0.78, 0.68, 0.04), waveA.T_CARBON)
    pb.add_box((0.16, 0.38, 0.02), (0.36, 0.46, 0.08), waveA.T_ALCANTARA, rot_euler=(math.radians(-22.0), 0.0, 0.0), bevel=0.014, segs=1)
    # Compact LMP1 butterfly wheel silhouette visible through canopy
    pb.add_box((0.16, 0.58, 0.62), (0.26, 0.13, 0.03), waveA.T_TRIM, rot_euler=(math.radians(14.0), 0.0, 0.0), bevel=0.008, segs=1)
    E, I = pb.finalize_to_arrays()
    tx = _ensure_solid_tex(out_dir, "tx_boxer_919_extint.webp", (24, 26, 30))
    return ({"name": "INT_ExtInterior_boxer_919", "rolle": "anbau", "gruppe": "auto", "tex": tx}, E, I)


def _build_boxer919_cockpit(out_dir, hide_names):
    """Film-reference 20k+ tri narrow closed-canopy LMP1 Hybrid 6-DOF VR cockpit."""
    # Exact measured Boxer 919 canopy bounds in OmegaSim app coords (+X left, +Y up, +Z front):
    # Windshield: x in [-0.47, +0.47], y in [0.63, 0.90], z in [+0.67, +1.36]
    # Side windows: x in [-0.48, +0.48], y in [0.65, 0.89], z in [-0.03, +0.55]
    # Roof top: y ~ 0.91..1.02, x in [-0.34, +0.34]
    cfg = dict(
        cw=0.435, roof_hw=0.305, roof_arch_y=0.028, roof_rise_rear=0.015, dx=0.155,
        y_floor=0.145, y_door_top=0.630, y_ws_base=0.625,
        z_ws_base=1.280, z_ws_outer=0.715,
        y_hdr=0.895, z_hdr=0.640, z_rear=-0.340,
        a_pillar_mid=(0.388, 0.775, 0.715),
        vr_eye=[0.155, 0.780, 0.135], cockpit_fov=68, cockpit_neig=5.4,
        sw_pivot=[0.155, 0.618, 0.560], sw_tilt=14.0, sw_fak=2.4,
        y_dash_top=0.622, z_dash_front=0.745, z_seat=0.025,
        ddu_center=(0.155, 0.672, 0.735), ddu_size=(0.138, 0.062), ddu_tilt=12.0,
        dash_tile=waveA.T_CARBON, top_tile=waveA.T_ALCANTARA, console_style="porsche",
        x_con=-0.168, lmh_narrow=True,
        add_sunstrip=False, sunstrip_t=0.0,
        mir_m_center=(-0.010, 0.858, 0.625), mir_m_r=(0.066, 0.017), mir_m_yaw=-5.0,
        mir_m_cam=[0.0, 1.06, -2.28],
    )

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

    # Seal tight LMP1 canopy cheek & door sill borders so zero sky slivers leak through
    cw_s = cfg["cw"]
    for sg in (-1.0, 1.0):
        pb_cab.add_box(
            (sg * (cw_s + 0.032), 0.39, 0.96),
            (0.085, 0.52, 0.72), waveA.T_TRIM, bevel=0.008, segs=1,
        )
        pb_cab.add_box(
            (sg * (cw_s + 0.038), cfg["y_door_top"] - 0.006, 0.20),
            (0.085, 0.038, 1.18), waveA.T_TRIM, bevel=0.006, segs=1,
        )

    waveA._add_gt3_center_console(pb_con, pb_ctrl, pb_gauge, cfg)
    waveA._add_gt3_footwell_pedals_and_equipment(pb_ctrl, pb_har, pb_con, cfg)
    waveA._add_gt3_bucket_seat_and_harness(pb_seat, pb_har, pb_trim, cfg)

    mir_m_list = []
    waveA._add_center_mirror_and_housing(pb_cab, mir_m_list, cfg)

    # Sculpted carbon LMP1 fender-edge side mirror pods + live 24-seg superellipse mirrors L/R
    # Placed right inside driver forward-peripheral sightline on the front canopy shoulders
    side_mirrors = {
        "L": (0.565, 0.742, 0.655, 0.056, 0.030, 18.0, 2.6, 0.0, [0.640, 0.742, 0.620]),
        "R": (-0.565, 0.742, 0.655, 0.056, 0.030, -18.0, 2.6, 0.0, [-0.640, 0.742, 0.620]),
    }
    sp_meta = {"M": {"pos": cfg["mir_m_cam"], "yaw": 0.0}}
    mir_specs = []
    for mE, mI in mir_m_list:
        mir_specs.append(("INT_Spiegel_M", "spiegel_m", "fest", mE, mI, 0.04, None))
    for sk, (mx, my, mz, rx, ry, yaw_d, p_exp, pitch_d, cam_pos) in side_mirrors.items():
        sg = 1.0 if sk == "L" else -1.0
        pb_cab.add_sculpted_mirror_housing(
            (mx, my, mz + 0.018), rx, ry, 0.038, yaw_d,
            tile_shell=waveA.T_CARBON, tile_bezel=waveA.T_TRIM, p_exp=p_exp, segs=24,
        )
        pb_cab.add_tube((mx - sg * 0.015, my - ry - 0.005, mz + 0.014), (sg * (cw_s - 0.01), my - 0.08, mz + 0.045), 0.010, waveA.T_CARBON, segs=24)
        mE, mI = waveA.build_superellipse_mirror(mx, my, mz, rx - 0.002, ry - 0.002, yaw_d, sk, p_exp=p_exp, segs=24, pitch_deg=pitch_d)
        mir_specs.append((f"INT_Spiegel_{sk}", f"spiegel_{sk.lower()}", "fest", mE, mI, 0.04, None))
        sp_meta[sk] = {"pos": cam_pos, "yaw": round(yaw_d, 1)}

    wheel_parts = _load_vulture_wheel(cfg["sw_pivot"], scale=0.84)

    teile_specs = []
    for pb in (pb_cab, pb_dash, pb_trim, pb_con, pb_ctrl, pb_seat, pb_har, pb_cage, pb_gauge, pb_shift):
        Ep, Ip = pb.finalize_to_arrays()
        teile_specs.append((pb.name, pb.rolle, pb.gruppe, Ep, Ip, pb.rough, None))
    teile_specs.extend(mir_specs)
    teile_specs.extend(wheel_parts)

    tilt_r = math.radians(cfg["sw_tilt"])
    cj_meta = {
        "version": 3,
        "style": "vr_v2169_lmp1",
        "atlas": waveA.CK_ATLAS,
        "atlas_n": waveA.CK_ATLAS_N,
        "vr_eye": [round(float(x), 4) for x in cfg["vr_eye"]],
        "sitz": [round(float(x), 4) for x in cfg["vr_eye"]],
        "cockpitFov": int(cfg["cockpit_fov"]),
        "cockpitNeig": round(float(cfg["cockpit_neig"]), 2),
        "cockpitAusblenden": sorted(set(hide_names)),
        "vr_cut": [0, 0, 0, 0],
        "hide_old_interior": True,
        "lenkrad": {
            "pivot": [round(float(x), 4) for x in cfg["sw_pivot"]],
            "tilt_deg": round(float(cfg["sw_tilt"]), 2),
            "faktor": float(cfg["sw_fak"]),
        },
        "lenkradMitte": [round(float(x), 4) for x in cfg["sw_pivot"]],
        "lenkradAchse": [0.0, round(math.sin(tilt_r), 4), round(-math.cos(tilt_r), 4)],
        "lenkradRadius": 0.145,
        "spiegel": sp_meta,
    }
    return _write_cockpit_k16("boxer_919", out_dir, teile_specs, cj_meta)


def _build_voltara61_cockpit(out_dir, hide_names, mir_l_app, mir_r_app, sw_piv_app, halo_top_app):
    """Film-reference 18k+ tri F1 Carbon Monocoque 6-DOF VR Cockpit tailored millimeter-exact
    to voltara_61's exterior monocoque opening (SINGLE exterior Halo, lockstep INT_LiveDash in lenkrad,
    3 shaped live superellipse mirrors L/R/M)."""
    # Measured Voltara 61 app coords (s=1.3682, mid_y=-0.17625):
    # Cockpit opening rim: z_app in [-0.64, +0.30], y_app ~ 0.67..0.75, half-width ~ 0.255m
    # Native steering wheel center: (0.0, 0.633, +0.079)
    # Halo: y_app in [0.706, 0.949], z_app in [-0.620, +0.242] (pillar forward to +0.532)
    # Seat back: z_app ~ -0.49
    sw_x, sw_y, sw_z = float(sw_piv_app[0]), float(sw_piv_app[1]), float(sw_piv_app[2])
    # Shift all formel26 survival-cell stations by exact delta from formel26's wheel pivot (0, 0.585, 0.312)!
    dz = sw_z - 0.312
    dy = sw_y - 0.585
    vr_eye = [0.0, round(0.835, 4), round(sw_z - 0.405, 4)]
    tilt_deg = 10.0
    fak = 1.8

    pb_tub = waveA.AAApart("INT_VR_Cabin", rough=0.38, metal=0.18)
    pb_pad = waveA.AAApart("INT_VR_Headrest", rough=0.86, metal=0.04)
    pb_trim = waveA.AAApart("INT_VR_Trim", rough=0.30, metal=0.65)
    pb_ctrl = waveA.AAApart("INT_VR_Controls", rough=0.28, metal=0.75)
    pb_seat = waveA.AAApart("INT_VR_Seats", rough=0.80, metal=0.04)
    pb_har = waveA.AAApart("INT_VR_Harness", rough=0.82, metal=0.10)

    # 1. SCULPTED TAPERED 2x2 CARBON F1 MONOCOQUE SURVIVAL CELL (fit snugly inside Voltara 61 tub!)
    stations_base = [
        (-0.22, 0.205, 0.242, 0.160, 0.650),
        (-0.12, 0.208, 0.242, 0.155, 0.648),
        ( 0.00, 0.204, 0.238, 0.152, 0.645),
        ( 0.12, 0.196, 0.230, 0.152, 0.644),
        ( 0.24, 0.185, 0.218, 0.156, 0.644),
        ( 0.36, 0.172, 0.204, 0.164, 0.646),
        ( 0.48, 0.158, 0.190, 0.174, 0.648),
        ( 0.62, 0.145, 0.174, 0.190, 0.642),
        ( 0.78, 0.134, 0.160, 0.210, 0.630),
        ( 0.96, 0.124, 0.148, 0.230, 0.610),
    ]
    stations = [(z + dz, wi, wo, yf + dy, yr + dy) for (z, wi, wo, yf, yr) in stations_base]

    tub_rings = []
    for z, wi, wo, yf, yr in stations:
        ym = yf + (yr - yf) * 0.48
        ring = [
            (+wi, yr, z),
            (+wi - 0.006, yr - 0.024, z),
            (+wi - 0.010, ym, z),
            (+wi * 0.78, yf + 0.022, z),
            (-wi * 0.78, yf + 0.022, z),
            (-wi + 0.010, ym, z),
            (-wi + 0.006, yr - 0.024, z),
            (-wi, yr, z),
            (-wo, yr - 0.010, z),
            (-wo, yf, z),
            (+wo, yf, z),
            (+wo, yr - 0.010, z),
        ]
        tub_rings.append(ring)
    pb_tub.add_loft(tub_rings, waveA.T_CARBON, closed_ring=True, cap_ends=True, u_scale=4.2, v_scale=4.2)

    canopy_rings = []
    for z, wi, wo, yf, yr in stations[6:]:
        ring = [
            (+wo, yr, z),
            (+wi * 0.65, yr + 0.010, z),
            (-wi * 0.65, yr + 0.010, z),
            (-wo, yr, z),
            (-wi, yr - 0.024, z),
            (+wi, yr - 0.024, z),
        ]
        canopy_rings.append(ring)
    pb_tub.add_loft(canopy_rings, waveA.T_CARBON, closed_ring=True, cap_ends=True, u_scale=4.2, v_scale=4.2)

    pb_tub.add_box((0.0, 0.42 + dy, 0.97 + dz), (0.31, 0.40, 0.04), waveA.T_CARBON, bevel=0.008, segs=1, u_scale=4.2, v_scale=4.2)
    pb_tub.add_box((0.0, 0.42 + dy, -0.23 + dz), (0.46, 0.52, 0.045), waveA.T_CARBON, bevel=0.010, segs=1, u_scale=4.2, v_scale=4.2)

    # 2. MOLDED FIA ENERGY-ABSORBING ALCANTARA HEADREST & SCULPTED COCKPIT COLLAR
    collar_pts_l, collar_pts_r = [], []
    for k in range(13):
        t = k / 12.0
        z = (-0.18 + t * 0.62) + dz
        w_c = 0.194 - 0.036 * t
        y_c = (0.662 - 0.008 * math.sin(t * math.pi) + (0.040 * (1.0 - t) ** 2.2)) + dy
        collar_pts_l.append((+w_c, y_c, z))
        collar_pts_r.append((-w_c, y_c, z))
    radii_c = [0.025 * (1.0 - 0.34 * (k / 12.0)) for k in range(13)]
    pb_pad.add_curved_tube(collar_pts_l, 0.022, waveA.T_ALCANTARA, segs=32, cap_ends=True, radii=radii_c)
    pb_pad.add_curved_tube(collar_pts_r, 0.022, waveA.T_ALCANTARA, segs=32, cap_ends=True, radii=radii_c)
    for sg in (-1.0, 1.0):
        skirt_pts = [(sg * (0.196 - 0.036 * (k / 10.0)), 0.620 + dy, (-0.16 + 0.58 * (k / 10.0)) + dz) for k in range(11)]
        pb_tub.add_curved_tube(skirt_pts, 0.020, waveA.T_CARBON, segs=32, cap_ends=True)
        pb_pad.add_box((sg * 0.164, 0.425 + dy, 0.310 + dz), (0.022, 0.120, 0.275), waveA.T_ALCANTARA, bevel=0.010, segs=2)
        for tz_p in (-0.06, 0.10, 0.28):
            w_p = 0.196 - 0.036 * ((tz_p + 0.18) / 0.62)
            pb_trim.add_ring_bezel((sg * w_p, 0.658 + dy, tz_p + dz), 0.010, 0.0055, 0.008, waveA.T_ALU, rot_euler=(math.radians(90.0), 0.0, 0.0), segs=24)

    pb_pad.add_box((0.0, 0.658 + dy, -0.195 + dz), (0.36, 0.175, 0.055), waveA.T_ALCANTARA, rot_euler=(math.radians(-12.0), 0.0, 0.0), bevel=0.020, segs=3)

    coam_pts, lip_pts = [], []
    for k in range(19):
        u = -1.0 + 2.0 * (k / 18.0)
        coam_pts.append((u * 0.168, (0.656 - 0.008 * u * u) + dy, (0.470 - 0.040 * u * u) + dz))
        lip_pts.append((u * 0.158, (0.642 - 0.006 * u * u) + dy, (0.458 - 0.034 * u * u) + dz))
    pb_tub.add_curved_tube(coam_pts, 0.014, waveA.T_CARBON, segs=32, cap_ends=True)
    pb_tub.add_curved_tube(lip_pts, 0.009, waveA.T_CARBON, segs=24, cap_ends=True)
    pb_trim.add_box((0.0, 0.632 + dy, 0.460 + dz), (0.22, 0.012, 0.026), waveA.T_TRIM, bevel=0.003, segs=2)

    # 3. INTERNAL STRUCTURAL RIBS + LEFT & RIGHT F1 CHASSIS SWITCH PANELS
    for z_rib in (0.04, 0.18, 0.32, 0.44):
        t = (z_rib + 0.22) / 1.18
        wi = 0.205 - 0.064 * t
        for sg in (-1.0, 1.0):
            pb_tub.add_box((sg * (wi - 0.006), 0.42 + dy, z_rib + dz), (0.016, 0.36, 0.020), waveA.T_CARBON, bevel=0.004, segs=2, u_scale=4.2, v_scale=4.2)

    for sg in (-1.0, 1.0):
        px_sw = sg * 0.174
        sw_rot = (0.0, sg * math.radians(-82.0), 0.0)
        pb_trim.add_box((px_sw, 0.545 + dy, 0.245 + dz), (0.016, 0.092, 0.190), waveA.T_TRIM, bevel=0.004, segs=2)
        pb_tub.add_box((px_sw - sg * 0.005, 0.545 + dy, 0.245 + dz), (0.008, 0.080, 0.175), waveA.T_CARBON, bevel=0.002, segs=1, u_scale=4.4, v_scale=4.4)
        for dz_k, dy_k, tile_b in [(-0.052, 0.020, waveA.T_HARNESS), (-0.015, 0.020, waveA.T_WHEEL_SUEDE), (0.022, 0.020, waveA.T_ALU), (0.058, 0.020, waveA.T_TRIM)]:
            pb_ctrl.add_rotary_knob((px_sw - sg * 0.010, 0.545 + dy + dy_k, 0.245 + dz + dz_k), rot_euler=sw_rot, radius=0.0085, depth=0.0105, tile=tile_b)
        for k, dz_b in enumerate((-0.052, -0.017, 0.017, 0.052)):
            pb_ctrl.add_toggle_switch((px_sw - sg * 0.010, 0.520 + dy, 0.245 + dz + dz_b), rot_euler=sw_rot, flipped_up=(k % 2 == 0), guarded=(k == 0 and sg > 0))
            pb_ctrl.add_push_button((px_sw - sg * 0.010, 0.496 + dy, 0.245 + dz + dz_b), rot_euler=sw_rot, radius=0.0062, tile=waveA.T_HARNESS if k == 0 else waveA.T_ALU)
        pb_ctrl.add_curved_tube([
            (sg * 0.178, 0.44 + dy, 0.02 + dz),
            (sg * 0.166, 0.45 + dy, 0.22 + dz),
            (sg * 0.152, 0.47 + dy, 0.46 + dz),
            (sg * 0.138, 0.44 + dy, 0.70 + dz),
        ], 0.0085, waveA.T_TRIM, segs=24)
        pb_ctrl.add_curved_tube([
            (sg * 0.180, 0.36 + dy, 0.02 + dz),
            (sg * 0.168, 0.36 + dy, 0.26 + dz),
            (sg * 0.150, 0.35 + dy, 0.52 + dz),
            (sg * 0.130, 0.32 + dy, 0.74 + dz),
        ], 0.007, waveA.T_ALU, segs=24)

    # 4. CARBON STEERING COLUMN, QUICK-RELEASE SPLINE BOSS & FORWARD BULKHEAD SHROUD
    col_dir = Vector((0.0, -math.sin(math.radians(tilt_deg)), math.cos(math.radians(tilt_deg))))
    p_sw = Vector((sw_x, sw_y, sw_z))
    p_qr0 = p_sw + col_dir * 0.032
    p_qr1 = p_sw + col_dir * 0.092
    p_col_end = p_sw + col_dir * 0.330
    pb_ctrl.add_tube(p_qr0, p_qr1, 0.025, waveA.T_ALU, segs=28, r1=0.027)
    pb_ctrl.add_tube(p_qr0 + col_dir * 0.015, p_qr0 + col_dir * 0.045, 0.031, waveA.T_TRIM, segs=28)
    pb_tub.add_tube(p_qr1, p_col_end, 0.020, waveA.T_CARBON, segs=28, r1=0.024)
    pb_tub.add_box((0.0, 0.562 + dy, 0.460 + dz), (0.28, 0.120, 0.065), waveA.T_CARBON, bevel=0.014, segs=2, u_scale=4.2, v_scale=4.2)
    pb_trim.add_ring_bezel((0.0, 0.556 + dy, 0.428 + dz), 0.038, 0.023, 0.015, waveA.T_ALU, rot_euler=(math.radians(tilt_deg), 0.0, 0.0), segs=28)

    # 5. DEEP F1 CARBON FOOTWELL & BILLET 2-PEDAL CRADLE + MASTER CYLINDERS
    pb_tub.add_box((0.0, 0.235 + dy, 0.62 + dz), (0.24, 0.022, 0.38), waveA.T_FLOOR, rot_euler=(math.radians(-6.0), 0.0, 0.0), bevel=0.005, segs=2)
    pb_ctrl.add_box((0.0, 0.250 + dy, 0.56 + dz), (0.19, 0.010, 0.19), waveA.T_ALU, bevel=0.003, segs=2)
    pb_ctrl.add_box((0.0, 0.266 + dy, 0.74 + dz), (0.20, 0.026, 0.11), waveA.T_ALU, bevel=0.004, segs=2)
    for mx_mc in (-0.034, 0.034):
        pb_ctrl.add_tube((mx_mc, 0.302 + dy, 0.74 + dz), (mx_mc, 0.302 + dy, 0.85 + dz), 0.015, waveA.T_ALU, segs=24)
        pb_ctrl.add_tube((mx_mc, 0.302 + dy, 0.85 + dz), (mx_mc, 0.302 + dy, 0.88 + dz), 0.0095, waveA.T_TRIM, segs=24)
    for px_p, pw_p, ph_p in ((0.052, 0.064, 0.135), (-0.052, 0.054, 0.148)):
        pb_ctrl.add_tube((px_p, 0.272 + dy, 0.75 + dz), (px_p, 0.382 + dy, 0.725 + dz), 0.008, waveA.T_TRIM, segs=24)
        pb_ctrl.add_box((px_p, 0.374 + dy, 0.720 + dz), (pw_p, ph_p, 0.013), waveA.T_ALU, rot_euler=(math.radians(16.0), 0.0, 0.0), bevel=0.003, segs=2)

    # 6. MOLDED F1 BUCKET SEAT + 6-POINT FIA HARNESS & CAMLOCK BUCKLE
    pb_seat.add_box((0.0, 0.225 + dy, 0.12 + dz), (0.35, 0.050, 0.42), waveA.T_ALCANTARA, rot_euler=(math.radians(14.0), 0.0, 0.0), bevel=0.020, segs=2)
    pb_seat.add_box((0.0, 0.430 + dy, -0.145 + dz), (0.34, 0.44, 0.055), waveA.T_ALCANTARA, rot_euler=(math.radians(-30.0), 0.0, 0.0), bevel=0.022, segs=2)
    for sg in (-1.0, 1.0):
        pb_seat.add_box((sg * 0.165, 0.370 + dy, -0.02 + dz), (0.054, 0.23, 0.38), waveA.T_LEATHER, bevel=0.018, segs=2)
        pb_har.add_box((sg * 0.084, 0.470 + dy, -0.105 + dz), (0.058, 0.36, 0.013), waveA.T_HARNESS, rot_euler=(math.radians(-30.0), 0.0, 0.0), bevel=0.003, segs=1)
        pb_har.add_box((sg * 0.098, 0.282 + dy, 0.08 + dz), (0.052, 0.013, 0.23), waveA.T_HARNESS, bevel=0.003, segs=1)
    pb_trim.add_tube((0.0, 0.292 + dy, 0.04 + dz), (0.0, 0.310 + dy, 0.04 + dz), 0.030, waveA.T_ALU, segs=24)

    # 7. 3 LIVE 24-SEGMENT SUPERELLIPSE MIRRORS (L & R seated flush inside real Voltara pods + slim center camera mirror M under Halo arch!)
    mir_specs = []
    sp_meta = {}
    for sk, m_app, sg in (("L", mir_l_app, 1.0), ("R", mir_r_app, -1.0)):
        mx, my, mz = float(m_app[0]), float(m_app[1]), float(m_app[2]) - 0.005
        rx, ry = 0.082, 0.031
        yaw_d = sg * 19.5
        pb_tub.add_superellipse_bezel_collar((mx, my, mz), rx, ry, yaw_d, 0.0, p_exp=2.8, rim_w=0.0045, depth=0.010, tile=waveA.T_TRIM, segs=24)
        mE, mI = waveA.build_superellipse_mirror(mx, my, mz, rx, ry, yaw_d, sk, p_exp=2.8, segs=24)
        mir_specs.append((f"INT_Spiegel_{sk}", f"spiegel_{sk.lower()}", "fest", mE, mI, 0.04, None))
        sp_meta[sk] = {"pos": [round(mx + sg * 0.05, 3), round(my, 3), round(mz - 0.02, 3)], "yaw": round(yaw_d, 1)}

    # Sleek ultra-compact Halo-arch digital rearview mirror M (unobtrusive, satisfies 3-mirror VR invariant!)
    mcx, mcy, mcz = 0.0, float(halo_top_app[1]) - 0.042, float(halo_top_app[2]) - 0.015
    pb_tub.add_sculpted_mirror_housing((mcx, mcy, mcz + 0.010), 0.058, 0.015, 0.020, 0.0, tile_shell=waveA.T_CARBON, tile_bezel=waveA.T_TRIM, p_exp=3.2, segs=24)
    pb_tub.add_tube((mcx, mcy + 0.014, mcz + 0.012), (mcx, float(halo_top_app[1]) - 0.005, mcz + 0.020), 0.0055, waveA.T_CARBON, segs=24)
    mE_m, mI_m = waveA.build_superellipse_mirror(mcx, mcy, mcz, 0.056, 0.0135, 0.0, "M", p_exp=3.2, segs=24)
    mir_specs.append(("INT_Spiegel_M", "spiegel_m", "fest", mE_m, mI_m, 0.04, None))
    sp_meta["M"] = {"pos": [0.0, 1.04, -2.75], "yaw": 0.0}

    # Lockstep F1 butterfly wheel + INT_LiveDash in gruppe="lenkrad"
    wheel_parts = _load_formel26_f1_wheel([sw_x, sw_y, sw_z], scale=0.98)

    teile_specs = []
    for pb in (pb_tub, pb_pad, pb_trim, pb_ctrl, pb_seat, pb_har):
        Ep, Ip = pb.finalize_to_arrays()
        teile_specs.append((pb.name, pb.rolle, pb.gruppe, Ep, Ip, pb.rough, None))
    teile_specs.extend(mir_specs)
    teile_specs.extend(wheel_parts)

    tilt_r = math.radians(tilt_deg)
    cj_meta = {
        "version": 3,
        "style": "vr_v2169_f1",
        "atlas": waveA.CK_ATLAS,
        "atlas_n": waveA.CK_ATLAS_N,
        "vr_eye": vr_eye,
        "sitz": vr_eye,
        "cockpitFov": 70,
        "cockpitNeig": 3.2,
        "cockpitAusblenden": sorted(set(hide_names)),
        "vr_cut": [0, 0, 0, 0],
        "hide_old_interior": False,
        "lenkrad": {
            "pivot": [round(sw_x, 4), round(sw_y, 4), round(sw_z, 4)],
            "tilt_deg": round(float(tilt_deg), 2),
            "faktor": float(fak),
        },
        "lenkradMitte": [round(sw_x, 4), round(sw_y, 4), round(sw_z, 4)],
        "lenkradAchse": [0.0, round(math.sin(tilt_r), 4), round(-math.cos(tilt_r), 4)],
        "lenkradRadius": 0.145,
        "spiegel": sp_meta,
    }
    return _write_cockpit_k16("voltara_61", out_dir, teile_specs, cj_meta)


# ==============================================================================
# Inject 3D Aero Mono Wiper on boxer_919 (using wischer_aaa_neu without editing it)
# ==============================================================================
def _inject_boxer919_wiper(out_dir):
    cid = "boxer_919"
    tex_name = "wischer_aaa.webp"
    wischer_mod.make_wiper_texture(os.path.join(out_dir, tex_name))

    meta = json.load(open(os.path.join(out_dir, "auto.json"), "r", encoding="utf-8"))
    raw = open(os.path.join(out_dir, "auto.bin"), "rb").read()
    verts = np.frombuffer(raw, dtype="<f4", count=meta["ecken"] * 8, offset=0).reshape(-1, 8).copy()
    idx_all = np.frombuffer(raw, dtype="<u2", count=meta["indizes"], offset=meta["indexAb"]).astype(np.int64).copy()
    meta, verts, idx_all = wischer_mod.strip_old_generated_wipers(meta, verts, idx_all)

    # Fit exact curved windshield surface directly from our clean front windshield mesh!
    ws_pts = []
    for t in meta["teile"]:
        if "windshield" in t["name"].lower() or (t.get("rolle") == "glas" and "side" not in t["name"].lower()):
            e0, i0, ni = t["ecke0"], t["index0"], t["indizes"]
            ind = (idx_all[i0:i0 + ni] + e0).reshape(-1, 3)
            tri = verts[ind, :3]
            a, b, c = tri[:, 0], tri[:, 1], tri[:, 2]
            m = (a + b + c) / 3.0
            n = np.cross(b - a, c - a)
            nl = np.linalg.norm(n, axis=1, keepdims=True)
            ok = nl[:, 0] > 1e-6
            n = np.where(ok[:, None], n / np.maximum(nl, 1e-8), 0.0)
            n[n[:, 1] < 0] *= -1
            # Front wraparound LMP1 windshield: z_app > 0.65, forward-facing n.z > 0.25
            mask = ok & (m[:, 2] > 0.62) & (n[:, 1] > 0.18) & (n[:, 2] > 0.22)
            if np.any(mask):
                ws_pts.append(tri[mask].reshape(-1, 3))
    assert ws_pts, "boxer_919: could not locate front windshield glass points!"
    pts = np.concatenate(ws_pts, axis=0)
    z0 = float(np.median(pts[:, 2]))
    d = pts[:, 2] - z0
    x = pts[:, 0]
    x2 = x * x
    A = np.column_stack([np.ones_like(d), d, d * d, x2, x2 * d, x2 * x2])
    coef, *_ = np.linalg.lstsq(A, pts[:, 1], rcond=None)
    rmse = float(np.sqrt(np.mean((pts[:, 1] - A @ coef) ** 2)))
    mid = pts[np.abs(pts[:, 0]) < 0.30]
    yBot = float(np.percentile(mid[:, 1], 4))
    yTop = float(np.percentile(mid[:, 1], 96))
    zBot = float(np.median(mid[mid[:, 1] <= yBot + (yTop - yBot) * 0.16, 2]))
    zTop = float(np.median(mid[mid[:, 1] >= yTop - (yTop - yBot) * 0.16, 2]))
    hw = float(np.percentile(np.abs(pts[:, 0]), 94))
    top_pts = pts[pts[:, 1] >= yBot + (yTop - yBot) * 0.65]
    hwTop = float(np.percentile(np.abs(top_pts[:, 0]), 92)) if len(top_pts) >= 8 else hw * 0.80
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
    if my > ws["yTop"] + 0.025 and sp["phi_min"] < -36.0:
        shrink = max(0.72, (ws["yTop"] - ws["yBot"]) / max(0.20, my - ws["yBot"]))
        sp["phi_min"] = round(sp["phi_min"] * shrink, 1)
        sp["phi_max"] = round(sp["phi_max"] * shrink, 1)
        u_meta["winkel"] = [sp["phi_min"], sp["phi_max"]]
        wmin, wmax, mx, my = wischer_mod.verify_unit_sweep(ws, u_meta)

    wischer_cfg = dict(u_meta)
    wischer_cfg["art"] = "mono"
    wischer_cfg["glasZ0"] = round(ws["z0"], 4)
    wischer_cfg["glasY"] = [round(v, 6) for v in ws["coef"]]
    wischer_cfg["neuGebaut"] = True

    for pname, mb in (("WIPER_ARM_0", arm_mb), ("WIPER_BLATT_0", blatt_mb)):
        verts, idx_all = wischer_mod.append_mesh_to_bin(meta, verts, idx_all, pname, tex_name, mb)
    meta["wischer"] = wischer_cfg
    wischer_mod.write_auto_bin_and_json(out_dir, "auto.bin", "auto.json", meta, verts, idx_all)

    # Also update k16 auto_perf.bin + auto_perf.json cleanly
    pj = os.path.join(out_dir, "auto_perf.json")
    pb = os.path.join(out_dir, "auto_perf.bin")
    pmeta, pverts, pidx = bin_kompakt.lesen(pj, pb)
    pidx = pidx.astype(np.int64).copy()
    pmeta, pverts, pidx = wischer_mod.strip_old_generated_wipers(pmeta, pverts, pidx)
    for pname, mb in (("WIPER_ARM_0", arm_mb), ("WIPER_BLATT_0", blatt_mb)):
        pverts, pidx = wischer_mod.append_mesh_to_bin(pmeta, pverts, pidx, pname, tex_name, mb)
    pmeta["wischer"] = wischer_cfg
    pmeta["ecken"] = int(len(pverts))
    pmeta["indizes"] = int(len(pidx))
    pmeta.pop("haube", None)
    pmeta_k, pbytes = bin_kompakt.packen(pmeta, pverts, pidx.astype(np.uint16))
    with open(pb, "wb") as f:
        f.write(pbytes)
    with open(pj, "w", encoding="utf-8", newline="\n") as f:
        json.dump(pmeta_k, f, ensure_ascii=False, indent=1)

    print(
        f"  [WIPER OK] boxer_919 mono_center aero | ws_rmse={rmse*1000:.1f}mm | "
        f"gap={wmin*1000:.1f}..{wmax*1000:.1f}mm | tris={len(arm_mb.tris)}+{len(blatt_mb.tris)}",
        flush=True,
    )


# ==============================================================================
# CAR 1: boxer_919 (LMP1 Hybrid, 4.650 m, 3.97M raw -> ~44k high / ~14k k16 perf)
# ==============================================================================
BOXER919_DROP_MATS = {
    "material",  # huge 22m studio box (Object_259) AND red HY decal (material lowercase)
    "adidas-9",
    "chopard", "chopard.001", "chopard.black",
    "dhl-logo",
    "dmg-mori-2", "dmg-mori-2.001", "dmg-mori-2_white",
    "michelin-15", "michelin-15.001", "michelin-6-removebg-preview-removebg-preview",
    "mobil1", "mobil1_2_white",
    "porsche-6-removebg-preview", "porsche-removebg-preview",
    "porsche_letters-removebg-preview", "porsche_letters-removebg-preview_1",
    "schaeffler-logo",
    "wec-world-endurance-championship",
    "5837316035156378112_1_1", "5837316035156378112_1_1.001",
    "stickers_919_side", "flag_of_germany", "material_43",
    "hybrid-removebg-preview", "p1_1",
    "cockpit",  # alpha=0.0 obsolete duplicate underneath Cockpit_IMPROVED
}


def import_boxer_919(work_dir):
    cid = "boxer_919"
    out_dir = os.path.join(AUTOS_DIR, cid)
    os.makedirs(out_dir, exist_ok=True)
    for fn in os.listdir(out_dir):
        if fn.endswith((".webp", ".bin", ".json", ".png", ".txt")):
            try:
                os.remove(os.path.join(out_dir, fn))
            except OSError:
                pass

    bpy.ops.wm.read_factory_settings(use_empty=True)
    glb = os.path.join(work_dir, cid, "model.glb")
    print(f"\n==================== IMPORTING {cid} (LMP1 Hybrid 4.650m) ====================", flush=True)
    bpy.ops.import_scene.gltf(filepath=glb)
    bpy.context.view_layer.update()

    all_meshes = [o for o in bpy.data.objects if o.type == "MESH" and len(o.data.polygons) > 0]
    all_meshes = _split_multi_material_objects(all_meshes)
    for o in all_meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    bpy.context.view_layer.update()

    # 1. DROP studio room, ALL real-brand sponsor decals, alpha=0 duplicates, and static wiper (Object_253)!
    keep = []
    dropped_cnt = 0
    for o in all_meshes:
        mn = _mat_name(o)
        ml = mn.lower()
        lo_o, hi_o = _exact_vbounds_bl([o])
        sz_o = hi_o - lo_o
        # Drop huge backdrop room OR any brand/sponsor material OR static center wiper (Object_253: Black1 at x~0, y in [-1.4..-1.0], z in [0.63..0.88])
        is_static_wiper = (ml == "black1" and sz_o.x < 0.04 and lo_o.y < -1.0 and hi_o.z > 0.80)
        if max(sz_o.x, sz_o.y) > 8.0 or ml in BOXER919_DROP_MATS or is_static_wiper:
            dropped_cnt += 1
            o.hide_render = True
            o.hide_viewport = True
            continue
        keep.append(o)
    print(f"  Debranded/dropped {dropped_cnt} sponsor/backdrop/static-wiper objects; kept {len(keep)} structural meshes", flush=True)

    # 2. Normalize cleanly to exact target length 4.650 m, centered X=0, Y=0, tires flush Z=0
    lo0, hi0 = _exact_vbounds_bl(keep)
    scale_f = 4.650 / max(1e-5, hi0.y - lo0.y)
    c_xy = Vector(((lo0.x + hi0.x) * 0.5, (lo0.y + hi0.y) * 0.5, lo0.z))
    norm_m = Matrix.Diagonal((scale_f, scale_f, scale_f, 1.0)) @ Matrix.Translation(-c_xy)
    for o in keep:
        o.matrix_world = norm_m @ o.matrix_world
    bpy.context.view_layer.update()

    # 3. Group by material/function so glTF 65k split chunks are WELDED before decimation!
    # Separate wheels (front y<0, rear y>0) vs body parts!
    wheel_raw = {"vorn": {"tire": [], "rim": [], "lug": [], "ring": []}, "hinten": {"tire": [], "rim": [], "lug": [], "ring": []}}
    body_buckets = {}

    for o in keep:
        mn = _mat_name(o)
        ml = mn.lower()
        lo_o, hi_o = _exact_vbounds_bl([o])
        ctr_o = (lo_o + hi_o) * 0.5
        if ml in ("tire", "wheel_material", "lug_nut", "material_55"):
            ax = "vorn" if ctr_o.y < 0.0 else "hinten"
            subk = "tire" if ml == "tire" else ("rim" if ml == "wheel_material" else ("lug" if ml == "lug_nut" else "ring"))
            wheel_raw[ax][subk].append(o)
        elif ml == "cockpit_glass":
            # Front windshield (y < -0.60) vs side windows (y >= -0.60)
            k = "windshield" if ctr_o.y < -0.60 else "side_glass"
            body_buckets.setdefault(k, []).append(o)
        elif ml == "glass":
            # Headlight covers (y < -1.5) vs side fender aero shrouds (y >= -1.5)
            k = "headlight_glass" if ctr_o.y < -1.5 else "side_aero_glass"
            body_buckets.setdefault(k, []).append(o)
        else:
            body_buckets.setdefault(mn, []).append(o)

    # Extract & weld LEFT wheels (+X) for vorn and hinten; also measure FR/RR centers for exact track width!
    wheel_parts_bl = {"vorn": [], "hinten": []}
    wheel_metrics = {}
    for ax in ("vorn", "hinten"):
        # Join full-axle tires to measure exact FL & FR centers
        t_all = _join_objects(wheel_raw[ax]["tire"], f"Tmp_{ax}_Tires")
        t_sides = _split_mesh_by_fn(t_all, lambda c: "L" if c.x > 0.0 else "R")
        t_l, t_r = t_sides["L"], t_sides["R"]
        lo_l, hi_l = _exact_vbounds_bl([t_l])
        lo_r, hi_r = _exact_vbounds_bl([t_r])
        ctr_l = (lo_l + hi_l) * 0.5
        ctr_r = (lo_r + hi_r) * 0.5
        diam = 0.5 * ((hi_l.y - lo_l.y) + (hi_l.z - lo_l.z))
        # Decimate FL tire cleanly to ~1,250 tris (silky-round!)
        _weld_and_decimate(t_l, 1250, weld_dist=0.0003, edge_split_deg=54.0, preserve_uv=False)
        runout_mm = _check_wheel_runout_mm(t_l, ctr_l, diam)
        t_l.name = f"Wheel_boxer_919_{ax}_Tire"
        t_l["_b3_tex"] = "tire"
        wheel_parts_bl[ax].append(t_l)

        # Rim, lug nut, red centerlock ring -> join -> split L/R -> keep L -> decimate cleanly
        for subk, target_t, nm_tag, tex_k in (
            ("rim", 2500, "Rim", "rim_black"),
            ("lug", 320, "Rim_CenterLock", "lug_metal"),
            ("ring", 180, "Rim_LockRing", "red_ring"),
        ):
            if not wheel_raw[ax][subk]:
                continue
            j = _join_objects(wheel_raw[ax][subk], f"Tmp_{ax}_{subk}")
            sides = _split_mesh_by_fn(j, lambda c: "L" if c.x > 0.0 else "R")
            if "L" in sides:
                ol = sides["L"]
                _weld_and_decimate(ol, target_t, weld_dist=0.0004, edge_split_deg=52.0, preserve_uv=False)
                ol.name = f"Wheel_boxer_919_{ax}_{nm_tag}"
                ol["_b3_tex"] = tex_k
                wheel_parts_bl[ax].append(ol)
            if "R" in sides:
                sides["R"].hide_render = True

        # Measure full FL wheel width across tire + rim
        wlo, whi = _exact_vbounds_bl(wheel_parts_bl[ax])
        wid = float(whi.x - wlo.x)
        # Keep axle center Y/Z strictly on the circular tire center so runout is minimal!
        ctr_use = Vector(((wlo.x + whi.x) * 0.5, ctr_l.y, ctr_l.z))
        wheel_metrics[ax] = {
            "ctr": ctr_use,
            "diam": float(diam),
            "wid": wid,
            "spur": float(abs(ctr_l.x) + abs(ctr_r.x)),
            "bot": float(ctr_l.z - diam * 0.5),
            "runout_mm": runout_mm,
        }
        print(
            f"  Wheel {ax}: ctr={[round(x,3) for x in ctr_use]} D={diam:.3f}m W={wid:.3f}m "
            f"spur={wheel_metrics[ax]['spur']:.3f}m runout={runout_mm:.2f}mm",
            flush=True,
        )
        assert runout_mm < 5.0, f"boxer_919 {ax} wheel runout {runout_mm:.2f}mm >= 5mm!"

    # Seat all tires dead flush at Z = 0.0 (zero hover, zero sink!)
    all_kept_now = sum(body_buckets.values(), []) + wheel_parts_bl["vorn"] + wheel_parts_bl["hinten"]
    fl_bot = wheel_metrics["vorn"]["bot"]
    rl_bot = wheel_metrics["hinten"]["bot"]
    min_bot = min(fl_bot, rl_bot)
    if abs(min_bot) > 0.0004:
        dz_m = Matrix.Translation((0.0, 0.0, -min_bot))
        for o in all_kept_now:
            o.matrix_world = dz_m @ o.matrix_world
        bpy.context.view_layer.update()
        for ax in ("vorn", "hinten"):
            wheel_metrics[ax]["ctr"].z -= min_bot
            wheel_metrics[ax]["bot"] -= min_bot
    print(f"  Grounded flush on Y=0: vorn_bot={wheel_metrics['vorn']['bot']:.4f}m hinten_bot={wheel_metrics['hinten']['bot']:.4f}m", flush=True)

    # 4. Build sharp 1024x1024 square-tile brand-free livery atlas (2x2 main + 2x2 sub-quadrant)
    # so Body/Front/Rear each get full 512x512 square pixels (zero horizontal squash!) and
    # bake_car_pbr_v2112.py bakes genuine 3D BVH AO + Metallic + Roughness + Normal across the ENTIRE body!
    #   (0.00..0.50, 0.00..0.50): Body (Image_13, 512x512)
    #   (0.50..1.00, 0.00..0.50): Front (Image_10, 512x512)
    #   (0.00..0.50, 0.50..1.00): Rear (Image_2, 512x512)
    #   (0.50..0.75, 0.50..0.75): Cockpit_IMPROVED (Image_6, 256x256)
    #   (0.75..1.00, 0.50..0.75): material_40 (Image_16, 256x256)
    #   (0.50..1.00, 0.75..1.00): Crisp pearlescent white (242,244,248) for White_2 / Glossy_White / Glossy_Top
    atlas_sz = 1024
    livery_atlas = Image.new("RGB", (atlas_sz, atlas_sz), (242, 244, 248))
    RECT_MAP = {
        "Body":             (0.00, 0.00, 0.50, 0.50),
        "Front":            (0.50, 0.00, 1.00, 0.50),
        "Rear":             (0.00, 0.50, 0.50, 1.00),
        "Cockpit_IMPROVED": (0.50, 0.50, 0.75, 0.75),
        "material_40":      (0.75, 0.50, 1.00, 0.75),
        "SOLID_WHITE":      (0.50, 0.75, 1.00, 1.00),
    }
    for m_key in ("Body", "Front", "Rear", "Cockpit_IMPROVED", "material_40"):
        x0, y0, x1, y1 = RECT_MAP[m_key]
        if m_key in body_buckets and body_buckets[m_key]:
            mat = body_buckets[m_key][0].data.materials[0]
            bl_im, _ = _resolve_mat_image_or_rgb(mat)
            pil_im = _pil_from_bl_img(bl_im)
            if pil_im is not None:
                px0, py0 = int(round(x0 * atlas_sz)), int(round(y0 * atlas_sz))
                pw, ph = int(round((x1 - x0) * atlas_sz)), int(round((y1 - y0) * atlas_sz))
                tile_im = pil_im.convert("RGB").resize((pw, ph), Image.Resampling.LANCZOS)
                livery_atlas.paste(tile_im, (px0, py0))
    ImageDraw.Draw(livery_atlas).rectangle([512, 768, 1024, 1024], fill=(242, 244, 248))
    paint_tex_name = "tx_boxer_919_paint.webp"
    livery_atlas.save(os.path.join(out_dir, paint_tex_name), "WEBP", quality=92, method=6)

    # 5. Weld + UV-seam-preserving decimate each structural bucket to hit ~45k high / ~14.5k perf!
    BUCKET_SPEC = {
        # Painted LMP1 karosserie (all share tx_boxer_919_paint.webp!)
        "Body":               (7200, "karosserie", "Ext_boxer_919_Body",       "paint_tile", "Body"),
        "Front":              (4200, "karosserie", "Ext_boxer_919_Front",      "paint_tile", "Front"),
        "Rear":               (4600, "karosserie", "Ext_boxer_919_Rear",       "paint_tile", "Rear"),
        "Cockpit_IMPROVED":   (2000, "karosserie", "Ext_boxer_919_Canopy",     "paint_tile", "Cockpit_IMPROVED"),
        "material_40":        ( 900, "karosserie", "Ext_boxer_919_SharkFin",   "paint_tile", "material_40"),
        "White_2":            ( 850, "karosserie", "Ext_boxer_919_AeroWhite",  "paint_solid", "SOLID_WHITE"),
        "Glossy_White":       ( 750, "karosserie", "Ext_boxer_919_RoofScoop",  "paint_solid", "SOLID_WHITE"),
        "Glossy_Top":         ( 550, "karosserie", "Ext_boxer_919_RoofTop",    "paint_solid", "SOLID_WHITE"),
        # Glass & Lights (dark smoked LMP1 headlight bucket + bright chrome bezels + crystal-clear glass + LED!)
        "windshield":         ( 750, "glas",             "Ext_boxer_919_Windshield", "glass", None),
        "side_glass":         ( 550, "glas",             "Ext_boxer_919_SideGlass",  "glass", None),
        "headlight_glass":    ( 650, "scheinwerferglas", "Ext_boxer_919_HeadlightGlass", "light_glass", None),
        "side_aero_glass":    ( 350, "scheinwerferglas", "Ext_boxer_919_FenderGlass", "light_glass", None),
        "Headlights":         (1400, "anbau",            "Ext_boxer_919_HeadlightHousing", "hl_housing", None),
        "Shiny_Metal":        ( 500, "anbau",            "Ext_boxer_919_ReflectorChrome", "chrome", None),
        "Photon":             ( 520, "scheinwerfer",     "Ext_boxer_919_Headlights", "led_white", None),
        "Rear_Lights":        ( 120, "ruecklicht",       "Ext_boxer_919_Taillights", "led_red", None),
        # Carbon, aero, grille, brakes, exhaust, trim
        "carbonFiber":        (2800, "anbau", "Ext_boxer_919_CarbonAero",  "carbon", None),
        "Black3matte_ish":    (1200, "anbau", "Ext_boxer_919_SplitterSchwarz", "matte_black", None),
        "Black1":             ( 700, "anbau", "Ext_boxer_919_RearGrilleSchwarz", "matte_black", None),
        "black2":             ( 500, "anbau", "Ext_boxer_919_RoofCamSchwarz", "matte_black", None),
        "big_Antenna":        ( 140, "anbau", "Ext_boxer_919_AntennaSchwarz", "dark_grey", None),
        "grill":              ( 400, "anbau", "Ext_boxer_919_FrontGrille", "grille", None),
        "exhaust":            ( 400, "anbau", "Ext_boxer_919_Exhaust",     "exhaust", None),
        "FULL_RED":           ( 400, "anbau", "Ext_boxer_919_RedAccent",   "red_ring", None),
        "material_0":         ( 300, "anbau", "Ext_boxer_919_SideTrim",    "white_solid", None),
        "Brake_Disc":         ( 500, "anbau", "Ext_boxer_919_BrakeDisc",   "brake_disc", None),
        "MetalSpottyDiscoloration001_3K": (550, "anbau", "Ext_boxer_919_Caliper", "caliper_metal", None),
    }

    # Export clean auxiliary textures
    tex_files = {
        "paint": paint_tex_name,
        "glass": _ensure_solid_tex(out_dir, "tx_boxer_919_glass.webp", (190, 212, 228, 72)),
        "light_glass": _ensure_solid_tex(out_dir, "tx_boxer_919_lightglass.webp", (220, 234, 246, 30)),
        "hl_housing": _ensure_solid_tex(out_dir, "tx_boxer_919_hl_housing.webp", (26, 30, 36)),
        "chrome": _ensure_solid_tex(out_dir, "tx_boxer_919_chrome.webp", (214, 218, 224)),
        "led_white": _ensure_solid_tex(out_dir, "tx_boxer_919_led_white.webp", (252, 254, 255)),
        "led_red": _ensure_solid_tex(out_dir, "tx_boxer_919_led_red.webp", (232, 20, 24)),
        "matte_black": _ensure_solid_tex(out_dir, "tx_boxer_919_matte_black.webp", (22, 24, 28)),
        "dark_grey": _ensure_solid_tex(out_dir, "tx_boxer_919_dark_grey.webp", (56, 60, 66)),
        "white_solid": _ensure_solid_tex(out_dir, "tx_boxer_919_white.webp", (236, 238, 242)),
        "rim_black": _ensure_solid_tex(out_dir, "tx_boxer_919_rim.webp", (28, 30, 34)),
        "lug_metal": _ensure_solid_tex(out_dir, "tx_boxer_919_lug.webp", (134, 138, 144)),
        "red_ring": _ensure_solid_tex(out_dir, "tx_boxer_919_red.webp", (208, 24, 28)),
        "exhaust": _ensure_solid_tex(out_dir, "tx_boxer_919_exhaust.webp", (142, 138, 132)),
    }
    # Export clean packed textures (carbonFiber, grill, Brake_Disc, MetalSpottyDiscoloration, Tire)
    for key_t, mat_n, out_n, dark_tire in (
        ("carbon", "carbonFiber", "tx_boxer_919_carbon.webp", False),
        ("grille", "grill", "tx_boxer_919_grille.webp", False),
        ("brake_disc", "Brake_Disc", "tx_boxer_919_brakedisc.webp", False),
        ("caliper_metal", "MetalSpottyDiscoloration001_3K", "tx_boxer_919_caliper.webp", False),
        ("tire", "Tire", "tx_boxer_919_tire.webp", True),
    ):
        bl_mat = bpy.data.materials.get(mat_n)
        bl_im, _ = _resolve_mat_image_or_rgb(bl_mat)
        pil_im = _pil_from_bl_img(bl_im)
        if pil_im is not None:
            im = pil_im.convert("RGB")
            if max(im.size) > 512:
                im.thumbnail((512, 512), Image.Resampling.LANCZOS)
            if dark_tire:
                arr = np.asarray(im, dtype=np.float32) * 0.36
                im = Image.fromarray(np.clip(arr, 16, 48).astype(np.uint8), "RGB")
            elif key_t == "carbon":
                arr = np.asarray(im, dtype=np.float32) * 0.24 + 14.0
                im = Image.fromarray(np.clip(arr, 14, 76).astype(np.uint8), "RGB")
            im.save(os.path.join(out_dir, out_n), "WEBP", quality=88, method=5)
            tex_files[key_t] = out_n
        else:
            tex_files[key_t] = _ensure_solid_tex(out_dir, out_n, (32, 34, 38))

    # Helper to isolate exterior-shell faces that cut across the interior LMP1 canopy cavity
    # (kept visible from outside so exterior has ZERO holes, hidden inside VR via cockpitAusblenden!)
    def _boxer919_cabin_cavity_fn(c):
        # Curved front windshield base in Blender Z-up (-Y = front, +Z = up)
        x_abs = abs(c.x)
        if x_abs >= 0.455 or c.z <= 0.16 or c.z >= 0.855 or c.y >= 0.42:
            return "ext"
        u_ws = min(1.0, x_abs / 0.46)
        y_ws_base = -1.24 + 0.56 * (u_ws * u_ws)
        if c.z < 0.72:
            if c.y > y_ws_base + 0.015:
                return "int_deck"
        else:
            # Narrower cutout above beltline so exterior A-pillars stay 100% intact!
            if x_abs < 0.365 and c.y > y_ws_base + 0.09 and c.y < 0.30:
                return "int_deck"
        return "ext"

    CABIN_SPLIT_BUCKETS = {"Body", "Front", "Cockpit_IMPROVED", "carbonFiber", "Black3matte_ish", "Black1", "black2"}
    vr_hide_deck_names = []

    final_body_objs = []
    for bk, objs_list in sorted(body_buckets.items()):
        if not objs_list:
            continue
        spec = BUCKET_SPEC.get(bk)
        if spec is None:
            print(f"  WARN unexpected bucket {bk} ({len(objs_list)} objs) -> anbau matte_black", flush=True)
            spec = (500, "anbau", f"Ext_boxer_919_Part_{len(final_body_objs)}", "matte_black", None)
        tgt_t, role, clean_name, tex_mode, rect_key = spec
        joined = _join_objects(objs_list, clean_name)

        # Trim absurdly tall 38 cm pitot periscope (big_Antenna) to sleek authentic ~6 cm LMP1 mast (H ~ 1.07 m!)
        if bk == "big_Antenna":
            mw_a = joined.matrix_world.copy()
            mw_inv = mw_a.inverted_safe()
            z_base = 1.005
            for v in joined.data.vertices:
                wp = mw_a @ v.co
                if wp.z > z_base:
                    wp.z = z_base + (wp.z - z_base) * 0.16
                    v.co = mw_inv @ wp
            joined.data.update()

        is_painted_uv = (tex_mode == "paint_tile")
        _weld_and_decimate(
            joined, tgt_t,
            weld_dist=0.00025,
            edge_split_deg=44.0 if role == "karosserie" else 48.0,
            preserve_uv=is_painted_uv,
        )
        if tex_mode == "paint_tile":
            x0, y0, x1, y1 = RECT_MAP[rect_key]
            _remap_uv_to_rect(joined, x0, y0, x1, y1, pad=0.004)
            tex_fn = tex_files["paint"]
        elif tex_mode == "paint_solid":
            x0, y0, x1, y1 = RECT_MAP[rect_key]
            _set_constant_uv_rect(joined, x0, y0, x1, y1)
            tex_fn = tex_files["paint"]
        else:
            tex_fn = tex_files[tex_mode]

        if bk in CABIN_SPLIT_BUCKETS:
            sp = _split_mesh_by_fn(joined, _boxer919_cabin_cavity_fn)
            if "ext" in sp:
                ob_e = sp["ext"]
                ob_e.name = clean_name
                ob_e["_b3_role"] = role
                ob_e["_b3_tex_fn"] = tex_fn
                ob_e["_b3_uv_keep"] = is_painted_uv
                final_body_objs.append(ob_e)
                print(f"  Part {clean_name:34s} | role={role:16s} | {len(ob_e.data.polygons):5d}t | tex={tex_fn}", flush=True)
            if "int_deck" in sp:
                ob_d = sp["int_deck"]
                d_name = f"INT_Deck_{clean_name.replace('Ext_boxer_919_', '')}"
                ob_d.name = d_name
                ob_d["_b3_role"] = role
                ob_d["_b3_tex_fn"] = tex_fn
                ob_d["_b3_uv_keep"] = is_painted_uv
                final_body_objs.append(ob_d)
                vr_hide_deck_names.append(d_name)
                print(f"  Deck {d_name:34s} | hidden in VR     | {len(ob_d.data.polygons):5d}t | tex={tex_fn}", flush=True)
        else:
            joined["_b3_role"] = role
            joined["_b3_tex_fn"] = tex_fn
            joined["_b3_uv_keep"] = is_painted_uv
            final_body_objs.append(joined)
            print(f"  Part {clean_name:34s} | role={role:16s} | {len(joined.data.polygons):5d}t | tex={tex_fn}", flush=True)

    bpy.context.view_layer.update()
    lo_all, hi_all = _exact_vbounds_bl(final_body_objs + wheel_parts_bl["vorn"] + wheel_parts_bl["hinten"])

    # 6. Extract auto.bin (high ~44k tris) & auto_perf.bin (k16 ~14.5k tris)
    full_parts = []
    perf_parts = []

    def add_part(o, grp, role, tex_fn, extra_info, xform_extra=None, perf_target=None, preserve_uv=False):
        E, I = _extract_mesh_triangles_app(o, xform_extra=xform_extra)
        if E is None or len(I) < 3:
            return
        info = {"name": o.name[:48], "rolle": role, "gruppe": grp, "tex": tex_fn}
        info.update(extra_info)
        full_parts.append((info, E, I))
        n_poly = len(o.data.polygons)
        if perf_target is None or n_poly <= perf_target or role in ("scheinwerfer", "ruecklicht"):
            perf_parts.append((info, E, I))
        else:
            dec = _decimate_copy_uv(o, max(0.10, float(perf_target) / float(n_poly)), preserve_uv=preserve_uv)
            Ed, Id = _extract_mesh_triangles_app(dec, xform_extra=xform_extra)
            bpy.data.objects.remove(dec, do_unlink=True)
            if Ed is not None and len(Id) >= 3:
                perf_parts.append((info, Ed, Id))
            else:
                perf_parts.append((info, E, I))

    for o in final_body_objs:
        role = o["_b3_role"]
        tex_fn = o["_b3_tex_fn"]
        uv_k = bool(o.get("_b3_uv_keep", False))
        n_p = len(o.data.polygons)
        if role == "karosserie":
            pt = max(160, int(n_p * 0.22))
        elif role in ("glas", "scheinwerferglas"):
            pt = max(150, int(n_p * 0.34))
        else:
            pt = max(90, int(n_p * 0.20))
        add_part(o, "auto", role, tex_fn, {}, perf_target=pt, preserve_uv=uv_k)

    # Compact exterior-visible interior (hidden in VR cockpit!)
    ext_int_info, ext_int_E, ext_int_I = _build_boxer919_ext_interior(out_dir)
    full_parts.append((ext_int_info, ext_int_E, ext_int_I))
    perf_parts.append((ext_int_info, ext_int_E, ext_int_I))

    # Unit wheels (vorn & hinten)
    for ax in ("vorn", "hinten"):
        wm = wheel_metrics[ax]
        ux = Matrix.Diagonal((1.0 / wm["wid"], 1.0 / wm["diam"], 1.0 / wm["diam"], 1.0)) @ Matrix.Translation(-wm["ctr"])
        for o in wheel_parts_bl[ax]:
            tex_fn = tex_files[o["_b3_tex"]]
            pt = 420 if "tire" in o.name.lower() else (640 if "rim" in o.name.lower() and "lock" not in o.name.lower() else 100)
            add_part(o, "rad", "rad", tex_fn, {"achse": ax}, xform_extra=ux, perf_target=pt, preserve_uv=False)

    # Measure headlights & taillights in OmegaSim app coords
    hl_obj = next((o for o in final_body_objs if o["_b3_role"] == "scheinwerfer"), None)
    tl_obj = next((o for o in final_body_objs if o["_b3_role"] == "ruecklicht"), None)
    if hl_obj:
        hlo, hhi = _exact_vbounds_bl([hl_obj])
        fx = round(max(abs(hlo.x), abs(hhi.x)) - 0.08, 3)
        fy = round((hlo.z + hhi.z) * 0.5, 3)
        fz = round(-hlo.y - 0.02, 3)
        front_lights = [[fx, fy, fz, 0.14], [-fx, fy, fz, 0.14]]
    else:
        front_lights = [[0.72, 0.53, 2.02, 0.14], [-0.72, 0.53, 2.02, 0.14]]
    if tl_obj:
        tlo, thi = _exact_vbounds_bl([tl_obj])
        rx = round(max(abs(tlo.x), abs(thi.x)) - 0.02, 3)
        ry = round((tlo.z + thi.z) * 0.5, 3)
        rz = round(-thi.y + 0.01, 3)
        rear_lights = [[rx, ry, rz, 0.11], [-rx, ry, rz, 0.11], [0.0, 0.295, -2.23, 0.07]]
    else:
        rear_lights = [[0.90, 0.98, -2.28, 0.11], [-0.90, 0.98, -2.28, 0.11]]

    v_achse = -wheel_metrics["vorn"]["ctr"].y
    h_achse = -wheel_metrics["hinten"]["ctr"].y
    radstand = float(v_achse - h_achse)
    laenge = float(hi_all.y - lo_all.y)
    breite = float(hi_all.x - lo_all.x)
    hoehe = float(hi_all.z - max(0.0, lo_all.z))

    phys = {
        "masse": 875.0, "gefedert": 785.0, "schwerpunktHoehe": 0.24,
        "radstand": round(radstand, 4),
        "a": round(radstand * 0.53, 4), "b": round(radstand * 0.47, 4),
        "vorderachse": round(v_achse, 4), "hinterachse": round(h_achse, 4),
        "laenge": round(laenge, 4), "breite": round(breite, 4), "hoehe": round(hoehe, 4),
        "massenVerteilung": 0.72, "lenkGrad": 34.0, "bremsVorn": 0.56,
        "cw": 0.36, "cx": 0.36, "stirnflaeche": 1.62,
        "abtrieb": 1.45, "auftriebVorn": 0.88, "auftriebHinten": 1.12,
        "fluegelVorn": 0.58, "fluegelHinten": 0.96,
        "leistungKw": 662.0, "antrieb": "awd",
        "leerlauf": 2200.0, "begrenzer": 9000.0,
        "reifen": {
            "vorn": {
                "radius": round(wheel_metrics["vorn"]["diam"] * 0.5, 4),
                "breite": round(wheel_metrics["vorn"]["wid"], 4),
                "spur": round(wheel_metrics["vorn"]["spur"], 4),
                "bodenfreiheit": 0.0, "mu": 1.42,
            },
            "hinten": {
                "radius": round(wheel_metrics["hinten"]["diam"] * 0.5, 4),
                "breite": round(wheel_metrics["hinten"]["wid"], 4),
                "spur": round(wheel_metrics["hinten"]["spur"], 4),
                "bodenfreiheit": 0.0, "mu": 1.44,
            },
        },
        "feder": {
            "vorn": {"k": 420000, "druck": 21000, "zug": 30000, "weg": 0.035, "stab": 165000},
            "hinten": {"k": 440000, "druck": 22000, "zug": 31000, "weg": 0.035, "stab": 145000},
        },
    }

    base._make_shadow_png(out_dir, breite, laenge)
    meta_base = {
        "name": "Boxer 919 Hybrid",
        "kennung": "boxer919",
        "quelle": "Sketchfab: CC BY 4.0 Community Asset by mudkipz321 (siehe LIZENZ.txt)",
        "lizenz": "CC BY 4.0 (siehe LIZENZ.txt)",
        "koordinaten": "m; +x links, +y oben, +z vorn",
        "uvV": "app",
        "markenErsetzt": True,
        "schatten": "shadow.png",
        "glas": {"alpha": 0.24, "tint": [0.76, 0.84, 0.90], "glanz": 0.95},
        "lichter": {
            "front": front_lights,
            "rueck": rear_lights,
            "brems": [[x[0], x[1], x[2], round(x[3] + 0.02, 3)] for x in rear_lights],
        },
        "haube": {"vor": 1.05, "hoch": 0.92, "seite": 0.0},
        "physik": phys,
        "steckbrief": {
            "charakter": {
                "de": "Le-Mans-Prototyp der LMP1-Hybrid-Ära mit extremem Abtrieb, Allrad-Elektroboost aus der Kurve und rasiermesserscharfer Langstrecken-Aerodynamik.",
                "en": "LMP1-Hybrid endurance prototype combining ferocious corner-exit AWD electric boost, colossal downforce and razor-sharp Le Mans aero.",
                "es": "Prototipo LMP1 híbrido de resistencia con empuje eléctrico total a la salida de curvas, enorme carga aerodinámica y precisión extrema.",
            },
            "motor": {
                "de": "2,0 l V4 Turbo + Hybrid-E-Antrieb (ca. 900 PS / 662 kW)",
                "en": "2.0 L V4 Turbo + Hybrid E-Drive (~900 hp / 662 kW)",
                "es": "2,0 L V4 Turbo + Híbrido eléctrico (~900 CV / 662 kW)",
            },
            "daten": {"hubraum": 2.0, "ps": 900},
        },
    }

    nv, nt, np_cnt = base._write_bin_and_json(out_dir, "auto.bin", "auto.json", full_parts, meta_base, is_perf=False)
    pv, pt, pp_cnt = base._write_bin_and_json(out_dir, "auto_perf.bin", "auto_perf.json", perf_parts, meta_base, is_perf=True)
    _pack_perf_k16(out_dir)

    # 7. Inject animated 3D aero mono_center wiper on windshield!
    _inject_boxer919_wiper(out_dir)

    # 8. Build AAA 6-DOF VR Cockpit (k16, >= 12k tris, 3 shaped mirrors, INT_LiveDash)
    c_tris, w_tris, ck_bytes = _build_boxer919_cockpit(out_dir, [ext_int_info["name"]] + vr_hide_deck_names)

    # 9. Exact CC BY 4.0 LIZENZ.txt
    with open(os.path.join(out_dir, "LIZENZ.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write(
            "Boxer 919 Hybrid (boxer_919 / kennung: boxer919)\n"
            "Original-Modell: Porsche 919 Hybrid 2017\n"
            "Autor: mudkipz321 (https://sketchfab.com/mudkipz321)\n"
            "Sketchfab-URL: https://sketchfab.com/3d-models/porsche-919-hybrid-2017-b4ca76b4b83e4d84b1e1a994e79140f3\n"
            "Lizenz: Creative Commons Attribution 4.0 International (CC BY 4.0) — https://creativecommons.org/licenses/by/4.0/\n"
            "Bearbeitung fuer OmegaSim:\n"
            "  - Vollstaendig marken- und sponsorenfrei entbrandet (alle Markenembleme, Schriftzuege,\n"
            "    Sponsoren-Decals und Reifenmarken restlos entfernt; saubere weiss/rot/schwarze OmegaSim-Lackierung).\n"
            "  - Normalisiert auf OmegaSim-Koordinaten (+X links, +Y oben, +Z vorn; 4,650 m; Raeder buendig auf Y=0.0).\n"
            "  - Hochwertige Decimation von 3,97 Mio. auf ~44k Dreiecke (auto.bin) und ~14k Dreiecke (auto_perf.bin k16).\n"
            "  - Separate Radeinheiten (Bremssaettel am Chassis), 3D-Aero-Monowischer, 3D-BVH-PBR-Karten\n"
            "    (pbr_orm.webp, pbr_nrm.webp) und 6-DOF-VR-Cockpit (cockpit.bin k16) mit tools/import_v2169_b3.py.\n"
        )

    _verify_bin_invariants("boxer_919/auto", os.path.join(out_dir, "auto.json"), os.path.join(out_dir, "auto.bin"))
    _verify_bin_invariants("boxer_919/auto_perf", os.path.join(out_dir, "auto_perf.json"), os.path.join(out_dir, "auto_perf.bin"), check_perf=True)

    return {
        "cid": cid, "kennung": "boxer919", "len": laenge, "wid": breite, "hei": hoehe,
        "wb": radstand, "vorn_runout_mm": wheel_metrics["vorn"]["runout_mm"],
        "hinten_runout_mm": wheel_metrics["hinten"]["runout_mm"],
        "ck_tris": c_tris + w_tris, "ck_kb": ck_bytes / 1024.0,
    }


# ==============================================================================
# CAR 2: voltara_61 (Fictional F1 Open-Wheeler, 5.550 m, NO headlights, NO wiper)
# ==============================================================================
VOLTARA_SOLID_COLORS = {
    "Metal_Rim":      (32, 34, 40),
    "Cockpit_Trim":   (24, 26, 30),
    "Controls":       (34, 38, 44),
    "Harness":        (188, 26, 30),
    "Metal_Gold":     (198, 152, 46),
    "Brake_Disc":     (58, 60, 66),
    "Radiator_Core":  (88, 92, 98),
    "Rubber_Seal":    (22, 24, 28),
    "Duct_Black":     (16, 18, 22),
    "Lens_Glass":     (18, 22, 28),
    "Mirror_Glass_L": (204, 214, 226),
    "Mirror_Glass_R": (204, 214, 226),
    "Rain_Light":     (228, 20, 26),
}

# Exact rotating wheel objects on voltara_61 (calipers Object_197/223/249/272, discs, ducts & wheel brows STAY WITH BODY!)
VOLTARA_FL_WHEEL = {"Object_189", "Object_191", "Object_193", "Object_195", "Object_199", "Object_201", "Object_203"}
VOLTARA_FR_WHEEL = {"Object_215", "Object_217", "Object_219", "Object_221", "Object_225", "Object_227", "Object_229"}
VOLTARA_RL_WHEEL = {"Object_241", "Object_243", "Object_245", "Object_247", "Object_251", "Object_253", "Object_255"}
VOLTARA_RR_WHEEL = {"Object_264", "Object_266", "Object_268", "Object_270", "Object_274", "Object_276", "Object_278"}

# Native static cockpit interior objects hidden in VR cockpit view (while keeping exterior Halo Object_167/169, blue monocoque, mirrors pods!)
VOLTARA_HIDE_IN_VR = {
    "Object_15", "Object_17", "Object_19", "Object_21",
    "Object_23", "Object_25", "Object_27", "Object_29", "Object_31", "Object_33", "Object_35", "Object_37", "Object_39",
    "Object_42", "Object_44", "Object_46", "Object_48", "Object_50", "Object_52",
    "Object_91", "Object_113",  # static Mirror_Glass_L/R replaced by live superellipse mirrors!
}


def _bake_vertex_color_palette(obj, out_dir, fname):
    """If an untextured mesh has meaningful Blender color_attributes (COLOR_0), samples unique
    face colors into a crisp palette WebP and assigns exact UVs so zero color detail is lost!"""
    me = obj.data
    if not me.color_attributes:
        return None
    ca = me.color_attributes[0]
    if len(ca.data) == 0:
        return None
    vals = np.empty(len(ca.data) * 4, dtype=np.float32)
    ca.data.foreach_get("color", vals)
    vals = vals.reshape(-1, 4)[:, :3]
    # Check if colors vary meaningfully
    spread = float(vals.max(axis=0).sum() - vals.min(axis=0).sum())
    mean_rgb = tuple(int(round(_lin2s(c) * 255)) for c in vals.mean(axis=0))
    if spread < 0.08:
        return _ensure_solid_tex(out_dir, fname, mean_rgb)

    # Quantize per-corner colors to a 16x16 palette swatch!
    if not me.uv_layers:
        me.uv_layers.new(name="UVMap")
    uv_data = me.uv_layers.active.data
    n_l = len(me.loops)
    domain = ca.domain  # 'CORNER' or 'POINT'
    if domain == "POINT":
        l_vi = np.empty(n_l, dtype=np.int32)
        me.loops.foreach_get("vertex_index", l_vi)
        l_col = vals[l_vi]
    else:
        l_col = vals[:n_l]
    # Convert linear -> sRGB and quantize to 16 levels per channel
    srgb = np.vectorize(_lin2s)(l_col)
    q_rgb = np.clip(np.round(srgb * 255.0), 0, 255).astype(np.uint8)
    q_key = (q_rgb // 16) * 16 + 8
    uniq, inv = np.unique(q_key, axis=0, return_inverse=True)
    grid = max(2, int(math.ceil(math.sqrt(len(uniq)))))
    cell = max(4, 128 // grid)
    W = grid * cell
    im = Image.new("RGB", (W, W), mean_rgb)
    dr = ImageDraw.Draw(im)
    uv_centers = np.zeros((len(uniq), 2), dtype=np.float32)
    for k, col_k in enumerate(uniq):
        r, c = divmod(k, grid)
        dr.rectangle([c * cell, r * cell, (c + 1) * cell - 1, (r + 1) * cell - 1], fill=tuple(int(x) for x in col_k))
        uv_centers[k, 0] = (c + 0.5) / float(grid)
        # Blender V=1 top -> V = 1 - (r + 0.5)/grid
        uv_centers[k, 1] = 1.0 - (r + 0.5) / float(grid)
    im.save(os.path.join(out_dir, fname), "WEBP", quality=92, method=6)
    uv_out = uv_centers[inv]
    uv_data.foreach_set("uv", uv_out.reshape(-1))
    return fname


def import_voltara_61(work_dir):
    cid = "voltara_61"
    out_dir = os.path.join(AUTOS_DIR, cid)
    os.makedirs(out_dir, exist_ok=True)
    for fn in os.listdir(out_dir):
        if fn.endswith((".webp", ".bin", ".json", ".png", ".txt")):
            try:
                os.remove(os.path.join(out_dir, fn))
            except OSError:
                pass

    bpy.ops.wm.read_factory_settings(use_empty=True)
    glb = os.path.join(work_dir, cid, "model.glb")
    print(f"\n==================== IMPORTING {cid} (Voltara #61 F1 5.550m) ====================", flush=True)
    bpy.ops.import_scene.gltf(filepath=glb)
    bpy.context.view_layer.update()

    all_meshes = [o for o in bpy.data.objects if o.type == "MESH" and len(o.data.polygons) > 0]
    all_meshes = _split_multi_material_objects(all_meshes)
    for o in all_meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    bpy.context.view_layer.update()

    # 1. Normalize to exact target length 5.550 m, centered X=0, Y=0, tires flush Z=0
    lo0, hi0 = _exact_vbounds_bl(all_meshes)
    scale_f = 5.550 / max(1e-5, hi0.y - lo0.y)
    c_xy = Vector(((lo0.x + hi0.x) * 0.5, (lo0.y + hi0.y) * 0.5, lo0.z))
    norm_m = Matrix.Diagonal((scale_f, scale_f, scale_f, 1.0)) @ Matrix.Translation(-c_xy)
    for o in all_meshes:
        o.matrix_world = norm_m @ o.matrix_world
    bpy.context.view_layer.update()
    print(f"  Normalized scale={scale_f:.4f} -> target_len=5.550m ({len(all_meshes)} meshes)", flush=True)

    # 2. Separate rotating wheels (FL, FR, RL, RR) vs stationary body & brakes & cockpit
    fl_objs, fr_objs, rl_objs, rr_objs = [], [], [], []
    body_ext_objs = []
    body_vr_hide_objs = []
    orig_by_name = {}
    for o in all_meshes:
        orig_by_name[o.name] = o
        if o.name in VOLTARA_FL_WHEEL:
            fl_objs.append(o)
        elif o.name in VOLTARA_FR_WHEEL:
            fr_objs.append(o)
        elif o.name in VOLTARA_RL_WHEEL:
            rl_objs.append(o)
        elif o.name in VOLTARA_RR_WHEEL:
            rr_objs.append(o)
        elif o.name in VOLTARA_HIDE_IN_VR:
            body_vr_hide_objs.append(o)
        else:
            body_ext_objs.append(o)

    # Measure key VR anchors in normalized Blender space -> OmegaSim app coords!
    def to_app(v):
        return [float(v.x), float(v.z), float(-v.y)]

    _, _ = _exact_vbounds_bl(all_meshes)
    mlo_l, mhi_l = _exact_vbounds_bl([orig_by_name["Object_91"]])
    mlo_r, mhi_r = _exact_vbounds_bl([orig_by_name["Object_113"]])
    mir_l_app = to_app((mlo_l + mhi_l) * 0.5)
    mir_r_app = to_app((mlo_r + mhi_r) * 0.5)

    sw_lo, sw_hi = _exact_vbounds_bl([orig_by_name["Object_23"], orig_by_name["Object_29"]])
    sw_piv_app = to_app((sw_lo + sw_hi) * 0.5)

    h_lo, h_hi = _exact_vbounds_bl([orig_by_name["Object_167"]])
    halo_top_app = [0.0, float(h_hi.z), float(-0.5 * (h_lo.y + h_hi.y))]

    rl_lo, rl_hi = _exact_vbounds_bl([orig_by_name["Object_182"]])
    rain_light_app = to_app((rl_lo + rl_hi) * 0.5)

    # Measure exact front & rear wheel geometry from circular tires (Object_189/215 & Object_241/264)
    wheel_metrics = {}
    for ax, t_l_name, t_r_name, w_l_objs in (
        ("vorn", "Object_189", "Object_215", fl_objs),
        ("hinten", "Object_241", "Object_264", rl_objs),
    ):
        tl = orig_by_name[t_l_name]
        tr = orig_by_name[t_r_name]
        lo_tl, hi_tl = _exact_vbounds_bl([tl])
        lo_tr, hi_tr = _exact_vbounds_bl([tr])
        ctr_tl = (lo_tl + hi_tl) * 0.5
        ctr_tr = (lo_tr + hi_tr) * 0.5
        diam = 0.5 * ((hi_tl.y - lo_tl.y) + (hi_tl.z - lo_tl.z))
        runout_mm = _check_wheel_runout_mm(tl, ctr_tl, diam)
        wlo, whi = _exact_vbounds_bl(w_l_objs)
        wid = float(whi.x - wlo.x)
        ctr_use = Vector(((wlo.x + whi.x) * 0.5, ctr_tl.y, ctr_tl.z))
        wheel_metrics[ax] = {
            "ctr": ctr_use, "diam": float(diam), "wid": wid,
            "spur": float(abs(ctr_tl.x) + abs(ctr_tr.x)),
            "bot": float(ctr_tl.z - diam * 0.5), "runout_mm": runout_mm,
        }
        print(
            f"  Wheel {ax}: ctr={[round(x,3) for x in ctr_use]} D={diam:.3f}m W={wid:.3f}m "
            f"spur={wheel_metrics[ax]['spur']:.3f}m runout={runout_mm:.2f}mm",
            flush=True,
        )
        assert runout_mm < 5.0, f"voltara_61 {ax} wheel runout {runout_mm:.2f}mm >= 5mm!"

    # Seat tires flush on Z=0
    min_bot = min(wheel_metrics["vorn"]["bot"], wheel_metrics["hinten"]["bot"])
    if abs(min_bot) > 0.0004:
        dz_m = Matrix.Translation((0.0, 0.0, -min_bot))
        for o in all_meshes:
            o.matrix_world = dz_m @ o.matrix_world
        bpy.context.view_layer.update()
        for ax in ("vorn", "hinten"):
            wheel_metrics[ax]["ctr"].z -= min_bot
            wheel_metrics[ax]["bot"] -= min_bot
        mir_l_app[1] -= min_bot
        mir_r_app[1] -= min_bot
        sw_piv_app[1] -= min_bot
        halo_top_app[1] -= min_bot
        rain_light_app[1] -= min_bot

    # 3. Export clean brand-free textures (all verified 100% fictional VOLTARA/TORO/NORDHAVN/HELIX/KITE!)
    tex_cache = {}
    mat_counter = [0]

    def get_voltara_tex(obj):
        mat = obj.data.materials[0] if obj.data.materials else None
        mn = mat.name if mat else "default"
        if mn == "Paint_Body":
            if mn not in tex_cache:
                bl_im, _ = _resolve_mat_image_or_rgb(mat)
                pil = _pil_from_bl_img(bl_im).convert("RGB")
                if max(pil.size) > 1024:
                    pil.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
                fn = "tx_voltara_61_paint.webp"
                pil.save(os.path.join(out_dir, fn), "WEBP", quality=90, method=5)
                tex_cache[mn] = fn
            return tex_cache[mn]
        if mn == "Dash_Display":
            # Use packed emissive dash Image_11!
            if mn not in tex_cache:
                im_dash = bpy.data.images.get("Image_11")
                pil = _pil_from_bl_img(im_dash)
                fn = "tx_voltara_61_dash.webp"
                if pil is not None:
                    pil.convert("RGB").resize((512, 512), Image.Resampling.LANCZOS).save(os.path.join(out_dir, fn), "WEBP", quality=88)
                else:
                    _ensure_solid_tex(out_dir, fn, (18, 22, 28))
                tex_cache[mn] = fn
            return tex_cache[mn]
        # Check if material has an image texture
        bl_im, resolved_rgb = _resolve_mat_image_or_rgb(mat)
        if bl_im is not None:
            if mn not in tex_cache:
                pil = _pil_from_bl_img(bl_im).convert("RGB")
                if max(pil.size) > 1024:
                    pil.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
                idx = mat_counter[0]
                mat_counter[0] += 1
                safe = mn.lower().replace(" ", "_")[:18]
                fn = f"tx_voltara_61_{safe}_{idx:02d}.webp"
                pil.save(os.path.join(out_dir, fn), "WEBP", quality=88, method=5)
                tex_cache[mn] = fn
            return tex_cache[mn]
        # Untextured material: check vertex color attributes first (e.g. Controls buttons!), else use authentic F1 solid color!
        if obj.data.color_attributes:
            idx = mat_counter[0]
            mat_counter[0] += 1
            fn_vc = f"tx_voltara_61_vc_{idx:02d}.webp"
            res_vc = _bake_vertex_color_palette(obj, out_dir, fn_vc)
            if res_vc:
                return res_vc
        if mn not in tex_cache:
            rgb = VOLTARA_SOLID_COLORS.get(mn, resolved_rgb or (128, 132, 138))
            safe = mn.lower().replace(" ", "_")[:18]
            tex_cache[mn] = _ensure_solid_tex(out_dir, f"tx_voltara_61_{safe}.webp", rgb)
        return tex_cache[mn]

    # 4. Group & cleanly name body parts (keeping Paint_Body & Paint_Aero 100% undecimated!)
    # Group exterior body parts by material (keeping VR-hidden cockpit parts in INT_Ext_* parts!)
    ext_by_mat = {}
    for o in body_ext_objs:
        ext_by_mat.setdefault(_mat_name(o), []).append(o)
    vr_hide_by_mat = {}
    for o in body_vr_hide_objs:
        vr_hide_by_mat.setdefault(_mat_name(o), []).append(o)

    final_ext_parts = []
    hide_names = []

    MAT_ROLE_TAG = {
        "Paint_Body":    ("karosserie", "Body"),
        "Paint_Aero":    ("anbau",      "AeroPaint"),
        "Carbon_Gloss":  ("anbau",      "CarbonGloss"),
        "Carbon_Satin":  ("anbau",      "CarbonSatin"),
        "Carbon_Floor":  ("anbau",      "CarbonFloor"),
        "Metal_Brushed": ("anbau",      "ChromeSusp"),
        "Metal_Exhaust": ("anbau",      "Exhaust"),
        "Metal_Gold":    ("anbau",      "CaliperGold"),
        "Brake_Disc":    ("anbau",      "BrakeDisc"),
        "Radiator_Core": ("anbau",      "Radiator"),
        "Rubber_Seal":   ("anbau",      "SchwarzSeal"),
        "Duct_Black":    ("anbau",      "SchwarzDuct"),
        "Lens_Glass":    ("anbau",      "CamLens"),
        "Rain_Light":    ("ruecklicht", "RainLight"),
    }

    for mn, lst in sorted(ext_by_mat.items()):
        role, tag = MAT_ROLE_TAG.get(mn, ("anbau", "Trim"))
        # Export texture before joining (in case of vertex colors)
        tex_fn = get_voltara_tex(lst[0])
        jo = _join_objects(lst, f"Ext_voltara_61_{tag}")
        jo["_b3_role"] = role
        jo["_b3_tex_fn"] = tex_fn
        final_ext_parts.append(jo)
        print(f"  Part {jo.name:34s} | role={role:12s} | {len(jo.data.polygons):5d}t | tex={tex_fn}", flush=True)

    for mn, lst in sorted(vr_hide_by_mat.items()):
        safe = mn.replace(" ", "_")[:18]
        # Bake vertex colors per object if needed before joining
        if any(o.data.color_attributes for o in lst):
            for idx_s, o_s in enumerate(lst):
                tex_fn = get_voltara_tex(o_s)
                o_s.name = f"INT_Ext_voltara_61_{safe}_{idx_s}"
                o_s["_b3_role"] = "anbau"
                o_s["_b3_tex_fn"] = tex_fn
                final_ext_parts.append(o_s)
                hide_names.append(o_s.name[:48])
        else:
            tex_fn = get_voltara_tex(lst[0])
            jo = _join_objects(lst, f"INT_Ext_voltara_61_{safe}")
            jo["_b3_role"] = "anbau"
            jo["_b3_tex_fn"] = tex_fn
            final_ext_parts.append(jo)
            hide_names.append(jo.name[:48])

    # Gently optimize the dense F1 rims (3862p -> 1850p each) so auto.bin stays super crisp & <= 2.2 MB
    wheel_final = {"vorn": [], "hinten": []}
    for ax, wlist in (("vorn", fl_objs), ("hinten", rl_objs)):
        by_m = {}
        for o in wlist:
            by_m.setdefault(_mat_name(o), []).append(o)
        for mn, lst in sorted(by_m.items()):
            tex_fn = get_voltara_tex(lst[0])
            tag = "Tire" if "tire" in mn.lower() else ("Rim" if "rim" in mn.lower() else mn.replace(" ", "_")[:14])
            jo = _join_objects(lst, f"Wheel_voltara_61_{ax}_{tag}")
            if tag == "Rim" and len(jo.data.polygons) > 1900:
                _decimate_preserve_normals(jo, 1850)
            elif tag == "Tire" and len(jo.data.polygons) > 1600:
                _decimate_preserve_normals(jo, 1550)
            jo["_b3_tex_fn"] = tex_fn
            wheel_final[ax].append(jo)

    bpy.context.view_layer.update()
    lo_all, hi_all = _exact_vbounds_bl(final_ext_parts + wheel_final["vorn"] + wheel_final["hinten"] + fr_objs + rr_objs)

    # 5. Export auto.bin (high ~46k tris) & auto_perf.bin (k16 ~15k tris)
    full_parts = []
    perf_parts = []

    def add_vpart(o, grp, role, tex_fn, extra_info, xform_extra=None, perf_ratio=0.32):
        E, I = _extract_mesh_triangles_app(o, xform_extra=xform_extra)
        if E is None or len(I) < 3:
            return
        info = {"name": o.name[:48], "rolle": role, "gruppe": grp, "tex": tex_fn}
        info.update(extra_info)
        full_parts.append((info, E, I))
        n_p = len(o.data.polygons)
        if n_p < 250 or role == "ruecklicht":
            perf_parts.append((info, E, I))
        else:
            dec = base._decimate_copy(o, perf_ratio)
            Ed, Id = _extract_mesh_triangles_app(dec, xform_extra=xform_extra)
            bpy.data.objects.remove(dec, do_unlink=True)
            if Ed is not None and len(Id) >= 3:
                perf_parts.append((info, Ed, Id))
            else:
                perf_parts.append((info, E, I))

    for o in final_ext_parts:
        role = o["_b3_role"]
        pr = 0.34 if role == "karosserie" else (0.20 if o.name.startswith("INT_Ext_") else 0.30)
        add_vpart(o, "auto", role, o["_b3_tex_fn"], {}, perf_ratio=pr)

    for ax in ("vorn", "hinten"):
        wm = wheel_metrics[ax]
        ux = Matrix.Diagonal((1.0 / wm["wid"], 1.0 / wm["diam"], 1.0 / wm["diam"], 1.0)) @ Matrix.Translation(-wm["ctr"])
        for o in wheel_final[ax]:
            pr = 0.42 if ("tire" in o.name.lower() or "rim" in o.name.lower()) else 0.55
            add_vpart(o, "rad", "rad", o["_b3_tex_fn"], {"achse": ax}, xform_extra=ux, perf_ratio=pr)

    v_achse = -wheel_metrics["vorn"]["ctr"].y
    h_achse = -wheel_metrics["hinten"]["ctr"].y
    radstand = float(v_achse - h_achse)
    laenge = float(hi_all.y - lo_all.y)
    breite = float(hi_all.x - lo_all.x)
    hoehe = float(hi_all.z - max(0.0, lo_all.z))

    phys = {
        "masse": 798.0, "gefedert": 698.0, "schwerpunktHoehe": 0.25,
        "radstand": round(radstand, 4),
        "a": round(radstand * 0.55, 4), "b": round(radstand * 0.45, 4),
        "vorderachse": round(v_achse, 4), "hinterachse": round(h_achse, 4),
        "laenge": round(laenge, 4), "breite": round(breite, 4), "hoehe": round(hoehe, 4),
        "massenVerteilung": 0.74, "lenkGrad": 24.0, "bremsVorn": 0.56,
        "cw": 0.82, "cx": 0.82, "stirnflaeche": 1.46,
        "abtrieb": 1.85, "auftriebVorn": 0.92, "auftriebHinten": 1.08,
        "fluegelVorn": 0.66, "fluegelHinten": 0.92,
        "leistungKw": 735.0, "antrieb": "rwd",
        "leerlauf": 4500.0, "begrenzer": 15000.0,
        "reifen": {
            "vorn": {
                "radius": round(wheel_metrics["vorn"]["diam"] * 0.5, 4),
                "breite": round(wheel_metrics["vorn"]["wid"], 4),
                "spur": round(wheel_metrics["vorn"]["spur"], 4),
                "bodenfreiheit": 0.0, "mu": 1.44,
            },
            "hinten": {
                "radius": round(wheel_metrics["hinten"]["diam"] * 0.5, 4),
                "breite": round(wheel_metrics["hinten"]["wid"], 4),
                "spur": round(wheel_metrics["hinten"]["spur"], 4),
                "bodenfreiheit": 0.0, "mu": 1.46,
            },
        },
        "feder": {
            "vorn": {"k": 540000, "druck": 22000, "zug": 32000, "weg": 0.025, "stab": 210000},
            "hinten": {"k": 500000, "druck": 21000, "zug": 30000, "weg": 0.025, "stab": 180000},
        },
    }

    base._make_shadow_png(out_dir, breite, laenge)
    rl_x, rl_y, rl_z = round(rain_light_app[0], 3), round(rain_light_app[1], 3), round(rain_light_app[2] - 0.008, 3)
    meta_base = {
        "name": "Voltara #61 F1",
        "kennung": "voltara61",
        "quelle": "Sketchfab: Voltara #61 - Game Ready Formula 1 Race Car by sahl-ahmed, CC BY 4.0 (siehe LIZENZ.txt)",
        "lizenz": "CC BY 4.0 (siehe LIZENZ.txt)",
        "koordinaten": "m; +x links, +y oben, +z vorn",
        "uvV": "app",
        "markenErsetzt": True,
        "schatten": "shadow.png",
        "lichter": {
            "front": [],  # F1 open-wheeler has NO headlights!
            "rueck": [[rl_x, rl_y, rl_z, 0.06]],
            "brems": [[rl_x, rl_y, rl_z, 0.08]],
        },
        "haube": {"vor": -0.32, "hoch": 1.18, "seite": 0.0},
        "physik": phys,
        "steckbrief": {
            "charakter": {
                "de": "Moderner Formel-1-Monoposto im Voltara-#61-Design mit mehrstufigem Frontflügel, Halo-Schutzbügel, Bodeneffekt-Diffusor und messerscharfer Kurvendynamik.",
                "en": "Modern open-wheel Formula 1 racer in Voltara #61 livery with multi-element front wing, Halo safety cell, ground-effect diffuser and blistering cornering.",
                "es": "Monoplaza moderno de Fórmula 1 con librea Voltara #61, alerón delantero multielemento, Halo, difusor de efecto suelo y paso por curva fulgurante.",
            },
            "motor": {
                "de": "1,6 l V6 Turbo-Hybrid (ca. 1000 PS / 735 kW)",
                "en": "1.6 L V6 Turbo-Hybrid (~1000 hp / 735 kW)",
                "es": "1,6 L V6 Turbo Híbrido (~1000 CV / 735 kW)",
            },
            "daten": {"hubraum": 1.6, "ps": 1000},
        },
    }

    nv, nt, np_cnt = base._write_bin_and_json(out_dir, "auto.bin", "auto.json", full_parts, meta_base, is_perf=False)
    pv, pt, pp_cnt = base._write_bin_and_json(out_dir, "auto_perf.bin", "auto_perf.json", perf_parts, meta_base, is_perf=True)
    _pack_perf_k16(out_dir)

    # 6. Build AAA 6-DOF VR Cockpit (k16, >= 12k tris, lockstep INT_LiveDash in gruppe="lenkrad", 3 mirrors L/R/M)
    c_tris, w_tris, ck_bytes = _build_voltara61_cockpit(out_dir, hide_names, mir_l_app, mir_r_app, sw_piv_app, halo_top_app)

    # 7. Exact CC BY 4.0 LIZENZ.txt (NO wiper on F1!)
    with open(os.path.join(out_dir, "LIZENZ.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write(
            "Voltara #61 F1 (voltara_61 / kennung: voltara61)\n"
            "Original-Modell: Voltara #61 - Game Ready Formula 1 Race Car\n"
            "Autor: Sahl Ahmed / sahl-ahmed (https://sketchfab.com/sahl-ahmed)\n"
            "Sketchfab-URL: https://sketchfab.com/3d-models/voltara-61-game-ready-formula-1-race-car-391cbb063436400383f4d6f9b90dc90d\n"
            "Lizenz: Creative Commons Attribution 4.0 International (CC BY 4.0) — https://creativecommons.org/licenses/by/4.0/\n"
            "Bearbeitung fuer OmegaSim:\n"
            "  - 100% fiktive Lackierung & Reifenmarken geprueft (Voltara #61, Toro Medium, Nordhavn, Helix, Kite).\n"
            "  - Normalisiert auf OmegaSim-Koordinaten (+X links, +Y oben, +Z vorn; 5,550 m; Raeder buendig auf Y=0.0).\n"
            "  - Separate Radeinheiten (Bremssaettel & Bremskanaele am Chassis), k16-Performance-LOD (auto_perf.bin),\n"
            "    3D-BVH-PBR-Karten (pbr_orm.webp, pbr_nrm.webp) und 6-DOF-F1-VR-Cockpit mit drehendem Lenkrad &\n"
            "    Lockstep-LiveDash (cockpit.bin k16) erstellt mit tools/import_v2169_b3.py.\n"
        )

    _verify_bin_invariants("voltara_61/auto", os.path.join(out_dir, "auto.json"), os.path.join(out_dir, "auto.bin"))
    _verify_bin_invariants("voltara_61/auto_perf", os.path.join(out_dir, "auto_perf.json"), os.path.join(out_dir, "auto_perf.bin"), check_perf=True)

    return {
        "cid": cid, "kennung": "voltara61", "len": laenge, "wid": breite, "hei": hoehe,
        "wb": radstand, "vorn_runout_mm": wheel_metrics["vorn"]["runout_mm"],
        "hinten_runout_mm": wheel_metrics["hinten"]["runout_mm"],
        "ck_tris": c_tris + w_tris, "ck_kb": ck_bytes / 1024.0,
    }


# ==============================================================================
# PBR Baking + Unified Preview + Multi-Car Proof Collage Renderer
# ==============================================================================
def _bake_pbr_for_car(cid):
    out_dir = os.path.join(AUTOS_DIR, cid)
    res = pbr_baker.bake_single_car(cid, out_dir, write_json=True)
    pbr_block = {"tex": res["tex"], "orm": "pbr_orm.webp", "nrm": "pbr_nrm.webp"}
    pj = os.path.join(out_dir, "auto_perf.json")
    pdata = json.load(open(pj, encoding="utf-8"))
    pdata["pbr"] = pbr_block
    pdata.pop("haube", None)
    with open(pj, "w", encoding="utf-8", newline="\n") as f:
        json.dump(pdata, f, ensure_ascii=False, indent=1)
    print(f"  [PBR OK] {cid}: tex={res['tex']} ORM={res['orm_kb']:.1f}KB NRM={res['nrm_kb']:.1f}KB", flush=True)
    return res


def _render_car_views(cid, samples=32):
    """Renders Front-3/4, Rear-3/4, and VR Cockpit (from vr_eye with cockpit.bin active) directly
    from EXPORTED auto.bin + cockpit.bin, and pairs them with vorschau.webp side profile!"""
    out_dir = os.path.join(AUTOS_DIR, cid)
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
    rmp.color_ramp.elements[0].color = (0.16, 0.20, 0.26, 1.0)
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
        elif kind == "light_glass":
            bsdf = mat.node_tree.nodes.get("Principled BSDF")
            if bsdf:
                bsdf.inputs["Base Color"].default_value = (0.86, 0.92, 0.98, 1.0)
                if "Alpha" in bsdf.inputs:
                    for lk in list(bsdf.inputs["Alpha"].links):
                        mat.node_tree.links.remove(lk)
                    bsdf.inputs["Alpha"].default_value = 0.13
        elif kind == "headlight":
            bsdf = mat.node_tree.nodes.get("Principled BSDF")
            if bsdf and "Emission Color" in bsdf.inputs:
                bsdf.inputs["Emission Color"].default_value = (0.96, 0.98, 1.0, 1.0)
                bsdf.inputs["Emission Strength"].default_value = 2.4
        ext = ve.extract_part_mesh(verts, idx_all, part)
        if ext is None:
            continue
        pos_bl, nrm_bl, uv, faces, fw_flag = ext
        track(pos_bl)
        ob = ve.build_mesh_object(f"auto_{i}_{part['name'][:24]}", pos_bl, nrm_bl, uv, faces, mat, flip_winding=fw_flag)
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
        elif rol in ("cockpit_emissive", "cockpit_shift") and os.path.isfile(tex_path):
            mat = ve.make_material(f"ck_em_{i}", tex_path, "anbau", img_cache)
            nt_m = mat.node_tree
            bsdf = nt_m.nodes.get("Principled BSDF")
            tex_n = next((n for n in nt_m.nodes if n.type == "TEX_IMAGE"), None)
            if bsdf and tex_n and "Emission Color" in bsdf.inputs:
                nt_m.links.new(tex_n.outputs["Color"], bsdf.inputs["Emission Color"])
                bsdf.inputs["Emission Strength"].default_value = 1.6
        elif os.path.isfile(tex_path):
            mat = ve.make_material(f"ck_{i}", tex_path, "anbau", img_cache)
            bsdf = mat.node_tree.nodes.get("Principled BSDF")
            if bsdf:
                r_val = float(part.get("rough", 0.65))
                bsdf.inputs["Roughness"].default_value = r_val
                if "Coat Weight" in bsdf.inputs:
                    bsdf.inputs["Coat Weight"].default_value = 0.0 if r_val > 0.45 else 0.18
                bsdf.inputs["Metallic"].default_value = 0.04 if r_val > 0.50 else 0.25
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

    bpy.ops.mesh.primitive_plane_add(size=40.0, location=(c.x, c.y, 0.0))
    floor = bpy.context.active_object
    fm = bpy.data.materials.new("ProofFloor")
    fm.use_nodes = True
    fb = fm.node_tree.nodes.get("Principled BSDF")
    fb.inputs["Base Color"].default_value = (0.24, 0.26, 0.30, 1.0)
    fb.inputs["Roughness"].default_value = 0.46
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
    pt_d.energy = 26.0
    pt_d.shadow_soft_size = 0.25
    pt_d.color = (1.0, 0.98, 0.94)
    ck_light = bpy.data.objects.new("CockpitFill", pt_d)
    scene.collection.objects.link(ck_light)
    eye_app = cj["vr_eye"]
    eye_bl = Vector((eye_app[2], eye_app[0], eye_app[1]))
    ck_light.location = eye_bl + Vector((0.20, -0.18, 0.08))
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
        tp = os.path.join(tempfile.gettempdir(), f"v2169_b3_{cid}_{os.getpid()}.png")
        scene.render.filepath = tp
        bpy.ops.render.render(write_still=True)
        im = Image.open(tp).convert("RGB")
        try:
            os.remove(tp)
        except OSError:
            pass
        return im

    im_fl = shoot((c.x + span * 1.05, c.y + span * 0.96, c.z + sz.z * 0.48), (c.x, c.y, c.z - sz.z * 0.02), 50.0)
    im_rr = shoot((c.x - span * 1.05, c.y - span * 0.96, c.z + sz.z * 0.50), (c.x, c.y, c.z - sz.z * 0.02), 50.0)

    # Side preview image directly from vorschau.webp!
    prev_p = os.path.join(out_dir, "vorschau.webp")
    im_side = Image.open(prev_p).convert("RGB").resize((640, 360), Image.Resampling.LANCZOS)

    # Driver-eye VR cockpit view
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

    print(f"  [PROOF VIEWS OK] {cid} rendered on {dev}", flush=True)
    return im_fl, im_rr, im_side, im_ck, eye_app


def _assemble_proof_collage(rows_data, proof_path):
    """Assembles 4-column x N-row proof sheet (Front-3/4 | Rear-3/4 | Side Preview | VR Cockpit)."""
    n_rows = len(rows_data)
    sheet = Image.new("RGB", (640 * 4, 360 * n_rows), (14, 16, 20))
    dr = ImageDraw.Draw(sheet)
    f_lbl = _font(17)
    for ri, (cid, im_fl, im_rr, im_side, im_ck, eye_app) in enumerate(rows_data):
        y0 = ri * 360
        for ci, (im, lbl) in enumerate([
            (im_fl, f"{cid} | FRONT 3/4"),
            (im_rr, f"{cid} | REAR 3/4"),
            (im_side, f"{cid} | SIDE PREVIEW (vorschau.webp)"),
            (im_ck, f"{cid} | VR COCKPIT (eye={[round(x,2) for x in eye_app]})"),
        ]):
            x0 = ci * 640
            sheet.paste(im, (x0, y0))
            dr.rectangle([x0 + 6, y0 + 6, x0 + 6 + len(lbl) * 10 + 16, y0 + 30], fill=(10, 12, 16))
            dr.text((x0 + 12, y0 + 9), lbl, font=f_lbl, fill=(244, 248, 255))
    os.makedirs(os.path.dirname(os.path.abspath(proof_path)), exist_ok=True)
    sheet.save(proof_path, "JPEG", quality=92)
    print(f"\nSAVED PROOF COLLAGE: {proof_path} ({sheet.size[0]}x{sheet.size[1]})", flush=True)


def main():
    args = parse_args()
    keys = [k.strip() for k in args.only.split(",") if k.strip()]
    importers = {
        "boxer_919": import_boxer_919,
        "voltara_61": import_voltara_61,
    }
    stats = {}
    for cid in keys:
        if cid not in importers:
            raise SystemExit(f"Unsupported car key (bavaria_csl skipped per forensic audit): {cid}")
        stats[cid] = importers[cid](args.work)

    # Bake 3D BVH PBR ORM + Normal maps for all imported cars
    for cid in keys:
        _bake_pbr_for_car(cid)

    # Render unified studio vorschau.webp via vorschau_einheitlich.py
    fallback_wheel = ve.load_fallback_wheel()
    for cid in keys:
        cdir = os.path.join(AUTOS_DIR, cid)
        ve.render_car_all_liveries(cdir, fallback_wheel, samples=args.samples)
        vp = os.path.join(cdir, "vorschau.webp")
        vsz = os.path.getsize(vp)
        assert 4096 < vsz <= 39500, f"{cid}: vorschau.webp size {vsz} out of (4KB..39.5KB]!"
        stats[cid]["vorschau_kb"] = vsz / 1024.0
        print(f"  [VORSCHAU OK] {cid}: vorschau.webp = {vsz/1024:.1f} KB", flush=True)

    # Final stats & budgets summary
    print("\n================ FINAL BATCH 3 SUMMARY ================", flush=True)
    for cid in keys:
        cdir = os.path.join(AUTOS_DIR, cid)
        aj = json.load(open(os.path.join(cdir, "auto.json"), encoding="utf-8"))
        pj = json.load(open(os.path.join(cdir, "auto_perf.json"), encoding="utf-8"))
        cj = json.load(open(os.path.join(cdir, "cockpit.json"), encoding="utf-8"))
        ab = os.path.getsize(os.path.join(cdir, "auto.bin"))
        pb = os.path.getsize(os.path.join(cdir, "auto_perf.bin"))
        cb = os.path.getsize(os.path.join(cdir, "cockpit.bin"))
        st = stats[cid]
        print(
            f"  {cid:12s} ({aj['kennung']:10s}) | "
            f"auto={aj['indizes']//3:5d}t ({ab/1e6:.2f}MB) | "
            f"perf={pj['indizes']//3:5d}t ({pb/1024:.1f}KB k16) | "
            f"cockpit={cj['indizes']//3:5d}t ({cb/1024:.1f}KB k16) | "
            f"prev={st['vorschau_kb']:.1f}KB | "
            f"L={st['len']:.3f}m W={st['wid']:.3f}m H={st['hei']:.3f}m WB={st['wb']:.3f}m | "
            f"runout={st['vorn_runout_mm']:.2f}/{st['hinten_runout_mm']:.2f}mm | "
            f"wischer={'YES' if 'wischer' in aj else 'NO'}",
            flush=True,
        )

    if not args.skip_render:
        proof_keys = [k.strip() for k in args.proof_cars.split(",") if k.strip()]
        rows = []
        for cid in proof_keys:
            im_fl, im_rr, im_side, im_ck, eye_app = _render_car_views(cid, samples=args.samples)
            rows.append((cid, im_fl, im_rr, im_side, im_ck, eye_app))
        _assemble_proof_collage(rows, args.proof)

    print("IMPORT_V2169_B3_DONE", flush=True)


if __name__ == "__main__":
    main()
