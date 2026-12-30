#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.1.34 — AAA 2048x2048 Trademark-Free Livery Suite (10 New Liveries across 5 Cars)

Generates 10 high-craft 2048x2048 liveries (100% trademark-free, zero Omega spam) and syncs
the `livree` blocks in BOTH `auto.json` and `auto_perf.json` (where present):

1. vantagegte (Archer V8 GTE) — keep omega28 & werk, ADD:
   - valk36 : Valkenhorst #36 (Pink / Blau / Schwarz)
   - amr95  : GTE Pro #95 (Limette / Rot)
2. ferrari296gt3 (Cavallo 296 GT3) — wrap tx_mat_220.webp as werk54, ADD:
   - af21   : Corse #21 (Rot / Tricolore)
3. v5r (Vulture V5.R) — wrap ls1-vulture-v5r.jpg as werk, ADD:
   - silber2: Laguna #2 (Silber / Schwarz)
   - gelb7  : Le Mans #7 (Gelb / Schwarz)
4. porsche917k (Boxer 917K) — keep fuji05, create porsche917k_felge_schwarz.webp, ADD:
   - salzburg23: Salzburg #23 (Rot / Weiß)
   - gelb43    : Solar #43 (Gelb / Rot)
   - bay22     : Bay #22 (Hellblau / Orange Dach)
   - bay42     : Bay #42 (Hellblau / Orange Streifen)
5. fmcgt4 (FMC GT4) — wrap sc-fmc-gt4.webp as werk, ADD:
   - bay65  : Bay #65 S (Hellblau / Orange)

Usage:
    python tools/liveries_v2134.py
    python tools/liveries_v2134.py vantagegte ferrari296gt3
"""

import json
import math
import os
import sys
import time
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
AUTOS = os.path.join(REPO, "img", "autos")
if HERE not in sys.path:
    sys.path.insert(0, HERE)

from sketchfab_v2118_liveries import (
    _font,
    _text_centered,
    _sample_rgba,
    _blend,
    _blend_both_sides,
    _blend_both_sides_directional,
    _blend_top_from_front,
    _blend_top_from_rear,
    _blend_rear_face,
    _blend_front_face,
    _carbon_weave,
    _raster_bake_car,
    _dilate_gutter,
    _update_auto_livree,
    _plate_text,
)
from porsche917k_livree import (
    _raster_bake_917k,
    _blend_plate,
)


def _save_webp(arr_rgb, path, quality=90, method=5):
    im = Image.fromarray(np.clip(np.round(arr_rgb), 0, 255).astype(np.uint8), "RGB")
    im.save(path, "WEBP", quality=quality, method=method)
    kb = os.path.getsize(path) // 1024
    print(f"  [OK] {os.path.relpath(path, REPO)} ({kb} KB)", flush=True)


def _smoothstep(edge0, edge1, x):
    t = np.clip((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _paint_sheen(base_rgb, hi_rgb, dk_rgb, ny, n_pts, seed=42, flake_std=1.1):
    rng = np.random.default_rng(seed)
    flake = rng.normal(0.0, flake_std, (n_pts, 1)).astype(np.float32)
    crown = np.clip(ny, -0.40, 1.0)[:, None]
    t_hi = np.clip(crown, 0.0, 1.0)
    t_lo = np.clip(-crown * 1.25, 0.0, 1.0)
    c = np.broadcast_to(np.asarray(base_rgb, dtype=np.float32), (n_pts, 3)).copy() + flake
    c = c * (1.0 - t_hi * 0.20) + np.asarray(hi_rgb, dtype=np.float32) * (t_hi * 0.20)
    c = c * (1.0 - t_lo * 0.26) + np.asarray(dk_rgb, dtype=np.float32) * (t_lo * 0.26)
    return c


# ---------------------------------------------------------------------------
# SHARED MOTORSPORT DECAL PLATES (2x Supersampled, 100% Trademark-Free)
# ---------------------------------------------------------------------------

def _plate_us_flag(w=300, h=180):
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (248, 250, 252, 255))
    d = ImageDraw.Draw(im)
    sh = H / 13.0
    for i in range(13):
        col = (196, 28, 38, 255) if i % 2 == 0 else (246, 248, 252, 255)
        d.rectangle([0, int(i * sh), W, int((i + 1) * sh) + 1], fill=col)
    cw, ch = int(W * 0.42), int(sh * 7)
    d.rectangle([0, 0, cw, ch], fill=(22, 46, 118, 255))
    for r in range(5):
        for col_i in range(6):
            sx = int((col_i + 0.5) * cw / 6.0)
            sy = int((r + 0.5) * ch / 5.0)
            rad = max(2, int(3.2 * SS))
            d.ellipse([sx - rad, sy - rad, sx + rad, sy + rad], fill=(248, 250, 252, 255))
    d.rectangle([0, 0, W - 1, H - 1], outline=(24, 28, 34, 255), width=int(3 * SS))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_roundel(num_str, d_px=420, bg=(248, 248, 246, 255), fg=(18, 20, 24, 255),
                   ring=None, num_size=245, kind="narrow", squish_x=1.0):
    SS = 2
    S = d_px * SS
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    pad = int(6 * SS)
    d.ellipse([pad, pad, S - pad, S - pad], fill=bg,
              outline=ring if ring else (0, 0, 0, 0), width=int(8 * SS) if ring else 0)
    # Render number on separate layer so we can optionally adjust horizontal condensed aspect
    txt_im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    td = ImageDraw.Draw(txt_im)
    _text_centered(td, (int(16 * SS), int(12 * SS), S - int(16 * SS), S - int(12 * SS)),
                   num_str, _font(int(num_size * SS), kind), fg)
    if abs(squish_x - 1.0) > 0.02:
        nw = max(1, int(S * squish_x))
        txt_sq = txt_im.resize((nw, S), Image.LANCZOS)
        im.alpha_composite(txt_sq, ((S - nw) // 2, 0))
    else:
        im.alpha_composite(txt_im)
    return np.asarray(im.resize((d_px, d_px), Image.LANCZOS))


def _plate_bay_roundel(d_px=280):
    """Iconic vintage orange/white/navy circular BAY racing emblem (replaces Gulf!)."""
    SS = 2
    S = d_px * SS
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    pad = int(6 * SS)
    # White rim + thin navy ring
    d.ellipse([pad, pad, S - pad, S - pad], fill=(248, 250, 252, 255))
    pad2 = int(14 * SS)
    d.ellipse([pad2, pad2, S - pad2, S - pad2], fill=(238, 102, 34, 255))
    # Lower half white band for crisp 'BAY' text
    d.pieslice([pad2, pad2, S - pad2, S - pad2], start=0, end=180, fill=(248, 250, 252, 255))
    # Slight overlap band in middle so white band sits nicely behind letters
    d.rectangle([pad2, int(S * 0.44), S - pad2, int(S * 0.62)], fill=(248, 250, 252, 255))
    # Re-mask outer circle with crisp navy border
    mask = Image.new("L", (S, S), 0)
    md = ImageDraw.Draw(mask)
    md.ellipse([pad2, pad2, S - pad2, S - pad2], fill=255)
    inner = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    inner.paste(im, (0, 0), mask)
    out = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    od = ImageDraw.Draw(out)
    od.ellipse([pad, pad, S - pad, S - pad], fill=(248, 250, 252, 255), outline=(18, 44, 114, 255), width=int(6 * SS))
    out.alpha_composite(inner)
    od.ellipse([pad2, pad2, S - pad2, S - pad2], outline=(18, 44, 114, 255), width=int(6 * SS))
    _text_centered(od, (int(26 * SS), int(S * 0.34), S - int(26 * SS), int(S * 0.78)),
                   "BAY", _font(int(96 * SS), "bold"), (16, 44, 126, 255))
    return np.asarray(out.resize((d_px, d_px), Image.LANCZOS))


def _plate_velox_yellow(w=260, h=86):
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([4, 4, W - 4, H - 4], fill=(248, 206, 16, 255), outline=(22, 22, 26, 255), width=int(3 * SS))
    _text_centered(d, (8, 4, W - 8, H - 4), "VELOX", _font(int(54 * SS), "italic"), (204, 24, 26, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


# ===========================================================================
# 1. ARCHER V8 GTE (vantagegte) — VALKENHORST #36 & GTE PRO #95
# ===========================================================================

def _plate_valk36_number(w=360, h=380):
    """White GT PRO #36 door/hood plate: blue/red GT PRO header, bold black 36, red KRONOS footer."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([6, 6, W - 6, H - 6], fill=(248, 250, 252, 255), outline=(24, 28, 36, 255), width=int(5 * SS))
    # Blue top header bar
    th = int(76 * SS)
    d.rectangle([10, 10, W - 10, th], fill=(20, 74, 178, 255))
    d.rectangle([10, th - int(12 * SS), W - 10, th], fill=(224, 34, 42, 255))
    _text_centered(d, (16, 10, W - 16, th - int(10 * SS)), "GT PRO", _font(int(42 * SS), "italic"), (248, 250, 252, 255))
    # Huge bold 36
    fh = int(72 * SS)
    _text_centered(d, (14, th + int(6 * SS), W - 14, H - fh - int(4 * SS)), "36",
                   _font(int(196 * SS), "narrow"), (18, 20, 26, 255))
    # Red KRONOS footer
    d.line([(int(28 * SS), H - fh), (W - int(28 * SS), H - fh)], fill=(214, 28, 40, 255), width=int(4 * SS))
    _text_centered(d, (16, H - fh + int(4 * SS), W - 16, H - int(12 * SS)), "KRONOS",
                   _font(int(44 * SS), "italic"), (206, 24, 38, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_valk36_door_sponsors(w=740, h=300):
    """[cube icon] CLEANCUBE + bold condensed VENTURIX / RECYCLING."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # Isometric cube icon on upper-left
    cx, cy, r = int(68 * SS), int(68 * SS), int(44 * SS)
    top = [(cx, cy - r), (cx + int(r * 0.86), cy - r // 2), (cx, cy), (cx - int(r * 0.86), cy - r // 2)]
    left = [(cx - int(r * 0.86), cy - r // 2), (cx, cy), (cx, cy + r), (cx - int(r * 0.86), cy + r // 2)]
    right = [(cx + int(r * 0.86), cy - r // 2), (cx + int(r * 0.86), cy + r // 2), (cx, cy + r), (cx, cy)]
    d.polygon(top, fill=(246, 250, 254, 255))
    d.polygon(left, fill=(186, 214, 244, 255))
    d.polygon(right, fill=(224, 238, 252, 255))
    _text_centered(d, (int(124 * SS), int(18 * SS), W - int(12 * SS), int(118 * SS)),
                   "CLEANCUBE.", _font(int(72 * SS), "bold"), (248, 250, 254, 255))
    # VENTURIX bold italic + RECYCLING below
    _text_centered(d, (int(10 * SS), int(128 * SS), W - int(10 * SS), int(222 * SS)),
                   "VENTURIX", _font(int(88 * SS), "italic"), (248, 250, 254, 255))
    _text_centered(d, (int(60 * SS), int(222 * SS), W - int(60 * SS), int(286 * SS)),
                   "RECYCLING", _font(int(44 * SS), "bold"), (234, 240, 248, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_valk36_stack(w=220, h=300):
    """Vertical rear-quarter white sponsor stack ahead of rear wheel: WMS / SONIC / HILL."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    _text_centered(d, (10, int(14 * SS), W - 10, int(92 * SS)), "WMS", _font(int(56 * SS), "italic"), (248, 250, 252, 255))
    d.rectangle([int(24 * SS), int(102 * SS), W - int(24 * SS), int(110 * SS)], fill=(233, 30, 132, 255))
    _text_centered(d, (10, int(118 * SS), W - 10, int(194 * SS)), "SONIC", _font(int(50 * SS), "bold"), (246, 248, 252, 255))
    d.rectangle([int(34 * SS), int(202 * SS), W - int(34 * SS), int(208 * SS)], fill=(246, 248, 252, 220))
    _text_centered(d, (10, int(214 * SS), W - 10, int(290 * SS)), "HILL", _font(int(54 * SS), "bold"), (248, 250, 252, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_vortex_endplate(w=260, h=180):
    """Black wing endplate graphic: crisp white VORTEX + warm orange curved smile arc."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (16, 18, 22, 255))
    d = ImageDraw.Draw(im)
    _text_centered(d, (12, int(18 * SS), W - 12, int(112 * SS)), "VORTEX", _font(int(56 * SS), "bold"), (248, 250, 252, 255))
    d.arc([int(38 * SS), int(74 * SS), W - int(38 * SS), int(156 * SS)], start=18, end=162,
          fill=(248, 152, 24, 255), width=int(11 * SS))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_amr95_door_number(w=360, h=420):
    """Emerald green #95 square with yellow/red VELOX strip on top."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # Top yellow VELOX strip (replaces DHL)
    vh = int(86 * SS)
    d.rectangle([int(10 * SS), int(8 * SS), W - int(10 * SS), vh], fill=(248, 206, 18, 255))
    _text_centered(d, (int(16 * SS), int(8 * SS), W - int(16 * SS), vh), "VELOX",
                   _font(int(54 * SS), "italic"), (206, 22, 28, 255))
    # Emerald green #95 square
    d.rectangle([int(10 * SS), vh + int(8 * SS), W - int(10 * SS), H - int(10 * SS)], fill=(12, 114, 68, 255))
    _text_centered(d, (int(12 * SS), vh + int(16 * SS), W - int(12 * SS), H - int(16 * SS)), "95",
                   _font(int(218 * SS), "narrow"), (246, 250, 248, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_pro_badge(w=210, h=170):
    """White box with emerald green border & bold green PRO."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([int(6 * SS), int(6 * SS), W - int(6 * SS), H - int(6 * SS)],
                fill=(248, 250, 248, 255), outline=(12, 114, 68, 255), width=int(10 * SS))
    _text_centered(d, (int(14 * SS), int(12 * SS), W - int(14 * SS), H - int(12 * SS)), "PRO",
                   _font(int(88 * SS), "narrow"), (12, 114, 68, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_chrono_shield(w=240, h=220):
    """Dark motorsport shield with crisp white border & CHRONO (replaces TAG Heuer)."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    poly = [(int(16 * SS), int(16 * SS)), (W - int(16 * SS), int(16 * SS)),
            (W - int(16 * SS), int(134 * SS)), (W // 2, H - int(14 * SS)),
            (int(16 * SS), int(134 * SS))]
    d.polygon(poly, fill=(22, 26, 32, 255))
    d.line(poly + [poly[0]], fill=(246, 248, 250, 255), width=int(8 * SS))
    _text_centered(d, (int(22 * SS), int(34 * SS), W - int(22 * SS), int(142 * SS)), "CHRONO",
                   _font(int(44 * SS), "bold"), (248, 250, 252, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_grippro_tab(w=280, h=84):
    """Yellow/charcoal GRIPPRO tire sponsor tab (replaces Michelin)."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([int(4 * SS), int(4 * SS), W - int(4 * SS), H - int(4 * SS)],
                fill=(228, 242, 42, 255), outline=(24, 30, 34, 255), width=int(4 * SS))
    _text_centered(d, (int(12 * SS), int(6 * SS), W - int(12 * SS), H - int(6 * SS)), "GRIPPRO",
                   _font(int(48 * SS), "italic"), (20, 26, 34, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_red_tow_arrow(w=100, h=140):
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    cx = W // 2
    d.rectangle([cx - int(12 * SS), int(12 * SS), cx + int(12 * SS), int(86 * SS)], fill=(225, 28, 26, 255))
    d.polygon([(cx - int(32 * SS), int(80 * SS)), (cx + int(32 * SS), int(80 * SS)), (cx, H - int(12 * SS))],
              fill=(225, 28, 26, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def build_vantagegte():
    print("\n[1/5] Building vantagegte (valk36 + amr95)...", flush=True)
    cdir = os.path.join(AUTOS, "vantagegte")
    paint_tex = "tx_gteastonmartin_vantagegte_2020painta_mat.webp"
    pos_map, nrm_map, part_map, _ = _raster_bake_car(cdir, paint_tex, size=2048)
    valid = part_map > 0
    p = pos_map[valid]
    n = nrm_map[valid]
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    nx, ny, nz = n[:, 0], n[:, 1], n[:, 2]
    ax = np.abs(x)

    # ------------------------------------------------------------------
    # LIVERY A: VALKENHORST #36 (PINK / BLAU / SCHWARZ)
    # ------------------------------------------------------------------
    PINK = np.array([233.0, 30.0, 132.0], dtype=np.float32)
    PINK_HI = np.array([250.0, 62.0, 158.0], dtype=np.float32)
    PINK_DK = np.array([172.0, 14.0, 92.0], dtype=np.float32)
    BLUE = np.array([21.0, 101.0, 216.0], dtype=np.float32)
    BLUE_HI = np.array([48.0, 138.0, 246.0], dtype=np.float32)
    BLUE_DK = np.array([12.0, 60.0, 156.0], dtype=np.float32)
    BLACK = np.array([15.0, 17.0, 22.0], dtype=np.float32)
    WHITE = np.array([246.0, 248.0, 252.0], dtype=np.float32)

    c_pink = _paint_sheen(PINK, PINK_HI, PINK_DK, ny, len(x), seed=361)
    c_blue = _paint_sheen(BLUE, BLUE_HI, BLUE_DK, ny, len(x), seed=362)
    c_blk = _carbon_weave(x, z, base=(16.0, 18.0, 23.0), amp=2.2)

    # Smooth signature color flow (exact ref photos 0-2):
    # - Nose & front fenders (z > 0.72) -> Hot Magenta Pink
    # - Hood center, A-pillars & upper-mid door diagonal wave -> Electric Royal Blue
    # - Behind door -> Deep Gloss Carbon Black (silky airbrushed gradient, ZERO hard edge!)
    c = c_blk.copy()

    # Pink front body + lower door magenta wave
    t_front_pink = _smoothstep(0.18, 0.80, z + (0.65 - y) * 0.45)[:, None]
    c = c * (1.0 - t_front_pink) + c_pink * t_front_pink

    # Electric Royal Blue silky diagonal sweep across mid-door -> A-pillar -> hood center
    # Smooth diagonal coordinate so upper door & roof rail fade seamlessly from blue -> gloss black!
    door_blue_w = (
        np.exp(-((z - (0.22 + (y - 0.52) * 0.65)) / 0.36) ** 2)
        * _smoothstep(0.24, 0.44, y)
        * _smoothstep(-0.36, 0.14, z + (y - 0.60) * 0.35)
    )
    # Hood center royal blue + silky A-pillar/roof-leading gradient (zero hard boolean cutoff!)
    hood_blue = _smoothstep(0.52, 0.36, ax) * _smoothstep(0.32, 0.62, z) * _smoothstep(1.94, 1.72, z) * _smoothstep(0.20, 0.42, ny)
    apillar_blue = _smoothstep(0.72, 0.84, y) * _smoothstep(-0.34, 0.18, z) * _smoothstep(0.86, 0.56, z) * _smoothstep(0.36, 0.50, ax)
    roof_blue = _smoothstep(0.98, 1.06, y) * _smoothstep(-0.32, 0.14, z) * _smoothstep(0.56, 0.32, z)
    blue_w = np.clip(door_blue_w * 0.94 + np.maximum.reduce([hood_blue, apillar_blue, roof_blue]) * 0.95, 0.0, 1.0)[:, None]
    c = c * (1.0 - blue_w) + c_blue * blue_w

    # Keep nose very front & front fenders hot magenta pink (overrides blue on outer fenders)
    nose_pink = (z > 1.15) & ((ax > 0.44) | (z > 1.84) | (y < 0.52))
    c[nose_pink] = c_pink[nose_pink]

    # Sharp white diagonal speed-slashes / chevrons on pink front bumper & around headlights!
    # 1) White lower nose intake outer bracket
    nose_w_lip = (z > 1.94) & (y > 0.14) & (y < 0.42) & (ax > 0.44) & (ax < 0.68) & (np.abs(ax - 0.56) < 0.032)
    # 2) Sharp white forward-sweeping slash over headlight & front fender crest
    hl_slash = (z > 1.38) & (z < 2.02) & (ax > 0.58) & (np.abs(y - (0.36 + (1.92 - z) * 0.42)) < 0.038)
    # 3) Second lower white chevron ahead of front wheel arch
    fw_slash = (z > 1.62) & (z < 2.08) & (ax > 0.72) & (np.abs(y - (0.28 + (1.95 - z) * 0.22)) < 0.025)
    c[nose_w_lip | hl_slash | fw_slash] = WHITE

    # Side mirrors: Hot Magenta Pink caps!
    mir_m = (ax > 0.90) & (y > 0.74) & (z > 0.06) & (z < 0.56)
    c[mir_m] = c_pink[mir_m]

    # Lower carbon side skirts, front splitter, rear diffuser & rear wing!
    rocker = (y < 0.23) & (z > -1.45) & (z < 1.45)
    splitter = (y < 0.15) & (z > 1.75)
    diffuser = (y < 0.30) & (z < -1.90)
    wing = (z < -1.80) & (y > 0.94)
    c[rocker | splitter | diffuser] = _carbon_weave(x[rocker | splitter | diffuser], z[rocker | splitter | diffuser], BLACK, amp=2.5)
    c[wing] = _carbon_weave(x[wing], z[wing], BLACK, amp=3.0)
    # Red/Magenta accent stripe along rear wing top trailing edge (matches photo 0/1!)
    wing_pink = (z < -2.14) & (y > 1.07) & (ny > 0.35) & (ax < 0.80)
    c[wing_pink] = c_pink[wing_pink]

    # Signature rear-quarter accents on gloss carbon black:
    # 1) Sweeping White C-pillar boomerang arc from roof rail down around rear fender!
    #    Curves from (z=-0.55, y=1.08) -> (z=-1.30, y=0.92) -> (z=-1.72, y=0.78)
    y_boom = 1.08 - np.clip((-0.52 - z) / 1.15, 0.0, 1.0) ** 1.35 * 0.34
    boom_arc = (z < -0.50) & (z > -1.78) & (ax > 0.52) & (np.abs(y - y_boom) < 0.042)
    c[boom_arc] = WHITE
    # 2) Hot Pink quarter-window rear corner wedge (exact photo 1 & 2!)
    qw_pink = (z < -0.78) & (z > -1.28) & (y > 0.82) & (y < 0.98) & (ax > 0.62) & (y < y_boom - 0.03)
    c[qw_pink] = c_pink[qw_pink]
    # 3) Hot Pink rear wheel-arch pinstripe & rear trunk lip accent!
    d_rw = np.hypot(z + 1.398, y - 0.36)
    rw_pink = (z < -0.95) & (z > -1.86) & (y > 0.34) & (ax > 0.78) & (d_rw > 0.39) & (d_rw < 0.445)
    trunk_pink = (z < -1.78) & (z > -2.26) & (y > 0.74) & (y < 0.83)
    c[rw_pink | trunk_pink] = c_pink[rw_pink | trunk_pink]
    # 4) Crisp white bottom wedge strictly below stack ahead of rear wheel + rear bumper white corner accent
    rw_wedge = (z < -0.84) & (z > -1.04) & (y > 0.14) & (y < 0.26) & (ax > 0.84) & ((y - 0.14) < (-0.84 - z) * 0.65)
    rb_w = (z < -1.96) & (y > 0.40) & (y < 0.60) & (ax > 0.76) & (np.abs(y - (0.48 + (-1.96 - z) * 0.25)) < 0.028)
    c[rw_wedge | rb_w] = WHITE

    # Decals (100% trademark-free!)
    pl_36 = _plate_valk36_number()
    pl_door_sp = _plate_valk36_door_sponsors()
    pl_stack = _plate_valk36_stack()
    pl_rocker = _plate_text("VALKENHORST MOTORSPORT", w=920, h=90, fg=(246, 248, 252, 255), kind="italic", size=46)
    pl_wing_txt = _plate_text("VALKENHORST MOTORSPORT", w=920, h=110, fg=(248, 250, 252, 255), kind="italic", size=60)
    pl_wms = _plate_text("WMS", w=200, h=90, fg=(248, 250, 252, 255), kind="italic", size=56)
    pl_lantix = _plate_text("LANTIX", w=340, h=100, fg=(244, 248, 252, 255), kind="italic", size=62)
    pl_velox = _plate_velox_yellow()
    pl_gtc = _plate_text("GTC", w=240, h=96, fg=(20, 24, 32, 255), bg=(248, 250, 252, 255), kind="italic", size=60)
    pl_bvf = _plate_text("BVF", w=200, h=110, fg=(248, 250, 252, 255), kind="serif", size=72)
    pl_vortex = _plate_vortex_endplate()

    # Side doors & flanks
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_36, z0=0.04, z1=0.56, y0=0.31, y1=0.73)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_door_sp, z0=-0.76, z1=0.02, y0=0.34, y1=0.69)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_rocker, z0=-0.76, z1=0.66, y0=0.145, y1=0.205)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_stack, z0=-1.02, z1=-0.78, y0=0.30, y1=0.60)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_lantix, z0=-1.68, z1=-1.24, y0=0.74, y1=0.86)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_velox, z0=1.78, z1=2.08, y0=0.27, y1=0.38, nx_min=0.25)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_wms, z0=0.15, z1=0.29, y0=0.82, y1=0.89, nx_min=0.55)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_vortex, z0=-2.32, z1=-2.02, y0=1.02, y1=1.18, nx_min=0.30)

    # Hood & roof
    _blend_top_from_front(c, x, y, z, ny, pl_36, x0=-0.30, x1=0.30, z_back=0.86, z_front=1.42, y_min=0.56)
    _blend_top_from_front(c, x, y, z, ny, pl_rocker, x0=-0.52, x1=0.52, z_back=-0.42, z_front=0.06, y_min=1.02)
    # Rear wing top & rear vertical edge
    _blend_top_from_rear(c, x, y, z, ny, pl_wing_txt, x0=-0.72, x1=0.72, z_back=-2.30, z_front=-2.04, y_min=1.04)
    _blend_rear_face(c, x, y, z, nz, pl_wing_txt, x0=-0.70, x1=0.70, y0=1.07, y1=1.16, z_max=-2.18, nz_max=-0.30)
    # Rear bumper: yellow VELOX center + white GTC right + white BVF left
    _blend_rear_face(c, x, y, z, nz, pl_velox, x0=-0.26, x1=0.26, y0=0.40, y1=0.55, z_max=-1.95)
    _blend_rear_face(c, x, y, z, nz, pl_gtc, x0=-0.62, x1=-0.28, y0=0.40, y1=0.54, z_max=-1.95)
    _blend_rear_face(c, x, y, z, nz, pl_bvf, x0=0.30, x1=0.62, y0=0.40, y1=0.55, z_max=-1.95)

    canvas = np.tile(BLACK, (2048, 2048, 1))
    canvas[valid] = c
    canvas = _dilate_gutter(canvas, valid, iters=10)
    fn_valk36 = "vantagegte_livree_valk36.webp"
    _save_webp(canvas, os.path.join(cdir, fn_valk36))

    # ------------------------------------------------------------------
    # LIVERY B: GTE PRO #95 (LIMETTE / ROT)
    # ------------------------------------------------------------------
    LIME = np.array([215.0, 234.0, 32.0], dtype=np.float32)
    LIME_HI = np.array([232.0, 248.0, 62.0], dtype=np.float32)
    LIME_DK = np.array([166.0, 186.0, 18.0], dtype=np.float32)
    TEAL = np.array([13.0, 74.0, 88.0], dtype=np.float32)
    RED = np.array([225.0, 29.0, 26.0], dtype=np.float32)
    RED_HI = np.array([244.0, 48.0, 42.0], dtype=np.float32)
    RED_DK = np.array([168.0, 16.0, 16.0], dtype=np.float32)

    c95 = _paint_sheen(LIME, LIME_HI, LIME_DK, ny, len(x), seed=951)
    c_red = _paint_sheen(RED, RED_HI, RED_DK, ny, len(x), seed=952)

    # Deep Petrol Teal center stripe over hood, roof, and rear deck (exact photos 3-5!)
    teal_stripe = (ax < 0.095) & (ny > 0.25) & (z > -2.18) & (z < 1.98) & (y > 0.45)
    c95[teal_stripe] = TEAL
    # Lower dark petrol-black rising slash on bottom of doors & side skirts (exact photo 5!)
    door_slash = (ax > 0.78) & (z > -1.06) & (z < 0.96) & (y < 0.26 + np.clip((-0.15 - z) * 0.14, 0.0, 0.18))
    c95[door_slash] = _carbon_weave(x[door_slash], z[door_slash], base=(18.0, 24.0, 26.0), amp=2.2)
    # Sleek angled dark fender vent pocket behind front wheel arch (for CHRONO shield, exact photo 5!)
    fender_pocket = (
        (ax > 0.80)
        & (y > 0.39)
        & (y < 0.63)
        & (z > 0.65 + (y - 0.50) * 0.25)
        & (z < 0.96 + (y - 0.50) * 0.32)
    )
    c95[fender_pocket] = _carbon_weave(x[fender_pocket], z[fender_pocket], base=(22.0, 28.0, 32.0), amp=2.0)

    # Carbon splitter, rocker, diffuser body & rear wing plane
    c95[splitter | rocker] = _carbon_weave(x[splitter | rocker], z[splitter | rocker], base=(18.0, 21.0, 24.0), amp=2.4)
    c95[wing] = _carbon_weave(x[wing], z[wing], base=(18.0, 20.0, 24.0), amp=3.0)

    # BRIGHT RACING RED accents (exact photos 3-5!):
    # 1) Mirror caps (top & back red, lower stalk dark)
    mir_red = (ax > 0.92) & (y > 0.79) & (z > 0.08) & (z < 0.54)
    c95[mir_red] = c_red[mir_red]
    # 2) Front grille uprights / mouth inner vertical sides
    grille_red = (z > 2.04) & (y > 0.14) & (y < 0.44) & (ax > 0.40) & (ax < 0.60)
    c95[grille_red] = c_red[grille_red]
    # 3) Hood vent borders (twin diagonal red borders framing the hood vents!)
    hv_red = (z > 0.76) & (z < 1.46) & (ny > 0.35) & (y > 0.66) & (ax > 0.24) & (ax < 0.62) & (np.abs(ax - (0.43 + (1.1 - z) * 0.16)) < 0.055)
    c95[hv_red] = c_red[hv_red]
    # 4) Rear diffuser horizontal top lip & outer wing endplate trim!
    diff_red = (z < -2.28) & (y > 0.08) & (y < 0.30) & (ax < 0.74)
    ep_red = (z < -1.90) & (y > 0.96) & (ax > 0.78)
    c95[diff_red | ep_red] = c_red[diff_red | ep_red]

    # Decals for #95 (100% trademark-free!)
    pl_95 = _plate_amr95_door_number()
    pl_pro = _plate_pro_badge()
    pl_torque = _plate_text("TORQUE", w=540, h=130, fg=(22, 28, 30, 255), kind="bold", size=96)
    pl_nova = _plate_text("nova", w=340, h=140, fg=(22, 32, 38, 255), kind="bold", size=104)
    pl_spire = _plate_text("SPIRE", w=260, h=86, fg=(28, 38, 42, 255), kind="bold", size=52)
    pl_chrono = _plate_chrono_shield()
    pl_vitalis = _plate_text("Vitalis", w=280, h=96, fg=(22, 32, 36, 255), kind="serif", size=62)
    pl_grip = _plate_grippro_tab()
    pl_grand = _plate_text("GRAND PALACE", w=420, h=96, fg=(16, 36, 30, 255), kind="serif", size=48)
    pl_archer = _plate_text("ARCHER MOTORSPORT", w=920, h=120, fg=(246, 248, 248, 255), kind="serif", size=62)
    pl_ham_r = _plate_text("HAMILTON", w=260, h=110, fg=(248, 250, 252, 255), bg=(225, 29, 26, 255), kind="serif", size=44)
    pl_ham_d = _plate_text("HAMILTON", w=260, h=86, fg=(24, 30, 34, 255), kind="serif", size=44)
    pl_fever = _plate_text("#FEVER", w=220, h=76, fg=(22, 28, 32, 255), kind="bold", size=46)
    pl_tow = _plate_red_tow_arrow()

    # Doors & flanks (symmetric L & R!)
    _blend_both_sides(c95, x, y, z, nx, ny, nz, pl_95, z0=-0.46, z1=-0.02, y0=0.28, y1=0.68)
    _blend_both_sides(c95, x, y, z, nx, ny, nz, pl_pro, z0=0.00, z1=0.26, y0=0.28, y1=0.47)
    _blend_both_sides(c95, x, y, z, nx, ny, nz, pl_torque, z0=-0.54, z1=0.14, y0=0.67, y1=0.80)
    _blend_both_sides(c95, x, y, z, nx, ny, nz, pl_nova, z0=-0.94, z1=-0.56, y0=0.52, y1=0.69)
    _blend_both_sides(c95, x, y, z, nx, ny, nz, pl_spire, z0=-0.95, z1=-0.62, y0=0.38, y1=0.48)
    _blend_both_sides(c95, x, y, z, nx, ny, nz, pl_grand, z0=-1.46, z1=-0.94, y0=0.74, y1=0.85)
    _blend_both_sides(c95, x, y, z, nx, ny, nz, pl_chrono, z0=0.70, z1=0.95, y0=0.41, y1=0.61)
    _blend_both_sides(c95, x, y, z, nx, ny, nz, pl_fever, z0=0.32, z1=0.60, y0=0.54, y1=0.64)
    _blend_both_sides(c95, x, y, z, nx, ny, nz, pl_grip, z0=1.74, z1=2.08, y0=0.17, y1=0.26, nx_min=0.25)
    _blend_both_sides(c95, x, y, z, nx, ny, nz, pl_ham_d, z0=1.80, z1=2.12, y0=0.28, y1=0.38, nx_min=0.25)
    # Behind rear wheel on flat quarter panel
    _blend_both_sides(c95, x, y, z, nx, ny, nz, pl_torque, z0=-2.06, z1=-1.72, y0=0.47, y1=0.57)
    _blend_both_sides(c95, x, y, z, nx, ny, nz, pl_vitalis, z0=-2.05, z1=-1.73, y0=0.36, y1=0.45)
    _blend_both_sides(c95, x, y, z, nx, ny, nz, pl_grip, z0=-2.04, z1=-1.74, y0=0.26, y1=0.34)
    # Wing endplate & wing main plane
    _blend_both_sides(c95, x, y, z, nx, ny, nz, pl_ham_r, z0=-2.32, z1=-2.02, y0=1.02, y1=1.18, nx_min=0.30)
    _blend_top_from_rear(c95, x, y, z, ny, pl_archer, x0=-0.76, x1=0.76, z_back=-2.30, z_front=-2.04, y_min=1.04)
    _blend_rear_face(c95, x, y, z, nz, pl_archer, x0=-0.74, x1=0.74, y0=1.07, y1=1.16, z_max=-2.18, nz_max=-0.30)

    # Hood & roof
    _blend_top_from_front(c95, x, y, z, ny, pl_torque, x0=-0.42, x1=0.42, z_back=1.52, z_front=1.88, y_min=0.42)
    _blend_top_from_front(c95, x, y, z, ny, pl_chrono, x0=-0.28, x1=0.28, z_back=1.02, z_front=1.46, y_min=0.55)
    _blend_top_from_front(c95, x, y, z, ny, pl_95, x0=-0.24, x1=0.24, z_back=0.66, z_front=1.00, y_min=0.62)

    # Rear bumper (exact photo 3!)
    _blend_rear_face(c95, x, y, z, nz, pl_torque, x0=-0.34, x1=0.34, y0=0.48, y1=0.62, z_max=-1.95)
    _blend_rear_face(c95, x, y, z, nz, pl_spire, x0=-0.18, x1=0.18, y0=0.38, y1=0.46, z_max=-1.95)
    _blend_rear_face(c95, x, y, z, nz, pl_pro, x0=-0.62, x1=-0.36, y0=0.44, y1=0.59, z_max=-1.95)
    _blend_rear_face(c95, x, y, z, nz, pl_tow, x0=0.24, x1=0.36, y0=0.32, y1=0.46, z_max=-1.95)
    _blend_rear_face(c95, x, y, z, nz, pl_vitalis, x0=0.66, x1=0.96, y0=0.42, y1=0.52, z_max=-1.92)
    _blend_rear_face(c95, x, y, z, nz, pl_vitalis, x0=-0.96, x1=-0.66, y0=0.42, y1=0.52, z_max=-1.92)

    canvas95 = np.tile(LIME, (2048, 2048, 1))
    canvas95[valid] = c95
    canvas95 = _dilate_gutter(canvas95, valid, iters=10)
    fn_amr95 = "vantagegte_livree_amr95.webp"
    _save_webp(canvas95, os.path.join(cdir, fn_amr95))

    _update_auto_livree(cdir, paint_tex, [
        {"id": "omega28", "name": "Duramex #28 (Mint / Weiß)", "tex": "vantagegte_livree_omega28.webp", "vorschau": "vorschau.webp"},
        {"id": "werk", "name": "Werkslack (Smaragdgrün)", "tex": "vantagegte_livree_werk.webp", "vorschau": "vorschau_werk.webp"},
        {"id": "valk36", "name": "Valkenhorst #36 (Pink / Blau / Schwarz)", "tex": fn_valk36, "vorschau": "vorschau_valk36.webp"},
        {"id": "amr95", "name": "GTE Pro #95 (Limette / Rot)", "tex": fn_amr95, "vorschau": "vorschau_amr95.webp"},
    ])


# ===========================================================================
# 2. CAVALLO 296 GT3 (ferrari296gt3) — CORSE #21 (ROT / TRICOLORE)
# ===========================================================================

def _plate_af21_number(w=320, h=380):
    """Green/White #21 endurance plate: crisp white frame + emerald green #21 + red/black GT3 PRO footer."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([int(6 * SS), int(6 * SS), W - int(6 * SS), H - int(6 * SS)],
                fill=(248, 250, 252, 255), outline=(22, 26, 30, 255), width=int(5 * SS))
    # Rich Italian Emerald Green main number box
    d.rectangle([int(14 * SS), int(38 * SS), W - int(14 * SS), int(276 * SS)], fill=(8, 134, 54, 255))
    _text_centered(d, (int(16 * SS), int(40 * SS), W - int(16 * SS), int(272 * SS)), "21",
                   _font(int(190 * SS), "narrow"), (248, 250, 252, 255))
    # Crisp red bar + GT3 PRO at bottom
    d.rectangle([int(24 * SS), int(302 * SS), W - int(24 * SS), int(316 * SS)], fill=(212, 23, 30, 255))
    _text_centered(d, (int(20 * SS), int(320 * SS), W - int(20 * SS), H - int(12 * SS)), "GT3 PRO",
                   _font(int(36 * SS), "bold"), (20, 24, 30, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _build_af21_nr_overlay(cdir):
    """Dedicated replacement for Object_42 (tx_mat_73.webp): replaces the baked-in #54 mesh overlay with emerald green #21!
    Left half (u in [0..0.5]) = hood #21, Right half (u in [0.5..1.0]) = both doors #21 (upright on both sides!)."""
    SS = 2
    W, H = 512 * SS, 256 * SS
    im = Image.new("RGB", (W, H), (8, 134, 54))
    d = ImageDraw.Draw(im)
    f = _font(int(196 * SS), "narrow")
    # Left half: hood #21, Right half: doors #21 — crisp white border inset + bold white 21 on rich emerald green!
    for x0, x1 in ((0, W // 2), (W // 2, W)):
        d.rectangle([x0 + int(6 * SS), int(6 * SS), x1 - int(6 * SS), H - int(6 * SS)],
                    fill=(8, 134, 54), outline=(248, 250, 252), width=int(6 * SS))
        _text_centered(d, (x0 + int(12 * SS), int(12 * SS), x1 - int(12 * SS), H - int(12 * SS)),
                       "21", f, (248, 250, 252))
    out_fn = "ferrari296gt3_nr21.webp"
    im.resize((512, 256), Image.LANCZOS).save(os.path.join(cdir, out_fn), "WEBP", quality=92, method=6)
    print(f"  [OK] img\\autos\\ferrari296gt3\\{out_fn} ({os.path.getsize(os.path.join(cdir, out_fn)) // 1024} KB)", flush=True)
    return out_fn


def _plate_green_m_badge(d_px=180):
    SS = 2
    S = d_px * SS
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.ellipse([int(8 * SS), int(8 * SS), S - int(8 * SS), S - int(8 * SS)],
              fill=(14, 163, 74, 255), outline=(248, 250, 252, 255), width=int(10 * SS))
    _text_centered(d, (int(18 * SS), int(14 * SS), S - int(18 * SS), S - int(14 * SS)), "M",
                   _font(int(106 * SS), "italic"), (248, 250, 252, 255))
    return np.asarray(im.resize((d_px, d_px), Image.LANCZOS))


def _plate_dark_16(w=150, h=150):
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([int(6 * SS), int(6 * SS), W - int(6 * SS), H - int(6 * SS)],
                fill=(22, 26, 30, 255), outline=(244, 248, 246, 255), width=int(4 * SS))
    _text_centered(d, (int(8 * SS), int(8 * SS), W - int(8 * SS), H - int(8 * SS)), "16",
                   _font(int(88 * SS), "narrow"), (76, 212, 128, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_af21_sunstrip(w=780, h=150):
    """White windshield sunstrip with Emerald Green outer tips & bold dark CAVALLINO (replaces Ferrari!)."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (248, 250, 252, 255))
    d = ImageDraw.Draw(im)
    tip = int(148 * SS)
    d.rectangle([0, 0, tip, H], fill=(14, 163, 74, 255))
    d.rectangle([W - tip, 0, W, H], fill=(14, 163, 74, 255))
    # Subtle red hairline accents inside green tips
    d.rectangle([tip, 0, tip + int(12 * SS), H], fill=(212, 23, 30, 255))
    d.rectangle([W - tip - int(12 * SS), 0, W - tip, H], fill=(212, 23, 30, 255))
    _text_centered(d, (tip + int(16 * SS), int(12 * SS), W - tip - int(16 * SS), H - int(12 * SS)),
                   "CAVALLINO", _font(int(76 * SS), "serif"), (18, 22, 28, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_af21_wing_top(w=920, h=220):
    """Carbon rear wing graphic: CORSE DEALER · MONZA in crisp white."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    _text_centered(d, (int(24 * SS), int(18 * SS), W - int(24 * SS), int(116 * SS)),
                   "CORSE DEALER", _font(int(74 * SS), "bold"), (248, 250, 252, 255))
    _text_centered(d, (int(24 * SS), int(120 * SS), W - int(24 * SS), int(198 * SS)),
                   "MONZA · ITALIA", _font(int(52 * SS), "italic"), (224, 232, 238, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def build_ferrari296gt3():
    print("\n[2/5] Building ferrari296gt3 (af21)...", flush=True)
    cdir = os.path.join(AUTOS, "ferrari296gt3")
    paint_tex = "tx_mat_220.webp"
    pos_map, nrm_map, part_map, name_to_id = _raster_bake_car(cdir, paint_tex, size=2048)
    valid = part_map > 0
    pid_wing = name_to_id.get("Object_78", -1)
    pid_body = name_to_id.get("Object_80", -1)

    p = pos_map[valid]
    n = nrm_map[valid]
    pm = part_map[valid]
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    nx, ny, nz = n[:, 0], n[:, 1], n[:, 2]
    ax = np.abs(x)

    ROSSO = np.array([212.0, 23.0, 30.0], dtype=np.float32)
    ROSSO_HI = np.array([236.0, 44.0, 48.0], dtype=np.float32)
    ROSSO_DK = np.array([154.0, 12.0, 18.0], dtype=np.float32)
    GREEN = np.array([8.0, 134.0, 54.0], dtype=np.float32)
    GREEN_HI = np.array([22.0, 164.0, 74.0], dtype=np.float32)
    GREEN_DK = np.array([4.0, 88.0, 34.0], dtype=np.float32)
    WHITE = np.array([246.0, 248.0, 250.0], dtype=np.float32)
    CARBON = np.array([14.0, 16.0, 20.0], dtype=np.float32)
    SILVER = np.array([178.0, 184.0, 192.0], dtype=np.float32)

    c = _paint_sheen(ROSSO, ROSSO_HI, ROSSO_DK, ny, len(x), seed=211)
    c_grn = _paint_sheen(GREEN, GREEN_HI, GREEN_DK, ny, len(x), seed=212)

    is_wing_part = (pm == pid_wing)
    is_body_part = (pm == pid_body)

    # 1) Italian Tricolore center stripe over hood vents & full roof (wide white center + emerald green flanks + thin white outer pinstripe!)
    hood_roof_top = is_body_part & (ny > 0.28) & (
        ((z > 0.62) & (z < 1.88) & (y > 0.45)) |
        ((z > -0.68) & (z < 0.44) & (y > 0.90))
    )
    # Taper gently from roof (wider ~0.34) to hood vents (~0.28)
    w_ctr = np.where(z < 0.50, 0.24, 0.21)
    w_grn = w_ctr + 0.065
    w_pin = w_grn + 0.022
    c[hood_roof_top & (ax < w_ctr)] = WHITE
    c[hood_roof_top & (ax >= w_ctr) & (ax < w_grn)] = c_grn[hood_roof_top & (ax >= w_ctr) & (ax < w_grn)]
    c[hood_roof_top & (ax >= w_grn) & (ax < w_pin)] = WHITE

    # Thin nose badge tricolore bar on front bumper tip
    nose_tri = is_body_part & (z > 1.98) & (y > 0.22) & (y < 0.36) & (ax < 0.16)
    c[nose_tri & (ax < 0.055)] = WHITE
    c[nose_tri & (x >= 0.055) & (x < 0.12)] = c_grn[nose_tri & (x >= 0.055) & (x < 0.12)]

    # 2) Windshield sunstrip (exact measured Object_80 sunstrip zone: y in [0.95..1.06], z in [0.22..0.58], |x| < 0.62)
    sun_m = is_body_part & (y > 0.94) & (z > 0.22) & (z < 0.58) & (ax < 0.64)
    c[sun_m] = WHITE
    pl_sun = _plate_af21_sunstrip()
    _blend_top_from_front(c, x, y, z, ny, pl_sun, x0=-0.59, x1=0.59, z_back=0.23, z_front=0.56, y_min=0.94, ny_min=0.10)

    # 3) Emerald Green mirror caps!
    mir_m = is_body_part & (ax > 0.88) & (y > 0.68) & (z > 0.40) & (z < 0.66)
    c[mir_m] = c_grn[mir_m]

    # 4) Sweeping lower door/sill White + Green tricolore ribbon over Carbon Black rocker (exact photo 6 & 7!)
    #    Rises gently behind the door under #21, and tapers cleanly forward into the black rocker!
    rocker_y = 0.195 + np.clip((-0.25 - z) * 0.18, 0.0, 0.15)
    rocker_m = is_body_part & (ax > 0.72) & (z > -1.06) & (z < 0.82) & (y < rocker_y)
    c[rocker_m] = _carbon_weave(x[rocker_m], z[rocker_m], CARBON, amp=2.6)
    # Taper ribbon thickness smoothly down to zero as z approaches +0.18 so there is ZERO blunt vertical cut!
    rib_taper = np.clip((0.18 - z) / 0.52, 0.0, 1.0)
    sill_z = is_body_part & (ax > 0.76) & (z > -1.06) & (z < 0.18)
    y_rib = rocker_y + 0.010
    c[sill_z & (y >= y_rib) & (y < y_rib + 0.042 * rib_taper)] = WHITE
    c[sill_z & (y >= y_rib + 0.042 * rib_taper) & (y < y_rib + 0.092 * rib_taper)] = c_grn[sill_z & (y >= y_rib + 0.042 * rib_taper) & (y < y_rib + 0.092 * rib_taper)]
    c[sill_z & (y >= y_rib + 0.092 * rib_taper) & (y < y_rib + 0.112 * rib_taper)] = WHITE

    # Front splitter / lower bumper black lip & rear diffuser edge
    front_low = is_body_part & (z > 1.72) & (y < 0.16)
    rear_low = is_body_part & (z < -1.88) & (y < 0.34) & (nz < -0.25)
    c[front_low | rear_low] = _carbon_weave(x[front_low | rear_low], z[front_low | rear_low], CARBON, amp=2.5)

    # Rear bumper side corners: tricolore white + green block behind rear wheel (exact photo 7!)
    rc_m = is_body_part & (ax > 0.76) & (z < -1.72) & (z > -2.14) & (y > 0.26) & (y < 0.56)
    c[rc_m & (y > 0.30) & (y < 0.48)] = WHITE
    c[rc_m & (y > 0.35) & (y < 0.42)] = c_grn[rc_m & (y > 0.35) & (y < 0.42)]

    # 5) Rear Wing (Object_78): Carbon Black main plane, Silver-Metallic swan-neck struts, EMERALD GREEN outer endplates!
    c[is_wing_part] = _carbon_weave(x[is_wing_part], z[is_wing_part], CARBON, amp=3.0)
    wing_struts = is_wing_part & (ax < 0.46) & (y < 0.99)
    c[wing_struts] = SILVER
    wing_ep_outer = is_wing_part & (ax > 0.79) & ((x * nx) > 0.15)
    c[wing_ep_outer] = c_grn[wing_ep_outer]
    # Also make outer tip edge of endplate green so side silhouette pops cleanly
    wing_ep_edge = is_wing_part & (ax > 0.84)
    c[wing_ep_edge] = c_grn[wing_ep_edge]

    # 6) Decals (100% trademark-free!)
    pl_21 = _plate_af21_number()
    pl_16 = _plate_dark_16()
    pl_m = _plate_green_m_badge()
    pl_lumiere = _plate_text("LUMIERE", w=460, h=110, fg=(248, 250, 252, 255), kind="serif", size=72,
                             stroke=3, stroke_fill=(120, 12, 16, 255))
    pl_forged = _plate_text("FORGED", w=340, h=96, fg=(248, 250, 252, 255), kind="italic", size=62)
    pl_motex = _plate_text("MOTEX", w=260, h=84, fg=(248, 250, 252, 255), kind="bold", size=54)
    pl_rocker = _plate_text("CORSA ANALYTICS · MOTORE · VELOCE", w=1040, h=96, fg=(246, 248, 252, 255), kind="bold", size=42)
    pl_corse_sm = _plate_text("CORSE MONZA", w=360, h=86, fg=(248, 250, 252, 255), kind="bold", size=40)
    pl_wing_top = _plate_af21_wing_top()
    pl_21_rear = _plate_text("21", w=200, h=160, fg=(248, 250, 252, 255), kind="narrow", size=128,
                             stroke=4, stroke_fill=(16, 18, 22, 255))

    # Sides (exact photo 6 & 7 placement, aligned cleanly with Object_42 #21 overlay at z=[-1.01..-0.67], y=[0.49..0.74]!)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_21, z0=-1.04, z1=-0.64, y0=0.40, y1=0.77)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_16, z0=-0.56, z1=-0.34, y0=0.35, y1=0.52)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_m, z0=-0.28, z1=-0.04, y0=0.33, y1=0.53)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_forged, z0=0.34, z1=0.74, y0=0.22, y1=0.34)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_corse_sm, z0=0.32, z1=0.74, y0=0.40, y1=0.50)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_rocker, z0=-0.92, z1=0.66, y0=0.11, y1=0.20)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_lumiere, z0=-1.64, z1=-0.98, y0=0.68, y1=0.83)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_forged, z0=1.56, z1=1.90, y0=0.28, y1=0.38, nx_min=0.25)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_motex, z0=1.60, z1=1.92, y0=0.18, y1=0.27, nx_min=0.25)

    # Hood: #21 plate frame aligned cleanly with Object_42 hood plate (x=[-0.73..-0.39], z=[1.34..1.57]) + CORSA ANALYTICS on nose
    _blend_top_from_front(c, x, y, z, ny, pl_21, x0=-0.76, x1=-0.36, z_back=1.28, z_front=1.64, y_min=0.44)
    _blend_top_from_front(c, x, y, z, ny, pl_corse_sm, x0=-0.34, x1=0.34, z_back=1.74, z_front=1.96, y_min=0.36)

    # Rear wing top (CORSE DEALER · MONZA)
    _blend_top_from_front(c, x, y, z, ny, pl_wing_top, x0=-0.70, x1=0.70, z_back=-2.26, z_front=-1.82, y_min=0.98, ny_min=0.25)
    # Rear bumper corner #21
    _blend_rear_face(c, x, y, z, nz, pl_21_rear, x0=-0.88, x1=-0.56, y0=0.32, y1=0.52, z_max=-1.85, nz_max=-0.30)
    _blend_rear_face(c, x, y, z, nz, pl_21_rear, x0=0.56, x1=0.88, y0=0.32, y1=0.52, z_max=-1.85, nz_max=-0.30)

    canvas = np.tile(ROSSO, (2048, 2048, 1))
    canvas[valid] = c
    canvas = _dilate_gutter(canvas, valid, iters=10)
    fn_af21 = "ferrari296gt3_livree_af21.webp"
    _save_webp(canvas, os.path.join(cdir, fn_af21))
    fn_nr21 = _build_af21_nr_overlay(cdir)

    _update_auto_livree(cdir, paint_tex, [
        {"id": "werk54", "name": "Silber / Rot #54", "tex": "tx_mat_220.webp", "vorschau": "vorschau.webp"},
        {
            "id": "af21",
            "name": "Corse #21 (Rot / Tricolore)",
            "tex": fn_af21,
            "vorschau": "vorschau_af21.webp",
            "anbauTex": {"tx_mat_73.webp": fn_nr21},
        },
    ])


# ===========================================================================
# 3. VULTURE V5.R (v5r) — LAGUNA #2 (SILBER/SCHWARZ) & LE MANS #7 (GELB/SCHWARZ)
# ===========================================================================

def _plate_v5r_jagged_side(w=1600, h=520):
    """Dynamic jagged black/silver racing-stripe & checkered-slash graphic for Laguna #2 (u=0 REAR, u=W FRONT)."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    BLK = (14, 16, 20, 255)
    DKG = (42, 46, 54, 255)
    SIL = (212, 218, 226, 255)
    WHT = (242, 246, 250, 255)

    P = lambda pts: [(int(px * SS), int(py * SS)) for px, py in pts]
    # Sweeping main black lower-to-rear body field rising cleanly up behind rear wheel (exact photo 0 & 1!)
    main_blk = [
        (0, 20), (310, 32), (520, 108), (720, 178), (940, 206),
        (1180, 238), (1440, 280), (1600, 320),
        (1600, 520), (0, 520)
    ]
    d.polygon(P(main_blk), fill=BLK)

    # Jagged forward-sweeping silver/charcoal tear slashes along upper edge (exact photo 1!)
    slashes_blk = [
        [(140, 48), (440, 96), (360, 142), (90, 92)],
        [(360, 74), (720, 146), (620, 198), (290, 120)],
        [(640, 118), (1040, 180), (960, 228), (580, 168)],
        [(980, 162), (1380, 215), (1290, 268), (920, 212)],
        [(1220, 265), (1560, 205), (1590, 262), (1260, 335)],
    ]
    for poly in slashes_blk:
        d.polygon(P(poly), fill=BLK)

    # Crisp metallic silver/white jagged lightning highlights cutting through the upper black transition!
    slashes_sil = [
        [(20, 98), (310, 62), (350, 82), (60, 122)],
        [(240, 134), (580, 96), (620, 122), (280, 162)],
        [(520, 178), (890, 138), (930, 164), (560, 206)],
        [(850, 218), (1180, 182), (1210, 208), (890, 246)],
        [(1140, 310), (1490, 250), (1515, 274), (1175, 338)],
    ]
    for poly in slashes_sil:
        d.polygon(P(poly), fill=SIL)

    # Subtle gunmetal checkered speed accents near rear quarter
    for i in range(6):
        cx = 90 + i * 54
        cy = 60 + (i % 2) * 32
        d.polygon(P([(cx, cy), (cx + 38, cy - 8), (cx + 28, cy + 20), (cx - 10, cy + 28)]), fill=DKG)
    # Thin bright white kinetic edge ticks
    for x0, y0, x1, y1 in [(180, 128, 490, 98), (540, 176, 860, 148), (920, 224, 1170, 198)]:
        d.line(P([(x0, y0), (x1, y1)]), fill=WHT, width=int(5 * SS))

    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_wrenchpro_door(w=780, h=290):
    """Bold outlined italic WRENCHPRO + Service Plus (replaces Goodwrench Service Plus!)."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # Top line: WRENCHPRO (silver-white with thick crimson-red + black double stroke)
    _text_centered(d, (int(8 * SS), int(8 * SS), W - int(8 * SS), int(162 * SS)), "WRENCHPRO",
                   _font(int(108 * SS), "italic"), (246, 248, 252, 255),
                   stroke_width=int(9 * SS), stroke_fill=(196, 24, 34, 255))
    # Bottom line: Service (silver-white) + Plus (crimson red italic)
    _text_centered(d, (int(20 * SS), int(160 * SS), int(460 * SS), int(272 * SS)), "Service",
                   _font(int(86 * SS), "italic"), (240, 244, 250, 255),
                   stroke_width=int(5 * SS), stroke_fill=(16, 20, 26, 255))
    _text_centered(d, (int(445 * SS), int(156 * SS), W - int(24 * SS), int(274 * SS)), "Plus",
                   _font(int(92 * SS), "italic"), (224, 30, 38, 255),
                   stroke_width=int(5 * SS), stroke_fill=(248, 250, 252, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_vm_square(d_px=200):
    """Classic blue VM motorsport square with white frame (replaces GM!)."""
    SS = 2
    S = d_px * SS
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([int(6 * SS), int(6 * SS), S - int(6 * SS), S - int(6 * SS)],
                fill=(24, 86, 178, 255), outline=(248, 250, 252, 255), width=int(8 * SS))
    _text_centered(d, (int(12 * SS), int(16 * SS), S - int(12 * SS), int(146 * SS)), "VM",
                   _font(int(94 * SS), "bold"), (248, 250, 252, 255))
    d.rectangle([int(24 * SS), int(154 * SS), S - int(24 * SS), int(168 * SS)], fill=(248, 250, 252, 255))
    return np.asarray(im.resize((d_px, d_px), Image.LANCZOS))


def _plate_banner_silber2(w=860, h=140):
    """Red top + Blue bottom windshield banner with bold white VULTURE RACING."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (212, 28, 36, 255))
    d = ImageDraw.Draw(im)
    d.rectangle([0, int(H * 0.62), W, H], fill=(20, 72, 176, 255))
    _text_centered(d, (int(24 * SS), int(6 * SS), W - int(24 * SS), int(H * 0.66)),
                   "VULTURE", _font(int(72 * SS), "italic"), (248, 250, 252, 255))
    _text_centered(d, (int(40 * SS), int(H * 0.62), W - int(40 * SS), H - int(4 * SS)),
                   "RACING · ALMS", _font(int(36 * SS), "bold"), (248, 250, 252, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_lemans_7(w=320, h=300):
    """Le Mans white plate with emerald green bottom bar & bold green 7 (exact photo 3!)."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([int(6 * SS), int(6 * SS), W - int(6 * SS), H - int(6 * SS)],
                        radius=int(18 * SS), fill=(246, 248, 246, 255),
                        outline=(180, 186, 192, 255), width=int(4 * SS))
    # Green lower class bar
    d.rectangle([int(10 * SS), H - int(46 * SS), W - int(10 * SS), H - int(10 * SS)], fill=(16, 128, 72, 255))
    _text_centered(d, (int(16 * SS), int(12 * SS), W - int(16 * SS), H - int(50 * SS)), "7",
                   _font(int(210 * SS), "italic"), (14, 124, 68, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_aer_oval(w=300, h=220):
    """Iconic bold jet-black bordered golden-yellow oval AER / Engines (exact photo 2 & 3!)."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.ellipse([int(8 * SS), int(8 * SS), W - int(8 * SS), H - int(8 * SS)],
              fill=(242, 190, 10, 255), outline=(8, 10, 14, 255), width=int(10 * SS))
    d.ellipse([int(20 * SS), int(20 * SS), W - int(20 * SS), H - int(20 * SS)],
              outline=(8, 10, 14, 255), width=int(4 * SS))
    _text_centered(d, (int(24 * SS), int(20 * SS), W - int(24 * SS), int(146 * SS)), "AER",
                   _font(int(102 * SS), "narrow"), (8, 10, 14, 255))
    _text_centered(d, (int(34 * SS), int(142 * SS), W - int(34 * SS), H - int(18 * SS)), "Engines",
                   _font(int(44 * SS), "serif"), (8, 10, 14, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_sunpro(w=210, h=140):
    """Navy/yellow/red diamond SUNPRO badge (replaces Sunoco!)."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([int(6 * SS), int(6 * SS), W - int(6 * SS), H - int(6 * SS)],
                fill=(18, 52, 134, 255), outline=(248, 204, 22, 255), width=int(6 * SS))
    d.polygon([(int(16 * SS), H // 2), (W // 2, int(22 * SS)), (W - int(16 * SS), H // 2), (W // 2, H - int(22 * SS))],
              fill=(248, 204, 22, 255))
    _text_centered(d, (int(12 * SS), int(24 * SS), W - int(12 * SS), H - int(24 * SS)), "SUNPRO",
                   _font(int(40 * SS), "italic"), (18, 42, 114, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_moto1(w=280, h=96):
    """Crisp black/red MOTO 1 lubricant decal (replaces Mobil 1!)."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    _text_centered(d, (int(8 * SS), int(8 * SS), int(210 * SS), H - int(8 * SS)), "MOTO",
                   _font(int(62 * SS), "italic"), (20, 26, 36, 255))
    d.rectangle([int(214 * SS), int(12 * SS), W - int(10 * SS), H - int(12 * SS)], fill=(214, 28, 34, 255))
    _text_centered(d, (int(214 * SS), int(12 * SS), W - int(10 * SS), H - int(12 * SS)), "1",
                   _font(int(58 * SS), "bold"), (248, 250, 252, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def build_v5r():
    print("\n[3/5] Building v5r (silber2 + gelb7)...", flush=True)
    cdir = os.path.join(AUTOS, "v5r")
    paint_tex = "ls1-vulture-v5r.jpg"
    orig_im = Image.open(os.path.join(cdir, paint_tex)).convert("RGB").resize((2048, 2048), Image.LANCZOS)
    orig_arr = np.asarray(orig_im, dtype=np.float32)

    # ONLY raster-bake painted body + details + wing + banner + mirrors!
    # Preserves BDYWIPERBRUSH_s_3, BDYWIPERARM_s_2, METEXHAUST_s_5, WIREARWINDOW from original texture!
    PAINT_PARTS = {"BDYCARBODY_s_47", "BDYCARBODYDET_s_60", "BDYREARWING_s_9", "BDYOUTERBANNER_s_0", "MIRMIRRORS_s_1"}
    pos_map, nrm_map, part_map, name_to_id = _raster_bake_car(
        cdir, paint_tex, size=2048, part_filter=lambda t: t["name"] in PAINT_PARTS
    )
    valid = part_map > 0
    pid_wing = name_to_id.get("BDYREARWING_s_9", -1)
    pid_banner = name_to_id.get("BDYOUTERBANNER_s_0", -1)
    pid_mir = name_to_id.get("MIRMIRRORS_s_1", -1)
    pid_mainbody = name_to_id.get("BDYCARBODY_s_47", -1)

    p = pos_map[valid]
    n = nrm_map[valid]
    pm = part_map[valid]
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    nx, ny, nz = n[:, 0], n[:, 1], n[:, 2]
    ax = np.abs(x)

    is_wing = (pm == pid_wing)
    is_banner = (pm == pid_banner)
    is_mir = (pm == pid_mir)
    is_main = (pm == pid_mainbody)
    is_body = ~(is_wing | is_banner)

    # Helper to project hood decals strictly onto main body skin (never bleeding onto recessed louver slats!)
    def _blend_hood_main(c_arr, plate, x0, x1, z_back, z_front, y_min=0.35):
        H_p, W_p = plate.shape[:2]
        m = is_main & (ny > 0.35) & (y >= y_min) & (x >= x0) & (x <= x1) & (z >= z_back) & (z <= z_front)
        _blend(c_arr, m, plate,
               lambda: (x[m] - x0) / (x1 - x0) * (W_p - 1),
               lambda: (z[m] - z_back) / (z_front - z_back) * (H_p - 1))

    # ------------------------------------------------------------------
    # LIVERY A: LAGUNA #2 (SILBER / SCHWARZ)
    # ------------------------------------------------------------------
    SILV = np.array([208.0, 214.0, 222.0], dtype=np.float32)
    SILV_HI = np.array([238.0, 242.0, 248.0], dtype=np.float32)
    SILV_DK = np.array([144.0, 152.0, 164.0], dtype=np.float32)
    BLK = np.array([16.0, 18.0, 22.0], dtype=np.float32)

    c2 = _paint_sheen(SILV, SILV_HI, SILV_DK, ny, len(x), seed=202, flake_std=1.6)
    # Dark rear tail fascia around taillights (exact C5-R look!)
    rear_tail = is_body & (z < -2.18) & (nz < -0.35)
    c2[rear_tail] = BLK
    # Dark lower front splitter lip
    front_lip = is_body & (z > 2.02) & (y < 0.14)
    c2[front_lip] = BLK

    # Dynamic jagged Black/Silver racing-stripe sweep along doors & rear flanks!
    pl_jag = _plate_v5r_jagged_side()
    _blend_both_sides_directional(c2, x, y, z, nx, ny, nz, pl_jag, z0=-2.26, z1=2.04, y0=0.02, y1=0.80, nx_min=0.22)

    # Keep mirrors bright metallic silver!
    c2[is_mir] = _paint_sheen(SILV, SILV_HI, SILV_DK, ny[is_mir], int(is_mir.sum()), seed=203, flake_std=1.4)

    # Windshield banner (BDYOUTERBANNER_s_0): Red/Blue VULTURE RACING (vertically centered with clean padding!)
    pl_ban2 = _plate_banner_silber2()
    if np.any(is_banner):
        H_b, W_b = pl_ban2.shape[:2]
        _blend(c2, is_banner, pl_ban2,
               lambda: (x[is_banner] + 0.60) / 1.20 * (W_b - 1),
               lambda: (z[is_banner] + 0.28) / 0.32 * (H_b - 1))

    # Decals for Laguna #2 (100% trademark-free!)
    pl_wp = _plate_wrenchpro_door()
    pl_vm = _plate_vm_square()
    pl_num2_w = _plate_text("2", w=260, h=280, fg=(248, 250, 252, 255), kind="italic", size=228,
                            stroke=8, stroke_fill=(196, 24, 34, 255))
    pl_num2_r = _plate_text("2", w=240, h=240, fg=(222, 28, 34, 255), kind="italic", size=198,
                            stroke=5, stroke_fill=(248, 250, 252, 255))
    pl_vult_w = _plate_text("VULTURE", w=460, h=120, fg=(248, 250, 252, 255), kind="bold", size=86,
                            stroke=4, stroke_fill=(16, 18, 22, 255))
    pl_us = _plate_us_flag()
    pl_forged_w = _plate_text("FORGED", w=280, h=92, fg=(246, 248, 252, 255), kind="italic", size=58)
    pl_velox_b = _plate_text("VELOX", w=320, h=86, fg=(18, 22, 28, 255), kind="italic", size=62)
    pl_wp_hood = _plate_text("WRENCHPRO", w=780, h=160, fg=(18, 22, 28, 255), kind="italic", size=104,
                             stroke=5, stroke_fill=(242, 246, 250, 255))
    pl_plus_r = _plate_text("Plus", w=320, h=110, fg=(214, 26, 34, 255), kind="italic", size=84)
    pl_rocker2 = _plate_text("VULTURE RACING · PERFORMANCE PARTS", w=920, h=86, fg=(238, 242, 248, 255), kind="italic", size=42)

    # Doors & flanks
    _blend_both_sides(c2, x, y, z, nx, ny, nz, pl_vm, z0=0.38, z1=0.64, y0=0.36, y1=0.62)
    _blend_both_sides(c2, x, y, z, nx, ny, nz, pl_wp, z0=-0.68, z1=0.38, y0=0.30, y1=0.68)
    _blend_both_sides(c2, x, y, z, nx, ny, nz, pl_num2_w, z0=-0.96, z1=-0.52, y0=0.18, y1=0.50)
    _blend_both_sides(c2, x, y, z, nx, ny, nz, pl_us, z0=-0.98, z1=-0.70, y0=0.52, y1=0.65)
    _blend_both_sides(c2, x, y, z, nx, ny, nz, pl_vult_w, z0=-1.68, z1=-1.04, y0=0.58, y1=0.75)
    _blend_both_sides(c2, x, y, z, nx, ny, nz, pl_forged_w, z0=1.58, z1=2.04, y0=0.15, y1=0.29, nx_min=0.25)
    _blend_both_sides(c2, x, y, z, nx, ny, nz, pl_velox_b, z0=0.92, z1=1.52, y0=0.59, y1=0.70, nx_min=0.25)
    _blend_both_sides(c2, x, y, z, nx, ny, nz, pl_rocker2, z0=-0.86, z1=0.62, y0=0.10, y1=0.18)
    # Rear wing endplates (blue VM box!) & wing top (WRENCHPRO)
    _blend_both_sides(c2, x, y, z, nx, ny, nz, pl_vm, z0=-2.30, z1=-1.92, y0=0.91, y1=1.08, nx_min=0.30)
    _blend_top_from_front(c2, x, y, z, ny, pl_wp_hood, x0=-0.76, x1=0.76, z_back=-2.30, z_front=-1.90, y_min=0.92, ny_min=0.25)
    # Hood (strictly main body, readable from front!)
    _blend_hood_main(c2, pl_wp_hood, x0=-0.64, x1=0.64, z_back=1.24, z_front=1.68, y_min=0.45)
    _blend_hood_main(c2, pl_plus_r, x0=-0.26, x1=0.26, z_back=1.66, z_front=1.88, y_min=0.40)
    _blend_hood_main(c2, pl_vm, x0=-0.22, x1=0.22, z_back=0.86, z_front=1.20, y_min=0.56)
    _blend_hood_main(c2, pl_num2_r, x0=0.24, x1=0.62, z_back=0.66, z_front=1.04, y_min=0.60)
    # Rear tail panel (cleanly above license-plate recess!)
    _blend_rear_face(c2, x, y, z, nz, pl_vult_w, x0=-0.42, x1=0.42, y0=0.58, y1=0.70, z_max=-2.10, nz_max=-0.35)

    canvas2 = orig_arr.copy()
    canvas2[valid] = c2
    # Gentle gutter dilation ONLY 4px around painted islands so untouched wiper/exhaust islands stay pristine!
    canvas2 = _dilate_gutter(canvas2, valid, iters=3)
    # Restore untouched non-painted regions outside a 3px halo
    fn_silber2 = "v5r_livree_silber2.webp"
    _save_webp(canvas2, os.path.join(cdir, fn_silber2))

    # ------------------------------------------------------------------
    # LIVERY B: LE MANS #7 (GELB / SCHWARZ)
    # ------------------------------------------------------------------
    YEL = np.array([244.0, 196.0, 14.0], dtype=np.float32)
    YEL_HI = np.array([254.0, 222.0, 52.0], dtype=np.float32)
    YEL_DK = np.array([196.0, 148.0, 8.0], dtype=np.float32)
    NAVY_BLK = np.array([14.0, 20.0, 34.0], dtype=np.float32)

    c7 = _paint_sheen(YEL, YEL_HI, YEL_DK, ny, len(x), seed=707, flake_std=1.0)
    # Deep Jet-Carbon Black rear wing & endplates (rich dark base so studio grazing reflection stays dark carbon!)
    c7[is_wing] = _carbon_weave(x[is_wing], z[is_wing], base=(8.0, 9.0, 12.0), amp=2.0)
    # Dark navy-black rear tail panel (exact photo 2!)
    c7[rear_tail] = NAVY_BLK
    # Black windshield banner with bold white italic VULTURE (centered with padding!)
    pl_ban7 = _plate_text("VULTURE", w=860, h=140, fg=(248, 250, 252, 255), bg=(10, 12, 16, 255), kind="italic", size=86)
    if np.any(is_banner):
        H_b, W_b = pl_ban7.shape[:2]
        _blend(c7, is_banner, pl_ban7,
               lambda: (x[is_banner] + 0.60) / 1.20 * (W_b - 1),
               lambda: (z[is_banner] + 0.28) / 0.32 * (H_b - 1))

    # Decals for Le Mans #7 (100% trademark-free, exact photo 3!)
    pl_datacore = _plate_text("DATACORE", w=860, h=160, fg=(248, 250, 252, 255), kind="serif", size=112,
                              stroke=10, stroke_fill=(14, 18, 26, 255))
    pl_7 = _plate_lemans_7()
    pl_gts = _plate_text("GTS", w=240, h=120, fg=(248, 250, 252, 255), kind="italic", size=86,
                         stroke=8, stroke_fill=(16, 20, 26, 255))
    pl_sunpro = _plate_sunpro()
    pl_lemans = _plate_text("LE MANS", w=220, h=96, fg=(18, 52, 134, 255), bg=(246, 248, 252, 255), kind="bold", size=40)
    pl_vult_b = _plate_text("VULTURE", w=460, h=120, fg=(12, 16, 22, 255), kind="bold", size=88)
    pl_aer = _plate_aer_oval()
    pl_moto1 = _plate_moto1()
    pl_ozr = _plate_text("OZ-R", w=260, h=92, fg=(14, 18, 22, 255), kind="italic", size=64)
    pl_rocker7 = _plate_text("VULTURE    K-TECH", w=740, h=86, fg=(14, 18, 22, 255), kind="italic", size=50)
    pl_kronos_b = _plate_text("KRONOS", w=220, h=76, fg=(248, 250, 252, 255), bg=(18, 22, 28, 255), kind="italic", size=40)
    pl_rear7 = _plate_text("VULTURE RACING", w=560, h=100, fg=(248, 250, 252, 255), kind="italic", size=54)
    pl_ep7 = _plate_text("GTS #7", w=280, h=120, fg=(244, 196, 14, 255), kind="italic", size=68)

    # Doors & flanks (exact photo 3 placement!)
    _blend_both_sides(c7, x, y, z, nx, ny, nz, pl_datacore, z0=-0.78, z1=0.64, y0=0.47, y1=0.68)
    _blend_both_sides(c7, x, y, z, nx, ny, nz, pl_7, z0=-0.52, z1=0.06, y0=0.20, y1=0.48)
    _blend_both_sides(c7, x, y, z, nx, ny, nz, pl_us, z0=-0.92, z1=-0.56, y0=0.36, y1=0.49)
    _blend_both_sides(c7, x, y, z, nx, ny, nz, pl_gts, z0=-0.92, z1=-0.56, y0=0.20, y1=0.35)
    _blend_both_sides(c7, x, y, z, nx, ny, nz, pl_sunpro, z0=0.28, z1=0.54, y0=0.20, y1=0.35)
    _blend_both_sides(c7, x, y, z, nx, ny, nz, pl_lemans, z0=0.08, z1=0.28, y0=0.23, y1=0.34)
    _blend_both_sides(c7, x, y, z, nx, ny, nz, pl_kronos_b, z0=0.14, z1=0.46, y0=0.37, y1=0.46)
    _blend_both_sides(c7, x, y, z, nx, ny, nz, pl_rocker7, z0=-0.78, z1=0.66, y0=0.095, y1=0.175)
    _blend_both_sides(c7, x, y, z, nx, ny, nz, pl_vult_b, z0=-1.68, z1=-1.04, y0=0.59, y1=0.75)
    _blend_both_sides(c7, x, y, z, nx, ny, nz, pl_aer, z0=-2.24, z1=-1.78, y0=0.39, y1=0.66)
    _blend_both_sides(c7, x, y, z, nx, ny, nz, pl_moto1, z0=-2.22, z1=-1.78, y0=0.24, y1=0.37)
    _blend_both_sides(c7, x, y, z, nx, ny, nz, pl_velox_b, z0=0.92, z1=1.52, y0=0.59, y1=0.70, nx_min=0.25)
    _blend_both_sides(c7, x, y, z, nx, ny, nz, pl_ozr, z0=1.62, z1=2.04, y0=0.14, y1=0.26, nx_min=0.25)
    _blend_both_sides(c7, x, y, z, nx, ny, nz, pl_ep7, z0=-2.30, z1=-1.92, y0=0.93, y1=1.06, nx_min=0.30)

    # Hood (strictly main body, readable from front!)
    _blend_hood_main(c7, pl_7, x0=-0.26, x1=0.26, z_back=1.60, z_front=2.06, y_min=0.34)
    _blend_hood_main(c7, pl_us, x0=0.32, x1=0.62, z_back=1.64, z_front=1.88, y_min=0.36)
    _blend_hood_main(c7, pl_moto1, x0=-0.34, x1=0.34, z_back=1.22, z_front=1.48, y_min=0.46)
    _blend_hood_main(c7, pl_datacore, x0=-0.62, x1=0.62, z_back=0.72, z_front=1.14, y_min=0.56)
    # Rear tail panel (cleanly above license-plate recess!)
    _blend_rear_face(c7, x, y, z, nz, pl_rear7, x0=-0.46, x1=0.46, y0=0.58, y1=0.69, z_max=-2.10, nz_max=-0.35)

    canvas7 = orig_arr.copy()
    canvas7[valid] = c7
    canvas7 = _dilate_gutter(canvas7, valid, iters=3)
    fn_gelb7 = "v5r_livree_gelb7.webp"
    _save_webp(canvas7, os.path.join(cdir, fn_gelb7))

    _update_auto_livree(cdir, paint_tex, [
        {"id": "werk", "name": "Nachtblau (Werk)", "tex": "ls1-vulture-v5r.jpg", "vorschau": "vorschau.webp"},
        {"id": "silber2", "name": "Laguna #2 (Silber / Schwarz)", "tex": fn_silber2, "vorschau": "vorschau_silber2.webp"},
        {"id": "gelb7", "name": "Le Mans #7 (Gelb / Schwarz)", "tex": fn_gelb7, "vorschau": "vorschau_gelb7.webp"},
    ])


# ===========================================================================
# 4. BOXER 917K (porsche917k) — SALZBURG #23, SOLAR #43, BAY #22, BAY #42
# ===========================================================================

def _build_917k_black_rim(cdir):
    """Matte/satin black 5-spoke rim center with subtle metallic outer rim lip highlight (radial UV!)."""
    S = 256
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    r = np.hypot((xx + 0.5) / S - 0.5, (yy + 0.5) / S - 0.5)  # 0 at center, ~0.5 at outer rim lip
    img = np.zeros((S, S, 3), dtype=np.float32)
    # Satin charcoal-black spokes/barrel
    img[:, :] = (24.0, 26.0, 30.0)
    # Subtle satin metallic outer rim edge highlight (r in [0.43..0.50])
    lip = _smoothstep(0.42, 0.46, r) * (1.0 - _smoothstep(0.485, 0.505, r))
    img += lip[:, :, None] * np.array([34.0, 38.0, 44.0], dtype=np.float32)
    # Subtle machined hub collar near center (r < 0.09)
    hub = 1.0 - _smoothstep(0.06, 0.10, r)
    img += hub[:, :, None] * np.array([28.0, 30.0, 34.0], dtype=np.float32)
    out = os.path.join(cdir, "porsche917k_felge_schwarz.webp")
    _save_webp(img, out, quality=92, method=6)
    return "porsche917k_felge_schwarz.webp"


def _plate_solar_box(w=320, h=110):
    """Crisp white rectangle with bold black SOLAR (replaces Shell text box!)."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([int(4 * SS), int(4 * SS), W - int(4 * SS), H - int(4 * SS)],
                fill=(248, 250, 252, 255), outline=(22, 24, 28, 255), width=int(3 * SS))
    _text_centered(d, (int(12 * SS), int(6 * SS), W - int(12 * SS), H - int(6 * SS)), "SOLAR",
                   _font(int(68 * SS), "bold"), (18, 20, 24, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_solar_scallop_square(d_px=280):
    """Iconic red square with bright yellow 7-ray stylized sunburst/scallop & red SOLAR (replaces Shell emblem!)."""
    SS = 2
    S = d_px * SS
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([int(6 * SS), int(6 * SS), S - int(6 * SS), S - int(6 * SS)],
                fill=(216, 28, 26, 255), outline=(248, 220, 28, 255), width=int(5 * SS))
    cx, cy = S * 0.5, S * 0.68
    r_out = 104 * SS
    # Stylized geometric fan/sunburst scallop
    pts = [(cx - int(32 * SS), cy + int(22 * SS))]
    for k in range(13):
        ang = math.radians(-168 + k * (156.0 / 12.0))
        rad = r_out if k % 2 == 0 else r_out * 0.90
        pts.append((cx + math.cos(ang) * rad, cy + math.sin(ang) * rad))
    pts.append((cx + int(32 * SS), cy + int(22 * SS)))
    d.polygon(pts, fill=(248, 214, 22, 255))
    # Subtle red radiating rib lines
    for k in range(1, 6):
        ang = math.radians(-155 + k * (130.0 / 6.0))
        d.line([(cx, cy + int(6 * SS)), (cx + math.cos(ang) * r_out * 0.86, cy + math.sin(ang) * r_out * 0.86)],
               fill=(216, 28, 26, 255), width=int(4 * SS))
    # Red SOLAR text across center of yellow fan
    _text_centered(d, (int(28 * SS), int(106 * SS), S - int(28 * SS), int(186 * SS)), "SOLAR",
                   _font(int(48 * SS), "bold"), (204, 20, 22, 255),
                   stroke_width=int(3 * SS), stroke_fill=(248, 220, 28, 255))
    return np.asarray(im.resize((d_px, d_px), Image.LANCZOS))


def _plate_goldyear_oval(w=320, h=140):
    """Vintage 1970 yellow diamond/oval with navy GOLDYEAR (replaces Goodyear!)."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    poly = [(int(12 * SS), H // 2), (W // 2, int(10 * SS)), (W - int(12 * SS), H // 2), (W // 2, H - int(10 * SS))]
    d.polygon(poly, fill=(248, 210, 20, 255))
    d.line(poly + [poly[0]], fill=(20, 44, 128, 255), width=int(5 * SS))
    _text_centered(d, (int(36 * SS), int(26 * SS), W - int(36 * SS), H - int(26 * SS)), "GOLDYEAR",
                   _font(int(44 * SS), "italic"), (18, 42, 124, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_blitz_square(w=210, h=150):
    """Vintage 1970 yellow square with bold red BLITZ (replaces Bosch!)."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([int(6 * SS), int(6 * SS), W - int(6 * SS), H - int(6 * SS)],
                fill=(248, 214, 22, 255), outline=(22, 26, 30, 255), width=int(4 * SS))
    _text_centered(d, (int(12 * SS), int(12 * SS), W - int(12 * SS), int(104 * SS)), "BLITZ",
                   _font(int(56 * SS), "bold"), (208, 24, 28, 255))
    _text_centered(d, (int(16 * SS), int(100 * SS), W - int(16 * SS), H - int(10 * SS)), "SPARK",
                   _font(int(28 * SS), "bold"), (22, 26, 32, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_marchant_crest(w=260, h=160):
    """Vintage checkered yellow/black/red racing crest MARCHANT (replaces S.E.V. Marchal!)."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # Yellow/red racing flag trapezoid
    d.rectangle([int(8 * SS), int(8 * SS), W - int(8 * SS), H - int(8 * SS)],
                fill=(248, 212, 24, 255), outline=(206, 26, 28, 255), width=int(6 * SS))
    # Checkerboard right half
    cs = int(22 * SS)
    for r in range(4):
        for col_i in range(5):
            if (r + col_i) % 2 == 0:
                x0 = int(132 * SS) + col_i * cs
                y0 = int(16 * SS) + r * cs
                d.rectangle([x0, y0, min(W - int(14 * SS), x0 + cs), min(int(104 * SS), y0 + cs)],
                            fill=(18, 20, 24, 255))
    # Black silhouette crest mark on left
    d.polygon([(int(34 * SS), int(88 * SS)), (int(56 * SS), int(24 * SS)), (int(84 * SS), int(50 * SS)),
               (int(110 * SS), int(24 * SS)), (int(122 * SS), int(88 * SS))], fill=(18, 20, 24, 255))
    d.rectangle([int(12 * SS), int(106 * SS), W - int(12 * SS), H - int(12 * SS)], fill=(208, 26, 28, 255))
    _text_centered(d, (int(14 * SS), int(106 * SS), W - int(14 * SS), H - int(12 * SS)), "MARCHANT",
                   _font(int(34 * SS), "bold"), (248, 250, 252, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_firestorm_tab(w=260, h=96):
    """Bright red tab with white border & italic FIRESTORM (replaces Firestone!)."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([int(4 * SS), int(4 * SS), W - int(4 * SS), H - int(4 * SS)],
                fill=(216, 26, 28, 255), outline=(248, 250, 252, 255), width=int(5 * SS))
    _text_centered(d, (int(12 * SS), int(8 * SS), W - int(12 * SS), H - int(8 * SS)), "FIRESTORM",
                   _font(int(40 * SS), "italic"), (248, 250, 252, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_boxer_sill(w=860, h=110, fg=(214, 34, 27, 255), bg=(248, 248, 246, 255)):
    """Wide spaced vintage 1970 B O X E R lower sill lettering (replaces PORSCHE!)."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), bg)
    d = ImageDraw.Draw(im)
    _text_centered(d, (int(16 * SS), int(8 * SS), W - int(16 * SS), H - int(8 * SS)),
                   "B O X E R", _font(int(76 * SS), "bold"), fg)
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def _plate_boxer_deck_strip(w=620, h=92):
    """Vintage black-framed BOXER strip for yellow #43 rear engine deck."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([int(12 * SS), int(24 * SS), int(76 * SS), H - int(24 * SS)], fill=(20, 22, 26, 255))
    d.rectangle([W - int(76 * SS), int(24 * SS), W - int(12 * SS), H - int(24 * SS)], fill=(20, 22, 26, 255))
    d.line([(int(82 * SS), int(18 * SS)), (W - int(82 * SS), int(18 * SS))], fill=(20, 22, 26, 255), width=int(5 * SS))
    d.line([(int(82 * SS), H - int(18 * SS)), (W - int(82 * SS), H - int(18 * SS))], fill=(20, 22, 26, 255), width=int(5 * SS))
    _text_centered(d, (int(86 * SS), int(20 * SS), W - int(86 * SS), H - int(20 * SS)),
                   "B O X E R", _font(int(48 * SS), "bold"), (18, 20, 24, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def build_porsche917k():
    print("\n[4/5] Building porsche917k (salzburg23 + gelb43 + bay22 + bay42 + black rim)...", flush=True)
    cdir = os.path.join(AUTOS, "porsche917k")
    size = 2048
    orig = Image.open(os.path.join(cdir, "tx_body.webp")).convert("RGB")
    orig_hi = np.asarray(orig.resize((size, size), Image.LANCZOS), dtype=np.float32)
    orig_lum = 0.299 * orig_hi[:, :, 0] + 0.587 * orig_hi[:, :, 1] + 0.114 * orig_hi[:, :, 2]

    pos_map, nrm_map, valid = _raster_bake_917k(size=size)
    pos = pos_map[valid]
    nrm = nrm_map[valid]
    ol = orig_lum[valid]
    c_orig = orig_hi[valid]
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    ax = np.abs(x)
    nx, ny, nz = nrm[:, 0], nrm[:, 1], nrm[:, 2]

    seite = (ax > 0.70) & (np.abs(nx) > 0.24)
    # Preserved dark engine intake ducts & clean silver headlight bowls (identical to fuji05!)
    dark_ducts = (z > -0.92) & (z < -0.18) & (ax < 0.36) & (ol < 32.0)
    hl_bowl = (z > 1.44) & (ax > 0.50) & (y > 0.26) & (y < 0.66) & (ol > 195.0)
    # Front fender louver cooling slats
    louver_zone = (ny > 0.45) & (z > 0.92) & (z < 1.25) & (ax > 0.56) & (ax < 0.83)

    def _apply_917k_hardware(c, with_louvers=True):
        if with_louvers and np.any(louver_zone):
            zl = z[louver_zone]
            slit = (np.mod((zl - 0.92) / 0.044, 1.0) < 0.46) & (ax[louver_zone] > 0.58) & (ax[louver_zone] < 0.81)
            c[np.flatnonzero(louver_zone)[slit]] = np.array([14.0, 16.0, 18.0], dtype=np.float32)
        c[dark_ducts] = np.clip(c_orig[dark_ducts], 8.0, 26.0)
        c[hl_bowl] = np.array([218.0, 222.0, 228.0], dtype=np.float32)

    def _finalize_917k(c, out_fn):
        canvas = orig_hi.copy()
        canvas[valid] = c
        canvas = _dilate_gutter(canvas, valid, iters=12)
        _save_webp(canvas, os.path.join(cdir, out_fn))

    # Create black 5-spoke rim texture!
    rim_black_fn = _build_917k_black_rim(cdir)

    WHITE = np.array([248.0, 248.0, 246.0], dtype=np.float32)
    DARK = np.array([16.0, 18.0, 22.0], dtype=np.float32)

    # ------------------------------------------------------------------
    # LIVERY 4A: SALZBURG #23 (ROT / WEISS)
    # ------------------------------------------------------------------
    S_RED = np.array([214.0, 34.0, 27.0], dtype=np.float32)
    S_RED_HI = np.array([238.0, 56.0, 44.0], dtype=np.float32)
    S_RED_DK = np.array([154.0, 18.0, 16.0], dtype=np.float32)
    c23 = _paint_sheen(S_RED, S_RED_HI, S_RED_DK, ny, len(x), seed=1970)

    # Exact twin flared White Salzburg stripes (matching overhead photo 0 & 3/4 photo 5!):
    # 1) White horseshoe wrap around BOTH headlights (z > 1.38, ax > 0.44, curving below & outside headlights!)
    hl_wrap = (z > 1.36) & (z < 2.02) & (ax > 0.44) & (y > 0.14) & (
        ((ny > 0.18) & (ax > 0.46) & (ax < 0.90)) |
        ((seite) & (y > 0.16) & (y < 0.46) & (z > 1.42))
    )
    # Tapered twin upper ribbons sweeping back from z=1.40 -> z=-2.04 along BOTH fenders!
    # t_rear goes from 0 at front fender (z=1.40) to 1 at rear tail (z=-2.04)
    t_rear = np.clip((1.40 - z) / 3.44, 0.0, 1.0)
    # Inner white ribbon along inner fender crest (widest at front ~0.11, tapering to razor point at z=-1.85!)
    ax_in_ctr = 0.56 + t_rear * 0.06
    hw_in = np.maximum(0.0, 0.056 * (1.0 - t_rear * 0.88))
    rib_in = (z < 1.42) & (z > -1.96) & (ny > 0.30) & (np.abs(ax - ax_in_ctr) < hw_in)
    # Outer white ribbon over fender top / shoulder crest (widest at front ~0.12, tapering smoothly to rear tail!)
    ax_out_ctr = 0.81 + t_rear * 0.07
    hw_out = np.maximum(0.0, 0.062 * (1.0 - t_rear * 0.86))
    rib_out = (z < 1.42) & (z > -1.98) & (y > 0.46) & (np.abs(ax - ax_out_ctr) < hw_out)
    # Crisp third side-shoulder white speed stripe tapering rearward from front wheel arch through door #23 to tail!
    y_side_s = 0.52 + t_rear * 0.24
    hw_side = np.maximum(0.0, 0.026 * (1.0 - t_rear * 0.72))
    rib_side = seite & (z < 1.25) & (z > -1.92) & (np.abs(y - y_side_s) < hw_side)

    # White lower rocker sill band between wheels (y in [0.16..0.285], z in [-0.88..0.76])
    sill_w = (ax > 0.70) & (z > -0.88) & (z < 0.76) & (y > 0.16) & (y < 0.285)

    c23[hl_wrap | rib_in | rib_out | rib_side | sill_w] = WHITE
    _apply_917k_hardware(c23, with_louvers=True)

    # Decals for Salzburg #23 (100% trademark-free!)
    pl_23 = _plate_roundel("23", d_px=420, num_size=268, kind="narrow", squish_x=0.82)
    pl_boxer_sill = _plate_boxer_sill(w=860, h=110, fg=(214, 34, 27, 255), bg=(248, 248, 246, 255))
    pl_boxer_nose = _plate_text("B O X E R", w=520, h=86, fg=(248, 248, 246, 255), kind="bold", size=54)
    pl_solar = _plate_solar_box()
    pl_solar_fend = _plate_text("SOLAR", w=340, h=110, fg=(16, 18, 22, 255), kind="bold", size=82)
    pl_gy = _plate_goldyear_oval()
    pl_blitz = _plate_blitz_square()
    pl_march = _plate_marchant_crest()
    pl_borg = _plate_text("BORG", w=200, h=80, fg=(248, 250, 252, 255), bg=(28, 92, 168, 255), kind="bold", size=44)

    # Doors: exact circular #23 roundel + red BOXER on white lower sill + BORG tab + crisp rear flank BLITZ!
    _blend_both_sides(c23, x, y, z, nx, ny, nz, pl_23, z0=-0.04, z1=0.46, y0=0.23, y1=0.72, nx_min=0.24)
    _blend_both_sides(c23, x, y, z, nx, ny, nz, pl_boxer_sill, z0=-0.76, z1=0.66, y0=0.175, y1=0.275, nx_min=0.24)
    _blend_both_sides(c23, x, y, z, nx, ny, nz, pl_blitz, z0=-1.86, z1=-1.56, y0=0.65, y1=0.80, nx_min=0.24)
    _blend_both_sides(c23, x, y, z, nx, ny, nz, pl_borg, z0=-0.72, z1=-0.46, y0=0.29, y1=0.38, nx_min=0.24)
    # Front nose: #23 roundel + SOLAR box + white BOXER lip
    _blend_top_from_front(c23, x, y, z, ny, pl_23, x0=-0.34, x1=0.34, z_back=1.06, z_front=1.62, y_min=0.25, ny_min=0.30)
    _blend_top_from_front(c23, x, y, z, ny, pl_solar, x0=-0.26, x1=0.26, z_back=1.64, z_front=1.82, y_min=0.20, ny_min=0.25)
    _blend_top_from_front(c23, x, y, z, ny, pl_boxer_nose, x0=-0.30, x1=0.30, z_back=1.83, z_front=1.98, y_min=0.15, ny_min=0.20)
    # Front fender crests: MARCHANT checkered cat emblem
    _blend_top_from_front(c23, x, y, z, ny, pl_march, x0=0.54, x1=0.84, z_back=1.22, z_front=1.44, y_min=0.45, ny_min=0.45)
    _blend_top_from_front(c23, x, y, z, ny, pl_march, x0=-0.84, x1=-0.54, z_back=1.22, z_front=1.44, y_min=0.45, ny_min=0.45)
    # Right rear tail deck ONLY: #23 roundel (exact overhead photo 0 & 3/4 photo 5!)
    _blend_top_from_front(c23, x, y, z, ny, pl_23, x0=-0.94, x1=-0.42, z_back=-1.80, z_front=-1.26, y_min=0.55, ny_min=0.38)
    # Rear deck inner shoulders: UPRIGHT lengthwise GOLDYEAR oval + SOLAR box (top at inner/higher ax=0.34, bottom at outer ax=0.56!)
    for sgn in (+1.0, -1.0):
        gm = (ny > 0.32) & (z > -0.68) & (z < -0.26) & (x * sgn > 0.34) & (x * sgn < 0.56)
        H_g, W_g = pl_gy.shape[:2]
        _blend_plate(
            c23, gm, pl_gy,
            lambda _m=gm, _s=sgn: np.where(_s > 0, -0.26 - z[_m], z[_m] + 0.68) / 0.42 * (W_g - 1),
            lambda _m=gm, _s=sgn: (x[_m] * _s - 0.34) / 0.22 * (H_g - 1),
        )
        sm = (ny > 0.32) & (z > -1.10) & (z < -0.72) & (x * sgn > 0.35) & (x * sgn < 0.54)
        H_s, W_s = pl_solar.shape[:2]
        _blend_plate(
            c23, sm, pl_solar,
            lambda _m=sm, _s=sgn: np.where(_s > 0, -0.72 - z[_m], z[_m] + 1.10) / 0.38 * (W_s - 1),
            lambda _m=sm, _s=sgn: (x[_m] * _s - 0.35) / 0.19 * (H_s - 1),
        )
    _blend_top_from_front(c23, x, y, z, ny, pl_solar, x0=0.48, x1=0.88, z_back=-2.00, z_front=-1.83, y_min=0.65, ny_min=0.35)
    _blend_top_from_front(c23, x, y, z, ny, pl_solar, x0=-0.88, x1=-0.48, z_back=-2.00, z_front=-1.83, y_min=0.65, ny_min=0.35)

    fn_salz23 = "porsche917k_livree_salzburg23.webp"
    _finalize_917k(c23, fn_salz23)

    # ------------------------------------------------------------------
    # LIVERY 4B: SOLAR #43 (GELB / ROT)
    # ------------------------------------------------------------------
    G_YEL = np.array([244.0, 220.0, 28.0], dtype=np.float32)
    G_YEL_HI = np.array([254.0, 238.0, 68.0], dtype=np.float32)
    G_YEL_DK = np.array([194.0, 170.0, 14.0], dtype=np.float32)
    G_RED = np.array([217.0, 32.0, 28.0], dtype=np.float32)
    G_RED_HI = np.array([238.0, 52.0, 44.0], dtype=np.float32)
    G_RED_DK = np.array([158.0, 18.0, 16.0], dtype=np.float32)

    c43 = _paint_sheen(G_YEL, G_YEL_HI, G_YEL_DK, ny, len(x), seed=431)
    c43_red = _paint_sheen(G_RED, G_RED_HI, G_RED_DK, ny, len(x), seed=432)

    # Bright Red lower rocker sills between wheels + crisp lower front chin lip + rear tail-fin top edge trim (exact photo 4!)
    red_sill = (ax > 0.70) & (z > -0.92) & (z < 0.78) & (y < 0.305)
    red_chin = (z > 1.44) & (y < 0.175 + np.clip((z - 1.92) * 0.35, 0.0, 0.055))
    red_tail = (z < -1.89) & (y > 0.75)
    c43[red_sill | red_chin | red_tail] = c43_red[red_sill | red_chin | red_tail]
    _apply_917k_hardware(c43, with_louvers=True)

    # Decals for Solar #43 (bare bold black #43 directly on yellow — NO circle!)
    pl_43 = _plate_text("43", w=340, h=280, fg=(18, 20, 24, 255), kind="narrow", size=240)
    pl_scallop = _plate_solar_scallop_square()
    pl_fire = _plate_firestorm_tab()
    pl_deck_boxer = _plate_boxer_deck_strip()

    _blend_both_sides(c43, x, y, z, nx, ny, nz, pl_43, z0=-0.06, z1=0.52, y0=0.32, y1=0.66, nx_min=0.24)
    _blend_both_sides(c43, x, y, z, nx, ny, nz, pl_scallop, z0=-0.82, z1=-0.38, y0=0.34, y1=0.66, nx_min=0.24)
    _blend_top_from_front(c43, x, y, z, ny, pl_43, x0=-0.30, x1=0.30, z_back=1.12, z_front=1.56, y_min=0.25, ny_min=0.30)
    _blend_top_from_front(c43, x, y, z, ny, pl_solar, x0=-0.26, x1=0.26, z_back=1.62, z_front=1.84, y_min=0.20, ny_min=0.25)
    _blend_top_from_front(c43, x, y, z, ny, pl_scallop, x0=-0.16, x1=0.16, z_back=0.22, z_front=0.48, y_min=0.80, ny_min=0.40)
    # FIRESTORM strictly on flat top of front fender crests (ny_min=0.68 prevents ANY side-fender bleed!)
    _blend_top_from_front(c43, x, y, z, ny, pl_fire, x0=0.58, x1=0.84, z_back=1.26, z_front=1.46, y_min=0.52, ny_min=0.68)
    _blend_top_from_front(c43, x, y, z, ny, pl_fire, x0=-0.84, x1=-0.58, z_back=1.26, z_front=1.46, y_min=0.52, ny_min=0.68)
    # UPRIGHT BOXER strip along left & right sides of rear engine deck (top at inner ax=0.35, bottom at outer ax=0.51!)
    for sgn in (+1.0, -1.0):
        dm = (ny > 0.35) & (z > -1.08) & (z < -0.34) & (x * sgn > 0.35) & (x * sgn < 0.51)
        H_d, W_d = pl_deck_boxer.shape[:2]
        _blend_plate(
            c43, dm, pl_deck_boxer,
            lambda _m=dm, _s=sgn: np.where(_s > 0, -0.34 - z[_m], z[_m] + 1.08) / 0.74 * (W_d - 1),
            lambda _m=dm, _s=sgn: (x[_m] * _s - 0.35) / 0.16 * (H_d - 1),
        )

    fn_gelb43 = "porsche917k_livree_gelb43.webp"
    _finalize_917k(c43, fn_gelb43)

    # ------------------------------------------------------------------
    # LIVERY 4C: BAY #22 (HELLBLAU / ORANGE DACH)
    # ------------------------------------------------------------------
    P_BLU = np.array([142.0, 197.0, 221.0], dtype=np.float32)
    P_BLU_HI = np.array([174.0, 218.0, 238.0], dtype=np.float32)
    P_BLU_DK = np.array([96.0, 148.0, 174.0], dtype=np.float32)
    M_ORG = np.array([239.0, 104.0, 36.0], dtype=np.float32)
    M_ORG_HI = np.array([252.0, 134.0, 62.0], dtype=np.float32)
    M_ORG_DK = np.array([186.0, 68.0, 16.0], dtype=np.float32)
    NAVY = np.array([20.0, 36.0, 68.0], dtype=np.float32)

    c22 = _paint_sheen(P_BLU, P_BLU_HI, P_BLU_DK, ny, len(x), seed=221)
    c22_org = _paint_sheen(M_ORG, M_ORG_HI, M_ORG_DK, ny, len(x), seed=222)

    # Iconic Orange Cabin Roof, A-pillars & Tapered Center Engine Cover (exact photo 6!)
    roof_org = (z > -0.18) & (z < 0.72) & (y > 0.65) & (ax < 0.62)
    eng_w = 0.44 - np.clip((-0.18 - z) / 1.70, 0.0, 1.0) * 0.10
    eng_org = (z <= -0.18) & (z > -1.94) & (y > 0.56) & (ax < eng_w)
    c22[roof_org | eng_org] = c22_org[roof_org | eng_org]
    _apply_917k_hardware(c22, with_louvers=False)

    pl_22 = _plate_roundel("22", d_px=420, num_size=268, kind="narrow", squish_x=0.84)
    pl_bay = _plate_bay_roundel(280)
    pl_bayboxer = _plate_text("BAY-BOXER", w=460, h=96, fg=(18, 22, 28, 255), kind="bold", size=58)

    # Exact geometric circles (0.50x0.50 m door roundel, 0.30x0.30 m BAY roundel!)
    _blend_both_sides(c22, x, y, z, nx, ny, nz, pl_22, z0=-0.04, z1=0.46, y0=0.22, y1=0.72, nx_min=0.24)
    _blend_both_sides(c22, x, y, z, nx, ny, nz, pl_bay, z0=-0.78, z1=-0.48, y0=0.33, y1=0.63, nx_min=0.24)
    # BAY-BOXER on side slopes of orange center engine cowling (exact photo 6!)
    for sgn in (+1.0, -1.0):
        em = (z > -1.05) & (z < -0.35) & (y > 0.62) & (y < 0.80) & (x * sgn > 0.28) & (x * sgn < 0.46)
        H_e, W_e = pl_bayboxer.shape[:2]
        _blend_plate(
            c22, em, pl_bayboxer,
            lambda _m=em, _s=sgn: np.where(_s > 0, -0.35 - z[_m], z[_m] + 1.05) / 0.70 * (W_e - 1),
            lambda _m=em: (0.80 - y[_m]) / 0.18 * (H_e - 1),
        )
    # Front nose: #22 roundel + BAY roundel ahead of it
    _blend_top_from_front(c22, x, y, z, ny, pl_22, x0=-0.36, x1=0.36, z_back=1.06, z_front=1.62, y_min=0.25, ny_min=0.30)
    _blend_top_from_front(c22, x, y, z, ny, pl_bay, x0=-0.18, x1=0.18, z_back=1.66, z_front=1.94, y_min=0.18, ny_min=0.25)

    fn_bay22 = "porsche917k_livree_bay22.webp"
    _finalize_917k(c22, fn_bay22)

    # ------------------------------------------------------------------
    # LIVERY 4D: BAY #42 (HELLBLAU / ORANGE STREIFEN)
    # ------------------------------------------------------------------
    c42 = _paint_sheen(P_BLU, P_BLU_HI, P_BLU_DK, ny, len(x), seed=421)
    c42_org = _paint_sheen(M_ORG, M_ORG_HI, M_ORG_DK, ny, len(x), seed=422)

    # Full lower front nose orange wrap + center roof/engine orange stripe + lower side orange sills (exact photo 7!)
    nose_org_edge = 0.30 + np.clip((z - 1.62) * 0.16, 0.0, 0.09) - np.clip(ax - 0.55, 0.0, 0.40) * 0.12
    nose_org = (z > 1.54) & (y < nose_org_edge)
    nose_pin = (z > 1.54) & (y >= nose_org_edge) & (y < nose_org_edge + 0.015)
    sill_org = (ax > 0.70) & (z > -0.94) & (z < 0.80) & (y < 0.315)
    sill_pin = (ax > 0.70) & (z > -0.94) & (z < 0.80) & (y >= 0.315) & (y < 0.330)
    ctr_org = (ny > 0.30) & (y > 0.58) & (z > -1.80) & (z < 0.74) & (ax < 0.185)
    ctr_pin = (ny > 0.30) & (y > 0.58) & (z > -1.80) & (z < 0.74) & (ax >= 0.185) & (ax < 0.200)

    c42[nose_org | sill_org | ctr_org] = c42_org[nose_org | sill_org | ctr_org]
    c42[nose_pin | sill_pin | ctr_pin] = NAVY
    _apply_917k_hardware(c42, with_louvers=False)

    pl_42 = _plate_roundel("42", d_px=420, num_size=268, kind="narrow", squish_x=0.84)
    # Exact geometric circles (0.48x0.48 m door roundel, 0.30x0.30 m BAY roundel — zero front-nose smear!)
    _blend_both_sides(c42, x, y, z, nx, ny, nz, pl_42, z0=-0.03, z1=0.45, y0=0.24, y1=0.72, nx_min=0.24)
    _blend_both_sides(c42, x, y, z, nx, ny, nz, pl_bay, z0=-0.78, z1=-0.48, y0=0.34, y1=0.64, nx_min=0.24)
    _blend_top_from_front(c42, x, y, z, ny, pl_42, x0=-0.36, x1=0.36, z_back=1.08, z_front=1.58, y_min=0.25, ny_min=0.30)
    _blend_top_from_front(c42, x, y, z, ny, pl_bay, x0=-0.18, x1=0.18, z_back=1.62, z_front=1.88, y_min=0.18, ny_min=0.25)

    fn_bay42 = "porsche917k_livree_bay42.webp"
    _finalize_917k(c42, fn_bay42)

    _update_auto_livree(cdir, "tx_body.webp", [
        {
            "id": "fuji05",
            "name": "Fuji #05 (Grün / Silber)",
            "tex": "porsche917k_livree_fuji05.webp",
            "vorschau": "vorschau.webp",
            "radTex": {"porsche917k_felge.webp": "porsche917k_felge_gold.webp"},
        },
        {
            "id": "salzburg23",
            "name": "Salzburg #23 (Rot / Weiß)",
            "tex": fn_salz23,
            "vorschau": "vorschau_salzburg23.webp",
            "radTex": {"porsche917k_felge.webp": rim_black_fn},
        },
        {
            "id": "gelb43",
            "name": "Solar #43 (Gelb / Rot)",
            "tex": fn_gelb43,
            "vorschau": "vorschau_gelb43.webp",
            "radTex": {"porsche917k_felge.webp": rim_black_fn},
        },
        {
            "id": "bay22",
            "name": "Bay #22 (Hellblau / Orange Dach)",
            "tex": fn_bay22,
            "vorschau": "vorschau_bay22.webp",
            "radTex": {"porsche917k_felge.webp": rim_black_fn},
        },
        {
            "id": "bay42",
            "name": "Bay #42 (Hellblau / Orange Streifen)",
            "tex": fn_bay42,
            "vorschau": "vorschau_bay42.webp",
            "radTex": {"porsche917k_felge.webp": rim_black_fn},
        },
    ])


# ===========================================================================
# 5. FMC GT4 (fmcgt4) — BAY #65 S (HELLBLAU / ORANGE)
# ===========================================================================

def _plate_s_class(w=190, h=270):
    """Crisp white-framed black S class plate right in front of door #65 (exact photo 8-10!)."""
    SS = 2
    W, H = w * SS, h * SS
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([int(6 * SS), int(6 * SS), W - int(6 * SS), H - int(6 * SS)],
                fill=(248, 250, 250, 255), outline=(22, 26, 30, 255), width=int(4 * SS))
    _text_centered(d, (int(12 * SS), int(10 * SS), W - int(12 * SS), H - int(10 * SS)), "S",
                   _font(int(210 * SS), "narrow"), (18, 20, 24, 255))
    return np.asarray(im.resize((w, h), Image.LANCZOS))


def build_fmcgt4():
    print("\n[5/5] Building fmcgt4 (bay65)...", flush=True)
    cdir = os.path.join(AUTOS, "fmcgt4")
    paint_tex = "sc-fmc-gt4.webp"
    orig_im = Image.open(os.path.join(cdir, paint_tex)).convert("RGB").resize((2048, 2048), Image.LANCZOS)
    orig_arr = np.asarray(orig_im, dtype=np.float32)
    orig_lum = 0.299 * orig_arr[:, :, 0] + 0.587 * orig_arr[:, :, 1] + 0.114 * orig_arr[:, :, 2]

    # ONLY paint exterior body shell & mirrors! Preserve glass, lights, grilles, intakes, exhaust, window trim!
    BODY_PARTS = {
        "SUNSHADE152_s_16",  # main body shell
        "SUNSHADE025_s_4",   # lower body & fenders
        "SUNSHADE148_s_7",   # exterior side mirrors
        "SUNSHADE137_s_1",   # lower front nose bumper
        "SUNSHADE138_s_0",   # lower front lip
        "SUNSHADE180_s_3",   # front hood outer flank
        "SUNSHADE006_s_3",   # hood scoop rim
        "SUNSHADE023_s_5",   # door sill / lower body side
        "SUNSHADE016_s_7",   # rear quarter outer trim
    }
    pos_map, nrm_map, part_map, _ = _raster_bake_car(
        cdir, paint_tex, size=2048, part_filter=lambda t: t["name"] in BODY_PARTS
    )
    # Protect top glass/interior/light UV zones on sc-fmc-gt4.webp (v < 0.33, headlight u < 0.23 & v < 0.52, taillight u in [0.25..0.38] & v in [0.31..0.44])
    yy, xx = np.mgrid[0:2048, 0:2048]
    u_px = xx / 2047.0
    v_px = yy / 2047.0
    keep_nonbody_uv = (
        (v_px < 0.33) |
        ((u_px < 0.23) & (v_px < 0.53)) |
        ((u_px > 0.25) & (u_px < 0.39) & (v_px > 0.31) & (v_px < 0.45)) |
        ((u_px > 0.90) & (v_px > 0.80))  # lower right engine texture box
    )
    # Also preserve bright silver hardware (fuel cap & rear engine bay louvers, excluding dark blue oval!)
    is_silver_hw = (orig_lum > 95.0) & (np.abs(orig_arr[:, :, 0] - orig_arr[:, :, 2]) < 22.0)

    valid = (part_map > 0) & (~keep_nonbody_uv) & (~is_silver_hw)
    p = pos_map[valid]
    n = nrm_map[valid]
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    nx, ny, nz = n[:, 0], n[:, 1], n[:, 2]
    ax = np.abs(x)

    BLU = np.array([135.0, 196.0, 222.0], dtype=np.float32)
    BLU_HI = np.array([168.0, 218.0, 240.0], dtype=np.float32)
    BLU_DK = np.array([92.0, 146.0, 174.0], dtype=np.float32)
    ORG = np.array([239.0, 95.0, 36.0], dtype=np.float32)
    ORG_HI = np.array([252.0, 126.0, 62.0], dtype=np.float32)
    ORG_DK = np.array([184.0, 62.0, 18.0], dtype=np.float32)
    NAVY = np.array([20.0, 34.0, 64.0], dtype=np.float32)

    c = _paint_sheen(BLU, BLU_HI, BLU_DK, ny, len(x), seed=651)
    c_org = _paint_sheen(ORG, ORG_HI, ORG_DK, ny, len(x), seed=652)

    # 1) Iconic Marigold Orange lower front nose wrap (exact photos 8 & 10!):
    #    Slopes smoothly upward from front wheel arch (z=1.55, y=0.38) across front nose below headlights (z>1.90, y<0.40)!
    nose_top_y = 0.415 - np.clip((1.88 - z) * 0.16, 0.0, 0.10)
    nose_org = (z > 1.54) & (y < nose_top_y)
    nose_pin = (z > 1.54) & (y >= nose_top_y) & (y < nose_top_y + 0.015)

    # 2) Center nose-to-roof-to-tail racing stripe with crisp dark navy pinstripe borders!
    #    Flares slightly wider at very front nose where it meets the orange front nose wrap!
    flare = np.clip((z - 1.78) * 0.55, 0.0, 0.12)
    hw_s = 0.165 + flare
    hw_p = hw_s + 0.016
    top_or_ends = (ny > 0.20) | (z > 1.85) | (z < -2.10)
    stripe_org = top_or_ends & (ax < hw_s) & (y > 0.22)
    stripe_pin = top_or_ends & (ax >= hw_s) & (ax < hw_p) & (y > 0.22)

    c[nose_org | stripe_org] = c_org[nose_org | stripe_org]
    c[(nose_pin | stripe_pin) & (~nose_org) & (~stripe_org)] = NAVY

    # Keep dark black rear fascia center around exhaust & taillights clean!
    rear_center_blk = (z < -2.18) & (nz < -0.45) & (y < 0.48) & (ax < 0.52)
    c[rear_center_blk] = np.array([18.0, 20.0, 24.0], dtype=np.float32)

    # 3) Decals for Bay #65 S (exact photos 8-10!)
    pl_65 = _plate_roundel("65", d_px=420, num_size=262, kind="narrow", squish_x=0.84)
    pl_s = _plate_s_class()
    pl_bay = _plate_bay_roundel(260)

    # Doors (BOTH sides):
    # - Exact circular #65 white roundel (0.52x0.52 m!) centered on door
    # - Crisp white-framed black S class plate right IN FRONT of #65
    # - Exact circular orange/white/navy BAY roundel (0.25x0.25 m!) right behind front wheel arch
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_65, z0=-0.29, z1=0.23, y0=0.13, y1=0.65, nx_min=0.25)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_s, z0=0.28, z1=0.56, y0=0.22, y1=0.56, nx_min=0.25)
    _blend_both_sides(c, x, y, z, nx, ny, nz, pl_bay, z0=0.59, z1=0.84, y0=0.45, y1=0.70, nx_min=0.22)

    # Hood: white #65 roundel centered over orange stripe (readable from front!)
    _blend_top_from_front(c, x, y, z, ny, pl_65, x0=-0.34, x1=0.34, z_back=1.08, z_front=1.68, y_min=0.35, ny_min=0.25)
    # Right rear deck ONLY: white #65 roundel (exact photo 9!)
    _blend_top_from_front(c, x, y, z, ny, pl_65, x0=-0.78, x1=-0.24, z_back=-2.02, z_front=-1.44, y_min=0.55, ny_min=0.30)

    canvas = orig_arr.copy()
    canvas[valid] = c
    canvas = _dilate_gutter(canvas, valid, iters=4)
    # Re-stamp protected non-body UV islands (glass, headlights, taillights, silver hardware) so dilation never bleeds into them!
    restore = keep_nonbody_uv | is_silver_hw
    canvas[restore] = orig_arr[restore]

    fn_bay65 = "fmcgt4_livree_bay65.webp"
    _save_webp(canvas, os.path.join(cdir, fn_bay65))

    _update_auto_livree(cdir, paint_tex, [
        {"id": "werk", "name": "Anthrazit (Werk)", "tex": "sc-fmc-gt4.webp", "vorschau": "vorschau.webp"},
        {"id": "bay65", "name": "Bay #65 S (Hellblau / Orange)", "tex": fn_bay65, "vorschau": "vorschau_bay65.webp"},
    ])


BUILDERS = {
    "vantagegte": build_vantagegte,
    "ferrari296gt3": build_ferrari296gt3,
    "v5r": build_v5r,
    "porsche917k": build_porsche917k,
    "fmcgt4": build_fmcgt4,
}


def main():
    t0 = time.time()
    args = [a for a in sys.argv[1:] if not a.startswith("-")]
    targets = args if args else list(BUILDERS.keys())
    for cid in targets:
        if cid not in BUILDERS:
            print(f"[WARN] Unknown car: {cid}", flush=True)
            continue
        BUILDERS[cid]()
    print(f"\nALL_LIVERIES_V2134_DONE in {time.time() - t0:.1f}s", flush=True)


if __name__ == "__main__":
    main()
