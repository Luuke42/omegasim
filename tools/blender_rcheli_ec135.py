#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""AAA / Film-Reference Blender 5.3 generator for the H135 Rettungsheli (EC135-style)
in OmegaSim (img/autos/rcheli_ec135/).

Exports:
  - img/autos/rcheli_ec135/auto.bin     (float32 <8f verts + uint16 <H indices)
  - img/autos/rcheli_ec135/auto.json    (OmegaSim metadata, helikopter=True, rotorNabe, heckNabe, physik, steckbrief)
  - img/autos/rcheli_ec135/*.webp       (compact runtime albedo textures with rescue livery, panel lines, rivets)
  - img/autos/rcheli_ec135/vorschau.webp (640x360 Cycles 3/4 hero on OmegaSim studio gradient)
  - img/autos/rcheli_ec135/LIZENZ.txt
  - <artifact_dir>/ec135_studio_hero.png    (1280x720 Cycles hero render)
  - <artifact_dir>/ec135_studio_closeup.png (1280x720 2x2 Cycles close-up proof sheet)

Coordinate contract (determinant +1, preserves winding and normals):
  App (+X left, +Y up, +Z front) <-> Blender (-X right, +Y front, +Z up)
    bl = (-ax, az, ay)
    app = (-bx, bz, by)
    v_app = 1.0 - v_bl

Usage:
  blender --background --python tools/blender_rcheli_ec135.py -- [artifact_dir]
"""
import json
import math
import os
import sys
import tempfile

import bpy
import bmesh
import numpy as np
from mathutils import Vector
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
if os.path.join(HERE, "blender") not in sys.path:
    sys.path.insert(0, os.path.join(HERE, "blender"))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import cycles_utils
import vorschau_bilder

OUT_DIR = os.path.join(REPO, "img", "autos", "rcheli_ec135")
ARTIFACT_DIR = None
if "--" in sys.argv:
    _args = sys.argv[sys.argv.index("--") + 1:]
    if _args:
        ARTIFACT_DIR = _args[0]

# Exact helicopter geometry / rotor pivot contract (app meters, scaled by VF_EINHEITEN_JE_M = 1.86)
ROTOR_NABE = (0.0, 1.32, 0.06)
ROTOR_R = 1.68
HECK_NABE = (0.0, 0.72, -2.12)
FENESTRON_INNER_R = 0.265
FENESTRON_OUTER_R = 0.375
FENESTRON_HALF_W = 0.082
SKID_X = 0.46
SKID_R = 0.026
MAX_VERTS_PER_PART = 65535


def to_bl(p):
    return Vector((-float(p[0]), float(p[2]), float(p[1])))


def _fbm(h, w, freqs=(4, 12, 32, 64), seed=31):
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


def _height_to_normal(height, strength=3.4):
    dx = np.gradient(height, axis=1)
    dy = np.gradient(height, axis=0)
    nx, ny, nz = -dx * strength, dy * strength, np.ones_like(height)
    inv_l = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    rgb = np.stack([nx * inv_l * 0.5 + 0.5, ny * inv_l * 0.5 + 0.5, nz * inv_l * 0.5 + 0.5], axis=-1)
    return np.clip(rgb * 255.0, 0, 255).astype(np.uint8)


def _load_font(size):
    for fp in (r"C:\Windows\Fonts\arialbd.ttf", r"C:\Windows\Fonts\seguisb.ttf"):
        if os.path.isfile(fp):
            try:
                return ImageFont.truetype(fp, size)
            except Exception:
                pass
    return ImageFont.load_default()


def generate_textures(tex_dir):
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(tex_dir, exist_ok=True)
    paths = {}

    # 1. Main Rescue Livery Skin (1024x1024)
    # UV layout: u = longitudinal (0 = tail z=-2.58 .. 1 = nose z=+1.46)
    #            v_app = circumferential (0 = top, 0.25 = left +X, 0.50 = bottom, 0.75 = right -X, 1.0 = top)
    W, H = 1024, 1024
    noise = _fbm(H, W, (8, 24, 64), seed=55)
    base = np.full((H, W, 3), [244.0, 192.0, 18.0], dtype=np.float32)  # Rescue Yellow
    base += (noise[..., None] - 0.5) * 10.0
    rough = np.full((H, W), 0.18, dtype=np.float32)
    metal = np.full((H, W), 0.08, dtype=np.float32)
    height = np.full((H, W), 140.0, dtype=np.float32)

    alb = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), "RGB")
    h_img = Image.fromarray(np.clip(height, 0, 255).astype(np.uint8), "L")
    r_img = Image.fromarray(np.clip(rough * 255.0, 0, 255).astype(np.uint8), "L")
    m_img = Image.fromarray(np.clip(metal * 255.0, 0, 255).astype(np.uint8), "L")
    adr, hdr, rdr, mdr = ImageDraw.Draw(alb), ImageDraw.Draw(h_img), ImageDraw.Draw(r_img), ImageDraw.Draw(m_img)

    # Dark anthracite belly band (v_app: 0.36..0.64)
    adr.rectangle([0, int(H * 0.36), W, int(H * 0.64)], fill=(34, 38, 44))
    rdr.rectangle([0, int(H * 0.36), W, int(H * 0.64)], fill=82)
    mdr.rectangle([0, int(H * 0.36), W, int(H * 0.64)], fill=45)

    # Signal Red rescue cheatline stripe separating yellow & anthracite belly
    for y0, y1 in ((int(H * 0.315), int(H * 0.360)), (int(H * 0.640), int(H * 0.685))):
        adr.rectangle([0, y0, W, y1], fill=(214, 28, 30))
        adr.rectangle([0, y0 - 5 if y0 < H // 2 else y1, W, y0 if y0 < H // 2 else y1 + 5], fill=(246, 246, 248))

    # Red high-visibility tail fin stripe & hazard band
    adr.rectangle([int(W * 0.02), 0, int(W * 0.16), H], fill=(214, 28, 30))
    adr.rectangle([int(W * 0.24), 0, int(W * 0.285), H], fill=(214, 28, 30))
    adr.rectangle([int(W * 0.285), 0, int(W * 0.300), H], fill=(246, 246, 248))

    # Anti-glare matte black top nose section
    for y0, y1 in ((0, 72), (H - 72, H)):
        adr.rectangle([int(W * 0.80), y0, W, y1], fill=(32, 34, 38))
        rdr.rectangle([int(W * 0.80), y0, W, y1], fill=195)

    # Sliding door outline seam & cabin panel lines
    for x in (int(W * 0.45), int(W * 0.54), int(W * 0.63), int(W * 0.72), int(W * 0.82)):
        adr.line([(x, 0), (x, H)], fill=(80, 62, 18), width=2)
        hdr.line([(x, 0), (x, H)], fill=52, width=2)
        for y in range(20, H, 28):
            hdr.ellipse([x - 5, y - 1, x - 3, y + 1], fill=95)
            hdr.ellipse([x + 3, y - 1, x + 5, y + 1], fill=95)
    # Recessed sliding door rectangular frame on both sides
    for yc in (int(H * 0.24), int(H * 0.76)):
        adr.rectangle([int(W * 0.55), yc - 60, int(W * 0.71), yc + 60], outline=(62, 48, 12), width=3)
        hdr.rectangle([int(W * 0.55), yc - 60, int(W * 0.71), yc + 60], outline=38, width=3)

    # Stencils: "RESCUE", "H-135" & "DANGER" arrows (correctly oriented left-to-right on BOTH flanks!)
    # On left (+X, v~0.25): nose (+Z, +u) is LEFT when viewed from outside -> FLIP_LEFT_RIGHT required!
    # On right (-X, v~0.75): nose (+Z, +u) is RIGHT -> FLIP_TOP_BOTTOM required because +v runs upward on -X!
    f_big = _load_font(38)
    f_med = _load_font(26)
    f_sm = _load_font(18)

    stamp_base = Image.new("RGBA", (220, 82), (0, 0, 0, 0))
    sd = ImageDraw.Draw(stamp_base)
    sd.text((10, 4), "RESCUE", font=f_big, fill=(24, 26, 30, 255))
    sd.text((12, 46), "H-135", font=f_med, fill=(208, 26, 28, 255))
    stamp_l = stamp_base.transpose(Image.FLIP_LEFT_RIGHT)
    stamp_r = stamp_base.transpose(Image.FLIP_TOP_BOTTOM)
    # Place neatly inside door panel clear of upper/lower sliding tracks (v_app ~ 0.19..0.28 / 0.72..0.81)
    alb.paste(stamp_l, (int(W * 0.545), int(H * 0.185)), stamp_l)
    alb.paste(stamp_r, (int(W * 0.545), int(H * 0.815) - 82), stamp_r)

    # White rescue cross badge on cabin rear flank
    for cx, cy in ((int(W * 0.50), int(H * 0.22)), (int(W * 0.50), int(H * 0.78))):
        adr.ellipse([cx - 24, cy - 24, cx + 24, cy + 24], fill=(214, 28, 30), outline=(248, 248, 250), width=3)
        adr.rectangle([cx - 5, cy - 14, cx + 5, cy + 14], fill=(248, 248, 250))
        adr.rectangle([cx - 14, cy - 5, cx + 14, cy + 5], fill=(248, 248, 250))

    # Tailboom "DANGER" warning arrow
    d_base = Image.new("RGBA", (130, 34), (0, 0, 0, 0))
    ImageDraw.Draw(d_base).text((6, 6), "DANGER <", font=f_sm, fill=(24, 26, 30, 255))
    d_l = d_base.transpose(Image.FLIP_LEFT_RIGHT)
    d_r = d_base.transpose(Image.FLIP_TOP_BOTTOM)
    alb.paste(d_l, (int(W * 0.305), int(H * 0.215)), d_l)
    alb.paste(d_r, (int(W * 0.305), int(H * 0.785) - 34), d_r)

    # Subtle AO darkening around cowling & belly seam
    alb_np = np.asarray(alb, dtype=np.float32)
    yy = np.linspace(0, 1, H)[:, None]
    ao = 1.0 - 0.14 * np.exp(-((yy - 0.5) / 0.12) ** 2)
    alb = Image.fromarray(np.clip(alb_np * ao[..., None], 0, 255).astype(np.uint8), "RGB")

    nrm = Image.fromarray(_height_to_normal(np.asarray(h_img, np.float32) / 255.0 + (noise - 0.5) * 0.02, 4.0), "RGB")
    alb.save(os.path.join(OUT_DIR, "ec135_rumpf.webp"), "WEBP", quality=88, method=6)
    alb.save(os.path.join(tex_dir, "ec135_rumpf_alb.png"))
    nrm.save(os.path.join(tex_dir, "ec135_rumpf_nrm.png"))
    r_img.save(os.path.join(tex_dir, "ec135_rumpf_rgh.png"))
    m_img.save(os.path.join(tex_dir, "ec135_rumpf_met.png"))
    paths["rumpf"] = ("ec135_rumpf.webp", "ec135_rumpf_alb.png", "ec135_rumpf_nrm.png", "ec135_rumpf_rgh.png", "ec135_rumpf_met.png")

    # 2. Detail Atlas (512x512, 4x4 grid)
    #   (0,0) Titanium exhaust       (1,0) Dark intake louver grille  (2,0) Anthracite carbon/skids   (3,0) Window mullion black
    #   (0,1) Rescue yellow solid    (1,1) Signal red beacon/stripe   (2,1) Brushed alloy / winch     (3,1) Bright chrome / pitot
    #   (0,2) Pilot seat fabric      (1,2) Avionics MFD screen        (2,2) Cabin floor anti-slip     (3,2) Sensor FLIR lens dark
    #   (0,3) Green nav strobe       (1,3) White strobe/stripe        (2,3) Matte heat shield metal   (3,3) Rubber wear pad
    D = 512
    ts = D // 4
    da = Image.new("RGB", (D, D), (50, 52, 56))
    dr = Image.new("L", (D, D), 120)
    dm = Image.new("L", (D, D), 120)
    dh = Image.new("L", (D, D), 128)
    dd, drd, dmd, dhd = ImageDraw.Draw(da), ImageDraw.Draw(dr), ImageDraw.Draw(dm), ImageDraw.Draw(dh)
    specs = {
        (0, 0): ((128, 120, 114), 86, 228),
        (1, 0): ((22, 24, 28), 185, 140),
        (2, 0): ((36, 40, 46), 110, 80),
        (3, 0): ((22, 24, 28), 96, 120),
        (0, 1): ((244, 192, 18), 46, 20),
        (1, 1): ((218, 28, 30), 42, 18),
        (2, 1): ((178, 184, 192), 68, 232),
        (3, 1): ((232, 236, 242), 20, 250),
        (0, 2): ((50, 54, 60), 220, 0),
        (1, 2): ((14, 24, 34), 48, 20),
        (2, 2): ((38, 40, 44), 215, 25),
        (3, 2): ((12, 18, 28), 16, 120),
        (0, 3): ((30, 214, 68), 32, 10),
        (1, 3): ((242, 244, 248), 54, 15),
        (2, 3): ((92, 94, 98), 125, 210),
        (3, 3): ((22, 23, 26), 230, 0),
    }
    for (cx, cy), (rgb, rg, mt) in specs.items():
        x0, y0 = cx * ts, cy * ts
        dd.rectangle([x0, y0, x0 + ts, y0 + ts], fill=rgb)
        drd.rectangle([x0, y0, x0 + ts, y0 + ts], fill=rg)
        dmd.rectangle([x0, y0, x0 + ts, y0 + ts], fill=mt)
    # Louver grille slats in (1,0)
    for y in range(6, ts, 8):
        dd.line([(ts + 4, y), (2 * ts - 4, y)], fill=(8, 9, 10), width=4)
        dhd.line([(ts + 4, y), (2 * ts - 4, y)], fill=40, width=4)
    # Avionics MFD artificial horizon / charts in (1,2)
    mx0, my0 = ts, 2 * ts
    for ox in (12, 68):
        dd.rectangle([mx0 + ox, my0 + 28, mx0 + ox + 46, my0 + 92], fill=(16, 48, 72), outline=(92, 104, 118), width=2)
        dd.rectangle([mx0 + ox + 4, my0 + 62, mx0 + ox + 42, my0 + 88], fill=(64, 48, 28))
        dd.line([(mx0 + ox + 4, my0 + 62), (mx0 + ox + 42, my0 + 62)], fill=(120, 236, 160), width=2)
        dd.ellipse([mx0 + ox + 12, my0 + 36, mx0 + ox + 34, my0 + 58], outline=(235, 240, 120), width=2)
    # Carbon diamond weave hint in (2,0)
    cx0, cy0 = 2 * ts, 0
    for y in range(0, ts, 6):
        for x in range(0, ts, 6):
            if ((x + y) // 6) % 2 == 0:
                dd.rectangle([cx0 + x, cy0 + y, cx0 + x + 3, cy0 + y + 3], fill=(46, 50, 56))
    dnrm = Image.fromarray(_height_to_normal(np.asarray(dh, np.float32) / 255.0, 4.0), "RGB")
    da.save(os.path.join(OUT_DIR, "ec135_detail.webp"), "WEBP", quality=88, method=6)
    da.save(os.path.join(tex_dir, "ec135_detail_alb.png"))
    dnrm.save(os.path.join(tex_dir, "ec135_detail_nrm.png"))
    dr.save(os.path.join(tex_dir, "ec135_detail_rgh.png"))
    dm.save(os.path.join(tex_dir, "ec135_detail_met.png"))
    paths["detail"] = ("ec135_detail.webp", "ec135_detail_alb.png", "ec135_detail_nrm.png", "ec135_detail_rgh.png", "ec135_detail_met.png")

    # 3. Rotor Blade Texture (512x128: u=0 hub root .. u=1 tip with vivid high-vis rescue stripes!)
    RW, RH = 512, 128
    ra = Image.new("RGB", (RW, RH), (30, 32, 36))
    rr = Image.new("L", (RW, RH), 96)
    rm = Image.new("L", (RW, RH), 48)
    rad = ImageDraw.Draw(ra)
    rrd = ImageDraw.Draw(rr)
    # Metal root cuff & erosion strip on leading edge
    rad.rectangle([0, 0, int(RW * 0.14), RH], fill=(118, 124, 134))
    rad.rectangle([0, 0, RW, 16], fill=(168, 174, 182))
    # High-vis yellow / red tip warning stripes
    rad.rectangle([int(RW * 0.78), 0, int(RW * 0.85), RH], fill=(244, 192, 18))
    rad.rectangle([int(RW * 0.85), 0, int(RW * 0.90), RH], fill=(214, 28, 30))
    rad.rectangle([int(RW * 0.90), 0, int(RW * 0.95), RH], fill=(244, 192, 18))
    rad.rectangle([int(RW * 0.95), 0, RW, RH], fill=(214, 28, 30))
    rrd.rectangle([int(RW * 0.78), 0, RW, RH], fill=62)
    ra.save(os.path.join(OUT_DIR, "ec135_rotor.webp"), "WEBP", quality=88, method=6)
    ra.save(os.path.join(tex_dir, "ec135_rotor_alb.png"))
    rr.save(os.path.join(tex_dir, "ec135_rotor_rgh.png"))
    rm.save(os.path.join(tex_dir, "ec135_rotor_met.png"))
    paths["rotor"] = ("ec135_rotor.webp", "ec135_rotor_alb.png", None, "ec135_rotor_rgh.png", "ec135_rotor_met.png")

    # 4. Aviation tinted glass (128x128)
    ga = Image.new("RGB", (128, 128), (110, 148, 172))
    ga.save(os.path.join(OUT_DIR, "ec135_glas.webp"), "WEBP", quality=85, method=6)
    ga.save(os.path.join(tex_dir, "ec135_glas_alb.png"))
    paths["glas"] = ("ec135_glas.webp", "ec135_glas_alb.png", None, None, None)

    # 5. RGBA Main Rotor Motion-Blur Disc (512x512)
    M = 512
    yy_m, xx_m = np.mgrid[0:M, 0:M].astype(np.float32)
    nx_m = (xx_m - (M - 1) * 0.5) / ((M - 1) * 0.5)
    ny_m = (yy_m - (M - 1) * 0.5) / ((M - 1) * 0.5)
    rad_m = np.sqrt(nx_m * nx_m + ny_m * ny_m)
    ang_m = np.arctan2(ny_m, nx_m)
    st_m = 0.5 + 0.5 * np.cos(ang_m * 4.0)
    rgb_m = np.zeros((M, M, 3), dtype=np.float32)
    alp_m = np.zeros((M, M), dtype=np.float32)
    in_m = (rad_m >= 0.09) & (rad_m <= 0.785)
    rgb_m[in_m] = np.array([32.0, 34.0, 38.0]) + st_m[in_m, None] * 14.0
    fi_m = np.clip((rad_m - 0.09) / 0.04, 0.0, 1.0)
    alp_m[in_m] = (0.30 + 0.16 * st_m[in_m]) * fi_m[in_m]
    tip_bands = [
        (0.78, 0.85, np.array([244.0, 192.0, 18.0]), 0.64),
        (0.85, 0.90, np.array([214.0, 28.0, 30.0]), 0.70),
        (0.90, 0.95, np.array([244.0, 192.0, 18.0]), 0.66),
        (0.95, 0.995, np.array([214.0, 28.0, 30.0]), 0.62),
    ]
    for r0, r1, col, base_a in tip_bands:
        mk = (rad_m >= r0) & (rad_m <= r1)
        eo = np.clip((0.995 - rad_m) / 0.02, 0.0, 1.0) if r1 > 0.98 else np.ones_like(rad_m)
        rgb_m[mk] = col
        alp_m[mk] = (base_a + 0.10 * st_m[mk]) * eo[mk]
    rgba_m = np.concatenate([np.clip(rgb_m, 0, 255), np.clip(alp_m * 255.0, 0, 255)[..., None]], axis=-1).astype(np.uint8)
    rd_img = Image.fromarray(rgba_m, "RGBA")
    rd_img.save(os.path.join(OUT_DIR, "ec135_rotordisk.webp"), "WEBP", quality=92, method=6)
    rd_img.save(os.path.join(tex_dir, "ec135_rotordisk_alb.png"))
    paths["rotordisk"] = ("ec135_rotordisk.webp", "ec135_rotordisk_alb.png", None, None, None)

    # 6. RGBA Fenestron Tail Rotor Blur Disc (256x256)
    F = 256
    yy_f, xx_f = np.mgrid[0:F, 0:F].astype(np.float32)
    nx_f = (xx_f - (F - 1) * 0.5) / ((F - 1) * 0.5)
    ny_f = (yy_f - (F - 1) * 0.5) / ((F - 1) * 0.5)
    rad_f = np.sqrt(nx_f * nx_f + ny_f * ny_f)
    ang_f = np.arctan2(ny_f, nx_f)
    st_f = 0.5 + 0.5 * np.cos(ang_f * 8.0 + 0.35 * np.sin(ang_f * 2.0))
    rgb_f = np.zeros((F, F, 3), dtype=np.float32)
    alp_f = np.zeros((F, F), dtype=np.float32)
    in_f = (rad_f >= 0.24) & (rad_f <= 0.84)
    rgb_f[in_f] = np.array([38.0, 42.0, 48.0]) + st_f[in_f, None] * 18.0
    fi_f = np.clip((rad_f - 0.24) / 0.05, 0.0, 1.0)
    alp_f[in_f] = (0.34 + 0.16 * st_f[in_f]) * fi_f[in_f]
    in_ft = (rad_f > 0.84) & (rad_f <= 0.985)
    fo_f = np.clip((0.985 - rad_f) / 0.035, 0.0, 1.0)
    rgb_f[in_ft] = np.where((rad_f[in_ft, None] < 0.92), np.array([244.0, 192.0, 18.0]), np.array([214.0, 28.0, 30.0]))
    alp_f[in_ft] = (0.60 + 0.12 * st_f[in_ft]) * fo_f[in_ft]
    rgba_f = np.concatenate([np.clip(rgb_f, 0, 255), np.clip(alp_f * 255.0, 0, 255)[..., None]], axis=-1).astype(np.uint8)
    hd_img = Image.fromarray(rgba_f, "RGBA")
    hd_img.save(os.path.join(OUT_DIR, "ec135_heckdisk.webp"), "WEBP", quality=92, method=6)
    hd_img.save(os.path.join(tex_dir, "ec135_heckdisk_alb.png"))
    paths["heckdisk"] = ("ec135_heckdisk.webp", "ec135_heckdisk_alb.png", None, None, None)

    return paths


def tile_uv(col, row, u=0.5, v=0.5):
    return ((col + u) * 0.25, 1.0 - (row + v) * 0.25)


def make_mat(name, tex_dir, files, coat=0.0, is_glass=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    webp_name, alb_png, nrm_png, rgh_png, met_png = files
    mat["os_tex"] = webp_name

    img_a = bpy.data.images.load(os.path.join(tex_dir, alb_png), check_existing=True)
    tn_a = nt.nodes.new("ShaderNodeTexImage")
    tn_a.image = img_a
    nt.links.new(tn_a.outputs["Color"], bsdf.inputs["Base Color"])

    if nrm_png:
        img_n = bpy.data.images.load(os.path.join(tex_dir, nrm_png), check_existing=True)
        img_n.colorspace_settings.name = "Non-Color"
        tn_n = nt.nodes.new("ShaderNodeTexImage")
        tn_n.image = img_n
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = 0.85
        nt.links.new(tn_n.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    if rgh_png:
        img_r = bpy.data.images.load(os.path.join(tex_dir, rgh_png), check_existing=True)
        img_r.colorspace_settings.name = "Non-Color"
        tn_r = nt.nodes.new("ShaderNodeTexImage")
        tn_r.image = img_r
        nt.links.new(tn_r.outputs["Color"], bsdf.inputs["Roughness"])
    if met_png:
        img_m = bpy.data.images.load(os.path.join(tex_dir, met_png), check_existing=True)
        img_m.colorspace_settings.name = "Non-Color"
        tn_m = nt.nodes.new("ShaderNodeTexImage")
        tn_m.image = img_m
        nt.links.new(tn_m.outputs["Color"], bsdf.inputs["Metallic"])

    if coat > 0.0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.06
    if is_glass:
        bsdf.inputs["Alpha"].default_value = 0.36
        bsdf.inputs["Roughness"].default_value = 0.05
        bsdf.inputs["Metallic"].default_value = 0.08
        if "Transmission Weight" in bsdf.inputs:
            bsdf.inputs["Transmission Weight"].default_value = 0.72
        if "IOR" in bsdf.inputs:
            bsdf.inputs["IOR"].default_value = 1.50
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = 1.0
    return mat


def finish_obj(bm, name, mat, rolle, extra=None, smooth=True, sharp_angle_deg=None):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    if sharp_angle_deg is not None:
        m = obj.modifiers.new("EdgeSplit", "EDGE_SPLIT")
        m.use_edge_angle = True
        m.split_angle = math.radians(sharp_angle_deg)
        m.use_edge_sharp = False
    obj["os_name"] = name
    obj["os_rolle"] = rolle
    obj["os_gruppe"] = "auto"
    obj["os_tex"] = mat["os_tex"]
    if extra:
        obj["os_extra"] = json.dumps(extra)
    return obj


def _ring(z, rx, y_top, y_bot, n_seg=32, pt=2.3, pb=2.3):
    yc = 0.5 * (y_top + y_bot)
    rt = max(0.008, y_top - yc)
    rb = max(0.008, yc - y_bot)
    pts = []
    for k in range(n_seg):
        th = 2.0 * math.pi * k / n_seg
        s, c = math.sin(th), math.cos(th)
        pw = pt if c >= 0 else pb
        ry = rt if c >= 0 else rb
        pts.append((math.copysign(abs(s) ** (2.0 / pw), s) * rx, yc + math.copysign(abs(c) ** (2.0 / pw), c) * ry, z))
    return pts


def _loft(bm, uv, rings, uv_fn, cap_start=True, cap_end=True, smooth=True):
    nr, ns = len(rings), len(rings[0])
    vg = [[bm.verts.new(to_bl(p)) for p in r] for r in rings]
    for ir in range(nr - 1):
        for j in range(ns):
            jn = (j + 1) % ns
            f = bm.faces.new((vg[ir][j], vg[ir][jn], vg[ir + 1][jn], vg[ir + 1][j]))
            f.smooth = smooth
            for lp, uvc in zip(f.loops, (uv_fn(ir, j, nr, ns), uv_fn(ir, j + 1, nr, ns), uv_fn(ir + 1, j + 1, nr, ns), uv_fn(ir + 1, j, nr, ns))):
                lp[uv].uv = uvc
    if cap_start:
        c = sum((Vector(p) for p in rings[0]), Vector((0, 0, 0))) / ns
        vc = bm.verts.new(to_bl(c))
        for j in range(ns):
            jn = (j + 1) % ns
            f = bm.faces.new((vc, vg[0][jn], vg[0][j]))
            f.smooth = False
            for lp in f.loops:
                lp[uv].uv = uv_fn(0, j, nr, ns)
    if cap_end:
        c = sum((Vector(p) for p in rings[-1]), Vector((0, 0, 0))) / ns
        vc = bm.verts.new(to_bl(c))
        for j in range(ns):
            jn = (j + 1) % ns
            f = bm.faces.new((vc, vg[-1][j], vg[-1][jn]))
            f.smooth = False
            for lp in f.loops:
                lp[uv].uv = uv_fn(nr - 1, j, nr, ns)


def _tube(bm, uv, pts, radii, n_seg, uv_fn, cap_start=True, cap_end=True):
    rings = []
    np_ = len(pts)
    for i, p in enumerate(pts):
        P = Vector(p)
        T = (Vector(pts[min(i + 1, np_ - 1)]) - Vector(pts[max(i - 1, 0)])).normalized()
        up = Vector((0, 1, 0)) if abs(T.y) < 0.9 else Vector((1, 0, 0))
        U = T.cross(up).normalized()
        V = T.cross(U).normalized()
        r = radii[i] if isinstance(radii, (list, tuple)) else radii
        rings.append([(P + (U * math.cos(2 * math.pi * k / n_seg) + V * math.sin(2 * math.pi * k / n_seg)) * r)[:] for k in range(n_seg)])
    _loft(bm, uv, rings, uv_fn, cap_start=cap_start, cap_end=cap_end)


def _box_uv(bm, uv, p0, p1, uv_rect, smooth=False):
    x0, y0, z0 = p0
    x1, y1, z1 = p1
    vs = [bm.verts.new(to_bl(c)) for c in (
        (x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
        (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1),
    )]
    u0, v0, u1, v1 = uv_rect
    for idx in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (1, 2, 6, 5), (0, 4, 7, 3)):
        f = bm.faces.new([vs[i] for i in idx])
        f.smooth = smooth
        for lp, uvc in zip(f.loops, ((u0, v0), (u1, v0), (u1, v1), (u0, v1))):
            lp[uv].uv = uvc


def _sphere_uv(bm, uv, center, radius, u_segs=20, v_segs=14, uv_rect=(0, 0, 1, 1)):
    cx, cy, cz = center
    u0, v0, u1, v1 = uv_rect
    rings = []
    for iv in range(1, v_segs):
        phi = math.pi * iv / v_segs
        rr = math.sin(phi) * radius
        yy = cy + math.cos(phi) * radius
        rings.append([(cx + math.cos(2 * math.pi * k / u_segs) * rr, yy, cz + math.sin(2 * math.pi * k / u_segs) * rr) for k in range(u_segs)])
    _loft(bm, uv, rings, lambda ir, j, nr, ns: (u0 + (u1 - u0) * (j / ns), v0 + (v1 - v0) * (ir / max(1, nr - 1))), cap_start=True, cap_end=True)


def _fin_airfoil(y, z_le, z_te, thickness=0.052):
    chord = z_le - z_te
    n = 8
    cs = [0.5 * (1.0 - math.cos(math.pi * i / n)) for i in range(n + 1)]
    pts = []
    for c in cs:
        hx = 5.0 * thickness * (0.2969 * math.sqrt(max(c, 0.0)) - 0.1260 * c - 0.3516 * c**2 + 0.2843 * c**3 - 0.1015 * c**4)
        pts.append((hx * chord / 0.10 * 0.10, y, z_le - c * chord))
    for c in reversed(cs[1:-1]):
        hx = 5.0 * thickness * (0.2969 * math.sqrt(max(c, 0.0)) - 0.1260 * c - 0.3516 * c**2 + 0.2843 * c**3 - 0.1015 * c**4)
        pts.append((-hx * chord / 0.10 * 0.10, y, z_le - c * chord))
    return pts


def build_ec135(mats):
    objs = []
    Z_MIN, Z_MAX = -2.58, 1.48

    def fus_uv(z_val, j, ns):
        return (max(0.0, min(1.0, (z_val - Z_MIN) / (Z_MAX - Z_MIN))), 1.0 - (j / float(ns)))

    # 1. Main Fuselage + Tailboom + Hollow 32-seg Fenestron Duct Shroud + Horizontal Stabilizer + Endplates
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    # Cabin stations (rear clamshell -> main cabin -> nose radome)
    # Recessed cabin nose silhouette leaves forward glass wrap clean behind A-pillars
    cab_st = [
        (-1.88, 0.088, 0.78, 0.62, 2.0, 2.0),
        (-1.38, 0.118, 0.81, 0.60, 2.0, 2.0),
        (-0.96, 0.175, 0.86, 0.56, 2.2, 2.2),
        (-0.66, 0.305, 0.94, 0.36, 2.5, 2.4),
        (-0.34, 0.390, 0.98, 0.28, 2.8, 2.6),
        (0.08,  0.415, 0.99, 0.27, 2.9, 2.6),
        (0.52,  0.405, 0.95, 0.28, 2.7, 2.6),
        (0.82,  0.375, 0.65, 0.29, 2.4, 2.5),  # drops sharply at windscreen sill!
        (1.16,  0.310, 0.56, 0.31, 2.2, 2.3),
        (1.38,  0.195, 0.49, 0.34, 2.0, 2.1),
        (1.48,  0.075, 0.44, 0.38, 2.0, 2.0),
    ]
    cab_rings = [_ring(z, rx, yt, yb, 32, pt, pb) for (z, rx, yt, yb, pt, pb) in cab_st]
    _loft(bm, uv, cab_rings, lambda ir, j, nr, ns: fus_uv(cab_st[ir][0], j, ns), cap_start=True, cap_end=True)

    # Roof brow extending smoothly over cockpit glass up to windscreen top edge
    roof_st = [
        (0.32, 0.365, 0.99, 0.91, 2.5, 2.2),
        (0.60, 0.340, 0.95, 0.87, 2.4, 2.2),
        (0.82, 0.295, 0.89, 0.83, 2.3, 2.1),
    ]
    _loft(bm, uv, [_ring(z, rx, yt, yb, 20, pt, pb) for (z, rx, yt, yb, pt, pb) in roof_st],
          lambda ir, j, nr, ns: (0.76 + 0.04 * (ir / max(1, nr - 1)), 0.96), cap_start=True, cap_end=True)

    # TRUE Hollow 32-Segment Beveled Fenestron Duct Shroud centered at HECK_NABE = (0, 0.72, -2.12)
    hx, hy, hz = HECK_NABE
    ri, ro, hw = FENESTRON_INNER_R, FENESTRON_OUTER_R, FENESTRON_HALF_W
    # Cross-section profile of duct wall in (local_x, radius) closed loop (beveled intake lips!)
    duct_prof = [
        (-hw, ri + 0.015), (-hw + 0.018, ri), (hw - 0.018, ri), (hw, ri + 0.015),
        (hw, ro - 0.025), (hw - 0.018, ro), (-hw + 0.018, ro), (-hw, ro - 0.025),
    ]
    n_d = 32
    d_vs = []
    for k in range(n_d):
        a = 2.0 * math.pi * k / n_d
        ca, sa = math.cos(a), math.sin(a)
        d_vs.append([bm.verts.new(to_bl((hx + px, hy + pr * sa, hz + pr * ca))) for (px, pr) in duct_prof])
    np_d = len(duct_prof)
    for k in range(n_d):
        kn = (k + 1) % n_d
        for j in range(np_d):
            jn = (j + 1) % np_d
            f = bm.faces.new((d_vs[k][j], d_vs[kn][j], d_vs[kn][jn], d_vs[k][jn]))
            f.smooth = True
            for lp in f.loops:
                # Map top/rear of shroud red/yellow smoothly via fuselage UV
                lp[uv].uv = fus_uv(hz + math.cos(2 * math.pi * k / n_d) * ro, 8, 32)

    # Upper vertical swept tail fin rising cleanly above the Fenestron ring
    uv_fin_y = [1.04, 1.24, 1.44, 1.54, 1.58]
    fin_specs = [
        (1.04, -1.96, -2.42, 0.090),
        (1.24, -2.08, -2.48, 0.072),
        (1.44, -2.22, -2.54, 0.056),
        (1.54, -2.30, -2.56, 0.044),
        (1.58, -2.38, -2.54, 0.024),
    ]
    _loft(bm, uv, [_fin_airfoil(y, zle, zte, th) for (y, zle, zte, th) in fin_specs],
          lambda ir, j, nr, ns: fus_uv(fin_specs[ir][2] * 0.5 + fin_specs[ir][1] * 0.5, j, ns), cap_start=True, cap_end=True)

    # Lower swept ventral fin beneath Fenestron ring
    vent_specs = [
        (0.24, -2.04, -2.22, 0.036),
        (0.32, -1.96, -2.30, 0.058),
        (0.40, -1.90, -2.34, 0.075),
    ]
    _loft(bm, uv, [_fin_airfoil(y, zle, zte, th) for (y, zle, zte, th) in vent_specs],
          lambda ir, j, nr, ns: fus_uv(-2.15, j, ns), cap_start=True, cap_end=True)

    # Horizontal stabilizer + twin angled vertical endplates (signature EC135/H135 look!)
    for sx in (1.0, -1.0):
        h_rings = []
        for x_s, ch, th in ((0.08, 0.24, 0.036), (0.38, 0.22, 0.032), (0.58, 0.19, 0.026)):
            sl = []
            for k in range(12):
                a = 2.0 * math.pi * k / 12
                sl.append((sx * x_s, 0.67 + math.sin(a) * th, -1.62 + math.cos(a) * ch * 0.5))
            h_rings.append(sl if sx > 0 else sl[::-1])
        _loft(bm, uv, h_rings, lambda ir, j, nr, ns: fus_uv(-1.62, j, ns), cap_start=True, cap_end=True)
        # Sleek swept endplate winglet
        ep_rings = [
            _fin_airfoil(0.58, -1.52, -1.73, 0.022),
            _fin_airfoil(0.67, -1.50, -1.74, 0.028),
            _fin_airfoil(0.81, -1.58, -1.76, 0.018),
        ]
        ep_rings = [[(p[0] + sx * 0.58, p[1], p[2]) for p in r] for r in ep_rings]
        _loft(bm, uv, ep_rings, lambda ir, j, nr, ns: (0.08, 0.95), cap_start=True, cap_end=True)

    objs.append(finish_obj(bm, "Rumpf", mats["rumpf"], "karosserie", smooth=True, sharp_angle_deg=52))

    # 2. Twin-Turbine Upper Cowling Deck (Triebwerkdeck) - clean yellow rescue paint (no duplicated cabin text!)
    bm_t = bmesh.new()
    uv_t = bm_t.loops.layers.uv.new("UVMap")
    deck_st = [
        (-0.84, 0.145, 1.07, 0.82, 2.2, 2.0),
        (-0.56, 0.275, 1.18, 0.88, 2.6, 2.2),
        (-0.18, 0.305, 1.20, 0.90, 2.7, 2.2),
        (0.18,  0.295, 1.17, 0.91, 2.6, 2.2),
        (0.42,  0.220, 1.08, 0.92, 2.3, 2.2),
    ]
    # Sample clean upper-yellow band (u: 0.33..0.44, v_bl: 0.90..0.98 -> pure yellow w/ subtle panel sheen!)
    _loft(bm_t, uv_t, [_ring(z, rx, yt, yb, 28, pt, pb) for (z, rx, yt, yb, pt, pb) in deck_st],
          lambda ir, j, nr, ns: (0.33 + 0.10 * (ir / max(1, nr - 1)), 0.91 + 0.06 * (math.sin(2 * math.pi * j / ns) * 0.5 + 0.5)), cap_start=True, cap_end=True)
    # Sculpted rounded twin-turbine air intake scoops blended into upper cowling shoulders
    for sx in (1.0, -1.0):
        in_st = [
            (-0.10, 0.068, 1.14, 1.01, 2.4, 2.4),
            (0.12,  0.078, 1.15, 1.01, 2.4, 2.4),
            (0.32,  0.070, 1.13, 1.02, 2.4, 2.4),
        ]
        in_rings = [[(sx * (0.21 + p[0]), p[1], p[2]) for p in _ring(z, rx, yt, yb, 16, pt, pb)] for (z, rx, yt, yb, pt, pb) in in_st]
        if sx < 0:
            in_rings = [r[::-1] for r in in_rings]
        _loft(bm_t, uv_t, in_rings, lambda ir, j, nr, ns: (0.36, 0.93), cap_start=True, cap_end=True)
    objs.append(finish_obj(bm_t, "Triebwerkdeck", mats["rumpf"], "karosserie", smooth=True, sharp_angle_deg=48))

    # 3. Detailed Cockpit Interior (visible behind wrap-around tinted glass!)
    bm_ci = bmesh.new()
    uv_ci = bm_ci.loops.layers.uv.new("UVMap")
    seat_uv = (*tile_uv(0, 2, 0.1, 0.1), *tile_uv(0, 2, 0.9, 0.9))
    mfd_uv = (*tile_uv(1, 2, 0.05, 0.05), *tile_uv(1, 2, 0.95, 0.95))
    dark_uv = (*tile_uv(2, 2, 0.1, 0.1), *tile_uv(2, 2, 0.9, 0.9))
    # Cabin floor & center pedestal console
    _box_uv(bm_ci, uv_ci, (-0.34, 0.32, -0.35), (0.34, 0.36, 0.96), dark_uv)
    _box_uv(bm_ci, uv_ci, (-0.08, 0.36, 0.38), (0.08, 0.56, 0.92), dark_uv)
    # Instrument glare shield + dual MFD screens
    _box_uv(bm_ci, uv_ci, (-0.28, 0.56, 0.72), (0.28, 0.67, 0.96), dark_uv)
    _box_uv(bm_ci, uv_ci, (-0.25, 0.52, 0.69), (0.25, 0.64, 0.73), mfd_uv)
    # Twin pilot seats + headrests (cyclic sticks separated into Cockpit_Knueppel)
    for sx in (1.0, -1.0):
        _box_uv(bm_ci, uv_ci, (sx * 0.09, 0.36, 0.18), (sx * 0.27, 0.43, 0.42), seat_uv)
        _box_uv(bm_ci, uv_ci, (sx * 0.09, 0.42, 0.15), (sx * 0.27, 0.72, 0.22), seat_uv)
        _box_uv(bm_ci, uv_ci, (sx * 0.13, 0.72, 0.14), (sx * 0.23, 0.82, 0.21), seat_uv)
    # Rear cabin bulkhead
    _box_uv(bm_ci, uv_ci, (-0.34, 0.36, -0.35), (0.34, 0.90, -0.28), dark_uv)
    objs.append(finish_obj(bm_ci, "Cockpit_Innen", mats["detail"], "anbau", smooth=False))

    # 3b. Articulated dual pilot cyclic sticks
    bm_ck = bmesh.new()
    uv_ck = bm_ck.loops.layers.uv.new("UVMap")
    for sx in (1.0, -1.0):
        _tube(bm_ck, uv_ck, [(sx * 0.18, 0.36, 0.54), (sx * 0.18, 0.56, 0.48)], 0.014, 10, lambda ir, j, nr, ns: tile_uv(3, 0, 0.5, 0.5))
        _box_uv(bm_ck, uv_ck, (sx * 0.18 - 0.018, 0.545, 0.46), (sx * 0.18 + 0.018, 0.59, 0.50), (*tile_uv(3, 3, 0.1, 0.1), *tile_uv(3, 3, 0.9, 0.9)))
    objs.append(finish_obj(bm_ck, "Cockpit_Knueppel", mats["detail"], "anbau", extra={"knueppel": True, "pivot": [0.0, 0.36, 0.54]}, smooth=True))

    # 4. Wrap-around Aviation Glass Canopy (rolle='glas', open-arch shell with no interior bulkhead wall!)
    bm_g = bmesh.new()
    uv_g = bm_g.loops.layers.uv.new("UVMap")
    # Smooth curved forward greenhouse connecting cabin sides seamlessly to roof brow
    gl_st = [
        (0.46, 0.405, 0.94, 0.56, 2.6, 2.2),
        (0.76, 0.376, 0.88, 0.56, 2.4, 2.2),
        (1.00, 0.335, 0.77, 0.54, 2.2, 2.1),
        (1.22, 0.245, 0.57, 0.49, 2.0, 2.0),
    ]
    g_grid = []
    n_arc_g = 28
    for z, rx, yt, yb, pt, pb in gl_st:
        row = []
        for k in range(n_arc_g + 1):
            th = math.pi * k / float(n_arc_g)  # upper dome sweeping left->top->right
            s, c = math.cos(th), math.sin(th)
            row.append(bm_g.verts.new(to_bl((s * rx, yb + c * (yt - yb), z))))
        g_grid.append(row)
    nr_g = len(g_grid)
    for ir in range(nr_g - 1):
        for j in range(n_arc_g):
            f = bm_g.faces.new((g_grid[ir][j], g_grid[ir][j + 1], g_grid[ir + 1][j + 1], g_grid[ir + 1][j]))
            f.smooth = True
            for lp, uvc in zip(f.loops, (
                (j / float(n_arc_g), ir / float(max(1, nr_g - 1))),
                ((j + 1) / float(n_arc_g), ir / float(max(1, nr_g - 1))),
                ((j + 1) / float(n_arc_g), (ir + 1) / float(max(1, nr_g - 1))),
                (j / float(n_arc_g), (ir + 1) / float(max(1, nr_g - 1))),
            )):
                lp[uv_g].uv = uvc
    objs.append(finish_obj(bm_g, "Verglasung", mats["glas"], "glas", smooth=True))

    # 5. Mechanical & Rescue Anbauteile (exhausts, intakes, mullions, FLIR turret, wire cutters, hoist, antennas, stators, beacons)
    bm_a = bmesh.new()
    uv_a = bm_a.loops.layers.uv.new("UVMap")
    # Twin titanium turbine exhaust nozzles + dark inner cores
    for sx in (1.0, -1.0):
        _tube(bm_a, uv_a, [(sx * 0.14, 1.02, -0.58), (sx * 0.19, 1.05, -0.84), (sx * 0.21, 1.07, -0.96)], [0.072, 0.068, 0.060], 20,
              lambda ir, j, nr, ns: tile_uv(0, 0, j / ns, ir / max(1, nr - 1)), cap_start=True, cap_end=True)
        _tube(bm_a, uv_a, [(sx * 0.20, 1.06, -0.90), (sx * 0.212, 1.072, -0.968)], 0.044, 16, lambda ir, j, nr, ns: tile_uv(1, 0, 0.5, 0.5))
        # Dark recessed intake mesh discs inside sculpted cowling intake lips
        _tube(bm_a, uv_a, [(sx * 0.21, 1.075, 0.30), (sx * 0.21, 1.075, 0.33)], 0.056, 18, lambda ir, j, nr, ns: tile_uv(1, 0, 0.5, 0.5))
        # Sliding door upper & lower rail tracks (clear of centered "RESCUE H-135" decal!)
        _tube(bm_a, uv_a, [(sx * 0.415, 0.34, -0.52), (sx * 0.415, 0.34, 0.28)], 0.011, 8, lambda ir, j, nr, ns: tile_uv(3, 0, 0.5, 0.5))
        _tube(bm_a, uv_a, [(sx * 0.415, 0.85, -0.52), (sx * 0.415, 0.85, 0.28)], 0.010, 8, lambda ir, j, nr, ns: tile_uv(3, 0, 0.5, 0.5))

    # 5a. Exterior windscreen mullions + upper wire-strike cutter separated into Scheibenrahmen (>=24 segs, hidden in cockpit view)
    bm_sr = bmesh.new()
    uv_sr = bm_sr.loops.layers.uv.new("UVMap")
    _tube(bm_sr, uv_sr, [(0.0, 0.56, 1.22), (0.0, 0.76, 1.01), (0.0, 0.88, 0.81)], 0.016, 24, lambda ir, j, nr, ns: tile_uv(3, 0, 0.5, 0.5))
    for sx in (1.0, -1.0):
        _tube(bm_sr, uv_sr, [(sx * 0.36, 0.57, 0.82), (sx * 0.33, 0.84, 0.74), (sx * 0.28, 0.92, 0.56)], 0.018, 24, lambda ir, j, nr, ns: tile_uv(3, 0, 0.5, 0.5))
        _tube(bm_sr, uv_sr, [(sx * 0.39, 0.56, 0.54), (sx * 0.365, 0.93, 0.48)], 0.020, 24, lambda ir, j, nr, ns: tile_uv(3, 0, 0.5, 0.5))
    # Upper wire-strike cutter blade (shark-fin triangle)
    for y_base, z_f, h_c, d_c in ((0.90, 0.68, 0.16, 0.12),):
        v0 = bm_sr.verts.new(to_bl((-0.008, y_base, z_f + d_c)))
        v1 = bm_sr.verts.new(to_bl((0.008, y_base, z_f + d_c)))
        v2 = bm_sr.verts.new(to_bl((0.008, y_base, z_f)))
        v3 = bm_sr.verts.new(to_bl((-0.008, y_base, z_f)))
        vt0 = bm_sr.verts.new(to_bl((-0.006, y_base + h_c, z_f - d_c * 0.55)))
        vt1 = bm_sr.verts.new(to_bl((0.006, y_base + h_c, z_f - d_c * 0.55)))
        for face in ((v0, v1, vt1, vt0), (v1, v2, vt1), (v2, v3, vt0, vt1), (v3, v0, vt0), (v0, v3, v2, v1)):
            f = bm_sr.faces.new(face)
            for lp in f.loops:
                lp[uv_sr].uv = tile_uv(2, 0, 0.5, 0.5)
    objs.append(finish_obj(bm_sr, "Scheibenrahmen", mats["detail"], "anbau", smooth=True, sharp_angle_deg=45))

    # Chin EO/FLIR gimbal yoke on fuselage (turret ball & lenses separated into FLIR_Turm)
    for sx in (1.0, -1.0):
        _tube(bm_a, uv_a, [(sx * 0.095, 0.33, 1.05), (sx * 0.125, 0.22, 1.08)], 0.016, 10, lambda ir, j, nr, ns: tile_uv(2, 0, 0.5, 0.5))

    # Lower belly wire-strike cutter blade (stays in Anbauteile)
    for y_base, z_f, h_c, d_c in ((0.31, 0.90, -0.13, 0.10),):
        v0 = bm_a.verts.new(to_bl((-0.008, y_base, z_f + d_c)))
        v1 = bm_a.verts.new(to_bl((0.008, y_base, z_f + d_c)))
        v2 = bm_a.verts.new(to_bl((0.008, y_base, z_f)))
        v3 = bm_a.verts.new(to_bl((-0.008, y_base, z_f)))
        vt0 = bm_a.verts.new(to_bl((-0.006, y_base + h_c, z_f - d_c * 0.55)))
        vt1 = bm_a.verts.new(to_bl((0.006, y_base + h_c, z_f - d_c * 0.55)))
        for face in ((v0, v1, vt1, vt0), (v1, v2, vt1), (v2, v3, vt0, vt1), (v3, v0, vt0), (v0, v3, v2, v1)):
            f = bm_a.faces.new(face)
            for lp in f.loops:
                lp[uv_a].uv = tile_uv(2, 0, 0.5, 0.5)

    # Twin forward Pitot tubes
    for sx in (1.0, -1.0):
        _tube(bm_a, uv_a, [(sx * 0.16, 0.46, 1.38), (sx * 0.16, 0.46, 1.56)], 0.008, 8, lambda ir, j, nr, ns: tile_uv(3, 1, 0.5, 0.5))

    # Rescue hoist winch pod mounted high near upper door frame on left flank (+X) with pylon arm
    _tube(bm_a, uv_a, [(0.38, 0.91, -0.05), (0.52, 0.93, -0.05)], 0.022, 10, lambda ir, j, nr, ns: tile_uv(2, 0, 0.5, 0.5))
    _tube(bm_a, uv_a, [(0.52, 0.93, -0.15), (0.52, 0.93, 0.05)], 0.044, 18, lambda ir, j, nr, ns: tile_uv(2, 1, j / ns, ir))

    # Anti-collision red beacons (tail fin top & belly) + green/red endplate strobes
    _sphere_uv(bm_a, uv_a, (0.0, 1.60, -2.44), 0.036, 12, 8, (*tile_uv(1, 1, 0.2, 0.2), *tile_uv(1, 1, 0.8, 0.8)))
    _sphere_uv(bm_a, uv_a, (0.0, 0.24, -0.58), 0.028, 12, 8, (*tile_uv(1, 1, 0.2, 0.2), *tile_uv(1, 1, 0.8, 0.8)))
    _sphere_uv(bm_a, uv_a, (0.60, 0.70, -1.62), 0.026, 10, 8, (*tile_uv(1, 1, 0.2, 0.2), *tile_uv(1, 1, 0.8, 0.8)))
    _sphere_uv(bm_a, uv_a, (-0.60, 0.70, -1.62), 0.026, 10, 8, (*tile_uv(0, 3, 0.2, 0.2), *tile_uv(0, 3, 0.8, 0.8)))

    # Dorsal & ventral antennas + tail bumper skid
    _tube(bm_a, uv_a, [(0.0, 0.78, -1.35), (0.0, 1.02, -1.42)], 0.009, 8, lambda ir, j, nr, ns: tile_uv(3, 0, 0.5, 0.5))
    _tube(bm_a, uv_a, [(0.0, 0.59, -1.20), (0.0, 0.42, -1.32)], 0.009, 8, lambda ir, j, nr, ns: tile_uv(3, 0, 0.5, 0.5))
    _tube(bm_a, uv_a, [(0.0, 0.30, -2.02), (0.0, 0.20, -2.26), (0.0, 0.28, -2.38)], 0.012, 10, lambda ir, j, nr, ns: tile_uv(2, 0, 0.5, 0.5))

    # 7 Fenestron acoustic stator vanes inside rear of circular duct (behind rotating fan at x=-0.038)
    for iv in range(7):
        ang = 2.0 * math.pi * iv / 7.0
        _tube(bm_a, uv_a,
              [(hx - 0.045, hy, hz), (hx - 0.045, hy + math.sin(ang) * (ri + 0.01), hz + math.cos(ang) * (ri + 0.01))],
              0.011, 8, lambda ir, j, nr, ns: tile_uv(2, 0, 0.5, 0.5))

    objs.append(finish_obj(bm_a, "Anbauteile", mats["detail"], "anbau", smooth=True, sharp_angle_deg=45))

    # 5b. Articulated Chin EO/FLIR Gimbal Turret (dual recessed optical apertures)
    bm_fl = bmesh.new()
    uv_fl = bm_fl.loops.layers.uv.new("UVMap")
    _sphere_uv(bm_fl, uv_fl, (0.0, 0.22, 1.08), 0.11, 24, 14, (*tile_uv(2, 0, 0.1, 0.1), *tile_uv(2, 0, 0.9, 0.9)))
    _tube(bm_fl, uv_fl, [(0.025, 0.21, 1.15), (0.025, 0.21, 1.215)], 0.044, 18, lambda ir, j, nr, ns: tile_uv(3, 2, 0.5, 0.5))
    _tube(bm_fl, uv_fl, [(-0.045, 0.23, 1.155), (-0.045, 0.23, 1.205)], 0.024, 14, lambda ir, j, nr, ns: tile_uv(3, 1, 0.5, 0.5))
    objs.append(finish_obj(bm_fl, "FLIR_Turm", mats["detail"], "anbau", extra={"flirTurm": True, "pivot": [0.0, 0.22, 1.08]}, smooth=True, sharp_angle_deg=45))

    # 5c. Pendulum Rescue Winch Cable, Bumper Ball & Curved Hook (lowest y >= 0.62, clear of ground!)
    bm_wh = bmesh.new()
    uv_wh = bm_wh.loops.layers.uv.new("UVMap")
    _tube(bm_wh, uv_wh, [(0.52, 0.91, -0.05), (0.52, 0.72, -0.05)], 0.008, 10, lambda ir, j, nr, ns: tile_uv(2, 1, 0.5, 0.5))
    _sphere_uv(bm_wh, uv_wh, (0.52, 0.70, -0.05), 0.026, 14, 10, (*tile_uv(1, 1, 0.2, 0.2), *tile_uv(1, 1, 0.8, 0.8)))
    hook_pts = [
        (0.52, 0.68, -0.05),
        (0.52, 0.65, -0.03),
        (0.52, 0.62, -0.045),
        (0.52, 0.635, -0.072),
    ]
    _tube(bm_wh, uv_wh, hook_pts, [0.011, 0.011, 0.010, 0.007], 10, lambda ir, j, nr, ns: tile_uv(3, 1, 0.5, 0.5))
    objs.append(finish_obj(bm_wh, "Rettungswinde_Haken", mats["detail"], "anbau", extra={"windeHaken": True, "pivot": [0.52, 0.91, -0.05]}, smooth=True))

    # 6. Tubular Landing Skids (24-segment curved skids flush at y=0.00, cross tubes, boarding steps)
    bm_k = bmesh.new()
    uv_k = bm_k.loops.layers.uv.new("UVMap")
    for sx in (1.0, -1.0):
        # Main skid tube: bottom tangent sits exactly at y = 0.00 (center y = SKID_R)
        skid_pts = [
            (sx * SKID_X, SKID_R, -0.78),
            (sx * SKID_X, SKID_R, 0.05),
            (sx * SKID_X, SKID_R, 0.72),
            (sx * SKID_X, SKID_R + 0.04, 0.90),
            (sx * SKID_X, SKID_R + 0.14, 1.02),
            (sx * SKID_X, SKID_R + 0.24, 1.09),
        ]
        _tube(bm_k, uv_k, skid_pts, SKID_R, 24, lambda ir, j, nr, ns: tile_uv(2, 0, j / ns, ir / max(1, nr - 1)))
        # Rounded black bullet endcaps on upturned front & rear skid tips
        _sphere_uv(bm_k, uv_k, (sx * SKID_X, SKID_R + 0.24, 1.09), SKID_R * 1.02, 14, 10, (*tile_uv(3, 3, 0.2, 0.2), *tile_uv(3, 3, 0.8, 0.8)))
        _sphere_uv(bm_k, uv_k, (sx * SKID_X, SKID_R, -0.78), SKID_R * 1.02, 14, 10, (*tile_uv(3, 3, 0.2, 0.2), *tile_uv(3, 3, 0.8, 0.8)))
        # Side boarding step plate with support brackets
        _box_uv(bm_k, uv_k, (sx * (SKID_X - 0.06), 0.14, -0.18), (sx * (SKID_X + 0.08), 0.165, 0.44), (*tile_uv(2, 2, 0.1, 0.1), *tile_uv(2, 2, 0.9, 0.9)))
        for zb in (-0.12, 0.38):
            _tube(bm_k, uv_k, [(sx * SKID_X, SKID_R + 0.02, zb), (sx * (SKID_X + 0.02), 0.15, zb)], 0.012, 10, lambda ir, j, nr, ns: tile_uv(2, 0, 0.5, 0.5))
    # Front & rear arched cross-tubes joining skids to fuselage belly
    for zc in (0.42, -0.34):
        arch = [
            (-SKID_X, SKID_R + 0.01, zc),
            (-SKID_X * 0.85, 0.24, zc),
            (-SKID_X * 0.58, 0.31, zc),
            (0.0, 0.33, zc),
            (SKID_X * 0.58, 0.31, zc),
            (SKID_X * 0.85, 0.24, zc),
            (SKID_X, SKID_R + 0.01, zc),
        ]
        _tube(bm_k, uv_k, arch, 0.024, 20, lambda ir, j, nr, ns: tile_uv(2, 0, j / ns, ir / max(1, nr - 1)))
        # Beveled belly clamping collars
        for sx in (1.0, -1.0):
            _tube(bm_k, uv_k, [(sx * SKID_X, SKID_R + 0.01, zc - 0.045), (sx * SKID_X, SKID_R + 0.01, zc + 0.045)], 0.036, 16, lambda ir, j, nr, ns: tile_uv(2, 1, 0.5, 0.5))
    objs.append(finish_obj(bm_k, "Kufen", mats["detail"], "anbau", extra={"kufen": True}, smooth=True, sharp_angle_deg=45))

    # 7. Bearingless 4-Blade Main Rotor Assembly (hauptrotor=True, blatt=True, pivots around ROTOR_NABE around Y)
    bm_hr = bmesh.new()
    uv_hr = bm_hr.loops.layers.uv.new("UVMap")
    rx, ry, rz = ROTOR_NABE
    # Rotor mast (non-rotating swashplate collar is separated into Taumelscheibe!)
    _tube(bm_hr, uv_hr, [(rx, ry - 0.22, rz), (rx, ry + 0.02, rz)], 0.048, 24, lambda ir, j, nr, ns: (0.06, 0.5))
    # Sculpted aerodynamic hub dome cap
    hub_st = [
        (ry - 0.01, 0.11),
        (ry + 0.04, 0.14),
        (ry + 0.09, 0.10),
        (ry + 0.12, 0.03),
    ]
    hub_rings = [[(rx + math.cos(2 * math.pi * k / 24) * r, yy, rz + math.sin(2 * math.pi * k / 24) * r) for k in range(24)] for (yy, r) in hub_st]
    _loft(bm_hr, uv_hr, hub_rings, lambda ir, j, nr, ns: (0.06, 0.5), cap_start=True, cap_end=True)

    # 4 Cambered airfoil blades + root grip cuffs + pitch rods
    b_rs = [(0.13, 0.068, 0.026), (0.28, 0.082, 0.020), (0.62, 0.092, 0.016), (1.18, 0.092, 0.014), (1.56, 0.088, 0.012), (ROTOR_R, 0.072, 0.009)]
    pitch_rad = math.radians(5.5)
    cp, sp = math.cos(pitch_rad), math.sin(pitch_rad)
    for ib in range(4):
        ang = ib * (math.pi * 0.5) + math.radians(24.0)
        ca, sa = math.cos(ang), math.sin(ang)
        _tube(bm_hr, uv_hr, [
            (rx + ca * 0.085 - sa * 0.03, ry - 0.11, rz + sa * 0.085 + ca * 0.03),
            (rx + ca * 0.15 - sa * 0.03, ry + 0.01, rz + sa * 0.15 + ca * 0.03),
        ], 0.010, 8, lambda ir, j, nr, ns: (0.06, 0.5))
        rings_b = []
        for rad, ch, th in b_rs:
            sl = []
            for k in range(12):
                t = 2.0 * math.pi * k / 12
                lx = (0.5 * math.cos(t)) * ch
                ly = (0.5 * math.sin(t)) * th
                rz_loc = lx * cp - ly * sp
                ry_loc = lx * sp + ly * cp
                sl.append((rx + ca * rad - sa * rz_loc, ry + 0.03 + ry_loc, rz + sa * rad + ca * rz_loc))
            rings_b.append(sl)
        _loft(bm_hr, uv_hr, rings_b, lambda ir, j, nr, ns: (b_rs[ir][0] / ROTOR_R, 1.0 - (j / ns)), cap_start=True, cap_end=True)

    objs.append(finish_obj(bm_hr, "Hauptrotor", mats["rotor"], "anbau", extra={"hauptrotor": True, "blatt": True}, smooth=True, sharp_angle_deg=45))

    # 7b. Articulated Swashplate Collar & Scissor Links (Taumelscheibe)
    bm_tm = bmesh.new()
    uv_tm = bm_tm.loops.layers.uv.new("UVMap")
    _tube(bm_tm, uv_tm, [(rx, ry - 0.145, rz), (rx, ry - 0.095, rz)], 0.098, 24, lambda ir, j, nr, ns: tile_uv(2, 1, j / ns, ir))
    for sx in (1.0, -1.0):
        _tube(bm_tm, uv_tm, [(rx + sx * 0.088, ry - 0.125, rz + 0.02), (rx + sx * 0.115, ry - 0.18, rz + 0.02)], 0.012, 8, lambda ir, j, nr, ns: tile_uv(2, 0, 0.5, 0.5))
    objs.append(finish_obj(bm_tm, "Taumelscheibe", mats["detail"], "anbau", extra={"taumel": True, "pivot": [round(rx, 4), round(ry - 0.12, 4), round(rz, 4)]}, smooth=True))

    # 7c. Main Rotor Motion-Blur Disc (36-segment annular ring with subtle upward coning; hidden in Cycles studio renders)
    bm_rd = bmesh.new()
    uv_rd = bm_rd.loops.layers.uv.new("UVMap")
    n_rd = 36
    r_in_rd = 0.14
    y_rd_in = ry + 0.03
    y_rd_out = ry + 0.055
    vr_in = []
    vr_out = []
    for k in range(n_rd):
        a = 2.0 * math.pi * k / n_rd
        ca, sa = math.cos(a), math.sin(a)
        vr_in.append(bm_rd.verts.new(to_bl((rx + ca * r_in_rd, y_rd_in, rz + sa * r_in_rd))))
        vr_out.append(bm_rd.verts.new(to_bl((rx + ca * ROTOR_R, y_rd_out, rz + sa * ROTOR_R))))
    for k in range(n_rd):
        kn = (k + 1) % n_rd
        f = bm_rd.faces.new((vr_in[k], vr_out[k], vr_out[kn], vr_in[kn]))
        f.smooth = False
        a0 = 2.0 * math.pi * k / n_rd
        a1 = 2.0 * math.pi * kn / n_rd
        for lp, uvc in zip(f.loops, (
            (0.5 + 0.5 * (r_in_rd / ROTOR_R) * math.cos(a0), 0.5 + 0.5 * (r_in_rd / ROTOR_R) * math.sin(a0)),
            (0.5 + 0.5 * math.cos(a0), 0.5 + 0.5 * math.sin(a0)),
            (0.5 + 0.5 * math.cos(a1), 0.5 + 0.5 * math.sin(a1)),
            (0.5 + 0.5 * (r_in_rd / ROTOR_R) * math.cos(a1), 0.5 + 0.5 * (r_in_rd / ROTOR_R) * math.sin(a1)),
        )):
            lp[uv_rd].uv = uvc
    objs.append(finish_obj(bm_rd, "Hauptrotor Scheibe", mats["rotordisk"], "rotordisk", extra={"rotorDisk": True}, smooth=False))

    # 8. 8-Blade Asymmetric Fenestron Tail Rotor (heckrotor=True, blatt=True, pivots around HECK_NABE around X)
    bm_tr = bmesh.new()
    uv_tr = bm_tr.loops.layers.uv.new("UVMap")
    _tube(bm_tr, uv_tr, [(hx - 0.04, hy, hz), (hx + 0.055, hy, hz)], [0.072, 0.060], 20, lambda ir, j, nr, ns: (0.06, 0.5))
    fan_angles = [0, 39, 88, 134, 180, 219, 268, 314]
    fan_r = FENESTRON_INNER_R - 0.015
    fp = math.radians(24.0)
    cfp, sfp = math.cos(fp), math.sin(fp)
    for deg in fan_angles:
        ang = math.radians(deg)
        ca, sa = math.cos(ang), math.sin(ang)
        rings_f = []
        for rad, ch, th in ((0.060, 0.042, 0.010), (0.16, 0.054, 0.008), (fan_r, 0.050, 0.006)):
            sl = []
            for k in range(8):
                t = 2.0 * math.pi * k / 8
                lt = (0.5 * math.cos(t)) * ch
                lx = (0.5 * math.sin(t)) * th
                rx_f = lx * cfp - lt * sfp
                rt_f = lx * sfp + lt * cfp
                sl.append((hx + 0.012 + rx_f, hy + sa * rad + ca * rt_f, hz + ca * rad - sa * rt_f))
            rings_f.append(sl)
        _loft(bm_tr, uv_tr, rings_f, lambda ir, j, nr, ns: (0.86 if ir == 2 else 0.30, 0.5), cap_start=True, cap_end=True)

    objs.append(finish_obj(bm_tr, "Heckrotor", mats["rotor"], "anbau", extra={"heckrotor": True, "blatt": True}, smooth=True, sharp_angle_deg=45))

    # 8b. Fenestron Motion-Blur Disc (28-segment annular disc in YZ plane; hidden in Cycles studio renders)
    bm_hd = bmesh.new()
    uv_hd = bm_hd.loops.layers.uv.new("UVMap")
    n_hd = 28
    r_in_hd = 0.06
    vh_in = []
    vh_out = []
    for k in range(n_hd):
        a = 2.0 * math.pi * k / n_hd
        ca, sa = math.cos(a), math.sin(a)
        vh_in.append(bm_hd.verts.new(to_bl((hx + 0.014, hy + sa * r_in_hd, hz + ca * r_in_hd))))
        vh_out.append(bm_hd.verts.new(to_bl((hx + 0.014, hy + sa * fan_r, hz + ca * fan_r))))
    for k in range(n_hd):
        kn = (k + 1) % n_hd
        f = bm_hd.faces.new((vh_in[k], vh_out[k], vh_out[kn], vh_in[kn]))
        f.smooth = False
        a0 = 2.0 * math.pi * k / n_hd
        a1 = 2.0 * math.pi * kn / n_hd
        for lp, uvc in zip(f.loops, (
            (0.5 + 0.5 * (r_in_hd / fan_r) * math.cos(a0), 0.5 + 0.5 * (r_in_hd / fan_r) * math.sin(a0)),
            (0.5 + 0.5 * math.cos(a0), 0.5 + 0.5 * math.sin(a0)),
            (0.5 + 0.5 * math.cos(a1), 0.5 + 0.5 * math.sin(a1)),
            (0.5 + 0.5 * (r_in_hd / fan_r) * math.cos(a1), 0.5 + 0.5 * (r_in_hd / fan_r) * math.sin(a1)),
        )):
            lp[uv_hd].uv = uvc
    objs.append(finish_obj(bm_hd, "Heckrotor Scheibe", mats["heckdisk"], "rotordisk", extra={"heckDisk": True}, smooth=False))
    return objs


def export_omegasim(objs):
    os.makedirs(OUT_DIR, exist_ok=True)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    ecken_all, idx_all, teile = [], [], []
    e0 = i0 = 0
    lo_all = np.array([1e9, 1e9, 1e9], dtype=np.float32)
    hi_all = np.array([-1e9, -1e9, -1e9], dtype=np.float32)

    for obj in objs:
        oe = obj.evaluated_get(depsgraph)
        me = oe.to_mesh()
        me.calc_loop_triangles()
        uv_layer = me.uv_layers.active.data if me.uv_layers.active else None
        vert_map, verts, tris = {}, [], []
        for tri in me.loop_triangles:
            fi = []
            for li in tri.loops:
                lp = me.loops[li]
                v = me.vertices[lp.vertex_index]
                cn = lp.normal if hasattr(lp, "normal") else v.normal
                u, vv = (uv_layer[li].uv[0], 1.0 - uv_layer[li].uv[1]) if uv_layer else (0.5, 0.5)
                key = (lp.vertex_index, int(round(cn.x * 500)), int(round(cn.y * 500)), int(round(cn.z * 500)), int(round(u * 2000)), int(round(vv * 2000)))
                vi = vert_map.get(key)
                if vi is None:
                    vi = len(verts)
                    vert_map[key] = vi
                    verts.append((-v.co.x, v.co.z, v.co.y, -cn.x, cn.z, cn.y, u, vv))
                fi.append(vi)
            if fi[0] != fi[1] and fi[1] != fi[2] and fi[0] != fi[2]:
                tris.extend(fi)
        oe.to_mesh_clear()

        if len(verts) > MAX_VERTS_PER_PART:
            raise RuntimeError(f"Part {obj.name} exceeds uint16 limit: {len(verts)} verts")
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
            "tex": obj.get("os_tex", "ec135_detail.webp"),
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
    with open(os.path.join(OUT_DIR, "auto.bin"), "wb") as f:
        f.write(E_tot.tobytes())
        f.write(I_tot.tobytes())

    laenge = float(hi_all[2] - lo_all[2])
    breite = float(hi_all[0] - lo_all[0])
    hoehe = float(hi_all[1] - lo_all[1])
    reifen = {"radius": 0.2, "breite": 0.1, "spur": 0.9, "bodenfreiheit": 0.0}
    meta = {
        "name": "H135 Rettungsheli",
        "kennung": "rcheli_ec135",
        "quelle": "Eigenbau in Blender 5.3 (tools/blender_rcheli_ec135.py)",
        "lizenz": "AGPL-3.0 (eigenes OmegaSim-Modell, siehe LIZENZ.txt)",
        "koordinaten": "m; +x links, +y oben, +z vorn",
        "ecken": int(len(E_tot)),
        "indizes": int(len(I_tot)),
        "indexAb": int(E_tot.nbytes),
        "schritt": 32,
        "teile": teile,
        "helikopter": True,
        "rotorNabe": list(ROTOR_NABE),
        "heckNabe": list(HECK_NABE),
        "auspuff": [[0.21, 1.07, -0.97], [-0.21, 1.07, -0.97]],
        "flugLichter": [
            {"art": "nav", "pos": [0.60, 0.70, -1.62], "farbe": [1.0, 0.12, 0.08], "gr": 0.24},
            {"art": "nav", "pos": [-0.60, 0.70, -1.62], "farbe": [0.10, 1.0, 0.26], "gr": 0.24},
            {"art": "strobe", "pos": [0.60, 0.72, -1.68], "farbe": [0.95, 0.98, 1.0], "gr": 0.38},
            {"art": "strobe", "pos": [-0.60, 0.72, -1.68], "farbe": [0.95, 0.98, 1.0], "gr": 0.38},
            {"art": "beacon", "pos": [0.0, 1.60, -2.44], "farbe": [1.0, 0.10, 0.06], "gr": 0.30},
            {"art": "beacon", "pos": [0.0, 0.23, -0.58], "farbe": [1.0, 0.10, 0.06], "gr": 0.26, "phase": 0.5},
            {"art": "scheinwerfer", "pos": [0.0, 0.28, 1.24], "farbe": [1.0, 0.96, 0.86], "gr": 0.32, "dir": [0.0, -0.34, 0.94], "kegel": [7.5, 2.0]},
        ],
        "unten": round(float(lo_all[1]), 4),
        "physik": {
            "masse": 1.0,
            "schwerpunktHoehe": 0.0,
            "radstand": round(laenge * 0.4, 3),
            "a": round(laenge * 0.2, 3),
            "b": round(laenge * 0.2, 3),
            "vorderachse": round(laenge * 0.2, 3),
            "hinterachse": round(-laenge * 0.2, 3),
            "laenge": round(laenge, 3),
            "breite": round(breite, 3),
            "hoehe": round(hoehe, 3),
            "reifen": {"vorn": dict(reifen), "hinten": dict(reifen)},
        },
        "steckbrief": {
            "charakter": {
                "de": "Moderner Rettungshubschrauber in Gelb-Rot mit gekapseltem Fenestron-Heckrotor, Vierblatt-Hauptrotor, Kufen und Rettungswinde.",
                "en": "Modern yellow-red rescue helicopter featuring a shrouded Fenestron tail rotor, 4-blade main rotor, tubular skids and rescue hoist.",
                "es": "Moderno helicóptero de rescate amarillo y rojo con rotor de cola Fenestron carenado, rotor principal de cuatro palas, patines y grúa.",
            },
            "motor": {
                "de": "Doppelturbine mit Vierblatt-Hauptrotor & Fenestron",
                "en": "Twin-turbine 4-blade main rotor & Fenestron",
                "es": "Biturbina con rotor principal de cuatro palas y Fenestron",
            },
        },
    }
    with open(os.path.join(OUT_DIR, "auto.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    with open(os.path.join(OUT_DIR, "LIZENZ.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write("H135 Rettungsheli (rcheli_ec135)\nEigenbau fuer OmegaSim, erstellt in Blender 5.3 mit tools/blender_rcheli_ec135.py.\nLizenz: AGPL-3.0 (wie OmegaSim).\n")
    print(f"H135 EXPORT: {len(E_tot)} verts, {len(I_tot)//3} tris, {len(teile)} parts, min_y={lo_all[1]:.4f}, len={laenge:.2f} m, w={breite:.2f} m, h={hoehe:.2f} m")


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
    ramp.color_ramp.elements[0].color = (0.14, 0.17, 0.22, 1.0)
    ramp.color_ramp.elements[1].position = 0.55
    ramp.color_ramp.elements[1].color = (0.76, 0.80, 0.86, 1.0)
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 1.15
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

    add_area("Key", (-4.8, 5.2, 4.4), (0.0, -0.3, 0.7), 900, 3.8, (1.0, 0.96, 0.90))
    add_area("Fill", (5.5, 3.2, 2.2), (0.0, -0.3, 0.7), 340, 4.5, (0.78, 0.88, 1.0))
    add_area("Rim", (2.6, -5.2, 3.6), (0.0, -0.8, 0.8), 580, 4.2, (0.95, 0.98, 1.0))


def render_showcases(objs):
    for o in objs:
        if o.get("os_rolle") == "rotordisk":
            o.hide_render = True
    scene = bpy.context.scene
    dev = cycles_utils.setup_cycles(scene, samples=48, use_denoise=True, prefer_gpu=True)
    print("Cycles device:", dev)
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = -0.15
    _setup_studio_lighting(scene)

    cam_d = bpy.data.cameras.new("Cam")
    cam = bpy.data.objects.new("Cam", cam_d)
    scene.collection.objects.link(cam)
    scene.camera = cam

    bpy.ops.mesh.primitive_plane_add(size=40.0, location=(0.0, 0.0, 0.0))
    floor = bpy.context.active_object
    fm = bpy.data.materials.new("StudioFloor")
    fm.use_nodes = True
    fb = fm.node_tree.nodes.get("Principled BSDF")
    fb.inputs["Base Color"].default_value = (0.28, 0.30, 0.33, 1.0)
    fb.inputs["Roughness"].default_value = 0.60
    floor.data.materials.append(fm)

    def shoot(path, loc, target, lens, w, h, transparent=False):
        cam_d.lens = lens
        cam.location = loc
        _look_at(cam, target)
        scene.render.resolution_x = w
        scene.render.resolution_y = h
        scene.render.film_transparent = transparent
        scene.render.image_settings.file_format = "PNG"
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)

    # 1. Garage preview WebP (640x360)
    floor.hide_render = True
    prev_tmp = os.path.join(tempfile.gettempdir(), "ec135_prev_rgba.png")
    shoot(prev_tmp, (-4.75, 4.10, 1.72), (0.0, -0.35, 0.72), 45.0, 640, 360, transparent=True)
    rgba = Image.open(prev_tmp).convert("RGBA")
    sh = Image.new("RGBA", rgba.size, (0, 0, 0, 0))
    alpha_arr = np.asarray(rgba.getchannel("A"), dtype=np.float32)
    ys, xs = np.nonzero(alpha_arr > 25)
    if len(xs):
        x0, x1, yb = int(xs.min()), int(xs.max()), int(ys.max())
        m = Image.new("L", rgba.size, 0)
        ImageDraw.Draw(m).ellipse([x0 + 46, yb - 24, x1 - 46, yb + 6], fill=120)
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
        # 2. Hero render (3/4 front-left, framed so ALL 4 rotor tips sit cleanly in frame!)
        shoot(os.path.join(ARTIFACT_DIR, "ec135_studio_hero.png"), (-4.75, 4.25, 1.72), (0.0, -0.38, 0.72), 44.0, 1280, 720, transparent=False)

        # 3. 2x2 Close-up proof sheet
        tiles = [
            ((-1.65, 2.05, 0.92), (0.0, 0.62, 0.56), 50.0),    # cockpit glass, interior, nose FLIR & skids
            ((-1.75, 0.75, 1.85), (0.0, -0.18, 1.15), 50.0),   # 4-blade rotor head, mast & turbine exhausts
            ((-1.28, -2.02, 0.88), (0.0, -2.10, 0.76), 54.0),  # hollow Fenestron shroud & 8-blade fan
            ((3.75, -3.55, 1.48), (0.0, -0.42, 0.72), 46.0),   # 3/4 rear silhouette & rescue hoist/stripe
        ]
        imgs = []
        for idx, (cl, ct, ln) in enumerate(tiles):
            tp = os.path.join(tempfile.gettempdir(), f"ec135_tile_{idx}.png")
            shoot(tp, cl, ct, ln, 640, 360, transparent=False)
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
        sheet.save(os.path.join(ARTIFACT_DIR, "ec135_studio_closeup.png"))
        print("Saved H135 hero + closeup proof sheet to", ARTIFACT_DIR)


def main():
    cycles_utils.clear_scene()
    with tempfile.TemporaryDirectory() as tex_dir:
        tex_files = generate_textures(tex_dir)
        mats = {
            "rumpf": make_mat("EC135_Rumpf", tex_dir, tex_files["rumpf"], coat=0.75),
            "detail": make_mat("EC135_Detail", tex_dir, tex_files["detail"], coat=0.22),
            "rotor": make_mat("EC135_Rotor", tex_dir, tex_files["rotor"], coat=0.30),
            "glas": make_mat("EC135_Glas", tex_dir, tex_files["glas"], is_glass=True),
            "rotordisk": make_mat("EC135_RotorDisk", tex_dir, tex_files["rotordisk"]),
            "heckdisk": make_mat("EC135_HeckDisk", tex_dir, tex_files["heckdisk"]),
        }
        objs = build_ec135(mats)
        export_omegasim(objs)
        render_showcases(objs)


if __name__ == "__main__":
    main()
