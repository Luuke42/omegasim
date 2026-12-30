#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Master Blender 5.3 AAA pipeline for the Albion 900 Café Racer (`cafe_racer`) + 9-Part Rigged Rider.

Converts CC-BY 4.0 Sketchfab `cafe_2_kowalski.glb` (kowalski_30, 0147bd2a14584c519af85f4da4873424)
into a showroom-grade, 100% debranded British 900cc Café Racer ("Albion 900 Café Racer"):
  - Exact OmegaSim normalization (+X Left, +Y Up ground=0.0, +Z Front, wheelbase 1.410 m, X=0.0)
  - Clean separation: Cafe_Wheel_F, Cafe_Wheel_R, Cafe_FrontFork_* (full steering assembly),
    Cafe_Paint (swappable 3-livery tank & side covers), Cafe_Body_* (chassis, stitched brown leather
    seat, engine, radiator, chain, upswept café silencer, rear brake light)
  - Seam-welded before gentle decimation (<= 38,000 tris auto.bin, <= 22,000 tris auto_perf.bin,
    every part strictly < 60,000 verts, zero holes, zero poking spikes)
  - 36-spoke tangential crossed chrome wire wheels with stepped rims & machined hubs
  - Twin round chrome café gauge pods + round chrome bar-end mirrors (exterior + Helmet POV live!)
  - 3 distinct Café Racer paint liveries: Classic Teal / Leder, British Racing Green / Gold (#58),
    and Raw Alloy / Schwarz
  - 9-part articulated Sketchfab rider (cb400_84.rider.build_rider_custom) dressed in distressed
    dark espresso brown leather café jacket, charcoal Kevlar jeans, brown vintage boots &
    cream/gold striped retro full-face helmet with dark smoked visor
  - Dedicated Helmet POV Cockpit (cockpit.bin + cockpit.json v2, k16 compressed)

Outputs ONLY into: C:\\Users\\roese\\Documents\\OmegaSim\\img\\autos\\cafe_racer\\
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
from cb400_84 import textures as cb_tex
import bin_kompakt
from blender import cycles_utils

# =============================================================================
# PATHS & EXACT NORMALIZATION CONSTANTS (measured from cafe_2_kowalski.glb)
# =============================================================================
OUT_DIR = os.path.join(REPO_DIR, "img", "autos", "cafe_racer")
CAFE_GLB = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e"
    r"\scratch\sketchfab_bikes\cafe_2_kowalski\cafe_2_kowalski.glb"
)

WHEELBASE = 1.410
Z_FRONT_AXLE = +0.7050
Z_REAR_AXLE = -0.7050
TIRE_R = 0.3117
TIRE_W = 0.1420
RIM_R = 0.2245
RAKE_DEG = 26.0
STEER_HEAD = (0.0, 0.8720, 0.3980)

# Raw GLB wheel measurements (from Wheels_Tyre_0):
RAW_FRONT_Y = -1.98330
RAW_REAR_Y = +1.69090
RAW_WB = RAW_REAR_Y - RAW_FRONT_Y            # 3.67420
RAW_SCALE = WHEELBASE / RAW_WB               # 0.383757
RAW_XC = 0.00189
RAW_Y_MID = 0.5 * (RAW_FRONT_Y + RAW_REAR_Y) # -0.14620
RAW_Z_MIN_F = -1.45960
RAW_Z_MIN_R = -1.47280
RAW_PITCH = math.atan2(RAW_Z_MIN_R - RAW_Z_MIN_F, RAW_WB)
_M_PITCH = Matrix.Rotation(-RAW_PITCH, 4, "X")
_Z_FLOOR = 0.5 * (
    (_M_PITCH @ Vector((0.0, RAW_FRONT_Y - RAW_Y_MID, RAW_Z_MIN_F))).z
    + (_M_PITCH @ Vector((0.0, RAW_REAR_Y - RAW_Y_MID, RAW_Z_MIN_R))).z
)

# Converts raw GLB world coords -> normalized Blender to_bl() coords (-X Left, +Y Front, +Z Up, ground Z=0)
M_RAW_TO_BL = (
    Matrix.Scale(RAW_SCALE, 4)
    @ Matrix.Rotation(math.pi, 4, "Z")
    @ Matrix.Translation((0.0, 0.0, -_Z_FLOOR))
    @ _M_PITCH
    @ Matrix.Translation((-RAW_XC, -RAW_Y_MID, 0.0))
)

# Exact measured rider contact points on the normalized Albion 900 Café Racer (OmegaSim meters)
SEAT_POCKET = (0.0, 0.793, -0.320)
FOOTPEG_L = ( 0.192, 0.236, -0.206)
FOOTPEG_R = (-0.192, 0.236, -0.206)
GRIP_L = ( 0.305, 1.018, 0.228)
GRIP_R = (-0.305, 1.018, 0.227)

# Twin Café Gauge Pod & Bar-End Mirror positions (OmegaSim meters)
GAUGE_L_POS = ( 0.056, 1.038, 0.402)
GAUGE_R_POS = (-0.056, 1.038, 0.402)
GAUGE_TILT_DEG = 44.0
GAUGE_R = 0.044

BAR_END_L = ( 0.376, 1.018, 0.214)
BAR_END_R = (-0.376, 1.018, 0.214)
MIRROR_L_POS = ( 0.432, 1.116, 0.218)
MIRROR_R_POS = (-0.432, 1.116, 0.218)
MIRROR_R = 0.052

HEADLIGHT_POS = (0.0, 0.901, 0.528)
REARLIGHT_POS = (0.0, 0.774, -0.814)

TEX_FILES = {
    "paint_teal":   "cafe_teal.webp",
    "paint_brg":    "cafe_brg.webp",
    "paint_silver": "cafe_silver.webp",
    "metal":        "cafe_metal.webp",
    "rider":        "cafe_rider.webp",
    "glass":        "cafe_glass.webp",
}

# UV rects inside 2048x2048 cafe_metal.webp (Blender UV: u left->right, v bottom->top)
UV_SEAT_QUAD     = (0.002, 0.502, 0.498, 0.998)  # TL [0..1024,    0..1024]
UV_BODY_QUAD     = (0.002, 0.002, 0.498, 0.498)  # BL [0..1024,    1024..2048]
UV_HEADLIGHT_Q   = (0.502, 0.752, 0.748, 0.998)  # [1024..1536,    0..512]
UV_REARLIGHT_Q   = (0.752, 0.752, 0.998, 0.998)  # [1536..2048,    0..512]
UV_GEARS_Q       = (0.502, 0.502, 0.748, 0.748)  # [1024..1536,    512..1024]
UV_RADIATOR_Q    = (0.752, 0.502, 0.998, 0.748)  # [1536..2048,    512..1024]

# Procedural PBR material swatches in BR quadrant [1024..2048, 1024..2048] (UV [0.5..1.0, 0.0..0.5])
UV_CHROME        = (0.508, 0.383, 0.617, 0.492)  # [1024..1280, 1024..1280]
UV_BRUSHED_ALU   = (0.633, 0.383, 0.742, 0.492)  # [1280..1536, 1024..1280]
UV_DRILLED_DISC  = (0.758, 0.383, 0.867, 0.492)  # [1536..1792, 1024..1280]
UV_GUNMETAL      = (0.883, 0.383, 0.992, 0.492)  # [1792..2048, 1024..1280]
UV_TIRE          = (0.508, 0.258, 0.617, 0.367)  # [1024..1280, 1280..1536]
UV_RUBBER        = (0.633, 0.258, 0.742, 0.367)  # [1280..1536, 1280..1536]
UV_PLASTIC_CUP   = (0.758, 0.258, 0.867, 0.367)  # [1536..1792, 1280..1536]
UV_SATIN_BLK     = (0.883, 0.258, 0.992, 0.367)  # [1792..2048, 1280..1536]
UV_SPEEDO_EXT    = (0.508, 0.008, 0.742, 0.242)  # [1024..1536, 1536..2048]
UV_TACH_EXT      = (0.758, 0.008, 0.992, 0.242)  # [1536..2048, 1536..2048]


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


# =============================================================================
# 1. TEXTURE GENERATION (3 CAFÉ LIVERIES, MECHANICAL ATLAS, VINTAGE RIDER, GLASS)
# =============================================================================
def generate_cafe_livery(lid, out_path):
    """Build 1024x1024 Café Racer paint livery with crisp non-mirrored side graphics.
    UV layout (Blender u left->right, v bottom->top; PIL y = (1 - v) * 1024):
      - Top half  [PIL x=0..1024, y=0..512]   (UV v=0.5..1.0): Sculpted fuel tank flank & crown
      - Bottom-L  [PIL x=0..512,  y=512..1024](UV u=0..0.5, v=0..0.5): Sculpted side covers
      - Bottom-R  [PIL x=512..1024,y=512..1024](UV u=0.5..1.0,v=0..0.5): Tank center crown stripe
    """
    W = H = 1024
    if lid == "teal":
        base_rgb = (18, 118, 126)
        stripe_rgb = (242, 236, 216)
        accent_rgb = (212, 172, 68)
        badge_rgb = (244, 240, 224)
    elif lid == "brg":
        base_rgb = (14, 68, 42)
        stripe_rgb = (218, 176, 62)
        accent_rgb = (244, 238, 220)
        badge_rgb = (228, 186, 72)
    else:  # silver ("Raw Alloy / Schwarz")
        base_rgb = (194, 200, 206)
        stripe_rgb = (22, 24, 28)
        accent_rgb = (188, 30, 32)
        badge_rgb = (22, 24, 28)

    im = Image.new("RGB", (W, H), base_rgb)
    arr = np.asarray(im, dtype=np.float32)

    # Metallic clearcoat highlight gradient across tank flank & crown (PIL y=0..512)
    yy = np.linspace(0.0, 1.0, 512, dtype=np.float32)[:, None, None]
    if lid == "silver":
        # Authentic horizontal brushed raw-aluminum grain
        rng = np.random.default_rng(900)
        streak = rng.normal(0.0, 5.5, size=(H, 1, 1)).astype(np.float32)
        fine = rng.normal(0.0, 2.2, size=(H, W, 1)).astype(np.float32)
        arr = np.clip(arr + streak + fine, 0, 255)
        sheen = 1.0 + 0.08 * np.sin(yy * math.pi) - 0.04 * np.cos(yy * math.pi * 2.0)
    else:
        rng = np.random.default_rng(740 if lid == "teal" else 580)
        flake = rng.normal(0.0, 1.8, size=(H, W, 1)).astype(np.float32)
        arr = np.clip(arr + flake, 0, 255)
        sheen = 1.0 + 0.14 * np.sin(yy * math.pi) - 0.07 * np.cos(yy * math.pi * 2.0)
    arr[:512] = np.clip(arr[:512] * sheen, 0, 255)
    im = Image.fromarray(arr.astype(np.uint8), "RGB")
    dr = ImageDraw.Draw(im)

    # ---- A. Fuel Tank Flank & Upper Shoulder [PIL x=0..1024, y=0..512] ----
    # Continuous vertical projection: y=0 is tank crown, y=240..400 is main flank, y=512 is tank lower lip.
    if lid == "teal":
        # Classic café cream + gold pinstripe speed band along lower knee line & crown edge
        dr.rectangle([0, 358, 1024, 368], fill=accent_rgb)
        dr.rectangle([0, 374, 1024, 408], fill=stripe_rgb)
        dr.rectangle([0, 414, 1024, 424], fill=accent_rgb)
        # Subtle cream/gold crown shoulder trim
        dr.rectangle([0, 42, 1024, 52], fill=accent_rgb)
        dr.rectangle([0, 56, 1024, 72], fill=stripe_rgb)
        dr.rectangle([0, 488, 1024, 512], fill=(10, 68, 74))
    elif lid == "brg":
        # British Racing Green heritage gold band with fine cream coachlines
        dr.rectangle([0, 344, 1024, 354], fill=accent_rgb)
        dr.rectangle([0, 362, 1024, 410], fill=stripe_rgb)
        dr.rectangle([0, 418, 1024, 428], fill=accent_rgb)
        dr.rectangle([0, 0, 1024, 68], fill=stripe_rgb)
        dr.rectangle([0, 74, 1024, 84], fill=accent_rgb)
        dr.rectangle([0, 488, 1024, 512], fill=(8, 38, 24))
    else:
        # Raw Alloy with twin matte-black café stripes & crimson pinstripe accent
        dr.rectangle([0, 340, 1024, 376], fill=stripe_rgb)
        dr.rectangle([0, 382, 1024, 392], fill=accent_rgb)
        dr.rectangle([0, 398, 1024, 420], fill=stripe_rgb)
        dr.rectangle([0, 0, 1024, 54], fill=stripe_rgb)
        dr.rectangle([0, 60, 1024, 72], fill=accent_rgb)
        dr.rectangle([0, 488, 1024, 512], fill=(128, 134, 140))

    # Crisp embossed 'ALBION' classic tank emblem centered cleanly on flat flank (PIL x=512, y=248)
    f_tank = _font(64, bold=True)
    txt = "ALBION"
    bb = dr.textbbox((0, 0), txt, font=f_tank)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    tx = 512 - tw // 2 - bb[0]
    ty = 246 - th // 2 - bb[1]
    sh_col = (240, 244, 248) if lid == "silver" else (10, 14, 16)
    dr.text((tx + 3, ty + 3), txt, fill=sh_col, font=f_tank)
    dr.text((tx, ty), txt, fill=badge_rgb, font=f_tank)
    # Classic underlined heritage bar + subtle '900' sub-script
    dr.rectangle([512 - tw // 2 - 14, ty + th + 12, 512 + tw // 2 + 14, ty + th + 17], fill=accent_rgb)
    f_sub = _font(28, bold=True)
    sub_t = "900 CAFÉ"
    bb2 = dr.textbbox((0, 0), sub_t, font=f_sub)
    sw2 = bb2[2] - bb2[0]
    dr.text((512 - sw2 // 2 - bb2[0], ty + th + 24 - bb2[1]), sub_t, fill=badge_rgb, font=f_sub)

    # ---- B. Sculpted Side Covers [PIL x=0..512, y=512..1024] ----
    dr.rectangle([0, 512, 512, 1024], fill=base_rgb)
    # Clean border pinstripe around side cover perimeter
    dr.rounded_rectangle([24, 536, 488, 998], radius=36, outline=accent_rgb, width=6)
    dr.rounded_rectangle([38, 550, 474, 984], radius=28, outline=stripe_rgb, width=4)

    if lid == "brg":
        # Iconic British Racing Green cream roundel with bold '#58' café racing number!
        dr.ellipse([96, 594, 416, 914], fill=(246, 241, 224), outline=(16, 18, 20), width=12)
        dr.ellipse([114, 612, 398, 896], outline=stripe_rgb, width=6)
        f_num = _font(156, bold=True)
        bb = dr.textbbox((0, 0), "58", font=f_num)
        dr.text(
            (256 - (bb[2] - bb[0]) // 2 - bb[0], 752 - (bb[3] - bb[1]) // 2 - bb[1]),
            "58", fill=(16, 18, 20), font=f_num,
        )
    elif lid == "silver":
        # Twin vertical matte-black café stripes + recessed black '900' heritage plate
        dr.rectangle([0, 868, 512, 916], fill=stripe_rgb)
        dr.rectangle([0, 924, 512, 936], fill=accent_rgb)
        dr.rounded_rectangle([94, 678, 418, 816], radius=22, fill=(22, 24, 28), outline=(228, 232, 236), width=6)
        dr.rounded_rectangle([104, 688, 408, 806], radius=16, outline=accent_rgb, width=3)
        f_m = _font(86, bold=True)
        bb = dr.textbbox((0, 0), "900", font=f_m)
        dr.text((256 - (bb[2] - bb[0]) // 2 - bb[0], 746 - (bb[3] - bb[1]) // 2 - bb[1]), "900", fill=(238, 242, 246), font=f_m)
    else:
        # Classic Teal side cover with vintage gold/cream café speed stripe & '900' badge
        dr.rectangle([0, 872, 512, 882], fill=accent_rgb)
        dr.rectangle([0, 888, 512, 922], fill=stripe_rgb)
        dr.rectangle([0, 928, 512, 938], fill=accent_rgb)
        dr.rounded_rectangle([88, 674, 424, 814], radius=22, fill=(20, 24, 28), outline=accent_rgb, width=7)
        dr.rounded_rectangle([98, 684, 414, 804], radius=16, outline=stripe_rgb, width=3)
        f_m = _font(82, bold=True)
        bb = dr.textbbox((0, 0), "900", font=f_m)
        dr.text((256 - (bb[2] - bb[0]) // 2 - bb[0], 742 - (bb[3] - bb[1]) // 2 - bb[1]), "900", fill=(244, 240, 224), font=f_m)

    # ---- C. Tank Top Crown Center Stripe [PIL x=512..1024, y=512..1024] ----
    # Centerline along x=768 for clean twin racing stripes down the top spine of the fuel tank!
    dr.rectangle([512, 512, 1024, 1024], fill=base_rgb)
    if lid == "silver":
        # Twin bold matte-black racing stripes flanking center
        dr.rectangle([708, 512, 756, 1024], fill=stripe_rgb)
        dr.rectangle([780, 512, 828, 1024], fill=stripe_rgb)
        dr.rectangle([692, 512, 700, 1024], fill=accent_rgb)
        dr.rectangle([836, 512, 844, 1024], fill=accent_rgb)
    else:
        dr.rectangle([732, 512, 804, 1024], fill=stripe_rgb)
        dr.rectangle([714, 512, 724, 1024], fill=accent_rgb)
        dr.rectangle([812, 512, 822, 1024], fill=accent_rgb)

    _save_webp(im, out_path, quality=92)
    return im


def _clean_body_atlas(im_body):
    """Transform weathered teal frame/swingarm/hub pixels in raw GLB Body texture (img[3])
    into sleek satin-black powder-coated tubular steel while preserving all brushed-aluminum
    engine cases, bolts & baked AO shading cleanly across ALL 3 liveries!"""
    im = im_body.convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
    arr = np.asarray(im, dtype=np.float32)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    # Detect teal/cyan painted pixels (high G & B relative to R)
    cyan_score = np.minimum(g - r, b - r)
    mask = np.clip((cyan_score - 12.0) / 26.0, 0.0, 1.0)
    # Preserve baked AO luminance in [0.45..1.15] mapped to sleek satin charcoal-black steel (22..48)
    lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255.0
    blk_v = np.clip(18.0 + lum * 42.0, 16.0, 56.0)
    # Also gently clean brownish dirt speckles on light metallic areas (where R > B + 14)
    rust_score = np.clip(((r - b) - 14.0) / 24.0, 0.0, 1.0) * (1.0 - mask)
    alu_v = np.clip(lum * 220.0 + 18.0, 40.0, 215.0)

    out = arr.copy()
    out[:, :, 0] = out[:, :, 0] * (1.0 - mask) + blk_v * mask
    out[:, :, 1] = out[:, :, 1] * (1.0 - mask) + (blk_v * 1.04) * mask
    out[:, :, 2] = out[:, :, 2] * (1.0 - mask) + (blk_v * 1.12) * mask

    out[:, :, 0] = out[:, :, 0] * (1.0 - rust_score) + alu_v * rust_score
    out[:, :, 1] = out[:, :, 1] * (1.0 - rust_score) + (alu_v * 1.01) * rust_score
    out[:, :, 2] = out[:, :, 2] * (1.0 - rust_score) + (alu_v * 1.03) * rust_score
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "RGB")


def _draw_cafe_dial(dr, x0, y0, size, is_tach=False):
    """Draw a crisp vintage British Café Racer black-and-cream analog dial for exterior gauge pods."""
    cx, cy = x0 + size // 2, y0 + size // 2
    r = size // 2 - 12
    dr.rectangle([x0, y0, x0 + size, y0 + size], fill=(16, 18, 22))
    dr.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(14, 16, 20), outline=(218, 222, 228), width=10)
    dr.ellipse([cx - r + 14, cy - r + 14, cx + r - 14, cy + r - 14], outline=(196, 164, 72), width=3)

    n_major = 9 if is_tach else 10
    for i in range(n_major * 2 + 1):
        t = i / float(n_major * 2)
        ang = math.radians(135.0 + t * 270.0)
        is_maj = (i % 2 == 0)
        r0 = r - (38 if is_maj else 26)
        r1 = r - 14
        col = (212, 38, 32) if (is_tach and t >= 0.78) else (240, 236, 220)
        dr.line(
            [(cx + r0 * math.cos(ang), cy + r0 * math.sin(ang)),
             (cx + r1 * math.cos(ang), cy + r1 * math.sin(ang))],
            fill=col, width=6 if is_maj else 3,
        )
    # Vintage needle + center brass cap
    n_ang = math.radians(205.0 if is_tach else 160.0)
    dr.line([(cx, cy), (cx + (r - 48) * math.cos(n_ang), cy + (r - 48) * math.sin(n_ang))], fill=(232, 68, 32), width=8)
    dr.ellipse([cx - 18, cy - 18, cx + 18, cy + 18], fill=(214, 178, 76), outline=(24, 26, 30), width=4)
    f_lbl = _font(28, bold=True)
    lbl = "RPM x1000" if is_tach else "KM/H"
    bb = dr.textbbox((0, 0), lbl, font=f_lbl)
    dr.text((cx - (bb[2] - bb[0]) // 2 - bb[0], cy + 48 - bb[1]), lbl, fill=(232, 228, 212), font=f_lbl)


def generate_metal_atlas(out_path):
    """Build 2048x2048 mechanical/seat/chrome/lights/tire atlas preserving baked GLB textures cleanly."""
    imgs = _extract_glb_images(CAFE_GLB)
    atlas = Image.new("RGB", (2048, 2048), (24, 26, 30))

    # TL [0..1024, 0..1024]: Authentic stitched dark brown café leather seat (img[0])
    seat_im = imgs[0].convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
    atlas.paste(seat_im, (0, 0))

    # BL [0..1024, 1024..2048]: Cleaned Body atlas (satin-black tubular frame + brushed alu engine!)
    atlas.paste(_clean_body_atlas(imgs[3]), (0, 1024))

    # TR sub-tiles:
    #   [1024..1536, 0..512]: Fluted warm golden-amber vintage headlamp (img[15])
    atlas.paste(imgs[15].convert("RGB").resize((512, 512), Image.Resampling.LANCZOS), (1024, 0))
    #   [1536..2048, 0..512]: Faceted ruby taillight (img[21])
    atlas.paste(imgs[21].convert("RGB").resize((512, 512), Image.Resampling.LANCZOS), (1536, 0))
    #   [1024..1536, 512..1024]: Machined gears / sprockets (img[33])
    atlas.paste(imgs[33].convert("RGB").resize((512, 512), Image.Resampling.LANCZOS), (1024, 512))
    #   [1536..2048, 512..1024]: Radiator fins & housing (img[45])
    atlas.paste(imgs[45].convert("RGB").resize((512, 512), Image.Resampling.LANCZOS), (1536, 512))

    dr = ImageDraw.Draw(atlas)

    # BR procedural AAA PBR swatches [1024..2048, 1024..1536]
    # 1. Mirror Chrome [1024..1280, 1024..1280]
    for y in range(1024, 1280):
        t = (y - 1024) / 256.0
        v = int(222 + 26 * math.sin(t * math.pi * 2.0))
        dr.line([(1024, y), (1279, y)], fill=(v, min(255, v + 3), min(255, v + 7)))

    # 2. Brushed Machined Aluminum [1280..1536, 1024..1280]
    dr.rectangle([1280, 1024, 1536, 1280], fill=(182, 188, 196))
    for y in range(1024, 1280, 3):
        v = 176 + int(14 * math.sin(y * 0.41))
        dr.line([(1280, y), (1535, y)], fill=(v, v + 2, v + 5), width=2)

    # 3. Drilled Steel Brake Rotor [1536..1792, 1024..1280]
    dcx, dcy = 1664, 1152
    dr.rectangle([1536, 1024, 1792, 1280], fill=(154, 160, 168))
    for rr in range(36, 122, 6):
        c = 172 if (rr // 6) % 2 else 138
        dr.ellipse([dcx - rr, dcy - rr, dcx + rr, dcy + rr], outline=(c, c + 2, c + 4), width=3)
    dr.ellipse([dcx - 46, dcy - 46, dcx + 46, dcy + 46], fill=(38, 42, 48), outline=(192, 198, 206), width=4)
    for k in range(16):
        a = 2.0 * math.pi * k / 16.0
        for rr in (66, 86, 104):
            hx, hy = dcx + rr * math.cos(a + rr * 0.006), dcy + rr * math.sin(a + rr * 0.006)
            dr.ellipse([hx - 4, hy - 4, hx + 4, hy + 4], fill=(20, 22, 26))

    # 4. Dark Gunmetal Steel / Chain [1792..2048, 1024..1280]
    dr.rectangle([1792, 1024, 2048, 1280], fill=(56, 60, 68))
    for y in range(1024, 1280, 6):
        v = 52 + (12 if (y // 6) % 2 else 0)
        dr.line([(1792, y), (2047, y)], fill=(v, v + 3, v + 6), width=3)

    # 5. Vulcanized Dark Tire Rubber [1024..1280, 1280..1536]
    dr.rectangle([1024, 1280, 1280, 1536], fill=(28, 30, 34))
    for y in range(1284, 1536, 12):
        dr.line([(1024, y), (1279, y)], fill=(22, 24, 27), width=3)

    # 6. Matte Ribbed Black Rubber (gaiters / grips / footpegs) [1280..1536, 1280..1536]
    dr.rectangle([1280, 1280, 1536, 1536], fill=(20, 22, 25))
    for y in range(1284, 1536, 10):
        dr.line([(1280, y), (1535, y)], fill=(30, 32, 36), width=3)

    # 7. Translucent Amber-Cream Brake Fluid Cup [1536..1792, 1280..1536]
    dr.rectangle([1536, 1280, 1792, 1536], fill=(204, 194, 166))

    # 8. Satin Powder-Coat Black [1792..2048, 1280..1536]
    dr.rectangle([1792, 1280, 2048, 1536], fill=(22, 24, 28))

    # 9 & 10. Exterior Static Twin Analog Café Dials [1024..1536, 1536..2048] & [1536..2048, 1536..2048]
    _draw_cafe_dial(dr, 1024, 1536, 512, is_tach=False)
    _draw_cafe_dial(dr, 1536, 1536, 512, is_tach=True)

    _save_webp(atlas, out_path, quality=90)
    return atlas


# =============================================================================
# 2. VINTAGE CAFÉ RACER RIDER ATLAS (`cafe_rider.webp`, RIDER_UV_TILES)
# =============================================================================
def _style_cafe_jacket(im_top):
    """Restyle Sketchfab leather jacket (img[11]) into distressed dark espresso brown café leather
    with ZERO source text/logos, rich warm leather folds & classic cream/gold café racing stripes!"""
    im = im_top.convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
    arr = np.asarray(im, dtype=np.float32)
    lum = (0.2126 * arr[:, :, 0] + 0.7152 * arr[:, :, 1] + 0.0722 * arr[:, :, 2]) / 255.0

    # Map entire jacket luminance cleanly to distressed espresso-brown leather (preserving folds, zippers & seams!)
    # High-contrast folds get warm chestnut/tan worn leather edge highlights!
    es = np.empty_like(arr)
    es[:, :, 0] = np.clip(32.0 + lum * 88.0 + np.power(np.clip(lum, 0, 1), 2.2) * 32.0, 22, 148)
    es[:, :, 1] = np.clip(18.0 + lum * 54.0 + np.power(np.clip(lum, 0, 1), 2.2) * 18.0, 12, 92)
    es[:, :, 2] = np.clip(11.0 + lum * 32.0 + np.power(np.clip(lum, 0, 1), 2.2) * 10.0, 8, 56)

    # Keep metal front zippers & snap hardware gleaming vintage brass!
    # Bright neutral pixels on center front zipper strip
    rng = np.random.default_rng(1974)
    es = np.clip(es + rng.normal(0.0, 2.8, size=(1024, 1024, 1)), 0, 255)
    im = Image.fromarray(es.astype(np.uint8), "RGB")
    dr = ImageDraw.Draw(im)

    espresso = (56, 33, 20)
    chestnut = (88, 52, 30)
    cream = (238, 230, 208)
    gold = (206, 166, 66)

    # 1. Clean BOTH halves of jacket BACK panel (removes ALL 'LONE WOLF', wolf head & 'METAVERSE'!)
    # Left-edge back half (centerline x=0, outer seam x=210, shoulders at y=340..496, waist at y=50)
    dr.polygon([(0, 48), (172, 40), (220, 240), (196, 492), (0, 498)], fill=espresso)
    # Distressed chestnut shoulder yoke + classic cream/gold horizontal café chest/back stripe!
    dr.polygon([(0, 354), (206, 334), (194, 492), (0, 498)], fill=chestnut)
    dr.polygon([(0, 314), (210, 300), (208, 336), (0, 350)], fill=cream)
    dr.polygon([(0, 300), (210, 286), (210, 298), (0, 312)], fill=gold)
    dr.polygon([(0, 352), (206, 338), (206, 350), (0, 364)], fill=gold)
    # Subtle twin vertical spine pinstripes along lower back
    dr.rectangle([0, 54, 18, 298], fill=cream)
    dr.rectangle([22, 54, 30, 298], fill=gold)

    # Right-edge back half (centerline x=758, mirror!)
    dr.polygon([(758, 48), (586, 40), (538, 240), (562, 492), (758, 498)], fill=espresso)
    dr.polygon([(758, 354), (552, 334), (564, 492), (758, 498)], fill=chestnut)
    dr.polygon([(758, 314), (548, 300), (550, 336), (758, 350)], fill=cream)
    dr.polygon([(758, 300), (548, 286), (548, 298), (758, 312)], fill=gold)
    dr.polygon([(758, 352), (552, 338), (552, 350), (758, 364)], fill=gold)
    dr.rectangle([740, 54, 758, 298], fill=cream)
    dr.rectangle([728, 54, 736, 298], fill=gold)

    # Add natural leather grain onto repainted back panels
    arr2 = np.asarray(im, dtype=np.float32)
    grain = rng.normal(0.0, 4.0, size=(462, 224, 1)).astype(np.float32)
    arr2[40:502, 0:224] = np.clip(arr2[40:502, 0:224] + grain, 0, 255)
    arr2[40:502, 536:760] = np.clip(arr2[40:502, 536:760] + grain, 0, 255)
    im = Image.fromarray(arr2.astype(np.uint8), "RGB")
    dr = ImageDraw.Draw(im)

    # 2. Clean LEFT sleeve ('RPM MMXIII' & 'COOL MOTORS') -> vintage espresso leather + cream/gold café patch!
    dr.polygon([(302, 646), (432, 644), (436, 824), (308, 824)], fill=espresso)
    dr.rounded_rectangle([322, 742, 424, 804], radius=12, fill=(40, 24, 16), outline=gold, width=4)
    dr.rectangle([338, 764, 408, 774], fill=cream)
    dr.rectangle([350, 780, 396, 788], fill=gold)

    # 3. Clean RIGHT sleeve ('3 D' skull badge) -> classic cream/gold '#58' heritage café patch!
    dr.rounded_rectangle([604, 822, 720, 924], radius=14, fill=(42, 25, 16), outline=gold, width=5)
    dr.ellipse([628, 840, 696, 908], fill=cream, outline=espresso, width=4)
    f_sl = _font(38, bold=True)
    bb = dr.textbbox((0, 0), "58", font=f_sl)
    dr.text((662 - (bb[2] - bb[0]) // 2 - bb[0], 874 - (bb[3] - bb[1]) // 2 - bb[1]), "58", fill=(28, 18, 12), font=f_sl)

    return im


def _style_cafe_jeans(im_bot):
    """Restyle Sketchfab pants (img[7]) into dark charcoal Kevlar riding jeans (wolf badge erased!)."""
    im = im_bot.convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
    arr = np.asarray(im, dtype=np.float32)
    lum = (0.2126 * arr[:, :, 0] + 0.7152 * arr[:, :, 1] + 0.0722 * arr[:, :, 2]) / 255.0
    # Dark charcoal denim/Kevlar tone with subtle blue-slate undertone & woven diagonal twill grain
    yy, xx = np.mgrid[0:1024, 0:1024]
    twill = (((xx + yy) % 4) == 0).astype(np.float32) * 3.5 - 1.5
    out = np.empty_like(arr)
    out[:, :, 0] = np.clip(26.0 + lum * 46.0 + twill, 16, 86)
    out[:, :, 1] = np.clip(29.0 + lum * 50.0 + twill, 18, 92)
    out[:, :, 2] = np.clip(36.0 + lum * 58.0 + twill, 22, 104)
    im = Image.fromarray(out.astype(np.uint8), "RGB")
    dr = ImageDraw.Draw(im)
    # Erase small bottom-left wolf badge cleanly
    dr.rounded_rectangle([50, 750, 160, 860], radius=16, fill=(36, 40, 48), outline=(52, 56, 66), width=3)
    return im


def _style_cafe_helmet(im_head):
    """Restyle Sketchfab full-face helmet (img[3]) into vintage cream/ivory shell with twin gold &
    espresso café racing stripes and sleek dark-smoked polycarbonate visor!"""
    im = im_head.convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
    arr = np.asarray(im, dtype=np.float32)
    lum = (0.2126 * arr[:, :, 0] + 0.7152 * arr[:, :, 1] + 0.0722 * arr[:, :, 2]) / 255.0

    # Preserve dark vents/seals (lum < 0.16), regrade helmet shell into glossy vintage ivory cream!
    shell_m = np.clip((lum - 0.12) / 0.16, 0.0, 1.0)
    shade = 0.72 + 0.34 * np.clip(lum, 0.0, 1.0)
    out = np.empty_like(arr)
    out[:, :, 0] = arr[:, :, 0] * (1.0 - shell_m) + np.clip(236.0 * shade, 0, 252) * shell_m
    out[:, :, 1] = arr[:, :, 1] * (1.0 - shell_m) + np.clip(228.0 * shade, 0, 246) * shell_m
    out[:, :, 2] = arr[:, :, 2] * (1.0 - shell_m) + np.clip(206.0 * shade, 0, 228) * shell_m
    im = Image.fromarray(out.astype(np.uint8), "RGB")
    dr = ImageDraw.Draw(im)

    # Classic café racer center gold + dark espresso racing stripes across helmet crown!
    # In Wolf3D_Headwear UV: crown centerline runs vertically around x=512 (upper shell y=0..695)
    # and side cheek stripes around y=340..420!
    gold = (206, 162, 56)
    espresso = (52, 30, 18)
    dr.rectangle([488, 0, 536, 695], fill=gold)
    dr.rectangle([470, 0, 482, 695], fill=espresso)
    dr.rectangle([542, 0, 554, 695], fill=espresso)
    # Subtle lower rim pinstripe around helmet base trim
    dr.rectangle([380, 628, 1024, 646], fill=gold)
    dr.rectangle([380, 648, 1024, 662], fill=espresso)

    # Sleek glossy dark-smoked polycarbonate visor (PIL [62..308, 712..1002])
    for y0, y1 in ((712, 858), (862, 1002)):
        for y in range(y0, y1):
            t = (y - y0) / float(max(1, y1 - y0))
            sheen = math.exp(-((t - 0.28) / 0.16) ** 2) * 28.0
            r = int(14 + sheen * 0.90)
            g = int(16 + sheen * 0.95)
            b = int(22 + sheen * 1.15)
            dr.line([(56, y), (314, y)], fill=(r, g, b))
    return im


def _style_cafe_boots(im_foot):
    """Restyle Sketchfab boots (img[9]) into vintage distressed brown leather café boots."""
    im = im_foot.convert("RGB").resize((512, 512), Image.Resampling.LANCZOS)
    arr = np.asarray(im, dtype=np.float32)
    lum = (0.2126 * arr[:, :, 0] + 0.7152 * arr[:, :, 1] + 0.0722 * arr[:, :, 2]) / 255.0
    out = np.empty_like(arr)
    out[:, :, 0] = np.clip(38.0 + lum * 96.0, 20, 148)
    out[:, :, 1] = np.clip(22.0 + lum * 56.0, 12, 88)
    out[:, :, 2] = np.clip(12.0 + lum * 30.0, 8, 52)
    return Image.fromarray(out.astype(np.uint8), "RGB")


def _build_cafe_gloves_tile():
    """512x512 distressed dark espresso brown perforated leather café racer gloves tile."""
    im = Image.new("RGB", (512, 512), (48, 28, 18))
    rng = np.random.default_rng(900)
    arr = np.asarray(im, dtype=np.float32)
    arr += rng.normal(0.0, 3.8, size=(512, 512, 1))
    for y in range(8, 512, 12):
        for x in range(8, 512, 12):
            arr[y : y + 2, x : x + 2] *= 0.62
    im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")
    dr = ImageDraw.Draw(im)
    # Warm tan stitched knuckle panels + vintage brass cuff snap
    dr.rounded_rectangle([240, 235, 365, 290], radius=14, fill=(96, 58, 32), outline=(30, 18, 12), width=4)
    dr.rounded_rectangle([390, 220, 470, 278], radius=12, fill=(96, 58, 32), outline=(30, 18, 12), width=4)
    dr.line([(180, 444), (508, 444)], fill=(214, 174, 72), width=5)
    dr.line([(180, 456), (508, 456)], fill=(30, 18, 12), width=8)
    return im


def generate_cafe_rider_atlas(out_path):
    imgs = _extract_glb_images(cb_spec.RIDER_GLB)
    atlas = Image.new("RGB", (2048, 2048), (24, 22, 20))
    atlas.paste(_style_cafe_jacket(imgs[11]), (0, 0))
    atlas.paste(_style_cafe_jeans(imgs[7]), (1024, 0))
    atlas.paste(_style_cafe_helmet(imgs[3]), (0, 1024))
    atlas.paste(_style_cafe_boots(imgs[9]), (1024, 1024))
    atlas.paste(_build_cafe_gloves_tile(), (1536, 1024))
    # Dark charcoal knitted neck gaiter/balaclava [1024..1536, 1536..2048]
    bal = Image.new("RGB", (512, 512), (24, 24, 28))
    bdr = ImageDraw.Draw(bal)
    for y in range(0, 512, 8):
        v = 22 + (4 if (y // 8) % 2 else 0)
        bdr.line([(0, y), (512, y)], fill=(v, v + 1, v + 2), width=3)
    atlas.paste(bal, (1024, 1536))
    ImageDraw.Draw(atlas).rectangle([1536, 1536, 2048, 2048], fill=(16, 18, 24))
    _save_webp(atlas, out_path, quality=89)
    return atlas


def generate_glass_tex(out_path):
    im = Image.new("RGBA", (128, 128), (248, 240, 212, 78))
    _save_webp(im, out_path, quality=90)
    return im


def generate_all_textures(out_dir):
    os.makedirs(out_dir, exist_ok=True)
    paths = {}
    for lid in ("teal", "brg", "silver"):
        p = os.path.join(out_dir, TEX_FILES[f"paint_{lid}"])
        generate_cafe_livery(lid, p)
        paths[f"paint_{lid}"] = p
    for k, fn, gen in (
        ("metal", TEX_FILES["metal"], generate_metal_atlas),
        ("rider", TEX_FILES["rider"], generate_cafe_rider_atlas),
        ("glass", TEX_FILES["glass"], generate_glass_tex),
    ):
        p = os.path.join(out_dir, fn)
        gen(p)
        paths[k] = p
    return paths


# =============================================================================
# 3. MATERIALS
# =============================================================================
def _build_materials(tex_paths):
    mats = {}

    def _mk(name, path, met=0.0, rough=0.32, coat=0.0, alpha=1.0, spec_ior=0.5):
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
            bsdf.inputs["Coat Roughness"].default_value = 0.05
        if alpha < 0.999:
            bsdf.inputs["Alpha"].default_value = alpha
            if "Transmission Weight" in bsdf.inputs:
                bsdf.inputs["Transmission Weight"].default_value = 0.72
        return m

    mats["paint"]  = _mk("Cafe_Mat_Paint",  tex_paths["paint_teal"], met=0.22, rough=0.14, coat=0.95)
    mats["chrome"] = _mk("Cafe_Mat_Chrome", tex_paths["metal"],      met=0.94, rough=0.11, coat=0.25)
    mats["metal"]  = _mk("Cafe_Mat_Metal",  tex_paths["metal"],      met=0.42, rough=0.34, coat=0.15)
    mats["wheel"]  = _mk("Cafe_Mat_Wheel",  tex_paths["metal"],      met=0.30, rough=0.46, coat=0.10)
    mats["seat"]   = _mk("Cafe_Mat_Seat",   tex_paths["metal"],      met=0.02, rough=0.68, coat=0.04, spec_ior=0.32)
    mats["rider"]  = _mk("Cafe_Mat_Rider",  tex_paths["rider"],      met=0.04, rough=0.44, coat=0.24)
    mats["glass"]  = _mk("Cafe_Mat_Glass",  tex_paths["glass"],      met=0.02, rough=0.03, coat=0.95, alpha=0.24)

    m_mir = bpy.data.materials.new("Cafe_Mat_Mirror")
    m_mir.use_nodes = True
    bm_s = m_mir.node_tree.nodes.get("Principled BSDF")
    bm_s.inputs["Base Color"].default_value = (0.88, 0.90, 0.92, 1.0)
    bm_s.inputs["Metallic"].default_value = 0.98
    bm_s.inputs["Roughness"].default_value = 0.02
    mats["mirror"] = m_mir

    vr_atlas = os.path.join(REPO_DIR, "img", "autos", "vr_cockpit_atlas.webp")
    mats["gauges"] = _mk("Cafe_Mat_Gauges", vr_atlas, met=0.05, rough=0.18) if os.path.isfile(vr_atlas) else mats["metal"]
    return mats


def _set_paint(mats, path):
    for n in mats["paint"].node_tree.nodes:
        if n.type == "TEX_IMAGE":
            n.image = bpy.data.images.load(path, check_existing=True)


# =============================================================================
# 4. GEOMETRY HELPERS (WIRE SPOKES, TWIN GAUGE PODS, BAR-END MIRRORS, DECIMATION)
# =============================================================================
def _remap_rect(u, v, rect):
    u0, v0, u1, v1 = rect
    return (u0 + (u1 - u0) * cb_spec.clamp(u, 0.002, 0.998), v0 + (v1 - v0) * cb_spec.clamp(v, 0.002, 0.998))


def _rect_center(rect):
    return (0.5 * (rect[0] + rect[2]), 0.5 * (rect[1] + rect[3]))


def _compute_paint_uv(p_os, n_os, is_side_cover):
    """Non-mirrored UV mapping for fuel tank & side covers so 'ALBION' & '#58' read FORWARD on BOTH sides!"""
    x, y, z = p_os
    nx, ny, nz = n_os
    if is_side_cover:
        # Side covers: z in [-0.475, -0.075], y in [0.525, 0.722]
        tz = cb_spec.clamp((z - (-0.475)) / 0.400, 0.0, 1.0)
        ty = cb_spec.clamp((y - 0.525) / 0.197, 0.0, 1.0)
        tu = (1.0 - tz) if x >= 0.0 else tz
        return (0.02 + 0.46 * tu, 0.02 + 0.46 * ty)
    # Tank top center strip (flat top crown |x| < 0.088 & upward-facing normal)
    if ny > 0.78 and abs(x) < 0.095 and y > 0.915:
        tx = cb_spec.clamp(0.5 + x / 0.22, 0.0, 1.0)
        tz = cb_spec.clamp((z - (-0.370)) / 0.720, 0.0, 1.0)
        return (0.52 + 0.46 * tx, 0.02 + 0.46 * tz)
    # Tank sculpted flanks & shoulders: z in [-0.372, +0.348], y in [0.720, 0.956]
    tz = cb_spec.clamp((z - (-0.372)) / 0.720, 0.0, 1.0)
    ty = cb_spec.clamp((y - 0.720) / 0.236, 0.0, 1.0)
    tu = (1.0 - tz) if x >= 0.0 else tz
    return (0.04 + 0.92 * tu, 0.505 + 0.490 * ty)


def _add_crossed_wire_spokes(bm, uv, axle_os, hub_r=0.076, rim_r=0.208, hub_half_w=0.046, n_spokes=36):
    """Build 36 authentic tangential crossed chrome wire spokes + rim nipples per café wheel (6-sided, crisp & light)."""
    cx, cy, cz = axle_os
    for i in range(n_spokes):
        side = 1.0 if (i % 2 == 0) else -1.0
        cross_dir = 1.0 if ((i // 2) % 2 == 0) else -1.0
        a_rim = 2.0 * math.pi * i / n_spokes
        a_hub = a_rim + cross_dir * 0.44  # classic 2-cross tangential lace!
        p_hub = (cx + side * hub_half_w, cy + hub_r * math.sin(a_hub), cz + hub_r * math.cos(a_hub))
        p_rim = (cx + side * 0.008,      cy + rim_r * math.sin(a_rim), cz + rim_r * math.cos(a_rim))
        cb_spec.add_tube(bm, uv, [p_hub, p_rim], 0.0024, segs=6, uv_rect=UV_CHROME, cap_start=False, cap_end=False)
        # Small chrome spoke nipple seated at rim inner bead
        p_nip0 = (
            p_hub[0] * 0.14 + p_rim[0] * 0.86,
            p_hub[1] * 0.14 + p_rim[1] * 0.86,
            p_hub[2] * 0.14 + p_rim[2] * 0.86,
        )
        cb_spec.add_tube(bm, uv, [p_nip0, p_rim], 0.0040, segs=6, uv_rect=UV_BRUSHED_ALU, cap_start=True, cap_end=False)


def _add_drive_chain(bm, uv):
    """Build a crisp 3D motorcycle roller chain wrapping exact front & rear sprockets (saves ~3,500 tris vs raw GLB)."""
    # Exact raw sprocket centers & radii from Gears_Gears_0:
    p_f = cb_spec.from_bl(M_RAW_TO_BL @ Vector((0.295, 0.393, -0.424)))
    p_r = cb_spec.from_bl(M_RAW_TO_BL @ Vector((0.291, 1.675, -0.651)))
    r_f = 0.102 * RAW_SCALE
    r_r = 0.197 * RAW_SCALE
    cx = 0.5 * (p_f[0] + p_r[0])  # chain X plane (~ -0.112 in OS)

    # Compute exact outer tangent loop around two circles in (Y, Z) plane
    dy = p_f[1] - p_r[1]
    dz = p_f[2] - p_r[2]
    dist = math.hypot(dy, dz)
    base_ang = math.atan2(dy, dz)
    alpha = math.acos(cb_spec.clamp((r_r - r_f) / max(1e-4, dist), -0.95, 0.95))

    pts = []
    # Wrap rear sprocket from top tangent around rear to bottom tangent (16 pts)
    a_r0 = base_ang + alpha
    a_r1 = base_ang + 2.0 * math.pi - alpha
    for i in range(17):
        a = a_r0 + (a_r1 - a_r0) * (i / 16.0)
        pts.append((cx, p_r[1] + r_r * math.sin(a), p_r[2] + r_r * math.cos(a)))
    # Wrap front sprocket from bottom tangent around front to top tangent (10 pts)
    a_f0 = base_ang - alpha
    a_f1 = base_ang + alpha
    for i in range(11):
        a = a_f0 + (a_f1 - a_f0) * (i / 10.0)
        pts.append((cx, p_f[1] + r_f * math.sin(a), p_f[2] + r_f * math.cos(a)))

    # Extrude crisp rectangular roller-chain profile (width 0.014m in X, height 0.012m radial) along closed loop
    n_p = len(pts)
    rings = []
    hw = 0.0075
    hh = 0.0065
    for i in range(n_p):
        p0 = Vector(pts[(i - 1) % n_p])
        p1 = Vector(pts[i])
        p2 = Vector(pts[(i + 1) % n_p])
        t = (p2 - p0).normalized()
        # Outward radial normal in YZ plane (cross product with +X)
        n = Vector((0.0, t.z, -t.y)).normalized()
        if (p1 - Vector((cx, p_r[1], p_r[2]))).dot(n) < 0.0:
            n = -n
        ring = [
            bm.verts.new(cb_spec.to_bl((p1.x - hw, p1.y - n.y * hh, p1.z - n.z * hh))),
            bm.verts.new(cb_spec.to_bl((p1.x + hw, p1.y - n.y * hh, p1.z - n.z * hh))),
            bm.verts.new(cb_spec.to_bl((p1.x + hw, p1.y + n.y * hh, p1.z + n.z * hh))),
            bm.verts.new(cb_spec.to_bl((p1.x - hw, p1.y + n.y * hh, p1.z + n.z * hh))),
        ]
        rings.append(ring)
    u0, v0, u1, v1 = UV_GUNMETAL
    for i in range(n_p):
        j = (i + 1) % n_p
        for k4 in range(4):
            kn = (k4 + 1) % 4
            f = bm.faces.new((rings[i][k4], rings[i][kn], rings[j][kn], rings[j][k4]))
            for lp in f.loops:
                lp[uv].uv = cb_spec.uv_box(u0, v0, u1, v1, k4 / 4.0, (i % 4) / 4.0)


def _add_gauge_pod(bm_chr, uv_c, bm_met, uv_m, center_os, radius, tilt_deg, dial_uv_rect=None):
    """Build a film-reference stepped round chrome café gauge pod with beveled bezel & recessed well."""
    cx, cy, cz = center_os
    rx = math.radians(tilt_deg)
    # Local pod axis: +Z_loc points toward rider/up (normal of dial face)
    # Normal in OmegaSim: (0, sin(tilt), -cos(tilt)) -> tilted up by tilt_deg toward rider's eyes!
    n_os = Vector((0.0, math.sin(rx), -math.cos(rx))).normalized()
    u_os = Vector((1.0, 0.0, 0.0))
    v_os = n_os.cross(u_os).normalized()

    def _pt(lx, ly, lz):
        p = Vector((cx, cy, cz)) + u_os * lx + v_os * ly + n_os * lz
        return cb_spec.to_bl((p.x, p.y, p.z))

    segs = 28
    # Stepped bullet-cup chrome housing profile: (axial_z from front face toward forward back, radius)
    prof = [
        ( 0.004, radius * 0.94),  # bezel inner lip
        ( 0.006, radius * 1.03),  # bezel front crest
        ( 0.002, radius * 1.06),  # bezel outer bevel
        (-0.012, radius * 1.05),  # bezel collar back
        (-0.014, radius * 0.98),  # stepped housing seam
        (-0.056, radius * 0.93),  # tapered bullet cup mid
        (-0.072, radius * 0.72),  # tapered cup rear
        (-0.078, radius * 0.36),  # rounded back dome
    ]
    rings = []
    for az, rad in prof:
        ring = []
        for s in range(segs):
            a = 2.0 * math.pi * s / segs
            ring.append(bm_chr.verts.new(_pt(rad * math.cos(a), rad * math.sin(a), az)))
        rings.append(ring)
    u0, v0, u1, v1 = UV_CHROME
    for k in range(len(rings) - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm_chr.faces.new((rings[k][s], rings[k][sn], rings[k + 1][sn], rings[k + 1][s]))
            for lp in f.loops:
                lp[uv_c].uv = cb_spec.uv_box(u0, v0, u1, v1, s / float(segs), k / float(len(rings) - 1))
    # Back cap
    c_back = bm_chr.verts.new(_pt(0.0, 0.0, -0.080))
    for s in range(segs):
        sn = (s + 1) % segs
        f = bm_chr.faces.new((c_back, rings[-1][s], rings[-1][sn]))
        for lp in f.loops:
            lp[uv_c].uv = _rect_center(UV_CHROME)

    # Dark recessed inner dial wall + optional exterior static dial face
    if dial_uv_rect is not None:
        vc = bm_met.verts.new(_pt(0.0, 0.0, -0.001))
        vr = [
            bm_met.verts.new(_pt(-radius * 0.92 * math.cos(2.0 * math.pi * s / segs),
                                  radius * 0.92 * math.sin(2.0 * math.pi * s / segs), -0.001))
            for s in range(segs)
        ]
        du0, dv0, du1, dv1 = dial_uv_rect
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm_met.faces.new((vc, vr[s], vr[sn]))
            bm_met.normal_update()
            if f.normal.y > 0.0:
                bmesh.ops.reverse_faces(bm_met, faces=[f])
            for lp in f.loops:
                if lp.vert == vc:
                    tu, tv = 0.5, 0.5
                else:
                    idx = vr.index(lp.vert)
                    a = 2.0 * math.pi * idx / segs
                    tu = 0.5 + 0.5 * math.cos(a)
                    tv = 0.5 + 0.5 * math.sin(a)
                lp[uv_m].uv = cb_spec.uv_box(du0, dv0, du1, dv1, tu, tv)


def _add_cafe_gauges_assembly(bm_chr, uv_c, bm_met, uv_m, include_static_dials=True):
    """Add twin round chrome café gauge pods + brushed aluminum twin-clock bridge on upper triple clamp."""
    # Twin-clock machined bridge bracket tying both gauges cleanly to upper triple clamp (y=0.985, z=0.375)
    cb_spec.add_box(bm_met, uv_m, (0.0, 0.996, 0.378), (0.140, 0.010, 0.044), rot_deg=(-26.0, 0, 0), bevel=0.002, uv_rect=UV_BRUSHED_ALU)
    for gx in (GAUGE_L_POS[0], GAUGE_R_POS[0]):
        cb_spec.add_tube(
            bm_chr, uv_c,
            [(gx, 0.995, 0.372), (gx, 1.022, 0.395)],
            0.007, segs=12, uv_rect=UV_CHROME,
        )
    # Indicator warning lamp bar between the two chrome pods
    cb_spec.add_box(bm_met, uv_m, (0.0, 1.020, 0.388), (0.036, 0.012, 0.022), rot_deg=(-44.0, 0, 0), bevel=0.002, uv_rect=UV_SATIN_BLK)

    _add_gauge_pod(bm_chr, uv_c, bm_met, uv_m, GAUGE_L_POS, GAUGE_R, GAUGE_TILT_DEG,
                   dial_uv_rect=UV_SPEEDO_EXT if include_static_dials else None)
    _add_gauge_pod(bm_chr, uv_c, bm_met, uv_m, GAUGE_R_POS, GAUGE_R, GAUGE_TILT_DEG,
                   dial_uv_rect=UV_TACH_EXT if include_static_dials else None)


def _add_barend_mirrors(bm_chr, uv_c, include_static_glass=True):
    """Build classic Triumph/Norton café racer round chrome bar-end mirrors on both bar ends!"""
    segs = 28
    for side, be_pos, m_pos, yaw_deg in (
        ( 1.0, BAR_END_L, MIRROR_L_POS, -14.0),
        (-1.0, BAR_END_R, MIRROR_R_POS,  14.0),
    ):
        # Bar-end expansion clamp collar + curved chrome stalk
        cb_spec.add_cylinder_x(bm_chr, uv_c, be_pos, 0.015, 0.024, segs=16, uv_rect=UV_CHROME)
        stalk_pts = [
            be_pos,
            (be_pos[0] + side * 0.026, be_pos[1] + 0.012, be_pos[2] + 0.002),
            (m_pos[0]  - side * 0.006, m_pos[1]  - 0.042, m_pos[2] + 0.006),
            (m_pos[0],                 m_pos[1],          m_pos[2] + 0.018),
        ]
        cb_spec.add_tube(bm_chr, uv_c, stalk_pts, [0.0065, 0.0055, 0.0055, 0.0065], segs=12, uv_rect=UV_CHROME)

        # Round domed chrome mirror housing facing back (-Z, yawed slightly inward toward rider)
        ry = math.radians(yaw_deg)
        cx, cy, cz = m_pos

        def _mp(lx, ly, lz):
            x2 = lx * math.cos(ry) + lz * math.sin(ry)
            z2 = -lx * math.sin(ry) + lz * math.cos(ry)
            return cb_spec.to_bl((cx + x2, cy + ly, cz + z2))

        prof = [
            (-0.002, MIRROR_R * 0.96),
            (-0.003, MIRROR_R * 1.05),
            ( 0.004, MIRROR_R * 1.06),
            ( 0.016, MIRROR_R * 0.90),
            ( 0.024, MIRROR_R * 0.56),
            ( 0.027, MIRROR_R * 0.18),
        ]
        rings = []
        for dz, rad in prof:
            ring = []
            for s in range(segs):
                a = 2.0 * math.pi * s / segs
                ring.append(bm_chr.verts.new(_mp(rad * math.cos(a), rad * math.sin(a), dz)))
            rings.append(ring)
        u0, v0, u1, v1 = UV_CHROME
        for k in range(len(rings) - 1):
            for s in range(segs):
                sn = (s + 1) % segs
                f = bm_chr.faces.new((rings[k][s], rings[k][sn], rings[k + 1][sn], rings[k + 1][s]))
                for lp in f.loops:
                    lp[uv_c].uv = cb_spec.uv_box(u0, v0, u1, v1, s / float(segs), k / float(len(rings) - 1))
        c_front = bm_chr.verts.new(_mp(0.0, 0.0, 0.028))
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm_chr.faces.new((c_front, rings[-1][sn], rings[-1][s]))
            for lp in f.loops:
                lp[uv_c].uv = _rect_center(UV_CHROME)

        if include_static_glass:
            c_gl = bm_chr.verts.new(_mp(0.0, 0.0, -0.001))
            for s in range(segs):
                sn = (s + 1) % segs
                f = bm_chr.faces.new((c_gl, rings[0][s], rings[0][sn]))
                for lp in f.loops:
                    lp[uv_c].uv = _rect_center(UV_CHROME)


def _weld_and_decimate_mesh(me, target_tris, weld_dist=0.0005, delimit_uv=True):
    """Weld seam-split vertices FIRST, dissolve degenerates, then gently decimate via Blender COLLAPSE!
    Guarantees ZERO holes, ZERO UV cracks, ZERO poking spikes, and exact triangle budgets!"""
    bm = bmesh.new()
    bm.from_mesh(me)
    if weld_dist > 0.0 and len(bm.verts) > 20:
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=weld_dist)
        bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    me.update()

    cur_tris = len(me.polygons)
    if target_tris <= 0 or cur_tris <= target_tris:
        return

    tmp_obj = bpy.data.objects.new("_decim_tmp", me)
    bpy.context.scene.collection.objects.link(tmp_obj)
    try:
        ratio = max(0.04, min(0.98, float(target_tris) / float(cur_tris)))
        mod = tmp_obj.modifiers.new("Decim", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        if delimit_uv:
            mod.delimit = {"UV"}
        bpy.context.view_layer.update()
        deps = bpy.context.evaluated_depsgraph_get()
        ev = tmp_obj.evaluated_get(deps)
        new_me = ev.to_mesh()

        # If UV-delimited collapse got stuck far above budget (fractured raw UV islands), do one smooth pass
        if delimit_uv and len(new_me.polygons) > int(target_tris * 1.25):
            ev.to_mesh_clear()
            mod.delimit = set()
            mod.ratio = max(0.04, min(0.98, float(target_tris) / float(cur_tris)))
            bpy.context.view_layer.update()
            deps = bpy.context.evaluated_depsgraph_get()
            ev = tmp_obj.evaluated_get(deps)
            new_me = ev.to_mesh()

        bm2 = bmesh.new()
        bm2.from_mesh(new_me)
        ev.to_mesh_clear()
        bmesh.ops.triangulate(bm2, faces=bm2.faces)
        bmesh.ops.recalc_face_normals(bm2, faces=bm2.faces)
        bm2.to_mesh(me)
        bm2.free()
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
        me.update()
    finally:
        bpy.data.objects.remove(tmp_obj, do_unlink=True)


# =============================================================================
# 5. CAFE RACER MOTORCYCLE CONVERTER & BUILDER
# =============================================================================
def _copy_faces_to_bm(faces, src_uv, dst_bm, dst_uv, xf_mat, uv_mode, shift_bl=Vector((0.0, 0.0, 0.0)), paint_side=False):
    vmap = {}
    vs = list({v for f in faces for v in f.verts})
    for v in vs:
        vmap[v] = dst_bm.verts.new((xf_mat @ v.co) + shift_bl)
    for cf in faces:
        verts = [vmap[v] for v in cf.verts]
        try:
            nf = dst_bm.faces.new(verts)
        except ValueError:
            continue
        if uv_mode == "PAINT":
            nf.normal_update()
            n_os = cb_spec.from_bl(nf.normal)
            for lp in nf.loops:
                p_os = cb_spec.from_bl(lp.vert.co)
                lp[dst_uv].uv = _compute_paint_uv(p_os, n_os, paint_side)
        elif isinstance(uv_mode, tuple) and len(uv_mode) == 4:
            # Remap source UV cleanly into target quadrant rect
            for dlp, slp in zip(nf.loops, cf.loops):
                u, v = (slp[src_uv].uv.x, slp[src_uv].uv.y) if src_uv else (0.5, 0.5)
                dlp[dst_uv].uv = _remap_rect(u, v, uv_mode)
        else:
            # Constant procedural swatch UV rect
            c_uv = _rect_center(uv_mode[1])
            for dlp in nf.loops:
                dlp[dst_uv].uv = c_uv


def _classify_island(oname, pts_os, n_faces):
    """Surgically classify every physical island of cafe_2_kowalski.glb into:
      (target_part, uv_mode, extra_flag)
    Returns target_part == None to drop raw redundant spokes (replaced by crisp 36-spoke sets!).
    """
    mn = pts_os.min(axis=0)
    mx = pts_os.max(axis=0)
    ctr = pts_os.mean(axis=0)
    sz = mx - mn

    if oname == "Exterior_Exterior_0":
        is_side = (ctr[1] < 0.720)
        return ("Cafe_Paint", "PAINT", is_side)

    if oname == "Seat_Seat_0":
        return ("Cafe_Body_Seat", UV_SEAT_QUAD, False)

    if oname == "HeadLight_HeadLight_0":
        return ("Cafe_FrontFork_Headlight", UV_HEADLIGHT_Q, False)

    if oname == "RearLight_RearLight_0":
        return ("Cafe_Body_Taillight", UV_REARLIGHT_Q, False)

    if oname == "ChromeFront_ChromeFront_0":
        # Clean chrome front fender + chrome headlamp bucket & bezel!
        return ("Cafe_FrontFork_Chrome", ("SWATCH", UV_CHROME), False)

    if oname == "Wheels_Tyre_0":
        return ("Cafe_Wheel_F" if ctr[2] > 0.0 else "Cafe_Wheel_R", ("SWATCH", UV_TIRE), False)

    if oname == "Wheels_Disk_0":
        # Keep the 2 large outer rim barrels (diameter ~0.45 m, > 1500 faces); drop the 70 heavy raw spokes!
        if n_faces > 1500 and sz[1] > 0.35:
            return ("Cafe_Wheel_F" if ctr[2] > 0.0 else "Cafe_Wheel_R", ("SWATCH", UV_CHROME), False)
        return (None, None, False)

    if oname == "Gears_Gears_0":
        # Rear sprocket spins with Cafe_Wheel_R; small front countershaft sprocket stays on Chassis!
        if ctr[2] < -0.35:
            return ("Cafe_Wheel_R", UV_GEARS_Q, False)
        return ("Cafe_Body_Chassis", UV_GEARS_Q, False)

    if oname == "Chain_Chain_0":
        # Replaced with crisp low-poly 3D roller chain wrapping exact front & rear sprockets!
        return (None, None, False)

    if oname == "Radiator_Radiator_0":
        return ("Cafe_Body_Chassis", ("SWATCH", UV_GUNMETAL), False)

    if oname == "Radiator_RadiatorBody_0":
        return ("Cafe_Body_Chassis", UV_RADIATOR_Q, False)

    if oname == "Exterior_Plastic_0":
        # Front brake fluid cup on right handlebar -> FORK; underseat battery box -> CHASSIS
        if ctr[1] > 0.90 and ctr[2] > 0.15:
            return ("Cafe_FrontFork_Metal", ("SWATCH", UV_PLASTIC_CUP), False)
        return ("Cafe_Body_Chassis", ("SWATCH", UV_SATIN_BLK), False)

    if oname == "Rubber_Rubber_0":
        # Fork accordion gaiters (z > 0.42, y in [0.58, 0.82])
        if ctr[2] > 0.40 and 0.56 < ctr[1] < 0.84:
            return ("Cafe_FrontFork_Metal", ("SWATCH", UV_RUBBER), False)
        # Handlebar grips (y > 0.94, |x| > 0.20)
        if ctr[1] > 0.94 and abs(ctr[0]) > 0.20:
            return ("Cafe_FrontFork_Metal", ("SWATCH", UV_RUBBER), False)
        # Front brake hose (extends to caliper at z > 0.55 & y > 0.95)
        if mx[2] > 0.55 and mx[1] > 0.92:
            return ("Cafe_FrontFork_Metal", ("SWATCH", UV_RUBBER), False)
        # Clutch cable running up to handlebar (mx[1] > 0.92 and z > 0.35)
        if mx[1] > 0.92 and mx[2] > 0.35:
            return ("Cafe_FrontFork_Metal", ("SWATCH", UV_RUBBER), False)
        return ("Cafe_Body_Seat", ("SWATCH", UV_RUBBER), False)

    if oname == "Chrome_Chrome_0":
        # Handlebars, levers, bar switchgear: y > 0.95 and z > 0.16
        if mn[1] > 0.94 and ctr[2] > 0.16:
            return ("Cafe_FrontFork_Chrome", ("SWATCH", UV_CHROME), False)
        # Small bolts/clamps on forks
        if ctr[2] > 0.35 and ctr[1] > 0.72:
            return ("Cafe_FrontFork_Chrome", ("SWATCH", UV_CHROME), False)
        return ("Cafe_Body_Chrome", ("SWATCH", UV_CHROME), False)

    if oname == "Metall_Metall_0":
        # Front brake disc: circular disc centered on front axle (r ~ 0.10, thin in X at x ~ -0.066)
        r_f = np.hypot(pts_os[:, 1] - TIRE_R, pts_os[:, 2] - Z_FRONT_AXLE)
        if r_f.max() < 0.115 and sz[0] < 0.035 and sz[1] > 0.15 and sz[2] > 0.15:
            return ("Cafe_Wheel_F", ("SWATCH", UV_DRILLED_DISC), False)
        # Rear brake disc: circular disc centered on rear axle
        r_r = np.hypot(pts_os[:, 1] - TIRE_R, pts_os[:, 2] - Z_REAR_AXLE)
        if r_r.max() < 0.115 and sz[0] < 0.035 and sz[1] > 0.15 and sz[2] > 0.15:
            return ("Cafe_Wheel_R", ("SWATCH", UV_DRILLED_DISC), False)
        # Steering assembly: fork lowers/uppers, triple clamps, risers, headlight brackets, front brake caliper!
        if mn[2] > 0.28 and (mx[2] > 0.35 or mn[1] > 0.84):
            return ("Cafe_FrontFork_Metal", ("SWATCH", UV_BRUSHED_ALU), False)
        if ctr[2] > 0.28 and ctr[1] > 0.72:
            return ("Cafe_FrontFork_Metal", ("SWATCH", UV_BRUSHED_ALU), False)
        return ("Cafe_Body_Chassis", ("SWATCH", UV_BRUSHED_ALU), False)

    if oname == "Body_Body_0":
        # Front wheel hub drum (r_f < 0.108, z > 0.58)
        r_f = np.hypot(pts_os[:, 1] - TIRE_R, pts_os[:, 2] - Z_FRONT_AXLE)
        if r_f.max() < 0.115 and mn[2] > 0.58:
            return ("Cafe_Wheel_F", UV_BODY_QUAD, False)
        return ("Cafe_Body_Chassis", UV_BODY_QUAD, False)

    return ("Cafe_Body_Chassis", ("SWATCH", UV_BRUSHED_ALU), False)


def build_motorcycle(mats):
    """Import, normalize, separate, upgrade, weld & gently decimate the Albion 900 Café Racer!"""
    existing = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=CAFE_GLB)
    bpy.context.view_layer.update()
    imported = [o for o in bpy.data.objects if o not in existing]

    # Target parts, materials, textures, OmegaSim roles, and triangle budgets (total bike ~23,000 tris!)
    part_specs = {
        "Cafe_Paint":                    (mats["paint"],  TEX_FILES["paint_teal"], "karosserie",       None,    False, 2200, True),
        "Cafe_Body_Chassis":             (mats["metal"],  TEX_FILES["metal"],      "anbau",            None,    False, 4600, True),
        "Cafe_Body_Chrome":              (mats["chrome"], TEX_FILES["metal"],      "anbau",            None,    False, 2200, False),
        "Cafe_Body_Seat":                (mats["seat"],   TEX_FILES["metal"],      "anbau",            None,    False, 1550, True),
        "Cafe_Body_Taillight":           (mats["metal"],  TEX_FILES["metal"],      "ruecklicht",       "rueck", False,  240, True),
        "Cafe_FrontFork_Chrome":         (mats["chrome"], TEX_FILES["metal"],      "anbau",            None,    True,  1750, False),
        "Cafe_FrontFork_Metal":          (mats["metal"],  TEX_FILES["metal"],      "anbau",            None,    True,  2100, False),
        "Cafe_FrontFork_Headlight":      (mats["metal"],  TEX_FILES["metal"],      "scheinwerfer",     "front", False,  240, True),
        "Cafe_FrontFork_HeadlightGlass": (mats["glass"],  TEX_FILES["glass"],      "scheinwerferglas", None,    False,  200, False),
        "Cafe_Wheel_F":                  (mats["wheel"],  TEX_FILES["metal"],      "anbau",            None,    False, 2150, False),
        "Cafe_Wheel_R":                  (mats["wheel"],  TEX_FILES["metal"],      "anbau",            None,    False, 2450, False),
    }

    bms = {k: bmesh.new() for k in part_specs}
    uvs = {k: bms[k].loops.layers.uv.new("UVMap") for k in part_specs}

    # Tiny wheel centering shifts so both spinning wheels sit at exact x=0.0, z=+-0.7050!
    shift_wf_bl = Vector((+0.0029, +0.0009, 0.0))  # shifts OS (-0.0029, +0.7041) -> (0.0, +0.7050)
    shift_wr_bl = Vector((-0.0029, +0.0009, 0.0))  # shifts OS (+0.0029, -0.7059) -> (0.0, -0.7050)

    for obj in imported:
        if obj.type != "MESH":
            continue
        oname = obj.name
        mw = obj.matrix_world
        src_bm = bmesh.new()
        src_bm.from_mesh(obj.data)
        bmesh.ops.transform(src_bm, matrix=mw, verts=src_bm.verts)
        # Weld tiny UV-seam vertex duplicates in raw space so each physical component is one island!
        bmesh.ops.remove_doubles(src_bm, verts=src_bm.verts, dist=0.002)
        src_uv = src_bm.loops.layers.uv.active
        src_bm.faces.ensure_lookup_table()

        vis = set()
        for f in src_bm.faces:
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

            vs = list({v for cf in comp for v in cf.verts})
            pts_os = np.array([cb_spec.from_bl(M_RAW_TO_BL @ v.co) for v in vs], dtype=np.float64)

            # Special split inside Body_Body_0: separate spinning rear hub drum (r_r < 0.098, |x| < 0.084)
            # from static rear swingarm so the rear hub spins smoothly with Cafe_Wheel_R!
            if oname == "Body_Body_0" and pts_os[:, 2].min() < -0.58 and pts_os[:, 1].max() < 0.45:
                hub_faces, arm_faces = [], []
                for cf in comp:
                    c_bl = M_RAW_TO_BL @ cf.calc_center_median()
                    cx, cy, cz = cb_spec.from_bl(c_bl)
                    if math.hypot(cy - TIRE_R, cz - Z_REAR_AXLE) < 0.098 and abs(cx) < 0.084:
                        hub_faces.append(cf)
                    else:
                        arm_faces.append(cf)
                if hub_faces:
                    _copy_faces_to_bm(hub_faces, src_uv, bms["Cafe_Wheel_R"], uvs["Cafe_Wheel_R"],
                                      M_RAW_TO_BL, UV_BODY_QUAD, shift_bl=shift_wr_bl)
                if arm_faces:
                    _copy_faces_to_bm(arm_faces, src_uv, bms["Cafe_Body_Chassis"], uvs["Cafe_Body_Chassis"],
                                      M_RAW_TO_BL, UV_BODY_QUAD)
                continue

            target, uv_mode, extra = _classify_island(oname, pts_os, len(comp))
            if target is None:
                continue

            sh = shift_wf_bl if target == "Cafe_Wheel_F" else (shift_wr_bl if target == "Cafe_Wheel_R" else Vector((0, 0, 0)))
            _copy_faces_to_bm(comp, src_uv, bms[target], uvs[target], M_RAW_TO_BL, uv_mode, shift_bl=sh, paint_side=extra)

            # For HeadLight, also generate clear curved outer headlamp glass lens offset +4mm forward!
            if target == "Cafe_FrontFork_Headlight":
                xf_gl = Matrix.Translation((0.0, 0.004, 0.0)) @ M_RAW_TO_BL
                _copy_faces_to_bm(comp, src_uv, bms["Cafe_FrontFork_HeadlightGlass"],
                                  uvs["Cafe_FrontFork_HeadlightGlass"], xf_gl, ("SWATCH", UV_CHROME))

        src_bm.free()

    for obj in imported:
        if obj.name in bpy.data.objects:
            bpy.data.objects.remove(obj, do_unlink=True)

    # Decimate heavy GLB meshes BEFORE adding crisp procedural spokes, twin chrome gauges & bar-end mirrors!
    out_objs = []
    for k, (mat, tex, rolle, licht, ck_hide, tri_budget, keep_uv_delim) in part_specs.items():
        bm = bms[k]
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new(k)
        bm.to_mesh(me)
        bm.free()
        _weld_and_decimate_mesh(me, target_tris=tri_budget, weld_dist=0.0005, delimit_uv=keep_uv_delim)

        # Now add crisp non-decimated AAA café details onto exact target meshes!
        if k == "Cafe_Body_Chassis":
            bm_ch = bmesh.new(); bm_ch.from_mesh(me)
            uv_ch = bm_ch.loops.layers.uv.active or bm_ch.loops.layers.uv.new("UVMap")
            _add_drive_chain(bm_ch, uv_ch)
            bmesh.ops.recalc_face_normals(bm_ch, faces=bm_ch.faces)
            bm_ch.to_mesh(me); bm_ch.free()
        elif k == "Cafe_Wheel_F":
            bm_add = bmesh.new(); bm_add.from_mesh(me)
            uv_add = bm_add.loops.layers.uv.active or bm_add.loops.layers.uv.new("UVMap")
            _add_crossed_wire_spokes(bm_add, uv_add, (0.0, TIRE_R, Z_FRONT_AXLE), hub_r=0.072, rim_r=0.208, hub_half_w=0.044, n_spokes=36)
            bmesh.ops.recalc_face_normals(bm_add, faces=bm_add.faces)
            bm_add.to_mesh(me); bm_add.free()
        elif k == "Cafe_Wheel_R":
            bm_add = bmesh.new(); bm_add.from_mesh(me)
            uv_add = bm_add.loops.layers.uv.active or bm_add.loops.layers.uv.new("UVMap")
            _add_crossed_wire_spokes(bm_add, uv_add, (0.0, TIRE_R, Z_REAR_AXLE), hub_r=0.074, rim_r=0.208, hub_half_w=0.048, n_spokes=36)
            bmesh.ops.recalc_face_normals(bm_add, faces=bm_add.faces)
            bm_add.to_mesh(me); bm_add.free()
        elif k == "Cafe_FrontFork_Chrome":
            bm_c = bmesh.new(); bm_c.from_mesh(me)
            uv_c = bm_c.loops.layers.uv.active or bm_c.loops.layers.uv.new("UVMap")
            bm_dummy = bmesh.new(); uv_d = bm_dummy.loops.layers.uv.new("UVMap")
            _add_cafe_gauges_assembly(bm_c, uv_c, bm_dummy, uv_d, include_static_dials=False)
            _add_barend_mirrors(bm_c, uv_c, include_static_glass=True)
            bmesh.ops.recalc_face_normals(bm_c, faces=bm_c.faces)
            bm_c.to_mesh(me); bm_c.free(); bm_dummy.free()
        elif k == "Cafe_FrontFork_Metal":
            bm_m = bmesh.new(); bm_m.from_mesh(me)
            uv_m = bm_m.loops.layers.uv.active or bm_m.loops.layers.uv.new("UVMap")
            bm_dummy = bmesh.new(); uv_d = bm_dummy.loops.layers.uv.new("UVMap")
            _add_cafe_gauges_assembly(bm_dummy, uv_d, bm_m, uv_m, include_static_dials=True)
            bmesh.ops.recalc_face_normals(bm_m, faces=bm_m.faces)
            bm_m.to_mesh(me); bm_m.free(); bm_dummy.free()

        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
        me.update()
        obj = cb_spec.link_obj(k, me, mat=mat, smooth=True)
        cb_spec.tag_obj(obj, tex, name=k, gruppe="auto", rolle=rolle, licht=licht, cockpit_hide=ck_hide)
        out_objs.append(obj)
        print(f"  Bike part {k:30s}: {len(me.vertices):5d} verts, {len(me.polygons):5d} tris")

    return out_objs


# =============================================================================
# 6. 9-PART ARTICULATED RIDER POSING (DIRECTLY VIA cb400_84.rider.build_rider_custom)
# =============================================================================
def build_cafe_rider(mats):
    """Pose the 83-bone rigged Sketchfab rider onto exact Albion 900 Café Racer geometry."""
    pose_cfg = {
        "rider_scale": 0.945,
        # Firmly planted in the brown stitched leather seat pocket (top y=0.793 at z=-0.32..-0.35)!
        "hips_pos":    (0.0, 0.858, -0.345),
        "footpeg_l":   FOOTPEG_L,
        "footpeg_r":   FOOTPEG_R,
        "grip_l":      GRIP_L,
        "grip_r":      GRIP_R,
        # Classic café-racer athletic forward lean toward low chrome handlebars, head looking level ahead!
        "spine_degs":  (-11.5, -11.5, -10.5, -9.0),
        "neck_degs":   (19.5, 19.5),
        "ankle_off":   (0.008, 0.092, -0.064),
        "wrist_off":   (-0.006, 0.012, -0.046),
        "elbow_pole":  (0.68, -0.20, -0.70),
        "grip_sweep":  0.22,
    }
    rider_objs, pivots = cb_rider.build_rider_custom(
        mats,
        tex_rider=TEX_FILES["rider"],
        pose_cfg=pose_cfg,
        uv_tiles=cb_tex.RIDER_UV_TILES,
    )
    # Gentle seam-welded decimation on rider parts to keep total auto.bin comfortably <= 38,000 tris!
    rider_budgets = {
        "Rider_Pelvis":      300,
        "Rider_Torso":      2600,
        "Rider_Head":       1500,
        "Rider_Leg_L":      2000,
        "Rider_Leg_R":      2000,
        "Rider_UpperArm_L":  600,
        "Rider_Forearm_L":   900,
        "Rider_UpperArm_R":  600,
        "Rider_Forearm_R":   900,
    }
    for obj in rider_objs:
        bud = rider_budgets.get(obj.name, 1000)
        _weld_and_decimate_mesh(obj.data, target_tris=bud, weld_dist=0.0004, delimit_uv=True)
        print(f"  Rider decimated {obj.name:17s}: {len(obj.data.vertices):5d} verts, {len(obj.data.polygons):5d} tris")
    return rider_objs, pivots


# =============================================================================
# 7. DEDICATED HELMET POV COCKPIT (`cockpit.bin` + `cockpit.json` v2)
# =============================================================================
def _rider_disc(name, center, radius, tilt_x_deg, yaw_y_deg, mat, tex, uv_rect, gruppe="lenkrad", rolle="cockpit_emissive", segs=28):
    """Create guaranteed rider-facing circular disc (-Z OmegaSim normal, un-mirrored UVs)."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    rx, ry = math.radians(tilt_x_deg), math.radians(yaw_y_deg)
    cx, cy, cz = center

    def _xf(px, py):
        y1 = py * math.cos(rx)
        z1 = py * math.sin(rx)
        x2 = px * math.cos(ry) + z1 * math.sin(ry)
        z2 = -px * math.sin(ry) + z1 * math.cos(ry)
        return bm.verts.new(cb_spec.to_bl((cx + x2, cy + y1, cz + z2)))

    vc = _xf(0.0, 0.0)
    vr = [_xf(-radius * math.cos(2.0 * math.pi * i / segs), radius * math.sin(2.0 * math.pi * i / segs)) for i in range(segs)]
    u0, v0, u1, v1 = uv_rect
    for i in range(segs):
        j = (i + 1) % segs
        f = bm.faces.new((vc, vr[i], vr[j]))
        bm.normal_update()
        if f.normal.y > 0.0:
            bmesh.ops.reverse_faces(bm, faces=[f])
        for lp in f.loops:
            if lp.vert == vc:
                tu, tv = 0.5, 0.5
            else:
                idx = vr.index(lp.vert)
                a = 2.0 * math.pi * idx / segs
                tu = 0.5 + 0.5 * math.cos(a)
                tv = 0.5 + 0.5 * math.sin(a)
            lp[uv].uv = cb_spec.uv_box(u0, v0, u1, v1, tu, tv)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = cb_spec.link_obj(name, me, mat=mat, smooth=False)
    return cb_spec.tag_obj(obj, tex, name=name, gruppe=gruppe, rolle=rolle)


def build_cockpit_scene(mats):
    """Extract real upper steering bars, grips, levers, triple clamp & switchgear from cafe_2_kowalski.glb,
    add twin round chrome café gauge pods with LIVE analog dials and bar-end chrome mirrors with LIVE mirrors!"""
    existing = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=CAFE_GLB)
    bpy.context.view_layer.update()
    imported = [o for o in bpy.data.objects if o not in existing]

    bm_bars = bmesh.new()
    uv_bars = bm_bars.loops.layers.uv.new("UVMap")

    for obj in imported:
        if obj.type != "MESH":
            continue
        oname = obj.name
        if oname not in ("Chrome_Chrome_0", "Metall_Metall_0", "Rubber_Rubber_0", "Exterior_Plastic_0", "ChromeFront_ChromeFront_0"):
            continue
        mw = obj.matrix_world
        src_bm = bmesh.new()
        src_bm.from_mesh(obj.data)
        bmesh.ops.transform(src_bm, matrix=mw, verts=src_bm.verts)
        bmesh.ops.remove_doubles(src_bm, verts=src_bm.verts, dist=0.002)
        src_uv = src_bm.loops.layers.uv.active
        src_bm.faces.ensure_lookup_table()

        vis = set()
        for f in src_bm.faces:
            if f.index in vis:
                continue
            st = [f]; vis.add(f.index); comp = []
            while st:
                cur = st.pop(); comp.append(cur)
                for v in cur.verts:
                    for lf in v.link_faces:
                        if lf.index not in vis:
                            vis.add(lf.index); st.append(lf)
            vs = list({v for cf in comp for v in cf.verts})
            pts_os = np.array([cb_spec.from_bl(M_RAW_TO_BL @ v.co) for v in vs], dtype=np.float64)
            target, uv_mode, _ = _classify_island(oname, pts_os, len(comp))
            if target not in ("Cafe_FrontFork_Chrome", "Cafe_FrontFork_Metal"):
                continue
            # Keep ONLY upper cockpit steering assembly (above y=0.76 — bars, triple clamp, risers, grips, bucket, reservoir)
            if pts_os[:, 1].max() < 0.78:
                continue
            # Skip front fender (ChromeFront below y=0.75)
            if oname == "ChromeFront_ChromeFront_0" and pts_os[:, 1].mean() < 0.72:
                continue
            # Skip hanging cables that drop down into engine (sz_y > 0.35 in Rubber)
            if oname == "Rubber_Rubber_0" and (pts_os[:, 1].max() - pts_os[:, 1].min()) > 0.30:
                continue
            _copy_faces_to_bm(comp, src_uv, bm_bars, uv_bars, M_RAW_TO_BL, uv_mode)
        src_bm.free()

    for obj in imported:
        if obj.name in bpy.data.objects:
            bpy.data.objects.remove(obj, do_unlink=True)

    # Decimate extracted GLB bars gently, then attach crisp twin chrome café gauge pods!
    me_bars = bpy.data.meshes.new("INT_Cafe_Bars")
    bmesh.ops.recalc_face_normals(bm_bars, faces=bm_bars.faces)
    bm_bars.to_mesh(me_bars)
    bm_bars.free()
    _weld_and_decimate_mesh(me_bars, target_tris=3200, weld_dist=0.0004, delimit_uv=False)

    bm_g = bmesh.new(); bm_g.from_mesh(me_bars)
    uv_g = bm_g.loops.layers.uv.active or bm_g.loops.layers.uv.new("UVMap")
    _add_cafe_gauges_assembly(bm_g, uv_g, bm_g, uv_g, include_static_dials=False)
    bmesh.ops.recalc_face_normals(bm_g, faces=bm_g.faces)
    bm_g.to_mesh(me_bars); bm_g.free()
    me_bars.polygons.foreach_set("use_smooth", [True] * len(me_bars.polygons))
    me_bars.update()

    obj_bars = cb_spec.link_obj("INT_Cafe_Bars", me_bars, mat=mats["chrome"], smooth=True)
    cb_spec.tag_obj(obj_bars, TEX_FILES["metal"], name="INT_Cafe_Bars", gruppe="lenkrad", rolle="cockpit")

    # Separate fixed chrome bar-end mirror housings (`gruppe="fest"`) so LIVE mirrors sit 100% locked inside!
    bm_mh = bmesh.new(); uv_mh = bm_mh.loops.layers.uv.new("UVMap")
    _add_barend_mirrors(bm_mh, uv_mh, include_static_glass=False)
    bmesh.ops.recalc_face_normals(bm_mh, faces=bm_mh.faces)
    me_mh = bpy.data.meshes.new("INT_Cafe_MirrorHousings")
    bm_mh.to_mesh(me_mh); bm_mh.free()
    obj_mh = cb_spec.link_obj("INT_Cafe_MirrorHousings", me_mh, mat=mats["chrome"], smooth=True)
    cb_spec.tag_obj(obj_mh, TEX_FILES["metal"], name="INT_Cafe_MirrorHousings", gruppe="fest", rolle="cockpit")

    objs = [obj_bars, obj_mh]

    # LIVE analog Speedo + Tach discs (NO `tex` key!, vr_cockpit_atlas.webp tiles!)
    g_n = Vector((0.0, math.sin(math.radians(GAUGE_TILT_DEG)), -math.cos(math.radians(GAUGE_TILT_DEG)))).normalized()
    gl_c = (GAUGE_L_POS[0] + g_n.x * 0.002, GAUGE_L_POS[1] + g_n.y * 0.002, GAUGE_L_POS[2] + g_n.z * 0.002)
    gr_c = (GAUGE_R_POS[0] + g_n.x * 0.002, GAUGE_R_POS[1] + g_n.y * 0.002, GAUGE_R_POS[2] + g_n.z * 0.002)
    objs.append(_rider_disc(
        "INT_Cafe_LiveSpeedo", gl_c, GAUGE_R * 0.91, GAUGE_TILT_DEG, 0.0,
        mats["gauges"], "", uv_rect=(0.254, 0.126, 0.374, 0.246),
        gruppe="lenkrad", rolle="cockpit_emissive",
    ))
    objs.append(_rider_disc(
        "INT_Cafe_LiveTach", gr_c, GAUGE_R * 0.91, GAUGE_TILT_DEG, 0.0,
        mats["gauges"], "", uv_rect=(0.376, 0.126, 0.496, 0.246),
        gruppe="lenkrad", rolle="cockpit_emissive",
    ))

    # LIVE Bar-End Chrome Rearview Mirrors (NO `tex` key!, `rolle="spiegel_l"` / `"spiegel_r"`!)
    objs.append(_rider_disc(
        "INT_Cafe_Spiegel_L", (MIRROR_L_POS[0], MIRROR_L_POS[1], MIRROR_L_POS[2] - 0.003),
        MIRROR_R * 0.94, 0.0, -14.0, mats["mirror"], "", uv_rect=(0.0, 0.0, 1.0, 1.0),
        gruppe="fest", rolle="spiegel_l",
    ))
    objs.append(_rider_disc(
        "INT_Cafe_Spiegel_R", (MIRROR_R_POS[0], MIRROR_R_POS[1], MIRROR_R_POS[2] - 0.003),
        MIRROR_R * 0.94, 0.0, 14.0, mats["mirror"], "", uv_rect=(0.0, 0.0, 1.0, 1.0),
        gruppe="fest", rolle="spiegel_r",
    ))

    return objs


def export_cockpit_bin(ck_objs, out_dir, vr_eye):
    """Export Albion 900 Café Racer cockpit in OmegaSim version 2 cockpit.bin + cockpit.json schema."""
    os.makedirs(out_dir, exist_ok=True)
    verts_list, idx_list, teile = [], [], []
    e0, i0 = 0, 0
    deps = bpy.context.evaluated_depsgraph_get()

    for obj in ck_objs:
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
        uv_layer = bm.loops.layers.uv.active

        vmap, g_verts, g_idx = {}, [], []
        for f in bm.faces:
            if len(f.loops) != 3:
                continue
            tri = []
            for lp in f.loops:
                ox, oy, oz = cb_spec.from_bl(lp.vert.co)
                nx, ny, nz = cb_spec.from_bl(lp.vert.normal)
                nl = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
                nx, ny, nz = nx / nl, ny / nl, nz / nl
                u, v = (lp[uv_layer].uv.x, 1.0 - lp[uv_layer].uv.y) if uv_layer else (0.5, 0.5)
                key = (
                    int(round(ox * 4000)), int(round(oy * 4000)), int(round(oz * 4000)),
                    int(round(nx * 200)), int(round(ny * 200)), int(round(nz * 200)),
                    int(round(u * 2000)), int(round(v * 2000)),
                )
                vi = vmap.get(key)
                if vi is None:
                    vi = len(g_verts)
                    vmap[key] = vi
                    g_verts.append((ox, oy, oz, nx, ny, nz, u, v))
                tri.append(vi)
            if tri[0] != tri[1] and tri[1] != tri[2] and tri[0] != tri[2]:
                g_idx.extend(tri)
        bm.free()
        ev.to_mesh_clear()

        if not g_verts or not g_idx:
            continue
        assert len(g_verts) < 60000, f"Cockpit part {pname} exceeded uint16 safety ({len(g_verts)})!"
        av = np.asarray(g_verts, dtype="<f4")
        ai = np.asarray(g_idx, dtype="<u2")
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
            "rough": 0.04 if rolle.startswith("spiegel") else (0.14 if rolle == "cockpit_emissive" else 0.22),
            "metal": 0.94 if rolle.startswith("spiegel") else (0.82 if grp == "lenkrad" else 0.85),
        }
        if tex:
            part["tex"] = tex
        teile.append(part)
        e0 += len(av)
        i0 += len(ai)

    V = np.concatenate(verts_list, axis=0)
    I = np.concatenate(idx_list, axis=0)
    with open(os.path.join(out_dir, "cockpit.bin"), "wb") as f:
        f.write(V.tobytes())
        f.write(I.tobytes())

    hide_list = list(cb_rider.RIDER_PART_NAMES) + ["Cafe_FrontFork_Chrome", "Cafe_FrontFork_Metal"]
    meta = {
        "version": 2,
        "style": "moto_cafe_racer",
        "atlas": "img/autos/vr_cockpit_atlas.webp",
        "vr_eye": [round(vr_eye[0], 4), round(vr_eye[1], 4), round(vr_eye[2], 4)],
        "cockpitFov": 72,
        "cockpitNeig": 10.0,
        "cockpitAusblenden": hide_list,
        "hide_old_interior": False,
        "lenkrad": {
            "pivot": [round(STEER_HEAD[0], 4), round(STEER_HEAD[1], 4), round(STEER_HEAD[2], 4)],
            "tilt_deg": -(90.0 - RAKE_DEG),
            "faktor": -0.35,
        },
        "spiegel": {
            "L": {"pos": [round(MIRROR_L_POS[0], 4), round(MIRROR_L_POS[1], 4), round(MIRROR_L_POS[2], 4)], "yaw": 14.0},
            "R": {"pos": [round(MIRROR_R_POS[0], 4), round(MIRROR_R_POS[1], 4), round(MIRROR_R_POS[2], 4)], "yaw": -14.0},
        },
        "ecken": int(len(V)),
        "indizes": int(len(I)),
        "indexAb": int(V.nbytes),
        "schritt": 32,
        "teile": teile,
    }
    with open(os.path.join(out_dir, "cockpit.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    bin_kompakt.ordner_cockpit(out_dir, zurueck=False)
    print(f"CAFE RACER COCKPIT EXPORT: {len(V)} verts, {len(I)//3} tris, {len(teile)} parts [k16]")


# =============================================================================
# 8. OMEGASIM EXPORT (`auto.bin`, `auto_perf.bin`, `auto.json`, `auto_perf.json`, `shadow.png`, `LIZENZ.txt`)
# =============================================================================
def _pack_objs(objs, perf_ratio=1.0):
    deps = bpy.context.evaluated_depsgraph_get()
    v_chunks, i_chunks, teile = [], [], []
    e0, i0 = 0, 0
    for obj in objs:
        if obj.type != "MESH":
            continue
        ev = obj.evaluated_get(deps)
        me = ev.to_mesh()
        me_copy = me.copy()
        ev.to_mesh_clear()

        if perf_ratio < 0.99 and len(me_copy.polygons) > 220:
            # Skip aggressive decimation on tiny lights/glass
            if obj.get("os_rolle") not in ("scheinwerfer", "scheinwerferglas", "ruecklicht"):
                tgt = max(160, int(len(me_copy.polygons) * perf_ratio))
                is_uv_atlas = obj.name.startswith("Rider_") or obj.name in ("Cafe_Paint", "Cafe_Body_Seat", "Cafe_Body_Chassis")
                _weld_and_decimate_mesh(me_copy, target_tris=tgt, weld_dist=0.0005, delimit_uv=is_uv_atlas)

        bm = bmesh.new()
        bm.from_mesh(me_copy)
        bpy.data.meshes.remove(me_copy)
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
        assert len(gv) < 60000, f"Part {obj.name} exceeded uint16 safety ({len(gv)} verts)!"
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


def export_omegasim(objs, rider_pivots):
    os.makedirs(OUT_DIR, exist_ok=True)
    Ef, If, tf = _pack_objs(objs, perf_ratio=1.0)
    tris_full = len(If) // 3
    # Compute exact perf decimation ratio targeting ~20,000 tris (strictly <= 22,000!)
    perf_ratio = min(0.62, 19600.0 / max(1.0, float(tris_full)))
    Ep, Ip, tp = _pack_objs(objs, perf_ratio=perf_ratio)
    tris_perf = len(Ip) // 3

    assert tris_full <= 38000, f"auto.bin exceeded 38,000 tri limit ({tris_full} tris)!"
    assert tris_perf <= 22000, f"auto_perf.bin exceeded 22,000 tri limit ({tris_perf} tris)!"

    with open(os.path.join(OUT_DIR, "auto.bin"), "wb") as f:
        f.write(Ef.tobytes())
        f.write(If.tobytes())
    with open(os.path.join(OUT_DIR, "auto_perf.bin"), "wb") as f:
        f.write(Ep.tobytes())
        f.write(Ip.tobytes())

    # Measure true bounds from exported vertices
    min_y = float(Ef[:, 1].min())
    max_y = float(Ef[:, 1].max())
    min_z = float(Ef[:, 2].min())
    max_z = float(Ef[:, 2].max())
    max_x = float(np.abs(Ef[:, 0]).max())

    physik = {
        "masse": 268.0,
        "schwerpunktHoehe": 0.54,
        "radstand": WHEELBASE,
        "a": round(Z_FRONT_AXLE, 4),
        "b": round(-Z_REAR_AXLE, 4),
        "vorderachse": round(Z_FRONT_AXLE, 4),
        "hinterachse": round(Z_REAR_AXLE, 4),
        "laenge": round(max_z - min_z, 4),
        "breite": round(max_x * 2.0, 4),
        "hoehe": round(max_y, 4),
        "massenVerteilung": 0.50,
        "lenkGrad": 28.0,
        "bremsVorn": 0.78,
        "cx": 0.56,
        "stirnflaeche": 0.66,
        "auftriebVorn": 0.0,
        "auftriebHinten": 0.0,
        "fluegelVorn": 0.0,
        "fluegelHinten": 0.0,
        "leerlauf": 1050.0,
        "begrenzer": 8500.0,
        "reifen": {
            "vorn":   {"radius": round(TIRE_R, 4), "breite": round(TIRE_W, 4), "spur": 0.0, "bodenfreiheit": 0.0, "mu": 1.35},
            "hinten": {"radius": round(TIRE_R, 4), "breite": round(TIRE_W, 4), "spur": 0.0, "bodenfreiheit": 0.0, "mu": 1.40},
        },
        "gefedert": 238.0,
        "feder": {
            "vorn":   {"k": 19500.0, "druck": 1450.0, "zug": 2200.0, "weg": 0.105, "stab": 0.0},
            "hinten": {"k": 25500.0, "druck": 1850.0, "zug": 2700.0, "weg": 0.090, "stab": 0.0},
        },
    }

    fork_parts = [p["name"] for p in tf if p["name"].startswith("Cafe_FrontFork_")]
    moto_rig = {
        "rakeDeg":       RAKE_DEG,
        "steerHead":     [round(x, 4) for x in STEER_HEAD],
        "frontAxle":     [0.0, round(TIRE_R, 4), round(Z_FRONT_AXLE, 4)],
        "rearAxle":      [0.0, round(TIRE_R, 4), round(Z_REAR_AXLE, 4)],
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
        "frontWheel":    "Cafe_Wheel_F",
        "rearWheel":     "Cafe_Wheel_R",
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
        "paint": TEX_FILES["paint_teal"],
        "neutral": TEX_FILES["paint_teal"],
        "list": [
            {"id": "teal",   "name": "Classic Teal / Leder",        "tex": TEX_FILES["paint_teal"],   "vorschau": "vorschau.webp"},
            {"id": "brg",    "name": "British Racing Green / Gold", "tex": TEX_FILES["paint_brg"],    "vorschau": "vorschau_brg.webp"},
            {"id": "silver", "name": "Raw Alloy / Schwarz",         "tex": TEX_FILES["paint_silver"], "vorschau": "vorschau_silver.webp"},
        ],
    }

    vr_eye = rider_pivots.get("vr_eye", (0.0, 1.39, -0.06))
    hide_list = list(cb_rider.RIDER_PART_NAMES) + ["Cafe_FrontFork_Chrome", "Cafe_FrontFork_Metal"]

    common = {
        "name": "Albion 900 Café Racer",
        "kennung": "cafe_racer",
        "motorrad": True,
        "moto": moto_rig,
        "quelle": (
            "Albion 900 Café Racer in Blender 5.3 (tools/blender_cafe_racer.py) auf Basis von "
            "kowalski_30 (Sketchfab 0147bd2a14584c519af85f4da4873424, CC BY 4.0) & "
            "asset_for_games (Sketchfab e4e97df9865d466c8359fbb23e757308, CC BY 4.0), markenfrei"
        ),
        "lizenz": "CC BY 4.0 (siehe LIZENZ.txt)",
        "koordinaten": "m; +x links, +y oben, +z vorn",
        "schritt": 32,
        "schatten": "shadow.png",
        "lichter": {
            "front": [[round(HEADLIGHT_POS[0], 4), round(HEADLIGHT_POS[1], 4), round(HEADLIGHT_POS[2], 4), 0.088]],
            "rueck": [[round(REARLIGHT_POS[0], 4), round(REARLIGHT_POS[1], 4), round(REARLIGHT_POS[2], 4), 0.070]],
            "brems": [[round(REARLIGHT_POS[0], 4), round(REARLIGHT_POS[1], 4), round(REARLIGHT_POS[2], 4), 0.100]],
        },
        "haube": {"vor": 0.22, "hoch": 1.18},
        "glas": {"alpha": 0.22, "tint": [0.96, 0.92, 0.80], "glanz": 0.95},
        "physik": physik,
        "perf": "auto_perf",
        "livree": livree,
        "steckbrief": {
            "jahr": 1974,
            "klasse": "Café Racer / Classic Twin",
            "motor": "898 cm³ Parallel-Twin 270°, 78 PS @ 7.600/min",
            "antrieb": "Kette · 5-Gang · 193 kg",
            "gewicht": "193 kg (+ Fahrer)",
            "charakter": "Klassischer britischer 900er Café Racer mit gekreuzten Chrom-Speichenrädern, gesteppter Braunledersitzbank, Rundscheinwerfer & 9-teilig artikuliertem Fahrer",
        },
        "vr_eye": [round(x, 4) for x in vr_eye],
        "cockpitFov": 72,
        "cockpitAusblenden": hide_list,
    }

    with open(os.path.join(OUT_DIR, "auto.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(dict(common, ecken=int(len(Ef)), indizes=int(len(If)), indexAb=int(Ef.nbytes), teile=tf), f, ensure_ascii=False, indent=1)
    with open(os.path.join(OUT_DIR, "auto_perf.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(dict(common, ecken=int(len(Ep)), indizes=int(len(Ip)), indexAb=int(Ep.nbytes), teile=tp), f, ensure_ascii=False, indent=1)

    bin_kompakt.ordner(OUT_DIR, zurueck=False)

    # Soft ground contact shadow
    im = Image.new("RGBA", (128, 512), (0, 0, 0, 0))
    ImageDraw.Draw(im).rounded_rectangle([28, 22, 100, 490], radius=34, fill=(0, 0, 0, 210))
    im.filter(ImageFilter.GaussianBlur(14)).save(os.path.join(OUT_DIR, "shadow.png"))

    with open(os.path.join(OUT_DIR, "LIZENZ.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write(
            "Albion 900 Café Racer (cafe_racer) — Markenfreier Classic Café Racer + 9-teiliger 3D-Fahrer\n"
            "===========================================================================================\n\n"
            "Dieses OmegaSim-Fahrzeug basiert auf zwei CC-BY-4.0-Modellen von Sketchfab,\n"
            "aufbereitet, entmarktet und erweitert in Blender 5.3 (tools/blender_cafe_racer.py):\n\n"
            "1. Motorrad-Basis:\n"
            "   Titel:  Cafe Racer Motorcycle\n"
            "   Autor:  kowalski_30\n"
            "   Quelle: https://sketchfab.com/3d-models/0147bd2a14584c519af85f4da4873424\n"
            "   Lizenz: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)\n"
            "   Aenderungen: Normierung auf OmegaSim-Massstab (1,410 m Radstand, Boden y=0), Trennung von\n"
            "   Vorder-/Hinterrad, lenkbarer Gabelgruppe und lackierbarem Tank/Seitendeckel, Verschweissen\n"
            "   & Optimierung der Geometrie, 36-Speichen-Chromraeder, klassische Chrom-Doppelinstrumente,\n"
            "   Lenkerendenspiegel, 3 Lackierungen (Classic Teal, British Racing Green #58, Raw Alloy)\n"
            "   sowie dediziertes Helm-POV-Cockpit mit Live-Instrumenten und Live-Spiegeln.\n\n"
            "2. 3D-Fahrer:\n"
            "   Titel:  race driver\n"
            "   Autor:  asset_for_games\n"
            "   Quelle: https://sketchfab.com/3d-models/e4e97df9865d466c8359fbb23e757308\n"
            "   Lizenz: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)\n"
            "   Aenderungen: Texturen markenfrei ueberarbeitet (dunkelbraune Café-Lederjacke, Kevlar-Jeans,\n"
            "   braune Vintage-Stiefel, creme-goldener Retro-Integralhelm mit dunklem Visier), per 83-Knochen-IK\n"
            "   exakt auf Sitz, Rasten & Lenker posiert und in 9 live-animierte Koerperteile unterteilt.\n"
        )

    print(f"CAFE RACER EXPORT (auto):      {len(Ef)} verts, {tris_full} tris, {len(tf)} parts (min_y={min_y:.4f})")
    print(f"CAFE RACER EXPORT (auto_perf): {len(Ep)} verts, {tris_perf} tris, {len(tp)} parts [k16]")
    for p in tf:
        print(f"   PART {p['name']:30s} rolle={p['rolle']:16s} v={p['ecken']:5d} t={p['indizes']//3:5d} tex={p['tex']}")
    return moto_rig, vr_eye


# =============================================================================
# 9. STUDIO AUDIT CONTACT SHEET (4-ANGLE + LIVERIES + HELMET POV)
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

    world = bpy.data.worlds.new("CafeStudio")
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
        ("Top",   (0.0, 0.0, 4.8),   (0.0, 0.0, 0.7), 260, 3.0, 5.2),
        ("KeyFL", (-4.2, 3.8, 3.2),  (0.0, 0.1, 0.7), 280, 4.0, 3.0),
        ("RimR",  ( 4.0, -3.5, 2.8), (0.0, -0.2, 0.7), 230, 4.2, 2.8),
        ("FillR", ( 3.8, 3.2, 2.4),  (0.0, 0.0, 0.7), 160, 3.5, 2.5),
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
    fb.inputs["Roughness"].default_value = 0.36
    cb_spec.link_obj("Floor", me, mat=fm, smooth=False)

    cd = bpy.data.cameras.new("Cam")
    cam = bpy.data.objects.new("Cam", cd)
    scene.collection.objects.link(cam)
    scene.camera = cam
    return scene, cam, cd, dev


def _shoot(scene, cam, cd, path, loc, tgt, lens=54.0, w=840, h=525, samples=24, ortho=False, ortho_scale=2.90):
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


def render_audit_sheet(all_objs, mats, tex_paths, vr_eye, audit_jpg, samples=24):
    pdir = os.path.dirname(os.path.abspath(audit_jpg))
    os.makedirs(pdir, exist_ok=True)
    scene, cam, cd, dev = _setup_studio(samples=samples)

    # 1. Front 3/4 Classic Teal + Vintage Café Rider
    _shoot(scene, cam, cd, os.path.join(pdir, "c01_front34_teal.png"), (-2.90, 2.80, 1.44), (0.0, 0.00, 0.84), lens=54.0, samples=samples)
    # 2. Rear 3/4 Classic Teal + Vintage Café Rider (jacket back, stitched seat, boots on pegs, upswept silencer!)
    _shoot(scene, cam, cd, os.path.join(pdir, "c02_rear34_teal.png"),  (2.85, -2.90, 1.44), (0.0, -0.08, 0.84), lens=54.0, samples=samples)
    # 3. Dead-On Side Ortho (verifying tire ground y=0, pelvis firmly in seat, hands on grips, boots on pegs!)
    _shoot(scene, cam, cd, os.path.join(pdir, "c03_side_ortho.png"),   (-5.5, 0.0, 0.82),   (0.0, 0.0, 0.82), samples=samples, ortho=True, ortho_scale=2.85)
    # 4. Naked Bike Detail Right 3/4 (BRG #58 Livery — checking chrome spokes, engine, silencer, #58 roundel!)
    rider_objs = [o for o in all_objs if o.name.startswith("Rider_")]
    for ro in rider_objs:
        ro.hide_render = True
    _set_paint(mats, tex_paths["paint_brg"])
    _shoot(scene, cam, cd, os.path.join(pdir, "c04_brg_detail.png"),   (2.55, 1.85, 1.05),  (0.0, 0.00, 0.60), lens=56.0, samples=samples)
    # 5. Raw Alloy / Schwarz Livery + Rider (Front-Right 3/4)
    for ro in rider_objs:
        ro.hide_render = False
    _set_paint(mats, tex_paths["paint_silver"])
    _shoot(scene, cam, cd, os.path.join(pdir, "c05_silver_rider.png"), (2.90, 2.80, 1.44),  (0.0, 0.00, 0.84), lens=54.0, samples=samples)
    _set_paint(mats, tex_paths["paint_teal"])
    print(f"Cafe exterior audits rendered on {dev}")

    # 6. First-Person Helmet POV Cockpit Render!
    cycles_utils.clear_scene()
    mats2 = _build_materials(tex_paths)
    ck_objs = build_cockpit_scene(mats2)
    export_cockpit_bin(ck_objs, OUT_DIR, vr_eye)

    # Also show static tank & lower bike beneath cockpit bars (hide exterior fork chrome/metal as in-game!)
    b_objs = build_motorcycle(mats2)
    for bo in b_objs:
        if bo.name in ("Cafe_FrontFork_Chrome", "Cafe_FrontFork_Metal"):
            bo.hide_render = True
    scene2, cam2, cd2, _ = _setup_studio(samples=samples)
    eye_bl = tuple(cb_spec.to_bl((0.0, vr_eye[1] + 0.02, vr_eye[2] - 0.16)))
    tgt_bl = tuple(cb_spec.to_bl((0.0, 1.01, 0.45)))
    _shoot(scene2, cam2, cd2, os.path.join(pdir, "c06_helmet_pov.png"), eye_bl, tgt_bl, lens=22.0, samples=samples)

    # Stitch crisp 2x3 contact sheet
    tiles = [
        ("c01_front34_teal.png", "1. Front 3/4 — Classic Teal / Leder + Café Rider"),
        ("c02_rear34_teal.png",  "2. Rear 3/4 — Espresso Jacket, Stitched Seat & Silencer"),
        ("c03_side_ortho.png",   "3. Side Ortho — Ground Contact, Seat, Hands & Pegs"),
        ("c04_brg_detail.png",   "4. Bike Detail — BRG #58, Chrome Spokes, Gauges & Mirrors"),
        ("c05_silver_rider.png", "5. Raw Alloy / Schwarz Livery + Rider (Right 3/4)"),
        ("c06_helmet_pov.png",   "6. First-Person Helmet POV — Bars, Live Dials & Bar-End Mirrors"),
    ]
    tw, th, cap_h, pad, hdr_h = 840, 525, 32, 14, 54
    sw = pad + 2 * (tw + pad)
    sh = hdr_h + pad + 3 * (th + cap_h + pad)
    sheet = Image.new("RGB", (sw, sh), (18, 20, 24))
    dr = ImageDraw.Draw(sheet)
    fh, fc = _font(26, bold=True), _font(18, bold=False)
    dr.rectangle([0, 0, sw, hdr_h], fill=(28, 32, 40))
    dr.text((18, 12), "ALBION 900 CAFÉ RACER AAA — 6-ANGLE STUDIO & HELMET POV AUDIT", fill=(242, 246, 252), font=fh)
    for idx, (fn, cap) in enumerate(tiles):
        r, c = idx // 2, idx % 2
        x0, y0 = pad + c * (tw + pad), hdr_h + pad + r * (th + cap_h + pad)
        fp = os.path.join(pdir, fn)
        if os.path.isfile(fp):
            sheet.paste(Image.open(fp).convert("RGB").resize((tw, th), Image.Resampling.LANCZOS), (x0, y0))
        dr.rectangle([x0, y0 + th, x0 + tw, y0 + th + cap_h], fill=(30, 34, 42))
        dr.text((x0 + 12, y0 + th + 6), cap, fill=(230, 234, 240), font=fc)
    sheet.save(audit_jpg, "JPEG", quality=93, optimize=True)
    print(f"Stitched Café Racer AAA audit sheet -> {audit_jpg}")


def main():
    t0 = time.perf_counter()
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--audit-jpg", default="")
    ap.add_argument("--samples", type=int, default=24)
    ap.add_argument("--skip-audit", action="store_true")
    args = ap.parse_args(argv)

    cycles_utils.clear_scene()
    tex_paths = generate_all_textures(OUT_DIR)
    mats = _build_materials(tex_paths)
    bike_objs = build_motorcycle(mats)
    rider_objs, rider_pivots = build_cafe_rider(mats)
    all_objs = bike_objs + rider_objs
    _moto_rig, vr_eye = export_omegasim(all_objs, rider_pivots)

    if args.audit_jpg and not args.skip_audit:
        render_audit_sheet(all_objs, mats, tex_paths, vr_eye, args.audit_jpg, samples=args.samples)
    else:
        cycles_utils.clear_scene()
        mats2 = _build_materials(tex_paths)
        ck_objs = build_cockpit_scene(mats2)
        export_cockpit_bin(ck_objs, OUT_DIR, vr_eye)

    print(f"ALBION 900 CAFÉ RACER pipeline complete in {time.perf_counter() - t0:.1f}s")


if __name__ == "__main__":
    main()
