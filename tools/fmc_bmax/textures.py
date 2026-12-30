#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""High-resolution procedural + donor-repainted PBR textures for the 2013 FMC B-Max (fmc_bmax).

Pass 2 Refinements:
  - Silky automotive metallic clearcoat paints (eliminates coarse metallic flake noise in Burnished Glow!)
  - Refined wraparound boomerang taillight crystal reverse/turn strip framed cleanly inside ruby red
  - Fixed horizontally mirrored `21.0°` climate display on Fiesta's mirrored climate UV island!
  - Refined door-card UV coloring so upper window sill stays sleek charcoal anthracite while lower
    door pocket has authentic B-Max Cognac/Saddle-Brown leather!
  - Sleeker satin brushed-titanium metallic silver for steering wheel V-spoke!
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


def _save_webp(im, path, quality=92):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path, "WEBP", quality=quality, method=6)


def _make_paint_tex(rgb, path, metallic_flake=0.0):
    """Create a silky 512x512 automotive clearcoat paint texture (ultra-fine micro-flake, zero blotch!)."""
    w, h = 512, 512
    arr = np.zeros((h, w, 3), dtype=np.float32)
    arr[:, :, 0] = rgb[0]
    arr[:, :, 1] = rgb[1]
    arr[:, :, 2] = rgb[2]
    if metallic_flake > 0.0:
        rng = np.random.default_rng(201305)
        # Ultra-fine subtle pearlescent shimmer (max +-2.5 levels — silky smooth in Cycles & WebGL!)
        noise = rng.normal(0.0, metallic_flake * 3.0, (h, w, 1)).astype(np.float32)
        arr = np.clip(arr + noise, 0, 255)
    im = Image.fromarray(arr.astype(np.uint8), "RGB")
    _save_webp(im, path, quality=92)
    return im


def _extract_fiesta_image_by_index(glb_path, target_idx=9):
    """Extract embedded texture image #target_idx directly from car_fiesta13.glb."""
    with open(glb_path, "rb") as f:
        magic, ver, length = struct.unpack("<III", f.read(12))
        clen, ctype = struct.unpack("<II", f.read(8))
        hdr = json.loads(f.read(clen).decode("utf-8"))
        blen, btype = struct.unpack("<II", f.read(8))
        bin_data = f.read(blen)

    imgs = hdr.get("images", [])
    bvs = hdr.get("bufferViews", [])
    if target_idx < len(imgs):
        im_def = imgs[target_idx]
        if "bufferView" in im_def:
            bv = bvs[im_def["bufferView"]]
            off = bv.get("byteOffset", 0)
            ln = bv["byteLength"]
            return Image.open(io.BytesIO(bin_data[off : off + ln])).convert("RGB")
    for im_def in imgs:
        if "bufferView" not in im_def:
            continue
        bv = bvs[im_def["bufferView"]]
        off = bv.get("byteOffset", 0)
        ln = bv["byteLength"]
        cand = Image.open(io.BytesIO(bin_data[off : off + ln])).convert("RGB")
        if cand.size == (256, 512):
            arr = np.asarray(cand)
            bl = arr[260:420, 0:110]
            if np.mean(bl[:, :, 0].astype(float) - bl[:, :, 2].astype(float)) > 15.0:
                return cand
    return None


def generate_details_atlas(out_path):
    """Build the 2048x2048 exterior details UV atlas."""
    W = H = 2048
    im = Image.new("RGB", (W, H), (28, 30, 34))
    dr = ImageDraw.Draw(im)

    # ---- 1. Bright Gleaming Crystal Chrome Headlight Optics [PIL 0..1024, 0..1024] ----
    for y in range(0, 1024):
        g = int(218 + 30 * math.sin(y / 1024.0 * math.pi))
        dr.line([(0, y), (1023, y)], fill=(g, g + 3, min(255, g + 7)))
    for x in range(28, 1000, 44):
        dr.line([(x, 30), (x, 990)], fill=(192, 198, 208), width=4)
    # Main halogen/projector dome
    cx, cy, rr = 640, 480, 220
    dr.ellipse([cx - rr - 20, cy - rr - 20, cx + rr + 20, cy + rr + 20], fill=(242, 246, 252), outline=(125, 134, 146), width=10)
    dr.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], fill=(204, 218, 234), outline=(92, 100, 112), width=8)
    dr.ellipse([cx - 125, cy - 125, cx + 125, cy + 125], fill=(248, 252, 255))
    dr.ellipse([cx - 65, cy - 65, cx + 65, cy + 65], fill=(255, 255, 255))
    # Inner high-beam reflector
    hx, hy, hr = 265, 515, 165
    dr.ellipse([hx - hr, hy - hr, hx + hr, hy + hr], fill=(234, 240, 248), outline=(114, 122, 134), width=8)
    dr.ellipse([hx - 95, hy - 95, hx + 95, hy + 95], fill=(252, 254, 255))
    # Subtle warm amber corner turn-signal jewel
    dr.ellipse([830, 595, 960, 725], fill=(236, 152, 42), outline=(156, 90, 20), width=6)
    dr.ellipse([864, 630, 926, 692], fill=(255, 212, 108))
    # Titanium lower LED DRL strip
    dr.rounded_rectangle([65, 825, 925, 905], radius=28, fill=(246, 250, 255), outline=(188, 208, 232), width=5)
    for k in range(11):
        lx = 112 + k * 76
        dr.ellipse([lx - 20, 842, lx + 20, 886], fill=(255, 255, 255))

    # ---- 2. Authentic 2013 B-Max Wraparound Boomerang Taillight [PIL 1024..2048, 0..1024] ----
    # Deep ruby polycarbonate shell with fine horizontal Fresnel prism ribs;
    # sleek silver-crystal clear reverse & indicator lens inset neatly inside ruby frame (matches uploaded_media_8!)
    for y in range(0, 1024):
        rib = 14 if (y // 10) % 2 == 0 else -10
        r_c = max(0, min(255, 174 + rib))
        g_c = max(0, min(255, 12 + max(0, rib // 3)))
        b_c = max(0, min(255, 16 + max(0, rib // 3)))
        dr.line([(1024, y), (2047, y)], fill=(r_c, g_c, b_c))
    dr.rectangle([1024, 0, 2048, 95], fill=(108, 8, 12))
    dr.rectangle([1024, 920, 2048, 1024], fill=(108, 8, 12))
    # Upper rich ruby-red brake/tail light bar
    dr.rounded_rectangle([1060, 120, 2015, 495], radius=38, fill=(218, 20, 26), outline=(124, 10, 16), width=8)
    for y in range(142, 475, 14):
        dr.line([(1085, y), (1990, y)], fill=(242, 44, 44), width=5)
    # Sleek inset clear-silver reverse & turn-signal wedge (narrower vertically & framed by ruby on outer tip!)
    dr.rounded_rectangle([1095, 540, 1665, 760], radius=28, fill=(198, 206, 216), outline=(138, 18, 22), width=10)
    for y in range(558, 742, 12):
        dr.line([(1115, y), (1645, y)], fill=(224, 230, 238), width=4)
    for x in range(1135, 1630, 28):
        dr.line([(x, 552), (x, 748)], fill=(176, 184, 196), width=3)
    # Subtle warm amber indicator glint at outer edge of clear wedge
    dr.ellipse([1480, 582, 1625, 718], fill=(228, 168, 82))
    dr.ellipse([1512, 612, 1592, 688], fill=(248, 214, 138))
    # Deep ruby outer fender wrap wing (so side profile shows sleek red boomerang!) + lower ruby tail strip
    dr.rounded_rectangle([1685, 530, 2018, 895], radius=26, fill=(204, 16, 22))
    dr.rounded_rectangle([1070, 795, 2005, 910], radius=18, fill=(198, 15, 20))

    # ---- 3. Blue-Chrome FMC Oval Badge [PIL 0..1024, 1024..1536] ----
    dr.rectangle([0, 1024, 1024, 1536], fill=(16, 48, 112))
    dr.ellipse([36, 1060, 988, 1500], fill=(232, 238, 246), outline=(105, 115, 128), width=12)
    dr.ellipse([76, 1096, 948, 1464], fill=(12, 48, 124), outline=(238, 242, 248), width=8)
    dr.ellipse([108, 1122, 916, 1438], outline=(188, 206, 232), width=5)
    f_fmc = _font(215, bold=True)
    bbox = dr.textbbox((0, 0), "FMC", font=f_fmc)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    tx = 512 - tw // 2 - bbox[0]
    ty = 1280 - th // 2 - bbox[1]
    dr.text((tx + 5, ty + 6), "FMC", fill=(8, 22, 58), font=f_fmc)
    dr.text((tx, ty), "FMC", fill=(244, 248, 254), font=f_fmc)

    # ---- 4. German License Plate 'K BX 5018' [PIL 1024..2048, 1024..1536] ----
    dr.rectangle([1024, 1024, 2048, 1536], fill=(20, 22, 26))
    px0, py0, px1, py1 = 1046, 1120, 2026, 1440
    dr.rounded_rectangle([px0, py0, px1, py1], radius=20, fill=(244, 246, 248), outline=(16, 18, 22), width=12)
    dr.rounded_rectangle([px0 + 8, py0 + 8, px0 + 114, py1 - 8], radius=14, fill=(16, 58, 158))
    for k in range(12):
        a = k * math.pi / 6.0
        sx = px0 + 61 + 29 * math.cos(a)
        sy = py0 + 86 + 29 * math.sin(a)
        dr.ellipse([sx - 4, sy - 4, sx + 4, sy + 4], fill=(252, 216, 36))
    dr.text((px0 + 38, py1 - 96), "D", fill=(255, 255, 255), font=_font(72, bold=True))
    f_pl = _font(154, bold=True)
    dr.text((px0 + 132, py0 + 64), "K", fill=(14, 16, 20), font=f_pl)
    dr.text((px0 + 308, py0 + 64), "BX 5018", fill=(14, 16, 20), font=f_pl)
    dr.ellipse([px0 + 244, py0 + 112, px0 + 288, py0 + 156], fill=(220, 56, 48), outline=(60, 60, 60), width=3)
    dr.ellipse([px0 + 246, py0 + 174, px0 + 286, py0 + 214], fill=(235, 198, 42), outline=(60, 60, 60), width=3)

    # ---- 5. Gloss-Black Honeycomb Front Grille Mesh [PIL 0..512, 1536..2048] ----
    dr.rectangle([0, 1536, 512, 2048], fill=(10, 12, 15))
    for y in range(1544, 2048, 22):
        for x in range(0, 512, 28):
            xo = x + (14 if ((y - 1544) // 22) % 2 else 0)
            dr.polygon(
                [(xo, y - 9), (xo + 12, y - 3), (xo + 12, y + 5), (xo, y + 10), (xo - 12, y + 5), (xo - 12, y - 3)],
                outline=(34, 38, 44),
                fill=(14, 16, 20),
            )

    # ---- 6. Satin Black Trim / Sliding Rail / Valance / Wipers [PIL 512..1024, 1536..2048] ----
    dr.rectangle([512, 1536, 1024, 2048], fill=(22, 24, 28))
    for y in range(1536, 2048, 8):
        col = (26, 28, 33) if (y // 8) % 2 == 0 else (20, 22, 26)
        dr.line([(512, y), (1024, y)], fill=col, width=4)

    # ---- 7. Polished Chrome Surround (top) & 'B-MAX' Chrome Script (bottom) [PIL 1024..1536, 1536..2048] ----
    for y in range(1536, 1875):
        t = (y - 1536) / 340.0
        v = int(214 + 34 * math.sin(t * math.pi * 2.0))
        dr.line([(1024, y), (1536, y)], fill=(v, v + 3, min(255, v + 8)))
    dr.rectangle([1024, 1875, 1536, 2048], fill=(182, 188, 196))
    dr.rounded_rectangle([1040, 1886, 1520, 2036], radius=14, fill=(224, 228, 234), outline=(120, 128, 138), width=6)
    dr.text((1082, 1906), "B-MAX", fill=(32, 36, 44), font=_font(114, bold=True))

    # ---- 8. Faceted Red Lower Rear Reflector (top) + Vertical Crystal Fog/DRL (bottom) [PIL 1536..2048, 1536..2048] ----
    dr.rectangle([1536, 1536, 2048, 1792], fill=(192, 16, 22))
    for y in range(1544, 1784, 16):
        for x in range(1544, 2040, 16):
            dr.rectangle([x, y, x + 10, y + 10], fill=(238, 38, 42))
    dr.rectangle([1536, 1792, 2048, 2048], fill=(198, 206, 218))
    dr.rounded_rectangle([1556, 1806, 2028, 2034], radius=18, fill=(226, 234, 244), outline=(92, 100, 112), width=8)
    for y in range(1824, 2020, 22):
        dr.line([(1576, y), (2008, y)], fill=(170, 182, 198), width=5)
    for k in range(5):
        fy = 1835 + k * 42
        dr.ellipse([1735, fy - 14, 1850, fy + 14], fill=(252, 254, 255))

    _save_webp(im, out_path, quality=92)
    return im


def generate_interior_atlas(out_path):
    """Build 1024x2048 2013 FMC B-Max interior atlas aligned to car_fiesta13's exact UV map."""
    W, H = 1024, 2048
    base = _extract_fiesta_image_by_index(spec.FIESTA_GLB, target_idx=9)
    if base is not None:
        im = base.resize((W, H), Image.LANCZOS).convert("RGB")
    else:
        im = Image.new("RGB", (W, H), (36, 38, 42))

    arr = np.asarray(im, dtype=np.float32)

    # 1. Transform ALL red ST seat regions into authentic 2013 B-Max Cognac/Saddle-Brown + Charcoal!
    sub = arr[1024:1660, 0:390]
    r, g, b = sub[:, :, 0], sub[:, :, 1], sub[:, :, 2]
    redness = np.clip((r - np.maximum(g, b) - 10.0) / 85.0, 0.0, 1.0)
    lum = np.clip((0.45 * r + 0.35 * g + 0.20 * b) / 115.0, 0.32, 1.25)
    cog_r = np.clip(174.0 * lum, 35, 222)
    cog_g = np.clip(112.0 * lum, 24, 152)
    cog_b = np.clip(64.0 * lum, 16, 94)
    w_m = np.clip(redness * 1.4, 0.0, 1.0)
    sub[:, :, 0] = sub[:, :, 0] * (1.0 - w_m) + cog_r * w_m
    sub[:, :, 1] = sub[:, :, 1] * (1.0 - w_m) + cog_g * w_m
    sub[:, :, 2] = sub[:, :, 2] * (1.0 - w_m) + cog_b * w_m
    # Smoothly erase ST seat logo blur
    logo_patch = sub[335:405, 80:145]
    logo_patch[:, :, 0] = np.clip(logo_patch[:, :, 0] * 0.35 + 158.0 * 0.65, 0, 255)
    logo_patch[:, :, 1] = np.clip(logo_patch[:, :, 1] * 0.35 + 102.0 * 0.65, 0, 255)
    logo_patch[:, :, 2] = np.clip(logo_patch[:, :, 2] * 0.35 + 58.0 * 0.65, 0, 255)
    arr[1024:1660, 0:390] = sub

    # Cleanly brighten dark charcoal dash/doors
    dash_region = arr[1024:2048, 390:1024]
    dash_region = np.clip(dash_region * 1.18 + 8.0, 0, 255)
    arr[1024:2048, 390:1024] = dash_region

    im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")
    dr = ImageDraw.Draw(im)

    # 2. Door cards: keep upper window sill sleek charcoal anthracite! Place Cognac Saddle-Brown ONLY
    #    on the lower armrest/map-pocket inset (in Fiesta door UV, top y~1040..1130 is LOWER door pocket
    #    and bottom y~1210..1280 is UPPER window sill — opposite of Pass 1! Put cognac in lower pocket!).
    dr.rounded_rectangle([715, 1082, 945, 1148], radius=14, fill=(142, 92, 52), outline=(62, 42, 28), width=4)
    dr.rounded_rectangle([445, 1090, 615, 1152], radius=12, fill=(138, 88, 50), outline=(62, 42, 28), width=4)

    # 3. Razor-Sharp 2013 B-Max Ice-Blue Twin Gauge Cluster [x=385..765, y=1290..1432]
    dr.rounded_rectangle([388, 1295, 760, 1430], radius=48, fill=(14, 18, 26), outline=(58, 64, 74), width=4)
    for idx, (cx, cy, rad, max_val, step) in enumerate((
        (486, 1364, 62, 7, 1),
        (670, 1364, 62, 220, 20),
    )):
        dr.ellipse([cx - rad - 5, cy - rad - 5, cx + rad + 5, cy + rad + 5], fill=(176, 182, 194), outline=(48, 52, 62), width=3)
        dr.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], fill=(10, 14, 22))
        dr.arc([cx - rad + 7, cy - rad + 7, cx + rad - 7, cy + rad - 7], 135, 405, fill=(68, 198, 252), width=4)
        n_ticks = max_val // step
        f_num = _font(11 if idx == 1 else 14, bold=True)
        for k in range(n_ticks + 1):
            frac = k / float(n_ticks)
            ang = math.radians(135.0 + frac * 270.0)
            is_red = (idx == 0 and k >= 6)
            col = (242, 46, 46) if is_red else (228, 244, 255)
            x0, y0 = cx + (rad - 5) * math.cos(ang), cy + (rad - 5) * math.sin(ang)
            x1, y1 = cx + (rad - 14) * math.cos(ang), cy + (rad - 14) * math.sin(ang)
            dr.line([(x0, y0), (x1, y1)], fill=col, width=2)
            if idx == 0 or k % 2 == 0:
                lx, ly = cx + (rad - 24) * math.cos(ang), cy + (rad - 24) * math.sin(ang)
                lbl = str(k * step)
                dr.text((lx - 4 * len(lbl), ly - 6), lbl, fill=col, font=f_num)
        n_ang = math.radians(162.0 if idx == 0 else 142.0)
        dr.line([(cx, cy), (cx + (rad - 11) * math.cos(n_ang), cy + (rad - 11) * math.sin(n_ang))], fill=(62, 198, 255), width=4)
        dr.ellipse([cx - 9, cy - 9, cx + 9, cy + 9], fill=(172, 178, 190), outline=(36, 40, 48), width=2)
    dr.rounded_rectangle([558, 1320, 598, 1406], radius=6, fill=(18, 56, 102), outline=(74, 126, 175), width=2)
    dr.text((563, 1328), "21°", fill=(175, 236, 255), font=_font(12, bold=True))
    dr.text((562, 1352), "5.4L", fill=(140, 218, 255), font=_font(11))
    dr.text((563, 1378), "ECO", fill=(95, 238, 148), font=_font(11, bold=True))

    # 4. Gloss Piano-Black Sony Trapezoid Center Console [x=462..690, y=1560..1810]
    dr.polygon([(470, 1568), (682, 1568), (656, 1790), (496, 1790)], fill=(12, 14, 18), outline=(120, 128, 140), width=3)
    for vx0, vx1 in ((468, 502), (650, 684)):
        dr.rounded_rectangle([vx0, 1580, vx1, 1735], radius=8, fill=(14, 16, 20), outline=(136, 144, 156), width=2)
        for vy in range(1592, 1726, 13):
            dr.line([(vx0 + 4, vy), (vx1 - 4, vy)], fill=(66, 72, 82), width=3)
    kx, ky = 576, 1666
    dr.ellipse([kx - 28, ky - 28, kx + 28, ky + 28], fill=(188, 194, 206), outline=(60, 66, 76), width=3)
    dr.ellipse([kx - 18, ky - 18, kx + 18, ky + 18], fill=(22, 26, 32), outline=(214, 220, 230), width=2)
    dr.ellipse([kx - 9, ky - 9, kx + 9, ky + 9], fill=(200, 206, 216))
    for row in range(4):
        by = 1606 + row * 24
        for s in (-1, 1):
            for col in range(2):
                bx = kx + s * (42 + col * 24)
                dr.rounded_rectangle([bx - 9, by - 6, bx + 9, by + 6], radius=3, fill=(28, 34, 44), outline=(74, 178, 240), width=2)
    dr.polygon([(kx, 1742), (kx + 11, 1762), (kx - 11, 1762)], fill=(224, 34, 34), outline=(255, 165, 165), width=2)

    # Lower-left Climate Control panel [x=10..154, y=1920..2044]
    # Fiesta's climate UV island is vertically flipped in 3D (FLIP_TOP_BOTTOM), so flip vertically
    # so the blue "21.0°" display sits right-side-up ABOVE the 3 brushed-silver rotary dials!!
    clim = Image.new("RGB", (144, 124), (16, 19, 24))
    cdr = ImageDraw.Draw(clim)
    cdr.rounded_rectangle([4, 4, 140, 120], radius=12, fill=(18, 21, 26), outline=(88, 96, 108), width=3)
    cdr.rounded_rectangle([36, 16, 108, 46], radius=5, fill=(16, 56, 104))
    cdr.text((43, 22), "21.0°", fill=(172, 238, 255), font=_font(16, bold=True))
    for rx, ry, rrad in ((24, 82, 14), (72, 82, 20), (120, 82, 14)):
        cdr.ellipse([rx - rrad, ry - rrad, rx + rrad, ry + rrad], fill=(174, 180, 192), outline=(46, 50, 58), width=2)
        cdr.ellipse([rx - rrad + 5, ry - rrad + 5, rx + rrad - 5, ry + rrad - 5], fill=(24, 28, 36))
        cdr.arc([rx - rrad + 2, ry - rrad + 2, rx + rrad - 2, ry + rrad - 2], 140, 320, fill=(68, 196, 252), width=2)
    clim_flipped = clim.transpose(Image.FLIP_TOP_BOTTOM)
    im.paste(clim_flipped, (10, 1920))

    # 5. Steering Wheel UV Circle [x=765..1022, y=1322..1579] — ZERO Ford/ST!
    sx, sy, sr = 894, 1450, 124
    dr.ellipse([sx - sr, sy - sr, sx + sr, sy + sr], fill=(34, 38, 44), outline=(24, 26, 30), width=4)
    dr.polygon([(sx - 96, sy - 14), (sx + 96, sy - 14), (sx + 48, sy + 96), (sx - 48, sy + 96)], fill=(156, 162, 172))
    dr.polygon([(sx - 56, sy - 42), (sx + 56, sy - 42), (sx + 38, sy + 52), (sx - 38, sy + 52)], fill=(42, 46, 54), outline=(154, 160, 170), width=4)
    dr.ellipse([sx - 30, sy - 14, sx + 30, sy + 14], fill=(224, 232, 242))
    dr.ellipse([sx - 26, sy - 11, sx + 26, sy + 11], fill=(14, 52, 128))
    dr.text((sx - 18, sy - 8), "FMC", fill=(244, 248, 255), font=_font(15, bold=True))

    # 6. Utility Tiles in Unused Upper Half [y=0..980]
    # [0..256, 0..512]: Anthracite soft-touch dash leather
    dr.rectangle([0, 0, 256, 512], fill=(44, 48, 54))
    for y in range(0, 512, 6):
        dr.line([(0, y), (256, y)], fill=(48, 52, 58) if (y // 6) % 2 else (41, 45, 51), width=3)
    # [256..512, 0..512]: Brushed satin metallic titanium-silver (rich satin metallic, NOT bright white!)
    for y in range(0, 512):
        v = int(126 + 30 * math.sin(y / 512.0 * math.pi) + (4 if y % 4 == 0 else -4))
        dr.line([(256, y), (512, y)], fill=(v, v + 3, min(255, v + 8)))
    # [512..768, 0..512]: Cognac / Saddle-Brown leather
    dr.rectangle([512, 0, 768, 512], fill=(164, 106, 62))
    for y in range(0, 512, 6):
        dr.line([(512, y), (768, y)], fill=(170, 112, 66) if (y // 6) % 2 else (156, 100, 56), width=3)
    # [768..1024, 0..512]: Gloss piano black
    dr.rectangle([768, 0, 1024, 512], fill=(16, 18, 22))
    # [0..256, 512..980]: Light-grey headliner & A-pillar cloth
    dr.rectangle([0, 512, 256, 980], fill=(176, 178, 182))
    # [256..512, 512..980]: Louvered black air-vent slats
    dr.rectangle([256, 512, 512, 980], fill=(14, 16, 20))
    for y in range(524, 972, 22):
        dr.rectangle([264, y, 504, y + 9], fill=(38, 42, 48))
        dr.line([(264, y), (504, y)], fill=(74, 80, 90), width=2)
    # [512..768, 512..980]: Woven charcoal-brown fabric
    dr.rectangle([512, 512, 768, 980], fill=(42, 36, 32))
    for y in range(516, 976, 10):
        for x in range(516, 764, 10):
            col = (68, 54, 44) if ((x + y) // 10) % 2 == 0 else (34, 30, 27)
            dr.rectangle([x, y, x + 5, y + 5], fill=col)
    # [768..1024, 512..980]: Dark charcoal floor carpet
    dr.rectangle([768, 512, 1024, 980], fill=(24, 26, 30))

    _save_webp(im, out_path, quality=92)
    return im


def generate_wheel_tex(out_path):
    """Build 1024x1024 wheel/tire/brake atlas."""
    W = H = 1024
    im = Image.new("RGB", (W, H), (36, 38, 42))
    dr = ImageDraw.Draw(im)

    for y in range(0, 512):
        v = int(208 + 28 * math.sin(y / 512.0 * math.pi))
        dr.line([(0, y), (511, y)], fill=(v, v + 3, min(255, v + 8)))

    dr.rectangle([512, 0, 1024, 512], fill=(26, 28, 32))
    for x in (590, 685, 768, 851, 946):
        dr.rectangle([x - 9, 0, x + 9, 512], fill=(13, 14, 17))
    for y in range(0, 512, 24):
        dr.line([(512, y), (1024, y + 14)], fill=(18, 20, 23), width=5)

    cx, cy = 256, 768
    dr.rectangle([0, 512, 512, 1024], fill=(128, 134, 142))
    for r in range(232, 32, -4):
        v = 152 + (16 if (r // 4) % 2 else -12)
        dr.ellipse([cx - r, cy - r, cx + r, cy + r], outline=(v, v + 2, v + 6), width=3)
    dr.ellipse([cx - 88, cy - 88, cx + 88, cy + 88], fill=(64, 68, 74))

    dr.rectangle([512, 512, 1024, 1024], fill=(154, 160, 168))
    hx, hy, hr = 768, 640, 112
    dr.ellipse([hx - hr, hy - hr, hx + hr, hy + hr], fill=(210, 216, 226), outline=(88, 94, 104), width=8)
    dr.ellipse([hx - 82, hy - 54, hx + 82, hy + 54], fill=(14, 52, 126), outline=(230, 238, 248), width=5)
    dr.text((hx - 54, hy - 26), "FMC", fill=(242, 246, 252), font=_font(48, bold=True))

    _save_webp(im, out_path, quality=92)
    return im


def generate_glass_tex(out_path):
    """Tinted automotive glazing texture."""
    im = Image.new("RGB", (256, 256), (52, 64, 72))
    _save_webp(im, out_path, quality=90)
    return im


def generate_all_textures(out_dir=None):
    """Generate all 10 WebP textures for fmc_bmax into out_dir."""
    out_dir = out_dir or spec.OUT_DIR
    os.makedirs(out_dir, exist_ok=True)
    # Silky automotive metallic clearcoat paints (ultra-fine micro-flake — ZERO blotchiness!)
    paints = {
        "paint_weiss":   ((240, 242, 245), 0.00),  # Frozen Weiß (DEFAULT!)
        "paint_braun":   ((142, 104, 68),  0.14),  # Burnished Glow Braun Metallic
        "paint_silber":  ((188, 186, 170), 0.14),  # Tectonic Silber Metallic
        "paint_blau":    ((22, 62, 152),   0.14),  # Deep Impact Blau Metallic
        "paint_rot":     ((204, 24, 28),   0.06),  # Race Rot
        "paint_schwarz": ((22, 24, 28),    0.10),  # Panther Schwarz Metallic
    }
    paths = {}
    for key, (rgb, flake) in paints.items():
        p = os.path.join(out_dir, spec.TEX_FILES[key])
        _make_paint_tex(rgb, p, metallic_flake=flake)
        paths[key] = p

    for key, fn in (
        ("details", generate_details_atlas),
        ("interior", generate_interior_atlas),
        ("wheel", generate_wheel_tex),
        ("glass", generate_glass_tex),
    ):
        p = os.path.join(out_dir, spec.TEX_FILES[key])
        fn(p)
        paths[key] = p

    return paths
