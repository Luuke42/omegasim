#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Master Blender 5.3 build, OmegaSim export, PBR baking, studio preview,
and pixel-locked orthographic IoU calibration pipeline for the
Vulture V8 GT3 (img/autos/vulture_v8/, 100% AGPL-3.0 OmegaSim Eigenbau).

Orchestrates the 5 modular specialist builders inside tools/vulture_v8/:
  - spec.py      : Shared parametric dimensions, spline profiles, UV contracts & BMesh helpers
  - textures.py  : 2048x2048 non-overlapping body liveries (#81 Gelb/Schwarz, #82 Schwarz/Gelb,
                   #24 Weiss/Rot), 2048x2048 4x4 PBR details atlas & tinted glazing atlas
  - wheels.py    : 18" forged 10-Y-spoke center-lock wheels, slicks, rotors, calipers & wheel atlas
  - body.py      : Widebody mid-engine GT monocoque shell, hood radiator extractor, boomerang
                   intakes, wrap-around greenhouse, tapered V8 canopy & sculpted rear haunches
  - mechanics.py : Swan-neck rear wing, carbon splitter/canards, rear diffuser, 24h 7+4 front LED
                   clusters, quad crimson rear chevrons, twin-plenum V8 bay, aero mirrors,
                   monowiper & exterior cabin shell (INT_EXT_Cabin)

Exports (when --no-export is not set):
  - img/autos/vulture_v8/auto.bin       (float32 full-detail mesh, target <= 2.20 MB)
  - img/autos/vulture_v8/auto.json      (with physik, vr_eye, haube, lichter, wischer, livree, pbr)
  - img/autos/vulture_v8/auto_perf.bin  (decimated 0.50 + k16-quantized via bin_kompakt)
  - img/autos/vulture_v8/auto_perf.json (k16 metadata, pbr, NO "haube" key!)
  - img/autos/vulture_v8/cockpit.json   (updates ONLY cockpitAusblenden -> ["INT_EXT_Cabin"])
  - img/autos/vulture_v8/shadow.png, LIZENZ.txt, pbr_orm.webp, pbr_nrm.webp
  - img/autos/vulture_v8/vorschau.webp, vorschau_schwarzgelb.webp, vorschau_weissrot.webp

Usage:
  blender.exe --background --python tools/blender_vulture_v8.py -- \\
      [--proof-dir <dir>] [--ref-dir <dir>] [--samples 36] \\
      [--skip-previews] [--skip-pbr] [--no-export]
"""
import argparse
import inspect
import json
import math
import os
import subprocess
import sys
import tempfile
import time

import bpy
import numpy as np
from mathutils import Vector
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
if os.path.join(HERE, "blender") not in sys.path:
    sys.path.insert(0, os.path.join(HERE, "blender"))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import bin_kompakt
import cycles_utils
from vulture_v8 import body, mechanics, spec, textures, wheels


# Required exterior texture keys matching spec.TEX_FILES
EXTERIOR_TEX_KEYS = (
    "body_gelbschwarz",
    "body_schwarzgelb",
    "body_weissrot",
    "details",
    "glass",
    "wheel",
)

# Livery ID -> spec.TEX_FILES key mapping (preserves VF_LIVREES contract)
LIVERY_TEX_KEY = {
    "gelbschwarz": "body_gelbschwarz",
    "schwarzgelb": "body_schwarzgelb",
    "weissrot":    "body_weissrot",
}

# Legacy third-party textures removed automatically during clean Eigenbau export
OBSOLETE_LEGACY_FILES = (
    "tx_body.webp",
    "tx_chassis.webp",
    "tx_cockpit.webp",
    "tx_glass.webp",
    "tx_interior.webp",
    "tx_tire.webp",
    "tx_wheelfront.webp",
    "tx_wheelrear.webp",
)

# Fallback pixel-locked camera contract (matches scratch/vulture_v8_refs/camera_contract.json
# in shoot_vulture_v8_refs coordinates: +X front, +Y left, +Z up)
DEFAULT_CAMERA_CONTRACT = {
    "ortho": {
        "ortho_side":  {"loc": [0.0, -8.0, 0.65], "tgt": [0.0, 0.0, 0.65], "ortho_scale": 5.2, "res": [1024, 512]},
        "ortho_front": {"loc": [8.0,  0.0, 0.65], "tgt": [0.0, 0.0, 0.65], "ortho_scale": 2.6, "res": [768,  512]},
        "ortho_rear":  {"loc": [-8.0, 0.0, 0.65], "tgt": [0.0, 0.0, 0.65], "ortho_scale": 2.6, "res": [768,  512]},
        "ortho_top":   {"loc": [0.0,  0.0, 8.0],  "tgt": [0.0, 0.0, 0.50], "ortho_scale": 5.2, "res": [1024, 512]},
    },
    "persp": {
        "ref_01_front34_81":     {"loc": [4.5,  -3.5,  1.35], "tgt": [0.15,  0.0,  0.56], "lens": 55.0, "res": [960, 600]},
        "ref_02_rear34_81":      {"loc": [-4.4, -3.4,  1.40], "tgt": [-0.15, 0.0,  0.58], "lens": 55.0, "res": [960, 600]},
        "ref_03_high_rear34_81": {"loc": [-3.8, -3.2,  2.55], "tgt": [-0.10, 0.0,  0.55], "lens": 50.0, "res": [960, 600]},
        "ref_04_front_low_81":   {"loc": [4.8,  -0.9,  0.72], "tgt": [0.40,  0.0,  0.48], "lens": 65.0, "res": [960, 600]},
        "ref_05_closeup_nose":   {"loc": [3.2,  -1.75, 0.92], "tgt": [1.45, -0.25, 0.44], "lens": 60.0, "res": [960, 600]},
        "ref_06_closeup_boom":   {"loc": [0.55, -2.95, 0.76], "tgt": [-0.35,-0.55, 0.55], "lens": 55.0, "res": [960, 600]},
        "ref_07_closeup_rear":   {"loc": [-3.15,-1.55, 0.96], "tgt": [-1.65,-0.10, 0.56], "lens": 58.0, "res": [960, 600]},
        "ref_08_front34_82":     {"loc": [4.5,  -3.5,  1.35], "tgt": [0.15,  0.0,  0.56], "lens": 55.0, "res": [960, 600]},
        "ref_09_front34_24":     {"loc": [4.5,  -3.5,  1.35], "tgt": [0.15,  0.0,  0.56], "lens": 55.0, "res": [960, 600]},
    },
}

DEFAULT_LICHTER_FRONT = [
    [0.72,  0.59, 1.77, 0.10],
    [-0.72, 0.59, 1.77, 0.10],
    [0.68,  0.29, 1.97, 0.08],
    [-0.68, 0.29, 1.97, 0.08],
]
DEFAULT_LICHTER_RUECK = [
    [0.733,  0.645, -2.209, 0.13],
    [-0.733, 0.645, -2.209, 0.13],
]
DEFAULT_LICHTER_BREMS = [
    [0.733,  0.645, -2.209, 0.15],
    [-0.733, 0.645, -2.209, 0.15],
]


# ---------------- Coordinate & Math Helpers ----------------

def ref_to_spec_bl(p):
    """Convert shoot_vulture_v8_refs Blender space (+X front, +Y left, +Z up)
    into spec.to_bl Blender space (-X left, +Y front, +Z up).

    Exact rigid +90 deg rotation around +Z (det = +1):
      (rx, ry, rz) -> (-ry, +rx, +rz)
    """
    return (-float(p[1]), float(p[0]), float(p[2]))


def _look_at(obj, tgt):
    obj.rotation_mode = "XYZ"
    direction = Vector(tgt) - obj.location
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler("XYZ")


# ---------------- Texture Generation Orchestration ----------------

def _invoke_tex_generator(fn, out_dir, tmp_dir):
    """Invoke a texture generator cleanly regardless of (out_dir, tmp_dir) vs (tmp_dir,) signature."""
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
        return fn(tmp_dir)
    p0 = params[0].name.lower()
    p1 = params[1].name.lower()
    if ("tmp" in p0 or "png" in p0) and "out" in p1:
        return fn(tmp_dir, out_dir)
    return fn(out_dir, tmp_dir)


def _merge_tex_maps(result, webp_map, png_map):
    """Extract {key: webp_path} and {key: png_path} mappings from tuple or dict return values."""
    if result is None:
        return
    dicts = []
    if isinstance(result, dict):
        dicts.append(result)
    elif isinstance(result, (tuple, list)):
        for item in result:
            if isinstance(item, dict):
                dicts.append(item)
    for d in dicts:
        for k, v in d.items():
            if not isinstance(v, str) or not os.path.isfile(v):
                continue
            low = v.lower()
            if low.endswith(".png"):
                png_map[k] = v
            elif low.endswith(".webp"):
                webp_map[k] = v


def generate_all_assets_textures(tex_out_dir, tmp_dir):
    """Generate WebP textures into tex_out_dir and lossless PNG copies into tmp_dir for Cycles."""
    os.makedirs(tex_out_dir, exist_ok=True)
    os.makedirs(tmp_dir, exist_ok=True)
    webp_map = {}
    png_map = {}

    res_body = _invoke_tex_generator(textures.generate_all_textures, tex_out_dir, tmp_dir)
    _merge_tex_maps(res_body, webp_map, png_map)

    res_wheel = _invoke_tex_generator(wheels.generate_wheel_textures, tex_out_dir, tmp_dir)
    _merge_tex_maps(res_wheel, webp_map, png_map)

    # Guarantee every exterior key in spec.TEX_FILES has a lossless PNG ready for Blender Cycles
    missing = []
    for k in EXTERIOR_TEX_KEYS:
        if k in png_map and os.path.isfile(png_map[k]):
            continue
        webp_cand = webp_map.get(k) or os.path.join(tex_out_dir, spec.TEX_FILES[k])
        if os.path.isfile(webp_cand):
            png_path = os.path.join(tmp_dir, f"{k}.png")
            Image.open(webp_cand).convert("RGBA").save(png_path, "PNG")
            png_map[k] = png_path
            webp_map.setdefault(k, webp_cand)
        else:
            missing.append(f"{k} ({webp_cand})")

    if missing:
        raise FileNotFoundError(
            "Missing generated Vulture V8 GT3 textures: " + ", ".join(missing)
        )
    return webp_map, png_map


# ---------------- Cycles PBR Materials & Live Livery Switching ----------------

def _make_principled_mat(
    name,
    png_path,
    rough=0.22,
    metal=0.14,
    coat=0.0,
    coat_rough=0.035,
    spec_ior=0.50,
    emission_strength=0.0,
):
    """Create an opaque Blender 5.3 Cycles Principled BSDF material (Alpha strictly 1.0)."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf is None:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    out = nt.nodes.get("Material Output")
    if out is None:
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tn = nt.nodes.new("ShaderNodeTexImage")
    tn.image = bpy.data.images.load(png_path, check_existing=True)
    tn.name = "BaseTex"
    nt.links.new(tn.outputs["Color"], bsdf.inputs["Base Color"])

    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if "Alpha" in bsdf.inputs:
        bsdf.inputs["Alpha"].default_value = 1.0
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = spec_ior
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if "Coat Roughness" in bsdf.inputs:
        bsdf.inputs["Coat Roughness"].default_value = coat_rough
    if emission_strength > 0.0:
        if "Emission Color" in bsdf.inputs:
            nt.links.new(tn.outputs["Color"], bsdf.inputs["Emission Color"])
        elif "Emission" in bsdf.inputs:
            nt.links.new(tn.outputs["Color"], bsdf.inputs["Emission"])
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def _make_thin_glass_mat(
    name,
    png_path=None,
    glass_tint=(0.96, 0.98, 1.0, 1.0),
    glass_rough=0.02,
    glass_ior=1.49,
    fresnel_scale=0.52,
    shadow_tint=(0.98, 0.99, 1.0, 1.0),
    use_banner_alpha=False,
):
    """Create a physically accurate thin single-sided automotive glass shader.

    Uses backface-safe Fresnel (zero TIR) and shadow-ray transparency so interior cabins,
    V8 engine bays, and 24h LED lamp clusters stay crisp and brightly lit.
    When use_banner_alpha=True, opaque high-alpha sunstrip/frit/lettering regions on the
    glass atlas blend cleanly onto glossy opaque paint while low-alpha glazing stays clear.
    """
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    transp_cam = nt.nodes.new("ShaderNodeBsdfTransparent")
    transp_cam.inputs["Color"].default_value = glass_tint

    glossy = nt.nodes.new("ShaderNodeBsdfGlossy")
    glossy.inputs["Color"].default_value = (0.97, 0.985, 1.0, 1.0)
    glossy.inputs["Roughness"].default_value = glass_rough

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
    fres_scale.inputs[1].default_value = fresnel_scale
    nt.links.new(fresnel.outputs["Fac"], fres_scale.inputs[0])

    glass_mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(fres_scale.outputs["Value"], glass_mix.inputs["Fac"])
    nt.links.new(transp_cam.outputs["BSDF"], glass_mix.inputs[1])
    nt.links.new(glossy.outputs["BSDF"], glass_mix.inputs[2])

    transp_sh = nt.nodes.new("ShaderNodeBsdfTransparent")
    transp_sh.inputs["Color"].default_value = shadow_tint
    lp = nt.nodes.new("ShaderNodeLightPath")
    sh_mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(lp.outputs["Is Shadow Ray"], sh_mix.inputs["Fac"])
    nt.links.new(glass_mix.outputs["Shader"], sh_mix.inputs[1])
    nt.links.new(transp_sh.outputs["BSDF"], sh_mix.inputs[2])

    if use_banner_alpha and png_path and os.path.isfile(png_path):
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.image = bpy.data.images.load(png_path, check_existing=True)
        tn.name = "BaseTex"

        banner_bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        nt.links.new(tn.outputs["Color"], banner_bsdf.inputs["Base Color"])
        banner_bsdf.inputs["Roughness"].default_value = 0.16
        banner_bsdf.inputs["Metallic"].default_value = 0.04
        if "Alpha" in banner_bsdf.inputs:
            banner_bsdf.inputs["Alpha"].default_value = 1.0
        if "Coat Weight" in banner_bsdf.inputs:
            banner_bsdf.inputs["Coat Weight"].default_value = 0.80
        if "Coat Roughness" in banner_bsdf.inputs:
            banner_bsdf.inputs["Coat Roughness"].default_value = 0.03

        # Map alpha [0.82..0.94] -> [0..1]: clear smoked glazing (alpha ~0.56..0.73) stays 100% pure
        # thin-Fresnel glass, while ceramic frit (0.95+), sunstrip (0.99) & VULTURE text (1.0) render crisp opaque
        mr = nt.nodes.new("ShaderNodeMapRange")
        mr.clamp = True
        mr.inputs["From Min"].default_value = 0.82
        mr.inputs["From Max"].default_value = 0.94
        mr.inputs["To Min"].default_value = 0.0
        mr.inputs["To Max"].default_value = 1.0
        nt.links.new(tn.outputs["Alpha"], mr.inputs["Value"])

        final_mix = nt.nodes.new("ShaderNodeMixShader")
        nt.links.new(mr.outputs["Result"], final_mix.inputs["Fac"])
        nt.links.new(sh_mix.outputs["Shader"], final_mix.inputs[1])
        nt.links.new(banner_bsdf.outputs["BSDF"], final_mix.inputs[2])
        nt.links.new(final_mix.outputs["Shader"], out.inputs["Surface"])
    else:
        nt.links.new(sh_mix.outputs["Shader"], out.inputs["Surface"])

    return mat


def make_materials(png_map):
    """Create all Cycles Principled BSDF materials for the Vulture V8 GT3."""
    paint = _make_principled_mat(
        "V8_Paint",
        png_map["body_gelbschwarz"],
        rough=0.22,
        metal=0.14,
        coat=0.92,
        coat_rough=0.035,
        spec_ior=0.55,
    )
    details = _make_principled_mat(
        "V8_Details",
        png_map["details"],
        rough=0.38,
        metal=0.22,
        coat=0.10,
        coat_rough=0.08,
        spec_ior=0.44,
    )
    carbon = _make_principled_mat(
        "V8_Carbon",
        png_map["details"],
        rough=0.36,
        metal=0.06,
        coat=0.34,
        coat_rough=0.12,
        spec_ior=0.38,
    )
    chrome = _make_principled_mat(
        "V8_Chrome",
        png_map["details"],
        rough=0.11,
        metal=0.96,
        coat=0.14,
        coat_rough=0.02,
        spec_ior=0.90,
    )
    glass = _make_thin_glass_mat(
        "V8_Glass",
        png_path=png_map["glass"],
        glass_tint=(0.38, 0.43, 0.48, 1.0),
        glass_rough=0.022,
        glass_ior=1.50,
        fresnel_scale=0.64,
        shadow_tint=(0.82, 0.86, 0.90, 1.0),
        use_banner_alpha=True,
    )
    light_glass = _make_thin_glass_mat(
        "V8_LightGlass",
        png_path=None,
        glass_tint=(0.97, 0.985, 1.0, 1.0),
        glass_rough=0.018,
        glass_ior=1.49,
        fresnel_scale=0.45,
        shadow_tint=(0.99, 0.995, 1.0, 1.0),
        use_banner_alpha=False,
    )
    headlight = _make_principled_mat(
        "V8_Headlight",
        png_map["details"],
        rough=0.08,
        metal=0.15,
        coat=0.95,
        coat_rough=0.015,
        spec_ior=0.80,
        emission_strength=1.65,
    )
    taillight = _make_principled_mat(
        "V8_Taillight",
        png_map["details"],
        rough=0.07,
        metal=0.08,
        coat=0.95,
        coat_rough=0.015,
        spec_ior=0.72,
        emission_strength=1.25,
    )
    wheel = _make_principled_mat(
        "V8_Wheel",
        png_map["wheel"],
        rough=0.44,
        metal=0.28,
        coat=0.08,
        coat_rough=0.06,
        spec_ior=0.42,
    )
    tire = _make_principled_mat(
        "V8_Tire",
        png_map["wheel"],
        rough=0.80,
        metal=0.0,
        coat=0.0,
        spec_ior=0.20,
    )
    rim = _make_principled_mat(
        "V8_Rim",
        png_map["wheel"],
        rough=0.24,
        metal=0.74,
        coat=0.26,
        coat_rough=0.05,
        spec_ior=0.62,
    )
    rotor = _make_principled_mat(
        "V8_Rotor",
        png_map["wheel"],
        rough=0.26,
        metal=0.88,
        coat=0.05,
        spec_ior=0.75,
    )
    caliper = _make_principled_mat(
        "V8_Caliper",
        png_map["wheel"],
        rough=0.22,
        metal=0.58,
        coat=0.65,
        coat_rough=0.04,
        spec_ior=0.65,
    )
    centerlock = _make_principled_mat(
        "V8_Centerlock",
        png_map["wheel"],
        rough=0.16,
        metal=0.94,
        coat=0.12,
        coat_rough=0.02,
        spec_ior=0.88,
    )
    cabin = _make_principled_mat(
        "V8_Cabin",
        png_map["details"],
        rough=0.84,
        metal=0.02,
        coat=0.0,
        spec_ior=0.18,
    )

    return {
        # Canonical material keys
        "paint":       paint,
        "details":     details,
        "carbon":      carbon,
        "chrome":      chrome,
        "glass":       glass,
        "light_glass": light_glass,
        "headlight":   headlight,
        "taillight":   taillight,
        "wheel":       wheel,
        "cabin":       cabin,
        # Dedicated wheel sub-finishes (all backed by vulture_v8_wheel.webp)
        "tire":        tire,
        "rim":         rim,
        "rim_black":   rim,
        "rim_star":    rim,
        "rim_lip":     rim,
        "rotor":       rotor,
        "rim_rotor":   rotor,
        "brake_rotor": rotor,
        "brake":       rotor,
        "caliper":     caliper,
        "brake_caliper": caliper,
        "centerlock":  centerlock,
        "rim_chrome":  centerlock,
        # Convenient aliases sharing the exact canonical Blender material objects
        "body":            paint,
        "interior":        cabin,
        "headlight_glass": light_glass,
        "lamp_front":      headlight,
        "lamp_red":        taillight,
        "matte":           details,
        "black":           details,
        "metal":           chrome,
        "exhaust":         chrome,
    }


def set_livery(mats, png_map, lid):
    """Live-swap the body paint texture on mats['paint'] between all 3 liveries."""
    tex_key = LIVERY_TEX_KEY.get(lid)
    if tex_key is None:
        raise ValueError(f"Unknown Vulture V8 GT3 livery id: {lid!r}")
    png_path = png_map[tex_key]
    mat = mats["paint"]
    nt = mat.node_tree
    tn = nt.nodes.get("BaseTex")
    if tn is None:
        for node in nt.nodes:
            if node.type == "TEX_IMAGE":
                tn = node
                break
    if tn is not None:
        tn.image = bpy.data.images.load(png_path, check_existing=True)
    # Guarantee paint never becomes transparent across swaps
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf is not None and "Alpha" in bsdf.inputs:
        bsdf.inputs["Alpha"].default_value = 1.0


# ---------------- Defensive Builder Invocation ----------------

def _invoke_build_mechanics(mats, tex_files, bvh_ref_obj, anchors):
    """Call mechanics.build_mechanics across exact or positional parameter variants."""
    fn = mechanics.build_mechanics
    sig = inspect.signature(fn)
    params = sig.parameters
    kwargs = {}
    if "bvh_ref_obj" in params:
        kwargs["bvh_ref_obj"] = bvh_ref_obj
    if "anchors" in params:
        kwargs["anchors"] = anchors

    if kwargs:
        res = fn(mats, tex_files, **kwargs)
    else:
        pos_cnt = sum(
            1 for p in params.values()
            if p.kind in (inspect.Parameter.POSITIONAL_ONLY, inspect.Parameter.POSITIONAL_OR_KEYWORD)
        )
        if pos_cnt >= 4:
            res = fn(mats, tex_files, bvh_ref_obj, anchors)
        elif pos_cnt == 3:
            res = fn(mats, tex_files, anchors)
        else:
            res = fn(mats, tex_files)

    if isinstance(res, tuple) and len(res) == 3:
        mech_objs, headlamps, wischer_meta = res
    elif isinstance(res, tuple) and len(res) == 2:
        mech_objs, headlamps = res
        wischer_meta = None
    else:
        mech_objs = list(res) if res else []
        headlamps = []
        wischer_meta = None
    return list(mech_objs or []), headlamps, wischer_meta


def _configure_scene_visibility(objs, bvh_ref_obj):
    """Hide BVH reference and export-only helper objects from Cycles; keep preview wheels visible."""
    if bvh_ref_obj is not None:
        bvh_ref_obj.hide_render = True
        bvh_ref_obj.hide_viewport = True
    for obj in objs:
        if obj is None:
            continue
        extra = {}
        try:
            extra = json.loads(obj.get("os_extra", "{}"))
        except Exception:
            pass
        if obj is bvh_ref_obj or obj.get("os_export_only") or extra.get("export_only"):
            obj.hide_render = True
            obj.hide_viewport = True
        else:
            obj.hide_render = False


# ---------------- OmegaSim Binary + JSON Export (auto + auto_perf k16) ----------------

def _is_identity_matrix(m):
    for r in range(4):
        for c in range(4):
            if abs(m[r][c] - (1.0 if r == c else 0.0)) > 1e-6:
                return False
    return True


def _extract_mesh_buffers(objs, depsgraph, decimate_ratio=None, bvh_ref_obj=None, preserve_names=None):
    """Extract OmegaSim (E float32[N,8], I uint16[M], teile) from Blender objects.

    Converts Blender (-X, +Z, +Y) back to OmegaSim (+X left, +Y up, +Z front),
    shifts gruppe='auto' by -spec.BODEN, and unit-normalizes gruppe='rad'.
    Excludes bvh_ref_obj and Cycles-only preview objects (os_preview_only == True).
    """
    ecken_all, idx_all, teile = [], [], []
    e0 = i0 = 0
    max_v = spec.MAX_VERTS_PER_PART
    preserve_names = set(preserve_names or ())

    for obj in objs:
        if obj is None or obj.type != "MESH":
            continue
        if obj is bvh_ref_obj:
            continue
        if bool(obj.get("os_preview_only", False)) or obj.get("os_gruppe") == "skip":
            continue
        extra = json.loads(obj.get("os_extra", "{}"))
        if extra.get("skip_export") or extra.get("preview_only"):
            continue

        is_rad = obj.get("os_gruppe") == "rad"
        uc, ud, uw = extra.get("unit_ctr"), extra.get("unit_diam"), extra.get("unit_wid")
        base_name = obj.get("os_name", obj.name)

        dec_mod = None
        if decimate_ratio is not None and decimate_ratio < 0.99:
            role = obj.get("os_rolle", "")
            upper_name = base_name.upper()
            keep_unsimplified = (
                role in ("glas", "scheinwerferglas", "scheinwerfer", "ruecklicht")
                or base_name in preserve_names
                or "WIPER" in upper_name
                or "WISCHER" in upper_name
            )
            if not keep_unsimplified:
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

    if not ecken_all:
        raise RuntimeError("No exportable mesh buffers extracted for Vulture V8 GT3!")

    E_tot = np.concatenate(ecken_all, axis=0)
    I_tot = np.concatenate(idx_all, axis=0)
    return E_tot, I_tot, teile


def _build_lichter_block(headlamps):
    """Build exact aufbau-local (y - spec.BODEN) light positions for front, tail & brake lights."""
    if isinstance(headlamps, dict) and "front" in headlamps:
        return {
            "front": headlamps.get("front") or DEFAULT_LICHTER_FRONT,
            "rueck": headlamps.get("rueck") or DEFAULT_LICHTER_RUECK,
            "brems": headlamps.get("brems") or DEFAULT_LICHTER_BREMS,
        }

    front = []
    hl = list(headlamps or [])
    if hl and any(float(p[0]) < -1e-4 for p in hl):
        for i, p in enumerate(hl):
            rad = float(p[3]) if len(p) >= 4 else (0.10 if i < 2 else 0.08)
            front.append([
                round(float(p[0]), 3),
                round(float(p[1]) - spec.BODEN, 3),
                round(float(p[2]), 3),
                round(rad, 3),
            ])
    elif hl:
        for i, p in enumerate(hl[:2]):
            rad = float(p[3]) if len(p) >= 4 else (0.10 if i == 0 else 0.08)
            px = abs(float(p[0]))
            py = round(float(p[1]) - spec.BODEN, 3)
            pz = round(float(p[2]), 3)
            front.append([round(px, 3), py, pz, round(rad, 3)])
            front.append([round(-px, 3), py, pz, round(rad, 3)])
    else:
        front = [list(p) for p in DEFAULT_LICHTER_FRONT]

    return {
        "front": front,
        "rueck": [list(p) for p in DEFAULT_LICHTER_RUECK],
        "brems": [list(p) for p in DEFAULT_LICHTER_BREMS],
    }


def _collect_wischer_part_names(wischer_meta):
    names = set()
    if isinstance(wischer_meta, dict):
        if wischer_meta.get("arm"):
            names.add(str(wischer_meta["arm"]))
        if wischer_meta.get("blatt"):
            names.add(str(wischer_meta["blatt"]))
        for n in wischer_meta.get("blattTeile") or ():
            names.add(str(n))
    return names


def _validate_wischer_meta(wischer_meta, teile):
    """Return wischer_meta only if all referenced wiper part names exist in exported teile."""
    if not isinstance(wischer_meta, dict) or not wischer_meta:
        return None
    part_names = {t["name"] for t in teile}
    needed = _collect_wischer_part_names(wischer_meta)
    missing = [n for n in sorted(needed) if n not in part_names]
    if missing:
        print(f"WARN: wischer_meta references missing part(s) {missing} (omitting broken refs)")
        return None
    return wischer_meta


def _write_shadow_png(out_path):
    """Generate a smooth soft elliptical ambient-occlusion contact shadow (256x512 RGBA)."""
    im = Image.new("RGBA", (256, 512), (0, 0, 0, 0))
    dr = ImageDraw.Draw(im)
    # Outer soft penumbra ellipse + tighter dark undertray core
    dr.ellipse([18, 14, 238, 498], fill=(0, 0, 0, 145))
    dr.rounded_rectangle([32, 30, 224, 482], radius=66, fill=(0, 0, 0, 195))
    im.filter(ImageFilter.GaussianBlur(18)).save(out_path, "PNG")


def _update_cockpit_json(out_dir):
    """Update ONLY cockpitAusblenden inside cockpit.json to ['INT_EXT_Cabin'] (never touches cockpit.bin!)."""
    ck_path = os.path.join(out_dir, "cockpit.json")
    if not os.path.isfile(ck_path):
        print(f"NOTE: {ck_path} not found; skipping cockpitAusblenden update.")
        return
    with open(ck_path, "r", encoding="utf-8") as f:
        ck = json.load(f)
    ck["cockpitAusblenden"] = ["INT_EXT_Cabin"]
    with open(ck_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(ck, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print(f"Updated cockpitAusblenden=['INT_EXT_Cabin'] in {ck_path}")


def _remove_obsolete_legacy_files(out_dir):
    removed = []
    for fn in OBSOLETE_LEGACY_FILES:
        fp = os.path.join(out_dir, fn)
        if os.path.isfile(fp):
            try:
                os.remove(fp)
                removed.append(fn)
            except OSError as exc:
                print(f"WARN: Could not delete legacy file {fn}: {exc}")
    if removed:
        print("Removed obsolete legacy files:", ", ".join(removed))


def export_omegasim(objs, headlamps, wischer_meta=None, bvh_ref_obj=None):
    """Export auto.bin, auto.json, k16-packed auto_perf.bin/json, shadow.png, LIZENZ.txt & cockpit.json."""
    os.makedirs(spec.OUT_DIR, exist_ok=True)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    preserve_names = _collect_wischer_part_names(wischer_meta)

    E_full, I_full, teile_full = _extract_mesh_buffers(
        objs, depsgraph, decimate_ratio=None, bvh_ref_obj=bvh_ref_obj, preserve_names=preserve_names
    )
    E_perf, I_perf, teile_perf = _extract_mesh_buffers(
        objs, depsgraph, decimate_ratio=0.50, bvh_ref_obj=bvh_ref_obj, preserve_names=preserve_names
    )

    auto_bin_path = os.path.join(spec.OUT_DIR, "auto.bin")
    perf_bin_path = os.path.join(spec.OUT_DIR, "auto_perf.bin")
    with open(auto_bin_path, "wb") as f:
        f.write(E_full.tobytes())
        f.write(I_full.tobytes())
    with open(perf_bin_path, "wb") as f:
        f.write(E_perf.tobytes())
        f.write(I_perf.tobytes())

    livree_block = {
        "paint": spec.TEX_FILES["body_gelbschwarz"],
        "list": [
            {
                "id": "gelbschwarz",
                "name": "Gelb / Schwarz #81",
                "tex": spec.TEX_FILES["body_gelbschwarz"],
                "vorschau": "vorschau.webp",
            },
            {
                "id": "schwarzgelb",
                "name": "Schwarz / Gelb #82",
                "tex": spec.TEX_FILES["body_schwarzgelb"],
                "vorschau": "vorschau_schwarzgelb.webp",
            },
            {
                "id": "weissrot",
                "name": "Weiß / Rot #24",
                "tex": spec.TEX_FILES["body_weissrot"],
                "vorschau": "vorschau_weissrot.webp",
            },
        ],
    }

    # Preserve EVERY exact physics field from img/autos/vulture_v8/auto.json
    physik_block = {
        "masse": 1270.0,
        "gefedert": 1170.0,
        "schwerpunktHoehe": 0.26,
        "a": 1.52,
        "b": 1.2,
        "massenVerteilung": 0.7,
        "lenkGrad": 42.0,
        "bremsVorn": 0.54,
        "cx": 0.46,
        "stirnflaeche": 1.94,
        "auftriebVorn": 0.46,
        "auftriebHinten": 0.54,
        "fluegelVorn": 0.3,
        "fluegelHinten": 0.56,
        "leerlauf": 1300.0,
        "begrenzer": 8600.0,
        "feder": {
            "vorn": {
                "k": 275000,
                "druck": 17500,
                "zug": 26500,
                "weg": 0.06,
                "stab": 115000,
            },
            "hinten": {
                "k": 295000,
                "druck": 18500,
                "zug": 28000,
                "weg": 0.06,
                "stab": 88000,
            },
        },
        "radstand": round(spec.WHEELBASE, 4),
        "vorderachse": spec.Z_FRONT_AXLE,
        "hinterachse": spec.Z_REAR_AXLE,
        "laenge": spec.CAR_LEN,
        "breite": spec.CAR_WIDTH,
        "hoehe": spec.CAR_HEIGHT_TOTAL,
        "reifen": {
            "vorn": {
                "radius": round(spec.FRONT_R, 4),
                "breite": spec.FRONT_W,
                "spur": round(spec.FRONT_X * 2.0, 4),
                "bodenfreiheit": spec.BODEN,
                "mu": 1.33,
            },
            "hinten": {
                "radius": round(spec.REAR_R, 4),
                "breite": spec.REAR_W,
                "spur": round(spec.REAR_X * 2.0, 4),
                "bodenfreiheit": spec.BODEN,
                "mu": 1.33,
            },
        },
    }

    lichter_block = _build_lichter_block(headlamps)

    steckbrief_block = {
        "charakter": {
            "de": (
                "Mittelmotor-GT-Rennwagen im Langstreckentrimm mit breiter Kohlefaser-Aerodynamik, "
                "tief eingelassenem Hauben-Auslass, Schwanenhals-Heckflügel und hochdrehendem 5,5-Liter-Flat-Plane-V8."
            ),
            "en": (
                "Mid-engine endurance GT racer featuring wide carbon-fiber aero, "
                "deeply recessed hood radiator extractor, swan-neck rear wing, and a high-revving 5.5-litre flat-plane V8."
            ),
            "es": (
                "Deportivo GT de resistencia con motor central, aerodinámica ancha en fibra de carbono, "
                "extractor profundo en el capó, alerón trasero cuello de cisne y un V8 plano de 5,5 litros de alto régimen."
            ),
        },
        "motor": {
            "de": "5,5 l Flat-Plane V8 Sauger (ca. 550 PS)",
            "en": "5.5 L Flat-Plane V8 NA (~550 hp)",
            "es": "5,5 L V8 cigüeñal plano (~550 CV)",
        },
    }

    # Exact VR eye preserved 1:1 with existing auto.json & cockpit.bin
    vr_eye_val = [round(spec.VR_EYE[0], 4), round(spec.VR_EYE[1], 4), round(spec.VR_EYE[2], 4)]
    glas_block = {"alpha": 0.28, "tint": [0.46, 0.54, 0.62], "glanz": 0.95}

    quelle_txt = "OmegaSim Eigenbau (Blender 5.3, prozedural)"
    lizenz_txt = "AGPL-3.0 (OmegaSim Eigenbau)"

    wischer_full = _validate_wischer_meta(wischer_meta, teile_full)
    wischer_perf = _validate_wischer_meta(wischer_meta, teile_perf)

    meta_full = {
        "name": "Vulture V8",
        "kennung": "corvettec8r",
        "quelle": quelle_txt,
        "lizenz": lizenz_txt,
        "koordinaten": "m; +x links, +y oben, +z vorn",
        "ecken": int(len(E_full)),
        "indizes": int(len(I_full)),
        "indexAb": int(E_full.nbytes),
        "schritt": 32,
        "schatten": "shadow.png",
        "lichter": lichter_block,
        "haube": {"vor": spec.HAUBE_VOR, "hoch": spec.HAUBE_HOCH},
        "glas": glas_block,
        "physik": physik_block,
        "teile": teile_full,
        "perf": "auto_perf",
        "livree": livree_block,
        "steckbrief": steckbrief_block,
        "vr_eye": vr_eye_val,
        "cockpitFov": 66,
        "cockpitNeig": 3.5,
        "cockpitAusblenden": ["INT_EXT_Cabin"],
    }
    if wischer_full is not None:
        meta_full["wischer"] = wischer_full

    # auto_perf.json MUST STRICTLY NOT contain "haube"!
    meta_perf = {
        "name": "Vulture V8",
        "kennung": "corvettec8r",
        "quelle": quelle_txt,
        "lizenz": lizenz_txt,
        "koordinaten": "m; +x links, +y oben, +z vorn",
        "ecken": int(len(E_perf)),
        "indizes": int(len(I_perf)),
        "indexAb": int(E_perf.nbytes),
        "schritt": 32,
        "schatten": "shadow.png",
        "lichter": lichter_block,
        "glas": glas_block,
        "physik": physik_block,
        "teile": teile_perf,
        "livree": livree_block,
        "steckbrief": steckbrief_block,
        "vr_eye": vr_eye_val,
        "cockpitFov": 66,
        "cockpitNeig": 3.5,
        "cockpitAusblenden": ["INT_EXT_Cabin"],
    }
    if wischer_perf is not None:
        meta_perf["wischer"] = wischer_perf
    assert "haube" not in meta_perf, "auto_perf.json must NEVER contain 'haube'!"

    auto_json_path = os.path.join(spec.OUT_DIR, "auto.json")
    perf_json_path = os.path.join(spec.OUT_DIR, "auto_perf.json")
    with open(auto_json_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_full, f, ensure_ascii=False, indent=1)
        f.write("\n")
    with open(perf_json_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_perf, f, ensure_ascii=False, indent=1)
        f.write("\n")

    # Quantize & verify auto_perf.bin to compact k16 format (14 bytes/vert) via bin_kompakt
    bin_kompakt.ordner(spec.OUT_DIR, zurueck=False)

    # Update cockpitAusblenden inside cockpit.json without touching cockpit.bin
    _update_cockpit_json(spec.OUT_DIR)

    # Generate soft elliptical AO shadow.png (256x512 RGBA)
    _write_shadow_png(os.path.join(spec.OUT_DIR, "shadow.png"))

    # Write clean brand-free AGPL-3.0 LIZENZ.txt
    with open(os.path.join(spec.OUT_DIR, "LIZENZ.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write(
            "Vulture V8 (vulture_v8)\n"
            "100% prozeduraler Eigenbau fuer OmegaSim in Blender 5.3\n"
            "(tools/blender_vulture_v8.py & tools/vulture_v8/*).\n"
            "Alle Geometrien, UV-Layouts, Texturen, Lackierungen (#81 Gelb/Schwarz,\n"
            "#82 Schwarz/Gelb, #24 Weiss/Rot) und Sponsoren sind vollstaendig fiktive\n"
            "OmegaSim-Eigenentwicklungen ohne Bezug zu realen Herstellern, Teams oder Marken.\n"
            "Lizenz: AGPL-3.0 (wie OmegaSim).\n"
        )

    # Remove obsolete legacy textures cleanly
    _remove_obsolete_legacy_files(spec.OUT_DIR)

    auto_mb = os.path.getsize(auto_bin_path) / (1024.0 * 1024.0)
    perf_mb = os.path.getsize(perf_bin_path) / (1024.0 * 1024.0)
    print(
        f"VULTURE V8 GT3 EXPORT (auto):      {len(E_full)} verts, "
        f"{len(I_full)//3} tris, {len(teile_full)} parts ({auto_mb:.2f} MB)"
    )
    print(
        f"VULTURE V8 GT3 EXPORT (auto_perf): {len(E_perf)} verts, "
        f"{len(I_perf)//3} tris, {len(teile_perf)} parts ({perf_mb:.2f} MB [k16])"
    )
    if auto_mb > 2.20:
        print(f"WARN: auto.bin is {auto_mb:.2f} MB (exceeds 2.20 MB target budget!)")


def _sync_pbr_into_jsons(out_dir, pbr_tex):
    """Ensure identical 'pbr' metadata is synced into BOTH auto.json and auto_perf.json (preserving no 'haube' in perf)."""
    pbr_entry = {
        "tex": pbr_tex,
        "orm": "pbr_orm.webp",
        "nrm": "pbr_nrm.webp",
    }
    for fn, forbid_haube in (("auto.json", False), ("auto_perf.json", True)):
        jp = os.path.join(out_dir, fn)
        if not os.path.isfile(jp):
            continue
        with open(jp, "r", encoding="utf-8") as f:
            meta = json.load(f)
        meta["pbr"] = dict(pbr_entry)
        if forbid_haube:
            meta.pop("haube", None)
        with open(jp, "w", encoding="utf-8", newline="\n") as f:
            json.dump(meta, f, ensure_ascii=False, indent=1)
            f.write("\n")


def run_pbr_baker():
    """Run tools/bake_car_pbr_v2112.py for vulture_v8 and sync 'pbr' into auto.json & auto_perf.json."""
    pbr_tex = spec.TEX_FILES["body_gelbschwarz"]
    try:
        import bake_car_pbr_v2112
        res = bake_car_pbr_v2112.bake_single_car("vulture_v8", spec.OUT_DIR, write_json=True)
        print(
            f"PBR BAKE COMPLETE (vulture_v8): mode={res['mode']} tex={res['tex']} "
            f"ORM={res['orm_kb']:.1f}KB NRM={res['nrm_kb']:.1f}KB ({res['dt']:.2f}s)"
        )
        pbr_tex = res.get("tex") or pbr_tex
    except Exception as exc:
        print(f"NOTE: Direct PBR bake import failed ({exc}); invoking subprocess fallback...")
        script = os.path.join(HERE, "bake_car_pbr_v2112.py")
        cmd = [
            bpy.app.binary_path,
            "--background",
            "--python",
            script,
            "--",
            "--cars",
            "vulture_v8",
        ]
        subprocess.run(cmd, check=True)
    _sync_pbr_into_jsons(spec.OUT_DIR, spec.TEX_FILES["body_gelbschwarz"])
    print(f"Synced 'pbr' (tex={spec.TEX_FILES['body_gelbschwarz']}) into auto.json & auto_perf.json")


def run_unified_previews(samples=36):
    """Invoke tools/vorschau_einheitlich.py to render all 3 unified garage vorschau*.webp files."""
    script = os.path.join(HERE, "vorschau_einheitlich.py")
    cmd = [
        bpy.app.binary_path,
        "--background",
        "--python",
        script,
        "--",
        "vulture_v8",
        "--samples",
        str(int(samples)),
    ]
    print("Running unified garage previews:", " ".join(cmd))
    subprocess.run(cmd, check=True)


# ---------------- Pixel-Locked Studio Lighting & Calibration Audit Harness ----------------

def _setup_calibration_studio(samples=36):
    """Configure GPU Cycles studio matching shoot_vulture_v8_refs.py (transformed into spec.to_bl space)."""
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
    scene.view_settings.exposure = -0.10

    # Neutral dark-slate automotive studio dome matching RefStudioWorld with gentle overhead sweep
    world = bpy.data.worlds.new("V8CalibrationWorld")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (0.16, 0.18, 0.21, 1.0)
    bg.inputs["Strength"].default_value = 0.85
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    # Clean matte studio floor at z = 0.0 (hidden during transparent ortho silhouette pass!)
    bpy.ops.mesh.primitive_plane_add(size=40.0, location=(0.0, 0.0, 0.0))
    floor = bpy.context.active_object
    floor.name = "V8StudioFloor"
    fmat = bpy.data.materials.new("V8FloorMat")
    fmat.use_nodes = True
    fbsdf = fmat.node_tree.nodes.get("Principled BSDF")
    fbsdf.inputs["Base Color"].default_value = (0.14, 0.155, 0.175, 1.0)
    fbsdf.inputs["Roughness"].default_value = 0.42
    floor.data.materials.append(fmat)

    def add_ref_light(name, ref_loc, ref_tgt, energy, sx, sy, col, top_overhead=False):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.shape = "RECTANGLE"
        ld.size = sx
        ld.size_y = sy
        ld.energy = energy
        ld.color = col
        lo = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(lo)
        lo.location = ref_to_spec_bl(ref_loc)
        if top_overhead:
            # Align 6.0 m softbox strip lengthwise along +Y (nose) matching ref +X strip
            lo.rotation_mode = "XYZ"
            lo.rotation_euler = (0.0, 0.0, math.pi / 2.0)
        else:
            _look_at(lo, ref_to_spec_bl(ref_tgt))
        return lo

    # Exact 5-light rig from shoot_vulture_v8_refs.py mapped via ref_to_spec_bl
    add_ref_light("KeyOverhead",    (0.2,   0.0, 4.2), (0.0,  0.0, 0.60), 420.0, 6.0, 2.2, (1.00, 0.99, 0.97), top_overhead=True)
    add_ref_light("FrontRightFill", (4.5,  -4.0, 2.2), (0.3,  0.0, 0.55), 320.0, 4.0, 2.2, (0.96, 0.98, 1.00))
    add_ref_light("FrontLeftFill",  (4.5,   4.0, 2.2), (0.3,  0.0, 0.55), 240.0, 4.0, 2.2, (0.96, 0.98, 1.00))
    add_ref_light("RearRightFill",  (-4.5, -3.8, 2.4), (-0.4, 0.0, 0.55), 260.0, 4.2, 2.0, (0.95, 0.97, 1.00))
    add_ref_light("RearLeftFill",   (-4.5,  3.8, 2.4), (-0.4, 0.0, 0.55), 200.0, 4.2, 2.0, (0.95, 0.97, 1.00))

    cd = bpy.data.cameras.new("AuditCam")
    cd.sensor_width = 36.0
    cd.sensor_fit = "AUTO"
    cd.clip_start = 0.03
    cd.clip_end = 200.0
    cam = bpy.data.objects.new("AuditCam", cd)
    scene.collection.objects.link(cam)
    scene.camera = cam
    return scene, cam, cd, floor, dev


def _load_camera_contract(ref_dir):
    if ref_dir:
        cp = os.path.join(ref_dir, "camera_contract.json")
        if os.path.isfile(cp):
            with open(cp, "r", encoding="utf-8") as f:
                return json.load(f)
    return DEFAULT_CAMERA_CONTRACT


def _load_font(size):
    for cand in (
        "C:/Windows/Fonts/segoeuib.ttf",
        "C:/Windows/Fonts/segoeui.ttf",
        "C:/Windows/Fonts/arialbd.ttf",
        "C:/Windows/Fonts/arial.ttf",
        "C:/Windows/Fonts/consolab.ttf",
        "C:/Windows/Fonts/consola.ttf",
    ):
        if os.path.isfile(cand):
            try:
                return ImageFont.truetype(cand, int(size))
            except OSError:
                pass
    return ImageFont.load_default()


def _compute_silhouette_diff(own_rgba_path, ref_rgba_path):
    """Compute exact binary alpha-mask IoU, Recall, Precision & RGB diff overlay image.

    Overlay colors:
      - Yellow (245, 212,  58): Overlap (both Ref and Own)
      - Red    (235,  58,  58): Reference missing in Own
      - Green  ( 52, 224,  96): Own protruding outside Reference
    """
    own_im = Image.open(own_rgba_path).convert("RGBA")
    ref_im = Image.open(ref_rgba_path).convert("RGBA")
    if own_im.size != ref_im.size:
        own_im = own_im.resize(ref_im.size, Image.Resampling.BILINEAR)

    m_own = np.asarray(own_im, dtype=np.uint8)[:, :, 3] >= 128
    m_ref = np.asarray(ref_im, dtype=np.uint8)[:, :, 3] >= 128

    overlap = m_own & m_ref
    union = m_own | m_ref
    ref_only = m_ref & (~m_own)
    own_only = m_own & (~m_ref)

    n_inter = int(np.count_nonzero(overlap))
    n_union = int(np.count_nonzero(union))
    n_ref = int(np.count_nonzero(m_ref))
    n_own = int(np.count_nonzero(m_own))

    iou = 100.0 * n_inter / max(1, n_union)
    recall = 100.0 * n_inter / max(1, n_ref)
    precision = 100.0 * n_inter / max(1, n_own)

    h, w = m_ref.shape
    rgb = np.empty((h, w, 3), dtype=np.uint8)
    rgb[:, :] = (28, 32, 40)
    rgb[overlap] = (245, 212, 58)
    rgb[ref_only] = (235, 58, 58)
    rgb[own_only] = (52, 224, 96)

    diff_im = Image.fromarray(rgb, "RGB")
    return {
        "iou": iou,
        "recall": recall,
        "precision": precision,
        "inter_px": n_inter,
        "union_px": n_union,
        "ref_px": n_ref,
        "own_px": n_own,
    }, diff_im


def _pad_to_size(im, target_w, target_h, bg_color=(28, 32, 40)):
    """Center-pad or fit an image cleanly onto (target_w, target_h) preserving aspect ratio."""
    if im.size == (target_w, target_h):
        return im
    if im.width <= target_w and im.height <= target_h:
        canvas = Image.new("RGB", (target_w, target_h), bg_color)
        canvas.paste(im, ((target_w - im.width) // 2, (target_h - im.height) // 2))
        return canvas
    return im.resize((target_w, target_h), Image.Resampling.LANCZOS)


def _compose_grid_sheet(tiles, cols, rows, tile_w, tile_h, out_path, header_text, sub_legend=""):
    """Compose a clean captioned multi-panel PNG contact sheet."""
    pad = 16
    cap_h = 36
    header_h = 68 if sub_legend else 54
    sheet_w = pad + cols * (tile_w + pad)
    sheet_h = header_h + pad + rows * (tile_h + cap_h + pad)

    sheet = Image.new("RGB", (sheet_w, sheet_h), (20, 23, 29))
    draw = ImageDraw.Draw(sheet)
    font_hdr = _load_font(24)
    font_sub = _load_font(16)
    font_cap = _load_font(18)

    draw.rectangle([0, 0, sheet_w, header_h], fill=(28, 32, 40))
    draw.text((pad + 4, 12), header_text, fill=(242, 246, 252), font=font_hdr)
    if sub_legend:
        draw.text((pad + 4, 42), sub_legend, fill=(195, 206, 222), font=font_sub)

    for idx, (img_or_path, caption) in enumerate(tiles):
        r, c = divmod(idx, cols)
        x0 = pad + c * (tile_w + pad)
        y0 = header_h + pad + r * (tile_h + cap_h + pad)

        im = None
        if isinstance(img_or_path, Image.Image):
            im = img_or_path.convert("RGB")
        elif isinstance(img_or_path, str) and os.path.isfile(img_or_path):
            im = Image.open(img_or_path).convert("RGB")

        if im is not None:
            tile = _pad_to_size(im, tile_w, tile_h, bg_color=(28, 32, 40))
            sheet.paste(tile, (x0, y0))
        else:
            draw.rectangle([x0, y0, x0 + tile_w, y0 + tile_h], fill=(42, 26, 30), outline=(145, 58, 58), width=2)
            draw.text((x0 + 24, y0 + tile_h // 2 - 12), f"MISSING: {img_or_path}", fill=(255, 165, 165), font=font_cap)

        draw.rectangle([x0, y0 + tile_h, x0 + tile_w, y0 + tile_h + cap_h], fill=(32, 36, 44))
        draw.text((x0 + 12, y0 + tile_h + 7), caption, fill=(232, 238, 246), font=font_cap)

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    sheet.save(out_path, "PNG")
    return out_path


def render_calibration_audit(mats, png_map, proof_dir, ref_dir="", samples=36, bvh_ref_obj=None):
    """Run pixel-locked 4-view ortho Silhouette IoU calibration & side-by-side studio visual audit."""
    os.makedirs(proof_dir, exist_ok=True)
    contract = _load_camera_contract(ref_dir)
    scene, cam, cd, floor, dev = _setup_calibration_studio(samples=samples)
    if bvh_ref_obj is not None:
        bvh_ref_obj.hide_render = True
        bvh_ref_obj.hide_viewport = True

    # ---------------- 1) 4 PIXEL-LOCKED ORTHOGRAPHIC SILHOUETTE RENDERS ----------------
    set_livery(mats, png_map, "gelbschwarz")
    floor.hide_render = True
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.resolution_percentage = 100
    scene.cycles.samples = max(16, min(int(samples), 24))
    cd.type = "ORTHO"

    ortho_views = ("side", "front", "rear", "top")
    ortho_metrics = {}
    diff_tiles = []
    own_ortho_flat_tiles = []

    for view in ortho_views:
        cname = f"ortho_{view}"
        entry = contract["ortho"][cname]
        rx, ry = int(entry["res"][0]), int(entry["res"][1])
        scene.render.resolution_x = rx
        scene.render.resolution_y = ry
        cd.ortho_scale = float(entry["ortho_scale"])
        cam.location = ref_to_spec_bl(entry["loc"])
        if view == "top":
            # +90 deg around +Z maps camera +X (right) -> +Y (nose) and +Y (up) -> -X (car left / driver side),
            # matching shoot_vulture_v8_refs.py ortho_top_rgba.png pixel-for-pixel!
            cam.rotation_mode = "XYZ"
            cam.rotation_euler = (0.0, 0.0, math.pi / 2.0)
        else:
            _look_at(cam, ref_to_spec_bl(entry["tgt"]))

        own_rgba_path = os.path.join(proof_dir, f"own_{cname}_rgba.png")
        scene.render.filepath = own_rgba_path
        bpy.ops.render.render(write_still=True)

        # Also composite flat dark-slate ortho view for visual inspection
        im_rgba = Image.open(own_rgba_path).convert("RGBA")
        bg = Image.new("RGBA", im_rgba.size, (46, 52, 62, 255))
        flat = Image.alpha_composite(bg, im_rgba).convert("RGB")
        own_ortho_flat_tiles.append((flat, f"OWN | Ortho {view.upper()} ({rx}x{ry})"))

        # Pixel-locked Silhouette IoU vs reference ortho mask
        ref_rgba_path = os.path.join(ref_dir, f"{cname}_rgba.png") if ref_dir else ""
        if ref_rgba_path and os.path.isfile(ref_rgba_path):
            m, diff_im = _compute_silhouette_diff(own_rgba_path, ref_rgba_path)
            ortho_metrics[view] = m
            # Stamp crisp IoU badge onto top-left of panel as well as caption bar
            d_pad = _pad_to_size(diff_im, 1024, 512, bg_color=(28, 32, 40))
            ddraw = ImageDraw.Draw(d_pad)
            badge_font = _load_font(22)
            badge_txt = f"{view.upper()}  IoU {m['iou']:.2f}%"
            ddraw.rectangle([12, 12, 270, 48], fill=(16, 18, 24))
            ddraw.text((22, 16), badge_txt, fill=(250, 224, 90), font=badge_font)
            cap = (
                f"{view.upper()} | IoU: {m['iou']:.2f}%  |  "
                f"Recall: {m['recall']:.2f}%  |  Precision: {m['precision']:.2f}%"
            )
            diff_tiles.append((d_pad, cap))
        else:
            diff_tiles.append((flat, f"{view.upper()} | No reference mask in --ref-dir"))

    _compose_grid_sheet(
        own_ortho_flat_tiles,
        cols=2,
        rows=2,
        tile_w=1024,
        tile_h=512,
        out_path=os.path.join(proof_dir, "own_ortho_2x2.png"),
        header_text="VULTURE V8 GT3 (EIGENBAU) — 4 ORTHOGRAPHIC BLUEPRINTS",
    )

    if len(ortho_metrics) == 4:
        avg_iou = sum(ortho_metrics[v]["iou"] for v in ortho_views) / 4.0
        avg_rec = sum(ortho_metrics[v]["recall"] for v in ortho_views) / 4.0
        avg_prec = sum(ortho_metrics[v]["precision"] for v in ortho_views) / 4.0
        print(
            f"SILHOUETTE_IOU "
            f"side={ortho_metrics['side']['iou']:.2f}% "
            f"front={ortho_metrics['front']['iou']:.2f}% "
            f"rear={ortho_metrics['rear']['iou']:.2f}% "
            f"top={ortho_metrics['top']['iou']:.2f}% "
            f"avg={avg_iou:.2f}%",
            flush=True,
        )
        for v in ortho_views:
            mv = ortho_metrics[v]
            print(
                f"  ORTHO {v:5s}: IoU={mv['iou']:6.2f}%  "
                f"Recall={mv['recall']:6.2f}%  Precision={mv['precision']:6.2f}% "
                f"(inter={mv['inter_px']} ref={mv['ref_px']} own={mv['own_px']})",
                flush=True,
            )
        metrics_out = {
            "avg_iou": round(avg_iou, 3),
            "avg_recall": round(avg_rec, 3),
            "avg_precision": round(avg_prec, 3),
            "views": ortho_metrics,
        }
        with open(os.path.join(proof_dir, "silhouette_metrics.json"), "w", encoding="utf-8", newline="\n") as f:
            json.dump(metrics_out, f, indent=2)
            f.write("\n")

        _compose_grid_sheet(
            diff_tiles,
            cols=2,
            rows=2,
            tile_w=1024,
            tile_h=512,
            out_path=os.path.join(proof_dir, "overlay_diff_2x2.png"),
            header_text=f"VULTURE V8 GT3 — PIXEL-LOCKED SILHOUETTE IoU OVERLAY (AVG IoU: {avg_iou:.2f}%)",
            sub_legend=(
                f"YELLOW = Overlap   |   RED = Reference Missing in Own   |   "
                f"GREEN = Own Protruding Outside Reference   |   Avg Recall: {avg_rec:.2f}%  Avg Precision: {avg_prec:.2f}%"
            ),
        )
    elif ortho_metrics:
        avg_iou = sum(m["iou"] for m in ortho_metrics.values()) / len(ortho_metrics)
        _compose_grid_sheet(
            diff_tiles,
            cols=2,
            rows=2,
            tile_w=1024,
            tile_h=512,
            out_path=os.path.join(proof_dir, "overlay_diff_2x2.png"),
            header_text=f"VULTURE V8 GT3 — SILHOUETTE OVERLAY (PARTIAL AVG IoU: {avg_iou:.2f}%)",
            sub_legend="YELLOW = Overlap   |   RED = Reference Missing in Own   |   GREEN = Own Protruding",
        )

    # ---------------- 2) PERSPECTIVE COMPARISON & LIVERY SHOTS ----------------
    floor.hide_render = False
    scene.render.film_transparent = False
    scene.render.image_settings.color_mode = "RGB"
    scene.cycles.samples = int(samples)
    cd.type = "PERSP"
    cd.sensor_width = 36.0

    persp_plan = (
        ("own_01_front34_81",     "ref_01_front34_81",     "gelbschwarz"),
        ("own_02_rear34_81",      "ref_02_rear34_81",      "gelbschwarz"),
        ("own_03_high_rear34_81", "ref_03_high_rear34_81", "gelbschwarz"),
        ("own_05_closeup_nose",   "ref_05_closeup_nose",   "gelbschwarz"),
        ("own_06_closeup_boom",   "ref_06_closeup_boom",   "gelbschwarz"),
        ("own_07_closeup_rear",   "ref_07_closeup_rear",   "gelbschwarz"),
        ("own_08_front34_82",     "ref_08_front34_82",     "schwarzgelb"),
        ("own_09_front34_24",     "ref_09_front34_24",     "weissrot"),
    )

    cur_liv = "gelbschwarz"
    own_paths = {}
    for own_name, ref_key, lid in persp_plan:
        if lid != cur_liv:
            set_livery(mats, png_map, lid)
            cur_liv = lid
        entry = contract["persp"].get(ref_key) or DEFAULT_CAMERA_CONTRACT["persp"][ref_key]
        rx, ry = int(entry["res"][0]), int(entry["res"][1])
        scene.render.resolution_x = rx
        scene.render.resolution_y = ry
        cd.lens = float(entry["lens"])
        cam.location = ref_to_spec_bl(entry["loc"])
        _look_at(cam, ref_to_spec_bl(entry["tgt"]))

        out_p = os.path.join(proof_dir, f"{own_name}.png")
        scene.render.filepath = out_p
        bpy.ops.render.render(write_still=True)
        own_paths[own_name] = out_p

    # Restore default #81 livery after livery sweep
    set_livery(mats, png_map, "gelbschwarz")

    def ref_path(key):
        return os.path.join(ref_dir, f"{key}.png") if ref_dir else f"(no --ref-dir: {key}.png)"

    # ---------------- 3) SIDE-BY-SIDE VISUAL AUDIT CONTACT SHEETS ----------------
    _compose_grid_sheet(
        [
            (ref_path("ref_01_front34_81"), "REF | #81 Front 3/4 Hero"),
            (own_paths["own_01_front34_81"], "OWN | #81 Front 3/4 Hero (Eigenbau)"),
            (ref_path("ref_02_rear34_81"),  "REF | #81 Rear 3/4 Hero"),
            (own_paths["own_02_rear34_81"], "OWN | #81 Rear 3/4 Hero (Eigenbau)"),
        ],
        cols=2,
        rows=2,
        tile_w=960,
        tile_h=600,
        out_path=os.path.join(proof_dir, "compare_hero_2x2.png"),
        header_text="VULTURE V8 GT3 — HERO SIDE-BY-SIDE CALIBRATION (REF vs OWN)",
    )

    _compose_grid_sheet(
        [
            (ref_path("ref_05_closeup_nose"),   "REF | Close-Up Nose, Canards & 7+4 LEDs"),
            (own_paths["own_05_closeup_nose"],  "OWN | Close-Up Nose, Canards & 7+4 LEDs"),
            (ref_path("ref_06_closeup_boom"),   "REF | Close-Up Boomerang Intake, Door & Wheel"),
            (own_paths["own_06_closeup_boom"],  "OWN | Close-Up Boomerang Intake, Door & Wheel"),
            (ref_path("ref_07_closeup_rear"),   "REF | Close-Up Rear Chevrons, Diffuser & Wing"),
            (own_paths["own_07_closeup_rear"],  "OWN | Close-Up Rear Chevrons, Diffuser & Wing"),
        ],
        cols=2,
        rows=3,
        tile_w=960,
        tile_h=600,
        out_path=os.path.join(proof_dir, "compare_closeups_3x2.png"),
        header_text="VULTURE V8 GT3 — CLOSE-UP DETAIL CALIBRATION (REF vs OWN)",
    )

    _compose_grid_sheet(
        [
            (own_paths["own_01_front34_81"],     "#81 Gelb / Schwarz — Front 3/4 Hero"),
            (own_paths["own_03_high_rear34_81"], "#81 Gelb / Schwarz — High Rear 3/4 & V8 Bay"),
            (own_paths["own_08_front34_82"],     "#82 Schwarz / Gelb — Front 3/4 Hero"),
            (own_paths["own_09_front34_24"],     "#24 Weiß / Rot — Front 3/4 Hero"),
        ],
        cols=2,
        rows=2,
        tile_w=960,
        tile_h=600,
        out_path=os.path.join(proof_dir, "own_liveries_2x2.png"),
        header_text="VULTURE V8 GT3 (EIGENBAU) — ALL 3 LIVERIES & HIGH V8 OVERVIEW",
    )

    print(f"Vulture V8 GT3 calibration audit complete on {dev} -> {proof_dir}", flush=True)
    return ortho_metrics


# ---------------- CLI Entrypoint ----------------

def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser(
        description="Build, export, PBR-bake & pixel-locked-audit the Vulture V8 GT3 for OmegaSim."
    )
    ap.add_argument("--proof-dir", default="", help="Output folder for calibration & audit sheets")
    ap.add_argument("--ref-dir", default="", help="Reference directory containing camera_contract.json & ortho_*_rgba.png")
    ap.add_argument("--samples", type=int, default=36, help="Cycles sample count (default: 36)")
    ap.add_argument("--skip-previews", action="store_true", help="Skip vorschau_einheitlich.py unified garage previews")
    ap.add_argument("--skip-pbr", action="store_true", help="Skip bake_car_pbr_v2112.py PBR ORM+Normal baking")
    ap.add_argument("--no-export", action="store_true", help="Render calibration audit without overwriting img/autos/vulture_v8/")
    return ap.parse_args(argv)


def main():
    t0 = time.perf_counter()
    args = parse_args()

    cycles_utils.clear_scene()

    with tempfile.TemporaryDirectory(prefix="vulture_v8_tex_") as tmp_dir:
        tex_out_dir = os.path.join(tmp_dir, "webp_staging") if args.no_export else spec.OUT_DIR
        if not args.no_export:
            os.makedirs(spec.OUT_DIR, exist_ok=True)

        # 1. Procedural 2048x2048 liveries, 4x4 details, glass & wheel atlases
        _, png_map = generate_all_assets_textures(tex_out_dir, tmp_dir)

        # 2. Cycles Principled BSDF materials (opaque clearcoated paint + emissive 24h LEDs)
        mats = make_materials(png_map)

        # 3. Modular 3D exterior geometry
        body_objs, bvh_ref_obj, anchors = body.build_body(mats, spec.TEX_FILES)
        mech_objs, headlamps, wischer_meta = _invoke_build_mechanics(
            mats, spec.TEX_FILES, bvh_ref_obj, anchors
        )
        wheel_objs = wheels.build_wheels(mats, spec.TEX_FILES)
        objs = [o for o in (list(body_objs) + list(mech_objs) + list(wheel_objs)) if o is not None]
        _configure_scene_visibility(objs, bvh_ref_obj)

        # 4. Export OmegaSim binary meshes, JSON metadata, k16 LOD, shadow.png, LIZENZ.txt & PBR maps
        if not args.no_export:
            export_omegasim(objs, headlamps, wischer_meta=wischer_meta, bvh_ref_obj=bvh_ref_obj)
            if not args.skip_pbr:
                run_pbr_baker()

        # 5. Pixel-Locked Ortho Silhouette IoU & Side-by-Side Visual Calibration Audit
        if args.proof_dir:
            render_calibration_audit(
                mats,
                png_map,
                args.proof_dir,
                ref_dir=args.ref_dir,
                samples=args.samples,
                bvh_ref_obj=bvh_ref_obj,
            )

    # 6. Unified dark-slate Cycles studio garage previews (vorschau*.webp)
    if not args.no_export and not args.skip_previews:
        run_unified_previews(samples=args.samples)

    print(f"Vulture V8 GT3 master pipeline finished in {time.perf_counter() - t0:.1f}s", flush=True)


if __name__ == "__main__":
    main()
