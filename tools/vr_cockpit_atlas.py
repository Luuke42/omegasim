#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Generates shared 2048x2048 high-res PBR VR Cockpit Atlas textures
(img/autos/vr_cockpit_atlas.webp and img/autos/vr_cockpit_atlas_n.webp).

4x4 tile grid (512x512 per tile), row 0 at top (V = 0 in OmegaSim/WebGL/Godot top-down UV):
  (0,0) Matte dark Alcantara / flocked rally dash suede (clean zero-bleed margins)
  (1,0) Woven 2x2 twill carbon fiber
  (2,0) Clean perforated dark racing leather / seat & handbrake grip (ZERO red stitching bleed!)
  (3,0) Brushed anodized aluminum / titanium
  (0,1) Painted satin-matte FIA tubular roll-cage steel
  (1,1) Red 4/6-point racing harness webbing with buckle detail
  (2,1) Suede steering rim grip with crisp yellow 12-o'clock stripe & clean dark margins
  (3,1) Dark matte knurled/diamond-tread floor mat & door card grip
  (0,2) Group-B / WRC Rally 1:1 Stack Tachometer + Digital MFD + 3 1:1 Aux Dials (2x SSAA)
  (1,2) Modern GT3 Bosch DDU10 digital race display + crisp top RGB shift-LED strip (2x SSAA)
  (2,2) Modern F1 steering-wheel LCD telemetry screen + colored rotary switches (2x SSAA)
  (3,2) Rally co-driver Halda/Coralba tripmeter + backlit toggle switch legend panel (2x SSAA)
  (0,3) Clean matte dark anodized / rubberized trim & grip (handbrake/column/bezels)
  (1,3) Classic Veglia / VDO / Jaeger / Smiths 1:1 round analog gauge cluster (2x SSAA)
  (2,3) Rich varnished walnut/rosewood veneer (classic rally dash/rim accents)
  (3,3) Red FIA fire extinguisher body & label (fire extinguisher ONLY)
"""
import math
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
OUT_DIR = os.path.join(REPO, "img", "autos")
SIZE = 2048
TILE = 512
SS = 2  # 2x supersampling for crisp antialiased gauges & displays
ST = TILE * SS


def _rng(seed):
    return np.random.default_rng(seed)


def _put(canvas, height, col, row, rgb_arr, h_arr):
    x0, y0 = col * TILE, row * TILE
    canvas[y0:y0 + TILE, x0:x0 + TILE] = np.clip(rgb_arr, 0, 255).astype(np.uint8)
    height[y0:y0 + TILE, x0:x0 + TILE] = np.clip(h_arr, 0.0, 1.0).astype(np.float32)


def _load_font(sz, mono=False):
    fps = (
        [r"C:\Windows\Fonts\consolab.ttf", r"C:\Windows\Fonts\arialbd.ttf", r"C:\Windows\Fonts\segoeui.ttf"]
        if mono
        else [r"C:\Windows\Fonts\arialbd.ttf", r"C:\Windows\Fonts\segoeuib.ttf", r"C:\Windows\Fonts\consolab.ttf"]
    )
    for fp in fps:
        if os.path.exists(fp):
            try:
                return ImageFont.truetype(fp, int(sz))
            except Exception:
                pass
    return ImageFont.load_default()


def _down_ss(im, h_ss=None):
    im_out = im.resize((TILE, TILE), Image.Resampling.LANCZOS)
    rgb = np.asarray(im_out, dtype=np.float32)
    if h_ss is None:
        return rgb
    h_im = Image.fromarray(np.clip(h_ss * 255.0, 0, 255).astype(np.uint8), "L").resize((TILE, TILE), Image.Resampling.BILINEAR)
    return rgb, np.asarray(h_im, dtype=np.float32) / 255.0


def _tile_alcantara(seed=101):
    """Rich dark matte flocked rally dash / Alcantara suede with clean zero-bleed margins."""
    r = _rng(seed)
    n1 = r.normal(0.0, 1.0, (TILE, TILE))
    im_n = Image.fromarray(np.clip(128 + n1 * 42, 0, 255).astype(np.uint8), "L")
    fine = np.asarray(im_n, dtype=np.float32) / 255.0 - 0.5
    med = np.asarray(im_n.filter(ImageFilter.GaussianBlur(1.4)), dtype=np.float32) / 255.0 - 0.5
    soft = np.asarray(im_n.filter(ImageFilter.GaussianBlur(4.2)), dtype=np.float32) / 255.0 - 0.5
    base = 26.0 + fine * 16.0 + med * 14.0 + soft * 20.0
    rgb = np.stack([base * 0.99, base * 1.00, base * 1.04], axis=-1)
    h = 0.50 + fine * 0.28 + med * 0.14 + soft * 0.10
    return rgb, h


def _tile_carbon(seed=102):
    """Crisp 2x2 twill carbon fiber weave with realistic fiber-bundle shading."""
    yy, xx = np.mgrid[0:TILE, 0:TILE]
    cell = 16
    half = cell // 2
    u = xx // half
    v = yy // half
    lu = (xx % half) / float(half)
    lv = (yy % half) / float(half)
    over = ((u + v) % 4) < 2
    strand_u = np.sin(lu * np.pi)
    strand_v = np.sin(lv * np.pi)
    ridge = np.where(
        over,
        strand_u * (0.72 + 0.28 * np.sin(lv * np.pi * 0.5)),
        strand_v * (0.72 + 0.28 * np.sin(lu * np.pi * 0.5)),
    )
    # Fine micro-filament lines inside each tow
    fib = np.where(over, np.sin(lv * np.pi * 6.0), np.sin(lu * np.pi * 6.0)) * 2.5
    lum = np.where(over, 20.0 + 36.0 * ridge + fib, 13.0 + 24.0 * ridge + fib)
    return np.stack([lum * 0.97, lum * 1.00, lum * 1.07], axis=-1), 0.24 + 0.66 * ridge


def _tile_leather(seed=103):
    """Clean dark perforated black racing leather — ZERO red stitching bleed anywhere."""
    r = _rng(seed)
    n = r.normal(0.0, 1.0, (TILE, TILE))
    im_n = Image.fromarray(np.clip(128 + n * 30, 0, 255).astype(np.uint8), "L")
    grain = np.asarray(im_n.filter(ImageFilter.GaussianBlur(1.1)), dtype=np.float32) / 255.0 - 0.5
    soft = np.asarray(im_n.filter(ImageFilter.GaussianBlur(3.2)), dtype=np.float32) / 255.0 - 0.5
    yy, xx = np.mgrid[0:TILE, 0:TILE]
    px = (xx % 16) - 8
    py = (yy % 16) - 8
    hole = (px * px + py * py) <= 5.2
    base = np.where(hole, 11.0, 24.0 + grain * 12.0 + soft * 9.0)
    rgb = np.stack([base * 0.99, base * 1.00, base * 1.03], axis=-1)
    h = np.where(hole, 0.16, 0.62 + grain * 0.18 + soft * 0.08)
    return rgb, h


def _tile_aluminum(seed=104):
    """Satin brushed anodized aluminum / titanium."""
    r = _rng(seed)
    streak = r.normal(0.0, 1.0, (TILE, 1))
    fine = r.normal(0.0, 1.0, (TILE, TILE))
    im = Image.fromarray(np.clip(128 + fine * 14, 0, 255).astype(np.uint8), "L")
    brush = np.repeat(streak, TILE, axis=1) * 0.72 + (np.asarray(im, dtype=np.float32) / 255.0 - 0.5) * 0.75
    base = 168.0 + brush * 16.0
    return np.stack([base * 0.97, base * 0.99, base * 1.03], axis=-1), 0.5 + brush * 0.16


def _tile_rollcage(seed=105):
    """Satin-matte powder-coated FIA tubular roll-cage steel (authentic gunmetal/silver steel)."""
    r = _rng(seed)
    fine = r.normal(0.0, 1.0, (TILE, TILE))
    im = np.asarray(Image.fromarray(np.clip(128 + fine * 15, 0, 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(1.8)), dtype=np.float32) / 255.0 - 0.5
    base = 112.0 + im * 14.0
    return np.stack([base * 0.95, base * 0.98, base * 1.03], axis=-1), 0.5 + im * 0.12


def _tile_harness():
    """Red FIA 6-point racing harness webbing with ribbed weave and buckle detail."""
    yy, xx = np.mgrid[0:TILE, 0:TILE]
    weave = np.sin(xx * np.pi / 6.0) * 0.45 + np.sin(yy * np.pi / 10.0) * 0.55
    edge = (xx < 32) | (xx > TILE - 32)
    rgb = np.stack([182.0 + weave * 22.0, 22.0 + weave * 5.0, 20.0 + weave * 5.0], axis=-1)
    rgb[edge] = [20, 20, 24]
    im = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), "RGB")
    dr = ImageDraw.Draw(im)
    dr.rectangle([82, 218, TILE - 82, 294], fill=(156, 162, 172), outline=(48, 52, 60), width=8)
    dr.rectangle([184, 238, TILE - 184, 274], fill=(20, 22, 26))
    h = 0.5 + weave * 0.24
    h[218:294, 82:TILE - 82] = 0.88
    h[238:274, 184:TILE - 184] = 0.42
    return np.asarray(im, dtype=np.float32), h


def _tile_wheel_suede(seed=107):
    """Dark Alcantara steering wheel grip with crisp yellow 12-o'clock marker and wide clean dark borders."""
    rgb, h = _tile_alcantara(seed)
    rgb *= 0.88
    x0, x1 = int(TILE * 0.455), int(TILE * 0.545)
    rgb[:, x0:x1] = [240, 198, 22]
    rgb[:, x0 - 3:x0] = [16, 16, 18]
    rgb[:, x1:x1 + 3] = [16, 16, 18]
    h[:, x0 - 3:x0] = 0.26
    h[:, x1:x1 + 3] = 0.26
    return rgb, h


def _tile_floormat():
    """Dark matte diamond-tread / rubberized floor mat & door card trim."""
    yy, xx = np.mgrid[0:TILE, 0:TILE]
    cx = (xx % 48) - 24
    cy = (yy % 48) - 24
    d1 = np.abs(cx + cy) * 0.72 + np.abs(cx - cy) * 0.25
    tread = ((d1 < 7.6) & (np.abs(cx - cy) < 15.5)) | ((np.abs((xx + 24) % 48 - 24) < 3.8) & (np.abs((yy + 24) % 48 - 24) < 12.0))
    base = np.where(tread, 34.0, 19.0)
    return np.stack([base, base * 1.01, base * 1.04], axis=-1), np.where(tread, 0.78, 0.28)


def _draw_analog_dial(dr, cx, cy, r, lbl, sub_lbl, a0_deg, a1_deg, n_maj, n_sub, red_from, needle_deg,
                      face_col=(14, 16, 19), tick_col=(236, 236, 228), num_list=None,
                      needle_col=(244, 62, 24), ring_col=(162, 168, 176), odo=None, white_face=False):
    """Draws a razor-sharp 1:1 circular motorsport dial at 2x SSAA resolution."""
    # Outer metallic bezel edge + dark recess
    dr.ellipse([cx - r - 12, cy - r - 12, cx + r + 12, cy + r + 12], fill=ring_col, outline=(42, 46, 54), width=6)
    dr.ellipse([cx - r - 3, cy - r - 3, cx + r + 3, cy + r + 3], fill=(26, 28, 34))
    dr.ellipse([cx - r, cy - r, cx + r, cy + r], fill=face_col)
    # Subtle inner glass reflection ring
    dr.ellipse([cx - r + 4, cy - r + 4, cx + r - 4, cy + r - 4], outline=(55, 58, 66) if not white_face else (185, 190, 196), width=3)

    # Redline arc
    if red_from is not None:
        a_red0 = a0_deg + (a1_deg - a0_deg) * red_from
        dr.arc([cx - r * 0.88, cy - r * 0.88, cx + r * 0.88, cy + r * 0.88], start=a_red0, end=a1_deg, fill=(224, 34, 24), width=max(8, int(r * 0.085)))

    # Sub-ticks
    total_sub = max(1, (n_maj - 1) * n_sub)
    for k in range(total_sub + 1):
        frac = k / float(total_sub)
        ang = math.radians(a0_deg + (a1_deg - a0_deg) * frac)
        is_maj = (k % n_sub == 0)
        is_red = (red_from is not None and frac >= red_from - 1e-4)
        col = (232, 42, 28) if is_red else tick_col
        r_in = r * (0.72 if is_maj else 0.81)
        r_out = r * 0.91
        w = max(4, int(r * (0.032 if is_maj else 0.016)))
        dr.line([cx + math.cos(ang) * r_in, cy + math.sin(ang) * r_in,
                 cx + math.cos(ang) * r_out, cy + math.sin(ang) * r_out], fill=col, width=w)

    # Numbers
    if num_list:
        f_num = _load_font(max(18, int(r * 0.185)))
        for idx, txt in enumerate(num_list):
            frac = idx / float(max(1, len(num_list) - 1))
            ang = math.radians(a0_deg + (a1_deg - a0_deg) * frac)
            nr = r * 0.55
            tx = cx + math.cos(ang) * nr
            ty = cy + math.sin(ang) * nr
            bb = dr.textbbox((0, 0), txt, font=f_num)
            tw, th = bb[2] - bb[0], bb[3] - bb[1]
            is_red = (red_from is not None and frac >= red_from - 1e-4)
            col = (232, 42, 28) if is_red else tick_col
            dr.text((tx - tw * 0.5, ty - th * 0.55), txt, fill=col, font=f_num)

    # Optional mechanical odometer window (placed cleanly below center boss)
    if odo:
        f_odo = _load_font(max(14, int(r * 0.12)), mono=True)
        ow, oh = r * 0.50, r * 0.16
        oy = cy + r * 0.19
        dr.rectangle([cx - ow * 0.5, oy, cx + ow * 0.5, oy + oh], fill=(8, 9, 11), outline=(92, 96, 104), width=3)
        bb = dr.textbbox((0, 0), odo, font=f_odo)
        dr.text((cx - (bb[2] - bb[0]) * 0.5, oy + (oh - (bb[3] - bb[1])) * 0.30), odo, fill=(235, 232, 216), font=f_odo)

    # Labels
    f_lbl = _load_font(max(16, int(r * 0.16)))
    bb = dr.textbbox((0, 0), lbl, font=f_lbl)
    lbl_y = cy + r * (0.43 if odo else 0.34)
    dr.text((cx - (bb[2] - bb[0]) * 0.5, lbl_y), lbl, fill=tick_col, font=f_lbl)
    if sub_lbl:
        f_sub = _load_font(max(12, int(r * 0.11)))
        bb2 = dr.textbbox((0, 0), sub_lbl, font=f_sub)
        dr.text((cx - (bb2[2] - bb2[0]) * 0.5, lbl_y + r * 0.20), sub_lbl, fill=(148, 154, 164) if not white_face else (82, 88, 98), font=f_sub)

    # Tapered needle + counterweight + center boss
    na = math.radians(needle_deg)
    perp = na + math.pi * 0.5
    tip = (cx + math.cos(na) * r * 0.82, cy + math.sin(na) * r * 0.82)
    tail = (cx - math.cos(na) * r * 0.22, cy - math.sin(na) * r * 0.22)
    hw_b = max(4.0, r * 0.042)
    hw_t = max(1.8, r * 0.014)
    poly = [
        (tail[0] + math.cos(perp) * hw_b, tail[1] + math.sin(perp) * hw_b),
        (tip[0] + math.cos(perp) * hw_t, tip[1] + math.sin(perp) * hw_t),
        (tip[0] - math.cos(perp) * hw_t, tip[1] - math.sin(perp) * hw_t),
        (tail[0] - math.cos(perp) * hw_b, tail[1] - math.sin(perp) * hw_b),
    ]
    dr.polygon(poly, fill=needle_col)
    cap_r = max(10, int(r * 0.115))
    dr.ellipse([cx - cap_r, cy - cap_r, cx + cap_r, cy + cap_r], fill=(42, 46, 52), outline=(145, 152, 162), width=4)
    dr.ellipse([cx - cap_r * 0.45, cy - cap_r * 0.45, cx + cap_r * 0.45, cy + cap_r * 0.45], fill=(168, 174, 182))


def _tile_rally_gauges():
    """Group-B / WRC Rally 1:1 Stack Tachometer + Digital WRC MFD + 3 1:1 Aux Dials (2x SSAA)."""
    im = Image.new("RGB", (ST, ST), (10, 12, 15))
    dr = ImageDraw.Draw(im)
    h = np.full((ST, ST), 0.34, dtype=np.float32)

    # Top-left 1:1 Stack Rally Tachometer: bbox [0..512, 0..512] -> tile u=[0.0,0.5], v=[0.0,0.5]
    _draw_analog_dial(
        dr, 256, 256, 224, "RPM", "x1000", 135, 405, 10, 2, 0.78, 318,
        face_col=(236, 239, 242), tick_col=(20, 24, 30),
        num_list=[str(i) for i in range(10)], needle_col=(228, 34, 22),
        ring_col=(118, 124, 134), white_face=True,
    )

    # Top-right WRC Digital MFD Display: bbox [512..1024, 0..512] -> tile u=[0.5,1.0], v=[0.0,0.5]
    dr.rounded_rectangle([536, 36, 996, 476], radius=24, fill=(6, 14, 22), outline=(72, 86, 104), width=12)
    # Mini RPM bar graph across top of OLED
    for i in range(14):
        bx = 564 + i * 29
        col = (34, 228, 96) if i < 7 else ((255, 198, 26) if i < 11 else (255, 42, 30))
        dr.rectangle([bx, 68, bx + 22, 104], fill=col)
    dr.line([560, 126, 972, 126], fill=(42, 72, 96), width=4)
    dr.text((568, 148), "142", fill=(54, 232, 255), font=_load_font(104, mono=True))
    dr.text((572, 266), "KM/H", fill=(124, 186, 208), font=_load_font(38))
    dr.rounded_rectangle([810, 154, 968, 314], radius=16, fill=(14, 24, 36), outline=(255, 204, 36), width=6)
    f_g = _load_font(88, mono=True)
    bb_g = dr.textbbox((0, 0), "G4", font=f_g)
    dr.text((889 - (bb_g[2] - bb_g[0]) * 0.5, 234 - (bb_g[3] - bb_g[1]) * 0.58), "G4", fill=(255, 212, 44), font=f_g)
    dr.line([560, 342, 972, 342], fill=(42, 72, 96), width=4)
    dr.text((568, 368), "BOOST", fill=(142, 172, 190), font=_load_font(34))
    dr.text((714, 360), "1.6 BAR", fill=(78, 242, 124), font=_load_font(48, mono=True))
    dr.text((568, 422), "DIFF 50:50  ALS ON", fill=(235, 168, 48), font=_load_font(30, mono=True))

    # Bottom row: 3 crisp 1:1 circular aux gauges centered at (180, 768), (512, 768), (844, 768), r=144
    _draw_analog_dial(
        dr, 180, 768, 144, "TURBO", "BAR", 145, 395, 6, 2, 0.80, 322,
        face_col=(16, 19, 24), tick_col=(228, 234, 242),
        num_list=["0", "", "1", "", "2", ""], needle_col=(255, 118, 24),
        ring_col=(118, 124, 134),
    )
    _draw_analog_dial(
        dr, 512, 768, 144, "OIL", "BAR", 145, 395, 5, 2, None, 295,
        face_col=(16, 19, 24), tick_col=(228, 234, 242),
        num_list=["0", "2", "4", "6", "8"], needle_col=(255, 118, 24),
        ring_col=(118, 124, 134),
    )
    _draw_analog_dial(
        dr, 844, 768, 144, "TEMP", "°C", 145, 395, 5, 2, 0.80, 268,
        face_col=(16, 19, 24), tick_col=(228, 234, 242),
        num_list=["50", "70", "90", "110", "130"], needle_col=(255, 118, 24),
        ring_col=(118, 124, 134),
    )

    yy, xx = np.mgrid[0:ST, 0:ST]
    for cx, cy, rr in [(256, 256, 224), (180, 768, 144), (512, 768, 144), (844, 768, 144)]:
        ring = np.abs(np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) - (rr + 6)) < 8
        h[ring] = 0.88
    return _down_ss(im, h)


def _tile_gt3_dash():
    """Modern GT3 Bosch DDU10 digital display + crisp top RGB shift-LED row (2x SSAA)."""
    im = Image.new("RGB", (ST, ST), (9, 12, 18))
    dr = ImageDraw.Draw(im)
    f_lg, f_md, f_sm = _load_font(176, mono=True), _load_font(80, mono=True), _load_font(46)
    dr.rounded_rectangle([24, 24, ST - 24, ST - 24], radius=36, fill=(10, 16, 24), outline=(74, 84, 100), width=18)

    # Top Shift-LED row (u in [0.05..0.95], v in [0.055..0.155]) — also sampled directly by INT_VR_ShiftLED!
    dr.rounded_rectangle([48, 52, ST - 48, 164], radius=18, fill=(14, 18, 24), outline=(52, 60, 72), width=6)
    for i in range(15):
        lx = 76 + i * 58.5
        col = (36, 232, 92) if i < 5 else ((255, 202, 24) if i < 10 else (255, 42, 30))
        dr.rounded_rectangle([lx, 74, lx + 44, 142], radius=10, fill=col, outline=(28, 32, 38), width=4)

    dr.rounded_rectangle([368, 256, 656, 598], radius=28, fill=(18, 26, 38), outline=(42, 205, 255), width=10)
    dr.text((456, 314), "3", fill=(255, 255, 255), font=f_lg)
    dr.text((84, 304), "186", fill=(65, 232, 255), font=f_md)
    dr.text((88, 412), "KM/H", fill=(135, 175, 205), font=f_sm)
    dr.text((704, 304), "7.4", fill=(255, 208, 48), font=f_md)
    dr.text((712, 412), "RPM", fill=(165, 175, 185), font=f_sm)
    cells = [("TC", "4", (48, 215, 128)), ("ABS", "3", (48, 195, 255)), ("TYR", "84C", (255, 188, 36)), ("BRK", "57%", (235, 92, 72))]
    for i, (k, v, c) in enumerate(cells):
        cx = 76 + i * 224
        dr.rounded_rectangle([cx, 686, cx + 196, 920], radius=16, fill=(16, 22, 32), outline=(55, 65, 78), width=6)
        dr.text((cx + 30, 718), k, fill=(155, 165, 178), font=f_sm)
        dr.text((cx + 30, 804), v, fill=c, font=f_sm)
    h = np.full((ST, ST), 0.42, dtype=np.float32)
    h[32:ST - 32, 32:ST - 32] = 0.26
    return _down_ss(im, h)


def _tile_f1_wheel():
    """Modern F1 steering-wheel LCD telemetry screen + colored rotary switches (2x SSAA)."""
    im = Image.new("RGB", (ST, ST), (16, 18, 22))
    dr = ImageDraw.Draw(im)
    f_md, f_sm = _load_font(86, mono=True), _load_font(44, mono=True)
    dr.rounded_rectangle([216, 184, 808, 536], radius=24, fill=(8, 16, 26), outline=(120, 130, 145), width=14)
    for i in range(15):
        col = (40, 225, 110) if i < 6 else ((255, 45, 35) if i < 11 else (70, 165, 255))
        dr.ellipse([232 + i * 38, 94, 262 + i * 38, 124], fill=col)
    dr.text((272, 228), "G6  294", fill=(255, 255, 255), font=f_md)
    dr.text((264, 364), "ERS 82%   DRS", fill=(45, 225, 255), font=f_sm)
    dr.text((264, 444), "BBAL 56.5  +0.2", fill=(255, 205, 35), font=f_sm)
    btns = [(112, 288, (235, 38, 32)), (112, 432, (245, 208, 32)), (912, 288, (32, 185, 245)), (912, 432, (42, 215, 92))]
    for bx, by, bc in btns:
        dr.ellipse([bx - 48, by - 48, bx + 48, by + 48], fill=bc, outline=(220, 225, 235), width=8)
    for i, rc in enumerate([(228, 46, 36), (242, 204, 28), (42, 165, 248)]):
        rx = 304 + i * 208
        dr.ellipse([rx - 72, 672, rx + 72, 816], fill=rc, outline=(220, 225, 235), width=10)
        dr.line([rx, 744, rx + 40, 696], fill=(18, 20, 24), width=12)
    h = np.full((ST, ST), 0.45, dtype=np.float32)
    h[672:816, :] = 0.72
    return _down_ss(im, h)


def _tile_switchpanel():
    """Crisp Rally Halda/Coralba Tripmeter + Switch Legends aligned for 3D toggle switches (2x SSAA)."""
    im = Image.new("RGB", (ST, ST), (16, 18, 22))
    dr = ImageDraw.Draw(im)
    f_big = _load_font(82, mono=True)
    f_sub = _load_font(40, mono=True)
    f_sm = _load_font(38)
    # Brushed dark faceplate frame
    dr.rounded_rectangle([24, 24, ST - 24, ST - 24], radius=24, fill=(22, 25, 30), outline=(92, 98, 108), width=10)
    # Corner Allen fastener heads
    for cx, cy in [(56, 56), (ST - 56, 56), (56, ST - 56), (ST - 56, ST - 56)]:
        dr.ellipse([cx - 14, cy - 14, cx + 14, cy + 14], fill=(118, 124, 134), outline=(34, 38, 44), width=4)

    # Top OLED/LED Rally Tripmeter window
    dr.rounded_rectangle([72, 68, ST - 72, 324], radius=14, fill=(8, 10, 12), outline=(74, 82, 92), width=8)
    dr.text((104, 96), "TRIP 04.82 km", fill=(255, 84, 38), font=f_big)
    dr.line([96, 210, ST - 96, 210], fill=(38, 44, 52), width=4)
    dr.text((108, 236), "STG 02:14.8", fill=(255, 198, 42), font=f_sub)
    dr.text((624, 236), "AVG 118", fill=(72, 226, 134), font=f_sub)

    # 4 Toggle switch sockets + status LEDs + crisp white legends (x centers at 0.20, 0.40, 0.60, 0.80)
    cols = [(238, 44, 34), (248, 198, 28), (44, 218, 96), (48, 190, 255)]
    lbls = ["IGN", "FAN", "FOG", "FUEL"]
    for i in range(4):
        cx = int(ST * (0.20 + i * 0.20))
        # Status LED indicator above switch
        dr.ellipse([cx - 22, 384, cx + 22, 428], fill=cols[i], outline=(168, 174, 184), width=5)
        # Switch mounting recess
        dr.rounded_rectangle([cx - 48, 456, cx + 48, 616], radius=14, fill=(32, 36, 42), outline=(94, 100, 110), width=5)
        dr.ellipse([cx - 24, 512, cx + 24, 560], fill=(18, 20, 24), outline=(140, 146, 156), width=5)
        bb = dr.textbbox((0, 0), lbls[i], font=f_sm)
        dr.text((cx - (bb[2] - bb[0]) * 0.5, 642), lbls[i], fill=(228, 232, 238), font=f_sm)

    # Bottom row: BIAS / START / MAP legends
    dr.text((130, 888), "BIAS", fill=(188, 194, 204), font=f_sm)
    dr.text((796, 888), "MAP", fill=(188, 194, 204), font=f_sm)
    dr.rounded_rectangle([376, 772, 648, 916], radius=18, fill=(184, 26, 22), outline=(238, 208, 48), width=8)
    bb_s = dr.textbbox((0, 0), "START", font=_load_font(54))
    dr.text((512 - (bb_s[2] - bb_s[0]) * 0.5, 814), "START", fill=(255, 255, 255), font=_load_font(54))

    h = np.full((ST, ST), 0.45, dtype=np.float32)
    h[456:616, :] = 0.68
    return _down_ss(im, h)


def _tile_trim(seed=113):
    """Clean matte-black satin anodized / rubberized trim & handbrake grip (ZERO color bleed)."""
    r = _rng(seed)
    n = r.normal(0.0, 1.0, (TILE, TILE))
    im = np.asarray(Image.fromarray(np.clip(128 + n * 18, 0, 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(0.8)), dtype=np.float32) / 255.0 - 0.5
    base = 18.0 + im * 7.0
    return np.stack([base, base, base * 1.04], axis=-1), 0.50 + im * 0.14


def _tile_classic_gauges():
    """Authentic 1960s/70s/80s Veglia / VDO / Jaeger / Smiths 1:1 round analog dials (2x SSAA)."""
    im = Image.new("RGB", (ST, ST), (10, 11, 13))
    dr = ImageDraw.Draw(im)
    h = np.full((ST, ST), 0.34, dtype=np.float32)

    # Top-left (256, 256) r=224 -> 1:1 square u=[0.0, 0.5], v=[0.0, 0.5]: Classic Tachometer
    _draw_analog_dial(
        dr, 256, 256, 224, "RPM", "x1000", 135, 405, 9, 2, 0.80, 310,
        face_col=(14, 15, 17), tick_col=(236, 232, 218),
        num_list=[str(i) for i in range(9)], needle_col=(244, 68, 24),
        ring_col=(196, 202, 210),
    )
    # Top-right (768, 256) r=224 -> 1:1 square u=[0.5, 1.0], v=[0.0, 0.5]: Classic Speedometer
    _draw_analog_dial(
        dr, 768, 256, 224, "KM/H", "", 135, 405, 7, 4, None, 265,
        face_col=(14, 15, 17), tick_col=(236, 232, 218),
        num_list=["0", "40", "80", "120", "160", "200", "240"],
        needle_col=(244, 68, 24), ring_col=(196, 202, 210), odo="04821",
    )
    # Bottom row: 3 perfect 1:1 classic aux dials at (180, 768), (512, 768), (844, 768), r=144
    _draw_analog_dial(
        dr, 180, 768, 144, "OIL", "BAR", 150, 390, 5, 2, None, 295,
        face_col=(14, 15, 17), tick_col=(236, 232, 218),
        num_list=["0", "2", "4", "6", "8"], needle_col=(244, 68, 24),
        ring_col=(196, 202, 210),
    )
    _draw_analog_dial(
        dr, 512, 768, 144, "WATER", "°C", 150, 390, 5, 2, 0.80, 272,
        face_col=(14, 15, 17), tick_col=(236, 232, 218),
        num_list=["40", "60", "80", "100", "120"], needle_col=(244, 68, 24),
        ring_col=(196, 202, 210),
    )
    _draw_analog_dial(
        dr, 844, 768, 144, "FUEL", "", 150, 390, 5, 2, None, 318,
        face_col=(14, 15, 17), tick_col=(236, 232, 218),
        num_list=["E", "¼", "½", "¾", "F"], needle_col=(244, 68, 24),
        ring_col=(196, 202, 210),
    )

    yy, xx = np.mgrid[0:ST, 0:ST]
    for cx, cy, rr in [(256, 256, 224), (768, 256, 224), (180, 768, 144), (512, 768, 144), (844, 768, 144)]:
        ring = np.abs(np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) - (rr + 6)) < 8
        h[ring] = 0.92
    return _down_ss(im, h)


def _tile_wood():
    """Rich hand-rubbed walnut/rosewood burl veneer (rally_mini & rally_fulvia classic dash trim)."""
    rng = _rng(214)
    yy, xx = np.mgrid[0:TILE, 0:TILE]
    nx = xx / float(TILE)
    ny = yy / float(TILE)
    streak = np.repeat(rng.normal(0.0, 1.0, (TILE, 1)), TILE, axis=1)
    streak_sm = np.asarray(
        Image.fromarray(np.clip(128 + streak * 32, 0, 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(radius=(1.0, 0.0))),
        dtype=np.float32,
    ) / 255.0 - 0.5
    fine = np.sin((ny * 26.0 + np.sin(nx * 6.28318) * 0.14) * 3.14159) * 0.12
    pores = rng.normal(0.0, 0.032, (TILE, TILE))
    g = np.clip(0.5 + streak_sm * 0.55 + fine + pores, 0.0, 1.0)
    return np.stack([76.0 + g * 48.0, 40.0 + g * 27.0, 18.0 + g * 13.0], axis=-1), 0.48 + 0.12 * g


def _tile_extinguisher():
    """Red FIA fire extinguisher cylinder texture (fire extinguisher ONLY)."""
    rgb = np.full((TILE, TILE, 3), [196, 26, 22], dtype=np.float32)
    im = Image.fromarray(rgb.astype(np.uint8), "RGB")
    dr = ImageDraw.Draw(im)
    dr.rectangle([40, 176, TILE - 40, 336], fill=(238, 238, 234), outline=(30, 30, 34), width=8)
    dr.text((96, 226), "FIRE EXT.", fill=(188, 24, 20), font=_load_font(68))
    return np.asarray(im, dtype=np.float32), np.full((TILE, TILE), 0.5, dtype=np.float32)


def _height_to_normal(height, strength=3.6):
    gx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5 * strength
    gy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5 * strength
    nx, ny, nz = -gx, gy, np.ones_like(height)
    inv = 1.0 / np.maximum(1e-6, np.sqrt(nx * nx + ny * ny + nz * nz))
    return np.clip(np.stack([(nx * inv * 0.5 + 0.5), (ny * inv * 0.5 + 0.5), (nz * inv * 0.5 + 0.5)], axis=-1) * 255.0, 0, 255).astype(np.uint8)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    canvas = np.zeros((SIZE, SIZE, 3), dtype=np.uint8)
    height = np.full((SIZE, SIZE), 0.5, dtype=np.float32)
    tiles = [
        (0, 0, _tile_alcantara()),
        (1, 0, _tile_carbon()),
        (2, 0, _tile_leather()),
        (3, 0, _tile_aluminum()),
        (0, 1, _tile_rollcage()),
        (1, 1, _tile_harness()),
        (2, 1, _tile_wheel_suede()),
        (3, 1, _tile_floormat()),
        (0, 2, _tile_rally_gauges()),
        (1, 2, _tile_gt3_dash()),
        (2, 2, _tile_f1_wheel()),
        (3, 2, _tile_switchpanel()),
        (0, 3, _tile_trim()),
        (1, 3, _tile_classic_gauges()),
        (2, 3, _tile_wood()),
        (3, 3, _tile_extinguisher()),
    ]
    for col, row, (rgb, h) in tiles:
        _put(canvas, height, col, row, rgb, h)
    normal_rgb = _height_to_normal(height, strength=3.6)
    out_alb = os.path.join(OUT_DIR, "vr_cockpit_atlas.webp")
    out_nrm = os.path.join(OUT_DIR, "vr_cockpit_atlas_n.webp")
    Image.fromarray(canvas, "RGB").save(out_alb, "WEBP", quality=90, method=5)
    Image.fromarray(normal_rgb, "RGB").save(out_nrm, "WEBP", quality=88, method=5)
    print(f"Generated {out_alb} ({os.path.getsize(out_alb)//1024} KB)")
    print(f"Generated {out_nrm} ({os.path.getsize(out_nrm)//1024} KB)")


if __name__ == "__main__":
    main()
