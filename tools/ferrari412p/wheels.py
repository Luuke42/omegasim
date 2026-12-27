#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Gran Turismo 7-grade 15" Campagnolo 5-Spoke Cast-Magnesium Wheels, 3-Ear Chrome
Rudge Knock-Off Spinners, 1967 Vintage Grooved Racing Tires, and Ventilated Girling
Brakes for the 1967 Ferrari 412P (ferrari412p) in Blender 5.3 / OmegaSim.

Reference calibration (1967 Ferrari 412P Chassis 0844 / 0848 / 0854):
  - NART #25 (weissblau): Warm satin bronze-gold Campagnolo 5-spoke star, NART
    sky-blue (#6CB4DF) deep-dish outer rim barrel, gleaming chrome 3-ear Rudge
    knock-off spinner, sky-blue tire sidewall pinstripe, crisp white curved
    "GOOD RACE" lettering & axle-neutral Le Mans stencil mark "412P · 15".
  - Scuderia Filipinetti #26 (rotblau): Vivid electric sky-blue (#2D9ED8) 5-spoke
    star AND outer rim barrel, gleaming chrome 3-ear Rudge knock-off spinner,
    electric-blue tire pinstripe, dual curved warm-white "GOOD RACE" markings.
  - Classic Rosso Corsa (rot): Warm satin gold/bronze (#B5944E) 5-spoke star,
    spun polished aluminum outer rim barrel, chrome 3-ear knock-off spinner,
    clean vintage rubber sidewall with understated curved "GOOD RACE" lettering.

Public API:
  - generate_wheel_textures(out_dir, tmp_dir) -> tuple[dict, dict]
  - build_wheels(mats, tex_files) -> list
"""
import math
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

try:
    import bpy
    import bmesh
    from mathutils import Vector
except ImportError:
    bpy = None
    bmesh = None
    Vector = None

try:
    from . import spec
except ImportError:
    import spec


# ---------------- Wheel Atlas 2x2 Quadrant Layout Constants ----------------
# Matches spec.wheel_quad_uv(qx, qy, u, v, margin=0.025):
#   Quadrant (0,0): Outer Tire Sidewall (radial ring r_uv in [0.275..0.490])
#                   + Inboard dark rubber core (r_uv <= 0.235)
#   Quadrant (1,0): Tire Tread Pattern (1967 vintage 5-groove racing tire, periodic in v)
#   Quadrant (0,1): Campagnolo 5-Spoke Star Magnesium (v in [0.00..0.68])
#                   + Gleaming Mirror Chrome Rudge Spinner (v in [0.74..1.00])
#   Quadrant (1,1): Rim Outer Barrel / Lip (v in [0.00..0.46])
#                   + Dark Inner Barrel (u<0.46, v in [0.50..0.68])
#                   + Cast-Alloy Girling Caliper (u>0.54, v in [0.50..0.68])
#                   + Turned Cast-Iron Ventilated Brake Rotor (v in [0.72..1.00])
WHEEL_MARGIN = 0.025
RIM_R = 0.186          # 15" Campagnolo rim bead seat radius (14.65" seat, outer rolled lip = 0.192 m)
R_ROTOR = 0.152        # 304 mm (12") ventilated cast-iron Girling brake rotor radius
N_WHEEL_SEG = 48       # Smooth 48-segment circumferential lathe for tires & rims


# ---------------- Font & Curved Sidewall Typography Helpers ----------------

def _load_font(size, bold=True, condensed=False):
    """Load a crisp TrueType font on Windows/Linux with clean fallback."""
    win_fonts = r"C:\Windows\Fonts"
    if condensed:
        candidates = [
            os.path.join(win_fonts, "bahnschrift.ttf"),
            os.path.join(win_fonts, "arialbd.ttf" if bold else "arial.ttf"),
            os.path.join(win_fonts, "segoeuib.ttf" if bold else "segoeui.ttf"),
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        ]
    else:
        candidates = [
            os.path.join(win_fonts, "arialbd.ttf" if bold else "arial.ttf"),
            os.path.join(win_fonts, "bahnschrift.ttf"),
            os.path.join(win_fonts, "verdanab.ttf" if bold else "verdana.ttf"),
            os.path.join(win_fonts, "segoeuib.ttf" if bold else "segoeui.ttf"),
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        ]
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size=int(round(size)))
            except Exception:
                continue
    return ImageFont.load_default()


def _draw_radial_chevron(canvas_rgba, cx, cy, radius, angle_deg, size_px, fill_rgba):
    """Draw a clean de-branded vintage geometric speed-chevron emblem along the tire arc."""
    pad = int(size_px * 2.2)
    tile = Image.new("RGBA", (pad * 2, pad * 2), (0, 0, 0, 0))
    td = ImageDraw.Draw(tile)
    s = float(size_px)
    # Minimalist symmetric double-chevron diamond (100% original non-trademark racing divider)
    diamond = [
        (pad, pad - s * 0.42),
        (pad + s * 0.52, pad),
        (pad, pad + s * 0.42),
        (pad - s * 0.52, pad),
    ]
    td.polygon(diamond, fill=fill_rgba)
    for side in (-1.0, 1.0):
        bar = [
            (pad + side * s * 0.64, pad - s * 0.14),
            (pad + side * s * 1.15, pad - s * 0.14),
            (pad + side * s * 1.04, pad + s * 0.14),
            (pad + side * s * 0.64, pad + s * 0.14),
        ]
        td.polygon(bar, fill=fill_rgba)
    rot = tile.rotate(-angle_deg, resample=Image.BICUBIC, expand=True)
    rad = math.radians(angle_deg)
    px = cx + radius * math.sin(rad)
    py = cy - radius * math.cos(rad)
    canvas_rgba.alpha_composite(rot, (int(round(px - rot.width * 0.5)), int(round(py - rot.height * 0.5))))


def _draw_curved_text(
    canvas_rgba,
    cx,
    cy,
    radius,
    text,
    center_deg,
    font,
    fill_rgba,
    tracking_px=12.0,
    italic_shear=0.14,
    divider_token="*",
    divider_size=26.0,
    stroke_px=0,
):
    """Render crisp anti-aliased curved text reading clockwise along a circular sidewall arc.

    Every glyph has its baseline toward (cx, cy) and its top pointing radially outward,
    matching authentic 1967 Le Mans sidewall lettering orientation.
    """
    dummy = ImageDraw.Draw(Image.new("RGBA", (8, 8)))
    items = []
    for ch in text:
        if ch == divider_token:
            items.append(("div", divider_size * 2.55, divider_size))
        elif ch == " ":
            sp_w = max(14.0, font.size * 0.34)
            items.append(("space", sp_w, font.size))
        else:
            bbox = dummy.textbbox((0, 0), ch, font=font, stroke_width=stroke_px)
            w_ch = max(10.0, float(bbox[2] - bbox[0]))
            h_ch = max(10.0, float(bbox[3] - bbox[1]))
            items.append(("char", w_ch, (bbox, h_ch, ch)))

    total_len = sum(it[1] for it in items) + tracking_px * max(0, len(items) - 1)
    total_deg = math.degrees(total_len / max(1.0, radius))
    cur_deg = center_deg - total_deg * 0.5

    for kind, adv_w, payload in items:
        mid_deg = cur_deg + math.degrees((adv_w * 0.5) / max(1.0, radius))
        if kind == "div":
            _draw_radial_chevron(canvas_rgba, cx, cy, radius, mid_deg, payload, fill_rgba)
        elif kind == "char":
            bbox, _h_ch, ch = payload
            gw = int(math.ceil(bbox[2] - bbox[0])) + 24
            gh = int(math.ceil(bbox[3] - bbox[1])) + 24
            pad = max(gw, gh) + 20
            glyph = Image.new("RGBA", (pad, pad), (0, 0, 0, 0))
            gd = ImageDraw.Draw(glyph)
            ox = (pad - (bbox[2] - bbox[0])) * 0.5 - bbox[0]
            oy = (pad - (bbox[3] - bbox[1])) * 0.5 - bbox[1]
            gd.text(
                (ox, oy),
                ch,
                font=font,
                fill=fill_rgba,
                stroke_width=stroke_px,
                stroke_fill=fill_rgba if stroke_px > 0 else None,
            )
            if abs(italic_shear) > 1e-4:
                # Subtle vintage racing slant
                dx_off = italic_shear * (pad * 0.5)
                glyph = glyph.transform(
                    glyph.size,
                    Image.AFFINE,
                    (1.0, italic_shear, -dx_off, 0.0, 1.0, 0.0),
                    resample=Image.BICUBIC,
                )
            rot = glyph.rotate(-mid_deg, resample=Image.BICUBIC, expand=True)
            rad = math.radians(mid_deg)
            px = cx + radius * math.sin(rad)
            py = cy - radius * math.cos(rad)
            canvas_rgba.alpha_composite(
                rot,
                (int(round(px - rot.width * 0.5)), int(round(py - rot.height * 0.5))),
            )
        cur_deg += math.degrees((adv_w + tracking_px) / max(1.0, radius))


# ---------------- 2048x2048 -> 1024x1024 Procedural Wheel Atlas Painter ----------------

def _paint_wheel_atlas(variant):
    """Paint a 2048x2048 wheel/tire PBR albedo atlas and downsample 2x (LANCZOS) to 1024x1024.

    variant in ('wheel_weissblau', 'wheel_rotblau', 'wheel_rot').
    """
    S = 2048
    Q = S // 2  # 1024 px per quadrant at 2x supersampling
    inner_span = Q * (1.0 - 2.0 * WHEEL_MARGIN)  # 972.8 px mapped to local [0..1]
    off_m = Q * WHEEL_MARGIN                      # 25.6 px margin

    def q_xy(qx, qy, u, v):
        return (qx * Q + off_m + u * inner_span, qy * Q + off_m + v * inner_span)

    atlas = Image.new("RGB", (S, S), (22, 23, 27))
    seed_off = {"wheel_weissblau": 0, "wheel_rotblau": 100, "wheel_rot": 200}[variant]

    # =========================================================================
    # QUADRANT (0,0) — TOP-LEFT: TIRE SIDEWALL (OUTER RING + INNER RUBBER CORE)
    # =========================================================================
    yy, xx = np.mgrid[0:Q, 0:Q].astype(np.float32)
    cx_q = cy_q = Q * 0.5
    dx = xx - cx_q
    dy = yy - cy_q
    rr_px = np.sqrt(dx * dx + dy * dy)
    r_uv = rr_px / inner_span  # Exact match to geometry's r_uv!
    ang_map = np.arctan2(dy, dx)

    # Multi-scale vulcanized vintage rubber grain
    rn_fine = spec.fbm_2d(Q, Q, (16, 48, 128), seed=412 + seed_off)
    rn_coarse = spec.fbm_2d(Q, Q, (6, 18), seed=413 + seed_off)

    # Subtle sidewall curvature sheen: rich deep satin-black vulcanized 1967 racing rubber!
    bulge_s = np.exp(-((r_uv - 0.375) / 0.095) ** 2)
    base_rub = 11.0 + 5.0 * bulge_s + 4.8 * (rn_fine - 0.5) + 2.4 * (rn_coarse - 0.5)

    # Concentric bias-ply sidewall molding ribs (authentic 1967 carcass rings!)
    rib_mask = (
        np.exp(-((r_uv - 0.292) / 0.0028) ** 2) * 3.8
        + np.exp(-((r_uv - 0.308) / 0.0022) ** 2) * 2.6
        + np.exp(-((r_uv - 0.468) / 0.0032) ** 2) * 3.4
        + np.exp(-((r_uv - 0.480) / 0.0024) ** 2) * 2.6
        - np.exp(-((r_uv - 0.285) / 0.0022) ** 2) * 3.4
        - np.exp(-((r_uv - 0.460) / 0.0022) ** 2) * 3.0
    )
    # Fine radial shoulder buttress notches near outer shoulder (r_uv in [0.468..0.498])
    shoulder_band = np.clip((r_uv - 0.468) / 0.012, 0.0, 1.0) * np.clip((0.505 - r_uv) / 0.012, 0.0, 1.0)
    shoulder_ticks = np.sin(ang_map * 96.0) * 2.2 * shoulder_band

    # Inner dark vulcanized core (r_uv < 0.25) for inboard tire sidewall (ZERO mirrored markings!)
    inner_core = np.clip((0.255 - r_uv) / 0.015, 0.0, 1.0)
    inner_ribs = np.sin(r_uv * 220.0) * 1.1 * inner_core
    lum_q00 = base_rub + rib_mask * (1.0 - inner_core) + shoulder_ticks + inner_ribs
    lum_q00 = lum_q00 * (1.0 - 0.14 * inner_core)

    q00_arr = np.stack([
        np.clip(lum_q00, 6, 255),
        np.clip(lum_q00 + 0.5, 6, 255),
        np.clip(lum_q00 + 2.0, 8, 255),
    ], axis=-1).astype(np.uint8)
    q00_img = Image.fromarray(q00_arr, "RGB").convert("RGBA")

    # Crisp sidewall graphics overlay (antialiased RGBA composited cleanly onto vulcanized rubber!)
    gfx = Image.new("RGBA", (Q, Q), (0, 0, 0, 0))
    gdr = ImageDraw.Draw(gfx)

    # Electric/sky-blue sidewall pinstripe ring on weissblau (#25) & rotblau (#26)
    if variant in ("wheel_weissblau", "wheel_rotblau"):
        r_stripe_px = 0.438 * inner_span  # Cleanly positioned near outer sidewall shoulder (Photos 5, 7, 11!)
        if variant == "wheel_weissblau":
            stripe_col = (74, 174, 232, 248)     # Crisp saturated NART sky-blue pinstripe (Photos 5 & 7!)
            stripe_w = 11
        else:
            stripe_col = (44, 166, 234, 246)     # Vivid electric sky-blue pinstripe (Photo 11!)
            stripe_w = 10
        # Subtle dark molded groove framing the inlaid blue rubber stripe
        for off_r in (-stripe_w * 0.62, stripe_w * 0.62):
            rr_g = r_stripe_px + off_r
            gdr.ellipse(
                [cx_q - rr_g, cy_q - rr_g, cx_q + rr_g, cy_q + rr_g],
                outline=(5, 6, 8, 190),
                width=3,
            )
        gdr.ellipse(
            [cx_q - r_stripe_px, cy_q - r_stripe_px, cx_q + r_stripe_px, cy_q + r_stripe_px],
            outline=stripe_col,
            width=stripe_w,
        )

    # Curved vintage "GOOD RACE" sidewall typography (100% DE-BRANDED — NEVER GOODYEAR/FIRESTONE!)
    r_text_px = 0.350 * inner_span  # Balanced dead-center between sky-blue rim lip & pinstripe!
    font_brand = _load_font(60, bold=True, condensed=False)
    font_chalk = _load_font(46, bold=False, condensed=True)

    if variant == "wheel_weissblau":
        # Crisp bright vintage racing white "GOOD * RACE" + axle-neutral 1967 Le Mans mark "412P · 15" opposite!
        _draw_curved_text(
            gfx, cx_q, cy_q, r_text_px,
            "GOOD*RACE",
            center_deg=18.0,
            font=font_brand,
            fill_rgba=(244, 246, 250, 246),
            tracking_px=13.0,
            italic_shear=0.18,
            divider_size=23.0,
            stroke_px=1,
        )
        # Axle-neutral 1967 Le Mans vintage chalk/stencil sidewall marking ("412P · 15") — accurate on both front & rear!
        _draw_curved_text(
            gfx, cx_q, cy_q, r_text_px * 1.01,
            "412P \u00b7 15",
            center_deg=198.0,
            font=font_chalk,
            fill_rgba=(236, 239, 244, 232),
            tracking_px=7.0,
            italic_shear=0.05,
            stroke_px=1,
        )
    elif variant == "wheel_rotblau":
        # Photo 11 (#26): Dual 180-deg warm vintage ivory-cream "GOOD * RACE" inside electric-blue pinstripe!
        for c_deg in (12.0, 192.0):
            _draw_curved_text(
                gfx, cx_q, cy_q, r_text_px,
                "GOOD*RACE",
                center_deg=c_deg,
                font=font_brand,
                fill_rgba=(234, 220, 184, 236),
                tracking_px=13.0,
                italic_shear=0.18,
                divider_size=24.0,
                stroke_px=1,
            )
    else:  # wheel_rot
        # Classic clean 1967 Ferrari Rosso Corsa vintage racing rubber (NO blue pinstripe; crisp understated GOOD RACE!)
        _draw_curved_text(
            gfx, cx_q, cy_q, r_text_px,
            "GOOD*RACE",
            center_deg=15.0,
            font=font_brand,
            fill_rgba=(226, 224, 214, 218),
            tracking_px=12.0,
            italic_shear=0.16,
            divider_size=22.0,
            stroke_px=1,
        )
        # Subtle vintage molded size code opposite ("5.50 - 15") in dark embossed slate-grey
        font_size_code = _load_font(34, bold=True, condensed=True)
        _draw_curved_text(
            gfx, cx_q, cy_q, r_text_px * 0.98,
            "5.50 - 15",
            center_deg=195.0,
            font=font_size_code,
            fill_rgba=(68, 70, 76, 175),
            tracking_px=8.0,
            italic_shear=0.0,
        )

    # Subtle authentic rubber-paint micro-texture modulation so lettering looks painted onto rubber!
    gfx_arr = np.array(gfx, dtype=np.float32)
    rub_mod = 0.88 + 0.14 * rn_fine
    gfx_arr[..., 3] = np.clip(gfx_arr[..., 3] * rub_mod, 0, 255)
    gfx_soft = Image.fromarray(gfx_arr.astype(np.uint8), "RGBA").filter(ImageFilter.GaussianBlur(radius=0.55))
    q00_img.alpha_composite(gfx_soft)
    atlas.paste(q00_img.convert("RGB"), (0, 0))

    # =========================================================================
    # QUADRANT (1,0) — TOP-RIGHT: 1967 VINTAGE GROOVED RACING TIRE TREAD
    # Periodic in v (y) across the inner mapped span [off_m .. Q - off_m] so
    # 4x circumferential tiling is 100% seamless with zero UV border bleed!
    # =========================================================================
    ty_grid, tx_grid = np.mgrid[0:Q, 0:Q].astype(np.float32)
    u_tr = (tx_grid - off_m) / inner_span  # across tire width [0..1]
    v_tr = (ty_grid - off_m) / inner_span  # circumferential phase (periodic mod 1.0!)

    # Tileable multi-scale rubber grain (periodic in v_tr!)
    v_phase = (v_tr % 1.0)
    # Build seamless v-periodic noise by tiling an integer-frequency fbm
    tn_raw = spec.fbm_2d(Q, Q, (16, 48, 128), seed=420 + seed_off)
    vi_idx = np.floor(v_phase * Q).astype(np.int32) % Q
    xi_idx = np.clip(tx_grid.astype(np.int32), 0, Q - 1)
    tn = tn_raw[vi_idx, xi_idx]

    # Subtle road-scrubbed sheen across center contact patch, rich deep black vintage rubber!
    crown_scrub = np.exp(-((u_tr - 0.5) / 0.38) ** 2)
    tread_lum = 12.5 + 5.5 * crown_scrub + 4.8 * (tn - 0.5)

    # 5 crisp longitudinal circumferential rain grooves (matching Photo 5 vintage Le Mans tread!)
    groove_centers = (0.20, 0.35, 0.50, 0.65, 0.80)
    for gc in groove_centers:
        dist_g = np.abs(u_tr - gc)
        trough = np.exp(-((dist_g / 0.0115) ** 4))
        edge_hi = np.exp(-(((dist_g - 0.016) / 0.0045) ** 2))
        tread_lum = tread_lum * (1.0 - 0.68 * trough) + 4.5 * edge_hi

    # Subtle periodic angled shoulder tread sipes & vintage water channels (8 repeats per v-tile!)
    n_rep = 8.0
    for side_s, u0, u1 in ((-1.0, 0.04, 0.19), (1.0, 0.81, 0.96)):
        in_sh = np.clip((u_tr - u0) / 0.015, 0.0, 1.0) * np.clip((u1 - u_tr) / 0.015, 0.0, 1.0)
        skew = (u_tr - (u0 if side_s < 0 else u1)) * side_s * 1.45
        wave = np.sin(2.0 * math.pi * (v_tr * n_rep + skew))
        sipe = np.clip((wave - 0.72) / 0.18, 0.0, 1.0) * in_sh
        tread_lum = tread_lum * (1.0 - 0.56 * sipe)

    # Staggered subtle inner-rib diagonal micro-sipes (16 repeats per v-tile!)
    for rib_c, slant in ((0.275, 0.9), (0.425, -0.9), (0.575, 0.9), (0.725, -0.9)):
        in_rib = np.clip((0.048 - np.abs(u_tr - rib_c)) / 0.012, 0.0, 1.0)
        swave = np.sin(2.0 * math.pi * (v_tr * 16.0 + (u_tr - rib_c) * slant))
        msipe = np.clip((swave - 0.84) / 0.12, 0.0, 1.0) * in_rib
        tread_lum = tread_lum * (1.0 - 0.36 * msipe)

    q10_arr = np.stack([
        np.clip(tread_lum, 5, 255),
        np.clip(tread_lum + 0.4, 5, 255),
        np.clip(tread_lum + 1.6, 6, 255),
    ], axis=-1).astype(np.uint8)
    atlas.paste(Image.fromarray(q10_arr, "RGB"), (Q, 0))

    # =========================================================================
    # QUADRANT (0,1) — BOTTOM-LEFT: CAMPAGNOLO 5-SPOKE STAR + CHROME SPINNER
    #   v_local in [0.00..0.68]: Cast-magnesium 5-spoke star (gold/bronze or sky-blue)
    #   v_local in [0.74..1.00]: Mirror polished chrome 3-ear Rudge knock-off spinner
    # =========================================================================
    mg_fine = spec.fbm_2d(Q, Q, (24, 64, 160), seed=430 + seed_off)
    mg_med = spec.fbm_2d(Q, Q, (8, 24), seed=431 + seed_off)
    v_q01 = (ty_grid - off_m) / inner_span
    u_q01 = (tx_grid - off_m) / inner_span

    # Subtle ambient shading gradient across star finish: brighter machined ribs near v=0.10,
    # slightly deeper cast bronze/blue in spoke web recesses near v=0.55
    recess_shade = 1.0 - 0.14 * np.clip((v_q01 - 0.25) / 0.38, 0.0, 1.0)

    if variant == "wheel_weissblau":
        # Rich burnished antique Campagnolo cast bronze-gold (Photos 5 & 7!)
        base_star = np.array([154.0, 114.0, 48.0], dtype=np.float32)
        grain_amp = 16.0
    elif variant == "wheel_rotblau":
        # Vivid electric sky-blue painted Campagnolo magnesium (#2D9ED8 — Photo 11!)
        base_star = np.array([36.0, 148.0, 212.0], dtype=np.float32)
        grain_amp = 9.0
    else:  # wheel_rot
        # Warm satin Ferrari Campagnolo gold/bronze (#B5944E!)
        base_star = np.array([176.0, 142.0, 72.0], dtype=np.float32)
        grain_amp = 16.0

    star_arr = np.zeros((Q, Q, 3), dtype=np.float32)
    micro_mag = (mg_fine - 0.5) * grain_amp + (mg_med - 0.5) * (grain_amp * 0.55)
    for c in range(3):
        star_arr[..., c] = base_star[c] * recess_shade + micro_mag * (0.85 if c == 2 else 1.0)

    # Bottom Chrome Band (v_local >= 0.72): Gleaming polished mirror chrome for 3-ear knock-off!
    ch_noise = spec.fbm_2d(Q, Q, (6, 20), seed=440 + seed_off)
    # Subtle anisotropic studio specular gradient so chrome sparkles vividly in both Cycles & WebGL
    aniso = 0.5 + 0.5 * np.sin(u_q01 * math.pi * 2.4 + v_q01 * 1.8)
    ch_lum = 228.0 + 18.0 * aniso + 10.0 * (ch_noise - 0.5)
    chrome_arr = np.stack([
        np.clip(ch_lum, 180, 254),
        np.clip(ch_lum + 2.0, 184, 255),
        np.clip(ch_lum + 7.0, 190, 255),
    ], axis=-1)

    chrome_blend = np.clip((v_q01 - 0.70) / 0.03, 0.0, 1.0)[..., None]
    q01_arr = np.clip(star_arr * (1.0 - chrome_blend) + chrome_arr * chrome_blend, 0, 255).astype(np.uint8)
    atlas.paste(Image.fromarray(q01_arr, "RGB"), (0, Q))

    # =========================================================================
    # QUADRANT (1,1) — BOTTOM-RIGHT: RIM OUTER BARREL/LIP + INNER BARREL + CALIPER + BRAKE ROTOR
    #   v_local in [0.00..0.46]: Rim outer barrel & rolled bead lip
    #   v_local in [0.50..0.68]: Left (u<0.48) dark inner barrel; Right (u>0.52) Girling alloy caliper
    #   v_local in [0.72..1.00]: Turned cast-iron ventilated brake rotor disc
    # =========================================================================
    u_q11 = (tx_grid - off_m) / inner_span
    v_q11 = (ty_grid - off_m) / inner_span

    # Circumferential lathe-spun streaks (horizontal lines along u, fine variation along v!)
    lathe_1d = spec.fbm_2d(Q, 32, (16, 64, 160), seed=450 + seed_off).mean(axis=1, keepdims=True)
    lathe_2d = np.repeat(lathe_1d, Q, axis=1)
    lip_micro = spec.fbm_2d(Q, Q, (12, 40), seed=451 + seed_off)

    # Outer lip highlight near v = 0.14, subtle inner dish depth shading toward v = 0.42
    # Multiply luminance cleanly so sky-blue hues keep full saturation under AgX lighting!
    lip_hi = 1.0 + 0.08 * np.exp(-((v_q11 - 0.15) / 0.09) ** 2)
    dish_shade = (1.0 - 0.20 * np.clip((v_q11 - 0.22) / 0.22, 0.0, 1.0)) * lip_hi

    if variant == "wheel_weissblau":
        # Authentic NART sky-blue outer rim barrel (#6CB4DF — Photos 5 & 7!)
        base_lip = np.array([104.0, 178.0, 222.0], dtype=np.float32)
        lip_arr = np.zeros((Q, Q, 3), dtype=np.float32)
        for c in range(3):
            lip_arr[..., c] = (
                base_lip[c] * dish_shade
                + 8.0 * (lip_micro - 0.5)
                + 5.0 * (lathe_2d - 0.5)
            )
    elif variant == "wheel_rotblau":
        # Vivid electric sky-blue outer rim barrel (#2D9ED8 — Photo 11!)
        base_lip = np.array([38.0, 150.0, 214.0], dtype=np.float32)
        lip_arr = np.zeros((Q, Q, 3), dtype=np.float32)
        for c in range(3):
            lip_arr[..., c] = (
                base_lip[c] * dish_shade
                + 8.0 * (lip_micro - 0.5)
                + 5.0 * (lathe_2d - 0.5)
            )
    else:  # wheel_rot
        # Spun polished bare aluminum outer rim barrel & lip!
        al_lum = 216.0 * dish_shade + 16.0 * (lathe_2d - 0.5) + 8.0 * (lip_micro - 0.5)
        lip_arr = np.stack([
            np.clip(al_lum, 130, 250),
            np.clip(al_lum + 3.0, 134, 252),
            np.clip(al_lum + 8.0, 140, 255),
        ], axis=-1)

    # Middle Band (v in [0.48..0.70]): Dark inner barrel (left) + Girling cast-alloy caliper (right)
    # Identical across all 3 liveries so static brake calipers always look authentic!
    mid_n = spec.fbm_2d(Q, Q, (18, 64), seed=460)
    dark_barrel_lum = 14.0 + 7.0 * mid_n
    dark_barrel_arr = np.stack([dark_barrel_lum, dark_barrel_lum + 0.5, dark_barrel_lum + 1.8], axis=-1)

    # Cast dark anodized aluminum Girling 4-piston caliper (subtle cooling fin ribs + cast grain)
    cal_rib = np.sin(u_q11 * 110.0) * 5.0
    cal_lum = 64.0 + 16.0 * (mid_n - 0.5) + cal_rib
    caliper_arr = np.stack([cal_lum, cal_lum + 2.0, cal_lum + 5.5], axis=-1)

    cal_side = np.clip((u_q11 - 0.49) / 0.02, 0.0, 1.0)[..., None]
    mid_arr = dark_barrel_arr * (1.0 - cal_side) + caliper_arr * cal_side

    # Bottom Band (v >= 0.70): Turned Cast-Iron Ventilated Brake Rotor Disc
    # Realistic dark cast-iron gunmetal swept face so bronze/blue star & chrome spinner pop vividly!
    rotor_v = np.clip((v_q11 - 0.74) / 0.24, 0.0, 1.0)
    score_hi = np.sin(rotor_v * math.pi * 34.0) * 11.0 + np.sin(rotor_v * math.pi * 88.0) * 5.5
    sweep_u = np.sin(u_q11 * math.pi * 24.0) * 4.5
    hat_fade = np.clip((rotor_v - 0.14) / 0.08, 0.0, 1.0)
    rot_lum = (44.0 * (1.0 - hat_fade) + (102.0 + score_hi + sweep_u) * hat_fade) + 10.0 * (mid_n - 0.5)
    rotor_arr = np.stack([
        np.clip(rot_lum, 26, 165),
        np.clip(rot_lum + 1.5, 28, 168),
        np.clip(rot_lum + 4.0, 30, 172),
    ], axis=-1)

    # Composite Quadrant (1,1) bands cleanly with sharp mip-safe transitions
    m_mid = np.clip((v_q11 - 0.47) / 0.02, 0.0, 1.0)[..., None]
    m_rot = np.clip((v_q11 - 0.70) / 0.02, 0.0, 1.0)[..., None]
    q11_arr = lip_arr * (1.0 - m_mid) + mid_arr * (m_mid * (1.0 - m_rot)) + rotor_arr * m_rot
    atlas.paste(Image.fromarray(np.clip(q11_arr, 0, 255).astype(np.uint8), "RGB"), (Q, Q))

    # 2x LANCZOS downsample 2048x2048 -> 1024x1024 for razor-sharp antialiasing!
    return atlas.resize((1024, 1024), Image.LANCZOS)


def generate_wheel_textures(out_dir, tmp_dir):
    """Generates all 3 1024x1024 (2x supersampled from 2048x2048!) wheel/tire textures:
       - ferrari412p_wheel_weissblau.webp (gold/bronze 5-spoke center + sky-blue #6CB4DF outer rim barrel + blue tire pinstripe + GOOD RACE + 412P · 15)
       - ferrari412p_wheel_rotblau.webp   (vivid electric sky-blue #2D9ED8 5-spoke center AND rim barrel + blue tire pinstripe + GOOD RACE)
       - ferrari412p_wheel_rot.webp       (warm satin gold/bronze #B5944E 5-spoke center + polished aluminum outer rim barrel + clean vintage rubber)
    Returns (webp_filenames_dict, tmp_png_paths_dict) with keys 'wheel_weissblau', 'wheel_rotblau', 'wheel_rot'."""
    os.makedirs(out_dir, exist_ok=True)
    os.makedirs(tmp_dir, exist_ok=True)

    webp_files = {}
    tmp_pngs = {}
    for key in ("wheel_weissblau", "wheel_rotblau", "wheel_rot"):
        fname = spec.TEX_FILES[key]
        img = _paint_wheel_atlas(key)

        webp_path = os.path.join(out_dir, fname)
        img.convert("RGB").save(webp_path, "WEBP", quality=92, method=6)
        webp_files[key] = fname

        png_path = os.path.join(tmp_dir, f"{key}.png")
        img.convert("RGB").save(png_path, "PNG")
        tmp_pngs[key] = png_path

    return webp_files, tmp_pngs


# ---------------- BMesh Wheel & Brake Geometry Helpers ----------------

def _q_uv(qx, qy, u, v):
    return spec.wheel_quad_uv(qx, qy, u, v, margin=WHEEL_MARGIN)


def _add_lathe_closed(bm, uv_layer, cx, cy, cz, sx_out, profile_pts, n_seg, uv_fn, mat_idx_fn=None, smooth_fn=None):
    """Revolve a closed profile [(x_local, r_local), ...] around the wheel X-axis (48-seg watertight solid)."""
    np_p = len(profile_pts)
    verts = []
    for k in range(n_seg):
        ang = 2.0 * math.pi * k / n_seg
        ca = math.cos(ang)
        sa = math.sin(ang)
        ring = []
        for (px, pr) in profile_pts:
            # Angle parameterized cleanly around (cy, cz): +Y = cos(ang), +Z = sin(ang)
            wx = cx + sx_out * px
            wy = cy + pr * ca
            wz = cz + pr * sa
            ring.append(bm.verts.new(spec.to_bl((wx, wy, wz))))
        verts.append(ring)

    faces = []
    for k in range(n_seg):
        kn = (k + 1) % n_seg
        for j in range(np_p):
            jn = (j + 1) % np_p
            v00, v10, v11, v01 = verts[k][j], verts[kn][j], verts[kn][jn], verts[k][jn]
            try:
                f = bm.faces.new((v00, v10, v11, v01))
            except ValueError:
                continue
            f.smooth = True if smooth_fn is None else smooth_fn(j)
            f.material_index = 0 if mat_idx_fn is None else mat_idx_fn(j)
            if uv_layer is not None and uv_fn is not None:
                uvs = [
                    uv_fn(k, j, n_seg, np_p),
                    uv_fn(k + 1, j, n_seg, np_p),
                    uv_fn(k + 1, j + 1, n_seg, np_p),
                    uv_fn(k, j + 1, n_seg, np_p),
                ]
                for lp, uvc in zip(f.loops, uvs):
                    lp[uv_layer].uv = uvc
            faces.append(f)
    return faces


def _add_manifold_loft(bm, uv_layer, rings, uv_fn, cap_start=True, cap_end=True, smooth=True, mat_idx=0):
    """Watertight manifold loft with triangle-fan end caps sharing ring vertices (100% clean recalc_normals!)."""
    nr = len(rings)
    if nr < 2:
        return []
    ns = len(rings[0])
    v_rings = [[bm.verts.new(spec.to_bl(p)) for p in r] for r in rings]
    faces = []

    for ir in range(nr - 1):
        r0, r1 = v_rings[ir], v_rings[ir + 1]
        for j in range(ns):
            jn = (j + 1) % ns
            try:
                f = bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
            except ValueError:
                continue
            f.smooth = smooth
            f.material_index = mat_idx
            if uv_layer is not None and uv_fn is not None:
                uvs = [
                    uv_fn(ir, j, nr, ns),
                    uv_fn(ir, j + 1, nr, ns),
                    uv_fn(ir + 1, j + 1, nr, ns),
                    uv_fn(ir + 1, j, nr, ns),
                ]
                for lp, uvc in zip(f.loops, uvs):
                    lp[uv_layer].uv = uvc
            faces.append(f)

    if cap_start and ns >= 3:
        c0 = sum((v.co for v in v_rings[0]), Vector((0.0, 0.0, 0.0))) / ns
        vc = bm.verts.new(c0)
        uv_c = uv_fn(0, ns * 0.5, nr, ns) if uv_fn else (0.5, 0.5)
        for j in range(ns):
            jn = (j + 1) % ns
            try:
                f = bm.faces.new((vc, v_rings[0][jn], v_rings[0][j]))
            except ValueError:
                continue
            f.smooth = False
            f.material_index = mat_idx
            if uv_layer is not None and uv_fn is not None:
                for lp, uvc in zip(f.loops, (uv_c, uv_fn(0, j + 1, nr, ns), uv_fn(0, j, nr, ns))):
                    lp[uv_layer].uv = uvc
            faces.append(f)

    if cap_end and ns >= 3:
        c1 = sum((v.co for v in v_rings[-1]), Vector((0.0, 0.0, 0.0))) / ns
        vc = bm.verts.new(c1)
        uv_c = uv_fn(nr - 1, ns * 0.5, nr, ns) if uv_fn else (0.5, 0.5)
        for j in range(ns):
            jn = (j + 1) % ns
            try:
                f = bm.faces.new((vc, v_rings[-1][j], v_rings[-1][jn]))
            except ValueError:
                continue
            f.smooth = False
            f.material_index = mat_idx
            if uv_layer is not None and uv_fn is not None:
                for lp, uvc in zip(f.loops, (uv_c, uv_fn(nr - 1, j, nr, ns), uv_fn(nr - 1, j + 1, nr, ns))):
                    lp[uv_layer].uv = uvc
            faces.append(f)

    return faces


def _build_tire_mesh(cx, cy, cz, sx_out, rad, wid):
    """Build a watertight 48-segment 1967 tall-sidewall rounded-shoulder racing tire BMesh.

    UV mapping:
      - Inboard sidewall (j in 0..7):  Quadrant (0,0) inner dark-rubber disk (r_uv <= 0.22)
      - Tread crown      (j in 7..17): Quadrant (1,0) 4x seamless circumferential repeat
      - Outboard sidewall(j in 17..24):Quadrant (0,0) distortion-free polar ring (r_uv in [0.275..0.490])
        with exact right-reading handedness on BOTH Left (+X) and Right (-X) wheels!
    """
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    hw = wid * 0.5
    h_sw = rad - RIM_R  # Tall chunky vintage sidewall height (~0.102 m front, ~0.134 m rear!)

    # 25 outer profile stations + 1 concealed inner bead-closing station = 26 closed manifold loop!
    # Index layout:
    #   0..7   : Inboard bead -> bulging inboard sidewall -> inboard tread shoulder
    #   7..17  : Vintage rounded-shoulder wide racing tread crown
    #   17..24 : Outboard tread shoulder -> lush bulging outboard sidewall -> outboard bead lip
    #   25     : Concealed inner tire carcass floor (closes torus cleanly inside rim barrel!)
    prof = [
        # Inboard bead & sidewall (j = 0..7)
        (-hw * 0.820, RIM_R * 0.975),                 # 0: inboard bead tuck
        (-hw * 0.875, RIM_R * 1.018),                 # 1: inboard bead protector
        (-hw * 0.915, RIM_R + h_sw * 0.12),           # 2
        (-hw * 0.968, RIM_R + h_sw * 0.30),           # 3
        (-hw * 0.995, RIM_R + h_sw * 0.52),           # 4: max inboard bulge
        (-hw * 0.975, RIM_R + h_sw * 0.76),           # 5
        (-hw * 0.915, rad * 0.954),                   # 6: vintage rounded shoulder
        (-hw * 0.820, rad * 0.985),                   # 7: tread inner edge (u_tread = 0.0)
        # Vintage gently-crowned tread (j = 8..17)
        (-hw * 0.690, rad * 0.9940),                  # 8
        (-hw * 0.520, rad * 0.9978),                  # 9
        (-hw * 0.340, rad * 0.9994),                  # 10
        (-hw * 0.170, rad * 0.9999),                  # 11
        ( 0.000,      rad * 1.0000),                  # 12: tread crown apex
        ( hw * 0.170, rad * 0.9999),                  # 13
        ( hw * 0.340, rad * 0.9994),                  # 14
        ( hw * 0.520, rad * 0.9978),                  # 15
        ( hw * 0.690, rad * 0.9940),                  # 16
        ( hw * 0.820, rad * 0.985),                   # 17: tread outer edge (u_tread = 1.0)
        # Outboard sidewall (j = 18..24) — mapped radially to Quadrant (0,0) outer ring!
        ( hw * 0.915, rad * 0.954),                   # 18: outer rounded shoulder
        ( hw * 0.975, RIM_R + h_sw * 0.76),           # 19
        ( hw * 0.995, RIM_R + h_sw * 0.52),           # 20: max outboard sidewall bulge
        ( hw * 0.968, RIM_R + h_sw * 0.30),           # 21
        ( hw * 0.915, RIM_R + h_sw * 0.12),           # 22
        ( hw * 0.875, RIM_R * 1.018),                 # 23: outer bead protector rib
        ( hw * 0.820, RIM_R * 0.975),                 # 24: outer bead tuck behind sky-blue flange
        # Concealed inner carcass bridge closing the torus manifold cleanly above inner barrel wall
        ( 0.000,      RIM_R * 0.974),                 # 25
    ]

    np_p = len(prof)
    n_seg = N_WHEEL_SEG
    tread_repeats = 4  # Exact divisor of 48 -> 12 segments per repeat!
    segs_per_rep = n_seg // tread_repeats

    # Pre-create 48x26 vertex grid
    vgrid = []
    for k in range(n_seg):
        ang = 2.0 * math.pi * k / n_seg
        ca = math.cos(ang)  # +Y (up)
        sa = math.sin(ang)  # +Z (front)
        ring = []
        for (px, pr) in prof:
            ring.append(bm.verts.new(spec.to_bl((cx + sx_out * px, cy + pr * ca, cz + pr * sa))))
        vgrid.append(ring)

    r_sw_in = RIM_R * 1.012
    r_sw_out = rad * 0.985

    def _sidewall_polar_uv(k_idx, r_val, outer=True):
        """Seamless right-handed polar UV in Quadrant (0,0) (ZERO seam, NEVER mirrored on L or R!)."""
        ang = 2.0 * math.pi * (k_idx % n_seg) / n_seg
        # Standing outside wheel looking at face:
        #   screen_up    = +cos(ang) (+Y)
        #   screen_right = -sx_out * sin(ang) (-Z on Left wheel, +Z on Right wheel!)
        scr_up = math.cos(ang)
        scr_right = -sx_out * math.sin(ang)
        s_norm = spec.clamp((r_val - r_sw_in) / max(1e-5, r_sw_out - r_sw_in), 0.0, 1.0)
        if outer:
            r_uv = 0.275 + 0.215 * s_norm
        else:
            r_uv = 0.06 + 0.16 * s_norm
        u_loc = 0.5 + r_uv * scr_right
        v_loc = 0.5 - r_uv * scr_up
        return _q_uv(0, 0, u_loc, v_loc)

    for k in range(n_seg):
        kn = (k + 1) % n_seg
        rep_k0 = (k % segs_per_rep) / float(segs_per_rep)
        rep_k1 = ((k % segs_per_rep) + 1) / float(segs_per_rep)
        for j in range(np_p):
            jn = (j + 1) % np_p
            try:
                f = bm.faces.new((vgrid[k][j], vgrid[kn][j], vgrid[kn][jn], vgrid[k][jn]))
            except ValueError:
                continue
            f.smooth = True
            f.material_index = 0

            if 7 <= j <= 16:
                # Tread crown -> Quadrant (1,0) periodic 4x around circumference!
                u0 = (j - 7) / 10.0
                u1 = (j + 1 - 7) / 10.0
                uvs = [
                    _q_uv(1, 0, u0, rep_k0),
                    _q_uv(1, 0, u0, rep_k1),
                    _q_uv(1, 0, u1, rep_k1),
                    _q_uv(1, 0, u1, rep_k0),
                ]
            elif 17 <= j <= 23:
                # Outboard tire sidewall -> Quadrant (0,0) outer radial ring!
                r0, r1 = prof[j][1], prof[jn][1]
                uvs = [
                    _sidewall_polar_uv(k, r0, outer=True),
                    _sidewall_polar_uv(k + 1, r0, outer=True),
                    _sidewall_polar_uv(k + 1, r1, outer=True),
                    _sidewall_polar_uv(k, r1, outer=True),
                ]
            else:
                # Inboard tire sidewall & concealed carcass floor -> Quadrant (0,0) inner dark rubber core!
                r0, r1 = prof[j][1], prof[jn][1]
                uvs = [
                    _sidewall_polar_uv(k, r0, outer=False),
                    _sidewall_polar_uv(k + 1, r0, outer=False),
                    _sidewall_polar_uv(k + 1, r1, outer=False),
                    _sidewall_polar_uv(k, r1, outer=False),
                ]
            for lp, uvc in zip(f.loops, uvs):
                lp[uv].uv = uvc

    return bm


def _build_campagnolo_rim_and_rotor_mesh(cx, cy, cz, sx_out, wid, dish_depth, is_rear):
    """Build the 15" Campagnolo 5-Spoke Cast-Magnesium Rim, Deep-Dish Stepped Barrel,
    3-Ear Gleaming Chrome Rudge Knock-Off Spinner, 5 Drive-Pin Bosses, Valve Stem,
    and Ventilated Cast-Iron Brake Rotor Disc inside a single multi-material BMesh.

    Material indices:
      0 -> mats['rim_lip']    (Stepped outer barrel & rolled lip, inner dark barrel, brake rotor)
      1 -> mats['rim_star']   (Sculpted concave 5-spoke Campagnolo magnesium star spider & bosses)
      2 -> mats['rim_chrome'] (Gleaming 3-ear Rudge knock-off spinner, drive-pin caps, valve stem)
    """
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    hw = wid * 0.5
    n_seg = N_WHEEL_SEG

    lip_x = hw * 0.880            # Rolled outer rim flange axial plane (tucked nicely inside tire bulge!)
    dish_x = lip_x - dish_depth   # Campagnolo star spider seating plane (deep on rear, medium on front!)
    inner_x = -hw * 0.840         # Inboard rim bead flange plane

    # -------------------------------------------------------------------------
    # 1. WATERTIGHT 48-SEG DEEP-DISH STEPPED RIM BARREL & ROLLED FLANGE (mat_idx=0)
    #    Outer lip + visible stepped sky-blue/aluminum dish -> Quadrant (1,1) v in [0.06..0.40]
    #    Deep inboard barrel behind spider -> Quadrant (1,1) dark barrel u in [0.08..0.40], v in [0.55..0.63]
    # -------------------------------------------------------------------------
    # Closed cross-section walking around outer rolled lip -> visible stepped dish ->
    # inner drum wall -> inboard bead flange -> concealed tire-well backside -> back to outer bead!
    barrel_prof = [
        # Visible outer lip & deep stepped dish (j = 0..10 -> bright painted sky-blue / spun alu!)
        (lip_x - 0.016,        RIM_R * 0.990, 0.08, True),   # 0: outer bead seat behind tire lip
        (lip_x - 0.002,        RIM_R * 1.018, 0.10, True),   # 1: outer flange shoulder rise
        (lip_x + 0.008,        RIM_R * 1.032, 0.14, True),   # 2: plump rolled outer lip crest
        (lip_x + 0.010,        RIM_R * 1.014, 0.16, True),   # 3: outer lip front face
        (lip_x + 0.005,        RIM_R * 0.985, 0.19, True),   # 4: outer lip inner roll
        (lip_x - 0.008,        RIM_R * 0.946, 0.23, True),   # 5: outer dish bevel
        (dish_x + dish_depth * 0.52, RIM_R * 0.885, 0.28, True),  # 6: sweeping stepped dish cone
        (dish_x + dish_depth * 0.34, RIM_R * 0.865, 0.32, True),  # 7: Campagnolo machined step shelf
        (dish_x + 0.014,       RIM_R * 0.818, 0.36, True),   # 8: inner conical funnel to spider
        (dish_x + 0.006,       RIM_R * 0.778, 0.39, True),   # 9: crisp seat collar framing 5-spoke star!
        (dish_x - 0.012,       RIM_R * 0.775, 0.40, True),   # 10: inner spider register lip
        # Dark shadowed inner barrel drum behind the spokes (j = 11..19 -> dark inner barrel!)
        # Opens cleanly to r = RIM_R * 0.945 (0.1758 m) behind star for generous rotor & Girling caliper clearance!
        (dish_x - 0.020,       RIM_R * 0.870, 0.58, False),  # 11: inner drum transition behind star
        (dish_x - 0.028,       RIM_R * 0.945, 0.58, False),  # 12: wide inner barrel drum clearing Girling caliper!
        (inner_x + 0.026,      RIM_R * 0.945, 0.58, False),  # 13: deep inboard barrel wall
        (inner_x + 0.008,      RIM_R * 0.962, 0.58, False),  # 14: inboard bead step
        (inner_x - 0.006,      RIM_R * 1.005, 0.58, False),  # 15: inboard rolled bead lip
        (inner_x + 0.012,      RIM_R * 1.005, 0.58, False),  # 16: inboard tire-well backside
        (inner_x + 0.026,      RIM_R * 0.972, 0.58, False),  # 17: concealed backside drum
        (dish_x,               RIM_R * 0.972, 0.58, False),  # 18: concealed backside mid
        (lip_x - 0.022,        RIM_R * 0.972, 0.58, False),  # 19: closes watertight to point 0!
    ]

    b_pts = [(p[0], p[1]) for p in barrel_prof]

    def _barrel_uv(k, j, ns, np_p):
        p = barrel_prof[j % np_p]
        u_wrap = 0.08 + 0.84 * ((k % ns) / float(ns))
        if p[3]:
            return _q_uv(1, 1, u_wrap, p[2])
        return _q_uv(1, 1, 0.10 + 0.28 * ((k % ns) / float(ns)), 0.58)

    _add_lathe_closed(
        bm, uv, cx, cy, cz, sx_out, b_pts, n_seg,
        uv_fn=_barrel_uv,
        mat_idx_fn=lambda j: 0,
        smooth_fn=lambda j: True,
    )

    # -------------------------------------------------------------------------
    # 2. SCULPTED CONCAVE CAMPAGNOLO 5-SPOKE CAST-MAGNESIUM STAR SPIDER (mat_idx=1)
    #    Mapped cleanly into Quadrant (0,1) v in [0.08..0.58] (safe mip buffer from chrome!)
    # -------------------------------------------------------------------------
    def _uv_star(u_loc, v_loc):
        return _q_uv(0, 1, spec.clamp(u_loc, 0.06, 0.94), spec.clamp(v_loc, 0.08, 0.58))

    # 2a. Outer Cast-Magnesium Mounting Ring seated flush inside sky-blue barrel step (r = 0.141..0.153 m)
    ring_prof = [
        (dish_x - 0.018, RIM_R * 0.790),
        (dish_x + 0.002, RIM_R * 0.790),
        (dish_x + 0.011, RIM_R * 0.774),
        (dish_x + 0.012, RIM_R * 0.742),
        (dish_x + 0.005, RIM_R * 0.722),
        (dish_x - 0.016, RIM_R * 0.722),
        (dish_x - 0.020, RIM_R * 0.756),
    ]
    _add_lathe_closed(
        bm, uv, cx, cy, cz, sx_out, ring_prof, n_seg,
        uv_fn=lambda k, j, ns, np_p: _uv_star((k % ns) / float(ns), 0.18 + 0.25 * (j / float(np_p))),
        mat_idx_fn=lambda j: 1,
    )

    # 2b. Recessed Concave Central Hub Dish & Stepped Spindle Collar (r = 0.032..0.070 m)
    hub_prof = [
        (dish_x - 0.022, RIM_R * 0.365),
        (dish_x + 0.004, RIM_R * 0.365),
        (dish_x + 0.010, RIM_R * 0.335),
        (dish_x + 0.002, RIM_R * 0.295),
        (dish_x - 0.004, RIM_R * 0.235),
        (dish_x + 0.004, RIM_R * 0.195),
        (dish_x + 0.004, RIM_R * 0.145),
        (dish_x - 0.022, RIM_R * 0.145),
    ]
    _add_lathe_closed(
        bm, uv, cx, cy, cz, sx_out, hub_prof, 36,
        uv_fn=lambda k, j, ns, np_p: _uv_star((k % ns) / float(ns), 0.24 + 0.26 * (j / float(np_p))),
        mat_idx_fn=lambda j: 1,
    )

    # 2c. 5 Sculpted Tapered Campagnolo Cast-Magnesium Star Spokes!
    #     Authentic Ferrari 412P star profile (Photo 7):
    #     - Broad muscular root at hub dish -> graceful waist -> smooth flared gusset into outer ring
    #     - Subtle concave sweep (recessed at hub, arching gently outward toward outer star rim)
    #     - Sculpted 10-point beveled cross-section with raised cast side border flanges &
    #       pronounced raised central structural spine ridge!
    star_phase = 0.22 if not is_rear else 0.54

    def _spoke_section(r_val, hw_sp, x_back, x_front, edge_lip_h, center_ridge_h, ca, sa):
        """10-point sculpted beveled Campagnolo spoke cross-section in OmegaSim coords."""
        # Tangent perpendicular to radial direction (ca, sa) in (Y, Z) plane
        ty, tz = -sa, ca
        # Local (t_offset, x_local) pairs walking CCW around the sculpted spoke section:
        #   - Raised beveled edge flanges at +-0.86*hw_sp
        #   - Subtle recessed cast channels at +-0.42*hw_sp
        #   - Raised central structural ridge at t = 0.0
        sec_2d = [
            (-hw_sp * 0.94, x_back + 0.003),                       # back-left chamfer
            (-hw_sp * 0.65, x_back),                               # back flat left
            ( hw_sp * 0.65, x_back),                               # back flat right
            ( hw_sp * 0.94, x_back + 0.003),                       # back-right chamfer
            ( hw_sp * 1.00, x_front - 0.004),                      # right flank bevel
            ( hw_sp * 0.84, x_front + edge_lip_h),                 # right raised cast border lip!
            ( hw_sp * 0.44, x_front - 0.0015),                     # right subtle cast recess channel
            ( 0.00,         x_front + center_ridge_h),             # central Campagnolo structural ridge!
            (-hw_sp * 0.44, x_front - 0.0015),                     # left subtle cast recess channel
            (-hw_sp * 0.84, x_front + edge_lip_h),                 # left raised cast border lip!
            (-hw_sp * 1.00, x_front - 0.004),                      # left flank bevel
        ]
        ring = []
        for (t_off, x_loc) in sec_2d:
            wx = cx + sx_out * x_loc
            wy = cy + ca * r_val + ty * t_off
            wz = cz + sa * r_val + tz * t_off
            ring.append((wx, wy, wz))
        return ring

    # 7 radial stations per spoke for smooth concave curvature & organic hub/rim fillet flares!
    # Root (station 0) tucks cleanly inside the circular hub dish with zero sharp poke-through!
    spoke_stations = [
        # (r_frac, hw_frac, x_back_off, x_front_off, edge_lip_h, center_ridge_h)
        (0.285, 0.165, -0.020, -0.002, 0.0005, 0.0008),  # smoothly blended inside central hub dish
        (0.365, 0.172, -0.019,  0.005, 0.0040, 0.0058),  # bold muscular Ferrari Campagnolo root shoulder
        (0.465, 0.148, -0.018,  0.008, 0.0048, 0.0064),  # tapered sculpted star spoke
        (0.565, 0.136, -0.017,  0.010, 0.0046, 0.0060),  # crisp classic Campagnolo waist
        (0.655, 0.142, -0.017,  0.011, 0.0044, 0.0054),  # outer flare start
        (0.725, 0.160, -0.018,  0.010, 0.0034, 0.0038),  # smooth gusset into outer mounting ring
        (0.768, 0.176, -0.019,  0.006, 0.0012, 0.0012),  # nested cleanly inside outer star ring
    ]

    for sp in range(5):
        ang = 2.0 * math.pi * sp / 5.0 + star_phase
        ca, sa = math.cos(ang), math.sin(ang)
        rings_sp = [
            _spoke_section(
                RIM_R * rf, RIM_R * hwf,
                dish_x + xb, dish_x + xf, eh, ch,
                ca, sa,
            )
            for (rf, hwf, xb, xf, eh, ch) in spoke_stations
        ]

        def _spoke_uv(ir, j, nr, ns):
            # Subtle cast recess shading: raised ridges sample bright top v=0.14, back/sides v=0.46
            v_s = 0.14 if j in (5, 7, 9) else (0.28 if j in (6, 8) else 0.46)
            return _uv_star(0.10 + 0.80 * (ir / max(1.0, nr - 1.0)), v_s)

        _add_manifold_loft(bm, uv, rings_sp, uv_fn=_spoke_uv, cap_start=True, cap_end=True, smooth=True, mat_idx=1)

    # 2d. 5 Circular Drive-Pin / Lug-Pin Bosses nestled between the 5 spokes (Photos 7 & 11!)
    def _uv_chrome(u_loc, v_loc):
        return _q_uv(0, 1, spec.clamp(u_loc, 0.08, 0.92), spec.clamp(v_loc, 0.80, 0.94))

    r_pin_circle = RIM_R * 0.285  # ~0.055 m radius between spoke roots!
    for sp in range(5):
        ang = 2.0 * math.pi * (sp + 0.5) / 5.0 + star_phase
        py_b = cy + r_pin_circle * math.cos(ang)
        pz_b = cz + r_pin_circle * math.sin(ang)

        # Cast magnesium lug boss collar (mat_idx=1, smooth 16-seg beveled ring)
        boss_rings = []
        for x_off, r_b in (
            (-0.012, 0.0112),
            ( 0.004, 0.0110),
            ( 0.008, 0.0094),
            ( 0.009, 0.0068),
        ):
            ring = [
                (cx + sx_out * (dish_x + x_off),
                 py_b + r_b * math.cos(2.0 * math.pi * k / 16),
                 pz_b + r_b * math.sin(2.0 * math.pi * k / 16))
                for k in range(16)
            ]
            boss_rings.append(ring)
        _add_manifold_loft(
            bm, uv, boss_rings,
            uv_fn=lambda ir, j, nr, ns: _uv_star(j / max(1.0, ns), 0.22 + 0.16 * (ir / max(1.0, nr - 1.0))),
            cap_start=True, cap_end=True, smooth=True, mat_idx=1,
        )

        # Bright machined chrome/steel center drive-pin stud head (mat_idx=2, catches subtle glints!)
        pin_rings = []
        for x_off, r_p in (
            (0.004, 0.0064),
            (0.012, 0.0062),
            (0.014, 0.0046),
            (0.0145, 0.0018),
        ):
            ring = [
                (cx + sx_out * (dish_x + x_off),
                 py_b + r_p * math.cos(2.0 * math.pi * k / 16),
                 pz_b + r_p * math.sin(2.0 * math.pi * k / 16))
                for k in range(16)
            ]
            pin_rings.append(ring)
        _add_manifold_loft(
            bm, uv, pin_rings,
            uv_fn=lambda ir, j, nr, ns: _uv_chrome(j / max(1.0, ns), 0.85),
            cap_start=True, cap_end=True, smooth=True, mat_idx=2,
        )

    # -------------------------------------------------------------------------
    # 3. 3-EAR GLEAMING CHROME RUDGE-WHITWORTH KNOCK-OFF SPINNER (mat_idx=2)
    #    Mapped cleanly into Quadrant (0,1) chrome band v in [0.80..0.94]
    #    Proportionally scaled to RIM_R (15" Campagnolo star hub geometry)!
    # -------------------------------------------------------------------------
    s_rim = RIM_R / 0.194
    ear_protrude = 0.035 if not is_rear else 0.041

    # 3a. Central Chrome Threaded Spindle Boss & Domed Concentric-Grooved Cap (36-seg watertight manifold!)
    #     Built with _add_manifold_loft so the center dome closes cleanly to a pole with ZERO pinhole!
    hub_spin_stations = [
        (dish_x - 0.006,                  0.0440 * s_rim),
        (dish_x + 0.006,                  0.0440 * s_rim),
        (dish_x + 0.011,                  0.0405 * s_rim),
        (dish_x + 0.022,                  0.0365 * s_rim),
        (dish_x + ear_protrude - 0.006,   0.0320 * s_rim),
        (dish_x + ear_protrude,           0.0290 * s_rim),  # crisp chamfered outer cap shoulder
        (dish_x + ear_protrude + 0.003,   0.0245 * s_rim),
        (dish_x + ear_protrude + 0.001,   0.0210 * s_rim),  # iconic concentric machined cap groove (Photo 7!)
        (dish_x + ear_protrude + 0.004,   0.0178 * s_rim),
        (dish_x + ear_protrude + 0.0058,  0.0110 * s_rim),
        (dish_x + ear_protrude + 0.0066,  0.0045 * s_rim),  # silky smooth solid chrome dome apex!
    ]
    spin_rings = [
        [
            (cx + sx_out * px,
             cy + pr * math.cos(2.0 * math.pi * k / 36),
             cz + pr * math.sin(2.0 * math.pi * k / 36))
            for k in range(36)
        ]
        for (px, pr) in hub_spin_stations
    ]
    _add_manifold_loft(
        bm, uv, spin_rings,
        uv_fn=lambda ir, j, nr, ns: _uv_chrome(
            0.10 + 0.80 * (j / max(1.0, ns)),
            0.82 + 0.10 * (ir / max(1.0, nr - 1.0)),
        ),
        cap_start=True, cap_end=True, smooth=True, mat_idx=2,
    )

    # 3b. Beveled Hexagonal Center-Lock Collar Ring around Spinner Base (18-point chamfered hex!)
    hex_pts_2d = []
    for side in range(6):
        a0 = 2.0 * math.pi * side / 6.0
        a1 = 2.0 * math.pi * (side + 1) / 6.0
        p0 = (math.cos(a0), math.sin(a0))
        p1 = (math.cos(a1), math.sin(a1))
        for t_h in (0.08, 0.50, 0.92):
            hex_pts_2d.append((p0[0] * (1.0 - t_h) + p1[0] * t_h, p0[1] * (1.0 - t_h) + p1[1] * t_h))

    hex_rings = []
    for x_off, r_h in (
        (-0.004, 0.0435 * s_rim),
        ( 0.002, 0.0445 * s_rim),
        ( 0.012, 0.0425 * s_rim),
        ( 0.016, 0.0390 * s_rim),
    ):
        hex_rings.append([
            (cx + sx_out * (dish_x + x_off), cy + hy * r_h, cz + hz * r_h)
            for (hy, hz) in hex_pts_2d
        ])
    _add_manifold_loft(
        bm, uv, hex_rings,
        uv_fn=lambda ir, j, nr, ns: _uv_chrome(0.12 + 0.76 * (j / max(1.0, ns)), 0.84 + 0.08 * (ir / max(1.0, nr - 1.0))),
        cap_start=True, cap_end=True, smooth=True, mat_idx=2,
    )

    # 3c. 3 Gracefully Swept Tapered Winged Chrome Knock-Off Ears (120 deg spacing!)
    #     12-point smooth rounded-lozenge airfoil cross-section swept along 7 radial stations!
    #     Broad authentic Rudge paddle silhouette matching Photo 5 & Photo 7!
    ear_phase = star_phase + 0.36
    ear_stations = [
        # (r_m, half_w, half_x, x_ctr_off, twist_rad)
        (0.025 * s_rim, 0.0172 * s_rim, 0.0130, 0.014, 0.00),
        (0.039 * s_rim, 0.0160 * s_rim, 0.0122, 0.019, 0.03),
        (0.058 * s_rim, 0.0144 * s_rim, 0.0106, 0.025, 0.06),
        (0.077 * s_rim, 0.0128 * s_rim, 0.0090, 0.030, 0.08),
        (0.094 * s_rim, 0.0114 * s_rim, 0.0076, 0.034, 0.09),
        (0.103 * s_rim, 0.0088 * s_rim, 0.0056, 0.0355, 0.09),
        (0.108 * s_rim, 0.0044 * s_rim, 0.0029, 0.0360, 0.09),
    ]
    ear_x_boost = 0.0 if not is_rear else 0.0055

    for ear_i in range(3):
        ang_e = 2.0 * math.pi * ear_i / 3.0 + ear_phase
        ca, sa = math.cos(ang_e), math.sin(ang_e)
        ty, tz = -sa, ca
        ear_rings = []
        for (r_e, hw_e, hx_e, xc_off, tw) in ear_stations:
            ct, st = math.cos(tw), math.sin(tw)
            ring = []
            for k in range(12):
                phi = 2.0 * math.pi * k / 12.0
                # Sculpted teardrop/lozenge cross-section with crisp central crest ridge
                u_l = math.cos(phi)
                v_l = math.sin(phi)
                # Slight pinch on outer crest for gleaming specular line along each ear
                dt = hw_e * u_l * (1.0 - 0.14 * max(0.0, v_l))
                dx_l = hx_e * v_l * (1.0 + 0.16 * (v_l * v_l))
                # Apply slight authentic lead-hammer paddle twist
                dt_rot = dt * ct - dx_l * st
                dx_rot = dt * st + dx_l * ct
                wx = cx + sx_out * (dish_x + xc_off + ear_x_boost + dx_rot)
                wy = cy + ca * r_e + ty * dt_rot
                wz = cz + sa * r_e + tz * dt_rot
                ring.append((wx, wy, wz))
            ear_rings.append(ring)

        _add_manifold_loft(
            bm, uv, ear_rings,
            uv_fn=lambda ir, j, nr, ns: _uv_chrome(
                0.10 + 0.80 * (ir / max(1.0, nr - 1.0)),
                0.81 + 0.12 * (0.5 + 0.5 * math.sin(2.0 * math.pi * j / max(1.0, ns))),
            ),
            cap_start=True, cap_end=True, smooth=True, mat_idx=2,
        )

    # 3d. Subtle Chrome Schrader Tire Valve Stem seated cleanly on outer machined dish shelf (mat_idx=2)
    ang_val = star_phase + math.pi * 0.5
    r_val = RIM_R * 0.870
    x_val_base = dish_x + dish_depth * 0.44
    v_pts = [
        (cx + sx_out * x_val_base, cy + r_val * math.cos(ang_val), cz + r_val * math.sin(ang_val)),
        (cx + sx_out * (x_val_base + 0.012), cy + (r_val - 0.005) * math.cos(ang_val), cz + (r_val - 0.005) * math.sin(ang_val)),
        (cx + sx_out * (x_val_base + 0.017), cy + (r_val - 0.007) * math.cos(ang_val), cz + (r_val - 0.007) * math.sin(ang_val)),
    ]
    spec.add_tube(
        bm, uv, v_pts, [0.0042, 0.0032, 0.0038], n_seg=12,
        cap_start=True, cap_end=True,
        uv_fn=lambda ir, j, nr, ns: _uv_chrome(0.5, 0.86),
        smooth=True, mat_idx=2,
    )

    # -------------------------------------------------------------------------
    # 4. VENTILATED CAST-IRON BRAKE ROTOR DISC + CENTRAL HAT (mat_idx=0, Quadrant (1,1) bottom band)
    #    Visible right through the 5 open Campagnolo star windows!
    # -------------------------------------------------------------------------
    r_disc = R_ROTOR              # 0.152 m (304 mm ventilated Ferrari 412P Girling disc!)
    x_disc_out = dish_x - 0.036   # Generous axial space behind star spider; visible through spokes!
    x_disc_in = x_disc_out - 0.022
    x_vane_mid = 0.5 * (x_disc_out + x_disc_in)

    # Watertight ventilated dual-wall rotor profile with perimeter cooling-vane recess slot
    rotor_prof = [
        # Central cast-alloy rotor bell / hat (v_rot = 0.75 -> dark hat!)
        (x_disc_in - 0.004,  0.038, 0.75),
        (x_disc_out + 0.012, 0.038, 0.75),
        (x_disc_out + 0.012, 0.068, 0.76),
        (x_disc_out + 0.002, 0.076, 0.78),
        # Swept outboard cast-iron friction face (v_rot = 0.80 -> 0.96 concentric scoring!)
        (x_disc_out,         0.080, 0.80),
        (x_disc_out,         r_disc * 0.78, 0.88),
        (x_disc_out,         r_disc,        0.96),
        # Ventilated outer perimeter rim with recessed cooling-vane channel!
        (x_disc_out - 0.006, r_disc,        0.95),
        (x_vane_mid + 0.003, r_disc - 0.012, 0.74),  # dark ventilated vane recess!
        (x_vane_mid - 0.003, r_disc - 0.012, 0.74),
        (x_disc_in + 0.006,  r_disc,        0.95),
        # Inboard cast-iron friction face
        (x_disc_in,          r_disc,        0.96),
        (x_disc_in,          0.076,         0.80),
        (x_disc_in - 0.004,  0.068,         0.76),
    ]
    rot_pts = [(p[0], p[1]) for p in rotor_prof]
    _add_lathe_closed(
        bm, uv, cx, cy, cz, sx_out, rot_pts, 40,
        uv_fn=lambda k, j, ns, np_p: _q_uv(1, 1, 0.06 + 0.88 * ((k % ns) / float(ns)), rotor_prof[j % np_p][2]),
        mat_idx_fn=lambda j: 0,
        smooth_fn=lambda j: True,
    )

    return bm


def _add_girling_caliper(bm, uv, cx, cy, cz, sx_out, x_disc_ctr, r_disc, ang_center_deg):
    """Build a sculpted curved-arc 4-piston Girling cast-alloy brake caliper straddling the rotor.

    Mapped cleanly into Quadrant (1,1) caliper alloy swatch (u in [0.60..0.92], v in [0.54..0.64]),
    which is identical dark anodized alloy grey across all 3 wheel liveries!
    """
    def _uv_cal(u_loc, v_loc):
        return _q_uv(1, 1, 0.60 + 0.30 * spec.clamp(u_loc, 0.0, 1.0), 0.54 + 0.10 * spec.clamp(v_loc, 0.0, 1.0))

    # 1. Curved arc caliper main bridge housing spanning 42 degrees along the rotor perimeter
    #    Straddles R_ROTOR (0.152 m), tucked cleanly inside inner barrel drum (0.1758 m) with
    #    outer bridge crown at 0.168 m and outboard piston bosses visible through upper spoke windows!
    r_in = r_disc - 0.042          # 0.110 m (visible inside [0.068..0.134 m] spoke window!)
    r_out = r_disc + 0.016         # 0.168 m (tucked cleanly inside 0.1758 m inner barrel drum!)
    hw_x = 0.022                   # straddles 22 mm ventilated disc cleanly with 11 mm walls!

    # 7-station arc loft with chamfered 8-point cross-section
    arc_rings = []
    for i in range(7):
        t = i / 6.0
        ang = math.radians(ang_center_deg + (t - 0.5) * 42.0)
        ca, sa = math.cos(ang), math.sin(ang)
        # Slightly taper end noses for authentic sculpted Girling cast silhouette
        end_taper = 1.0 - 0.16 * ((2.0 * t - 1.0) ** 4)
        hx = hw_x * end_taper
        ro_e = r_in + (r_out - r_in) * (0.90 + 0.10 * math.sin(t * math.pi))
        ri_e = r_in
        # Chamfered octagon in (r, x_local) plane
        ch_r = 0.0065
        ch_x = 0.0055
        sec = [
            (ri_e + ch_r, -hx),
            (ro_e - ch_r, -hx),
            (ro_e,        -hx + ch_x),
            (ro_e,         hx - ch_x),
            (ro_e - ch_r,  hx),
            (ri_e + ch_r,  hx),
            (ri_e,         hx - ch_x),
            (ri_e,        -hx + ch_x),
        ]
        ring = [
            (cx + sx_out * (x_disc_ctr + dx_l), cy + rr * ca, cz + rr * sa)
            for (rr, dx_l) in sec
        ]
        arc_rings.append(ring)

    _add_manifold_loft(
        bm, uv, arc_rings,
        uv_fn=lambda ir, j, nr, ns: _uv_cal(ir / max(1.0, nr - 1.0), j / max(1.0, ns)),
        cap_start=True, cap_end=True, smooth=True, mat_idx=0,
    )

    # 2. Twin sculpted outboard hydraulic piston-bore bosses (visible behind spokes!)
    r_mid = r_in + (r_out - r_in) * 0.42
    for d_ang in (-10.5, 10.5):
        ang = math.radians(ang_center_deg + d_ang)
        py_p = cy + r_mid * math.cos(ang)
        pz_p = cz + r_mid * math.sin(ang)
        p_rings = []
        for x_off, r_p in (
            (hw_x - 0.004, 0.0155),
            (hw_x + 0.004, 0.0148),
            (hw_x + 0.0065, 0.0120),
            (hw_x + 0.0070, 0.0048),
        ):
            p_rings.append([
                (cx + sx_out * (x_disc_ctr + x_off),
                 py_p + r_p * math.cos(2.0 * math.pi * k / 16),
                 pz_p + r_p * math.sin(2.0 * math.pi * k / 16))
                for k in range(16)
            ])
        _add_manifold_loft(
            bm, uv, p_rings,
            uv_fn=lambda ir, j, nr, ns: _uv_cal(j / max(1.0, ns), 0.5),
            cap_start=True, cap_end=True, smooth=True, mat_idx=0,
        )


def build_wheels(mats, tex_files):
    """Builds 4 wheels in Blender (VL & HL exported as gruppe='rad', VR & HR with skip_export=True for Cycles renders!)
    plus stationary sculpted Girling brake calipers behind all 4 wheels.

    Uses base tex_fn = tex_files['wheel_weissblau'].
    mats keys: 'tire', 'rim_lip', 'rim_star', 'rim_chrome'.
    """
    base_tex = tex_files["wheel_weissblau"]
    objs = []

    wheel_configs = (
        # (suffix, achse, ctr, diam, wid, dish_depth, is_rear, export_rad)
        ("VL", "vorn",   ( spec.FRONT_X, spec.FRONT_R, spec.Z_FRONT_AXLE), spec.FRONT_D, spec.FRONT_W, 0.058, False, True),
        ("VR", "vorn",   (-spec.FRONT_X, spec.FRONT_R, spec.Z_FRONT_AXLE), spec.FRONT_D, spec.FRONT_W, 0.058, False, False),
        ("HL", "hinten", ( spec.REAR_X,  spec.REAR_R,  spec.Z_REAR_AXLE),  spec.REAR_D,  spec.REAR_W,  0.100, True,  True),
        ("HR", "hinten", (-spec.REAR_X,  spec.REAR_R,  spec.Z_REAR_AXLE),  spec.REAR_D,  spec.REAR_W,  0.100, True,  False),
    )

    bm_cal = bmesh.new()
    uv_cal = bm_cal.loops.layers.uv.new("UVMap")

    for w_suf, achse, ctr, diam, wid, dish_depth, is_rear, export_rad in wheel_configs:
        cx, cy, cz = ctr
        rad = diam * 0.5
        sx_out = 1.0 if cx > 0.0 else -1.0

        if export_rad:
            extra = {
                "achse": achse,
                "unit_ctr": [float(cx), float(cy), float(cz)],
                "unit_diam": float(diam),
                "unit_wid": float(wid),
            }
            grp_w = "rad"
        else:
            extra = {"skip_export": True}
            grp_w = "skip"

        # 1. Fat-Sidewall 1967 Vintage Grooved Racing Tire (Reifen_*)
        bm_t = _build_tire_mesh(cx, cy, cz, sx_out, rad, wid)
        obj_tire = spec.finish_obj(
            bm_t, f"Reifen_{w_suf}", mats["tire"], "rad",
            grp=grp_w, tex_fn=base_tex, extra=extra, sharp_deg=55.0,
        )
        objs.append(obj_tire)

        # 2. 15" Campagnolo 5-Spoke Magnesium Star + Deep-Dish Rim + 3-Ear Chrome Spinner + Brake Rotor (Felge_*)
        bm_r = _build_campagnolo_rim_and_rotor_mesh(cx, cy, cz, sx_out, wid, dish_depth, is_rear)
        obj_rim = spec.finish_obj(
            bm_r, f"Felge_{w_suf}", mats["rim_lip"], "rad",
            grp=grp_w, tex_fn=base_tex, extra=extra, sharp_deg=38.0,
        )
        obj_rim.data.materials.append(mats["rim_star"])
        obj_rim.data.materials.append(mats["rim_chrome"])
        objs.append(obj_rim)

        # 3. Stationary Sculpted 4-Piston Girling Alloy Brake Caliper tucked behind spokes
        #    Front sits near top (ang=-12 deg from +Y -> minimal X-shift under steering lock!)
        #    Rear sits at classic 2-o'clock forward-upper quadrant (ang=+45 deg from +Y!)
        hw = wid * 0.5
        dish_x = hw * 0.880 - dish_depth
        x_disc_ctr = dish_x - 0.047
        cal_ang_deg = -12.0 if not is_rear else 45.0
        _add_girling_caliper(bm_cal, uv_cal, cx, cy, cz, sx_out, x_disc_ctr, R_ROTOR, cal_ang_deg)

    # Export stationary 4-wheel Girling calipers as static chassis assembly (never spins while driving!)
    obj_cal = spec.finish_obj(
        bm_cal, "Bremssaettel", mats["rim_star"], "anbau",
        grp="auto", tex_fn=base_tex, extra={}, sharp_deg=38.0,
    )
    objs.append(obj_cal)

    return objs
