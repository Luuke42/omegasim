#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Imports BMW M4 GT3 Prototype, Ferrari 296 GT3, and 2010 Chevrolet Corvette C6.R
from unpacked Downloads archives into OmegaSim's img/autos/<id>/ format.

Features:
- Reuses OmegaSim's import_downloads_autos helpers (coordinate map, shadow.png,
  Cycles studio vorschau.webp, 2x2 proof sheet) and bin_kompakt (k16 auto_perf).
- Exact wheel-basis de-yaw & leveling for rotated models (Ferrari 296 GT3).
- Exterior-safe per-object decimation (BMW M4 GT3 2.56M -> ~95k full / ~30k perf).
- Clean tinted glass textures for untextured window materials.
- Measured haube camera and headlight/taillight positions from actual bounds.
- Textures capped to <=1024 px WebP.

Run via Blender 5.3:
  blender.exe --background --python tools/import_downloads_gt3.py -- \
    --work C:\\Users\\roese\\AppData\\Local\\Temp\\om_dl_gt3 \
    --proof-dir <scratch_dir> [--only bmwm4gt3,ferrari296gt3,corvettec6r]
"""
import argparse
import json
import math
import os
import re
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image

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


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", default=r"C:\Users\roese\AppData\Local\Temp\om_dl_gt3")
    ap.add_argument("--proof-dir", default="")
    ap.add_argument("--only", default="bmwm4gt3,ferrari296gt3,corvettec6r")
    return ap.parse_args(argv)


def _ensure_tinted_glass_tex(out_dir, fname="tx_glas_tinted.webp", rgba=(20, 26, 36, 170)):
    p = os.path.join(out_dir, fname)
    if not os.path.isfile(p):
        Image.new("RGBA", (64, 64), rgba).save(p, "WEBP", quality=88)
    return fname


def _material_name(obj):
    if obj.data.materials and obj.data.materials[0]:
        return obj.data.materials[0].name
    return ""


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


def _classify_gt3_role(cid, name, mat_name):
    s = (name + " " + mat_name).lower()
    if any(k in s for k in ("rim_blur", "blur", "worldgrid", "ground_ao", "shadow_plane", "internal_ground")):
        return None
    if cid == "bmwm4gt3":
        if "taillight" in s and "cover" not in s:
            return "licht"
        if "reverselight" in s:
            return "licht"
        if ("headlights" in s or "foglight" in s) and "glass" not in s and "cover" not in s and "mirror" not in s and "socket" not in s:
            return "licht"
        if mat_name.upper() == "GLASS" or "window" in s or "windshield" in s or "lightglass" in s or "cover" in s:
            if "surround" in s or "mount" in s or "vent" in s or "black" in s or "socket" in s or "mirror" in s:
                return "anbau"
            return "glas"
        if "body-" in s:
            if any(k in s for k in ("exhaust", "grill", "latch", "clamp", "hoodpin", "jack", "handle", "mirror", "black")):
                return "anbau"
            return "karosserie"
        return "anbau"
    if cid == "ferrari296gt3":
        # Hide spinning-rim blur discs (mat_36: Object_8..22) and wheel-well flat quads (mat_57: Object_38/40/160..166)
        if name in (
            "Object_8", "Object_10", "Object_12", "Object_14",
            "Object_16", "Object_18", "Object_20", "Object_22",
            "Object_38", "Object_40", "Object_160", "Object_162", "Object_164", "Object_166",
        ):
            return None
        if "window" in mat_name.lower():
            return "glas"
        if "light_cool_white" in mat_name.lower():
            return "licht"
        if any(k in mat_name.lower() for k in ("mat_220", "mat_217", "mat_218", "mat_219", "mat_236", "mat_37")):
            return "karosserie"
        return "anbau"
    if cid == "corvettec6r":
        if "mm_windows" in s:
            return "glas"
        if "mm_lights" in s:
            return "licht"
        if "mm_ext" in s:
            if "exhaust" in s or "interior" in s:
                return "anbau"
            return "karosserie"
        return "anbau"
    return base._classify_role(name, mat_name)


def _split_multi_material_objects(objs):
    """Ensures every object has at most one material slot."""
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


def _align_ferrari296_by_tires(objs):
    """Computes exact orthonormal basis from Object_50 (FL), Object_48 (FR),
    Object_60 (RL), Object_58 (RR) and aligns to Blender Z-up (nose -Y, left +X, up +Z)."""
    by_name = {o.name: o for o in objs}
    for req in ("Object_48", "Object_50", "Object_58", "Object_60"):
        if req not in by_name:
            raise RuntimeError(f"Missing expected Ferrari 296 GT3 tire mesh: {req}")
    p_fl = _obj_bbox_center_size(by_name["Object_50"])[2]
    p_fr = _obj_bbox_center_size(by_name["Object_48"])[2]
    p_rl = _obj_bbox_center_size(by_name["Object_60"])[2]
    p_rr = _obj_bbox_center_size(by_name["Object_58"])[2]

    fwd = ((p_fl + p_fr) * 0.5 - (p_rl + p_rr) * 0.5).normalized()
    left = ((p_fl - p_fr) + (p_rl - p_rr)).normalized()
    # Target: left -> +X, fwd -> -Y, up -> +Z (check handedness!)
    up = left.cross(-fwd).normalized()
    # Re-orthogonalize left cleanly: left = (-fwd) x up? Check: (+X) = (-Y) x (+Z) -> (-fwd) x up?
    # Wait: nose = -Y, left = +X, up = +Z => (+X) x (-Y) = (1,0,0) x (0,-1,0) = (0,0,-1) = -Z!
    # Therefore up = fwd x left = (0,-1,0) x (1,0,0) = (0,0,+1) = +Z!
    up = fwd.cross(left).normalized()
    if up.z < 0:
        # Swap sanity check
        up = -up
    left = up.cross(fwd).normalized()
    # Wait: check (0,0,1) x (0,-1,0) = (+1,0,0) = +X! YES!
    # Rotation matrix mapping world vector v -> (left.dot(v), (-fwd).dot(v), up.dot(v))
    R = Matrix((
        (left.x, left.y, left.z, 0.0),
        (-fwd.x, -fwd.y, -fwd.z, 0.0),
        (up.x, up.y, up.z, 0.0),
        (0.0, 0.0, 0.0, 1.0),
    ))
    print(f"  Ferrari 296 GT3 tire-basis det={R.to_3x3().determinant():.6f} up_src={[round(x,3) for x in up]}")
    return R


def _measure_hood_and_lights(body_objs, fl_c, rl_c, lo, hi, fallback_haube, fallback_lights):
    # Sample body vertices near centerline (|x| < 0.28) between front axle and mid-car
    # Blender coords: nose = -Y, left = +X, up = +Z -> app (x, y, z) = (bx, bz, -by)
    y_front = fl_c.y - 0.10
    y_back = (fl_c.y + rl_c.y) * 0.5 + 0.15
    hood_z_max = 0.0
    hits = 0
    for o in body_objs:
        nm = o.name.lower()
        mn = _material_name(o).lower()
        if any(k in nm or k in mn for k in ("int_", "interior", "inside", "seat", "steer", "dash", "cage", "glass", "window")):
            continue
        me = o.data
        step = max(1, len(me.vertices) // 6000)
        M = o.matrix_world
        for vi in range(0, len(me.vertices), step):
            p = M @ me.vertices[vi].co
            if abs(p.x) < 0.28 and y_front <= p.y <= y_back and p.z > 0.35 and p.z < hi.z - 0.15:
                hood_z_max = max(hood_z_max, p.z)
                hits += 1
    if hits > 0 and hood_z_max > 0.45:
        vor_vf = round(-(fl_c.y * 0.42), 3)
        hoch_vf = round(min(hi.z + 0.08, hood_z_max + 0.20), 3)
        haube = {"vor": max(0.45, vor_vf), "hoch": max(0.92, hoch_vf)}
    else:
        haube = dict(fallback_haube)

    # Lights: derive from actual front/rear light geometry bounds if clean, else fallback
    front_pts = []
    rear_pts = []
    for o in body_objs:
        role = o.get("_gt3_role", "")
        if role != "licht":
            continue
        _, _, c, _ = _obj_bbox_center_size(o)
        if c.y < fl_c.y - 0.15:
            front_pts.append(c)
        elif c.y > rl_c.y + 0.15:
            rear_pts.append(c)

    lichter = dict(fallback_lights)
    if front_pts:
        y_f = min(p.y for p in front_pts)
        z_f = sum(p.z for p in front_pts) / len(front_pts)
        x_f = max(0.55, min(hi.x - 0.14, max(abs(p.x) for p in front_pts)))
        lichter["front"] = [
            [round(x_f, 3), round(z_f, 3), round(-y_f - 0.04, 3), 0.14],
            [round(-x_f, 3), round(z_f, 3), round(-y_f - 0.04, 3), 0.14],
        ]
    if rear_pts:
        y_r = max(p.y for p in rear_pts)
        z_r = sum(p.z for p in rear_pts) / len(rear_pts)
        x_r = max(0.50, min(hi.x - 0.16, max(abs(p.x) for p in rear_pts)))
        lichter["rueck"] = [
            [round(x_r, 3), round(z_r, 3), round(-y_r + 0.04, 3), 0.13],
            [round(-x_r, 3), round(z_r, 3), round(-y_r + 0.04, 3), 0.13],
        ]
        lichter["brems"] = [
            [round(x_r, 3), round(z_r, 3), round(-y_r + 0.04, 3), 0.15],
            [round(-x_r, 3), round(z_r, 3), round(-y_r + 0.04, 3), 0.15],
        ]
    return haube, lichter


def _apply_bmw_full_decimation(objs):
    """Reduces BMW M4 GT3 from 2.56M tris -> ~95k-115k crisp tris while keeping body silhouette smooth."""
    for o in objs:
        n = len(o.data.polygons)
        nm = o.name.lower()
        if n <= 800:
            continue
        if nm == "body-body_n3d":
            _decimate_in_place(o, 0.085)  # 413k -> ~35k
        elif "wheel_" in nm and nm.endswith("_wheel_n3d"):
            _decimate_in_place(o, 0.045)  # 134k -> ~6k (only LF & LR get exported)
        elif "wheel_" in nm and ("caliper" in nm or "wheelnut" in nm or "hub" in nm):
            _decimate_in_place(o, 0.08)
        elif nm.startswith("inside-") or nm.startswith("interior-"):
            _decimate_in_place(o, 0.05 if n > 12000 else 0.14)
        elif "floor-floor" in nm:
            _decimate_in_place(o, 0.08)
        elif "glass-" in nm:
            _decimate_in_place(o, 0.12 if n > 10000 else 0.25)
        elif nm.startswith("body-"):
            _decimate_in_place(o, 0.12 if n > 15000 else 0.22)
        else:
            _decimate_in_place(o, 0.12)


def _apply_f296_full_decimation(objs):
    """Reduces Ferrari 296 GT3 from 411k tris -> ~115k-140k crisp tris."""
    for o in objs:
        n = len(o.data.polygons)
        nm = o.name.lower()
        mn = _material_name(o).lower()
        if n <= 3000:
            continue
        if nm in ("object_48", "object_50", "object_58", "object_60"):
            _decimate_in_place(o, 0.25)  # 9k tire -> ~2.2k
        elif nm in ("object_122", "object_124", "object_126", "object_128"):
            _decimate_in_place(o, 0.35)  # 4.7k rim -> ~1.6k
        elif nm == "object_80":
            _decimate_in_place(o, 0.42)  # 56k main body -> ~23k
        elif "mat_224" in mn or "plastic_grey" in mn or "mat_227" in mn or "mat_225" in mn or "mat_211" in mn:
            _decimate_in_place(o, 0.16)  # dense interior/engine meshes
        elif n > 12000:
            _decimate_in_place(o, 0.30)
        elif n > 5000:
            _decimate_in_place(o, 0.42)


def _wheel_match_f296(objs, w_centers):
    """Assigns Ferrari 296 GT3 rotating tire/rim meshes cleanly by exact name/center."""
    # Confirmed from GLB diagnostic (after tire-basis alignment: 50=FL, 48=FR, 60=RL, 58=RR)
    exact_map = {
        "Object_50": "fl", "Object_126": "fl",
        "Object_48": "fr", "Object_128": "fr",
        "Object_60": "rl", "Object_122": "rl",
        "Object_58": "rr", "Object_124": "rr",
    }
    groups = {"fl": [], "fr": [], "rl": [], "rr": []}
    body = []
    for o in objs:
        side = exact_map.get(o.name)
        if side in groups:
            groups[side].append(o)
        else:
            body.append(o)
    return groups, body


def _make_configs(work_dir):
    return {
        "bmwm4gt3": {
            "id": "bmwm4gt3",
            "name": "BMW M4 GT3 (WIP)",
            "quelle": "Downloads-Archiv (BMW M4 GT3 Prototype, Adobe Substance 3D Stager)",
            "lizenz": "Quelle / Lizenz vor Veröffentlichung prüfen (siehe LIZENZ.txt)",
            "src": os.path.join(work_dir, "bmwm4", "BMWM4GT3.gltf"),
            "target_len": 5.02,
            "mu": 1.32,
            "haube": {"vor": 0.90, "hoch": 1.15},
            "lichter": {
                "front": [[0.76, 0.62, 2.08, 0.14], [-0.76, 0.62, 2.08, 0.14]],
                "rueck": [[0.68, 0.72, -2.28, 0.13], [-0.68, 0.72, -2.28, 0.13]],
                "brems": [[0.68, 0.72, -2.28, 0.15], [-0.68, 0.72, -2.28, 0.15]],
            },
            "physik": {
                "masse": 1265.0, "gefedert": 1165.0, "schwerpunktHoehe": 0.27,
                "a": 1.47, "b": 1.45, "massenVerteilung": 0.70,
                "lenkGrad": 42.0, "bremsVorn": 0.56,
                "cx": 0.48, "stirnflaeche": 2.02,
                "auftriebVorn": 0.44, "auftriebHinten": 0.52,
                "fluegelVorn": 0.28, "fluegelHinten": 0.54,
                "leerlauf": 1300.0, "begrenzer": 7200.0,
                "feder": GT3_FEDER,
            },
            "steckbrief": {
                "charakter": {
                    "de": "Moderner GT3-Rennwagen mit langer Motorhaube, breiten Radhäusern und kraftvollem Reihensechszylinder-Biturbo.",
                    "en": "Modern GT3 race car with a long hood, wide fenders and a punchy twin-turbo inline-six.",
                    "es": "Coche GT3 moderno de capó largo, aletas anchas y motor de seis cilindros en línea biturbo.",
                },
                "motor": {
                    "de": "3,0 l R6 Biturbo (ca. 590 PS)",
                    "en": "3.0 L Twin-Turbo I6 (~590 hp)",
                    "es": "3,0 L L6 Biturbo (~590 CV)",
                },
            },
        },
        "ferrari296gt3": {
            "id": "ferrari296gt3",
            "name": "Ferrari 296 GT3 (MattDoesBlender, WIP)",
            "quelle": "Sketchfab: Ferrari 296 GT3 von MattDoesBlender (https://sketchfab.com/3d-models/ferrari-296-gt3-e6760847bb2d4b579d43cf916f348526)",
            "lizenz": "CC BY 4.0 (MattDoesBlender, Sketchfab), siehe LIZENZ.txt",
            "src": os.path.join(work_dir, "f296", "ferrari_296_gt3.glb"),
            "target_len": 4.565,
            "mu": 1.32,
            "haube": {"vor": 0.90, "hoch": 1.08},
            "lichter": {
                "front": [[0.72, 0.58, 1.92, 0.14], [-0.72, 0.58, 1.92, 0.14]],
                "rueck": [[0.64, 0.68, -2.06, 0.13], [-0.64, 0.68, -2.06, 0.13]],
                "brems": [[0.64, 0.68, -2.06, 0.15], [-0.64, 0.68, -2.06, 0.15]],
            },
            "physik": {
                "masse": 1250.0, "gefedert": 1150.0, "schwerpunktHoehe": 0.26,
                "a": 1.50, "b": 1.16, "massenVerteilung": 0.70,
                "lenkGrad": 42.0, "bremsVorn": 0.54,
                "cx": 0.46, "stirnflaeche": 1.92,
                "auftriebVorn": 0.46, "auftriebHinten": 0.54,
                "fluegelVorn": 0.30, "fluegelHinten": 0.56,
                "leerlauf": 1400.0, "begrenzer": 8000.0,
                "feder": GT3_FEDER,
            },
            "steckbrief": {
                "charakter": {
                    "de": "Agiler Mittelmotor-GT3 aus Maranello mit scharfer Aero und drehfreudigem 120°-V6-Biturbo.",
                    "en": "Agile mid-engine GT3 with sharp aerodynamics and a revvy 120° twin-turbo V6.",
                    "es": "Ágil GT3 de motor central con aerodinámica afilada y un V6 biturbo a 120° de alto régimen.",
                },
                "motor": {
                    "de": "3,0 l V6 Biturbo (ca. 600 PS)",
                    "en": "3.0 L Twin-Turbo V6 (~600 hp)",
                    "es": "3,0 L V6 Biturbo (~600 CV)",
                },
            },
        },
        "corvettec6r": {
            "id": "corvettec6r",
            "name": "Chevrolet Corvette C6.R (2010, WIP)",
            "quelle": "Downloads-Archiv (2010 Chevrolet Corvette C6.R)",
            "lizenz": "Quelle / Lizenz vor Veröffentlichung prüfen (siehe LIZENZ.txt)",
            "src": os.path.join(work_dir, "c6r", "corvette_c6r.glb"),
            "target_len": 4.51,
            "mu": 1.30,
            "haube": {"vor": 0.90, "hoch": 1.06},
            "lichter": {
                "front": [[0.67, 0.62, 1.85, 0.14], [-0.67, 0.62, 1.85, 0.14]],
                "rueck": [[0.57, 0.77, -2.18, 0.13], [-0.57, 0.77, -2.18, 0.13]],
                "brems": [[0.57, 0.77, -2.18, 0.15], [-0.57, 0.77, -2.18, 0.15]],
            },
            "physik": {
                "masse": 1245.0, "gefedert": 1145.0, "schwerpunktHoehe": 0.27,
                "a": 1.36, "b": 1.33, "massenVerteilung": 0.70,
                "lenkGrad": 42.0, "bremsVorn": 0.56,
                "cx": 0.45, "stirnflaeche": 1.94,
                "auftriebVorn": 0.42, "auftriebHinten": 0.50,
                "fluegelVorn": 0.26, "fluegelHinten": 0.50,
                "leerlauf": 1100.0, "begrenzer": 7200.0,
                "feder": GT3_FEDER,
            },
            "steckbrief": {
                "charakter": {
                    "de": "Klassischer GT1/GT2-Langstreckenrenner von 2010 mit langer Haube, niedrigem Schwerpunkt und sattem US-V8-Klang.",
                    "en": "Classic 2010 endurance racer with a long hood, low center of gravity and thunderous V8 sound.",
                    "es": "Clásico coche de resistencia de 2010 con capó largo, centro de gravedad bajo y contundente motor V8.",
                },
                "motor": {
                    "de": "5,5 / 7,0 l V8 Sauger (ca. 590 PS)",
                    "en": "5.5 / 7.0 L V8 NA (~590 hp)",
                    "es": "5,5 / 7,0 L V8 atmosférico (~590 CV)",
                },
            },
        },
    }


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
    print(f"  PACKED auto_perf.bin k16: {alt/1e6:.2f} MB -> {len(raw_k)/1e6:.2f} MB")


def process_gt3(cfg, proof_dir):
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

    # Clear parents while preserving world transforms
    for o in all_meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    bpy.context.view_layer.update()

    # Filter stray ground shadow planes
    keep = []
    for o in all_meshes:
        mn = _material_name(o)
        role = _classify_gt3_role(cid, o.name, mn)
        if role is None:
            o.hide_render = True
            continue
        _, _, _, sz = _obj_bbox_center_size(o)
        if sz.z < 0.02 and max(sz.x, sz.y) > 6.0:
            o.hide_render = True
            continue
        o["_gt3_role"] = role
        keep.append(o)

    # Apply orientation normalization before scaling & centering
    if cid == "bmwm4gt3":
        # Nose +X, left +Y, up +Z -> rotate -90 deg around Z -> nose -Y, left +X, up +Z
        rot_m = Matrix.Rotation(-math.pi * 0.5, 4, "Z")
    elif cid == "ferrari296gt3":
        rot_m = _align_ferrari296_by_tires(keep)
    else:
        # Corvette C6.R: nose already -Y, left +X, up +Z
        rot_m = Matrix.Identity(4)

    # Bake rot_m @ matrix_world directly into vertices when any object has det<0 (e.g. Ferrari 296 GT3)
    # so AABBs are axis-aligned and inverted custom split normals are cleanly cleared!
    neg_fixed = 0
    for o in keep:
        if o.matrix_world.to_3x3().determinant() < 0.0:
            mw = rot_m @ o.matrix_world
            o.data = o.data.copy()
            o.data.transform(mw)
            o.matrix_world = Matrix.Identity(4)
            # Clear inverted Sketchfab custom split normals (dot(poly, loop) == -0.966)
            bpy.ops.object.select_all(action="DESELECT")
            o.select_set(True)
            bpy.context.view_layer.objects.active = o
            try:
                bpy.ops.mesh.customdata_custom_splitnormals_clear()
            except Exception:
                pass
            o.data.polygons.foreach_set("use_smooth", [True] * len(o.data.polygons))
            o.data.update()
            neg_fixed += 1
        else:
            o.matrix_world = rot_m @ o.matrix_world
    if neg_fixed:
        print(f"  Aligned, baked & cleared inverted custom normals on {neg_fixed} det<0 object(s)", flush=True)
        # Double-check winding orientation on the largest body mesh via outward dot product
        biggest = max(keep, key=lambda x: len(x.data.polygons))
        me_b = biggest.data
        ctr = sum((me_b.vertices[i].co for i in range(0, len(me_b.vertices), max(1, len(me_b.vertices) // 200))), Vector()) / max(1, len(range(0, len(me_b.vertices), max(1, len(me_b.vertices) // 200))))
        step = max(1, len(me_b.polygons) // 400)
        pos_hits = sum(1 for i in range(0, len(me_b.polygons), step) if me_b.polygons[i].normal.dot(me_b.polygons[i].center - ctr) > 0)
        tot_hits = len(range(0, len(me_b.polygons), step))
        pct = 100.0 * pos_hits / max(1, tot_hits)
        print(f"  Outward normal check on {biggest.name}: {pct:.1f}% positive", flush=True)
        if pct < 50.0:
            for o in keep:
                o.data.flip_normals()
                o.data.update()
            print("  Flipped face winding on all objects to point outward!", flush=True)
    bpy.context.view_layer.update()

    lo0, hi0 = base.mesh_world_bounds(keep)
    len_raw = hi0.y - lo0.y
    scale_f = cfg["target_len"] / max(0.001, len_raw)
    center_xy = Vector(((lo0.x + hi0.x) * 0.5, (lo0.y + hi0.y) * 0.5, lo0.z))
    norm_m = Matrix.Diagonal((scale_f, scale_f, scale_f, 1.0)) @ Matrix.Translation(-center_xy)

    for o in keep:
        o.matrix_world = norm_m @ o.matrix_world
    bpy.context.view_layer.update()

    # Apply decimation to heavy GLTFs before wheel measuring & baking (fast & clean)
    if cid == "bmwm4gt3":
        _apply_bmw_full_decimation(keep)
    elif cid == "ferrari296gt3":
        _apply_f296_full_decimation(keep)
    bpy.context.view_layer.update()

    # Partition rotating wheels vs body
    if cid == "bmwm4gt3":
        wheel_groups = {"fl": [], "fr": [], "rl": [], "rr": []}
        body_objs = []
        for o in keep:
            nm = o.name.lower()
            is_excl = any(k in nm for k in ("caliper", "hub", "brakedisc", "disc"))
            if not is_excl and (nm.startswith("tire_lf") or nm.startswith("wheel_lf")):
                wheel_groups["fl"].append(o)
            elif not is_excl and (nm.startswith("tire_rf") or nm.startswith("wheel_rf")):
                wheel_groups["fr"].append(o)
            elif not is_excl and (nm.startswith("tire_lr") or nm.startswith("wheel_lr")):
                wheel_groups["rl"].append(o)
            elif not is_excl and (nm.startswith("tire_rr") or nm.startswith("wheel_rr")):
                wheel_groups["rr"].append(o)
            else:
                body_objs.append(o)
    elif cid == "ferrari296gt3":
        wheel_groups, body_objs = _wheel_match_f296(keep, None)
    else:  # corvettec6r
        wheel_groups = {"fl": [], "fr": [], "rl": [], "rr": []}
        body_objs = []
        for o in keep:
            nm = o.name.lower()
            mn = _material_name(o).lower()
            is_rot_mat = ("mm_wheel" in mn or "mm_tyre" in mn)
            if is_rot_mat and "lod_a_wheel_mm_wheel" in nm:
                _, _, c, _ = _obj_bbox_center_size(o)
                if c.y < 0 and c.x > 0:
                    wheel_groups["fl"].append(o)
                elif c.y < 0 and c.x < 0:
                    wheel_groups["fr"].append(o)
                elif c.y > 0 and c.x > 0:
                    wheel_groups["rl"].append(o)
                else:
                    wheel_groups["rr"].append(o)
            else:
                body_objs.append(o)

    print("  Wheel counts:", {k: len(v) for k, v in wheel_groups.items()})
    assert wheel_groups["fl"] and wheel_groups["rl"], f"Missing FL/RL wheels on {cid}"

    def wheel_spec(objs_w):
        wlo, whi = base.mesh_world_bounds(objs_w)
        ctr = (wlo + whi) * 0.5
        diam = max(whi.y - wlo.y, whi.z - wlo.z)
        wid = max(0.10, whi.x - wlo.x)
        return ctr, diam, wid

    fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
    rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
    assert fl_c.y < -0.5 and fl_c.x > 0.45, f"Orientation check failed for {cid}: FL={fl_c}"
    assert rl_c.y > 0.5 and rl_c.x > 0.45, f"Orientation check failed for {cid}: RL={rl_c}"

    # Re-seat tires cleanly at Z=0.0
    min_wbot = min(fl_c.z - fl_d * 0.5, rl_c.z - rl_d * 0.5)
    if abs(min_wbot) > 0.005:
        dz_w = Matrix.Translation((0.0, 0.0, -min_wbot))
        for o in keep:
            o.matrix_world = dz_w @ o.matrix_world
        bpy.context.view_layer.update()
        fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
        rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
    lo, hi = base.mesh_world_bounds(keep)
    print(f"  Bounds Z-up: lo={[round(x,3) for x in lo]} hi={[round(x,3) for x in hi]}")
    print(f"  FL wheel ctr={[round(x,3) for x in fl_c]} D={fl_d:.3f} W={fl_w:.3f} objs={[o.name for o in wheel_groups['fl']]}")
    print(f"  RL wheel ctr={[round(x,3) for x in rl_c]} D={rl_d:.3f} W={rl_w:.3f} objs={[o.name for o in wheel_groups['rl']]}")

    # Export textures & pack auto.bin + auto_perf.bin
    tex_cache = {}
    full_parts = []
    perf_parts = []

    body_tris_total = sum(len(o.data.polygons) for o in body_objs)
    wheel_tris_export = sum(len(o.data.polygons) for o in (wheel_groups["fl"] + wheel_groups["rl"]))
    target_perf_body = max(12000, 29000 - min(wheel_tris_export, 9000))
    perf_ratio = min(0.82, max(0.08, float(target_perf_body) / max(1.0, body_tris_total)))
    print(f"  Full tris approx: body={body_tris_total}, wheel(L)={wheel_tris_export}, perf_ratio={perf_ratio:.3f}")

    def get_tex(mat, role):
        mn = mat.name.lower() if mat else ""
        if cid == "corvettec6r" and "mm_windows" in mn:
            return _ensure_tinted_glass_tex(out_dir, "tx_c6r_glas.webp", (18, 24, 34, 175))
        if cid == "ferrari296gt3" and "window" in mn:
            return _ensure_tinted_glass_tex(out_dir, "tx_f296_glas.webp", (18, 24, 34, 155))
        fn = base.export_material_texture(mat, out_dir, tex_cache)
        # Apply KHR_texture_transform scale.y == -1 directly to texture file so WebGL matches Blender
        if mat and mat.use_nodes and mat.node_tree and fn not in tex_cache.get("__flipped__", set()):
            for nd in mat.node_tree.nodes:
                if nd.type == "MAPPING" and nd.inputs["Scale"].default_value[1] < 0.0:
                    fp = os.path.join(out_dir, fn)
                    from PIL import ImageOps
                    ImageOps.flip(Image.open(fp)).save(fp, "WEBP", quality=88, method=6)
                    tex_cache.setdefault("__flipped__", set()).add(fn)
                    print(f"  Applied vertical flip to {fn} for Mapping scale.y < 0", flush=True)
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
        role = o.get("_gt3_role", "anbau")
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

    # Dimensions in OmegaSim coords (+x left, +y up, +z front = -y_bl)
    v_achse = -fl_c.y
    h_achse = -rl_c.y
    laenge = float(hi.y - lo.y)
    breite = float(hi.x - lo.x)
    hoehe = float(hi.z - lo.z)
    radstand = float(v_achse - h_achse)

    haube, lichter = _measure_hood_and_lights(body_objs, fl_c, rl_c, lo, hi, cfg["haube"], cfg["lichter"])
    print(f"  Measured haube={haube}  lichter.front={lichter['front'][0]}  rueck={lichter['rueck'][0]}")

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
            f"Konvertiert mit tools/import_downloads_gt3.py\n"
        )

    print(f"  EXPORTED {cid}: full={nv}v/{nt}t/{np_cnt}p | perf={pv}v/{pt}t/{pp_cnt}p | radstand={radstand:.3f}m", flush=True)

    # Ensure glass materials render nicely in Cycles studio proof
    for o in keep:
        if o.get("_gt3_role") == "glas":
            for m in o.data.materials:
                if m and m.use_nodes and m.node_tree:
                    for n in m.node_tree.nodes:
                        if n.type == "BSDF_PRINCIPLED":
                            n.inputs["Base Color"].default_value = (0.04, 0.06, 0.09, 1.0)
                            n.inputs["Metallic"].default_value = 0.0
                            n.inputs["Roughness"].default_value = 0.05
                            if "Alpha" in n.inputs and not n.inputs["Alpha"].is_linked:
                                n.inputs["Alpha"].default_value = 0.42

    proof_p = os.path.join(proof_dir, f"auto_{cid}_proof.png") if proof_dir else ""
    base.render_car_studio(keep, out_dir, proof_p, lo, hi, flip_y=False)


def main():
    args = parse_args()
    cfgs = _make_configs(args.work)
    keys = [k.strip() for k in args.only.split(",") if k.strip()]
    for k in keys:
        if k not in cfgs:
            raise SystemExit(f"Unknown car key: {k}")
        process_gt3(cfgs[k], args.proof_dir)
    print("IMPORT_GT3_DONE", flush=True)


if __name__ == "__main__":
    main()
