#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""AAA / Film-Reference Blender 5.3 generator for the 5" 6S FPV Racing Drone
(`rcdrohne`) in OmegaSim (img/autos/rcdrohne/).

Exports:
  - img/autos/rcdrohne/auto.bin      (float32 <8f verts + uint16 <H indices)
  - img/autos/rcdrohne/auto.json     (OmegaSim metadata, helikopter=True, drohne=True, quadRotor pivots)
  - img/autos/rcdrohne/cockpit.bin   (k16-packed sleek outer FPV camera-cage side cheeks)
  - img/autos/rcdrohne/cockpit.json  (OmegaSim v2 cockpit metadata, vr_eye, k16 quant)
  - img/autos/rcdrohne/*.webp        (compact runtime PBR albedo/disk textures)
  - img/autos/rcdrohne/vorschau.webp (640x360 Cycles 3/4 hero on OmegaSim studio gradient)
  - img/autos/rcdrohne/LIZENZ.txt
  - <artifact_dir>/drohne_studio_hero.png    (1280x720 Cycles 3/4 hero)
  - <artifact_dir>/drohne_studio_closeup.png (1280x720 2x2 Cycles macro proof sheet)
  - <artifact_dir>/drohne_fpv_cockpit.png    (1280x720 Cycles 96deg FPV onboard proof)

Coordinate contract (determinant +1, preserves winding and normals):
  App (+X left, +Y up, +Z front) <-> Blender (-X right, +Y front, +Z up)
    bl  = (-ax, az, ay)
    app = (-bx, bz, by)
    v_app = 1.0 - v_bl

Usage:
  blender --background --python tools/blender_rcdrohne.py -- [artifact_dir]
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

OUT_DIR = os.path.join(REPO, "img", "autos", "rcdrohne")
ARTIFACT_DIR = None
if "--" in sys.argv:
    _args = sys.argv[sys.argv.index("--") + 1:]
    if _args:
        ARTIFACT_DIR = _args[0]

# Exact geometry / rotor pivot contract (App meters, slammed 5" FPV race stance)
# Order: FL (+X,+Z), FR (-X,+Z), RL (+X,-Z), RR (-X,-Z)
MOTOR_XY = [
    ("FL",  0.80,  0.80,  1),
    ("FR", -0.80,  0.80, -1),
    ("RL",  0.80, -0.80, -1),
    ("RR", -0.80, -0.80,  1),
]
MOTOR_BASE_Y = 0.112
PROP_PIVOT_Y = 0.222
PROP_DISK_Y = 0.236
PROP_R = 0.620
MAX_VERTS_PER_PART = 65535
VR_EYE = (0.0, 0.255, 0.48)
COCKPIT_FOV_DEG = 80
COCKPIT_PITCH_DEG = 18

# Clean UV atlas rectangles in PIL top-down normalized coordinates (u0, v0_top, u1, v1_top)
ATLAS_RECTS = {
    "anod_red":    (0.000, 0.000, 0.250, 0.250),
    "titanium":    (0.250, 0.000, 0.500, 0.250),
    "black_metal": (0.500, 0.000, 0.750, 0.250),
    "copper":      (0.750, 0.000, 1.000, 0.250),
    "pcb_esc":     (0.000, 0.250, 0.500, 0.500),
    "kevlar":      (0.500, 0.250, 0.750, 0.500),
    "tpu_red":     (0.750, 0.250, 1.000, 0.500),
    "lipo_label":  (0.000, 0.500, 0.750, 0.750),
    "xt60_gold":   (0.750, 0.500, 1.000, 0.750),
    "wire_red":    (0.000, 0.750, 0.250, 0.875),
    "wire_black":  (0.250, 0.750, 0.500, 0.875),
    "cap_blue":    (0.500, 0.750, 0.750, 0.875),
    "tpu_black":   (0.750, 0.750, 0.875, 0.875),
    "white_jst":   (0.875, 0.750, 1.000, 0.875),
    "led_bar":     (0.000, 0.875, 0.500, 1.000),
    "gold_sma":    (0.500, 0.875, 0.750, 1.000),
    "grip_pad":    (0.750, 0.875, 1.000, 1.000),
}


def to_bl(p):
    return Vector((-float(p[0]), float(p[2]), float(p[1])))


def uv_bl_from_pil(u_pil, v_pil):
    return (float(u_pil), 1.0 - float(v_pil))


def _rect_inner(rect, pad=0.016):
    u0, v0, u1, v1 = rect
    du = (u1 - u0) * pad
    dv = (v1 - v0) * pad
    return (u0 + du, v0 + dv, u1 - du, v1 - dv)


def _fbm(h, w, freqs=(6, 16, 48), seed=19):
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


def _height_to_normal(height, strength=3.2):
    dx = np.gradient(height, axis=1)
    dy = np.gradient(height, axis=0)
    nx, ny, nz = -dx * strength, dy * strength, np.ones_like(height)
    inv_l = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    rgb = np.stack([nx * inv_l * 0.5 + 0.5, ny * inv_l * 0.5 + 0.5, nz * inv_l * 0.5 + 0.5], axis=-1)
    return np.clip(rgb * 255.0, 0, 255).astype(np.uint8)


def _load_font(size):
    for fp in (
        r"C:\Windows\Fonts\arialbd.ttf",
        r"C:\Windows\Fonts\impact.ttf",
        r"C:\Windows\Fonts\seguisb.ttf",
        r"C:\Windows\Fonts\calibrib.ttf",
    ):
        if os.path.isfile(fp):
            try:
                return ImageFont.truetype(fp, size)
            except Exception:
                pass
    return ImageFont.load_default()


def _twill_carbon_arrays(h, w, pitch=14.0):
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    cell_x = (xx / pitch) % 4.0
    cell_y = (yy / pitch) % 4.0
    fx = (xx / pitch) % 1.0
    fy = (yy / pitch) % 1.0
    diag = (np.floor(cell_x) + np.floor(cell_y)) % 4.0
    warp = diag < 2.0
    arch_x = np.sin(fx * math.pi)
    arch_y = np.sin(fy * math.pi)
    strand_h = np.where(
        warp,
        0.30 + 0.70 * arch_x * (0.85 + 0.15 * np.cos(fy * 12.0)),
        0.30 + 0.70 * arch_y * (0.85 + 0.15 * np.cos(fx * 12.0)),
    )
    sheen = np.where(warp, 0.62 + 0.38 * arch_x, 0.22 + 0.26 * arch_y)
    micro = np.where(warp, np.sin(yy * 2.0) * 0.045, np.sin(xx * 2.0) * 0.045)
    val = np.clip(sheen + micro, 0.0, 1.0)
    noise = _fbm(h, w, (8, 24, 64), seed=7)
    base_rgb = np.stack([
        14.0 + 50.0 * val + 6.0 * noise,
        15.0 + 52.0 * val + 6.0 * noise,
        19.0 + 56.0 * val + 7.0 * noise,
    ], axis=-1)
    rough = np.clip(0.26 + 0.22 * (1.0 - val) + 0.04 * noise, 0.18, 0.56)
    height = np.clip(strand_h * 0.85 + 0.15 * noise, 0.0, 1.0)
    metal = np.full((h, w), 0.20, dtype=np.float32)
    return base_rgb, rough, metal, height


def generate_textures(tex_dir):
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(tex_dir, exist_ok=True)
    out = {}

    def save_pbr(key, webp_name, rgb, rough, metal, height, q=86, nstr=3.0, max_web=None):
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

    # 1. Crisp 3K Twill Carbon Plate Texture (1024x1024)
    c_rgb, c_rgh, c_met, c_h = _twill_carbon_arrays(1024, 1024, pitch=14.0)
    save_pbr("carbon", "drohne_carbon.webp", c_rgb, c_rgh, c_met, c_h, q=88, nstr=3.2)

    # 2. Structured Detail Atlas (1024x1024)
    W, H = 1024, 1024
    alb = np.full((H, W, 3), [22.0, 24.0, 28.0], dtype=np.float32)
    rgh = np.full((H, W), 0.48, dtype=np.float32)
    met = np.full((H, W), 0.25, dtype=np.float32)
    hgt = np.full((H, W), 0.50, dtype=np.float32)
    fn = _fbm(H, W, (8, 24, 64), seed=41)

    def px_box(name):
        u0, v0, u1, v1 = ATLAS_RECTS[name]
        return int(round(u0 * W)), int(round(v0 * H)), int(round(u1 * W)), int(round(v1 * H))

    # Brushed crimson anodized CNC aluminum
    x0, y0, x1, y1 = px_box("anod_red")
    br = np.sin(np.linspace(0, 140, y1 - y0))[:, None] * 0.5 + 0.5
    n_sub = fn[y0:y1, x0:x1]
    alb[y0:y1, x0:x1, 0] = 198.0 + 28.0 * br + 12.0 * n_sub
    alb[y0:y1, x0:x1, 1] = 18.0 + 12.0 * br + 6.0 * n_sub
    alb[y0:y1, x0:x1, 2] = 28.0 + 12.0 * br + 6.0 * n_sub
    rgh[y0:y1, x0:x1] = 0.22 + 0.08 * (1.0 - br)
    met[y0:y1, x0:x1] = 0.90
    hgt[y0:y1, x0:x1] = 0.46 + 0.14 * br

    # Brushed satin titanium
    x0, y0, x1, y1 = px_box("titanium")
    br = np.sin(np.linspace(0, 110, y1 - y0))[:, None] * 0.5 + 0.5
    n_sub = fn[y0:y1, x0:x1]
    alb[y0:y1, x0:x1] = np.stack([
        182.0 + 30.0 * br + 10.0 * n_sub,
        186.0 + 30.0 * br + 10.0 * n_sub,
        196.0 + 28.0 * br + 10.0 * n_sub,
    ], axis=-1)
    rgh[y0:y1, x0:x1] = 0.22 + 0.08 * (1.0 - br)
    met[y0:y1, x0:x1] = 0.95
    hgt[y0:y1, x0:x1] = 0.48 + 0.10 * br

    # Stealth satin black anodized aluminum (camera housing, barrel, motor base, heatsink)
    x0, y0, x1, y1 = px_box("black_metal")
    n_sub = fn[y0:y1, x0:x1]
    alb[y0:y1, x0:x1] = np.stack([
        18.0 + 8.0 * n_sub,
        20.0 + 8.0 * n_sub,
        24.0 + 10.0 * n_sub,
    ], axis=-1)
    rgh[y0:y1, x0:x1] = 0.36 + 0.08 * n_sub
    met[y0:y1, x0:x1] = 0.42
    hgt[y0:y1, x0:x1] = 0.46 + 0.14 * n_sub

    # Bright enameled wound copper stator coils
    x0, y0, x1, y1 = px_box("copper")
    wires = np.sin(np.linspace(0, math.pi * 2 * 24, y1 - y0))[:, None] * 0.5 + 0.5
    n_sub = fn[y0:y1, x0:x1]
    alb[y0:y1, x0:x1, 0] = 196.0 + 56.0 * wires + 6.0 * n_sub
    alb[y0:y1, x0:x1, 1] = 92.0 + 50.0 * wires + 6.0 * n_sub
    alb[y0:y1, x0:x1, 2] = 28.0 + 22.0 * wires + 4.0 * n_sub
    rgh[y0:y1, x0:x1] = 0.16 + 0.14 * (1.0 - wires)
    met[y0:y1, x0:x1] = 0.96
    hgt[y0:y1, x0:x1] = 0.22 + 0.74 * wires

    # Matte-black ESC/FC PCB with crisp gold traces & pads
    x0, y0, x1, y1 = px_box("pcb_esc")
    pcb_im = Image.new("RGB", (x1 - x0, y1 - y0), (16, 22, 20))
    pd = ImageDraw.Draw(pcb_im)
    pw, ph = pcb_im.size
    for k in range(16, pw - 16, 24):
        pd.line([(k, 16), (k, ph - 16)], fill=(30, 48, 40), width=2)
    for k in range(16, ph - 16, 20):
        pd.line([(16, k), (pw - 16, k)], fill=(28, 44, 36), width=2)
    for px in range(28, pw - 28, 38):
        pd.rounded_rectangle([px, 10, px + 22, 34], radius=4, fill=(220, 178, 72))
        pd.rounded_rectangle([px, ph - 34, px + 22, ph - 10], radius=4, fill=(220, 178, 72))
    pd.rectangle([pw // 2 - 46, ph // 2 - 46, pw // 2 + 46, ph // 2 + 46], fill=(16, 18, 22), outline=(222, 228, 234), width=2)
    pd.text((pw // 2 - 36, ph // 2 - 14), "F7/60A", fill=(230, 236, 240), font=_load_font(22))
    for yy in range(ph // 2 - 38, ph // 2 + 40, 10):
        pd.rectangle([pw // 2 - 54, yy, pw // 2 - 46, yy + 4], fill=(208, 212, 218))
        pd.rectangle([pw // 2 + 46, yy, pw // 2 + 54, yy + 4], fill=(208, 212, 218))
    alb[y0:y1, x0:x1] = np.asarray(pcb_im, dtype=np.float32)
    is_gold = (alb[y0:y1, x0:x1, 0] > 170) & (alb[y0:y1, x0:x1, 1] > 140)
    rgh[y0:y1, x0:x1] = np.where(is_gold, 0.20, 0.42)
    met[y0:y1, x0:x1] = np.where(is_gold, 0.96, 0.14)
    hgt[y0:y1, x0:x1] = np.where(is_gold, 0.72, 0.46)

    # Jet-black woven ballistic nylon battery strap with thin crimson edge-stitch lines
    x0, y0, x1, y1 = px_box("kevlar")
    kh, kw_s = y1 - y0, x1 - x0
    ky, kx = np.mgrid[0:kh, 0:kw_s].astype(np.float32)
    kw = (np.sin(kx * 0.75) * np.sin(ky * 0.75)) * 0.5 + 0.5
    stitch = (
        ((kx > kw_s * 0.05) & (kx < kw_s * 0.085))
        | ((kx > kw_s * 0.915) & (kx < kw_s * 0.95))
    ) & (np.sin(ky * 0.55) > -0.25)
    alb[y0:y1, x0:x1, 0] = np.where(stitch, 208.0, 16.0 + 14.0 * kw)
    alb[y0:y1, x0:x1, 1] = np.where(stitch, 26.0, 18.0 + 14.0 * kw)
    alb[y0:y1, x0:x1, 2] = np.where(stitch, 34.0, 22.0 + 16.0 * kw)
    rgh[y0:y1, x0:x1] = 0.80 - 0.10 * kw
    met[y0:y1, x0:x1] = 0.02
    hgt[y0:y1, x0:x1] = 0.28 + 0.55 * kw

    # Deep race-crimson TPU accent (front chin bumper, antenna mount, dipole caps)
    x0, y0, x1, y1 = px_box("tpu_red")
    n_sub = fn[y0:y1, x0:x1]
    alb[y0:y1, x0:x1, 0] = 190.0 + 22.0 * n_sub
    alb[y0:y1, x0:x1, 1] = 18.0 + 8.0 * n_sub
    alb[y0:y1, x0:x1, 2] = 28.0 + 8.0 * n_sub
    rgh[y0:y1, x0:x1] = 0.58 + 0.08 * n_sub
    met[y0:y1, x0:x1] = 0.02
    hgt[y0:y1, x0:x1] = 0.44 + 0.20 * n_sub

    # Crisp 6S 1300mAh Race LiPo Label (768x256)
    x0, y0, x1, y1 = px_box("lipo_label")
    lw, lh = x1 - x0, y1 - y0
    l_im = Image.new("RGB", (lw, lh), (18, 20, 26))
    ld = ImageDraw.Draw(l_im)
    ld.polygon([(0, 0), (int(lw * 0.24), 0), (int(lw * 0.12), lh), (0, lh)], fill=(198, 22, 34))
    ld.polygon([(int(lw * 0.255), 0), (int(lw * 0.285), 0), (int(lw * 0.165), lh), (int(lw * 0.135), lh)], fill=(244, 246, 250))
    ld.polygon([(int(lw * 0.89), 0), (lw, 0), (lw, lh), (int(lw * 0.78), lh)], fill=(22, 168, 218))
    ld.rectangle([6, 6, lw - 6, lh - 6], outline=(58, 64, 74), width=3)
    ld.text((int(lw * 0.24), 26), "OMEGA 6S", fill=(250, 252, 255), font=_load_font(74))
    ld.text((int(lw * 0.248), 118), "1300mAh  150C  HV", fill=(248, 202, 42), font=_load_font(40))
    ld.text((int(lw * 0.248), 178), "RACE SERIES  •  22.8V", fill=(198, 208, 222), font=_load_font(26))
    ld.text((28, 92), "6S", fill=(255, 255, 255), font=_load_font(56))
    alb[y0:y1, x0:x1] = np.asarray(l_im, dtype=np.float32)
    rgh[y0:y1, x0:x1] = 0.34
    met[y0:y1, x0:x1] = 0.10
    hgt[y0:y1, x0:x1] = 0.50

    # Amass XT60 yellow
    x0, y0, x1, y1 = px_box("xt60_gold")
    n_sub = fn[y0:y1, x0:x1]
    alb[y0:y1, x0:x1, 0] = 242.0 + 10.0 * n_sub
    alb[y0:y1, x0:x1, 1] = 192.0 + 14.0 * n_sub
    alb[y0:y1, x0:x1, 2] = 18.0 + 10.0 * n_sub
    rgh[y0:y1, x0:x1] = 0.44 + 0.08 * n_sub
    met[y0:y1, x0:x1] = 0.04
    hgt[y0:y1, x0:x1] = 0.48 + 0.08 * n_sub

    # Silicone red 12AWG wire
    x0, y0, x1, y1 = px_box("wire_red")
    alb[y0:y1, x0:x1] = np.array([216.0, 22.0, 26.0])
    rgh[y0:y1, x0:x1] = 0.36
    met[y0:y1, x0:x1] = 0.0
    hgt[y0:y1, x0:x1] = 0.50

    # Braided black motor wire sleeve
    x0, y0, x1, y1 = px_box("wire_black")
    by, bx = np.mgrid[0:(y1 - y0), 0:(x1 - x0)].astype(np.float32)
    bw = (np.sin((bx + by) * 0.55) * np.sin((bx - by) * 0.55)) * 0.5 + 0.5
    alb[y0:y1, x0:x1] = (14.0 + 22.0 * bw)[..., None]
    rgh[y0:y1, x0:x1] = 0.72 - 0.12 * bw
    met[y0:y1, x0:x1] = 0.04
    hgt[y0:y1, x0:x1] = 0.30 + 0.45 * bw

    # Low-ESR capacitor blue metallic sleeve
    x0, y0, x1, y1 = px_box("cap_blue")
    cy = np.linspace(0, 1, y1 - y0)[:, None]
    stripe_c = (cy > 0.35) & (cy < 0.52)
    alb[y0:y1, x0:x1, 0] = np.where(stripe_c, 226.0, 26.0)
    alb[y0:y1, x0:x1, 1] = np.where(stripe_c, 230.0, 56.0)
    alb[y0:y1, x0:x1, 2] = np.where(stripe_c, 238.0, 148.0)
    rgh[y0:y1, x0:x1] = 0.26
    met[y0:y1, x0:x1] = 0.58
    hgt[y0:y1, x0:x1] = 0.50

    # Matte stealth-charcoal TPU (landing pads & slim arm-tip bumpers)
    x0, y0, x1, y1 = px_box("tpu_black")
    n_sub = fn[y0:y1, x0:x1]
    alb[y0:y1, x0:x1] = np.stack([
        22.0 + 10.0 * n_sub,
        24.0 + 10.0 * n_sub,
        28.0 + 12.0 * n_sub,
    ], axis=-1)
    rgh[y0:y1, x0:x1] = 0.72 + 0.08 * n_sub
    met[y0:y1, x0:x1] = 0.02
    hgt[y0:y1, x0:x1] = 0.42 + 0.26 * n_sub

    # White JST-XH plug
    x0, y0, x1, y1 = px_box("white_jst")
    alb[y0:y1, x0:x1] = np.array([232.0, 230.0, 224.0])
    rgh[y0:y1, x0:x1] = 0.46
    met[y0:y1, x0:x1] = 0.0
    hgt[y0:y1, x0:x1] = 0.50

    # Rear addressable race LED bar (6 bright cells)
    x0, y0, x1, y1 = px_box("led_bar")
    led_im = Image.new("RGB", (x1 - x0, y1 - y0), (14, 18, 22))
    ld2 = ImageDraw.Draw(led_im)
    cell_w = (x1 - x0) // 6
    colors = [(255, 36, 72), (255, 36, 72), (255, 90, 220), (42, 235, 255), (255, 36, 72), (255, 36, 72)]
    for i, col in enumerate(colors):
        cx0 = i * cell_w + 10
        cx1 = (i + 1) * cell_w - 10
        ld2.rounded_rectangle([cx0, 18, cx1, (y1 - y0) - 18], radius=12, fill=col)
        ld2.rounded_rectangle([cx0 + 10, 32, cx1 - 10, (y1 - y0) - 32], radius=8, fill=(255, 245, 250))
    alb[y0:y1, x0:x1] = np.asarray(led_im, dtype=np.float32)
    rgh[y0:y1, x0:x1] = 0.14
    met[y0:y1, x0:x1] = 0.05
    hgt[y0:y1, x0:x1] = 0.65

    # Polished gold SMA / brass solder tabs
    x0, y0, x1, y1 = px_box("gold_sma")
    n_sub = fn[y0:y1, x0:x1]
    alb[y0:y1, x0:x1] = np.stack([228.0 + 18.0 * n_sub, 184.0 + 18.0 * n_sub, 66.0 + 16.0 * n_sub], axis=-1)
    rgh[y0:y1, x0:x1] = 0.18 + 0.08 * n_sub
    met[y0:y1, x0:x1] = 0.98
    hgt[y0:y1, x0:x1] = 0.52

    # Micro-hex silicone anti-slip battery pad
    x0, y0, x1, y1 = px_box("grip_pad")
    gy, gx = np.mgrid[0:(y1 - y0), 0:(x1 - x0)].astype(np.float32)
    gp = (np.sin(gx * 0.45) + np.sin(gy * 0.45)) * 0.25 + 0.5
    alb[y0:y1, x0:x1] = (18.0 + 14.0 * gp)[..., None]
    rgh[y0:y1, x0:x1] = 0.88
    met[y0:y1, x0:x1] = 0.0
    hgt[y0:y1, x0:x1] = 0.25 + 0.60 * gp

    save_pbr("detail", "drohne_detail.webp", alb, rgh, met, hgt, q=88, nstr=3.0)

    # 3. Propeller & CNC Bell Texture (512x512)
    PW, PH = 512, 512
    p_alb = np.zeros((PH, PW, 3), dtype=np.float32)
    p_rgh = np.full((PH, PW), 0.22, dtype=np.float32)
    p_met = np.full((PH, PW), 0.12, dtype=np.float32)
    p_hgt = np.full((PH, PW), 0.50, dtype=np.float32)
    vv = np.linspace(0.0, 1.0, PH)[:, None]
    root_col = np.array([26.0, 30.0, 38.0])[None, None, :]
    mid_col = np.array([218.0, 26.0, 42.0])[None, None, :]
    tip_col = np.array([255.0, 62.0, 74.0])[None, None, :]
    t_mid = np.clip((vv - 0.18) / 0.35, 0.0, 1.0)[..., None]
    t_tip = np.clip((vv - 0.78) / 0.12, 0.0, 1.0)[..., None]
    blade_rgb = root_col * (1.0 - t_mid) + mid_col * t_mid
    blade_rgb = blade_rgb * (1.0 - t_tip) + tip_col * t_tip
    band = (vv > 0.72) & (vv < 0.77)
    blade_rgb = np.where(band[..., None], np.array([246.0, 248.0, 252.0])[None, None, :], blade_rgb)
    p_alb[:, :PW // 2] = blade_rgb
    p_rgh[:, :PW // 2] = 0.20 + 0.08 * (1.0 - vv)
    p_met[:, :PW // 2] = 0.08

    # Right half: CNC motor bell (top=titanium, middle=crimson band, bottom=dark gunmetal)
    u_r = np.linspace(0.0, 1.0, PW // 2)[None, :]
    br2 = np.sin(vv * math.pi * 24.0) * 0.5 + 0.5
    is_red = (vv > 0.22) & (vv < 0.78)
    is_top = vv <= 0.22
    bell_r = np.where(is_red, 204.0 + 26.0 * br2, np.where(is_top, 196.0 + 24.0 * br2, 32.0 + 14.0 * br2))
    bell_g = np.where(is_red, 20.0 + 12.0 * br2, np.where(is_top, 200.0 + 24.0 * br2, 34.0 + 14.0 * br2))
    bell_b = np.where(is_red, 30.0 + 12.0 * br2, np.where(is_top, 210.0 + 24.0 * br2, 42.0 + 14.0 * br2))
    p_alb[:, PW // 2:] = np.stack([bell_r, bell_g, bell_b], axis=-1)
    p_rgh[:, PW // 2:] = 0.20 + 0.06 * (1.0 - br2)
    p_met[:, PW // 2:] = 0.94
    p_hgt[:, PW // 2:] = 0.45 + 0.14 * br2
    ticks = (np.sin(u_r * math.pi * 12.0) > 0.85) & is_red
    p_alb[:, PW // 2:] = np.where(ticks[..., None], np.array([224.0, 228.0, 236.0])[None, None, :], p_alb[:, PW // 2:])
    save_pbr("prop", "drohne_prop.webp", p_alb, p_rgh, p_met, p_hgt, q=88, nstr=2.2)

    # 4. Sapphire-Violet AR Coated Optical Lens Glass (256x256)
    GW, GH = 256, 256
    gy, gx = np.mgrid[0:GH, 0:GW].astype(np.float32)
    gr = np.hypot((gx - GW / 2) / (GW / 2), (gy - GH / 2) / (GH / 2))
    g_rgb = np.stack([
        28.0 + 58.0 * np.exp(-((gr - 0.35) / 0.32) ** 2),
        16.0 + 22.0 * np.exp(-((gr - 0.50) / 0.30) ** 2),
        74.0 + 132.0 * np.exp(-((gr - 0.28) / 0.36) ** 2),
    ], axis=-1)
    save_pbr("glas", "drohne_glas.webp", g_rgb, np.full((GH, GW), 0.04, np.float32),
             np.full((GH, GW), 0.25, np.float32), np.full((GH, GW), 0.50, np.float32), q=90, nstr=1.0)

    # 5. Translucent Radial Tri-Blade Rotor Blur Disk (512x512 RGBA)
    DW, DH = 512, 512
    dy, dx = np.mgrid[0:DH, 0:DW].astype(np.float32)
    nx = (dx - DW / 2) / (DW / 2)
    ny = (dy - DH / 2) / (DH / 2)
    rr = np.hypot(nx, ny)
    ang = np.arctan2(ny, nx)
    streaks = 0.55 + 0.45 * (np.cos(ang * 3.0) * 0.5 + 0.5)
    ring_band = np.exp(-((rr - 0.90) / 0.065) ** 2)
    white_band = np.exp(-((rr - 0.75) / 0.035) ** 2)
    mask = np.clip((rr - 0.14) / 0.12, 0.0, 1.0) * np.clip((0.99 - rr) / 0.04, 0.0, 1.0)
    d_r = np.clip(58.0 + 190.0 * ring_band + 185.0 * white_band, 0, 255)
    d_g = np.clip(52.0 + 12.0 * ring_band + 190.0 * white_band, 0, 255)
    d_b = np.clip(64.0 + 26.0 * ring_band + 195.0 * white_band, 0, 255)
    d_a = np.clip((0.16 + 0.34 * ring_band + 0.24 * white_band) * streaks * mask * 255.0, 0, 255)
    disk_im = Image.fromarray(np.stack([d_r, d_g, d_b, d_a], axis=-1).astype(np.uint8), "RGBA")
    disk_p = os.path.join(tex_dir, "disk_rgba.png")
    disk_im.save(disk_p)
    cycles_utils.save_webp(disk_im, os.path.join(OUT_DIR, "drohne_disk.webp"), quality=86, alpha=True)
    out["disk"] = {"alb": disk_p}

    # 6. Cockpit Atlas (512x512): left half 3K carbon, right half brushed crimson CNC
    cw, ch = 512, 512
    cc_rgb, cc_rgh, cc_met, cc_h = _twill_carbon_arrays(ch, cw // 2, pitch=12.0)
    ck_rgb = np.zeros((ch, cw, 3), dtype=np.float32)
    ck_rgh = np.zeros((ch, cw), dtype=np.float32)
    ck_met = np.zeros((ch, cw), dtype=np.float32)
    ck_h = np.zeros((ch, cw), dtype=np.float32)
    ck_rgb[:, :cw // 2] = cc_rgb
    ck_rgh[:, :cw // 2] = cc_rgh
    ck_met[:, :cw // 2] = cc_met
    ck_h[:, :cw // 2] = cc_h
    br_c = np.sin(np.linspace(0, 140, ch))[:, None] * 0.5 + 0.5
    ck_rgb[:, cw // 2:, 0] = 198.0 + 28.0 * br_c
    ck_rgb[:, cw // 2:, 1] = 20.0 + 12.0 * br_c
    ck_rgb[:, cw // 2:, 2] = 30.0 + 12.0 * br_c
    ck_rgh[:, cw // 2:] = 0.22 + 0.08 * (1.0 - br_c)
    ck_met[:, cw // 2:] = 0.90
    ck_h[:, cw // 2:] = 0.48 + 0.12 * br_c
    save_pbr("cockpit", "drohne_cockpit.webp", ck_rgb, ck_rgh, ck_met, ck_h, q=86, nstr=2.6)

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
        bsdf.inputs["Roughness"].default_value = 0.35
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
        nmap.inputs["Strength"].default_value = 0.85
        nt.links.new(nn.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    if coat > 0.0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.06
    if is_glass:
        bsdf.inputs["Roughness"].default_value = 0.04
        bsdf.inputs["IOR"].default_value = 1.56
        if "Transmission Weight" in bsdf.inputs:
            bsdf.inputs["Transmission Weight"].default_value = 0.38
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = 1.0
    if emis_strength > 0.0 and "Emission Color" in bsdf.inputs:
        nt.links.new(alb_n.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emis_strength
    return mat


# --- BMesh Geometry Helpers (all inputs in App meters, auto-converted via to_bl) ---

def _set_uv_rect(bm, uv_layer, faces, rect, mode="box", pad=0.018):
    bm.normal_update()
    u0, v0, u1, v1 = _rect_inner(rect, pad=pad)
    for f in faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for lp in f.loops:
            c = lp.vert.co
            if mode == "planar_y":
                lu, lv = c.x * 0.5 + 0.5, c.y * 0.5 + 0.5
            elif mode == "planar_front":
                lu, lv = c.x * 1.4 + 0.5, c.z * 1.4 + 0.5
            else:
                if az >= ax and az >= ay:
                    lu, lv = c.x, c.y
                elif ax >= ay:
                    lu, lv = c.y, c.z
                else:
                    lu, lv = c.x, c.z
                lu = (lu * 0.90) % 1.0
                lv = (lv * 0.90) % 1.0
            lp[uv_layer].uv = uv_bl_from_pil(
                u0 + (u1 - u0) * max(0.0, min(1.0, lu)),
                v0 + (v1 - v0) * max(0.0, min(1.0, lv)),
            )


def _set_smooth(faces, smooth=True):
    for f in faces:
        f.smooth = smooth


def add_beveled_plate(bm, uv_layer, pts_2d_app, y0, y1, bevel=0.006, segs=1, carbon_scale=0.92, rect=None):
    before = set(bm.faces)
    verts_bot = [bm.verts.new(to_bl((x, y0, z))) for (x, z) in pts_2d_app]
    try:
        f_bot = bm.faces.new(verts_bot)
    except ValueError:
        return []
    bm.faces.ensure_lookup_table()
    ret = bmesh.ops.extrude_face_region(bm, geom=[f_bot])
    extr_verts = [e for e in ret["geom"] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=extr_verts, vec=Vector((0.0, 0.0, float(y1 - y0))))
    new_faces = [f for f in bm.faces if f not in before]
    bmesh.ops.recalc_face_normals(bm, faces=new_faces)
    bm.normal_update()
    if bevel > 0.0:
        edges = [e for e in {ed for f in new_faces for ed in f.edges} if len(e.link_faces) == 2]
        top_bot_edges = [e for e in edges if e.link_faces[0].normal.dot(e.link_faces[1].normal) < 0.72]
        if top_bot_edges:
            bmesh.ops.bevel(bm, geom=top_bot_edges, offset=bevel, segments=segs, affect="EDGES", clamp_overlap=True)
    all_faces = [f for f in bm.faces if f not in before]
    bm.normal_update()
    _set_smooth(all_faces, False)
    if rect is None:
        for f in all_faces:
            for lp in f.loops:
                c = lp.vert.co
                lp[uv_layer].uv = (c.x * carbon_scale + 0.5, c.y * carbon_scale + 0.5)
    else:
        _set_uv_rect(bm, uv_layer, all_faces, rect, mode="box")
    return all_faces


def add_cylinder_app(bm, uv_layer, p0, p1, r0, r1=None, segs=24, rect=None, cap=True, smooth_side=True, bevel=0.0):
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
        ring_edges = [e for e in {ed for f in faces for ed in f.edges} if len(e.link_faces) == 2 and abs(e.link_faces[0].normal.dot(e.link_faces[1].normal)) < 0.5]
        if ring_edges:
            bmesh.ops.bevel(bm, geom=ring_edges, offset=bevel, segments=2, affect="EDGES", clamp_overlap=True)
            faces = [f for f in bm.faces if f not in before]
            bm.normal_update()
    for f in faces:
        # Smooth ONLY curved cylinder side walls / bevels, keep flat end caps crisp!
        f.smooth = smooth_side and abs(f.normal.dot(axis)) < 0.94
    if rect is not None:
        u0, v0, u1, v1 = _rect_inner(rect, pad=0.016)
        inv_xf = xf.inverted()
        for f in faces:
            for lp in f.loops:
                lc = inv_xf @ lp.vert.co
                ang = (math.atan2(lc.y, lc.x) / (2.0 * math.pi)) + 0.5
                vz = max(0.0, min(1.0, lc.z / max(length, 1e-6) + 0.5))
                lp[uv_layer].uv = uv_bl_from_pil(u0 + (u1 - u0) * ang, v0 + (v1 - v0) * vz)
    return faces


def add_box_app(bm, uv_layer, center, size, rot_x=0.0, rot_y=0.0, rot_z=0.0, bevel=0.004, segs=1, rect=None, smooth=False):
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


def add_tube_app(bm, uv_layer, pts_app, radius, segs=16, rect=None, cap=True):
    pts = [to_bl(p) for p in pts_app]
    if len(pts) < 2:
        return []
    before = set(bm.faces)
    rings = []
    prev_n = Vector((0.0, 0.0, 1.0))
    for i, p in enumerate(pts):
        if i == 0:
            t = (pts[1] - pts[0]).normalized()
        elif i == len(pts) - 1:
            t = (pts[-1] - pts[-2]).normalized()
        else:
            t = (pts[i + 1] - pts[i - 1]).normalized()
        if abs(t.dot(prev_n)) > 0.92:
            prev_n = Vector((1.0, 0.0, 0.0))
        b = t.cross(prev_n).normalized()
        n = b.cross(t).normalized()
        prev_n = n
        r = radius[i] if isinstance(radius, (list, tuple)) else radius
        rings.append([bm.verts.new(p + (n * math.cos(2 * math.pi * s / segs) + b * math.sin(2 * math.pi * s / segs)) * r) for s in range(segs)])
    faces = []
    u0, v0, u1, v1 = _rect_inner(rect, pad=0.016) if rect else (0.0, 0.0, 1.0, 1.0)
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        va, vb = i / max(1, len(rings) - 1), (i + 1) / max(1, len(rings) - 1)
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new([r0[s], r0[sn], r1[sn], r1[s]])
            f.smooth = True
            ua, ub = s / segs, (s + 1) / segs
            f.loops[0][uv_layer].uv = uv_bl_from_pil(u0 + (u1 - u0) * ua, v0 + (v1 - v0) * va)
            f.loops[1][uv_layer].uv = uv_bl_from_pil(u0 + (u1 - u0) * ub, v0 + (v1 - v0) * va)
            f.loops[2][uv_layer].uv = uv_bl_from_pil(u0 + (u1 - u0) * ub, v0 + (v1 - v0) * vb)
            f.loops[3][uv_layer].uv = uv_bl_from_pil(u0 + (u1 - u0) * ua, v0 + (v1 - v0) * vb)
            faces.append(f)
    if cap:
        f0 = bm.faces.new(rings[0][::-1])
        f1 = bm.faces.new(rings[-1])
        for fc in (f0, f1):
            for lp in fc.loops:
                lp[uv_layer].uv = uv_bl_from_pil((u0 + u1) * 0.5, (v0 + v1) * 0.5)
            faces.append(fc)
    return faces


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


def _new_bm():
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    return bm, uv


def build_frame_carbon(mat_carbon, mat_detail):
    """Slammed True-X 3K carbon plates, low-profile stealth foam skids, crimson standoffs & titanium bolts."""
    bm_c, uv_c = _new_bm()
    bm_d, uv_d = _new_bm()

    # 1. Main True-X bottom center plate (Y = 0.065..0.112)
    waist_pts = [
        ( 0.24,  0.46), (-0.24,  0.46), (-0.28,  0.34), (-0.21,  0.14),
        (-0.21, -0.14), (-0.28, -0.34), (-0.24, -0.46), ( 0.24, -0.46),
        ( 0.28, -0.34), ( 0.21, -0.14), ( 0.21,  0.14), ( 0.28,  0.34),
    ]
    add_beveled_plate(bm_c, uv_c, waist_pts, 0.065, 0.112, bevel=0.006, segs=1, carbon_scale=1.15)

    # 2. Four swept, tapered True-X carbon arms + 32-seg motor pads + low stealth landing pads
    for _, mx, mz, _ in MOTOR_XY:
        d_len = math.hypot(mx, mz)
        ux, uz = mx / d_len, mz / d_len
        px, pz = -uz, ux
        p_in = (ux * 0.15, uz * 0.15)
        p_mid = (ux * 0.56, uz * 0.56)
        p_neck = (ux * (d_len - 0.17), uz * (d_len - 0.17))
        arm_poly = [
            (p_in[0] + px * 0.125, p_in[1] + pz * 0.125),
            (p_mid[0] + px * 0.082, p_mid[1] + pz * 0.082),
            (p_neck[0] + px * 0.072, p_neck[1] + pz * 0.072),
            (p_neck[0] - px * 0.072, p_neck[1] - pz * 0.072),
            (p_mid[0] - px * 0.082, p_mid[1] - pz * 0.082),
            (p_in[0] - px * 0.125, p_in[1] - pz * 0.125),
        ]
        add_beveled_plate(bm_c, uv_c, arm_poly, 0.067, 0.112, bevel=0.005, segs=1, carbon_scale=1.15)
        pad_pts = [(mx + 0.184 * math.cos(2 * math.pi * k / 32), mz + 0.184 * math.sin(2 * math.pi * k / 32)) for k in range(32)]
        add_beveled_plate(bm_c, uv_c, pad_pts, 0.065, 0.112, bevel=0.006, segs=1, carbon_scale=1.15)

        # Low-profile matte-black ribbed foam/TPU landing pad (Y = 0.000..0.068, sleek slammed stance!)
        add_cylinder_app(bm_d, uv_d, (mx, 0.000, mz), (mx, 0.068, mz), 0.092, 0.106, segs=24, rect=ATLAS_RECTS["tpu_black"], bevel=0.006)
        # Thin chamfered stealth-charcoal arm-tip bumper lip hugging flush around outer pad rim
        arc_pts = []
        base_ang = math.atan2(mz, mx)
        for k in range(11):
            a = base_ang - 1.50 + (3.00 * k / 10.0)
            arc_pts.append((mx + 0.192 * math.cos(a), 0.089, mz + 0.192 * math.sin(a)))
        add_tube_app(bm_d, uv_d, arc_pts, radius=0.020, segs=12, rect=ATLAS_RECTS["tpu_black"], cap=True)

    # 3. Upper 2.5mm carbon top plate (Y = 0.295..0.324) + anti-slip silicone battery pad
    top_pts = [
        ( 0.19,  0.46), (-0.19,  0.46), (-0.23,  0.34), (-0.21, -0.36),
        (-0.17, -0.47), ( 0.17, -0.47), ( 0.21, -0.36), ( 0.23,  0.34),
    ]
    add_beveled_plate(bm_c, uv_c, top_pts, 0.295, 0.324, bevel=0.005, segs=1, carbon_scale=1.15)
    add_box_app(bm_d, uv_d, (0.0, 0.329, -0.02), (0.35, 0.012, 0.64), bevel=0.002, segs=1, rect=ATLAS_RECTS["grip_pad"])

    # 4. 8x Fluted crimson-anodized CNC aluminum standoffs + titanium M3 socket-head bolts
    standoff_xz = [
        ( 0.175,  0.405), (-0.175,  0.405),
        ( 0.195,  0.195), (-0.195,  0.195),
        ( 0.195, -0.195), (-0.195, -0.195),
        ( 0.165, -0.405), (-0.165, -0.405),
    ]
    for sx, sz in standoff_xz:
        add_cylinder_app(bm_d, uv_d, (sx, 0.112, sz), (sx, 0.136, sz), 0.031, 0.024, segs=18, rect=ATLAS_RECTS["anod_red"], bevel=0.0)
        add_cylinder_app(bm_d, uv_d, (sx, 0.136, sz), (sx, 0.271, sz), 0.023, 0.023, segs=18, rect=ATLAS_RECTS["anod_red"], bevel=0.0)
        add_cylinder_app(bm_d, uv_d, (sx, 0.271, sz), (sx, 0.295, sz), 0.024, 0.031, segs=18, rect=ATLAS_RECTS["anod_red"], bevel=0.0)
        add_cylinder_app(bm_d, uv_d, (sx, 0.323, sz), (sx, 0.335, sz), 0.022, 0.020, segs=12, rect=ATLAS_RECTS["titanium"], bevel=0.0)
        add_cylinder_app(bm_d, uv_d, (sx, 0.055, sz), (sx, 0.066, sz), 0.020, 0.022, segs=12, rect=ATLAS_RECTS["titanium"], bevel=0.0)

    # Selective deep race-crimson TPU front chin bumper protecting the FPV camera mount
    add_box_app(bm_d, uv_d, (0.0, 0.088, 0.476), (0.33, 0.048, 0.058), bevel=0.012, segs=2, rect=ATLAS_RECTS["tpu_red"])

    return [
        _new_obj("Rumpf_Carbon", bm_c, mat_carbon, "Rumpf", "karosserie", "drohne_carbon.webp"),
        _new_obj("Rumpf_Hardware", bm_d, mat_detail, "Rumpf_Hardware", "anbau", "drohne_detail.webp"),
    ]


def build_motors_stationary(mat_detail):
    """4x 2207 stealth-black motor bases, M3 bolts, 12 gleaming copper stator coils, braided phase wires."""
    bm, uv = _new_bm()
    for _, mx, mz, _ in MOTOR_XY:
        # Stationary mounting base (Y = 0.112..0.136, 32 segs smooth)
        add_cylinder_app(bm, uv, (mx, MOTOR_BASE_Y, mz), (mx, MOTOR_BASE_Y + 0.024, mz), 0.142, 0.136, segs=32, rect=ATLAS_RECTS["black_metal"], bevel=0.002)
        for bi in range(4):
            ba = math.pi * 0.25 + bi * math.pi * 0.5
            bx, bz = mx + 0.110 * math.cos(ba), mz + 0.110 * math.sin(ba)
            add_cylinder_app(bm, uv, (bx, 0.056, bz), (bx, 0.066, bz), 0.016, 0.018, segs=12, rect=ATLAS_RECTS["titanium"], bevel=0.0)

        # Stator lamination stack + 12 distinct gleaming copper-wound electromagnetic coils
        # Visible through the open 0.022m gap (Y=0.136..0.158) under the spinning bell skirt!
        add_cylinder_app(bm, uv, (mx, 0.134, mz), (mx, 0.194, mz), 0.068, 0.068, segs=16, rect=ATLAS_RECTS["titanium"], bevel=0.0)
        for ci in range(12):
            ca = 2.0 * math.pi * ci / 12.0
            cx, cz = mx + 0.098 * math.cos(ca), mz + 0.098 * math.sin(ca)
            add_cylinder_app(bm, uv, (cx, 0.134, cz), (cx, 0.194, cz), 0.025, 0.025, segs=12, rect=ATLAS_RECTS["copper"], bevel=0.0)
            add_cylinder_app(bm, uv, (cx, 0.192, cz), (cx, 0.198, cz), 0.026, 0.024, segs=12, rect=ATLAS_RECTS["titanium"], bevel=0.0)

        # 3 braided phase wires + zip-ties running along carbon arm to ESC stack
        d_len = math.hypot(mx, mz)
        ux, uz = mx / d_len, mz / d_len
        px, pz = -uz, ux
        for off in (-0.026, 0.0, 0.026):
            pts = [
                (mx - ux * 0.12 + px * off, 0.124, mz - uz * 0.12 + pz * off),
                (ux * 0.62 + px * off * 0.9, 0.124, uz * 0.62 + pz * off * 0.9),
                (ux * 0.34 + px * off * 0.85, 0.127, uz * 0.34 + pz * off * 0.85),
                (ux * 0.20 + px * off * 0.75, 0.150, uz * 0.20 + pz * off * 0.75),
            ]
            add_tube_app(bm, uv, pts, radius=0.011, segs=8, rect=ATLAS_RECTS["wire_black"])
        for dist_arm in (0.46, 0.72):
            add_box_app(bm, uv, (ux * dist_arm, 0.100, uz * dist_arm), (0.192, 0.070, 0.026),
                        rot_y=math.atan2(ux, uz), bevel=0.0, rect=ATLAS_RECTS["tpu_black"])

    return _new_obj("Motoren", bm, mat_detail, "Motoren", "anbau", "drohne_detail.webp")


def build_stack_electronics(mat_detail):
    """4-in-1 60A ESC PCB, 12 MOSFETs, low-ESR capacitor, F7 FC PCB, USB-C, finned HD VTX heatsink."""
    bm, uv = _new_bm()
    for sx in (-0.135, 0.135):
        for sz in (-0.135, 0.135):
            add_cylinder_app(bm, uv, (sx, 0.112, sz), (sx, 0.295, sz), 0.015, 0.015, segs=12, rect=ATLAS_RECTS["black_metal"])

    # 4-in-1 60A ESC PCB
    add_box_app(bm, uv, (0.0, 0.155, 0.0), (0.32, 0.014, 0.32), bevel=0.0, rect=ATLAS_RECTS["pcb_esc"])
    for sx in (-0.11, -0.055, 0.055, 0.11):
        for sz in (-0.10, 0.0, 0.10):
            add_box_app(bm, uv, (sx, 0.167, sz), (0.036, 0.012, 0.036), bevel=0.0, rect=ATLAS_RECTS["black_metal"])
    for sx in (-0.156, 0.156):
        for sz in (-0.10, -0.05, 0.0, 0.05, 0.10):
            add_box_app(bm, uv, (sx, 0.164, sz), (0.022, 0.008, 0.024), bevel=0.0, rect=ATLAS_RECTS["gold_sma"])

    # F7 Flight Controller PCB + titanium USB-C
    add_box_app(bm, uv, (0.0, 0.204, 0.02), (0.30, 0.014, 0.30), bevel=0.0, rect=ATLAS_RECTS["pcb_esc"])
    add_box_app(bm, uv, (-0.155, 0.215, 0.02), (0.042, 0.022, 0.068), bevel=0.003, segs=1, rect=ATLAS_RECTS["titanium"])

    # Finned aluminum HD VTX heatsink
    add_box_app(bm, uv, (0.0, 0.248, -0.14), (0.28, 0.026, 0.26), bevel=0.0, rect=ATLAS_RECTS["black_metal"])
    for fx in np.linspace(-0.115, 0.115, 7):
        add_box_app(bm, uv, (float(fx), 0.268, -0.14), (0.016, 0.024, 0.25), bevel=0.0, rect=ATLAS_RECTS["titanium"])

    # Low-ESR Capacitor tucked cleanly at rear of stack (24 segs)
    add_cylinder_app(bm, uv, (-0.075, 0.175, -0.305), (0.075, 0.175, -0.305), 0.044, 0.044, segs=24, rect=ATLAS_RECTS["cap_blue"], bevel=0.005)
    add_cylinder_app(bm, uv, (0.073, 0.175, -0.305), (0.080, 0.175, -0.305), 0.036, 0.036, segs=24, rect=ATLAS_RECTS["titanium"])

    return _new_obj("Stack_Elektronik", bm, mat_detail, "Stack_Elektronik", "anbau", "drohne_detail.webp")


def build_lipo_battery(mat_detail):
    """6S 1300mAh Race LiPo with bm.normal_update()-verified crisp label, black nylon straps, 12AWG leads & XT60."""
    bm, uv = _new_bm()
    cx, cy, cz = 0.0, 0.440, -0.015
    sx, sy, sz = 0.39, 0.212, 0.68
    y_bot, y_top = cy - sy * 0.5, cy + sy * 0.5
    z_rear = cz - sz * 0.5

    faces = add_box_app(bm, uv, (cx, cy, cz), (sx, sy, sz), bevel=0.024, segs=2, rect=ATLAS_RECTS["lipo_label"], smooth=True)
    # CRITICAL: ensure normals are freshly computed before planar UV branching!
    bm.normal_update()
    u0, v0, u1, v1 = _rect_inner(ATLAS_RECTS["lipo_label"], pad=0.008)
    # Dark neutral pixel inside lipo_label dark border (bottom-center of black panel)
    u_dark = u0 + (u1 - u0) * 0.52
    v_dark = v0 + (v1 - v0) * 0.05
    for f in faces:
        n = f.normal
        # App (+X left, +Y up, +Z front) -> Blender (-X right, +Y front, +Z up)
        if abs(n.x) > 0.85:
            f.smooth = False
            for lp in f.loops:
                c = lp.vert.co
                lu = (c.y - z_rear) / sz
                if n.x < 0:  # App left side (+X), visible in front-left hero: front (+Y) -> left (lu=0)
                    lu = 1.0 - lu
                lv = 1.0 - (c.z - y_bot) / sy
                lp[uv].uv = uv_bl_from_pil(
                    u0 + (u1 - u0) * max(0.0, min(1.0, lu)),
                    v0 + (v1 - v0) * max(0.0, min(1.0, lv)),
                )
        elif n.z > 0.85:  # Top face
            f.smooth = False
            for lp in f.loops:
                c = lp.vert.co
                lu = 1.0 - (c.y - z_rear) / sz
                lv = (c.x + sx * 0.5) / sx
                lp[uv].uv = uv_bl_from_pil(
                    u0 + (u1 - u0) * max(0.0, min(1.0, lu)),
                    v0 + (v1 - v0) * max(0.0, min(1.0, lv)),
                )
        else:
            for lp in f.loops:
                lp[uv].uv = uv_bl_from_pil(u_dark, v_dark)

    # 2x Jet-black ballistic nylon straps with thin crimson edge-stitch + titanium buckles
    for sz_pos in (-0.175, 0.155):
        add_box_app(bm, uv, (0.0, 0.550, sz_pos), (0.412, 0.016, 0.090), bevel=0.002, segs=1, rect=ATLAS_RECTS["kevlar"])
        for sgn in (-1.0, 1.0):
            add_box_app(bm, uv, (sgn * 0.203, 0.435, sz_pos), (0.016, 0.230, 0.090), bevel=0.002, segs=1, rect=ATLAS_RECTS["kevlar"])
        add_box_app(bm, uv, (0.214, 0.435, sz_pos), (0.020, 0.064, 0.104), bevel=0.003, segs=1, rect=ATLAS_RECTS["titanium"])

    # Thick 12AWG silicone red & black leads into yellow XT60 connector
    red_pts = [(0.055, 0.425, -0.35), (0.065, 0.395, -0.45), (0.052, 0.345, -0.50), (0.036, 0.320, -0.46)]
    blk_pts = [(-0.055, 0.425, -0.35), (-0.065, 0.395, -0.45), (-0.052, 0.345, -0.50), (-0.036, 0.320, -0.46)]
    add_tube_app(bm, uv, red_pts, radius=0.020, segs=16, rect=ATLAS_RECTS["wire_red"])
    add_tube_app(bm, uv, blk_pts, radius=0.020, segs=16, rect=ATLAS_RECTS["wire_black"])

    # Amass XT60 yellow connector block + gold pins
    add_box_app(bm, uv, (0.0, 0.320, -0.455), (0.112, 0.054, 0.086), bevel=0.007, segs=1, rect=ATLAS_RECTS["xt60_gold"])
    add_cylinder_app(bm, uv, (0.028, 0.320, -0.415), (0.028, 0.320, -0.402), 0.015, 0.015, segs=12, rect=ATLAS_RECTS["gold_sma"])
    add_cylinder_app(bm, uv, (-0.028, 0.320, -0.415), (-0.028, 0.320, -0.402), 0.015, 0.015, segs=12, rect=ATLAS_RECTS["gold_sma"])

    # Tucked white JST-XH 7-pin balance lead
    bal_pts = [(0.11, 0.39, -0.35), (0.17, 0.41, -0.39), (0.18, 0.49, -0.34), (0.17, 0.51, -0.25)]
    add_tube_app(bm, uv, bal_pts, radius=0.009, segs=8, rect=ATLAS_RECTS["white_jst"])
    add_box_app(bm, uv, (0.175, 0.508, -0.22), (0.044, 0.030, 0.066), bevel=0.0, rect=ATLAS_RECTS["white_jst"])

    return _new_obj("Akku_LiPo", bm, mat_detail, "Akku_LiPo", "karosserie", "drohne_detail.webp")


def build_fpv_camera(mat_detail, mat_glass):
    """Crimson CNC side plates, stealth satin-black 26deg micro FPV camera, 32-seg barrel & sapphire lens."""
    bm, uv = _new_bm()
    bm_g, uv_g = _new_bm()

    plate_poly = [
        (0.24, 0.112), (0.45, 0.112), (0.46, 0.240), (0.40, 0.324), (0.24, 0.324),
    ]
    for sgn in (-1.0, 1.0):
        x_in = sgn * 0.148
        x_out = sgn * 0.174
        before_p = set(bm.faces)
        verts_a = [bm.verts.new(to_bl((x_in, py, pz))) for (pz, py) in plate_poly]
        f0 = bm.faces.new(verts_a)
        ret = bmesh.ops.extrude_face_region(bm, geom=[f0])
        ev = [e for e in ret["geom"] if isinstance(e, bmesh.types.BMVert)]
        bmesh.ops.translate(bm, verts=ev, vec=Vector((-(x_out - x_in), 0.0, 0.0)))
        faces = [f for f in bm.faces if f not in before_p]
        bmesh.ops.recalc_face_normals(bm, faces=faces)
        bm.normal_update()
        edges = [e for e in {ed for f in faces for ed in f.edges} if len(e.link_faces) == 2 and e.link_faces[0].normal.dot(e.link_faces[1].normal) < 0.75]
        if edges:
            bmesh.ops.bevel(bm, geom=edges, offset=0.004, segments=1, affect="EDGES", clamp_overlap=True)
            faces = [f for f in bm.faces if f not in before_p]
        _set_uv_rect(bm, uv, faces, ATLAS_RECTS["anod_red"])
        add_cylinder_app(bm, uv, (sgn * 0.172, 0.215, 0.355), (sgn * 0.186, 0.215, 0.355), 0.019, 0.017, segs=16, rect=ATLAS_RECTS["titanium"], bevel=0.002)

    tilt = math.radians(26.0)
    cam_c = (0.0, 0.215, 0.355)
    fwd = (0.0, math.sin(tilt), math.cos(tilt))
    add_box_app(bm, uv, cam_c, (0.285, 0.182, 0.162), rot_x=-tilt, bevel=0.012, segs=1, rect=ATLAS_RECTS["black_metal"])

    def pt_fwd(d):
        return (cam_c[0] + fwd[0] * d, cam_c[1] + fwd[1] * d, cam_c[2] + fwd[2] * d)

    # Stepped 32-seg smooth satin-black lens barrel + crimson trim ring
    add_cylinder_app(bm, uv, pt_fwd(0.072), pt_fwd(0.118), 0.088, 0.084, segs=32, rect=ATLAS_RECTS["black_metal"], bevel=0.004)
    add_cylinder_app(bm, uv, pt_fwd(0.114), pt_fwd(0.132), 0.092, 0.092, segs=32, rect=ATLAS_RECTS["anod_red"], bevel=0.003)
    add_cylinder_app(bm, uv, pt_fwd(0.130), pt_fwd(0.168), 0.084, 0.088, segs=32, rect=ATLAS_RECTS["black_metal"], bevel=0.004)

    # Convex multi-coated sapphire-violet AR glass lens dome (32 segs x 10 rings)
    lens_c = to_bl(pt_fwd(0.146))
    up_dir = Vector((-fwd[0], fwd[2], fwd[1])).normalized()
    q_lens = up_dir.to_track_quat("Z", "Y").to_matrix().to_4x4()
    ret_s = bmesh.ops.create_uvsphere(bm_g, u_segments=32, v_segments=10, radius=0.078, matrix=Matrix.Translation(lens_c) @ q_lens)
    del_verts = []
    for v in ret_s["verts"]:
        local_z = (v.co - lens_c).dot(up_dir)
        if local_z < -0.01:
            del_verts.append(v)
        else:
            v.co -= up_dir * (local_z * 0.56)
    bmesh.ops.delete(bm_g, geom=del_verts, context="VERTS")
    bm_g.faces.ensure_lookup_table()
    _set_smooth(bm_g.faces, True)
    for f in bm_g.faces:
        for lp in f.loops:
            lc = q_lens.inverted() @ (lp.vert.co - lens_c)
            lp[uv_g].uv = (lc.x / 0.16 + 0.5, lc.y / 0.16 + 0.5)

    return [
        _new_obj("FPV_Kamera", bm, mat_detail, "FPV_Kamera", "anbau", "drohne_detail.webp"),
        _new_obj("Verglasung", bm_g, mat_glass, "Verglasung", "glas", "drohne_glas.webp"),
    ]


def build_antennas_and_leds(mat_detail, mat_led):
    """Gold SMA bulkhead, ribbed 32-seg 5.8 GHz Lollipop VTX antenna, ELRS Immortal-T & rear LED bar."""
    bm, uv = _new_bm()
    bm_l, uv_l = _new_bm()

    # Rear TPU antenna mount block (deep crimson accent)
    add_box_app(bm, uv, (0.0, 0.245, -0.435), (0.195, 0.145, 0.084), bevel=0.010, segs=1, rect=ATLAS_RECTS["tpu_red"])
    add_cylinder_app(bm, uv, (0.0, 0.305, -0.455), (0.0, 0.365, -0.492), 0.032, 0.032, segs=24, rect=ATLAS_RECTS["gold_sma"], bevel=0.002)
    add_tube_app(bm, uv, [(0.0, 0.362, -0.490), (0.0, 0.510, -0.575), (0.0, 0.642, -0.625)], radius=0.018, segs=16, rect=ATLAS_RECTS["wire_black"])

    # Ribbed 32-seg crimson/black 5.8 GHz Lollipop VTX antenna head
    add_cylinder_app(bm, uv, (0.0, 0.625, -0.620), (0.0, 0.655, -0.628), 0.034, 0.056, segs=32, rect=ATLAS_RECTS["anod_red"], bevel=0.004)
    add_cylinder_app(bm, uv, (0.0, 0.655, -0.628), (0.0, 0.740, -0.650), 0.068, 0.068, segs=32, rect=ATLAS_RECTS["anod_red"], bevel=0.010)
    add_cylinder_app(bm, uv, (0.0, 0.688, -0.636), (0.0, 0.708, -0.641), 0.072, 0.072, segs=32, rect=ATLAS_RECTS["black_metal"], bevel=0.003)
    add_cylinder_app(bm, uv, (0.0, 0.736, -0.649), (0.0, 0.758, -0.655), 0.060, 0.032, segs=32, rect=ATLAS_RECTS["tpu_red"], bevel=0.005)

    # Horizontal rear ELRS Immortal-T dipole antenna + stealth mount
    add_cylinder_app(bm, uv, (0.0, 0.130, -0.455), (0.0, 0.130, -0.535), 0.022, 0.016, segs=16, rect=ATLAS_RECTS["tpu_black"])
    add_box_app(bm, uv, (0.0, 0.130, -0.538), (0.11, 0.036, 0.034), bevel=0.004, segs=1, rect=ATLAS_RECTS["black_metal"])
    add_cylinder_app(bm, uv, (-0.31, 0.130, -0.538), (0.31, 0.130, -0.538), 0.011, 0.011, segs=16, rect=ATLAS_RECTS["wire_black"])
    add_cylinder_app(bm, uv, (-0.32, 0.130, -0.538), (-0.28, 0.130, -0.538), 0.016, 0.014, segs=12, rect=ATLAS_RECTS["tpu_red"])
    add_cylinder_app(bm, uv, (0.28, 0.130, -0.538), (0.32, 0.130, -0.538), 0.014, 0.016, segs=12, rect=ATLAS_RECTS["tpu_red"])

    # Recessed rear addressable race LED bar (6 emissive cells)
    add_box_app(bm, uv, (0.0, 0.185, -0.432), (0.275, 0.056, 0.022), bevel=0.003, segs=1, rect=ATLAS_RECTS["black_metal"])
    led_faces = add_box_app(bm_l, uv_l, (0.0, 0.185, -0.445), (0.256, 0.042, 0.010), bevel=0.0, rect=ATLAS_RECTS["led_bar"])
    u0, v0, u1, v1 = _rect_inner(ATLAS_RECTS["led_bar"], pad=0.01)
    for f in led_faces:
        for lp in f.loops:
            c = lp.vert.co
            lu = (c.x + 0.128) / 0.256
            lv = 1.0 - (c.z - 0.164) / 0.042
            lp[uv_l].uv = uv_bl_from_pil(
                u0 + (u1 - u0) * max(0.0, min(1.0, lu)),
                v0 + (v1 - v0) * max(0.0, min(1.0, lv)),
            )

    return [
        _new_obj("Antennen", bm, mat_detail, "Antennen", "anbau", "drohne_detail.webp"),
        _new_obj("LED_Heck", bm_l, mat_led, "LED_Heck", "ruecklicht", "drohne_detail.webp"),
    ]


def _add_twisted_blade(bm, uv_layer, mx, py, mz, base_ang, spin_dir, radius=PROP_R, r0=0.056):
    """Twisted, pitched, tapered polycarbonate airfoil blade (10 span x 12 airfoil verts)."""
    n_span = 10
    n_prof = 12
    prof = []
    for k in range(n_prof):
        th = 2.0 * math.pi * k / n_prof
        s = 0.5 * (1.0 - math.cos(th))
        xc = 0.5 - s
        yt = 0.14 * (2.969 * math.sqrt(max(0.0, s)) - 1.26 * s - 3.516 * s * s + 2.843 * s ** 3 - 1.015 * s ** 4)
        camber = 0.045 * math.sin(math.pi * s)
        yc = camber + (yt if th < math.pi else -yt)
        prof.append((xc, yc))

    rings = []
    for i in range(n_span + 1):
        t = i / n_span
        r = r0 + (radius - r0) * t
        chord = 0.072 + 0.088 * math.sin(math.pi * min(1.0, t * 0.96 + 0.06)) * (1.0 - 0.35 * t * t)
        if t > 0.88:
            chord *= max(0.32, math.sqrt(max(0.05, 1.0 - ((t - 0.88) / 0.125) ** 2)))
        thick = chord * (1.15 - 0.65 * t)
        pitch = math.radians(32.0 - 18.0 * t)
        sweep = -spin_dir * 0.045 * (t ** 2.3)
        rad_dir = Vector((math.cos(base_ang), 0.0, math.sin(base_ang)))
        tan_dir = Vector((-math.sin(base_ang) * spin_dir, 0.0, math.cos(base_ang) * spin_dir))
        up_dir = Vector((0.0, 1.0, 0.0))

        ring = []
        for (xc, yc) in prof:
            lx, ly = xc * chord, yc * thick
            tx = lx * math.cos(pitch) - ly * math.sin(pitch)
            ty = lx * math.sin(pitch) + ly * math.cos(pitch)
            p_app = Vector((mx, py, mz)) + rad_dir * r + tan_dir * (tx + sweep) + up_dir * (ty + 0.012 * t * t)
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
            f.loops[0][uv_layer].uv = uv_bl_from_pil(uA, 0.02 + 0.96 * t0)
            f.loops[1][uv_layer].uv = uv_bl_from_pil(uB, 0.02 + 0.96 * t0)
            f.loops[2][uv_layer].uv = uv_bl_from_pil(uB, 0.02 + 0.96 * t1)
            f.loops[3][uv_layer].uv = uv_bl_from_pil(uA, 0.02 + 0.96 * t1)
            faces.append(f)
    f_root = bm.faces.new(rings[0][1][::-1])
    f_tip = bm.faces.new(rings[-1][1])
    for lp in f_root.loops:
        lp[uv_layer].uv = uv_bl_from_pil(0.25, 0.03)
    for lp in f_tip.loops:
        lp[uv_layer].uv = uv_bl_from_pil(0.25, 0.97)
    faces.extend([f_root, f_tip])
    return faces


def build_rotors_and_disks(mat_prop, mat_disk):
    """4x smooth 32-seg CNC motor bells (leaving 22mm open copper stator gap!), dome Nyloc & 3 twisted blades."""
    objs = []
    bell_rect = (0.52, 0.02, 0.98, 0.98)
    for idx, (tag, mx, mz, sd) in enumerate(MOTOR_XY):
        bm, uv = _new_bm()
        # 1. Spinning 2207 CNC bell skirt (Y = 0.158..0.208 — leaves crisp 0.022m copper gap above 0.136 base!)
        add_cylinder_app(bm, uv, (mx, 0.158, mz), (mx, 0.208, mz), 0.148, 0.146, segs=32, rect=bell_rect, bevel=0.004, smooth_side=True)
        add_cylinder_app(bm, uv, (mx, 0.206, mz), (mx, 0.218, mz), 0.142, 0.118, segs=32, rect=bell_rect, bevel=0.003, smooth_side=True)
        for sp in range(6):
            sa = 2.0 * math.pi * sp / 6.0
            sx, sz = mx + 0.072 * math.cos(sa), mz + 0.072 * math.sin(sa)
            add_box_app(bm, uv, (sx, 0.217, sz), (0.095, 0.014, 0.026), rot_y=-sa, bevel=0.002, segs=1, rect=bell_rect)
        # Prop central hub + flanged titanium Nyloc dome locknut (24 segs smooth)
        add_cylinder_app(bm, uv, (mx, 0.214, mz), (mx, 0.244, mz), 0.068, 0.064, segs=24, rect=(0.04, 0.02, 0.46, 0.16), bevel=0.003, smooth_side=True)
        add_cylinder_app(bm, uv, (mx, 0.242, mz), (mx, 0.252, mz), 0.048, 0.044, segs=24, rect=(0.56, 0.04, 0.94, 0.18), bevel=0.002, smooth_side=True)
        # Smooth dome cap on top of Nyloc nut
        dome_c = to_bl((mx, 0.252, mz))
        ret_d = bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=6, radius=0.036, matrix=Matrix.Translation(dome_c))
        rm_v = [v for v in ret_d["verts"] if v.co.z < dome_c.z - 0.002]
        bmesh.ops.delete(bm, geom=rm_v, context="VERTS")
        for v in ret_d["verts"]:
            if v.is_valid:
                v.co.z = dome_c.z + (v.co.z - dome_c.z) * 0.62
        bm.faces.ensure_lookup_table()
        for f in bm.faces:
            if any(v.co.z > dome_c.z + 0.001 for v in f.verts):
                f.smooth = True
                for lp in f.loops:
                    lp[uv].uv = uv_bl_from_pil(0.75, 0.10)

        # 3 twisted polycarbonate airfoil blades
        phase0 = idx * 0.42
        for bi in range(3):
            _add_twisted_blade(bm, uv, mx, PROP_PIVOT_Y, mz, phase0 + (2.0 * math.pi * bi / 3.0), sd, radius=PROP_R)

        objs.append(_new_obj(
            f"Rotor_{tag}", bm, mat_prop, f"Rotor_{tag}", "anbau", "drohne_prop.webp",
            extra={"quadRotor": True, "blatt": True, "quadIdx": idx, "pivot": [mx, PROP_PIVOT_Y, mz], "spinDir": sd},
        ))

        # 2. Translucent radial motion-blur disk (32 segs)
        bm_d, uv_d = _new_bm()
        segs = 32
        r_in, r_out = 0.065, PROP_R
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
            f"RotorDisk_{tag}", bm_d, mat_disk, f"RotorDisk_{tag}", "rotordisk", "drohne_disk.webp",
            extra={"quadDisk": True, "quadIdx": idx, "pivot": [mx, PROP_PIVOT_Y, mz], "spinDir": sd},
        ))
    return objs


def build_fpv_cockpit_export(mat_cockpit):
    """Two sleek peripheral beveled carbon/crimson side camera-cage cheeks (100% open sky, zero brow/knobs)."""
    bm_c, uv_c = _new_bm()
    bm_r, uv_r = _new_bm()
    carb_rect = (0.03, 0.04, 0.47, 0.96)
    red_rect = (0.53, 0.04, 0.97, 0.96)

    # Positioned cleanly at the outermost ~2.5% of the 80deg vertical (~112.5deg horiz) FOV tilted up 18deg
    tilt = math.radians(COCKPIT_PITCH_DEG)
    for sgn in (-1.0, 1.0):
        # Outer dark-carbon side cheek
        add_box_app(bm_c, uv_c, (sgn * 0.270, 0.311, 0.651), (0.014, 0.175, 0.032), rot_x=-tilt, bevel=0.003, segs=1, rect=carb_rect)
        # Thin crimson anodized trim strip along inner lip
        add_box_app(bm_r, uv_r, (sgn * 0.264, 0.311, 0.648), (0.003, 0.140, 0.010), rot_x=-tilt, bevel=0.001, segs=1, rect=red_rect)

    obj_c = _new_obj("CK_CarbonCheeks", bm_c, mat_cockpit, "FPV_Cage_Carbon", "cockpit", "drohne_cockpit.webp")
    obj_r = _new_obj("CK_CrimsonTrim", bm_r, mat_cockpit, "FPV_Cage_Trim", "cockpit", "drohne_cockpit.webp")
    ck_objs = [obj_c, obj_r]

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
            "rough": 0.34 if "Carbon" in obj["os_name"] else 0.24,
            "metal": 0.20 if "Carbon" in obj["os_name"] else 0.90,
        })
        e0 += len(E)
        i0 += len(I)

    E_tot = np.concatenate(ecken_all, axis=0)
    I_tot = np.concatenate(idx_all, axis=0)
    meta_raw = {
        "version": 2,
        "style": "aircraft_rcdrohne",
        "atlas": "img/autos/rcdrohne/drohne_cockpit.webp",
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
    print(f"DROHNE COCKPIT k16: {len(E_tot)} verts, {len(I_tot)//3} tris, {len(raw_k16)} bytes")
    return ck_objs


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
            "tex": obj.get("os_tex", "drohne_detail.webp"),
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
    reifen = {"radius": 0.14, "breite": 0.08, "spur": 1.6, "bodenfreiheit": 0.0}
    meta = {
        "name": "FPV Renndrohne",
        "kennung": "rcdrohne",
        "quelle": "Eigenbau in Blender 5.3 (tools/blender_rcdrohne.py)",
        "lizenz": "AGPL-3.0 (eigenes OmegaSim-Modell, siehe LIZENZ.txt)",
        "koordinaten": "m; +x links, +y oben, +z vorn",
        "ecken": int(len(E_tot)),
        "indizes": int(len(I_tot)),
        "indexAb": int(E_tot.nbytes),
        "schritt": 32,
        "teile": teile,
        "helikopter": True,
        "drohne": True,
        "quadRotoren": [[mx, PROP_PIVOT_Y, mz, sd] for (_, mx, mz, sd) in MOTOR_XY],
        "flugLichter": [
            {"art": "nav", "pos": [0.80, 0.09, 0.94], "farbe": [1.0, 0.16, 0.12], "gr": 0.15},
            {"art": "nav", "pos": [-0.80, 0.09, 0.94], "farbe": [0.10, 1.0, 0.34], "gr": 0.15},
            {"art": "strobe", "pos": [0.10, 0.185, -0.46], "farbe": [1.0, 0.14, 0.56], "gr": 0.24},
            {"art": "strobe", "pos": [-0.10, 0.185, -0.46], "farbe": [0.16, 0.92, 1.0], "gr": 0.24, "phase": 0.5},
            {"art": "beacon", "pos": [0.0, 0.76, -0.66], "farbe": [1.0, 0.10, 0.12], "gr": 0.14},
        ],
        "unten": round(float(lo_all[1]), 4),
        "physik": {
            "masse": 0.65,
            "schwerpunktHoehe": 0.0,
            "radstand": round(laenge * 0.56, 3),
            "a": round(laenge * 0.28, 3),
            "b": round(laenge * 0.28, 3),
            "vorderachse": round(laenge * 0.28, 3),
            "hinterachse": round(-laenge * 0.28, 3),
            "laenge": round(laenge, 3),
            "breite": round(breite, 3),
            "hoehe": round(hoehe, 3),
            "reifen": {"vorn": dict(reifen), "hinten": dict(reifen)},
        },
        "steckbrief": {
            "charakter": {
                "de": "5-Zoll-6S-Carbon-FPV-Renndrohne mit True-X-Rahmen, vier 2207-Brushless-Motoren, Dreiblatt-Propellern, 6S-1300mAh-LiPo und 26°-FPV-Kamera.",
                "en": "5-inch 6S carbon FPV racing quadcopter with True-X frame, four 2207 brushless motors, tri-blade props, 6S 1300mAh LiPo and 26° tilted FPV cam.",
                "es": "Dron de carreras FPV de carbono 5\" 6S con chasis True-X, cuatro motores brushless 2207, hélices tripala, LiPo 6S 1300mAh y cámara FPV inclinada 26°.",
            },
            "motor": {
                "de": "4x 2207 Brushless-Outrunner (6S 1300mAh LiPo)",
                "en": "4x 2207 brushless outrunners (6S 1300mAh LiPo)",
                "es": "4x brushless 2207 (LiPo 6S 1300mAh)",
            },
        },
        "vr_eye": list(VR_EYE),
        "cockpitFov": COCKPIT_FOV_DEG,
        "cockpitPitchDeg": COCKPIT_PITCH_DEG,
        "cockpitAusblenden": ["Verglasung", "FPV_Kamera"],
    }
    with open(os.path.join(OUT_DIR, "auto.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    with open(os.path.join(OUT_DIR, "LIZENZ.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write("FPV Renndrohne (rcdrohne)\nEigenbau fuer OmegaSim, erstellt in Blender 5.3 mit tools/blender_rcdrohne.py.\nLizenz: AGPL-3.0 (wie OmegaSim).\n")
    print(f"DROHNE EXPORT: {len(E_tot)} verts, {len(I_tot)//3} tris, {len(teile)} parts, "
          f"auto.bin={os.path.getsize(bin_path)} B, min_y={lo_all[1]:.4f}, len={laenge:.2f} m, w={breite:.2f} m, h={hoehe:.2f} m")


def _look_at(cam_obj, target):
    cam_obj.rotation_euler = (Vector(target) - cam_obj.location).to_track_quat("-Z", "Y").to_euler()


def _setup_studio_lighting(scene):
    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.16, 0.18, 0.23, 1.0)
    ramp.color_ramp.elements[1].position = 0.55
    ramp.color_ramp.elements[1].color = (0.80, 0.84, 0.90, 1.0)
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 1.30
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

    add_area("Key", (-3.2, 3.6, 3.0), (0.0, 0.0, 0.24), 560, 2.6, (1.0, 0.97, 0.93))
    add_area("Fill", (3.8, 2.2, 1.8), (0.0, 0.0, 0.24), 280, 3.2, (0.80, 0.90, 1.0))
    add_area("Rim", (1.6, -3.5, 2.4), (0.0, -0.1, 0.30), 460, 2.8, (0.96, 0.98, 1.0))


def render_showcases(objs, ck_objs):
    for o in objs:
        if o.get("os_rolle") == "rotordisk":
            o.hide_render = True
    for o in ck_objs:
        o.hide_render = True

    scene = bpy.context.scene
    dev = cycles_utils.setup_cycles(scene, samples=48, use_denoise=True, prefer_gpu=True)
    print("Cycles device:", dev)
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = -0.05
    _setup_studio_lighting(scene)

    cam_d = bpy.data.cameras.new("Cam")
    cam = bpy.data.objects.new("Cam", cam_d)
    scene.collection.objects.link(cam)
    scene.camera = cam

    bpy.ops.mesh.primitive_plane_add(size=32.0, location=(0.0, 0.0, 0.0))
    floor = bpy.context.active_object
    fm = bpy.data.materials.new("StudioFloor")
    fm.use_nodes = True
    fb = fm.node_tree.nodes.get("Principled BSDF")
    fb.inputs["Base Color"].default_value = (0.28, 0.30, 0.34, 1.0)
    fb.inputs["Roughness"].default_value = 0.54
    floor.data.materials.append(fm)

    def shoot(path, loc, target, lens=None, fov_h_deg=None, fov_v_deg=None, w=1280, h=720, transparent=False):
        if fov_v_deg is not None:
            cam_d.lens_unit = "FOV"
            cam_d.sensor_fit = "VERTICAL"
            cam_d.angle = math.radians(fov_v_deg)
        elif fov_h_deg is not None:
            cam_d.lens_unit = "FOV"
            cam_d.sensor_fit = "HORIZONTAL"
            cam_d.angle = math.radians(fov_h_deg)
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

    # 1. Garage preview WebP (640x360 transparent -> studio gradient + soft shadow)
    floor.hide_render = True
    prev_tmp = os.path.join(tempfile.gettempdir(), "drohne_prev_rgba.png")
    shoot(prev_tmp, (-2.65, 2.95, 1.24), (0.0, -0.02, 0.24), lens=38.0, w=640, h=360, transparent=True)
    rgba = Image.open(prev_tmp).convert("RGBA")
    sh = Image.new("RGBA", rgba.size, (0, 0, 0, 0))
    alpha_arr = np.asarray(rgba.getchannel("A"), dtype=np.float32)
    ys, xs = np.nonzero(alpha_arr > 25)
    if len(xs):
        x0, x1, yb = int(xs.min()), int(xs.max()), int(ys.max())
        m = Image.new("L", rgba.size, 0)
        ImageDraw.Draw(m).ellipse([x0 + 52, yb - 24, x1 - 52, yb + 6], fill=125)
        m = m.filter(ImageFilter.GaussianBlur(14))
        sh.putalpha(m)
    sh.alpha_composite(rgba)
    vorschau_bilder.auf_hintergrund(sh).save(os.path.join(OUT_DIR, "vorschau.webp"), "WEBP", quality=88, method=6)
    try:
        os.remove(prev_tmp)
    except OSError:
        pass

    if ARTIFACT_DIR:
        os.makedirs(ARTIFACT_DIR, exist_ok=True)
        floor.hide_render = False
        # 2. Hero render (3/4 front-left)
        shoot(os.path.join(ARTIFACT_DIR, "drohne_studio_hero.png"),
              (-2.55, 2.75, 1.18), (0.0, -0.02, 0.24), lens=36.0, w=1280, h=720)

        # 3. 2x2 Macro Close-up Proof Sheet
        tiles = [
            ((-1.26, 1.28, 0.38), (-0.80, 0.80, 0.175), 64.0),  # Motor FL + gleaming copper coils + smooth bell + Nyloc dome
            ((-0.52, 0.94, 0.42), (0.0, 0.35, 0.215), 58.0),    # Stealth-black FPV cam + sapphire lens + crimson standoffs
            ((1.05, -0.78, 0.82), (0.0, -0.08, 0.34), 46.0),    # OMEGA 6S LiPo label + nylon straps + XT60 + lollipop VTX
            ((2.05, -2.15, 0.98), (0.0, -0.06, 0.26), 40.0),    # 3/4 rear silhouette + LED bar + ELRS dipole
        ]
        imgs = []
        for idx, (cl, ct, ln) in enumerate(tiles):
            tp = os.path.join(tempfile.gettempdir(), f"drohne_tile_{idx}.png")
            shoot(tp, cl, ct, lens=ln, w=640, h=360)
            imgs.append(Image.open(tp).convert("RGB"))
            try:
                os.remove(tp)
            except OSError:
                pass
        sheet = Image.new("RGB", (1280, 720), (20, 22, 26))
        sheet.paste(imgs[0], (0, 0))
        sheet.paste(imgs[1], (640, 0))
        sheet.paste(imgs[2], (0, 360))
        sheet.paste(imgs[3], (640, 360))
        sheet.save(os.path.join(ARTIFACT_DIR, "drohne_studio_closeup.png"))

        # 4. FPV Onboard Cockpit Render (100% open sky, sleek outer side cheeks)
        for o in objs:
            if o.get("os_name") in ("Verglasung", "FPV_Kamera"):
                o.hide_render = True
        for o in ck_objs:
            o.hide_render = False
        eye_bl = to_bl(VR_EYE)
        pitch_r = math.radians(COCKPIT_PITCH_DEG)
        tgt_app = (VR_EYE[0], VR_EYE[1] + 5.0 * math.sin(pitch_r), VR_EYE[2] + 5.0 * math.cos(pitch_r))
        shoot(os.path.join(ARTIFACT_DIR, "drohne_fpv_cockpit.png"),
              eye_bl, to_bl(tgt_app), fov_v_deg=COCKPIT_FOV_DEG, w=1280, h=720)
        print("Saved drone hero, closeup sheet & FPV cockpit proof to", ARTIFACT_DIR)


def main():
    cycles_utils.clear_scene()
    with tempfile.TemporaryDirectory() as tex_dir:
        tex_files = generate_textures(tex_dir)
        mats = {
            "carbon": make_mat("Drohne_Carbon", tex_files["carbon"], coat=0.58),
            "detail": make_mat("Drohne_Detail", tex_files["detail"], coat=0.22),
            "led": make_mat("Drohne_LED", tex_files["detail"], emis_strength=6.5),
            "prop": make_mat("Drohne_Prop", tex_files["prop"], coat=0.48),
            "glas": make_mat("Drohne_Glas", tex_files["glas"], is_glass=True),
            "disk": make_mat("Drohne_Disk", tex_files["disk"], is_disk=True),
            "cockpit": make_mat("Drohne_Cockpit", tex_files["cockpit"], coat=0.35),
        }
        objs = []
        objs.extend(build_frame_carbon(mats["carbon"], mats["detail"]))
        objs.append(build_motors_stationary(mats["detail"]))
        objs.append(build_stack_electronics(mats["detail"]))
        objs.append(build_lipo_battery(mats["detail"]))
        objs.extend(build_fpv_camera(mats["detail"], mats["glas"]))
        objs.extend(build_antennas_and_leds(mats["detail"], mats["led"]))
        objs.extend(build_rotors_and_disks(mats["prop"], mats["disk"]))

        ck_objs = build_fpv_cockpit_export(mats["cockpit"])
        export_omegasim(objs)
        render_showcases(objs, ck_objs)


if __name__ == "__main__":
    main()
