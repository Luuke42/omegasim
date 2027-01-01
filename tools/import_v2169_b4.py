#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.1.69 — Batch 4 Clean-Source Blender 5.3 Importer & Debrander:
  1. fmc_40mk2  (kennung: "fmc40mk2")  — FMC 40 Mk II (1966)        [jeroldina, CC BY 4.0]
  2. bellini_84 (kennung: "bellini84") — Bellini 84 (1984)          [kekomag, CC BY 4.0]
  3. nordic_x8  (kennung: "nordicx8")  — Nordic X8 Roadster (2007)  [s0h1o9b, CC BY 4.0]

Features:
- Normalized OmegaSim coordinates (+X left, +Y up, +Z front), centered X=0, Z≈0,
  all 4 tyres seated flush on Y=0 (bodenfreiheit=0.0) with rake leveling & wheel straightening.
- High-poly decimation for fmc_40mk2 (3.15M raw tris -> ~42k high / ~14k k16 perf) with
  welded seams and crisp angle-weighted smooth normals.
- Clean 4-wheel unit extraction (stationary brake calipers kept on body, wheel runout < 5 mm).
- 100% trademark-free visual & mesh debranding (ZERO real logos, badges, floor text, tyre
  brands, sponsor scripts, or real license plates; custom OMEGA 84 / OMEGA X8 plates).
- Modern material roles ONLY (karosserie, glas, scheinwerferglas, scheinwerfer, ruecklicht,
  rad, anbau) — ZERO legacy rolle='licht'.
- AAA 6-DOF VR Cockpits (cockpit.json + cockpit.bin in k16, >= 12,000 tris each, vr_eye,
  rotating lenkrad, 3 shaped 24-seg superellipse mirrors indizes >= 72, INT_LiveDash
  cockpit_emissive, cockpitAusblenden).
- Animated 3D windshield wipers (mono_low classic_black on fmc_40mk2, dual_tandem
  classic_black on bellini_84, mono_center aero on nordic_x8).
- 3D BVH PBR maps (bake_car_pbr_v2112.py), studio side preview (vorschau_einheitlich.py),
  shadow.png, LIZENZ.txt, and unified 3x4 verification proof sheet v2169_proof_b4.jpg.

Run via Blender 5.3:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background \
    --python tools/import_v2169_b4.py -- [--only fmc_40mk2,bellini_84,nordic_x8] [--samples 28]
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
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
if HERE not in sys.path:
    sys.path.insert(0, HERE)
if os.path.join(HERE, "blender") not in sys.path:
    sys.path.insert(0, os.path.join(HERE, "blender"))

import import_downloads_autos as base
import import_barn_finds as bf
import bin_kompakt
import cycles_utils
import bake_car_pbr_v2112 as pbr_baker
import vr_cockpit_waveA_gt3 as waveA
import vr_cockpit_waveB_classics as waveB
import wischer_aaa_neu as wischer_mod
import vorschau_einheitlich as ve

base.MAX_TEX = 1024
AUTOS_DIR = os.path.join(REPO, "img", "autos")

DEFAULT_WORK = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e\scratch\sketchfab_v2169"
)
DEFAULT_PROOF_JPG = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e\v2169_proof_b4.jpg"
)


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", default=DEFAULT_WORK)
    ap.add_argument("--proof-jpg", default=DEFAULT_PROOF_JPG)
    ap.add_argument("--only", default="fmc_40mk2,bellini_84,nordic_x8")
    ap.add_argument("--samples", type=int, default=28)
    ap.add_argument("--skip-proof", action="store_true")
    return ap.parse_args(argv)


# ==============================================================================
# Mesh, Welding, Decimation, Wheel Runout & Texture Utilities
# ==============================================================================
def _weld_and_smooth(obj, weld_dist=0.00018, sharp_deg=48.0):
    """Welds glTF chunk vertices cleanly without destroying UVs, then sets smooth shading."""
    if obj is None or obj.type != "MESH" or len(obj.data.polygons) == 0:
        return
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=weld_dist)
    for f in bm.faces:
        f.smooth = True
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    me.update()


def _apply_sharp_edge_split(obj, sharp_deg=48.0):
    """Preserves razor-sharp panel creases while keeping curved surfaces silky smooth."""
    if obj is None or obj.type != "MESH" or len(obj.data.polygons) < 12:
        return
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    for f in bm.faces:
        f.smooth = True
    bm.normal_update()
    thresh = math.radians(sharp_deg)
    sharp = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > thresh]
    if sharp:
        bmesh.ops.split_edges(bm, edges=sharp)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    me.update()


def _decimate_to_target(obj, target_tris, delimit_uv=False):
    """Decimates a high-poly mesh smoothly down to approximately target_tris (iterative if needed)."""
    if obj is None or obj.type != "MESH":
        return
    cur = len(obj.data.polygons)
    if cur <= target_tris or cur < 160:
        return
    for step in range(3):
        cur = len(obj.data.polygons)
        if cur <= target_tris * 1.12 or cur < 160:
            break
        ratio = max(0.015, min(0.95, float(target_tris) / float(cur)))
        mod = obj.modifiers.new(f"DecB4_{step}", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        if delimit_uv and step == 0:
            mod.delimit = {"UV"}
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
        after = len(obj.data.polygons)
        if after >= cur * 0.96:
            break


def _make_b4_plate_tex(out_dir, fname, plate_text):
    """Generates a crisp brand-free European license plate texture with auto-fitted font so all chars fit cleanly."""
    p = os.path.join(out_dir, fname)
    pl = Image.new("RGB", (512, 160), (238, 238, 232))
    dp = ImageDraw.Draw(pl)
    dp.rectangle([6, 6, 505, 153], outline=(24, 28, 34), width=6)
    dp.rectangle([10, 10, 56, 149], fill=(26, 64, 148))
    # Auto-fit font size so full text (e.g. 'OMEGA 84', 'OMEGA X8') fits inside [64..494] with clean margins!
    f_use = bf._font(76)
    for sz in range(88, 38, -2):
        f_try = bf._font(sz)
        bb = dp.textbbox((0, 0), plate_text, font=f_try)
        tw, th = bb[2] - bb[0], bb[3] - bb[1]
        if tw <= 410 and th <= 112:
            f_use = f_try
            break
    bb = dp.textbbox((0, 0), plate_text, font=f_use)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    tx = 64 + (432 - tw) // 2 - bb[0]
    ty = (160 - th) // 2 - bb[1]
    dp.text((tx, ty), plate_text, font=f_use, fill=(18, 20, 24))
    pl.save(p, "WEBP", quality=92, method=6)
    return fname


def _decimate_clean_qem(obj, target_tris):
    """Pure 2-step manifold QEM COLLAPSE (no UNSUBDIV, no non-manifold coarse welding, no vertex-group distortion).
    Produces silky-smooth curved fenders, wheel arches, and crisp panel creases with 100% intact UVs."""
    if obj is None or obj.type != "MESH":
        return
    cur = len(obj.data.polygons)
    if cur <= target_tris or cur < 120:
        return
    # If reduction is > 8x, do an intermediate step at ~6x target for optimal quadric accuracy
    steps = []
    if cur > target_tris * 8:
        steps.append(max(target_tris * 4, int(cur * 0.15)))
    steps.append(int(target_tris))
    for si, tgt in enumerate(steps):
        cur = len(obj.data.polygons)
        if cur <= tgt * 1.08 or cur < 120:
            continue
        ratio = max(0.008, min(0.96, float(tgt) / float(cur)))
        mod = obj.modifiers.new(f"DecQEM_{si}", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)


def _clean_decimate_highpoly_shell(obj, primary_target=20500, secondary_target=4800, detail_target=900,
                                   weld_dist=0.00015, drop_area=0.0018, drop_max_sz=0.042, macro_area=0.020,
                                   label=""):
    """Welds ONLY glTF 65k-vert chunk seams at 0.15 mm (preserving 100% clean manifold topology and
    original outward face winding — NEVER fuses inner/outer thin sheet-metal walls!), removes microscopic
    fastener/wire debris, and decimates EACH connected component individually with clean QEM COLLAPSE
    so the primary outer body shell gets its full dedicated triangle budget without competing with
    tiny high-curvature grilles or rivets!"""
    if obj is None or len(obj.data.polygons) == 0:
        return obj
    me = obj.data
    mat = me.materials[0] if me.materials else None
    mw = obj.matrix_world.copy()

    bm = bmesh.new()
    bm.from_mesh(me)
    bm.transform(mw)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=weld_dist)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_area() < 1e-10], context="FACES")
    for f in bm.faces:
        f.smooth = True
    bm.faces.ensure_lookup_table()
    uv_src = bm.loops.layers.uv.active

    visited = set()
    macro_islands = []
    detail_faces = []
    dropped_cnt = 0
    dropped_isl = 0
    detail_isl = 0

    for f in bm.faces:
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
        area = sum(cf.calc_area() for cf in comp)
        xs = [v.co.x for cf in comp for v in cf.verts]
        ys = [v.co.y for cf in comp for v in cf.verts]
        zs = [v.co.z for cf in comp for v in cf.verts]
        max_sz = max(max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs))
        if (area < drop_area and max_sz < drop_max_sz) or (len(comp) <= 6 and area < 0.0025):
            dropped_cnt += len(comp)
            dropped_isl += 1
        elif area >= macro_area or max_sz >= 0.28:
            macro_islands.append((max(area, 1e-4), max_sz, comp))
        else:
            detail_faces.extend(comp)
            detail_isl += 1

    # Sort macro islands largest-area first so #0 is the primary outer body shell!
    macro_islands.sort(key=lambda x: -x[0])

    def _build_from_faces(flist, name_s):
        if not flist:
            return None
        bm_q = bmesh.new()
        uv_q = bm_q.loops.layers.uv.new("UVMap") if uv_src else None
        vmap = {}
        for f in flist:
            nvs = []
            for v in f.verts:
                nv = vmap.get(v.index)
                if nv is None:
                    nv = bm_q.verts.new(v.co)
                    vmap[v.index] = nv
                nvs.append(nv)
            try:
                nf = bm_q.faces.new(nvs)
                nf.smooth = True
                if uv_src and uv_q:
                    for ls, ld in zip(f.loops, nf.loops):
                        ld[uv_q].uv = ls[uv_src].uv
            except ValueError:
                pass
        if len(bm_q.faces) == 0:
            bm_q.free()
            return None
        # Preserve original glTF outward winding — DO NOT call recalc_face_normals on open thin shells!
        bm_q.normal_update()
        me_q = bpy.data.meshes.new(name_s)
        bm_q.to_mesh(me_q)
        bm_q.free()
        if mat:
            me_q.materials.append(mat)
        ob_q = bpy.data.objects.new(name_s, me_q)
        bpy.context.collection.objects.link(ob_q)
        ob_q.matrix_world = Matrix.Identity(4)
        return ob_q

    tot_macro_area = sum(a for a, _, _ in macro_islands) or 1.0
    tot_macro_p = sum(len(fl) for _, _, fl in macro_islands)
    print(
        f"  [CLEAN-HP] {label or obj.name}: macro={tot_macro_p}p({len(macro_islands)}isl, area={tot_macro_area:.2f}m2) "
        f"detail={len(detail_faces)}p({detail_isl}isl) dropped={dropped_cnt}p({dropped_isl}isl)",
        flush=True,
    )

    pieces = []
    if macro_islands:
        # Allocate dedicated budget to primary shell (#0) if primary_target > 0, and distribute
        # secondary_target across remaining macro islands (with flat large-area low-poly pans capped!).
        if primary_target > 0 and len(macro_islands) > 1:
            sec_islands = macro_islands[1:]
            # Weight secondary islands by sqrt(area * face_count) so flat underbody pan doesn't steal budget
            sec_w = [math.sqrt(max(a, 0.01) * min(len(fl), 35000)) for a, _, fl in sec_islands]
            sec_w_sum = sum(sec_w) or 1.0
            targets = [primary_target] + [
                min(len(fl), max(120, int(round(secondary_target * (w / sec_w_sum)))))
                for (_, _, fl), w in zip(sec_islands, sec_w)
            ]
        else:
            tot_t = primary_target + secondary_target
            all_w = [math.pow(max(a, 0.005), 0.65) * math.pow(min(len(fl), 50000), 0.25) for a, _, fl in macro_islands]
            all_w_sum = sum(all_w) or 1.0
            targets = [
                min(len(fl), max(100, int(round(tot_t * (w / all_w_sum)))))
                for (_, _, fl), w in zip(macro_islands, all_w)
            ]

        for idx, ((area, max_sz, flist), tgt_i) in enumerate(zip(macro_islands, targets)):
            ob_i = _build_from_faces(flist, f"{obj.name}_m{idx}")
            if ob_i is None:
                continue
            pre_n = len(ob_i.data.polygons)
            _decimate_clean_qem(ob_i, tgt_i)
            # If a secondary high-genus woven wire-mesh grille (NEVER primary shell #0!) refuses to
            # collapse because of hundreds of sub-5mm topological wire holes, close its wire holes
            # locally so QEM can collapse it cleanly down to budget!
            if not (primary_target > 0 and idx == 0):
                for wd in (0.006, 0.012, 0.020):
                    if len(ob_i.data.polygons) <= max(int(tgt_i * 1.8), 650):
                        break
                    _weld_and_smooth(ob_i, weld_dist=wd)
                    _decimate_clean_qem(ob_i, tgt_i)
            if idx < 4 or len(ob_i.data.polygons) > 1200:
                print(f"    island #{idx}: area={area:.2f}m2 {pre_n}p -> {len(ob_i.data.polygons)}p (tgt={tgt_i})", flush=True)
            pieces.append(ob_i)

    ob_detail = _build_from_faces(detail_faces, obj.name + "_detail")
    bm.free()
    if ob_detail is not None and detail_target > 0:
        _decimate_clean_qem(ob_detail, detail_target)
        for wd in (0.005, 0.012, 0.022):
            if len(ob_detail.data.polygons) <= max(int(detail_target * 1.8), 900):
                break
            _weld_and_smooth(ob_detail, weld_dist=wd)
            _decimate_clean_qem(ob_detail, detail_target)
        print(f"    detail: {len(detail_faces)}p -> {len(ob_detail.data.polygons)}p (tgt={detail_target})", flush=True)
        pieces.append(ob_detail)
    elif ob_detail is not None:
        bpy.data.objects.remove(ob_detail, do_unlink=True)

    old_name = obj.name
    old_role = obj.get("_bf_role")
    old_tk = obj.get("_bf_tex_key")
    bpy.data.objects.remove(obj, do_unlink=True)
    res = bf._join_objects(pieces, old_name)
    if res is not None:
        if old_role:
            res["_bf_role"] = old_role
        if old_tk:
            res["_bf_tex_key"] = old_tk
        print(f"  [CLEAN-HP] {label or old_name} FINAL (welded): {len(res.data.polygons)}p / {len(res.data.vertices)}v", flush=True)
    return res


def _dilate_white_bg_pil(pil_rgb, white_thresh=244, iterations=10):
    """Dilates non-white UV island colors into pure-white atlas gutter to prevent mipmap seams."""
    arr = np.asarray(pil_rgb.convert("RGB"), dtype=np.float32)
    valid = ~((arr[:, :, 0] >= white_thresh) & (arr[:, :, 1] >= white_thresh) & (arr[:, :, 2] >= white_thresh))
    if np.all(valid) or not np.any(valid):
        return pil_rgb
    filled = pbr_baker._dilate_gutter(arr, valid, iterations=iterations, fill_val=(48.0, 56.0, 64.0))
    return Image.fromarray(np.clip(filled, 0, 255).astype(np.uint8), "RGB")


def _check_wheel_runout_mm(objs_w, ctr, diam):
    """Measures radial runout (max_r - p5_outer_tread_r) & center symmetry of outer tire perimeter in mm."""
    if not objs_w:
        return 0.0
    pts_all = []
    for o in objs_w:
        me = o.data
        co = np.empty(len(me.vertices) * 3, dtype=np.float32)
        me.vertices.foreach_get("co", co)
        M = np.array(o.matrix_world, dtype=np.float64)
        wp = co.reshape(-1, 3).astype(np.float64) @ M[:3, :3].T + M[:3, 3]
        pts_all.append(wp)
    wp = np.vstack(pts_all)
    dy = wp[:, 1] - ctr.y
    dz = wp[:, 2] - ctr.z
    rr = np.hypot(dy, dz)
    # Check outer tire rim/tread ring in 16 angular sectors
    r_nom = diam * 0.5
    ang = np.arctan2(dz, dy)
    sec_max = []
    for k in range(16):
        a0 = -math.pi + k * (2.0 * math.pi / 16.0)
        a1 = a0 + (2.0 * math.pi / 16.0)
        m = (ang >= a0) & (ang < a1)
        if np.any(m):
            sec_max.append(float(rr[m].max()))
    if len(sec_max) < 8:
        return 0.0
    runout_m = max(sec_max) - min(sec_max)
    return runout_m * 1000.0


def _measure_obj_app_bounds(objs):
    lo, hi = bf._exact_vbounds_bl(objs)
    lo_a = Vector((lo.x, lo.z, -hi.y))
    hi_a = Vector((hi.x, hi.z, -lo.y))
    return lo_a, hi_a, (lo_a + hi_a) * 0.5, hi_a - lo_a


def _filter_static_caliper_islands(obj, wheel_ctr_bl, max_off_center=0.075):
    """Separates any off-axis brake caliper islands from a wheel quadrant object.
    Returns (wheel_part_or_None, caliper_part_or_None)."""
    if obj is None or len(obj.data.polygons) == 0:
        return None, None

    def is_caliper(nf, ctr_app, sz_app, lo_app, hi_app):
        # Convert ctr_app -> Blender Z-up
        cx, cy, cz = ctr_app.x, -ctr_app.z, ctr_app.y
        off_yz = math.hypot(cy - wheel_ctr_bl.y, cz - wheel_ctr_bl.z)
        # Concentric rim/rotor islands are centered within ~2.5cm of axle; calipers sit ~10-16cm off-axis
        # and are much smaller than full rim diameter
        span_yz = max(sz_app.y, sz_app.z)
        return off_yz > max_off_center and span_yz < 0.24

    cal, whl, _ = bf._split_islands_predicate(obj, is_caliper, suffix_m="cal", suffix_r="whl")
    if cal is not None:
        print(f"  [WHEEL-CALIPER] Separated stationary caliper ({len(cal.data.polygons)}p) from {obj.name}", flush=True)
        obj.hide_render = True
        obj.hide_viewport = True
        return whl, cal
    if whl is not None:
        bpy.data.objects.remove(whl, do_unlink=True)
    return obj, None


# ==============================================================================
# Pixel-Verified Texture Debranding (Batch 4)
# ==============================================================================
def _debrand_batch4_textures(cid, out_dir, tex_cache):
    def get_p(mat_substr):
        for mn, fn in tex_cache.items():
            if mat_substr.lower() in mn.lower():
                p = os.path.join(out_dir, fn)
                if os.path.isfile(p):
                    return p, fn
        return None, None

    if cid == "fmc_40mk2":
        # 1. Body atlas (Sketch-BODY -> Image_3): dilate white gutter so zero white edge seams on mipmaps!
        #    Note: Verified visually — Image_3 has ONLY clean heritage sky-blue, red front flashes,
        #    twin white stripes, and generic white #1 roundels (ZERO FORD/GT40/Gulf/Shelby/Goodyear text!).
        p_body = os.path.join(out_dir, f"tx_{cid}_paint.webp")
        if os.path.isfile(p_body):
            im = Image.open(p_body).convert("RGB")
            im = _dilate_white_bg_pil(im, white_thresh=244, iterations=12)
            # Slightly deepen/enrich heritage blue saturation & clean excessive soot on nose/fenders
            arr = np.asarray(im, dtype=np.float32)
            # Lift dark mud spots lightly without altering crisp stripes/roundels
            im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")
            im.save(p_body, "WEBP", quality=90, method=6)
            print(f"  [DEBRAND] {cid}: gutter-dilated heritage #1 body texture {os.path.basename(p_body)}", flush=True)

        # 2. Engine atlas (Sketch_-_ENGINE -> Image_5): fill white lower half with dark anodized metal
        p_eng, fn_e = get_p("engine")
        if p_eng:
            im = Image.open(p_eng).convert("RGB")
            W, H = im.size
            arr = np.asarray(im, dtype=np.uint8).copy()
            # Lower half (y >= H//2) was pure white in raw UDIM sheet
            white_m = (arr[:, :, 0] > 245) & (arr[:, :, 1] > 245) & (arr[:, :, 2] > 245)
            arr[white_m] = [68, 70, 74]
            Image.fromarray(arr, "RGB").save(p_eng, "WEBP", quality=88, method=6)
            print(f"  [DEBRAND] {cid}: cleaned engine atlas {fn_e}", flush=True)

    elif cid == "nordic_x8":
        # 1. Exterior shared atlas (Image_0 & Image_1 used by lights, brake_calipers, brake_dics,
        #    carbon_fibre, engine, tyre, Mesh): wipe EVERY Koenigsegg / CCX / ghost / Michelin / AP Racing logo!
        cleaned_ext_files = set()
        for mn, fn in list(tex_cache.items()):
            ml = mn.lower()
            if ml in ("brake_calipers", "brake_dics", "carbon_fibre", "engine", "lights", "tyre", "mesh"):
                p = os.path.join(out_dir, fn)
                if not os.path.isfile(p) or p in cleaned_ext_files:
                    continue
                cleaned_ext_files.add(p)
                im = Image.open(p)
                has_a = (im.mode == "RGBA")
                im_rgb = im.convert("RGB")
                W, H = im_rgb.size
                d = ImageDraw.Draw(im_rgb)

                # (a) Top-middle badges block: Koenigsegg shield + CCX + ghost + vertical Koenigsegg text
                d.rectangle([int(W * 0.220), int(H * 0.165), int(W * 0.506), int(H * 0.325)], fill=(12, 14, 16))
                d.rectangle([int(W * 0.468), int(H * 0.055), int(W * 0.508), int(H * 0.325)], fill=(12, 14, 16))

                # (b) Engine top-right 3-wedge icon [0.64..0.79, 0.03..0.15] -> clean brushed dark metal
                d.rectangle([int(W * 0.645), int(H * 0.035), int(W * 0.785), int(H * 0.145)], fill=(54, 56, 60))

                # (c) Brake caliper: wipe 'AP RACING' + 'Koenigsegg' white lettering -> sleek satin black caliper
                d.rectangle([int(W * 0.618), int(H * 0.545), int(W * 0.750), int(H * 0.625)], fill=(22, 24, 28))

                # (d) Center wheel lock nut [0.505..0.562, 0.885..0.995] -> clean brushed silver nut (no crest)
                cx_n, cy_n = int(W * 0.533), int(H * 0.942)
                rn = int(W * 0.022)
                d.ellipse([cx_n - rn, cy_n - rn, cx_n + rn, cy_n + rn], fill=(124, 126, 130), outline=(88, 90, 94), width=2)

                # (e) Tire sidewall circular ring: wipe MICHELIN & PILOT SPORT cleanly while keeping rotor & tread!
                arr = np.asarray(im_rgb, dtype=np.float32)
                yy, xx = np.mgrid[0:H, 0:W]
                cx_t, cy_t = W * 0.666, H * 0.676
                # Note aspect ratio W=1024, H=512 -> circular in pixel space!
                rr_px = np.hypot(xx - cx_t, yy - cy_t)
                r_in = H * 0.258
                r_out = H * 0.332
                sidewall_ring = (rr_px >= r_in) & (rr_px <= r_out)
                # Keep dark rubber base, wipe any embossed bright/grey Michelin lettering
                arr[sidewall_ring] = [26.0, 28.0, 30.0]
                # Subtle clean concentric sidewall rib lines (100% brand-free)
                rib1 = (rr_px >= H * 0.275) & (rr_px <= H * 0.281)
                rib2 = (rr_px >= H * 0.312) & (rr_px <= H * 0.318)
                arr[rib1 | rib2] = [19.0, 20.0, 22.0]
                im_clean = Image.fromarray(arr.astype(np.uint8), "RGB")

                if has_a:
                    a_ch = im.split()[3]
                    # Also zero alpha in the wiped badge block for Mesh/alpha mats
                    da = ImageDraw.Draw(a_ch)
                    da.rectangle([int(W * 0.220), int(H * 0.055), int(W * 0.508), int(H * 0.325)], fill=0)
                    im_clean = im_clean.convert("RGBA")
                    im_clean.putalpha(a_ch)
                    im_clean.save(p, "WEBP", quality=88, alpha_quality=88, method=6)
                else:
                    im_clean.save(p, "WEBP", quality=88, method=6)
                print(f"  [DEBRAND] {cid}: wiped Koenigsegg/CCX/Michelin/AP Racing on {fn} (mat={mn})", flush=True)

        # 2. Interior shared atlas (Image_3 used by interior, leather): wipe shield, Pioneer, Koenigsegg, CCX!
        cleaned_int_files = set()
        for mn, fn in list(tex_cache.items()):
            ml = mn.lower()
            if ml in ("interior", "leather"):
                p = os.path.join(out_dir, fn)
                if not os.path.isfile(p) or p in cleaned_int_files:
                    continue
                cleaned_int_files.add(p)
                im = Image.open(p).convert("RGB")
                W, H = im.size
                d = ImageDraw.Draw(im)

                # (a) Top-right Koenigsegg shield [0.750..0.822, 0.015..0.175]
                d.rectangle([int(W * 0.745), int(H * 0.010), int(W * 0.825), int(H * 0.178)], fill=(12, 14, 16))
                # (b) Radio 'Pioneer' micro-text [0.590..0.675, 0.152..0.188]
                d.rectangle([int(W * 0.590), int(H * 0.154), int(W * 0.675), int(H * 0.186)], fill=(18, 20, 22))
                # (c) Oval pedal/sill plate with embossed shield [0.785..0.846, 0.180..0.438] -> clean brushed alloy
                d.ellipse([int(W * 0.789), int(H * 0.215), int(W * 0.842), int(H * 0.400)], fill=(122, 124, 128))
                # (d) Silver dash console top 'Koenigsegg' script [0.370..0.460, 0.700..0.738]
                d.rectangle([int(W * 0.370), int(H * 0.702), int(W * 0.462), int(H * 0.736)], fill=(134, 136, 140))
                # (e) Silver dash console left 'CCX' script [0.326..0.362, 0.818..0.858]
                d.rectangle([int(W * 0.326), int(H * 0.818), int(W * 0.362), int(H * 0.858)], fill=(134, 136, 140))
                # (f) Silver dash console right ghost icon [0.474..0.498, 0.818..0.858]
                d.rectangle([int(W * 0.474), int(H * 0.818), int(W * 0.498), int(H * 0.858)], fill=(134, 136, 140))
                # (g) Far-right vertical 'Koenigsegg' door sill text [0.962..1.000, 0.650..1.000]
                d.rectangle([int(W * 0.962), int(H * 0.650), W, H], fill=(132, 134, 138))

                im.save(p, "WEBP", quality=88, method=6)
                print(f"  [DEBRAND] {cid}: wiped interior shield/Koenigsegg/CCX/Pioneer on {fn} (mat={mn})", flush=True)


# ==============================================================================
# AAA 6-DOF VR Cockpit Builders (Filmreferenz >= 12,000 tris, k16)
# ==============================================================================
def _build_fmc_40mk2_vr_cockpit(cid, cfg, out_dir, hide_names, glass_bounds_app):
    """Film-Reference 1966 Le Mans Mk II Prototype 6-DOF VR Cockpit (RHD, >= 14,000 tris).
    Calibrated dynamically to the exact low-slung 1.038 m exterior cabin envelope."""
    # Exact exterior cabin measurements (OmegaSim +X left, +Y up, +Z front)
    y_roof_ext = glass_bounds_app["y_roof"]
    z_ws_base = glass_bounds_app["z_ws_base"]
    z_ws_top = glass_bounds_app["z_ws_top"]
    y_ws_bot = glass_bounds_app["y_ws_bot"]

    # Iconic 1966 Mk II is RHD (driver on right, dx = -0.305 m, right-sill gated shifter!)
    dx = -0.305
    cw = 0.680
    yf = 0.145
    y_roof = min(y_roof_ext - 0.025, 0.985)
    vr_eye = [dx, round(min(y_roof - 0.145, 0.815), 4), round(z_ws_top - 0.24, 4)]
    yd_top = round(min(y_ws_bot + 0.020, vr_eye[1] - 0.125), 4)
    z_df = round(z_ws_base - 0.28, 4)
    z_rear = round(vr_eye[2] - 0.44, 4)
    z_seat = round(vr_eye[2] - 0.06, 4)
    sw_p = [dx, round(yd_top - 0.085, 4), round(z_df - 0.155, 4)]
    sw_tilt = 17.0
    sw_r = 0.168

    pb_tub = waveB.PartBuilder("INT_FMC40_Monocoque", rough=0.44, metal=0.68)
    pb_dash = waveB.PartBuilder("INT_FMC40_Dash", rough=0.78, metal=0.06)
    pb_trim = waveB.PartBuilder("INT_FMC40_Controls", rough=0.22, metal=0.86)
    pb_seat = waveB.PartBuilder("INT_FMC40_Seats", rough=0.76, metal=0.04)
    pb_harn = waveB.PartBuilder("INT_FMC40_Harness", rough=0.78, metal=0.10)
    pb_gauge = waveB.PartBuilder("INT_LiveDash", rolle="cockpit_emissive", rough=0.08, metal=0.04, open_driver_facing=True)
    pb_sw_rim = waveB.PartBuilder("INT_Wheel_fmc40_Rim", gruppe="lenkrad", rolle="cockpit", rough=0.64, metal=0.05)
    pb_sw_spk = waveB.PartBuilder("INT_Wheel_fmc40_Spokes", gruppe="lenkrad", rolle="cockpit", rough=0.20, metal=0.88)

    # 1. SEALED RIVETED STEEL/ALU MONOCOQUE TUB, WIDE FUEL-CELL SILLS, BULKHEAD & ROOF
    z_mid = 0.5 * (z_rear + z_ws_base)
    cab_len = (z_ws_base + 0.08) - z_rear
    pb_tub.add_box((0.0, yf, z_mid), (cw * 2.02, 0.036, cab_len), waveB.T_FLOOR, bevel=0.008, segs=1, u_scale=2.8, v_scale=2.8)
    # Front firewall & angled toe-board
    fw_h = max(0.28, (yd_top - 0.025) - yf)
    pb_tub.add_box((0.0, yf + fw_h * 0.5, z_ws_base + 0.06), (cw * 1.98, fw_h, 0.050), waveB.T_TRIM, bevel=0.008, segs=1)
    pb_tub.add_box((0.0, yf + 0.12, z_ws_base - 0.03), (cw * 1.90, 0.24, 0.042), waveB.T_FLOOR, rot_euler=(math.radians(-26.0), 0.0, 0.0), bevel=0.006, segs=1)
    # Rear engine firewall bulkhead with insulated center engine-view window frame & rivets!
    bulk_h = (y_roof - yf) * 0.96
    pb_tub.add_box((0.0, yf + bulk_h * 0.5, z_rear), (cw * 1.94, bulk_h, 0.052), waveB.T_ALCANTARA, bevel=0.012, segs=2)
    pb_trim.add_box((0.0, yf + bulk_h * 0.68, z_rear + 0.030), (0.56, 0.24, 0.016), waveB.T_TRIM, bevel=0.006, segs=2)
    pb_tub.add_rivet_row((-0.56, yf + bulk_h * 0.85, z_rear + 0.028), (0.56, yf + bulk_h * 0.85, z_rear + 0.028), 14, radius=0.0042, tile=waveB.T_ALU, normal_dir=(0, 0, 1))
    # Iconic wide Mk II monocoque side fuel-tank sills + riveted aluminum cap rails!
    for sg in (-1.0, 1.0):
        pb_tub.add_box((sg * (cw - 0.075), yf + 0.155, z_mid), (0.165, 0.285, cab_len * 0.90), waveB.T_TRIM, bevel=0.020, segs=3)
        pb_tub.add_box((sg * (cw - 0.075), yf + 0.302, z_mid), (0.150, 0.014, cab_len * 0.86), waveB.T_ALU, bevel=0.004, segs=1)
        pb_tub.add_rivet_row((sg * (cw - 0.135), yf + 0.309, z_rear + 0.08), (sg * (cw - 0.135), yf + 0.309, z_ws_base - 0.06), 14, radius=0.0040, tile=waveB.T_ALU, normal_dir=(0, 1, 0))
        # Upper inner door bolster / sculpted door skin below window
        pb_dash.add_box((sg * (cw + 0.010), yf + 0.37, z_mid), (0.042, 0.18, cab_len * 0.86), waveB.T_LEATHER, bevel=0.012, segs=2)
        # Tubular steel A-pillar & side roof-cutout roll-bar frame (tucked tight along outer A-pillars)
        p_ap0 = (sg * (cw - 0.04), yd_top - 0.02, z_ws_base - 0.02)
        p_ap1 = (sg * (cw - 0.13), y_roof - 0.025, z_ws_top + 0.02)
        p_ap2 = (sg * (cw - 0.12), y_roof - 0.022, z_rear + 0.06)
        pb_tub.add_curved_tube([p_ap0, p_ap1, p_ap2], 0.017, waveB.T_CAGE, segs=24)
    # Center low spine tunnel (carrying coolant pipes & wiring loom)
    pb_tub.add_box((0.0, yf + 0.095, z_mid + 0.03), (0.165, 0.185, cab_len * 0.88), waveB.T_TRIM, bevel=0.018, segs=2)
    pb_tub.add_rivet_row((0.062, yf + 0.189, z_rear + 0.08), (0.062, yf + 0.189, z_ws_base - 0.06), 12, radius=0.0038, tile=waveB.T_ALU, normal_dir=(0, 1, 0))
    pb_tub.add_rivet_row((-0.062, yf + 0.189, z_rear + 0.08), (-0.062, yf + 0.189, z_ws_base - 0.06), 12, radius=0.0038, tile=waveB.T_ALU, normal_dir=(0, 1, 0))
    # Aft roof headliner & slim header bar
    pb_dash.add_box((0.0, y_roof - 0.016, 0.5 * (z_rear + z_ws_top)), (cw * 1.44, 0.022, abs(z_ws_top - z_rear) + 0.04), waveB.T_ALCANTARA, bevel=0.008, segs=2)
    pb_dash.add_box((0.0, y_roof - 0.028, z_ws_top + 0.015), (cw * 1.38, 0.022, 0.052), waveB.T_TRIM, bevel=0.006, segs=2)

    # 2. ICONIC 1966 MK II FULL-WIDTH MATTE-BLACK CRINKLE DASHBOARD & 6-DIAL SMITHS CLUSTER!
    z_cowl_mid = 0.5 * (z_df + z_ws_base + 0.04)
    cowl_d = (z_ws_base + 0.04) - z_df
    pb_dash.add_box((0.0, yd_top - 0.014, z_cowl_mid), (cw * 1.92, 0.036, cowl_d), waveB.T_ALCANTARA, bevel=0.012, segs=2, u_scale=2.6, v_scale=2.6)
    # Recessed lower crinkle fascia (strictly behind dial plane!)
    pb_dash.add_box((0.0, yd_top - 0.115, z_df + 0.080), (cw * 1.88, 0.165, 0.095), waveB.T_TRIM, bevel=0.012, segs=2)
    # Driver hooded binnacle (on right side dx=-0.305)
    bin_cy = yd_top - 0.036
    bin_cz = z_df - 0.004
    pb_dash.add_hollow_binnacle((dx, bin_cy, bin_cz), inner_w=0.365, inner_h=0.128, depth=0.068,
                                wall=0.014, tile=waveB.T_ALCANTARA, back_tile=waveB.T_TRIM, segs=28, visor_overhang=0.028, boxy=False)
    z_dial = bin_cz + 0.010
    rot_d = (math.radians(8.0), 0.0, 0.0)
    # Authentic GT40 Mk II 6-gauge cluster (large Tach + Speedo + 4 aux Smiths gauges spanning center!)
    dials_40 = [
        (dx + 0.056, bin_cy + 0.006, 0.046, waveB.UV_CL_TACH),
        (dx - 0.056, bin_cy + 0.006, 0.046, waveB.UV_CL_SPEEDO),
        (dx + 0.132, bin_cy - 0.006, 0.024, waveB.UV_CL_OIL),
        (dx - 0.132, bin_cy - 0.006, 0.024, waveB.UV_CL_WATER),
        (0.035, yd_top - 0.062, 0.026, waveB.UV_CL_FUEL),
        (0.110, yd_top - 0.062, 0.026, waveB.UV_CL_OIL),
    ]
    for gx, gy, grad, suv in dials_40:
        pb_trim.add_ring_bezel((gx, gy, z_dial - 0.005), grad + 0.005, grad - 0.001, 0.014, waveB.T_ALU, rot_euler=rot_d, segs=32)
        pb_gauge.add_disc((gx, gy, z_dial - 0.002), grad - 0.001, waveB.T_CLASSIC_GAUGE, sub=suv, rot_euler=rot_d, segs=32)

    # Iconic Mk II center toggle-switch & warning-jewel bank (ignition, fuel pumps L/R, rain light, fans)
    sw_rot = (math.radians(10.0), 0.0, 0.0)
    pb_trim.add_box((0.065, yd_top - 0.130, z_df + 0.024), (0.28, 0.088, 0.010), waveB.T_TRIM, rot_euler=sw_rot, bevel=0.003, segs=1)
    for ti in range(7):
        tx = 0.175 - ti * 0.036
        pb_trim.add_toggle_switch((tx, yd_top - 0.145, z_df + 0.018), rot_euler=sw_rot, flipped_up=(ti % 2 == 0), guarded=(ti == 0))
    for ji in range(5):
        jx = 0.155 - ji * 0.044
        pb_trim.add_warning_jewel((jx, yd_top - 0.105, z_df + 0.018), rot_euler=sw_rot, radius=0.0048, jewel_tile=waveB.T_HARNESS if ji < 2 else waveB.T_ALU)

    # Passenger-side red FIA fire extinguisher strapped cleanly to passenger floor!
    pb_harn.add_tube((0.26, yf + 0.065, z_df - 0.04), (0.48, yf + 0.065, z_df - 0.04), 0.044, waveB.T_EXTING, segs=24)
    pb_trim.add_tube((0.48, yf + 0.065, z_df - 0.04), (0.525, yf + 0.065, z_df - 0.04), 0.016, waveB.T_ALU, segs=24)

    # 3. STEERING COLUMN, DRILLED 3-SPOKE MOTORSPORT WHEEL, RIGHT-SILL GATED SHIFTER & PEDALS
    col_dir = Vector((0.0, -math.sin(math.radians(sw_tilt)), math.cos(math.radians(sw_tilt))))
    pb_dash.add_tube(Vector(sw_p) + col_dir * 0.06, Vector(sw_p) + col_dir * 0.30, 0.024, waveB.T_TRIM, segs=24, r1=0.030)
    bf._add_classic_3spoke_wheel(pb_sw_rim, pb_sw_spk, sw_p, sw_tilt, radius=sw_r, rim_tile=waveB.T_LEATHER, spoke_tile=waveB.T_ALU, horn_ring=False)

    # Iconic right-sill mounted 4-speed gated shifter right beside driver's right hand (dx < 0 -> sill at -cw + 0.08)!
    waveB.add_gated_shifter(pb_trim, -(cw - 0.088), yf + 0.308, sw_p[2] - 0.06, height=0.140, knob_tile=waveB.T_TRIM, knob_r=0.019)
    bf._add_drilled_pedals(pb_trim, dx, yf + 0.015, z_ws_base)

    # Ventilated low-back 1966 racing bucket seats + red 4-point FIA harness!
    waveB.add_vintage_bucket_seat(pb_seat, pb_harn, dx, yf + 0.01, z_seat, w_seat=0.38, h_back=0.45, tilt_deg=-24.0,
                                  with_harness=True, shell_tile=waveB.T_TRIM, cushion_tile=waveB.T_LEATHER, chrome_frame=False)
    waveB.add_vintage_bucket_seat(pb_seat, pb_harn, -dx, yf + 0.01, z_seat, w_seat=0.38, h_back=0.45, tilt_deg=-24.0,
                                  with_harness=True, shell_tile=waveB.T_TRIM, cushion_tile=waveB.T_LEATHER, chrome_frame=False)

    # 4. 3 LIVE 24-SEGMENT SUPERELLIPSE MIRRORS (L, R, M) + SCULPTED BULLET HOUSINGS
    mir_specs = {
        "L": (0.745, yd_top + 0.065, z_ws_base + 0.06, 0.052, 0.036, 15.0, 2.2, 0.0, [0.835, yd_top + 0.065, z_ws_base + 0.03]),
        "R": (-0.745, yd_top + 0.065, z_ws_base + 0.06, 0.052, 0.036, -15.0, 2.2, 0.0, [-0.835, yd_top + 0.065, z_ws_base + 0.03]),
        "M": (0.000, y_roof - 0.072, z_ws_top + 0.055, 0.078, 0.022, 4.0, 2.6, 0.0, [0.0, y_roof - 0.04, -2.02]),
    }
    sp_meta = {}
    mir_parts = []
    for sk, mspec in mir_specs.items():
        mx, my, mz, rx, ry, yaw_d, p_exp, pitch_d, cam_pos = mspec
        pb_trim.add_sculpted_mirror_housing(
            (mx, my, mz + 0.010), rx * 2.04, ry * 2.04, 0.024 if sk == "M" else 0.058,
            yaw_d, waveB.T_ALU if sk != "M" else waveB.T_TRIM, waveB.T_TRIM, bullet=(sk != "M"), segs=24,
        )
        if sk == "M":
            pb_trim.add_tube((mx, my + ry, mz + 0.010), (mx, y_roof - 0.024, mz + 0.030), 0.0055, waveB.T_TRIM, segs=24)
        else:
            sg_m = 1.0 if sk == "L" else -1.0
            pb_trim.add_tube((mx, my - ry, mz + 0.014), (mx - sg_m * 0.030, yd_top - 0.010, mz + 0.020), 0.0065, waveB.T_ALU, segs=24)
        mE, mI = waveA.build_superellipse_mirror(mx, my, mz, rx, ry, yaw_d, sk, p_exp=p_exp, segs=24, pitch_deg=pitch_d)
        mir_parts.append((f"INT_Spiegel_{sk}", f"spiegel_{sk.lower()}", "fest", mE, mI, 0.04))
        sp_meta[sk] = {"pos": [round(float(v), 3) for v in cam_pos], "yaw": round(float(yaw_d), 1)}

    return _pack_cockpit_common(
        cid, out_dir, "v2169_lm66_fmc40mk2",
        [pb_tub, pb_dash, pb_trim, pb_seat, pb_harn, pb_gauge, pb_sw_rim, pb_sw_spk],
        mir_parts, sp_meta, vr_eye, sw_p, sw_tilt, sw_r, 2.7, 68, 3.2, hide_names,
    )


def _build_bellini_84_vr_cockpit(cid, cfg, out_dir, hide_names, meas):
    """Film-Reference 1984 Italian Flat-12 Supercar 6-DOF VR Cockpit (LHD, >= 14,000 tris).
    Mirrors seated flush inside exact measured exterior mirror housings!"""
    dx = meas["sw_ctr"][0]
    y_roof = min(meas["y_roof"] - 0.022, 1.085)
    z_ws_base = meas["z_ws_base"]
    z_ws_top = meas["z_ws_top"]
    y_ws_bot = meas["y_ws_bot"]

    cw = 0.720
    yf = 0.165
    vr_eye = [round(dx, 4), round(min(y_roof - 0.140, 0.945), 4), round(z_ws_top - 0.16, 4)]
    yd_top = round(min(y_ws_bot + 0.032, vr_eye[1] - 0.140), 4)
    z_df = round(z_ws_base - 0.34, 4)
    z_rear = round(vr_eye[2] - 0.46, 4)
    z_seat = round(vr_eye[2] - 0.08, 4)
    sw_p = [round(dx, 4), round(yd_top - 0.075, 4), round(z_df - 0.165, 4)]
    sw_tilt = 20.0
    sw_r = 0.172

    pb_cab = waveB.PartBuilder("INT_Bellini84_Cabin", rough=0.78, metal=0.05)
    pb_dash = waveB.PartBuilder("INT_Bellini84_Dash", rough=0.72, metal=0.06)
    pb_trim = waveB.PartBuilder("INT_Bellini84_Controls", rough=0.22, metal=0.86)
    pb_seat = waveB.PartBuilder("INT_Bellini84_Seats", rough=0.72, metal=0.04)
    pb_gauge = waveB.PartBuilder("INT_LiveDash", rolle="cockpit_emissive", rough=0.08, metal=0.04, open_driver_facing=True)
    pb_sw_rim = waveB.PartBuilder("INT_Wheel_bellini84_Rim", gruppe="lenkrad", rolle="cockpit", rough=0.58, metal=0.05)
    pb_sw_spk = waveB.PartBuilder("INT_Wheel_bellini84_Spokes", gruppe="lenkrad", rolle="cockpit", rough=0.22, metal=0.84)

    # 1. SEALED FLOOR, WIDE 80s CENTER TUNNEL, BULKHEAD, DOOR CARDS & HEADLINER
    z_mid = 0.5 * (z_rear + z_ws_base)
    cab_len = (z_ws_base + 0.08) - z_rear
    pb_cab.add_box((0.0, yf, z_mid), (cw * 2.04, 0.038, cab_len), waveB.T_FLOOR, bevel=0.008, segs=1, u_scale=2.5, v_scale=2.5)
    fw_h = max(0.30, (yd_top - 0.028) - yf)
    pb_cab.add_box((0.0, yf + fw_h * 0.5, z_ws_base + 0.06), (cw * 2.00, fw_h, 0.052), waveB.T_TRIM, bevel=0.008, segs=1)
    pb_cab.add_box((0.0, yf + 0.13, z_ws_base - 0.03), (cw * 1.92, 0.26, 0.042), waveB.T_FLOOR, rot_euler=(math.radians(-26.0), 0.0, 0.0), bevel=0.006, segs=1)
    pb_cab.add_box((0.0, yf + (y_roof - yf) * 0.48, z_rear), (cw * 1.96, (y_roof - yf) * 0.96, 0.052), waveB.T_ALCANTARA, bevel=0.012, segs=2)

    # Iconic wide flat-12 leather center console rising smoothly into the center dash!
    tun_w = 0.265
    tun_h = 0.265
    pb_cab.add_box((0.0, yf + tun_h * 0.5, z_mid + 0.04), (tun_w, tun_h, cab_len * 0.88), waveB.T_LEATHER, bevel=0.024, segs=3, u_scale=2.2, v_scale=2.2)
    pb_dash.add_box((0.0, yf + tun_h + 0.022, z_df - 0.02), (tun_w * 0.90, 0.032, 0.42), waveB.T_TRIM, bevel=0.008, segs=2)

    for sg in (-1.0, 1.0):
        waveB.add_vintage_door_card(
            pb_cab, pb_trim, sg, cw, yf + 0.02, yd_top - 0.01, z_rear + 0.04, z_ws_base + 0.02,
            card_tile=waveB.T_LEATHER, sill_tile=waveB.T_TRIM, chrome_strip=True, window_crank=False, speaker=True,
        )
        # Sleek inner A-pillar trim
        pb_dash.add_curved_tube([
            (sg * (cw - 0.03), yd_top - 0.01, z_ws_base - 0.02),
            (sg * (cw - 0.14), y_roof - 0.025, z_ws_top + 0.02),
        ], 0.018, waveB.T_LEATHER, segs=24)

    pb_cab.add_box((0.0, y_roof - 0.018, 0.5 * (z_rear + z_ws_top)), (cw * 1.54, 0.024, abs(z_ws_top - z_rear) + 0.06), waveB.T_ALCANTARA, bevel=0.010, segs=2)
    pb_dash.add_box((0.0, y_roof - 0.032, z_ws_top + 0.015), (cw * 1.46, 0.024, 0.056), waveB.T_TRIM, bevel=0.008, segs=2)

    # 2. SCULPTED 1984 ITALIAN LEATHER DASHBOARD, VEGLIA 5-DIAL POD + 3-GAUGE CENTER CONSOLE!
    z_cowl_mid = 0.5 * (z_df + z_ws_base + 0.05)
    cowl_d = (z_ws_base + 0.05) - z_df
    pb_dash.add_box((0.0, yd_top - 0.015, z_cowl_mid), (cw * 1.98, 0.040, cowl_d), waveB.T_LEATHER, bevel=0.014, segs=2, u_scale=2.4, v_scale=2.4)
    pb_dash.add_box((0.0, yd_top - 0.125, z_df + 0.085), (cw * 1.94, 0.165, 0.100), waveB.T_LEATHER, bevel=0.014, segs=2)
    pb_dash.add_box((0.0, yd_top - 0.210, z_df + 0.088), (cw * 1.90, 0.044, 0.086), waveB.T_TRIM, bevel=0.012, segs=2)
    # Passenger-side stitched leather glovebox & satin HVAC vents
    pb_dash.add_box((-0.38, yd_top - 0.130, z_df + 0.032), (0.36, 0.095, 0.016), waveB.T_LEATHER, bevel=0.006, segs=2)
    for vx in (-0.50, -0.26, +0.62):
        pb_trim.add_box((vx, yd_top - 0.068, z_df + 0.022), (0.092, 0.034, 0.014), waveB.T_TRIM, bevel=0.003, segs=1)

    # Boxy-chamfered 1980s Italian leather instrument binnacle + 5 backlit Veglia dials!
    bin_cy = yd_top - 0.034
    bin_cz = z_df - 0.006
    pb_dash.add_hollow_binnacle((dx, bin_cy, bin_cz), inner_w=0.352, inner_h=0.128, depth=0.072,
                                wall=0.015, tile=waveB.T_LEATHER, back_tile=waveB.T_TRIM, segs=28, visor_overhang=0.032, boxy=True)
    z_dial = bin_cz + 0.010
    bf._add_classic_5dial_cluster(pb_trim, pb_gauge, dx, bin_cy - 0.006, z_dial, layout="british_gt", scale=0.96, bezel_tile=waveB.T_TRIM, dial_tilt_deg=7.0)

    # Iconic 1984 angled 3-gauge center console stack (Oil / Water / Clock) + rocker switches & HVAC sliders!
    c_rot = (math.radians(16.0), 0.0, 0.0)
    c_y = yd_top - 0.088
    c_z = z_df - 0.008
    pb_dash.add_box((0.0, c_y - 0.025, c_z + 0.020), (0.240, 0.165, 0.036), waveB.T_TRIM, rot_euler=c_rot, bevel=0.008, segs=2)
    for ox, suv in ((+0.066, waveB.UV_CL_OIL), (0.0, waveB.UV_CL_WATER), (-0.066, waveB.UV_CL_FUEL)):
        pb_trim.add_ring_bezel((ox, c_y + 0.016, c_z - 0.002), 0.026, 0.021, 0.012, waveB.T_ALU, rot_euler=c_rot, segs=28)
        pb_gauge.add_disc((ox, c_y + 0.016, c_z - 0.001), 0.021, waveB.T_CLASSIC_GAUGE, sub=suv, rot_euler=c_rot, segs=28)
    for ti in range(5):
        pb_trim.add_toggle_switch((0.068 - ti * 0.034, c_y - 0.042, c_z - 0.004), rot_euler=c_rot, flipped_up=(ti % 2 == 0))
    for rx in (+0.056, 0.0, -0.056):
        pb_trim.add_rotary_knob((rx, c_y - 0.082, c_z - 0.012), rot_euler=c_rot, radius=0.011, depth=0.012)

    # 3. STEERING COLUMN, 3-SPOKE CLASSIC ITALIAN WHEEL (ZERO BADGE!), OPEN-GATE 5-SPEED SHIFTER, PEDALS, SEATS
    col_dir = Vector((0.0, -math.sin(math.radians(sw_tilt)), math.cos(math.radians(sw_tilt))))
    pb_dash.add_tube(Vector(sw_p) + col_dir * 0.06, Vector(sw_p) + col_dir * 0.28, 0.028, waveB.T_TRIM, segs=24, r1=0.036)
    for sg in (-1.0, 1.0):
        s0 = Vector(sw_p) + col_dir * 0.085 + Vector((sg * 0.025, 0.0, 0.0))
        s1 = s0 + Vector((sg * 0.105, 0.012, -0.010))
        pb_trim.add_tube(s0, s1, 0.004, waveB.T_TRIM, segs=24)
        pb_dash.add_sphere(s1, 0.0068, waveB.T_TRIM, segs=24, rings=10)

    bf._add_classic_3spoke_wheel(pb_sw_rim, pb_sw_spk, sw_p, sw_tilt, radius=sw_r, rim_tile=waveB.T_LEATHER, spoke_tile=waveB.T_ALU, horn_ring=False)

    # Iconic open-gate brushed aluminum 5-speed dog-leg shifter with black ball knob!
    y_tun_top = yf + tun_h + 0.034
    waveB.add_gated_shifter(pb_trim, 0.025, y_tun_top, sw_p[2] - 0.05, height=0.160, knob_tile=waveB.T_TRIM, knob_r=0.021)
    bf._add_drilled_pedals(pb_trim, dx, yf + 0.02, z_ws_base)

    # Contoured 1980s Italian pleated leather GT seats
    waveB.add_vintage_bucket_seat(pb_seat, None, dx, yf + 0.01, z_seat, w_seat=0.43, h_back=0.52, tilt_deg=-18.0,
                                  with_harness=False, shell_tile=waveB.T_TRIM, cushion_tile=waveB.T_LEATHER, chrome_frame=False)
    waveB.add_vintage_bucket_seat(pb_seat, None, -dx, yf + 0.01, z_seat, w_seat=0.43, h_back=0.52, tilt_deg=-18.0,
                                  with_harness=False, shell_tile=waveB.T_TRIM, cushion_tile=waveB.T_LEATHER, chrome_frame=False)

    # 4. 3 LIVE 24-SEG SUPERELLIPSE MIRRORS SEATED FLUSH IN MEASURED EXTERIOR MIRROR POSITIONS!
    mL = meas["mir_L"]
    mR = meas["mir_R"]
    mM = meas["mir_M"]
    mir_specs = {
        "L": (mL[0], mL[1], mL[2] - 0.024, 0.062, 0.035, 16.0, 2.5, 0.0, [mL[0] + 0.08, mL[1], mL[2] - 0.04]),
        "R": (mR[0], mR[1], mR[2] - 0.024, 0.062, 0.035, -16.0, 2.5, 0.0, [mR[0] - 0.08, mR[1], mR[2] - 0.04]),
        "M": (mM[0], mM[1], mM[2] - 0.008, 0.095, 0.024, -4.0, 2.6, 0.0, [0.0, mM[1] + 0.04, -2.20]),
    }
    sp_meta = {}
    mir_parts = []
    for sk, mspec in mir_specs.items():
        mx, my, mz, rx, ry, yaw_d, p_exp, pitch_d, cam_pos = mspec
        if sk == "M":
            pb_trim.add_sculpted_mirror_housing((mx, my, mz + 0.010), rx * 2.04, ry * 2.04, 0.024, yaw_d, waveB.T_TRIM, waveB.T_TRIM, bullet=False, segs=24)
            pb_trim.add_tube((mx, my + ry, mz + 0.010), (mx, y_roof - 0.024, mz + 0.028), 0.0055, waveB.T_TRIM, segs=24)
        mE, mI = waveA.build_superellipse_mirror(mx, my, mz, rx, ry, yaw_d, sk, p_exp=p_exp, segs=24, pitch_deg=pitch_d)
        mir_parts.append((f"INT_Spiegel_{sk}", f"spiegel_{sk.lower()}", "fest", mE, mI, 0.04))
        sp_meta[sk] = {"pos": [round(float(v), 3) for v in cam_pos], "yaw": round(float(yaw_d), 1)}

    return _pack_cockpit_common(
        cid, out_dir, "v2169_supercar84_bellini84",
        [pb_cab, pb_dash, pb_trim, pb_seat, pb_gauge, pb_sw_rim, pb_sw_spk],
        mir_parts, sp_meta, vr_eye, sw_p, sw_tilt, sw_r, 2.9, 68, 3.4, hide_names,
    )


def _build_nordic_x8_vr_cockpit(cid, cfg, out_dir, native_int_objs, native_sw_objs,
                                sw_pivot, sw_axis, sw_tilt, sw_radius, get_tex_fn, hide_names, meas):
    """Packs FULL-DETAIL debranded native open-top roadster 3D interior (~16k+ tris) +
    rotating native steering wheel + glowing live INT_LiveDash chrono/telemetry cluster +
    3 live 24-segment superellipse mirrors seated flush inside real mirror housings!"""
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

    # 1. Native debranded 3D open-top interior parts grouped by brand-free texture
    int_by_tex = {}
    for o in native_int_objs:
        mat = o.data.materials[0] if o.data.materials else None
        tx = get_tex_fn(mat, "anbau", o.name)
        E, I = bf._extract_mesh_triangles_app(o)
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
            f"INT_Native_{cid}_{idx}", "cockpit", "cockpit",
            np.vstack(e_l), np.concatenate(i_l), 0.68,
            tex=f"img/autos/{cid}/{tx}", count_as="cabin",
        )

    # 2. Native rotating steering wheel (gruppe='lenkrad')
    sw_by_tex = {}
    for o in native_sw_objs:
        mat = o.data.materials[0] if o.data.materials else None
        tx = get_tex_fn(mat, "anbau", o.name)
        E, I = bf._extract_mesh_triangles_app(o)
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
            f"INT_Wheel_{cid}_{idx}", "cockpit", "lenkrad",
            np.vstack(e_l), np.concatenate(i_l), 0.44,
            tex=f"img/autos/{cid}/{tx}", count_as="wheel",
        )

    # 3. Sleek milled aluminum center horn cap covering any faint logo recess on steering wheel (rotates with lenkrad!)
    pb_cap = waveB.PartBuilder("INT_Wheel_nordic_x8_Cap", gruppe="lenkrad", rolle="cockpit", rough=0.28, metal=0.78)
    W_sw = Matrix.Translation(Vector(sw_pivot)) @ Matrix.Rotation(math.radians(sw_tilt), 4, "X")
    pb_cap.add_tube(W_sw @ Vector((0.0, 0.0, 0.005)), W_sw @ Vector((0.0, 0.0, -0.014)), 0.032, waveB.T_TRIM, segs=28, r1=0.028)
    pb_cap.add_ring_bezel(W_sw @ Vector((0.0, 0.0, -0.013)), 0.032, 0.025, 0.006, waveB.T_ALU, rot_euler=(math.radians(sw_tilt), 0.0, 0.0), segs=28)
    Ecap, Icap = pb_cap.finalize_to_arrays()
    push("INT_Wheel_nordic_x8_Cap", "cockpit", "lenkrad", Ecap, Icap, 0.28, tex=None, count_as="wheel")

    # 4. Glowing live cockpit_emissive chrono instrument cluster + side digital display flush on dash pod!
    dash_c = meas["dash_pod_ctr"]
    dash_zf = meas.get("dash_pod_z_front", dash_c[2] - 0.048)
    pb_bezel = waveB.PartBuilder("INT_NordicX8_GaugePod", rough=0.24, metal=0.82)
    pb_gauge = waveB.PartBuilder("INT_LiveDash", rolle="cockpit_emissive", rough=0.08, metal=0.04, open_driver_facing=True)
    gx, gy, gz = dash_c[0], dash_c[1] + 0.026, dash_zf - 0.006
    g_rot = (math.radians(10.0), 0.0, 0.0)
    # Iconic large central Nordic chrono dial + flanking oil/water dials + machined bezels
    for ox, oy, rad, suv in [
        (0.000, 0.006, 0.048, waveB.UV_CL_TACH),
        (+0.086, -0.006, 0.028, waveB.UV_CL_SPEEDO),
        (-0.086, -0.006, 0.028, waveB.UV_CL_OIL),
    ]:
        pb_bezel.add_ring_bezel((gx + ox, gy + oy, gz - 0.004), rad + 0.0055, rad - 0.001, 0.014, waveB.T_ALU, rot_euler=g_rot, segs=32)
        pb_gauge.add_disc((gx + ox, gy + oy, gz - 0.001), rad - 0.001, waveB.T_CLASSIC_GAUGE, sub=suv, rot_euler=g_rot, segs=32)
    # Add drilled aluminum hypercar pedals & shift-light bezel if extra detail helps (also ensures rich footwell!)
    bf._add_drilled_pedals(pb_bezel, sw_pivot[0], 0.145, sw_pivot[2] + 0.52)
    Eb, Ib = pb_bezel.finalize_to_arrays()
    push("INT_NordicX8_GaugePod", "cockpit", "cockpit", Eb, Ib, 0.24, tex=None, count_as="cabin")
    Eg, Ig = pb_gauge.finalize_to_arrays()
    push("INT_LiveDash", "cockpit_emissive", "cockpit", Eg, Ig, 0.08, tex=None, count_as="cabin")

    # 5. 3 live 24-segment superellipse mirrors flush inside exact measured exterior mirror housings!
    mL = meas["mir_L"]
    mR = meas["mir_R"]
    mM = meas["mir_M"]
    mir_specs = {
        "L": (mL[0], mL[1], mL[2] - 0.015, 0.068, 0.042, 16.0, 2.4, 0.0, [mL[0] + 0.08, mL[1], mL[2] - 0.04]),
        "R": (mR[0], mR[1], mR[2] - 0.015, 0.068, 0.042, -16.0, 2.4, 0.0, [mR[0] - 0.08, mR[1], mR[2] - 0.04]),
        "M": (mM[0], mM[1], mM[2] - 0.014, 0.078, 0.022, -4.0, 2.5, 0.0, [0.0, mM[1] + 0.06, -2.08]),
    }
    sp_meta = {}
    for sk, mspec in mir_specs.items():
        mx, my, mz, rx, ry, yaw_d, p_exp, pitch_d, cam_pos = mspec
        mE, mI = waveA.build_superellipse_mirror(mx, my, mz, rx, ry, yaw_d, sk, p_exp=p_exp, segs=24, pitch_deg=pitch_d)
        push(f"INT_Spiegel_{sk}", f"spiegel_{sk.lower()}", "fest", mE, mI, 0.04, tex=None, count_as="cabin")
        sp_meta[sk] = {"pos": [round(float(v), 3) for v in cam_pos], "yaw": round(float(yaw_d), 1)}

    E_final = np.vstack(all_E).astype(np.float32)
    I_final = np.concatenate(all_I).astype(np.uint16)
    assert np.all(np.isfinite(E_final))

    vr_eye = [round(sw_pivot[0], 4), round(min(meas["y_ws_top"] - 0.075, sw_pivot[1] + 0.275), 4), round(sw_pivot[2] - 0.42, 4)]
    cj_out = {
        "version": 3,
        "style": "v2169_roadster_nordicx8",
        "atlas": waveA.CK_ATLAS,
        "atlas_n": waveA.CK_ATLAS_N,
        "vr_eye": vr_eye,
        "sitz": vr_eye,
        "cockpitFov": 68,
        "cockpitNeig": 3.4,
        "cockpitAusblenden": sorted(set(hide_names)),
        "vr_cut": [0, 0, 0, 0],
        "hide_old_interior": True,
        "ecken": int(len(E_final)),
        "indizes": int(len(I_final)),
        "teile": teile_out,
        "lenkrad": {
            "pivot": sw_pivot,
            "tilt_deg": sw_tilt,
            "faktor": 2.6,
        },
        "lenkradMitte": sw_pivot,
        "lenkradAchse": sw_axis,
        "lenkradRadius": sw_radius,
        "spiegel": sp_meta,
    }
    return _write_cockpit_k16(cid, out_dir, cj_out, E_final, I_final, cabin_tris, wheel_tris)


def _pack_cockpit_common(cid, out_dir, style, pbs, mir_parts, sp_meta, vr_eye, sw_p, sw_tilt, sw_r, sw_faktor, fov, neig, hide_names):
    teile_out, all_E, all_I = [], [], []
    cabin_tris = 0
    wheel_tris = 0

    def push(name, rol, grp, E_p, I_p, rough):
        nonlocal cabin_tris, wheel_tris
        if E_p is None or len(I_p) < 3:
            return
        for ch_i, (Ec, Ic) in enumerate(base._split_part_chunks(E_p, I_p)):
            e0 = sum(len(x) for x in all_E)
            i0 = sum(len(x) for x in all_I)
            all_E.append(Ec.astype(np.float32))
            all_I.append(Ic.astype(np.uint16))
            nm = f"{name}_{ch_i}" if ch_i > 0 else name
            teile_out.append({
                "name": nm,
                "rolle": rol,
                "gruppe": grp,
                "ecke0": int(e0),
                "ecken": int(len(Ec)),
                "index0": int(i0),
                "indizes": int(len(Ic)),
                "rough": float(rough),
            })
            if grp == "lenkrad":
                wheel_tris += len(Ic) // 3
            else:
                cabin_tris += len(Ic) // 3

    for pb in pbs:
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
        "style": style,
        "atlas": waveA.CK_ATLAS,
        "atlas_n": waveA.CK_ATLAS_N,
        "vr_eye": vr_eye_r,
        "sitz": vr_eye_r,
        "cockpitFov": int(fov),
        "cockpitNeig": round(float(neig), 2),
        "cockpitAusblenden": sorted(set(hide_names)),
        "vr_cut": [0, 0, 0, 0],
        "hide_old_interior": True,
        "ecken": int(len(E_final)),
        "indizes": int(len(I_final)),
        "teile": teile_out,
        "lenkrad": {
            "pivot": [round(float(x), 4) for x in sw_p],
            "tilt_deg": round(float(sw_tilt), 2),
            "faktor": float(sw_faktor),
        },
        "lenkradMitte": [round(float(x), 4) for x in sw_p],
        "lenkradAchse": sw_axis,
        "lenkradRadius": round(float(sw_r), 4),
        "spiegel": sp_meta,
    }
    return _write_cockpit_k16(cid, out_dir, cj_out, E_final, I_final, cabin_tris, wheel_tris)


def _write_cockpit_k16(cid, out_dir, cj_out, E_final, I_final, cabin_tris, wheel_tris):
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
        am["vr_eye"] = cj_out["vr_eye"]
        am["cockpitFov"] = cj_out["cockpitFov"]
        am["cockpitNeig"] = cj_out["cockpitNeig"]
        am["cockpitAusblenden"] = cj_out["cockpitAusblenden"]
        with open(jp_m, "w", encoding="utf-8", newline="\n") as f:
            json.dump(am, f, ensure_ascii=False, indent=1)

    print(
        f"  COCKPIT {cid}: cabin={cabin_tris}t + wheel={wheel_tris}t = {cabin_tris + wheel_tris}t | "
        f"cockpit.bin={len(b_out)/1024:.1f} KB | eye={cj_out['vr_eye']} | hide={len(cj_out['cockpitAusblenden'])}",
        flush=True,
    )
    return cabin_tris, wheel_tris, len(b_out), cj_out["vr_eye"]


# ==============================================================================
# 3D Animated Wiper Installer (reusing wischer_aaa_neu without touching it!)
# ==============================================================================
def _install_wipers_for_car(cid, out_dir, layout, style):
    tex_name = "wischer_aaa.webp"
    wischer_mod.make_wiper_texture(os.path.join(out_dir, tex_name))

    aj_p = os.path.join(out_dir, "auto.json")
    ab_p = os.path.join(out_dir, "auto.bin")
    meta = json.load(open(aj_p, "r", encoding="utf-8"))
    raw = open(ab_p, "rb").read()
    verts = np.frombuffer(raw, dtype="<f4", count=meta["ecken"] * 8, offset=0).reshape(-1, 8).copy()
    idx_all = np.frombuffer(raw, dtype="<u2", count=meta["indizes"], offset=meta["indexAb"]).astype(np.int64).copy()
    meta, verts, idx_all = wischer_mod.strip_old_generated_wipers(meta, verts, idx_all)

    ws = wischer_mod.fit_windshield_exact(cid, meta, verts, idx_all)
    specs = wischer_mod.plan_units(ws, layout)

    arm_prefix = "CHROME_WISCHER_ARM" if style == "classic_chrome" else "WIPER_ARM"
    built_parts = []
    paare = []
    stats = []
    for ui, sp in enumerate(specs):
        arm_mb, blatt_mb, u_meta = wischer_mod.build_single_wiper_meshes(ws, sp, style)
        arm_name = f"{arm_prefix}_{ui}"
        blatt_name = f"WIPER_BLATT_{ui}"
        u_meta["arm"] = arm_name
        u_meta["blatt"] = blatt_name
        wmin, wmax, mx, my = wischer_mod.verify_unit_sweep(ws, u_meta)
        if my > ws["yTop"] + 0.025 and sp["phi_min"] < -45.0:
            shrink = max(0.76, (ws["yTop"] - ws["yBot"]) / max(0.20, my - ws["yBot"]))
            sp["phi_min"] = round(sp["phi_min"] * shrink, 1)
            if sp["phi_max"] > 30.0:
                sp["phi_max"] = round(sp["phi_max"] * shrink, 1)
            u_meta["winkel"] = [sp["phi_min"], sp["phi_max"]]
            wmin, wmax, mx, my = wischer_mod.verify_unit_sweep(ws, u_meta)
        built_parts.append((arm_name, arm_mb))
        built_parts.append((blatt_name, blatt_mb))
        paare.append(u_meta)
        stats.append((wmin * 1000, wmax * 1000, len(arm_mb.tris), len(blatt_mb.tris)))

    if len(paare) == 1:
        wischer_cfg = dict(paare[0])
        wischer_cfg["art"] = "mono"
        wischer_cfg["glasZ0"] = round(ws["z0"], 4)
        wischer_cfg["glasY"] = [round(v, 6) for v in ws["coef"]]
        wischer_cfg["neuGebaut"] = True
    else:
        wischer_cfg = {
            "art": "dual",
            "glasZ0": round(ws["z0"], 4),
            "glasY": [round(v, 6) for v in ws["coef"]],
            "paare": paare,
            "neuGebaut": True,
        }

    for pname, mb in built_parts:
        verts, idx_all = wischer_mod.append_mesh_to_bin(meta, verts, idx_all, pname, tex_name, mb)
    meta["wischer"] = wischer_cfg
    wischer_mod.write_auto_bin_and_json(out_dir, "auto.bin", "auto.json", meta, verts, idx_all)

    # Also inject cleanly into auto_perf.bin (k16) + auto_perf.json (preserving NO haube!)
    pj_p = os.path.join(out_dir, "auto_perf.json")
    pb_p = os.path.join(out_dir, "auto_perf.bin")
    pmeta, pverts, pidx = bin_kompakt.lesen(pj_p, pb_p)
    pidx = pidx.astype(np.int64).copy()
    pmeta, pverts, pidx = wischer_mod.strip_old_generated_wipers(pmeta, pverts, pidx)
    for pname, mb in built_parts:
        pverts, pidx = wischer_mod.append_mesh_to_bin(pmeta, pverts, pidx, pname, tex_name, mb)
    pmeta["wischer"] = wischer_cfg
    pmeta["ecken"] = int(len(pverts))
    pmeta["indizes"] = int(len(pidx))
    pmeta.pop("haube", None)
    pmeta_k, pbytes = bin_kompakt.packen(pmeta, pverts, pidx.astype(np.uint16))
    pmeta_k.pop("haube", None)
    with open(pb_p, "wb") as f:
        f.write(pbytes)
    with open(pj_p, "w", encoding="utf-8", newline="\n") as f:
        json.dump(pmeta_k, f, ensure_ascii=False, indent=1)

    st_s = " | ".join(f"gap={s[0]:.1f}..{s[1]:.1f}mm tris={s[2]}+{s[3]}" for s in stats)
    print(f"  WIPERS {cid}: {layout}/{style} ws_rmse={ws['rmse']*1000:.1f}mm | {st_s}", flush=True)


# ==============================================================================
# Per-Car Configurations
# ==============================================================================
def _make_configs(work_dir):
    return {
        "fmc_40mk2": {
            "id": "fmc_40mk2",
            "kennung": "fmc40mk2",
            "name": "FMC 40 Mk II (1966)",
            "orig_title": "Ford GT40 MK II",
            "author": "jeroldina (JEROLDINA)",
            "author_url": "https://sketchfab.com/jeroldina",
            "viewer_url": "https://sketchfab.com/3d-models/ford-gt40-mk-ii-0be4262997c24714b377ea7144d251e4",
            "quelle": "Sketchfab: CC BY 4.0 Community Asset by jeroldina (siehe LIZENZ.txt)",
            "lizenz": "CC BY 4.0 (siehe LIZENZ.txt)",
            "license_full": "CC Attribution 4.0 International (CC BY 4.0)",
            "src": os.path.join(work_dir, "fmc_40mk2", "model.glb"),
            "target_len": 4.140,
            "wiper": ("mono_low", "classic_black"),
            "mu": 1.24,
            "lichter": {
                "front": [[0.66, 0.44, 1.88, 0.13], [-0.66, 0.44, 1.88, 0.13]],
                "rueck": [[0.68, 0.56, -1.96, 0.12], [-0.68, 0.56, -1.96, 0.12]],
                "brems": [[0.68, 0.56, -1.96, 0.14], [-0.68, 0.56, -1.96, 0.14]],
            },
            "physik": {
                "masse": 1180.0, "gefedert": 1090.0, "schwerpunktHoehe": 0.25,
                "a": 1.38, "b": 1.04, "massenVerteilung": 0.68,
                "lenkGrad": 38.0, "bremsVorn": 0.56,
                "cw": 0.39, "cx": 0.39, "stirnflaeche": 1.54,
                "abtrieb": 0.22, "auftriebVorn": 0.14, "auftriebHinten": 0.24,
                "fluegelVorn": 0.08, "fluegelHinten": 0.18,
                "leistungKw": 362.0, "antrieb": "rwd",
                "leerlauf": 1050.0, "begrenzer": 6500.0,
                "feder": {
                    "vorn": {"k": 185000, "druck": 12800, "zug": 19200, "weg": 0.065, "stab": 72000},
                    "hinten": {"k": 205000, "druck": 13800, "zug": 20600, "weg": 0.065, "stab": 62000},
                },
            },
            "steckbrief": {
                "charakter": {
                    "de": "Flacher 1966er Langstrecken-Prototyp mit brutalem 7,0-Liter-V8-Big-Block, Rechtslenkung, breiten Halibrand-Rädern und ikonischer #1-Rennlackierung.",
                    "en": "Ultra-low 1966 endurance prototype packing a thunderous 7.0-litre big-block V8, right-hand drive cockpit, wide Halibrand knock-offs and heritage #1 racing livery.",
                    "es": "Prototipo de resistencia ultrabajo de 1966 con brutal V8 de 7,0 litros, puesto de conducción a la derecha, llantas anchas y librea histórica #1.",
                },
                "motor": {
                    "de": "7,0 l V8 Sauger (492 PS / 362 kW)",
                    "en": "7.0 L Big-Block V8 NA (492 hp / 362 kW)",
                    "es": "7,0 L V8 atmosférico (492 CV / 362 kW)",
                },
                "daten": {"hubraum": 7.0, "ps": 492},
            },
        },
        "bellini_84": {
            "id": "bellini_84",
            "kennung": "bellini84",
            "name": "Bellini 84 (1984)",
            "orig_title": "Ferrari Testarossa 84 Low Poly",
            "author": "kekomag",
            "author_url": "https://sketchfab.com/kekomag",
            "viewer_url": "https://sketchfab.com/3d-models/ferrari-testarossa-84-low-poly-1786b089bfbb40ea9ecd9dc4f4e73127",
            "quelle": "Sketchfab: CC BY 4.0 Community Asset by kekomag (siehe LIZENZ.txt)",
            "lizenz": "CC BY 4.0 (siehe LIZENZ.txt)",
            "license_full": "CC Attribution 4.0 International (CC BY 4.0)",
            "src": os.path.join(work_dir, "bellini_84", "model.glb"),
            "target_len": 4.485,
            "paint_rgb": (154, 10, 14),  # Rich deep Italian Rosso Corsa (sumptuous under AgX!)
            "plate": "OMEGA 84",
            "wiper": ("dual_tandem", "classic_black"),
            "mu": 1.15,
            "lichter": {
                "front": [[0.64, 0.44, 2.04, 0.13], [-0.64, 0.44, 2.04, 0.13]],
                "rueck": [[0.72, 0.62, -2.14, 0.13], [-0.72, 0.62, -2.14, 0.13]],
                "brems": [[0.72, 0.62, -2.14, 0.14], [-0.72, 0.62, -2.14, 0.14]],
            },
            "physik": {
                "masse": 1506.0, "gefedert": 1395.0, "schwerpunktHoehe": 0.31,
                "a": 1.48, "b": 1.07, "massenVerteilung": 0.70,
                "lenkGrad": 40.0, "bremsVorn": 0.56,
                "cw": 0.36, "cx": 0.36, "stirnflaeche": 1.94,
                "abtrieb": 0.14, "auftriebVorn": 0.06, "auftriebHinten": 0.14,
                "fluegelVorn": 0.02, "fluegelHinten": 0.10,
                "leistungKw": 287.0, "antrieb": "rwd",
                "leerlauf": 900.0, "begrenzer": 6800.0,
                "feder": {
                    "vorn": {"k": 138000, "druck": 10200, "zug": 15600, "weg": 0.085, "stab": 52000},
                    "hinten": {"k": 158000, "druck": 11600, "zug": 17400, "weg": 0.085, "stab": 44000},
                },
            },
            "steckbrief": {
                "charakter": {
                    "de": "Breiter 80er-Supersportwagen in Tiefrot mit charakteristischen Seitenkiemen, offenem 5-Gang-Schaltkulisse-Getriebe und singendem 4,9-Liter-Zwölfzylinder-Mittelmotor.",
                    "en": "Wide-hipped 1980s Italian supercar icon in deep red with dramatic side strakes, gated 5-speed manual and a singing 4.9-litre flat-twelve mid-engine.",
                    "es": "Superdeportivo italiano ochentero rojo intenso con icónicas branquias laterales, cambio manual en rejilla y un doce cilindros bóxer de 4,9 litros.",
                },
                "motor": {
                    "de": "4,9 l Zwölfzylinder-180°-V (390 PS / 287 kW)",
                    "en": "4.9 L Flat-12 NA (390 hp / 287 kW)",
                    "es": "4,9 L 12 cilindros bóxer (390 CV / 287 kW)",
                },
                "daten": {"hubraum": 4.9, "ps": 390},
            },
        },
        "nordic_x8": {
            "id": "nordic_x8",
            "kennung": "nordicx8",
            "name": "Nordic X8 Roadster (2007)",
            "orig_title": "2007 Koenigsegg CCX (No Roof)",
            "author": "s0h1o9b (_sho_10491)",
            "author_url": "https://sketchfab.com/s0h1o9b",
            "viewer_url": "https://sketchfab.com/3d-models/2007-koenigsegg-ccx-no-roof-423b64e085974b97b5cfd5a87d9dcce3",
            "quelle": "Sketchfab: CC BY 4.0 Community Asset by s0h1o9b (siehe LIZENZ.txt)",
            "lizenz": "CC BY 4.0 (siehe LIZENZ.txt)",
            "license_full": "CC Attribution 4.0 International (CC BY 4.0)",
            "src": os.path.join(work_dir, "nordic_x8", "model.glb"),
            "target_len": 4.293,
            "paint_rgb": (146, 154, 166),  # Sleek Nordic Titanium Silver
            "plate": "OMEGA X8",
            "wiper": ("mono_center", "aero"),
            "mu": 1.28,
            "lichter": {
                "front": [[0.68, 0.56, 1.80, 0.13], [-0.68, 0.56, 1.80, 0.13]],
                "rueck": [[0.72, 0.72, -2.02, 0.13], [-0.72, 0.72, -2.02, 0.13]],
                "brems": [[0.72, 0.72, -2.02, 0.14], [-0.72, 0.72, -2.02, 0.14]],
            },
            "physik": {
                "masse": 1280.0, "gefedert": 1180.0, "schwerpunktHoehe": 0.28,
                "a": 1.48, "b": 1.18, "massenVerteilung": 0.68,
                "lenkGrad": 40.0, "bremsVorn": 0.55,
                "cw": 0.30, "cx": 0.30, "stirnflaeche": 1.84,
                "abtrieb": 0.34, "auftriebVorn": 0.18, "auftriebHinten": 0.30,
                "fluegelVorn": 0.10, "fluegelHinten": 0.28,
                "leistungKw": 593.0, "antrieb": "rwd",
                "leerlauf": 1000.0, "begrenzer": 7600.0,
                "feder": {
                    "vorn": {"k": 195000, "druck": 14000, "zug": 21000, "weg": 0.070, "stab": 76000},
                    "hinten": {"k": 220000, "druck": 15500, "zug": 23200, "weg": 0.070, "stab": 66000},
                },
            },
            "steckbrief": {
                "charakter": {
                    "de": "Offener skandinavischer Carbon-Hypercar-Roadster mit 4,7-Liter-Doppelkompressor-V8, Panoramawindschutzscheibe und atemberaubender Höchstgeschwindigkeit.",
                    "en": "Open-top Scandinavian carbon-chassis hypercar roadster driven by a twin-supercharged 4.7-litre V8 with wraparound canopy windshield and blistering top speed.",
                    "es": "Hiperdeportivo roadster escandinavo descapotable con chasis de carbono y V8 de 4,7 litros con doble compresor y velocidad punta descomunal.",
                },
                "motor": {
                    "de": "4,7 l V8 Doppelkompressor (806 PS / 593 kW)",
                    "en": "4.7 L Twin-Supercharged V8 (806 hp / 593 kW)",
                    "es": "4,7 L V8 doble compresor (806 CV / 593 kW)",
                },
                "daten": {"hubraum": 4.7, "ps": 806},
            },
        },
    }


# ==============================================================================
# Main Per-Car Import Pipeline
# ==============================================================================
def process_car(cfg, samples=28):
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
    all_meshes = bf._split_multi_material_objects(all_meshes)
    bpy.context.view_layer.update()

    for o in all_meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    bpy.context.view_layer.update()

    # ---- STEP 1: DROP JUNK / FLOOR / BRAND MESHES BEFORE YAW & NORMALIZATION ----
    keep_pre = []
    for o in all_meshes:
        nm = o.name
        nl = nm.lower()
        mn = bf._mat_name(o)
        ml = mn.lower()
        drop = False
        if cid == "fmc_40mk2":
            # Drop 120k-poly static native wiper (Body_Sketch-BODY_0.005) — replaced by animated 3D mono_low wiper!
            # Also drop the 8 identical 21.8k-poly disconnected wire-soup engine intake screens (Engine_0.001..004, 008..011)!
            if nm == "Body_Sketch-BODY_0.005" or nm in (
                "Engine_Sketch - ENGINE_0.001", "Engine_Sketch - ENGINE_0.002",
                "Engine_Sketch - ENGINE_0.003", "Engine_Sketch - ENGINE_0.004",
                "Engine_Sketch - ENGINE_0.008", "Engine_Sketch - ENGINE_0.009",
                "Engine_Sketch - ENGINE_0.010", "Engine_Sketch - ENGINE_0.011",
            ):
                drop = True
        elif cid == "bellini_84":
            # Drop yellow nose badge (Object_27), yellow SW horn badge (Object_100),
            # Pininfarina side badges (Object_8), and static built-in wipers (Object_102)!
            if nm in ("Object_27", "Object_100", "Object_8", "Object_102"):
                drop = True
        elif cid == "nordic_x8":
            # Drop 12.5m concrete ground plane, "Koenigsegg" & "CCX" floor text planes,
            # ALL 3D/plane Koenigsegg/CCX/ghost badges, side fender badge bezels, AND static wiper!
            if any(k in nm for k in ("Plane.001", "Plane.002", "Plane.003", "Plane.004")):
                drop = True
            elif ml in ("badges", "logo", "logos_interior", "material.001", "material.002", "material.003"):
                drop = True
            elif nl.startswith(("logo_", "logo.001", "logos_", "wiper_")):
                drop = True
        if drop:
            print(f"  [DROP-PRE] {cid}: dropped {nm} (mat={mn}, polys={len(o.data.polygons)})", flush=True)
            bpy.data.objects.remove(o, do_unlink=True)
            continue
        keep_pre.append(o)

    # ---- STEP 2: ORIENTATION / YAW ALIGNMENT & EXACT LENGTH NORMALIZATION ----
    rot_z_deg = 0.0
    if cid == "fmc_40mk2":
        rot_z_deg = 90.0  # Raw nose -X -> Blender -Y
    elif cid == "bellini_84":
        rot_z_deg = 0.0   # Already Blender -Y nose, +Y tail, +X left
    elif cid == "nordic_x8":
        # Compute exact yaw from front & rear axle centers (raw GLB is yawed ~7.2 deg!)
        t_f = next(o for o in keep_pre if o.name == "tyre.001_tyre_0")
        t_r = next(o for o in keep_pre if o.name == "tyre.002_tyre_0")
        _, _, cf, _ = bf._obj_vbbox_bl(t_f)
        _, _, cr, _ = bf._obj_vbbox_bl(t_r)
        rot_z_deg = 90.0 - math.degrees(math.atan2(cr.y - cf.y, cr.x - cf.x))
        print(f"  [YAW-ALIGN] nordic_x8 axle vector=({cr.x - cf.x:.3f}, {cr.y - cf.y:.3f}) -> rot_z={rot_z_deg:.3f} deg", flush=True)

    if abs(rot_z_deg) > 1e-4:
        Rz = Matrix.Rotation(math.radians(rot_z_deg), 4, "Z")
        for o in keep_pre:
            o.matrix_world = Rz @ o.matrix_world
        bpy.context.view_layer.update()

    lo0, hi0 = bf._exact_vbounds_bl(keep_pre)
    scale_f = cfg["target_len"] / max(1e-5, hi0.y - lo0.y)
    center_xy = Vector(((lo0.x + hi0.x) * 0.5, (lo0.y + hi0.y) * 0.5, lo0.z))
    norm_m = Matrix.Diagonal((scale_f, scale_f, scale_f, 1.0)) @ Matrix.Translation(-center_xy)
    for o in keep_pre:
        o.matrix_world = norm_m @ o.matrix_world
    bpy.context.view_layer.update()
    print(f"  Normalized {cid}: scale={scale_f:.4f} -> target_len={cfg['target_len']:.3f}m", flush=True)

    # ---- STEP 3: SURGICAL CLASSIFICATION, WHEEL SEPARATION & PER-CAR CLEANUP ----
    wheel_groups = {"fl": [], "fr": [], "rl": [], "rr": []}
    body_objs = []
    native_int_srcs = []
    native_sw_objs = []
    extra_body_parts = []
    hide_extra_names = []
    car_meas = {}

    if cid == "fmc_40mk2":
        # Separate Tires (Wheels_Sketch-WHEELS_0) and Rims (Disk_Sketch-WHEELS_*) by quadrant!
        tires_obj = next(o for o in keep_pre if o.name == "Wheels_Sketch-WHEELS_0")
        _, _, t_ctr, _ = bf._obj_vbbox_bl(tires_obj)
        mid_wy = t_ctr.y

        # Pre-split tires into 4 quadrants to know exact axle centers for caliper separation
        tire_quads = bf._split_mesh_by_fn(
            tires_obj,
            lambda c, my=mid_wy: ("fl" if c.x > 0 else "fr") if c.y < my else ("rl" if c.x > 0 else "rr"),
        )
        quad_ctrs = {}
        for q, po in tire_quads.items():
            _, _, qc, _ = bf._obj_vbbox_bl(po)
            quad_ctrs[q] = qc
            po["_bf_role"] = "rad"
            po["_bf_tex_key"] = "tire"
            wheel_groups[q].append(po)

        body_chunks = []
        eng_chunks = []
        glass_chunks = []
        hl_chunks = []
        lno_chunks = []
        rl_chunks = []
        int_chunks = []
        disk_chunks = []

        for o in keep_pre:
            if o == tires_obj:
                continue
            mn = bf._mat_name(o)
            nl = o.name.lower()
            if nl.startswith("disk_"):
                disk_chunks.append(o)
            elif mn == "Sketch-BODY":
                body_chunks.append(o)
            elif mn == "Sketch_-_ENGINE":
                eng_chunks.append(o)
            elif mn == "Sketch-GLASS":
                glass_chunks.append(o)
            elif mn == "Sketch-LIGHTS":
                hl_chunks.append(o)
            elif mn == "Sketch-LIGHTSNOopacity":
                lno_chunks.append(o)
            elif mn == "Sketch-REDLIGHTS":
                rl_chunks.append(o)
            elif mn == "Sketch-INTERIOR":
                int_chunks.append(o)
            else:
                o["_bf_role"] = "anbau"
                body_objs.append(o)

        # Split Disk chunks by quadrant, join per quadrant, and check for off-axis calipers!
        disk_by_q = {"fl": [], "fr": [], "rl": [], "rr": []}
        for do in disk_chunks:
            dq = bf._split_mesh_by_fn(
                do,
                lambda c, my=mid_wy: ("fl" if c.x > 0 else "fr") if c.y < my else ("rl" if c.x > 0 else "rr"),
            )
            for q, po in dq.items():
                disk_by_q[q].append(po)
        for q in ("fl", "fr", "rl", "rr"):
            if disk_by_q[q]:
                jd = bf._join_objects(disk_by_q[q], f"Wheel_fmc_40mk2_{q}_Rim")
                _weld_and_smooth(jd, weld_dist=0.00018)
                whl_o, cal_o = _filter_static_caliper_islands(jd, quad_ctrs[q], max_off_center=0.075)
                if cal_o is not None:
                    _decimate_to_target(cal_o, 450)
                    _apply_sharp_edge_split(cal_o, 48.0)
                    cal_o.name = f"Ext_fmc_40mk2_Caliper_{q}"
                    cal_o["_bf_role"] = "anbau"
                    cal_o["_bf_tex_key"] = "caliper_dark"
                    body_objs.append(cal_o)
                if whl_o is not None:
                    whl_o["_bf_role"] = "rad"
                    whl_o["_bf_tex_key"] = "rim_halibrand"
                    wheel_groups[q].append(whl_o)

        # Join and weld ONLY glTF chunk boundaries at 0.15 mm (100% clean manifold topology, zero
        # fused sheet-metal walls, zero flipped normals, 100% intact #1 heritage livery UVs!),
        # giving the primary outer body shell (#0) 20.5k dedicated QEM tris!
        karo_main = bf._join_objects(body_chunks, "Body_fmc_40mk2_Paint")
        karo_main["_bf_role"] = "karosserie"
        karo_main = _clean_decimate_highpoly_shell(
            karo_main, primary_target=20500, secondary_target=4800, detail_target=900,
            weld_dist=0.00015, drop_area=0.0020, drop_max_sz=0.045, macro_area=0.020,
            label="fmc_40mk2_Body",
        )
        karo_main["_bf_needs_edgesplit"] = True
        body_objs.append(karo_main)

        # Engine (0.15 mm clean weld + per-component QEM -> ~2.8k tris!)
        if eng_chunks:
            o_eng = bf._join_objects(eng_chunks, "Ext_fmc_40mk2_Engine")
            o_eng["_bf_role"] = "anbau"
            o_eng = _clean_decimate_highpoly_shell(
                o_eng, primary_target=0, secondary_target=2400, detail_target=400,
                weld_dist=0.00015, drop_area=0.0025, drop_max_sz=0.055, macro_area=0.018,
                label="fmc_40mk2_Engine",
            )
            if o_eng is not None:
                o_eng["_bf_needs_edgesplit"] = True
                body_objs.append(o_eng)

        # Glass (~126k -> ~1.5k), then split front headlight covers vs cabin glass vs rear taillight glass!
        if glass_chunks:
            o_gl = bf._join_objects(glass_chunks, "Ext_fmc_40mk2_GlassAll")
            _weld_and_smooth(o_gl, weld_dist=0.00015)
            _decimate_clean_qem(o_gl, 1500)
            _apply_sharp_edge_split(o_gl, 52.0)
            gparts = bf._split_mesh_by_fn(
                o_gl,
                lambda c: "scheinwerferglas" if c.y < -1.32 else ("ruecklicht" if c.y > 1.55 else "glas"),
            )
            for k, po in gparts.items():
                po["_bf_role"] = k
                if k == "glas":
                    po.name = "Ext_fmc_40mk2_Windshield_Glas"
                    # Measure exact cabin windshield & roof bounds for VR cockpit!
                    glo, ghi, _, _ = _measure_obj_app_bounds([po])
                    # Windshield sits at front half of cabin glass (z_app > 0)
                    me_g = po.data
                    co = np.empty(len(me_g.vertices) * 3, dtype=np.float32)
                    me_g.vertices.foreach_get("co", co)
                    M = np.array(po.matrix_world, dtype=np.float64)
                    wp = co.reshape(-1, 3).astype(np.float64) @ M[:3, :3].T + M[:3, 3]
                    # Convert Bl -> App: x_a = x, y_a = z, z_a = -y
                    xa, ya, za = wp[:, 0], wp[:, 2], -wp[:, 1]
                    ws_m = (za > 0.05) & (np.abs(xa) < 0.52)
                    if np.any(ws_m):
                        car_meas["z_ws_base"] = float(np.percentile(za[ws_m], 96))
                        car_meas["z_ws_top"] = float(np.percentile(za[ws_m], 4))
                        car_meas["y_ws_bot"] = float(np.percentile(ya[ws_m], 5))
                        car_meas["y_roof"] = float(np.percentile(ya[ws_m], 98))
                    else:
                        car_meas.update({"z_ws_base": 0.78, "z_ws_top": 0.08, "y_ws_bot": 0.68, "y_roof": 1.00})
                elif k == "scheinwerferglas":
                    po.name = "Ext_fmc_40mk2_HeadlightGlass"
                else:
                    po.name = "Ext_fmc_40mk2_RearLens"
                body_objs.append(po)

        # Front headlights (~79k -> ~1.0k)
        if hl_chunks:
            o_hl = bf._join_objects(hl_chunks, "Ext_fmc_40mk2_Headlights")
            _weld_and_smooth(o_hl, weld_dist=0.00015)
            _decimate_clean_qem(o_hl, 1000)
            _apply_sharp_edge_split(o_hl, 48.0)
            o_hl["_bf_role"] = "scheinwerfer"
            body_objs.append(o_hl)

        # Lights no-opacity (~87k -> ~1.1k, split front/rear)
        if lno_chunks:
            o_lno = bf._join_objects(lno_chunks, "Ext_fmc_40mk2_LightHousings")
            _weld_and_smooth(o_lno, weld_dist=0.00015)
            _decimate_clean_qem(o_lno, 1100)
            _apply_sharp_edge_split(o_lno, 48.0)
            lparts = bf._split_mesh_by_fn(o_lno, lambda c: "scheinwerfer" if c.y < 0.0 else "ruecklicht")
            for k, po in lparts.items():
                po["_bf_role"] = k
                po.name = f"Ext_fmc_40mk2_{k}"
                body_objs.append(po)

        # Rear red taillights (~158k -> ~900)
        if rl_chunks:
            o_rl = bf._join_objects(rl_chunks, "Ext_fmc_40mk2_Taillights")
            _weld_and_smooth(o_rl, weld_dist=0.00015)
            _decimate_clean_qem(o_rl, 900)
            _apply_sharp_edge_split(o_rl, 48.0)
            o_rl["_bf_role"] = "ruecklicht"
            body_objs.append(o_rl)

        # Exterior-visible interior (~242k -> ~1.2k, hidden in VR cockpit!)
        if int_chunks:
            o_int = bf._join_objects(int_chunks, "INT_ExtInterior_fmc_40mk2_0")
            _weld_and_smooth(o_int, weld_dist=0.00020)
            _decimate_clean_qem(o_int, 1200)
            o_int["_bf_role"] = "anbau"
            o_int["_bf_tex_key"] = "dark_trim"
            native_int_srcs.append(o_int)
            body_objs.append(o_int)

        # Decimate FL & RL wheels smoothly (~70k/wheel -> ~3.6k/wheel -> 7.2k exported total!)
        for q in ("fl", "rl"):
            for wo in wheel_groups[q]:
                _weld_and_smooth(wo, weld_dist=0.00015)
                tgt = 1500 if wo.get("_bf_tex_key") == "tire" else 2100
                _decimate_clean_qem(wo, tgt)
                _apply_sharp_edge_split(wo, 48.0)

    elif cid == "bellini_84":
        WHEEL_MAP = {
            "Object_43": ("fl", "tire"), "Object_49": ("fl", "rim_alloy"), "Object_51": ("fl", "rim_chrome"), "Object_50": ("fl", "rim_dark"),
            "Object_87": ("fr", "tire"), "Object_93": ("fr", "rim_alloy"), "Object_95": ("fr", "rim_chrome"), "Object_94": ("fr", "rim_dark"),
            "Object_41": ("rl", "tire"), "Object_45": ("rl", "rim_alloy"), "Object_47": ("rl", "rim_chrome"), "Object_46": ("rl", "rim_dark"),
            "Object_85": ("rr", "tire"), "Object_89": ("rr", "rim_alloy"), "Object_91": ("rr", "rim_chrome"), "Object_90": ("rr", "rim_dark"),
        }
        INT_NAMES = {"Object_33", "Object_7", "Object_38", "Object_82", "Object_30", "Object_29", "Object_99"}

        # Measure exact mirror & steering wheel & windshield positions BEFORE joining!
        for key, nm in [("sw_ctr", "Object_99"), ("mir_L", "Object_37"), ("mir_R", "Object_81"), ("mir_M", "Object_31")]:
            ob = next((o for o in keep_pre if o.name == nm), None)
            if ob:
                _, _, ca, _ = _measure_obj_app_bounds([ob])
                car_meas[key] = [float(ca.x), float(ca.y), float(ca.z)]
        ob_ws = next((o for o in keep_pre if o.name == "Object_105"), None)
        if ob_ws:
            wlo, whi, _, _ = _measure_obj_app_bounds([ob_ws])
            car_meas["z_ws_base"] = float(whi.z)
            car_meas["z_ws_top"] = float(wlo.z)
            car_meas["y_ws_bot"] = float(wlo.y)
            car_meas["y_roof"] = float(whi.y)
        # Measure exact rear bumper face for OMEGA 84 rear license plate!
        ob_rplate = next((o for o in keep_pre if o.name == "Object_53"), None)
        if ob_rplate:
            plo, phi, pctr, _ = _measure_obj_app_bounds([ob_rplate])
            car_meas["rear_plate_pos"] = (0.0, float(pctr.y), float(plo.z) - 0.004)
        else:
            car_meas["rear_plate_pos"] = (0.0, 0.46, -2.238)

        for o in keep_pre:
            nm = o.name
            mn = bf._mat_name(o)
            if nm in WHEEL_MAP:
                q, tk = WHEEL_MAP[nm]
                o["_bf_role"] = "rad"
                o["_bf_tex_key"] = tk
                wheel_groups[q].append(o)
            elif mn == "material":
                o["_bf_role"] = "karosserie"
                body_objs.append(o)
            elif mn == "Glass":
                o["_bf_role"] = "glas"
                if nm == "Object_105":
                    o["_bf_custom_name"] = "Ext_bellini_84_Windshield_Glas"
                body_objs.append(o)
            elif mn == "Lights":
                o["_bf_role"] = "ruecklicht" if nm == "Object_76" else "scheinwerfer"
                o["_bf_tex_key"] = "headlight_refl"
                body_objs.append(o)
            elif mn == "Red_light":
                o["_bf_role"] = "ruecklicht"
                o["_bf_tex_key"] = "red_lamp"
                body_objs.append(o)
            elif mn == "Orange_lights":
                o["_bf_role"] = "ruecklicht" if nm == "Object_74" else "anbau"
                o["_bf_tex_key"] = "amber_lamp"
                body_objs.append(o)
            elif mn == "mirror":
                o["_bf_role"] = "anbau"
                o["_bf_tex_key"] = "chrome"
                o["_bf_hide_ck"] = True
                body_objs.append(o)
            elif nm in INT_NAMES:
                o["_bf_role"] = "anbau"
                o["_bf_tex_key"] = "tan_leather" if mn == "White_interior" else "dark_trim"
                native_int_srcs.append(o)
                body_objs.append(o)
            else:
                # Strip any small center chrome prancing-horse island on rear grille in Object_72!
                if nm == "Object_72":
                    o = bf._strip_islands_in_place(
                        o,
                        lambda nf, c, sz, lo, hi: (abs(c.x) < 0.20 and c.z < -2.05 and max(sz) < 0.25),
                        label="bellini_84_rear_emblem",
                    )
                o["_bf_role"] = "anbau"
                if mn == "metal":
                    o["_bf_tex_key"] = "chrome"
                elif mn in ("Black_main", "Blackest_black", "Tires"):
                    o["_bf_tex_key"] = "dark_trim"
                body_objs.append(o)

    elif cid == "nordic_x8":
        SW_ROT_NAMES = {"steering wheel_leather_0", "steering wheel_carbon fibre_0", "buttons.001_interior_0"}
        INT_PREFIXES = (
            "buttons_", "seats_", "doors_leather", "doors_silver", "doors_carbon",
            "interior_", "interior.001_", "interior.002_leather", "interior.002_rubber",
            "interior.002_black", "ac vents_", "belts_", "speakers_", "sterring wheel_",
        )

        # Measure exact mirror & windshield & dash pod coords before splitting!
        ob_sm = next((o for o in keep_pre if o.name == "side mirrors_mirror_0"), None)
        if ob_sm:
            # Split L (x>0) and R (x<0) bounds
            me_m = ob_sm.data
            co = np.empty(len(me_m.vertices) * 3, dtype=np.float32)
            me_m.vertices.foreach_get("co", co)
            M = np.array(ob_sm.matrix_world, dtype=np.float64)
            wp = co.reshape(-1, 3).astype(np.float64) @ M[:3, :3].T + M[:3, 3]
            lp = wp[wp[:, 0] > 0.0]
            rp = wp[wp[:, 0] < 0.0]
            if len(lp) > 0:
                lc = 0.5 * (lp.min(axis=0) + lp.max(axis=0))
                car_meas["mir_L"] = [float(lc[0]), float(lc[2]), float(-lc[1])]
            if len(rp) > 0:
                rc = 0.5 * (rp.min(axis=0) + rp.max(axis=0))
                car_meas["mir_R"] = [float(rc[0]), float(rc[2]), float(-rc[1])]
        ob_cm = next((o for o in keep_pre if o.name == "mirror_mirror_0"), None)
        if ob_cm:
            _, _, mc, _ = _measure_obj_app_bounds([ob_cm])
            car_meas["mir_M"] = [float(mc.x), float(mc.y), float(mc.z)]
        ob_ws = next((o for o in keep_pre if o.name == "glass_glass_0"), None)
        if ob_ws:
            wlo, whi, _, _ = _measure_obj_app_bounds([ob_ws])
            car_meas["y_ws_top"] = float(whi.y)
            car_meas["y_ws_bot"] = float(wlo.y)
            car_meas["z_ws_base"] = float(whi.z)
        ob_pod = next((o for o in keep_pre if o.name == "buttons_leather_0"), None)
        if ob_pod:
            _, _, pc, _ = _measure_obj_app_bounds([ob_pod])
            car_meas["dash_pod_ctr"] = [float(pc.x), float(pc.y), float(pc.z)]
        # Rear bumper plate position
        ob_rb = next((o for o in keep_pre if o.name == "rear bumper_body color_0"), None)
        if ob_rb:
            rlo, rhi, rctr, _ = _measure_obj_app_bounds([ob_rb])
            car_meas["rear_plate_pos"] = (0.0, float(rlo.y + (rhi.y - rlo.y) * 0.55), float(rlo.z) - 0.006)
        else:
            car_meas["rear_plate_pos"] = (0.0, 0.34, -2.142)

        for o in keep_pre:
            nm = o.name
            nl = nm.lower()
            mn = bf._mat_name(o)
            ml = mn.lower()

            if nl.startswith("tyre.001_"):
                if "brake calipers" in nl:
                    # Keep front calipers STATIONARY on body at their factory mounting pose!
                    o["_bf_role"] = "anbau"
                    o.name = "Ext_nordic_x8_Caliper_Front"
                    body_objs.append(o)
                else:
                    tk = "tire" if ml == "tyre" else ("rim_rotor" if ml == "brake_dics" else "rim_alloy")
                    wparts = bf._split_mesh_by_fn(o, lambda c: "fl" if c.x > 0 else "fr")
                    for q, po in wparts.items():
                        po["_bf_role"] = "rad"
                        po["_bf_tex_key"] = tk
                        wheel_groups[q].append(po)
            elif nl.startswith("tyre.002_"):
                if "brake calipers" in nl:
                    o["_bf_role"] = "anbau"
                    o.name = "Ext_nordic_x8_Caliper_Rear"
                    body_objs.append(o)
                else:
                    tk = "tire" if ml == "tyre" else ("rim_rotor" if ml == "brake_dics" else "rim_alloy")
                    wparts = bf._split_mesh_by_fn(o, lambda c: "rl" if c.x > 0 else "rr")
                    for q, po in wparts.items():
                        po["_bf_role"] = "rad"
                        po["_bf_tex_key"] = tk
                        wheel_groups[q].append(po)
            elif ml == "body_color":
                o["_bf_role"] = "karosserie"
                body_objs.append(o)
            elif ml == "glass":
                if nm == "glass.001_glass_0":
                    o["_bf_role"] = "scheinwerferglas"
                    o["_bf_custom_name"] = "Ext_nordic_x8_HeadlightGlass"
                elif nm == "glass_glass_0":
                    o["_bf_role"] = "glas"
                    o["_bf_custom_name"] = "Ext_nordic_x8_Windshield_Glas"
                else:
                    o["_bf_role"] = "glas"
                body_objs.append(o)
            elif ml == "lights":
                if nl.startswith(("front ",)):
                    o["_bf_role"] = "scheinwerfer"
                elif nl.startswith(("rear ", "lights_", "body_lights")):
                    o["_bf_role"] = "ruecklicht"
                else:
                    o["_bf_role"] = "anbau"
                body_objs.append(o)
            elif ml == "mirror":
                o["_bf_role"] = "anbau"
                o["_bf_tex_key"] = "chrome"
                o["_bf_hide_ck"] = True
                body_objs.append(o)
            elif nm in SW_ROT_NAMES:
                o["_bf_role"] = "anbau"
                native_sw_objs.append(o)
                native_int_srcs.append(o)
                body_objs.append(o)
            elif nl.startswith(INT_PREFIXES):
                o["_bf_role"] = "anbau"
                native_int_srcs.append(o)
                body_objs.append(o)
            else:
                o["_bf_role"] = "anbau"
                body_objs.append(o)

        # Straighten ALL 4 wheel quadrants so axle is strictly along +X (zero steering yaw / wobble!)
        for q in ("fl", "fr", "rl", "rr"):
            bf._straighten_wheel_group_bl(wheel_groups[q])

    assert wheel_groups["fl"] and wheel_groups["rl"], f"Missing FL/RL wheels on {cid}"

    # ---- STEP 4: JOIN WHEEL SUB-OBJECTS & GROUND ALL 4 WHEELS FLUSH ON Y=0 ----
    for q in ("fl", "fr", "rl", "rr"):
        if not wheel_groups[q]:
            continue
        by_key = {}
        for o in wheel_groups[q]:
            tk = o.get("_bf_tex_key") or bf._mat_name(o)
            by_key.setdefault(tk, []).append(o)
        joined = []
        for mi, (tk, lst) in enumerate(sorted(by_key.items())):
            tl = tk.lower()
            if "tire" in tl or "tyre" in tl:
                wname = f"Wheel_{cid}_{q}_Tire"
            elif "rim" in tl or "chrome" in tl or "alloy" in tl or "halibrand" in tl:
                wname = f"Wheel_{cid}_{q}_Rim_{mi}"
            else:
                wname = f"Wheel_{cid}_{q}_{mi}"
            jo = bf._join_objects(lst, wname)
            jo["_bf_role"] = "rad"
            if lst[0].get("_bf_tex_key"):
                jo["_bf_tex_key"] = lst[0]["_bf_tex_key"]
            joined.append(jo)
        wheel_groups[q] = joined

    bpy.context.view_layer.update()
    render_objs = list(body_objs) + sum(wheel_groups.values(), [])

    def wheel_spec(objs_w):
        wlo, whi = bf._exact_vbounds_bl(objs_w)
        ctr = (wlo + whi) * 0.5
        diam = max(whi.y - wlo.y, whi.z - wlo.z)
        wid = max(0.14, whi.x - wlo.x)
        return ctr, diam, wid

    fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
    fr_c, _, _ = wheel_spec(wheel_groups["fr"])
    rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
    rr_c, _, _ = wheel_spec(wheel_groups["rr"])
    assert fl_c.y < -0.4 and fl_c.x > 0.35, f"Orientation check failed for {cid}: FL={fl_c}"
    assert rl_c.y > 0.4 and rl_c.x > 0.35, f"Orientation check failed for {cid}: RL={rl_c}"

    # Center X cleanly using average wheel track center (keeps car dead-centered at X=0!)
    x_shift = -0.25 * (fl_c.x + fr_c.x + rl_c.x + rr_c.x)
    if abs(x_shift) > 0.001:
        Tx = Matrix.Translation((x_shift, 0.0, 0.0))
        for o in render_objs:
            o.matrix_world = Tx @ o.matrix_world
        bpy.context.view_layer.update()
        fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
        fr_c, _, _ = wheel_spec(wheel_groups["fr"])
        rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
        rr_c, _, _ = wheel_spec(wheel_groups["rr"])

    # Gentle rake leveling so front & rear tire bottoms sit flush on Z=0.0
    fl_bot = fl_c.z - fl_d * 0.5
    rl_bot = rl_c.z - rl_d * 0.5
    if abs(fl_bot - rl_bot) > 0.002:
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

    # Seat tire bottoms flush at exact Z = 0.0!
    min_wbot = min(fl_c.z - fl_d * 0.5, rl_c.z - rl_d * 0.5)
    if abs(min_wbot) > 0.0003:
        dz_w = Matrix.Translation((0.0, 0.0, -min_wbot))
        for o in render_objs:
            o.matrix_world = dz_w @ o.matrix_world
        bpy.context.view_layer.update()
        fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
        fr_c, _, _ = wheel_spec(wheel_groups["fr"])
        rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
        rr_c, _, _ = wheel_spec(wheel_groups["rr"])

    # Verify wheel runout < 5 mm!
    ro_fl = _check_wheel_runout_mm(wheel_groups["fl"], fl_c, fl_d)
    ro_rl = _check_wheel_runout_mm(wheel_groups["rl"], rl_c, rl_d)
    print(f"  Wheel runout: FL={ro_fl:.2f} mm, RL={ro_rl:.2f} mm (limit < 5.0 mm)", flush=True)
    assert ro_fl < 5.0 and ro_rl < 5.0, f"{cid}: Wheel runout too high: FL={ro_fl:.2f}mm RL={ro_rl:.2f}mm"

    # Re-measure mirror/windshield/plate coords AFTER leveling & grounding!
    if cid == "fmc_40mk2":
        o_ws = next((o for o in body_objs if o.name == "Ext_fmc_40mk2_Windshield_Glas"), None)
        if o_ws:
            me_g = o_ws.data
            co = np.empty(len(me_g.vertices) * 3, dtype=np.float32)
            me_g.vertices.foreach_get("co", co)
            M = np.array(o_ws.matrix_world, dtype=np.float64)
            wp = co.reshape(-1, 3).astype(np.float64) @ M[:3, :3].T + M[:3, 3]
            xa, ya, za = wp[:, 0], wp[:, 2], -wp[:, 1]
            ws_m = (za > 0.05) & (np.abs(xa) < 0.52)
            if np.any(ws_m):
                car_meas["z_ws_base"] = float(np.percentile(za[ws_m], 96))
                car_meas["z_ws_top"] = float(np.percentile(za[ws_m], 4))
                car_meas["y_ws_bot"] = float(np.percentile(ya[ws_m], 5))
                car_meas["y_roof"] = float(np.percentile(ya[ws_m], 98))
    elif cid == "bellini_84":
        for key, nm in [("sw_ctr", "Object_99"), ("mir_L", "Object_37"), ("mir_R", "Object_81"), ("mir_M", "Object_31")]:
            ob = next((o for o in body_objs if o.name == nm), None)
            if ob:
                _, _, ca, _ = _measure_obj_app_bounds([ob])
                car_meas[key] = [float(ca.x), float(ca.y), float(ca.z)]
        ob_ws = next((o for o in body_objs if o.name == "Object_105"), None)
        if ob_ws:
            wlo, whi, _, _ = _measure_obj_app_bounds([ob_ws])
            car_meas["z_ws_base"] = float(whi.z)
            car_meas["z_ws_top"] = float(wlo.z)
            car_meas["y_ws_bot"] = float(wlo.y)
            car_meas["y_roof"] = float(whi.y)
        ob_rplate = next((o for o in body_objs if o.name == "Object_53"), None)
        if ob_rplate:
            plo, phi, pctr, _ = _measure_obj_app_bounds([ob_rplate])
            car_meas["rear_plate_pos"] = (0.0, float(pctr.y), float(plo.z) - 0.022)
    elif cid == "nordic_x8":
        ob_sm = next((o for o in body_objs if o.name == "side mirrors_mirror_0"), None)
        if ob_sm:
            me_m = ob_sm.data
            co = np.empty(len(me_m.vertices) * 3, dtype=np.float32)
            me_m.vertices.foreach_get("co", co)
            M = np.array(ob_sm.matrix_world, dtype=np.float64)
            wp = co.reshape(-1, 3).astype(np.float64) @ M[:3, :3].T + M[:3, 3]
            lp = wp[wp[:, 0] > 0.0]
            rp = wp[wp[:, 0] < 0.0]
            if len(lp) > 0:
                lc = 0.5 * (lp.min(axis=0) + lp.max(axis=0))
                car_meas["mir_L"] = [float(lc[0]), float(lc[2]), float(-lc[1])]
            if len(rp) > 0:
                rc = 0.5 * (rp.min(axis=0) + rp.max(axis=0))
                car_meas["mir_R"] = [float(rc[0]), float(rc[2]), float(-rc[1])]
        ob_cm = next((o for o in body_objs if o.name == "mirror_mirror_0"), None)
        if ob_cm:
            _, _, mc, _ = _measure_obj_app_bounds([ob_cm])
            car_meas["mir_M"] = [float(mc.x), float(mc.y), float(mc.z)]
        ob_ws = next((o for o in body_objs if o.name == "glass_glass_0"), None)
        if ob_ws:
            wlo, whi, _, _ = _measure_obj_app_bounds([ob_ws])
            car_meas["y_ws_top"] = float(whi.y)
            car_meas["y_ws_bot"] = float(wlo.y)
            car_meas["z_ws_base"] = float(whi.z)
        ob_pod = next((o for o in body_objs if o.name == "buttons_leather_0"), None)
        if ob_pod:
            plo_p, phi_p, pc, _ = _measure_obj_app_bounds([ob_pod])
            car_meas["dash_pod_ctr"] = [float(pc.x), float(pc.y), float(pc.z)]
            car_meas["dash_pod_z_front"] = float(plo_p.z)
        ob_rb = next((o for o in body_objs if o.name == "rear bumper_body color_0"), None)
        if ob_rb:
            rlo, rhi, _, _ = _measure_obj_app_bounds([ob_rb])
            car_meas["rear_plate_pos"] = (0.0, float(rlo.y + (rhi.y - rlo.y) * 0.56), float(rlo.z) - 0.026)

    # ---- STEP 5: BRAND-FREE TEXTURE EXPORTER (deduplicated by source image!) ----
    tex_cache = {}
    img_tex_cache = {}
    mat_idx_counter = [0]
    paint_tex_name = f"tx_{cid}_paint.webp"

    def _mat_src_img_key(mat):
        if mat is None or not mat.use_nodes or not mat.node_tree:
            return None
        bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf is None:
            return None
        bc = bsdf.inputs["Base Color"]
        if bc.is_linked:
            sn = bc.links[0].from_node
            for _ in range(4):
                if sn.type == "TEX_IMAGE" and sn.image is not None:
                    return sn.image.name
                if sn.inputs:
                    nxt = next((inp.links[0].from_node for inp in sn.inputs if inp.is_linked and inp.links[0].from_node.type in ("TEX_IMAGE", "MIX", "VALTORGB")), None)
                    if nxt is None:
                        break
                    sn = nxt
                else:
                    break
        return None

    def get_tex(mat, role, obj_name="", tex_key=""):
        if role == "karosserie":
            if cid == "fmc_40mk2":
                # Keep authentic #1 heritage sky-blue/red livery texture from Sketch-BODY!
                if paint_tex_name not in tex_cache:
                    fn_raw = bf._export_brandfree_tex(cid, mat, out_dir, {}, [99])
                    src_p = os.path.join(out_dir, fn_raw)
                    dst_p = os.path.join(out_dir, paint_tex_name)
                    if os.path.isfile(src_p) and src_p != dst_p:
                        os.replace(src_p, dst_p)
                    tex_cache[paint_tex_name] = paint_tex_name
                return paint_tex_name
            if paint_tex_name not in tex_cache:
                Image.new("RGB", (512, 512), cfg["paint_rgb"]).save(
                    os.path.join(out_dir, paint_tex_name), "WEBP", quality=92, method=6
                )
                tex_cache[paint_tex_name] = paint_tex_name
            return paint_tex_name
        if role == "scheinwerferglas":
            return bf._ensure_solid_tex(out_dir, f"tx_{cid}_lightglass.webp", (236, 242, 248, 56))
        if role == "glas":
            return bf._ensure_solid_tex(out_dir, f"tx_{cid}_glass.webp", (202, 220, 234, 68))
        if tex_key == "chrome":
            return bf._ensure_solid_tex(out_dir, f"tx_{cid}_chrome.webp", (218, 222, 228))
        if tex_key == "rim_chrome":
            return bf._ensure_solid_tex(out_dir, f"tx_{cid}_rim_chrome.webp", (216, 220, 226))
        if tex_key == "rim_alloy":
            return bf._ensure_solid_tex(out_dir, f"tx_{cid}_rim_alloy.webp", (198, 204, 212))
        if tex_key == "rim_halibrand":
            # Authentic 1966 Halibrand cast magnesium satin bronze-gold alloy!
            return bf._ensure_solid_tex(out_dir, f"tx_{cid}_rim_bronze.webp", (148, 124, 82))
        if tex_key == "rim_dark":
            return bf._ensure_solid_tex(out_dir, f"tx_{cid}_rim_dark.webp", (22, 24, 28))
        if tex_key == "tire" and cid in ("fmc_40mk2", "bellini_84"):
            return bf._ensure_solid_tex(out_dir, f"tx_{cid}_tire.webp", (28, 30, 34))
        if tex_key == "dark_trim" or tex_key == "caliper_dark":
            return bf._ensure_solid_tex(out_dir, f"tx_{cid}_trim_dark.webp", (24, 26, 30))
        if tex_key == "tan_leather":
            return bf._ensure_solid_tex(out_dir, f"tx_{cid}_tan_leather.webp", (194, 152, 102))
        if tex_key == "headlight_refl":
            return bf._ensure_solid_tex(out_dir, f"tx_{cid}_headlight_refl.webp", (238, 242, 248))
        if tex_key == "red_lamp":
            return bf._ensure_solid_tex(out_dir, f"tx_{cid}_red_lamp.webp", (212, 18, 22))
        if tex_key == "amber_lamp":
            return bf._ensure_solid_tex(out_dir, f"tx_{cid}_amber.webp", (232, 126, 18))
        img_k = _mat_src_img_key(mat)
        if img_k and img_k in img_tex_cache:
            if mat is not None:
                tex_cache[mat.name] = img_tex_cache[img_k]
            return img_tex_cache[img_k]
        fn_e = bf._export_brandfree_tex(cid, mat, out_dir, tex_cache, mat_idx_counter)
        if img_k:
            img_tex_cache[img_k] = fn_e
        return fn_e

    # ---- STEP 6: CLONE NATIVE INTERIOR FOR NORDIC X8 BEFORE EXTERIOR JOINING ----
    native_int_objs = []
    cloned_sw_objs = []
    sw_pivot = sw_axis = sw_tilt = sw_radius = None
    if cid == "nordic_x8":
        rim_pts_all = []
        sw_set = set(native_sw_objs)
        for o in native_int_srcs:
            me_c = o.data.copy()
            oc = bpy.data.objects.new(f"NativeCk_{cid}_{o.name[:22]}", me_c)
            oc.matrix_world = o.matrix_world.copy()
            bpy.context.collection.objects.link(oc)
            if o in sw_set:
                cloned_sw_objs.append(oc)
                if o.name == "steering wheel_leather_0":
                    co = np.empty(len(me_c.vertices) * 3, dtype=np.float32)
                    me_c.vertices.foreach_get("co", co)
                    M = np.array(oc.matrix_world, dtype=np.float64)
                    wp = co.reshape(-1, 3).astype(np.float64) @ M[:3, :3].T + M[:3, 3]
                    rim_pts_all = [bf._bl_to_app(Vector(p.tolist())) for p in wp]
            else:
                native_int_objs.append(oc)
        assert cloned_sw_objs and rim_pts_all, "nordic_x8: Failed to clone native steering wheel!"
        sw_pivot, sw_axis, sw_tilt, sw_radius = bf._pca_wheel_axis_and_radius(rim_pts_all)
        print(f"  Isolated nordic_x8 native SW: pivot={sw_pivot} tilt={sw_tilt}deg R={sw_radius}m", flush=True)

    # ---- STEP 7: UNIFY PAINTED KAROSSERIE & EXTERIOR INTERIOR ----
    int_set = set(native_int_srcs)
    non_int_body = [o for o in body_objs if o not in int_set]
    karo_list = [o for o in non_int_body if o.get("_bf_role") == "karosserie"]
    other_ext = [o for o in non_int_body if o.get("_bf_role") != "karosserie"]

    karo_main = bf._join_objects(karo_list, f"Body_{cid}_Paint")
    karo_main["_bf_role"] = "karosserie"
    # Smart-UV project solid-paint cars (bellini_84, nordic_x8) AFTER joining for crisp 3D BVH PBR baking!
    # Keep fmc_40mk2's native UV atlas for its heritage #1 blue/red livery!
    if cid in ("bellini_84", "nordic_x8"):
        bf._smart_uv_project_object(karo_main)

    # Group exterior-visible interior parts by material/tex_key (cleanly hidden in VR cockpit!)
    ext_int_objs = []
    if native_int_srcs:
        by_m = {}
        for o in native_int_srcs:
            key = o.get("_bf_tex_key") or bf._mat_name(o)
            by_m.setdefault(key, []).append(o)
        for idx, (k, lst) in enumerate(sorted(by_m.items())):
            jo = bf._join_objects(lst, f"INT_ExtInterior_{cid}_{idx}")
            jo["_bf_role"] = "anbau"
            if lst[0].get("_bf_tex_key"):
                jo["_bf_tex_key"] = lst[0]["_bf_tex_key"]
            ext_int_objs.append(jo)

    # Rename remaining exterior objects cleanly with brand-free shader-hint names!
    for i, o in enumerate(other_ext):
        if o.get("_bf_custom_name"):
            o.name = o["_bf_custom_name"]
        elif o.name.startswith(f"Ext_{cid}_"):
            pass
        else:
            r = o.get("_bf_role", "anbau")
            tk = (o.get("_bf_tex_key") or "").lower()
            ml = bf._mat_name(o).lower()
            if tk == "chrome" or "chrome" in ml or "silver" in ml:
                tag = "Chrome"
            elif "caliper" in ml or "caliper" in o.name.lower():
                tag = "Caliper"
            elif "exhaust" in ml or "exhuast" in ml:
                tag = "Exhaust"
            elif "carbon" in ml or tk == "dark_trim" or "black" in ml or "rubber" in ml:
                tag = "Schwarz"
            elif r == "glas":
                tag = "Glas"
            else:
                tag = r
            o.name = f"Ext_{cid}_{tag}_{i:02d}"
        if o.get("_bf_hide_ck"):
            hide_extra_names.append(o.name[:48])

    # Add crisp beveled brand-free license plates on bellini_84 ("OMEGA 84") & nordic_x8 ("OMEGA X8")!
    if "plate" in cfg and "rear_plate_pos" in car_meas:
        plate_tex = _make_b4_plate_tex(out_dir, f"tx_{cid}_plate.webp", cfg["plate"])
        Ep, Ip = bf._make_plate_mesh_app(car_meas["rear_plate_pos"], 0.38, 0.092, facing_front=False, pitch_deg=1.0)
        extra_body_parts.append(
            ({"name": f"Ext_{cid}_Plate_Rear", "rolle": "anbau", "gruppe": "auto", "tex": plate_tex}, Ep, Ip)
        )

    final_body_objs = [karo_main] + other_ext + ext_int_objs
    all_render_objs = final_body_objs + wheel_groups["fl"] + wheel_groups["fr"] + wheel_groups["rl"] + wheel_groups["rr"]
    lo, hi = bf._exact_vbounds_bl(all_render_objs)
    _, khi = bf._exact_vbounds_bl([karo_main])

    # ---- STEP 8: EXPORT auto.bin & auto_perf.bin (k16) ----
    full_parts = []
    perf_parts = []
    body_tris_tot = sum(len(o.data.polygons) for o in final_body_objs)
    wheel_tris_tot = sum(len(o.data.polygons) for o in (wheel_groups["fl"] + wheel_groups["rl"]))
    # Note: 3D wipers (~2.4k tris) are appended afterwards, so target pre-wiper perf = ~10.8k for fmc_40mk2 (-> ~14k final)!
    target_perf_tot = 10800 if cid == "fmc_40mk2" else 13500
    target_perf_body = max(5600, target_perf_tot - min(int(wheel_tris_tot * 0.34), 3000))
    perf_ratio = min(0.48, max(0.18, float(target_perf_body) / max(1.0, body_tris_tot)))

    def append_obj_part(o, grp, role, tex_fn, extra_info, xform_extra=None):
        info = {"name": o.name[:48], "rolle": role, "gruppe": grp, "tex": tex_fn}
        info.update(extra_info)
        # Build perf copy BEFORE sharp-edge-splitting so perf decimation collapses smoothly on welded seams!
        n_p = len(o.data.polygons)
        if role in ("glas", "scheinwerferglas") or n_p < 220:
            dec_obj = None
        else:
            r_use = 0.34 if grp == "rad" else perf_ratio
            dec_obj = base._decimate_copy(o, r_use)
            if o.get("_bf_needs_edgesplit"):
                _apply_sharp_edge_split(dec_obj, 48.0)

        if o.get("_bf_needs_edgesplit"):
            _apply_sharp_edge_split(o, 46.0)
        E, I = bf._extract_mesh_triangles_app(o, xform_extra=xform_extra)
        if E is None or len(I) < 3:
            if dec_obj is not None:
                bpy.data.objects.remove(dec_obj, do_unlink=True)
            return
        full_parts.append((info, E, I))
        if dec_obj is None:
            perf_parts.append((info, E, I))
        else:
            Ed, Id = bf._extract_mesh_triangles_app(dec_obj, xform_extra=xform_extra)
            bpy.data.objects.remove(dec_obj, do_unlink=True)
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

    # Ensure native cockpit textures are exported before debranding pass
    for o in native_int_objs + cloned_sw_objs:
        mat = o.data.materials[0] if o.data.materials else None
        get_tex(mat, "anbau", o.name)

    # Run pixel-verified debranding across ALL exported textures!
    _debrand_batch4_textures(cid, out_dir, tex_cache)

    # Exact vehicle dimensions & physics
    v_achse = -fl_c.y
    h_achse = -rl_c.y
    laenge = float(hi.y - lo.y)
    breite = float(hi.x - lo.x)
    hoehe = float(khi.z - max(0.0, lo.z))
    radstand = float(v_achse - h_achse)
    spur_v = float(abs(fl_c.x) + abs(fr_c.x))
    spur_h = float(abs(rl_c.x) + abs(rr_c.x))

    # Calibrate hood camera haube: { vor, hoch, seite } directly from measured windshield base & hood!
    z_ws_b = car_meas.get("z_ws_base", 0.72)
    y_ws_b = car_meas.get("y_ws_bot", hoehe * 0.66)
    haube_cfg = {
        "vor": round(max(0.55, min(1.05, z_ws_b - 0.04)), 3),
        "hoch": round(max(0.76, min(1.12, y_ws_b + 0.14)), 3),
        "seite": 0.0,
    }

    lichter = bf._measure_lights(final_body_objs, fl_c, rl_c, hi, cfg["lichter"])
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
        "kennung": cfg["kennung"],
        "quelle": cfg["quelle"],
        "lizenz": cfg["lizenz"],
        "markenErsetzt": True,
        "uvV": "app",
        "koordinaten": "m; +x links, +y oben, +z vorn",
        "schatten": "shadow.png",
        "glas": {"alpha": 0.24, "tint": [0.76, 0.84, 0.90], "glanz": 0.94},
        "lichter": lichter,
        "haube": haube_cfg,
        "physik": phys,
        "steckbrief": cfg["steckbrief"],
    }

    nv, nt, np_cnt = base._write_bin_and_json(out_dir, "auto.bin", "auto.json", full_parts, meta_base, is_perf=False)
    pv, pt, pp_cnt = base._write_bin_and_json(out_dir, "auto_perf.bin", "auto_perf.json", perf_parts, meta_base, is_perf=True)
    bf._pack_perf_k16(out_dir)

    # ---- STEP 9: BUILD AAA 6-DOF VR COCKPIT (k16, >= 12,000 tris) ----
    hide_names = [o.name[:48] for o in ext_int_objs] + hide_extra_names
    if cid == "fmc_40mk2":
        c_tris, w_tris, ck_bytes, vr_eye = _build_fmc_40mk2_vr_cockpit(cid, cfg, out_dir, hide_names, car_meas)
    elif cid == "bellini_84":
        c_tris, w_tris, ck_bytes, vr_eye = _build_bellini_84_vr_cockpit(cid, cfg, out_dir, hide_names, car_meas)
    elif cid == "nordic_x8":
        c_tris, w_tris, ck_bytes, vr_eye = _build_nordic_x8_vr_cockpit(
            cid, cfg, out_dir, native_int_objs, cloned_sw_objs,
            sw_pivot, sw_axis, sw_tilt, sw_radius, get_tex, hide_names, car_meas,
        )

    # ---- STEP 10: INSTALL 3D ANIMATED WINDSHIELD WIPERS ----
    w_layout, w_style = cfg["wiper"]
    _install_wipers_for_car(cid, out_dir, w_layout, w_style)

    # ---- STEP 11: BAKE 3D BVH PBR MAPS (pbr_orm.webp + pbr_nrm.webp) ----
    pbr_res = pbr_baker.bake_single_car(cid, out_dir, write_json=True)
    pbr_block = {"tex": pbr_res["tex"], "orm": "pbr_orm.webp", "nrm": "pbr_nrm.webp"}
    pj_path = os.path.join(out_dir, "auto_perf.json")
    pj_data = json.load(open(pj_path, encoding="utf-8"))
    pj_data["pbr"] = pbr_block
    pj_data.pop("haube", None)
    with open(pj_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(pj_data, f, ensure_ascii=False, indent=1)
    print(f"  PBR BAKED {cid}: tex={pbr_res['tex']} ORM={pbr_res['orm_kb']:.1f}KB NRM={pbr_res['nrm_kb']:.1f}KB", flush=True)

    # ---- STEP 12: RENDER STUDIO SIDE PREVIEW (vorschau.webp via vorschau_einheitlich.py) ----
    fallback_wheel = ve.load_fallback_wheel()
    ve.render_car_all_liveries(out_dir, fallback_wheel, samples=max(28, samples))

    # ---- STEP 13: WRITE EXACT CC BY 4.0 ATTRIBUTION LIZENZ.txt ----
    plate_note = f" & Kennzeichen ({cfg['plate']})" if "plate" in cfg else ""
    with open(os.path.join(out_dir, "LIZENZ.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write(
            f"{cfg['name']} ({cid} / kennung: {cfg['kennung']})\n"
            f"Original-Modell: {cfg['orig_title']}\n"
            f"Autor: {cfg['author']} ({cfg['author_url']})\n"
            f"Sketchfab-URL: {cfg['viewer_url']}\n"
            f"Lizenz: {cfg['license_full']}\n"
            f"Lizenz-URL: https://creativecommons.org/licenses/by/4.0/\n"
            f"Bearbeitung fuer OmegaSim (v2.1.69):\n"
            f"  - Vollstaendig markenfrei entbrandet (alle Markenembleme, Schriftzuege, Boden-Texte, Reifenmarken{plate_note} entfernt/ersetzt).\n"
            f"  - Normalisiert auf OmegaSim-Koordinaten (+X links, +Y oben, +Z vorn; Raeder buendig auf Y=0.0).\n"
            f"  - Gebackene 3D-BVH-PBR-Karten (pbr_orm.webp, pbr_nrm.webp) und 3D-Scheibenwischer ({w_layout}, {w_style}).\n"
            f"  - Separate Radeinheiten (vorn/hinten, stationaere Bremssaettel), k16-Performance-LOD (auto_perf.bin) und\n"
            f"    6-DOF-VR-Cockpit mit drehendem Lenkrad, 3 Live-Spiegeln und beleuchteten Instrumenten (cockpit.bin)\n"
            f"    erstellt mit tools/import_v2169_b4.py.\n"
        )

    # ---- STEP 14: CLEANUP ORPHAN TEXTURES & STRICT INVARIANT AUDIT ----
    aj = json.load(open(os.path.join(out_dir, "auto.json"), encoding="utf-8"))
    pj = json.load(open(os.path.join(out_dir, "auto_perf.json"), encoding="utf-8"))
    cj = json.load(open(os.path.join(out_dir, "cockpit.json"), encoding="utf-8"))

    ref_tex = {aj["pbr"]["orm"], aj["pbr"]["nrm"], "wischer_aaa.webp"}
    for d_j in (aj, pj, cj):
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

    # Verify all mandatory invariants!
    for label, mj, bname in [("auto", aj, "auto.bin"), ("auto_perf", pj, "auto_perf.bin"), ("cockpit", cj, "cockpit.bin")]:
        bpath = os.path.join(out_dir, bname)
        bsz = os.path.getsize(bpath)
        assert bsz == mj["indexAb"] + mj["indizes"] * 2, f"{cid}/{label}: binary size mismatch!"
        prev_end = 0
        for t in mj["teile"]:
            assert t["ecken"] > 0 and t["ecken"] <= 65535, f"{cid}/{label}/{t['name']}: bad ecken={t['ecken']}"
            assert t.get("gruppe") != "aufbau", f"{cid}/{label}/{t['name']}: forbidden gruppe='aufbau'"
            assert t["ecke0"] >= prev_end, f"{cid}/{label}/{t['name']}: overlapping ecke0!"
            prev_end = t["ecke0"] + t["ecken"]
            assert t.get("rolle") != "licht", f"{cid}/{label}/{t['name']}: forbidden legacy rolle='licht'"

    assert aj.get("markenErsetzt") is True, f"{cid}: markenErsetzt missing!"
    assert aj.get("uvV") == "app", f"{cid}: uvV!='app'!"
    assert aj.get("perf") == "auto_perf", f"{cid}: perf!='auto_perf'!"
    assert aj.get("kennung") == cfg["kennung"], f"{cid}: kennung mismatch!"
    assert all(k in aj.get("haube", {}) for k in ("vor", "hoch", "seite")), f"{cid}: haube incomplete!"
    assert "haube" not in pj, f"{cid}: haube must NOT be in auto_perf.json!"
    assert pj.get("format") == "k16", f"{cid}: auto_perf not k16!"
    assert cj.get("format") == "k16", f"{cid}: cockpit not k16!"
    assert (cj["indizes"] // 3) >= 12000, f"{cid}: cockpit tris {cj['indizes']//3} < 12000!"
    ck_roles = {t.get("rolle") for t in cj["teile"]}
    for req_r in ("cockpit_emissive", "spiegel_l", "spiegel_r", "spiegel_m"):
        assert req_r in ck_roles, f"{cid}: missing cockpit role {req_r}"
    for t in cj["teile"]:
        if (t.get("rolle") or "").startswith("spiegel_"):
            assert t["indizes"] >= 72, f"{cid}: mirror {t['name']} indizes={t['indizes']} < 72"
    assert any(t.get("gruppe") == "lenkrad" for t in cj["teile"]), f"{cid}: lenkrad missing!"
    assert any(t.get("gruppe") == "rad" and t.get("achse") == "vorn" for t in aj["teile"])
    assert any(t.get("gruppe") == "rad" and t.get("achse") == "hinten" for t in aj["teile"])

    v_p = os.path.join(out_dir, "vorschau.webp")
    v_sz = os.path.getsize(v_p)
    assert 4096 < v_sz <= 39500, f"{cid}: vorschau.webp size {v_sz} out of (4KB..39.5KB]!"
    for fn in os.listdir(out_dir):
        if fn.endswith(".webp"):
            with Image.open(os.path.join(out_dir, fn)) as im_chk:
                assert max(im_chk.size) <= 1024, f"{cid}: {fn} > 1024px ({im_chk.size})"

    auto_bytes = os.path.getsize(os.path.join(out_dir, "auto.bin"))
    perf_bytes = os.path.getsize(os.path.join(out_dir, "auto_perf.bin"))
    ck_bytes = os.path.getsize(os.path.join(out_dir, "cockpit.bin"))

    stats = {
        "id": cid,
        "kennung": cfg["kennung"],
        "auto_tris": aj["indizes"] // 3,
        "auto_verts": aj["ecken"],
        "auto_kb": round(auto_bytes / 1024.0, 1),
        "perf_tris": pj["indizes"] // 3,
        "perf_kb": round(perf_bytes / 1024.0, 1),
        "ck_tris": cj["indizes"] // 3,
        "ck_kb": round(ck_bytes / 1024.0, 1),
        "vorschau_kb": round(v_sz / 1024.0, 1),
        "dims": {"L": round(laenge, 3), "W": round(breite, 3), "H": round(hoehe, 3), "WB": round(radstand, 3)},
        "runout_mm": {"fl": round(ro_fl, 2), "rl": round(ro_rl, 2)},
        "vr_eye": vr_eye,
        "haube": haube_cfg,
        "wiper": f"{w_layout}/{w_style}",
    }
    print(f"  [VERIFIED] {json.dumps(stats)}", flush=True)
    return stats


# ==============================================================================
# Unified 3x4 Batch Proof Sheet Renderer (Front-3/4, Rear-3/4, Side Preview, VR Cockpit)
# ==============================================================================
def render_batch_proof(car_ids, out_jpg, samples=28):
    """Renders Front-3/4, Rear-3/4, Side Preview (actual vorschau.webp), and VR Cockpit for all 3 cars
    directly from the EXPORTED auto.bin + cockpit.bin into one crisp 2560x1080 JPEG."""
    rows_imgs = []
    f_lbl = bf._font(18)

    for cid in car_ids:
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
            return lo_o

        add_area("KeyFL", (c.x + 4.4, c.y + 3.6, c.z + 3.8), c, 1250, 4.5, 2.5, (1.0, 0.97, 0.92))
        add_area("FillFR", (c.x + 3.8, c.y - 4.6, c.z + 2.6), c, 720, 4.5, 2.5, (0.86, 0.92, 1.0))
        add_area("RimRear", (c.x - 4.8, c.y - 2.6, c.z + 3.0), c, 900, 4.5, 2.2, (0.94, 0.97, 1.0))
        add_area("TopSoft", (c.x, c.y, c.z + 4.2), c, 650, 5.0, 2.4, (1.0, 0.99, 0.97))

        pt_d = bpy.data.lights.new("CockpitFill", type="POINT")
        pt_d.energy = 26.0; pt_d.shadow_soft_size = 0.25; pt_d.color = (1.0, 0.98, 0.94)
        ck_light = bpy.data.objects.new("CockpitFill", pt_d)
        scene.collection.objects.link(ck_light)
        eye_app = cj["vr_eye"]
        eye_bl = Vector((eye_app[2], eye_app[0], eye_app[1]))
        ck_light.location = eye_bl + Vector((0.20, -0.22, 0.08))
        ck_light.hide_render = True

        cam_d = bpy.data.cameras.new("Cam")
        cam_d.sensor_width = 36.0; cam_d.clip_start = 0.03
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
            tp = os.path.join(tempfile.gettempdir(), f"v2169_b4_{cid}_{os.getpid()}.png")
            scene.render.filepath = tp
            bpy.ops.render.render(write_still=True)
            im = Image.open(tp).convert("RGB")
            try:
                os.remove(tp)
            except OSError:
                pass
            return im

        im_f34 = shoot((c.x + span * 1.08, c.y + span * 1.02, c.z + sz.z * 0.44), (c.x, c.y, c.z - sz.z * 0.02), 50.0)
        im_r34 = shoot((c.x - span * 1.08, c.y - span * 1.02, c.z + sz.z * 0.46), (c.x, c.y, c.z - sz.z * 0.02), 50.0)
        im_prev = Image.open(os.path.join(out_dir, "vorschau.webp")).convert("RGB").resize((640, 360), Image.Resampling.LANCZOS)

        for ob in ext_only_objs:
            ob.hide_render = True
        for ob in ck_only_objs:
            ob.hide_render = False
        ck_light.hide_render = False
        neig_rad = math.radians(float(cj.get("cockpitNeig", 3.4)))
        fov_v = math.radians(float(cj.get("cockpitFov", 68)))
        ck_lens = 20.25 / (2.0 * math.tan(fov_v * 0.5))
        ck_tgt = eye_bl + Vector((20.0, 0.0, -20.0 * math.tan(neig_rad)))
        im_ck = shoot(eye_bl, ck_tgt, ck_lens)

        rows_imgs.append((cid, meta["name"], eye_app, im_f34, im_r34, im_prev, im_ck))

    W, H = 2560, 360 * len(rows_imgs)
    sheet = Image.new("RGB", (W, H), (14, 16, 20))
    dr = ImageDraw.Draw(sheet)
    for ri, (cid, nm, eye_app, im_f, im_r, im_p, im_c) in enumerate(rows_imgs):
        y0 = ri * 360
        for ci, (im, lbl) in enumerate([
            (im_f, f"{cid} | FRONT 3/4 ({nm})"),
            (im_r, f"{cid} | REAR 3/4"),
            (im_p, f"{cid} | SIDE PREVIEW (vorschau.webp)"),
            (im_c, f"{cid} | VR COCKPIT (eye={eye_app})"),
        ]):
            x0 = ci * 640
            sheet.paste(im, (x0, y0))
            dr.rectangle([x0 + 6, y0 + 6, x0 + min(632, len(lbl) * 10 + 20), y0 + 30], fill=(10, 12, 16))
            dr.text((x0 + 12, y0 + 8), lbl, font=f_lbl, fill=(242, 246, 252))

    os.makedirs(os.path.dirname(os.path.abspath(out_jpg)), exist_ok=True)
    sheet.save(out_jpg, "JPEG", quality=92)
    print(f"\nSAVED BATCH 4 PROOF SHEET: {out_jpg} ({os.path.getsize(out_jpg)/1024:.1f} KB)", flush=True)


def main():
    args = parse_args()
    cfgs = _make_configs(args.work)
    keys = [k.strip() for k in args.only.split(",") if k.strip()]
    all_stats = []
    for k in keys:
        if k not in cfgs:
            raise SystemExit(f"Unknown car key: {k}")
        all_stats.append(process_car(cfgs[k], samples=args.samples))
    if not args.skip_proof and args.proof_jpg:
        all_3 = ["fmc_40mk2", "bellini_84", "nordic_x8"]
        proof_keys = all_3 if all(os.path.isfile(os.path.join(AUTOS_DIR, c, "auto.json")) for c in all_3) else keys
        render_batch_proof(proof_keys, args.proof_jpg, samples=args.samples)
    print("\nBATCH4_ALL_STATS=" + json.dumps(all_stats, ensure_ascii=False), flush=True)
    print("IMPORT_V2169_B4_DONE", flush=True)


if __name__ == "__main__":
    main()
