#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""AAA Texture Atlas Builder for 1984 Murasama CB400 + Rigged Sketchfab Rider.

Builds:
  1. 3 x 1024x1024 1984 CB400N Euro paint liveries (`cb400_rot.webp`, `cb400_schwarz.webp`, `cb400_racing.webp`):
     - Deep glossy 1984 clearcoat tones, crisp Euro multi-layer pinstripes, metallic silver 'MURASAMA'
       tank emblem, 'CB 400' / '#40' side-cover decals, striped front fender & ducktail.
  2. 2048x2048 Bike Mechanical Atlas (`cb400_metal.webp`):
     - [0..1024, 0..1024]   (UV [0.0..0.5, 0.5..1.0]): Debranded Sketchfab Image_0 (real fluted headlight,
       amber blinkers, ruby taillight, brushed steel brake disc — HONDA badge & CB750F photo cleanly erased!)
     - [1024..2048, 0..1024](UV [0.5..1.0, 0.5..1.0]): Upscaled Sketchfab Image_3 (real tach/speedo faces,
       engine fins, tire tread, frame/fork shading!)
     - [0..1024, 1024..2048](UV [0.0..0.5, 0.0..0.5]): Procedural AAA chrome, brushed aluminum,
       black-anodized Reverse-Comstar alloy channel, satin chassis black & baffle!
     - [1024..2048, 1024..2048](UV [0.5..1.0, 0.0..0.5]): Vintage plate 'K CB 400', machined brushed-alu
       'MURASAMA' crankcase medallion, ribbed seat leather & drilled brake disc!
  3. 2048x2048 Rider Atlas (`cb400_rider.webp`):
     - [0..1024, 0..1024]   (UV [0.0..0.5, 0.5..1.0]): Cleaned Sketchfab Wolf3D_Outfit_Top (all 'LONE WOLF',
       'METAVERSE', 'COOL MOTORS', 'RPM MMXIII', wolf & '3D' cleanly replaced with retro 1984 chevron + #40!)
     - [1024..2048, 0..1024](UV [0.5..1.0, 0.5..1.0]): Cleaned Sketchfab Wolf3D_Outfit_Bottom (armored black
       leather pants + wolf badge removed!)
     - [0..1024, 1024..2048](UV [0.0..0.5, 0.0..0.5]): Upscaled Sketchfab Wolf3D_Headwear (red/white/silver
       racing helmet with upgraded sleek glossy dark-smoke polycarbonate visor!)
     - [1024..1536, 1024..1536](UV [0.50..0.75, 0.25..0.50]): Sketchfab Wolf3D_Outfit_Footwear (armored boots!)
     - [1536..2048, 1024..1536](UV [0.75..1.00, 0.25..0.50]): Custom armored black & red leather racing gloves!
     - [1024..1536, 1536..2048](UV [0.50..0.75, 0.00..0.25]): Matte dark charcoal Nomex balaclava/neck gaiter!
  4. 128x128 RGBA `cb400_glass.webp` for crystal-clear headlight glass lens!
"""
import io
import json
import math
import os
import struct
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

from . import spec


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
    """Read embedded PNG/JPEG/WebP images directly from a GLB binary without needing Blender scene load."""
    with open(glb_path, "rb") as f:
        magic, version, length = struct.unpack("<4sII", f.read(12))
        assert magic == b"glTF", f"Not a valid GLB: {glb_path}"
        j_len, j_type = struct.unpack("<II", f.read(8))
        gltf = json.loads(f.read(j_len).decode("utf-8"))
        b_len, b_type = struct.unpack("<II", f.read(8))
        bin_buf = f.read(b_len)

    bvs = gltf.get("bufferViews", [])
    out = {}
    for idx, img_def in enumerate(gltf.get("images", [])):
        bv_idx = img_def.get("bufferView")
        if bv_idx is None:
            continue
        bv = bvs[bv_idx]
        off = bv.get("byteOffset", 0)
        sz = bv["byteLength"]
        raw = bin_buf[off : off + sz]
        im = Image.open(io.BytesIO(raw)).convert("RGBA")
        out[idx] = im
    return out


# =============================================================================
# 1. 1984 CB400N EURO PAINT LIVERIES (1024x1024)
# =============================================================================
# UV layout (u left->right, v bottom->top; PIL y = (1 - v) * 1024):
#   [0.00..1.00, 0.50..1.00] (PIL x=0..1024, y=0..512):    Tank flank & crown (Euro stripes + 'MURASAMA')
#   [0.00..0.50, 0.00..0.50] (PIL x=0..512,  y=512..1024): Side cover panel ('CB 400' / '#40' + stripes)
#   [0.50..1.00, 0.00..0.50] (PIL x=512..1024,y=512..1024):Ducktail rear cowl & front fender
def generate_paint_livery(lid, base_rgb, stripe_rgb, accent_rgb, out_path):
    W = H = 1024
    im = Image.new("RGB", (W, H), base_rgb)
    dr = ImageDraw.Draw(im)

    # Subtle rich automotive metallic clearcoat sheen gradient on tank region
    arr = np.asarray(im, dtype=np.float32)
    yy = np.linspace(0.0, 1.0, 512, dtype=np.float32)[:, None, None]
    sheen = 1.0 + 0.11 * np.sin(yy * math.pi) - 0.06 * np.cos(yy * math.pi * 2.0)
    arr[:512] = np.clip(arr[:512] * sheen, 0, 255)
    im = Image.fromarray(arr.astype(np.uint8), "RGB")
    dr = ImageDraw.Draw(im)

    # ---- A. Tank Flank & Top [PIL x=0..1024, y=0..512] ----
    # Continuous vertical mapping from tank bottom (PIL y=512, y_os=0.735) to tank crown (PIL y=0, y_os=0.960)!
    # Flat flank is PIL y=210..440 (y_os=0.765..0.870); curved shoulder/top crown is PIL y=0..195 (y_os=0.875..0.960)!
    if lid == "racing":
        # Classic 1984 Suzuka 8-Hour Endurance White / Royal Blue / Racing Red scheme!
        dr.rectangle([0, 0, 1024, 150], fill=stripe_rgb)          # Royal blue top crown stripe
        dr.rectangle([0, 150, 1024, 166], fill=accent_rgb)        # Red thin border
        dr.rectangle([0, 336, 1024, 386], fill=stripe_rgb)        # Main royal blue flank sweep
        dr.rectangle([0, 386, 1024, 400], fill=(242, 244, 248))   # Crisp white gap
        dr.rectangle([0, 400, 1024, 512], fill=accent_rgb)        # Racing red lower belly!
    else:
        # Iconic 1984 CB400N Euro double-pinstripe speed band along lower tank knee-line!
        dr.rectangle([0, 336, 1024, 348], fill=accent_rgb)        # Upper fine gold/red pinstripe
        dr.rectangle([0, 356, 1024, 402], fill=stripe_rgb)        # Main bold white/gold Euro stripe
        dr.rectangle([0, 410, 1024, 424], fill=accent_rgb)        # Lower accent pinstripe
        # Subtle dark panel edge along very bottom seam
        dr.rectangle([0, 490, 1024, 512], fill=tuple(max(0, int(c * 0.55)) for c in base_rgb))

    # Crisp 1984 brushed-silver embossed 'MURASAMA' tank badge centered cleanly on FLAT vertical flank (y=266)!
    f_tank = _font(58, bold=True)
    txt = "MURASAMA"
    bb = dr.textbbox((0, 0), txt, font=f_tank)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    tx = 512 - tw // 2 - bb[0]
    ty = 266 - th // 2 - bb[1]
    dr.text((tx + 3, ty + 3), txt, fill=(14, 16, 20), font=f_tank)
    badge_col = (24, 44, 110) if lid == "racing" else (240, 244, 248)
    if lid == "schwarz":
        badge_col = (232, 190, 74)
    dr.text((tx, ty), txt, fill=badge_col, font=f_tank)
    dr.rectangle([512 - tw // 2, ty + th + 10, 512 + tw // 2, ty + th + 15], fill=accent_rgb)

    # ---- B. Side Cover Panel [PIL x=0..512, y=512..1024] ----
    dr.rectangle([0, 512, 512, 1024], fill=base_rgb)
    # Continuing Euro stripe across lower side panel!
    dr.rectangle([0, 862, 512, 874], fill=accent_rgb)
    dr.rectangle([0, 880, 512, 922], fill=stripe_rgb)
    dr.rectangle([0, 928, 512, 942], fill=accent_rgb)
    if lid == "racing":
        # Classic black-bordered white endurance #40 race roundel!
        dr.rectangle([0, 942, 512, 1024], fill=accent_rgb)
        dr.ellipse([106, 548, 406, 848], fill=(246, 247, 249), outline=(18, 20, 24), width=12)
        dr.ellipse([122, 564, 390, 832], outline=stripe_rgb, width=5)
        f_num = _font(154, bold=True)
        bb = dr.textbbox((0, 0), "40", font=f_num)
        dr.text(
            (256 - (bb[2] - bb[0]) // 2 - bb[0], 696 - (bb[3] - bb[1]) // 2 - bb[1]),
            "40",
            fill=(16, 18, 22),
            font=f_num,
        )
    else:
        # Authentic 1984 CB400N rectangular black-and-chrome badge plate: "CB 400"
        dr.rounded_rectangle([66, 650, 446, 784], radius=18, fill=(20, 22, 26), outline=(224, 230, 238), width=7)
        dr.rounded_rectangle([76, 660, 436, 774], radius=12, outline=accent_rgb, width=3)
        f_cb = _font(78, bold=True)
        bb = dr.textbbox((0, 0), "CB 400", font=f_cb)
        dr.text(
            (256 - (bb[2] - bb[0]) // 2 - bb[0], 714 - (bb[3] - bb[1]) // 2 - bb[1]),
            "CB 400",
            fill=(242, 245, 250) if lid == "rot" else (232, 190, 74),
            font=f_cb,
        )

    # ---- C. Ducktail Rear Cowl & Front Fender [PIL x=512..1024, y=512..1024] ----
    # Mapped with center along x=768 (fender & tail centerline) so twin stripes run cleanly fore-aft!
    dr.rectangle([512, 512, 1024, 1024], fill=base_rgb)
    dr.rectangle([736, 512, 800, 1024], fill=stripe_rgb)
    dr.rectangle([718, 512, 730, 1024], fill=accent_rgb)
    dr.rectangle([806, 512, 818, 1024], fill=accent_rgb)

    _save_webp(im, out_path, quality=92)
    return im


# =============================================================================
# 2. 2048x2048 BIKE MECHANICAL / DETAIL ATLAS (`cb400_metal.webp`)
# =============================================================================
# Procedural UV rects inside bottom half (Blender UV: u=0..1, v=0..0.5):
UV_CHROME      = (0.02, 0.27, 0.23, 0.48)  # PIL x=0..512,    y=1024..1536
UV_BRUSHED_ALU = (0.27, 0.27, 0.48, 0.48)  # PIL x=512..1024, y=1024..1536
UV_COMSTAR_BLK = (0.02, 0.02, 0.23, 0.23)  # PIL x=0..512,    y=1536..2048
UV_SATIN_BLK   = (0.27, 0.02, 0.48, 0.23)  # PIL x=512..1024, y=1536..2048
UV_PLATE       = (0.52, 0.26, 0.74, 0.49)  # PIL x=1024..1536,y=1024..1536
UV_MEDALLION   = (0.76, 0.26, 0.99, 0.49)  # PIL x=1536..2048,y=1024..1536
UV_SEAT_RIB    = (0.52, 0.02, 0.74, 0.23)  # PIL x=1024..1536,y=1536..2048
UV_DRILLED_DSC = (0.76, 0.02, 0.99, 0.23)  # PIL x=1536..2048,y=1536..2048


def generate_metal_atlas(out_path):
    imgs = _extract_glb_images(spec.BIKE_GLB)
    W = H = 2048
    atlas = Image.new("RGB", (W, H), (24, 26, 30))

    # --- Quadrant TL [0..1024, 0..1024]: Debranded Sketchfab Image_0 (headlight, blinkers, taillight, disc) ---
    im0 = imgs[0].convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
    d0 = ImageDraw.Draw(im0)
    # 1. Erase top-left CB750F HONDA photo sticker cleanly to charcoal
    d0.rectangle([0, 0, 342, 248], fill=(22, 24, 28))
    # 2. Erase 'HONDA' stamped badge inside brake-disc center (center=(652, 340), r=112) -> clean spun aluminum!
    cx, cy, r_med = 652, 340, 114
    d0.ellipse([cx - r_med, cy - r_med, cx + r_med, cy + r_med], fill=(176, 182, 190), outline=(92, 98, 106), width=6)
    for rr in range(18, r_med - 6, 8):
        shade = 166 + int(16 * math.sin(rr * 0.25))
        d0.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], outline=(shade, shade + 2, shade + 5), width=3)
    # Subtle 3 stainless Allen cover screws (authentic vintage cover detail, ZERO brand logo)
    for ang_d in (235, 305, 90):
        a = math.radians(ang_d)
        sx, sy = cx + 76 * math.cos(a), cy + 76 * math.sin(a)
        d0.ellipse([sx - 11, sy - 11, sx + 11, sy + 11], fill=(74, 78, 86), outline=(218, 222, 228), width=3)
    atlas.paste(im0, (0, 0))

    # --- Quadrant TR [1024..2048, 0..1024]: Upscaled Sketchfab Image_3 (gauges, engine fins, tire tread) ---
    im3 = imgs[3].convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
    atlas.paste(im3, (1024, 0))

    dr = ImageDraw.Draw(atlas)

    # --- Quadrant BL [0..1024, 1024..2048]: Procedural AAA Metal / Chrome / Comstar / Satin Black ---
    # 1. Mirror Chrome [0..512, 1024..1536]
    for y in range(1024, 1536):
        t = (y - 1024) / 512.0
        v = int(218 + 30 * math.sin(t * math.pi * 2.0))
        dr.line([(0, y), (511, y)], fill=(v, min(255, v + 3), min(255, v + 7)))

    # 2. Brushed Cast Aluminum [512..1024, 1024..1536]
    dr.rectangle([512, 1024, 1024, 1536], fill=(178, 184, 192))
    for y in range(1024, 1536, 4):
        v = 172 + int(14 * math.sin(y * 0.37))
        dr.line([(512, y), (1023, y)], fill=(v, v + 2, v + 5), width=2)

    # 3. Black-Anodized Reverse-Comstar Spoke Channel + Brushed Silver Edges [0..512, 1536..2048]
    dr.rectangle([0, 1536, 512, 2048], fill=(24, 26, 30))
    for y in range(1536, 2048, 6):
        v = 24 + int(5 * math.sin(y * 0.45))
        dr.line([(0, y), (511, y)], fill=(v, v + 1, v + 3), width=2)
    # Brushed metallic rim lines on outer edges of Comstar UV strip
    dr.rectangle([0, 1536, 54, 2048], fill=(198, 204, 212))
    dr.rectangle([458, 1536, 512, 2048], fill=(198, 204, 212))

    # 4. Satin Chassis Black & Exhaust Baffle [512..1024, 1536..2048]
    dr.rectangle([512, 1536, 1024, 2048], fill=(18, 20, 24))

    # --- Quadrant BR [1024..2048, 1024..2048]: License Plate, Engine Medallion, Seat, Drilled Rotor ---
    # 5. Vintage German Motorcycle Plate 'K CB 400' [1024..1536, 1024..1536]
    dr.rectangle([1024, 1024, 1536, 1536], fill=(20, 22, 26))
    dr.rounded_rectangle([1048, 1048, 1512, 1512], radius=22, fill=(242, 244, 246), outline=(18, 20, 24), width=14)
    dr.text((1205, 1074), "K", fill=(16, 18, 22), font=_font(144, bold=True))
    dr.ellipse([1346, 1118, 1396, 1168], fill=(212, 42, 38), outline=(44, 46, 50), width=4)
    dr.ellipse([1346, 1184, 1396, 1234], fill=(42, 118, 210), outline=(44, 46, 50), width=4)
    dr.text((1092, 1272), "CB 400", fill=(16, 18, 22), font=_font(126, bold=True))

    # 6. Machined Cast-Aluminum 'MURASAMA' Engine Side-Cover Medallion [1536..2048, 1024..1536]
    mcx, mcy = 1792, 1280
    dr.rectangle([1536, 1024, 2048, 1536], fill=(162, 168, 176))
    for rr in range(20, 248, 8):
        v = 164 + int(18 * math.sin(rr * 0.16))
        dr.ellipse([mcx - rr, mcy - rr, mcx + rr, mcy + rr], outline=(v, v + 2, v + 5), width=4)
    dr.ellipse([mcx - 238, mcy - 238, mcx + 238, mcy + 238], outline=(62, 66, 74), width=10)
    # Recessed black-enameled nameplate bar with crisp brushed silver 'MURASAMA'
    dr.rounded_rectangle([mcx - 196, mcy - 44, mcx + 196, mcy + 44], radius=16, fill=(24, 26, 30), outline=(218, 224, 232), width=6)
    f_eng = _font(58, bold=True)
    bb = dr.textbbox((0, 0), "MURASAMA", font=f_eng)
    dr.text((mcx - (bb[2] - bb[0]) // 2 - bb[0], mcy - (bb[3] - bb[1]) // 2 - bb[1]), "MURASAMA", fill=(232, 236, 242), font=f_eng)
    for sx, sy in ((mcx - 110, mcy - 130), (mcx + 110, mcy - 130), (mcx, mcy + 145)):
        dr.ellipse([sx - 18, sy - 18, sx + 18, sy + 18], fill=(82, 86, 94), outline=(218, 224, 232), width=4)

    # 7. Ribbed Black Seat Leather [1024..1536, 1536..2048]
    dr.rectangle([1024, 1536, 1536, 2048], fill=(22, 24, 28))
    for y in range(1544, 2048, 20):
        dr.line([(1024, y), (1536, y)], fill=(34, 36, 42), width=6)
        dr.line([(1024, y + 7), (1536, y + 7)], fill=(14, 15, 18), width=4)

    # 8. Drilled Steel Brake Disc [1536..2048, 1536..2048]
    dcx, dcy = 1792, 1792
    dr.rectangle([1536, 1536, 2048, 2048], fill=(148, 154, 162))
    for r_i in range(74, 244, 8):
        c = 166 if (r_i // 8) % 2 else 132
        dr.ellipse([dcx - r_i, dcy - r_i, dcx + r_i, dcy + r_i], outline=(c, c + 2, c + 5), width=4)
    dr.ellipse([dcx - 98, dcy - 98, dcx + 98, dcy + 98], fill=(38, 42, 48), outline=(188, 194, 202), width=7)
    for k in range(18):
        a = 2.0 * math.pi * k / 18.0
        for rr in (134, 170, 206):
            hx = dcx + rr * math.cos(a + rr * 0.004)
            hy = dcy + rr * math.sin(a + rr * 0.004)
            dr.ellipse([hx - 7, hy - 7, hx + 7, hy + 7], fill=(20, 22, 26))

    _save_webp(atlas, out_path, quality=90)
    return atlas


# =============================================================================
# 3. 2048x2048 SKETCHFAB RIDER TEXTURE ATLAS (`cb400_rider.webp`)
# =============================================================================
# UV tile transforms inside 2048x2048 cb400_rider.webp (u left->right, v bottom->top):
RIDER_UV_TILES = {
    "Wolf3D_Outfit_Top":      (0.00, 0.50, 0.50, 1.00),  # PIL [0..1024,    0..1024]
    "Wolf3D_Outfit_Bottom":   (0.50, 0.50, 1.00, 1.00),  # PIL [1024..2048, 0..1024]
    "Wolf3D_Headwear":        (0.00, 0.00, 0.50, 0.50),  # PIL [0..1024,    1024..2048]
    "Wolf3D_Outfit_Footwear": (0.50, 0.25, 0.75, 0.50),  # PIL [1024..1536, 1024..1536]
    "Wolf3D_Body":            (0.75, 0.25, 1.00, 0.50),  # PIL [1536..2048, 1024..1536] (Gloves!)
    "Wolf3D_Skin":            (0.50, 0.00, 0.75, 0.25),  # PIL [1024..1536, 1536..2048] (Nomex balaclava!)
}


def _clean_jacket_texture(im_top):
    """Remove 'LONE WOLF', 'METAVERSE', wolf head, 'COOL MOTORS', 'RPM MMXIII', '3D' from Sketchfab jacket
    and paint a classy 1984 retro racing chevron + #40 stripe matching the jacket's crimson/black/gold leather!"""
    im = im_top.convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
    dr = ImageDraw.Draw(im)

    # 1. Clean BOTH halves of jacket BACK panel (left UV edge x=0..224, right UV edge x=538..768, y=50..495)
    # Note: In UV space the jacket back is UPSIDE-DOWN (waist at y~60, shoulders/collar at y~470!)
    # and the vertical back centerline runs along x=0 (left edge) and x=760 (right edge)!
    # Paint deep matte charcoal leather across the back torso + bold crimson upper shoulder yoke + crisp
    # white & gold retro racing chevron pointing down the spine!
    dark_l = (32, 29, 30)
    crimson = (196, 26, 28)
    cream = (238, 240, 242)
    gold = (224, 180, 56)

    # Left-edge back half (centerline at x=0, outer seam around x=200)
    dr.polygon([(0, 52), (168, 42), (218, 240), (195, 488), (0, 496)], fill=dark_l)
    # Crimson upper shoulder yoke (remember y=340..490 is UPPER back near shoulders!)
    dr.polygon([(0, 340), (206, 286), (194, 488), (0, 496)], fill=crimson)
    # Crisp gold + cream retro chevron across mid-back (points toward waist y=180 at centerline x=0!)
    dr.polygon([(0, 248), (198, 306), (202, 342), (0, 284)], fill=cream)
    dr.polygon([(0, 232), (196, 290), (198, 304), (0, 246)], fill=gold)
    dr.polygon([(0, 288), (204, 346), (206, 360), (0, 302)], fill=gold)
    # Twin vertical cream/gold center racing stripes along lower back spine (near x=0..38)
    dr.rectangle([0, 56, 24, 232], fill=cream)
    dr.rectangle([28, 56, 38, 232], fill=gold)

    # Right-edge back half (centerline at x=752, outer seam around x=555 — mirror of left half!)
    dr.polygon([(758, 52), (590, 42), (538, 240), (560, 488), (758, 496)], fill=dark_l)
    dr.polygon([(758, 340), (550, 286), (562, 488), (758, 496)], fill=crimson)
    dr.polygon([(758, 248), (556, 306), (552, 342), (758, 284)], fill=cream)
    dr.polygon([(758, 232), (558, 290), (556, 304), (758, 246)], fill=gold)
    dr.polygon([(758, 288), (550, 346), (548, 360), (758, 302)], fill=gold)
    dr.rectangle([732, 56, 758, 232], fill=cream)
    dr.rectangle([718, 56, 728, 232], fill=gold)

    # Subtle leather grain shading on painted back panels so they blend naturally with original folds
    arr = np.asarray(im, dtype=np.float32)
    rng = np.random.default_rng(1984)
    noise = rng.normal(0.0, 3.2, size=(460, 224, 1)).astype(np.float32)
    arr[42:502, 0:224] = np.clip(arr[42:502, 0:224] + noise, 0, 255)
    arr[42:502, 536:760] = np.clip(arr[42:502, 536:760] + noise, 0, 255)
    im = Image.fromarray(arr.astype(np.uint8), "RGB")
    dr = ImageDraw.Draw(im)

    # 2. Clean LEFT sleeve text ('RPM MMXIII' + 'COOL MOTORS') at x=290..448, y=670..835
    dr.polygon([(308, 665), (424, 650), (432, 740), (316, 748)], fill=(34, 31, 30))
    # Inside red-gold shoulder badge shield (x=312..432, y=754..818): replace 'COOL MOTORS' with clean gold bar!
    dr.rounded_rectangle([314, 752, 434, 818], radius=10, fill=(28, 26, 26), outline=crimson, width=5)
    dr.rectangle([332, 774, 416, 784], fill=cream)
    dr.rectangle([344, 792, 404, 800], fill=gold)

    # 3. Clean RIGHT sleeve '3 D' skull/helmet badge at x=608..716, y=820..922
    dr.rounded_rectangle([606, 824, 718, 922], radius=12, fill=(28, 26, 26), outline=crimson, width=5)
    dr.ellipse([630, 842, 694, 906], fill=cream, outline=gold, width=4)
    f_sl = _font(38, bold=True)
    bb = dr.textbbox((0, 0), "40", font=f_sl)
    dr.text((662 - (bb[2] - bb[0]) // 2 - bb[0], 873 - (bb[3] - bb[1]) // 2 - bb[1]), "40", fill=(20, 22, 26), font=f_sl)

    return im


def _clean_pants_texture(im_bot):
    """Keep rich Sketchfab leather pants folds & knee armor, remove small wolf badge at bottom-left."""
    im = im_bot.convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
    dr = ImageDraw.Draw(im)
    # Paint over small white wolf logo at bottom-left (x=54..156, y=752..858)
    dr.rounded_rectangle([54, 754, 156, 856], radius=16, fill=(44, 42, 52), outline=(66, 64, 76), width=4)
    return im


def _clean_helmet_texture(im_head):
    """Upscale Sketchfab helmet to 1024x1024 and upgrade visor to sleek uniform dark-smoke polycarbonate!"""
    im = im_head.convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
    dr = ImageDraw.Draw(im)
    # Visor outer & inner arches sit cleanly at PIL [16..356, 704..1006] (2x of [8..178, 352..503])!
    # Paint crisp deep dark-smoke tinted polycarbonate gradient with subtle glossy horizon reflection!
    for y0, y1 in ((712, 858), (862, 1002)):
        for y in range(y0, y1):
            t = (y - y0) / float(max(1, y1 - y0))
            # Dark smoky blue-black polycarbonate with slight specular sheen band near top third
            sheen = math.exp(-((t - 0.28) / 0.16) ** 2) * 26.0
            r = int(12 + sheen * 0.85)
            g = int(15 + sheen * 0.95)
            b = int(22 + sheen * 1.15)
            dr.line([(62, y), (308, y)], fill=(r, g, b))
    return im


def _build_racing_gloves_tile():
    """Build 512x512 black & red armored leather motorcycle racing gloves tile for Wolf3D_Body hands!"""
    im = Image.new("RGB", (512, 512), (24, 24, 28))
    dr = ImageDraw.Draw(im)
    # Subtle textured black perforated leather across fingers & palm
    rng = np.random.default_rng(400)
    arr = np.asarray(im, dtype=np.float32)
    arr += rng.normal(0.0, 4.0, size=(512, 512, 1))
    # Perforation dots + charcoal seam grid
    for y in range(8, 512, 12):
        for x in range(8, 512, 12):
            arr[y : y + 2, x : x + 2] *= 0.65
    im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")
    dr = ImageDraw.Draw(im)
    # Red leather knuckle guard accents + white racing cuff stitching matching jacket red/white/black!
    # Hands UV lies around PIL x=[190..505], y=[195..475] (palm/knuckles in middle, wrists on right)
    dr.rounded_rectangle([240, 235, 365, 290], radius=14, fill=(176, 24, 26), outline=(56, 56, 62), width=4)
    dr.rounded_rectangle([390, 220, 470, 278], radius=12, fill=(176, 24, 26), outline=(56, 56, 62), width=4)
    dr.line([(180, 445), (508, 445)], fill=(228, 230, 234), width=5)
    dr.line([(180, 456), (508, 456)], fill=(186, 26, 28), width=8)
    return im


def _build_balaclava_tile():
    """512x512 matte dark charcoal Nomex racing balaclava / neck gaiter (eliminates bare skin neck!)."""
    im = Image.new("RGB", (512, 512), (26, 28, 32))
    dr = ImageDraw.Draw(im)
    for y in range(0, 512, 8):
        v = 24 + (4 if (y // 8) % 2 else 0)
        dr.line([(0, y), (512, y)], fill=(v, v + 1, v + 3), width=3)
    return im


def generate_rider_atlas(out_path):
    imgs = _extract_glb_images(spec.RIDER_GLB)
    # From rider_inspect.json:
    #   Image_3  (idx 3): Wolf3D_Headwear diffuse (512x512)
    #   Image_7  (idx 7): Wolf3D_Outfit_Bottom diffuse (1024x1024)
    #   Image_9  (idx 9): Wolf3D_Outfit_Footwear diffuse (512x512)
    #   Image_11 (idx 11): Wolf3D_Outfit_Top diffuse (1024x1024)
    atlas = Image.new("RGB", (2048, 2048), (24, 24, 28))

    atlas.paste(_clean_jacket_texture(imgs[11]), (0, 0))
    atlas.paste(_clean_pants_texture(imgs[7]), (1024, 0))
    atlas.paste(_clean_helmet_texture(imgs[3]), (0, 1024))
    atlas.paste(imgs[9].convert("RGB").resize((512, 512), Image.Resampling.LANCZOS), (1024, 1024))
    atlas.paste(_build_racing_gloves_tile(), (1536, 1024))
    atlas.paste(_build_balaclava_tile(), (1024, 1536))
    # Bottom-right corner [1536..2048, 1536..2048]: glossy dark visor backup
    ImageDraw.Draw(atlas).rectangle([1536, 1536, 2048, 2048], fill=(16, 20, 28))

    _save_webp(atlas, out_path, quality=89)
    return atlas


def generate_glass_tex(out_path):
    im = Image.new("RGBA", (128, 128), (225, 236, 248, 86))
    _save_webp(im, out_path, quality=90)
    return im


def generate_all_textures(out_dir):
    os.makedirs(out_dir, exist_ok=True)
    paths = {}
    for lid, _name, b_rgb, s_rgb, a_rgb in spec.LIVERIES:
        p = os.path.join(out_dir, spec.TEX_FILES[f"paint_{lid}"])
        generate_paint_livery(lid, b_rgb, s_rgb, a_rgb, p)
        paths[f"paint_{lid}"] = p
    for k, fn, fn_gen in (
        ("metal", spec.TEX_FILES["metal"], generate_metal_atlas),
        ("rider", spec.TEX_FILES["rider"], generate_rider_atlas),
        ("glass", spec.TEX_FILES["glass"], generate_glass_tex),
    ):
        p = os.path.join(out_dir, fn)
        fn_gen(p)
        paths[k] = p
    return paths
