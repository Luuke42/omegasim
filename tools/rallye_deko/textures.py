#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Procedural PBR texture atlas generator (Albedo, Normal, ORM, Emissive) for OmegaSim Infinite Rallye AAA landmarks.

Produces 512x512 2x2 atlases with 6px bleed margins per tile to prevent mipmap bleeding.
All textures are 100% procedurally synthesized with NumPy + Pillow (zero external assets).
"""
import math
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont


def _value_noise(h, w, scale_y, scale_x, seed):
    rng = np.random.default_rng(seed)
    gy = max(2, int(round(h / scale_y)))
    gx = max(2, int(round(w / scale_x)))
    grid = rng.random((gy, gx), dtype=np.float32)
    yy = np.linspace(0, gy, h, endpoint=False, dtype=np.float32)
    xx = np.linspace(0, gx, w, endpoint=False, dtype=np.float32)
    iy0 = np.floor(yy).astype(np.int32) % gy
    ix0 = np.floor(xx).astype(np.int32) % gx
    iy1 = (iy0 + 1) % gy
    ix1 = (ix0 + 1) % gx
    fy = (yy - np.floor(yy))[:, None]
    fx = (xx - np.floor(xx))[None, :]
    fy = fy * fy * (3.0 - 2.0 * fy)
    fx = fx * fx * (3.0 - 2.0 * fx)
    a = grid[iy0[:, None], ix0[None, :]]
    b = grid[iy0[:, None], ix1[None, :]]
    c = grid[iy1[:, None], ix0[None, :]]
    d = grid[iy1[:, None], ix1[None, :]]
    return a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d * fx * fy


def _fbm(h, w, base_scale, seed, octaves=4):
    acc = np.zeros((h, w), dtype=np.float32)
    amp = 0.5
    tot = 0.0
    sc = float(base_scale)
    for o in range(octaves):
        acc += amp * _value_noise(h, w, max(2.0, sc), max(2.0, sc), seed + o * 97)
        tot += amp
        amp *= 0.5
        sc *= 0.5
    return acc / max(1e-6, tot)


def _height_to_normal(height, strength=3.5):
    """Sobel-style normal map from scalar height [0..1] -> uint8 RGB (OpenGL +Y up)."""
    h = height.astype(np.float32)
    dx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * 0.5 * strength
    dy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * 0.5 * strength
    nx = -dx
    ny = dy  # image Y goes down, glTF normal +Y goes up
    nz = np.ones_like(h)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    rgb = np.stack([(nx * inv * 0.5 + 0.5), (ny * inv * 0.5 + 0.5), (nz * inv * 0.5 + 0.5)], axis=-1)
    return np.clip(rgb * 255.0, 0, 255).astype(np.uint8)


def _new_atlas(sz=512):
    alb = np.full((sz, sz, 3), 128, dtype=np.float32)
    hgt = np.full((sz, sz), 0.5, dtype=np.float32)
    rgh = np.full((sz, sz), 0.78, dtype=np.float32)
    met = np.zeros((sz, sz), dtype=np.float32)
    ao = np.ones((sz, sz), dtype=np.float32)
    emi = np.zeros((sz, sz, 3), dtype=np.float32)
    return {"alb": alb, "hgt": hgt, "rgh": rgh, "met": met, "ao": ao, "emi": emi, "sz": sz}


def _place_tile(atlas, col, row, alb_t, hgt_t, rgh_t, met_t=None, ao_t=None, emi_t=None):
    sz = atlas["sz"]
    half = sz // 2
    y0, y1 = row * half, (row + 1) * half
    x0, x1 = col * half, (col + 1) * half
    atlas["alb"][y0:y1, x0:x1] = alb_t
    atlas["hgt"][y0:y1, x0:x1] = hgt_t
    atlas["rgh"][y0:y1, x0:x1] = rgh_t
    if met_t is not None:
        atlas["met"][y0:y1, x0:x1] = met_t
    if ao_t is not None:
        atlas["ao"][y0:y1, x0:x1] = ao_t
    if emi_t is not None:
        atlas["emi"][y0:y1, x0:x1] = emi_t


def _save_atlas(atlas, out_dir, prefix, normal_strength=3.2):
    os.makedirs(out_dir, exist_ok=True)
    alb_img = Image.fromarray(np.clip(atlas["alb"], 0, 255).astype(np.uint8), "RGB")
    nrm_img = Image.fromarray(_height_to_normal(atlas["hgt"], strength=normal_strength), "RGB")
    orm = np.stack([
        np.clip(atlas["ao"] * 255.0, 0, 255),
        np.clip(atlas["rgh"] * 255.0, 0, 255),
        np.clip(atlas["met"] * 255.0, 0, 255),
    ], axis=-1).astype(np.uint8)
    orm_img = Image.fromarray(orm, "RGB")

    paths = {
        "alb": os.path.join(out_dir, f"{prefix}_alb.jpg"),
        "nrm": os.path.join(out_dir, f"{prefix}_nrm.jpg"),
        "orm": os.path.join(out_dir, f"{prefix}_orm.jpg"),
        "emi": None,
    }
    alb_img.save(paths["alb"], quality=84, optimize=True)
    nrm_img.save(paths["nrm"], quality=84, optimize=True)
    orm_img.save(paths["orm"], quality=82, optimize=True)
    if float(np.max(atlas["emi"])) > 2.0:
        emi_img = Image.fromarray(np.clip(atlas["emi"], 0, 255).astype(np.uint8), "RGB")
        paths["emi"] = os.path.join(out_dir, f"{prefix}_emi.jpg")
        emi_img.save(paths["emi"], quality=82, optimize=True)
    return paths


# ---- Reusable Material Tile Generators (256x256) ----

def _tile_stone_masonry(n=256, base_col=(118, 114, 108), mortar_col=(168, 162, 150), rows=8, cols=4, seed=11, moss=0.14):
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    row_h = n / float(rows)
    col_w = n / float(cols)
    f_noise = _fbm(n, n, 24, seed + 1, 4)
    g_noise = _fbm(n, n, 7, seed + 2, 3)

    # Organic wobble on mortar seams
    yw = (yy + (f_noise - 0.5) * 3.8) % n
    r_idx = np.floor(yw / row_h).astype(np.int32)
    stagger = ((r_idx % 2) * 0.5 + (r_idx % 3) * 0.13) * col_w
    xw = (xx + stagger + (f_noise - 0.5) * 4.2) % n
    c_idx = np.floor(xw / col_w).astype(np.int32)

    ry = (yw % row_h) / row_h
    rx = (xw % col_w) / col_w
    edge_y = np.minimum(ry, 1.0 - ry) * row_h
    edge_x = np.minimum(rx, 1.0 - rx) * col_w
    edge = np.minimum(edge_x, edge_y)

    mortar = 1.0 - np.clip((edge - 1.3) / 2.2, 0.0, 1.0)
    bevel = np.clip((edge - 1.3) / 5.5, 0.0, 1.0)

    block_hash = ((r_idx.astype(np.int64) * 73856093) ^ (c_idx.astype(np.int64) * 19349663) ^ ((seed & 0x7FFF) * 83492791)) & 0xFFFF
    tone = 0.80 + 0.38 * ((block_hash % 257) / 256.0)
    warm = ((block_hash // 257) % 100) / 100.0 - 0.5

    alb = np.zeros((n, n, 3), dtype=np.float32)
    for k in range(3):
        shift = (14.0 if k == 0 else 4.0 if k == 1 else -10.0) * warm
        stone_c = (base_col[k] + shift) * tone * (0.82 + 0.34 * f_noise + 0.16 * (g_noise - 0.5))
        alb[..., k] = stone_c * (1.0 - mortar) + (mortar_col[k] * (0.88 + 0.20 * g_noise)) * mortar

    if moss > 0.01:
        moss_mask = np.clip((f_noise - 0.56) * 3.8, 0.0, 1.0) * (0.35 + 0.65 * mortar) * moss
        alb[..., 0] = alb[..., 0] * (1 - moss_mask) + 54.0 * moss_mask
        alb[..., 1] = alb[..., 1] * (1 - moss_mask) + 78.0 * moss_mask
        alb[..., 2] = alb[..., 2] * (1 - moss_mask) + 36.0 * moss_mask

    hgt = (0.18 + 0.58 * bevel + 0.22 * g_noise) * (1.0 - mortar) + (0.08 + 0.08 * g_noise) * mortar
    rgh = np.clip(0.76 + 0.16 * (1.0 - g_noise) + 0.10 * mortar, 0.45, 0.96)
    ao = np.clip(0.62 + 0.38 * (1.0 - mortar * 0.72) * (0.85 + 0.15 * bevel), 0.45, 1.0)
    return alb, hgt, rgh, ao


def _tile_wood_planks(n=256, base_col=(142, 92, 52), planks=8, vertical=False, seed=21, weather=0.22):
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    u, v = (xx, yy) if vertical else (yy, xx)
    pw = n / float(planks)
    p_idx = np.floor(u / pw).astype(np.int32)
    pu = (u % pw) / pw
    seam = 1.0 - np.clip((np.minimum(pu, 1.0 - pu) * pw - 0.9) / 1.8, 0.0, 1.0)

    grain = _value_noise(n, n, 4.0 if not vertical else 44.0, 44.0 if not vertical else 4.0, seed + 3)
    fine = _value_noise(n, n, 2.0 if not vertical else 20.0, 20.0 if not vertical else 2.0, seed + 7)
    ring = 0.5 + 0.5 * np.sin((u * 0.45 + grain * 6.5) * 1.4)

    p_hash = ((p_idx.astype(np.int64) * 9187 + seed * 313) & 0xFF) / 255.0
    p_tone = 0.84 + 0.30 * p_hash
    dark = 0.78 + 0.24 * ring + 0.18 * (fine - 0.5)

    alb = np.zeros((n, n, 3), dtype=np.float32)
    for k in range(3):
        c = base_col[k] * p_tone * dark
        if weather > 0:
            w_m = np.clip((v / n - 0.65) * 2.5, 0.0, 1.0) * weather
            c = c * (1.0 - w_m) + (base_col[k] * 0.55 + 32.0) * w_m
        alb[..., k] = c * (1.0 - 0.65 * seam)

    hgt = (0.62 + 0.22 * ring + 0.14 * fine) * (1.0 - seam) + 0.08 * seam
    rgh = np.clip(0.72 + 0.18 * (1.0 - ring) + 0.12 * seam, 0.45, 0.95)
    ao = np.clip(1.0 - 0.48 * seam, 0.48, 1.0)
    return alb, hgt, rgh, ao


def _tile_slate_shingles(n=256, base_col=(66, 70, 76), rows=10, cols=8, seed=31):
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    rh, cw = n / float(rows), n / float(cols)
    r_idx = np.floor(yy / rh).astype(np.int32)
    xw = (xx + (r_idx % 2) * (cw * 0.5)) % n
    c_idx = np.floor(xw / cw).astype(np.int32)
    ry = (yy % rh) / rh
    rx = (xw % cw) / cw
    fn = _fbm(n, n, 18, seed, 3)

    gap_x = 1.0 - np.clip((np.minimum(rx, 1.0 - rx) * cw - 0.7) / 1.4, 0.0, 1.0)
    lap_y = np.clip(1.0 - (1.0 - ry) * 6.5, 0.0, 1.0)
    sh_hash = (((r_idx.astype(np.int64) * 3571) ^ (c_idx.astype(np.int64) * 8191) ^ seed) & 0xFF) / 255.0
    tone = 0.80 + 0.38 * sh_hash

    alb = np.zeros((n, n, 3), dtype=np.float32)
    for k in range(3):
        alb[..., k] = base_col[k] * tone * (0.86 + 0.24 * fn) * (1.0 - 0.32 * lap_y) * (1.0 - 0.45 * gap_x)
    # Subtle snow/frost dust or lichen on slate
    speck = np.clip((fn - 0.68) * 3.5, 0.0, 1.0) * 0.20
    alb[..., 0] = alb[..., 0] * (1 - speck) + 92 * speck
    alb[..., 1] = alb[..., 1] * (1 - speck) + 104 * speck
    alb[..., 2] = alb[..., 2] * (1 - speck) + 84 * speck

    hgt = (0.28 + 0.58 * ry + 0.12 * fn) * (1.0 - 0.75 * gap_x)
    rgh = np.clip(0.58 + 0.22 * (1.0 - fn) + 0.18 * gap_x, 0.38, 0.94)
    ao = np.clip(1.0 - 0.35 * lap_y - 0.30 * gap_x, 0.45, 1.0)
    return alb, hgt, rgh, ao


def _tile_terracotta_tiles(n=256, rows=8, cols=10, seed=41):
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    rh, cw = n / float(rows), n / float(cols)
    r_idx = np.floor(yy / rh).astype(np.int32)
    c_idx = np.floor(xx / cw).astype(np.int32)
    ry = (yy % rh) / rh
    rx = (xx % cw) / cw
    fn = _fbm(n, n, 22, seed, 3)

    arch = np.sin(rx * math.pi)
    lap = np.clip(1.0 - (1.0 - ry) * 7.0, 0.0, 1.0)
    th = (((r_idx.astype(np.int64) * 4099) ^ (c_idx.astype(np.int64) * 1777) ^ seed) & 0xFF) / 255.0

    r_col = 166.0 + 36.0 * (th - 0.5) + 18.0 * (fn - 0.5)
    g_col = 86.0 + 22.0 * (th - 0.5) + 10.0 * (fn - 0.5)
    b_col = 54.0 + 14.0 * (th - 0.5) + 8.0 * (fn - 0.5)

    shade = (0.72 + 0.32 * arch) * (1.0 - 0.38 * lap)
    alb = np.stack([r_col * shade, g_col * shade, b_col * shade], axis=-1)
    hgt = 0.16 + 0.56 * arch + 0.24 * ry
    rgh = np.clip(0.68 + 0.18 * (1.0 - arch) + 0.12 * fn, 0.48, 0.94)
    ao = np.clip(0.65 + 0.35 * arch - 0.28 * lap, 0.42, 1.0)
    return alb, hgt, rgh, ao


def _tile_plaster(n=256, base_col=(214, 176, 134), seed=51):
    f1 = _fbm(n, n, 36, seed, 4)
    f2 = _fbm(n, n, 9, seed + 19, 3)
    yy = np.linspace(0, 1, n, dtype=np.float32)[:, None]
    damp = np.clip((yy - 0.72) / 0.28, 0.0, 1.0) * 0.22
    alb = np.zeros((n, n, 3), dtype=np.float32)
    for k in range(3):
        alb[..., k] = base_col[k] * (0.87 + 0.20 * f1 + 0.09 * (f2 - 0.5)) * (1.0 - damp)
    hgt = 0.45 + 0.30 * f1 + 0.20 * f2
    rgh = np.clip(0.78 + 0.14 * f2, 0.62, 0.96)
    ao = np.clip(1.0 - damp * 0.6, 0.78, 1.0)
    return alb, hgt, rgh, ao


def _tile_corrugated_roof(n=256, base_col=(112, 118, 124), seed=61):
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    fn = _fbm(n, n, 24, seed, 4)
    wave = 0.5 + 0.5 * np.sin(xx * (2.0 * math.pi * 16.0 / n))
    seam_y = 1.0 - np.clip((np.abs((yy % 64.0) - 32.0) - 30.5) / 1.5, 0.0, 1.0)
    rust = np.clip((fn - 0.56) * 3.4, 0.0, 1.0) * (0.45 + 0.55 * (1.0 - wave))

    alb = np.zeros((n, n, 3), dtype=np.float32)
    rust_col = (132.0, 68.0, 38.0)
    for k in range(3):
        c = base_col[k] * (0.82 + 0.24 * wave + 0.14 * (fn - 0.5))
        alb[..., k] = (c * (1.0 - rust) + rust_col[k] * rust) * (1.0 - 0.25 * seam_y)
    hgt = 0.22 + 0.64 * wave + 0.10 * fn - 0.15 * seam_y
    rgh = np.clip(0.36 + 0.44 * rust + 0.16 * (1.0 - wave), 0.24, 0.92)
    met = np.clip(0.74 * (1.0 - rust * 0.85), 0.05, 0.82)
    ao = np.clip(0.78 + 0.22 * wave - 0.20 * seam_y, 0.50, 1.0)
    return alb, hgt, rgh, met, ao


def _tile_window_and_shutter(n=256, shutter_col=(48, 92, 62), glow_col=(255, 188, 98), frame_col=(218, 212, 200)):
    """Left half (u 0..0.5): mullioned window with subtle warm interior glow; Right half (u 0.5..1): louvered shutter."""
    alb = np.zeros((n, n, 3), dtype=np.float32)
    hgt = np.full((n, n), 0.5, dtype=np.float32)
    rgh = np.full((n, n), 0.65, dtype=np.float32)
    met = np.zeros((n, n), dtype=np.float32)
    ao = np.ones((n, n), dtype=np.float32)
    emi = np.zeros((n, n, 3), dtype=np.float32)

    half = n // 2
    # Left half: recessed window glass + cross mullions
    yy, xx = np.mgrid[0:n, 0:half].astype(np.float32)
    u = xx / float(half)
    v = yy / float(n)
    # Dark interior glass with warm curtain gradient
    curt = np.clip(1.0 - np.abs(u - 0.5) * 1.4, 0.0, 1.0) * (0.45 + 0.55 * v)
    alb[:, :half, 0] = 28.0 + 48.0 * curt
    alb[:, :half, 1] = 36.0 + 38.0 * curt
    alb[:, :half, 2] = 48.0 + 18.0 * curt
    rgh[:, :half] = 0.12
    hgt[:, :half] = 0.22
    # Warm emissive interior glow (stronger at evening/night in shader)
    gmask = np.clip(1.0 - ((u - 0.5) ** 2 * 3.0 + (v - 0.55) ** 2 * 2.2), 0.15, 1.0)
    for k in range(3):
        emi[:, :half, k] = glow_col[k] * gmask * 0.62

    # Window outer frame & central cross mullions
    frame = (u < 0.11) | (u > 0.89) | (v < 0.08) | (v > 0.92) | (np.abs(u - 0.5) < 0.055) | (np.abs(v - 0.50) < 0.04)
    for k in range(3):
        alb[:, :half, k] = np.where(frame, frame_col[k], alb[:, :half, k])
        emi[:, :half, k] = np.where(frame, 0.0, emi[:, :half, k])
    hgt[:, :half] = np.where(frame, 0.82, hgt[:, :half])
    rgh[:, :half] = np.where(frame, 0.58, rgh[:, :half])
    ao[:, :half] = np.where(frame, 0.95, 0.72)

    # Right half: louvered wooden shutter slats
    y2, x2 = np.mgrid[0:n, 0:half].astype(np.float32)
    u2 = x2 / float(half)
    v2 = y2 / float(n)
    fn = _fbm(n, half, 14, 83, 3)
    slat = 0.5 + 0.5 * np.sin(v2 * math.pi * 24.0)
    border = (u2 < 0.14) | (u2 > 0.86) | (v2 < 0.09) | (v2 > 0.91) | (np.abs(v2 - 0.5) < 0.045)
    for k in range(3):
        sl_c = shutter_col[k] * (0.72 + 0.34 * slat + 0.12 * (fn - 0.5))
        br_c = shutter_col[k] * (0.94 + 0.14 * (fn - 0.5))
        alb[:, half:, k] = np.where(border, br_c, sl_c)
    hgt[:, half:] = np.where(border, 0.80, 0.35 + 0.36 * slat)
    rgh[:, half:] = 0.68
    ao[:, half:] = np.where(border, 0.96, 0.66 + 0.30 * slat)
    return alb, hgt, rgh, met, ao, emi


def build_all_textures(tex_dir):
    """Generates all 6 PBR atlas sets and returns a dict mapping asset_id -> {alb, nrm, orm, emi} paths."""
    out = {}

    # 1. ALPENHAUS (Alpine Chalet)
    A = _new_atlas(512)
    s_alb, s_hgt, s_rgh, s_ao = _tile_stone_masonry(256, (108, 112, 118), (162, 158, 150), rows=8, cols=4, seed=101, moss=0.10)
    _place_tile(A, 0, 0, s_alb, s_hgt, s_rgh, ao_t=s_ao)
    w_alb, w_hgt, w_rgh, w_ao = _tile_wood_planks(256, (148, 96, 52), planks=9, vertical=False, seed=102, weather=0.20)
    _place_tile(A, 1, 0, w_alb, w_hgt, w_rgh, ao_t=w_ao)
    r_alb, r_hgt, r_rgh, r_ao = _tile_slate_shingles(256, (62, 67, 75), rows=10, cols=8, seed=103)
    _place_tile(A, 0, 1, r_alb, r_hgt, r_rgh, ao_t=r_ao)
    ws_alb, ws_hgt, ws_rgh, ws_met, ws_ao, ws_emi = _tile_window_and_shutter(256, shutter_col=(44, 88, 56), glow_col=(255, 192, 102))
    _place_tile(A, 1, 1, ws_alb, ws_hgt, ws_rgh, met_t=ws_met, ao_t=ws_ao, emi_t=ws_emi)
    out["alpenhaus"] = _save_atlas(A, tex_dir, "alpenhaus", normal_strength=3.6)

    # 2. SCHEUNE (Weathered Timber Barn)
    A = _new_atlas(512)
    w_alb, w_hgt, w_rgh, w_ao = _tile_wood_planks(256, (124, 92, 62), planks=12, vertical=True, seed=201, weather=0.32)
    _place_tile(A, 0, 0, w_alb, w_hgt, w_rgh, ao_t=w_ao)
    # T10: Top half stone foundation, bottom half dark weathered structural oak beams!
    s_alb, s_hgt, s_rgh, s_ao = _tile_stone_masonry(256, (108, 104, 96), (150, 144, 132), rows=8, cols=4, seed=202, moss=0.22)
    tb_alb, tb_hgt, tb_rgh, tb_ao = _tile_wood_planks(256, (72, 50, 34), planks=6, vertical=False, seed=209, weather=0.15)
    s_alb[128:, :, :] = tb_alb[128:, :, :]
    s_hgt[128:, :] = tb_hgt[128:, :]
    s_rgh[128:, :] = tb_rgh[128:, :]
    s_ao[128:, :] = tb_ao[128:, :]
    _place_tile(A, 1, 0, s_alb, s_hgt, s_rgh, ao_t=s_ao)
    c_alb, c_hgt, c_rgh, c_met, c_ao = _tile_corrugated_roof(256, (108, 114, 120), seed=203)
    _place_tile(A, 0, 1, c_alb, c_hgt, c_rgh, met_t=c_met, ao_t=c_ao)
    # T11: Left half barn red planks, right half dark interior & stable window
    d_alb, d_hgt, d_rgh, d_ao = _tile_wood_planks(256, (144, 46, 34), planks=8, vertical=True, seed=204, weather=0.18)
    d_alb[:, 128:, :] = 18.0
    d_hgt[:, 128:] = 0.25
    d_rgh[:, 128:] = 0.92
    _place_tile(A, 1, 1, d_alb, d_hgt, d_rgh, ao_t=d_ao)
    out["scheune"] = _save_atlas(A, tex_dir, "scheune", normal_strength=3.8)

    # 3. MITTELMEER (Mediterranean Village House)
    A = _new_atlas(512)
    p_alb, p_hgt, p_rgh, p_ao = _tile_plaster(256, (216, 174, 128), seed=301)
    _place_tile(A, 0, 0, p_alb, p_hgt, p_rgh, ao_t=p_ao)
    s_alb, s_hgt, s_rgh, s_ao = _tile_stone_masonry(256, (176, 158, 130), (206, 194, 170), rows=8, cols=4, seed=302, moss=0.05)
    _place_tile(A, 1, 0, s_alb, s_hgt, s_rgh, ao_t=s_ao)
    t_alb, t_hgt, t_rgh, t_ao = _tile_terracotta_tiles(256, rows=8, cols=10, seed=303)
    _place_tile(A, 0, 1, t_alb, t_hgt, t_rgh, ao_t=t_ao)
    ws_alb, ws_hgt, ws_rgh, ws_met, ws_ao, ws_emi = _tile_window_and_shutter(256, shutter_col=(68, 108, 102), glow_col=(255, 184, 96), frame_col=(230, 222, 206))
    _place_tile(A, 1, 1, ws_alb, ws_hgt, ws_rgh, met_t=ws_met, ao_t=ws_ao, emi_t=ws_emi)
    out["mittelmeer"] = _save_atlas(A, tex_dir, "mittelmeer", normal_strength=3.5)

    # 4. BRUECKE_HOLZ (Timber & Stone Bridge Module)
    A = _new_atlas(512)
    s_alb, s_hgt, s_rgh, s_ao = _tile_stone_masonry(256, (124, 120, 112), (160, 154, 144), rows=7, cols=4, seed=401, moss=0.20)
    _place_tile(A, 0, 0, s_alb, s_hgt, s_rgh, ao_t=s_ao)
    w_alb, w_hgt, w_rgh, w_ao = _tile_wood_planks(256, (118, 86, 56), planks=6, vertical=False, seed=402, weather=0.28)
    _place_tile(A, 1, 0, w_alb, w_hgt, w_rgh, ao_t=w_ao)
    d_alb, d_hgt, d_rgh, d_ao = _tile_wood_planks(256, (104, 78, 52), planks=8, vertical=False, seed=403, weather=0.32)
    _place_tile(A, 0, 1, d_alb, d_hgt, d_rgh, ao_t=d_ao)
    # Tile (1,1): left half dark bolted steel gusset, right half red/white chevron hazard marker
    m_alb = np.full((256, 256, 3), 58.0, dtype=np.float32)
    m_hgt = np.full((256, 256), 0.5, dtype=np.float32)
    m_rgh = np.full((256, 256), 0.42, dtype=np.float32)
    m_met = np.full((256, 256), 0.85, dtype=np.float32)
    fn = _fbm(256, 128, 16, 404, 3)
    for k in range(3):
        m_alb[:, :128, k] = (54.0 + 22.0 * fn)
    # Bolts on steel plate
    yy, xx = np.mgrid[0:256, 0:128].astype(np.float32)
    for by in (48, 128, 208):
        for bx in (36, 92):
            dist = np.hypot(xx - bx, yy - by)
            bolt = np.clip(1.0 - (dist - 7.0) / 3.0, 0.0, 1.0)
            m_hgt[:, :128] = np.maximum(m_hgt[:, :128], 0.5 + 0.42 * bolt)
            m_alb[:, :128] = m_alb[:, :128] * (1.0 - 0.25 * bolt[..., None]) + 95.0 * bolt[..., None]
    # Right half: diagonal red/white reflective hazard stripes
    y2, x2 = np.mgrid[0:256, 0:128].astype(np.float32)
    stripe = (((x2 + y2) % 48.0) < 24.0)
    m_alb[:, 128:, 0] = np.where(stripe, 224.0, 238.0)
    m_alb[:, 128:, 1] = np.where(stripe, 32.0, 236.0)
    m_alb[:, 128:, 2] = np.where(stripe, 28.0, 230.0)
    m_met[:, 128:] = 0.08
    m_rgh[:, 128:] = 0.30
    _place_tile(A, 1, 1, m_alb, m_hgt, m_rgh, met_t=m_met)
    out["bruecke_holz"] = _save_atlas(A, tex_dir, "bruecke_holz", normal_strength=3.4)

    # 5. BOGEN_SEKTOR (Rally Sector / Time-Control Gantry Arch)
    A = _new_atlas(512)
    # (0,0): Brushed aluminum truss metal
    fn0 = _value_noise(256, 256, 3.0, 48.0, 501)
    al_alb = np.stack([186 + 24 * fn0, 190 + 24 * fn0, 196 + 24 * fn0], axis=-1)
    _place_tile(A, 0, 0, al_alb, 0.45 + 0.16 * fn0, np.full((256, 256), 0.30, np.float32), met_t=np.full((256, 256), 0.88, np.float32))
    # (1,0): Concrete ballast with bottom yellow/black hazard stripe
    fn1 = _fbm(256, 256, 20, 502, 4)
    yy, xx = np.mgrid[0:256, 0:256].astype(np.float32)
    c_alb = np.stack([132 + 34 * fn1, 130 + 34 * fn1, 126 + 34 * fn1], axis=-1)
    haz = yy > 176
    st_h = (((xx + yy) % 36.0) < 18.0)
    c_alb[..., 0] = np.where(haz, np.where(st_h, 234.0, 28.0), c_alb[..., 0])
    c_alb[..., 1] = np.where(haz, np.where(st_h, 186.0, 28.0), c_alb[..., 1])
    c_alb[..., 2] = np.where(haz, np.where(st_h, 24.0, 30.0), c_alb[..., 2])
    _place_tile(A, 1, 0, c_alb, 0.40 + 0.25 * fn1, np.full((256, 256), 0.82, np.float32))
    # (0,1): Rally Timing Arch Banner Graphic (crisp PIL drawing)
    ban = Image.new("RGB", (256, 256), (20, 26, 40))
    dr = ImageDraw.Draw(ban)
    # Racing top/bottom red & amber stripes + checkered side trims
    dr.rectangle([0, 0, 255, 28], fill=(214, 30, 34))
    dr.rectangle([0, 28, 255, 38], fill=(242, 184, 36))
    dr.rectangle([0, 218, 255, 228], fill=(242, 184, 36))
    dr.rectangle([0, 228, 255, 255], fill=(214, 30, 34))
    for cy in range(44, 212, 16):
        for cx in (6, 22, 218, 234):
            if ((cx // 16) + (cy // 16)) % 2 == 0:
                dr.rectangle([cx, cy, cx + 15, cy + 15], fill=(240, 242, 246))
    # Bold geometric letters: draw on wide canvas and squeeze horizontally into 256x256 so it reads naturally on 6.4x1.38m panel!
    try:
        font_lg = ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", 76)
        font_sm = ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", 40)
        font_cl = ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", 44)
        font_fl = ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", 30)
    except Exception:
        font_lg = font_sm = font_cl = font_fl = ImageFont.load_default()
    ban_w = Image.new("RGB", (768, 256), (20, 26, 40))
    drw = ImageDraw.Draw(ban_w)
    drw.rectangle([0, 0, 767, 28], fill=(214, 30, 34))
    drw.rectangle([0, 28, 767, 38], fill=(242, 184, 36))
    drw.rectangle([0, 218, 767, 228], fill=(242, 184, 36))
    drw.rectangle([0, 228, 767, 255], fill=(214, 30, 34))
    for cy in range(44, 212, 20):
        for cx in (12, 32, 716, 736):
            if ((cx // 20) + (cy // 20)) % 2 == 0:
                drw.rectangle([cx, cy, cx + 19, cy + 19], fill=(240, 242, 246))
    drw.text((195, 58), "SECTOR", fill=(248, 248, 250), font=font_lg)
    drw.text((225, 148), "TIME CONTROL", fill=(248, 198, 48), font=font_sm)
    ban = ban_w.resize((256, 256), Image.Resampling.LANCZOS)
    b_arr = np.asarray(ban, dtype=np.float32)
    _place_tile(A, 0, 1, b_arr, np.full((256, 256), 0.52, np.float32), np.full((256, 256), 0.36, np.float32), met_t=np.full((256, 256), 0.12, np.float32))
    # (1,1): Top half LED Timing Clock (emissive!), Bottom half Motorsport Feather Flag
    led = Image.new("RGB", (256, 256), (14, 16, 20))
    led_e = Image.new("RGB", (256, 256), (0, 0, 0))
    dl, dle = ImageDraw.Draw(led), ImageDraw.Draw(led_e)
    dl.rectangle([8, 8, 247, 118], outline=(62, 68, 78), width=4, fill=(10, 12, 16))
    for draw_obj, col in ((dl, (255, 196, 42)), (dle, (255, 186, 36))):
        draw_obj.text((48, 34), "00:00.0", fill=col, font=font_cl)
    # Emissive floodlight lens bar at y=102..114
    dl.rectangle([20, 102, 236, 114], fill=(255, 246, 224))
    dle.rectangle([20, 102, 236, 114], fill=(255, 244, 218))
    # Bottom half: red/white/gold feather flag
    dl.rectangle([0, 128, 255, 255], fill=(214, 30, 34))
    dl.polygon([(0, 128), (110, 128), (60, 255), (0, 255)], fill=(244, 244, 246))
    dl.polygon([(110, 128), (144, 128), (94, 255), (60, 255)], fill=(242, 184, 36))
    dl.text((134, 174), "RALLY", fill=(255, 255, 255), font=font_fl)
    _place_tile(
        A, 1, 1,
        np.asarray(led, dtype=np.float32),
        np.full((256, 256), 0.5, np.float32),
        np.full((256, 256), 0.34, np.float32),
        emi_t=np.asarray(led_e, dtype=np.float32),
    )
    out["bogen_sektor"] = _save_atlas(A, tex_dir, "bogen_sektor", normal_strength=2.2)

    # 6. ZELT_SERVICE (Rally Team Service Canopy Tent)
    A = _new_atlas(512)
    # (0,0): Tensioned motorsport blue/white canopy fabric with subtle weave
    fn_c = _value_noise(256, 256, 4.0, 4.0, 601)
    can = Image.new("RGB", (256, 256), (26, 68, 148))
    dc = ImageDraw.Draw(can)
    dc.rectangle([0, 184, 255, 200], fill=(244, 246, 250))
    dc.rectangle([0, 200, 255, 214], fill=(216, 34, 36))
    dc.rectangle([0, 214, 255, 255], fill=(22, 54, 118))
    c_arr = np.asarray(can, dtype=np.float32) * (0.94 + 0.12 * fn_c[..., None])
    _place_tile(A, 0, 0, c_arr, 0.48 + 0.14 * fn_c, np.full((256, 256), 0.78, np.float32))
    # (1,0): Brushed aluminum frame & dark cast-iron feet
    fn_a = _value_noise(256, 256, 3.0, 36.0, 602)
    a_arr = np.stack([182 + 24 * fn_a, 186 + 24 * fn_a, 192 + 24 * fn_a], axis=-1)
    a_arr[192:, :, :] *= 0.28
    _place_tile(A, 1, 0, a_arr, 0.46 + 0.15 * fn_a, np.full((256, 256), 0.32, np.float32), met_t=np.full((256, 256), 0.86, np.float32))
    # (0,1): Team banner (aspect-corrected for 4.0x1.1m half-wall) & red mechanic tool chest
    tb_top = Image.new("RGB", (512, 128), (238, 240, 244))
    dtt = ImageDraw.Draw(tb_top)
    dtt.rectangle([0, 0, 511, 18], fill=(26, 68, 148))
    dtt.rectangle([0, 108, 511, 127], fill=(216, 34, 36))
    dtt.text((78, 34), "RALLY SERVICE", fill=(22, 48, 110), font=font_cl)
    tb = Image.new("RGB", (256, 256), (238, 240, 244))
    tb.paste(tb_top.resize((256, 128), Image.Resampling.LANCZOS), (0, 0))
    dt = ImageDraw.Draw(tb)
    # Bottom half: red tool chest drawers with silver handles
    dt.rectangle([0, 128, 255, 255], fill=(196, 28, 30))
    for dy in (142, 168, 194, 222):
        dt.rectangle([14, dy, 242, dy + 20], outline=(112, 14, 16), width=2, fill=(210, 34, 36))
        dt.rectangle([86, dy + 6, 170, dy + 11], fill=(218, 224, 232))
    _place_tile(A, 0, 1, np.asarray(tb, dtype=np.float32), np.full((256, 256), 0.5, np.float32), np.full((256, 256), 0.42, np.float32), met_t=np.where(np.mgrid[0:256, 0:256][0] > 128, 0.55, 0.05).astype(np.float32))
    # (1,1): Rally tire rubber tread (left) & gold alloy wheel rim (right)
    wh = np.zeros((256, 256, 3), dtype=np.float32)
    wh_h = np.full((256, 256), 0.5, np.float32)
    wh_r = np.full((256, 256), 0.84, np.float32)
    wh_m = np.zeros((256, 256), np.float32)
    yy, xx = np.mgrid[0:256, 0:128].astype(np.float32)
    tread = ((xx % 20.0) < 12.0) & (((yy + (xx // 20.0) * 10.0) % 24.0) < 15.0)
    wh[:, :128] = np.where(tread[..., None], 44.0, 26.0)
    wh_h[:, :128] = np.where(tread, 0.78, 0.25)
    # Right half: gold brushed rally wheel alloy
    fn_g = _value_noise(256, 128, 12.0, 12.0, 605)
    wh[:, 128:, 0] = 208.0 + 24.0 * fn_g
    wh[:, 128:, 1] = 166.0 + 20.0 * fn_g
    wh[:, 128:, 2] = 56.0 + 14.0 * fn_g
    wh_r[:, 128:] = 0.28
    wh_m[:, 128:] = 0.85
    _place_tile(A, 1, 1, wh, wh_h, wh_r, met_t=wh_m)
    out["zelt_service"] = _save_atlas(A, tex_dir, "zelt_service", normal_strength=2.8)

    return out


if __name__ == "__main__":
    here = os.path.dirname(os.path.abspath(__file__))
    res = build_all_textures(os.path.join(here, "_tex_tmp"))
    for k, v in res.items():
        print(k, {m: os.path.getsize(p) if p else 0 for m, p in v.items()})
