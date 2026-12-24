#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Generate high-resolution 2048x2048 PBR steering-wheel texture atlas for OmegaSim v2.0.31.

8x8 grid (256x256 per tile at final res, rendered at 2x = 512x512 per tile and downsampled
with LANCZOS to 2048x2048). Each tile has 8 px bleed margin (16 px at 2x) so bilinear/mipmap
filtering never bleeds across cells.

Run via:
  python -B tools/vr_wheels_atlas.py
"""
import math
import os
import random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
OUT_PATH = os.path.join(REPO, "img", "autos", "vr_wheels_atlas.webp")

GRID = 8
S = 512  # 2x supersampled tile size -> final 256 per tile
ATLAS_HI = GRID * S  # 4096
ATLAS_LO = 2048
FONT_DIR = r"C:\Windows\Fonts"


def _font(name, size):
    for cand in (name, "arialbd.ttf", "segoeuib.ttf", "arial.ttf"):
        p = os.path.join(FONT_DIR, cand)
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


F_B = lambda sz: _font("arialbd.ttf", sz)
F_IMP = lambda sz: _font("impact.ttf", sz)
F_GEO = lambda sz: _font("georgiab.ttf", sz)
F_VER = lambda sz: _font("verdanab.ttf", sz)


def _noise(shape, seed=42, scale=1.0):
    rng = np.random.default_rng(seed)
    return (rng.standard_normal(shape).astype(np.float32) * scale)


def _tile_alcantara(base=(34, 37, 43), seed=1, stitch=True, stitch_col=(105, 112, 124)):
    yy, xx = np.mgrid[0:S, 0:S]
    n1 = _noise((S, S), seed, 6.5)
    im = Image.fromarray(np.clip(np.stack([base[0] + n1, base[1] + n1, base[2] + n1], -1), 0, 255).astype(np.uint8))
    # subtle brushed nap streaks
    nap = Image.fromarray(np.clip(128 + _noise((S, S // 4), seed + 7, 28), 0, 255).astype(np.uint8)).resize((S, S), Image.BILINEAR)
    nap = nap.filter(ImageFilter.GaussianBlur(1.4))
    arr = np.asarray(im, dtype=np.float32) + (np.asarray(nap, dtype=np.float32)[:, :, None] - 128.0) * 0.16
    # gentle tonal wave for realistic suede sheen
    wave = (np.sin(xx * 2 * math.pi / S * 2.0) * np.cos(yy * 2 * math.pi / S * 1.5)) * 4.5
    arr += wave[:, :, None]
    out = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    if stitch:
        d = ImageDraw.Draw(out)
        for sx in (S // 2 - 4, S // 2 + 4):
            for y in range(6, S, 20):
                d.line([(sx, y), (sx, y + 10)], fill=stitch_col, width=2)
    return out


def _tile_leather_perf(base=(28, 31, 37), seed=2):
    arr = np.zeros((S, S, 3), dtype=np.float32)
    arr[:] = base
    n = _noise((S, S), seed, 4.2)
    arr += n[:, :, None]
    # pebble grain via blurred noise
    grain = Image.fromarray(np.clip(128 + _noise((S // 2, S // 2), seed + 11, 36), 0, 255).astype(np.uint8)).resize((S, S), Image.BICUBIC)
    arr += (np.asarray(grain, dtype=np.float32)[:, :, None] - 128.0) * 0.14
    im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(im)
    step = 20
    for r_i, y in enumerate(range(10, S, step)):
        xoff = (step // 2) if (r_i % 2) else 0
        for x in range(xoff + 5, S, step):
            d.ellipse([x - 4, y - 3, x + 4, y + 5], fill=(42, 46, 54))
            d.ellipse([x - 3, y - 4, x + 3, y + 3], fill=(8, 9, 12))
    # crisp red baseball seam strip subtly along v=0.5 (edge seam when UV'd)
    for x in range(8, S, 22):
        d.line([(x, S // 2 - 3), (x + 11, S // 2 - 3)], fill=(195, 38, 32), width=2)
        d.line([(x + 5, S // 2 + 3), (x + 16, S // 2 + 3)], fill=(195, 38, 32), width=2)
    return im


def _tile_leather_classic(base=(24, 26, 30), seed=3):
    arr = np.zeros((S, S, 3), dtype=np.float32)
    arr[:] = base
    n1 = Image.fromarray(np.clip(128 + _noise((S // 2, S // 2), seed, 40), 0, 255).astype(np.uint8)).resize((S, S), Image.BICUBIC)
    n2 = _noise((S, S), seed + 5, 3.0)
    arr += (np.asarray(n1, dtype=np.float32)[:, :, None] - 128.0) * 0.18 + n2[:, :, None]
    im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    return im


def _tile_wood_mahogany(seed=4):
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    rng = np.random.default_rng(seed)
    low = Image.fromarray(np.clip(128 + rng.standard_normal((S // 16, S // 16)) * 45, 0, 255).astype(np.uint8)).resize((S, S), Image.BICUBIC)
    warp = (np.asarray(low, dtype=np.float32) - 128.0) * 0.48
    warp += np.sin(xx * 2 * math.pi / S * 1.0 + 0.7) * 9.0 + np.cos(xx * 2 * math.pi / S * 3.0 + yy * 0.015) * 4.0
    rings = np.sin((yy + warp) * 0.145) * 0.5 + 0.5
    fine = np.sin((yy + warp * 0.65) * 0.68) * 0.5 + 0.5
    g = rings * 0.74 + fine * 0.26
    r = 62.0 + g * 92.0 + _noise((S, S), seed + 2, 2.5)
    gr = 22.0 + g * 44.0 + _noise((S, S), seed + 3, 1.8)
    b = 8.0 + g * 16.0 + _noise((S, S), seed + 4, 1.2)
    pores = (np.sin(xx * 0.42 + warp * 0.15) * np.sin(yy * 2.1) > 0.90).astype(np.float32) * 28.0
    arr = np.stack([r - pores, gr - pores * 0.55, b - pores * 0.25], -1)
    gloss = np.exp(-((yy - S * 0.30) / (S * 0.14)) ** 2) * 20.0
    arr += gloss[:, :, None]
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))


def _tile_carbon(red_stitch=False):
    yy, xx = np.mgrid[0:S, 0:S]
    cell = 16
    tx = (xx // cell)
    ty = (yy // cell)
    # 2x2 twill pattern: shift along diagonal
    twill = ((tx + ty) % 4) < 2
    fx = (xx % cell) / float(cell)
    fy = (yy % cell) / float(cell)
    # crown shading along fiber direction
    shade_h = 0.55 + 0.45 * np.sin(fy * math.pi)
    shade_v = 0.55 + 0.45 * np.sin(fx * math.pi)
    # micro fiber lines inside each tow
    fib_h = 0.90 + 0.10 * np.sin(fy * 4.0 * math.pi)
    fib_v = 0.90 + 0.10 * np.sin(fx * 4.0 * math.pi)
    lum = np.where(twill, 24.0 + 38.0 * shade_h * fib_h, 14.0 + 24.0 * shade_v * fib_v)
    # slight edge darkening between tows
    edge = np.minimum(np.minimum(fx, 1 - fx), np.minimum(fy, 1 - fy))
    lum *= np.clip(0.75 + edge * 2.5, 0.75, 1.0)
    arr = np.stack([lum * 0.96, lum * 1.00, lum * 1.08], -1)
    im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    if red_stitch:
        d = ImageDraw.Draw(im)
        for y in range(10, S, 24):
            d.line([(S // 2 - 4, y), (S // 2 - 4, y + 12)], fill=(225, 36, 28), width=3)
            d.line([(S // 2 + 4, y + 6), (S // 2 + 4, y + 18)], fill=(225, 36, 28), width=3)
    return im


def _tile_alu_brushed(base=(196, 204, 214), contrast=18.0, seed=5):
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    rng = np.random.default_rng(seed)
    row_n = rng.standard_normal((S, 1)).astype(np.float32) * contrast
    fine = rng.standard_normal((S, S // 8)).astype(np.float32) * (contrast * 0.65)
    fine = np.asarray(Image.fromarray(np.clip(128 + fine, 0, 255).astype(np.uint8)).resize((S, S), Image.BILINEAR), dtype=np.float32) - 128.0
    grad = np.sin(xx * math.pi / S) * 18.0 - 6.0
    arr = np.stack([base[0] + row_n + fine * 0.7 + grad, base[1] + row_n + fine * 0.7 + grad, base[2] + row_n + fine * 0.7 + grad], -1)
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))


def _tile_chrome():
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    t = yy / S
    # realistic smooth sky-horizon-ground metallic reflection
    val = np.where(t < 0.44, 210 + 38 * (1 - t / 0.44),
          np.where(t < 0.52, 135 + 75 * np.abs((t - 0.48) / 0.04),
          178 + 52 * np.sin((t - 0.52) * 3.1)))
    r = val * 0.96
    g = val * 0.99
    b = np.clip(val * 1.04, 0, 255)
    arr = np.stack([r, g, b], -1)
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))


def _tile_vinyl_vw():
    arr = np.zeros((S, S, 3), dtype=np.float32)
    arr[:] = (36, 39, 45)
    n1 = Image.fromarray(np.clip(128 + _noise((S // 2, S // 2), 9, 46), 0, 255).astype(np.uint8)).resize((S, S), Image.BICUBIC)
    arr += (np.asarray(n1, dtype=np.float32)[:, :, None] - 128.0) * 0.16 + _noise((S, S), 10, 2.5)[:, :, None]
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))


def _tile_band(col, stripe_cols=None, seed=12):
    im = _tile_alcantara(base=col, seed=seed, stitch=False)
    d = ImageDraw.Draw(im)
    if stripe_cols:
        n = len(stripe_cols)
        bw = S // n
        for i, sc in enumerate(stripe_cols):
            d.rectangle([i * bw, 0, (i + 1) * bw if i < n - 1 else S, S], fill=sc)
        # subtle suede grain overlay
        arr = np.asarray(im, dtype=np.float32) + _noise((S, S, 1), seed + 3, 4.5)
        im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
        d = ImageDraw.Draw(im)
    # crisp black edge stitches along both margins
    for sx in (26, S - 26):
        for y in range(10, S, 24):
            d.line([(sx, y), (sx, y + 12)], fill=(18, 20, 24), width=5)
    return im


def _tile_button(col, label, txt_col=(255, 255, 255)):
    im = Image.new("RGB", (S, S), (22, 24, 28))
    d = ImageDraw.Draw(im)
    # metallic guard bezel + glossy concave cap
    cx, cy = S // 2, S // 2
    d.ellipse([24, 24, S - 24, S - 24], fill=(42, 46, 54), outline=(140, 148, 160), width=12)
    d.ellipse([58, 58, S - 58, S - 58], fill=col)
    # subtle highlight crescent on cap
    hi = tuple(min(255, int(c + 52)) for c in col)
    sh = tuple(max(0, int(c - 48)) for c in col)
    d.arc([74, 74, S - 74, S - 74], 200, 340, fill=hi, width=16)
    d.arc([74, 74, S - 74, S - 74], 20, 160, fill=sh, width=16)
    f = F_B(120 if len(label) <= 2 else (90 if len(label) <= 3 else 74))
    d.text((cx, cy), label, font=f, fill=txt_col, anchor="mm")
    return im


def _tile_rotary():
    im = Image.new("RGB", (S, S), (20, 23, 28))
    d = ImageDraw.Draw(im)
    cx, cy = S // 2, S // 2
    d.ellipse([18, 18, S - 18, S - 18], fill=(32, 36, 44), outline=(170, 178, 190), width=10)
    cols = [(220, 42, 34), (242, 128, 22), (244, 198, 26), (56, 204, 88), (36, 152, 236), (176, 86, 228)]
    for i in range(12):
        a = math.radians(-90 + i * 30)
        x1 = cx + math.cos(a) * 145
        y1 = cy + math.sin(a) * 145
        x2 = cx + math.cos(a) * 204
        y2 = cy + math.sin(a) * 204
        d.line([(x1, y1), (x2, y2)], fill=cols[i % len(cols)], width=16)
        lx = cx + math.cos(a) * 116
        ly = cy + math.sin(a) * 116
        d.text((lx, ly), str(i + 1), font=F_B(30), fill=(228, 232, 238), anchor="mm")
    # center knurled cap + bright pointer
    d.ellipse([cx - 72, cy - 72, cx + 72, cy + 72], fill=(54, 60, 70), outline=(210, 218, 228), width=8)
    d.polygon([(cx, cy - 66), (cx - 18, cy - 12), (cx + 18, cy - 12)], fill=(250, 210, 26))
    return im


def _tile_paddle():
    im = _tile_carbon(red_stitch=False)
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, S, 42], fill=(176, 184, 196))
    d.rectangle([0, S - 42, S, S], fill=(176, 184, 196))
    d.text((S // 2, S // 2), "+  -", font=F_B(132), fill=(228, 42, 34), anchor="mm")
    return im


def _tile_hex_bolt():
    im = _tile_alu_brushed(base=(208, 214, 222), contrast=10.0, seed=77)
    d = ImageDraw.Draw(im)
    cx, cy = S // 2, S // 2
    d.ellipse([26, 26, S - 26, S - 26], fill=(196, 204, 214), outline=(92, 98, 108), width=14)
    # recessed stainless inner chamfer
    d.ellipse([78, 78, S - 78, S - 78], fill=(142, 150, 162), outline=(235, 240, 248), width=8)
    pts = [(cx + math.cos(math.radians(30 + i * 60)) * 96, cy + math.sin(math.radians(30 + i * 60)) * 96) for i in range(6)]
    d.polygon(pts, fill=(32, 36, 42), outline=(72, 78, 88))
    return im


def _tile_gaiter():
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    ribs = 0.5 + 0.5 * np.sin(yy * 2.0 * math.pi / S * 7.0)
    val = 18.0 + ribs * 26.0 + _noise((S, S), 81, 2.5)
    arr = np.stack([val, val * 1.02, val * 1.06], -1)
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))


def _emblem_base(bg=(24, 27, 32), ring=(205, 212, 222), ring_inner=(82, 88, 98)):
    im = Image.new("RGB", (S, S), bg)
    d = ImageDraw.Draw(im)
    cx, cy = S // 2, S // 2
    d.ellipse([20, 20, S - 20, S - 20], fill=ring, outline=(68, 74, 84), width=10)
    d.ellipse([48, 48, S - 48, S - 48], fill=ring_inner)
    d.ellipse([60, 60, S - 60, S - 60], fill=bg)
    return im, d, cx, cy


def _draw_emblem(kind):
    if kind == "PORSCHE":
        im, d, cx, cy = _emblem_base(bg=(22, 22, 24), ring=(208, 178, 82))
        # Classic gold shield with red/black quarters & black horse crest
        sh = [(cx - 122, cy - 146), (cx + 122, cy - 146), (cx + 114, cy + 28), (cx, cy + 158), (cx - 114, cy + 28)]
        d.polygon(sh, fill=(214, 174, 62), outline=(42, 32, 10), width=10)
        # Top-left & bottom-right black/gold antler stripes
        for k in range(3):
            y0 = cy - 92 + k * 28
            d.rectangle([cx - 108, y0, cx - 2, y0 + 11], fill=(22, 22, 24))
        for k in range(3):
            y0 = cy + 8 + k * 28
            d.rectangle([cx + 2, y0, cx + 102 - k * 20, y0 + 11], fill=(22, 22, 24))
        # Top-right & bottom-left red/black stripes
        d.rectangle([cx + 2, cy - 98, cx + 108, cy - 66], fill=(192, 26, 22))
        d.rectangle([cx + 2, cy - 66, cx + 108, cy - 34], fill=(22, 22, 24))
        d.rectangle([cx + 2, cy - 34, cx + 108, cy - 4], fill=(192, 26, 22))
        d.polygon([(cx - 106, cy + 2), (cx - 2, cy + 2), (cx - 2, cy + 44), (cx - 98, cy + 44)], fill=(192, 26, 22))
        d.polygon([(cx - 96, cy + 44), (cx - 2, cy + 44), (cx - 2, cy + 84), (cx - 64, cy + 84)], fill=(22, 22, 24))
        d.polygon([(cx - 62, cy + 84), (cx - 2, cy + 84), (cx - 2, cy + 148)], fill=(192, 26, 22))
        # Center gold mini shield
        d.polygon([(cx - 42, cy - 36), (cx + 42, cy - 36), (cx + 38, cy + 28), (cx, cy + 68), (cx - 38, cy + 28)], fill=(224, 186, 68), outline=(28, 24, 16), width=5)
        # stylized prancing horse silhouette
        d.polygon([(cx - 8, cy + 44), (cx - 22, cy + 20), (cx - 12, cy - 12), (cx + 8, cy - 22), (cx + 22, cy - 8), (cx + 12, cy + 14), (cx + 24, cy + 38), (cx + 8, cy + 40), (cx + 2, cy + 18)], fill=(18, 18, 20))
        d.text((cx, cy - 122), "PORSCHE", font=F_B(32), fill=(18, 18, 20), anchor="mm")
        return im

    if kind == "FERRARI":
        im, d, cx, cy = _emblem_base(bg=(242, 206, 26), ring=(215, 220, 228))
        # Dark outer corner ring to prevent edge bleed
        d.ellipse([2, 2, S - 2, S - 2], outline=(24, 26, 30), width=36)
        sh = [(cx - 112, cy - 134), (cx + 112, cy - 134), (cx + 106, cy + 36), (cx, cy + 150), (cx - 106, cy + 36)]
        d.polygon(sh, fill=(246, 210, 24), outline=(20, 20, 22), width=12)
        d.rectangle([cx - 100, cy - 124, cx - 34, cy - 98], fill=(0, 140, 62))
        d.rectangle([cx - 34, cy - 124, cx + 34, cy - 98], fill=(246, 246, 246))
        d.rectangle([cx + 34, cy - 124, cx + 100, cy - 98], fill=(212, 32, 32))
        # Crisp Ferrari shield monogram & stylized rearing stallion curve
        d.line([(cx - 40, cy + 72), (cx - 10, cy + 32), (cx + 14, cy - 18), (cx + 4, cy - 58)], fill=(16, 16, 18), width=26)
        d.polygon([(cx + 6, cy - 56), (cx - 28, cy - 68), (cx - 18, cy - 82), (cx + 16, cy - 78), (cx + 30, cy - 58), (cx + 16, cy - 42)], fill=(16, 16, 18))
        d.line([(cx - 8, cy - 28), (cx - 48, cy - 36), (cx - 64, cy - 14)], fill=(16, 16, 18), width=11)
        d.line([(cx - 4, cy - 12), (cx - 42, cy - 12), (cx - 56, cy + 14)], fill=(16, 16, 18), width=11)
        d.line([(cx - 20, cy + 48), (cx - 42, cy + 92), (cx - 28, cy + 104)], fill=(16, 16, 18), width=13)
        d.line([(cx - 2, cy + 38), (cx + 18, cy + 88), (cx + 6, cy + 104)], fill=(16, 16, 18), width=13)
        d.arc([cx + 4, cy - 42, cx + 76, cy + 68], 270, 95, fill=(16, 16, 18), width=11)
        d.text((cx - 62, cy + 72), "S", font=F_B(40), fill=(16, 16, 18), anchor="mm")
        d.text((cx + 62, cy + 72), "F", font=F_B(40), fill=(16, 16, 18), anchor="mm")
        return im

    if kind == "MERCEDES":
        im, d, cx, cy = _emblem_base(bg=(24, 28, 36), ring=(224, 230, 238))
        d.ellipse([80, 80, S - 80, S - 80], outline=(232, 238, 245), width=22)
        for deg in (-90, 30, 150):
            a = math.radians(deg)
            aL = math.radians(deg - 90)
            aR = math.radians(deg + 90)
            tip = (cx + math.cos(a) * 168, cy + math.sin(a) * 168)
            pL = (cx + math.cos(aL) * 26, cy + math.sin(aL) * 26)
            pR = (cx + math.cos(aR) * 26, cy + math.sin(aR) * 26)
            d.polygon([tip, (cx, cy), pL], fill=(242, 246, 252))
            d.polygon([tip, (cx, cy), pR], fill=(162, 170, 182))
        return im

    if kind == "AUDI":
        im, d, cx, cy = _emblem_base(bg=(22, 24, 28), ring=(198, 204, 214))
        rad = 52
        for i in range(4):
            ox = cx + (i - 1.5) * 68
            d.ellipse([ox - rad, cy - rad, ox + rad, cy + rad], outline=(232, 238, 246), width=16)
        d.rectangle([cx - 88, cy + 84, cx + 88, cy + 104], fill=(212, 28, 28))
        return im

    if kind == "BMW":
        im, d, cx, cy = _emblem_base(bg=(16, 18, 22), ring=(220, 226, 234))
        d.ellipse([116, 116, S - 116, S - 116], fill=(246, 248, 252), outline=(220, 226, 234), width=8)
        d.pieslice([124, 124, S - 124, S - 124], 180, 270, fill=(26, 128, 220))
        d.pieslice([124, 124, S - 124, S - 124], 0, 90, fill=(26, 128, 220))
        d.line([(cx, 124), (cx, S - 124)], fill=(22, 24, 28), width=6)
        d.line([(124, cy), (S - 124, cy)], fill=(22, 24, 28), width=6)
        d.text((cx, 88), "M", font=F_B(42), fill=(244, 248, 252), anchor="mm")
        d.text((134, 134), "B", font=F_B(38), fill=(244, 248, 252), anchor="mm")
        d.text((S - 134, 134), "W", font=F_B(36), fill=(244, 248, 252), anchor="mm")
        return im

    if kind == "FORD_OVAL":
        im, d, cx, cy = _emblem_base(bg=(24, 26, 30), ring=(215, 222, 230))
        d.ellipse([68, 160, S - 68, S - 160], fill=(16, 62, 148), outline=(235, 240, 248), width=14)
        d.text((cx, cy), "Ford", font=F_GEO(116), fill=(248, 250, 255), anchor="mm")
        return im

    if kind == "MUSTANG":
        im, d, cx, cy = _emblem_base(bg=(22, 24, 30), ring=(205, 212, 222))
        d.polygon([(cx - 46, cy - 118), (cx - 18, cy - 118), (cx - 44, cy + 72), (cx - 72, cy + 72)], fill=(214, 32, 30))
        d.polygon([(cx - 14, cy - 118), (cx + 14, cy - 118), (cx - 12, cy + 72), (cx - 40, cy + 72)], fill=(244, 246, 250))
        d.polygon([(cx + 18, cy - 118), (cx + 46, cy - 118), (cx + 20, cy + 72), (cx - 8, cy + 72)], fill=(24, 88, 196))
        d.text((cx, cy + 104), "MUSTANG", font=F_B(44), fill=(238, 242, 248), anchor="mm")
        d.text((cx, cy - 12), "GT3", font=F_IMP(84), fill=(252, 252, 255), anchor="mm")
        return im

    if kind == "CORVETTE":
        im, d, cx, cy = _emblem_base(bg=(20, 22, 28), ring=(215, 220, 228))
        # Crossed flags: left checkered, right red
        d.polygon([(cx - 18, cy + 72), (cx - 146, cy - 28), (cx - 88, cy - 110), (cx + 8, cy - 12)], fill=(242, 244, 248), outline=(24, 24, 28), width=6)
        for i in range(3):
            for j in range(3):
                if (i + j) % 2 == 0:
                    bx, by = cx - 108 + i * 28, cy - 68 + j * 24
                    d.rectangle([bx, by, bx + 20, by + 18], fill=(18, 18, 22))
        d.polygon([(cx + 18, cy + 72), (cx + 146, cy - 28), (cx + 88, cy - 110), (cx - 8, cy - 12)], fill=(214, 28, 26), outline=(24, 24, 28), width=6)
        d.text((cx, cy + 108), "C6.R", font=F_B(56), fill=(244, 206, 36), anchor="mm")
        return im

    if kind == "MASERATI":
        im, d, cx, cy = _emblem_base(bg=(16, 36, 78), ring=(224, 230, 238))
        # Crisp white/silver trident
        c = (240, 244, 250)
        d.rectangle([cx - 12, cy - 130, cx + 12, cy + 110], fill=c)
        d.rectangle([cx - 94, cy + 44, cx + 94, cy + 68], fill=c)
        d.rectangle([cx - 94, cy - 86, cx - 70, cy + 64], fill=c)
        d.rectangle([cx + 70, cy - 86, cx + 94, cy + 64], fill=c)
        d.polygon([(cx, cy - 166), (cx - 28, cy - 112), (cx + 28, cy - 112)], fill=c)
        d.polygon([(cx - 82, cy - 132), (cx - 110, cy - 76), (cx - 54, cy - 76)], fill=c)
        d.polygon([(cx + 82, cy - 132), (cx + 54, cy - 76), (cx + 110, cy - 76)], fill=c)
        d.rectangle([cx - 58, cy + 92, cx + 58, cy + 120], fill=(208, 28, 28))
        return im

    if kind == "LOLA":
        im, d, cx, cy = _emblem_base(bg=(14, 58, 128), ring=(232, 198, 72))
        d.ellipse([78, 78, S - 78, S - 78], fill=(16, 62, 136), outline=(238, 206, 84), width=12)
        d.rectangle([cx - 148, cy - 52, cx + 148, cy + 52], fill=(238, 206, 84), outline=(14, 42, 92), width=6)
        d.text((cx, cy + 2), "LOLA", font=F_IMP(96), fill=(12, 42, 98), anchor="mm")
        d.text((cx, cy - 94), "T70", font=F_B(48), fill=(246, 248, 252), anchor="mm")
        d.text((cx, cy + 96), "Mk3B", font=F_B(40), fill=(246, 248, 252), anchor="mm")
        return im

    if kind == "VW_WOLFSBURG":
        im, d, cx, cy = _emblem_base(bg=(24, 30, 38), ring=(222, 228, 236))
        sh = [(cx - 112, cy - 116), (cx + 112, cy - 116), (cx + 106, cy + 36), (cx, cy + 148), (cx - 106, cy + 36)]
        d.polygon(sh, fill=(214, 28, 26), outline=(234, 238, 244), width=10)
        # white castle wall + 3 towers + blue wave below
        d.rectangle([cx - 72, cy - 20, cx + 72, cy + 48], fill=(244, 246, 250))
        for tx in (-56, 0, 56):
            d.rectangle([cx + tx - 16, cy - 72, cx + tx + 16, cy - 18], fill=(244, 246, 250))
            d.rectangle([cx + tx - 20, cy - 84, cx + tx + 20, cy - 70], fill=(244, 246, 250))
        d.rectangle([cx - 14, cy + 14, cx + 14, cy + 48], fill=(24, 30, 38))
        d.polygon([(cx - 94, cy + 52), (cx + 94, cy + 52), (cx, cy + 136)], fill=(22, 92, 178))
        # little wolf silhouette across top of castle
        d.rectangle([cx - 48, cy - 28, cx + 48, cy - 14], fill=(22, 22, 24))
        return im

    if kind == "VW_ROUNDEL":
        im, d, cx, cy = _emblem_base(bg=(34, 38, 44), ring=(214, 220, 228))
        d.ellipse([86, 86, S - 86, S - 86], outline=(232, 238, 246), width=20)
        # Upper V
        d.line([(cx - 86, cy - 106), (cx, cy + 8), (cx + 86, cy - 106)], fill=(236, 240, 246), width=28)
        # Lower W
        d.line([(cx - 118, cy - 22), (cx - 50, cy + 116), (cx, cy + 32), (cx + 50, cy + 116), (cx + 118, cy - 22)], fill=(236, 240, 246), width=28)
        return im

    if kind == "LANCIA":
        im, d, cx, cy = _emblem_base(bg=(24, 38, 86), ring=(224, 230, 238))
        sh = [(cx - 118, cy - 122), (cx + 118, cy - 122), (cx + 108, cy + 28), (cx, cy + 150), (cx - 108, cy + 28)]
        d.polygon(sh, fill=(24, 58, 138), outline=(236, 240, 248), width=12)
        d.ellipse([cx - 94, cy - 72, cx + 94, cy + 72], fill=(242, 246, 252), outline=(24, 58, 138), width=6)
        d.rectangle([cx - 112, cy - 24, cx + 112, cy + 26], fill=(20, 48, 118))
        d.text((cx, cy + 1), "LANCIA", font=F_B(50), fill=(248, 250, 255), anchor="mm")
        return im

    if kind == "SUBARU":
        im, d, cx, cy = _emblem_base(bg=(16, 48, 128), ring=(224, 230, 238))
        d.ellipse([72, 130, S - 72, S - 130], fill=(16, 56, 152), outline=(234, 240, 248), width=14)
        def star(sx, sy, rad):
            pts = []
            for i in range(4):
                a = math.radians(i * 90)
                pts.append((sx + math.cos(a) * rad, sy + math.sin(a) * rad))
                a2 = math.radians(i * 90 + 45)
                pts.append((sx + math.cos(a2) * rad * 0.28, sy + math.sin(a2) * rad * 0.28))
            d.polygon(pts, fill=(248, 250, 255))
        star(cx - 88, cy + 8, 56)
        for sx, sy, sr in [(cx + 28, cy - 42, 26), (cx + 88, cy - 22, 24), (cx + 12, cy + 8, 26), (cx + 68, cy + 18, 24), (cx + 112, cy + 36, 20)]:
            star(sx, sy, sr)
        return im

    if kind == "MITSUBISHI":
        im, d, cx, cy = _emblem_base(bg=(24, 26, 30), ring=(214, 220, 228))
        c = (224, 28, 28)
        d.polygon([(cx, cy - 148), (cx - 48, cy - 64), (cx, cy + 20), (cx + 48, cy - 64)], fill=c)
        d.polygon([(cx, cy + 20), (cx - 96, cy + 20), (cx - 142, cy + 104), (cx - 48, cy + 104)], fill=c)
        d.polygon([(cx, cy + 20), (cx + 96, cy + 20), (cx + 142, cy + 104), (cx + 48, cy + 104)], fill=c)
        return im

    if kind == "TOYOTA":
        im, d, cx, cy = _emblem_base(bg=(24, 26, 30), ring=(214, 220, 228))
        d.ellipse([86, 134, S - 86, S - 134], outline=(232, 238, 246), width=18)
        d.ellipse([104, 152, S - 104, 260], outline=(232, 238, 246), width=16)
        d.ellipse([cx - 44, 134, cx + 44, S - 134], outline=(232, 238, 246), width=16)
        return im

    if kind == "PEUGEOT":
        im, d, cx, cy = _emblem_base(bg=(18, 24, 38), ring=(220, 226, 234))
        # Authentic Peugeot Talbot Sport 4-color diagonal bands + crisp PTS crest
        cols = [(22, 52, 132), (34, 168, 224), (244, 206, 26), (218, 32, 32)]
        for idx, col in enumerate(cols):
            ox = -60 + idx * 36
            d.polygon([(cx - 102 + ox, cy + 124), (cx + 18 + ox, cy - 124), (cx + 56 + ox, cy - 124), (cx - 64 + ox, cy + 124)], fill=col)
        d.ellipse([cx - 68, cy - 68, cx + 68, cy + 68], fill=(16, 22, 34), outline=(238, 242, 248), width=8)
        d.text((cx, cy), "PTS", font=F_IMP(62), fill=(248, 250, 255), anchor="mm")
        return im

    if kind == "RENAULT":
        im, d, cx, cy = _emblem_base(bg=(24, 24, 26), ring=(228, 192, 48))
        d.polygon([(cx, cy - 142), (cx + 104, cy), (cx, cy + 142), (cx - 104, cy)], fill=(244, 206, 32), outline=(22, 22, 24), width=8)
        d.polygon([(cx, cy - 86), (cx + 62, cy), (cx, cy + 86), (cx - 62, cy)], fill=(24, 24, 26))
        d.polygon([(cx, cy - 52), (cx + 38, cy), (cx, cy + 52), (cx - 38, cy)], fill=(244, 206, 32))
        return im

    if kind == "ALPINE":
        im, d, cx, cy = _emblem_base(bg=(18, 66, 168), ring=(230, 236, 244))
        d.polygon([(cx - 128, cy + 88), (cx + 14, cy - 118), (cx + 62, cy - 118), (cx + 128, cy + 88), (cx + 76, cy + 88), (cx + 36, cy - 42), (cx - 58, cy + 88)], fill=(244, 248, 255))
        d.rectangle([cx - 88, cy + 18, cx + 114, cy + 44], fill=(244, 248, 255))
        return im

    if kind == "ABARTH":
        im, d, cx, cy = _emblem_base(bg=(22, 22, 24), ring=(214, 220, 228))
        sh = [(cx - 116, cy - 134), (cx + 116, cy - 134), (cx + 110, cy + 32), (cx, cy + 150), (cx - 110, cy + 32)]
        d.polygon(sh, fill=(214, 28, 26), outline=(242, 206, 32), width=10)
        d.polygon([(cx - 106, cy - 72), (cx + 106, cy - 72), (cx + 98, cy + 28), (cx, cy + 138), (cx - 98, cy + 28)], fill=(244, 206, 32))
        # Crisp scorpion body, curved stinger tail, legs & pincers
        d.ellipse([cx - 22, cy - 14, cx + 22, cy + 52], fill=(18, 18, 20))
        d.arc([cx - 18, cy - 62, cx + 52, cy + 14], 200, 35, fill=(18, 18, 20), width=16)
        d.ellipse([cx + 22, cy - 58, cx + 44, cy - 36], fill=(214, 28, 26))
        d.arc([cx - 66, cy + 10, cx - 10, cy + 84], 90, 230, fill=(18, 18, 20), width=12)
        d.arc([cx + 10, cy + 10, cx + 66, cy + 84], 310, 90, fill=(18, 18, 20), width=12)
        for ly in (-2, 16, 34):
            d.line([(cx - 18, cy + ly), (cx - 56, cy + ly - 10)], fill=(18, 18, 20), width=7)
            d.line([(cx + 18, cy + ly), (cx + 56, cy + ly - 10)], fill=(18, 18, 20), width=7)
        d.text((cx, cy - 102), "ABARTH", font=F_B(38), fill=(248, 248, 250), anchor="mm")
        return im

    if kind == "MINI":
        im, d, cx, cy = _emblem_base(bg=(24, 28, 34), ring=(224, 230, 238))
        # Winged Cooper emblem
        d.polygon([(cx - 168, cy - 34), (cx - 72, cy - 34), (cx - 72, cy + 34), (cx - 132, cy + 34)], fill=(228, 234, 242))
        d.polygon([(cx + 168, cy - 34), (cx + 72, cy - 34), (cx + 72, cy + 34), (cx + 132, cy + 34)], fill=(228, 234, 242))
        for y in (-16, 0, 16):
            d.line([(cx - 156, cy + y), (cx - 82, cy + y)], fill=(28, 32, 38), width=5)
            d.line([(cx + 82, cy + y), (cx + 156, cy + y)], fill=(28, 32, 38), width=5)
        d.ellipse([cx - 78, cy - 78, cx + 78, cy + 78], fill=(16, 18, 22), outline=(232, 238, 246), width=12)
        d.text((cx, cy), "MINI", font=F_B(50), fill=(246, 248, 252), anchor="mm")
        return im

    if kind == "HONDA_R":
        im, d, cx, cy = _emblem_base(bg=(206, 22, 22), ring=(232, 238, 246))
        d.rounded_rectangle([cx - 118, cy - 104, cx + 118, cy + 104], radius=44, fill=(214, 24, 24), outline=(242, 246, 250), width=14)
        # Iconic tapered Honda H
        d.polygon([(cx - 78, cy - 76), (cx - 42, cy - 76), (cx - 32, cy - 16), (cx + 32, cy - 16), (cx + 42, cy - 76), (cx + 78, cy - 76), (cx + 58, cy + 76), (cx + 26, cy + 76), (cx + 24, cy + 16), (cx - 24, cy + 16), (cx - 26, cy + 76), (cx - 58, cy + 76)], fill=(246, 248, 252))
        return im

    if kind == "JAGUAR":
        im, d, cx, cy = _emblem_base(bg=(18, 52, 38), ring=(224, 230, 238))
        d.ellipse([78, 78, S - 78, S - 78], fill=(18, 22, 26), outline=(228, 234, 242), width=12)
        d.text((cx, cy - 30), "XJ220", font=F_B(62), fill=(232, 238, 244), anchor="mm")
        d.text((cx, cy + 46), "JAGUAR", font=F_GEO(46), fill=(212, 182, 92), anchor="mm")
        return im

    if kind == "LOTUS":
        im, d, cx, cy = _emblem_base(bg=(242, 206, 26), ring=(224, 230, 238))
        d.polygon([(cx - 122, cy - 30), (cx + 122, cy - 30), (cx + 72, cy + 114), (cx - 72, cy + 114)], fill=(14, 92, 50))
        d.ellipse([cx - 134, cy - 134, cx + 134, cy + 134], outline=(14, 92, 50), width=14)
        d.text((cx, cy - 60), "ACBC", font=F_B(52), fill=(20, 24, 22), anchor="mm")
        d.text((cx, cy + 42), "LOTUS", font=F_B(56), fill=(244, 212, 36), anchor="mm")
        return im

    if kind == "ASTON":
        im, d, cx, cy = _emblem_base(bg=(16, 48, 36), ring=(228, 234, 242))
        d.polygon([(cx - 178, cy - 32), (cx + 178, cy - 32), (cx + 132, cy + 56), (cx - 132, cy + 56)], fill=(238, 242, 248), outline=(36, 42, 48), width=8)
        for y in (-10, 12, 34):
            d.line([(cx - 150, cy + y), (cx + 150, cy + y)], fill=(48, 54, 62), width=4)
        d.rectangle([cx - 88, cy - 28, cx + 88, cy + 18], fill=(14, 68, 46))
        d.text((cx, cy - 4), "R-9", font=F_B(44), fill=(246, 248, 252), anchor="mm")
        return im

    if kind == "KOENIGSEGG":
        im, d, cx, cy = _emblem_base(bg=(24, 24, 28), ring=(214, 220, 228))
        sh = [(cx - 110, cy - 132), (cx + 110, cy - 132), (cx + 104, cy + 36), (cx, cy + 154), (cx - 104, cy + 36)]
        d.polygon(sh, fill=(214, 30, 28), outline=(238, 206, 84), width=12)
        for i in range(4):
            for j in range(5):
                if (i + j) % 2 == 0:
                    bx, by = cx - 90 + i * 45, cy - 112 + j * 42
                    d.rectangle([bx, by, bx + 42, by + 39], fill=(242, 206, 36))
        return im

    if kind == "ALFA_SPIDER":
        im, d, cx, cy = _emblem_base(bg=(16, 48, 36), ring=(226, 202, 114))
        d.pieslice([82, 82, S - 82, S - 82], 90, 270, fill=(246, 246, 248))
        d.rectangle([cx - 62, 86, cx - 26, S - 86], fill=(210, 28, 28))
        d.rectangle([cx - 138, cy - 18, cx, cy + 18], fill=(210, 28, 28))
        d.pieslice([82, 82, S - 82, S - 82], -90, 90, fill=(28, 128, 214))
        # classic green serpent silhouette
        d.line([(cx + 38, cy - 72), (cx + 88, cy - 32), (cx + 32, cy + 16), (cx + 84, cy + 68)], fill=(38, 168, 72), width=22)
        d.ellipse([82, 82, S - 82, S - 82], outline=(230, 204, 112), width=12)
        return im

    # MOTORSPORT generic racing crest
    im, d, cx, cy = _emblem_base(bg=(18, 22, 28), ring=(214, 220, 228))
    d.ellipse([82, 82, S - 82, S - 82], fill=(22, 26, 34), outline=(236, 44, 34), width=14)
    d.polygon([(cx - 90, cy - 52), (cx - 42, cy - 52), (cx + 12, cy + 52), (cx - 36, cy + 52)], fill=(242, 198, 28))
    d.polygon([(cx - 20, cy - 52), (cx + 28, cy - 52), (cx + 82, cy + 52), (cx + 34, cy + 52)], fill=(228, 38, 32))
    d.polygon([(cx + 50, cy - 52), (cx + 98, cy - 52), (cx + 122, cy), (cx + 76, cy)], fill=(38, 146, 236))
    return im


def main():
    atlas = Image.new("RGB", (ATLAS_HI, ATLAS_HI), (24, 26, 30))

    def put(col, row, im):
        atlas.paste(im, (col * S, row * S))

    # Row 0: Primary materials
    put(0, 0, _tile_alcantara((34, 37, 43), seed=1, stitch=True, stitch_col=(108, 114, 124)))
    put(1, 0, _tile_leather_perf((28, 31, 37), seed=2))
    put(2, 0, _tile_leather_classic((24, 26, 30), seed=3))
    put(3, 0, _tile_wood_mahogany(seed=4))
    put(4, 0, _tile_carbon(red_stitch=False))
    put(5, 0, _tile_alu_brushed((198, 206, 216), contrast=18.0, seed=5))
    put(6, 0, _tile_alu_brushed((58, 64, 74), contrast=10.0, seed=6))
    put(7, 0, _tile_chrome())

    # Row 1: VW vinyl & motorsport 12-o'clock bands
    put(0, 1, _tile_vinyl_vw())
    put(1, 1, _tile_band((238, 194, 24), seed=11))
    put(2, 1, _tile_band((214, 34, 28), seed=12))
    put(3, 1, _tile_band((24, 102, 214), seed=13))
    put(4, 1, _tile_band((34, 37, 43), [(36, 160, 232), (22, 58, 140), (216, 32, 38)], seed=14))
    put(5, 1, _tile_band((240, 242, 245), [(22, 42, 98), (74, 164, 224), (218, 32, 32), (74, 164, 224), (22, 42, 98)], seed=15))
    put(6, 1, _tile_band((240, 242, 245), [(22, 44, 106), (34, 166, 224), (242, 204, 28), (218, 32, 32)], seed=16))
    put(7, 1, _tile_band((42, 44, 48), [(54, 56, 62), (122, 114, 110), (214, 30, 30)], seed=17))

    # Row 2: Controls & paddles
    put(0, 2, _tile_button((224, 36, 28), "PIT"))
    put(1, 2, _tile_button((244, 196, 24), "FLSH", txt_col=(20, 22, 26)))
    put(2, 2, _tile_button((28, 120, 236), "RAD"))
    put(3, 2, _tile_button((32, 198, 88), "N", txt_col=(14, 24, 18)))
    put(4, 2, _tile_button((242, 116, 22), "MAP"))
    put(5, 2, _tile_button((232, 236, 242), "WIP", txt_col=(22, 26, 32)))
    put(6, 2, _tile_rotary())
    put(7, 2, _tile_paddle())

    # Rows 3-6: 28 Emblems + detail tiles
    emblems = [
        (0, 3, "PORSCHE"), (1, 3, "FERRARI"), (2, 3, "MERCEDES"), (3, 3, "AUDI"),
        (4, 3, "BMW"), (5, 3, "FORD_OVAL"), (6, 3, "MUSTANG"), (7, 3, "CORVETTE"),
        (0, 4, "MASERATI"), (1, 4, "LOLA"), (2, 4, "VW_WOLFSBURG"), (3, 4, "VW_ROUNDEL"),
        (4, 4, "LANCIA"), (5, 4, "SUBARU"), (6, 4, "MITSUBISHI"), (7, 4, "TOYOTA"),
        (0, 5, "PEUGEOT"), (1, 5, "RENAULT"), (2, 5, "ALPINE"), (3, 5, "ABARTH"),
        (4, 5, "MINI"), (5, 5, "HONDA_R"), (6, 5, "JAGUAR"), (7, 5, "LOTUS"),
        (0, 6, "ASTON"), (1, 6, "KOENIGSEGG"), (2, 6, "ALFA_SPIDER"), (3, 6, "MOTORSPORT"),
    ]
    for c, r, kind in emblems:
        put(c, r, _draw_emblem(kind))

    put(4, 6, _tile_carbon(red_stitch=True))
    put(5, 6, _tile_band((238, 194, 24), seed=65))  # yellow guard / bezel
    put(6, 6, _tile_hex_bolt())
    put(7, 6, _tile_gaiter())

    # Row 7: Extra suede/tan/vintage leather swatches for variety
    put(0, 7, _tile_alcantara((62, 66, 74), seed=70, stitch=True, stitch_col=(236, 196, 36)))  # grey suede + yellow stitch
    put(1, 7, _tile_alcantara((36, 46, 64), seed=71, stitch=True, stitch_col=(220, 42, 34)))  # deep navy suede + red stitch
    put(2, 7, _tile_leather_classic((68, 42, 24), seed=72))  # saddle tan leather
    put(3, 7, _tile_alu_brushed((216, 192, 118), contrast=14.0, seed=73))  # brushed brass/gold anodized
    put(4, 7, _tile_alu_brushed((204, 34, 28), contrast=10.0, seed=74))    # red anodized
    put(5, 7, _tile_alu_brushed((28, 96, 206), contrast=10.0, seed=75))    # blue anodized
    put(6, 7, _tile_alcantara((22, 24, 28), seed=76, stitch=True, stitch_col=(222, 38, 32)))  # black suede + red stitch
    put(7, 7, _tile_alu_brushed((124, 130, 140), contrast=12.0, seed=77))  # satin gunmetal

    # Downsample 2x supersampled 4096 -> 2048 crisp anti-aliased WebP
    final = atlas.resize((ATLAS_LO, ATLAS_LO), Image.Resampling.LANCZOS)
    final.save(OUT_PATH, "WEBP", quality=88, method=6)
    kb = os.path.getsize(OUT_PATH) / 1024.0
    print(f"Saved {OUT_PATH} ({final.size[0]}x{final.size[1]}, {kb:.1f} KB)")


if __name__ == "__main__":
    main()
