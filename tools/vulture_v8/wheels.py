#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Film-reference 18" Forged 10-Y-Spoke (5 Split-Spoke Y-Pairs) Satin-Black Center-Lock
GT3 Wheels, Wide Endurance Racing Slicks, 390mm Slotted Ventilated Brake Rotors, and
Static 6-Piston Monoblock Endurance Calipers for the Vulture V8 GT3 (vulture_v8)
in Blender 5.3 / OmegaSim.

100% original AGPL-3.0 procedural Eigenbau calibrated to our blueprint dimensions in spec.py:
  - Front axle: r = 0.3290 m (d = 0.6580 m), w = 0.3140 m, x = +-0.8346 m, z = +1.1888 m
  - Rear axle : r = 0.3389 m (d = 0.6778 m), w = 0.3335 m, x = +-0.8261 m, z = -1.4289 m
  - Rim bead  : 18-inch forged GT3 monoblock (R_RIM = 0.2280 m) with 5 split-spoke Y-pairs
                (10 slender concave beveled spokes), stepped outer barrel, and CNC-machined
                brushed-silver splined/hex center-lock nut assembly.
  - Brakes    : 390mm ventilated slotted cast-iron rotor (R_ROTOR = 0.1950 m) rotating with
                the wheel + static 6-piston anodized endurance monoblock calipers mounted on
                the uprights (gruppe='auto', rolle='anbau') so calipers never spin.
  - Texture   : 1024x1024 (2x supersampled from 2048x2048) 2x2 quadrant atlas
                (vulture_v8_wheel.webp) — 100% brand-free ("APEX TYRES" & "VULTURE").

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


# ---------------- Wheel Atlas 2x2 Quadrant & Geometry Constants ----------------
# Matches spec.wheel_quad_uv(qx, qy, u, v, margin=0.025):
#   Quadrant (0,0): Outer Tire Sidewall (radial ring r_uv in [0.275..0.490]:
#                   racing-yellow curved "APEX TYRES" + "VULTURE" + dashed arcs)
#                   + Inboard dark rubber core (r_uv <= 0.235, zero markings)
#   Quadrant (1,0): Endurance Racing Slick Tread (periodic in v, 4x wrap, subtle wear bands)
#   Quadrant (0,1): Satin-Black Forged 10-Y-Spoke Alloy (v in [0.00..0.70])
#                   + Machined Brushed-Silver Center-Lock Hex/Spline Nut (v in [0.74..1.00])
#   Quadrant (1,1): Dark Satin Inner Barrel (v in [0.00..0.46])
#                   + Radial-Ground Slotted Cast-Iron Brake Rotor (v in [0.50..0.78])
#                   + Anodized Gold-Gunmetal 6-Piston Endurance Caliper (v in [0.80..1.00])
WHEEL_MARGIN = 0.025
RIM_R = 0.2280        # 18-inch forged GT3 monoblock rim bead radius (456 mm bead seat)
R_ROTOR = 0.1950      # 390 mm endurance ventilated slotted cast-iron brake disc radius
N_WHEEL_SEG = 48      # Smooth 48-segment circumferential lathe (divisible by 4 -> 0.000 mm runout!)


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
            os.path.join(win_fonts, "segoeuib.ttf" if bold else "segoeui.ttf"),
            os.path.join(win_fonts, "verdanab.ttf" if bold else "verdana.ttf"),
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        ]
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size=int(round(size)))
            except Exception:
                continue
    return ImageFont.load_default()


def _draw_curved_text(
    canvas_rgba,
    cx,
    cy,
    radius,
    text,
    center_deg,
    font,
    fill_rgba,
    tracking_px=10.0,
    italic_shear=0.14,
    stroke_px=1,
):
    """Render crisp anti-aliased curved text reading clockwise along a circular sidewall arc.

    Every glyph has its baseline toward (cx, cy) and its top pointing radially outward,
    matching authentic GT3 endurance slick sidewall lettering orientation.
    """
    dummy = ImageDraw.Draw(Image.new("RGBA", (8, 8)))
    items = []
    for ch in text:
        if ch == " ":
            sp_w = max(16.0, font.size * 0.36)
            items.append(("space", sp_w, None))
        else:
            bbox = dummy.textbbox((0, 0), ch, font=font, stroke_width=stroke_px)
            w_ch = max(10.0, float(bbox[2] - bbox[0]))
            items.append(("char", w_ch, (bbox, ch)))

    total_len = sum(it[1] for it in items) + tracking_px * max(0, len(items) - 1)
    total_deg = math.degrees(total_len / max(1.0, radius))
    cur_deg = center_deg - total_deg * 0.5

    for kind, adv_w, payload in items:
        mid_deg = cur_deg + math.degrees((adv_w * 0.5) / max(1.0, radius))
        if kind == "char":
            bbox, ch = payload
            gw = int(math.ceil(bbox[2] - bbox[0])) + 28
            gh = int(math.ceil(bbox[3] - bbox[1])) + 28
            pad = max(gw, gh) + 24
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


def _draw_arc_dash(canvas_rgba, cx, cy, radius, deg_start, deg_end, thickness_px, fill_rgba):
    """Draw a sleek anti-aliased curved racing dash segment along a circular arc."""
    draw = ImageDraw.Draw(canvas_rgba)
    n_steps = max(8, int(abs(deg_end - deg_start) * 1.4))
    r_in = radius - thickness_px * 0.5
    r_out = radius + thickness_px * 0.5
    pts_out = []
    pts_in = []
    for i in range(n_steps + 1):
        t = i / float(n_steps)
        deg = deg_start + (deg_end - deg_start) * t
        rad = math.radians(deg)
        s, c = math.sin(rad), math.cos(rad)
        pts_out.append((cx + r_out * s, cy - r_out * c))
        pts_in.append((cx + r_in * s, cy - r_in * c))
    poly = pts_out + list(reversed(pts_in))
    draw.polygon(poly, fill=fill_rgba)


def _draw_tire_spec_tag(canvas_rgba, cx, cy, radius, angle_deg, fill_rgba):
    """Draw a subtle 100% brand-free motorsport tire barcode / compound tag on the sidewall."""
    w_tag, h_tag = 54, 18
    tag = Image.new("RGBA", (w_tag + 8, h_tag + 8), (0, 0, 0, 0))
    td = ImageDraw.Draw(tag)
    td.rounded_rectangle([4, 4, w_tag + 4, h_tag + 4], radius=3, fill=fill_rgba)
    # Generic dark motorsport barcode stripes inside the bright spec tag
    bar_x = 9
    for bw, gap in ((3, 2), (2, 2), (4, 2), (2, 2), (3, 2), (4, 2), (2, 2), (3, 2), (2, 2), (4, 2)):
        if bar_x + bw < w_tag - 1:
            td.rectangle([bar_x, 7, bar_x + bw, h_tag + 1], fill=(20, 22, 26, 235))
        bar_x += bw + gap
    rot = tag.rotate(-angle_deg, resample=Image.BICUBIC, expand=True)
    rad = math.radians(angle_deg)
    px = cx + radius * math.sin(rad)
    py = cy - radius * math.cos(rad)
    canvas_rgba.alpha_composite(
        rot,
        (int(round(px - rot.width * 0.5)), int(round(py - rot.height * 0.5))),
    )


# ---------------- 2048x2048 -> 1024x1024 Procedural Wheel Atlas Painter ----------------

def _paint_wheel_atlas():
    """Paint the 2048x2048 Vulture V8 GT3 wheel/tire/brake PBR albedo atlas and
    downsample 2x (LANCZOS) to 1024x1024 for razor-sharp mip-safe typography and details.
    """
    S = 2048
    Q = S // 2  # 1024 px per quadrant at 2x supersampling
    inner_span = Q * (1.0 - 2.0 * WHEEL_MARGIN)  # 972.8 px mapped to local [0..1]
    off_m = Q * WHEEL_MARGIN                      # 25.6 px margin

    atlas = Image.new("RGB", (S, S), (22, 24, 28))
    yy, xx = np.mgrid[0:Q, 0:Q].astype(np.float32)

    # =========================================================================
    # QUADRANT (0,0) — TOP-LEFT: ENDURANCE RACING SLICK SIDEWALL
    #   Outer ring r_uv in [0.275..0.490]: Deep charcoal rubber (#1A1C20) +
    #     crisp bright racing-yellow "APEX TYRES" (top/bottom) & "VULTURE"
    #     (left/right) + thin yellow dashed racing arc segments.
    #   Inner core r_uv <= 0.235: Pure dark vulcanized rubber for inboard side.
    # =========================================================================
    cx_q = cy_q = Q * 0.5
    dx = xx - cx_q
    dy = yy - cy_q
    rr_px = np.sqrt(dx * dx + dy * dy)
    r_uv = rr_px / inner_span
    ang_map = np.arctan2(dy, dx)

    rn_fine = spec.fbm_2d(Q, Q, (16, 48, 128), seed=810)
    rn_coarse = spec.fbm_2d(Q, Q, (6, 18), seed=811)

    # Rich deep satin-charcoal endurance slick rubber (~#1A1C20 around bulge peak)
    bulge_s = np.exp(-((r_uv - 0.382) / 0.095) ** 2)
    base_rub = 17.5 + 8.5 * bulge_s + 4.8 * (rn_fine - 0.5) + 2.6 * (rn_coarse - 0.5)

    # Crisp molded bead-protector step & outer carcass transition rings
    rib_mask = (
        np.exp(-((r_uv - 0.290) / 0.0030) ** 2) * 4.2
        + np.exp(-((r_uv - 0.304) / 0.0022) ** 2) * 2.4
        + np.exp(-((r_uv - 0.466) / 0.0032) ** 2) * 3.4
        - np.exp(-((r_uv - 0.283) / 0.0022) ** 2) * 3.8
        - np.exp(-((r_uv - 0.458) / 0.0024) ** 2) * 2.8
    )
    # Subtle micro-venting ticks near the tread shoulder
    sh_band = np.clip((r_uv - 0.470) / 0.012, 0.0, 1.0) * np.clip((0.504 - r_uv) / 0.012, 0.0, 1.0)
    sh_ticks = np.sin(ang_map * 120.0) * 1.6 * sh_band

    # Inboard dark rubber core (r_uv <= 0.245): zero markings!
    inner_core = np.clip((0.252 - r_uv) / 0.014, 0.0, 1.0)
    inner_ribs = np.sin(r_uv * 210.0) * 1.0 * inner_core
    lum_q00 = (base_rub + rib_mask * (1.0 - inner_core) + sh_ticks + inner_ribs) * (1.0 - 0.14 * inner_core)

    q00_arr = np.stack([
        np.clip(lum_q00, 8, 255),
        np.clip(lum_q00 + 1.5, 9, 255),
        np.clip(lum_q00 + 4.0, 11, 255),
    ], axis=-1).astype(np.uint8)
    q00_img = Image.fromarray(q00_arr, "RGB").convert("RGBA")

    # Crisp antialiased racing-yellow sidewall markings (vivid golden motorsport yellow under AgX!)
    gfx = Image.new("RGBA", (Q, Q), (0, 0, 0, 0))
    r_text_px = 0.378 * inner_span
    yellow_paint = (252, 192, 6, 246)
    yellow_dash = (244, 182, 6, 220)

    font_apex = _load_font(56, bold=True, condensed=False)
    font_vult = _load_font(54, bold=True, condensed=False)

    # Top (0 deg) & Bottom (180 deg): "APEX TYRES"
    for c_deg in (0.0, 180.0):
        _draw_curved_text(
            gfx, cx_q, cy_q, r_text_px,
            "APEX TYRES",
            center_deg=c_deg,
            font=font_apex,
            fill_rgba=yellow_paint,
            tracking_px=8.0,
            italic_shear=0.15,
            stroke_px=2,
        )

    # Right (90 deg) & Left (270 deg): "VULTURE"
    for c_deg in (90.0, 270.0):
        _draw_curved_text(
            gfx, cx_q, cy_q, r_text_px,
            "VULTURE",
            center_deg=c_deg,
            font=font_vult,
            fill_rgba=yellow_paint,
            tracking_px=10.0,
            italic_shear=0.15,
            stroke_px=2,
        )

    # Thin racing-yellow dashed arc segments framing the 4 diagonal gaps
    for diag_deg in (45.0, 135.0, 225.0, 315.0):
        for off_a, span_a in ((-7.5, 4.2), (-1.8, 3.6), (3.3, 4.2)):
            _draw_arc_dash(
                gfx, cx_q, cy_q, r_text_px,
                diag_deg + off_a, diag_deg + off_a + span_a,
                thickness_px=7.0,
                fill_rgba=yellow_dash,
            )

    # Subtle authentic endurance tire barcode / compound tag near outer shoulder (brand-free)
    for tag_deg in (45.0, 225.0):
        _draw_tire_spec_tag(gfx, cx_q, cy_q, 0.436 * inner_span, tag_deg, (212, 216, 222, 205))

    # Modulate paint slightly with rubber micro-grain so graphics look stenciled onto real rubber
    gfx_arr = np.array(gfx, dtype=np.float32)
    rub_mod = 0.89 + 0.13 * rn_fine
    gfx_arr[..., 3] = np.clip(gfx_arr[..., 3] * rub_mod, 0, 255)
    gfx_soft = Image.fromarray(gfx_arr.astype(np.uint8), "RGBA").filter(ImageFilter.GaussianBlur(radius=0.45))
    q00_img.alpha_composite(gfx_soft)
    atlas.paste(q00_img.convert("RGB"), (0, 0))

    # =========================================================================
    # QUADRANT (1,0) — TOP-RIGHT: ENDURANCE RACING SLICK TIRE TREAD
    #   Seamless v-periodic rubber texture for 4x circumferential tiling.
    #   Subtle satin slick rubber grain, faint longitudinal heat-cycle bands,
    #   mold seam, and staggered endurance tread-wear indicator dimples.
    # =========================================================================
    u_tr = (xx - off_m) / inner_span
    v_tr = (yy - off_m) / inner_span
    v_phase = v_tr % 1.0

    # Periodic rolling-abrasion grain (stretched circumferentially for realistic slick scrub)
    tn_fine = spec.fbm_2d(Q, Q, (16, 48, 128), seed=820)
    tn_streak = spec.fbm_2d(Q, Q, (6, 20, 64), seed=821)
    vi_idx = np.floor(v_phase * Q).astype(np.int32) % Q
    xi_idx = np.clip(xx.astype(np.int32), 0, Q - 1)
    # Stretch grain slightly along circumference (v)
    vi_str = np.floor(((v_tr * 0.5) % 1.0) * Q).astype(np.int32) % Q
    grain = tn_fine[vi_idx, xi_idx]
    scrub = tn_streak[vi_str, xi_idx]

    # Contact patch camber/heat-cycle sheen across tread crown
    crown = np.exp(-((u_tr - 0.50) / 0.36) ** 2)
    heat_bands = (
        np.exp(-((u_tr - 0.24) / 0.085) ** 2) * 3.0
        + np.exp(-((u_tr - 0.50) / 0.110) ** 2) * 3.8
        + np.exp(-((u_tr - 0.76) / 0.085) ** 2) * 2.6
        - np.exp(-((u_tr - 0.37) / 0.032) ** 2) * 2.2
        - np.exp(-((u_tr - 0.63) / 0.032) ** 2) * 2.2
    )
    # Ultra-fine center vulcanization mold seam
    mold_seam = np.exp(-((u_tr - 0.50) / 0.0022) ** 2) * 2.4

    tread_lum = 17.0 + 7.5 * crown + heat_bands + mold_seam + 5.2 * (grain - 0.5) + 3.6 * (scrub - 0.5)

    # Subtle staggered circular tread-depth wear indicator dimples (4 across width, 2 per v-tile)
    for du, dv_off in ((0.22, 0.22), (0.41, 0.72), (0.59, 0.22), (0.78, 0.72)):
        for v_rep in (0.0, 0.5):
            dv = ((v_phase - (dv_off * 0.5 + v_rep) + 0.5) % 1.0) - 0.5
            dist2 = (u_tr - du) ** 2 + dv ** 2
            dimple = np.exp(-(dist2 / (0.0085 ** 2)))
            tread_lum = tread_lum * (1.0 - 0.55 * dimple)

    q10_arr = np.stack([
        np.clip(tread_lum, 7, 255),
        np.clip(tread_lum + 1.0, 8, 255),
        np.clip(tread_lum + 3.0, 9, 255),
    ], axis=-1).astype(np.uint8)
    atlas.paste(Image.fromarray(q10_arr, "RGB"), (Q, 0))

    # =========================================================================
    # QUADRANT (0,1) — BOTTOM-LEFT:
    #   v in [0.00..0.70]: Satin-Black Forged 10-Y-Spoke Alloy
    #   v in [0.74..1.00]: Machined Brushed-Silver Center-Lock Hex/Spline Nut
    # =========================================================================
    u_q01 = (xx - off_m) / inner_span
    v_q01 = (yy - off_m) / inner_span

    al_fine = spec.fbm_2d(Q, Q, (24, 64, 160), seed=830)
    al_med = spec.fbm_2d(Q, Q, (8, 24), seed=831)
    # Fine CNC brushed streaks along u
    brush_1d = spec.fbm_2d(Q, 32, (20, 64, 160), seed=832).mean(axis=1, keepdims=True)
    brush_2d = np.repeat(brush_1d, Q, axis=1)

    # Satin-black forged aluminum: crisp charcoal-graphite on front faces/bevels (v < 0.30),
    # deepening subtly into forged side pockets & recessed hub dish (v -> 0.65)
    pocket_shade = 1.0 - 0.34 * np.clip((v_q01 - 0.24) / 0.38, 0.0, 1.0)
    bevel_pop = 1.0 + 0.16 * np.exp(-((v_q01 - 0.14) / 0.07) ** 2)
    satin_lum = (27.0 * pocket_shade * bevel_pop) + 4.5 * (al_fine - 0.5) + 3.2 * (brush_2d - 0.5)
    rim_black_arr = np.stack([
        np.clip(satin_lum, 10, 64),
        np.clip(satin_lum + 1.2, 11, 66),
        np.clip(satin_lum + 3.5, 13, 72),
    ], axis=-1)

    # Machined Brushed-Silver Anodized Aluminum Center-Lock Nut (v in [0.74..1.00])
    # v in [0.74..0.89]: Bright CNC brushed silver-aluminum nut body & splines
    # v in [0.91..1.00]: Slightly deeper anodized titanium-grey safety-clip groove / serration roots
    cl_v = np.clip((v_q01 - 0.74) / 0.26, 0.0, 1.0)
    aniso_cl = 0.5 + 0.5 * np.sin(u_q01 * math.pi * 4.0 + cl_v * 2.2)
    turn_lines = np.sin(cl_v * math.pi * 46.0) * 6.5
    groove_band = np.clip((v_q01 - 0.90) / 0.025, 0.0, 1.0)
    cl_lum = (
        (206.0 + 18.0 * aniso_cl + turn_lines + 10.0 * (brush_2d - 0.5) + 6.0 * (al_med - 0.5)) * (1.0 - groove_band)
        + (118.0 + 14.0 * aniso_cl + 8.0 * (al_fine - 0.5)) * groove_band
    )
    silver_arr = np.stack([
        np.clip(cl_lum, 76, 246),
        np.clip(cl_lum + 2.5, 78, 248),
        np.clip(cl_lum + 6.5, 82, 252),
    ], axis=-1)

    m_cl = np.clip((v_q01 - 0.71) / 0.025, 0.0, 1.0)[..., None]
    q01_arr = np.clip(rim_black_arr * (1.0 - m_cl) + silver_arr * m_cl, 0, 255).astype(np.uint8)
    atlas.paste(Image.fromarray(q01_arr, "RGB"), (0, Q))

    # =========================================================================
    # QUADRANT (1,1) — BOTTOM-RIGHT:
    #   v in [0.00..0.46]: Dark Satin Inner Barrel
    #   v in [0.50..0.78]: Radial-Ground Slotted Cast-Iron/Steel Brake Rotor
    #   v in [0.80..1.00]: Anodized Gold-Gunmetal 6-Piston Endurance Caliper
    # =========================================================================
    u_q11 = (xx - off_m) / inner_span
    v_q11 = (yy - off_m) / inner_span

    mid_n = spec.fbm_2d(Q, Q, (16, 48, 128), seed=840)
    lathe_1d = spec.fbm_2d(Q, 32, (16, 64, 160), seed=841).mean(axis=1, keepdims=True)
    lathe_2d = np.repeat(lathe_1d, Q, axis=1)

    # 1. Dark Satin Inner Barrel (v in [0.00..0.46])
    barrel_lum = 15.0 + 4.5 * (lathe_2d - 0.5) + 4.0 * (mid_n - 0.5)
    barrel_arr = np.stack([
        np.clip(barrel_lum, 8, 34),
        np.clip(barrel_lum + 0.8, 8, 35),
        np.clip(barrel_lum + 2.2, 10, 38),
    ], axis=-1)

    # 2. Radial-Ground Slotted Ventilated Cast-Iron/Steel Brake Rotor (v in [0.50..0.78])
    #    v_rot = 0.0 -> floating dark anodized hat/bell (v ~ 0.51..0.57)
    #    v_rot = 0.25..1.0 -> bright radial-turned swept steel disc with 12 diagonal J-slots!
    rotor_v = np.clip((v_q11 - 0.51) / 0.26, 0.0, 1.0)
    hat_fade = np.clip((rotor_v - 0.20) / 0.06, 0.0, 1.0)

    # Fine concentric pad-burnished turning grooves
    score = np.sin(rotor_v * math.pi * 46.0) * 12.0 + np.sin(rotor_v * math.pi * 112.0) * 5.5
    # 12 periodic diagonal endurance gas-evacuation slots along u_q11 (seamless at u=0 & u=1!)
    slot_phase = (u_q11 * 12.0 - rotor_v * 0.72) % 1.0
    slot_dist = np.minimum(slot_phase, 1.0 - slot_phase)
    in_swept = np.clip((rotor_v - 0.26) / 0.04, 0.0, 1.0) * np.clip((0.97 - rotor_v) / 0.04, 0.0, 1.0)
    slot_cut = np.exp(-((slot_dist / 0.036) ** 4)) * in_swept
    slot_hi = np.exp(-(((slot_dist - 0.052) / 0.018) ** 2)) * in_swept

    # Floating bell bobbin dots along transition ring (rotor_v ~ 0.20)
    bob_phase = (u_q11 * 12.0) % 1.0
    bob_dist = np.minimum(bob_phase, 1.0 - bob_phase)
    bob_mask = np.exp(-(((rotor_v - 0.19) / 0.030) ** 2 + (bob_dist / 0.085) ** 2))

    # Swept cast-iron steel brilliance (realistic gunmetal cast iron so gold caliper & silver nut pop!)
    hat_lum = 36.0 + 8.0 * (mid_n - 0.5) + 44.0 * bob_mask
    disc_lum = (118.0 + score * 0.90 + 10.0 * (mid_n - 0.5) + 10.0 * slot_hi) * (1.0 - 0.72 * slot_cut)
    rot_lum = hat_lum * (1.0 - hat_fade) + disc_lum * hat_fade
    rotor_arr = np.stack([
        np.clip(rot_lum + 3.0 * hat_fade, 20, 182),
        np.clip(rot_lum + 3.2 * hat_fade, 21, 184),
        np.clip(rot_lum + 5.0 * hat_fade, 23, 188),
    ], axis=-1)

    # 3. Anodized Gold-Amber / Gunmetal 6-Piston Endurance Monoblock Caliper (v in [0.80..1.00])
    #    v in [0.80..0.92]: Hard-anodized warm titanium-gold/champagne-bronze monoblock caliper
    #    v in [0.93..1.00]: Dark anodized gunmetal bridge bolts & recessed piston bores
    cal_rib = np.sin(u_q11 * math.pi * 24.0) * 5.0
    cal_dark = np.clip((v_q11 - 0.925) / 0.015, 0.0, 1.0)[..., None]

    # Warm endurance anodized gold-amber-titanium (distinctive motorsport Radi-CAL tone!)
    gold_base = np.array([174.0, 144.0, 86.0], dtype=np.float32)
    gold_arr = np.zeros((Q, Q, 3), dtype=np.float32)
    for c in range(3):
        gold_arr[..., c] = gold_base[c] + 15.0 * (mid_n - 0.5) + 7.0 * (lathe_2d - 0.5) + cal_rib

    gun_lum = 68.0 + 14.0 * (mid_n - 0.5) + cal_rib * 0.7
    gun_arr = np.stack([gun_lum, gun_lum + 2.0, gun_lum + 5.5], axis=-1)
    caliper_arr = gold_arr * (1.0 - cal_dark) + gun_arr * cal_dark

    m_rot = np.clip((v_q11 - 0.475) / 0.020, 0.0, 1.0)[..., None]
    m_cal = np.clip((v_q11 - 0.790) / 0.018, 0.0, 1.0)[..., None]
    q11_arr = (
        barrel_arr * (1.0 - m_rot)
        + rotor_arr * (m_rot * (1.0 - m_cal))
        + caliper_arr * m_cal
    )
    atlas.paste(Image.fromarray(np.clip(q11_arr, 0, 255).astype(np.uint8), "RGB"), (Q, Q))

    # 2x LANCZOS downsample 2048x2048 -> 1024x1024 for razor-sharp antialiasing!
    return atlas.resize((1024, 1024), Image.LANCZOS)


def generate_wheel_textures(out_dir, tmp_dir):
    """Generates vulture_v8_wheel.webp (1024x1024 2x2 quadrant atlas, 2x supersampled
    from 2048x2048) in out_dir + lossless PNG copy in tmp_dir.

    Returns (webp_filenames_dict, tmp_png_paths_dict) with key 'wheel'.
    """
    os.makedirs(out_dir, exist_ok=True)
    os.makedirs(tmp_dir, exist_ok=True)

    fname = spec.TEX_FILES["wheel"]
    img = _paint_wheel_atlas().convert("RGB")

    webp_path = os.path.join(out_dir, fname)
    img.save(webp_path, "WEBP", quality=92, method=6)

    png_path = os.path.join(tmp_dir, "wheel.png")
    img.save(png_path, "PNG")

    return {"wheel": fname}, {"wheel": png_path}


# ---------------- Cycles PBR Material Resolver ----------------

def _extract_image_from_mat(mat):
    """Find the first ShaderNodeTexImage image linked on a Cycles material."""
    if mat is None or not getattr(mat, "use_nodes", False) or mat.node_tree is None:
        return None
    for node in mat.node_tree.nodes:
        if node.type == "TEX_IMAGE" and node.image is not None:
            return node.image
    return None


def _make_wheel_pbr_mat(name, image, rough, metal, coat=0.0, coat_rough=0.05, spec_ior=0.50):
    """Create a dedicated Cycles Principled BSDF material sharing the wheel atlas image."""
    existing = bpy.data.materials.get(name)
    if existing is not None:
        return existing
    mat = bpy.data.materials.new(name)
    if not mat.use_nodes:
        mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf is not None:
        if image is not None:
            tn = nt.nodes.new("ShaderNodeTexImage")
            tn.image = image
            tn.name = "BaseTex"
            nt.links.new(tn.outputs["Color"], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = metal
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = spec_ior
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = coat
            bsdf.inputs["Coat Roughness"].default_value = coat_rough
    return mat


def _resolve_wheel_materials(mats):
    """Resolve Cycles PBR materials for tire, satin-black forged rim, machined silver
    center-lock nut, slotted steel rotor, and anodized endurance brake caliper.

    Gracefully supports either a full ferrari412p-style mats dict or a minimal
    {'tire': ..., 'rim': ...} / {'wheel': ...} mats dict without ever failing.
    """
    mats = mats or {}
    mat_tire = mats.get("tire") or mats.get("wheel")
    mat_rim_star = (
        mats.get("rim_black")
        or mats.get("rim_star")
        or mats.get("rim")
        or mats.get("rim_lip")
        or mat_tire
    )
    img = _extract_image_from_mat(mat_rim_star) or _extract_image_from_mat(mat_tire)

    # If caller only passed a single generic wheel material, build rich dedicated Cycles
    # sub-materials sharing that exact same wheel atlas texture image!
    if mat_rim_star is mat_tire and img is not None:
        mat_rim_star = _make_wheel_pbr_mat(
            "VultureV8_ForgedBlackRim", img,
            rough=0.25, metal=0.72, coat=0.18, coat_rough=0.06, spec_ior=0.55,
        )

    mat_rim_barrel = mats.get("rim_lip") or mats.get("rim_barrel") or mat_rim_star

    mat_centerlock = mats.get("rim_chrome") or mats.get("rim_silver") or mats.get("centerlock")
    if mat_centerlock is None:
        mat_centerlock = _make_wheel_pbr_mat(
            "VultureV8_CenterLockSilver", img,
            rough=0.18, metal=0.92, coat=0.12, coat_rough=0.03, spec_ior=0.80,
        )

    mat_rotor = mats.get("rim_rotor") or mats.get("brake_rotor")
    if mat_rotor is None:
        mat_rotor = _make_wheel_pbr_mat(
            "VultureV8_BrakeRotorSteel", img,
            rough=0.29, metal=0.86, coat=0.0, coat_rough=0.08, spec_ior=0.65,
        )

    mat_caliper = mats.get("caliper") or mats.get("brake_caliper")
    if mat_caliper is None:
        mat_caliper = _make_wheel_pbr_mat(
            "VultureV8_BrakeCaliperGold", img,
            rough=0.28, metal=0.78, coat=0.16, coat_rough=0.05, spec_ior=0.65,
        )

    return {
        "tire": mat_tire,
        "rim_black": mat_rim_star,
        "rim_barrel": mat_rim_barrel,
        "centerlock": mat_centerlock,
        "rotor": mat_rotor,
        "caliper": mat_caliper,
    }


# ---------------- BMesh Geometry Helpers ----------------

def _q_uv(qx, qy, u, v):
    return spec.wheel_quad_uv(qx, qy, u, v, margin=WHEEL_MARGIN)


def _add_lathe_closed(bm, uv_layer, cx, cy, cz, sx_out, profile_pts, n_seg, uv_fn, mat_idx_fn=None, smooth_fn=None):
    """Revolve a closed profile [(x_local, r_local), ...] around the wheel X-axis (watertight solid)."""
    np_p = len(profile_pts)
    verts = []
    for k in range(n_seg):
        ang = 2.0 * math.pi * k / n_seg
        ca = math.cos(ang)
        sa = math.sin(ang)
        ring = []
        for (px, pr) in profile_pts:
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
    """Watertight manifold loft with triangle-fan end caps sharing ring vertices."""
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


# ---------------- 1. Wide Rounded Endurance Racing Slick Tire ----------------

def _build_tire_mesh(cx, cy, cz, sx_out, rad, wid):
    """Build a watertight 48-segment wide rounded GT3 endurance racing slick tire BMesh.

    Exact bounding box:
      - X in [cx - wid/2, cx + wid/2]  (midpoint == cx, exact physical width = wid)
      - Y in [cy - rad,   cy + rad]    (midpoint == cy, exact physical diam  = 2*rad)
      - Z in [cz - rad,   cz + rad]    (midpoint == cz, exact physical diam  = 2*rad)
    -> 0.000 mm runout after OmegaSim unit normalization!

    UV mapping:
      - Inboard sidewall (j in 0..4)  : Quadrant (0,0) inner dark-rubber core (r_uv <= 0.22)
      - Tread crown      (j in 4..10) : Quadrant (1,0) 4x seamless circumferential repeat
      - Outboard sidewall(j in 10..15): Quadrant (0,0) distortion-free polar ring
                                        (r_uv in [0.275..0.490]), right-handed on BOTH L & R!
    """
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    hw = wid * 0.5
    h_sw = rad - RIM_R  # Authentic 18" GT3 endurance slick sidewall (~0.101 m front, ~0.111 m rear)

    # 15 visible outer profile rings (14 visible quad strips) + 1 concealed carcass bridge = 16 closed rings!
    # Profile is 100% symmetric in X around 0.0 -> zero axial offset!
    prof = [
        # Inboard bead & gently bulged sidewall (j = 0..4)
        (-hw * 0.855, RIM_R * 0.985),                 # 0: inboard bead tuck behind rim lip
        (-hw * 0.918, RIM_R * 1.032),                 # 1: inboard rim-protector bead lip
        (-hw * 1.000, RIM_R + h_sw * 0.44),           # 2: max inboard sidewall bulge (exact -wid/2)
        (-hw * 0.955, RIM_R + h_sw * 0.80),           # 3: rounded slick upper sidewall
        (-hw * 0.835, rad * 0.9840),                  # 4: tread inner edge (u_tread = 0.0)
        # Wide rounded-shoulder endurance racing slick tread crown (j = 5..10)
        (-hw * 0.675, rad * 0.9958),                  # 5
        (-hw * 0.380, rad * 0.9992),                  # 6
        ( 0.000,      rad * 1.0000),                  # 7: tread crown apex (exact rad!)
        ( hw * 0.380, rad * 0.9992),                  # 8
        ( hw * 0.675, rad * 0.9958),                  # 9
        ( hw * 0.835, rad * 0.9840),                  # 10: tread outer edge (u_tread = 1.0)
        # Outboard gently bulged sidewall + crisp rim-protector bead lip (j = 11..14)
        ( hw * 0.955, RIM_R + h_sw * 0.80),           # 11: rounded outer shoulder
        ( hw * 1.000, RIM_R + h_sw * 0.44),           # 12: max outboard sidewall bulge (exact +wid/2)
        ( hw * 0.918, RIM_R * 1.032),                 # 13: crisp outer rim-protector bead lip
        ( hw * 0.855, RIM_R * 0.985),                 # 14: outer bead tuck behind rim flange
        # Concealed inner tire carcass bridge closing torus cleanly inside barrel
        ( 0.000,      RIM_R * 0.980),                 # 15
    ]

    np_p = len(prof)
    n_seg = N_WHEEL_SEG
    tread_repeats = 4  # Exact divisor of 48 -> 12 segments per repeat
    segs_per_rep = n_seg // tread_repeats

    vgrid = []
    for k in range(n_seg):
        ang = 2.0 * math.pi * k / n_seg
        ca = math.cos(ang)  # +Y (up)
        sa = math.sin(ang)  # +Z (front)
        ring = []
        for (px, pr) in prof:
            ring.append(bm.verts.new(spec.to_bl((cx + sx_out * px, cy + pr * ca, cz + pr * sa))))
        vgrid.append(ring)

    r_sw_in = RIM_R * 1.015
    r_sw_out = rad * 0.986

    def _sidewall_polar_uv(k_idx, r_val, outer=True):
        """Seamless right-handed polar UV in Quadrant (0,0) — ZERO seam, NEVER mirrored!"""
        ang = 2.0 * math.pi * (k_idx % n_seg) / n_seg
        scr_up = math.cos(ang)
        scr_right = -sx_out * math.sin(ang)
        s_norm = spec.clamp((r_val - r_sw_in) / max(1e-5, r_sw_out - r_sw_in), 0.0, 1.0)
        if outer:
            r_uv = 0.275 + 0.215 * s_norm
        else:
            r_uv = 0.06 + 0.15 * s_norm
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

            if 4 <= j <= 9:
                # Tread crown -> Quadrant (1,0) periodic 4x around circumference
                u0 = (j - 4) / 6.0
                u1 = (j + 1 - 4) / 6.0
                uvs = [
                    _q_uv(1, 0, u0, rep_k0),
                    _q_uv(1, 0, u0, rep_k1),
                    _q_uv(1, 0, u1, rep_k1),
                    _q_uv(1, 0, u1, rep_k0),
                ]
            elif 10 <= j <= 13:
                # Outboard tire sidewall -> Quadrant (0,0) outer radial ring
                r0, r1 = prof[j][1], prof[jn][1]
                uvs = [
                    _sidewall_polar_uv(k, r0, outer=True),
                    _sidewall_polar_uv(k + 1, r0, outer=True),
                    _sidewall_polar_uv(k + 1, r1, outer=True),
                    _sidewall_polar_uv(k, r1, outer=True),
                ]
            else:
                # Inboard tire sidewall & concealed carcass -> Quadrant (0,0) inner dark core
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


# ---------------- 2. 18" Forged 10-Y-Spoke Rim + Center-Lock Nut + Slotted Rotor ----------------

def _build_forged_10y_rim_and_rotor_mesh(cx, cy, cz, sx_out, wid, dish_depth, is_rear):
    """Build the 18" Forged 10-Y-Spoke (5 Split-Spoke Y-Pairs) Satin-Black GT3 Rim,
    Stepped Outer Flange & Wide Inner Barrel, CNC Brushed-Silver Splined/Hex Center-Lock
    Nut Assembly, and 390mm Ventilated Slotted Cast-Iron Brake Rotor in one multi-material BMesh.

    Material indices:
      0 -> rim_barrel  (Stepped outer rim lip & dark inner barrel)
      1 -> rim_black   (Deep concave hub cup & 10 sculpted forged Y-spokes + Y-crotches)
      2 -> centerlock  (Machined brushed-silver serrated locking collar & hex/domed center-lock nut)
      3 -> rotor       (390mm radial-ground slotted ventilated cast-iron brake rotor + floating bell)
    """
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    hw = wid * 0.5
    n_seg = N_WHEEL_SEG

    lip_x = hw * 0.855            # Sleek outer rim flange axial plane (tucked cleanly inside tire bead!)
    hub_x = lip_x - dish_depth    # Deeply concave forged GT3 spoke hub center plane
    inner_x = -hw * 0.840         # Inboard rim bead flange plane

    def _uv_black(u_loc, v_loc):
        return _q_uv(0, 1, spec.clamp(u_loc, 0.06, 0.94), spec.clamp(v_loc, 0.06, 0.64))

    def _uv_silver(u_loc, v_loc):
        return _q_uv(0, 1, spec.clamp(u_loc, 0.06, 0.94), spec.clamp(v_loc, 0.78, 0.96))

    def _uv_inner_barrel(u_loc, v_loc):
        return _q_uv(1, 1, spec.clamp(u_loc, 0.06, 0.94), spec.clamp(v_loc, 0.08, 0.40))

    # -------------------------------------------------------------------------
    # 1. WATERTIGHT 48-SEG STEPPED OUTER RIM LIP & DEEP INNER BARREL (mat_idx=0)
    #    Inner drum opens cleanly to r = RIM_R * 0.944 = 0.2152 m to clear the
    #    390 mm rotor (0.195 m) AND the 6-piston endurance caliper (r_out = 0.207 m)!
    # -------------------------------------------------------------------------
    barrel_prof = [
        # (x_local, r_local, v_uv, is_outer_satin_black)
        (lip_x - 0.012,  RIM_R * 0.992, 0.14, True),   # 0: outer bead seat behind tire lip
        (lip_x + 0.002,  RIM_R * 1.024, 0.12, True),   # 1: crisp forged outer lip crest
        (lip_x + 0.008,  RIM_R * 1.016, 0.10, True),   # 2: chamfered outer lip front face
        (lip_x + 0.005,  RIM_R * 0.986, 0.14, True),   # 3: outer lip inner bevel
        (lip_x - 0.012,  RIM_R * 0.954, 0.22, True),   # 4: stepped forged spoke-landing shelf
        (lip_x - 0.024,  RIM_R * 0.922, 0.34, True),   # 5: inner spoke register step
        # Dark satin inner barrel drum behind spokes (Quad (1,1) v in [0.08..0.40])
        (lip_x - 0.036,  RIM_R * 0.944, 0.18, False),  # 6: opens wide for caliper clearance (r=0.2152m)
        (inner_x + 0.024, RIM_R * 0.944, 0.28, False), # 7: deep inboard barrel wall
        (inner_x + 0.004, RIM_R * 0.964, 0.34, False), # 8: inboard bead step
        (inner_x - 0.006, RIM_R * 1.012, 0.34, False), # 9: inboard bead lip
        (inner_x + 0.014, RIM_R * 1.012, 0.34, False), # 10: inboard tire-well backside
        (inner_x + 0.028, RIM_R * 0.976, 0.34, False), # 11: concealed backside drum
        (lip_x - 0.022,  RIM_R * 0.976, 0.34, False),  # 12: closes watertight back to point 0!
    ]
    b_pts = [(p[0], p[1]) for p in barrel_prof]

    def _barrel_uv(k, j, ns, np_p):
        p = barrel_prof[j % np_p]
        u_wrap = 0.08 + 0.84 * spec.clamp(k / float(ns), 0.0, 1.0)
        if p[3]:
            return _uv_black(u_wrap, p[2])
        return _uv_inner_barrel(u_wrap, p[2])

    _add_lathe_closed(
        bm, uv, cx, cy, cz, sx_out, b_pts, n_seg,
        uv_fn=_barrel_uv,
        mat_idx_fn=lambda j: 0,
        smooth_fn=lambda j: True,
    )

    # -------------------------------------------------------------------------
    # 2. DEEPLY CONCAVE FORGED CENTRAL HUB CUP & SPOKE ROOT COLLAR (mat_idx=1)
    # -------------------------------------------------------------------------
    hub_prof = [
        (hub_x - 0.016, 0.0620),  # back outer hub boss
        (hub_x + 0.007, 0.0620),  # front spoke-root collar shoulder
        (hub_x + 0.012, 0.0565),  # beveled hub collar rim
        (hub_x + 0.002, 0.0495),  # recessed center-lock bore pocket lip
        (hub_x - 0.006, 0.0450),  # deep machined center-lock seat floor
        (hub_x - 0.006, 0.0260),  # inner spindle bore
        (hub_x - 0.016, 0.0260),  # closes watertight
    ]
    _add_lathe_closed(
        bm, uv, cx, cy, cz, sx_out, hub_prof, 24,
        uv_fn=lambda k, j, ns, np_p: _uv_black(spec.clamp(k / float(ns), 0.0, 1.0), 0.24 + 0.34 * ((j % np_p) / float(np_p))),
        mat_idx_fn=lambda j: 1,
    )

    # -------------------------------------------------------------------------
    # 3. 5 FORGED SPLIT-SPOKE Y-PAIRS = 10 SLENDER CONCAVE SPOKES (mat_idx=1)
    #    Calibrated 1:1 to ref_01_front34_81.png & ref_02_rear34_81.png:
    #    - Unmistakable 5 tight split-spoke Y-pairs (27.6 deg within each Y-pair
    #      vs 44.4 deg wide open brake-view window between adjacent Y-pairs!).
    #    - Each pair emerges tightly fused from a sculpted forged Y-stem at the
    #      recessed hub collar, branches gracefully outward into twin beveled
    #      axially-deep forged motorsport blades sweeping to the outer lip!
    # -------------------------------------------------------------------------
    spoke_phase = 0.18 if not is_rear else 0.52

    # Radial stations along each half-arm of a Y-pair:
    # (r_frac_of_RIM_R, d_ang_deg, s_axial_curve, half_width_m, axial_depth_m)
    y_stations = (
        (0.235,  4.4, 0.08, 0.0086, 0.0230),  # 0: fused twin root inside forged Y-stem at hub
        (0.320,  6.8, 0.20, 0.0076, 0.0220),  # 1: crisp forged Y-branch crotch shoulder
        (0.455, 10.6, 0.44, 0.0068, 0.0210),  # 2: pronounced curved Y-splay sweep!
        (0.640, 12.8, 0.70, 0.0064, 0.0200),  # 3: sculpted slender forged blade waist
        (0.830, 13.7, 0.85, 0.0072, 0.0195),  # 4: sweeping outward into barrel rim shelf
        (0.958, 13.8, 0.79, 0.0088, 0.0200),  # 5: flared forged pad nested into outer flange
    )

    def _forged_spoke_ring(r_val, ang_rad, x_front, hw_sp, depth_x):
        """8-point chamfered deep-rib forged GT3 spoke cross-section in OmegaSim coords."""
        ca, sa = math.cos(ang_rad), math.sin(ang_rad)
        ty, tz = -sa, ca
        x_back = x_front - depth_x
        ch_w = hw_sp * 0.34
        ch_x = min(0.0036, depth_x * 0.18)
        sec_2d = (
            (-hw_sp * 0.80,       x_back),
            ( hw_sp * 0.80,       x_back),
            ( hw_sp * 1.00,       x_back + ch_x),
            ( hw_sp * 0.94,       x_front - ch_x),
            ( hw_sp - ch_w,       x_front),
            (-(hw_sp - ch_w),     x_front),
            (-hw_sp * 0.94,       x_front - ch_x),
            (-hw_sp * 1.00,       x_back + ch_x),
        )
        return [
            (cx + sx_out * x_loc, cy + ca * r_val + ty * t_off, cz + sa * r_val + tz * t_off)
            for (t_off, x_loc) in sec_2d
        ]

    def _spoke_uv(ir, j, nr, ns):
        v_s = 0.12 if j in (4, 5) else (0.28 if j in (3, 6) else 0.52)
        return _uv_black(0.10 + 0.80 * (ir / max(1.0, nr - 1.0)), v_s)

    for p in range(5):
        ang_pair = 2.0 * math.pi * p / 5.0 + spoke_phase
        for side_s in (-1.0, 1.0):
            rings_arm = []
            for (rf, d_deg, s_ax, hw_sp, dep_x) in y_stations:
                ang_a = ang_pair + side_s * math.radians(d_deg)
                x_fr = hub_x + dish_depth * s_ax
                rings_arm.append(_forged_spoke_ring(RIM_R * rf, ang_a, x_fr, hw_sp, dep_x))
            _add_manifold_loft(
                bm, uv, rings_arm, uv_fn=_spoke_uv,
                cap_start=True, cap_end=True, smooth=True, mat_idx=1,
            )

        # Sculpted forged Y-stem / crotch gusset bridging the twin arms cleanly at the hub!
        ca_p, sa_p = math.cos(ang_pair), math.sin(ang_pair)
        ty_p, tz_p = -sa_p, ca_p
        crotch_rings = []
        for (r_c, hw_c, xf_c, xb_c) in (
            (0.0500, 0.0115, hub_x + dish_depth * 0.07, hub_x - 0.016),
            (0.0640, 0.0128, hub_x + dish_depth * 0.13, hub_x - 0.015),
            (0.0780, 0.0116, hub_x + dish_depth * 0.20, hub_x - 0.013),
            (0.0860, 0.0082, hub_x + dish_depth * 0.22, hub_x - 0.011),
        ):
            sec_c = (
                (-hw_c, xb_c),
                ( hw_c, xb_c),
                ( hw_c * 0.88, xf_c),
                (-hw_c * 0.88, xf_c),
            )
            crotch_rings.append([
                (cx + sx_out * xl, cy + ca_p * r_c + ty_p * tl, cz + sa_p * r_c + tz_p * tl)
                for (tl, xl) in sec_c
            ])
        _add_manifold_loft(
            bm, uv, crotch_rings,
            uv_fn=lambda ir, j, nr, ns: _uv_black(0.2 + 0.6 * (ir / max(1.0, nr - 1.0)), 0.30 if j in (2, 3) else 0.54),
            cap_start=True, cap_end=True, smooth=True, mat_idx=1,
        )

    # -------------------------------------------------------------------------
    # 4. MACHINED BRUSHED-SILVER CENTER-LOCK SPLINE RING & HEX NUT (mat_idx=2)
    #    Calibrated 1:1 to crop_front_wheel.png & crop_rear_wheel.png:
    #    (a) 24-tooth fine serrated machined aluminum center-lock flange ring
    #    (b) Chamfered hexagonal center-lock drive nut flange
    #    (c) Protruding machined silver cylindrical center-lock cap with
    #        recessed safety retaining-clip groove & chamfered solid face!
    # -------------------------------------------------------------------------
    # 4a. 24-Tooth Fine Serrated Machined Aluminum Center-Lock Collar (48-seg, divisible by 4!)
    n_spl = 48
    spl_rings = []
    for (x_off, r_base, tooth_amp, v_sl) in (
        (-0.005, 0.0422, 0.0012, 0.93),
        ( 0.004, 0.0430, 0.0015, 0.82),
        ( 0.009, 0.0416, 0.0014, 0.79),
        ( 0.011, 0.0340, 0.0004, 0.85),
    ):
        ring = []
        for k in range(n_spl):
            ang = 2.0 * math.pi * k / n_spl
            r_t = r_base + (tooth_amp if (k % 2 == 0) else -tooth_amp)
            ring.append((cx + sx_out * (hub_x + x_off), cy + r_t * math.cos(ang), cz + r_t * math.sin(ang)))
        spl_rings.append((ring, v_sl))

    _add_manifold_loft(
        bm, uv, [r for (r, _v) in spl_rings],
        uv_fn=lambda ir, j, nr, ns: _uv_silver(0.08 + 0.84 * spec.clamp(j / max(1.0, ns), 0.0, 1.0), spl_rings[min(ir, len(spl_rings) - 1)][1]),
        cap_start=True, cap_end=True, smooth=False, mat_idx=2,
    )

    # 4b. Chamfered Hexagonal Center-Lock Drive Nut Collar (18-point beveled hex)
    hex_2d = []
    for side in range(6):
        a0 = 2.0 * math.pi * side / 6.0
        a1 = 2.0 * math.pi * (side + 1) / 6.0
        p0, p1 = (math.cos(a0), math.sin(a0)), (math.cos(a1), math.sin(a1))
        for th in (0.10, 0.50, 0.90):
            hex_2d.append((p0[0] * (1.0 - th) + p1[0] * th, p0[1] * (1.0 - th) + p1[1] * th))

    hex_rings = []
    for (x_off, r_h) in (
        (0.007, 0.0335),
        (0.017, 0.0330),
        (0.021, 0.0295),
    ):
        hex_rings.append([
            (cx + sx_out * (hub_x + x_off), cy + hy * r_h, cz + hz * r_h)
            for (hy, hz) in hex_2d
        ])
    _add_manifold_loft(
        bm, uv, hex_rings,
        uv_fn=lambda ir, j, nr, ns: _uv_silver(0.10 + 0.80 * spec.clamp(j / max(1.0, ns), 0.0, 1.0), 0.80 + 0.06 * (ir / max(1.0, nr - 1.0))),
        cap_start=True, cap_end=True, smooth=False, mat_idx=2,
    )

    # 4c. Protruding Machined Silver Center-Lock Cap with Safety Retaining-Clip Groove (24-seg!)
    nut_protrude = 0.036 if not is_rear else 0.042
    cap_stations = (
        (hub_x + 0.015,                0.0265, 0.84),  # base seated in hex nut
        (hub_x + nut_protrude - 0.011, 0.0260, 0.80),  # cylindrical drive nose
        (hub_x + nut_protrude - 0.008, 0.0232, 0.94),  # recessed safety retaining-clip groove!
        (hub_x + nut_protrude - 0.005, 0.0258, 0.80),  # front retaining shoulder
        (hub_x + nut_protrude,         0.0252, 0.79),  # outer cap edge
        (hub_x + nut_protrude + 0.003, 0.0220, 0.78),  # crisp 45-deg CNC chamfer
        (hub_x + nut_protrude + 0.004, 0.0100, 0.82),  # brushed silver front face
    )
    cap_rings = [
        [
            (cx + sx_out * px,
             cy + pr * math.cos(2.0 * math.pi * k / 24),
             cz + pr * math.sin(2.0 * math.pi * k / 24))
            for k in range(24)
        ]
        for (px, pr, _v) in cap_stations
    ]
    _add_manifold_loft(
        bm, uv, cap_rings,
        uv_fn=lambda ir, j, nr, ns: _uv_silver(
            0.10 + 0.80 * spec.clamp(j / max(1.0, ns), 0.0, 1.0),
            cap_stations[min(ir, len(cap_stations) - 1)][2],
        ),
        cap_start=True, cap_end=True, smooth=True, mat_idx=2,
    )

    # -------------------------------------------------------------------------
    # 5. 390mm VENTILATED SLOTTED CAST-IRON/STEEL BRAKE ROTOR + FLOATING BELL (mat_idx=3)
    #    Quadrant (1,1) v in [0.53..0.75] — prominently visible between the 5 Y-spoke pairs!
    # -------------------------------------------------------------------------
    r_disc = R_ROTOR               # 0.1950 m (390 mm endurance GT3 brake rotor!)
    x_disc_out = hub_x - 0.016     # Clean axial spacing behind concave spokes & hub
    x_disc_in = x_disc_out - 0.028 # Heavy-duty 28 mm ventilated endurance disc
    x_vane_mid = 0.5 * (x_disc_out + x_disc_in)

    rotor_prof = [
        # (x_local, r_local, v_uv_in_q11)
        (x_disc_in - 0.004,  0.044,          0.53),  # floating rotor bell inner wall
        (x_disc_out + 0.010, 0.044,          0.53),  # bell outer flange
        (x_disc_out + 0.010, 0.098,          0.54),  # dark anodized floating hat face
        (x_disc_out + 0.001, 0.108,          0.56),  # floating bobbin step
        # Radial-ground slotted outboard cast-iron friction face
        (x_disc_out,         0.112,          0.59),
        (x_disc_out,         r_disc * 0.78,  0.67),
        (x_disc_out,         r_disc,         0.75),
        # Ventilated outer perimeter with dark recessed cooling-vane channel!
        (x_disc_out - 0.007, r_disc,         0.74),
        (x_vane_mid + 0.004, r_disc - 0.013, 0.53),
        (x_vane_mid - 0.004, r_disc - 0.013, 0.53),
        (x_disc_in + 0.007,  r_disc,         0.74),
        # Inboard swept friction face
        (x_disc_in,          r_disc,         0.75),
        (x_disc_in,          0.106,          0.58),
        (x_disc_in - 0.004,  0.098,          0.54),
    ]
    rot_pts = [(p[0], p[1]) for p in rotor_prof]
    _add_lathe_closed(
        bm, uv, cx, cy, cz, sx_out, rot_pts, 36,
        uv_fn=lambda k, j, ns, np_p: _q_uv(1, 1, spec.clamp(k / float(ns), 0.0, 1.0), rotor_prof[j % np_p][2]),
        mat_idx_fn=lambda j: 3,
        smooth_fn=lambda j: True,
    )

    return bm


# ---------------- 3. Static 6-Piston Monoblock Endurance Brake Caliper ----------------

def _add_endurance_6piston_caliper(bm, uv, cx, cy, cz, sx_out, x_disc_ctr, r_disc, ang_center_deg):
    """Build a prominent sculpted 6-piston monoblock GT3 endurance brake caliper
    (anodized gold-amber/gunmetal with 3 outboard piston-bore bosses and bolted bridge)
    mounted cleanly inside the inner barrel behind the 10-Y spokes.

    Mapped into Quadrant (1,1):
      - Anodized gold-titanium body: v in [0.83..0.91]
      - Gunmetal bolted bridge & piston caps: v in [0.94..0.97]
    """
    def _uv_body(u_loc, v_loc):
        return _q_uv(1, 1, 0.08 + 0.84 * spec.clamp(u_loc, 0.0, 1.0), 0.83 + 0.07 * spec.clamp(v_loc, 0.0, 1.0))

    def _uv_bolt(u_loc, v_loc):
        return _q_uv(1, 1, 0.08 + 0.84 * spec.clamp(u_loc, 0.0, 1.0), 0.94 + 0.03 * spec.clamp(v_loc, 0.0, 1.0))

    # Radial envelope: straddles 390mm rotor (0.195 m), clears inner barrel drum (0.2152 m)!
    r_in = r_disc - 0.056     # 0.139 m (prominently visible through outer spoke windows!)
    r_out = r_disc + 0.0125   # 0.2075 m (7.7 mm radial clearance inside 0.2152 m inner barrel!)
    hw_x = 0.0265             # straddles 28 mm ventilated disc with sturdy 12.5 mm monoblock walls

    # 1. Sculpted 9-station curved monoblock caliper body spanning 54 deg along rotor arc
    arc_rings = []
    for i in range(9):
        t = i / 8.0
        ang = math.radians(ang_center_deg + (t - 0.5) * 54.0)
        ca, sa = math.cos(ang), math.sin(ang)
        end_taper = 1.0 - 0.22 * ((2.0 * t - 1.0) ** 4)
        hx = hw_x * end_taper
        ro_e = r_in + (r_out - r_in) * (0.86 + 0.14 * math.sin(t * math.pi))
        ri_e = r_in + 0.005 * ((2.0 * t - 1.0) ** 2)
        ch_r = 0.0070
        ch_x = 0.0060
        sec = (
            (ri_e + ch_r, -hx),
            (ro_e - ch_r, -hx),
            (ro_e,        -hx + ch_x),
            (ro_e,         hx - ch_x),
            (ro_e - ch_r,  hx),
            (ri_e + ch_r,  hx),
            (ri_e,         hx - ch_x),
            (ri_e,        -hx + ch_x),
        )
        arc_rings.append([
            (cx + sx_out * (x_disc_ctr + dx_l), cy + rr * ca, cz + rr * sa)
            for (rr, dx_l) in sec
        ])

    _add_manifold_loft(
        bm, uv, arc_rings,
        uv_fn=lambda ir, j, nr, ns: _uv_body(ir / max(1.0, nr - 1.0), j / max(1.0, ns)),
        cap_start=True, cap_end=True, smooth=True, mat_idx=0,
    )

    # 2. Three Sculpted Outboard Hydraulic Piston-Bore Bosses (6-piston = 3 outboard + 3 inboard!)
    r_piston = r_in + (r_out - r_in) * 0.45
    for d_ang, r_rad in ((-15.5, 0.0135), (0.0, 0.0150), (15.5, 0.0135)):
        ang = math.radians(ang_center_deg + d_ang)
        py_p = cy + r_piston * math.cos(ang)
        pz_p = cz + r_piston * math.sin(ang)
        p_rings = []
        for (x_off, r_p) in (
            (hw_x - 0.003, r_rad),
            (hw_x + 0.004, r_rad * 0.94),
            (hw_x + 0.006, r_rad * 0.72),
        ):
            p_rings.append([
                (cx + sx_out * (x_disc_ctr + x_off),
                 py_p + r_p * math.cos(2.0 * math.pi * k / 12),
                 pz_p + r_p * math.sin(2.0 * math.pi * k / 12))
                for k in range(12)
            ])
        _add_manifold_loft(
            bm, uv, p_rings,
            uv_fn=lambda ir, j, nr, ns: _uv_bolt(j / max(1.0, ns), 0.5) if ir >= 2 else _uv_body(j / max(1.0, ns), 0.4),
            cap_start=True, cap_end=True, smooth=True, mat_idx=0,
        )

    # 3. Twin Machined Gunmetal Bridge-Bolt Straps spanning across caliper top arch
    for d_ang in (-10.0, 10.0):
        b_rings = []
        for x_off in (-hw_x * 0.82, 0.0, hw_x * 0.82):
            ring = []
            for (da, dr) in ((-2.4, -0.003), (2.4, -0.003), (2.0, 0.0045), (-2.0, 0.0045)):
                ang = math.radians(ang_center_deg + d_ang + da)
                rr = r_out + dr
                ring.append((cx + sx_out * (x_disc_ctr + x_off), cy + rr * math.cos(ang), cz + rr * math.sin(ang)))
            b_rings.append(ring)
        _add_manifold_loft(
            bm, uv, b_rings,
            uv_fn=lambda ir, j, nr, ns: _uv_bolt(ir / max(1.0, nr - 1.0), j / max(1.0, ns)),
            cap_start=True, cap_end=True, smooth=False, mat_idx=0,
        )


# ---------------- Public Wheel Assembly Entrypoint ----------------

def build_wheels(mats, tex_files):
    """Build all 4 Vulture V8 GT3 wheels in Blender plus static 6-piston endurance calipers.

    Export convention (100% compatible with tools/blender_ferrari412p.py & OmegaSim):
      - Front-Left (VL) & Rear-Left (HL): tagged os_gruppe='rad', os_rolle='rad',
        with os_extra={'achse': 'vorn'/'hinten', 'unit_ctr', 'unit_diam', 'unit_wid'}
        (plus aliases 'unit_center', 'unit_d', 'unit_w') for exact unit-wheel normalization.
      - Front-Right (VR) & Rear-Right (HR): full Cycles preview meshes tagged
        os_gruppe='skip', os_extra={'skip_export': True}.
      - Static 6-piston endurance brake calipers (Rad_Bremssaettel) at all 4 hubs:
        tagged os_gruppe='auto', os_rolle='anbau' so calipers stay fixed on uprights!
    """
    if isinstance(tex_files, dict):
        base_tex = tex_files.get("wheel", spec.TEX_FILES["wheel"])
    else:
        base_tex = spec.TEX_FILES["wheel"]

    wm = _resolve_wheel_materials(mats)
    objs = []

    # (suffix, achse, center_os, diam, wid, dish_depth, is_rear, export_rad)
    wheel_configs = (
        ("VL", "vorn",   ( spec.FRONT_X, spec.FRONT_R, spec.Z_FRONT_AXLE), spec.FRONT_D, spec.FRONT_W, 0.056, False, True),
        ("VR", "vorn",   (-spec.FRONT_X, spec.FRONT_R, spec.Z_FRONT_AXLE), spec.FRONT_D, spec.FRONT_W, 0.056, False, False),
        ("HL", "hinten", ( spec.REAR_X,  spec.REAR_R,  spec.Z_REAR_AXLE),  spec.REAR_D,  spec.REAR_W,  0.074, True,  True),
        ("HR", "hinten", (-spec.REAR_X,  spec.REAR_R,  spec.Z_REAR_AXLE),  spec.REAR_D,  spec.REAR_W,  0.074, True,  False),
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
                "unit_center": [float(cx), float(cy), float(cz)],
                "unit_d": float(diam),
                "unit_w": float(wid),
            }
            grp_w = "rad"
        else:
            extra = {"skip_export": True}
            grp_w = "skip"

        # 1. Wide Rounded Endurance Racing Slick Tire (Reifen_*)
        bm_t = _build_tire_mesh(cx, cy, cz, sx_out, rad, wid)
        obj_tire = spec.finish_obj(
            bm_t, f"Reifen_{w_suf}", wm["tire"], "rad",
            grp=grp_w, tex_fn=base_tex, extra=extra, sharp_deg=55.0,
        )
        objs.append(obj_tire)

        # 2. 18" Forged 10-Y-Spoke Rim + Silver Center-Lock Nut + 390mm Slotted Rotor (Felge_*)
        bm_r = _build_forged_10y_rim_and_rotor_mesh(cx, cy, cz, sx_out, wid, dish_depth, is_rear)
        obj_rim = spec.finish_obj(
            bm_r, f"Felge_{w_suf}", wm["rim_barrel"], "rad",
            grp=grp_w, tex_fn=base_tex, extra=extra, sharp_deg=38.0,
        )
        obj_rim.data.materials.append(wm["rim_black"])
        obj_rim.data.materials.append(wm["centerlock"])
        obj_rim.data.materials.append(wm["rotor"])
        objs.append(obj_rim)

        # 3. Static 6-Piston Monoblock Endurance Brake Caliper tucked behind spokes
        #    Front: upper-aft quadrant (-32 deg from +Y, matches ref_01 & minimizes steer swing)
        #    Rear : upper-forward quadrant (+44 deg from +Y, matches ref_02!)
        hw = wid * 0.5
        hub_x = hw * 0.855 - dish_depth
        x_disc_ctr = hub_x - 0.030  # exact centerline of 28mm ventilated disc (out=-0.016, in=-0.044)
        cal_ang_deg = -32.0 if not is_rear else 44.0
        _add_endurance_6piston_caliper(bm_cal, uv_cal, cx, cy, cz, sx_out, x_disc_ctr, R_ROTOR, cal_ang_deg)

    # Export stationary 4-wheel 6-piston endurance calipers as static chassis hardware!
    obj_cal = spec.finish_obj(
        bm_cal, "Rad_Bremssaettel", wm["caliper"], "anbau",
        grp="auto", tex_fn=base_tex, extra={}, sharp_deg=38.0,
    )
    objs.append(obj_cal)

    return objs
