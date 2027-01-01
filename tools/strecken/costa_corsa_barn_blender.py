#!/usr/bin/env python3
# -*- coding: utf-8 -*-
r"""Costa Corsa Filmreferenz Mediterranean Stone Barn — Blender 5.3 Cycles Architect & Placement Generator.

Run via Blender 5.3:
  "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --python tools/strecken/costa_corsa_barn_blender.py

Outputs (strictly scoped to Costa Corsa barn assets):
  - img/strecken/costa_corsa/tex/scheune_albedo.webp   (1024x1024 sRGB PBR Albedo Atlas)
  - img/strecken/costa_corsa/tex/scheune_nrm.webp      (1024x1024 Tangent-Space Normal Map)
  - img/strecken/costa_corsa/tex/scheune_orm.webp      (1024x1024 ORM: R=AO, G=Roughness, B=Metallic)
  - img/strecken/costa_corsa/scheune.bin               (OmegaSim vfModellDaten binary: <8f verts + <H uint16 indices)
  - img/strecken/costa_corsa/scheune.json              (OmegaSim vfModellDaten metadata + PBR + parking slot)
  - img/strecken/costa_corsa/scheunen.json             (5 verified Costa Corsa barn locations, terrain-grounded & collision-audited)
  - Proof renders in scratch/barn_arch_proof/          (2x2 Cycles proof sheet rendered from the actual exported scheune.bin + WebP maps)

Coordinate system (exported scheune.bin):
  Real meters; +X = left, +Y = up, +Z = front (entrance doors facing +Z).
  Centered X=0, Z=0; interior flagstone floor at Y=0.0; battered stone foundation plinth down to Y=-1.80 m.
  Spacious interior parking slot for any 4.6 m classic car at local (0.0, 0.0, -1.0) facing +Z.

100% original OmegaSim procedural geometry & PBR textures — completely brand-free.
"""

import glob
import io
import json
import math
import os
import struct
import sys
import time

import bpy
import bmesh
import numpy as np
from mathutils import Euler, Matrix, Vector
from PIL import Image, ImageDraw, ImageFilter, ImageFont

# ---------------------------------------------------------------------------
# PATHS & CONSTANTS
# ---------------------------------------------------------------------------
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
CC_DIR = os.path.join(REPO, "img", "strecken", "costa_corsa")
TEX_DIR = os.path.join(CC_DIR, "tex")
PROOF_DIR = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e"
    r"\scratch\barn_arch_proof"
)

ATLAS_SIZE = 1024
MASSSTAB = 1.845
OW_SIZE_M = 4000.0
OW_HALF_M = 2000.0
OW_GRID = 1024
OW_STEP_M = OW_SIZE_M / (OW_GRID - 1)

# Parse optional CLI flags after "--"
SKIP_RENDER = False
if "--" in sys.argv:
    _args = sys.argv[sys.argv.index("--") + 1:]
    if "--no-render" in _args:
        SKIP_RENDER = True


# ---------------------------------------------------------------------------
# ATLAS UV REGIONS (1024x1024, WebGL top-down V: v=0 top, v=1 bottom)
# Inset by 6px on every side to eliminate mipmap seam bleed across tiles.
# ---------------------------------------------------------------------------
def _uv_rect(x0, y0, x1, y1, pad=6):
    s = float(ATLAS_SIZE)
    return ((x0 + pad) / s, (y0 + pad) / s, (x1 - pad) / s, (y1 - pad) / s)


UV_LIMESTONE = _uv_rect(0, 0, 512, 512, pad=8)
UV_TERRACOTTA = _uv_rect(512, 0, 1024, 256, pad=8)
UV_OAK = _uv_rect(512, 256, 1024, 512, pad=8)
UV_FLAGSTONE = _uv_rect(0, 512, 256, 768, pad=6)
UV_ASHLAR = _uv_rect(256, 512, 512, 768, pad=6)
UV_IRON = _uv_rect(512, 512, 768, 768, pad=6)
UV_COPPER = _uv_rect(768, 512, 1024, 768, pad=6)
UV_CRATE = _uv_rect(0, 768, 256, 1024, pad=6)
UV_DRUM_OLIVE = _uv_rect(256, 768, 384, 1024, pad=5)
UV_DRUM_RUST = _uv_rect(384, 768, 512, 1024, pad=5)
UV_SHUTTER = _uv_rect(512, 768, 768, 1024, pad=6)
UV_TIRE = _uv_rect(768, 768, 896, 896, pad=5)
UV_HAY = _uv_rect(768, 896, 896, 1024, pad=5)
UV_AMBER = _uv_rect(896, 768, 1024, 1024, pad=6)


# ---------------------------------------------------------------------------
# 1. PROCEDURAL FILMREFERENZ 1024x1024 PBR ATLAS SYNTHESIS (ALBEDO + NRM + ORM)
# ---------------------------------------------------------------------------
def _periodic_fbm(h, w, freqs=(4, 8, 16, 32, 64), seed=7, persistence=0.52):
    """Tileable (periodic) multi-octave value noise in [0..1]."""
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    amp = 1.0
    tot = 0.0
    yy = np.arange(h, dtype=np.float32)
    xx = np.arange(w, dtype=np.float32)
    for f in freqs:
        gh = max(2, int(round(f * h / max(h, w))))
        gw = max(2, int(round(f * w / max(h, w))))
        g = rng.random((gh, gw), dtype=np.float32)
        fy = yy * (gh / float(h))
        fx = xx * (gw / float(w))
        yi = np.floor(fy).astype(np.int32)
        xi = np.floor(fx).astype(np.int32)
        ty = fy - yi
        tx = fx - xi
        sy = ty * ty * (3.0 - 2.0 * ty)
        sx = tx * tx * (3.0 - 2.0 * tx)
        y0, y1 = yi % gh, (yi + 1) % gh
        x0, x1 = xi % gw, (xi + 1) % gw
        a = g[np.ix_(y0, x0)] + (g[np.ix_(y0, x1)] - g[np.ix_(y0, x0)]) * sx[None, :]
        b = g[np.ix_(y1, x0)] + (g[np.ix_(y1, x1)] - g[np.ix_(y1, x0)]) * sx[None, :]
        acc += (a + (b - a) * sy[:, None]) * amp
        tot += amp
        amp *= persistence
    return acc / max(1e-6, tot)


def _height_to_normal_tile(height, strength=3.2):
    """OpenGL tangent-space normal matching OmegaSim 60s-ultra-auto.js & bake_car_pbr_v2112.py:
    nx = -gx * s, ny = +gy * s, nz = 1.0 (in image row-down coordinates).
    """
    hp = np.pad(height, 1, mode="wrap")
    gx = (hp[1:-1, 2:] - hp[1:-1, :-2]) * 0.5 * strength
    gy = (hp[2:, 1:-1] - hp[:-2, 1:-1]) * 0.5 * strength
    nx = -gx
    ny = gy
    nz = np.ones_like(height)
    inv_l = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    rgb = np.stack([
        nx * inv_l * 0.5 + 0.5,
        ny * inv_l * 0.5 + 0.5,
        nz * inv_l * 0.5 + 0.5,
    ], axis=-1)
    return np.clip(rgb * 255.0, 0.0, 255.0).astype(np.uint8)


def _gen_limestone_wall(H=512, W=512):
    """Coursed Mediterranean rustic limestone & sandstone rubble masonry (tileable 512x512)."""
    rng = np.random.default_rng(101)
    n_macro = _periodic_fbm(H, W, (3, 6, 12, 24), seed=11)
    n_micro = _periodic_fbm(H, W, (16, 32, 64, 128), seed=12)
    n_fine = _periodic_fbm(H, W, (48, 96, 160), seed=13)

    # 8 irregular horizontal stone courses (periodic across 512 px)
    row_weights = np.array([1.05, 0.88, 1.18, 0.92, 1.10, 0.85, 1.12, 0.90], dtype=np.float32)
    row_edges = np.cumsum(np.concatenate([[0.0], row_weights / np.sum(row_weights) * H]))

    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    # Organic stone edge wobble (periodic)
    wob_y = (n_macro - 0.5) * 9.0 + (n_micro - 0.5) * 3.5
    wob_x = (_periodic_fbm(H, W, (4, 12, 32), seed=14) - 0.5) * 10.0

    albedo = np.zeros((H, W, 3), dtype=np.float32)
    height = np.zeros((H, W), dtype=np.float32)
    ao = np.ones((H, W), dtype=np.float32)
    rough = np.full((H, W), 0.86, dtype=np.float32)

    # Warm lime-sand mortar bed color
    mortar_col = np.array([136.0, 126.0, 108.0], dtype=np.float32)
    mortar_var = (n_micro - 0.5) * 24.0 + (n_fine - 0.5) * 14.0
    albedo[:] = mortar_col[None, None, :] + mortar_var[..., None]
    height[:] = 0.18 + (n_fine - 0.5) * 0.08
    ao[:] = 0.52 + n_micro * 0.16
    rough[:] = 0.93

    # Warm Corsican / Tuscan limestone & buff sandstone palette (strictly earthy warm limestone — zero pink/cyan!)
    stone_palette = [
        np.array([178.0, 162.0, 134.0]),  # warm cream limestone
        np.array([164.0, 148.0, 120.0]),  # honey buff stone
        np.array([154.0, 144.0, 126.0]),  # pale warm-grey limestone
        np.array([186.0, 170.0, 142.0]),  # sunlit travertine
        np.array([144.0, 130.0, 108.0]),  # aged warm sandstone
        np.array([162.0, 140.0, 112.0]),  # ochre fieldstone
        np.array([136.0, 128.0, 114.0]),  # weathered ash-warm limestone
    ]

    mortar_half = 3.0
    for r in range(len(row_weights)):
        y0 = row_edges[r]
        y1 = row_edges[r + 1]
        n_cols = int(rng.choice([4, 5, 6]))
        col_w = rng.uniform(0.72, 1.32, n_cols)
        col_w = col_w / np.sum(col_w) * W
        col_shift = float(rng.uniform(0.0, W))
        col_edges = np.cumsum(np.concatenate([[0.0], col_w]))

        # Vertical signed distance inside row (periodic in H)
        y_rel = (yy + wob_y - y0) % H
        rh = y1 - y0
        in_row = y_rel < rh
        dy_edge = np.minimum(y_rel, rh - y_rel)

        for c in range(n_cols):
            x0 = col_edges[c]
            cw = col_w[c]
            x_rel = (xx + wob_x - col_shift - x0) % W
            in_stone = in_row & (x_rel < cw)
            if not np.any(in_stone):
                continue
            dx_edge = np.minimum(x_rel, cw - x_rel)
            # Rounded stone corner distance
            d_raw = np.minimum(dx_edge, dy_edge)
            corner_x = np.maximum(0.0, mortar_half + 6.0 - dx_edge)
            corner_y = np.maximum(0.0, mortar_half + 6.0 - dy_edge)
            d_corner = np.sqrt(corner_x * corner_x + corner_y * corner_y)
            d_eff = np.where((dx_edge < mortar_half + 6.0) & (dy_edge < mortar_half + 6.0),
                             mortar_half + 6.0 - d_corner, d_raw)

            # Smooth chamfer from mortar bed up to proud stone face
            t_bevel = np.clip((d_eff - mortar_half) / 7.5, 0.0, 1.0)
            t_smooth = t_bevel * t_bevel * (3.0 - 2.0 * t_bevel)
            mask = in_stone & (t_smooth > 0.01)

            base_col = stone_palette[int(rng.integers(0, len(stone_palette)))]
            # Correlated luminance & warm-tint shift ONLY (no artificial pink/cyan RGB shifts!)
            lum_jit = float(rng.uniform(0.90, 1.10))
            warm_jit = float(rng.uniform(-6.0, 6.0))
            col_adj = base_col * lum_jit + np.array([warm_jit, warm_jit * 0.4, -warm_jit * 0.6], dtype=np.float32)
            stone_h = float(rng.uniform(0.68, 0.94))
            stone_r = float(rng.uniform(0.78, 0.91))

            s_col = (
                col_adj[None, None, :]
                + (n_macro[..., None] - 0.5) * 26.0
                + (n_micro[..., None] - 0.5) * 20.0
                + (n_fine[..., None] - 0.5) * 18.0
            )
            # Subtle warm Mediterranean olive-moss specks near damp mortar joints
            moss_mask = np.clip((n_macro - 0.72) * 3.2, 0.0, 1.0) * (1.0 - t_smooth * 0.70)
            moss_col = np.array([106.0, 110.0, 74.0], dtype=np.float32)
            s_col = s_col * (1.0 - moss_mask[..., None] * 0.35) + moss_col * (moss_mask[..., None] * 0.35)

            h_val = 0.22 + (stone_h - 0.22) * t_smooth + (n_micro - 0.5) * 0.14 * t_smooth + (n_fine - 0.5) * 0.06
            ao_val = 0.54 + 0.46 * np.power(t_smooth, 0.65) - (1.0 - n_micro) * 0.06

            w_mix = t_smooth[mask]
            albedo[mask] = albedo[mask] * (1.0 - w_mix[:, None]) + s_col[mask] * w_mix[:, None]
            height[mask] = np.maximum(height[mask], h_val[mask])
            ao[mask] = ao[mask] * (1.0 - w_mix) + ao_val[mask] * w_mix
            rough[mask] = rough[mask] * (1.0 - w_mix) + (stone_r + (n_fine[mask] - 0.5) * 0.08) * w_mix

    # Subtle vertical rain-streaking weathering
    streak = _periodic_fbm(H, W, (4, 16), seed=19)
    streak = np.repeat(streak[::4, :], 4, axis=0)[:H, :W]
    albedo *= (0.93 + 0.14 * streak[..., None])

    albedo_u8 = np.clip(albedo, 0, 255).astype(np.uint8)
    nrm_u8 = _height_to_normal_tile(height, strength=4.2)
    orm_u8 = np.stack([
        np.clip(ao * 255.0, 0, 255),
        np.clip(rough * 255.0, 0, 255),
        np.zeros((H, W), dtype=np.float32),
    ], axis=-1).astype(np.uint8)
    return albedo_u8, nrm_u8, orm_u8


def _gen_terracotta_roof(H=256, W=512):
    """Sun-baked Mediterranean terracotta barrel-tile courses (periodic 512x256)."""
    rng = np.random.default_rng(202)
    n1 = _periodic_fbm(H, W, (6, 16, 48, 96), seed=21)
    n2 = _periodic_fbm(H, W, (12, 32, 80), seed=22)

    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    # 12 barrel columns across W, 4 overlapping tile rows down H
    n_cols = 12
    n_rows = 4
    u_col = (xx / W) * n_cols
    col_id = np.floor(u_col).astype(np.int32) % n_cols
    col_f = u_col - np.floor(u_col)
    v_row = (yy / H) * n_rows
    row_id = np.floor(v_row).astype(np.int32) % n_rows
    row_f = v_row - np.floor(v_row)

    # Half-round barrel crest height + stepped overlap lip at bottom of each tile row
    barrel = np.sin(col_f * math.pi)
    barrel_h = np.power(np.clip(barrel, 0.0, 1.0), 0.72)
    overlap_lip = np.clip((1.0 - row_f) * 0.22 + 0.78, 0.0, 1.0)
    lip_shadow = np.clip(row_f / 0.14, 0.0, 1.0)
    height = 0.16 + barrel_h * 0.68 * overlap_lip + (n1 - 0.5) * 0.09 + (n2 - 0.5) * 0.05

    # Per-tile authentic deep sun-baked Tuscan terracotta variation (burnt sienna, clay ochre, aged umber)
    tile_cols = np.zeros((n_rows, n_cols, 3), dtype=np.float32)
    base_pal = [
        [154.0, 68.0, 38.0],
        [138.0, 58.0, 32.0],
        [168.0, 82.0, 44.0],
        [126.0, 56.0, 34.0],
        [148.0, 74.0, 42.0],
        [118.0, 58.0, 38.0],
    ]
    for r in range(n_rows):
        for c in range(n_cols):
            b = np.array(base_pal[int(rng.integers(0, len(base_pal)))], dtype=np.float32)
            lum = float(rng.uniform(0.90, 1.10))
            tile_cols[r, c] = b * lum

    col_map = tile_cols[row_id, col_id]
    # Darken valleys between barrel tiles & under overlap lips; subtle sunlit crown + lichen
    valley_ao = 0.42 + 0.58 * np.power(barrel_h, 0.55)
    lip_ao = 0.46 + 0.54 * lip_shadow
    ao = np.clip(valley_ao * lip_ao * (0.90 + 0.14 * n1), 0.34, 1.0)

    albedo = col_map * (0.70 + 0.32 * barrel_h[..., None]) * (0.72 + 0.28 * lip_shadow[..., None])
    albedo += (n1[..., None] - 0.5) * 24.0 + (n2[..., None] - 0.5) * 16.0
    # Occasional warm ochre/greenish Mediterranean roof moss in valleys
    lichen = np.clip((n2 - 0.65) * 3.0, 0.0, 1.0) * (1.0 - barrel_h * 0.68)
    albedo = albedo * (1.0 - lichen[..., None] * 0.42) + np.array([108.0, 102.0, 62.0]) * (lichen[..., None] * 0.42)

    rough = np.clip(0.76 - barrel_h * 0.10 + (n1 - 0.5) * 0.14 + lichen * 0.12, 0.58, 0.92)
    albedo_u8 = np.clip(albedo, 0, 255).astype(np.uint8)
    nrm_u8 = _height_to_normal_tile(height, strength=4.5)
    orm_u8 = np.stack([
        np.clip(ao * 255.0, 0, 255),
        np.clip(rough * 255.0, 0, 255),
        np.zeros((H, W), dtype=np.float32),
    ], axis=-1).astype(np.uint8)
    return albedo_u8, nrm_u8, orm_u8


def _gen_weathered_oak(H=256, W=512):
    """Weathered aged Mediterranean oak grain (seamless fibrous oak — 3D planks provide true board seams!)."""
    n_grain = _periodic_fbm(H, W, (4, 12, 32, 96), seed=31)
    n_warp = _periodic_fbm(H, W, (3, 8, 20), seed=32)
    fine_str = _periodic_fbm(H, W, (20, 56, 128), seed=33)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)

    # Rich elongated oak cathedral rings & fine fibrous checks (vertical grain along Y / V!)
    ring_phase = (xx * 0.28 + n_warp * 16.0)
    fibers = 0.5 + 0.5 * np.sin(ring_phase) * np.cos(ring_phase * 0.43 + yy * 0.03)
    checks = np.power(np.clip(0.5 + 0.5 * np.sin(xx * 0.85 + n_grain * 12.0), 0.0, 1.0), 3.0)

    col = np.array([96.0, 66.0, 42.0], dtype=np.float32)[None, None, :]
    col = col * (0.76 + 0.34 * fibers[..., None]) + (n_grain[..., None] - 0.5) * 26.0 + (fine_str[..., None] - 0.5) * 16.0
    # Subtle dark hairline weathering checks & silver-ochre sun-bleached patches
    col *= (1.0 - checks[..., None] * 0.24)
    bleach = np.clip((n_warp - 0.60) * 2.0, 0.0, 0.30)
    col = col * (1.0 - bleach[..., None]) + np.array([124.0, 108.0, 88.0]) * bleach[..., None]

    height = 0.46 + 0.26 * fibers - 0.16 * checks + (fine_str - 0.5) * 0.12
    ao = np.clip(0.76 + 0.24 * fibers - 0.16 * checks, 0.45, 1.0)
    rough = np.clip(0.84 - fibers * 0.08 + checks * 0.10 + (n_grain - 0.5) * 0.10, 0.68, 0.96)

    albedo_u8 = np.clip(col, 0, 255).astype(np.uint8)
    nrm_u8 = _height_to_normal_tile(height, strength=3.4)
    orm_u8 = np.stack([
        np.clip(ao * 255.0, 0, 255),
        np.clip(rough * 255.0, 0, 255),
        np.zeros((H, W), dtype=np.float32),
    ], axis=-1).astype(np.uint8)
    return albedo_u8, nrm_u8, orm_u8


def _gen_flagstone(H=256, W=256):
    """Hand-laid warm Mediterranean sandstone & limestone flagstone barn floor (zero cyan/purple!)."""
    rng = np.random.default_rng(404)
    n1 = _periodic_fbm(H, W, (4, 12, 32, 64), seed=41)
    n2 = _periodic_fbm(H, W, (16, 48, 96), seed=42)

    # Periodic Voronoi cell flagstones (strictly earthy warm limestone/sandstone palette!)
    n_pts = 20
    pts = rng.random((n_pts, 2), dtype=np.float32)
    flag_pal = np.array([
        [136.0, 126.0, 108.0],
        [124.0, 116.0, 100.0],
        [146.0, 134.0, 114.0],
        [114.0, 106.0, 94.0],
        [132.0, 120.0, 102.0],
    ], dtype=np.float32)
    pcols = np.zeros((n_pts, 3), dtype=np.float32)
    for i in range(n_pts):
        pcols[i] = flag_pal[i % len(flag_pal)] * float(rng.uniform(0.92, 1.08))

    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    u = (xx / W) + (n1 - 0.5) * 0.028
    v = (yy / H) + (n2 - 0.5) * 0.028

    d1 = np.full((H, W), 1e9, dtype=np.float32)
    d2 = np.full((H, W), 1e9, dtype=np.float32)
    cid = np.zeros((H, W), dtype=np.int32)
    for i in range(n_pts):
        du = np.abs(u - pts[i, 0])
        du = np.minimum(du, 1.0 - du)
        dv = np.abs(v - pts[i, 1])
        dv = np.minimum(dv, 1.0 - dv)
        dist = np.sqrt(du * du + dv * dv)
        better1 = dist < d1
        d2 = np.where(better1, d1, np.minimum(d2, dist))
        d1 = np.where(better1, dist, d1)
        cid = np.where(better1, i, cid)

    edge = d2 - d1
    t = np.clip((edge - 0.011) / 0.022, 0.0, 1.0)
    ts = t * t * (3.0 - 2.0 * t)

    dirt = np.array([78.0, 70.0, 56.0], dtype=np.float32) + (n2[..., None] - 0.5) * 16.0
    stone = pcols[cid] + (n1[..., None] - 0.5) * 22.0 + (n2[..., None] - 0.5) * 14.0
    col = dirt * (1.0 - ts[..., None]) + stone * ts[..., None]

    height = 0.22 + ts * (0.62 + (n2 - 0.5) * 0.10)
    ao = np.clip(0.50 + 0.50 * ts, 0.44, 1.0)
    rough = np.clip(0.92 - ts * 0.14 + (n1 - 0.5) * 0.10, 0.70, 0.96)

    albedo_u8 = np.clip(col, 0, 255).astype(np.uint8)
    nrm_u8 = _height_to_normal_tile(height, strength=3.6)
    orm_u8 = np.stack([
        np.clip(ao * 255.0, 0, 255),
        np.clip(rough * 255.0, 0, 255),
        np.zeros((H, W), dtype=np.float32),
    ], axis=-1).astype(np.uint8)
    return albedo_u8, nrm_u8, orm_u8


def _gen_ashlar_stone(H=256, W=256):
    """Chiseled warm honey-travertine limestone for corner quoins, arch voussoirs, sills & bollards."""
    n1 = _periodic_fbm(H, W, (4, 10, 28, 64), seed=51)
    n2 = _periodic_fbm(H, W, (16, 48, 110), seed=52)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    chisel = np.sin((xx * 0.50 + yy * 0.18) + n1 * 3.5) * 0.5 + 0.5
    bx = np.minimum(xx, W - 1 - xx)
    by = np.minimum(yy, H - 1 - yy)
    margin = np.clip(np.minimum(bx, by) / 14.0, 0.0, 1.0)

    col = np.array([178.0, 160.0, 130.0], dtype=np.float32)[None, None, :]
    col = col + (n1[..., None] - 0.5) * 28.0 + (n2[..., None] - 0.5) * 18.0 - (1.0 - margin[..., None]) * 20.0
    height = 0.42 + margin * 0.28 + (n1 - 0.5) * 0.14 + (n2 - 0.5) * 0.09 + chisel * 0.05
    ao = np.clip(0.70 + 0.30 * margin - (1.0 - n2) * 0.08, 0.56, 1.0)
    rough = np.clip(0.82 + (n2 - 0.5) * 0.12, 0.72, 0.94)

    albedo_u8 = np.clip(col, 0, 255).astype(np.uint8)
    nrm_u8 = _height_to_normal_tile(height, strength=3.0)
    orm_u8 = np.stack([
        np.clip(ao * 255.0, 0, 255),
        np.clip(rough * 255.0, 0, 255),
        np.zeros((H, W), dtype=np.float32),
    ], axis=-1).astype(np.uint8)
    return albedo_u8, nrm_u8, orm_u8


def _gen_wrought_iron(H=256, W=256):
    """Hammered forged dark wrought iron with subtle warm rust patina."""
    n1 = _periodic_fbm(H, W, (6, 18, 48, 96), seed=61)
    n2 = _periodic_fbm(H, W, (12, 32, 80), seed=62)
    rust = np.clip((n2 - 0.64) * 3.2, 0.0, 0.65)
    base = np.array([40.0, 41.0, 45.0], dtype=np.float32) + (n1[..., None] - 0.5) * 18.0
    rust_col = np.array([108.0, 56.0, 32.0], dtype=np.float32)
    col = base * (1.0 - rust[..., None]) + rust_col * rust[..., None]
    height = 0.50 + (n1 - 0.5) * 0.22 + (n2 - 0.5) * 0.10
    ao = np.clip(0.76 + (n1 - 0.5) * 0.20, 0.58, 1.0)
    rough = np.clip(0.42 + rust * 0.36 + (n1 - 0.5) * 0.12, 0.30, 0.85)
    metal = np.clip(0.88 - rust * 0.65, 0.20, 0.92)
    return (
        np.clip(col, 0, 255).astype(np.uint8),
        _height_to_normal_tile(height, strength=2.6),
        np.stack([np.clip(ao * 255, 0, 255), np.clip(rough * 255, 0, 255), np.clip(metal * 255, 0, 255)], axis=-1).astype(np.uint8),
    )


def _gen_copper_patina(H=256, W=256):
    """Weathered Mediterranean verdigris copper rainwater gutters & downspouts."""
    n1 = _periodic_fbm(H, W, (4, 12, 32, 72), seed=71)
    n2 = _periodic_fbm(H, W, (8, 24, 64), seed=72)
    verdigris = np.clip((n1 * 0.65 + n2 * 0.35 - 0.42) * 2.4, 0.0, 1.0)
    bronze = np.array([98.0, 68.0, 52.0], dtype=np.float32) + (n2[..., None] - 0.5) * 22.0
    patina = np.array([86.0, 134.0, 118.0], dtype=np.float32) + (n1[..., None] - 0.5) * 24.0
    col = bronze * (1.0 - verdigris[..., None]) + patina * verdigris[..., None]
    height = 0.50 + (n2 - 0.5) * 0.18 + verdigris * 0.08
    ao = np.clip(0.76 + (n1 - 0.5) * 0.18, 0.60, 1.0)
    rough = np.clip(0.36 + verdigris * 0.34 + (n2 - 0.5) * 0.08, 0.28, 0.78)
    metal = np.clip(0.86 - verdigris * 0.58, 0.22, 0.90)
    return (
        np.clip(col, 0, 255).astype(np.uint8),
        _height_to_normal_tile(height, strength=2.2),
        np.stack([np.clip(ao * 255, 0, 255), np.clip(rough * 255, 0, 255), np.clip(metal * 255, 0, 255)], axis=-1).astype(np.uint8),
    )


def _gen_crate_pine(H=256, W=256):
    """Raw honey-ochre slatted pine shipping crate & workbench lumber (100% brand-free)."""
    n1 = _periodic_fbm(H, W, (4, 14, 42, 96), seed=81)
    n2 = _periodic_fbm(H, W, (8, 24, 64), seed=82)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    slats = 5
    sh = H / float(slats)
    sf = (yy % sh) / sh
    seam = np.clip(np.minimum(sf, 1.0 - sf) * sh / 3.2, 0.0, 1.0)
    seam_s = seam * seam * (3.0 - 2.0 * seam)
    fibers = 0.5 + 0.5 * np.sin(yy * 0.55 + n2 * 10.0)
    col = np.array([174.0, 136.0, 86.0], dtype=np.float32)[None, None, :]
    col = col * (0.84 + 0.20 * fibers[..., None]) + (n1[..., None] - 0.5) * 24.0
    col *= (0.45 + 0.55 * seam_s[..., None])
    height = 0.22 + seam_s * (0.60 + 0.10 * fibers + (n1 - 0.5) * 0.08)
    ao = np.clip(0.48 + 0.52 * seam_s, 0.42, 1.0)
    rough = np.clip(0.80 - fibers * 0.06 + (n1 - 0.5) * 0.10, 0.68, 0.92)
    return (
        np.clip(col, 0, 255).astype(np.uint8),
        _height_to_normal_tile(height, strength=3.0),
        np.stack([np.clip(ao * 255, 0, 255), np.clip(rough * 255, 0, 255), np.zeros((H, W))], axis=-1).astype(np.uint8),
    )


def _gen_oil_drum(H=256, W=128, base_rgb=(68.0, 82.0, 62.0), band_rgb=(176.0, 162.0, 128.0), seed=91):
    """Vintage weathered painted steel oil drum (100% brand-free, plain cream belly stripe + scuffed metal)."""
    n1 = _periodic_fbm(H, W, (6, 18, 48), seed=seed)
    n2 = _periodic_fbm(H, W, (12, 36, 80), seed=seed + 1)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    vf = yy / float(H)
    # Plain decorative mid-band stripe (no text/logos!)
    in_band = (vf > 0.42) & (vf < 0.58)
    col = np.zeros((H, W, 3), dtype=np.float32)
    col[:] = np.array(base_rgb, dtype=np.float32)[None, None, :]
    col[in_band] = np.array(band_rgb, dtype=np.float32)
    # Scratches & rust wear near top/bottom rims
    rim_wear = np.clip(1.0 - np.minimum(vf, 1.0 - vf) * 6.5, 0.0, 1.0)
    rust = np.clip((n1 - 0.58) * 2.8 + rim_wear * 0.65, 0.0, 0.85)
    rust_col = np.array([96.0, 54.0, 34.0], dtype=np.float32)
    col = col * (0.86 + 0.24 * n2[..., None]) * (1.0 - rust[..., None] * 0.72) + rust_col * (rust[..., None] * 0.72)
    # Pressed horizontal ribs at 33% & 67%
    rib = np.exp(-((vf - 0.34) * 32.0) ** 2) + np.exp(-((vf - 0.66) * 32.0) ** 2)
    height = 0.50 + rib * 0.25 + (n2 - 0.5) * 0.12 - rust * 0.06
    ao = np.clip(0.76 + (n1 - 0.5) * 0.16 - rib * 0.08, 0.55, 1.0)
    rough = np.clip(0.46 + rust * 0.36 + (n2 - 0.5) * 0.12, 0.32, 0.88)
    metal = np.clip(0.55 + rim_wear * 0.28 - rust * 0.35, 0.18, 0.85)
    return (
        np.clip(col, 0, 255).astype(np.uint8),
        _height_to_normal_tile(height, strength=2.6),
        np.stack([np.clip(ao * 255, 0, 255), np.clip(rough * 255, 0, 255), np.clip(metal * 255, 0, 255)], axis=-1).astype(np.uint8),
    )


def _gen_shutter_sage(H=256, W=256):
    """Weathered Mediterranean faded sage-olive painted louvered timber shutters."""
    n1 = _periodic_fbm(H, W, (6, 18, 48, 96), seed=111)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    n_louvers = 14
    lf = (yy / float(H) * n_louvers) % 1.0
    # Louver slat sawtooth + deep shadow slot
    slat = np.clip((lf - 0.18) / 0.72, 0.0, 1.0)
    frame_x = (xx < 26) | (xx > W - 26)
    frame_y = (yy < 24) | (yy > H - 24)
    in_frame = frame_x | frame_y

    sage = np.array([92.0, 118.0, 102.0], dtype=np.float32)
    wood = np.array([112.0, 86.0, 62.0], dtype=np.float32)
    peel = np.clip((n1 - 0.66) * 3.0, 0.0, 0.55)
    paint = sage * (1.0 - peel[..., None]) + wood * peel[..., None] + (n1[..., None] - 0.5) * 20.0
    louver_col = paint * (0.36 + 0.64 * slat[..., None])
    col = np.where(in_frame[..., None], paint * 0.96, louver_col)

    height = np.where(in_frame, 0.78 + (n1 - 0.5) * 0.08, 0.22 + slat * 0.54)
    ao = np.where(in_frame, 0.86, np.clip(0.36 + 0.64 * slat, 0.34, 1.0))
    rough = np.clip(0.74 + peel * 0.14 + (n1 - 0.5) * 0.10, 0.60, 0.92)
    return (
        np.clip(col, 0, 255).astype(np.uint8),
        _height_to_normal_tile(height, strength=3.6),
        np.stack([np.clip(ao * 255, 0, 255), np.clip(rough * 255, 0, 255), np.zeros((H, W))], axis=-1).astype(np.uint8),
    )


def _gen_tire_rubber(H=128, W=128):
    n1 = _periodic_fbm(H, W, (8, 24, 48), seed=121)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    tread = (np.sin(yy * 0.55 + np.sin(xx * 0.25) * 1.4) > 0.1).astype(np.float32)
    v = 34.0 + tread * 12.0 + (n1 - 0.5) * 14.0
    col = np.stack([v * 1.02, v, v * 0.98], axis=-1)
    height = 0.35 + tread * 0.40 + (n1 - 0.5) * 0.08
    ao = 0.56 + tread * 0.38
    rough = np.full((H, W), 0.86, dtype=np.float32)
    return (
        np.clip(col, 0, 255).astype(np.uint8),
        _height_to_normal_tile(height, strength=3.0),
        np.stack([np.clip(ao * 255, 0, 255), np.clip(rough * 255, 0, 255), np.zeros((H, W))], axis=-1).astype(np.uint8),
    )


def _gen_hay_rope(H=128, W=128):
    n1 = _periodic_fbm(H, W, (8, 24, 64), seed=131)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    straw = 0.5 + 0.5 * np.sin(xx * 0.72 + yy * 0.28 + n1 * 8.0)
    col = np.array([186.0, 152.0, 84.0], dtype=np.float32) * (0.78 + 0.30 * straw[..., None]) + (n1[..., None] - 0.5) * 28.0
    height = 0.32 + straw * 0.45 + (n1 - 0.5) * 0.16
    ao = np.clip(0.50 + 0.46 * straw, 0.42, 1.0)
    rough = np.full((H, W), 0.92, dtype=np.float32)
    return (
        np.clip(col, 0, 255).astype(np.uint8),
        _height_to_normal_tile(height, strength=3.2),
        np.stack([np.clip(ao * 255, 0, 255), np.clip(rough * 255, 0, 255), np.zeros((H, W))], axis=-1).astype(np.uint8),
    )


def _gen_amber_glass(H=256, W=128):
    """Warm glowing seeded amber glass for the hanging wrought-iron barn lanterns."""
    n1 = _periodic_fbm(H, W, (8, 24, 64), seed=141)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    cy = (yy / float(H) - 0.52) * 2.0
    glow = np.exp(-cy * cy * 2.2)
    # Hot filament core (golden cream) -> warm amber -> honey orange
    r = 255.0 * (0.86 + 0.14 * glow)
    g = 136.0 + 96.0 * glow + (n1 - 0.5) * 14.0
    b = 34.0 + 88.0 * np.power(glow, 1.8) + (n1 - 0.5) * 10.0
    col = np.stack([r, g, b], axis=-1)
    height = 0.50 + (n1 - 0.5) * 0.14
    ao = np.full((H, W), 0.98, dtype=np.float32)
    rough = np.full((H, W), 0.18, dtype=np.float32)
    return (
        np.clip(col, 0, 255).astype(np.uint8),
        _height_to_normal_tile(height, strength=1.4),
        np.stack([np.clip(ao * 255, 0, 255), np.clip(rough * 255, 0, 255), np.zeros((H, W))], axis=-1).astype(np.uint8),
    )


def build_pbr_atlas():
    """Builds and saves crisp 1024x1024 WebP Albedo, Normal, and ORM PBR atlases."""
    os.makedirs(TEX_DIR, exist_ok=True)
    S = ATLAS_SIZE
    albedo = np.zeros((S, S, 3), dtype=np.uint8)
    nrm = np.full((S, S, 3), (128, 128, 255), dtype=np.uint8)
    orm = np.full((S, S, 3), (255, 210, 0), dtype=np.uint8)

    tiles = [
        ((0, 0, 512, 512), _gen_limestone_wall(512, 512)),
        ((512, 0, 1024, 256), _gen_terracotta_roof(256, 512)),
        ((512, 256, 1024, 512), _gen_weathered_oak(256, 512)),
        ((0, 512, 256, 768), _gen_flagstone(256, 256)),
        ((256, 512, 512, 768), _gen_ashlar_stone(256, 256)),
        ((512, 512, 768, 768), _gen_wrought_iron(256, 256)),
        ((768, 512, 1024, 768), _gen_copper_patina(256, 256)),
        ((0, 768, 256, 1024), _gen_crate_pine(256, 256)),
        ((256, 768, 384, 1024), _gen_oil_drum(256, 128, (64.0, 80.0, 60.0), (180.0, 166.0, 134.0), seed=91)),
        ((384, 768, 512, 1024), _gen_oil_drum(256, 128, (124.0, 54.0, 42.0), (184.0, 164.0, 124.0), seed=95)),
        ((512, 768, 768, 1024), _gen_shutter_sage(256, 256)),
        ((768, 768, 896, 896), _gen_tire_rubber(128, 128)),
        ((768, 896, 896, 1024), _gen_hay_rope(128, 128)),
        ((896, 768, 1024, 1024), _gen_amber_glass(256, 128)),
    ]
    for (x0, y0, x1, y1), (a, n, o) in tiles:
        albedo[y0:y1, x0:x1] = a
        nrm[y0:y1, x0:x1] = n
        orm[y0:y1, x0:x1] = o

    albedo_path = os.path.join(TEX_DIR, "scheune_albedo.webp")
    nrm_path = os.path.join(TEX_DIR, "scheune_nrm.webp")
    orm_path = os.path.join(TEX_DIR, "scheune_orm.webp")

    Image.fromarray(albedo, "RGB").save(albedo_path, "WEBP", quality=92, method=6)
    Image.fromarray(nrm, "RGB").save(nrm_path, "WEBP", quality=94, method=6)
    Image.fromarray(orm, "RGB").save(orm_path, "WEBP", quality=92, method=6)

    print(
        f"Saved PBR atlas: albedo={os.path.getsize(albedo_path)//1024}KB, "
        f"nrm={os.path.getsize(nrm_path)//1024}KB, orm={os.path.getsize(orm_path)//1024}KB"
    )
    return albedo_path, nrm_path, orm_path


# ---------------------------------------------------------------------------
# 2. CLEAN BMESH ARCHITECTURAL BUILDER (OMEGASIM Y-UP DIRECTLY!)
# ---------------------------------------------------------------------------
# All builders emit vertices directly in OmegaSim real meters:
#   +X = left, +Y = up, +Z = front (entrance), CCW outward normals!
#UVs are WebGL top-down (u in [0..1], v=0 top, v=1 bottom).
class BarnPartBuilder:
    def __init__(self, name, rolle="anbau", gruppe="auto", tex="tex/scheune_albedo.webp", emissive=None):
        self.name = name
        self.rolle = rolle
        self.gruppe = gruppe
        self.tex = tex
        self.emissive = emissive
        self.verts = []   # list of (px, py, pz, nx, ny, nz, u, v)
        self.idxs = []    # list of uint16 local indices

    def _map_uv(self, uv_rect, lu, lv):
        u0, v0, u1, v1 = uv_rect
        lu = max(0.0, min(1.0, lu))
        lv = max(0.0, min(1.0, lv))
        return u0 + (u1 - u0) * lu, v0 + (v1 - v0) * lv

    def add_tri(self, p0, p1, p2, uv_rect, u0, u1, u2, n0=None, n1=None, n2=None, ref_n=None):
        v0 = Vector(p0)
        v1 = Vector(p1)
        v2 = Vector(p2)
        fn = (v1 - v0).cross(v2 - v0)
        if fn.length_squared < 1e-12:
            return
        fn.normalize()
        if ref_n is not None and fn.dot(Vector(ref_n)) < 0.0:
            p1, p2 = p2, p1
            u1, u2 = u2, u1
            n1, n2 = n2, n1
            fn = -fn
        na = Vector(n0).normalized() if n0 is not None else fn
        nb = Vector(n1).normalized() if n1 is not None else fn
        nc = Vector(n2).normalized() if n2 is not None else fn
        base = len(self.verts)
        for pt, nn, uv in ((p0, na, u0), (p1, nb, u1), (p2, nc, u2)):
            mu, mv = self._map_uv(uv_rect, uv[0], uv[1])
            self.verts.append((pt[0], pt[1], pt[2], nn.x, nn.y, nn.z, mu, mv))
        self.idxs.extend((base, base + 1, base + 2))

    def add_quad(self, p0, p1, p2, p3, uv_rect, uvs=((0, 1), (1, 1), (1, 0), (0, 0)),
                 norms=None, ref_n=None):
        v0, v1, v2, v3 = Vector(p0), Vector(p1), Vector(p2), Vector(p3)
        fn = (v1 - v0).cross(v2 - v0)
        if fn.length_squared < 1e-12:
            fn = (v2 - v0).cross(v3 - v0)
        if fn.length_squared < 1e-12:
            return
        fn.normalize()
        if ref_n is not None and fn.dot(Vector(ref_n)) < 0.0:
            p0, p1, p2, p3 = p0, p3, p2, p1
            uvs = (uvs[0], uvs[3], uvs[2], uvs[1])
            if norms is not None:
                norms = (norms[0], norms[3], norms[2], norms[1])
            fn = -fn
        ns = [Vector(n).normalized() for n in norms] if norms is not None else [fn, fn, fn, fn]
        base = len(self.verts)
        for pt, nn, uv in zip((p0, p1, p2, p3), ns, uvs):
            mu, mv = self._map_uv(uv_rect, uv[0], uv[1])
            self.verts.append((pt[0], pt[1], pt[2], nn.x, nn.y, nn.z, mu, mv))
        self.idxs.extend((base, base + 1, base + 2, base, base + 2, base + 3))

    def add_bmesh_beveled_box(self, size_xyz, matrix, uv_rect, bevel_w=0.025, segs=1, uv_scale=1.6):
        """Creates a genuinely chamfered/beveled box via Blender bmesh.ops.bevel with clean box-projected UVs."""
        bm = bmesh.new()
        sx, sy, sz = size_xyz
        bmesh.ops.create_cube(bm, size=1.0)
        for v in bm.verts:
            v.co.x *= sx
            v.co.y *= sy
            v.co.z *= sz
        if bevel_w > 1e-4:
            max_b = min(sx, sy, sz) * 0.36
            bw = min(bevel_w, max_b)
            bmesh.ops.bevel(
                bm,
                geom=list(bm.edges),
                offset=bw,
                offset_type="OFFSET",
                segments=segs,
                profile=0.5,
                affect="EDGES",
                clamp_overlap=True,
            )
        bmesh.ops.triangulate(bm, faces=list(bm.faces))
        bm.normal_update()
        mat3 = matrix.to_3x3()
        det = mat3.determinant()
        flip = det < 0.0
        for f in bm.faces:
            vs = [matrix @ l.vert.co for l in f.loops]
            n = (mat3 @ f.normal).normalized()
            if flip:
                vs = [vs[0], vs[2], vs[1]]
                n = -n
            # Box-project UVs in local coordinates for consistent grain/stone scale
            lvs = [l.vert.co for l in f.loops]
            if flip:
                lvs = [lvs[0], lvs[2], lvs[1]]
            ln = f.normal
            ax, ay, az = abs(ln.x), abs(ln.y), abs(ln.z)
            uvs = []
            for lv in lvs:
                if ax >= ay and ax >= az:
                    uu, vv = (lv.z / max(1e-4, uv_scale)) + 0.5, 0.5 - (lv.y / max(1e-4, uv_scale))
                elif ay >= ax and ay >= az:
                    uu, vv = (lv.x / max(1e-4, uv_scale)) + 0.5, (lv.z / max(1e-4, uv_scale)) + 0.5
                else:
                    uu, vv = (lv.x / max(1e-4, uv_scale)) + 0.5, 0.5 - (lv.y / max(1e-4, uv_scale))
                uvs.append((uu % 1.0 if uu > 1.0 or uu < 0.0 else uu, vv % 1.0 if vv > 1.0 or vv < 0.0 else vv))
            base = len(self.verts)
            for pt, uv in zip(vs, uvs):
                mu, mv = self._map_uv(uv_rect, uv[0], uv[1])
                self.verts.append((pt.x, pt.y, pt.z, n.x, n.y, n.z, mu, mv))
            self.idxs.extend((base, base + 1, base + 2))
        bm.free()

    def add_box_simple(self, cx, cy, cz, sx, sy, sz, uv_rect, rot_euler=(0, 0, 0), uv_scale=None):
        """Clean 12-triangle box for thin iron straps, brackets, and trim where sub-cm bevels are invisible."""
        m = Matrix.Translation((cx, cy, cz)) @ Euler(rot_euler, "XYZ").to_matrix().to_4x4()
        sc = uv_scale if uv_scale is not None else max(sx, sy, sz, 0.35)
        self.add_bmesh_beveled_box((sx, sy, sz), m, uv_rect, bevel_w=0.0, segs=1, uv_scale=sc)

    def add_bevel_box_world(self, cx, cy, cz, sx, sy, sz, uv_rect, bevel=0.02, rot_euler=(0, 0, 0), uv_scale=None):
        m = Matrix.Translation((cx, cy, cz)) @ Euler(rot_euler, "XYZ").to_matrix().to_4x4()
        sc = uv_scale if uv_scale is not None else max(sx, sy, sz, 0.35)
        self.add_bmesh_beveled_box((sx, sy, sz), m, uv_rect, bevel_w=bevel, segs=1, uv_scale=sc)

    def add_subdiv_wall_panel(self, p00, p10, p11, p01, uv_rect, nx_bays=1, ny_bays=1, ref_n=None):
        """Subdivides a rectangular wall quad into tileable bays so atlas UVs stay crisp without stretching."""
        v00, v10, v11, v01 = Vector(p00), Vector(p10), Vector(p11), Vector(p01)
        for iy in range(ny_bays):
            ty0, ty1 = iy / float(ny_bays), (iy + 1) / float(ny_bays)
            for ix in range(nx_bays):
                tx0, tx1 = ix / float(nx_bays), (ix + 1) / float(nx_bays)
                q00 = v00.lerp(v10, tx0).lerp(v01.lerp(v11, tx0), ty0)
                q10 = v00.lerp(v10, tx1).lerp(v01.lerp(v11, tx1), ty0)
                q11 = v00.lerp(v10, tx1).lerp(v01.lerp(v11, tx1), ty1)
                q01 = v00.lerp(v10, tx0).lerp(v01.lerp(v11, tx0), ty1)
                self.add_quad(q00, q10, q11, q01, uv_rect,
                              uvs=((0.0, 1.0), (1.0, 1.0), (1.0, 0.0), (0.0, 0.0)), ref_n=ref_n)

    def add_lathe_y(self, cx, cz, profile_ry, uv_rect, segs=24, smooth=True, cap_bot=True, cap_top=True):
        """24+ segment turned rotational solid around vertical Y axis: profile_ry = [(r, y), ...]."""
        n_rings = len(profile_ry)
        # Compute vertical arc length for smooth V mapping
        arc = [0.0]
        for k in range(1, n_rings):
            dr = profile_ry[k][0] - profile_ry[k - 1][0]
            dy = profile_ry[k][1] - profile_ry[k - 1][1]
            arc.append(arc[-1] + math.hypot(dr, dy))
        tot_arc = max(1e-5, arc[-1])

        # Compute ring normals in (r, y) plane
        rn = []
        for k in range(n_rings):
            if k == 0:
                dr, dy = profile_ry[1][0] - profile_ry[0][0], profile_ry[1][1] - profile_ry[0][1]
            elif k == n_rings - 1:
                dr, dy = profile_ry[-1][0] - profile_ry[-2][0], profile_ry[-1][1] - profile_ry[-2][1]
            else:
                dr = profile_ry[k + 1][0] - profile_ry[k - 1][0]
                dy = profile_ry[k + 1][1] - profile_ry[k - 1][1]
            # Outward normal in (r, y) when y increases upward is (+dy, -dr)
            l = math.hypot(dy, dr) or 1.0
            rn.append((dy / l, -dr / l))

        for k in range(n_rings - 1):
            r0, y0 = profile_ry[k]
            r1, y1 = profile_ry[k + 1]
            v0 = 1.0 - arc[k] / tot_arc
            v1 = 1.0 - arc[k + 1] / tot_arc
            for i in range(segs):
                a0 = (i / float(segs)) * math.tau
                a1 = ((i + 1) / float(segs)) * math.tau
                c0, s0 = math.cos(a0), math.sin(a0)
                c1, s1 = math.cos(a1), math.sin(a1)
                p00 = (cx + c0 * r0, y0, cz + s0 * r0)
                p10 = (cx + c1 * r0, y0, cz + s1 * r0)
                p11 = (cx + c1 * r1, y1, cz + s1 * r1)
                p01 = (cx + c0 * r1, y1, cz + s0 * r1)
                u0 = i / float(segs)
                u1 = (i + 1) / float(segs)
                if smooth:
                    n00 = (c0 * rn[k][0], rn[k][1], s0 * rn[k][0])
                    n10 = (c1 * rn[k][0], rn[k][1], s1 * rn[k][0])
                    n11 = (c1 * rn[k + 1][0], rn[k + 1][1], s1 * rn[k + 1][0])
                    n01 = (c0 * rn[k + 1][0], rn[k + 1][1], s0 * rn[k + 1][0])
                    self.add_quad(p00, p01, p11, p10, uv_rect,
                                  uvs=((u0, v0), (u0, v1), (u1, v1), (u1, v0)),
                                  norms=(n00, n01, n11, n10),
                                  ref_n=(c0 + c1, rn[k][1] + rn[k + 1][1], s0 + s1))
                else:
                    self.add_quad(p00, p01, p11, p10, uv_rect,
                                  uvs=((u0, v0), (u0, v1), (u1, v1), (u1, v0)),
                                  ref_n=(c0 + c1, rn[k][1] + rn[k + 1][1], s0 + s1))

        if cap_top and profile_ry[-1][0] > 1e-4:
            rt, yt = profile_ry[-1]
            ct = (cx, yt, cz)
            for i in range(segs):
                a0 = (i / float(segs)) * math.tau
                a1 = ((i + 1) / float(segs)) * math.tau
                q0 = (cx + math.cos(a0) * rt, yt, cz + math.sin(a0) * rt)
                q1 = (cx + math.cos(a1) * rt, yt, cz + math.sin(a1) * rt)
                self.add_tri(ct, q1, q0, uv_rect,
                             (0.5, 0.5),
                             (0.5 + 0.45 * math.cos(a1), 0.5 + 0.45 * math.sin(a1)),
                             (0.5 + 0.45 * math.cos(a0), 0.5 + 0.45 * math.sin(a0)),
                             ref_n=(0, 1, 0))
        if cap_bot and profile_ry[0][0] > 1e-4:
            rb, yb = profile_ry[0]
            cb = (cx, yb, cz)
            for i in range(segs):
                a0 = (i / float(segs)) * math.tau
                a1 = ((i + 1) / float(segs)) * math.tau
                q0 = (cx + math.cos(a0) * rb, yb, cz + math.sin(a0) * rb)
                q1 = (cx + math.cos(a1) * rb, yb, cz + math.sin(a1) * rb)
                self.add_tri(cb, q0, q1, uv_rect,
                             (0.5, 0.5),
                             (0.5 + 0.45 * math.cos(a0), 0.5 + 0.45 * math.sin(a0)),
                             (0.5 + 0.45 * math.cos(a1), 0.5 + 0.45 * math.sin(a1)),
                             ref_n=(0, -1, 0))

    def add_cylinder(self, p0, p1, r0, r1, uv_rect, segs=24, cap0=True, cap1=True):
        """Arbitrary-axis 24+ segment tapered cylinder."""
        a = Vector(p0)
        b = Vector(p1)
        axis = b - a
        length = axis.length
        if length < 1e-6:
            return
        z_dir = axis / length
        up = Vector((0, 1, 0)) if abs(z_dir.y) < 0.92 else Vector((1, 0, 0))
        x_dir = up.cross(z_dir).normalized()
        y_dir = z_dir.cross(x_dir).normalized()

        ring0 = []
        ring1 = []
        rnorms = []
        for i in range(segs):
            ang = (i / float(segs)) * math.tau
            c, s = math.cos(ang), math.sin(ang)
            rad_v = x_dir * c + y_dir * s
            ring0.append(a + rad_v * r0)
            ring1.append(b + rad_v * r1)
            rnorms.append(rad_v)

        for i in range(segs):
            ni = (i + 1) % segs
            u0 = i / float(segs)
            u1 = (i + 1) / float(segs)
            ref = rnorms[i] + rnorms[ni]
            self.add_quad(
                ring0[i], ring0[ni], ring1[ni], ring1[i], uv_rect,
                uvs=((u0, 1.0), (u1, 1.0), (u1, 0.0), (u0, 0.0)),
                norms=(rnorms[i], rnorms[ni], rnorms[ni], rnorms[i]),
                ref_n=ref,
            )
        if cap0 and r0 > 1e-4:
            for i in range(segs):
                ni = (i + 1) % segs
                self.add_tri(a, ring0[ni], ring0[i], uv_rect, (0.5, 0.5), (0.8, 0.5), (0.5, 0.8), ref_n=-z_dir)
        if cap1 and r1 > 1e-4:
            for i in range(segs):
                ni = (i + 1) % segs
                self.add_tri(b, ring1[i], ring1[ni], uv_rect, (0.5, 0.5), (0.8, 0.5), (0.5, 0.8), ref_n=z_dir)

    def add_torus(self, matrix, major_r, minor_r, uv_rect, major_segs=24, minor_segs=10):
        """24-segment smooth torus (iron pull rings, vintage spare tire, pulley groove)."""
        mat3 = matrix.to_3x3()
        grid_p = []
        grid_n = []
        for i in range(major_segs):
            th = (i / float(major_segs)) * math.tau
            ct, st = math.cos(th), math.sin(th)
            rp, rn = [], []
            for j in range(minor_segs):
                ph = (j / float(minor_segs)) * math.tau
                cp, sp = math.cos(ph), math.sin(ph)
                rad = major_r + minor_r * cp
                lp = Vector((rad * ct, rad * st, minor_r * sp))
                ln = Vector((cp * ct, cp * st, sp))
                rp.append(matrix @ lp)
                rn.append((mat3 @ ln).normalized())
            grid_p.append(rp)
            grid_n.append(rn)

        for i in range(major_segs):
            ni = (i + 1) % major_segs
            u0, u1 = i / float(major_segs), (i + 1) / float(major_segs)
            for j in range(minor_segs):
                nj = (j + 1) % minor_segs
                v0, v1 = j / float(minor_segs), (j + 1) / float(minor_segs)
                ref = grid_n[i][j] + grid_n[ni][j] + grid_n[ni][nj] + grid_n[i][nj]
                self.add_quad(
                    grid_p[i][j], grid_p[ni][j], grid_p[ni][nj], grid_p[i][nj], uv_rect,
                    uvs=((u0, v0), (u1, v0), (u1, v1), (u0, v1)),
                    norms=(grid_n[i][j], grid_n[ni][j], grid_n[ni][nj], grid_n[i][nj]),
                    ref_n=ref,
                )


# ---------------------------------------------------------------------------
# 3. FILMREFERENZ MEDITERRANEAN STONE BARN ARCHITECTURAL ASSEMBLY
# ---------------------------------------------------------------------------
def build_barn_geometry():
    """Constructs the Filmreferenz Mediterranean Stone Barn in OmegaSim meters."""
    s = BarnPartBuilder("Barn_Structure", rolle="anbau", gruppe="auto", tex="tex/scheune_albedo.webp")
    g = BarnPartBuilder("Barn_Lantern_Glow", rolle="scheinwerfer", gruppe="auto",
                        tex="tex/scheune_albedo.webp", emissive=[1.0, 0.68, 0.28])

    # Core architectural dimensions (meters)
    HW = 4.80          # Half exterior width (9.60 m total)
    HD = 6.00          # Half exterior depth (12.00 m total)
    WT = 0.60          # Stone wall thickness
    IW = HW - WT       # 4.20 m interior half-width (8.40 m clear inside)
    ID = HD - WT       # 5.40 m interior half-depth (10.80 m clear inside)
    H_EAVE = 3.75      # Eave top of wall
    H_RIDGE = 5.85     # Gable peak
    H_PLINTH = 0.56    # Stone plinth top
    Y_SKIRT = -1.80    # Deep terrain-grounding stone plinth bottom

    # Entrance archway specs (+Z facade)
    DOOR_HW = 1.90     # 3.80 m wide drive-in opening
    ARCH_SPRING = 2.18 # Vertical jamb top
    ARCH_RISE = 0.98   # Elliptical arch rise -> 3.16 m apex clearance!
    ARCH_SEGS = 28

    def arch_pt(t):
        """t in [0..1] from right jamb (-DOOR_HW) over crown to left jamb (+DOOR_HW)."""
        ang = math.pi * (1.0 - t)  # pi -> 0
        return (math.cos(ang) * DOOR_HW, ARCH_SPRING + math.sin(ang) * ARCH_RISE)

    def roof_y_at_x(x):
        return H_RIDGE - (abs(x) / HW) * (H_RIDGE - H_EAVE)

    # =========================================================================
    # A. FLAGSTONE INTERIOR FLOOR (Y=0.0) & BEVELED COBBLESTONE ENTRY APRON
    # =========================================================================
    # Subdivided interior flagstone floor (4x5 bays -> crisp 2.2m flagstone scale)
    s.add_subdiv_wall_panel(
        (-IW - 0.05, 0.0, -ID - 0.05), (IW + 0.05, 0.0, -ID - 0.05),
        (IW + 0.05, 0.0, ID + 0.05), (-IW - 0.05, 0.0, ID + 0.05),
        UV_FLAGSTONE, nx_bays=4, ny_bays=5, ref_n=(0, 1, 0),
    )
    # Doorway threshold flagstone slab (Z = ID .. HD)
    s.add_subdiv_wall_panel(
        (-DOOR_HW - 0.08, 0.0, ID), (DOOR_HW + 0.08, 0.0, ID),
        (DOOR_HW + 0.08, 0.0, HD + 0.16), (-DOOR_HW - 0.08, 0.0, HD + 0.16),
        UV_FLAGSTONE, nx_bays=2, ny_bays=1, ref_n=(0, 1, 0),
    )
    # Gently sloped exterior cobblestone entrance apron (Z = HD+0.16 -> HD+1.45, Y = 0.0 -> -0.34m)
    # Smoothly meets slightly sloped terrain without creating any step!
    apron_w = DOOR_HW + 0.55
    s.add_subdiv_wall_panel(
        (-apron_w, 0.0, HD + 0.16), (apron_w, 0.0, HD + 0.16),
        (apron_w + 0.25, -0.34, HD + 1.45), (-apron_w - 0.25, -0.34, HD + 1.45),
        UV_FLAGSTONE, nx_bays=2, ny_bays=1, ref_n=(0, 1, 0.25),
    )
    # Apron deep front & side stone skirts down to Y_SKIRT so it never floats!
    s.add_quad((-apron_w - 0.25, Y_SKIRT, HD + 1.45), (apron_w + 0.25, Y_SKIRT, HD + 1.45),
               (apron_w + 0.25, -0.34, HD + 1.45), (-apron_w - 0.25, -0.34, HD + 1.45),
               UV_ASHLAR, ref_n=(0, 0, 1))
    for side in (-1, 1):
        s.add_quad(
            (side * apron_w, Y_SKIRT, HD + 0.16), (side * (apron_w + 0.25), Y_SKIRT, HD + 1.45),
            (side * (apron_w + 0.25), -0.34, HD + 1.45), (side * apron_w, 0.0, HD + 0.16),
            UV_ASHLAR, ref_n=(side, 0, 0),
        )

    # =========================================================================
    # B. BATTERED STONE FOUNDATION PLINTH (Y = -1.80m .. +0.56m)
    # =========================================================================
    pl_top = 0.07   # proud of main wall at Y=+0.56m
    pl_bot = 0.22   # battered outward at Y=-1.80m
    # Left & right side plinths
    for side in (-1, 1):
        xo_t = side * (HW + pl_top)
        xo_b = side * (HW + pl_bot)
        z0_t, z1_t = -HD - pl_top, HD + pl_top
        z0_b, z1_b = -HD - pl_bot, HD + pl_bot
        s.add_subdiv_wall_panel(
            (xo_b, Y_SKIRT, z0_b), (xo_b, Y_SKIRT, z1_b),
            (xo_t, H_PLINTH, z1_t), (xo_t, H_PLINTH, z0_t),
            UV_ASHLAR, nx_bays=5, ny_bays=1, ref_n=(side, 0.1, 0),
        )
        # Chamfered top water-table drip ledge
        s.add_subdiv_wall_panel(
            (xo_t, H_PLINTH, z0_t), (xo_t, H_PLINTH, z1_t),
            (side * HW, H_PLINTH + 0.07, HD), (side * HW, H_PLINTH + 0.07, -HD),
            UV_ASHLAR, nx_bays=5, ny_bays=1, ref_n=(side * 0.4, 1, 0),
        )
    # Rear plinth (-Z)
    s.add_subdiv_wall_panel(
        (-HW - pl_bot, Y_SKIRT, -HD - pl_bot), (HW + pl_bot, Y_SKIRT, -HD - pl_bot),
        (HW + pl_top, H_PLINTH, -HD - pl_top), (-HW - pl_top, H_PLINTH, -HD - pl_top),
        UV_ASHLAR, nx_bays=4, ny_bays=1, ref_n=(0, 0.1, -1),
    )
    s.add_subdiv_wall_panel(
        (-HW - pl_top, H_PLINTH, -HD - pl_top), (HW + pl_top, H_PLINTH, -HD - pl_top),
        (HW, H_PLINTH + 0.07, -HD), (-HW, H_PLINTH + 0.07, -HD),
        UV_ASHLAR, nx_bays=4, ny_bays=1, ref_n=(0, 1, -0.4),
    )
    # Front plinth piers flanking the open doorway (+Z)
    for side in (-1, 1):
        xa = side * (DOOR_HW + 0.08)
        xb_t = side * (HW + pl_top)
        xb_b = side * (HW + pl_bot)
        x_lo_b, x_hi_b = sorted((xa, xb_b))
        x_lo_t, x_hi_t = sorted((xa, xb_t))
        x_lo_w, x_hi_w = sorted((side * DOOR_HW, side * HW))
        s.add_subdiv_wall_panel(
            (x_lo_b, Y_SKIRT, HD + pl_bot), (x_hi_b, Y_SKIRT, HD + pl_bot),
            (x_hi_t, H_PLINTH, HD + pl_top), (x_lo_t, H_PLINTH, HD + pl_top),
            UV_ASHLAR, nx_bays=2, ny_bays=1, ref_n=(0, 0.1, 1),
        )
        s.add_subdiv_wall_panel(
            (x_lo_t, H_PLINTH, HD + pl_top), (x_hi_t, H_PLINTH, HD + pl_top),
            (x_hi_w, H_PLINTH + 0.07, HD), (x_lo_w, H_PLINTH + 0.07, HD),
            UV_ASHLAR, nx_bays=2, ny_bays=1, ref_n=(0, 1, 0.4),
        )
        # Inner return cheek of front plinth pier next to doorway
        s.add_quad(
            (xa, Y_SKIRT, HD + pl_bot), (xa, Y_SKIRT, HD),
            (xa, H_PLINTH, HD), (xa, H_PLINTH, HD + pl_top),
            UV_ASHLAR, ref_n=(-side, 0, 0),
        )

    # =========================================================================
    # C. MAIN LIMESTONE MASONRY WALLS (0.60m THICK, DOUBLE-SIDED, RECESSED OPENINGS)
    # =========================================================================
    # 1. Rear wall (-Z): exterior & interior + gable pediment with 24-seg circular oculus vent
    s.add_subdiv_wall_panel(
        (-HW, H_PLINTH + 0.07, -HD), (HW, H_PLINTH + 0.07, -HD),
        (HW, H_EAVE, -HD), (-HW, H_EAVE, -HD),
        UV_LIMESTONE, nx_bays=4, ny_bays=2, ref_n=(0, 0, -1),
    )
    s.add_subdiv_wall_panel(
        (-IW, 0.0, -ID), (IW, 0.0, -ID),
        (IW, H_EAVE, -ID), (-IW, H_EAVE, -ID),
        UV_LIMESTONE, nx_bays=4, ny_bays=2, ref_n=(0, 0, 1),
    )
    # Rear gable pediment (watertight masonry around 24-seg circular oculus at (0, 4.62, -HD)!)
    oc_y, oc_r, oc_segs = 4.62, 0.48, 24
    for is_ext in (True, False):
        zf = -HD if is_ext else -ID
        w_half = HW if is_ext else IW
        h_top = (H_RIDGE + 0.02) if is_ext else (H_RIDGE - 0.06)
        rn = (0, 0, -1) if is_ext else (0, 0, 1)

        def ray_to_gable(ang):
            dx, dy = math.cos(ang), math.sin(ang)
            best_t = 1e9
            if dy < -1e-5:
                t = (H_EAVE - oc_y) / dy
                if t > 0:
                    best_t = min(best_t, t)
            slope = (h_top - H_EAVE) / w_half
            denom_l = dy + slope * dx
            if denom_l > 1e-5:
                t = (h_top - oc_y) / denom_l
                if t > 0 and dx * t >= -1e-4:
                    best_t = min(best_t, t)
            denom_r = dy - slope * dx
            if denom_r > 1e-5:
                t = (h_top - oc_y) / denom_r
                if t > 0 and dx * t <= 1e-4:
                    best_t = min(best_t, t)
            px = max(-w_half, min(w_half, dx * best_t))
            py = max(H_EAVE, min(h_top, oc_y + dy * best_t))
            return Vector((px, py))

        # Exact angles to the 3 gable triangle corners so NO triangular corner gap can ever occur!
        corners = [
            Vector((w_half, H_EAVE)),
            Vector((0.0, h_top)),
            Vector((-w_half, H_EAVE)),
        ]
        corner_angs = [(math.atan2(c.y - oc_y, c.x) % math.tau, c) for c in corners]

        # Build sorted boundary+oculus angle list including both 24 circle samples & exact corner rays
        base_angs = [(i / float(oc_segs)) * math.tau for i in range(oc_segs)]
        all_angs = sorted(set(base_angs + [a for a, _ in corner_angs]))

        def g_uv(p2):
            return ((p2.x / 2.4) % 1.0, (1.0 - (p2.y - H_EAVE) / 2.2) % 1.0)

        for i in range(len(all_angs)):
            a0 = all_angs[i]
            a1 = all_angs[(i + 1) % len(all_angs)]
            c0 = Vector((math.cos(a0) * oc_r, oc_y + math.sin(a0) * oc_r))
            c1 = Vector((math.cos(a1) * oc_r, oc_y + math.sin(a1) * oc_r))
            b0 = ray_to_gable(a0)
            b1 = ray_to_gable(a1)
            s.add_quad(
                (c0.x, c0.y, zf), (c1.x, c1.y, zf), (b1.x, b1.y, zf), (b0.x, b0.y, zf),
                UV_LIMESTONE, uvs=(g_uv(c0), g_uv(c1), g_uv(b1), g_uv(b0)), ref_n=rn,
            )
    # Rear oculus circular stone sleeve + molded ashlar surround ring + recessed dark timber louvers
    for i in range(oc_segs):
        a0 = (i / float(oc_segs)) * math.tau
        a1 = ((i + 1) / float(oc_segs)) * math.tau
        ca0, sa0, ca1, sa1 = math.cos(a0), math.sin(a0), math.cos(a1), math.sin(a1)
        # Inner tunnel sleeve
        s.add_quad(
            (ca0 * oc_r, oc_y + sa0 * oc_r, -HD), (ca1 * oc_r, oc_y + sa1 * oc_r, -HD),
            (ca1 * oc_r, oc_y + sa1 * oc_r, -ID), (ca0 * oc_r, oc_y + sa0 * oc_r, -ID),
            UV_ASHLAR, ref_n=(-ca0 - ca1, -sa0 - sa1, 0),
        )
        # Proud chiseled stone ring trim on exterior
        r_out = oc_r + 0.13
        z_trim = -HD - 0.06
        s.add_quad(
            (ca0 * oc_r, oc_y + sa0 * oc_r, z_trim), (ca1 * oc_r, oc_y + sa1 * oc_r, z_trim),
            (ca1 * r_out, oc_y + sa1 * r_out, z_trim), (ca0 * r_out, oc_y + sa0 * r_out, z_trim),
            UV_ASHLAR, ref_n=(0, 0, -1),
        )
        s.add_quad(
            (ca0 * r_out, oc_y + sa0 * r_out, -HD), (ca1 * r_out, oc_y + sa1 * r_out, -HD),
            (ca1 * r_out, oc_y + sa1 * r_out, z_trim), (ca0 * r_out, oc_y + sa0 * r_out, z_trim),
            UV_ASHLAR, ref_n=(ca0 + ca1, sa0 + sa1, 0),
        )
    # Rear oculus dark louvered backing + horizontal wood slats
    z_oc_back = -HD + 0.24
    for i in range(oc_segs):
        a0 = (i / float(oc_segs)) * math.tau
        a1 = ((i + 1) / float(oc_segs)) * math.tau
        p0 = (0.0, oc_y, z_oc_back)
        p1 = (math.cos(a0) * oc_r, oc_y + math.sin(a0) * oc_r, z_oc_back)
        p2 = (math.cos(a1) * oc_r, oc_y + math.sin(a1) * oc_r, z_oc_back)
        s.add_tri(p0, p1, p2, UV_SHUTTER, (0.5, 0.5),
                  (0.5 + 0.45 * math.cos(a0), 0.5 - 0.45 * math.sin(a0)),
                  (0.5 + 0.45 * math.cos(a1), 0.5 - 0.45 * math.sin(a1)), ref_n=(0, 0, -1))
        s.add_tri(p0, p2, p1, UV_SHUTTER, (0.5, 0.5),
                  (0.5 + 0.45 * math.cos(a1), 0.5 - 0.45 * math.sin(a1)),
                  (0.5 + 0.45 * math.cos(a0), 0.5 - 0.45 * math.sin(a0)), ref_n=(0, 0, 1))

    # 2. Left & Right Side Walls (X = +-HW exterior, +-IW interior) with 3 recessed arched slit vents each!
    vent_zs = (-3.40, 0.0, 3.40)
    vent_hw = 0.30     # 0.60m wide vent
    vent_y0 = 2.02     # sill height
    vent_ys = 2.66     # arch spring
    vent_yr = 0.28     # semi-circular top -> apex 2.94m
    vent_segs = 10

    for side in (-1, 1):
        xe = side * HW
        xi = side * IW
        # Lower solid wall band below sills (ext & int)
        s.add_subdiv_wall_panel(
            (xe, H_PLINTH + 0.07, -HD), (xe, H_PLINTH + 0.07, HD),
            (xe, vent_y0, HD), (xe, vent_y0, -HD),
            UV_LIMESTONE, nx_bays=5, ny_bays=1, ref_n=(side, 0, 0),
        )
        s.add_subdiv_wall_panel(
            (xi, 0.0, -ID), (xi, 0.0, ID),
            (xi, vent_y0, ID), (xi, vent_y0, -ID),
            UV_LIMESTONE, nx_bays=5, ny_bays=1, ref_n=(-side, 0, 0),
        )
        # Upper wall band above vent arches (Y = 2.98 .. H_EAVE)
        vent_top_band = vent_ys + vent_yr + 0.04
        s.add_subdiv_wall_panel(
            (xe, vent_top_band, -HD), (xe, vent_top_band, HD),
            (xe, H_EAVE, HD), (xe, H_EAVE, -HD),
            UV_LIMESTONE, nx_bays=5, ny_bays=1, ref_n=(side, 0, 0),
        )
        s.add_subdiv_wall_panel(
            (xi, vent_top_band, -ID), (xi, vent_top_band, ID),
            (xi, H_EAVE, ID), (xi, H_EAVE, -ID),
            UV_LIMESTONE, nx_bays=5, ny_bays=1, ref_n=(-side, 0, 0),
        )
        # Solid masonry piers between the 3 vents (Y = vent_y0 .. vent_top_band)
        z_cuts_ext = [-HD]
        z_cuts_int = [-ID]
        for vz in vent_zs:
            z_cuts_ext.extend([vz - vent_hw, vz + vent_hw])
            z_cuts_int.extend([vz - vent_hw, vz + vent_hw])
        z_cuts_ext.append(HD)
        z_cuts_int.append(ID)
        for k in range(0, len(z_cuts_ext), 2):
            za, zb = z_cuts_ext[k], z_cuts_ext[k + 1]
            s.add_subdiv_wall_panel(
                (xe, vent_y0, za), (xe, vent_y0, zb),
                (xe, vent_top_band, zb), (xe, vent_top_band, za),
                UV_LIMESTONE, nx_bays=max(1, int(round((zb - za) / 2.2))), ny_bays=1, ref_n=(side, 0, 0),
            )
            zai, zbi = z_cuts_int[k], z_cuts_int[k + 1]
            s.add_subdiv_wall_panel(
                (xi, vent_y0, zai), (xi, vent_y0, zbi),
                (xi, vent_top_band, zbi), (xi, vent_top_band, zai),
                UV_LIMESTONE, nx_bays=max(1, int(round((zbi - zai) / 2.2))), ny_bays=1, ref_n=(-side, 0, 0),
            )
        # Each arched slit vent: spandrel, recessed jambs, arched soffit, projecting beveled stone sill, iron bars & recessed louver!
        for vz in vent_zs:
            # Spandrel above vent arch on ext & int
            for xf, rn in ((xe, (side, 0, 0)), (xi, (-side, 0, 0))):
                for j in range(vent_segs):
                    a0 = math.pi * (1.0 - j / float(vent_segs))
                    a1 = math.pi * (1.0 - (j + 1) / float(vent_segs))
                    z0 = vz + math.cos(a0) * vent_hw
                    y0 = vent_ys + math.sin(a0) * vent_yr
                    z1 = vz + math.cos(a1) * vent_hw
                    y1 = vent_ys + math.sin(a1) * vent_yr
                    s.add_quad(
                        (xf, y0, z0), (xf, y1, z1),
                        (xf, vent_top_band, z1), (xf, vent_top_band, z0),
                        UV_LIMESTONE, ref_n=rn,
                    )
            # Recessed jambs, sill floor & curved arch lining
            s.add_quad((xi, vent_y0, vz - vent_hw), (xe, vent_y0, vz - vent_hw),
                       (xe, vent_y0, vz + vent_hw), (xi, vent_y0, vz + vent_hw),
                       UV_ASHLAR, ref_n=(0, 1, 0))
            for zs_off, zn in ((-vent_hw, 1), (vent_hw, -1)):
                s.add_quad((xi, vent_y0, vz + zs_off), (xe, vent_y0, vz + zs_off),
                           (xe, vent_ys, vz + zs_off), (xi, vent_ys, vz + zs_off),
                           UV_ASHLAR, ref_n=(0, 0, zn))
            for j in range(vent_segs):
                a0 = math.pi * (1.0 - j / float(vent_segs))
                a1 = math.pi * (1.0 - (j + 1) / float(vent_segs))
                z0 = vz + math.cos(a0) * vent_hw
                y0 = vent_ys + math.sin(a0) * vent_yr
                z1 = vz + math.cos(a1) * vent_hw
                y1 = vent_ys + math.sin(a1) * vent_yr
                s.add_quad(
                    (xi, y0, z0), (xe, y0, z0), (xe, y1, z1), (xi, y1, z1),
                    UV_ASHLAR, ref_n=(0, -math.sin((a0 + a1) * 0.5), -math.cos((a0 + a1) * 0.5)),
                )
            # Projecting beveled limestone sill
            s.add_bevel_box_world(
                side * (HW + 0.04), vent_y0 - 0.05, vz,
                0.22, 0.11, vent_hw * 2.0 + 0.22, UV_ASHLAR, bevel=0.018, uv_scale=0.65,
            )
            # Recessed weathered sage louvered vent insert (sits mid-wall so real depth shadow shows!)
            x_louv = side * (HW - 0.26)
            s.add_quad((x_louv, vent_y0, vz - vent_hw), (x_louv, vent_y0, vz + vent_hw),
                       (x_louv, vent_ys + vent_yr * 0.92, vz + vent_hw), (x_louv, vent_ys + vent_yr * 0.92, vz - vent_hw),
                       UV_SHUTTER, ref_n=(side, 0, 0))
            s.add_quad((x_louv - side * 0.04, vent_y0, vz - vent_hw), (x_louv - side * 0.04, vent_y0, vz + vent_hw),
                       (x_louv - side * 0.04, vent_ys + vent_yr * 0.92, vz + vent_hw), (x_louv - side * 0.04, vent_ys + vent_yr * 0.92, vz - vent_hw),
                       UV_SHUTTER, ref_n=(-side, 0, 0))
            # 2 vertical wrought-iron security bars in the stone embrasure
            for bz in (-0.11, 0.11):
                s.add_cylinder(
                    (side * (HW - 0.12), vent_y0, vz + bz),
                    (side * (HW - 0.12), vent_ys + vent_yr * 0.88, vz + bz),
                    0.014, 0.014, UV_IRON, segs=8, cap0=False, cap1=False,
                )

    # 3. Front Facade Wall (+Z: HD exterior, ID interior) with Deep Arched Entrance + Gable Hayloft Window!
    # Flanking masonry piers (Y = plinth/0 .. H_EAVE)
    for side in (-1, 1):
        xa = side * DOOR_HW
        xb_e = side * HW
        xb_i = side * IW
        x0e, x1e = sorted((xa, xb_e))
        x0i, x1i = sorted((xa, xb_i))
        s.add_subdiv_wall_panel(
            (x0e, H_PLINTH + 0.07, HD), (x1e, H_PLINTH + 0.07, HD),
            (x1e, H_EAVE, HD), (x0e, H_EAVE, HD),
            UV_LIMESTONE, nx_bays=2, ny_bays=2, ref_n=(0, 0, 1),
        )
        s.add_subdiv_wall_panel(
            (x0i, 0.0, ID), (x1i, 0.0, ID),
            (x1i, H_EAVE, ID), (x0i, H_EAVE, ID),
            UV_LIMESTONE, nx_bays=2, ny_bays=2, ref_n=(0, 0, -1),
        )
        # Deep vertical stone jamb lining (Z = ID .. HD, Y = 0 .. ARCH_SPRING)
        s.add_subdiv_wall_panel(
            (xa, 0.0, ID), (xa, 0.0, HD),
            (xa, ARCH_SPRING, HD), (xa, ARCH_SPRING, ID),
            UV_ASHLAR, nx_bays=1, ny_bays=2, ref_n=(-side, 0, 0),
        )
    # Spandrel above the 28-segment entrance arch (Y = arch(x) .. H_EAVE) + smooth arched intrados!
    for j in range(ARCH_SEGS):
        t0, t1 = j / float(ARCH_SEGS), (j + 1) / float(ARCH_SEGS)
        x0, y0 = arch_pt(t0)
        x1, y1 = arch_pt(t1)
        # Exterior spandrel
        s.add_quad(
            (x0, y0, HD), (x1, y1, HD), (x1, H_EAVE, HD), (x0, H_EAVE, HD),
            UV_LIMESTONE,
            uvs=(((x0 + DOOR_HW) / 2.6 % 1.0, 1.0 - (y0 - ARCH_SPRING) / 2.2),
                 ((x1 + DOOR_HW) / 2.6 % 1.0, 1.0 - (y1 - ARCH_SPRING) / 2.2),
                 ((x1 + DOOR_HW) / 2.6 % 1.0, 1.0 - (H_EAVE - ARCH_SPRING) / 2.2),
                 ((x0 + DOOR_HW) / 2.6 % 1.0, 1.0 - (H_EAVE - ARCH_SPRING) / 2.2)),
            ref_n=(0, 0, 1),
        )
        # Interior spandrel
        s.add_quad(
            (x0, y0, ID), (x1, y1, ID), (x1, H_EAVE, ID), (x0, H_EAVE, ID),
            UV_LIMESTONE, ref_n=(0, 0, -1),
        )
        # Curved arched soffit / intrados (0.60m deep!)
        am = math.pi * (1.0 - (t0 + t1) * 0.5)
        n_in = (-math.cos(am), -math.sin(am), 0.0)
        s.add_quad(
            (x0, y0, ID), (x0, y0, HD), (x1, y1, HD), (x1, y1, ID),
            UV_ASHLAR, uvs=((0, t0), (1, t0), (1, t1), (0, t1)), ref_n=n_in,
        )

    # Front gable pediment (Y = H_EAVE .. H_RIDGE) with recessed Hayloft Window (X in [-0.66, +0.66], Y in [3.88, 4.92])
    loft_hw = 0.66
    loft_y0 = 3.88
    loft_y1 = 4.92
    for is_ext in (True, False):
        zf = HD if is_ext else ID
        wh = HW if is_ext else IW
        hr = H_RIDGE if is_ext else (H_RIDGE - 0.14)
        rn = (0, 0, 1) if is_ext else (0, 0, -1)

        def fy_g(x):
            return hr - (abs(x) / wh) * (hr - H_EAVE)

        # Strip below loft sill (H_EAVE .. loft_y0)
        x_sill_e = wh * (1.0 - (loft_y0 - H_EAVE) / (hr - H_EAVE))
        s.add_quad((-wh, H_EAVE, zf), (wh, H_EAVE, zf), (x_sill_e, loft_y0, zf), (-x_sill_e, loft_y0, zf),
                   UV_LIMESTONE, ref_n=rn)
        # Left & right gable cheeks beside loft window (loft_y0 .. loft_y1)
        x_top_e = wh * (1.0 - (loft_y1 - H_EAVE) / (hr - H_EAVE))
        for side in (-1, 1):
            p_a = (side * loft_hw, loft_y0, zf)
            p_b = (side * x_sill_e, loft_y0, zf)
            p_c = (side * x_top_e, loft_y1, zf)
            p_d = (side * loft_hw, loft_y1, zf)
            s.add_quad(p_a, p_b, p_c, p_d, UV_LIMESTONE, ref_n=rn)
        # Top gable apex triangle above loft window (loft_y1 .. hr)
        s.add_tri((-x_top_e, loft_y1, zf), (x_top_e, loft_y1, zf), (0.0, hr, zf),
                  UV_LIMESTONE, (0.0, 1.0), (1.0, 1.0), (0.5, 0.2), ref_n=rn)

    # Hayloft window recessed stone embrasure, sill, lintel, timber frame, dark interior recess & open sage shutters!
    s.add_quad((-loft_hw, loft_y0, ID), (loft_hw, loft_y0, ID), (loft_hw, loft_y0, HD), (-loft_hw, loft_y0, HD),
               UV_ASHLAR, ref_n=(0, 1, 0))
    s.add_quad((-loft_hw, loft_y1, ID), (loft_hw, loft_y1, ID), (loft_hw, loft_y1, HD), (-loft_hw, loft_y1, HD),
               UV_ASHLAR, ref_n=(0, -1, 0))
    for side in (-1, 1):
        s.add_quad((side * loft_hw, loft_y0, ID), (side * loft_hw, loft_y0, HD),
                   (side * loft_hw, loft_y1, HD), (side * loft_hw, loft_y1, ID),
                   UV_ASHLAR, ref_n=(-side, 0, 0))
    # Beveled projecting stone lintel, sill & side trim around loft window
    s.add_bevel_box_world(0.0, loft_y0 - 0.06, HD + 0.05, loft_hw * 2.0 + 0.34, 0.13, 0.24, UV_ASHLAR, bevel=0.02, uv_scale=1.0)
    s.add_bevel_box_world(0.0, loft_y1 + 0.07, HD + 0.04, loft_hw * 2.0 + 0.38, 0.15, 0.22, UV_ASHLAR, bevel=0.02, uv_scale=1.0)
    for side in (-1, 1):
        s.add_bevel_box_world(side * (loft_hw + 0.07), (loft_y0 + loft_y1) * 0.5, HD + 0.02,
                              0.14, loft_y1 - loft_y0, 0.14, UV_ASHLAR, bevel=0.015, uv_scale=0.8)
    # Recessed weathered-oak window frame + dark hayloft interior pane + center mullion
    z_lw = HD - 0.28
    s.add_bevel_box_world(0.0, (loft_y0 + loft_y1) * 0.5, z_lw, 0.07, loft_y1 - loft_y0, 0.08, UV_OAK, bevel=0.01)
    s.add_bevel_box_world(0.0, (loft_y0 + loft_y1) * 0.5, z_lw, loft_hw * 2.0, 0.06, 0.08, UV_OAK, bevel=0.01)
    # Open louvered Mediterranean sage shutters swung proudly OUTWARD (+Z) onto the stone facade!
    for side, open_deg in ((-1, 148.0), (1, 134.0)):
        sh_w = loft_hw - 0.02
        sh_h = loft_y1 - loft_y0 - 0.04
        piv_x = side * (loft_hw + 0.05)
        piv_z = HD + 0.045
        ang = math.radians(open_deg)
        # Closed vector from pivot toward center is (-side, 0, 0).
        # Swing OUTWARD into +Z and then back toward the facade (+side * X):
        u_dir = Vector((-side * math.cos(ang), 0.0, math.sin(ang)))
        cx = piv_x + u_dir.x * (sh_w * 0.5)
        cz = piv_z + u_dir.z * (sh_w * 0.5)
        # Right-handed rotation frame aligning local +X along u_dir
        yaw_y = -math.atan2(u_dir.z, u_dir.x)
        s.add_bevel_box_world(cx, (loft_y0 + loft_y1) * 0.5, cz, sh_w, sh_h, 0.055,
                              UV_SHUTTER, bevel=0.010, rot_euler=(0.0, yaw_y, 0.0), uv_scale=sh_h)
        # Wrought-iron shutter strap hinges (2 per shutter)
        for hy in (loft_y0 + 0.22, loft_y1 - 0.22):
            hx = piv_x + u_dir.x * (sh_w * 0.30)
            hz = piv_z + u_dir.z * (sh_w * 0.30)
            s.add_box_simple(hx, hy, hz, sh_w * 0.52, 0.045, 0.072,
                             UV_IRON, rot_euler=(0.0, yaw_y, 0.0), uv_scale=0.4)

    # Projecting Hay-Hoist Timber Beam + Knee Brace + 24-Segment Pulley Wheel under Front Gable Peak!
    y_hoist = 5.34
    s.add_bevel_box_world(0.0, y_hoist, HD + 0.42, 0.16, 0.18, 1.15, UV_OAK, bevel=0.018, uv_scale=1.1)
    # Angled diagonal timber brace under hoist beam
    s.add_bevel_box_world(0.0, y_hoist - 0.24, HD + 0.28, 0.12, 0.12, 0.72, UV_OAK,
                          bevel=0.014, rot_euler=(-math.radians(42.0), 0.0, 0.0), uv_scale=0.8)
    # Wrought-iron pulley clevis + 24-segment grooved iron sheave wheel + hemp rope
    z_pul = HD + 0.84
    s.add_bevel_box_world(0.0, y_hoist - 0.16, z_pul, 0.08, 0.20, 0.07, UV_IRON, bevel=0.008)
    pul_m = Matrix.Translation((0.0, y_hoist - 0.28, z_pul)) @ Euler((0.0, math.pi * 0.5, 0.0), "XYZ").to_matrix().to_4x4()
    s.add_torus(pul_m, 0.12, 0.028, UV_IRON, major_segs=24, minor_segs=8)
    s.add_cylinder((-0.055, y_hoist - 0.28, z_pul), (0.055, y_hoist - 0.28, z_pul), 0.022, 0.022, UV_IRON, segs=12)
    # Hanging hemp hoist rope + iron hook
    s.add_cylinder((0.0, y_hoist - 0.28, z_pul + 0.11), (0.0, y_hoist - 1.32, z_pul + 0.11), 0.014, 0.014, UV_HAY, segs=10)
    s.add_cylinder((0.0, y_hoist - 0.28, z_pul - 0.11), (0.0, y_hoist - 1.05, z_pul - 0.11), 0.014, 0.014, UV_HAY, segs=10)

    # =========================================================================
    # D. CORNER QUOINS (4 CORNERS x 7 ALTERNATING BEVELED LIMESTONE BLOCKS)
    # =========================================================================
    q_courses = 7
    q_y0 = H_PLINTH + 0.08
    q_h = (H_EAVE - 0.08 - q_y0) / float(q_courses)
    for sx in (-1, 1):
        for sz in (-1, 1):
            for k in range(q_courses):
                yc = q_y0 + (k + 0.5) * q_h
                long_x = (k % 2 == 0)
                bx = 0.62 if long_x else 0.36
                bz = 0.36 if long_x else 0.62
                cx = sx * (HW + 0.045 - bx * 0.5)
                cz = sz * (HD + 0.045 - bz * 0.5)
                s.add_bevel_box_world(cx, yc, cz, bx, q_h - 0.016, bz, UV_ASHLAR, bevel=0.024, uv_scale=0.65)

    # =========================================================================
    # E. ARCHED ENTRANCE VOUSSOIRS, KEYSTONE, IMPOSTS, JAMB BLOCKS & BOLLARDS
    # =========================================================================
    # 15 Individual Beveled Stone Voussoirs + Proud Carved Keystone around the +Z Arch!
    n_vous = 15
    v_depth = 0.18     # projects proud of front wall + wraps slightly into intrados
    for k in range(n_vous):
        t0 = k / float(n_vous)
        t1 = (k + 1) / float(n_vous)
        tm = (t0 + t1) * 0.5
        is_key = (k == n_vous // 2)
        ang0 = math.pi * (1.0 - t0)
        ang1 = math.pi * (1.0 - t1)
        angm = math.pi * (1.0 - tm)

        # Tangent & outward normal along ellipse
        ix0, iy0 = arch_pt(t0)
        ix1, iy1 = arch_pt(t1)
        ixm, iym = arch_pt(tm)
        # Elliptical outward normal at angle a: (cos(a)/a, sin(a)/b)
        nx = math.cos(angm) / DOOR_HW
        ny = math.sin(angm) / ARCH_RISE
        nl = math.hypot(nx, ny) or 1.0
        nx /= nl
        ny /= nl
        tx, ty = ny, -nx  # along arch chord

        chord_w = math.hypot(ix1 - ix0, iy1 - iy0) + 0.015
        rad_h = 0.42 if is_key else (0.31 if (k % 2 == 0) else 0.27)
        proud_z = 0.11 if is_key else 0.065

        cx = ixm + nx * (rad_h * 0.5 - 0.015)
        cy = iym + ny * (rad_h * 0.5 - 0.015)
        cz = HD + proud_z - v_depth * 0.5
        rot_z = math.atan2(ty, tx)
        s.add_bevel_box_world(
            cx, cy, cz,
            chord_w, rad_h, v_depth + (0.04 if is_key else 0.0),
            UV_ASHLAR, bevel=0.022, rot_euler=(0.0, 0.0, rot_z), uv_scale=0.55,
        )

    # Molded Impost Spring-Blocks + Alternating Dressed Jamb Quoins flanking the doorway
    for side in (-1, 1):
        # Impost capital at springline Y = ARCH_SPRING
        s.add_bevel_box_world(
            side * (DOOR_HW + 0.22), ARCH_SPRING - 0.07, HD + 0.03,
            0.48, 0.16, 0.18, UV_ASHLAR, bevel=0.022, uv_scale=0.55,
        )
        # 5 alternating ashlar jamb blocks from floor to impost
        n_jb = 5
        jb_h = (ARCH_SPRING - 0.16) / float(n_jb)
        for j in range(n_jb):
            jw = 0.42 if (j % 2 == 0) else 0.28
            yc = (j + 0.5) * jb_h
            s.add_bevel_box_world(
                side * (DOOR_HW + jw * 0.5 - 0.01), yc, HD + 0.02,
                jw, jb_h - 0.014, 0.12, UV_ASHLAR, bevel=0.020, uv_scale=0.55,
            )

    # Turned 24-Segment Limestone Wheel-Guard Bollards flanking the entrance (X = +-2.24, Z = +6.30)
    bollard_prof = [
        (0.24, -0.35),
        (0.24, 0.08),
        (0.21, 0.16),
        (0.18, 0.24),
        (0.16, 0.62),
        (0.14, 0.80),
        (0.095, 0.90),
        (0.01, 0.96),
    ]
    for side in (-1, 1):
        s.add_lathe_y(side * 2.46, HD + 0.24, bollard_prof, UV_ASHLAR, segs=24, smooth=True, cap_bot=False, cap_top=True)

    # =========================================================================
    # F. TWIN WEATHERED-OAK DOUBLE BARN DOORS SWUNG WIDE OPEN (~115 DEG!)
    # =========================================================================
    door_w = DOOR_HW - 0.03       # 1.87 m per leaf
    door_h_side = ARCH_SPRING + 0.02
    door_t = 0.075
    n_planks = 6
    plank_w = door_w / float(n_planks)

    for side, open_deg in ((-1, 114.0), (1, 118.0)):
        piv = Vector((side * (DOOR_HW - 0.02), 0.02, HD - 0.06))
        # Local door frame: u in [0 .. door_w] going from hinge toward meeting stile!
        # Closed direction: u_dir = (-side, 0, 0), front normal n_dir = (0, 0, +1).
        # Swung outward by open_deg (~115 deg): leaf swings forward (+Z) and outward (+side * X)!
        ang = math.radians(open_deg)
        # Rotate (-side, 0, 0) outward into +Z then outward +side*X:
        # At ang=0: (-side, 0, 0); at ang=90: (0, 0, +1); at ang=115: (+side*0.42, 0, +0.91)
        u_dir = Vector((-side * math.cos(ang), 0.0, math.sin(ang)))
        # Outward face normal (was +Z at ang=0; at ang=90 points +side*X; at ang=115 points (+side*0.91, 0, -0.42))
        n_dir = Vector((side * math.sin(ang), 0.0, math.cos(ang)))
        # Construct orthonormal 4x4 frame (local +X = u_dir, +Y = up, +Z = n_dir — ensure right-handed!)
        # Check cross(u_dir, up): (-sin(ang), 0, -side*cos(ang)) = -side * n_dir -> flip if needed
        x_ax = u_dir
        y_ax = Vector((0.0, 1.0, 0.0))
        z_ax = x_ax.cross(y_ax).normalized()
        # Note: if z_ax.dot(n_dir) < 0, n_sign = -1 so braces on front face sit at n_dir side!
        n_sign = 1.0 if z_ax.dot(n_dir) > 0 else -1.0

        door_rot = Matrix((
            (x_ax.x, y_ax.x, z_ax.x, 0.0),
            (x_ax.y, y_ax.y, z_ax.y, 0.0),
            (x_ax.z, y_ax.z, z_ax.z, 0.0),
            (0.0, 0.0, 0.0, 1.0),
        ))

        def door_box(lu, ly, ln_off, su, sy, sn, uv_r, bev=0.012, rot_u=0.0):
            # ln_off is along outward n_dir!
            wpos = piv + u_dir * lu + Vector((0.0, ly, 0.0)) + n_dir * ln_off
            lm = Matrix.Translation(wpos) @ door_rot
            if abs(rot_u) > 1e-4:
                lm = lm @ Matrix.Rotation(rot_u, 4, "Z")
            s.add_bmesh_beveled_box((su, sy, sn), lm, uv_r, bevel_w=bev, segs=1, uv_scale=max(su, sy, 0.5))

        # 6 Individual Vertical Oak Planks with SMOOTHLY ARCHED Curved Top Edges (zero stair-steps!)
        def arch_h_at_u(u_val):
            x_cl = max(0.0, DOOR_HW - u_val)
            return ARCH_SPRING + ARCH_RISE * math.sqrt(max(0.0, 1.0 - (x_cl / DOOR_HW) ** 2)) - 0.035

        gap = 0.008
        ht = door_t * 0.5
        for pk in range(n_planks):
            ua = pk * plank_w + gap * 0.5
            ub = (pk + 1) * plank_w - gap * 0.5
            ha = arch_h_at_u(ua)
            hb = arch_h_at_u(ub)

            def dp(lu, ly, ln):
                return piv + u_dir * lu + Vector((0.0, ly, 0.0)) + n_dir * ln

            # Front & back faces of plank (vertical wood grain V along height!)
            u_g0, u_g1 = (pk % 3) / 3.0, ((pk % 3) + 1) / 3.0
            s.add_quad(dp(ua, 0.0, ht), dp(ub, 0.0, ht), dp(ub, hb, ht), dp(ua, ha, ht),
                       UV_OAK, uvs=((u_g0, 1.0), (u_g1, 1.0), (u_g1, 0.0), (u_g0, 0.0)), ref_n=n_dir)
            s.add_quad(dp(ub, 0.0, -ht), dp(ua, 0.0, -ht), dp(ua, ha, -ht), dp(ub, hb, -ht),
                       UV_OAK, uvs=((u_g0, 1.0), (u_g1, 1.0), (u_g1, 0.0), (u_g0, 0.0)), ref_n=-n_dir)
            # Side & bottom edges (creating crisp real 3D vertical board seams!)
            s.add_quad(dp(ua, 0.0, -ht), dp(ua, 0.0, ht), dp(ua, ha, ht), dp(ua, ha, -ht), UV_OAK, ref_n=-u_dir)
            s.add_quad(dp(ub, 0.0, ht), dp(ub, 0.0, -ht), dp(ub, hb, -ht), dp(ub, hb, ht), UV_OAK, ref_n=u_dir)
            s.add_quad(dp(ua, 0.0, -ht), dp(ub, 0.0, -ht), dp(ub, 0.0, ht), dp(ua, 0.0, ht), UV_OAK, ref_n=(0, -1, 0))
            # Smoothly sloped curved top edge
            s.add_quad(dp(ua, ha, ht), dp(ub, hb, ht), dp(ub, hb, -ht), dp(ua, ha, -ht), UV_OAK, ref_n=(0, 1, 0))

        # Smooth Curved Oak Arch-Header Rim Rail sweeping seamlessly along the arched door top!
        n_arc_s = 12
        rim_t = door_t + 0.036
        rim_h = 0.115
        for k in range(n_arc_s):
            u0 = (k / float(n_arc_s)) * door_w
            u1 = ((k + 1) / float(n_arc_s)) * door_w
            h0, h1 = arch_h_at_u(u0), arch_h_at_u(u1)
            um, hm = (u0 + u1) * 0.5, (h0 + h1) * 0.5
            seg_l = math.hypot(u1 - u0, h1 - h0) + 0.012
            seg_a = math.atan2(h1 - h0, u1 - u0)
            door_box(um, hm - rim_h * 0.42, -0.008, seg_l, rim_h, rim_t, UV_OAK, bev=0.0, rot_u=seg_a)

        # Heavy Horizontal Oak Rails, Edge Stiles & Diagonal Z-Bracing on inner face (-n_dir, facing driveway!)
        rail_ys = (0.28, 1.18, 2.02)
        for ry in rail_ys:
            door_box(door_w * 0.5, ry, -(door_t * 0.5 + 0.024),
                     door_w - 0.06, 0.16, 0.048, UV_OAK, bev=0.012)
        for us in (0.09, door_w - 0.09):
            door_box(us, door_h_side * 0.5, -(door_t * 0.5 + 0.020),
                     0.15, door_h_side - 0.06, 0.042, UV_OAK, bev=0.010)
        for y_lo, y_hi in ((0.36, 1.10), (1.26, 1.94)):
            du = door_w - 0.32
            dy = y_hi - y_lo
            diag_l = math.hypot(du, dy)
            diag_a = math.atan2(dy, du)
            door_box(door_w * 0.5, (y_lo + y_hi) * 0.5, -(door_t * 0.5 + 0.018),
                     diag_l, 0.13, 0.038, UV_OAK, bev=0.010, rot_u=diag_a)

        # 3 Heavy Wrought-Iron Strap Hinges with Spear-Tip Ends & Pintle Barrels!
        for hy in (0.28, 1.18, 2.02):
            s.add_cylinder(
                piv + Vector((0.0, hy - 0.09, 0.0)) + n_dir * 0.04,
                piv + Vector((0.0, hy + 0.09, 0.0)) + n_dir * 0.04,
                0.026, 0.026, UV_IRON, segs=12,
            )
            # Forged iron straps on both faces (clean 12-tri thin bars)
            for face_s, z_off in ((-1.0, -(door_t * 0.5 + 0.056)), (1.0, (door_t * 0.5 + 0.012))):
                door_box(0.58, hy, z_off, 1.12, 0.074, 0.018, UV_IRON, bev=0.0)
                door_box(1.16, hy, z_off, 0.095, 0.095, 0.018, UV_IRON, bev=0.0, rot_u=math.pi * 0.25)

        # Wrought-Iron Escutcheon Plate & 24-Segment Ring Pull Handle (facing approaching player!)
        u_ring = door_w - 0.22
        y_ring = 1.16
        door_box(u_ring, y_ring, -(door_t * 0.5 + 0.056), 0.11, 0.24, 0.018, UV_IRON, bev=0.0)
        r_center = piv + u_dir * u_ring + Vector((0.0, y_ring - 0.07, 0.0)) - n_dir * (door_t * 0.5 + 0.088)
        ring_m = Matrix.Translation(r_center) @ door_rot
        s.add_torus(ring_m, 0.072, 0.014, UV_IRON, major_segs=24, minor_segs=8)

    # =========================================================================
    # G. MULTI-LAYER TERRACOTTA BARREL-TILE ROOF, EXPOSED RAFTERS & COPPER GUTTERS
    # =========================================================================
    ROOF_OV_X = 0.68     # Lateral overhang past walls -> X = +-5.48m
    ROOF_OV_Z = 0.58     # Gable overhang past walls -> Z = +-6.58m
    ROOF_SPAN_X = HW + ROOF_OV_X   # 5.48m
    ROOF_HALF_Z = HD + ROOF_OV_Z   # 6.58m
    PITCH = math.atan2(H_RIDGE - H_EAVE, HW)  # ~23.63 deg
    COS_P, SIN_P = math.cos(PITCH), math.sin(PITCH)
    Y_EAVE_TIP = H_RIDGE - ROOF_SPAN_X * math.tan(PITCH)  # ~3.45m at outer overhang edge
    SLOPE_LEN = math.hypot(ROOF_SPAN_X, H_RIDGE - Y_EAVE_TIP)  # ~5.98m

    # 1. Underside Timber Roof Decking & Exposed Overhanging Rafters + Purlins
    # Solid timber roof deck slab (overlaps slightly at X=0 ridge so 100% light-tight!)
    deck_t = 0.08
    for side in (-1, 1):
        dn = Vector((side * SIN_P, COS_P, 0.0))
        # Underside boarding visible inside & under eaves (extend 6cm past center ridge to seal seam!)
        p_top_b = Vector((-side * 0.06, H_RIDGE + 0.02, -ROOF_HALF_Z)) - dn * deck_t
        p_top_f = Vector((-side * 0.06, H_RIDGE + 0.02, ROOF_HALF_Z)) - dn * deck_t
        p_bot_b = Vector((side * ROOF_SPAN_X, Y_EAVE_TIP, -ROOF_HALF_Z)) - dn * deck_t
        p_bot_f = Vector((side * ROOF_SPAN_X, Y_EAVE_TIP, ROOF_HALF_Z)) - dn * deck_t
        s.add_subdiv_wall_panel(p_bot_b, p_bot_f, p_top_f, p_top_b, UV_OAK, nx_bays=5, ny_bays=2, ref_n=-dn)
        # Fascia edge board along eaves & gable verges
        p_top_b_u = Vector((0.0, H_RIDGE + 0.04, -ROOF_HALF_Z))
        p_top_f_u = Vector((0.0, H_RIDGE + 0.04, ROOF_HALF_Z))
        p_bot_b_u = Vector((side * ROOF_SPAN_X, Y_EAVE_TIP + 0.04, -ROOF_HALF_Z))
        p_bot_f_u = Vector((side * ROOF_SPAN_X, Y_EAVE_TIP + 0.04, ROOF_HALF_Z))
        # Eave fascia board
        s.add_subdiv_wall_panel(p_bot_b, p_bot_f, p_bot_f_u, p_bot_b_u, UV_OAK, nx_bays=5, ny_bays=1, ref_n=(side, 0, 0))
        # Front & rear gable bargeboard trim
        s.add_quad(p_bot_f, p_top_f, p_top_f_u, p_bot_f_u, UV_OAK, ref_n=(0, 0, 1))
        s.add_quad(p_top_b, p_bot_b, p_bot_b_u, p_top_b_u, UV_OAK, ref_n=(0, 0, -1))

    # 9 Pairs of Heavy Exposed Timber Rafters projecting cleanly under eaves!
    rafter_zs = np.linspace(-ROOF_HALF_Z + 0.30, ROOF_HALF_Z - 0.30, 9)
    for rz in rafter_zs:
        for side in (-1, 1):
            dn = Vector((side * SIN_P, COS_P, 0.0))
            mid_p = Vector((side * ROOF_SPAN_X * 0.5, (H_RIDGE + Y_EAVE_TIP) * 0.5, float(rz))) - dn * (deck_t + 0.085)
            rot_z = -side * PITCH
            s.add_box_simple(
                mid_p.x, mid_p.y, mid_p.z,
                SLOPE_LEN, 0.16, 0.11, UV_OAK, rot_euler=(0.0, 0.0, rot_z), uv_scale=2.2,
            )

    # Ridge beam + 4 longitudinal purlins projecting cleanly through gable overhangs
    s.add_box_simple(0.0, H_RIDGE - 0.24, 0.0, 0.22, 0.28, ROOF_HALF_Z * 2.0, UV_OAK, uv_scale=2.5)
    for side in (-1, 1):
        for frac in (0.36, 0.72):
            px = side * (HW * frac)
            py = roof_y_at_x(px) - 0.24
            s.add_box_simple(px, py, 0.0, 0.18, 0.20, ROOF_HALF_Z * 2.0, UV_OAK, uv_scale=2.5)

    # 2. 3D Sculpted Corrugated Terracotta Barrel-Tile Roof Slopes (24 bold barrel ribs per slope!)
    # Each barrel rib spans ridge-to-eave with 4 baked overlapping horizontal tile courses in the PBR texture.
    n_ribs = 24
    rib_w = (ROOF_HALF_Z * 2.0) / float(n_ribs)
    rib_amp = 0.082  # bold 8.2 cm 3D barrel-tile profile!
    prof_u = (0.0, 0.25, 0.50, 0.75)
    prof_h = (0.0, 0.72, 1.00, 0.72)

    for side in (-1, 1):
        dn = Vector((side * SIN_P, COS_P, 0.0))
        x0 = side * 0.08
        y0 = H_RIDGE - abs(x0) * math.tan(PITCH) + 0.04
        x1 = side * (ROOF_SPAN_X + 0.02)
        y1 = H_RIDGE - abs(x1) * math.tan(PITCH) + 0.04
        lift0 = 0.025
        lift1 = 0.055

        for r in range(n_ribs):
            z_base = -ROOF_HALF_Z + r * rib_w
            for pk in range(4):
                pk_n = (pk + 1) % 4
                za = z_base + prof_u[pk] * rib_w
                zb = z_base + (prof_u[pk_n] if pk_n > 0 else 1.0) * rib_w
                ha = prof_h[pk] * rib_amp
                hb = prof_h[pk_n] * rib_amp
                p00 = Vector((x0, y0, za)) + dn * (lift0 + ha)
                p10 = Vector((x0, y0, zb)) + dn * (lift0 + hb)
                p11 = Vector((x1, y1, zb)) + dn * (lift1 + hb)
                p01 = Vector((x1, y1, za)) + dn * (lift1 + ha)
                tu0 = ((r % 4) + prof_u[pk]) / 4.0
                tu1 = ((r % 4) + (prof_u[pk_n] if pk_n > 0 else 1.0)) / 4.0
                s.add_quad(
                    p00, p10, p11, p01, UV_TERRACOTTA,
                    uvs=((tu0, 0.0), (tu1, 0.0), (tu1, 1.0), (tu0, 1.0)),
                    ref_n=dn,
                )
            # Eave drip-end crescent cap so every barrel tile shows a hollow curved terracotta end!
            zm = z_base + 0.5 * rib_w
            p_c = Vector((x1, y1, zm)) + dn * lift1
            for pk in range(4):
                pk_n = (pk + 1) % 4
                za = z_base + prof_u[pk] * rib_w
                zb = z_base + (prof_u[pk_n] if pk_n > 0 else 1.0) * rib_w
                pa = Vector((x1, y1, za)) + dn * (lift1 + prof_h[pk] * rib_amp)
                pb = Vector((x1, y1, zb)) + dn * (lift1 + prof_h[pk_n] * rib_amp)
                s.add_tri(p_c, pa, pb, UV_TERRACOTTA, (0.5, 0.9), (0.3, 0.8), (0.7, 0.8), ref_n=(side, -0.3, 0))

    # 3. Heavy Half-Round Terracotta Ridge Cap Tiles along peak (14 overlapping curved cap tiles!)
    n_ridge = 14
    rc_len = (ROOF_HALF_Z * 2.0 + 0.08) / float(n_ridge)
    rc_r = 0.175
    rc_segs = 10
    for k in range(n_ridge):
        za = -ROOF_HALF_Z - 0.04 + k * rc_len
        zb = za + rc_len * 1.04
        for j in range(rc_segs):
            a0 = (j / float(rc_segs)) * math.pi
            a1 = ((j + 1) / float(rc_segs)) * math.pi
            # Slightly tapered barrel overlap along Z
            r_a, r_b = rc_r * 0.94, rc_r * 1.04
            x0a, y0a = math.cos(a0) * r_a, H_RIDGE + 0.04 + math.sin(a0) * r_a
            x1a, y1a = math.cos(a1) * r_a, H_RIDGE + 0.04 + math.sin(a1) * r_a
            x0b, y0b = math.cos(a0) * r_b, H_RIDGE + 0.06 + math.sin(a0) * r_b
            x1b, y1b = math.cos(a1) * r_b, H_RIDGE + 0.06 + math.sin(a1) * r_b
            rn = (math.cos((a0 + a1) * 0.5), math.sin((a0 + a1) * 0.5), 0.0)
            s.add_quad(
                (x0a, y0a, za), (x1a, y1a, za), (x1b, y1b, zb), (x0b, y0b, zb),
                UV_TERRACOTTA,
                uvs=((j / float(rc_segs), (k % 4) / 4.0), ((j + 1) / float(rc_segs), (k % 4) / 4.0),
                     ((j + 1) / float(rc_segs), ((k % 4) + 1) / 4.0), (j / float(rc_segs), ((k % 4) + 1) / 4.0)),
                ref_n=rn,
            )
        # End caps on front and rear ridge tiles
        if k == 0 or k == n_ridge - 1:
            ze = za if k == 0 else zb
            rn_z = (0, 0, -1) if k == 0 else (0, 0, 1)
            cp = (0.0, H_RIDGE + 0.05, ze)
            for j in range(rc_segs):
                a0 = (j / float(rc_segs)) * math.pi
                a1 = ((j + 1) / float(rc_segs)) * math.pi
                p0 = (math.cos(a0) * rc_r, H_RIDGE + 0.05 + math.sin(a0) * rc_r, ze)
                p1 = (math.cos(a1) * rc_r, H_RIDGE + 0.05 + math.sin(a1) * rc_r, ze)
                s.add_tri(cp, p0, p1, UV_TERRACOTTA, (0.5, 0.5), (0.2, 0.2), (0.8, 0.2), ref_n=rn_z)

    # 4. Weathered Verdigris-Copper Rainwater Gutters, Brackets & Corner Downspouts!
    gut_r = 0.085
    gut_y = Y_EAVE_TIP - 0.04
    gut_segs = 12  # half-circle = 24-segment circular resolution!
    for side in (-1, 1):
        gx = side * (ROOF_SPAN_X + 0.06)
        # Half-round copper gutter trough along full roof length (outer & inner faces)
        for j in range(gut_segs):
            a0 = math.pi + (j / float(gut_segs)) * math.pi
            a1 = math.pi + ((j + 1) / float(gut_segs)) * math.pi
            x0, y0 = gx + math.cos(a0) * gut_r, gut_y + math.sin(a0) * gut_r
            x1, y1 = gx + math.cos(a1) * gut_r, gut_y + math.sin(a1) * gut_r
            rn_out = (math.cos((a0 + a1) * 0.5), math.sin((a0 + a1) * 0.5), 0.0)
            s.add_quad(
                (x0, y0, -ROOF_HALF_Z), (x1, y1, -ROOF_HALF_Z),
                (x1, y1, ROOF_HALF_Z), (x0, y0, ROOF_HALF_Z),
                UV_COPPER, ref_n=rn_out,
            )
            # Inner gutter wall
            x0i, y0i = gx + math.cos(a0) * (gut_r - 0.014), gut_y + math.sin(a0) * (gut_r - 0.014)
            x1i, y1i = gx + math.cos(a1) * (gut_r - 0.014), gut_y + math.sin(a1) * (gut_r - 0.014)
            s.add_quad(
                (x0i, y0i, -ROOF_HALF_Z), (x1i, y1i, -ROOF_HALF_Z),
                (x1i, y1i, ROOF_HALF_Z), (x0i, y0i, ROOF_HALF_Z),
                UV_COPPER, ref_n=(-rn_out[0], -rn_out[1], 0.0),
            )
        # Wrought-iron fascia gutter support brackets (7 per side)
        for bz in np.linspace(-ROOF_HALF_Z + 0.5, ROOF_HALF_Z - 0.5, 7):
            s.add_box_simple(
                side * (ROOF_SPAN_X + 0.03), gut_y - gut_r - 0.01, float(bz),
                0.22, 0.024, 0.030, UV_IRON,
            )
        # Vertical 24-segment copper downspout at the front-corner eave (swan-neck elbow -> wall -> spout shoe!)
        dz_pipe = HD - 0.25
        xw_pipe = side * (HW + 0.14)
        # Swan-neck elbow from gutter to wall
        s.add_cylinder((gx, gut_y - gut_r, dz_pipe), (xw_pipe, gut_y - 0.42, dz_pipe), 0.048, 0.048, UV_COPPER, segs=16)
        # Main vertical 24-segment copper downspout
        s.add_cylinder((xw_pipe, gut_y - 0.40, dz_pipe), (xw_pipe, 0.22, dz_pipe), 0.048, 0.048, UV_COPPER, segs=24)
        # Bottom angled splash diverter shoe
        s.add_cylinder((xw_pipe, 0.24, dz_pipe), (xw_pipe + side * 0.20, 0.08, dz_pipe), 0.052, 0.056, UV_COPPER, segs=16)
        # 3 wrought-iron pipe collar clamps
        for cy_cl in (0.75, 1.85, 2.85):
            s.add_cylinder((xw_pipe, cy_cl - 0.025, dz_pipe), (xw_pipe, cy_cl + 0.025, dz_pipe),
                           0.060, 0.060, UV_IRON, segs=16)

    # =========================================================================
    # H. INTERIOR ARCHITECTURAL CRAFT: 4 TIMBER KING-POST TRUSSES + PROPS
    # =========================================================================
    # 2. 4 Heavy Timber King-Post Roof Trusses (Z = -3.6, -1.2, +1.2, +3.6 m)
    truss_zs = (-3.60, -1.20, 1.20, 3.60)
    y_tie = 3.58  # >= 3.45m clear height inside!
    for tz in truss_zs:
        s.add_box_simple(0.0, y_tie, tz, IW * 2.0 + 0.10, 0.22, 0.18, UV_OAK, uv_scale=2.2)
        kp_h = (H_RIDGE - 0.26) - (y_tie + 0.08)
        s.add_box_simple(0.0, y_tie + 0.08 + kp_h * 0.5, tz, 0.18, kp_h, 0.16, UV_OAK, uv_scale=1.6)
        s.add_box_simple(0.0, y_tie + 0.06, tz, 0.24, 0.34, 0.21, UV_IRON)
        for side in (-1, 1):
            p0 = Vector((side * 0.10, y_tie + 0.28, tz))
            p1 = Vector((side * 1.95, roof_y_at_x(1.95) - 0.24, tz))
            mid = (p0 + p1) * 0.5
            dl = (p1 - p0).length
            ang = math.atan2(p1.y - p0.y, p1.x - p0.x)
            s.add_box_simple(mid.x, mid.y, mid.z, dl, 0.14, 0.13, UV_OAK, rot_euler=(0.0, 0.0, ang), uv_scale=1.5)
            kb0 = Vector((side * (IW - 0.06), y_tie - 0.72, tz))
            kb1 = Vector((side * (IW - 0.78), y_tie - 0.08, tz))
            kbm = (kb0 + kb1) * 0.5
            kbl = (kb1 - kb0).length
            kba = math.atan2(kb1.y - kb0.y, kb1.x - kb0.x)
            s.add_box_simple(kbm.x, kbm.y, kbm.z, kbl, 0.13, 0.13, UV_OAK, rot_euler=(0.0, 0.0, kba), uv_scale=1.0)

    # 2. Wooden Mechanic's Workbench along rear wall (Z = -4.98m, X in [-1.6, +1.2], well behind parked car!)
    wb_x, wb_z, wb_w, wb_d, wb_h = -0.20, -4.96, 2.75, 0.78, 0.88
    s.add_bevel_box_world(wb_x, wb_h, wb_z, wb_w, 0.085, wb_d, UV_CRATE, bevel=0.014, uv_scale=1.4)
    s.add_box_simple(wb_x, wb_h + 0.08, wb_z - wb_d * 0.5 + 0.025, wb_w, 0.12, 0.045, UV_CRATE)
    s.add_box_simple(wb_x, 0.24, wb_z, wb_w - 0.14, 0.045, wb_d - 0.12, UV_OAK, uv_scale=1.5)
    for lx in (-wb_w * 0.5 + 0.12, wb_w * 0.5 - 0.12):
        for lz in (-wb_d * 0.5 + 0.10, wb_d * 0.5 - 0.10):
            s.add_box_simple(wb_x + lx, wb_h * 0.5, wb_z + lz, 0.09, wb_h - 0.04, 0.09, UV_OAK)
    s.add_bevel_box_world(wb_x - 1.05, wb_h + 0.10, wb_z + 0.28, 0.22, 0.14, 0.24, UV_IRON, bevel=0.014)
    s.add_cylinder((wb_x - 1.18, wb_h + 0.09, wb_z + 0.43), (wb_x - 0.92, wb_h + 0.09, wb_z + 0.43), 0.012, 0.012, UV_IRON, segs=10)
    s.add_bevel_box_world(wb_x + 0.68, wb_h + 0.16, wb_z - 0.06, 0.52, 0.24, 0.26, UV_DRUM_RUST, bevel=0.014, rot_euler=(0, 0.18, 0))
    s.add_bevel_box_world(wb_x - 0.35, 0.44, wb_z + 0.02, 0.58, 0.34, 0.44, UV_CRATE, bevel=0.012, rot_euler=(0, -0.10, 0))

    # 3. 3 Stacked Brand-Free Slatted Wooden Shipping Crates (Rear-Left Corner: X = +2.6..+3.8, Z = -4.9..-3.4)
    def add_detailed_crate(cx, cy_bot, cz, size_m, yaw_rad):
        hs = size_m * 0.5
        rot = (0.0, yaw_rad, 0.0)
        s.add_bevel_box_world(cx, cy_bot + hs, cz, size_m - 0.055, size_m - 0.055, size_m - 0.055,
                              UV_CRATE, bevel=0.012, rot_euler=rot, uv_scale=size_m)
        rm = Matrix.Translation((cx, cy_bot + hs, cz)) @ Euler(rot, "XYZ").to_matrix().to_4x4()
        bw = 0.068
        for sy_s in (-1, 1):
            for sz_s in (-1, 1):
                m = rm @ Matrix.Translation((0.0, sy_s * (hs - bw * 0.45), sz_s * (hs - bw * 0.45)))
                s.add_bmesh_beveled_box((size_m, bw, bw), m, UV_OAK, bevel_w=0.0, uv_scale=size_m)
            for sx_s in (-1, 1):
                m = rm @ Matrix.Translation((sx_s * (hs - bw * 0.45), sy_s * (hs - bw * 0.45), 0.0))
                s.add_bmesh_beveled_box((bw, bw, size_m), m, UV_OAK, bevel_w=0.0, uv_scale=size_m)
        for sx_s in (-1, 1):
            for sz_s in (-1, 1):
                m = rm @ Matrix.Translation((sx_s * (hs - bw * 0.45), 0.0, sz_s * (hs - bw * 0.45)))
                s.add_bmesh_beveled_box((bw, size_m - bw, bw), m, UV_OAK, bevel_w=0.0, uv_scale=size_m)

    add_detailed_crate(3.38, 0.0, -4.52, 0.96, 0.14)
    add_detailed_crate(2.42, 0.0, -4.64, 0.82, -0.22)
    add_detailed_crate(3.26, 0.96, -4.46, 0.72, 0.42)

    # 4. Pair of 24-Segment Brand-Free Vintage Steel Oil Drums (Rear-Right Corner: X = -3.35..-2.65, Z = -4.65..-3.95)
    drum_prof = [
        (0.285, 0.00),
        (0.294, 0.04),
        (0.286, 0.28),
        (0.304, 0.31),  # lower rolled rib
        (0.286, 0.34),
        (0.286, 0.56),
        (0.304, 0.59),  # upper rolled rib
        (0.286, 0.62),
        (0.286, 0.86),
        (0.296, 0.89),  # top chime lip
        (0.270, 0.87),  # recessed top head
    ]
    for dx, dz, uv_d in ((-3.45, -4.55, UV_DRUM_OLIVE), (-2.76, -4.32, UV_DRUM_RUST)):
        s.add_lathe_y(dx, dz, drum_prof, uv_d, segs=24, smooth=True, cap_bot=False, cap_top=True)
        # 2 steel bung caps on top head
        s.add_cylinder((dx + 0.11, 0.865, dz + 0.06), (dx + 0.11, 0.892, dz + 0.06), 0.032, 0.032, UV_IRON, segs=12)
        s.add_cylinder((dx - 0.10, 0.865, dz - 0.05), (dx - 0.10, 0.888, dz - 0.05), 0.018, 0.018, UV_IRON, segs=12)

    # 5. Leaning Classic Spoked Spare Wheel against Right Interior Wall (X = -3.96, Z = -1.65)
    wheel_r = 0.34
    wh_m = (
        Matrix.Translation((-3.94, wheel_r + 0.01, -1.65))
        @ Euler((0.0, math.pi * 0.5 + 0.08, -0.22), "XYZ").to_matrix().to_4x4()
    )
    # 24-segment tire torus + rim barrel + center hub + 8 classic steel spokes
    s.add_torus(wh_m, 0.255, 0.095, UV_TIRE, major_segs=24, minor_segs=8)
    s.add_torus(wh_m, 0.180, 0.024, UV_IRON, major_segs=24, minor_segs=6)
    s.add_cylinder(wh_m @ Vector((0, 0, -0.07)), wh_m @ Vector((0, 0, 0.07)), 0.055, 0.055, UV_IRON, segs=12)
    for sp in range(8):
        ang = (sp / 8.0) * math.tau
        p_in = wh_m @ Vector((math.cos(ang) * 0.048, math.sin(ang) * 0.048, 0.02))
        p_out = wh_m @ Vector((math.cos(ang) * 0.175, math.sin(ang) * 0.175, -0.01))
        s.add_cylinder(p_in, p_out, 0.008, 0.008, UV_IRON, segs=6, cap0=False, cap1=False)

    # 6. Stacked Seasoned Oak Planks & Golden Mediterranean Hay Bale (Left Interior Wall, X = +3.55, Z = +1.4..+3.2)
    s.add_bevel_box_world(3.58, 0.27, 2.35, 0.88, 0.54, 1.12, UV_HAY, bevel=0.045, rot_euler=(0, 0.08, 0), uv_scale=0.9)
    for bz_tw in (2.06, 2.64):
        s.add_box_simple(3.58, 0.27, bz_tw, 0.90, 0.56, 0.024, UV_OAK, rot_euler=(0, 0.08, 0))
    for k in range(3):
        s.add_box_simple(3.72 - k * 0.04, 0.055 + k * 0.075, -0.55 + k * 0.12,
                         0.44, 0.068, 2.15, UV_CRATE, rot_euler=(0, 0.05 * k, 0), uv_scale=1.6)

    # =========================================================================
    # I. TWO WARM HANGING WROUGHT-IRON BARN LANTERNS (EMISSIVE AMBER GLOW!)
    # =========================================================================
    # Lantern 1: Suspended visibly right inside the arched doorway crown (Z = +5.22m, bottom at Y = 2.68m -> clears all cars/SUVs & visible from outside!)
    # Lantern 2: Rear workshop bay above workbench (Z = -3.60m, bottom at Y = 2.86m)
    lanterns = [
        (0.0, 3.02, 5.22, 3.55),    # hung cleanly inside the front entrance arch crown!
        (0.0, 3.20, -3.60, 3.58),   # hung directly beneath rear timber truss tie-beam!
    ]
    for lx, ly_base, lz, ly_hang in lanterns:
        # Iron suspension rod/chain up to beam
        s.add_cylinder((lx, ly_base + 0.16, lz), (lx, ly_hang, lz), 0.015, 0.015, UV_IRON, segs=10)
        # 24-segment turned wrought-iron conical hood & crown cap
        hood_prof = [
            (0.24, ly_base + 0.01),
            (0.23, ly_base + 0.03),
            (0.14, ly_base + 0.11),
            (0.075, ly_base + 0.16),
            (0.045, ly_base + 0.21),
            (0.01, ly_base + 0.23),
        ]
        s.add_lathe_y(lx, lz, hood_prof, UV_IRON, segs=24, smooth=True, cap_bot=True, cap_top=True)
        # Bottom wrought-iron base cup & finial
        cup_prof = [
            (0.01, ly_base - 0.34),
            (0.045, ly_base - 0.29),
            (0.12, ly_base - 0.25),
            (0.13, ly_base - 0.22),
            (0.10, ly_base - 0.21),
        ]
        s.add_lathe_y(lx, lz, cup_prof, UV_IRON, segs=24, smooth=True, cap_bot=True, cap_top=True)
        # 4 protective wrought-iron lantern cage ribs
        for k in range(4):
            ang = (k / 4.0) * math.tau + math.pi * 0.25
            rx, rz = math.cos(ang) * 0.135, math.sin(ang) * 0.135
            s.add_cylinder((lx + rx, ly_base + 0.02, lz + rz), (lx + rx * 0.85, ly_base - 0.23, lz + rz * 0.85),
                           0.009, 0.009, UV_IRON, segs=6, cap0=False, cap1=False)
        # 24-Segment Warm Amber Seeded Glass Globe (SEPARATE EMISSIVE PART `Barn_Lantern_Glow`!)
        glass_prof = [
            (0.088, ly_base - 0.22),
            (0.116, ly_base - 0.16),
            (0.122, ly_base - 0.10),
            (0.112, ly_base - 0.04),
            (0.086, ly_base + 0.02),
        ]
        g.add_lathe_y(lx, lz, glass_prof, UV_AMBER, segs=24, smooth=True, cap_bot=True, cap_top=True)

    return [s, g]


# ---------------------------------------------------------------------------
# 4. EXPORT SCHEUNE.BIN + SCHEUNE.JSON (EXACT OMEGASIM vfModellDaten FORMAT)
# ---------------------------------------------------------------------------
def _dedup_part(verts, idxs):
    """Welds identical (pos, normal, uv) vertices per part to minimize scheune.bin size & GPU vertex cache misses."""
    key_map = {}
    new_verts = []
    remap = []
    for v in verts:
        k = (
            int(round(v[0] * 10000.0)),
            int(round(v[1] * 10000.0)),
            int(round(v[2] * 10000.0)),
            int(round(v[3] * 100.0)),
            int(round(v[4] * 100.0)),
            int(round(v[5] * 100.0)),
            int(round(v[6] * 4096.0)),
            int(round(v[7] * 4096.0)),
        )
        idx = key_map.get(k)
        if idx is None:
            idx = len(new_verts)
            key_map[k] = idx
            new_verts.append(v)
        remap.append(idx)
    new_idxs = [remap[i] for i in idxs]
    return new_verts, new_idxs


def export_barn_model(parts):
    ecken = []
    indizes = []
    teile = []
    min_p = [1e9, 1e9, 1e9]
    max_p = [-1e9, -1e9, -1e9]

    for pb in parts:
        pverts, pidxs = _dedup_part(pb.verts, pb.idxs)
        nv = len(pverts)
        ni = len(pidxs)
        assert nv > 0 and ni > 0, f"{pb.name}: empty mesh"
        assert nv < 65536, f"{pb.name}: vertex count {nv} exceeds Uint16 limit!"
        ecke0 = len(ecken)
        index0 = len(indizes)
        for v in pverts:
            assert all(math.isfinite(c) for c in v), f"{pb.name}: NaN/Inf vertex"
            for ax in range(3):
                if v[ax] < min_p[ax]:
                    min_p[ax] = v[ax]
                if v[ax] > max_p[ax]:
                    max_p[ax] = v[ax]
        ecken.extend(pverts)
        indizes.extend(pidxs)
        t_entry = {
            "name": pb.name,
            "rolle": pb.rolle,
            "gruppe": pb.gruppe,
            "tex": pb.tex,
            "ecke0": ecke0,
            "ecken": nv,
            "index0": index0,
            "indizes": ni,
        }
        if pb.emissive is not None:
            t_entry["emissive"] = pb.emissive
        teile.append(t_entry)
        print(f"  Part {pb.name:20s} verts={nv:6d} tris={ni // 3:6d} rolle={pb.rolle}")

    assert len(ecken) < 65536, f"Total verts {len(ecken)} exceeds Uint16!"
    bin_path = os.path.join(CC_DIR, "scheune.bin")
    json_path = os.path.join(CC_DIR, "scheune.json")

    index_ab = len(ecken) * 32
    with open(bin_path, "wb") as f:
        for v in ecken:
            f.write(struct.pack("<8f", *v))
        f.write(struct.pack("<%dH" % len(indizes), *indizes))

    sz = os.path.getsize(bin_path)
    assert sz == index_ab + len(indizes) * 2

    meta = {
        "name": "Costa Corsa Mediterranean Stone Barn",
        "kennung": "costa_corsa_scheune",
        "quelle": "OmegaSim Eigenbau (Blender 5.3 Cycles, tools/strecken/costa_corsa_barn_blender.py)",
        "lizenz": "AGPL-3.0 (OmegaSim Original)",
        "koordinaten": "m; +x links, +y oben, +z vorn (Eingang)",
        "ecken": len(ecken),
        "indizes": len(indizes),
        "indexAb": index_ab,
        "schritt": 32,
        "bounds": {
            "min": [round(x, 3) for x in min_p],
            "max": [round(x, 3) for x in max_p],
        },
        "interiorFloorY": 0.0,
        "plinthBottomY": -1.80,
        "doorFacing": "+Z",
        "carParkingLocal": [0.0, 0.0, -1.0],
        "pbr": {
            "tex": "tex/scheune_albedo.webp",
            "orm": "tex/scheune_orm.webp",
            "nrm": "tex/scheune_nrm.webp",
        },
        "teile": teile,
    }
    with io.open(json_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)

    print(
        f"Exported scheune.bin ({sz / 1024:.1f} KB) + scheune.json | "
        f"verts={len(ecken)} tris={len(indizes) // 3} | "
        f"bounds X=[{min_p[0]:.2f},{max_p[0]:.2f}] Y=[{min_p[1]:.2f},{max_p[1]:.2f}] Z=[{min_p[2]:.2f},{max_p[2]:.2f}]"
    )
    return bin_path, json_path, meta


# ---------------------------------------------------------------------------
# 5. VERIFY & EXPORT 5 COSTA CORSA BARN LOCATIONS (scheunen.json)
# ---------------------------------------------------------------------------
def build_and_verify_scheunen_json():
    """Audits all 5 scenic Costa Corsa barn locations against terrain.bin, surface.bin,
    roads.json (roads, bridges, tunnels, hubs), trees.bin, szene_chunks/*.bin,
    and all 6 Blitzer + 12 Holzkisten challenge positions, then saves scheunen.json.
    """
    with open(os.path.join(CC_DIR, "roads.json"), "r", encoding="utf-8") as f:
        rj = json.load(f)

    terr_u16 = np.fromfile(os.path.join(CC_DIR, "terrain.bin"), dtype="<u2").reshape(OW_GRID, OW_GRID)
    height_m = -30.0 + terr_u16.astype(np.float64) * (340.0 / 65535.0)
    surf = np.fromfile(os.path.join(CC_DIR, "surface.bin"), dtype=np.uint8).reshape(OW_GRID, OW_GRID)

    def terrain_y(mx, mz):
        gx = min(max((mx + OW_HALF_M) / OW_STEP_M, 0.0), OW_GRID - 1.0001)
        gz = min(max((mz + OW_HALF_M) / OW_STEP_M, 0.0), OW_GRID - 1.0001)
        ix, iz = int(gx), int(gz)
        fx, fz = gx - ix, gz - iz
        h0 = height_m[iz, ix] + (height_m[iz, ix + 1] - height_m[iz, ix]) * fx
        h1 = height_m[iz + 1, ix] + (height_m[iz + 1, ix + 1] - height_m[iz + 1, ix]) * fx
        return h0 + (h1 - h0) * fz

    def surface_mat(mx, mz):
        gx = min(max((mx + OW_HALF_M) / OW_STEP_M, 0.0), OW_GRID - 1.0001)
        gz = min(max((mz + OW_HALF_M) / OW_STEP_M, 0.0), OW_GRID - 1.0001)
        ix = int(gx) + (1 if (gx - int(gx)) > 0.5 else 0)
        iz = int(gz) + (1 if (gz - int(gz)) > 0.5 else 0)
        return int(surf[min(iz, OW_GRID - 1), min(ix, OW_GRID - 1)])

    def slope_deg(mx, mz):
        gx = min(max((mx + OW_HALF_M) / OW_STEP_M, 0.0), OW_GRID - 1.0001)
        gz = min(max((mz + OW_HALF_M) / OW_STEP_M, 0.0), OW_GRID - 1.0001)
        ix, iz = int(gx), int(gz)
        fx, fz = gx - ix, gz - iz
        dhdx = ((height_m[iz, ix + 1] - height_m[iz, ix]) * (1.0 - fz)
                + (height_m[iz + 1, ix + 1] - height_m[iz + 1, ix]) * fz) / OW_STEP_M
        dhdz = ((height_m[iz + 1, ix] - height_m[iz, ix]) * (1.0 - fx)
                + (height_m[iz + 1, ix + 1] - height_m[iz, ix + 1]) * fx) / OW_STEP_M
        return math.degrees(math.atan(math.hypot(dhdx, dhdz)))

    # Spatial obstacle clouds
    trees_i16 = np.fromfile(os.path.join(CC_DIR, "trees.bin"), dtype="<i2").reshape(-1, 4)
    tree_xy = np.stack([trees_i16[:, 0] * 0.25, trees_i16[:, 2] * 0.25], axis=1)

    sc_list = []
    for cf in sorted(glob.glob(os.path.join(CC_DIR, "szene_chunks", "c_*.bin"))):
        arr = np.fromfile(cf, dtype="<f4").reshape(-1, 11)
        sc_list.append(arr[:, [0, 2]] / MASSSTAB)
    szene_xy = np.vstack(sc_list) if sc_list else np.zeros((0, 2))
    szene_cell = np.unique(np.round(szene_xy * 0.5).astype(np.int32), axis=0).astype(np.float64) * 2.0

    seg_a, seg_b, seg_hw, seg_id = [], [], [], []
    roads_by_id = {}
    for rd in rj.get("roads", []):
        roads_by_id[rd["id"]] = rd
        pts = rd["pts"]
        hw = float(rd.get("width", 8.0)) * 0.5
        for i in range(len(pts) - 1):
            seg_a.append([pts[i][0], pts[i][2]])
            seg_b.append([pts[i + 1][0], pts[i + 1][2]])
            seg_hw.append(hw)
            seg_id.append(rd["id"])
    seg_a = np.array(seg_a, dtype=np.float64)
    seg_b = np.array(seg_b, dtype=np.float64)
    seg_ab = seg_b - seg_a
    seg_l2 = np.maximum(np.sum(seg_ab * seg_ab, axis=1), 1e-6)
    seg_hw = np.array(seg_hw, dtype=np.float64)

    bt_a, bt_b, bt_hw = [], [], []
    for coll in (rj.get("bridges", []), rj.get("tunnels", [])):
        for item in coll:
            pts = item["pts"]
            hw = float(item.get("width", 10.0)) * 0.5
            for i in range(len(pts) - 1):
                bt_a.append([pts[i][0], pts[i][2]])
                bt_b.append([pts[i + 1][0], pts[i + 1][2]])
                bt_hw.append(hw)
    bt_a = np.array(bt_a, dtype=np.float64)
    bt_b = np.array(bt_b, dtype=np.float64)
    bt_ab = bt_b - bt_a
    bt_l2 = np.maximum(np.sum(bt_ab * bt_ab, axis=1), 1e-6)
    bt_hw = np.array(bt_hw, dtype=np.float64)

    chal_specs = [
        ("coastal_corniche", 0.60), ("autostrada_ring", 0.22), ("autostrada_ring", 0.80),
        ("via_centrale", 0.60), ("aero_runway", 0.50), ("passo_west_touge", 0.12),
        ("porto_harbor_mole", 0.25), ("porto_piazza_rbt", 0.25), ("porto_oldtown_cobble", 0.35),
        ("bay_shore_road", 0.45), ("faro_island_loop", 0.50), ("aero_taxiway", 0.45),
        ("aero_club_circuit", 0.12), ("valle_rally_main", 0.15), ("valle_rally_main", 0.55),
        ("mx_track_main", 0.12), ("vineyard_ridge", 0.50), ("passo_nw_belvedere", 0.45),
    ]
    chal_xy = np.array([
        [roads_by_id[rid]["pts"][min(max(int(fr * (len(roads_by_id[rid]["pts"]) - 1)), 0), len(roads_by_id[rid]["pts"]) - 1)][0],
         roads_by_id[rid]["pts"][min(max(int(fr * (len(roads_by_id[rid]["pts"]) - 1)), 0), len(roads_by_id[rid]["pts"]) - 1)][2]]
        for rid, fr in chal_specs if rid in roads_by_id
    ], dtype=np.float64)

    # 5 hand-verified, ultra-flat, scenic, distinct-biome Costa Corsa Barn Sites!
    planned = [
        {
            "id": "barn_boxer950",
            "autoId": "boxer950",
            "autoName": "Boxer 950 Gruppe-B (1986)",
            "region": "Passo Alto Alpine Ridge / Pine Overlook",
            "zoneId": "passo_alto",
            "x": -1018.0,
            "z": -1150.0,
            "hint": "Hoch oben am Passo-Alto-Gipfelkamm abseits der Strada Panoramica.",
        },
        {
            "id": "barn_mercora300",
            "autoId": "mercora300",
            "autoName": "Mercora 300 Flügeltürer (1955)",
            "region": "Faro Corsa Coastal Cliff / Lighthouse Promontory",
            "zoneId": "baia",
            "x": -288.0,
            "z": 904.0,
            "hint": "Auf der Küstenanhöhe über der Baia di Corsa mit Blick zum Leuchtturm.",
        },
        {
            "id": "barn_kurogane280",
            "autoId": "kurogane280",
            "autoName": "Kurogane Z280 (1975)",
            "region": "Valle Pini Rally Valley Clearing",
            "zoneId": "valle_pini",
            "x": 68.0,
            "z": -1180.0,
            "hint": "Versteckt auf einer sonnigen Pinien-Lichtung neben der Rallye-Schotteretappe.",
        },
        {
            "id": "barn_archer64",
            "autoId": "archer64",
            "autoName": "Archer DB Klassik (1964)",
            "region": "Porto Corsa Olive Grove Hillside",
            "zoneId": "borgo",
            "x": 690.0,
            "z": 750.0,
            "hint": "Zwischen Olivenbäumen am sonnigen Hügel oberhalb der Altstadt von Porto Corsa.",
        },
        {
            "id": "barn_torero85",
            "autoId": "torero85",
            "autoName": "Torero 85 Keil (1985)",
            "region": "Costa Sud / Aerodromo Coastal Dunes Edge",
            "zoneId": "dune_park",
            "x": -1476.0,
            "z": 938.0,
            "hint": "Am goldenen Dünenrand der Costa Sud nahe der Küsten-Corniche.",
        },
    ]

    verified = []
    print("\n=== VERIFYING 5 COSTA CORSA BARN SITES ===")
    for item in planned:
        mx, mz = float(item["x"]), float(item["z"])
        y0 = terrain_y(mx, mz)
        m0 = surface_mat(mx, mz)
        assert y0 > 1.5, f"{item['id']}: elevation too low ({y0})"
        assert m0 != 0 and m0 < 8, f"{item['id']}: invalid surface mat {m0}"

        p = np.array([mx, mz], dtype=np.float64)
        t = np.clip(np.sum((p - seg_a) * seg_ab, axis=1) / seg_l2, 0.0, 1.0)
        proj = seg_a + seg_ab * t[:, None]
        ds = np.hypot(proj[:, 0] - mx, proj[:, 1] - mz)
        bi = int(np.argmin(ds))
        rd_d = float(ds[bi])
        rd_edge = float(np.min(ds - seg_hw))
        rd_pt = proj[bi]
        rid = seg_id[bi]
        assert 18.0 <= rd_d <= 90.0 and rd_edge >= 12.0, f"{item['id']}: road dist {rd_d}/{rd_edge} out of bounds"

        fx, fz = rd_pt[0] - mx, rd_pt[1] - mz
        fl = math.hypot(fx, fz)
        fx /= fl
        fz /= fl
        rx, rz = -fz, fx
        h_deg = (math.degrees(math.atan2(fx, -fz)) + 360.0) % 360.0

        # Verify 10x12m footprint across 7x7 grid
        ys, sls = [], []
        for lx in np.linspace(-5.0, 5.0, 7):
            for lz in np.linspace(-6.0, 6.0, 7):
                qx, qz = mx + rx * lx + fx * lz, mz + rz * lx + fz * lz
                qm = surface_mat(qx, qz)
                qy = terrain_y(qx, qz)
                assert qm != 0 and qm < 8, f"{item['id']}: footprint overlaps water/road mat={qm}"
                assert qy > 1.0, f"{item['id']}: footprint corner y={qy}"
                ys.append(qy)
                sls.append(slope_deg(qx, qz))
        max_sl = max(sls)
        dy_span = max(ys) - min(ys)
        assert max_sl < 9.0, f"{item['id']}: slope {max_sl:.2f} >= 9 deg"
        assert dy_span < 1.2, f"{item['id']}: elevation span {dy_span:.2f}m too large"

        # Approach corridor check
        app_sl = 0.0
        app_tr = 999.0
        for sd in np.linspace(6.0, max(7.0, rd_edge), 15):
            ax, az = mx + fx * sd, mz + fz * sd
            assert surface_mat(ax, az) != 0, f"{item['id']}: approach crosses water"
            app_sl = max(app_sl, slope_deg(ax, az))
            app_tr = min(app_tr, float(np.min(np.hypot(tree_xy[:, 0] - ax, tree_xy[:, 1] - az))))
        assert app_sl < 12.0, f"{item['id']}: approach slope {app_sl:.1f}"
        assert app_tr >= 8.0, f"{item['id']}: tree blocks approach ({app_tr:.1f}m)"

        # Obstacles clearance
        tb = np.clip(np.sum((p - bt_a) * bt_ab, axis=1) / bt_l2, 0.0, 1.0)
        pbt = bt_a + bt_ab * tb[:, None]
        min_bt = float(np.min(np.hypot(pbt[:, 0] - mx, pbt[:, 1] - mz) - bt_hw))
        min_tr = float(np.min(np.hypot(tree_xy[:, 0] - mx, tree_xy[:, 1] - mz)))
        min_sc = float(np.min(np.hypot(szene_cell[:, 0] - mx, szene_cell[:, 1] - mz)))
        min_ch = float(np.min(np.hypot(chal_xy[:, 0] - mx, chal_xy[:, 1] - mz)))
        assert min_bt >= 30.0, f"{item['id']}: too close to bridge/tunnel ({min_bt:.1f}m)"
        assert min_tr >= 14.0, f"{item['id']}: too close to tree ({min_tr:.1f}m)"
        assert min_sc >= 40.0, f"{item['id']}: too close to scenery ({min_sc:.1f}m)"
        assert min_ch >= 50.0, f"{item['id']}: too close to blitzer/kiste ({min_ch:.1f}m)"

        entry = {
            "id": item["id"],
            "autoId": item["autoId"],
            "autoName": item["autoName"],
            "region": item["region"],
            "zoneId": item["zoneId"],
            "x": round(mx, 2),
            "yM": round(y0, 2),
            "z": round(mz, 2),
            "hDeg": round(h_deg, 1),
            "slopeDeg": round(max_sl, 2),
            "elevationSpanM": round(dy_span, 2),
            "surfaceMat": m0,
            "roadId": rid,
            "roadDistM": round(rd_d, 1),
            "approachSlopeDeg": round(app_sl, 1),
            "minTreeDistM": round(min_tr, 1),
            "minSceneryDistM": round(min_sc, 1),
            "minBridgeTunnelDistM": round(min_bt, 1),
            "minChallengeDistM": round(min_ch, 1),
            "hint": item["hint"],
        }
        verified.append(entry)
        print(
            f"  OK {entry['id']:16s} ({entry['x']:7.1f}, y={entry['yM']:6.2f}, {entry['z']:7.1f}) "
            f"h={entry['hDeg']:5.1f} sl={entry['slopeDeg']:.2f}deg span={entry['elevationSpanM']:.2f}m "
            f"rd={entry['roadDistM']:.1f}m({rid}) tr={min_tr:.1f}m sc={min_sc:.1f}m mat={m0}"
        )

    # Verify pairwise barn separation (>= 500m apart!)
    for i in range(len(verified)):
        for j in range(i + 1, len(verified)):
            d = math.hypot(verified[i]["x"] - verified[j]["x"], verified[i]["z"] - verified[j]["z"])
            assert d >= 500.0, f"Barns {verified[i]['id']} and {verified[j]['id']} too close ({d:.1f}m)"

    out_path = os.path.join(CC_DIR, "scheunen.json")
    payload = {
        "version": 1,
        "mesh": "scheune.json",
        "bin": "scheune.bin",
        "textures": {
            "albedo": "tex/scheune_albedo.webp",
            "normal": "tex/scheune_nrm.webp",
            "orm": "tex/scheune_orm.webp",
        },
        "carParkingLocal": [0.0, 0.0, -1.0],
        "doorFacing": "+Z",
        "barns": verified,
    }
    with io.open(out_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    print(f"Saved {out_path} ({len(verified)} verified barns)")
    return out_path, verified


# ---------------------------------------------------------------------------
# 6. CYCLES 2x2 PROOF SHEET RENDER FROM REAL EXPORTED SCHEUNE.BIN + WEBP MAPS
# ---------------------------------------------------------------------------
def _import_exported_barn_to_blender(meta, bin_path, albedo_path, nrm_path, orm_path):
    """Loads the ACTUAL exported scheune.bin & WebP PBR textures into Blender 5.3 Cycles!
    Converts OmegaSim (x, y_up, z_fwd) -> Blender (x, -z_fwd, y_up) and flips V -> 1-V.
    """
    with open(bin_path, "rb") as f:
        raw = f.read()
    nv = int(meta["ecken"])
    ni = int(meta["indizes"])
    idx_ab = int(meta["indexAb"])
    v_arr = np.frombuffer(raw, dtype="<f4", count=nv * 8, offset=0).reshape(nv, 8)
    i_arr = np.frombuffer(raw, dtype="<u2", count=ni, offset=idx_ab)

    img_alb = bpy.data.images.load(albedo_path)
    img_nrm = bpy.data.images.load(nrm_path)
    img_nrm.colorspace_settings.name = "Non-Color"
    img_orm = bpy.data.images.load(orm_path)
    img_orm.colorspace_settings.name = "Non-Color"

    def make_pbr_mat(name, is_emissive=False):
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        nt = mat.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

        t_alb = nt.nodes.new("ShaderNodeTexImage")
        t_alb.image = img_alb
        t_orm = nt.nodes.new("ShaderNodeTexImage")
        t_orm.image = img_orm
        t_nrm = nt.nodes.new("ShaderNodeTexImage")
        t_nrm.image = img_nrm

        sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(t_orm.outputs["Color"], sep.inputs["Color"])

        # Multiply baked AO (ORM.R) gently into Albedo for Cycles verification
        mix_ao = nt.nodes.new("ShaderNodeMix")
        mix_ao.data_type = "RGBA"
        mix_ao.blend_type = "MULTIPLY"
        mix_ao.inputs["Factor"].default_value = 0.72
        nt.links.new(t_alb.outputs["Color"], mix_ao.inputs["A"])
        nt.links.new(sep.outputs["Red"], mix_ao.inputs["B"])
        nt.links.new(mix_ao.outputs["Result"], bsdf.inputs["Base Color"])

        nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
        nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

        nrm_map = nt.nodes.new("ShaderNodeNormalMap")
        nrm_map.inputs["Strength"].default_value = 0.85
        nt.links.new(t_nrm.outputs["Color"], nrm_map.inputs["Color"])
        nt.links.new(nrm_map.outputs["Normal"], bsdf.inputs["Normal"])

        if is_emissive:
            bsdf.inputs["Emission Color"].default_value = (1.0, 0.62, 0.18, 1.0)
            bsdf.inputs["Emission Strength"].default_value = 18.0
            bsdf.inputs["Roughness"].default_value = 0.15
        return mat, bsdf

    mat_struct, _ = make_pbr_mat("Barn_Structure_PBR", is_emissive=False)
    mat_glow, bsdf_glow = make_pbr_mat("Barn_Lantern_Glow_PBR", is_emissive=True)

    objs = []
    for part in meta["teile"]:
        e0 = int(part["ecke0"])
        ne = int(part["ecken"])
        i0 = int(part["index0"])
        ni_p = int(part["indizes"])
        pv = v_arr[e0:e0 + ne]
        pi = i_arr[i0:i0 + ni_p]

        # OmegaSim (x, y_up, z_fwd) -> Blender (x, -z_fwd, y_up)
        bverts = [(float(r[0]), float(-r[2]), float(r[1])) for r in pv]
        faces = [(int(pi[k]), int(pi[k + 1]), int(pi[k + 2])) for k in range(0, len(pi), 3)]
        me = bpy.data.meshes.new(part["name"])
        me.from_pydata(bverts, [], faces)
        uv_layer = me.uv_layers.new(name="UVMap")
        for poly in me.polygons:
            for li in poly.loop_indices:
                vi = me.loops[li].vertex_index
                uv_layer.data[li].uv = (float(pv[vi, 6]), 1.0 - float(pv[vi, 7]))
        me.update()
        # Apply custom split normals from exported .bin for 100% faithful normal verification!
        bnorms = [(float(r[3]), float(-r[5]), float(r[4])) for r in pv]
        loop_norms = [bnorms[me.loops[li].vertex_index] for li in range(len(me.loops))]
        me.normals_split_custom_set(loop_norms)

        obj = bpy.data.objects.new(part["name"], me)
        is_em = part.get("rolle") == "scheinwerfer"
        obj.data.materials.append(mat_glow if is_em else mat_struct)
        bpy.context.scene.collection.objects.link(obj)
        objs.append(obj)

    return objs, bsdf_glow


def render_cycles_proof_sheet(meta, bin_path, albedo_path, nrm_path, orm_path):
    """Renders a 2x2 Cycles proof sheet (960x640 per panel -> 1920x1280 composite)
    directly from the actual exported scheune.bin and WebP PBR textures!
    """
    os.makedirs(PROOF_DIR, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 36
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.025
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 3
    scene.render.resolution_x = 960
    scene.render.resolution_y = 640
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"

    # Import real exported barn geometry & WebP PBR textures
    _, bsdf_glow = _import_exported_barn_to_blender(meta, bin_path, albedo_path, nrm_path, orm_path)

    # Mediterranean terrain pad around the barn (Z=-0.04m with gravel/grass apron)
    ground_mat = bpy.data.materials.new("MedGround")
    ground_mat.use_nodes = True
    gnt = ground_mat.node_tree
    gbsdf = gnt.nodes.get("Principled BSDF")
    gbsdf.inputs["Roughness"].default_value = 0.90
    tex_noise = gnt.nodes.new("ShaderNodeTexNoise")
    tex_noise.inputs["Scale"].default_value = 0.18
    tex_noise.inputs["Detail"].default_value = 6.0
    ramp = gnt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.30
    ramp.color_ramp.elements[0].color = (0.16, 0.14, 0.08, 1.0)
    ramp.color_ramp.elements[1].position = 0.72
    ramp.color_ramp.elements[1].color = (0.28, 0.25, 0.15, 1.0)
    gnt.links.new(tex_noise.outputs["Fac"], ramp.inputs["Fac"])
    gnt.links.new(ramp.outputs["Color"], gbsdf.inputs["Base Color"])

    bpy.ops.mesh.primitive_plane_add(size=120.0, location=(0.0, 0.0, -0.05))
    g_obj = bpy.context.active_object
    g_obj.data.materials.append(ground_mat)

    # World sky (Nishita daylight by default, switched to warm Mediterranean dusk for panel 3)
    world = bpy.data.worlds.new("MedSky")
    scene.world = world
    world.use_nodes = True
    wnt = world.node_tree
    wnt.nodes.clear()
    w_out = wnt.nodes.new("ShaderNodeOutputWorld")
    w_bg = wnt.nodes.new("ShaderNodeBackground")
    w_sky = wnt.nodes.new("ShaderNodeTexSky")
    w_sky.sky_type = "MULTIPLE_SCATTERING"
    w_sky.sun_disc = True
    w_sky.sun_elevation = math.radians(34.0)
    w_sky.sun_rotation = math.radians(42.0)
    if hasattr(w_sky, "air_density"):
        w_sky.air_density = 1.2
    if hasattr(w_sky, "aerosol_density"):
        w_sky.aerosol_density = 1.4
    elif hasattr(w_sky, "dust_density"):
        w_sky.dust_density = 1.4
    w_bg.inputs["Strength"].default_value = 0.65
    wnt.links.new(w_sky.outputs["Color"], w_bg.inputs["Color"])
    wnt.links.new(w_bg.outputs["Background"], w_out.inputs["Surface"])

    # Warm amber lantern point lights matching the 2 hanging iron lanterns!
    # OmegaSim (0, 2.92, +5.22) -> Blender (0, -5.22, 2.92); (0, 3.10, -3.60) -> Blender (0, +3.60, 3.10)
    lantern_lights = []
    for lname, loc, energy in (
        ("LanternFront", (0.0, -5.22, 2.92), 180.0),
        ("LanternRear", (0.0, 3.60, 3.10), 220.0),
    ):
        ld = bpy.data.lights.new(lname, type="POINT")
        ld.color = (1.0, 0.56, 0.16)
        ld.energy = energy
        ld.shadow_soft_size = 0.14
        lo = bpy.data.objects.new(lname, ld)
        lo.location = loc
        scene.collection.objects.link(lo)
        lantern_lights.append(ld)

    cam_d = bpy.data.cameras.new("ProofCam")
    cam = bpy.data.objects.new("ProofCam", cam_d)
    scene.collection.objects.link(cam)
    scene.camera = cam

    def aim_cam(loc, target, lens=34.0):
        cam.location = Vector(loc)
        cam_d.lens = lens
        d = Vector(target) - cam.location
        cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()

    # Remember Blender coords: Front entrance (+Z OmegaSim) is -Y in Blender! Rear is +Y; Up is +Z!
    views = [
        (
            "01_exterior_daylight.png",
            "1. Exterior 3/4 Daylight — Limestone, Quoins, Terracotta Roof & Copper Gutters",
            (11.6, -14.6, 4.4), (0.0, -0.4, 2.35), 35.0, False,
        ),
        (
            "02_doorway_interior_closeup.png",
            "2. Close-Up — Voussoir Arch, Curved Oak Doors, Iron Hinges & Interior Craft",
            (1.6, -11.3, 1.85), (-0.1, -1.6, 1.65), 31.0, False,
        ),
        (
            "03_dusk_lantern_glow.png",
            "3. Mediterranean Dusk — Warm Emissive Hanging Lantern Glow & Inviting Entrance",
            (-7.8, -14.8, 3.0), (0.0, -1.5, 2.20), 34.0, True,
        ),
        (
            "04_rear_roof_terracotta.png",
            "4. Rear & Roof 3/4 — 3D Barrel Tiles, Ridge Caps, Oculus Vent & Stone Plinth",
            (-11.4, 13.8, 7.2), (0.0, 0.2, 2.55), 35.0, False,
        ),
    ]

    panel_paths = []
    for fname, label, cam_loc, cam_tgt, lens, is_dusk in views:
        t0 = time.perf_counter()
        if is_dusk:
            w_sky.sun_elevation = math.radians(-2.8)
            w_sky.sun_rotation = math.radians(-115.0)
            w_bg.inputs["Strength"].default_value = 0.22
            bsdf_glow.inputs["Emission Strength"].default_value = 55.0
            lantern_lights[0].energy = 1100.0
            lantern_lights[1].energy = 900.0
            scene.view_settings.exposure = 0.75
        else:
            w_sky.sun_elevation = math.radians(26.0)
            w_sky.sun_rotation = math.radians(48.0 if "04_" not in fname else 218.0)
            w_bg.inputs["Strength"].default_value = 0.20
            bsdf_glow.inputs["Emission Strength"].default_value = 18.0
            lantern_lights[0].energy = 240.0
            lantern_lights[1].energy = 260.0
            scene.view_settings.exposure = -0.15

        aim_cam(cam_loc, cam_tgt, lens=lens)
        out_p = os.path.join(PROOF_DIR, fname)
        scene.render.filepath = out_p
        bpy.ops.render.render(write_still=True)
        panel_paths.append((out_p, label))
        print(f"  Rendered {fname} in {time.perf_counter() - t0:.1f}s")

    # Compose crisp 2x2 Proof Contact Sheet (1920x1280) with subtle title captions
    W, H = 960, 640
    sheet = Image.new("RGB", (W * 2, H * 2), (16, 18, 22))
    dr = ImageDraw.Draw(sheet)
    try:
        font = ImageFont.truetype("C:/Windows/Fonts/segoeui.ttf", 20)
    except Exception:
        font = ImageFont.load_default()

    positions = [(0, 0), (W, 0), (0, H), (W, H)]
    for (p_path, label), (ox, oy) in zip(panel_paths, positions):
        im = Image.open(p_path).convert("RGB").resize((W, H), Image.Resampling.LANCZOS)
        sheet.paste(im, (ox, oy))
        # Dark translucent-feel caption bar at top-left of each panel
        dr.rectangle([ox + 10, oy + 10, ox + W - 10, oy + 44], fill=(14, 17, 22))
        dr.text((ox + 20, oy + 16), label, fill=(244, 236, 218), font=font)

    # Crisp 2px divider crosshair
    dr.line([(W, 0), (W, H * 2)], fill=(235, 195, 120), width=2)
    dr.line([(0, H), (W * 2, H)], fill=(235, 195, 120), width=2)

    proof_path = os.path.join(PROOF_DIR, "barn_proof_2x2.png")
    sheet.save(proof_path, "PNG", optimize=True)
    print(f"Saved 2x2 Cycles Proof Sheet: {proof_path}")

    # Also save an atlas preview PNG (Albedo | Normal | ORM) for texture inspection
    a_im = Image.open(albedo_path).resize((512, 512), Image.Resampling.LANCZOS)
    n_im = Image.open(nrm_path).resize((512, 512), Image.Resampling.LANCZOS)
    o_im = Image.open(orm_path).resize((512, 512), Image.Resampling.LANCZOS)
    atlas_prev = Image.new("RGB", (1536, 512))
    atlas_prev.paste(a_im, (0, 0))
    atlas_prev.paste(n_im, (512, 0))
    atlas_prev.paste(o_im, (1024, 0))
    atlas_prev.save(os.path.join(PROOF_DIR, "atlas_pbr_preview.png"), "PNG")
    return proof_path


def main():
    t0 = time.perf_counter()
    print("=== COSTA CORSA FILMREFERENZ STONE BARN ARCHITECT ===")
    albedo_path, nrm_path, orm_path = build_pbr_atlas()
    parts = build_barn_geometry()
    bin_path, json_path, meta = export_barn_model(parts)
    scheunen_path, verified = build_and_verify_scheunen_json()
    if not SKIP_RENDER:
        proof_path = render_cycles_proof_sheet(meta, bin_path, albedo_path, nrm_path, orm_path)
    else:
        proof_path = "(skipped via --no-render)"
    print(f"\nALL DONE in {time.perf_counter() - t0:.1f}s! Proof: {proof_path}")


if __name__ == "__main__":
    main()
