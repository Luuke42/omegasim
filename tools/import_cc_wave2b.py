#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.1.60 — Costa Corsa Wave 2B 3-Car Sketchfab Importer (Blender 5.3):
  1. dune4x4 — Canyon 4x4 Open-Top           [2007 Jeep Wrangler Rubicon, Ddiaz Design, CC BY-NC-SA 4.0]
  2. g63ram  — Alpenkraft V8 Bullbar (2020)  [2020 Mercedes-Benz G-Class AMG G 63, Ddiaz Design, CC BY-NC-SA 4.0]
  3. bajatrx — Baja Apex V8 Pickup (2021)    [2021 Ram 1500 TRX, Ddiaz Design, CC BY-NC-SA 4.0]

Reuses proven v2.1.60 helpers from tools/import_costa_corsa_cars.py, tools/import_downloads_autos.py,
tools/bin_kompakt.py, tools/blender/cycles_utils.py, and tools/vr_cockpit_waveA_gt3.py.

Features:
- Blender 5.3 corner_normals preservation (zero normal ripples on body panels!).
- 100% undecimated karosserie with Smart-UV temp-copy projection for crisp 3D BVH PBR baking.
- Single shared undecimated silky-round offroad/Baja unit wheel grounded flush at Y=0.0 (bodenfreiheit=0.0).
- 100% trademark-free visual debranding (meshes + textures: ALL Jeep/Rubicon/Trail Rated, Mercedes
  3-pointed stars/AMG/G 63/V8 Biturbo/Schöckl/headlight text, RAM/TRX/1500/Supercharged/Bilstein/
  Harman-Kardon/Goodyear/Wrangler logos stripped; plates -> CC-4X, CC-20, CC-21).
- 100% undecimated native Sketchfab 3D interior in cockpit.bin (k16 <= 900 KB) with cleanly isolated
  multi-material native rotating steering wheel (gruppe='lenkrad' + exact PCA pivot/axis/radius) and
  live 24-segment superellipse mirrors (spiegel_l/r/m).
- Modern roles ONLY (karosserie, glas, scheinwerferglas, scheinwerfer, ruecklicht, rad, anbau) — ZERO rolle='licht'.
- Strict budgets: auto.bin <= 2.2 MB, auto_perf.bin (k16) <= 900 KB, cockpit.bin (k16) <= 900 KB, all .webp <= 1024px.

Run via Blender 5.3:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background \
    --python tools/import_cc_wave2b.py -- \
    --work <dir_with_glbs> --proof-dir <proof_dir> [--only dune4x4,g63ram,bajatrx]
"""
import argparse
import io
import json
import math
import os
import re
import sys

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image, ImageDraw, ImageOps

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
if HERE not in sys.path:
    sys.path.insert(0, HERE)
if os.path.join(HERE, "blender") not in sys.path:
    sys.path.insert(0, os.path.join(HERE, "blender"))

import import_downloads_autos as base
import import_costa_corsa_cars as cc
import bin_kompakt
import cycles_utils
import vr_cockpit_waveA_gt3 as waveA

base.MAX_TEX = 1024
AUTOS_DIR = os.path.join(REPO, "img", "autos")

DEFAULT_WORK = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e\scratch\cc_cars_work2b"
)
DEFAULT_PROOF = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e\scratch\cc_cars_proof2b"
)


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", default=DEFAULT_WORK)
    ap.add_argument("--proof-dir", default=DEFAULT_PROOF)
    ap.add_argument("--only", default="dune4x4,g63ram,bajatrx")
    ap.add_argument("--skip-render", action="store_true")
    ap.add_argument("--samples", type=int, default=32)
    return ap.parse_args(argv)


def _split_islands_collect_all_pts(obj, island_pred, pca_pred=None):
    """Like cc._split_islands_predicate, but collects ALL unique vertices from matched islands
    (optionally filtered by pca_pred) so multi-piece steering wheel rims yield exact 360-deg PCA!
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
    pca_pts = []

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
        pts = [cc._bl_to_app(v.co) for cf in comp for v in cf.verts]
        lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
        hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
        ctr = (lo + hi) * 0.5
        sz = hi - lo
        if island_pred(len(comp), ctr, sz, lo, hi):
            matched_faces.extend(comp)
            if pca_pred is None or pca_pred(len(comp), ctr, sz, lo, hi):
                uniq_v = {v.index: cc._bl_to_app(v.co) for cf in comp for v in cf.verts}
                pca_pts.extend(uniq_v.values())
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
        me_q = bpy.data.meshes.new(f"{obj.name[:32]}_{suffix}")
        bm_q.to_mesh(me_q)
        if mat:
            me_q.materials.append(mat)
        ob_q = bpy.data.objects.new(f"{obj.name[:32]}_{suffix}", me_q)
        bpy.context.collection.objects.link(ob_q)
        ob_q.matrix_world = Matrix.Identity(4)
        bm_q.free()
        return ob_q

    ob_m = _build_sub(matched_faces, "m")
    ob_r = _build_sub(rem_faces, "r")
    bm_src.free()
    return ob_m, ob_r, pca_pts


def _strip_islands_by_pred(obj, drop_pred, label=""):
    """Removes matching connected-component islands from a mesh object in world space."""
    dropped, kept, _ = _split_islands_collect_all_pts(obj, drop_pred)
    n_drop = len(dropped.data.polygons) if dropped is not None else 0
    if dropped is not None:
        bpy.data.objects.remove(dropped, do_unlink=True)
    if n_drop > 0:
        print(f"  [DEBRAND-3D] {label}: stripped {n_drop} badge/emblem polys from {obj.name[:44]}", flush=True)
    if kept is None:
        obj.hide_render = True
        obj.hide_viewport = True
        return None
    kept["_cc_role"] = obj.get("_cc_role", "anbau")
    obj.hide_render = True
    obj.hide_viewport = True
    return kept


def _clone_object(obj, new_name):
    me = obj.data.copy()
    ob = bpy.data.objects.new(new_name, me)
    ob.matrix_world = obj.matrix_world.copy()
    bpy.context.collection.objects.link(ob)
    if "_cc_role" in obj:
        ob["_cc_role"] = obj["_cc_role"]
    return ob


def _filter_triangles_bbox_app(E, I, drop_fn, label=""):
    """Filters triangles from (E, I) in OmegaSim app coords without touching Blender split normals!"""
    tris = np.asarray(I, dtype=np.uint32).reshape(-1, 3)
    ctrs = (E[tris[:, 0], :3] + E[tris[:, 1], :3] + E[tris[:, 2], :3]) / 3.0
    mask_drop = drop_fn(ctrs[:, 0], ctrs[:, 1], ctrs[:, 2])
    n_drop = int(np.sum(mask_drop))
    if n_drop == 0:
        return E, I
    keep_tris = tris[~mask_drop]
    if len(keep_tris) == 0:
        return None, None
    uniq, inv = np.unique(keep_tris.ravel(), return_inverse=True)
    print(f"  [DEBRAND-3D] {label}: filtered {n_drop} badge tris while preserving 100% factory split normals!", flush=True)
    return E[uniq], inv.astype(np.uint32)


def _make_plate_image(plate_text, eu_strip=True, flip_v=True):
    pl = Image.new("RGB", (512, 256), (238, 238, 234))
    dp = ImageDraw.Draw(pl)
    dp.rectangle([8, 8, 503, 247], outline=(24, 28, 34), width=8)
    x_start = 16
    avail_w = 480
    if eu_strip:
        dp.rectangle([12, 12, 68, 243], fill=(26, 62, 144))
        x_start = 76
        avail_w = 420
    f_big = cc._font(112)
    bb = dp.textbbox((0, 0), plate_text, font=f_big)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    tx = x_start + (avail_w - tw) // 2 - bb[0]
    ty = (256 - th) // 2 - bb[1]
    dp.text((tx, ty), plate_text, font=f_big, fill=(20, 22, 26))
    return ImageOps.flip(pl) if flip_v else pl


def _make_rear_plate_object(name, app_ctr, width_m, height_m, mat_name):
    """Creates a crisp vertical rear license plate quad facing -Z (rearward) in Blender coords."""
    cx, cy, cz = app_ctr
    hw, hh = width_m * 0.5, height_m * 0.5
    # In OmegaSim (+X left, +Y up, +Z front), looking at the rear from -Z:
    # viewer's left is -X, viewer's right is +X, up is +Y.
    # Winding for outward normal -Z_app (+Y_bl): BL(-X,-Y) -> BR(+X,-Y) -> TR(+X,+Y) -> TL(-X,+Y)
    # Wait: cross(BR-BL, TR-BL) = cross((+2hw, 0, 0), (+2hw, +2hh, 0)) = (0, 0, +4*hw*hh) = +Z_app!
    # So for -Z_app outward normal, reverse winding: BR(+X,-Y) -> BL(-X,-Y) -> TL(-X,+Y) -> TR(+X,+Y)!
    # Check UV: viewer looking at rear sees -X on left (u=0) and +X on right (u=1), top at v=1 (Blender UV)!
    verts_app = [
        (cx + hw, cy - hh, cz),  # bottom-right (u=1, v=0)
        (cx - hw, cy - hh, cz),  # bottom-left  (u=0, v=0)
        (cx - hw, cy + hh, cz),  # top-left     (u=0, v=1)
        (cx + hw, cy + hh, cz),  # top-right    (u=1, v=1)
    ]
    uvs = [(1.0, 0.0), (0.0, 0.0), (0.0, 1.0), (1.0, 1.0)]
    bm = bmesh.new()
    uv_l = bm.loops.layers.uv.new("UVMap")
    vs = [bm.verts.new(cc._app_to_bl(v)) for v in verts_app]
    f = bm.faces.new(vs)
    f.smooth = False
    for lp, uv in zip(f.loops, uvs):
        lp[uv_l].uv = uv
    bm.normal_update()
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    mat = bpy.data.materials.new(mat_name)
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    ob["_cc_role"] = "anbau"
    return ob


def _clean_tex_slug(cid, mat_name):
    """Creates a short, unique, 100% trademark-free texture filename slug per car/material,
    avoiding the 40-char truncation collisions in base.export_material_texture!"""
    ml = mat_name.lower()
    # Strip long Sketchfab/CSR2 brand prefixes cleanly
    ml = re.sub(r"^m?mercedesamg_g63suvrewardrecycled_2020_?", "", ml)
    ml = re.sub(r"^ram_1500trx_2021_?", "", ml)
    ml = re.sub(r"^jmat_", "", ml)
    ml = re.sub(r"_material1?$", "", ml)
    ml = re.sub(r"calliperscalliper", "caliper", ml)
    ml = re.sub(r"wheel1a_3d_3dwhee[a-z0-9_]*", "wheel1a", ml)
    ml = re.sub(r"manufacturerplatea[a-z0-9_]*", "plate", ml)
    ml = re.sub(r"interiortillingcol[a-z0-9_]*", "leather_brown", ml)
    ml = re.sub(r"interiortillinga?", "interiortilling", ml)
    ml = re.sub(r"[^a-z0-9_]+", "_", ml).strip("_")
    pfx = {"dune4x4": "dune", "g63ram": "g63", "bajatrx": "trx"}.get(cid, cid)
    return f"tx_{pfx}_{ml[:32] or 'mat'}.webp"


def _export_mat_tex_clean(cid, mat, out_dir, tex_cache):
    """Collision-free <=1024px WebP texture exporter using clean brand-free filenames."""
    if mat is None:
        return cc._ensure_solid_tex(out_dir, "tx_solid_default.webp", (152, 152, 152, 255))
    if mat.name in tex_cache:
        return tex_cache[mat.name]

    fname = _clean_tex_slug(cid, mat.name)
    # Guarantee uniqueness if two different Blender materials somehow map to the same slug
    used_names = set(tex_cache.values())
    if fname in used_names:
        stem = fname[:-5]
        k = 2
        while f"{stem}_{k}.webp" in used_names:
            k += 1
        fname = f"{stem}_{k}.webp"

    base_col = (0.72, 0.72, 0.72, 1.0)
    src_img = None
    if getattr(mat, "node_tree", None):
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

    out_p = os.path.join(out_dir, fname)
    if src_img is not None:
        try:
            pil = None
            if src_img.packed_file and src_img.packed_file.data:
                pil = Image.open(io.BytesIO(bytes(src_img.packed_file.data)))
            elif src_img.filepath:
                fp = bpy.path.abspath(src_img.filepath)
                if os.path.isfile(fp):
                    pil = Image.open(fp)
            if pil is None and src_img.size[0] > 0 and src_img.size[1] > 0:
                w, h = src_img.size[0], src_img.size[1]
                arr = np.flipud(np.array(src_img.pixels[:], dtype=np.float32).reshape(h, w, 4))
                pil = Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8), "RGBA")
            if pil is not None:
                has_a = pil.mode in ("RGBA", "LA") and pil.convert("RGBA").getextrema()[3][0] < 250
                pil = pil.convert("RGBA" if has_a else "RGB")
                if max(pil.size) > base.MAX_TEX:
                    pil.thumbnail((base.MAX_TEX, base.MAX_TEX), Image.Resampling.LANCZOS)
                if has_a:
                    pil.save(out_p, "WEBP", quality=84, alpha_quality=88, method=5)
                else:
                    pil.save(out_p, "WEBP", quality=84, method=5)
                tex_cache[mat.name] = fname
                return fname
        except Exception as exc:
            print(f"  WARN tex export {mat.name}: {exc}", flush=True)

    def lin2s(c):
        c = max(0.0, min(1.0, float(c)))
        return 12.92 * c if c <= 0.0031308 else 1.055 * (c ** (1.0 / 2.4)) - 0.055

    rgba = (
        int(round(lin2s(base_col[0]) * 255)),
        int(round(lin2s(base_col[1]) * 255)),
        int(round(lin2s(base_col[2]) * 255)),
        255,
    )
    cc._ensure_solid_tex(out_dir, fname, rgba)
    tex_cache[mat.name] = fname
    return fname


def _debrand_textures(cid, out_dir):
    """Pixel-verified 100% trademark-free debranding of ALL exported textures per car."""
    files = os.listdir(out_dir)

    def find_tex(*subs):
        for fn in files:
            fl = fn.lower()
            if fl.endswith(".webp") and all(s in fl for s in subs):
                return os.path.join(out_dir, fn)
        return None

    if cid == "dune4x4":
        # 1. JMAT_Details_EXT1: wipe giant "Jeep" lettering [0..1, 0..0.30] + "TRAIL RATED 4x4" [0..0.55, 0.46..1.0]
        p_ext = find_tex("details_ext1")
        if p_ext:
            im = Image.open(p_ext).convert("RGB")
            W, H = im.size
            d = ImageDraw.Draw(im)
            d.rectangle([0, 0, W, int(H * 0.30)], fill=(26, 28, 32))
            d.rectangle([0, int(H * 0.46), int(W * 0.56), H], fill=(26, 28, 32))
            im.save(p_ext, "WEBP", quality=90, method=6)
            print(f"  [DEBRAND] {cid}: cleaned Jeep/Trail Rated on {os.path.basename(p_ext)}", flush=True)

        # 2. JMAT_Details_INT1: wipe "Jeep" on steering wheel horn pad [0.25..0.52, 0.06..0.24]
        p_int = find_tex("details_int1")
        assert p_int, f"{cid}: details_int1 texture not found in {files}"
        im = Image.open(p_int).convert("RGB")
        W, H = im.size
        d = ImageDraw.Draw(im)
        # Sample surrounding horn-pad dark charcoal grey at (0.65, 0.14)
        bg_px = im.getpixel((int(W * 0.65), int(H * 0.14)))
        d.rectangle([int(W * 0.25), int(H * 0.06), int(W * 0.52), int(H * 0.23)], fill=bg_px)
        im.save(p_int, "WEBP", quality=90, method=6)
        print(f"  [DEBRAND] {cid}: wiped steering-wheel Jeep logo on {os.path.basename(p_int)} (fill={bg_px})", flush=True)

        # 3. Rear CC-4X license plate texture
        p_pl = os.path.join(out_dir, "tx_dune4x4_plate.webp")
        _make_plate_image("CC-4X", eu_strip=False, flip_v=False).save(p_pl, "WEBP", quality=92, method=6)
        print(f"  [DEBRAND] {cid}: generated clean rear plate tx_dune4x4_plate.webp -> CC-4X", flush=True)

    elif cid == "g63ram":
        # 1. Wheel1A: wipe top-left Mercedes 3-pointed star, left "///AMG" spoke text, and Goodyear/Eagle F1 sidewall!
        p_wh = find_tex("wheel1a")
        assert p_wh, f"{cid}: wheel1a texture not found in {files}"
        im = Image.open(p_wh).convert("RGB")
        arr = np.asarray(im, dtype=np.float32)
        H, W = arr.shape[:2]
        yy, xx = np.mgrid[0:H, 0:W]
        # Tire ring center is at (0.50*W, 0.50*H)
        rr = np.hypot((xx - W * 0.50) / W, (yy - H * 0.50) / H)
        right_sw = (xx > W * 0.90)
        bot_clip = (yy > H * 0.90) & (xx > W * 0.25) & (xx < W * 0.42)
        sidewall = (rr > 0.225) & (rr < 0.388) & (~right_sw) & (~bot_clip)
        arr[sidewall] = [28.0, 30.0, 33.0]
        im_w = Image.fromarray(arr.astype(np.uint8), "RGB")
        dw = ImageDraw.Draw(im_w)
        # Wipe top-left wheel center-cap Mercedes 3-pointed star [0..0.255, 0..0.255] -> clean dark satin cap + subtle alloy ring
        dw.rectangle([0, 0, int(W * 0.255), int(H * 0.255)], fill=(30, 32, 36))
        cx, cy = int(W * 0.133), int(H * 0.133)
        r_cap = int(W * 0.095)
        dw.ellipse([cx - r_cap, cy - r_cap, cx + r_cap, cy + r_cap], fill=(38, 40, 44), outline=(120, 124, 130), width=3)
        # Wipe left "///AMG" spoke lettering [0..0.145, 0.26..0.90] -> matching dark satin rim grey
        dw.rectangle([0, int(H * 0.26), int(W * 0.145), int(H * 0.90)], fill=(38, 40, 44))
        im_w.save(p_wh, "WEBP", quality=88, method=6)
        print(f"  [DEBRAND] {cid}: cleaned wheel star, AMG spoke text & tire sidewall on {os.path.basename(p_wh)}", flush=True)

        # 2. TexturedA: wipe top-left giant Mercedes 3-pointed star [0..0.275, 0..0.275] & Goodyear sidewall!
        p_tx = find_tex("textureda")
        if p_tx:
            im = Image.open(p_tx).convert("RGB")
            arr = np.asarray(im, dtype=np.float32)
            H, W = arr.shape[:2]
            yy, xx = np.mgrid[0:H, 0:W]
            rr = np.hypot((xx - W * 0.50) / W, (yy - H * 0.50) / H)
            right_sw = (xx > W * 0.80) & (yy < H * 0.28)
            sidewall = (rr > 0.225) & (rr < 0.388) & (~right_sw)
            arr[sidewall] = [28.0, 30.0, 33.0]
            im_t = Image.fromarray(arr.astype(np.uint8), "RGB")
            dt = ImageDraw.Draw(im_t)
            dt.rectangle([0, 0, int(W * 0.275), int(H * 0.275)], fill=(34, 36, 40))
            im_t.save(p_tx, "WEBP", quality=88, method=6)
            print(f"  [DEBRAND] {cid}: wiped star & tire text on {os.path.basename(p_tx)}", flush=True)

        # 3. LightA: wipe "MERCEDES-BENZ" strip inside headlight housing [0..0.80, 0.48..0.585]!
        p_lt = find_tex("lighta")
        assert p_lt, f"{cid}: lighta texture not found in {files}"
        im = Image.open(p_lt).convert("RGB")
        W, H = im.size
        dl = ImageDraw.Draw(im)
        dl.rectangle([0, int(H * 0.482), int(W * 0.775), int(H * 0.585)], fill=(28, 30, 34))
        im.save(p_lt, "WEBP", quality=90, method=6)
        print(f"  [DEBRAND] {cid}: wiped MERCEDES-BENZ text inside headlight on {os.path.basename(p_lt)}", flush=True)

        # 4. EngineA: wipe "Mercedes-Benz Oil recommended" [0.50..1.0, 0.84..1.0] + yellow cap ring [0.66..1.0, 0.13..0.44]
        p_eng = find_tex("enginea")
        if p_eng:
            im = Image.open(p_eng).convert("RGB")
            W, H = im.size
            de = ImageDraw.Draw(im)
            de.rectangle([int(W * 0.50), int(H * 0.84), W, H], fill=(28, 30, 34))
            de.rectangle([int(W * 0.66), int(H * 0.13), W, int(H * 0.44)], fill=(34, 36, 40))
            im.save(p_eng, "WEBP", quality=88, method=6)
            print(f"  [DEBRAND] {cid}: cleaned engine plaques on {os.path.basename(p_eng)}", flush=True)

        # 5. ManufacturerPlateA: replace "///AMG" with clean EU plate "CC-20"
        p_plt = find_tex("plate")
        assert p_plt, f"{cid}: license plate texture not found in {files}"
        _make_plate_image("CC-20", eu_strip=True, flip_v=True).save(p_plt, "WEBP", quality=92, method=6)
        print(f"  [DEBRAND] {cid}: replaced license plate {os.path.basename(p_plt)} -> CC-20", flush=True)

    elif cid == "bajatrx":
        # 1. Wheel1A: wipe "GOOD YEAR / WRANGLER" sidewall cleanly
        p_wh = find_tex("wheel1a")
        assert p_wh, f"{cid}: wheel1a texture not found in {files}"
        im = Image.open(p_wh).convert("RGB")
        arr = np.asarray(im, dtype=np.float32)
        H, W = arr.shape[:2]
        yy, xx = np.mgrid[0:H, 0:W]
        rr = np.hypot((xx - W * 0.50) / W, (yy - H * 0.50) / H)
        top_sw = (yy < H * 0.12) | ((xx > W * 0.72) & (yy < H * 0.28))
        sidewall = (rr > 0.205) & (rr < 0.405) & (~top_sw)
        arr[sidewall] = [28.0, 30.0, 33.0]
        Image.fromarray(arr.astype(np.uint8), "RGB").save(p_wh, "WEBP", quality=88, method=6)
        print(f"  [DEBRAND] {cid}: cleaned Goodyear/Wrangler sidewall on {os.path.basename(p_wh)}", flush=True)

        # 2. InteriorA: wipe red "TRX", silver "TRX", "harman/kardon", bottom-right red "TRX"
        p_int = find_tex("interiora")
        assert p_int, f"{cid}: interiora texture not found in {files}"
        im = Image.open(p_int).convert("RGB")
        W, H = im.size
        di = ImageDraw.Draw(im)
        di.rectangle([int(W * 0.295), int(H * 0.375), int(W * 0.740), int(H * 0.470)], fill=(22, 24, 28))
        di.rectangle([int(W * 0.395), int(H * 0.760), int(W * 0.635), int(H * 0.808)], fill=(24, 26, 30))
        di.rectangle([int(W * 0.480), int(H * 0.812), int(W * 0.765), int(H * 0.858)], fill=(22, 24, 28))
        di.rectangle([int(W * 0.790), int(H * 0.810), W, int(H * 0.862)], fill=(22, 24, 28))
        im.save(p_int, "WEBP", quality=90, method=6)
        print(f"  [DEBRAND] {cid}: cleaned TRX & Harman/Kardon logos on {os.path.basename(p_int)}", flush=True)

        # 3. LightA: wipe "RAM" embossed on headlight bezel [0.20..0.44, 0.29..0.37]
        p_lt = find_tex("lighta")
        assert p_lt, f"{cid}: lighta texture not found in {files}"
        im = Image.open(p_lt).convert("RGB")
        W, H = im.size
        dl = ImageDraw.Draw(im)
        bezel_col = im.getpixel((int(W * 0.14), int(H * 0.33)))
        dl.rectangle([int(W * 0.205), int(H * 0.292), int(W * 0.430), int(H * 0.368)], fill=bezel_col)
        im.save(p_lt, "WEBP", quality=90, method=6)
        print(f"  [DEBRAND] {cid}: wiped RAM bezel text on {os.path.basename(p_lt)}", flush=True)

        # 4. Grille7A: wipe "RAM" emblem [0.06..0.80, 0.36..0.64]
        p_g7 = find_tex("grille7a")
        if p_g7:
            im = Image.open(p_g7).convert("RGB")
            W, H = im.size
            dg = ImageDraw.Draw(im)
            bg_c = im.getpixel((int(W * 0.10), int(H * 0.15)))
            dg.rectangle([int(W * 0.06), int(H * 0.36), int(W * 0.82), int(H * 0.64)], fill=bg_c)
            im.save(p_g7, "WEBP", quality=88, method=6)
            print(f"  [DEBRAND] {cid}: wiped RAM text on {os.path.basename(p_g7)}", flush=True)

        # 5. EngineA: wipe top "TRX" [0..1, 0..0.18] and bottom-right yellow sticker [0.63..1.0, 0.60..1.0]
        p_eng = find_tex("enginea")
        if p_eng:
            im = Image.open(p_eng).convert("RGB")
            W, H = im.size
            de = ImageDraw.Draw(im)
            de.rectangle([0, 0, W, int(H * 0.18)], fill=(30, 32, 36))
            de.rectangle([int(W * 0.63), int(H * 0.60), W, H], fill=(30, 32, 36))
            im.save(p_eng, "WEBP", quality=88, method=6)
            print(f"  [DEBRAND] {cid}: wiped TRX engine logos on {os.path.basename(p_eng)}", flush=True)

        # 6. ManufacturerPlateA: replace "RAM" with clean US-style plate "CC-21"
        p_plt = find_tex("plate")
        assert p_plt, f"{cid}: license plate texture not found in {files}"
        _make_plate_image("CC-21", eu_strip=False, flip_v=True).save(p_plt, "WEBP", quality=92, method=6)
        print(f"  [DEBRAND] {cid}: replaced license plate {os.path.basename(p_plt)} -> CC-21", flush=True)


def _make_configs(work_dir):
    return {
        "dune4x4": {
            "id": "dune4x4",
            "name": "Canyon 4x4 Open-Top",
            "orig_title": "2007 Jeep Wrangler Rubicon",
            "author": "Ddiaz Design",
            "author_url": "https://sketchfab.com/ddiaz-design",
            "viewer_url": "https://sketchfab.com/3d-models/2007-jeep-wrangler-rubicon-a50b83c3f6554230818a9a7a93587c37",
            "quelle": "Sketchfab: 2007 Jeep Wrangler Rubicon by Ddiaz Design (a50b83c3f6554230818a9a7a93587c37)",
            "lizenz": "CC BY-NC-SA 4.0 (siehe LIZENZ.txt)",
            "license_full": "CC Attribution-NonCommercial-ShareAlike 4.0 International (CC BY-NC-SA 4.0)",
            "src": os.path.join(work_dir, "dune4x4.glb"),
            "target_len": 4.220,
            "paint_rgb": (208, 72, 18),
            "mu": 1.06,
            "haube": {"vor": 0.56, "hoch": 1.38},
            "vr_eye": [0.371, 1.505, -0.340],
            "cockpit_fov": 68,
            "cockpit_neig": 3.8,
            "sw_faktor": 3.2,
            "mirrors": {
                "L": (0.899, 1.356, 0.289, 0.086, 0.074, 18.0, 2.8, 0.0, [0.990, 1.356, 0.265]),
                "R": (-0.899, 1.356, 0.289, 0.086, 0.074, -18.0, 2.8, 0.0, [-0.990, 1.356, 0.265]),
                "M": (0.000, 1.630, 0.238, 0.118, 0.028, -5.0, 2.6, 0.0, [0.0, 1.66, -2.08]),
            },
            "lichter": {
                "front": [[0.48, 0.99, 1.79, 0.13], [-0.48, 0.99, 1.79, 0.13]],
                "rueck": [[0.72, 1.04, -1.81, 0.12], [-0.72, 1.04, -1.81, 0.12]],
                "brems": [[0.72, 1.04, -1.81, 0.14], [-0.72, 1.04, -1.81, 0.14]],
            },
            "physik": {
                "masse": 1820.0, "gefedert": 1650.0, "schwerpunktHoehe": 0.58,
                "a": 1.18, "b": 1.30, "massenVerteilung": 0.55,
                "lenkGrad": 44.0, "bremsVorn": 0.60,
                "cw": 0.54, "cx": 0.54, "stirnflaeche": 2.72,
                "abtrieb": 0.02, "auftriebVorn": 0.02, "auftriebHinten": 0.04,
                "fluegelVorn": 0.0, "fluegelHinten": 0.0,
                "leistungKw": 210.0, "antrieb": "awd",
                "leerlauf": 780.0, "begrenzer": 6200.0,
                "feder": {
                    "vorn": {"k": 50000, "druck": 4800, "zug": 6400, "weg": 0.20, "stab": 14500},
                    "hinten": {"k": 56000, "druck": 5200, "zug": 7000, "weg": 0.20, "stab": 11500},
                },
            },
            "steckbrief": {
                "charakter": {
                    "de": "Offener 4x4-Canyon-Geländewagen mit abgenommenem Verdeck, massivem Überrollbügel, langem Schraubenfederweg und grobstolligen Geländereifen für Felsen, Dünen und Küstenpisten.",
                    "en": "Open-top 4x4 canyon off-roader with exposed roll bar, long-travel coil suspension and chunky mud-terrain rubber built for rocks, dunes and coastal trails.",
                    "es": "Todoterreno 4x4 descapotable con barra antivuelco, suspensión de largo recorrido y neumáticos de tacos para rocas, dunas y pistas costeras.",
                },
                "motor": {
                    "de": "3,8 l V6 4x4 (286 PS / 210 kW)",
                    "en": "3.8 L V6 4x4 (286 hp / 210 kW)",
                    "es": "3,8 L V6 4x4 (286 CV / 210 kW)",
                },
                "daten": {"hubraum": 3.8, "ps": 286},
            },
        },
        "g63ram": {
            "id": "g63ram",
            "name": "Alpenkraft V8 Bullbar (2020)",
            "orig_title": "2020 Mercedes-Benz G-Class AMG G 63",
            "author": "Ddiaz Design",
            "author_url": "https://sketchfab.com/ddiaz-design",
            "viewer_url": "https://sketchfab.com/3d-models/2020-mercedes-benz-g-class-amg-g-63-64db1862be754722bbf4f23695bf06a5",
            "quelle": "Sketchfab: 2020 Mercedes-Benz G-Class AMG G 63 by Ddiaz Design (64db1862be754722bbf4f23695bf06a5)",
            "lizenz": "CC BY-NC-SA 4.0 (siehe LIZENZ.txt)",
            "license_full": "CC Attribution-NonCommercial-ShareAlike 4.0 International (CC BY-NC-SA 4.0)",
            "src": os.path.join(work_dir, "g63ram.glb"),
            "target_len": 4.873,
            "paint_rgb": (92, 98, 72),
            "mu": 1.10,
            "haube": {"vor": 0.85, "hoch": 1.44},
            "vr_eye": [0.391, 1.565, -0.100],
            "cockpit_fov": 68,
            "cockpit_neig": 4.5,
            "sw_faktor": 3.0,
            "mirrors": {
                "L": (0.972, 1.312, 0.556, 0.072, 0.056, 16.0, 2.8, 0.0, [1.080, 1.312, 0.520]),
                "R": (-0.972, 1.312, 0.556, 0.072, 0.056, -16.0, 2.8, 0.0, [-1.080, 1.312, 0.520]),
                "M": (0.008, 1.665, 0.416, 0.104, 0.025, -5.0, 4.0, 0.0, [0.0, 1.72, -2.18]),
            },
            "lichter": {
                "front": [[0.626, 0.887, 2.15, 0.13], [-0.626, 0.887, 2.15, 0.13]],
                "rueck": [[0.702, 0.735, -2.07, 0.12], [-0.702, 0.735, -2.07, 0.12]],
                "brems": [[0.702, 0.735, -2.07, 0.14], [-0.702, 0.735, -2.07, 0.14]],
            },
            "physik": {
                "masse": 2485.0, "gefedert": 2260.0, "schwerpunktHoehe": 0.66,
                "a": 1.42, "b": 1.47, "massenVerteilung": 0.52,
                "lenkGrad": 42.0, "bremsVorn": 0.60,
                "cw": 0.54, "cx": 0.54, "stirnflaeche": 3.26,
                "abtrieb": 0.03, "auftriebVorn": 0.02, "auftriebHinten": 0.04,
                "fluegelVorn": 0.0, "fluegelHinten": 0.0,
                "leistungKw": 430.0, "antrieb": "awd",
                "leerlauf": 750.0, "begrenzer": 6800.0,
                "feder": {
                    "vorn": {"k": 78000, "druck": 6800, "zug": 9600, "weg": 0.16, "stab": 24000},
                    "hinten": {"k": 86000, "druck": 7400, "zug": 10400, "weg": 0.16, "stab": 19000},
                },
            },
            "steckbrief": {
                "charakter": {
                    "de": "Kantiger Luxus-4x4-Geländewagen mit massivem Stahl-Frontschutzbügel, Biturbo-V8-Schub, Seitenauspuff und zweifarbigem Sattelbraun-Leder-Interieur.",
                    "en": "Boxy twin-turbo V8 luxury 4x4 armed with a heavy-duty steel front bullbar, side-exit exhausts and a two-tone saddle-leather & carbon cabin.",
                    "es": "Todoterreno 4x4 de lujo con defensa frontal de acero, empuje V8 biturbo, escapes laterales e interior bitono de cuero y carbono.",
                },
                "motor": {
                    "de": "4,0 l V8 Biturbo 4x4 (585 PS / 430 kW)",
                    "en": "4.0 L Twin-Turbo V8 4x4 (585 hp / 430 kW)",
                    "es": "4,0 L V8 Biturbo 4x4 (585 CV / 430 kW)",
                },
                "daten": {"hubraum": 4.0, "ps": 585},
            },
        },
        "bajatrx": {
            "id": "bajatrx",
            "name": "Baja Apex V8 Pickup (2021)",
            "orig_title": "2021 Ram 1500 TRX",
            "author": "Ddiaz Design",
            "author_url": "https://sketchfab.com/ddiaz-design",
            "viewer_url": "https://sketchfab.com/3d-models/2021-ram-1500-trx-372fbf37230c46eca1997841bfaf0758",
            "quelle": "Sketchfab: 2021 Ram 1500 TRX by Ddiaz Design (372fbf37230c46eca1997841bfaf0758)",
            "lizenz": "CC BY-NC-SA 4.0 (siehe LIZENZ.txt)",
            "license_full": "CC Attribution-NonCommercial-ShareAlike 4.0 International (CC BY-NC-SA 4.0)",
            "src": os.path.join(work_dir, "bajatrx.glb"),
            "target_len": 5.916,
            "paint_rgb": (14, 88, 178),
            "mu": 1.08,
            "haube": {"vor": 1.48, "hoch": 1.54},
            "vr_eye": [0.476, 1.625, 0.340],
            "cockpit_fov": 68,
            "cockpit_neig": 3.8,
            "sw_faktor": 3.2,
            "mirrors": {
                "L": (1.105, 1.526, 0.996, 0.082, 0.064, 16.0, 2.8, 0.0, [1.260, 1.526, 0.950]),
                "R": (-1.105, 1.526, 0.996, 0.082, 0.064, -16.0, 2.8, 0.0, [-1.260, 1.526, 0.950]),
                "M": (0.000, 1.752, 0.946, 0.108, 0.026, -5.0, 2.6, 0.0, [0.0, 1.80, -2.92]),
            },
            "lichter": {
                "front": [[0.764, 1.118, 2.58, 0.14], [-0.764, 1.118, 2.58, 0.14]],
                "rueck": [[0.871, 1.184, -2.72, 0.13], [-0.871, 1.184, -2.72, 0.13]],
                "brems": [[0.871, 1.184, -2.72, 0.15], [-0.871, 1.184, -2.72, 0.15]],
            },
            "physik": {
                "masse": 2880.0, "gefedert": 2580.0, "schwerpunktHoehe": 0.72,
                "a": 1.65, "b": 2.04, "massenVerteilung": 0.56,
                "lenkGrad": 41.0, "bremsVorn": 0.58,
                "cw": 0.56, "cx": 0.56, "stirnflaeche": 3.85,
                "abtrieb": 0.02, "auftriebVorn": 0.02, "auftriebHinten": 0.04,
                "fluegelVorn": 0.0, "fluegelHinten": 0.0,
                "leistungKw": 523.0, "antrieb": "awd",
                "leerlauf": 720.0, "begrenzer": 6500.0,
                "feder": {
                    "vorn": {"k": 72000, "druck": 6200, "zug": 8800, "weg": 0.22, "stab": 18000},
                    "hinten": {"k": 78000, "druck": 6800, "zug": 9600, "weg": 0.22, "stab": 15000},
                },
            },
            "steckbrief": {
                "charakter": {
                    "de": "Brachialer Baja-Kompressor-V8-Pickup mit Breitbau-Kotflügeln, 35-Zoll-Geländereifen, extralangem Wüsten-Federweg und funktioneller Lufthutze.",
                    "en": "Ferocious widebody supercharged V8 Baja desert pickup riding on 35-inch all-terrain tires, ultra-long-travel suspension and functional hood scoop.",
                    "es": "Pickup Baja V8 sobrealimentado de carrocería ancha con neumáticos todoterreno de 35 pulgadas, suspensión de recorrido extralargo y toma de aire en el capó.",
                },
                "motor": {
                    "de": "6,2 l V8 Kompressor 4x4 (711 PS / 523 kW)",
                    "en": "6.2 L Supercharged V8 4x4 (711 hp / 523 kW)",
                    "es": "6,2 L V8 Sobrealimentado 4x4 (711 CV / 523 kW)",
                },
                "daten": {"hubraum": 6.2, "ps": 711},
            },
        },
    }


def _steering_wheel_preds(cid):
    """Returns (sw_pred, pca_pred) in OmegaSim coords (+X left, +Y up, +Z front)."""
    if cid == "dune4x4":
        def sw_pred(nf, c, sz, lo, hi):
            return 0.16 < c.x < 0.58 and 1.08 < c.y < 1.47 and 0.01 < c.z < 0.202 and max(sz) < 0.42
        def pca_pred(nf, c, sz, lo, hi):
            # Two main steering wheel rim halves (198f each!)
            return nf >= 120 and sz.y > 0.28
        return sw_pred, pca_pred

    if cid == "g63ram":
        def sw_pred(nf, c, sz, lo, hi):
            return 0.19 < c.x < 0.60 and 1.12 < c.y < 1.46 and 0.29 < c.z < 0.482 and max(sz) < 0.42
        def pca_pred(nf, c, sz, lo, hi):
            # Outer leather grips (720f/715f) + carbon top/bottom rim arcs (248f/227f)
            return nf >= 200 and (abs(c.x - 0.391) > 0.05 or c.y > 1.38 or c.y < 1.20)
        return sw_pred, pca_pred

    if cid == "bajatrx":
        def sw_pred(nf, c, sz, lo, hi):
            return 0.28 < c.x < 0.67 and 1.21 < c.y < 1.58 and 0.79 < c.z < 0.985 and max(sz) < 0.42
        def pca_pred(nf, c, sz, lo, hi):
            # Suede left/right rim grips (586f each) + top/bottom leather rim (632f/280f)
            return nf >= 260 and (abs(c.x - 0.476) > 0.09 or c.y > 1.50 or c.y < 1.29)
        return sw_pred, pca_pred

    return (lambda *a: False), (lambda *a: False)


def _is_interior_source(cid, o):
    nl = o.name.lower()
    ml = cc._mat_name(o).lower()
    if cid == "dune4x4":
        return "sm_interior_" in nl and "carpaint" not in ml
    if cid == "g63ram":
        return any(k in nl for k in ("interior_geo", "interiortilling", "seatbelt_geo", "carbon1_geo", "grille6_geo"))
    if cid == "bajatrx":
        return any(k in nl for k in (
            "interior_geo", "interiortilling", "seatbelt_geo",
            "carbon1_geo", "carbon1m_geo", "grille1_geo", "grille4_geo", "grille5_geo", "grille9_geo",
        ))
    return False


def _may_contain_sw_parts(cid, o):
    """Exterior/shared meshes that ALSO hold steering-wheel rim/trim islands."""
    nl = o.name.lower()
    if cid == "g63ram":
        return "coloured_geo" in nl
    return False


def _drop_or_initial_role(cid, o):
    nm = o.name
    nl = nm.lower()
    mn = cc._mat_name(o)
    ml = mn.lower()

    if nl.startswith("icosphere") or not mn:
        return None
    if any(k in nl or k in ml for k in ("rim_blur", "ground_ao", "shadow_plane", "internal_ground")):
        return None

    if cid == "dune4x4":
        if "carpaint" in ml:
            return "karosserie"
        if "glass1" in ml:
            return "scheinwerferglas" if "frontkit" in nl else "glas"
        if "lights1" in ml:
            return "scheinwerfer" if "frontkit" in nl else "ruecklicht"
        return "anbau"

    if cid == "g63ram":
        # Strip ALL trademarked badge/AMG/Schöckl/caliper-decal meshes + duplicate inner glass + hidden underhood!
        if "badgea_material" in ml or "badge_geo" in nl:
            return None
        if mn == "material" or "_sw_0" in nl:
            return None  # 12p giant AMG Carbon1Details badge!
        if "textured2a" in ml or "textured2_geo" in nl:
            return None  # 108p "Schöckl Proved / Mercedes-Benz" B-pillar badges!
        if "textureda" in ml or "textured_geo" in nl:
            return None  # hidden spare tire inside solid cover + speaker bezels (prevents rear-window collapse tris!)
        if "calliper_f45f821" in ml:
            return None  # 4p "AMG" caliper decal!
        if "engine_geo" in nl or "carbon1details_geo" in nl or "grille7_geo" in nl:
            return None  # 100% hidden under solid closed hood
        if "windowinside_geo" in nl and "window_material" in ml:
            return None  # duplicate inner cabin glass
        if "paint_material" in ml:
            return "karosserie"
        if "window_material" in ml:
            return "split_g63_window"
        if ml == "red_glass":
            return "ruecklicht"
        if ml == "orange_glass":
            return "anbau"
        if "lighta_material" in ml:
            return "split_light_body"
        return "anbau"

    if cid == "bajatrx":
        # Strip ALL trademarked RAM/TRX/1500/Supercharged/Bilstein badge & decal meshes + duplicate glass + hidden engine!
        if "badgea_material" in ml or "badge_geo" in nl:
            return None
        if "textureda_material" in ml or "textured_geo" in nl:
            return None  # 63p BILSTEIN / TRX / RAM decals!
        if "engine_geo" in nl:
            return None  # 100% hidden under solid closed hood
        if "windowinside_geo" in nl and "window_material" in ml:
            return None  # duplicate inner cabin glass
        if "paint_material" in ml:
            return "karosserie"
        if "window_material" in ml:
            return "split_trx_window"
        if ml == "red_glass":
            return "ruecklicht"
        if ml == "orange_glass":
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
            parts = cc._split_mesh_by_fn(o, lambda c: "scheinwerfer" if c.y < 0.0 else "ruecklicht")
            for k, po in parts.items():
                po["_cc_role"] = k
                out.append(po)
        elif role == "split_g63_window":
            # G63 (L=4.873m, nose -Y -> z_app=+2.4):
            # Front headlight & hood blinker lenses: y_bl < -1.80 (z_app > 1.80) -> scheinwerferglas
            # Rear reverse/taillight clear lenses: y_bl > 2.00 (z_app < -2.00) -> ruecklicht
            # Side mirror turn signal strips: |x| > 0.94 -> anbau
            # Cabin windshield, sunroof, side & rear windows -> glas
            def g63_w(c):
                if c.y < -1.80:
                    return "scheinwerferglas"
                if c.y > 2.00 and c.z < 1.05:
                    return "ruecklicht"
                if abs(c.x) > 0.94:
                    return "anbau"
                return "glas"
            parts = cc._split_mesh_by_fn(o, g63_w)
            for k, po in parts.items():
                po["_cc_role"] = k
                out.append(po)
        elif role == "split_trx_window":
            # TRX (L=5.916m, nose -Y -> z_app=+2.96):
            # Front headlight & fog lenses: y_bl < -2.30 (z_app > 2.30) -> scheinwerferglas
            # Rear taillight clear lenses: y_bl > 2.50 (z_app < -2.50) -> ruecklicht
            # Tow-mirror turn signal lenses: |x| > 1.05 -> anbau
            # Cabin windshield, side & rear windows -> glas
            def trx_w(c):
                if c.y < -2.30:
                    return "scheinwerferglas"
                if c.y > 2.50:
                    return "ruecklicht"
                if abs(c.x) > 1.05:
                    return "anbau"
                return "glas"
            parts = cc._split_mesh_by_fn(o, trx_w)
            for k, po in parts.items():
                po["_cc_role"] = k
                out.append(po)
        else:
            out.append(o)
    bpy.context.view_layer.update()
    return out


def _strip_3d_emblems(cid, body_objs):
    """Strips embedded 3D brand stars/letters/badges from combined meshes (keeping karosserie untouched!)."""
    out = []
    for o in body_objs:
        nl = o.name.lower()
        ml = cc._mat_name(o).lower()

        if cid == "dune4x4" and "details_ext1" in ml and "frontkit" in nl:
            # Strip 4 front grille 'J e e p' 3D letters + left fender 'TRAIL RATED 4x4' circular badge!
            def dune_badge(nf, c, sz, lo, hi):
                is_jeep = abs(c.x) < 0.12 and 1.04 < c.y < 1.15 and c.z > 1.77 and max(sz) < 0.10
                is_trail = c.x > 0.72 and 0.98 < c.y < 1.12 and 0.55 < c.z < 0.72 and max(sz) < 0.12
                return is_jeep or is_trail
            res = _strip_islands_by_pred(o, dune_badge, "dune4x4 FrontKit EXT1")
            if res is not None:
                out.append(res)
            continue

        if cid == "dune4x4" and "details_mat1" in ml and "rearkit" in nl:
            # Strip 4 large 3D 'J e e p' letters on the rear spare-tire cover (keep flat cover disc intact!)
            def dune_spare_jeep(nf, c, sz, lo, hi):
                return c.z < -2.1095 and abs(c.x) < 0.28 and 0.90 < c.y < 1.20 and sz.z < 0.005 and nf >= 20
            res = _strip_islands_by_pred(o, dune_spare_jeep, "dune4x4 RearKit Spare-Tire Jeep")
            if res is not None:
                out.append(res)
            continue

        if cid == "dune4x4" and "details_mat1" in ml and "sm_hood" in nl:
            # Strip all 14 raised 3D 'R U B I C O N' letters from both hood sides (keep hood latches at z > 1.60!)
            def dune_hood_rubicon(nf, c, sz, lo, hi):
                return abs(c.x) > 0.65 and 1.09 < c.y < 1.16 and 1.00 < c.z < 1.54 and sz.x < 0.03 and sz.y < 0.05 and sz.z < 0.09
            res = _strip_islands_by_pred(o, dune_hood_rubicon, "dune4x4 Hood RUBICON")
            if res is not None:
                out.append(res)
            continue

        if cid == "dune4x4" and "details_mat1" in ml and "frontkit" in nl:
            # Strip raised 3D 'W R A N G L E R' lettering from both lower front fender sides!
            def dune_fender_wrangler(nf, c, sz, lo, hi):
                return abs(c.x) > 0.74 and 0.72 < c.y < 0.77 and 0.48 < c.z < 0.80 and sz.x < 0.025 and sz.y < 0.035
            res = _strip_islands_by_pred(o, dune_fender_wrangler, "dune4x4 FrontKit WRANGLER")
            if res is not None:
                out.append(res)
            continue

        if cid == "g63ram" and "coloured_geo" in nl and "seatbelt" not in nl:
            # Strip:
            # 1) Front grille 3-pointed Mercedes star + chrome ring (keep matte-black backing cup at z=2.248!)
            # 2) Rear spare-tire cover 3-pointed Mercedes star + chrome ring (at c=[0.153, 1.143, -2.429])
            # 3) Hood round laurel emblem bezel (at c=[0.0, 1.146, 2.092])
            def g63_col_badge(nf, c, sz, lo, hi):
                is_front_star = abs(c.x) < 0.14 and 0.76 < c.y < 0.98 and c.z > 2.255 and max(sz) < 0.24
                is_rear_star = 0.05 < c.x < 0.25 and 1.04 < c.y < 1.24 and c.z < -2.424 and max(sz) < 0.16
                is_hood_ring = abs(c.x) < 0.06 and 1.11 < c.y < 1.18 and 2.05 < c.z < 2.14 and max(sz) < 0.10
                is_static_m_glass = abs(c.x) < 0.08 and 1.63 < c.y < 1.70 and 0.41 < c.z < 0.48 and sz.z < 0.065 and nf <= 40
                return is_front_star or is_rear_star or is_hood_ring or is_static_m_glass
            res = _strip_islands_by_pred(o, g63_col_badge, "g63ram Coloured")
            if res is not None:
                out.append(res)
            continue

        if cid == "g63ram" and "interior_geo" in nl:
            # Strip 3D Mercedes 3-pointed star & chrome ring from steering wheel center airbag!
            def g63_sw_star(nf, c, sz, lo, hi):
                return abs(c.x - 0.392) < 0.025 and 1.260 < c.y < 1.305 and 0.350 < c.z < 0.382 and max(sz) < 0.075
            res = _strip_islands_by_pred(o, g63_sw_star, "g63ram Interior SW Star")
            if res is not None:
                out.append(res)
            continue

        if cid == "bajatrx" and "coloured_geo" in nl and "seatbelt" not in nl:
            # Strip the 5 black 3D backing islands behind the giant front grille 'R A M' letters!
            def trx_ram_back(nf, c, sz, lo, hi):
                return abs(c.x) < 0.35 and 1.04 < c.y < 1.16 and c.z > 2.84 and max(sz) < 0.48
            res = _strip_islands_by_pred(o, trx_ram_back, "bajatrx Coloured RAM grille backing")
            if res is not None:
                out.append(res)
            continue

        out.append(o)
    bpy.context.view_layer.update()
    return out


def _trim_cockpit_rear_if_needed(cid, native_int_objs, z_cut_app):
    """If a huge 4-door crew-cab interior slightly exceeds the 900 KB k16 cockpit.bin budget,
    trims ONLY far-rear back-row/cargo polygons (z_app < z_cut_app, far behind the driver's head)
    so the entire front cabin, dash, doors, A-pillars & steering wheel remain 100% undecimated!"""
    out = []
    removed = 0
    for o in native_int_objs:
        if len(o.data.polygons) < 4000:
            out.append(o)
            continue
        # Keep faces with app Z >= z_cut_app (Blender Y <= -z_cut_app)
        parts = cc._split_mesh_by_fn(o, lambda c: "front" if (-c.y >= z_cut_app) else "rear_drop")
        if "rear_drop" in parts:
            removed += len(parts["rear_drop"].data.polygons)
            bpy.data.objects.remove(parts["rear_drop"], do_unlink=True)
        if "front" in parts:
            out.append(parts["front"])
    print(f"  [COCKPIT-TRIM] {cid}: trimmed {removed} unseen far-rear polys (z_app < {z_cut_app}) to keep front cabin 100% undecimated!", flush=True)
    return out


def process_car(cfg, proof_dir, skip_render=False, samples=32):
    cid = cfg["id"]
    out_dir = os.path.join(AUTOS_DIR, cid)
    os.makedirs(out_dir, exist_ok=True)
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
    all_meshes = cc._split_multi_material_objects(all_meshes)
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
        _, _, _, sz = cc._obj_bbox_bl(o)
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
        mn = cc._mat_name(o)
        ml = mn.lower()
        is_wheel = False
        if cid == "dune4x4" and ml in ("llanta", "jmat_hub1", "jmat_disk1"):
            is_wheel = True
        elif cid == "g63ram" and "wheel1a_3d" in ml:
            is_wheel = True
        elif cid == "bajatrx" and "wheel1a_3d" in ml:
            is_wheel = True

        if is_wheel:
            _, _, c, sz = cc._obj_bbox_bl(o)
            # bajatrx combines all 4 wheels into 2 meshes (tires & rims spanning [-1.1..+1.1, -2.4..+2.2])!
            if sz.x > 1.2 and sz.y > 2.0:
                qparts = cc._split_mesh_by_fn(
                    o, lambda p: ("fl" if p.x > 0 else "fr") if p.y < 0 else ("rl" if p.x > 0 else "rr")
                )
                for q, po in qparts.items():
                    po["_cc_role"] = "rad"
                    # Tag tire vs rim by poly surface name / outer height
                    _, _, _, qsz = cc._obj_bbox_bl(po)
                    po["_cc_wkind"] = "Tire" if max(qsz.y, qsz.z) > 0.72 else "Rim"
                    wheel_groups[q].append(po)
            else:
                q = ("fl" if c.x > 0 else "fr") if c.y < 0 else ("rl" if c.x > 0 else "rr")
                o["_cc_role"] = "rad"
                if cid == "dune4x4":
                    o["_cc_wkind"] = "Tire" if ml == "llanta" else ("Rim" if "hub" in ml else "Disk")
                wheel_groups[q].append(o)
        else:
            body_raw.append(o)

    assert wheel_groups["fl"] and wheel_groups["rl"], f"Missing FL/RL wheels on {cid}"

    # Join fragmented wheel sub-objects per quadrant cleanly (crucial for g63ram's 512 wheel sub-objects!)
    for q in ("fl", "fr", "rl", "rr"):
        if not wheel_groups[q]:
            continue
        by_key = {}
        for o in wheel_groups[q]:
            by_key.setdefault((cc._mat_name(o), o.get("_cc_wkind", "")), []).append(o)
        joined = []
        for mi, ((mn, wkind), lst) in enumerate(sorted(by_key.items())):
            wname = f"Wheel_{cid}_{q}_{wkind}" if wkind else f"Wheel_{cid}_{q}_{mi}"
            jo = cc._join_objects(lst, wname)
            jo["_cc_role"] = "rad"
            if wkind:
                jo["_cc_wkind"] = wkind
            joined.append(jo)
        wheel_groups[q] = joined

    # Add crisp rear CC-4X license plate quad on dune4x4 (mounted flush on rear-left plate holder)
    if cid == "dune4x4":
        pl_ob = _make_rear_plate_object("Ext_dune4x4_Plate", (0.711, 0.813, -1.824), 0.264, 0.134, "Dune4x4_Plate_Mat")
        body_raw.append(pl_ob)

    # Split combined glass / headlight / taillight meshes cleanly
    body_objs = _split_special_glass_and_lights(cid, body_raw)
    # Strip embedded 3D brand stars/letters/badges cleanly
    body_objs = _strip_3d_emblems(cid, body_objs)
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

    print(
        f"  WHEELS {cid}: FL={tuple(round(x,3) for x in fl_c)} D={fl_d:.3f} W={fl_w:.3f} | "
        f"RL={tuple(round(x,3) for x in rl_c)} D={rl_d:.3f} W={rl_w:.3f}",
        flush=True,
    )

    # Texture exporter with clean paint/glass/light/underbody overrides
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
        if mn == "Dune4x4_Plate_Mat":
            return "tx_dune4x4_plate.webp"
        if role == "scheinwerferglas" or ("window_material" in ml and role != "glas"):
            return cc._ensure_solid_tex(out_dir, "tx_scheinwerferglas.webp", (234, 240, 248, 64))
        if role == "glas":
            return cc._ensure_solid_tex(out_dir, "tx_glas_clear.webp", (200, 218, 232, 72))
        if ml == "red_glass":
            return cc._ensure_solid_tex(out_dir, "tx_red_glass.webp", (204, 18, 22, 240))
        if ml == "orange_glass":
            return cc._ensure_solid_tex(out_dir, "tx_orange_glass.webp", (234, 118, 12, 240))
        if cid == "bajatrx" and "base_material" in ml:
            return cc._ensure_solid_tex(out_dir, "tx_trx_underbody.webp", (30, 32, 36, 255))
        if cid == "bajatrx" and "calliper" in ml:
            return cc._ensure_solid_tex(out_dir, "tx_trx_caliper.webp", (54, 58, 64, 255))
        return _export_mat_tex_clean(cid, mat, out_dir, tex_cache)

    # ---- EXTRACT FULL-DETAIL NATIVE SKETCHFAB 3D INTERIOR & MULTI-MATERIAL STEERING WHEEL BEFORE DECIMATION! ----
    sw_pred, pca_pred = _steering_wheel_preds(cid)
    native_int_objs = []
    native_sw_objs = []
    rim_pts_all = []
    ext_interior_srcs = []
    non_int_body = []

    for o in body_objs:
        if _is_interior_source(cid, o):
            ext_interior_srcs.append(o)
            sw_part, rest_part, rim_pts = _split_islands_collect_all_pts(o, sw_pred, pca_pred)
            if sw_part is not None:
                native_sw_objs.append(sw_part)
            if rest_part is not None:
                native_int_objs.append(rest_part)
            if rim_pts:
                rim_pts_all.extend(rim_pts)
        elif _may_contain_sw_parts(cid, o):
            # Extract steering-wheel trim/grips from shared Coloured/Carbon/Grille meshes so they rotate with SW
            # AND don't stay frozen in cockpit mode!
            sw_part, rest_part, rim_pts = _split_islands_collect_all_pts(o, sw_pred, pca_pred)
            if sw_part is not None:
                native_sw_objs.append(sw_part)
                # Keep a copy in ext_interior_srcs so steering wheel looks complete from outside (and hides in cockpit!)
                ext_interior_srcs.append(_clone_object(sw_part, f"SWExt_{o.name[:28]}"))
                if rim_pts:
                    rim_pts_all.extend(rim_pts)
                if rest_part is not None:
                    rest_part["_cc_role"] = o.get("_cc_role", "anbau")
                    non_int_body.append(rest_part)
                o.hide_render = True
                o.hide_viewport = True
            else:
                if rest_part is not None:
                    bpy.data.objects.remove(rest_part, do_unlink=True)
                non_int_body.append(o)
        else:
            non_int_body.append(o)

    assert native_sw_objs and len(rim_pts_all) >= 24, (
        f"{cid}: Failed to isolate native 3D steering wheel (objs={len(native_sw_objs)}, pts={len(rim_pts_all)})!"
    )
    sw_pivot, sw_axis, sw_tilt, sw_radius = cc._pca_wheel_axis_and_radius(rim_pts_all)
    print(
        f"  Isolated native SW ({len(native_sw_objs)} objs, {sum(len(x.data.polygons) for x in native_sw_objs)} polys, "
        f"{len(rim_pts_all)} rim pts): pivot={sw_pivot} axis={sw_axis} tilt={sw_tilt}deg R={sw_radius}m",
        flush=True,
    )

    # For exterior auto.bin, unify painted karosserie panels & Smart-UV-project via temp copy (100% factory split normals!)
    karo_list = [o for o in non_int_body if o.get("_cc_role") == "karosserie"]
    other_ext = [o for o in non_int_body if o.get("_cc_role") != "karosserie"]
    karo_main = cc._join_objects(karo_list, f"Body_{cid}_Paint")
    karo_main["_cc_role"] = "karosserie"
    cc._smart_uv_project_object(karo_main)

    # Group fragmented same-material exterior anbau objects & split hero parts (e.g. G63 steel bullbar!)
    if cid == "g63ram":
        cal_by_m = {}
        rest_ext = []
        for o in other_ext:
            mn = cc._mat_name(o)
            ml = mn.lower()
            if "calip" in ml or "calliper" in ml:
                cal_by_m.setdefault(mn, []).append(o)
            elif "coloured" in ml and len(o.data.polygons) > 10000:
                # Preserve steel front bullbar & Panamericana grille, side mirror housings, and rear window gasket at high LOD!
                def g63_col_b(c):
                    # c is Blender Z-up (nose -Y, tail +Y, up +Z)
                    if c.y < -2.14:
                        return "Bullbar_Grille"
                    if abs(c.x) > 0.85 and c.z > 1.15 and -0.82 < c.y < -0.45:
                        return "MirrorHousings"
                    if c.y > 1.82 and c.z > 1.18 and abs(c.x) < 0.78:
                        return "RearWindowSeal"
                    return "Coloured_Rest"
                parts = cc._split_mesh_by_fn(o, g63_col_b)
                for k, po in parts.items():
                    po.name = f"Ext_g63ram_{k}"
                    po["_cc_role"] = "anbau"
                    rest_ext.append(po)
            else:
                rest_ext.append(o)
        for ci, (mn, lst) in enumerate(sorted(cal_by_m.items())):
            jcal = cc._join_objects(lst, f"Ext_g63ram_Caliper_{ci}")
            jcal["_cc_role"] = "anbau"
            rest_ext.append(jcal)
        other_ext = rest_ext

    elif cid == "bajatrx":
        cal_objs = [o for o in other_ext if "calliper" in cc._mat_name(o).lower()]
        rest_ext = [o for o in other_ext if "calliper" not in cc._mat_name(o).lower()]
        if cal_objs:
            jcal = cc._join_objects(cal_objs, "Ext_bajatrx_Caliper")
            jcal["_cc_role"] = "anbau"
            rest_ext.append(jcal)
        new_rest = []
        for o in rest_ext:
            mn = cc._mat_name(o).lower()
            nl = o.name.lower()
            if "manufacturerplate" in nl or "plate" in mn:
                # Nudge CC-21 rear license plate 12mm proud of bumper recess so ZERO bumper triangles clip it!
                o.matrix_world = Matrix.Translation((0.0, 0.012, 0.0)) @ o.matrix_world
                new_rest.append(o)
            elif "coloured" in mn and len(o.data.polygons) > 10000:
                # Split Coloured into crisp exterior rockers/flares/pillars, smooth tow mirrors, bumpers, and low-LOD hidden inner/under!
                def trx_col_b(c):
                    # Blender Z-up: nose -Y, tail +Y, up +Z -> app_z = -c.y, app_y = c.z
                    az, ay = -c.y, c.z
                    if ay < 0.42 and abs(c.x) < 0.86:
                        return "Col_Hidden"
                    if abs(c.x) < 0.78 and -0.95 < az < 1.55 and 0.55 < ay < 1.85:
                        return "Col_Hidden"
                    if abs(c.x) > 0.88 and ay > 1.38 and 0.85 < az < 1.25:
                        return "Col_Mirrors"
                    if az > 2.35 or az < -2.55:
                        return "Col_Bumpers"
                    if az < -0.95 and abs(c.x) < 0.85 and ay < 1.45:
                        return "Col_Hidden"
                    return "Col_RockersFlares"
                parts = cc._split_mesh_by_fn(o, trx_col_b)
                for k, po in parts.items():
                    po.name = f"Ext_bajatrx_{k}"
                    po["_cc_role"] = "anbau"
                    new_rest.append(po)
            else:
                new_rest.append(o)
        other_ext = new_rest

    elif cid == "dune4x4":
        # Group same-role same-material non-interior exterior parts cleanly (keep plate separate)
        grouped = []
        by_key = {}
        for o in other_ext:
            mn = cc._mat_name(o)
            r = o.get("_cc_role", "anbau")
            if mn == "Dune4x4_Plate_Mat":
                grouped.append(o)
                continue
            by_key.setdefault((r, mn), []).append(o)
        for (r, mn), lst in sorted(by_key.items()):
            safe = re.sub(r"[^A-Za-z0-9_]+", "_", mn)[:28]
            jo = cc._join_objects(lst, f"Ext_{r}_{safe}")
            jo["_cc_role"] = r
            grouped.append(jo)
        other_ext = grouped

    # Create compact exterior-visible interior parts (named INT_ExtInterior_* so hidden cleanly in cockpit!)
    ext_int_objs = []
    if ext_interior_srcs:
        by_m = {}
        for o in ext_interior_srcs:
            by_m.setdefault(cc._mat_name(o), []).append(o)
        for idx, (mn, lst) in enumerate(sorted(by_m.items())):
            jo = cc._join_objects(lst, f"INT_ExtInterior_{cid}_{idx}")
            jo["_cc_role"] = "anbau"
            ext_int_objs.append(jo)

    # ---- EXTERIOR DECIMATION (100% UNDECIMATED karo_main + UNDECIMATED silky-round shared offroad tire!) ----
    # Note: native_int_objs & native_sw_objs are ALREADY cloned at 100% full LOD for cockpit.bin!
    if cid == "dune4x4":
        # karo_main stays 100% UNDECIMATED (19.1k polys) + shared undecimated wheel (3.0k polys)!
        for o in other_ext:
            mn = cc._mat_name(o).lower()
            n = len(o.data.polygons)
            if "details_mat1" in mn:
                cc._decimate_in_place(o, 0.64)  # smooth bumpers, fenders, spare-tire cover, rollbar
            elif "brake1" in mn:
                cc._decimate_in_place(o, 0.45)
            elif n > 3000:
                cc._decimate_in_place(o, 0.65)
        # Open-top Wrangler: interior is directly visible from outside, keep it super crisp (~7.5k)!
        for o in ext_int_objs:
            cc._decimate_in_place(o, 0.45 if len(o.data.polygons) > 3000 else 0.75)
        # Wheel stays 100% UNDECIMATED!

    elif cid == "g63ram":
        # karo_main stays 100% UNDECIMATED (36.2k polys) + shared undecimated FL wheel (7.3k polys)!
        for o in other_ext:
            mn = cc._mat_name(o).lower()
            nl = o.name.lower()
            role = o.get("_cc_role", "anbau")
            n = len(o.data.polygons)
            if role == "glas":
                continue  # NEVER decimate cabin windows!
            if "bullbar_grille" in nl:
                cc._decimate_in_place(o, 0.42)  # crisp tubular steel bullbar & Panamericana grille!
            elif "mirrorhousings" in nl or "rearwindowseal" in nl:
                cc._decimate_in_place(o, 0.55)  # crisp cockpit side-mirror housings & clean rear hatch window seal!
            elif "coloured_rest" in nl or "coloured" in mn:
                cc._decimate_in_place(o, 0.12)  # side trim, running boards, underbody
            elif "lighta" in mn:
                cc._decimate_in_place(o, 0.11)  # LED headlight/taillight optics
            elif "base_material" in mn:
                cc._decimate_in_place(o, 0.75)  # keep rear hatch inner window frame clean (zero glass-crossing triangles!)
            elif "calip" in mn or "calliper" in mn:
                cc._decimate_in_place(o, 0.35)
            elif "window" in mn or "red_glass" in mn:
                cc._decimate_in_place(o, 0.40)
            elif n > 800:
                cc._decimate_in_place(o, 0.20)
        for i_e, o in enumerate(list(ext_int_objs)):
            if len(o.data.polygons) > 4000:
                # Keep only major visible cabin shapes (nf >= 35) in exterior low-LOD copy (100% full detail is in cockpit.bin!)
                kept, dropped, _ = _split_islands_collect_all_pts(o, lambda nf, c, sz, lo, hi: nf >= 35 and c.z >= -0.95)
                if dropped is not None:
                    bpy.data.objects.remove(dropped, do_unlink=True)
                if kept is not None:
                    kept.name = o.name
                    kept["_cc_role"] = "anbau"
                    o.hide_render = True; o.hide_viewport = True
                    ext_int_objs[i_e] = kept
                    o = kept
            cc._decimate_in_place(o, 0.06 if len(o.data.polygons) > 4000 else 0.18)
        # Shared FL wheel stays 100% UNDECIMATED (7.3k polys -> silky round tire & crisp multi-spoke rim)!

    elif cid == "bajatrx":
        # karo_main stays 100% UNDECIMATED (36.7k polys) + shared undecimated Baja 35-inch tire (7.8k)!
        for o in other_ext:
            mn = cc._mat_name(o).lower()
            nl = o.name.lower()
            role = o.get("_cc_role", "anbau")
            n = len(o.data.polygons)
            if role == "glas":
                continue  # NEVER decimate cabin windows!
            if "col_mirrors" in nl:
                cc._decimate_in_place(o, 0.32)  # crisp tow-mirror housings visible in driver-eye cockpit!
            elif "col_rockersflares" in nl:
                cc._decimate_in_place(o, 0.16)  # razor-clean lower rocker panels, widebody flares & B-pillars (ZERO blue bleed!)
            elif "col_bumpers" in nl:
                cc._decimate_in_place(o, 0.075)  # clean front grille & rear bumper around CC-21 plate
            elif "col_hidden" in nl:
                cc._decimate_in_place(o, 0.02)  # unseen underbody/inner-cabin frame
            elif "lighta" in mn:
                cc._decimate_in_place(o, 0.065)  # LED headlight & taillight clusters
            elif "base_material" in mn:
                cc._decimate_in_place(o, 0.05)
            elif "calliper" in mn:
                cc._decimate_in_place(o, 0.24)
            elif "window" in mn or "red_glass" in mn:
                cc._decimate_in_place(o, 0.28)
            elif "grille" in mn:
                cc._decimate_in_place(o, 0.28)
            elif n > 600:
                cc._decimate_in_place(o, 0.18)
        for i_e, o in enumerate(list(ext_int_objs)):
            if len(o.data.polygons) > 3500:
                # Keep only major visible cabin shapes (seats/dash/console nf >= 45) in exterior low-LOD copy (cockpit.bin has 100%!)
                kept, dropped, _ = _split_islands_collect_all_pts(o, lambda nf, c, sz, lo, hi: nf >= 45)
                if dropped is not None:
                    bpy.data.objects.remove(dropped, do_unlink=True)
                if kept is not None:
                    kept.name = o.name
                    kept["_cc_role"] = "anbau"
                    o.hide_render = True; o.hide_viewport = True
                    ext_int_objs[i_e] = kept
                    o = kept
            cc._decimate_in_place(o, 0.03 if len(o.data.polygons) > 3500 else 0.10)
        for o in wheel_groups["fl"]:
            if o.get("_cc_wkind") == "Tire":
                # Keep ALL 7,774 chunky 35-inch tire triangles 100% UNDECIMATED, welding coincident vertices
                # along shared UV faces to eliminate glTF per-face vertex duplication (~11.3k -> ~5.5k verts, silky smooth!)
                bm_t = bmesh.new()
                bm_t.from_mesh(o.data)
                bmesh.ops.remove_doubles(bm_t, verts=bm_t.verts, dist=0.00025)
                for f in bm_t.faces:
                    f.smooth = True
                bm_t.normal_update()
                bm_t.to_mesh(o.data)
                bm_t.free()
            else:
                cc._decimate_in_place(o, 0.22)  # crisp 6-spoke Baja alloy rim (~1.55k polys)

    bpy.context.view_layer.update()

    final_body_objs = [karo_main] + other_ext + ext_int_objs
    all_render_objs = final_body_objs + wheel_groups["fl"] + wheel_groups["fr"] + wheel_groups["rl"] + wheel_groups["rr"]
    lo, hi = base.mesh_world_bounds(all_render_objs)
    _, khi = base.mesh_world_bounds([karo_main])

    # Export auto.bin & auto_perf.bin (with Blender 5.3 corner_normals preserved!)
    full_parts = []
    perf_parts = []
    body_tris_tot = sum(len(o.data.polygons) for o in final_body_objs)
    wheel_tris_l = sum(len(o.data.polygons) for o in wheel_groups["fl"])
    target_perf_body = max(11000, 22500 - min(wheel_tris_l, 9500))
    perf_ratio = min(0.65, max(0.20, float(target_perf_body) / max(1.0, body_tris_tot)))

    def append_obj_part(o, grp, role, tex_fn, extra_info, xform_extra=None):
        E, I = cc._extract_mesh_triangles_app(o, xform_extra=xform_extra)
        if E is None or len(I) < 3:
            return
        info = {"name": o.name[:48], "rolle": role, "gruppe": grp, "tex": tex_fn}
        info.update(extra_info)
        full_parts.append((info, E, I))
        if role in ("glas", "scheinwerferglas", "scheinwerfer", "ruecklicht") or len(o.data.polygons) < 350 or (grp == "rad" and len(o.data.polygons) < 8500):
            perf_parts.append((info, E, I))
        else:
            r_use = 0.55 if grp == "rad" else perf_ratio
            dec = base._decimate_copy(o, r_use)
            Ed, Id = cc._extract_mesh_triangles_app(dec, xform_extra=xform_extra)
            bpy.data.objects.remove(dec, do_unlink=True)
            if Ed is not None and len(Id) >= 3:
                perf_parts.append((info, Ed, Id))
            else:
                perf_parts.append((info, E, I))

    for o in final_body_objs:
        mat = o.data.materials[0] if o.data.materials else None
        role = o.get("_cc_role", "anbau")
        tex_fn = get_tex(mat, role, o.name)
        append_obj_part(o, "auto", role, tex_fn, {})

    # Single shared undecimated unit wheel from FL quadrant (all 3 AWD 4x4s use square tire setups!)
    ux = Matrix.Diagonal((1.0 / fl_w, 1.0 / fl_d, 1.0 / fl_d, 1.0)) @ Matrix.Translation(-fl_c)
    for o in wheel_groups["fl"]:
        mat = o.data.materials[0] if o.data.materials else None
        tex_fn = get_tex(mat, "rad", o.name)
        append_obj_part(o, "rad", "rad", tex_fn, {}, xform_extra=ux)

    # Ensure all native cockpit textures are exported BEFORE debranding pass!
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

    lichter = cc._measure_lights(final_body_objs, fl_c, rl_c, hi, cfg["lichter"])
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
    perf_bytes = cc._pack_perf_k16(out_dir)
    auto_bytes = os.path.getsize(os.path.join(out_dir, "auto.bin"))

    # Build 100% full-LOD native Sketchfab 6-DOF VR cockpit!
    hide_names = [o.name[:48] for o in ext_int_objs]
    c_tris, w_tris, ck_bytes = cc._build_native_cockpit(
        cid, cfg, out_dir, native_int_objs, native_sw_objs,
        sw_pivot, sw_axis, sw_tilt, sw_radius, get_tex, hide_names
    )
    # If a 4-door crew-cab interior slightly exceeds the 900 KB k16 budget, trim unseen far-rear cargo/back-bench
    # polys behind the driver's head so the ENTIRE front cabin, dash & steering wheel stay 100% undecimated!
    if ck_bytes > 895_000:
        for z_cut in ((-0.55, -0.35, -0.20) if cid == "g63ram" else (-0.10, 0.05, 0.18) if cid == "bajatrx" else (-0.80,)):
            native_int_objs = _trim_cockpit_rear_if_needed(cid, native_int_objs, z_cut)
            c_tris, w_tris, ck_bytes = cc._build_native_cockpit(
                cid, cfg, out_dir, native_int_objs, native_sw_objs,
                sw_pivot, sw_axis, sw_tilt, sw_radius, get_tex, hide_names
            )
            if ck_bytes <= 895_000:
                break

    # Complete attribution LIZENZ.txt
    with open(os.path.join(out_dir, "LIZENZ.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write(
            f"{cfg['name']} ({cid})\n"
            f"Original-Modell: {cfg['orig_title']}\n"
            f"Autor: {cfg['author']} ({cfg['author_url']})\n"
            f"Sketchfab-URL: {cfg['viewer_url']}\n"
            f"Lizenz: {cfg['license_full']}\n"
            f"Bearbeitung: Markenfrei entbrandet, normalisiert auf OmegaSim-Koordinaten (+X links, +Y oben, +Z vorn),\n"
            f"  Radeinheiten & natives 6-DOF-Cockpit extrahiert mit tools/import_cc_wave2b.py.\n"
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
        cc._render_proof_sheet_from_exported(cid, out_dir, proof_p, samples=samples)


def main():
    args = parse_args()
    cfgs = _make_configs(args.work)
    keys = [k.strip() for k in args.only.split(",") if k.strip()]
    for k in keys:
        if k not in cfgs:
            raise SystemExit(f"Unknown car key: {k}")
        process_car(cfgs[k], args.proof_dir, skip_render=args.skip_render, samples=args.samples)
    print("IMPORT_CC_WAVE2B_DONE", flush=True)


if __name__ == "__main__":
    main()
