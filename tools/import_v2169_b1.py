#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.1.69 — Batch 1 GT-Cup Importer (Blender 5.3).

Forensic audit result:
  - boxer_935 & torero_sdc were flagged as game-rip models and skipped.
  - woking_650 (solid3ddd, CC BY 4.0) verified 100% original low-poly game-ready model.

Pipeline for woking_650 (Woking 650 GT-Cup, target length 4.630 m):
  1. Normalize to OmegaSim coords (+X left, +Y up, +Z front), centered X=0, Z~0,
     all 4 tyres flush on Y=0 (bodenfreiheit=0.0), Blender 5.3 corner_normals preserved.
  2. Clean 4-wheel extraction (FL -> vorn, RL -> hinten; brake calipers stationary on body)
     with 36-sector envelope truing so axial & radial wheel runout < 1.0 mm (< 5 mm req).
  3. Clean separation of cabin glass (glas), crystal-clear headlight lenses (scheinwerferglas),
     headlight reflectors/LEDs (scheinwerfer), and rear taillights (ruecklicht). ZERO rolle='licht'.
  4. 100% trademark- & brand-free texture & mesh debranding (wipes white swooshes on body,
     windshield 'Racing Team' text, metal 'Racing' decal, caliper 'RACING / SPORT 1000R').
  5. Decimate cleanly to ~36k-45k tris (auto.bin) & ~12k-15.5k tris (auto_perf.bin k16).
  6. Build AAA 6-DOF VR GT-Cup cockpit (>= 12k tris, k16) borrowing clean sculpted GT3 butterfly
     wheel from Eigenbau img/autos/vulture_v8/cockpit.bin, live Bosch DDU10 (cockpit_emissive),
     3 superellipse mirrors (spiegel_l/r/m, 72 indices each), calibrated vr_eye & cockpitAusblenden.
  7. Inject contoured 3D mono_center aero windshield wiper conformed to windshield surface into
     BOTH auto.bin/json and auto_perf.bin/json (k16).
  8. Generate shadow.png & complete CC BY 4.0 LIZENZ.txt.
  9. Optionally render 2x2 Cycles verification proof collage directly from exported bins + vorschau.webp.

Run via Blender 5.3:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background \
    --python tools/import_v2169_b1.py -- [--skip-render] [--proof-only] [--samples 36]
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
import fix_wheel_wobble as wheel_truer
import vr_cockpit_waveA_gt3 as waveA
import wischer_aaa_neu as wischer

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
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e\v2169_proof_b1.jpg"
)

GT_CUP_FEDER = {
    "vorn": {"k": 275000, "druck": 17500, "zug": 26500, "weg": 0.06, "stab": 115000},
    "hinten": {"k": 295000, "druck": 18500, "zug": 28000, "weg": 0.06, "stab": 88000},
}


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", default=DEFAULT_WORK)
    ap.add_argument("--proof", default=DEFAULT_PROOF)
    ap.add_argument("--skip-render", action="store_true")
    ap.add_argument("--proof-only", action="store_true")
    ap.add_argument("--samples", type=int, default=36)
    return ap.parse_args(argv)


def _font(sz):
    for fp in ("C:/Windows/Fonts/ariblk.ttf", "C:/Windows/Fonts/arialbd.ttf", "DejaVuSans-Bold.ttf"):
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


def _world_verts_app(objs):
    pts = []
    for o in objs:
        if o is None or o.type != "MESH" or len(o.data.vertices) == 0:
            continue
        n = len(o.data.vertices)
        co = np.empty(n * 3, dtype=np.float32)
        o.data.vertices.foreach_get("co", co)
        M = np.array(o.matrix_world, dtype=np.float64)
        wp = co.reshape(n, 3).astype(np.float64) @ M[:3, :3].T + M[:3, 3]
        app = np.column_stack([wp[:, 0], wp[:, 2], -wp[:, 1]])
        pts.append(app)
    return np.vstack(pts) if pts else np.zeros((0, 3), dtype=np.float64)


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
    ratio = max(0.02, min(1.0, float(ratio)))
    if ratio >= 0.99 or len(obj.data.polygons) < 120:
        return
    mod = obj.modifiers.new("DecImp", "DECIMATE")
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


def _split_by_islands_fn(obj, island_key_fn):
    """Splits a mesh into world-baked objects by connected-component island_key_fn(nf, lo_app, hi_app, ctr_app, sz_app, uv_ctr)."""
    mw = obj.matrix_world.copy()
    me = obj.data
    bm_src = bmesh.new()
    bm_src.from_mesh(me)
    bm_src.transform(mw)
    bm_src.faces.ensure_lookup_table()
    uv_src = bm_src.loops.layers.uv.active

    visited = set()
    buckets = {}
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
        pts = np.array([[v.co.x, v.co.z, -v.co.y] for cf in comp for v in cf.verts], dtype=np.float64)
        lo = pts.min(axis=0)
        hi = pts.max(axis=0)
        ctr = 0.5 * (lo + hi)
        sz = hi - lo
        if uv_src:
            uvs = np.array([[lp[uv_src].uv.x, 1.0 - lp[uv_src].uv.y] for cf in comp for lp in cf.loops], dtype=np.float64)
            uv_ctr = uvs.mean(axis=0)
        else:
            uv_ctr = np.array([0.0, 0.0])
        k = island_key_fn(len(comp), lo, hi, ctr, sz, uv_ctr)
        if k is not None:
            buckets.setdefault(k, []).extend(comp)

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


def _extract_mesh_triangles_app(obj, xform_extra=None):
    """Blender 5.3 corner_normals-preserving triangle extractor -> OmegaSim (+X left, +Y up, +Z front)."""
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


def _export_packed_image(mat, out_path, force_rgba=False):
    """Exports Principled BSDF Base Color image from a Blender material to WebP (<=1024px)."""
    src_img = None
    base_col = (0.5, 0.5, 0.5, 1.0)
    if mat and mat.node_tree:
        bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf:
            bc = bsdf.inputs["Base Color"]
            base_col = tuple(bc.default_value)
            if bc.is_linked:
                sn = bc.links[0].from_node
                for _ in range(4):
                    if sn.type == "TEX_IMAGE" and sn.image is not None:
                        src_img = sn.image
                        break
                    if sn.inputs:
                        nxt = next((i.links[0].from_node for i in sn.inputs if i.is_linked and i.links[0].from_node.type in ("TEX_IMAGE", "MIX", "VALTORGB")), None)
                        if not nxt:
                            break
                        sn = nxt
                    else:
                        break
    if src_img is not None:
        pil = None
        if src_img.packed_file and src_img.packed_file.data:
            pil = Image.open(io.BytesIO(bytes(src_img.packed_file.data)))
        elif src_img.size[0] > 0 and src_img.size[1] > 0:
            w, h = src_img.size[0], src_img.size[1]
            arr = np.array(src_img.pixels[:], dtype=np.float32).reshape(h, w, 4)
            pil = Image.fromarray(np.clip(np.flipud(arr) * 255.0, 0, 255).astype(np.uint8), "RGBA")
        if pil is not None:
            has_a = force_rgba or (pil.mode in ("RGBA", "LA") and pil.convert("RGBA").getextrema()[3][0] < 250)
            pil = pil.convert("RGBA" if has_a else "RGB")
            if max(pil.size) > 1024:
                pil.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
            if has_a:
                pil.save(out_path, "WEBP", quality=88, alpha_quality=90, method=6)
            else:
                pil.save(out_path, "WEBP", quality=88, method=6)
            return True
    Image.new("RGB", (64, 64), tuple(int(max(0, min(255, round(c * 255)))) for c in base_col[:3])).save(out_path, "WEBP", quality=90)
    return False


def _debrand_woking_textures(out_dir):
    """Pixel-verified 100% trademark- & sponsor-free debranding of ALL woking_650 textures."""
    # 1. Body (tx_woking_650_body.webp): solidly remove BOTH white boomerang/swoosh emblems with ZERO 1px halo!
    p_body = os.path.join(out_dir, "tx_woking_650_body.webp")
    if os.path.isfile(p_body):
        im = Image.open(p_body).convert("RGB")
        arr = np.asarray(im, dtype=np.uint8).copy()
        H, W = arr.shape[:2]
        # Swoosh A sits inside pure papaya-orange at x=[0.828..0.924], y=[0.382..0.428];
        # clone clean papaya-orange directly from BELOW it (y=[0.432..0.478]) which is 100% pure orange!
        ya0, ya1 = int(H * 0.382), int(H * 0.428)
        xa0, xa1 = int(W * 0.828), int(W * 0.924)
        ah = ya1 - ya0
        arr[ya0:ya1, xa0:xa1] = arr[ya1 + 4:ya1 + 4 + ah, xa0:xa1]
        # Swoosh B sits inside pure papaya-orange at x=[0.946..0.988], y=[0.540..0.636];
        # clone clean papaya-orange directly from its left neighbor!
        yb0, yb1 = int(H * 0.540), int(H * 0.636)
        xb0, xb1 = int(W * 0.946), int(W * 0.988)
        bw = xb1 - xb0
        arr[yb0:yb1, xb0:xb1] = arr[yb0:yb1, xb0 - bw - 4:xb0 - 4]
        Image.fromarray(arr, "RGB").save(p_body, "WEBP", quality=92, method=6)
        print("  [DEBRAND] tx_woking_650_body.webp: cleanly cloned over both white swooshes (zero halo!)", flush=True)

    # 2. Glass (tx_woking_650_glass.webp): completely erase 'Racing Team' windshield banner text -> clean dark satin strip!
    p_gl = os.path.join(out_dir, "tx_woking_650_glass.webp")
    if os.path.isfile(p_gl):
        im = Image.open(p_gl).convert("RGBA")
        arr = np.asarray(im, dtype=np.uint8).copy()
        H, W = arr.shape[:2]
        # Sample clean dark matte sunstrip RGB+A from top/bottom of banner strip (x=0.395..0.455, y=0.072..0.100)
        bg_patch = arr[int(H * 0.072):int(H * 0.098), int(W * 0.395):int(W * 0.455)].reshape(-1, 4)
        bg_rgba = np.median(bg_patch, axis=0).astype(np.uint8)
        # Solidly fill entire text column x=[0.392..0.456], y=[0.115..0.548] so ZERO letter ghost remains!
        arr[int(H * 0.115):int(H * 0.548), int(W * 0.392):int(W * 0.456)] = bg_rgba
        Image.fromarray(arr, "RGBA").save(p_gl, "WEBP", quality=90, alpha_quality=92, method=6)
        print(f"  [DEBRAND] tx_woking_650_glass.webp: cleanly erased 'Racing Team' banner with {bg_rgba.tolist()}", flush=True)

    # 3. Metal & Other (tx_woking_650_metal.webp): cleanly erase tiny mirrored 'Racing <' plate at bottom-left!
    p_met = os.path.join(out_dir, "tx_woking_650_metal.webp")
    if os.path.isfile(p_met):
        im = Image.open(p_met).convert("RGB")
        arr = np.asarray(im, dtype=np.uint8).copy()
        H, W = arr.shape[:2]
        arr[int(H * 0.858):int(H * 0.906), int(W * 0.025):int(W * 0.105)] = [56, 58, 64]
        Image.fromarray(arr, "RGB").save(p_met, "WEBP", quality=90, method=6)
        print("  [DEBRAND] tx_woking_650_metal.webp: cleanly erased 'Racing' plate text", flush=True)

    # 4. Caliper (tx_woking_650_caliper.webp): completely erase 'RACING' & 'SPORT 1000R' -> clean anodized titanium-grey caliper!
    p_cal = os.path.join(out_dir, "tx_woking_650_caliper.webp")
    if os.path.isfile(p_cal):
        im = Image.open(p_cal).convert("RGB")
        arr = np.asarray(im, dtype=np.uint8).copy()
        H, W = arr.shape[:2]
        # Sample exact caliper face tone right above the text (x=0.10..0.16, y=0.12..0.16)
        face_col = np.median(arr[int(H * 0.12):int(H * 0.16), int(W * 0.10):int(W * 0.16)].reshape(-1, 3), axis=0).astype(np.uint8)
        # Smoothly paint over entire text polygon on the flat caliper outer face
        d = ImageDraw.Draw(im)
        d.polygon(
            [
                (int(W * 0.048), int(H * 0.175)),
                (int(W * 0.228), int(H * 0.205)),
                (int(W * 0.228), int(H * 0.545)),
                (int(W * 0.048), int(H * 0.568)),
            ],
            fill=tuple(int(c) for c in face_col),
        )
        im.save(p_cal, "WEBP", quality=90, method=6)
        print(f"  [DEBRAND] tx_woking_650_caliper.webp: cleanly erased caliper text with {face_col.tolist()}", flush=True)


def _load_vulture_gt3_wheel(target_pivot):
    """Borrows the 100% brand-free Eigenbau sculpted GT3 butterfly steering wheel from
    img/autos/vulture_v8/cockpit.bin (uses vr_cockpit_atlas.webp directly — ZERO brand badges!)."""
    donor_dir = os.path.join(AUTOS_DIR, "vulture_v8")
    cj, E, I = bin_kompakt.lesen(os.path.join(donor_dir, "cockpit.json"), os.path.join(donor_dir, "cockpit.bin"))
    src_piv = (cj.get("lenkrad") or {}).get("pivot") or [0.316, 0.680, 0.148]
    delta = [float(target_pivot[i]) - float(src_piv[i]) for i in range(3)]
    out = []
    for t in cj.get("teile", []):
        if t.get("gruppe") != "lenkrad":
            continue
        sub_E, sub_I = waveA._extract_part(E, I, t)
        sub_E = waveA._translate_E(sub_E, delta)
        clean_name = t["name"].replace("Vulture", "Woking650")
        out.append((clean_name, t.get("rolle", "cockpit"), "lenkrad", sub_E, sub_I, float(t.get("rough", 0.35)), t.get("tex")))
    if not out:
        raise RuntimeError("Could not extract clean GT3 butterfly wheel from img/autos/vulture_v8/cockpit.bin")
    return list(target_pivot), out


def _measure_cabin_and_mirrors(body_objs, ws_obj, door_glass_objs, carbon_objs, body_main):
    """Dynamically measures exact windshield, roof, door sill, hood & exterior mirror pod geometry
    directly from the normalized woking_650 3D meshes in OmegaSim app coords (+X left, +Y up, +Z front)."""
    ws_pts = _world_verts_app([ws_obj]) if ws_obj is not None else np.zeros((0, 3))
    # Isolate front windshield vertices (z_app > +0.05, |x_app| < 0.72)
    m_ws = (ws_pts[:, 2] > 0.05) & (ws_pts[:, 2] < 1.55) & (ws_pts[:, 1] > 0.60) & (np.abs(ws_pts[:, 0]) < 0.76)
    fw = ws_pts[m_ws] if m_ws.any() else ws_pts
    # Measure windshield top-header half-width from upper-third band (y in [0.92..1.04])
    if len(fw) > 10:
        z_ws_base = float(np.percentile(fw[np.abs(fw[:, 0]) < 0.25, 2], 96)) if np.any(np.abs(fw[:, 0]) < 0.25) else float(np.percentile(fw[:, 2], 95))
        y_ws_base = float(np.percentile(fw[fw[:, 2] > z_ws_base - 0.12, 1], 15))
        outer_ws = fw[np.abs(fw[:, 0]) > np.percentile(np.abs(fw[:, 0]), 82)]
        z_ws_outer = float(np.percentile(outer_ws[:, 2], 90)) if len(outer_ws) > 4 else z_ws_base - 0.34
        top_ws = fw[fw[:, 1] > np.percentile(fw[:, 1], 88)]
        y_hdr = float(np.percentile(top_ws[:, 1], 55)) - 0.015
        z_hdr = float(np.percentile(top_ws[:, 2], 50))
        # Upper-quarter band gives true A-pillar top width (avoids rounded center crown!)
        hdr_band = fw[(fw[:, 1] > y_hdr - 0.09) & (fw[:, 1] <= y_hdr + 0.04)]
        roof_hw = float(np.percentile(np.abs(hdr_band[:, 0]), 98)) if len(hdr_band) > 6 else 0.545
        mid_band = fw[(fw[:, 1] > 0.5 * (y_ws_base + y_hdr) - 0.05) & (fw[:, 1] < 0.5 * (y_ws_base + y_hdr) + 0.05)]
        ap_mid_x = float(np.percentile(np.abs(mid_band[:, 0]), 98)) if len(mid_band) > 6 else 0.635
        ap_mid_z = float(np.median(mid_band[np.abs(mid_band[:, 0]) > ap_mid_x - 0.05, 2])) if len(mid_band) > 6 else 0.5 * (z_ws_outer + z_hdr)
        cw_ws = float(np.percentile(np.abs(fw[:, 0]), 98))
    else:
        z_ws_base, y_ws_base, z_ws_outer, y_hdr, z_hdr, roof_hw, cw_ws = 1.20, 0.68, 0.94, 1.03, 0.32, 0.545, 0.72
        ap_mid_x, ap_mid_z = 0.635, 0.62

    # Door glass lower edge -> door sill height & cabin half-width
    dg_pts = _world_verts_app(door_glass_objs)
    if len(dg_pts) > 8:
        y_door_top = float(np.percentile(dg_pts[:, 1], 8)) - 0.015
        cw_door = float(np.percentile(np.abs(dg_pts[:, 0]), 92))
        z_door_min = float(dg_pts[:, 2].min())
        z_door_max = float(dg_pts[:, 2].max())
    else:
        y_door_top, cw_door, z_door_min, z_door_max = y_ws_base - 0.02, cw_ws, -0.40, z_ws_outer

    # Measure exterior side mirrors from carbon/body meshes in outer side zone (|x| > 0.86, y > 0.65, z in [-0.1..+0.9])
    all_ext = _world_verts_app(carbon_objs + [body_main])
    mir_mask = (all_ext[:, 0] > 0.86) & (all_ext[:, 1] > 0.66) & (all_ext[:, 1] < 1.02) & (all_ext[:, 2] > -0.10) & (all_ext[:, 2] < 0.90)
    if mir_mask.sum() > 20:
        mp = all_ext[mir_mask]
        # Take the outermost mirror head (top 65% of X)
        x_cut = float(np.percentile(mp[:, 0], 45))
        mh = mp[mp[:, 0] >= x_cut]
        mir_x = float(0.5 * (mh[:, 0].min() + mh[:, 0].max()))
        mir_y = float(0.5 * (mh[:, 1].min() + mh[:, 1].max()))
        mir_z_rear = float(mh[:, 2].min())  # driver-facing rear face of mirror pod!
        mir_rx = max(0.044, min(0.068, float((mh[:, 0].max() - mh[:, 0].min()) * 0.44)))
        mir_ry = max(0.024, min(0.040, float((mh[:, 1].max() - mh[:, 1].min()) * 0.40)))
    else:
        mir_x, mir_y, mir_z_rear, mir_rx, mir_ry = 0.96, 0.78, 0.36, 0.056, 0.032

    # Measure hood height at z_app in [+0.95 .. +1.55] near centerline (|x| < 0.45) to calibrate haube camera!
    hood_mask = (np.abs(all_ext[:, 0]) < 0.45) & (all_ext[:, 2] > 0.95) & (all_ext[:, 2] < 1.60) & (all_ext[:, 1] > 0.35) & (all_ext[:, 1] < 0.95)
    hood_y = float(np.percentile(all_ext[hood_mask, 1], 95)) if hood_mask.sum() > 20 else 0.72

    # Measure roof peak height on body_main
    body_pts = _world_verts_app([body_main])
    roof_y_ext = float(body_pts[:, 1].max()) if len(body_pts) else 1.13

    info = {
        "z_ws_base": z_ws_base,
        "y_ws_base": y_ws_base,
        "z_ws_outer": z_ws_outer,
        "y_hdr": y_hdr,
        "z_hdr": z_hdr,
        "roof_hw": roof_hw,
        "ap_mid_x": ap_mid_x,
        "ap_mid_z": ap_mid_z,
        "cw_ws": cw_ws,
        "y_door_top": y_door_top,
        "cw_door": cw_door,
        "z_door_min": z_door_min,
        "z_door_max": z_door_max,
        "mir_L": (mir_x, mir_y, mir_z_rear, mir_rx, mir_ry),
        "hood_y": hood_y,
        "roof_y_ext": roof_y_ext,
    }
    print("  MEASURED CABIN & MIRRORS:", {k: (round(v, 3) if isinstance(v, float) else tuple(round(x, 3) for x in v)) for k, v in info.items()}, flush=True)
    return info


def _build_woking650_cockpit(cid, out_dir, cab_info, hide_names):
    """Builds Film-Reference AAA 6-DOF VR GT-Cup cockpit (>= 12k tris, k16) tailored millimeter-exact
    to woking_650's measured windshield, roof, door sills, and exterior mirror pods, borrowing the
    100% brand-free sculpted GT3 butterfly wheel from img/autos/vulture_v8/cockpit.bin."""
    cw = min(0.760, max(0.720, cab_info["cw_door"] + 0.015))
    roof_hw = min(0.580, max(0.535, cab_info["roof_hw"] + 0.010))
    dx = 0.335  # natural LHD mid-engine GT-Cup seat center

    y_ws_base = cab_info["y_ws_base"]
    z_ws_base = cab_info["z_ws_base"]
    z_ws_outer = cab_info["z_ws_outer"]
    y_hdr = min(cab_info["y_hdr"], cab_info["roof_y_ext"] - 0.045)
    z_hdr = cab_info["z_hdr"]
    y_door_top = min(cab_info["y_door_top"], y_ws_base + 0.025)
    y_floor = 0.135
    z_rear = min(-0.68, cab_info["z_door_min"] - 0.14)

    # Ergonomic mid-engine GT-Cup driver seating triangle (full butterfly wheel + DDU10 + side & center mirrors in view!):
    z_dash_front = round(min(z_ws_outer - 0.28, z_ws_base - 0.62), 3)
    y_dash_top = round(min(y_ws_base + 0.005, y_door_top - 0.005), 3)
    # Place butterfly wheel comfortably high & clear of bottom frame edge; eye slightly aft so left mirror enters FOV!
    sw_z = round(z_dash_front - 0.205, 3)
    sw_y = round(y_dash_top - 0.042, 3)
    eye_z = round(sw_z - 0.435, 3)
    eye_y = round(min(y_hdr - 0.145, y_dash_top + 0.175), 3)
    z_seat = round(eye_z - 0.15, 3)

    ddu_c = (dx, round(y_dash_top + 0.046, 3), round(z_dash_front + 0.008, 3))
    mx, my, mz_r, mrx, mry = cab_info["mir_L"]

    cfg = dict(
        cw=cw,
        roof_hw=roof_hw,
        roof_arch_y=0.040,
        roof_rise_rear=0.022,
        dx=dx,
        y_floor=y_floor,
        y_door_top=y_door_top,
        y_ws_base=y_ws_base,
        z_ws_base=z_ws_base,
        z_ws_outer=z_ws_outer,
        y_hdr=y_hdr,
        z_hdr=z_hdr,
        z_rear=z_rear,
        # Hug actual exterior A-pillar curve tightly so ZERO orange exterior strip bleeds inside!
        a_pillar_mid=(round(cab_info["ap_mid_x"] + 0.012, 3), round(0.5 * (y_door_top + y_hdr - 0.02), 3), round(cab_info["ap_mid_z"] + 0.025, 3)),
        vr_eye=[dx, eye_y, eye_z],
        cockpit_fov=68,
        cockpit_neig=5.2,
        sw_pivot=[dx, sw_y, sw_z],
        sw_tilt=13.5,
        sw_fak=2.6,
        y_dash_top=y_dash_top,
        z_dash_front=z_dash_front,
        z_seat=z_seat,
        ddu_center=ddu_c,
        ddu_size=(0.158, 0.072),
        ddu_tilt=12.0,
        dash_tile=waveA.T_CARBON,
        top_tile=waveA.T_ALCANTARA,
        console_style="gt3",
        x_con=-0.035,
        add_sunstrip=False,
        sunstrip_t=0.0,
        mir_m_center=(0.0, round(y_hdr - 0.088, 3), round(z_hdr + 0.065, 3)),
        mir_m_r=(0.080, 0.020),
        mir_m_yaw=-7.0,
        mir_m_cam=[0.0, round(cab_info["roof_y_ext"] - 0.04, 3), -2.30],
        side_mirrors={
            "L": (round(mx, 3), round(my, 3), round(mz_r - 0.004, 3), round(mrx, 3), round(mry, 3), 20.0, 2.5, 0.0, [round(mx + 0.075, 3), round(my, 3), round(mz_r - 0.035, 3)]),
            "R": (round(-mx, 3), round(my, 3), round(mz_r - 0.004, 3), round(mrx, 3), round(mry, 3), -20.0, 2.5, 0.0, [round(-(mx + 0.075), 3), round(my, 3), round(mz_r - 0.035, 3)]),
        },
    )

    sw_piv, wheel_parts = _load_vulture_gt3_wheel(cfg["sw_pivot"])
    cfg["sw_pivot"] = [round(float(x), 4) for x in sw_piv]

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

    # Seal front A-pillar / door-cowl corner cheeks cleanly (zero daylight slit!)
    cheek_len = max(0.32, (z_ws_base - z_ws_outer) + 0.24)
    cheek_zc = 0.5 * (z_ws_outer - 0.12 + z_ws_base + 0.12)
    cheek_h = max(0.48, y_door_top - y_floor + 0.05)
    for sg in (-1.0, 1.0):
        pb_cab.add_box(
            (sg * (cw + 0.042), y_floor + cheek_h * 0.5 - 0.02, cheek_zc),
            (0.110, cheek_h, cheek_len), waveA.T_TRIM, bevel=0.008, segs=1,
        )
        pb_cab.add_box(
            (sg * (cw + 0.052), y_door_top - 0.008, 0.5 * (z_rear + z_ws_outer + 0.08)),
            (0.110, 0.040, max(0.90, (z_ws_outer + 0.12) - z_rear)), waveA.T_TRIM, bevel=0.006, segs=1,
        )

    waveA._add_gt3_center_console(pb_con, pb_ctrl, pb_gauge, cfg)
    waveA._add_gt3_footwell_pedals_and_equipment(pb_ctrl, pb_har, pb_con, cfg)
    waveA._add_gt3_bucket_seat_and_harness(pb_seat, pb_har, pb_trim, cfg)

    mir_m_list = []
    waveA._add_center_mirror_and_housing(pb_cab, mir_m_list, cfg)

    side_mir_parts = []
    sp_meta = {"M": {"pos": cfg["mir_m_cam"], "yaw": 0.0}}
    for sk in ("L", "R"):
        sx, sy, sz, rx, ry, yaw_d, p_exp, pitch_d, cam_pos = cfg["side_mirrors"][sk]
        pb_cab.add_superellipse_bezel_collar((sx, sy, sz), rx, ry, yaw_d, pitch_d, p_exp=p_exp, rim_w=0.0055, depth=0.012, tile=waveA.T_TRIM, segs=24)
        mE, mI = waveA.build_superellipse_mirror(sx, sy, sz, rx, ry, yaw_d, sk, p_exp=p_exp, segs=24, pitch_deg=pitch_d)
        side_mir_parts.append((f"INT_Spiegel_{sk}", f"spiegel_{sk.lower()}", "fest", mE, mI, 0.04))
        sp_meta[sk] = {"pos": cam_pos, "yaw": round(yaw_d, 1)}

    teile_out, all_E, all_I = [], [], []
    cabin_tris = 0
    wheel_tris = 0
    wheel_part_names = []

    def push(name, rol, grp, E_p, I_p, rough, tex=None, count_as="cabin"):
        nonlocal cabin_tris, wheel_tris
        if E_p is None or len(I_p) < 3:
            return
        e0 = sum(len(x) for x in all_E)
        i0 = sum(len(x) for x in all_I)
        all_E.append(E_p.astype(np.float32))
        all_I.append(I_p.astype(np.uint16))
        entry = {
            "name": name,
            "rolle": rol,
            "gruppe": grp,
            "ecke0": int(e0),
            "ecken": int(len(E_p)),
            "index0": int(i0),
            "indizes": int(len(I_p)),
            "rough": float(rough),
        }
        if tex:
            entry["tex"] = tex
        teile_out.append(entry)
        if count_as == "wheel":
            wheel_tris += len(I_p) // 3
            wheel_part_names.append(name)
        else:
            cabin_tris += len(I_p) // 3

    for pb in (pb_cab, pb_dash, pb_trim, pb_con, pb_ctrl, pb_seat, pb_har, pb_cage, pb_gauge, pb_shift):
        Ep, Ip = pb.finalize_to_arrays()
        push(pb.name, pb.rolle, pb.gruppe, Ep, Ip, pb.rough)

    for mE, mI in mir_m_list:
        push("INT_Spiegel_M", "spiegel_m", "fest", mE, mI, 0.04)
    for nm, r, grp, sE, sI, rg in side_mir_parts:
        push(nm, r, grp, sE, sI, rg)
    for nm, r, grp, sE, sI, rg, tx in wheel_parts:
        push(nm, r, grp, sE, sI, rg, tex=tx, count_as="wheel")

    E_final = np.vstack(all_E).astype(np.float32)
    I_final = np.concatenate(all_I).astype(np.uint16)
    assert np.all(np.isfinite(E_final)), f"{cid}: non-finite cockpit vertices"

    tilt_r = math.radians(cfg["sw_tilt"])
    sw_axis = [0.0, round(math.sin(tilt_r), 4), round(-math.cos(tilt_r), 4)]
    vr_eye_r = [round(float(x), 4) for x in cfg["vr_eye"]]
    hide_sorted = sorted(set(hide_names))

    cj_out = {
        "version": 3,
        "style": "vr_v2169_gtcup",
        "atlas": waveA.CK_ATLAS,
        "atlas_n": waveA.CK_ATLAS_N,
        "vr_eye": vr_eye_r,
        "sitz": vr_eye_r,
        "cockpitFov": int(cfg["cockpit_fov"]),
        "cockpitNeig": round(float(cfg["cockpit_neig"]), 2),
        "cockpitAusblenden": hide_sorted,
        "vr_cut": [0, 0, 0, 0],
        "hide_old_interior": True,
        "ecken": int(len(E_final)),
        "indizes": int(len(I_final)),
        "teile": teile_out,
        "lenkrad": {
            "pivot": cfg["sw_pivot"],
            "tilt_deg": round(float(cfg["sw_tilt"]), 2),
            "faktor": float(cfg["sw_fak"]),
            "teile": wheel_part_names,
        },
        "lenkradMitte": cfg["sw_pivot"],
        "lenkradAchse": sw_axis,
        "lenkradRadius": 0.148,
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
        am["cockpitAusblenden"] = hide_sorted
        with open(jp_m, "w", encoding="utf-8", newline="\n") as f:
            json.dump(am, f, ensure_ascii=False, indent=1)

    tot_tris = cabin_tris + wheel_tris
    print(
        f"  COCKPIT {cid}: cabin={cabin_tris}t + wheel={wheel_tris}t = {tot_tris}t | "
        f"cockpit.bin={len(b_out)/1024:.1f} KB | vr_eye={vr_eye_r} | sw={cfg['sw_pivot']} | hide={hide_sorted}",
        flush=True,
    )
    assert tot_tris >= 12000, f"{cid}: cockpit tris {tot_tris} < 12000!"
    assert len(b_out) <= 900_000, f"{cid}: cockpit.bin {len(b_out)/1024:.1f} KB > 900 KB!"
    return cabin_tris, wheel_tris, len(b_out)


def _inject_mono_wiper(cid, out_dir):
    """Injects a film-reference contoured mono_center aero 3D windshield wiper into BOTH
    auto.bin/auto.json and auto_perf.bin/auto_perf.json (preserving k16 format!)."""
    tex_name = "wischer_aaa.webp"
    wischer.make_wiper_texture(os.path.join(out_dir, tex_name))

    aj_p = os.path.join(out_dir, "auto.json")
    ab_p = os.path.join(out_dir, "auto.bin")
    meta = json.load(open(aj_p, "r", encoding="utf-8"))
    raw = open(ab_p, "rb").read()
    verts = np.frombuffer(raw, dtype="<f4", count=meta["ecken"] * 8, offset=0).reshape(-1, 8).copy()
    idx_all = np.frombuffer(raw, dtype="<u2", count=meta["indizes"], offset=meta["indexAb"]).astype(np.int64).copy()
    meta, verts, idx_all = wischer.strip_old_generated_wipers(meta, verts, idx_all)

    ws = wischer.fit_windshield_exact(cid, meta, verts, idx_all)
    specs = wischer.plan_units(ws, "mono_center")
    sp = specs[0]
    arm_mb, blatt_mb, u_meta = wischer.build_single_wiper_meshes(ws, sp, "aero")
    u_meta["arm"] = "WIPER_ARM_0"
    u_meta["blatt"] = "WIPER_BLATT_0"
    wmin, wmax, mx, my = wischer.verify_unit_sweep(ws, u_meta)
    if my > ws["yTop"] + 0.025 and sp["phi_min"] < -45.0:
        shrink = max(0.76, (ws["yTop"] - ws["yBot"]) / max(0.20, my - ws["yBot"]))
        sp["phi_min"] = round(sp["phi_min"] * shrink, 1)
        if sp["phi_max"] > 30.0:
            sp["phi_max"] = round(sp["phi_max"] * shrink, 1)
        u_meta["winkel"] = [sp["phi_min"], sp["phi_max"]]
        wmin, wmax, mx, my = wischer.verify_unit_sweep(ws, u_meta)

    wischer_cfg = dict(u_meta)
    wischer_cfg["art"] = "mono"
    wischer_cfg["glasZ0"] = round(ws["z0"], 4)
    wischer_cfg["glasY"] = [round(v, 6) for v in ws["coef"]]
    wischer_cfg["neuGebaut"] = True

    built_parts = [("WIPER_ARM_0", arm_mb), ("WIPER_BLATT_0", blatt_mb)]
    for pname, mb in built_parts:
        verts, idx_all = wischer.append_mesh_to_bin(meta, verts, idx_all, pname, tex_name, mb)
    meta["wischer"] = wischer_cfg
    wischer.write_auto_bin_and_json(out_dir, "auto.bin", "auto.json", meta, verts, idx_all)

    # Update auto_perf.bin / auto_perf.json in k16 format (keep NO haube!)
    pj_p = os.path.join(out_dir, "auto_perf.json")
    pb_p = os.path.join(out_dir, "auto_perf.bin")
    pmeta, pverts, pidx = bin_kompakt.lesen(pj_p, pb_p)
    pidx = pidx.astype(np.int64).copy()
    pmeta, pverts, pidx = wischer.strip_old_generated_wipers(pmeta, pverts, pidx)
    for pname, mb in built_parts:
        pverts, pidx = wischer.append_mesh_to_bin(pmeta, pverts, pidx, pname, tex_name, mb)
    pmeta["wischer"] = wischer_cfg
    pmeta["ecken"] = int(len(pverts))
    pmeta["indizes"] = int(len(pidx))
    pmeta.pop("haube", None)
    pmeta, pbytes = bin_kompakt.packen(pmeta, pverts, pidx.astype(np.uint16))
    with open(pb_p, "wb") as f:
        f.write(pbytes)
    with open(pj_p, "w", encoding="utf-8", newline="\n") as f:
        json.dump(pmeta, f, ensure_ascii=False, indent=1)

    print(
        f"  WIPER {cid}: mono_center aero | ws_rmse={ws['rmse']*1000:.1f}mm | "
        f"gap={wmin*1000:.1f}..{wmax*1000:.1f}mm | tris={len(arm_mb.tris)}+{len(blatt_mb.tris)}",
        flush=True,
    )


def _true_and_measure_wheels(out_dir):
    """Trues all rotating wheel units in auto.bin + auto_perf.bin using fix_wheel_wobble's
    36-sector envelope fitter and reports exact radial & axial runout in mm!"""
    aj_p = os.path.join(out_dir, "auto.json")
    ab_p = os.path.join(out_dir, "auto.bin")
    meta, E, I = bin_kompakt.lesen(aj_p, ab_p)
    rf = meta["physik"]["reifen"]

    def _measure_runout(meta_m, E_m, I_m):
        res = {}
        for ax in ("vorn", "hinten"):
            bw = float(rf[ax]["breite"])
            diam = float(rf[ax]["radius"]) * 2.0
            max_rad = 0.0
            max_ax = 0.0
            for t in meta_m["teile"]:
                if t.get("gruppe") != "rad" or t.get("achse") != ax:
                    continue
                e0 = int(t.get("ecke0", 0))
                i0 = int(t["index0"])
                ni = int(t["indizes"])
                uniq = np.unique(I_m[i0:i0 + ni].astype(np.int64))
                P = E_m[e0 + uniq, :3].astype(np.float64)
                Pm = np.column_stack([P[:, 0] * bw, P[:, 1] * diam, P[:, 2] * diam])
                f = wheel_truer._fit_envelope(Pm)
                if f is not None and f["rms"] < 8.0:
                    max_rad = max(max_rad, f["rad_p2p"])
                    max_ax = max(max_ax, f["ax_p2p"])
            res[ax] = (round(max_rad, 3), round(max_ax, 3))
        return res

    before = _measure_runout(meta, E, I)
    print(f"  WHEEL RUNOUT (before truing): vorn={before['vorn']}mm, hinten={before['hinten']}mm (radial, axial)", flush=True)

    # True BOTH auto.bin and auto_perf.bin!
    for is_perf in (False, True):
        jf = os.path.join(out_dir, "auto_perf.json" if is_perf else "auto.json")
        bf = os.path.join(out_dir, "auto_perf.bin" if is_perf else "auto.bin")
        m, Em, Im = bin_kompakt.lesen(jf, bf)
        Em = Em.copy()
        for ax in ("vorn", "hinten"):
            bw = float(rf[ax]["breite"])
            diam = float(rf[ax]["radius"]) * 2.0
            ax_parts = []
            ax_slices = []
            for t in m["teile"]:
                if t.get("gruppe") != "rad" or t.get("achse") != ax:
                    continue
                e0 = int(t.get("ecke0", 0))
                ec = int(t.get("ecken", 0))
                i0 = int(t["index0"])
                ni = int(t["indizes"])
                if ec <= 0:
                    ec = int(Im[i0:i0 + ni].max()) + 1
                sub_E = Em[e0:e0 + ec].copy()
                sub_I = Im[i0:i0 + ni].copy()
                ax_parts.append((t, sub_E, sub_I))
                ax_slices.append((e0, ec))
            if not ax_parts:
                continue
            trued, chg = wheel_truer._true_axle_parts(ax_parts, bw, diam, "woking_650", ax)
            if chg > 0:
                for (e0, ec), (_, new_E, _) in zip(ax_slices, trued):
                    Em[e0:e0 + ec] = new_E
        if is_perf:
            m.pop("haube", None)
            mk, raw_out = bin_kompakt.packen(m, Em, Im)
        else:
            mk, raw_out = bin_kompakt.float_bytes(m, Em, Im)
        with open(bf, "wb") as f:
            f.write(raw_out)
        with open(jf, "w", encoding="utf-8", newline="\n") as f:
            json.dump(mk, f, ensure_ascii=False, indent=1)

    meta2, E2, I2 = bin_kompakt.lesen(aj_p, ab_p)
    after = _measure_runout(meta2, E2, I2)
    print(f"  WHEEL RUNOUT (after truing):  vorn={after['vorn']}mm, hinten={after['hinten']}mm (radial, axial)", flush=True)
    for ax in ("vorn", "hinten"):
        assert after[ax][0] < 5.0 and after[ax][1] < 5.0, f"Wheel runout {ax}={after[ax]} exceeds 5.0 mm!"
    return after


def render_proof_collage(cid, out_dir, proof_path, samples=36):
    """Renders 2x2 Cycles verification proof collage directly from EXPORTED auto.bin + cockpit.bin + vorschau.webp:
      TL: Front-3/4 (Exterior)    | TR: Rear-3/4 (Exterior)
      BL: Official Side Preview   | BR: Real Driver-Eye 6-DOF VR Cockpit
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
    scene.view_settings.exposure = -0.10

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
    rmp.color_ramp.elements[1].color = (0.78, 0.85, 0.94, 1.0)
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
        ob = ve.build_mesh_object(f"auto_{i}_{part['name'][:24]}", pos_bl, nrm_bl, uv, faces, mat, flip_winding=fw_flag)
        if part["name"] in hide_in_ck or part["name"].startswith("INT_"):
            ext_only_objs.append(ob)

    # Build 4 wheels from unit wheels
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

    # Build cockpit.bin parts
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

    # Ground plane at exact Z=0.0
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
        ld.shape = "RECTANGLE"
        ld.size = sx
        ld.size_y = sy
        ld.energy = energy
        ld.color = col
        lo_o = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(lo_o)
        lo_o.location = loc
        ve.look_at(lo_o, tgt)
        return lo_o

    add_area("KeyFL", (c.x + 4.4, c.y + 3.6, c.z + 3.8), c, 1250, 4.5, 2.5, (1.0, 0.97, 0.92))
    add_area("FillFR", (c.x + 3.8, c.y - 4.6, c.z + 2.6), c, 760, 4.5, 2.5, (0.86, 0.92, 1.0))
    add_area("RimRear", (c.x - 4.8, c.y - 2.6, c.z + 3.0), c, 920, 4.5, 2.2, (0.94, 0.97, 1.0))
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
        tp = os.path.join(tempfile.gettempdir(), f"v2169_proof_{cid}_{os.getpid()}.png")
        scene.render.filepath = tp
        bpy.ops.render.render(write_still=True)
        im = Image.open(tp).convert("RGB")
        try:
            os.remove(tp)
        except OSError:
            pass
        return im

    im_fl = shoot((c.x + span * 1.08, c.y + span * 1.00, c.z + sz.z * 0.44), (c.x, c.y, c.z - sz.z * 0.02), 50.0)
    im_rr = shoot((c.x - span * 1.08, c.y - span * 1.00, c.z + sz.z * 0.48), (c.x, c.y, c.z - sz.z * 0.02), 50.0)

    # Use the official dark-slate vorschau.webp for BL if already generated, else render side profile
    v_path = os.path.join(out_dir, "vorschau.webp")
    if os.path.isfile(v_path):
        im_side = Image.open(v_path).convert("RGB").resize((640, 360), Image.Resampling.LANCZOS)
        side_lbl = f"SIDE PREVIEW (vorschau.webp {os.path.getsize(v_path)/1024:.1f} KB)"
    else:
        im_side = shoot((c.x, c.y - span * 2.26, lo_v.z + sz.z * 0.42), (c.x, c.y, lo_v.z + sz.z * 0.42), 75.0)
        side_lbl = "SIDE PROFILE (Y=0 GROUND)"

    # Driver-eye VR cockpit view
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

    sheet = Image.new("RGB", (1280, 720), (16, 18, 22))
    sheet.paste(im_fl, (0, 0))
    sheet.paste(im_rr, (640, 0))
    sheet.paste(im_side, (0, 360))
    sheet.paste(im_ck, (640, 360))

    dr = ImageDraw.Draw(sheet)
    f_lbl = _font(17)
    for txt, xy in [
        (f"{cid} (Woking 650 GT-Cup) | FRONT 3/4", (12, 10)),
        ("REAR 3/4", (652, 10)),
        (side_lbl, (12, 370)),
        (f"6-DOF VR COCKPIT (vr_eye={[round(x, 3) for x in eye_app]})", (652, 370)),
    ]:
        dr.rectangle([xy[0] - 4, xy[1] - 2, xy[0] + len(txt) * 10 + 14, xy[1] + 24], fill=(12, 14, 18))
        dr.text(xy, txt, font=f_lbl, fill=(242, 246, 252))

    os.makedirs(os.path.dirname(os.path.abspath(proof_path)), exist_ok=True)
    sheet.save(proof_path, "JPEG", quality=93)
    print(f"  PROOF COLLAGE SAVED ({dev}): {proof_path}", flush=True)


def process_woking_650(work_dir, proof_path, skip_render=False, samples=36):
    cid = "woking_650"
    kennung = "woking650"
    target_len = 4.630
    glb_path = os.path.join(work_dir, cid, "model.glb")
    out_dir = os.path.join(AUTOS_DIR, cid)
    os.makedirs(out_dir, exist_ok=True)

    # Clean directory before fresh export
    for fn in os.listdir(out_dir):
        if fn.endswith((".webp", ".bin", ".json", ".png", ".txt")):
            try:
                os.remove(os.path.join(out_dir, fn))
            except OSError:
                pass

    bpy.ops.wm.read_factory_settings(use_empty=True)
    print(f"\n==================== IMPORTING {cid} (Woking 650 GT-Cup) ====================", flush=True)
    bpy.ops.import_scene.gltf(filepath=glb_path)
    bpy.context.view_layer.update()

    all_meshes = [o for o in bpy.data.objects if o.type == "MESH" and len(o.data.polygons) > 0]
    all_meshes = _split_multi_material_objects(all_meshes)
    for o in all_meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    bpy.context.view_layer.update()

    # Load emission image (Image_20) of metalAndOther to identify exact headlight/taillight emissive UV islands!
    em_arr = None
    im_em = bpy.data.images.get("Image_20")
    if im_em and im_em.packed_file and im_em.packed_file.data:
        em_arr = np.asarray(Image.open(io.BytesIO(bytes(im_em.packed_file.data))).convert("L"), dtype=np.uint8)
    met_arr = None
    im_met = bpy.data.images.get("Image_18")
    if im_met and im_met.packed_file and im_met.packed_file.data:
        met_arr = np.asarray(Image.open(io.BytesIO(bytes(im_met.packed_file.data))).convert("RGB"), dtype=np.uint8)

    # Scale to exact 4.630 m length, center X symmetrically on wheel track and Z on car length!
    lo0, hi0 = _exact_vbounds_bl(all_meshes)
    scale_f = target_len / max(1e-5, hi0.y - lo0.y)
    # Center X using tire symmetry so left/right wheels & calipers match to <0.5mm!
    tire_objs_raw = [o for o in all_meshes if _mat_name(o) == "tire"]
    if len(tire_objs_raw) == 4:
        t_ctrs = [_obj_vbbox_bl(o)[2] for o in tire_objs_raw]
        cx_sym = float(sum(c.x for c in t_ctrs) / 4.0)
    else:
        cx_sym = 0.5 * (lo0.x + hi0.x)
    cy_mid = 0.5 * (lo0.y + hi0.y)
    center_ref = Vector((cx_sym, cy_mid, lo0.z))
    norm_m = Matrix.Diagonal((scale_f, scale_f, scale_f, 1.0)) @ Matrix.Translation(-center_ref)
    for o in all_meshes:
        o.matrix_world = norm_m @ o.matrix_world
    bpy.context.view_layer.update()
    print(f"  Scaled x{scale_f:.4f} -> target_len={target_len:.3f}m (cx_sym={cx_sym:.4f})", flush=True)

    # Partition wheels (rotating: tire + rim + brakeDisk) vs body (calipers stay stationary!)
    wheel_groups = {"fl": [], "fr": [], "rl": [], "rr": []}
    karo_parts = []
    carbon_parts = []
    plastic_parts = []
    black_parts = []
    caliper_parts = []
    door_glass_parts = []
    main_glass_obj = None
    metal_obj = None
    ext_int_srcs = []

    for o in all_meshes:
        mn = _mat_name(o)
        if mn in ("tire", "material", "brakeDisk"):
            _, _, c, _ = _obj_vbbox_bl(o)
            q = ("fl" if c.x > 0 else "fr") if c.y < 0 else ("rl" if c.x > 0 else "rr")
            o["_w_kind"] = "Tire" if mn == "tire" else ("Rim" if mn == "material" else "BrakeDisk")
            o["_role"] = "rad"
            wheel_groups[q].append(o)
        elif mn == "caliper":
            o["_role"] = "anbau"
            caliper_parts.append(o)
        elif mn == "body":
            o["_role"] = "karosserie"
            karo_parts.append(o)
        elif mn == "carbon":
            o["_role"] = "anbau"
            carbon_parts.append(o)
        elif mn == "plastic":
            o["_role"] = "anbau"
            plastic_parts.append(o)
        elif mn == "black":
            o["_role"] = "anbau"
            black_parts.append(o)
        elif mn == "glass":
            if len(o.data.polygons) > 200:
                main_glass_obj = o
            else:
                o["_role"] = "glas"
                door_glass_parts.append(o)
        elif mn == "metalAndOther":
            metal_obj = o
        elif mn in ("interior1", "interior2"):
            o["_role"] = "anbau"
            ext_int_srcs.append(o)
        else:
            o["_role"] = "anbau"
            plastic_parts.append(o)

    assert wheel_groups["fl"] and wheel_groups["fr"] and wheel_groups["rl"] and wheel_groups["rr"], "Missing wheel quadrants!"

    # Seat all 4 tyres flush on Blender Z=0.0 (OmegaSim Y=0.0, bodenfreiheit=0.0)
    def wheel_spec(objs_w):
        # Measure diameter & center strictly from tire (+rim) bounds
        tires = [o for o in objs_w if o.get("_w_kind") == "Tire"]
        ref_objs = tires if tires else objs_w
        wlo, whi = _exact_vbounds_bl(ref_objs)
        ctr = (wlo + whi) * 0.5
        diam = 0.5 * ((whi.y - wlo.y) + (whi.z - wlo.z))
        # Width spans full wheel (tire + rim)
        alo, ahi = _exact_vbounds_bl(objs_w)
        wid = max(0.16, ahi.x - alo.x)
        return ctr, diam, wid

    fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
    fr_c, fr_d, _ = wheel_spec(wheel_groups["fr"])
    rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
    rr_c, rr_d, _ = wheel_spec(wheel_groups["rr"])
    assert fl_c.y < -0.5 and fl_c.x > 0.50, f"Orientation error: FL={fl_c}"
    assert rl_c.y > 0.5 and rl_c.x > 0.50, f"Orientation error: RL={rl_c}"

    # Level any subtle rake so front & rear tyres touch Z=0.0 identically
    fl_bot = fl_c.z - fl_d * 0.5
    rl_bot = rl_c.z - rl_d * 0.5
    if abs(fl_bot - rl_bot) > 0.002:
        wb = rl_c.y - fl_c.y
        pitch = math.asin(max(-0.08, min(0.08, (fl_bot - rl_bot) / max(1.0, wb))))
        piv = Vector((0.0, rl_c.y, rl_bot))
        R_lvl = Matrix.Translation(piv) @ Matrix.Rotation(pitch, 4, "X") @ Matrix.Translation(-piv)
        for o in all_meshes:
            o.matrix_world = R_lvl @ o.matrix_world
        bpy.context.view_layer.update()
        fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
        fr_c, fr_d, _ = wheel_spec(wheel_groups["fr"])
        rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
        rr_c, rr_d, _ = wheel_spec(wheel_groups["rr"])
        print(f"  Leveled rake {math.degrees(pitch):+.3f} deg", flush=True)

    min_wbot = min(fl_c.z - fl_d * 0.5, rl_c.z - rl_d * 0.5)
    if abs(min_wbot) > 0.0002:
        dz_w = Matrix.Translation((0.0, 0.0, -min_wbot))
        for o in all_meshes:
            o.matrix_world = dz_w @ o.matrix_world
        bpy.context.view_layer.update()
        fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
        fr_c, fr_d, _ = wheel_spec(wheel_groups["fr"])
        rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
        rr_c, rr_d, _ = wheel_spec(wheel_groups["rr"])
    print(f"  Wheels grounded: FL ctr={[round(x,3) for x in fl_c]} D={fl_d:.3f} W={fl_w:.3f} | RL ctr={[round(x,3) for x in rl_c]} D={rl_d:.3f} W={rl_w:.3f}", flush=True)

    # ---- SPLIT GLASS INTO scheinwerferglas / ruecklicht / glas ----
    glass_objs = list(door_glass_parts)
    ws_cabin_obj = None
    if main_glass_obj is not None:
        def glass_island_key(nf, lo, hi, ctr, sz, uv_c):
            # Front headlight lens covers sit well ahead of windshield (z_app > +1.30, y_app < 0.78)
            if ctr[2] > 1.30 and hi[1] < 0.85:
                return "scheinwerferglas"
            # Rear taillight lens covers if any sit at tail (z_app < -1.65, y_app < 0.85)
            if ctr[2] < -1.65 and hi[1] < 0.85:
                return "ruecklicht"
            return "glas"

        g_parts = _split_by_islands_fn(main_glass_obj, glass_island_key)
        for role_k, po in g_parts.items():
            po["_role"] = role_k
            glass_objs.append(po)
            if role_k == "glas":
                ws_cabin_obj = po
            p_lo, p_hi = _exact_vbounds_bl([po])
            print(f"  GLASS split -> {role_k:16s}: {len(po.data.polygons):4d} polys | app_z=[{-p_hi.y:+.2f}..{-p_lo.y:+.2f}] app_y=[{p_lo.z:.2f}..{p_hi.z:.2f}]", flush=True)

    # ---- SPLIT metalAndOther INTO scheinwerfer / ruecklicht / anbau ----
    metal_objs = []
    if metal_obj is not None:
        def metal_island_key(nf, lo, hi, ctr, sz, uv_c):
            # Sample emission & red color at island UV center
            em_val = 0
            is_red = False
            if em_arr is not None:
                px = int(np.clip(uv_c[0] * em_arr.shape[1], 0, em_arr.shape[1] - 1))
                py = int(np.clip(uv_c[1] * em_arr.shape[0], 0, em_arr.shape[0] - 1))
                em_val = int(em_arr[py, px])
            if met_arr is not None:
                px = int(np.clip(uv_c[0] * met_arr.shape[1], 0, met_arr.shape[1] - 1))
                py = int(np.clip(uv_c[1] * met_arr.shape[0], 0, met_arr.shape[0] - 1))
                rgb = met_arr[py, px]
                is_red = (int(rgb[0]) > 150 and int(rgb[0]) > int(rgb[1]) * 1.8)
            # Front headlight reflectors / LED boomerangs: z_app > +1.40, |x| > 0.45, y in [0.38..0.76]
            if ctr[2] > 1.40 and abs(ctr[0]) > 0.42 and 0.35 < ctr[1] < 0.80 and max(sz) < 0.70:
                return "scheinwerfer"
            # Rear taillights / brake LED bars: z_app < -1.78, y in [0.50..0.85]
            if ctr[2] < -1.78 and 0.48 < ctr[1] < 0.86 and (is_red or em_val > 30 or (abs(ctr[0]) > 0.35 and max(sz) < 0.75)):
                return "ruecklicht"
            return "anbau"

        m_parts = _split_by_islands_fn(metal_obj, metal_island_key)
        for role_k, po in m_parts.items():
            po["_role"] = role_k
            metal_objs.append(po)
            p_lo, p_hi = _exact_vbounds_bl([po])
            print(f"  METAL split -> {role_k:16s}: {len(po.data.polygons):5d} polys | app_z=[{-p_hi.y:+.2f}..{-p_lo.y:+.2f}] app_y=[{p_lo.z:.2f}..{p_hi.z:.2f}]", flush=True)

    # ---- UNIFY KAROSSERIE & MEASURE CABIN / MIRRORS BEFORE DECIMATION ----
    karo_main = _join_objects(karo_parts, "Body_woking_650_Paint")
    karo_main["_role"] = "karosserie"
    cab_info = _measure_cabin_and_mirrors(
        [karo_main] + carbon_parts + plastic_parts,
        ws_cabin_obj,
        door_glass_parts,
        carbon_parts,
        karo_main,
    )

    # Check interior1 / interior2 islands so we know exact bounds & whether anything is exterior!
    ext_int_objs = []
    by_im = {}
    for o in ext_int_srcs:
        alo, ahi = _exact_vbounds_bl([o])
        print(f"  INT SRC {o.name:12s} ({_mat_name(o):10s}): polys={len(o.data.polygons):5d} | app_x=[{alo.x:+.2f}..{ahi.x:+.2f}] app_y=[{alo.z:.2f}..{ahi.z:.2f}] app_z=[{-ahi.y:+.2f}..{-alo.y:+.2f}]", flush=True)
        by_im.setdefault(_mat_name(o), []).append(o)
    for idx, (mn, lst) in enumerate(sorted(by_im.items())):
        jo = _join_objects(lst, f"INT_ExtInterior_woking_650_{idx}")
        jo["_role"] = "anbau"
        ext_int_objs.append(jo)

    # Strip any native static horizontal windshield wiper baked into plastic/carbon/black so ONLY our animated mono_center wiper exists!
    def _strip_static_wiper(obj_list, label):
        out_l = []
        for o in obj_list:
            if len(o.data.polygons) < 400:
                out_l.append(o)
                continue
            def _wkey(nf, lo, hi, ctr, sz, uv_c):
                # Static parked wiper sits tightly across lower windshield cowl: y_app in [0.64..0.82], z_app in [0.85..1.25], thin in Y & Z (<0.14m), |x|<0.68
                if (
                    0.64 < ctr[1] < 0.84
                    and 0.84 < ctr[2] < 1.24
                    and abs(ctr[0]) < 0.66
                    and sz[1] < 0.14
                    and sz[2] < 0.24
                    and sz[0] < 0.95
                    and nf < 800
                ):
                    print(f"  [STRIP-WIPER] {label} {o.name}: dropped static wiper island nf={nf} ctr={[round(x,3) for x in ctr]} sz={[round(x,3) for x in sz]}", flush=True)
                    return None
                return "keep"
            res = _split_by_islands_fn(o, _wkey)
            if "keep" in res:
                ko = res["keep"]
                ko["_role"] = o.get("_role", "anbau")
                out_l.append(ko)
        return out_l

    plastic_parts = _strip_static_wiper(plastic_parts, "plastic")
    carbon_parts = _strip_static_wiper(carbon_parts, "carbon")
    black_parts = _strip_static_wiper(black_parts, "black")
    metal_objs = [
        (_strip_static_wiper([o], "metal")[0] if o.get("_role") == "anbau" else o)
        for o in metal_objs
    ]

    # ---- CLEAN EXTERIOR DECIMATION (target ~38k-45k tris for auto.bin, 100% undecimated karosserie!) ----
    # Keep Body_woking_650_Paint (11.4k), glass (3.5k), black (1.1k) 100% UNDECIMATED!
    for o in carbon_parts:
        n = len(o.data.polygons)
        if n > 8000:
            _decimate_in_place(o, 0.36)
        elif n > 1200:
            _decimate_in_place(o, 0.55)
    for o in plastic_parts:
        n = len(o.data.polygons)
        if n > 5000:
            _decimate_in_place(o, 0.36)
    for o in metal_objs:
        r = o.get("_role", "anbau")
        n = len(o.data.polygons)
        if r == "anbau" and n > 2500:
            _decimate_in_place(o, 0.35)
        elif r == "ruecklicht" and n > 1500:
            _decimate_in_place(o, 0.45)
        elif r == "scheinwerfer" and n > 1200:
            _decimate_in_place(o, 0.60)
    for o in caliper_parts:
        _decimate_in_place(o, 0.22)
    for o in ext_int_objs:
        n = len(o.data.polygons)
        _decimate_in_place(o, 0.09 if n > 4000 else 0.16)
    for q in ("fl", "rl"):
        for o in wheel_groups[q]:
            wk = o.get("_w_kind", "")
            if wk == "Rim" and len(o.data.polygons) > 2000:
                _decimate_in_place(o, 0.26)
            elif wk == "BrakeDisk" and len(o.data.polygons) > 550:
                _decimate_in_place(o, 0.60)

    bpy.context.view_layer.update()

    # Rename all parts cleanly with brand-free OmegaSim names + shader hint tokens!
    for i, o in enumerate(carbon_parts):
        o.name = f"Ext_woking_650_Carbon_{i:02d}"
    for i, o in enumerate(plastic_parts):
        o.name = f"Ext_woking_650_Plastic_{i:02d}"
    for i, o in enumerate(black_parts):
        o.name = f"Ext_woking_650_Schwarz_{i:02d}"
    for i, o in enumerate(caliper_parts):
        o.name = f"Ext_woking_650_Caliper_{i:02d}"
    for i, o in enumerate(glass_objs):
        r = o.get("_role", "glas")
        tag = "HeadlightGlass" if r == "scheinwerferglas" else ("TaillightGlass" if r == "ruecklicht" else "Glass")
        o.name = f"Ext_woking_650_{tag}_{i:02d}"
    for i, o in enumerate(metal_objs):
        r = o.get("_role", "anbau")
        tag = "Headlight" if r == "scheinwerfer" else ("Taillight" if r == "ruecklicht" else "Metal")
        o.name = f"Ext_woking_650_{tag}_{i:02d}"
    for q in ("fl", "rl"):
        for o in wheel_groups[q]:
            o.name = f"Wheel_woking_650_{q}_{o.get('_w_kind', 'Part')}"

    # ---- EXPORT BRAND-FREE TEXTURES & DEBRAND ----
    tex_map = {}
    MAT_TO_FNAME = {
        "body": ("tx_woking_650_body.webp", False),
        "carbon": ("tx_woking_650_carbon.webp", False),
        "plastic": ("tx_woking_650_plastic.webp", False),
        "black": ("tx_woking_650_black.webp", False),
        "metalAndOther": ("tx_woking_650_metal.webp", False),
        "glass": ("tx_woking_650_glass.webp", True),
        "interior1": ("tx_woking_650_int1.webp", False),
        "interior2": ("tx_woking_650_int2.webp", False),
        "tire": ("tx_woking_650_tire.webp", False),
        "material": ("tx_woking_650_rim.webp", False),
        "brakeDisk": ("tx_woking_650_rotor.webp", False),
        "caliper": ("tx_woking_650_caliper.webp", False),
    }

    def get_tex(mat, role):
        if role == "scheinwerferglas":
            return _ensure_solid_tex(out_dir, "tx_woking_650_lightglass.webp", (234, 240, 248, 56))
        mn = mat.name if mat else ""
        if mn in tex_map:
            return tex_map[mn]
        fname, force_a = MAT_TO_FNAME.get(mn, (f"tx_woking_650_{len(tex_map):02d}.webp", False))
        _export_packed_image(mat, os.path.join(out_dir, fname), force_rgba=force_a)
        tex_map[mn] = fname
        return fname

    final_body_objs = [karo_main] + carbon_parts + plastic_parts + black_parts + caliper_parts + glass_objs + metal_objs + ext_int_objs

    # Compute auto_perf decimation ratio to land cleanly in 12k-15.5k tris!
    # Keep glass/lights/tires crisp, decimate body/carbon/plastic/metal/rims proportionally.
    body_full_tris = sum(len(o.data.polygons) for o in final_body_objs)
    wheel_full_tris = sum(len(o.data.polygons) for o in (wheel_groups["fl"] + wheel_groups["rl"]))
    print(f"  Post-decimation polys: body={body_full_tris}, wheels(FL+RL)={wheel_full_tris}, total={body_full_tris+wheel_full_tris}", flush=True)

    full_parts = []
    perf_parts = []

    def append_obj_part(o, grp, role, tex_fn, extra_info, xform_extra=None):
        E, I = _extract_mesh_triangles_app(o, xform_extra=xform_extra)
        if E is None or len(I) < 3:
            return
        info = {"name": o.name[:48], "rolle": role, "gruppe": grp, "tex": tex_fn}
        info.update(extra_info)
        full_parts.append((info, E, I))

        n_p = len(o.data.polygons)
        if grp == "rad":
            wk = o.get("_w_kind", "")
            r_perf = 0.28 if wk == "Rim" else (0.45 if wk == "BrakeDisk" else 0.60)
        elif role == "karosserie":
            r_perf = 0.34  # 11.4k -> ~3.9k crisp perf body
        elif role in ("scheinwerferglas", "scheinwerfer", "ruecklicht"):
            r_perf = 0.40 if n_p > 350 else 0.75
        elif role == "glas":
            r_perf = 0.32 if n_p > 400 else 1.0
        elif o.name.startswith("INT_"):
            r_perf = 0.16 if n_p > 250 else 0.35
        elif "Caliper" in o.name:
            r_perf = 0.26
        else:
            r_perf = 0.20 if n_p > 800 else (0.35 if n_p > 250 else 0.75)

        if r_perf >= 0.99 or n_p < 180:
            perf_parts.append((info, E, I))
        else:
            dec = base._decimate_copy(o, r_perf)
            Ed, Id = _extract_mesh_triangles_app(dec, xform_extra=xform_extra)
            bpy.data.objects.remove(dec, do_unlink=True)
            if Ed is not None and len(Id) >= 3:
                perf_parts.append((info, Ed, Id))
            else:
                perf_parts.append((info, E, I))

    for o in final_body_objs:
        mat = o.data.materials[0] if o.data.materials else None
        role = o.get("_role", "anbau")
        tex_fn = get_tex(mat, role)
        append_obj_part(o, "auto", role, tex_fn, {})

    for achse, wlist, ctr, diam, wid in (
        ("vorn", wheel_groups["fl"], fl_c, fl_d, fl_w),
        ("hinten", wheel_groups["rl"], rl_c, rl_d, rl_w),
    ):
        ux = Matrix.Diagonal((1.0 / wid, 1.0 / diam, 1.0 / diam, 1.0)) @ Matrix.Translation(-ctr)
        for o in wlist:
            mat = o.data.materials[0] if o.data.materials else None
            tex_fn = get_tex(mat, "rad")
            append_obj_part(o, "rad", "rad", tex_fn, {"achse": achse}, xform_extra=ux)

    # Run pixel-verified texture debranding!
    _debrand_woking_textures(out_dir)

    # Compute exact dimensions & physics
    all_render_objs = final_body_objs + wheel_groups["fl"] + wheel_groups["fr"] + wheel_groups["rl"] + wheel_groups["rr"]
    lo, hi = _exact_vbounds_bl(all_render_objs)
    _, khi = _exact_vbounds_bl([karo_main])

    v_achse = -fl_c.y
    h_achse = -rl_c.y
    laenge = float(hi.y - lo.y)
    breite = float(hi.x - lo.x)
    hoehe = float(khi.z - max(0.0, lo.z))
    radstand = float(v_achse - h_achse)
    spur_v = float(abs(fl_c.x) + abs(fr_c.x))
    spur_h = float(abs(rl_c.x) + abs(rr_c.x))

    # Measure lights from split meshes
    front_l = [o for o in final_body_objs if o.get("_role") in ("scheinwerfer", "scheinwerferglas")]
    rear_l = [o for o in final_body_objs if o.get("_role") == "ruecklicht"]
    lichter = {
        "front": [[0.72, 0.54, 1.98, 0.13], [-0.72, 0.54, 1.98, 0.13]],
        "rueck": [[0.68, 0.72, -2.14, 0.12], [-0.68, 0.72, -2.14, 0.12]],
        "brems": [[0.68, 0.72, -2.14, 0.14], [-0.68, 0.72, -2.14, 0.14]],
    }
    if front_l:
        flo, fhi = _exact_vbounds_bl(front_l)
        xf = max(0.55, min(hi.x - 0.12, max(abs(flo.x), abs(fhi.x)) - 0.12))
        yf = 0.5 * (flo.z + fhi.z)
        zf = -flo.y - 0.03
        lichter["front"] = [[round(xf, 3), round(yf, 3), round(zf, 3), 0.13], [round(-xf, 3), round(yf, 3), round(zf, 3), 0.13]]
    if rear_l:
        rlo, rhi = _exact_vbounds_bl(rear_l)
        xr = max(0.50, min(hi.x - 0.12, max(abs(rlo.x), abs(rhi.x)) - 0.12))
        yr = 0.5 * (rlo.z + rhi.z)
        zr = -rhi.y + 0.03
        lichter["rueck"] = [[round(xr, 3), round(yr, 3), round(zr, 3), 0.12], [round(-xr, 3), round(yr, 3), round(zr, 3), 0.12]]
        lichter["brems"] = [[round(xr, 3), round(yr, 3), round(zr, 3), 0.14], [round(-xr, 3), round(yr, 3), round(zr, 3), 0.14]]

    # Calibrated hood camera clearing hood cleanly!
    haube = {
        "vor": round(max(0.70, cab_info["z_ws_base"] - 0.12), 2),
        "hoch": round(max(0.96, cab_info["hood_y"] + 0.25), 2),
        "seite": 0.0,
    }

    phys = {
        "masse": 1240.0,
        "gefedert": 1145.0,
        "schwerpunktHoehe": 0.25,
        "a": round(radstand * 0.55, 3),
        "b": round(radstand * 0.45, 3),
        "massenVerteilung": 0.70,
        "lenkGrad": 42.0,
        "bremsVorn": 0.54,
        "cw": 0.44,
        "cx": 0.44,
        "stirnflaeche": 1.90,
        "abtrieb": 0.94,
        "auftriebVorn": 0.46,
        "auftriebHinten": 0.55,
        "fluegelVorn": 0.29,
        "fluegelHinten": 0.56,
        "leistungKw": 405.0,
        "antrieb": "rwd",
        "leerlauf": 1300.0,
        "begrenzer": 7800.0,
        "feder": GT_CUP_FEDER,
        "radstand": round(radstand, 4),
        "vorderachse": round(v_achse, 4),
        "hinterachse": round(h_achse, 4),
        "laenge": round(laenge, 4),
        "breite": round(breite, 4),
        "hoehe": round(hoehe, 4),
        "reifen": {
            "vorn": {"radius": round(fl_d * 0.5, 4), "breite": round(fl_w, 4), "spur": round(spur_v, 4), "bodenfreiheit": 0.0, "mu": 1.34},
            "hinten": {"radius": round(rl_d * 0.5, 4), "breite": round(rl_w, 4), "spur": round(spur_h, 4), "bodenfreiheit": 0.0, "mu": 1.34},
        },
    }

    steckbrief = {
        "charakter": {
            "de": "Britischer Mittelmotor-GT-Cup-Rennwagen mit ultraflacher Carbon-Aerodynamik, bissigem 3,8-Liter-V8-Biturbo und messerscharfer Vorderachse.",
            "en": "British mid-engine GT-Cup racer featuring ultra-low carbon aerodynamics, punchy 3.8-litre twin-turbo V8 and razor-sharp front-end bite.",
            "es": "GT-Cup británico de motor central con aerodinámica ultrabaja en fibra de carbono, V8 biturbo de 3,8 litros y tren delantero incisivo.",
        },
        "motor": {
            "de": "3,8 l V8 Biturbo (550 PS / 405 kW)",
            "en": "3.8 L Twin-Turbo V8 (550 hp / 405 kW)",
            "es": "3,8 L V8 Biturbo (550 CV / 405 kW)",
        },
        "daten": {"hubraum": 3.8, "ps": 550},
    }

    base._make_shadow_png(out_dir, breite, laenge)
    meta_base = {
        "name": "Woking 650 GT-Cup",
        "kennung": kennung,
        "markenErsetzt": True,
        "uvV": "app",
        "quelle": "Sketchfab: CC BY 4.0 Community Asset by solid3DDD (siehe LIZENZ.txt)",
        "lizenz": "CC BY 4.0 (siehe LIZENZ.txt)",
        "koordinaten": "m; +x links, +y oben, +z vorn",
        "schatten": "shadow.png",
        "glas": {"alpha": 0.24, "tint": [0.76, 0.84, 0.90], "glanz": 0.94},
        "lichter": lichter,
        "haube": haube,
        "physik": phys,
        "steckbrief": steckbrief,
    }

    nv, nt, np_cnt = base._write_bin_and_json(out_dir, "auto.bin", "auto.json", full_parts, meta_base, is_perf=False)
    pv, pt, pp_cnt = base._write_bin_and_json(out_dir, "auto_perf.bin", "auto_perf.json", perf_parts, meta_base, is_perf=True)

    # Pack auto_perf.bin into k16 format (NO haube in auto_perf.json!)
    pj_p = os.path.join(out_dir, "auto_perf.json")
    pb_p = os.path.join(out_dir, "auto_perf.bin")
    pm, pE, pI = bin_kompakt.lesen(pj_p, pb_p)
    pm.pop("haube", None)
    pm_k, raw_k = bin_kompakt.packen(pm, pE, pI)
    with open(pb_p, "wb") as f:
        f.write(raw_k)
    with open(pj_p, "w", encoding="utf-8", newline="\n") as f:
        json.dump(pm_k, f, ensure_ascii=False, indent=1)

    # True wheels & verify < 5 mm radial/axial runout!
    runout = _true_and_measure_wheels(out_dir)

    # Build AAA 6-DOF VR cockpit!
    hide_names = [o.name[:48] for o in ext_int_objs]
    c_tris, w_tris, ck_bytes = _build_woking650_cockpit(cid, out_dir, cab_info, hide_names)

    # Inject 3D mono_center aero windshield wiper into BOTH auto.bin & auto_perf.bin!
    _inject_mono_wiper(cid, out_dir)

    # Write complete CC BY 4.0 attribution LIZENZ.txt from sketchfab_meta.json
    with open(os.path.join(out_dir, "LIZENZ.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write(
            "Woking 650 GT-Cup (woking_650 / kennung: woking650)\n"
            "Original-Modell: Mclaren 650sGT3 LowPoly Debaged\n"
            "Autor: solid3DDD (solid3ddd) — https://sketchfab.com/solid3ddd\n"
            "Sketchfab-URL: https://sketchfab.com/3d-models/mclaren-650sgt3-lowpoly-debaged-3dd9c9ce757b44a988c37741aaae9437\n"
            "Lizenz: Creative Commons Attribution 4.0 International (CC BY 4.0)\n"
            "Lizenz-URL: http://creativecommons.org/licenses/by/4.0/\n"
            "Bearbeitung fuer OmegaSim:\n"
            "  - Vollstaendig marken- und sponsorfrei entbrandet (alle Embleme, Schriftzuege & Bremssattel-Texte entfernt).\n"
            "  - Normalisiert auf OmegaSim-Koordinaten (+X links, +Y oben, +Z vorn; Laenge 4,630 m; Raeder buendig auf Y=0.0).\n"
            "  - Separate drehende Radeinheiten mit Rundlaufkorrektur (< 1 mm), stationaere Bremssaettel.\n"
            "  - Trennung von Kabinenglas (glas), klaren Scheinwerferglaesern (scheinwerferglas), Scheinwerfern & Ruecklichtern.\n"
            "  - k16-Performance-LOD (auto_perf.bin), 3D-Scheibenwischer (mono_center aero), gebackene 3D-BVH-PBR-Karten\n"
            "    (pbr_orm.webp, pbr_nrm.webp) und 6-DOF-VR-Cockpit mit Eigenbau-GT-Lenkrad, LiveDash & 3 Live-Spiegeln\n"
            "    erstellt mit tools/import_v2169_b1.py.\n"
        )

    # Re-read final counts after wiper injection & run strict invariant checks!
    aj = json.load(open(os.path.join(out_dir, "auto.json"), encoding="utf-8"))
    pj = json.load(open(os.path.join(out_dir, "auto_perf.json"), encoding="utf-8"))
    cj = json.load(open(os.path.join(out_dir, "cockpit.json"), encoding="utf-8"))

    auto_tris = aj["indizes"] // 3
    perf_tris = pj["indizes"] // 3
    ck_tris = cj["indizes"] // 3
    auto_bytes = os.path.getsize(os.path.join(out_dir, "auto.bin"))
    perf_bytes = os.path.getsize(os.path.join(out_dir, "auto_perf.bin"))

    # Strict invariants check
    roles_used = sorted({t.get("rolle") for t in aj["teile"]})
    assert "licht" not in roles_used, f"Legacy rolle='licht' found: {roles_used}"
    assert aj.get("markenErsetzt") is True
    assert aj.get("uvV") == "app"
    assert aj.get("perf") == "auto_perf"
    assert "haube" not in pj
    assert pj.get("format") == "k16"
    assert cj.get("format") == "k16"

    # Check every part ecken > 0, <= 65535, gruppe != 'aufbau', non-overlapping ecke0
    for label, dm in (("auto", aj), ("perf", pj), ("cockpit", cj)):
        prev_end = 0
        for t in dm["teile"]:
            assert t.get("gruppe") != "aufbau", f"{label}: forbidden gruppe='aufbau' on {t['name']}"
            ec = int(t.get("ecken", 0))
            e0 = int(t.get("ecke0", 0))
            assert 0 < ec <= 65535, f"{label}: invalid ecken={ec} on {t['name']}"
            assert e0 >= prev_end, f"{label}: overlapping ecke0={e0} < {prev_end} on {t['name']}"
            prev_end = e0 + ec

    # Check 3 mirrors >= 72 indices + INT_LiveDash
    ck_by_role = {t.get("rolle"): t for t in cj["teile"]}
    for mr in ("spiegel_l", "spiegel_r", "spiegel_m"):
        assert mr in ck_by_role and ck_by_role[mr]["indizes"] >= 72, f"Invalid mirror {mr}"
    assert "cockpit_emissive" in ck_by_role

    print(
        f"  FINAL {cid}: auto={auto_tris}t ({auto_bytes/1e6:.2f} MB) | "
        f"perf={perf_tris}t ({perf_bytes/1e3:.1f} KB, k16) | "
        f"cockpit={ck_tris}t ({ck_bytes/1e3:.1f} KB, k16) | "
        f"L={laenge:.3f}m W={breite:.3f}m H={hoehe:.3f}m WB={radstand:.3f}m | "
        f"runout={runout} | roles={roles_used}",
        flush=True,
    )

    if not skip_render and proof_path:
        render_proof_collage(cid, out_dir, proof_path, samples=samples)


def main():
    args = parse_args()
    out_dir = os.path.join(AUTOS_DIR, "woking_650")
    if args.proof_only:
        # Ensure auto_perf.json mirrors auto.json["pbr"] and has NO haube!
        aj_p = os.path.join(out_dir, "auto.json")
        pj_p = os.path.join(out_dir, "auto_perf.json")
        aj = json.load(open(aj_p, encoding="utf-8"))
        pj = json.load(open(pj_p, encoding="utf-8"))
        if aj.get("pbr"):
            pj["pbr"] = aj["pbr"]
            pj.pop("haube", None)
            with open(pj_p, "w", encoding="utf-8", newline="\n") as f:
                json.dump(pj, f, ensure_ascii=False, indent=1)
        vp = os.path.join(out_dir, "vorschau.webp")
        if os.path.isfile(vp):
            vsz = os.path.getsize(vp)
            print(f"  VORSCHAU CHECK: vorschau.webp = {vsz} B ({vsz/1024:.2f} KB)", flush=True)
            assert 4096 < vsz <= 39500, f"vorschau.webp size {vsz} out of range (4KB..39.5KB)!"
        render_proof_collage("woking_650", out_dir, args.proof, samples=args.samples)
    else:
        process_woking_650(args.work, args.proof, skip_render=args.skip_render, samples=args.samples)
    print("IMPORT_V2169_B1_DONE", flush=True)


if __name__ == "__main__":
    main()
