"""
Seamless PBR Texture & Normal Map Generator for OmegaSim MX Freestyle Compound.
Generates 512x512 RGBA WebP textures in img/mx/:
  - mx_loam.webp / mx_loam_n.webp     : Deeply ripped chocolate-brown MX Nationals loam
  - mx_grass.webp / mx_grass_n.webp   : California sun-drenched golden-olive scrub grass & soil
  - mx_rock.webp / mx_rock_n.webp     : Layered striated sandstone/canyon cliff rock
  - mx_sand.webp / mx_sand_n.webp     : Deep desert dune sand with crisp wind ripples & grain
  - mx_ramp.webp / mx_ramp_n.webp     : Perforated galvanized/dark-steel FMX truss ramp deck

Channel packing (matches OmegaSim PBR terrain convention):
  Albedo WebP  : RGB = sRGB Albedo, A = Roughness (0 = glossy, 255 = matte)
  Normal WebP  : RGB = Tangent-Space Normal (X right, Y up, Z out), A = Height/Displacement
"""
import os
import sys
import numpy as np
from PIL import Image

OUT_DIR = r"C:\Users\roese\Documents\OmegaSim\img\mx"
SIZE = 512


def smoothstep(edge0, edge1, x):
    t = np.clip((x - edge0) / (edge1 - edge0 + 1e-8), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def tile_value_noise(size, period, seed, period_y=None):
    """Mathematically periodic bilinear-smooth value noise on [0, 1] (supports anisotropic period_y)."""
    py = period_y if period_y is not None else period
    rng = np.random.default_rng(seed)
    grid = rng.random((py, period), dtype=np.float32)
    cx = (np.arange(size, dtype=np.float32) / size) * period
    cy = (np.arange(size, dtype=np.float32) / size) * py
    ix0 = np.floor(cx).astype(np.int32) % period
    ix1 = (ix0 + 1) % period
    iy0 = np.floor(cy).astype(np.int32) % py
    iy1 = (iy0 + 1) % py
    fx = cx - np.floor(cx)
    fx = (fx * fx * (3.0 - 2.0 * fx))[None, :]
    fy = cy - np.floor(cy)
    fy = (fy * fy * (3.0 - 2.0 * fy))[:, None]
    a = grid[np.ix_(iy0, ix0)]
    b = grid[np.ix_(iy0, ix1)]
    c = grid[np.ix_(iy1, ix0)]
    d = grid[np.ix_(iy1, ix1)]
    return (a * (1.0 - fx) + b * fx) * (1.0 - fy) + (c * (1.0 - fx) + d * fx) * fy


def tile_fbm(size, base_px, octaves, seed, base_py=None, gain=0.52):
    """Periodic multi-octave fBm normalized to [0, 1]."""
    acc = np.zeros((size, size), dtype=np.float32)
    amp = 1.0
    norm = 0.0
    px = base_px
    py = base_py if base_py is not None else base_px
    for o in range(octaves):
        if px > size and py > size:
            break
        acc += tile_value_noise(size, min(px, size), seed + o * 1013, min(py, size)) * amp
        norm += amp
        amp *= gain
        px *= 2
        py *= 2
    return acc / max(norm, 1e-6)


def sample_periodic(field, wx, wy):
    """Bilinear sample of a periodic 2D array at fractional coords wx, wy in [0, 1)."""
    h, w = field.shape
    u = (wx % 1.0) * w
    v = (wy % 1.0) * h
    x0 = np.floor(u).astype(np.int32) % w
    y0 = np.floor(v).astype(np.int32) % h
    x1 = (x0 + 1) % w
    y1 = (y0 + 1) % h
    fx = u - np.floor(u)
    fy = v - np.floor(v)
    return (
        (field[y0, x0] * (1.0 - fx) + field[y0, x1] * fx) * (1.0 - fy)
        + (field[y1, x0] * (1.0 - fx) + field[y1, x1] * fx) * fy
    )


def tile_voronoi_warped(X, Y, cells_x, cells_y, seed, jitter=0.85):
    """Periodic Worley/Voronoi evaluated at arbitrary warped coordinates X, Y in [0, 1)."""
    rng = np.random.default_rng(seed)
    px = rng.random((cells_y, cells_x), dtype=np.float32) * jitter + (1.0 - jitter) * 0.5
    py = rng.random((cells_y, cells_x), dtype=np.float32) * jitter + (1.0 - jitter) * 0.5
    val = rng.random((cells_y, cells_x), dtype=np.float32)

    u = (X % 1.0) * cells_x
    v = (Y % 1.0) * cells_y
    gx = np.floor(u).astype(np.int32)
    gy = np.floor(v).astype(np.int32)
    fx = u - gx
    fy = v - gy

    f1 = np.full(X.shape, 1e9, dtype=np.float32)
    f2 = np.full(X.shape, 1e9, dtype=np.float32)
    cid = np.zeros(X.shape, dtype=np.float32)

    for dy in (-1, 0, 1):
        cy = (gy + dy) % cells_y
        for dx in (-1, 0, 1):
            cx = (gx + dx) % cells_x
            rx = dx + px[cy, cx] - fx
            ry = dy + py[cy, cx] - fy
            d2 = rx * rx + ry * ry
            m1 = d2 < f1
            f2 = np.where(m1, f1, np.minimum(f2, d2))
            f1 = np.where(m1, d2, f1)
            cid = np.where(m1, val[cy, cx], cid)

    d1 = np.sqrt(f1)
    d2 = np.sqrt(f2)
    return np.clip(d1, 0.0, 1.5), np.clip(d2 - d1, 0.0, 1.5), cid


def height_to_normal(h, strength=6.0):
    """Seamless Scharr height-to-tangent-space-normal map (RGB uint8) + height A."""
    h = np.asarray(h, dtype=np.float32)
    tl = np.roll(np.roll(h, 1, axis=0), 1, axis=1)
    tc = np.roll(h, 1, axis=0)
    tr = np.roll(np.roll(h, 1, axis=0), -1, axis=1)
    ml = np.roll(h, 1, axis=1)
    mr = np.roll(h, -1, axis=1)
    bl = np.roll(np.roll(h, -1, axis=0), 1, axis=1)
    bc = np.roll(h, -1, axis=0)
    br = np.roll(np.roll(h, -1, axis=0), -1, axis=1)

    gx = ((3.0 * tr + 10.0 * mr + 3.0 * br) - (3.0 * tl + 10.0 * ml + 3.0 * bl)) / 32.0
    gy = ((3.0 * bl + 10.0 * bc + 3.0 * br) - (3.0 * tl + 10.0 * tc + 3.0 * tr)) / 32.0

    nx = -gx * strength
    ny = -gy * strength
    nz = np.ones_like(h)
    inv_l = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    nx *= inv_l
    ny *= inv_l
    nz *= inv_l

    h_norm = (h - h.min()) / (h.max() - h.min() + 1e-6)
    rgba = np.empty((h.shape[0], h.shape[1], 4), dtype=np.uint8)
    rgba[..., 0] = np.clip((nx * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    rgba[..., 1] = np.clip((ny * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    rgba[..., 2] = np.clip((nz * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    rgba[..., 3] = np.clip(h_norm * 255.0, 0, 255).astype(np.uint8)
    return rgba


def save_pair(name, rgb_f, rough_f, height_f, normal_strength=7.0, q_alb=78, q_nrm=82):
    alb = np.empty((SIZE, SIZE, 4), dtype=np.uint8)
    alb[..., :3] = np.clip(rgb_f * 255.0, 0, 255).astype(np.uint8)
    alb[..., 3] = np.clip(rough_f * 255.0, 0, 255).astype(np.uint8)
    nrm = height_to_normal(height_f, strength=normal_strength)

    p_alb = os.path.join(OUT_DIR, f"{name}.webp")
    p_nrm = os.path.join(OUT_DIR, f"{name}_n.webp")
    Image.fromarray(alb, "RGBA").save(p_alb, "WEBP", quality=q_alb, method=4)
    Image.fromarray(nrm, "RGBA").save(p_nrm, "WEBP", quality=q_nrm, method=4)
    s_alb = os.path.getsize(p_alb)
    s_nrm = os.path.getsize(p_nrm)
    print(f"  {name:10s}: albedo {s_alb/1024:5.1f} KB, normal {s_nrm/1024:5.1f} KB")
    return alb, nrm


def gen_mx_loam():
    """Deeply ripped chocolate-brown MX Nationals loam with crumbly clods, ruts & knobby imprints."""
    u = np.linspace(0, 1, SIZE, endpoint=False, dtype=np.float32)
    X, Y = np.meshgrid(u, u)

    macro = tile_fbm(SIZE, 4, 4, 101)
    mid = tile_fbm(SIZE, 16, 4, 102)
    fine = tile_fbm(SIZE, 64, 3, 103)
    wx = (tile_fbm(SIZE, 6, 3, 104) - 0.5) * 0.08
    wy = (tile_fbm(SIZE, 6, 3, 105) - 0.5) * 0.08

    # Subtle tractor-ripped loam furrows (organic, not harsh zebra stripes!)
    xw = X + wx * 1.15
    furrow = (
        0.55 * (0.5 + 0.5 * np.cos(2.0 * np.pi * (xw * 4.0)))
        + 0.45 * (0.5 + 0.5 * np.cos(2.0 * np.pi * (xw * 9.0 + 0.28 * np.sin(2.0 * np.pi * Y * 2.0))))
    )

    # Organic domain-warped soil clods & shredded chunks (no round bubbles!)
    v1_f1, v1_edge, v1_id = tile_voronoi_warped(X + wx * 0.65, Y + wy * 0.65, 22, 22, 111)
    v2_f1, _, v2_id = tile_voronoi_warped(X + wx * 0.35, Y + wy * 0.35, 52, 52, 112)
    clods_big = np.clip(1.0 - v1_f1 * 1.38, 0.0, 1.0) * (0.35 + 0.65 * v1_id)
    clods_sml = np.clip(1.0 - v2_f1 * 1.50, 0.0, 1.0) * (0.30 + 0.70 * v2_id)

    # Crisp knobby motocross tire lug imprints curving subtly through 2 tracks
    knobby = np.zeros((SIZE, SIZE), dtype=np.float32)
    for cx, fy, ph in ((0.27, 28.0, 0.1), (0.74, 26.0, 0.6)):
        dx = ((X + wx * 0.55 - cx + 0.5) % 1.0) - 0.5
        lane = np.exp(-(dx * dx) / (2.0 * 0.052 * 0.052))
        ly = np.sin(2.0 * np.pi * (Y * fy + ph))
        lc = smoothstep(0.18, 0.68, ly) * np.exp(-(dx * dx) / (2.0 * 0.014 * 0.014))
        ls = smoothstep(0.12, 0.68, -ly) * (
            np.exp(-((dx - 0.030) ** 2) / (2.0 * 0.011 * 0.011))
            + np.exp(-((dx + 0.030) ** 2) / (2.0 * 0.011 * 0.011))
        )
        knobby += (lc + ls * 0.85) * lane * 0.65

    # Sharp crumbly heightfield
    height = (
        furrow * 0.28
        + macro * 0.18
        + mid * 0.18
        + clods_big * 0.24
        + clods_sml * 0.16
        + fine * 0.12
        - knobby * 0.17
    )
    height = (height - height.min()) / (height.max() - height.min() + 1e-6)

    # Warm California Nationals chocolate-terracotta loam (readable & rich in sun!)
    c_moist = np.array([0.27, 0.155, 0.092], dtype=np.float32)
    c_mid   = np.array([0.48, 0.305, 0.185], dtype=np.float32)
    c_dry   = np.array([0.67, 0.480, 0.315], dtype=np.float32)
    c_peb   = np.array([0.58, 0.500, 0.405], dtype=np.float32)

    t = smoothstep(0.16, 0.86, height * 0.66 + macro * 0.24 + mid * 0.10)
    t1 = smoothstep(0.0, 0.56, t)
    t2 = smoothstep(0.44, 1.0, t)
    rgb = (
        c_moist[None, None, :] * (1.0 - t1)[..., None]
        + c_mid[None, None, :] * (t1 * (1.0 - t2))[..., None]
        + c_dry[None, None, :] * t2[..., None]
    )

    # Micro crevice darkening + knobby groove AO + scattered dry mineral grit
    crev = 0.84 + 0.16 * smoothstep(0.02, 0.16, v1_edge)
    rgb *= crev[..., None] * (0.86 + 0.26 * fine)[..., None]
    rgb *= (1.0 - knobby * 0.22)[..., None]

    peb = smoothstep(0.74, 0.92, clods_sml) * smoothstep(0.58, 0.86, v2_id)
    rgb = rgb * (1.0 - peb[..., None] * 0.52) + c_peb[None, None, :] * (peb[..., None] * 0.52)

    # Moist dark grooves glisten slightly (0.44), dry dusty clods are matte (0.93)
    rough = np.clip(0.45 + 0.46 * t - knobby * 0.08 + (fine - 0.5) * 0.10, 0.36, 0.95)
    return save_pair("mx_loam", rgb, rough, height, normal_strength=9.5, q_alb=75, q_nrm=76)


def gen_mx_grass():
    """California sun-drenched dry golden-olive scrub grass & eroded chaparral soil (NO polka dots, NO grid!)."""
    u = np.linspace(0, 1, SIZE, endpoint=False, dtype=np.float32)
    X, Y = np.meshgrid(u, u)

    macro = tile_fbm(SIZE, 4, 4, 201)
    mid = tile_fbm(SIZE, 12, 4, 202)
    fine = tile_fbm(SIZE, 48, 3, 203)

    # Domain-warped organic bare-dirt patches (natural wind/rain erosion shapes!)
    wx = (tile_fbm(SIZE, 6, 3, 204) - 0.5) * 0.18
    wy = (tile_fbm(SIZE, 6, 3, 205) - 0.5) * 0.18
    patch_base = tile_fbm(SIZE, 4, 4, 206)
    patch_w = sample_periodic(patch_base, X + wx, Y + wy)
    dirt_mask = smoothstep(0.48, 0.70, patch_w * 0.72 + mid * 0.28)

    # Organic wispy dry grass blades using multi-angle stretched anisotropic fBm (zero crosshatch!)
    b1 = tile_fbm(SIZE, 16, 4, 211, base_py=64)
    b2 = tile_fbm(SIZE, 64, 4, 212, base_py=16)
    b3 = sample_periodic(b1, (X * 0.8 + Y * 0.6) % 1.0, (-X * 0.6 + Y * 0.8) % 1.0)
    # High-frequency tufted scrub micro-detail
    rng = np.random.default_rng(222)
    speck = rng.random((SIZE, SIZE), dtype=np.float32)
    blades = np.clip(b1 * 0.36 + b2 * 0.34 + b3 * 0.30, 0.0, 1.0)
    tuft = smoothstep(0.28, 0.78, blades * 0.65 + fine * 0.35)

    # Height: slightly raised grass tussocks over recessed dusty soil patches
    height = (
        macro * 0.24
        + (1.0 - dirt_mask) * (0.28 + 0.36 * tuft + 0.02 * speck)
        + dirt_mask * (0.16 * mid + 0.14 * fine)
    )
    height = (height - height.min()) / (height.max() - height.min() + 1e-6)

    # Sun-baked Southern California chaparral palette: muted olive, dusty sage, dry golden straw, ochre dirt
    c_olive  = np.array([0.31, 0.35, 0.18], dtype=np.float32)
    c_sage   = np.array([0.45, 0.46, 0.25], dtype=np.float32)
    c_straw  = np.array([0.66, 0.57, 0.33], dtype=np.float32)
    c_soil_d = np.array([0.42, 0.31, 0.20], dtype=np.float32)
    c_soil_l = np.array([0.59, 0.47, 0.33], dtype=np.float32)

    dry_t = smoothstep(0.24, 0.78, macro * 0.52 + mid * 0.26 + blades * 0.32)
    g_col = c_olive[None, None, :] * (1.0 - dry_t)[..., None] + c_sage[None, None, :] * dry_t[..., None]
    straw_m = smoothstep(0.50, 0.86, dry_t * 0.68 + tuft * 0.44)
    g_col = g_col * (1.0 - straw_m)[..., None] + c_straw[None, None, :] * straw_m[..., None]
    g_col *= (0.80 + 0.32 * tuft + 0.08 * (speck - 0.5))[..., None]

    s_t = smoothstep(0.22, 0.80, mid * 0.55 + fine * 0.45)
    s_col = c_soil_d[None, None, :] * (1.0 - s_t)[..., None] + c_soil_l[None, None, :] * s_t[..., None]
    s_col *= (0.88 + 0.22 * speck)[..., None]

    rgb = g_col * (1.0 - dirt_mask)[..., None] + s_col * dirt_mask[..., None]
    rgb *= (0.84 + 0.22 * height)[..., None]

    rough = np.clip(0.80 + 0.14 * dirt_mask - 0.06 * straw_m + (fine - 0.5) * 0.08, 0.70, 0.96)
    return save_pair("mx_grass", rgb, rough, height, normal_strength=6.8, q_alb=74, q_nrm=76)


def gen_mx_rock():
    """Natural striated Western-USA sandstone & canyon cliff rock (organic geological ledges, no spiderweb!)."""
    u = np.linspace(0, 1, SIZE, endpoint=False, dtype=np.float32)
    X, Y = np.meshgrid(u, u)

    macro = tile_fbm(SIZE, 4, 4, 301)
    mid = tile_fbm(SIZE, 16, 4, 302)
    fine = tile_fbm(SIZE, 64, 3, 303)
    # Horizontal anisotropic noise for sedimentary layers & flaky sandstone
    strata_n = tile_fbm(SIZE, 4, 5, 304, base_py=24)
    flaky = tile_fbm(SIZE, 12, 4, 305, base_py=48)
    vert_streak = tile_fbm(SIZE, 16, 3, 306, base_py=4)

    warp_y = (tile_fbm(SIZE, 4, 3, 307) - 0.5) * 0.075 + (tile_fbm(SIZE, 12, 2, 308) - 0.5) * 0.022
    warp_x = (tile_fbm(SIZE, 6, 3, 309) - 0.5) * 0.095
    yw = Y + warp_y

    # Bold terraced canyon strata ledges
    b1 = np.sin(2.0 * np.pi * yw * 4.0)
    b2 = np.sin(2.0 * np.pi * yw * 11.0 + 0.9)
    b3 = np.sin(2.0 * np.pi * yw * 23.0 + 2.1)
    ledge_raw = (yw * 6.0 + macro * 0.35) % 1.0
    ledge_shelf = smoothstep(0.0, 0.16, ledge_raw) * (1.0 - 0.30 * smoothstep(0.84, 1.0, ledge_raw))
    bedding_fissure = 1.0 - smoothstep(0.02, 0.12, ledge_raw)

    # Heavily warped rocky blocks (stretched horizontally 1:3 so they break like real sedimentary cliffs!)
    _, edge1, id1 = tile_voronoi_warped(X + warp_x * 1.25, Y + warp_y * 1.4, 7, 16, 311, jitter=0.88)
    # Only break some edges naturally (modulated by macro noise -> NO artificial spiderweb net!)
    crack_vis = smoothstep(0.32, 0.72, mid * 0.65 + (1.0 - ledge_shelf) * 0.45)
    fissure = (1.0 - smoothstep(0.008, 0.065, edge1)) * crack_vis * 0.62

    strata = np.clip(0.5 + 0.24 * b1 + 0.15 * b2 + 0.11 * b3, 0.0, 1.0)
    height = (
        ledge_shelf * 0.36
        + strata_n * 0.26
        + strata * 0.16
        + flaky * 0.16
        + id1 * 0.10
        + fine * 0.10
        - bedding_fissure * 0.22
        - fissure * 0.20
    )
    height = (height - height.min()) / (height.max() - height.min() + 1e-6)

    # Rich California / Red-Rock / Utah canyon sandstone palette
    c_crev  = np.array([0.23, 0.16, 0.12], dtype=np.float32)
    c_terra = np.array([0.58, 0.37, 0.24], dtype=np.float32)
    c_ochre = np.array([0.71, 0.54, 0.37], dtype=np.float32)
    c_buff  = np.array([0.64, 0.57, 0.47], dtype=np.float32)
    c_slate = np.array([0.45, 0.39, 0.34], dtype=np.float32)

    s1 = smoothstep(0.20, 0.80, strata * 0.60 + strata_n * 0.40)
    rgb = c_terra[None, None, :] * (1.0 - s1)[..., None] + c_ochre[None, None, :] * s1[..., None]
    buff_m = smoothstep(0.45, 0.85, flaky * 0.60 + macro * 0.40)
    rgb = rgb * (1.0 - buff_m * 0.42)[..., None] + c_buff[None, None, :] * (buff_m * 0.42)[..., None]
    slate_m = smoothstep(0.55, 0.88, id1 * 0.55 + (1.0 - strata) * 0.45)
    rgb = rgb * (1.0 - slate_m * 0.32)[..., None] + c_slate[None, None, :] * (slate_m * 0.32)[..., None]

    # Rainwater desert-varnish dark vertical streaks + horizontal ledge shadow crevices
    varnish = smoothstep(0.60, 0.90, vert_streak) * 0.18
    crev_m = np.clip(bedding_fissure * 0.72 + fissure * 0.85 + varnish, 0.0, 1.0)
    rgb = rgb * (1.0 - crev_m * 0.62)[..., None] + c_crev[None, None, :] * (crev_m * 0.62)[..., None]
    rgb *= (0.86 + 0.24 * fine)[..., None]

    rough = np.clip(0.76 + 0.18 * crev_m - 0.08 * ledge_shelf + (fine - 0.5) * 0.08, 0.62, 0.97)
    return save_pair("mx_rock", rgb, rough, height, normal_strength=10.5, q_alb=78, q_nrm=80)


def gen_mx_sand():
    """Deep desert dune sand with crisp asymmetric aeolian wind ripples & sparkling grain."""
    u = np.linspace(0, 1, SIZE, endpoint=False, dtype=np.float32)
    X, Y = np.meshgrid(u, u)

    macro = tile_fbm(SIZE, 4, 3, 401)
    warp1 = (tile_fbm(SIZE, 4, 3, 402) - 0.5) * 0.09
    warp2 = (tile_fbm(SIZE, 8, 2, 403) - 0.5) * 0.035
    rng = np.random.default_rng(409)
    grain = rng.random((SIZE, SIZE), dtype=np.float32)
    grain_s = tile_fbm(SIZE, 64, 3, 404)

    phase = 2.0 * np.pi * (X * 10.0 + Y * 6.0 + warp1 * 8.0 + warp2 * 4.0)
    rip_main = 0.5 + 0.38 * np.sin(phase) + 0.12 * np.sin(2.0 * phase - 0.55)
    phase2 = 2.0 * np.pi * (X * 11.0 + Y * 5.0 + warp1 * 6.5)
    bif = smoothstep(0.35, 0.70, macro)
    rip = rip_main * (1.0 - 0.38 * bif) + (0.5 + 0.42 * np.sin(phase2) + 0.10 * np.sin(2.0 * phase2 - 0.5)) * (0.38 * bif)

    height = rip * 0.80 + macro * 0.12 + grain_s * 0.07 + grain * 0.01
    height = (height - height.min()) / (height.max() - height.min() + 1e-6)

    c_trough = np.array([0.62, 0.49, 0.31], dtype=np.float32)
    c_mid    = np.array([0.78, 0.65, 0.44], dtype=np.float32)
    c_crest  = np.array([0.89, 0.78, 0.57], dtype=np.float32)

    t_c = smoothstep(0.15, 0.88, rip)
    rgb = c_trough[None, None, :] * (1.0 - t_c)[..., None] + c_mid[None, None, :] * t_c[..., None]
    crest_hi = smoothstep(0.68, 0.96, rip)
    rgb = rgb * (1.0 - crest_hi * 0.55)[..., None] + c_crest[None, None, :] * (crest_hi * 0.55)[..., None]

    sparkle = smoothstep(0.955, 0.995, grain)
    rgb = rgb * (0.93 + 0.12 * grain_s + 0.05 * grain)[..., None] + sparkle[..., None] * 0.12

    rough = np.clip(0.76 - 0.10 * crest_hi - 0.35 * sparkle + (grain - 0.5) * 0.08, 0.30, 0.90)
    return save_pair("mx_sand", rgb, rough, height, normal_strength=6.8, q_alb=74, q_nrm=76)


def gen_mx_ramp():
    """Perforated galvanized/dark-steel FMX truss ramp deck with hazard trim & tire scuffs."""
    u = np.linspace(0, 1, SIZE, endpoint=False, dtype=np.float32)
    X, Y = np.meshgrid(u, u)

    wear = tile_fbm(SIZE, 8, 4, 501)
    fine = tile_fbm(SIZE, 64, 3, 502)

    sx = (X * 4.0) % 1.0
    sy = (Y * 2.0) % 1.0
    seam_x = 1.0 - smoothstep(0.012, 0.026, np.minimum(sx, 1.0 - sx))
    seam_y = 1.0 - smoothstep(0.010, 0.022, np.minimum(sy, 1.0 - sy))
    seam = np.maximum(seam_x, seam_y)

    gx = (X * 32.0) % 1.0 - 0.5
    gy = (Y * 32.0) % 1.0 - 0.5
    cell_parity = ((np.floor(X * 32.0).astype(np.int32) + np.floor(Y * 32.0).astype(np.int32)) & 1).astype(np.float32)
    dx_a = gx * 0.7071 + gy * 0.7071
    dy_a = -gx * 0.7071 + gy * 0.7071
    lug1 = smoothstep(0.28, 0.14, np.abs(dx_a) * 1.1 + np.abs(dy_a) * 3.4)
    lug2 = smoothstep(0.28, 0.14, np.abs(dy_a) * 1.1 + np.abs(dx_a) * 3.4)
    diamond = lug1 * cell_parity + lug2 * (1.0 - cell_parity)

    px = (X * 16.0) % 1.0 - 0.5
    py = (Y * 16.0) % 1.0 - 0.5
    perf = smoothstep(0.16, 0.09, np.hypot(px * 1.35, py * 1.35)) * (1.0 - seam)

    bx = np.minimum(np.abs(sx - 0.055), np.abs(sx - 0.945))
    by = ((Y * 16.0) % 1.0) - 0.5
    bolts = smoothstep(0.022, 0.012, np.hypot(bx, by * 0.12))

    height = np.clip(0.56 + diamond * 0.22 + bolts * 0.20 - perf * 0.36 - seam * 0.26 + (fine - 0.5) * 0.05, 0.0, 1.0)

    c_steel_d = np.array([0.19, 0.22, 0.26], dtype=np.float32)
    c_steel_l = np.array([0.38, 0.42, 0.47], dtype=np.float32)
    c_hole    = np.array([0.06, 0.07, 0.09], dtype=np.float32)
    c_dirt    = np.array([0.46, 0.31, 0.20], dtype=np.float32)

    rgb = c_steel_d[None, None, :] * (1.0 - wear)[..., None] + c_steel_l[None, None, :] * wear[..., None]
    rgb += diamond[..., None] * 0.09 + bolts[..., None] * 0.12
    rgb = rgb * (1.0 - perf * 0.85)[..., None] + c_hole[None, None, :] * (perf * 0.85)[..., None]
    rgb *= (1.0 - seam * 0.50)[..., None]

    # Painted safety-orange & white hazard launch stripes on outer 8% edges
    edge_d = np.minimum(X, 1.0 - X)
    edge_band = 1.0 - smoothstep(0.065, 0.082, edge_d)
    chevron = ((np.floor((X + Y) * 10.0).astype(np.int32)) & 1).astype(np.float32)
    c_ora = np.array([0.95, 0.39, 0.07], dtype=np.float32)
    c_wht = np.array([0.91, 0.92, 0.93], dtype=np.float32)
    haz = c_ora[None, None, :] * chevron[..., None] + c_wht[None, None, :] * (1.0 - chevron)[..., None]
    paint_keep = edge_band * smoothstep(0.18, 0.48, wear + 0.25) * (1.0 - perf * 0.75)
    rgb = rgb * (1.0 - paint_keep)[..., None] + haz * paint_keep[..., None]

    track_c = np.exp(-((X - 0.5) ** 2) / (2.0 * 0.16 * 0.16)) * smoothstep(0.42, 0.78, wear)
    rgb = rgb * (1.0 - track_c * 0.34)[..., None] + c_dirt[None, None, :] * (track_c * 0.34)[..., None]

    rough = np.clip(0.35 + 0.18 * (1.0 - diamond) + 0.35 * track_c + 0.45 * perf + 0.12 * paint_keep, 0.24, 0.95)
    return save_pair("mx_ramp", rgb, rough, height, normal_strength=7.5, q_alb=78, q_nrm=78)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    print(f"Generating 512x512 seamless PBR MX textures in {OUT_DIR} ...")
    pairs = [
        ("mx_loam",  *gen_mx_loam()),
        ("mx_grass", *gen_mx_grass()),
        ("mx_rock",  *gen_mx_rock()),
        ("mx_sand",  *gen_mx_sand()),
        ("mx_ramp",  *gen_mx_ramp()),
    ]
    if len(sys.argv) > 1:
        preview_path = sys.argv[1]
        os.makedirs(os.path.dirname(preview_path), exist_ok=True)
        sheet = Image.new("RGB", (256 * 3, 256 * len(pairs)))
        for idx, (name, alb, nrm) in enumerate(pairs):
            im_a = Image.fromarray(alb[..., :3], "RGB").resize((256, 256), Image.Resampling.LANCZOS)
            im_n = Image.fromarray(nrm[..., :3], "RGB").resize((256, 256), Image.Resampling.LANCZOS)
            im_t = Image.fromarray(alb[..., :3], "RGB").resize((128, 128), Image.Resampling.LANCZOS)
            tile2 = Image.new("RGB", (256, 256))
            for ty in (0, 128):
                for tx in (0, 128):
                    tile2.paste(im_t, (tx, ty))
            sheet.paste(im_a, (0, idx * 256))
            sheet.paste(im_n, (256, idx * 256))
            sheet.paste(tile2, (512, idx * 256))
        sheet.save(preview_path)
        print(f"Saved preview sheet: {preview_path}")


if __name__ == "__main__":
    main()
