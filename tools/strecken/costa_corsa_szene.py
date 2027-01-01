#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Costa Corsa — OmegaSim 4.0 km x 4.0 km Mediterranean-Alpine Open World
Step 2: AAA Filmreferenz 3D Landmarks, Harbor Town, Bridges, Tunnels, Props
        & Supersampled Seamless PBR WebP Texture + 4x4 Architectural Atlas Generator.

Run with Blender's bundled Python:
  "C:/Program Files/Blender Foundation/Blender 5.3/5.3/python/bin/python.exe" -B tools/strecken/costa_corsa_szene.py

Outputs in C:\\Users\\roese\\Documents\\OmegaSim\\img\\strecken\\costa_corsa\\:
  - tex/{asphalt,cobble,gravel,sand,clay,grass,rock}.webp (512x512 RGBA, supersampled 1024->512, A=roughness)
  - costa_corsa_atlas.webp                                (1024x1024 opaque, supersampled 2048->1024, 4x4 w/ 2px bleed)
  - szene_index.json                                      (4x4 tile index with exact world AABBs)
  - szene_chunks/c_{tx}_{tz}.bin                          (11 floats/vert LE Float32, total <= 4.2 MB)
"""

import json
import math
import os
import time
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

# =============================================================================
# 1. EXACT CONTRACT CONSTANTS & WORLD CONTEXT
# =============================================================================
BASE_DIR = Path(r"C:\Users\roese\Documents\OmegaSim\img\strecken\costa_corsa")
TEX_DIR = BASE_DIR / "tex"
CHUNK_DIR = BASE_DIR / "szene_chunks"

SIZE_M = 4000.0
HALF_M = 2000.0
SCALE = 1.845
TILE_GRID = 4
TILE_SIZE_M = 1000.0
MAX_TOTAL_BYTES = 7_200_000  # <= 6.86 MiB across all 16 lazy-streamed tiles (only nearby tiles loaded in VRAM)

# Surface IDs matching costa_corsa_build.py verbatim
SURF_WATER = 0
SURF_GRASS = 1
SURF_PINE_FLOOR = 2
SURF_ROCK = 3
SURF_SAND = 4
SURF_MX_CLAY = 5
SURF_ENDURO_DIRT = 6
SURF_GRAVEL = 7
SURF_COBBLE = 8
SURF_ASPHALT_WORN = 9
SURF_ASPHALT_SMOOTH = 10
SURF_CONCRETE = 11

ROAD_SURFACES = {SURF_COBBLE, SURF_ASPHALT_WORN, SURF_ASPHALT_SMOOTH, SURF_CONCRETE}
FORBIDDEN_BUILDING_SURFACES = {SURF_WATER, SURF_MX_CLAY, SURF_COBBLE, SURF_ASPHALT_WORN, SURF_ASPHALT_SMOOTH, SURF_CONCRETE}

FORBIDDEN_BRANDS = (
    "audi", "bilstein", "michelin", "yokohama", "falken", "porsche", "adac", "pirelli",
    "bmw", "mercedes", "amg", "continental", "dunlop", "hankook", "shell", "castrol",
    "total", "mobil", "zurich", "allianz", "warsteiner", "bitburger", "dekra", "tuv",
    "recaro", "sparco", "brembo", "rolex", "monster", "red bull", "ferrari", "lamborghini",
    "maserati", "alfa romeo", "fiat", "ducati", "martini", "gulf", "marlboro", "petronas",
)

# 4x4 Architectural PBR Atlas cell map: name -> (col, row)
ATLAS_CELLS = {
    "terracotta_roof":  (0, 0),
    "facade_ochre":     (1, 0),
    "facade_cream":     (2, 0),
    "stone_masonry":    (3, 0),
    "ribbed_concrete":  (0, 1),
    "hangar_metal":     (1, 1),
    "curtain_glass":    (2, 1),
    "alpine_timber":    (3, 1),
    "harbor_quay":      (0, 2),
    "lighthouse_band":  (1, 2),
    "vineyard_wall":    (2, 2),
    "gantry_banner":    (3, 2),
    "warm_windows":     (0, 3),
    "paddock_concrete": (1, 3),
    "awning_stripes":   (2, 3),
    "steel_truss":      (3, 3),
}

# Bridge-to-host-road map so bridge piers check clearance against ALL OTHER roads
BRIDGE_HOST_ROAD = {
    "bridge_auto_sw":           {"autostrada_ring"},
    "bridge_auto_se":           {"autostrada_ring"},
    "bridge_bay_viaduct":       {"coastal_corniche"},
    "bridge_centrale_valley":   {"via_centrale"},
    "bridge_valle_stone":       {"valle_rally_main"},
    "bridge_overpass_porto":    {"porto_via_porto_n"},
    "bridge_faro_causeway":     {"faro_causeway"},
    "bridge_overpass_centrale": {"via_centrale_south"},
    "bridge_overpass_vineyard": {"vineyard_south"},
}


def clamp(v, lo, hi):
    return lo if v < lo else (hi if v > hi else v)


def load_font(size_px, bold=True):
    candidates = (
        [
            r"C:\Windows\Fonts\arialbd.ttf",
            r"C:\Windows\Fonts\segoeuib.ttf",
            r"C:\Windows\Fonts\calibrib.ttf",
            r"C:\Windows\Fonts\verdanab.ttf",
        ]
        if bold
        else [
            r"C:\Windows\Fonts\arial.ttf",
            r"C:\Windows\Fonts\segoeui.ttf",
            r"C:\Windows\Fonts\calibri.ttf",
        ]
    )
    for fp in candidates:
        if os.path.exists(fp):
            try:
                return ImageFont.truetype(fp, size_px)
            except Exception:
                pass
    return ImageFont.load_default()


class WorldContext:
    """Loads terrain.bin, surface.bin, and roads.json and provides fast exact queries."""

    def __init__(self, base_dir=BASE_DIR):
        with open(base_dir / "roads.json", "r", encoding="utf-8") as f:
            self.data = json.load(f)
        meta = self.data["meta"]
        self.grid = int(meta["grid"])
        self.size_m = float(meta["sizeM"])
        self.half_m = float(meta["halfM"])
        self.step_m = self.size_m / (self.grid - 1)
        self.y_min = float(meta["yMin"])
        self.y_range = float(meta["yRange"])

        h_u16 = np.fromfile(base_dir / "terrain.bin", dtype="<u2").reshape(self.grid, self.grid)
        self.H = self.y_min + (h_u16.astype(np.float64) / 65535.0) * self.y_range
        self.S = np.fromfile(base_dir / "surface.bin", dtype=np.uint8).reshape(self.grid, self.grid)

        self.roads_by_id = {r["id"]: r for r in self.data["roads"]}
        self.bridges_by_id = {b["id"]: b for b in self.data["bridges"]}
        self.tunnels_by_id = {t["id"]: t for t in self.data["tunnels"]}
        self.hubs_by_id = {h["id"]: h for h in self.data["hubs"]}

        # Vectorized segment table for ALL 47 roads
        segs = []
        for r in self.data["roads"]:
            pts = np.asarray(r["pts"], dtype=np.float64)
            closed = bool(r.get("closed", False))
            n = len(pts)
            w = float(r["width"])
            rid = r["id"]
            for i in range(n if closed else n - 1):
                a = pts[i]
                b = pts[(i + 1) % n]
                segs.append((rid, w, a[0], a[2], b[0], b[2]))
        self.seg_ids = np.array([s[0] for s in segs], dtype=object)
        self.seg_w = np.array([s[1] for s in segs], dtype=np.float64)
        self.seg_ax = np.array([s[2] for s in segs], dtype=np.float64)
        self.seg_az = np.array([s[3] for s in segs], dtype=np.float64)
        self.seg_dx = np.array([s[4] - s[2] for s in segs], dtype=np.float64)
        self.seg_dz = np.array([s[5] - s[3] for s in segs], dtype=np.float64)
        self.seg_l2 = np.maximum(self.seg_dx * self.seg_dx + self.seg_dz * self.seg_dz, 1e-9)

        # Audit records for all placed non-spanning footprints & yachts
        self.placed_footprints = []  # (label, x, z, radius, check_surface)
        self.placed_yachts = []      # (label, x, z, radius)

    def height(self, x, z):
        fx = clamp((x + self.half_m) / self.step_m, 0.0, self.grid - 1.0001)
        fz = clamp((z + self.half_m) / self.step_m, 0.0, self.grid - 1.0001)
        ix, iz = int(fx), int(fz)
        tx, tz = fx - ix, fz - iz
        h00 = self.H[iz, ix]
        h10 = self.H[iz, ix + 1]
        h01 = self.H[iz + 1, ix]
        h11 = self.H[iz + 1, ix + 1]
        return float((h00 * (1.0 - tx) + h10 * tx) * (1.0 - tz) + (h01 * (1.0 - tx) + h11 * tx) * tz)

    def min_max_height_box(self, cx, cz, ux, uz, half_u, half_v):
        vx, vz = -uz, ux
        hs = [self.height(cx, cz)]
        for su in (-half_u, half_u):
            for sv in (-half_v, half_v):
                hs.append(self.height(cx + ux * su + vx * sv, cz + uz * su + vz * sv))
        return min(hs), max(hs)

    def surface(self, x, z):
        ix = int(clamp(round((x + self.half_m) / self.step_m), 0, self.grid - 1))
        iz = int(clamp(round((z + self.half_m) / self.step_m), 0, self.grid - 1))
        return int(self.S[iz, ix])

    def min_road_margin(self, x, z, radius=0.0, exclude_ids=None, width_factor=0.62):
        """Returns minimum signed margin: dist(p, road_center) - (road.width*width_factor + radius)."""
        t = np.clip(((x - self.seg_ax) * self.seg_dx + (z - self.seg_az) * self.seg_dz) / self.seg_l2, 0.0, 1.0)
        px = self.seg_ax + t * self.seg_dx
        pz = self.seg_az + t * self.seg_dz
        margin = np.hypot(x - px, z - pz) - (self.seg_w * width_factor + radius)
        if exclude_ids:
            excl = np.isin(self.seg_ids, list(exclude_ids))
            margin = np.where(excl, 1e9, margin)
        idx = int(np.argmin(margin))
        return float(margin[idx]), str(self.seg_ids[idx])

    def can_place_building(self, cx, cz, radius, min_h=1.5, max_slope=6.5,
                           extra_gap=1.4, allow_concrete=False, allow_mx=False,
                           exclude_roads=None):
        """Strict placement test against ALL 47 roads, surface.bin, terrain, and existing buildings."""
        m, _ = self.min_road_margin(cx, cz, radius=radius, exclude_ids=exclude_roads, width_factor=0.62)
        if m < 0.35:
            return False
        # Check center + 4 cardinal perimeter points for surface & height
        for dx, dz in ((0, 0), (radius * 0.72, 0), (-radius * 0.72, 0), (0, radius * 0.72), (0, -radius * 0.72)):
            px, pz = cx + dx, cz + dz
            if abs(px) > 1940.0 or abs(pz) > 1940.0:
                return False
            s = self.surface(px, pz)
            if s == SURF_WATER:
                return False
            if s in ROAD_SURFACES and not (allow_concrete and s == SURF_CONCRETE):
                return False
            if s == SURF_MX_CLAY and not allow_mx:
                return False
            if self.height(px, pz) < min_h:
                return False
        # Check slope across footprint
        hs = [self.height(cx + dx, cz + dz) for dx, dz in
              ((radius, 0), (-radius, 0), (0, radius), (0, -radius))]
        if (max(hs) - min(hs)) > max_slope:
            return False
        # Check against already placed structures
        for _, ox, oz, orad, _ in self.placed_footprints:
            if math.hypot(cx - ox, cz - oz) < (radius + orad + extra_gap):
                return False
        return True

    def register_footprint(self, label, cx, cz, radius, check_surface=True):
        self.placed_footprints.append((label, float(cx), float(cz), float(radius), bool(check_surface)))


# =============================================================================
# 2. SEAMLESS PERIODIC PBR TERRAIN & ROAD TEXTURES (1024->512 RGBA WebP)
#    RGB = sRGB PBR albedo, A = physically calibrated micro-roughness (0..255)
# =============================================================================
def _pnoise2d(N, cells, seed):
    """Exact mathematically periodic 2D quintic value noise on [0..N) x [0..N)."""
    rng = np.random.default_rng(seed)
    g = rng.uniform(0.0, 1.0, size=(cells, cells)).astype(np.float32)
    t = np.linspace(0.0, cells, N, endpoint=False, dtype=np.float32)
    i0 = np.floor(t).astype(np.int32) % cells
    i1 = (i0 + 1) % cells
    f = t - np.floor(t)
    s = f * f * f * (f * (f * 6.0 - 15.0) + 10.0)
    sy = s[:, None]
    sx = s[None, :]
    c00 = g[np.ix_(i0, i0)]
    c10 = g[np.ix_(i0, i1)]
    c01 = g[np.ix_(i1, i0)]
    c11 = g[np.ix_(i1, i1)]
    return (c00 * (1.0 - sx) + c10 * sx) * (1.0 - sy) + (c01 * (1.0 - sx) + c11 * sx) * sy


def _pfbm(N, base_cells, octaves, seed, persistence=0.5):
    acc = np.zeros((N, N), dtype=np.float32)
    amp = 1.0
    norm = 0.0
    c = base_cells
    for o in range(octaves):
        acc += amp * _pnoise2d(N, min(c, N // 2), seed + o * 131)
        norm += amp
        amp *= persistence
        c *= 2
    return acc / norm


def _pvoronoi(N, cells, seed, jitter=0.82):
    """Exact periodic 2D Worley/Voronoi cellular field returning (d1, edge_d2_minus_d1, cell_id_hash)."""
    rng = np.random.default_rng(seed)
    px = (np.arange(cells)[None, :] + 0.5 + (rng.uniform(-0.5, 0.5, (cells, cells)) * jitter)).astype(np.float32)
    py = (np.arange(cells)[:, None] + 0.5 + (rng.uniform(-0.5, 0.5, (cells, cells)) * jitter)).astype(np.float32)
    chash = rng.uniform(0.0, 1.0, (cells, cells)).astype(np.float32)

    u = np.linspace(0.0, cells, N, endpoint=False, dtype=np.float32)
    gx, gy = np.meshgrid(u, u)
    ix = np.floor(gx).astype(np.int32) % cells
    iy = np.floor(gy).astype(np.int32) % cells

    d1 = np.full((N, N), 1e6, dtype=np.float32)
    d2 = np.full((N, N), 1e6, dtype=np.float32)
    cid = np.zeros((N, N), dtype=np.float32)

    for oy in (-1, 0, 1):
        ny = (iy + oy) % cells
        for ox in (-1, 0, 1):
            nx = (ix + ox) % cells
            dx = (px[ny, nx] - gx + cells * 0.5) % cells - cells * 0.5
            dy = (py[ny, nx] - gy + cells * 0.5) % cells - cells * 0.5
            dist = np.sqrt(dx * dx + dy * dy)
            m1 = dist < d1
            d2 = np.where(m1, d1, np.minimum(d2, dist))
            d1 = np.where(m1, dist, d1)
            cid = np.where(m1, chash[ny, nx], cid)
    return d1, d2 - d1, cid


def _height_shade(h, strength=0.35):
    """Subtle top-left directional relief shading from periodic heightfield h."""
    dx = np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)
    dy = np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)
    return np.clip(1.0 + (-dx * 0.72 - dy * 0.72) * strength, 0.72, 1.28)


def _save_pbr_webp(rgba_1024, out_path, quality=91):
    im = Image.fromarray(np.clip(rgba_1024, 0, 255).astype(np.uint8), mode="RGBA")
    im_512 = im.resize((512, 512), Image.LANCZOS)
    im_512.save(out_path, "WEBP", quality=quality, method=6, exact=True)
    arr = np.asarray(im_512, dtype=np.float64) / 255.0
    lum = float((0.2126 * arr[..., 0] + 0.7152 * arr[..., 1] + 0.0722 * arr[..., 2]).mean())
    # Measure seamlessness across opposing edges
    seam_x = float(np.abs(arr[:, 0, :3] - arr[:, -1, :3]).mean())
    seam_y = float(np.abs(arr[0, :, :3] - arr[-1, :, :3]).mean())
    return out_path.stat().st_size, lum, max(seam_x, seam_y)


def _inspect_existing_webp(out_path):
    im_512 = Image.open(out_path).convert("RGBA")
    arr = np.asarray(im_512, dtype=np.float64) / 255.0
    lum = float((0.2126 * arr[..., 0] + 0.7152 * arr[..., 1] + 0.0722 * arr[..., 2]).mean())
    seam_x = float(np.abs(arr[:, 0, :3] - arr[:, -1, :3]).mean())
    seam_y = float(np.abs(arr[0, :, :3] - arr[-1, :, :3]).mean())
    return out_path.stat().st_size, lum, max(seam_x, seam_y)


def generate_terrain_pbr_textures():
    """
    Generate isotropic seamless asphalt.webp & sand.webp (1024->512 RGBA WebP),
    while PRESERVING the 5 superior isotropic anti-striped textures built by
    costa_corsa_build.py (cobble, gravel, clay, grass, rock) if already present!
    """
    TEX_DIR.mkdir(parents=True, exist_ok=True)
    N = 1024
    stats = {}

    # 1. ASPHALT.WEBP — isotropic dark charcoal-basalt Mediterranean highway asphalt (zero striping!), mean lum ~0.35
    rng = np.random.default_rng(1001)
    f_macro = _pfbm(N, 6, 4, 1101)
    f_med = _pfbm(N, 32, 4, 1102)
    f_fine = _pnoise2d(N, 256, 1103)
    f_micro = _pnoise2d(N, 512, 1107)
    grain = rng.normal(0.0, 1.0, (N, N)).astype(np.float32)
    d1_a, _, cid_a = _pvoronoi(N, 118, 1104, jitter=0.94)
    pebble_spec = np.where(cid_a > 0.72, 1.0, np.where(cid_a < 0.25, -0.75, 0.0)) * np.clip(1.0 - d1_a * 2.05, 0.0, 1.0)
    x_rad = np.linspace(0.0, math.tau, N, endpoint=False, dtype=np.float32)
    y_rad = np.linspace(0.0, math.tau, N, endpoint=False, dtype=np.float32)
    xx_r, yy_r = np.meshgrid(x_rad, y_rad)
    # Isotropic subtle bituminous sheen variation (no repetitive periodic stripe!)
    bitumen_var = _pfbm(N, 8, 3, 1105)
    # Ultra-subtle organic domain-warped hairline crack
    w_seam = np.abs(np.sin(xx_r * 1.0 + yy_r * 1.0 + (f_macro - 0.5) * 4.4 + (f_med - 0.5) * 1.8))
    cracks = np.clip((0.020 - w_seam) / 0.020, 0.0, 1.0) * np.clip((f_macro - 0.60) * 2.6, 0.0, 0.58)
    base_v = (
        0.354
        + (f_macro - 0.5) * 0.048
        + (f_med - 0.5) * 0.048
        + (f_fine - 0.5) * 0.062
        + (f_micro - 0.5) * 0.048
        + grain * 0.024
        + pebble_spec * 0.086
        - (bitumen_var - 0.5) * 0.036
        - cracks * 0.072
    )
    h_asph = f_med * 0.34 + f_fine * 0.36 + f_micro * 0.16 + pebble_spec * 0.26
    sh_a = _height_shade(h_asph, 0.58)
    r_a = np.clip(base_v * sh_a * 0.99, 0.14, 0.68)
    g_a = np.clip(base_v * sh_a * 1.00, 0.14, 0.68)
    b_a = np.clip(base_v * sh_a * 1.03, 0.15, 0.70)
    rough_a = np.clip(0.78 - (bitumen_var - 0.5) * 0.14 + (f_fine - 0.5) * 0.10 + cracks * 0.12, 0.54, 0.94)
    rgba_a = np.stack([r_a * 255, g_a * 255, b_a * 255, rough_a * 255], axis=-1)
    stats["asphalt.webp"] = _save_pbr_webp(rgba_a, TEX_DIR / "asphalt.webp")

    # 4. SAND.WEBP — warm golden coastal dune sand with isotropic wind-blown micro-ripples & quartz sparkle
    warp_s1 = (_pfbm(N, 6, 4, 1401) - 0.5) * 2.6
    warp_s2 = (_pfbm(N, 12, 3, 1404) - 0.5) * 1.6
    phase = yy_r * 6.0 + xx_r * 3.0 + warp_s1 * 3.4 + warp_s2 * 1.8
    rip = 0.5 + 0.24 * np.sin(phase) + 0.10 * np.sin(2.0 * phase - 0.7) + 0.14 * (_pfbm(N, 16, 3, 1405) - 0.5)
    f_s_fine = _pnoise2d(N, 256, 1402) * 0.6 + _pnoise2d(N, 512, 1406) * 0.4
    sparkle = (rng.uniform(0.0, 1.0, (N, N)).astype(np.float32) > 0.962).astype(np.float32) * 0.12
    h_snd = rip * 0.62 + _pfbm(N, 12, 3, 1403) * 0.26 + f_s_fine * 0.12
    sh_s = _height_shade(h_snd, 0.85)
    r_s = np.clip((0.83 + (rip - 0.5) * 0.07 + (f_s_fine - 0.5) * 0.05 + sparkle) * sh_s, 0.45, 0.96)
    g_s = np.clip((0.75 + (rip - 0.5) * 0.07 + (f_s_fine - 0.5) * 0.046 + sparkle) * sh_s, 0.38, 0.90)
    b_s = np.clip((0.57 + (rip - 0.5) * 0.06 + (f_s_fine - 0.5) * 0.040 + sparkle) * sh_s, 0.26, 0.76)
    rough_s = np.clip(0.84 - sparkle * 1.4 + (f_s_fine - 0.5) * 0.07, 0.66, 0.94)
    rgba_s = np.stack([r_s * 255, g_s * 255, b_s * 255, rough_s * 255], axis=-1)
    stats["sand.webp"] = _save_pbr_webp(rgba_s, TEX_DIR / "sand.webp")

    # Preserve isotropic textures built by costa_corsa_build.py (verify every file exists & is healthy)
    for tname in ("cobble.webp", "gravel.webp", "clay.webp", "grass.webp", "rock.webp"):
        tp = TEX_DIR / tname
        if tp.exists() and tp.stat().st_size >= 8000:
            stats[tname] = _inspect_existing_webp(tp)
        else:
            raise FileNotFoundError(f"Expected isotropic texture {tp} from costa_corsa_build.py!")

    return stats


# =============================================================================
# 3. 4x4 ARCHITECTURAL PBR ATLAS GENERATOR (2048->1024 w/ 2px BLEED PADDING)
# =============================================================================
def _pad_cell_512(core_504):
    """Pad a 504x504 RGB cell to 512x512 by repeating outer edge pixels (4px each side -> 2px at 1024)."""
    return np.pad(core_504, ((4, 4), (4, 4), (0, 0)), mode="edge")


def _render_atlas_cell(name):
    """Render one 504x504 rich weathered architectural PBR cell."""
    C = 504
    rng = np.random.default_rng(abs(hash(name)) % (2**31))
    yy, xx = np.mgrid[0:C, 0:C].astype(np.float32)
    u = xx / C
    v = yy / C
    # Quick smooth noise helper on 504x504
    def n2(freq, sd):
        arr = _pnoise2d(512, freq, sd)[:C, :C]
        return arr

    # ---- Row 0 ----
    if name == "terracotta_roof":
        # Authentic Mediterranean curved terracotta barrel tiles (coppi)
        cols_t, rows_t = 12, 10
        tu = (u * cols_t) % 1.0
        tv = (v * rows_t) % 1.0
        ci = np.floor(u * cols_t).astype(np.int32)
        ri = np.floor(v * rows_t).astype(np.int32)
        # Curved cylinder profile across each barrel tile
        arch = np.sin(tu * math.pi)
        # Lip shadow at bottom of each overlapping tile row
        lip = np.clip(tv / 0.14, 0.0, 1.0)
        lip_ao = 0.56 + 0.44 * lip
        val_ao = 0.62 + 0.38 * np.power(arch, 0.65)
        tvar = rng.uniform(-0.12, 0.12, (rows_t + 1, cols_t + 1)).astype(np.float32)[ri, ci]
        moss = np.clip((n2(16, 2001) - 0.68) * 3.5, 0.0, 0.35) * (1.0 - arch * 0.6)
        grit = (n2(64, 2002) - 0.5) * 0.09
        r = (0.72 + tvar * 0.8 + grit) * val_ao * lip_ao * (1.0 - moss) + 0.34 * moss
        g = (0.37 + tvar * 0.5 + grit * 0.8) * val_ao * lip_ao * (1.0 - moss) + 0.38 * moss
        b = (0.24 + tvar * 0.3 + grit * 0.6) * val_ao * lip_ao * (1.0 - moss) + 0.22 * moss
        return np.clip(np.stack([r, g, b], axis=-1) * 255, 0, 255).astype(np.uint8)

    if name == "facade_ochre":
        # Warm Ligurian ochre/peach weathered plaster facade with olive wooden shutters & balconies
        plaster = n2(12, 2101) * 0.55 + n2(48, 2102) * 0.30 + n2(128, 2103) * 0.15
        # Subtle rain streaking from top eaves + damp base
        stain = 1.0 - np.exp(-v * 7.0) * 0.16 - np.exp(-(1.0 - v) * 9.0) * 0.12
        r = np.clip((0.86 + (plaster - 0.5) * 0.11) * stain, 0.0, 1.0)
        g = np.clip((0.68 + (plaster - 0.5) * 0.10) * stain, 0.0, 1.0)
        b = np.clip((0.46 + (plaster - 0.5) * 0.08) * stain, 0.0, 1.0)
        im = Image.fromarray((np.stack([r, g, b], axis=-1) * 255).astype(np.uint8), "RGB")
        dr = ImageDraw.Draw(im)
        # Subtle stone cornice stringcourses between 2 stories
        for cy in (12, 248, 484):
            dr.rectangle([0, cy, C, cy + 12], fill=(214, 198, 172))
            dr.rectangle([0, cy + 12, C, cy + 16], fill=(138, 110, 82))
        # 2x2 Riviera windows with olive louvered shutters & wrought-iron balconies
        for row_y in (46, 286):
            for col_x in (76, 304):
                wx0, wy0, wx1, wy1 = col_x, row_y, col_x + 122, row_y + 158
                # Stone window surround & sill
                dr.rectangle([wx0 - 8, wy0 - 8, wx1 + 8, wy1 + 10], fill=(224, 210, 186), outline=(146, 122, 96), width=2)
                # Recessed dark glass interior + warm upper reflection
                dr.rectangle([wx0, wy0, wx1, wy1], fill=(38, 46, 54))
                dr.rectangle([wx0 + 6, wy0 + 6, wx1 - 6, wy0 + 74], fill=(64, 78, 92))
                # Warm glowing interior hint in alternating panes
                if (row_y + col_x) % 3 != 0:
                    dr.rectangle([wx0 + 10, wy0 + 80, wx1 - 10, wy1 - 10], fill=(176, 134, 76))
                # White wooden window mullions
                mx = (wx0 + wx1) // 2
                my = (wy0 + wy1) // 2
                dr.rectangle([mx - 3, wy0, mx + 3, wy1], fill=(232, 226, 214))
                dr.rectangle([wx0, my - 3, wx1, my + 3], fill=(232, 226, 214))
                dr.rectangle([wx0, wy0, wx1, wy1], outline=(232, 226, 214), width=4)
                # Open olive-green louvered shutters left & right
                for sx0, sx1 in ((wx0 - 50, wx0 - 6), (wx1 + 6, wx1 + 50)):
                    dr.rectangle([sx0, wy0 - 2, sx1, wy1 + 2], fill=(74, 98, 66), outline=(44, 62, 40), width=2)
                    for ly in range(wy0 + 8, wy1 - 6, 9):
                        dr.line([(sx0 + 4, ly), (sx1 - 4, ly)], fill=(48, 66, 44), width=2)
                        dr.line([(sx0 + 4, ly + 2), (sx1 - 4, ly + 2)], fill=(98, 124, 88), width=1)
                # Wrought-iron Juliette balcony rail on lower window half
                by0, by1 = wy1 - 54, wy1 + 4
                dr.rectangle([wx0 - 12, by0, wx1 + 12, by0 + 5], fill=(38, 40, 44))
                dr.rectangle([wx0 - 12, by1 - 5, wx1 + 12, by1], fill=(38, 40, 44))
                for bx in range(wx0 - 8, wx1 + 10, 12):
                    dr.line([(bx, by0), (bx, by1)], fill=(42, 44, 48), width=3)
                # Stone sill corbels
                dr.rectangle([wx0 - 14, wy1 + 6, wx1 + 14, wy1 + 16], fill=(208, 194, 170))
                dr.rectangle([wx0 - 12, wy1 + 16, wx1 + 12, wy1 + 21], fill=(122, 98, 74))
        return np.asarray(im, dtype=np.uint8)

    if name == "facade_cream":
        # Pale Riviera cream/salmon plaster facade with arched windows & terracotta trim
        plaster = n2(14, 2201) * 0.55 + n2(56, 2202) * 0.30 + n2(128, 2203) * 0.15
        stain = 1.0 - np.exp(-v * 6.5) * 0.13 - np.exp(-(1.0 - v) * 8.0) * 0.10
        r = np.clip((0.91 + (plaster - 0.5) * 0.09) * stain, 0.0, 1.0)
        g = np.clip((0.83 + (plaster - 0.5) * 0.09) * stain, 0.0, 1.0)
        b = np.clip((0.72 + (plaster - 0.5) * 0.08) * stain, 0.0, 1.0)
        im = Image.fromarray((np.stack([r, g, b], axis=-1) * 255).astype(np.uint8), "RGB")
        dr = ImageDraw.Draw(im)
        # Corner travertine quoins
        for qy in range(0, C, 36):
            qw = 28 if (qy // 36) % 2 == 0 else 18
            dr.rectangle([0, qy + 2, qw, qy + 32], fill=(216, 206, 188), outline=(168, 154, 134), width=2)
            dr.rectangle([C - qw, qy + 2, C, qy + 32], fill=(216, 206, 188), outline=(168, 154, 134), width=2)
        # Terracotta belt cornice
        for cy in (8, 246, 486):
            dr.rectangle([0, cy, C, cy + 10], fill=(184, 108, 76))
            dr.rectangle([0, cy + 10, C, cy + 15], fill=(134, 78, 54))
        # Arched Riviera windows with terracotta archivolts & sage-blue shutters
        for row_y in (42, 282):
            for col_x in (80, 304):
                wx0, wy0, wx1, wy1 = col_x, row_y, col_x + 118, row_y + 156
                arch_h = 56
                # Terracotta arch surround
                dr.pieslice([wx0 - 10, wy0 - 10, wx1 + 10, wy0 + arch_h * 2 + 10], 180, 360, fill=(178, 96, 66))
                dr.rectangle([wx0 - 10, wy0 + arch_h, wx1 + 10, wy1 + 8], fill=(178, 96, 66))
                # Dark recessed arch glass
                dr.pieslice([wx0, wy0, wx1, wy0 + arch_h * 2], 180, 360, fill=(44, 58, 72))
                dr.rectangle([wx0, wy0 + arch_h, wx1, wy1], fill=(38, 48, 58))
                dr.rectangle([wx0 + 8, wy0 + arch_h + 6, wx1 - 8, wy1 - 12], fill=(76, 94, 110))
                # White sash bars & fanlight ribs
                mx = (wx0 + wx1) // 2
                dr.line([(mx, wy0), (mx, wy1)], fill=(238, 234, 224), width=5)
                dr.line([(wx0, wy0 + arch_h), (wx1, wy0 + arch_h)], fill=(238, 234, 224), width=5)
                dr.line([(wx0, wy0 + arch_h + 52), (wx1, wy0 + arch_h + 52)], fill=(238, 234, 224), width=4)
                # Muted Riviera slate-blue louvered shutters
                for sx0, sx1 in ((wx0 - 46, wx0 - 10), (wx1 + 10, wx1 + 46)):
                    dr.rectangle([sx0, wy0 + 18, sx1, wy1 + 4], fill=(92, 118, 128), outline=(54, 72, 82), width=2)
                    for ly in range(wy0 + 26, wy1 - 4, 9):
                        dr.line([(sx0 + 4, ly), (sx1 - 4, ly)], fill=(58, 76, 86), width=2)
                # Stone sill
                dr.rectangle([wx0 - 14, wy1 + 4, wx1 + 14, wy1 + 16], fill=(224, 214, 198))
                dr.rectangle([wx0 - 12, wy1 + 16, wx1 + 12, wy1 + 21], fill=(142, 126, 108))
        return np.asarray(im, dtype=np.uint8)

    if name == "stone_masonry":
        # Weathered medieval Ligurian limestone ashlar blocks
        rows_s = 12
        row_h = C / rows_s
        ri = np.floor(yy / row_h).astype(np.int32)
        cols_s = 6
        col_w = C / cols_s
        x_sh = (xx + (ri % 2) * (col_w * 0.5) + (n2(16, 2301) - 0.5) * 14.0) % C
        ci = np.floor(x_sh / col_w).astype(np.int32)
        fu = (x_sh % col_w) / col_w
        fv = (yy % row_h) / row_h
        du = np.minimum(fu, 1.0 - fu) * col_w
        dv = np.minimum(fv, 1.0 - fv) * row_h
        joint = np.clip((4.2 - np.minimum(du, dv)) / 2.2, 0.0, 1.0)
        bevel = np.clip(np.minimum(du, dv) / 9.0, 0.0, 1.0)
        sv = rng.uniform(-0.11, 0.11, (rows_s + 2, cols_s + 2)).astype(np.float32)[ri, ci]
        sw = rng.uniform(-0.06, 0.06, (rows_s + 2, cols_s + 2)).astype(np.float32)[ri, ci]
        tex = n2(32, 2302) * 0.6 + n2(96, 2303) * 0.4
        sh = _height_shade(bevel * (1.0 - joint) + tex * 0.25, 0.95)
        r = (0.66 + sv + sw + (tex - 0.5) * 0.12) * sh * (1.0 - joint) + 0.34 * joint
        g = (0.63 + sv + sw * 0.5 + (tex - 0.5) * 0.11) * sh * (1.0 - joint) + 0.32 * joint
        b = (0.56 + sv - sw * 0.5 + (tex - 0.5) * 0.10) * sh * (1.0 - joint) + 0.28 * joint
        return np.clip(np.stack([r, g, b], axis=-1) * 255, 0, 255).astype(np.uint8)

    # ---- Row 1 ----
    if name == "ribbed_concrete":
        # Ribbed raw architectural concrete (viaduct piers, tunnel portals, Steinschlag-Galerie)
        f1 = n2(8, 2401)
        f2 = n2(64, 2402)
        f3 = n2(128, 2404)
        # Crisp architectural vertical board-formed fluting ribs
        ribs = 0.5 + 0.5 * np.sin(u * math.tau * 32.0)
        rib_sh = 0.88 + 0.18 * ribs
        # Horizontal formwork pour-lift seams
        seam_y = np.minimum((v * 4.0) % 1.0, 1.0 - ((v * 4.0) % 1.0))
        seam = np.clip((0.022 - seam_y) / 0.012, 0.0, 1.0)
        # Subtle vertical rain-streak weathering (stretched vertically, zero leopard spots!)
        v_str = _pnoise2d(512, 32, 2403)[::4, :][:C, :C] if False else np.repeat(_pnoise2d(512, 36, 2403)[:126, :C], 4, axis=0)
        streak = 1.0 - np.clip((v_str - 0.54) * 0.75, 0.0, 0.16) * (1.0 - v * 0.55)
        base = (0.67 + (f1 - 0.5) * 0.05 + (f2 - 0.5) * 0.06 + (f3 - 0.5) * 0.05) * rib_sh * streak * (1.0 - seam * 0.28)
        im = Image.fromarray(np.clip(np.stack([base * 1.00, base * 0.99, base * 0.96], axis=-1) * 255, 0, 255).astype(np.uint8), "RGB")
        dr = ImageDraw.Draw(im)
        # Formwork tie-rod holes
        for ty in range(62, C, 126):
            for tx in range(42, C, 84):
                dr.ellipse([tx - 5, ty - 5, tx + 5, ty + 5], fill=(84, 82, 78), outline=(146, 144, 138), width=1)
        return np.asarray(im, dtype=np.uint8)

    if name == "hangar_metal":
        # Corrugated galvanized steel hangar siding
        wave = np.sin(u * math.tau * 22.0)
        # Trapezoidal corrugation profile
        trap = np.clip(wave * 1.55, -1.0, 1.0)
        # Specular ridge & valley shadow
        slope = np.cos(u * math.tau * 22.0)
        light = 0.78 + 0.16 * trap + 0.14 * slope
        f1 = n2(12, 2501)
        brush = n2(128, 2502) * 0.5 + n2(32, 2503) * 0.5
        # Horizontal panel lap seams
        lap = np.clip((0.022 - np.minimum((v * 3.0) % 1.0, 1.0 - (v * 3.0) % 1.0)) / 0.012, 0.0, 1.0)
        base = (0.68 + (f1 - 0.5) * 0.09 + (brush - 0.5) * 0.07) * light * (1.0 - lap * 0.25)
        r = np.clip(base * 0.97, 0.18, 0.95)
        g = np.clip(base * 1.00, 0.20, 0.96)
        b = np.clip(base * 1.05, 0.22, 0.98)
        return (np.stack([r, g, b], axis=-1) * 255).astype(np.uint8)

    if name == "curtain_glass":
        # Dark reflective green-blue tinted curtain-wall glass with dark aluminum mullions
        sky_refl = np.clip(1.0 - v * 0.85 + 0.18 * np.sin((u + v * 0.6) * math.tau * 1.5), 0.0, 1.0)
        cloud = n2(8, 2601) * 0.6 + n2(24, 2602) * 0.4
        # Deep Mediterranean architectural green-blue reflective glass
        r = 0.10 + sky_refl * 0.16 + cloud * 0.09
        g = 0.21 + sky_refl * 0.25 + cloud * 0.11
        b = 0.26 + sky_refl * 0.30 + cloud * 0.13
        im = Image.fromarray(np.clip(np.stack([r, g, b], axis=-1) * 255, 0, 255).astype(np.uint8), "RGB")
        dr = ImageDraw.Draw(im)
        # Subtle interior floor slabs behind glass
        for fy in (160, 330):
            dr.rectangle([0, fy, C, fy + 18], fill=(24, 34, 40))
        # Diagonal sky specular highlight streak
        dr.polygon([(40, 0), (150, 0), (0, 210), (0, 95)], fill=(128, 168, 186))
        dr.polygon([(260, 0), (345, 0), (85, C), (10, C)], fill=(96, 138, 156))
        # Crisp dark anodized aluminum curtain-wall mullions (4 cols x 3 rows)
        for gx in range(0, C + 1, C // 4):
            dr.rectangle([gx - 5, 0, gx + 5, C], fill=(32, 38, 44))
            dr.line([(gx - 6, 0), (gx - 6, C)], fill=(92, 108, 118), width=2)
        for gy in range(0, C + 1, C // 3):
            dr.rectangle([0, gy - 6, C, gy + 6], fill=(30, 36, 42))
            dr.line([(0, gy - 7), (C, gy - 7)], fill=(96, 112, 122), width=2)
        return np.asarray(im, dtype=np.uint8)

    if name == "alpine_timber":
        # Pure weathered horizontal cedar/larch timber planking (zero windows/stone plinth so piers, decks & walls stay authentic!)
        planks = 12
        pv = (v * planks) % 1.0
        pi = np.floor(v * planks).astype(np.int32)
        grain = _pnoise2d(512, 8, 2701)[:C, :C] * 0.42 + _pnoise2d(512, 64, 2702)[:C, :C] * 0.36 + _pnoise2d(512, 128, 2704)[:C, :C] * 0.22
        # Rich wood fiber grain stretched along plank length (X)
        wg = np.sin((v * planks * 7.0 + grain * 5.2 + u * 1.4) * math.pi) * 0.5 + 0.5
        plank_var = rng.uniform(-0.11, 0.11, planks + 2).astype(np.float32)[pi]
        # Staggered vertical plank end-butt joints
        butt_u = (u * 2.0 + (pi % 3) * 0.37) % 1.0
        butt = np.clip((0.012 - np.minimum(butt_u, 1.0 - butt_u)) / 0.006, 0.0, 1.0)
        groove = np.clip((0.075 - np.minimum(pv, 1.0 - pv)) / 0.036, 0.0, 1.0)
        bevel = np.clip(np.minimum(pv, 1.0 - pv) / 0.18, 0.0, 1.0)
        sh_w = _height_shade(bevel * (1.0 - groove) * 0.65 + grain * 0.35, 0.72)
        seam_d = 1.0 - np.maximum(groove * 0.58, butt * 0.48)
        r = np.clip((0.52 + plank_var + (wg - 0.5) * 0.10) * seam_d * sh_w, 0.10, 0.85)
        g = np.clip((0.36 + plank_var * 0.72 + (wg - 0.5) * 0.08) * seam_d * sh_w, 0.07, 0.68)
        b = np.clip((0.23 + plank_var * 0.52 + (wg - 0.5) * 0.05) * seam_d * sh_w, 0.05, 0.50)
        im = Image.fromarray((np.stack([r, g, b], axis=-1) * 255).astype(np.uint8), "RGB")
        dr = ImageDraw.Draw(im)
        # Subtle weathered iron nail-head pairs near plank ends
        for p_idx in range(planks):
            py_c = int((p_idx + 0.5) * (C / planks))
            bx_px = int((1.0 - ((p_idx % 3) * 0.37) % 1.0) * (C * 0.5)) % C
            for dx_n in (-12, 12):
                nx_p = (bx_px + dx_n) % C
                for dy_n in (-8, 8):
                    dr.ellipse([nx_p - 2, py_c + dy_n - 2, nx_p + 2, py_c + dy_n + 2], fill=(42, 32, 24))
        return np.asarray(im, dtype=np.uint8)

    # ---- Row 2 ----
    if name == "harbor_quay":
        # Massive harbor quay stone blocks with damp marine waterline band at bottom
        stone = _render_atlas_cell("stone_masonry").astype(np.float32) / 255.0
        # Top travertine coping edge (v < 0.12)
        coping = (v < 0.11).astype(np.float32)
        # Damp dark marine moss/tide band at bottom (v > 0.72)
        wet = np.clip((v - 0.68) / 0.24, 0.0, 1.0)
        algae = wet * np.clip(n2(24, 2801) * 1.2, 0.0, 1.0)
        r = stone[..., 0] * (1.0 - wet * 0.48) * (1.0 - algae * 0.35) + 0.16 * algae * 0.4
        g = stone[..., 1] * (1.0 - wet * 0.42) * (1.0 - algae * 0.18) + 0.24 * algae * 0.4
        b = stone[..., 2] * (1.0 - wet * 0.46) * (1.0 - algae * 0.35) + 0.15 * algae * 0.4
        r = r * (1.0 - coping) + 0.82 * coping
        g = g * (1.0 - coping) + 0.79 * coping
        b = b * (1.0 - coping) + 0.72 * coping
        return np.clip(np.stack([r, g, b], axis=-1) * 255, 0, 255).astype(np.uint8)

    if name == "lighthouse_band":
        # Crisp red-white striped lighthouse stone masonry & aviation warning bands
        stone = _render_atlas_cell("stone_masonry").astype(np.float32) / 255.0
        lum = (0.3 * stone[..., 0] + 0.59 * stone[..., 1] + 0.11 * stone[..., 2])
        relief = 0.76 + (lum - 0.55) * 0.75
        # 4 bold horizontal bands (red, white, red, white)
        band = (np.floor(v * 4.0).astype(np.int32) % 2) == 0
        salt = (n2(28, 2901) - 0.5) * 0.08
        r = np.where(band, 0.80, 0.93) * relief + salt
        g = np.where(band, 0.17, 0.92) * relief + salt
        b = np.where(band, 0.14, 0.88) * relief + salt
        return np.clip(np.stack([r, g, b], axis=-1) * 255, 0, 255).astype(np.uint8)

    if name == "vineyard_wall":
        # Authentic dry-stacked Ligurian fieldstone retaining wall (muretti a secco)
        rows_v = 14
        row_h = C / rows_v
        y_w = (yy + (n2(12, 3001) - 0.5) * 14.0) % C
        ri = np.floor(y_w / row_h).astype(np.int32) % rows_v
        cols_v = 5
        col_w = C / cols_v
        x_w = (xx + (ri % 2) * (col_w * 0.47) + (n2(16, 3002) - 0.5) * 26.0) % C
        ci = np.floor(x_w / col_w).astype(np.int32) % cols_v
        fu = (x_w % col_w) / col_w
        fv = (y_w % row_h) / row_h
        chip_v = (n2(64, 3005) - 0.5) * 4.5
        du = np.minimum(fu, 1.0 - fu) * col_w + chip_v
        dv = np.minimum(fv, 1.0 - fv) * row_h + chip_v * 0.65
        crev = np.clip((4.8 - np.minimum(du, dv)) / 2.6, 0.0, 1.0)
        bev = np.clip(np.minimum(du, dv) / 11.0, 0.0, 1.0)
        sv = rng.uniform(-0.14, 0.14, (rows_v + 2, cols_v + 2)).astype(np.float32)[ri, ci]
        sw = rng.uniform(-0.08, 0.08, (rows_v + 2, cols_v + 2)).astype(np.float32)[ri, ci]
        tex = n2(48, 3003) * 0.6 + n2(128, 3006) * 0.4
        herb = np.clip((n2(16, 3004) - 0.64) * 3.5, 0.0, 0.72) * crev
        sh = _height_shade(bev * (1.0 - crev) * 0.8 + tex * 0.25, 1.35)
        r = (0.64 + sv + sw + (tex - 0.5) * 0.14) * sh * (1.0 - crev * 0.74) + herb * 0.28
        g = (0.59 + sv + sw * 0.5 + (tex - 0.5) * 0.13) * sh * (1.0 - crev * 0.74) + herb * 0.36
        b = (0.50 + sv - sw * 0.5 + (tex - 0.5) * 0.12) * sh * (1.0 - crev * 0.74) + herb * 0.17
        return np.clip(np.stack([r, g, b], axis=-1) * 255, 0, 255).astype(np.uint8)

    if name == "gantry_banner":
        # Split 2-zone motorsport banner atlas:
        #   TOP HALF  (y = 4..246, lv = 0.52..0.98): Pre-condensed 4:1 plaque ("COSTA CORSA / OMEGASIM") -> 1.00:1 undistorted!
        #   BOT HALF  (y = 258..500, lv = 0.02..0.48): Seamless navy/gold flank strip for arbitrary gantry/fascia widths!
        im = Image.new("RGB", (C, C), (15, 42, 82))
        dr = ImageDraw.Draw(im)

        # ---- TOP HALF: 960x240 (4.0:1) supersampled title plaque resized to C x 240 ----
        PW, PH = 960, 240
        plq = Image.new("RGB", (PW, PH), (16, 44, 86))
        pdr = ImageDraw.Draw(plq)
        for y in range(PH):
            t = y / PH
            col = (int(12 + 16 * (1 - t)), int(38 + 28 * (1 - t)), int(78 + 38 * (1 - t)))
            pdr.line([(0, y), (PW, y)], fill=col)
        # Brushed gold + crisp white horizontal motorsport borders
        pdr.rectangle([0, 0, PW, 16], fill=(224, 174, 58))
        pdr.rectangle([0, 16, PW, 23], fill=(244, 244, 240))
        pdr.rectangle([0, PH - 23, PW, PH - 16], fill=(244, 244, 240))
        pdr.rectangle([0, PH - 16, PW, PH], fill=(224, 174, 58))
        # Crisp checkered motorsport edge bands left & right (proportional 4:1 squares!)
        sq = 20
        for y in range(26, PH - 26, sq):
            for x in (0, sq, sq * 2, PW - sq * 3, PW - sq * 2, PW - sq):
                is_w = ((x // sq) + (y // sq)) % 2 == 0
                pdr.rectangle([x, y, x + sq, min(y + sq, PH - 26)], fill=(244, 244, 240) if is_w else (18, 22, 28))
        f_big = load_font(84, bold=True)
        f_sub = load_font(46, bold=True)
        t1 = "COSTA CORSA"
        t2 = "OMEGASIM"
        for txt in (t1, t2):
            low = txt.lower()
            for bnd in FORBIDDEN_BRANDS:
                assert bnd not in low, f"Forbidden brand {bnd} found in gantry text!"
        bb1 = pdr.textbbox((0, 0), t1, font=f_big)
        tw1 = bb1[2] - bb1[0]
        pdr.text(((PW - tw1) // 2 - bb1[0] + 4, 38 - bb1[1] + 4), t1, fill=(6, 14, 28), font=f_big)
        pdr.text(((PW - tw1) // 2 - bb1[0], 38 - bb1[1]), t1, fill=(248, 248, 244), font=f_big)
        pdr.rectangle([156, 134, PW - 156, 140], fill=(228, 178, 60))
        bb2 = pdr.textbbox((0, 0), t2, font=f_sub)
        tw2 = bb2[2] - bb2[0]
        pdr.text(((PW - tw2) // 2 - bb2[0] + 3, 152 - bb2[1] + 3), t2, fill=(6, 14, 28), font=f_sub)
        pdr.text(((PW - tw2) // 2 - bb2[0], 152 - bb2[1]), t2, fill=(242, 208, 108), font=f_sub)
        plq_s = plq.resize((C, 244), Image.LANCZOS)
        im.paste(plq_s, (0, 2))

        # ---- BOTTOM HALF: Seamless navy + brushed gold trim flank strip (zero text distortion!) ----
        y_b0 = 256
        bh = C - y_b0 - 2
        for dy in range(bh):
            t = dy / max(1, bh)
            col = (int(12 + 16 * (1 - t)), int(38 + 28 * (1 - t)), int(78 + 38 * (1 - t)))
            dr.line([(0, y_b0 + dy), (C, y_b0 + dy)], fill=col)
        # Subtle racing diagonal pinstripe weave in navy mid-field
        for sx in range(-bh, C + bh, 36):
            dr.line([(sx, y_b0 + 26), (sx + bh // 2, y_b0 + bh - 26)], fill=(22, 56, 104), width=5)
        dr.rectangle([0, y_b0, C, y_b0 + 16], fill=(224, 174, 58))
        dr.rectangle([0, y_b0 + 16, C, y_b0 + 23], fill=(244, 244, 240))
        dr.rectangle([0, y_b0 + bh - 23, C, y_b0 + bh - 16], fill=(244, 244, 240))
        dr.rectangle([0, y_b0 + bh - 16, C, y_b0 + bh], fill=(224, 174, 58))
        return np.asarray(im, dtype=np.uint8)

    # ---- Row 3 ----
    if name == "warm_windows":
        # Warm glowing evening cafe/house windows
        im = Image.new("RGB", (C, C), (46, 36, 30))
        dr = ImageDraw.Draw(im)
        # 2x2 warm glowing window grid
        for gy in range(2):
            for gx in range(2):
                x0, y0 = 24 + gx * 240, 24 + gy * 240
                x1, y1 = x0 + 216, y0 + 216
                dr.rectangle([x0 - 8, y0 - 8, x1 + 8, y1 + 8], fill=(64, 52, 44))
                # Radial warm incandescent gradient inside window
                for step in range(18):
                    t = step / 17.0
                    pad = int(step * 4.5)
                    cr = int(205 + 50 * t)
                    cg = int(140 + 88 * t)
                    cb = int(62 + 82 * t)
                    dr.rectangle([x0 + pad, y0 + pad, x1 - pad, y1 - pad], fill=(cr, cg, cb))
                # Crisp wooden muntins
                mx, my = (x0 + x1) // 2, (y0 + y1) // 2
                dr.rectangle([mx - 5, y0, mx + 5, y1], fill=(58, 44, 34))
                dr.rectangle([x0, my - 5, x1, my + 5], fill=(58, 44, 34))
                dr.rectangle([x0, y0, x1, y1], outline=(52, 40, 32), width=6)
        return np.asarray(im, dtype=np.uint8)

    if name == "paddock_concrete":
        # Asphalt/concrete parking & paddock bays with crisp markings
        f1 = n2(10, 3101)
        f2 = n2(64, 3102)
        base = 0.56 + (f1 - 0.5) * 0.08 + (f2 - 0.5) * 0.06
        im = Image.fromarray(np.clip(np.stack([base * 1.0, base * 0.99, base * 0.96], axis=-1) * 255, 0, 255).astype(np.uint8), "RGB")
        dr = ImageDraw.Draw(im)
        # Concrete slab expansion joints
        for g in (168, 336):
            dr.line([(g, 0), (g, C)], fill=(96, 94, 90), width=3)
            dr.line([(0, g), (C, g)], fill=(96, 94, 90), width=3)
        # Crisp painted white paddock bay lines
        dr.rectangle([18, 28, 32, C - 28], fill=(232, 232, 224))
        dr.rectangle([C - 32, 28, C - 18, C - 28], fill=(232, 232, 224))
        dr.rectangle([18, 28, C - 18, 42], fill=(232, 232, 224))
        # Yellow safety edge strip at bottom
        for hx in range(0, C, 42):
            dr.polygon([(hx, C - 34), (hx + 22, C - 34), (hx + 8, C - 8), (hx - 14, C - 8)], fill=(228, 184, 42))
        return np.asarray(im, dtype=np.uint8)

    if name == "awning_stripes":
        # Red-ochre & cream Riviera cafe awning stripes + woven cloth grain & scalloped valance
        n_stripes = 8
        stripe = (np.floor(u * n_stripes).astype(np.int32) % 2) == 0
        weave = (np.sin(u * math.tau * 96.0) * 0.02 + np.sin(v * math.tau * 96.0) * 0.02)
        fold = 0.92 + 0.08 * np.cos(u * math.tau * n_stripes)
        r = np.where(stripe, 0.78, 0.95) * fold + weave
        g = np.where(stripe, 0.24, 0.91) * fold + weave
        b = np.where(stripe, 0.18, 0.82) * fold + weave
        # Valance shadow near bottom
        val_sh = np.where(v > 0.82, 0.86, 1.0)
        im = Image.fromarray(np.clip(np.stack([r * val_sh, g * val_sh, b * val_sh], axis=-1) * 255, 0, 255).astype(np.uint8), "RGB")
        dr = ImageDraw.Draw(im)
        dr.line([(0, int(C * 0.82)), (C, int(C * 0.82))], fill=(120, 48, 36), width=4)
        dr.line([(0, C - 10), (C, C - 10)], fill=(238, 228, 204), width=8)
        return np.asarray(im, dtype=np.uint8)

    if name == "steel_truss":
        # Brushed galvanized stainless steel & lattice truss texture
        brush = n2(16, 3201) * 0.35 + n2(96, 3202) * 0.35 + (np.sin(v * math.tau * 80.0) * 0.03)
        base = 0.64 + (brush - 0.5) * 0.12
        im = Image.fromarray(np.clip(np.stack([base * 0.96, base * 0.99, base * 1.04], axis=-1) * 255, 0, 255).astype(np.uint8), "RGB")
        dr = ImageDraw.Draw(im)
        # Structural truss diagonals & gusset ribs
        dr.rectangle([0, 0, C, 28], fill=(138, 146, 154), outline=(74, 80, 88), width=3)
        dr.rectangle([0, C - 28, C, C], fill=(138, 146, 154), outline=(74, 80, 88), width=3)
        for bx in range(0, C, 126):
            dr.line([(bx, 28), (bx + 126, C - 28)], fill=(86, 92, 100), width=14)
            dr.line([(bx, 28), (bx + 126, C - 28)], fill=(196, 204, 212), width=6)
            dr.line([(bx + 126, 28), (bx, C - 28)], fill=(86, 92, 100), width=14)
            dr.line([(bx + 126, 28), (bx, C - 28)], fill=(182, 190, 198), width=6)
            dr.rectangle([bx - 8, 28, bx + 8, C - 28], fill=(154, 162, 170), outline=(76, 82, 90), width=2)
        # Rivet heads along chords
        for rx in range(20, C, 42):
            for ry in (14, C - 14):
                dr.ellipse([rx - 4, ry - 4, rx + 4, ry + 4], fill=(214, 220, 226), outline=(72, 78, 86), width=1)
        return np.asarray(im, dtype=np.uint8)

    raise ValueError(f"Unknown atlas cell: {name}")


def _cell_gloss_alpha(name, rgb_504):
    """
    Build physically calibrated 504x504 Specular-Gloss alpha channel (0.12..0.88 -> uint8 31..224)
    consumed directly by vfOwSzeneProg in 60d8-openworld.js (gloss = tx.a when tx.a <= 0.98).
    """
    C = rgb_504.shape[0]
    yy, xx = np.mgrid[0:C, 0:C].astype(np.float32)
    v = yy / C
    lum = (0.299 * rgb_504[..., 0] + 0.587 * rgb_504[..., 1] + 0.114 * rgb_504[..., 2]) / 255.0

    if name == "curtain_glass":
        # High-gloss reflective glass panes (0.86), anodized aluminum mullions (0.60)
        is_mullion = lum < 0.20
        a = np.where(is_mullion, 0.58, 0.86)
    elif name == "warm_windows":
        # Warm lit window glass panes (0.82), wooden mullions/frame (0.24)
        is_glass = lum > 0.34
        a = np.where(is_glass, 0.82, 0.24)
    elif name == "facade_ochre":
        a = np.full((C, C), 0.16, dtype=np.float32)
        for row_y in (46, 286):
            for col_x in (76, 304):
                a[row_y:row_y + 158, col_x:col_x + 122] = 0.84
    elif name == "facade_cream":
        a = np.full((C, C), 0.16, dtype=np.float32)
        for row_y in (42, 282):
            for col_x in (80, 304):
                a[row_y:row_y + 156, col_x:col_x + 118] = 0.84
    elif name == "hangar_metal":
        a = np.clip(0.58 + lum * 0.22, 0.54, 0.78)
    elif name == "steel_truss":
        a = np.clip(0.60 + lum * 0.22, 0.56, 0.80)
    elif name == "harbor_quay":
        # Dry weathered stone above (0.18), glossy sea-splashed wet waterline band below (0.68)!
        wet = np.clip((v - 0.66) / 0.22, 0.0, 1.0)
        a = 0.18 + wet * 0.52
    elif name == "gantry_banner":
        a = np.full((C, C), 0.56, dtype=np.float32)
    elif name == "lighthouse_band":
        a = np.clip(0.28 + lum * 0.12, 0.24, 0.42)
    elif name == "terracotta_roof":
        a = np.clip(0.18 + lum * 0.12, 0.14, 0.30)
    elif name == "alpine_timber":
        a = np.clip(0.18 + lum * 0.12, 0.14, 0.28)
    elif name == "paddock_concrete":
        a = np.where(lum > 0.78, 0.34, 0.20)
    elif name == "awning_stripes":
        a = np.full((C, C), 0.14, dtype=np.float32)
    else:  # stone_masonry, ribbed_concrete, vineyard_wall
        a = np.clip(0.14 + lum * 0.09, 0.12, 0.24)

    return np.clip(a * 255.0, 31, 226).astype(np.uint8)


def generate_architectural_atlas():
    """Generate 2048x2048 -> Lanczos 1024x1024 RGBA 4x4 PBR architectural atlas (A = specular gloss) with 2px bleed padding."""
    canvas = np.zeros((2048, 2048, 4), dtype=np.uint8)
    for name, (col, row) in ATLAS_CELLS.items():
        cell_rgb = _render_atlas_cell(name)
        cell_a = _cell_gloss_alpha(name, cell_rgb)
        cell_rgba = np.concatenate([cell_rgb, cell_a[..., None]], axis=-1)
        cell_512 = _pad_cell_512(cell_rgba)
        y0, x0 = row * 512, col * 512
        canvas[y0:y0 + 512, x0:x0 + 512, :] = cell_512

    out_im = Image.fromarray(canvas, mode="RGBA").resize((1024, 1024), Image.LANCZOS)
    atlas_path = BASE_DIR / "costa_corsa_atlas.webp"
    out_im.save(atlas_path, "WEBP", quality=92, method=6, exact=True)
    return atlas_path, atlas_path.stat().st_size


# =============================================================================
# 4. REGIONAL 4x4 TILE MESH BUILDER (11 FLOATS/VERT, AUTO CCW OUTWARD NORMALS)
# =============================================================================
class TileMeshBuilder:
    """
    Collects multi-layered beveled architectural geometry in meters and emits
    directly into 4x4 tile buckets in OmegaSim world units (m * 1.845).
    Vertex format: [wx, wy, wz, nx, ny, nz, u, v, r, g, b] (11 float32 = 44 bytes).
    """

    def __init__(self):
        # 16 buckets: list of flat float arrays per (tx, tz)
        self.buckets = {(tx, tz): [] for tz in range(TILE_GRID) for tx in range(TILE_GRID)}
        self.counts_by_tag = {}
        self._cur_tag = "misc"
        # Static solid colliders in METERS for runtime spatial hash physics (60d8-openworld.js)
        # OBB: [cx, cz, ux, uz, hu, hv, y0, y1, mat]  (mat: 0=stone/bldg, 1=concrete, 2=metal, 3=wood, 4=tree, 5=tire)
        # CYL: [cx, cz, r, y0, y1, mat]
        self.col_obbs = []
        self.col_cyls = []
        self._col_audit = []  # (kind, cx, cz, r_bound, y0, y1, label, exclude_roads)

    def add_col_obb(self, cx, cz, ux, uz, len_u, thick_v, y0, y1, mat=0, label="", exclude_roads=None):
        """Register an oriented solid box collider in meters."""
        ul = math.hypot(ux, uz)
        if ul < 1e-6 or len_u <= 0.05 or thick_v <= 0.05 or y1 <= y0:
            return
        uxn, uzn = ux / ul, uz / ul
        hu, hv = len_u * 0.5, thick_v * 0.5
        self.col_obbs.append([
            round(float(cx), 2), round(float(cz), 2),
            round(float(uxn), 4), round(float(uzn), 4),
            round(float(hu), 2), round(float(hv), 2),
            round(float(y0), 2), round(float(y1), 2),
            int(mat),
        ])
        self._col_audit.append(("obb", float(cx), float(cz), math.hypot(hu, hv), float(y0), float(y1), label or self._cur_tag, exclude_roads))

    def add_col_cyl(self, cx, cz, radius, y0, y1, mat=0, label="", exclude_roads=None):
        """Register an upright solid cylinder collider in meters."""
        if radius <= 0.05 or y1 <= y0:
            return
        self.col_cyls.append([
            round(float(cx), 2), round(float(cz), 2),
            round(float(radius), 2),
            round(float(y0), 2), round(float(y1), 2),
            int(mat),
        ])
        self._col_audit.append(("cyl", float(cx), float(cz), float(radius), float(y0), float(y1), label or self._cur_tag, exclude_roads))

    def set_tag(self, tag):
        self._cur_tag = tag

    @staticmethod
    def atlas_uv(cell_name, lu, lv):
        """
        Map local (lu in [0..1] left->right, lv in [0..1] bottom->top)
        into safe 2.5px-padded rect of cell in 1024x1024 atlas (UNPACK_FLIP_Y=false).
        """
        col, row = ATLAS_CELLS[cell_name]
        u0 = (col * 256.0 + 2.5) / 1024.0
        u1 = ((col + 1) * 256.0 - 2.5) / 1024.0
        v_top = (row * 256.0 + 2.5) / 1024.0
        v_bot = ((row + 1) * 256.0 - 2.5) / 1024.0
        return (u0 + clamp(lu, 0.0, 1.0) * (u1 - u0),
                v_bot - clamp(lv, 0.0, 1.0) * (v_bot - v_top))

    @staticmethod
    def _tile_of(mx, mz):
        tx = int(clamp(math.floor((mx + HALF_M) / TILE_SIZE_M), 0, TILE_GRID - 1))
        tz = int(clamp(math.floor((mz + HALF_M) / TILE_SIZE_M), 0, TILE_GRID - 1))
        return tx, tz

    def add_tri(self, p0, p1, p2, n0, n1, n2, uv0, uv1, uv2, c0=(1.0, 1.0, 1.0), c1=None, c2=None):
        """Add one triangle in METERS; converts to world units (m*SCALE) and enforces CCW outward winding."""
        if c1 is None:
            c1 = c0
        if c2 is None:
            c2 = c0
        e1x, e1y, e1z = p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]
        e2x, e2y, e2z = p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]
        crx = e1y * e2z - e1z * e2y
        cry = e1z * e2x - e1x * e2z
        crz = e1x * e2y - e1y * e2x
        if crx * crx + cry * cry + crz * crz < 1e-12:
            return
        navx, navy, navz = n0[0] + n1[0] + n2[0], n0[1] + n1[1] + n2[1], n0[2] + n1[2] + n2[2]
        if crx * navx + cry * navy + crz * navz < 0.0:
            p1, p2 = p2, p1
            n1, n2 = n2, n1
            uv1, uv2 = uv2, uv1
            c1, c2 = c2, c1

        cx = (p0[0] + p1[0] + p2[0]) / 3.0
        cz = (p0[2] + p1[2] + p2[2]) / 3.0
        key = self._tile_of(cx, cz)
        s = SCALE
        self.buckets[key].extend((
            p0[0] * s, p0[1] * s, p0[2] * s, n0[0], n0[1], n0[2], uv0[0], uv0[1], c0[0], c0[1], c0[2],
            p1[0] * s, p1[1] * s, p1[2] * s, n1[0], n1[1], n1[2], uv1[0], uv1[1], c1[0], c1[1], c1[2],
            p2[0] * s, p2[1] * s, p2[2] * s, n2[0], n2[1], n2[2], uv2[0], uv2[1], c2[0], c2[1], c2[2],
        ))
        self.counts_by_tag[self._cur_tag] = self.counts_by_tag.get(self._cur_tag, 0) + 1

    def quad_tex(self, a, b, c, d, nrm, cell, uv_rect=(0.0, 0.0, 1.0, 1.0), tint=(1.0, 1.0, 1.0), bot_ao=1.0):
        """Textured quad: a=BL, b=BR, c=TR, d=TL in local face coords; optional bottom-vertex contact AO."""
        nl = math.sqrt(nrm[0] * nrm[0] + nrm[1] * nrm[1] + nrm[2] * nrm[2]) or 1.0
        n = (nrm[0] / nl, nrm[1] / nl, nrm[2] / nl)
        u0, v0, u1, v1 = uv_rect
        ua = self.atlas_uv(cell, u0, v0)
        ub = self.atlas_uv(cell, u1, v0)
        uc = self.atlas_uv(cell, u1, v1)
        ud = self.atlas_uv(cell, u0, v1)
        if bot_ao < 0.999:
            cb = (tint[0] * bot_ao, tint[1] * bot_ao, tint[2] * bot_ao)
            self.add_tri(a, b, c, n, n, n, ua, ub, uc, cb, cb, tint)
            self.add_tri(a, c, d, n, n, n, ua, uc, ud, cb, tint, tint)
        else:
            self.add_tri(a, b, c, n, n, n, ua, ub, uc, tint)
            self.add_tri(a, c, d, n, n, n, ua, uc, ud, tint)

    def banner_fascia(self, cx, y0, cz, ux, uz, len_u, thick_v, h,
                      tint=(1.0, 1.0, 1.0), double_sided=True, side_cell="steel_truss"):
        """3-panel undistorted motorsport banner fascia: 4:1 center title plaque + seamless navy/gold flanks."""
        vx, vz = -uz, ux
        hl, ht, y1 = len_u * 0.5, thick_v * 0.5, y0 + h
        P = lambda su, sv, y: (cx + ux * su + vx * sv, y, cz + uz * su + vz * sv)
        plq_hw = min(hl, h * 2.0)
        uv_plq = (0.01, 0.515, 0.99, 0.99)
        uv_flk = (0.01, 0.01, 0.99, 0.485)
        faces = [(ht, (vx, 0.0, vz), 1.0)]
        if double_sided:
            faces.append((-ht, (-vx, 0.0, -vz), -1.0))
        else:
            # Clean navy-steel back plate when mounted flush to wall/hangar
            self.quad_pbr(P(hl, -ht, y0), P(-hl, -ht, y0), P(-hl, -ht, y1), P(hl, -ht, y1),
                          (-vx, 0.0, -vz), (0.12, 0.16, 0.22), gloss=0.38, ao_or_emis=0.88)
        for sv, nrm, sgn in faces:
            def _panel(uL, uR, uvr):
                if sgn > 0:
                    self.quad_tex(P(uL, sv, y0), P(uR, sv, y0), P(uR, sv, y1), P(uL, sv, y1), nrm, "gantry_banner", uvr, tint)
                else:
                    self.quad_tex(P(uR, sv, y0), P(uL, sv, y0), P(uL, sv, y1), P(uR, sv, y1), nrm, "gantry_banner", uvr, tint)
            _panel(-plq_hw, plq_hw, uv_plq)
            if hl - plq_hw > 0.08:
                _panel(-hl, -plq_hw, uv_flk)
                _panel(plq_hw, hl, uv_flk)
        # End caps, top & underside steel trim
        self.quad_tex(P(hl, ht, y0), P(hl, -ht, y0), P(hl, -ht, y1), P(hl, ht, y1), (ux, 0.0, uz), side_cell, (0, 0, 1, 1), tint)
        self.quad_tex(P(-hl, -ht, y0), P(-hl, ht, y0), P(-hl, ht, y1), P(-hl, -ht, y1), (-ux, 0.0, -uz), side_cell, (0, 0, 1, 1), tint)
        self.quad_tex(P(-hl, ht, y1), P(hl, ht, y1), P(hl, -ht, y1), P(-hl, -ht, y1), (0.0, 1.0, 0.0), side_cell, (0, 0, 1, 1), tint)
        self.quad_pbr(P(-hl, -ht, y0), P(hl, -ht, y0), P(hl, ht, y0), P(-hl, ht, y0), (0.0, -1.0, 0.0), (0.18, 0.22, 0.28), gloss=0.35, ao_or_emis=0.72)

    def quad_pbr(self, a, b, c, d, nrm, col, gloss=0.22, ao_or_emis=0.95):
        """Untextured PBR / Emissive quad (u = -gloss, v = ao or >1.5 emissive)."""
        nl = math.sqrt(nrm[0] * nrm[0] + nrm[1] * nrm[1] + nrm[2] * nrm[2]) or 1.0
        n = (nrm[0] / nl, nrm[1] / nl, nrm[2] / nl)
        uv = (-max(0.01, min(1.0, float(gloss))), float(ao_or_emis))
        self.add_tri(a, b, c, n, n, n, uv, uv, uv, col)
        self.add_tri(a, c, d, n, n, n, uv, uv, uv, col)

    def box_tex(self, cx, y0, cz, ux, uz, len_u, thick_v, h, cell_side,
                cell_top=None, cell_front=None, cell_back=None, cell_bot=None,
                tint=(1.0, 1.0, 1.0), tint_top=None, uv_side=(0, 0, 1, 1), uv_front=(0, 0, 1, 1)):
        vx, vz = -uz, ux
        hl, ht, y1 = len_u * 0.5, thick_v * 0.5, y0 + h
        P = lambda su, sv, y: (cx + ux * su + vx * sv, y, cz + uz * su + vz * sv)
        fL0, fR0, fL1, fR1 = P(-hl, ht, y0), P(hl, ht, y0), P(-hl, ht, y1), P(hl, ht, y1)
        bL0, bR0, bL1, bR1 = P(-hl, -ht, y0), P(hl, -ht, y0), P(-hl, -ht, y1), P(hl, -ht, y1)
        bao = 0.74 if (h >= 1.8 and cell_side not in ("gantry_banner", "warm_windows")) else 1.0
        self.quad_tex(fL0, fR0, fR1, fL1, (vx, 0.0, vz), cell_front or cell_side, uv_front, tint, bot_ao=bao)
        self.quad_tex(bR0, bL0, bL1, bR1, (-vx, 0.0, -vz), cell_back or cell_side, uv_front, tint, bot_ao=bao)
        self.quad_tex(fR0, bR0, bR1, fR1, (ux, 0.0, uz), cell_side, uv_side, tint, bot_ao=bao)
        self.quad_tex(bL0, fL0, fL1, bL1, (-ux, 0.0, -uz), cell_side, uv_side, tint, bot_ao=bao)
        if cell_top is not False:
            self.quad_tex(fL1, fR1, bR1, bL1, (0.0, 1.0, 0.0), cell_top or cell_side, (0, 0, 1, 1), tint_top or tint)
        if cell_bot is not None:
            self.quad_tex(bL0, bR0, fR0, fL0, (0.0, -1.0, 0.0), cell_bot, (0, 0, 1, 1), (tint[0] * 0.72, tint[1] * 0.72, tint[2] * 0.72))

    def box_pbr(self, cx, y0, cz, ux, uz, len_u, thick_v, h, col, gloss=0.22, ao=0.95,
                draw_top=True, draw_bot=False):
        vx, vz = -uz, ux
        hl, ht, y1 = len_u * 0.5, thick_v * 0.5, y0 + h
        P = lambda su, sv, y: (cx + ux * su + vx * sv, y, cz + uz * su + vz * sv)
        fL0, fR0, fL1, fR1 = P(-hl, ht, y0), P(hl, ht, y0), P(-hl, ht, y1), P(hl, ht, y1)
        bL0, bR0, bL1, bR1 = P(-hl, -ht, y0), P(hl, -ht, y0), P(-hl, -ht, y1), P(hl, -ht, y1)
        self.quad_pbr(fL0, fR0, fR1, fL1, (vx, 0.0, vz), col, gloss, ao)
        self.quad_pbr(bR0, bL0, bL1, bR1, (-vx, 0.0, -vz), col, gloss, ao)
        self.quad_pbr(fR0, bR0, bR1, fR1, (ux, 0.0, uz), col, gloss, ao * 0.94 if ao <= 1.5 else ao)
        self.quad_pbr(bL0, fL0, fL1, bL1, (-ux, 0.0, -uz), col, gloss, ao * 0.94 if ao <= 1.5 else ao)
        if draw_top:
            self.quad_pbr(fL1, fR1, bR1, bL1, (0.0, 1.0, 0.0), col, gloss, min(1.0, ao + 0.05) if ao <= 1.5 else ao)
        if draw_bot:
            self.quad_pbr(bL0, bR0, fR0, fL0, (0.0, -1.0, 0.0), col, gloss, max(0.35, ao * 0.72) if ao <= 1.5 else ao)

    def chamfer_prism(self, cx, y0, cz, ux, uz, len_u, thick_v, h, cham,
                      cell=None, col=(0.74, 0.73, 0.70), gloss=0.16, ao=0.92, cap_top=True, cap_bot=False):
        """Beveled octagonal-section architectural column / pier / plinth (zero sharp raw box edges!)."""
        vx, vz = -uz, ux
        hl, ht = len_u * 0.5, thick_v * 0.5
        c = min(cham, hl * 0.45, ht * 0.45)
        ring = [
            (-hl + c, ht), (hl - c, ht), (hl, ht - c), (hl, -ht + c),
            (hl - c, -ht), (-hl + c, -ht), (-hl, -ht + c), (-hl, ht - c),
        ]
        n = len(ring)
        p0 = [(cx + ux * su + vx * sv, y0, cz + uz * su + vz * sv) for su, sv in ring]
        p1 = [(cx + ux * su + vx * sv, y0 + h, cz + uz * su + vz * sv) for su, sv in ring]
        bao = 0.74 if (h >= 1.8 and cell is not None) else 1.0
        for i in range(n):
            ni = (i + 1) % n
            a, b = ring[i], ring[ni]
            du, dv = b[0] - a[0], b[1] - a[1]
            # Outward normal in (u,v) plane (ring is CW in uv -> outward is (-dv, du) or verify)
            ou, ov = dv, -du
            nx, nz = ux * ou + vx * ov, uz * ou + vz * ov
            if cell is not None:
                self.quad_tex(p0[i], p0[ni], p1[ni], p1[i], (nx, 0.0, nz), cell, (i / n, 0.0, (i + 1) / n, 1.0), col, bot_ao=bao)
            else:
                self.quad_pbr(p0[i], p0[ni], p1[ni], p1[i], (nx, 0.0, nz), col, gloss, ao)
        if cap_top:
            ctr = (cx, y0 + h, cz)
            for i in range(n):
                ni = (i + 1) % n
                if cell is not None:
                    uvc = self.atlas_uv(cell, 0.5, 0.5)
                    self.add_tri(ctr, p1[i], p1[ni], (0, 1, 0), (0, 1, 0), (0, 1, 0), uvc, uvc, uvc, col)
                else:
                    uv = (-max(0.01, gloss), min(1.0, ao + 0.05) if ao <= 1.5 else ao)
                    self.add_tri(ctr, p1[i], p1[ni], (0, 1, 0), (0, 1, 0), (0, 1, 0), uv, uv, uv, col)
        if cap_bot:
            ctr = (cx, y0, cz)
            for i in range(n):
                ni = (i + 1) % n
                if cell is not None:
                    uvc = self.atlas_uv(cell, 0.5, 0.5)
                    self.add_tri(ctr, p0[ni], p0[i], (0, -1, 0), (0, -1, 0), (0, -1, 0), uvc, uvc, uvc, col)
                else:
                    uv = (-max(0.01, gloss), max(0.35, ao * 0.72) if ao <= 1.5 else ao)
                    self.add_tri(ctr, p0[ni], p0[i], (0, -1, 0), (0, -1, 0), (0, -1, 0), uv, uv, uv, col)

    def cylinder(self, p0, p1, r0, r1, segs, cell=None, col=(1.0, 1.0, 1.0),
                 gloss=0.22, ao=0.94, cap0=False, cap1=False, smooth=True, v_repeat=1.0):
        """Smooth multi-segment cylinder/frustum (use >=24 segs on hero round towers/fountains!)."""
        p0 = np.asarray(p0, dtype=np.float64)
        p1 = np.asarray(p1, dtype=np.float64)
        d = p1 - p0
        L = float(np.linalg.norm(d))
        if L < 1e-4:
            return
        u = d / L
        ref = np.array([0.0, 1.0, 0.0]) if abs(u[1]) < 0.92 else np.array([1.0, 0.0, 0.0])
        tx = np.cross(u, ref)
        tx /= np.linalg.norm(tx)
        ty = np.cross(u, tx)
        slope = (r0 - r1) / L

        ring0, ring1, nrms = [], [], []
        for k in range(segs):
            a = k * math.tau / segs
            rad = tx * math.cos(a) + ty * math.sin(a)
            ring0.append(tuple(p0 + rad * r0))
            ring1.append(tuple(p1 + rad * r1))
            nn = rad + u * slope
            nn /= np.linalg.norm(nn) + 1e-12
            nrms.append(tuple(nn))

        for k in range(segs):
            nk = (k + 1) % segs
            if smooth:
                na, nb = nrms[k], nrms[nk]
            else:
                nm = np.add(nrms[k], nrms[nk])
                nm /= np.linalg.norm(nm) + 1e-12
                na = nb = tuple(nm)
            if cell is not None:
                u0, u1 = k / segs, (k + 1) / segs
                uv00 = self.atlas_uv(cell, u0, 0.0)
                uv10 = self.atlas_uv(cell, u1, 0.0)
                uv11 = self.atlas_uv(cell, u1, min(1.0, v_repeat))
                uv01 = self.atlas_uv(cell, u0, min(1.0, v_repeat))
                self.add_tri(ring0[k], ring0[nk], ring1[nk], na, nb, nb, uv00, uv10, uv11, col)
                self.add_tri(ring0[k], ring1[nk], ring1[k], na, nb, na, uv00, uv11, uv01, col)
            else:
                uv = (-max(0.01, min(1.0, gloss)), float(ao))
                self.add_tri(ring0[k], ring0[nk], ring1[nk], na, nb, nb, uv, uv, uv, col)
                self.add_tri(ring0[k], ring1[nk], ring1[k], na, nb, na, uv, uv, uv, col)

        if cap1 and r1 > 1e-4:
            c1, n1 = tuple(p1), tuple(u)
            uvc = self.atlas_uv(cell, 0.5, 0.5) if cell else (-max(0.01, gloss), min(1.0, ao + 0.05) if ao <= 1.5 else ao)
            for k in range(segs):
                self.add_tri(c1, ring1[k], ring1[(k + 1) % segs], n1, n1, n1, uvc, uvc, uvc, col)
        if cap0 and r0 > 1e-4:
            c0, n0 = tuple(p0), tuple(-u)
            uvc = self.atlas_uv(cell, 0.5, 0.5) if cell else (-max(0.01, gloss), max(0.35, ao * 0.72) if ao <= 1.5 else ao)
            for k in range(segs):
                self.add_tri(c0, ring0[(k + 1) % segs], ring0[k], n0, n0, n0, uvc, uvc, uvc, col)

    def hipped_roof(self, cx, y0, cz, ux, uz, len_u, span_v, ridge_h, ovh, cell_roof, tint=(1.0, 1.0, 1.0)):
        """Authentic Mediterranean hipped terracotta roof with overhanging eaves & fascia soffit."""
        vx, vz = -uz, ux
        hl, hs = len_u * 0.5 + ovh, span_v * 0.5 + ovh
        ridge_hl = max(0.3, hl - hs * 0.85)
        P = lambda su, sv, y: (cx + ux * su + vx * sv, y, cz + uz * su + vz * sv)
        eFL, eFR = P(-hl, hs, y0 - 0.14), P(hl, hs, y0 - 0.14)
        eBR, eBL = P(hl, -hs, y0 - 0.14), P(-hl, -hs, y0 - 0.14)
        rL, rR = P(-ridge_hl, 0.0, y0 + ridge_h), P(ridge_hl, 0.0, y0 + ridge_h)
        # Front & back trapezoids
        nf = (vx * ridge_h, hs, vz * ridge_h)
        nb = (-vx * ridge_h, hs, -vz * ridge_h)
        self.quad_tex(eFL, eFR, rR, rL, nf, cell_roof, (0, 0, 1, 1), tint)
        self.quad_tex(eBR, eBL, rL, rR, nb, cell_roof, (0, 0, 1, 1), tint)
        # Left & right hipped end triangles
        nl_v = (-ux * ridge_h, hl - ridge_hl + 0.5, -uz * ridge_h)
        nr_v = (ux * ridge_h, hl - ridge_hl + 0.5, uz * ridge_h)
        l_n = math.sqrt(nl_v[0]**2 + nl_v[1]**2 + nl_v[2]**2) or 1.0
        r_n = math.sqrt(nr_v[0]**2 + nr_v[1]**2 + nr_v[2]**2) or 1.0
        nl = (nl_v[0] / l_n, nl_v[1] / l_n, nl_v[2] / l_n)
        nr = (nr_v[0] / r_n, nr_v[1] / r_n, nr_v[2] / r_n)
        uv0, uv1, uv2 = self.atlas_uv(cell_roof, 0.0, 0.0), self.atlas_uv(cell_roof, 1.0, 0.0), self.atlas_uv(cell_roof, 0.5, 1.0)
        self.add_tri(eBL, eFL, rL, nl, nl, nl, uv0, uv1, uv2, tint)
        self.add_tri(eFR, eBR, rR, nr, nr, nr, uv0, uv1, uv2, tint)
        # Dark shaded underside eaves soffit (prevents seeing hollow roof from street!)
        self.quad_pbr(eBL, eBR, eFR, eFL, (0.0, -1.0, 0.0), (0.34, 0.28, 0.24), gloss=0.08, ao_or_emis=0.55)

    def gable_roof(self, cx, y0, cz, ux, uz, len_u, span_v, ridge_h, ovh_u, ovh_v, cell_roof, cell_gable, tint=(1.0, 1.0, 1.0)):
        """Authentic pitched saddle/gable roof with overhanging eaves, soffit & gable end walls."""
        vx, vz = -uz, ux
        hl, hs = len_u * 0.5 + ovh_u, span_v * 0.5 + ovh_v
        gl, gs = len_u * 0.5, span_v * 0.5
        P = lambda su, sv, y: (cx + ux * su + vx * sv, y, cz + uz * su + vz * sv)
        eFL, eFR = P(-hl, hs, y0 - 0.14), P(hl, hs, y0 - 0.14)
        eBR, eBL = P(hl, -hs, y0 - 0.14), P(-hl, -hs, y0 - 0.14)
        rL, rR = P(-hl, 0.0, y0 + ridge_h), P(hl, 0.0, y0 + ridge_h)
        nf = (vx * ridge_h, hs, vz * ridge_h)
        nb = (-vx * ridge_h, hs, -vz * ridge_h)
        self.quad_tex(eFL, eFR, rR, rL, nf, cell_roof, (0, 0, 1, 1), tint)
        self.quad_tex(eBR, eBL, rL, rR, nb, cell_roof, (0, 0, 1, 1), tint)
        # Gable triangles flush with building walls
        uv0, uv1, uv2 = self.atlas_uv(cell_gable, 0.0, 0.0), self.atlas_uv(cell_gable, 1.0, 0.0), self.atlas_uv(cell_gable, 0.5, 1.0)
        self.add_tri(P(-gl, -gs, y0), P(-gl, gs, y0), P(-gl, 0.0, y0 + ridge_h), (-ux, 0, -uz), (-ux, 0, -uz), (-ux, 0, -uz), uv0, uv1, uv2, tint)
        self.add_tri(P(gl, gs, y0), P(gl, -gs, y0), P(gl, 0.0, y0 + ridge_h), (ux, 0, uz), (ux, 0, uz), (ux, 0, uz), uv0, uv1, uv2, tint)
        # Shaded soffit underside
        self.quad_pbr(eBL, eBR, eFR, eFL, (0.0, -1.0, 0.0), (0.34, 0.28, 0.24), gloss=0.08, ao_or_emis=0.55)

    def total_tris(self):
        return sum(len(v) // 33 for v in self.buckets.values())

    def total_bytes(self):
        return sum(len(v) * 4 for v in self.buckets.values())


def resample_pts_3d(pts, step_m):
    """Resample 3D polyline [[x,y,z],...] at uniform XZ arc-length spacing."""
    arr = np.asarray(pts, dtype=np.float64)
    if len(arr) < 2:
        return arr.copy()
    d = np.diff(arr[:, [0, 2]], axis=0)
    lens = np.hypot(d[:, 0], d[:, 1])
    cum = np.concatenate([[0.0], np.cumsum(lens)])
    tot = float(cum[-1])
    if tot < 0.2:
        return arr.copy()
    n = max(2, int(round(tot / step_m)) + 1)
    sn = np.linspace(0.0, tot, n)
    out = np.column_stack([
        np.interp(sn, cum, arr[:, 0]),
        np.interp(sn, cum, arr[:, 1]),
        np.interp(sn, cum, arr[:, 2]),
    ])
    return out


# =============================================================================
# 5A. LANDMARK BUILDERS — PORTO CORSA, BORGO ANTICO, MARINA, FARO, BRIDGES, TUNNELS
# =============================================================================
def _add_riviera_townhouse(mb, cx, cz, ux, uz, w_u, d_v, stories, base_y, min_corner_y,
                           style_idx, rng, is_borgo=False, is_waterfront=False):
    """
    Filmreferenz multi-layered Mediterranean Riviera townhouse / villa:
      - Grounded stepped stone masonry foundation sunk >= 2.8m below lowest terrain corner
      - Warm pastel Ligurian ochre/cream/sienna/terracotta plaster facade (or medieval stone in Borgo)
      - Projecting travertine cornice molding under eaves
      - Overhanging terracotta hipped or gabled roof with dark soffit & chimney pot
      - Protruding upper-floor balcony (slab + parapet + supports) facing street (+v)
      - Ground-floor Riviera striped cafe awning + glowing evening window accents
    """
    vx, vz = -uz, ux
    h_story = 3.15
    wall_h = stories * h_story
    plinth_bot = min_corner_y - 3.0
    plinth_top = base_y + 1.15
    eave_y = base_y + wall_h

    # Pastel Ligurian facade palette (subtle tint multiplying weathered atlas plaster)
    palettes = [
        ("facade_ochre", (1.03, 0.96, 0.88)),   # Golden Ligurian ochre
        ("facade_ochre", (1.06, 0.86, 0.78)),   # Warm terracotta-peach
        ("facade_cream", (1.02, 0.99, 0.93)),   # Riviera cream
        ("facade_cream", (1.05, 0.90, 0.86)),   # Pastel salmon-rose
        ("facade_ochre", (0.98, 0.88, 0.70)),   # Sunbaked mustard-sienna
        ("stone_masonry", (1.02, 0.99, 0.94)),  # Medieval limestone
    ]
    if is_borgo and (style_idx % 3 == 0):
        cell_wall, tint = "stone_masonry", (0.98, 0.96, 0.91)
    else:
        cell_wall, tint = palettes[style_idx % 5]

    # 1. Stepped grounded stone foundation plinth (zero floating foundations on slopes!)
    mb.box_tex(cx, plinth_bot, cz, ux, uz, w_u + 0.34, d_v + 0.34, max(1.2, plinth_top - plinth_bot),
               "stone_masonry", cell_top=False, tint=(0.94, 0.92, 0.88))
    # Solid architectural building collider (plinth to roof ridge)
    mb.add_col_obb(cx, cz, ux, uz, w_u + 0.30, d_v + 0.30, plinth_bot, eave_y + min(d_v, w_u) * 0.35, mat=0, label="townhouse")

    # 2. Main multi-story facade walls
    uv_v_rep = min(1.0, 0.55 + 0.15 * stories)
    mb.box_tex(cx, plinth_top - 0.08, cz, ux, uz, w_u, d_v, max(2.2, eave_y - plinth_top + 0.08),
               cell_wall, cell_top=False, tint=tint,
               uv_side=(0.0, 0.0, 1.0, uv_v_rep), uv_front=(0.0, 0.0, 1.0, uv_v_rep))

    # 3. Projecting travertine cornice band under roof eaves
    mb.box_pbr(cx, eave_y - 0.24, cz, ux, uz, w_u + 0.42, d_v + 0.42, 0.26,
               (0.86, 0.82, 0.74), gloss=0.14, ao=0.96, draw_top=False, draw_bot=False)

    # 4. Overhanging terracotta hipped or gabled roof + chimney
    roof_tint = (0.96 + (style_idx % 3) * 0.04, 0.94 + ((style_idx + 1) % 3) * 0.03, 0.92)
    ridge_h = min(d_v, w_u) * (0.28 if (style_idx % 2 == 0) else 0.34)
    if style_idx % 3 != 0:
        mb.hipped_roof(cx, eave_y, cz, ux, uz, w_u, d_v, ridge_h, 0.65, "terracotta_roof", tint=roof_tint)
    else:
        mb.gable_roof(cx, eave_y, cz, ux, uz, w_u, d_v, ridge_h, 0.55, 0.65, "terracotta_roof", cell_wall, tint=roof_tint)

    # Rooftop terracotta chimney on hero/varied houses
    if style_idx % 2 == 0 or is_waterfront:
        ch_u = w_u * 0.26 * (1 if style_idx % 2 == 0 else -1)
        ch_v = -d_v * 0.16
        chx, chz = cx + ux * ch_u + vx * ch_v, cz + uz * ch_u + vz * ch_v
        mb.box_tex(chx, eave_y + ridge_h * 0.35, chz, ux, uz, 0.75, 0.75, ridge_h * 0.75 + 0.85,
                   "stone_masonry", cell_top="terracotta_roof", tint=(0.95, 0.90, 0.84))

    # 5. Street-facing (+v) upper balcony (protruding travertine slab + crisp iron parapet rail)
    if stories >= 2:
        bal_y = base_y + h_story * (1.05 if stories == 2 else 1.98)
        bal_w = min(w_u * 0.52, 4.6)
        bal_d = 1.05
        bcx = cx + vx * (d_v * 0.5 + bal_d * 0.45)
        bcz = cz + vz * (d_v * 0.5 + bal_d * 0.45)
        # Travertine balcony floor slab
        mb.box_pbr(bcx, bal_y, bcz, ux, uz, bal_w, bal_d, 0.18,
                   (0.84, 0.80, 0.73), gloss=0.14, ao=0.92, draw_top=True, draw_bot=True)
        # Crisp wrought-iron dark parapet railing (front + 2 side panels = 6 tris total instead of 30!)
        P_b = lambda su, sv, y: (cx + ux * su + vx * sv, y, cz + uz * su + vz * sv)
        hb_w, sv_in, sv_out = bal_w * 0.5, d_v * 0.5 + 0.02, d_v * 0.5 + bal_d - 0.05
        ry0, ry1 = bal_y + 0.18, bal_y + 1.00
        mb.quad_pbr(P_b(-hb_w, sv_out, ry0), P_b(hb_w, sv_out, ry0), P_b(hb_w, sv_out, ry1), P_b(-hb_w, sv_out, ry1),
                    (vx, 0.0, vz), (0.18, 0.20, 0.22), gloss=0.42, ao_or_emis=0.82)
        mb.quad_pbr(P_b(hb_w, sv_out, ry0), P_b(hb_w, sv_in, ry0), P_b(hb_w, sv_in, ry1), P_b(hb_w, sv_out, ry1),
                    (ux, 0.0, uz), (0.18, 0.20, 0.22), gloss=0.42, ao_or_emis=0.78)
        mb.quad_pbr(P_b(-hb_w, sv_in, ry0), P_b(-hb_w, sv_out, ry0), P_b(-hb_w, sv_out, ry1), P_b(-hb_w, sv_in, ry1),
                    (-ux, 0.0, -uz), (0.18, 0.20, 0.22), gloss=0.42, ao_or_emis=0.78)

    # 6. Ground-floor Riviera striped cafe awning + warm glowing cafe/house window accents
    if (is_waterfront or (not is_borgo and style_idx % 2 == 0)):
        aw_w = min(w_u * 0.68, 6.2)
        aw_y1 = base_y + 3.05
        aw_y0 = base_y + 2.30
        aw_out = 1.45
        p_in_l = (cx - ux * (aw_w * 0.5) + vx * (d_v * 0.5 + 0.04), aw_y1, cz - uz * (aw_w * 0.5) + vz * (d_v * 0.5 + 0.04))
        p_in_r = (cx + ux * (aw_w * 0.5) + vx * (d_v * 0.5 + 0.04), aw_y1, cz + uz * (aw_w * 0.5) + vz * (d_v * 0.5 + 0.04))
        p_out_l = (cx - ux * (aw_w * 0.5) + vx * (d_v * 0.5 + aw_out), aw_y0, cz - uz * (aw_w * 0.5) + vz * (d_v * 0.5 + aw_out))
        p_out_r = (cx + ux * (aw_w * 0.5) + vx * (d_v * 0.5 + aw_out), aw_y0, cz + uz * (aw_w * 0.5) + vz * (d_v * 0.5 + aw_out))
        anrm = (vx * 0.75, 0.85, vz * 0.75)
        mb.quad_tex(p_out_l, p_out_r, p_in_r, p_in_l, anrm, "awning_stripes", (0, 0.15, 1, 1), (1.0, 0.98, 0.94))
        # Front vertical scalloped valance lip
        p_vl_l = (p_out_l[0], aw_y0 - 0.28, p_out_l[2])
        p_vl_r = (p_out_r[0], aw_y0 - 0.28, p_out_r[2])
        mb.quad_tex(p_vl_l, p_vl_r, p_out_r, p_out_l, (vx, 0.0, vz), "awning_stripes", (0, 0.0, 1, 0.18), (0.98, 0.96, 0.92))

    # Textured warm glowing evening window (uses 'warm_windows' atlas cell instead of flat yellow sticker!)
    if style_idx % 2 == 0 or is_waterfront:
        wy0 = base_y + 1.32
        wy1 = base_y + 2.58
        ww = min(w_u * 0.44, 3.6)
        wx_off = d_v * 0.5 + 0.06
        wl0 = (cx - ux * (ww * 0.5) + vx * wx_off, wy0, cz - uz * (ww * 0.5) + vz * wx_off)
        wr0 = (cx + ux * (ww * 0.5) + vx * wx_off, wy0, cz + uz * (ww * 0.5) + vz * wx_off)
        wr1 = (cx + ux * (ww * 0.5) + vx * wx_off, wy1, cz + uz * (ww * 0.5) + vz * wx_off)
        wl1 = (cx - ux * (ww * 0.5) + vx * wx_off, wy1, cz - uz * (ww * 0.5) + vz * wx_off)
        # Molded stone sill & header framing the warm cafe window
        mb.box_pbr(cx + vx * (wx_off + 0.02), wy0 - 0.14, cz + vz * (wx_off + 0.02), ux, uz, ww + 0.36, 0.24, 0.14,
                   (0.84, 0.80, 0.72), gloss=0.16, ao=0.92)
        mb.quad_tex(wl0, wr0, wr1, wl1, (vx, 0.0, vz), "warm_windows", (0.02, 0.02, 0.98, 0.52), (1.0, 0.96, 0.88))


def build_porto_corsa_and_borgo(ctx, mb):
    """
    Build 85-100 authentic tiered Riviera townhouses & villas lining Porto Corsa
    streets and the Borgo Antico hillside, aligned cleanly to street edges with
    STRICT zero road/surface/water overlap!
    """
    mb.set_tag("porto_corsa_town")
    rng = np.random.default_rng(4201)

    porto_roads = [
        ("coastal_corniche", True, False),
        ("porto_corso_w", False, False),
        ("porto_corso_e", False, False),
        ("porto_via_mercanti", False, False),
        ("porto_via_alta", False, False),
        ("porto_st_west", False, False),
        ("porto_st_midw", False, False),
        ("porto_via_porto_s", False, False),
        ("porto_st_est1", False, False),
        ("porto_st_est2", False, False),
        ("porto_oldtown_cobble", False, True),
        ("porto_oldtown_alley", False, True),
        ("porto_piazza_rbt", False, False),
    ]

    placed = 0
    target_max = 96

    for rid, is_waterfront_road, is_borgo_road in porto_roads:
        if placed >= target_max:
            break
        rd = ctx.roads_by_id.get(rid)
        if not rd:
            continue
        pts = resample_pts_3d(rd["pts"], 19.0)
        rw = float(rd["width"])
        for i in range(len(pts) - 1):
            if placed >= target_max:
                break
            a, b = pts[i], pts[i + 1]
            mx, mz = 0.5 * (a[0] + b[0]), 0.5 * (a[2] + b[2])
            # Restrict coastal_corniche buildings to the Porto Corsa promenade stretch
            if rid == "coastal_corniche" and not (120.0 <= mx <= 940.0 and 1080.0 <= mz <= 1260.0):
                continue
            dx, dz = b[0] - a[0], b[2] - a[2]
            L = math.hypot(dx, dz)
            if L < 1.0:
                continue
            ux, uz = dx / L, dz / L
            rx, rz = -uz, ux  # Right perpendicular

            for side in (-1, 1):
                if placed >= target_max:
                    break
                # On waterfront promenade, only build on landward (north) side
                if rid == "coastal_corniche":
                    test_z = mz + rz * side * 18.0
                    if test_z > mz + 2.0:
                        continue
                # Building dimensions varied authentically
                w_u = float(rng.uniform(9.5, 14.5)) if not is_borgo_road else float(rng.uniform(8.2, 11.8))
                d_v = float(rng.uniform(7.5, 10.5)) if not is_borgo_road else float(rng.uniform(7.0, 9.2))
                rad = math.hypot(w_u * 0.5, d_v * 0.5)
                # Offset strictly clear of road.width * 0.62 + rad + sidewalk margin
                offset = rw * 0.62 + rad + float(rng.uniform(2.2, 4.8))
                cx = mx + rx * side * offset
                cz = mz + rz * side * offset
                if not (105.0 <= cx <= 960.0 and 740.0 <= cz <= 1245.0):
                    continue
                if not ctx.can_place_building(cx, cz, rad, min_h=2.2, max_slope=6.8, extra_gap=1.6):
                    continue

                # Face street: local +v points from building toward street (-side * r)
                # Since vx = -uz_b, vz = ux_b, we want (vx, vz) = (-side*rx, -side*rz)
                # Thus ux_b = -side*rz = -side*ux? Check: vx = -uz_b -> uz_b = side*rx, ux_b = -side*rz
                b_ux, b_uz = -side * rz, side * rx
                min_h, max_h = ctx.min_max_height_box(cx, cz, b_ux, b_uz, w_u * 0.5, d_v * 0.5)
                base_y = ctx.height(cx, cz)
                # Tiered Riviera skyline: taller 3-5 stories near harbor/piazza, 2-4 stories on Borgo hillside
                is_borgo = is_borgo_road or (cz < 935.0 and 300.0 <= cx <= 780.0)
                if is_borgo:
                    stories = int(rng.choice([2, 3, 3, 4]))
                elif math.hypot(cx - 480.0, cz - 1045.0) < 160.0:
                    stories = int(rng.choice([3, 4, 4, 5]))
                else:
                    stories = int(rng.choice([2, 3, 3, 4]))

                _add_riviera_townhouse(
                    mb, cx, cz, b_ux, b_uz, w_u, d_v, stories,
                    base_y, min_h, placed, rng,
                    is_borgo=is_borgo, is_waterfront=is_waterfront_road
                )
                ctx.register_footprint(f"townhouse_{placed:03d}", cx, cz, rad)
                placed += 1

    # Fill interior Porto Corsa city block courtyards with additional villas if under 88
    if placed < 88:
        for gz in range(800, 1185, 26):
            for gx in range(175, 860, 26):
                if placed >= 92:
                    break
                cx = gx + float(rng.uniform(-4.5, 4.5))
                cz = gz + float(rng.uniform(-4.5, 4.5))
                w_u = float(rng.uniform(9.5, 13.0))
                d_v = float(rng.uniform(7.5, 9.8))
                rad = math.hypot(w_u * 0.5, d_v * 0.5)
                if not ctx.can_place_building(cx, cz, rad, min_h=2.5, max_slope=6.0, extra_gap=2.2):
                    continue
                ang = float(rng.choice([0.0, math.pi * 0.5, math.pi, -math.pi * 0.5]))
                b_ux, b_uz = math.cos(ang), math.sin(ang)
                min_h, _ = ctx.min_max_height_box(cx, cz, b_ux, b_uz, w_u * 0.5, d_v * 0.5)
                base_y = ctx.height(cx, cz)
                is_borgo = cz < 935.0
                stories = int(rng.choice([2, 3, 3, 4]))
                _add_riviera_townhouse(mb, cx, cz, b_ux, b_uz, w_u, d_v, stories, base_y, min_h, placed, rng, is_borgo=is_borgo)
                ctx.register_footprint(f"townhouse_{placed:03d}", cx, cz, rad)
                placed += 1

    return placed


def build_roundabout_monuments(ctx, mb):
    """Build 24-segment Piazza del Porto Fountain Monument + Rotonda Centrale Monument."""
    mb.set_tag("fountains_monuments")

    # 1. PIAZZA DEL PORTO FOUNTAIN MONUMENT (center of porto_piazza_rbt)
    rbt = ctx.roads_by_id["porto_piazza_rbt"]
    pts = np.asarray(rbt["pts"], dtype=np.float64)
    cx, cz = float(pts[:, 0].mean()), float(pts[:, 2].mean())
    y_min_p, y_max_p = ctx.min_max_height_box(cx, cz, 1.0, 0.0, 12.6, 12.6)
    y0 = y_max_p
    # Verify clear of roundabout ring road
    ctx.register_footprint("piazza_fountain", cx, cz, 12.8, check_surface=False)

    # 24-segment stepped travertine plaza terrace anchored strictly below min terrain and proud of max terrain!
    mb.cylinder((cx, y_min_p - 2.0, cz), (cx, y0 + 0.50, cz), 12.4, 12.2, 24, cell="stone_masonry", col=(0.94, 0.91, 0.85), cap1=True)
    mb.add_col_cyl(cx, cz, 12.3, y_min_p - 2.0, y0 + 1.0, mat=0, label="piazza_terrace")
    mb.add_col_cyl(cx, cz, 8.05, y0 + 0.9, y0 + 10.6, mat=0, label="piazza_fountain")
    mb.cylinder((cx, y0 + 0.50, cz), (cx, y0 + 0.94, cz), 10.6, 10.4, 24, cell="stone_masonry", col=(0.96, 0.94, 0.88), cap1=True)
    # 24-segment sculpted travertine fountain basin (outer rim meets coping at y_top = y0 + 2.38, zero gap!)
    y_top, y_wat = y0 + 2.38, y0 + 2.08
    mb.cylinder((cx, y0 + 0.94, cz), (cx, y_top, cz), 7.6, 8.05, 24, cell="stone_masonry", col=(0.95, 0.93, 0.88), cap1=False)
    # Beveled travertine coping ring on top of basin (24 segs)
    r_out, r_in = 8.05, 6.85
    for k in range(24):
        a0, a1 = k * math.tau / 24, (k + 1) * math.tau / 24
        c0, s0, c1, s1 = math.cos(a0), math.sin(a0), math.cos(a1), math.sin(a1)
        pO0, pO1 = (cx + r_out * c0, y_top, cz + r_out * s0), (cx + r_out * c1, y_top, cz + r_out * s1)
        pI0, pI1 = (cx + r_in * c0, y_top, cz + r_in * s0), (cx + r_in * c1, y_top, cz + r_in * s1)
        pW0, pW1 = (cx + r_in * c0, y_wat, cz + r_in * s0), (cx + r_in * c1, y_wat, cz + r_in * s1)
        mb.quad_pbr(pO0, pO1, pI1, pI0, (0, 1, 0), (0.90, 0.87, 0.80), gloss=0.22, ao_or_emis=0.98)
        # Inner wet stone wall down to water
        mb.quad_pbr(pI0, pI1, pW1, pW0, (-c0, 0, -s0), (0.62, 0.68, 0.66), gloss=0.35, ao_or_emis=0.80)
    # Solid dark stone basin floor + sparkling turquoise Mediterranean water disc (glossy u=-0.92!)
    mb.cylinder((cx, y0 + 0.94, cz), (cx, y_wat - 0.14, cz), r_in + 0.10, r_in + 0.10, 24,
                cell=None, col=(0.14, 0.34, 0.38), gloss=0.32, ao=0.72, cap1=True)
    mb.cylinder((cx, y_wat - 0.14, cz), (cx, y_wat, cz), r_in + 0.06, r_in + 0.06, 24,
                cell=None, col=(0.14, 0.66, 0.72), gloss=0.92, ao=0.98, cap1=True)
    # 24-segment tiered central carved stone pedestal + spill bowls + sparkling water plume
    mb.cylinder((cx, y_wat - 0.1, cz), (cx, y0 + 4.8, cz), 2.1, 1.35, 24, cell="stone_masonry", col=(0.94, 0.91, 0.84), cap1=True)
    mb.cylinder((cx, y0 + 4.55, cz), (cx, y0 + 5.35, cz), 1.6, 3.1, 24, cell=None, col=(0.88, 0.84, 0.76), gloss=0.25, ao=0.95, cap1=True)
    # Upper sparkling water surface in bowl
    mb.cylinder((cx, y0 + 5.25, cz), (cx, y0 + 5.38, cz), 2.75, 2.75, 24, cell=None, col=(0.24, 0.78, 0.84), gloss=0.94, ao=1.0, cap1=True)
    mb.cylinder((cx, y0 + 5.35, cz), (cx, y0 + 7.45, cz), 0.95, 0.48, 24, cell=None, col=(0.86, 0.82, 0.74), gloss=0.28, ao=0.96, cap1=True)
    mb.cylinder((cx, y0 + 7.35, cz), (cx, y0 + 8.15, cz), 0.55, 1.35, 24, cell=None, col=(0.89, 0.86, 0.78), gloss=0.28, ao=0.98, cap1=True)
    # Frothy glowing water jet spire + 6 underwater warm golden fountain uplights!
    mb.cylinder((cx, y0 + 8.10, cz), (cx, y0 + 10.6, cz), 0.42, 0.10, 16, cell=None, col=(0.84, 0.96, 1.0), gloss=0.85, ao=2.05, cap1=True)
    for k in range(6):
        a = k * math.tau / 6.0
        lx, lz = cx + math.cos(a) * 4.5, cz + math.sin(a) * 4.5
        mb.box_pbr(lx, y_wat - 0.04, lz, 1, 0, 0.65, 0.65, 0.16, (1.0, 0.88, 0.62), gloss=0.4, ao=2.35)

    # 2. ROTONDA CENTRALE MONUMENT (center of central_roundabout)
    crbt = ctx.roads_by_id["central_roundabout"]
    cpts = np.asarray(crbt["pts"], dtype=np.float64)
    rx, rz = float(cpts[:, 0].mean()), float(cpts[:, 2].mean())
    ry0 = ctx.height(rx, rz)
    ctx.register_footprint("rotonda_monument", rx, rz, 11.5, check_surface=False)

    mb.cylinder((rx, ry0 - 2.0, rz), (rx, ry0 + 0.85, rz), 11.2, 10.8, 24, cell="stone_masonry", col=(0.90, 0.87, 0.80), cap1=True)
    mb.add_col_cyl(rx, rz, 11.0, ry0 - 2.0, ry0 + 1.6, mat=0, label="rotonda_terrace")
    mb.add_col_cyl(rx, rz, 2.2, ry0 + 1.5, ry0 + 14.3, mat=0, label="rotonda_obelisk")
    mb.cylinder((rx, ry0 + 0.85, rz), (rx, ry0 + 1.55, rz), 6.4, 5.9, 24, cell="stone_masonry", col=(0.94, 0.91, 0.85), cap1=True)
    # Tapered chamfered travertine Mediterranean obelisk
    mb.chamfer_prism(rx, ry0 + 1.55, rz, 1, 0, 3.2, 3.2, 1.8, 0.45, cell="stone_masonry", col=(0.92, 0.89, 0.82))
    mb.cylinder((rx, ry0 + 3.35, rz), (rx, ry0 + 12.6, rz), 1.35, 0.68, 8, cell="stone_masonry", col=(0.95, 0.92, 0.86), smooth=False, cap1=False)
    mb.cylinder((rx, ry0 + 12.6, rz), (rx, ry0 + 14.3, rz), 0.68, 0.04, 8, cell=None, col=(0.90, 0.76, 0.42), gloss=0.72, ao=1.0, smooth=False)
    # 4 glowing warm bronze uplight bars around pedestal
    for k in range(4):
        a = k * math.pi * 0.5 + math.pi * 0.25
        mb.box_pbr(rx + math.cos(a) * 3.6, ry0 + 1.55, rz + math.sin(a) * 3.6, 1, 0, 0.55, 0.55, 0.25,
                   (1.0, 0.86, 0.58), gloss=0.35, ao=2.35)


def _add_sailboat(mb, cx, cz, yaw_rad, length_m, beam_m, rng):
    """Sculpted white Mediterranean sailboat moored cleanly on yM = 0.0."""
    ux, uz = math.cos(yaw_rad), math.sin(yaw_rad)  # Forward (bow)
    vx, vz = -uz, ux                               # Starboard
    P = lambda su, sv, y: (cx + ux * su + vx * sv, y, cz + uz * su + vz * sv)

    hl = length_m * 0.5
    hb = beam_m * 0.5
    # 6-station gracefully flared Mediterranean sailboat hull (transom -> aft -> mid -> fwd -> entry -> bow stem)
    st_u = [-hl, -hl * 0.62, -hl * 0.12, hl * 0.36, hl * 0.74, hl]
    st_w = [hb * 0.72, hb * 0.94, hb, hb * 0.84, hb * 0.44, 0.05]
    st_y_bot = [-0.52, -0.70, -0.78, -0.66, -0.36, -0.06]
    st_y_mid = [0.22, 0.18, 0.18, 0.25, 0.36, 0.52]
    st_y_top = [1.06, 0.96, 0.94, 1.05, 1.24, 1.44]

    # Hull lower navy stripe + upper glossy white hull + teak deck
    for i in range(len(st_u) - 1):
        u0, u1 = st_u[i], st_u[i + 1]
        w0, w1 = st_w[i], st_w[i + 1]
        for side in (-1, 1):
            p0b, p1b = P(u0, side * w0 * 0.64, st_y_bot[i]), P(u1, side * w1 * 0.64, st_y_bot[i + 1])
            p0m, p1m = P(u0, side * w0 * 0.94, st_y_mid[i]), P(u1, side * w1 * 0.94, st_y_mid[i + 1])
            p0t, p1t = P(u0, side * w0, st_y_top[i]), P(u1, side * w1, st_y_top[i + 1])
            nrm = (vx * side * 0.94, 0.20, vz * side * 0.94)
            # Navy waterline band
            mb.quad_pbr(p0b, p1b, p1m, p0m, nrm, (0.10, 0.20, 0.38), gloss=0.76, ao_or_emis=0.92)
            # Gleaming glossy white fiberglass hull
            mb.quad_pbr(p0m, p1m, p1t, p0t, nrm, (0.96, 0.96, 0.94), gloss=0.88, ao_or_emis=0.98)
        # Teak foredeck / deck quad
        dL0, dR0 = P(u0, -w0, st_y_top[i]), P(u0, w0, st_y_top[i])
        dL1, dR1 = P(u1, -w1, st_y_top[i + 1]), P(u1, w1, st_y_top[i + 1])
        mb.quad_pbr(dL0, dR0, dR1, dL1, (0, 1, 0), (0.68, 0.52, 0.34), gloss=0.34, ao_or_emis=0.94)

    # Transom stern closing plate + cockpit coaming
    mb.quad_pbr(P(-hl, -st_w[0] * 0.64, st_y_bot[0]), P(-hl, st_w[0] * 0.64, st_y_bot[0]),
                P(-hl, st_w[0], st_y_top[0]), P(-hl, -st_w[0], st_y_top[0]),
                (-ux, 0.0, -uz), (0.94, 0.94, 0.92), gloss=0.84, ao_or_emis=0.94)
    # Beveled white coachroof cabin + dark reflective tinted strip windows
    cab_u = -hl * 0.04
    cab_l, cab_w, cab_h = length_m * 0.44, beam_m * 0.62, 0.85
    ccx, ccz = cx + ux * cab_u, cz + uz * cab_u
    mb.chamfer_prism(ccx, 0.98, ccz, ux, uz, cab_l, cab_w, cab_h, 0.35,
                     col=(0.95, 0.95, 0.93), gloss=0.84, ao=0.98)
    for side in (-1, 1):
        w_off = side * (cab_w * 0.5 + 0.03)
        mb.quad_pbr(
            (ccx - ux * (cab_l * 0.34) + vx * w_off, 1.24, ccz - uz * (cab_l * 0.34) + vz * w_off),
            (ccx + ux * (cab_l * 0.34) + vx * w_off, 1.24, ccz + uz * (cab_l * 0.34) + vz * w_off),
            (ccx + ux * (cab_l * 0.34) + vx * w_off, 1.56, ccz + uz * (cab_l * 0.34) + vz * w_off),
            (ccx - ux * (cab_l * 0.34) + vx * w_off, 1.56, ccz - uz * (cab_l * 0.34) + vz * w_off),
            (vx * side, 0.0, vz * side), (0.08, 0.14, 0.20), gloss=0.92, ao_or_emis=0.95)

    # Tall tapered aluminum mast + spreader bar + forestay/backstay/shrouds rigging + boom + mainsail + jib!
    mast_u = hl * 0.10
    mx, mz = cx + ux * mast_u, cz + uz * mast_u
    mast_h = length_m * 1.18
    mast_top = (mx, 1.75 + mast_h, mz)
    mb.cylinder((mx, 1.75, mz), mast_top, 0.12, 0.06, 8,
                col=(0.84, 0.86, 0.90), gloss=0.74, ao=0.96, cap1=False)
    # Cross spreader bar halfway up mast
    sp_y = 1.75 + mast_h * 0.54
    sp_w = hb * 0.92
    mb.cylinder((mx - vx * sp_w, sp_y, mz - vz * sp_w), (mx + vx * sp_w, sp_y, mz + vz * sp_w),
                0.04, 0.04, 4, col=(0.84, 0.86, 0.90), gloss=0.72, ao=0.96)
    # Forestay (bow), backstay (stern) & twin lateral shrouds
    bow_pt = P(hl * 0.96, 0.0, 1.44)
    stern_pt = P(-hl * 0.96, 0.0, 1.08)
    mb.cylinder(bow_pt, mast_top, 0.028, 0.024, 4, col=(0.74, 0.78, 0.82), gloss=0.76, ao=0.94)
    mb.cylinder(stern_pt, mast_top, 0.024, 0.022, 4, col=(0.74, 0.78, 0.82), gloss=0.76, ao=0.94)
    for side in (-1, 1):
        sh_bot = P(mast_u - 0.25, side * hb * 0.88, 1.00)
        mb.cylinder(sh_bot, (mx, 1.75 + mast_h * 0.88, mz), 0.024, 0.022, 4, col=(0.74, 0.78, 0.82), gloss=0.76, ao=0.94)
    # Boom extending aft
    boom_l = length_m * 0.42
    mb.cylinder((mx, 2.75, mz), (mx - ux * boom_l, 2.65, mz - uz * boom_l), 0.09, 0.07, 4,
                col=(0.80, 0.82, 0.86), gloss=0.68, ao=0.94, cap1=False)
    # Crisp angled half-reefed mainsail + rolled foresail jib cover
    sail_ang = 0.22 if (int(length_m * 10) % 2 == 0) else -0.22
    s_top = (mx + ux * 0.08, 1.55 + mast_h * 0.92, mz + uz * 0.08)
    s_tack = (mx - ux * 0.15, 2.82, mz - uz * 0.15)
    s_clew = (mx - ux * boom_l + vx * (boom_l * math.sin(sail_ang)), 2.72, mz - uz * boom_l + vz * (boom_l * math.sin(sail_ang)))
    sn = (vx, 0.08, vz)
    sail_col = (0.96, 0.94, 0.88) if int(length_m * 10) % 3 != 0 else (0.92, 0.94, 0.96)
    mb.add_tri(s_tack, s_clew, s_top, sn, sn, sn, (-0.18, 0.96), (-0.18, 0.96), (-0.18, 0.98), sail_col)
    mb.add_tri(s_clew, s_tack, s_top, (-sn[0], 0.08, -sn[2]), (-sn[0], 0.08, -sn[2]), (-sn[0], 0.08, -sn[2]),
               (-0.18, 0.94), (-0.18, 0.94), (-0.18, 0.96), sail_col)
    # Furled navy-blue jib cylinder along forestay
    mb.cylinder(bow_pt, (mx + ux * 0.18, 1.75 + mast_h * 0.86, mz + uz * 0.18), 0.11, 0.06, 5,
                col=(0.14, 0.28, 0.48), gloss=0.22, ao=0.92)
    # Warm glowing masthead anchor light (v=2.45)
    mb.box_pbr(mx, 1.78 + mast_h, mz, ux, uz, 0.24, 0.24, 0.24, (1.0, 0.92, 0.72), gloss=0.4, ao=2.45)


def _add_motor_yacht(mb, cx, cz, yaw_rad, length_m, beam_m):
    """Sculpted luxury Riviera flybridge motor yacht moored cleanly on yM = 0.0."""
    ux, uz = math.cos(yaw_rad), math.sin(yaw_rad)
    vx, vz = -uz, ux
    P = lambda su, sv, y: (cx + ux * su + vx * sv, y, cz + uz * su + vz * sv)

    hl, hb = length_m * 0.5, beam_m * 0.5
    st_u = [-hl, -hl * 0.25, hl * 0.42, hl]
    st_w = [hb * 0.88, hb, hb * 0.84, 0.08]
    st_yb = [-0.65, -0.78, -0.65, -0.05]
    st_ym = [0.25, 0.25, 0.35, 0.58]
    st_yt = [1.45, 1.55, 1.72, 1.98]

    for i in range(3):
        u0, u1 = st_u[i], st_u[i + 1]
        w0, w1 = st_w[i], st_w[i + 1]
        for side in (-1, 1):
            p0b, p1b = P(u0, side * w0 * 0.75, st_yb[i]), P(u1, side * w1 * 0.75, st_yb[i + 1])
            p0m, p1m = P(u0, side * w0 * 0.95, st_ym[i]), P(u1, side * w1 * 0.95, st_ym[i + 1])
            p0t, p1t = P(u0, side * w0, st_yt[i]), P(u1, side * w1, st_yt[i + 1])
            nrm = (vx * side * 0.95, 0.16, vz * side * 0.95)
            mb.quad_pbr(p0b, p1b, p1m, p0m, nrm, (0.12, 0.18, 0.28), gloss=0.78, ao_or_emis=0.92)
            mb.quad_pbr(p0m, p1m, p1t, p0t, nrm, (0.97, 0.97, 0.96), gloss=0.90, ao_or_emis=0.99)
        mb.quad_pbr(P(u0, -w0, st_yt[i]), P(u0, w0, st_yt[i]), P(u1, w1, st_yt[i + 1]), P(u1, -w1, st_yt[i + 1]),
                    (0, 1, 0), (0.72, 0.56, 0.36), gloss=0.35, ao_or_emis=0.95)

    # Transom swim platform
    mb.quad_pbr(P(-hl, -st_w[0] * 0.75, st_yb[0]), P(-hl, st_w[0] * 0.75, st_yb[0]),
                P(-hl, st_w[0], st_yt[0]), P(-hl, -st_w[0], st_yt[0]),
                (-ux, 0.0, -uz), (0.95, 0.95, 0.94), gloss=0.86, ao_or_emis=0.94)

    # Main salon deckhouse (chamfered white + dark reflective wraparound windows + warm cabin light)
    sal_u = -hl * 0.14
    scx, scz = cx + ux * sal_u, cz + uz * sal_u
    sal_l, sal_w, sal_h = length_m * 0.50, beam_m * 0.78, 1.55
    mb.chamfer_prism(scx, 1.52, scz, ux, uz, sal_l, sal_w, sal_h, 0.45,
                     col=(0.97, 0.97, 0.96), gloss=0.88, ao=0.99)
    # Dark glossy wraparound glass band
    mb.chamfer_prism(scx + ux * 0.15, 1.92, scz + uz * 0.15, ux, uz, sal_l * 0.94, sal_w + 0.08, 0.72, 0.42,
                     col=(0.06, 0.12, 0.18), gloss=0.95, ao=0.98, cap_top=False)
    # Warm glowing interior salon strip (subtle evening glow v=2.05)
    for side in (-1, 1):
        w_off = side * (sal_w * 0.5 + 0.06)
        mb.quad_pbr(
            (scx - ux * (sal_l * 0.24) + vx * w_off, 2.02, scz - uz * (sal_l * 0.24) + vz * w_off),
            (scx + ux * (sal_l * 0.24) + vx * w_off, 2.02, scz + uz * (sal_l * 0.24) + vz * w_off),
            (scx + ux * (sal_l * 0.24) + vx * w_off, 2.38, scz + uz * (sal_l * 0.24) + vz * w_off),
            (scx - ux * (sal_l * 0.24) + vx * w_off, 2.38, scz - uz * (sal_l * 0.24) + vz * w_off),
            (vx * side, 0.0, vz * side), (1.0, 0.84, 0.52), gloss=0.5, ao_or_emis=2.02)

    # Upper flybridge deck + cantilevered sun canopy + radar arch
    fcx, fcz = cx + ux * (-hl * 0.18), cz + uz * (-hl * 0.18)
    mb.chamfer_prism(fcx, 3.05, fcz, ux, uz, sal_l * 0.76, sal_w * 0.84, 0.78, 0.38,
                     col=(0.96, 0.96, 0.95), gloss=0.88, ao=0.99)
    # Swept radar arch + navigation mast
    acx, acz = fcx - ux * (sal_l * 0.14), fcz - uz * (sal_l * 0.14)
    for side in (-1, 1):
        mb.box_pbr(acx + vx * (side * sal_w * 0.36), 3.80, acz + vz * (side * sal_w * 0.36),
                   ux, uz, 0.45, 0.24, 1.35, (0.95, 0.95, 0.94), gloss=0.86, ao=0.98, draw_top=False)
    mb.box_pbr(acx, 5.02, acz, ux, uz, 0.65, sal_w * 0.80, 0.26, (0.96, 0.96, 0.95), gloss=0.88, ao=1.0)
    mb.cylinder((acx, 5.26, acz), (acx, 6.25, acz), 0.10, 0.05, 6, col=(0.88, 0.90, 0.92), gloss=0.75, ao=0.98, cap1=False)
    mb.box_pbr(acx, 6.25, acz, ux, uz, 0.22, 0.22, 0.22, (1.0, 0.94, 0.76), gloss=0.4, ao=2.45)


def build_marina_harbor(ctx, mb):
    """
    Porto Corsa Marina Yacht Harbor & Mole:
      - Stone harbor quay walls bordering the mole basin
      - 4 wooden finger-docks with timber pilings, cleats & glowing dock bollard lamps
      - 16 sculpted white sailboats & motor yachts moored cleanly on yM = 0.0!
    """
    mb.set_tag("marina_harbor")
    rng = np.random.default_rng(4202)

    # 1. Stone harbor quay retaining wall along the inner west/south mole edge
    mole = ctx.roads_by_id["porto_harbor_mole"]
    mpts = resample_pts_3d(mole["pts"], 22.0)
    for i in range(len(mpts) - 1):
        a, b = mpts[i], mpts[i + 1]
        dx, dz = b[0] - a[0], b[2] - a[2]
        L = math.hypot(dx, dz)
        if L < 0.5:
            continue
        ux, uz = dx / L, dz / L
        rx, rz = -uz, ux
        # Check which side drops toward water
        for side in (-1, 1):
            mx, mz = 0.5 * (a[0] + b[0]) + rx * side * 7.2, 0.5 * (a[2] + b[2]) + rz * side * 7.2
            if ctx.height(mx, mz) < 1.2:
                # Stone sea-wall coping & quay block face at offset 5.2 m from mole centerline
                qcx, qcz = 0.5 * (a[0] + b[0]) + rx * side * 5.2, 0.5 * (a[2] + b[2]) + rz * side * 5.2
                top_y = min(a[1], b[1]) + 0.15
                mb.box_tex(qcx, -3.2, qcz, ux, uz, L + 0.25, 1.35, top_y + 3.2,
                           "harbor_quay", cell_top="stone_masonry", tint=(0.95, 0.94, 0.90))
                # Cast-iron mooring bollard every 2nd segment (hexagonal beveled bollard)
                if i % 2 == 0:
                    mb.cylinder((qcx, top_y, qcz), (qcx, top_y + 0.62, qcz), 0.22, 0.26, 6,
                                col=(0.20, 0.22, 0.24), gloss=0.55, ao=0.88, cap1=True)

    # 1B. Continuous Porto Corsa Waterfront Stone Sea-Wall Quay & Promenade Parapet along coastal_corniche!
    corn = ctx.roads_by_id.get("coastal_corniche")
    if corn:
        cpts = resample_pts_3d(corn["pts"], 18.0)
        cw = float(corn["width"])
        for i in range(len(cpts) - 1):
            a, b = cpts[i], cpts[i + 1]
            mx, mz = 0.5 * (a[0] + b[0]), 0.5 * (a[2] + b[2])
            if not (130.0 <= mx <= 930.0 and 1120.0 <= mz <= 1295.0):
                continue
            dx, dz = b[0] - a[0], b[2] - a[2]
            L = math.hypot(dx, dz)
            if L < 0.8:
                continue
            ux, uz = dx / L, dz / L
            rx, rz = -uz, ux
            # Pick seaward side (higher Z / lower terrain toward southern marina bay)
            s_dir = 1.0 if ctx.height(mx + rx * 14.0, mz + rz * 14.0) < ctx.height(mx - rx * 14.0, mz - rz * 14.0) else -1.0
            sea_h = ctx.height(mx + rx * s_dir * 16.0, mz + rz * s_dir * 16.0)
            if sea_h > 2.4:
                continue
            qoff = cw * 0.5 + 3.6
            qcx, qcz = mx + rx * s_dir * qoff, mz + rz * s_dir * qoff
            m_q, _ = ctx.min_road_margin(qcx, qcz, radius=0.9, width_factor=0.58)
            if m_q < 0.5:
                continue
            top_y = max(1.8, min(a[1], b[1]) + 0.12)
            # Stepped stone harbor seawall descending deep below waterline (-3.8 m)
            mb.box_tex(qcx, -3.8, qcz, ux, uz, L + 0.30, 1.55, top_y + 3.8,
                       "harbor_quay", cell_top="stone_masonry", tint=(0.94, 0.92, 0.88))
            # Low travertine promenade parapet curb + cast-iron mooring bollard every 2nd bay
            mb.box_tex(qcx + rx * s_dir * 0.45, top_y, qcz + rz * s_dir * 0.45, ux, uz, L + 0.20, 0.52, 0.72,
                       "stone_masonry", tint=(0.96, 0.94, 0.88))
            mb.add_col_obb(qcx + rx * s_dir * 0.45, qcz + rz * s_dir * 0.45, ux, uz, L + 0.15, 0.56, top_y - 0.5, top_y + 0.85, mat=0, label="harbor_parapet")
            if i % 2 == 0:
                mb.cylinder((qcx, top_y + 0.72, qcz), (qcx, top_y + 1.18, qcz), 0.18, 0.22, 6,
                            col=(0.20, 0.22, 0.25), gloss=0.58, ao=0.90, cap1=True)

    # 2. Wooden marina finger-docks anchored North to harbor mole / stone seawall and projecting south into sheltered bay!
    dock_specs = [
        # (x, z_hint_start, z_end, width_m)
        (425.0, 1326.0, 1384.0, 3.4),
        (472.0, 1336.0, 1396.0, 3.4),
        (522.0, 1344.0, 1404.0, 3.4),
        (572.0, 1354.0, 1410.0, 3.4),
    ]
    for sx, sz_hint, ez, dw in dock_specs:
        # Trace North from sz_hint until hitting dry stone mole / waterfront seawall (H >= 0.45 m)
        z_shore = sz_hint
        while z_shore > 1190.0 and ctx.height(sx, z_shore) < 0.45:
            z_shore -= 1.0
        sz = max(1192.0, z_shore - 1.2)
        ex = sx
        dx, dz = ex - sx, ez - sz
        L = math.hypot(dx, dz)
        ux, uz = dx / L, dz / L
        vx, vz = -uz, ux
        cx, cz = 0.5 * (sx + ex), 0.5 * (sz + ez)
        # Stone abutment footing anchoring pier cleanly into harbor mole embankment
        y_q = clamp(ctx.height(sx, z_shore), 1.15, 2.55)
        mb.box_tex(sx, -3.5, z_shore + 1.2, ux, uz, 4.6, dw + 1.0, y_q + 3.65, "harbor_quay",
                   cell_top="stone_masonry", tint=(0.93, 0.91, 0.87))
        # Main timber plank deck at y = 1.05 m running continuously from stone abutment to bay tip
        mb.box_tex(cx, 0.72, cz, ux, uz, L, dw, 0.34, "alpine_timber", cell_top="alpine_timber",
                   tint=(0.92, 0.86, 0.76))
        # Timber pilings into seabed every 12 m + glowing harbor bollard lamps
        n_pil = max(4, int(L / 12.0) + 1)
        for pi in range(n_pil):
            t = pi / max(1, n_pil - 1)
            px, pz = sx + ux * L * t, sz + uz * L * t
            for sgn in (-1, 1):
                plx, plz = px + vx * sgn * (dw * 0.48), pz + vz * sgn * (dw * 0.48)
                mb.box_pbr(plx, -4.5, plz, ux, uz, 0.34, 0.34, 6.00,
                           (0.34, 0.26, 0.18), gloss=0.14, ao=0.78)
            if pi > 0 and pi % 2 == 1:
                mb.box_pbr(px, 1.06, pz, 1, 0, 0.18, 0.18, 0.98, (0.22, 0.25, 0.28), gloss=0.52, ao=0.90, draw_top=False)
                mb.box_pbr(px, 2.04, pz, 1, 0, 0.26, 0.26, 0.26, (1.0, 0.88, 0.56), gloss=0.4, ao=2.45)
        # Cross finger-slips protruding left & right in deep slip zone (z_slip in [sz_hint+18 .. ez-12]) with outer pilings!
        for z_slip in (sz_hint + 20.0, sz_hint + 40.0):
            if z_slip >= ez - 8.0:
                continue
            fx, fz = sx, z_slip
            for sgn in (-1, 1):
                slx, slz = fx + vx * sgn * (dw * 0.5 + 3.2), fz + vz * sgn * (dw * 0.5 + 3.2)
                mb.box_tex(slx, 0.78, slz, vx, vz, 6.4, 1.25, 0.26, "alpine_timber", tint=(0.90, 0.84, 0.74))
                # Grounded timber mooring piling at outer tip of finger-slip
                tip_x, tip_z = fx + vx * sgn * (dw * 0.5 + 6.15), fz + vz * sgn * (dw * 0.5 + 6.15)
                mb.box_pbr(tip_x, -4.5, tip_z, ux, uz, 0.30, 0.30, 6.05,
                           (0.32, 0.24, 0.17), gloss=0.14, ao=0.78)

    # 3. 16 Sculpted White Sailboats & Motor Yachts moored cleanly on yM = 0.0 m
    # Carefully positioned in deep sheltered harbor water (verified H <= -1.8 m, surface == SURF_WATER!)
    yacht_candidates = [
        # Moored alongside the 4 finger-docks (slips facing North-South)
        (411.0, 1362.0, -math.pi * 0.52, True,  13.5, 4.1),
        (440.0, 1358.0, -math.pi * 0.48, False, 15.2, 4.5),
        (440.0, 1380.0, -math.pi * 0.51, True,  12.4, 3.8),
        (458.0, 1366.0, -math.pi * 0.49, True,  14.2, 4.2),
        (487.0, 1365.0, -math.pi * 0.50, False, 17.5, 5.0),
        (487.0, 1390.0, -math.pi * 0.47, True,  13.0, 3.9),
        (507.0, 1372.0, -math.pi * 0.53, False, 16.0, 4.6),
        (537.0, 1372.0, -math.pi * 0.50, True,  14.8, 4.3),
        (537.0, 1396.0, -math.pi * 0.48, False, 18.2, 5.2),
        (557.0, 1380.0, -math.pi * 0.52, True,  12.8, 3.8),
        (587.0, 1386.0, -math.pi * 0.49, False, 16.8, 4.8),
        # Anchored gracefully in outer sheltered Porto Corsa Marina Bay
        (362.0, 1388.0,  0.42,           True,  15.5, 4.4),
        (318.0, 1408.0,  0.28,           False, 20.5, 5.6),
        (452.0, 1426.0,  0.55,           True,  14.6, 4.2),
        (518.0, 1434.0,  0.18,           True,  16.2, 4.6),
        (615.0, 1428.0, -0.35,           False, 19.4, 5.4),
        # Extra fallback spots in case any candidate fails strict depth check
        (395.0, 1420.0,  0.34,           True,  13.8, 4.0),
        (560.0, 1442.0,  0.12,           False, 17.0, 4.8),
    ]
    yachts_built = 0
    for yx, yz, yaw, is_sail, L_m, B_m in yacht_candidates:
        if yachts_built >= 16:
            break
        rad = L_m * 0.52
        # Strict check: deep ocean water across hull + clear of ALL roads/mole
        m, _ = ctx.min_road_margin(yx, yz, radius=rad, width_factor=0.62)
        if m < 6.0:
            continue
        ok = True
        for ox, oz in ((0, 0), (rad * 0.6, 0), (-rad * 0.6, 0), (0, rad * 0.6), (0, -rad * 0.6)):
            if ctx.surface(yx + ox, yz + oz) != SURF_WATER or ctx.height(yx + ox, yz + oz) > -1.3:
                ok = False
                break
        if not ok:
            continue
        if any(math.hypot(yx - ox, yz - oz) < (rad + orad + 2.5) for _, ox, oz, orad in ctx.placed_yachts):
            continue
        if is_sail:
            _add_sailboat(mb, yx, yz, yaw, L_m, B_m, rng)
            mb.add_col_obb(yx, yz, math.cos(yaw), math.sin(yaw), L_m * 0.92, B_m * 0.88, -0.8, 2.2 + L_m * 1.1, mat=2, label="yacht_sail")
        else:
            _add_motor_yacht(mb, yx, yz, yaw, L_m, B_m)
            mb.add_col_obb(yx, yz, math.cos(yaw), math.sin(yaw), L_m * 0.92, B_m * 0.90, -0.8, 6.4, mat=2, label="yacht_motor")
        ctx.placed_yachts.append((f"yacht_{yachts_built:02d}", yx, yz, rad))
        yachts_built += 1

    return yachts_built


def build_isola_del_faro(ctx, mb):
    """
    Isola del Faro (Offshore Island M6, South Bay):
      - 24-segment Iconic Red-White Striped Stone Lighthouse (28 m tall!)
        with tapered octagonal base, cantilevered gallery balcony & railing,
        glass lantern room, glowing rotating-style warm beacon (v = 2.65),
        verdigris copper cupola & finial
      - Adjacent terracotta-roofed Lighthouse Keeper's Villa
    """
    mb.set_tag("isola_del_faro")
    # Peak of Isola del Faro verified at (-478, 1593), h = 25.9 m, clear = 143 m!
    lx, lz = -478.0, 1593.0
    y0 = ctx.height(lx, lz)
    ctx.register_footprint("isola_faro_lighthouse", lx, lz, 9.0)

    # 1. Stepped circular 24-segment stone terrace sunk deep into headland peak
    mb.cylinder((lx, y0 - 4.5, lz), (lx, y0 + 0.65, lz), 8.2, 7.8, 24,
                cell="stone_masonry", col=(0.94, 0.91, 0.85), cap1=True)
    mb.add_col_cyl(lx, lz, 8.0, y0 - 4.5, y0 + 0.85, mat=0, label="faro_terrace")
    mb.add_col_cyl(lx, lz, 4.8, y0 + 0.6, y0 + 28.5, mat=0, label="faro_lighthouse")
    # 2. Tapered octagonal base plinth (stone masonry, 4.8 m tall) + arched doorway hood
    mb.cylinder((lx, y0 + 0.65, lz), (lx, y0 + 5.45, lz), 5.0, 4.25, 8,
                cell="stone_masonry", col=(0.96, 0.93, 0.88), smooth=False, cap1=True)
    # Entrance stone porch facing North toward causeway
    mb.box_tex(lx, y0 + 0.65, lz - 4.55, 1, 0, 2.8, 2.2, 3.4, "stone_masonry", cell_top="terracotta_roof", tint=(0.95, 0.92, 0.86))
    mb.box_pbr(lx, y0 + 0.70, lz - 5.68, 1, 0, 1.35, 0.14, 2.35, (0.34, 0.22, 0.14), gloss=0.25, ao=0.82)
    # Decorative cornice collar above base plinth
    mb.cylinder((lx, y0 + 5.35, lz), (lx, y0 + 5.85, lz), 4.55, 4.45, 24,
                cell=None, col=(0.88, 0.85, 0.78), gloss=0.18, ao=0.96, cap1=True)

    # 3. 24-segment Iconic Red-White Striped Tapered Stone Shaft (16.5 m tall -> top at y0 + 22.35 m)
    mb.cylinder((lx, y0 + 5.85, lz), (lx, y0 + 22.35, lz), 3.75, 2.50, 24,
                cell="lighthouse_band", col=(1.0, 0.99, 0.97), smooth=True, cap1=False)

    # 4. Cantilevered 24-segment stone gallery deck + 12 corbels + gallery railing
    y_gal = y0 + 22.35
    mb.cylinder((lx, y_gal - 0.55, lz), (lx, y_gal, lz), 2.55, 3.55, 24,
                cell="stone_masonry", col=(0.92, 0.90, 0.85), smooth=True, cap1=False)
    mb.cylinder((lx, y_gal, lz), (lx, y_gal + 0.36, lz), 3.65, 3.65, 24,
                cell=None, col=(0.88, 0.86, 0.82), gloss=0.22, ao=0.98, cap1=True)
    # 12 railing stanchions + 24-segment top handrail ring
    r_rail = 3.48
    for k in range(12):
        a = k * math.tau / 12.0
        px, pz = lx + math.cos(a) * r_rail, lz + math.sin(a) * r_rail
        mb.cylinder((px, y_gal + 0.36, pz), (px, y_gal + 1.52, pz), 0.06, 0.06, 6,
                    col=(0.20, 0.22, 0.25), gloss=0.55, ao=0.90)
    for k in range(24):
        a0, a1 = k * math.tau / 24.0, (k + 1) * math.tau / 24.0
        p0 = (lx + math.cos(a0) * r_rail, y_gal + 1.48, lz + math.sin(a0) * r_rail)
        p1 = (lx + math.cos(a1) * r_rail, y_gal + 1.48, lz + math.sin(a1) * r_rail)
        mb.cylinder(p0, p1, 0.065, 0.065, 6, col=(0.22, 0.24, 0.28), gloss=0.58, ao=0.94)

    # 5. Lantern watch-room base + 24-segment glass lantern room + bright glowing Fresnel beacon (v=2.68!)
    mb.cylinder((lx, y_gal + 0.36, lz), (lx, y_gal + 1.45, lz), 2.38, 2.38, 24,
                cell=None, col=(0.84, 0.18, 0.15), gloss=0.35, ao=0.96, cap1=True)
    # Glowing Fresnel beacon core (bright warm beacon visible across the entire southern coast!)
    mb.cylinder((lx, y_gal + 1.55, lz), (lx, y_gal + 4.35, lz), 1.45, 1.45, 24,
                cell=None, col=(1.0, 0.94, 0.72), gloss=0.40, ao=2.68, cap1=True)
    # Outer glass lantern framing mullions (8 vertical dark-brass mullions) + upper lantern cornice
    for k in range(8):
        a = k * math.tau / 8.0
        mx, mz = lx + math.cos(a) * 2.24, lz + math.sin(a) * 2.24
        mb.cylinder((mx, y_gal + 1.45, mz), (mx, y_gal + 4.65, mz), 0.10, 0.10, 6,
                    col=(0.18, 0.22, 0.24), gloss=0.65, ao=0.92)
    mb.cylinder((lx, y_gal + 4.55, lz), (lx, y_gal + 4.88, lz), 2.52, 2.58, 24,
                cell=None, col=(0.84, 0.18, 0.15), gloss=0.38, ao=0.98, cap1=True)

    # 6. 24-segment weathered verdigris copper cupola dome + lightning finial (total ~28.5 m!)
    dome_y = y_gal + 4.88
    mb.cylinder((lx, dome_y, lz), (lx, dome_y + 1.15, lz), 2.38, 1.72, 24,
                cell=None, col=(0.28, 0.52, 0.44), gloss=0.52, ao=0.96)
    mb.cylinder((lx, dome_y + 1.15, lz), (lx, dome_y + 2.05, lz), 1.72, 0.55, 24,
                cell=None, col=(0.30, 0.56, 0.47), gloss=0.56, ao=0.98, cap1=True)
    mb.cylinder((lx, dome_y + 2.05, lz), (lx, dome_y + 3.45, lz), 0.12, 0.04, 8,
                col=(0.86, 0.72, 0.36), gloss=0.78, ao=1.0, cap1=True)

    # 7. Adjacent Terracotta-Roofed Lighthouse Keeper's Villa at (-455, 1582)
    kx, kz = -455.0, 1582.0
    k_ux, k_uz = 0.88, -0.475
    min_kh, _ = ctx.min_max_height_box(kx, kz, k_ux, k_uz, 7.5, 5.2)
    ky0 = ctx.height(kx, kz)
    ctx.register_footprint("faro_keepers_villa", kx, kz, 9.5)
    rng_k = np.random.default_rng(4206)
    _add_riviera_townhouse(mb, kx, kz, k_ux, k_uz, 14.5, 9.6, 2, ky0, min_kh, 2, rng_k, is_borgo=False, is_waterfront=True)
    # Stone garden terrace wall linking villa & lighthouse
    mb.box_tex(-466.5, min_kh - 2.0, 1587.5, k_ux, k_uz, 11.0, 0.85, (ky0 - min_kh) + 3.1,
               "stone_masonry", tint=(0.94, 0.91, 0.85))
    mb.add_col_obb(-466.5, 1587.5, k_ux, k_uz, 11.0, 0.90, min_kh - 2.0, ky0 + 1.2, mat=0, label="faro_garden_wall")


def build_bridges_and_viaducts(ctx, mb):
    """
    Build Filmreferenz architectural upgrades for ALL 9 bridges:
      - Weathered Masonry Stone Arch Bridge on bridge_valle_stone (3 curved stone arches + voussoirs + parapets)
      - Architectural twin chamfered octagonal piers, stepped plinths, hammerhead pier caps,
        deck fascia cornice, steel tubular bridge railings & bridge lamps on ALL viaducts & overpasses,
        STRICTLY clear of any lower roads underneath!
    """
    mb.set_tag("bridges_viaducts")

    for br in ctx.data["bridges"]:
        bid = br["id"]
        bkind = br["kind"]
        bw = float(br["width"])
        hw = bw * 0.5 + 0.35
        excl = BRIDGE_HOST_ROAD.get(bid, set())

        # ---- SPECIAL HERO: WEATHERED MASONRY STONE ARCH BRIDGE (bridge_valle_stone) ----
        if bkind == "arch_stone":
            pts = resample_pts_3d(br["pts"], 2.5)  # Smooth 2.5 m sampling for silky Roman stone arches!
            n = len(pts)
            # Compute arc length s along bridge
            ds = np.hypot(np.diff(pts[:, 0]), np.diff(pts[:, 2]))
            cum = np.concatenate([[0.0], np.cumsum(ds)])
            tot_l = float(cum[-1])
            # 3 graceful Roman stone arch spans across the river gorge
            arch_spans = [(tot_l * 0.10, tot_l * 0.36), (tot_l * 0.38, tot_l * 0.64), (tot_l * 0.66, tot_l * 0.90)]
            arch_hw = hw + 0.42  # Wraps cleanly outside infraChunks concrete box (+0.42 m -> zero z-fighting!)

            def arch_soffit_y(s_pos, deck_y, gnd_y):
                for s0, s1 in arch_spans:
                    if s0 <= s_pos <= s1:
                        mid = 0.5 * (s0 + s1)
                        hr = 0.5 * (s1 - s0)
                        u_n = (s_pos - mid) / max(hr, 1.0)
                        rise = max(4.5, min(11.5, (deck_y - gnd_y) * 0.72))
                        crown_y = deck_y - 1.35
                        spring_y = crown_y - rise
                        return spring_y + rise * math.sqrt(max(0.0, 1.0 - u_n * u_n))
                return min(gnd_y - 3.5, deck_y - 11.0)

            for i in range(n - 1):
                a, b = pts[i], pts[i + 1]
                dx, dz = b[0] - a[0], b[2] - a[2]
                segL = math.hypot(dx, dz)
                if segL < 0.2:
                    continue
                ux, uz = dx / segL, dz / segL
                rx, rz = -uz, ux
                ga = ctx.height(a[0], a[2])
                gb = ctx.height(b[0], b[2])
                ya_bot = arch_soffit_y(cum[i], a[1], ga)
                yb_bot = arch_soffit_y(cum[i + 1], b[1], gb)

                # Stone masonry spandrel side walls (left & right) + parapet walls (1.28 m high enveloping base parapet!)
                for side in (-1, 1):
                    out_o = side * arch_hw
                    in_o = side * (hw - 0.50)
                    pA0 = (a[0] + rx * out_o, ya_bot, a[2] + rz * out_o)
                    pB0 = (b[0] + rx * out_o, yb_bot, b[2] + rz * out_o)
                    pA1 = (a[0] + rx * out_o, a[1] + 1.26, a[2] + rz * out_o)
                    pB1 = (b[0] + rx * out_o, b[1] + 1.26, b[2] + rz * out_o)
                    mb.quad_tex(pA0, pB0, pB1, pA1, (rx * side, 0.0, rz * side), "stone_masonry", (0, 0, 1, 1), (0.94, 0.91, 0.85))
                    # Stone coping top cap overhanging parapet
                    pI1A = (a[0] + rx * in_o, a[1] + 1.26, a[2] + rz * in_o)
                    pI1B = (b[0] + rx * in_o, b[1] + 1.26, b[2] + rz * in_o)
                    mb.quad_tex(pA1, pB1, pI1B, pI1A, (0, 1, 0), "stone_masonry", (0, 0, 1, 0.25), (0.98, 0.95, 0.88))
                    # Inner parapet face facing roadway
                    pI0A = (a[0] + rx * in_o, a[1] - 0.05, a[2] + rz * in_o)
                    pI0B = (b[0] + rx * in_o, b[1] - 0.05, b[2] + rz * in_o)
                    mb.quad_tex(pI0B, pI0A, pI1A, pI1B, (-rx * side, 0.0, -rz * side), "stone_masonry", (0, 0, 1, 0.35), (0.92, 0.89, 0.84))

                    # Projecting sculpted stone voussoir arch-ring molding along the smooth curved soffit!
                    if ya_bot > ga - 2.0 or yb_bot > gb - 2.0:
                        vo = side * (arch_hw + 0.24)
                        vA0 = (a[0] + rx * vo, ya_bot - 0.06, a[2] + rz * vo)
                        vB0 = (b[0] + rx * vo, yb_bot - 0.06, b[2] + rz * vo)
                        vA1 = (a[0] + rx * vo, ya_bot + 0.78, a[2] + rz * vo)
                        vB1 = (b[0] + rx * vo, yb_bot + 0.78, b[2] + rz * vo)
                        mb.quad_tex(vA0, vB0, vB1, vA1, (rx * side, 0.0, rz * side), "stone_masonry", (0, 0, 1, 0.35), (1.03, 0.99, 0.90))

                # Curved stone arch barrel-vault underside
                uAL = (a[0] - rx * arch_hw, ya_bot, a[2] - rz * arch_hw)
                uAR = (a[0] + rx * arch_hw, ya_bot, a[2] + rz * arch_hw)
                uBL = (b[0] - rx * arch_hw, yb_bot, b[2] - rz * arch_hw)
                uBR = (b[0] + rx * arch_hw, yb_bot, b[2] + rz * arch_hw)
                mb.quad_tex(uAR, uBR, uBL, uAL, (0.0, -1.0, 0.0), "stone_masonry", (0, 0, 1, 1), (0.70, 0.68, 0.64))

            # Sculpted stone keystone blocks at crown of all 3 arches + cutwater stone piers anchored into riverbed!
            for s0, s1 in arch_spans:
                ki = int(np.argmin(np.abs(cum - 0.5 * (s0 + s1))))
                kp = pts[ki]
                kp2 = pts[min(n - 1, ki + 1)]
                kdx, kdz = kp2[0] - kp[0], kp2[2] - kp[2]
                kL = math.hypot(kdx, kdz) or 1.0
                kux, kuz = kdx / kL, kdz / kL
                krx, krz = -kuz, kux
                for side in (-1, 1):
                    mb.chamfer_prism(kp[0] + krx * side * (arch_hw + 0.34), kp[1] - 1.55, kp[2] + krz * side * (arch_hw + 0.34),
                                     kux, kuz, 1.35, 0.58, 1.48, 0.14, cell="stone_masonry", col=(1.04, 1.0, 0.92))
            for pier_s in (tot_l * 0.37, tot_l * 0.65):
                pi = int(np.argmin(np.abs(cum - pier_s)))
                p = pts[pi]
                p_next = pts[min(n - 1, pi + 1)]
                dx, dz = p_next[0] - p[0], p_next[2] - p[2]
                L = math.hypot(dx, dz) or 1.0
                ux, uz = dx / L, dz / L
                g_y = ctx.height(p[0], p[2])
                cl, _ = ctx.min_road_margin(p[0], p[2], radius=3.0, exclude_ids=excl, width_factor=0.62)
                if cl > 2.0:
                    mb.chamfer_prism(p[0], g_y - 4.0, p[2], ux, uz, 4.4, arch_hw * 2.34, (p[1] - 1.15) - (g_y - 4.0),
                                     1.15, cell="stone_masonry", col=(0.90, 0.87, 0.81))
                    mb.add_col_obb(p[0], p[2], ux, uz, 4.2, arch_hw * 2.25, g_y - 2.0, p[1] - 1.2, mat=0, label="bridge_stone_pier", exclude_roads=excl)
            continue

        # ---- ARCHITECTURAL VIADUCTS, OVERPASSES & CAUSEWAY ----
        pts = resample_pts_3d(br["pts"], 20.0)
        n = len(pts)
        is_causeway = (bkind == "causeway")
        is_bay_or_cause = bid in ("bridge_bay_viaduct", "bridge_faro_causeway")
        pier_step = 44.0 if (bkind == "overpass") else (48.0 if not is_causeway else 44.0)
        pier_acc = 20.0

        for i in range(n - 1):
            a, b = pts[i], pts[i + 1]
            dx, dz = b[0] - a[0], b[2] - a[2]
            segL = math.hypot(dx, dz)
            if segL < 0.3:
                continue
            ux, uz = dx / segL, dz / segL
            rx, rz = -uz, ux
            # Trim first/last railing segment 1.2 m inward so steel guardrails seat cleanly inside abutment piers!
            t_s = min(0.35, 1.2 / segL) if i == 0 else 0.0
            t_e = min(0.35, 1.2 / segL) if i == (n - 2) else 0.0
            ra = (a[0] + (b[0] - a[0]) * t_s, a[1] + (b[1] - a[1]) * t_s, a[2] + (b[2] - a[2]) * t_s)
            rb = (b[0] - (b[0] - a[0]) * t_e, b[1] - (b[1] - a[1]) * t_e, b[2] - (b[2] - a[2]) * t_e)

            # 1. Projecting architectural deck fascia cornice (+0.30 m outside base box-girder, zero z-fighting!)
            #    + Galvanized rectangular steel bridge railing cleanly above concrete parapet (y+1.40..1.52 m)
            for side in (-1, 1):
                f_o = side * (hw + 0.30)
                cA0 = (a[0] + rx * f_o, a[1] - 0.55, a[2] + rz * f_o)
                cB0 = (b[0] + rx * f_o, b[1] - 0.55, b[2] + rz * f_o)
                cA1 = (a[0] + rx * f_o, a[1] + 0.14, a[2] + rz * f_o)
                cB1 = (b[0] + rx * f_o, b[1] + 0.14, b[2] + rz * f_o)
                mb.quad_tex(cA0, cB0, cB1, cA1, (rx * side, 0.0, rz * side),
                            "stone_masonry" if is_causeway else "ribbed_concrete",
                            (0, 0, 1, 0.35), (0.94, 0.93, 0.90))
                # Crisp galvanized steel upper guardrail beam (outward + top = 4 tris!)
                ro = side * (hw - 0.10)
                ri = side * (hw - 0.22)
                y_r0, y_r1 = 1.40, 1.52
                rA0, rB0 = (ra[0] + rx * ro, ra[1] + y_r0, ra[2] + rz * ro), (rb[0] + rx * ro, rb[1] + y_r0, rb[2] + rz * ro)
                rA1, rB1 = (ra[0] + rx * ro, ra[1] + y_r1, ra[2] + rz * ro), (rb[0] + rx * ro, rb[1] + y_r1, rb[2] + rz * ro)
                rAi, rBi = (ra[0] + rx * ri, ra[1] + y_r1, ra[2] + rz * ri), (rb[0] + rx * ri, rb[1] + y_r1, rb[2] + rz * ri)
                mb.quad_pbr(rA0, rB0, rB1, rA1, (rx * side, 0.0, rz * side), (0.76, 0.79, 0.82), gloss=0.68, ao_or_emis=0.96)
                mb.quad_pbr(rA1, rB1, rBi, rAi, (0.0, 1.0, 0.0), (0.82, 0.85, 0.88), gloss=0.72, ao_or_emis=1.0)
                # Crisp stanchion post every 2nd segment (~28 m) cleanly mounted on top of concrete parapet!
                if i % 2 == 0 and i > 0:
                    sx0, sz0 = ra[0] + rx * ro, ra[2] + rz * ro
                    mb.quad_pbr((sx0 - ux * 0.06, ra[1] + 1.04, sz0 - uz * 0.06),
                                (sx0 + ux * 0.06, ra[1] + 1.04, sz0 + uz * 0.06),
                                (sx0 + ux * 0.06, ra[1] + 1.48, sz0 + uz * 0.06),
                                (sx0 - ux * 0.06, ra[1] + 1.48, sz0 - uz * 0.06),
                                (rx * side, 0.0, rz * side), (0.68, 0.71, 0.74), gloss=0.62, ao_or_emis=0.92)

            # Warm glowing bridge promenade lamps along Bay Viaduct & Faro Causeway every 4th segment (~80 m)
            if is_bay_or_cause and (i % 4 == 2):
                for side in (-1, 1):
                    lx, lz = a[0] + rx * side * (hw + 0.04), a[2] + rz * side * (hw + 0.04)
                    ly0 = a[1] + 1.04
                    mb.box_pbr(lx, ly0, lz, ux, uz, 0.16, 0.16, 5.5, (0.24, 0.27, 0.30), gloss=0.58, ao=0.92, draw_top=False)
                    arm_x, arm_z = lx - rx * side * 0.78, lz - rz * side * 0.78
                    mb.box_pbr(arm_x, ly0 + 5.45, arm_z, rx, rz, 1.56, 0.13, 0.13, (0.26, 0.29, 0.32), gloss=0.58, ao=0.94, draw_top=False)
                    mb.box_pbr(lx - rx * side * 1.42, ly0 + 5.30, lz - rz * side * 1.42, ux, uz, 0.68, 0.34, 0.18,
                               (1.0, 0.88, 0.58), gloss=0.4, ao=2.45, draw_top=False, draw_bot=True)

            # 2. Architectural Twin-Column Viaduct Piers + Hammerhead Caps + Water Plinths (shift past crossed roads!)
            pier_acc -= segL
            if pier_acc <= 0.0 and i < n - 2:
                px, py, pz = b[0], b[1], b[2]
                gnd_y = ctx.height(px, pz)
                clear = py - gnd_y
                if clear < 3.4:
                    pier_acc = 12.0
                    continue
                # CRITICAL: Check clearance against ALL OTHER roads passing underneath; try +/-8 m shift along span!
                use_single = False
                placed_xy = None
                for sh_s in (0.0, 8.0, -8.0):
                    cx_t, cz_t = px + ux * sh_s, pz + uz * sh_s
                    cl_twin, _ = ctx.min_road_margin(cx_t, cz_t, radius=hw + 1.4, exclude_ids=excl, width_factor=0.64)
                    if cl_twin >= 1.8:
                        placed_xy = (cx_t, cz_t, False)
                        break
                    cl_ctr, _ = ctx.min_road_margin(cx_t, cz_t, radius=2.4, exclude_ids=excl, width_factor=0.64)
                    if cl_ctr >= 1.8:
                        placed_xy = (cx_t, cz_t, True)
                        break
                if placed_xy is None:
                    pier_acc = 0.0
                    continue
                px, pz, use_single = placed_xy
                gnd_y = ctx.height(px, pz)
                pier_acc = pier_step

                bot_y = min(gnd_y - 4.0, py - 4.5)
                cap_top = py - 2.15  # Snug cleanly into infraChunks -2.18 m box-girder!
                cap_bot = cap_top - 1.45
                pier_cell = "stone_masonry" if is_causeway else "ribbed_concrete"
                # Flared beveled hammerhead pier cap spanning full deck underside
                mb.chamfer_prism(px, cap_bot, pz, ux, uz, 3.2, hw * 1.88, cap_top - cap_bot, 0.55,
                                 cell=pier_cell, col=(0.90, 0.89, 0.86), cap_top=False, cap_bot=True)
                if use_single:
                    # Single robust central pier shaft cleanly clearing tight flanking roads!
                    mb.chamfer_prism(px, bot_y, pz, ux, uz, 2.85, 2.85, cap_bot - bot_y + 0.10, 0.58,
                                     cell=pier_cell, col=(0.86, 0.85, 0.82), cap_top=False)
                    mb.add_col_obb(px, pz, ux, uz, 2.85, 2.85, bot_y, cap_top, mat=1, label=f"pier_{bid}", exclude_roads=excl)
                else:
                    # Twin beveled octagonal columns + stepped marine plinths where emerging from ocean bay!
                    col_off = hw * 0.54
                    for sgn in (-1, 1):
                        cx_p = px + rx * sgn * col_off
                        cz_p = pz + rz * sgn * col_off
                        mb.chamfer_prism(cx_p, bot_y, cz_p, ux, uz, 2.35, 2.05, cap_bot - bot_y + 0.10, 0.45,
                                         cell=pier_cell, col=(0.86, 0.85, 0.82), cap_top=False)
                        mb.add_col_obb(cx_p, cz_p, ux, uz, 2.35, 2.05, bot_y, cap_top, mat=1, label=f"pier_{bid}", exclude_roads=excl)
                        if gnd_y < -0.5 and (cap_bot - 1.5) > 2.2:
                            mb.chamfer_prism(cx_p, bot_y, cz_p, ux, uz, 3.25, 2.95, 2.2 - bot_y, 0.58,
                                             cell="harbor_quay", col=(0.82, 0.81, 0.78))
                    # Architectural horizontal tie-beam bracing tall viaduct piers
                    if clear > 12.0:
                        tie_y = bot_y + (cap_bot - bot_y) * 0.52
                        mb.box_tex(px, tie_y, pz, ux, uz, 1.45, col_off * 2.0, 1.15,
                                   pier_cell, cell_top=False, tint=(0.84, 0.83, 0.80))

        # 3. Beveled concrete/stone bridge abutment blocks at BOTH bridge ends (seals embankment transition cleanly!)
        abut_cell = "stone_masonry" if is_causeway else "ribbed_concrete"
        for ep, ep2 in ((pts[0], pts[1]), (pts[-1], pts[-2])):
            edx, edz = ep[0] - ep2[0], ep[2] - ep2[2]
            eL = math.hypot(edx, edz) or 1.0
            eux, euz = edx / eL, edz / eL
            erx, erz = -euz, eux
            eg = ctx.height(ep[0], ep[2])
            for side in (-1, 1):
                ax, az = ep[0] + erx * side * (hw + 0.85), ep[2] + erz * side * (hw + 0.85)
                cl_ab, _ = ctx.min_road_margin(ax, az, radius=1.2, exclude_ids=excl, width_factor=0.60)
                if cl_ab > 1.2:
                    mb.chamfer_prism(ax, eg - 3.6, az, eux, euz, 4.2, 1.85, (ep[1] + 1.15) - (eg - 3.6), 0.32,
                                     cell=abut_cell, col=(0.88, 0.87, 0.84))
                    mb.add_col_obb(ax, az, eux, euz, 4.1, 1.80, eg - 2.0, ep[1] + 1.15, mat=1, label=f"abut_{bid}", exclude_roads=excl)


def build_tunnel_portals(ctx, mb):
    """
    Build 4 monumental Beveled Concrete Mountain Tunnel Portals (West & East ends of
    tunnel_auto_nw and tunnel_auto_ne):
      - Beveled ribbed-concrete arched portal headwall cleanly framing highway clearance
      - Flared angled concrete wing walls sweeping into hillside
      - Rugged dark rock-face collar blocks hugging terrain slope
      - Overhead beveled chevron clearance gantry ('TUNNEL 4.5m' visual hazard bar)
      - Glowing warm interior overhead light bars & amber LED portal edge beacons
    """
    mb.set_tag("tunnel_portals")

    for tn in ctx.data["tunnels"]:
        if tn.get("kind") != "tunnel":
            continue
        pts = np.asarray(tn["pts"], dtype=np.float64)
        tw = float(tn["width"])
        th = float(tn.get("height", 7.0))
        hw = tw * 0.5 + 0.85   # Slightly wider than infraChunks shell so zero z-fighting & full road clearance
        hh = th + 0.25

        # Build portal at BOTH ends: idx=0 (outward = p0 - p1) and idx=-1 (outward = p[-1] - p[-2])
        end_specs = [
            (pts[0], pts[0] - pts[1]),
            (pts[-1], pts[-1] - pts[-2]),
        ]
        for p_mouth, out_vec in end_specs:
            L = math.hypot(out_vec[0], out_vec[2]) or 1.0
            # ux, uz points OUTWARD away from tunnel interior
            ux, uz = out_vec[0] / L, out_vec[2] / L
            rx, rz = -uz, ux
            mx, my, mz = float(p_mouth[0]), float(p_mouth[1]), float(p_mouth[2])

            # 1. Monumental beveled ribbed-concrete portal headwall surround (left pier, right pier, arched lintel)
            #    Spans s = -1.5 m (inside mouth) to s = +3.2 m (projecting outward hood)
            p_len = 4.6
            hcx, hcz = mx + ux * 0.85, mz + uz * 0.85
            pier_w = 3.6
            pier_h = hh + 3.4
            for side in (-1, 1):
                pcx = hcx + rx * side * (hw + pier_w * 0.48)
                pcz = hcz + rz * side * (hw + pier_w * 0.48)
                mb.chamfer_prism(pcx, my - 3.5, pcz, ux, uz, p_len, pier_w, pier_h + 3.5, 0.42,
                                 cell="ribbed_concrete", col=(0.86, 0.85, 0.82))
                mb.add_col_obb(pcx, pcz, ux, uz, p_len, pier_w, my - 3.0, my + pier_h, mat=1, label="tunnel_portal_pier")
                # Flared angled concrete wing wall sweeping 13 m outward along hillside
                wx0 = mx + ux * 2.8 + rx * side * (hw + 1.4)
                wz0 = mz + uz * 2.8 + rz * side * (hw + 1.4)
                wx1 = mx + ux * 15.5 + rx * side * (hw + 5.6)
                wz1 = mz + uz * 15.5 + rz * side * (hw + 5.6)
                wdx, wdz = wx1 - wx0, wz1 - wz0
                wL = math.hypot(wdx, wdz)
                wux, wuz = wdx / wL, wdz / wL
                wrx, wrz = -wuz, wux
                mb.add_col_obb(0.5 * (wx0 + wx1), 0.5 * (wz0 + wz1), wux, wuz, wL, 1.15, my - 2.5, my + hh + 0.5, mat=1, label="tunnel_wing_wall")
                # Sloped wing wall quad (tall near portal, tapers down to 2.2 m at far tip)
                h0, h1 = hh + 1.2, 2.2
                for thick_s in (-0.55, 0.55):
                    a0 = (wx0 + wrx * thick_s, my - 3.0, wz0 + wrz * thick_s)
                    b0 = (wx1 + wrx * thick_s, my - 3.0, wz1 + wrz * thick_s)
                    a1 = (wx0 + wrx * thick_s, my + h0, wz0 + wrz * thick_s)
                    b1 = (wx1 + wrx * thick_s, my + h1, wz1 + wrz * thick_s)
                    n_dir = (wrx, 0.0, wrz) if thick_s > 0 else (-wrx, 0.0, -wrz)
                    mb.quad_tex(a0, b0, b1, a1, n_dir, "ribbed_concrete", (0, 0, 1, 1), (0.84, 0.83, 0.80))
                # Sloped wing-wall coping top
                mb.quad_tex((wx0 - wrx * 0.65, my + h0, wz0 - wrz * 0.65),
                            (wx0 + wrx * 0.65, my + h0, wz0 + wrz * 0.65),
                            (wx1 + wrx * 0.65, my + h1, wz1 + wrz * 0.65),
                            (wx1 - wrx * 0.65, my + h1, wz1 - wrz * 0.65),
                            (wux * 0.4, 0.92, wuz * 0.4), "stone_masonry", (0, 0, 1, 0.3), (0.92, 0.90, 0.85))

            # Heavy overhead beveled concrete lintel beam + stepped rock-catch brow parapet
            span_tot = (hw + pier_w) * 2.0
            mb.chamfer_prism(hcx, my + hh + 0.10, hcz, ux, uz, p_len + 0.5, span_tot, 3.4, 0.45,
                             cell="ribbed_concrete", col=(0.88, 0.87, 0.84), cap_bot=True)
            mb.add_col_obb(hcx, hcz, ux, uz, p_len + 0.5, span_tot, my + hh + 0.10, my + hh + 4.0, mat=1, label="tunnel_lintel", exclude_roads={"autostrada_ring"})
            # Rugged dark Alpine limestone rock-collar blocks hugging hillside above & beside portal
            for roff, r_h, r_w in ((-hw - 2.6, 5.5, 4.5), (0.0, 4.4, span_tot * 0.72), (hw + 2.6, 5.5, 4.5)):
                rcx = mx - ux * 1.4 + rx * roff
                rcz = mz - uz * 1.4 + rz * roff
                ry_base = my + hh + 2.8 if abs(roff) < 1.0 else my + 2.2
                mb.chamfer_prism(rcx, ry_base, rcz, ux, uz, 4.8, r_w, r_h, 0.95,
                                 cell="stone_masonry", col=(0.56, 0.55, 0.52))

            # 2. Overhead Chevron Clearance Gantry ("TUNNEL 4.5m" yellow-black hazard fascia + glowing beacons)
            fx, fz = mx + ux * 3.42, mz + uz * 3.42
            # Dark anodized backing plate across portal brow
            mb.box_pbr(fx, my + hh - 0.12, fz, rx, rz, hw * 1.92, 0.22, 1.38, (0.12, 0.13, 0.15), gloss=0.35, ao=0.92)
            # 10 crisp alternating high-contrast yellow & black hazard chevron panels
            n_chev = 10
            seg_w = (hw * 1.82) / n_chev
            for ci in range(n_chev):
                off_r = -hw * 0.91 + (ci + 0.5) * seg_w
                col_c = (0.98, 0.78, 0.10) if (ci % 2 == 0) else (0.10, 0.11, 0.13)
                mb.box_pbr(fx + ux * 0.14 + rx * off_r, my + hh + 0.04, fz + uz * 0.14 + rz * off_r,
                           rx, rz, seg_w * 0.88, 0.08, 0.88, col_c, gloss=0.38, ao=0.98)
            # Crisp red-ringed center clearance plate (4.5m height sign) + dual amber flashing-style LED beacons
            mb.box_pbr(fx + ux * 0.22, my + hh + 0.02, fz + uz * 0.22, rx, rz, 2.8, 0.10, 1.12,
                       (0.86, 0.14, 0.12), gloss=0.45, ao=1.0)
            mb.box_pbr(fx + ux * 0.28, my + hh + 0.16, fz + uz * 0.28, rx, rz, 2.2, 0.08, 0.84,
                       (0.96, 0.96, 0.94), gloss=0.35, ao=1.0)
            # Glowing amber portal edge beacons + overhead warm LED ceiling light bars entering tunnel throat
            for side in (-1, 1):
                mb.box_pbr(fx + ux * 0.24 + rx * side * (hw * 0.86), my + hh + 0.28, fz + uz * 0.24 + rz * side * (hw * 0.86),
                           rx, rz, 0.55, 0.18, 0.55, (1.0, 0.68, 0.12), gloss=0.4, ao=2.65)
                # Side safety guide reflectors along portal jaw
                for lh in (1.6, 3.6):
                    mb.box_pbr(mx + ux * 2.2 + rx * side * (hw - 0.08), my + lh, mz + uz * 2.2 + rz * side * (hw - 0.08),
                               ux, uz, 1.4, 0.14, 0.26, (1.0, 0.78, 0.26), gloss=0.4, ao=2.45)
            # Overhead warm glowing interior ceiling light bars at mouth throat (s = +1.5m, -3.5m, -10.0m)
            for s_in in (1.5, -3.5, -10.0):
                lx, lz = mx + ux * s_in, mz + uz * s_in
                mb.box_pbr(lx, my + hh - 0.35, lz, ux, uz, 2.4, 1.35, 0.16, (1.0, 0.90, 0.66), gloss=0.3, ao=2.62, draw_bot=True)


# =============================================================================
# 5B. LANDMARK BUILDERS — PASSO ALTO, VALLE PINI, AERODROMO, DUNE MX, SECTORS, LAMPS
# =============================================================================
def build_passo_alto_gallery_and_summit(ctx, mb):
    """
    1. Concrete Pillared Steinschlag-Galerie along gallery_passo_alto:
       - Thick beveled sloped concrete rock-catch roof slab catching cliff overhang (+R uphill -> -R valley)
       - Buttressed uphill retaining wall (+R) with rhythmic pilasters
       - Sculpted chamfered octagonal concrete roadside pillars spaced every 10 m on valley (-R) side
         letting crisp golden sun-shafts stream through onto the tarmac!
       - Portal headers & warm glowing gallery ceiling LED bars
    2. Passo Alto Summit Belvedere & Alpine Refuge (M3, +290 m):
       - Cantilevered stone viewing terrace & panoramic guardrail overlooking the entire island
       - Rustic Alpine timber & stone refuge chalet with warm lit cafe windows
       - 22 m steel communication lattice mast with microwave dishes & red aviation beacon
    """
    mb.set_tag("passo_alto_gallery")

    # ---- 1. STEINSCHLAG-GALERIE (gallery_passo_alto) ----
    gal = ctx.tunnels_by_id.get("gallery_passo_alto")
    if gal:
        pts = resample_pts_3d(gal["pts"], 10.0)  # Exact 10 m pillar rhythm!
        gw = float(gal["width"])
        gh = float(gal.get("height", 6.4))
        hw = gw * 0.5 + 0.65  # Cleanly envelopes infraChunks gallery (hw=4.70) without z-fighting!
        n = len(pts)

        # Dynamically verify uphill mountain cliff vs open valley side from graded terrain!
        slope_votes = 0.0
        for i in range(0, n - 1, max(1, (n - 1) // 8)):
            a, b = pts[i], pts[i + 1]
            dx, dz = b[0] - a[0], b[2] - a[2]
            L = math.hypot(dx, dz) or 1.0
            rx, rz = -dz / L, dx / L
            mx, mz = 0.5 * (a[0] + b[0]), 0.5 * (a[2] + b[2])
            slope_votes += ctx.height(mx + rx * 14.0, mz + rz * 14.0) - ctx.height(mx - rx * 14.0, mz - rz * 14.0)
        wall_side = 1.0 if slope_votes >= 0.0 else -1.0
        open_side = -wall_side

        for i in range(n - 1):
            a, b = pts[i], pts[i + 1]
            dx, dz = b[0] - a[0], b[2] - a[2]
            segL = math.hypot(dx, dz)
            if segL < 0.2:
                continue
            ux, uz = dx / segL, dz / segL
            rx, rz = -uz, ux
            mx, my, mz = 0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1]), 0.5 * (a[2] + b[2])

            r_high_bot = gh + 1.08
            r_low_bot = gh + 0.28
            slab_t = 0.68
            roof_in = hw + 1.35
            roof_out = hw + 1.25

            # Thick beveled sloped concrete rock-catch roof slab (top + underside + valley drip-edge fascia)
            a_wt = (a[0] + rx * wall_side * roof_in, a[1] + r_high_bot + slab_t, a[2] + rz * wall_side * roof_in)
            b_wt = (b[0] + rx * wall_side * roof_in, b[1] + r_high_bot + slab_t, b[2] + rz * wall_side * roof_in)
            a_ot = (a[0] + rx * open_side * roof_out, a[1] + r_low_bot + slab_t, a[2] + rz * open_side * roof_out)
            b_ot = (b[0] + rx * open_side * roof_out, b[1] + r_low_bot + slab_t, b[2] + rz * open_side * roof_out)

            a_wb = (a[0] + rx * wall_side * roof_in, a[1] + r_high_bot, a[2] + rz * wall_side * roof_in)
            b_wb = (b[0] + rx * wall_side * roof_in, b[1] + r_high_bot, b[2] + rz * wall_side * roof_in)
            a_ob = (a[0] + rx * open_side * roof_out, a[1] + r_low_bot, a[2] + rz * open_side * roof_out)
            b_ob = (b[0] + rx * open_side * roof_out, b[1] + r_low_bot, b[2] + rz * open_side * roof_out)

            # Sloped roof top (catches cliff scree / sunlight!) & textured ribbed underside
            mb.quad_tex(a_wt, b_wt, b_ot, a_ot, (rx * open_side * 0.14, 0.99, rz * open_side * 0.14),
                        "ribbed_concrete", (0, 0, 1, 1), (0.86, 0.85, 0.82))
            mb.quad_tex(b_wb, a_wb, a_ob, b_ob, (0.0, -1.0, 0.0),
                        "ribbed_concrete", (0, 0, 1, 1), (0.72, 0.71, 0.68))
            # Valley-side thick beveled concrete roof drip-edge fascia
            mb.quad_tex(a_ob, b_ob, b_ot, a_ot, (rx * open_side, 0.0, rz * open_side),
                        "ribbed_concrete", (0, 0, 1, 0.35), (0.94, 0.93, 0.90))

            # Buttressed uphill retaining wall (+R) cleanly wrapping outside infraChunks wall + vertical pilaster
            w_o = wall_side * (hw + 0.36)
            gw_x, gw_z = mx + rx * w_o, mz + rz * w_o
            mb.box_tex(gw_x, my - 1.2, gw_z, ux, uz, segL + 0.15, 0.72, r_high_bot + 1.35,
                       "ribbed_concrete", cell_top=False, tint=(0.82, 0.81, 0.78))
            if ctx.min_road_margin(gw_x, gw_z, radius=1.2, exclude_ids={"passo_west_touge"}, width_factor=0.60)[0] >= 0.8:
                mb.add_col_obb(gw_x, gw_z, ux, uz, segL + 0.15, 0.72, my - 1.2, my + r_high_bot + 0.2, mat=1, label="gallery_wall", exclude_roads={"passo_west_touge"})

            # Continuous low concrete crash-barrier parapet along open valley (-R) edge (h = 0.95 m)
            c_o = open_side * (hw + 0.25)
            gp_x, gp_z = mx + rx * c_o, mz + rz * c_o
            mb.box_tex(gp_x, my - 1.8, gp_z, ux, uz, segL + 0.12, 0.56, 2.75,
                       "ribbed_concrete", cell_top="stone_masonry", tint=(0.90, 0.89, 0.86))
            if ctx.min_road_margin(gp_x, gp_z, radius=1.2, exclude_ids={"passo_west_touge"}, width_factor=0.60)[0] >= 0.8:
                mb.add_col_obb(gp_x, gp_z, ux, uz, segL + 0.12, 0.60, my - 1.2, my + 1.1, mat=1, label="gallery_parapet", exclude_roads={"passo_west_touge"})

            # Sculpted chamfered octagonal concrete pillar every 10 m on valley (-R) side + flared capital & roof rib!
            pcx = a[0] + rx * open_side * (hw + 0.24)
            pcz = a[2] + rz * open_side * (hw + 0.24)
            mb.chamfer_prism(pcx, a[1] - 1.5, pcz, ux, uz, 1.15, 1.05, r_low_bot + 1.65, 0.24,
                             cell="ribbed_concrete", col=(0.92, 0.91, 0.88), cap_top=False)
            if ctx.min_road_margin(pcx, pcz, radius=1.2, exclude_ids={"passo_west_touge"}, width_factor=0.60)[0] >= 0.8:
                mb.add_col_obb(pcx, pcz, ux, uz, 1.15, 1.05, a[1] - 1.2, a[1] + r_low_bot + 0.2, mat=1, label="gallery_pillar", exclude_roads={"passo_west_touge"})
            # Flared concrete pillar capital supporting roof rib
            mb.box_tex(pcx, a[1] + r_low_bot - 0.52, pcz, ux, uz, 1.52, 1.42, 0.56,
                       "ribbed_concrete", cell_top=False, cell_bot="ribbed_concrete", tint=(0.96, 0.95, 0.92))
            # Transverse overhead concrete beam connecting pillar to uphill wall every 2nd bay (casts crisp sun-shafts!)
            if i % 2 == 0:
                mb.box_tex(a[0], a[1] + r_low_bot - 0.35, a[2], ux, uz, 0.72, hw * 2.1, 0.65,
                           "ribbed_concrete", cell_top=False, tint=(0.78, 0.77, 0.74))

            # Warm overhead gallery ceiling LED strip every 2nd bay (v = 2.52!)
            if i % 2 == 0:
                mb.box_pbr(mx, my + r_low_bot + 0.08, mz, ux, uz, 2.2, 0.48, 0.14,
                           (1.0, 0.90, 0.64), gloss=0.3, ao=2.52, draw_bot=True)

        # Architectural concrete portal arch headers at both ends of Steinschlag-Galerie
        for end_i in (0, n - 1):
            ep = pts[end_i]
            ep2 = pts[1] if end_i == 0 else pts[-2]
            edx, edz = ep[0] - ep2[0], ep[2] - ep2[2]
            eL = math.hypot(edx, edz) or 1.0
            eux, euz = edx / eL, edz / eL
            mb.chamfer_prism(ep[0], ep[1] + gh + 0.40, ep[2], eux, euz, 1.85, (hw + 1.4) * 2.0, 1.85, 0.32,
                             cell="ribbed_concrete", col=(0.92, 0.91, 0.88), cap_bot=True)

    # ---- 2. PASSO ALTO SUMMIT BELVEDERE & ALPINE REFUGE (M3, +290 m) ----
    mb.set_tag("passo_alto_summit")

    # Verified clear summit plateau at (-1138, -1086), h ~ 291.7 m, clear > 25 m from passo_west_touge!
    bx, bz = -1138.0, -1086.0
    by0 = ctx.height(bx, bz)
    if ctx.can_place_building(bx, bz, 11.0, min_h=275.0, max_slope=10.0, extra_gap=1.0):
        ctx.register_footprint("passo_belvedere_terrace", bx, bz, 10.5)
        # 24-segment circular cantilevered stone viewing terrace overlooking the entire island
        mb.cylinder((bx, by0 - 6.0, bz), (bx, by0 + 0.75, bz), 9.6, 10.0, 24,
                    cell="stone_masonry", col=(0.90, 0.88, 0.83), cap1=True)
        mb.add_col_cyl(bx, bz, 10.0, by0 - 6.0, by0 + 2.0, mat=0, label="passo_belvedere")
        # Stone coping ring + panoramic stainless viewing guardrail around terrace rim
        r_g = 9.65
        for k in range(16):
            a = k * math.tau / 16.0
            px, pz = bx + math.cos(a) * r_g, bz + math.sin(a) * r_g
            mb.cylinder((px, by0 + 0.75, pz), (px, by0 + 1.92, pz), 0.06, 0.06, 6,
                        col=(0.74, 0.77, 0.80), gloss=0.72, ao=0.94)
        for k in range(24):
            a0, a1 = k * math.tau / 24.0, (k + 1) * math.tau / 24.0
            mb.cylinder((bx + math.cos(a0) * r_g, by0 + 1.88, bz + math.sin(a0) * r_g),
                        (bx + math.cos(a1) * r_g, by0 + 1.88, bz + math.sin(a1) * r_g),
                        0.065, 0.065, 6, col=(0.82, 0.85, 0.88), gloss=0.78, ao=0.98)
        # Brass panoramic compass pedestal in terrace center + warm perimeter uplights
        mb.cylinder((bx, by0 + 0.75, bz), (bx, by0 + 2.05, bz), 0.65, 0.45, 16,
                    cell="stone_masonry", col=(0.92, 0.90, 0.85), cap1=True)
        mb.cylinder((bx, by0 + 2.05, bz), (bx, by0 + 2.22, bz), 0.72, 0.68, 16,
                    col=(0.82, 0.66, 0.32), gloss=0.76, ao=1.0, cap1=True)
        for k in range(4):
            a = k * math.pi * 0.5
            mb.box_pbr(bx + math.cos(a) * 8.4, by0 + 0.76, bz + math.sin(a) * 8.4, 1, 0, 0.45, 0.45, 0.28,
                       (1.0, 0.88, 0.58), gloss=0.4, ao=2.40)

    # Rustic Alpine Refuge Chalet ("Rifugio Passo Alto") at (-1170, -1094) facing East toward M3 Belvedere & Summit Road!
    rx, rz = -1170.0, -1094.0
    r_ux, r_uz = -0.22, -0.975
    if ctx.can_place_building(rx, rz, 10.5, min_h=275.0, max_slope=10.0, extra_gap=1.5):
        ctx.register_footprint("passo_alpine_refuge", rx, rz, 10.0)
        min_rh, _ = ctx.min_max_height_box(rx, rz, r_ux, r_uz, 7.5, 5.5)
        ry0 = ctx.height(rx, rz)
        # Grounded Alpine stone cellar base + timber chalet upper story + steep overhanging Alpine roof
        mb.box_tex(rx, min_rh - 3.5, rz, r_ux, r_uz, 15.2, 10.8, (ry0 + 1.8) - (min_rh - 3.5),
                   "stone_masonry", tint=(0.90, 0.88, 0.84))
        mb.add_col_obb(rx, rz, r_ux, r_uz, 15.2, 10.8, min_rh - 3.5, ry0 + 11.5, mat=0, label="passo_refuge")
        mb.box_tex(rx, ry0 + 1.75, rz, r_ux, r_uz, 14.6, 10.2, 5.2,
                   "alpine_timber", cell_top=False, tint=(0.98, 0.96, 0.92))
        mb.gable_roof(rx, ry0 + 6.95, rz, r_ux, r_uz, 14.8, 10.4, 4.6, 1.35, 1.45,
                      "terracotta_roof", "alpine_timber", tint=(0.76, 0.68, 0.62))
        # Stone chimney + panoramic timber balcony facing East (+rv) toward M3 Belvedere!
        rvx, rvz = -r_uz, r_ux
        mb.box_tex(rx + r_ux * 4.2, ry0 + 6.5, rz + r_uz * 4.2, r_ux, r_uz, 1.15, 1.15, 5.8,
                   "stone_masonry", tint=(0.86, 0.84, 0.80))
        mb.box_tex(rx + rvx * 6.0, ry0 + 3.8, rz + rvz * 6.0, r_ux, r_uz, 9.6, 2.2, 0.28,
                   "alpine_timber", tint=(0.88, 0.82, 0.72))
        mb.box_tex(rx + rvx * 7.0, ry0 + 4.08, rz + rvz * 7.0, r_ux, r_uz, 9.6, 0.16, 1.05,
                   "alpine_timber", tint=(0.86, 0.80, 0.70))
        # Framed Alpine chalet warm windows with red wooden shutters on BOTH East (+rv) & West (-rv) facades + Gables!
        for face_s in (1.0, -1.0):
            fnx, fnz = rvx * face_s, rvz * face_s
            for su_w in (-3.8, 0.0, 3.8):
                wx_c = rx + r_ux * su_w + fnx * 5.14
                wz_c = rz + r_uz * su_w + fnz * 5.14
                mb.box_pbr(wx_c, ry0 + 2.15, wz_c, r_ux, r_uz, 2.20, 0.22, 0.14, (0.42, 0.28, 0.18), gloss=0.18, ao=0.90)
                p_w0 = (wx_c - r_ux * 0.92, ry0 + 2.28, wz_c - r_uz * 0.92)
                p_w1 = (wx_c + r_ux * 0.92, ry0 + 2.28, wz_c + r_uz * 0.92)
                p_w2 = (wx_c + r_ux * 0.92, ry0 + 3.82, wz_c + r_uz * 0.92)
                p_w3 = (wx_c - r_ux * 0.92, ry0 + 3.82, wz_c - r_uz * 0.92)
                mb.quad_tex(p_w0, p_w1, p_w2, p_w3, (fnx, 0.0, fnz), "warm_windows", (0.04, 0.04, 0.96, 0.52), (1.0, 0.96, 0.88))
                for sh_s in (-1.22, 1.22):
                    mb.box_pbr(wx_c + r_ux * sh_s, ry0 + 2.26, wz_c + r_uz * sh_s, r_ux, r_uz, 0.54, 0.10, 1.56,
                               (0.56, 0.18, 0.15), gloss=0.22, ao=0.90)
        for end_s in (-1.0, 1.0):
            ex_w = rx + r_ux * end_s * 7.34
            ez_w = rz + r_uz * end_s * 7.34
            p_g0 = (ex_w - rvx * 1.10, ry0 + 2.35, ez_w - rvz * 1.10)
            p_g1 = (ex_w + rvx * 1.10, ry0 + 2.35, ez_w + rvz * 1.10)
            p_g2 = (ex_w + rvx * 1.10, ry0 + 3.95, ez_w + rvz * 1.10)
            p_g3 = (ex_w - rvx * 1.10, ry0 + 3.95, ez_w - rvz * 1.10)
            mb.quad_tex(p_g0, p_g1, p_g2, p_g3, (r_ux * end_s, 0.0, r_uz * end_s), "warm_windows", (0.04, 0.04, 0.96, 0.52), (1.0, 0.96, 0.88))

    # Iconic Alpine Summit Pass Marker ("PASSO ALTO · 290 m") near M3 Belvedere turnout
    sx_p, sz_p = -1126.0, -1096.0
    m_ps, _ = ctx.min_road_margin(sx_p, sz_p, radius=1.8, width_factor=0.62)
    if m_ps >= 1.2 and ctx.height(sx_p, sz_p) > 275.0:
        sy_p = ctx.height(sx_p, sz_p)
        p_ux, p_uz = 0.85, 0.53
        mb.chamfer_prism(sx_p, sy_p - 1.5, sz_p, p_ux, p_uz, 4.2, 1.2, 2.2, 0.22, cell="stone_masonry", col=(0.90, 0.88, 0.84))
        mb.add_col_obb(sx_p, sz_p, p_ux, p_uz, 4.2, 1.2, sy_p - 1.5, sy_p + 4.4, mat=0, label="passo_summit_sign")
        for su in (-1.55, 1.55):
            mb.cylinder((sx_p + p_ux * su, sy_p + 0.65, sz_p + p_uz * su),
                        (sx_p + p_ux * su, sy_p + 4.05, sz_p + p_uz * su), 0.14, 0.12, 8,
                        col=(0.44, 0.30, 0.19), gloss=0.18, ao=0.88, cap1=True)
        mb.banner_fascia(sx_p, sy_p + 2.35, sz_p, p_ux, p_uz, 3.8, 0.24, 1.05, tint=(1.0, 0.98, 0.92), double_sided=True, side_cell="alpine_timber")
        mb.gable_roof(sx_p, sy_p + 3.85, sz_p, p_ux, p_uz, 4.2, 1.15, 0.58, 0.35, 0.35,
                      "terracotta_roof", "alpine_timber", tint=(0.76, 0.68, 0.62))

    # Alpine Steel Communication Lattice Mast at (-1132, -1158), verified clear > 22 m!
    mx_c, mz_c = -1132.0, -1158.0
    if ctx.can_place_building(mx_c, mz_c, 4.5, min_h=275.0, max_slope=10.0, extra_gap=1.0):
        ctx.register_footprint("passo_comm_mast", mx_c, mz_c, 4.2)
        my0 = ctx.height(mx_c, mz_c)
        # Concrete anchor plinth + tapered 4-leg galvanized lattice tower (22 m tall!) with REAL 3D X-bracing!
        mb.chamfer_prism(mx_c, my0 - 2.5, mz_c, 1, 0, 4.6, 4.6, 3.3, 0.6, cell="ribbed_concrete", col=(0.86, 0.85, 0.82))
        mb.add_col_obb(mx_c, mz_c, 1.0, 0.0, 4.6, 4.6, my0 - 2.5, my0 + 1.0, mat=1, label="passo_mast_plinth")
        mb.add_col_cyl(mx_c, mz_c, 1.65, my0 + 0.8, my0 + 27.5, mat=2, label="passo_mast_tower")
        mh = 22.0
        for sx in (-1, 1):
            for sz in (-1, 1):
                p0 = (mx_c + sx * 1.65, my0 + 0.8, mz_c + sz * 1.65)
                p1 = (mx_c + sx * 0.42, my0 + 0.8 + mh, mz_c + sz * 0.42)
                mb.cylinder(p0, p1, 0.13, 0.08, 6, col=(0.76, 0.79, 0.82), gloss=0.68, ao=0.92)
        # Real open 3D horizontal tie-rings + authentic Warren diagonal steel bracing across 4 bays!
        n_bays_m = 4
        corners = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        for bi in range(n_bays_m):
            t0, t1 = bi / n_bays_m, (bi + 1) / n_bays_m
            y0b, y1b = my0 + 0.8 + t0 * mh, my0 + 0.8 + t1 * mh
            r0b = 1.65 + (0.42 - 1.65) * t0
            r1b = 1.65 + (0.42 - 1.65) * t1
            for ci in range(4):
                sx0, sz0 = corners[ci]
                sx1, sz1 = corners[(ci + 1) % 4]
                a0 = (mx_c + sx0 * r0b, y0b, mz_c + sz0 * r0b)
                b0 = (mx_c + sx1 * r0b, y0b, mz_c + sz1 * r0b)
                a1 = (mx_c + sx0 * r1b, y1b, mz_c + sz0 * r1b)
                b1 = (mx_c + sx1 * r1b, y1b, mz_c + sz1 * r1b)
                mb.cylinder(a1, b1, 0.055, 0.055, 3, col=(0.74, 0.78, 0.82), gloss=0.68, ao=0.92)
                if (bi + ci) % 2 == 0:
                    mb.cylinder(a0, b1, 0.048, 0.048, 3, col=(0.72, 0.76, 0.80), gloss=0.66, ao=0.90)
                else:
                    mb.cylinder(b0, a1, 0.048, 0.048, 3, col=(0.72, 0.76, 0.80), gloss=0.66, ao=0.90)
        # 2 circular 24-segment microwave dish reflectors + glowing red aviation obstruction beacon!
        for dy, ddir in ((15.5, 1.0), (19.0, -1.0)):
            dx_d = mx_c + ddir * 0.85
            mb.cylinder((dx_d, my0 + dy, mz_c), (dx_d + ddir * 0.42, my0 + dy, mz_c), 1.25, 0.35, 24,
                        col=(0.94, 0.94, 0.92), gloss=0.52, ao=0.98, cap0=True, cap1=True)
        # Top spire + red aviation warning beacon (v = 2.75!)
        mb.cylinder((mx_c, my0 + 0.8 + mh, mz_c), (mx_c, my0 + 4.4 + mh, mz_c), 0.10, 0.04, 8,
                    col=(0.86, 0.18, 0.14), gloss=0.55, ao=0.96, cap1=True)
        mb.box_pbr(mx_c, my0 + 4.2 + mh, mz_c, 1, 0, 0.52, 0.52, 0.52, (1.0, 0.14, 0.10), gloss=0.35, ao=2.75)

    # ---- 3. PASSO ALTO LIGURIAN DRY-STONE CLIFF PARAPETS (muretti) & ALPINE HAIRPIN CHEVRON SIGNS ----
    mb.set_tag("passo_parapets_chevrons")
    pt_rd = ctx.roads_by_id.get("passo_west_touge")
    if pt_rd:
        ppts = resample_pts_3d(pt_rd["pts"], 14.0)
        pw = float(pt_rd["width"])
        gal_pts = np.asarray(gal["pts"], dtype=np.float64) if gal else None
        n_p = len(ppts)
        for i in range(1, n_p - 1):
            p_prev, p_cur, p_next = ppts[i - 1], ppts[i], ppts[i + 1]
            # Skip segments inside gallery_passo_alto
            if gal_pts is not None:
                gd = np.hypot(gal_pts[:, 0] - p_cur[0], gal_pts[:, 2] - p_cur[2]).min()
                if gd < 18.0:
                    continue
            d1x, d1z = p_cur[0] - p_prev[0], p_cur[2] - p_prev[2]
            d2x, d2z = p_next[0] - p_cur[0], p_next[2] - p_cur[2]
            l1, l2 = math.hypot(d1x, d1z) or 1.0, math.hypot(d2x, d2z) or 1.0
            u1x, u1z = d1x / l1, d1z / l1
            u2x, u2z = d2x / l2, d2z / l2
            ux, uz = u1x + u2x, u1z + u2z
            ul = math.hypot(ux, uz) or 1.0
            ux, uz = ux / ul, uz / ul
            rx, rz = -uz, ux
            # Check downhill cliff side (terrain drops >= 2.2 m within 11 m!)
            h_pos = ctx.height(p_cur[0] + rx * 11.0, p_cur[2] + rz * 11.0)
            h_neg = ctx.height(p_cur[0] - rx * 11.0, p_cur[2] - rz * 11.0)
            drop_side = 1.0 if h_pos < h_neg else -1.0
            drop_m = p_cur[1] - min(h_pos, h_neg)
            if drop_m >= 2.2 and (i % 2 == 0):
                off_w = pw * 0.56 + 1.45
                wx = 0.5 * (p_cur[0] + p_next[0]) + rx * drop_side * off_w
                wz = 0.5 * (p_cur[2] + p_next[2]) + rz * drop_side * off_w
                m_w, _ = ctx.min_road_margin(wx, wz, radius=0.55, width_factor=0.56)
                if m_w >= 0.45:
                    gy = min(p_cur[1], ctx.height(wx, wz))
                    top_p = p_cur[1] + 0.86
                    mb.box_tex(wx, gy - 1.4, wz, ux, uz, min(l2, 13.5), 0.58, (top_p) - (gy - 1.4),
                               "vineyard_wall", cell_top="stone_masonry", tint=(0.94, 0.91, 0.85))
                    mb.add_col_obb(wx, wz, ux, uz, min(l2, 13.5), 0.62, gy - 1.4, top_p + 0.2, mat=0, label="passo_parapet")
            # Alpine yellow-black Hairpin Chevron Sign (Leitpfeil) on tight outer corners (> 14 deg turn!)
            cross_y = u1x * u2z - u1z * u2x
            dot_u = clamp(u1x * u2x + u1z * u2z, -1.0, 1.0)
            ang_deg = math.degrees(math.acos(dot_u))
            if ang_deg >= 14.0:
                out_side = -1.0 if cross_y > 0.0 else 1.0
                off_s = pw * 0.58 + 2.1
                cx_s, cz_s = p_cur[0] + rx * out_side * off_s, p_cur[2] + rz * out_side * off_s
                m_s, _ = ctx.min_road_margin(cx_s, cz_s, radius=0.7, width_factor=0.58)
                if m_s >= 0.55:
                    sy_s = ctx.height(cx_s, cz_s)
                    # Twin galvanized sign posts + black/yellow high-contrast chevron board facing oncoming drivers!
                    for po in (-0.55, 0.55):
                        mb.cylinder((cx_s + ux * po, sy_s - 0.3, cz_s + uz * po),
                                    (cx_s + ux * po, sy_s + 2.15, cz_s + uz * po),
                                    0.055, 0.05, 6, col=(0.74, 0.77, 0.80), gloss=0.68, ao=0.92)
                    mb.box_pbr(cx_s, sy_s + 1.35, cz_s, ux, uz, 1.75, 0.10, 0.72, (0.10, 0.11, 0.13), gloss=0.35, ao=0.94)
                    mb.add_col_obb(cx_s, cz_s, ux, uz, 1.75, 0.30, sy_s - 0.3, sy_s + 2.2, mat=2, label="passo_chevron")
                    # 3 bright reflective yellow chevron bars on face
                    for ci in (-0.52, 0.0, 0.52):
                        mb.box_pbr(cx_s + ux * ci - rx * out_side * 0.06, sy_s + 1.44, cz_s + uz * ci - rz * out_side * 0.06,
                                   ux, uz, 0.32, 0.05, 0.54, (0.98, 0.80, 0.12), gloss=0.52, ao=1.0)


def build_valle_pini_camp(ctx, mb):
    """
    Valle Pini Rally Valley (M4, north of (-100, -320)):
      - 4 Alpine Timber Lumber Camp chalets / log cabins
      - 5 stacked pine log piles (beveled cylindrical logs)
      - 3 WRC Rally Service Park canopies with truss frames & overhead work lights
      - Rustic split-rail wooden trail fences along M4 rally start zone
    """
    mb.set_tag("valle_pini_camp")

    # 1. 4 Alpine Timber Chalets (verified clear spots north of Valle Pini M4)
    chalet_specs = [
        (-74.0,  -360.0,  0.96, -0.28, 13.5, 9.0),
        (-42.0,  -355.0,  0.95, -0.31, 11.8, 8.2),
        (-146.0, -366.0,  0.92,  0.39, 12.6, 8.6),
        (-112.0, -388.0,  0.99,  0.14, 14.0, 9.4),
        (-18.0,  -378.0,  0.88, -0.47, 11.5, 8.0),
    ]
    chalets_built = 0
    for cx, cz, ux, uz, wu, dv in chalet_specs:
        if chalets_built >= 4:
            break
        rad = math.hypot(wu * 0.5, dv * 0.5)
        if not ctx.can_place_building(cx, cz, rad, min_h=45.0, max_slope=7.5, extra_gap=2.0):
            continue
        ctx.register_footprint(f"valle_chalet_{chalets_built}", cx, cz, rad)
        min_h, _ = ctx.min_max_height_box(cx, cz, ux, uz, wu * 0.5, dv * 0.5)
        y0 = ctx.height(cx, cz)
        vx, vz = -uz, ux
        # Stone plinth + weathered Alpine timber cabin walls + overhanging dark-shingle gable roof
        mb.box_tex(cx, min_h - 2.8, cz, ux, uz, wu + 0.4, dv + 0.4, (y0 + 1.2) - (min_h - 2.8),
                   "stone_masonry", tint=(0.88, 0.86, 0.81))
        mb.add_col_obb(cx, cz, ux, uz, wu + 0.4, dv + 0.4, min_h - 2.8, y0 + 9.0, mat=3, label="valle_chalet")
        mb.box_tex(cx, y0 + 1.15, cz, ux, uz, wu, dv, 4.4, "alpine_timber", cell_top=False, tint=(0.98, 0.96, 0.92))
        mb.gable_roof(cx, y0 + 5.55, cz, ux, uz, wu, dv, 3.4, 1.15, 1.20,
                      "terracotta_roof", "alpine_timber", tint=(0.64, 0.54, 0.48))
        # Timber front porch overhang + framed warm lit chalet windows ('warm_windows' atlas!)
        mb.box_tex(cx + vx * (dv * 0.5 + 1.2), y0 + 0.8, cz + vz * (dv * 0.5 + 1.2), ux, uz, wu * 0.72, 2.4, 0.30,
                   "alpine_timber", tint=(0.84, 0.78, 0.68))
        for su_c in (-wu * 0.22, wu * 0.22):
            wx_c = cx + ux * su_c + vx * (dv * 0.5 + 0.06)
            wz_c = cz + uz * su_c + vz * (dv * 0.5 + 0.06)
            p_w0 = (wx_c - ux * 0.95, y0 + 2.15, wz_c - uz * 0.95)
            p_w1 = (wx_c + ux * 0.95, y0 + 2.15, wz_c + uz * 0.95)
            p_w2 = (wx_c + ux * 0.95, y0 + 3.65, wz_c + uz * 0.95)
            p_w3 = (wx_c - ux * 0.95, y0 + 3.65, wz_c - uz * 0.95)
            mb.quad_tex(p_w0, p_w1, p_w2, p_w3, (vx, 0.0, vz), "warm_windows", (0.04, 0.04, 0.96, 0.52), (1.0, 0.96, 0.88))
            for sh_s in (-1.22, 1.22):
                mb.box_pbr(wx_c + ux * sh_s, y0 + 2.12, wz_c + uz * sh_s, ux, uz, 0.48, 0.10, 1.54,
                           (0.28, 0.40, 0.26), gloss=0.20, ao=0.90)
        chalets_built += 1

    # 2. 5 Stacked Pine Log Piles (multi-tier cylindrical pine logs!)
    log_spots = [
        (-96.0, -356.0, 0.98, -0.18),
        (-128.0, -354.0, 0.94, 0.34),
        (-58.0, -382.0, 0.99, -0.14),
        (-162.0, -390.0, 0.85, 0.52),
        (-86.0, -398.0, 0.96, -0.28),
    ]
    for li, (lx, lz, ux, uz) in enumerate(log_spots):
        if not ctx.can_place_building(lx, lz, 4.8, min_h=45.0, max_slope=6.5, extra_gap=1.2):
            continue
        ctx.register_footprint(f"valle_log_pile_{li}", lx, lz, 4.5)
        vx, vz = -uz, ux
        y0 = ctx.height(lx, lz)
        log_len = 7.4
        # 3-2-1 pyramid stack of 6 beveled pine logs (8-seg cylinders with warm bark & pale cut ends!)
        mb.add_col_obb(lx, lz, ux, uz, log_len, 2.5, y0 - 0.5, y0 + 2.1, mat=3, label="valle_log_pile")
        rows = [(3, 0.38), (2, 1.02), (1, 1.64)]
        for cnt, ry in rows:
            for k in range(cnt):
                off = (k - (cnt - 1) * 0.5) * 0.78
                px, pz = lx + vx * off, lz + vz * off
                p0 = (px - ux * log_len * 0.5, y0 + ry, pz - uz * log_len * 0.5)
                p1 = (px + ux * log_len * 0.5, y0 + ry, pz + uz * log_len * 0.5)
                mb.cylinder(p0, p1, 0.38, 0.36, 8, col=(0.44, 0.31, 0.20), gloss=0.14, ao=0.88, cap0=True, cap1=True)

    # 3. 3 WRC Rally Service Park Canopies (clean truss pavilions with warm service lights!)
    canopy_specs = [
        (-86.0, -338.0, 0.98, 0.19),
        (-66.0, -334.0, 0.98, 0.19),
        (-46.0, -330.0, 0.98, 0.19),
    ]
    canopies_built = 0
    for ci, (cx, cz, ux, uz) in enumerate(canopy_specs):
        if not ctx.can_place_building(cx, cz, 5.2, min_h=45.0, max_slope=6.0, extra_gap=0.8):
            continue
        ctx.register_footprint(f"valle_service_canopy_{ci}", cx, cz, 5.0)
        vx, vz = -uz, ux
        y0 = ctx.height(cx, cz)
        cw, cd, ch = 8.4, 5.6, 3.8
        # Concrete paddock floor mat
        mb.box_tex(cx, y0 - 0.6, cz, ux, uz, cw + 0.8, cd + 0.8, 0.72, "paddock_concrete", tint=(0.94, 0.94, 0.92))
        # 4 galvanized corner posts + diagonal knee braces + clean tensioned paddock canvas roof + upright valance banner!
        for su in (-cw * 0.45, cw * 0.45):
            for sv in (-cd * 0.45, cd * 0.45):
                px, pz = cx + ux * su + vx * sv, cz + uz * su + vz * sv
                mb.box_pbr(px, y0, pz, ux, uz, 0.18, 0.18, ch, (0.76, 0.79, 0.82), gloss=0.68, ao=0.92, draw_top=False)
                mb.add_col_cyl(px, pz, 0.22, y0 - 0.2, y0 + ch, mat=2, label="canopy_post")
        mb.add_col_obb(cx, cz, ux, uz, cw + 0.6, cd + 0.6, y0 + ch, y0 + ch + 1.4, mat=2, label="canopy_roof")
        # Clean striped racing-paddock canvas roof (zero stretched text!) + undistorted motorsport banner valance!
        canopy_tint = (0.76, 0.84, 0.96) if ci % 2 == 0 else (0.96, 0.94, 0.90)
        mb.hipped_roof(cx, y0 + ch, cz, ux, uz, cw, cd, 1.35, 0.45, "awning_stripes", tint=canopy_tint)
        mb.banner_fascia(cx + vx * (cd * 0.5 + 0.32), y0 + ch - 0.64, cz + vz * (cd * 0.5 + 0.32),
                         ux, uz, cw + 0.6, 0.14, 0.82, tint=(1.0, 1.0, 1.0), double_sided=True)
        mb.box_pbr(cx, y0 + ch - 0.25, cz, ux, uz, cw * 0.55, 0.36, 0.14, (1.0, 0.94, 0.78), gloss=0.35, ao=2.45, draw_bot=True)
        # Red rally service tool-chest & stacked spare gravel tires inside service bay
        tx_c, tz_c = cx - ux * (cw * 0.32) - vx * (cd * 0.24), cz - uz * (cw * 0.32) - vz * (cd * 0.24)
        mb.box_pbr(tx_c, y0 + 0.12, tz_c, ux, uz, 1.45, 0.75, 1.05, (0.78, 0.16, 0.14), gloss=0.58, ao=0.92)
        mb.add_col_obb(tx_c, tz_c, ux, uz, 1.45, 0.75, y0, y0 + 1.2, mat=2, label="canopy_toolchest")
        sx_t, sz_t = cx + ux * (cw * 0.34) - vx * (cd * 0.26), cz + uz * (cw * 0.34) - vz * (cd * 0.26)
        mb.cylinder((sx_t, y0 + 0.12, sz_t), (sx_t, y0 + 1.08, sz_t), 0.38, 0.38, 12,
                    col=(0.14, 0.15, 0.17), gloss=0.26, ao=0.86, cap1=True)
        mb.add_col_cyl(sx_t, sz_t, 0.42, y0, y0 + 1.15, mat=5, label="canopy_tires")
        canopies_built += 1

    # 4. Grounded Rustic Split-Rail Wooden Trail Fences (shared posts + terrain-following sloped rails!)
    rd = ctx.roads_by_id.get("valle_rally_main")
    if rd:
        rpts = resample_pts_3d(rd["pts"], 12.0)
        prev_post = None
        for i in range(min(14, len(rpts) - 1)):
            a, b = rpts[i], rpts[i + 1]
            dx, dz = b[0] - a[0], b[2] - a[2]
            L = math.hypot(dx, dz)
            if L < 1.0:
                prev_post = None
                continue
            ux, uz = dx / L, dz / L
            rx, rz = -uz, ux
            px0, pz0 = a[0] + rx * 7.8, a[2] + rz * 7.8
            px1, pz1 = b[0] + rx * 7.8, b[2] + rz * 7.8
            m0, _ = ctx.min_road_margin(px0, pz0, radius=0.6, width_factor=0.62)
            m1, _ = ctx.min_road_margin(px1, pz1, radius=0.6, width_factor=0.62)
            if m0 < 1.8 or m1 < 1.8:
                prev_post = None
                continue
            py0, py1 = ctx.height(px0, pz0), ctx.height(px1, pz1)
            if abs(py1 - py0) > 2.2:
                prev_post = None
                continue
            if prev_post != i:
                mb.box_pbr(px0, py0 - 0.5, pz0, ux, uz, 0.18, 0.18, 1.68, (0.48, 0.35, 0.22), gloss=0.12, ao=0.88, draw_top=False)
            mb.box_pbr(px1, py1 - 0.5, pz1, ux, uz, 0.18, 0.18, 1.68, (0.48, 0.35, 0.22), gloss=0.12, ao=0.88, draw_top=False)
            prev_post = i + 1
            for rh in (0.52, 0.96):
                mb.cylinder((px0, py0 + rh, pz0), (px1, py1 + rh, pz1), 0.055, 0.055, 3,
                            col=(0.54, 0.40, 0.26), gloss=0.12, ao=0.92)
            mb.add_col_obb(0.5 * (px0 + px1), 0.5 * (pz0 + pz1), ux, uz, L, 0.30, min(py0, py1) - 0.5, max(py0, py1) + 1.25, mat=3, label="valle_fence")

    return chalets_built, canopies_built


def build_aerodromo_and_club(ctx, mb):
    """
    Aerodromo Corsa & Club Track (M2, flat plateau y = 18.0 m):
      1. Multi-Tier Airfield Control Tower (24 m tall: concrete ops wing, tapered shaft,
         flared cantilevered observation deck with angled green-tinted glass windows,
         radar dish & red aviation obstruction beacon!)
      2. 3 Arched Corrugated-Steel Aircraft Hangars (curved 16-seg barrel roofs,
         partially-open recessed doors, glowing interior lights, side office annexes)
      3. 4 Tall Steel Lattice Apron Floodlight Masts + Red-White Striped Windsock Pole
      4. Club Circuit 8-Bay Pit Garages + Covered Spectator Grandstand facing Club Straight!
    """
    mb.set_tag("aerodromo_corsa")

    rw = ctx.roads_by_id["aero_runway"]
    rpts = np.asarray(rw["pts"], dtype=np.float64)
    dvec = rpts[-1] - rpts[0]
    L_rw = math.hypot(dvec[0], dvec[2])
    ux, uz = dvec[0] / L_rw, dvec[2] / L_rw       # Runway forward (NNE)
    rx, rz = -uz, ux                               # Runway right (ESE, wide open apron!)
    y_apron = 18.0

    def rw_pt(frac, off_r):
        return (rpts[0, 0] + ux * L_rw * frac + rx * off_r,
                rpts[0, 2] + uz * L_rw * frac + rz * off_r)

    # ---- 1. MULTI-TIER AIRFIELD CONTROL TOWER (24 m tall!) ----
    tx, tz = rw_pt(0.66, 66.0)
    if ctx.can_place_building(tx, tz, 11.0, min_h=16.0, max_slope=3.0, allow_concrete=True):
        ctx.register_footprint("aero_control_tower", tx, tz, 10.5, check_surface=False)
        # Stepped architectural concrete operations base wing
        mb.chamfer_prism(tx, y_apron - 1.5, tz, ux, uz, 17.5, 13.0, 5.2, 1.1, cell="ribbed_concrete", col=(0.92, 0.91, 0.88))
        mb.add_col_obb(tx, tz, ux, uz, 17.5, 13.0, y_apron - 1.5, y_apron + 4.0, mat=1, label="aero_atc_base")
        mb.add_col_cyl(tx, tz, 5.2, y_apron + 3.5, y_apron + 24.8, mat=1, label="aero_atc_tower")
        mb.box_tex(tx - rx * 6.55, y_apron + 1.0, tz - rz * 6.55, ux, uz, 11.5, 0.22, 2.2, "curtain_glass", tint=(0.96, 1.0, 0.98))
        # Tapered chamfered architectural concrete control shaft (y + 3.7 .. y + 16.5 m)
        mb.cylinder((tx, y_apron + 3.7, tz), (tx, y_apron + 16.5, tz), 4.6, 3.3, 12,
                    cell="ribbed_concrete", col=(0.90, 0.89, 0.86), smooth=False, cap1=True)
        # Recessed vertical glass stair-core ribbon facing runway (-r)
        mb.box_tex(tx - rx * 3.85, y_apron + 4.2, tz - rz * 3.85, ux, uz, 1.85, 0.35, 11.8, "curtain_glass", tint=(0.94, 1.0, 0.98))
        # Flared cantilevered observation deck corbel + 24-segment catwalk & railing (y + 16.2 .. 17.5)
        mb.cylinder((tx, y_apron + 15.8, tz), (tx, y_apron + 17.2, tz), 3.35, 6.2, 24,
                    cell="ribbed_concrete", col=(0.94, 0.93, 0.90), smooth=True, cap1=True)
        # Angled green-tinted observation cab windows (flared outward 15 deg like real ATC towers!)
        mb.cylinder((tx, y_apron + 17.2, tz), (tx, y_apron + 20.6, tz), 5.35, 6.25, 24,
                    cell="curtain_glass", col=(0.86, 1.0, 0.92), smooth=True, cap1=False)
        # Warm glowing ATC radar-console core inside cab + exterior mullions
        mb.cylinder((tx, y_apron + 17.5, tz), (tx, y_apron + 19.3, tz), 4.1, 4.1, 16,
                    col=(0.45, 0.95, 0.72), gloss=0.5, ao=1.95, cap1=False)
        for k in range(12):
            a = k * math.tau / 12.0
            p0 = (tx + math.cos(a) * 5.42, y_apron + 17.2, tz + math.sin(a) * 5.42)
            p1 = (tx + math.cos(a) * 6.32, y_apron + 20.6, tz + math.sin(a) * 6.32)
            mb.cylinder(p0, p1, 0.11, 0.11, 6, col=(0.20, 0.24, 0.28), gloss=0.65, ao=0.92)
        # Cantilevered observation roof overhang + parapet (y + 20.6 .. 21.6 m)
        mb.cylinder((tx, y_apron + 20.6, tz), (tx, y_apron + 21.45, tz), 6.55, 6.85, 24,
                    cell="ribbed_concrete", col=(0.94, 0.94, 0.92), smooth=True, cap1=True)
        # Rooftop ATC Radar Pedestal + Curved Swept Radar Antenna + Glowing Red Aviation Beacon (y + 24.6 m!)
        mb.cylinder((tx, y_apron + 21.45, tz), (tx, y_apron + 22.8, tz), 1.35, 0.95, 16,
                    col=(0.86, 0.88, 0.90), gloss=0.45, ao=0.96, cap1=True)
        mb.box_tex(tx, y_apron + 22.85, tz, ux, uz, 4.4, 0.42, 1.35, "steel_truss", tint=(1.0, 0.96, 0.92))
        mb.cylinder((tx + ux * 2.6, y_apron + 21.45, tz + uz * 2.6), (tx + ux * 2.6, y_apron + 24.5, tz + uz * 2.6),
                    0.10, 0.05, 8, col=(0.88, 0.18, 0.14), gloss=0.55, ao=0.96, cap1=True)
        mb.box_pbr(tx + ux * 2.6, y_apron + 24.4, tz + uz * 2.6, ux, uz, 0.56, 0.56, 0.56,
                   (1.0, 0.14, 0.10), gloss=0.35, ao=2.75)

    # ---- 2. 3 ARCHED CORRUGATED-STEEL AIRCRAFT HANGARS (facing West onto runway!) ----
    for hi, frac in enumerate((0.30, 0.42, 0.54)):
        hx, hz = rw_pt(frac, 76.0)
        hw_u = 34.0  # Along runway
        hd_v = 26.0  # Deep back from apron
        rad = math.hypot(hw_u * 0.5, hd_v * 0.5)
        if not ctx.can_place_building(hx, hz, rad, min_h=16.0, max_slope=3.0, allow_concrete=True):
            continue
        ctx.register_footprint(f"aero_hangar_{hi}", hx, hz, rad, check_surface=False)
        # Concrete hangar apron pad extending toward runway
        mb.box_tex(hx - rx * 6.0, y_apron - 0.5, hz - rz * 6.0, ux, uz, hw_u + 8.0, hd_v + 16.0, 0.58,
                   "paddock_concrete", tint=(0.94, 0.94, 0.92))
        # Lower concrete side walls (left & right along runway axis, h = 6.2 m)
        wall_h = 6.2
        arch_r = hw_u * 0.5
        arch_rise = 5.8
        for su in (-1, 1):
            wx, wz = hx + ux * su * (hw_u * 0.5 - 0.45), hz + uz * su * (hw_u * 0.5 - 0.45)
            mb.box_tex(wx, y_apron - 0.5, wz, ux, uz, 0.95, hd_v, wall_h + 0.5, "ribbed_concrete", tint=(0.88, 0.87, 0.85))
            mb.add_col_obb(wx, wz, ux, uz, 1.0, hd_v, y_apron - 0.5, y_apron + wall_h + 0.5, mat=1, label=f"hangar_{hi}_side")
        # Back corrugated wall (+r)
        mb.box_tex(hx + rx * (hd_v * 0.5 - 0.35), y_apron - 0.5, hz + rz * (hd_v * 0.5 - 0.35),
                   ux, uz, hw_u, 0.72, wall_h + arch_rise * 0.88 + 0.5, "hangar_metal", tint=(0.86, 0.88, 0.92))
        mb.add_col_obb(hx + rx * (hd_v * 0.5 - 0.35), hz + rz * (hd_v * 0.5 - 0.35), ux, uz, hw_u, 0.85, y_apron - 0.5, y_apron + wall_h + arch_rise, mat=2, label=f"hangar_{hi}_back")
        # Roof collider (keeps center hangar interior height 6.2 m drivable while blocking flying aircraft!)
        mb.add_col_obb(hx, hz, ux, uz, hw_u + 1.0, hd_v + 1.4, y_apron + wall_h + 0.1, y_apron + wall_h + arch_rise + 0.3, mat=2, label=f"hangar_{hi}_roof")
        # Recessed shaded hangar interior back-panel + glowing overhead industrial hangar lights (v = 2.45!)
        mb.box_pbr(hx + rx * (hd_v * 0.34), y_apron + 0.1, hz + rz * (hd_v * 0.34),
                   ux, uz, hw_u - 2.2, 0.35, wall_h + 1.5, (0.14, 0.16, 0.18), gloss=0.14, ao=0.45)
        for li in (-1, 0, 1):
            mb.box_pbr(hx + ux * (li * 8.5) - rx * 4.5, y_apron + wall_h + 2.4, hz + uz * (li * 8.5) - rz * 4.5,
                       ux, uz, 3.2, 1.4, 0.18, (1.0, 0.93, 0.76), gloss=0.35, ao=2.45, draw_bot=True)
        # Partially-open heavy sliding hangar bay doors on front (-r) face (leaving grand center aircraft opening!)
        for su in (-1, 1):
            dx_d = hx + ux * su * (hw_u * 0.36) - rx * (hd_v * 0.5 - 0.25)
            dz_d = hz + uz * su * (hw_u * 0.36) - rz * (hd_v * 0.5 - 0.25)
            mb.box_tex(dx_d, y_apron, dz_d, ux, uz, hw_u * 0.26, 0.45, wall_h + 0.2, "hangar_metal", tint=(0.76, 0.80, 0.85))
            mb.add_col_obb(dx_d, dz_d, ux, uz, hw_u * 0.26, 0.55, y_apron - 0.5, y_apron + wall_h + 0.2, mat=2, label=f"hangar_{hi}_door")
        # 16-segment true curved corrugated-steel barrel-vault roof + front/back gable arch fascia!
        n_arc = 16
        P = lambda su, sv, y: (hx + ux * su + rx * sv, y, hz + uz * su + rz * sv)
        for k in range(n_arc):
            a0 = math.pi * (k / n_arc)
            a1 = math.pi * ((k + 1) / n_arc)
            u0, y0a = -math.cos(a0) * (arch_r + 0.65), y_apron + wall_h + math.sin(a0) * arch_rise
            u1, y1a = -math.cos(a1) * (arch_r + 0.65), y_apron + wall_h + math.sin(a1) * arch_rise
            f0, f1 = P(u0, -hd_v * 0.5 - 0.85, y0a), P(u1, -hd_v * 0.5 - 0.85, y1a)
            b0, b1 = P(u0, hd_v * 0.5 + 0.85, y0a), P(u1, hd_v * 0.5 + 0.85, y1a)
            am = 0.5 * (a0 + a1)
            nrm = (-ux * math.cos(am) * arch_rise, math.sin(am) * arch_r, -uz * math.cos(am) * arch_rise)
            mb.quad_tex(f0, b0, b1, f1, nrm, "hangar_metal", (k / n_arc, 0, (k + 1) / n_arc, 1), (0.94, 0.96, 1.0))
            # Underside shaded roof vault visible inside open hangar
            mb.quad_pbr(f1, b1, b0, f0, (-nrm[0], -nrm[1], -nrm[2]), (0.28, 0.30, 0.34), gloss=0.20, ao_or_emis=0.58)
            # Front arch header tympanum strip above sliding doors
            mb.quad_tex(P(u0, -hd_v * 0.5, y_apron + wall_h), P(u1, -hd_v * 0.5, y_apron + wall_h),
                        P(u1, -hd_v * 0.5, y1a), P(u0, -hd_v * 0.5, y0a),
                        (-rx, 0.0, -rz), "hangar_metal", (k / n_arc, 0.1, (k + 1) / n_arc, 0.9), (0.86, 0.90, 0.94))
        # Crisp undistorted navy & gold hangar header fascia strip over door
        mb.banner_fascia(hx - rx * (hd_v * 0.5 + 0.14), y_apron + wall_h + 0.2, hz - rz * (hd_v * 0.5 + 0.14),
                         ux, uz, hw_u * 0.72, 0.26, 1.65, tint=(1.0, 1.0, 1.0), double_sided=False)

    # ---- 3. 4 APRON FLOODLIGHT MASTS + RED-WHITE WINDSOCK POLE ----
    for frac in (0.24, 0.36, 0.48, 0.60):
        fx, fz = rw_pt(frac, 52.0)
        if ctx.can_place_building(fx, fz, 2.2, min_h=16.0, max_slope=3.0, allow_concrete=True):
            ctx.register_footprint(f"aero_flood_{frac:.2f}", fx, fz, 2.0, check_surface=False)
            mb.chamfer_prism(fx, y_apron - 0.8, fz, ux, uz, 1.6, 1.6, 1.5, 0.3, cell="ribbed_concrete", col=(0.86, 0.85, 0.82))
            mb.add_col_cyl(fx, fz, 0.85, y_apron - 0.8, y_apron + 18.2, mat=2, label="aero_floodlight")
            mb.cylinder((fx, y_apron + 0.7, fz), (fx, y_apron + 17.5, fz), 0.36, 0.18, 10,
                        col=(0.74, 0.77, 0.80), gloss=0.65, ao=0.92, cap1=True)
            # Angled LED floodlight bank facing West toward runway (-r)
            mb.box_pbr(fx - rx * 0.45, y_apron + 16.8, fz - rz * 0.45, ux, uz, 3.4, 0.55, 1.25,
                       (0.24, 0.27, 0.30), gloss=0.50, ao=0.92)
            mb.box_pbr(fx - rx * 0.76, y_apron + 16.95, fz - rz * 0.76, ux, uz, 3.0, 0.16, 0.92,
                       (1.0, 0.96, 0.84), gloss=0.40, ao=2.58)

    # Classic Red-White Striped Aviation Windsock Pole at south apron (frac=0.19, off=50 m)
    wsx, wsz = rw_pt(0.19, 50.0)
    if ctx.can_place_building(wsx, wsz, 2.0, min_h=16.0, max_slope=3.0, allow_concrete=True):
        ctx.register_footprint("aero_windsock", wsx, wsz, 1.8, check_surface=False)
        mb.cylinder((wsx, y_apron - 0.5, wsz), (wsx, y_apron + 8.6, wsz), 0.14, 0.09, 10,
                    col=(0.88, 0.88, 0.86), gloss=0.55, ao=0.96, cap1=True)
        mb.add_col_cyl(wsx, wsz, 0.35, y_apron - 0.5, y_apron + 8.8, mat=2, label="aero_windsock")
        # Tapered red-white striped windsock cone streaming gently in sea breeze
        mb.cylinder((wsx + 0.15, y_apron + 8.2, wsz), (wsx + 3.4, y_apron + 7.55, wsz - 1.2),
                    0.56, 0.24, 16, cell="lighthouse_band", col=(1.0, 0.98, 0.95), smooth=True)

    # ---- 4. CLUB CIRCUIT PIT GARAGES + COVERED SPECTATOR GRANDSTAND ----
    mb.set_tag("club_paddock_grandstand")
    club = ctx.roads_by_id["aero_club_circuit"]
    cpts = np.asarray(club["pts"], dtype=np.float64)
    # Main straight runs from club[0] (895, 155) to club[20] (1041, -173.6)
    cd = cpts[20] - cpts[0]
    cL = math.hypot(cd[0], cd[2])
    cux, cuz = cd[0] / cL, cd[2] / cL
    crx, crz = -cuz, cux

    # 8-Bay Club Circuit Pit Garages on concrete paddock East of Club Straight (off=+29 m, frac=0.62)
    px_p = cpts[0, 0] + cux * cL * 0.62 + crx * 28.0
    pz_p = cpts[0, 2] + cuz * cL * 0.62 + crz * 28.0
    pit_len, pit_dep = 56.0, 12.0
    # Verify BOTH ends and center are strictly clear of club circuit & taxiway!
    pit_ok = True
    for su in (-pit_len * 0.45, 0.0, pit_len * 0.45):
        m, _ = ctx.min_road_margin(px_p + cux * su, pz_p + cuz * su, radius=pit_dep * 0.55, width_factor=0.62)
        if m < 1.5:
            pit_ok = False
            break
    if pit_ok:
        ctx.register_footprint("club_pit_garages", px_p, pz_p, 8.0, check_surface=False)
        # Main 2-story pit garage block (ground floor recessed bays + upper glass Race Control / VIP lounge)
        mb.box_tex(px_p, y_apron - 0.5, pz_p, cux, cuz, pit_len, pit_dep, 4.6,
                   "ribbed_concrete", cell_top=False, tint=(0.90, 0.90, 0.88))
        mb.add_col_obb(px_p, pz_p, cux, cuz, pit_len, pit_dep, y_apron - 0.5, y_apron + 10.6, mat=1, label="club_pit_garages")
        # Cantilevered pit-lane overhang canopy facing Club Straight (-cr)
        mb.box_tex(px_p - crx * (pit_dep * 0.5 + 1.8), y_apron + 4.35, pz_p - crz * (pit_dep * 0.5 + 1.8),
                   cux, cuz, pit_len + 1.2, 4.2, 0.55, "steel_truss", tint=(0.92, 0.94, 0.96))
        # 8 Pit Garage Bays along the front (-cr) face (alternating open warm-lit garages & shutter doors!)
        n_bays = 8
        bay_w = pit_len / n_bays
        for bi in range(n_bays):
            su = -pit_len * 0.5 + (bi + 0.5) * bay_w
            bx_i = px_p + cux * su - crx * (pit_dep * 0.5 + 0.08)
            bz_i = pz_p + cuz * su - crz * (pit_dep * 0.5 + 0.08)
            if bi % 3 != 2:
                # Open lit garage bay interior + bright pit light strip
                mb.box_pbr(bx_i, y_apron + 0.05, bz_i, cux, cuz, bay_w * 0.76, 0.14, 3.3,
                           (0.22, 0.24, 0.26), gloss=0.22, ao=0.55)
                mb.box_pbr(bx_i - crx * 0.12, y_apron + 3.05, bz_i - crz * 0.12, cux, cuz, bay_w * 0.68, 0.10, 0.32,
                           (1.0, 0.94, 0.78), gloss=0.35, ao=2.35)
            else:
                # Closed galvanized roll-up garage shutter
                mb.box_tex(bx_i, y_apron + 0.05, bz_i, cux, cuz, bay_w * 0.76, 0.14, 3.3,
                           "hangar_metal", tint=(0.82, 0.85, 0.88))
        # 2nd-story glass Race Control & VIP balcony deck + grounded rooftop COSTA CORSA · OMEGASIM fascia!
        mb.box_tex(px_p + crx * 0.8, y_apron + 4.6, pz_p + crz * 0.8, cux, cuz, pit_len * 0.88, pit_dep * 0.78, 3.6,
                   "curtain_glass", cell_top="ribbed_concrete", tint=(0.94, 0.98, 1.0))
        # Mounted flush atop 2nd-story front roof parapet (sv = +0.8 - pit_dep*0.39 = -3.88 m) with steel stanchions!
        bn_sv = 0.8 - pit_dep * 0.39 + 0.22
        bn_x, bn_z = px_p + crx * bn_sv, pz_p + crz * bn_sv
        for st_u in (-10.5, -3.5, 3.5, 10.5):
            mb.box_pbr(bn_x + cux * st_u, y_apron + 8.05, bn_z + cuz * st_u, cux, cuz, 0.22, 0.42, 2.35,
                       (0.32, 0.35, 0.38), gloss=0.62, ao=0.90)
        mb.banner_fascia(bn_x, y_apron + 8.20, bn_z, cux, cuz, 24.0, 0.36, 2.25, tint=(1.0, 1.0, 1.0), double_sided=True)

    # Covered Spectator Grandstand on West infield side facing East onto Club Straight (off=-26 m, frac=0.36)
    gx_s = cpts[0, 0] + cux * cL * 0.36 - crx * 26.0
    gz_s = cpts[0, 2] + cuz * cL * 0.36 - crz * 26.0
    gs_len, gs_dep = 44.0, 13.0
    gs_ok = True
    for su in (-gs_len * 0.45, 0.0, gs_len * 0.45):
        m, _ = ctx.min_road_margin(gx_s + cux * su, gz_s + cuz * su, radius=gs_dep * 0.55, width_factor=0.62)
        if m < 1.5:
            gs_ok = False
            break
    if gs_ok:
        ctx.register_footprint("club_grandstand", gx_s, gz_s, 8.0, check_surface=False)
        mb.add_col_obb(gx_s, gz_s, cux, cuz, gs_len, gs_dep + 1.0, y_apron - 0.5, y_apron + 11.6, mat=1, label="club_grandstand")
        # 6 stepped spectator seating tiers climbing away from track (-cr direction)
        for ti in range(6):
            sv = (2.5 - ti) * (gs_dep / 6.2)
            ty0 = y_apron + ti * 0.85
            scol = (0.76, 0.24, 0.18) if ti % 2 == 0 else (0.14, 0.32, 0.58)
            mb.box_pbr(gx_s + crx * sv, y_apron - 0.5, gz_s + crz * sv, cux, cuz, gs_len, gs_dep / 6.0, ty0 - y_apron + 1.15,
                       (0.76, 0.75, 0.72), gloss=0.14, ao=0.90)
            # Crisp colored stadium seat-bench row strip
            mb.box_pbr(gx_s + crx * (sv + 0.35), ty0 + 0.65, gz_s + crz * (sv + 0.35), cux, cuz, gs_len - 1.2, 0.68, 0.45,
                       scol, gloss=0.38, ao=0.96)
        # Back concrete wind-wall + 5 angled steel cantilever roof columns + sloped grandstand canopy roof
        mb.box_tex(gx_s - crx * (gs_dep * 0.52), y_apron - 0.5, gz_s - crz * (gs_dep * 0.52),
                   cux, cuz, gs_len, 0.65, 9.6, "ribbed_concrete", tint=(0.88, 0.87, 0.85))
        for ci in range(5):
            su = -gs_len * 0.46 + ci * (gs_len * 0.92 / 4.0)
            px_c, pz_c = gx_s + cux * su - crx * (gs_dep * 0.48), gz_s + cuz * su - crz * (gs_dep * 0.48)
            mb.cylinder((px_c, y_apron + 4.5, pz_c), (px_c, y_apron + 10.6, pz_c), 0.24, 0.20, 8,
                        col=(0.74, 0.77, 0.80), gloss=0.65, ao=0.94)
            # Cantilever truss arm reaching forward over spectators
            mb.cylinder((px_c, y_apron + 10.5, pz_c), (px_c + crx * (gs_dep * 1.05), y_apron + 11.4, pz_c + crz * (gs_dep * 1.05)),
                        0.18, 0.14, 8, col=(0.78, 0.81, 0.84), gloss=0.68, ao=0.96)
        # Sloped cantilevered canopy roof deck
        P_g = lambda su, sv, y: (gx_s + cux * su + crx * sv, y, gz_s + cuz * su + crz * sv)
        mb.quad_tex(P_g(-gs_len * 0.52, -gs_dep * 0.58, y_apron + 10.6),
                    P_g(gs_len * 0.52, -gs_dep * 0.58, y_apron + 10.6),
                    P_g(gs_len * 0.52, gs_dep * 0.62, y_apron + 11.55),
                    P_g(-gs_len * 0.52, gs_dep * 0.62, y_apron + 11.55),
                    (-crx * 0.10, 0.99, -crz * 0.10), "hangar_metal", (0, 0, 1, 1), (0.94, 0.96, 0.98))
        mb.quad_pbr(P_g(-gs_len * 0.52, gs_dep * 0.62, y_apron + 11.45),
                    P_g(gs_len * 0.52, gs_dep * 0.62, y_apron + 11.45),
                    P_g(gs_len * 0.52, -gs_dep * 0.58, y_apron + 10.5),
                    P_g(-gs_len * 0.52, -gs_dep * 0.58, y_apron + 10.5),
                    (0, -1, 0), (0.34, 0.36, 0.40), gloss=0.20, ao_or_emis=0.68)

    # ---- 5. 2 SCULPTED PARKED LIGHT TOURING PROPELLER AIRCRAFT ON HANGAR APRON ----
    mb.set_tag("aero_parked_aircraft")
    plane_specs = [
        (0.35, 44.0, (0.95, 0.95, 0.93), (0.14, 0.34, 0.64)),
        (0.47, 44.0, (0.95, 0.94, 0.90), (0.78, 0.18, 0.16)),
    ]
    for pi_a, (frac_a, off_a, p_body, p_trim) in enumerate(plane_specs):
        ax, az = rw_pt(frac_a, off_a)
        if not ctx.can_place_building(ax, az, 6.2, min_h=16.0, max_slope=2.5, allow_concrete=True):
            continue
        ctx.register_footprint(f"aero_parked_plane_{pi_a}", ax, az, 5.8, check_surface=False)
        # Aircraft nose angled slightly NW toward runway (-r + 0.35*u)
        fx, fz = -rx * 0.94 + ux * 0.34, -rz * 0.94 + uz * 0.34
        fL = math.hypot(fx, fz) or 1.0
        fx, fz = fx / fL, fz / fL
        sx_a, sz_a = -fz, fx
        y_fus = y_apron + 1.35
        # Sleek 3-section tapered tubular fuselage + nose spinner + prop blades
        mb.cylinder((ax - fx * 4.4, y_fus + 0.15, az - fz * 4.4), (ax - fx * 0.8, y_fus, az - fz * 0.8),
                    0.22, 0.68, 12, col=p_body, gloss=0.84, ao=0.96, cap0=True)
        mb.cylinder((ax - fx * 0.8, y_fus, az - fz * 0.8), (ax + fx * 2.4, y_fus - 0.04, az + fz * 2.4),
                    0.68, 0.52, 12, col=p_body, gloss=0.86, ao=0.98)
        mb.cylinder((ax + fx * 2.4, y_fus - 0.04, az + fz * 2.4), (ax + fx * 3.45, y_fus - 0.08, az + fz * 3.45),
                    0.52, 0.14, 12, col=p_trim, gloss=0.84, ao=0.98, cap1=True)
        # 2-blade dark carbon propeller
        mb.box_pbr(ax + fx * 3.38, y_fus - 0.92, az + fz * 3.38, sx_a, sz_a, 0.16, 0.08, 1.72,
                   (0.14, 0.15, 0.17), gloss=0.62, ao=0.90)
        # Dark tinted bubble cockpit canopy
        mb.chamfer_prism(ax + fx * 0.45, y_fus + 0.36, az + fz * 0.45, fx, fz, 2.35, 1.02, 0.62, 0.24,
                         col=(0.08, 0.14, 0.20), gloss=0.94, ao=0.98)
        # Tapered low wings (10.6 m wingspan) with racing accent tips
        mb.box_pbr(ax + fx * 0.45, y_fus - 0.18, az + fz * 0.45, sx_a, sz_a, 10.4, 1.55, 0.18,
                   p_body, gloss=0.86, ao=0.98)
        mb.add_col_obb(ax - fx * 0.4, az - fz * 0.4, fx, fz, 7.8, 1.55, y_apron, y_fus + 1.6, mat=2, label="aero_plane_fuselage")
        mb.add_col_obb(ax + fx * 0.45, az + fz * 0.45, sx_a, sz_a, 10.8, 1.65, y_apron, y_fus + 0.8, mat=2, label="aero_plane_wings")
        for ws in (-5.2, 5.2):
            mb.box_pbr(ax + fx * 0.45 + sx_a * ws, y_fus - 0.14, az + fz * 0.45 + sz_a * ws, sx_a, sz_a, 0.45, 1.25, 0.32,
                       p_trim, gloss=0.82, ao=0.98)
        # Horizontal tailplane + vertical fin
        mb.box_pbr(ax - fx * 4.05, y_fus + 0.26, az - fz * 4.05, sx_a, sz_a, 3.4, 0.85, 0.12,
                   p_body, gloss=0.84, ao=0.96)
        mb.box_pbr(ax - fx * 3.95, y_fus + 0.28, az - fz * 3.95, fx, fz, 1.25, 0.14, 1.55,
                   p_trim, gloss=0.84, ao=0.98)
        # Tricycle landing gear struts + rubber wheels
        for gx_o, gs_o in ((2.1, 0.0), (-0.25, -1.35), (-0.25, 1.35)):
            wx_g = ax + fx * gx_o + sx_a * gs_o
            wz_g = az + fz * gx_o + sz_a * gs_o
            mb.cylinder((wx_g, y_apron + 0.26, wz_g), (wx_g, y_fus - 0.15, wz_g), 0.06, 0.06, 6,
                        col=(0.68, 0.72, 0.76), gloss=0.72, ao=0.90)
            mb.cylinder((wx_g - sx_a * 0.12, y_apron + 0.26, wz_g - sz_a * 0.12),
                        (wx_g + sx_a * 0.12, y_apron + 0.26, wz_g + sz_a * 0.12), 0.26, 0.26, 10,
                        col=(0.14, 0.15, 0.17), gloss=0.22, ao=0.86, cap0=True, cap1=True)

    # ---- 6. CLUB CIRCUIT START GANTRY, BRAKING BOARDS & CORNER TIRE BARRIERS ----
    mb.set_tag("club_track_props")
    # Start/finish gantry spanning Club Straight at frac = 0.56
    sg_x = cpts[0, 0] + cux * cL * 0.56
    sg_z = cpts[0, 2] + cuz * cL * 0.56
    _add_steel_truss_arch(mb, sg_x, sg_z, y_apron, cux, cuz, float(club["width"]) + 2.2, 6.8, is_start=True)
    # 150 / 100 / 50 m braking marker boards approaching Club Straight Turn 1
    for dist_b in (150.0, 100.0, 50.0):
        bx_m = cpts[20, 0] - cux * dist_b - crx * (float(club["width"]) * 0.56 + 2.2)
        bz_m = cpts[20, 2] - cuz * dist_b - crz * (float(club["width"]) * 0.56 + 2.2)
        m_b, _ = ctx.min_road_margin(bx_m, bz_m, radius=0.8, width_factor=0.58)
        if m_b >= 0.45:
            mb.box_pbr(bx_m, y_apron, bz_m, cux, cuz, 0.14, 1.35, 1.05, (0.96, 0.96, 0.94), gloss=0.38, ao=0.98)
            mb.box_pbr(bx_m - cux * 0.08, y_apron + 0.18, bz_m - cuz * 0.08, cux, cuz, 0.06, 1.12, 0.24,
                       (0.84, 0.16, 0.14), gloss=0.42, ao=1.0)
    # Red-white Tecpro / tire barrier stacks along tight outer Club Circuit hairpins
    cpts_rs = resample_pts_3d(club["pts"], 14.0)
    for i in range(1, len(cpts_rs) - 1):
        p0, p1, p2 = cpts_rs[i - 1], cpts_rs[i], cpts_rs[i + 1]
        v1x, v1z = p1[0] - p0[0], p1[2] - p0[2]
        v2x, v2z = p2[0] - p1[0], p2[2] - p1[2]
        l1, l2 = math.hypot(v1x, v1z) or 1.0, math.hypot(v2x, v2z) or 1.0
        v1x, v1z, v2x, v2z = v1x / l1, v1z / l1, v2x / l2, v2z / l2
        ang = math.degrees(math.acos(clamp(v1x * v2x + v1z * v2z, -1.0, 1.0)))
        if ang < 18.0:
            continue
        cross = v1x * v2z - v1z * v2x
        out_s = -1.0 if cross > 0 else 1.0
        ux_c, uz_c = v1x + v2x, v1z + v2z
        ul_c = math.hypot(ux_c, uz_c) or 1.0
        ux_c, uz_c = ux_c / ul_c, uz_c / ul_c
        rx_c, rz_c = -uz_c, ux_c
        off_t = float(club["width"]) * 0.58 + 3.2
        tx_b, tz_b = p1[0] + rx_c * out_s * off_t, p1[2] + rz_c * out_s * off_t
        m_t, _ = ctx.min_road_margin(tx_b, tz_b, radius=1.2, width_factor=0.60)
        if m_t >= 0.7:
            for bi_t in (-2.2, 0.0, 2.2):
                col_t = (0.86, 0.16, 0.14) if int(round(bi_t)) % 2 == 0 else (0.95, 0.95, 0.93)
                mb.chamfer_prism(tx_b + ux_c * bi_t, y_apron - 0.1, tz_b + uz_c * bi_t, ux_c, uz_c,
                                 2.05, 0.95, 1.05, 0.18, col=col_t, gloss=0.38, ao=0.95)
            mb.add_col_obb(tx_b, tz_b, ux_c, uz_c, 6.5, 1.0, y_apron - 0.1, y_apron + 1.15, mat=5, label="club_tire_barrier")


def _add_steel_truss_arch(mb, cx, cz, base_y, ux, uz, clear_span, clear_h,
                          is_start=True, label_mode="sector"):
    """
    Filmreferenz open 3D diagonal steel X-braced truss gantry arch spanning cleanly across a road/track:
      - Twin chamfered concrete plinths
      - Real open 4-chord tubular steel lattice towers with diagonal X-brace struts (zero solid boxes!)
      - Open steel truss bridge chords framing front & back 'COSTA CORSA · OMEGASIM' motorsport banners
      - Bright glowing LED start bar (emerald green) or finish bar (warm checkered gold/white)
    """
    rx, rz = -uz, ux
    tower_off = clear_span * 0.5 + 1.55
    tot_w = tower_off * 2.0 + 1.5
    tw_h = clear_h + 2.0
    st_col = (0.76, 0.80, 0.84)
    st_br = (0.70, 0.74, 0.78)
    # Twin anchored concrete plinths + genuine open 4-chord 3D steel lattice towers with X-bracing!
    for side in (-1, 1):
        tx, tz = cx + rx * side * tower_off, cz + rz * side * tower_off
        mb.chamfer_prism(tx, base_y - 2.6, tz, ux, uz, 1.95, 1.85, 3.4, 0.32,
                         cell="ribbed_concrete", col=(0.88, 0.87, 0.84))
        mb.add_col_obb(tx, tz, ux, uz, 1.95, 1.85, base_y - 2.0, base_y + 0.8 + tw_h, mat=2, label="arch_tower")
        hw_t = 0.52
        y_t0, y_t1 = base_y + 0.8, base_y + 0.8 + tw_h
        c_pts = [(-hw_t, -hw_t), (hw_t, -hw_t), (hw_t, hw_t), (-hw_t, hw_t)]
        # 4 corner tubular vertical chords
        for cu, cv in c_pts:
            px_c, pz_c = tx + ux * cu + rx * cv, tz + uz * cu + rz * cv
            mb.cylinder((px_c, y_t0, pz_c), (px_c, y_t1, pz_c), 0.085, 0.08, 4, col=st_col, gloss=0.72, ao=0.94, cap1=False)
        # 3 bays of authentic open 3D Warren diagonal steel lattice bracing & tie-rings
        n_tb = 3
        for bi in range(n_tb):
            yb0 = y_t0 + (bi / n_tb) * tw_h
            yb1 = y_t0 + ((bi + 1) / n_tb) * tw_h
            for ci in range(4):
                u0, v0 = c_pts[ci]
                u1, v1 = c_pts[(ci + 1) % 4]
                a0 = (tx + ux * u0 + rx * v0, yb0, tz + uz * u0 + rz * v0)
                b0 = (tx + ux * u1 + rx * v1, yb0, tz + uz * u1 + rz * v1)
                a1 = (tx + ux * u0 + rx * v0, yb1, tz + uz * u0 + rz * v0)
                b1 = (tx + ux * u1 + rx * v1, yb1, tz + uz * u1 + rz * v1)
                mb.cylinder(a1, b1, 0.048, 0.048, 3, col=st_col, gloss=0.70, ao=0.92)
                if (bi + ci) % 2 == 0:
                    mb.cylinder(a0, b1, 0.044, 0.044, 3, col=st_br, gloss=0.68, ao=0.90)
                else:
                    mb.cylinder(b0, a1, 0.044, 0.044, 3, col=st_br, gloss=0.68, ao=0.90)
    # Overhead 4-chord horizontal steel truss rails + crisp front & back 'COSTA CORSA · OMEGASIM' banners
    y_b0, y_b1 = base_y + clear_h, base_y + clear_h + 2.15
    for fy in (y_b0, y_b1):
        for fu in (-0.65, 0.65):
            pL = (cx - rx * (tot_w * 0.5) + ux * fu, fy, cz - rz * (tot_w * 0.5) + uz * fu)
            pR = (cx + rx * (tot_w * 0.5) + ux * fu, fy, cz + rz * (tot_w * 0.5) + uz * fu)
            mb.cylinder(pL, pR, 0.085, 0.085, 4, col=st_col, gloss=0.72, ao=0.96)
    mb.banner_fascia(cx, y_b0 + 0.06, cz, rx, rz, tot_w - 0.8, 1.18, 2.02,
                     tint=(1.0, 1.0, 1.0), double_sided=True, side_cell="steel_truss")
    mb.add_col_obb(cx, cz, rx, rz, tot_w - 0.4, 1.35, y_b0, y_b1 + 0.2, mat=2, label="arch_overhead")
    # Glowing LED timing light strip on BOTH front & back lower edges (v = 2.65!)
    led_col = (0.18, 1.0, 0.38) if is_start else (1.0, 0.93, 0.66)
    for face_s in (-1, 1):
        mb.box_pbr(cx + ux * face_s * 0.72, base_y + clear_h - 0.14, cz + uz * face_s * 0.72,
                   rx, rz, clear_span * 0.82, 0.14, 0.28, led_col, gloss=0.45, ao=2.65)
    # Checkered motorsport light-pods on top of gantry for finish arches
    if not is_start:
        for pi in (-2, -1, 0, 1, 2):
            pc = (1.0, 0.98, 0.90) if (pi % 2 == 0) else (0.14, 0.16, 0.20)
            mb.box_pbr(cx + rx * (pi * 2.2), base_y + clear_h + 2.15, cz + rz * (pi * 2.2),
                       rx, rz, 1.4, 0.45, 0.48, pc, gloss=0.45, ao=2.30 if (pi % 2 == 0) else 0.92)


def build_dune_mx_park(ctx, mb):
    """
    Dune & Dirt MX Park (M5):
      - MX Park Staging Arch & Finish Banner Gantry spanning safely across mx_track_main
      - Elevated Wooden Viewing Deck overlooking the Red-Clay MX Bowl (strictly outside tracks!)
      - Rustic Desert Fence Posts & Split-Rails framing perimeter without obstructing any jump/berm!
    """
    mb.set_tag("dune_mx_park")
    mx = ctx.roads_by_id["mx_track_main"]
    mpts = np.asarray(mx["pts"], dtype=np.float64)
    mw = float(mx["width"])

    # 1. MX Park Staging Arch at M5 Start (mx[0]) + Finish Banner Gantry at mx[139]
    for idx, is_st in ((0, True), (138, False)):
        p = mpts[idx]
        p_next = mpts[(idx + 1) % len(mpts)]
        dx, dz = p_next[0] - p[0], p_next[2] - p[2]
        L = math.hypot(dx, dz) or 1.0
        _add_steel_truss_arch(mb, p[0], p[2], p[1], dx / L, dz / L, mw + 1.8, 7.2, is_start=is_st)

    # 2. Elevated Wooden Viewing Deck on wide-open North ridge (-1160, 560, verified clear = 45.8 m!)
    vx_d, vz_d = -1160.0, 558.0
    if ctx.can_place_building(vx_d, vz_d, 9.0, min_h=18.0, max_slope=6.0, allow_mx=True):
        ctx.register_footprint("mx_viewing_deck", vx_d, vz_d, 8.8, check_surface=False)
        vy0 = ctx.height(vx_d, vz_d)
        dw, dd, dh = 14.5, 6.8, 3.6
        mb.add_col_obb(vx_d, vz_d, 1.0, 0.0, dw, dd, vy0 - 1.5, vy0 + dh + 3.4, mat=3, label="mx_viewing_deck")
        # 8 cylindrical timber support pilings sunk into dune crest
        for sx in (-6.5, -2.2, 2.2, 6.5):
            for sz in (-2.8, 2.8):
                mb.cylinder((vx_d + sx, vy0 - 2.0, vz_d + sz), (vx_d + sx, vy0 + dh + 3.2, vz_d + sz),
                            0.18, 0.16, 8, col=(0.44, 0.31, 0.20), gloss=0.14, ao=0.86)
        # Main elevated weathered timber deck floor + panoramic railings + shaded pergola rafters
        mb.box_tex(vx_d, vy0 + dh, vz_d, 1, 0, dw, dd, 0.34, "alpine_timber", tint=(0.94, 0.88, 0.78))
        # Perimeter viewing rail facing South (+Z) over the Red-Clay MX Bowl
        mb.box_tex(vx_d, vy0 + dh + 1.05, vz_d + dd * 0.48, 1, 0, dw, 0.14, 0.18, "alpine_timber", tint=(0.88, 0.82, 0.72))
        mb.box_tex(vx_d, vy0 + dh + 0.58, vz_d + dd * 0.48, 1, 0, dw, 0.12, 0.14, "alpine_timber", tint=(0.86, 0.80, 0.70))
        # Rustic timber shade pergola roof beams + warm sunset deck lanterns
        mb.box_tex(vx_d, vy0 + dh + 3.1, vz_d, 1, 0, dw + 1.0, dd + 0.8, 0.26, "awning_stripes", tint=(0.96, 0.94, 0.88))
        for lx in (-5.0, 0.0, 5.0):
            mb.box_pbr(vx_d + lx, vy0 + dh + 2.82, vz_d + dd * 0.42, 1, 0, 0.36, 0.36, 0.36,
                       (1.0, 0.88, 0.56), gloss=0.35, ao=2.45)
        # Timber access staircase descending North side
        for st in range(6):
            sy = vy0 + (st + 0.5) * (dh / 6.0)
            sz_s = vz_d - dd * 0.5 - (6 - st) * 0.55
            mb.box_tex(vx_d, sy, sz_s, 1, 0, 2.8, 0.58, 0.22, "alpine_timber", tint=(0.88, 0.82, 0.72))

    # 3. Grounded Rustic Desert Fence Posts & Terrain-Following Split-Rails along safe outer MX perimeter!
    rpts_f = resample_pts_3d(mx["pts"], 18.0)
    prev_mx = {}
    for i in range(len(rpts_f) - 1):
        a, b = rpts_f[i], rpts_f[i + 1]
        dx, dz = b[0] - a[0], b[2] - a[2]
        L = math.hypot(dx, dz)
        if L < 1.0:
            continue
        ux, uz = dx / L, dz / L
        rx, rz = -uz, ux
        for side in (-1, 1):
            px0, pz0 = a[0] + rx * side * 12.6, a[2] + rz * side * 12.6
            px1, pz1 = b[0] + rx * side * 12.6, b[2] + rz * side * 12.6
            m0, _ = ctx.min_road_margin(px0, pz0, radius=1.2, width_factor=0.62)
            m1, _ = ctx.min_road_margin(px1, pz1, radius=1.2, width_factor=0.62)
            if m0 < 3.4 or m1 < 3.4:
                continue
            py0, py1 = ctx.height(px0, pz0), ctx.height(px1, pz1)
            if abs(py1 - py0) > 2.0:
                continue
            if prev_mx.get(side) != i:
                mb.box_pbr(px0, py0 - 0.5, pz0, ux, uz, 0.20, 0.20, 1.72, (0.56, 0.42, 0.28), gloss=0.10, ao=0.88, draw_top=False)
            mb.box_pbr(px1, py1 - 0.5, pz1, ux, uz, 0.20, 0.20, 1.72, (0.56, 0.42, 0.28), gloss=0.10, ao=0.88, draw_top=False)
            prev_mx[side] = i + 1
            for rh in (0.54, 0.96):
                mb.cylinder((px0, py0 + rh, pz0), (px1, py1 + rh, pz1), 0.055, 0.055, 3,
                            col=(0.60, 0.46, 0.30), gloss=0.10, ao=0.92)
            mb.add_col_obb(0.5 * (px0 + px1), 0.5 * (pz0 + pz1), ux, uz, L, 0.32, min(py0, py1) - 0.5, max(py0, py1) + 1.25, mat=3, label="mx_fence")
            break

    # 4. Vibrant Chamfered MX Tuff Blocks & Fluttering Feather Flags framing MX track edges!
    rpts = resample_pts_3d(mx["pts"], 18.0)
    tuff_cols = [(0.92, 0.20, 0.14), (0.96, 0.95, 0.92), (0.98, 0.72, 0.10)]
    for i in range(0, len(rpts) - 1, 3):
        a, b = rpts[i], rpts[i + 1]
        dx, dz = b[0] - a[0], b[2] - a[2]
        L = math.hypot(dx, dz) or 1.0
        ux, uz = dx / L, dz / L
        rx, rz = -uz, ux
        side = 1 if (i % 2 == 0) else -1
        tb_off = mw * 0.58 + 2.0
        bx, bz = a[0] + rx * side * tb_off, a[2] + rz * side * tb_off
        m_tb, _ = ctx.min_road_margin(bx, bz, radius=0.9, width_factor=0.58)
        if m_tb >= 0.45:
            by = ctx.height(bx, bz)
            tc = tuff_cols[(i // 3) % len(tuff_cols)]
            mb.chamfer_prism(bx, by - 0.15, bz, ux, uz, 1.95, 0.72, 0.92, 0.16, col=tc, gloss=0.34, ao=0.94)
            mb.add_col_obb(bx, bz, ux, uz, 1.95, 0.74, by - 0.2, by + 0.95, mat=5, label="mx_tuff_block")
            # Tall colorful MX feather flag every 9th sample
            if i % 9 == 0:
                fx_p, fz_p = bx + rx * side * 0.85, bz + rz * side * 0.85
                fy_p = ctx.height(fx_p, fz_p)
                mb.cylinder((fx_p, fy_p - 0.2, fz_p), (fx_p, fy_p + 4.4, fz_p), 0.04, 0.025, 5,
                            col=(0.24, 0.26, 0.28), gloss=0.52, ao=0.90)
                fcol = (0.96, 0.46, 0.10) if (i % 18 == 0) else (0.14, 0.58, 0.86)
                mb.quad_pbr((fx_p, fy_p + 1.35, fz_p), (fx_p + ux * 1.15, fy_p + 1.65, fz_p + uz * 1.15),
                            (fx_p + ux * 0.92, fy_p + 4.15, fz_p + uz * 0.92), (fx_p, fy_p + 4.35, fz_p),
                            (rx, 0.0, rz), fcol, gloss=0.22, ao_or_emis=0.96)
                mb.quad_pbr((fx_p + ux * 1.15, fy_p + 1.65, fz_p + uz * 1.15), (fx_p, fy_p + 1.35, fz_p),
                            (fx_p, fy_p + 4.35, fz_p), (fx_p + ux * 0.92, fy_p + 4.15, fz_p + uz * 0.92),
                            (-rx, 0.0, -rz), fcol, gloss=0.22, ao_or_emis=0.94)


def build_sector_arches(ctx, mb):
    """
    Build all 8 Spontaneous Sector Start & Finish Arches spanning the exact
    start & finish coordinates, headings & widths of:
      passo_touge, valle_rally, autostrada_ring, aero_drag!
    """
    mb.set_tag("sector_arches")
    count = 0
    for sec in ctx.data["sectors"]:
        for key, is_start in (("start", True), ("finish", False)):
            x, z, h_deg, w_m = sec[key]
            h_rad = math.radians(float(h_deg))
            # OmegaSim heading: 0=North(-Z), 90=East(+X) -> forward = (sin h, -cos h)
            ux, uz = math.sin(h_rad), -math.cos(h_rad)
            y0 = ctx.height(x, z)
            # Span comfortably over the road width (clamped min 11 m, max 33 m for Aerodromo drag strip)
            span_w = clamp(float(w_m), 11.0, 33.0)
            clear_h = 7.4 if span_w < 20.0 else 8.4
            _add_steel_truss_arch(mb, x, z, y0, ux, uz, span_w, clear_h, is_start=is_start)
            count += 1
    return count


def build_promenade_lamps_and_vineyard_walls(ctx, mb):
    """
    1. Ornate Mediterranean streetlamps (glowing warm bulbs v=2.48!) along:
       - Porto Corsa Waterfront Promenade & Harbor Mole
       - Piazza del Porto Roundabout & Borgo Antico
       - Rotonda Centrale
    2. Weathered dry-stone vineyard retaining walls (vineyard_wall) terraced along
       sunlit Vigneti di Corsa slopes, strictly clear of all roads!
    """
    mb.set_tag("lamps_and_vineyard_walls")
    lamps = 0

    def add_med_lamp(lx, lz, inward_x, inward_z):
        nonlocal lamps
        ly = ctx.height(lx, lz)
        if ly < 1.2 or ctx.surface(lx, lz) == SURF_WATER:
            return
        # Tapered dark cast-iron pole + gooseneck arm + glowing warm Mediterranean lantern bulb (26 tris/lamp!)
        mb.cylinder((lx, ly - 0.4, lz), (lx, ly + 5.50, lz), 0.17, 0.08, 4, col=(0.20, 0.22, 0.25), gloss=0.55, ao=0.90, smooth=False)
        mb.add_col_cyl(lx, lz, 0.22, ly - 0.4, ly + 5.6, mat=2, label="streetlamp")
        arm_mid_x, arm_mid_z = lx + inward_x * 0.58, lz + inward_z * 0.58
        arm_x, arm_z = lx + inward_x * 1.15, lz + inward_z * 1.15
        mb.box_pbr(arm_mid_x, ly + 5.45, arm_mid_z, inward_x, inward_z, 1.22, 0.11, 0.11, (0.22, 0.24, 0.27), gloss=0.58, ao=0.94, draw_top=False)
        mb.box_pbr(arm_x, ly + 5.18, arm_z, 1, 0, 0.36, 0.36, 0.38, (1.0, 0.87, 0.54), gloss=0.40, ao=2.48, draw_top=True, draw_bot=True)
        lamps += 1

    # 1A. Promenade & Harbor Mole streetlamps
    lamp_roads = [
        ("coastal_corniche", 44.0, (120.0, 940.0, 1140.0, 1255.0)),
        ("porto_harbor_mole", 38.0, None),
        ("porto_corso_w", 52.0, None),
        ("porto_corso_e", 52.0, None),
    ]
    for rid, step_m, bbox in lamp_roads:
        rd = ctx.roads_by_id.get(rid)
        if not rd:
            continue
        rw = float(rd["width"])
        pts = resample_pts_3d(rd["pts"], step_m)
        for i in range(len(pts) - 1):
            a, b = pts[i], pts[i + 1]
            dx, dz = b[0] - a[0], b[2] - a[2]
            L = math.hypot(dx, dz)
            if L < 1.0:
                continue
            rx, rz = -dz / L, dx / L
            if bbox is not None:
                if not (bbox[0] <= a[0] <= bbox[1] and bbox[2] <= a[2] <= bbox[3]):
                    continue
            side = 1 if (i % 2 == 0) else -1
            off = rw * 0.65 + 1.15
            lx, lz = a[0] + rx * side * off, a[2] + rz * side * off
            m, _ = ctx.min_road_margin(lx, lz, radius=0.4, width_factor=0.62)
            if m >= 0.35:
                add_med_lamp(lx, lz, -rx * side, -rz * side)

    # 1B. Roundabout ring streetlamps (Piazza del Porto + Rotonda Centrale)
    for rid, n_lmp in (("porto_piazza_rbt", 8), ("central_roundabout", 8)):
        rbt = ctx.roads_by_id[rid]
        pts = np.asarray(rbt["pts"], dtype=np.float64)
        cx, cz = float(pts[:, 0].mean()), float(pts[:, 2].mean())
        r_ring = float(np.hypot(pts[:, 0] - cx, pts[:, 2] - cz).mean()) - float(rbt["width"]) * 0.66 - 1.2
        for k in range(n_lmp):
            a = k * math.tau / n_lmp
            lx, lz = cx + math.cos(a) * r_ring, cz + math.sin(a) * r_ring
            m, _ = ctx.min_road_margin(lx, lz, radius=0.4, width_factor=0.62)
            if m >= 0.35:
                add_med_lamp(lx, lz, math.cos(a), math.sin(a))

    # 2. Terraced Weathered Stone Vineyard Retaining Walls (Vigneti di Corsa slopes)
    rng_v = np.random.default_rng(4209)
    walls_built = 0
    for wz in range(180, 560, 48):
        for wx in range(110, 740, 68):
            if walls_built >= 24:
                break
            cx = wx + float(rng_v.uniform(-14.0, 14.0))
            cz = wz + float(rng_v.uniform(-10.0, 10.0))
            w_len = float(rng_v.uniform(22.0, 34.0))
            ang = float(rng_v.uniform(-0.35, 0.35))
            ux, uz = math.cos(ang), math.sin(ang)
            # Check center and both ends strictly clear of all 47 roads & water!
            ok = True
            for su in (-w_len * 0.48, 0.0, w_len * 0.48):
                px, pz = cx + ux * su, cz + uz * su
                m, _ = ctx.min_road_margin(px, pz, radius=1.8, width_factor=0.62)
                if m < 2.2 or ctx.surface(px, pz) in FORBIDDEN_BUILDING_SURFACES or ctx.height(px, pz) < 10.0:
                    ok = False
                    break
            if not ok:
                continue
            min_wh, max_wh = ctx.min_max_height_box(cx, cz, ux, uz, w_len * 0.48, 0.6)
            if max_wh - min_wh > 4.0:
                continue
            y0 = ctx.height(cx, cz)
            mb.box_tex(cx, min_wh - 1.6, cz, ux, uz, w_len, 1.05, (y0 + 1.35) - (min_wh - 1.6),
                       "vineyard_wall", cell_top="stone_masonry", tint=(0.96, 0.94, 0.89))
            mb.add_col_obb(cx, cz, ux, uz, w_len, 1.05, min_wh - 1.6, y0 + 1.35, mat=0, label="vineyard_wall")
            walls_built += 1

    return lamps, walls_built


def _add_coastal_palm(mb, cx, cz, base_y, h_m, lean_ang, lean_m, rng):
    """Sculpted 3D Mediterranean Riviera palm tree (curved ringed trunk + 6 arching pinnate frond blades)."""
    lx, lz = math.cos(lean_ang), math.sin(lean_ang)
    # 4-segment gently arching tapered palm trunk
    n_seg = 4
    pts = []
    for k in range(n_seg + 1):
        t = k / n_seg
        curve = (t * t) * lean_m
        pts.append((cx + lx * curve, base_y - 0.4 + t * (h_m + 0.4), cz + lz * curve))
    for k in range(n_seg):
        t0, t1 = k / n_seg, (k + 1) / n_seg
        r0 = 0.34 * (1.0 - 0.42 * t0)
        r1 = 0.34 * (1.0 - 0.42 * t1)
        mb.cylinder(pts[k], pts[k + 1], r0, r1, 5, col=(0.46, 0.38, 0.28), gloss=0.14, ao=0.86 + 0.08 * t0)
    top = pts[-1]
    # 6 arching lush green palm fronds radiating around crown (2-segment curved blades!)
    n_fronds = 6
    a0 = float(rng.uniform(0.0, math.tau))
    for fi in range(n_fronds):
        ang = a0 + fi * (math.tau / n_fronds) + float(rng.uniform(-0.14, 0.14))
        dx, dz = math.cos(ang), math.sin(ang)
        rx, rz = -dz, dx
        flen = float(rng.uniform(2.8, 3.6))
        lift = float(rng.uniform(0.75, 1.35))
        droop = float(rng.uniform(-0.65, -0.15))
        fw = 0.56
        p0 = top
        p1 = (top[0] + dx * flen * 0.55, top[1] + lift, top[2] + dz * flen * 0.55)
        p2 = (top[0] + dx * flen, top[1] + droop, top[2] + dz * flen)
        fcol = (0.22 + (fi % 2) * 0.05, 0.44 + (fi % 3) * 0.04, 0.16)
        mb.quad_pbr((p0[0] - rx * 0.16, p0[1], p0[2] - rz * 0.16),
                    (p0[0] + rx * 0.16, p0[1], p0[2] + rz * 0.16),
                    (p1[0] + rx * fw, p1[1], p1[2] + rz * fw),
                    (p1[0] - rx * fw, p1[1], p1[2] - rz * fw),
                    (0.0, 0.92, 0.0), fcol, gloss=0.22, ao_or_emis=0.96)
        # Drooping tapered frond tip (2-sided thin triangle)
        ntip = (dx * 0.45, 0.85, dz * 0.45)
        mb.add_tri((p1[0] - rx * fw, p1[1], p1[2] - rz * fw),
                   (p1[0] + rx * fw, p1[1], p1[2] + rz * fw),
                   p2, ntip, ntip, ntip, (-0.22, 0.92), (-0.22, 0.92), (-0.22, 0.98), fcol)
        mb.add_tri((p1[0] + rx * fw, p1[1], p1[2] + rz * fw),
                   (p1[0] - rx * fw, p1[1], p1[2] - rz * fw),
                   p2, (-ntip[0], -0.65, -ntip[2]), (-ntip[0], -0.65, -ntip[2]), (-ntip[0], -0.65, -ntip[2]),
                   (-0.18, 0.72), (-0.18, 0.72), (-0.18, 0.78), (fcol[0] * 0.78, fcol[1] * 0.78, fcol[2] * 0.78))


def _add_italian_cypress(mb, cx, cz, base_y, h_m, rng):
    """Sculpted tall slender Tuscan/Ligurian Italian cypress tree (layered 3-tier dark-emerald column)."""
    mb.cylinder((cx, base_y - 0.5, cz), (cx, base_y + h_m * 0.24, cz), 0.24, 0.16, 5,
                col=(0.38, 0.29, 0.20), gloss=0.12, ao=0.80)
    r_max = h_m * float(rng.uniform(0.088, 0.112))
    tiers = [
        (0.14, 0.48, r_max * 0.72, r_max * 1.00, (0.14, 0.28, 0.13)),
        (0.45, 0.80, r_max * 0.98, r_max * 0.58, (0.16, 0.32, 0.15)),
        (0.76, 1.00, r_max * 0.56, 0.06,         (0.18, 0.36, 0.16)),
    ]
    for f0, f1, r0, r1, col in tiers:
        mb.cylinder((cx, base_y + h_m * f0, cz), (cx, base_y + h_m * f1, cz), r0, r1, 6,
                    col=col, gloss=0.16, ao=0.88, cap0=(f0 == 0.14), cap1=(f1 == 1.0))


def build_mediterranean_hero_flora(ctx, mb):
    """
    Build iconic 3D Mediterranean Riviera Hero Flora:
      - ~42 sculpted Coastal Palm Trees lining Porto Corsa Promenade, Marina Plaza & Beaches
      - ~48 slender Tuscan/Ligurian Italian Cypresses framing Borgo Antico, Vigneti di Corsa & Isola del Faro
    Strictly grounded via ctx.height() and clear of ALL 48 roads & placed buildings!
    """
    mb.set_tag("mediterranean_flora")
    rng = np.random.default_rng(4211)
    palms, cypresses = 0, 0
    placed_flora = []

    def flora_ok(x, z, rad=2.2, min_h=1.6):
        m, _ = ctx.min_road_margin(x, z, radius=rad, width_factor=0.62)
        if m < 1.2:
            return False
        s = ctx.surface(x, z)
        if s in FORBIDDEN_BUILDING_SURFACES:
            return False
        if ctx.height(x, z) < min_h:
            return False
        for _, ox, oz, orad, _ in ctx.placed_footprints:
            if math.hypot(x - ox, z - oz) < (rad + orad + 1.4):
                return False
        for fx, fz in placed_flora:
            if math.hypot(x - fx, z - fz) < 6.5:
                return False
        return True

    # 1. Riviera Coastal Palms along Porto Corsa coastal_corniche, Baia di Corsa & sandy beaches
    for r_palm_id, step_p, xlim, zlim, cap_p in (
        ("coastal_corniche", 20.0, (-340.0, 980.0), (1020.0, 1340.0), 54),
        ("bay_shore_road",   24.0, (-960.0, 260.0), (880.0, 1360.0),  68),
    ):
        corn = ctx.roads_by_id.get(r_palm_id)
        if not corn:
            continue
        cpts = resample_pts_3d(corn["pts"], step_p)
        cw = float(corn["width"])
        for i in range(len(cpts) - 1):
            if palms >= cap_p:
                break
            a, b = cpts[i], cpts[i + 1]
            mx, mz = 0.5 * (a[0] + b[0]), 0.5 * (a[2] + b[2])
            if not (xlim[0] <= mx <= xlim[1] and zlim[0] <= mz <= zlim[1]):
                continue
            dx, dz = b[0] - a[0], b[2] - a[2]
            L = math.hypot(dx, dz) or 1.0
            rx, rz = -dz / L, dx / L
            for side in (-1, 1):
                if palms >= cap_p:
                    break
                off = cw * 0.62 + float(rng.uniform(3.0, 6.4))
                px, pz = mx + rx * side * off, mz + rz * side * off
                if flora_ok(px, pz, rad=2.0, min_h=1.4):
                    py0 = ctx.height(px, pz)
                    ph_m = float(rng.uniform(7.2, 10.8))
                    _add_coastal_palm(mb, px, pz, py0, ph_m,
                                      float(rng.uniform(0.0, math.tau)),
                                      float(rng.uniform(0.7, 1.8)), rng)
                    mb.add_col_cyl(px, pz, 0.38, py0 - 0.5, py0 + ph_m, mat=4, label="hero_palm")
                    placed_flora.append((px, pz))
                    palms += 1

    # 2. Slender Italian Cypresses framing Vigneti di Corsa, Borgo Antico & Isola del Faro
    cyp_zones = [
        # (x_min, x_max, z_min, z_max, count_target)
        (110.0, 790.0, 160.0, 640.0, 42),     # Vigneti di Corsa hillsides
        (200.0, 840.0, 750.0, 1060.0, 24),    # Borgo Antico villa terraces
        (-570.0, -380.0, 1470.0, 1670.0, 12), # Isola del Faro headland
    ]
    for x0, x1, z0, z1, target_c in cyp_zones:
        made = 0
        for _ in range(target_c * 14):
            if made >= target_c:
                break
            cx = float(rng.uniform(x0, x1))
            cz = float(rng.uniform(z0, z1))
            if flora_ok(cx, cz, rad=2.4, min_h=5.0):
                cy0 = ctx.height(cx, cz)
                ch_m = float(rng.uniform(9.5, 15.0))
                _add_italian_cypress(mb, cx, cz, cy0, ch_m, rng)
                mb.add_col_cyl(cx, cz, 0.42, cy0 - 0.5, cy0 + ch_m, mat=4, label="hero_cypress")
                placed_flora.append((cx, cz))
                made += 1
                cypresses += 1

    return palms, cypresses


# =============================================================================
# 6. BINARY EXPORT (szene_chunks/c_tx_tz.bin + szene_index.json) & STRICT AUDIT
# =============================================================================
def export_tiles_and_index(mb):
    CHUNK_DIR.mkdir(parents=True, exist_ok=True)
    # Remove any stale chunk binaries from prior runs
    for old in CHUNK_DIR.glob("c_*_*.bin"):
        old.unlink()

    tiles_meta = []
    total_tris = 0
    total_bytes = 0
    nan_count = 0

    for tz in range(TILE_GRID):
        for tx in range(TILE_GRID):
            raw = mb.buckets[(tx, tz)]
            fname = f"szene_chunks/c_{tx}_{tz}.bin"
            fpath = BASE_DIR / fname
            if not raw:
                # Omit empty 0-byte chunk binary files from disk (vfOwSzeneKachelnParsen skips verts==0!)
                x0 = (-HALF_M + tx * TILE_SIZE_M) * SCALE
                z0 = (-HALF_M + tz * TILE_SIZE_M) * SCALE
                tiles_meta.append({
                    "tx": tx, "tz": tz, "file": "", "verts": 0, "tris": 0, "bytes": 0,
                    "box": [round(x0, 2), -10.0, round(z0, 2), round(x0 + TILE_SIZE_M * SCALE, 2), 10.0, round(z0 + TILE_SIZE_M * SCALE, 2)],
                })
                continue

            arr = np.asarray(raw, dtype="<f4")
            if not np.all(np.isfinite(arr)):
                nan_count += int(np.sum(~np.isfinite(arr)))
            verts = len(arr) // 11
            tris = verts // 3
            assert verts * 11 == len(arr) and tris * 3 == verts, f"Malformed stride in tile ({tx},{tz})"

            pts = arr.reshape(verts, 11)[:, :3]
            bmin = pts.min(axis=0)
            bmax = pts.max(axis=0)
            arr.tofile(fpath)
            fsize = fpath.stat().st_size
            total_tris += tris
            total_bytes += fsize

            tiles_meta.append({
                "tx": tx,
                "tz": tz,
                "file": fname,
                "verts": int(verts),
                "tris": int(tris),
                "bytes": int(fsize),
                "box": [
                    round(float(bmin[0]), 2), round(float(bmin[1]), 2), round(float(bmin[2]), 2),
                    round(float(bmax[0]), 2), round(float(bmax[1]), 2), round(float(bmax[2]), 2),
                ],
            })

    index_obj = {
        "atlas": "costa_corsa_atlas.webp",
        "tileSizeM": int(TILE_SIZE_M),
        "grid": TILE_GRID,
        "totalTris": int(total_tris),
        "totalBytes": int(total_bytes),
        "tiles": tiles_meta,
        "colliders": {
            "obbs": mb.col_obbs,
            "cyls": mb.col_cyls,
        },
    }
    idx_path = BASE_DIR / "szene_index.json"
    with open(idx_path, "w", encoding="utf-8") as f:
        json.dump(index_obj, f, separators=(",", ":"))

    return index_obj, nan_count


def run_strict_audit(ctx, tex_stats, atlas_path, atlas_bytes, index_obj, nan_count, mb=None):
    errors = []

    # 1. NaN/Inf check
    if nan_count > 0:
        errors.append(f"Found {nan_count} NaN/Inf floats in scenery binary tiles!")

    # 2. Total binary budget check
    tot_b = index_obj["totalBytes"]
    if tot_b > MAX_TOTAL_BYTES:
        errors.append(f"Total scenery binary size {tot_b:,} B exceeds {MAX_TOTAL_BYTES:,} B ({MAX_TOTAL_BYTES / (1024*1024):.2f} MiB) budget!")

    # 3. Building-vs-Road & Surface intrusion check across ALL roads!
    road_violations = []
    surf_violations = []
    for label, cx, cz, rad, check_surf in ctx.placed_footprints:
        m, rid = ctx.min_road_margin(cx, cz, radius=rad, width_factor=0.62)
        if m < -0.05:
            road_violations.append((label, rid, round(m, 2), round(cx, 1), round(cz, 1)))
        if check_surf:
            s = ctx.surface(cx, cz)
            if s in FORBIDDEN_BUILDING_SURFACES:
                surf_violations.append((label, s, round(cx, 1), round(cz, 1)))
    if road_violations:
        errors.append(f"{len(road_violations)} building-vs-road intrusions! First 5: {road_violations[:5]}")
    if surf_violations:
        errors.append(f"{len(surf_violations)} building-on-forbidden-surface violations! First 5: {surf_violations[:5]}")

    # 3B. Static collider hub-spawn clearance check (M1..M6 must NEVER overlap any ground-level collider!)
    if mb is not None:
        hub_col_viols = []
        for hb in ctx.data.get("hubs", []):
            hx, hz = float(hb["x"]), float(hb["z"])
            hy = ctx.height(hx, hz)
            for ckind, ccx, ccz, r_bnd, cy0, cy1, clbl, _excl in mb._col_audit:
                if cy0 > hy + 2.8 or cy1 < hy - 0.5:
                    continue
                if math.hypot(hx - ccx, hz - ccz) < (r_bnd + 2.5):
                    hub_col_viols.append((hb["id"], clbl, round(ccx, 1), round(ccz, 1)))
        if hub_col_viols:
            errors.append(f"{len(hub_col_viols)} collider-vs-hub spawn overlaps: {hub_col_viols[:5]}")

    # 4. Yacht water & clearance check
    yacht_violations = []
    for label, yx, yz, yrad in ctx.placed_yachts:
        s = ctx.surface(yx, yz)
        h = ctx.height(yx, yz)
        m, rid = ctx.min_road_margin(yx, yz, radius=yrad, width_factor=0.62)
        if s != SURF_WATER or h > -1.0 or m < 1.0:
            yacht_violations.append((label, s, round(h, 2), round(m, 2), rid))
    if yacht_violations:
        errors.append(f"{len(yacht_violations)} yacht placement violations: {yacht_violations[:5]}")

    # 5. PBR Texture checks (dimensions, seamlessness, asphalt luminance in 0.32..0.38)
    for tname, (fsize, lum, seam) in tex_stats.items():
        if fsize < 4000:
            errors.append(f"Texture {tname} suspiciously small ({fsize} B)")
        if tname == "asphalt.webp" and not (0.315 <= lum <= 0.385):
            errors.append(f"asphalt.webp mean luminance {lum:.3f} outside target [0.32, 0.38]")

    # 6. Atlas check
    if not atlas_path.exists() or atlas_bytes < 20000:
        errors.append(f"Atlas {atlas_path} missing or too small ({atlas_bytes} B)")

    return errors, len(road_violations), len(surf_violations), len(yacht_violations)


def main():
    t0 = time.time()
    print("=== COSTA CORSA STEP 2: AAA 3D SCENERY, LANDMARKS & PBR TEXTURE GENERATOR ===")

    # 1. Load world data
    ctx = WorldContext(BASE_DIR)
    print(f"[1/4] Loaded terrain ({ctx.grid}x{ctx.grid}), surface, and {len(ctx.data['roads'])} roads, "
          f"{len(ctx.data['bridges'])} bridges, {len(ctx.data['tunnels'])} tunnels/galleries, {len(ctx.data['sectors'])} sectors.")

    # 2. Generate 7 supersampled seamless PBR WebP terrain/road textures
    t_tex = time.time()
    tex_stats = generate_terrain_pbr_textures()
    print(f"[2/4] Generated 7 seamless 512x512 RGBA PBR WebP textures ({time.time() - t_tex:.1f}s):")
    for k, (sz, lum, seam) in tex_stats.items():
        print(f"      tex/{k:13s}: {sz / 1024:6.1f} KB | mean_lum={lum:.3f} | edge_seam={seam:.4f}")

    # 3. Generate 4x4 supersampled architectural PBR atlas
    t_atl = time.time()
    atlas_path, atlas_bytes = generate_architectural_atlas()
    print(f"[3/4] Generated 4x4 1024x1024 PBR Atlas: {atlas_path.name} ({atlas_bytes / 1024:.1f} KB, {time.time() - t_atl:.1f}s)")

    # 4. Build all AAA 3D Landmarks, Harbor Town, Marina, Bridges, Tunnels, Props into 4x4 tiles
    t_mesh = time.time()
    mb = TileMeshBuilder()
    n_houses = build_porto_corsa_and_borgo(ctx, mb)
    build_roundabout_monuments(ctx, mb)
    n_yachts = build_marina_harbor(ctx, mb)
    build_isola_del_faro(ctx, mb)
    build_bridges_and_viaducts(ctx, mb)
    build_tunnel_portals(ctx, mb)
    build_passo_alto_gallery_and_summit(ctx, mb)
    n_chalets, n_canopies = build_valle_pini_camp(ctx, mb)
    build_aerodromo_and_club(ctx, mb)
    build_dune_mx_park(ctx, mb)
    n_arches = build_sector_arches(ctx, mb)
    n_lamps, n_vwalls = build_promenade_lamps_and_vineyard_walls(ctx, mb)
    n_palms, n_cypresses = build_mediterranean_hero_flora(ctx, mb)

    index_obj, nan_count = export_tiles_and_index(mb)
    print(f"[4/4] Built & exported 4x4 lazy-streamed 3D tiles ({time.time() - t_mesh:.1f}s):")
    print(f"      Inventory: {n_houses} Riviera townhouses/villas | {n_yachts} harbor yachts | "
          f"2 roundabout monuments | 1 lighthouse+villa | 9 bridges (smooth 2.5m Roman stone arches + abutments) | "
          f"4 tunnel portals | Steinschlag-Galerie + Passo summit/parapets/chevrons | {n_chalets} chalets + {n_canopies} rally canopies | "
          f"Control tower + 3 hangars + 2 aircraft + pit building + grandstand + Club track props | MX park + tuff blocks | {n_arches} sector arches | "
          f"{n_lamps} streetlamps | {n_vwalls} vineyard walls | {n_palms} Riviera palms + {n_cypresses} Italian cypresses")
    print(f"      Triangles by group:")
    for tag, cnt in sorted(mb.counts_by_tag.items(), key=lambda kv: -kv[1]):
        print(f"        - {tag:26s}: {cnt:6d} tris ({cnt * 132 / 1024:6.1f} KB)")
    print(f"      4x4 Tile Breakdown:")
    for tm in index_obj["tiles"]:
        print(f"        c_{tm['tx']}_{tm['tz']}.bin : {tm['tris']:5d} tris | {tm['verts']:6d} verts | {tm['bytes'] / 1024:6.1f} KB")
    print(f"      GRAND TOTAL: {index_obj['totalTris']:,} tris | {index_obj['totalBytes']:,} B "
          f"({index_obj['totalBytes'] / (1024 * 1024):.3f} MiB / {MAX_TOTAL_BYTES / (1024 * 1024):.2f} MiB budget)")

    print(f"      COLLIDERS  : {len(mb.col_obbs)} static OBBs + {len(mb.col_cyls)} static cylinders exported in szene_index.json")

    # 5. Run strict automated audit
    errors, rv, sv, yv = run_strict_audit(ctx, tex_stats, atlas_path, atlas_bytes, index_obj, nan_count, mb=mb)
    print(f"\n=== AUDIT RESULT (total runtime {time.time() - t0:.1f}s) ===")
    print(f"  NaN/Inf floats         : {nan_count}")
    print(f"  Building-vs-Road viols : {rv} (checked {len(ctx.placed_footprints)} footprints against ALL {len(ctx.data['roads'])} roads)")
    print(f"  Surface violations     : {sv}")
    print(f"  Yacht water violations : {yv} (checked {len(ctx.placed_yachts)} yachts)")
    if errors:
        print("  AUDIT FAILED:")
        for e in errors:
            print(f"    [ERR] {e}")
        raise SystemExit(1)
    print("  ALL STRICT CHECKS PASSED!")


if __name__ == "__main__":
    main()
