#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.1.61 — Woking 720 GT3 (2020 McLaren 720S GT3) Blender 5.3 Importer & 4-Livery Master Artist.

Source model (CC BY 4.0):
  2020 McLaren 720S GT3 by Dave Love SketchFab
  https://sketchfab.com/3d-models/2020-mclaren-720s-gt3-c368cc22dcb8480e9e942e57fb63c635

Deliverables:
  - img/autos/mcl720gt3/auto.bin (<= 2.30 MB), auto.json, auto_perf.bin (k16 <= 900 KB), auto_perf.json
  - img/autos/mcl720gt3/cockpit.bin (k16 <= 900 KB), cockpit.json (100% native ACC 6-DOF GT3 carbon cockpit +
    rotating butterfly steering wheel + glowing debranded telemetry display + live 24-seg superellipse mirrors)
  - 4 Museum-Grade 3D-Space Baked 2048x2048 Trademark-Free Liveries (<= 350 KB WebP each):
      1. gamer2   : Weiß / Neongelb #2   (default tx_body.webp)
      2. gold112  : Gold / Carbon #112   (chrome-gold + 3D triangulated polygon wireframe web)
      3. papaya95 : Carbon / Papaya #95  (satin obsidian carbon front / vivid papaya diagonal tail split)
      4. papaya4  : Papaya / Schwarz #4  (vivid papaya front / gloss black rear + triple white/black slashes)
  - 3D BVH PBR Maps (pbr_orm.webp + pbr_nrm.webp) wired into both auto.json & auto_perf.json
  - 4 Unified Cycles Studio Previews (vorschau.webp, vorschau_gold112.webp, vorschau_papaya95.webp, vorschau_papaya4.webp)
  - 2 Cycles 2x2 Verification Proof Sheets (proof_mcl720gt3_main.png, proof_mcl720gt3_4liveries.png)

Run via Blender 5.3:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background ^
    --python tools/import_mcl720gt3.py -- [--only-liveries] [--only-proof] [--samples 32]
"""
import argparse
import io
import json
import math
import os
import re
import shutil
import sys
import tempfile

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
if HERE not in sys.path:
    sys.path.insert(0, HERE)
if os.path.join(HERE, "blender") not in sys.path:
    sys.path.insert(0, os.path.join(HERE, "blender"))

import import_costa_corsa_cars as cc1
import import_downloads_autos as base
import bin_kompakt
import cycles_utils
import vr_cockpit_waveA_gt3 as waveA
import sketchfab_v2118_liveries as livutil

base.MAX_TEX = 1024
AUTOS_DIR = os.path.join(REPO, "img", "autos")
CID = "mcl720gt3"
OUT_DIR = os.path.join(AUTOS_DIR, CID)

DEFAULT_WORK = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e\scratch\mcl720_work"
)
DEFAULT_PROOF = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e\scratch\mcl720_proof"
)

LIVERY_SPECS = [
    {
        "id": "gamer2",
        "name": "Weiß / Neongelb #2",
        "tex": "mcl720gt3_livree_gamer2.webp",
        "vorschau": "vorschau.webp",
    },
    {
        "id": "gold112",
        "name": "Gold / Carbon #112",
        "tex": "mcl720gt3_livree_gold112.webp",
        "vorschau": "vorschau_gold112.webp",
        "glanz": 1.45,
    },
    {
        "id": "papaya95",
        "name": "Carbon / Papaya #95",
        "tex": "mcl720gt3_livree_papaya95.webp",
        "vorschau": "vorschau_papaya95.webp",
    },
    {
        "id": "papaya4",
        "name": "Papaya / Schwarz #4",
        "tex": "mcl720gt3_livree_papaya4.webp",
        "vorschau": "vorschau_papaya4.webp",
    },
]


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", default=DEFAULT_WORK)
    ap.add_argument("--proof-dir", default=DEFAULT_PROOF)
    ap.add_argument("--samples", type=int, default=32)
    ap.add_argument("--only-liveries", action="store_true")
    ap.add_argument("--only-proof", action="store_true")
    ap.add_argument("--skip-render", action="store_true")
    ap.add_argument("--no-json", action="store_true")
    return ap.parse_args(argv)


# ---------------------------------------------------------------------------
# HELPER TEXTURE GENERATORS (100% TRADEMARK-FREE, FILM-REFERENCE PBR)
# ---------------------------------------------------------------------------

def _save_webp_capped(im, path, max_bytes=345000, qualities=(88, 84, 80, 76, 72)):
    for q in qualities:
        buf = io.BytesIO()
        im.save(buf, "WEBP", quality=q, method=6)
        data = buf.getvalue()
        if len(data) <= max_bytes or q == qualities[-1]:
            with open(path, "wb") as f:
                f.write(data)
            return len(data), q
    return 0, 0


def _make_carbon_weave_img(size=256, base_rgb=(24, 26, 30), amp=8):
    yy, xx = np.mgrid[0:size, 0:size]
    # Classic 2x2 diagonal twill weave
    phase = (xx // 4 + yy // 4) % 4
    w = np.where((phase == 0) | (phase == 1), 1.0, -1.0)
    fine = np.sin(xx * math.pi / 2.0) * 0.35 + np.sin(yy * math.pi / 2.0) * 0.35
    delta = (w * amp + fine * (amp * 0.45))[:, :, None]
    arr = np.clip(np.array(base_rgb, dtype=np.float32)[None, None, :] + delta, 8, 72)
    return Image.fromarray(arr.astype(np.uint8), "RGB")


def _make_alcantara_img(size=256, base_rgb=(28, 30, 34), seed=720):
    rng = np.random.default_rng(seed)
    n = rng.normal(0.0, 4.2, (size, size, 1))
    arr = np.clip(np.array(base_rgb, dtype=np.float32)[None, None, :] + n, 12, 58)
    return Image.fromarray(arr.astype(np.uint8), "RGB")


def _extract_glb_image_pil(img_name):
    im = bpy.data.images.get(img_name)
    if im is None or im.size[0] <= 0:
        return None
    tp = os.path.join(tempfile.gettempdir(), f"mcl720_extract_{img_name}_{os.getpid()}.png")
    im.filepath_raw = tp
    im.file_format = "PNG"
    im.save()
    pil = Image.open(tp).convert("RGBA")
    try:
        os.remove(tp)
    except OSError:
        pass
    return pil


def _generate_debranded_support_textures(out_dir):
    """Generates & debrands ALL non-livery exterior, wheel, and native cockpit textures."""
    tex_files = {}

    # 1. Pure black GT3 slick tire (wipe yellow PIRELLI P ZERO from Image_29 cleanly!)
    im_tyre = _extract_glb_image_pil("Image_29")
    if im_tyre is not None:
        arr = np.asarray(im_tyre.convert("RGB"), dtype=np.float32)
        H, W = arr.shape[:2]
        # Wipe all saturated yellow/bright sidewall lettering cleanly into subtle textured slick rubber
        sat = arr.max(axis=2) - arr.min(axis=2)
        luma = arr.mean(axis=2)
        yellow_or_bright = (sat > 14.0) | (luma > 34.0)
        rng = np.random.default_rng(720)
        rub = np.clip(22.0 + rng.normal(0.0, 1.8, (H, W, 3)), 14.0, 32.0)
        arr[yellow_or_bright] = rub[yellow_or_bright]
        # Subtle radial sidewall rib sheen
        yy, xx = np.mgrid[0:H, 0:W]
        rr = np.hypot((xx - W * 0.5) / W, (yy - H * 0.5) / H)
        ring = np.sin(rr * 220.0) * 1.4
        arr = np.clip(arr + ring[:, :, None], 12.0, 42.0)
        im_out = Image.fromarray(arr.astype(np.uint8), "RGB").resize((512, 512), Image.LANCZOS)
        im_out.save(os.path.join(out_dir, "tx_mcl720_tire.webp"), "WEBP", quality=90, method=6)
    else:
        _make_alcantara_img(256, (22, 23, 26)).save(os.path.join(out_dir, "tx_mcl720_tire.webp"), "WEBP", quality=90, method=6)
    tex_files["tire"] = "tx_mcl720_tire.webp"

    # 2. Satin Forged Black 10-Spoke GT3 Rim with crisp metallic centerlock accent (Image_23)
    im_rim = _extract_glb_image_pil("Image_23")
    if im_rim is not None:
        arr = np.asarray(im_rim.convert("RGB"), dtype=np.float32)
        # Lift dark raw albedo gently so sculpted spokes read clearly under studio & track lighting
        arr = np.clip(arr * 1.45 + 14.0, 16.0, 210.0)
        im_out = Image.fromarray(arr.astype(np.uint8), "RGB").resize((512, 512), Image.LANCZOS)
        im_out.save(os.path.join(out_dir, "tx_mcl720_rim.webp"), "WEBP", quality=90, method=6)
    else:
        Image.new("RGB", (128, 128), (34, 36, 40)).save(os.path.join(out_dir, "tx_mcl720_rim.webp"), "WEBP", quality=90, method=6)
    tex_files["rim"] = "tx_mcl720_rim.webp"

    # 3. Drilled Steel Brake Rotor (Image_27)
    im_disc = _extract_glb_image_pil("Image_27")
    if im_disc is not None:
        im_disc.convert("RGB").resize((512, 256), Image.LANCZOS).save(
            os.path.join(out_dir, "tx_mcl720_disc.webp"), "WEBP", quality=88, method=6
        )
    else:
        Image.new("RGB", (128, 128), (138, 142, 148)).save(os.path.join(out_dir, "tx_mcl720_disc.webp"), "WEBP", quality=88, method=6)
    tex_files["disc"] = "tx_mcl720_disc.webp"

    # 4. Exterior Mechanics / Carbon / Metal / Grid / Calipers / Exhaust / Glass / LEDs
    im_mech = _extract_glb_image_pil("Image_4")
    if im_mech is not None:
        arr = np.asarray(im_mech.convert("RGB"), dtype=np.float32)
        arr = np.clip(arr * 1.25 + 12.0, 14.0, 220.0)
        Image.fromarray(arr.astype(np.uint8), "RGB").resize((512, 512), Image.LANCZOS).save(
            os.path.join(out_dir, "tx_mcl720_mech.webp"), "WEBP", quality=88, method=6
        )
    else:
        Image.new("RGB", (128, 128), (32, 34, 38)).save(os.path.join(out_dir, "tx_mcl720_mech.webp"), "WEBP", quality=88, method=6)
    tex_files["mech"] = "tx_mcl720_mech.webp"

    # Honeycomb metal grille (dark gunmetal mesh)
    im_grid = _extract_glb_image_pil("Image_49")
    if im_grid is not None:
        arr = np.asarray(im_grid.convert("RGB"), dtype=np.float32)
        arr = np.clip(arr * 0.28 + 10.0, 10.0, 86.0)
        Image.fromarray(arr.astype(np.uint8), "RGB").save(os.path.join(out_dir, "tx_mcl720_grid.webp"), "WEBP", quality=90, method=6)
    else:
        Image.new("RGB", (64, 64), (24, 26, 30)).save(os.path.join(out_dir, "tx_mcl720_grid.webp"), "WEBP", quality=90, method=6)
    tex_files["grid"] = "tx_mcl720_grid.webp"

    # Solid / procedural metallic & glass textures
    cc1._ensure_solid_tex(out_dir, "tx_glas_clear.webp", (196, 214, 228, 72))
    cc1._ensure_solid_tex(out_dir, "tx_scheinwerferglas.webp", (236, 242, 248, 60))
    cc1._ensure_solid_tex(out_dir, "tx_mcl720_led_white.webp", (246, 249, 255))
    cc1._ensure_solid_tex(out_dir, "tx_mcl720_led_red.webp", (232, 20, 24))
    cc1._ensure_solid_tex(out_dir, "tx_mcl720_led_amber.webp", (242, 138, 18))
    cc1._ensure_solid_tex(out_dir, "tx_mcl720_chrome.webp", (196, 202, 210))
    cc1._ensure_solid_tex(out_dir, "tx_mcl720_exhaust.webp", (142, 146, 154))
    cc1._ensure_solid_tex(out_dir, "tx_mcl720_caliper.webp", (174, 178, 184))
    cc1._ensure_solid_tex(out_dir, "tx_mcl720_mirror.webp", (178, 186, 194))
    cc1._ensure_solid_tex(out_dir, "tx_mcl720_black.webp", (18, 20, 24))
    cc1._ensure_solid_tex(out_dir, "tx_mcl720_housing.webp", (24, 26, 30))

    # 5. Native GT3 Carbon Interior Textures (ZERO trademarks!)
    _make_carbon_weave_img(256, (28, 30, 34), amp=7).save(os.path.join(out_dir, "tx_int_carbon.webp"), "WEBP", quality=90, method=6)
    _make_alcantara_img(256, (30, 32, 36), seed=721).save(os.path.join(out_dir, "tx_int_alcantara.webp"), "WEBP", quality=90, method=6)
    _make_alcantara_img(256, (22, 24, 28), seed=722).save(os.path.join(out_dir, "tx_int_seat.webp"), "WEBP", quality=90, method=6)
    cc1._ensure_solid_tex(out_dir, "tx_int_rollcage.webp", (56, 60, 66))
    cc1._ensure_solid_tex(out_dir, "tx_int_plastic.webp", (36, 38, 42))
    cc1._ensure_solid_tex(out_dir, "tx_int_metal.webp", (166, 172, 180))
    cc1._ensure_solid_tex(out_dir, "tx_int_foam.webp", (28, 30, 34))

    # Electronics texture (Image_0)
    im_elec = _extract_glb_image_pil("Image_0")
    if im_elec is not None:
        arr = np.asarray(im_elec.convert("RGB"), dtype=np.float32)
        arr = np.clip(arr * 1.40 + 18.0, 18.0, 235.0)
        Image.fromarray(arr.astype(np.uint8), "RGB").resize((512, 512), Image.LANCZOS).save(
            os.path.join(out_dir, "tx_int_elec.webp"), "WEBP", quality=88, method=6
        )
    else:
        cc1._ensure_solid_tex(out_dir, "tx_int_elec.webp", (34, 36, 40))

    # 6. Steering Wheel Textures from Image_12 (AO/material mask -> rich carbon, charcoal suede, satin plastic!)
    im_sw = _extract_glb_image_pil("Image_12")
    if im_sw is not None:
        sw_arr = np.asarray(im_sw.convert("RGB").resize((512, 512), Image.LANCZOS), dtype=np.float32) / 255.0
        # Keep colored rotary rings (blue/red/yellow have high saturation!) intact while tinting grayscale areas
        sat = sw_arr.max(axis=2) - sw_arr.min(axis=2)
        is_col = (sat > 0.12)[:, :, None]
        ao = sw_arr.mean(axis=2, keepdims=True)
        carb = np.asarray(_make_carbon_weave_img(512, (44, 47, 52), amp=12), dtype=np.float32) / 255.0
        suede = np.asarray(_make_alcantara_img(512, (36, 38, 42), seed=725), dtype=np.float32) / 255.0
        plast = np.asarray(_make_alcantara_img(512, (48, 51, 56), seed=726), dtype=np.float32) / 255.0
        for name, base_t in (
            ("tx_steer_carbon.webp", carb),
            ("tx_steer_suede.webp", suede),
            ("tx_steer_plastic.webp", plast),
        ):
            shaded = np.where(is_col, sw_arr * 1.15, base_t * (0.30 + 0.85 * ao))
            Image.fromarray(np.clip(shaded * 255.0, 0, 255).astype(np.uint8), "RGB").save(
                os.path.join(out_dir, name), "WEBP", quality=90, method=6
            )
    else:
        for name, col in (
            ("tx_steer_carbon.webp", (36, 38, 42)),
            ("tx_steer_suede.webp", (28, 30, 34)),
            ("tx_steer_plastic.webp", (42, 44, 48)),
        ):
            cc1._ensure_solid_tex(out_dir, name, col)

    # 7. Debranded Seat Harness (Image_33 had OMP & McLaren GT -> pure dark woven racing webbing!)
    im_belt = _make_carbon_weave_img(256, (26, 28, 32), amp=5)
    db = ImageDraw.Draw(im_belt)
    # Subtle neutral racing silver/orange stitch accent strip
    db.rectangle([16, 0, 24, 256], fill=(186, 190, 196))
    im_belt.save(os.path.join(out_dir, "tx_int_belt.webp"), "WEBP", quality=90, method=6)

    # 8. Debranded Telemetry Dash Display (Image_32: replace McLaren + 720S -> OMEGA + GT3 in exact flipped orientation!)
    im_disp = _extract_glb_image_pil("Image_32")
    if im_disp is not None:
        im_d = im_disp.convert("RGB").resize((512, 512), Image.LANCZOS)
        # Image_32 text is vertically flipped (pil row 0 = bottom in UV). Edit in upright space then flip back!
        im_up = ImageOps.flip(im_d)
        dd = ImageDraw.Draw(im_up)
        W, H = im_up.size
        # In upright image: McLaren logo was bottom-left (now top-left y in [0.20..0.28], x in [0..0.28])
        # Wait: in raw 26_Image_32.png, McLaren was at y=[0.71..0.79], x=[0.01..0.27] and 720S at y=[0.71..0.78], x=[0.81..0.99]!
        # Let's wipe directly on im_d (exact coordinates verified from 26_Image_32.png!)
        dd0 = ImageDraw.Draw(im_d)
        dd0.rectangle([0, int(H * 0.715), int(W * 0.275), int(H * 0.795)], fill=(8, 6, 12))
        dd0.rectangle([int(W * 0.810), int(H * 0.715), W, int(H * 0.795)], fill=(8, 6, 12))
        # Stamp flipped crisp "OMEGA" (left) and "GT3" (right) in matching warm gold-white telemetry font!
        f_tel = livutil._font(24, "bold")
        for txt, bx0, by0, bw, bh, col in (
            ("WOKING", int(W * 0.02), int(H * 0.725), int(W * 0.23), int(H * 0.055), (240, 242, 246)),
            ("GT-CUP", int(W * 0.81), int(H * 0.725), int(W * 0.17), int(H * 0.055), (248, 174, 34)),
        ):
            patch = Image.new("RGB", (bw, bh), (8, 6, 12))
            dp = ImageDraw.Draw(patch)
            livutil._text_centered(dp, (0, 0, bw, bh), txt, f_tel, col)
            im_d.paste(ImageOps.flip(patch), (bx0, by0))
        # Also draw crisp live-looking digital speed/gear/RPM placeholders in the blank center area of the display!
        f_gear = livutil._font(62, "bold")
        f_spd = livutil._font(32, "bold")
        g_patch = Image.new("RGB", (140, 88), (8, 6, 12))
        livutil._text_centered(ImageDraw.Draw(g_patch), (0, 0, 140, 88), "N", f_gear, (248, 198, 42))
        im_d.paste(ImageOps.flip(g_patch), (W // 2 - 70, int(H * 0.44)))
        s_patch = Image.new("RGB", (120, 44), (8, 6, 12))
        livutil._text_centered(ImageDraw.Draw(s_patch), (0, 0, 120, 44), "000", f_spd, (242, 246, 250))
        im_d.paste(ImageOps.flip(s_patch), (W // 2 - 60, int(H * 0.30)))
        im_d.save(os.path.join(out_dir, "tx_int_display.webp"), "WEBP", quality=92, method=6)
    else:
        cc1._ensure_solid_tex(out_dir, "tx_int_display.webp", (14, 18, 26))

    # 9. Debranded Interior Switch & Decal Sheets (Image_17 & Image_15 — wipe BOSCH, alcon, Racetech, RACELOGIC, lifeline, VBOX, FIA!)
    im_dec = _extract_glb_image_pil("Image_17")
    if im_dec is not None:
        im_dc = im_dec.convert("RGB").resize((512, 256), Image.LANCZOS)
        W, H = im_dc.size
        d = ImageDraw.Draw(im_dc)
        # Wipe all real-world brand logos cleanly into dark panel charcoal (24,26,30) while preserving switch labels!
        # Coordinates verified directly on 09_Image_17.png:
        d.rectangle([0, 0, int(W * 0.11), int(H * 0.27)], fill=(24, 26, 30))              # FIA yellow label
        d.rectangle([0, int(H * 0.27), int(W * 0.20), int(H * 1.00)], fill=(24, 26, 30))  # VBOX/lifeline/FIREMARSHAL/BOSCH left column
        d.rectangle([int(W * 0.11), int(H * 0.86), int(W * 0.24), H], fill=(24, 26, 30))  # alcon bottom-left
        d.rectangle([int(W * 0.635), int(H * 0.12), int(W * 0.72), int(H * 0.20)], fill=(214, 216, 220))  # alcon inside brake-bias dial
        d.rectangle([int(W * 0.655), int(H * 0.69), int(W * 0.76), int(H * 0.755)], fill=(24, 26, 30))    # BOSCH center-right
        d.rectangle([int(W * 0.81), int(H * 0.51), int(W * 0.97), int(H * 0.67)], fill=(24, 26, 30))      # RACELOGIC + Racetech
        im_dc.save(os.path.join(out_dir, "tx_int_decals.webp"), "WEBP", quality=90, method=6)
    else:
        cc1._ensure_solid_tex(out_dir, "tx_int_decals.webp", (28, 30, 34))

    im_dec_e = _extract_glb_image_pil("Image_15")
    if im_dec_e is not None:
        im_dec_e.convert("RGB").resize((512, 256), Image.LANCZOS).save(
            os.path.join(out_dir, "tx_int_decals_em.webp"), "WEBP", quality=90, method=6
        )
    else:
        cc1._ensure_solid_tex(out_dir, "tx_int_decals_em.webp", (18, 22, 24))

    # Shift LEDs (crisp green-amber-red bar)
    im_led = Image.new("RGB", (128, 32), (24, 230, 68))
    dl = ImageDraw.Draw(im_led)
    dl.rectangle([50, 0, 92, 32], fill=(248, 178, 20))
    dl.rectangle([92, 0, 128, 32], fill=(242, 32, 32))
    im_led.save(os.path.join(out_dir, "tx_int_led.webp"), "WEBP", quality=92, method=6)

    return tex_files


# ---------------------------------------------------------------------------
# GEOMETRY NORMALIZATION, EXPORT & NATIVE 6-DOF VR COCKPIT
# ---------------------------------------------------------------------------

def _prune_underfloor_faces(obj, min_app_y=0.055):
    """Removes any stray/decimated outlier faces dipping below min_app_y (OmegaSim +Y up = Blender +Z)."""
    mw = obj.matrix_world.copy()
    mw_inv = mw.inverted_safe()
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.transform(mw)
    to_del = [f for f in bm.faces if any(v.co.z < min_app_y for v in f.verts)]
    if to_del:
        bmesh.ops.delete(bm, geom=to_del, context="FACES")
        bm.transform(mw_inv)
        bm.normal_update()
        bm.to_mesh(obj.data)
        obj.data.update()
        print(f"  [CLEAN] {obj.name}: pruned {len(to_del)} stray under-floor faces (y < {min_app_y:.3f}m)", flush=True)
    bm.free()


def _weld_and_decimate(obj, ratio, weld_dist=0.0005, set_smooth=True):
    """Welds duplicate split vertices on dense ACC mechanical/interior parts (NEVER used on exterior karosserie!)
    and decimates cleanly to keep vertex/index budgets lean without losing shape fidelity."""
    me = obj.data
    if len(me.polygons) < 60:
        return
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=weld_dist)
    if set_smooth:
        for f in bm.faces:
            f.smooth = True
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    me.update()
    if ratio < 0.99:
        cc1._decimate_in_place(obj, ratio)


def _normalize_acc_uvs_in_place(obj):
    """Shifts ACC atlas UVs (which sit in v in [-1..0]) cleanly into [0..1] without entering Edit Mode
    (preserving 100% of factory Blender 5.3 me.corner_normals!)."""
    me = obj.data
    if not me.uv_layers:
        return
    uv_data = me.uv_layers[0].data
    n = len(uv_data)
    if n == 0:
        return
    arr = np.empty(n * 2, dtype=np.float32)
    uv_data.foreach_get("uv", arr)
    arr = arr.reshape(n, 2)
    # Shift per polygon so no triangle ever straddles a modulo seam!
    for poly in me.polygons:
        lis = list(poly.loop_indices)
        vs = arr[lis, 1]
        us = arr[lis, 0]
        mv = float(vs.mean())
        mu = float(us.mean())
        if mv < 0.0:
            arr[lis, 1] = vs + math.ceil(-mv)
        elif mv > 1.0:
            arr[lis, 1] = vs - math.floor(mv)
        if mu < 0.0:
            arr[lis, 0] = us + math.ceil(-mu)
        elif mu > 1.0:
            arr[lis, 0] = us - math.floor(mu)
    arr = np.clip(arr, 0.0005, 0.9995)
    uv_data.foreach_set("uv", arr.reshape(-1))


def _ancestor_str(o):
    parts = []
    cur = o
    while cur:
        parts.append(cur.name)
        cur = cur.parent
    return "/".join(reversed(parts))


def _classify_glb_object(o, par_str):
    """Returns (bucket, role, mat_tag) or None to drop."""
    mn = cc1._mat_name(o)
    ml = mn.lower()
    pl = par_str.lower()

    # DROP junk, cracked damage glass, spinning blur wheels, trademark banners/decals, endurance fog-pods, duplicate inner glass, LR cockpit!
    if mn in (
        "damage_glass", "Rim_Blurred", "Rim_0", "material",
        "EXT_Banner", "EXT_Decals", "EXT_Decals_0",
        "INT_Windshield", "INT_Windows", "COCKPIT_LR",
        "endu_lights", "endu_lights_emissive", "lightcup_2",
        "aux_mask", "AUX_LIGHT", "WorldGridMaterial",
        "INT_NET", "INT_NET_0", "net_holder", "net_holder_0",
    ):
        return None
    if "rim_blurred" in pl or "endu_lights" in pl or "auxlight" in pl or "lumirank" in pl:
        return None
    # Drop endurance lower-bumper fog-light glass (Object_421 at y=0.21, z=1.98)
    if "front004_lights_glass" in pl:
        return None

    # WHEELS (rotating unit wheels — kept separate from stationary calipers!)
    if mn in ("EXT_RIM", "Tyre", "EXT_Disc"):
        return ("wheel", "rad", mn)

    # NATIVE STEERING WHEEL (rotating gruppe='lenkrad')
    if mn in ("INT_Steer_Carbon", "INT_Steer_leather", "INT_Steer_plastic", "INT_Steer_decals"):
        return ("steer", "cockpit", mn)
    if "steer_decals" in pl or "shifter" in pl:
        return ("steer", "cockpit", mn)
    if mn == "INT_Steer" and "int_steer006" in pl:
        return ("steer_split", "cockpit", mn)

    # NATIVE INTERIOR COCKPIT
    if mn in (
        "Dash", "INT_Carbon", "Rollcage", "Seat", "seat_back",
        "BELT_Schroth", "belt_plastic", "belt_chrome",
        "INT_Electronics", "INT_DECALS", "Int_Decals_Emissive",
        "INT_LED", "INT_Emissive", "INT_PROTEZIONI",
        "int_rubber", "Int_plastic", "INT_Occlusion_Inst",
        "Int_windshield_edge", "INT_Glass", "Material_25", "racelogic",
        "DOOR_SUPPORTS", "DOOR_SUPPORTS_0",
    ):
        return ("interior", "cockpit", mn)

    # EXTERIOR LIVERY SHELL (ALL share zero-overlap factory ACC UV atlas -> tx_body.webp!)
    if mn in ("EXT_Carpaint_Inst_1", "EXT_Carpaint_Inst", "EXT_Carpaint_Inst_0"):
        return ("body", "karosserie", "body_paint")
    if mn == "Rear_carbon":
        return ("body", "anbau", "body_carbon_rear")
    if mn == "front_rubber":
        return ("body", "anbau", "body_carbon_front")

    # EXTERIOR GLASS & LIGHTS (modern roles ONLY — ZERO legacy 'licht'!)
    if mn == "EXT_Windows":
        return ("body", "glas", "glas")
    if mn in ("light_glass", "lights_glass"):
        return ("body", "scheinwerferglas", "hl_glass")
    if mn == "turnlight_glass":
        if "turnlight_lf" in pl or "turnlight_rf" in pl:
            return ("body", "scheinwerferglas", "hl_glass")
        return ("body", "ruecklicht", "led_red")
    if mn in ("lights_emissive", "lights_emissive_0", "EXT_Emissive_Light_Front", "EXT_Mechanics_Emissive_1"):
        return ("body", "scheinwerfer", "led_white")
    if mn in ("EXT_Glass_Emissive_Rear", "brakes_emissive", "brakes_emissive_0", "EXT_Emissive_Light_Rear"):
        return ("body", "ruecklicht", "led_red")

    # EXTERIOR MECHANICALS / TRIM / MIRRORS / CALIPERS / EXHAUST / GRILLE
    if mn == "MIRROR":
        return ("body", "anbau", "ext_mirror")
    if mn == "EXT_Grid":
        return ("body", "anbau", "grid")
    if mn == "windshield":
        return ("body", "anbau", "black_frit")
    if mn == "lightcup":
        return ("body", "anbau", "chrome")
    if mn in ("EXT_Carpaint_Lights", "EXT_Body_Emissive", "front_lights_base"):
        return ("body", "anbau", "hl_housing")
    if mn == "EXT_Mechanics":
        if "exhaust" in pl:
            return ("body", "anbau", "exhaust")
        if "susp_" in pl:
            return ("body", "anbau", "caliper")
        if "wiper" in pl:
            return ("body", "anbau", "wiper")
        if "wing_" in pl:
            return ("body", "anbau", "wing_hw")
        return ("body", "anbau", "mech")

    return ("body", "anbau", "mech")


def export_geometry_and_cockpit(work_dir):
    glb_path = os.path.join(work_dir, "mcl720gt3.glb")
    assert os.path.isfile(glb_path), f"Missing cached GLB: {glb_path}"

    os.makedirs(OUT_DIR, exist_ok=True)
    for fn in os.listdir(OUT_DIR):
        if fn.endswith((".webp", ".bin", ".json", ".png", ".txt")):
            try:
                os.remove(os.path.join(OUT_DIR, fn))
            except OSError:
                pass

    bpy.ops.wm.read_factory_settings(use_empty=True)
    print(f"\n==================== IMPORTING {CID} (Woking 720 GT3) ====================", flush=True)
    bpy.ops.import_scene.gltf(filepath=glb_path)
    bpy.context.view_layer.update()

    all_meshes = [o for o in bpy.data.objects if o.type == "MESH" and len(o.data.polygons) > 0]
    # Record parent hierarchy strings BEFORE unparenting!
    par_map = {o: _ancestor_str(o) for o in all_meshes}

    for o in all_meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    bpy.context.view_layer.update()

    # Generate all debranded support textures while glTF images are in bpy.data.images
    _generate_debranded_support_textures(OUT_DIR)
    # Temporary placeholder tx_body.webp (overwritten by 3D-baked gamer2 livery right after export!)
    Image.new("RGB", (64, 64), (242, 244, 246)).save(os.path.join(OUT_DIR, "tx_body.webp"), "WEBP", quality=90)

    kept = []
    for o in all_meshes:
        cls = _classify_glb_object(o, par_map.get(o, ""))
        if cls is None:
            o.hide_render = True
            o.hide_viewport = True
            continue
        bucket, role, mtag = cls
        _, _, _, sz = cc1._obj_bbox_bl(o)
        if sz.x < 1e-6 and sz.y < 1e-6 and sz.z < 1e-6:
            continue
        o["_mcl_bucket"] = bucket
        o["_mcl_role"] = role
        o["_mcl_tag"] = mtag
        kept.append(o)

    # Normalize to exact real McLaren 720S GT3 length (4.664 m; Blender Z-up: nose -Y, left +X, up +Z)
    lo0, hi0 = base.mesh_world_bounds(kept)
    target_len = 4.664
    scale_f = target_len / max(1e-5, hi0.y - lo0.y)
    center_xy = Vector(((lo0.x + hi0.x) * 0.5, (lo0.y + hi0.y) * 0.5, lo0.z))
    norm_m = Matrix.Diagonal((scale_f, scale_f, scale_f, 1.0)) @ Matrix.Translation(-center_xy)
    for o in kept:
        o.matrix_world = norm_m @ o.matrix_world
    bpy.context.view_layer.update()

    # Partition wheels vs body vs steering vs interior
    wheel_groups = {"fl": [], "fr": [], "rl": [], "rr": []}
    body_objs = []
    steer_objs = []
    interior_objs = []

    for o in kept:
        b = o["_mcl_bucket"]
        if b == "wheel":
            _, _, c, _ = cc1._obj_bbox_bl(o)
            q = ("fl" if c.x > 0 else "fr") if c.y < 0 else ("rl" if c.x > 0 else "rr")
            wheel_groups[q].append(o)
        elif b == "body":
            body_objs.append(o)
        elif b == "steer":
            steer_objs.append(o)
        elif b == "steer_split":
            # Split Object_67 into rotating wheel hub (app z < 0.435) vs stationary column (app z >= 0.435)
            sw_p, col_p, _ = cc1._split_islands_predicate(
                o, lambda nf, c, sz, lo, hi: c.z < 0.435
            )
            if sw_p is not None:
                sw_p["_mcl_bucket"] = "steer"
                sw_p["_mcl_role"] = "cockpit"
                sw_p["_mcl_tag"] = "INT_Steer_Carbon"
                steer_objs.append(sw_p)
            if col_p is not None:
                col_p["_mcl_bucket"] = "interior"
                col_p["_mcl_role"] = "cockpit"
                col_p["_mcl_tag"] = "Int_plastic"
                interior_objs.append(col_p)
        elif b == "interior":
            interior_objs.append(o)

    all_active = body_objs + steer_objs + interior_objs + sum(wheel_groups.values(), [])

    # Measure wheel bounds strictly from Tyre + EXT_RIM (not recessed Disc!), using exact vertical tire diameter!
    def wheel_spec(objs_w):
        core = [o for o in objs_w if o["_mcl_tag"] in ("Tyre", "EXT_RIM")]
        wlo, whi = base.mesh_world_bounds(core if core else objs_w)
        ctr = (wlo + whi) * 0.5
        diam = float(whi.z - wlo.z)
        wid = max(0.18, float(whi.x - wlo.x))
        return ctr, diam, wid

    fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
    fr_c, _, _ = wheel_spec(wheel_groups["fr"])
    rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
    rr_c, _, _ = wheel_spec(wheel_groups["rr"])
    assert fl_c.y < -0.5 and fl_c.x > 0.45, f"Orientation check failed: FL={fl_c}"
    assert rl_c.y > 0.5 and rl_c.x > 0.45, f"Orientation check failed: RL={rl_c}"

    # Level gentle suspension rake so BOTH front and rear tire bottoms touch Z=0.0 flush!
    fl_bot = fl_c.z - fl_d * 0.5
    rl_bot = rl_c.z - rl_d * 0.5
    if abs(fl_bot - rl_bot) > 0.002:
        wb = rl_c.y - fl_c.y
        pitch = math.asin(max(-0.08, min(0.08, (fl_bot - rl_bot) / max(1.0, wb))))
        piv = Vector((0.0, rl_c.y, rl_bot))
        R_lvl = Matrix.Translation(piv) @ Matrix.Rotation(pitch, 4, "X") @ Matrix.Translation(-piv)
        for o in all_active:
            o.matrix_world = R_lvl @ o.matrix_world
        bpy.context.view_layer.update()
        fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
        fr_c, _, _ = wheel_spec(wheel_groups["fr"])
        rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
        rr_c, _, _ = wheel_spec(wheel_groups["rr"])
        print(f"  Leveled rake {math.degrees(pitch):+.2f} deg -> fl_bot={fl_c.z-fl_d*0.5:.4f}, rl_bot={rl_c.z-rl_d*0.5:.4f}", flush=True)

    # Seat tire contact patch strictly at Z=0.000
    min_wbot = min(fl_c.z - fl_d * 0.5, rl_c.z - rl_d * 0.5)
    if abs(min_wbot) > 0.0003:
        dz_w = Matrix.Translation((0.0, 0.0, -min_wbot))
        for o in all_active:
            o.matrix_world = dz_w @ o.matrix_world
        bpy.context.view_layer.update()
        fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
        fr_c, _, _ = wheel_spec(wheel_groups["fr"])
        rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
        rr_c, _, _ = wheel_spec(wheel_groups["rr"])

    # Normalize UVs on ALL 9 ACC body atlas meshes (zero Edit Mode -> 100% corner_normals preserved!)
    for o in body_objs:
        if o["_mcl_tag"] in ("body_paint", "body_carbon_rear", "body_carbon_front"):
            _normalize_acc_uvs_in_place(o)

    # Measure exact hood height & side mirror positions in final leveled App coordinates!
    paint_objs = [o for o in body_objs if o["_mcl_tag"] == "body_paint"]
    hood_ys = []
    for o in paint_objs:
        mw = o.matrix_world
        for v in o.data.vertices:
            p = cc1._bl_to_app(mw @ v.co)
            if abs(p.x) < 0.22 and 1.15 < p.z < 1.55 and p.y > 0.55:
                hood_ys.append(p.y)
    hood_y = max(hood_ys) if hood_ys else 0.72
    haube_cfg = {"vor": 1.32, "hoch": round(hood_y + 0.14, 3)}
    print(f"  Measured hood_y={hood_y:.3f}m -> haube={haube_cfg}", flush=True)

    # Measure exact leveled exterior mirror centers for live 24-segment cockpit mirrors!
    mir_objs = [o for o in body_objs if o["_mcl_tag"] == "ext_mirror"]
    mir_L_c = Vector((+0.964, +0.858, +0.507))
    mir_R_c = Vector((-0.964, +0.858, +0.507))
    for o in mir_objs:
        mw = o.matrix_world
        ps = [cc1._bl_to_app(mw @ v.co) for v in o.data.vertices]
        c = Vector((
            0.5 * (min(p.x for p in ps) + max(p.x for p in ps)),
            0.5 * (min(p.y for p in ps) + max(p.y for p in ps)),
            0.5 * (min(p.z for p in ps) + max(p.z for p in ps)),
        ))
        if c.x > 0:
            mir_L_c = c
        else:
            mir_R_c = c
    print(f"  Leveled mirrors: L={tuple(round(v, 4) for v in mir_L_c)} R={tuple(round(v, 4) for v in mir_R_c)}", flush=True)

    # Compute exact steering wheel PCA from leather butterfly grips (INT_Steer_leather)!
    sw_grip_pts = []
    for o in steer_objs:
        if o["_mcl_tag"] == "INT_Steer_leather":
            mw = o.matrix_world
            sw_grip_pts.extend(cc1._bl_to_app(mw @ v.co) for v in o.data.vertices)
    if not sw_grip_pts:
        for o in steer_objs:
            mw = o.matrix_world
            sw_grip_pts.extend(cc1._bl_to_app(mw @ v.co) for v in o.data.vertices)
    sw_pivot, sw_axis, sw_tilt, sw_radius = cc1._pca_wheel_axis_and_radius(sw_grip_pts)
    print(f"  Native Butterfly SW PCA: pivot={sw_pivot} axis={sw_axis} tilt={sw_tilt}deg R={sw_radius}m", flush=True)

    # Clone lightweight exterior-visible cabin BEFORE cockpit decimation (hidden cleanly in cockpitAusblenden!)
    ext_int_clones = []
    for o in interior_objs + steer_objs:
        tag = o["_mcl_tag"]
        if tag in ("Seat", "Dash", "Rollcage", "INT_Steer_leather"):
            dup_me = o.data.copy()
            dup_o = bpy.data.objects.new(f"INT_Ext_{tag}", dup_me)
            bpy.context.collection.objects.link(dup_o)
            dup_o.matrix_world = o.matrix_world.copy()
            dup_o["_mcl_role"] = "anbau"
            dup_o["_mcl_tag"] = "ext_int_" + tag
            ext_int_clones.append(dup_o)

    # ---- GROUP & OPTIMIZE EXTERIOR BODY (100% UNDECIMATED smooth curved karosserie panels!) ----
    # Group exterior body objects by (role, tag) cleanly
    by_ext_grp = {}
    for o in body_objs:
        by_ext_grp.setdefault((o["_mcl_role"], o["_mcl_tag"]), []).append(o)

    # Keep karosserie (all 7 paint objects) joined cleanly as Body_mcl720_Paint — 100% UNDECIMATED!
    # Wait: check total poly count of karosserie! Object_481(46.2k) + 19(10.7k) + 523(10.6k) + 494(1k) + 505(0.5k) + 430(0.3k) + 520(0.04k) = 69.4k.
    # Keep Object_481, 19, 523, 494, 505, 430, 520 at 100% undecimated quality!
    # Only if total auto.bin > 2.28 MB will we ever touch hidden inner jambs — let's check our smart budgets on anbau/wheels first!
    final_body_objs = []
    name_map = {
        "body_paint": "Body_mcl720_Paint",
        "body_carbon_rear": "Body_mcl720_CarbonRear",
        "body_carbon_front": "Body_mcl720_CarbonFront",
        "glas": "Ext_mcl720_Glas",
        "hl_glass": "Ext_mcl720_HeadlightGlass",
        "led_white": "Ext_mcl720_Headlights",
        "led_red": "Ext_mcl720_Taillights",
        "ext_mirror": "Ext_mcl720_MirrorGlass",
        "grid": "Ext_mcl720_Grille",
        "black_frit": "Ext_mcl720_WindshieldFrit",
        "chrome": "Ext_mcl720_LightCupChrome",
        "hl_housing": "Ext_mcl720_HeadlightHousing",
        "exhaust": "Ext_mcl720_Exhaust",
        "caliper": "Ext_mcl720_Calipers",
        "wiper": "Ext_mcl720_Wiper",
        "wing_hw": "Ext_mcl720_WingHardware",
        "mech": "Ext_mcl720_Mechanics",
    }
    dec_map = {
        "body_paint": 1.00,          # 100% UNDECIMATED silky-smooth curved exterior bodywork + factory corner_normals!
        "body_carbon_rear": 0.20,    # 10.3k -> ~2.0k crisp carbon diffuser & rear bumper
        "body_carbon_front": 0.24,   # 5.6k  -> ~1.3k crisp carbon splitter & dive-planes
        "glas": 1.00,                # 1.2k  100% undecimated crystal-clear windshield & side glass
        "hl_glass": 0.30,            # 2.9k  -> ~870p crisp curved headlight lenses
        "led_white": 0.08,           # 11.9k -> ~950p sharp DRL blades & projector LEDs
        "led_red": 0.28,             # 3.6k  -> ~1.0k sharp McLaren rear LED blades & rain light
        "ext_mirror": 1.00,          # 114p
        "grid": 0.42,                # 1.3k  -> ~550p honeycomb grilles
        "black_frit": 1.00,          # 314p
        "chrome": 0.07,              # 5.9k  -> ~410p inner reflector cups
        "hl_housing": 0.06,          # 19.9k -> ~1.1k inner dark headlight buckets
        "exhaust": 0.40,             # 624p  -> ~250p titanium twin exhausts
        "caliper": 0.16,             # 3.0k  -> ~480p 4 brake calipers
        "wiper": 0.14,               # 3.8k  -> ~530p mono GT3 center wiper
        "wing_hw": 0.20,             # 1.2k  -> ~240p swan-neck brackets
        "mech": 0.065,               # 33.5k -> ~2.1k chassis, wing pylons, cowl, suspension arms
    }

    for (role, tag), lst in sorted(by_ext_grp.items()):
        jo = cc1._join_objects(lst, name_map.get(tag, f"Ext_mcl720_{tag}"))
        if jo is None:
            continue
        jo["_mcl_role"] = role
        jo["_mcl_tag"] = tag
        r = dec_map.get(tag, 0.30)
        if tag == "body_paint":
            pass  # NEVER weld or decimate outer painted karosserie — keeps 100% factory me.corner_normals!
        elif tag in ("glas", "ext_mirror", "black_frit"):
            pass
        elif tag == "mech":
            # Never coarse-weld across disconnected suspension/chassis parts (prevents decimation spikes!)
            _weld_and_decimate(jo, r, weld_dist=0.0002, set_smooth=True)
            _prune_underfloor_faces(jo, min_app_y=0.055)
        else:
            wd = 0.0025 if tag in ("led_white", "hl_housing", "chrome") else 0.0006
            _weld_and_decimate(jo, r, weld_dist=wd, set_smooth=(tag not in ("body_carbon_rear", "body_carbon_front")))
            _prune_underfloor_faces(jo, min_app_y=0.055)
        final_body_objs.append(jo)

    # Compact exterior-visible interior (joined into 1 sleek dark cabin object -> hidden in cockpit!)
    ext_int_joined = []
    if ext_int_clones:
        for o in ext_int_clones:
            n = len(o.data.polygons)
            _weld_and_decimate(o, 0.04 if n > 10000 else 0.08, weld_dist=0.0045, set_smooth=True)
        ji = cc1._join_objects(ext_int_clones, "INT_ExtInterior_mcl720")
        ji["_mcl_role"] = "anbau"
        ji["_mcl_tag"] = "ext_int_cabin"
        ext_int_joined.append(ji)
    final_body_objs.extend(ext_int_joined)

    # Shared silky-round GT3 center-lock unit wheel from FL (scaled per axle from physik.reifen!)
    fl_wheel_parts = []
    for o in wheel_groups["fl"]:
        tag = o["_mcl_tag"]
        if tag == "Tyre":
            o.name = "Tire_mcl720_GT3"
            # 100% UNDECIMATED silky-round GT3 slick tire (1,440p)!
        elif tag == "EXT_RIM":
            o.name = "Rim_mcl720_GT3"
            _weld_and_decimate(o, 0.22, weld_dist=0.0004, set_smooth=True)  # ~2.8k crisp 10-spoke GT3 forged wheel + centerlock!
        elif tag == "EXT_Disc":
            o.name = "Wheel_mcl720_Disc"
            _weld_and_decimate(o, 0.30, weld_dist=0.0005, set_smooth=True)  # ~290p drilled steel rotor
        fl_wheel_parts.append(o)

    bpy.context.view_layer.update()

    def ext_tex_for_tag(tag):
        return {
            "body_paint": "tx_body.webp",
            "body_carbon_rear": "tx_body.webp",
            "body_carbon_front": "tx_body.webp",
            "glas": "tx_glas_clear.webp",
            "hl_glass": "tx_scheinwerferglas.webp",
            "led_white": "tx_mcl720_led_white.webp",
            "led_red": "tx_mcl720_led_red.webp",
            "ext_mirror": "tx_mcl720_mirror.webp",
            "grid": "tx_mcl720_grid.webp",
            "black_frit": "tx_mcl720_black.webp",
            "chrome": "tx_mcl720_chrome.webp",
            "hl_housing": "tx_mcl720_housing.webp",
            "exhaust": "tx_mcl720_exhaust.webp",
            "caliper": "tx_mcl720_caliper.webp",
            "wiper": "tx_mcl720_black.webp",
            "wing_hw": "tx_mcl720_black.webp",
            "mech": "tx_mcl720_mech.webp",
            "ext_int_cabin": "tx_int_carbon.webp",
            "Tyre": "tx_mcl720_tire.webp",
            "EXT_RIM": "tx_mcl720_rim.webp",
            "EXT_Disc": "tx_mcl720_disc.webp",
        }.get(tag, "tx_mcl720_mech.webp")

    # Compute exact vehicle bounds & physics dimensions
    all_render_objs = final_body_objs + sum(wheel_groups.values(), [])
    lo, hi = base.mesh_world_bounds(all_render_objs)
    paint_main = next(o for o in final_body_objs if o["_mcl_tag"] == "body_paint")
    _, khi = base.mesh_world_bounds([paint_main])

    # Extract triangles for auto.bin & auto_perf.bin (with Blender 5.3 corner_normals preserved!)
    full_parts = []
    perf_parts = []
    body_tris_tot = sum(len(o.data.polygons) for o in final_body_objs)
    wheel_tris_tot = sum(len(o.data.polygons) for o in fl_wheel_parts)
    target_perf_body = max(14000, 24000 - min(wheel_tris_tot, 6000))
    perf_ratio = min(0.42, max(0.18, float(target_perf_body) / max(1.0, body_tris_tot)))

    def append_part(o, grp, role, tex_fn, xform_extra=None):
        E, I = cc1._extract_mesh_triangles_app(o, xform_extra=xform_extra)
        if E is None or len(I) < 3:
            return
        info = {"name": o.name[:48], "rolle": role, "gruppe": grp, "tex": tex_fn}
        full_parts.append((info, E, I))
        if role in ("glas", "scheinwerferglas", "scheinwerfer", "ruecklicht") or len(o.data.polygons) < 400:
            perf_parts.append((info, E, I))
        else:
            r_use = 0.55 if grp == "rad" else (0.28 if o["_mcl_tag"] == "body_paint" else perf_ratio)
            dec = base._decimate_copy(o, r_use)
            if grp == "auto":
                _prune_underfloor_faces(dec, min_app_y=0.055)
            Ed, Id = cc1._extract_mesh_triangles_app(dec, xform_extra=xform_extra)
            bpy.data.objects.remove(dec, do_unlink=True)
            if Ed is not None and len(Id) >= 3:
                perf_parts.append((info, Ed, Id))
            else:
                perf_parts.append((info, E, I))

    for o in final_body_objs:
        append_part(o, "auto", o["_mcl_role"], ext_tex_for_tag(o["_mcl_tag"]))

    ux = Matrix.Diagonal((1.0 / fl_w, 1.0 / fl_d, 1.0 / fl_d, 1.0)) @ Matrix.Translation(-fl_c)
    for o in fl_wheel_parts:
        append_part(o, "rad", "rad", ext_tex_for_tag(o["_mcl_tag"]), xform_extra=ux)

    # Check if auto.bin exceeds 2.28 MB — if so, gently optimize ONLY dense inner paint panels (keeping outer skin crisp!)
    est_bytes = sum(len(E) * 32 + len(I) * 2 for _, E, I in full_parts)
    print(f"  Estimated auto.bin raw bytes: {est_bytes/1e6:.2f} MB", flush=True)
    if est_bytes > 2_250_000:
        # Gently trim only hidden/innermost tiny islands of paint_main (< 18 faces) or very light 0.86 collapse if needed
        excess = est_bytes - 2_180_000
        # Rebuild paint_main part cleanly with gentle ratio so exterior silhouette & curves remain studio-smooth!
        p_idx = next(i for i, (inf, _, _) in enumerate(full_parts) if inf["name"] == "Body_mcl720_Paint")
        p_bytes = len(full_parts[p_idx][1]) * 32 + len(full_parts[p_idx][2]) * 2
        keep_r = max(0.68, min(0.92, (p_bytes - excess) / max(1.0, p_bytes)))
        print(f"  [BUDGET] Optimizing dense paint_main with ratio={keep_r:.2f} to guarantee <= 2.25 MB", flush=True)
        dec_p = base._decimate_copy(paint_main, keep_r)
        Ep, Ip = cc1._extract_mesh_triangles_app(dec_p)
        bpy.data.objects.remove(dec_p, do_unlink=True)
        full_parts[p_idx] = (full_parts[p_idx][0], Ep, Ip)

    v_achse = -fl_c.y
    h_achse = -rl_c.y
    laenge = float(hi.y - lo.y)
    breite = float(hi.x - lo.x)
    hoehe = float(khi.z - max(0.0, lo.z))
    radstand = float(v_achse - h_achse)
    spur_v = float(abs(fl_c.x) + abs(fr_c.x))
    spur_h = float(abs(rl_c.x) + abs(rr_c.x))

    # Measure lights dynamically from front/rear light meshes
    fallback_lights = {
        "front": [[0.71, 0.54, 1.94, 0.13], [-0.71, 0.54, 1.94, 0.13]],
        "rueck": [[0.66, 0.69, -2.05, 0.12], [-0.66, 0.69, -2.05, 0.12]],
        "brems": [[0.62, 0.69, -2.05, 0.14], [-0.62, 0.69, -2.05, 0.14]],
    }
    for o in final_body_objs:
        o["_cc_role"] = o["_mcl_role"]
    lichter = cc1._measure_lights(final_body_objs, fl_c, rl_c, hi, fallback_lights)

    phys = {
        "masse": 1280.0,
        "gefedert": 1180.0,
        "schwerpunktHoehe": 0.255,
        "a": 1.46,
        "b": 1.21,
        "massenVerteilung": 0.70,
        "lenkGrad": 40.0,
        "bremsVorn": 0.55,
        "cw": 0.44,
        "cx": 0.44,
        "stirnflaeche": 1.94,
        "abtrieb": 0.92,
        "auftriebVorn": 0.44,
        "auftriebHinten": 0.58,
        "fluegelVorn": 0.30,
        "fluegelHinten": 0.62,
        "leistungKw": 405.0,
        "antrieb": "rwd",
        "leerlauf": 1400.0,
        "begrenzer": 8100.0,
        "feder": {
            "vorn": {"k": 280000, "druck": 17800, "zug": 26800, "weg": 0.058, "stab": 118000},
            "hinten": {"k": 300000, "druck": 18800, "zug": 28200, "weg": 0.058, "stab": 92000},
        },
        "radstand": round(radstand, 4),
        "vorderachse": round(v_achse, 4),
        "hinterachse": round(h_achse, 4),
        "laenge": round(laenge, 4),
        "breite": round(breite, 4),
        "hoehe": round(hoehe, 4),
        "reifen": {
            "vorn": {
                "radius": round(fl_d * 0.5, 4),
                "breite": round(fl_w, 4),
                "spur": round(spur_v, 4),
                "bodenfreiheit": 0.0,
                "mu": 1.38,
            },
            "hinten": {
                "radius": round(rl_d * 0.5, 4),
                "breite": round(rl_w, 4),
                "spur": round(spur_h, 4),
                "bodenfreiheit": 0.0,
                "mu": 1.38,
            },
        },
    }

    steckbrief = {
        "charakter": {
            "de": "Ultraleichter Carbon-Monocoque-GT3 aus Woking mit bissigem 4,0-Liter-Biturbo-V8, messerscharfer Aerodynamik, Schwanenhals-Heckflügel und enormem Kurvengrip.",
            "en": "Ultralight carbon-monocoque GT3 racer from Woking with a punchy 4.0-litre twin-turbo V8, razor-sharp aero, swan-neck rear wing and relentless cornering grip.",
            "es": "GT3 ultraligero de monocasco de carbono de Woking con motor V8 biturbo de 4,0 litros, aerodinámica afilada, alerón de cuello de cisne y agarre implacable.",
        },
        "motor": {
            "de": "4,0 l V8 Biturbo BoP (550 PS / 405 kW)",
            "en": "4.0 L Twin-Turbo V8 BoP (550 hp / 405 kW)",
            "es": "4,0 L V8 Biturbo BoP (550 CV / 405 kW)",
        },
        "daten": {"hubraum": 4.0, "ps": 550},
    }

    base._make_shadow_png(OUT_DIR, breite, laenge)
    meta_base = {
        "name": "Woking 720 GT3",
        "kennung": CID,
        "quelle": "Sketchfab: 2020 McLaren 720S GT3 by Dave Love SketchFab (c368cc22dcb8480e9e942e57fb63c635)",
        "lizenz": "CC BY 4.0 (siehe LIZENZ.txt)",
        "koordinaten": "m; +x links, +y oben, +z vorn",
        "schatten": "shadow.png",
        "glas": {"alpha": 0.22, "tint": [0.76, 0.84, 0.90], "glanz": 0.95},
        "lichter": lichter,
        "haube": haube_cfg,
        "physik": phys,
        "steckbrief": steckbrief,
        "livree": {"paint": "tx_body.webp", "list": LIVERY_SPECS},
    }

    nv, nt, np_cnt = base._write_bin_and_json(OUT_DIR, "auto.bin", "auto.json", full_parts, meta_base, is_perf=False)
    pv, pt, pp_cnt = base._write_bin_and_json(OUT_DIR, "auto_perf.bin", "auto_perf.json", perf_parts, meta_base, is_perf=True)
    perf_bytes = cc1._pack_perf_k16(OUT_DIR)
    auto_bytes = os.path.getsize(os.path.join(OUT_DIR, "auto.bin"))

    # ---- BUILD NATIVE 6-DOF VR COCKPIT (cockpit.bin k16 <= 900 KB + cockpit.json) ----
    # Smart budget optimization for ultra-dense native ACC interior (keeping steering wheel, dash & display super crisp!)
    int_dec_map = {
        "Dash": 0.45,
        "INT_Carbon": 0.20,
        "Rollcage": 0.13,
        "Seat": 0.22,
        "seat_back": 0.28,
        "BELT_Schroth": 0.35,
        "belt_plastic": 0.25,
        "belt_chrome": 0.25,
        "INT_Electronics": 0.07,
        "INT_DECALS": 0.16,
        "Int_Decals_Emissive": 0.18,
        "INT_LED": 1.00,
        "INT_Emissive": 1.00,
        "INT_PROTEZIONI": 0.35,
        "int_rubber": 0.16,
        "Int_plastic": 0.22,
        "INT_Occlusion_Inst": 0.16,
        "Int_windshield_edge": 0.38,
        "INT_Glass": 1.00,
        "Material_25": 1.00,
        "racelogic": 1.00,
        "DOOR_SUPPORTS": 0.22,
        "DOOR_SUPPORTS_0": 0.22,
    }
    sw_dec_map = {
        "INT_Steer_Carbon": 0.42,
        "INT_Steer_leather": 0.36,
        "INT_Steer_plastic": 0.30,
        "INT_Steer_decals": 1.00,
        "Int_Decals_Emissive": 1.00,
        "INT_Steer": 0.50,
        "INT_DECALS": 1.00,
    }

    for o in interior_objs:
        r = int_dec_map.get(o["_mcl_tag"], 0.25)
        if r < 0.99 and len(o.data.polygons) > 150:
            _weld_and_decimate(o, r, weld_dist=0.0005, set_smooth=True)
    for o in steer_objs:
        r = sw_dec_map.get(o["_mcl_tag"], 0.45)
        if r < 0.99 and len(o.data.polygons) > 150:
            _weld_and_decimate(o, r, weld_dist=0.0003, set_smooth=True)

    def cockpit_tex_for_obj(mat, role, obj_name=""):
        # Map via custom property stored on object or material name
        mn = mat.name if mat else ""
        return {
            "Dash": "tx_int_alcantara.webp",
            "INT_Carbon": "tx_int_carbon.webp",
            "seat_back": "tx_int_carbon.webp",
            "Rollcage": "tx_int_rollcage.webp",
            "Seat": "tx_int_seat.webp",
            "BELT_Schroth": "tx_int_belt.webp",
            "belt_plastic": "tx_int_plastic.webp",
            "belt_chrome": "tx_int_metal.webp",
            "INT_Electronics": "tx_int_elec.webp",
            "INT_DECALS": "tx_int_decals.webp",
            "INT_Steer_decals": "tx_int_decals.webp",
            "Int_Decals_Emissive": "tx_int_decals_em.webp",
            "INT_LED": "tx_int_led.webp",
            "INT_Emissive": "tx_int_led.webp",
            "INT_PROTEZIONI": "tx_int_foam.webp",
            "int_rubber": "tx_int_plastic.webp",
            "Int_plastic": "tx_int_plastic.webp",
            "INT_Occlusion_Inst": "tx_int_plastic.webp",
            "Int_windshield_edge": "tx_mcl720_black.webp",
            "INT_Glass": "tx_int_plastic.webp",
            "Material_25": "tx_int_display.webp",
            "racelogic": "tx_int_display.webp",
            "DOOR_SUPPORTS": "tx_int_metal.webp",
            "DOOR_SUPPORTS_0": "tx_int_metal.webp",
            "INT_Steer_Carbon": "tx_steer_carbon.webp",
            "INT_Steer": "tx_steer_carbon.webp",
            "INT_Steer_leather": "tx_steer_suede.webp",
            "INT_Steer_plastic": "tx_steer_plastic.webp",
        }.get(mn, "tx_int_carbon.webp")

    # Driver eye squarely behind butterfly wheel, comfortably above dash (0.81) & below roof header (1.03)
    vr_eye = [round(sw_pivot[0], 4), 0.905, -0.045]
    ck_cfg = {
        "vr_eye": vr_eye,
        "cockpit_fov": 68,
        "cockpit_neig": 3.4,
        "sw_faktor": 2.4,
        "mirrors": {
            "L": (
                float(mir_L_c.x), float(mir_L_c.y), float(mir_L_c.z - 0.008),
                0.064, 0.040, 18.0, 2.6, 0.0,
                [round(float(mir_L_c.x + 0.08), 3), round(float(mir_L_c.y), 3), round(float(mir_L_c.z - 0.04), 3)],
            ),
            "R": (
                float(mir_R_c.x), float(mir_R_c.y), float(mir_R_c.z - 0.008),
                0.064, 0.040, -18.0, 2.6, 0.0,
                [round(float(mir_R_c.x - 0.08), 3), round(float(mir_R_c.y), 3), round(float(mir_R_c.z - 0.04), 3)],
            ),
            "M": (
                0.000, 0.985, 0.525,
                0.072, 0.021, -5.0, 2.4, 0.0,
                [0.0, 1.08, -2.28],
            ),
        },
    }
    hide_names = ["INT_ExtInterior_mcl720", "Ext_mcl720_MirrorGlass"]
    c_tris, w_tris, ck_bytes = cc1._build_native_cockpit(
        CID, ck_cfg, OUT_DIR, interior_objs, steer_objs,
        sw_pivot, sw_axis, sw_tilt, sw_radius,
        cockpit_tex_for_obj, hide_names,
    )

    # Write LIZENZ.txt with full CC BY 4.0 attribution
    with open(os.path.join(OUT_DIR, "LIZENZ.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write(
            "Woking 720 GT3 (mcl720gt3)\n"
            "Original-Modell: 2020 McLaren 720S GT3\n"
            "Autor: Dave Love SketchFab (https://sketchfab.com/davelove)\n"
            "Sketchfab-URL: https://sketchfab.com/3d-models/2020-mclaren-720s-gt3-c368cc22dcb8480e9e942e57fb63c635\n"
            "Lizenz: CC Attribution 4.0 International (CC BY 4.0)\n"
            "Bearbeitung: Markenfrei entbrandet, normalisiert auf OmegaSim-Koordinaten (+X links, +Y oben, +Z vorn),\n"
            "  Radeinheiten, 4 markenfreie 3D-Lackierungen (#2, #112, #95, #4) & natives 6-DOF-GT3-Cockpit\n"
            "  extrahiert mit tools/import_mcl720gt3.py.\n"
        )

    # Verify ZERO legacy rolle='licht' and strict file budgets!
    aj = json.load(open(os.path.join(OUT_DIR, "auto.json"), encoding="utf-8"))
    roles_used = sorted({t.get("rolle") for t in aj["teile"]})
    assert "licht" not in roles_used, f"Legacy rolle='licht' found: {roles_used}"
    print(
        f"  EXPORT SUMMARY {CID}: auto.bin={auto_bytes/1e6:.2f} MB ({nv}v/{nt}t/{np_cnt}p) | "
        f"auto_perf.bin={perf_bytes/1e3:.1f} KB ({pv}v/{pt}t) | "
        f"cockpit.bin={ck_bytes/1e3:.1f} KB ({c_tris}t+{w_tris}t) | "
        f"L={laenge:.3f}m W={breite:.3f}m H={hoehe:.3f}m WB={radstand:.3f}m | roles={roles_used}",
        flush=True,
    )
    top_p = sorted(full_parts, key=lambda x: -(len(x[1]) * 32 + len(x[2]) * 2))[:8]
    print("  TOP PARTS: " + ", ".join(f"{p[0]['name']}({len(p[1])}v/{len(p[2])//3}t)" for p in top_p), flush=True)
    assert auto_bytes <= 2_300_000, f"auto.bin {auto_bytes/1e6:.2f} MB exceeds 2.30 MB!"
    assert perf_bytes <= 900_000, f"auto_perf.bin {perf_bytes/1e3:.1f} KB exceeds 900 KB!"
    assert ck_bytes <= 900_000, f"cockpit.bin {ck_bytes/1e3:.1f} KB exceeds 900 KB!"


# ---------------------------------------------------------------------------
# 3D-SPACE 2048x2048 MASTER LIVERY PAINTER (ZERO UV STRETCHING, 100% TRADEMARK-FREE!)
# ---------------------------------------------------------------------------

def _smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _paint_sheen(base_rgb, hi_rgb, dk_rgb, ny, n_pts, seed=42, flake=1.0):
    rng = np.random.default_rng(seed)
    fl = rng.normal(0.0, flake, (n_pts, 1)).astype(np.float32)
    cr = np.clip(ny, -0.45, 1.0)[:, None]
    th = np.clip(cr, 0.0, 1.0)
    tl = np.clip(-cr * 1.25, 0.0, 1.0)
    c = np.broadcast_to(np.asarray(base_rgb, dtype=np.float32), (n_pts, 3)).copy() + fl
    c = c * (1.0 - th * 0.18) + np.asarray(hi_rgb, dtype=np.float32) * (th * 0.18)
    c = c * (1.0 - tl * 0.24) + np.asarray(dk_rgb, dtype=np.float32) * (tl * 0.24)
    return c


def _plate_num_box(num_str, top_txt=None, bot_txt=None, bot_bg=None, w=420, h=380,
                   bg=(248, 250, 252, 255), fg=(16, 18, 22, 255), border=(18, 20, 24, 255),
                   skew=0.0, accent_dot=None):
    """Crisp 2x-supersampled motorsport number plate (100% trademark-free)."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    pad = int(10 * SS)
    d.rounded_rectangle([pad, pad, W - pad, H - pad], radius=int(14 * SS), fill=bg, outline=border, width=int(6 * SS))
    y_num0, y_num1 = pad + int(12 * SS), H - pad - int(12 * SS)
    if top_txt:
        th = int(H * 0.19)
        d.rectangle([pad + int(6 * SS), pad + int(6 * SS), W - pad - int(6 * SS), pad + th], fill=(20, 22, 28, 255))
        livutil._text_centered(d, (pad, pad + int(4 * SS), W - pad, pad + th), top_txt, livutil._font(int(34 * SS), "bold"), (246, 248, 252, 255))
        y_num0 = pad + th + int(4 * SS)
    if bot_txt and bot_bg:
        bh = int(H * 0.21)
        d.rectangle([pad + int(6 * SS), H - pad - bh, W - pad - int(6 * SS), H - pad - int(6 * SS)], fill=bot_bg)
        livutil._text_centered(d, (pad, H - pad - bh, W - pad, H - pad - int(4 * SS)), bot_txt, livutil._font(int(38 * SS), "bold"), (250, 252, 255, 255))
        y_num1 = H - pad - bh - int(4 * SS)
    n_sz = int((y_num1 - y_num0) * (0.78 if len(num_str) <= 2 else 0.62))
    livutil._text_centered(d, (pad, y_num0 - int(8 * SS), W - pad, y_num1), num_str, livutil._font(n_sz, "italic" if len(num_str) <= 2 else "narrow"), fg)
    if accent_dot:
        rx = W - pad - int(58 * SS)
        ry = y_num0 + int(42 * SS)
        rr = int(20 * SS)
        d.ellipse([rx - rr, ry - rr, rx + rr, ry + rr], fill=accent_dot)
    if abs(skew) > 1e-3:
        im = im.transform((W, H), Image.AFFINE, (1.0, skew, -skew * H * 0.5, 0.0, 1.0, 0.0), resample=Image.BICUBIC)
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_gamer2_monogram(w=440, h=440, fg=(244, 246, 248, 255), bg=(0, 0, 0, 0)):
    """Bold geometric motorsport monogram 'OM / G2' inspired by photo 1's square roof/hood block (100% original!)."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), bg)
    d = ImageDraw.Draw(im)
    p = int(24 * SS)
    bw = int(14 * SS)
    # Outer geometric frame split into 4 bold cells (OM / G2)
    d.rectangle([p, p, W - p, H - p], outline=fg, width=bw)
    mx, my = W // 2, H // 2
    d.line([(mx, p), (mx, H - p)], fill=fg, width=bw)
    d.line([(p, my), (W - p, my)], fill=fg, width=bw)
    f = livutil._font(int(128 * SS), "narrow")
    livutil._text_centered(d, (p, p, mx, my), "O", f, fg)
    livutil._text_centered(d, (mx, p, W - p, my), "M", f, fg)
    livutil._text_centered(d, (p, my, mx, H - p), "G", f, fg)
    livutil._text_centered(d, (mx, my, W - p, H - p), "2", f, fg)
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_gamer2_door_art(w=660, h=390):
    """Crisp monochrome comic-line GT3 racing graphic + bold slanted #2 plate (homage to photo 10/11, 100% original!)."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    ink = (16, 18, 22, 255)
    # Dynamic motorsport speed-lines & stylized driver/cockpit vector ink sketch
    for y0, y1, lw in ((42, 68, 5), (86, 122, 4), (144, 188, 6), (222, 256, 4), (276, 304, 5)):
        d.line([(int(32 * SS), int(y0 * SS)), (int(565 * SS), int(y1 * SS))], fill=(22, 24, 30, 190), width=int(lw * SS))
    # Stylized geometric helmet + cockpit outline
    d.arc([int(78 * SS), int(20 * SS), int(272 * SS), int(214 * SS)], 195, 355, fill=ink, width=int(10 * SS))
    d.polygon([
        (int(98 * SS), int(124 * SS)), (int(232 * SS), int(70 * SS)),
        (int(266 * SS), int(146 * SS)), (int(142 * SS), int(214 * SS)),
    ], outline=ink, width=int(8 * SS))
    d.polygon([
        (int(156 * SS), int(84 * SS)), (int(242 * SS), int(60 * SS)),
        (int(256 * SS), int(102 * SS)), (int(168 * SS), int(126 * SS)),
    ], fill=(24, 28, 34, 225), outline=ink, width=int(5 * SS))
    d.line([(int(142 * SS), int(214 * SS)), (int(302 * SS), int(288 * SS))], fill=ink, width=int(9 * SS))
    d.line([(int(236 * SS), int(152 * SS)), (int(356 * SS), int(196 * SS))], fill=ink, width=int(7 * SS))
    d.line([(int(66 * SS), int(256 * SS)), (int(254 * SS), int(332 * SS))], fill=ink, width=int(7 * SS))
    # Large bold tilted white #2 number plate (exact photo 10/11 presence!)
    px0, py0, px1, py1 = int(288 * SS), int(100 * SS), int(582 * SS), int(355 * SS)
    d.polygon([
        (px0 + int(24 * SS), py0), (px1 + int(24 * SS), py0 + int(10 * SS)),
        (px1 - int(20 * SS), py1), (px0 - int(20 * SS), py1 - int(10 * SS)),
    ], fill=(248, 250, 252, 252), outline=ink, width=int(8 * SS))
    livutil._text_centered(d, (px0, py0 - int(2 * SS), px1, py1 - int(38 * SS)), "2", livutil._font(int(196 * SS), "italic"), ink)
    livutil._text_centered(d, (px0, py1 - int(50 * SS), px1, py1 - int(8 * SS)), "GT-CUP", livutil._font(int(26 * SS), "bold"), (42, 48, 56, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_outlined_num(num_str, w=480, h=300, fg=(250, 252, 255, 255), stroke=(18, 20, 24, 255), kind="italic", size=215):
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f = livutil._font(int(size * SS), kind)
    livutil._text_centered(d, (0, 0, W, H), num_str, f, fg, stroke_width=int(10 * SS), stroke_fill=stroke)
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_lmgt3_tag(w=190, h=220):
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    p = int(10 * SS)
    d.rounded_rectangle([p, p, W - p, H - p], radius=int(14 * SS), fill=(250, 252, 255, 255), outline=(22, 24, 28, 255), width=int(5 * SS))
    f1 = livutil._font(int(64 * SS), "bold")
    f2 = livutil._font(int(66 * SS), "bold")
    livutil._text_centered(d, (p, p + int(10 * SS), W - p, H // 2), "LM", f1, (242, 110, 10, 255))
    livutil._text_centered(d, (p, H // 2 - int(8 * SS), W - p, H - p - int(8 * SS)), "GT", f2, (242, 110, 10, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _wireframe_2d_surface_web(x, y, z, nx, ny, seed=112):
    """Generates a 100% CONTINUOUS, unbroken 2D surface-projected triangulated polygon wireframe network
    on BOTH curved side panels (z, y) AND curved top/hood/fender panels (|x|, z) — matching photos 3, 4, 8, 9!
    Returns (min_dist_meters, per_facet_luminance_shift).
    """
    rng = np.random.default_rng(seed)
    ax = np.abs(x)
    N = len(x)
    min_d = np.full(N, 99.0, dtype=np.float32)
    cell_lum = np.zeros(N, dtype=np.float32)

    def _eval_2d_tri_mesh(u_arr, v_arr, mask, u_lin, v_lin, jitter_u, jitter_v, r_max):
        if not np.any(mask):
            return
        nu, nv = len(u_lin), len(v_lin)
        # Jittered regular grid -> guaranteed crisp non-overlapping Delaunay-like triangulated web!
        grid = np.zeros((nu, nv, 2), dtype=np.float32)
        for iu, u0 in enumerate(u_lin):
            for iv, v0 in enumerate(v_lin):
                grid[iu, iv, 0] = u0 + rng.uniform(-jitter_u, jitter_u)
                grid[iu, iv, 1] = v0 + rng.uniform(-jitter_v, jitter_v)
        pts = grid.reshape(-1, 2)
        edges = []
        for iu in range(nu):
            for iv in range(nv):
                i0 = iu * nv + iv
                if iu + 1 < nu:
                    edges.append((i0, (iu + 1) * nv + iv))
                if iv + 1 < nv:
                    edges.append((i0, iu * nv + (iv + 1)))
                if iu + 1 < nu and iv + 1 < nv:
                    # Alternate diagonals randomly for organic geometric spiderweb look!
                    if rng.random() > 0.45:
                        edges.append((i0, (iu + 1) * nv + (iv + 1)))
                    else:
                        edges.append(((iu + 1) * nv + iv, iu * nv + (iv + 1)))

        idx_m = np.flatnonzero(mask)
        U = u_arr[idx_m].astype(np.float32)
        V = v_arr[idx_m].astype(np.float32)
        md = np.full(len(idx_m), 99.0, dtype=np.float32)

        for ia, ib in edges:
            a = pts[ia]
            b = pts[ib]
            lo_u, hi_u = min(a[0], b[0]) - r_max, max(a[0], b[0]) + r_max
            lo_v, hi_v = min(a[1], b[1]) - r_max, max(a[1], b[1]) + r_max
            cnd = (U >= lo_u) & (U <= hi_u) & (V >= lo_v) & (V <= hi_v)
            if not np.any(cnd):
                continue
            ic = np.flatnonzero(cnd)
            du = float(b[0] - a[0])
            dv = float(b[1] - a[1])
            l2 = du * du + dv * dv + 1e-8
            t = np.clip(((U[ic] - a[0]) * du + (V[ic] - a[1]) * dv) / l2, 0.0, 1.0)
            px = a[0] + t * du
            py = a[1] + t * dv
            d = np.hypot(U[ic] - px, V[ic] - py)
            md[ic] = np.minimum(md[ic], d)

        # Voronoi facet luminance tint for realistic metallic faceted gold wrap glint!
        cd2 = np.full(len(idx_m), 99.0, dtype=np.float32)
        cl = np.zeros(len(idx_m), dtype=np.float32)
        pvals = rng.uniform(-0.11, 0.12, size=len(pts)).astype(np.float32)
        for ip in range(len(pts)):
            pu, pv = float(pts[ip, 0]), float(pts[ip, 1])
            cnd = (np.abs(U - pu) < 0.65) & (np.abs(V - pv) < 0.65)
            if not np.any(cnd):
                continue
            ic = np.flatnonzero(cnd)
            d2 = (U[ic] - pu) ** 2 + (V[ic] - pv) ** 2
            upd = d2 < cd2[ic]
            if np.any(upd):
                iu_ = ic[upd]
                cd2[iu_] = d2[upd]
                cl[iu_] = pvals[ip]

        min_d[idx_m] = np.minimum(min_d[idx_m], md)
        cell_lum[idx_m] = cl

    # 1. Side-facing curved fenders, doors, bargeboards & rear quarters -> 2D (z, y) projection!
    side_m = np.abs(nx) >= 0.30
    _eval_2d_tri_mesh(
        z, y, side_m,
        np.linspace(-2.25, 2.30, 17), np.linspace(0.10, 1.05, 6),
        jitter_u=0.09, jitter_v=0.06, r_max=0.016,
    )
    # 2. Top-facing hood, front fender crowns, headlight arches & roof -> 2D (|x|, z) projection!
    top_m = (ny > 0.35) & (~side_m)
    _eval_2d_tri_mesh(
        ax, z, top_m,
        np.linspace(-0.05, 1.05, 6), np.linspace(-2.20, 2.30, 17),
        jitter_u=0.06, jitter_v=0.09, r_max=0.016,
    )
    return min_d, cell_lum


def paint_all_4_liveries(work_dir, tex_size=2048, update_json=True):
    cache_p = os.path.join(work_dir, f"uv_3d_cache_{tex_size}.npz")
    meta = json.load(open(os.path.join(OUT_DIR, "auto.json"), encoding="utf-8"))
    auto_mtime = os.path.getmtime(os.path.join(OUT_DIR, "auto.bin"))

    if os.path.isfile(cache_p) and os.path.getmtime(cache_p) >= auto_mtime:
        print(f"  [LIVERY] Loading cached {tex_size}x{tex_size} 3D raster maps...", flush=True)
        d_c = np.load(cache_p)
        pos_map = d_c["pos_map"]
        nrm_map = d_c["nrm_map"]
        part_map = d_c["part_map"]
        name_to_id = json.loads(str(d_c["name_to_id"]))
    else:
        print(f"  [LIVERY] Raster-baking {tex_size}x{tex_size} 3D car-local coords from auto.bin...", flush=True)
        pos_map, nrm_map, part_map, name_to_id = livutil._raster_bake_car(OUT_DIR, "tx_body.webp", size=tex_size)
        np.savez_compressed(cache_p, pos_map=pos_map, nrm_map=nrm_map, part_map=part_map, name_to_id=json.dumps(name_to_id))

    valid = part_map > 0
    vy, vx = np.nonzero(valid)
    P = pos_map[vy, vx]
    N = nrm_map[vy, vx]
    pid = part_map[vy, vx]
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    nx, ny, nz = N[:, 0], N[:, 1], N[:, 2]
    ax = np.abs(x)
    n_pts = len(x)

    id_paint = name_to_id.get("Body_mcl720_Paint", -1)
    id_rear_c = name_to_id.get("Body_mcl720_CarbonRear", -1)
    id_front_c = name_to_id.get("Body_mcl720_CarbonFront", -1)

    is_paint = pid == id_paint
    is_rear_c = pid == id_rear_c
    is_front_c = pid == id_front_c

    # Shared geometric region masks in OmegaSim (+X left, +Y up, +Z front):
    is_wing_all = (z < -1.91) & (y > 0.90)
    is_wing_endplate = is_wing_all & (ax >= 0.875)
    is_wing_blade = is_wing_all & (ax < 0.875)
    # Full mirror shells + mirror stalks!
    is_mirror = (ax > 0.68) & (y > 0.77) & (z > 0.44) & (z < 0.72)
    # Front bumper dive-planes/canards & horizontal lower splitter ONLY (vertical bumper cheeks paint with body!)
    is_canard = is_front_c & (ax > 0.74) & (y > 0.28) & (y < 0.54) & (z > 1.56) & (z < 2.02)
    is_splitter_only = is_front_c & ((y < 0.19) | (ax < 0.54))
    is_front_cheek_paint = is_front_c & (~is_canard) & (~is_splitter_only)
    is_paint_ext = is_paint | is_front_cheek_paint
    is_side_skirt = (y < 0.19) & (z > -1.15) & (z < 1.05) & (ax > 0.76)

    # Deep satin obsidian & anthracite carbon weaves
    carb_dark = livutil._carbon_weave(x, z, base=(12.0, 14.0, 17.0), amp=3.0)
    carb_satin = livutil._carbon_weave(x, z, base=(17.0, 19.0, 23.0), amp=3.4)

    # Precompute 100% continuous 2D surface-projected polygon wireframe web for Gold #112!
    print("  [LIVERY] Computing 2D surface-projected polygon wireframe web for Gold #112...", flush=True)
    wf_dist, wf_cell = _wireframe_2d_surface_web(x, y, z, nx, ny, seed=112)

    def _finalize_and_save(c_pts, fname, bg_rgb=(20, 22, 26), copy_to_default=False):
        canvas = np.zeros((tex_size, tex_size, 3), dtype=np.float32)
        canvas[:, :] = np.asarray(bg_rgb, dtype=np.float32)
        canvas[vy, vx] = np.clip(c_pts, 0.0, 255.0)
        canvas = livutil._dilate_gutter(canvas, valid, iters=12)
        im = Image.fromarray(np.clip(np.round(canvas), 0, 255).astype(np.uint8), "RGB")
        out_p = os.path.join(OUT_DIR, fname)
        nb, q = _save_webp_capped(im, out_p, max_bytes=345000, qualities=(88, 84, 80, 76, 72))
        print(f"  [LIVERY OK] {fname} ({nb/1024:.1f} KB @ q{q}, {tex_size}x{tex_size})", flush=True)
        if copy_to_default:
            shutil.copy2(out_p, os.path.join(OUT_DIR, "tx_body.webp"))
            print(f"  [LIVERY DEFAULT] copied {fname} -> tx_body.webp", flush=True)

    # =========================================================================
    # LIVERY 1: gamer2 — Weiß / Neongelb #2 (Photos 0, 1, 2, 10, 11)
    # =========================================================================
    print("  [LIVERY 1/4] Painting gamer2 (Weiß / Neongelb #2)...", flush=True)
    c1 = _paint_sheen((244, 246, 249), (255, 255, 255), (206, 212, 220), ny, n_pts, seed=2, flake=0.8)
    col_blk = np.array([12.0, 14.0, 17.0], dtype=np.float32)
    # Electric saturated chartreuse neon-lime (ZERO blue washout under AgX!)
    col_lime = np.array([198.0, 238.0, 0.0], dtype=np.float32)
    col_wht = np.array([246.0, 248.0, 252.0], dtype=np.float32)

    # Carbon base strictly on front splitter, canards, lower skirts, rear carbon diffuser
    c1[is_splitter_only | is_canard] = carb_dark[is_splitter_only | is_canard]
    c1[is_rear_c] = carb_dark[is_rear_c]
    c1[is_side_skirt] = carb_dark[is_side_skirt]

    # 1a. Gloss Black central roof & tapering rear engine cover spine + crisp neon-lime border!
    roof_w = np.where(
        z > -0.35,
        0.58 + 0.04 * np.clip((z + 0.35) / 0.85, 0.0, 1.0),
        0.58 - 0.30 * np.clip((-0.35 - z) / 1.45, 0.0, 1.0),
    )
    in_roof_zone = is_paint & (z > -1.85) & (z < 0.65) & (y > 0.72) & (~is_mirror)
    roof_blk = in_roof_zone & (ax < roof_w)
    roof_wht_strip = in_roof_zone & (ax >= roof_w) & (ax < roof_w + 0.030)
    roof_lime_strip = in_roof_zone & (ax >= roof_w + 0.030) & (ax < roof_w + 0.072)
    c1[roof_blk] = col_blk
    c1[roof_wht_strip] = col_wht
    c1[roof_lime_strip] = col_lime

    # Black recessed center hood duct well
    hood_well = is_paint & (ax < 0.28) & (z > 1.24) & (z < 1.66) & (y < 0.67)
    c1[hood_well] = col_blk

    # 1b. Sweeping Black + Electric Neon-Lime Front Fender Blades & Headlight Eye-Socket Wrap (Photos 1, 10, 11)
    arch_x = 0.24 + 0.44 * np.sin(np.clip((2.24 - z) / 1.40, 0.0, 1.0) * math.pi * 0.72)
    fender_zone = is_paint_ext & (z > 0.72) & (z < 2.25) & (y > 0.32)
    f_blk_blade = fender_zone & (ax > arch_x) & (ax < arch_x + 0.16) & (y > 0.48)
    f_lime_inner = fender_zone & (ax > arch_x - 0.085) & (ax <= arch_x + 0.008) & (y > 0.44)
    f_lime_outer = fender_zone & (ax >= arch_x + 0.16) & (ax < arch_x + 0.23) & (y > 0.46)
    nose_lower_blk = is_paint_ext & (z > 1.88) & (y < 0.42) & (ax < 0.56)
    c1[nose_lower_blk] = col_blk
    c1[f_blk_blade] = col_blk
    c1[f_lime_inner | f_lime_outer] = col_lime
    hl_under_lime = is_paint_ext & (z > 1.65) & (z < 2.12) & (ax > 0.48) & (ax < 0.90) & (y > 0.36) & (y < 0.44)
    c1[hl_under_lime] = col_lime

    # 1c. Iconic Rear Upper Quarter Neon-Lime Crescent + Black Upper Accent (Photos 1, 2, 10)
    rq_top_lime = is_paint & (z > -1.90) & (z < -0.25) & (ax > 0.44) & (ax < 0.94) & (y > 0.65) & (y < 0.90)
    t_rq = np.clip((z + 1.90) / 1.65, 0.0, 1.0)
    y_rq_lo = 0.63 + 0.12 * np.sin(t_rq * math.pi)
    y_rq_hi = 0.89 - 0.10 * t_rq
    rq_lime_crescent = rq_top_lime & (y >= y_rq_lo) & (y <= y_rq_hi) & (ax > roof_w + 0.06)
    rq_blk_under = is_paint & (z > -1.85) & (z < -0.30) & (ax > 0.58) & (y >= y_rq_lo - 0.060) & (y < y_rq_lo)
    c1[rq_lime_crescent] = col_lime
    c1[rq_blk_under] = col_blk

    # 1d. Swooping Lower Side-Pod Neon-Lime & Black Hockey-Stick Sweep (Photos 2, 10, 11)
    side_lime_wedge = (
        is_paint & (ax > 0.72) & (z > -1.10) & (z < -0.28)
        & (y > 0.24) & (y < 0.57 - 0.08 * np.clip((-0.28 - z) / 0.80, 0.0, 1.0))
    )
    door_c_blk = (
        is_paint & (ax > 0.74) & (z > -0.45) & (z < -0.18)
        & (y > 0.22) & (y < 0.57)
        & (np.abs((z + 0.30) - 0.38 * ((y - 0.42) ** 2) * 3.5) < 0.068)
    )
    rocker_blk = is_paint & (ax > 0.74) & (z > -1.12) & (z < 0.62) & (y <= 0.245) & (y > 0.10)
    c1[side_lime_wedge] = col_lime
    c1[door_c_blk] = col_blk
    c1[rocker_blk] = col_blk
    c1[is_paint & (ax > 0.76) & (z > -0.45) & (z < 0.62) & (y > 0.242) & (y < 0.280)] = col_lime

    # 1e. Front Bargeboard Sleek Monochrome Union/Chevron Geometric Bars behind front wheel (Photos 2, 10, 11)
    barge = is_paint & (ax > 0.84) & (z > 0.56) & (z < 0.88) & (y > 0.14) & (y < 0.48)
    bz = (z - 0.56) / 0.32
    by = (y - 0.14) / 0.34
    # Sleek crisp narrow motorsport diagonal/cross bars (refined from photo 11!)
    is_cross_w = (
        (np.abs(bz - 0.50) < 0.060)
        | (np.abs(by - 0.48) < 0.065)
        | (np.abs(bz - by) < 0.052)
        | (np.abs(bz + by - 1.0) < 0.052)
    )
    c1[barge] = col_blk
    c1[barge & is_cross_w] = col_wht
    c1[is_paint & (ax > 0.84) & (z > 0.56) & (z < 0.86) & (y >= 0.48) & (y < 0.54)] = col_lime

    # 1f. Mirrors (Jet Black), Rear Wing (Black Blade + Vivid Neon-Lime Endplates), Rear Diffuser Lime Pinstripe!
    c1[is_mirror] = col_blk
    c1[is_wing_blade] = col_blk
    c1[is_wing_endplate] = col_lime
    rear_lime_arch = (
        (is_rear_c | is_paint) & (z < -1.85) & (nz < -0.25)
        & (np.abs(y - (0.50 - 0.18 * (ax ** 2))) < 0.020) & (ax < 0.86)
    )
    rear_upper_lime = (
        (is_rear_c | is_paint) & (z < -1.85) & (nz < -0.25)
        & (np.abs(y - (0.64 + 0.04 * (ax ** 2))) < 0.015) & (ax < 0.78)
    )
    c1[rear_lime_arch | rear_upper_lime] = col_lime

    # 1g. Crisp Trademark-Free Racing Decals & Numbers (#2)
    pl_hood2 = _plate_num_box("2", w=380, h=360, bg=(248, 250, 252, 255), fg=(14, 16, 20, 255), accent_dot=(212, 34, 28, 255), skew=-0.10)
    pl_mono_w = _plate_gamer2_monogram(440, 440, fg=(244, 246, 248, 255))
    pl_mono_b = _plate_gamer2_monogram(360, 360, fg=(16, 18, 22, 255))
    pl_door2 = _plate_gamer2_door_art(660, 390)
    pl_wing_g2 = livutil._plate_text("WOKING GT", w=920, h=180, fg=(244, 246, 248, 255), kind="bold", size=112)
    pl_gt3_w = livutil._plate_text("GT-CUP", w=320, h=110, fg=(246, 248, 252, 255), kind="italic", size=64)
    pl_gt3_lime = livutil._plate_text("GT-CUP", w=260, h=110, fg=(198, 238, 0, 255), bg=(14, 16, 20, 240), kind="bold", size=56)
    pl_omega_blk = livutil._plate_text("OMEGA", w=460, h=120, fg=(16, 18, 22, 255), kind="bold", size=82)

    livutil._blend_top_from_front(c1, x, y, z, ny, pl_hood2, 0.16, 0.56, 1.44, 1.88, y_min=0.45)
    livutil._blend_top_from_front(c1, x, y, z, ny, pl_mono_b, -0.17, 0.17, 1.80, 2.12, y_min=0.35)
    livutil._blend_top_from_front(c1, x, y, z, ny, pl_omega_blk, -0.26, 0.26, 1.15, 1.32, y_min=0.58)
    livutil._blend_top_from_front(c1, x, y, z, ny, pl_mono_w, -0.34, 0.34, -0.58, 0.18, y_min=0.92)
    livutil._blend_both_sides(c1, x, y, z, nx, ny, nz, pl_door2, -0.24, 0.58, 0.25, 0.72, nx_min=0.35)
    livutil._blend_both_sides(c1, x, y, z, nx, ny, nz, pl_mono_b, -0.82, -0.46, 0.30, 0.56, nx_min=0.35)
    livutil._blend_both_sides(c1, x, y, z, nx, ny, nz, pl_gt3_w, -0.42, -0.02, 0.16, 0.24, nx_min=0.35)
    livutil._blend_top_from_rear(c1, x, y, z, ny, pl_wing_g2, -0.82, 0.82, -2.32, -1.96, y_min=0.96, ny_min=0.30)
    livutil._blend_rear_face(c1, x, y, z, nz, pl_gt3_lime, -0.18, 0.18, 0.30, 0.44, z_max=-1.85, nz_max=-0.35)

    _finalize_and_save(c1, "mcl720gt3_livree_gamer2.webp", bg_rgb=(240, 242, 246), copy_to_default=True)

    # =========================================================================
    # LIVERY 2: gold112 — Gold / Carbon #112 (Photos 3, 4, 8, 9)
    # =========================================================================
    print("  [LIVERY 2/4] Painting gold112 (Gold / Carbon #112)...", flush=True)
    c2 = carb_satin.copy()
    # Rich luminous 24K Motorsport Chrome-Gold with faceted foil luminance glint!
    gold_base = _paint_sheen((218, 158, 18), (255, 214, 72), (132, 84, 8), ny, n_pts, seed=112, flake=1.4)
    gold_facet = np.clip(gold_base * (1.0 + wf_cell[:, None]), 0.0, 255.0)
    col_gold_line = np.array([232.0, 174.0, 32.0], dtype=np.float32)
    col_lime_mir = np.array([196.0, 232.0, 18.0], dtype=np.float32)
    col_red_ep = np.array([216.0, 32.0, 24.0], dtype=np.float32)

    # 2a. Gold Zones: Roof + Rear Engine Spine, Front Nose & Fenders, Sweeping Side Wedge & Rear Lower Bar!
    gold_roof = is_paint & (z > -1.78) & (z < 0.65) & (y > 0.72) & (ax < roof_w + 0.02) & (~is_mirror)
    hood_carbon_u = (z > 1.25) & (z < 1.94) & (ax < 0.36 + 0.10 * np.clip((1.65 - z) / 0.45, 0.0, 1.0)) & (y > 0.42)
    gold_front = is_paint_ext & (z > 0.92) & (y > 0.22) & (~hood_carbon_u)
    gold_nose_tip = is_paint_ext & (z >= 1.92) & (ax < 0.44) & (y > 0.32)
    gold_barge = is_paint & (ax > 0.80) & (z > 0.48) & (z < 0.96) & (y > 0.16) & (y < 0.62)
    y_belt = 0.62 - 0.04 * np.clip((0.92 - z) / 2.2, 0.0, 1.0)
    gold_spear = is_paint & (ax > 0.70) & (z > -1.65) & (z < 0.96) & (np.abs(y - y_belt) < 0.055)
    z_diag_door = -0.05 - 0.85 * np.clip((y - 0.18) / 0.50, 0.0, 1.0)
    gold_rear_wedge = (
        is_paint & (ax > 0.72) & (z > -1.12) & (z < z_diag_door + 0.12)
        & (y > 0.18) & (y < y_belt + 0.03)
    )
    gold_rear_slashes = (
        is_paint & (ax > 0.74) & (z > -2.05) & (z < -1.52)
        & (((y > 0.46) & (y < 0.59)) | ((y > 0.28) & (y < 0.37)))
    )
    gold_rear_bar = (
        (is_rear_c | is_paint) & (z < -1.92) & (nz < -0.25)
        & (ax < 0.68) & (y > 0.32) & (y < 0.48)
    )

    is_gold = gold_roof | gold_front | gold_nose_tip | gold_barge | gold_spear | gold_rear_wedge | gold_rear_slashes | gold_rear_bar
    c2[is_gold] = gold_facet[is_gold]
    c2[is_splitter_only | is_canard] = carb_dark[is_splitter_only | is_canard]
    c2[is_rear_c & (~gold_rear_bar)] = carb_dark[is_rear_c & (~gold_rear_bar)]
    c2[is_side_skirt] = carb_dark[is_side_skirt]
    c2[is_canard & (ny > 0.35)] = gold_facet[is_canard & (ny > 0.35)]

    # 2b. SIGNATURE 100% CONTINUOUS 2D SURFACE-PROJECTED POLYGON WIREFRAME NETWORK (Photos 3, 4, 8, 9!!)
    # Razor-sharp unbroken black triangulated web across ALL gold fenders, bargeboards & rear door wedge!
    wf_line_blk = is_gold & (wf_dist < 0.0068) & (y < 1.06)
    c2[wf_line_blk] = np.array([12.0, 14.0, 18.0], dtype=np.float32)
    # Crisp thin metallic gold wireframe web bleeding into the carbon hood U-intake & upper door transition!
    wf_line_gld = is_paint & (~is_gold) & (wf_dist < 0.0052) & (
        ((z > 1.20) & (z < 1.98) & (ax < 0.52))
        | ((ax > 0.72) & (z > -0.60) & (z < 0.58) & (y > 0.22) & (y < 0.72))
    )
    c2[wf_line_gld] = col_gold_line

    # 2c. Mirrors (iconic bright lime-gold from photos 8 & 9!), Rear Wing (Carbon blade + Crimson/Carbon endplates!)
    c2[is_mirror] = col_lime_mir
    c2[is_wing_blade] = carb_dark[is_wing_blade]
    c2[is_wing_endplate] = col_red_ep
    c2[is_wing_endplate & (np.abs(nx) > 0.5) & ((x * nx) < 0)] = carb_dark[is_wing_endplate & (np.abs(nx) > 0.5) & ((x * nx) < 0)]

    # 2d. Crisp #112 Number Plates & Unclipped Neutral Motorsport Graphics (100% Trademark-Free!)
    pl_112_door = _plate_num_box(
        "112", top_txt="GT-CUP", bot_txt="GOLD", bot_bg=(28, 142, 52, 255),
        w=420, h=420, skew=-0.08,
    )
    pl_112_hood = _plate_num_box(
        "112", top_txt="GT-CUP", bot_txt="GOLD", bot_bg=(28, 142, 52, 255),
        w=380, h=380,
    )
    pl_g_wing = livutil._plate_text("WOKING GT", w=920, h=180, fg=(252, 218, 92, 255), kind="bold", size=112)
    pl_g_side = livutil._plate_text("WOKING GT", w=540, h=110, fg=(248, 250, 252, 255), kind="italic", size=68)
    pl_g_ep = livutil._plate_text("GT-CUP", w=260, h=120, fg=(250, 252, 255, 255), kind="bold", size=62)
    pl_g_nose = livutil._plate_text("WOKING", w=340, h=120, fg=(252, 206, 62, 255), bg=(16, 18, 22, 230), kind="bold", size=66)

    livutil._blend_both_sides(c2, x, y, z, nx, ny, nz, pl_112_door, -0.14, 0.44, 0.24, 0.60, nx_min=0.35)
    livutil._blend_both_sides(c2, x, y, z, nx, ny, nz, pl_g_side, -1.24, -0.56, 0.64, 0.74, nx_min=0.30)
    livutil._blend_top_from_front(c2, x, y, z, ny, pl_112_hood, 0.16, 0.56, 1.44, 1.86, y_min=0.45)
    livutil._blend_top_from_front(c2, x, y, z, ny, pl_g_nose, -0.19, 0.19, 1.66, 1.88, y_min=0.42)
    livutil._blend_top_from_rear(c2, x, y, z, ny, pl_g_wing, -0.82, 0.82, -2.32, -1.96, y_min=0.96, ny_min=0.30)
    livutil._blend_both_sides(c2, x, y, z, nx, ny, nz, pl_g_ep, -2.30, -1.96, 0.96, 1.10, nx_min=0.60)

    _finalize_and_save(c2, "mcl720gt3_livree_gold112.webp", bg_rgb=(18, 20, 24))

    # =========================================================================
    # LIVERY 3: papaya95 — Carbon / Papaya #95 (Photos 6 & 7!)
    # =========================================================================
    print("  [LIVERY 3/4] Painting papaya95 (Carbon / Papaya #95)...", flush=True)
    # Deep Satin Obsidian Exposed Carbon-Black base over entire front 70% of car!
    c3 = carb_dark.copy()
    # Rich electric McLaren Vivid Papaya Orange (zero peach desaturation under AgX!)
    papaya_pts = _paint_sheen((255, 96, 0), (255, 138, 26), (206, 60, 0), ny, n_pts, seed=95, flake=0.9)

    z_cut_95 = -0.44 + 0.72 * np.clip((0.84 - y) / 0.60, 0.0, 1.0)
    y_sill_95 = 0.24 + 0.12 * np.clip((0.02 - z) / 1.05, 0.0, 1.0)
    is_papaya_side = is_paint & (z < z_cut_95) & (y > y_sill_95) & (ax > 0.22)
    is_papaya_deck = is_paint & (z < -0.58) & (y > 0.64) & (ax > 0.18 + 0.18 * np.clip((-0.58 - z) / 1.2, 0.0, 1.0))
    is_papaya_tail_lip = is_paint & (z < -1.78) & (y > 0.68)
    is_papaya_95 = (is_papaya_side | is_papaya_deck | is_papaya_tail_lip) & (~is_wing_all) & (~is_mirror)
    c3[is_papaya_95] = papaya_pts[is_papaya_95]

    # Entire rear lower bumper, exhaust fascia & diffuser strictly deep Satin Obsidian Carbon-Black (Photo 6!)
    c3[is_rear_c] = carb_dark[is_rear_c]
    c3[is_paint & (z < -1.86) & (y < 0.68) & (ax < 0.70)] = carb_dark[is_paint & (z < -1.86) & (y < 0.68) & (ax < 0.70)]
    c3[is_mirror] = carb_dark[is_mirror]
    # Rear Wing: Carbon-Black endplates & top surface, Vivid Papaya Orange underside & leading-edge strip (Photos 6 & 7!)
    c3[is_wing_all] = carb_dark[is_wing_all]
    wing_95_orange = is_wing_blade & ((ny < 0.25) | (z > -2.06))
    c3[wing_95_orange] = papaya_pts[wing_95_orange]

    # Signature glowing twin Papaya-Orange front bumper dive-plane / canard accents (Photo 7!)
    c3[is_canard & ((ny > 0.20) | (ax > 0.90))] = papaya_pts[is_canard & ((ny > 0.20) | (ax > 0.90))]

    # Crisp #95 Racing Numbers & Neutral White Accents (100% Trademark-Free!)
    pl_95_big = _plate_outlined_num("95", w=460, h=300, fg=(252, 253, 255, 255), stroke=(14, 16, 20, 255), kind="italic", size=210)
    pl_lmgt3 = _plate_lmgt3_tag(180, 210)
    pl_95_hood = _plate_num_box("95", top_txt="GT-CUP", w=360, h=340, bg=(255, 96, 0, 255), fg=(252, 253, 255, 255), border=(250, 252, 255, 255))
    pl_om95_side = livutil._plate_text("WOKING GT", w=620, h=110, fg=(248, 250, 252, 255), kind="bold", size=72)
    pl_gt3_sill = livutil._plate_text("GT-CUP", w=320, h=100, fg=(238, 242, 246, 255), kind="italic", size=58)

    livutil._blend_both_sides(c3, x, y, z, nx, ny, nz, pl_95_big, -0.82, -0.32, 0.34, 0.66, nx_min=0.35)
    livutil._blend_both_sides(c3, x, y, z, nx, ny, nz, pl_lmgt3, -0.32, -0.12, 0.30, 0.50, nx_min=0.35)
    livutil._blend_both_sides(c3, x, y, z, nx, ny, nz, pl_om95_side, -0.10, 0.62, 0.64, 0.76, nx_min=0.30)
    livutil._blend_both_sides(c3, x, y, z, nx, ny, nz, pl_gt3_sill, -0.32, 0.12, 0.16, 0.25, nx_min=0.35)
    livutil._blend_top_from_front(c3, x, y, z, ny, pl_95_hood, 0.18, 0.56, 1.48, 1.88, y_min=0.45)

    _finalize_and_save(c3, "mcl720gt3_livree_papaya95.webp", bg_rgb=(14, 16, 19))

    # =========================================================================
    # LIVERY 4: papaya4 — Papaya / Schwarz #4 (Photo 5!)
    # =========================================================================
    print("  [LIVERY 4/4] Painting papaya4 (Papaya / Schwarz #4)...", flush=True)
    c4 = papaya_pts.copy()
    col_blue_mir = np.array([18.0, 86.0, 218.0], dtype=np.float32)

    # Carbon strictly on front splitter, canards, side skirts, front fender louvers, hood duct well, rear carbon diffuser
    c4[is_splitter_only | is_canard] = carb_dark[is_splitter_only | is_canard]
    c4[is_rear_c] = carb_dark[is_rear_c]
    c4[is_side_skirt] = carb_dark[is_side_skirt]
    c4[hood_well] = carb_dark[hood_well]
    fender_louver_blk = is_paint & (ax > 0.68) & (ax < 0.96) & (z > 1.06) & (z < 1.56) & (y > 0.67)
    c4[fender_louver_blk] = carb_dark[fender_louver_blk]

    # 4a. Jet-Black Rear 40% + Sharp Rear Roof V-Chevron + Signature TRIPLE White/Black Diagonal Slashes!
    s_slash = (z + 0.34) - 0.68 * (y - 0.82)
    rear_blk_4 = is_paint & (s_slash < 0.0) & (~is_mirror)
    roof_v_blk = is_paint & (y > 0.84) & (z < -0.34 - 0.55 * (0.48 - np.minimum(0.48, ax)))
    c4[rear_blk_4 | roof_v_blk] = col_blk

    in_slash_band = is_paint & (ax > 0.52) & (y > 0.16) & (y < 0.86)
    sl_w1 = in_slash_band & (s_slash >= -0.025) & (s_slash < 0.032)
    sl_b1 = in_slash_band & (s_slash >= 0.032) & (s_slash < 0.072)
    sl_w2 = in_slash_band & (s_slash >= 0.072) & (s_slash < 0.118)
    sl_b2 = in_slash_band & (s_slash >= 0.118) & (s_slash < 0.150)
    sl_w3 = in_slash_band & (s_slash >= 0.150) & (s_slash < 0.182)
    c4[sl_w1 | sl_w2 | sl_w3] = col_wht
    c4[sl_b1 | sl_b2] = col_blk

    # 4b. Signature White Front Bargeboard Panel with Sleek Slanted Black '1'-Style Racing Bar (Photo 5!)
    barge4 = is_paint & (ax > 0.84) & (z > 0.54) & (z < 0.88) & (y > 0.16) & (y < 0.60)
    c4[barge4] = col_wht
    z_slant = 0.71 + 0.14 * (y - 0.36)
    bar_blk = barge4 & (
        ((np.abs(z - z_slant) < 0.044) & (y > 0.21) & (y < 0.54))
        | ((y > 0.49) & (y < 0.54) & (z > z_slant - 0.095) & (z < z_slant + 0.042))
    )
    c4[bar_blk] = col_blk

    # 4c. Iconic Papaya + Cobalt-Blue Tipped Mirrors (Photo 5!), Jet-Black Rear Wing, Sleek Rear Taillight Papaya Contour!
    c4[is_mirror] = papaya_pts[is_mirror]
    c4[is_mirror & (ax > 0.960)] = col_blue_mir
    c4[is_wing_all] = col_blk
    # Sleek curved Papaya-Orange contour strip hugging under the rear taillights (Photo 5!)
    rear_papaya_cheek = (
        (is_rear_c | is_paint) & (z < -1.86) & (nz < -0.30)
        & (ax > 0.34) & (ax < 0.82)
        & (np.abs(y - (0.56 + 0.06 * (ax - 0.55))) < 0.022)
    )
    c4[rear_papaya_cheek] = papaya_pts[rear_papaya_cheek]

    # 4d. Crisp #4 Racing Numbers & Unclipped Neutral Graphics (100% Trademark-Free!)
    pl_4_door = _plate_num_box("4", bot_txt="GT-CUP", bot_bg=(220, 38, 22, 255), w=380, h=360, skew=-0.12)
    pl_4_roof = _plate_outlined_num("4", w=420, h=420, fg=(14, 16, 20, 255), stroke=(255, 96, 0, 0), kind="bold", size=310)
    pl_4_hood = _plate_num_box("4", w=360, h=340, bg=(248, 250, 252, 255), fg=(14, 16, 20, 255))
    pl_4_wing = livutil._plate_text("WOKING GT", w=920, h=180, fg=(248, 250, 252, 255), kind="bold", size=112)
    pl_4_qtr = livutil._plate_text("WOKING GT", w=540, h=110, fg=(248, 250, 252, 255), kind="bold", size=68)
    pl_4_ep = livutil._plate_text("GT-CUP", w=260, h=120, fg=(248, 250, 252, 255), kind="bold", size=62)

    livutil._blend_both_sides(c4, x, y, z, nx, ny, nz, pl_4_door, 0.04, 0.50, 0.28, 0.60, nx_min=0.35)
    livutil._blend_both_sides(c4, x, y, z, nx, ny, nz, pl_4_qtr, -1.20, -0.52, 0.64, 0.74, nx_min=0.30)
    livutil._blend_top_from_front(c4, x, y, z, ny, pl_4_roof, -0.34, 0.34, -0.32, 0.34, y_min=0.95)
    livutil._blend_top_from_front(c4, x, y, z, ny, pl_4_hood, 0.16, 0.54, 1.48, 1.88, y_min=0.45)
    livutil._blend_top_from_rear(c4, x, y, z, ny, pl_4_wing, -0.82, 0.82, -2.32, -1.96, y_min=0.96, ny_min=0.30)
    livutil._blend_both_sides(c4, x, y, z, nx, ny, nz, pl_4_ep, -2.30, -1.96, 0.96, 1.10, nx_min=0.60)

    _finalize_and_save(c4, "mcl720gt3_livree_papaya4.webp", bg_rgb=(245, 96, 4))

    if not update_json:
        return
    # Sync livree block cleanly into BOTH auto.json and auto_perf.json & remove any orphan tx_*.webp!
    livutil._update_auto_livree(OUT_DIR, "tx_body.webp", LIVERY_SPECS)
    ref_tex = set()
    for jf in ("auto.json", "auto_perf.json", "cockpit.json"):
        jp = os.path.join(OUT_DIR, jf)
        if not os.path.isfile(jp):
            continue
        dj = json.load(open(jp, encoding="utf-8"))
        for t in dj.get("teile", []):
            if t.get("tex"):
                ref_tex.add(os.path.basename(t["tex"]))
    for fn in list(os.listdir(OUT_DIR)):
        if fn.startswith("tx_") and fn.endswith(".webp") and fn not in ref_tex:
            try:
                os.remove(os.path.join(OUT_DIR, fn))
                print(f"  [CLEANUP] removed orphan texture {fn}", flush=True)
            except OSError:
                pass


# ---------------------------------------------------------------------------
# 3D BVH PBR BAKING + UNIFIED PREVIEWS + 2x2 CYCLES PROOF SHEETS
# ---------------------------------------------------------------------------

def run_pbr_bake():
    import bake_car_pbr_v2112 as pbr
    print(f"\n==================== BAKING 3D BVH PBR MAPS ({CID}) ====================", flush=True)
    pbr.bake_single_car(CID, OUT_DIR, write_json=True)
    # Mirror "pbr" block into auto_perf.json too!
    aj = json.load(open(os.path.join(OUT_DIR, "auto.json"), encoding="utf-8"))
    pj_p = os.path.join(OUT_DIR, "auto_perf.json")
    if os.path.isfile(pj_p) and "pbr" in aj:
        pj = json.load(open(pj_p, encoding="utf-8"))
        pj["pbr"] = aj["pbr"]
        with open(pj_p, "w", encoding="utf-8", newline="\n") as f:
            json.dump(pj, f, ensure_ascii=False, indent=1)
    print(f"  [PBR] Synced pbr={aj.get('pbr')} to auto.json & auto_perf.json", flush=True)


def render_all_previews_and_proofs(proof_dir, samples=32):
    import vorschau_einheitlich as ve
    os.makedirs(proof_dir, exist_ok=True)

    # 1. Unified Cycles dark-slate studio previews for ALL 4 liveries (vorschau*.webp)
    print(f"\n==================== RENDERING 4 UNIFIED STUDIO PREVIEWS ({CID}) ====================", flush=True)
    fb_wheel = ve.load_fallback_wheel()
    ve.render_car_all_liveries(OUT_DIR, fb_wheel, samples=samples)

    # 2. Main 2x2 Cycles Proof Sheet (Default gamer2: 3/4 Front, 3/4 Rear, Side Profile on Y=0, Driver-Eye Cockpit!)
    print(f"\n==================== RENDERING PROOF SHEET 1 (MAIN + COCKPIT) ====================", flush=True)
    proof_main = os.path.join(proof_dir, f"proof_{CID}_main.png")
    cc1._render_proof_sheet_from_exported(CID, OUT_DIR, proof_main, samples=samples)

    # 3. 4-Livery Hero 2x2 Cycles Proof Sheet (All 4 liveries in crisp hero 3/4 studio angles!)
    print(f"\n==================== RENDERING PROOF SHEET 2 (ALL 4 LIVERIES) ====================", flush=True)
    _render_4livery_proof_sheet(os.path.join(proof_dir, f"proof_{CID}_4liveries.png"), samples=samples)


def _render_4livery_proof_sheet(proof_path, samples=32):
    """Renders 2x2 hero Cycles studio showcase of ALL 4 liveries directly from auto.bin:
      TL: gamer2   (#2)   — Front-Left 3/4     | TR: gold112  (#112) — Front-Left 3/4
      BL: papaya95 (#95)  — Rear-Right 3/4     | BR: papaya4  (#4)   — Rear-Right 3/4
    Plus saves opposite-angle companion sheet *_alt.png so both front & rear of all 4 are verified!
    """
    import vorschau_einheitlich as ve

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    dev = cycles_utils.setup_cycles(scene, samples=samples, use_denoise=True, prefer_gpu=True)
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = -0.15

    world = bpy.data.worlds.new("Proof4W")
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
    rmp.color_ramp.elements[1].color = (0.72, 0.80, 0.90, 1.0)
    out_n = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], rmp.inputs["Fac"])
    nt.links.new(rmp.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 1.10
    nt.links.new(bg.outputs["Background"], out_n.inputs["Surface"])

    meta, verts, idx_all = ve.load_model(OUT_DIR)
    ph = meta["physik"]
    img_cache = {}
    body_tex_mats = []
    lo_b = np.array([1e9, 1e9, 1e9], dtype=np.float64)
    hi_b = np.array([-1e9, -1e9, -1e9], dtype=np.float64)

    def track(pos_bl):
        nonlocal lo_b, hi_b
        lo_b = np.minimum(lo_b, pos_bl.min(axis=0))
        hi_b = np.maximum(hi_b, pos_bl.max(axis=0))

    for i, part in enumerate(meta["teile"]):
        if part.get("gruppe") == "rad":
            continue
        tex_path = os.path.join(OUT_DIR, part["tex"])
        if not os.path.isfile(tex_path):
            continue
        kind = ve.classify_material(part, is_wheel=False, glas_schwarz=False)
        mat = ve.make_material(f"l4_{i}_{part['tex']}", tex_path, kind, img_cache)
        if kind == "glass":
            bsdf = mat.node_tree.nodes.get("Principled BSDF")
            if bsdf and "Alpha" in bsdf.inputs:
                bsdf.inputs["Base Color"].default_value = (0.76, 0.84, 0.90, 1.0)
                for lk in list(bsdf.inputs["Alpha"].links):
                    mat.node_tree.links.remove(lk)
                bsdf.inputs["Alpha"].default_value = 0.24
        ext = ve.extract_part_mesh(verts, idx_all, part)
        if ext is None:
            continue
        pos_bl, nrm_bl, uv, faces, fw_flag = ext
        track(pos_bl)
        ve.build_mesh_object(f"b4_{i}", pos_bl, nrm_bl, uv, faces, mat, flip_winding=fw_flag)
        if part["tex"] == "tx_body.webp":
            body_tex_mats.append((mat, kind))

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
                tex_path = os.path.join(OUT_DIR, part["tex"])
                if not os.path.isfile(tex_path):
                    continue
                kind = ve.classify_material(part, is_wheel=True, glas_schwarz=False)
                mat = ve.make_material(f"w4_{ax}_{int(seite)}_{j}", tex_path, kind, img_cache)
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
                ve.build_mesh_object(f"w4_{ax}_{int(seite)}_{j}", pos_bl, nrm_bl, uv, faces, mat, flip_winding=fw_flag)

    lo_v, hi_v = Vector(lo_b.tolist()), Vector(hi_b.tolist())
    c = (lo_v + hi_v) * 0.5
    sz = hi_v - lo_v
    span = max(sz.x, sz.y)

    bpy.ops.mesh.primitive_plane_add(size=40.0, location=(c.x, c.y, 0.0))
    floor = bpy.context.active_object
    fm = bpy.data.materials.new("Floor4")
    fm.use_nodes = True
    fb = fm.node_tree.nodes.get("Principled BSDF")
    fb.inputs["Base Color"].default_value = (0.18, 0.20, 0.24, 1.0)
    fb.inputs["Roughness"].default_value = 0.42
    floor.data.materials.append(fm)

    def add_area(name, loc, tgt, energy, sx, sy, col):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.shape = "RECTANGLE"; ld.size = sx; ld.size_y = sy
        ld.energy = energy; ld.color = col
        lo_o = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(lo_o)
        lo_o.location = loc
        ve.look_at(lo_o, tgt)

    add_area("KeyFL", (c.x + 4.4, c.y + 3.6, c.z + 3.8), c, 1250, 4.5, 2.5, (1.0, 0.97, 0.92))
    add_area("FillFR", (c.x + 3.8, c.y - 4.6, c.z + 2.6), c, 720, 4.5, 2.5, (0.86, 0.92, 1.0))
    add_area("RimRear", (c.x - 4.8, c.y - 2.6, c.z + 3.0), c, 950, 4.5, 2.2, (0.94, 0.97, 1.0))
    add_area("TopSoft", (c.x, c.y, c.z + 4.2), c, 650, 5.0, 2.4, (1.0, 0.99, 0.97))

    cam_d = bpy.data.cameras.new("Cam4")
    cam_d.sensor_width = 36.0
    cam = bpy.data.objects.new("Cam4", cam_d)
    scene.collection.objects.link(cam)
    scene.camera = cam

    def set_livery(spec):
        bl_img = ve.get_bl_image(img_cache, os.path.join(OUT_DIR, spec["tex"]))
        is_gold = spec["id"] == "gold112"
        for mat, kind in body_tex_mats:
            for nd in mat.node_tree.nodes:
                if nd.type == "TEX_IMAGE":
                    nd.image = bl_img
                elif nd.type == "BSDF_PRINCIPLED" and kind == "paint":
                    nd.inputs["Metallic"].default_value = 0.52 if is_gold else 0.14
                    nd.inputs["Roughness"].default_value = 0.14 if is_gold else 0.18

    def shoot(loc, tgt, lens=50.0):
        cam_d.lens = lens
        cam.location = loc
        ve.look_at(cam, tgt)
        scene.render.resolution_x = 640
        scene.render.resolution_y = 360
        scene.render.image_settings.file_format = "PNG"
        tp = os.path.join(tempfile.gettempdir(), f"mcl720_l4_{os.getpid()}.png")
        scene.render.filepath = tp
        bpy.ops.render.render(write_still=True)
        im = Image.open(tp).convert("RGB")
        try:
            os.remove(tp)
        except OSError:
            pass
        return im

    pos_fl = (c.x + span * 1.08, c.y + span * 0.98, c.z + sz.z * 0.44)
    pos_rr = (c.x - span * 1.08, c.y - span * 0.98, c.z + sz.z * 0.48)
    tgt = (c.x, c.y, c.z - sz.z * 0.02)

    shots_main = []
    shots_alt = []
    for idx, spec in enumerate(LIVERY_SPECS):
        set_livery(spec)
        im_f = shoot(pos_fl, tgt)
        im_r = shoot(pos_rr, tgt)
        if idx in (0, 1):
            shots_main.append((f"{spec['id']} — {spec['name']} (FRONT 3/4)", im_f))
            shots_alt.append((f"{spec['id']} — {spec['name']} (REAR 3/4)", im_r))
        else:
            shots_main.append((f"{spec['id']} — {spec['name']} (REAR 3/4)", im_r))
            shots_alt.append((f"{spec['id']} — {spec['name']} (FRONT 3/4)", im_f))

    f_lbl = cc1._font(17)
    for out_p, batch in (
        (proof_path, shots_main),
        (proof_path.replace(".png", "_alt.png"), shots_alt),
    ):
        sheet = Image.new("RGB", (1280, 720), (16, 18, 22))
        dr = ImageDraw.Draw(sheet)
        for idx, (lbl, im) in enumerate(batch):
            r, col_i = divmod(idx, 2)
            x0, y0 = col_i * 640, r * 360
            sheet.paste(im, (x0, y0))
            dr.rectangle([x0 + 8, y0 + 8, x0 + min(630, 20 + len(lbl) * 10), y0 + 34], fill=(12, 14, 18))
            dr.text((x0 + 14, y0 + 11), lbl, font=f_lbl, fill=(242, 246, 252))
        sheet.save(out_p)
        print(f"  4-LIVERY PROOF SAVED ({dev}): {out_p}", flush=True)


def main():
    args = parse_args()
    if not args.only_liveries and not args.only_proof:
        export_geometry_and_cockpit(args.work)
    if not args.only_proof:
        paint_all_4_liveries(args.work, tex_size=2048, update_json=not args.no_json)
        if not args.no_json:
            run_pbr_bake()
    if not args.skip_render:
        render_all_previews_and_proofs(args.proof_dir, samples=args.samples)
    print("IMPORT_MCL720GT3_DONE", flush=True)


if __name__ == "__main__":
    main()
