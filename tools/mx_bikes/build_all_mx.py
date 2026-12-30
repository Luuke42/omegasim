#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Master Blender 5.3 AAA Pipeline for OmegaSim MX 3-Pack:
  1. mx450f   (TerraCross 450F)    - rosso #42, cobalt #14, lime #21
  2. mx450sx  (AlpenCross 450 SX)  - orange #18, weiss #07
  3. mx125_2t (KuroCross 125 2T)   - blau #27, gelb #84

Outputs ONLY into:
  - img/autos/mx450f/
  - img/autos/mx450sx/
  - img/autos/mx125_2t/
  - scratch/mx_build/audits/
"""
import argparse
import json
import math
import os
import sys
import time
import numpy as np

import bpy
import bmesh
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
TOOLS_DIR = os.path.dirname(HERE)
REPO_DIR = os.path.dirname(TOOLS_DIR)
if TOOLS_DIR not in sys.path:
    sys.path.insert(0, TOOLS_DIR)

from blender import cycles_utils
from mx_bikes import mx_textures, mx_common
from mx_bikes.mx_common import weld_and_decimate_bm

SCRATCH_ROOT = os.path.dirname(mx_textures.SCRATCH_RAW)
AUDITS_DIR = os.path.join(SCRATCH_ROOT, "audits")

# 4x4 grid UV tile helper for mx450f_metal.webp (Blender UV: v=0 bottom, v=1 top)
def _tile4(c, r, pad=0.015):
    return (c * 0.25 + pad, 1.0 - (r + 1) * 0.25 + pad, (c + 1) * 0.25 - pad, 1.0 - r * 0.25 - pad)


# UV quadrants for 2x2 2048x2048 atlases (Blender UV: v=1 top, v=0 bottom)
Q_TL = (0.001, 0.501, 0.499, 0.999)  # PIL [0..1024,    0..1024]
Q_TR = (0.501, 0.501, 0.999, 0.999)  # PIL [1024..2048, 0..1024]
Q_BL = (0.001, 0.001, 0.499, 0.499)  # PIL [0..1024,    1024..2048]
Q_BR = (0.501, 0.001, 0.999, 0.499)  # PIL [1024..2048, 1024..2048]


def _eval_pts(obj, deps, mat_pre=Matrix.Identity(4)):
    ev = obj.evaluated_get(deps)
    me = ev.to_mesh()
    mw = mat_pre @ obj.matrix_world
    pts = np.array([list(mw @ v.co) for v in me.vertices], dtype=np.float64)
    ev.to_mesh_clear()
    return pts


def _extract_evaluated_bm(obj, deps, m_norm):
    """Extract an evaluated bmesh transformed into normalized Blender world space (`to_bl`)."""
    ev = obj.evaluated_get(deps)
    me = ev.to_mesh()
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.transform(bm, matrix=m_norm @ obj.matrix_world, verts=bm.verts)
    ev.to_mesh_clear()
    return bm


def _split_bm_by_z_os(bm, z_thresh):
    """Split a normalized Blender bmesh into (front_bm where z_os > z_thresh, rear_bm where z_os <= z_thresh)."""
    bm_f = bmesh.new()
    uv_f = bm_f.loops.layers.uv.new("UVMap")
    bm_r = bmesh.new()
    uv_r = bm_r.loops.layers.uv.new("UVMap")
    src_uv = bm.loops.layers.uv.active
    vm_f, vm_r = {}, {}
    for f in bm.faces:
        # In to_bl() space, OmegaSim Z is Blender Y!
        cz = sum(v.co.y for v in f.verts) / len(f.verts)
        dst, duv, vm = (bm_f, uv_f, vm_f) if cz > z_thresh else (bm_r, uv_r, vm_r)
        vs = []
        for v in f.verts:
            nv = vm.get(v)
            if nv is None:
                nv = dst.verts.new(v.co)
                vm[v] = nv
            vs.append(nv)
        try:
            nf = dst.faces.new(vs)
        except ValueError:
            continue
        if src_uv:
            for dlp, slp in zip(nf.loops, f.loops):
                dlp[duv].uv = slp[src_uv].uv
    return bm_f, bm_r


def _make_mx_pose_cfg(metrics, seat_y, seat_z_off=-0.220, hips_y_off=0.015, rider_scale=0.945):
    """Build authentic aggressive Motocross attack stance pose config (elbows UP & OUT, forward chest over bars!)."""
    peg_l = metrics["pegL"]
    peg_r = metrics["pegR"]
    grip_l = metrics["gripL"]
    grip_r = metrics["gripR"]
    return {
        "rider_scale": rider_scale,
        "hips_pos":    (0.0, round(seat_y + hips_y_off, 4), round(seat_z_off, 4)),
        "footpeg_l":   tuple(peg_l),
        "footpeg_r":   tuple(peg_r),
        "grip_l":      tuple(grip_l),
        "grip_r":      tuple(grip_r),
        # Authentic Supercross/MX attack crouch (chest leaned forward behind bars, looking straight ahead!)
        "spine_degs":  (-20.0, -13.0, -10.0, -7.0),
        "neck_degs":   (23.0, 21.0),
        "ankle_off":   (0.012, 0.088, -0.055),
        "wrist_off":   (-0.010, 0.012, -0.046),
        # Classic Motocross "elbows UP & OUT"!
        "elbow_pole":  (0.84, -0.36, 0.36),
        "grip_sweep":  0.14,
    }


# =============================================================================
# BIKE 1: MX450F (TERRACROSS 450F — based on CRF 450 c80f0e73)
# =============================================================================
def build_mx450f(samples=20):
    print("\n" + "=" * 72)
    print("BUILDING BIKE 1/3: mx450f (TerraCross 450F)")
    print("=" * 72)
    out_dir = os.path.join(REPO_DIR, "img", "autos", "mx450f")
    os.makedirs(out_dir, exist_ok=True)
    raw_glb = os.path.join(mx_textures.SCRATCH_RAW, "mx450f", "mx450f.glb")
    raw_meta = json.load(open(os.path.join(mx_textures.SCRATCH_RAW, "mx450f", "meta.json"), encoding="utf-8"))

    # 1. Generate all 2048px brand-free textures
    liv_paths = {}
    for lid in ("rosso", "cobalt", "lime"):
        p = os.path.join(out_dir, f"mx450f_{lid}.webp")
        mx_textures.generate_mx450f_paint(lid, p)
        liv_paths[lid] = p
    metal_path = os.path.join(out_dir, "mx450f_metal.webp")
    rider_path = os.path.join(out_dir, "mx450f_rider.webp")
    mx_textures.generate_mx450f_metal(metal_path)
    mx_textures.generate_mx_rider_atlas("mx450f", rider_path)

    cycles_utils.clear_scene()
    mats = mx_common.build_materials(liv_paths["rosso"], metal_path, rider_path, name_pfx="MX450F")

    # 2. Import raw GLB & compute exact normalization (wheelbase = 1.482 m)
    existing = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=raw_glb)
    bpy.context.view_layer.update()
    imported = [o for o in bpy.data.objects if o not in existing]
    deps = bpy.context.evaluated_depsgraph_get()

    pf_raw = _eval_pts(bpy.data.objects["FRONT TIRE_TIRE_0"], deps)
    pr_raw = _eval_pts(bpy.data.objects["REAR TIRE_TIRE_0"], deps)
    m_norm = mx_common.compute_norm_from_wheels(pf_raw, pr_raw, math.pi, 1.482)

    def os_pts(nm):
        return np.array([mx_common.from_bl(p) for p in _eval_pts(bpy.data.objects[nm], deps, m_norm)])

    pf = os_pts("FRONT TIRE_TIRE_0")
    pr = os_pts("REAR TIRE_TIRE_0")
    sw = os_pts("SWINGARM_METAL_0")
    tc = os_pts("FORK UPPERS.001_METAL_0")
    hb = np.vstack([os_pts("HANDLEBARS_HANDLEBAR_0"), os_pts("HANDLEBARS.002_HANDLEBAR_0")])
    seat = os_pts("FUEL CAP.005_SEAT_0")
    pegs = os_pts("Plane.001_METAL_0")

    fa = [0.0, 0.5 * (pf[:, 1].min() + pf[:, 1].max()), 0.5 * (pf[:, 2].min() + pf[:, 2].max())]
    ra = [0.0, 0.5 * (pr[:, 1].min() + pr[:, 1].max()), 0.5 * (pr[:, 2].min() + pr[:, 2].max())]
    sh = tc[np.abs(tc[:, 0]) < 0.04].mean(axis=0)
    sw_piv = sw[sw[:, 2] > sw[:, 2].max() - 0.04].mean(axis=0)
    gl = hb[hb[:, 0] > hb[:, 0].max() - 0.09].mean(axis=0)
    gr = hb[hb[:, 0] < hb[:, 0].min() + 0.09].mean(axis=0)
    pl = pegs[pegs[:, 0] > pegs[:, 0].max() - 0.05].mean(axis=0)
    pr_peg = pegs[pegs[:, 0] < pegs[:, 0].min() + 0.05].mean(axis=0)
    seat_mid = seat[(seat[:, 2] > seat[:, 2].min() + 0.16) & (seat[:, 2] < seat[:, 2].max() - 0.14)]
    seat_y = float(seat_mid[:, 1].max())

    metrics = {
        "front_r": round(0.5 * (pf[:, 1].max() - pf[:, 1].min()), 4),
        "rear_r":  round(0.5 * (pr[:, 1].max() - pr[:, 1].min()), 4),
        "front_w": round(float(pf[:, 0].max() - pf[:, 0].min()), 4),
        "rear_w":  round(float(pr[:, 0].max() - pr[:, 0].min()), 4),
        "frontAxle": [0.0, round(float(fa[1]), 4), round(float(fa[2]), 4)],
        "rearAxle":  [0.0, round(float(ra[1]), 4), round(float(ra[2]), 4)],
        "rakeDeg": 26.64,
        "steerHead": [0.0, round(float(sh[1]), 4), round(float(sh[2]), 4)],
        "swingarmPivot": [0.0, round(float(sw_piv[1]), 4), round(float(sw_piv[2]), 4)],
        "gripL": [round(float(x), 4) for x in gl],
        "gripR": [round(float(x), 4) for x in gr],
        "pegL":  [round(float(x), 4) for x in pl],
        "pegR":  [round(float(x), 4) for x in pr_peg],
    }

    # 3. Bucket every object into clean rigged OmegaSim parts
    parts_meta = {
        "MX450F_Paint":           (mats["paint"], "mx450f_rosso.webp", "karosserie"),
        "MX450F_FrontFork_Paint": (mats["paint"], "mx450f_rosso.webp", "karosserie"),
        "MX450F_FrontFork_Lower": (mats["metal"], "mx450f_metal.webp", "anbau"),
        "MX450F_FrontFork_Upper": (mats["metal"], "mx450f_metal.webp", "anbau"),
        "MX450F_Swingarm":        (mats["metal"], "mx450f_metal.webp", "anbau"),
        "MX450F_Wheel_F":         (mats["wheel"], "mx450f_metal.webp", "anbau"),
        "MX450F_Wheel_R":         (mats["wheel"], "mx450f_metal.webp", "anbau"),
        "MX450F_Body_Metal":      (mats["metal"], "mx450f_metal.webp", "anbau"),
        "MX450F_Body_Dark":       (mats["dark"],  "mx450f_metal.webp", "anbau"),
    }
    bms = {k: bmesh.new() for k in parts_meta}
    uvs = {k: bms[k].loops.layers.uv.new("UVMap") for k in parts_meta}

    # Metal atlas 4x4 tile map
    UV_ALU    = _tile4(0, 0)
    UV_GOLD   = _tile4(1, 0)
    UV_CHROME = _tile4(2, 0)
    UV_HEADER = _tile4(3, 0)
    UV_MUFF   = _tile4(0, 1)
    UV_ROTOR  = _tile4(1, 1)
    UV_RIM    = _tile4(2, 1)
    UV_TIRE   = _tile4(3, 1)
    UV_SEAT   = _tile4(0, 2)
    UV_BLKPL  = _tile4(1, 2)
    UV_GUNM   = _tile4(2, 2)
    UV_CARB   = _tile4(3, 2)
    UV_HOSE   = _tile4(0, 3)
    UV_RAD    = _tile4(1, 3)
    UV_ENGMG  = _tile4(2, 3)
    UV_BARP   = _tile4(3, 3)

    WHEEL_F_SET = {"FRONT TIRE_TIRE_0", "REAR RIM.001_RIMS_0", "REAR RIM.001_brakes_0"}
    WHEEL_R_SET = {"REAR TIRE_TIRE_0", "REAR RIM_RIMS_0", "REAR RIM_brakes_0", "REAR RIM_FORK_0"}
    SWING_SET = {
        "SWINGARM_METAL_0", "SWINGARM_BLACK PLASTICS_0", "SWINGARM.001_METAL_0",
        "Circle.007_METAL_0", "Circle.008_METAL_0", "Circle.003_METAL_0",
        "Circle.004_METAL_0", "Circle.009_METAL_0", "Circle.005_FORK_0",
        "Cylinder.002_METAL_0", "Cylinder.002_BLACK PLASTICS_0", "BezierCurve.010_HOSE_0",
    }
    FORK_LOWER_SET = {
        "FORK LOWERS_METAL_0", "FORK LOWERS_RIMS_0", "FORK UPPERS_FORK_0",
        "FORK UPPERS_FORK LOWERS_0", "Circle.010_METAL_0", "Circle.011_METAL_0",
        "Cylinder.001_METAL_0", "BezierCurve.008_HOSE_0",
    }
    FORK_UPPER_SET = {
        "FORK UPPERS.001_METAL_0", "Circle.012_METAL_0",
        "HANDLEBARS_HANDLEBAR_0", "HANDLEBARS.001_HANDLEBAR_0",
        "HANDLEBARS.002_HANDLEBAR_0", "HANDLEBARS.003_HANDLEBAR_0",
        "BezierCurve.005_HOSE_0", "BezierCurve.006_HOSE_0", "BezierCurve.007_HOSE_0",
    }

    def _metal_uv(oname, mname):
        if mname == "TIRE": return UV_TIRE
        if mname == "RIMS": return UV_RIM
        if mname == "brakes": return UV_ROTOR
        if mname == "FORK": return UV_GOLD
        if mname == "FORK_LOWERS": return UV_CHROME
        if mname == "EXHAUST_SHINE": return UV_HEADER
        if mname == "EXHAUST_FLAT": return UV_MUFF
        if mname == "EXHAUST_BLACK": return UV_CARB
        if mname == "SEAT": return UV_SEAT
        if mname == "HOSE": return UV_HOSE
        if mname == "HANDLEBAR": return UV_GUNM
        if mname == "BARPAD": return UV_BARP
        if mname == "BLACK_PLASTICS": return UV_BLKPL
        if "RADIATOR" in oname: return UV_RAD
        if "MOTOR" in oname: return UV_ENGMG
        return UV_ALU

    for o in imported:
        if o.type != "MESH":
            continue
        oname = o.name
        mname = o.data.materials[0].name if o.data.materials and o.data.materials[0] else ""
        # Drop junk empty ROOT box
        if oname == "ROOT" or not mname:
            continue

        bm = _extract_evaluated_bm(o, deps, m_norm)
        if len(bm.faces) == 0:
            bm.free()
            continue

        # Handle split painted meshes (FENDERS & NUMBERPLATES have front fork parts + rear body parts!)
        if oname == "Object_40" or mname == "FENDERS":
            bm_f, bm_r = _split_bm_by_z_os(bm, 0.15)
            bm.free()
            if len(bm_f.faces):
                bm_f = weld_and_decimate_bm(bm_f, target_tris=1200, weld_dist=0.0005)
                mx_common.append_bm_remapped(bm_f, bms["MX450F_FrontFork_Paint"], uvs["MX450F_FrontFork_Paint"], Q_BL, wrap_uv=False)
            bm_f.free()
            if len(bm_r.faces):
                bm_r = weld_and_decimate_bm(bm_r, target_tris=1400, weld_dist=0.0005)
                mx_common.append_bm_remapped(bm_r, bms["MX450F_Paint"], uvs["MX450F_Paint"], Q_BL, wrap_uv=False)
            bm_r.free()
            continue

        if oname == "Object_42" or mname == "NUMBERPLATES":
            bm_f, bm_r = _split_bm_by_z_os(bm, 0.15)
            bm.free()
            if len(bm_f.faces):
                bm_f = weld_and_decimate_bm(bm_f, target_tris=850, weld_dist=0.0005)
                mx_common.append_bm_remapped(bm_f, bms["MX450F_FrontFork_Paint"], uvs["MX450F_FrontFork_Paint"], Q_TR, wrap_uv=False)
            bm_f.free()
            if len(bm_r.faces):
                bm_r = weld_and_decimate_bm(bm_r, target_tris=1600, weld_dist=0.0005)
                mx_common.append_bm_remapped(bm_r, bms["MX450F_Paint"], uvs["MX450F_Paint"], Q_TR, wrap_uv=False)
            bm_r.free()
            continue

        if mname == "SHROUDS":
            bm = weld_and_decimate_bm(bm, target_tris=2400, weld_dist=0.0005)
            mx_common.append_bm_remapped(bm, bms["MX450F_Paint"], uvs["MX450F_Paint"], Q_TL, wrap_uv=False)
            bm.free()
            continue

        if mname == "FORKGUARD":
            bm = weld_and_decimate_bm(bm, target_tris=700, weld_dist=0.0005)
            mx_common.append_bm_remapped(bm, bms["MX450F_FrontFork_Paint"], uvs["MX450F_FrontFork_Paint"], (0.51, 0.02, 0.74, 0.48))
            bm.free()
            continue

        if mname == "Honda_Red":  # Rear shock coil spring
            bm = weld_and_decimate_bm(bm, target_tris=950, weld_dist=0.0005)
            mx_common.append_bm_remapped(bm, bms["MX450F_Paint"], uvs["MX450F_Paint"], (0.76, 0.26, 0.99, 0.49))
            bm.free()
            continue

        if mname == "BARPAD":
            bm = weld_and_decimate_bm(bm, target_tris=220, weld_dist=0.0005)
            mx_common.append_bm_remapped(bm, bms["MX450F_FrontFork_Paint"], uvs["MX450F_FrontFork_Paint"], (0.76, 0.02, 0.99, 0.24))
            bm.free()
            continue

        # Non-paint mechanical parts
        if oname in WHEEL_F_SET:
            dst_k, cap = "MX450F_Wheel_F", (3600 if mname == "TIRE" else 1600)
        elif oname in WHEEL_R_SET:
            dst_k, cap = "MX450F_Wheel_R", (3800 if mname == "TIRE" else 1600)
        elif oname in SWING_SET:
            dst_k, cap = "MX450F_Swingarm", (900 if oname == "Circle.005_FORK_0" else 850)
        elif oname in FORK_LOWER_SET:
            dst_k, cap = "MX450F_FrontFork_Lower", 950
        elif oname in FORK_UPPER_SET:
            dst_k, cap = "MX450F_FrontFork_Upper", 1100
        elif mname in ("BLACK_PLASTICS", "SEAT", "HOSE", "EXHAUST_BLACK"):
            dst_k, cap = "MX450F_Body_Dark", 750
        else:
            dst_k, cap = "MX450F_Body_Metal", (2400 if oname == "FRAME_METAL_0" else 750)

        bm = weld_and_decimate_bm(bm, target_tris=cap, weld_dist=0.0005)
        mx_common.append_bm_remapped(bm, bms[dst_k], uvs[dst_k], _metal_uv(oname, mname))
        bm.free()

    for o in imported:
        if o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)

    part_caps = {
        "MX450F_Paint":           5800,
        "MX450F_FrontFork_Paint": 2800,
        "MX450F_FrontFork_Lower": 3000,
        "MX450F_FrontFork_Upper": 2600,
        "MX450F_Swingarm":        3400,
        "MX450F_Wheel_F":         5200,
        "MX450F_Wheel_R":         5400,
        "MX450F_Body_Metal":      5600,
        "MX450F_Body_Dark":       2600,
    }
    bike_objs = []
    for k, (mat, tex, rolle) in parts_meta.items():
        if len(bms[k].faces) == 0:
            bms[k].free()
            continue
        bms[k] = mx_common.weld_and_decimate_bm(bms[k], target_tris=part_caps[k], weld_dist=0.0004, delimit_uv=True)
        bike_objs.append(mx_common.finalize_mesh(bms[k], k, mat, tex, rolle=rolle))

    # 4. Build 9-Part Articulated MX Rider (with sculpted peaked MX helmet + mirrored goggles + knee braces!)
    pose_cfg = _make_mx_pose_cfg(metrics, seat_y=seat_y, seat_z_off=-0.220, hips_y_off=0.015, rider_scale=0.945)
    rider_objs, rider_pivots = mx_common.build_mx_rider(mats, "mx450f_rider.webp", pose_cfg)

    # 5. Export auto.bin, auto_perf.bin (k16), auto.json, shadow.png, LIZENZ.txt
    spec_cfg = {
        "id": "mx450f",
        "pfx": "MX450F",
        "display_name": "TerraCross 450F",
        "masse_total": 186.0,  # 111 kg dry/wet MX 450F + 75 kg rider
        "leerlauf": 1800.0,
        "begrenzer": 11500.0,
        "quelle": (
            f"Markenfreier 450cc-4T-Motocross-Umbau in Blender 5.3 (tools/mx_bikes/build_all_mx.py) auf Basis von "
            f"{raw_meta['author_display']} (Sketchfab {raw_meta['uid']}, CC BY 4.0) & "
            f"BELAZ / asset_for_games (Sketchfab e4e97df9865d466c8359fbb23e757308, CC BY 4.0)"
        ),
        "livree": {
            "paint": "mx450f_rosso.webp",
            "neutral": "mx450f_rosso.webp",
            "list": [
                {"id": "rosso",  "name": "Factory Rot / Weiß #42",    "tex": "mx450f_rosso.webp",  "vorschau": "vorschau.webp"},
                {"id": "cobalt", "name": "Cobalt Blau / Weiß #14",    "tex": "mx450f_cobalt.webp", "vorschau": "vorschau_cobalt.webp"},
                {"id": "lime",   "name": "Racing Grün / Schwarz #21", "tex": "mx450f_lime.webp",   "vorschau": "vorschau_lime.webp"},
            ],
        },
        "steckbrief": {
            "jahr": 2024,
            "klasse": "Motocross / 450cc 4-Takt",
            "motor": "449 cm³ Einzylinder 4-Takt DOHC, 58 PS @ 9.500/min",
            "antrieb": "Kette · 5-Gang · 111 kg",
            "gewicht": "111 kg (+ Fahrer)",
            "charakter": "Werks-450er Motocross mit Twin-Spar-Alurahmen, 305 mm USD-Gabel, 300 mm Umlenk-Schwinge & 9-teiligem MX-Fahrer",
        },
    }
    lizenz_text = (
        "TerraCross 450F (mx450f) - Markenfreies 450cc 4-Takt Motocross-Motorrad + 3D-MX-Fahrer\n"
        "======================================================================================\n\n"
        "Dieses OmegaSim-Fahrzeug basiert auf zwei CC-BY-4.0-Modellen von Sketchfab,\n"
        "entmarktet, geriggt und fuer OmegaSim-Motocross-Physik & VR aufbereitet in Blender 5.3\n"
        "(tools/mx_bikes/build_all_mx.py):\n\n"
        "1. Motocross-Basis:\n"
        f"   Titel:  {raw_meta['name']}\n"
        f"   Autor:  {raw_meta['author_display']} ({raw_meta['author_username']})\n"
        f"   Quelle: {raw_meta['viewerUrl']}\n"
        "   Lizenz: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)\n"
        "   Aenderungen: Auf exakt 1,482 m Radstand & OmegaSim-Koordinaten normiert, alle Markenlogos\n"
        "   vollstaendig entfernt und durch 3 markenfreie 2048px Factory-MX-Lackierungen (#42/#14/#21)\n"
        "   ersetzt, in lenkbare USD-Gabel, animierte Hinterradschwinge & rotierende Stollenraeder getrennt.\n\n"
        "2. 3D-MX-Fahrer:\n"
        "   Titel:  race driver\n"
        "   Autor:  BELAZ (asset_for_games)\n"
        "   Quelle: https://sketchfab.com/3d-models/e4e97df9865d466c8359fbb23e757308\n"
        "   Lizenz: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)\n"
        "   Aenderungen: Mit 3D-MX-Helmschirm, Kinnbuegel, verspiegelter MX-Brille, Knieorthesen,\n"
        "   MX-Jersey, MX-Hose & 4-Schnallen-MX-Stiefeln umgestaltet, per 83-Knochen-IK in aufrechte\n"
        "   MX-Attack-Position posiert und in 9 animierte Koerperteile getrennt.\n"
    )

    exp_info = mx_common.export_mx_omegasim(out_dir, spec_cfg, bike_objs + rider_objs, metrics, rider_pivots, lizenz_text)

    # 6. Build & export Bar-Mounted MX Lap-Timer Cockpit (keeping arms & legs visible in VR!)
    ck_objs = mx_common.build_and_export_mx_cockpit(
        out_dir, "moto_mx450f", mats, "mx450f_metal.webp", metrics, rider_pivots["vr_eye"],
        carbon_uv=UV_CARB, alu_uv=UV_ALU,
    )

    # 7. Render dark-studio vorschau*.webp & 6-panel AAA audit sheet
    audit_jpg = os.path.join(AUDITS_DIR, "audit_mx450f.jpg")
    mx_common.render_previews_and_audit(
        out_dir, spec_cfg, bike_objs, rider_objs, ck_objs, mats, liv_paths,
        rider_pivots["vr_eye"], audit_jpg, samples=samples,
    )
    exp_info["audit_jpg"] = audit_jpg
    exp_info["metrics"] = metrics
    return exp_info


# =============================================================================
# SHARED BUILDER FOR DORIK-HIERARCHY MX BIKES (mx450sx & mx125_2t)
# =============================================================================
def _build_dorik_mx(bike_cfg, samples=20):
    bid = bike_cfg["id"]
    pfx = bike_cfg["pfx"]
    print("\n" + "=" * 72)
    print(f"BUILDING BIKE: {bid} ({bike_cfg['display_name']})")
    print("=" * 72)
    out_dir = os.path.join(REPO_DIR, "img", "autos", bid)
    os.makedirs(out_dir, exist_ok=True)
    raw_glb = os.path.join(mx_textures.SCRATCH_RAW, bid, f"{bid}.glb")
    raw_meta = json.load(open(os.path.join(mx_textures.SCRATCH_RAW, bid, "meta.json"), encoding="utf-8"))

    # 1. Generate 2048px brand-free textures
    liv_paths = {}
    for entry in bike_cfg["livree"]["list"]:
        lid = entry["id"]
        p = os.path.join(out_dir, entry["tex"])
        bike_cfg["gen_paint"](lid, p)
        liv_paths[lid] = p
    metal_tex = bike_cfg["metal_tex"]
    rider_tex = bike_cfg["rider_tex"]
    metal_path = os.path.join(out_dir, metal_tex)
    rider_path = os.path.join(out_dir, rider_tex)
    bike_cfg["gen_metal"](metal_path)
    mx_textures.generate_mx_rider_atlas(bid, rider_path)

    cycles_utils.clear_scene()
    default_lid = bike_cfg["livree"]["list"][0]["id"]
    default_paint_tex = bike_cfg["livree"]["list"][0]["tex"]
    mats = mx_common.build_materials(liv_paths[default_lid], metal_path, rider_path, name_pfx=pfx)

    # 2. Import GLB & normalize (+90 deg Z rotates +X Front -> +Y Front, +Y Left -> -X Left!)
    existing = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=raw_glb)
    bpy.context.view_layer.update()
    imported = [o for o in bpy.data.objects if o not in existing]
    deps = bpy.context.evaluated_depsgraph_get()

    def by_parent(sub):
        return [o for o in imported if o.type == "MESH" and o.parent and sub in o.parent.name]

    pf_raw = np.vstack([_eval_pts(o, deps) for o in by_parent("FrontWheel")])
    pr_raw = np.vstack([_eval_pts(o, deps) for o in by_parent("RearWheel")])
    m_norm = mx_common.compute_norm_from_wheels(pf_raw, pr_raw, math.pi / 2.0, bike_cfg["wheelbase"])

    def os_pts(sub):
        pts = np.vstack([_eval_pts(o, deps, m_norm) for o in by_parent(sub)])
        return np.array([mx_common.from_bl(p) for p in pts])

    pf = os_pts("FrontWheel")
    pr = os_pts("RearWheel")
    sw = os_pts("Swingarm")
    fk = os_pts("Fork_")
    bars = os_pts("Bars")
    body = os_pts("Body")

    fa = [0.0, 0.5 * (pf[:, 1].min() + pf[:, 1].max()), 0.5 * (pf[:, 2].min() + pf[:, 2].max())]
    ra = [0.0, 0.5 * (pr[:, 1].min() + pr[:, 1].max()), 0.5 * (pr[:, 2].min() + pr[:, 2].max())]
    rake_deg = bike_cfg["rake_deg"]
    # True steering stem center: right in middle of upper triple clamp along rake line from front axle (minus ~32mm MX offset)
    sh_y = round(float(np.percentile(fk[:, 1], 88)), 4)
    sh_z = round(float(fa[2] - (sh_y - fa[1]) * math.tan(math.radians(rake_deg)) - 0.030), 4)
    sw_piv = sw[sw[:, 2] > sw[:, 2].max() - 0.04].mean(axis=0)

    gl = bars[bars[:, 0] > bars[:, 0].max() - 0.09].mean(axis=0)
    gr = bars[bars[:, 0] < bars[:, 0].min() + 0.09].mean(axis=0)
    peg_zone = body[(body[:, 1] > 0.30) & (body[:, 1] < 0.48) & (body[:, 2] > -0.25) & (body[:, 2] < 0.08)]
    pl = peg_zone[peg_zone[:, 0] > peg_zone[:, 0].max() - 0.05].mean(axis=0)
    pr_peg = peg_zone[peg_zone[:, 0] < peg_zone[:, 0].min() + 0.05].mean(axis=0)
    seat_zone = body[(np.abs(body[:, 0]) < 0.06) & (body[:, 2] > -0.45) & (body[:, 2] < 0.05)]
    seat_y = float(np.percentile(seat_zone[:, 1], 97))
    # Clamp realistic MX seat pocket height if body poly includes lower frame gap
    seat_y = max(bike_cfg["seat_y_min"], min(1.01, seat_y))

    metrics = {
        "front_r": round(0.5 * (pf[:, 1].max() - pf[:, 1].min()), 4),
        "rear_r":  round(0.5 * (pr[:, 1].max() - pr[:, 1].min()), 4),
        "front_w": round(float(pf[:, 0].max() - pf[:, 0].min()), 4),
        "rear_w":  round(float(pr[:, 0].max() - pr[:, 0].min()), 4),
        "frontAxle": [0.0, round(float(fa[1]), 4), round(float(fa[2]), 4)],
        "rearAxle":  [0.0, round(float(ra[1]), 4), round(float(ra[2]), 4)],
        "rakeDeg": rake_deg,
        "steerHead": [0.0, sh_y, sh_z],
        "swingarmPivot": [0.0, round(float(sw_piv[1]), 4), round(float(sw_piv[2]), 4)],
        "gripL": [round(float(x), 4) for x in gl],
        "gripR": [round(float(x), 4) for x in gr],
        "pegL":  [round(float(x), 4) for x in pl],
        "pegR":  [round(float(x), 4) for x in pr_peg],
    }

    # 3. Bucket all Dorik mesh objects cleanly into OmegaSim rigged parts with exact UV quadrant remapping
    paint_mats = bike_cfg["paint_mats"]      # dict mat_name -> UV quadrant in paint atlas
    metal_mats = bike_cfg["metal_mats"]      # dict mat_name -> UV quadrant in metal atlas

    parts_meta = {
        f"{pfx}_Paint":           (mats["paint"], default_paint_tex, "karosserie"),
        f"{pfx}_FrontFork_Paint": (mats["paint"], default_paint_tex, "karosserie"),
        f"{pfx}_FrontFork_Lower": (mats["metal"], metal_tex,         "anbau"),
        f"{pfx}_FrontFork_Upper": (mats["metal"], metal_tex,         "anbau"),
        f"{pfx}_Swingarm":        (mats["metal"], metal_tex,         "anbau"),
        f"{pfx}_Swingarm_Paint":  (mats["paint"], default_paint_tex, "karosserie"),
        f"{pfx}_Wheel_F":         (mats["wheel"], metal_tex,         "anbau"),
        f"{pfx}_Wheel_R":         (mats["wheel"], metal_tex,         "anbau"),
        f"{pfx}_Body_Metal":      (mats["metal"], metal_tex,         "anbau"),
        f"{pfx}_Body_Dark":       (mats["dark"],  metal_tex,         "anbau"),
    }
    bms = {k: bmesh.new() for k in parts_meta}
    uvs = {k: bms[k].loops.layers.uv.new("UVMap") for k in parts_meta}

    for o in imported:
        if o.type != "MESH":
            continue
        pname = o.parent.name if o.parent else ""
        mname = o.data.materials[0].name if o.data.materials and o.data.materials[0] else ""
        is_paint = mname in paint_mats
        uv_q = paint_mats[mname] if is_paint else metal_mats.get(mname, Q_TL)

        if "FrontWheel" in pname:
            dst_k, pre_cap = f"{pfx}_Wheel_F", 2400
        elif "RearWheel" in pname:
            dst_k, pre_cap = f"{pfx}_Wheel_R", 2500
        elif "Swingarm" in pname or "Chain" in pname:
            dst_k = f"{pfx}_Swingarm_Paint" if is_paint else f"{pfx}_Swingarm"
            pre_cap = 450 if is_paint else (850 if "Chain" in pname else 1550)
        elif "Fender" in pname or "Mask" in pname or "Guard" in pname:
            dst_k = f"{pfx}_FrontFork_Paint" if is_paint else f"{pfx}_FrontFork_Lower"
            pre_cap = 1500 if "Fender" in pname else 850
        elif "ForkLower" in pname or "Fork_" in pname:
            dst_k = f"{pfx}_FrontFork_Paint" if is_paint else f"{pfx}_FrontFork_Lower"
            pre_cap = 1200
        elif "Bars" in pname or "Lever" in pname:
            dst_k = f"{pfx}_FrontFork_Paint" if is_paint else f"{pfx}_FrontFork_Upper"
            pre_cap = 500 if is_paint else (1200 if "Bars" in pname else 280)
        else:
            if is_paint:
                dst_k, pre_cap = f"{pfx}_Paint", 2000
            elif mname == "T_Alloy":
                dst_k, pre_cap = f"{pfx}_Body_Metal", 1550
            else:
                dst_k, pre_cap = f"{pfx}_Body_Dark", 1200

        bm = _extract_evaluated_bm(o, deps, m_norm)
        if len(bm.faces) == 0:
            bm.free()
            continue
        bm = mx_common.weld_and_decimate_bm(bm, target_tris=pre_cap, weld_dist=0.0005, delimit_uv=False)
        mx_common.append_bm_remapped(bm, bms[dst_k], uvs[dst_k], uv_q, wrap_uv=True)
        bm.free()

    for o in imported:
        if o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)

    part_caps = {
        f"{pfx}_Paint":           5000,
        f"{pfx}_FrontFork_Paint": 2400,
        f"{pfx}_FrontFork_Lower": 2500,
        f"{pfx}_FrontFork_Upper": 2200,
        f"{pfx}_Swingarm":        2600,
        f"{pfx}_Swingarm_Paint":   460,
        f"{pfx}_Wheel_F":         4600,
        f"{pfx}_Wheel_R":         4800,
        f"{pfx}_Body_Metal":      4800,
        f"{pfx}_Body_Dark":       2600,
    }
    bike_objs = []
    for k, (mat, tex, rolle) in parts_meta.items():
        if len(bms[k].faces) == 0:
            bms[k].free()
            continue
        use_uv_del = (rolle == "karosserie")
        bms[k] = mx_common.weld_and_decimate_bm(bms[k], target_tris=part_caps[k], weld_dist=0.0005, delimit_uv=use_uv_del)
        bike_objs.append(mx_common.finalize_mesh(bms[k], k, mat, tex, rolle=rolle))

    # 4. Build 9-Part Articulated MX Rider
    pose_cfg = _make_mx_pose_cfg(
        metrics, seat_y=seat_y,
        seat_z_off=bike_cfg["seat_z_off"],
        hips_y_off=bike_cfg["hips_y_off"],
        rider_scale=bike_cfg["rider_scale"],
    )
    rider_objs, rider_pivots = mx_common.build_mx_rider(mats, rider_tex, pose_cfg)

    # 5. Export OmegaSim auto.bin, auto_perf.bin (k16), auto.json, shadow.png, LIZENZ.txt
    spec_cfg = dict(bike_cfg)
    spec_cfg["quelle"] = (
        f"{bike_cfg['quelle_desc']} in Blender 5.3 (tools/mx_bikes/build_all_mx.py) auf Basis von "
        f"{raw_meta['author_display']} (Sketchfab {raw_meta['uid']}, CC BY 4.0) & "
        f"BELAZ / asset_for_games (Sketchfab e4e97df9865d466c8359fbb23e757308, CC BY 4.0)"
    )
    lizenz_text = (
        f"{bike_cfg['display_name']} ({bid}) - {bike_cfg['lizenz_sub']}\n"
        + "=" * 86 + "\n\n"
        "Dieses OmegaSim-Fahrzeug basiert auf zwei CC-BY-4.0-Modellen von Sketchfab,\n"
        "entmarktet, geriggt und fuer OmegaSim-Motocross-Physik & VR aufbereitet in Blender 5.3\n"
        "(tools/mx_bikes/build_all_mx.py):\n\n"
        "1. Motocross-Basis:\n"
        f"   Titel:  {raw_meta['name']}\n"
        f"   Autor:  {raw_meta['author_display']} ({raw_meta['author_username']})\n"
        f"   Quelle: {raw_meta['viewerUrl']}\n"
        "   Lizenz: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)\n"
        f"   Aenderungen: {bike_cfg['lizenz_changes']}\n\n"
        "2. 3D-MX-Fahrer:\n"
        "   Titel:  race driver\n"
        "   Autor:  BELAZ (asset_for_games)\n"
        "   Quelle: https://sketchfab.com/3d-models/e4e97df9865d466c8359fbb23e757308\n"
        "   Lizenz: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)\n"
        "   Aenderungen: Mit 3D-MX-Helmschirm, Kinnbuegel, verspiegelter MX-Brille, Knieorthesen,\n"
        "   MX-Jersey, MX-Hose & 4-Schnallen-MX-Stiefeln umgestaltet, per 83-Knochen-IK in aufrechte\n"
        "   MX-Attack-Position posiert und in 9 animierte Koerperteile getrennt.\n"
    )
    exp_info = mx_common.export_mx_omegasim(out_dir, spec_cfg, bike_objs + rider_objs, metrics, rider_pivots, lizenz_text)

    # 6. Build & export Bar-Mounted MX Lap-Timer Cockpit
    ck_objs = mx_common.build_and_export_mx_cockpit(
        out_dir, f"moto_{bid}", mats, metal_tex, metrics, rider_pivots["vr_eye"],
        carbon_uv=Q_BL, alu_uv=Q_BR,
    )

    # 7. Render dark-studio vorschau*.webp & 6-panel AAA audit sheet
    audit_jpg = os.path.join(AUDITS_DIR, f"audit_{bid}.jpg")
    mx_common.render_previews_and_audit(
        out_dir, spec_cfg, bike_objs, rider_objs, ck_objs, mats, liv_paths,
        rider_pivots["vr_eye"], audit_jpg, samples=samples,
    )
    exp_info["audit_jpg"] = audit_jpg
    exp_info["metrics"] = metrics
    return exp_info


def build_mx450sx(samples=20):
    cfg = {
        "id": "mx450sx",
        "pfx": "MX450SX",
        "display_name": "AlpenCross 450 SX",
        "wheelbase": 1.493,
        "rake_deg": 26.1,
        "masse_total": 182.5,  # 107.5 kg Factory SX + 75 kg rider
        "leerlauf": 1850.0,
        "begrenzer": 11800.0,
        "seat_y_min": 0.955,
        "seat_z_off": -0.205,
        "hips_y_off": 0.015,
        "rider_scale": 0.945,
        "metal_tex": "mx450sx_metal.webp",
        "rider_tex": "mx450sx_rider.webp",
        "gen_paint": mx_textures.generate_mx450sx_paint,
        "gen_metal": mx_textures.generate_mx450sx_metal,
        "paint_mats": {"T_Factory": Q_TL, "T_Orange_Plastics": Q_TR},
        "metal_mats": {"T_Polymer": Q_TL, "T_Alloy": Q_TR},
        "quelle_desc": "Markenfreier 450cc-Factory-SX-Umbau",
        "lizenz_sub": "Markenfreies 450cc Factory Supercross-Motorrad + 3D-MX-Fahrer",
        "lizenz_changes": (
            "Auf exakt 1,493 m Radstand & OmegaSim-Koordinaten normiert, alle Markenlogos "
            "(KTM/WP/Monster/Fox/Dunlop/Akrapovic/Renthal/ProTaper/DID) vollstaendig entfernt "
            "und durch 2 markenfreie 2048px Factory-SX-Lackierungen (#18/#07) ersetzt, in "
            "lenkbare USD-Gabel, animierte Hinterradschwinge & rotierende Stollenraeder getrennt."
        ),
        "livree": {
            "paint": "mx450sx_orange.webp",
            "neutral": "mx450sx_orange.webp",
            "list": [
                {"id": "orange", "name": "Factory Orange / Schwarz #18", "tex": "mx450sx_orange.webp", "vorschau": "vorschau.webp"},
                {"id": "weiss",  "name": "Factory Weiß / Navy #07",      "tex": "mx450sx_weiss.webp",  "vorschau": "vorschau_weiss.webp"},
            ],
        },
        "steckbrief": {
            "jahr": 2026,
            "klasse": "Motocross / 450cc Factory SX",
            "motor": "449,9 cm³ Einzylinder 4-Takt SOHC, 63 PS @ 9.800/min",
            "antrieb": "Kette · 5-Gang · 107,5 kg",
            "gewicht": "107,5 kg (+ Fahrer)",
            "charakter": "2026er Factory-SX-Wettbewerbsmaschine mit Chromoly-Stahlrahmen, 310 mm Luft-USD-Gabel, 300 mm Umlenk-Schwinge & 9-teiligem MX-Fahrer",
        },
    }
    return _build_dorik_mx(cfg, samples=samples)


def build_mx125_2t(samples=20):
    cfg = {
        "id": "mx125_2t",
        "pfx": "MX125",
        "display_name": "KuroCross 125 2T",
        "wheelbase": 1.445,
        "rake_deg": 26.0,
        "masse_total": 170.0,  # 95 kg featherweight 125cc 2-stroke + 75 kg rider!
        "leerlauf": 2200.0,
        "begrenzer": 13200.0,
        "seat_y_min": 0.930,
        "seat_z_off": -0.250,
        "hips_y_off": 0.015,
        "rider_scale": 0.935,
        "metal_tex": "mx125_metal.webp",
        "rider_tex": "mx125_rider.webp",
        "gen_paint": mx_textures.generate_mx125_paint,
        "gen_metal": mx_textures.generate_mx125_metal,
        "paint_mats": {"T_Factory": Q_TL, "T_Blue_Plastics": Q_TR},
        "metal_mats": {"T_Polymer": Q_TL, "T_Alloy": Q_TR},
        "quelle_desc": "Markenfreier 125cc-2-Takt-Motocross-Umbau",
        "lizenz_sub": "Markenfreies 125cc 2-Takt Motocross-Motorrad + 3D-MX-Fahrer",
        "lizenz_changes": (
            "Auf exakt 1,445 m Radstand & OmegaSim-Koordinaten normiert, alle Markenlogos "
            "(Yamaha/YZ/GYTR/KYB/Monster/Fox/Bridgestone/Renthal/Pro Circuit/DID/Twin Air/NGK) "
            "vollstaendig entfernt und durch 2 markenfreie 2048px 2-Takt-Rennlackierungen (#27/#84) "
            "ersetzt, in lenkbare USD-Gabel, animierte Schwinge & rotierende Stollenraeder getrennt."
        ),
        "livree": {
            "paint": "mx125_blau.webp",
            "neutral": "mx125_blau.webp",
            "list": [
                {"id": "blau", "name": "Factory Blau / Weiß #27",     "tex": "mx125_blau.webp", "vorschau": "vorschau.webp"},
                {"id": "gelb", "name": "Classic Gelb / Schwarz #84",  "tex": "mx125_gelb.webp", "vorschau": "vorschau_gelb.webp"},
            ],
        },
        "steckbrief": {
            "jahr": 2024,
            "klasse": "Motocross / 125cc 2-Takt",
            "motor": "125 cm³ Einzylinder 2-Takt Membran-Powervalve, 38 PS @ 11.500/min",
            "antrieb": "Kette · 6-Gang · 95 kg",
            "gewicht": "95 kg (+ Fahrer)",
            "charakter": "Federleichte 125er 2-Takt-Drehorgel mit voluminöser Resonanzbirne, Alurahmen, 300 mm Fahrwerk & 9-teiligem MX-Fahrer",
        },
    }
    return _build_dorik_mx(cfg, samples=samples)


def main():
    t0 = time.perf_counter()
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--bikes", default="mx450f,mx450sx,mx125_2t")
    ap.add_argument("--samples", type=int, default=20)
    args = ap.parse_args(argv)

    os.makedirs(AUDITS_DIR, exist_ok=True)
    builders = {
        "mx450f":   build_mx450f,
        "mx450sx":  build_mx450sx,
        "mx125_2t": build_mx125_2t,
    }
    results = {}
    for b in [x.strip() for x in args.bikes.split(",") if x.strip()]:
        results[b] = builders[b](samples=args.samples)

    out_sum = os.path.join(AUDITS_DIR, "build_results.json")
    with open(out_sum, "w", encoding="utf-8", newline="\n") as f:
        json.dump(results, f, ensure_ascii=False, indent=2)
    print(f"\nALL MX BIKES BUILT in {time.perf_counter() - t0:.1f}s -> {out_sum}")


if __name__ == "__main__":
    main()
