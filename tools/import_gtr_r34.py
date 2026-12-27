#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.0.57 — AAA Blender 5.3 Importer for Nissan Skyline GT-R R34 (Pooya_dh, CC BY 4.0).

Converts the Sketchfab GLB into img/autos/gtr_r34/ with:
  - Iconic Nissan TV2 Bayside Blue Metallic paint (including color-matched mirror caps)
  - 2x2 twill carbon-fiber rear wing flap & door handles, satin forged silver-alloy 5-spoke rims,
    gold Brembo-style calipers, burnt-titanium quad exhaust tips, crystal-clear headlight lenses,
    and ruby-red 4-ring Skyline taillights + 3rd brake light
  - Debranded custom R·34 / Omega-34 emblems, 3D chrome Ω trunk crest, and JDM Yokohama license plate
  - Brushed-aluminum Front-Mount Intercooler (FMIC) seated behind the front bumper honeycomb grille
  - Clean exterior-visible RHD cabin preview (INT_CabinPreview) visible through dark-smoked glass
  - Corrected rear-axle symmetry (-0.0305 m X shift), unit wheels, k16-packed auto_perf.bin LOD,
    shadow.png, Cycles GPU studio vorschau.webp, and 2x2 exterior proof sheet.

Run via Blender 5.3:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background ^
    --python tools/import_gtr_r34.py -- --src <path_to_glb> --proof-dir <scratch_dir>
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
import bin_kompakt
import cycles_utils
import vorschau_bilder

CAR_ID = "gtr_r34"
OUT_DIR = os.path.join(REPO, "img", "autos", CAR_ID)
TARGET_LEN = 4.600
BODEN = 0.055
REAR_X_FIX = -0.0305  # Source GLB rear wheels & brakes are shifted +0.0305 m in X!

FONT_BOLD = r"C:\Windows\Fonts\arialbd.ttf"
FONT_IMPACT = r"C:\Windows\Fonts\impact.ttf"


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", required=True, help="Path to gtr_r34_raw.glb")
    ap.add_argument("--proof-dir", default="", help="Directory for Cycles proof sheets")
    return ap.parse_args(argv)


def _font(path, sz):
    try:
        return ImageFont.truetype(path, max(8, int(round(sz))))
    except Exception:
        return ImageFont.load_default()


def _world_vert_bounds(objs):
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for o in objs:
        M = o.matrix_world
        for v in o.data.vertices:
            p = M @ v.co
            if p.x < lo.x: lo.x = p.x
            if p.y < lo.y: lo.y = p.y
            if p.z < lo.z: lo.z = p.z
            if p.x > hi.x: hi.x = p.x
            if p.y > hi.y: hi.y = p.y
            if p.z > hi.z: hi.z = p.z
    return lo, hi


def _split_left_right(obj):
    """Splits a symmetrical left+right wheel mesh into X>=0 (left) and X<0 (right) objects."""
    mw = obj.matrix_world.copy()
    me = obj.data
    bm_src = bmesh.new()
    bm_src.from_mesh(me)
    bm_src.transform(mw)
    bm_src.faces.ensure_lookup_table()
    uv_src = bm_src.loops.layers.uv.active

    buckets = {"l": [], "r": []}
    for f in bm_src.faces:
        c = f.calc_center_median()
        buckets["l" if c.x >= 0.0 else "r"].append(f)

    out = {"l": None, "r": None}
    mat = me.materials[0] if me.materials else None
    for side, flist in buckets.items():
        if not flist:
            continue
        bm_s = bmesh.new()
        uv_s = bm_s.loops.layers.uv.new("UVMap") if uv_src else None
        vmap = {}
        for f in flist:
            nvs = []
            for v in f.verts:
                nv = vmap.get(v.index)
                if nv is None:
                    nv = bm_s.verts.new(v.co)
                    vmap[v.index] = nv
                nvs.append(nv)
            try:
                nf = bm_s.faces.new(nvs)
                nf.smooth = f.smooth
                if uv_src and uv_s:
                    for ls, ld in zip(f.loops, nf.loops):
                        ld[uv_s].uv = ls[uv_src].uv
            except ValueError:
                pass
        if len(bm_s.faces) > 0:
            bm_s.normal_update()
            me_s = bpy.data.meshes.new(f"{obj.name}_{side}")
            bm_s.to_mesh(me_s)
            if mat:
                me_s.materials.append(mat)
            ob_s = bpy.data.objects.new(f"{obj.name}_{side}", me_s)
            bpy.context.collection.objects.link(ob_s)
            ob_s.matrix_world = Matrix.Identity(4)
            out[side] = ob_s
        bm_s.free()
    bm_src.free()
    obj.hide_render = True
    obj.hide_viewport = True
    return out


def _decimate_in_place(obj, ratio):
    ratio = max(0.05, min(1.0, float(ratio)))
    if ratio >= 0.99 or len(obj.data.polygons) < 400:
        return
    mod = obj.modifiers.new("DecR34", "DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


# ---------------- Bespoke PBR Texture Generators (<=1024 px WebP) ----------------

def _generate_custom_textures(out_dir):
    os.makedirs(out_dir, exist_ok=True)
    rng = np.random.default_rng(3426)

    # 1. Iconic Nissan TV2 Bayside Blue Metallic with subtle metallic pearl micro-flake
    sz = 256
    flake = rng.normal(0.0, 1.0, (sz, sz)).astype(np.float32)
    r = np.clip(14.0 + flake * 3.5, 0, 255)
    g = np.clip(74.0 + flake * 5.0, 0, 255)
    b = np.clip(192.0 + flake * 6.5, 0, 255)
    im_blue = Image.fromarray(np.stack([r, g, b], axis=-1).astype(np.uint8), "RGB")
    im_blue.save(os.path.join(out_dir, "tx_bayside_blue.webp"), "WEBP", quality=90, method=6)

    # 2. 2x2 Twill Carbon Fiber (wing blade, door handles, trim)
    sz = 256
    yy, xx = np.mgrid[0:sz, 0:sz]
    half = 8
    u, v = xx // half, yy // half
    lu, lv = (xx % half) / float(half), (yy % half) / float(half)
    over = ((u + v) % 4) < 2
    ridge = np.where(over, np.sin(lu * np.pi) * (0.75 + 0.25 * np.sin(lv * np.pi * 0.5)),
                     np.sin(lv * np.pi) * (0.75 + 0.25 * np.sin(lu * np.pi * 0.5)))
    lum = np.where(over, 24.0 + 34.0 * ridge, 15.0 + 22.0 * ridge)
    im_cf = Image.fromarray(np.clip(np.stack([lum * 0.97, lum, lum * 1.06], axis=-1), 0, 255).astype(np.uint8), "RGB")
    im_cf.save(os.path.join(out_dir, "tx_carbon_twill.webp"), "WEBP", quality=88, method=6)

    # 3. Satin Forged Silver-Alloy 5-spoke Rims
    sz = 128
    gr = rng.normal(0.0, 2.2, (sz, sz))
    im_rim = Image.fromarray(np.clip(np.stack([204 + gr, 210 + gr, 218 + gr], axis=-1), 0, 255).astype(np.uint8), "RGB")
    im_rim.save(os.path.join(out_dir, "tx_rim_alloy.webp"), "WEBP", quality=90, method=6)

    # 4. Burnt-Titanium Exhaust Tips (silver chrome body + subtle cool blue/violet metallic sheen)
    sz = 128
    yy, xx = np.mgrid[0:sz, 0:sz]
    t = yy / float(sz)
    r_ti = 195 - 55 * np.exp(-((t - 0.15) / 0.14) ** 2)
    g_ti = 200 - 30 * np.exp(-((t - 0.15) / 0.14) ** 2)
    b_ti = 212 + 30 * np.exp(-((t - 0.15) / 0.14) ** 2)
    im_ti = Image.fromarray(np.clip(np.stack([r_ti, g_ti, b_ti], axis=-1), 0, 255).astype(np.uint8), "RGB")
    im_ti.save(os.path.join(out_dir, "tx_exhaust_ti.webp"), "WEBP", quality=90, method=6)

    # 5. Brembo-Gold Metallic Brake Calipers
    gr = rng.normal(0.0, 2.5, (64, 64))
    im_cal = Image.fromarray(np.clip(np.stack([218 + gr, 166 + gr, 32 + gr], axis=-1), 0, 255).astype(np.uint8), "RGB")
    im_cal.save(os.path.join(out_dir, "tx_caliper_gold.webp"), "WEBP", quality=90, method=6)

    # 6. Lights, Glass & Trim Solids
    solids = {
        "tx_black_satin.webp": (22, 24, 28, 255),
        "tx_gunmetal.webp": (48, 52, 60, 255),
        "tx_chrome.webp": (214, 220, 228, 255),
        "tx_rubber_trim.webp": (26, 28, 30, 255),
        "tx_headlight_xenon.webp": (235, 246, 255, 255),
        "tx_amber_turn.webp": (244, 118, 12, 255),
        "tx_taillight_ruby.webp": (176, 12, 18, 255),
        "tx_taillight_led.webp": (238, 22, 28, 255),
        "tx_reverse_white.webp": (232, 238, 244, 255),
        "tx_rear_fog.webp": (214, 26, 22, 255),
        "tx_headlight_glass.webp": (42, 54, 72, 60),
        "tx_taillight_glass.webp": (92, 18, 22, 72),
        "tx_glas_tinted.webp": (14, 20, 30, 145),
        "tx_mirror_chrome.webp": (205, 214, 224, 255),
        "tx_cabin_dark.webp": (28, 31, 36, 255),
        "tx_cabin_seat.webp": (36, 40, 48, 255),
        "tx_cabin_mfd.webp": (22, 145, 210, 255),
    }
    for fn, rgba in solids.items():
        mode = "RGBA" if rgba[3] < 255 else "RGB"
        col = rgba if mode == "RGBA" else rgba[:3]
        Image.new(mode, (32, 32), col).save(os.path.join(out_dir, fn), "WEBP", quality=90)

    # 7. Front-Mount Intercooler (FMIC) brushed-aluminum horizontal core fins
    sz = 512
    yy, xx = np.mgrid[0:sz, 0:sz]
    fin = 0.5 + 0.5 * np.sin(yy * math.tau / 10.0)
    tube = (yy % 24) < 8
    vert_bar = ((xx % 48) < 3) & (~tube)
    base_l = np.where(tube, 198.0 + 18.0 * fin, np.where(vert_bar, 152.0, 88.0 + 52.0 * fin))
    noise = rng.normal(0.0, 3.0, (sz, sz))
    im_fmic = Image.fromarray(np.clip(np.stack([base_l + noise, base_l + 4 + noise, base_l + 10 + noise], axis=-1), 0, 255).astype(np.uint8), "RGB")
    im_fmic.save(os.path.join(out_dir, "tx_fmic_alu.webp"), "WEBP", quality=88, method=6)

    # 8. Custom Debranded Chrome + Crimson "R·34" Emblem (replaces GT-R Image_2; note UV is V-flipped!)
    # Source Image_2 had GT at bottom (V=0) and R at top (V=1) upside down! Draw upright then FLIP_TOP_BOTTOM!
    S = 512
    im_b = Image.new("RGB", (S, S), (12, 14, 18))
    dr = ImageDraw.Draw(im_b)
    # Brushed chrome outer border frame
    dr.rounded_rectangle([14, 14, S - 14, S - 14], radius=34, fill=(16, 18, 24), outline=(228, 234, 244), width=16)
    dr.rounded_rectangle([32, 32, S - 32, S - 32], radius=22, outline=(96, 106, 122), width=4)
    # Top row: bold metallic chrome "34"
    f_top = _font(FONT_IMPACT, 200)
    bb1 = dr.textbbox((0, 0), "34", font=f_top)
    w1, h1 = bb1[2] - bb1[0], bb1[3] - bb1[1]
    x1 = (S - w1) // 2 - bb1[0]
    y1 = 52 - bb1[1]
    for ox, oy in ((-4, 4), (4, 4), (0, 5)):
        dr.text((x1 + ox, y1 + oy), "34", font=f_top, fill=(42, 48, 58))
    dr.text((x1, y1), "34", font=f_top, fill=(238, 242, 248))
    # Horizontal chrome divider bar
    dr.rectangle([48, 248, S - 48, 260], fill=(196, 204, 216))
    # Bottom row: iconic glowing crimson red "R" with crisp chrome outline
    f_bot = _font(FONT_IMPACT, 224)
    bb2 = dr.textbbox((0, 0), "R", font=f_bot)
    w2, h2 = bb2[2] - bb2[0], bb2[3] - bb2[1]
    x2 = (S - w2) // 2 - bb2[0]
    y2 = 272 - bb2[1]
    for ox in (-7, -4, 0, 4, 7):
        for oy in (-7, -4, 0, 4, 7):
            if ox or oy:
                dr.text((x2 + ox, y2 + oy), "R", font=f_bot, fill=(232, 236, 244))
    dr.text((x2, y2), "R", font=f_bot, fill=(214, 18, 24))
    # Flip vertically to match Image_2's inverted UV layout!
    im_b.transpose(Image.Transpose.FLIP_TOP_BOTTOM).save(os.path.join(out_dir, "tx_badge_r34.webp"), "WEBP", quality=92, method=6)

    # 9. Authentic Japanese-Style Rear License Plate ("OMEGA 300  ·  Ω 34-26")
    pw, ph = 512, 256
    im_pl = Image.new("RGB", (pw, ph), (242, 244, 240))
    dp = ImageDraw.Draw(im_pl)
    dp.rounded_rectangle([6, 6, pw - 6, ph - 6], radius=16, fill=(242, 245, 240), outline=(42, 48, 54), width=6)
    dp.rounded_rectangle([14, 14, pw - 14, ph - 14], radius=10, outline=(196, 202, 198), width=3)
    # Mounting bolts
    for bx in (116, pw - 116):
        dp.ellipse([bx - 9, 26, bx + 9, 44], fill=(170, 176, 184), outline=(72, 78, 86), width=2)
    GREEN = (16, 108, 54)
    f_hdr = _font(FONT_BOLD, 44)
    hdr = "YOKOHAMA  300"
    bh = dp.textbbox((0, 0), hdr, font=f_hdr)
    dp.text(((pw - (bh[2] - bh[0])) // 2 - bh[0], 30 - bh[1]), hdr, font=f_hdr, fill=GREEN)
    f_big = _font(FONT_IMPACT, 126)
    num = "34-26"
    bn = dp.textbbox((0, 0), num, font=f_big)
    dp.text((112 - bn[0], 98 - bn[1]), num, font=f_big, fill=GREEN)
    f_om = _font(FONT_BOLD, 68)
    dp.text((34, 128), "Ω", font=f_om, fill=(14, 76, 186))
    im_pl.save(os.path.join(out_dir, "tx_plate_jdm.webp"), "WEBP", quality=92, method=6)


def _make_blender_mat(name, tex_path, metallic=0.0, roughness=0.5, alpha=1.0, coat=0.0, emis=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Alpha"].default_value = alpha
    if coat > 0.0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if emis > 0.0 and "Emission Strength" in bsdf.inputs:
        bsdf.inputs["Emission Strength"].default_value = emis
    if tex_path and os.path.isfile(tex_path):
        im = bpy.data.images.load(tex_path, check_existing=True)
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.image = im
        nt.links.new(tn.outputs["Color"], bsdf.inputs["Base Color"])
        if emis > 0.0 and "Emission Color" in bsdf.inputs:
            nt.links.new(tn.outputs["Color"], bsdf.inputs["Emission Color"])
    return m


# ---------------- Procedural AAA Exterior Additions (in normalized Blender Z-up space) ----------------

def _create_bmesh_obj(name, bm, mat):
    bm.normal_update()
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    if mat:
        ob.data.materials.append(mat)
    mod = ob.modifiers.new("EdgeSplit", "EDGE_SPLIT")
    mod.split_angle = math.radians(42.0)
    return ob


def _add_box_uv(bm, uv_layer, center, size, rot_euler=(0, 0, 0), bevel=0.0, segs=1, full_face=False):
    rot_m = (
        Matrix.Rotation(rot_euler[2], 4, "Z")
        @ Matrix.Rotation(rot_euler[1], 4, "Y")
        @ Matrix.Rotation(rot_euler[0], 4, "X")
    )
    mat = Matrix.Translation(Vector(center)) @ rot_m @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
    fb = set(bm.faces)
    res = bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
    vset = set(res["verts"])
    if bevel > 0.0:
        edges = [e for e in bm.edges if e.verts[0] in vset and e.verts[1] in vset]
        if edges:
            br = bmesh.ops.bevel(bm, geom=edges, offset=bevel, offset_type="OFFSET", segments=segs, affect="EDGES", clamp_overlap=True)
            for v in br.get("verts", []):
                vset.add(v)
    new_f = [f for f in bm.faces if f not in fb or all(v in vset for v in f.verts)]
    bm.normal_update()
    inv = (Matrix.Translation(Vector(center)) @ rot_m).inverted()
    for f in new_f:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for lp in f.loops:
            if full_face:
                p = inv @ lp.vert.co
                u = (p.x / max(1e-4, size[0])) + 0.5
                v = (p.z / max(1e-4, size[2])) + 0.5
                lp[uv_layer].uv = (u, v)
            else:
                co = lp.vert.co
                if az >= ax and az >= ay:
                    lp[uv_layer].uv = (co.x * 2.5, co.y * 2.5)
                elif ay >= ax:
                    lp[uv_layer].uv = (co.x * 2.5, co.z * 2.5)
                else:
                    lp[uv_layer].uv = (co.y * 2.5, co.z * 2.5)


def _add_fmic_intercooler(mat_fmic, mat_alu, mat_black):
    """Brushed-aluminum Front-Mount Intercooler (FMIC) seated neatly behind lower grille (Blender Z-up, nose -Y)."""
    objs = []
    # Main finned aluminum core right behind Object_120 (Y=-2.18..-2.10, Z=0.22..0.50)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    _add_box_uv(bm, uv, (0.0, -2.115, 0.355), (0.64, 0.075, 0.255), bevel=0.006, segs=1, full_face=True)
    objs.append(_create_bmesh_obj("FMIC_Core", bm, mat_fmic))

    # Cast aluminum end tanks + charge piping stubs on left/right
    bm2 = bmesh.new()
    uv2 = bm2.loops.layers.uv.new("UVMap")
    for sg in (-1.0, 1.0):
        _add_box_uv(bm2, uv2, (sg * 0.355, -2.105, 0.355), (0.078, 0.085, 0.248), bevel=0.014, segs=2)
    objs.append(_create_bmesh_obj("FMIC_EndTanks", bm2, mat_alu))

    # Dark radiator backing baffle behind upper grille so engine bay isn't transparent!
    bm3 = bmesh.new()
    uv3 = bm3.loops.layers.uv.new("UVMap")
    _add_box_uv(bm3, uv3, (0.0, -1.96, 0.50), (0.95, 0.04, 0.44), bevel=0.004, segs=1)
    objs.append(_create_bmesh_obj("RADIATOR_Backing", bm3, mat_black))
    return objs


def _add_jdm_license_plate_and_crest(mat_plate, mat_chrome, mat_black):
    """Crisp JDM rear license plate seated in bumper recess + 3D brushed-chrome circular Ω trunk crest."""
    objs = []
    # 1. Rear license plate (Blender coords: recess measured at Y=2.222; place plate cleanly flush at Y=2.238!)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    pw, ph = 0.275, 0.138
    cy, cz = 2.238, 0.485
    # Facing +Y: bottom-left is (-pw/2, cy, cz-ph/2) -> u=0, v=0 (Blender V=0 bottom -> flipped to 1-v in export!)
    v0 = bm.verts.new((-pw * 0.5, cy, cz - ph * 0.5))
    v1 = bm.verts.new((+pw * 0.5, cy, cz - ph * 0.5))
    v2 = bm.verts.new((+pw * 0.5, cy, cz + ph * 0.5))
    v3 = bm.verts.new((-pw * 0.5, cy, cz + ph * 0.5))
    f = bm.faces.new((v0, v1, v2, v3))
    # Rear view (+Y looking to -Y): +X is left on screen! Wait: in Blender Z-up, nose=-Y, left=+X!
    # Standing behind car (+Y) looking forward (-Y): your RIGHT is -X? Wait:
    # Nose = -Y, Up = +Z. Forward vector F = (0,-1,0), Up U = (0,0,1). Right = F x U = (-1,0,0)!
    # So standing behind car looking forward (-Y): LEFT is +X, RIGHT is -X!
    # Therefore on the rear plate, reading Left->Right goes from +X to -X!
    f.loops[0][uv].uv = (1.0, 0.0)  # (-pw/2 = RIGHT, bottom)
    f.loops[1][uv].uv = (0.0, 0.0)  # (+pw/2 = LEFT, bottom)
    f.loops[2][uv].uv = (0.0, 1.0)  # (+pw/2 = LEFT, top)
    f.loops[3][uv].uv = (1.0, 1.0)  # (-pw/2 = RIGHT, top)
    objs.append(_create_bmesh_obj("PLATE_Rear_JDM", bm, mat_plate))

    # Slim dark plate frame behind it
    bm_f = bmesh.new()
    uv_f = bm_f.loops.layers.uv.new("UVMap")
    _add_box_uv(bm_f, uv_f, (0.0, cy - 0.008, cz), (pw + 0.016, 0.014, ph + 0.014), bevel=0.003, segs=1)
    objs.append(_create_bmesh_obj("PLATE_Frame_Rear", bm_f, mat_black))

    # 2. 3D Brushed-Chrome circular Omega crest on rear trunk (replaces Nissan logo Object_138..144)
    # Measured raw Nissan logo center: X=0.006, Y=2.142, Z=0.920 (scaled ~1.023 -> Y=2.190, Z=0.940)
    bm_c = bmesh.new()
    uv_c = bm_c.loops.layers.uv.new("UVMap")
    cx, cy_c, cz_c = 0.0, 2.212, 0.942
    R_out, R_in, segs = 0.030, 0.024, 28
    # Build torus-like beveled outer ring facing +Y
    ring_f, ring_b, ring_if, ring_ib = [], [], [], []
    for i in range(segs):
        a = i * math.tau / segs
        ca, sa = math.cos(a), math.sin(a)
        ring_f.append(bm_c.verts.new((cx + ca * R_out, cy_c + 0.004, cz_c + sa * R_out)))
        ring_b.append(bm_c.verts.new((cx + ca * R_out, cy_c - 0.002, cz_c + sa * R_out)))
        ring_if.append(bm_c.verts.new((cx + ca * R_in, cy_c + 0.005, cz_c + sa * R_in)))
        ring_ib.append(bm_c.verts.new((cx + ca * R_in, cy_c - 0.002, cz_c + sa * R_in)))
    for i in range(segs):
        j = (i + 1) % segs
        bm_c.faces.new((ring_f[i], ring_f[j], ring_if[j], ring_if[i]))
        bm_c.faces.new((ring_b[i], ring_b[j], ring_f[j], ring_f[i]))
        bm_c.faces.new((ring_if[i], ring_if[j], ring_ib[j], ring_ib[i]))
    # Horizontal chrome wing bar across center of crest
    _add_box_uv(bm_c, uv_c, (cx, cy_c + 0.0025, cz_c), (0.066, 0.006, 0.011), bevel=0.0018, segs=1)
    for f in bm_c.faces:
        for lp in f.loops:
            lp[uv_c].uv = (0.5, 0.5)
    objs.append(_create_bmesh_obj("CHROME_Trunk_Crest", bm_c, mat_chrome))
    return objs


def _add_exterior_cabin_preview(mat_dark, mat_seat, mat_mfd):
    """Clean, opaque RHD cabin interior preview (INT_CabinPreview*) baked into auto.bin so the car
    looks 100% solid and authentic through dark-tinted windows from outside, and auto-hides inside VR cockpit!"""
    objs = []
    # Note: Blender Z-up, nose = -Y, left = +X! RHD driver is at X = -0.355!
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    # Sealed dark floor, firewall, rear bulkhead & parcel shelf, door card backing
    _add_box_uv(bm, uv, (0.0, 0.20, 0.24), (1.46, 1.95, 0.05), bevel=0.01)
    _add_box_uv(bm, uv, (0.0, -0.78, 0.62), (1.46, 0.06, 0.68), bevel=0.01)
    _add_box_uv(bm, uv, (0.0, 1.12, 0.66), (1.36, 0.06, 0.66), bevel=0.01)
    _add_box_uv(bm, uv, (0.0, 1.32, 0.94), (1.32, 0.44, 0.05), bevel=0.01)
    # Sculpted curved R34 dashboard + binnacle hood on RHD side + center MFD hood + center tunnel
    _add_box_uv(bm, uv, (0.0, -0.62, 0.80), (1.44, 0.42, 0.24), bevel=0.035, segs=2)
    _add_box_uv(bm, uv, (-0.355, -0.52, 0.92), (0.38, 0.24, 0.14), bevel=0.025, segs=2)
    _add_box_uv(bm, uv, (0.0, -0.52, 0.935), (0.24, 0.20, 0.12), bevel=0.020, segs=2)
    _add_box_uv(bm, uv, (0.0, 0.12, 0.44), (0.24, 1.48, 0.26), bevel=0.025, segs=2)
    # RHD Steering wheel silhouette (visible through windshield!)
    sw_c = Vector((-0.355, -0.23, 0.82))
    segs = 24
    R_w, r_w = 0.162, 0.019
    tilt = Matrix.Rotation(math.radians(-18.0), 4, "X")
    rings = []
    for i in range(segs):
        a = i * math.tau / segs
        ca, sa = math.cos(a), math.sin(a)
        ring = []
        for j in range(10):
            b = j * math.tau / 10
            p_loc = Vector(((R_w + r_w * math.cos(b)) * ca, r_w * math.sin(b), (R_w + r_w * math.cos(b)) * sa))
            ring.append(bm.verts.new(sw_c + (tilt @ p_loc)))
        rings.append(ring)
    for i in range(segs):
        inext = (i + 1) % segs
        for j in range(10):
            jnext = (j + 1) % 10
            f = bm.faces.new((rings[i][j], rings[inext][j], rings[inext][jnext], rings[i][jnext]))
            for lp in f.loops:
                lp[uv].uv = (0.5, 0.5)
    objs.append(_create_bmesh_obj("INT_CabinPreview_Shell", bm, mat_dark))

    # Twin sculpted R34 sport bucket seats (RHD driver X=-0.355 + passenger X=+0.355)
    bm_s = bmesh.new()
    uv_s = bm_s.loops.layers.uv.new("UVMap")
    for sx in (-0.355, +0.355):
        _add_box_uv(bm_s, uv_s, (sx, 0.28, 0.36), (0.44, 0.48, 0.12), bevel=0.03, segs=2)
        _add_box_uv(bm_s, uv_s, (sx, 0.54, 0.72), (0.44, 0.11, 0.66), rot_euler=(math.radians(-16.0), 0, 0), bevel=0.03, segs=2)
        _add_box_uv(bm_s, uv_s, (sx, 0.63, 1.07), (0.24, 0.09, 0.19), rot_euler=(math.radians(-12.0), 0, 0), bevel=0.03, segs=2)
        for sg in (-1.0, 1.0):
            _add_box_uv(bm_s, uv_s, (sx + sg * 0.21, 0.47, 0.66), (0.09, 0.19, 0.48), rot_euler=(math.radians(-16.0), 0, 0), bevel=0.025, segs=2)
    objs.append(_create_bmesh_obj("INT_CabinPreview_Seats", bm_s, mat_seat))

    # Subtle glowing blue MFD screen visible through windshield
    bm_m = bmesh.new()
    uv_m = bm_m.loops.layers.uv.new("UVMap")
    _add_box_uv(bm_m, uv_m, (0.0, -0.43, 0.925), (0.16, 0.015, 0.085), bevel=0.002, segs=1)
    objs.append(_create_bmesh_obj("INT_CabinPreview_MFD", bm_m, mat_mfd))
    return objs


def main():
    args = parse_args()
    os.makedirs(OUT_DIR, exist_ok=True)
    _generate_custom_textures(OUT_DIR)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=args.src)
    bpy.context.view_layer.update()

    # 1. Drop original Nissan rear logo meshes (replaced by 3D chrome Ω crest!)
    DROP_EXACT = {"Object_138", "Object_140", "Object_142", "Object_144"}
    all_meshes = []
    for o in list(bpy.data.objects):
        if o.type != "MESH" or len(o.data.polygons) == 0:
            continue
        if o.name in DROP_EXACT:
            o.hide_render = True
            o.hide_viewport = True
            bpy.data.objects.remove(o, do_unlink=True)
            continue
        all_meshes.append(o)

    # 2. Fix rear-axle +0.0305 m X offset BEFORE normalization (in raw GLB meters)
    REAR_AXLE_OBJS = {"Object_74", "Object_75", "Object_82", "Object_83", "Object_84", "Object_89", "Object_91", "Object_65", "Object_66"}
    # First unparent cleanly while preserving matrix_world
    for o in all_meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    bpy.context.view_layer.update()

    for o in all_meshes:
        if o.name in REAR_AXLE_OBJS:
            o.matrix_world = Matrix.Translation((REAR_X_FIX, 0.0, 0.0)) @ o.matrix_world
    bpy.context.view_layer.update()

    # 3. Compute exact body length & tire bottom using true vertex coords (never bound_box!)
    body_ref = [bpy.data.objects[n] for n in ("Object_97", "Object_107", "Object_100", "Object_105", "Object_93", "Object_95") if n in bpy.data.objects]
    blo, bhi = _world_vert_bounds(body_ref)
    tlo, _ = _world_vert_bounds([bpy.data.objects["Object_71"], bpy.data.objects["Object_74"]])
    raw_len = bhi.y - blo.y
    scale_f = TARGET_LEN / max(0.1, raw_len)
    ctr_x = (blo.x + bhi.x) * 0.5
    ctr_y = (blo.y + bhi.y) * 0.5
    z_bot = tlo.z
    norm_m = Matrix.Diagonal((scale_f, scale_f, scale_f, 1.0)) @ Matrix.Translation((-ctr_x, -ctr_y, -z_bot))
    for o in all_meshes:
        o.matrix_world = norm_m @ o.matrix_world
    bpy.context.view_layer.update()

    lo, hi = _world_vert_bounds(all_meshes)
    print(f"Normalized R34 (Blender Z-up): lo={[round(x,3) for x in lo]} hi={[round(x,3) for x in hi]} size={[round(hi[i]-lo[i],3) for i in range(3)]}")

    # 3b. Strip fake opaque interior firewall skirt on Object_95 (the Sketchfab hood extrudes a slanted blue wall
    # down behind the windshield to Y_app=0.225, Z_app=0.555 to fake a closed cabin; strip strictly behind cowl
    # bl_Y > -0.96 & bl_Z < 0.895 so the exterior hood is 100% untouched while our real 3D interior stays blue-free!)
    if "Object_95" in bpy.data.objects:
        o95 = bpy.data.objects["Object_95"]
        bm95 = bmesh.new()
        bm95.from_mesh(o95.data)
        mw95 = o95.matrix_world
        del_faces = [f for f in bm95.faces if (mw95 @ f.calc_center_median()).y > -0.96 and (mw95 @ f.calc_center_median()).z < 0.895]
        if del_faces:
            bmesh.ops.delete(bm95, geom=del_faces, context="FACES")
            bm95.to_mesh(o95.data)
            o95.data.update()
            print(f"  Trimmed {len(del_faces)} fake interior-skirt faces from Object_95 (hood exterior 100% intact)")
        bm95.free()

    # 4. Build AAA Cycles + WebGL materials and assign cleanly to all objects
    p_tex = lambda fn: os.path.join(OUT_DIR, fn)
    mat_blue = _make_blender_mat("R34_BaysideBlue", p_tex("tx_bayside_blue.webp"), metallic=0.68, roughness=0.14, coat=0.95)
    mat_cf = _make_blender_mat("R34_Carbon", p_tex("tx_carbon_twill.webp"), metallic=0.18, roughness=0.28, coat=0.50)
    mat_black = _make_blender_mat("R34_BlackSatin", p_tex("tx_black_satin.webp"), metallic=0.15, roughness=0.45)
    mat_gun = _make_blender_mat("R34_Gunmetal", p_tex("tx_gunmetal.webp"), metallic=0.65, roughness=0.32)
    mat_chrome = _make_blender_mat("R34_Chrome", p_tex("tx_chrome.webp"), metallic=0.95, roughness=0.10)
    mat_rim = _make_blender_mat("R34_RimAlloy", p_tex("tx_rim_alloy.webp"), metallic=0.86, roughness=0.18)
    mat_exh = _make_blender_mat("R34_ExhaustTi", p_tex("tx_exhaust_ti.webp"), metallic=0.94, roughness=0.14)
    mat_cal = _make_blender_mat("R34_CaliperGold", p_tex("tx_caliper_gold.webp"), metallic=0.82, roughness=0.22, coat=0.60)
    mat_rub = _make_blender_mat("R34_Rubber", p_tex("tx_rubber_trim.webp"), metallic=0.0, roughness=0.78)
    mat_xenon = _make_blender_mat("R34_Xenon", p_tex("tx_headlight_xenon.webp"), metallic=0.1, roughness=0.12, emis=3.5)
    mat_amber = _make_blender_mat("R34_Amber", p_tex("tx_amber_turn.webp"), metallic=0.2, roughness=0.18, coat=0.8)
    mat_tail_r = _make_blender_mat("R34_TailRuby", p_tex("tx_taillight_ruby.webp"), metallic=0.1, roughness=0.15, coat=0.9, emis=0.8)
    mat_tail_led = _make_blender_mat("R34_TailLED", p_tex("tx_taillight_led.webp"), metallic=0.05, roughness=0.12, emis=4.2)
    mat_rev = _make_blender_mat("R34_Reverse", p_tex("tx_reverse_white.webp"), metallic=0.1, roughness=0.18, coat=0.6)
    mat_fog = _make_blender_mat("R34_RearFog", p_tex("tx_rear_fog.webp"), metallic=0.1, roughness=0.20, coat=0.7, emis=0.4)
    mat_hl_glass = _make_blender_mat("R34_HLGlass", p_tex("tx_headlight_glass.webp"), metallic=0.05, roughness=0.03, alpha=0.14, coat=1.0)
    mat_tl_glass = _make_blender_mat("R34_TLGlass", p_tex("tx_taillight_glass.webp"), metallic=0.05, roughness=0.05, alpha=0.22, coat=1.0)
    mat_win = _make_blender_mat("R34_GlassTint", p_tex("tx_glas_tinted.webp"), metallic=0.08, roughness=0.04, alpha=0.48, coat=1.0)
    mat_mir = _make_blender_mat("R34_Mirror", p_tex("tx_mirror_chrome.webp"), metallic=0.98, roughness=0.02)
    mat_badge = _make_blender_mat("R34_Badge", p_tex("tx_badge_r34.webp"), metallic=0.65, roughness=0.22, coat=0.7)
    mat_fmic = _make_blender_mat("R34_FMIC", p_tex("tx_fmic_alu.webp"), metallic=0.84, roughness=0.26)
    mat_plate = _make_blender_mat("R34_Plate", p_tex("tx_plate_jdm.webp"), metallic=0.12, roughness=0.32)
    mat_cab_d = _make_blender_mat("R34_CabDark", p_tex("tx_cabin_dark.webp"), metallic=0.04, roughness=0.82)
    mat_cab_s = _make_blender_mat("R34_CabSeat", p_tex("tx_cabin_seat.webp"), metallic=0.04, roughness=0.78)
    mat_cab_m = _make_blender_mat("R34_CabMFD", p_tex("tx_cabin_mfd.webp"), metallic=0.05, roughness=0.15, emis=1.2)

    # Export original Tire & Ceramic_brake_disc textures cleanly via base helper
    tex_cache = {}
    orig_tire_tex = base.export_material_texture(bpy.data.materials.get("Tire"), OUT_DIR, tex_cache)
    orig_sidewall_tex = base.export_material_texture(bpy.data.materials.get("Air_Duct_Rubber"), OUT_DIR, tex_cache)
    orig_disc_tex = base.export_material_texture(bpy.data.materials.get("Ceramic_brake_disc"), OUT_DIR, tex_cache)

    # Map every GLB object to (export_name, role, webgl_tex, blender_mat)
    # Note: Wing mirror caps Object_18 & Object_28 get Bayside Blue paint!
    obj_spec = {}
    for o in all_meshes:
        orig_m = o.data.materials[0].name if o.data.materials and o.data.materials[0] else ""
        nm = o.name
        if orig_m == "Car_Paint_With_Flakes" or nm in ("Object_18", "Object_28"):
            obj_spec[nm] = (f"BODY_{nm}", "karosserie", "tx_bayside_blue.webp", mat_blue)
        elif orig_m == "Carbon_Fiber_04":
            obj_spec[nm] = (f"CARBON_{nm}", "anbau", "tx_carbon_twill.webp", mat_cf)
        elif orig_m == "Material.004":
            obj_spec[nm] = (f"RIM_{nm}", "rad", "tx_rim_alloy.webp", mat_rim)
        elif orig_m == "Tire":
            obj_spec[nm] = (f"TIRE_{nm}", "rad", orig_tire_tex, None)
        elif orig_m == "Air_Duct_Rubber":
            obj_spec[nm] = (f"TIRE_Side_{nm}", "rad", orig_sidewall_tex, None)
        elif orig_m == "Ceramic_brake_disc":
            obj_spec[nm] = (f"DISC_{nm}", "anbau", orig_disc_tex, None)
        elif orig_m == "Brake_Caliper":
            obj_spec[nm] = (f"CALIPER_{nm}", "anbau", "tx_caliper_gold.webp", mat_cal)
        elif orig_m == "Exus":
            obj_spec[nm] = (f"EXHAUST_{nm}", "anbau", "tx_exhaust_ti.webp", mat_exh)
        elif orig_m == "Glass":
            obj_spec[nm] = (f"GLASS_{nm}", "glas", "tx_glas_tinted.webp", mat_win)
        elif nm == "Object_8":  # Headlight clear glass cover (use GLASS_FrontLens so daylight stays crystal clear over projector bowls!)
            obj_spec[nm] = ("GLASS_FrontLens", "glas", "tx_headlight_glass.webp", mat_hl_glass)
        elif nm == "Object_35":  # Taillight clear ruby lens cover (use GLASS_RearLens so 4-ring detail stays crisp in daylight!)
            obj_spec[nm] = ("GLASS_RearLens", "glas", "tx_taillight_glass.webp", mat_tl_glass)
        elif orig_m == "Nooor.001":
            obj_spec[nm] = ("HEADLIGHT_Xenon", "scheinwerfer", "tx_headlight_xenon.webp", mat_xenon)
        elif orig_m in ("BBack_LED", "Material.001"):
            obj_spec[nm] = (f"TAILLIGHT_Ring_{nm}", "ruecklicht", "tx_taillight_led.webp", mat_tail_led)
        elif orig_m == "Back_Lght":
            obj_spec[nm] = (f"TAILLIGHT_Body_{nm}", "ruecklicht", "tx_taillight_ruby.webp", mat_tail_r)
        elif orig_m == "white_light":
            obj_spec[nm] = (f"REVLAMP_{nm}", "anbau", "tx_reverse_white.webp", mat_rev)
        elif orig_m == "Orange_Light" or nm == "Object_118":
            obj_spec[nm] = (f"TURN_{nm}", "anbau", "tx_amber_turn.webp", mat_amber)
        elif nm == "Object_38":  # Rear bumper fog lamp
            obj_spec[nm] = ("REARFOG_Lamp", "ruecklicht", "tx_rear_fog.webp", mat_fog)
        elif nm == "Object_37":  # Rear bumper reverse lamp
            obj_spec[nm] = ("REARREV_Lamp", "anbau", "tx_reverse_white.webp", mat_rev)
        elif orig_m == "Miror":
            obj_spec[nm] = ("MIRROR_Glass", "anbau", "tx_mirror_chrome.webp", mat_mir)
        elif orig_m == "material":  # Custom R·34 badges (front grille, rear trunk, wheel center caps)
            obj_spec[nm] = (f"BADGE_{nm}", "anbau", "tx_badge_r34.webp", mat_badge)
        elif orig_m in ("Material", "Logo"):
            obj_spec[nm] = (f"CHROME_{nm}", "anbau", "tx_chrome.webp", mat_chrome)
        elif orig_m in ("Pich", "Ligh", "Material.002"):
            obj_spec[nm] = (f"GRILLE_{nm}", "anbau", "tx_gunmetal.webp", mat_gun)
        elif orig_m in ("Rubber", "Plastic.001"):
            obj_spec[nm] = (f"WIPER_{nm}", "anbau", "tx_rubber_trim.webp", mat_rub)
        else:
            obj_spec[nm] = (f"TRIM_{nm}", "anbau", "tx_black_satin.webp", mat_black)

        bmat = obj_spec[nm][3]
        if bmat is not None:
            o.data.materials.clear()
            o.data.materials.append(bmat)

    # 5. Add bespoke procedural exterior details (FMIC intercooler, JDM plate, 3D Ω crest, exterior-visible cabin)
    extra_objs = []
    for o in _add_fmic_intercooler(mat_fmic, mat_rim, mat_black):
        tx = "tx_fmic_alu.webp" if "Core" in o.name else ("tx_rim_alloy.webp" if "EndTanks" in o.name else "tx_black_satin.webp")
        obj_spec[o.name] = (o.name, "anbau", tx, None)
        extra_objs.append(o)
    for o in _add_jdm_license_plate_and_crest(mat_plate, mat_chrome, mat_black):
        tx = "tx_plate_jdm.webp" if "JDM" in o.name else ("tx_chrome.webp" if "Crest" in o.name else "tx_black_satin.webp")
        obj_spec[o.name] = (o.name, "anbau", tx, None)
        extra_objs.append(o)
    for o in _add_exterior_cabin_preview(mat_cab_d, mat_cab_s, mat_cab_m):
        tx = "tx_cabin_seat.webp" if "Seats" in o.name else ("tx_cabin_mfd.webp" if "MFD" in o.name else "tx_cabin_dark.webp")
        obj_spec[o.name] = (o.name, "anbau", tx, None)
        extra_objs.append(o)

    # 6. Separate rotating wheel meshes (split left/right from merged axle pairs!)
    WHEEL_FRONT_PAIR = {"Object_71", "Object_72", "Object_77", "Object_79", "Object_80"}
    WHEEL_REAR_PAIR = {"Object_74", "Object_75", "Object_82", "Object_83", "Object_84"}
    WHEEL_FRONT_LEFT_ONLY = {"Object_62", "Object_63"}
    WHEEL_REAR_LEFT_ONLY = {"Object_65", "Object_66"}

    wheel_fl, wheel_fr, wheel_rl, wheel_rr = [], [], [], []
    body_objs = []

    for o in all_meshes + extra_objs:
        nm = o.name
        if nm in WHEEL_FRONT_PAIR:
            lr = _split_left_right(o)
            if lr["l"]:
                obj_spec[lr["l"].name] = (obj_spec[nm][0] + "_FL", "rad", obj_spec[nm][2], None)
                wheel_fl.append(lr["l"])
            if lr["r"]:
                wheel_fr.append(lr["r"])
        elif nm in WHEEL_REAR_PAIR:
            lr = _split_left_right(o)
            if lr["l"]:
                obj_spec[lr["l"].name] = (obj_spec[nm][0] + "_RL", "rad", obj_spec[nm][2], None)
                wheel_rl.append(lr["l"])
            if lr["r"]:
                wheel_rr.append(lr["r"])
        elif nm in WHEEL_FRONT_LEFT_ONLY:
            obj_spec[nm] = ("RIM_Cap_FL_" + nm, "rad", obj_spec[nm][2], None)
            wheel_fl.append(o)
        elif nm in WHEEL_REAR_LEFT_ONLY:
            obj_spec[nm] = ("RIM_Cap_RL_" + nm, "rad", obj_spec[nm][2], None)
            wheel_rl.append(o)
        else:
            body_objs.append(o)

    # For Cycles studio render, mirror the left wheel center caps onto the right side too!
    cap_mirrors = []
    for o in [bpy.data.objects[n] for n in ("Object_62", "Object_63", "Object_65", "Object_66") if n in bpy.data.objects]:
        co = o.copy()
        co.data = o.data.copy()
        co.matrix_world = Matrix.Diagonal((-1.0, 1.0, 1.0, 1.0)) @ o.matrix_world
        bpy.context.collection.objects.link(co)
        cap_mirrors.append(co)

    # 7. Measure exact FL & RL wheel dimensions (using tire+rim left objects!)
    def wheel_spec(objs_w):
        wlo, whi = _world_vert_bounds(objs_w)
        ctr = (wlo + whi) * 0.5
        diam = max(whi.y - wlo.y, whi.z - wlo.z)
        wid = max(0.10, whi.x - wlo.x)
        return ctr, diam, wid

    fl_c, fl_d, fl_w = wheel_spec(wheel_fl)
    rl_c, rl_d, rl_w = wheel_spec(wheel_rl)
    print(f"  FL wheel: ctr={[round(x,3) for x in fl_c]} D={fl_d:.3f} W={fl_w:.3f} bot={fl_c.z - fl_d*0.5:.4f}")
    print(f"  RL wheel: ctr={[round(x,3) for x in rl_c]} D={rl_d:.3f} W={rl_w:.3f} bot={rl_c.z - rl_d*0.5:.4f}")

    # Render Cycles Studio vorschau.webp + 2x2 proof sheet BEFORE decimation so preview is ultra-sharp!
    render_objs = body_objs + wheel_fl + wheel_fr + wheel_rl + wheel_rr + cap_mirrors
    lo_r, hi_r = _world_vert_bounds(render_objs)
    proof_p = os.path.join(args.proof_dir, "gtr_r34_exterior_proof.png") if args.proof_dir else ""
    base.render_car_studio(render_objs, OUT_DIR, proof_p, lo_r, hi_r)

    # Clean up render-only cap mirrors before export
    for co in cap_mirrors:
        bpy.data.objects.remove(co, do_unlink=True)

    # 8. Smart gentle decimation for WebGL full mesh (keeps crisp curves, trims excessive dense fasteners/grilles)
    for o in body_objs:
        n = len(o.data.polygons)
        nm = o.name
        if n <= 2200:
            continue
        if nm in ("Object_107", "Object_97"):
            _decimate_in_place(o, 0.58)  # 42k/31k bumpers -> crisp ~20k
        elif nm in ("Object_122", "Object_120", "Object_124", "Object_126", "Object_43", "Object_41", "Object_50", "Object_51", "Object_44"):
            _decimate_in_place(o, 0.32 if n > 8000 else 0.48)  # dense honeycomb / headlight internals
        elif nm in ("Object_100", "Object_105", "Object_102", "Object_56", "Object_98", "Object_111"):
            _decimate_in_place(o, 0.72)  # preserve razor-sharp body panels & rear wing!
        elif n > 5000:
            _decimate_in_place(o, 0.65)
    for o in wheel_fl + wheel_rl:
        n = len(o.data.polygons)
        if n > 4500:
            _decimate_in_place(o, 0.45)  # 8.3k rim -> ~3.7k super crisp 5-spoke rim!

    # 9. Pack auto.bin (full) & auto_perf.bin (fast k16 LOD!)
    full_parts, perf_parts = [], []
    total_body_tris = sum(len(o.data.polygons) for o in body_objs)
    perf_ratio = min(0.65, max(0.18, 30000.0 / max(1.0, total_body_tris)))

    def append_part(o, grp, role, export_name, tex_fn, extra_info, xform_extra=None, make_perf=True):
        E, I = base._extract_mesh_triangles_app(o, xform_extra=xform_extra)
        if E is None or len(I) < 3:
            return
        info = {"name": export_name[:48], "rolle": role, "gruppe": grp, "tex": tex_fn}
        info.update(extra_info)
        full_parts.append((info, E, I))
        if make_perf:
            if role in ("glas", "scheinwerferglas", "scheinwerfer", "ruecklicht") or grp == "rad" or len(o.data.polygons) < 350 or export_name.startswith("PLATE_") or export_name.startswith("BADGE_"):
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
        en, role, tx, _ = obj_spec[o.name]
        append_part(o, "auto", role, en, tx, {})

    for achse, wlist, ctr, diam, wid in (("vorn", wheel_fl, fl_c, fl_d, fl_w), ("hinten", wheel_rl, rl_c, rl_d, rl_w)):
        ux = Matrix.Diagonal((1.0 / wid, 1.0 / diam, 1.0 / diam, 1.0)) @ Matrix.Translation(-ctr)
        for o in wlist:
            en, _, tx, _ = obj_spec[o.name]
            append_part(o, "rad", "rad", en, tx, {"achse": achse}, xform_extra=ux, make_perf=True)

    # 10. Measured physics & exact 4-ring Skyline lights + quad Xenon front projectors
    v_achse = float(-fl_c.y)
    h_achse = float(-rl_c.y)
    laenge = float(hi_r.y - lo_r.y)
    breite = float(hi_r.x - lo_r.x)
    hoehe = float(hi_r.z - lo_r.z)
    radstand = float(v_achse - h_achse)

    phys = {
        "masse": 1560.0,
        "gefedert": 1410.0,
        "schwerpunktHoehe": 0.44,
        "a": round(radstand * 0.44, 3),
        "b": round(radstand * 0.56, 3),
        "massenVerteilung": 0.68,
        "lenkGrad": 38.0,
        "bremsVorn": 0.60,
        "cx": 0.34,
        "stirnflaeche": 2.08,
        "auftriebVorn": 0.14,
        "auftriebHinten": 0.24,
        "fluegelVorn": 0.08,
        "fluegelHinten": 0.18,
        "leerlauf": 950.0,
        "begrenzer": 8500.0,
        "feder": {
            "vorn": {"k": 148000, "druck": 9200, "zug": 14500, "weg": 0.085, "stab": 62000},
            "hinten": {"k": 156000, "druck": 9800, "zug": 15200, "weg": 0.085, "stab": 54000},
        },
        "radstand": round(radstand, 4),
        "vorderachse": round(v_achse, 4),
        "hinterachse": round(h_achse, 4),
        "laenge": round(laenge, 4),
        "breite": round(breite, 4),
        "hoehe": round(hoehe, 4),
        "reifen": {
            "vorn": {"radius": round(fl_d * 0.5, 4), "breite": round(fl_w, 4), "spur": round(abs(fl_c.x) * 2.0, 4), "bodenfreiheit": BODEN, "mu": 1.24},
            "hinten": {"radius": round(rl_d * 0.5, 4), "breite": round(rl_w, 4), "spur": round(abs(rl_c.x) * 2.0, 4), "bodenfreiheit": BODEN, "mu": 1.26},
        },
    }

    # Exact measured light coordinates in OmegaSim app coords (+x left, +y up, +z forward)
    lichter = {
        "front": [
            [+0.685, 0.673, +2.025, 0.135],
            [-0.685, 0.673, +2.025, 0.135],
            [+0.485, 0.660, +2.095, 0.110],
            [-0.485, 0.660, +2.095, 0.110],
        ],
        # Iconic 4 round Skyline ring taillights (outer big pair + inner smaller pair!)
        "rueck": [
            [+0.678, 0.851, -2.188, 0.115],
            [+0.477, 0.826, -2.206, 0.090],
            [-0.477, 0.826, -2.206, 0.090],
            [-0.678, 0.851, -2.188, 0.115],
        ],
        # All 4 rings + high-mount center trunk 3rd brake light!
        "brems": [
            [+0.678, 0.851, -2.188, 0.140],
            [+0.477, 0.826, -2.206, 0.112],
            [-0.477, 0.826, -2.206, 0.112],
            [-0.678, 0.851, -2.188, 0.140],
            [+0.000, 0.990, -2.192, 0.085],
        ],
    }

    meta_base = {
        "name": "Nissan Skyline GT-R R34 (Pooya_dh, CC BY 4.0)",
        "kennung": CAR_ID,
        "quelle": "Sketchfab: Nissan GTR R34 Skyline | GT-R Skyline von Pooya_dh (https://sketchfab.com/3d-models/nissan-gtr-r34-skyline-gt-r-skyline-5eed440cfd094c5a8fdc9929eb43ab02)",
        "lizenz": "CC Attribution 4.0 (CC BY 4.0) — Pooya_dh (https://sketchfab.com/Pooya_dh)",
        "koordinaten": "m; +x links, +y oben, +z vorn",
        "schatten": "shadow.png",
        "lack": {"tex": "tx_bayside_blue.webp", "glanz": 1.65},
        "glas": {"tint": [0.16, 0.22, 0.30], "alpha": 0.44, "glanz": 1.15},
        "lichter": lichter,
        "haube": {"vor": 0.72, "hoch": 1.15},
        "physik": phys,
        "steckbrief": {
            "charakter": {
                "de": "Japanische Ikone in Bayside Blue mit ATTESA-Allradbalance, vier runden Rückleuchten, Rechtslenker-Cockpit und legendärem 2,6-Liter-RB26DETT-Biturbo.",
                "en": "Japanese icon in Bayside Blue with ATTESA AWD balance, signature quad round taillights, RHD cockpit and the legendary 2.6-litre RB26DETT twin-turbo inline-six.",
                "es": "Icono japonés en Bayside Blue con equilibrio ATTESA, cuatro pilotos traseros redondos, cabina RHD y el legendario RB26DETT biturbo de 2,6 litros.",
            },
            "motor": {
                "de": "2,6 l R6 Biturbo RB26DETT (ca. 450 PS)",
                "en": "2.6 L Inline-6 Twin-Turbo RB26DETT (~450 hp)",
                "es": "2,6 L L6 Biturbo RB26DETT (~450 CV)",
            },
        },
    }

    base._make_shadow_png(OUT_DIR, breite, laenge)
    nv, nt, np_cnt = base._write_bin_and_json(OUT_DIR, "auto.bin", "auto.json", full_parts, meta_base, is_perf=False)

    # Pack auto_perf in k16 format (compact & fast for NPCs / Performance mode!)
    e_perf_list, i_perf_list, t_perf_out = [], [], []
    e0 = i0 = 0
    for info, E, I in perf_parts:
        for ch_i, (Ec, Ic) in enumerate(base._split_part_chunks(E, I)):
            e_perf_list.append(Ec)
            i_perf_list.append(Ic)
            t = dict(info)
            if ch_i > 0:
                t["name"] = f"{info['name']}_{ch_i}"
            t["ecke0"] = int(e0)
            t["ecken"] = int(len(Ec))
            t["index0"] = int(i0)
            t["indizes"] = int(len(Ic))
            t_perf_out.append(t)
            e0 += len(Ec)
            i0 += len(Ic)
    E_p = np.concatenate(e_perf_list, axis=0).astype(np.float32)
    I_p = np.concatenate(i_perf_list, axis=0).astype(np.uint16)
    perf_meta_in = {"ecken": int(len(E_p)), "indizes": int(len(I_p)), "teile": t_perf_out}
    perf_meta_k16, perf_bytes = bin_kompakt.packen(perf_meta_in, E_p, I_p)
    perf_meta_k16.pop("schritt", None)
    with open(os.path.join(OUT_DIR, "auto_perf.bin"), "wb") as f:
        f.write(perf_bytes)
    with open(os.path.join(OUT_DIR, "auto_perf.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(perf_meta_k16, f, ensure_ascii=False, indent=1)

    with open(os.path.join(OUT_DIR, "LIZENZ.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write(
            "Nissan Skyline GT-R R34 (gtr_r34)\n"
            "Original-3D-Modell: \"Nissan GTR R34 Skyline | GT-R Skyline\"\n"
            "Autor: Pooya_dh (https://sketchfab.com/Pooya_dh)\n"
            "Quelle: https://sketchfab.com/3d-models/nissan-gtr-r34-skyline-gt-r-skyline-5eed440cfd094c5a8fdc9929eb43ab02\n"
            "Lizenz: CC Attribution 4.0 International (CC BY 4.0) — https://creativecommons.org/licenses/by/4.0/\n"
            "Anpassungen fuer OmegaSim: Bayside-Blue-Lackierung, markenfreie Embleme (R·34 / Ω), Ladeluftkuehler,\n"
            "Hinterachs-Symmetrie, AAA-Rechtslenker-VR-Cockpit (Blender 5.3) & k16-Performance-LOD.\n"
        )

    print(f"GTR_R34_EXPORT_DONE: full={nv}v/{nt}t/{np_cnt}p | perf={len(E_p)}v/{len(I_p)//3}t/{len(t_perf_out)}p ({len(perf_bytes)/1024:.0f} KB) | radstand={radstand:.3f}m")


if __name__ == "__main__":
    main()
