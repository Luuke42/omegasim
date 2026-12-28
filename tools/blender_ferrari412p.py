#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Gran Turismo 7-quality Blender 5.3 master build, export, Cycles studio preview,
and 10-angle visual audit pipeline for the 1967 Ferrari 412P (img/autos/ferrari412p/).

Orchestrates the 5 modular specialist builders inside tools/ferrari412p/:
  - spec.py      : Shared parametric dimensions, spline surfaces, UV contracts & BMesh helpers
  - textures.py  : 2048x2048 body liveries (Weiss/Blau #25, Rot/Blau #26, Rosso Corsa),
                   2048x2048 4x4 PBR details atlas & crystal-clear Plexiglas texture
  - wheels.py    : 15" Campagnolo cast-magnesium 5-spoke star wheels, 3-ear chrome spinners,
                   ventilated brake discs, calipers & 3 matching livery wheel atlases
  - body.py      : Pininfarina Coke-bottle monocoque shell, pontoon fenders, center hood valley,
                   wrap-around windshield, Plexiglas rear V12 canopy & ducktail Kamm rear
  - mechanics.py : Colombo 4.0L V12 with 12 brass velocity stacks, crinkle-red cam covers,
                   open spare-wheel bay, leather straps, wire mesh, Carello lamps, quad white
                   ceramic exhausts, bullet mirrors & interior shell
  - cockpit.py   : 1967 LHD VR cockpit (cockpit.json, cockpit.bin, cockpit_atlas*.webp & proof)

Exports:
  - img/autos/ferrari412p/auto.bin       (float32 full-detail mesh)
  - img/autos/ferrari412p/auto.json      (with haube, vr_eye, spiegel3d, livree, physik, steckbrief)
  - img/autos/ferrari412p/auto_perf.bin  (decimated 0.52 + automatically k16-packed via bin_kompakt)
  - img/autos/ferrari412p/auto_perf.json (k16 metadata, NO "haube" key!)
  - img/autos/ferrari412p/vorschau.webp, vorschau_rotblau.webp, vorschau_rot.webp
  - img/autos/ferrari412p/shadow.png, LIZENZ.txt
  - img/autos/ferrari412p/cockpit.json, cockpit.bin, cockpit_atlas.webp, cockpit_atlas_n.webp

Usage:
  blender.exe --background --python tools/blender_ferrari412p.py -- \\
      [--proof-dir <dir>] [--skip-cockpit] [--skip-proofs] [--samples 48]
"""
import argparse
import inspect
import json
import math
import os
import sys
import tempfile
import time

import bpy
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
if os.path.join(HERE, "blender") not in sys.path:
    sys.path.insert(0, os.path.join(HERE, "blender"))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import bin_kompakt
import cycles_utils
import vorschau_bilder
from ferrari412p import body, cockpit, mechanics, spec, textures, wheels


# Required exterior texture keys from spec.TEX_FILES
EXTERIOR_TEX_KEYS = (
    "body_weissblau",
    "body_rotblau",
    "body_rotweiss",
    "body_rotgelb",
    "body_rot",
    "details",
    "glass",
    "wheel_weissblau",
    "wheel_rotblau",
    "wheel_rot",
)

# 10-angle Gran Turismo 7 visual audit manifest (filename, human caption)
AUDIT_ANGLES = (
    ("01_weissblau_front34.png",     "01 | Weiss/Blau #25 — Front 3/4 (Photo 6)"),
    ("02_weissblau_rear34.png",      "02 | Weiss/Blau #25 — Rear 3/4 (Photo 7)"),
    ("03_weissblau_side.png",        "03 | Weiss/Blau #25 — Side Profile (Photo 8)"),
    ("04_weissblau_rear_deadon.png", "04 | Weiss/Blau #25 — Dead-On Rear (Photo 5)"),
    ("05_weissblau_front_deadon.png","05 | Weiss/Blau #25 — Dead-On Front (Photo 15)"),
    ("06_rotblau_front34.png",       "06 | Rot/Blau #26 — Front 3/4 (Photo 12)"),
    ("07_rot_rear34_high.png",       "07 | Rosso Corsa — High Rear 3/4 & V12 Canopy"),
    ("08_closeup_wheel_campagnolo.png", "08 | Close-Up — Campagnolo 5-Spoke & Spinner"),
    ("09_closeup_v12_engine.png",    "09 | Close-Up — Colombo V12 & 12 Brass Stacks"),
    ("10_closeup_cockpit_vr.png",    "10 | Close-Up — 1967 LHD VR Cockpit (Photos 1-3)"),
)


# ---------------- Texture Generation Orchestration ----------------

def _invoke_tex_generator(fn, out_dir, tex_dir):
    """Call a texture generator cleanly regardless of (out_dir, tex_dir) vs (tex_dir,) signature."""
    sig = inspect.signature(fn)
    params = [
        p for p in sig.parameters.values()
        if p.kind in (inspect.Parameter.POSITIONAL_ONLY, inspect.Parameter.POSITIONAL_OR_KEYWORD)
    ]
    if len(params) == 0:
        return fn()
    if len(params) == 1:
        pname = params[0].name.lower()
        if "out" in pname and "tmp" not in pname and "png" not in pname:
            return fn(out_dir)
        return fn(tex_dir)
    p0 = params[0].name.lower()
    p1 = params[1].name.lower()
    if ("tmp" in p0 or "png" in p0 or "tex" in p0) and "out" in p1:
        return fn(tex_dir, out_dir)
    return fn(out_dir, tex_dir)


def _merge_png_paths(result, tmp_pngs):
    """Extract {key: png_path} mappings from dict or (files, pngs) tuple return values."""
    if result is None:
        return
    candidates = []
    if isinstance(result, dict):
        candidates.append(result)
    elif isinstance(result, (tuple, list)):
        for item in result:
            if isinstance(item, dict):
                candidates.append(item)
    for d in candidates:
        for k, v in d.items():
            if isinstance(v, str) and os.path.isfile(v) and v.lower().endswith(".png"):
                tmp_pngs[k] = v


def generate_all_assets_textures(tex_dir):
    """Generate all WebP textures into spec.OUT_DIR and lossless PNG copies into tex_dir for Cycles."""
    os.makedirs(spec.OUT_DIR, exist_ok=True)
    os.makedirs(tex_dir, exist_ok=True)
    tmp_pngs = {}

    res_body = _invoke_tex_generator(textures.generate_all_textures, spec.OUT_DIR, tex_dir)
    _merge_png_paths(res_body, tmp_pngs)

    res_wheel = _invoke_tex_generator(wheels.generate_wheel_textures, spec.OUT_DIR, tex_dir)
    _merge_png_paths(res_wheel, tmp_pngs)

    # Ensure every exterior key in spec.TEX_FILES has a lossless PNG ready for Blender Cycles
    missing = []
    for k in EXTERIOR_TEX_KEYS:
        if k in tmp_pngs and os.path.isfile(tmp_pngs[k]):
            continue
        webp_path = os.path.join(spec.OUT_DIR, spec.TEX_FILES[k])
        if os.path.isfile(webp_path):
            png_path = os.path.join(tex_dir, f"{k}.png")
            Image.open(webp_path).save(png_path, "PNG")
            tmp_pngs[k] = png_path
        else:
            missing.append(f"{k} ({webp_path})")

    if missing:
        raise FileNotFoundError(
            "Missing generated Ferrari 412P textures: " + ", ".join(missing)
        )
    return tmp_pngs


# ---------------- Cycles PBR Materials & Livery/Wheel Switching ----------------

def make_pbr_mat(
    name,
    png_path,
    rough=0.12,
    metal=0.05,
    coat=0.0,
    coat_rough=0.03,
    spec_ior=0.5,
    is_glass=False,
    glass_alpha=0.14,
    glass_rough=0.02,
    glass_ior=1.49,
    glass_tint=(0.95, 0.97, 1.0, 1.0),
    glass_fresnel_scale=0.82,
):
    """Create a rich Blender 5.3 Cycles Principled BSDF material (or thin-Fresnel clear Plexiglas)."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    out = nt.nodes.get("Material Output")

    if is_glass:
        # Physically accurate thin single-sided Plexiglas shader:
        #   - Transparent BSDF transmits underlying dual Carello chrome lamps / V12 stacks with zero lens warp
        #   - Glossy BSDF (Roughness=glass_rough) adds crisp specular sweep driven by backface-safe Fresnel (IOR=1.49)
        #   - Light Path (Is Shadow Ray) passes 100% of studio light straight onto interior reflectors & V12 engine!
        nt.links.clear()
        if bsdf is not None:
            nt.nodes.remove(bsdf)

        transp_cam = nt.nodes.new("ShaderNodeBsdfTransparent")
        transp_cam.inputs["Color"].default_value = glass_tint

        glossy = nt.nodes.new("ShaderNodeBsdfGlossy")
        glossy.inputs["Color"].default_value = (0.97, 0.985, 1.0, 1.0)
        glossy.inputs["Roughness"].default_value = glass_rough

        # Backface-safe IOR: frontface uses glass_ior (1.49), backface passes 1/glass_ior to cancel Cycles flip (zero TIR)
        geom = nt.nodes.new("ShaderNodeNewGeometry")
        ior_adj = nt.nodes.new("ShaderNodeMath")
        ior_adj.operation = "MULTIPLY_ADD"
        ior_adj.inputs[1].default_value = (1.0 / glass_ior) - glass_ior
        ior_adj.inputs[2].default_value = glass_ior
        nt.links.new(geom.outputs["Backfacing"], ior_adj.inputs[0])

        fresnel = nt.nodes.new("ShaderNodeFresnel")
        nt.links.new(ior_adj.outputs["Value"], fresnel.inputs["IOR"])

        fres_scale = nt.nodes.new("ShaderNodeMath")
        fres_scale.operation = "MULTIPLY"
        fres_scale.use_clamp = True
        fres_scale.inputs[1].default_value = glass_fresnel_scale
        nt.links.new(fresnel.outputs["Fac"], fres_scale.inputs[0])

        glass_mix = nt.nodes.new("ShaderNodeMixShader")
        nt.links.new(fres_scale.outputs["Value"], glass_mix.inputs["Fac"])
        nt.links.new(transp_cam.outputs["BSDF"], glass_mix.inputs[1])
        nt.links.new(glossy.outputs["BSDF"], glass_mix.inputs[2])

        transp_sh = nt.nodes.new("ShaderNodeBsdfTransparent")
        transp_sh.inputs["Color"].default_value = (0.985, 0.992, 1.0, 1.0)
        lp = nt.nodes.new("ShaderNodeLightPath")
        sh_mix = nt.nodes.new("ShaderNodeMixShader")
        nt.links.new(lp.outputs["Is Shadow Ray"], sh_mix.inputs["Fac"])
        nt.links.new(glass_mix.outputs["Shader"], sh_mix.inputs[1])
        nt.links.new(transp_sh.outputs["BSDF"], sh_mix.inputs[2])
        nt.links.new(sh_mix.outputs["Shader"], out.inputs["Surface"])
        return mat

    tn = nt.nodes.new("ShaderNodeTexImage")
    tn.image = bpy.data.images.load(png_path, check_existing=True)
    tn.name = "BaseTex"
    nt.links.new(tn.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = spec_ior
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = coat_rough
    return mat


def swap_mat_tex(mat, png_path, rough=None, metal=None, coat=None, coat_rough=None, spec_ior=None):
    """Switch BaseTex image and PBR response parameters on a Cycles material."""
    nt = mat.node_tree
    tn = nt.nodes.get("BaseTex")
    if tn is not None and png_path:
        tn.image = bpy.data.images.load(png_path, check_existing=True)
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf is not None:
        if rough is not None:
            bsdf.inputs["Roughness"].default_value = rough
        if metal is not None:
            bsdf.inputs["Metallic"].default_value = metal
        if coat is not None and "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = coat
        if coat_rough is not None and "Coat Roughness" in bsdf.inputs:
            bsdf.inputs["Coat Roughness"].default_value = coat_rough
        if spec_ior is not None and "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = spec_ior


def build_materials(tmp_pngs):
    """Create all 12 GT7-grade Cycles PBR materials for the 1967 Ferrari 412P."""
    return {
        "body": make_pbr_mat(
            "F412P_Body", tmp_pngs["body_weissblau"],
            rough=0.105, metal=0.03, coat=0.90, coat_rough=0.042, spec_ior=0.50,
        ),
        "details": make_pbr_mat(
            "F412P_Details", tmp_pngs["details"],
            rough=0.44, metal=0.16, coat=0.05, coat_rough=0.08, spec_ior=0.42,
        ),
        "chrome": make_pbr_mat(
            "F412P_Chrome", tmp_pngs["details"],
            rough=0.10, metal=0.97, coat=0.12, coat_rough=0.02, spec_ior=0.90,
        ),
        "interior": make_pbr_mat(
            "F412P_Interior", tmp_pngs["details"],
            rough=0.76, metal=0.04, coat=0.0, spec_ior=0.24,
        ),
        "lamp_front": make_pbr_mat(
            "F412P_LampFront", tmp_pngs["details"],
            rough=0.045, metal=0.84, coat=1.0, coat_rough=0.01, spec_ior=0.90,
        ),
        "lamp_red": make_pbr_mat(
            "F412P_LampRed", tmp_pngs["details"],
            rough=0.06, metal=0.06, coat=1.0, coat_rough=0.01, spec_ior=0.70,
        ),
        "tire": make_pbr_mat(
            "F412P_Tire", tmp_pngs["wheel_weissblau"],
            rough=0.82, metal=0.0, coat=0.0, spec_ior=0.18,
        ),
        # Default 'weissblau' wheels: sky-blue painted barrel + gold/bronze Campagnolo star + chrome spinner
        "rim_lip": make_pbr_mat(
            "F412P_RimLip", tmp_pngs["wheel_weissblau"],
            rough=0.14, metal=0.15, coat=0.85, coat_rough=0.025, spec_ior=0.55,
        ),
        "rim_star": make_pbr_mat(
            "F412P_RimStar", tmp_pngs["wheel_weissblau"],
            rough=0.28, metal=0.78, coat=0.08, coat_rough=0.06, spec_ior=0.60,
        ),
        "rim_chrome": make_pbr_mat(
            "F412P_RimChrome", tmp_pngs["wheel_weissblau"],
            rough=0.08, metal=0.97, coat=0.18, coat_rough=0.015, spec_ior=0.92,
        ),
        "glass": make_pbr_mat(
            "F412P_Glass", tmp_pngs["glass"],
            is_glass=True, glass_rough=0.02, glass_ior=1.49,
            glass_tint=(0.91, 0.95, 0.98, 1.0), glass_fresnel_scale=0.48,
        ),
        "headlight_glass": make_pbr_mat(
            "F412P_HeadlightGlass", tmp_pngs["glass"],
            is_glass=True, glass_rough=0.025, glass_ior=1.49,
            glass_tint=(0.985, 0.992, 1.0, 1.0), glass_fresnel_scale=0.44,
        ),
    }


def set_livery_and_wheels(mats, tmp_pngs, lid):
    """Switch body paint and Campagnolo wheel PBR finishes across all 5 authentic 412P liveries."""
    if lid == "weissblau":
        b_png = tmp_pngs["body_weissblau"]
        w_png = tmp_pngs["wheel_weissblau"]
        swap_mat_tex(mats["body"], b_png)
        swap_mat_tex(mats["tire"], w_png)
        # Gold/bronze magnesium star + royal-blue painted barrel + mirror chrome 3-ear spinner
        swap_mat_tex(mats["rim_star"], w_png, metal=0.78, rough=0.28, coat=0.08, coat_rough=0.06)
        swap_mat_tex(mats["rim_lip"], w_png, metal=0.15, rough=0.14, coat=0.85, coat_rough=0.025)
        swap_mat_tex(mats["rim_chrome"], w_png, metal=0.97, rough=0.08, coat=0.18, coat_rough=0.015)
    elif lid == "rotblau":
        b_png = tmp_pngs["body_rotblau"]
        w_png = tmp_pngs["wheel_rotblau"]
        swap_mat_tex(mats["body"], b_png)
        swap_mat_tex(mats["tire"], w_png)
        # Electric sky-blue star & barrel + mirror chrome 3-ear spinner
        swap_mat_tex(mats["rim_star"], w_png, metal=0.18, rough=0.16, coat=0.85, coat_rough=0.025)
        swap_mat_tex(mats["rim_lip"], w_png, metal=0.18, rough=0.16, coat=0.85, coat_rough=0.025)
        swap_mat_tex(mats["rim_chrome"], w_png, metal=0.97, rough=0.08, coat=0.18, coat_rough=0.015)
    elif lid == "rotweiss":
        b_png = tmp_pngs["body_rotweiss"]
        w_png = tmp_pngs["wheel_weissblau"]
        swap_mat_tex(mats["body"], b_png)
        swap_mat_tex(mats["tire"], w_png)
        # #22 White Roof: Gold/bronze magnesium star + royal-blue barrel + mirror chrome 3-ear spinner
        swap_mat_tex(mats["rim_star"], w_png, metal=0.78, rough=0.28, coat=0.08, coat_rough=0.06)
        swap_mat_tex(mats["rim_lip"], w_png, metal=0.15, rough=0.14, coat=0.85, coat_rough=0.025)
        swap_mat_tex(mats["rim_chrome"], w_png, metal=0.97, rough=0.08, coat=0.18, coat_rough=0.015)
    elif lid in ("rotgelb", "rot"):
        b_png = tmp_pngs["body_rotgelb" if lid == "rotgelb" else "body_rot"]
        w_png = tmp_pngs["wheel_rot"]
        swap_mat_tex(mats["body"], b_png)
        swap_mat_tex(mats["tire"], w_png)
        # Full satin Campagnolo magnesium-gold star AND deep-dish barrel + mirror chrome 3-ear spinner (#24/#21!)
        swap_mat_tex(mats["rim_star"], w_png, metal=0.78, rough=0.28, coat=0.08, coat_rough=0.06)
        swap_mat_tex(mats["rim_lip"], w_png, metal=0.78, rough=0.26, coat=0.10, coat_rough=0.04)
        swap_mat_tex(mats["rim_chrome"], w_png, metal=0.97, rough=0.08, coat=0.18, coat_rough=0.015)
    else:
        raise ValueError(f"Unknown Ferrari 412P livery id: {lid!r}")


# ---------------- OmegaSim Binary + JSON Export (auto + auto_perf k16) ----------------

def _is_identity_matrix(m):
    for r in range(4):
        for c in range(4):
            if abs(m[r][c] - (1.0 if r == c else 0.0)) > 1e-6:
                return False
    return True


def _extract_mesh_buffers(objs, depsgraph, decimate_ratio=None):
    """Extract OmegaSim (E float32[N,8], I uint16[M], teile) from Blender objects.

    Converts Blender (-X, +Z, +Y) back to OmegaSim (+X left, +Y up, +Z front),
    shifts gruppe='auto' by -spec.BODEN, and unit-normalizes gruppe='rad'.
    """
    ecken_all, idx_all, teile = [], [], []
    e0 = i0 = 0
    max_v = spec.MAX_VERTS_PER_PART

    for obj in objs:
        if obj is None or obj.type != "MESH":
            continue
        extra = json.loads(obj.get("os_extra", "{}"))
        if extra.get("skip_export"):
            continue
        is_rad = obj.get("os_gruppe") == "rad"
        uc, ud, uw = extra.get("unit_ctr"), extra.get("unit_diam"), extra.get("unit_wid")

        dec_mod = None
        if decimate_ratio is not None and decimate_ratio < 0.99:
            role = obj.get("os_rolle", "")
            if role not in ("glas", "scheinwerferglas", "scheinwerfer", "ruecklicht"):
                dec_mod = obj.modifiers.new("_TempLOD", "DECIMATE")
                dec_mod.ratio = decimate_ratio
                dec_mod.use_collapse_triangulate = True
                depsgraph.update()

        oe = obj.evaluated_get(depsgraph)
        me = oe.to_mesh()
        me.calc_loop_triangles()
        uv_layer = me.uv_layers.active.data if me.uv_layers.active else None
        cn_arr = (
            me.corner_normals
            if hasattr(me, "corner_normals") and len(me.corner_normals) == len(me.loops)
            else None
        )

        mw = oe.matrix_world
        use_xform = not _is_identity_matrix(mw)
        mw_n = mw.to_3x3().inverted_safe().transposed() if use_xform else None

        vert_map, verts, tris = {}, [], []
        for tri in me.loop_triangles:
            fi = []
            for li in tri.loops:
                lp = me.loops[li]
                v = me.vertices[lp.vertex_index]
                cn = cn_arr[li].vector if cn_arr is not None else (lp.normal if hasattr(lp, "normal") else v.normal)
                co = (mw @ v.co) if use_xform else v.co
                nrm = (mw_n @ cn).normalized() if use_xform else cn
                ax, ay, az = -co.x, co.z, co.y
                nx, ny, nz = -nrm.x, nrm.z, nrm.y
                if is_rad:
                    if uc is not None and ud is not None and uw is not None:
                        ax, ay, az = (ax - uc[0]) / uw, (ay - uc[1]) / ud, (az - uc[2]) / ud
                        nl = math.sqrt(nx * nx * uw * uw + ny * ny * ud * ud + nz * nz * ud * ud) + 1e-9
                        nx, ny, nz = nx * uw / nl, ny * ud / nl, nz * ud / nl
                else:
                    ay -= spec.BODEN
                u, vv = (uv_layer[li].uv[0], 1.0 - uv_layer[li].uv[1]) if uv_layer else (0.5, 0.5)
                key = (
                    lp.vertex_index,
                    int(round(nx * 400)), int(round(ny * 400)), int(round(nz * 400)),
                    int(round(u * 2000)), int(round(vv * 2000)),
                )
                vi = vert_map.get(key)
                if vi is None:
                    vi = len(verts)
                    vert_map[key] = vi
                    verts.append((ax, ay, az, nx, ny, nz, u, vv))
                fi.append(vi)
            if fi[0] != fi[1] and fi[1] != fi[2] and fi[0] != fi[2]:
                tris.extend(fi)

        oe.to_mesh_clear()
        if dec_mod is not None:
            obj.modifiers.remove(dec_mod)
            depsgraph.update()

        if not verts or not tris:
            continue

        def _append_part(part_name, v_list, i_list):
            nonlocal e0, i0
            E = np.asarray(v_list, dtype="<f4")
            I = np.asarray(i_list, dtype="<u2")
            ecken_all.append(E)
            idx_all.append(I)
            t = {
                "name": part_name,
                "rolle": obj.get("os_rolle", "karosserie"),
                "gruppe": obj.get("os_gruppe", "auto"),
                "tex": obj.get("os_tex", ""),
                "ecke0": int(e0),
                "ecken": int(len(E)),
                "index0": int(i0),
                "indizes": int(len(I)),
            }
            if "achse" in extra:
                t["achse"] = extra["achse"]
            teile.append(t)
            e0 += len(E)
            i0 += len(I)

        base_name = obj.get("os_name", obj.name)
        if len(verts) <= max_v:
            _append_part(base_name, verts, tris)
        else:
            tri_arr = np.asarray(tris, dtype=np.int32).reshape(-1, 3)
            chunk_idx = 0
            cur_map, cur_v, cur_i = {}, [], []
            for a, b, c in tri_arr:
                if len(cur_v) + 3 > max_v:
                    _append_part(f"{base_name}_{chunk_idx}", cur_v, cur_i)
                    chunk_idx += 1
                    cur_map, cur_v, cur_i = {}, [], []
                for idx_v in (int(a), int(b), int(c)):
                    nv = cur_map.get(idx_v)
                    if nv is None:
                        nv = len(cur_v)
                        cur_map[idx_v] = nv
                        cur_v.append(verts[idx_v])
                    cur_i.append(nv)
            if cur_i:
                _append_part(f"{base_name}_{chunk_idx}", cur_v, cur_i)

    E_tot = np.concatenate(ecken_all, axis=0)
    I_tot = np.concatenate(idx_all, axis=0)
    return E_tot, I_tot, teile


def _build_lichter_block(headlamps):
    """Build exact aufbau-local (y - spec.BODEN) light positions for front, tail & brake lights."""
    front = []
    hl = list(headlamps or [])
    if hl and any(float(p[0]) < -1e-4 for p in hl):
        # Already contains both +X and -X entries
        for i, p in enumerate(hl):
            rad = float(p[3]) if len(p) >= 4 else (0.10 if i < 2 else 0.085)
            front.append([
                round(float(p[0]), 3),
                round(float(p[1]) - spec.BODEN, 3),
                round(float(p[2]) + 0.025, 3),
                round(rad, 3),
            ])
    elif hl:
        # Positive-X lamp centers mirrored symmetrically across ±X
        for i, p in enumerate(hl[:2]):
            rad = float(p[3]) if len(p) >= 4 else (0.10 if i == 0 else 0.085)
            px = abs(float(p[0]))
            py = round(float(p[1]) - spec.BODEN, 3)
            pz = round(float(p[2]) + 0.025, 3)
            front.append([round(px, 3), py, pz, round(rad, 3)])
            front.append([round(-px, 3), py, pz, round(rad, 3)])
    else:
        # Analytic fallback inside the V5 teardrop headlight recesses
        for px, py_w, pz, rad in ((0.732, 0.505, 1.655, 0.088), (0.695, 0.375, 1.845, 0.072)):
            py = round(py_w - spec.BODEN, 3)
            front.append([round(px, 3), py, round(pz, 3), rad])
            front.append([round(-px, 3), py, round(pz, 3), rad])

    tl_x = round(spec.TAILLIGHT_UPPER_X, 3)
    tl_y = round(spec.TAILLIGHT_UPPER_Y - spec.BODEN, 3)
    tl_z = round(spec.Z_TAIL + 0.035, 3)
    return {
        "front": front,
        "rueck": [
            [tl_x, tl_y, tl_z, 0.09],
            [-tl_x, tl_y, tl_z, 0.09],
        ],
        "brems": [
            [tl_x, tl_y, tl_z, 0.12],
            [-tl_x, tl_y, tl_z, 0.12],
        ],
    }


def export_omegasim(objs, headlamps):
    """Export auto.bin, auto.json, k16-packed auto_perf.bin/json, shadow.png & LIZENZ.txt."""
    os.makedirs(spec.OUT_DIR, exist_ok=True)
    depsgraph = bpy.context.evaluated_depsgraph_get()

    E_full, I_full, teile_full = _extract_mesh_buffers(objs, depsgraph, decimate_ratio=None)
    E_perf, I_perf, teile_perf = _extract_mesh_buffers(objs, depsgraph, decimate_ratio=0.52)

    with open(os.path.join(spec.OUT_DIR, "auto.bin"), "wb") as f:
        f.write(E_full.tobytes())
        f.write(I_full.tobytes())
    with open(os.path.join(spec.OUT_DIR, "auto_perf.bin"), "wb") as f:
        f.write(E_perf.tobytes())
        f.write(I_perf.tobytes())

    livree_block = {
        "paint": "ferrari412p_body_weissblau.webp",
        "list": [
            {
                "id": "weissblau",
                "name": "Weiß / Blau #25",
                "tex": "ferrari412p_body_weissblau.webp",
                "vorschau": "vorschau.webp",
            },
            {
                "id": "rotblau",
                "name": "Rot / Blau #26",
                "tex": "ferrari412p_body_rotblau.webp",
                "vorschau": "vorschau_rotblau.webp",
                "radTex": {
                    "ferrari412p_wheel_weissblau.webp": "ferrari412p_wheel_rotblau.webp",
                },
            },
            {
                "id": "rotweiss",
                "name": "Rot / Weiß #22",
                "tex": "ferrari412p_body_rotweiss.webp",
                "vorschau": "vorschau_rotweiss.webp",
            },
            {
                "id": "rotgelb",
                "name": "Rot / Gelb #24",
                "tex": "ferrari412p_body_rotgelb.webp",
                "vorschau": "vorschau_rotgelb.webp",
                "radTex": {
                    "ferrari412p_wheel_weissblau.webp": "ferrari412p_wheel_rot.webp",
                },
            },
            {
                "id": "rot",
                "name": "Rosso Corsa",
                "tex": "ferrari412p_body_rot.webp",
                "vorschau": "vorschau_rot.webp",
                "radTex": {
                    "ferrari412p_wheel_weissblau.webp": "ferrari412p_wheel_rot.webp",
                },
            },
        ],
    }

    physik_block = {
        "masse": 850.0,
        "schwerpunktHoehe": 0.24,
        "radstand": round(spec.WHEELBASE, 4),
        "a": 1.28,
        "b": 1.12,
        "vorderachse": spec.Z_FRONT_AXLE,
        "hinterachse": spec.Z_REAR_AXLE,
        "laenge": spec.CAR_LEN,
        "breite": spec.CAR_WIDTH,
        "hoehe": spec.CAR_HEIGHT,
        "massenVerteilung": 0.67,
        "lenkGrad": 39.0,
        "bremsVorn": 0.56,
        "cx": 0.41,
        "stirnflaeche": 1.40,
        "auftriebVorn": 0.22,
        "auftriebHinten": 0.36,
        "fluegelVorn": 0.12,
        "fluegelHinten": 0.26,
        "leerlauf": 1400.0,
        "begrenzer": 8200.0,
        "reifen": {
            "vorn": {
                "radius": round(spec.FRONT_R, 4),
                "breite": spec.FRONT_W,
                "spur": round(spec.FRONT_X * 2.0, 4),
                "bodenfreiheit": spec.BODEN,
                "mu": 1.24,
            },
            "hinten": {
                "radius": round(spec.REAR_R, 4),
                "breite": spec.REAR_W,
                "spur": round(spec.REAR_X * 2.0, 4),
                "bodenfreiheit": spec.BODEN,
                "mu": 1.24,
            },
        },
        "gefedert": 775.0,
        "feder": {
            "vorn": {
                "k": 198000.0,
                "druck": 13200.0,
                "zug": 19800.0,
                "weg": 0.06,
                "stab": 79000.0,
            },
            "hinten": {
                "k": 216000.0,
                "druck": 14200.0,
                "zug": 21200.0,
                "weg": 0.06,
                "stab": 65000.0,
            },
        },
    }

    lichter_block = _build_lichter_block(headlamps)

    steckbrief_block = {
        "charakter": {
            "de": (
                "Legendärer 1967er Langstrecken-Prototyp mit skulpturaler Pininfarina-Karosserie, "
                "tief geschnittener Front, gläserner Heckhaube über 12 offenen V12-Ansaugtrichtern, "
                "Entenbürzel-Heck mit vier weißen Keramik-Endrohren und 5-Speichen-Campagnolo-Magnesiumfelgen."
            ),
            "en": (
                "Iconic 1967 endurance sports prototype with voluptuous Pininfarina coachwork, "
                "sculpted pontoon fenders, clear Plexiglas canopy over 12 brass V12 velocity stacks, "
                "ducktail Kamm rear with quad white-ceramic exhausts, and 5-spoke Campagnolo magnesium wheels."
            ),
            "es": (
                "Legendario prototipo de resistencia de 1967 con carrocería escultórica Pininfarina, "
                "aletas delanteras redondeadas, cubierta transparente sobre 12 trompetas V12 de latón, "
                "cola ducktail con cuatro escapes cerámicos blancos y llantas Campagnolo de magnesio de 5 radios."
            ),
        },
        "motor": {
            "de": "4,0 l Colombo V12 Sauger (ca. 420 PS)",
            "en": "4.0 L Colombo V12 NA (~420 hp)",
            "es": "4,0 L Colombo V12 atmosférico (~420 CV)",
        },
    }

    # Aufbau-local driver eye (OmegaSim adds boden at runtime: 0.700 + 0.045 = 0.745 == spec.VR_EYE[1])
    vr_eye_local = [
        round(spec.VR_EYE[0], 4),
        round(spec.VR_EYE[1] - spec.BODEN, 4),
        round(spec.VR_EYE[2], 4),
    ]
    # Live 3D mirror camera anchors (world Y; M sits unobstructed above ducktail)
    spiegel3d_block = {
        "L": {
            "pos": [round(spec.MIRROR_L_POS[0], 4), round(spec.MIRROR_L_POS[1], 4), round(spec.MIRROR_L_POS[2], 4)],
            "yaw": 14.0,
        },
        "R": {
            "pos": [round(spec.MIRROR_R_POS[0], 4), round(spec.MIRROR_R_POS[1], 4), round(spec.MIRROR_R_POS[2], 4)],
            "yaw": -14.0,
        },
        "M": {
            "pos": [0.0, round(max(0.88, spec.MIRROR_M_POS[1]), 4), round(spec.Z_TAIL + 0.032, 4)],
            "yaw": 0.0,
        },
    }

    quelle_txt = "Eigenbau in Blender 5.3 (tools/blender_ferrari412p.py) nach 1967er Ferrari-412P-Referenzfotos"
    lizenz_txt = "AGPL-3.0 (eigenes OmegaSim-Modell, siehe LIZENZ.txt)"

    meta_full = {
        "name": "Ferrari 412P",
        "kennung": "ferrari412p",
        "quelle": quelle_txt,
        "lizenz": lizenz_txt,
        "koordinaten": "m; +x links, +y oben, +z vorn",
        "ecken": int(len(E_full)),
        "indizes": int(len(I_full)),
        "indexAb": int(E_full.nbytes),
        "schritt": 32,
        "schatten": "shadow.png",
        "lichter": lichter_block,
        "haube": {"vor": 1.08, "hoch": 0.78},
        "glas": {"alpha": 0.22, "tint": [0.72, 0.82, 0.88], "glanz": 0.95},
        "physik": physik_block,
        "teile": teile_full,
        "perf": "auto_perf",
        "livree": livree_block,
        "steckbrief": steckbrief_block,
        "vr_eye": vr_eye_local,
        "spiegel3d": spiegel3d_block,
        "cockpitFov": 66,
        "cockpitAusblenden": ["INT_Shell"],
    }

    # auto_perf.json MUST NOT contain "haube" (verified by tools/kamera_audit.py!)
    meta_perf = {
        "name": "Ferrari 412P",
        "kennung": "ferrari412p",
        "quelle": quelle_txt,
        "lizenz": lizenz_txt,
        "koordinaten": "m; +x links, +y oben, +z vorn",
        "ecken": int(len(E_perf)),
        "indizes": int(len(I_perf)),
        "indexAb": int(E_perf.nbytes),
        "schritt": 32,
        "schatten": "shadow.png",
        "lichter": lichter_block,
        "glas": {"alpha": 0.22, "tint": [0.72, 0.82, 0.88], "glanz": 0.95},
        "physik": physik_block,
        "teile": teile_perf,
        "livree": livree_block,
        "steckbrief": steckbrief_block,
        "vr_eye": vr_eye_local,
        "spiegel3d": spiegel3d_block,
        "cockpitFov": 66,
        "cockpitAusblenden": ["INT_Shell"],
    }

    with open(os.path.join(spec.OUT_DIR, "auto.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_full, f, ensure_ascii=False, indent=1)
    with open(os.path.join(spec.OUT_DIR, "auto_perf.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_perf, f, ensure_ascii=False, indent=1)

    # Automatically quantize & verify auto_perf.bin to k16 format (14 bytes/vert) via bin_kompakt
    bin_kompakt.ordner(spec.OUT_DIR, zurueck=False)

    # Soft ground contact shadow PNG
    im = Image.new("RGBA", (256, 512), (0, 0, 0, 0))
    ImageDraw.Draw(im).rounded_rectangle([24, 20, 232, 492], radius=58, fill=(0, 0, 0, 215))
    im.filter(ImageFilter.GaussianBlur(18)).save(os.path.join(spec.OUT_DIR, "shadow.png"))

    with open(os.path.join(spec.OUT_DIR, "LIZENZ.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write(
            "Ferrari 412P (1967, ferrari412p)\n"
            "Eigenbau fuer OmegaSim in Blender 5.3 (tools/blender_ferrari412p.py & tools/ferrari412p/*)\n"
            "nach historischen 1967er Ferrari-412P-Referenzfotos.\n"
            "Lackierungen: Weiss / Blau #25 (Standard), Rot / Blau #26, Rot / Weiss #22 (weisses Dach), Rot / Gelb #24 (gelber Streifen) und Rosso Corsa.\n"
            "Lizenz: AGPL-3.0 (wie OmegaSim).\n"
        )

    print(
        f"FERRARI 412P EXPORT (auto):      {len(E_full)} verts, "
        f"{len(I_full)//3} tris, {len(teile_full)} parts"
    )
    print(
        f"FERRARI 412P EXPORT (auto_perf): {len(E_perf)} verts, "
        f"{len(I_perf)//3} tris, {len(teile_perf)} parts [k16]"
    )


# ---------------- Gran Turismo 7 Cycles Studio & 10-Angle Visual Proof Suite ----------------

def _look_at(obj, tgt):
    obj.rotation_euler = (Vector(tgt) - obj.location).to_track_quat("-Z", "Y").to_euler()


def _setup_studio_scene(samples=48):
    """Configure GPU CUDA Cycles GT7 Brand Central studio lighting, AgX color management, floor & camera."""
    scene = bpy.context.scene
    dev = cycles_utils.setup_cycles(scene, samples=samples, use_denoise=True, prefer_gpu=True)
    scene.cycles.max_bounces = 8
    scene.cycles.glossy_bounces = 4
    scene.cycles.transmission_bounces = 6
    scene.cycles.transparent_max_bounces = 8
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = -0.15

    # Smooth automotive studio cyclorama dome: rich ambient fill & silky curved horizon sheen
    # without blowing out Rosso Corsa or Ivory White highlights!
    world = bpy.data.worlds.new("F412PStudioWorld")
    scene.world = world
    if not world.use_nodes:
        world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sp = nt.nodes.new("ShaderNodeSeparateXYZ")
    rm = nt.nodes.new("ShaderNodeValToRGB")
    rm.color_ramp.elements[0].position = 0.0
    rm.color_ramp.elements[0].color = (0.14, 0.15, 0.17, 1.0)
    e_hor = rm.color_ramp.elements.new(0.46)
    e_hor.color = (0.32, 0.34, 0.38, 1.0)
    e_sky = rm.color_ramp.elements.new(0.58)
    e_sky.color = (0.60, 0.63, 0.68, 1.0)
    rm.color_ramp.elements[-1].position = 1.0
    rm.color_ramp.elements[-1].color = (0.44, 0.48, 0.54, 1.0)
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(tc.outputs["Generated"], sp.inputs["Vector"])
    nt.links.new(sp.outputs["Z"], rm.inputs["Fac"])
    nt.links.new(rm.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 0.90
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    # Large, high, low-radiance elliptical GT7 studio scrims (<= 5 W/sr/m2 peak surface radiance):
    # produces silky liquid clearcoat flow lines over deep Rosso Corsa & #26 hood roundel with ZERO
    # blown-out solid white glare strips! Utility accent fills use visible_glossy=False.
    lights = {}
    for name, loc, tgt, en, sx_l, sy_l, col, spread_deg, vis_glossy in (
        ("OverheadScrim",   (0.0,  -0.15, 5.80), (0.0,  -0.15, 0.48), 310, 3.60, 7.20, (1.00, 0.99, 0.97), 125.0, True),
        ("KeyFrontLeft",    (-5.6,  5.40, 4.20), (0.0,   0.10, 0.44), 320, 6.20, 4.20, (1.00, 0.97, 0.92), 115.0, True),
        ("FillFrontRight",  (5.8,   5.00, 4.10), (0.0,   0.05, 0.44), 250, 6.40, 4.20, (0.92, 0.96, 1.00), 120.0, True),
        ("RearRimKey",      (2.4,  -6.40, 4.30), (0.0,  -1.10, 0.50), 280, 6.00, 3.60, (0.98, 0.99, 1.00), 115.0, True),
        ("RearBayFill",     (-1.8, -5.00, 1.35), (0.0,  -1.95, 0.42), 120, 3.20, 1.60, (0.97, 0.98, 1.00), 110.0, False),
        ("WheelAccentLeft", (-4.4, -1.10, 0.85), (-0.74,-1.22, 0.34),  70, 2.00, 1.30, (1.00, 0.99, 0.96), 105.0, False),
    ):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.shape = "ELLIPSE"
        ld.energy = en
        ld.size = sx_l
        ld.size_y = sy_l
        ld.color = col
        if hasattr(ld, "spread"):
            ld.spread = math.radians(spread_deg)
        lo = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(lo)
        lo.location = loc
        if hasattr(lo, "visible_glossy"):
            lo.visible_glossy = vis_glossy
        _look_at(lo, tgt)
        lights[name] = lo

    # Neutral matte studio floor (doubles as 3D perspective Cycles shadow catcher during vorschau previews!)
    bpy.ops.mesh.primitive_plane_add(size=50.0, location=(0.0, 0.0, 0.0))
    floor = bpy.context.active_object
    fm = bpy.data.materials.new("F412PFloor")
    if not fm.use_nodes:
        fm.use_nodes = True
    fb = fm.node_tree.nodes.get("Principled BSDF")
    fb.inputs["Base Color"].default_value = (0.22, 0.23, 0.25, 1.0)
    fb.inputs["Roughness"].default_value = 0.64
    if "Specular IOR Level" in fb.inputs:
        fb.inputs["Specular IOR Level"].default_value = 0.35
    floor.data.materials.append(fm)

    cd = bpy.data.cameras.new("Cam")
    cd.clip_start = 0.03
    cd.clip_end = 200.0
    cam = bpy.data.objects.new("Cam", cd)
    scene.collection.objects.link(cam)
    scene.camera = cam
    return scene, cam, cd, floor, lights, dev


def _shoot(scene, cam, cd, path, loc, tgt, lens, w, h, transp=False, samples=48):
    scene.cycles.samples = samples
    cd.lens = lens
    cam.location = loc
    _look_at(cam, tgt)
    scene.render.resolution_x = w
    scene.render.resolution_y = h
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = transp
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA" if transp else "RGB"
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def render_previews_and_exterior_proofs(mats, tmp_pngs, proof_dir, samples=48, skip_proofs=False, skip_cockpit=False):
    """Render all 3 unified garage vorschau*.webp files + angles 01..09 of the GT7 Visual Audit Suite."""
    scene, cam, cd, floor, lights, dev = _setup_studio_scene(samples=samples)
    preview_samples = max(24, min(samples, 56))
    floor_bsdf = floor.data.materials[0].node_tree.nodes.get("Principled BSDF")

    def render_vorschau(out_webp_path):
        # True 3D perspective Cycles shadow catcher on z=0: plants all 4 tires firmly onto
        # exact contact shadows with zero floating gap under the rear wheel!
        floor.hide_render = False
        floor.is_shadow_catcher = True
        if floor_bsdf is not None:
            floor_bsdf.inputs["Base Color"].default_value = (0.62, 0.64, 0.67, 1.0)
            floor_bsdf.inputs["Roughness"].default_value = 0.88
            if "Specular IOR Level" in floor_bsdf.inputs:
                floor_bsdf.inputs["Specular IOR Level"].default_value = 0.15
        for aux_name in ("RearBayFill", "WheelAccentLeft"):
            if aux_name in lights:
                lights[aux_name].hide_render = True
        scene.view_settings.exposure = -0.15

        ptmp = os.path.join(tempfile.gettempdir(), "ferrari412p_prev.png")
        _shoot(
            scene, cam, cd, ptmp,
            (-5.05, 4.30, 1.24), (0.0, 0.0, 0.42),
            50.0, 640, 360, transp=True, samples=preview_samples,
        )
        rgba = Image.open(ptmp).convert("RGBA")
        # Gently trim far-field denoiser alpha dust on shadow-catcher background while tightening tire contact shadow
        arr = np.asarray(rgba, dtype=np.float32).copy()
        is_shadow = (arr[:, :, 3] < 245.0) & (arr[:, :, :3].max(axis=2) <= 6.0)
        a_sh = np.clip((arr[:, :, 3] - 5.0) / 250.0, 0.0, 1.0)
        a_sh = np.clip(np.power(a_sh, 0.88) * 255.0, 0.0, 215.0)
        arr[:, :, 3] = np.where(is_shadow, a_sh, arr[:, :, 3])
        rgba_clean = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")
        vorschau_bilder.auf_hintergrund(rgba_clean).save(out_webp_path, "WEBP", quality=88, method=6)
        try:
            os.remove(ptmp)
        except OSError:
            pass

    # 1. Unified Studio Garage Previews for all 5 liveries
    for lid, out_fn in (
        ("weissblau", "vorschau.webp"),
        ("rotblau",   "vorschau_rotblau.webp"),
        ("rotweiss",  "vorschau_rotweiss.webp"),
        ("rotgelb",   "vorschau_rotgelb.webp"),
        ("rot",       "vorschau_rot.webp"),
    ):
        set_livery_and_wheels(mats, tmp_pngs, lid)
        render_vorschau(os.path.join(spec.OUT_DIR, out_fn))

    # 2. Gran Turismo 7 10-Angle Visual Audit Suite (exterior angles 01..09; angle 10 rendered in cockpit pass!)
    if proof_dir and not skip_proofs:
        os.makedirs(proof_dir, exist_ok=True)
        # Restore full studio dark-charcoal floor & utility fills for the 10-angle audit suite
        floor.hide_render = False
        floor.is_shadow_catcher = False
        if floor_bsdf is not None:
            floor_bsdf.inputs["Base Color"].default_value = (0.22, 0.23, 0.25, 1.0)
            floor_bsdf.inputs["Roughness"].default_value = 0.64
            if "Specular IOR Level" in floor_bsdf.inputs:
                floor_bsdf.inputs["Specular IOR Level"].default_value = 0.35
        for aux_name in ("RearBayFill", "WheelAccentLeft"):
            if aux_name in lights:
                lights[aux_name].hide_render = False
        scene.view_settings.exposure = -0.16
        W, H = 1024, 640

        # Angles 01..05: Weiss / Blau #25 (gold star + sky-blue barrel + chrome spinner)
        set_livery_and_wheels(mats, tmp_pngs, "weissblau")

        # 01: Front 3/4 hero (matches Photo 6)
        _shoot(scene, cam, cd, os.path.join(proof_dir, "01_weissblau_front34.png"),
               (-4.70, 4.35, 0.94), (0.0, 0.05, 0.44), 48.0, W, H, samples=samples)

        # 02: Rear 3/4 hero (matches Photo 7)
        _shoot(scene, cam, cd, os.path.join(proof_dir, "02_weissblau_rear34.png"),
               (-4.60, -4.40, 1.04), (0.0, -0.10, 0.45), 48.0, W, H, samples=samples)

        # 03: Dead-on level side profile (matches real Le Mans #26 p13 — nose RIGHT, tail LEFT)
        _shoot(scene, cam, cd, os.path.join(proof_dir, "03_weissblau_side.png"),
               (10.20, 0.0, 0.48), (0.0, 0.0, 0.48), 72.0, W, H, samples=samples)

        # 04: Dead-on rear tail, spare tire, straps, wire mesh, Carello lamps, quad exhausts (Photo 5)
        _shoot(scene, cam, cd, os.path.join(proof_dir, "04_weissblau_rear_deadon.png"),
               (0.0, -6.20, 0.62), (0.0, -1.70, 0.46), 60.0, W, H, samples=samples)

        # 05: Dead-on level front nose valley, pontoon fenders, outboard headlamps, mirrors (p14)
        _shoot(scene, cam, cd, os.path.join(proof_dir, "05_weissblau_front_deadon.png"),
               (0.0, 6.50, 0.52), (0.0, 1.60, 0.46), 64.0, W, H, samples=samples)

        # 06: Rot / Blau #26 front 3/4 with electric sky-blue Campagnolo wheels (Photo 12)
        set_livery_and_wheels(mats, tmp_pngs, "rotblau")
        _shoot(scene, cam, cd, os.path.join(proof_dir, "06_rotblau_front34.png"),
               (4.65, 4.30, 0.94), (0.0, 0.05, 0.44), 48.0, W, H, samples=samples)

        # 07: Rosso Corsa pure paint + gold/polished wheels + high rear 3/4 into clear V12 canopy
        set_livery_and_wheels(mats, tmp_pngs, "rot")
        _shoot(scene, cam, cd, os.path.join(proof_dir, "07_rot_rear34_high.png"),
               (3.65, -4.45, 2.05), (0.0, -0.35, 0.48), 48.0, W, H, samples=samples)

        # 08: Close-up Campagnolo 5-spoke rear deep-dish wheel, 3-ear spinner, brake disc & sidewall
        set_livery_and_wheels(mats, tmp_pngs, "weissblau")
        _shoot(scene, cam, cd, os.path.join(proof_dir, "08_closeup_wheel_campagnolo.png"),
               (-3.26, -2.14, 0.51), (-0.78, -1.22, 0.35), 68.0, W, H, samples=samples)

        # 09: Close-up looking straight into the clear rear canopy at 12 brass V12 stacks & red cam covers
        _shoot(scene, cam, cd, os.path.join(proof_dir, "09_closeup_v12_engine.png"),
               (1.15, -2.45, 1.72), (0.0, -1.12, 0.54), 58.0, W, H, samples=samples)

        # 11: Rot / Weiss #22 (White Roof) front 3/4 high hero
        set_livery_and_wheels(mats, tmp_pngs, "rotweiss")
        _shoot(scene, cam, cd, os.path.join(proof_dir, "11_rotweiss_front34.png"),
               (-4.60, 4.15, 1.55), (0.0, 0.05, 0.44), 48.0, W, H, samples=samples)

        # 12: Rot / Gelb #24 (Yellow Center Stripe) front 3/4 + rear 3/4 + dead-on side!
        set_livery_and_wheels(mats, tmp_pngs, "rotgelb")
        _shoot(scene, cam, cd, os.path.join(proof_dir, "12_rotgelb_front34.png"),
               (-4.70, 4.35, 1.05), (0.0, 0.05, 0.44), 48.0, W, H, samples=samples)
        _shoot(scene, cam, cd, os.path.join(proof_dir, "13_rotgelb_rear34.png"),
               (-4.55, -4.35, 1.08), (0.0, -0.10, 0.45), 48.0, W, H, samples=samples)
        _shoot(scene, cam, cd, os.path.join(proof_dir, "14_rotgelb_side.png"),
               (-10.20, 0.0, 0.46), (0.0, 0.0, 0.46), 72.0, W, H, samples=samples)

        # 15 & 16: Full-Color Dead-On Top-Down Ortho Studio Views (#25 Weiss/Blau & #24 Rot/Gelb!)
        cd.type = "ORTHO"
        cd.ortho_scale = 5.00
        cam.location = (0.0, 0.05, 12.0)
        cam.rotation_euler = (0.0, 0.0, -math.pi * 0.5)
        scene.render.resolution_x = 1280
        scene.render.resolution_y = 720
        scene.cycles.samples = samples
        set_livery_and_wheels(mats, tmp_pngs, "weissblau")
        scene.render.filepath = os.path.join(proof_dir, "15_topdown_weissblau.png")
        bpy.ops.render.render(write_still=True)
        set_livery_and_wheels(mats, tmp_pngs, "rotgelb")
        scene.render.filepath = os.path.join(proof_dir, "16_topdown_rotgelb.png")
        bpy.ops.render.render(write_still=True)
        cd.type = "PERSP"

        # 10 fallback ONLY when --skip-cockpit is set (otherwise cockpit pass renders the full VR cockpit!)
        if skip_cockpit:
            eye_bl = spec.to_bl((spec.DRIVER_X, spec.VR_EYE[1] + 0.04, spec.VR_EYE[2] - 0.12))
            tgt_bl = spec.to_bl((spec.DRIVER_X * 0.85, spec.WHEEL_PIVOT[1] + 0.02, spec.WHEEL_PIVOT[2] + 0.35))
            _shoot(scene, cam, cd, os.path.join(proof_dir, "10_closeup_cockpit_vr.png"),
                   tuple(eye_bl), tuple(tgt_bl), 24.0, W, H, samples=samples)

    print(f"Ferrari 412P Cycles exterior studio renders complete on {dev}")
    return dev


def _render_cockpit_fallback_proof(out_path, samples=48):
    """Fallback driver-POV Cycles render if cockpit.build_and_export_cockpit did not write the proof PNG."""
    scene = bpy.context.scene
    cycles_utils.setup_cycles(scene, samples=samples, use_denoise=True, prefer_gpu=True)
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    if scene.world is None:
        w = bpy.data.worlds.new("CockpitFallbackWorld")
        scene.world = w
        w.use_nodes = True
        bg = w.node_tree.nodes.get("Background")
        if bg is not None:
            bg.inputs["Color"].default_value = (0.35, 0.38, 0.42, 1.0)
            bg.inputs["Strength"].default_value = 0.85

    has_light = any(o.type == "LIGHT" for o in scene.objects)
    if not has_light:
        ld = bpy.data.lights.new("CkKey", type="AREA")
        ld.energy = 65.0
        ld.size = 1.2
        lo = bpy.data.objects.new("CkKey", ld)
        scene.collection.objects.link(lo)
        lo.location = tuple(spec.to_bl((spec.DRIVER_X - 0.25, 0.92, 0.05)))
        _look_at(lo, tuple(spec.to_bl((spec.DRIVER_X, spec.WHEEL_PIVOT[1], spec.WHEEL_PIVOT[2] + 0.25))))

    cd = bpy.data.cameras.new("CkProofCam")
    cd.clip_start = 0.02
    cam = bpy.data.objects.new("CkProofCam", cd)
    scene.collection.objects.link(cam)
    scene.camera = cam

    eye_bl = spec.to_bl((spec.DRIVER_X, spec.VR_EYE[1] + 0.03, spec.VR_EYE[2] - 0.14))
    tgt_bl = spec.to_bl((spec.DRIVER_X * 0.88, spec.WHEEL_PIVOT[1] + 0.01, spec.WHEEL_PIVOT[2] + 0.35))
    _shoot(scene, cam, cd, out_path, tuple(eye_bl), tuple(tgt_bl), 24.0, 1024, 640, samples=samples)


def run_cockpit_pipeline(proof_dir, samples=48, skip_proofs=False):
    """Build & export the 1967 Ferrari 412P VR cockpit in a fresh Blender scene."""
    cycles_utils.clear_scene()
    cockpit_proof_path = (
        os.path.join(proof_dir, "10_closeup_cockpit_vr.png")
        if (proof_dir and not skip_proofs)
        else None
    )
    if cockpit_proof_path:
        os.makedirs(proof_dir, exist_ok=True)

    fn = cockpit.build_and_export_cockpit
    sig = inspect.signature(fn)
    kwargs = {}
    if "render_proof_path" in sig.parameters:
        kwargs["render_proof_path"] = cockpit_proof_path
    if "samples" in sig.parameters:
        kwargs["samples"] = samples
    fn(spec.OUT_DIR, **kwargs)

    # Ensure cockpit.bin is cleanly k16-packed (safe no-op if cockpit.py already packed it)
    if (
        os.path.isfile(os.path.join(spec.OUT_DIR, "cockpit.json"))
        and os.path.isfile(os.path.join(spec.OUT_DIR, "cockpit.bin"))
    ):
        bin_kompakt.ordner_cockpit(spec.OUT_DIR, zurueck=False)

    # Guarantee tile 10 exists for the 2x5 contact sheet
    if cockpit_proof_path and not os.path.isfile(cockpit_proof_path):
        _render_cockpit_fallback_proof(cockpit_proof_path, samples=samples)


def _load_font(size):
    for cand in (
        "C:/Windows/Fonts/segoeui.ttf",
        "C:/Windows/Fonts/arial.ttf",
        "C:/Windows/Fonts/consola.ttf",
    ):
        if os.path.isfile(cand):
            try:
                return ImageFont.truetype(cand, size)
            except OSError:
                pass
    return ImageFont.load_default()


def stitch_contact_sheet(proof_dir):
    """Stitch all 10 audit renders into a high-resolution 2x5 contact sheet (audit_412p_10angles.jpg)."""
    cols, rows = 2, 5
    tile_w, tile_h = 960, 600
    cap_h = 36
    pad = 16
    header_h = 62

    sheet_w = pad + cols * (tile_w + pad)
    sheet_h = header_h + pad + rows * (tile_h + cap_h + pad)
    sheet = Image.new("RGB", (sheet_w, sheet_h), (20, 22, 26))
    draw = ImageDraw.Draw(sheet)

    font_hdr = _load_font(28)
    font_cap = _load_font(19)
    draw.rectangle([0, 0, sheet_w, header_h], fill=(28, 31, 38))
    draw.text(
        (pad + 4, 15),
        "1967 FERRARI 412P — 10-ANGLE GRAN TURISMO 7 VISUAL AUDIT SHEET",
        fill=(242, 244, 248),
        font=font_hdr,
    )

    present = 0
    for idx, (fname, caption) in enumerate(AUDIT_ANGLES):
        r = idx // cols
        c = idx % cols
        x0 = pad + c * (tile_w + pad)
        y0 = header_h + pad + r * (tile_h + cap_h + pad)

        fpath = os.path.join(proof_dir, fname)
        if os.path.isfile(fpath):
            tile = Image.open(fpath).convert("RGB").resize((tile_w, tile_h), Image.LANCZOS)
            sheet.paste(tile, (x0, y0))
            present += 1
        else:
            draw.rectangle([x0, y0, x0 + tile_w, y0 + tile_h], fill=(42, 24, 26), outline=(140, 50, 50), width=2)
            draw.text((x0 + 24, y0 + tile_h // 2 - 12), f"MISSING: {fname}", fill=(255, 160, 160), font=font_cap)

        draw.rectangle([x0, y0 + tile_h, x0 + tile_w, y0 + tile_h + cap_h], fill=(32, 35, 42))
        draw.text((x0 + 12, y0 + tile_h + 7), caption, fill=(230, 234, 240), font=font_cap)

    out_jpg = os.path.join(proof_dir, "audit_412p_10angles.jpg")
    sheet.save(out_jpg, "JPEG", quality=94, optimize=True)
    print(f"Stitched 2x5 audit contact sheet ({present}/10 tiles) -> {out_jpg}")
    return out_jpg


# ---------------- CLI Entrypoint ----------------

def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser(
        description="Build, export & Cycles-render the 1967 Ferrari 412P for OmegaSim."
    )
    ap.add_argument("--proof-dir", default="", help="Output directory for 10-angle visual audit & 2x5 sheet")
    ap.add_argument("--skip-cockpit", action="store_true", help="Skip VR cockpit build/export for fast iteration")
    ap.add_argument("--skip-proofs", action="store_true", help="Skip 10-angle proof suite (still renders vorschau*.webp)")
    ap.add_argument("--samples", type=int, default=48, help="Cycles sample count (default: 48)")
    return ap.parse_args(argv)


def main():
    t0 = time.perf_counter()
    args = parse_args()

    os.makedirs(spec.OUT_DIR, exist_ok=True)
    cycles_utils.clear_scene()

    with tempfile.TemporaryDirectory(prefix="f412p_tex_") as tex_dir:
        tmp_pngs = generate_all_assets_textures(tex_dir)
        mats = build_materials(tmp_pngs)

        # Build modular 3D exterior geometry
        body_objs, bvh_ref_obj, anchors = body.build_body(mats, spec.TEX_FILES)
        if bvh_ref_obj is not None:
            bvh_ref_obj.hide_render = True
            bvh_ref_obj.hide_viewport = True

        mech_objs, headlamps = mechanics.build_mechanics(mats, spec.TEX_FILES, anchors)
        wheel_objs = wheels.build_wheels(mats, spec.TEX_FILES)
        objs = list(body_objs) + list(mech_objs) + list(wheel_objs)

        # Export auto.bin, auto.json, k16 auto_perf.bin/json, shadow.png & LIZENZ.txt
        export_omegasim(objs, headlamps)

        # Render all 3 unified garage previews + exterior visual audit angles 01..09
        render_previews_and_exterior_proofs(
            mats,
            tmp_pngs,
            args.proof_dir,
            samples=args.samples,
            skip_proofs=args.skip_proofs,
            skip_cockpit=args.skip_cockpit,
        )

    # Build & export 1967 LHD VR cockpit in a fresh Blender scene (+ angle 10 proof render)
    if not args.skip_cockpit:
        run_cockpit_pipeline(args.proof_dir, samples=args.samples, skip_proofs=args.skip_proofs)

    # Stitch final 2x5 high-res contact sheet across all 10 angles
    if args.proof_dir and not args.skip_proofs:
        stitch_contact_sheet(args.proof_dir)

    print(f"Ferrari 412P master pipeline finished in {time.perf_counter() - t0:.1f}s")


if __name__ == "__main__":
    main()
