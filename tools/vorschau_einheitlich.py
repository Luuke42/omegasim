#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Unified dark-slate moody side-profile Blender 5.3 Cycles GPU studio preview renderer
for all OmegaSim vehicles (vorschau.webp + all alternate livery vorschau_*.webp
+ img/vf/vorschau.png for the RC Stunt Copter).

Features:
- Pure 95 mm telephoto side-profile framing (nose pointing right) for all ground cars.
- Slight side-3/4 telephoto framing (nose pointing right) for aircraft, helis & drones
  with exact 8-corner camera-space bounding so wings/rotors never clip.
- Physical curved dark-slate studio cyclorama with realistic Cycles contact shadows
  and subtle satiny floor reflections (no fake oval PIL shadows).
- 5-light automotive studio softbox rig + AgX Medium High Contrast (exposure -0.35).
- Respects auto.json `glas.schwarz` (glossy opaque black cabin glass for hollow-cabin
  models while keeping headlight/taillight lenses crystal clear).
- Adaptive WebP quality cap (<= 39.5 KB) so every preview passes selftest size limits.

Usage:
    "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --python tools/vorschau_einheitlich.py
    "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --python tools/vorschau_einheitlich.py -- p992gt3r fmccentre04 rcheli_ec135
    "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --python tools/vorschau_einheitlich.py -- --all --samples 36 --sheet scratch/sheet
"""

import io
import json
import math
import os
import re
import struct
import sys
import tempfile

import bpy
import numpy as np
from mathutils import Vector
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
AUTOS = os.path.join(REPO, "img", "autos")

if HERE not in sys.path:
    sys.path.insert(0, HERE)

from blender import cycles_utils
import bin_kompakt

GLAS_ROLLEN = {"glas", "scheinwerferglas", "scheibe"}

RE_LIGHT_GLASS = re.compile(
    r"HEADL|FLGT|WIRLGT|WILIGHTS|WIHL|FOGLIGHT|TAILLIGHT|LIGHTSGLASS|SCHEINWERFER",
    re.I,
)
RE_GLASS_BORDER = re.compile(r"BORDER|FRAME|RAHMEN|SUNSHAD", re.I)
RE_MATTE_PART = re.compile(
    r"SCHWARZ|CARBON|GRID|GRILLE|RADIATOR|MECHANIC|BANNER|UNDER|WIPER|STEER|^INT_|INTERIOR|SEAT",
    re.I,
)
RE_METAL_PART = re.compile(r"MIRROR|EXALT|EXHAUST|CALIPER|CHROME", re.I)
RE_RIM = re.compile(r"RIM|FELGE|WHEEL", re.I)
RE_TIRE = re.compile(r"TIRE|TYRE|REIFEN|RUBBER|GUMMI", re.I)
RE_LACK_EXCLUDE = re.compile(
    r"^(EXHAUST|ENGINE|ANTENNA|PLATE|GRILLE|REARGRILLE|WIPER|UNDER)"
)

MAX_WEBP_BYTES = 39500  # Strictly under 40960 B selftest limit


# Exact OmegaSim -> Blender coordinate map (even cyclic permutation, det = +1):
#   OmegaSim: +X left, +Y up, +Z front
#   Blender:  +X front, +Y left, +Z up
def vf_to_bl(arr):
    out = np.empty_like(arr, dtype=np.float32)
    out[:, 0] = arr[:, 2]
    out[:, 1] = arr[:, 0]
    out[:, 2] = arr[:, 1]
    return out


def load_model(model_dir):
    pj = os.path.join(model_dir, "auto.json")
    pb = os.path.join(model_dir, "auto.bin")
    meta, verts, idx_all = bin_kompakt.lesen(pj, pb)
    return meta, verts, idx_all


def load_fallback_wheel():
    v5r_dir = os.path.join(AUTOS, "v5r")
    meta, verts, idx_all = load_model(v5r_dir)
    rad_teile = [t for t in meta["teile"] if t.get("gruppe") == "rad"]
    return v5r_dir, verts, idx_all, rad_teile


def classify_material(part, is_wheel=False, glas_schwarz=False):
    name = str(part.get("name") or "")
    rolle = part.get("rolle") or ""
    if rolle == "scheinwerferglas":
        return "light_glass"
    if rolle in ("glas", "scheibe"):
        if RE_LIGHT_GLASS.search(name):
            return "light_glass"
        if rolle == "scheibe" and RE_GLASS_BORDER.search(name):
            return "anbau"
        if glas_schwarz:
            return "black_glass"
        return "glass"
    if rolle == "scheinwerfer":
        return "headlight"
    if rolle == "ruecklicht":
        return "taillight"
    if is_wheel:
        if RE_TIRE.search(name):
            return "tire"
        if RE_RIM.search(name):
            return "rim"
        return "wheel_mixed"
    if RE_MATTE_PART.search(name):
        return "matte"
    if RE_METAL_PART.search(name):
        return "metal"
    if rolle == "anbau":
        return "anbau"
    if (not rolle or rolle in ("karosserie", "lack")) and not RE_LACK_EXCLUDE.search(name):
        return "paint"
    return "matte"


def get_bl_image(img_cache, path):
    ap = os.path.abspath(path)
    if ap in img_cache:
        return img_cache[ap]
    pil = Image.open(ap).convert("RGBA")
    tmp_png = os.path.join(tempfile.gettempdir(), f"vse_tex_{abs(hash(ap))}_{os.getpid()}.png")
    pil.save(tmp_png, "PNG")
    bl_img = bpy.data.images.load(tmp_png, check_existing=False)
    bl_img.pack()
    try:
        os.remove(tmp_png)
    except OSError:
        pass
    img_cache[ap] = bl_img
    return bl_img


def make_material(name, tex_path, kind, img_cache):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex_node = nt.nodes.new("ShaderNodeTexImage")
    tex_node.image = get_bl_image(img_cache, tex_path)
    tex_node.extension = "REPEAT"

    if kind == "black_glass":
        # Sleek opaque jet-black privacy glass for hollow-cabin models
        bsdf.inputs["Base Color"].default_value = (0.010, 0.012, 0.016, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.04
        bsdf.inputs["Metallic"].default_value = 0.12
        if "IOR" in bsdf.inputs:
            bsdf.inputs["IOR"].default_value = 1.52
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = 0.90
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = 1.0
            bsdf.inputs["Coat Roughness"].default_value = 0.02
        if "Alpha" in bsdf.inputs:
            bsdf.inputs["Alpha"].default_value = 1.0
    elif kind == "light_glass":
        # Clear glossy lens cover over headlight / taillight reflectors
        bsdf.inputs["Base Color"].default_value = (0.85, 0.90, 0.96, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.03
        bsdf.inputs["Metallic"].default_value = 0.05
        if "IOR" in bsdf.inputs:
            bsdf.inputs["IOR"].default_value = 1.52
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = 0.90
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = 1.0
            bsdf.inputs["Coat Roughness"].default_value = 0.02
        if "Alpha" in bsdf.inputs:
            math_n = nt.nodes.new("ShaderNodeMath")
            math_n.operation = "MULTIPLY"
            math_n.inputs[1].default_value = 0.34
            nt.links.new(tex_node.outputs["Alpha"], math_n.inputs[0])
            clamp_n = nt.nodes.new("ShaderNodeClamp")
            clamp_n.inputs["Min"].default_value = 0.14
            clamp_n.inputs["Max"].default_value = 0.32
            nt.links.new(math_n.outputs["Value"], clamp_n.inputs["Value"])
            nt.links.new(clamp_n.outputs["Result"], bsdf.inputs["Alpha"])
    elif kind == "glass":
        bsdf.inputs["Base Color"].default_value = (0.04, 0.055, 0.08, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.04
        bsdf.inputs["Metallic"].default_value = 0.15
        if "IOR" in bsdf.inputs:
            bsdf.inputs["IOR"].default_value = 1.5
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = 0.85
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = 1.0
            bsdf.inputs["Coat Roughness"].default_value = 0.02
        if "Alpha" in bsdf.inputs:
            math_n = nt.nodes.new("ShaderNodeMath")
            math_n.operation = "MULTIPLY"
            math_n.inputs[1].default_value = 0.70
            nt.links.new(tex_node.outputs["Alpha"], math_n.inputs[0])
            clamp_n = nt.nodes.new("ShaderNodeClamp")
            clamp_n.inputs["Min"].default_value = 0.42
            clamp_n.inputs["Max"].default_value = 0.82
            nt.links.new(math_n.outputs["Value"], clamp_n.inputs["Value"])
            nt.links.new(clamp_n.outputs["Result"], bsdf.inputs["Alpha"])
    else:
        nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])

    if kind == "paint":
        bsdf.inputs["Metallic"].default_value = 0.12
        bsdf.inputs["Roughness"].default_value = 0.24
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = 0.92
            bsdf.inputs["Coat Roughness"].default_value = 0.05
    elif kind == "anbau":
        bsdf.inputs["Metallic"].default_value = 0.06
        bsdf.inputs["Roughness"].default_value = 0.38
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = 0.35
            bsdf.inputs["Coat Roughness"].default_value = 0.12
    elif kind == "metal":
        bsdf.inputs["Metallic"].default_value = 0.82
        bsdf.inputs["Roughness"].default_value = 0.26
    elif kind == "rim":
        bsdf.inputs["Metallic"].default_value = 0.78
        bsdf.inputs["Roughness"].default_value = 0.24
    elif kind == "tire":
        bsdf.inputs["Metallic"].default_value = 0.0
        bsdf.inputs["Roughness"].default_value = 0.82
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = 0.22
    elif kind == "wheel_mixed":
        bsdf.inputs["Metallic"].default_value = 0.35
        bsdf.inputs["Roughness"].default_value = 0.48
    elif kind == "headlight":
        bsdf.inputs["Metallic"].default_value = 0.35
        bsdf.inputs["Roughness"].default_value = 0.12
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = 0.9
            bsdf.inputs["Coat Roughness"].default_value = 0.04
    elif kind == "taillight":
        bsdf.inputs["Metallic"].default_value = 0.15
        bsdf.inputs["Roughness"].default_value = 0.16
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = 0.9
            bsdf.inputs["Coat Roughness"].default_value = 0.04
    elif kind == "matte":
        bsdf.inputs["Metallic"].default_value = 0.04
        bsdf.inputs["Roughness"].default_value = 0.72
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = 0.28

    return mat


def build_mesh_object(name, verts_bl, normals_bl, uvs_bl, faces, mat, flip_winding=False):
    me = bpy.data.meshes.new(name)
    vlist = verts_bl.tolist()
    if flip_winding:
        flist = [[int(f[0]), int(f[2]), int(f[1])] for f in faces]
    else:
        flist = [[int(f[0]), int(f[1]), int(f[2])] for f in faces]
    me.from_pydata(vlist, [], flist)

    if len(me.polygons) > 0:
        uv_layer = me.uv_layers.new(name="UVMap")
        uv_flat = np.empty((len(flist) * 3, 2), dtype=np.float32)
        f_arr = np.asarray(flist, dtype=np.int32).reshape(-1)
        uv_flat[:, 0] = uvs_bl[f_arr, 0]
        uv_flat[:, 1] = uvs_bl[f_arr, 1]
        uv_layer.data.foreach_set("uv", uv_flat.reshape(-1))

        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
        nrms = normals_bl[f_arr].copy()
        lens = np.linalg.norm(nrms, axis=1, keepdims=True)
        bad = lens[:, 0] < 1e-6
        if np.any(bad):
            nrms[bad] = np.array([0.0, 0.0, 1.0], dtype=np.float32)
            lens[bad] = 1.0
        nrms /= lens
        try:
            me.normals_split_custom_set(nrms.tolist())
        except Exception:
            pass

    me.validate(verbose=False)
    me.update()
    obj = bpy.data.objects.new(name, me)
    obj.data.materials.append(mat)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def extract_part_mesh(
    verts, idx_all, part, pos_vf_transform=None, nrm_vf_transform=None, nrm_scale=None, flip_winding=False
):
    e0 = int(part.get("ecke0") or 0)
    i0 = int(part["index0"])
    ni = int(part["indizes"])
    if ni < 3:
        return None
    raw_idx = idx_all[i0 : i0 + ni].astype(np.int32)
    uniq, inv = np.unique(raw_idx, return_inverse=True)
    sub_v = verts[e0 + uniq]
    pos = sub_v[:, 0:3].copy()
    nrm = sub_v[:, 3:6].copy()
    uv = sub_v[:, 6:8].copy()
    uv[:, 1] = 1.0 - uv[:, 1]  # OmegaSim top-left origin -> Blender bottom-left origin

    if pos_vf_transform is not None:
        pos = pos_vf_transform(pos)
    if nrm_vf_transform is not None:
        nrm = nrm_vf_transform(nrm)
    if nrm_scale is not None:
        nrm = nrm * nrm_scale

    pos_bl = vf_to_bl(pos)
    nrm_bl = vf_to_bl(nrm)
    faces = inv.reshape(-1, 3)
    keep = (faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 0] != faces[:, 2])
    faces = faces[keep]
    if len(faces) == 0:
        return None
    return pos_bl, nrm_bl, uv, faces, flip_winding


def vf_rad_x(r, halb_w):
    return max(r["spur"] / 2.0, min(halb_w - 0.03 - 0.5 * r["breite"], r["spur"] / 2.0 + 0.06))


def look_at(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


def setup_moody_studio(samples=36):
    scene = bpy.context.scene
    dev = cycles_utils.setup_cycles(scene, samples=samples, use_denoise=True, prefer_gpu=True)
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = -0.35

    world = bpy.data.worlds.new("MoodyStudioWorld")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    rmp = nt.nodes.new("ShaderNodeValToRGB")
    rmp.color_ramp.elements[0].position = 0.0
    rmp.color_ramp.elements[0].color = (0.025, 0.030, 0.040, 1.0)
    rmp.color_ramp.elements[1].position = 0.65
    rmp.color_ramp.elements[1].color = (0.14, 0.165, 0.21, 1.0)
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], rmp.inputs["Fac"])
    nt.links.new(rmp.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 0.70
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    scene.render.resolution_x = 640
    scene.render.resolution_y = 360
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    return dev


def add_cyclorama(c, lo_z, span, depth_y=2.0, scale=1.0):
    """Smooth dark-slate curved studio floor + backdrop (camera on -Y side looking +Y).

    For standard ground cars (scale == 1.0, depth_y <= 3.0) this matches the exact
    approved studio geometry of scratch/test_side_vorschau.py. For wide aircraft or
    tiny drones, dimensions scale smoothly so wings never clip the curved wall.
    """
    s = max(0.35, float(scale))
    y_back = max(3.0 * s, c.y + depth_y * 0.5 + 1.8 * s)
    r = 2.6 * s
    y_front = min(-12.0 * s, c.y - depth_y * 0.5 - 10.0 * s)
    ys = [
        y_front,
        c.y - 5.0 * s,
        c.y - 2.0 * s,
        c.y,
        c.y + 0.6 * (y_back - c.y),
        y_back,
    ]
    zs = [lo_z] * len(ys)
    y0, z0 = y_back, lo_z + r
    for k in range(1, 17):
        a = -math.pi * 0.5 + (math.pi * 0.5) * (k / 16.0)
        ys.append(y0 + r * math.cos(a))
        zs.append(z0 + r * math.sin(a))
    ys.append(y0 + r)
    zs.append(lo_z + 10.0 * s)

    half_x = max(14.0 * s, span * 5.0)
    verts = []
    faces = []
    n = len(ys)
    for x in (c.x - half_x, c.x + half_x):
        for y, z in zip(ys, zs):
            verts.append((x, y, z))
    for i in range(n - 1):
        faces.append((i, i + 1, n + i + 1, n + i))

    me = bpy.data.meshes.new("StudioCyclorama")
    me.from_pydata(verts, [], faces)
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.update()
    obj = bpy.data.objects.new("StudioCyclorama", me)
    bpy.context.scene.collection.objects.link(obj)

    mat = bpy.data.materials.new("StudioBackdropMat")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    map_r = nt.nodes.new("ShaderNodeMapRange")
    map_r.inputs["From Min"].default_value = lo_z
    map_r.inputs["From Max"].default_value = lo_z + 4.2 * s
    map_r.inputs["To Min"].default_value = 0.0
    map_r.inputs["To Max"].default_value = 1.0
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.042, 0.048, 0.058, 1.0)
    ramp.color_ramp.elements[1].position = 1.0
    ramp.color_ramp.elements[1].color = (0.072, 0.082, 0.098, 1.0)
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], map_r.inputs["Value"])
    nt.links.new(map_r.outputs["Result"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])

    rough_r = nt.nodes.new("ShaderNodeMapRange")
    rough_r.inputs["From Min"].default_value = lo_z
    rough_r.inputs["From Max"].default_value = lo_z + 0.6 * s
    rough_r.inputs["To Min"].default_value = 0.42
    rough_r.inputs["To Max"].default_value = 0.88
    nt.links.new(sep.outputs["Z"], rough_r.inputs["Value"])
    nt.links.new(rough_r.outputs["Result"], bsdf.inputs["Roughness"])
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.28
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    obj.data.materials.append(mat)
    return obj


def add_studio_lights(c, lo_v, sz, scale=1.0):
    """5-light automotive dark-slate studio rig (scales cleanly for aircraft & drones)."""
    s = max(0.35, float(scale))
    e_sc = s * s  # inverse-square energy preservation when scaling studio size

    def add_rect_light(name, loc, target, energy, sx, sy, col):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.shape = "RECTANGLE"
        ld.size = sx
        ld.size_y = sy
        ld.energy = energy
        ld.color = col
        lo = bpy.data.objects.new(name, ld)
        bpy.context.scene.collection.objects.link(lo)
        lo.location = loc
        look_at(lo, target)

    over_z = lo_v.z + max(3.45 * s, sz.z + 1.6 * s)
    rim_z = lo_v.z + max(2.90 * s, sz.z + 1.3 * s)

    # 1. Overhead automotive softbox strip
    add_rect_light(
        "OverheadBank",
        (c.x, c.y - 1.15 * s, over_z),
        (c.x, c.y, lo_v.z + sz.z * 0.45),
        energy=290.0 * e_sc,
        sx=max(sz.x * 1.25, 5.2 * s),
        sy=1.1 * s,
        col=(1.0, 0.985, 0.96),
    )
    # 2. Gentle camera-side front-3/4 fill
    add_rect_light(
        "SideFill",
        (c.x + 2.8 * s, c.y - 5.0 * s, lo_v.z + 1.35 * s),
        (c.x + 0.2 * s, c.y, lo_v.z + sz.z * 0.42),
        energy=210.0 * e_sc,
        sx=4.2 * s,
        sy=2.0 * s,
        col=(0.94, 0.97, 1.0),
    )
    # 3. Rear-side subtle balance fill
    add_rect_light(
        "RearSideFill",
        (c.x - 3.4 * s, c.y - 4.6 * s, lo_v.z + 1.2 * s),
        (c.x - 0.6 * s, c.y, lo_v.z + sz.z * 0.45),
        energy=115.0 * e_sc,
        sx=3.4 * s,
        sy=1.8 * s,
        col=(0.90, 0.95, 1.0),
    )
    # 4. Top-back rim strip to sculpt silhouette against dark-slate backdrop
    add_rect_light(
        "BackRim",
        (c.x, c.y + max(3.4 * s, sz.y * 0.5 + 2.0 * s), rim_z),
        (c.x, c.y, lo_v.z + sz.z * 0.55),
        energy=260.0 * e_sc,
        sx=max(sz.x * 1.3, 5.5 * s),
        sy=0.85 * s,
        col=(0.86, 0.93, 1.0),
    )
    # 5. Soft backdrop glow spot behind vehicle (brighter for angled wide air shots)
    add_rect_light(
        "WallGlow",
        (c.x, c.y + max(1.2 * s, sz.y * 0.35), lo_v.z + 1.7 * s),
        (c.x, c.y + max(5.6 * s, sz.y * 0.5 + 4.4 * s), lo_v.z + 1.6 * s),
        energy=95.0 * e_sc if scale != 1.0 else 75.0,
        sx=5.4 * s if scale != 1.0 else 4.6,
        sy=2.0 * s if scale != 1.0 else 1.6,
        col=(0.82, 0.89, 1.0),
    )


def setup_camera_ground(c, lo_v, sz):
    """Exact approved 95 mm telephoto pure side-profile camera (+X nose pointing RIGHT)."""
    cam_d = bpy.data.cameras.new("Cam")
    cam_d.lens = 95.0
    cam_d.sensor_width = 36.0
    cam = bpy.data.objects.new("Cam", cam_d)
    bpy.context.scene.collection.objects.link(cam)
    bpy.context.scene.camera = cam

    tan_h = 18.0 / 95.0
    tan_v = (18.0 * 9.0 / 16.0) / 95.0
    dist_w = (sz.x * 0.5) / (0.83 * tan_h) + sz.y * 0.5
    dist_h = (sz.z * 0.5) / (0.64 * tan_v) + sz.y * 0.5
    dist = max(dist_w, dist_h)

    vis_h = 2.0 * (dist - sz.y * 0.5) * tan_v
    target_z = lo_v.z + 0.32 * vis_h
    cam_z = target_z + sz.z * 0.06
    cam.location = (c.x, c.y - dist, cam_z)
    look_at(cam, (c.x, c.y, target_z))
    return cam


def setup_camera_air(verts_sample, c, lo_v, hi_v, az_deg=18.0, el_deg=9.0):
    """Side-hero telephoto camera for aircraft, helicopters & drones (nose pointing right)
    using actual projected mesh vertices so framing fills ~84% width / ~72% height without clipping."""
    cam_d = bpy.data.cameras.new("Cam")
    cam_d.lens = 82.0
    cam_d.sensor_width = 36.0
    cam = bpy.data.objects.new("Cam", cam_d)
    bpy.context.scene.collection.objects.link(cam)
    bpy.context.scene.camera = cam

    tan_h = 18.0 / 82.0
    tan_v = (18.0 * 9.0 / 16.0) / 82.0

    # Unit vector from target to camera: mostly -Y (pure side), slightly +X (front-right), +Z (above)
    az = math.radians(az_deg)
    el = math.radians(el_deg)
    v_dir = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el))).normalized()
    fwd = -v_dir
    world_up = Vector((0.0, 0.0, 1.0))
    right = fwd.cross(world_up).normalized()
    up = right.cross(fwd).normalized()

    pts = np.asarray(verts_sample, dtype=np.float64)
    r_v = np.array([right.x, right.y, right.z], dtype=np.float64)
    u_v = np.array([up.x, up.y, up.z], dtype=np.float64)
    f_v = np.array([fwd.x, fwd.y, fwd.z], dtype=np.float64)

    pr = pts @ r_v
    pu = pts @ u_v
    pf = pts @ f_v

    # Center framing in screen space (right, up) with exact perspective per-vertex distance
    r_mid = 0.5 * (pr.min() + pr.max())
    u_mid = 0.5 * (pu.min() + pu.max())
    f_mid = 0.5 * (pf.min() + pf.max())
    dr = np.abs(pr - r_mid)
    du = np.abs(pu - u_mid)
    # Distance from target plane along camera ray: vertex depth relative to f_mid is (pf - f_mid),
    # closer vertices (smaller pf) need larger margin: d - (f_mid - pf) > dr / (fill * tan_h)
    depth_shift = f_mid - pf
    dist_h = float(np.max(dr / (0.85 * tan_h) + depth_shift))
    dist_v = float(np.max(du / (0.72 * tan_v) + depth_shift))
    dist = max(dist_h, dist_v)

    # Reconstruct world-space screen-centered target, nudged slightly up so skids/wheels ground nicely
    u_span = pu.max() - pu.min()
    target_np = r_mid * r_v + (u_mid - u_span * 0.04) * u_v + f_mid * f_v
    target = Vector(target_np.tolist())
    cam.location = target + v_dir * dist
    look_at(cam, target)
    return cam


def save_webp_capped(im, out_webp, max_bytes=MAX_WEBP_BYTES):
    """Save RGB PIL image as WebP, stepping quality down only if needed to stay <= max_bytes."""
    for q in (90, 86, 82, 78, 74, 68, 60, 52):
        buf = io.BytesIO()
        im.save(buf, "WEBP", quality=q, method=6)
        data = buf.getvalue()
        if len(data) <= max_bytes or q == 52:
            with open(out_webp, "wb") as f:
                f.write(data)
            return len(data), q
    return 0, 0


def render_car_all_liveries(model_dir, fallback_wheel, samples=36):
    car_id = os.path.basename(model_dir)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    dev = setup_moody_studio(samples=samples)

    meta, verts, idx_all = load_model(model_dir)
    ph = meta["physik"]
    is_flug = bool(meta.get("flugzeug"))
    is_heli = bool(meta.get("helikopter"))
    is_drohne = bool(meta.get("drohne"))
    is_air = bool(is_flug or is_heli or is_drohne or car_id.startswith("rc"))
    glas_schwarz = bool((meta.get("glas") or {}).get("schwarz"))

    boden = 0.0
    if not is_air:
        boden = (
            ph["reifen"]["vorn"].get("bodenfreiheit", 0.0)
            + ph["reifen"]["hinten"].get("bodenfreiheit", 0.0)
        ) * 0.5

    # Taildragger pitch for aircraft with main gear ahead of tailwheel (haupt[2] > heck[2])
    fw = meta.get("fahrwerk") if is_flug else None
    pitch_th = 0.0
    if fw and fw["haupt"][2] > fw["heck"][2]:
        pitch_th = math.atan2(fw["heck"][1] - fw["haupt"][1], fw["haupt"][2] - fw["heck"][2])
    cos_th = math.cos(pitch_th)
    sin_th = math.sin(pitch_th)

    img_cache = {}
    mat_slots = []  # list of (mat, base_tex_name, kind)
    nur_livree = []  # list of (object, livery id): parts shown with one livery only (teile[].nurLivree)

    lo_b = np.array([1e9, 1e9, 1e9], dtype=np.float64)
    hi_b = np.array([-1e9, -1e9, -1e9], dtype=np.float64)
    air_verts_samples = []

    def track_bounds(pos_bl):
        nonlocal lo_b, hi_b
        lo_b = np.minimum(lo_b, pos_bl.min(axis=0))
        hi_b = np.maximum(hi_b, pos_bl.max(axis=0))
        if is_air and len(pos_bl) > 0:
            step = max(1, len(pos_bl) // 1500)
            air_verts_samples.append(pos_bl[::step])

    # Build body parts (skip in-flight spinning motion-blur rotordisk plates in parked studio shots)
    body_parts = [
        t for t in meta["teile"]
        if t.get("gruppe") != "rad" and t.get("rolle") != "rotordisk"
    ]
    for i, part in enumerate(body_parts):
        tex_name = part["tex"]
        tex_path = os.path.join(model_dir, tex_name)
        if not os.path.isfile(tex_path):
            continue
        kind = classify_material(part, is_wheel=False, glas_schwarz=glas_schwarz)
        mat = make_material(f"b_{i}_{tex_name}", tex_path, kind, img_cache)

        def xform_body(p, _boden=boden, _ct=cos_th, _st=sin_th, _pitch=pitch_th):
            p = p.copy()
            p[:, 1] += _boden
            if _pitch != 0.0:
                y0 = p[:, 1].copy()
                z0 = p[:, 2].copy()
                p[:, 1] = y0 * _ct + z0 * _st
                p[:, 2] = z0 * _ct - y0 * _st
            return p

        def xform_nrm(n, _ct=cos_th, _st=sin_th, _pitch=pitch_th):
            if _pitch == 0.0:
                return n
            n = n.copy()
            y0 = n[:, 1].copy()
            z0 = n[:, 2].copy()
            n[:, 1] = y0 * _ct + z0 * _st
            n[:, 2] = z0 * _ct - y0 * _st
            return n

        ext = extract_part_mesh(
            verts, idx_all, part, pos_vf_transform=xform_body, nrm_vf_transform=xform_nrm
        )
        if ext is None:
            continue
        pos_bl, nrm_bl, uv, faces, fw_flag = ext
        track_bounds(pos_bl)
        ob = build_mesh_object(f"body_{i}", pos_bl, nrm_bl, uv, faces, mat, flip_winding=fw_flag)
        if part.get("nurLivree"):
            nur_livree.append((ob, part["nurLivree"]))
        mat_slots.append((mat, tex_name, kind))

    # Build 4 wheels for 4-wheel ground vehicles only (NEVER on aircraft/helis/drones/motorcycles)
    own_rad = [t for t in meta["teile"] if t.get("gruppe") == "rad"]
    if not is_air and not meta.get("motorrad"):
        if own_rad:
            w_dir, w_verts, w_idx, w_parts = model_dir, verts, idx_all, own_rad
            use_fb = False
        else:
            w_dir, w_verts, w_idx, w_parts = fallback_wheel
            use_fb = True

        halb_w = ph.get("breite", 2.0) * 0.5
        achs = {"vorn": ph["vorderachse"], "hinten": ph["hinterachse"]}
        for seite in (-1.0, 1.0):
            for ax in ("vorn", "hinten"):
                r = ph["reifen"][ax]
                z_ax = achs[ax]
                x_w = seite * (vf_rad_x(r, halb_w) if use_fb else r["spur"] * 0.5)
                skala = np.array([seite * r["breite"], 2.0 * r["radius"], 2.0 * r["radius"]], dtype=np.float32)
                versatz = np.array([x_w, r["radius"], z_ax], dtype=np.float32)
                nrm_sc = np.array([seite, 1.0, 1.0], dtype=np.float32)
                flip_w = seite < 0.0
                for j, part in enumerate(w_parts):
                    if part.get("achse") and part.get("achse") != ax:
                        continue
                    tex_name = part["tex"]
                    tex_path = os.path.join(w_dir, tex_name)
                    if not os.path.isfile(tex_path):
                        continue
                    kind = classify_material(part, is_wheel=True, glas_schwarz=False)
                    mat = make_material(f"w_{ax}_{int(seite)}_{j}_{tex_name}", tex_path, kind, img_cache)

                    def xform_w(p, _s=skala, _v=versatz):
                        return p * _s + _v

                    ext = extract_part_mesh(
                        w_verts, w_idx, part, pos_vf_transform=xform_w, nrm_scale=nrm_sc, flip_winding=flip_w
                    )
                    if ext is None:
                        continue
                    pos_bl, nrm_bl, uv, faces, fw_flag = ext
                    track_bounds(pos_bl)
                    ob = build_mesh_object(f"wheel_{ax}_{int(seite)}_{j}", pos_bl, nrm_bl, uv, faces, mat, flip_winding=fw_flag)
                    if part.get("nurLivree"):
                        nur_livree.append((ob, part["nurLivree"]))
                    if not use_fb:
                        mat_slots.append((mat, tex_name, kind))

    lo_v = Vector(lo_b.tolist())
    hi_v = Vector(hi_b.tolist())
    c = (lo_v + hi_v) * 0.5
    sz = hi_v - lo_v
    span = max(sz.x, sz.y)

    # Studio scale: exactly 1.0 for normal ground cars (matches approved test_side_vorschau.py),
    # proportionally scaled for large aircraft or small drones.
    if is_air:
        studio_scale = max(0.40, span / 4.6)
    else:
        studio_scale = 1.0

    add_cyclorama(c, lo_v.z - 0.002 * studio_scale, span, depth_y=sz.y, scale=studio_scale)
    add_studio_lights(c, lo_v, sz, scale=studio_scale)

    if is_drohne:
        pts_all = np.vstack(air_verts_samples) if air_verts_samples else np.array([lo_b, hi_b])
        setup_camera_air(pts_all, c, lo_v, hi_v, az_deg=26.0, el_deg=17.0)
    elif is_air:
        pts_all = np.vstack(air_verts_samples) if air_verts_samples else np.array([lo_b, hi_b])
        setup_camera_air(pts_all, c, lo_v, hi_v, az_deg=16.0, el_deg=8.0)
    else:
        setup_camera_ground(c, lo_v, sz)

    # Build livery render list matching auto.json livree semantics
    liv = meta.get("livree") or {}
    paint_base = liv.get("paint")
    anbau_base = liv.get("anbau")
    render_jobs = []  # (out_filename, swap_dict)

    liv_list = liv.get("list") or []
    has_named_vorschau = False
    for entry in liv_list:
        vs = entry.get("vorschau")
        if not vs:
            continue
        has_named_vorschau = True
        swaps = {}
        if paint_base and entry.get("tex"):
            swaps[paint_base] = entry["tex"]
        if anbau_base and entry.get("anbauTex"):
            swaps[anbau_base] = entry["anbauTex"]
        elif isinstance(entry.get("anbauTex"), dict):
            swaps.update(entry["anbauTex"])
        for k, v in (entry.get("radTex") or {}).items():
            swaps[k] = v
        render_jobs.append((vs, swaps))

    if has_named_vorschau:
        out_names = {j[0] for j in render_jobs}
        if "vorschau.webp" in out_names:
            if os.path.isfile(os.path.join(model_dir, "vorschau_original.webp")):
                render_jobs.append(("vorschau_original.webp", {}))
        else:
            render_jobs.insert(0, ("vorschau.webp", {}))
    else:
        render_jobs.append(("vorschau.webp", {}))

    # Save base images per material so swaps reset cleanly across liveries
    base_tex_map = {}
    for mat, tex_name, _kind in mat_slots:
        if tex_name not in base_tex_map:
            tp = os.path.join(model_dir, tex_name)
            if os.path.isfile(tp):
                base_tex_map[tex_name] = get_bl_image(img_cache, tp)

    scene = bpy.context.scene
    tmp_png = os.path.join(tempfile.gettempdir(), f"vse_out_{car_id}_{os.getpid()}.png")
    done = []
    livree_id = {e.get("vorschau"): e.get("id") for e in liv_list}
    for out_file, swaps in render_jobs:
        for ob, lid in nur_livree:
            ob.hide_render = lid != livree_id.get(out_file)
        for mat, tex_name, _kind in mat_slots:
            swap_file = swaps.get(tex_name)
            target_img = None
            if swap_file:
                sp = os.path.join(model_dir, swap_file)
                if os.path.isfile(sp):
                    target_img = get_bl_image(img_cache, sp)
            if target_img is None:
                target_img = base_tex_map.get(tex_name)
            if target_img is None:
                continue
            for node in mat.node_tree.nodes:
                if node.type == "TEX_IMAGE":
                    node.image = target_img
                    break

        scene.render.filepath = tmp_png
        bpy.ops.render.render(write_still=True)
        out_webp = os.path.join(model_dir, out_file)
        im = Image.open(tmp_png).convert("RGB")
        nbytes, q_used = save_webp_capped(im, out_webp)
        done.append((out_file, nbytes, q_used))

    try:
        os.remove(tmp_png)
    except OSError:
        pass
    summary = ", ".join(f"{fn}({nb // 1024}KB@q{q})" for fn, nb, q in done)
    print(f"[{car_id}] rendered {len(done)} image(s) on {dev}: {summary}", flush=True)
    return done


def render_vf_heli(samples=36):
    """Render img/vf/hub.bin (TREX 700 RC Stunt Copter) -> img/vf/vorschau.png in the same dark-slate studio."""
    hub_bin = os.path.join(REPO, "img", "vf", "hub.bin")
    out_png = os.path.join(REPO, "img", "vf", "vorschau.png")
    if not os.path.isfile(hub_bin):
        return None

    bpy.ops.wm.read_factory_settings(use_empty=True)
    dev = setup_moody_studio(samples=samples)

    raw = open(hub_bin, "rb").read()
    nb, nr = struct.unpack_from("<II", raw, 0)
    data = np.frombuffer(raw, dtype=np.float32, count=(nb + nr) * 6, offset=8).reshape(-1, 6)
    pos_bl = vf_to_bl(data[:, :3].copy())
    cols = np.clip(data[:, 3:6], 0.0, 1.0)
    # Convert sRGB vertex colors to linear for Cycles Principled BSDF
    cols_lin = np.where(cols <= 0.04045, cols / 12.92, ((cols + 0.055) / 1.055) ** 2.4)

    n_verts = len(pos_bl)
    n_tris = n_verts // 3
    faces = np.arange(n_tris * 3, dtype=np.int32).reshape(n_tris, 3).tolist()

    me = bpy.data.meshes.new("VfHeli")
    me.from_pydata(pos_bl[: n_tris * 3].tolist(), [], faces)
    me.polygons.foreach_set("use_smooth", [False] * len(me.polygons))

    ca = me.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="CORNER")
    rgba = np.ones((n_tris * 3, 4), dtype=np.float32)
    rgba[:, :3] = cols_lin[: n_tris * 3]
    ca.data.foreach_set("color", rgba.reshape(-1))
    me.validate(verbose=False)
    me.update()

    mat = bpy.data.materials.new("HeliVertexMat")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    vcol = nt.nodes.new("ShaderNodeVertexColor")
    vcol.layer_name = "Col"
    bsdf.inputs["Metallic"].default_value = 0.22
    bsdf.inputs["Roughness"].default_value = 0.28
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.65
        bsdf.inputs["Coat Roughness"].default_value = 0.08
    nt.links.new(vcol.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    obj = bpy.data.objects.new("VfHeli", me)
    obj.data.materials.append(mat)
    bpy.context.scene.collection.objects.link(obj)

    lo_v = Vector(pos_bl.min(axis=0).tolist())
    hi_v = Vector(pos_bl.max(axis=0).tolist())
    c = (lo_v + hi_v) * 0.5
    sz = hi_v - lo_v
    span = max(sz.x, sz.y)
    studio_scale = max(0.45, span / 4.6)

    add_cyclorama(c, lo_v.z - 0.002 * studio_scale, span, depth_y=sz.y, scale=studio_scale)
    add_studio_lights(c, lo_v, sz, scale=studio_scale)
    step = max(1, len(pos_bl) // 6000)
    setup_camera_air(pos_bl[::step], c, lo_v, hi_v, az_deg=18.0, el_deg=9.0)

    tmp_png = os.path.join(tempfile.gettempdir(), f"vse_heli_{os.getpid()}.png")
    bpy.context.scene.render.filepath = tmp_png
    bpy.ops.render.render(write_still=True)
    im = Image.open(tmp_png).convert("RGB")
    im.save(out_png, "PNG", optimize=True)
    try:
        os.remove(tmp_png)
    except OSError:
        pass
    print(f"[vf_heli] rendered on {dev} -> {out_png} ({os.path.getsize(out_png) // 1024}KB)", flush=True)
    return out_png


def _save_grid(tiles, out_path, cols=8, tw=320, th=180):
    if not tiles:
        return
    rows = math.ceil(len(tiles) / cols)
    sheet = Image.new("RGB", (cols * tw, rows * th), (12, 15, 20))
    draw = ImageDraw.Draw(sheet)
    for idx, (label, p) in enumerate(tiles):
        r, c = divmod(idx, cols)
        im = Image.open(p).convert("RGB").resize((tw, th), Image.LANCZOS)
        x0, y0 = c * tw, r * th
        sheet.paste(im, (x0, y0))
        draw.rectangle([x0 + 3, y0 + th - 20, x0 + min(tw - 3, 10 + len(label) * 6 + 10), y0 + th - 3], fill=(0, 0, 0))
        draw.text((x0 + 7, y0 + th - 17), label[:34], fill=(235, 240, 250))
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    sheet.save(out_path, quality=92)
    print(f"Contact sheet saved -> {out_path} ({sheet.size[0]}x{sheet.size[1]}, {len(tiles)} tiles)", flush=True)


def build_contact_sheets(prefix_path):
    """Build two readable high-res contact sheets: primary vehicles + alternate liveries."""
    base, ext = os.path.splitext(prefix_path)
    if not ext:
        ext = ".jpg"
    primary_tiles = []
    for name in sorted(os.listdir(AUTOS)):
        p = os.path.join(AUTOS, name, "vorschau.webp")
        if os.path.isfile(p):
            primary_tiles.append((name, p))
    heli_p = os.path.join(REPO, "img", "vf", "vorschau.png")
    if os.path.isfile(heli_p):
        primary_tiles.append(("vf:heli", heli_p))

    liv_tiles = []
    for name in sorted(os.listdir(AUTOS)):
        d = os.path.join(AUTOS, name)
        if not os.path.isdir(d):
            continue
        for fn in sorted(os.listdir(d)):
            if fn.startswith("vorschau_") and fn.endswith(".webp"):
                liv_tiles.append((f"{name}:{fn[9:-5]}", os.path.join(d, fn)))

    _save_grid(primary_tiles, f"{base}_primary{ext}", cols=8)
    _save_grid(liv_tiles, f"{base}_liveries{ext}", cols=8)


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    samples = 36
    sheet_path = None
    only_heli = "--heli-only" in argv
    skip_heli = "--no-heli" in argv
    only_cars = []
    i = 0
    while i < len(argv):
        a = argv[i]
        if a in ("--all", "--heli-only", "--no-heli"):
            i += 1
        elif a == "--samples" and i + 1 < len(argv):
            samples = int(argv[i + 1])
            i += 2
        elif a == "--sheet" and i + 1 < len(argv):
            sheet_path = argv[i + 1]
            i += 2
        elif not a.startswith("--"):
            only_cars.append(a)
            i += 1
        else:
            i += 1

    total = 0
    if not only_heli:
        fallback_wheel = load_fallback_wheel()
        if only_cars:
            targets = only_cars
        else:
            targets = [
                d
                for d in sorted(os.listdir(AUTOS))
                if os.path.isfile(os.path.join(AUTOS, d, "auto.json"))
                and os.path.isfile(os.path.join(AUTOS, d, "auto.bin"))
            ]

        for cid in targets:
            mdir = os.path.join(AUTOS, cid)
            done = render_car_all_liveries(mdir, fallback_wheel, samples=samples)
            total += len(done)

    if only_heli or (not only_cars and not skip_heli):
        if render_vf_heli(samples=samples):
            total += 1

    print(f"UNIFIED_PREVIEWS_DONE images={total}", flush=True)
    if sheet_path:
        build_contact_sheets(sheet_path)


if __name__ == "__main__":
    main()
