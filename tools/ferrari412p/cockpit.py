#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Gran Turismo 7-grade VR 3D Cockpit Builder & Exporter for the 1967 Ferrari 412P (OmegaSim).

Builds and exports:
  - Dedicated 2048x2048 PBR Albedo atlas      (`cockpit_atlas.webp`)
  - Dedicated 2048x2048 Tangent Normal atlas  (`cockpit_atlas_n.webp`)
  - Quantized k16 cockpit mesh binary         (`cockpit.bin`)
  - OmegaSim v2 VR cockpit metadata           (`cockpit.json`)
  - Optional Cycles driver-POV proof render   (`render_proof_path`)

Coordinate systems:
  - All parametric construction runs in exact `spec.py` OmegaSim world coordinates
    (+X = Left, +Y = Up from road = 0, +Z = Front).
  - On export to `cockpit.bin`, every vertex is shifted into OmegaSim `aufbau`-local
    space (`y_aufbau = y_world - BODEN`) so the interior aligns to sub-millimeter
    precision with `auto.bin` (which is also drawn with the `aufbau` matrix).
  - `vr_eye` and `lenkrad.pivot` are exported in `aufbau`-local space; `spiegel`
    virtual camera positions are exported in road-ground world height matching
    OmegaSim's `vfCockpitSpiegelAktualisieren` (`60d-virtuell.js`).
  - Zero real trademarks: de-branded exclusively to `VELIA`, `CAVALLO`, `CORSA`.

Public API:
  build_and_export_cockpit(out_dir=None, render_proof_path=None) -> dict
"""
import io
import json
import math
import os
import sys
import tempfile

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

try:
    import bpy
    import bmesh
    from mathutils import Matrix, Vector
except ImportError:
    bpy = None
    bmesh = None
    Matrix = None
    Vector = None

HERE = os.path.dirname(os.path.abspath(__file__))
TOOLS_DIR = os.path.dirname(HERE)
REPO = os.path.dirname(TOOLS_DIR)
for _p in (HERE, TOOLS_DIR, os.path.join(TOOLS_DIR, "blender")):
    if _p not in sys.path:
        sys.path.insert(0, _p)

import bin_kompakt
import body as fbody
import spec

try:
    import cycles_utils
except ImportError:
    cycles_utils = None


# ==============================================================================
# 4x4 Dedicated 2048x2048 Cockpit Atlas Layout (PIL top-down = WebGL v_os)
# ==============================================================================
ATLAS_SIZE = 2048
TILE_PX = 512

# Row 0
T_CRINKLE      = (0, 0)  # Crinkle-black textured aluminum dash
T_ALU_BRUSH    = (1, 0)  # Brushed bare aluminum monocoque sheet + seam/rivets
T_CHROME       = (2, 0)  # Mirror-polished chrome & turned billet
T_SILL_LEATHER = (3, 0)  # Black stitched horizontal-ribbed leather sill bolster
# Row 1
T_CORDUROY     = (0, 1)  # Crimson-red & black woven ribbed corduroy seat fabric
T_PERF_LEATHER = (1, 1)  # Perforated black wheel leather + white contrast stitch
T_HARNESS      = (2, 1)  # Black diagonal-twill nylon racing harness webbing
T_WALNUT       = (3, 1)  # Dark turned walnut/bakelite shift knob & trim
# Row 2
T_SWITCH_STRIP = (0, 2)  # 6 riveted white-on-black toggle switch label plates
T_WIRE_MESH    = (1, 2)  # Circular chrome wire-mesh fresh-air dash vent core
T_HORN_CREST   = (2, 2)  # TL: Yellow stallion crest; TR: CORSA plate; Bot: Red/Tag
T_PEDAL_ALLOY  = (3, 2)  # Sandblasted cast-aluminum pedal & shifter gate plate
# Row 3 (Note: gauges placed in (0,3) & (2,3) — never clobbered by dynTex!)
T_GAUGES_A     = (0, 3)  # VELIA 10k RPM Tach, 320 KM/H Speedo, OLIO Pressure
T_DASH_DETAIL  = (1, 3)  # Rivet band, dark anodized spoke metal, FUSIBILI box
T_GAUGES_B     = (2, 3)  # VELIA ACQUA Temp, BENZINA Fuel, AMPS Ammeter
T_HEADLINER    = (3, 3)  # Flocked charcoal headliner, dark cavity void, red ext.


# Exact sub-boxes (u0, v0, u1, v1) inside 512x512 tiles (top-down normalized)
# Tile (0, 3) T_GAUGES_A:
UV_G_TACH   = (14 / 512,  14 / 512, 250 / 512, 250 / 512)  # center (132,132) r=118
UV_G_SPEEDO = (262 / 512, 14 / 512, 498 / 512, 250 / 512)  # center (380,132) r=118
UV_G_OIL    = (152 / 512, 278 / 512, 360 / 512, 486 / 512) # center (256,382) r=104
# Tile (2, 3) T_GAUGES_B:
UV_G_ACQUA   = (20 / 512,  20 / 512, 244 / 512, 244 / 512) # center (132,132) r=112
UV_G_BENZINA = (268 / 512, 20 / 512, 492 / 512, 244 / 512) # center (380,132) r=112
UV_G_AMPS    = (150 / 512, 276 / 512, 362 / 512, 488 / 512)# center (256,382) r=106
# Tile (2, 2) T_HORN_CREST:
UV_STALLION_CREST = (16 / 512, 16 / 512, 240 / 512, 240 / 512)
UV_CORSA_PLATE    = (272 / 512, 76 / 512, 492 / 512, 180 / 512)
UV_PURE_CRIMSON   = (24 / 512, 280 / 512, 232 / 512, 488 / 512)
UV_SPEC_TAG       = (272 / 512, 280 / 512, 492 / 512, 400 / 512)
UV_AMBER_JEWEL    = (272 / 512, 418 / 512, 372 / 512, 492 / 512)
UV_GREEN_JEWEL    = (392 / 512, 418 / 512, 492 / 512, 492 / 512)
# Tile (1, 3) T_DASH_DETAIL:
UV_ANODIZED_BLK   = (24 / 512, 24 / 512, 232 / 512, 232 / 512)
UV_FUSIBILI       = (268 / 512, 24 / 512, 492 / 512, 232 / 512)
UV_DARK_RUBBER    = (24 / 512, 280 / 512, 488 / 512, 488 / 512)
# Tile (3, 3) T_HEADLINER:
UV_ALCANTARA      = (16 / 512, 16 / 512, 496 / 512, 240 / 512)
UV_CAVITY_VOID    = (16 / 512, 272 / 512, 240 / 512, 496 / 512)
UV_EXTINGUISHER   = (268 / 512, 272 / 512, 496 / 512, 496 / 512)
# Tile (1, 1) T_PERF_LEATHER:
UV_WHEEL_LEATHER  = (16 / 512, 16 / 512, 496 / 512, 376 / 512)
UV_WHEEL_STITCH   = (16 / 512, 392 / 512, 496 / 512, 496 / 512)

SWITCH_LABELS = ("LIGHTS", "PUMPS", "FANS", "WIPERS", "DE-MIST", "HORN")


def _load_font(size, bold=True, mono=False):
    candidates = []
    if mono:
        candidates.extend(["consolab.ttf", "consola.ttf", "lucon.ttf"])
    elif bold:
        candidates.extend(["bahnschrift.ttf", "arialbd.ttf", "segoeuib.ttf", "verdanab.ttf"])
    else:
        candidates.extend(["arial.ttf", "segoeui.ttf", "verdana.ttf"])
    for fname in candidates:
        for base in ("C:/Windows/Fonts", "/usr/share/fonts/truetype/dejavu"):
            fp = os.path.join(base, fname)
            if os.path.isfile(fp):
                try:
                    return ImageFont.truetype(fp, int(size))
                except Exception:
                    pass
    return ImageFont.load_default()


def _tile_bounds_os(tile, sub=(0.0, 0.0, 1.0, 1.0), pad=0.004):
    """Return top-down OmegaSim UV box (u0, v0, du, dv) inside 4x4 atlas."""
    col, row = tile
    tu0 = col * 0.25 + pad
    tv0 = row * 0.25 + pad
    tdu = 0.25 - 2.0 * pad
    tdv = 0.25 - 2.0 * pad
    su0, sv0, su1, sv1 = sub
    return tu0 + su0 * tdu, tv0 + sv0 * tdv, (su1 - su0) * tdu, (sv1 - sv0) * tdv


def _height_to_normal_rgb(h_arr, strength=2.6):
    """Convert float32 heightfield (H, W) in [0..1] into OpenGL tangent-space normal RGB uint8."""
    gy, gx = np.gradient(h_arr.astype(np.float32))
    dx = -gx * float(strength)
    dy = gy * float(strength)
    dz = np.ones_like(dx, dtype=np.float32)
    inv_len = 1.0 / np.sqrt(dx * dx + dy * dy + dz * dz + 1e-8)
    nx = (dx * inv_len) * 0.5 + 0.5
    ny = (dy * inv_len) * 0.5 + 0.5
    nz = (dz * inv_len) * 0.5 + 0.5
    out = np.stack([nx, ny, nz], axis=-1)
    return np.clip(np.round(out * 255.0), 0, 255).astype(np.uint8)


# ==============================================================================
# High-Resolution 2048x2048 PBR Albedo & Normal Atlas Generator
# ==============================================================================
def _draw_velia_dial(canvas_rgb, canvas_h, cx, cy, r, title, subtitle, labels,
                     a0_deg, a1_deg, red_from=None, amber_arc=None,
                     odometer=None, top_crest=None, minor_per_major=4):
    """Draw a 2x-supersampled museum-grade 1967 VELIA analog dial face (NO painted needle — 3D needles used!)."""
    SS = 2
    box = int((r + 20) * 2 * SS)
    im = Image.new("RGBA", (box, box), (0, 0, 0, 0))
    dr = ImageDraw.Draw(im)
    hc = box * 0.5
    R = r * SS

    # Deep velvety jet-black vintage face (matches Photos 2 & 3!)
    dr.ellipse([hc - R - 8, hc - R - 8, hc + R + 8, hc + R + 8], fill=(16, 17, 20, 255))
    dr.ellipse([hc - R - 2, hc - R - 2, hc + R + 2, hc + R + 2], fill=(6, 7, 9, 255))
    dr.ellipse([hc - R * 0.96, hc - R * 0.96, hc + R * 0.96, hc + R * 0.96], fill=(8, 9, 11, 255))
    # Subtle fine inner stepped chapter ring
    dr.ellipse([hc - R * 0.91, hc - R * 0.91, hc + R * 0.91, hc + R * 0.91],
               outline=(38, 40, 45, 255), width=max(2, int(R * 0.012)))

    # Optional redline or reserve warning arc
    if red_from is not None:
        a_start = a0_deg + (a1_deg - a0_deg) * red_from
        arc_r = R * 0.855
        bbox = [hc - arc_r, hc - arc_r, hc + arc_r, hc + arc_r]
        dr.arc(bbox, start=a_start, end=a1_deg, fill=(220, 34, 26, 255), width=max(5, int(R * 0.068)))
    if amber_arc is not None:
        f0, f1 = amber_arc
        a_s = a0_deg + (a1_deg - a0_deg) * f0
        a_e = a0_deg + (a1_deg - a0_deg) * f1
        arc_r = R * 0.855
        bbox = [hc - arc_r, hc - arc_r, hc + arc_r, hc + arc_r]
        dr.arc(bbox, start=a_s, end=a_e, fill=(235, 165, 22, 255), width=max(5, int(R * 0.055)))

    # Crisp tick marks (major, medium, minor)
    n_maj = len(labels)
    total_steps = max(1, (n_maj - 1) * minor_per_major)
    for k in range(total_steps + 1):
        frac = k / float(total_steps)
        ang = math.radians(a0_deg + (a1_deg - a0_deg) * frac)
        is_maj = (k % minor_per_major == 0)
        is_mid = (minor_per_major >= 4 and (k % (minor_per_major // 2) == 0) and not is_maj)
        is_red = (red_from is not None and frac >= red_from - 1e-4)
        col = (232, 46, 36, 255) if is_red else (244, 240, 228, 255)
        r_in = R * (0.715 if is_maj else (0.775 if is_mid else 0.825))
        r_out = R * 0.905
        w_t = max(2, int(R * (0.026 if is_maj else (0.017 if is_mid else 0.011))))
        ca, sa = math.cos(ang), math.sin(ang)
        dr.line([(hc + ca * r_in, hc + sa * r_in), (hc + ca * r_out, hc + sa * r_out)], fill=col, width=w_t)

    # Crisp vintage instrument numerals
    f_num = _load_font(max(14, int(R * 0.165)), bold=True)
    for i, txt in enumerate(labels):
        if not txt:
            continue
        frac = i / float(max(1, n_maj - 1))
        ang = math.radians(a0_deg + (a1_deg - a0_deg) * frac)
        is_red = (red_from is not None and frac >= red_from - 1e-4)
        col = (238, 56, 42, 255) if is_red else (246, 242, 230, 255)
        r_tx = R * 0.565
        tx = hc + math.cos(ang) * r_tx
        ty = hc + math.sin(ang) * r_tx
        dr.text((tx, ty), txt, fill=col, font=f_num, anchor="mm")

    # Top brand header (de-branded CAVALLO or VELIA!)
    if top_crest:
        f_top = _load_font(max(12, int(R * 0.115)), bold=True)
        dr.text((hc, hc - R * 0.285), top_crest, fill=(238, 232, 212, 255), font=f_top, anchor="mm")

    # Odometer mechanical roller drum (Speedometer)
    if odometer:
        ow, oh = R * 0.56, R * 0.16
        ox0, oy0 = hc - ow * 0.5, hc + R * 0.21
        dr.rectangle([ox0, oy0, ox0 + ow, oy0 + oh], fill=(8, 9, 11, 255), outline=(120, 124, 130, 255), width=2)
        f_odo = _load_font(max(11, int(R * 0.11)), bold=True, mono=True)
        dr.text((hc, oy0 + oh * 0.52), odometer, fill=(236, 232, 220, 255), font=f_odo, anchor="mm")

    # Main dial title & VELIA maker mark
    f_tit = _load_font(max(12, int(R * 0.125)), bold=True)
    y_tit = hc + R * (0.49 if odometer else 0.30)
    dr.text((hc, y_tit), title, fill=(242, 238, 226, 255), font=f_tit, anchor="mm")
    if subtitle:
        f_sub = _load_font(max(10, int(R * 0.095)), bold=False)
        dr.text((hc, y_tit + R * 0.155), subtitle, fill=(192, 188, 178, 255), font=f_sub, anchor="mm")

    # Subtle center pin seat ring (physical 3D needle hub sits right on top!)
    dr.ellipse([hc - R * 0.11, hc - R * 0.11, hc + R * 0.11, hc + R * 0.11],
               fill=(22, 24, 28, 255), outline=(72, 76, 84, 255), width=2)

    # Downsample 2x -> 1x with LANCZOS for silky-crisp anti-aliasing
    small = im.resize((box // SS, box // SS), Image.LANCZOS)
    px0 = int(round(cx - small.width * 0.5))
    py0 = int(round(cy - small.height * 0.5))
    canvas_rgb.paste(small, (px0, py0), small)

    # Recessed glass-ring depression in heightfield
    yy, xx = np.ogrid[:canvas_h.shape[0], :canvas_h.shape[1]]
    dist = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
    ring_m = (dist >= r * 0.90) & (dist <= r * 1.03)
    canvas_h[ring_m] = 0.72
    inner_m = dist < r * 0.90
    canvas_h[inner_m] = 0.32


def _draw_prancing_stallion(draw, cx, cy, r):
    """Draw a sleek, unmistakably equine de-branded heraldic prancing stallion silhouette
    inside the golden-yellow circular horn crest (pure artwork, ZERO brand text!)."""
    def P(u, v):
        return (cx + u * r, cy + v * r)

    # Graceful rearing stallion: slender arched neck, pointed ears, sculpted chest, raised forelegs,
    # slim barrel, muscular haunch & long poised hind legs
    body = [
        # Standing rear left hoof & fetlock
        P(-0.20,  0.66), P(-0.14,  0.66), P(-0.14,  0.56),
        P(-0.12,  0.40), P(-0.17,  0.26),  # Hock & thigh back
        P(-0.26,  0.14), P(-0.25, -0.02),  # Rounded croup
        P(-0.15, -0.14), P(-0.04, -0.24),  # Hollowed back & withers
        P( 0.04, -0.40), P( 0.03, -0.56),  # High arched stallion neck crest
        P(-0.03, -0.66), P( 0.04, -0.62),  # Back ear
        P( 0.07, -0.68), P( 0.10, -0.58),  # Front ear
        P( 0.18, -0.53), P( 0.28, -0.42),  # Forehead to muzzle
        P( 0.25, -0.37), P( 0.17, -0.39),  # Chin & jaw
        P( 0.14, -0.33), P( 0.16, -0.22),  # Throat
        P( 0.23, -0.12),                    # Chest front
        # Upper raised front foreleg (tucked gracefully)
        P( 0.36, -0.24), P( 0.44, -0.15), P( 0.47, -0.06), P( 0.41, -0.05),
        P( 0.37, -0.12), P( 0.25, -0.05),
        # Lower raised front foreleg
        P( 0.24,  0.03), P( 0.36,  0.07), P( 0.40,  0.20), P( 0.34,  0.22),
        P( 0.29,  0.11), P( 0.16,  0.08),
        # Tucked belly to front hind leg
        P( 0.04,  0.14), P(-0.02,  0.22),
        P( 0.07,  0.34), P( 0.05,  0.48), P( 0.12,  0.60), P( 0.05,  0.62),
        P(-0.01,  0.49), P(-0.04,  0.36), P(-0.09,  0.28),
        # Inner line of standing rear leg down to hoof
        P(-0.08,  0.42), P(-0.14,  0.57), P(-0.20,  0.62),
    ]
    draw.polygon(body, fill=(10, 10, 12, 255))

    # Flowing S-curved heraldic upright tail
    tail = [
        P(-0.24,  0.04), P(-0.34, -0.02), P(-0.43, -0.14), P(-0.46, -0.30),
        P(-0.40, -0.44), P(-0.34, -0.38), P(-0.38, -0.24), P(-0.35, -0.12),
        P(-0.28, -0.04), P(-0.20,  0.01),
    ]
    draw.polygon(tail, fill=(10, 10, 12, 255))

    # Crisp flowing mane locks behind neck crest
    for k in range(5):
        mu = 0.03 - k * 0.022
        mv = -0.54 + k * 0.062
        draw.polygon([P(mu, mv), P(mu - 0.09, mv - 0.02), P(mu - 0.03, mv + 0.045)], fill=(10, 10, 12, 255))


def generate_cockpit_atlases(out_dir):
    """Generate dedicated 2048x2048 PBR albedo (`cockpit_atlas.webp`) and tangent-space normal
    map (`cockpit_atlas_n.webp`) matching the 1967 Ferrari 412P cockpit reference photos."""
    os.makedirs(out_dir, exist_ok=True)
    atlas = Image.new("RGB", (ATLAS_SIZE, ATLAS_SIZE), (18, 19, 22))
    h_map = np.full((ATLAS_SIZE, ATLAS_SIZE), 0.5, dtype=np.float32)

    S = TILE_PX

    def put_tile(col, row, rgb_arr, h_arr):
        x0, y0 = col * S, row * S
        if isinstance(rgb_arr, Image.Image):
            atlas.paste(rgb_arr.convert("RGB"), (x0, y0))
        else:
            atlas.paste(Image.fromarray(np.clip(rgb_arr, 0, 255).astype(np.uint8), "RGB"), (x0, y0))
        h_map[y0:y0 + S, x0:x0 + S] = h_arr

    # ------------------------------------------------------------------
    # (0, 0) T_CRINKLE: Iconic 1967 Ferrari Crinkle-Black Aluminum Dash
    # ------------------------------------------------------------------
    n_coarse = spec.fbm_2d(S, S, freqs=(18, 42, 88), seed=4120)
    rng = np.random.default_rng(4121)
    n_fine = rng.random((S, S), dtype=np.float32)
    # Crisp fine-pebble matte wrinkle finish (deep jet charcoal, authentic Photo 2 & 3!)
    crinkle_h = np.clip(0.55 * np.abs(n_coarse - 0.5) * 2.5 + 0.45 * n_fine, 0.0, 1.0)
    base_c = 13.0 + crinkle_h * 15.0
    rgb_cr = np.stack([base_c, base_c + 0.8, base_c + 2.0], axis=-1)
    put_tile(0, 0, rgb_cr, 0.20 + 0.72 * crinkle_h)

    # ------------------------------------------------------------------
    # (1, 0) T_ALU_BRUSH: Bare Brushed Riveted Aluminum Monocoque Sheet
    # ------------------------------------------------------------------
    rng = np.random.default_rng(4122)
    # Horizontal anisotropic brushing streaks (authentic satin hand-formed 1967 race aluminum #9DA3AB!)
    streak = rng.normal(0.0, 1.0, (S, 1)).astype(np.float32)
    streak_2d = np.repeat(streak, S, axis=1) * 0.50 + spec.fbm_2d(S, S, freqs=(6, 18, 48), seed=4123) * 0.85
    mottle = spec.fbm_2d(S, S, freqs=(4, 10), seed=4124)
    val_a = np.clip(122.0 + streak_2d * 10.5 + (mottle - 0.5) * 14.0, 92.0, 156.0)
    rgb_al = np.stack([val_a - 3.0, val_a + 1.0, val_a + 6.0], axis=-1)
    h_al = np.clip(0.50 + streak_2d * 0.08, 0.0, 1.0)
    # Subtle riveted lap-seam line near upper/lower borders
    for sy in (52, 460):
        rgb_al[sy - 1:sy + 2, :] *= 0.68
        h_al[sy - 1:sy + 2, :] = 0.22
    im_al = Image.fromarray(rgb_al.astype(np.uint8), "RGB")
    dr_al = ImageDraw.Draw(im_al)
    yy_t, xx_t = np.ogrid[:S, :S]
    for rx in range(32, S, 64):
        for ry in (30, 482):
            dr_al.ellipse([rx - 7, ry - 7, rx + 7, ry + 7], fill=(108, 113, 120))
            dr_al.ellipse([rx - 5, ry - 5, rx + 5, ry + 5], fill=(192, 198, 206))
            dr_al.ellipse([rx - 3, ry - 3, rx + 1, ry + 1], fill=(218, 222, 228))
            d2 = (xx_t - rx) ** 2 + (yy_t - ry) ** 2
            m_r = d2 <= 36
            h_al[m_r] = np.maximum(h_al[m_r], 0.55 + 0.42 * np.sqrt(np.maximum(0.0, 1.0 - d2[m_r] / 36.0)))
    put_tile(1, 0, im_al, h_al)

    # ------------------------------------------------------------------
    # (2, 0) T_CHROME: Mirror-Polished Chrome & Machined Steel
    # ------------------------------------------------------------------
    y_grad = np.linspace(0.0, 1.0, S, dtype=np.float32)[:, None]
    sheen = 224.0 + 16.0 * np.sin(y_grad * math.pi * 2.0) + (spec.fbm_2d(S, S, freqs=(4, 12), seed=4125) - 0.5) * 8.0
    rgb_ch = np.stack([sheen - 2.0, sheen + 1.0, sheen + 6.0], axis=-1)
    h_ch = np.full((S, S), 0.50, dtype=np.float32)
    put_tile(2, 0, rgb_ch, h_ch)

    # ------------------------------------------------------------------
    # (3, 0) T_SILL_LEATHER: Black Stitched Ribbed Leather Sill Bolsters
    # ------------------------------------------------------------------
    grain = spec.fbm_2d(S, S, freqs=(20, 48, 96), seed=4126)
    # 6 horizontal padded leather pillow flutes across the tile
    y_px = np.arange(S, dtype=np.float32)[:, None]
    rib_phase = (y_px / (S / 6.0)) % 1.0
    pillow = np.sin(rib_phase * math.pi) ** 0.55
    seam = ((rib_phase < 0.055) | (rib_phase > 0.945))[:, 0]
    lv = np.clip(18.0 + pillow * 20.0 + (grain - 0.5) * 9.0, 8.0, 52.0)
    lv[seam, :] = 9.0
    rgb_sl = np.stack([lv, lv + 0.5, lv + 2.0], axis=-1)
    h_sl = np.clip(0.18 + 0.68 * pillow + (grain - 0.5) * 0.08, 0.0, 1.0)
    h_sl[seam, :] = 0.08
    # Subtle dark charcoal stitch ticks right beside seams
    im_sl = Image.fromarray(rgb_sl.astype(np.uint8), "RGB")
    dr_sl = ImageDraw.Draw(im_sl)
    for k in range(6):
        sy = int((k + 0.065) * S / 6.0)
        for sx in range(6, S, 14):
            dr_sl.line([(sx, sy), (sx + 7, sy)], fill=(54, 56, 62), width=1)
    put_tile(3, 0, im_sl, h_sl)

    # ------------------------------------------------------------------
    # (0, 1) T_CORDUROY: Crimson-Red & Black Ribbed Woven Corduroy Seat (Photos 1 & 2!)
    # ------------------------------------------------------------------
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    # 8 deep longitudinal corduroy cushion flutes
    flute_p = (xx / (S / 8.0)) % 1.0
    flute_h = np.sin(flute_p * math.pi) ** 0.45
    flute_seam = (flute_p < 0.055) | (flute_p > 0.945)
    # Iconic 1967 Italian red-and-black woven tweed/corduroy micro-checker-herringbone weave!
    # Diagonal alternating red yarn + charcoal weft threads (exact look of Photos 1 & 2!)
    warp = np.sin(xx * (2.0 * math.pi / 4.0))
    weft = np.sin(yy * (2.0 * math.pi / 4.5) + np.floor(xx / 4.0) * 1.45)
    red_yarn = np.clip(0.5 + 0.5 * (0.62 * warp + 0.55 * weft), 0.0, 1.0)
    red_yarn = (red_yarn ** 1.35)
    # Subtle vertical fine-ribbed corduroy wale ridges
    wale = 0.5 + 0.5 * np.cos(xx * (2.0 * math.pi / 8.0))
    cloth_noise = spec.fbm_2d(S, S, freqs=(16, 40), seed=4127)
    shade = (0.48 + 0.52 * flute_h) * (0.86 + 0.14 * wale) * (0.90 + 0.20 * cloth_noise)
    # Deep crimson-burgundy yarn interlaced with jet-black backing (richer crimson pop like Photos 1 & 2!)
    r_c = (15.0 + red_yarn * 164.0) * shade
    g_c = (11.0 + red_yarn * 17.0) * shade
    b_c = (14.0 + red_yarn * 24.0) * shade
    r_c[flute_seam] *= 0.30
    g_c[flute_seam] *= 0.30
    b_c[flute_seam] *= 0.30
    rgb_cd = np.stack([r_c, g_c, b_c], axis=-1)
    h_cd = np.clip(0.16 + 0.58 * flute_h + 0.14 * wale + 0.10 * red_yarn, 0.0, 1.0)
    h_cd[flute_seam] = 0.06
    put_tile(0, 1, rgb_cd, h_cd)

    # ------------------------------------------------------------------
    # (1, 1) T_PERF_LEATHER: Perforated Black Steering Wheel Leather + White Contrast Stitch!
    # ------------------------------------------------------------------
    lg = spec.fbm_2d(S, S, freqs=(24, 64, 128), seed=4128)
    pv = np.clip(14.0 + (lg - 0.5) * 10.0, 7.0, 26.0)
    rgb_pl = np.stack([pv, pv + 0.4, pv + 1.4], axis=-1)
    h_pl = np.clip(0.56 + (lg - 0.5) * 0.18, 0.0, 1.0)
    # Perforated dimple pattern across upper region (y < 380)
    yy_p, xx_p = np.mgrid[0:S, 0:S]
    cell = 13
    gx_p = ((xx_p + (yy_p // cell) * (cell // 2)) % cell) - cell * 0.5
    gy_p = (yy_p % cell) - cell * 0.5
    d_perf = np.sqrt(gx_p * gx_p + gy_p * gy_p)
    perf_m = (yy_p < 380) & (d_perf < 2.3)
    rgb_pl[perf_m] *= 0.38
    h_pl[perf_m] = 0.15
    # White contrast baseball stitching band along lower strip (y in [392..496] — Photos 1 & 2!)
    im_pl = Image.fromarray(rgb_pl.astype(np.uint8), "RGB")
    dr_pl = ImageDraw.Draw(im_pl)
    y_st = 444
    dr_pl.line([(0, y_st), (S, y_st)], fill=(6, 6, 8), width=5)
    for sx in range(8, S - 8, 16):
        # Crisp bright white diagonal baseball cross-stitches!
        dr_pl.line([(sx, y_st - 11), (sx + 9, y_st + 11)], fill=(244, 246, 250), width=3)
        dr_pl.line([(sx + 9, y_st - 11), (sx, y_st + 11)], fill=(224, 228, 234), width=2)
        h_pl[y_st - 11:y_st + 12, sx:sx + 10] = 0.85
    put_tile(1, 1, im_pl, h_pl)

    # ------------------------------------------------------------------
    # (2, 1) T_HARNESS: Black Diagonal-Twill Nylon Racing Harness Webbing
    # ------------------------------------------------------------------
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    twill = 0.5 + 0.5 * np.sin((xx + yy * 0.65) * (2.0 * math.pi / 7.0))
    rib_v = 0.5 + 0.5 * np.sin(xx * (2.0 * math.pi / 4.0))
    hv = 12.0 + twill * 11.0 + rib_v * 4.0
    rgb_ha = np.stack([hv, hv + 0.5, hv + 1.2], axis=-1)
    # Woven hem borders along left & right edges
    hem = (xx < 26) | (xx > S - 26)
    rgb_ha[hem] *= 1.25
    h_ha = np.clip(0.36 + 0.32 * twill + 0.14 * rib_v, 0.0, 1.0)
    put_tile(2, 1, rgb_ha, h_ha)

    # ------------------------------------------------------------------
    # (3, 1) T_WALNUT: Dark Turned Walnut / Smoked Bakelite Shift Knob (Photo 2!)
    # ------------------------------------------------------------------
    wn = spec.fbm_2d(S, S, freqs=(4, 14, 36), seed=4129)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    wood_ring = 0.5 + 0.5 * np.sin(xx * 0.06 + wn * 8.0)
    wr = np.clip(26.0 + wood_ring * 24.0 + (wn - 0.5) * 10.0, 14.0, 62.0)
    wg = np.clip(16.0 + wood_ring * 14.0 + (wn - 0.5) * 6.0,  9.0, 38.0)
    wb = np.clip(12.0 + wood_ring * 9.0  + (wn - 0.5) * 5.0,  7.0, 26.0)
    rgb_wn = np.stack([wr, wg, wb], axis=-1)
    h_wn = np.clip(0.47 + wood_ring * 0.08, 0.0, 1.0)
    put_tile(3, 1, rgb_wn, h_wn)

    # ------------------------------------------------------------------
    # (0, 2) T_SWITCH_STRIP: 6 Riveted White-on-Black Engraved Toggle Label Plates (Photo 3!)
    # ------------------------------------------------------------------
    im_sw = Image.fromarray(rgb_cr.astype(np.uint8), "RGB")
    dr_sw = ImageDraw.Draw(im_sw)
    h_sw = (0.25 + 0.65 * crinkle_h).copy()
    f_lbl = _load_font(40, bold=True)
    # 6 crisp horizontal riveted label strips stacked cleanly in 6 equal rows of 512px!
    row_h = S / 6.0
    for idx, label in enumerate(SWITCH_LABELS):
        ry0 = int(round(idx * row_h + 10))
        ry1 = int(round((idx + 1) * row_h - 10))
        rx0, rx1 = 18, S - 18
        # Raised beveled black anodized engraved tag with bright white border + 2 chrome corner rivets
        dr_sw.rectangle([rx0, ry0, rx1, ry1], fill=(14, 15, 18), outline=(206, 210, 216), width=3)
        dr_sw.rectangle([rx0 + 5, ry0 + 5, rx1 - 5, ry1 - 5], outline=(82, 86, 92), width=1)
        rcy = (ry0 + ry1) // 2
        for rvx in (rx0 + 22, rx1 - 22):
            dr_sw.ellipse([rvx - 8, rcy - 8, rvx + 8, rcy + 8], fill=(196, 202, 210), outline=(80, 84, 90), width=2)
            dr_sw.ellipse([rvx - 3, rcy - 3, rvx + 2, rcy + 2], fill=(246, 248, 252))
        dr_sw.text((S * 0.5, rcy), label, fill=(244, 246, 248), font=f_lbl, anchor="mm")
        h_sw[ry0:ry1, rx0:rx1] = 0.72
    put_tile(0, 2, im_sw, h_sw)

    # ------------------------------------------------------------------
    # (1, 2) T_WIRE_MESH: Circular Chrome Wire-Mesh Fresh-Air Vent Backing
    # ------------------------------------------------------------------
    im_vm = Image.new("RGB", (S, S), (12, 13, 16))
    dr_vm = ImageDraw.Draw(im_vm)
    h_vm = np.full((S, S), 0.18, dtype=np.float32)
    # Deep dark round vent bore + intersecting steel mesh lines
    dr_vm.ellipse([12, 12, S - 12, S - 12], fill=(14, 15, 18), outline=(188, 194, 202), width=14)
    for k in range(44, S - 40, 38):
        dr_vm.line([(k, 24), (k, S - 24)], fill=(156, 162, 170), width=6)
        dr_vm.line([(24, k), (S - 24, k)], fill=(146, 152, 160), width=6)
        h_vm[24:S - 24, max(0, k - 3):min(S, k + 3)] = 0.78
        h_vm[max(0, k - 3):min(S, k + 3), 24:S - 24] = 0.72
    # Outer turned aluminum bezel rim
    dr_vm.ellipse([14, 14, S - 14, S - 14], outline=(218, 224, 232), width=16)
    put_tile(1, 2, im_vm, h_vm)

    # ------------------------------------------------------------------
    # (2, 2) T_HORN_CREST: Yellow Prancing Stallion Crest + CORSA Plate + Crimson Button + Jewels
    # ------------------------------------------------------------------
    im_hc = Image.new("RGB", (S, S), (16, 17, 20))
    dr_hc = ImageDraw.Draw(im_hc)
    h_hc = np.full((S, S), 0.50, dtype=np.float32)

    # Top-Left (16..240, 16..240): 2x supersampled Vibrant Rich Modena Racing Yellow (#F2C210) Stallion Crest!
    crest_ss = Image.new("RGBA", (448, 448), (12, 13, 15, 255))
    dc = ImageDraw.Draw(crest_ss)
    dc.ellipse([8, 8, 440, 440], fill=(16, 17, 20, 255), outline=(120, 125, 132, 255), width=8)
    # Rich radial Modena racing yellow dome (#F2C210 center -> deep warm gold #D69C04 rim + glossy dome sheen)
    yc_g, xc_g = np.mgrid[0:448, 0:448].astype(np.float32)
    r_norm = np.sqrt(((xc_g - 224.0) / 198.0) ** 2 + ((yc_g - 224.0) / 198.0) ** 2)
    r_hl = np.sqrt(((xc_g - 178.0) / 115.0) ** 2 + ((yc_g - 166.0) / 95.0) ** 2)
    edge_t = np.clip(r_norm ** 1.7, 0.0, 1.0)
    hl = np.exp(-(r_hl ** 2) * 2.2) * 0.16
    cr_r = np.clip(242.0 * (1.0 - 0.13 * edge_t) + 22.0 * hl, 0.0, 255.0)
    cr_g = np.clip(194.0 * (1.0 - 0.21 * edge_t) + 28.0 * hl, 0.0, 255.0)
    cr_b = np.clip(16.0  * (1.0 - 0.72 * edge_t) + 36.0 * hl, 0.0, 255.0)
    crest_arr = np.array(crest_ss)
    m_gold = r_norm <= 1.0
    crest_arr[m_gold, 0] = cr_r[m_gold].astype(np.uint8)
    crest_arr[m_gold, 1] = cr_g[m_gold].astype(np.uint8)
    crest_arr[m_gold, 2] = cr_b[m_gold].astype(np.uint8)
    crest_arr[m_gold, 3] = 255
    crest_ss = Image.fromarray(crest_arr, "RGBA")
    dc = ImageDraw.Draw(crest_ss)
    dc.ellipse([26, 26, 422, 422], outline=(18, 16, 12, 255), width=7)
    dc.ellipse([38, 38, 410, 410], outline=(176, 124, 4, 255), width=4)
    _draw_prancing_stallion(dc, 224, 224, 156)
    crest_sm = crest_ss.resize((224, 224), Image.LANCZOS).convert("RGB")
    im_hc.paste(crest_sm, (16, 16))
    yy_t, xx_t = np.ogrid[:S, :S]
    d_cr = np.sqrt((xx_t - 128) ** 2 + (yy_t - 128) ** 2)
    m_cr = d_cr < 108
    h_hc[m_cr] = 0.55 + 0.35 * np.sqrt(np.maximum(0.0, 1.0 - (d_cr[m_cr] / 108.0) ** 2))

    # Top-Right (272..492, 76..180): Satin-black oval `CORSA` engraved spoke plate (de-branded!)
    dr_hc.rounded_rectangle([272, 76, 492, 180], radius=16, fill=(20, 22, 26), outline=(210, 214, 220), width=4)
    f_corsa = _load_font(44, bold=True)
    dr_hc.text((382, 128), "CORSA", fill=(238, 240, 244), font=f_corsa, anchor="mm")

    # Bottom-Left (24..232, 280..488): Pure glossy racing crimson-red (starter button, needles, extinguisher!)
    dr_hc.rectangle([16, 268, 244, 496], fill=(204, 24, 20))
    # Subtle glossy center specular sheen
    dr_hc.ellipse([66, 318, 194, 446], fill=(222, 34, 26))

    # Bottom-Right Upper (272..492, 280..400): White racing harness FIA-style spec tag (`CAVALLO CORSA`)
    dr_hc.rectangle([272, 280, 492, 400], fill=(234, 232, 226), outline=(36, 38, 42), width=3)
    dr_hc.rectangle([282, 290, 482, 326], fill=(192, 24, 24))
    f_tag1 = _load_font(22, bold=True)
    f_tag2 = _load_font(18, bold=True, mono=True)
    dr_hc.text((382, 308), "CAVALLO CORSA", fill=(248, 246, 242), font=f_tag1, anchor="mm")
    dr_hc.text((382, 352), "SPEC 1967-P", fill=(24, 26, 30), font=f_tag2, anchor="mm")
    dr_hc.text((382, 378), "MODENA  412", fill=(48, 52, 58), font=f_tag2, anchor="mm")

    # Bottom-Right Lower: Amber & Emerald warning jewels
    dr_hc.rectangle([268, 414, 376, 496], fill=(238, 152, 16))
    dr_hc.rectangle([388, 414, 496, 496], fill=(28, 194, 72))
    put_tile(2, 2, im_hc, h_hc)

    # ------------------------------------------------------------------
    # (3, 2) T_PEDAL_ALLOY: Sandblasted Cast-Aluminum Pedals & Shifter Box
    # ------------------------------------------------------------------
    cast_n = spec.fbm_2d(S, S, freqs=(20, 56, 128), seed=4130)
    rng = np.random.default_rng(4131)
    grit = rng.random((S, S), dtype=np.float32)
    pv_a = np.clip(154.0 + (cast_n - 0.5) * 26.0 + (grit - 0.5) * 14.0, 118.0, 198.0)
    rgb_pa = np.stack([pv_a - 2.0, pv_a, pv_a + 4.0], axis=-1)
    h_pa = np.clip(0.45 + (cast_n - 0.5) * 0.24 + (grit - 0.5) * 0.12, 0.0, 1.0)
    put_tile(3, 2, rgb_pa, h_pa)

    # ------------------------------------------------------------------
    # (0, 3) T_GAUGES_A: 3 Primary VELIA Analog Gauges (Tachometer, Speedometer, OLIO)
    # ------------------------------------------------------------------
    im_ga = Image.new("RGB", (S, S), (10, 11, 13))
    h_ga = np.full((S, S), 0.45, dtype=np.float32)
    # 1. 10,000 RPM Tachometer (CAVALLO / VELIA, GIRI x100, redline 85-100!)
    _draw_velia_dial(
        im_ga, h_ga, 132, 132, 118,
        title="GIRI x100", subtitle="VELIA", top_crest="CAVALLO",
        labels=["0", "10", "20", "30", "40", "50", "60", "70", "80", "90", "100"],
        a0_deg=135, a1_deg=405, red_from=0.84, amber_arc=(0.76, 0.84), minor_per_major=4,
    )
    # 2. 320 KM/H Speedometer (VELIA, KM/H, odometer 00412)
    _draw_velia_dial(
        im_ga, h_ga, 380, 132, 118,
        title="KM/H", subtitle="VELIA", top_crest="CAVALLO",
        labels=["0", "40", "80", "120", "160", "200", "240", "280", "320"],
        a0_deg=135, a1_deg=405, red_from=None, odometer="00412", minor_per_major=4,
    )
    # 3. OLIO Pressure (0-10 kg/cm2, VELIA)
    _draw_velia_dial(
        im_ga, h_ga, 256, 382, 104,
        title="OLIO", subtitle="VELIA",
        labels=["0", "2", "4", "6", "8", "10"],
        a0_deg=140, a1_deg=400, red_from=None, amber_arc=(0.0, 0.18), minor_per_major=4,
    )
    put_tile(0, 3, im_ga, h_ga)

    # ------------------------------------------------------------------
    # (1, 3) T_DASH_DETAIL: Satin-Black Anodized Spoke Metal, Vintage FUSIBILI Box, Rubber
    # ------------------------------------------------------------------
    im_dd = Image.new("RGB", (S, S), (22, 23, 26))
    h_dd = np.full((S, S), 0.50, dtype=np.float32)
    # Top-Left: Deep satin-black anodized brushed aluminum (Prototipo spokes — Photos 1 & 2!)
    br_d = spec.fbm_2d(256, 256, freqs=(8, 28, 64), seed=4132)
    v_an = np.clip(11.0 + br_d * 9.0, 6.0, 24.0)
    im_dd.paste(Image.fromarray(np.stack([v_an, v_an + 0.5, v_an + 1.5], axis=-1).astype(np.uint8), "RGB"), (0, 0))
    h_dd[0:256, 0:256] = 0.45 + 0.14 * br_d
    # Top-Right: Vintage embossed aluminum FUSIBILI junction box cover (Photo 3 left!)
    dr_dd = ImageDraw.Draw(im_dd)
    dr_dd.rounded_rectangle([268, 24, 492, 232], radius=12, fill=(58, 61, 66), outline=(146, 152, 160), width=5)
    dr_dd.rounded_rectangle([284, 40, 476, 216], radius=6, fill=(40, 42, 46), outline=(104, 108, 114), width=2)
    f_fb = _load_font(28, bold=True)
    dr_dd.text((380, 104), "FUSIBILI", fill=(186, 192, 198), font=f_fb, anchor="mm")
    dr_dd.text((380, 152), "12V CORSA", fill=(154, 160, 168), font=_load_font(22, bold=True), anchor="mm")
    h_dd[24:232, 268:492] = 0.68
    # Bottom: Ribbed black corrugated air-duct hose & rubber weatherstrip
    yy_r = np.arange(256, dtype=np.float32)[:, None]
    rib_r = 0.5 + 0.5 * np.sin(yy_r * (2.0 * math.pi / 16.0))
    v_rb = np.clip(18.0 + rib_r * 16.0, 10.0, 40.0)
    rb_arr = np.repeat(v_rb, S, axis=1)
    im_dd.paste(Image.fromarray(np.stack([rb_arr, rb_arr + 0.5, rb_arr + 1.5], axis=-1).astype(np.uint8), "RGB"), (0, 256))
    h_dd[256:S, 0:S] = 0.25 + 0.52 * np.repeat(rib_r, S, axis=1)
    put_tile(1, 3, im_dd, h_dd)

    # ------------------------------------------------------------------
    # (2, 3) T_GAUGES_B: 3 Auxiliary VELIA Analog Gauges (ACQUA, BENZINA, AMPS — Photo 3!)
    # ------------------------------------------------------------------
    im_gb = Image.new("RGB", (S, S), (10, 11, 13))
    h_gb = np.full((S, S), 0.45, dtype=np.float32)
    # 4. ACQUA Water Temp (40..130 °C, red >110°C, VELIA — exact Photo 3!)
    _draw_velia_dial(
        im_gb, h_gb, 132, 132, 112,
        title="ACQUA", subtitle="VELIA",
        labels=["40", "60", "80", "100", "110", "120", "130"],
        a0_deg=140, a1_deg=400, red_from=0.78, minor_per_major=2,
    )
    # 5. BENZINA Fuel Level (0, 1/4, 1/2, 3/4, 4/4, VELIA — exact Photo 3!)
    _draw_velia_dial(
        im_gb, h_gb, 380, 132, 112,
        title="BENZINA", subtitle="VELIA",
        labels=["0", "1/4", "1/2", "3/4", "4/4"],
        a0_deg=145, a1_deg=395, red_from=None, amber_arc=(0.0, 0.20), minor_per_major=4,
    )
    # 6. AMPS Ammeter (-50 .. 0 .. +50, VELIA — exact Photos 1-3 cowl pod!)
    _draw_velia_dial(
        im_gb, h_gb, 256, 382, 106,
        title="AMPS", subtitle="VELIA",
        labels=["-50", "-25", "0", "+25", "+50"],
        a0_deg=150, a1_deg=390, red_from=None, minor_per_major=4,
    )
    put_tile(2, 3, im_gb, h_gb)

    # ------------------------------------------------------------------
    # (3, 3) T_HEADLINER: Flocked Alcantara Headliner + Dark Cavity + Red Extinguisher Band
    # ------------------------------------------------------------------
    flk = spec.fbm_2d(S, S, freqs=(24, 64, 128), seed=4133)
    fv = np.clip(22.0 + (flk - 0.5) * 14.0, 12.0, 38.0)
    im_hl = Image.fromarray(np.stack([fv, fv + 0.5, fv + 2.0], axis=-1).astype(np.uint8), "RGB")
    h_hl = np.clip(0.42 + (flk - 0.5) * 0.20, 0.0, 1.0)
    dr_hl = ImageDraw.Draw(im_hl)
    # Deep pitch cavity void (bottom-left)
    dr_hl.rectangle([0, 256, 256, S], fill=(9, 10, 12))
    h_hl[256:S, 0:256] = 0.15
    # Red fire extinguisher body with white instruction band (bottom-right)
    dr_hl.rectangle([256, 256, S, S], fill=(184, 22, 20))
    dr_hl.rectangle([280, 336, S - 24, 424], fill=(236, 236, 232), outline=(28, 28, 32), width=3)
    dr_hl.text((384, 368), "ESTINTORE", fill=(184, 22, 20), font=_load_font(26, bold=True), anchor="mm")
    dr_hl.text((384, 400), "HALON 1967", fill=(24, 26, 30), font=_load_font(20, bold=True), anchor="mm")
    put_tile(3, 3, im_hl, h_hl)

    # Build matching 2048x2048 tangent-space normal map
    nrm_rgb = _height_to_normal_rgb(h_map, strength=3.2)
    nrm_img = Image.fromarray(nrm_rgb, "RGB")

    albedo_path = os.path.join(out_dir, spec.TEX_FILES["cockpit_atlas"])
    normal_path = os.path.join(out_dir, spec.TEX_FILES["cockpit_atlas_n"])
    atlas.save(albedo_path, "WEBP", quality=90, method=6)
    nrm_img.save(normal_path, "WEBP", quality=88, method=6)
    return albedo_path, normal_path


# ==============================================================================
# Clean OmegaSim-Space BMesh Cockpit Builder
# ==============================================================================
def _norm3(v):
    l = math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
    if l < 1e-12:
        return (0.0, 0.0, -1.0)
    return (v[0] / l, v[1] / l, v[2] / l)


def _cross3(a, b):
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def _rot_mat(rot_euler):
    return (
        Matrix.Rotation(rot_euler[2], 4, "Z")
        @ Matrix.Rotation(rot_euler[1], 4, "Y")
        @ Matrix.Rotation(rot_euler[0], 4, "X")
    )


class CockpitPart:
    """BMesh builder working natively in OmegaSim world coordinates (+X left, +Y up, +Z front).
    UVs are stored directly in OmegaSim top-down convention (u left->right, v top->bottom)."""

    def __init__(self, name, gruppe="cockpit", rolle="cockpit", rough=0.65, metal=0.10,
                 tex=None, open_driver_facing=False, sharp_deg=52.0):
        self.name = name
        self.gruppe = gruppe
        self.rolle = rolle
        self.rough = rough
        self.metal = metal
        self.tex = tex
        self.open_driver_facing = open_driver_facing
        self.sharp_deg = sharp_deg
        self.bm = bmesh.new()
        self.uv_layer = self.bm.loops.layers.uv.new("UVMap")

    def _apply_uv_box(self, faces, tile, u_scale=2.0, v_scale=2.0, sub=(0.0, 0.0, 1.0, 1.0), pad=0.006):
        """Continuous per-primitive tri-planar projection (zero symmetric-box UV collapse,
        zero per-quad checkerboard seams, and clean vertex welding across curved shells!)."""
        if not faces:
            return
        u0, v0, du, dv = _tile_bounds_os(tile, sub=sub, pad=pad)
        # Group faces by dominant normal axis (X, Y, Z) so each continuous surface shares one origin
        groups = {0: [], 1: [], 2: []}
        for f in faces:
            n = f.normal
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            axis = 1 if (ay >= ax and ay >= az) else (0 if ax >= az else 2)
            groups[axis].append(f)
        for axis, g_faces in groups.items():
            if not g_faces:
                continue
            pts_all = []
            for f in g_faces:
                for lp in f.loops:
                    co = lp.vert.co
                    if axis == 1:
                        pts_all.append((co.x * u_scale, co.z * v_scale))
                    elif axis == 0:
                        pts_all.append((co.z * u_scale, co.y * v_scale))
                    else:
                        pts_all.append((co.x * u_scale, co.y * v_scale))
            us = [p[0] for p in pts_all]
            vs = [p[1] for p in pts_all]
            umin, umax = min(us), max(us)
            vmin, vmax = min(vs), max(vs)
            scale_fit = max(1.0, umax - umin, vmax - vmin)
            idx_p = 0
            for f in g_faces:
                for lp in f.loops:
                    su, sv = pts_all[idx_p]
                    idx_p += 1
                    fu = (su - umin) / scale_fit
                    fv = (sv - vmin) / scale_fit
                    lp[self.uv_layer].uv = (u0 + spec.clamp(fu, 0.0, 1.0) * du,
                                            v0 + spec.clamp(fv, 0.0, 1.0) * dv)

    def add_box_mat(self, mat, size, tile, bevel=0.0, segs=2, u_scale=2.0, v_scale=2.0,
                    sub=(0.0, 0.0, 1.0, 1.0), pad=0.005):
        m = mat @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
        faces_before = set(self.bm.faces)
        res = bmesh.ops.create_cube(self.bm, size=1.0, matrix=m)
        vset = set(res["verts"])
        if bevel > 0.0:
            edges = [e for e in self.bm.edges if e.verts[0] in vset and e.verts[1] in vset]
            if edges:
                bres = bmesh.ops.bevel(
                    self.bm, geom=edges, offset=bevel, offset_type="OFFSET",
                    segments=segs, profile=0.55, affect="EDGES", clamp_overlap=True,
                )
                for v in bres.get("verts", []):
                    vset.add(v)
        new_faces = [f for f in self.bm.faces if f not in faces_before]
        self.bm.normal_update()
        self._apply_uv_box(new_faces, tile, u_scale=u_scale, v_scale=v_scale, sub=sub, pad=pad)
        return new_faces

    def add_box(self, center, size, tile, rot_euler=(0.0, 0.0, 0.0), bevel=0.0, segs=2,
                u_scale=2.0, v_scale=2.0, sub=(0.0, 0.0, 1.0, 1.0), pad=0.005):
        mat = Matrix.Translation(Vector(center)) @ _rot_mat(rot_euler)
        return self.add_box_mat(mat, size, tile, bevel=bevel, segs=segs,
                                u_scale=u_scale, v_scale=v_scale, sub=sub, pad=pad)

    def add_tube(self, p0, p1, radius, tile, segs=24, r1=None, cap_ends=True,
                 u_scale=2.0, v_scale=2.0, sub=(0.0, 0.0, 1.0, 1.0)):
        segs = max(12, int(segs))
        v0, v1 = Vector(p0), Vector(p1)
        diff = v1 - v0
        length = diff.length
        if length < 1e-5:
            return []
        t = diff / length
        ref = Vector((0.0, 1.0, 0.0)) if abs(t.y) < 0.9 else Vector((1.0, 0.0, 0.0))
        n1 = (ref - t * ref.dot(t)).normalized()
        n2 = t.cross(n1).normalized()
        rr0 = float(radius)
        rr1 = rr0 if r1 is None else float(r1)
        ring0, ring1 = [], []
        for k in range(segs):
            ang = math.tau * k / segs
            d = n1 * math.cos(ang) + n2 * math.sin(ang)
            ring0.append(self.bm.verts.new(v0 + d * rr0))
            ring1.append(self.bm.verts.new(v1 + d * rr1))
        u0, v0_uv, du, dv = _tile_bounds_os(tile, sub=sub, pad=0.005)
        new_faces = []
        for k in range(segs):
            kn = (k + 1) % segs
            try:
                f = self.bm.faces.new((ring0[k], ring0[kn], ring1[kn], ring1[k]))
            except ValueError:
                continue
            ua = abs(((k / float(segs)) * 2.0) - 1.0)
            ub = abs((((k + 1) / float(segs)) * 2.0) - 1.0)
            f.loops[0][self.uv_layer].uv = (u0 + ua * du, v0_uv)
            f.loops[1][self.uv_layer].uv = (u0 + ub * du, v0_uv)
            f.loops[2][self.uv_layer].uv = (u0 + ub * du, v0_uv + dv)
            f.loops[3][self.uv_layer].uv = (u0 + ua * du, v0_uv + dv)
            new_faces.append(f)
        if cap_ends:
            for ring_cap, rev in ((ring0, True), (ring1, False)):
                try:
                    fc = self.bm.faces.new(list(reversed(ring_cap)) if rev else ring_cap)
                    for k, lp in enumerate(fc.loops):
                        a = math.tau * k / segs
                        lp[self.uv_layer].uv = (u0 + (0.5 + 0.4 * math.cos(a)) * du,
                                                v0_uv + (0.5 + 0.4 * math.sin(a)) * dv)
                    new_faces.append(fc)
                except ValueError:
                    pass
        return new_faces

    def add_curved_tube(self, pts, radius, tile, segs=24, cap_ends=True,
                        sub=(0.0, 0.0, 1.0, 1.0)):
        if len(pts) < 2:
            return []
        segs = max(12, int(segs))
        radii = [radius] * len(pts) if isinstance(radius, (int, float)) else list(radius)
        pvecs = [Vector(p) for p in pts]
        rings = []
        prev_n = None
        for i, p in enumerate(pvecs):
            if i == 0:
                t = (pvecs[1] - pvecs[0]).normalized()
            elif i == len(pvecs) - 1:
                t = (pvecs[-1] - pvecs[-2]).normalized()
            else:
                t = (pvecs[i + 1] - pvecs[i - 1]).normalized()
            if t.length < 1e-7:
                t = Vector((0.0, 0.0, 1.0))
            if prev_n is None:
                ref = Vector((0.0, 1.0, 0.0)) if abs(t.y) < 0.9 else Vector((1.0, 0.0, 0.0))
                n1 = (ref - t * ref.dot(t)).normalized()
            else:
                n1 = prev_n - t * prev_n.dot(t)
                if n1.length < 1e-6:
                    ref = Vector((0.0, 1.0, 0.0)) if abs(t.y) < 0.9 else Vector((1.0, 0.0, 0.0))
                    n1 = (ref - t * ref.dot(t)).normalized()
                else:
                    n1.normalize()
            prev_n = n1
            n2 = t.cross(n1).normalized()
            rr = radii[i]
            rings.append([p + (n1 * math.cos(math.tau * k / segs) + n2 * math.sin(math.tau * k / segs)) * rr for k in range(segs)])
        return self.add_loft(rings, tile, closed_ring=True, cap_ends=cap_ends, sub=sub)

    def add_loft(self, rings, tile, closed_ring=True, cap_ends=False,
                 sub=(0.0, 0.0, 1.0, 1.0), uv_direct=False, pad=0.005,
                 cap_start=None, cap_end=None):
        if len(rings) < 2:
            return []
        nr = len(rings)
        ns = len(rings[0])
        v_rings = [[self.bm.verts.new(Vector(p)) for p in r] for r in rings]
        u0, v0_uv, du, dv = _tile_bounds_os(tile, sub=sub, pad=pad)
        faces = []
        j_lim = ns if closed_ring else ns - 1
        for ir in range(nr - 1):
            r0, r1 = v_rings[ir], v_rings[ir + 1]
            vf0 = ir / float(max(1, nr - 1))
            vf1 = (ir + 1) / float(max(1, nr - 1))
            for j in range(j_lim):
                jn = (j + 1) % ns
                try:
                    f = self.bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
                except ValueError:
                    continue
                if uv_direct:
                    uf0 = j / float(max(1, j_lim))
                    uf1 = (j + 1) / float(max(1, j_lim))
                else:
                    uf0 = abs(((j / float(max(1, j_lim))) * 2.0) - 1.0)
                    uf1 = abs((((j + 1) / float(max(1, j_lim))) * 2.0) - 1.0)
                f.loops[0][self.uv_layer].uv = (u0 + uf0 * du, v0_uv + vf0 * dv)
                f.loops[1][self.uv_layer].uv = (u0 + uf1 * du, v0_uv + vf0 * dv)
                f.loops[2][self.uv_layer].uv = (u0 + uf1 * du, v0_uv + vf1 * dv)
                f.loops[3][self.uv_layer].uv = (u0 + uf0 * du, v0_uv + vf1 * dv)
                faces.append(f)
        do_start = cap_ends if cap_start is None else bool(cap_start)
        do_end = cap_ends if cap_end is None else bool(cap_end)
        if closed_ring and ns >= 3:
            caps = []
            if do_start:
                caps.append((v_rings[0], True))
            if do_end:
                caps.append((v_rings[-1], False))
            for ring_cap, rev in caps:
                try:
                    fc = self.bm.faces.new(list(reversed(ring_cap)) if rev else ring_cap)
                    for k, lp in enumerate(fc.loops):
                        a = math.tau * k / ns
                        lp[self.uv_layer].uv = (u0 + (0.5 + 0.38 * math.cos(a)) * du,
                                                v0_uv + (0.5 + 0.38 * math.sin(a)) * dv)
                    faces.append(fc)
                except ValueError:
                    pass
        return faces

    def add_sphere(self, center, radius, tile, segs=24, rings=10, sub=(0.0, 0.0, 1.0, 1.0)):
        mat = Matrix.Translation(Vector(center))
        faces_before = set(self.bm.faces)
        bmesh.ops.create_uvsphere(self.bm, u_segments=segs, v_segments=rings, radius=radius, matrix=mat)
        new_faces = [f for f in self.bm.faces if f not in faces_before]
        self.bm.normal_update()
        self._apply_uv_box(new_faces, tile, u_scale=4.0, v_scale=4.0, sub=sub)
        return new_faces

    def add_rivet_row(self, p0, p1, count, radius=0.0036, normal_dir=(0.0, 0.0, -1.0)):
        """Add realistic 3D domed aluminum rivets along p0 -> p1 protruding along normal_dir."""
        v0, v1 = Vector(p0), Vector(p1)
        nd = Vector(normal_dir).normalized()
        for i in range(count):
            t = i / float(max(1, count - 1))
            c = v0.lerp(v1, t) + nd * (radius * 0.42)
            self.add_sphere(c, radius, T_CHROME, segs=10, rings=4)

    def add_lathe_ring(self, center, rot_euler, profile_rz, tile, segs=28,
                       sub=(0.0, 0.0, 1.0, 1.0), uv_planar=False):
        """Revolve (r, z_local) profile around local Z axis (facing -Z toward driver)."""
        mat = Matrix.Translation(Vector(center)) @ _rot_mat(rot_euler)
        rings = []
        for (rad, zl) in profile_rz:
            ring = []
            for k in range(segs):
                a = math.tau * k / segs
                ring.append(mat @ Vector((rad * math.cos(a), rad * math.sin(a), zl)))
            rings.append(ring)
        faces = self.add_loft(rings, tile, closed_ring=True, cap_ends=False, sub=sub)
        if uv_planar:
            u0, v0_uv, du, dv = _tile_bounds_os(tile, sub=sub, pad=0.002)
            rmax = max(1e-5, max(r for r, _ in profile_rz))
            inv_m = mat.inverted()
            for f in faces:
                for lp in f.loops:
                    pl = inv_m @ lp.vert.co
                    # Looking from -Z toward +Z: driver's RIGHT is -X, driver's UP is +Y!
                    lu = 0.5 - (pl.x / (2.0 * rmax))
                    lv = 0.5 - (pl.y / (2.0 * rmax))
                    lp[self.uv_layer].uv = (u0 + spec.clamp(lu, 0.0, 1.0) * du,
                                            v0_uv + spec.clamp(lv, 0.0, 1.0) * dv)
        return faces

    def add_dial_disc(self, center, radius, rot_euler, tile, sub, segs=28):
        """Flat 28-segment circular gauge dial face facing driver (-Z) with exact upright 1:1 UVs."""
        mat = Matrix.Translation(Vector(center)) @ _rot_mat(rot_euler)
        u0, v0_uv, du, dv = _tile_bounds_os(tile, sub=sub, pad=0.0)
        vc = self.bm.verts.new(mat @ Vector((0.0, 0.0, 0.0)))
        ring = []
        uvs = []
        for k in range(segs):
            a = math.tau * k / segs
            ca, sa = math.cos(a), math.sin(a)
            # In driver view (looking +Z): -X is screen-right (+u), +Y is screen-up (-v_top)
            ring.append(self.bm.verts.new(mat @ Vector((-radius * ca, radius * sa, 0.0))))
            uvs.append((u0 + (0.5 + 0.495 * ca) * du, v0_uv + (0.5 - 0.495 * sa) * dv))
        c_uv = (u0 + 0.5 * du, v0_uv + 0.5 * dv)
        faces = []
        for k in range(segs):
            kn = (k + 1) % segs
            # Winding so face normal points toward -Z (driver!)
            f = self.bm.faces.new((vc, ring[kn], ring[k]))
            f.loops[0][self.uv_layer].uv = c_uv
            f.loops[1][self.uv_layer].uv = uvs[kn]
            f.loops[2][self.uv_layer].uv = uvs[k]
            faces.append(f)
        return faces

    def add_label_quad(self, center, width, height, rot_euler, tile, sub):
        """Single planar engraved label plate facing driver (-Z) with upright 1:1 UVs."""
        mat = Matrix.Translation(Vector(center)) @ _rot_mat(rot_euler)
        u0, v0_uv, du, dv = _tile_bounds_os(tile, sub=sub, pad=0.002)
        hw, hh = width * 0.5, height * 0.5
        # Driver view: +X is left (u=0), -X is right (u=1), +Y is top (v=0), -Y is bottom (v=1)
        v_tl = self.bm.verts.new(mat @ Vector((+hw, +hh, 0.0)))
        v_tr = self.bm.verts.new(mat @ Vector((-hw, +hh, 0.0)))
        v_br = self.bm.verts.new(mat @ Vector((-hw, -hh, 0.0)))
        v_bl = self.bm.verts.new(mat @ Vector((+hw, -hh, 0.0)))
        f = self.bm.faces.new((v_tl, v_bl, v_br, v_tr))
        f.loops[0][self.uv_layer].uv = (u0, v0_uv)
        f.loops[1][self.uv_layer].uv = (u0, v0_uv + dv)
        f.loops[2][self.uv_layer].uv = (u0 + du, v0_uv + dv)
        f.loops[3][self.uv_layer].uv = (u0 + du, v0_uv)
        return f

    def add_curved_shell(self, grid_outer, grid_inner, tile, u_scale=2.2, v_scale=2.2, sub=(0.0, 0.0, 1.0, 1.0)):
        """Solid double-sided curved shell from matching (nu x nv) outer and inner point grids."""
        nu = len(grid_outer)
        nv = len(grid_outer[0])
        vo = [[self.bm.verts.new(Vector(p)) for p in row] for row in grid_outer]
        vi = [[self.bm.verts.new(Vector(p)) for p in row] for row in grid_inner]
        faces = []
        for i in range(nu - 1):
            for j in range(nv - 1):
                try:
                    faces.append(self.bm.faces.new((vo[i][j], vo[i + 1][j], vo[i + 1][j + 1], vo[i][j + 1])))
                except ValueError:
                    pass
                try:
                    faces.append(self.bm.faces.new((vi[i][j], vi[i][j + 1], vi[i + 1][j + 1], vi[i + 1][j])))
                except ValueError:
                    pass
        # Seal 4 perimeter edges
        for i in range(nu - 1):
            for a, b, c, d in (
                (vo[i][0], vi[i][0], vi[i + 1][0], vo[i + 1][0]),
                (vo[i][nv - 1], vo[i + 1][nv - 1], vi[i + 1][nv - 1], vi[i][nv - 1]),
            ):
                try:
                    faces.append(self.bm.faces.new((a, b, c, d)))
                except ValueError:
                    pass
        for j in range(nv - 1):
            for a, b, c, d in (
                (vo[0][j], vo[0][j + 1], vi[0][j + 1], vi[0][j]),
                (vo[nu - 1][j], vi[nu - 1][j], vi[nu - 1][j + 1], vo[nu - 1][j + 1]),
            ):
                try:
                    faces.append(self.bm.faces.new((a, b, c, d)))
                except ValueError:
                    pass
        self.bm.normal_update()
        self._apply_uv_box(faces, tile, u_scale=u_scale, v_scale=v_scale, sub=sub)
        return faces

    def finalize_to_arrays(self, y_shift=-spec.BODEN):
        """Export BMesh into OmegaSim float32 (N, 8) and uint16 (M,) buffers shifted into aufbau-local Y."""
        if len(self.bm.verts) == 0:
            self.bm.free()
            return np.zeros((0, 8), dtype=np.float32), np.zeros((0,), dtype=np.uint16)

        if self.open_driver_facing:
            self.bm.normal_update()
            for f in self.bm.faces:
                if f.normal.z > 0.0:
                    f.normal_flip()
            self.bm.normal_update()
        else:
            bmesh.ops.recalc_face_normals(self.bm, faces=list(self.bm.faces))
            sharp = [
                e for e in self.bm.edges
                if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(self.sharp_deg)
            ]
            if sharp:
                bmesh.ops.split_edges(self.bm, edges=sharp)

        bmesh.ops.triangulate(self.bm, faces=list(self.bm.faces))
        me = bpy.data.meshes.new("_tmp_f412p_" + self.name)
        self.bm.to_mesh(me)
        self.bm.free()
        me.update()

        uv_data = me.uv_layers.active.data if me.uv_layers.active else None
        verts_out = []
        idx_out = []
        v_map = {}

        for poly in me.polygons:
            if len(poly.loop_indices) != 3:
                continue
            tri_idx = []
            for li in poly.loop_indices:
                lp = me.loops[li]
                v = me.vertices[lp.vertex_index]
                co = v.co
                n = poly.normal if self.open_driver_facing else v.normal
                uv = uv_data[li].uv if uv_data else (0.5, 0.5)
                ay = co.y + y_shift
                key = (
                    round(co.x, 5), round(ay, 5), round(co.z, 5),
                    round(n.x, 4), round(n.y, 4), round(n.z, 4),
                    round(uv[0], 4), round(uv[1], 4),
                )
                oi = v_map.get(key)
                if oi is None:
                    oi = len(verts_out)
                    v_map[key] = oi
                    verts_out.append((co.x, ay, co.z, n.x, n.y, n.z, uv[0], uv[1]))
                tri_idx.append(oi)
            if tri_idx[0] != tri_idx[1] and tri_idx[1] != tri_idx[2] and tri_idx[0] != tri_idx[2]:
                idx_out.extend(tri_idx)

        bpy.data.meshes.remove(me)
        return np.asarray(verts_out, dtype=np.float32), np.asarray(idx_out, dtype=np.uint16)


# ==============================================================================
# Superellipse 28-Segment Shaped Live Mirror Discs (84 indices >= 72 each!)
# ==============================================================================
def build_superellipse_mirror_disc(cx, cy_world, cz, rx, ry, yaw_deg, slot,
                                   p_exp=2.4, segs=28, pitch_deg=0.0, y_shift=-spec.BODEN):
    """Build 28-segment shaped mirror polygon (29 verts, 84 indices >= 72) facing driver (-Z)
    with exact OmegaSim FBO aspect-matched UVs in aufbau-local Y."""
    cy = cy_world + y_shift
    yaw = math.radians(yaw_deg)
    pitch = math.radians(pitch_deg)
    nx = -math.sin(yaw) * math.cos(pitch)
    ny = math.sin(pitch)
    nz = -math.cos(yaw) * math.cos(pitch)
    N = _norm3((nx, ny, nz))
    R_vec = _norm3(_cross3(N, (0.0, 1.0, 0.0)))
    u_axis = (-R_vec[0], -R_vec[1], -R_vec[2])
    v_tmp = _norm3(_cross3(u_axis, N))
    v_axis = (-v_tmp[0], -v_tmp[1], -v_tmp[2])

    fbo_asp = (320.0 / 112.0) if slot == "M" else (256.0 / 160.0)
    mir_asp = max(0.25, rx / max(1e-5, ry))
    if mir_asp >= fbo_asp:
        du = 0.49
        dv = 0.49 * (fbo_asp / mir_asp)
    else:
        dv = 0.49
        du = 0.49 * (mir_asp / fbo_asp)

    verts = [[cx, cy, cz, N[0], N[1], N[2], 0.5, 0.5]]
    for k in range(segs):
        ang = math.tau * k / segs
        ca, sa = math.cos(ang), math.sin(ang)
        ex = math.copysign(abs(ca) ** (2.0 / p_exp), ca)
        ey = math.copysign(abs(sa) ** (2.0 / p_exp), sa)
        px = cx + u_axis[0] * (ex * rx) + v_axis[0] * (ey * ry)
        py = cy + u_axis[1] * (ex * rx) + v_axis[1] * (ey * ry)
        pz = cz + u_axis[2] * (ex * rx) + v_axis[2] * (ey * ry)
        u = 0.5 + ex * du
        v = 0.5 + ey * dv
        verts.append([px, py, pz, N[0], N[1], N[2], u, v])

    inds = []
    for k in range(segs):
        inds.extend([0, 1 + k, 1 + ((k + 1) % segs)])
    return np.asarray(verts, dtype=np.float32), np.asarray(inds, dtype=np.uint16)


# ==============================================================================
# Specialized 1967 Ferrari 412P Sub-Assemblies (World Coords — Derived from spec.py!)
# ==============================================================================
# Sightline ergonomics calibration (keeps spec.py untouched while opening upper wheel arch onto VELIA Tach & Speedo!)
VR_EYE_Y_BOOST = 0.024   # Raise driver eye +2.4 cm -> unobstructed gaze over Prototipo top rim
WHEEL_Y_DROP   = -0.015  # Lower steering wheel & pivot -1.5 cm -> clears Tach & Speedo 100%!

# Live classic gauge sub-UV rects inside tile (1, 3) overwritten dynamically by src/60e2-vr.js vfCockpitInstrTex!
T_LIVE_CLASSIC = (1, 3)
UV_LIVE_TACH   = (0.025, 0.025, 0.475, 0.475)
UV_LIVE_SPEEDO = (0.525, 0.025, 0.975, 0.475)
UV_LIVE_OIL    = (0.030, 0.604, 0.322, 0.896)
UV_LIVE_WATER  = (0.354, 0.604, 0.646, 0.896)
UV_LIVE_FUEL   = (0.678, 0.604, 0.970, 0.896)


def _cockpit_offsets():
    """Derive exact vertical & longitudinal cockpit calibration directly from spec.py."""
    dy = float(spec.WHEEL_PIVOT[1]) - 0.545      # +0.045 m in V3 (WHEEL_PIVOT.y = 0.590)
    dz = float(spec.WHEEL_PIVOT[2]) - 0.255      # +0.010 m in V3 (WHEEL_PIVOT.z = 0.265)
    dy_roof = float(spec.CAR_HEIGHT) - 1.000     # +0.055 m in V3 (CAR_HEIGHT = 1.055)
    yf = 0.145 + dy                              # 0.190 m (cleanly above V3 y_bot = 0.128 m)
    return dy, dz, dy_roof, yf


def _canopy_pt(z, s_ang, inward_offset=0.022):
    """Smooth monotone interior canopy greenhouse surface matching spec.py V4 roof spine (0.985 m) & cabin half-width."""
    y_top = spec.y_center_deck(z)
    # Smooth monotone V4 cabin half-width (0.618 mid -> 0.656 wrap -> 0.535 cowl at z=0.94)
    hw = 0.614 + 0.030 * spec.smoothstep(0.14, 0.64, z) - 0.095 * spec.smoothstep(0.64, 0.94, z)
    # Smooth V4 beltline matching spec.Y_FENDER_CREST_PTS (0.606 door -> 0.592 cowl)
    y_belt = 0.604 - 0.012 * spec.smoothstep(0.35, 0.94, z)
    ang = abs(s_ang)
    sx = 1.0 if s_ang >= 0.0 else -1.0
    x_abs = hw * (math.sin(ang * math.pi * 0.5) ** 0.82)
    y_drop = max(0.0, y_top - y_belt) * ((1.0 - math.cos(ang * math.pi * 0.5)) ** 1.35)
    y = y_top - y_drop
    nx = sx * math.sin(ang * math.pi * 0.5) * 0.85
    ny = math.cos(ang * math.pi * 0.5) * 0.95
    nl = math.sqrt(nx * nx + ny * ny) + 1e-8
    x = sx * max(0.0, x_abs - inward_offset * abs(nx) / nl)
    y = y - inward_offset * (ny / nl)
    return (x, y, z)


def _build_monocoque_and_canopy(pb_alu, pb_trim, pb_ctrl):
    """Riveted bare aluminum monocoque tub, sills, A-pillar gussets, ribbed leather sills,
    center tunnel, rear bulkhead, curved headliner, A-pillars & tubular spaceframe roll hoop."""
    dy, dz, dy_roof, yf = _cockpit_offsets()

    # 1. Riveted bare aluminum floor pan + longitudinal stiffener ribs + heel tray
    pb_alu.add_box((0.0, yf, 0.19), (1.08, 0.026, 1.30), T_ALU_BRUSH, bevel=0.006, segs=1, u_scale=1.6, v_scale=1.6)
    for rx in (-0.36, -0.17, 0.17, 0.36):
        pb_alu.add_box((rx, yf + 0.016, 0.18), (0.018, 0.010, 1.12), T_ALU_BRUSH, bevel=0.003, segs=1)
    # Driver brushed-aluminum pedal heel plate with corner rivets
    pb_alu.add_box((spec.DRIVER_X, yf + 0.015, 0.48 + dz), (0.28, 0.006, 0.24), T_PEDAL_ALLOY, bevel=0.002, segs=1)

    # 2. Structural bare aluminum outer sills + riveted top rails + ribbed black leather bolsters (Photos 1 & 3!)
    for sg in (-1.0, 1.0):
        # Structural outer riveted bare aluminum monocoque box sill (cleanly inside V4 outer door skin, ZERO z-fighting!)
        pb_alu.add_box((sg * 0.554, yf + 0.208, 0.17), (0.104, 0.400, 1.24), T_ALU_BRUSH, bevel=0.014, segs=2, u_scale=1.5, v_scale=1.5)
        # Upper sloped bare-aluminum door threshold ledge with bright rivet line (Photos 1 & 3!)
        pb_alu.add_box((sg * 0.560, yf + 0.408, 0.15), (0.106, 0.026, 1.18), T_ALU_BRUSH,
                       rot_euler=(0.0, 0.0, sg * 0.14), bevel=0.006, segs=2)
        pb_alu.add_rivet_row((sg * 0.518, yf + 0.420, -0.36), (sg * 0.518, yf + 0.420, 0.64), 16,
                             radius=0.0036, normal_dir=(0.0, 1.0, 0.0))
        pb_alu.add_rivet_row((sg * 0.508, yf + 0.330, -0.36), (sg * 0.508, yf + 0.330, 0.62), 15,
                             radius=0.0034, normal_dir=(-sg, 0.0, 0.0))

        # Black stitched 5-rib padded leather sill bolster pad hugging lower inner sill (Photos 1 & 3!)
        for k_rib in range(5):
            y_rib = yf + 0.088 + k_rib * 0.056
            x_rib = sg * (0.494 + k_rib * 0.004)
            pb_trim.add_box((x_rib, y_rib, 0.12), (0.044, 0.048, 1.00), T_SILL_LEATHER,
                            bevel=0.011, segs=2, u_scale=1.2, v_scale=1.2)
        # Padded black leather top-inner sill edge bolster roll
        pb_trim.add_curved_tube(
            [(sg * 0.508, yf + 0.378, -0.38), (sg * 0.508, yf + 0.378, 0.06), (sg * 0.512, yf + 0.372, 0.58)],
            0.024, T_SILL_LEATHER, segs=24,
        )

        # Iconic raw brushed-aluminum triangular A-pillar dash corner gusset bracket with rivets! (Photos 1 & 2!)
        g_front = [
            (sg * 0.532, 0.415 + dy, 0.485 + dz),
            (sg * 0.532, 0.578 + dy, 0.485 + dz),
            (sg * 0.532, 0.570 + dy, 0.700 + dz),
            (sg * 0.532, 0.435 + dy, 0.605 + dz),
        ]
        g_in = [(p[0] - sg * 0.014, p[1], p[2]) for p in g_front]
        pb_alu.add_loft([g_front, g_in], T_ALU_BRUSH, closed_ring=True, cap_ends=True)
        pb_alu.add_rivet_row((sg * 0.517, 0.432 + dy, 0.494 + dz), (sg * 0.517, 0.564 + dy, 0.494 + dz), 6,
                             radius=0.0034, normal_dir=(-sg, 0.0, 0.0))

        # Forward footwell aluminum wheel-arch kick box tucked strictly UNDER the crinkle-black dash (top y=0.47 < dash 0.58!)
        pb_alu.add_box((sg * 0.508, yf + 0.16, 0.70), (0.14, 0.30, 0.24), T_ALU_BRUSH, bevel=0.010, segs=1)

    # 3. Center transmission tunnel wrapped in stitched black leather (Photos 1, 2, 3!)
    # Lofted multi-station rounded leather tunnel spine
    t_rings = []
    for z_t, hw_t, h_t in (
        (-0.42, 0.092, 0.210),
        (-0.18, 0.088, 0.195),
        ( 0.08, 0.084, 0.192),
        ( 0.28, 0.084, 0.195),
        ( 0.48, 0.088, 0.215),
        ( 0.76, 0.095, 0.245),
    ):
        ring = []
        n_tr = 16
        for k in range(n_tr):
            a = -math.pi * 0.05 + (math.pi * 1.10) * k / float(n_tr - 1)
            px = hw_t * math.cos(a)
            py = yf + 0.012 + h_t * (math.sin(max(0.0, min(math.pi, a))) ** 0.72)
            ring.append((px, py, z_t))
        t_rings.append(ring)
    pb_trim.add_loft(t_rings, T_SILL_LEATHER, closed_ring=True, cap_ends=True)
    # Padded driver-side leather knee/thigh bolster along center tunnel top (Photo 1 & 2!)
    pb_trim.add_box((0.0, yf + 0.205, 0.05), (0.145, 0.036, 0.90), T_SILL_LEATHER, bevel=0.014, segs=2)

    # 4. Sealed front footwell firewall (z = 0.820, safely behind front wheel wells!) & rear V12 bulkhead (z = -0.445)
    pb_alu.add_box((0.0, yf + 0.24, 0.820), (1.06, 0.49, 0.035), T_ALU_BRUSH, bevel=0.008, segs=1, u_scale=1.5, v_scale=1.5)
    pb_alu.add_rivet_row((-0.44, yf + 0.44, 0.802), (+0.44, yf + 0.44, 0.802), 16,
                         radius=0.0036, normal_dir=(0.0, 0.0, -1.0))

    # Rear aluminum engine bulkhead with horizontal reinforcement ribs + recessed dark viewport to V12!
    pb_alu.add_box((0.0, yf + 0.25, -0.445), (1.14, 0.50, 0.038), T_ALU_BRUSH, bevel=0.010, segs=1, u_scale=1.5, v_scale=1.5)
    for sg in (-1.0, 1.0):
        pb_alu.add_box((sg * 0.36, yf + 0.62, -0.445), (0.38, 0.28, 0.038), T_ALU_BRUSH, bevel=0.010, segs=1)
    # Upper header bar above rear engine viewport (cleanly tucked below V3 roof spine 1.036!)
    pb_alu.add_box((0.0, yf + 0.76, -0.445), (1.04, 0.11, 0.038), T_ALU_BRUSH, bevel=0.008, segs=1)
    # Dark recessed engine-bay viewport frame (center behind roll hoop)
    pb_trim.add_box((0.0, yf + 0.59, -0.462), (0.38, 0.23, 0.018), T_HEADLINER, sub=UV_CAVITY_VOID, bevel=0.004, segs=1)
    for ry_r in (yf + 0.32, yf + 0.48):
        pb_alu.add_box((0.0, ry_r, -0.422), (0.98, 0.018, 0.014), T_ALU_BRUSH, bevel=0.003, segs=1)
    pb_alu.add_rivet_row((-0.46, yf + 0.495, -0.424), (+0.46, yf + 0.495, -0.424), 18,
                         radius=0.0038, normal_dir=(0.0, 0.0, 1.0))

    # 5. Tubular steel spaceframe roll hoop + rear diagonal strut behind seats (z = -0.405, tracks V3 CAR_HEIGHT!)
    hoop_pts = [
        (-0.460, yf + 0.26, -0.405),
        (-0.445, 0.640 + dy_roof, -0.405),
        (-0.380, 0.840 + dy_roof, -0.400),
        (-0.220, 0.905 + dy_roof, -0.395),
        ( 0.000, 0.920 + dy_roof, -0.392),
        ( 0.220, 0.905 + dy_roof, -0.395),
        ( 0.380, 0.840 + dy_roof, -0.400),
        ( 0.445, 0.640 + dy_roof, -0.405),
        ( 0.460, yf + 0.26, -0.405),
    ]
    pb_ctrl.add_curved_tube(hoop_pts, 0.018, T_PEDAL_ALLOY, segs=24)
    # Diagonal chassis brace across roll hoop (authentic 1967 FIA GT prototype bar!)
    pb_ctrl.add_tube((-0.370, 0.835 + dy_roof, -0.400), (0.395, yf + 0.30, -0.405), 0.014, T_PEDAL_ALLOY, segs=24)
    # Horizontal shoulder-harness mounting bar
    pb_ctrl.add_tube((-0.440, 0.565 + dy, -0.402), (0.440, 0.565 + dy, -0.402), 0.014, T_PEDAL_ALLOY, segs=24)

    # 6. Precision-lofted interior roof headliner, V12b windshield header & continuous arched A-pillar fairings
    #    Directly locked to `fbody.canopy_pt(sz, sa)` so exterior Karosserie & VR cockpit A-pillars align to 0.0 mm!
    szs_roof = np.linspace(-0.03, 0.440, 12)
    sas_roof = np.linspace(-0.425, 0.425, 20)
    g_ro = [[fbody.canopy_pt(float(sz), float(sa), offset=-0.011) for sa in sas_roof] for sz in szs_roof]
    g_ri = [[fbody.canopy_pt(float(sz), float(sa), offset=-0.022) for sa in sas_roof] for sz in szs_roof]
    pb_trim.add_curved_shell(g_ro, g_ri, T_HEADLINER, u_scale=2.0, v_scale=2.0, sub=UV_ALCANTARA)

    # Curved wrap-around windshield top header lip (sz in [0.405 .. 0.442]) — mounts rearview mirror cleanly!
    szs_hd = np.linspace(0.405, 0.442, 4)
    sas_hd = np.linspace(-0.430, 0.430, 20)
    g_ho = [[fbody.canopy_pt(float(sz), float(sa), offset=-0.011) for sa in sas_hd] for sz in szs_hd]
    g_hi = [[fbody.canopy_pt(float(sz), float(sa), offset=-0.025) for sa in sas_hd] for sz in szs_hd]
    pb_trim.add_curved_shell(g_ho, g_hi, T_DASH_DETAIL, u_scale=2.2, v_scale=2.2, sub=UV_DARK_RUBBER)

    # Slim sculpted continuous arched A-pillar interior fairings LOCKED 1:1 to V12b `body.py` (ZERO double A-pillar!)
    for sg in (-1.0, 1.0):
        a_ts = np.linspace(0.0, 1.0, 16)
        w_ts = np.linspace(-1.0, 1.0, 5)
        g_ao, g_ai = [], []
        for tt in a_ts:
            sz_c = 0.420
            sa_c = 0.415 + 0.565 * float(tt)
            row_o, row_i = [], []
            for wt in w_ts:
                sz_p = spec.clamp(sz_c + 0.021 * float(wt), 0.0, 1.0)
                row_o.append(fbody.canopy_pt(sz_p, sg * sa_c, offset=-0.010))
                row_i.append(fbody.canopy_pt(sz_p, sg * sa_c, offset=-0.023))
            g_ao.append(row_o)
            g_ai.append(row_i)
        pb_trim.add_curved_shell(g_ao, g_ai, T_DASH_DETAIL, u_scale=2.0, v_scale=2.0, sub=UV_DARK_RUBBER)
        # Rounded interior rubber weatherstrip tube strictly along the side-window roof cant rail
        pts_cant = [fbody.canopy_pt(float(sz), sg * 0.430, offset=-0.018) for sz in np.linspace(-0.02, 0.420, 14)]
        pb_trim.add_curved_tube(pts_cant, 0.0085, T_DASH_DETAIL, segs=18, sub=UV_DARK_RUBBER)


def _build_dashboard_gauges_and_switches(pb_dash, pb_live, pb_ctrl, pb_acc, pb_alu):
    """Crinkle-black riveted aluminum dashboard, twin-hump anti-glare instrument cowl,
    6 VELIA recessed chrome-bezel dials + 3D red pointer needles, 6 chrome bat-handle toggle
    switches with riveted label plates, iconic circular wire-mesh fresh-air dash vent & fuse box."""
    dx = spec.DRIVER_X  # +0.268 (LHD)
    dy, dz, _, _ = _cockpit_offsets()

    # 1. Swept crinkle-black anti-glare upper dashboard cowl deck (extended smoothly to V3 windshield base z=0.91!)
    # Follows V3 wrap-around windshield base width & height cleanly UNDER y_center_deck(0.950)=0.665!
    n_x = 22
    deck_rings = []
    for ix in range(n_x + 1):
        u = -1.0 + 2.0 * (ix / float(n_x))
        x = u * 0.555
        z_front_ws = 0.910 - 0.145 * (u * u)
        z_face = 0.482 + dz - 0.012 * (u * u)
        # Smooth upward sweep meeting V3 windshield cowl base cleanly below exterior glass
        y_top_face = 0.578 + dy + 0.008 * (1.0 - u * u)
        y_ws = 0.642 - 0.010 * (u * u)
        prof = [
            (x, y_ws, z_front_ws),
            (x, y_top_face + 0.008, z_face + 0.110),
            (x, y_top_face, z_face),
            (x, y_top_face - 0.018, z_face - 0.006),
            (x, y_top_face - 0.028, z_face + 0.030),
            (x, y_ws - 0.026, z_front_ws - 0.020),
        ]
        deck_rings.append(prof)
    pb_dash.add_loft(deck_rings, T_CRINKLE, closed_ring=True, cap_ends=True)

    # 2. Main flat-faced crinkle-black riveted aluminum dashboard fascia (Photos 1, 2, 3, 4!)
    # Slight 6-degree rearward lean at bottom so face aims cleanly toward driver eye
    fascia_tilt = math.radians(6.0)
    pb_dash.add_box((0.0, 0.514 + dy, 0.488 + dz), (1.070, 0.132, 0.022), T_CRINKLE,
                    rot_euler=(fascia_tilt, 0.0, 0.0), bevel=0.004, segs=2, u_scale=2.6, v_scale=2.6)
    # Iconic lower angled center console switch/vent apron dropping onto the center tunnel (Photo 3!)
    pb_dash.add_box((0.020, 0.405 + dy, 0.476 + dz), (0.175, 0.130, 0.020), T_CRINKLE,
                    rot_euler=(math.radians(11.0), 0.0, 0.0), bevel=0.004, segs=2, u_scale=2.6, v_scale=2.6)
    # Recessed crinkle-black steering-column bolster shroud block tucked cleanly BELOW Tach/Speedo!
    pb_dash.add_box((dx, 0.456 + dy, 0.466 + dz), (0.140, 0.056, 0.046), T_CRINKLE,
                    rot_euler=(fascia_tilt, 0.0, 0.0), bevel=0.007, segs=2, u_scale=2.8, v_scale=2.8)

    # SIGNATURE FULL-WIDTH HORIZONTAL ROW OF BRIGHT 3D RIVETS ALONG TOP OF CRINKLE-BLACK DASH! (Photos 1-4!)
    pb_ctrl.add_rivet_row((-0.500, 0.569 + dy, 0.476 + dz), (+0.500, 0.569 + dy, 0.476 + dz), 25,
                          radius=0.0038, normal_dir=(0.0, 0.10, -0.995))

    # 3. Sculpted Flowing Triple-Arched Anti-Glare Instrument Binnacle Cowl Hood (Photos 2 & 3!)
    # Flows smoothly out of the flat dash top (ZERO boxy outer shoulders!) arching over Tach, Speedo & Oil!
    bin_rings = []
    n_bx = 32
    for ix in range(n_bx + 1):
        t = ix / float(n_bx)
        x = 0.095 + t * 0.350
        # Three smooth flowing Gaussian domes blending cleanly to zero at both left/right ends
        h_tach = 0.068 * math.exp(-((x - dx) / 0.062) ** 2)
        h_spd  = 0.052 * math.exp(-((x - (dx + 0.094)) / 0.046) ** 2)
        h_oil  = 0.044 * math.exp(-((x - (dx - 0.088)) / 0.042) ** 2)
        edge_taper = math.sin(t * math.pi) ** 0.65
        h_arch = max(h_tach, h_spd, h_oil) * edge_taper
        y_arch = 0.562 + dy + h_arch
        z_lip = 0.468 + dz - 0.016 * (h_arch / 0.068)
        z_back = 0.625 + dz
        prof = [
            (x, y_arch + 0.008, z_lip + 0.010),
            (x, y_arch + 0.004, z_lip),
            (x, y_arch - 0.006, z_lip + 0.008),
            (x, y_arch - 0.006, z_back - 0.032),
            (x, 0.560 + dy, z_back - 0.016),
            (x, 0.560 + dy, z_back),
            (x, y_arch + 0.005, z_back - 0.068),
        ]
        bin_rings.append(prof)
    pb_dash.add_loft(bin_rings, T_CRINKLE, closed_ring=True, cap_ends=True)
    # Recessed crinkle-black binnacle instrument backplate cleanly contoured inside the triple arches!
    back_pts = []
    for ix in range(25):
        t = ix / 24.0
        x = 0.115 + t * 0.310
        h_a = max(
            0.062 * math.exp(-((x - dx) / 0.058) ** 2),
            0.046 * math.exp(-((x - (dx + 0.094)) / 0.044) ** 2),
            0.038 * math.exp(-((x - (dx - 0.088)) / 0.040) ** 2),
        ) * (math.sin(t * math.pi) ** 0.55)
        back_pts.append([
            (x, 0.560 + dy, 0.484 + dz),
            (x, 0.560 + dy + h_a, 0.484 + dz),
            (x, 0.560 + dy + h_a, 0.498 + dz),
            (x, 0.560 + dy, 0.498 + dz),
        ])
    pb_dash.add_loft(back_pts, T_CRINKLE, closed_ring=True, cap_ends=True)

    # 4. Iconic Small Single Center-Top Hooded Cowl Scoop for the AMPS Gauge! (Photos 1, 2, 3!)
    amp_cx, amp_cy, amp_cz = -0.020, 0.606 + dy, 0.562 + dz
    scoop_rings = []
    for ix in range(17):
        t = ix / 16.0
        ang = t * math.pi
        sx_s = amp_cx + 0.044 * math.cos(ang)
        sy_s = 0.574 + dy + 0.066 * math.sin(ang)
        scoop_rings.append([
            (sx_s, sy_s + 0.007, amp_cz - 0.018),
            (sx_s, sy_s, amp_cz - 0.022),
            (sx_s, sy_s, amp_cz + 0.070),
            (sx_s, 0.574 + dy, amp_cz + 0.095),
            (sx_s, sy_s + 0.008, amp_cz + 0.055),
        ])
    pb_dash.add_loft(scoop_rings, T_CRINKLE, closed_ring=True, cap_ends=True)
    # Dark backing cap behind AMPS dial
    pb_dash.add_box((amp_cx, amp_cy, amp_cz + 0.014), (0.062, 0.058, 0.014), T_CRINKLE, bevel=0.003, segs=1)

    # 5. ALL 6 RECESSED CHROME-BEZEL ANALOG DIALS (5 LIVE animated T_CLASSIC_GAUGE (1,3) + AMPS!)
    # Tuple: (cx, cy, cz, radius, rot_euler_deg, tile, sub_uv, static_needle_deg_or_None)
    # The 5 primary dials map cleanly to live tile (1,3) drawn by vfCockpitInstrTex (sweeping needles -> no static 3D needle overlap!);
    # the 6th AMPS cowl pod preserves its bespoke cockpit_atlas.webp (2,3) face + 3D red pointer needle!
    dials = [
        # 1. Center-driver LIVE 8k/10k RPM Tachometer (proud of flat fascia at 0.473+dz, 100% framed in upper wheel arch!)
        (dx,          0.562 + dy, 0.473 + dz, 0.043, (6.0,  0.0, 0.0), T_LIVE_CLASSIC, UV_LIVE_TACH,   None),
        # 2. Driver-left LIVE KM/H Speedometer + Odometer
        (dx + 0.092,  0.558 + dy, 0.473 + dz, 0.035, (6.0, -7.0, 0.0), T_LIVE_CLASSIC, UV_LIVE_SPEEDO, None),
        # 3. Driver-right LIVE OLIO Oil Pressure
        (dx - 0.086,  0.557 + dy, 0.473 + dz, 0.028, (6.0,  7.0, 0.0), T_LIVE_CLASSIC, UV_LIVE_OIL,    None),
        # 4. Center-dash LIVE ACQUA Water Temp
        (-0.205,      0.514 + dy, 0.474 + dz, 0.028, (6.0, 10.0, 0.0), T_LIVE_CLASSIC, UV_LIVE_WATER,  None),
        # 5. Center-dash LIVE BENZINA Fuel
        (-0.285,      0.514 + dy, 0.474 + dz, 0.028, (6.0, 12.0, 0.0), T_LIVE_CLASSIC, UV_LIVE_FUEL,   None),
        # 6. Center-top hooded cowl pod AMPS (+14A = 304 deg — preserved from cockpit_atlas tile (2,3)!)
        (amp_cx,      amp_cy, amp_cz - 0.002, 0.024, (10.0, 6.0, 0.0), T_GAUGES_B,     UV_G_AMPS,      304.0),
    ]

    for (gx, gy, gz, gr, r_deg, g_tile, g_sub, needle_pil_deg) in dials:
        re = (math.radians(r_deg[0]), math.radians(r_deg[1]), math.radians(r_deg[2]))
        mat_g = Matrix.Translation(Vector((gx, gy, gz))) @ _rot_mat(re)

        # Emissive crisp dial face (slightly recessed inside turned-chrome bezel)
        pb_live.add_dial_disc((gx, gy, gz), gr * 0.94, re, g_tile, g_sub, segs=32)

        # Multi-stepped turned-chrome bezel ring (32 segments, authentic 1967 VELIA lip!)
        bezel_prof = [
            (gr * 1.11,  0.008),  # Rear mounting flange on dash
            (gr * 1.11, -0.003),  # Outer machined cylindrical skirt
            (gr * 1.07, -0.009),  # Chamfered bright chrome crown
            (gr * 0.97, -0.011),  # Front inner bezel lip
            (gr * 0.94, -0.007),  # Stepped inner recess shoulder
            (gr * 0.93,  0.002),  # Inner barrel down to dial glass
        ]
        pb_ctrl.add_lathe_ring((gx, gy, gz), re, bezel_prof, T_CHROME, segs=32)

        if needle_pil_deg is not None:
            # Sculpted 3D Racing Red-Orange Pointer Needle ONLY on static AMPS dial (live dials animate via vfCockpitInstrTex!)
            ar = math.radians(needle_pil_deg)
            dir_x = -math.cos(ar)
            dir_y = -math.sin(ar)
            perp_x = -dir_y
            perp_y = dir_x
            z_ndl = -0.0026
            tip = Vector((dir_x * gr * 0.78, dir_y * gr * 0.78, z_ndl))
            tail = Vector((-dir_x * gr * 0.22, -dir_y * gr * 0.22, z_ndl))
            w_base = gr * 0.048
            w_tip = gr * 0.014
            n_rings = [
                [
                    mat_g @ (tail + Vector((perp_x * w_base * 0.75, perp_y * w_base * 0.75, 0.0005))),
                    mat_g @ (tail + Vector((0.0, 0.0, -0.0012))),
                    mat_g @ (tail - Vector((perp_x * w_base * 0.75, perp_y * w_base * 0.75, 0.0005))),
                    mat_g @ (tail + Vector((0.0, 0.0, 0.0010))),
                ],
                [
                    mat_g @ Vector((perp_x * w_base, perp_y * w_base, z_ndl + 0.0004)),
                    mat_g @ Vector((0.0, 0.0, z_ndl - 0.0014)),
                    mat_g @ Vector((-perp_x * w_base, -perp_y * w_base, z_ndl + 0.0004)),
                    mat_g @ Vector((0.0, 0.0, z_ndl + 0.0010)),
                ],
                [
                    mat_g @ (tip + Vector((perp_x * w_tip, perp_y * w_tip, 0.0003))),
                    mat_g @ (tip + Vector((0.0, 0.0, -0.0007))),
                    mat_g @ (tip - Vector((perp_x * w_tip, perp_y * w_tip, 0.0003))),
                    mat_g @ (tip + Vector((0.0, 0.0, 0.0006))),
                ],
            ]
            pb_acc.add_loft(n_rings, T_HORN_CREST, closed_ring=True, cap_ends=True, sub=UV_PURE_CRIMSON)

            # 3D machined black/chrome central needle boss cap
            hub_p0 = mat_g @ Vector((0.0, 0.0, -0.0005))
            hub_p1 = mat_g @ Vector((0.0, 0.0, -0.0046))
            pb_ctrl.add_tube(hub_p0, hub_p1, gr * 0.115, T_DASH_DETAIL, segs=20, r1=gr * 0.090, sub=UV_ANODIZED_BLK)
            pb_ctrl.add_sphere(hub_p1, gr * 0.050, T_CHROME, segs=16, rings=8)

    # 6. ROW OF 6 CHROME BAT-HANDLE TOGGLE SWITCHES + RIVETED LABEL PLATES (Photo 3!)
    # Positioned cleanly unobstructed to the right of steering wheel rim!
    # Labels: LIGHTS, PUMPS, FANS, WIPERS, DE-MIST, HORN
    sw_positions = [
        # (label_idx, x, y, flipped_up, guarded)
        (0,  0.045, 0.486 + dy, True,  False),  # LIGHTS (lower left)
        (1,  0.045, 0.532 + dy, True,  True),   # PUMPS  (upper left, red safety guard!)
        (2, -0.015, 0.532 + dy, True,  False),  # FANS   (upper mid)
        (3, -0.015, 0.486 + dy, False, False),  # WIPERS (lower mid)
        (4, -0.075, 0.532 + dy, False, False),  # DE-MIST(upper right)
        (5, -0.075, 0.486 + dy, False, False),  # HORN   (lower right)
    ]
    z_sw_base = 0.477 + dz
    sw_rot = (fascia_tilt, 0.0, 0.0)
    for (lbl_i, sx, sy, flip_up, guarded) in sw_positions:
        m_sw = Matrix.Translation(Vector((sx, sy, z_sw_base))) @ _rot_mat(sw_rot)
        # Riveted white-on-black engraved label plate directly above toggle switch!
        lbl_sub = (0.02, (lbl_i + 0.06) / 6.0, 0.98, (lbl_i + 0.94) / 6.0)
        lbl_c = m_sw @ Vector((0.0, 0.0195, -0.0030))
        pb_dash.add_box(lbl_c + Vector((0.0, 0.0, 0.0012)), (0.042, 0.012, 0.0022), T_DASH_DETAIL,
                        rot_euler=sw_rot, bevel=0.0005, segs=1, sub=UV_ANODIZED_BLK)
        pb_dash.add_label_quad(lbl_c, 0.041, 0.0115, sw_rot, T_SWITCH_STRIP, lbl_sub)

        # Chrome threaded bushing & knurled hex locknut
        pb_ctrl.add_tube(m_sw @ Vector((0.0, 0.0, 0.002)), m_sw @ Vector((0.0, 0.0, -0.0055)),
                         0.0058, T_CHROME, segs=12, r1=0.0052)
        pb_ctrl.add_tube(m_sw @ Vector((0.0, 0.0, -0.0055)), m_sw @ Vector((0.0, 0.0, -0.0095)),
                         0.0038, T_CHROME, segs=16, r1=0.0034)
        # Tapered chrome bat-handle toggle lever + rounded tip
        dy_tip = 0.0085 if flip_up else -0.0085
        p_pivot = m_sw @ Vector((0.0, 0.0, -0.0085))
        p_tip = m_sw @ Vector((0.0, dy_tip, -0.0245))
        pb_ctrl.add_tube(p_pivot, p_tip, 0.0019, T_CHROME, segs=16, r1=0.0032)
        pb_ctrl.add_sphere(p_tip, 0.0033, T_CHROME, segs=16, rings=8)

        # Red flip-up racing safety switch guard on PUMPS master switch!
        if guarded:
            g_c = m_sw @ Vector((0.0, 0.010, -0.014))
            pb_acc.add_box(g_c, (0.012, 0.020, 0.011), T_HORN_CREST,
                           rot_euler=(fascia_tilt + 0.62, 0.0, 0.0), bevel=0.002, segs=1, sub=UV_PURE_CRIMSON)

    # Extra long chrome light/turn toggle stalk below switches (iconic Photo 3 detail!)
    m_st = Matrix.Translation(Vector((0.045, 0.456 + dy, 0.474 + dz))) @ _rot_mat(sw_rot)
    pb_ctrl.add_tube(m_st @ Vector((0.0, 0.0, 0.002)), m_st @ Vector((0.0, 0.0, -0.007)), 0.0065, T_CHROME, segs=16)
    p_st_tip = m_st @ Vector((-0.038, 0.004, -0.014))
    pb_ctrl.add_tube(m_st @ Vector((0.0, 0.0, -0.007)), p_st_tip, 0.0024, T_CHROME, segs=16, r1=0.0020)
    pb_ctrl.add_sphere(p_st_tip, 0.0058, T_DASH_DETAIL, segs=18, rings=10, sub=UV_ANODIZED_BLK)

    # 3 Vintage Chrome-Bezel Warning Indicator Jewels (Red Oil, Amber Gen, Green Lights)
    for jx, j_sub in ((0.095, UV_PURE_CRIMSON), (0.095, UV_AMBER_JEWEL), (-0.140, UV_GREEN_JEWEL)):
        jy = (0.540 if j_sub != UV_AMBER_JEWEL else 0.510) + dy
        m_jw = Matrix.Translation(Vector((jx, jy, 0.476 + dz))) @ _rot_mat(sw_rot)
        pb_ctrl.add_tube(m_jw @ Vector((0.0, 0.0, 0.001)), m_jw @ Vector((0.0, 0.0, -0.0045)), 0.0068, T_CHROME, segs=20, r1=0.0056)
        pb_acc.add_sphere(m_jw @ Vector((0.0, 0.0, -0.0052)), 0.0048, T_HORN_CREST, segs=18, rings=10, sub=j_sub)

    # 7. ICONIC CIRCULAR CHROME WIRE-MESH FRESH-AIR DASH VENT + CORRUGATED DUCT HOSE! (Photos 1, 2, 3!)
    vx, vy, vz = 0.025, 0.420 + dy, 0.464 + dz
    v_rot = (math.radians(11.0), 0.0, 0.0)
    m_v = Matrix.Translation(Vector((vx, vy, vz))) @ _rot_mat(v_rot)
    rv = 0.040
    # 32-segment turned machined chrome/aluminum outer vent housing collar
    vent_prof = [
        (rv * 1.15,  0.014),
        (rv * 1.15, -0.006),
        (rv * 1.09, -0.015),
        (rv * 0.96, -0.015),
        (rv * 0.92, -0.008),
        (rv * 0.92,  0.018),
    ]
    pb_ctrl.add_lathe_ring((vx, vy, vz), v_rot, vent_prof, T_CHROME, segs=32)
    # Dark circular recessed vent backing disc
    pb_dash.add_dial_disc((vx, vy, vz + 0.010), rv * 0.92, v_rot, T_WIRE_MESH, (0.02, 0.02, 0.98, 0.98), segs=24)
    # REAL 3D intersecting chrome wire-mesh grille bars inside the circular vent! (Photos 1, 2, 3!)
    for off in np.linspace(-rv * 0.72, rv * 0.72, 7):
        half_c = math.sqrt(max(0.0, (rv * 0.92) ** 2 - off * off))
        if half_c < 0.005:
            continue
        # Vertical wire
        pb_ctrl.add_tube(m_v @ Vector((off, -half_c, -0.009)), m_v @ Vector((off, +half_c, -0.009)),
                         0.0014, T_CHROME, segs=8, cap_ends=False)
        # Horizontal wire
        pb_ctrl.add_tube(m_v @ Vector((-half_c, off, -0.0065)), m_v @ Vector((+half_c, off, -0.0065)),
                         0.0014, T_CHROME, segs=8, cap_ends=False)
    # Flexible corrugated black heater/air-duct hose curving cleanly beneath the passenger dash (Photo 3!)
    duct_pts = [
        (vx, vy - 0.010, vz + 0.028),
        (vx - 0.055, vy - 0.020, vz + 0.075),
        (vx - 0.145, vy - 0.015, vz + 0.105),
        (vx - 0.260, vy + 0.005, vz + 0.140),
    ]
    pb_dash.add_curved_tube(duct_pts, 0.032, T_DASH_DETAIL, segs=24, sub=UV_DARK_RUBBER)

    # 8. Vintage Passenger-Side Aluminum FUSIBILI Junction Box & Auxiliary Toggle Pair (Photos 1 & 3!)
    pb_alu.add_box((-0.415, 0.495 + dy, 0.470 + dz), (0.078, 0.054, 0.024), T_DASH_DETAIL,
                   rot_euler=sw_rot, bevel=0.004, segs=1, sub=UV_FUSIBILI)
    pb_alu.add_label_quad((-0.415, 0.495 + dy, 0.457 + dz), 0.072, 0.048, sw_rot, T_DASH_DETAIL, UV_FUSIBILI)
    # Small passenger-side aux toggles (visible in Photos 1 & 2!)
    for px_t in (-0.320, -0.352):
        m_pt = Matrix.Translation(Vector((px_t, 0.532 + dy, 0.476 + dz))) @ _rot_mat(sw_rot)
        pb_ctrl.add_tube(m_pt @ Vector((0.0, 0.0, 0.002)), m_pt @ Vector((0.0, 0.0, -0.005)), 0.0048, T_CHROME, segs=14)
        pb_ctrl.add_tube(m_pt @ Vector((0.0, 0.0, -0.005)), m_pt @ Vector((0.0, -0.006, -0.019)), 0.0018, T_CHROME, segs=14, r1=0.0028)

    # Driver far-left fresh-air dash grommet port (visible in Photo 2 left of wheel!)
    pb_ctrl.add_lathe_ring((0.448, 0.502 + dy, 0.475 + dz), sw_rot,
                           [(0.026, 0.004), (0.026, -0.004), (0.020, -0.005), (0.019, 0.008)],
                           T_DASH_DETAIL, segs=24, sub=UV_ANODIZED_BLK)
    pb_dash.add_dial_disc((0.448, 0.502 + dy, 0.483 + dz), 0.019, sw_rot, T_HEADLINER, UV_CAVITY_VOID, segs=20)


def _build_shifter_pedals_column_and_extinguisher(pb_ctrl, pb_acc, pb_alu, pb_trim):
    """Gated brushed-aluminum H-pattern shifter box on center tunnel + curved chrome lever +
    dark walnut teardrop knob + exposed linkage rod + 3 drilled 3x3 alloy pedals + steering
    column + footwell fire extinguisher (Photos 1, 2, 3, 4!)."""
    dx = spec.DRIVER_X
    dy, dz, _, yf = _cockpit_offsets()

    # 1. ICONIC GATED BRUSHED-ALUMINUM H-PATTERN SHIFTER BOX ON CENTER TUNNEL (Photos 1 & 2!)
    sx, sy, sz = 0.072, 0.348 + dy, 0.165 + dz
    # Cast tapered satin-aluminum shifter turret box sitting cleanly atop tunnel
    turret_rings = [
        [(sx - 0.036, sy - 0.042, sz - 0.052), (sx + 0.036, sy - 0.042, sz - 0.052),
         (sx + 0.036, sy - 0.042, sz + 0.052), (sx - 0.036, sy - 0.042, sz + 0.052)],
        [(sx - 0.042, sy + 0.036, sz - 0.058), (sx + 0.042, sy + 0.036, sz - 0.058),
         (sx + 0.042, sy + 0.036, sz + 0.058), (sx - 0.042, sy + 0.036, sz + 0.058)],
    ]
    pb_alu.add_loft(turret_rings, T_PEDAL_ALLOY, closed_ring=True, cap_ends=True)

    # Dark recessed inner mechanism cavity directly under open gate slots
    pb_trim.add_box((sx, sy + 0.036, sz), (0.070, 0.008, 0.098), T_HEADLINER, sub=UV_CAVITY_VOID)

    # Brushed-chrome / machined aluminum open 5-speed + R gated H-plate with real 3D slot fingers!
    y_gp = sy + 0.042
    gw, gl = 0.082, 0.112
    # Outer perimeter bezel frame
    pb_ctrl.add_box((sx, y_gp, sz + gl * 0.44), (gw, 0.0055, 0.015), T_CHROME, bevel=0.0012, segs=1)
    pb_ctrl.add_box((sx, y_gp, sz - gl * 0.44), (gw, 0.0055, 0.015), T_CHROME, bevel=0.0012, segs=1)
    for sgn in (-1.0, 1.0):
        pb_ctrl.add_box((sx + sgn * gw * 0.43, y_gp, sz), (0.013, 0.0055, gl), T_CHROME, bevel=0.0012, segs=1)
    # 3 vertical slot divider fingers (creating 4 parallel dogleg/5-speed gates!)
    for fx in (-0.016, 0.0, 0.016):
        pb_ctrl.add_box((sx + fx, y_gp, sz + gl * 0.21), (0.0052, 0.0055, gl * 0.34), T_CHROME, bevel=0.0009, segs=1)
        pb_ctrl.add_box((sx + fx, y_gp, sz - gl * 0.21), (0.0052, 0.0055, gl * 0.34), T_CHROME, bevel=0.0009, segs=1)
    # 4 corner socket-head bolts on gate plate
    for bx in (-1.0, 1.0):
        for bz in (-1.0, 1.0):
            pb_ctrl.add_tube((sx + bx * gw * 0.37, y_gp + 0.002, sz + bz * gl * 0.40),
                             (sx + bx * gw * 0.37, y_gp + 0.006, sz + bz * gl * 0.40), 0.0028, T_CHROME, segs=12)

    # Graceful curved gleaming chrome gearshift lever (Photo 2!)
    lever_pts = [
        (sx + 0.008, sy + 0.020, sz + 0.005),
        (sx + 0.008, sy + 0.068, sz + 0.002),
        (sx + 0.004, sy + 0.112, sz - 0.014),
        (sx - 0.004, sy + 0.148, sz - 0.036),
    ]
    pb_ctrl.add_curved_tube(lever_pts, 0.0055, T_CHROME, segs=24)
    # Chrome jam-nut collar right under teardrop knob
    p_top = Vector(lever_pts[-1])
    t_top = (p_top - Vector(lever_pts[-2])).normalized()
    pb_ctrl.add_tube(p_top - t_top * 0.010, p_top + t_top * 0.004, 0.0085, T_CHROME, segs=24)

    # Lathed dark walnut / bakelite teardrop/pear shift knob (Photo 2!)
    # Oriented smoothly along lever tangent `t_top`
    ref_k = Vector((1.0, 0.0, 0.0))
    n1_k = (ref_k - t_top * ref_k.dot(t_top)).normalized()
    n2_k = t_top.cross(n1_k).normalized()
    knob_prof = [
        (0.000, 0.006),
        (0.004, 0.009),
        (0.012, 0.012),
        (0.024, 0.0155),
        (0.038, 0.0185),
        (0.050, 0.0180),
        (0.058, 0.0135),
        (0.063, 0.0060),
    ]
    knob_rings = []
    for (ds, kr) in knob_prof:
        c_k = p_top + t_top * ds
        knob_rings.append([c_k + (n1_k * math.cos(math.tau * k / 28) + n2_k * math.sin(math.tau * k / 28)) * kr for k in range(28)])
    pb_acc.add_loft(knob_rings, T_WALNUT, closed_ring=True, cap_ends=True)

    # Exposed polished steel shift linkage rod + machined U-joint clevis along driver tunnel side! (Photos 1 & 2!)
    rod_x, rod_y = 0.104, yf + 0.095
    pb_ctrl.add_tube((rod_x, rod_y, sz - 0.045), (rod_x, rod_y, -0.39), 0.0072, T_CHROME, segs=20)
    # Machined universal-joint clevis block & bolt directly behind shifter base
    pb_alu.add_box((rod_x, rod_y, sz - 0.062), (0.024, 0.024, 0.034), T_PEDAL_ALLOY, bevel=0.004, segs=1)
    pb_ctrl.add_tube((rod_x - 0.015, rod_y, sz - 0.062), (rod_x + 0.015, rod_y, sz - 0.062), 0.0045, T_CHROME, segs=12)
    pb_alu.add_box((rod_x, rod_y - 0.002, -0.22), (0.022, 0.024, 0.018), T_PEDAL_ALLOY, bevel=0.003, segs=1)

    # 2. THREE PERFORATED DRILLED 3x3 ALLOY RACING PEDALS (Photo 2!)
    # Clutch (+0.358), Brake (+0.272), Long Sculpted Throttle (+0.184)
    pedal_specs = [
        (dx + 0.088, 0.258 + dy, 0.648 + dz, 0.058, 0.074, 3, 3, 18.0),  # Clutch
        (dx + 0.002, 0.262 + dy, 0.654 + dz, 0.058, 0.074, 3, 3, 18.0),  # Brake
        (dx - 0.084, 0.246 + dy, 0.668 + dz, 0.046, 0.106, 2, 4, 24.0),  # Throttle
    ]
    for (px, py, pz, pw, ph, cols_h, rows_h, tilt_d) in pedal_specs:
        ptilt = math.radians(tilt_d)
        m_p = Matrix.Translation(Vector((px, py, pz))) @ _rot_mat((ptilt, 0.0, 0.0))
        # Chamfered cast-aluminum pedal plate
        pb_alu.add_box_mat(m_p, (pw, ph, 0.0085), T_PEDAL_ALLOY, bevel=0.0028, segs=2)
        # Physical 3x3 (or 2x4) recessed countersunk drilled lightning holes on pedal face! (Photo 2!)
        r_hole = 0.0056
        for ic in range(cols_h):
            hx = -pw * 0.30 + (pw * 0.60) * (ic / float(max(1, cols_h - 1)))
            for ir in range(rows_h):
                hy = -ph * 0.33 + (ph * 0.66) * (ir / float(max(1, rows_h - 1)))
                hc = m_p @ Vector((hx, hy, -0.0046))
                # Chamfered bright rim ring + pitch-black recessed hole bore
                pb_ctrl.add_lathe_ring(hc, (ptilt, 0.0, 0.0),
                                       [(r_hole * 1.18, 0.0004), (r_hole * 0.88, -0.0010), (r_hole * 0.80, 0.0012)],
                                       T_CHROME, segs=14)
                pb_trim.add_dial_disc(hc + Vector((0.0, 0.0, 0.0005)), r_hole * 0.84, (ptilt, 0.0, 0.0),
                                      T_HEADLINER, UV_CAVITY_VOID, segs=12)

        # Forged tubular steel pedal arm sweeping smoothly upward to top pedal-box pivot + master cylinder
        arm_pts = [
            m_p @ Vector((0.0, 0.0, 0.006)),
            (px, py + 0.075, pz + 0.045),
            (px, py + 0.195, pz + 0.068),
            (px, py + 0.255, pz + 0.055),
        ]
        pb_ctrl.add_curved_tube(arm_pts, 0.0075, T_PEDAL_ALLOY, segs=16)

    # Pedal-box cross-shaft + twin hydraulic brake/clutch master cylinders
    pb_alu.add_tube((dx - 0.11, 0.505 + dy, 0.720 + dz), (dx + 0.12, 0.505 + dy, 0.720 + dz), 0.011, T_PEDAL_ALLOY, segs=18)
    for mx_c in (dx + 0.088, dx + 0.002):
        pb_alu.add_tube((mx_c, 0.485 + dy, 0.720 + dz), (mx_c, 0.485 + dy, 0.785 + dz), 0.018, T_PEDAL_ALLOY, segs=20)

    # 3. Brushed-Aluminum Steering Column Shaft, Clamp Bracket & Wiring Bundle (synced to lowered WHEEL_Y_DROP!)
    wp = Vector((spec.WHEEL_PIVOT[0], spec.WHEEL_PIVOT[1] + WHEEL_Y_DROP, spec.WHEEL_PIVOT[2]))
    tilt_r = math.radians(spec.WHEEL_TILT_DEG)
    col_dir = Vector((0.0, -math.sin(tilt_r), math.cos(tilt_r)))
    # Outer anodized aluminum column housing tube from rear of wheel hub into dash fascia
    pb_alu.add_tube(wp + col_dir * 0.068, wp + col_dir * 0.275, 0.025, T_ALU_BRUSH, segs=24, r1=0.029)
    # Inner steel steering shaft descending cleanly from dash down to steering rack bulkhead
    pb_ctrl.add_tube(wp + col_dir * 0.260, wp + col_dir * 0.540, 0.013, T_CHROME, segs=20)
    # Machined column drop clamp bracket under dash
    c_br = wp + col_dir * 0.205
    pb_alu.add_box(c_br + Vector((0.0, 0.032, 0.0)), (0.078, 0.055, 0.038), T_PEDAL_ALLOY, bevel=0.004, segs=1)

    # 4. Compact Red Racing Fire Extinguisher tucked securely in passenger footwell (Photo 3!)
    z_ex = 0.535 + dz
    ex_p0 = (-0.395, yf + 0.056, z_ex)
    ex_p1 = (-0.155, yf + 0.056, z_ex)
    # Glossy crimson cylinder body + clean upright ESTINTORE label placard facing driver!
    pb_acc.add_tube(ex_p0, ex_p1, 0.044, T_HORN_CREST, segs=28, sub=UV_PURE_CRIMSON)
    pb_acc.add_sphere(ex_p0, 0.044, T_HORN_CREST, segs=24, rings=10, sub=UV_PURE_CRIMSON)
    pb_acc.add_sphere(ex_p1, 0.044, T_HORN_CREST, segs=24, rings=10, sub=UV_PURE_CRIMSON)
    # Curved upright white ESTINTORE instruction decal wrap facing up-and-back toward cabin!
    lbl_rings = []
    for k_a in range(9):
        ang = math.radians(+55.0 - 110.0 * k_a / 8.0)  # top-to-bottom facing driver eye!
        ny_e = math.sin(ang + math.pi * 0.25)
        nz_e = -math.cos(ang + math.pi * 0.25)
        r_e = 0.0448
        lbl_rings.append([
            (-0.220, yf + 0.056 + r_e * ny_e, z_ex + r_e * nz_e),
            (-0.335, yf + 0.056 + r_e * ny_e, z_ex + r_e * nz_e),
        ])
    pb_acc.add_loft(lbl_rings, T_HEADLINER, closed_ring=False, cap_ends=False, sub=(282/512, 338/512, 486/512, 422/512), uv_direct=True)
    # Chrome valve head, squeeze trigger & dual aluminum quick-release mounting straps
    pb_ctrl.add_tube((-0.112, yf + 0.056, z_ex), (-0.072, yf + 0.056, z_ex), 0.016, T_CHROME, segs=20, r1=0.011)
    pb_ctrl.add_tube((-0.095, yf + 0.056, z_ex), (-0.068, yf + 0.090, z_ex), 0.005, T_CHROME, segs=12)
    for sx_st in (-0.330, -0.215):
        pb_ctrl.add_tube((sx_st - 0.008, yf + 0.056, z_ex), (sx_st + 0.008, yf + 0.056, z_ex), 0.0475, T_CHROME, segs=24)


def _build_corduroy_seats_and_harnesses(pb_seat, pb_harn, pb_ctrl, pb_trim):
    """Twin 1967 Crimson-Red & Black Ribbed Woven Corduroy Bucket Seats + 4-Point Racing Harnesses
    with brushed-metal cam-lock rotary buckles & spec tags (Photos 1 & 2!)."""
    _, _, _, yf = _cockpit_offsets()

    for sx in (spec.DRIVER_X, -spec.DRIVER_X):
        w_seat = 0.355
        z_seat = -0.105
        tilt_deg = -26.0
        tilt = math.radians(tilt_deg)
        h_back = 0.455  # Authentic low-back 1967 Le Mans bucket (ends cleanly below VR eye!)

        # 1. Contoured dark fiberglass/aluminum bucket shell pan & backrest backing
        pb_trim.add_box((sx, yf + 0.044, z_seat + 0.055), (w_seat * 0.96, 0.036, 0.455),
                        T_DASH_DETAIL, bevel=0.014, segs=2, sub=UV_ANODIZED_BLK)
        # Aluminum seat mounting rails
        for sg in (-1.0, 1.0):
            pb_ctrl.add_box((sx + sg * w_seat * 0.38, yf + 0.022, z_seat + 0.04), (0.024, 0.032, 0.40),
                            T_PEDAL_ALLOY, bevel=0.004, segs=1)

        # 2. 7 SCULPTED LONGITUDINAL CRIMSON/BLACK RIBBED CORDUROY SEAT BASE FLUTES! (Photos 1 & 2!)
        n_flutes = 7
        flute_w = (w_seat * 0.78) / float(n_flutes)
        for k in range(n_flutes):
            fx = sx - (w_seat * 0.39) + (k + 0.5) * flute_w
            # Gentle contoured bucket curvature (slightly lifted at front thigh edge!)
            pb_seat.add_box((fx, yf + 0.076, z_seat + 0.068), (flute_w * 0.92, 0.044, 0.435),
                            T_CORDUROY, rot_euler=(math.radians(-6.0), 0.0, 0.0),
                            bevel=0.011, segs=2, u_scale=1.6, v_scale=1.6)

        # Raised thigh bolsters hugging left & right edges of seat cushion
        for sg in (-1.0, 1.0):
            pb_seat.add_box((sx + sg * w_seat * 0.44, yf + 0.115, z_seat + 0.055), (0.068, 0.095, 0.44),
                            T_CORDUROY, rot_euler=(math.radians(-5.0), 0.0, sg * 0.18),
                            bevel=0.022, segs=2, u_scale=1.6, v_scale=1.6)

        # 3. Reclined Low-Back Bucket Shell + 7 Vertical Sculpted Corduroy Flutes (Photos 1 & 2!)
        z_bk = z_seat - 0.185
        y_bk = yf + 0.065 + h_back * 0.46
        mat_bk = Matrix.Translation(Vector((sx, y_bk, z_bk))) @ _rot_mat((tilt, 0.0, 0.0))
        pb_trim.add_box_mat(mat_bk @ Matrix.Translation(Vector((0.0, 0.0, -0.026))),
                            (w_seat * 0.94, h_back, 0.036), T_DASH_DETAIL, bevel=0.014, segs=2, sub=UV_ANODIZED_BLK)
        for k in range(n_flutes):
            fx_loc = -(w_seat * 0.38) + (k + 0.5) * flute_w
            # Slight concave cradle depth toward center flutes
            z_cradle = 0.008 + 0.010 * ((2.0 * k / (n_flutes - 1) - 1.0) ** 2)
            pb_seat.add_box_mat(mat_bk @ Matrix.Translation(Vector((fx_loc, 0.0, z_cradle))),
                                (flute_w * 0.91, h_back * 0.94, 0.036), T_CORDUROY,
                                bevel=0.011, segs=2, u_scale=1.6, v_scale=1.6)

        # Curved wrap-around torso bolsters (lower 72% of backrest — never blocks side/mirror view!)
        for sg in (-1.0, 1.0):
            bm_side = mat_bk @ Matrix.Translation(Vector((sg * w_seat * 0.44, -h_back * 0.08, 0.052))) @ _rot_mat((0.0, sg * 0.28, 0.0))
            pb_seat.add_box_mat(bm_side, (0.066, h_back * 0.72, 0.115), T_CORDUROY,
                                bevel=0.020, segs=2, u_scale=1.6, v_scale=1.6)

        # 4. 4-POINT BLACK RACING HARNESS + CAM-LOCK BUCKLE + SPEC TAG (Photo 1!)
        # Twin woven black nylon shoulder belts curving over the backrest down to lap cam-lock
        for sg in (-1.0, 1.0):
            sh_pts = [
                mat_bk @ Vector((sg * 0.086,  h_back * 0.48, -0.005)),
                mat_bk @ Vector((sg * 0.086,  h_back * 0.44,  0.032)),
                mat_bk @ Vector((sg * 0.082,  h_back * 0.10,  0.034)),
                mat_bk @ Vector((sg * 0.068, -h_back * 0.25,  0.036)),
                Vector((sx + sg * 0.052, yf + 0.116, z_seat - 0.035)),
                Vector((sx + sg * 0.030, yf + 0.112, z_seat + 0.055)),
            ]
            # Loft flat 50mm wide woven belt strap along shoulder path!
            belt_rings = []
            for p_s in sh_pts:
                pv = Vector(p_s)
                belt_rings.append([
                    pv + Vector((-0.025, -0.003, -0.003)),
                    pv + Vector((+0.025, -0.003, -0.003)),
                    pv + Vector((+0.025, +0.003, +0.003)),
                    pv + Vector((-0.025, +0.003, +0.003)),
                ])
            pb_harn.add_loft(belt_rings, T_HARNESS, closed_ring=True, cap_ends=True)

            # Brushed aluminum rectangular shoulder length-adjuster buckle + silver latch tongue!
            adj_c = mat_bk @ Vector((sg * 0.074, -h_back * 0.06, 0.041))
            pb_ctrl.add_box(adj_c, (0.060, 0.036, 0.008), T_CHROME, rot_euler=(tilt, 0.0, 0.0), bevel=0.002, segs=1)
            # Lap belt strap from side bolster inward to center cam-lock buckle
            pb_harn.add_box((sx + sg * 0.105, yf + 0.112, z_seat + 0.052), (0.140, 0.007, 0.050),
                            T_HARNESS, bevel=0.002, segs=1)
            pb_ctrl.add_box((sx + sg * 0.044, yf + 0.116, z_seat + 0.052), (0.026, 0.008, 0.034),
                            T_CHROME, bevel=0.002, segs=1)

        # Crisp white CAVALLO CORSA harness spec label on outer shoulder strap (Photo 1!)
        tag_c = mat_bk @ Vector((0.082, -h_back * 0.22, 0.042))
        pb_harn.add_box(tag_c, (0.044, 0.056, 0.003), T_HORN_CREST, rot_euler=(tilt, 0.0, 0.0),
                        bevel=0.0005, segs=1, sub=UV_SPEC_TAG)

        # Sculpted circular rotary quick-release cam-lock buckle resting center on seat cushion! (Photo 1!)
        bk_c = (sx, yf + 0.122, z_seat + 0.056)
        pb_ctrl.add_tube((bk_c[0], bk_c[1] - 0.008, bk_c[2]), (bk_c[0], bk_c[1] + 0.010, bk_c[2]),
                         0.029, T_DASH_DETAIL, segs=24, r1=0.027, sub=UV_ANODIZED_BLK)
        pb_ctrl.add_tube((bk_c[0], bk_c[1] + 0.010, bk_c[2]), (bk_c[0], bk_c[1] + 0.016, bk_c[2]),
                         0.020, T_CHROME, segs=24)
        # Rotary release tab bar across cam-lock
        pb_ctrl.add_box((bk_c[0], bk_c[1] + 0.016, bk_c[2]), (0.054, 0.007, 0.011),
                        T_DASH_DETAIL, rot_euler=(0.0, 0.35, 0.0), bevel=0.002, segs=1, sub=UV_ANODIZED_BLK)


def _add_pierced_spoke(pb, W, angle_deg, r_in, r_out, w_in, w_out, dish_in, thickness, holes):
    """Build a true solid beveled dished metal steering-wheel spoke with REAL 3D open circular
    lightning holes (clean quad bridges, ZERO booleans, ZERO painted-on fake holes!)."""
    ang_r = math.radians(angle_deg)
    ca, sa = math.cos(ang_r), math.sin(ang_r)
    # Local basis in wheel plane: U = radially outward along spoke, V = transverse width, Z = +forward
    def to_world(u, v, z_loc):
        x = u * ca - v * sa
        y = u * sa + v * ca
        return W @ Vector((x, y, z_loc))

    def half_w(u):
        t = spec.clamp((u - r_in) / max(1e-5, r_out - r_in), 0.0, 1.0)
        return w_in * (1.0 - t) + w_out * t

    def dish_z(u):
        t = spec.clamp((u - r_in) / max(1e-5, r_out - r_in), 0.0, 1.0)
        return dish_in * (1.0 - t)

    ht = thickness * 0.5
    u0_uv, v0_uv, du_uv, dv_uv = _tile_bounds_os(T_DASH_DETAIL, sub=UV_ANODIZED_BLK, pad=0.008)

    def paint_uv(faces):
        for f in faces:
            for k, lp in enumerate(f.loops):
                a = math.tau * k / max(3, len(f.loops))
                lp[pb.uv_layer].uv = (u0_uv + (0.5 + 0.35 * math.cos(a)) * du_uv,
                                      v0_uv + (0.5 + 0.35 * math.sin(a)) * dv_uv)

    # Partition radial span [r_in .. r_out] into solid segments and pierced hole blocks!
    holes_sorted = sorted(holes, key=lambda h: h[0])
    cursor = r_in
    created = []

    def add_solid_strip(ua, ub):
        if ub - ua < 1e-4:
            return
        wa, wb = half_w(ua), half_w(ub)
        za, zb = dish_z(ua), dish_z(ub)
        # 8 corners: front (-ht) & back (+ht)
        pts = [
            to_world(ua, -wa, za - ht), to_world(ua, +wa, za - ht),
            to_world(ub, +wb, zb - ht), to_world(ub, -wb, zb - ht),
            to_world(ua, -wa, za + ht), to_world(ua, +wa, za + ht),
            to_world(ub, +wb, zb + ht), to_world(ub, -wb, zb + ht),
        ]
        vs = [pb.bm.verts.new(p) for p in pts]
        quads = [
            (vs[0], vs[3], vs[2], vs[1]),  # front face (-Z)
            (vs[4], vs[5], vs[6], vs[7]),  # back face (+Z)
            (vs[0], vs[1], vs[5], vs[4]),  # inner end
            (vs[3], vs[7], vs[6], vs[2]),  # outer end
            (vs[1], vs[2], vs[6], vs[5]),  # +V edge
            (vs[0], vs[4], vs[7], vs[3]),  # -V edge
        ]
        for q in quads:
            try:
                created.append(pb.bm.faces.new(q))
            except ValueError:
                pass

    for (uh, rh) in holes_sorted:
        margin_u = rh * 1.24
        u_lo = max(cursor, uh - margin_u)
        u_hi = min(r_out, uh + margin_u)
        add_solid_strip(cursor, u_lo)

        # Build pierced annular quad block for [u_lo .. u_hi] with N_H=24 circular hole!
        n_h = 24
        in_f, in_b, out_f, out_b = [], [], [], []
        for k in range(n_h):
            # Parameter around circle starting at +U, CCW in (U, V)
            a = math.tau * k / n_h
            ca_h, sa_h = math.cos(a), math.sin(a)
            ui = uh + rh * ca_h
            vi = rh * sa_h
            zi = dish_z(ui)
            in_f.append(pb.bm.verts.new(to_world(ui, vi, zi - ht)))
            in_b.append(pb.bm.verts.new(to_world(ui, vi, zi + ht)))

            # Project ray (ca_h, sa_h) cleanly onto outer rectangular-trapezoidal box [u_lo..u_hi] x [-w(u)..+w(u)]
            du_half = 0.5 * (u_hi - u_lo)
            u_mid = 0.5 * (u_lo + u_hi)
            w_mid = half_w(u_mid)
            # Ray-box intersection scale
            tx = du_half / abs(ca_h) if abs(ca_h) > 1e-6 else 1e9
            ty = w_mid / abs(sa_h) if abs(sa_h) > 1e-6 else 1e9
            sc = min(tx, ty)
            uo = spec.clamp(u_mid + ca_h * sc, u_lo, u_hi)
            wo_lim = half_w(uo)
            vo = spec.clamp(sa_h * sc * (wo_lim / max(1e-5, w_mid)), -wo_lim, wo_lim)
            zo = dish_z(uo)
            out_f.append(pb.bm.verts.new(to_world(uo, vo, zo - ht)))
            out_b.append(pb.bm.verts.new(to_world(uo, vo, zo + ht)))

        for k in range(n_h):
            kn = (k + 1) % n_h
            for q in (
                (in_f[k], out_f[k], out_f[kn], in_f[kn]),  # Front face (-Z)
                (in_b[k], in_b[kn], out_b[kn], out_b[k]),  # Back face (+Z)
                (in_f[k], in_f[kn], in_b[kn], in_b[k]),    # Inner circular hole bore!
                (out_f[k], out_b[k], out_b[kn], out_f[kn]),# Outer perimeter wall
            ):
                try:
                    created.append(pb.bm.faces.new(q))
                except ValueError:
                    pass
        cursor = u_hi

    add_solid_strip(cursor, r_out)
    paint_uv(created)


def _build_prototipo_steering_wheel(pb_rim, pb_spokes, pb_hub, pb_crest):
    """Iconic 1967 3-Spoke Prototipo-style (`CORSA`) Perforated Black Leather Steering Wheel
    with white contrast stitching, 3 real pierced circular-hole satin-black anodized spokes,
    yellow prancing-stallion center horn crest, 6 chrome hub bolts, brushed aluminum boss &
    red starter button (Photos 1 & 2!).
    All parts belong to `gruppe='lenkrad'` centered cleanly around `WHEEL_PIVOT` (+WHEEL_Y_DROP) tilted `WHEEL_TILT_DEG`."""
    wp = Vector((spec.WHEEL_PIVOT[0], spec.WHEEL_PIVOT[1] + WHEEL_Y_DROP, spec.WHEEL_PIVOT[2]))
    tilt_rad = math.radians(spec.WHEEL_TILT_DEG)
    # Exact OmegaSim wheel frame matching `vfRx(+tilt)` in `src/60e2-vr.js:1116`!
    W = Matrix.Translation(wp) @ Matrix.Rotation(tilt_rad, 4, "X")

    R_maj = 0.155  # 310 mm authentic 1967 Le Mans Prototipo diameter
    r_min = 0.0156
    segs_maj = 40
    segs_min = 18

    # 1. 40x18 Sculpted Perforated Black Leather Rim with White Contrast Inner Seam Stitching! (Photos 1 & 2!)
    rings = []
    for i in range(segs_maj):
        a = math.tau * i / segs_maj
        ca, sa = math.cos(a), math.sin(a)
        # Subtle ergonomic oval rim profile slightly thicker at thumb zones
        r_grip = r_min * (1.0 + 0.05 * math.cos(2.0 * a))
        ring = []
        for j in range(segs_min):
            b = math.tau * j / segs_min
            cb, sb = math.cos(b), math.sin(b)
            # j ~ segs_min/2 (cb = -1) is the INNER rim seam facing the hub -> white baseball stitching!
            rad = R_maj + r_grip * cb
            p_loc = Vector((rad * ca, rad * sa, r_grip * 0.94 * sb))
            ring.append(pb_rim.bm.verts.new(W @ p_loc))
        rings.append(ring)

    u0_l, v0_l, du_l, dv_l = _tile_bounds_os(T_PERF_LEATHER, sub=UV_WHEEL_LEATHER, pad=0.005)
    u0_s, v0_s, du_s, dv_s = _tile_bounds_os(T_PERF_LEATHER, sub=UV_WHEEL_STITCH, pad=0.004)
    for i in range(segs_maj):
        inext = (i + 1) % segs_maj
        for j in range(segs_min):
            jnext = (j + 1) % segs_min
            f = pb_rim.bm.faces.new((rings[i][j], rings[inext][j], rings[inext][jnext], rings[i][jnext]))
            # Inner seam facing center of wheel (b around pi -> j in [7..10]): map crisp white stitching!
            b_mid = math.tau * ((j + 0.5) / segs_min)
            is_stitch = (abs(b_mid - math.pi) < 0.44)
            if is_stitch:
                ua = (i % 5) / 5.0
                ub = ((i % 5) + 1) / 5.0
                va = (b_mid - (math.pi - 0.44)) / 0.88
                vb = min(1.0, va + (math.tau / segs_min) / 0.88)
                f.loops[0][pb_rim.uv_layer].uv = (u0_s + ua * du_s, v0_s + va * dv_s)
                f.loops[1][pb_rim.uv_layer].uv = (u0_s + ub * du_s, v0_s + va * dv_s)
                f.loops[2][pb_rim.uv_layer].uv = (u0_s + ub * du_s, v0_s + vb * dv_s)
                f.loops[3][pb_rim.uv_layer].uv = (u0_s + ua * du_s, v0_s + vb * dv_s)
            else:
                ua = (i % 4) / 4.0
                ub = ((i % 4) + 1) / 4.0
                va = abs(((j / float(segs_min)) * 2.0) - 1.0)
                vb = abs((((j + 1) / float(segs_min)) * 2.0) - 1.0)
                f.loops[0][pb_rim.uv_layer].uv = (u0_l + ua * du_l, v0_l + va * dv_l)
                f.loops[1][pb_rim.uv_layer].uv = (u0_l + ub * du_l, v0_l + va * dv_l)
                f.loops[2][pb_rim.uv_layer].uv = (u0_l + ub * du_l, v0_l + vb * dv_l)
                f.loops[3][pb_rim.uv_layer].uv = (u0_l + ua * du_l, v0_l + vb * dv_l)

    # 2. 3 DISHED SATIN-BLACK ANODIZED SPOKES WITH REAL 3D OPEN CIRCULAR LIGHTNING HOLES! (Photos 1 & 2!)
    # Angles in wheel XY plane: 0° = +X (9 o'clock left), 180° = -X (3 o'clock right), -90° = -Y (6 o'clock bottom)
    # Slight authentic upward sweep of horizontal spokes (~4° like classic Prototipo!)
    _add_pierced_spoke(pb_spokes, W,  -4.0, 0.038, 0.146, 0.0205, 0.0145, 0.022, 0.0052,
                       holes=[(0.074, 0.0086), (0.114, 0.0072)])
    _add_pierced_spoke(pb_spokes, W, 184.0, 0.038, 0.146, 0.0205, 0.0145, 0.022, 0.0052,
                       holes=[(0.074, 0.0086), (0.114, 0.0072)])
    _add_pierced_spoke(pb_spokes, W, -90.0, 0.038, 0.146, 0.0215, 0.0155, 0.022, 0.0052,
                       holes=[(0.088, 0.0080), (0.120, 0.0068)])

    # Engraved `CORSA` badge plate on the lower 6-o'clock spoke just below hub! (Photos 1 & 2!)
    c_plate = W @ Vector((0.0, -0.056, 0.0150))
    pb_spokes.add_label_quad(c_plate, 0.025, 0.010, (tilt_rad, 0.0, 0.0), T_HORN_CREST, UV_CORSA_PLATE)

    # 3. Central Black Anodized Flange Ring + 6 Chrome Socket Bolts + Machined Aluminum Rear Hub Boss
    hub_prof = [
        (0.044,  0.026),
        (0.044,  0.018),
        (0.036,  0.014),
        (0.027,  0.014),
        (0.026,  0.020),
    ]
    pb_spokes.add_lathe_ring(wp, (tilt_rad, 0.0, 0.0), hub_prof, T_DASH_DETAIL, segs=32, sub=UV_ANODIZED_BLK)
    # 6 bright chrome Allen socket bolts in classic 70mm Prototipo bolt pattern!
    for k in range(6):
        ab = math.radians(30.0 + k * 60.0)
        p0_b = W @ Vector((0.035 * math.cos(ab), 0.035 * math.sin(ab), 0.021))
        p1_b = W @ Vector((0.035 * math.cos(ab), 0.035 * math.sin(ab), 0.0135))
        pb_hub.add_tube(p0_b, p1_b, 0.0032, T_CHROME, segs=12)

    # Machined silver aluminum rear hub boss & ribbed collapsible steering column collar (Photo 2!)
    pb_hub.add_tube(W @ Vector((0.0, 0.0, 0.024)), W @ Vector((0.0, 0.0, 0.078)),
                    0.041, T_ALU_BRUSH, segs=32, r1=0.044)
    pb_hub.add_tube(W @ Vector((0.0, 0.0, 0.045)), W @ Vector((0.0, 0.0, 0.058)),
                    0.0445, T_CHROME, segs=32)

    # 4. ICONIC YELLOW CIRCULAR PRANCING-STALLION HORN CREST (Center Hub — Photos 1 & 2!)
    # Gently domed 32-segment yellow stallion horn button
    crest_c = W @ Vector((0.0, 0.0, 0.0125))
    pb_crest.add_dial_disc(crest_c, 0.0255, (tilt_rad, 0.0, 0.0), T_HORN_CREST, UV_STALLION_CREST, segs=32)
    # Black stepped horn button bezel ring
    pb_spokes.add_lathe_ring(wp, (tilt_rad, 0.0, 0.0),
                             [(0.0285, 0.017), (0.0285, 0.011), (0.0252, 0.0105), (0.0250, 0.0135)],
                             T_DASH_DETAIL, segs=32, sub=UV_ANODIZED_BLK)

    # 5. ICONIC RED PUSH-BUTTON STARTER / FLASHER SWITCH ON SPOKE BOSS! (Photos 1 & 2!)
    # Positioned on the lower-right / 3-o'clock side of the hub just like Photos 1 & 2!
    btn_loc = Vector((-0.044, -0.026, 0.019))
    btn_c = W @ btn_loc
    # Black machined switch bracket collar + chrome hex nut
    pb_spokes.add_tube(W @ (btn_loc + Vector((0.0, 0.0, 0.008))), W @ (btn_loc + Vector((0.0, 0.0, -0.006))),
                       0.0105, T_DASH_DETAIL, segs=24, r1=0.0092, sub=UV_ANODIZED_BLK)
    # Glossy crimson-red push button cap!
    pb_crest.add_tube(W @ (btn_loc + Vector((0.0, 0.0, -0.005))), W @ (btn_loc + Vector((0.0, 0.0, -0.013))),
                      0.0076, T_HORN_CREST, segs=24, r1=0.0070, sub=UV_PURE_CRIMSON)
    pb_crest.add_sphere(W @ (btn_loc + Vector((0.0, 0.0, -0.0125))), 0.0070, T_HORN_CREST, segs=20, rings=8, sub=UV_PURE_CRIMSON)


def _build_interior_mirror_and_side_bezels(pb_ctrl, pb_trim):
    """Chrome-framed interior rearview mirror suspended from the curved windshield header
    at MIRROR_M_POS (Photos 1, 2, 4!) + slim chrome bullet mirror bezel collars at MIRROR_L/R_POS.
    Returns the exact 3 live mirror disc tuples [('L', E, I), ('R', E, I), ('M', E, I)]."""
    # 1. Center Chrome-Framed Interior Rearview Mirror suspended cleanly from windshield header
    # Header mount sits at MIRROR_M_POS = (0.0, 0.918, 0.215); curved chrome stalk drops mirror
    # housing 4.6 cm into upper windshield sightline (matching Photos 1, 2, 4!)
    mx_hdr, my_hdr, mz_hdr = spec.MIRROR_M_POS
    mx, my, mz = mx_hdr, my_hdr - 0.046, mz_hdr + 0.022
    mw, mh, md = 0.184, 0.050, 0.018
    m_yaw_deg = -6.0  # Subtly canted toward LHD driver (+X = 0.268)!
    m_yaw = math.radians(m_yaw_deg)
    M_rot = Matrix.Translation(Vector((mx, my, mz))) @ Matrix.Rotation(m_yaw, 4, "Y")

    # Sculpted 28-segment superellipse OPEN-FRONT chrome mirror bezel & tapered silver housing shell!
    # cap_start=False leaves the front opening 100% open so INT_Spiegel_M is NEVER occluded by an end-cap!
    segs_m = 28
    p_exp = 3.2
    rx, ry = mw * 0.5, mh * 0.5
    shell_rings = []
    for (z_l, scale_xy) in (
        (-md * 0.22, 0.92),  # Recessed inner bezel ledge strictly BEHIND mirror glass!
        (-md * 0.50, 0.94),  # Front inner chrome lip
        (-md * 0.52, 1.00),  # Front bright chrome rim crown
        (-md * 0.25, 1.02),  # Widest chrome body waist
        (+md * 0.20, 0.96),  # Tapered rear housing
        (+md * 0.48, 0.78),  # Rounded rear dome edge
        (+md * 0.56, 0.35),  # Rear dome apex
    ):
        ring = []
        for k in range(segs_m):
            a = math.tau * k / segs_m
            ca, sa = math.cos(a), math.sin(a)
            ex = math.copysign(abs(ca) ** (2.0 / p_exp), ca)
            ey = math.copysign(abs(sa) ** (2.0 / p_exp), sa)
            ring.append(M_rot @ Vector((ex * rx * scale_xy, ey * ry * scale_xy, z_l)))
        shell_rings.append(ring)
    pb_ctrl.add_loft(shell_rings, T_CHROME, closed_ring=True, cap_start=False, cap_end=True)

    # Ball-joint swivel + curved chrome header suspension stalk + riveted header mounting foot!
    p_ball = M_rot @ Vector((0.0, 0.010, +md * 0.55))
    y_hdr_top = spec.y_center_deck(mz_hdr) - 0.022
    p_foot = Vector((mx_hdr, y_hdr_top, mz_hdr))
    pb_ctrl.add_sphere(p_ball, 0.0085, T_CHROME, segs=20, rings=10)
    pb_ctrl.add_curved_tube([p_ball, (mx, (p_ball.y + y_hdr_top) * 0.52, mz + 0.014), p_foot], 0.0052, T_CHROME, segs=20)
    pb_trim.add_box(p_foot, (0.046, 0.012, 0.032), T_DASH_DETAIL, bevel=0.003, segs=1, sub=UV_ANODIZED_BLK)

    # Live interior rearview mirror glass (`INT_Spiegel_M`, 28 segs = 84 indices >= 72!)
    # Seated cleanly proud at -md * 0.48 inside the OPEN front chrome bezel rim (ZERO end-cap occlusion!)
    gl_c = M_rot @ Vector((0.0, 0.0, -md * 0.48))
    mM_E, mM_I = build_superellipse_mirror_disc(
        gl_c.x, gl_c.y, gl_c.z,
        rx * 0.93, ry * 0.91, m_yaw_deg, "M", p_exp=p_exp, segs=28, pitch_deg=-3.5,
    )

    # 2. Left & Right Exterior Front-Fender Bullet Mirrors (`INT_Spiegel_L`, `INT_Spiegel_R`, 84 indices each!)
    # Exact body.py bullet pod rear opening: pod_c = mpos, pod yaw = -sx * 0.13 rad (-sx * 7.45 deg),
    # static chrome disc at dz_p = -0.049 (rx=0.034, ry=0.026), red rear rim at dz_p = -0.054!
    # Shift live mirror discs rearward to dz_p = -0.0522 (z = sz_m - 0.0518, x = sx_m + sx*0.0068) aligned
    # to the exact bullet pod plane so 100% of BOTH discs sit 3+ mm PROUD of static chrome disc & pod body!
    mirror_discs = [("M", mM_E, mM_I)]
    for slot, sx_sign, mpos in (
        ("L", +1.0, spec.MIRROR_L_POS),
        ("R", -1.0, spec.MIRROR_R_POS),
    ):
        sx_m, sy_m, sz_m = mpos
        pod_yaw_rad = -sx_sign * 0.13
        pod_yaw_deg = math.degrees(pod_yaw_rad)  # -7.45 deg for L, +7.45 deg for R -> matches exact body.py bullet rim!
        cyw, syw = math.cos(pod_yaw_rad), math.sin(pod_yaw_rad)
        dz_gl = -0.0522
        gx_m = sx_m + dz_gl * syw
        gy_m = sy_m
        gz_m = sz_m + dz_gl * cyw
        # Slim oval chrome inner gasket bezel flush around the live bullet glass
        r_x, r_y = 0.0342, 0.0262
        b_rings = []
        for (zl_b, sc_b) in ((+0.003, 1.07), (-0.0015, 1.07), (-0.003, 1.00), (+0.001, 0.96)):
            ring_b = []
            for k in range(28):
                ang = math.tau * k / 28
                lx = r_x * sc_b * math.cos(ang)
                ly = r_y * sc_b * math.sin(ang)
                ring_b.append((
                    gx_m + lx * cyw + zl_b * syw,
                    gy_m + ly,
                    gz_m - lx * syw + zl_b * cyw,
                ))
            b_rings.append(ring_b)
        pb_ctrl.add_loft(b_rings, T_CHROME, closed_ring=True, cap_start=False, cap_end=False)
        mE, mI = build_superellipse_mirror_disc(
            gx_m, gy_m, gz_m - 0.0006, r_x * 0.97, r_y * 0.97, pod_yaw_deg, slot,
            p_exp=2.0, segs=28, pitch_deg=0.0,
        )
        mirror_discs.append((slot, mE, mI))

    return mirror_discs


# ==============================================================================
# Isolated Cycles Driver-POV Proof Render (NEVER touches caller's main scene!)
# ==============================================================================
def _render_cockpit_proof(proof_path, E_final, I_final, teile, albedo_path, normal_path,
                          four_view=False):
    """Render a crisp Cycles 1024x640 driver-POV close-up audit render directly from the exported
    cockpit buffers in a clean temporary scene (caller's scene is 100% preserved)."""
    prev_scene = bpy.context.window.scene if bpy.context.window else bpy.context.scene
    tmp_scene = bpy.data.scenes.new("_F412P_CockpitProofScene")
    created_meshes = []
    created_mats = []
    created_imgs = []
    created_objs = []
    created_lights = []
    created_cams = []

    try:
        if bpy.context.window:
            bpy.context.window.scene = tmp_scene

        if cycles_utils is not None:
            dev = cycles_utils.setup_cycles(tmp_scene, samples=48, use_denoise=True, prefer_gpu=True)
        else:
            tmp_scene.render.engine = "CYCLES"
            tmp_scene.cycles.samples = 48
            tmp_scene.cycles.use_denoising = True
            dev = "CPU"

        tmp_scene.view_settings.view_transform = "AgX"
        try:
            tmp_scene.view_settings.look = "AgX - Medium High Contrast"
        except Exception:
            pass
        tmp_scene.view_settings.exposure = 0.05

        # Clean daylight sky world for realistic reflections on chrome bezels & windshield header
        world = bpy.data.worlds.new("_F412P_ProofWorld")
        if hasattr(world, "use_nodes") and not world.use_nodes:
            world.use_nodes = True
        wn = world.node_tree.nodes
        bg = wn.get("Background")
        if bg:
            bg.inputs[0].default_value = (0.14, 0.18, 0.24, 1.0)
            bg.inputs[1].default_value = 0.65
        tmp_scene.world = world

        img_alb = bpy.data.images.load(albedo_path, check_existing=False)
        img_nrm = bpy.data.images.load(normal_path, check_existing=False)
        img_nrm.colorspace_settings.name = "Non-Color"
        created_imgs.extend([img_alb, img_nrm])

        def mk_mat(name, rough, metal, is_emissive=False, is_mirror=False):
            mat = bpy.data.materials.new(name)
            if hasattr(mat, "use_nodes") and not mat.use_nodes:
                mat.use_nodes = True
            nt = mat.node_tree
            nt.nodes.clear()
            out = nt.nodes.new("ShaderNodeOutputMaterial")
            bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
            nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

            if is_mirror:
                bsdf.inputs["Base Color"].default_value = (0.76, 0.80, 0.86, 1.0)
                bsdf.inputs["Metallic"].default_value = 0.96
                bsdf.inputs["Roughness"].default_value = 0.04
                created_mats.append(mat)
                return mat

            tex_a = nt.nodes.new("ShaderNodeTexImage")
            tex_a.image = img_alb
            nt.links.new(tex_a.outputs["Color"], bsdf.inputs["Base Color"])
            bsdf.inputs["Roughness"].default_value = float(rough)
            bsdf.inputs["Metallic"].default_value = float(metal)

            if is_emissive:
                # Anti-reflective coated vintage dial glass: deep jet-black faces & crisp white numerals!
                bsdf.inputs["Roughness"].default_value = 0.45
                if "Specular IOR Level" in bsdf.inputs:
                    bsdf.inputs["Specular IOR Level"].default_value = 0.06
                if "Emission Color" in bsdf.inputs:
                    nt.links.new(tex_a.outputs["Color"], bsdf.inputs["Emission Color"])
                    bsdf.inputs["Emission Strength"].default_value = 0.22
            else:
                if "WheelCrest" in name and "Specular IOR Level" in bsdf.inputs:
                    bsdf.inputs["Specular IOR Level"].default_value = 0.20
                tex_n = nt.nodes.new("ShaderNodeTexImage")
                tex_n.image = img_nrm
                nmap = nt.nodes.new("ShaderNodeNormalMap")
                nmap.inputs["Strength"].default_value = 0.72
                nt.links.new(tex_n.outputs["Color"], nmap.inputs["Color"])
                nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

            created_mats.append(mat)
            return mat

        # Rebuild every exported part into temporary Blender scene (OmegaSim aufbau -> spec.to_bl world!)
        for t in teile:
            e0 = t["ecke0"]
            ne = t["ecken"]
            i0 = t["index0"]
            ni = t["indizes"]
            Ep = E_final[e0:e0 + ne]
            Ip = I_final[i0:i0 + ni]
            bm = bmesh.new()
            uv_l = bm.loops.layers.uv.new("UVMap")
            bvs = [bm.verts.new(spec.to_bl((float(v[0]), float(v[1]) + spec.BODEN, float(v[2])))) for v in Ep]
            for ti in range(0, len(Ip), 3):
                a, b, c = int(Ip[ti]), int(Ip[ti + 1]), int(Ip[ti + 2])
                try:
                    f = bm.faces.new((bvs[a], bvs[b], bvs[c]))
                    f.smooth = True
                    for lp, idx in zip(f.loops, (a, b, c)):
                        # OmegaSim top-down v_os -> Blender bottom-up v_bl = 1.0 - v_os!
                        lp[uv_l].uv = (float(Ep[idx, 6]), 1.0 - float(Ep[idx, 7]))
                except ValueError:
                    pass
            bm.normal_update()
            me = bpy.data.meshes.new("_pf_" + t["name"])
            bm.to_mesh(me)
            bm.free()
            created_meshes.append(me)
            ob = bpy.data.objects.new("_pf_" + t["name"], me)
            tmp_scene.collection.objects.link(ob)
            created_objs.append(ob)
            is_em = (t["rolle"] == "cockpit_emissive")
            is_mir = t["rolle"].startswith("spiegel_")
            ob.data.materials.append(mk_mat("_pfM_" + t["name"], t.get("rough", 0.5), t.get("metal", 0.1), is_em, is_mir))

        def look_at(obj, tgt_os):
            tgt_bl = spec.to_bl(tgt_os)
            obj.rotation_euler = (tgt_bl - obj.location).to_track_quat("-Z", "Y").to_euler()

        # Studio daylight through wrap-around windshield + gentle angled cabin fill (zero flat-on glare!)
        for nm, loc_os, tgt_os, energy, size_l, col_l in [
            ("_pfSun",   (0.15, 1.35, 1.25), (0.12, 0.48, 0.25), 115.0, 1.1, (1.00, 0.97, 0.93)),
            ("_pfFill",  (-0.55, 0.92, -0.15), (0.18, 0.46, 0.35), 26.0, 0.8, (0.90, 0.94, 1.00)),
            ("_pfFoot",  (0.20, 0.72, 0.02), (0.20, 0.34, 0.55),  14.0, 0.5, (1.00, 0.95, 0.88)),
        ]:
            ld = bpy.data.lights.new(nm, type="AREA")
            ld.energy = energy
            ld.size = size_l
            ld.color = col_l
            created_lights.append(ld)
            lo = bpy.data.objects.new(nm, ld)
            tmp_scene.collection.objects.link(lo)
            lo.location = spec.to_bl(loc_os)
            look_at(lo, tgt_os)
            created_objs.append(lo)

        cam_d = bpy.data.cameras.new("_pfCam")
        cam_d.clip_start = 0.02
        created_cams.append(cam_d)
        cam = bpy.data.objects.new("_pfCam", cam_d)
        tmp_scene.collection.objects.link(cam)
        tmp_scene.camera = cam
        created_objs.append(cam)

        os.makedirs(os.path.dirname(os.path.abspath(proof_path)), exist_ok=True)
        tmp_scene.render.image_settings.file_format = "PNG"

        dy_p, dz_p, _, _ = _cockpit_offsets()
        if not four_view:
            # Crisp 1024x640 GT7 Driver-POV close-up framing Prototipo wheel, VELIA dials, riveted dash,
            # wire-mesh vent, toggle switches, gated shifter & chrome interior rearview mirror!
            eye = spec.VR_EYE
            cam_d.lens = 19.0
            cam.location = spec.to_bl((eye[0] - 0.03, eye[1] + 0.025, eye[2] - 0.055))
            look_at(cam, (0.12, 0.565 + dy_p, 0.50 + dz_p))
            tmp_scene.render.resolution_x = 1024
            tmp_scene.render.resolution_y = 640
            tmp_scene.render.filepath = proof_path
            bpy.ops.render.render(write_still=True)
            print(f"  Ferrari 412P Cockpit Cycles proof (1024x640) -> {proof_path} [{dev}]")
        else:
            # 4-view reference audit sheet matching Photos 1, 2, 3, 4!
            shots = [
                # 1. Exact Driver Eye POV (wheel, VELIA gauges, vent, switches, mirror!)
                ((spec.VR_EYE[0] - 0.03, spec.VR_EYE[1] + 0.025, spec.VR_EYE[2] - 0.055), (0.12, 0.565 + dy_p, 0.50 + dz_p), 19.0),
                # 2. Photo 1 Angle: Cabin open-door high view showing crimson corduroy seats, 4-pt harnesses, shifter & sills!
                ((0.46, 0.84 + dy_p, 0.34), (-0.08, 0.25 + dy_p, -0.16), 19.0),
                # 3. Photo 2 Angle: Close-up wheel, VELIA tach/speedo, wire-mesh vent, drilled 3x3 pedals & gated shifter!
                ((0.52, 0.65 + dy_p, -0.08), (0.12, 0.45 + dy_p, 0.42 + dz_p), 26.0),
                # 4. Photo 3 Angle: Close-up crinkle-black riveted dash, 6 toggle switches + labels, ACQUA/BENZINA & vent!
                ((-0.34, 0.63 + dy_p, 0.05), (-0.02, 0.49 + dy_p, 0.48 + dz_p), 28.0),
            ]
            imgs = []
            tmp_scene.render.resolution_x = 640
            tmp_scene.render.resolution_y = 400
            for idx, (loc_os, tgt_os, lens) in enumerate(shots):
                cam_d.lens = lens
                cam.location = spec.to_bl(loc_os)
                look_at(cam, tgt_os)
                tp = os.path.join(tempfile.gettempdir(), f"f412p_ck_{idx}.png")
                tmp_scene.render.filepath = tp
                bpy.ops.render.render(write_still=True)
                imgs.append(Image.open(tp).convert("RGB"))
                try:
                    os.remove(tp)
                except OSError:
                    pass
            sheet = Image.new("RGB", (1280, 800), (12, 14, 18))
            sheet.paste(imgs[0], (0, 0))
            sheet.paste(imgs[1], (640, 0))
            sheet.paste(imgs[2], (0, 400))
            sheet.paste(imgs[3], (640, 400))
            sheet.save(proof_path)
            print(f"  Ferrari 412P Cockpit 4-View Audit Sheet (1280x800) -> {proof_path} [{dev}]")

    finally:
        if bpy.context.window and prev_scene is not None:
            bpy.context.window.scene = prev_scene
        for ob in created_objs:
            try:
                bpy.data.objects.remove(ob, do_unlink=True)
            except Exception:
                pass
        for me in created_meshes:
            try:
                bpy.data.meshes.remove(me, do_unlink=True)
            except Exception:
                pass
        for ma in created_mats:
            try:
                bpy.data.materials.remove(ma, do_unlink=True)
            except Exception:
                pass
        for im in created_imgs:
            try:
                bpy.data.images.remove(im, do_unlink=True)
            except Exception:
                pass
        for li in created_lights:
            try:
                bpy.data.lights.remove(li, do_unlink=True)
            except Exception:
                pass
        for ca in created_cams:
            try:
                bpy.data.cameras.remove(ca, do_unlink=True)
            except Exception:
                pass
        try:
            if tmp_scene.world:
                bpy.data.worlds.remove(tmp_scene.world, do_unlink=True)
            bpy.data.scenes.remove(tmp_scene, do_unlink=True)
        except Exception:
            pass


# ==============================================================================
# Public Entrypoint
# ==============================================================================
def build_and_export_cockpit(out_dir=None, render_proof_path=None, skip_atlas=False) -> dict:
    """Builds the dedicated GT7-grade 1967 Ferrari 412P AAA VR 3D Cockpit:
    1. Generates dedicated 2048x2048 PBR albedo (cockpit_atlas.webp) & normal map (cockpit_atlas_n.webp) unless skip_atlas=True
    2. Models every 3D cockpit component in Blender 5.3 in exact OmegaSim aufbau-local coordinates
    3. Exports k16 quantized cockpit.bin & cockpit.json
    4. Optionally renders a crisp Cycles 1024x640 driver-POV proof image
    Returns summary dict (vr_eye, lenkrad, spiegel, ecken, indizes)."""
    if out_dir is None:
        out_dir = spec.OUT_DIR
    os.makedirs(out_dir, exist_ok=True)

    # 1. Generate or reuse bespoke 2048x2048 PBR Albedo & Normal Atlases
    albedo_path = os.path.join(out_dir, spec.TEX_FILES["cockpit_atlas"])
    normal_path = os.path.join(out_dir, spec.TEX_FILES["cockpit_atlas_n"])
    if not (skip_atlas and os.path.isfile(albedo_path) and os.path.isfile(normal_path)):
        albedo_path, normal_path = generate_cockpit_atlases(out_dir)

    atlas_rel = "img/autos/ferrari412p/" + spec.TEX_FILES["cockpit_atlas"]
    atlas_n_rel = "img/autos/ferrari412p/" + spec.TEX_FILES["cockpit_atlas_n"]

    # 2. Construct every 3D cockpit sub-assembly in world coords (exported with y_shift = -BODEN!)
    pb_alu    = CockpitPart("INT_F412P_Monocoque", rough=0.42, metal=0.76, sharp_deg=48.0)
    pb_trim   = CockpitPart("INT_F412P_Sills_Trim", rough=0.60, metal=0.05, sharp_deg=54.0)
    pb_dash   = CockpitPart("INT_F412P_Dash", rough=0.86, metal=0.06, sharp_deg=46.0)
    # NO static `tex` override on INT_LiveDash -> enables vfCockpitInstrTex live animated analog gauges!
    pb_live   = CockpitPart("INT_LiveDash", rolle="cockpit_emissive", rough=0.14, metal=0.02,
                            tex=None, open_driver_facing=True)
    pb_ctrl   = CockpitPart("INT_F412P_Controls", rough=0.16, metal=0.92, sharp_deg=48.0)
    pb_acc    = CockpitPart("INT_F412P_Accents", rough=0.28, metal=0.12, sharp_deg=50.0)
    pb_seat   = CockpitPart("INT_F412P_Seats", rough=0.88, metal=0.02, sharp_deg=56.0)
    pb_harn   = CockpitPart("INT_F412P_Harness", rough=0.78, metal=0.12, sharp_deg=50.0)
    pb_sw_rim = CockpitPart("INT_F412P_WheelRim", gruppe="lenkrad", rolle="cockpit", rough=0.58, metal=0.04)
    pb_sw_spk = CockpitPart("INT_F412P_WheelSpokes", gruppe="lenkrad", rolle="cockpit", rough=0.62, metal=0.18, sharp_deg=44.0)
    pb_sw_hub = CockpitPart("INT_F412P_WheelHub", gruppe="lenkrad", rolle="cockpit", rough=0.20, metal=0.88, sharp_deg=48.0)
    pb_sw_cr  = CockpitPart("INT_F412P_WheelCrest", gruppe="lenkrad", rolle="cockpit", rough=0.32, metal=0.00)

    _build_monocoque_and_canopy(pb_alu, pb_trim, pb_ctrl)
    _build_dashboard_gauges_and_switches(pb_dash, pb_live, pb_ctrl, pb_acc, pb_alu)
    _build_shifter_pedals_column_and_extinguisher(pb_ctrl, pb_acc, pb_alu, pb_trim)
    _build_corduroy_seats_and_harnesses(pb_seat, pb_harn, pb_ctrl, pb_trim)
    _build_prototipo_steering_wheel(pb_sw_rim, pb_sw_spk, pb_sw_hub, pb_sw_cr)
    mirror_discs = _build_interior_mirror_and_side_bezels(pb_ctrl, pb_trim)

    # 3. Pack all parts into k16 quantized cockpit.bin + cockpit.json
    teile = []
    all_E = []
    all_I = []

    def push(name, gruppe, rolle, E_p, I_p, rough, metal, tex=None):
        if len(E_p) == 0 or len(I_p) == 0:
            return
        assert len(E_p) < 65536, f"{name}: exceeds uint16 vertex limit ({len(E_p)})"
        e0 = sum(len(x) for x in all_E)
        i0 = sum(len(x) for x in all_I)
        all_E.append(E_p.astype(np.float32))
        all_I.append(I_p.astype(np.uint16))
        entry = {
            "name": name,
            "gruppe": gruppe,
            "rolle": rolle,
            "ecke0": int(e0),
            "ecken": int(len(E_p)),
            "index0": int(i0),
            "indizes": int(len(I_p)),
            "rough": round(float(rough), 3),
            "metal": round(float(metal), 3),
        }
        if tex:
            entry["tex"] = tex
        teile.append(entry)

    for pb in (pb_alu, pb_trim, pb_dash, pb_live, pb_ctrl, pb_acc, pb_seat, pb_harn):
        Ep, Ip = pb.finalize_to_arrays(y_shift=-spec.BODEN)
        push(pb.name, pb.gruppe, pb.rolle, Ep, Ip, pb.rough, pb.metal, pb.tex)

    # 3 live mirror discs (L, R, M — each 28 segs = 84 indices >= 72!)
    slot_order = {"L": 0, "R": 1, "M": 2}
    for slot, mE, mI in sorted(mirror_discs, key=lambda x: slot_order[x[0]]):
        assert len(mI) >= 72, f"Mirror {slot} has too few indices: {len(mI)}"
        push(f"INT_Spiegel_{slot}", "fest", f"spiegel_{slot.lower()}", mE, mI, 0.04, 0.92)

    for pb in (pb_sw_rim, pb_sw_spk, pb_sw_hub, pb_sw_cr):
        Ep, Ip = pb.finalize_to_arrays(y_shift=-spec.BODEN)
        push(pb.name, pb.gruppe, pb.rolle, Ep, Ip, pb.rough, pb.metal, pb.tex)

    E_final = np.vstack(all_E).astype(np.float32)
    I_final = np.concatenate(all_I).astype(np.uint16)
    assert np.all(np.isfinite(E_final)), "Non-finite vertex detected in Ferrari 412P cockpit!"

    # Aufbau-local VR eye (+2.4 cm Y boost) & steering wheel pivot (-1.5 cm Y drop) for 100% clear dial sightline!
    vr_eye_local = [
        round(float(spec.VR_EYE[0]), 4),
        round(float(spec.VR_EYE[1] + VR_EYE_Y_BOOST - spec.BODEN), 4),
        round(float(spec.VR_EYE[2]), 4),
    ]
    lenkrad_meta = {
        "pivot": [
            round(float(spec.WHEEL_PIVOT[0]), 4),
            round(float(spec.WHEEL_PIVOT[1] + WHEEL_Y_DROP - spec.BODEN), 4),
            round(float(spec.WHEEL_PIVOT[2]), 4),
        ],
        "tilt_deg": round(float(spec.WHEEL_TILT_DEG), 2),
        "faktor": 2.6,
    }
    # Virtual mirror camera positions in OmegaSim road-ground world height
    spiegel_meta = {
        "L": {
            "pos": [round(spec.MIRROR_L_POS[0] + 0.032, 3), round(spec.MIRROR_L_POS[1], 3), round(spec.MIRROR_L_POS[2] - 0.052, 3)],
            "yaw": 14.0,
        },
        "R": {
            "pos": [round(spec.MIRROR_R_POS[0] - 0.032, 3), round(spec.MIRROR_R_POS[1], 3), round(spec.MIRROR_R_POS[2] - 0.052, 3)],
            "yaw": -14.0,
        },
        "M": {
            "pos": [0.0, round(spec.CAR_HEIGHT - 0.050, 3), round(spec.Z_TAIL + 0.020, 3)],
            "yaw": 0.0,
        },
    }

    cj_base = {
        "version": 2,
        "style": "gt7_classic_ferrari412p",
        "atlas": atlas_rel,
        "atlas_n": atlas_n_rel,
        "vr_eye": vr_eye_local,
        "cockpitFov": 66,
        "cockpitAusblenden": ["INT_Shell"],
        "hide_old_interior": True,
        "lenkrad": lenkrad_meta,
        "spiegel": spiegel_meta,
        "ecken": int(len(E_final)),
        "indizes": int(len(I_final)),
        "teile": teile,
    }

    meta_k16, bin_bytes = bin_kompakt.packen(cj_base, E_final, I_final)
    meta_k16.pop("schritt", None)
    assert len(bin_bytes) == meta_k16["indexAb"] + meta_k16["indizes"] * 2
    _, E_chk, I_chk = bin_kompakt.lesen_aus(meta_k16, bin_bytes)
    assert np.array_equal(I_chk, I_final), "k16 index roundtrip mismatch!"
    assert np.max(np.abs(E_chk[:, :3] - E_final[:, :3])) <= max(meta_k16["quant"]["pos"][3:]) * 0.51 + 1e-5

    bin_path = os.path.join(out_dir, "cockpit.bin")
    json_path = os.path.join(out_dir, "cockpit.json")
    with open(bin_path, "wb") as f:
        f.write(bin_bytes)
    with io.open(json_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_k16, f, ensure_ascii=False, indent=1)

    print(
        f"FERRARI412P_COCKPIT: verts={len(E_final)} tris={len(I_final)//3} "
        f"bin={len(bin_bytes)/1024:.1f}KB parts={len(teile)} "
        f"eye={vr_eye_local} pivot={lenkrad_meta['pivot']}"
    )

    # 4. Optional Cycles proof render
    if render_proof_path:
        _render_cockpit_proof(render_proof_path, E_final, I_final, teile, albedo_path, normal_path, four_view=False)

    return {
        "vr_eye": vr_eye_local,
        "lenkrad": lenkrad_meta,
        "spiegel": spiegel_meta,
        "ecken": int(len(E_final)),
        "indizes": int(len(I_final)),
        "bin_bytes": int(len(bin_bytes)),
        "atlas": atlas_rel,
        "atlas_n": atlas_n_rel,
        "teile": [{"name": t["name"], "gruppe": t["gruppe"], "rolle": t["rolle"], "indizes": t["indizes"]} for t in teile],
    }


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    proof = None
    four_view_path = None
    skip_atlas = "--skip-atlas" in argv
    for i, a in enumerate(argv):
        if a == "--proof" and i + 1 < len(argv):
            proof = argv[i + 1]
        elif a == "--four-view" and i + 1 < len(argv):
            four_view_path = argv[i + 1]

    res = build_and_export_cockpit(render_proof_path=proof, skip_atlas=skip_atlas)
    if four_view_path:
        # Render 4-view audit sheet directly from exported k16 buffers
        out_d = spec.OUT_DIR
        meta_r, E_r, I_r = bin_kompakt.lesen(os.path.join(out_d, "cockpit.json"), os.path.join(out_d, "cockpit.bin"))
        _render_cockpit_proof(
            four_view_path, E_r, I_r, meta_r["teile"],
            os.path.join(out_d, spec.TEX_FILES["cockpit_atlas"]),
            os.path.join(out_d, spec.TEX_FILES["cockpit_atlas_n"]),
            four_view=True,
        )
    print(json.dumps(res, indent=1))
