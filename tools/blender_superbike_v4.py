#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Master Blender 5.3 AAA pipeline for the Valenti Corse V4 RR (`superbike_v4`) + 9-Part Articulated MotoGP Rider.

Converts CC-BY 4.0 Sketchfab `race_2_panigale.glb` (by `roy.3dartist`, uid `47f87e3d70f644289e34cbff91255d0c`)
into a 100% brand-free WSBK / MotoGP-spec Italian V4 Superbike ("Valenti Corse V4 RR"):
  - Exact OmegaSim coordinate normalization (+X Left, +Y Up ground=0.0, +Z Front), exact 1.469 m wheelbase,
    both slick tires contacting y=0.000, centered X=0.0, measured 24.0 deg USD fork rake & steering head.
  - Track-spec cleanup: rear street license-plate holder, protruding stalk, rear stalk blinkers & reflector
    surgically deleted for a razor-sharp MotoGP racing tail (retaining flush undertray & dual-C LED taillight).
  - 100% Debranding: ZERO Ducati / Panigale textures or logos! Tank & side fairing decal patches are merged
    and welded seamlessly into `SBK_Paint` (zero holes!) with non-mirrored 2048px WSBK racing liveries.
  - Clean separation: `SBK_Wheel_F`, `SBK_Wheel_R`, `SBK_FrontFork_Paint/Lower/Upper`, `SBK_Paint`,
    `SBK_Windscreen`, `SBK_Headlight`, `SBK_HeadlightGlass`, `SBK_Taillight`, `SBK_Body_Frame`, `SBK_Body_Carbon`,
    `SBK_ExtMirrorGlass`, `SBK_ExtDash` + 9 articulated MotoGP rider parts via `cb400_84.rider.build_rider_custom`.
  - Dedicated Helmet POV Cockpit (`cockpit.bin` + `cockpit.json` v2): real CNC upper triple clamp, clip-ons,
    blue/gold fork caps, levers & grips (`gruppe='lenkrad'`), carbon TFT bezel (`gruppe='cockpit'`), LIVE
    digital race TFT display (`INT_LiveDash`, `rolle='cockpit_emissive'`, NO `tex`) and LIVE fairing mirrors
    (`rolle='spiegel_l'` / `'spiegel_r'`, NO `tex`, 84 indices each), keeping the real smoked windscreen visible!

Outputs ONLY into `img/autos/superbike_v4/`:
  - auto.bin, auto.json, k16 auto_perf.bin/json, k16 cockpit.bin/json, shadow.png, LIZENZ.txt
  - 3 racing liveries (2048px): sbk_corse.webp, sbk_tricolore.webp, sbk_bianco.webp
  - 2048px mechanical atlas (`sbk_metal.webp`), 2048px MotoGP rider atlas (`sbk_rider.webp`), `sbk_glass.webp`
"""
import argparse
import io
import json
import math
import os
import struct
import sys
import time
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

import bpy
import bmesh
from mathutils import Vector, Matrix

TOOLS_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_DIR = os.path.dirname(TOOLS_DIR)
if TOOLS_DIR not in sys.path:
    sys.path.insert(0, TOOLS_DIR)

from cb400_84 import spec as cb_spec
from cb400_84 import rider as cb_rider
from cb400_84.textures import RIDER_UV_TILES
import bin_kompakt
from blender import cycles_utils

# =============================================================================
# 1. SPECIFICATION & SOURCE PATHS
# =============================================================================
OUT_DIR = os.path.join(REPO_DIR, "img", "autos", "superbike_v4")
BIKE_GLB = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e"
    r"\scratch\sketchfab_bikes\race_2_panigale\race_2_panigale.glb"
)
RIDER_GLB = cb_spec.RIDER_GLB

WHEELBASE = 1.4690
RAKE_DEG = 24.0
BODEN = 0.0

TEX_FILES = {
    "paint_corse":     "sbk_corse.webp",
    "paint_tricolore": "sbk_tricolore.webp",
    "paint_bianco":    "sbk_bianco.webp",
    "metal":           "sbk_metal.webp",
    "rider":           "sbk_rider.webp",
    "glass":           "sbk_glass.webp",
}

# Measured normalized contact geometry (updated dynamically from exact GLB normalization)
FOOTPEG_L = ( 0.204, 0.435, -0.365)
FOOTPEG_R = (-0.204, 0.435, -0.365)
GRIP_L    = ( 0.318, 0.844,  0.489)
GRIP_R    = (-0.318, 0.844,  0.489)

# Aggressive MotoGP / WSBK Superbike racing tuck!
RIDER_POSE_CFG = {
    "rider_scale": 0.945,
    "hips_pos":    (0.0, 0.868, -0.280),
    "footpeg_l":   FOOTPEG_L,
    "footpeg_r":   FOOTPEG_R,
    "grip_l":      GRIP_L,
    "grip_r":      GRIP_R,
    "spine_degs":  (-34.0, -18.0, -14.0, -10.0),
    "neck_degs":   (36.0, 34.0),
    "ankle_off":   (0.008, 0.086, -0.066),
    "wrist_off":   (-0.006, 0.014, -0.044),
    "elbow_pole":  (0.68, -0.24, -0.69),
    "grip_sweep":  0.26,
}

COCKPIT_HIDE_PARTS = [
    "Rider_Pelvis", "Rider_Torso", "Rider_Head", "Rider_Leg_L", "Rider_Leg_R",
    "Rider_UpperArm_L", "Rider_Forearm_L", "Rider_UpperArm_R", "Rider_Forearm_R",
    "SBK_FrontFork_Upper",
    "SBK_ExtMirrorGlass",
    "SBK_ExtDash",
]

# 4x4 grid UV tile rects in 2048x2048 `sbk_metal.webp` (Blender UV: u left->right, v bottom->top)
def _tile_uv(col, row, pad=0.015):
    u0 = col * 0.25 + pad
    u1 = (col + 1) * 0.25 - pad
    v1 = 1.0 - row * 0.25 - pad
    v0 = 1.0 - (row + 1) * 0.25 + pad
    return (u0, v0, u1, v1)

UV_CARBON      = _tile_uv(0, 0)
UV_GOLD_FORK   = _tile_uv(1, 0)
UV_BLUE_CAP    = _tile_uv(2, 0)
UV_CAST_ALU    = _tile_uv(3, 0)
UV_BRONZE_ENG  = _tile_uv(0, 1)
UV_TITANIUM    = _tile_uv(1, 1)
UV_ROTOR       = _tile_uv(2, 1)
UV_GUNMETAL    = _tile_uv(3, 1)
UV_TIRE        = _tile_uv(0, 2)
UV_RIM_BLK     = _tile_uv(1, 2)
UV_SEAT        = _tile_uv(2, 2)
UV_ENGINE_DARK = _tile_uv(3, 2)
UV_HEADLIGHT   = _tile_uv(0, 3)
UV_TAILLIGHT   = _tile_uv(1, 3)
UV_MIRROR_EXT  = _tile_uv(2, 3)
UV_TFT_EXT     = _tile_uv(3, 3)

# Complete deletion list (rear street license plate holder, stalk blinkers & reflector!)
DELETE_OBJS = {"Object_6", "Object_8", "Object_9", "Object_10"}

# Front Wheel (`Empty.029_87`, excluding axle clamp Object_189)
WHEEL_F_OBJS = {"Object_185", "Object_187", "Object_177", "Object_179", "Object_181", "Object_183"}

# Rear Wheel (`Empty.028_96`)
WHEEL_R_OBJS = {"Object_192", "Object_200", "Object_194", "Object_196", "Object_198", "Object_202", "Object_204", "Object_206"}

# Front Fork (`Empty.026_61`): Paint fender, Lower fork/calipers, Upper steering clip-ons/clamp
FORK_PAINT_OBJS = {"Object_126"}
FORK_LOWER_OBJS = {"Object_109", "Object_123", "Object_128", "Object_130", "Object_132", "Object_134", "Object_136", "Object_189"}
FORK_UPPER_OBJS = {"Object_111", "Object_113", "Object_115", "Object_117", "Object_119", "Object_121", "Object_138", "Object_140", "Object_142"}

# Frame-mounted painted bodywork (merged & 100% debranded!)
PAINT_TANK_OBJS    = {"Object_16", "Object_17"}
PAINT_FAIRING_OBJS = {"Object_95", "Object_96"}
PAINT_BELLY_OBJS   = {"Object_106"}
PAINT_NOSE_OBJS    = {"Object_89"}
PAINT_TAIL_OBJS    = {"Object_24", "Object_27"}
ALL_PAINT_OBJS     = PAINT_TANK_OBJS | PAINT_FAIRING_OBJS | PAINT_BELLY_OBJS | PAINT_NOSE_OBJS | PAINT_TAIL_OBJS

# Glass, Lights, Exterior Mirror Glass & Exterior Dash
WINDSCREEN_OBJS      = {"Object_155"}
HEADLIGHT_OBJS       = {"Object_62", "Object_85"}
HEADLIGHT_GLASS_OBJS = {"Object_61", "Object_84"}
TAILLIGHT_OBJS       = {"Object_34"}
EXT_MIRROR_OBJS      = {"Object_158"}
EXT_DASH_OBJS        = {"Object_172"}

# Frame/Metallic vs Satin Carbon/Dark Chassis parts
FRAME_METAL_OBJS = {
    "Object_18", "Object_20", "Object_32", "Object_40", "Object_42", "Object_46",
    "Object_50", "Object_54", "Object_56", "Object_64", "Object_66", "Object_70",
    "Object_72", "Object_76", "Object_81", "Object_87", "Object_91", "Object_100",
    "Object_102", "Object_145", "Object_151", "Object_160", "Object_164", "Object_166",
    "Object_170", "Object_174",
}

# Per-object target triangle caps for crisp AAA quality while holding total `auto.bin` <= 44,000 tris!
OBJ_TRI_CAP = {
    # Ultra-dense hidden engine core & drive chain (157k raw tris -> ~1,650 crisp tris!)
    "Object_74":  420,
    "Object_75":  320,
    "Object_77":  320,
    "Object_151": 650,
    # Ultra-dense drilled brake rotors & disc carriers
    "Object_183": 1150,
    "Object_206": 750,
    "Object_177": 620,
    "Object_181": 380,
    # Y-spoke forged rims (preserve all 5 Y-spokes crisply!)
    "Object_187": 1850,
    "Object_200": 1850,
    # Rear hub & sprocket assembly
    "Object_194": 700,
    "Object_196": 450,
    "Object_198": 520,
    "Object_202": 420,
    # Front fork calipers, axle lugs & steering assembly
    "Object_128": 650,
    "Object_130": 480,
    "Object_132": 320,
    "Object_134": 480,
    "Object_123": 360,
    "Object_189": 220,
    "Object_140": 750,
    "Object_142": 420,
    "Object_117": 520,
    "Object_119": 320,
    "Object_111": 520,
    "Object_115": 580,
    "Object_121": 340,
    "Object_126": 1050,
    # Painted bodywork (keep silky smooth clearcoat silhouettes!)
    "Object_95":  2900,
    "Object_89":  1350,
    "Object_16":  1250,
    "Object_106": 850,
    "Object_24":  650,
    "Object_27":  550,
    # Frame, exhaust, clutch, rearsets, fuel cap, saddle, taillight
    "Object_18":  480,
    "Object_20":  780,
    "Object_34":  680,
    "Object_40":  720,
    "Object_52":  420,
    "Object_56":  620,
    "Object_58":  380,
    "Object_66":  420,
    "Object_76":  620,
    "Object_162": 360,
    "Object_174": 460,
    "Object_22":  420,
    "Object_28":  460,
    "Object_147": 560,
    "Object_12":  580,
    "Object_14":  640,
    "Object_93":  650,
    "Object_36":  260,
    "Object_38":  280,
    "Object_48":  380,
    "Object_54":  360,
    "Object_64":  260,
    "Object_68":  280,
    "Object_81":  520,
    "Object_102": 480,
    "Object_7":   380,
}

# Material -> sbk_metal.webp UV tile map
def _uv_tile_for_obj(obj_name, mat_name):
    if obj_name in ("Object_185", "Object_192"):
        return UV_TIRE
    if obj_name in ("Object_187", "Object_200"):
        return UV_RIM_BLK
    if obj_name in ("Object_183", "Object_206"):
        return UV_ROTOR
    if obj_name in ("Object_109", "Object_136", "Object_138", "Object_174", "Object_91", "Object_170"):
        return UV_GOLD_FORK
    if obj_name == "Object_121":
        return UV_BLUE_CAP
    if obj_name in ("Object_12", "Object_14", "Object_98"):
        return UV_SEAT
    if obj_name in ("Object_76", "Object_42", "Object_46", "Object_160"):
        return UV_BRONZE_ENG
    if obj_name in ("Object_81", "Object_100", "Object_102"):
        return UV_TITANIUM
    if obj_name in ("Object_62", "Object_85"):
        return UV_HEADLIGHT
    if obj_name == "Object_34":
        return UV_TAILLIGHT
    if obj_name == "Object_158":
        return UV_MIRROR_EXT
    if obj_name == "Object_172":
        return UV_TFT_EXT
    if obj_name in ("Object_20", "Object_18", "Object_40", "Object_140", "Object_181", "Object_196", "Object_198", "Object_145"):
        return UV_CAST_ALU
    if obj_name in ("Object_147", "Object_153", "Object_93", "Object_156", "Object_22", "Object_25", "Object_28", "Object_30", "Object_7"):
        return UV_CARBON
    if obj_name in ("Object_128", "Object_130", "Object_132", "Object_134", "Object_189", "Object_194", "Object_202", "Object_204", "Object_151"):
        return UV_GUNMETAL
    if mat_name in ("Material.026", "Material.028", "Material.029"):
        return UV_GOLD_FORK
    if mat_name in ("heavy_mattle", "polish_matle", "polish_matle.001"):
        return UV_CAST_ALU
    if mat_name in ("Material.030", "Material.031"):
        return UV_BRONZE_ENG
    if mat_name == "Material.038":
        return UV_GUNMETAL
    if mat_name == "body_black_paint":
        return UV_CARBON
    return UV_ENGINE_DARK


# =============================================================================
# 2. TEXTURE GENERATORS (2048px LIVERIES, METAL ATLAS, RIDER ATLAS, GLASS)
# =============================================================================
def _font(size, bold=False):
    cands = (
        ("C:/Windows/Fonts/segoeuib.ttf", "C:/Windows/Fonts/arialbd.ttf")
        if bold
        else ("C:/Windows/Fonts/segoeui.ttf", "C:/Windows/Fonts/arial.ttf")
    )
    for c in cands:
        if os.path.isfile(c):
            try:
                return ImageFont.truetype(c, size)
            except OSError:
                pass
    return ImageFont.load_default()


def _save_webp(im, path, quality=91):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path, "WEBP", quality=quality, method=6)


def _extract_glb_images(glb_path):
    with open(glb_path, "rb") as f:
        magic, _ver, _length = struct.unpack("<4sII", f.read(12))
        assert magic == b"glTF", f"Invalid GLB: {glb_path}"
        j_len, _ = struct.unpack("<II", f.read(8))
        gltf = json.loads(f.read(j_len).decode("utf-8"))
        b_len, _ = struct.unpack("<II", f.read(8))
        bin_buf = f.read(b_len)
    bvs = gltf.get("bufferViews", [])
    out = {}
    for idx, img_def in enumerate(gltf.get("images", [])):
        bv_idx = img_def.get("bufferView")
        if bv_idx is None:
            continue
        bv = bvs[bv_idx]
        off = bv.get("byteOffset", 0)
        raw = bin_buf[off : off + bv["byteLength"]]
        out[idx] = Image.open(io.BytesIO(raw)).convert("RGBA")
    return out


def _make_carbon_weave(w, h, base=28, amp=13, pitch=8):
    """Crisp 2x2 diagonal twill carbon fiber array (H, W, 3) uint8."""
    yy, xx = np.mgrid[0:h, 0:w]
    phase = ((xx // (pitch // 2)) + (yy // (pitch // 2))) % 4
    sub_x = (xx % (pitch // 2)) / float(pitch // 2)
    sub_y = (yy % (pitch // 2)) / float(pitch // 2)
    # Alternate warp/weft highlights on 2x2 twill diagonal
    warp = (phase < 2)
    grad = np.where(warp, np.sin(sub_x * math.pi), np.sin(sub_y * math.pi))
    val = base + np.where(warp, amp * (0.4 + 0.6 * grad), -amp * 0.45 + amp * 0.55 * grad)
    val = np.clip(val, 10, 82)
    rgb = np.stack([val, val + 1.0, val + 3.0], axis=-1)
    return rgb.astype(np.uint8)


def _draw_centered_text(dr, cx, cy, text, font, fill, outline=None, outline_w=3, shadow=None):
    bb = dr.textbbox((0, 0), text, font=font)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    tx = cx - tw // 2 - bb[0]
    ty = cy - th // 2 - bb[1]
    if shadow:
        dr.text((tx + 4, ty + 4), text, fill=shadow, font=font)
    if outline:
        for ox in range(-outline_w, outline_w + 1):
            for oy in range(-outline_w, outline_w + 1):
                if ox * ox + oy * oy <= outline_w * outline_w:
                    dr.text((tx + ox, ty + oy), text, fill=outline, font=font)
    dr.text((tx, ty), text, fill=fill, font=font)


def _draw_fairing_side_panel(lid, mirror_phys=False):
    """Render one 1024x512 side fairing + bellypan panel!
    When mirror_phys=False (LEFT side, viewed from +X): x=0 is FRONT (+Z), x=1024 is REAR (-Z).
    When mirror_phys=True  (RIGHT side, viewed from -X): x=0 is REAR (-Z), x=1024 is FRONT (+Z).
    Physical stripes mirror cleanly across left/right while all text & race numbers read LEFT-TO-RIGHT!
    """
    W, H = 1024, 512
    # Colors per livery
    if lid == "corse":
        base_col = (196, 16, 22)
        hi_col   = (224, 24, 30)
        deep_col = (138, 10, 14)
        race_num = "74"
    elif lid == "tricolore":
        base_col = (240, 242, 246)
        hi_col   = (250, 251, 253)
        deep_col = (206, 210, 218)
        race_num = "11"
    else:  # bianco
        base_col = (238, 240, 244)
        hi_col   = (250, 251, 254)
        deep_col = (205, 209, 218)
        race_num = "21"

    im = Image.new("RGB", (W, H), base_col)
    arr = np.asarray(im, dtype=np.float32)
    # Subtle automotive clearcoat curvature gradient top->bottom
    yy = np.linspace(0.0, 1.0, H, dtype=np.float32)[:, None, None]
    sheen = 1.0 + 0.08 * np.sin(yy * math.pi) - 0.07 * yy
    arr = np.clip(arr * sheen, 0, 255).astype(np.uint8)
    im = Image.fromarray(arr, "RGB")
    dr = ImageDraw.Draw(im)

    # Helper converts canonical physical-left coordinate (u_front=0 -> rear=1024) to side image X
    def px(x_phys):
        return (W - 1 - x_phys) if mirror_phys else x_phys

    def poly(pts, **kw):
        dr.polygon([(px(x), y) for (x, y) in pts], **kw)

    # Matte 2x2 twill carbon bellypan patch (bottom 35% of panel, angled upward toward front!)
    carb = Image.fromarray(_make_carbon_weave(W, H, base=28, amp=13, pitch=8), "RGB")
    mask = Image.new("L", (W, H), 0)
    md = ImageDraw.Draw(mask)
    if lid == "tricolore":
        # Exposed carbon wraps higher along lower half + front chin
        belly_pts = [(0, 315), (420, 275), (1024, 338), (1024, 512), (0, 512)]
    else:
        belly_pts = [(0, 345), (360, 308), (1024, 355), (1024, 512), (0, 512)]
    md.polygon([(px(x), y) for (x, y) in belly_pts], fill=255)
    im.paste(carb, (0, 0), mask)
    dr = ImageDraw.Draw(im)

    # Dynamic WSBK racing stripes tailored to each livery!
    if lid == "corse":
        # Rosso Corse #74: bold white + dark-graphite swept aero speed bands + metallic silver pin
        poly([(0, 326), (360, 288), (1024, 336), (1024, 356), (360, 310), (0, 346)], fill=(244, 246, 248))
        poly([(0, 316), (360, 278), (1024, 326), (1024, 333), (360, 285), (0, 323)], fill=(28, 30, 34))
        # Upper shoulder racing slash
        poly([(110, 48), (640, 124), (1024, 152), (1024, 184), (620, 154), (95, 76)], fill=(244, 246, 248))
        poly([(105, 78), (620, 156), (1024, 186), (1024, 198), (618, 168), (100, 90)], fill=(24, 26, 30))
        # Subtle deeper crimson aero pocket shadow near front gills
        poly([(0, 185), (270, 210), (245, 255), (0, 232)], fill=deep_col)
    elif lid == "tricolore":
        # Tricolore Carbon #11: Vibrant Italian Emerald Green + Pearl White + Racing Crimson ribbons + gold pin!
        green = (0, 146, 69)
        red   = (208, 22, 34)
        gold  = (216, 174, 62)
        white = (246, 247, 250)
        # Swept tricolore band above carbon bellypan
        poly([(0, 286), (420, 246), (1024, 308), (1024, 338), (420, 276), (0, 316)], fill=green)
        poly([(0, 254), (420, 214), (1024, 276), (1024, 308), (420, 246), (0, 286)], fill=white)
        poly([(0, 200), (420, 158), (1024, 220), (1024, 276), (420, 214), (0, 254)], fill=red)
        poly([(0, 192), (420, 150), (1024, 212), (1024, 220), (420, 158), (0, 200)], fill=gold)
        # Racing red upper fairing shoulder accent
        poly([(0, 0), (540, 0), (740, 86), (0, 108)], fill=red)
        poly([(0, 108), (740, 86), (760, 96), (0, 118)], fill=green)
    else:
        # Bianco Corsa #21: Pearl white with bold crimson racing swath + metallic gold pinstripes!
        crimson = (196, 18, 28)
        gold    = (212, 168, 56)
        dark    = (24, 26, 32)
        poly([(0, 332), (360, 294), (1024, 342), (1024, 356), (360, 309), (0, 347)], fill=gold)
        poly([(0, 268), (370, 228), (1024, 288), (1024, 342), (360, 294), (0, 332)], fill=crimson)
        poly([(0, 258), (370, 218), (1024, 278), (1024, 286), (370, 226), (0, 266)], fill=gold)
        # Upper crimson & gold crown speed stripe
        poly([(140, 42), (700, 112), (1024, 134), (1024, 166), (685, 144), (125, 72)], fill=crimson)
        poly([(125, 72), (685, 144), (1024, 166), (1024, 174), (685, 152), (120, 80)], fill=gold)
        poly([(0, 356), (360, 316), (1024, 362), (1024, 370), (360, 324), (0, 364)], fill=dark)

    # ---- Crisp Non-Mirrored Lettering & WSBK Race Number ----
    # Center the fairing lettering right in the clean mid-front fairing flank (z ~ +0.25..+0.60 -> x_phys ~ 260..540)
    cx_logo = px(440)
    cx_num  = px(245)

    # Bold "VALENTI CORSE" wordmark on mid-upper flank
    f_brand = _font(44, bold=True)
    f_sub   = _font(28, bold=True)
    brand_col = (248, 250, 252) if lid == "corse" else ((22, 24, 30) if lid == "bianco" else (248, 250, 252))
    brand_out = (18, 20, 24) if lid != "bianco" else (250, 251, 253)
    _draw_centered_text(dr, cx_logo, 185, "VALENTI CORSE", f_brand, fill=brand_col, outline=brand_out, outline_w=3)
    sub_col = (232, 196, 86) if lid != "corse" else (242, 244, 248)
    _draw_centered_text(dr, cx_logo, 232, "V4 RR  ·  SBK", f_sub, fill=sub_col, outline=(18, 20, 24), outline_w=2)

    # Bellypan technical carbon wordmark (clean crisp white on carbon bellypan!)
    _draw_centered_text(dr, px(510), 408, "VALENTI RACING", _font(36, bold=True), fill=(238, 242, 246), outline=(14, 16, 20), outline_w=2)

    # Crisp Race Number Badge on mid-front lower flank
    num_bg = (18, 20, 24) if lid != "tricolore" else (244, 246, 248)
    num_fg = (250, 251, 253) if lid != "tricolore" else (18, 20, 26)
    num_bd = (244, 246, 248) if lid == "corse" else ((212, 168, 56) if lid == "bianco" else (0, 146, 69))
    dr.rounded_rectangle([cx_num - 68, 212, cx_num + 68, 304], radius=14, fill=num_bg, outline=num_bd, width=5)
    _draw_centered_text(dr, cx_num, 256, race_num, _font(68, bold=True), fill=num_fg)

    return im


def generate_paint_livery(lid, out_path):
    """Build 2048x2048 brand-free WSBK/MotoGP racing livery texture!
    Quadrant layout (PIL coords):
      TL [0..1024,    0..512]:    Left Side Fairing + Bellypan (non-mirrored!)
      TL [0..1024,    512..1024]: Right Side Fairing + Bellypan (non-mirrored!)
      TR [1024..2048, 0..512]:    Fuel Tank (L=[1024..1536], R=[1536..2048], non-mirrored!)
      TR [1024..2048, 512..1024]: Front Nose Cowl (centered x=1536 with WSBK race number plate!)
      BL [0..1024,    1024..2048]:Tail Cowl (L=[0..512], R=[512..1024], non-mirrored!)
      BR [1024..2048, 1024..2048]:Front Mudguard (centered x=1536, top-down projection!)
    """
    W = H = 2048
    if lid == "corse":
        base_col   = (196, 16, 22)
        stripe_col = (244, 246, 248)
        accent_col = (24, 26, 32)
        race_num   = "74"
    elif lid == "tricolore":
        base_col   = (240, 242, 246)
        stripe_col = (208, 22, 34)
        accent_col = (0, 146, 69)
        race_num   = "11"
    else:
        base_col   = (238, 240, 244)
        stripe_col = (196, 18, 28)
        accent_col = (212, 168, 56)
        race_num   = "21"

    im = Image.new("RGB", (W, H), base_col)

    # 1. Quadrant TL: Left & Right Side Fairings + Carbon Bellypan (100% non-mirrored!)
    im.paste(_draw_fairing_side_panel(lid, mirror_phys=False), (0, 0))
    im.paste(_draw_fairing_side_panel(lid, mirror_phys=True),  (0, 512))

    dr = ImageDraw.Draw(im)

    # 2. Quadrant TR Top [1024..2048, 0..512]: Sculpted Fuel Tank (Left [1024..1536], Right [1536..2048])
    for side_idx, x0 in ((0, 1024), (1, 1536)):
        dr.rectangle([x0, 0, x0 + 512, 512], fill=base_col)
        if lid == "corse":
            # Sleek matte-dark center crown strip + crisp white shoulder pinstripe
            dr.rectangle([x0, 0, x0 + 512, 74], fill=(26, 28, 32))
            dr.rectangle([x0, 74, x0 + 512, 92], fill=(244, 246, 248))
            dr.rectangle([x0, 386, x0 + 512, 412], fill=(244, 246, 248))
            dr.rectangle([x0, 412, x0 + 512, 512], fill=(28, 30, 34))
        elif lid == "tricolore":
            dr.rectangle([x0, 0, x0 + 512, 128], fill=(208, 22, 34))
            dr.rectangle([x0, 128, x0 + 512, 154], fill=(246, 247, 250))
            dr.rectangle([x0, 154, x0 + 512, 206], fill=(0, 146, 69))
            dr.rectangle([x0, 388, x0 + 512, 404], fill=(216, 174, 62))
            dr.rectangle([x0, 404, x0 + 512, 512], fill=(26, 28, 32))
        else:
            dr.rectangle([x0, 0, x0 + 512, 86], fill=(196, 18, 28))
            dr.rectangle([x0, 86, x0 + 512, 102], fill=(212, 168, 56))
            dr.rectangle([x0, 374, x0 + 512, 416], fill=(196, 18, 28))
            dr.rectangle([x0, 416, x0 + 512, 430], fill=(212, 168, 56))
            dr.rectangle([x0, 430, x0 + 512, 512], fill=(26, 28, 32))
        # Crisp non-mirrored 'VALENTI' tank flank emblem centered cleanly on the flat tank side!
        t_col = (248, 250, 252) if lid == "corse" else (20, 22, 28)
        t_out = (18, 20, 24) if lid == "corse" else (248, 250, 252)
        _draw_centered_text(dr, x0 + 256, 268, "VALENTI", _font(54, bold=True), fill=t_col, outline=t_out, outline_w=3)
        _draw_centered_text(dr, x0 + 256, 320, "CORSE V4", _font(26, bold=True), fill=(216, 174, 62) if lid != "corse" else (244, 246, 248))

    # 3. Quadrant TR Bottom [1024..2048, 512..1024]: Front Nose Cowl (centered x=1536, top=512, bottom=1024)
    dr.rectangle([1024, 512, 2048, 1024], fill=base_col)
    if lid == "corse":
        # Classic MotoGP white center number shield on Rosso Corse nose!
        dr.polygon([(1408, 540), (1664, 540), (1638, 868), (1434, 868)], fill=(246, 248, 250), outline=(22, 24, 28))
        dr.polygon([(1388, 540), (1404, 540), (1430, 868), (1414, 868)], fill=(24, 26, 30))
        dr.polygon([(1668, 540), (1684, 540), (1658, 868), (1642, 868)], fill=(24, 26, 30))
        _draw_centered_text(dr, 1536, 704, race_num, _font(148, bold=True), fill=(20, 22, 26))
        dr.rectangle([1024, 916, 2048, 1024], fill=(24, 26, 30))
    elif lid == "tricolore":
        # Tricolore nose: crimson center flanks, green/white/red vertical ribbons & bold #11!
        dr.rectangle([1024, 512, 1360, 1024], fill=(208, 22, 34))
        dr.rectangle([1712, 512, 2048, 1024], fill=(208, 22, 34))
        dr.rectangle([1360, 512, 1412, 1024], fill=(0, 146, 69))
        dr.rectangle([1660, 512, 1712, 1024], fill=(0, 146, 69))
        dr.rectangle([1412, 512, 1660, 1024], fill=(248, 249, 252))
        _draw_centered_text(dr, 1536, 704, race_num, _font(148, bold=True), fill=(18, 20, 26), outline=(216, 174, 62), outline_w=4)
    else:
        # Bianco Corsa nose: pearl white with crimson & gold twin stripes + carbon race shield #21!
        dr.rectangle([1494, 512, 1578, 1024], fill=(196, 18, 28))
        dr.rectangle([1476, 512, 1490, 1024], fill=(212, 168, 56))
        dr.rectangle([1582, 512, 1596, 1024], fill=(212, 168, 56))
        dr.polygon([(1416, 570), (1656, 570), (1636, 848), (1436, 848)], fill=(22, 24, 28), outline=(212, 168, 56))
        _draw_centered_text(dr, 1536, 708, race_num, _font(144, bold=True), fill=(248, 250, 252))

    # 4. Quadrant BL [0..1024, 1024..2048]: Sculpted Tail Cowl (Left [0..512], Right [512..1024])
    for x0 in (0, 512):
        dr.rectangle([x0, 1024, x0 + 512, 2048], fill=base_col)
        if lid == "corse":
            dr.rectangle([x0, 1024, x0 + 512, 1180], fill=(24, 26, 30))
            dr.rectangle([x0, 1180, x0 + 512, 1244], fill=(244, 246, 248))
            dr.rectangle([x0, 1760, x0 + 512, 1820], fill=(244, 246, 248))
            dr.rectangle([x0, 1820, x0 + 512, 2048], fill=(24, 26, 30))
        elif lid == "tricolore":
            dr.rectangle([x0, 1024, x0 + 512, 1240], fill=(208, 22, 34))
            dr.rectangle([x0, 1240, x0 + 512, 1340], fill=(246, 247, 250))
            dr.rectangle([x0, 1340, x0 + 512, 1440], fill=(0, 146, 69))
            dr.rectangle([x0, 1820, x0 + 512, 2048], fill=(26, 28, 32))
        else:
            dr.rectangle([x0, 1024, x0 + 512, 1220], fill=(196, 18, 28))
            dr.rectangle([x0, 1220, x0 + 512, 1254], fill=(212, 168, 56))
            dr.rectangle([x0, 1760, x0 + 512, 1840], fill=(196, 18, 28))
            dr.rectangle([x0, 1840, x0 + 512, 1868], fill=(212, 168, 56))
        t_col = (248, 250, 252) if lid == "corse" else (22, 24, 30)
        _draw_centered_text(dr, x0 + 256, 1520, f"V4 RR  #{race_num}", _font(56, bold=True), fill=t_col)

    # 5. Quadrant BR [1024..2048, 1024..2048]: Front Mudguard (centerline at x=1536!)
    if lid in ("corse", "tricolore"):
        # Exposed matte 2x2 twill carbon front racing fender with crisp center racing stripes!
        carb_f = Image.fromarray(_make_carbon_weave(1024, 1024, base=30, amp=13, pitch=8), "RGB")
        im.paste(carb_f, (1024, 1024))
        dr = ImageDraw.Draw(im)
        if lid == "corse":
            dr.rectangle([1478, 1024, 1594, 2048], fill=(196, 16, 22))
            dr.rectangle([1460, 1024, 1474, 2048], fill=(244, 246, 248))
            dr.rectangle([1598, 1024, 1612, 2048], fill=(244, 246, 248))
        else:
            dr.rectangle([1444, 1024, 1504, 2048], fill=(0, 146, 69))
            dr.rectangle([1504, 1024, 1568, 2048], fill=(246, 247, 250))
            dr.rectangle([1568, 1024, 1628, 2048], fill=(208, 22, 34))
    else:
        dr.rectangle([1024, 1024, 2048, 2048], fill=(238, 240, 244))
        dr.rectangle([1484, 1024, 1588, 2048], fill=(196, 18, 28))
        dr.rectangle([1466, 1024, 1480, 2048], fill=(212, 168, 56))
        dr.rectangle([1592, 1024, 1606, 2048], fill=(212, 168, 56))

    _save_webp(im, out_path, quality=92)
    return im


def generate_metal_atlas(out_path):
    """Build 2048x2048 16-tile film-reference mechanical/carbon/gold-fork/tire/rotor PBR atlas (`sbk_metal.webp`)."""
    W = H = 2048
    T = 512
    atlas = Image.new("RGB", (W, H), (28, 30, 34))
    rng = np.random.default_rng(2024)

    def paste_arr(col, row, arr):
        atlas.paste(Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB"), (col * T, row * T))

    # (0,0) 2x2 Twill Carbon Fiber
    paste_arr(0, 0, _make_carbon_weave(T, T, base=32, amp=14, pitch=10))

    # (1,0) Anodized Ohlins Gold USD Fork Tubes
    yy = np.linspace(0.0, 1.0, T)[:, None]
    xx = np.linspace(0.0, 1.0, T)[None, :]
    sheen = 0.90 + 0.14 * np.sin(xx * math.pi * 2.0) + 0.03 * np.sin(yy * 40.0)
    gold = np.stack([206 * sheen, 154 * sheen, 48 * sheen], axis=-1)
    paste_arr(1, 0, gold)

    # (2,0) Anodized Racing Blue Electronic Fork Caps
    blue_s = 0.88 + 0.15 * np.sin(xx * math.pi * 2.0) + 0.04 * np.sin(yy * 32.0)
    blue = np.stack([20 * blue_s, 72 * blue_s, 198 * blue_s], axis=-1)
    paste_arr(2, 0, blue)

    # (3,0) Cast Bead-Blasted Billet Aluminum (twin-spar frame, rearsets, triple clamp, fuel cap)
    alu_n = rng.normal(0.0, 4.5, size=(T, T, 1))
    alu_b = 186 + 10 * np.sin(yy * 60.0)[:, :, None] + alu_n
    alu = np.concatenate([alu_b, alu_b + 3, alu_b + 7], axis=-1)
    paste_arr(3, 0, alu)

    # (0,1) Magnesium-Bronze V4 Clutch & Engine Cases
    brz_n = rng.normal(0.0, 4.0, size=(T, T, 1))
    brz = np.concatenate([132 + brz_n, 108 + brz_n * 0.8, 72 + brz_n * 0.6], axis=-1)
    paste_arr(0, 1, brz)

    # (1,1) Brushed Heat-Tinted Titanium Exhaust
    ti_b = 168 + 14 * np.sin(yy * 75.0)[:, :, None] + rng.normal(0.0, 3.0, size=(T, T, 1))
    heat = np.exp(-((xx - 0.5) / 0.18) ** 2)[:, :, None]
    ti = np.concatenate([ti_b + 8 * heat, ti_b + 2 * heat, ti_b - 10 * heat + 14 * heat ** 3], axis=-1)
    paste_arr(1, 1, ti)

    # (2,1) Radial Brushed Stainless Floating Brake Rotor
    rot = Image.new("RGB", (T, T), (188, 194, 202))
    dr_r = ImageDraw.Draw(rot)
    for r in range(20, 360, 6):
        c = 198 if (r // 6) % 2 else 172
        dr_r.ellipse([256 - r, 256 - r, 256 + r, 256 + r], outline=(c, c + 3, c + 6), width=3)
    atlas.paste(rot, (2 * T, 1 * T))

    # (3,1) Dark Gunmetal Anodized Calipers / Axle / Chain
    gm_n = rng.normal(0.0, 3.5, size=(T, T, 1))
    gm = np.concatenate([78 + gm_n, 82 + gm_n, 90 + gm_n], axis=-1)
    paste_arr(3, 1, gm)

    # (0,2) Racing Slick Tire Compound (matte charcoal vulcanized rubber with subtle grain!)
    tr_n = rng.normal(0.0, 3.2, size=(T, T, 1))
    tr_b = 26 + 4 * np.sin(yy * 50.0)[:, :, None] + tr_n
    paste_arr(0, 2, np.concatenate([tr_b, tr_b + 1, tr_b + 2], axis=-1))

    # (1,2) Satin Forged Black Magnesium Y-Spoke Rim
    rm_n = rng.normal(0.0, 2.2, size=(T, T, 1))
    rm = np.concatenate([32 + rm_n, 34 + rm_n, 40 + rm_n], axis=-1)
    paste_arr(1, 2, rm)

    # (2,2) Perforated Alcantara / Neoprene Race Saddle
    st = np.full((T, T, 3), (30, 31, 35), dtype=np.float32) + rng.normal(0.0, 3.0, size=(T, T, 1))
    st[4::10, 4::10] *= 0.62
    st[9::10, 9::10] *= 0.62
    paste_arr(2, 2, st)

    # (3,2) Dark Engine Core & Radiator Micro-Fin Grid
    eg = np.full((T, T, 3), (40, 42, 48), dtype=np.float32) + rng.normal(0.0, 3.5, size=(T, T, 1))
    eg[::8, :] *= 0.72
    eg[:, ::14] *= 0.85
    paste_arr(3, 2, eg)

    # (0,3) 6500K Cool-White LED Headlight DRL & Projector Optic
    hl = Image.new("RGB", (T, T), (236, 244, 255))
    dr_h = ImageDraw.Draw(hl)
    for y in range(T):
        t = y / float(T)
        v = int(228 + 26 * math.sin(t * math.pi))
        dr_h.line([(0, y), (T - 1, y)], fill=(min(255, v), min(255, v + 4), 255))
    atlas.paste(hl, (0, 3 * T))

    # (1,3) Dual-C Glowing Crimson LED Taillight
    tl = Image.new("RGB", (T, T), (220, 18, 24))
    dr_t = ImageDraw.Draw(tl)
    for y in range(T):
        t = y / float(T)
        r = int(210 + 44 * math.sin(t * math.pi))
        dr_t.line([(0, y), (T - 1, y)], fill=(min(255, r), 18, 22))
    atlas.paste(tl, (1 * T, 3 * T))

    # (2,3) Exterior Chrome Mirror Glass Gradient
    mg = Image.new("RGB", (T, T), (185, 198, 214))
    dr_m = ImageDraw.Draw(mg)
    for y in range(T):
        t = y / float(T)
        r = int(210 - 65 * t)
        g = int(222 - 58 * t)
        b = int(238 - 44 * t)
        dr_m.line([(0, y), (T - 1, y)], fill=(r, g, b))
    atlas.paste(mg, (2 * T, 3 * T))

    # (3,3) Static Exterior Dark Race TFT Preview
    tf = Image.new("RGB", (T, T), (14, 18, 24))
    dr_f = ImageDraw.Draw(tf)
    dr_f.rounded_rectangle([24, 24, T - 24, T - 24], radius=16, fill=(10, 16, 26), outline=(58, 66, 80), width=6)
    for i in range(12):
        col = (36, 224, 96) if i < 6 else ((255, 200, 24) if i < 9 else (245, 42, 34))
        dr_f.rectangle([48 + i * 34, 48, 72 + i * 34, 82], fill=col)
    _draw_centered_text(dr_f, 256, 256, "V4 RR", _font(88, bold=True), fill=(64, 224, 255))
    atlas.paste(tf, (3 * T, 3 * T))

    _save_webp(atlas, out_path, quality=90)
    return atlas


def generate_rider_atlas(out_path):
    """Build 2048x2048 modern WSBK / MotoGP racing leathers & iridium helmet atlas (`sbk_rider.webp`)
    using `cb400_84.textures.RIDER_UV_TILES` so `build_rider_custom` maps every single vertex cleanly!"""
    imgs = _extract_glb_images(RIDER_GLB)
    # Sketchfab rider_assetgames.glb images:
    #   3  = Wolf3D_Headwear (helmet)
    #   7  = Wolf3D_Outfit_Bottom (leather pants + knee armor)
    #   9  = Wolf3D_Outfit_Footwear (armored boots)
    #   11 = Wolf3D_Outfit_Top (armored leather jacket)
    atlas = Image.new("RGB", (2048, 2048), (22, 24, 28))

    # --- 1. Modern WSBK Racing Suit Upper (`Wolf3D_Outfit_Top`, [0..1024, 0..1024]) ---
    im_top = imgs[11].convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
    dr = ImageDraw.Draw(im_top)
    crimson = (202, 18, 26)
    white   = (244, 246, 250)
    carbon  = (26, 28, 32)
    silver  = (196, 202, 210)

    # Clean BOTH back halves completely (no 'LONE WOLF' / 'METAVERSE' / wolf head!)
    # Remember UV back is upside-down: y~60 = waist, y~470 = upper shoulders/aero hump!
    dr.polygon([(0, 46), (174, 38), (222, 242), (198, 492), (0, 500)], fill=carbon)
    dr.polygon([(0, 310), (212, 264), (198, 492), (0, 500)], fill=crimson)
    dr.polygon([(0, 236), (206, 278), (212, 314), (0, 272)], fill=white)
    dr.rectangle([0, 52, 32, 240], fill=crimson)
    dr.rectangle([34, 52, 46, 240], fill=white)

    dr.polygon([(762, 46), (588, 38), (534, 242), (558, 492), (762, 500)], fill=carbon)
    dr.polygon([(762, 310), (546, 264), (558, 492), (762, 500)], fill=crimson)
    dr.polygon([(762, 236), (552, 278), (546, 314), (762, 272)], fill=white)
    dr.rectangle([730, 52, 762, 240], fill=crimson)
    dr.rectangle([716, 52, 728, 240], fill=white)

    # Subtle perforated leather micro-grain over cleaned back zones
    arr = np.asarray(im_top, dtype=np.float32)
    rng = np.random.default_rng(74)
    noise = rng.normal(0.0, 3.0, size=(462, 226, 1)).astype(np.float32)
    arr[40:502, 0:226] = np.clip(arr[40:502, 0:226] + noise, 0, 255)
    arr[40:502, 536:762] = np.clip(arr[40:502, 536:762] + noise, 0, 255)
    im_top = Image.fromarray(arr.astype(np.uint8), "RGB")
    dr = ImageDraw.Draw(im_top)

    # Clean LEFT sleeve ('RPM MMXIII' + 'COOL MOTORS') -> modern crimson/white carbon shoulder armor!
    dr.polygon([(304, 658), (428, 646), (438, 748), (312, 756)], fill=carbon)
    dr.rounded_rectangle([310, 750, 438, 822], radius=12, fill=crimson, outline=white, width=5)
    _draw_centered_text(dr, 374, 786, "V4", _font(38, bold=True), fill=white)

    # Clean RIGHT sleeve ('3 D' skull badge) -> crisp #74 race shield!
    dr.rounded_rectangle([604, 820, 722, 926], radius=14, fill=carbon, outline=crimson, width=5)
    dr.rounded_rectangle([618, 834, 708, 912], radius=10, fill=white, outline=silver, width=3)
    _draw_centered_text(dr, 663, 873, "74", _font(42, bold=True), fill=(18, 20, 26))

    atlas.paste(im_top, (0, 0))

    # --- 2. Modern WSBK Armored Pants + Bright White/Crimson Knee Sliders (`Wolf3D_Outfit_Bottom`, [1024..2048, 0..1024]) ---
    im_bot = imgs[7].convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
    dr_b = ImageDraw.Draw(im_bot)
    # Remove wolf badge at bottom-left -> sleek carbon knee slider accent
    dr_b.rounded_rectangle([52, 752, 160, 860], radius=18, fill=(238, 240, 246), outline=crimson, width=6)
    # Modern red/white aero thigh stripe along outer leather panels
    dr_b.rounded_rectangle([420, 220, 468, 520], radius=12, fill=crimson, outline=white, width=4)
    dr_b.rounded_rectangle([880, 220, 928, 520], radius=12, fill=crimson, outline=white, width=4)
    atlas.paste(im_bot, (1024, 0))

    # --- 3. Modern MotoGP Aero Helmet + Glossy Dark Iridium Visor (`Wolf3D_Headwear`, [0..1024, 1024..2048]) ---
    im_head = imgs[3].convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
    dr_h = ImageDraw.Draw(im_head)
    # Rich dark iridium visor (deep obsidian-indigo with subtle metallic horizon highlight!)
    for y0, y1 in ((712, 858), (862, 1002)):
        for y in range(y0, y1):
            t = (y - y0) / float(max(1, y1 - y0))
            sheen = math.exp(-((t - 0.30) / 0.14) ** 2) * 38.0
            r = int(12 + sheen * 0.95)
            g = int(14 + sheen * 0.72)
            b = int(26 + sheen * 1.45)
            dr_h.line([(58, y), (312, y)], fill=(r, g, b))
    atlas.paste(im_head, (0, 1024))

    # --- 4. Carbon Racing Boots (`Wolf3D_Outfit_Footwear`, [1024..1536, 1024..1536]) ---
    im_boot = imgs[9].convert("RGB").resize((512, 512), Image.Resampling.LANCZOS)
    # Darken slightly to sleek matte black/carbon race boot with crimson ankle accent
    b_arr = np.asarray(im_boot, dtype=np.float32) * 0.72
    im_boot = Image.fromarray(np.clip(b_arr, 0, 255).astype(np.uint8), "RGB")
    dr_bt = ImageDraw.Draw(im_boot)
    dr_bt.rectangle([0, 44, 512, 74], fill=crimson)
    dr_bt.rectangle([0, 74, 512, 84], fill=white)
    atlas.paste(im_boot, (1024, 1024))

    # --- 5. Carbon-Knuckle Racing Gauntlet Gloves (`Wolf3D_Body`, [1536..2048, 1024..1536]) ---
    im_gl = Image.new("RGB", (512, 512), (24, 25, 29))
    g_arr = np.asarray(im_gl, dtype=np.float32) + rng.normal(0.0, 3.8, size=(512, 512, 1))
    g_arr[6::10, 6::10] *= 0.65
    im_gl = Image.fromarray(np.clip(g_arr, 0, 255).astype(np.uint8), "RGB")
    dr_gl = ImageDraw.Draw(im_gl)
    dr_gl.rounded_rectangle([235, 230, 370, 292], radius=14, fill=crimson, outline=white, width=4)
    dr_gl.rounded_rectangle([388, 218, 474, 280], radius=12, fill=crimson, outline=white, width=4)
    dr_gl.line([(175, 442), (510, 442)], fill=white, width=6)
    dr_gl.line([(175, 454), (510, 454)], fill=crimson, width=10)
    atlas.paste(im_gl, (1536, 1024))

    # --- 6. Matte Black Fireproof Nomex Balaclava (`Wolf3D_Skin`, [1024..1536, 1536..2048]) ---
    im_bal = Image.new("RGB", (512, 512), (24, 26, 30))
    dr_bl = ImageDraw.Draw(im_bal)
    for y in range(0, 512, 8):
        v = 22 + (4 if (y // 8) % 2 else 0)
        dr_bl.line([(0, y), (512, y)], fill=(v, v + 1, v + 3), width=3)
    atlas.paste(im_bal, (1024, 1536))
    ImageDraw.Draw(atlas).rectangle([1536, 1536, 2048, 2048], fill=(14, 18, 26))

    _save_webp(atlas, out_path, quality=89)
    return atlas


def generate_glass_tex(out_path):
    """Lightly smoked aero bubble windscreen & clear headlight polycarbonate texture (`sbk_glass.webp`)."""
    im = Image.new("RGBA", (128, 128), (168, 182, 202, 92))
    _save_webp(im, out_path, quality=90)
    return im


def generate_all_textures(out_dir):
    os.makedirs(out_dir, exist_ok=True)
    paths = {}
    for lid in ("corse", "tricolore", "bianco"):
        p = os.path.join(out_dir, TEX_FILES[f"paint_{lid}"])
        generate_paint_livery(lid, p)
        paths[f"paint_{lid}"] = p
    for k, fn, fn_gen in (
        ("metal", TEX_FILES["metal"], generate_metal_atlas),
        ("rider", TEX_FILES["rider"], generate_rider_atlas),
        ("glass", TEX_FILES["glass"], generate_glass_tex),
    ):
        p = os.path.join(out_dir, fn)
        fn_gen(p)
        paths[k] = p
    return paths


# =============================================================================
# 3. MATERIALS & NORMALIZATION HELPERS
# =============================================================================
def _build_materials(tex_paths):
    mats = {}

    def _mk(name, path, met=0.0, rough=0.30, coat=0.0, alpha=1.0, spec_ior=0.5, emis=0.0):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        bsdf = nt.nodes.get("Principled BSDF")
        ti = nt.nodes.new("ShaderNodeTexImage")
        ti.image = bpy.data.images.load(path, check_existing=True)
        nt.links.new(ti.outputs["Color"], bsdf.inputs["Base Color"])
        bsdf.inputs["Metallic"].default_value = met
        bsdf.inputs["Roughness"].default_value = rough
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = spec_ior
        if "Coat Weight" in bsdf.inputs and coat > 0.0:
            bsdf.inputs["Coat Weight"].default_value = coat
            bsdf.inputs["Coat Roughness"].default_value = 0.04
        if emis > 0.0 and "Emission Color" in bsdf.inputs:
            nt.links.new(ti.outputs["Color"], bsdf.inputs["Emission Color"])
            bsdf.inputs["Emission Strength"].default_value = emis
        if alpha < 0.999:
            bsdf.inputs["Alpha"].default_value = alpha
            if "Transmission Weight" in bsdf.inputs:
                bsdf.inputs["Transmission Weight"].default_value = 0.65
        return m

    mats["paint"]      = _mk("SBK_PaintMat",     tex_paths["paint_corse"], met=0.16, rough=0.14, coat=0.98)
    mats["metal"]      = _mk("SBK_MetalMat",     tex_paths["metal"],       met=0.72, rough=0.24, coat=0.22)
    mats["carbon"]     = _mk("SBK_CarbonMat",    tex_paths["metal"],       met=0.06, rough=0.46, coat=0.25, spec_ior=0.42)
    mats["wheel"]      = _mk("SBK_WheelMat",     tex_paths["metal"],       met=0.28, rough=0.52, coat=0.08)
    mats["headlight"]  = _mk("SBK_HeadlightMat", tex_paths["metal"],       met=0.25, rough=0.08, coat=0.90, emis=2.4)
    mats["taillight"]  = _mk("SBK_TaillightMat", tex_paths["metal"],       met=0.10, rough=0.12, coat=0.90, emis=2.8)
    mats["glass"]      = _mk("SBK_GlassMat",     tex_paths["glass"],       met=0.04, rough=0.03, coat=0.98, alpha=0.34)
    mats["lightglass"] = _mk("SBK_LightGlMat",   tex_paths["glass"],       met=0.02, rough=0.02, coat=0.98, alpha=0.20)
    mats["rider"]      = _mk("SBK_RiderMat",     tex_paths["rider"],       met=0.04, rough=0.40, coat=0.26)

    m_mir = bpy.data.materials.new("SBK_MirrorLiveMat")
    m_mir.use_nodes = True
    bsdf_m = m_mir.node_tree.nodes.get("Principled BSDF")
    bsdf_m.inputs["Base Color"].default_value = (0.86, 0.90, 0.95, 1.0)
    bsdf_m.inputs["Metallic"].default_value = 0.98
    bsdf_m.inputs["Roughness"].default_value = 0.02
    mats["mirror"] = m_mir

    vr_atlas = os.path.join(REPO_DIR, "img", "autos", "vr_cockpit_atlas.webp")
    mats["gauges"] = _mk("SBK_LiveTFTMat", vr_atlas, met=0.04, rough=0.14, emis=1.35) if os.path.isfile(vr_atlas) else mats["metal"]
    return mats


def _set_paint(mats, path):
    for n in mats["paint"].node_tree.nodes:
        if n.type == "TEX_IMAGE":
            n.image = bpy.data.images.load(path, check_existing=True)


def _compute_norm_matrix():
    """Measure exact front & rear slick tires in imported GLB and return (M_NORM, metrics_dict).
    Normalizes to cb_spec.to_bl() space (-X Left, +Y Front, +Z Up), exact 1.469 m wheelbase,
    both slicks contacting Z=0.000, centered at X=0.000!
    """
    def _wpts(nm):
        obj = bpy.data.objects[nm]
        mw = obj.matrix_world
        return np.array([list(mw @ v.co) for v in obj.data.vertices], dtype=np.float64)

    pf = _wpts("Object_185")
    pr = _wpts("Object_192")
    yf = 0.5 * (pf[:, 1].min() + pf[:, 1].max())
    yr = 0.5 * (pr[:, 1].min() + pr[:, 1].max())
    raw_wb = yf - yr
    scale = WHEELBASE / raw_wb
    raw_xc = 0.5 * (pf[:, 0].mean() + pr[:, 0].mean())
    raw_ymid = 0.5 * (yf + yr)
    z_bot_f = pf[:, 2].min()
    z_bot_r = pr[:, 2].min()
    pitch = math.atan2(z_bot_f - z_bot_r, raw_wb)
    m_pitch = Matrix.Rotation(-pitch, 4, "X")
    z_floor = 0.5 * (
        (m_pitch @ Vector((0.0, yf - raw_ymid, z_bot_f))).z
        + (m_pitch @ Vector((0.0, yr - raw_ymid, z_bot_r))).z
    )
    m_norm = (
        Matrix.Scale(scale, 4)
        @ Matrix.Translation((0.0, 0.0, -z_floor))
        @ m_pitch
        @ Matrix.Translation((-raw_xc, -raw_ymid, 0.0))
    )

    def _os_pts(nm):
        obj = bpy.data.objects[nm]
        mw = m_norm @ obj.matrix_world
        return np.array([cb_spec.from_bl(mw @ v.co) for v in obj.data.vertices], dtype=np.float64)

    pfn = _os_pts("Object_185")
    prn = _os_pts("Object_192")
    front_r = 0.5 * (pfn[:, 1].max() - pfn[:, 1].min())
    rear_r  = 0.5 * (prn[:, 1].max() - prn[:, 1].min())
    front_w = pfn[:, 0].max() - pfn[:, 0].min()
    rear_w  = prn[:, 0].max() - prn[:, 0].min()
    z_fa    = 0.5 * (pfn[:, 2].min() + pfn[:, 2].max())
    z_ra    = 0.5 * (prn[:, 2].min() + prn[:, 2].max())

    # Exact steering head pivot (center of CNC upper triple clamp Object_140)
    p140 = _os_pts("Object_140")
    sh = p140[np.abs(p140[:, 0]) < 0.03].mean(axis=0)
    steer_head = (0.0, round(float(sh[1]), 4), round(float(sh[2]), 4))

    # Exact fairing mirror glass centers (Object_158)
    p158 = _os_pts("Object_158")
    ml = p158[p158[:, 0] > 0.10].mean(axis=0)
    mr = p158[p158[:, 0] < -0.10].mean(axis=0)

    metrics = {
        "front_r": round(float(front_r), 4),
        "rear_r":  round(float(rear_r), 4),
        "front_w": round(float(front_w), 4),
        "rear_w":  round(float(rear_w), 4),
        "z_front_axle": round(float(z_fa), 4),
        "z_rear_axle":  round(float(z_ra), 4),
        "wheelbase":    round(float(z_fa - z_ra), 4),
        "steer_head":   steer_head,
        "mirror_l":     tuple(round(float(v), 4) for v in ml),
        "mirror_r":     tuple(round(float(v), 4) for v in mr),
    }
    print(f"SBK NORMALIZED METRICS: {metrics}")
    return m_norm, metrics


# =============================================================================
# 4. CLEAN WELD + COLLAPSE DECIMATION + NON-MIRRORED PAINT UVs
# =============================================================================
def _weld_and_decimate_bm(bm, target_tris=None, weld_dist=0.0005, delimit_uv=False):
    """Weld split glTF seams BEFORE gentle Blender Collapse decimation (ZERO holes, ZERO spikes!)."""
    if len(bm.faces) == 0:
        return bm
    if weld_dist > 0.0:
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=weld_dist)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    n_tris = len(bm.faces)
    if target_tris is None or n_tris <= target_tris:
        return bm

    ratio = max(0.015, min(0.98, float(target_tris) / float(n_tris)))
    me = bpy.data.meshes.new("_tmp_dec")
    bm.to_mesh(me)
    obj = bpy.data.objects.new("_tmp_dec", me)
    bpy.context.scene.collection.objects.link(obj)
    mod = obj.modifiers.new("Dec", "DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    if delimit_uv and me.uv_layers:
        mod.delimit = {"UV"}
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(deps)
    me_ev = ev.to_mesh()
    out_bm = bmesh.new()
    out_bm.from_mesh(me_ev)
    ev.to_mesh_clear()
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.meshes.remove(me, do_unlink=True)
    bm.free()
    return out_bm


def _compute_paint_uv(zone, p_os):
    """100% NON-MIRRORED multi-zone UV projection for 2048x2048 `sbk_*.webp`!
    Returns Blender UV (u, v_bl) where PIL y = (1.0 - v_bl) * 2048.
    """
    x, y, z = p_os
    c = cb_spec.clamp

    if zone in ("FAIRING", "BELLY"):
        # Side fairing + bellypan: Z in [-0.28, +0.88], Y in [0.09, 0.93]
        # Left (+X): PIL [0..1024, 0..512]   -> u in [0.004..0.496], v_bl in [0.754..0.996]
        # Right(-X): PIL [0..1024, 512..1024]-> u in [0.004..0.496], v_bl in [0.504..0.746]
        tz = c((z - (-0.28)) / 1.16, 0.0, 1.0)
        ty = c((y - 0.09) / 0.84, 0.0, 1.0)
        if x >= 0.0:
            tu = 1.0 - tz   # Left side viewed from +X: front (+Z) is on LEFT -> reads front-to-rear!
            return (0.004 + 0.492 * tu, 0.754 + 0.242 * ty)
        else:
            tu = tz         # Right side viewed from -X: rear (-Z) is on LEFT -> reads rear-to-front!
            return (0.004 + 0.492 * tu, 0.504 + 0.242 * ty)

    if zone == "TANK":
        # Fuel tank: Z in [-0.27, +0.39], Y in [0.71, 0.99]
        # Left (+X): PIL [1024..1536, 0..512] -> u in [0.504..0.746], v_bl in [0.754..0.996]
        # Right(-X): PIL [1536..2048, 0..512] -> u in [0.754..0.996], v_bl in [0.754..0.996]
        tz = c((z - (-0.27)) / 0.66, 0.0, 1.0)
        ty = c((y - 0.71) / 0.28, 0.0, 1.0)
        if x >= 0.0:
            tu = 1.0 - tz
            return (0.504 + 0.242 * tu, 0.754 + 0.242 * ty)
        else:
            tu = tz
            return (0.754 + 0.242 * tu, 0.754 + 0.242 * ty)

    if zone == "NOSE":
        # Front nose cowl: X in [-0.245, +0.245], Y in [0.67, 1.045]
        # Viewed from front (+Z): Left (+X) is on RIGHT of screen, Right (-X) is on LEFT of screen!
        # Wait: standing in front of bike (+Z) looking toward -Z: your RIGHT is +X (bike left), your LEFT is -X (bike right)!
        # So u=0 -> x=-0.245 (viewer's LEFT), u=1 -> x=+0.245 (viewer's RIGHT) => non-mirrored nose race number!
        # Quadrant TR bottom: PIL [1024..2048, 512..1024] -> u in [0.504..0.996], v_bl in [0.504..0.746]
        tx = c((x - (-0.245)) / 0.490, 0.0, 1.0)
        ty = c((y - 0.67) / 0.375, 0.0, 1.0)
        return (0.504 + 0.492 * tx, 0.504 + 0.242 * ty)

    if zone == "TAIL":
        # Sculpted racing tail cowl: Z in [-0.80, -0.30], Y in [0.66, 1.05]
        # Left (+X): PIL [0..512, 1024..2048]    -> u in [0.004..0.246], v_bl in [0.004..0.496]
        # Right(-X): PIL [512..1024, 1024..2048] -> u in [0.254..0.496], v_bl in [0.004..0.496]
        tz = c((z - (-0.80)) / 0.50, 0.0, 1.0)
        ty = c((y - 0.66) / 0.39, 0.0, 1.0)
        if x >= 0.0:
            tu = 1.0 - tz
            return (0.004 + 0.242 * tu, 0.004 + 0.492 * ty)
        else:
            tu = tz
            return (0.254 + 0.242 * tu, 0.004 + 0.492 * ty)

    if zone == "FENDER":
        # Front mudguard: X in [-0.132, +0.132], Z in [0.51, 0.90]
        # Quadrant BR: PIL [1024..2048, 1024..2048] -> u in [0.504..0.996], v_bl in [0.004..0.496]
        tx = c((x - (-0.132)) / 0.264, 0.0, 1.0)
        tz = c((z - 0.51) / 0.39, 0.0, 1.0)
        return (0.504 + 0.492 * tx, 0.004 + 0.492 * tz)

    return (0.25, 0.75)


def _append_bm(src_bm, dst_bm, dst_uv, paint_zone=None, uv_rect=None):
    """Append a normalized bmesh into a target bucket bmesh with clean UVs."""
    vmap = {v: dst_bm.verts.new(v.co) for v in src_bm.verts}
    src_uv = src_bm.loops.layers.uv.active
    for f in src_bm.faces:
        vs = [vmap[v] for v in f.verts]
        try:
            nf = dst_bm.faces.new(vs)
        except ValueError:
            continue
        if paint_zone is not None:
            # Ensure triangle faces spanning X=0 pick a consistent side for clean centerline!
            cx = sum(cb_spec.from_bl(v.co)[0] for v in nf.verts) / len(nf.verts)
            for lp in nf.loops:
                ox, oy, oz = cb_spec.from_bl(lp.vert.co)
                if paint_zone in ("FAIRING", "BELLY", "TANK", "TAIL"):
                    ox_eff = ox if (ox * cx >= 0.0) else (1e-5 if cx >= 0.0 else -1e-5)
                    lp[dst_uv].uv = _compute_paint_uv(paint_zone, (ox_eff, oy, oz))
                else:
                    lp[dst_uv].uv = _compute_paint_uv(paint_zone, (ox, oy, oz))
        elif uv_rect is not None:
            u0, v0, u1, v1 = uv_rect
            for dlp, slp in zip(nf.loops, f.loops):
                if src_uv is not None:
                    su = slp[src_uv].uv.x % 1.0
                    sv = slp[src_uv].uv.y % 1.0
                else:
                    ox, oy, oz = cb_spec.from_bl(dlp.vert.co)
                    su = (oz * 3.0) % 1.0
                    sv = (oy * 3.0) % 1.0
                dlp[dst_uv].uv = (u0 + (u1 - u0) * su, v0 + (v1 - v0) * sv)


def _strip_license_stalk(bm):
    """Delete ONLY the protruding street license-plate holder stalk islands from Object_7 (keep flush tail undertray!)."""
    bm.faces.ensure_lookup_table()
    vis = set()
    kill_faces = []
    for f in bm.faces:
        if f.index in vis:
            continue
        st = [f]
        vis.add(f.index)
        comp = []
        while st:
            cur = st.pop()
            comp.append(cur)
            for v in cur.verts:
                for lf in v.link_faces:
                    if lf.index not in vis:
                        vis.add(lf.index)
                        st.append(lf)
        zs = [cb_spec.from_bl(v.co)[2] for cf in comp for v in cf.verts]
        if min(zs) < -0.73:
            kill_faces.extend(comp)
    if kill_faces:
        bmesh.ops.delete(bm, geom=kill_faces, context="FACES")


def _add_cnc_rearset_pegs(bm, uv):
    """Add crisp CNC-machined knurled racing footpegs + shift/brake toe tips anchored seamlessly to rearsets!"""
    for side in (1.0, -1.0):
        px, py, pz = (FOOTPEG_L if side > 0 else FOOTPEG_R)
        # Main knurled billet footpeg barrel extending outward from rearset plate (|x|=0.150 -> 0.232)
        cb_spec.add_cylinder_x(bm, uv, (side * 0.192, py, pz), 0.0125, 0.084, segs=24, uv_rect=UV_CAST_ALU)
        # Black Delrin crash end-slider cap at tip of peg
        cb_spec.add_cylinder_x(bm, uv, (side * 0.235, py, pz), 0.0130, 0.010, segs=24, uv_rect=UV_CARBON)
        # CNC heel guard bracket tie-in
        cb_spec.add_box(bm, uv, (side * 0.162, py + 0.028, pz - 0.012), (0.008, 0.058, 0.044), rot_deg=(12, 0, 0), bevel=0.002, uv_rect=UV_CARBON)
        # Forward shift / rear-brake lever arm & knurled toe peg
        cb_spec.add_tube(
            bm, uv,
            [(side * 0.162, py - 0.006, pz + 0.008), (side * 0.174, py - 0.018, pz + 0.085), (side * 0.184, py - 0.016, pz + 0.128)],
            [0.0065, 0.0055, 0.0055], segs=12, uv_rect=UV_CAST_ALU,
        )
        cb_spec.add_cylinder_x(bm, uv, (side * 0.204, py - 0.016, pz + 0.128), 0.0085, 0.040, segs=16, uv_rect=UV_GUNMETAL)


def _finalize_mesh(bm, name, mat, tex, rolle="anbau", licht=None, cockpit_hide=False):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = cb_spec.link_obj(name, me, mat=mat, smooth=True)
    return cb_spec.tag_obj(
        obj, tex, name=name, gruppe="auto",
        rolle=rolle, licht=licht, cockpit_hide=cockpit_hide,
    )


def build_superbike(mats):
    """Import, normalize, debrand, track-clean, weld & decimate `race_2_panigale.glb` into AAA OmegaSim parts!"""
    existing = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=BIKE_GLB)
    bpy.context.view_layer.update()
    imported = [o for o in bpy.data.objects if o not in existing]

    m_norm, metrics = _compute_norm_matrix()

    parts_meta = {
        "SBK_Paint":           (mats["paint"],      TEX_FILES["paint_corse"], "karosserie",       None,    False),
        "SBK_FrontFork_Paint": (mats["paint"],      TEX_FILES["paint_corse"], "karosserie",       None,    False),
        "SBK_FrontFork_Lower": (mats["metal"],      TEX_FILES["metal"],       "anbau",            None,    False),
        "SBK_FrontFork_Upper": (mats["metal"],      TEX_FILES["metal"],       "anbau",            None,    True),
        "SBK_Wheel_F":         (mats["wheel"],      TEX_FILES["metal"],       "anbau",            None,    False),
        "SBK_Wheel_R":         (mats["wheel"],      TEX_FILES["metal"],       "anbau",            None,    False),
        "SBK_Body_Frame":      (mats["metal"],      TEX_FILES["metal"],       "anbau",            None,    False),
        "SBK_Body_Carbon":     (mats["carbon"],     TEX_FILES["metal"],       "anbau",            None,    False),
        "SBK_Windscreen":      (mats["glass"],      TEX_FILES["glass"],       "glas",             None,    False),
        "SBK_Headlight":       (mats["headlight"],  TEX_FILES["metal"],       "scheinwerfer",     "front", False),
        "SBK_HeadlightGlass":  (mats["lightglass"], TEX_FILES["glass"],       "scheinwerferglas", None,    False),
        "SBK_Taillight":       (mats["taillight"],  TEX_FILES["metal"],       "ruecklicht",       "rueck", False),
        "SBK_ExtMirrorGlass":  (mats["metal"],      TEX_FILES["metal"],       "anbau",            None,    True),
        "SBK_ExtDash":         (mats["carbon"],     TEX_FILES["metal"],       "anbau",            None,    True),
    }
    bms = {k: bmesh.new() for k in parts_meta}
    uvs = {k: bms[k].loops.layers.uv.new("UVMap") for k in parts_meta}

    # Helper to extract a normalized bmesh for one or more raw GLB object names
    def _extract_group_bm(obj_names):
        bm = bmesh.new()
        uv_l = bm.loops.layers.uv.new("UVMap")
        for nm in obj_names:
            o = bpy.data.objects.get(nm)
            if o is None or o.type != "MESH":
                continue
            tmp = bmesh.new()
            tmp.from_mesh(o.data)
            bmesh.ops.transform(tmp, matrix=m_norm @ o.matrix_world, verts=tmp.verts)
            t_uv = tmp.loops.layers.uv.active
            vmap = {v: bm.verts.new(v.co) for v in tmp.verts}
            for f in tmp.faces:
                try:
                    nf = bm.faces.new([vmap[v] for v in f.verts])
                except ValueError:
                    continue
                if t_uv:
                    for dlp, slp in zip(nf.loops, f.loops):
                        dlp[uv_l].uv = slp[t_uv].uv
            tmp.free()
        return bm

    # 1. Process welded & debranded PAINT groups FIRST (merges Object_16+17 tank & Object_95+96 fairing -> ZERO holes!)
    paint_groups = [
        ("SBK_Paint",           "TANK",    ("Object_16", "Object_17"), 1150),
        ("SBK_Paint",           "FAIRING", ("Object_95", "Object_96"), 2600),
        ("SBK_Paint",           "BELLY",   ("Object_106",),             760),
        ("SBK_Paint",           "NOSE",    ("Object_89",),             1200),
        ("SBK_Paint",           "TAIL",    ("Object_24", "Object_27"), 1050),
        ("SBK_FrontFork_Paint", "FENDER",  ("Object_126",),             880),
    ]
    handled = set(DELETE_OBJS)
    for dst_k, zone, names, tcap in paint_groups:
        handled.update(names)
        gbm = _extract_group_bm(names)
        gbm = _weld_and_decimate_bm(gbm, target_tris=tcap, weld_dist=0.0006, delimit_uv=False)
        _append_bm(gbm, bms[dst_k], uvs[dst_k], paint_zone=zone)
        gbm.free()

    # Keep tires, windscreen, headlights & mirror glass full-res; cap unlisted small brackets at 280 tris!
    KEEP_FULL_OBJS = {"Object_185", "Object_192", "Object_155", "Object_61", "Object_62", "Object_84", "Object_85", "Object_109", "Object_136", "Object_138", "Object_158"}

    # 2. Process all remaining GLB mesh objects individually with clean seam welding & tailored decimation!
    for o in imported:
        if o.type != "MESH" or o.name in handled:
            continue
        oname = o.name
        mname = o.data.materials[0].name if o.data.materials and o.data.materials[0] else ""

        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.transform(bm, matrix=m_norm @ o.matrix_world, verts=bm.verts)

        if oname == "Object_7":
            _strip_license_stalk(bm)
            if len(bm.faces) == 0:
                bm.free()
                continue

        tcap = None if oname in KEEP_FULL_OBJS else OBJ_TRI_CAP.get(oname, 280)
        bm = _weld_and_decimate_bm(bm, target_tris=tcap, weld_dist=0.0005, delimit_uv=False)

        if oname in WHEEL_F_OBJS:
            dst_k = "SBK_Wheel_F"
        elif oname in WHEEL_R_OBJS:
            dst_k = "SBK_Wheel_R"
        elif oname in FORK_LOWER_OBJS:
            dst_k = "SBK_FrontFork_Lower"
        elif oname in FORK_UPPER_OBJS:
            dst_k = "SBK_FrontFork_Upper"
        elif oname in WINDSCREEN_OBJS:
            dst_k = "SBK_Windscreen"
        elif oname in HEADLIGHT_OBJS:
            dst_k = "SBK_Headlight"
        elif oname in HEADLIGHT_GLASS_OBJS:
            dst_k = "SBK_HeadlightGlass"
        elif oname in TAILLIGHT_OBJS:
            dst_k = "SBK_Taillight"
        elif oname in EXT_MIRROR_OBJS:
            dst_k = "SBK_ExtMirrorGlass"
        elif oname in EXT_DASH_OBJS:
            dst_k = "SBK_ExtDash"
        elif oname in FRAME_METAL_OBJS:
            dst_k = "SBK_Body_Frame"
        else:
            dst_k = "SBK_Body_Carbon"

        uv_rect = (0.05, 0.05, 0.95, 0.95) if dst_k in ("SBK_Windscreen", "SBK_HeadlightGlass") else _uv_tile_for_obj(oname, mname)
        _append_bm(bm, bms[dst_k], uvs[dst_k], uv_rect=uv_rect)
        bm.free()

    # Clean up raw imported objects
    for o in imported:
        if o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)

    # Add machined knurled CNC racing footpegs onto the billet rearsets!
    _add_cnc_rearset_pegs(bms["SBK_Body_Frame"], uvs["SBK_Body_Frame"])

    # Enforce crisp per-part UV-delimited ceilings so combined auto.bin sits right around ~40,000 tris (<= 44,000)!
    part_caps = {
        "SBK_Paint":           6800,
        "SBK_FrontFork_Paint":  900,
        "SBK_FrontFork_Lower": 2200,
        "SBK_FrontFork_Upper": 2200,
        "SBK_Wheel_F":         4500,
        "SBK_Wheel_R":         4400,
        "SBK_Body_Frame":      4600,
        "SBK_Body_Carbon":     3500,
    }

    out_objs = []
    for k, (mat, tex, rolle, licht, ck_hide) in parts_meta.items():
        if len(bms[k].faces) == 0:
            bms[k].free()
            continue
        if k in part_caps:
            bms[k] = _weld_and_decimate_bm(bms[k], target_tris=part_caps[k], weld_dist=0.0004, delimit_uv=True)
        out_objs.append(_finalize_mesh(bms[k], k, mat, tex, rolle=rolle, licht=licht, cockpit_hide=ck_hide))

    return out_objs, m_norm, metrics


# =============================================================================
# 5. ARTICULATED 9-PART MOTOGP RIDER (VIA `cb400_84.rider.build_rider_custom`)
# =============================================================================
def build_superbike_rider(mats):
    """Pose the 9-part articulated Sketchfab rider in an aggressive MotoGP tuck & lightly optimize polycount."""
    rider_objs, pivots = cb_rider.build_rider_custom(
        mats,
        tex_rider=TEX_FILES["rider"],
        pose_cfg=RIDER_POSE_CFG,
        uv_tiles=RIDER_UV_TILES,
    )
    # Gentle UV-delimited decimation on the densest rider parts so total `auto.bin` stays comfortably <= 44,000 tris!
    rider_caps = {
        "Rider_Torso":      2200,
        "Rider_Leg_L":      2100,
        "Rider_Leg_R":      2100,
        "Rider_Head":       1400,
        "Rider_UpperArm_L": 520,
        "Rider_UpperArm_R": 520,
        "Rider_Forearm_L":  750,
        "Rider_Forearm_R":  750,
    }
    for obj in rider_objs:
        cap = rider_caps.get(obj.name)
        if cap is None:
            continue
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bm = _weld_and_decimate_bm(bm, target_tris=cap, weld_dist=0.00035, delimit_uv=True)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(obj.data)
        bm.free()
        obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
        obj.data.update()
    return rider_objs, pivots


# =============================================================================
# 6. DEDICATED HELMET POV COCKPIT (`cockpit.bin` + `cockpit.json` v2)
# =============================================================================
def _build_rider_quad(name, center_os, width, height, tilt_x_deg, yaw_y_deg, mat, tex, uv_rect, gruppe="cockpit", rolle="cockpit_emissive", nx=4, ny=2):
    """Build a guaranteed rider-facing subdivided rectangular panel (normal = -Z OmegaSim, un-mirrored UVs!)."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    rx, ry = math.radians(tilt_x_deg), math.radians(yaw_y_deg)
    cx, cy, cz = center_os

    def _xf(px, py):
        # px = screen-right (-X OmegaSim!), py = screen-up (+Y OmegaSim)
        x_os = -px
        y1 = py * math.cos(rx)
        z1 = py * math.sin(rx)
        x2 = x_os * math.cos(ry) + z1 * math.sin(ry)
        z2 = -x_os * math.sin(ry) + z1 * math.cos(ry)
        return bm.verts.new(cb_spec.to_bl((cx + x2, cy + y1, cz + z2)))

    grid = []
    for iy in range(ny + 1):
        tv = iy / float(ny)
        py = (tv - 0.5) * height
        row = []
        for ix in range(nx + 1):
            tu = ix / float(nx)
            px = (tu - 0.5) * width
            row.append((_xf(px, py), tu, tv))
        grid.append(row)

    u0, v0, u1, v1 = uv_rect
    for iy in range(ny):
        for ix in range(nx):
            a, ua, va = grid[iy][ix]
            b, ub, vb = grid[iy][ix + 1]
            c, uc, vc = grid[iy + 1][ix + 1]
            d, ud, vd = grid[iy + 1][ix]
            f = bm.faces.new((a, b, c, d))
            bm.normal_update()
            if f.normal.y > 0.0:  # Must face rider (-Y in to_bl() = -Z in OmegaSim!)
                bmesh.ops.reverse_faces(bm, faces=[f])
            uvm = {a: (ua, va), b: (ub, vb), c: (uc, vc), d: (ud, vd)}
            for lp in f.loops:
                tu, tv = uvm[lp.vert]
                lp[uv].uv = cb_spec.uv_box(u0, v0, u1, v1, tu, tv)

    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = cb_spec.link_obj(name, me, mat=mat, smooth=False)
    return cb_spec.tag_obj(obj, tex, name=name, gruppe=gruppe, rolle=rolle)


def _build_aero_mirror(name, center_os, rx_w, ry_h, side_sgn, yaw_deg, mat, rolle, segs=28):
    """Build a 28-segment sculpted superbike aero teardrop mirror lens (84 indices >= 48!) facing the rider!"""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    cx, cy, cz = center_os
    ry = math.radians(yaw_deg)

    def _xf(px, py):
        # px = screen-right (-X OmegaSim), py = screen-up (+Y OmegaSim)
        x_os = -px
        x2 = x_os * math.cos(ry)
        z2 = -x_os * math.sin(ry)
        return bm.verts.new(cb_spec.to_bl((cx + x2, cy + py, cz + z2)))

    vc = _xf(0.0, 0.0)
    ring = []
    for i in range(segs):
        a = 2.0 * math.pi * i / segs
        ca, sa = math.cos(a), math.sin(a)
        # Subtle superbike tapered outer wing tip!
        taper = 1.0 - 0.22 * max(0.0, -side_sgn * ca)
        px = rx_w * ca
        py = ry_h * sa * taper + 0.005 * (-side_sgn * ca)
        ring.append((_xf(px, py), 0.5 + 0.5 * ca, 0.5 + 0.5 * sa))

    for i in range(segs):
        j = (i + 1) % segs
        vi, ui, vi_t = ring[i]
        vj, uj, vj_t = ring[j]
        f = bm.faces.new((vc, vi, vj))
        bm.normal_update()
        if f.normal.y > 0.0:
            bmesh.ops.reverse_faces(bm, faces=[f])
        uvm = {vc: (0.5, 0.5), vi: (ui, vi_t), vj: (uj, vj_t)}
        for lp in f.loops:
            lp[uv].uv = uvm[lp.vert]

    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = cb_spec.link_obj(name, me, mat=mat, smooth=False)
    return cb_spec.tag_obj(obj, "", name=name, gruppe="fest", rolle=rolle)


def build_cockpit_scene(mats, m_norm, metrics):
    """Build dedicated Helmet POV Cockpit: real high-res clip-ons/triple-clamp/fork caps (`lenkrad`),
    carbon TFT dash bezel (`cockpit`), LIVE digital race TFT (`INT_LiveDash`, `cockpit_emissive`),
    and LIVE fairing mirrors (`spiegel_l` / `spiegel_r`)!"""
    existing = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=BIKE_GLB)
    bpy.context.view_layer.update()
    imported = [o for o in bpy.data.objects if o not in existing]

    bm_clip = bmesh.new()
    uv_clip = bm_clip.loops.layers.uv.new("UVMap")
    bm_dash = bmesh.new()
    uv_dash = bm_dash.loops.layers.uv.new("UVMap")

    ck_caps = {
        "Object_140": 1600,
        "Object_142": 900,
        "Object_117": 1200,
        "Object_119": 750,
        "Object_111": 1100,
        "Object_115": 1100,
        "Object_121": 520,
        "Object_113": 420,
        "Object_138": 248,
        "Object_172": 850,
    }
    for o in imported:
        if o.type != "MESH":
            continue
        oname = o.name
        if oname not in FORK_UPPER_OBJS and oname != "Object_172":
            continue
        mname = o.data.materials[0].name if o.data.materials and o.data.materials[0] else ""
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.transform(bm, matrix=m_norm @ o.matrix_world, verts=bm.verts)
        bm = _weld_and_decimate_bm(bm, target_tris=ck_caps.get(oname), weld_dist=0.0004, delimit_uv=False)
        if oname == "Object_172":
            _append_bm(bm, bm_dash, uv_dash, uv_rect=UV_CARBON)
        else:
            _append_bm(bm, bm_clip, uv_clip, uv_rect=_uv_tile_for_obj(oname, mname))
        bm.free()

    for o in imported:
        if o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)

    bmesh.ops.recalc_face_normals(bm_clip, faces=bm_clip.faces)
    me_c = bpy.data.meshes.new("INT_SBK_ClipOns")
    bm_clip.to_mesh(me_c)
    bm_clip.free()
    obj_clip = cb_spec.link_obj("INT_SBK_ClipOns", me_c, mat=mats["metal"], smooth=True)
    cb_spec.tag_obj(obj_clip, TEX_FILES["metal"], name="INT_SBK_ClipOns", gruppe="lenkrad", rolle="cockpit")

    bmesh.ops.recalc_face_normals(bm_dash, faces=bm_dash.faces)
    me_d = bpy.data.meshes.new("INT_SBK_DashBezel")
    bm_dash.to_mesh(me_d)
    bm_dash.free()
    obj_dash = cb_spec.link_obj("INT_SBK_DashBezel", me_d, mat=mats["carbon"], smooth=True)
    cb_spec.tag_obj(obj_dash, TEX_FILES["metal"], name="INT_SBK_DashBezel", gruppe="cockpit", rolle="cockpit")

    # LIVE Digital GT3/WSBK Race TFT Display (`vr_cockpit_atlas.webp` tile col=1, row=2:
    # 15 Shift LEDs, Gear Box, KM/H, RPM, TC, ABS, TYR, FUEL — NO `tex` key!)
    # Seated 4.5 mm toward rider (-Z) from the real Object_172 bezel plane (0.0, 0.863, 0.625, tilt +25.1 deg)!
    obj_tft = _build_rider_quad(
        "INT_LiveDash",
        center_os=(0.0, 0.8635, 0.6195),
        width=0.116,
        height=0.056,
        tilt_x_deg=25.1,
        yaw_y_deg=0.0,
        mat=mats["gauges"],
        tex="",
        uv_rect=(0.254, 0.254, 0.496, 0.496),
        gruppe="cockpit",
        rolle="cockpit_emissive",
        nx=4, ny=2,
    )

    # LIVE Fairing Mirrors seated inside the real Panigale mirror pods (`Object_93` / `Object_158`, NO `tex` key!)
    ml = metrics["mirror_l"]
    mr = metrics["mirror_r"]
    obj_ml = _build_aero_mirror(
        "INT_SBK_Spiegel_L",
        center_os=(ml[0], ml[1], ml[2] - 0.003),
        rx_w=0.048, ry_h=0.029, side_sgn=1.0, yaw_deg=-12.0,
        mat=mats["mirror"], rolle="spiegel_l", segs=28,
    )
    obj_mr = _build_aero_mirror(
        "INT_SBK_Spiegel_R",
        center_os=(mr[0], mr[1], mr[2] - 0.003),
        rx_w=0.048, ry_h=0.029, side_sgn=-1.0, yaw_deg=12.0,
        mat=mats["mirror"], rolle="spiegel_r", segs=28,
    )

    return [obj_clip, obj_dash, obj_tft, obj_ml, obj_mr]


def export_cockpit(objs, metrics, vr_eye):
    """Export Helmet POV cockpit.bin + cockpit.json (version 2) & compress to k16."""
    os.makedirs(OUT_DIR, exist_ok=True)
    verts_list, idx_list, teile = [], [], []
    e0, i0 = 0, 0
    deps = bpy.context.evaluated_depsgraph_get()

    for obj in objs:
        if obj.type != "MESH":
            continue
        tex = obj.get("os_tex", "")
        grp = obj.get("os_gruppe", "cockpit")
        rolle = obj.get("os_rolle", "cockpit")
        pname = obj.get("os_name", obj.name)

        ev = obj.evaluated_get(deps)
        me = ev.to_mesh()
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.transform(bm, matrix=obj.matrix_world, verts=bm.verts)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        bm.normal_update()
        uv_l = bm.loops.layers.uv.active

        vmap, gv, gi = {}, [], []
        for f in bm.faces:
            if len(f.loops) != 3:
                continue
            tri = []
            for lp in f.loops:
                ox, oy, oz = cb_spec.from_bl(lp.vert.co)
                oy -= BODEN
                nx, ny, nz = cb_spec.from_bl(lp.vert.normal)
                nl = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
                nx, ny, nz = nx / nl, ny / nl, nz / nl
                u, v = (lp[uv_l].uv.x, 1.0 - lp[uv_l].uv.y) if uv_l else (0.5, 0.5)
                key = (
                    int(round(ox * 4000)), int(round(oy * 4000)), int(round(oz * 4000)),
                    int(round(nx * 200)), int(round(ny * 200)), int(round(nz * 200)),
                    int(round(u * 2000)), int(round(v * 2000)),
                )
                vi = vmap.get(key)
                if vi is None:
                    vi = len(gv)
                    vmap[key] = vi
                    gv.append((ox, oy, oz, nx, ny, nz, u, v))
                tri.append(vi)
            if tri[0] != tri[1] and tri[1] != tri[2] and tri[0] != tri[2]:
                gi.extend(tri)
        bm.free()
        ev.to_mesh_clear()

        if not gv or not gi:
            continue
        assert len(gv) < 60000, f"Cockpit part {pname} exceeded uint16 safety ({len(gv)} verts)!"
        av = np.asarray(gv, dtype="<f4")
        ai = np.asarray(gi, dtype="<u2")
        verts_list.append(av)
        idx_list.append(ai)
        part = {
            "name": pname,
            "gruppe": grp,
            "rolle": rolle,
            "ecke0": int(e0),
            "ecken": int(len(av)),
            "index0": int(i0),
            "indizes": int(len(ai)),
            "rough": 0.04 if rolle.startswith("spiegel") else (0.12 if rolle == "cockpit_emissive" else 0.24),
            "metal": 0.94 if rolle.startswith("spiegel") else (0.76 if grp == "lenkrad" else 0.14),
        }
        if tex:
            part["tex"] = tex
        teile.append(part)
        e0 += len(av)
        i0 += len(ai)

    V = np.concatenate(verts_list, axis=0)
    I = np.concatenate(idx_list, axis=0)
    with open(os.path.join(OUT_DIR, "cockpit.bin"), "wb") as f:
        f.write(V.tobytes())
        f.write(I.tobytes())

    ml, mr = metrics["mirror_l"], metrics["mirror_r"]
    sh = metrics["steer_head"]
    meta = {
        "version": 2,
        "style": "moto_superbike_v4",
        "atlas": "img/autos/vr_cockpit_atlas.webp",
        "vr_eye": [round(vr_eye[0], 4), round(vr_eye[1], 4), round(vr_eye[2], 4)],
        "cockpitFov": 72,
        "cockpitNeig": 11.0,
        "cockpitAusblenden": list(COCKPIT_HIDE_PARTS),
        "hide_old_interior": False,
        "lenkrad": {
            "pivot": [round(sh[0], 4), round(sh[1], 4), round(sh[2], 4)],
            "tilt_deg": -(90.0 - RAKE_DEG),
            "faktor": -0.35,
        },
        "spiegel": {
            "L": {"pos": [round(ml[0], 4), round(ml[1], 4), round(ml[2], 4)], "yaw": 12.0},
            "R": {"pos": [round(mr[0], 4), round(mr[1], 4), round(mr[2], 4)], "yaw": -12.0},
        },
        "ecken": int(len(V)),
        "indizes": int(len(I)),
        "indexAb": int(V.nbytes),
        "schritt": 32,
        "teile": teile,
    }
    with open(os.path.join(OUT_DIR, "cockpit.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    bin_kompakt.ordner_cockpit(OUT_DIR, zurueck=False)
    print(f"SBK COCKPIT EXPORT: {len(V)} verts, {len(I)//3} tris, {len(teile)} parts [k16]")
    for p in teile:
        print(f"   CK {p['name']:24s} grp={p['gruppe']:8s} rolle={p['rolle']:17s} v={p['ecken']:5d} idx={p['indizes']:5d} tex={p.get('tex','<LIVE>')}")


# =============================================================================
# 7. OMEGASIM EXPORT (`auto.bin`, `auto_perf.bin`, `auto.json`, `shadow.png`, `LIZENZ.txt`)
# =============================================================================
def _pack_objs(objs, perf_ratio=1.0):
    """Pack Blender mesh objects to OmegaSim float32/uint16 buffers.
    When perf_ratio < 1.0, applies clean UV-delimited Collapse decimation for `auto_perf.bin` (ZERO holes!)."""
    deps = bpy.context.evaluated_depsgraph_get()
    v_chunks, i_chunks, teile = [], [], []
    e0, i0 = 0, 0

    for obj in objs:
        if obj.type != "MESH":
            continue
        ev = obj.evaluated_get(deps)
        me = ev.to_mesh()
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.transform(bm, matrix=obj.matrix_world, verts=bm.verts)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        ev.to_mesh_clear()

        if perf_ratio < 0.999 and len(bm.faces) > 220:
            tgt = max(160, int(round(len(bm.faces) * perf_ratio)))
            bm = _weld_and_decimate_bm(bm, target_tris=tgt, weld_dist=0.0005, delimit_uv=True)
            bmesh.ops.triangulate(bm, faces=bm.faces)

        bm.normal_update()
        uv_l = bm.loops.layers.uv.active
        vmap, gv, gi = {}, [], []
        for f in bm.faces:
            if len(f.loops) != 3:
                continue
            tri = []
            for lp in f.loops:
                ox, oy, oz = cb_spec.from_bl(lp.vert.co)
                oy -= BODEN
                nx, ny, nz = cb_spec.from_bl(lp.vert.normal)
                nl = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
                nx, ny, nz = nx / nl, ny / nl, nz / nl
                u, v = (lp[uv_l].uv.x, 1.0 - lp[uv_l].uv.y) if uv_l else (0.5, 0.5)
                key = (
                    int(round(ox * 4000)), int(round(oy * 4000)), int(round(oz * 4000)),
                    int(round(nx * 180)), int(round(ny * 180)), int(round(nz * 180)),
                    int(round(u * 2000)), int(round(v * 2000)),
                )
                vi = vmap.get(key)
                if vi is None:
                    vi = len(gv)
                    vmap[key] = vi
                    gv.append((ox, oy, oz, nx, ny, nz, u, v))
                tri.append(vi)
            if tri[0] != tri[1] and tri[1] != tri[2] and tri[0] != tri[2]:
                gi.extend(tri)
        bm.free()

        if not gv or not gi:
            continue
        assert len(gv) < 60000, f"Part {obj.name} exceeded 60k uint16 safety limit ({len(gv)})!"
        av = np.asarray(gv, dtype="<f4")
        ai = np.asarray(gi, dtype="<u2")
        v_chunks.append(av)
        i_chunks.append(ai)
        part = {
            "name": obj.get("os_name", obj.name),
            "rolle": obj.get("os_rolle", "anbau"),
            "gruppe": obj.get("os_gruppe", "auto"),
            "tex": obj.get("os_tex", TEX_FILES["metal"]),
            "ecke0": int(e0),
            "ecken": int(len(av)),
            "index0": int(i0),
            "indizes": int(len(ai)),
        }
        if obj.get("os_licht"):
            part["licht"] = obj.get("os_licht")
        teile.append(part)
        e0 += len(av)
        i0 += len(ai)

    return np.concatenate(v_chunks, axis=0), np.concatenate(i_chunks, axis=0), teile


def export_omegasim(objs, metrics, rider_pivots):
    os.makedirs(OUT_DIR, exist_ok=True)
    Ef, If, tf = _pack_objs(objs, perf_ratio=1.0)
    tris_full = len(If) // 3
    for p in tf:
        print(f"   PART {p['name']:24s} rolle={p['rolle']:16s} v={p['ecken']:5d} t={p['indizes']//3:5d} tex={p['tex']}")
    print(f"SBK EXPORT (auto):      {len(Ef)} verts, {tris_full} tris, {len(tf)} parts")
    assert tris_full <= 44000, f"auto.bin exceeded 44,000 tris budget: {tris_full}!"

    # Choose perf decimation ratio cleanly targeting ~18,800 tris (strictly <= 24,000!)
    perf_ratio = min(0.50, 18800.0 / max(1.0, float(tris_full)))
    Ep, Ip, tp = _pack_objs(objs, perf_ratio=perf_ratio)
    tris_perf = len(Ip) // 3
    assert tris_perf <= 24000, f"auto_perf.bin exceeded 24,000 tris budget: {tris_perf}!"

    with open(os.path.join(OUT_DIR, "auto.bin"), "wb") as f:
        f.write(Ef.tobytes())
        f.write(If.tobytes())
    with open(os.path.join(OUT_DIR, "auto_perf.bin"), "wb") as f:
        f.write(Ep.tobytes())
        f.write(Ip.tobytes())

    # Exact bounding measurements from packed float32 vertices
    tot_len   = round(float(Ef[:, 2].max() - Ef[:, 2].min()), 4)
    tot_width = round(float(Ef[:, 0].max() - Ef[:, 0].min()), 4)
    tot_h     = round(float(Ef[:, 1].max() - Ef[:, 1].min()), 4)

    physik = {
        "masse": 268.0,
        "schwerpunktHoehe": 0.54,
        "radstand": WHEELBASE,
        "a": 0.734,
        "b": 0.735,
        "vorderachse": metrics["z_front_axle"],
        "hinterachse": metrics["z_rear_axle"],
        "laenge": tot_len,
        "breite": tot_width,
        "hoehe": tot_h,
        "massenVerteilung": 0.52,
        "lenkGrad": RAKE_DEG,
        "bremsVorn": 0.85,
        "cx": 0.34,
        "stirnflaeche": 0.56,
        "auftriebVorn": -0.08,
        "auftriebHinten": -0.04,
        "fluegelVorn": 0.06,
        "fluegelHinten": 0.02,
        "leerlauf": 1450.0,
        "begrenzer": 16500.0,
        "reifen": {
            "vorn":   {"radius": metrics["front_r"], "breite": metrics["front_w"], "spur": 0.0, "bodenfreiheit": 0.0, "mu": 1.62},
            "hinten": {"radius": metrics["rear_r"],  "breite": metrics["rear_w"],  "spur": 0.0, "bodenfreiheit": 0.0, "mu": 1.68},
        },
        "gefedert": 240.0,
        "feder": {
            "vorn":   {"k": 23500.0, "druck": 1850.0, "zug": 2750.0, "weg": 0.12, "stab": 0.0},
            "hinten": {"k": 29000.0, "druck": 2250.0, "zug": 3200.0, "weg": 0.11, "stab": 0.0},
        },
    }

    fork_parts = [p["name"] for p in tf if p["name"].startswith("SBK_FrontFork_")]

    moto_rig = {
        "rakeDeg":       RAKE_DEG,
        "steerHead":     [round(x, 4) for x in metrics["steer_head"]],
        "frontAxle":     [0.0, metrics["front_r"], metrics["z_front_axle"]],
        "rearAxle":      [0.0, metrics["rear_r"],  metrics["z_rear_axle"]],
        "pelvisPivot":   [round(x, 4) for x in rider_pivots["pelvisPivot"]],
        "torsoPivot":    [round(x, 4) for x in rider_pivots["torsoPivot"]],
        "neckPivot":     [round(x, 4) for x in rider_pivots["neckPivot"]],
        "hipL":          [round(x, 4) for x in rider_pivots["hipL"]],
        "hipR":          [round(x, 4) for x in rider_pivots["hipR"]],
        "shoulderL":     [round(x, 4) for x in rider_pivots["shoulderL"]],
        "elbowL":        [round(x, 4) for x in rider_pivots["elbowL"]],
        "wristL":        [round(x, 4) for x in rider_pivots["wristL"]],
        "shoulderR":     [round(x, 4) for x in rider_pivots["shoulderR"]],
        "elbowR":        [round(x, 4) for x in rider_pivots["elbowR"]],
        "wristR":        [round(x, 4) for x in rider_pivots["wristR"]],
        "forkParts":     fork_parts,
        "frontWheel":    "SBK_Wheel_F",
        "rearWheel":     "SBK_Wheel_R",
        "pelvisPart":    "Rider_Pelvis",
        "torsoPart":     "Rider_Torso",
        "headPart":      "Rider_Head",
        "legLPart":      "Rider_Leg_L",
        "legRPart":      "Rider_Leg_R",
        "upperArmLPart": "Rider_UpperArm_L",
        "forearmLPart":  "Rider_Forearm_L",
        "upperArmRPart": "Rider_UpperArm_R",
        "forearmRPart":  "Rider_Forearm_R",
    }

    livree = {
        "paint": TEX_FILES["paint_corse"],
        "neutral": TEX_FILES["paint_corse"],
        "list": [
            {"id": "corse",     "name": "Rosso Corse #74",      "tex": TEX_FILES["paint_corse"],     "vorschau": "vorschau.webp"},
            {"id": "tricolore", "name": "Tricolore Carbon #11", "tex": TEX_FILES["paint_tricolore"], "vorschau": "vorschau_tricolore.webp"},
            {"id": "bianco",    "name": "Bianco Corsa #21",     "tex": TEX_FILES["paint_bianco"],    "vorschau": "vorschau_bianco.webp"},
        ],
    }

    vr_eye = rider_pivots["vr_eye"]
    common = {
        "name": "Valenti Corse V4 RR",
        "kennung": "superbike_v4",
        "motorrad": True,
        "moto": moto_rig,
        "quelle": (
            "WSBK/MotoGP-Superbike-Umbau in Blender 5.3 (tools/blender_superbike_v4.py) auf Basis von "
            "roy.3dartist (Sketchfab 47f87e3d70f644289e34cbff91255d0c, CC BY 4.0) & "
            "asset_for_games (Sketchfab e4e97df9865d466c8359fbb23e757308, CC BY 4.0), markenfrei"
        ),
        "lizenz": "CC BY 4.0 (siehe LIZENZ.txt)",
        "koordinaten": "m; +x links, +y oben, +z vorn",
        "schritt": 32,
        "schatten": "shadow.png",
        "lichter": {
            "front": [[ 0.125, 0.725,  0.785, 0.065], [-0.125, 0.725,  0.785, 0.065]],
            "rueck": [[ 0.080, 0.960, -0.735, 0.055], [-0.080, 0.960, -0.735, 0.055]],
            "brems": [[ 0.080, 0.960, -0.735, 0.085], [-0.080, 0.960, -0.735, 0.085]],
        },
        "haube": {"vor": 0.36, "hoch": 1.12},
        "glas": {"alpha": 0.28, "tint": [0.58, 0.65, 0.76], "glanz": 0.96},
        "physik": physik,
        "perf": "auto_perf",
        "livree": livree,
        "steckbrief": {
            "jahr": 2024,
            "klasse": "Rennmotorrad / WSBK Superbike",
            "motor": "998 cm³ 90°-V4 Desmo, 240 PS @ 15.500/min",
            "antrieb": "Kette · 6-Gang Quickshifter · 193 kg",
            "gewicht": "193 kg (+ Fahrer)",
            "charakter": "Italienisches WSBK-Superbike mit 90°-V4, Öhlins-USD-Gabel, Einarmschwinge, Race-Slicks & 9-teilig animiertem MotoGP-Fahrer",
        },
        "vr_eye": [round(x, 4) for x in vr_eye],
        "cockpitFov": 72,
        "cockpitAusblenden": list(COCKPIT_HIDE_PARTS),
    }

    with open(os.path.join(OUT_DIR, "auto.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(dict(common, ecken=int(len(Ef)), indizes=int(len(If)), indexAb=int(Ef.nbytes), teile=tf), f, ensure_ascii=False, indent=1)
    with open(os.path.join(OUT_DIR, "auto_perf.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(dict(common, ecken=int(len(Ep)), indizes=int(len(Ip)), indexAb=int(Ep.nbytes), teile=tp), f, ensure_ascii=False, indent=1)

    bin_kompakt.ordner(OUT_DIR, zurueck=False)

    # Crisp soft contact shadow texture (`shadow.png`)
    im = Image.new("RGBA", (128, 512), (0, 0, 0, 0))
    ImageDraw.Draw(im).rounded_rectangle([26, 20, 102, 492], radius=34, fill=(0, 0, 0, 215))
    im.filter(ImageFilter.GaussianBlur(14)).save(os.path.join(OUT_DIR, "shadow.png"))

    # Attribution license (`LIZENZ.txt`)
    with open(os.path.join(OUT_DIR, "LIZENZ.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write(
            "Valenti Corse V4 RR (superbike_v4) — Markenfreies WSBK/MotoGP V4-Rennmotorrad + 3D-Rennfahrer\n"
            "==============================================================================================\n\n"
            "Dieses OmegaSim-Fahrzeug basiert auf zwei CC-BY-4.0-Modellen von Sketchfab,\n"
            "umgebaut, entmarktet und fuer Rennstrecken-Spezifikation aufbereitet in Blender 5.3\n"
            "(tools/blender_superbike_v4.py):\n\n"
            "1. Superbike-Basis:\n"
            "   Titel:  Race Superbike V4\n"
            "   Autor:  roy.3dartist\n"
            "   Quelle: https://sketchfab.com/3d-models/47f87e3d70f644289e34cbff91255d0c\n"
            "   Lizenz: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)\n"
            "   Aenderungen: Auf exakt 1,469 m Radstand & OmegaSim-Koordinaten normiert, Kennzeichenhalter\n"
            "   und Heckblinker fuer reine Rennheck-Silhouette entfernt, alle Markenlogos vollstaendig\n"
            "   entfernt und durch 3 markenfreie 2048px WSBK-Rennlackierungen ersetzt, lenkbare USD-Gabel,\n"
            "   rotierende Slick-Raeder, CNC-Rennrasten & dediziertes Helm-POV-Cockpit mit Live-TFT-Display.\n\n"
            "2. 3D-Rennfahrer:\n"
            "   Titel:  race driver\n"
            "   Autor:  asset_for_games\n"
            "   Quelle: https://sketchfab.com/3d-models/e4e97df9865d466c8359fbb23e757308\n"
            "   Lizenz: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)\n"
            "   Aenderungen: Texturen bereinigt (moderne WSBK-Lederkombi, Knieschleifer, Carbon-Stiefel,\n"
            "   Iridium-Visier, Rennhandschuhe), per 83-Knochen-IK tief in Superbike-Rennhaltung auf\n"
            "   Rennsitz, hohe Rasten & tiefe Stummellenker posiert und in 9 animierte Koerperteile getrennt.\n"
        )

    print(f"SBK EXPORT (auto):      {len(Ef)} verts, {tris_full} tris, {len(tf)} parts")
    print(f"SBK EXPORT (auto_perf): {len(Ep)} verts, {tris_perf} tris, {len(tp)} parts [k16]")
    for p in tf:
        print(f"   PART {p['name']:24s} rolle={p['rolle']:16s} v={p['ecken']:5d} t={p['indizes']//3:5d} tex={p['tex']}")
    return {"auto_verts": int(len(Ef)), "auto_tris": int(tris_full), "perf_verts": int(len(Ep)), "perf_tris": int(tris_perf)}


# =============================================================================
# 8. STUDIO AUDIT RENDERING (4-ANGLE + LIVERIES + HELMET POV CONTACT SHEET)
# =============================================================================
def _look_at(obj, tgt):
    obj.rotation_euler = (Vector(tgt) - obj.location).to_track_quat("-Z", "Y").to_euler()


def _setup_studio(samples=24):
    scene = bpy.context.scene
    dev = cycles_utils.setup_cycles(scene, samples=samples, use_denoise=True, prefer_gpu=True)
    scene.cycles.max_bounces = 6
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = -0.10

    world = bpy.data.worlds.new("SBKStudio")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (0.24, 0.27, 0.32, 1.0)
    bg.inputs["Strength"].default_value = 0.90
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    for name, loc, tgt, en, sx, sy in (
        ("Top",   ( 0.0,  0.0, 4.6), (0.0, 0.0, 0.65), 260, 3.0, 5.0),
        ("KeyFL", (-4.0,  3.6, 3.0), (0.0, 0.1, 0.65), 280, 3.8, 2.8),
        ("RimR",  ( 3.8, -3.4, 2.6), (0.0,-0.2, 0.65), 230, 4.0, 2.6),
        ("FillR", ( 3.6,  3.0, 2.2), (0.0, 0.0, 0.65), 170, 3.4, 2.4),
    ):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.shape = "ELLIPSE"
        ld.energy = en
        ld.size = sx
        ld.size_y = sy
        lo = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(lo)
        lo.location = loc
        _look_at(lo, tgt)

    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=4, y_segments=4, size=14.0)
    me = bpy.data.meshes.new("Floor")
    bm.to_mesh(me)
    bm.free()
    fm = bpy.data.materials.new("FloorMat")
    fm.use_nodes = True
    fb = fm.node_tree.nodes.get("Principled BSDF")
    fb.inputs["Base Color"].default_value = (0.14, 0.16, 0.19, 1.0)
    fb.inputs["Roughness"].default_value = 0.34
    cb_spec.link_obj("Floor", me, mat=fm, smooth=False)

    cd = bpy.data.cameras.new("Cam")
    cam = bpy.data.objects.new("Cam", cd)
    scene.collection.objects.link(cam)
    scene.camera = cam
    return scene, cam, cd, dev


def _shoot(scene, cam, cd, path, loc, tgt, lens=54.0, w=840, h=525, samples=24, ortho=False, ortho_scale=2.75):
    scene.render.resolution_x = w
    scene.render.resolution_y = h
    scene.cycles.samples = samples
    cd.type = "ORTHO" if ortho else "PERSP"
    if ortho:
        cd.ortho_scale = ortho_scale
    else:
        cd.lens = lens
    cam.location = loc
    _look_at(cam, tgt)
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def render_audit_sheet(bike_objs, rider_objs, ck_objs, mats, tex_paths, vr_eye, out_jpg, samples=20):
    """Render a crisp 6-panel studio audit contact sheet (4 exterior angles + alternate liveries + Helmet POV!)."""
    out_dir = os.path.dirname(os.path.abspath(out_jpg))
    os.makedirs(out_dir, exist_ok=True)
    scene, cam, cd, dev = _setup_studio(samples=samples)

    # Hide cockpit overlay objects during exterior shots
    for o in ck_objs:
        o.hide_render = True

    shots = []
    # 1. Front 3/4 Rosso Corse #74 + MotoGP Rider (checks nose #74, fairing, gold forks, rider tuck!)
    p1 = os.path.join(out_dir, "_sbk_01_front34.png")
    _shoot(scene, cam, cd, p1, (-2.65, 2.55, 1.32), (0.0, 0.05, 0.72), lens=54.0, samples=samples)
    shots.append((p1, "1. Front 3/4 — Rosso Corse #74 + 9-Part MotoGP Rider"))

    # 2. Rear 3/4 Rosso Corse #74 + Rider (checks razor-sharp MotoGP tail ZERO plate stalk, single-sided swingarm, boots on rearsets!)
    p2 = os.path.join(out_dir, "_sbk_02_rear34.png")
    _shoot(scene, cam, cd, p2, (-2.55, -2.65, 1.32), (0.0, -0.08, 0.72), lens=54.0, samples=samples)
    shots.append((p2, "2. Rear 3/4 — Clean MotoGP Tail (No Plate Stalk), Boots on Rearsets"))

    # 3. Dead-On Side Ortho (checks 1.469m wheelbase, pelvis in saddle, hands locked on low clip-ons, knee tuck!)
    p3 = os.path.join(out_dir, "_sbk_03_side_ortho.png")
    _shoot(scene, cam, cd, p3, (-5.2, 0.0, 0.74), (0.0, 0.0, 0.74), ortho=True, ortho_scale=2.72, samples=samples)
    shots.append((p3, "3. Side Ortho — Aggressive MotoGP Tuck, Hands on Clip-Ons, Rearsets"))

    # 4. Naked Bike Right 3/4 Close-Up in Tricolore Carbon #11 (checks ZERO brand logos, ZERO holes, non-mirrored right-side decals!)
    for ro in rider_objs:
        ro.hide_render = True
    _set_paint(mats, tex_paths["paint_tricolore"])
    p4 = os.path.join(out_dir, "_sbk_04_tricolore_naked.png")
    _shoot(scene, cam, cd, p4, (2.45, 2.10, 1.12), (0.0, 0.02, 0.62), lens=56.0, samples=samples)
    shots.append((p4, "4. Tricolore Carbon #11 (Right 3/4 Naked — Non-Mirrored, Zero Logos)"))

    # 5. Bianco Corsa #21 Front 3/4 + Rider
    for ro in rider_objs:
        ro.hide_render = False
    _set_paint(mats, tex_paths["paint_bianco"])
    p5 = os.path.join(out_dir, "_sbk_05_bianco21.png")
    _shoot(scene, cam, cd, p5, (-2.65, 2.50, 1.32), (0.0, 0.05, 0.72), lens=54.0, samples=samples)
    shots.append((p5, "5. Bianco Corsa #21 — Pearl White / Crimson / Gold + Rider"))

    # 6. First-Person Helmet POV (hide `cockpitAusblenden`, show `cockpit.bin` clip-ons, LIVE TFT & fairing mirrors, keep windscreen!)
    _set_paint(mats, tex_paths["paint_corse"])
    hide_set = set(COCKPIT_HIDE_PARTS)
    for o in bike_objs + rider_objs:
        o.hide_render = (o.name in hide_set)
    for o in ck_objs:
        o.hide_render = False
    p6 = os.path.join(out_dir, "_sbk_06_helmet_pov.png")
    eye = tuple(cb_spec.to_bl((0.0, vr_eye[1] - 0.02, vr_eye[2] - 0.09)))
    tgt = tuple(cb_spec.to_bl((0.0, 0.96, 0.62)))
    _shoot(scene, cam, cd, p6, eye, tgt, lens=22.0, samples=samples)
    shots.append((p6, "6. Helmet POV — Clip-Ons, Live Race TFT, Smoked Windscreen & Mirrors"))

    # Stitch 2x3 contact sheet!
    tw, th, cap_h, pad, hdr_h = 840, 525, 32, 14, 54
    sw = pad + 2 * (tw + pad)
    sh = hdr_h + pad + 3 * (th + cap_h + pad)
    sheet = Image.new("RGB", (sw, sh), (18, 20, 24))
    dr = ImageDraw.Draw(sheet)
    fh = _font(26, bold=True)
    fc = _font(18, bold=False)
    dr.rectangle([0, 0, sw, hdr_h], fill=(28, 32, 40))
    dr.text((18, 12), "VALENTI CORSE V4 RR (superbike_v4) — AAA CYCLES & MOTOGP RIDER AUDIT", fill=(242, 246, 252), font=fh)
    for idx, (fp, cap) in enumerate(shots):
        r, c = idx // 2, idx % 2
        x0, y0 = pad + c * (tw + pad), hdr_h + pad + r * (th + cap_h + pad)
        if os.path.isfile(fp):
            sheet.paste(Image.open(fp).convert("RGB").resize((tw, th), Image.Resampling.LANCZOS), (x0, y0))
        dr.rectangle([x0, y0 + th, x0 + tw, y0 + th + cap_h], fill=(30, 34, 42))
        dr.text((x0 + 12, y0 + th + 6), cap, fill=(230, 234, 240), font=fc)
    sheet.save(out_jpg, "JPEG", quality=92, optimize=True)
    print(f"Rendered Superbike V4 audit sheet ({dev}) -> {out_jpg}")


# =============================================================================
# 9. MAIN ENTRYPOINT
# =============================================================================
def main():
    t0 = time.perf_counter()
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--audit-jpg", default="")
    ap.add_argument("--samples", type=int, default=20)
    args = ap.parse_args(argv)

    cycles_utils.clear_scene()
    tex_paths = generate_all_textures(OUT_DIR)
    mats = _build_materials(tex_paths)

    bike_objs, m_norm, metrics = build_superbike(mats)
    rider_objs, rider_pivots = build_superbike_rider(mats)
    all_objs = bike_objs + rider_objs
    export_omegasim(all_objs, metrics, rider_pivots)

    ck_objs = build_cockpit_scene(mats, m_norm, metrics)
    export_cockpit(ck_objs, metrics, rider_pivots["vr_eye"])

    if args.audit_jpg:
        render_audit_sheet(bike_objs, rider_objs, ck_objs, mats, tex_paths, rider_pivots["vr_eye"], args.audit_jpg, samples=args.samples)

    print(f"Valenti Corse V4 RR (`superbike_v4`) master pipeline complete in {time.perf_counter() - t0:.1f}s")


if __name__ == "__main__":
    main()
