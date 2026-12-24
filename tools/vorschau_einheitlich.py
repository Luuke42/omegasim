#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Unified Gran Turismo-style Blender 5.3 Cycles GPU studio preview renderer
for OmegaSim vehicles (vorschau.webp + all alternate livery vorschau_*.webp).

Matches the exact lighting, camera framing, AgX look, soft shadow ellipse,
and light-grey studio gradient of tools/import_downloads_autos.py
(ferrarisf26, porsche917k, ferrari512bb, lolat70, rcflug_*).

Usage:
    "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --python tools/vorschau_einheitlich.py
    "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --python tools/vorschau_einheitlich.py -- mc12gt1 rally_quattro
    "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --python tools/vorschau_einheitlich.py -- --all
    "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --python tools/vorschau_einheitlich.py -- --all-with-sheet <path.png>
"""

import json
import math
import os
import re
import sys
import tempfile

import bpy
import numpy as np
from mathutils import Vector
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
AUTOS = os.path.join(REPO, "img", "autos")

if HERE not in sys.path:
    sys.path.insert(0, HERE)

from blender import cycles_utils
import vorschau_bilder
import bin_kompakt

# Models already rendered in the unified 3/4 Cycles studio look.
ALREADY_STUDIO = {
    "ferrarisf26",
    "porsche917k",
    "ferrari512bb",
    "lolat70",
    "rcflug",
    "rcflug_jet",
    "rcflug_p51",
    "rcflug_stunt",
    "rcheli_ec135",
}

GLAS_ROLLEN = {"glas", "scheinwerferglas"}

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


def classify_material(part, is_wheel=False):
    name = str(part.get("name") or "")
    rolle = part.get("rolle") or ""
    if rolle in GLAS_ROLLEN:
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
    # Decode via PIL first so WebP & RGBA alpha channels work reliably in Blender 5.3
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

    if kind == "glass":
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
    elif kind == "matte":  # matte / trim / interior / grille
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


def extract_part_mesh(verts, idx_all, part, pos_vf_transform=None, nrm_scale=None, flip_winding=False):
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


def setup_studio_scene(samples=24):
    scene = bpy.context.scene
    dev = cycles_utils.setup_cycles(scene, samples=samples, use_denoise=True, prefer_gpu=True)
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = -0.1

    world = bpy.data.worlds.new("CarStudioWorld")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    rmp = nt.nodes.new("ShaderNodeValToRGB")
    rmp.color_ramp.elements[0].position = 0.0
    rmp.color_ramp.elements[0].color = (0.14, 0.17, 0.22, 1.0)
    rmp.color_ramp.elements[1].position = 0.55
    rmp.color_ramp.elements[1].color = (0.78, 0.82, 0.88, 1.0)
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], rmp.inputs["Fac"])
    nt.links.new(rmp.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 1.2
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    scene.render.resolution_x = 640
    scene.render.resolution_y = 360
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    return dev


def look_at(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


def composite_and_save(tmp_png, out_webp):
    rgba = Image.open(tmp_png).convert("RGBA")
    sh = Image.new("RGBA", rgba.size, (0, 0, 0, 0))
    arr = np.asarray(rgba.getchannel("A"), dtype=np.float32)
    ys, xs = np.nonzero(arr > 25)
    if len(xs):
        m = Image.new("L", rgba.size, 0)
        ImageDraw.Draw(m).ellipse(
            [int(xs.min()) + 20, int(ys.max()) - 24, int(xs.max()) - 20, int(ys.max()) + 4],
            fill=125,
        )
        sh.putalpha(m.filter(ImageFilter.GaussianBlur(10)))
    sh.alpha_composite(rgba)
    vorschau_bilder.auf_hintergrund(sh).save(out_webp, "WEBP", quality=88, method=6)


def render_car_all_liveries(model_dir, fallback_wheel, samples=24):
    car_id = os.path.basename(model_dir)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    dev = setup_studio_scene(samples=samples)

    meta, verts, idx_all = load_model(model_dir)
    ph = meta["physik"]
    flug = bool(meta.get("flugzeug"))
    boden = 0.0
    if not flug:
        boden = (
            ph["reifen"]["vorn"].get("bodenfreiheit", 0.0)
            + ph["reifen"]["hinten"].get("bodenfreiheit", 0.0)
        ) * 0.5

    img_cache = {}
    mat_slots = []  # list of (mat, base_tex_name, kind)

    lo_b = np.array([1e9, 1e9, 1e9], dtype=np.float64)
    hi_b = np.array([-1e9, -1e9, -1e9], dtype=np.float64)

    def track_bounds(pos_bl):
        nonlocal lo_b, hi_b
        lo_b = np.minimum(lo_b, pos_bl.min(axis=0))
        hi_b = np.maximum(hi_b, pos_bl.max(axis=0))

    # Build body parts
    body_parts = [t for t in meta["teile"] if t.get("gruppe") != "rad"]
    for i, part in enumerate(body_parts):
        tex_name = part["tex"]
        tex_path = os.path.join(model_dir, tex_name)
        if not os.path.isfile(tex_path):
            continue
        kind = classify_material(part, is_wheel=False)
        mat = make_material(f"b_{i}_{tex_name}", tex_path, kind, img_cache)

        def xform_body(p, _boden=boden):
            p = p.copy()
            p[:, 1] += _boden
            return p

        ext = extract_part_mesh(verts, idx_all, part, pos_vf_transform=xform_body)
        if ext is None:
            continue
        pos_bl, nrm_bl, uv, faces, fw = ext
        track_bounds(pos_bl)
        build_mesh_object(f"body_{i}", pos_bl, nrm_bl, uv, faces, mat, flip_winding=fw)
        mat_slots.append((mat, tex_name, kind))

    # Build 4 wheels (own radTeile or fallback v5r wheels)
    own_rad = [t for t in meta["teile"] if t.get("gruppe") == "rad"]
    if not flug:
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
                    kind = classify_material(part, is_wheel=True)
                    mat = make_material(f"w_{ax}_{int(seite)}_{j}_{tex_name}", tex_path, kind, img_cache)

                    def xform_w(p, _s=skala, _v=versatz):
                        return p * _s + _v

                    ext = extract_part_mesh(
                        w_verts, w_idx, part, pos_vf_transform=xform_w, nrm_scale=nrm_sc, flip_winding=flip_w
                    )
                    if ext is None:
                        continue
                    pos_bl, nrm_bl, uv, faces, fw = ext
                    track_bounds(pos_bl)
                    build_mesh_object(f"wheel_{ax}_{int(seite)}_{j}", pos_bl, nrm_bl, uv, faces, mat, flip_winding=fw)
                    if not use_fb:
                        mat_slots.append((mat, tex_name, kind))

    lo_v = Vector(lo_b.tolist())
    hi_v = Vector(hi_b.tolist())
    c = (lo_v + hi_v) * 0.5
    sz = hi_v - lo_v
    span = max(sz.x, sz.y)

    # Exact Key / Fill / Rim lights from import_downloads_autos.py
    # (+Y is left/near side in our det=+1 mapping, so sy = -1 mirrors lights to match near side)
    def add_area(name, loc, energy, size, col):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = energy
        ld.size = size
        ld.color = col
        lo = bpy.data.objects.new(name, ld)
        bpy.context.scene.collection.objects.link(lo)
        lo.location = loc
        look_at(lo, c)

    add_area("Key", (c.x - 4.2, c.y + 4.5, c.z + 4.2), 1400, 4.0, (1.0, 0.96, 0.90))
    add_area("Fill", (c.x + 5.0, c.y + 1.5, c.z + 2.8), 650, 5.0, (0.78, 0.88, 1.0))
    add_area("Rim", (c.x + 1.5, c.y - 5.2, c.z + 3.2), 950, 4.5, (0.95, 0.98, 1.0))

    cam_d = bpy.data.cameras.new("Cam")
    cam_d.lens = 48.0
    cam = bpy.data.objects.new("Cam", cam_d)
    bpy.context.scene.collection.objects.link(cam)
    bpy.context.scene.camera = cam
    cam.location = (c.x + span * 1.18, c.y + span * 0.90, c.z + sz.z * 0.72)
    look_at(cam, (c.x, c.y, c.z - sz.z * 0.02))

    # Build livery render list matching tools/vorschau_bilder.py semantics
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
        # Base paint (without livery swap): vorschau_original.webp if vorschau.webp is already a default livery
        out_names = {j[0] for j in render_jobs}
        if "vorschau.webp" in out_names:
            # Keep vorschau_original.webp in sync if it exists on disk or if car uses a default livery
            if os.path.isfile(os.path.join(model_dir, "vorschau_original.webp")):
                render_jobs.append(("vorschau_original.webp", {}))
        else:
            render_jobs.insert(0, ("vorschau.webp", {}))
    else:
        render_jobs.append(("vorschau.webp", {}))

    # Save base images per material so swaps reset cleanly
    base_tex_map = {}
    for mat, tex_name, _kind in mat_slots:
        if tex_name not in base_tex_map:
            tp = os.path.join(model_dir, tex_name)
            if os.path.isfile(tp):
                base_tex_map[tex_name] = get_bl_image(img_cache, tp)

    scene = bpy.context.scene
    tmp_png = os.path.join(tempfile.gettempdir(), f"vse_out_{car_id}_{os.getpid()}.png")
    done = []
    for out_file, swaps in render_jobs:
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
        composite_and_save(tmp_png, out_webp)
        done.append(out_file)

    try:
        os.remove(tmp_png)
    except OSError:
        pass
    print(f"[{car_id}] rendered {len(done)} image(s) on {dev}: {done}", flush=True)
    return done


def build_contact_sheet(out_path, cols=7):
    tiles = []
    for name in sorted(os.listdir(AUTOS)):
        p = os.path.join(AUTOS, name, "vorschau.webp")
        if os.path.isfile(p):
            tiles.append((name, p))
    if not tiles:
        return
    tw, th = 320, 180
    rows = math.ceil(len(tiles) / cols)
    sheet = Image.new("RGB", (cols * tw, rows * th), (18, 22, 28))
    draw = ImageDraw.Draw(sheet)
    for idx, (name, p) in enumerate(tiles):
        r, c = divmod(idx, cols)
        im = Image.open(p).convert("RGB").resize((tw, th), Image.LANCZOS)
        x0, y0 = c * tw, r * th
        sheet.paste(im, (x0, y0))
        draw.rectangle([x0 + 4, y0 + th - 22, x0 + 165, y0 + th - 3], fill=(0, 0, 0))
        draw.text((x0 + 8, y0 + th - 19), name, fill=(240, 244, 255))

    # Add second section showing alternate liveries
    liv_tiles = []
    for name in sorted(os.listdir(AUTOS)):
        d = os.path.join(AUTOS, name)
        if not os.path.isdir(d):
            continue
        for fn in sorted(os.listdir(d)):
            if fn.startswith("vorschau_") and fn.endswith(".webp"):
                liv_tiles.append((f"{name}:{fn[9:-5]}", os.path.join(d, fn)))
    if liv_tiles:
        lrows = math.ceil(len(liv_tiles) / cols)
        full = Image.new("RGB", (cols * tw, (rows + lrows) * th + 28), (18, 22, 28))
        full.paste(sheet, (0, 0))
        d2 = ImageDraw.Draw(full)
        y_off = rows * th + 28
        d2.text((10, rows * th + 8), f"ALTERNATE LIVERIES ({len(liv_tiles)})", fill=(255, 220, 120))
        for idx, (label, p) in enumerate(liv_tiles):
            r, c = divmod(idx, cols)
            im = Image.open(p).convert("RGB").resize((tw, th), Image.LANCZOS)
            x0, y0 = c * tw, y_off + r * th
            full.paste(im, (x0, y0))
            d2.rectangle([x0 + 4, y0 + th - 22, x0 + 210, y0 + th - 3], fill=(0, 0, 0))
            d2.text((x0 + 8, y0 + th - 19), label[:26], fill=(240, 244, 255))
        sheet = full

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    sheet.save(out_path)
    print(f"Contact sheet saved -> {out_path} ({sheet.size[0]}x{sheet.size[1]})", flush=True)


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    do_all = "--all" in argv
    samples = 24
    sheet_path = None
    only_cars = []
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == "--all":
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

    fallback_wheel = load_fallback_wheel()
    if only_cars:
        targets = only_cars
    else:
        targets = [
            d
            for d in sorted(os.listdir(AUTOS))
            if os.path.isfile(os.path.join(AUTOS, d, "auto.json"))
            and os.path.isfile(os.path.join(AUTOS, d, "auto.bin"))
            and (do_all or d not in ALREADY_STUDIO)
        ]

    total = 0
    for cid in targets:
        mdir = os.path.join(AUTOS, cid)
        done = render_car_all_liveries(mdir, fallback_wheel, samples=samples)
        total += len(done)

    print(f"UNIFIED_PREVIEWS_DONE cars={len(targets)} images={total}", flush=True)
    if sheet_path:
        build_contact_sheet(sheet_path)


if __name__ == "__main__":
    main()
