#!/usr/bin/env python3
"""
Costa Corsa — OmegaSim 4.0 km x 4.0 km (16 km^2) Mediterranean-Alpine Open World Builder
Generates deterministic binary heightmap, surface map, tree instances, and compact road/traffic JSON.

Outputs in C:\\Users\\roese\\Documents\\OmegaSim\\img\\strecken\\costa_corsa\\:
  - terrain.bin   (1024x1024 Uint16 LE, 2,097,152 bytes, yMin=-30.0, yRange=340.0)
  - surface.bin   (1024x1024 Uint8,     1,048,576 bytes, surface IDs 0..11)
  - trees.bin     (N_trees x 4 Int16 LE, 8 bytes/tree, ~12,000 trees)
  - roads.json    (Compact JSON < 700 KB: meta, hubs, zones, sectors, roads, bridges, tunnels, trafficLanes)
"""

import json
import math
import time
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

# ---------------------------------------------------------------------------
# 1. Exact World & Binary Contract Constants
# ---------------------------------------------------------------------------
SIZE_M = 4000.0
HALF_M = 2000.0
SCALE = 1.845
GRID = 1024
STEP_M = SIZE_M / (GRID - 1)  # 4000.0 / 1023.0 ~= 3.9100684 m
Y_MIN = -30.0
Y_RANGE = 340.0

OUT_DIR = Path(r"C:\Users\roese\Documents\OmegaSim\img\strecken\costa_corsa")
AUDIT_PNG = Path(
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e\scratch"
    r"\costa_corsa_baked_audit.png"
)

# Surface IDs (MUST match contract verbatim)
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

# Tree kinds
TREE_MED_PINE = 0
TREE_CYPRESS = 1
TREE_OLIVE = 2
TREE_SPRUCE = 3
TREE_PALM = 4


# ---------------------------------------------------------------------------
# 2. Deterministic Math, Noise & Spline Utilities
# ---------------------------------------------------------------------------
def smoothstep(edge0, edge1, x):
    """Standard Hermite smoothstep supporting BOTH edge0 < edge1 and edge0 > edge1."""
    denom = float(edge1) - float(edge0)
    if abs(denom) < 1e-12:
        return np.where(x < edge0, 0.0, 1.0)
    t = np.clip((x - edge0) / denom, 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def smoothstep_scalar(e0, e1, x):
    denom = float(e1) - float(e0)
    if abs(denom) < 1e-12:
        return 0.0 if x < e0 else 1.0
    t = max(0.0, min(1.0, (x - e0) / denom))
    return t * t * (3.0 - 2.0 * t)


def heading_deg(dx, dz):
    """OmegaSim heading: 0=North(-Z), 90=East(+X), 180=South(+Z), 270=West(-X)."""
    h = math.degrees(math.atan2(dx, -dz)) % 360.0
    return round(h, 2)


def make_value_noise_2d(xx, zz, period_m, seed):
    """Vectorized smooth 2D quintic value noise on world meters."""
    rng = np.random.default_rng(seed)
    n_cells = int(math.ceil(SIZE_M / period_m)) + 4
    grid_vals = rng.uniform(-1.0, 1.0, size=(n_cells, n_cells)).astype(np.float32)

    u = (xx + HALF_M) / period_m + 1.0
    v = (zz + HALF_M) / period_m + 1.0
    iu = np.floor(u).astype(np.int32)
    iv = np.floor(v).astype(np.int32)
    fu = u - iu
    fv = v - iv

    su = fu * fu * fu * (fu * (fu * 6.0 - 15.0) + 10.0)
    sv = fv * fv * fv * (fv * (fv * 6.0 - 15.0) + 10.0)

    c00 = grid_vals[iv, iu]
    c10 = grid_vals[iv, iu + 1]
    c01 = grid_vals[iv + 1, iu]
    c11 = grid_vals[iv + 1, iu + 1]

    nx0 = c00 * (1.0 - su) + c10 * su
    nx1 = c01 * (1.0 - su) + c11 * su
    return (nx0 * (1.0 - sv) + nx1 * sv).astype(np.float64)


def fbm_2d(xx, zz, base_period=900.0, octaves=5, seed=101):
    total = np.zeros_like(xx, dtype=np.float64)
    amp = 1.0
    norm = 0.0
    per = base_period
    for o in range(octaves):
        total += amp * make_value_noise_2d(xx, zz, per, seed + o * 97)
        norm += amp
        amp *= 0.5
        per *= 0.5
    return total / norm


def sample_grid(arr, x, z):
    """Bilinear sample on GRID x GRID array indexed [iz, ix]."""
    fx = np.clip((x + HALF_M) / STEP_M, 0.0, GRID - 1.0001)
    fz = np.clip((z + HALF_M) / STEP_M, 0.0, GRID - 1.0001)
    ix = np.floor(fx).astype(np.int32)
    iz = np.floor(fz).astype(np.int32)
    tx = fx - ix
    tz = fz - iz
    v00 = arr[iz, ix]
    v10 = arr[iz, ix + 1]
    v01 = arr[iz + 1, ix]
    v11 = arr[iz + 1, ix + 1]
    return (v00 * (1.0 - tx) + v10 * tx) * (1.0 - tz) + (v01 * (1.0 - tx) + v11 * tx) * tz


def catmull_rom_2d(ctrl_pts, closed=False, samples_per_seg=24, alpha=0.5):
    """Centripetal Catmull-Rom spline in 2D (no cusps or loops on tight hairpins)."""
    pts = np.asarray(ctrl_pts, dtype=np.float64)
    n = len(pts)
    if n < 2:
        return pts.copy()
    if n == 2:
        t = np.linspace(0.0, 1.0, max(2, samples_per_seg))[:, None]
        return pts[0] * (1.0 - t) + pts[1] * t

    if closed:
        if np.hypot(*(pts[-1] - pts[0])) < 1e-3:
            pts = pts[:-1]
            n = len(pts)
        ext = np.vstack([pts[-1:], pts, pts[:2]])
        seg_count = n
    else:
        p_start = 2.0 * pts[0] - pts[1]
        p_end = 2.0 * pts[-1] - pts[-2]
        ext = np.vstack([p_start[None, :], pts, p_end[None, :]])
        seg_count = n - 1

    out = []
    for i in range(seg_count):
        p0, p1, p2, p3 = ext[i], ext[i + 1], ext[i + 2], ext[i + 3]

        def tj(ti, pa, pb):
            d = math.hypot(pb[0] - pa[0], pb[1] - pa[1])
            return ti + max(d, 1e-4) ** alpha

        t0 = 0.0
        t1 = tj(t0, p0, p1)
        t2 = tj(t1, p1, p2)
        t3 = tj(t2, p2, p3)

        ts = np.linspace(t1, t2, samples_per_seg, endpoint=(not closed and i == seg_count - 1))
        for t in ts:
            A1 = (t1 - t) / (t1 - t0) * p0 + (t - t0) / (t1 - t0) * p1
            A2 = (t2 - t) / (t2 - t1) * p1 + (t - t1) / (t2 - t1) * p2
            A3 = (t3 - t) / (t3 - t2) * p2 + (t - t2) / (t3 - t2) * p3
            B1 = (t2 - t) / (t2 - t0) * A1 + (t - t0) / (t2 - t0) * A2
            B2 = (t3 - t) / (t3 - t1) * A2 + (t - t1) / (t3 - t1) * A3
            C = (t2 - t) / (t2 - t1) * B1 + (t - t1) / (t2 - t1) * B2
            out.append(C)
    return np.asarray(out, dtype=np.float64)


def resample_polyline_2d(pts, step_m=6.0, closed=False):
    """Resample 2D polyline to uniform arc-length spacing."""
    pts = np.asarray(pts, dtype=np.float64)
    work = np.vstack([pts, pts[0:1]]) if closed else pts
    diffs = np.diff(work, axis=0)
    seg_lens = np.hypot(diffs[:, 0], diffs[:, 1])
    keep = np.concatenate([[True], seg_lens > 1e-5])
    work = work[keep]
    diffs = np.diff(work, axis=0)
    seg_lens = np.hypot(diffs[:, 0], diffs[:, 1])
    cum = np.concatenate([[0.0], np.cumsum(seg_lens)])
    total = cum[-1]
    if total < 1e-3:
        return pts[:1].copy()

    n_steps = max(4, int(round(total / step_m)))
    if closed:
        s_new = np.linspace(0.0, total, n_steps, endpoint=False)
    else:
        s_new = np.linspace(0.0, total, n_steps + 1, endpoint=True)

    x_new = np.interp(s_new, cum, work[:, 0])
    z_new = np.interp(s_new, cum, work[:, 1])
    return np.column_stack([x_new, z_new])


def polyline_length_2d(pts, closed=False):
    pts = np.asarray(pts, dtype=np.float64)
    if len(pts) < 2:
        return 0.0
    work = np.vstack([pts, pts[0:1]]) if closed else pts
    d = np.diff(work, axis=0)
    return float(np.sum(np.hypot(d[:, 0], d[:, 1])))


def make_circle_2d(cx, cz, radius, n_pts=48, ccw=True, start_angle=0.0):
    """Generate circle in XZ (+X East, +Z South). Decreasing angle = European CCW roundabout!"""
    if ccw:
        angles = start_angle - np.linspace(0.0, 2.0 * math.pi, n_pts, endpoint=False)
    else:
        angles = start_angle + np.linspace(0.0, 2.0 * math.pi, n_pts, endpoint=False)
    return np.column_stack([cx + radius * np.cos(angles), cz + radius * np.sin(angles)])


def offset_polyline_right_2d(pts, offset_m, closed=False):
    """Offset 2D polyline to RIGHT of travel direction (+X East, +Z South -> right = (-Tz, Tx))."""
    pts = np.asarray(pts, dtype=np.float64)
    n = len(pts)
    tang = np.zeros_like(pts)
    if closed:
        prev_p = np.roll(pts, 1, axis=0)
        next_p = np.roll(pts, -1, axis=0)
        tang = next_p - prev_p
    else:
        tang[0] = pts[1] - pts[0]
        tang[-1] = pts[-1] - pts[-2]
        if n > 2:
            tang[1:-1] = pts[2:] - pts[:-2]
    lens = np.maximum(np.hypot(tang[:, 0], tang[:, 1]), 1e-6)
    tx = tang[:, 0] / lens
    tz = tang[:, 1] / lens
    rx = -tz
    rz = tx
    return np.column_stack([pts[:, 0] + rx * offset_m, pts[:, 1] + rz * offset_m])


def smooth_polyline_2d(pts, closed=False, iterations=2, weight=0.25, lock_ends=True):
    p = pts.astype(np.float64, copy=True)
    n = len(p)
    if n < 3:
        return p
    for _ in range(iterations):
        if closed:
            avg = 0.5 * (np.roll(p, 1, axis=0) + np.roll(p, -1, axis=0))
            p = (1.0 - weight) * p + weight * avg
        else:
            avg = 0.5 * (p[:-2] + p[2:])
            p[1:-1] = (1.0 - weight) * p[1:-1] + weight * avg
            if not lock_ends:
                p[0] = 0.75 * p[0] + 0.25 * p[1]
                p[-1] = 0.75 * p[-1] + 0.25 * p[-2]
    return p


def curvature_downsample_3d(pts_xyz, closed=False, min_step=6.5, max_step=22.0, angle_thresh_deg=3.5):
    """Downsample dense 3D polyline while preserving curve fidelity and compact JSON size."""
    pts = np.asarray(pts_xyz, dtype=np.float64)
    n = len(pts)
    if n <= 4:
        return pts
    selected = [0]
    last_idx = 0
    for i in range(1, n - 1):
        seg_d = math.hypot(pts[i, 0] - pts[last_idx, 0], pts[i, 2] - pts[last_idx, 2])
        v1 = pts[i] - pts[last_idx]
        v2 = pts[i + 1] - pts[i]
        l1 = math.hypot(v1[0], v1[2])
        l2 = math.hypot(v2[0], v2[2])
        ang = 0.0
        if l1 > 1e-4 and l2 > 1e-4:
            dot = max(-1.0, min(1.0, (v1[0] * v2[0] + v1[2] * v2[2]) / (l1 * l2)))
            ang = math.degrees(math.acos(dot))
        dy_change = abs((pts[i, 1] - pts[last_idx, 1]) - (pts[i + 1, 1] - pts[i, 1]) * (l1 / max(l2, 1e-4)))
        if seg_d >= max_step or (seg_d >= min_step and (ang >= angle_thresh_deg or dy_change >= 0.40)):
            selected.append(i)
            last_idx = i
    if not closed:
        if selected[-1] != n - 1:
            if math.hypot(pts[-1, 0] - pts[selected[-1], 0], pts[-1, 2] - pts[selected[-1], 2]) < 2.0 and len(selected) > 2:
                selected[-1] = n - 1
            else:
                selected.append(n - 1)
    else:
        if math.hypot(pts[0, 0] - pts[selected[-1], 0], pts[0, 2] - pts[selected[-1], 2]) < 3.0 and len(selected) > 4:
            selected.pop()
    return pts[selected]


def smooth_and_limit_profile(pts_xz, y_raw, max_grade, closed=False,
                             smooth_iters=14, pinned_indices=None):
    """Smooth elevation profile and enforce STRICT max longitudinal grade via forward/backward projection."""
    y = np.asarray(y_raw, dtype=np.float64).copy()
    n = len(y)
    if n < 2:
        return y

    pins = {}
    if pinned_indices:
        for idx, val in pinned_indices.items():
            pins[idx] = float(val)
            y[idx] = float(val)

    if closed:
        nxt = np.roll(pts_xz, -1, axis=0)
        ds = np.maximum(np.hypot(nxt[:, 0] - pts_xz[:, 0], nxt[:, 1] - pts_xz[:, 1]), 0.5)
    else:
        d = np.diff(pts_xz, axis=0)
        ds = np.maximum(np.hypot(d[:, 0], d[:, 1]), 0.5)

    for _ in range(smooth_iters):
        if closed:
            y = 0.25 * np.roll(y, 1) + 0.5 * y + 0.25 * np.roll(y, -1)
        else:
            y_new = y.copy()
            y_new[1:-1] = 0.25 * y[:-2] + 0.5 * y[1:-1] + 0.25 * y[2:]
            y = y_new
        for idx, val in pins.items():
            y[idx] = val

    # Exact O(N) forward/backward Lipschitz projection guarantees |dy|/ds <= limit everywhere!
    limit = max_grade * 0.94
    for _ in range(8):
        if closed:
            for i in range(n):
                j = (i + 1) % n
                if j not in pins:
                    md = limit * ds[i]
                    if y[j] > y[i] + md:
                        y[j] = y[i] + md
                    elif y[j] < y[i] - md:
                        y[j] = y[i] - md
            for i in range(n - 1, -1, -1):
                j = (i + 1) % n
                if i not in pins:
                    md = limit * ds[i]
                    if y[i] > y[j] + md:
                        y[i] = y[j] + md
                    elif y[i] < y[j] - md:
                        y[i] = y[j] - md
        else:
            for i in range(n - 1):
                j = i + 1
                if j not in pins:
                    md = limit * ds[i]
                    if y[j] > y[i] + md:
                        y[j] = y[i] + md
                    elif y[j] < y[i] - md:
                        y[j] = y[i] - md
            for i in range(n - 2, -1, -1):
                j = i + 1
                if i not in pins:
                    md = limit * ds[i]
                    if y[i] > y[j] + md:
                        y[i] = y[j] + md
                    elif y[i] < y[j] - md:
                        y[i] = y[j] - md

    # Gentle polish + final clamp so transitions are C1 smooth AND strictly <= max_grade
    for _ in range(3):
        if closed:
            y = 0.2 * np.roll(y, 1) + 0.6 * y + 0.2 * np.roll(y, -1)
        else:
            y_new = y.copy()
            y_new[1:-1] = 0.2 * y[:-2] + 0.6 * y[1:-1] + 0.2 * y[2:]
            y = y_new
        for idx, val in pins.items():
            y[idx] = val

    limit2 = max_grade * 0.96
    for _ in range(4):
        if closed:
            for i in range(n):
                j = (i + 1) % n
                if j not in pins:
                    md = limit2 * ds[i]
                    y[j] = max(y[i] - md, min(y[i] + md, y[j]))
            for i in range(n - 1, -1, -1):
                j = (i + 1) % n
                if i not in pins:
                    md = limit2 * ds[i]
                    y[i] = max(y[j] - md, min(y[j] + md, y[i]))
        else:
            for i in range(n - 1):
                j = i + 1
                if j not in pins:
                    md = limit2 * ds[i]
                    y[j] = max(y[i] - md, min(y[i] + md, y[j]))
            for i in range(n - 2, -1, -1):
                j = i + 1
                if i not in pins:
                    md = limit2 * ds[i]
                    y[i] = max(y[j] - md, min(y[j] + md, y[i]))

    return y


# ---------------------------------------------------------------------------
# 3. Coastline, Stream & Base Macro-Topography Generator
# ---------------------------------------------------------------------------
def build_stream_centerline():
    """Organic meandering Torrente Pini mountain creek flowing from N valley into South Bay."""
    ctrl = [
        (-95.0, -1520.0),
        (-185.0, -1260.0),
        (-145.0, -980.0),
        (-245.0, -640.0),   # Stone Arch Bridge crosses right here!
        (-330.0, -400.0),
        (-275.0, -245.0),   # Via Centrale Valley Viaduct spans right here!
        (-320.0, -40.0),    # Enduro Riverbed Ford right here!
        (-375.0, +200.0),
        (-355.0, +480.0),   # Autostrada SW Viaduct spans right here!
        (-445.0, +730.0),
        (-480.0, +960.0),   # Empties into South Bay
    ]
    pts = catmull_rom_2d(ctrl, closed=False, samples_per_seg=18)
    return resample_polyline_2d(pts, step_m=8.0, closed=False)


def rasterize_polyline_dist(pts_xz, pad_m, closed=False):
    """Return distance field (capped at pad_m + 1) and closest segment parameter t_global in [0,1]."""
    dist = np.full((GRID, GRID), pad_m + 1.0, dtype=np.float32)
    t_map = np.full((GRID, GRID), -1.0, dtype=np.float32)
    n = len(pts_xz)
    seg_n = n if closed else n - 1
    for i in range(seg_n):
        p0 = pts_xz[i]
        p1 = pts_xz[(i + 1) % n]
        minx = max(0, int(math.floor((min(p0[0], p1[0]) - pad_m + HALF_M) / STEP_M)))
        maxx = min(GRID - 1, int(math.ceil((max(p0[0], p1[0]) + pad_m + HALF_M) / STEP_M)))
        minz = max(0, int(math.floor((min(p0[1], p1[1]) - pad_m + HALF_M) / STEP_M)))
        maxz = min(GRID - 1, int(math.ceil((max(p0[1], p1[1]) + pad_m + HALF_M) / STEP_M)))
        if minx > maxx or minz > maxz:
            continue

        xs = -HALF_M + np.arange(minx, maxx + 1, dtype=np.float64) * STEP_M
        zs = -HALF_M + np.arange(minz, maxz + 1, dtype=np.float64) * STEP_M
        gx, gz = np.meshgrid(xs, zs)

        vx = p1[0] - p0[0]
        vz = p1[1] - p0[1]
        v2 = vx * vx + vz * vz
        if v2 < 1e-6:
            proj = np.zeros_like(gx)
        else:
            proj = np.clip(((gx - p0[0]) * vx + (gz - p0[1]) * vz) / v2, 0.0, 1.0)
        cx = p0[0] + proj * vx
        cz = p0[1] + proj * vz
        d = np.hypot(gx - cx, gz - cz).astype(np.float32)

        sub = dist[minz:maxz + 1, minx:maxx + 1]
        mask = d < sub
        if np.any(mask):
            sub[mask] = d[mask]
            dist[minz:maxz + 1, minx:maxx + 1] = sub
            sub_t = t_map[minz:maxz + 1, minx:maxx + 1]
            sub_t[mask] = ((i + proj[mask]) / max(seg_n, 1)).astype(np.float32)
            t_map[minz:maxz + 1, minx:maxx + 1] = sub_t
    return dist, t_map


def build_base_terrain(xx, zz, stream_pts):
    """Build Mediterranean-Alpine macro-topography, coastlines, deep ocean (-24m), bay, island & plateaus."""
    n_macro = fbm_2d(xx, zz, base_period=1150.0, octaves=4, seed=1001)
    n_med = fbm_2d(xx, zz, base_period=410.0, octaves=4, seed=2002)
    n_fine = fbm_2d(xx, zz, base_period=125.0, octaves=3, seed=3003)

    # --- 1. Signed Land/Ocean Distance Function (positive = land, negative = ocean) ---
    south_base = (
        1305.0
        - 385.0 * np.exp(-((xx + 485.0) / 435.0) ** 2)   # Baia di Corsa indentation up to z ~ +920
        + 85.0 * np.exp(-((xx - 470.0) / 430.0) ** 2)    # Porto Corsa Harbor Peninsula
        - 85.0 * np.exp(-((xx - 520.0) / 140.0) ** 2)    # Sheltered Marina Cove
        - 165.0 * smoothstep(840.0, 1620.0, xx)          # SE coastline sweep
        + 40.0 * n_macro + 15.0 * n_med
    )

    east_base = (
        1790.0
        - 90.0 * smoothstep(-800.0, 480.0, zz)
        - 520.0 * smoothstep(480.0, 1340.0, zz)
        + 34.0 * n_macro + 14.0 * n_med
    )

    d_south = south_base - zz
    d_east = east_base - xx
    k = 185.0
    h_k = np.clip(0.5 + 0.5 * (d_east - d_south) / k, 0.0, 1.0)
    land_dist = (d_east * (1.0 - h_k) + d_south * h_k) - k * h_k * (1.0 - h_k)

    # Porto Corsa Harbor Mole / Breakwater (ONLY apply inside local pad so ocean stays deep!)
    mole_pts = np.array([
        [435.0, 1225.0], [545.0, 1265.0], [665.0, 1335.0], [740.0, 1342.0], [630.0, 1285.0]
    ])
    mole_dist, _ = rasterize_polyline_dist(mole_pts, pad_m=75.0, closed=False)
    mole_local = mole_dist < 74.0
    mole_land = 34.0 - mole_dist
    land_dist = np.where(mole_local, np.maximum(land_dist, mole_land), land_dist)

    # Offshore Lighthouse Island "Isola del Faro" centered (-480, +1590)
    dx_i = (xx + 480.0) / 240.0
    dz_i = (zz - 1590.0) / 188.0
    r_island = np.hypot(dx_i, dz_i) + 0.08 * n_med
    island_dist = (1.0 - r_island) * 210.0
    land_dist = np.maximum(land_dist, island_dist)

    # --- 2. Ocean Bathymetry (-24..0 m) ---
    sea_mask = land_dist < 0.0
    sea_depth = (
        -22.5 * smoothstep(0.0, 440.0, -land_dist)
        - 1.8 * smoothstep(0.0, 55.0, -land_dist)
        + 0.9 * n_med * smoothstep(25.0, 260.0, -land_dist)
    )
    sea_depth = np.clip(sea_depth, -24.0, -0.08)

    # --- 3. Natural Land Elevation & Biomes ---
    # Gentle coastal rise inland (+4..+28 m base)
    coastal_rise = (
        4.0
        + 12.0 * smoothstep(0.0, 320.0, land_dist)
        + 14.0 * smoothstep(320.0, 1250.0, land_dist)
    )
    # Keep Porto Corsa Marina waterfront gently sloped (+3..+11 m)
    marina_low = np.exp(-((xx - 480.0) / 380.0) ** 2 - ((zz - 1200.0) / 185.0) ** 2)
    coastal_rise -= 6.5 * marina_low

    # Isola del Faro domed headland (+8..+24 m)
    island_h = 22.0 * np.exp(-((xx + 480.0) / 160.0) ** 2 - ((zz - 1590.0) / 128.0) ** 2) + 3.2
    island_mask = smoothstep(-25.0, 38.0, island_dist)

    # A. Passo Alto Maritime Alps Massif (NW, Summit at (-1140, -1120) -> ~+291 m!)
    d_pa = np.hypot((xx + 1140.0) / 760.0, (zz + 1120.0) / 680.0)
    passo_main = 252.0 * np.exp(-(d_pa ** 1.92))
    passo_shoulder_w = 88.0 * np.exp(-((xx + 1360.0) / 470.0) ** 2 - ((zz + 540.0) / 440.0) ** 2)
    passo_ridge_ne = 78.0 * np.exp(-((xx + 620.0) / 420.0) ** 2 - ((zz + 1340.0) / 300.0) ** 2)

    # B. Monte Pini Massif (NE-North, centered (+660, -1240), peak ~+168 m)
    monte_pini = (
        122.0 * np.exp(-((xx - 660.0) / 520.0) ** 2 - ((zz + 1240.0) / 410.0) ** 2)
        + 46.0 * np.exp(-((xx - 1020.0) / 390.0) ** 2 - ((zz + 1020.0) / 320.0) ** 2)
    )

    # C. Valle Pini Valley Bench (Center-North, ~+55..+95 m)
    valle_bench = 44.0 * np.exp(-((xx - 110.0) / 640.0) ** 2 - ((zz + 700.0) / 500.0) ** 2)

    # D. Porto Corsa Old Town Hill ("Borgo Antico", (+525, +875) -> +32 m)
    oldtown_hill = 19.0 * np.exp(-((xx - 525.0) / 260.0) ** 2 - ((zz - 875.0) / 155.0) ** 2)

    # E. Vineyard & Olive Rolling Hills (Center-SE, +26..+58 m)
    vineyard_hills = (
        22.0 * np.exp(-((xx - 310.0) / 440.0) ** 2 - ((zz - 330.0) / 290.0) ** 2)
        + 14.0 * np.exp(-((xx - 640.0) / 290.0) ** 2 - ((zz - 520.0) / 230.0) ** 2)
    )

    # F. Dune & Dirt Park (SW, x ~ -1500..-840, z ~ +460..+1160, +16..+36 m rolling golden dunes!)
    dune_env = np.exp(-((xx + 1175.0) / 395.0) ** 2 - ((zz - 785.0) / 345.0) ** 2)
    dune_ripples = (7.5 * n_med + 3.2 * n_fine) * dune_env
    dune_base = 12.0 * dune_env + dune_ripples

    # G. Natural Alpine Border Cliffs along FAR North (z < -1730) and FAR West (x < -1760)
    # Note: smoothstep(edge0, edge1, x) with edge0 > edge1 ramps cleanly from 0 -> 1 toward the border!
    cliff_north = 155.0 * smoothstep(-1710.0, -1965.0, zz) * (0.76 + 0.24 * np.abs(n_macro))
    cliff_west = (
        160.0
        * smoothstep(-1745.0, -1975.0, xx)
        * smoothstep(1150.0, 220.0, zz)
        * (0.76 + 0.24 * np.abs(n_macro))
    )

    # Mountain ribs right over the 2 Autostrada North Tunnels so they genuinely pierce tall ridges!
    tunnel_nw_ridge = 72.0 * np.exp(-((xx + 890.0) / 330.0) ** 2 - ((zz + 1650.0) / 165.0) ** 2)
    tunnel_ne_ridge = 68.0 * np.exp(-((xx - 520.0) / 330.0) ** 2 - ((zz + 1570.0) / 170.0) ** 2)

    # H. Natural Organic Relief Noise
    mountain_weight = smoothstep(25.0, 145.0, passo_main + monte_pini + cliff_north + cliff_west)
    terrain_noise = (11.0 * n_macro + 5.2 * n_med + 1.8 * n_fine) * (0.30 + 1.05 * mountain_weight)

    land_h = (
        coastal_rise
        + passo_main
        + passo_shoulder_w
        + passo_ridge_ne
        + monte_pini
        + valle_bench
        + oldtown_hill
        + vineyard_hills
        + dune_base
        + cliff_north
        + cliff_west
        + tunnel_nw_ridge
        + tunnel_ne_ridge
        + terrain_noise
    )

    # Blend Isola del Faro cleanly
    land_h = land_h * (1.0 - island_mask) + (island_h + 2.0 * n_fine) * island_mask

    # Taper shoreline cleanly down to 0 m
    shore_taper = smoothstep(0.0, 72.0, land_dist)
    H = np.where(sea_mask, sea_depth, land_h * shore_taper)

    # --- 4. Carve Torrente Pini Mountain Stream Valley ---
    stream_d, stream_t = rasterize_polyline_dist(stream_pts, pad_m=145.0, closed=False)
    stream_local = stream_d < 144.0
    gorge_depth = (
        11.0
        + 12.0 * np.exp(-((stream_t - 0.34) / 0.12) ** 2)   # Stone Arch Bridge gorge
        + 13.0 * np.exp(-((stream_t - 0.78) / 0.11) ** 2)   # Autostrada SW Viaduct gorge
    )
    gorge_depth *= smoothstep(0.0, 0.08, stream_t) * smoothstep(1.0, 0.90, stream_t)
    gorge_cut = np.where(stream_local, gorge_depth * (1.0 - smoothstep(10.0, 120.0, stream_d)), 0.0)
    H = np.where(~sea_mask, np.maximum(H - gorge_cut, 2.2 * smoothstep(0.0, 35.0, land_dist)), H)

    # Carve SE Coastal Ravine beneath Autostrada Viadotto Orientale near (+1345, +635)
    ravine_pts = np.array([[1100.0, 490.0], [1335.0, 635.0], [1565.0, 770.0]])
    rav_d, _ = rasterize_polyline_dist(ravine_pts, pad_m=130.0, closed=False)
    rav_cut = np.where(rav_d < 129.0, 13.0 * (1.0 - smoothstep(16.0, 110.0, rav_d)), 0.0)
    H = np.where(~sea_mask, np.maximum(H - rav_cut, 2.8 * smoothstep(0.0, 40.0, land_dist)), H)

    # --- 5. Level Aerodromo Corsa & Club Track Plateau (EXACT flat yM = 18.0 m) ---
    # Runway axis: (+960, +420) -> (+1420, -630) (exact 1,146 m!)
    rx0, rz0 = 1190.0, -105.0
    dx_r = 1420.0 - 960.0
    dz_r = -630.0 - 420.0
    rl = math.hypot(dx_r, dz_r)
    ux, uz = dx_r / rl, dz_r / rl   # along runway (NNE)
    px, pz = -uz, ux                # right of runway (ESE)

    rel_x = xx - rx0
    rel_z = zz - rz0
    along = rel_x * ux + rel_z * uz
    across = rel_x * px + rel_z * pz

    m_runway = (1.0 - smoothstep(595.0, 760.0, np.abs(along))) * (1.0 - smoothstep(125.0, 275.0, np.abs(across + 35.0)))
    m_club = (1.0 - smoothstep(285.0, 445.0, np.abs(along + 45.0))) * (1.0 - smoothstep(185.0, 325.0, np.abs(across + 300.0)))
    aero_flat = np.clip(np.maximum(m_runway, m_club), 0.0, 1.0)
    H = np.where(~sea_mask, H * (1.0 - aero_flat) + 18.0 * aero_flat, H)

    # --- 6. Smooth MX Bowl Base (~+24 m) before Track Sculpting ---
    mx_d = np.hypot((xx + 1165.0) / 265.0, (zz - 755.0) / 245.0)
    mx_flat = 1.0 - smoothstep(0.72, 1.35, mx_d)
    H = np.where(~sea_mask, H * (1.0 - 0.72 * mx_flat) + (24.0 + 1.8 * n_fine) * (0.72 * mx_flat), H)

    # --- 7. Calibrate Passo Alto Summit to exact +290.5 m ---
    summit_r = np.hypot(xx + 1140.0, zz + 1120.0)
    cur_peak = float(sample_grid(H, -1140.0, -1120.0))
    target_peak = 290.8
    H += (target_peak - cur_peak) * np.exp(-(summit_r / 460.0) ** 2)

    # Keep harbor mole cleanly above sea (+3.2 m)
    H = np.where(mole_local & (mole_land > 0.0) & (~sea_mask), np.maximum(H, 3.2 * smoothstep(0.0, 14.0, mole_land)), H)

    # Clamp inside safe range (-24..+295 m)
    H = np.clip(H, -24.0, 295.0)
    return H, land_dist, stream_d, aero_flat


# ---------------------------------------------------------------------------
# 4. Rich Interconnected ~64-67 km Road Network Definitions
# ---------------------------------------------------------------------------
def build_road_definitions():
    """
    Two-tier interconnected Mediterranean-Alpine road network (~65 km total across all 7 physical surfaces):
      Tier 1: Autostrada Corsa (11.5 km, 2 tunnels, 2 viaducts), Roundabouts, Coastal Corniche & Bay Viaduct,
              Isola del Faro loop, Via Centrale, Passo Alto West Hairpins (7 switchbacks + Rock Gallery),
              Strada Panoramica East, Valle Pini Main WRC Gravel (Stone Arch Bridge), Aerodromo Runway/Taxiway/Club
      Tier 2: Multi-block Porto Corsa Harbor Town + Old Town Cobblestone + Harbor Mole, Bay Shore + Faro Causeway,
              3 Highway Overpasses + 6 Sliproad Interchanges, 5 Vineyard & Olive Country Lanes,
              Passo Alto North-West Ridge Loop, Passo Basso Canyon, Monte Pini Gravel Climb,
              3 Forest Enduro & Riverbed Trails, Sculpted Red-Clay MX Track & Golden Sand Dune Ring
    """
    roads = []

    def add_road(rid, name, kind, surf, width, lanes, closed, markings, ctrl_pts,
                 tier=1, bridge=False, tunnel=False, gallery=False, kerb=False,
                 bridge_spans=None, tunnel_spans=None, gallery_spans=None,
                 flat_y=None, grade_max=0.13, raw_pts=None, mx_sculpt=False,
                 pin_start=False, pin_end=False):
        if raw_pts is not None:
            dense = resample_polyline_2d(raw_pts, step_m=6.0, closed=closed)
        else:
            cr = catmull_rom_2d(ctrl_pts, closed=closed, samples_per_seg=24)
            dense = resample_polyline_2d(cr, step_m=6.0, closed=closed)
        roads.append({
            "id": rid,
            "name": name,
            "kind": kind,
            "surf": surf,
            "width": float(width),
            "lanes": int(lanes),
            "closed": bool(closed),
            "markings": markings,
            "tier": tier,
            "bridge": bool(bridge),
            "tunnel": bool(tunnel),
            "gallery": bool(gallery),
            "kerb": bool(kerb),
            "bridge_spans": bridge_spans or [],
            "tunnel_spans": tunnel_spans or [],
            "gallery_spans": gallery_spans or [],
            "flat_y": flat_y,
            "grade_max": grade_max,
            "mx_sculpt": mx_sculpt,
            "pin_start": pin_start,
            "pin_end": pin_end,
            "pts_xz": dense,
        })

    # =========================================================================
    # TIER 1: PRIMARY SPINE & LANDMARK CIRCUITS
    # =========================================================================

    # 1. AUTOSTRADA CORSA (2x2-Lane Outer Ring Highway, ~11.1 km, 2 Tunnels + 2 Viaducts!)
    auto_ctrl = [
        (760.0, 715.0),
        (460.0, 675.0),
        (140.0, 640.0),
        (-150.0, 565.0),
        (-360.0, 485.0),    # SW Valley Viaduct over Torrente Pini canyon
        (-700.0, 385.0),
        (-1120.0, 330.0),
        (-1510.0, 235.0),   # Dune SW interchange
        (-1700.0, -35.0),
        (-1705.0, -300.0),  # Passo Alto West interchange
        (-1745.0, -760.0),
        (-1705.0, -1240.0),
        (-1535.0, -1580.0),
        (-1210.0, -1660.0), # Tunnel NW West portal
        (-890.0, -1695.0),  # Tunnel NW interior
        (-560.0, -1675.0),  # Tunnel NW East portal
        (-190.0, -1655.0),  # Valle Pini North interchange
        (190.0, -1645.0),   # Tunnel NE West portal
        (520.0, -1600.0),   # Tunnel NE interior
        (860.0, -1515.0),   # Tunnel NE East portal
        (1285.0, -1330.0),
        (1575.0, -985.0),
        (1640.0, -560.0),   # Aerodromo East interchange
        (1690.0, -80.0),
        (1665.0, 355.0),
        (1485.0, 600.0),    # SE Coastal Ravine Viaduct start
        (1250.0, 725.0),    # SE Viaduct end
        (1000.0, 730.0),
    ]
    add_road(
        "autostrada_ring", "Autostrada Corsa (Ringautobahn)", "highway",
        SURF_ASPHALT_SMOOTH, 15.5, 4, True, "highway4", auto_ctrl,
        tier=1, bridge=True, tunnel=True, grade_max=0.075,
        bridge_spans=[
            {"id": "bridge_auto_sw", "kind": "viaduct", "p0": (-200.0, 545.0), "p1": (-540.0, 430.0), "clearance": 14.0, "arch": 4.5},
            {"id": "bridge_auto_se", "kind": "viaduct", "p0": (1495.0, 580.0), "p1": (1235.0, 725.0), "clearance": 13.0, "arch": 4.5},
        ],
        tunnel_spans=[
            {"id": "tunnel_auto_nw", "kind": "tunnel", "p0": (-1210.0, -1660.0), "p1": (-560.0, -1675.0), "height": 7.0, "overburden": 24.0},
            {"id": "tunnel_auto_ne", "kind": "tunnel", "p0": (190.0, -1645.0), "p1": (850.0, -1515.0), "height": 7.0, "overburden": 22.0},
        ],
    )

    # 2. ROUNDABOUTS (European CCW)
    rbt_piazza = make_circle_2d(480.0, 1045.0, 44.0, n_pts=48, ccw=True)
    add_road(
        "porto_piazza_rbt", "Piazza del Porto (Kreisel)", "city",
        SURF_ASPHALT_SMOOTH, 9.5, 2, True, "dashed2", None,
        tier=1, raw_pts=rbt_piazza, grade_max=0.04,
    )

    rbt_centrale = make_circle_2d(-60.0, 260.0, 48.0, n_pts=48, ccw=True)
    add_road(
        "central_roundabout", "Rotonda Centrale", "boulevard",
        SURF_ASPHALT_SMOOTH, 9.5, 2, True, "dashed2", None,
        tier=1, raw_pts=rbt_centrale, grade_max=0.04,
    )

    # 3. COASTAL CORNICHE & SOUTH BAY ARCH VIADUCT (~5.8 km, stays cleanly EAST of Aerodromo runway!)
    corniche_ctrl = [
        (-1495.0, 565.0),
        (-1525.0, 845.0),
        (-1460.0, 1115.0),
        (-1245.0, 1235.0),
        (-975.0, 1185.0),
        (-825.0, 1152.0),   # Bay Arch Viaduct West abutment
        (-480.0, 1148.0),   # Over South Bay & Faro Causeway (+20.5 m!)
        (-110.0, 1155.0),   # Bay Arch Viaduct East abutment
        (85.0, 1178.0),     # Porto Corsa West Marina entry
        (285.0, 1202.0),
        (480.0, 1210.0),    # Hub M1 Porto Corsa Marina
        (725.0, 1192.0),
        (930.0, 1135.0),    # Porto East Marina
        (1155.0, 1005.0),
        (1355.0, 825.0),
        (1495.0, 585.0),    # Passes UNDER Autostrada SE Viaduct!
        (1555.0, 270.0),
        (1560.0, -140.0),
        (1545.0, -560.0),   # East Cliffside NE junction (well east of runway x=1420!)
    ]
    add_road(
        "coastal_corniche", "Küsten-Corniche & Bucht-Viadukt", "boulevard",
        SURF_ASPHALT_SMOOTH, 9.5, 2, False, "dashed2", corniche_ctrl,
        tier=1, bridge=True, grade_max=0.09,
        bridge_spans=[
            {"id": "bridge_bay_viaduct", "kind": "viaduct", "p0": (-840.0, 1154.0), "p1": (-95.0, 1157.0), "clearance": 19.0, "arch": 8.5, "deck_peak": 20.5},
        ],
    )

    # 4. ISOLA DEL FARO ISLAND LOOP
    faro_loop_ctrl = [
        (-480.0, 1445.0),
        (-330.0, 1495.0),
        (-280.0, 1605.0),
        (-350.0, 1715.0),
        (-495.0, 1740.0),
        (-640.0, 1680.0),
        (-670.0, 1555.0),
        (-600.0, 1465.0),
    ]
    add_road(
        "faro_island_loop", "Isola del Faro Leuchtturm-Ring", "cobble",
        SURF_COBBLE, 7.2, 2, True, "cobble", faro_loop_ctrl,
        tier=1, grade_max=0.09,
    )

    # 5. VIA CENTRALE (Cross-Island Express: Central Roundabout <-> Valle Pini <-> West Pass)
    via_centrale_ctrl = [
        (-60.0, 212.0),     # North exit of Rotonda Centrale
        (-105.0, 55.0),
        (-130.0, -110.0),
        (-110.0, -245.0),   # Valle Pini South Junction
        (-275.0, -265.0),   # Crosses Torrente Pini on Valley Viaduct
        (-520.0, -255.0),
        (-810.0, -210.0),
        (-1140.0, -190.0),
        (-1465.0, -230.0),  # Passo Alto West Start Junction
    ]
    add_road(
        "via_centrale", "Via Centrale (Inselachse)", "boulevard",
        SURF_ASPHALT_SMOOTH, 9.5, 2, False, "dashed2", via_centrale_ctrl,
        tier=1, bridge=True, grade_max=0.11, pin_start=True,
        bridge_spans=[
            {"id": "bridge_centrale_valley", "kind": "viaduct", "p0": (-205.0, -258.0), "p1": (-395.0, -260.0), "clearance": 11.0, "arch": 3.5},
        ],
    )

    # 6. PASSO ALTO WEST HAIRPIN ASCENT (7 Dramatic Switchbacks + Steinschlag-Galerie -> Summit M3 +290 m, ~5.3 km!)
    passo_west_ctrl = [
        (-1465.0, -230.0),  # West Pass Junction
        (-1215.0, -255.0),
        (-975.0, -335.0),   # Hairpin 1 East
        (-1025.0, -445.0),  # Passo Basso branch point
        (-1330.0, -415.0),
        (-1545.0, -485.0),  # Hairpin 2 West
        (-1505.0, -595.0),
        (-1190.0, -560.0),
        (-915.0, -615.0),   # Hairpin 3 East
        (-945.0, -720.0),
        (-1265.0, -695.0),
        (-1535.0, -765.0),  # Hairpin 4 West
        (-1495.0, -865.0),
        (-1195.0, -830.0),
        (-925.0, -885.0),   # Hairpin 5 East
        (-960.0, -985.0),
        (-1265.0, -945.0),
        (-1475.0, -1010.0), # Hairpin 6 West (Steinschlag-Galerie rockface entry)
        (-1445.0, -1125.0), # Gallery along cliffside
        (-1315.0, -1210.0), # Hairpin 7 North-West overlook (Gallery exit)
        (-1140.0, -1120.0), # PASSO ALTO SUMMIT (Hub M3, +290 m!)
    ]
    add_road(
        "passo_west_touge", "Passo Alto West-Serpentinen", "touge",
        SURF_ASPHALT_WORN, 8.2, 2, False, "solid2", passo_west_ctrl,
        tier=1, gallery=True, grade_max=0.135, pin_start=True,
        gallery_spans=[
            {"id": "gallery_passo_alto", "kind": "gallery", "p0": (-1465.0, -1005.0), "p1": (-1315.0, -1210.0), "height": 6.4},
        ],
    )

    # 7. STRADA PANORAMICA EAST RIDGE DESCENT (Summit M3 -> North Pass -> Monte Pini Ridge -> East Cliffside NE, ~4.7 km!)
    # Sweeps cleanly NORTH of Aerodromo runway (z <= -760 before reaching x=1545) so zero runway crossing!
    passo_east_ctrl = [
        (-1140.0, -1120.0), # Summit M3 (+290 m)
        (-920.0, -1255.0),
        (-715.0, -1385.0),
        (-455.0, -1365.0),
        (-195.0, -1285.0),  # Valle Pini North Pass
        (140.0, -1305.0),
        (465.0, -1265.0),
        (785.0, -1175.0),
        (1080.0, -1035.0),
        (1345.0, -865.0),
        (1495.0, -735.0),   # Cleared safely north of runway tip (1420, -630)!
        (1545.0, -560.0),   # Joins Coastal Corniche East & Autostrada East Interchange!
    ]
    add_road(
        "passo_panoramica_est", "Strada Panoramica (Ostkamm)", "touge",
        SURF_ASPHALT_WORN, 8.0, 2, False, "solid2", passo_east_ctrl,
        tier=1, grade_max=0.13, pin_start=True, pin_end=True,
    )

    # 8. VALLE PINI MAIN WRC GRAVEL RALLY LOOP (~5.8 km, Stone Arch Bridge over Torrente Pini!)
    valle_rally_ctrl = [
        (-100.0, -320.0),   # Hub M4 Valle Pini Rallye-Start
        (-335.0, -390.0),
        (-455.0, -540.0),
        (-320.0, -635.0),   # Stone Arch Bridge West
        (-170.0, -650.0),   # Stone Arch Bridge East
        (-45.0, -745.0),
        (-155.0, -885.0),
        (-375.0, -985.0),
        (-415.0, -1165.0),
        (-195.0, -1265.0),  # North Pass link
        (115.0, -1205.0),
        (395.0, -1115.0),
        (655.0, -955.0),
        (705.0, -740.0),
        (525.0, -610.0),
        (595.0, -430.0),
        (430.0, -310.0),
        (165.0, -295.0),
    ]
    add_road(
        "valle_rally_main", "Valle Pini WRC Schotter-Etappe", "rally",
        SURF_GRAVEL, 7.2, 2, True, "none", valle_rally_ctrl,
        tier=1, bridge=True, grade_max=0.16,
        bridge_spans=[
            {"id": "bridge_valle_stone", "kind": "arch_stone", "p0": (-315.0, -636.0), "p1": (-175.0, -650.0), "clearance": 9.5, "arch": 3.5},
        ],
    )

    # 9. AERODROMO CORSA: 1.15 km CONCRETE RUNWAY + TAXIWAY + 1.65 km TECHNICAL CLUB CIRCUIT (Flat y = 18.0 m!)
    runway_pts = np.array([[960.0, 420.0], [1420.0, -630.0]])  # Exact 1,146.3 m!
    add_road(
        "aero_runway", "Aerodromo Corsa Startbahn (1.15 km)", "runway",
        SURF_CONCRETE, 28.0, 2, False, "runway", None,
        tier=1, raw_pts=runway_pts, flat_y=18.0, grade_max=0.01,
    )

    taxi_ctrl = [
        (960.0, 420.0),
        (895.0, 385.0),
        (1020.0, 95.0),
        (1145.0, -195.0),   # Right beside Hub M2 Paddock
        (1275.0, -495.0),
        (1345.0, -600.0),
        (1420.0, -630.0),
    ]
    add_road(
        "aero_taxiway", "Aerodromo Taxiway & Paddock-Apron", "runway",
        SURF_CONCRETE, 14.0, 2, False, "none", taxi_ctrl,
        tier=1, flat_y=18.0, grade_max=0.01,
    )

    # Technical Club-Circuit & Drift-Track (cleanly west of taxiway!)
    club_ctrl = [
        (895.0, 155.0),     # Pit straight south
        (985.0, -55.0),     # Pit straight north (Hub M2!)
        (1050.0, -225.0),   # Turn 1 fast entry
        (980.0, -345.0),    # Turn 2 technical hairpin
        (850.0, -320.0),    # Back Esses
        (785.0, -190.0),
        (870.0, -120.0),    # Drift Bowl Inner Apex
        (755.0, -20.0),     # Double-Apex Sweeper
        (660.0, 65.0),      # West Hairpin
        (715.0, 205.0),     # South Chicane
        (825.0, 225.0),
    ]
    add_road(
        "aero_club_circuit", "Aerodromo Club-Circuit & Drift-Track", "club",
        SURF_ASPHALT_SMOOTH, 11.0, 2, True, "kerb", club_ctrl,
        tier=1, kerb=True, flat_y=18.0, grade_max=0.02,
    )

    # =========================================================================
    # TIER 2: PORTO CORSA MULTI-BLOCK TOWN, OVERPASSES, INTERCHANGES, VINEYARDS,
    #         ALPINE SPUR, CANYON, UPPER GRAVEL, 3 ENDURO TRAILS, MX & DUNES
    # =========================================================================

    # 10. PORTO CORSA MULTI-BLOCK HARBOR TOWN GRID (4 EW Avenues, 5 NS Streets, Old Town Cobble, Harbor Mole)
    add_road(
        "porto_corso_w", "Corso Garibaldi West", "city",
        SURF_ASPHALT_SMOOTH, 9.0, 2, False, "dashed2",
        [(130.0, 1055.0), (280.0, 1050.0), (436.0, 1045.0)],
        tier=2, grade_max=0.09, pin_end=True,
    )
    add_road(
        "porto_corso_e", "Corso Garibaldi Ost", "city",
        SURF_ASPHALT_SMOOTH, 9.0, 2, False, "dashed2",
        [(524.0, 1045.0), (695.0, 1040.0), (885.0, 1025.0), (985.0, 1095.0)],
        tier=2, grade_max=0.09, pin_start=True, pin_end=True,
    )
    add_road(
        "porto_via_mercanti", "Via dei Mercanti (Mittelachse)", "city",
        SURF_ASPHALT_SMOOTH, 8.0, 2, False, "dashed2",
        [(145.0, 955.0), (315.0, 945.0), (480.0, 935.0), (680.0, 940.0), (875.0, 945.0)],
        tier=2, grade_max=0.10,
    )
    add_road(
        "porto_via_alta", "Via Panoramica Nord", "city",
        SURF_ASPHALT_SMOOTH, 8.6, 2, False, "dashed2",
        [(155.0, 855.0), (325.0, 830.0), (480.0, 825.0), (675.0, 830.0), (865.0, 855.0), (1075.0, 965.0)],
        tier=2, grade_max=0.10, pin_end=True,
    )
    add_road(
        "porto_st_west", "Via Occidentale", "city",
        SURF_ASPHALT_SMOOTH, 8.2, 2, False, "dashed2",
        [(155.0, 855.0), (145.0, 955.0), (135.0, 1055.0), (150.0, 1185.0)],
        tier=2, grade_max=0.10, pin_end=True,
    )
    add_road(
        "porto_st_midw", "Via San Giorgio", "city",
        SURF_ASPHALT_SMOOTH, 7.8, 2, False, "dashed2",
        [(315.0, 830.0), (315.0, 945.0), (310.0, 1050.0), (310.0, 1202.0)],
        tier=2, grade_max=0.10, pin_end=True,
    )
    add_road(
        "porto_via_porto_s", "Via del Porto (Marina-Achse)", "city",
        SURF_ASPHALT_SMOOTH, 9.2, 2, False, "dashed2",
        [(480.0, 1089.0), (480.0, 1150.0), (480.0, 1210.0)],
        tier=2, grade_max=0.09, pin_start=True, pin_end=True,
    )
    add_road(
        "porto_via_porto_n", "Via del Porto Nord & Überführung", "city",
        SURF_ASPHALT_SMOOTH, 9.0, 2, False, "dashed2",
        [(480.0, 1001.0), (480.0, 825.0), (475.0, 675.0), (465.0, 510.0)],
        tier=2, bridge=True, grade_max=0.115, pin_start=True,
        bridge_spans=[
            {"id": "bridge_overpass_porto", "kind": "overpass", "p0": (479.0, 800.0), "p1": (469.0, 550.0), "clearance": 8.5, "arch": 8.5},
        ],
    )
    add_road(
        "porto_st_est1", "Via San Marco", "city",
        SURF_ASPHALT_SMOOTH, 8.0, 2, False, "dashed2",
        [(675.0, 830.0), (680.0, 940.0), (685.0, 1040.0), (695.0, 1195.0)],
        tier=2, grade_max=0.10, pin_end=True,
    )
    add_road(
        "porto_st_est2", "Via Levante", "city",
        SURF_ASPHALT_SMOOTH, 8.0, 2, False, "dashed2",
        [(865.0, 855.0), (875.0, 945.0), (885.0, 1025.0), (890.0, 1148.0)],
        tier=2, grade_max=0.10, pin_end=True,
    )

    # Borgo Antico Cobblestone Old Town Loop + Inner Cobble Switchback Alley
    oldtown_ctrl = [
        (345.0, 975.0),
        (320.0, 880.0),
        (415.0, 785.0),
        (560.0, 770.0),
        (710.0, 815.0),
        (765.0, 915.0),
        (680.0, 995.0),
        (540.0, 980.0),
        (425.0, 1005.0),
    ]
    add_road(
        "porto_oldtown_cobble", "Borgo Antico (Altstadt-Kopfstein)", "cobble",
        SURF_COBBLE, 6.8, 2, True, "cobble", oldtown_ctrl,
        tier=2, grade_max=0.115,
    )
    add_road(
        "porto_oldtown_alley", "Vicolo del Castello (Altstadt-Gasse)", "cobble",
        SURF_COBBLE, 6.2, 1, False, "cobble",
        [(395.0, 915.0), (495.0, 875.0), (595.0, 895.0), (655.0, 855.0), (560.0, 770.0)],
        tier=2, grade_max=0.12,
    )

    # Harbor Mole / Breakwater Quay Loop
    mole_ctrl = [
        (430.0, 1208.0),
        (495.0, 1278.0),
        (630.0, 1340.0),
        (735.0, 1342.0),
        (690.0, 1265.0),
        (615.0, 1200.0),
    ]
    add_road(
        "porto_harbor_mole", "Molo del Porto (Hafenmole)", "cobble",
        SURF_COBBLE, 8.0, 2, False, "cobble", mole_ctrl,
        tier=2, grade_max=0.06, pin_start=True, pin_end=True,
    )

    # 11. SOUTH BAY SHORE ROAD & ISOLA DEL FARO STONE CAUSEWAY
    bay_shore_ctrl = [
        (-1020.0, 1190.0),
        (-825.0, 1045.0),
        (-615.0, 965.0),
        (-480.0, 955.0),    # Causeway junction!
        (-295.0, 975.0),
        (-125.0, 1048.0),
        (60.0, 1175.0),
    ]
    add_road(
        "bay_shore_road", "Strada della Baia (Bucht-Uferstraße)", "country",
        SURF_ASPHALT_WORN, 7.6, 2, False, "dashed2", bay_shore_ctrl,
        tier=2, grade_max=0.09, pin_start=True, pin_end=True,
    )

    faro_causeway_pts = np.array([
        [-480.0, 955.0],
        [-480.0, 1148.0],   # Passes cleanly UNDER Bay Arch Viaduct (+20.5 m) at deck y = +5.8 m!
        [-480.0, 1320.0],
        [-480.0, 1445.0],
    ])
    add_road(
        "faro_causeway", "Dammbrücke Isola del Faro", "causeway",
        SURF_COBBLE, 7.5, 2, False, "solid2", None,
        tier=2, raw_pts=faro_causeway_pts, bridge=True, grade_max=0.06,
        pin_start=True, pin_end=True,
        bridge_spans=[
            {"id": "bridge_faro_causeway", "kind": "causeway", "p0": (-480.0, 975.0), "p1": (-480.0, 1425.0), "clearance": 6.0, "arch": 1.5, "deck_peak": 5.8},
        ],
    )

    # 12. VIA CENTRALE SOUTH EXTENSION (Smooth Long-Span Overpass over Autostrada South)
    via_centrale_s_ctrl = [
        (155.0, 855.0),
        (95.0, 725.0),
        (55.0, 620.0),      # Overpass over Autostrada South!
        (10.0, 480.0),
        (-36.0, 302.0),     # SE entry to Rotonda Centrale
    ]
    add_road(
        "via_centrale_south", "Via Centrale Süd & Überführung", "boulevard",
        SURF_ASPHALT_SMOOTH, 9.2, 2, False, "dashed2", via_centrale_s_ctrl,
        tier=2, bridge=True, grade_max=0.115, pin_start=True, pin_end=True,
        bridge_spans=[
            {"id": "bridge_overpass_centrale", "kind": "overpass", "p0": (110.0, 755.0), "p1": (2.0, 465.0), "clearance": 8.5, "arch": 8.5},
        ],
    )

    # 13. 6 AUTOSTRADA SLIPROAD / INTERCHANGE CONNECTORS
    add_road(
        "ic_porto_nord", "Anschluss Porto Corsa Nord", "boulevard",
        SURF_ASPHALT_SMOOTH, 8.8, 2, False, "dashed2",
        [(310.0, 660.0), (370.0, 745.0), (435.0, 825.0)],
        tier=2, grade_max=0.10, pin_start=True, pin_end=True,
    )
    add_road(
        "ic_centrale", "Anschluss Rotonda Centrale", "boulevard",
        SURF_ASPHALT_SMOOTH, 8.8, 2, False, "dashed2",
        [(-175.0, 558.0), (-160.0, 415.0), (-92.0, 296.0)],
        tier=2, grade_max=0.10, pin_start=True, pin_end=True,
    )
    add_road(
        "ic_dune_west", "Anschluss Dune & Dirt Park", "boulevard",
        SURF_ASPHALT_SMOOTH, 8.8, 2, False, "dashed2",
        [(-1510.0, 235.0), (-1510.0, 405.0), (-1495.0, 565.0)],
        tier=2, grade_max=0.10, pin_start=True, pin_end=True,
    )
    add_road(
        "ic_passo_west", "Anschluss Passo Alto West", "boulevard",
        SURF_ASPHALT_SMOOTH, 8.8, 2, False, "dashed2",
        [(-1705.0, -300.0), (-1585.0, -265.0), (-1465.0, -230.0)],
        tier=2, grade_max=0.11, pin_start=True, pin_end=True,
    )
    add_road(
        "ic_valle_nord", "Anschluss Valle Pini Nord", "boulevard",
        SURF_ASPHALT_SMOOTH, 8.6, 2, False, "dashed2",
        [(-190.0, -1655.0), (-205.0, -1465.0), (-195.0, -1285.0)],
        tier=2, grade_max=0.115, pin_start=True, pin_end=True,
    )
    add_road(
        "ic_aerodromo", "Anschluss Aerodromo Ost", "boulevard",
        SURF_ASPHALT_SMOOTH, 8.8, 2, False, "dashed2",
        [(1640.0, -560.0), (1592.0, -560.0), (1545.0, -560.0)],
        tier=2, grade_max=0.10, pin_start=True, pin_end=True,
    )

    # 14. STRADE DEI VIGNETI (5 Branching Vineyard, Olive & Valley Country Lanes, ~6.9 km!)
    add_road(
        "vineyard_south", "Strada dei Vigneti Süd", "country",
        SURF_ASPHALT_WORN, 6.8, 2, False, "dashed2",
        [(-12.0, 260.0), (165.0, 355.0), (345.0, 455.0), (465.0, 510.0), (695.0, 495.0), (920.0, 580.0), (1075.0, 965.0)],
        tier=2, bridge=True, grade_max=0.115, pin_start=True, pin_end=True,
        bridge_spans=[
            {"id": "bridge_overpass_vineyard", "kind": "overpass", "p0": (885.0, 565.0), "p1": (1045.0, 865.0), "clearance": 8.5, "arch": 8.5},
        ],
    )
    add_road(
        "vineyard_east", "Via degli Ulivi (Aerodromo-Zufahrt)", "country",
        SURF_ASPHALT_WORN, 7.2, 2, False, "dashed2",
        [(-16.0, 238.0), (205.0, 175.0), (445.0, 155.0), (645.0, 195.0), (825.0, 225.0), (895.0, 385.0)],
        tier=2, grade_max=0.105, pin_start=True, pin_end=True,
    )
    add_road(
        "vineyard_north", "Strada Collinare Nord", "country",
        SURF_ASPHALT_WORN, 6.6, 2, False, "dashed2",
        [(445.0, 155.0), (525.0, -55.0), (555.0, -245.0), (430.0, -310.0)],
        tier=2, grade_max=0.115, pin_start=True, pin_end=True,
    )
    add_road(
        "vineyard_ridge", "Belvedere dei Cipressi (Zypressen-Höhenweg)", "country",
        SURF_ASPHALT_WORN, 6.5, 2, False, "dashed2",
        [(345.0, 455.0), (410.0, 310.0), (585.0, 325.0), (765.0, 380.0), (895.0, 385.0)],
        tier=2, grade_max=0.11, pin_start=True, pin_end=True,
    )
    add_road(
        "valley_west_lane", "Via della Valle West (Viadukt-Talstraße)", "country",
        SURF_ASPHALT_WORN, 6.8, 2, False, "dashed2",
        [(-108.0, 260.0), (-265.0, 325.0), (-410.0, 470.0), (-535.0, 665.0), (-605.0, 835.0), (-615.0, 965.0)],
        tier=2, bridge=False, grade_max=0.115, pin_start=True, pin_end=True,
    )

    # 15. PASSO ALTO EXTRA ALPINE ROUTES (Passo Basso Canyon + Passo NW Alpine Viewpoint Loop, ~5.0 km!)
    passo_basso_ctrl = [
        (-1025.0, -445.0),
        (-835.0, -495.0),
        (-655.0, -435.0),
        (-520.0, -365.0),
        (-375.0, -365.0),
        (-215.0, -335.0),
        (-100.0, -320.0),
        (-110.0, -245.0),
    ]
    add_road(
        "passo_basso_canyon", "Passo Basso Schlucht-Verbindung", "touge",
        SURF_ASPHALT_WORN, 7.4, 2, False, "dashed2", passo_basso_ctrl,
        tier=2, grade_max=0.13, pin_start=True, pin_end=True,
    )

    passo_nw_spur_ctrl = [
        (-1315.0, -1210.0), # Branches off Passo Alto Gallery Exit
        (-1465.0, -1330.0),
        (-1325.0, -1455.0), # Alpine Viewpoint Hairpin overlooking NW cliffs!
        (-1090.0, -1455.0),
        (-885.0, -1445.0),
        (-715.0, -1385.0),  # Joins Strada Panoramica East!
    ]
    add_road(
        "passo_nw_belvedere", "Passo Alto Nordkamm (Belvedere-Schleife)", "touge",
        SURF_ASPHALT_WORN, 7.2, 2, False, "solid2", passo_nw_spur_ctrl,
        tier=2, grade_max=0.135, pin_start=True, pin_end=True,
    )

    # 16. UPPER MONTE PINI GRAVEL CLIMB (~4.3 km WRC Gravel, stays clear of Club Track kerbs!)
    monte_pini_ctrl = [
        (395.0, -1115.0),
        (595.0, -1265.0),
        (825.0, -1315.0),   # Gravel Hairpin 1
        (985.0, -1215.0),
        (800.0, -1105.0),   # Gravel Hairpin 2
        (1025.0, -985.0),
        (1175.0, -835.0),   # Gravel Hairpin 3
        (980.0, -725.0),
        (705.0, -740.0),    # Rejoins Valle Pini Main Gravel
        (835.0, -565.0),
        (1055.0, -615.0),
        (1240.0, -825.0),
        (1345.0, -865.0),   # Connects cleanly up to Strada Panoramica East!
    ]
    add_road(
        "monte_pini_gravel", "Monte Pini Schotter-Bergprüfung", "rally",
        SURF_GRAVEL, 6.5, 2, False, "none", monte_pini_ctrl,
        tier=2, grade_max=0.175, pin_start=True, pin_end=True,
    )

    # 17. 3 FOREST LOAM & RIVERBED ENDURO TRAILS (~6.9 km!)
    enduro_west_ctrl = [
        (-955.0, 560.0),    # Dune & Dirt Park NE exit
        (-810.0, 385.0),
        (-680.0, 225.0),
        (-520.0, 115.0),
        (-365.0, 15.0),
        (-320.0, -40.0),    # Torrente Pini Riverbed Ford!
        (-255.0, -145.0),
        (-160.0, -250.0),
        (-100.0, -320.0),   # Valle Pini M4!
    ]
    add_road(
        "enduro_river_west", "Forst-Enduro & Flussfurt West", "dirt",
        SURF_ENDURO_DIRT, 5.5, 1, False, "none", enduro_west_ctrl,
        tier=2, grade_max=0.18, pin_start=False, pin_end=True,
    )

    enduro_pine_ctrl = [
        (-170.0, -650.0),   # East of Stone Arch Bridge
        (35.0, -745.0),
        (225.0, -700.0),
        (365.0, -830.0),
        (515.0, -905.0),
        (655.0, -955.0),
        (825.0, -795.0),
        (745.0, -565.0),
        (635.0, -385.0),
        (555.0, -245.0),
    ]
    add_road(
        "enduro_pine_ridge", "Valle Pini Waldpfad-Enduro", "dirt",
        SURF_ENDURO_DIRT, 5.5, 1, False, "none", enduro_pine_ctrl,
        tier=2, grade_max=0.18, pin_start=True, pin_end=True,
    )

    enduro_foothills_ctrl = [
        (-1245.0, 480.0),   # Dune Park North Trailhead
        (-1125.0, 225.0),
        (-1015.0, 15.0),
        (-865.0, -145.0),
        (-810.0, -210.0),   # Crosses Via Centrale West
        (-745.0, -345.0),
        (-655.0, -435.0),   # Joins Passo Basso Canyon!
    ]
    add_road(
        "enduro_alpine_foothills", "Seealpen-Forsttrail West", "dirt",
        SURF_ENDURO_DIRT, 5.4, 1, False, "none", enduro_foothills_ctrl,
        tier=2, grade_max=0.185, pin_start=False, pin_end=True,
    )

    # 18. DUNE & DIRT PARK: SCULPTED RED-CLAY MX TRACK (~1.75 km) + COASTAL SAND DUNE RING (~2.35 km)
    mx_ctrl = [
        (-1160.0, 615.0),   # Start straight / Tabletop 1
        (-1020.0, 595.0),
        (-955.0, 685.0),    # Banked Berm 1
        (-1035.0, 775.0),   # Rhythm Whoops section
        (-1145.0, 745.0),
        (-1055.0, 865.0),   # Big Air Tabletop 2
        (-1175.0, 935.0),   # Banked Berm 2
        (-1315.0, 880.0),
        (-1365.0, 765.0),   # Step-Up Jump
        (-1255.0, 705.0),
        (-1345.0, 625.0),   # Hairpin Berm 3
        (-1265.0, 555.0),
    ]
    add_road(
        "mx_track_main", "Dune & Dirt Red-Clay MX-Kurs", "mx",
        SURF_MX_CLAY, 9.5, 2, True, "none", mx_ctrl,
        tier=2, grade_max=0.20, mx_sculpt=True,
    )

    dune_ctrl = [
        (-1495.0, 565.0),
        (-1315.0, 475.0),
        (-1065.0, 485.0),
        (-905.0, 585.0),
        (-875.0, 775.0),
        (-915.0, 975.0),
        (-1065.0, 1110.0),
        (-1285.0, 1135.0),
        (-1415.0, 1025.0),
        (-1445.0, 815.0),
    ]
    add_road(
        "dune_sand_trail", "Küstendünen Offroad-Ring", "dirt",
        SURF_SAND, 7.2, 1, True, "none", dune_ctrl,
        tier=2, grade_max=0.175,
    )

    return roads


# ---------------------------------------------------------------------------
# 5. Two-Pass Hierarchical Terrain Grading, Bridges, Tunnels & MX Sculpting
# ---------------------------------------------------------------------------
def find_closest_idx(pts_xz, target_xy):
    d = np.hypot(pts_xz[:, 0] - target_xy[0], pts_xz[:, 1] - target_xy[1])
    return int(np.argmin(d))


def get_span_indices(pts_xz, p0, p1, closed=False):
    i0 = find_closest_idx(pts_xz, p0)
    i1 = find_closest_idx(pts_xz, p1)
    n = len(pts_xz)
    if not closed:
        if i0 <= i1:
            return list(range(i0, i1 + 1))
        else:
            return list(range(i1, i0 + 1))
    else:
        fwd = (i1 - i0) % n
        bwd = (i0 - i1) % n
        if fwd <= bwd:
            return [(i0 + k) % n for k in range(fwd + 1)]
        else:
            return [(i1 + k) % n for k in range(bwd + 1)]


def apply_road_grading_to_heightfield(H, road, exclude_mask_pts=None, junction_taper_m=0.0):
    """
    Smoothly grade heightfield H beneath a road spline.
    Cross-section: flat over width*0.65, smoothstep embankment blend width*0.65..width*2.2.
    """
    pts = road["pts_xz"]
    y = road["y"]
    w = road["width"]
    closed = road["closed"]
    n = len(pts)
    seg_n = n if closed else n - 1

    inner_r = w * 0.65
    outer_r = w * 2.2

    pt_weight = np.ones(n, dtype=np.float64)
    if not closed and junction_taper_m > 0.0:
        d = np.diff(pts, axis=0)
        s = np.concatenate([[0.0], np.cumsum(np.hypot(d[:, 0], d[:, 1]))])
        total_s = s[-1]
        if road["pin_start"]:
            pt_weight *= smoothstep(2.0, junction_taper_m, s)
        if road["pin_end"]:
            pt_weight *= smoothstep(2.0, junction_taper_m, total_s - s)

    if exclude_mask_pts is not None:
        pt_weight *= (~exclude_mask_pts).astype(np.float64)

    pad = outer_r + 6.0
    minx = max(0, int(math.floor((np.min(pts[:, 0]) - pad + HALF_M) / STEP_M)))
    maxx = min(GRID - 1, int(math.ceil((np.max(pts[:, 0]) + pad + HALF_M) / STEP_M)))
    minz = max(0, int(math.floor((np.min(pts[:, 1]) - pad + HALF_M) / STEP_M)))
    maxz = min(GRID - 1, int(math.ceil((np.max(pts[:, 1]) + pad + HALF_M) / STEP_M)))
    bw = maxx - minx + 1
    bh = maxz - minz + 1

    best_d = np.full((bh, bw), outer_r + 1.0, dtype=np.float64)
    best_y = np.zeros((bh, bw), dtype=np.float64)
    best_w = np.zeros((bh, bw), dtype=np.float64)
    best_u = np.zeros((bh, bw), dtype=np.float64)

    for i in range(seg_n):
        j = (i + 1) % n
        wi = pt_weight[i]
        wj = pt_weight[j]
        if wi < 1e-4 and wj < 1e-4:
            continue
        p0 = pts[i]
        p1 = pts[j]
        sminx = max(minx, int(math.floor((min(p0[0], p1[0]) - outer_r + HALF_M) / STEP_M)))
        smaxx = min(maxx, int(math.ceil((max(p0[0], p1[0]) + outer_r + HALF_M) / STEP_M)))
        sminz = max(minz, int(math.floor((min(p0[1], p1[1]) - outer_r + HALF_M) / STEP_M)))
        smaxz = min(maxz, int(math.ceil((max(p0[1], p1[1]) + outer_r + HALF_M) / STEP_M)))
        if sminx > smaxx or sminz > smaxz:
            continue

        xs = -HALF_M + np.arange(sminx, smaxx + 1, dtype=np.float64) * STEP_M
        zs = -HALF_M + np.arange(sminz, smaxz + 1, dtype=np.float64) * STEP_M
        gx, gz = np.meshgrid(xs, zs)

        vx = p1[0] - p0[0]
        vz = p1[1] - p0[1]
        v2 = vx * vx + vz * vz
        if v2 < 1e-6:
            proj = np.zeros_like(gx)
            vlen = 1.0
        else:
            proj = np.clip(((gx - p0[0]) * vx + (gz - p0[1]) * vz) / v2, 0.0, 1.0)
            vlen = math.sqrt(v2)
        cx = p0[0] + proj * vx
        cz = p0[1] + proj * vz
        dx = gx - cx
        dz = gz - cz
        d = np.hypot(dx, dz)

        rx = -vz / vlen
        rz = vx / vlen
        u_lat = dx * rx + dz * rz

        ly = y[i] + proj * (y[j] - y[i])
        lw = wi + proj * (wj - wi)

        lz0, lz1 = sminz - minz, smaxz - minz + 1
        lx0, lx1 = sminx - minx, smaxx - minx + 1
        sub_d = best_d[lz0:lz1, lx0:lx1]
        mask = (d < sub_d) & (lw > 1e-4)
        if np.any(mask):
            sub_d[mask] = d[mask]
            best_d[lz0:lz1, lx0:lx1] = sub_d
            sub_y = best_y[lz0:lz1, lx0:lx1]
            sub_y[mask] = ly[mask]
            best_y[lz0:lz1, lx0:lx1] = sub_y
            sub_w = best_w[lz0:lz1, lx0:lx1]
            sub_w[mask] = lw[mask]
            best_w[lz0:lz1, lx0:lx1] = sub_w
            sub_u = best_u[lz0:lz1, lx0:lx1]
            sub_u[mask] = u_lat[mask]
            best_u[lz0:lz1, lx0:lx1] = sub_u

    if road["mx_sculpt"]:
        berm = np.clip((np.abs(best_u) - w * 0.24) / (w * 0.48), 0.0, 1.0)
        berm_fade = 1.0 - smoothstep(w * 0.72, w * 1.35, best_d)
        best_y = best_y + 1.55 * (berm ** 1.4) * berm_fade

    blend = (1.0 - smoothstep(inner_r, outer_r, best_d)) * best_w
    sub_H = H[minz:maxz + 1, minx:maxx + 1]
    H[minz:maxz + 1, minx:maxx + 1] = sub_H * (1.0 - blend) + best_y * blend


def apply_mx_obstacles(road):
    """Sculpt realistic MX tabletop jumps (+4.6..+5.2 m), step-up, and rhythm whoops onto MX profile."""
    pts = road["pts_xz"]
    y = road["y"].copy()
    diffs = np.diff(np.vstack([pts, pts[0:1]]), axis=0)
    seg_lens = np.hypot(diffs[:, 0], diffs[:, 1])
    s = np.concatenate([[0.0], np.cumsum(seg_lens[:-1])])
    total_s = float(np.sum(seg_lens))

    def circular_dist(s_arr, center):
        d = np.abs(s_arr - center)
        return np.minimum(d, total_s - d)

    # Tabletop 1 (+4.6 m)
    y += 4.6 * (1.0 - smoothstep(7.0, 38.0, circular_dist(s, 0.05 * total_s)))
    # Rhythm Whoops (+/-1.0 m)
    whoop_env = 1.0 - smoothstep(45.0, 74.0, circular_dist(s, 0.31 * total_s))
    y += 1.0 * np.sin((s - 0.31 * total_s) * (2.0 * math.pi / 24.0)) * whoop_env
    # Big Tabletop 2 (+5.1 m)
    y += 5.1 * (1.0 - smoothstep(8.0, 42.0, circular_dist(s, 0.50 * total_s)))
    # Step-Up Jump (+4.2 m)
    y += 4.2 * (1.0 - smoothstep(6.0, 35.0, circular_dist(s, 0.75 * total_s)))

    y = smooth_and_limit_profile(pts, y, max_grade=0.20, closed=True, smooth_iters=1)
    road["y"] = y


def compute_road_profile(H, road):
    """Compute smooth road elevation profile with engineered bridges, tunnels, galleries, and pins."""
    pts = road["pts_xz"]
    n = len(pts)
    closed = road["closed"]

    if road["flat_y"] is not None:
        road["y"] = np.full(n, float(road["flat_y"]), dtype=np.float64)
        road["exclude_grade"] = np.zeros(n, dtype=bool)
        return

    y = np.maximum(sample_grid(H, pts[:, 0], pts[:, 1]), 2.4)

    pins = {}
    if road["pin_start"] and not closed:
        pins[0] = float(max(sample_grid(H, pts[0, 0], pts[0, 1]), 2.4))
    if road["pin_end"] and not closed:
        pins[n - 1] = float(max(sample_grid(H, pts[-1, 0], pts[-1, 1]), 2.4))

    if road["id"] == "passo_west_touge":
        pins[n - 1] = 290.0
    elif road["id"] == "passo_panoramica_est":
        pins[0] = 290.0

    exclude_grade = np.zeros(n, dtype=bool)

    y = smooth_and_limit_profile(
        pts, y, max_grade=road["grade_max"], closed=closed,
        smooth_iters=18, pinned_indices=pins
    )

    for b in road["bridge_spans"]:
        idxs = get_span_indices(pts, b["p0"], b["p1"], closed=closed)
        b["idxs"] = idxs
        m = len(idxs)
        if m < 3:
            continue
        y0 = y[idxs[0]]
        y1 = y[idxs[-1]]
        ts = np.linspace(0.0, 1.0, m)
        arch = float(b.get("arch", 4.0))
        if "deck_peak" in b:
            peak = float(b["deck_peak"])
            base_line = y0 * (1.0 - ts) + y1 * ts
            if b["kind"] == "causeway":
                deck = base_line * (1.0 - np.sin(ts * math.pi) ** 0.45) + peak * (np.sin(ts * math.pi) ** 0.45)
            else:
                deck = base_line + (peak - 0.5 * (y0 + y1)) * (np.sin(ts * math.pi) ** 0.85)
        elif b["kind"] == "overpass":
            # Measure actual highway elevation under midpoint so clearance is guaranteed >= 8.2 m,
            # using smooth C2 raised-cosine deck profile (max slope <= ~11%!)
            mid_pt = pts[idxs[m // 2]]
            h_under = float(sample_grid(H, mid_pt[0], mid_pt[1]))
            base_mid = 0.5 * (y0 + y1)
            need_arch = max(arch, (h_under + float(b.get("clearance", 8.5))) - base_mid)
            deck = y0 * (1.0 - ts) + y1 * ts + need_arch * (0.5 * (1.0 - np.cos(2.0 * math.pi * ts)))
        else:
            deck = y0 * (1.0 - ts) + y1 * ts + arch * np.sin(ts * math.pi)

        for k, idx in enumerate(idxs):
            y[idx] = deck[k]
            if 1 <= k <= m - 2:
                exclude_grade[idx] = True

    for t in road["tunnel_spans"]:
        idxs = get_span_indices(pts, t["p0"], t["p1"], closed=closed)
        t["idxs"] = idxs
        m = len(idxs)
        if m < 3:
            continue
        y0 = y[idxs[0]]
        y1 = y[idxs[-1]]
        ts = np.linspace(0.0, 1.0, m)
        floor = y0 * (1.0 - ts) + y1 * ts + 2.5 * np.sin(ts * math.pi)
        for k, idx in enumerate(idxs):
            y[idx] = floor[k]
            if 2 <= k <= m - 3:
                exclude_grade[idx] = True

    for g in road["gallery_spans"]:
        g["idxs"] = get_span_indices(pts, g["p0"], g["p1"], closed=closed)

    span_pins = dict(pins)
    for b in road["bridge_spans"]:
        for idx in b.get("idxs", []):
            span_pins[idx] = float(y[idx])
    for t in road["tunnel_spans"]:
        for idx in t.get("idxs", []):
            span_pins[idx] = float(y[idx])

    y = smooth_and_limit_profile(
        pts, y, max_grade=road["grade_max"], closed=closed,
        smooth_iters=6, pinned_indices=span_pins
    )

    road["y"] = y
    road["exclude_grade"] = exclude_grade


def enforce_tunnel_overburden_and_bridge_clearance(H, roads, land_dist):
    """Guarantee tunnels cut THROUGH rock (>=+16m roof) and bridges span ABOVE valley/water."""
    for road in roads:
        pts = road["pts_xz"]
        y = road["y"]
        w = road["width"]

        for t in road["tunnel_spans"]:
            idxs = t.get("idxs", [])
            m = len(idxs)
            if m < 5:
                continue
            t_pts = pts[idxs]
            t_y = y[idxs]
            overb = float(t.get("overburden", 20.0))
            pad = w * 2.6
            for k in range(m - 1):
                env = min(smoothstep_scalar(0.0, 5.0, k), smoothstep_scalar(0.0, 5.0, (m - 1) - k))
                if env < 0.05:
                    continue
                p0, p1 = t_pts[k], t_pts[k + 1]
                sminx = max(0, int(math.floor((min(p0[0], p1[0]) - pad + HALF_M) / STEP_M)))
                smaxx = min(GRID - 1, int(math.ceil((max(p0[0], p1[0]) + pad + HALF_M) / STEP_M)))
                sminz = max(0, int(math.floor((min(p0[1], p1[1]) - pad + HALF_M) / STEP_M)))
                smaxz = min(GRID - 1, int(math.ceil((max(p0[1], p1[1]) + pad + HALF_M) / STEP_M)))
                xs = -HALF_M + np.arange(sminx, smaxx + 1, dtype=np.float64) * STEP_M
                zs = -HALF_M + np.arange(sminz, smaxz + 1, dtype=np.float64) * STEP_M
                gx, gz = np.meshgrid(xs, zs)
                vx, vz = p1[0] - p0[0], p1[1] - p0[1]
                v2 = max(vx * vx + vz * vz, 1e-6)
                proj = np.clip(((gx - p0[0]) * vx + (gz - p0[1]) * vz) / v2, 0.0, 1.0)
                d = np.hypot(gx - (p0[0] + proj * vx), gz - (p0[1] + proj * vz))
                ly = t_y[k] + proj * (t_y[k + 1] - t_y[k])
                min_roof = ly + overb * env * (1.0 - smoothstep(w * 0.75, pad, d))
                sub_H = H[sminz:smaxz + 1, sminx:smaxx + 1]
                mask = d < pad
                sub_H[mask] = np.maximum(sub_H[mask], min_roof[mask])
                H[sminz:smaxz + 1, sminx:smaxx + 1] = sub_H

        for b in road["bridge_spans"]:
            if b["kind"] == "overpass":
                continue
            idxs = b.get("idxs", [])
            m = len(idxs)
            if m < 5:
                continue
            b_pts = pts[idxs]
            b_y = y[idxs]
            clr = float(b.get("clearance", 10.0))
            pad = w * 1.65
            for k in range(m - 1):
                env = min(smoothstep_scalar(0.0, 5.0, k), smoothstep_scalar(0.0, 5.0, (m - 1) - k))
                if env < 0.15:
                    continue
                p0, p1 = b_pts[k], b_pts[k + 1]
                sminx = max(0, int(math.floor((min(p0[0], p1[0]) - pad + HALF_M) / STEP_M)))
                smaxx = min(GRID - 1, int(math.ceil((max(p0[0], p1[0]) + pad + HALF_M) / STEP_M)))
                sminz = max(0, int(math.floor((min(p0[1], p1[1]) - pad + HALF_M) / STEP_M)))
                smaxz = min(GRID - 1, int(math.ceil((max(p0[1], p1[1]) + pad + HALF_M) / STEP_M)))
                xs = -HALF_M + np.arange(sminx, smaxx + 1, dtype=np.float64) * STEP_M
                zs = -HALF_M + np.arange(sminz, smaxz + 1, dtype=np.float64) * STEP_M
                gx, gz = np.meshgrid(xs, zs)
                vx, vz = p1[0] - p0[0], p1[1] - p0[1]
                v2 = max(vx * vx + vz * vz, 1e-6)
                proj = np.clip(((gx - p0[0]) * vx + (gz - p0[1]) * vz) / v2, 0.0, 1.0)
                d = np.hypot(gx - (p0[0] + proj * vx), gz - (p0[1] + proj * vz))
                ly = b_y[k] + proj * (b_y[k + 1] - b_y[k])
                sub_H = H[sminz:smaxz + 1, sminx:smaxx + 1]
                sub_ld = land_dist[sminz:smaxz + 1, sminx:smaxx + 1]
                max_ground = ly - clr * env * (1.0 - smoothstep(w * 0.55, pad, d))
                floor_cap = np.where(sub_ld < 0.0, np.minimum(sub_H, -3.0), np.maximum(max_ground, 2.5))
                mask = d < pad
                sub_H[mask] = np.minimum(sub_H[mask], floor_cap[mask])
                H[sminz:smaxz + 1, sminx:smaxx + 1] = sub_H


def grade_terrain_and_roads(H, roads, land_dist):
    """Two-pass hierarchical terrain grading + MX sculpting + tunnel/bridge clearance + Uint16 sync."""
    # Pass 1: Tier 1 Primary Spine
    tier1 = [r for r in roads if r["tier"] == 1]
    for r in tier1:
        compute_road_profile(H, r)
    for r in tier1:
        apply_road_grading_to_heightfield(H, r, exclude_mask_pts=r["exclude_grade"])

    # Pass 2: Tier 2 Connectors, Town Grid, Branches, Enduro, MX
    tier2 = [r for r in roads if r["tier"] == 2]
    for r in tier2:
        compute_road_profile(H, r)
        if r["mx_sculpt"]:
            apply_mx_obstacles(r)
    for r in tier2:
        taper = 22.0 if (r["pin_start"] or r["pin_end"]) else 0.0
        apply_road_grading_to_heightfield(H, r, exclude_mask_pts=r["exclude_grade"], junction_taper_m=taper)

    # Pass 3: Re-assert Tier 1 surface cleanliness on high-speed arteries (Runway/Club/Autostrada)
    for r in tier1:
        if r["id"] in ("aero_runway", "aero_taxiway", "aero_club_circuit", "autostrada_ring"):
            apply_road_grading_to_heightfield(H, r, exclude_mask_pts=r["exclude_grade"])

    # Pass 4: Enforce Tunnel Overburden & Bridge Clearance
    enforce_tunnel_overburden_and_bridge_clearance(H, roads, land_dist)

    # Quantize to Uint16 LE so final road Y matches terrain.bin to 5.2 mm precision!
    H = np.clip(H, Y_MIN, Y_MIN + Y_RANGE)
    u16 = np.round(np.clip((H - Y_MIN) / Y_RANGE, 0.0, 1.0) * 65535.0).astype("<u2")
    H_quant = Y_MIN + (u16.astype(np.float64) / 65535.0) * Y_RANGE

    # Sync non-bridge, non-tunnel road Y to exact quantized heightmap + enforce slope safety
    for r in roads:
        pts = r["pts_xz"]
        y_q = sample_grid(H_quant, pts[:, 0], pts[:, 1])
        keep_eng = r["exclude_grade"].copy()
        for b in r["bridge_spans"]:
            for idx in b.get("idxs", []):
                keep_eng[idx] = True
        for t in r["tunnel_spans"]:
            for idx in t.get("idxs", []):
                keep_eng[idx] = True
        if r["flat_y"] is not None:
            r["y"] = np.full(len(pts), float(r["flat_y"]), dtype=np.float64)
        else:
            r["y"] = np.where(keep_eng, r["y"], y_q)
            # Final micro-polish on non-bridge segments in case two roads crossed at slightly different levels
            if not r["mx_sculpt"]:
                eng_pins = {i: float(r["y"][i]) for i in range(len(pts)) if keep_eng[i]}
                max_g = 0.145 if r["surf"] in (SURF_COBBLE, SURF_ASPHALT_WORN, SURF_ASPHALT_SMOOTH, SURF_CONCRETE) else 0.205
                r["y"] = smooth_and_limit_profile(pts, r["y"], max_grade=max_g, closed=r["closed"], smooth_iters=2, pinned_indices=eng_pins)

    return u16, H_quant


# ---------------------------------------------------------------------------
# 6. Surface Biome & Road Surface Rasterizer (IDs 0..11)
# ---------------------------------------------------------------------------
def build_surface_map(xx, zz, H, land_dist, stream_d, aero_flat, roads):
    gy, gx = np.gradient(H, STEP_M)
    slope = np.hypot(gx, gy)
    n_bio = fbm_2d(xx, zz, base_period=340.0, octaves=3, seed=7777)

    S = np.full((GRID, GRID), SURF_GRASS, dtype=np.uint8)

    # Alpine Pine Forest Floor (2)
    pine_zone = (H > 46.0 + 12.0 * n_bio) & (H < 192.0 + 16.0 * n_bio) & (slope < 0.56)
    valle_forest = (xx > -650.0) & (xx < 960.0) & (zz > -1450.0) & (zz < -180.0) & (H > 28.0)
    S[pine_zone | valle_forest] = SURF_PINE_FLOOR

    # Limestone Cliff / Steep Alpine Rock (3)
    rock_mask = (
        (slope > 0.52 + 0.08 * n_bio)
        | (H > 192.0 + 16.0 * n_bio)
        | ((land_dist > 0.0) & (land_dist < 42.0) & (slope > 0.32))
    )
    S[rock_mask] = SURF_ROCK

    # Golden Coastal Sand & Dunes (4) — organic perturbed ellipse + natural sandy beaches (zero box lines!)
    sw_dunes = (
        (np.hypot((xx + 1185.0) / 435.0, (zz - 865.0) / 415.0) + 0.14 * n_bio < 1.0)
        & (H > 0.05) & (H < 44.0 + 5.0 * n_bio)
    )
    south_beach = (
        (land_dist > 0.0) & (land_dist < 46.0 + 14.0 * n_bio)
        & (zz > 860.0) & (xx < 260.0) & (slope < 0.28)
    )
    S[sw_dunes | south_beach] = SURF_SAND

    # Red-Clay MX Bowl (5)
    mx_bowl = (np.hypot((xx + 1165.0) / 225.0, (zz - 755.0) / 205.0) + 0.08 * n_bio) < 1.0
    S[mx_bowl] = SURF_MX_CLAY

    # Aerodromo Concrete Apron / Paddock (11)
    paddock_pad = (xx > 945.0) & (xx < 1185.0) & (zz > -235.0) & (zz < 55.0) & (aero_flat > 0.85)
    S[paddock_pad] = SURF_CONCRETE

    # Mountain Stream Water (0) — natural ~6 m creek bed
    S[stream_d < 6.0] = SURF_WATER

    # Porto Corsa Marina Cobblestone Plaza (8)
    marina_plaza = (np.hypot((xx - 480.0) / 95.0, (zz - 1208.0) / 42.0) < 1.0) & (H > 0.5)
    S[marina_plaza] = SURF_COBBLE

    # Paint Roads onto surface.bin
    paint_order = sorted(
        roads,
        key=lambda r: {
            SURF_SAND: 1,
            SURF_ENDURO_DIRT: 2,
            SURF_MX_CLAY: 3,
            SURF_GRAVEL: 4,
            SURF_COBBLE: 5,
            SURF_ASPHALT_WORN: 6,
            SURF_ASPHALT_SMOOTH: 7,
            SURF_CONCRETE: 8,
        }.get(r["surf"], 5)
    )

    for road in paint_order:
        pts = road["pts_xz"]
        n = len(pts)
        seg_n = n if road["closed"] else n - 1
        half_w = road["width"] * 0.54
        sid = road["surf"]

        skip_pt = np.zeros(n, dtype=bool)
        for t in road["tunnel_spans"]:
            idxs = t.get("idxs", [])
            if len(idxs) > 4:
                for idx in idxs[2:-2]:
                    skip_pt[idx] = True
        for b in road["bridge_spans"]:
            if b["kind"] != "overpass":
                idxs = b.get("idxs", [])
                if len(idxs) > 4:
                    for idx in idxs[2:-2]:
                        skip_pt[idx] = True

        for i in range(seg_n):
            j = (i + 1) % n
            if skip_pt[i] and skip_pt[j]:
                continue
            p0, p1 = pts[i], pts[j]
            sminx = max(0, int(math.floor((min(p0[0], p1[0]) - half_w + HALF_M) / STEP_M)))
            smaxx = min(GRID - 1, int(math.ceil((max(p0[0], p1[0]) + half_w + HALF_M) / STEP_M)))
            sminz = max(0, int(math.floor((min(p0[1], p1[1]) - half_w + HALF_M) / STEP_M)))
            smaxz = min(GRID - 1, int(math.ceil((max(p0[1], p1[1]) + half_w + HALF_M) / STEP_M)))
            if sminx > smaxx or sminz > smaxz:
                continue
            xs = -HALF_M + np.arange(sminx, smaxx + 1, dtype=np.float64) * STEP_M
            zs = -HALF_M + np.arange(sminz, smaxz + 1, dtype=np.float64) * STEP_M
            gx, gz = np.meshgrid(xs, zs)
            vx, vz = p1[0] - p0[0], p1[1] - p0[1]
            v2 = max(vx * vx + vz * vz, 1e-6)
            proj = np.clip(((gx - p0[0]) * vx + (gz - p0[1]) * vz) / v2, 0.0, 1.0)
            d = np.hypot(gx - (p0[0] + proj * vx), gz - (p0[1] + proj * vz))
            sub_S = S[sminz:smaxz + 1, sminx:smaxx + 1]
            sub_S[d <= half_w] = sid
            S[sminz:smaxz + 1, sminx:smaxx + 1] = sub_S

    # Strictly enforce Ocean / Water where yM <= 0.05
    S[H <= 0.05] = SURF_WATER
    return S


# ---------------------------------------------------------------------------
# 7. Deterministic Right-Hand Closed Traffic Lane Generator (25 Closed Loops!)
# ---------------------------------------------------------------------------
def build_traffic_lanes(roads, H_quant):
    road_map = {r["id"]: r for r in roads}
    lanes = []

    def get_sub(rid, p_start=None, p_end=None, reverse=False):
        r = road_map[rid]
        pts = r["pts_xz"]
        if p_start is None and p_end is None:
            out = pts.copy()
            return out[::-1] if reverse else out
        i0 = find_closest_idx(pts, p_start)
        i1 = find_closest_idx(pts, p_end)
        if not r["closed"]:
            if i0 <= i1:
                out = pts[i0:i1 + 1].copy()
            else:
                out = pts[i1:i0 + 1][::-1].copy()
        else:
            n = len(pts)
            fwd = (i1 - i0) % n
            bwd = (i0 - i1) % n
            if not reverse:
                idxs = [(i0 + k) % n for k in range(fwd + 1)]
            else:
                idxs = [(i0 - k) % n for k in range(bwd + 1)]
            out = pts[idxs].copy()
        return out

    def stitch_closed_loop(segments_xz):
        all_pts = []
        for seg in segments_xz:
            if len(seg) < 2:
                continue
            if all_pts and np.hypot(*(seg[0] - all_pts[-1][-1])) < 4.0:
                seg = seg[1:]
            if len(seg) > 0:
                all_pts.append(seg)
        joined = np.vstack(all_pts)
        res = resample_polyline_2d(joined, step_m=8.0, closed=True)
        res = smooth_polyline_2d(res, closed=True, iterations=3, weight=0.28)
        return res

    def eval_lane_y(pts_xz, fallback_roads):
        y = sample_grid(H_quant, pts_xz[:, 0], pts_xz[:, 1])
        for rid in fallback_roads:
            r = road_map[rid]
            r_pts = r["pts_xz"]
            r_y = r["y"]
            for span in (r["bridge_spans"] + r["tunnel_spans"]):
                idxs = span.get("idxs", [])
                if len(idxs) < 2:
                    continue
                s_pts = r_pts[idxs]
                s_y = r_y[idxs]
                dx = pts_xz[:, 0:1] - s_pts[None, :, 0]
                dz = pts_xz[:, 1:2] - s_pts[None, :, 1]
                d2 = dx * dx + dz * dz
                min_i = np.argmin(d2, axis=1)
                min_d = np.sqrt(d2[np.arange(len(pts_xz)), min_i])
                hit = min_d < (r["width"] * 0.65)
                y[hit] = s_y[min_i[hit]]
        return y

    def add_lane(lid, road_id_ref, dir_sign, speed_kmh, density, closed, pts_xz, offset_m, ref_roads):
        shifted = offset_polyline_right_2d(pts_xz, offset_m, closed=closed)
        shifted = resample_polyline_2d(shifted, step_m=9.0, closed=closed)
        shifted = smooth_polyline_2d(shifted, closed=closed, iterations=2, weight=0.22)
        y = eval_lane_y(shifted, ref_roads)
        y = smooth_and_limit_profile(shifted, y, max_grade=0.14, closed=closed, smooth_iters=4)
        pts_3d = np.column_stack([shifted[:, 0], y, shifted[:, 1]])
        pts_3d = curvature_downsample_3d(pts_3d, closed=closed, min_step=10.0, max_step=28.0, angle_thresh_deg=4.2)
        lanes.append({
            "id": lid,
            "roadId": road_id_ref,
            "dir": int(dir_sign),
            "speedKmh": int(speed_kmh),
            "density": round(float(density), 2),
            "closed": bool(closed),
            "pts": [[round(float(p[0]), 2), round(float(p[1]), 2), round(float(p[2]), 2)] for p in pts_3d],
        })

    # 1..4. Autostrada Corsa (4 Directed Closed Highway Lanes)
    auto_pts = road_map["autostrada_ring"]["pts_xz"]
    add_lane("tl_auto_cw_slow", "autostrada_ring", 1, 110, 1.0, True, auto_pts, 4.9, ["autostrada_ring"])
    add_lane("tl_auto_cw_fast", "autostrada_ring", 1, 145, 0.75, True, auto_pts, 1.8, ["autostrada_ring"])
    add_lane("tl_auto_ccw_slow", "autostrada_ring", -1, 110, 1.0, True, auto_pts[::-1], 4.9, ["autostrada_ring"])
    add_lane("tl_auto_ccw_fast", "autostrada_ring", -1, 145, 0.75, True, auto_pts[::-1], 1.8, ["autostrada_ring"])

    # 5..6. Roundabouts (CCW European flow)
    add_lane("tl_rbt_piazza", "porto_piazza_rbt", 1, 32, 0.9, True, road_map["porto_piazza_rbt"]["pts_xz"], 2.1, ["porto_piazza_rbt"])
    add_lane("tl_rbt_centrale", "central_roundabout", 1, 38, 0.9, True, road_map["central_roundabout"]["pts_xz"], 2.1, ["central_roundabout"])

    # 7..8. Porto Corsa Outer Urban Ring
    porto_ring = stitch_closed_loop([
        get_sub("coastal_corniche", (150.0, 1185.0), (890.0, 1148.0)),
        get_sub("porto_st_est2", (890.0, 1148.0), (865.0, 855.0)),
        get_sub("porto_via_alta", (865.0, 855.0), (155.0, 855.0)),
        get_sub("porto_st_west", (155.0, 855.0), (150.0, 1185.0)),
    ])
    porto_refs = ["coastal_corniche", "porto_st_est2", "porto_via_alta", "porto_st_west"]
    add_lane("tl_porto_ring_ccw", "porto_via_alta", 1, 45, 1.1, True, porto_ring, 2.0, porto_refs)
    add_lane("tl_porto_ring_cw", "porto_via_alta", -1, 45, 1.0, True, porto_ring[::-1], 2.0, porto_refs)

    # 9..10. Porto Corsa Inner Marina-Corso Loop
    porto_inner = stitch_closed_loop([
        get_sub("coastal_corniche", (480.0, 1210.0), (695.0, 1195.0)),
        get_sub("porto_st_est1", (695.0, 1195.0), (685.0, 1040.0)),
        get_sub("porto_corso_e", (685.0, 1040.0), (524.0, 1045.0)),
        get_sub("porto_piazza_rbt", (524.0, 1045.0), (480.0, 1089.0)),
        get_sub("porto_via_porto_s", (480.0, 1089.0), (480.0, 1210.0)),
    ])
    pi_refs = ["coastal_corniche", "porto_st_est1", "porto_corso_e", "porto_piazza_rbt", "porto_via_porto_s"]
    add_lane("tl_porto_inner_1", "porto_corso_e", 1, 40, 0.9, True, porto_inner, 1.9, pi_refs)
    add_lane("tl_porto_inner_2", "porto_corso_e", -1, 40, 0.85, True, porto_inner[::-1], 1.9, pi_refs)

    # 11. Porto Old Town Cobblestone Loop
    add_lane("tl_oldtown_cobble", "porto_oldtown_cobble", 1, 28, 0.55, True, road_map["porto_oldtown_cobble"]["pts_xz"], 1.5, ["porto_oldtown_cobble"])

    # 12..13. Grand Coastal Corniche + Bay Viaduct + East Cliffside + Autostrada Loop
    grand_coast = stitch_closed_loop([
        get_sub("coastal_corniche", (-1020.0, 1190.0), (1545.0, -560.0)),
        get_sub("ic_aerodromo", (1545.0, -560.0), (1640.0, -560.0)),
        get_sub("autostrada_ring", (1640.0, -560.0), (-1510.0, 235.0), reverse=False),
        get_sub("ic_dune_west", (-1510.0, 235.0), (-1495.0, 565.0)),
        get_sub("coastal_corniche", (-1495.0, 565.0), (-1020.0, 1190.0)),
    ])
    gc_refs = ["coastal_corniche", "ic_aerodromo", "autostrada_ring", "ic_dune_west"]
    add_lane("tl_grand_coast_1", "coastal_corniche", 1, 80, 0.95, True, grand_coast, 2.3, gc_refs)
    add_lane("tl_grand_coast_2", "coastal_corniche", -1, 80, 0.90, True, grand_coast[::-1], 2.3, gc_refs)

    # 14..15. Bay Shore & Bay Arch Viaduct Scenic Loop
    bay_loop = stitch_closed_loop([
        get_sub("coastal_corniche", (-1020.0, 1190.0), (60.0, 1175.0)),
        get_sub("bay_shore_road", (60.0, 1175.0), (-1020.0, 1190.0)),
    ])
    add_lane("tl_bay_scenic_1", "bay_shore_road", 1, 62, 0.85, True, bay_loop, 2.0, ["coastal_corniche", "bay_shore_road"])
    add_lane("tl_bay_scenic_2", "bay_shore_road", -1, 62, 0.80, True, bay_loop[::-1], 2.0, ["coastal_corniche", "bay_shore_road"])

    # 16..17. Isola del Faro Lighthouse Loop
    faro_pts = road_map["faro_island_loop"]["pts_xz"]
    add_lane("tl_faro_1", "faro_island_loop", 1, 35, 0.5, True, faro_pts, 1.7, ["faro_island_loop"])
    add_lane("tl_faro_2", "faro_island_loop", -1, 35, 0.45, True, faro_pts[::-1], 1.7, ["faro_island_loop"])

    # 18..19. Vineyard & Olive Hills Country Loop
    vine_loop = stitch_closed_loop([
        get_sub("vineyard_south", (-12.0, 260.0), (1075.0, 965.0)),
        get_sub("porto_via_alta", (1075.0, 965.0), (155.0, 855.0)),
        get_sub("via_centrale_south", (155.0, 855.0), (-36.0, 302.0)),
        get_sub("central_roundabout", (-36.0, 302.0), (-12.0, 260.0)),
    ])
    vn_refs = ["vineyard_south", "porto_via_alta", "via_centrale_south", "central_roundabout"]
    add_lane("tl_vineyard_1", "vineyard_south", 1, 64, 0.75, True, vine_loop, 1.7, vn_refs)
    add_lane("tl_vineyard_2", "vineyard_south", -1, 64, 0.75, True, vine_loop[::-1], 1.7, vn_refs)

    # 20..21. Passo Alto Grand Alpine Touge Loop
    alpine_loop = stitch_closed_loop([
        get_sub("passo_west_touge", (-1465.0, -230.0), (-1140.0, -1120.0)),
        get_sub("passo_panoramica_est", (-1140.0, -1120.0), (1545.0, -560.0)),
        get_sub("coastal_corniche", (1545.0, -560.0), (1075.0, 965.0)),
        get_sub("vineyard_south", (1075.0, 965.0), (-12.0, 260.0)),
        get_sub("central_roundabout", (-12.0, 260.0), (-60.0, 212.0)),
        get_sub("via_centrale", (-60.0, 212.0), (-1465.0, -230.0)),
    ])
    al_refs = ["passo_west_touge", "passo_panoramica_est", "coastal_corniche", "vineyard_south", "central_roundabout", "via_centrale"]
    add_lane("tl_alpine_grand_1", "passo_west_touge", 1, 66, 0.7, True, alpine_loop, 1.9, al_refs)
    add_lane("tl_alpine_grand_2", "passo_west_touge", -1, 66, 0.7, True, alpine_loop[::-1], 1.9, al_refs)

    # 22..23. Passo Basso Canyon & West Mountain Loop
    canyon_loop = stitch_closed_loop([
        get_sub("passo_west_touge", (-1465.0, -230.0), (-1025.0, -445.0)),
        get_sub("passo_basso_canyon", (-1025.0, -445.0), (-110.0, -245.0)),
        get_sub("via_centrale", (-110.0, -245.0), (-1465.0, -230.0)),
    ])
    cn_refs = ["passo_west_touge", "passo_basso_canyon", "via_centrale"]
    add_lane("tl_canyon_1", "passo_basso_canyon", 1, 62, 0.65, True, canyon_loop, 1.8, cn_refs)
    add_lane("tl_canyon_2", "passo_basso_canyon", -1, 62, 0.65, True, canyon_loop[::-1], 1.8, cn_refs)

    # 24..25. West Valley & Central Commuter Loop
    west_comm = stitch_closed_loop([
        get_sub("via_centrale", (-60.0, 212.0), (-1465.0, -230.0)),
        get_sub("ic_passo_west", (-1465.0, -230.0), (-1705.0, -300.0)),
        get_sub("autostrada_ring", (-1705.0, -300.0), (-175.0, 558.0), reverse=True),
        get_sub("ic_centrale", (-175.0, 558.0), (-92.0, 296.0)),
        get_sub("central_roundabout", (-92.0, 296.0), (-60.0, 212.0)),
    ])
    wc_refs = ["via_centrale", "ic_passo_west", "autostrada_ring", "ic_centrale", "central_roundabout"]
    add_lane("tl_west_comm_1", "via_centrale", 1, 78, 0.85, True, west_comm, 2.2, wc_refs)
    add_lane("tl_west_comm_2", "via_centrale", -1, 78, 0.80, True, west_comm[::-1], 2.2, wc_refs)

    return lanes


# ---------------------------------------------------------------------------
# 8. Fast-Travel Hubs (M1..M6), Zones & 4 Spontaneous Sector Timers
# ---------------------------------------------------------------------------
def build_hubs_zones_sectors(roads, H_quant):
    road_map = {r["id"]: r for r in roads}

    def road_pose(rid, target_xy, reverse=False):
        r = road_map[rid]
        pts = r["pts_xz"]
        y = r["y"]
        idx = find_closest_idx(pts, target_xy)
        n = len(pts)
        nxt = (idx + 1) % n if r["closed"] else min(n - 1, idx + 1)
        prv = (idx - 1) % n if r["closed"] else max(0, idx - 1)
        dx = pts[nxt, 0] - pts[prv, 0]
        dz = pts[nxt, 1] - pts[prv, 1]
        if reverse:
            dx, dz = -dx, -dz
        return (
            round(float(pts[idx, 0]), 2),
            round(float(y[idx]), 2),
            round(float(pts[idx, 1]), 2),
            heading_deg(dx, dz),
        )

    m1_x, m1_y, m1_z, m1_h = road_pose("coastal_corniche", (480.0, 1210.0))
    m2_x, m2_y, m2_z, m2_h = road_pose("aero_club_circuit", (985.0, -55.0))
    m3_x, m3_y, m3_z, m3_h = road_pose("passo_panoramica_est", (-1140.0, -1120.0))
    m4_x, m4_y, m4_z, m4_h = road_pose("valle_rally_main", (-100.0, -320.0))
    m5_x, m5_y, m5_z, m5_h = road_pose("mx_track_main", (-1160.0, 615.0))
    m6_x, m6_y, m6_z, m6_h = road_pose("faro_island_loop", (-480.0, 1445.0))

    hubs = [
        {"id": "m1", "code": "M1", "name": "Porto Corsa Marina", "x": m1_x, "y": m1_y, "z": m1_z, "h": m1_h, "desc": "Hafenpromenade, Altstadt-Kopfstein & Küsten-Boulevard"},
        {"id": "m2", "code": "M2", "name": "Aerodromo & Club Paddock", "x": m2_x, "y": m2_y, "z": m2_z, "h": m2_h, "desc": "1,15 km Beton-Startbahn, Taxiway & Club-Driftkurs"},
        {"id": "m3", "code": "M3", "name": "Passo Alto Gipfel (+290 m)", "x": m3_x, "y": m3_y, "z": m3_z, "h": m3_h, "desc": "Seealpen-Passhöhe, 7 Serpentinen & Steinschlag-Galerie"},
        {"id": "m4", "code": "M4", "name": "Valle Pini Rallye-Start", "x": m4_x, "y": m4_y, "z": m4_z, "h": m4_h, "desc": "WRC-Schotteretappen, Steinbogenbrücke & Forst-Enduro"},
        {"id": "m5", "code": "M5", "name": "Dune & Dirt MX-Park", "x": m5_x, "y": m5_y, "z": m5_z, "h": m5_h, "desc": "Red-Clay Tabletop-Jumps, Steilkurven & Küstendünen"},
        {"id": "m6", "code": "M6", "name": "Isola del Faro (Leuchtturm)", "x": m6_x, "y": m6_y, "z": m6_z, "h": m6_h, "desc": "Vorgelagerte Leuchtturm-Insel & Dammbrücke über die Bucht"},
    ]

    zones = [
        {"id": "porto", "name": "Porto Corsa", "x": 520.0, "z": 1065.0, "r": 460.0},
        {"id": "borgo", "name": "Borgo Antico", "x": 530.0, "z": 885.0, "r": 230.0},
        {"id": "aerodromo", "name": "Aerodromo Corsa", "x": 1100.0, "z": -105.0, "r": 520.0},
        {"id": "passo_alto", "name": "Passo Alto", "x": -1180.0, "z": -820.0, "r": 580.0},
        {"id": "valle_pini", "name": "Valle Pini", "x": 140.0, "z": -740.0, "r": 580.0},
        {"id": "monte_pini", "name": "Monte Pini", "x": 760.0, "z": -1080.0, "r": 420.0},
        {"id": "dune_park", "name": "Dune & Dirt Park", "x": -1165.0, "z": 780.0, "r": 380.0},
        {"id": "baia", "name": "Baia di Corsa", "x": -480.0, "z": 1180.0, "r": 440.0},
        {"id": "isola_faro", "name": "Isola del Faro", "x": -480.0, "z": 1590.0, "r": 240.0},
        {"id": "vigneti", "name": "Vigneti di Corsa", "x": 380.0, "z": 340.0, "r": 380.0},
    ]

    def build_sector(sid, name, surf_label, rid, start_frac, end_frac, n_cps=6, gate_w=16.0):
        r = road_map[rid]
        pts = r["pts_xz"]
        n = len(pts)
        if r["closed"]:
            i0 = int(round(start_frac * n)) % n
            if end_frac >= 0.999:
                idxs = [(i0 + k) % n for k in range(n)]
            else:
                cnt = max(4, int(round((end_frac - start_frac) * n)))
                idxs = [(i0 + k) % n for k in range(cnt)]
        else:
            i0 = int(round(start_frac * (n - 1)))
            i_end = int(round(end_frac * (n - 1)))
            idxs = list(range(i0, i_end + 1))

        sub = pts[idxs]
        dist_m = round(polyline_length_2d(sub, closed=False), 1)
        s0, s1 = sub[0], sub[min(2, len(sub) - 1)]
        f0, f1 = sub[max(0, len(sub) - 3)], sub[-1]
        hs = heading_deg(s1[0] - s0[0], s1[1] - s0[1])
        hf = heading_deg(f1[0] - f0[0], f1[1] - f0[1])
        cps = []
        for k in range(1, n_cps + 1):
            ci = int(round(k * (len(sub) - 1) / (n_cps + 1)))
            cps.append([round(float(sub[ci, 0]), 2), round(float(sub[ci, 1]), 2), round(float(gate_w * 1.15), 1)])
        return {
            "id": sid,
            "name": name,
            "surf": surf_label,
            "distM": dist_m,
            "start": [round(float(s0[0]), 2), round(float(s0[1]), 2), hs, round(float(gate_w), 1)],
            "finish": [round(float(f1[0]), 2), round(float(f1[1]), 2), hf, round(float(gate_w), 1)],
            "checkpoints": cps,
        }

    sectors = [
        build_sector("passo_touge", "Passo Alto Bergrennen", "asphalt", "passo_west_touge", 0.02, 0.99, n_cps=7, gate_w=15.0),
        build_sector("valle_rally", "Valle Pini Schotter-WP", "gravel", "valle_rally_main", 0.0, 0.985, n_cps=8, gate_w=14.0),
        build_sector("autostrada_ring", "Autostrada Vollrunde", "asphalt", "autostrada_ring", 0.0, 0.992, n_cps=10, gate_w=24.0),
        build_sector("aero_drag", "Aerodromo 1-km Drag Strip", "concrete", "aero_runway", 0.06, 0.935, n_cps=4, gate_w=32.0),
    ]

    return hubs, zones, sectors


# ---------------------------------------------------------------------------
# 9. Strictly-Excluded Multi-Species Tree Placement (11,500 - 12,500 trees)
# ---------------------------------------------------------------------------
def generate_trees(xx, zz, H, S, land_dist, roads):
    """Place ~12,000 trees with ZERO violations on roads, runway, water, MX bowl, or Porto Corsa core."""
    gy, gx = np.gradient(H, STEP_M)
    slope = np.hypot(gx, gy)

    no_tree = np.zeros((GRID, GRID), dtype=bool)
    no_tree |= (H <= 1.3)
    no_tree |= np.isin(S, [
        SURF_WATER, SURF_MX_CLAY, SURF_CONCRETE,
        SURF_ASPHALT_SMOOTH, SURF_ASPHALT_WORN,
        SURF_GRAVEL, SURF_ENDURO_DIRT, SURF_COBBLE,
    ])
    no_tree |= (slope > 0.66)
    no_tree |= (H > 266.0)

    # Exclude entire MX Bowl
    no_tree |= (np.hypot((xx + 1165.0) / 255.0, (zz - 755.0) / 235.0) < 1.0)

    # Exclude entire Aerodromo Runway + Taxiway + Club Circuit complex
    rx0, rz0 = 1190.0, -105.0
    dx_r, dz_r = 1420.0 - 960.0, -630.0 - 420.0
    rl = math.hypot(dx_r, dz_r)
    ux, uz = dx_r / rl, dz_r / rl
    px, pz = -uz, ux
    along = (xx - rx0) * ux + (zz - rz0) * uz
    across = (xx - rx0) * px + (zz - rz0) * pz
    no_tree |= (np.abs(along) < 635.0) & (across > -165.0) & (across < 95.0)
    no_tree |= (np.abs(along + 45.0) < 335.0) & (across > -465.0) & (across < -125.0)

    # Exclude Porto Corsa Downtown Core
    no_tree |= (xx > 110.0) & (xx < 935.0) & (zz > 750.0) & (zz < 1265.0)

    # Exclude generous corridor around EVERY road (width*0.5 + 8.0 m)
    road_clear = np.zeros((GRID, GRID), dtype=bool)
    for r in roads:
        pts = r["pts_xz"]
        n = len(pts)
        seg_n = n if r["closed"] else n - 1
        rad = r["width"] * 0.5 + 8.0
        for i in range(seg_n):
            p0 = pts[i]
            p1 = pts[(i + 1) % n]
            sminx = max(0, int(math.floor((min(p0[0], p1[0]) - rad + HALF_M) / STEP_M)))
            smaxx = min(GRID - 1, int(math.ceil((max(p0[0], p1[0]) + rad + HALF_M) / STEP_M)))
            sminz = max(0, int(math.floor((min(p0[1], p1[1]) - rad + HALF_M) / STEP_M)))
            smaxz = min(GRID - 1, int(math.ceil((max(p0[1], p1[1]) + rad + HALF_M) / STEP_M)))
            if sminx > smaxx or sminz > smaxz:
                continue
            xs = -HALF_M + np.arange(sminx, smaxx + 1, dtype=np.float64) * STEP_M
            zs = -HALF_M + np.arange(sminz, smaxz + 1, dtype=np.float64) * STEP_M
            gx_s, gz_s = np.meshgrid(xs, zs)
            vx, vz = p1[0] - p0[0], p1[1] - p0[1]
            v2 = max(vx * vx + vz * vz, 1e-6)
            proj = np.clip(((gx_s - p0[0]) * vx + (gz_s - p0[1]) * vz) / v2, 0.0, 1.0)
            d = np.hypot(gx_s - (p0[0] + proj * vx), gz_s - (p0[1] + proj * vz))
            road_clear[sminz:smaxz + 1, sminx:smaxx + 1] |= (d <= rad)

    no_tree |= road_clear

    rng = np.random.default_rng(20260420)
    trees = []
    n_grove = fbm_2d(xx, zz, base_period=280.0, octaves=3, seed=5555)

    cell = 13.0  # Rich candidate density -> reliably ~12,000 trees after filtering
    nx = int(SIZE_M / cell)
    nz = int(SIZE_M / cell)

    for iz_c in range(nz):
        base_z = -HALF_M + (iz_c + 0.5) * cell
        for ix_c in range(nx):
            base_x = -HALF_M + (ix_c + 0.5) * cell
            tx = base_x + rng.uniform(-0.42 * cell, 0.42 * cell)
            tz = base_z + rng.uniform(-0.42 * cell, 0.42 * cell)
            if abs(tx) > HALF_M - 15.0 or abs(tz) > HALF_M - 15.0:
                continue

            gix = int(round((tx + HALF_M) / STEP_M))
            giz = int(round((tz + HALF_M) / STEP_M))
            if gix < 2 or gix >= GRID - 2 or giz < 2 or giz >= GRID - 2:
                continue
            if np.any(no_tree[giz - 1:giz + 2, gix - 1:gix + 2]):
                continue

            h_val = float(H[giz, gix])
            s_val = int(S[giz, gix])
            sl_val = float(slope[giz, gix])
            grove = float(n_grove[giz, gix])

            prob = 0.0
            kind = TREE_MED_PINE
            scale = 1.0

            if s_val == SURF_PINE_FLOOR:
                prob = 0.34 + 0.18 * grove
                if h_val > 112.0:
                    kind = TREE_SPRUCE if rng.random() < 0.78 else TREE_MED_PINE
                    scale = rng.uniform(0.84, 1.48)
                else:
                    kind = TREE_MED_PINE if rng.random() < 0.74 else TREE_SPRUCE
                    scale = rng.uniform(0.82, 1.45)
            elif s_val == SURF_GRASS:
                if (tx > -160.0) and (tx < 960.0) and (tz > 80.0) and (tz < 740.0):
                    # Vineyard & olive terraces: olive trees + tall Ligurian cypresses
                    prob = 0.24 + 0.14 * grove
                    r_sp = rng.random()
                    if r_sp < 0.46:
                        kind = TREE_OLIVE
                        scale = rng.uniform(0.72, 1.18)
                    elif r_sp < 0.80:
                        kind = TREE_CYPRESS
                        scale = rng.uniform(0.88, 1.44)
                    else:
                        kind = TREE_MED_PINE
                        scale = rng.uniform(0.84, 1.32)
                elif (tz > 1360.0) and (tx > -730.0) and (tx < -230.0):
                    # Isola del Faro
                    prob = 0.32
                    kind = TREE_PALM if rng.random() < 0.45 else TREE_MED_PINE
                    scale = rng.uniform(0.78, 1.28)
                elif land_dist[giz, gix] < 140.0 and tz > 700.0:
                    # Warm coastal belt: palms & Mediterranean umbrella pines
                    prob = 0.24 + 0.10 * grove
                    kind = TREE_PALM if rng.random() < 0.52 else TREE_MED_PINE
                    scale = rng.uniform(0.82, 1.30)
                else:
                    prob = 0.20 + 0.14 * grove
                    r_sp = rng.random()
                    if h_val > 115.0:
                        kind = TREE_SPRUCE
                        scale = rng.uniform(0.80, 1.35)
                    elif r_sp < 0.46:
                        kind = TREE_MED_PINE
                        scale = rng.uniform(0.80, 1.36)
                    elif r_sp < 0.78:
                        kind = TREE_OLIVE
                        scale = rng.uniform(0.70, 1.16)
                    else:
                        kind = TREE_CYPRESS
                        scale = rng.uniform(0.85, 1.38)
            elif s_val == SURF_SAND:
                if h_val > 2.2 and land_dist[giz, gix] > 18.0:
                    prob = 0.10 + 0.06 * grove
                    kind = TREE_PALM if rng.random() < 0.68 else TREE_MED_PINE
                    scale = rng.uniform(0.75, 1.24)
            elif s_val == SURF_ROCK:
                if 85.0 < h_val < 245.0 and sl_val < 0.58:
                    prob = 0.12 + 0.08 * grove
                    kind = TREE_SPRUCE
                    scale = rng.uniform(0.68, 1.15)

            if rng.random() < prob:
                trees.append((tx, h_val, tz, kind, scale))

    # Curated Cypress Rows along Vineyard Lanes & Coastal Palm Boulevards
    for rid, sp_kind, spacing, lat_off, sc_lo, sc_hi in [
        ("vineyard_south", TREE_CYPRESS, 24.0, 10.5, 0.95, 1.40),
        ("vineyard_east", TREE_CYPRESS, 26.0, 10.8, 0.92, 1.35),
        ("vineyard_ridge", TREE_CYPRESS, 24.0, 10.2, 0.92, 1.38),
        ("bay_shore_road", TREE_PALM, 22.0, 10.5, 0.88, 1.30),
    ]:
        r = next(x for x in roads if x["id"] == rid)
        pts = resample_polyline_2d(r["pts_xz"], step_m=spacing, closed=r["closed"])
        for side in (-1.0, 1.0):
            off_pts = offset_polyline_right_2d(pts, side * lat_off, closed=r["closed"])
            for p in off_pts:
                tx = float(p[0]) + rng.uniform(-1.0, 1.0)
                tz = float(p[1]) + rng.uniform(-1.0, 1.0)
                gix = int(round((tx + HALF_M) / STEP_M))
                giz = int(round((tz + HALF_M) / STEP_M))
                if 2 <= gix < GRID - 2 and 2 <= giz < GRID - 2:
                    if not np.any(no_tree[giz - 1:giz + 2, gix - 1:gix + 2]):
                        trees.append((tx, float(H[giz, gix]), tz, sp_kind, rng.uniform(sc_lo, sc_hi)))

    # Keep count cleanly inside 11,500..12,400 target window
    rng.shuffle(trees)
    if len(trees) > 12300:
        trees = trees[:12100]

    # Exact segment-distance verification pass: mathematically guarantee ZERO trees on any road!
    seg_p0, seg_p1, seg_r2 = [], [], []
    for r in roads:
        pts = r["pts_xz"]
        n = len(pts)
        seg_n = n if r["closed"] else n - 1
        min_clear = r["width"] * 0.5 + 3.2
        for i in range(seg_n):
            seg_p0.append(pts[i])
            seg_p1.append(pts[(i + 1) % n])
            seg_r2.append(min_clear * min_clear)
    seg_p0 = np.asarray(seg_p0, dtype=np.float32)
    seg_p1 = np.asarray(seg_p1, dtype=np.float32)
    seg_v = seg_p1 - seg_p0
    seg_v2 = np.maximum(np.sum(seg_v * seg_v, axis=1), 1e-4)
    seg_r2 = np.asarray(seg_r2, dtype=np.float32)

    clean_trees = []
    if trees:
        t_arr = np.asarray([[t[0], t[2]] for t in trees], dtype=np.float32)
        keep_all = np.ones(len(trees), dtype=bool)
        chunk = 400
        for s0 in range(0, len(trees), chunk):
            s1 = min(len(trees), s0 + chunk)
            tp = t_arr[s0:s1]
            bminx, bmaxx = float(np.min(tp[:, 0])) - 35.0, float(np.max(tp[:, 0])) + 35.0
            bminz, bmaxz = float(np.min(tp[:, 1])) - 35.0, float(np.max(tp[:, 1])) + 35.0
            near = (
                (np.maximum(seg_p0[:, 0], seg_p1[:, 0]) >= bminx)
                & (np.minimum(seg_p0[:, 0], seg_p1[:, 0]) <= bmaxx)
                & (np.maximum(seg_p0[:, 1], seg_p1[:, 1]) >= bminz)
                & (np.minimum(seg_p0[:, 1], seg_p1[:, 1]) <= bmaxz)
            )
            if not np.any(near):
                continue
            p0 = seg_p0[near]
            sv = seg_v[near]
            sv2 = seg_v2[near]
            sr2 = seg_r2[near]
            dx = tp[:, None, 0] - p0[None, :, 0]
            dz = tp[:, None, 1] - p0[None, :, 1]
            proj = np.clip((dx * sv[None, :, 0] + dz * sv[None, :, 1]) / sv2[None, :], 0.0, 1.0)
            cx = p0[None, :, 0] + proj * sv[None, :, 0]
            cz = p0[None, :, 1] + proj * sv[None, :, 1]
            d2 = (tp[:, None, 0] - cx) ** 2 + (tp[:, None, 1] - cz) ** 2
            viol = np.any(d2 < sr2[None, :], axis=1)
            keep_all[s0:s1] = ~viol

        clean_trees = [trees[i] for i in range(len(trees)) if keep_all[i]]

    out = np.zeros((len(clean_trees), 4), dtype="<i2")
    for i, (tx, ty, tz, kind, sc) in enumerate(clean_trees):
        sb = max(65, min(155, int(round(sc * 100.0))))
        out[i, 0] = int(round(tx * 4.0))
        out[i, 1] = int(round(ty * 20.0))
        out[i, 2] = int(round(tz * 4.0))
        out[i, 3] = (int(kind) << 8) | sb
    return out


# ---------------------------------------------------------------------------
# 10. Export & Quantitative Verification
# ---------------------------------------------------------------------------
def build_roads_json_payload(roads, traffic_lanes, hubs, zones, sectors, tree_count):
    roads_out = []
    bridges_out = []
    tunnels_out = []
    total_m = 0.0
    cat_km = {}

    for r in roads:
        pts_dense = np.column_stack([r["pts_xz"][:, 0], r["y"], r["pts_xz"][:, 1]])
        rm = polyline_length_2d(r["pts_xz"], closed=r["closed"])
        total_m += rm
        cat_km[r["kind"]] = cat_km.get(r["kind"], 0.0) + rm / 1000.0

        min_st = 5.5 if r["kind"] in ("cobble", "mx", "club", "touge") else 8.0
        max_st = 20.0 if r["kind"] in ("highway", "runway", "boulevard") else 16.0
        pts_compact = curvature_downsample_3d(pts_dense, closed=r["closed"], min_step=min_st, max_step=max_st, angle_thresh_deg=3.6)

        roads_out.append({
            "id": r["id"],
            "name": r["name"],
            "kind": r["kind"],
            "surf": int(r["surf"]),
            "width": round(float(r["width"]), 2),
            "lanes": int(r["lanes"]),
            "closed": bool(r["closed"]),
            "markings": r["markings"],
            "bridge": bool(r["bridge"]),
            "tunnel": bool(r["tunnel"]),
            "gallery": bool(r["gallery"]),
            "kerb": bool(r["kerb"]),
            "pts": [[round(float(p[0]), 2), round(float(p[1]), 2), round(float(p[2]), 2)] for p in pts_compact],
        })

        for b in r["bridge_spans"]:
            idxs = b.get("idxs", [])
            if len(idxs) >= 2:
                b_pts = curvature_downsample_3d(pts_dense[idxs], closed=False, min_step=8.0, max_step=18.0, angle_thresh_deg=3.0)
                bridges_out.append({
                    "id": b["id"],
                    "kind": b["kind"],
                    "width": round(float(r["width"]), 2),
                    "pts": [[round(float(p[0]), 2), round(float(p[1]), 2), round(float(p[2]), 2)] for p in b_pts],
                })

        for t in r["tunnel_spans"]:
            idxs = t.get("idxs", [])
            if len(idxs) >= 2:
                t_pts = curvature_downsample_3d(pts_dense[idxs], closed=False, min_step=10.0, max_step=22.0, angle_thresh_deg=3.0)
                tunnels_out.append({
                    "id": t["id"],
                    "kind": t["kind"],
                    "width": round(float(r["width"]), 2),
                    "height": round(float(t.get("height", 6.8)), 2),
                    "pts": [[round(float(p[0]), 2), round(float(p[1]), 2), round(float(p[2]), 2)] for p in t_pts],
                })

        for g in r["gallery_spans"]:
            idxs = g.get("idxs", [])
            if len(idxs) >= 2:
                g_pts = curvature_downsample_3d(pts_dense[idxs], closed=False, min_step=7.0, max_step=16.0, angle_thresh_deg=3.0)
                tunnels_out.append({
                    "id": g["id"],
                    "kind": g["kind"],
                    "width": round(float(r["width"]), 2),
                    "height": round(float(g.get("height", 6.4)), 2),
                    "pts": [[round(float(p[0]), 2), round(float(p[1]), 2), round(float(p[2]), 2)] for p in g_pts],
                })

    payload = {
        "meta": {
            "sizeM": int(SIZE_M),
            "halfM": int(HALF_M),
            "scale": SCALE,
            "grid": GRID,
            "yMin": Y_MIN,
            "yRange": Y_RANGE,
            "totalKm": round(total_m / 1000.0, 2),
            "treeCount": int(tree_count),
        },
        "hubs": hubs,
        "zones": zones,
        "sectors": sectors,
        "roads": roads_out,
        "bridges": bridges_out,
        "tunnels": tunnels_out,
        "trafficLanes": traffic_lanes,
    }
    return payload, cat_km


def verify_baked_outputs(out_dir):
    t_bytes = (out_dir / "terrain.bin").read_bytes()
    s_bytes = (out_dir / "surface.bin").read_bytes()
    tr_bytes = (out_dir / "trees.bin").read_bytes()
    r_text = (out_dir / "roads.json").read_text(encoding="utf-8")
    data = json.loads(r_text)

    assert len(t_bytes) == GRID * GRID * 2, f"terrain.bin wrong size: {len(t_bytes)}"
    assert len(s_bytes) == GRID * GRID, f"surface.bin wrong size: {len(s_bytes)}"
    assert len(tr_bytes) % 8 == 0, f"trees.bin not multiple of 8 bytes: {len(tr_bytes)}"

    u16 = np.frombuffer(t_bytes, dtype="<u2").reshape(GRID, GRID)
    H = Y_MIN + (u16.astype(np.float64) / 65535.0) * Y_RANGE
    S = np.frombuffer(s_bytes, dtype=np.uint8).reshape(GRID, GRID)
    trees = np.frombuffer(tr_bytes, dtype="<i2").reshape(-1, 4)

    assert np.all(np.isfinite(H)), "NaN/Inf in terrain.bin!"
    assert int(S.max()) <= 11, f"Invalid surface ID: {S.max()}"

    max_paved_slope = 0.0
    max_paved_road = ""
    max_offroad_slope = 0.0
    max_offroad_road = ""
    total_km_check = 0.0
    cat_km = {}

    for r in data["roads"]:
        pts = np.asarray(r["pts"], dtype=np.float64)
        assert np.all(np.isfinite(pts)), f"NaN in road {r['id']}"
        assert len(pts) >= 2, f"Too few points in road {r['id']}"
        work = np.vstack([pts, pts[0:1]]) if r["closed"] else pts
        d = np.diff(work, axis=0)
        horiz = np.hypot(d[:, 0], d[:, 2])
        assert np.all(horiz > 0.3), f"Degenerate segment in road {r['id']}: min={horiz.min()}"
        slopes = np.abs(d[:, 1]) / horiz
        ms = float(np.max(slopes))
        km = float(np.sum(horiz)) / 1000.0
        total_km_check += km
        cat_km[r["kind"]] = cat_km.get(r["kind"], 0.0) + km

        if r["surf"] in (SURF_COBBLE, SURF_ASPHALT_WORN, SURF_ASPHALT_SMOOTH, SURF_CONCRETE):
            if ms > max_paved_slope:
                max_paved_slope = ms
                max_paved_road = r["id"]
        else:
            if ms > max_offroad_slope:
                max_offroad_slope = ms
                max_offroad_road = r["id"]

    n_lanes = len(data["trafficLanes"])
    n_closed_lanes = sum(1 for tl in data["trafficLanes"] if tl["closed"])
    max_traffic_slope = 0.0
    for tl in data["trafficLanes"]:
        pts = np.asarray(tl["pts"], dtype=np.float64)
        assert np.all(np.isfinite(pts)), f"NaN in trafficLane {tl['id']}"
        assert len(pts) >= 8, f"Short trafficLane {tl['id']}"
        work = np.vstack([pts, pts[0:1]]) if tl["closed"] else pts
        d = np.diff(work, axis=0)
        hz = np.maximum(np.hypot(d[:, 0], d[:, 2]), 0.5)
        max_traffic_slope = max(max_traffic_slope, float(np.max(np.abs(d[:, 1]) / hz)))

    tx = trees[:, 0].astype(np.float64) / 4.0
    tz = trees[:, 2].astype(np.float64) / 4.0
    gix = np.clip(np.round((tx + HALF_M) / STEP_M).astype(np.int32), 0, GRID - 1)
    giz = np.clip(np.round((tz + HALF_M) / STEP_M).astype(np.int32), 0, GRID - 1)
    tree_surfs = S[giz, gix]
    tree_h = H[giz, gix]
    bad_surf = np.isin(tree_surfs, [
        SURF_WATER, SURF_MX_CLAY, SURF_ENDURO_DIRT, SURF_GRAVEL,
        SURF_COBBLE, SURF_ASPHALT_WORN, SURF_ASPHALT_SMOOTH, SURF_CONCRETE,
    ])
    bad_water = tree_h <= 0.5
    bad_porto = (tx > 110.0) & (tx < 935.0) & (tz > 750.0) & (tz < 1265.0)
    tree_violations = int(np.sum(bad_surf | bad_water | bad_porto))

    kinds = (trees[:, 3] >> 8) & 0xFF
    species_counts = {int(k): int(np.sum(kinds == k)) for k in range(5)}

    tunnel_checks = []
    for t in data["tunnels"]:
        if t["kind"] == "tunnel":
            tpts = np.asarray(t["pts"], dtype=np.float64)
            mid = tpts[len(tpts) // 2]
            roof_h = float(sample_grid(H, mid[0], mid[2]))
            tunnel_checks.append((t["id"], round(mid[1], 1), round(roof_h, 1), round(roof_h - mid[1], 1)))

    bridge_checks = []
    for b in data["bridges"]:
        bpts = np.asarray(b["pts"], dtype=np.float64)
        mid = bpts[len(bpts) // 2]
        ground_h = float(sample_grid(H, mid[0], mid[2]))
        bridge_checks.append((b["id"], b["kind"], round(mid[1], 1), round(ground_h, 1), round(mid[1] - ground_h, 1)))

    stats = {
        "terrain_bytes": len(t_bytes),
        "surface_bytes": len(s_bytes),
        "trees_bytes": len(tr_bytes),
        "roads_bytes": len(r_text.encode("utf-8")),
        "h_min": round(float(H.min()), 2),
        "h_max": round(float(H.max()), 2),
        "passo_peak": round(float(sample_grid(H, -1140.0, -1120.0)), 2),
        "aero_y": round(float(sample_grid(H, 1190.0, -105.0)), 2),
        "road_count": len(data["roads"]),
        "total_km": round(total_km_check, 2),
        "cat_km": {k: round(v, 2) for k, v in sorted(cat_km.items())},
        "max_paved_slope_pct": round(max_paved_slope * 100.0, 2),
        "max_paved_road": max_paved_road,
        "max_offroad_slope_pct": round(max_offroad_slope * 100.0, 2),
        "max_offroad_road": max_offroad_road,
        "bridge_count": len(data["bridges"]),
        "tunnel_count": len(data["tunnels"]),
        "traffic_lane_count": n_lanes,
        "traffic_closed_count": n_closed_lanes,
        "max_traffic_slope_pct": round(max_traffic_slope * 100.0, 2),
        "tree_count": len(trees),
        "tree_violations": tree_violations,
        "species_counts": species_counts,
        "tunnel_checks": tunnel_checks,
        "bridge_checks": bridge_checks,
        "hubs": data["hubs"],
        "sectors": data["sectors"],
    }
    return stats, H, S, trees, data


# ---------------------------------------------------------------------------
# 11. High-Res Cartographic Baked Audit Renderer
# ---------------------------------------------------------------------------
def render_baked_audit_map(H, S, trees, data, stats, out_png):
    map_w, map_h = 1024, 1024
    side_w = 540
    bot_h = 240
    W = map_w + side_w
    HT = map_h + bot_h

    gy, gx = np.gradient(H, STEP_M)
    lx, ly, lz = -0.58, 0.56, -0.59
    nx, ny, nz = -gx, np.ones_like(gx), -gy
    inv_l = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    shade = np.clip((nx * lx + ny * ly + nz * lz) * inv_l, 0.0, 1.0)
    hill = 0.56 + 0.52 * shade

    palette = np.array([
        [34, 128, 162],   # 0: Water
        [114, 146, 84],   # 1: Grass / Olive Meadow
        [68, 102, 66],    # 2: Alpine Pine Forest Floor
        [148, 145, 138],  # 3: Limestone Cliff / Rock
        [204, 180, 124],  # 4: Golden Coastal Sand & Dunes
        [176, 98, 56],    # 5: Red-Clay MX Dirt
        [116, 86, 58],    # 6: Forest Enduro Loam
        [178, 140, 88],   # 7: Compacted Gravel Rally
        [168, 154, 132],  # 8: Old Town Cobble
        [106, 108, 114],  # 9: Worn Mountain Asphalt
        [72, 76, 84],     # 10: Smooth Highway/City Asphalt
        [192, 194, 198],  # 11: Airfield Concrete
    ], dtype=np.float64)

    rgb = palette[S].copy()

    water = (S == SURF_WATER)
    depth_t = np.clip(-H / 22.0, 0.0, 1.0)
    shallow = np.array([68.0, 178.0, 192.0])
    deep = np.array([18.0, 74.0, 124.0])
    for c in range(3):
        rgb[:, :, c] = np.where(water, shallow[c] * (1.0 - depth_t) + deep[c] * depth_t, rgb[:, :, c])

    hi_t = np.clip((H - 135.0) / 155.0, 0.0, 1.0)
    for c, target in enumerate([212.0, 208.0, 198.0]):
        rgb[:, :, c] = np.where(~water & (S <= 3), rgb[:, :, c] * (1.0 - 0.36 * hi_t) + target * (0.36 * hi_t), rgb[:, :, c])

    for c in range(3):
        rgb[:, :, c] = np.where(water, rgb[:, :, c], np.clip(rgb[:, :, c] * hill, 0, 255))

    contour_mask = (~water) & (np.abs(((H + 12.5) % 25.0) - 12.5) < 0.72)
    major_contour = (~water) & (np.abs(((H + 25.0) % 100.0) - 25.0) < 1.05)
    rgb[contour_mask] *= 0.88
    rgb[major_contour] *= 0.76

    shore = (~water) & (H < 1.6)
    rgb[shore] = np.clip(rgb[shore] * 0.55 + np.array([238, 230, 204]) * 0.45, 0, 255)

    tx = trees[:, 0].astype(np.float64) / 4.0
    tz = trees[:, 2].astype(np.float64) / 4.0
    tk = (trees[:, 3] >> 8) & 0xFF
    pix_x = np.clip(np.round((tx + HALF_M) / STEP_M).astype(np.int32), 0, GRID - 1)
    pix_z = np.clip(np.round((tz + HALF_M) / STEP_M).astype(np.int32), 0, GRID - 1)
    tree_cols = np.array([
        [34, 84, 42],   # 0: Med Pine
        [44, 96, 52],   # 1: Cypress
        [86, 122, 54],  # 2: Olive
        [24, 68, 44],   # 3: Spruce
        [62, 154, 72],  # 4: Palm
    ], dtype=np.float64)
    for i in range(len(pix_x)):
        rgb[pix_z[i], pix_x[i]] = rgb[pix_z[i], pix_x[i]] * 0.35 + tree_cols[tk[i]] * 0.65

    canvas = Image.new("RGB", (W, HT), (18, 24, 34))
    map_img = Image.fromarray(rgb.astype(np.uint8), mode="RGB")
    canvas.paste(map_img, (0, 0))
    draw = ImageDraw.Draw(canvas)

    def to_px(mx, mz):
        return (int(round((mx + HALF_M) / STEP_M)), int(round((mz + HALF_M) / STEP_M)))

    kind_style = {
        "dirt": ((136, 82, 44), 2, True),
        "mx": ((228, 92, 34), 3, False),
        "rally": ((242, 152, 34), 3, False),
        "country": ((236, 214, 116), 3, False),
        "cobble": ((245, 224, 156), 3, False),
        "city": ((250, 232, 138), 3, False),
        "club": ((225, 240, 255), 4, False),
        "runway": ((245, 247, 250), 7, False),
        "causeway": ((198, 212, 224), 4, False),
        "touge": ((184, 92, 242), 4, False),
        "boulevard": ((46, 178, 242), 4, False),
        "highway": ((232, 48, 48), 5, False),
    }

    draw_order = ["dirt", "mx", "rally", "country", "cobble", "city", "causeway", "boulevard", "touge", "club", "runway", "highway"]
    for kname in draw_order:
        col, width_px, dashed = kind_style[kname]
        for r in data["roads"]:
            if r["kind"] != kname:
                continue
            pts = [to_px(p[0], p[2]) for p in r["pts"]]
            if r["closed"] and len(pts) > 2:
                pts = pts + [pts[0]]
            if not dashed:
                draw.line(pts, fill=(16, 20, 26), width=width_px + 2, joint="curve")
                draw.line(pts, fill=col, width=width_px, joint="curve")
            else:
                for i in range(0, len(pts) - 1, 2):
                    draw.line([pts[i], pts[i + 1]], fill=(24, 18, 12), width=width_px + 2)
                    draw.line([pts[i], pts[i + 1]], fill=col, width=width_px)

    for b in data["bridges"]:
        pts = [to_px(p[0], p[2]) for p in b["pts"]]
        bcol = (120, 245, 255) if b["kind"] != "arch_stone" else (255, 215, 130)
        draw.line(pts, fill=(255, 255, 255), width=6)
        draw.line(pts, fill=bcol, width=3)

    for t in data["tunnels"]:
        pts = [to_px(p[0], p[2]) for p in t["pts"]]
        tcol = (255, 240, 80) if t["kind"] == "tunnel" else (255, 130, 235)
        for i in range(0, len(pts) - 1, 2):
            draw.line([pts[i], pts[i + 1]], fill=tcol, width=4)

    for km_v in (-1000, 0, 1000):
        px_v = int(round((km_v + HALF_M) / STEP_M))
        draw.line([(px_v, 0), (px_v, map_h)], fill=(255, 255, 255), width=1)
        draw.line([(0, px_v), (map_w, px_v)], fill=(255, 255, 255), width=1)

    try:
        f_title = ImageFont.truetype("arialbd.ttf", 22)
        f_head = ImageFont.truetype("arialbd.ttf", 14)
        f_body = ImageFont.truetype("arial.ttf", 12)
        f_small = ImageFont.truetype("arialbd.ttf", 11)
    except Exception:
        f_title = ImageFont.load_default()
        f_head = f_title
        f_body = f_title
        f_small = f_title

    for z in data["zones"]:
        zx, zz = to_px(z["x"], z["z"])
        label = z["name"].upper()
        tw = len(label) * 6 + 10
        draw.rectangle([zx - tw // 2, zz - 9, zx + tw // 2, zz + 7], fill=(14, 22, 34))
        draw.text((zx - tw // 2 + 5, zz - 7), label, fill=(220, 232, 245), font=f_small)

    for h in data["hubs"]:
        hx, hz = to_px(h["x"], h["z"])
        draw.ellipse([hx - 12, hz - 12, hx + 12, hz + 12], fill=(22, 196, 138), outline=(255, 255, 255), width=2)
        draw.text((hx - 8, hz - 6), h["code"], fill=(12, 18, 24), font=f_small)

    for sec in data["sectors"]:
        sx, sz = to_px(sec["start"][0], sec["start"][1])
        draw.rectangle([sx - 6, sz - 6, sx + 6, sz + 6], fill=(255, 220, 40), outline=(15, 15, 15), width=2)

    x0 = map_w + 20
    y = 18
    draw.text((x0, y), "COSTA CORSA — BAKED AUDIT", fill=(245, 248, 255), font=f_title)
    y += 28
    draw.text((x0, y), f"4.0 x 4.0 km (16 km2) | Grid 1024x1024 | Scale 1.845", fill=(150, 180, 210), font=f_body)
    y += 26
    draw.line([(x0, y), (W - 20, y)], fill=(55, 72, 96), width=1)
    y += 12

    draw.text((x0, y), f"ROAD NETWORK ({stats['total_km']:.2f} km | {stats['road_count']} Roads)", fill=(255, 218, 120), font=f_head)
    y += 22
    legend_rows = [
        ("Autostrada Ring (4-lane)", "highway", (232, 48, 48)),
        ("Coastal Corniche & Via Centrale", "boulevard", (46, 178, 242)),
        ("Passo Alto Touge & Panoramica", "touge", (184, 92, 242)),
        ("Porto Corsa Town Streets", "city", (250, 232, 138)),
        ("Old Town & Faro Cobblestone", "cobble", (245, 224, 156)),
        ("Vineyard & Valley Country Lanes", "country", (236, 214, 116)),
        ("Valle & Monte Pini WRC Gravel", "rally", (242, 152, 34)),
        ("Forest Enduro & Dune Sand Trails", "dirt", (136, 82, 44)),
        ("Red-Clay Sculpted MX Track", "mx", (228, 92, 34)),
        ("Aerodromo Runway & Taxiway", "runway", (245, 247, 250)),
        ("Aerodromo Technical Club Circuit", "club", (225, 240, 255)),
        ("Isola del Faro Stone Causeway", "causeway", (198, 212, 224)),
    ]
    for label, k, col in legend_rows:
        km = stats["cat_km"].get(k, 0.0)
        draw.rectangle([x0, y + 3, x0 + 20, y + 11], fill=col)
        draw.text((x0 + 28, y), f"{label}", fill=(224, 232, 242), font=f_body)
        draw.text((W - 82, y), f"{km:5.2f} km", fill=(168, 212, 255), font=f_body)
        y += 19

    y += 6
    draw.line([(x0, y), (W - 20, y)], fill=(55, 72, 96), width=1)
    y += 10
    draw.text((x0, y), "STRUCTURES, TRAFFIC & VEGETATION", fill=(255, 218, 120), font=f_head)
    y += 20
    for line in [
        f"Bridges/Viaducts/Overpasses: {stats['bridge_count']}  (Cyan/White)",
        f"Tunnels (2) + Rock Gallery (1): {stats['tunnel_count']}  (Yellow/Pink)",
        f"Traffic Lanes: {stats['traffic_lane_count']} directed ({stats['traffic_closed_count']} closed loops)",
        f"Trees: {stats['tree_count']:,}  (Violations: {stats['tree_violations']})",
        f"  Pine:{stats['species_counts'][0]} Cyp:{stats['species_counts'][1]} Olv:{stats['species_counts'][2]} Spr:{stats['species_counts'][3]} Plm:{stats['species_counts'][4]}",
    ]:
        draw.text((x0, y), line, fill=(215, 226, 238), font=f_body)
        y += 17

    y += 6
    draw.line([(x0, y), (W - 20, y)], fill=(55, 72, 96), width=1)
    y += 10
    draw.text((x0, y), "QUANTITATIVE VERIFICATION", fill=(110, 235, 175), font=f_head)
    y += 20
    for line in [
        f"Elevation: min {stats['h_min']} m | max {stats['h_max']} m",
        f"Passo Alto Peak: +{stats['passo_peak']} m | Aerodromo: +{stats['aero_y']} m",
        f"Max Paved Grade: {stats['max_paved_slope_pct']}% ({stats['max_paved_road']})",
        f"Max Offroad Grade: {stats['max_offroad_slope_pct']}% ({stats['max_offroad_road']})",
        f"terrain.bin: {stats['terrain_bytes']:,} B | surface.bin: {stats['surface_bytes']:,} B",
        f"trees.bin: {stats['trees_bytes']:,} B | roads.json: {stats['roads_bytes']:,} B",
    ]:
        draw.text((x0, y), line, fill=(205, 238, 220), font=f_body)
        y += 17

    y += 6
    draw.line([(x0, y), (W - 20, y)], fill=(55, 72, 96), width=1)
    y += 10
    draw.text((x0, y), "TUNNELS & BRIDGES CLEARANCE", fill=(255, 218, 120), font=f_head)
    y += 19
    for tid, fy, ry, ov in stats["tunnel_checks"]:
        draw.text((x0, y), f"Tunnel {tid}: floor {fy}m, roof {ry}m (+{ov}m rock)", fill=(235, 225, 160), font=f_body)
        y += 16
    for bid, bkind, dy, gy_v, cl in stats["bridge_checks"][:7]:
        draw.text((x0, y), f"{bid} ({bkind}): deck {dy}m / below {gy_v}m ({cl:+.1f}m)", fill=(165, 228, 245), font=f_body)
        y += 16

    y += 6
    draw.line([(x0, y), (W - 20, y)], fill=(55, 72, 96), width=1)
    y += 10
    draw.text((x0, y), "FAST-TRAVEL HUBS (M1-M6) & SECTORS", fill=(255, 218, 120), font=f_head)
    y += 19
    for h in stats["hubs"]:
        draw.text((x0, y), f"{h['code']} {h['name']} ({h['x']:.0f},{h['z']:.0f}, y={h['y']:.1f}m, h={h['h']:.0f})", fill=(200, 232, 220), font=f_body)
        y += 16
    y += 4
    for s in stats["sectors"]:
        draw.text((x0, y), f"SEC {s['name']}: {s['distM']:.0f} m ({s['surf']})", fill=(250, 224, 130), font=f_body)
        y += 16

    bx0, by0, bw, bh = 28, map_h + 34, W - 56, bot_h - 56
    draw.text((bx0, map_h + 10), "ELEVATION PROFILE: SW Dunes/MX -> Passo Alto (+290m) -> Valle Pini -> Aerodromo (+18m) -> Porto Corsa (+10m) -> Ocean (-24m)", fill=(215, 228, 245), font=f_head)
    draw.rectangle([bx0, by0, bx0 + bw, by0 + bh], fill=(22, 30, 44), outline=(65, 84, 110), width=1)

    prof_wp = [(-1165.0, 755.0), (-1140.0, -1120.0), (140.0, -700.0), (1190.0, -105.0), (480.0, 1210.0), (480.0, 1820.0)]
    prof_pts = resample_polyline_2d(prof_wp, step_m=15.0, closed=False)
    prof_h = sample_grid(H, prof_pts[:, 0], prof_pts[:, 1])

    for elev in (0, 100, 200, 300):
        py = by0 + bh - int(round((elev - (-30.0)) / 340.0 * bh))
        draw.line([(bx0, py), (bx0 + bw, py)], fill=(45, 62, 84), width=1)
        draw.text((bx0 + 4, py - 12), f"{elev} m", fill=(130, 155, 185), font=f_small)

    poly = [(bx0, by0 + bh)]
    line_pts = []
    for i, hv in enumerate(prof_h):
        px_i = bx0 + int(round(i / max(len(prof_h) - 1, 1) * bw))
        py_i = by0 + bh - int(round((hv - (-30.0)) / 340.0 * bh))
        poly.append((px_i, py_i))
        line_pts.append((px_i, py_i))
    poly.append((bx0 + bw, by0 + bh))
    draw.polygon(poly, fill=(44, 78, 112))
    draw.line(line_pts, fill=(108, 206, 255), width=2)

    out_png.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_png)


# ---------------------------------------------------------------------------
# Main Pipeline
# ---------------------------------------------------------------------------
def main():
    t0 = time.time()
    print("=== Costa Corsa 4.0 x 4.0 km Open World Builder ===")

    coords = -HALF_M + np.arange(GRID, dtype=np.float64) * STEP_M
    xx, zz = np.meshgrid(coords, coords)

    print("[1/7] Building Mediterranean-Alpine coastlines, deep ocean, bay, island, river & topography...")
    stream_pts = build_stream_centerline()
    H_base, land_dist, stream_d, aero_flat = build_base_terrain(xx, zz, stream_pts)

    print("[2/7] Constructing interconnected ~65 km road network definitions...")
    roads = build_road_definitions()

    print("[3/7] Two-pass hierarchical road-to-terrain grading, MX sculpting, tunnels & bridges...")
    u16_terrain, H_quant = grade_terrain_and_roads(H_base, roads, land_dist)

    print("[4/7] Rasterizing 12-ID surface map (surface.bin)...")
    S = build_surface_map(xx, zz, H_quant, land_dist, stream_d, aero_flat, roads)

    print("[5/7] Generating deterministic right-hand closed traffic lane splines...")
    traffic_lanes = build_traffic_lanes(roads, H_quant)

    print("[6/7] Generating hubs, zones, sectors & strictly-excluded trees (trees.bin)...")
    hubs, zones, sectors = build_hubs_zones_sectors(roads, H_quant)
    trees_i16 = generate_trees(xx, zz, H_quant, S, land_dist, roads)

    payload, _ = build_roads_json_payload(roads, traffic_lanes, hubs, zones, sectors, len(trees_i16))

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    (OUT_DIR / "terrain.bin").write_bytes(u16_terrain.tobytes())
    (OUT_DIR / "surface.bin").write_bytes(S.tobytes())
    (OUT_DIR / "trees.bin").write_bytes(trees_i16.tobytes())
    (OUT_DIR / "roads.json").write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")

    print("[7/7] Reading back baked files, running quantitative checks & rendering cartographic audit map...")
    stats, H_disk, S_disk, trees_disk, data_disk = verify_baked_outputs(OUT_DIR)
    render_baked_audit_map(H_disk, S_disk, trees_disk, data_disk, stats, AUDIT_PNG)

    dt = time.time() - t0
    print(f"\nDONE in {dt:.2f}s!")
    print(json.dumps(stats, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
