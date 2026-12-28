#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.1.18 — Sketchfab 5-Car Importer:
  1. vantagegte  — 2020 Aston Martin Vantage GTE (CC BY-NC-SA)
  2. corvettec7  — 2013 Chevrolet Corvette C7 Gr.3 (CC BY)
  3. audir8lms   — 2015 Audi R8 LMS (CC BY-NC-SA)
  4. countach89  — 1989 Lamborghini Countach (CC BY)
  5. huracangt3  — Lamborghini Huracan GT3 (CC BY)

Features:
- Proper normalization to OmegaSim coordinates (+x left, +y up, +z front), exact real-world
  lengths, gentle rake leveling so all 4 tires sit flush on ground Y=0.
- Clean separation of cabin glass (rolle='glas', normal-transparent by default) vs headlight
  covers (rolle='scheinwerferglas', ALWAYS crystal-clear, never tinted) vs rear taillights
  (rolle='ruecklicht'). Zero legacy rolle='licht' parts!
- Clean 4-wheel unit extraction (keeping brake calipers stationary with body!).
- Automatic trademark-free debranding of badges/banners/tyres/rims/calipers.
- High-detail native steering wheel cache export BEFORE exterior decimation for 6-DOF VR cockpits.
- k16 compact auto_perf.bin + shadow.png + LIZENZ.txt + Cycles diagnostic 2x2 proof sheets.

Run via Blender 5.3:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background \
    --python tools/import_sketchfab_v2118.py -- \
    --work <dir_with_glbs> --proof-dir <scratch_dir> \
    [--only vantagegte,corvettec7,audir8lms,countach89,huracangt3]
"""
import argparse
import json
import math
import os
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
import bin_kompakt

base.MAX_TEX = 1024
BODEN = 0.05

GT3_FEDER = {
    "vorn": {"k": 275000, "druck": 17500, "zug": 26500, "weg": 0.06, "stab": 115000},
    "hinten": {"k": 295000, "druck": 18500, "zug": 28000, "weg": 0.06, "stab": 88000},
}

SUPERCAR_FEDER = {
    "vorn": {"k": 155000, "druck": 11500, "zug": 18000, "weg": 0.08, "stab": 58000},
    "hinten": {"k": 175000, "druck": 12500, "zug": 19500, "weg": 0.08, "stab": 48000},
}

DEFAULT_WORK = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e\scratch\sketchfab_v2118"
)


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", default=DEFAULT_WORK)
    ap.add_argument("--proof-dir", default="")
    ap.add_argument("--only", default="vantagegte,corvettec7,audir8lms,countach89,huracangt3")
    ap.add_argument("--skip-render", action="store_true")
    return ap.parse_args(argv)


def _mat_name(obj):
    if obj.data.materials and obj.data.materials[0]:
        return obj.data.materials[0].name
    return ""


def _ensure_solid_tex(out_dir, fname, rgba, sz=64):
    p = os.path.join(out_dir, fname)
    Image.new("RGBA", (sz, sz), rgba).save(p, "WEBP", quality=90)
    return fname


def _decimate_in_place(obj, ratio):
    ratio = max(0.025, min(1.0, float(ratio)))
    if ratio >= 0.99 or len(obj.data.polygons) < 160:
        return
    mod = obj.modifiers.new("DecImp", "DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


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


def _obj_bbox_center_size(o):
    bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
    lo = Vector((min(p.x for p in bb), min(p.y for p in bb), min(p.z for p in bb)))
    hi = Vector((max(p.x for p in bb), max(p.y for p in bb), max(p.z for p in bb)))
    return lo, hi, (lo + hi) * 0.5, hi - lo


def _split_mesh_by_fn(obj, bucket_fn):
    """Splits a mesh into new world-baked objects based on polygon centroid bucket_fn(c) -> key (or None to drop)."""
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


def _split_mesh_by_quadrant(obj):
    def qfn(c):
        if c.y < 0.0:
            return "fl" if c.x >= 0.0 else "fr"
        return "rl" if c.x >= 0.0 else "rr"
    res = _split_mesh_by_fn(obj, qfn)
    return {k: [v] for k, v in res.items()}


def _drop_or_initial_role(cid, obj):
    """Returns initial role or None to drop. Uses zero legacy 'licht' roles."""
    nm = obj.name
    nl = nm.lower()
    mn = _mat_name(obj)
    ml = mn.lower()

    if nl.startswith("icosphere") or not mn:
        return None
    if any(k in nl or k in ml for k in ("rim_blur", "ground_ao", "shadow_plane", "internal_ground")):
        return None

    if cid == "vantagegte":
        if "calliperbadge" in ml or "badgea_material" in ml:
            return None  # strip caliper badges and Aston wing badges
        if ml.startswith("emiss") or nl.startswith("emiss:"):
            return None  # strip Hackett/Ohlins/K&N/Prodrive/Sparco sticker sheet quads
        if "painta_material" in ml or "textureda_material" in ml:
            return "karosserie"  # Textured_Geo_lodA fills flush sheet-metal cutouts in Paint_Geo_lodA -> join & Smart-UV!
        if "windowa_material" in ml:
            return "glas"
        if mn == "Light_Glass":
            return "split_light_glass"
        if mn == "red_glass":
            return "ruecklicht"
        if mn == "Yellow_Glass":
            return "anbau"
        if "lighta_material" in ml:
            return "split_light_body"
        return "anbau"

    if cid == "corvettec7":
        if nl.startswith(("lcd_bar_", "lcd_fuel_", "lcd_tag_", "lcd_gear_")):
            return None
        if mn == "ext_emblem":
            return None  # strip real Chevrolet/Corvette bowties
        if mn == "steer_logo":
            return None  # strip steering wheel logo
        if mn == "ext_body":
            return "karosserie"
        if mn == "ext_glass":
            return "split_c7_glass"
        if mn in ("int_glass", "int_windshield"):
            return "glas"
        if mn in ("ext_glass_banner", "int_windshield_banner"):
            return "anbau"
        if mn in ("lights_hl", "lights_fl"):
            return "scheinwerfer"
        if mn == "lights_tl":
            return "ruecklicht"
        return "anbau"

    if cid == "audir8lms":
        if nl.startswith(("cinture_on_", "lcd_glass_", "ext_decals_rbumper", "geo_hood_sub1_ext_details1", "geo_chassis_sub3_ext_details1")):
            return None  # strip harnesses, floating decals, and 3D front/rear 4-ring emblems
        if mn in ("RIM_LOGO", "EXT_Caliper_decal"):
            return None  # strip real brand decals on rims/calipers
        if mn in ("EXT_Car_Paint", "EXT_Car_Paint_0"):
            return "karosserie"
        if mn == "EXT_Car_Paint_1":
            return "anbau"
        if nm.startswith("GEO_EXT_Glass_Lights"):
            return "split_light_glass"
        if mn == "EXT_Glass":
            return "glas"
        if mn == "EXT_Lights":
            if nl.startswith("light_f_"):
                return "scheinwerfer"
            if nl.startswith(("light_r_", "light_m_brake", "light_rear")):
                return "ruecklicht"
            return "split_light_body"
        return "anbau"

    if cid == "countach89":
        if mn == "BodyMetal":
            return "karosserie"
        if mn == "Windows":
            return "split_cnt_glass"
        if mn == "HeadlightGlass":
            return "scheinwerferglas"
        if mn in ("Lights", "SignalLights"):
            return "split_light_body"
        return "anbau"

    if cid == "huracangt3":
        if nm == "Object_6" or nm.startswith("Object_6."):
            return None  # strip old white IMSA windshield sticker quad
        if mn == "BODY":
            return "karosserie"
        if mn == "GLASS":
            # In normalized coords (after -90Z rot): nose is -Y (front), tail is +Y (rear)!
            # We'll split any full-length glass meshes cleanly by Y after normalization!
            return "split_hur_glass"
        return "anbau"

    return "anbau"


def _apply_full_decimation(cid, objs):
    for o in objs:
        n = len(o.data.polygons)
        nm = o.name.lower()
        mn = _mat_name(o).lower()
        role = o.get("_v2118_role", "anbau")
        if n <= 1000:
            continue
        if cid == "vantagegte":
            if role == "karosserie":
                _decimate_in_place(o, 0.58 if n > 20000 else 0.78)
            elif "coloured" in mn:
                _decimate_in_place(o, 0.42 if n > 20000 else 0.65)
            elif "interior" in mn:
                _decimate_in_place(o, 0.14 if n > 25000 else 0.30)
            elif "wheel1a" in mn:
                _decimate_in_place(o, 0.38)
            elif "carbon" in mn:
                _decimate_in_place(o, 0.38 if n > 12000 else 0.60)
            elif n > 4000:
                _decimate_in_place(o, 0.45)
        elif cid == "corvettec7":
            if role == "karosserie":
                _decimate_in_place(o, 0.72)  # 30.6k -> ~22k crisp body
            elif "ext_carbon" in mn:
                _decimate_in_place(o, 0.42 if n > 15000 else 0.65)
            elif "int_" in mn or "steer_" in mn:
                _decimate_in_place(o, 0.22 if n > 5000 else 0.45)
            elif "rim_" in nm:
                _decimate_in_place(o, 0.55)
            elif n > 4000:
                _decimate_in_place(o, 0.48)
        elif cid == "audir8lms":
            if role == "karosserie":
                _decimate_in_place(o, 0.80 if n > 10000 else 0.95)
            elif "rim" in mn:
                _decimate_in_place(o, 0.42)
            elif "int_" in mn or "cockpit" in nm or "steering_wheel" in nm:
                _decimate_in_place(o, 0.18 if n > 5000 else 0.38)
            elif n > 4000:
                _decimate_in_place(o, 0.52)
        elif cid == "countach89":
            if "wheelmetal" in mn or "tires" in mn:
                _decimate_in_place(o, 0.72 if n > 2500 else 0.90)
            elif n > 6000:
                _decimate_in_place(o, 0.85)
        elif cid == "huracangt3":
            if role == "karosserie":
                if n > 70000:
                    _decimate_in_place(o, 0.095)  # 90-115k -> ~9-11k crisp body
                elif n > 30000:
                    _decimate_in_place(o, 0.16)
                elif n > 10000:
                    _decimate_in_place(o, 0.28)
                else:
                    _decimate_in_place(o, 0.50)
            elif mn == "interior":
                if n > 30000:
                    _decimate_in_place(o, 0.04)  # 70k -> ~2.8k
                elif n > 10000:
                    _decimate_in_place(o, 0.08)
                else:
                    _decimate_in_place(o, 0.18)
            elif mn == "wheel":
                _decimate_in_place(o, 0.18 if n > 8000 else 0.40)
            elif mn == "tire":
                _decimate_in_place(o, 0.45)
            elif n > 3000:
                _decimate_in_place(o, 0.30)


def _export_native_wheel_cache(cid, body_objs, out_dir, cache_dir, get_tex_fn):
    """Exports high-detail native steering wheel meshes BEFORE exterior decimation for 6-DOF VR cockpits."""
    os.makedirs(cache_dir, exist_ok=True)
    wheel_objs = []
    for o in body_objs:
        nl = o.name.lower()
        ml = _mat_name(o).lower()
        if cid == "corvettec7":
            if nl.startswith("steer_hr_sub") and "steer_logo" not in ml:
                wheel_objs.append(o)
        elif cid == "audir8lms":
            if nl.startswith(("geo_steering_wheel_hr_", "geo_pad_l_hr_", "geo_pad_r_hr_")):
                wheel_objs.append(o)
        elif cid == "countach89":
            if ml == "steeringwheel":
                wheel_objs.append(o)
        elif cid == "huracangt3":
            # Object_134 sits around driver wheel area — check small steering wheel object
            if o.name in ("Object_134", "Object_126"):
                # We'll inspect if Object_134 is strictly steering wheel or includes dash;
                # only cache if compact (<0.42m width)
                _, _, _, sz = _obj_bbox_center_size(o)
                if max(sz.x, sz.y, sz.z) < 0.44:
                    wheel_objs.append(o)
    if not wheel_objs:
        return
    parts_meta = []
    arrays = {}
    pts_all = []
    for idx, o in enumerate(wheel_objs):
        tmp = base._decimate_copy(o, 0.20 if len(o.data.polygons) > 8000 else (0.45 if len(o.data.polygons) > 2500 else 1.0))
        E, I = base._extract_mesh_triangles_app(tmp)
        bpy.data.objects.remove(tmp, do_unlink=True)
        if E is None or len(I) < 3:
            continue
        mat = o.data.materials[0] if o.data.materials else None
        tex_fn = get_tex_fn(mat, "anbau", o.name)
        key_e, key_i = f"e_{idx}", f"i_{idx}"
        arrays[key_e] = E
        arrays[key_i] = I
        pts_all.append(E[:, :3])
        parts_meta.append({
            "name": f"INT_Wheel_{cid}_{idx}",
            "src": o.name,
            "tex": tex_fn,
            "e": key_e,
            "i": key_i,
            "tris": int(len(I) // 3),
        })
    if not parts_meta:
        return
    all_p = np.concatenate(pts_all, axis=0)
    lo_a = all_p.min(axis=0).tolist()
    hi_a = all_p.max(axis=0).tolist()
    piv = ((all_p.min(axis=0) + all_p.max(axis=0)) * 0.5).tolist()
    np.savez_compressed(os.path.join(cache_dir, f"wheel_{cid}.npz"), **arrays)
    with open(os.path.join(cache_dir, f"wheel_{cid}.json"), "w", encoding="utf-8") as f:
        json.dump({"cid": cid, "lo_app": lo_a, "hi_app": hi_a, "pivot_app": piv, "parts": parts_meta}, f, indent=1)
    tot_t = sum(p["tris"] for p in parts_meta)
    print(f"  Cached native VR wheel for {cid}: {len(parts_meta)} parts, {tot_t} tris, pivot={[round(x,3) for x in piv]}", flush=True)


def _debrand_auxiliary_textures(cid, out_dir):
    """Ensure all auxiliary textures (badges, logos, banners, tire sidewalls) are 100% trademark-free."""
    from PIL import ImageFont

    def _fnt(sz):
        for fp in ("C:/Windows/Fonts/ariblk.ttf", "C:/Windows/Fonts/arialbd.ttf", "DejaVuSans-Bold.ttf"):
            try:
                return ImageFont.truetype(fp, sz)
            except OSError:
                pass
        return ImageFont.load_default()

    if cid == "vantagegte":
        # Neutralize raw CSR2 base paint texture -> clean mint (full #28 livery swaps over this)
        p_paint = os.path.join(out_dir, "tx_gteastonmartin_vantagegte_2020painta_mat.webp")
        if os.path.isfile(p_paint):
            Image.new("RGB", (256, 256), (22, 184, 134)).save(p_paint, "WEBP", quality=90)
        # Neutralize Aston Martin badge texture -> crisp silver/dark geometric wingless Omega emblem
        p_badge = os.path.join(out_dir, "tx_gteastonmartin_vantagegte_2020badgea_mat.webp")
        if os.path.isfile(p_badge):
            im = Image.open(p_badge).convert("RGBA")
            arr = np.asarray(im, dtype=np.uint8).copy()
            a = arr[:, :, 3]
            arr[a > 10, 0:3] = [34, 40, 48]
            Image.fromarray(arr, "RGBA").save(p_badge, "WEBP", quality=88)
        # Wipe ASTON MARTIN RACING / WEC / aston.com text plate -> clean dark satin slate
        p_tex = os.path.join(out_dir, "tx_gteastonmartin_vantagegte_2020textureda_.webp")
        if os.path.isfile(p_tex):
            Image.new("RGBA", (256, 256), (18, 22, 26, 255)).save(p_tex, "WEBP", quality=88)
        # Debrand blue/yellow MICHELIN text on tire sidewall while preserving silver rotor & wheel hub
        p_wh = os.path.join(out_dir, "tx_gteastonmartin_vantagegte_2020_wheel1a_3.webp")
        if os.path.isfile(p_wh):
            im = Image.open(p_wh).convert("RGB")
            arr = np.asarray(im, dtype=np.float32)
            # Tire sidewall sits in circular ring r in [112..210] around center (256, 256) in 512x512!
            H, W = arr.shape[:2]
            yy, xx = np.mgrid[0:H, 0:W]
            rr = np.hypot((xx - W * 0.5) / W, (yy - H * 0.5) / H)
            sat = arr.max(axis=2) - arr.min(axis=2)
            lum = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
            sidewall_decal = (rr > 0.21) & (rr < 0.44) & ((sat > 24) | (lum > 72))
            arr[sidewall_decal] = [28.0, 30.0, 34.0]
            Image.fromarray(arr.astype(np.uint8), "RGB").save(p_wh, "WEBP", quality=88)
        # Neutralize bright red/orange accents in coloured_m.webp to crisp dark carbon/white
        p_col = os.path.join(out_dir, "tx_gteastonmartin_vantagegte_2020coloured_m.webp")
        if os.path.isfile(p_col):
            im = Image.open(p_col).convert("RGB")
            arr = np.asarray(im, dtype=np.float32)
            reddish = (arr[:, :, 0] > 120) & (arr[:, :, 0] > arr[:, :, 1] * 1.45)
            arr[reddish] = [238.0, 244.0, 242.0]  # white grille lip / mirror accent for #28!
            Image.fromarray(arr.astype(np.uint8), "RGB").save(p_col, "WEBP", quality=90)

    elif cid == "countach89":
        # Replace Lamborghini bull crest on Logo texture with clean gold-on-black Omega shield
        p_logo = os.path.join(out_dir, "tx_logo.webp")
        if os.path.isfile(p_logo):
            im = Image.new("RGB", (256, 256), (18, 20, 24))
            d = ImageDraw.Draw(im)
            d.polygon([(40, 24), (216, 24), (200, 170), (128, 236), (56, 170)], fill=(24, 24, 26), outline=(218, 182, 72), width=12)
            d.arc([74, 64, 182, 168], start=135, end=45, fill=(228, 192, 78), width=14)
            d.rectangle([72, 152, 108, 170], fill=(228, 192, 78))
            d.rectangle([148, 152, 184, 170], fill=(228, 192, 78))
            im.save(p_logo, "WEBP", quality=90)
        # Classic Italian charcoal leather dashboard/interior instead of bright red plastic
        p_int = os.path.join(out_dir, "tx_interior.webp")
        if os.path.isfile(p_int):
            Image.new("RGB", (64, 64), (30, 32, 36)).save(p_int, "WEBP", quality=90)
        # Clean Pirelli sidewall text on Countach tires
        p_tire = os.path.join(out_dir, "tx_tires.webp")
        if os.path.isfile(p_tire):
            im = Image.open(p_tire).convert("RGB")
            arr = np.asarray(im, dtype=np.float32)
            bright = arr.max(axis=2) > 95
            arr[bright] = np.clip(arr[bright] * 0.28, 20, 42)
            Image.fromarray(arr.astype(np.uint8), "RGB").save(p_tire, "WEBP", quality=86)

    elif cid == "audir8lms":
        # Replace 'Audi Sport' front grille plate (tx_phong1.webp, vertically flipped in UV!) with 'OMEGA SPORT'
        # Verified UV bounds on GEO_F_bumper_SUB3_phong1_0: u=[0.126..0.870], v=[0.474..0.605] -> unflipped y=[202..269]
        p_ph = os.path.join(out_dir, "tx_phong1.webp")
        if os.path.isfile(p_ph):
            im = Image.new("RGB", (512, 512), (10, 12, 16))
            d = ImageDraw.Draw(im)
            # Red slanted sport rhombus on left + crisp white OMEGA SPORT dead-centered inside y=[208..262]
            d.polygon([(82, 214), (118, 214), (132, 256), (96, 256)], fill=(220, 26, 38))
            f = _fnt(32)
            bb = d.textbbox((0, 0), "OMEGA SPORT", font=f)
            tw, th = bb[2] - bb[0], bb[3] - bb[1]
            tx = 144 + (292 - tw) // 2 - bb[0]
            ty = 210 + (50 - th) // 2 - bb[1]
            d.text((tx, ty), "OMEGA SPORT", font=f, fill=(246, 248, 252))
            im = ImageOps.flip(im)  # match upside-down UV on GEO_F_bumper_SUB3_phong1
            im.save(p_ph, "WEBP", quality=92)
        # Remove Brembo text & 4-ring emblem on tx_ext_details1.webp -> clean metallic/carbon details
        p_det = os.path.join(out_dir, "tx_ext_details1.webp")
        if os.path.isfile(p_det):
            im = Image.open(p_det).convert("RGB")
            d = ImageDraw.Draw(im)
            W, H = im.size
            # Clean red caliper strip (removes 'brembo' lettering)
            d.rectangle([int(W * 0.56), int(H * 0.42), W, int(H * 0.54)], fill=(210, 26, 34))
            # Clean dark neutral plate over the 4-ring logo strip at bottom-left
            d.rectangle([0, int(H * 0.72), int(W * 0.78), H], fill=(42, 46, 54))
            im.save(p_det, "WEBP", quality=88)
        # Debrand tire sidewall
        p_tyre = os.path.join(out_dir, "tx_ext_tyre.webp")
        if os.path.isfile(p_tyre):
            im = Image.open(p_tyre).convert("RGB")
            arr = np.asarray(im, dtype=np.float32)
            bright = arr.max(axis=2) > 90
            arr[bright] = np.clip(arr[bright] * 0.26, 20, 40)
            Image.fromarray(arr.astype(np.uint8), "RGB").save(p_tyre, "WEBP", quality=86)

    elif cid == "huracangt3":
        # Debrand tire sidewall to clean satin-black racing rubber
        p_tire = os.path.join(out_dir, "tx_tire.webp")
        if os.path.isfile(p_tire):
            im = Image.open(p_tire).convert("RGB")
            arr = np.asarray(im, dtype=np.float32)
            bright = arr.max(axis=2) > 85
            arr[bright] = np.clip(arr[bright] * 0.24, 18, 38)
            Image.fromarray(arr.astype(np.uint8), "RGB").save(p_tire, "WEBP", quality=86)
        # Wipe 'SQUADRA CORSE' & bull shield strip on tx_glass.webp -> clean gloss black border
        p_gl = os.path.join(out_dir, "tx_glass.webp")
        if os.path.isfile(p_gl):
            im = Image.open(p_gl).convert("RGB")
            W, H = im.size
            d = ImageDraw.Draw(im)
            d.rectangle([int(W * 0.30), int(H * 0.48), int(W * 0.42), int(H * 0.90)], fill=(10, 12, 16))
            im.save(p_gl, "WEBP", quality=90)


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
    print(f"  PACKED auto_perf.bin k16: {alt/1e6:.2f} MB -> {len(raw_k)/1e6:.2f} MB", flush=True)


def _make_configs(work_dir):
    return {
        "vantagegte": {
            "id": "vantagegte",
            "name": "Aston Martin Vantage GTE (2020)",
            "quelle": "Sketchfab: 2020 Aston Martin Vantage GTE (76701626966347b5ac768fafe7d2602b)",
            "lizenz": "CC BY-NC-SA 4.0 (siehe LIZENZ.txt)",
            "src": os.path.join(work_dir, "vantagegte", "vantagegte.glb"),
            "rot_z_deg": 0.0,
            "target_len": 4.71,
            "mu": 1.33,
            "haube": {"vor": 0.88, "hoch": 1.02},
            "lichter": {
                "front": [[0.76, 0.56, 2.02, 0.13], [-0.76, 0.56, 2.02, 0.13]],
                "rueck": [[0.70, 0.78, -2.18, 0.12], [-0.70, 0.78, -2.18, 0.12]],
                "brems": [[0.70, 0.78, -2.18, 0.14], [-0.70, 0.78, -2.18, 0.14]],
            },
            "physik": {
                "masse": 1245.0, "gefedert": 1150.0, "schwerpunktHoehe": 0.27,
                "a": 1.37, "b": 1.34, "massenVerteilung": 0.70,
                "lenkGrad": 42.0, "bremsVorn": 0.56,
                "cx": 0.46, "stirnflaeche": 1.94,
                "auftriebVorn": 0.46, "auftriebHinten": 0.55,
                "fluegelVorn": 0.28, "fluegelHinten": 0.56,
                "leerlauf": 1200.0, "begrenzer": 7200.0,
                "feder": GT3_FEDER,
            },
            "steckbrief": {
                "charakter": {
                    "de": "Britischer Langstrecken-GT mit Front-Mittelmotor, drehmomentstarkem 4,0-Liter-V8-Biturbo und präzisem Einlenkverhalten.",
                    "en": "British endurance GT racer with front-mid engine layout, torquey 4.0-litre twin-turbo V8 and sharp turn-in.",
                    "es": "GT británico de resistencia con motor delantero-central, V8 biturbo de 4,0 litros con gran par y entrada precisa en curva.",
                },
                "motor": {
                    "de": "4,0 l V8 Biturbo (ca. 540 PS)",
                    "en": "4.0 L Twin-Turbo V8 (~540 hp)",
                    "es": "4,0 L V8 Biturbo (~540 CV)",
                },
            },
        },
        "corvettec7": {
            "id": "corvettec7",
            "name": "Chevrolet Corvette C7 GT3-R",
            "quelle": "Sketchfab: 2013 Chevrolet Corvette C7 Gr.3 (c0039978bbfc47f89cbff8dd4aca570d)",
            "lizenz": "CC BY 4.0 (siehe LIZENZ.txt)",
            "src": os.path.join(work_dir, "corvettec7", "corvettec7.glb"),
            "rot_z_deg": 0.0,
            "target_len": 4.64,
            "mu": 1.32,
            "haube": {"vor": 0.86, "hoch": 1.00},
            "lichter": {
                "front": [[0.73, 0.55, 1.98, 0.13], [-0.73, 0.55, 1.98, 0.13]],
                "rueck": [[0.66, 0.78, -2.14, 0.12], [-0.66, 0.78, -2.14, 0.12]],
                "brems": [[0.66, 0.78, -2.14, 0.14], [-0.66, 0.78, -2.14, 0.14]],
            },
            "physik": {
                "masse": 1240.0, "gefedert": 1145.0, "schwerpunktHoehe": 0.27,
                "a": 1.37, "b": 1.34, "massenVerteilung": 0.70,
                "lenkGrad": 42.0, "bremsVorn": 0.56,
                "cx": 0.45, "stirnflaeche": 1.92,
                "auftriebVorn": 0.45, "auftriebHinten": 0.54,
                "fluegelVorn": 0.28, "fluegelHinten": 0.55,
                "leerlauf": 1100.0, "begrenzer": 7200.0,
                "feder": GT3_FEDER,
            },
            "steckbrief": {
                "charakter": {
                    "de": "Klassische Frontmotor-GT3-Corvette mit breitem 6,2-Liter-V8-Saugmotor, sattem Drehmoment aus jeder Ecke und hoher Kurvenstabilität.",
                    "en": "Front-engine GT3 Corvette powered by a thunderous 6.2-litre naturally aspirated V8 with relentless torque and planted aero.",
                    "es": "Corvette GT3 de motor delantero con V8 atmosférico de 6,2 litros, empuje brutal a la salida de curvas y gran estabilidad.",
                },
                "motor": {
                    "de": "6,2 l V8 Sauger (ca. 560 PS)",
                    "en": "6.2 L V8 NA (~560 hp)",
                    "es": "6,2 L V8 atmosférico (~560 CV)",
                },
            },
        },
        "audir8lms": {
            "id": "audir8lms",
            "name": "Audi R8 LMS GT3 (2015)",
            "quelle": "Sketchfab: 2015 Audi R8 LMS (e36735f57d014dc7b3cddba772f187ea)",
            "lizenz": "CC BY-NC-SA 4.0 (siehe LIZENZ.txt)",
            "src": os.path.join(work_dir, "audir8lms", "audir8lms.glb"),
            "rot_z_deg": 0.0,
            "target_len": 4.58,
            "mu": 1.33,
            "haube": {"vor": 0.80, "hoch": 0.98},
            "lichter": {
                "front": [[0.73, 0.54, 1.98, 0.13], [-0.73, 0.54, 1.98, 0.13]],
                "rueck": [[0.68, 0.72, -2.08, 0.12], [-0.68, 0.72, -2.08, 0.12]],
                "brems": [[0.68, 0.72, -2.08, 0.14], [-0.68, 0.72, -2.08, 0.14]],
            },
            "physik": {
                "masse": 1225.0, "gefedert": 1130.0, "schwerpunktHoehe": 0.25,
                "a": 1.48, "b": 1.22, "massenVerteilung": 0.70,
                "lenkGrad": 42.0, "bremsVorn": 0.54,
                "cx": 0.45, "stirnflaeche": 1.90,
                "auftriebVorn": 0.46, "auftriebHinten": 0.55,
                "fluegelVorn": 0.30, "fluegelHinten": 0.56,
                "leerlauf": 1400.0, "begrenzer": 8600.0,
                "feder": GT3_FEDER,
            },
            "steckbrief": {
                "charakter": {
                    "de": "Hochdrehender Mittelmotor-GT3 aus Ingolstadt mit messerscharfer Vorderachse und heiser schreiendem 5,2-Liter-V10-Saugmotor.",
                    "en": "High-revving Ingolstadt mid-engine GT3 with razor-sharp front grip and a screaming 5.2-litre naturally aspirated V10.",
                    "es": "GT3 de motor central de Ingolstadt con tren delantero incisivo y un V10 atmosférico de 5,2 litros de alto régimen.",
                },
                "motor": {
                    "de": "5,2 l V10 Sauger (ca. 585 PS)",
                    "en": "5.2 L V10 NA (~585 hp)",
                    "es": "5,2 L V10 atmosférico (~585 CV)",
                },
            },
        },
        "countach89": {
            "id": "countach89",
            "name": "Lamborghini Countach (1989)",
            "quelle": "Sketchfab: 1989 Lamborghini Countach (525b7214f99247758f6532e4e8f79605)",
            "lizenz": "CC BY 4.0 (siehe LIZENZ.txt)",
            "src": os.path.join(work_dir, "countach89", "countach89.glb"),
            "rot_z_deg": 0.0,
            "target_len": 4.20,
            "mu": 1.12,
            "haube": {"vor": 0.66, "hoch": 0.94},
            "lichter": {
                "front": [[0.72, 0.54, 1.88, 0.12], [-0.72, 0.54, 1.88, 0.12]],
                "rueck": [[0.66, 0.66, -1.98, 0.12], [-0.66, 0.66, -1.98, 0.12]],
                "brems": [[0.66, 0.66, -1.98, 0.14], [-0.66, 0.66, -1.98, 0.14]],
            },
            "physik": {
                "masse": 1490.0, "gefedert": 1390.0, "schwerpunktHoehe": 0.34,
                "a": 1.44, "b": 1.06, "massenVerteilung": 0.72,
                "lenkGrad": 40.0, "bremsVorn": 0.56,
                "cx": 0.42, "stirnflaeche": 1.82,
                "auftriebVorn": 0.10, "auftriebHinten": 0.16,
                "fluegelVorn": 0.05, "fluegelHinten": 0.14,
                "leerlauf": 900.0, "begrenzer": 7500.0,
                "feder": SUPERCAR_FEDER,
            },
            "steckbrief": {
                "charakter": {
                    "de": "Keilförmige 80er-Supersport-Ikone aus Sant'Agata mit offenem 5-Gang-Schaltgetriebe, breiten Hinterreifen und bissigem 5,2-Liter-V12.",
                    "en": "Wedge-shaped 1980s supercar icon from Sant'Agata with gated 5-speed manual, massive rear rubber and a howling 5.2-litre V12.",
                    "es": "Icono superdeportivo en cuña de los años 80 con cambio manual de 5 marchas, enormes neumáticos traseros y un V12 de 5,2 litros.",
                },
                "motor": {
                    "de": "5,2 l V12 Sauger (455 PS)",
                    "en": "5.2 L V12 NA (455 hp)",
                    "es": "5,2 L V12 atmosférico (455 CV)",
                },
            },
        },
        "huracangt3": {
            "id": "huracangt3",
            "name": "Lamborghini Huracán GT3",
            "quelle": "Sketchfab: Lamborghini Huracan GT3 (96b91c8d81ba4152bb4c7e3c0e59a110)",
            "lizenz": "CC BY 4.0 (siehe LIZENZ.txt)",
            "src": os.path.join(work_dir, "huracangt3", "huracangt3.glb"),
            "rot_z_deg": -90.0,
            "target_len": 4.55,
            "mu": 1.34,
            "haube": {"vor": 0.78, "hoch": 0.98},
            "lichter": {
                "front": [[0.73, 0.50, 1.95, 0.13], [-0.73, 0.50, 1.95, 0.13]],
                "rueck": [[0.68, 0.73, -2.06, 0.12], [-0.68, 0.73, -2.06, 0.12]],
                "brems": [[0.68, 0.73, -2.06, 0.14], [-0.68, 0.73, -2.06, 0.14]],
            },
            "physik": {
                "masse": 1230.0, "gefedert": 1135.0, "schwerpunktHoehe": 0.25,
                "a": 1.46, "b": 1.20, "massenVerteilung": 0.70,
                "lenkGrad": 42.0, "bremsVorn": 0.54,
                "cx": 0.45, "stirnflaeche": 1.92,
                "auftriebVorn": 0.47, "auftriebHinten": 0.56,
                "fluegelVorn": 0.30, "fluegelHinten": 0.57,
                "leerlauf": 1400.0, "begrenzer": 8600.0,
                "feder": GT3_FEDER,
            },
            "steckbrief": {
                "charakter": {
                    "de": "Kompromissloser Mittelmotor-GT3 aus Sant'Agata mit flacher Silhouette, hoher Kurvengeschwindigkeit und bissigem 5,2-Liter-V10.",
                    "en": "Uncompromising mid-engine GT3 from Sant'Agata with low-slung aero, blistering cornering speed and a razor-sharp 5.2-litre V10.",
                    "es": "GT3 de motor central de Sant'Agata con silueta baja, altísima velocidad en curva y un V10 atmosférico de 5,2 litros.",
                },
                "motor": {
                    "de": "5,2 l V10 Sauger (ca. 585 PS)",
                    "en": "5.2 L V10 NA (~585 hp)",
                    "es": "5,2 L V10 atmosférico (~585 CV)",
                },
            },
        },
    }


def _split_special_glass_and_lights(cid, body_objs):
    """Splits combined glass/light meshes cleanly in normalized Blender space (nose -Y, tail +Y)."""
    out = []
    for o in body_objs:
        role = o.get("_v2118_role", "anbau")
        if role == "split_light_glass":
            parts = _split_mesh_by_fn(o, lambda c: "scheinwerferglas" if c.y < 0.0 else "ruecklicht")
            for k, po in parts.items():
                po["_v2118_role"] = k
                out.append(po)
        elif role == "split_light_body":
            parts = _split_mesh_by_fn(o, lambda c: "scheinwerfer" if c.y < 0.0 else "ruecklicht")
            for k, po in parts.items():
                po["_v2118_role"] = k
                out.append(po)
        elif role == "split_c7_glass":
            # Corvette C7 normalized length 4.64 m: front headlights y < -1.15, rear lights y > 1.55
            def c7_fn(c):
                if c.y < -1.15:
                    return "scheinwerferglas"
                if c.y > 1.55:
                    return "ruecklicht"
                return "glas"
            parts = _split_mesh_by_fn(o, c7_fn)
            for k, po in parts.items():
                po["_v2118_role"] = k
                out.append(po)
        elif role == "split_cnt_glass":
            # Countach normalized length 4.20 m: front lamps y < -1.42, rear lamps y > 1.45
            def cnt_fn(c):
                if c.y < -1.42:
                    return "scheinwerferglas"
                if c.y > 1.45:
                    return "ruecklicht"
                return "glas"
            parts = _split_mesh_by_fn(o, cnt_fn)
            for k, po in parts.items():
                po["_v2118_role"] = k
                out.append(po)
        elif role == "split_hur_glass":
            # Huracan GT3 normalized length 4.55 m: front headlights y < -1.45, rear taillights y > 1.50
            def hur_fn(c):
                if c.y < -1.45:
                    return "scheinwerferglas"
                if c.y > 1.50:
                    return "ruecklicht"
                return "glas"
            parts = _split_mesh_by_fn(o, hur_fn)
            for k, po in parts.items():
                po["_v2118_role"] = k
                out.append(po)
        else:
            out.append(o)
    bpy.context.view_layer.update()
    return out


def _measure_lights(body_objs, fl_c, rl_c, hi, fallback_lights):
    front_pts, rear_pts = [], []
    for o in body_objs:
        r = o.get("_v2118_role", "")
        if r not in ("scheinwerfer", "scheinwerferglas", "ruecklicht"):
            continue
        _, _, c, _ = _obj_bbox_center_size(o)
        if r in ("scheinwerfer", "scheinwerferglas") and c.y < fl_c.y - 0.15:
            front_pts.append(o)
        elif r == "ruecklicht" and c.y > rl_c.y + 0.15:
            rear_pts.append(o)

    lichter = {k: [list(x) for x in v] for k, v in fallback_lights.items()}
    if front_pts:
        flo, fhi = base.mesh_world_bounds(front_pts)
        y_f = flo.y
        z_f = (flo.z + fhi.z) * 0.5
        x_f = max(0.55, min(hi.x - 0.12, max(abs(flo.x), abs(fhi.x)) - 0.14))
        lichter["front"] = [
            [round(x_f, 3), round(z_f, 3), round(-y_f - 0.03, 3), 0.13],
            [round(-x_f, 3), round(z_f, 3), round(-y_f - 0.03, 3), 0.13],
        ]
    if rear_pts:
        rlo, rhi = base.mesh_world_bounds(rear_pts)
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


def process_car(cfg, proof_dir, skip_render=False):
    cid = cfg["id"]
    out_dir = os.path.join(REPO, "img", "autos", cid)
    os.makedirs(out_dir, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    print(f"\n=== IMPORTING {cid} ({cfg['name']}) ===", flush=True)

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
        _, _, _, sz = _obj_bbox_center_size(o)
        if sz.x < 1e-6 and sz.y < 1e-6 and sz.z < 1e-6:
            o.hide_render = True
            o.hide_viewport = True
            continue
        o["_v2118_role"] = role
        keep.append(o)

    # Rotate to Blender standard: nose -Y, left +X, up +Z
    rot_m = Matrix.Rotation(math.radians(cfg["rot_z_deg"]), 4, "Z") if abs(cfg["rot_z_deg"]) > 1e-4 else Matrix.Identity(4)
    for o in keep:
        o.matrix_world = rot_m @ o.matrix_world
    bpy.context.view_layer.update()

    # Scale to exact real-world length and center XY
    lo0, hi0 = base.mesh_world_bounds(keep)
    len_raw = hi0.y - lo0.y
    scale_f = cfg["target_len"] / max(1e-5, len_raw)
    center_xy = Vector(((lo0.x + hi0.x) * 0.5, (lo0.y + hi0.y) * 0.5, lo0.z))
    norm_m = Matrix.Diagonal((scale_f, scale_f, scale_f, 1.0)) @ Matrix.Translation(-center_xy)
    for o in keep:
        o.matrix_world = norm_m @ o.matrix_world
    bpy.context.view_layer.update()

    # Partition rotating wheels vs body (keeping brake calipers stationary!)
    wheel_groups = {"fl": [], "fr": [], "rl": [], "rr": []}
    body_raw = []

    if cid == "vantagegte":
        for o in keep:
            if "wheel1a_3d" in _mat_name(o).lower():
                _, _, c, _ = _obj_bbox_center_size(o)
                q = ("fl" if c.x > 0 else "fr") if c.y < 0 else ("rl" if c.x > 0 else "rr")
                o["_v2118_role"] = "rad"
                wheel_groups[q].append(o)
            else:
                body_raw.append(o)
    elif cid == "corvettec7":
        for o in keep:
            nl = o.name.lower()
            if nl.startswith(("rim_lf", "tyre_lf", "disc_lf")):
                o["_v2118_role"] = "rad"; wheel_groups["fl"].append(o)
            elif nl.startswith(("rim_rf", "tyre_rf", "disc_rf")):
                o["_v2118_role"] = "rad"; wheel_groups["fr"].append(o)
            elif nl.startswith(("rim_lr", "tyre_lr", "disc_lr")):
                o["_v2118_role"] = "rad"; wheel_groups["rl"].append(o)
            elif nl.startswith(("rim_rr", "tyre_rr", "disc_rr")):
                o["_v2118_role"] = "rad"; wheel_groups["rr"].append(o)
            else:
                body_raw.append(o)
    elif cid == "audir8lms":
        for o in keep:
            nl = o.name.lower()
            if nl.startswith("wheel_lf_"):
                o["_v2118_role"] = "rad"; wheel_groups["fl"].append(o)
            elif nl.startswith("wheel_rf_"):
                o["_v2118_role"] = "rad"; wheel_groups["fr"].append(o)
            elif nl.startswith("wheel_lr_"):
                o["_v2118_role"] = "rad"; wheel_groups["rl"].append(o)
            elif nl.startswith("wheel_rr_"):
                o["_v2118_role"] = "rad"; wheel_groups["rr"].append(o)
            else:
                body_raw.append(o)
    elif cid == "countach89":
        for o in keep:
            if _mat_name(o) in ("Tires", "WheelMetal"):
                qmap = _split_mesh_by_quadrant(o)
                for q, lst in qmap.items():
                    for qo in lst:
                        qo["_v2118_role"] = "rad"
                        wheel_groups[q].append(qo)
            else:
                body_raw.append(o)
        bpy.context.view_layer.update()
    elif cid == "huracangt3":
        # First locate exact tire centers per quadrant so stationary brake calipers (offset in Y!) stay on body!
        tire_ctrs = {}
        for o in keep:
            if _mat_name(o) == "TIRE":
                _, _, c, _ = _obj_bbox_center_size(o)
                q = ("fl" if c.x > 0 else "fr") if c.y < 0 else ("rl" if c.x > 0 else "rr")
                tire_ctrs[q] = c
                o["_v2118_role"] = "rad"
                wheel_groups[q].append(o)
        for o in keep:
            mn = _mat_name(o)
            if mn == "TIRE":
                continue
            if mn == "WHEEL":
                _, _, c, _ = _obj_bbox_center_size(o)
                q = ("fl" if c.x > 0 else "fr") if c.y < 0 else ("rl" if c.x > 0 else "rr")
                tc = tire_ctrs.get(q)
                # Rotating wheel/disc/hub centers align closely in Y & Z with the tire (<0.05m);
                # brake calipers are offset ~0.14m along Y!
                if tc is not None and abs(c.y - tc.y) < 0.06 and abs(c.z - tc.z) < 0.06:
                    o["_v2118_role"] = "rad"
                    wheel_groups[q].append(o)
                else:
                    body_raw.append(o)
            else:
                body_raw.append(o)

    # Split combined glass / headlight / taillight meshes cleanly
    body_objs = _split_special_glass_and_lights(cid, body_raw)
    render_objs = list(body_objs) + sum(wheel_groups.values(), [])

    print("  Wheel counts:", {k: len(v) for k, v in wheel_groups.items()}, flush=True)
    assert wheel_groups["fl"] and wheel_groups["rl"], f"Missing FL/RL wheels on {cid}"

    def wheel_spec(objs_w):
        wlo, whi = base.mesh_world_bounds(objs_w)
        ctr = (wlo + whi) * 0.5
        diam = max(whi.y - wlo.y, whi.z - wlo.z)
        wid = max(0.14, whi.x - wlo.x)
        return ctr, diam, wid

    fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
    rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
    assert fl_c.y < -0.5 and fl_c.x > 0.45, f"Orientation check failed for {cid}: FL={fl_c}"
    assert rl_c.y > 0.5 and rl_c.x > 0.45, f"Orientation check failed for {cid}: RL={rl_c}"

    # Level gentle front/rear rake so all 4 tires rest flush on Z=0.0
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
        print(f"  Leveled rake {math.degrees(pitch):+.2f} deg -> fl_bot={fl_c.z - fl_d*0.5:.4f}, rl_bot={rl_c.z - rl_d*0.5:.4f}", flush=True)

    # Seat lowest tire flush at Z=0.0
    min_wbot = min(fl_c.z - fl_d * 0.5, rl_c.z - rl_d * 0.5)
    if abs(min_wbot) > 0.002:
        dz_w = Matrix.Translation((0.0, 0.0, -min_wbot))
        for o in render_objs:
            o.matrix_world = dz_w @ o.matrix_world
        bpy.context.view_layer.update()
        fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
        rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])

    tex_cache = {}

    def get_tex(mat, role, obj_name=""):
        mn = mat.name if mat else ""
        ml = mn.lower()
        # Unify Audi R8 EXT_Car_Paint & EXT_Car_Paint_0 onto one paint file so livery swaps everything!
        if cid == "audir8lms" and mn in ("EXT_Car_Paint", "EXT_Car_Paint_0"):
            if "EXT_Car_Paint" in tex_cache:
                return tex_cache["EXT_Car_Paint"]
            fn = base.export_material_texture(mat, out_dir, tex_cache)
            tex_cache["EXT_Car_Paint"] = fn
            tex_cache["EXT_Car_Paint_0"] = fn
            return fn
        # Clean clear glass for headlight covers (NEVER tinted!)
        if role == "scheinwerferglas":
            return _ensure_solid_tex(out_dir, "tx_scheinwerferglas.webp", (230, 238, 248, 72))
        # Normal-transparent dark-tinted cabin glass (user rule: transparent by default!)
        if role == "glas":
            return _ensure_solid_tex(out_dir, "tx_glas_tinted.webp", (18, 24, 34, 138))
        # Countach clean Rosso Siviglia base paint texture (512x512 so PBR baker & livery swaps work!)
        if cid == "countach89" and mn == "BodyMetal":
            p_bm = os.path.join(out_dir, "tx_bodymetal.webp")
            if not os.path.isfile(p_bm):
                Image.new("RGB", (512, 512), (204, 24, 20)).save(p_bm, "WEBP", quality=92)
            return "tx_bodymetal.webp"
        # Countach & Corvette solid brake/tail/headlight materials
        if cid == "vantagegte" and mn == "red_glass":
            return _ensure_solid_tex(out_dir, "tx_red_glass.webp", (188, 22, 24, 235))
        if cid == "corvettec7" and mn == "ext_glass_banner":
            return _ensure_solid_tex(out_dir, "tx_banner_dark.webp", (18, 22, 28, 255))
        if cid == "corvettec7" and mn == "int_windshield_banner":
            return _ensure_solid_tex(out_dir, "tx_banner_dark.webp", (18, 22, 28, 255))
        if cid == "corvettec7" and mn == "material":
            return _ensure_solid_tex(out_dir, "tx_rim_dark.webp", (28, 30, 34, 255))
        if cid == "corvettec7" and ml.startswith("chivas_honnsx08gt500_wheels_tyres"):
            return _ensure_solid_tex(out_dir, "tx_tyre_rubber.webp", (26, 28, 32, 255))

        fn = base.export_material_texture(mat, out_dir, tex_cache)
        if mat and mat.node_tree and fn not in tex_cache.get("__flipped__", set()):
            for nd in mat.node_tree.nodes:
                if nd.type == "MAPPING" and nd.inputs["Scale"].default_value[1] < 0.0:
                    fp = os.path.join(out_dir, fn)
                    ImageOps.flip(Image.open(fp)).save(fp, "WEBP", quality=88, method=6)
                    tex_cache.setdefault("__flipped__", set()).add(fn)
                    break
        return fn

    # Cache high-detail native steering wheel BEFORE exterior decimation!
    wheel_cache_dir = os.path.join(proof_dir or os.path.join(REPO, "img", "autos", cid), "wheel_cache")
    _export_native_wheel_cache(cid, body_objs, out_dir, wheel_cache_dir, get_tex)

    # Apply exterior-safe decimation
    _apply_full_decimation(cid, render_objs)
    bpy.context.view_layer.update()

    # Vantage GTE's CSR2 Paint mesh has flush cutout holes occupied by Textured_Geo_lodA AND 83% overlapping UVs.
    # Join Textured_Geo_lodA into Paint_Geo_lodA (unified Paint material!) and Smart-UV-Project the seamless shell
    # so zero black cutout boxes remain and auto.bin / auto_perf.bin / PBR / 2048px livery share 100% unique UVs!
    if cid == "vantagegte":
        karo_list = [o for o in body_objs if o.get("_v2118_role") == "karosserie"]
        paint_main = next((o for o in karo_list if "paint" in _mat_name(o).lower()), karo_list[0] if karo_list else None)
        if paint_main is not None:
            extras = [o for o in karo_list if o != paint_main]
            if extras:
                main_mat = paint_main.data.materials[0] if paint_main.data.materials else None
                for eo in extras:
                    eo.data.materials.clear()
                    if main_mat:
                        eo.data.materials.append(main_mat)
                bpy.ops.object.select_all(action="DESELECT")
                for eo in extras:
                    eo.select_set(True)
                paint_main.select_set(True)
                bpy.context.view_layer.objects.active = paint_main
                bpy.ops.object.join()
                body_objs = [o for o in body_objs if o not in extras]
                render_objs = [o for o in render_objs if o not in extras]
                print(f"  Joined {len(extras)} cutout panel(s) into {paint_main.name} -> {len(paint_main.data.polygons)} faces", flush=True)
            bpy.ops.object.select_all(action="DESELECT")
            paint_main.select_set(True)
            bpy.context.view_layer.objects.active = paint_main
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
            print(f"  Smart-UV-projected {paint_main.name} ({len(paint_main.data.polygons)} faces) -> 100% non-overlapping UVs", flush=True)
        bpy.context.view_layer.update()

    lo, hi = base.mesh_world_bounds(render_objs)
    print(f"  Bounds Z-up: lo={[round(x,3) for x in lo]} hi={[round(x,3) for x in hi]}", flush=True)
    print(f"  FL wheel ctr={[round(x,3) for x in fl_c]} D={fl_d:.3f} W={fl_w:.3f}", flush=True)
    print(f"  RL wheel ctr={[round(x,3) for x in rl_c]} D={rl_d:.3f} W={rl_w:.3f}", flush=True)

    full_parts = []
    perf_parts = []

    body_tris_total = sum(len(o.data.polygons) for o in body_objs)
    wheel_tris_export = sum(len(o.data.polygons) for o in (wheel_groups["fl"] + wheel_groups["rl"]))
    target_perf_body = max(12000, 26000 - min(wheel_tris_export, 8000))
    perf_ratio = min(0.75, max(0.08, float(target_perf_body) / max(1.0, body_tris_total)))
    print(f"  Full tris: body={body_tris_total}, wheel(L)={wheel_tris_export}, perf_ratio={perf_ratio:.3f}", flush=True)

    def append_obj_part(o, grp, role, tex_fn, extra_info, xform_extra=None):
        E, I = base._extract_mesh_triangles_app(o, xform_extra=xform_extra)
        if E is None or len(I) < 3:
            return
        info = {"name": o.name[:48], "rolle": role, "gruppe": grp, "tex": tex_fn}
        info.update(extra_info)
        full_parts.append((info, E, I))
        if role in ("glas", "scheinwerferglas", "scheinwerfer", "ruecklicht") or len(o.data.polygons) < 350 or grp == "rad":
            perf_parts.append((info, E, I))
        else:
            dec = base._decimate_copy(o, perf_ratio)
            Ed, Id = base._extract_mesh_triangles_app(dec, xform_extra=xform_extra)
            bpy.data.objects.remove(dec, do_unlink=True)
            if Ed is not None and len(Id) >= 3:
                perf_parts.append((info, Ed, Id))
            else:
                perf_parts.append((info, E, I))

    for o in body_objs:
        mat = o.data.materials[0] if o.data.materials else None
        role = o.get("_v2118_role", "anbau")
        tex_fn = get_tex(mat, role, o.name)
        append_obj_part(o, "auto", role, tex_fn, {})

    for achse, wlist, ctr, diam, wid in (
        ("vorn", wheel_groups["fl"], fl_c, fl_d, fl_w),
        ("hinten", wheel_groups["rl"], rl_c, rl_d, rl_w),
    ):
        ux = Matrix.Diagonal((1.0 / wid, 1.0 / diam, 1.0 / diam, 1.0)) @ Matrix.Translation(-ctr)
        for o in wlist:
            mat = o.data.materials[0] if o.data.materials else None
            tex_fn = get_tex(mat, "rad", o.name)
            append_obj_part(o, "rad", "rad", tex_fn, {"achse": achse}, xform_extra=ux)

    # Debrand any auxiliary textures (tires, logos, badges)
    _debrand_auxiliary_textures(cid, out_dir)

    v_achse = -fl_c.y
    h_achse = -rl_c.y
    laenge = float(hi.y - lo.y)
    breite = float(hi.x - lo.x)
    # Measure true roof height on karosserie (excludes tall radio whip antennas so chase camera frames cleanly!)
    karo_objs = [o for o in body_objs if o.get("_v2118_role") == "karosserie"]
    if karo_objs:
        _, khi = base.mesh_world_bounds(karo_objs)
        hoehe = float(khi.z - max(0.0, lo.z))
    else:
        hoehe = float(hi.z - lo.z)
    radstand = float(v_achse - h_achse)
    boden_val = 0.025 if cid == "countach89" else BODEN

    lichter = _measure_lights(body_objs, fl_c, rl_c, hi, cfg["lichter"])
    haube = dict(cfg["haube"])
    print(f"  haube={haube}  hoehe(roof)={hoehe:.3f}  lichter.front={lichter['front'][0]}  rueck={lichter['rueck'][0]}", flush=True)

    phys = dict(cfg["physik"])
    phys["radstand"] = round(radstand, 4)
    phys["vorderachse"] = round(v_achse, 4)
    phys["hinterachse"] = round(h_achse, 4)
    phys["laenge"] = round(laenge, 4)
    phys["breite"] = round(breite, 4)
    phys["hoehe"] = round(hoehe, 4)
    phys["reifen"] = {
        "vorn": {"radius": round(fl_d * 0.5, 4), "breite": round(fl_w, 4), "spur": round(abs(fl_c.x) * 2.0, 4), "bodenfreiheit": boden_val, "mu": cfg["mu"]},
        "hinten": {"radius": round(rl_d * 0.5, 4), "breite": round(rl_w, 4), "spur": round(abs(rl_c.x) * 2.0, 4), "bodenfreiheit": boden_val, "mu": cfg["mu"]},
    }

    base._make_shadow_png(out_dir, breite, laenge)
    meta_base = {
        "name": cfg["name"],
        "kennung": cid,
        "quelle": cfg["quelle"],
        "lizenz": cfg["lizenz"],
        "koordinaten": "m; +x links, +y oben, +z vorn",
        "schatten": "shadow.png",
        "lichter": lichter,
        "haube": haube,
        "physik": phys,
        "steckbrief": cfg["steckbrief"],
    }
    nv, nt, np_cnt = base._write_bin_and_json(out_dir, "auto.bin", "auto.json", full_parts, meta_base, is_perf=False)
    pv, pt, pp_cnt = base._write_bin_and_json(out_dir, "auto_perf.bin", "auto_perf.json", perf_parts, meta_base, is_perf=True)
    _pack_perf_k16(out_dir)

    with open(os.path.join(out_dir, "LIZENZ.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write(
            f"{cfg['name']} ({cid})\n"
            f"Quelle: {cfg['quelle']}\n"
            f"Lizenz: {cfg['lizenz']}\n"
            f"Konvertiert mit tools/import_sketchfab_v2118.py\n"
        )

    print(f"  EXPORTED {cid}: full={nv}v/{nt}t/{np_cnt}p | perf={pv}v/{pt}t/{pp_cnt}p | radstand={radstand:.3f}m", flush=True)

    if not skip_render and proof_dir:
        proof_p = os.path.join(proof_dir, f"raw_{cid}_proof.png")
        base.render_car_studio(render_objs, out_dir, proof_p, lo, hi, flip_y=False)


def main():
    args = parse_args()
    cfgs = _make_configs(args.work)
    keys = [k.strip() for k in args.only.split(",") if k.strip()]
    for k in keys:
        if k not in cfgs:
            raise SystemExit(f"Unknown car key: {k}")
        process_car(cfgs[k], args.proof_dir, skip_render=args.skip_render)
    print("IMPORT_V2118_DONE", flush=True)


if __name__ == "__main__":
    main()
