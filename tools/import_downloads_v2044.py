#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Imports Ferrari 499P LMH, 2020 Mercedes-AMG GT3 Evo, and Chevrolet Corvette C8.R GT3 TF Sport
(vecarz GLB archives) into OmegaSim's img/autos/<id>/ format (v2.0.44).

Features:
- Reuses OmegaSim's import_downloads_autos helpers (coordinate map, shadow.png,
  Cycles GPU studio vorschau.webp <= 40 KB, 2x2 proof sheet) and bin_kompakt (k16 auto_perf).
- Strips Assetto Corsa LOD_B duplicates (_001/_002), spinning rim blur discs, and
  placeholder font quads on Ferrari 499P.
- Splits merged multi-wheel meshes cleanly by world quadrant (FL/FR/RL/RR) on AMG GT3 Evo.
- Preserves native steering wheel meshes cleanly into a temporary JSON/NPZ sidecar or
  direct Blender extraction for the 6-DOF VR cockpit builder.
- Levels gentle front/rear tire rake so all 4 tires sit flush on Z=0.0.
- Textures capped to <=1024 px WebP, auto_perf.bin packed in k16.

Run via Blender 5.3:
  blender.exe --background --python tools/import_downloads_v2044.py -- \
    --work C:\\Users\\roese\\AppData\\Local\\Temp\\om_dl_v2044 \
    --proof-dir <scratch_dir> [--only ferrari499p,amggt3evo,corvettec8r]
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
from PIL import Image, ImageOps

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
if HERE not in sys.path:
    sys.path.insert(0, HERE)
if os.path.join(HERE, "blender") not in sys.path:
    sys.path.insert(0, os.path.join(HERE, "blender"))

import import_downloads_autos as base
import bin_kompakt
import debrand_v2044_liveries

base.MAX_TEX = 1024
BODEN = 0.05

GT3_FEDER = {
    "vorn": {"k": 275000, "druck": 17500, "zug": 26500, "weg": 0.06, "stab": 115000},
    "hinten": {"k": 295000, "druck": 18500, "zug": 28000, "weg": 0.06, "stab": 88000},
}

LMH_FEDER = {
    "vorn": {"k": 320000, "druck": 21000, "zug": 30000, "weg": 0.05, "stab": 135000},
    "hinten": {"k": 340000, "druck": 22000, "zug": 32000, "weg": 0.05, "stab": 115000},
}


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", default=r"C:\Users\roese\AppData\Local\Temp\om_dl_v2044")
    ap.add_argument("--proof-dir", default="")
    ap.add_argument("--only", default="ferrari499p,amggt3evo,corvettec8r")
    return ap.parse_args(argv)


def _material_name(obj):
    if obj.data.materials and obj.data.materials[0]:
        return obj.data.materials[0].name
    return ""


def _ensure_tinted_glass_tex(out_dir, fname="tx_glas_tinted.webp", rgba=(18, 24, 34, 155)):
    p = os.path.join(out_dir, fname)
    if not os.path.isfile(p):
        Image.new("RGBA", (64, 64), rgba).save(p, "WEBP", quality=88)
    return fname


def _ensure_solid_tex(out_dir, fname, rgba):
    p = os.path.join(out_dir, fname)
    if not os.path.isfile(p):
        Image.new("RGBA", (32, 32), rgba).save(p, "WEBP", quality=90)
    return fname


def _decimate_in_place(obj, ratio):
    ratio = max(0.03, min(1.0, float(ratio)))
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


def _split_mesh_by_quadrant(obj):
    """Splits a single merged 4-wheel mesh into FL (x>0,y<0), FR (x<0,y<0), RL (x>0,y>0), RR (x<0,y>0)."""
    # Bake world transform into a copy so polygon centroids are in normalized Blender space
    mw = obj.matrix_world.copy()
    me = obj.data
    bm_src = bmesh.new()
    bm_src.from_mesh(me)
    bm_src.transform(mw)
    bm_src.faces.ensure_lookup_table()
    uv_src = bm_src.loops.layers.uv.active

    buckets = {"fl": [], "fr": [], "rl": [], "rr": []}
    for f in bm_src.faces:
        c = f.calc_center_median()
        if c.y < 0.0:
            buckets["fl" if c.x >= 0.0 else "fr"].append(f)
        else:
            buckets["rl" if c.x >= 0.0 else "rr"].append(f)

    out = {"fl": [], "fr": [], "rl": [], "rr": []}
    mat = me.materials[0] if me.materials else None
    for q, flist in buckets.items():
        if not flist:
            continue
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
            me_q = bpy.data.meshes.new(f"{obj.name}_{q}")
            bm_q.to_mesh(me_q)
            if mat:
                me_q.materials.append(mat)
            ob_q = bpy.data.objects.new(f"{obj.name}_{q}", me_q)
            bpy.context.collection.objects.link(ob_q)
            ob_q.matrix_world = Matrix.Identity(4)
            out[q].append(ob_q)
        bm_q.free()
    bm_src.free()
    # Hide original merged mesh from Cycles render
    obj.hide_render = True
    obj.hide_viewport = True
    return out


F499P_DROP_EXACT = {
    "RIM_RR1_002_RIMS_0",
    "int_cag_001_001_seats_0",
    "int_cag_002_001_seats_carbon_0",
    "int_cag_003_001_main_0",
    "int_cag_004x_001_carbon_0",
    "int_cag_007_002_INT_ButtonBox_0",
    "int_cag_008_001_dials_alpha_0",
    "STEER_HR_SUB0_001_963_sw_carbon_0",
    "STEER_HR_SUB1_002_sw_buttons_names_0",
    "STEER_HR_SUB3_001_sw_handles_0",
    "STEER_HR_SUB4_001_sw_handles_grey_0",
    "STEER_HR_SUB5_001_sw_plastic_grey_0",
    "STEER_HR_SUB6_001_sw_switches_0",
    "sw_metal_001_sw_metal_0",
    "LED_Yellow_001_963_CLEARLED_0",
    "LED_06_001_shift_lights_0",
    "display_002_DISPLAY_0",
    "DISPLAY2_002_DISPLAY2_0",
    "MIRROR_C_002_MIRRORS_0",
}


def _classify_role(cid, name, mat_name):
    s = (name + " " + mat_name).lower()
    if any(k in s for k in ("rim_blur", "blur", "ground_ao", "shadow_plane", "internal_ground")):
        return None
    if cid == "ferrari499p":
        if name in F499P_DROP_EXACT:
            return None
        if mat_name in ("TRANSPARENTE", "DISPLAY_TRANSPARENTE"):
            return None
        if mat_name in ("Glass", "INT_Glass"):
            return "glas"
        if mat_name in ("SM_Light_Front", "SM_Light_Front_pulse", "Body_emisive", "GLOW", "GLOW.001"):
            return "licht"
        if mat_name == "Body":
            return "karosserie"
        return "anbau"
    if cid == "amggt3evo":
        if "windows_glass" in s or "lights_glass" in s:
            return "glas"
        if mat_name == "MI_Mercedes_AMG_GT3_Evo_Lights":
            return "licht"
        if mat_name == "MI_Mercedes_AMG_GT3_Evo_Livery":
            return "karosserie"
        return "anbau"
    if cid == "corvettec8r":
        if mat_name == "GLASS":
            # Front headlight reflectors/lenses & rear taillight units vs cabin windows
            if name in ("Object_184", "Object_186", "Object_192", "Object_196", "Object_198"):
                return "licht"
            if name == "Object_174":  # windshield banner strip
                return "anbau"
            return "glas"
        if mat_name == "BODY":
            return "karosserie"
        return "anbau"
    return "anbau"


def _apply_full_decimation(cid, objs):
    for o in objs:
        n = len(o.data.polygons)
        nm = o.name.lower()
        mn = _material_name(o).lower()
        if n <= 1200:
            continue
        if cid == "ferrari499p":
            if nm == "object-08_body_0":
                _decimate_in_place(o, 0.34)  # 104k -> ~35k crisp body
            elif "rim" in mn:
                _decimate_in_place(o, 0.18)  # 16k -> ~2.9k crisp rim (also keeps auto_perf fast!)
            elif "sw_metal" in mn or "sw_switches" in mn or "sw_handles" in mn or "sw_plastic" in mn:
                _decimate_in_place(o, 0.08 if n > 10000 else 0.25)  # heavy cockpit wheel inside exterior mesh
            elif "body-lights" in mn:
                _decimate_in_place(o, 0.35)
            elif "bottom" in mn:
                _decimate_in_place(o, 0.35 if n > 8000 else 0.55)
            elif "main" in mn or "carbon" in mn:
                _decimate_in_place(o, 0.30 if n > 8000 else 0.50)
            elif n > 5000:
                _decimate_in_place(o, 0.45)
        elif cid == "amggt3evo":
            if "livery" in mn:
                _decimate_in_place(o, 0.65 if n > 12000 else 0.85)  # keep exterior body ultra crisp!
            elif "exterior_details" in mn:
                _decimate_in_place(o, 0.42 if n > 12000 else 0.60)
            elif "rim_inst" in mn:
                _decimate_in_place(o, 0.30)  # ~12k -> ~3.6k per rim chunk
            elif "interior_" in mn or "cockpit_" in mn or "engine_components" in mn or "suspension" in mn or "steering_wheel" in mn:
                _decimate_in_place(o, 0.14 if n > 15000 else 0.28)
            elif "caliper" in mn or "lights" in mn:
                _decimate_in_place(o, 0.38 if n > 6000 else 0.60)
            elif n > 6000:
                _decimate_in_place(o, 0.40)
        elif cid == "corvettec8r":
            if nm == "object_147":
                _decimate_in_place(o, 0.72)  # 36k -> ~26k ultra crisp body
            elif "wheelfront" in mn or "wheelrear" in mn:
                _decimate_in_place(o, 0.55 if n > 4000 else 0.85)
            elif "interior" in mn or "cockpit" in mn:
                _decimate_in_place(o, 0.35 if n > 5000 else 0.55)
            elif n > 5000:
                _decimate_in_place(o, 0.55)


def _measure_hood_and_lights(body_objs, fl_c, rl_c, lo, hi, fallback_haube, fallback_lights):
    y_front = fl_c.y - 0.10
    y_back = (fl_c.y + rl_c.y) * 0.5 + 0.15
    hood_z_max = 0.0
    hits = 0
    for o in body_objs:
        nm = o.name.lower()
        mn = _material_name(o).lower()
        if any(k in nm or k in mn for k in ("int_", "interior", "inside", "seat", "steer", "dash", "cage", "glass", "window", "cockpit")):
            continue
        me = o.data
        step = max(1, len(me.vertices) // 6000)
        M = o.matrix_world
        for vi in range(0, len(me.vertices), step):
            p = M @ me.vertices[vi].co
            if abs(p.x) < 0.28 and y_front <= p.y <= y_back and p.z > 0.30 and p.z < hi.z - 0.14:
                hood_z_max = max(hood_z_max, p.z)
                hits += 1
    if hits > 0 and hood_z_max > 0.40:
        vor_vf = round(-(fl_c.y * 0.42), 3)
        hoch_vf = round(min(hi.z + 0.08, hood_z_max + 0.20), 3)
        haube = {"vor": max(0.45, vor_vf), "hoch": max(0.86, hoch_vf)}
    else:
        haube = dict(fallback_haube)

    front_pts, rear_pts = [], []
    for o in body_objs:
        if o.get("_v2044_role", "") != "licht":
            continue
        _, _, c, _ = _obj_bbox_center_size(o)
        if c.y < fl_c.y - 0.15:
            front_pts.append(o)
        elif c.y > rl_c.y + 0.15:
            rear_pts.append(o)

    lichter = dict(fallback_lights)
    if front_pts:
        flo, fhi = base.mesh_world_bounds(front_pts)
        y_f = flo.y
        z_f = (flo.z + fhi.z) * 0.5
        x_f = max(0.55, min(hi.x - 0.12, max(abs(flo.x), abs(fhi.x)) - 0.12))
        lichter["front"] = [
            [round(x_f, 3), round(z_f, 3), round(-y_f - 0.03, 3), 0.14],
            [round(-x_f, 3), round(z_f, 3), round(-y_f - 0.03, 3), 0.14],
        ]
    if rear_pts:
        rlo, rhi = base.mesh_world_bounds(rear_pts)
        y_r = rhi.y
        z_r = (rlo.z + rhi.z) * 0.5
        x_r = max(0.50, min(hi.x - 0.14, max(abs(rlo.x), abs(rhi.x)) - 0.12))
        lichter["rueck"] = [
            [round(x_r, 3), round(z_r, 3), round(-y_r + 0.03, 3), 0.13],
            [round(-x_r, 3), round(z_r, 3), round(-y_r + 0.03, 3), 0.13],
        ]
        lichter["brems"] = [
            [round(x_r, 3), round(z_r, 3), round(-y_r + 0.03, 3), 0.15],
            [round(-x_r, 3), round(z_r, 3), round(-y_r + 0.03, 3), 0.15],
        ]
    return haube, lichter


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


def _export_native_wheel_cache(cid, keep, out_dir, cache_dir):
    """Saves high-detail native steering wheel meshes BEFORE exterior decimation for the VR cockpit builder."""
    os.makedirs(cache_dir, exist_ok=True)
    wheel_objs = []
    for o in keep:
        nm = o.name.lower()
        mn = _material_name(o).lower()
        if cid == "ferrari499p":
            if (nm.startswith("steer_hr_sub") or nm.startswith("sw_metal") or nm == "display_display_0"
                or nm.startswith("led_kers_") or nm.startswith("led_yellow_") or nm.startswith("led_blue_")
                or nm.startswith("tag_") or nm in ("frontcos_logo_cos_0", "uppercos_logo_cos_0")):
                wheel_objs.append(o)
        elif cid == "amggt3evo":
            if "steering_wheel" in mn:
                wheel_objs.append(o)
        elif cid == "corvettec8r":
            if o.name in ("Object_91", "Object_61", "Object_67", "Object_83", "Object_85"):
                wheel_objs.append(o)
    if not wheel_objs:
        return
    # Decimate super-dense switch sub-meshes gently for VR (~4k total wheel budget)
    tex_cache = {}
    parts_meta = []
    arrays = {}
    pts_all = []
    for idx, o in enumerate(wheel_objs):
        tmp = base._decimate_copy(o, 0.14 if len(o.data.polygons) > 12000 else (0.35 if len(o.data.polygons) > 3500 else 1.0))
        E, I = base._extract_mesh_triangles_app(tmp)
        bpy.data.objects.remove(tmp, do_unlink=True)
        if E is None or len(I) < 3:
            continue
        mat = o.data.materials[0] if o.data.materials else None
        tex_fn = base.export_material_texture(mat, out_dir, tex_cache)
        key_e = f"e_{idx}"
        key_i = f"i_{idx}"
        arrays[key_e] = E
        arrays[key_i] = I
        pts_all.append(E[:, :3])
        parts_meta.append({"name": f"INT_Wheel_{cid}_{idx}", "src": o.name, "tex": tex_fn, "e": key_e, "i": key_i, "tris": int(len(I) // 3)})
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


def _make_configs(work_dir):
    return {
        "ferrari499p": {
            "id": "ferrari499p",
            "name": "Ferrari 499P LMH (vecarz, WIP)",
            "quelle": "Downloads-Archiv (vecarz.com: Ferrari 499P Le Mans Hypercar)",
            "lizenz": "Quelle / Lizenz vor Veröffentlichung prüfen (siehe LIZENZ.txt)",
            "src": os.path.join(work_dir, "ferrari499p", "source", "499p.glb"),
            "rot_z_deg": 0.0,
            "target_len": 5.10,
            "mu": 1.48,
            "haube": {"vor": 0.72, "hoch": 0.96},
            "lichter": {
                "front": [[0.78, 0.39, 2.15, 0.14], [-0.78, 0.39, 2.15, 0.14]],
                "rueck": [[0.72, 0.52, -2.42, 0.13], [-0.72, 0.52, -2.42, 0.13]],
                "brems": [[0.72, 0.52, -2.42, 0.15], [-0.72, 0.52, -2.42, 0.15]],
            },
            "physik": {
                "masse": 1060.0, "gefedert": 965.0, "schwerpunktHoehe": 0.23,
                "a": 1.66, "b": 1.48, "massenVerteilung": 0.72,
                "lenkGrad": 38.0, "bremsVorn": 0.55,
                "cx": 0.52, "stirnflaeche": 1.78,
                "auftriebVorn": 0.64, "auftriebHinten": 0.76,
                "fluegelVorn": 0.42, "fluegelHinten": 0.78,
                "leerlauf": 1600.0, "begrenzer": 8500.0,
                "feder": LMH_FEDER,
            },
            "steckbrief": {
                "charakter": {
                    "de": "Le-Mans-Hypercar aus Maranello mit extremem Abtrieb, niedrigem Schwerpunkt und bissigem 120°-V6-Biturbo-Hybrid.",
                    "en": "Le Mans Hypercar from Maranello with massive downforce, ultra-low center of gravity and a sharp 120° twin-turbo V6 hybrid.",
                    "es": "Hipercoche de Le Mans de Maranello con enorme carga aerodinámica, centro de gravedad muy bajo y V6 biturbo híbrido a 120°.",
                },
                "motor": {
                    "de": "3,0 l V6 Biturbo Hybrid (ca. 680 PS)",
                    "en": "3.0 L Twin-Turbo V6 Hybrid (~680 hp)",
                    "es": "3,0 L V6 Biturbo Híbrido (~680 CV)",
                },
            },
        },
        "amggt3evo": {
            "id": "amggt3evo",
            "name": "Mercedes-AMG GT3 Evo 2020 (vecarz, WIP)",
            "quelle": "Downloads-Archiv (vecarz.com: 2020 Mercedes-AMG GT3 Evo)",
            "lizenz": "Quelle / Lizenz vor Veröffentlichung prüfen (siehe LIZENZ.txt)",
            "src": os.path.join(work_dir, "amggt3evo", "source", "2020_mercedes-amg_gt3_evo.glb"),
            "rot_z_deg": -90.0,
            "target_len": 4.746,
            "mu": 1.32,
            "haube": {"vor": 0.92, "hoch": 1.08},
            "lichter": {
                "front": [[0.76, 0.48, 2.02, 0.14], [-0.76, 0.48, 2.02, 0.14]],
                "rueck": [[0.70, 0.76, -2.18, 0.13], [-0.70, 0.76, -2.18, 0.13]],
                "brems": [[0.70, 0.76, -2.18, 0.15], [-0.70, 0.76, -2.18, 0.15]],
            },
            "physik": {
                "masse": 1285.0, "gefedert": 1185.0, "schwerpunktHoehe": 0.27,
                "a": 1.34, "b": 1.32, "massenVerteilung": 0.70,
                "lenkGrad": 42.0, "bremsVorn": 0.56,
                "cx": 0.47, "stirnflaeche": 1.98,
                "auftriebVorn": 0.45, "auftriebHinten": 0.53,
                "fluegelVorn": 0.28, "fluegelHinten": 0.55,
                "leerlauf": 1200.0, "begrenzer": 7400.0,
                "feder": GT3_FEDER,
            },
            "steckbrief": {
                "charakter": {
                    "de": "2020er GT3-Evo aus Affalterbach mit breiter Front, markantem Kühlergrill und tief grollendem 6,2-Liter-V8-Saugmotor.",
                    "en": "2020 Affalterbach GT3 Evo with wide splitter, signature Panamericana grille and thunderous 6.2-litre naturally aspirated V8.",
                    "es": "GT3 Evo 2020 de Affalterbach con frontal ancho, parrilla Panamericana y contundente V8 atmosférico de 6,2 litros.",
                },
                "motor": {
                    "de": "6,2 l V8 Sauger (ca. 550 PS)",
                    "en": "6.2 L V8 NA (~550 hp)",
                    "es": "6,2 L V8 atmosférico (~550 CV)",
                },
            },
        },
        "corvettec8r": {
            "id": "corvettec8r",
            "name": "Chevrolet Corvette C8.R GT3 TF Sport (vecarz, WIP)",
            "quelle": "Downloads-Archiv (vecarz.com: Chevrolet Corvette C8.R / Z06 GT3.R TF Sport)",
            "lizenz": "Quelle / Lizenz vor Veröffentlichung prüfen (siehe LIZENZ.txt)",
            "src": os.path.join(work_dir, "corvettec8r", "source", "corvette_c8r_gt3-tf_sport.glb"),
            "rot_z_deg": 0.0,
            "target_len": 4.63,
            "mu": 1.33,
            "haube": {"vor": 0.85, "hoch": 1.04},
            "lichter": {
                "front": [[0.72, 0.40, 1.96, 0.14], [-0.72, 0.40, 1.96, 0.14]],
                "rueck": [[0.68, 0.78, -2.14, 0.13], [-0.68, 0.78, -2.14, 0.13]],
                "brems": [[0.68, 0.78, -2.14, 0.15], [-0.68, 0.78, -2.14, 0.15]],
            },
            "physik": {
                "masse": 1270.0, "gefedert": 1170.0, "schwerpunktHoehe": 0.26,
                "a": 1.52, "b": 1.20, "massenVerteilung": 0.70,
                "lenkGrad": 42.0, "bremsVorn": 0.54,
                "cx": 0.46, "stirnflaeche": 1.94,
                "auftriebVorn": 0.46, "auftriebHinten": 0.54,
                "fluegelVorn": 0.30, "fluegelHinten": 0.56,
                "leerlauf": 1300.0, "begrenzer": 8600.0,
                "feder": GT3_FEDER,
            },
            "steckbrief": {
                "charakter": {
                    "de": "Mittelmotor-GT3 im TF-Sport-Langstreckentrimm mit aggressiver Aero und hochdrehendem 5,5-Liter-Flat-Plane-V8.",
                    "en": "Mid-engine GT3 in TF Sport endurance trim with sharp aero and a high-revving 5.5-litre flat-plane V8.",
                    "es": "GT3 de motor central con decoración TF Sport, aerodinámica afilada y un V8 plano de 5,5 litros de alto régimen.",
                },
                "motor": {
                    "de": "5,5 l Flat-Plane V8 (ca. 550 PS)",
                    "en": "5.5 L Flat-Plane V8 (~550 hp)",
                    "es": "5,5 L V8 cigüeñal plano (~550 CV)",
                },
            },
        },
    }


def process_car(cfg, proof_dir):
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

    # Filter unwanted meshes & assign roles
    keep = []
    for o in all_meshes:
        mn = _material_name(o)
        role = _classify_role(cid, o.name, mn)
        if role is None:
            o.hide_render = True
            o.hide_viewport = True
            continue
        _, _, _, sz = _obj_bbox_center_size(o)
        if sz.z < 0.02 and max(sz.x, sz.y) > 6.0:
            o.hide_render = True
            o.hide_viewport = True
            continue
        o["_v2044_role"] = role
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

    # Partition rotating wheels vs body (splitting merged multi-wheel meshes on AMG GT3 Evo!)
    wheel_groups = {"fl": [], "fr": [], "rl": [], "rr": []}
    body_objs = []
    render_objs = []

    if cid == "ferrari499p":
        for o in keep:
            mn = _material_name(o)
            if mn in ("EXT_Tyre", "RIMS", "Wheels"):
                _, _, c, _ = _obj_bbox_center_size(o)
                q = ("fl" if c.x > 0 else "fr") if c.y < 0 else ("rl" if c.x > 0 else "rr")
                wheel_groups[q].append(o)
            else:
                body_objs.append(o)
            render_objs.append(o)
    elif cid == "amggt3evo":
        for o in keep:
            mn = _material_name(o)
            if mn in ("MI_Mercedes_AMG_GT3_Evo_Tyre_Inst", "MI_Mercedes_AMG_GT3_Evo_Rim_Inst"):
                qmap = _split_mesh_by_quadrant(o)
                for q, lst in qmap.items():
                    for qo in lst:
                        qo["_v2044_role"] = "rad"
                        wheel_groups[q].append(qo)
                        render_objs.append(qo)
            else:
                body_objs.append(o)
                render_objs.append(o)
        bpy.context.view_layer.update()
    elif cid == "corvettec8r":
        rot_names = {
            "Object_27", "Object_14", "Object_12", "Object_10",  # FL tire + rim + nut + bolt
            "Object_30", "Object_25", "Object_23", "Object_21",  # RL
            "Object_44", "Object_41", "Object_39", "Object_37",  # FR
            "Object_58", "Object_55", "Object_53", "Object_51",  # RR
        }
        for o in keep:
            if o.name in rot_names:
                _, _, c, _ = _obj_bbox_center_size(o)
                q = ("fl" if c.x > 0 else "fr") if c.y < 0 else ("rl" if c.x > 0 else "rr")
                wheel_groups[q].append(o)
            else:
                body_objs.append(o)
            render_objs.append(o)

    print("  Wheel counts:", {k: len(v) for k, v in wheel_groups.items()}, flush=True)
    assert wheel_groups["fl"] and wheel_groups["rl"], f"Missing FL/RL wheels on {cid}"

    def wheel_spec(objs_w):
        wlo, whi = base.mesh_world_bounds(objs_w)
        ctr = (wlo + whi) * 0.5
        diam = max(whi.y - wlo.y, whi.z - wlo.z)
        wid = max(0.12, whi.x - wlo.x)
        return ctr, diam, wid

    fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
    rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
    assert fl_c.y < -0.5 and fl_c.x > 0.45, f"Orientation check failed for {cid}: FL={fl_c}"
    assert rl_c.y > 0.5 and rl_c.x > 0.45, f"Orientation check failed for {cid}: RL={rl_c}"

    # Check front vs rear tire ground height and gently level rake if needed
    fl_bot = fl_c.z - fl_d * 0.5
    rl_bot = rl_c.z - rl_d * 0.5
    if abs(fl_bot - rl_bot) > 0.015:
        wb = rl_c.y - fl_c.y
        pitch = math.asin(max(-0.08, min(0.08, (fl_bot - rl_bot) / max(1.0, wb))))
        piv = Vector((0.0, rl_c.y, rl_bot))
        R_lvl = Matrix.Translation(piv) @ Matrix.Rotation(pitch, 4, "X") @ Matrix.Translation(-piv)
        for o in render_objs:
            o.matrix_world = R_lvl @ o.matrix_world
        bpy.context.view_layer.update()
        fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
        rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
        print(f"  Leveled gentle rake {math.degrees(pitch):+.2f} deg -> fl_bot={fl_c.z - fl_d*0.5:.4f}, rl_bot={rl_c.z - rl_d*0.5:.4f}", flush=True)

    # Seat both axles cleanly at Z=0.0
    min_wbot = min(fl_c.z - fl_d * 0.5, rl_c.z - rl_d * 0.5)
    if abs(min_wbot) > 0.002:
        dz_w = Matrix.Translation((0.0, 0.0, -min_wbot))
        for o in render_objs:
            o.matrix_world = dz_w @ o.matrix_world
        bpy.context.view_layer.update()
        fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
        rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])

    # Cache high-detail native steering wheel BEFORE exterior decimation!
    wheel_cache_dir = os.path.join(proof_dir or os.path.join(REPO, "img", "autos", cid), "wheel_cache")
    _export_native_wheel_cache(cid, body_objs, out_dir, wheel_cache_dir)

    # Apply exterior-safe decimation
    _apply_full_decimation(cid, render_objs)
    bpy.context.view_layer.update()

    lo, hi = base.mesh_world_bounds(render_objs)
    print(f"  Bounds Z-up: lo={[round(x,3) for x in lo]} hi={[round(x,3) for x in hi]}", flush=True)
    print(f"  FL wheel ctr={[round(x,3) for x in fl_c]} D={fl_d:.3f} W={fl_w:.3f}", flush=True)
    print(f"  RL wheel ctr={[round(x,3) for x in rl_c]} D={rl_d:.3f} W={rl_w:.3f}", flush=True)

    tex_cache = {}
    full_parts = []
    perf_parts = []

    body_tris_total = sum(len(o.data.polygons) for o in body_objs)
    wheel_tris_export = sum(len(o.data.polygons) for o in (wheel_groups["fl"] + wheel_groups["rl"]))
    target_perf_body = max(12000, 27000 - min(wheel_tris_export, 8000))
    perf_ratio = min(0.75, max(0.08, float(target_perf_body) / max(1.0, body_tris_total)))
    print(f"  Full tris: body={body_tris_total}, wheel(L)={wheel_tris_export}, perf_ratio={perf_ratio:.3f}", flush=True)

    def get_tex(mat, role):
        mn = mat.name.lower() if mat else ""
        if cid == "amggt3evo" and mn == "worldgridmaterial":
            return _ensure_solid_tex(out_dir, "tx_mirror_chrome.webp", (195, 205, 218, 255))
        if cid == "ferrari499p" and mn == "seats_carbon":
            return _ensure_solid_tex(out_dir, "tx_seats_carbon.webp", (36, 38, 42, 255))
        if role == "glas":
            # Use crisp dark-tinted transparent glass for clean cockpit visibility & reflections
            if cid == "ferrari499p" and mn == "int_glass":
                return _ensure_tinted_glass_tex(out_dir, "tx_glas_tinted.webp", (18, 24, 34, 140))
            if cid == "amggt3evo" and ("windows_glass" in mn or "lights_glass" in mn):
                return _ensure_tinted_glass_tex(out_dir, "tx_glas_tinted.webp", (18, 24, 34, 145))
        fn = base.export_material_texture(mat, out_dir, tex_cache)
        if mat and mat.node_tree and fn not in tex_cache.get("__flipped__", set()):
            for nd in mat.node_tree.nodes:
                if nd.type == "MAPPING" and nd.inputs["Scale"].default_value[1] < 0.0:
                    fp = os.path.join(out_dir, fn)
                    ImageOps.flip(Image.open(fp)).save(fp, "WEBP", quality=88, method=6)
                    tex_cache.setdefault("__flipped__", set()).add(fn)
                    break
        return fn

    def append_obj_part(o, grp, role, tex_fn, extra_info, xform_extra=None):
        E, I = base._extract_mesh_triangles_app(o, xform_extra=xform_extra)
        if E is None or len(I) < 3:
            return
        info = {"name": o.name[:48], "rolle": role, "gruppe": grp, "tex": tex_fn}
        info.update(extra_info)
        full_parts.append((info, E, I))
        if role in ("glas", "licht") or len(o.data.polygons) < 350 or grp == "rad":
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
        role = o.get("_v2044_role", "anbau")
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

    v_achse = -fl_c.y
    h_achse = -rl_c.y
    laenge = float(hi.y - lo.y)
    breite = float(hi.x - lo.x)
    hoehe = float(hi.z - lo.z)
    radstand = float(v_achse - h_achse)

    haube_m, lichter = _measure_hood_and_lights(body_objs, fl_c, rl_c, lo, hi, cfg["haube"], cfg["lichter"])
    # Keep low racing hood camera from cfg (measured hood can hit low prototype windshields)
    haube = dict(cfg["haube"])
    if cid == "ferrari499p":
        # Ferrari 499P rear lightbar sits at Y=0.54 m (exclude upper sharkfin rain LEDs from rear tail pair)
        lichter["rueck"] = [[0.72, 0.54, -2.44, 0.13], [-0.72, 0.54, -2.44, 0.13]]
        lichter["brems"] = [[0.72, 0.54, -2.44, 0.15], [-0.72, 0.54, -2.44, 0.15]]
    print(f"  Using haube={haube} (measured={haube_m})  lichter.front={lichter['front'][0]}  rueck={lichter['rueck'][0]}", flush=True)

    phys = dict(cfg["physik"])
    phys["radstand"] = round(radstand, 4)
    phys["vorderachse"] = round(v_achse, 4)
    phys["hinterachse"] = round(h_achse, 4)
    phys["laenge"] = round(laenge, 4)
    phys["breite"] = round(breite, 4)
    phys["hoehe"] = round(hoehe, 4)
    phys["reifen"] = {
        "vorn": {"radius": round(fl_d * 0.5, 4), "breite": round(fl_w, 4), "spur": round(abs(fl_c.x) * 2.0, 4), "bodenfreiheit": BODEN, "mu": cfg["mu"]},
        "hinten": {"radius": round(rl_d * 0.5, 4), "breite": round(rl_w, 4), "spur": round(abs(rl_c.x) * 2.0, 4), "bodenfreiheit": BODEN, "mu": cfg["mu"]},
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
            f"Konvertiert mit tools/import_downloads_v2044.py\n"
        )

    print(f"  EXPORTED {cid}: full={nv}v/{nt}t/{np_cnt}p | perf={pv}v/{pt}t/{pp_cnt}p | radstand={radstand:.3f}m", flush=True)

    # Replace all real-world brand names/logos with fictional racing equivalents in exported textures
    # AND reload those exact debranded textures onto Blender materials before Cycles studio rendering!
    debrand_v2044_liveries.debrand_car(cid, out_dir)
    mat_to_fn = {}
    for o in render_objs:
        if o.data.materials and o.data.materials[0]:
            m = o.data.materials[0]
            role = o.get("_v2044_role", "anbau")
            mat_to_fn[m.name] = get_tex(m, role)
    loaded_deb = {}
    for m in bpy.data.materials:
        fn = mat_to_fn.get(m.name)
        if not fn or not m.node_tree:
            continue
        fp = os.path.join(out_dir, fn)
        if not os.path.isfile(fp):
            continue
        # Only swap Base Color image node when texture is a debranded livery/glass/tyre/rim/caliper/grille
        if fp not in loaded_deb:
            img_b = bpy.data.images.load(fp, check_existing=False)
            loaded_deb[fp] = img_b
        bsdf = next((nd for nd in m.node_tree.nodes if nd.type == "BSDF_PRINCIPLED"), None)
        if bsdf and bsdf.inputs["Base Color"].is_linked:
            src_nd = bsdf.inputs["Base Color"].links[0].from_node
            if src_nd.type == "TEX_IMAGE":
                src_nd.image = loaded_deb[fp]
                try:
                    src_nd.image.colorspace_settings.name = "sRGB"
                except Exception:
                    pass

    # Polish Cycles materials for authentic studio preview (clearcoat paint, glossy glass, satin rubber)
    for o in render_objs:
        role = o.get("_v2044_role", "anbau")
        for m in o.data.materials:
            if not m or not m.node_tree:
                continue
            for n in m.node_tree.nodes:
                if n.type != "BSDF_PRINCIPLED":
                    continue
                if role == "glas":
                    n.inputs["Base Color"].default_value = (0.04, 0.06, 0.09, 1.0)
                    n.inputs["Metallic"].default_value = 0.0
                    n.inputs["Roughness"].default_value = 0.05
                    if "Alpha" in n.inputs and not n.inputs["Alpha"].is_linked:
                        n.inputs["Alpha"].default_value = 0.42
                elif role == "karosserie":
                    if not n.inputs["Roughness"].is_linked:
                        n.inputs["Roughness"].default_value = min(0.24, max(0.08, n.inputs["Roughness"].default_value))
                    if "Coat Weight" in n.inputs:
                        n.inputs["Coat Weight"].default_value = 0.85
                        n.inputs["Coat Roughness"].default_value = 0.04
                elif cid == "ferrari499p" and m.name == "seats_carbon":
                    n.inputs["Base Color"].default_value = (0.04, 0.04, 0.045, 1.0)
                    n.inputs["Roughness"].default_value = 0.55

    proof_p = os.path.join(proof_dir, f"auto_{cid}_proof.png") if proof_dir else ""
    base.render_car_studio(render_objs, out_dir, proof_p, lo, hi, flip_y=False)

    # Enforce vorschau.webp <= 40 KB (re-encode at slightly lower quality only if > 40 KB)
    vp = os.path.join(out_dir, "vorschau.webp")
    if os.path.isfile(vp) and os.path.getsize(vp) > 40000:
        im = Image.open(vp)
        for q in (82, 76, 70, 64):
            im.save(vp, "WEBP", quality=q, method=6)
            if os.path.getsize(vp) <= 39500:
                break
        print(f"  Tuned vorschau.webp size -> {os.path.getsize(vp)} B", flush=True)


def main():
    args = parse_args()
    cfgs = _make_configs(args.work)
    keys = [k.strip() for k in args.only.split(",") if k.strip()]
    for k in keys:
        if k not in cfgs:
            raise SystemExit(f"Unknown car key: {k}")
        process_car(cfgs[k], args.proof_dir)
    print("IMPORT_V2044_DONE", flush=True)


if __name__ == "__main__":
    main()
