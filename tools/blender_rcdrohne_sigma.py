#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""AAA / Film-Reference Blender 5.3 generator for the "Sigma" Foldable HD-Camera
Quadcopter (`rcdrohne_sigma`, inspired by the SYMA Z3 Profi) in OmegaSim.

Exports:
  - img/autos/rcdrohne_sigma/auto.bin           (float32 <8f verts + uint16 <H indices)
  - img/autos/rcdrohne_sigma/auto.json          (OmegaSim metadata, helikopter/drohne/drohneSigma, quadRotoren)
  - img/autos/rcdrohne_sigma/cockpit.bin        (k16-packed subtle front HD-camera optical visor frame)
  - img/autos/rcdrohne_sigma/cockpit.json       (OmegaSim v2 cockpit metadata, vr_eye, k16 quant)
  - img/autos/rcdrohne_sigma/sigma_body.webp    (2048x2048 sculpted charcoal fuselage & orange markings)
  - img/autos/rcdrohne_sigma/sigma_detail.webp  (1024x1024 arms, motor pods, guards, orange power button, cam)
  - img/autos/rcdrohne_sigma/sigma_prop.webp    (512x512 matte-black wide 2-blade prop & chrome hub cap)
  - img/autos/rcdrohne_sigma/sigma_disk.webp    (512x512 RGBA translucent 2-blade motion-blur rotor disk)
  - img/autos/rcdrohne_sigma/sigma_glas.webp    (256x256 AR-coated dark optical camera glass)
  - img/autos/rcdrohne_sigma/sigma_cockpit.webp (512x512 HD-camera visor frame texture)
  - img/autos/rcdrohne_sigma/vorschau.webp      (640x360 Cycles 3/4 hero on OmegaSim studio gradient)
  - img/autos/rcdrohne_sigma/LIZENZ.txt
  - <proof_dir>/01_hero_3_4.png                 (1280x720 Cycles 3/4 hero matching reference angle)
  - <proof_dir>/02_top_orthographic.png         (1024x1024 Cycles top orthographic symmetry/clearance proof)
  - <proof_dir>/03_front_camera_closeup.png     (1280x720 Cycles macro front nose/camera/hinge proof)
  - <proof_dir>/04_side_profile.png             (1280x720 Cycles side profile & ground contact proof)
  - <proof_dir>/05_cockpit_onboard.png          (960x540 Cycles onboard HD-camera cockpit proof)

Coordinate contract (determinant +1, preserves winding and normals):
  App (+X left, +Y up, +Z front) <-> Blender (-X right, +Y front, +Z up)
    bl  = (-ax, az, ay)
    app = (-bx, bz, by)
    v_app = 1.0 - v_bl

Usage:
  blender --background --python tools/blender_rcdrohne_sigma.py -- [proof_dir]
"""
import json
import math
import os
import sys
import tempfile

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
for _p in (os.path.join(HERE, "blender"), HERE):
    if _p not in sys.path:
        sys.path.insert(0, _p)

import bin_kompakt
import cycles_utils
import vorschau_bilder

OUT_DIR = os.path.join(REPO, "img", "autos", "rcdrohne_sigma")
PROOF_DIR = None
if "--" in sys.argv:
    _args = sys.argv[sys.argv.index("--") + 1:]
    if _args:
        PROOF_DIR = _args[0]

# --- Exact Geometry & Rotor Pivot Contract (App meters, ~2.84m span w/ guards) ---
# Order: FL (+X,+Z CW), FR (-X,+Z CCW), RL (+X,-Z CCW), RR (-X,-Z CW)
# Front arms sweep wider & slightly forward (~28 deg), rear arms sweep sleeker back (~44 deg)
# matching the authentic foldable SYMA Z3 Profi X-stance!
MOTOR_SPEC = [
    # tag, mx,   mz,    spinDir, hinge_x, hinge_z, root_x, root_z, is_front
    ("FL",  0.86,  0.69,  1,  0.43,  0.46,  0.17,  0.32, True),
    ("FR", -0.86,  0.69, -1, -0.43,  0.46, -0.17,  0.32, True),
    ("RL",  0.77, -0.73, -1,  0.39, -0.36,  0.18, -0.18, False),
    ("RR", -0.77, -0.73,  1, -0.39, -0.36, -0.18, -0.18, False),
]

POD_FOOT_Y = 0.000      # Exact ground contact (unten = 0.0)
POD_BOT_Y = 0.108       # Bottom of motor pod drum above compact stubby landing foot
POD_TOP_Y = 0.246       # Shoulder of cylindrical motor pod
POD_DOME_Y = 0.274      # Top of rounded motor pod cap
PROP_PIVOT_Y = 0.332    # Propeller rotation plane (well above fuselage & guards!)
PROP_DISK_Y = 0.338     # Translucent motion-blur disk height
PROP_R = 0.560          # Wide 2-blade propeller sweep radius
GUARD_R = 0.654         # Outer loop inner clearance > PROP_R + 0.086 m (zero intersection!)

# Front HD camera & Cockpit VR eye
CAM_CENTER = (0.0, 0.134, 0.578)
CAM_PITCH_DEG = -4.0
VR_EYE = (0.0, 0.132, 0.692)
COCKPIT_FOV_DEG = 74
COCKPIT_PITCH_DEG = -4

MAX_VERTS_PER_PART = 65535

# Top-down UV bounds for sigma_body.webp (upper 72% of 2048x2048)
BODY_UV_X_MIN, BODY_UV_X_MAX = -0.60, 0.60
BODY_UV_Z_MIN, BODY_UV_Z_MAX = -0.70, 0.72
BODY_UV_V_SPLIT = 0.72

# Structured detail atlas rectangles in PIL top-down normalized coordinates (u0, v0, u1, v1)
DETAIL_RECTS = {
    "arm_grey":     (0.000, 0.000, 0.250, 0.250),
    "dark_abs":     (0.250, 0.000, 0.500, 0.250),
    "orange_btn":   (0.500, 0.000, 0.750, 0.250),
    "chrome_metal": (0.750, 0.000, 1.000, 0.250),
    "motor_vents":  (0.000, 0.250, 0.500, 0.500),
    "cam_barrel":   (0.500, 0.250, 1.000, 0.500),
    "guard_black":  (0.000, 0.500, 0.500, 0.750),
    "arm_seam":     (0.500, 0.500, 1.000, 0.750),
    "led_green":    (0.000, 0.750, 0.250, 1.000),
    "led_red":      (0.250, 0.750, 0.500, 1.000),
    "led_amber":    (0.500, 0.750, 0.750, 1.000),
    "belly_sensor": (0.750, 0.750, 1.000, 1.000),
}


def to_bl(p):
    """App (+X left, +Y up, +Z front) -> Blender (-X right, +Y front, +Z up)."""
    return Vector((-float(p[0]), float(p[2]), float(p[1])))


def to_app(v):
    """Blender -> App."""
    return (-float(v.x), float(v.z), float(v.y))


def uv_bl_from_pil(u_pil, v_pil):
    return (float(u_pil), 1.0 - float(v_pil))


def _rect_inner(rect, pad=0.018):
    u0, v0, u1, v1 = rect
    du = (u1 - u0) * pad
    dv = (v1 - v0) * pad
    return (u0 + du, v0 + dv, u1 - du, v1 - dv)


def _fbm(h, w, freqs=(8, 24, 64), seed=23):
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    amp, tot = 0.5, 0.0
    yy = np.arange(h, dtype=np.float32)
    xx = np.arange(w, dtype=np.float32)
    for f in freqs:
        g = rng.random((f, f), dtype=np.float32)
        fy, fx = yy * (f / h), xx * (f / w)
        yi, xi = np.floor(fy).astype(np.int32), np.floor(fx).astype(np.int32)
        ty, tx = fy - yi, fx - xi
        sy, sx = ty * ty * (3.0 - 2.0 * ty), tx * tx * (3.0 - 2.0 * tx)
        y0, y1 = yi % f, (yi + 1) % f
        x0, x1 = xi % f, (xi + 1) % f
        a = g[np.ix_(y0, x0)] + (g[np.ix_(y0, x1)] - g[np.ix_(y0, x0)]) * sx[None, :]
        b = g[np.ix_(y1, x0)] + (g[np.ix_(y1, x1)] - g[np.ix_(y1, x0)]) * sx[None, :]
        acc += (a + (b - a) * sy[:, None]) * amp
        tot += amp
        amp *= 0.5
    return acc / max(tot, 1e-6)


def _height_to_normal(height, strength=2.6):
    dx = np.gradient(height, axis=1)
    dy = np.gradient(height, axis=0)
    nx, ny, nz = -dx * strength, dy * strength, np.ones_like(height)
    inv_l = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    rgb = np.stack([nx * inv_l * 0.5 + 0.5, ny * inv_l * 0.5 + 0.5, nz * inv_l * 0.5 + 0.5], axis=-1)
    return np.clip(rgb * 255.0, 0, 255).astype(np.uint8)


def _load_font(size, bold=True):
    paths = (
        r"C:\Windows\Fonts\arialbd.ttf",
        r"C:\Windows\Fonts\segoeuib.ttf",
        r"C:\Windows\Fonts\bahnschrift.ttf",
        r"C:\Windows\Fonts\calibrib.ttf",
    ) if bold else (
        r"C:\Windows\Fonts\segoeui.ttf",
        r"C:\Windows\Fonts\arial.ttf",
    )
    for fp in paths:
        if os.path.isfile(fp):
            try:
                return ImageFont.truetype(fp, size)
            except Exception:
                pass
    return ImageFont.load_default()


def _body_top_uv(x_app, z_app):
    """Map App (x, z) -> PIL normalized (u, v_top) inside top region [0..1] x [0..BODY_UV_V_SPLIT].
    In top view with nose (+Z) UP and drone-left (+X) LEFT:
      u = 0 at +X_MAX (left), u = 1 at -X_MAX (right)
      v = 0 at +Z_MAX (nose/top), v = BODY_UV_V_SPLIT at Z_MIN (tail/bottom)
    """
    u = (BODY_UV_X_MAX - x_app) / (BODY_UV_X_MAX - BODY_UV_X_MIN)
    v = (BODY_UV_Z_MAX - z_app) / (BODY_UV_Z_MAX - BODY_UV_Z_MIN) * BODY_UV_V_SPLIT
    return max(0.002, min(0.998, u)), max(0.002, min(BODY_UV_V_SPLIT - 0.004, v))


def _body_px(x_app, z_app, W, H):
    u, v = _body_top_uv(x_app, z_app)
    return u * W, v * H


def _draw_rotated_text(base_img, cx, cy, text, font, fill, angle_deg=0.0, tracking=0):
    """Draw anti-aliased crisp text centered at (cx, cy) with optional letter spacing & rotation."""
    # Measure with tracking
    tmp = ImageDraw.Draw(base_img)
    widths = []
    max_h = 0
    for ch in text:
        bb = tmp.textbbox((0, 0), ch, font=font)
        widths.append(bb[2] - bb[0])
        max_h = max(max_h, bb[3] - bb[1])
    tot_w = sum(widths) + tracking * max(0, len(text) - 1)
    pad = int(max(tot_w, max_h) * 0.45) + 24
    cw, ch_im = int(tot_w + pad * 2), int(max_h + pad * 2)
    txt_im = Image.new("RGBA", (cw, ch_im), (0, 0, 0, 0))
    td = ImageDraw.Draw(txt_im)
    x_cur = pad
    # Use common baseline via full-string bbox offset
    bb_full = td.textbbox((0, 0), text, font=font)
    y_draw = pad - bb_full[1]
    for i, ch in enumerate(text):
        td.text((x_cur, y_draw), ch, font=font, fill=fill + (255,))
        x_cur += widths[i] + tracking
    if abs(angle_deg) > 1e-3:
        txt_im = txt_im.rotate(angle_deg, resample=Image.BICUBIC, expand=True)
    rw, rh = txt_im.size
    base_img.alpha_composite(txt_im, (int(round(cx - rw * 0.5)), int(round(cy - rh * 0.5))))


def _draw_stylized_sigma_s(base_img, cx, cy, scale, fill, angle_deg=0.0):
    """Draw the crisp futuristic angled 'S' accent emblem matching the photo's rear-wing S badge."""
    sz = int(round(scale * 2.4))
    im = Image.new("RGBA", (sz, sz), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    m = sz * 0.5
    w = scale * 0.48
    h = scale * 0.58
    t = max(3, int(round(scale * 0.16)))
    col = fill + (255,)
    # Bold geometric segmented tech-S (upper hook, diagonal core, lower hook)
    # Top bar
    d.polygon([
        (m - w * 0.72, m - h), (m + w * 0.95, m - h),
        (m + w * 0.78, m - h + t), (m - w * 0.88, m - h + t),
    ], fill=col)
    # Upper-left vertical leg
    d.polygon([
        (m - w * 0.88, m - h + t), (m - w * 0.55, m - h + t),
        (m - w * 0.55, m - t * 0.45), (m - w * 0.88, m - t * 0.45),
    ], fill=col)
    # Center bar
    d.polygon([
        (m - w * 0.88, m - t * 0.52), (m + w * 0.88, m - t * 0.52),
        (m + w * 0.88, m + t * 0.52), (m - w * 0.88, m + t * 0.52),
    ], fill=col)
    # Lower-right vertical leg
    d.polygon([
        (m + w * 0.55, m + t * 0.45), (m + w * 0.88, m + t * 0.45),
        (m + w * 0.88, m + h - t), (m + w * 0.55, m + h - t),
    ], fill=col)
    # Bottom bar
    d.polygon([
        (m - w * 0.78, m + h - t), (m + w * 0.88, m + h - t),
        (m + w * 0.72, m + h), (m - w * 0.95, m + h),
    ], fill=col)
    if abs(angle_deg) > 1e-3:
        im = im.rotate(angle_deg, resample=Image.BICUBIC, expand=True)
    rw, rh = im.size
    base_img.alpha_composite(im, (int(round(cx - rw * 0.5)), int(round(cy - rh * 0.5))))


def generate_textures(tex_dir):
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(tex_dir, exist_ok=True)
    out = {}

    def save_pbr(key, webp_name, rgb, rough, metal, height, q=88, nstr=2.6, max_web=None):
        img_alb = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), "RGB")
        alb_p = os.path.join(tex_dir, f"{key}_alb.png")
        rgh_p = os.path.join(tex_dir, f"{key}_rgh.png")
        met_p = os.path.join(tex_dir, f"{key}_met.png")
        nrm_p = os.path.join(tex_dir, f"{key}_nrm.png")
        img_alb.save(alb_p)
        Image.fromarray(np.clip(rough * 255.0, 0, 255).astype(np.uint8), "L").save(rgh_p)
        Image.fromarray(np.clip(metal * 255.0, 0, 255).astype(np.uint8), "L").save(met_p)
        Image.fromarray(_height_to_normal(height, nstr), "RGB").save(nrm_p)
        if webp_name:
            cycles_utils.save_webp(img_alb, os.path.join(OUT_DIR, webp_name), quality=q, alpha=False, max_size=max_web)
        out[key] = {"alb": alb_p, "rgh": rgh_p, "met": met_p, "nrm": nrm_p}

    # =========================================================================
    # 1. sigma_body.webp (2048x2048): Sculpted Two-Tone Charcoal ABS Canopy,
    #    Satin Gunmetal Front Arm Roots, Perforated Dot Grids, Slanted Louvers,
    #    Crisp Vivid Orange SIGMA / PROFI / Z3 / S Markings & Belly/Side Panels!
    # =========================================================================
    BW, BH = 2048, 2048
    split_y = int(round(BH * BODY_UV_V_SPLIT))
    micro = _fbm(BH, BW, (16, 48, 128), seed=31)
    fine = _fbm(BH, BW, (32, 96, 256), seed=73)

    # Base: medium-dark satin gunmetal charcoal (shows on fixed front arm roots & lower shoulders)
    b_alb = np.zeros((BH, BW, 3), dtype=np.float32)
    b_alb[:, :, 0] = 48.0 + 5.5 * micro + 2.5 * fine
    b_alb[:, :, 1] = 50.0 + 5.5 * micro + 2.5 * fine
    b_alb[:, :, 2] = 54.0 + 6.0 * micro + 2.5 * fine
    b_rgh = np.full((BH, BW), 0.48, dtype=np.float32) + 0.05 * micro
    b_met = np.full((BH, BW), 0.05, dtype=np.float32)
    b_hgt = np.full((BH, BW), 0.50, dtype=np.float32) + 0.04 * fine

    # Build top-down mask for the sleek darker satin-anthracite central canopy + rear winged shoulders!
    canopy_mask_im = Image.new("L", (BW, BH), 0)
    cmd = ImageDraw.Draw(canopy_mask_im)
    # Exact symmetric contour of the darker upper canopy matching ref_crop_body.png:
    # Narrow sculpted nose hood -> gentle waist -> flares wide into the two rear winged shoulders!
    canopy_right_pts = [
        (0.00,  0.70),
        (0.115, 0.68),
        (0.145, 0.56),
        (0.155, 0.36),
        (0.185, 0.16),
        (0.245, 0.00),
        (0.360, -0.14),
        (0.475, -0.28),
        (0.455, -0.42),
        (0.355, -0.45),
        (0.220, -0.43),
        (0.155, -0.52),
        (0.110, -0.60),
        (0.00,  -0.61),
    ]
    canopy_poly_px = [_body_px(x, z, BW, BH) for (x, z) in canopy_right_pts]
    canopy_poly_px += [_body_px(-x, z, BW, BH) for (x, z) in reversed(canopy_right_pts[1:-1])]
    cmd.polygon(canopy_poly_px, fill=255)
    # Soft feather 4 px for crisp molded edge transition
    canopy_mask_blur = canopy_mask_im.filter(ImageFilter.GaussianBlur(3.5))
    cm = np.asarray(canopy_mask_blur, dtype=np.float32) / 255.0

    # Deep rich stealth anthracite-charcoal canopy (RGB ~(23, 25, 28), smooth satin roughness ~0.31)
    dark_r = 22.0 + 4.0 * micro + 1.8 * fine
    dark_g = 24.0 + 4.0 * micro + 1.8 * fine
    dark_b = 27.0 + 4.5 * micro + 2.0 * fine
    b_alb[:, :, 0] = b_alb[:, :, 0] * (1.0 - cm) + dark_r * cm
    b_alb[:, :, 1] = b_alb[:, :, 1] * (1.0 - cm) + dark_g * cm
    b_alb[:, :, 2] = b_alb[:, :, 2] * (1.0 - cm) + dark_b * cm
    b_rgh = b_rgh * (1.0 - cm) + (0.31 + 0.04 * micro) * cm
    b_met = b_met * (1.0 - cm) + 0.06 * cm
    b_hgt = b_hgt + 0.08 * cm

    # Subtle rear removable battery cartridge cap (slightly lighter gunmetal contrast at tail)
    bat_im = Image.new("L", (BW, BH), 0)
    bd = ImageDraw.Draw(bat_im)
    p0 = _body_px(0.145, -0.47, BW, BH)
    p1 = _body_px(-0.145, -0.68, BW, BH)
    bd.rounded_rectangle([p0[0], p0[1], p1[0], p1[1]], radius=36, fill=255)
    bm_arr = np.asarray(bat_im.filter(ImageFilter.GaussianBlur(2.0)), dtype=np.float32) / 255.0
    b_alb[:, :, 0] = b_alb[:, :, 0] * (1.0 - bm_arr) + (34.0 + 4.0 * micro) * bm_arr
    b_alb[:, :, 1] = b_alb[:, :, 1] * (1.0 - bm_arr) + (36.0 + 4.0 * micro) * bm_arr
    b_alb[:, :, 2] = b_alb[:, :, 2] * (1.0 - bm_arr) + (40.0 + 4.5 * micro) * bm_arr

    # Composite crisp vector graphics, perforated dot grids, louvers, seams & orange livery onto RGBA overlay
    body_pil = Image.fromarray(np.clip(b_alb, 0, 255).astype(np.uint8), "RGB").convert("RGBA")
    ov = Image.new("RGBA", (BW, BH), (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    hgt_im = Image.fromarray(np.clip(b_hgt * 255.0, 0, 255).astype(np.uint8), "L")
    hd = ImageDraw.Draw(hgt_im)
    rgh_im = Image.fromarray(np.clip(b_rgh * 255.0, 0, 255).astype(np.uint8), "L")
    rd = ImageDraw.Draw(rgh_im)

    # Subtle dark panel parting groove along canopy border
    for i in range(len(canopy_poly_px)):
        pa = canopy_poly_px[i]
        pb = canopy_poly_px[(i + 1) % len(canopy_poly_px)]
        od.line([pa, pb], fill=(18, 20, 24, 155), width=5)
        hd.line([pa, pb], fill=70, width=5)

    # Rear battery door seam line
    od.rounded_rectangle([p0[0], p0[1], p1[0], p1[1]], radius=36, outline=(16, 18, 22, 210), width=5)
    hd.rounded_rectangle([p0[0], p0[1], p1[0], p1[1]], radius=36, outline=55, width=6)

    # Subtle dark recessed shadow ring around center power button pocket
    bp0 = _body_px(0.062, 0.082, BW, BH)
    bp1 = _body_px(-0.062, -0.122, BW, BH)
    od.rounded_rectangle([bp0[0], bp0[1], bp1[0], bp1[1]], radius=44, fill=(14, 16, 20, 230), outline=(28, 30, 35, 220), width=6)
    hd.rounded_rectangle([bp0[0], bp0[1], bp1[0], bp1[1]], radius=44, fill=40)

    # Perforated cooling dot grids on BOTH front fixed arm roots (signature detail from ref_crop_body.png!)
    for sgn in (1.0, -1.0):
        # Arm direction unit vector from root to hinge
        ax_d, az_d = sgn * 0.880, 0.475
        px_d, pz_d = -sgn * 0.475, 0.880
        # Center of front arm root top deck
        rcx, rcz = sgn * 0.305, 0.392
        # Main 3x5 dark round cooling holes + outer fine micro-dimples (matching photo's diamond/cross cluster!)
        for iu in range(-3, 4):
            for iv in range(-2, 3):
                if abs(iu) == 3 and abs(iv) == 2:
                    continue
                gx = rcx + ax_d * (iu * 0.026) + px_d * (iv * 0.022)
                gz = rcz + az_d * (iu * 0.026) + pz_d * (iv * 0.022)
                px_c, py_c = _body_px(gx, gz, BW, BH)
                is_core = (abs(iu) <= 2 and abs(iv) <= 1) or (abs(iu) <= 1 and abs(iv) <= 2)
                rad = 7.2 if is_core else 4.2
                col_h = (12, 13, 16, 240) if is_core else (34, 36, 42, 180)
                od.ellipse([px_c - rad, py_c - rad, px_c + rad, py_c + rad], fill=col_h)
                hd.ellipse([px_c - rad, py_c - rad, px_c + rad, py_c + rad], fill=25 if is_core else 85)
                # Tiny highlight rim on lower-left edge of hole
                od.arc([px_c - rad - 1, py_c - rad - 1, px_c + rad + 1, py_c + rad + 1], start=20, end=150, fill=(102, 106, 114, 90), width=2)

        # Curved molded folding hinge seam line near outer edge of front root
        h_pts = []
        for k in range(-4, 5):
            hx = sgn * 0.425 + px_d * (k * 0.017) - ax_d * (0.004 * k * k)
            hz = 0.456 + pz_d * (k * 0.017) - az_d * (0.004 * k * k)
            h_pts.append(_body_px(hx, hz, BW, BH))
        od.line(h_pts, fill=(16, 18, 22, 210), width=5)
        hd.line(h_pts, fill=48, width=6)

    # 4 Slanted recessed cooling louver slots on EACH rear side of canopy (exact detail in ref_crop_body.png!)
    for sgn in (1.0, -1.0):
        for li in range(4):
            lz = -0.155 - li * 0.044
            lx0 = sgn * 0.145
            lx1 = sgn * 0.245
            p_a = _body_px(lx0, lz + 0.018, BW, BH)
            p_b = _body_px(lx1, lz - 0.018, BW, BH)
            od.line([p_a, p_b], fill=(12, 13, 16, 240), width=11)
            od.line([(p_a[0], p_a[1] + 5), (p_b[0], p_b[1] + 5)], fill=(78, 82, 90, 95), width=2)
            hd.line([p_a, p_b], fill=22, width=12)

    # --- Crisp Vivid Orange Markings (SIGMA, PROFI, Z3, S badges) ---
    ORANGE = (255, 102, 8)
    ORANGE_DIM = (232, 92, 10)

    # 1. "SIGMA" bold futuristic lettering along the front upper nose ridge!
    # Placed longitudinally right where "SYMA" sits on the front nose hood (z = +0.23..+0.56),
    # oriented -90 deg so from the front-right 3/4 hero shot (matching photo!) it reads "SIGMA" RIGHT-SIDE-UP!
    nx_c, ny_c = _body_px(0.0, 0.398, BW, BH)
    f_sigma = _load_font(94, bold=True)
    _draw_rotated_text(ov, nx_c, ny_c, "SIGMA", f_sigma, ORANGE, angle_deg=-90.0, tracking=12)

    # 2. "PROFI" crisply centered behind the oval orange power button (matching ref_crop_body.png!)
    px_pr, py_pr = _body_px(0.0, -0.192, BW, BH)
    f_profi = _load_font(52, bold=True)
    _draw_rotated_text(ov, px_pr, py_pr, "PROFI", f_profi, ORANGE, angle_deg=0.0, tracking=6)

    # 3. "Z3" cleanly placed inboard on the rear-left winged shoulder fairing (+X, -Z — zero hinge overlap!)
    zx_l, zy_l = _body_px(0.285, -0.295, BW, BH)
    f_z3 = _load_font(58, bold=True)
    _draw_rotated_text(ov, zx_l, zy_l, "Z3", f_z3, ORANGE, angle_deg=38.0, tracking=3)
    # Exact parallel orange accent underline right below Z3 (using identical +38 deg PIL rotation!)
    ang_l = math.radians(38.0)
    tx_l, ty_l = math.cos(ang_l), -math.sin(ang_l)   # along text baseline
    nx_l, ny_l = math.sin(ang_l),  math.cos(ang_l)   # downward below text baseline
    bx_l, by_l = zx_l + nx_l * 34.0, zy_l + ny_l * 34.0
    od.line([(bx_l - tx_l * 34.0, by_l - ty_l * 34.0), (bx_l + tx_l * 34.0, by_l + ty_l * 34.0)], fill=ORANGE_DIM + (255,), width=7)

    # 4. Stylized orange "S" accent badge cleanly placed inboard on the rear-right winged shoulder (-X, -Z!)
    sx_r, sy_r = _body_px(-0.285, -0.295, BW, BH)
    _draw_stylized_sigma_s(ov, sx_r, sy_r, scale=54.0, fill=ORANGE, angle_deg=-38.0)
    ang_r = math.radians(-38.0)
    tx_r, ty_r = math.cos(ang_r), -math.sin(ang_r)
    nx_r, ny_r = math.sin(ang_r),  math.cos(ang_r)
    bx_r, by_r = sx_r + nx_r * 38.0, sy_r + ny_r * 38.0
    od.line([(bx_r - tx_r * 34.0, by_r - ty_r * 34.0), (bx_r + tx_r * 34.0, by_r + ty_r * 34.0)], fill=ORANGE_DIM + (255,), width=7)

    # 5. Small crisp "Z3" on rear center spine (just ahead of battery door seam)
    rx_c, ry_c = _body_px(0.0, -0.405, BW, BH)
    f_z3_sm = _load_font(42, bold=True)
    _draw_rotated_text(ov, rx_c, ry_c, "Z3", f_z3_sm, ORANGE, angle_deg=0.0, tracking=4)

    # --- Lower strip (v_pil = 0.72..1.00): Belly shell (left half) + Side flank parting seam (right half) ---
    # Left half: Satin dark charcoal belly with molded vent ribs & optical-flow battery hatch panel lines
    od.rectangle([0, split_y, BW // 2, BH], fill=(32, 34, 38, 255))
    for k in range(8):
        vx0 = 140 + k * 92
        od.rounded_rectangle([vx0, split_y + 110, vx0 + 42, split_y + 230], radius=12, fill=(12, 14, 17, 235))
        hd.rounded_rectangle([vx0, split_y + 110, vx0 + 42, split_y + 230], radius=12, fill=35)
    od.rounded_rectangle([120, split_y + 300, BW // 2 - 120, BH - 55], radius=28, outline=(14, 16, 19, 220), width=6)
    hd.rounded_rectangle([120, split_y + 300, BW // 2 - 120, BH - 55], radius=28, outline=55, width=7)
    _draw_rotated_text(ov, BW // 4, split_y + 425, "SIGMA Z3  •  OPTICAL FLOW", _load_font(26, bold=True), (88, 92, 98), angle_deg=0.0, tracking=2)

    # Right half: Side flank satin dark charcoal with crisp horizontal parting-line shadow crease
    od.rectangle([BW // 2, split_y, BW, BH], fill=(38, 40, 45, 255))
    mid_side_y = (split_y + BH) // 2
    od.rectangle([BW // 2, split_y, BW, mid_side_y], fill=(24, 26, 30, 255))
    od.line([(BW // 2, mid_side_y), (BW, mid_side_y)], fill=(10, 11, 14, 245), width=10)
    od.line([(BW // 2, mid_side_y + 7), (BW, mid_side_y + 7)], fill=(70, 74, 80, 110), width=3)
    hd.line([(BW // 2, mid_side_y), (BW, mid_side_y)], fill=28, width=12)

    body_pil.alpha_composite(ov)
    b_alb_final = np.asarray(body_pil.convert("RGB"), dtype=np.float32)
    b_hgt_final = np.asarray(hgt_im, dtype=np.float32) / 255.0
    b_rgh_final = np.asarray(rgh_im, dtype=np.float32) / 255.0
    # Make orange painted markings slightly smoother satin
    is_orange = (b_alb_final[:, :, 0] > 180) & (b_alb_final[:, :, 1] > 80) & (b_alb_final[:, :, 2] < 60)
    b_rgh_final = np.where(is_orange, 0.24, b_rgh_final)
    b_met = np.where(is_orange, 0.04, b_met)

    save_pbr("body", "sigma_body.webp", b_alb_final, b_rgh_final, b_met, b_hgt_final, q=88, nstr=2.6)

    # =========================================================================
    # 2. sigma_detail.webp (1024x1024): Structured PBR Atlas for Arms, Pods,
    #    Prop Guards, Orange Power Button, HD Camera Barrel, Chrome & Nav LEDs
    # =========================================================================
    DW, DH = 1024, 1024
    alb = np.full((DH, DW, 3), [52.0, 55.0, 60.0], dtype=np.float32)
    rgh = np.full((DH, DW), 0.42, dtype=np.float32)
    met = np.full((DH, DW), 0.12, dtype=np.float32)
    hgt = np.full((DH, DW), 0.50, dtype=np.float32)
    dn = _fbm(DH, DW, (12, 36, 96), seed=59)

    def dbox(name):
        u0, v0, u1, v1 = DETAIL_RECTS[name]
        return int(round(u0 * DW)), int(round(v0 * DH)), int(round(u1 * DW)), int(round(v1 * DH))

    # arm_grey: Satin dark gunmetal charcoal ABS matching the SYMA Z3 folding arms
    x0, y0, x1, y1 = dbox("arm_grey")
    ns = dn[y0:y1, x0:x1]
    alb[y0:y1, x0:x1] = np.stack([46.0 + 7.0 * ns, 48.0 + 7.0 * ns, 52.0 + 8.0 * ns], axis=-1)
    rgh[y0:y1, x0:x1] = 0.46 + 0.06 * ns
    met[y0:y1, x0:x1] = 0.06
    hgt[y0:y1, x0:x1] = 0.47 + 0.08 * ns

    # dark_abs: Deep matte-satin charcoal-black ABS (cam pod, button bezel, hinge inner)
    x0, y0, x1, y1 = dbox("dark_abs")
    ns = dn[y0:y1, x0:x1]
    alb[y0:y1, x0:x1] = np.stack([18.0 + 5.0 * ns, 20.0 + 5.0 * ns, 23.0 + 5.5 * ns], axis=-1)
    rgh[y0:y1, x0:x1] = 0.40 + 0.06 * ns
    met[y0:y1, x0:x1] = 0.05
    hgt[y0:y1, x0:x1] = 0.47 + 0.08 * ns

    # orange_btn: Rich saturated fiery SYMA/Sigma signature orange power button!
    x0, y0, x1, y1 = dbox("orange_btn")
    ns = dn[y0:y1, x0:x1]
    bw_s, bh_s = x1 - x0, y1 - y0
    alb[y0:y1, x0:x1, 0] = 252.0 + 3.0 * ns
    alb[y0:y1, x0:x1, 1] = 96.0 + 8.0 * ns
    alb[y0:y1, x0:x1, 2] = 8.0 + 4.0 * ns
    rgh[y0:y1, x0:x1] = 0.28 + 0.05 * ns
    met[y0:y1, x0:x1] = 0.01
    hgt[y0:y1, x0:x1] = 0.54 + 0.04 * ns
    # Subtle embossed/recessed vertical power-icon dash in center of button cap
    ob_im = Image.fromarray(np.clip(alb[y0:y1, x0:x1], 0, 255).astype(np.uint8), "RGB")
    obd = ImageDraw.Draw(ob_im)
    obd.rounded_rectangle([bw_s // 2 - 8, int(bh_s * 0.28), bw_s // 2 + 8, int(bh_s * 0.72)], radius=6, fill=(182, 58, 4))
    alb[y0:y1, x0:x1] = np.asarray(ob_im, dtype=np.float32)
    hgt[y0 + int(bh_s * 0.28):y0 + int(bh_s * 0.72), x0 + bw_s // 2 - 8:x0 + bw_s // 2 + 8] = 0.26

    # chrome_metal: Subtle dark-titanium brushed metal (hinge pins, lens micro-ring, motor shaft)
    x0, y0, x1, y1 = dbox("chrome_metal")
    ns = dn[y0:y1, x0:x1]
    br = np.sin(np.linspace(0, 90, y1 - y0))[:, None] * 0.5 + 0.5
    alb[y0:y1, x0:x1] = np.stack([118.0 + 22.0 * br + 6.0 * ns, 122.0 + 22.0 * br + 6.0 * ns, 130.0 + 22.0 * br + 6.0 * ns], axis=-1)
    rgh[y0:y1, x0:x1] = 0.24 + 0.06 * (1.0 - br)
    met[y0:y1, x0:x1] = 0.88
    hgt[y0:y1, x0:x1] = 0.48 + 0.08 * br

    # motor_vents: Satin dark gunmetal cylindrical motor pod walls with molded vertical cooling louvers & foot ribs!
    x0, y0, x1, y1 = dbox("motor_vents")
    mw, mh = x1 - x0, y1 - y0
    ns = dn[y0:y1, x0:x1]
    mv_im = Image.fromarray(np.clip(np.stack([44.0 + 6.0 * ns, 46.0 + 6.0 * ns, 50.0 + 7.0 * ns], axis=-1), 0, 255).astype(np.uint8), "RGB")
    mvd = ImageDraw.Draw(mv_im)
    mv_h = np.full((mh, mw), 0.54, dtype=np.float32) + 0.04 * ns
    # Molded vertical cooling vent slots around cylinder wall
    n_slots = 16
    slot_step = mw / n_slots
    for si in range(n_slots):
        sx0 = int(round(si * slot_step + slot_step * 0.28))
        sx1 = int(round(si * slot_step + slot_step * 0.72))
        mvd.rounded_rectangle([sx0, int(mh * 0.26), sx1, int(mh * 0.74)], radius=5, fill=(10, 11, 14))
        mv_h[int(mh * 0.26):int(mh * 0.74), sx0:sx1] = 0.16
    # Horizontal molded collar step bands top and bottom
    mvd.line([(0, int(mh * 0.16)), (mw, int(mh * 0.16))], fill=(14, 16, 19), width=4)
    mvd.line([(0, int(mh * 0.84)), (mw, int(mh * 0.84))], fill=(14, 16, 19), width=4)
    alb[y0:y1, x0:x1] = np.asarray(mv_im, dtype=np.float32)
    rgh[y0:y1, x0:x1] = np.where(mv_h < 0.30, 0.80, 0.44 + 0.05 * ns)
    met[y0:y1, x0:x1] = 0.06
    hgt[y0:y1, x0:x1] = mv_h

    # cam_barrel: Matte-black precision stepped HD lens bezel with fine radial knurling & micro-grooves
    x0, y0, x1, y1 = dbox("cam_barrel")
    cw_s, ch_s = x1 - x0, y1 - y0
    ns = dn[y0:y1, x0:x1]
    knurl = np.sin(np.linspace(0, math.pi * 2 * 48, cw_s))[None, :] * 0.5 + 0.5
    vv_c = np.linspace(0.0, 1.0, ch_s)[:, None]
    is_knurl = (vv_c > 0.25) & (vv_c < 0.75)
    base_cb = 14.0 + 4.0 * ns + np.where(is_knurl, 8.0 * knurl, 0.0)
    alb[y0:y1, x0:x1] = np.stack([base_cb, base_cb + 1.5, base_cb + 3.0], axis=-1)
    rgh[y0:y1, x0:x1] = np.where(is_knurl, 0.38, 0.28)
    met[y0:y1, x0:x1] = 0.28
    hgt[y0:y1, x0:x1] = 0.48 + np.where(is_knurl, 0.28 * knurl, 0.0)

    # guard_black: Deep matte jet-black resilient PP/ABS polymer for iconic wrap-around prop guards!
    x0, y0, x1, y1 = dbox("guard_black")
    ns = dn[y0:y1, x0:x1]
    alb[y0:y1, x0:x1] = np.stack([14.0 + 4.0 * ns, 15.0 + 4.0 * ns, 18.0 + 4.5 * ns], axis=-1)
    rgh[y0:y1, x0:x1] = 0.40 + 0.05 * ns
    met[y0:y1, x0:x1] = 0.03
    hgt[y0:y1, x0:x1] = 0.48 + 0.06 * ns

    # arm_seam: Satin dark gunmetal arm with subtle central molding parting seam & highlight rib
    x0, y0, x1, y1 = dbox("arm_seam")
    aw_s, ah_s = x1 - x0, y1 - y0
    ns = dn[y0:y1, x0:x1]
    as_im = Image.fromarray(np.clip(np.stack([46.0 + 6.0 * ns, 48.0 + 6.0 * ns, 52.0 + 7.0 * ns], axis=-1), 0, 255).astype(np.uint8), "RGB")
    asd = ImageDraw.Draw(as_im)
    as_h = np.full((ah_s, aw_s), 0.50, dtype=np.float32) + 0.05 * ns
    asd.line([(0, ah_s // 2), (aw_s, ah_s // 2)], fill=(14, 15, 18), width=5)
    asd.line([(0, ah_s // 2 + 4), (aw_s, ah_s // 2 + 4)], fill=(68, 72, 78), width=2)
    as_h[ah_s // 2 - 3:ah_s // 2 + 3, :] = 0.22
    alb[y0:y1, x0:x1] = np.asarray(as_im, dtype=np.float32)
    rgh[y0:y1, x0:x1] = 0.45 + 0.05 * ns
    met[y0:y1, x0:x1] = 0.06
    hgt[y0:y1, x0:x1] = as_h

    # Nav LEDs (green front pods, red rear pods, amber top status)
    for key, col in (("led_green", (44, 242, 98)), ("led_red", (248, 42, 48)), ("led_amber", (255, 168, 36))):
        x0, y0, x1, y1 = dbox(key)
        lw_s, lh_s = x1 - x0, y1 - y0
        yy_l, xx_l = np.mgrid[0:lh_s, 0:lw_s].astype(np.float32)
        rr_l = np.hypot((xx_l - lw_s * 0.5) / (lw_s * 0.5), (yy_l - lh_s * 0.5) / (lh_s * 0.5))
        glow = np.clip(1.0 - 0.55 * rr_l, 0.35, 1.0)
        alb[y0:y1, x0:x1, 0] = np.clip(col[0] * glow + 70.0 * np.exp(-rr_l * rr_l * 4.0), 0, 255)
        alb[y0:y1, x0:x1, 1] = np.clip(col[1] * glow + 70.0 * np.exp(-rr_l * rr_l * 4.0), 0, 255)
        alb[y0:y1, x0:x1, 2] = np.clip(col[2] * glow + 70.0 * np.exp(-rr_l * rr_l * 4.0), 0, 255)
        rgh[y0:y1, x0:x1] = 0.14
        met[y0:y1, x0:x1] = 0.04
        hgt[y0:y1, x0:x1] = 0.62

    # belly_sensor: Optical-flow sensor micro-lens dark blue-charcoal face
    x0, y0, x1, y1 = dbox("belly_sensor")
    bw_s, bh_s = x1 - x0, y1 - y0
    yy_b, xx_b = np.mgrid[0:bh_s, 0:bw_s].astype(np.float32)
    rr_b = np.hypot((xx_b - bw_s * 0.5) / (bw_s * 0.5), (yy_b - bh_s * 0.5) / (bh_s * 0.5))
    alb[y0:y1, x0:x1, 0] = 16.0 + 36.0 * np.exp(-((rr_b - 0.30) / 0.25) ** 2)
    alb[y0:y1, x0:x1, 1] = 24.0 + 44.0 * np.exp(-((rr_b - 0.35) / 0.28) ** 2)
    alb[y0:y1, x0:x1, 2] = 48.0 + 96.0 * np.exp(-((rr_b - 0.26) / 0.32) ** 2)
    rgh[y0:y1, x0:x1] = 0.08
    met[y0:y1, x0:x1] = 0.30
    hgt[y0:y1, x0:x1] = 0.50

    save_pbr("detail", "sigma_detail.webp", alb, rgh, met, hgt, q=88, nstr=2.8)

    # =========================================================================
    # 3. sigma_prop.webp (512x512): Wide Satin Matte-Black Blade + Gleaming Chrome Hub Cap
    # =========================================================================
    PW, PH = 512, 512
    pn = _fbm(PH, PW, (12, 36, 96), seed=89)
    p_alb = np.zeros((PH, PW, 3), dtype=np.float32)
    p_rgh = np.full((PH, PW), 0.30, dtype=np.float32)
    p_met = np.full((PH, PW), 0.08, dtype=np.float32)
    p_hgt = np.full((PH, PW), 0.50, dtype=np.float32) + 0.03 * pn

    # Left half: Deep rich matte-satin black ABS blade (catches crisp dark specular along pitch twist!)
    vv = np.linspace(0.0, 1.0, PH)[:, None]
    blade_tone = 18.0 + 8.0 * np.sin(vv * math.pi) + 3.0 * pn[:, :PW // 2]
    p_alb[:, :PW // 2, 0] = blade_tone
    p_alb[:, :PW // 2, 1] = blade_tone + 1.0
    p_alb[:, :PW // 2, 2] = blade_tone + 2.5
    p_rgh[:, :PW // 2] = 0.34 + 0.06 * (1.0 - vv) + 0.03 * pn[:, :PW // 2]
    p_met[:, :PW // 2] = 0.04

    # Right-top quadrant (u=0.5..1.0, v=0.0..0.5): Gleaming polished CHROME / MIRROR SILVER spinner cap!
    br_ch = np.sin(np.linspace(0, 75, PH // 2))[:, None] * 0.5 + 0.5
    p_alb[:PH // 2, PW // 2:, 0] = 232.0 + 18.0 * br_ch
    p_alb[:PH // 2, PW // 2:, 1] = 236.0 + 16.0 * br_ch
    p_alb[:PH // 2, PW // 2:, 2] = 242.0 + 12.0 * br_ch
    p_rgh[:PH // 2, PW // 2:] = 0.05 + 0.03 * (1.0 - br_ch)
    p_met[:PH // 2, PW // 2:] = 0.99
    p_hgt[:PH // 2, PW // 2:] = 0.50 + 0.02 * br_ch

    # Right-bottom quadrant (u=0.5..1.0, v=0.5..1.0): Deep matte-black hub collar
    p_alb[PH // 2:, PW // 2:, 0] = 16.0 + 4.0 * pn[PH // 2:, PW // 2:]
    p_alb[PH // 2:, PW // 2:, 1] = 18.0 + 4.0 * pn[PH // 2:, PW // 2:]
    p_alb[PH // 2:, PW // 2:, 2] = 20.0 + 4.5 * pn[PH // 2:, PW // 2:]
    p_rgh[PH // 2:, PW // 2:] = 0.38
    p_met[PH // 2:, PW // 2:] = 0.06
    save_pbr("prop", "sigma_prop.webp", p_alb, p_rgh, p_met, p_hgt, q=88, nstr=1.8)

    # =========================================================================
    # 4. sigma_glas.webp (256x256): Glossy Dark Multi-Coated HD Camera Lens Glass
    # =========================================================================
    GW, GH = 256, 256
    gy, gx = np.mgrid[0:GH, 0:GW].astype(np.float32)
    gr = np.hypot((gx - GW * 0.5) / (GW * 0.5), (gy - GH * 0.5) / (GH * 0.5))
    # Deep black optical pupil center with subtle cool sapphire-teal AR reflection ring
    g_rgb = np.stack([
        14.0 + 30.0 * np.exp(-((gr - 0.44) / 0.26) ** 2),
        18.0 + 42.0 * np.exp(-((gr - 0.48) / 0.28) ** 2),
        34.0 + 86.0 * np.exp(-((gr - 0.40) / 0.30) ** 2),
    ], axis=-1)
    save_pbr("glas", "sigma_glas.webp", g_rgb, np.full((GH, GW), 0.03, np.float32),
             np.full((GH, GW), 0.22, np.float32), np.full((GH, GW), 0.50, np.float32), q=90, nstr=1.0)

    # =========================================================================
    # 5. sigma_disk.webp (512x512 RGBA): Subtle 2-Blade Charcoal Motion-Blur Rotor Disk
    # =========================================================================
    RW, RH = 512, 512
    ry, rx = np.mgrid[0:RH, 0:RW].astype(np.float32)
    nx = (rx - RW * 0.5) / (RW * 0.5)
    ny = (ry - RH * 0.5) / (RH * 0.5)
    rr = np.hypot(nx, ny)
    ang = np.arctan2(ny, nx)
    streaks = 0.50 + 0.50 * (np.cos(ang * 2.0) * 0.5 + 0.5)
    outer_ring = np.exp(-((rr - 0.91) / 0.075) ** 2)
    mid_ring = np.exp(-((rr - 0.56) / 0.24) ** 2)
    mask = np.clip((rr - 0.12) / 0.10, 0.0, 1.0) * np.clip((0.99 - rr) / 0.04, 0.0, 1.0)
    d_r = np.clip(44.0 + 48.0 * mid_ring + 76.0 * outer_ring, 0, 255)
    d_g = np.clip(46.0 + 50.0 * mid_ring + 78.0 * outer_ring, 0, 255)
    d_b = np.clip(52.0 + 54.0 * mid_ring + 84.0 * outer_ring, 0, 255)
    d_a = np.clip((0.12 + 0.20 * mid_ring + 0.28 * outer_ring) * streaks * mask * 255.0, 0, 255)
    disk_im = Image.fromarray(np.stack([d_r, d_g, d_b, d_a], axis=-1).astype(np.uint8), "RGBA")
    disk_p = os.path.join(tex_dir, "disk_rgba.png")
    disk_im.save(disk_p)
    cycles_utils.save_webp(disk_im, os.path.join(OUT_DIR, "sigma_disk.webp"), quality=86, alpha=True)
    out["disk"] = {"alb": disk_p}

    # =========================================================================
    # 6. sigma_cockpit.webp (512x512): Subtle Underside Nose Visor & Orange Optical Trim
    # =========================================================================
    CW, CH = 512, 512
    cn = _fbm(CH, CW, (12, 36, 96), seed=107)
    ck_rgb = np.zeros((CH, CW, 3), dtype=np.float32)
    ck_rgh = np.full((CH, CW), 0.38, dtype=np.float32)
    ck_met = np.full((CH, CW), 0.16, dtype=np.float32)
    ck_hgt = np.full((CH, CW), 0.50, dtype=np.float32) + 0.04 * cn
    # Left half: deep matte-satin charcoal molded ABS underside nose visor
    ck_rgb[:, :CW // 2, 0] = 20.0 + 5.0 * cn[:, :CW // 2]
    ck_rgb[:, :CW // 2, 1] = 22.0 + 5.0 * cn[:, :CW // 2]
    ck_rgb[:, :CW // 2, 2] = 25.0 + 6.0 * cn[:, :CW // 2]
    # Right half: vivid Sigma orange optical accent trim
    ck_rgb[:, CW // 2:, 0] = 252.0 + 3.0 * cn[:, CW // 2:]
    ck_rgb[:, CW // 2:, 1] = 98.0 + 6.0 * cn[:, CW // 2:]
    ck_rgb[:, CW // 2:, 2] = 10.0 + 4.0 * cn[:, CW // 2:]
    ck_rgh[:, CW // 2:] = 0.26
    ck_met[:, CW // 2:] = 0.04
    save_pbr("cockpit", "sigma_cockpit.webp", ck_rgb, ck_rgh, ck_met, ck_hgt, q=86, nstr=2.0)

    return out


def make_mat(name, files, coat=0.0, is_glass=False, is_disk=False, emis_strength=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out_n = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out_n.inputs["Surface"])

    def load_img(path, colorspace="sRGB"):
        im = bpy.data.images.load(path, check_existing=True)
        try:
            im.colorspace_settings.name = colorspace
        except Exception:
            pass
        return im

    alb_n = nt.nodes.new("ShaderNodeTexImage")
    alb_n.image = load_img(files["alb"], "sRGB")
    nt.links.new(alb_n.outputs["Color"], bsdf.inputs["Base Color"])

    if is_disk:
        nt.links.new(alb_n.outputs["Alpha"], bsdf.inputs["Alpha"])
        bsdf.inputs["Roughness"].default_value = 0.36
        return mat

    if "rgh" in files:
        rn = nt.nodes.new("ShaderNodeTexImage")
        rn.image = load_img(files["rgh"], "Non-Color")
        nt.links.new(rn.outputs["Color"], bsdf.inputs["Roughness"])
    if "met" in files:
        mn = nt.nodes.new("ShaderNodeTexImage")
        mn.image = load_img(files["met"], "Non-Color")
        nt.links.new(mn.outputs["Color"], bsdf.inputs["Metallic"])
    if "nrm" in files:
        nn = nt.nodes.new("ShaderNodeTexImage")
        nn.image = load_img(files["nrm"], "Non-Color")
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = 0.80
        nt.links.new(nn.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    if coat > 0.0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.08
    if is_glass:
        bsdf.inputs["Roughness"].default_value = 0.03
        bsdf.inputs["IOR"].default_value = 1.54
        if "Transmission Weight" in bsdf.inputs:
            bsdf.inputs["Transmission Weight"].default_value = 0.30
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = 1.0
    if emis_strength > 0.0 and "Emission Color" in bsdf.inputs:
        nt.links.new(alb_n.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emis_strength
    return mat


# =============================================================================
# BMesh Modeling Helpers (all inputs in App meters, converted via to_bl)
# =============================================================================

def _new_bm():
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    return bm, uv


def _set_smooth(faces, smooth=True):
    for f in faces:
        f.smooth = smooth


def _set_uv_rect(bm, uv_layer, faces, rect, mode="box", pad=0.022):
    bm.normal_update()
    u0, v0, u1, v1 = _rect_inner(rect, pad=pad)
    for f in faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for lp in f.loops:
            c = lp.vert.co
            if mode == "planar_top":
                lu, lv = c.x * 0.5 + 0.5, c.y * 0.5 + 0.5
            else:
                if az >= ax and az >= ay:
                    lu, lv = c.x, c.y
                elif ax >= ay:
                    lu, lv = c.y, c.z
                else:
                    lu, lv = c.x, c.z
                lu = (lu * 0.85) % 1.0
                lv = (lv * 0.85) % 1.0
            lp[uv_layer].uv = uv_bl_from_pil(
                u0 + (u1 - u0) * max(0.0, min(1.0, lu)),
                v0 + (v1 - v0) * max(0.0, min(1.0, lv)),
            )


def add_cylinder_app(bm, uv_layer, p0, p1, r0, r1=None, segs=32, rect=None, cap=True, smooth_side=True, bevel=0.0, bevel_segs=2):
    if r1 is None:
        r1 = r0
    a, b = to_bl(p0), to_bl(p1)
    d = b - a
    length = d.length
    if length < 1e-6:
        return []
    before = set(bm.faces)
    axis = d.normalized()
    mid = (a + b) * 0.5
    q = axis.to_track_quat("Z", "Y").to_matrix().to_4x4()
    xf = Matrix.Translation(mid) @ q
    bmesh.ops.create_cone(bm, cap_ends=cap, cap_tris=False, segments=segs, radius1=r0, radius2=r1, depth=length, matrix=xf)
    faces = [f for f in bm.faces if f not in before]
    bm.normal_update()
    if bevel > 0.0 and cap:
        ring_edges = [
            e for e in {ed for f in faces for ed in f.edges}
            if len(e.link_faces) == 2 and abs(e.link_faces[0].normal.dot(e.link_faces[1].normal)) < 0.5
        ]
        if ring_edges:
            bmesh.ops.bevel(bm, geom=ring_edges, offset=bevel, segments=bevel_segs, affect="EDGES", clamp_overlap=True)
            faces = [f for f in bm.faces if f not in before]
            bm.normal_update()
    for f in faces:
        f.smooth = smooth_side and abs(f.normal.dot(axis)) < 0.94
    if rect is not None:
        u0, v0, u1, v1 = _rect_inner(rect, pad=0.020)
        inv_xf = xf.inverted()
        for f in faces:
            for lp in f.loops:
                lc = inv_xf @ lp.vert.co
                ang = (math.atan2(lc.y, lc.x) / (2.0 * math.pi)) + 0.5
                vz = max(0.0, min(1.0, lc.z / max(length, 1e-6) + 0.5))
                lp[uv_layer].uv = uv_bl_from_pil(u0 + (u1 - u0) * ang, v0 + (v1 - v0) * vz)
    return faces


def add_box_app(bm, uv_layer, center, size, rot_x=0.0, rot_y=0.0, rot_z=0.0, bevel=0.006, segs=2, rect=None, smooth=False):
    before = set(bm.faces)
    sx, sy, sz = float(size[0]), float(size[1]), float(size[2])
    m_scale = Matrix.Diagonal((sx, sz, sy, 1.0))
    m_rot = Matrix.Rotation(-rot_y, 4, "Z") @ Matrix.Rotation(-rot_x, 4, "X") @ Matrix.Rotation(-rot_z, 4, "Y")
    xf = Matrix.Translation(to_bl(center)) @ m_rot @ m_scale
    bmesh.ops.create_cube(bm, size=1.0, matrix=xf)
    faces = [f for f in bm.faces if f not in before]
    if bevel > 0.0:
        edges = list({e for f in faces for e in f.edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=segs, affect="EDGES", clamp_overlap=True)
        faces = [f for f in bm.faces if f not in before]
    bm.normal_update()
    _set_smooth(faces, smooth)
    if rect is not None:
        _set_uv_rect(bm, uv_layer, faces, rect, mode="box")
    return faces


def add_loft_rings(bm, uv_layer, rings_app, close_u=True, cap_start=True, cap_end=True, smooth=True, rect=None):
    """Loft a list of 3D point rings (in App coords), each ring having the same vertex count."""
    bm_rings = [[bm.verts.new(to_bl(p)) for p in ring] for ring in rings_app]
    n_rings = len(bm_rings)
    n_pts = len(bm_rings[0])
    faces = []
    u0, v0, u1, v1 = _rect_inner(rect, pad=0.020) if rect else (0.0, 0.0, 1.0, 1.0)
    for i in range(n_rings - 1):
        rA, rB = bm_rings[i], bm_rings[i + 1]
        va = i / max(1, n_rings - 1)
        vb = (i + 1) / max(1, n_rings - 1)
        lim = n_pts if close_u else n_pts - 1
        for k in range(lim):
            kn = (k + 1) % n_pts
            try:
                f = bm.faces.new([rA[k], rA[kn], rB[kn], rB[k]])
            except ValueError:
                continue
            f.smooth = smooth
            ua, ub = k / max(1, lim), (k + 1) / max(1, lim)
            f.loops[0][uv_layer].uv = uv_bl_from_pil(u0 + (u1 - u0) * ua, v0 + (v1 - v0) * va)
            f.loops[1][uv_layer].uv = uv_bl_from_pil(u0 + (u1 - u0) * ub, v0 + (v1 - v0) * va)
            f.loops[2][uv_layer].uv = uv_bl_from_pil(u0 + (u1 - u0) * ub, v0 + (v1 - v0) * vb)
            f.loops[3][uv_layer].uv = uv_bl_from_pil(u0 + (u1 - u0) * ua, v0 + (v1 - v0) * vb)
            faces.append(f)
    if cap_start and close_u:
        try:
            f0 = bm.faces.new(bm_rings[0][::-1])
            f0.smooth = False
            for lp in f0.loops:
                lp[uv_layer].uv = uv_bl_from_pil((u0 + u1) * 0.5, v0)
            faces.append(f0)
        except ValueError:
            pass
    if cap_end and close_u:
        try:
            f1 = bm.faces.new(bm_rings[-1])
            f1.smooth = False
            for lp in f1.loops:
                lp[uv_layer].uv = uv_bl_from_pil((u0 + u1) * 0.5, v1)
            faces.append(f1)
        except ValueError:
            pass
    bmesh.ops.recalc_face_normals(bm, faces=faces)
    return faces


def _stadium_pts_2d(half_w, half_l, segs_arc=16):
    """2D pill / stadium outline centered at (0, 0), radius r = half_w, straight span = 2*(half_l - half_w)."""
    r = min(half_w, half_l)
    straight = max(0.0, half_l - r)
    pts = []
    # Top semicircle (+z)
    for i in range(segs_arc + 1):
        a = math.pi * i / segs_arc
        pts.append((r * math.cos(a), straight + r * math.sin(a)))
    # Bottom semicircle (-z)
    for i in range(segs_arc + 1):
        a = math.pi + math.pi * i / segs_arc
        pts.append((r * math.cos(a), -straight + r * math.sin(a)))
    return pts


def _new_obj(name, bm, mat, os_name, os_rolle, os_tex, extra=None, os_gruppe="auto"):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    obj["os_name"] = os_name
    obj["os_rolle"] = os_rolle
    obj["os_gruppe"] = os_gruppe
    obj["os_tex"] = os_tex
    obj["os_extra"] = json.dumps(extra or {})
    return obj


def _assign_body_uvs(bm, uv_layer):
    """Project clean top-down / belly / side UVs onto sigma_body.webp for seamless graphics."""
    bm.normal_update()
    for f in bm.faces:
        n = f.normal  # Blender coords: +Z is App +Y (up)
        if n.z >= 0.22:
            # Upper canopy & front arm root top decks -> crisp top-down orthographic map
            for lp in f.loops:
                ax, ay, az = to_app(lp.vert.co)
                u, v = _body_top_uv(ax, az)
                lp[uv_layer].uv = uv_bl_from_pil(u, v)
        elif n.z <= -0.35:
            # Lower belly shell -> belly region (u=0.02..0.48, v=0.74..0.98)
            for lp in f.loops:
                ax, ay, az = to_app(lp.vert.co)
                lu = max(0.0, min(1.0, (ax + 0.34) / 0.68))
                lv = max(0.0, min(1.0, (0.68 - az) / 1.34))
                lp[uv_layer].uv = uv_bl_from_pil(0.02 + 0.46 * lu, BODY_UV_V_SPLIT + 0.02 + 0.24 * lv)
        else:
            # Sculpted side flanks & parting seam -> side-seam strip (u=0.52..0.98, v=0.74..0.98)
            for lp in f.loops:
                ax, ay, az = to_app(lp.vert.co)
                lu = max(0.0, min(1.0, (az + 0.68) / 1.38))
                # Map y_app = 0.08..0.275 across the parting seam at y=0.176
                lv = max(0.0, min(1.0, (0.275 - ay) / 0.200))
                lp[uv_layer].uv = uv_bl_from_pil(0.52 + 0.46 * lu, BODY_UV_V_SPLIT + 0.02 + 0.24 * lv)


# =============================================================================
# 1. Sculpted Dark Anthracite / Charcoal Fuselage Shell (`Rumpf`)
# =============================================================================

def _fuselage_profile(z_app):
    """Parametric sculpted SYMA Z3 fuselage cross-section parameters at App Z.
    Returns (half_w_waist, half_w_ridge, y_top, y_ridge, y_seam, y_bot, half_w_bot).
    """
    dy = -0.030  # Compact sleek low-slung stance matching ref_crop_drone.png!
    if z_app >= 0.0:
        t = min(1.0, z_app / 0.67)
        # Sleek tapering nose hood overhanging the HD camera
        half_w_waist = 0.235 - 0.040 * (t ** 1.15) - 0.068 * (t ** 2.6)
        half_w_ridge = 0.172 - 0.028 * t - 0.040 * (t ** 2.4)
        # Crown peaks around center button, curves sleekly into rounded chunky nose brow visor
        y_top = 0.306 + dy - 0.020 * (t ** 1.7) - 0.042 * (t ** 3.2)
        y_ridge = y_top - (0.020 - 0.006 * t)
        y_seam = 0.206 + dy + 0.008 * (t ** 2.0)
        # Belly curves up cleanly at the front to cradle the camera pod without pinching the brow thin!
        cam_cut = max(0.0, (z_app - 0.45) / 0.22)
        y_bot = 0.106 + dy + 0.010 * (t ** 1.6) + 0.078 * (cam_cut ** 1.8)
        half_w_bot = half_w_waist * (0.76 - 0.10 * t)
    else:
        t = min(1.0, (-z_app) / 0.60)
        hip_flare = math.exp(-((z_app + 0.25) / 0.17) ** 2)
        half_w_waist = 0.235 + 0.055 * hip_flare - 0.105 * (t ** 2.2)
        half_w_ridge = 0.172 + 0.042 * hip_flare - 0.072 * (t ** 2.2)
        y_top = 0.306 + dy - 0.048 * (t ** 1.6) - 0.032 * (t ** 3.2)
        y_ridge = y_top - (0.020 - 0.007 * t)
        y_seam = 0.206 + dy - 0.006 * t
        y_bot = 0.106 + dy + 0.024 * (t ** 2.2)
        half_w_bot = half_w_waist * (0.76 - 0.08 * t)
    return half_w_waist, half_w_ridge, y_top, y_ridge, y_seam, y_bot, half_w_bot


def _build_fuselage_ring(z_app):
    """Build a 16-vertex symmetric sculpted cross-section ring (CCW looking from +Z) with a crisp parting-seam lip."""
    ww, wr, yt, yr, ys, yb, wb = _fuselage_profile(z_app)
    # 16 points around perimeter starting at top-center (0, yt), going left (+X), bottom, right (-X)
    seam_in = max(0.004, ww * 0.032)
    pts = [
        ( 0.000,            yt,                   z_app),  # 0: top spine
        ( wr * 0.56,        yt - 0.006,           z_app),  # 1: upper crown L
        ( wr,               yr,                   z_app),  # 2: stealth character ridge L
        ( ww * 0.94,        ys + (yr - ys) * 0.45, z_app), # 3: upper shoulder flank L
        ( ww,               ys + 0.007,           z_app),  # 4: upper parting lip L
        ( ww - seam_in,     ys,                   z_app),  # 5: recessed mold parting groove L
        ( ww * 0.96,        ys - 0.010,           z_app),  # 6: lower shell cheek L
        ( wb,               yb + 0.014,           z_app),  # 7: lower chine L
        ( 0.000,            yb,                   z_app),  # 8: belly spine
        (-wb,               yb + 0.014,           z_app),  # 9: lower chine R
        (-ww * 0.96,        ys - 0.010,           z_app),  # 10: lower shell cheek R
        (-(ww - seam_in),   ys,                   z_app),  # 11: recessed mold parting groove R
        (-ww,               ys + 0.007,           z_app),  # 12: upper parting lip R
        (-ww * 0.94,        ys + (yr - ys) * 0.45, z_app), # 13: upper shoulder flank R
        (-wr,               yr,                   z_app),  # 14: stealth character ridge R
        (-wr * 0.56,        yt - 0.006,           z_app),  # 15: upper crown R
    ]
    return pts


def build_fuselage(mat_body, mat_detail):
    """Build sculpted organic dark-charcoal fuselage, integrated front arm roots,
    rear winged shoulder fairings, rear battery cap, orange power button & belly optical flow."""
    bm, uv = _new_bm()

    # 1. Main Sculpted Fuselage Shell (20 smooth longitudinal stations from rear to front nose visor)
    z_stations = [
        -0.590, -0.555, -0.495, -0.420, -0.340, -0.260, -0.180, -0.100,
        -0.020,  0.060,  0.140,  0.220,  0.300,  0.380,  0.455,  0.525,
         0.585,  0.632,  0.660,  0.674,
    ]
    rings = [_build_fuselage_ring(z) for z in z_stations]
    # Close front nose & rear tail cleanly with rounded dome rings
    # Front tip rounded closure (z = +0.680) — full rounded molded brow thickness
    rings.append([(x * 0.56, 0.194 + (y - 0.194) * 0.56, 0.682) for (x, y, _) in rings[-1]])
    # Rear closure (z = -0.602)
    rings.insert(0, [(x * 0.45, 0.165 + (y - 0.165) * 0.40, -0.602) for (x, y, _) in rings[0]])
    add_loft_rings(bm, uv, rings, close_u=True, cap_start=True, cap_end=True, smooth=True)

    # 2. Integrated Sculpted Fixed Front Arm Roots (satin gunmetal shoulders w/ perforated dot grids!)
    for sgn in (1.0, -1.0):
        p_start = Vector((sgn * 0.120, 0.0, 0.305))
        p_end = Vector((sgn * 0.435, 0.0, 0.468))
        d_vec = p_end - p_start
        d_len = d_vec.length
        ux, uz = d_vec.x / d_len, d_vec.z / d_len
        px, pz = -sgn * uz, sgn * ux
        root_rings = []
        n_st = 9
        for i in range(n_st):
            t = i / (n_st - 1)
            cx = p_start.x + ux * (d_len * t)
            cz = p_start.z + uz * (d_len * t)
            hw = 0.145 - 0.056 * t + 0.025 * math.exp(-((t) / 0.22) ** 2)
            yt = 0.236 - 0.016 * t
            yb = 0.138 + 0.008 * t
            ym = 0.5 * (yt + yb)
            prof = [
                ( 0.00,       yt),
                ( hw * 0.68,  yt - 0.003),
                ( hw * 0.94,  yt - 0.012),
                ( hw,         ym + 0.004),
                ( hw * 0.92,  yb + 0.011),
                ( hw * 0.62,  yb),
                ( 0.00,       yb - 0.002),
                (-hw * 0.62,  yb),
                (-hw * 0.92,  yb + 0.011),
                (-hw,         ym + 0.004),
                (-hw * 0.94,  yt - 0.012),
                (-hw * 0.68,  yt - 0.003),
            ]
            ring = [(cx + px * u_off, y_off, cz + pz * u_off) for (u_off, y_off) in prof]
            root_rings.append(ring)
        add_loft_rings(bm, uv, root_rings, close_u=True, cap_start=True, cap_end=True, smooth=True)

    # 3. Integrated Rear Winged Shoulder Fairings (seamless swept shoulders blending into canopy!)
    for sgn in (1.0, -1.0):
        p_start = Vector((sgn * 0.105, 0.0, -0.145))
        p_end = Vector((sgn * 0.442, 0.0, -0.372))
        d_vec = p_end - p_start
        d_len = d_vec.length
        ux, uz = d_vec.x / d_len, d_vec.z / d_len
        px, pz = -sgn * uz, sgn * ux
        wing_rings = []
        n_st = 9
        for i in range(n_st):
            t = i / (n_st - 1)
            cx = p_start.x + ux * (d_len * t)
            cz = p_start.z + uz * (d_len * t)
            hw = 0.165 * (1.0 - 0.52 * (t ** 1.15))
            yt = 0.252 - 0.030 * (t ** 1.1)
            # Blend deeply into body side near t=0 and arch cleanly over the rear fold slot!
            yb = 0.190 - 0.010 * t
            if t < 0.45:
                yb -= 0.052 * (1.0 - t / 0.45)
            ym = 0.5 * (yt + yb)
            prof = [
                ( 0.00,       yt),
                ( hw * 0.62,  yt - 0.004),
                ( hw * 0.92,  yt - 0.012),
                ( hw,         ym),
                ( hw * 0.88,  yb + 0.006),
                ( hw * 0.50,  yb),
                ( 0.00,       yb),
                (-hw * 0.50,  yb),
                (-hw * 0.88,  yb + 0.006),
                (-hw,         ym),
                (-hw * 0.92,  yt - 0.012),
                (-hw * 0.62,  yt - 0.004),
            ]
            wing_rings.append([(cx + px * u_off, y_off, cz + pz * u_off) for (u_off, y_off) in prof])
        add_loft_rings(bm, uv, wing_rings, close_u=True, cap_start=True, cap_end=True, smooth=True)

    # 4. Removable Rear Battery Cartridge Cap (rounded rectangular tail hump matching ref_crop_folded.png!)
    bat_rings = []
    for i, zb in enumerate((-0.470, -0.520, -0.585, -0.630, -0.654)):
        t = i / 4.0
        scale_e = 1.0 - 0.30 * (t ** 2.6)
        hw = 0.132 * scale_e
        yt = 0.206 - 0.022 * (t ** 2.0)
        yb = 0.102 + 0.014 * (t ** 2.0)
        ym = 0.5 * (yt + yb)
        prof = [
            ( 0.00,       yt),
            ( hw * 0.66,  yt - 0.003),
            ( hw * 0.94,  yt - 0.012),
            ( hw,         ym),
            ( hw * 0.94,  yb + 0.012),
            ( hw * 0.66,  yb + 0.003),
            ( 0.00,       yb),
            (-hw * 0.66,  yb + 0.003),
            (-hw * 0.94,  yb + 0.012),
            (-hw,         ym),
            (-hw * 0.94,  yt - 0.012),
            (-hw * 0.66,  yt - 0.003),
        ]
        bat_rings.append([(x, y, zb) for (x, y) in prof])
    add_loft_rings(bm, uv, bat_rings, close_u=True, cap_start=True, cap_end=True, smooth=True)

    # Apply Subdivision Surface (level 1) on Rumpf via temporary mesh eval for ultra-silky molded ABS curves,
    # then project clean final UVs onto sigma_body.webp!
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj_body = _new_obj("Rumpf", bm, mat_body, "Rumpf", "karosserie", "sigma_body.webp")
    sub = obj_body.modifiers.new("Subsurf", type="SUBSURF")
    sub.levels = 1
    sub.render_levels = 1
    # Evaluate Subsurf into concrete smooth mesh and re-project crisp top/side/belly UVs!
    dg = bpy.context.evaluated_depsgraph_get()
    oe = obj_body.evaluated_get(dg)
    me_eval = bpy.data.meshes.new_from_object(oe)
    bm_fin = bmesh.new()
    bm_fin.from_mesh(me_eval)
    bpy.data.meshes.remove(me_eval)
    uv_fin = bm_fin.loops.layers.uv.active or bm_fin.loops.layers.uv.new("UVMap")
    _set_smooth(bm_fin.faces, True)
    _assign_body_uvs(bm_fin, uv_fin)
    bm_fin.normal_update()
    obj_body.modifiers.clear()
    bm_fin.to_mesh(obj_body.data)
    bm_fin.free()
    obj_body.data.update()

    # =========================================================================
    # 5. Rumpf_Detail: 3D Recessed Vivid Orange Oval Power Button + Bezel Collar,
    #    Rear Fold Cavity Housings, Belly Optical-Flow Sensor & Top Status LED
    # =========================================================================
    bm_d, uv_d = _new_bm()
    btn_z = -0.020
    # Dark recessed bezel collar ring sitting cleanly on the canopy crown (32 segs!)
    outer_st = _stadium_pts_2d(0.056, 0.095, segs_arc=16)
    inner_st = _stadium_pts_2d(0.044, 0.082, segs_arc=16)
    ring_bot = [(x, 0.260, btn_z + z) for (x, z) in outer_st]
    ring_rim_out = [(x, 0.279, btn_z + z) for (x, z) in outer_st]
    ring_rim_in = [(x, 0.279, btn_z + z) for (x, z) in inner_st]
    ring_well = [(x, 0.266, btn_z + z) for (x, z) in inner_st]
    add_loft_rings(bm_d, uv_d, [ring_bot, ring_rim_out, ring_rim_in, ring_well], close_u=True, cap_start=False, cap_end=True, smooth=True, rect=DETAIL_RECTS["dark_abs"])

    # Vivid orange 3D beveled oval power button cap rising crisply out of the recess!
    btn_st0 = _stadium_pts_2d(0.041, 0.079, segs_arc=16)
    btn_st1 = _stadium_pts_2d(0.039, 0.077, segs_arc=16)
    btn_st2 = _stadium_pts_2d(0.032, 0.070, segs_arc=16)
    btn_st3 = _stadium_pts_2d(0.020, 0.058, segs_arc=16)
    btn_rings = [
        [(x, 0.266, btn_z + z) for (x, z) in btn_st0],
        [(x, 0.283, btn_z + z) for (x, z) in btn_st1],
        [(x, 0.290, btn_z + z) for (x, z) in btn_st2],
        [(x, 0.293, btn_z + z) for (x, z) in btn_st3],
    ]
    btn_faces = add_loft_rings(bm_d, uv_d, btn_rings, close_u=True, cap_start=False, cap_end=True, smooth=True, rect=DETAIL_RECTS["orange_btn"])
    # Clean planar top UV on the orange power button so the centered embossed power dash renders razor-sharp!
    u0, v0, u1, v1 = _rect_inner(DETAIL_RECTS["orange_btn"], pad=0.025)
    for f in btn_faces:
        for lp in f.loops:
            ax, ay, az = to_app(lp.vert.co)
            lu = max(0.0, min(1.0, (0.045 - ax) / 0.090))
            lv = max(0.0, min(1.0, (btn_z + 0.085 - az) / 0.170))
            lp[uv_d].uv = uv_bl_from_pil(u0 + (u1 - u0) * lu, v0 + (v1 - v0) * lv)

    # Tiny recessed top status LED indicator right ahead of the orange button
    add_cylinder_app(bm_d, uv_d, (0.0, 0.268, 0.102), (0.0, 0.277, 0.102), 0.011, 0.009, segs=18, rect=DETAIL_RECTS["dark_abs"], bevel=0.002)
    add_cylinder_app(bm_d, uv_d, (0.0, 0.275, 0.102), (0.0, 0.279, 0.102), 0.007, 0.006, segs=18, rect=DETAIL_RECTS["led_amber"])

    # Recessed dark fold-slot inner pockets under the rear shoulder fairings (authentic mechanical shadow!)
    for sgn in (1.0, -1.0):
        add_box_app(bm_d, uv_d, (sgn * 0.260, 0.166, -0.255), (0.175, 0.048, 0.135),
                    rot_y=sgn * math.radians(38.0), bevel=0.008, segs=2, rect=DETAIL_RECTS["dark_abs"], smooth=True)

    # Bottom optical-flow positioning sensor assembly (signature Z3 belly hover eye!)
    add_cylinder_app(bm_d, uv_d, (0.0, 0.068, -0.055), (0.0, 0.084, -0.055), 0.044, 0.048, segs=28, rect=DETAIL_RECTS["dark_abs"], bevel=0.004)
    add_cylinder_app(bm_d, uv_d, (0.0, 0.065, -0.055), (0.0, 0.070, -0.055), 0.032, 0.034, segs=28, rect=DETAIL_RECTS["chrome_metal"], bevel=0.002)
    add_cylinder_app(bm_d, uv_d, (0.0, 0.064, -0.055), (0.0, 0.067, -0.055), 0.024, 0.024, segs=24, rect=DETAIL_RECTS["belly_sensor"])

    # Rear battery release button latch underside
    add_box_app(bm_d, uv_d, (0.0, 0.098, -0.575), (0.078, 0.022, 0.064), bevel=0.005, segs=2, rect=DETAIL_RECTS["dark_abs"], smooth=True)

    obj_det = _new_obj("Rumpf_Detail", bm_d, mat_detail, "Rumpf_Detail", "anbau", "sigma_detail.webp")
    return [obj_body, obj_det]


# =============================================================================
# 2. Front Integrated HD Camera Module (`HD_Kamera` + `Verglasung`)
# =============================================================================

def build_hd_camera(mat_detail, mat_glass):
    """Under-nose rounded matte-black HD camera chin pod, stepped 32-seg lens barrel & convex AR glass."""
    bm, uv = _new_bm()
    bm_g, uv_g = _new_bm()

    cx, cy, cz = CAM_CENTER
    tilt = math.radians(CAM_PITCH_DEG)  # -4 deg slight downward gimbal angle
    # Camera forward direction (in App coords: +Z front, slight -Y down)
    fwd = Vector((0.0, math.sin(tilt), math.cos(tilt))).normalized()
    up_v = Vector((0.0, math.cos(tilt), -math.sin(tilt))).normalized()
    right_v = Vector((1.0, 0.0, 0.0))

    def cam_pt(lx, ly, lz):
        p = Vector((cx, cy, cz)) + right_v * lx + up_v * ly + fwd * lz
        return (p.x, p.y, p.z)

    # 1. Sculpted rounded pill/stadium camera housing pod nestled cleanly under the nose visor
    pod_rings = []
    z_specs = [
        (-0.105, 0.088, 0.044),
        (-0.075, 0.102, 0.050),
        ( 0.000, 0.105, 0.052),
        ( 0.062, 0.101, 0.050),
        ( 0.082, 0.092, 0.045),
        ( 0.090, 0.076, 0.036),
    ]
    for lz, hw, hh in z_specs:
        # Rounded rectangle (superellipse) with 24 perimeter verts
        ring = []
        for k in range(24):
            a = 2.0 * math.pi * k / 24.0
            ca, sa = math.cos(a), math.sin(a)
            # Superellipse exponent n=3.2 for sleek injection-molded rounded rectangle
            ex = math.copysign(abs(ca) ** 0.62, ca) * hw
            ey = math.copysign(abs(sa) ** 0.62, sa) * hh
            ring.append(cam_pt(ex, ey, lz))
        pod_rings.append(ring)
    add_loft_rings(bm, uv, pod_rings, close_u=True, cap_start=True, cap_end=True, smooth=True, rect=DETAIL_RECTS["dark_abs"])

    # Side gimbal pivot bosses tucking the camera pod cleanly into the nose chin
    for sgn in (-1.0, 1.0):
        add_cylinder_app(bm, uv, (sgn * 0.095, cy + 0.015, cz - 0.01), (sgn * 0.118, cy + 0.015, cz - 0.01),
                         0.022, 0.020, segs=20, rect=DETAIL_RECTS["dark_abs"], bevel=0.003)

    # 2. Stepped 32-seg precision camera lens barrel + metallic trim ring
    add_cylinder_app(bm, uv, cam_pt(0, 0, 0.074), cam_pt(0, 0, 0.096), 0.046, 0.044, segs=32, rect=DETAIL_RECTS["cam_barrel"], bevel=0.003)
    add_cylinder_app(bm, uv, cam_pt(0, 0, 0.094), cam_pt(0, 0, 0.102), 0.042, 0.041, segs=32, rect=DETAIL_RECTS["chrome_metal"], bevel=0.002)
    add_cylinder_app(bm, uv, cam_pt(0, 0, 0.098), cam_pt(0, 0, 0.107), 0.039, 0.036, segs=32, rect=DETAIL_RECTS["cam_barrel"], bevel=0.002)

    # 3. Convex glossy dark AR-coated optical HD camera lens dome (32 segs x 10 rings!)
    lens_c = to_bl(cam_pt(0, 0, 0.096))
    fwd_bl = Vector((-fwd.x, fwd.z, fwd.y)).normalized()
    q_lens = fwd_bl.to_track_quat("Z", "Y").to_matrix().to_4x4()
    ret_s = bmesh.ops.create_uvsphere(bm_g, u_segments=32, v_segments=10, radius=0.034, matrix=Matrix.Translation(lens_c) @ q_lens)
    del_v = []
    for v in ret_s["verts"]:
        local_z = (v.co - lens_c).dot(fwd_bl)
        if local_z < -0.004:
            del_v.append(v)
        else:
            v.co -= fwd_bl * (local_z * 0.52)
    bmesh.ops.delete(bm_g, geom=del_v, context="VERTS")
    bm_g.faces.ensure_lookup_table()
    _set_smooth(bm_g.faces, True)
    for f in bm_g.faces:
        for lp in f.loops:
            lc = q_lens.inverted() @ (lp.vert.co - lens_c)
            lp[uv_g].uv = (lc.x / 0.072 + 0.5, lc.y / 0.072 + 0.5)

    return [
        _new_obj("HD_Kamera", bm, mat_detail, "HD_Kamera", "anbau", "sigma_detail.webp"),
        _new_obj("Verglasung", bm_g, mat_glass, "Verglasung", "glas", "sigma_glas.webp"),
    ]


# =============================================================================
# 3. 4 Tapered Folding Arms, Hinges, Cylindrical Motor Pods, Feet & Nav LEDs
# =============================================================================

def build_arms_motors_leds(mat_detail, mat_led):
    """4 folding hinge knuckles, tapered arms, 32-seg vented cylindrical motor pods,
    ground-contact landing feet (Y=0.000), motor shafts & front-green/rear-red nav LEDs."""
    bm, uv = _new_bm()
    bm_l, uv_l = _new_bm()

    for tag, mx, mz, sd, hx, hz, rx, rz, is_front in MOTOR_SPEC:
        d_vec = Vector((mx - hx, 0.0, mz - hz))
        arm_len = d_vec.length
        ux, uz = d_vec.x / arm_len, d_vec.z / arm_len
        px, pz = -uz, ux  # perpendicular in XZ

        # 1. Folding Hinge Knuckle Barrel + Recessed Seam + Subtle Dark-Titanium Pivot Pin
        add_cylinder_app(bm, uv, (hx, 0.142, hz), (hx, 0.218, hz), 0.052, 0.050, segs=24, rect=DETAIL_RECTS["dark_abs"], bevel=0.005)
        add_cylinder_app(bm, uv, (hx, 0.148, hz), (hx, 0.212, hz), 0.056, 0.056, segs=24, rect=DETAIL_RECTS["arm_grey"], bevel=0.004)
        # Subtle tiny recessed titanium hinge pin (matches ref_crop_body.png — not bright silver!)
        add_cylinder_app(bm, uv, (hx, 0.215, hz), (hx, 0.220, hz), 0.009, 0.008, segs=16, rect=DETAIL_RECTS["dark_abs"], bevel=0.001)
        add_cylinder_app(bm, uv, (hx, 0.138, hz), (hx, 0.143, hz), 0.009, 0.008, segs=16, rect=DETAIL_RECTS["dark_abs"], bevel=0.001)

        # For rear arms, add the inner pivot link tucked cleanly up into the rear wing fold cavity
        if not is_front:
            inner_rings = []
            for t in (0.0, 0.5, 1.0):
                ix = rx + (hx - rx) * t
                iz = rz + (hz - rz) * t
                hw = 0.052 - 0.006 * t
                yt, yb = 0.204, 0.146
                ym = 0.5 * (yt + yb)
                prof = [
                    ( 0.0, yt), ( hw * 0.72, yt - 0.004), ( hw, ym),
                    ( hw * 0.72, yb + 0.004), ( 0.0, yb),
                    (-hw * 0.72, yb + 0.004), (-hw, ym), (-hw * 0.72, yt - 0.004),
                ]
                inner_rings.append([(ix + px * uo, yo, iz + pz * uo) for (uo, yo) in prof])
            add_loft_rings(bm, uv, inner_rings, close_u=True, cap_start=True, cap_end=True, smooth=True, rect=DETAIL_RECTS["dark_abs"])

        # 2. Sleek Tapered Outer Folding Arm Boom (9 smooth stations, beveled sculpted airfoil-trapezoid!)
        arm_rings = []
        n_st = 9
        for i in range(n_st):
            t = i / (n_st - 1)
            dist = -0.02 + (arm_len - 0.04) * t
            ax = hx + ux * dist
            az = hz + uz * dist
            hw = 0.068 - 0.020 * t
            yt = 0.214 - 0.006 * t + 0.008 * (t ** 2)
            yb = 0.148 + 0.010 * t
            ym = 0.5 * (yt + yb)
            prof = [
                ( 0.00,       yt),
                ( hw * 0.65,  yt - 0.003),
                ( hw * 0.94,  yt - 0.010),
                ( hw,         ym + 0.003),
                ( hw * 0.94,  ym),
                ( hw,         ym - 0.004),
                ( hw * 0.88,  yb + 0.009),
                ( hw * 0.58,  yb),
                ( 0.00,       yb - 0.002),
                (-hw * 0.58,  yb),
                (-hw * 0.88,  yb + 0.009),
                (-hw,         ym - 0.004),
                (-hw * 0.94,  ym),
                (-hw,         ym + 0.003),
                (-hw * 0.94,  yt - 0.010),
                (-hw * 0.65,  yt - 0.003),
            ]
            arm_rings.append([(ax + px * uo, yo, az + pz * uo) for (uo, yo) in prof])
        add_loft_rings(bm, uv, arm_rings, close_u=True, cap_start=True, cap_end=True, smooth=True, rect=DETAIL_RECTS["arm_seam"])

        # 3. Cylindrical Motor Pod Housing (32 segs!) + Rounded Shoulder Dome + Motor Shaft
        add_cylinder_app(bm, uv, (mx, POD_BOT_Y, mz), (mx, POD_BOT_Y + 0.022, mz), 0.078, 0.094, segs=32, rect=DETAIL_RECTS["arm_grey"], bevel=0.004)
        add_cylinder_app(bm, uv, (mx, POD_BOT_Y + 0.018, mz), (mx, POD_TOP_Y - 0.010, mz), 0.095, 0.097, segs=32, rect=DETAIL_RECTS["motor_vents"], bevel=0.003)
        dome_rings = []
        for k in range(7):
            th = (math.pi * 0.46) * (k / 6.0)
            rr = max(0.034, 0.097 * math.cos(th))
            yy = (POD_TOP_Y - 0.012) + (POD_DOME_Y - (POD_TOP_Y - 0.012)) * math.sin(th)
            ring = [(mx + rr * math.cos(2 * math.pi * s / 32), yy, mz + rr * math.sin(2 * math.pi * s / 32)) for s in range(32)]
            dome_rings.append(ring)
        add_loft_rings(bm, uv, dome_rings, close_u=True, cap_start=False, cap_end=True, smooth=True, rect=DETAIL_RECTS["arm_grey"])

        # Pinion collar + slender raised black rotor shaft lifting the 2-blade prop cleanly above the dome!
        add_cylinder_app(bm, uv, (mx, POD_DOME_Y - 0.004, mz), (mx, POD_DOME_Y + 0.018, mz), 0.036, 0.026, segs=24, rect=DETAIL_RECTS["dark_abs"], bevel=0.003)
        add_cylinder_app(bm, uv, (mx, POD_DOME_Y + 0.014, mz), (mx, PROP_PIVOT_Y + 0.004, mz), 0.017, 0.015, segs=24, rect=DETAIL_RECTS["dark_abs"], bevel=0.001)

        # 4. Compact Stubby Downward Landing Skid / Foot Nub (rests squarely on Y = 0.000!)
        fx, fz = mx - ux * 0.012, mz - uz * 0.012
        add_cylinder_app(bm, uv, (fx, POD_FOOT_Y + 0.014, fz), (fx, POD_BOT_Y + 0.012, fz), 0.056, 0.072, segs=24, rect=DETAIL_RECTS["motor_vents"], bevel=0.004)
        add_cylinder_app(bm, uv, (fx, POD_FOOT_Y, fz), (fx, POD_FOOT_Y + 0.018, fz), 0.050, 0.057, segs=24, rect=DETAIL_RECTS["dark_abs"], bevel=0.004)

        # 5. Translucent Navigation LED Lens under each motor pod (Green front, Red rear!)
        led_rect = DETAIL_RECTS["led_green"] if is_front else DETAIL_RECTS["led_red"]
        lx = mx + ux * 0.066
        lz = mz + uz * 0.066
        add_box_app(bm_l, uv_l, (lx, POD_BOT_Y + 0.008, lz), (0.042, 0.024, 0.032),
                    rot_y=math.atan2(ux, uz), bevel=0.006, segs=2, rect=led_rect, smooth=True)
        # Small dark bezel frame around LED diffuser
        add_box_app(bm, uv, (mx + ux * 0.056, POD_BOT_Y + 0.012, mz + uz * 0.056), (0.052, 0.032, 0.026),
                    rot_y=math.atan2(ux, uz), bevel=0.004, segs=1, rect=DETAIL_RECTS["dark_abs"], smooth=True)

    return [
        _new_obj("Arme_Motoren", bm, mat_detail, "Arme_Motoren", "anbau", "sigma_detail.webp"),
        _new_obj("LED_Nav", bm_l, mat_led, "LED_Nav", "ruecklicht", "sigma_detail.webp"),
    ]


# =============================================================================
# 4. 4 Iconic Wrap-Around Loop Propeller Guards (`Prop_Schutz`)
# =============================================================================

def _sweep_closed_ribbon_app(bm, uv_layer, center_pts, rad_dirs, heights, thicks, n_prof=12, rect=None):
    """Sweep a smooth beveled flat-oval/stadium ribbon profile along a closed 3D curve in App coords."""
    # Precompute rounded-oval cross-section template (normalized -1..1 in radial thick & vertical height)
    prof_tpl = []
    for k in range(n_prof):
        a = 2.0 * math.pi * k / n_prof
        ca, sa = math.cos(a), math.sin(a)
        # Superellipse n=2.8 gives crisp beveled flat-oval ribbon edges!
        rx = math.copysign(abs(ca) ** 0.72, ca)
        ry = math.copysign(abs(sa) ** 0.72, sa)
        prof_tpl.append((rx, ry))

    n_pts = len(center_pts)
    rings = []
    for i in range(n_pts):
        p = center_pts[i]
        p_prev = center_pts[(i - 1) % n_pts]
        p_next = center_pts[(i + 1) % n_pts]
        t_vec = (p_next - p_prev)
        if t_vec.length < 1e-6:
            t_vec = Vector((1.0, 0.0, 0.0))
        else:
            t_vec.normalize()
        # Outward horizontal normal perpendicular to tangent (consistent around closed loop in XZ)
        n_out = Vector((t_vec.z, 0.0, -t_vec.x))
        if n_out.length < 1e-6:
            n_out = rad_dirs[i]
        else:
            n_out.normalize()
        up_v = Vector((0.0, 1.0, 0.0))
        h_half = heights[i] * 0.5
        t_half = thicks[i] * 0.5
        ring = []
        for (rx, ry) in prof_tpl:
            q = p + n_out * (rx * t_half) + up_v * (ry * h_half)
            ring.append(bm.verts.new(to_bl(q)))
        rings.append(ring)

    u0, v0, u1, v1 = _rect_inner(rect, pad=0.022) if rect else (0.0, 0.0, 1.0, 1.0)
    faces = []
    for i in range(n_pts):
        rA = rings[i]
        rB = rings[(i + 1) % n_pts]
        va, vb = i / n_pts, (i + 1) / n_pts
        for k in range(n_prof):
            kn = (k + 1) % n_prof
            f = bm.faces.new([rA[k], rA[kn], rB[kn], rB[k]])
            f.smooth = True
            ua, ub = k / n_prof, (k + 1) / n_prof
            f.loops[0][uv_layer].uv = uv_bl_from_pil(u0 + (u1 - u0) * ua, v0 + (v1 - v0) * va)
            f.loops[1][uv_layer].uv = uv_bl_from_pil(u0 + (u1 - u0) * ub, v0 + (v1 - v0) * va)
            f.loops[2][uv_layer].uv = uv_bl_from_pil(u0 + (u1 - u0) * ub, v0 + (v1 - v0) * vb)
            f.loops[3][uv_layer].uv = uv_bl_from_pil(u0 + (u1 - u0) * ua, v0 + (v1 - v0) * vb)
            faces.append(f)
    bmesh.ops.recalc_face_normals(bm, faces=faces)
    return faces


def _build_single_prop_guard(bm, uv, mx, mz, ux, uz):
    """Build one iconic SYMA Z3 wrap-around smooth rounded-teardrop / D-loop prop guard:
      - Sleek motor-pod mounting collar ring (32 segs)
      - Compact tidy twin-prong snap-in clip bracket tucked cleanly under the guard V-root
      - Closed smooth 76-segment beveled flat-oval loop ribbon with generous rounded corners
        extending strictly outside PROP_R and staying vertically well BELOW spinning blades!
    """
    px, pz = -uz, ux  # perpendicular in XZ
    col_y = 0.196

    # 1. Split mounting collar ring around the cylindrical motor pod (32 segs)
    r_in, r_out = 0.093, 0.109
    c_rings = []
    for rr, yy in (
        (r_in, col_y - 0.016),
        (r_out, col_y - 0.014),
        (r_out, col_y + 0.014),
        (r_in, col_y + 0.016),
    ):
        c_rings.append([
            (mx + rr * math.cos(2 * math.pi * s / 32), yy, mz + rr * math.sin(2 * math.pi * s / 32))
            for s in range(32)
        ])
    c_rings.append(c_rings[0])
    add_loft_rings(bm, uv, c_rings, close_u=True, cap_start=False, cap_end=False, smooth=True, rect=DETAIL_RECTS["guard_black"])

    # 2. Compact tidy Twin-Prong Snap-In Clip Bracket tucked cleanly BETWEEN the two V-arms!
    for side in (-1.0, 1.0):
        rail_a = (mx + ux * 0.088 + px * (side * 0.044), col_y - 0.016, mz + uz * 0.088 + pz * (side * 0.044))
        rail_b = (mx + ux * 0.172 + px * (side * 0.056), col_y - 0.036, mz + uz * 0.172 + pz * (side * 0.056))
        rail_c = (mx + ux * 0.176 + px * (side * 0.056), col_y - 0.078, mz + uz * 0.176 + pz * (side * 0.056))
        add_cylinder_app(bm, uv, rail_a, rail_b, 0.008, 0.007, segs=12, rect=DETAIL_RECTS["guard_black"])
        add_cylinder_app(bm, uv, rail_b, rail_c, 0.007, 0.005, segs=12, rect=DETAIL_RECTS["guard_black"], bevel=0.001)
    # Neat cross-tie bridge & subtle gusset braces staying cleanly inside the V-arms
    bar_a = (mx + ux * 0.155 + px * 0.062, col_y - 0.032, mz + uz * 0.155 + pz * 0.062)
    bar_b = (mx + ux * 0.155 - px * 0.062, col_y - 0.032, mz + uz * 0.155 - pz * 0.062)
    add_cylinder_app(bm, uv, bar_a, bar_b, 0.007, 0.007, segs=12, rect=DETAIL_RECTS["guard_black"], bevel=0.001)
    for side in (-1.0, 1.0):
        t_bot = (mx + ux * 0.155 + px * (side * 0.056), col_y - 0.032, mz + uz * 0.155 + pz * (side * 0.056))
        t_top = (mx + ux * 0.165 + px * (side * 0.125), col_y + 0.002, mz + uz * 0.165 + pz * (side * 0.125))
        add_cylinder_app(bm, uv, t_bot, t_top, 0.006, 0.006, segs=10, rect=DETAIL_RECTS["guard_black"])

    # 3. Closed Iconic Wrap-Around Smooth Rounded-Teardrop D-Loop Bumper!
    # Built from EXACT analytic C1-tangent-continuous circular arcs & straight tangent V-struts:
    #   - Outer bumper circle: centered at (0,0), radius R_out = GUARD_R (0.654 m, > 9.4 cm clear of blades!)
    #   - Left & right corner fillet circles: radius r_f = 0.120 m, internally tangent to R_out at +/-alpha (26 deg)
    #   - Exact point-to-circle tangent straight V-struts from collar roots (+/-52 deg, r=0.102) to fillet circles!
    # Zero pinch, zero wobble, zero corner kink — pure convex CAD industrial silhouette matching SYMA Z3 photo!
    ang_col = math.radians(52.0)
    r_col = 0.102
    R_out = GUARD_R
    r_f = 0.120
    alpha = math.radians(26.0)
    d_c = R_out - r_f
    cL = Vector((d_c * math.cos(alpha), d_c * math.sin(alpha)))
    pL_root = Vector((r_col * math.cos(ang_col), r_col * math.sin(ang_col)))

    # Exact tangent from pL_root to outer +Y side of fillet circle (cL, r_f)
    v_rc = cL - pL_root
    L_rc = v_rc.length
    th_back = math.atan2(-v_rc.y, -v_rc.x)
    if th_back < 0.0:
        th_back += 2.0 * math.pi
    phi_t = math.acos(r_f / L_rc)
    th_t1 = th_back - phi_t  # outer +Y tangent normal angle around cL (~125 deg)
    pL_t1 = Vector((cL.x + r_f * math.cos(th_t1), cL.y + r_f * math.sin(th_t1)))

    cR = Vector((cL.x, -cL.y))
    pR_t1 = Vector((pL_t1.x, -pL_t1.y))
    pR_root = Vector((pL_root.x, -pL_root.y))

    raw_local = []
    # 1. Left straight tangent V-strut: pL_root -> pL_t1 (12 samples)
    for i in range(12):
        t = i / 12.0
        p = pL_root.lerp(pL_t1, t)
        raw_local.append((p.x, p.y, 0.0))
    # 2. Left circular fillet arc: th_t1 -> +alpha (16 samples, silky exact C1 corner!)
    for i in range(16):
        t = i / 16.0
        a = th_t1 + (alpha - th_t1) * t
        px_l = cL.x + r_f * math.cos(a)
        py_l = cL.y + r_f * math.sin(a)
        raw_local.append((px_l, py_l, t ** 0.7))
    # 3. Outer sweeping concentric circular arc: +alpha -> -alpha (24 samples at exact R_out!)
    for i in range(25):
        t = i / 24.0
        a = alpha * (1.0 - 2.0 * t)
        raw_local.append((R_out * math.cos(a), R_out * math.sin(a), 1.0))
    # 4. Right circular fillet arc: -alpha -> -th_t1 (16 samples, exact mirror!)
    for i in range(1, 17):
        t = i / 16.0
        a = -alpha + (-th_t1 + alpha) * t
        px_r = cR.x + r_f * math.cos(a)
        py_r = cR.y + r_f * math.sin(a)
        raw_local.append((px_r, py_r, (1.0 - t) ** 0.7))
    # 5. Right straight tangent V-strut: pR_t1 -> pR_root (12 samples)
    for i in range(1, 13):
        t = i / 12.0
        p = pR_t1.lerp(pR_root, t)
        raw_local.append((p.x, p.y, 0.0))
    # 6. Inner collar arc closing loop inside collar wall (8 samples)
    for i in range(1, 8):
        t = i / 8.0
        a = -ang_col + 2.0 * ang_col * t
        raw_local.append((r_col * math.cos(a), r_col * math.sin(a), -1.0))

    n_lp = len(raw_local)
    xs = [q[0] for q in raw_local]
    ys = [q[1] for q in raw_local]
    bs = [max(0.0, q[2]) for q in raw_local]
    # 1 tiny pass ONLY on ribbon-height blend `bs` so thickness transition is silky while curve stays 100% exact CAD!
    for _ in range(3):
        nbs = list(bs)
        for i in range(n_lp):
            if raw_local[i][2] < 0.0:
                continue
            nbs[i] = 0.25 * bs[(i - 1) % n_lp] + 0.50 * bs[i] + 0.25 * bs[(i + 1) % n_lp]
        bs = nbs

    center_pts, rad_dirs, heights, thicks = [], [], [], []
    for i in range(n_lp):
        lx, ly, rb = xs[i], ys[i], bs[i]
        rr = math.hypot(lx, ly)
        frac_r = max(0.0, min(1.0, (rr - r_col) / (GUARD_R - r_col)))
        yy = col_y + 0.026 * (frac_r ** 1.35)
        wx = mx + ux * lx + px * ly
        wz = mz + uz * lx + pz * ly
        center_pts.append(Vector((wx, yy, wz)))
        rd = Vector((wx - mx, 0.0, wz - mz))
        rad_dirs.append(rd.normalized() if rd.length > 1e-5 else Vector((ux, 0.0, uz)))
        heights.append(0.020 + 0.026 * rb)
        thicks.append(0.014 + 0.002 * rb)

    _sweep_closed_ribbon_app(bm, uv, center_pts, rad_dirs, heights, thicks, n_prof=12, rect=DETAIL_RECTS["guard_black"])


def build_prop_guards(mat_detail):
    bm, uv = _new_bm()
    for tag, mx, mz, sd, hx, hz, rx, rz, is_front in MOTOR_SPEC:
        d_vec = Vector((mx - hx, 0.0, mz - hz)).normalized()
        _build_single_prop_guard(bm, uv, mx, mz, d_vec.x, d_vec.z)
    return _new_obj("Prop_Schutz", bm, mat_detail, "Prop_Schutz", "anbau", "sigma_detail.webp")


# =============================================================================
# 5. 4 Wide Matte-Black 2-Blade Swept Propellers + Chrome Spinner Caps + Disks
# =============================================================================

def _add_wide_sigma_blade(bm, uv_layer, mx, py, mz, base_ang, spin_dir, radius=PROP_R, r0=0.036):
    """Wide-chord swept matte-black 2-blade airfoil matching the SYMA Z3 Profi photo!"""
    n_span = 14
    n_prof = 14
    # Smooth NACA-like cambered thin drone propeller airfoil cross-section
    prof = []
    for k in range(n_prof):
        th = 2.0 * math.pi * k / n_prof
        s = 0.5 * (1.0 - math.cos(th))
        xc = 0.44 - s  # slightly forward pitch axis
        yt = 0.115 * (2.969 * math.sqrt(max(0.0, s)) - 1.26 * s - 3.516 * s * s + 2.843 * s ** 3 - 1.015 * s ** 4)
        camber = 0.038 * math.sin(math.pi * s)
        yc = camber + (yt if th < math.pi else -yt)
        prof.append((xc, yc))

    rad_dir = Vector((math.cos(base_ang), 0.0, math.sin(base_ang)))
    tan_dir = Vector((-math.sin(base_ang) * spin_dir, 0.0, math.cos(base_ang) * spin_dir))
    up_dir = Vector((0.0, 1.0, 0.0))

    rings = []
    for i in range(n_span + 1):
        t = i / n_span
        r = r0 + (radius - r0) * t
        # Iconic SYMA Z3 broad paddle-blade chord envelope:
        # Slim root neck -> bold wide mid/outer paddle staying full out to t=0.88 -> rounded-square paddle tip!
        if t < 0.20:
            u_in = t / 0.20
            chord = 0.048 + 0.104 * (math.sin(u_in * math.pi * 0.5) ** 0.85)
        elif t < 0.86:
            u_mid = (t - 0.20) / 0.66
            chord = 0.152 + 0.012 * math.sin(u_mid * math.pi) - 0.036 * (u_mid ** 1.6)
        else:
            u_tip = (t - 0.86) / 0.14
            chord = 0.116 * max(0.42, math.sqrt(max(0.10, 1.0 - (u_tip * 0.92) ** 2)))
        thick = chord * (0.98 - 0.52 * t)
        # Authentic helical aerodynamic pitch twist (24 deg at root -> 10 deg at tip)
        pitch = math.radians(24.0 - 14.0 * (t ** 0.85))
        # Subtle graceful sweep matching the broad flat-leading / curved-trailing SYMA Z3 blades
        sweep = -spin_dir * (0.024 * math.sin(math.pi * t) - 0.014 * (t ** 2.0))

        ring = []
        for (xc, yc) in prof:
            lx, ly = xc * chord, yc * thick
            tx = lx * math.cos(pitch) - ly * math.sin(pitch)
            ty = lx * math.sin(pitch) + ly * math.cos(pitch)
            p_app = Vector((mx, py, mz)) + rad_dir * r + tan_dir * (tx + sweep) + up_dir * (ty + 0.008 * t * t)
            ring.append(bm.verts.new(to_bl(p_app)))
        rings.append((t, ring))

    faces = []
    for i in range(n_span):
        t0, rA = rings[i]
        t1, rB = rings[i + 1]
        for k in range(n_prof):
            kn = (k + 1) % n_prof
            uA = 0.03 + 0.44 * (k / n_prof)
            uB = 0.03 + 0.44 * ((k + 1) / n_prof)
            f = bm.faces.new([rA[k], rA[kn], rB[kn], rB[k]])
            f.smooth = True
            f.loops[0][uv_layer].uv = uv_bl_from_pil(uA, 0.03 + 0.94 * t0)
            f.loops[1][uv_layer].uv = uv_bl_from_pil(uB, 0.03 + 0.94 * t0)
            f.loops[2][uv_layer].uv = uv_bl_from_pil(uB, 0.03 + 0.94 * t1)
            f.loops[3][uv_layer].uv = uv_bl_from_pil(uA, 0.03 + 0.94 * t1)
            faces.append(f)
    f_root = bm.faces.new(rings[0][1][::-1])
    f_tip = bm.faces.new(rings[-1][1])
    for lp in f_root.loops:
        lp[uv_layer].uv = uv_bl_from_pil(0.25, 0.04)
    for lp in f_tip.loops:
        lp[uv_layer].uv = uv_bl_from_pil(0.25, 0.96)
    faces.extend([f_root, f_tip])
    return faces


def build_rotors_and_disks(mat_prop, mat_disk):
    """4x wide matte-black 2-blade propellers with gleaming chrome bullet spinner caps + 4 blur disks."""
    objs = []
    # Natural staggered rest angles closely echoing ref_crop_drone.png!
    rest_phases = [
        math.radians(82.0),   # FL (upper-right in hero photo)
        math.radians(15.0),   # FR (bottom-left foreground in hero photo)
        math.radians(-18.0),  # RL (top-back in hero photo)
        math.radians(66.0),   # RR (far-left in hero photo)
    ]
    chrome_rect = (0.54, 0.04, 0.96, 0.46)
    hub_rect    = (0.54, 0.54, 0.96, 0.96)

    for idx, (tag, mx, mz, sd, *_) in enumerate(MOTOR_SPEC):
        bm, uv = _new_bm()

        # 1. Matte-black propeller central hub sleeve (24 segs)
        add_cylinder_app(bm, uv, (mx, PROP_PIVOT_Y - 0.022, mz), (mx, PROP_PIVOT_Y + 0.016, mz),
                         0.045, 0.042, segs=24, rect=hub_rect, bevel=0.004, smooth_side=True)

        # 2. Iconic Gleaming Polished CHROME Bullet/Cone Spinner Cap (32 segs x 8 rings!)
        cap_rings = []
        y0_c, y1_c = PROP_PIVOT_Y + 0.014, PROP_PIVOT_Y + 0.056
        for k in range(8):
            t = k / 7.0
            # Sleek bullet-ogive profile matching the bright silver caps in ref_crop_drone.png!
            rr = 0.038 * math.cos(t * math.pi * 0.48)
            rr = max(0.003, rr)
            yy = y0_c + (y1_c - y0_c) * (t ** 0.85)
            cap_rings.append([
                (mx + rr * math.cos(2 * math.pi * s / 32), yy, mz + rr * math.sin(2 * math.pi * s / 32))
                for s in range(32)
            ])
        add_loft_rings(bm, uv, cap_rings, close_u=True, cap_start=False, cap_end=True, smooth=True, rect=chrome_rect)

        # 3. 2 Wide Matte-Black Swept Airfoil Blades
        p0 = rest_phases[idx]
        for bi in range(2):
            _add_wide_sigma_blade(bm, uv, mx, PROP_PIVOT_Y, mz, p0 + math.pi * bi, sd, radius=PROP_R)

        objs.append(_new_obj(
            f"Rotor_{tag}", bm, mat_prop, f"Rotor_{tag}", "anbau", "sigma_prop.webp",
            extra={"quadRotor": True, "blatt": True, "quadIdx": idx, "pivot": [mx, PROP_PIVOT_Y, mz], "spinDir": sd},
        ))

        # 4. Translucent 2-Blade Motion-Blur Disk (32 segs)
        bm_d, uv_d = _new_bm()
        segs = 32
        r_in, r_out = 0.052, PROP_R
        vi = [bm_d.verts.new(to_bl((mx + r_in * math.cos(2 * math.pi * s / segs), PROP_DISK_Y, mz + r_in * math.sin(2 * math.pi * s / segs)))) for s in range(segs)]
        vo = [bm_d.verts.new(to_bl((mx + r_out * math.cos(2 * math.pi * s / segs), PROP_DISK_Y, mz + r_out * math.sin(2 * math.pi * s / segs)))) for s in range(segs)]
        for s in range(segs):
            sn = (s + 1) % segs
            a0, a1 = 2 * math.pi * s / segs, 2 * math.pi * sn / segs
            f = bm_d.faces.new([vi[s], vo[s], vo[sn], vi[sn]])
            f.smooth = True
            f.loops[0][uv_d].uv = (0.5 + 0.5 * (r_in / r_out) * math.cos(a0), 0.5 + 0.5 * (r_in / r_out) * math.sin(a0))
            f.loops[1][uv_d].uv = (0.5 + 0.5 * math.cos(a0), 0.5 + 0.5 * math.sin(a0))
            f.loops[2][uv_d].uv = (0.5 + 0.5 * math.cos(a1), 0.5 + 0.5 * math.sin(a1))
            f.loops[3][uv_d].uv = (0.5 + 0.5 * (r_in / r_out) * math.cos(a1), 0.5 + 0.5 * (r_in / r_out) * math.sin(a1))

        objs.append(_new_obj(
            f"RotorDisk_{tag}", bm_d, mat_disk, f"RotorDisk_{tag}", "rotordisk", "sigma_disk.webp",
            extra={"quadDisk": True, "quadIdx": idx, "pivot": [mx, PROP_PIVOT_Y, mz], "spinDir": sd},
        ))
    return objs


# =============================================================================
# 6. Minimal HD-Camera Cockpit (`cockpit.json` + `cockpit.bin`, k16-packed)
# =============================================================================

def build_hd_cockpit_export(mat_cockpit):
    """Ultra-clean peripheral underside nose visor lip & slim optical lens-hood frame
    at the outer ~3% edge of the 74-deg FOV (-4 deg pitch) for an unobstructed HD drone feed."""
    bm_v, uv_v = _new_bm()
    bm_t, uv_t = _new_bm()
    abs_rect = (0.04, 0.04, 0.46, 0.96)
    org_rect = (0.54, 0.04, 0.96, 0.96)

    pitch = math.radians(COCKPIT_PITCH_DEG)
    fwd = Vector((0.0, math.sin(pitch), math.cos(pitch))).normalized()
    up_v = Vector((0.0, math.cos(pitch), -math.sin(pitch))).normalized()
    right_v = Vector((1.0, 0.0, 0.0))
    eye = Vector(VR_EYE)

    def ck_pt(lx, ly, d):
        p = eye + right_v * lx + up_v * ly + fwd * d
        return (p.x, p.y, p.z)

    # At d = 0.24 m ahead of VR_EYE:
    # Vertical half-FOV (37 deg) -> half_h = 0.1809 m; Horizontal half-FOV (16:9) -> half_w = 0.3215 m.
    # Place sleek arched upper nose-visor overhang at ly = +0.175..+0.194 (barely framing top ~2.5%!)
    d_vis = 0.24
    visor_rings = []
    for k in range(17):
        u = -1.0 + 2.0 * (k / 16.0)
        lx = u * 0.315
        # Subtle curved nose-brow arch (higher in center for 100% open center sky, curves softly down at far corners)
        arch_y = 0.180 - 0.018 * (u ** 4)
        prof = [
            ck_pt(lx, arch_y,          d_vis - 0.020),
            ck_pt(lx, arch_y + 0.018,  d_vis - 0.020),
            ck_pt(lx, arch_y + 0.018,  d_vis + 0.012),
            ck_pt(lx, arch_y + 0.002,  d_vis + 0.012),
        ]
        visor_rings.append(prof)
    add_loft_rings(bm_v, uv_v, visor_rings, close_u=True, cap_start=True, cap_end=True, smooth=True, rect=abs_rect)

    # Ultra-slim outer optical bezel cheeks at far left/right ~98% of horizontal FOV + hair-thin Sigma orange accent
    for sgn in (-1.0, 1.0):
        add_box_app(bm_v, uv_v, ck_pt(sgn * 0.324, 0.0, d_vis), (0.008, 0.340, 0.022),
                    rot_x=-pitch, bevel=0.002, segs=1, rect=abs_rect, smooth=True)
        add_box_app(bm_t, uv_t, ck_pt(sgn * 0.319, 0.0, d_vis - 0.002), (0.0018, 0.095, 0.006),
                    rot_x=-pitch, bevel=0.0005, segs=1, rect=org_rect, smooth=False)

    obj_v = _new_obj("CK_NoseVisor", bm_v, mat_cockpit, "HD_Cam_Visor", "cockpit", "sigma_cockpit.webp")
    obj_t = _new_obj("CK_SigmaTrim", bm_t, mat_cockpit, "HD_Cam_Trim", "cockpit", "sigma_cockpit.webp")
    ck_objs = [obj_v, obj_t]

    depsgraph = bpy.context.evaluated_depsgraph_get()
    ecken_all, idx_all, teile = [], [], []
    e0, i0 = 0, 0
    for obj in ck_objs:
        oe = obj.evaluated_get(depsgraph)
        me = oe.to_mesh()
        me.calc_loop_triangles()
        uv_layer = me.uv_layers.active.data if me.uv_layers.active else None
        vmap, verts, tris = {}, [], []
        for tri in me.loop_triangles:
            fi = []
            for li in tri.loops:
                lp = me.loops[li]
                v = me.vertices[lp.vertex_index]
                cn = lp.normal if hasattr(lp, "normal") else v.normal
                u, vv = (uv_layer[li].uv[0], 1.0 - uv_layer[li].uv[1]) if uv_layer else (0.5, 0.5)
                key = (lp.vertex_index, int(round(cn.x * 500)), int(round(cn.y * 500)), int(round(cn.z * 500)), int(round(u * 2000)), int(round(vv * 2000)))
                vi = vmap.get(key)
                if vi is None:
                    vi = len(verts)
                    vmap[key] = vi
                    verts.append((-v.co.x, v.co.z, v.co.y, -cn.x, cn.z, cn.y, u, vv))
                fi.append(vi)
            if fi[0] != fi[1] and fi[1] != fi[2] and fi[0] != fi[2]:
                tris.extend(fi)
        oe.to_mesh_clear()
        E = np.asarray(verts, dtype="<f4")
        I = np.asarray(tris, dtype="<u2")
        ecken_all.append(E)
        idx_all.append(I)
        teile.append({
            "name": obj["os_name"],
            "gruppe": "fest",
            "rolle": "cockpit",
            "ecke0": int(e0),
            "ecken": int(len(E)),
            "index0": int(i0),
            "indizes": int(len(I)),
            "rough": 0.36 if "Visor" in obj["os_name"] else 0.26,
            "metal": 0.16 if "Visor" in obj["os_name"] else 0.04,
        })
        e0 += len(E)
        i0 += len(I)

    E_tot = np.concatenate(ecken_all, axis=0)
    I_tot = np.concatenate(idx_all, axis=0)
    meta_raw = {
        "version": 2,
        "style": "aircraft_rcdrohne_sigma",
        "atlas": "img/autos/rcdrohne_sigma/sigma_cockpit.webp",
        "vr_eye": list(VR_EYE),
        "hide_old_interior": False,
        "ecken": int(len(E_tot)),
        "indizes": int(len(I_tot)),
        "indexAb": int(E_tot.nbytes),
        "teile": teile,
    }
    meta_k16, raw_k16 = bin_kompakt.packen(meta_raw, E_tot, I_tot)
    with open(os.path.join(OUT_DIR, "cockpit.bin"), "wb") as f:
        f.write(raw_k16)
    with open(os.path.join(OUT_DIR, "cockpit.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_k16, f, ensure_ascii=False, indent=1)
    print(f"SIGMA COCKPIT k16: {len(E_tot)} verts, {len(I_tot)//3} tris, {len(raw_k16)} bytes")
    return ck_objs


# =============================================================================
# 7. OmegaSim Binary & Metadata Export (`auto.bin`, `auto.json`, `LIZENZ.txt`)
# =============================================================================

def export_omegasim(objs):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    ecken_all, idx_all, teile = [], [], []
    e0, i0 = 0, 0
    lo_all = np.array([1e9, 1e9, 1e9], dtype=np.float32)
    hi_all = np.array([-1e9, -1e9, -1e9], dtype=np.float32)

    for obj in objs:
        oe = obj.evaluated_get(depsgraph)
        me = oe.to_mesh()
        me.calc_loop_triangles()
        uv_layer = me.uv_layers.active.data if me.uv_layers.active else None
        vmap, verts, tris = {}, [], []
        for tri in me.loop_triangles:
            fi = []
            for li in tri.loops:
                lp = me.loops[li]
                v = me.vertices[lp.vertex_index]
                cn = lp.normal if hasattr(lp, "normal") else v.normal
                u, vv = (uv_layer[li].uv[0], 1.0 - uv_layer[li].uv[1]) if uv_layer else (0.5, 0.5)
                key = (lp.vertex_index, int(round(cn.x * 500)), int(round(cn.y * 500)), int(round(cn.z * 500)), int(round(u * 2000)), int(round(vv * 2000)))
                vi = vmap.get(key)
                if vi is None:
                    vi = len(verts)
                    vmap[key] = vi
                    verts.append((-v.co.x, v.co.z, v.co.y, -cn.x, cn.z, cn.y, u, vv))
                fi.append(vi)
            if fi[0] != fi[1] and fi[1] != fi[2] and fi[0] != fi[2]:
                tris.extend(fi)
        oe.to_mesh_clear()

        if len(verts) > MAX_VERTS_PER_PART:
            raise RuntimeError(f"Part {obj.name} exceeds uint16 limit: {len(verts)} verts")
        if len(verts) == 0 or len(tris) == 0:
            raise RuntimeError(f"Part {obj.name} is empty!")

        E = np.asarray(verts, dtype="<f4")
        I = np.asarray(tris, dtype="<u2")
        lo_all = np.minimum(lo_all, E[:, :3].min(axis=0))
        hi_all = np.maximum(hi_all, E[:, :3].max(axis=0))
        ecken_all.append(E)
        idx_all.append(I)
        extra = json.loads(obj.get("os_extra", "{}"))
        t = {
            "name": obj.get("os_name", obj.name),
            "rolle": obj.get("os_rolle", "anbau"),
            "gruppe": obj.get("os_gruppe", "auto"),
            "tex": obj.get("os_tex", "sigma_detail.webp"),
            "ecke0": int(e0),
            "ecken": int(len(E)),
            "index0": int(i0),
            "indizes": int(len(I)),
        }
        t.update(extra)
        teile.append(t)
        e0 += len(E)
        i0 += len(I)

    E_tot = np.concatenate(ecken_all, axis=0)
    I_tot = np.concatenate(idx_all, axis=0)
    bin_path = os.path.join(OUT_DIR, "auto.bin")
    with open(bin_path, "wb") as f:
        f.write(E_tot.tobytes())
        f.write(I_tot.tobytes())

    laenge = float(hi_all[2] - lo_all[2])
    breite = float(hi_all[0] - lo_all[0])
    hoehe = float(hi_all[1] - lo_all[1])
    reifen = {"radius": 0.14, "breite": 0.08, "spur": 1.64, "bodenfreiheit": 0.0}

    # Build navigation lights matching the 4 motor pod LED lenses + subtle top amber status LED
    flug_lichter = []
    for tag, mx, mz, sd, hx, hz, rx, rz, is_front in MOTOR_SPEC:
        d_vec = Vector((mx - hx, 0.0, mz - hz)).normalized()
        lx = round(mx + d_vec.x * 0.082, 3)
        lz = round(mz + d_vec.z * 0.082, 3)
        flug_lichter.append({
            "art": "nav",
            "pos": [lx, round(POD_BOT_Y + 0.008, 3), lz],
            "farbe": [0.12, 1.0, 0.36] if is_front else [1.0, 0.16, 0.14],
            "gr": 0.16,
        })
    flug_lichter.append({
        "art": "beacon",
        "pos": [0.0, 0.286, 0.102],
        "farbe": [1.0, 0.56, 0.12],
        "gr": 0.10,
    })

    meta = {
        "name": "Sigma",
        "kennung": "rcdrohne_sigma",
        "quelle": "Eigenbau in Blender 5.3 (tools/blender_rcdrohne_sigma.py)",
        "lizenz": "AGPL-3.0 (eigenes OmegaSim-Modell, siehe LIZENZ.txt)",
        "koordinaten": "m; +x links, +y oben, +z vorn",
        "ecken": int(len(E_tot)),
        "indizes": int(len(I_tot)),
        "indexAb": int(E_tot.nbytes),
        "schritt": 32,
        "teile": teile,
        "helikopter": True,
        "drohne": True,
        "drohneSigma": True,
        "quadRotoren": [[mx, PROP_PIVOT_Y, mz, sd] for (_, mx, mz, sd, *_) in MOTOR_SPEC],
        "flugLichter": flug_lichter,
        "unten": round(float(lo_all[1]), 4),
        "physik": {
            "masse": 0.42,
            "schwerpunktHoehe": 0.0,
            "radstand": round(laenge * 0.58, 3),
            "a": round(laenge * 0.29, 3),
            "b": round(laenge * 0.29, 3),
            "vorderachse": round(laenge * 0.29, 3),
            "hinterachse": round(-laenge * 0.29, 3),
            "laenge": round(laenge, 3),
            "breite": round(breite, 3),
            "hoehe": round(hoehe, 3),
            "reifen": {"vorn": dict(reifen), "hinten": dict(reifen)},
        },
        "steckbrief": {
            "charakter": {
                "de": "Faltbare Sigma Z3 Profi Kameradrohne mit selbststabilisierendem Optical-Flow-Schwebeflug, integrierter HD-Frontkamera, 360°-Propellerschutzbügeln und leisen Zweiblatt-Rotoren.",
                "en": "Foldable Sigma Z3 Profi camera quadcopter with self-stabilizing optical-flow hover, integrated front HD camera, wrap-around loop prop guards and smooth 2-blade rotors.",
                "es": "Dron plegable con cámara Sigma Z3 Profi con vuelo estacionario autoestabilizado Optical-Flow, cámara HD frontal integrada, protectores envolventes y hélices bipala.",
            },
            "motor": {
                "de": "4x Elektro-Quadromotor mit 2-Blatt-Rotoren & Optical-Flow-Sensor",
                "en": "4x electric quad motors with 2-blade props & optical-flow sensor",
                "es": "4x motores eléctricos con hélices bipala y sensor Optical-Flow",
            },
        },
        "vr_eye": list(VR_EYE),
        "cockpitFov": COCKPIT_FOV_DEG,
        "cockpitPitchDeg": COCKPIT_PITCH_DEG,
        "cockpitAusblenden": ["Verglasung", "HD_Kamera"],
    }
    with open(os.path.join(OUT_DIR, "auto.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    with open(os.path.join(OUT_DIR, "LIZENZ.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write("Sigma Z3 Profi Kameradrohne (rcdrohne_sigma)\nEigenbau fuer OmegaSim, erstellt in Blender 5.3 mit tools/blender_rcdrohne_sigma.py.\nLizenz: AGPL-3.0 (wie OmegaSim).\n")
    print(f"SIGMA EXPORT: {len(E_tot)} verts, {len(I_tot)//3} tris, {len(teile)} parts, "
          f"auto.bin={os.path.getsize(bin_path)} B, min_y={lo_all[1]:.4f}, len={laenge:.2f} m, w={breite:.2f} m, h={hoehe:.2f} m")
    for t in teile:
        print(f"  part {t['name']:16s}: {t['ecken']:5d} verts, {t['indizes']//3:5d} tris, rolle={t['rolle']}, tex={t['tex']}")


# =============================================================================
# 8. Studio Preview (`vorschau.webp`) & 4+1 Cycles Proof Renders
# =============================================================================

def _look_at(cam_obj, target):
    cam_obj.rotation_euler = (Vector(target) - cam_obj.location).to_track_quat("-Z", "Y").to_euler()


def _setup_studio_lighting(scene):
    world = bpy.data.worlds.new("SigmaStudioWorld")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.12, 0.14, 0.17, 1.0)
    ramp.color_ramp.elements[1].position = 0.55
    ramp.color_ramp.elements[1].color = (0.68, 0.72, 0.78, 1.0)
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 0.72
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    def add_area(name, loc, target, energy, size, color):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = energy
        ld.size = size
        ld.color = color
        lo = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(lo)
        lo.location = loc
        _look_at(lo, target)

    # High-contrast editorial product softboxes: rich dark charcoal body, vivid orange pops & crisp chrome glints
    add_area("Key",  (3.2,  3.2, 3.2), (0.0, 0.0, 0.19), 520, 2.6, (1.00, 0.98, 0.95))
    add_area("Fill", (-3.8, 2.2, 1.9), (0.0, 0.0, 0.19), 210, 3.2, (0.84, 0.91, 1.00))
    add_area("Rim",  (-1.8, -3.5, 2.5), (0.0, 0.0, 0.21), 420, 2.6, (0.98, 0.99, 1.00))


def render_showcases(objs, ck_objs):
    for o in objs:
        if o.get("os_rolle") == "rotordisk":
            o.hide_render = True
    for o in ck_objs:
        o.hide_render = True

    scene = bpy.context.scene
    dev = cycles_utils.setup_cycles(scene, samples=36, use_denoise=True, prefer_gpu=True)
    print("Cycles device:", dev)
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = -0.18
    _setup_studio_lighting(scene)

    cam_d = bpy.data.cameras.new("Cam")
    cam = bpy.data.objects.new("Cam", cam_d)
    scene.collection.objects.link(cam)
    scene.camera = cam

    bpy.ops.mesh.primitive_plane_add(size=36.0, location=(0.0, 0.0, 0.0))
    floor = bpy.context.active_object
    fm = bpy.data.materials.new("StudioFloor")
    fm.use_nodes = True
    fb = fm.node_tree.nodes.get("Principled BSDF")
    fb.inputs["Base Color"].default_value = (0.46, 0.48, 0.52, 1.0)
    fb.inputs["Roughness"].default_value = 0.54
    floor.data.materials.append(fm)

    def shoot(path, loc, target, lens=42.0, fov_v_deg=None, ortho_scale=None, w=1280, h=720, transparent=False, samples=36):
        scene.cycles.samples = samples
        if ortho_scale is not None:
            cam_d.type = "ORTHO"
            cam_d.ortho_scale = ortho_scale
        else:
            cam_d.type = "PERSP"
            if fov_v_deg is not None:
                cam_d.lens_unit = "FOV"
                cam_d.sensor_fit = "VERTICAL"
                cam_d.angle = math.radians(fov_v_deg)
            else:
                cam_d.lens_unit = "MILLIMETERS"
                cam_d.lens = lens
        cam.location = loc
        _look_at(cam, target)
        scene.render.resolution_x = w
        scene.render.resolution_y = h
        scene.render.film_transparent = transparent
        scene.render.image_settings.file_format = "PNG"
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)

    # 1. OmegaSim Garage Preview WebP (640x360 transparent -> studio gradient + soft shadow)
    # Full 4-guard framing matching user's exact SYMA Z3 photo angle with generous clean margins!
    floor.hide_render = True
    prev_tmp = os.path.join(tempfile.gettempdir(), "sigma_prev_rgba.png")
    shoot(prev_tmp, (3.25, 2.82, 1.98), (0.0, -0.05, 0.18), lens=36.0, w=640, h=360, transparent=True, samples=40)
    rgba = Image.open(prev_tmp).convert("RGBA")
    sh = Image.new("RGBA", rgba.size, (0, 0, 0, 0))
    alpha_arr = np.asarray(rgba.getchannel("A"), dtype=np.float32)
    ys, xs = np.nonzero(alpha_arr > 25)
    if len(xs):
        x0, x1, yb = int(xs.min()), int(xs.max()), int(ys.max())
        m = Image.new("L", rgba.size, 0)
        ImageDraw.Draw(m).ellipse([x0 + 64, yb - 22, x1 - 64, yb + 8], fill=115)
        m = m.filter(ImageFilter.GaussianBlur(14))
        sh.putalpha(m)
    sh.alpha_composite(rgba)
    vorschau_bilder.auf_hintergrund(sh).save(os.path.join(OUT_DIR, "vorschau.webp"), "WEBP", quality=88, method=6)
    try:
        os.remove(prev_tmp)
    except OSError:
        pass

    if PROOF_DIR:
        os.makedirs(PROOF_DIR, exist_ok=True)
        floor.hide_render = False

        # Shot 1: 01_hero_3_4.png (matching user's exact SYMA Z3 photo angle, ALL 4 prop guards fully in frame!)
        shoot(os.path.join(PROOF_DIR, "01_hero_3_4.png"),
              (3.20, 2.78, 1.94), (0.0, -0.05, 0.18), lens=36.0, w=1280, h=720, samples=40)

        # Shot 2: 02_top_orthographic.png (dead overhead with nose +Z pointing UP!)
        cam.location = (0.0, -0.04, 4.50)
        cam.rotation_euler = (0.0, 0.0, 0.0)
        cam_d.type = "ORTHO"
        cam_d.ortho_scale = 3.25
        scene.cycles.samples = 32
        scene.render.resolution_x = 1024
        scene.render.resolution_y = 1024
        scene.render.film_transparent = False
        scene.render.filepath = os.path.join(PROOF_DIR, "02_top_orthographic.png")
        bpy.ops.render.render(write_still=True)

        # Shot 3: 03_front_camera_closeup.png (macro front nose, HD cam lens, SIGMA text, orange button & front arm dots)
        shoot(os.path.join(PROOF_DIR, "03_front_camera_closeup.png"),
              (0.90, 1.46, 0.58), (0.0, 0.24, 0.18), lens=54.0, w=1280, h=720, samples=40)

        # Shot 4: 04_side_profile.png (clean right-side profile showing Y=0 ground contact, belly clearance, prop/guard height stagger!)
        shoot(os.path.join(PROOF_DIR, "04_side_profile.png"),
              (4.75, -0.04, 0.30), (0.0, -0.04, 0.18), lens=44.0, w=1280, h=720, samples=32)

        # Shot 5: 05_cockpit_onboard.png (HD-camera onboard cockpit proof, HD_Kamera & Verglasung hidden!)
        for o in objs:
            if o.get("os_name") in ("Verglasung", "HD_Kamera"):
                o.hide_render = True
        for o in ck_objs:
            o.hide_render = False
        eye_bl = to_bl(VR_EYE)
        pitch_r = math.radians(COCKPIT_PITCH_DEG)
        tgt_app = (VR_EYE[0], VR_EYE[1] + 5.0 * math.sin(pitch_r), VR_EYE[2] + 5.0 * math.cos(pitch_r))
        shoot(os.path.join(PROOF_DIR, "05_cockpit_onboard.png"),
              eye_bl, to_bl(tgt_app), fov_v_deg=COCKPIT_FOV_DEG, w=960, h=540, samples=24)
        print("Saved all Sigma Z3 proof renders to", PROOF_DIR)


def main():
    cycles_utils.clear_scene()
    with tempfile.TemporaryDirectory() as tex_dir:
        tex_files = generate_textures(tex_dir)
        mats = {
            "body":    make_mat("Sigma_Body",    tex_files["body"],    coat=0.14),
            "detail":  make_mat("Sigma_Detail",  tex_files["detail"],  coat=0.08),
            "led":     make_mat("Sigma_LED",     tex_files["detail"],  emis_strength=5.0),
            "prop":    make_mat("Sigma_Prop",    tex_files["prop"],    coat=0.16),
            "glas":    make_mat("Sigma_Glas",    tex_files["glas"],    is_glass=True),
            "disk":    make_mat("Sigma_Disk",    tex_files["disk"],    is_disk=True),
            "cockpit": make_mat("Sigma_Cockpit", tex_files["cockpit"], coat=0.10),
        }
        objs = []
        objs.extend(build_fuselage(mats["body"], mats["detail"]))
        objs.extend(build_hd_camera(mats["detail"], mats["glas"]))
        objs.extend(build_arms_motors_leds(mats["detail"], mats["led"]))
        objs.append(build_prop_guards(mats["detail"]))
        objs.extend(build_rotors_and_disks(mats["prop"], mats["disk"]))

        ck_objs = build_hd_cockpit_export(mats["cockpit"])
        export_omegasim(objs)
        render_showcases(objs, ck_objs)


if __name__ == "__main__":
    main()
