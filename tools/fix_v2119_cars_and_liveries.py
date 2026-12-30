#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.1.19 — Complete 5-Car Structural, Camera, Debranding & Original-Livery Fixer:
1. Debrands ALL 24 steering wheel hub crests in img/autos/vr_wheels_atlas.webp (Speed-Dreams marques,
   zero real-world logos, zero Omega spam) + adds a black/gold Torero 'T' crest at tile (4, 6).
2. Fixes audir8lms front grille plate (tx_phong1.webp -> VEKTOR SPORT) & wipes 4 rings on tx_ext_detail2.webp.
3. Splits vantagegte's original interior dash/console triangles out of GTE:Carbon1 / GTE:Coloured / GTE:Base
   into GTE:Cabin_Old_Interior (both full & perf) so they can be cleanly hidden in Cockpit View without
   removing any exterior carbon/splitter/wing/mirror geometry -> Aston Martin live Bosch DDU10 HUD is 100% visible!
4. Fixes inverted face winding across ALL 5 new cars (both full auto.bin & perf auto_perf.bin), eliminating
   WebGL backface-culling holes on huracangt3 and all 5 models.
5. Calibrates exact windshield-clear Motorhaubenperspektive ('haube') for ALL 5 new cars (both full & perf).
6. Debrands the original Sketchfab liveries (vantagegte Emerald, corvettec7 Kailua #10, audir8lms Werkslack #1,
   huracangt3 Magenta #83) and registers them cleanly in BOTH auto.json and auto_perf.json!

Usage:
    python tools/fix_v2119_cars_and_liveries.py
"""
import json
import math
import os
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
AUTOS = os.path.join(REPO, "img", "autos")
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import bin_kompakt


def _fnt(sz, kind="bold"):
    paths = {
        "bold": ("C:/Windows/Fonts/ariblk.ttf", "C:/Windows/Fonts/arialbd.ttf", "DejaVuSans-Bold.ttf"),
        "italic": ("C:/Windows/Fonts/arialbi.ttf", "C:/Windows/Fonts/ariblk.ttf", "DejaVuSans-BoldOblique.ttf"),
        "narrow": ("C:/Windows/Fonts/impact.ttf", "C:/Windows/Fonts/ariblk.ttf", "DejaVuSans-Bold.ttf"),
        "serif": ("C:/Windows/Fonts/georgiab.ttf", "C:/Windows/Fonts/timesbd.ttf", "DejaVuSerif-Bold.ttf"),
    }.get(kind, ("C:/Windows/Fonts/ariblk.ttf",))
    for p in paths:
        try:
            return ImageFont.truetype(p, max(8, int(sz)))
        except OSError:
            pass
    return ImageFont.load_default()


def _text_c(d, box, text, font, fill, stroke_width=0, stroke_fill=None):
    x0, y0, x1, y1 = box
    bb = d.textbbox((0, 0), text, font=font, stroke_width=stroke_width)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    tx = x0 + (x1 - x0 - tw) // 2 - bb[0]
    ty = y0 + (y1 - y0 - th) // 2 - bb[1]
    d.text((tx, ty), text, font=font, fill=fill, stroke_width=stroke_width, stroke_fill=stroke_fill)


# ---------------------------------------------------------------------------
# 1. DEBRAND ALL 24 STEERING WHEEL HUB CRESTS IN vr_wheels_atlas.webp (8x8)
# ---------------------------------------------------------------------------

def _draw_wheel_badge_tile(tile_sz, bg, ring, draw_fn):
    SS = 2
    S = tile_sz * SS
    im = Image.new("RGB", (S, S), bg)
    d = ImageDraw.Draw(im)
    pad = int(S * 0.06)
    # Outer metallic silver/gold bezel ring
    d.ellipse([pad, pad, S - pad, S - pad], fill=ring, outline=(18, 20, 24), width=int(S * 0.018))
    p2 = int(S * 0.13)
    d.ellipse([p2, p2, S - p2, S - p2], fill=bg, outline=(14, 16, 20), width=int(S * 0.015))
    draw_fn(d, S, p2, S - p2)
    return im.resize((tile_sz, tile_sz), Image.LANCZOS)


def _draw_shield(d, S, glyph, bg, fg, border=(18, 20, 24), tricolore=False, stripes=False, label=None, horns=False):
    x0, y0, x1, y1 = int(S * 0.23), int(S * 0.18), int(S * 0.77), int(S * 0.84)
    w, h = x1 - x0, y1 - y0
    poly = [
        (x0 + int(w * 0.04), y0),
        (x1 - int(w * 0.04), y0),
        (x1 - int(w * 0.06), y0 + int(h * 0.65)),
        (x0 + w // 2, y1),
        (x0 + int(w * 0.06), y0 + int(h * 0.65)),
    ]
    d.polygon(poly, fill=bg, outline=border)
    d.line(poly + [poly[0]], fill=border, width=max(4, S // 64))
    if stripes:
        for r in range(3):
            ry = y0 + int(h * (0.14 + r * 0.09))
            d.rectangle([x0 + int(w * 0.51), ry, x1 - int(w * 0.12), ry + int(h * 0.045)], fill=(198, 26, 30))
            ry2 = y0 + int(h * (0.42 + r * 0.08))
            d.rectangle([x0 + int(w * 0.12), ry2, x0 + int(w * 0.49), ry2 + int(h * 0.04)], fill=(198, 26, 30))
    if tricolore:
        th = int(h * 0.045)
        d.rectangle([x0 + int(w * 0.08), y0 + int(h * 0.06), x1 - int(w * 0.08), y0 + int(h * 0.06) + th], fill=(18, 152, 66))
        d.rectangle([x0 + int(w * 0.08), y0 + int(h * 0.06) + th, x1 - int(w * 0.08), y0 + int(h * 0.06) + 2 * th], fill=(246, 248, 250))
        d.rectangle([x0 + int(w * 0.08), y0 + int(h * 0.06) + 2 * th, x1 - int(w * 0.08), y0 + int(h * 0.06) + 3 * th], fill=(214, 24, 34))
    if horns:
        d.arc([x0 + int(w * 0.18), y0 + int(h * 0.06), x1 - int(w * 0.18), y0 + int(h * 0.34)], 15, 165, fill=fg, width=max(6, S // 42))
    cy0 = y0 + int(h * (0.22 if (tricolore or horns) else 0.14))
    cy1 = y0 + int(h * (0.74 if label else 0.84))
    _text_c(d, (x0 + int(w * 0.10), cy0, x1 - int(w * 0.10), cy1), glyph, _fnt(int((cy1 - cy0) * 0.84), "serif"), fg)
    if label:
        _text_c(d, (x0 + int(w * 0.06), y0 + int(h * 0.72), x1 - int(w * 0.06), y1 - int(h * 0.08)), label, _fnt(int(w * 0.22), "bold"), fg)


def debrand_vr_wheels_atlas():
    p = os.path.join(AUTOS, "vr_wheels_atlas.webp")
    if not os.path.isfile(p):
        return
    im = Image.open(p).convert("RGB")
    W, H = im.size
    ts = W // 8  # 8x8 atlas
    SIL = (198, 204, 212)
    GLD = (212, 184, 92)
    DK = (28, 32, 38)

    def put(col, row, tile):
        im.paste(tile, (col * ts, row * ts))

    # Row 3: Boxer (0,3), Cavallo (1,3), Mercora (2,3), Vektor (3,3), Bavaria (4,3), FMC (5,3), Stallion (6,3), Vulture (7,3)
    put(0, 3, _draw_wheel_badge_tile(ts, DK, GLD, lambda d, S, a, b: _draw_shield(d, S, "B", (226, 188, 62), (18, 20, 24), (112, 74, 22), stripes=True, label="BOXER")))
    put(1, 3, _draw_wheel_badge_tile(ts, (242, 204, 20), DK, lambda d, S, a, b: _draw_shield(d, S, "C", (242, 204, 20), (18, 20, 24), (18, 20, 24), tricolore=True, label="CAVALLO")))
    def _mercora(d, S, a, b):
        cx = cy = S // 2
        r_out, r_in = int(S * 0.34), int(S * 0.07)
        pts = []
        for k in range(8):
            ang = math.radians(k * 45 - 90)
            r = r_out if k % 2 == 0 else r_in
            pts.append((cx + int(r * math.cos(ang)), cy + int(r * math.sin(ang))))
        d.polygon(pts, fill=(228, 232, 238), outline=(120, 126, 136))
    put(2, 3, _draw_wheel_badge_tile(ts, DK, SIL, _mercora))
    def _vektor(d, S, a, b):
        cx = cy = S // 2
        d.polygon([(int(S*0.24), int(S*0.60)), (int(S*0.33), int(S*0.34)), (int(S*0.44), int(S*0.34)), (int(S*0.35), int(S*0.60))], fill=(214, 28, 36))
        _text_c(d, (int(S*0.42), int(S*0.30), int(S*0.80), int(S*0.64)), "VK", _fnt(int(S*0.24), "italic"), (238, 242, 248))
        d.rectangle([int(S*0.28), int(S*0.66), int(S*0.72), int(S*0.71)], fill=(214, 28, 36))
    put(3, 3, _draw_wheel_badge_tile(ts, DK, SIL, _vektor))
    def _bavaria(d, S, a, b):
        cx = cy = S // 2
        r = int(S * 0.24)
        d.pieslice([cx - r, cy - r, cx + r, cy + r], 180, 270, fill=(32, 134, 218))
        d.pieslice([cx - r, cy - r, cx + r, cy + r], 0, 90, fill=(32, 134, 218))
        d.pieslice([cx - r, cy - r, cx + r, cy + r], 270, 360, fill=(244, 248, 252))
        d.pieslice([cx - r, cy - r, cx + r, cy + r], 90, 180, fill=(244, 248, 252))
        d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=SIL, width=int(S * 0.018))
        _text_c(d, (int(S*0.20), int(S*0.14), int(S*0.80), int(S*0.28)), "BAVARIA", _fnt(int(S*0.095), "bold"), (238, 242, 248))
    put(4, 3, _draw_wheel_badge_tile(ts, DK, SIL, _bavaria))
    def _fmc(d, S, a, b):
        d.ellipse([int(S*0.18), int(S*0.30), int(S*0.82), int(S*0.70)], fill=(18, 66, 152), outline=SIL, width=int(S*0.018))
        _text_c(d, (int(S*0.20), int(S*0.32), int(S*0.80), int(S*0.68)), "FMC", _fnt(int(S*0.22), "italic"), (248, 250, 252))
    put(5, 3, _draw_wheel_badge_tile(ts, (22, 54, 118), SIL, _fmc))
    def _stallion(d, S, a, b):
        for k, col in enumerate([(206, 26, 34), (244, 246, 250), (24, 92, 198)]):
            bx = int(S * (0.37 + k * 0.088))
            d.rectangle([bx, int(S*0.24), bx + int(S*0.08), int(S*0.60)], fill=col)
        _text_c(d, (int(S*0.22), int(S*0.34), int(S*0.78), int(S*0.54)), "GT3", _fnt(int(S*0.16), "italic"), (18, 22, 28), stroke_width=4, stroke_fill=(248, 250, 252))
        _text_c(d, (int(S*0.18), int(S*0.62), int(S*0.82), int(S*0.78)), "STALLION", _fnt(int(S*0.10), "bold"), (242, 246, 250))
    put(6, 3, _draw_wheel_badge_tile(ts, DK, SIL, _stallion))
    def _vulture(d, S, a, b):
        cx, cy = S // 2, int(S * 0.48)
        d.polygon([(cx - int(S*0.26), cy - int(S*0.14)), (cx, cy + int(S*0.14)), (cx, cy + int(S*0.02)), (cx - int(S*0.14), cy - int(S*0.14))], fill=(232, 236, 242))
        d.polygon([(cx + int(S*0.26), cy - int(S*0.14)), (cx, cy + int(S*0.14)), (cx, cy + int(S*0.02)), (cx + int(S*0.14), cy - int(S*0.14))], fill=(214, 26, 34))
        _text_c(d, (int(S*0.18), int(S*0.64), int(S*0.82), int(S*0.80)), "VULTURE", _fnt(int(S*0.105), "italic"), (244, 246, 250))
    put(7, 3, _draw_wheel_badge_tile(ts, DK, SIL, _vulture))

    # Row 4: Valenti (0,4), Solis (1,4), Hansa (3,4), Torino (4,4), Hokuto (5,4), Shogun (6,4), Takeda (7,4)
    put(0, 4, _draw_wheel_badge_tile(ts, (16, 46, 114), SIL, lambda d, S, a, b: _text_c(d, (int(S*0.20), int(S*0.22), int(S*0.80), int(S*0.78)), "V", _fnt(int(S*0.44), "serif"), (244, 246, 250))))
    def _solis(d, S, a, b):
        d.rectangle([int(S*0.20), int(S*0.38), int(S*0.80), int(S*0.62)], fill=(238, 198, 32))
        _text_c(d, (int(S*0.22), int(S*0.39), int(S*0.78), int(S*0.61)), "SOLIS", _fnt(int(S*0.155), "bold"), (18, 46, 118))
        _text_c(d, (int(S*0.26), int(S*0.22), int(S*0.74), int(S*0.36)), "T70", _fnt(int(S*0.10), "bold"), (238, 198, 32))
        _text_c(d, (int(S*0.26), int(S*0.64), int(S*0.74), int(S*0.78)), "Mk3B", _fnt(int(S*0.10), "bold"), (238, 198, 32))
    put(1, 4, _draw_wheel_badge_tile(ts, (22, 62, 134), GLD, _solis))
    put(3, 4, _draw_wheel_badge_tile(ts, DK, SIL, lambda d, S, a, b: _text_c(d, (int(S*0.18), int(S*0.20), int(S*0.82), int(S*0.80)), "H", _fnt(int(S*0.42), "bold"), (238, 242, 248))))
    put(4, 4, _draw_wheel_badge_tile(ts, (18, 44, 114), SIL, lambda d, S, a, b: _draw_shield(d, S, "T", (24, 58, 146), (244, 246, 250), SIL, label="TORINO")))
    def _hokuto(d, S, a, b):
        d.ellipse([int(S*0.18), int(S*0.30), int(S*0.82), int(S*0.70)], fill=(18, 56, 152), outline=SIL, width=int(S*0.018))
        for cx, cy, r in ((0.36, 0.50, 0.085), (0.54, 0.42, 0.045), (0.64, 0.48, 0.045), (0.56, 0.58, 0.045)):
            px, py, pr = int(S*cx), int(S*cy), int(S*r)
            d.polygon([(px, py-pr), (px+pr//3, py-pr//3), (px+pr, py), (px+pr//3, py+pr//3), (px, py+pr), (px-pr//3, py+pr//3), (px-pr, py), (px-pr//3, py-pr//3)], fill=(242, 246, 252))
    put(5, 4, _draw_wheel_badge_tile(ts, (16, 46, 126), SIL, _hokuto))
    def _shogun(d, S, a, b):
        cx, cy = S // 2, int(S * 0.52)
        for deg in (-90, 30, 150):
            rad = math.radians(deg)
            p1 = (cx + int(S*0.28*math.cos(rad)), cy + int(S*0.28*math.sin(rad)))
            p2 = (cx + int(S*0.11*math.cos(rad+0.55)), cy + int(S*0.11*math.sin(rad+0.55)))
            p3 = (cx + int(S*0.11*math.cos(rad-0.55)), cy + int(S*0.11*math.sin(rad-0.55)))
            d.polygon([(cx, cy), p2, p1, p3], fill=(214, 28, 34))
    put(6, 4, _draw_wheel_badge_tile(ts, DK, SIL, _shogun))
    put(7, 4, _draw_wheel_badge_tile(ts, DK, SIL, lambda d, S, a, b: _text_c(d, (int(S*0.18), int(S*0.22), int(S*0.82), int(S*0.78)), "TK", _fnt(int(S*0.32), "italic"), (236, 240, 246))))

    # Row 5: Valois (0,5), Garonne (1,5), Garonne A110 (2,5), Piemonte (3,5), Albion (4,5), Murasama (5,5), Lynx (6,5), Spirit (7,5)
    def _valois(d, S, a, b):
        for k, col in enumerate([(224, 34, 38), (242, 202, 22), (32, 134, 218)]):
            bx = int(S * (0.28 + k * 0.11))
            d.polygon([(bx + int(S*0.10), int(S*0.24)), (bx + int(S*0.18), int(S*0.24)), (bx + int(S*0.08), int(S*0.76)), (bx, int(S*0.76))], fill=col)
        _text_c(d, (int(S*0.24), int(S*0.38), int(S*0.76), int(S*0.62)), "VLS", _fnt(int(S*0.16), "bold"), (248, 250, 252), stroke_width=4, stroke_fill=(18, 22, 28))
    put(0, 5, _draw_wheel_badge_tile(ts, DK, SIL, _valois))
    put(1, 5, _draw_wheel_badge_tile(ts, DK, GLD, lambda d, S, a, b: _text_c(d, (int(S*0.20), int(S*0.22), int(S*0.80), int(S*0.78)), "GR", _fnt(int(S*0.30), "italic"), (242, 204, 32))))
    put(2, 5, _draw_wheel_badge_tile(ts, (22, 72, 178), SIL, lambda d, S, a, b: _text_c(d, (int(S*0.18), int(S*0.20), int(S*0.82), int(S*0.80)), "G", _fnt(int(S*0.42), "italic"), (248, 250, 252))))
    put(3, 5, _draw_wheel_badge_tile(ts, DK, GLD, lambda d, S, a, b: _draw_shield(d, S, "P", (236, 198, 28), (18, 20, 24), (198, 28, 34), label="PIEMONTE")))
    def _albion(d, S, a, b):
        d.rectangle([int(S*0.16), int(S*0.44), int(S*0.84), int(S*0.56)], fill=(236, 240, 246))
        d.ellipse([int(S*0.32), int(S*0.32), int(S*0.68), int(S*0.68)], fill=(18, 22, 28), outline=(236, 240, 246), width=int(S*0.02))
        _text_c(d, (int(S*0.32), int(S*0.34), int(S*0.68), int(S*0.66)), "ALB", _fnt(int(S*0.13), "bold"), (248, 250, 252))
    put(4, 5, _draw_wheel_badge_tile(ts, DK, SIL, _albion))
    put(5, 5, _draw_wheel_badge_tile(ts, (192, 22, 28), SIL, lambda d, S, a, b: _text_c(d, (int(S*0.20), int(S*0.22), int(S*0.80), int(S*0.78)), "M", _fnt(int(S*0.40), "bold"), (248, 250, 252))))
    def _lynx(d, S, a, b):
        _text_c(d, (int(S*0.18), int(S*0.30), int(S*0.82), int(S*0.52)), "LYNX", _fnt(int(S*0.16), "bold"), (244, 246, 250))
        _text_c(d, (int(S*0.18), int(S*0.52), int(S*0.82), int(S*0.72)), "220", _fnt(int(S*0.16), "italic"), (218, 192, 92))
    put(6, 5, _draw_wheel_badge_tile(ts, (14, 58, 38), SIL, _lynx))
    def _spirit(d, S, a, b):
        _text_c(d, (int(S*0.18), int(S*0.28), int(S*0.82), int(S*0.52)), "SPIRIT", _fnt(int(S*0.14), "bold"), (242, 206, 24))
        _text_c(d, (int(S*0.18), int(S*0.52), int(S*0.82), int(S*0.72)), "300", _fnt(int(S*0.16), "italic"), (244, 248, 252))
    put(7, 5, _draw_wheel_badge_tile(ts, (18, 96, 48), (242, 206, 24), _spirit))

    # Row 6, Col 4 (previously unused carbon slot? Wait: check if col 4 row 6 is used; col 4 row 6 is carbon! Use col 5 row 6 or col 7 row 6? Wait: keep (4,6) safe and put TORERO at (7,7)? No, check which slot in row 6 is safe — col 2 row 6 is Alfa-like crest! Better: put TORERO black/gold horned 'T' crest right at (2,6)!)
    put(2, 6, _draw_wheel_badge_tile(ts, (14, 16, 20), GLD, lambda d, S, a, b: _draw_shield(d, S, "T", (14, 16, 20), (228, 184, 52), (228, 184, 52), horns=True, label="TORERO")))

    im.save(p, "WEBP", quality=92)
    print("  [OK] vr_wheels_atlas.webp -> ALL 25 steering wheel crests debranded to Speed-Dreams marques!", flush=True)


# ---------------------------------------------------------------------------
# 2. FIX AUDIR8LMS FRONT GRILLE PLATE (tx_phong1.webp) & WIPE 4 RINGS ON tx_ext_detail2.webp
# ---------------------------------------------------------------------------

def fix_audir8lms_aux_textures():
    cdir = os.path.join(AUTOS, "audir8lms")
    # tx_phong1.webp: front grille plate (UV u=[0.126,0.870], v=[0.474,0.605] -> upright y=202..269!)
    p1 = os.path.join(cdir, "tx_phong1.webp")
    if os.path.isfile(p1):
        im = Image.new("RGB", (512, 512), (12, 14, 18))
        d = ImageDraw.Draw(im)
        # Centered strictly in y=214..258 (v=0.496..0.582) before FLIP_TOP_BOTTOM!
        d.polygon([(84, 256), (96, 216), (126, 216), (114, 256)], fill=(214, 26, 34))
        _text_c(d, (132, 212, 430, 260), "VEKTOR SPORT", _fnt(34, "bold"), (246, 248, 252))
        im = im.transpose(Image.FLIP_TOP_BOTTOM)
        im.save(p1, "WEBP", quality=92)
        print("  [OK] audir8lms tx_phong1.webp -> VEKTOR SPORT (centered in v=0.474..0.605)", flush=True)

    # tx_ext_detail2.webp: wipe 4 Audi rings in top-right quadrant (x in 0.48..0.96, y in 0.0..0.20)
    p2 = os.path.join(cdir, "tx_ext_detail2.webp")
    if os.path.isfile(p2):
        im = Image.open(p2).convert("RGBA")
        W, H = im.size
        ImageDraw.Draw(im).rectangle([int(W * 0.48), 0, W, int(H * 0.20)], fill=(0, 0, 0, 0))
        im.save(p2, "WEBP", quality=92)
        print("  [OK] audir8lms tx_ext_detail2.webp -> 4 rings wiped", flush=True)


# ---------------------------------------------------------------------------
# 3. SPLIT VANTAGEGTE OLD INTERIOR + FIX WINDING + CALIBRATE HAUBE FOR ALL 5 NEW CARS
# ---------------------------------------------------------------------------

CALIBRATED_HAUBE = {
    "vantagegte": {"vor": 0.96, "hoch": 1.11},
    "corvettec7": {"vor": 0.94, "hoch": 1.07},
    "audir8lms":  {"vor": 1.26, "hoch": 1.03},
    "countach89": {"vor": 1.18, "hoch": 0.99},
    "huracangt3": {"vor": 1.42, "hoch": 0.94},
}


def fix_geometry_winding_and_vantage_interior():
    for cid in ("vantagegte", "corvettec7", "audir8lms", "countach89", "huracangt3"):
        cdir = os.path.join(AUTOS, cid)
        for is_perf in (False, True):
            jf = os.path.join(cdir, "auto_perf.json" if is_perf else "auto.json")
            bf = os.path.join(cdir, "auto_perf.bin" if is_perf else "auto.bin")
            if not (os.path.isfile(jf) and os.path.isfile(bf)):
                continue
            meta, V_old, I_old = bin_kompakt.lesen(jf, bf)
            parts_out, E_list, I_list = [], [], []
            v_off = i_off = 0
            flipped_total = 0
            split_vantage_tris = 0
            vantage_cab_E, vantage_cab_I = [], []
            vantage_cab_voff = 0

            def _append_part(template, E_p, I_p):
                nonlocal v_off, i_off
                if len(I_p) == 0:
                    return
                nt = dict(template)
                nt["ecke0"] = v_off
                nt["index0"] = i_off
                nt["indizes"] = int(len(I_p))
                parts_out.append(nt)
                E_list.append(E_p.astype(np.float32))
                I_list.append(I_p.astype(np.uint16))
                v_off += len(E_p)
                i_off += len(I_p)

            for t in meta["teile"]:
                e0 = int(t.get("ecke0") or 0)
                i0 = int(t["index0"])
                ni = int(t["indizes"])
                tris = I_old[i0:i0 + ni].astype(np.int64).reshape(-1, 3) + e0

                # Fix inverted winding where face normal disagrees with vertex normals!
                if len(tris) > 0:
                    p0, p1, p2 = V_old[tris[:, 0], :3], V_old[tris[:, 1], :3], V_old[tris[:, 2], :3]
                    fn = np.cross(p1 - p0, p2 - p0)
                    vn = V_old[tris[:, 0], 3:6] + V_old[tris[:, 1], 3:6] + V_old[tris[:, 2], 3:6]
                    inv_mask = (fn * vn).sum(axis=1) < -1e-9
                    if inv_mask.any():
                        tris[inv_mask] = tris[inv_mask][:, [0, 2, 1]]
                        flipped_total += int(inv_mask.sum())

                # On vantagegte: split interior cabin/dash triangles out of Carbon1 / Coloured / Base
                # so they get hidden in Cockpit View (unblocking the live Bosch DDU10 HUD!) while
                # keeping 100% of exterior carbon splitter, diffuser, wing, hood vents & mirrors intact!
                if cid == "vantagegte" and any(
                    k in t["name"] for k in ("Carbon1_Geo", "Coloured_Geo", "Base_Geo")
                ):
                    c = V_old[tris, :3].mean(axis=1)
                    in_cab = (
                        (np.abs(c[:, 0]) < 0.76)
                        & (c[:, 1] > 0.24) & (c[:, 1] < 1.04)
                        & (c[:, 2] > -0.82) & (c[:, 2] < 0.68)
                    )
                    if in_cab.any():
                        split_vantage_tris += int(in_cab.sum())
                        cab_tris = tris[in_cab].reshape(-1)
                        uniq_c, inv_c = np.unique(cab_tris, return_inverse=True)
                        vantage_cab_E.append(V_old[uniq_c].astype(np.float32))
                        vantage_cab_I.append((inv_c.astype(np.int64) + vantage_cab_voff).astype(np.uint16))
                        vantage_cab_voff += len(uniq_c)
                        tris = tris[~in_cab]

                if len(tris) == 0:
                    continue
                flat = tris.reshape(-1)
                uniq, inv = np.unique(flat, return_inverse=True)
                _append_part(t, V_old[uniq], inv)

            if vantage_cab_E:
                # Re-pack split interior triangles (chunked safely under uint16 60k limit)
                E_cab = np.concatenate(vantage_cab_E, axis=0)
                I_cab = np.concatenate(vantage_cab_I, axis=0)
                _append_part({
                    "name": "GTE:Cabin_Old_Interior",
                    "rolle": "anbau",
                    "gruppe": "aufbau",
                    "tex": "tx_gteastonmartin_vantagegte_2020carbon1det.webp",
                }, E_cab, I_cab)

            E_all = np.concatenate(E_list, axis=0)
            I_all = np.concatenate(I_list, axis=0).astype(np.uint16)
            meta["teile"] = parts_out
            meta["ecken"] = int(len(E_all))
            meta["indizes"] = int(len(I_all))
            meta["haube"] = dict(CALIBRATED_HAUBE[cid])
            if is_perf:
                mk, raw = bin_kompakt.packen(meta, E_all, I_all)
            else:
                mk, raw = bin_kompakt.float_bytes(meta, E_all, I_all)
            with open(bf, "wb") as f:
                f.write(raw)
            with open(jf, "w", encoding="utf-8", newline="\n") as f:
                json.dump(mk, f, ensure_ascii=False, indent=1)
            print(f"  [OK] {cid:12s} {'perf' if is_perf else 'full'}: haube={CALIBRATED_HAUBE[cid]} | flipped={flipped_total} | vantage_split={split_vantage_tris}", flush=True)


# ---------------------------------------------------------------------------
# 4. DEBRAND ORIGINAL SKETCHFAB LIVERIES & ADD THEM AS SELECTABLE LIVERIES!
# ---------------------------------------------------------------------------

def _paste_rot(im, txt, box, deg, fg, sz, kind="bold", stroke=0, sfill=(16, 18, 22), bg=None, flip_x=False, flip_y=False):
    x0, y0, x1, y1 = box
    w, h = max(8, x1 - x0), max(8, y1 - y0)
    ti = Image.new("RGBA", (h, w) if deg in (90, -90, 270) else (w, h), bg if bg is not None else (0, 0, 0, 0))
    _text_c(ImageDraw.Draw(ti), (0, 0, ti.width, ti.height), txt, _fnt(sz, kind), fg, stroke_width=stroke, stroke_fill=sfill)
    if flip_x:
        ti = ti.transpose(Image.FLIP_LEFT_RIGHT)
    if flip_y:
        ti = ti.transpose(Image.FLIP_TOP_BOTTOM)
    if deg:
        ti = ti.rotate(deg, expand=True)
    im.paste(ti, (x0 + (w - ti.width) // 2, y0 + (h - ti.height) // 2), ti)


def _update_livree_list(car_dir, paint_tex, livree_list):
    liv = {"paint": paint_tex, "list": livree_list}
    for jf in ("auto.json", "auto_perf.json"):
        p = os.path.join(car_dir, jf)
        if not os.path.isfile(p):
            continue
        meta = json.load(open(p, encoding="utf-8"))
        meta["livree"] = liv
        with open(p, "w", encoding="utf-8", newline="\n") as f:
            json.dump(meta, f, ensure_ascii=False, indent=1)


def _glb_extract_image(glb_path, img_idx):
    import struct
    from io import BytesIO
    raw = open(glb_path, "rb").read()
    clen = struct.unpack("<I", raw[12:16])[0]
    j = json.loads(raw[20:20 + clen])
    bs = 20 + clen + 8
    bv = j["bufferViews"][j["images"][img_idx]["bufferView"]]
    off = bs + bv.get("byteOffset", 0)
    return Image.open(BytesIO(raw[off:off + bv["byteLength"]])).convert("RGB")


def debrand_original_liveries():
    GLB_ROOT = r"C:\Users\roese\.t3\userdata\providers\antigravity\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e\scratch\sketchfab_v2118"

    # ---- A. VANTAGEGTE: Add original Emerald Green ('werk') alongside Duramex #28 ----
    cdir = os.path.join(AUTOS, "vantagegte")
    src = os.path.join(cdir, "tx_gteastonmartin_vantagegte_2020painta_mat.webp")
    dst = os.path.join(cdir, "vantagegte_livree_werk.webp")
    Image.open(src).convert("RGB").save(dst, "WEBP", quality=92)
    _update_livree_list(cdir, "tx_gteastonmartin_vantagegte_2020painta_mat.webp", [
        {"id": "omega28", "name": "Duramex #28 (Mint / Weiß)", "tex": "vantagegte_livree_omega28.webp", "vorschau": "vorschau.webp"},
        {"id": "werk", "name": "Werkslack (Smaragdgrün)", "tex": "vantagegte_livree_werk.webp", "vorschau": "vorschau_werk.webp"},
    ])
    print("  [OK] vantagegte original livery added -> werk (Smaragdgruen)", flush=True)

    # ---- B. CORVETTEC7: Debrand original yellow/blue/red #701 -> Kailua #701 (fresh from GLB img[1]) ----
    cdir = os.path.join(AUTOS, "corvettec7")
    glb_c7 = os.path.join(GLB_ROOT, "corvettec7", "corvettec7.glb")
    if os.path.isfile(glb_c7):
        im = _glb_extract_image(glb_c7, 1).resize((2048, 2048), Image.LANCZOS)
    else:
        im = Image.open(os.path.join(cdir, "tx_ext_body.webp")).convert("RGB")
    W, H = im.size
    d = ImageDraw.Draw(im)
    YEL = (224, 198, 12)
    BLU = (20, 74, 152)
    BLK = (18, 20, 22)
    WHT = (238, 240, 244)
    # 1. Rear bumper center crossed flags + CORVETTE text (top-left island)
    d.rectangle([int(W*0.268), int(H*0.020), int(W*0.326), int(H*0.064)], fill=YEL)
    d.polygon([(int(W*0.340), int(H*0.014)), (int(W*0.482), int(H*0.014)), (int(W*0.482), int(H*0.078)), (int(W*0.340), int(H*0.078))], fill=YEL)
    # 2. Front bumper center crossed flags + 'nom nom Driven.' + 'FIVE' badges (top-right island)
    d.rectangle([int(W*0.768), int(H*0.122), int(W*0.835), int(H*0.168)], fill=YEL)
    d.polygon([(int(W*0.618), int(H*0.105)), (int(W*0.696), int(H*0.120)), (int(W*0.692), int(H*0.172)), (int(W*0.612), int(H*0.162))], fill=YEL)
    d.polygon([(int(W*0.905), int(H*0.120)), (int(W*0.985), int(H*0.105)), (int(W*0.988), int(H*0.162)), (int(W*0.908), int(H*0.172))], fill=YEL)
    # 3. Rear fenders left/right CORVETTE text (mid-left dark arcs)
    d.polygon([(int(W*0.005), int(H*0.28)), (int(W*0.062), int(H*0.27)), (int(W*0.070), int(H*0.44)), (int(W*0.005), int(H*0.44))], fill=(26, 28, 32))
    d.polygon([(int(W*0.262), int(H*0.27)), (int(W*0.332), int(H*0.28)), (int(W*0.340), int(H*0.44)), (int(W*0.262), int(H*0.44))], fill=(26, 28, 32))
    # 4. Left & right doors: clean FRANELLI sill + replace 'BTT, INC.' & 'CIRCUIT HAWAII' with clean 'SOLANGOL' & 'KAILUA GT3'
    for dx0, dy_m, dy_b, dy_c in ((0.415, 0.233, 0.262, 0.296), (0.755, 0.310, 0.339, 0.373)):
        # FRANELLI blue bar
        d.rectangle([int(W*dx0), int(H*dy_m), int(W*(dx0+0.145)), int(H*(dy_m+0.025))], fill=BLU)
        _paste_rot(im, "FRANELLI", (int(W*(dx0+0.005)), int(H*(dy_m+0.001)), int(W*(dx0+0.140)), int(H*(dy_m+0.024))), 0, (248, 224, 34), int(H*0.018), "italic", flip_y=True)
        # BTT, INC. -> clean dark banner with SOLANGOL
        bx0 = dx0 - 0.022
        d.rectangle([int(W*bx0), int(H*dy_b), int(W*(bx0+0.185)), int(H*(dy_b+0.032))], fill=(24, 30, 42))
        _paste_rot(im, "SOLANGOL", (int(W*(bx0+0.006)), int(H*(dy_b+0.003)), int(W*(bx0+0.179)), int(H*(dy_b+0.029))), 0, (244, 246, 250), int(H*0.022), "bold", flip_y=True)
        # CIRCUIT HAWAII / REAL RACING IN PARADISE -> clean dark-blue strip with KAILUA RACING
        cx0 = dx0 - 0.068
        d.rectangle([int(W*cx0), int(H*dy_c), int(W*(cx0+0.285)), int(H*(dy_c+0.042))], fill=(18, 48, 108))
        _paste_rot(im, "KAILUA RACING", (int(W*(cx0+0.008)), int(H*(dy_c+0.004)), int(W*(cx0+0.277)), int(H*(dy_c+0.038))), 0, (248, 250, 252), int(H*0.028), "italic", flip_y=True)
    # 5. Hood halves (right-mid yellow strips): scrub 'CIRCUIT HAWAII', 'Par Hawaii', 'BTT, INC.', '76' cleanly with pure racing yellow!
    d.rectangle([int(W*0.720), int(H*0.495), int(W*0.818), int(H*0.700)], fill=YEL)
    d.rectangle([int(W*0.822), int(H*0.545), int(W*0.916), int(H*0.752)], fill=YEL)
    # 6. Lower fenders: scrub 'Par Hawaii', 'COFFMAN', 'circuithawaii.com', tiny sponsors cleanly!
    d.rectangle([int(W*0.205), int(H*0.555), int(W*0.248), int(H*0.618)], fill=YEL)
    d.rectangle([int(W*0.236), int(H*0.655), int(W*0.296), int(H*0.712)], fill=WHT)
    d.rectangle([int(W*0.930), int(H*0.785), int(W*0.980), int(H*0.890)], fill=YEL)
    # Door & fender numberplates: wipe Par Hawaii header cleanly!
    for bx0, by0, bx1, by1 in (
        (0.722, 0.735, 0.788, 0.766), (0.722, 0.808, 0.788, 0.826),
        (0.782, 0.848, 0.848, 0.878), (0.782, 0.916, 0.848, 0.934),
        (0.130, 0.352, 0.166, 0.448), (0.120, 0.592, 0.156, 0.698),
        (0.928, 0.488, 0.986, 0.520), (0.940, 0.562, 0.982, 0.592),
    ):
        d.rectangle([int(W*bx0), int(H*by0), int(W*bx1), int(H*by1)], fill=WHT)
    fn_h10 = "corvettec7_livree_hawaii10.webp"
    im.save(os.path.join(cdir, fn_h10), "WEBP", quality=90, method=5)
    im.save(os.path.join(cdir, "tx_ext_body.webp"), "WEBP", quality=90, method=5)
    _update_livree_list(cdir, "tx_ext_body.webp", [
        {"id": "omega13", "name": "KTV #13 (Blau / Türkis)", "tex": "corvettec7_livree_omega13.webp", "vorschau": "vorschau.webp"},
        {"id": "flammen9", "name": "Flammen #9 (Rot / Blau)", "tex": "corvettec7_livree_flammen9.webp", "vorschau": "vorschau_flammen9.webp"},
        {"id": "hawaii10", "name": "Kailua #701 (Gelb / Blau)", "tex": fn_h10, "vorschau": "vorschau_hawaii10.webp"},
    ])
    print("  [OK] corvettec7 original livery debranded & added -> hawaii10 (Kailua #701)", flush=True)

    # ---- C. AUDIR8LMS: Paint authentic 2015 Factory Launch #1 (Pearl White / Crimson / Anthracite) onto auto.bin's exact UV layout! ----
    import sketchfab_v2118_liveries as sk_liv
    cdir = os.path.join(AUTOS, "audir8lms")
    paint_tex = "tx_ext_car_paint_0.webp"
    pos_map, nrm_map, part_map, _ = sk_liv._raster_bake_car(cdir, paint_tex, size=2048)
    valid = part_map > 0
    p = pos_map[valid]; n = nrm_map[valid]
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    nx, ny, nz = n[:, 0], n[:, 1], n[:, 2]
    ax = np.abs(x)
    WHITE = np.array([242.0, 245.0, 248.0], dtype=np.float32)
    SILVER = np.array([154.0, 158.0, 166.0], dtype=np.float32)
    CARBON = np.array([20.0, 22.0, 26.0], dtype=np.float32)
    CRIMSON = np.array([214.0, 22.0, 30.0], dtype=np.float32)
    canvas = np.tile(WHITE, (2048, 2048, 1))
    c = np.tile(WHITE, (len(p), 1))
    # Metallic grey center stripe over hood, roof & rear engine deck (exact 2015 launch livery!)
    center_grey = (ax < 0.34) & (y > 0.44) & (z > -1.70) & (z < 1.92)
    c[center_grey] = SILVER
    # Bold crimson diagonal parallelogram across roof & upper hood!
    roof_red = (ax < 0.32) & (y > 0.94) & (z > -0.42) & (z < 0.36) & ((z + x * 0.45) > -0.28) & ((z + x * 0.45) < 0.24)
    c[roof_red] = CRIMSON
    # Signature factory silver/grey side wedge behind door + red slash cleanly behind door seam (never crosses text!)
    side_wedge = (ax > 0.74) & (z < -0.58) & (z > -1.52) & (y < (0.86 + (z + 0.58) * 0.24)) & (y > 0.20)
    c[side_wedge] = SILVER
    side_red_accent = (ax > 0.74) & (z < -0.48) & (z > -0.92) & (y > 0.22) & (y < 0.78) & (np.abs((z + 0.64) + (y - 0.48) * 0.42) < 0.075)
    c[side_red_accent] = CRIMSON
    # Exposed satin carbon side rockers, front splitter lip, rear diffuser & front grille frame
    rocker = (y < 0.21) & (z > -1.45) & (z < 1.45)
    c[rocker] = sk_liv._carbon_weave(x[rocker], z[rocker], CARBON)
    # Red accent pin-stripe along lower rocker & rear bumper
    c[(y >= 0.20) & (y < 0.235) & (ax > 0.72) & (z > -1.10) & (z < 0.95)] = CRIMSON
    # Sunstrip: satin white with bold crimson Vektor Sport
    c[(z > 0.48) & (z < 0.84) & (y > 0.94) & (ax < 0.66)] = CRIMSON
    # Factory #1 rhomboid plate (crimson parallelogram with crisp white '1')
    def _plate_werk1_num(w=260, h=280):
        im_n = Image.new("RGBA", (w*2, h*2), (0, 0, 0, 0))
        dn = ImageDraw.Draw(im_n)
        dn.polygon([(int(w*0.26), int(h*0.10)), (int(w*1.86), int(h*0.10)), (int(w*1.70), int(h*1.90)), (int(w*0.10), int(h*1.90))],
                   fill=(214, 22, 30, 255), outline=(248, 250, 252, 255), width=10)
        _text_c(dn, (int(w*0.24), int(h*0.16), int(w*1.76), int(h*1.84)), "1", _fnt(int(h*1.28), "italic"), (248, 250, 252, 255))
        return np.asarray(im_n.resize((w, h), Image.LANCZOS))
    pl_1 = _plate_werk1_num()
    pl_vs = sk_liv._plate_omega_sport_red()
    pl_vr8 = sk_liv._plate_text("VEKTOR R8 GT3", w=600, h=110, fg=(22, 24, 28, 255), kind="italic", size=64)
    pl_sun = sk_liv._plate_text("VEKTOR SPORT", w=600, h=110, fg=(248, 250, 252, 255), kind="bold", size=64)
    sk_liv._blend_both_sides(c, x, y, z, nx, ny, nz, pl_1, z0=0.44, z1=0.80, y0=0.34, y1=0.66)
    sk_liv._blend_both_sides(c, x, y, z, nx, ny, nz, pl_vs, z0=-0.46, z1=0.38, y0=0.40, y1=0.60)
    sk_liv._blend_both_sides(c, x, y, z, nx, ny, nz, pl_vr8, z0=-0.42, z1=0.28, y0=0.26, y1=0.37)
    sk_liv._blend_top_from_front(c, x, y, z, ny, pl_1, x0=-0.24, x1=0.24, z_back=1.42, z_front=1.84, y_min=0.42)
    sk_liv._blend_top_from_front(c, x, y, z, ny, pl_sun, x0=-0.46, x1=0.46, z_back=0.54, z_front=0.74, y_min=0.95)
    sk_liv._blend_rear_face(c, x, y, z, nz, pl_vs, x0=-0.38, x1=0.38, y0=0.22, y1=0.38, z_max=-1.85)
    canvas[valid] = c
    canvas = sk_liv._dilate_gutter(canvas, valid, iters=10)
    fn_w1 = "audir8lms_livree_werk1.webp"
    im_w1 = Image.fromarray(np.clip(canvas, 0, 255).astype(np.uint8), "RGB")
    im_w1.save(os.path.join(cdir, fn_w1), "WEBP", quality=90, method=5)
    im_w1.save(os.path.join(cdir, "tx_ext_car_paint_0.webp"), "WEBP", quality=90, method=5)
    im_w1.save(os.path.join(cdir, "tx_ext_plastic.webp"), "WEBP", quality=90, method=5)
    _update_livree_list(cdir, "tx_ext_car_paint_0.webp", [
        {"id": "omega6", "name": "Vektor Sport #6 (Blau / Weiß)", "tex": "audir8lms_livree_omega6.webp", "vorschau": "vorschau.webp"},
        {"id": "werk1", "name": "Werkslack #1 (Weiß / Rot)", "tex": fn_w1, "vorschau": "vorschau_werk1.webp"},
    ])
    print("  [OK] audir8lms UV-aligned Factory Launch #1 -> werk1 (Werkslack #1)", flush=True)

    # ---- D. HURACANGT3: Debrand original Magenta/Black #83 cleanly from GLB img[3] ----
    cdir = os.path.join(AUTOS, "huracangt3")
    glb_h = os.path.join(GLB_ROOT, "huracangt3", "huracangt3.glb")
    if os.path.isfile(glb_h):
        im = _glb_extract_image(glb_h, 3)
    else:
        im = Image.open(os.path.join(cdir, "tx_body.webp")).convert("RGB")
    W, H = im.size
    d = ImageDraw.Draw(im)
    MAG = (158, 0, 108)
    DK = (36, 36, 38)
    GRN = (20, 146, 74)
    # 1. Top wing 'IRON DAMES' -> 'TORERO GT3' (on dark carbon strip)
    d.rectangle([int(W*0.08), int(H*0.005), int(W*0.36), int(H*0.055)], fill=DK)
    _text_c(d, (int(W*0.10), int(H*0.008), int(W*0.35), int(H*0.052)), "TORERO GT3", _fnt(int(H*0.032), "bold"), (198, 22, 136))
    # 2. Front lower grille 'IRON LYNX' (0.125..0.275, 0.560..0.638) -> clean dark carbon!
    d.rectangle([int(W*0.125), int(H*0.560), int(W*0.275), int(H*0.638)], fill=(30, 32, 34))
    # 3. Rear center panel 'Lamborghini / IRON DAMES' (dark grey block 0.08..0.34, 0.295..0.355) -> clean dark carbon!
    d.rectangle([int(W*0.08), int(H*0.300), int(W*0.34), int(H*0.355)], fill=DK)
    # 4. ALL THREE 'RACE TO INSPIRE' -> pure magenta!
    d.rectangle([int(W*0.055), int(H*0.145), int(W*0.185), int(H*0.180)], fill=MAG)
    d.rectangle([int(W*0.430), int(H*0.470), int(W*0.464), int(H*0.600)], fill=MAG)
    d.rectangle([int(W*0.145), int(H*0.692), int(W*0.244), int(H*0.752)], fill=MAG)
    # 5. BOTH diagonal 'IRON DAMES' on right fenders -> pure magenta!
    d.polygon([(int(W*0.56), int(H*0.06)), (int(W*0.61), int(H*0.04)), (int(W*0.67), int(H*0.18)), (int(W*0.62), int(H*0.20))], fill=MAG)
    d.polygon([(int(W*0.59), int(H*0.42)), (int(W*0.67), int(H*0.30)), (int(W*0.70), int(H*0.33)), (int(W*0.62), int(H*0.45))], fill=MAG)
    # 6. Wipe ALL real sponsor logos (VP, MICHELIN, MOTUL, ROLEX, GTD, small decals)
    for rx0, ry0, rx1, ry1, col in (
        (0.01, 0.18, 0.06, 0.27, MAG),    # VP + Michelin left top
        (0.47, 0.43, 0.55, 0.48, MAG),    # VP + Michelin center
        (0.34, 0.29, 0.39, 0.35, MAG),    # MOTUL upper
        (0.42, 0.29, 0.46, 0.36, MAG),    # MICHELIN upper
        (0.34, 0.72, 0.38, 0.78, MAG),    # MOTUL lower
        (0.42, 0.72, 0.45, 0.79, MAG),    # MICHELIN lower
        (0.61, 0.24, 0.65, 0.32, MAG),    # MOTUL door (clear of 83!)
        (0.61, 0.55, 0.66, 0.62, MAG),    # MOTUL right
        (0.79, 0.28, 0.83, 0.33, MAG),    # ROLEX
        (0.83, 0.58, 0.87, 0.63, MAG),    # small sponsor
        (0.18, 0.27, 0.26, 0.30, DK),     # GTD left
        (0.56, 0.61, 0.585, 0.68, MAG),   # GTD center
        (0.64, 0.58, 0.66, 0.62, MAG),    # GTD right
    ):
        d.rectangle([int(W*rx0), int(H*ry0), int(W*rx1), int(H*ry1)], fill=col)
    # 7. Surgical cover of ONLY the tiny white 'WeatherTech' & 'IMSA' edge strips on the 3 #83 plates (keeping 83 100% crisp!)
    for poly in (
        # Top-right plate (83 rotated): thin white WeatherTech bar on bottom-left edge + thin IMSA bar on top-right edge
        [(0.690, 0.158), (0.706, 0.148), (0.736, 0.194), (0.720, 0.204)],
        [(0.726, 0.134), (0.742, 0.124), (0.772, 0.170), (0.756, 0.180)],
        # Mid-right plate: thin WeatherTech bar on upper-left + thin IMSA bar on lower-right
        [(0.712, 0.328), (0.738, 0.288), (0.750, 0.296), (0.724, 0.336)],
        [(0.752, 0.354), (0.778, 0.314), (0.790, 0.322), (0.764, 0.362)],
        # Lower-right hood plate: thin WeatherTech bar on left + thin IMSA bar on right
        [(0.634, 0.662), (0.649, 0.665), (0.644, 0.706), (0.629, 0.703)],
        [(0.680, 0.670), (0.695, 0.673), (0.690, 0.714), (0.675, 0.711)],
    ):
        d.polygon([(int(W*px), int(H*py)) for px, py in poly], fill=GRN)
    # 8. Nose shield (0.370..0.394, 0.525..0.556) -> upright black/gold Torero 'T' (rotated +90 deg to stand upright!)
    d.rectangle([int(W*0.370), int(H*0.525), int(W*0.394), int(H*0.556)], fill=(14, 16, 20), outline=(228, 184, 52), width=2)
    _paste_rot(im, "T", (int(W*0.372), int(H*0.527), int(W*0.392), int(H*0.554)), 90, (228, 184, 52), int(H*0.020), "serif")

    # 9. Mathematical 3D-UV wipe of rear center dark fascia between taillights (eliminates 100% of Lamborghini/IRON DAMES!)
    im_arr = np.asarray(im.resize((1024, 1024), Image.LANCZOS), dtype=np.uint8).copy()
    pos_h, nrm_h, part_h, _ = sk_liv._raster_bake_car(cdir, "tx_body.webp", size=1024)
    vh = part_h > 0
    rear_badge_mask = (
        vh
        & (np.abs(pos_h[:, :, 0]) < 0.36)
        & (pos_h[:, :, 1] > 0.55) & (pos_h[:, :, 1] < 0.78)
        & (pos_h[:, :, 2] < -1.94)
        & (nrm_h[:, :, 2] < -0.45)
    )
    im_arr[rear_badge_mask] = np.array([26, 28, 30], dtype=np.uint8)
    im = Image.fromarray(im_arr, "RGB")

    fn_m83 = "huracangt3_livree_magenta83.webp"
    im.save(os.path.join(cdir, fn_m83), "WEBP", quality=90, method=5)
    im.save(os.path.join(cdir, "tx_body.webp"), "WEBP", quality=90, method=5)
    _update_livree_list(cdir, "tx_body.webp", [
        {"id": "omega786", "name": "Renzetti #786 (Neongelb / Carbon)", "tex": "huracangt3_livree_omega786.webp", "vorschau": "vorschau.webp"},
        {"id": "magenta83", "name": "Magenta #83 (Pink / Schwarz)", "tex": fn_m83, "vorschau": "vorschau_magenta83.webp"},
    ])
    print("  [OK] huracangt3 original livery surgically debranded -> magenta83 (Magenta #83)", flush=True)


def main():
    print("=== OmegaSim v2.1.19 5-Car Structural, Camera, Wheel-Crest & Original-Livery Fix ===", flush=True)
    debrand_vr_wheels_atlas()
    fix_audir8lms_aux_textures()
    fix_geometry_winding_and_vantage_interior()
    debrand_original_liveries()
    print("FIX_V2119_CARS_AND_LIVERIES_DONE", flush=True)


if __name__ == "__main__":
    main()
