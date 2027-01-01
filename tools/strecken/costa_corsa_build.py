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
from PIL import Image, ImageDraw, ImageFilter, ImageFont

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
        - 175.0 * np.exp(-((xx - 565.0) / 185.0) ** 2)   # Sheltered Marina Cove (clean water inside mole!)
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

    # Porto Corsa Harbor Mole / Breakwater (crisp ~14 m stone breakwater quay following mole road!)
    mole_ctrl_base = [
        (430.0, 1208.0),
        (495.0, 1278.0),
        (630.0, 1340.0),
        (735.0, 1342.0),
        (690.0, 1265.0),
        (615.0, 1200.0),
    ]
    mole_pts = resample_polyline_2d(catmull_rom_2d(mole_ctrl_base, closed=False, samples_per_seg=18), step_m=6.0, closed=False)
    mole_dist, _ = rasterize_polyline_dist(mole_pts, pad_m=32.0, closed=False)
    mole_local = mole_dist < 30.0
    mole_land = 7.2 - mole_dist   # Crisp ~14 m wide stone breakwater quay (no 68 m grassy hill!)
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

    # Carve SE Coastal Ravine smoothly beneath Autostrada Viadotto Orientale & Coastal Corniche crossing (+1490, +585)
    ravine_pts = np.array([[1100.0, 490.0], [1335.0, 635.0], [1490.0, 585.0], [1615.0, 650.0]])
    rav_d, _ = rasterize_polyline_dist(ravine_pts, pad_m=150.0, closed=False)
    rav_cut = np.where(rav_d < 149.0, 14.0 * (1.0 - smoothstep(22.0, 132.0, rav_d)), 0.0)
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

    # --- 7. Natural Ridged Multifractal Alpine Crags + Soft-Knee Peak Compression (ZERO flat-topped mesas!) ---
    summit_r = np.hypot(xx + 1140.0, zz + 1120.0)
    r_n1 = 1.0 - np.abs(fbm_2d(xx, zz, base_period=360.0, octaves=4, seed=4101))
    r_n2 = 1.0 - np.abs(fbm_2d(xx, zz, base_period=135.0, octaves=3, seed=4102))
    r_n3 = 1.0 - np.abs(make_value_noise_2d(xx, zz, 58.0, seed=4103))
    # Smooth soft-knee compression above 256 m into natural jagged Alpine crags (295..308 m)
    knee = 256.0
    cap_field = 294.0 + 11.5 * (r_n1 ** 1.7) * (0.55 + 0.45 * r_n2) + 2.5 * (r_n3 ** 1.8)
    headroom = np.maximum(cap_field - knee, 16.0)
    over = np.maximum(H - knee, 0.0)
    H_soft = knee + headroom * np.tanh(over / headroom)
    H = np.where(H > knee, H_soft, H)
    # Add crisp high-altitude Alpine crag relief outside Passo Alto Summit road core
    crag_mask = smoothstep(235.0, 275.0, H) * smoothstep(95.0, 230.0, summit_r)
    H = H + crag_mask * ((r_n2 - 0.5) * 9.0 + (r_n3 - 0.5) * 4.0)

    # Calibrate Passo Alto Summit (-1140, -1120) cleanly to +290.5 m
    cur_peak = float(sample_grid(H, -1140.0, -1120.0))
    target_peak = 290.5
    H += (target_peak - cur_peak) * np.exp(-(summit_r / 340.0) ** 2)

    # Keep narrow stone harbor mole cleanly above sea (+2.6 m flat stone quay deck)
    H = np.where(mole_local & (mole_land > 0.0) & (~sea_mask), np.maximum(H, 2.6 * smoothstep(0.0, 3.8, mole_land)), H)

    # Final safety guard well above soft-knee peaks so ZERO hard plateau clipping occurs!
    H = np.clip(H, -24.0, 309.2)
    return H, land_dist, stream_d, aero_flat, mole_dist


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
            {"id": "bridge_auto_se", "kind": "viaduct", "p0": (1590.0, 455.0), "p1": (1235.0, 725.0), "clearance": 11.5, "arch": 6.0},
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
        (-1020.0, 1175.0),  # Dry land West approach & Bay Shore junction
        (-920.0, 1152.0),   # Bay Arch Viaduct West dry-land abutment
        (-480.0, 1148.0),   # Over South Bay & Faro Causeway (+19.2 m!)
        (-110.0, 1155.0),
        (55.0, 1175.0),     # Bay Arch Viaduct East dry-land approach & Porto West entry
        (285.0, 1202.0),
        (480.0, 1210.0),    # Porto Corsa Marina waterfront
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
        tier=1, bridge=True, grade_max=0.085,
        bridge_spans=[
            {
                "id": "bridge_bay_viaduct", "kind": "viaduct",
                "p0": (-935.0, 1156.0), "p1": (15.0, 1170.0),
                "clearance": 17.5, "arch": 8.0, "deck_peak": 19.2,
                "ensure_dry_abutments": True, "dry_margin": 20.0,
            },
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
    # Sweeps cleanly NW past (-220,-358) -> (-370,-445) -> (-465,-555) so >= 75 m clear of Passo Basso Canyon!
    valle_rally_ctrl = [
        (-100.0, -320.0),   # Valle Pini T-junction
        (-220.0, -358.0),
        (-370.0, -445.0),
        (-465.0, -555.0),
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
        "valle_rally_main", "Valle Pini Rallye Schotter-Etappe", "rally",
        SURF_GRAVEL, 7.2, 2, True, "none", valle_rally_ctrl,
        tier=1, bridge=True, grade_max=0.16,
        bridge_spans=[
            {"id": "bridge_valle_stone", "kind": "arch_stone", "p0": (-315.0, -636.0), "p1": (-175.0, -650.0), "clearance": 9.5, "arch": 1.4, "max_abut_slope": 0.050},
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

    # 10. PORTO CORSA MULTI-BLOCK HARBOR TOWN GRID (crisp 6.4-7.4 m Riviera streets, Old Town Cobble, Harbor Mole)
    add_road(
        "porto_corso_w", "Corso Garibaldi West", "city",
        SURF_ASPHALT_SMOOTH, 7.2, 2, False, "dashed2",
        [(130.0, 1055.0), (280.0, 1050.0), (436.0, 1045.0)],
        tier=2, grade_max=0.09, pin_end=True,
    )
    add_road(
        "porto_corso_e", "Corso Garibaldi Ost", "city",
        SURF_ASPHALT_SMOOTH, 7.2, 2, False, "dashed2",
        [(524.0, 1045.0), (695.0, 1040.0), (885.0, 1025.0), (985.0, 1095.0)],
        tier=2, grade_max=0.09, pin_start=True, pin_end=True,
    )
    add_road(
        "porto_via_mercanti", "Via dei Mercanti (Mittelachse)", "city",
        SURF_ASPHALT_SMOOTH, 6.6, 2, False, "dashed2",
        [(145.0, 955.0), (315.0, 945.0), (480.0, 935.0), (680.0, 940.0), (875.0, 945.0)],
        tier=2, grade_max=0.10,
    )
    add_road(
        "porto_via_alta", "Via Panoramica Nord", "city",
        SURF_ASPHALT_SMOOTH, 7.0, 2, False, "dashed2",
        [(155.0, 855.0), (325.0, 830.0), (480.0, 825.0), (675.0, 830.0), (865.0, 855.0), (1075.0, 965.0)],
        tier=2, grade_max=0.10, pin_end=True,
    )
    add_road(
        "porto_st_west", "Via Occidentale", "city",
        SURF_ASPHALT_SMOOTH, 6.8, 2, False, "dashed2",
        [(155.0, 855.0), (145.0, 955.0), (135.0, 1055.0), (150.0, 1185.0)],
        tier=2, grade_max=0.10, pin_end=True,
    )
    add_road(
        "porto_st_midw", "Via San Giorgio", "city",
        SURF_ASPHALT_SMOOTH, 6.4, 2, False, "dashed2",
        [(315.0, 830.0), (315.0, 945.0), (310.0, 1050.0), (310.0, 1202.0)],
        tier=2, grade_max=0.10, pin_end=True,
    )
    add_road(
        "porto_via_porto_s", "Via del Porto (Marina-Achse)", "city",
        SURF_ASPHALT_SMOOTH, 7.4, 2, False, "dashed2",
        [(480.0, 1089.0), (480.0, 1150.0), (480.0, 1210.0)],
        tier=2, grade_max=0.135, pin_start=True, pin_end=True,
    )
    add_road(
        "porto_via_porto_n", "Via del Porto Nord & Überführung", "city",
        SURF_ASPHALT_SMOOTH, 7.4, 2, False, "dashed2",
        [(480.0, 1001.0), (480.0, 825.0), (475.0, 675.0), (465.0, 510.0)],
        tier=2, bridge=True, grade_max=0.125, pin_start=True,
        bridge_spans=[
            {"id": "bridge_overpass_porto", "kind": "overpass", "p0": (480.0, 816.0), "p1": (465.0, 515.0), "clearance": 7.6, "arch": 7.6, "flat_crown": True},
        ],
    )
    add_road(
        "porto_st_est1", "Via San Marco", "city",
        SURF_ASPHALT_SMOOTH, 6.6, 2, False, "dashed2",
        [(675.0, 830.0), (680.0, 940.0), (685.0, 1040.0), (695.0, 1195.0)],
        tier=2, grade_max=0.10, pin_end=True,
    )
    add_road(
        "porto_st_est2", "Via Levante", "city",
        SURF_ASPHALT_SMOOTH, 6.6, 2, False, "dashed2",
        [(865.0, 855.0), (875.0, 945.0), (885.0, 1025.0), (890.0, 1148.0)],
        tier=2, grade_max=0.10, pin_end=True,
    )

    # Borgo Antico Cobblestone Old Town Loop + Inner Cobble Switchback Alley
    # Northern arc at z=728 passes cleanly UNDER full-height bridge_overpass_porto (>= 7.0 m girder clearance!)
    oldtown_ctrl = [
        (345.0, 975.0),
        (320.0, 880.0),
        (390.0, 756.0),
        (480.0, 728.0),
        (575.0, 734.0),
        (705.0, 805.0),
        (765.0, 915.0),
        (680.0, 995.0),
        (540.0, 980.0),
        (425.0, 1005.0),
    ]
    add_road(
        "porto_oldtown_cobble", "Borgo Antico (Altstadt-Kopfstein)", "cobble",
        SURF_COBBLE, 6.6, 2, True, "cobble", oldtown_ctrl,
        tier=2, grade_max=0.115,
    )
    add_road(
        "porto_oldtown_alley", "Vicolo del Castello (Altstadt-Gasse)", "cobble",
        SURF_COBBLE, 6.0, 1, False, "cobble",
        [(395.0, 915.0), (495.0, 875.0), (595.0, 895.0), (655.0, 845.0), (575.0, 734.0)],
        tier=2, grade_max=0.12,
    )

    # Harbor Mole / Breakwater Quay Loop (narrow stone breakwater)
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
        SURF_COBBLE, 7.0, 2, False, "cobble", mole_ctrl,
        tier=2, grade_max=0.06, pin_start=True, pin_end=True,
    )

    # 11. SOUTH BAY SHORE ROAD & ISOLA DEL FARO STONE CAUSEWAY (dry-land abutments on BOTH ends!)
    bay_shore_ctrl = [
        (-1020.0, 1175.0),
        (-825.0, 1025.0),
        (-615.0, 945.0),
        (-480.0, 915.0),    # Dry mainland Causeway junction!
        (-295.0, 955.0),
        (-85.0, 1065.0),
        (55.0, 1175.0),
    ]
    add_road(
        "bay_shore_road", "Strada della Baia (Bucht-Uferstraße)", "country",
        SURF_ASPHALT_WORN, 7.6, 2, False, "dashed2", bay_shore_ctrl,
        tier=2, grade_max=0.09, pin_start=True, pin_end=True,
    )

    faro_causeway_pts = np.array([
        [-480.0, 915.0],    # Dry mainland north approach
        [-480.0, 1148.0],   # Passes cleanly UNDER Bay Arch Viaduct (+19.2 m) at deck y = +5.8 m!
        [-480.0, 1340.0],
        [-480.0, 1445.0],   # Dry island south approach
    ])
    add_road(
        "faro_causeway", "Dammbrücke Isola del Faro", "causeway",
        SURF_COBBLE, 7.5, 2, False, "solid2", None,
        tier=2, raw_pts=faro_causeway_pts, bridge=True, grade_max=0.06,
        pin_start=True, pin_end=True,
        bridge_spans=[
            {
                "id": "bridge_faro_causeway", "kind": "causeway",
                "p0": (-480.0, 932.0), "p1": (-480.0, 1438.0),
                "clearance": 6.0, "arch": 1.2, "deck_peak": 5.8,
                "ensure_dry_abutments": True, "dry_margin": 18.0,
            },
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
        [(-1705.0, -300.0), (-1625.0, -292.0), (-1595.0, -145.0), (-1515.0, -110.0), (-1495.0, -175.0), (-1465.0, -230.0)],
        tier=2, grade_max=0.138, pin_start=True, pin_end=True,
    )
    add_road(
        "ic_valle_nord", "Anschluss Valle Pini Nord", "boulevard",
        SURF_ASPHALT_SMOOTH, 8.6, 2, False, "dashed2",
        [(-190.0, -1655.0), (-205.0, -1465.0), (-195.0, -1285.0)],
        tier=2, grade_max=0.125, pin_start=True, pin_end=True,
    )
    add_road(
        "ic_aerodromo", "Anschluss Aerodromo Ost", "boulevard",
        SURF_ASPHALT_SMOOTH, 8.8, 2, False, "dashed2",
        [(1668.0, -340.0), (1610.0, -455.0), (1545.0, -560.0)],
        tier=2, grade_max=0.12, pin_start=True, pin_end=True,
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

    # 15. PASSO ALTO EXTRA ALPINE ROUTES (Passo Basso Canyon separated >=75m from Valle Pini + Clean ~88-deg T-junction!)
    passo_basso_ctrl = [
        (-1025.0, -445.0),
        (-835.0, -495.0),
        (-655.0, -435.0),
        (-535.0, -345.0),
        (-395.0, -315.0),
        (-255.0, -304.0),
        (-145.0, -270.0),
        (-110.0, -245.0),   # Joins Via Centrale cleanly (ZERO parallel overlap with valle_rally_main!)
    ]
    add_road(
        "passo_basso_canyon", "Passo Basso Schlucht-Verbindung", "touge",
        SURF_ASPHALT_WORN, 7.4, 2, False, "dashed2", passo_basso_ctrl,
        tier=2, grade_max=0.13, pin_start=True, pin_end=True,
    )

    # Clean ~88-deg North-South T-Junction connector linking Via Centrale (-110,-245) to Valle Pini (-100,-320)
    add_road(
        "valle_pini_access", "Valle Pini Zufahrt (T-Kreuzung)", "country",
        SURF_ASPHALT_WORN, 7.2, 2, False, "dashed2",
        [(-110.0, -245.0), (-105.0, -282.0), (-100.0, -320.0)],
        tier=2, grade_max=0.11, pin_start=True, pin_end=True,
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
    # Terminates cleanly at Via Centrale (-155, -258) at ~82 deg (eliminating Valle Pini 3-way pileup!)
    enduro_west_ctrl = [
        (-955.0, 560.0),    # Dune & Dirt Park NE exit
        (-810.0, 385.0),
        (-680.0, 225.0),
        (-520.0, 115.0),
        (-365.0, 15.0),
        (-320.0, -40.0),    # Torrente Pini Riverbed Ford!
        (-255.0, -145.0),
        (-185.0, -222.0),
        (-155.0, -258.0),   # Clean ~82 deg T-junction onto Via Centrale!
    ]
    add_road(
        "enduro_river_west", "Forst-Enduro & Flussfurt West", "dirt",
        SURF_ENDURO_DIRT, 5.5, 1, False, "none", enduro_west_ctrl,
        tier=2, grade_max=0.18, pin_start=False, pin_end=True,
    )

    # Branches cleanly ~84 deg SE from valle_rally_main at (-118, -685) (eliminating 6.9 deg parallel double crossing!)
    enduro_pine_ctrl = [
        (-118.0, -685.0),   # Clean ~84 deg T-junction east of Stone Arch Bridge
        (-45.0, -615.0),
        (95.0, -650.0),
        (225.0, -700.0),
        (365.0, -830.0),
        (515.0, -885.0),
        (655.0, -955.0),
        (805.0, -825.0),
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
        (-1320.0, 485.0),
        (-1065.0, 485.0),
        (-905.0, 585.0),
        (-875.0, 775.0),
        (-915.0, 975.0),
        (-1065.0, 1110.0),
        (-1285.0, 1135.0),
        (-1415.0, 1025.0),
        (-1415.0, 795.0),
        (-1415.0, 645.0),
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
    Cross-section: flat over width*0.65 (wider on Passo Alto hairpins + subtle 3.5% inward banking),
    smoothstep embankment blend out to outer_r.
    """
    pts = road["pts_xz"]
    y = road["y"]
    w = road["width"]
    closed = road["closed"]
    n = len(pts)
    seg_n = n if closed else n - 1

    is_passo_west = (road["id"] == "passo_west_touge")
    inner_r = w * 0.88 if is_passo_west else w * 0.65
    outer_r = w * 2.45 if is_passo_west else w * 2.2

    # Compute smooth inward hairpin banking (~3.5% positive camber) for Passo Alto West switchbacks
    bank_arr = np.zeros(n, dtype=np.float64)
    if is_passo_west and n >= 5:
        kappa = np.zeros(n, dtype=np.float64)
        for i in range(1, n - 1):
            vp = pts[i] - pts[i - 1]
            vn = pts[i + 1] - pts[i]
            lp = math.hypot(vp[0], vp[1])
            ln = math.hypot(vn[0], vn[1])
            if lp > 1e-4 and ln > 1e-4:
                tx0, tz0 = vp[0] / lp, vp[1] / lp
                tx1, tz1 = vn[0] / ln, vn[1] / ln
                cross_y = tx0 * tz1 - tz0 * tx1  # >0 = RIGHT turn in (+X East, +Z South)
                kappa[i] = cross_y / max(0.5 * (lp + ln), 1.0)
        for _ in range(6):
            k_new = kappa.copy()
            k_new[1:-1] = 0.25 * kappa[:-2] + 0.5 * kappa[1:-1] + 0.25 * kappa[2:]
            kappa = k_new
        bank_mag = 0.036 * smoothstep(0.005, 0.018, np.abs(kappa))
        bank_arr = np.sign(kappa) * bank_mag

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
    best_bank = np.zeros((bh, bw), dtype=np.float64)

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
        lb = bank_arr[i] + proj * (bank_arr[j] - bank_arr[i])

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
            if is_passo_west:
                sub_b = best_bank[lz0:lz1, lx0:lx1]
                sub_b[mask] = lb[mask]
                best_bank[lz0:lz1, lx0:lx1] = sub_b

    if is_passo_west:
        # Inward positive camber: outer shoulder HIGHER, inner shoulder LOWER (~3.5%)
        bank_fade = 1.0 - smoothstep(w * 0.72, w * 1.45, best_d)
        best_y = best_y - best_bank * np.clip(best_u, -w * 0.65, w * 0.65) * bank_fade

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


def compute_road_profile(H, road, land_dist=None):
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
    elif road["id"] == "vineyard_east":
        # Smoothly blend vineyard_east down to exact 18.0 m starting 35 m BEFORE Club Circuit kerb (825, 225)!
        i_flat = find_closest_idx(pts, (790.0, 218.0))
        for k_p in range(i_flat, n):
            pins[k_p] = 18.0
    elif road["id"] == "vineyard_ridge":
        i_flat = find_closest_idx(pts, (860.0, 384.0))
        for k_p in range(i_flat, n):
            pins[k_p] = 18.0

    exclude_grade = np.zeros(n, dtype=bool)

    y = smooth_and_limit_profile(
        pts, y, max_grade=road["grade_max"], closed=closed,
        smooth_iters=18, pinned_indices=pins
    )

    for b in road["bridge_spans"]:
        idxs = get_span_indices(pts, b["p0"], b["p1"], closed=closed)
        # Auto-extend marine bridge abutments smoothly onto dry land (land_dist >= dry_margin)
        if b.get("ensure_dry_abutments") and land_dist is not None and not closed and len(idxs) >= 3:
            dry_m = float(b.get("dry_margin", 18.0))
            i0, i1 = idxs[0], idxs[-1]
            # Limit walk so we stay strictly between adjacent road junctions
            min_i = 2
            max_i = n - 3
            if b["id"] == "bridge_bay_viaduct":
                min_i = find_closest_idx(pts, (-1005.0, 1172.0))
                max_i = find_closest_idx(pts, (45.0, 1174.0))
            while i0 > min_i and float(sample_grid(land_dist, pts[i0, 0], pts[i0, 1])) < dry_m:
                i0 -= 1
            while i1 < max_i and float(sample_grid(land_dist, pts[i1, 0], pts[i1, 1])) < dry_m:
                i1 += 1
            idxs = list(range(i0, i1 + 1))

        b["idxs"] = idxs
        m = len(idxs)
        if m < 3:
            continue
        span_pts = pts[idxs]
        span_len = max(polyline_length_2d(span_pts, closed=False), 1.0)
        y0 = float(y[idxs[0]])
        y1 = float(y[idxs[-1]])

        # Cap excessive abutment elevation delta on stone arch bridge (brings max slope <= 9.0%!)
        if "max_abut_slope" in b:
            max_dy = float(b["max_abut_slope"]) * span_len
            if abs(y0 - y1) > max_dy:
                ym = 0.5 * (y0 + y1)
                sgn = 1.0 if y0 > y1 else -1.0
                y0 = ym + sgn * 0.5 * max_dy
                y1 = ym - sgn * 0.5 * max_dy

        ts = np.linspace(0.0, 1.0, m)
        arch = float(b.get("arch", 4.0))
        if "deck_peak" in b:
            peak = float(b["deck_peak"])
            base_line = y0 * (1.0 - ts) + y1 * ts
            if b["kind"] == "causeway":
                # Smooth C1 flat-deck causeway plateau (zero derivative blow-up at abutments!)
                w_plat = smoothstep(0.0, 0.22, ts) * smoothstep(1.0, 0.78, ts)
                deck = base_line * (1.0 - w_plat) + peak * w_plat
            else:
                # Smooth C2 raised-cosine arch for Bay Viaduct (max slope <= 5.5%!)
                bump = 0.5 * (1.0 - np.cos(2.0 * math.pi * ts))
                deck = base_line + (peak - 0.5 * (y0 + y1)) * bump
        elif b["kind"] == "overpass":
            # Measure max terrain/road height under span so girder clearance is guaranteed >= 5.2 m!
            if b.get("flat_crown"):
                c0, c1 = int(0.28 * m), int(0.68 * m)
                h_under = float(np.max(sample_grid(H, span_pts[c0:c1 + 1, 0], span_pts[c0:c1 + 1, 1])))
                base_mid = 0.5 * (y0 + y1)
                need_arch = max(arch, (h_under + float(b.get("clearance", 8.8))) - base_mid)
                arch_env = smoothstep(0.0, 0.36, ts) * smoothstep(1.0, 0.64, ts)
            else:
                mid_pt = pts[idxs[m // 2]]
                h_under = float(sample_grid(H, mid_pt[0], mid_pt[1]))
                base_mid = 0.5 * (y0 + y1)
                need_arch = max(arch, (h_under + float(b.get("clearance", 8.5))) - base_mid)
                arch_env = 0.5 * (1.0 - np.cos(2.0 * math.pi * ts))
            deck = y0 * (1.0 - ts) + y1 * ts + need_arch * arch_env
            terr_span = sample_grid(H, span_pts[:, 0], span_pts[:, 1])
            deck = np.maximum(deck, terr_span + 0.35 * smoothstep(0.0, 0.06, ts) * smoothstep(1.0, 0.94, ts))
            deck[0] = y0
            deck[-1] = y1
        elif b["kind"] == "arch_stone":
            deck = y0 * (1.0 - ts) + y1 * ts + arch * np.sin(ts * math.pi)
        else:
            # Smooth C2 viaduct arch (zero slope kink at abutments)
            deck = y0 * (1.0 - ts) + y1 * ts + arch * (0.5 * (1.0 - np.cos(2.0 * math.pi * ts)))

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
            # Keep k=0..2 and m-3..m-1 (12 m portal mouths) graded flush to road floor!
            if 3 <= k <= m - 4:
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


def _grade_flush_portal_or_abutment_cut(H, pts, y, w, closed, center_idx, in_sign,
                                        s_min_out=-14.0, s_max_in=12.0, lat_flat_mult=0.58, lat_outer_mult=1.38):
    """Grade terrain H flush with road floor across [s_min_out..s_max_in] along a portal or abutment."""
    n = len(pts)
    # Gather road nodes spanning roughly -24 m .. +24 m around center_idx
    step_span = 5
    seq_idxs = []
    for off in range(-step_span, step_span + 1):
        idx = center_idx + off * in_sign
        if closed:
            idx %= n
        elif idx < 0 or idx >= n:
            continue
        seq_idxs.append(idx)
    if len(seq_idxs) < 2:
        return

    c_pos = seq_idxs.index(center_idx)
    sub_pts = pts[seq_idxs]
    sub_y = y[seq_idxs]
    seg_lens = np.hypot(np.diff(sub_pts[:, 0]), np.diff(sub_pts[:, 1]))
    s_cum = np.concatenate([[0.0], np.cumsum(seg_lens)])
    s_cum -= s_cum[c_pos]  # s = 0 at portal/abutment, <0 outside on approach, >0 inside span!

    lat_flat = w * lat_flat_mult
    lat_outer = w * lat_outer_mult
    pad = lat_outer + 6.0
    minx = max(0, int(math.floor((np.min(sub_pts[:, 0]) - pad + HALF_M) / STEP_M)))
    maxx = min(GRID - 1, int(math.ceil((np.max(sub_pts[:, 0]) + pad + HALF_M) / STEP_M)))
    minz = max(0, int(math.floor((np.min(sub_pts[:, 1]) - pad + HALF_M) / STEP_M)))
    maxz = min(GRID - 1, int(math.ceil((np.max(sub_pts[:, 1]) + pad + HALF_M) / STEP_M)))
    if minx > maxx or minz > maxz:
        return

    xs = -HALF_M + np.arange(minx, maxx + 1, dtype=np.float64) * STEP_M
    zs = -HALF_M + np.arange(minz, maxz + 1, dtype=np.float64) * STEP_M
    gx, gz = np.meshgrid(xs, zs)

    best_d = np.full_like(gx, lat_outer + 2.0)
    best_y = np.zeros_like(gx)
    best_s = np.full_like(gx, 1e6)

    for k in range(len(sub_pts) - 1):
        p0, p1 = sub_pts[k], sub_pts[k + 1]
        vx, vz = p1[0] - p0[0], p1[1] - p0[1]
        v2 = max(vx * vx + vz * vz, 1e-6)
        proj = np.clip(((gx - p0[0]) * vx + (gz - p0[1]) * vz) / v2, 0.0, 1.0)
        d = np.hypot(gx - (p0[0] + proj * vx), gz - (p0[1] + proj * vz))
        mask = d < best_d
        if np.any(mask):
            best_d[mask] = d[mask]
            best_y[mask] = sub_y[k] + proj[mask] * (sub_y[k + 1] - sub_y[k])
            best_s[mask] = s_cum[k] + proj[mask] * (s_cum[k + 1] - s_cum[k])

    w_long = smoothstep(s_min_out - 4.0, s_min_out, best_s) * smoothstep(s_max_in + 4.0, s_max_in, best_s)
    w_lat = 1.0 - smoothstep(lat_flat, lat_outer, best_d)
    blend = w_long * w_lat
    sub_H = H[minz:maxz + 1, minx:maxx + 1]
    H[minz:maxz + 1, minx:maxx + 1] = sub_H * (1.0 - blend) + best_y * blend


def enforce_tunnel_overburden_and_bridge_clearance(H, roads, land_dist):
    """
    1. Tunnels: delay mountain overburden strictly to interior nodes (k >= 5..m-6 AND planar inward dist > 18 m)
       and grade terrain floor FLUSH with approach road for +/-12 m past all 4 portal mouths!
    2. Bridges: gate clearance excavation strictly to s_along > pad + 12.0 AND L - s_along > pad + 12.0,
       and grade flush abutment pads at every bridge p0/p1 so |startDY|, |endDY| < 0.05 m!
    """
    for road in roads:
        pts = road["pts_xz"]
        y = road["y"]
        w = road["width"]
        closed = road["closed"]
        n_rd = len(pts)

        for t in road["tunnel_spans"]:
            idxs = t.get("idxs", [])
            m = len(idxs)
            if m < 12:
                continue
            t_pts = pts[idxs]
            t_y = y[idxs]
            overb = float(t.get("overburden", 20.0))
            pad = w * 2.6

            # Unit inward vectors from start (p0) and end (p1) portals
            v0 = t_pts[1] - t_pts[0]
            l0 = max(math.hypot(v0[0], v0[1]), 1e-6)
            in0x, in0z = v0[0] / l0, v0[1] / l0
            v1 = t_pts[-2] - t_pts[-1]
            l1 = max(math.hypot(v1[0], v1[1]), 1e-6)
            in1x, in1z = v1[0] / l1, v1[1] / l1

            # Step A: Interior mountain overburden strictly for k in [2 .. m-3] with steep planar portal guard
            for k in range(2, m - 2):
                env_k = min(smoothstep_scalar(1.5, 4.5, k), smoothstep_scalar(1.5, 4.5, (m - 1) - k))
                if env_k < 0.02:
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
                # Steep planar half-space portal guard: 0.0 m overburden at mouth (d_in <= 5.5 m), full ridge roof by 20 m!
                d_in0 = (gx - t_pts[0, 0]) * in0x + (gz - t_pts[0, 1]) * in0z
                d_in1 = (gx - t_pts[-1, 0]) * in1x + (gz - t_pts[-1, 1]) * in1z
                env_plane = smoothstep(5.5, 20.0, np.minimum(d_in0, d_in1))
                env = env_k * env_plane
                min_roof = ly + overb * env * (1.0 - smoothstep(w * 0.75, pad, d))
                sub_H = H[sminz:smaxz + 1, sminx:smaxx + 1]
                mask = (d < pad) & (env > 1e-4)
                sub_H[mask] = np.maximum(sub_H[mask], min_roof[mask])
                H[sminz:smaxz + 1, sminx:smaxx + 1] = sub_H

            # Step B: Grade flush portal approach & mouth throat (-13 m outside .. +4.5 m inside headwall)
            step_dir = 1 if ((idxs[1] - idxs[0]) % n_rd) == 1 else -1
            _grade_flush_portal_or_abutment_cut(
                H, pts, y, w, closed, idxs[0], step_dir,
                s_min_out=-13.0, s_max_in=4.5, lat_flat_mult=0.58, lat_outer_mult=1.35
            )
            _grade_flush_portal_or_abutment_cut(
                H, pts, y, w, closed, idxs[-1], -step_dir,
                s_min_out=-13.0, s_max_in=4.5, lat_flat_mult=0.58, lat_outer_mult=1.35
            )

        for b in road["bridge_spans"]:
            idxs = b.get("idxs", [])
            m = len(idxs)
            if m < 5:
                continue
            b_pts = pts[idxs]
            b_y = y[idxs]
            step_dir = 1 if ((idxs[1] - idxs[0]) % n_rd) == 1 else -1

            if b["kind"] != "overpass":
                clr = float(b.get("clearance", 10.0))
                pad = w * 1.65
                seg_l = np.hypot(np.diff(b_pts[:, 0]), np.diff(b_pts[:, 1]))
                s_pts = np.concatenate([[0.0], np.cumsum(seg_l)])
                L_br = float(s_pts[-1])
                v0 = b_pts[1] - b_pts[0]
                l0 = max(math.hypot(v0[0], v0[1]), 1e-6)
                t0x, t0z = v0[0] / l0, v0[1] / l0
                v1 = b_pts[-1] - b_pts[-2]
                l1 = max(math.hypot(v1[0], v1[1]), 1e-6)
                t1x, t1z = v1[0] / l1, v1[1] / l1
                guard = pad + 12.0

                for k in range(m - 1):
                    s_mid = 0.5 * (s_pts[k] + s_pts[k + 1])
                    if s_mid < guard - pad or (L_br - s_mid) < guard - pad:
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

                    # STRICT abutment guard: excavation ONLY when s_along > pad + 12.0 AND L - s_along > pad + 12.0!
                    s_along = s_pts[k] + proj * seg_l[k]
                    s_pl0 = (gx - b_pts[0, 0]) * t0x + (gz - b_pts[0, 1]) * t0z
                    s_pl1 = (b_pts[-1, 0] - gx) * t1x + (b_pts[-1, 1] - gz) * t1z
                    s_from_start = np.minimum(s_along, s_pl0)
                    s_from_end = np.minimum(L_br - s_along, s_pl1)
                    abut_env = smoothstep(guard, guard + 18.0, s_from_start) * smoothstep(guard, guard + 18.0, s_from_end)

                    sub_H = H[sminz:smaxz + 1, sminx:smaxx + 1]
                    sub_ld = land_dist[sminz:smaxz + 1, sminx:smaxx + 1]
                    max_ground = ly - clr * abut_env * (1.0 - smoothstep(w * 0.55, pad, d))
                    floor_cap = np.where(sub_ld < 0.0, np.minimum(sub_H, -3.0), np.maximum(max_ground, 2.5))
                    mask = (d < pad) & (abut_env > 1e-4)
                    sub_H[mask] = np.minimum(sub_H[mask], floor_cap[mask])
                    H[sminz:smaxz + 1, sminx:smaxx + 1] = sub_H

            # Flush embankment pad right under BOTH bridge abutments (all 9 bridges!)
            _grade_flush_portal_or_abutment_cut(
                H, pts, y, w, closed, idxs[0], step_dir,
                s_min_out=-9.0, s_max_in=2.0, lat_flat_mult=0.68, lat_outer_mult=1.55
            )
            _grade_flush_portal_or_abutment_cut(
                H, pts, y, w, closed, idxs[-1], -step_dir,
                s_min_out=-9.0, s_max_in=2.0, lat_flat_mult=0.68, lat_outer_mult=1.55
            )


def _grade_flat_pad(H, xx, zz, cx, cz, target_y, r_in, r_out):
    d = np.hypot(xx - cx, zz - cz)
    blend = 1.0 - smoothstep(r_in, r_out, d)
    H[:] = H * (1.0 - blend) + target_y * blend


def grade_terrain_and_roads(H, xx, zz, roads, land_dist):
    """Two-pass hierarchical terrain grading + MX sculpting + tunnel/bridge clearance + Uint16 sync."""
    # Pass 1: Tier 1 Primary Spine
    tier1 = [r for r in roads if r["tier"] == 1]
    for r in tier1:
        compute_road_profile(H, r, land_dist=land_dist)
    for r in tier1:
        apply_road_grading_to_heightfield(H, r, exclude_mask_pts=r["exclude_grade"])

    # Pass 2: Tier 2 Connectors, Town Grid, Branches, Enduro, MX
    # Order major urban/gravel spines BEFORE side streets/trails that cross them so junctions stay flush!
    tier2_priority = {
        "porto_via_porto_n": 0, "porto_via_porto_s": 0, "via_centrale_south": 0,
        "porto_corso_w": 1, "porto_corso_e": 1, "porto_via_alta": 1,
        "porto_via_mercanti": 2, "porto_st_west": 2, "porto_st_midw": 2, "porto_st_est1": 2, "porto_st_est2": 2,
        "porto_oldtown_cobble": 3, "porto_oldtown_alley": 4,
        "monte_pini_gravel": 2, "enduro_pine_ridge": 4,
    }
    tier2 = sorted([r for r in roads if r["tier"] == 2], key=lambda r: tier2_priority.get(r["id"], 3))
    for r in tier2:
        compute_road_profile(H, r, land_dist=land_dist)
        if r["mx_sculpt"]:
            apply_mx_obstacles(r)
        taper = 22.0 if (r["pin_start"] or r["pin_end"]) else 0.0
        apply_road_grading_to_heightfield(H, r, exclude_mask_pts=r["exclude_grade"], junction_taper_m=taper)

    # Pass 3: Re-assert Tier 1 surface cleanliness on high-speed arteries, roundabouts & Passo Alto hairpins!
    for r in tier1:
        if r["id"] in ("aero_runway", "aero_taxiway", "aero_club_circuit", "autostrada_ring", "passo_west_touge", "passo_panoramica_est", "porto_piazza_rbt", "central_roundabout"):
            apply_road_grading_to_heightfield(H, r, exclude_mask_pts=r["exclude_grade"])

    # Pass 3B: Re-blend Autostrada sliproad interchanges & Porto Marina axis cleanly into post-Pass-3 terrain!
    for r in tier2:
        if r["id"] in ("ic_passo_west", "ic_aerodromo", "ic_porto_nord", "ic_centrale", "ic_dune_west", "ic_valle_nord", "porto_via_porto_s"):
            compute_road_profile(H, r, land_dist=land_dist)
            taper_3b = 10.0 if r["id"].startswith("ic_") else 14.0
            apply_road_grading_to_heightfield(H, r, exclude_mask_pts=r["exclude_grade"], junction_taper_m=taper_3b)

    # Pass 4: Enforce Tunnel Overburden (open +/-12 m portals) & Bridge Clearance (flush abutments)
    enforce_tunnel_overburden_and_bridge_clearance(H, roads, land_dist)

    # Pass 4A: Guarantee ZERO terrain clips through interior bridge decks (k=1..m-2) without touching abutments!
    for r in roads:
        pts = r["pts_xz"]
        y = r["y"]
        w = r["width"]
        for b in r["bridge_spans"]:
            if b["kind"] == "overpass":
                continue
            idxs = b.get("idxs", [])
            m = len(idxs)
            if m < 5:
                continue
            b_pts = pts[idxs]
            b_y = y[idxs]
            for k in range(1, m - 2):
                # Never poke above deck under interior deck footprint
                p0, p1 = b_pts[k], b_pts[k + 1]
                r_c = w * 0.52
                sminx = max(0, int(math.floor((min(p0[0], p1[0]) - r_c + HALF_M) / STEP_M)))
                smaxx = min(GRID - 1, int(math.ceil((max(p0[0], p1[0]) + r_c + HALF_M) / STEP_M)))
                sminz = max(0, int(math.floor((min(p0[1], p1[1]) - r_c + HALF_M) / STEP_M)))
                smaxz = min(GRID - 1, int(math.ceil((max(p0[1], p1[1]) + r_c + HALF_M) / STEP_M)))
                if sminx > smaxx or sminz > smaxz:
                    continue
                xs = -HALF_M + np.arange(sminx, smaxx + 1, dtype=np.float64) * STEP_M
                zs = -HALF_M + np.arange(sminz, smaxz + 1, dtype=np.float64) * STEP_M
                gx, gz = np.meshgrid(xs, zs)
                vx, vz = p1[0] - p0[0], p1[1] - p0[1]
                v2 = max(vx * vx + vz * vz, 1e-6)
                proj = np.clip(((gx - p0[0]) * vx + (gz - p0[1]) * vz) / v2, 0.0, 1.0)
                d = np.hypot(gx - (p0[0] + proj * vx), gz - (p0[1] + proj * vz))
                ly = b_y[k] + proj * (b_y[k + 1] - b_y[k])
                # Fade gently from 0 at k=1 start to 0.25m by k=2 so abutments stay exact!
                env_in = min(smoothstep_scalar(0.5, 2.0, k + 0.5), smoothstep_scalar(0.5, 2.0, (m - 1) - (k + 0.5)))
                cap_h = ly - 0.25 * env_in
                sub_H = H[sminz:smaxz + 1, sminx:smaxx + 1]
                mask = (d < r_c) & (env_in > 0.05)
                sub_H[mask] = np.minimum(sub_H[mask], cap_h[mask])
                H[sminz:smaxz + 1, sminx:smaxx + 1] = sub_H

    # Pass 4B: Grade flat panoramic turnouts for Hub M3 Passo Alto (-1118,-1104), M4 Valle Pini (-68,-304) & Piazza del Porto island (480,1045)
    m3_ref_y = float(sample_grid(H, -1118.0, -1104.0))
    _grade_flat_pad(H, xx, zz, -1118.0, -1104.0, m3_ref_y, 9.5, 22.0)
    m4_ref_y = float(sample_grid(H, -68.0, -315.0))
    _grade_flat_pad(H, xx, zz, -68.0, -304.0, m4_ref_y, 8.0, 17.0)
    piazza_rbt = next((r for r in roads if r["id"] == "porto_piazza_rbt"), None)
    if piazza_rbt is not None:
        piazza_ref_y = float(np.mean(sample_grid(H, piazza_rbt["pts_xz"][:, 0], piazza_rbt["pts_xz"][:, 1])))
        _grade_flat_pad(H, xx, zz, 480.0, 1045.0, piazza_ref_y, 20.0, 32.0)

    # Quantize to Uint16 LE so final road Y matches terrain.bin to 5.2 mm precision!
    H = np.clip(H, Y_MIN, Y_MIN + Y_RANGE)
    u16 = np.round(np.clip((H - Y_MIN) / Y_RANGE, 0.0, 1.0) * 65535.0).astype("<u2")
    H_quant = Y_MIN + (u16.astype(np.float64) / 65535.0) * Y_RANGE

    # Sync non-bridge, non-tunnel road Y to exact quantized heightmap + exact abutment/portal sync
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
            # Snap exact bridge abutments & tunnel mouths to H_quant and feather tiny delta smoothly
            for span in (r["bridge_spans"] + r["tunnel_spans"]):
                idxs = span.get("idxs", [])
                m = len(idxs)
                if m < 4:
                    continue
                d0 = float(y_q[idxs[0]] - r["y"][idxs[0]])
                d1 = float(y_q[idxs[-1]] - r["y"][idxs[-1]])
                for k_f in range(min(4, m // 2)):
                    w_f = 1.0 - (k_f / 4.0)
                    r["y"][idxs[k_f]] += d0 * w_f
                    r["y"][idxs[m - 1 - k_f]] += d1 * w_f
            # Guarantee ZERO interior bridge deck nodes dip below H_quant
            for b in r["bridge_spans"]:
                idxs = b.get("idxs", [])
                for k_in in range(1, len(idxs) - 1):
                    idx_b = idxs[k_in]
                    if r["y"][idx_b] < y_q[idx_b] + 0.05:
                        r["y"][idx_b] = float(y_q[idx_b]) + 0.05
            r["y"] = np.where(keep_eng, r["y"], y_q)
            if not r["mx_sculpt"]:
                eng_pins = {i: float(r["y"][i]) for i in range(len(pts)) if keep_eng[i]}
                max_g = 0.145 if r["surf"] in (SURF_COBBLE, SURF_ASPHALT_WORN, SURF_ASPHALT_SMOOTH, SURF_CONCRETE) else 0.205
                r["y"] = smooth_and_limit_profile(pts, r["y"], max_grade=max_g, closed=r["closed"], smooth_iters=2, pinned_indices=eng_pins)

    return u16, H_quant


# ---------------------------------------------------------------------------
# 6. Surface Biome & Road Surface Rasterizer (IDs 0..11)
# ---------------------------------------------------------------------------
def build_surface_map(xx, zz, H, land_dist, stream_d, aero_flat, mole_dist, roads):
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

    # Aerodromo Concrete Aprons tightly aligned around Hangars/ATC & Club Pit Building (SURF_CONCRETE)
    rx0, rz0 = 1190.0, -105.0
    dx_r, dz_r = 1420.0 - 960.0, -630.0 - 420.0
    rl = math.hypot(dx_r, dz_r)
    ux_r, uz_r = dx_r / rl, dz_r / rl
    px_r, pz_r = -uz_r, ux_r
    along_r = (xx - rx0) * ux_r + (zz - rz0) * uz_r
    across_r = (xx - rx0) * px_r + (zz - rz0) * pz_r
    hangar_apron = (along_r > -265.0) & (along_r < 225.0) & (across_r > 14.0) & (across_r < 96.0)
    club_paddock_pad = (along_r > -120.0) & (along_r < 95.0) & (across_r > -162.0) & (across_r < -88.0)
    S[(hangar_apron | club_paddock_pad) & (aero_flat > 0.85)] = SURF_CONCRETE

    # Torrente Pini dry/rocky mountain creek riverbed above sea level (ZERO phantom inland SURF_WATER!)
    creek_bed = (stream_d < 6.5) & (H > 0.5)
    S[creek_bed] = np.where(slope[creek_bed] > 0.24, SURF_ROCK, SURF_GRAVEL)

    # Porto Corsa Marina Crisp 42x20 m Cobblestone Waterfront Promenade (8)
    marina_plaza = (np.abs(xx - 480.0) < 21.0) & (np.abs(zz - 1216.0) < 10.0) & (H > 0.5)
    S[marina_plaza] = SURF_COBBLE

    # Narrow 12-14 m Stone Breakwater Harbor Mole (SURF_ROCK outer riprap + SURF_COBBLE quay, ZERO grass!)
    mole_box = (xx > 445.0) & (xx < 755.0) & (zz > 1252.0) & (zz < 1370.0)
    S[((mole_dist < 16.0) | mole_box) & (H > 0.05)] = SURF_ROCK
    S[(mole_dist < 4.5) & (H > 0.05)] = SURF_COBBLE

    # Graded Hub Turnouts (M3 Passo Alto summit turnout & M4 Valle Pini gravel staging)
    S[np.hypot(xx + 1118.0, zz + 1104.0) < 11.0] = SURF_ASPHALT_WORN
    S[np.hypot(xx + 68.0, zz + 304.0) < 10.0] = SURF_GRAVEL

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
            if len(idxs) > 6:
                for idx in idxs[3:-3]:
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

    # Strictly enforce Ocean / Water ONLY where yM <= 0.05
    S[H <= 0.05] = SURF_WATER
    return S


# ---------------------------------------------------------------------------
# 7. Deterministic Right-Hand Closed Traffic Lane Generator (25 Closed Loops!)
# ---------------------------------------------------------------------------
def _curvature_downsample_indices(pts_xyz, closed=False, min_step=10.0, max_step=28.0, angle_thresh_deg=4.2):
    pts = np.asarray(pts_xyz, dtype=np.float64)
    n = len(pts)
    if n <= 4:
        return list(range(n))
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
    return selected


def build_traffic_lanes(roads, H_quant):
    road_map = {r["id"]: r for r in roads}
    lanes = []

    def get_sub(rid, p_start=None, p_end=None, reverse=False):
        r = road_map[rid]
        pts = r["pts_xz"]
        if p_start is None and p_end is None:
            out = pts.copy()
            out = out[::-1] if reverse else out
            return (rid, out)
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
        return (rid, out)

    def stitch_closed_loop(named_segments):
        """Stitch [(rid, seg_xz), ...] into a uniform closed polyline while preserving exact per-point rid!"""
        all_pts = []
        all_rids = []
        for rid, seg in named_segments:
            if len(seg) < 2:
                continue
            if all_pts and np.hypot(*(seg[0] - all_pts[-1][-1])) < 4.0:
                seg = seg[1:]
            if len(seg) > 0:
                all_pts.append(seg)
                all_rids.extend([rid] * len(seg))
        joined = np.vstack(all_pts)
        # Compute cumulative arc length and track exact source rid per arc-length interval
        work = np.vstack([joined, joined[0:1]])
        diffs = np.diff(work, axis=0)
        seg_lens = np.hypot(diffs[:, 0], diffs[:, 1])
        keep = np.concatenate([[True], seg_lens > 1e-5])
        work_k = work[keep]
        rids_k = [all_rids[i] for i in range(len(all_rids)) if keep[i]] + [all_rids[0]]
        diffs_k = np.diff(work_k, axis=0)
        lens_k = np.hypot(diffs_k[:, 0], diffs_k[:, 1])
        cum = np.concatenate([[0.0], np.cumsum(lens_k)])
        total = float(cum[-1])
        n_steps = max(8, int(round(total / 8.0)))
        s_new = np.linspace(0.0, total, n_steps, endpoint=False)
        x_new = np.interp(s_new, cum, work_k[:, 0])
        z_new = np.interp(s_new, cum, work_k[:, 1])
        res = np.column_stack([x_new, z_new])
        seg_idx = np.clip(np.searchsorted(cum, s_new, side="right") - 1, 0, len(rids_k) - 2)
        res_rids = [rids_k[int(si)] for si in seg_idx]
        # Gentle 1-pass smoothing so corners stay cleanly ON the paved road!
        res = smooth_polyline_2d(res, closed=True, iterations=1, weight=0.18)
        return res, res_rids

    def eval_exact_lane_y(pts_xz, pts_rids):
        """
        Sample every traffic waypoint against exact bilinear H_quant + exact segment-interpolated
        bridges[] deck / tunnels[] floor ONLY on that waypoint's own source road_id!
        """
        y = sample_grid(H_quant, pts_xz[:, 0], pts_xz[:, 1])
        rids_arr = np.asarray(pts_rids, dtype=object)
        for rid in set(pts_rids):
            r = road_map.get(rid)
            if r is None:
                continue
            spans = r["bridge_spans"] + r["tunnel_spans"]
            if not spans:
                continue
            m_idx = np.where(rids_arr == rid)[0]
            if len(m_idx) == 0:
                continue
            sub_xz = pts_xz[m_idx]
            r_pts = r["pts_xz"]
            r_y = r["y"]
            tol = r["width"] * 0.72
            for span in spans:
                idxs = span.get("idxs", [])
                if len(idxs) < 2:
                    continue
                s_pts = r_pts[idxs]
                s_y = r_y[idxs]
                a_x = s_pts[:-1, 0][None, :]
                a_z = s_pts[:-1, 1][None, :]
                v_x = (s_pts[1:, 0] - s_pts[:-1, 0])[None, :]
                v_z = (s_pts[1:, 1] - s_pts[:-1, 1])[None, :]
                v2 = np.maximum(v_x * v_x + v_z * v_z, 1e-6)
                px = sub_xz[:, 0:1]
                pz = sub_xz[:, 1:2]
                proj = np.clip(((px - a_x) * v_x + (pz - a_z) * v_z) / v2, 0.0, 1.0)
                cx = a_x + proj * v_x
                cz = a_z + proj * v_z
                d = np.hypot(px - cx, pz - cz)
                best_k = np.argmin(d, axis=1)
                rows_i = np.arange(len(sub_xz))
                best_d = d[rows_i, best_k]
                best_p = proj[rows_i, best_k]
                hit = best_d < tol
                if np.any(hit):
                    bk = best_k[hit]
                    bp = best_p[hit]
                    interp_y = s_y[bk] + bp * (s_y[bk + 1] - s_y[bk])
                    y[m_idx[hit]] = interp_y
        return y

    def add_lane(lid, road_id_ref, dir_sign, speed_kmh, density, closed, pts_xz, pts_rids, offset_m, max_step=22.0):
        shifted = offset_polyline_right_2d(pts_xz, offset_m, closed=closed)
        shifted = smooth_polyline_2d(shifted, closed=closed, iterations=1, weight=0.14)
        y0 = eval_exact_lane_y(shifted, pts_rids)
        pts_3d = np.column_stack([shifted[:, 0], y0, shifted[:, 1]])
        sel = _curvature_downsample_indices(pts_3d, closed=closed, min_step=8.0, max_step=max_step, angle_thresh_deg=3.0)
        final_xz = shifted[sel]
        final_rids = [pts_rids[i] for i in sel]
        # Re-evaluate EXACT elevation on final exported coordinates (< 0.01 m error!)
        final_y = eval_exact_lane_y(final_xz, final_rids)
        lanes.append({
            "id": lid,
            "roadId": road_id_ref,
            "dir": int(dir_sign),
            "speedKmh": int(speed_kmh),
            "density": round(float(density), 2),
            "closed": bool(closed),
            "pts": [[round(float(final_xz[i, 0]), 2), round(float(final_y[i]), 2), round(float(final_xz[i, 1]), 2)] for i in range(len(final_xz))],
        })

    # 1..4. Autostrada Corsa (4 Directed Closed Highway Lanes — safe clearance from 0.30 m median + tight 12 m chord step!)
    auto_pts = resample_polyline_2d(road_map["autostrada_ring"]["pts_xz"], step_m=8.0, closed=True)
    auto_rids = ["autostrada_ring"] * len(auto_pts)
    add_lane("tl_auto_cw_slow", "autostrada_ring", 1, 110, 1.0, True, auto_pts, auto_rids, 5.30, max_step=12.0)
    add_lane("tl_auto_cw_fast", "autostrada_ring", 1, 145, 0.75, True, auto_pts, auto_rids, 2.35, max_step=12.0)
    add_lane("tl_auto_ccw_slow", "autostrada_ring", -1, 110, 1.0, True, auto_pts[::-1], auto_rids[::-1], 5.30, max_step=12.0)
    add_lane("tl_auto_ccw_fast", "autostrada_ring", -1, 145, 0.75, True, auto_pts[::-1], auto_rids[::-1], 2.35, max_step=12.0)

    # 5..6. Roundabouts (CCW European flow)
    piazza_pts = resample_polyline_2d(road_map["porto_piazza_rbt"]["pts_xz"], step_m=8.0, closed=True)
    add_lane("tl_rbt_piazza", "porto_piazza_rbt", 1, 32, 0.9, True, piazza_pts, ["porto_piazza_rbt"] * len(piazza_pts), 2.0)
    cent_pts = resample_polyline_2d(road_map["central_roundabout"]["pts_xz"], step_m=8.0, closed=True)
    add_lane("tl_rbt_centrale", "central_roundabout", 1, 38, 0.9, True, cent_pts, ["central_roundabout"] * len(cent_pts), 2.1)

    # 7..8. Porto Corsa Outer Urban Ring
    porto_ring, porto_rids = stitch_closed_loop([
        get_sub("coastal_corniche", (150.0, 1185.0), (890.0, 1148.0)),
        get_sub("porto_st_est2", (890.0, 1148.0), (865.0, 855.0)),
        get_sub("porto_via_alta", (865.0, 855.0), (155.0, 855.0)),
        get_sub("porto_st_west", (155.0, 855.0), (150.0, 1185.0)),
    ])
    add_lane("tl_porto_ring_ccw", "porto_via_alta", 1, 45, 1.1, True, porto_ring, porto_rids, 1.65)
    add_lane("tl_porto_ring_cw", "porto_via_alta", -1, 45, 1.0, True, porto_ring[::-1], porto_rids[::-1], 1.65)

    # 9..10. Porto Corsa Inner Marina-Corso Loop
    porto_inner, pi_rids = stitch_closed_loop([
        get_sub("coastal_corniche", (480.0, 1210.0), (695.0, 1195.0)),
        get_sub("porto_st_est1", (695.0, 1195.0), (685.0, 1040.0)),
        get_sub("porto_corso_e", (685.0, 1040.0), (524.0, 1045.0)),
        get_sub("porto_piazza_rbt", (524.0, 1045.0), (480.0, 1089.0)),
        get_sub("porto_via_porto_s", (480.0, 1089.0), (480.0, 1210.0)),
    ])
    add_lane("tl_porto_inner_1", "porto_corso_e", 1, 40, 0.9, True, porto_inner, pi_rids, 1.65)
    add_lane("tl_porto_inner_2", "porto_corso_e", -1, 40, 0.85, True, porto_inner[::-1], pi_rids[::-1], 1.65)

    # 11. Porto Old Town Cobblestone Loop
    ot_pts = resample_polyline_2d(road_map["porto_oldtown_cobble"]["pts_xz"], step_m=8.0, closed=True)
    add_lane("tl_oldtown_cobble", "porto_oldtown_cobble", 1, 28, 0.55, True, ot_pts, ["porto_oldtown_cobble"] * len(ot_pts), 1.5)

    # 12..13. Grand Coastal Corniche + Bay Viaduct + East Cliffside + Autostrada Loop
    grand_coast, gc_rids = stitch_closed_loop([
        get_sub("coastal_corniche", (-1020.0, 1175.0), (1545.0, -560.0)),
        get_sub("ic_aerodromo", (1545.0, -560.0), (1668.0, -340.0)),
        get_sub("autostrada_ring", (1668.0, -340.0), (-1510.0, 235.0), reverse=False),
        get_sub("ic_dune_west", (-1510.0, 235.0), (-1495.0, 565.0)),
        get_sub("coastal_corniche", (-1495.0, 565.0), (-1020.0, 1175.0)),
    ])
    add_lane("tl_grand_coast_1", "coastal_corniche", 1, 80, 0.95, True, grand_coast, gc_rids, 2.3)
    add_lane("tl_grand_coast_2", "coastal_corniche", -1, 80, 0.90, True, grand_coast[::-1], gc_rids[::-1], 2.3)

    # 14..15. Bay Shore & Bay Arch Viaduct Scenic Loop
    bay_loop, bay_rids = stitch_closed_loop([
        get_sub("coastal_corniche", (-1020.0, 1175.0), (55.0, 1175.0)),
        get_sub("bay_shore_road", (55.0, 1175.0), (-1020.0, 1175.0)),
    ])
    add_lane("tl_bay_scenic_1", "bay_shore_road", 1, 62, 0.85, True, bay_loop, bay_rids, 2.0)
    add_lane("tl_bay_scenic_2", "bay_shore_road", -1, 62, 0.80, True, bay_loop[::-1], bay_rids[::-1], 2.0)

    # 16..17. Isola del Faro Lighthouse Loop
    faro_pts = resample_polyline_2d(road_map["faro_island_loop"]["pts_xz"], step_m=8.0, closed=True)
    faro_rids = ["faro_island_loop"] * len(faro_pts)
    add_lane("tl_faro_1", "faro_island_loop", 1, 35, 0.5, True, faro_pts, faro_rids, 1.7)
    add_lane("tl_faro_2", "faro_island_loop", -1, 35, 0.45, True, faro_pts[::-1], faro_rids[::-1], 1.7)

    # 18..19. Vineyard & Olive Hills Country Loop
    vine_loop, vn_rids = stitch_closed_loop([
        get_sub("vineyard_south", (-12.0, 260.0), (1075.0, 965.0)),
        get_sub("porto_via_alta", (1075.0, 965.0), (155.0, 855.0)),
        get_sub("via_centrale_south", (155.0, 855.0), (-36.0, 302.0)),
        get_sub("central_roundabout", (-36.0, 302.0), (-12.0, 260.0)),
    ])
    add_lane("tl_vineyard_1", "vineyard_south", 1, 64, 0.75, True, vine_loop, vn_rids, 1.65)
    add_lane("tl_vineyard_2", "vineyard_south", -1, 64, 0.75, True, vine_loop[::-1], vn_rids[::-1], 1.65)

    # 20..21. Passo Alto Grand Alpine Touge Loop
    alpine_loop, al_rids = stitch_closed_loop([
        get_sub("passo_west_touge", (-1465.0, -230.0), (-1140.0, -1120.0)),
        get_sub("passo_panoramica_est", (-1140.0, -1120.0), (1545.0, -560.0)),
        get_sub("coastal_corniche", (1545.0, -560.0), (1075.0, 965.0)),
        get_sub("vineyard_south", (1075.0, 965.0), (-12.0, 260.0)),
        get_sub("central_roundabout", (-12.0, 260.0), (-60.0, 212.0)),
        get_sub("via_centrale", (-60.0, 212.0), (-1465.0, -230.0)),
    ])
    add_lane("tl_alpine_grand_1", "passo_west_touge", 1, 66, 0.7, True, alpine_loop, al_rids, 1.9)
    add_lane("tl_alpine_grand_2", "passo_west_touge", -1, 66, 0.7, True, alpine_loop[::-1], al_rids[::-1], 1.9)

    # 22..23. Passo Basso Canyon & West Mountain Loop
    canyon_loop, cn_rids = stitch_closed_loop([
        get_sub("passo_west_touge", (-1465.0, -230.0), (-1025.0, -445.0)),
        get_sub("passo_basso_canyon", (-1025.0, -445.0), (-110.0, -245.0)),
        get_sub("via_centrale", (-110.0, -245.0), (-1465.0, -230.0)),
    ])
    add_lane("tl_canyon_1", "passo_basso_canyon", 1, 62, 0.65, True, canyon_loop, cn_rids, 1.8)
    add_lane("tl_canyon_2", "passo_basso_canyon", -1, 62, 0.65, True, canyon_loop[::-1], cn_rids[::-1], 1.8)

    # 24..25. West Valley & Central Commuter Loop
    west_comm, wc_rids = stitch_closed_loop([
        get_sub("via_centrale", (-60.0, 212.0), (-1465.0, -230.0)),
        get_sub("ic_passo_west", (-1465.0, -230.0), (-1705.0, -300.0)),
        get_sub("autostrada_ring", (-1705.0, -300.0), (-175.0, 558.0), reverse=True),
        get_sub("ic_centrale", (-175.0, 558.0), (-92.0, 296.0)),
        get_sub("central_roundabout", (-92.0, 296.0), (-60.0, 212.0)),
    ])
    add_lane("tl_west_comm_1", "via_centrale", 1, 78, 0.85, True, west_comm, wc_rids, 2.2)
    add_lane("tl_west_comm_2", "via_centrale", -1, 78, 0.80, True, west_comm[::-1], wc_rids[::-1], 2.2)

    return lanes


# ---------------------------------------------------------------------------
# 8. Fast-Travel Hubs (M1..M6), Zones & 4 Spontaneous Sector Timers
# ---------------------------------------------------------------------------
def build_hubs_zones_sectors(roads, H_quant):
    road_map = {r["id"]: r for r in roads}

    def road_point_xy(rid, target_xy):
        r = road_map[rid]
        pts = r["pts_xz"]
        idx = find_closest_idx(pts, target_xy)
        return round(float(pts[idx, 0]), 2), round(float(r["y"][idx]), 2), round(float(pts[idx, 1]), 2)

    # M1 Porto Corsa Marina: Stone harbor mole quay (>130 m from traffic) facing Yachts + Bay + Townhouses + Isola del Faro!
    m1_x, m1_y, m1_z = road_point_xy("porto_harbor_mole", (650.0, 1340.0))
    m1_h = 282.0

    # M2 Aerodromo & Club Paddock: Concrete taxiway/runway apron (>500 m from traffic) facing Pit Building + ATC + 3 Hangars + Alps!
    m2_x, m2_y, m2_z = road_point_xy("aero_taxiway", (945.0, 268.0))
    m2_h = 32.0

    # M3 Passo Alto (+290 m): Graded panoramic turnout (-1118,-1104) (>22 m from traffic) facing Refuge + Belvedere + Pass Descent!
    m3_x, m3_z = -1118.0, -1104.0
    m3_y = round(float(sample_grid(H_quant, m3_x, m3_z)), 2)
    m3_h = 238.0

    # M4 Valle Pini Rally: Gravel staging turnout (-68,-304) (~33 m ESE of T-junction, >55 m from traffic) facing Canopies + Chalets + Stone Arch Bridge!
    m4_x, m4_z = -68.0, -304.0
    m4_y = round(float(sample_grid(H_quant, m4_x, m4_z)), 2)
    m4_h = 316.0

    # M5 Dune & Dirt MX-Park: Backed ~24 m in front of MX start gantry facing full MX Start Gantry + Tabletop + Dunes + Viewing Deck!
    mx_rd = road_map["mx_track_main"]
    mx_n = len(mx_rd["pts_xz"])
    mx_idx = (0 - 4) % mx_n
    m5_x = round(float(mx_rd["pts_xz"][mx_idx, 0]), 2)
    m5_y = round(float(mx_rd["y"][mx_idx]), 2)
    m5_z = round(float(mx_rd["pts_xz"][mx_idx, 1]), 2)
    m5_h = heading_deg(mx_rd["pts_xz"][0, 0] - m5_x, mx_rd["pts_xz"][0, 1] - m5_z)

    # M6 Isola del Faro: Causeway arrival near (-480, 1395) (~50 m from traffic) facing Red-White Lighthouse + Keeper's Villa + Bay dead-ahead!
    m6_x, m6_y, m6_z = road_point_xy("faro_causeway", (-480.0, 1395.0))
    m6_h = 178.0

    hubs = [
        {"id": "m1", "code": "M1", "name": "Porto Corsa Marina", "x": m1_x, "y": m1_y, "z": m1_z, "h": m1_h, "desc": "Hafenpromenade, Altstadt-Kopfstein & Küsten-Boulevard"},
        {"id": "m2", "code": "M2", "name": "Aerodromo & Club Paddock", "x": m2_x, "y": m2_y, "z": m2_z, "h": m2_h, "desc": "1,15 km Beton-Startbahn, Taxiway & Club-Driftkurs"},
        {"id": "m3", "code": "M3", "name": "Passo Alto Gipfel (+290 m)", "x": m3_x, "y": m3_y, "z": m3_z, "h": m3_h, "desc": "Seealpen-Passhöhe, 7 Serpentinen & Steinschlag-Galerie"},
        {"id": "m4", "code": "M4", "name": "Valle Pini Rallye-Start", "x": m4_x, "y": m4_y, "z": m4_z, "h": m4_h, "desc": "Rallye-Schotteretappen, Steinbogenbrücke & Forst-Enduro"},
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
        build_sector("valle_rally", "Valle Pini Schotter-WP", "gravel", "valle_rally_main", 0.011, 0.985, n_cps=8, gate_w=14.0),
        build_sector("autostrada_ring", "Autostrada Vollrunde", "asphalt", "autostrada_ring", 0.0, 0.992, n_cps=10, gate_w=24.0),
        build_sector("aero_drag", "Aerodromo 1-km Drag Strip", "concrete", "aero_runway", 0.06, 0.935, n_cps=4, gate_w=32.0),
    ]

    return hubs, zones, sectors


# ---------------------------------------------------------------------------
# 9. Strictly-Excluded Multi-Species Tree Placement (Bilinear Grounded!)
# ---------------------------------------------------------------------------
def generate_trees(xx, zz, H, S, land_dist, mole_dist, roads, hubs):
    """Place ~29,000-31,500 dense multi-species trees with EXACT bilinear grounding (|dy|<=0.018m) and ZERO road/landmark/barn/water violations."""
    gy, gx = np.gradient(H, STEP_M)
    slope = np.hypot(gx, gy)

    no_tree_strict = np.zeros((GRID, GRID), dtype=bool)
    no_tree_strict |= (H <= 1.6)
    no_tree_strict |= np.isin(S, [
        SURF_WATER, SURF_MX_CLAY, SURF_CONCRETE,
        SURF_ASPHALT_SMOOTH, SURF_ASPHALT_WORN,
        SURF_GRAVEL, SURF_ENDURO_DIRT, SURF_COBBLE,
    ])
    no_tree_strict |= (slope > 0.68)
    no_tree_strict |= (H > 266.0)

    # Exclude entire MX Bowl
    no_tree_strict |= (np.hypot((xx + 1165.0) / 255.0, (zz - 755.0) / 235.0) < 1.0)

    # Exclude entire Aerodromo Runway + Hangars/ATC + Taxiway + Club Circuit complex
    rx0, rz0 = 1190.0, -105.0
    dx_r, dz_r = 1420.0 - 960.0, -630.0 - 420.0
    rl = math.hypot(dx_r, dz_r)
    ux, uz = dx_r / rl, dz_r / rl
    px, pz = -uz, ux
    along = (xx - rx0) * ux + (zz - rz0) * uz
    across = (xx - rx0) * px + (zz - rz0) * pz
    no_tree_strict |= (np.abs(along) < 640.0) & (across > -170.0) & (across < 118.0)
    no_tree_strict |= (np.abs(along + 45.0) < 340.0) & (across > -470.0) & (across < -120.0)

    # Exclude Porto Corsa Downtown Core & entire Harbor Mole / Marina Quay!
    no_tree_strict |= (xx > 110.0) & (xx < 935.0) & (zz > 740.0) & (zz < 1265.0)
    no_tree_strict |= (mole_dist < 24.0)
    no_tree_strict |= (xx > 390.0) & (xx < 780.0) & (zz > 1185.0) & (zz < 1385.0)

    # Separate coastal/water margin mask (checked on 3x3 neighborhood so no tree ever stands in water/shoreline)
    water_or_core = (H <= 1.6) | (S == SURF_WATER) | (mole_dist < 24.0) | ((xx > 110.0) & (xx < 935.0) & (zz > 740.0) & (zz < 1265.0))

    # Explicit landmark, camp, building, barn & hub footprint exclusion zones
    excl_circles = [
        # WRC Service Park & Valle Pini Camp (canopies, chalets, log piles)
        (-87.5, -341.5, 26.0),
        (-66.0, -334.0, 18.0),
        (-46.0, -330.0, 18.0),
        (-74.0, -360.0, 18.0),
        (-42.0, -355.0, 18.0),
        (-146.0, -366.0, 18.0),
        (-112.0, -388.0, 18.0),
        (-18.0, -378.0, 18.0),
        (-96.0, -356.0, 15.0),
        (-128.0, -354.0, 15.0),
        (-58.0, -382.0, 15.0),
        (-162.0, -390.0, 15.0),
        (-86.0, -398.0, 15.0),
        # Passo Alto Summit Refuge, Belvedere Terrace, Comm Mast & M3 Turnout
        (-1140.0, -1120.0, 34.0),
        (-1138.0, -1086.0, 20.0),
        (-1170.0, -1094.0, 24.0),
        (-1132.0, -1158.0, 18.0),
        (-1118.0, -1104.0, 20.0),
        # Isola del Faro Lighthouse & Keeper's Villa
        (-478.0, 1593.0, 26.0),
        (-455.0, 1582.0, 22.0),
        # MX Viewing Deck & Roundabout Monuments
        (-1160.0, 558.0, 20.0),
        (480.0, 1045.0, 56.0),
        (-60.0, 260.0, 62.0),
    ]
    # Add Vigneti vineyard terraced retaining wall footprints (matches costa_corsa_szene.py seed 4209)
    rng_v = np.random.default_rng(4209)
    for wz in range(180, 560, 48):
        for wx in range(110, 740, 68):
            vcx = wx + float(rng_v.uniform(-14.0, 14.0))
            vcz = wz + float(rng_v.uniform(-10.0, 10.0))
            _ = rng_v.uniform(22.0, 34.0)
            _ = rng_v.uniform(-0.35, 0.35)
            excl_circles.append((vcx, vcz, 18.0))
    # Add ALL 6 Fast-Travel Hubs
    for hb in hubs:
        excl_circles.append((float(hb["x"]), float(hb["z"]), 20.0))
    # Add ALL 5 Barn Finds (scheunen.json) + open front driveway apron (+Z = (sin h, -cos h))!
    barns_path = OUT_DIR / "scheunen.json"
    if barns_path.exists():
        try:
            bdata = json.loads(barns_path.read_text(encoding="utf-8"))
            for bn in bdata.get("barns", []):
                bx, bz = float(bn["x"]), float(bn["z"])
                hrad = math.radians(float(bn.get("hDeg", 0.0)))
                fx, fz = math.sin(hrad), -math.cos(hrad)
                excl_circles.append((bx, bz, 20.0))
                excl_circles.append((bx + fx * 15.0, bz + fz * 15.0, 13.5))
                excl_circles.append((bx + fx * 27.0, bz + fz * 27.0, 10.5))
        except Exception as exc:
            print(f"[WARN] Could not parse scheunen.json for tree exclusions: {exc}")

    for ecx, ecz, erad in excl_circles:
        no_tree_strict |= ((xx - ecx) ** 2 + (zz - ecz) ** 2) < (erad * erad)

    # Tight grid corridor around roads (exact sub-meter segment clearance happens in vectorized pass below!)
    road_clear = np.zeros((GRID, GRID), dtype=bool)
    for r in roads:
        pts = r["pts_xz"]
        n = len(pts)
        seg_n = n if r["closed"] else n - 1
        rad = r["width"] * 0.5 + (4.2 if r["kind"] in ("highway", "runway", "club", "mx") else 2.8)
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

    no_tree = no_tree_strict | road_clear

    rng = np.random.default_rng(20260420)
    trees = []
    n_grove = fbm_2d(xx, zz, base_period=280.0, octaves=3, seed=5555)
    n_clump = fbm_2d(xx, zz, base_period=85.0, octaves=2, seed=7731)

    cell = 8.4  # Lush Mediterranean-Alpine forest grid (~2.25x denser candidates -> ~30,000 grounded trees!)
    nx = int(SIZE_M / cell)
    nz = int(SIZE_M / cell)

    for iz_c in range(nz):
        base_z = -HALF_M + (iz_c + 0.5) * cell
        for ix_c in range(nx):
            base_x = -HALF_M + (ix_c + 0.5) * cell
            tx = base_x + rng.uniform(-0.44 * cell, 0.44 * cell)
            tz = base_z + rng.uniform(-0.44 * cell, 0.44 * cell)
            if abs(tx) > HALF_M - 15.0 or abs(tz) > HALF_M - 15.0:
                continue

            gix = int(round((tx + HALF_M) / STEP_M))
            giz = int(round((tz + HALF_M) / STEP_M))
            if gix < 2 or gix >= GRID - 2 or giz < 2 or giz >= GRID - 2:
                continue
            if no_tree[giz, gix] or np.any(water_or_core[giz - 1:giz + 2, gix - 1:gix + 2]):
                continue

            h_val = float(sample_grid(H, tx, tz))
            if h_val <= 1.6 or h_val > 266.0:
                continue
            s_val = int(S[giz, gix])
            sl_val = float(slope[giz, gix])
            grove = float(n_grove[giz, gix])
            clump = float(n_clump[giz, gix])

            prob = 0.0
            kind = TREE_MED_PINE
            scale = 1.0

            if s_val == SURF_PINE_FLOOR:
                prob = 0.56 + 0.24 * grove + 0.12 * clump
                if h_val > 110.0:
                    kind = TREE_SPRUCE if rng.random() < 0.78 else TREE_MED_PINE
                    scale = rng.uniform(0.82, 1.52)
                else:
                    kind = TREE_MED_PINE if rng.random() < 0.74 else TREE_SPRUCE
                    scale = rng.uniform(0.80, 1.48)
            elif s_val == SURF_GRASS:
                if (tx > -160.0) and (tx < 960.0) and (tz > 80.0) and (tz < 740.0):
                    prob = 0.42 + 0.20 * grove + 0.10 * clump
                    r_sp = rng.random()
                    if r_sp < 0.45:
                        kind = TREE_OLIVE
                        scale = rng.uniform(0.72, 1.22)
                    elif r_sp < 0.79:
                        kind = TREE_CYPRESS
                        scale = rng.uniform(0.88, 1.48)
                    else:
                        kind = TREE_MED_PINE
                        scale = rng.uniform(0.84, 1.36)
                elif (tz > 1360.0) and (tx > -730.0) and (tx < -230.0):
                    prob = 0.54
                    kind = TREE_PALM if rng.random() < 0.48 else TREE_MED_PINE
                    scale = rng.uniform(0.78, 1.32)
                elif land_dist[giz, gix] < 150.0 and tz > 660.0:
                    prob = 0.42 + 0.16 * grove
                    kind = TREE_PALM if rng.random() < 0.54 else TREE_MED_PINE
                    scale = rng.uniform(0.82, 1.34)
                else:
                    prob = 0.38 + 0.20 * grove + 0.10 * clump
                    r_sp = rng.random()
                    if h_val > 112.0:
                        kind = TREE_SPRUCE
                        scale = rng.uniform(0.80, 1.40)
                    elif r_sp < 0.46:
                        kind = TREE_MED_PINE
                        scale = rng.uniform(0.80, 1.42)
                    elif r_sp < 0.78:
                        kind = TREE_OLIVE
                        scale = rng.uniform(0.70, 1.20)
                    else:
                        kind = TREE_CYPRESS
                        scale = rng.uniform(0.85, 1.44)
            elif s_val == SURF_SAND:
                if h_val > 2.2 and land_dist[giz, gix] > 14.0:
                    prob = 0.22 + 0.12 * grove
                    kind = TREE_PALM if rng.random() < 0.70 else TREE_MED_PINE
                    scale = rng.uniform(0.75, 1.28)
            elif s_val == SURF_ROCK:
                if 72.0 < h_val < 252.0 and sl_val < 0.62:
                    prob = 0.25 + 0.16 * grove
                    kind = TREE_SPRUCE
                    scale = rng.uniform(0.68, 1.20)

            if rng.random() < prob:
                trees.append((tx, tz, kind, scale))

    # Curated Tuscan Cypress Avenues, Coastal Palm Boulevards & Roadside Pine/Spruce Corridors
    roadside_specs = [
        ("vineyard_south",       TREE_CYPRESS,  16.0,  9.2, 0.96, 1.46),
        ("vineyard_east",        TREE_CYPRESS,  17.0,  9.4, 0.94, 1.42),
        ("vineyard_ridge",       TREE_CYPRESS,  16.0,  9.0, 0.94, 1.44),
        ("via_centrale",         TREE_CYPRESS,  20.0, 10.6, 0.92, 1.40),
        ("via_centrale_south",   TREE_OLIVE,    19.0, 10.4, 0.78, 1.22),
        ("bay_shore_road",       TREE_PALM,     16.0,  9.6, 0.88, 1.34),
        ("coastal_corniche",     TREE_PALM,     20.0, 10.6, 0.86, 1.32),
        ("valle_rally_main",     TREE_MED_PINE, 13.5,  8.8, 0.86, 1.48),
        ("valle_rally_loop",     TREE_MED_PINE, 13.5,  8.6, 0.84, 1.46),
        ("passo_west_touge",     TREE_SPRUCE,   15.0,  9.4, 0.84, 1.44),
        ("passo_panoramica_est", TREE_SPRUCE,   16.0,  9.6, 0.84, 1.44),
        ("autostrada_ring",      TREE_MED_PINE, 19.0, 14.5, 0.90, 1.48),
    ]
    roads_by_id = {x["id"]: x for x in roads}
    for rid, sp_kind, spacing, lat_off, sc_lo, sc_hi in roadside_specs:
        r = roads_by_id.get(rid)
        if not r:
            continue
        pts = resample_polyline_2d(r["pts_xz"], step_m=spacing, closed=r["closed"])
        for side in (-1.0, 1.0):
            off_pts = offset_polyline_right_2d(pts, side * lat_off, closed=r["closed"])
            for p in off_pts:
                tx = float(p[0]) + rng.uniform(-1.3, 1.3)
                tz = float(p[1]) + rng.uniform(-1.3, 1.3)
                gix = int(round((tx + HALF_M) / STEP_M))
                giz = int(round((tz + HALF_M) / STEP_M))
                if 2 <= gix < GRID - 2 and 2 <= giz < GRID - 2:
                    if not no_tree[giz, gix] and not np.any(water_or_core[giz - 1:giz + 2, gix - 1:gix + 2]):
                        trees.append((tx, tz, sp_kind, rng.uniform(sc_lo, sc_hi)))

    # Quantize XZ first and compute EXACT bilinear terrain Y with micro-snap so |dy| <= 0.018 m for 100% of trees!
    bad_surf_arr = np.isin(S, [
        SURF_WATER, SURF_MX_CLAY, SURF_ENDURO_DIRT, SURF_GRAVEL,
        SURF_COBBLE, SURF_ASPHALT_WORN, SURF_ASPHALT_SMOOTH, SURF_CONCRETE,
    ])
    grounded_trees = []
    for tx, tz, kind, sc in trees:
        ix0 = int(round(tx * 4.0))
        iz0 = int(round(tz * 4.0))
        best = None
        best_err = 1e9
        for ox, oz in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1)):
            ixq, izq = ix0 + ox, iz0 + oz
            txq, tzq = ixq * 0.25, izq * 0.25
            if abs(txq) > HALF_M - 15.0 or abs(tzq) > HALF_M - 15.0:
                continue
            gix_q = int(round((txq + HALF_M) / STEP_M))
            giz_q = int(round((tzq + HALF_M) / STEP_M))
            if gix_q < 2 or gix_q >= GRID - 2 or giz_q < 2 or giz_q >= GRID - 2:
                continue
            if bad_surf_arr[giz_q, gix_q] or water_or_core[giz_q, gix_q]:
                continue
            h_bi = float(sample_grid(H, txq, tzq))
            if h_bi <= 1.6:
                continue
            iyq = int(round(h_bi * 20.0))
            err = abs(iyq * 0.05 - h_bi)
            if err < best_err:
                best_err = err
                best = (ixq, iyq, izq, txq, tzq, kind, sc)
            if err <= 0.014:
                break
        if best is not None and best_err <= 0.018:
            grounded_trees.append(best)

    # Exact landmark circle + road segment clearance verification pass!
    seg_p0, seg_p1, seg_r2 = [], [], []
    for r in roads:
        pts = r["pts_xz"]
        n = len(pts)
        seg_n = n if r["closed"] else n - 1
        min_clear = r["width"] * 0.5 + (5.2 if r["kind"] in ("highway", "runway", "club", "mx") else 4.0)
        for i in range(seg_n):
            seg_p0.append(pts[i])
            seg_p1.append(pts[(i + 1) % n])
            seg_r2.append(min_clear * min_clear)
    seg_p0 = np.asarray(seg_p0, dtype=np.float32)
    seg_p1 = np.asarray(seg_p1, dtype=np.float32)
    seg_v = seg_p1 - seg_p0
    seg_v2 = np.maximum(np.sum(seg_v * seg_v, axis=1), 1e-4)
    seg_r2 = np.asarray(seg_r2, dtype=np.float32)
    ec_arr = np.asarray(excl_circles, dtype=np.float32)

    clean_trees = []
    if grounded_trees:
        t_arr = np.asarray([[t[3], t[4]] for t in grounded_trees], dtype=np.float32)
        keep_all = np.ones(len(grounded_trees), dtype=bool)
        # Check landmark/hub/barn exclusion circles vectorially
        dx_c = t_arr[:, None, 0] - ec_arr[None, :, 0]
        dz_c = t_arr[:, None, 1] - ec_arr[None, :, 1]
        keep_all &= ~np.any((dx_c * dx_c + dz_c * dz_c) < (ec_arr[None, :, 2] ** 2), axis=1)

        chunk = 400
        for s0 in range(0, len(grounded_trees), chunk):
            s1 = min(len(grounded_trees), s0 + chunk)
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
            keep_all[s0:s1] &= ~viol

        # Spatial minimum spacing de-clumping (3.8 m min trunk-to-trunk gap so trees never stack on top of each other!)
        kept = [grounded_trees[i] for i in range(len(grounded_trees)) if keep_all[i]]
        rng.shuffle(kept)
        occ = {}
        min_gap2 = 3.8 * 3.8
        inv_g = 1.0 / 4.0
        for t in kept:
            txq, tzq = t[3], t[4]
            gxk, gzk = int(math.floor(txq * inv_g)), int(math.floor(tzq * inv_g))
            too_close = False
            for ox in (-1, 0, 1):
                for oz in (-1, 0, 1):
                    lst = occ.get((gxk + ox, gzk + oz))
                    if not lst:
                        continue
                    for ox_t, oz_t in lst:
                        ddx = txq - ox_t
                        ddz = tzq - oz_t
                        if ddx * ddx + ddz * ddz < min_gap2:
                            too_close = True
                            break
                    if too_close:
                        break
                if too_close:
                    break
            if not too_close:
                occ.setdefault((gxk, gzk), []).append((txq, tzq))
                clean_trees.append(t)

    if len(clean_trees) > 32000:
        clean_trees = clean_trees[:31500]

    out = np.zeros((len(clean_trees), 4), dtype="<i2")
    for i, (ixq, iyq, izq, _txq, _tzq, kind, sc) in enumerate(clean_trees):
        sb = max(65, min(155, int(round(sc * 100.0))))
        out[i, 0] = ixq
        out[i, 1] = iyq
        out[i, 2] = izq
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
                b_pts = curvature_downsample_3d(pts_dense[idxs], closed=False, min_step=5.5, max_step=10.0, angle_thresh_deg=2.0)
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
                p0_d = pts_dense[idxs[0]]
                p0_in = pts_dense[idxs[1]]
                v0x, v0z = float(p0_d[0] - p0_in[0]), float(p0_d[2] - p0_in[2])
                l0 = math.hypot(v0x, v0z) or 1.0
                p1_d = pts_dense[idxs[-1]]
                p1_in = pts_dense[idxs[-2]]
                v1x, v1z = float(p1_d[0] - p1_in[0]), float(p1_d[2] - p1_in[2])
                l1 = math.hypot(v1x, v1z) or 1.0
                half_w = round(float(r["width"]) * 0.5 + 0.80, 2)
                p_height = round(max(float(t.get("height", 7.0)) + 0.5, 7.5), 2)
                portals = [
                    {
                        "x": round(float(p0_d[0]), 2),
                        "y": round(float(p0_d[1]), 2),
                        "z": round(float(p0_d[2]), 2),
                        "hx": round(v0x / l0, 4),
                        "hz": round(v0z / l0, 4),
                        "halfW": half_w,
                        "height": p_height,
                    },
                    {
                        "x": round(float(p1_d[0]), 2),
                        "y": round(float(p1_d[1]), 2),
                        "z": round(float(p1_d[2]), 2),
                        "hx": round(v1x / l1, 4),
                        "hz": round(v1z / l1, 4),
                        "halfW": half_w,
                        "height": p_height,
                    },
                ]
                tunnels_out.append({
                    "id": t["id"],
                    "kind": t["kind"],
                    "width": round(float(r["width"]), 2),
                    "height": round(float(t.get("height", 6.8)), 2),
                    "portals": portals,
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
# 11B. Seamless Photorealistic Isotropic PBR Texture Generator (5 Owned WebPs)
#      ONLY writes clay.webp, gravel.webp, rock.webp, cobble.webp, grass.webp!
# ---------------------------------------------------------------------------
def _pnoise2d_tex(N, cells, seed):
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


def _pfbm_tex(N, base_cells, octaves, seed, persistence=0.5):
    acc = np.zeros((N, N), dtype=np.float32)
    amp = 1.0
    norm = 0.0
    c = base_cells
    for o in range(octaves):
        acc += amp * _pnoise2d_tex(N, min(c, N // 2), seed + o * 131)
        norm += amp
        amp *= persistence
        c *= 2
    return acc / norm


def _pvoronoi_tex(N, cells, seed, jitter=0.86, warp_x=None, warp_y=None):
    rng = np.random.default_rng(seed)
    px = (np.arange(cells)[None, :] + 0.5 + rng.uniform(-0.5, 0.5, (cells, cells)) * jitter).astype(np.float32)
    py = (np.arange(cells)[:, None] + 0.5 + rng.uniform(-0.5, 0.5, (cells, cells)) * jitter).astype(np.float32)
    chash = rng.uniform(0.0, 1.0, (cells, cells)).astype(np.float32)
    chash2 = rng.uniform(0.0, 1.0, (cells, cells)).astype(np.float32)

    u = np.linspace(0.0, cells, N, endpoint=False, dtype=np.float32)
    gx, gy = np.meshgrid(u, u)
    if warp_x is not None:
        gx = (gx + warp_x) % cells
    if warp_y is not None:
        gy = (gy + warp_y) % cells
    ix = np.floor(gx).astype(np.int32) % cells
    iy = np.floor(gy).astype(np.int32) % cells

    d1 = np.full((N, N), 1e6, dtype=np.float32)
    d2 = np.full((N, N), 1e6, dtype=np.float32)
    cid = np.zeros((N, N), dtype=np.float32)
    cid2 = np.zeros((N, N), dtype=np.float32)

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
            cid2 = np.where(m1, chash2[ny, nx], cid2)
    return d1, d2 - d1, cid, cid2


def _height_shade_tex(h, strength=1.1):
    dx = np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)
    dy = np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)
    return np.clip(1.0 + (-dx * 0.707 - dy * 0.707) * strength, 0.70, 1.30)


def _fft_dom_amp(rgb_512):
    lum = 0.2126 * rgb_512[..., 0] + 0.7152 * rgb_512[..., 1] + 0.0722 * rgb_512[..., 2]
    col_p = lum.mean(axis=0) - lum.mean()
    row_p = lum.mean(axis=1) - lum.mean()
    cf = np.abs(np.fft.rfft(col_p))[1:] * (2.0 / len(col_p))
    rf = np.abs(np.fft.rfft(row_p))[1:] * (2.0 / len(row_p))
    return float(cf.max()), float(rf.max())


def _save_owned_webp(rgba_1024, out_path, max_kb=155):
    im = Image.fromarray(np.clip(rgba_1024, 0, 255).astype(np.uint8), mode="RGBA")
    im_512 = im.resize((512, 512), Image.LANCZOS)
    # Gently smooth roughness alpha channel to eliminate incompressible alpha noise while keeping RGB razor sharp
    r_ch, g_ch, b_ch, a_ch = im_512.split()
    a_ch = a_ch.filter(ImageFilter.GaussianBlur(radius=0.9))
    im_512 = Image.merge("RGBA", (r_ch, g_ch, b_ch, a_ch))
    q = 84
    while q >= 44:
        im_512.save(out_path, "WEBP", quality=q, method=4)
        if out_path.stat().st_size <= max_kb * 1024:
            break
        q -= 4
    arr = np.asarray(im_512, dtype=np.float64)
    col_amp, row_amp = _fft_dom_amp(arr[..., :3])
    seam = max(
        float(np.abs(arr[:, 0, :3] - arr[:, -1, :3]).mean() / 255.0),
        float(np.abs(arr[0, :, :3] - arr[-1, :, :3]).mean() / 255.0),
    )
    return {
        "bytes": int(out_path.stat().st_size),
        "quality": q,
        "colDomAmp": round(col_amp, 2),
        "rowDomAmp": round(row_amp, 2),
        "seam": round(seam, 4),
    }


def generate_pbr_textures(tex_dir):
    """
    Regenerate 5 seamless photorealistic isotropic 512x512 (supersampled 1024->512) RGBA PBR WebPs:
      clay.webp, gravel.webp, rock.webp, cobble.webp, grass.webp
    ZERO directional striping (FFT domAmp < 1.5 on clay & gravel), < 158 KB each!
    """
    tex_dir.mkdir(parents=True, exist_ok=True)
    N = 1024
    rng = np.random.default_rng(20260421)
    tex_stats = {}

    # 1. CLAY.WEBP — Rich isotropic Mediterranean red-ochre MX loam, organic clods, pebbles & warm damp blotches (NO sine stripes!)
    f_moist = _pfbm_tex(N, 6, 4, 5101, persistence=0.52)
    f_med = _pfbm_tex(N, 24, 4, 5102, persistence=0.55)
    f_fine = _pnoise2d_tex(N, 128, 5103) * 0.55 + _pnoise2d_tex(N, 256, 5104) * 0.30 + _pnoise2d_tex(N, 512, 5105) * 0.15
    w_cx = (_pfbm_tex(N, 12, 3, 5106) - 0.5) * 0.95
    w_cy = (_pfbm_tex(N, 12, 3, 5107) - 0.5) * 0.95
    d1_cl1, e_cl1, cid_cl1, cid2_cl1 = _pvoronoi_tex(N, 32, 5108, jitter=0.92, warp_x=w_cx, warp_y=w_cy)
    d1_cl2, e_cl2, cid_cl2, _ = _pvoronoi_tex(N, 80, 5109, jitter=0.94, warp_x=w_cx * 1.5, warp_y=w_cy * 1.5)
    d1_grit, _, cid_grit, _ = _pvoronoi_tex(N, 168, 5110, jitter=0.95)

    clod_big = np.clip(e_cl1 * 2.2, 0.0, 1.0) * (cid_cl1 > 0.34).astype(np.float32) * (0.55 + 0.45 * np.clip(1.0 - d1_cl1 * 1.4, 0.0, 1.0))
    clod_sml = np.clip(e_cl2 * 2.4, 0.0, 1.0) * (cid_cl2 > 0.25).astype(np.float32)
    peb_grit = np.clip(1.0 - d1_grit * 2.55, 0.0, 1.0) * (cid_grit > 0.80).astype(np.float32)
    damp = np.clip((0.50 - f_moist) * 2.2 + (0.48 - f_med) * 0.7, 0.0, 1.0)
    damp_bal = damp - damp.mean()
    h_cl = f_med * 0.22 + clod_big * 0.34 + clod_sml * 0.24 + peb_grit * 0.12 + f_fine * 0.16
    sh_cl = _height_shade_tex(h_cl, 1.38)

    grain_cl = rng.normal(0.0, 0.015, (N, N)).astype(np.float32)
    dry_dark = np.clip(1.0 - damp_bal * 0.24, 0.78, 1.15)
    clod_var = (cid2_cl1 - 0.5) * 0.08 * clod_big + (cid_cl2 - 0.5) * 0.06 * clod_sml
    r_cl = np.clip(((0.58 + (f_med - 0.5) * 0.08 + (f_fine - 0.5) * 0.07 + clod_var + grain_cl) * dry_dark + peb_grit * 0.14) * sh_cl, 0.18, 0.84)
    g_cl = np.clip(((0.31 + (f_med - 0.5) * 0.05 + (f_fine - 0.5) * 0.05 + clod_var * 0.65 + grain_cl * 0.6) * dry_dark + peb_grit * 0.12) * sh_cl, 0.10, 0.60)
    b_cl = np.clip(((0.18 + (f_med - 0.5) * 0.04 + (f_fine - 0.5) * 0.03 + clod_var * 0.45 + grain_cl * 0.45) * dry_dark + peb_grit * 0.10) * sh_cl, 0.06, 0.44)
    rough_cl = np.clip(0.89 - damp * 0.14 - peb_grit * 0.16 + (f_fine - 0.5) * 0.06, 0.72, 0.96)
    tex_stats["clay.webp"] = _save_owned_webp(np.stack([r_cl * 255, g_cl * 255, b_cl * 255, rough_cl * 255], axis=-1), tex_dir / "clay.webp")

    # 2. GRAVEL.WEBP — Crisp isotropic crushed Mediterranean limestone rally gravel pebbles in compacted fines (ZERO striping, ZERO mud-cracks!)
    f_g1 = _pfbm_tex(N, 8, 3, 5201, persistence=0.48)
    f_g2 = _pfbm_tex(N, 32, 4, 5202, persistence=0.52)
    f_gfine = _pnoise2d_tex(N, 128, 5203) * 0.45 + _pnoise2d_tex(N, 256, 5204) * 0.35 + _pnoise2d_tex(N, 512, 5205) * 0.20
    wgx = (_pfbm_tex(N, 20, 3, 5206) - 0.5) * 0.36
    wgy = (_pfbm_tex(N, 20, 3, 5207) - 0.5) * 0.36
    d1_gb, _, cid_gb, cid2_gb = _pvoronoi_tex(N, 48, 5208, jitter=0.92, warp_x=wgx, warp_y=wgy)
    d1_gm, _, cid_gm, cid2_gm = _pvoronoi_tex(N, 96, 5209, jitter=0.94, warp_x=wgx * 1.4, warp_y=wgy * 1.4)
    d1_gs, _, cid_gs, _ = _pvoronoi_tex(N, 176, 5210, jitter=0.95)

    # Individual rounded-angular crushed limestone pebbles (NO polygonal crack web!)
    rad_b = 0.36 + 0.14 * cid2_gb
    peb_b = np.clip((rad_b - d1_gb) / np.maximum(rad_b, 0.15), 0.0, 1.0) ** 0.58 * (cid_gb > 0.38).astype(np.float32)
    rad_m = 0.40 + 0.12 * cid2_gm
    peb_m = np.clip((rad_m - d1_gm) / np.maximum(rad_m, 0.15), 0.0, 1.0) ** 0.60 * (cid_gm > 0.22).astype(np.float32)
    peb_s = np.clip((0.44 - d1_gs) / 0.44, 0.0, 1.0) ** 0.65

    # Warm compacted limestone dust matrix + varied pale-limestone/ochre/grey pebbles
    dust_g = 0.52 + (f_g1 - 0.5) * 0.04 + (f_g2 - 0.5) * 0.07 + (f_gfine - 0.5) * 0.08
    col_b = 0.55 + (cid2_gb - 0.46) * 0.34
    col_m = 0.56 + (cid2_gm - 0.48) * 0.30
    col_s = 0.55 + (cid_gs - 0.48) * 0.26
    mask_s = np.clip(peb_s * 1.5, 0.0, 0.72)
    mask_m = np.clip(peb_m * 1.8, 0.0, 0.85)
    mask_b = np.clip(peb_b * 2.0, 0.0, 0.92)
    v_g = dust_g * (1.0 - mask_s) + col_s * mask_s
    v_g = v_g * (1.0 - mask_m) + col_m * mask_m
    v_g = v_g * (1.0 - mask_b) + col_b * mask_b
    warm_g = (cid2_gb * mask_b * 0.6 + cid2_gm * mask_m * 0.4 + f_g2 * 0.3) - 0.45

    h_grv = peb_b * 0.44 + peb_m * 0.30 + peb_s * 0.16 + f_gfine * 0.10
    sh_g = _height_shade_tex(h_grv, 1.65)
    # Soft pebble contact AO directly around pebble feet
    ao_g = 1.0 - 0.12 * np.clip(peb_b * (1.0 - peb_b) * 4.0, 0.0, 1.0) - 0.08 * np.clip(peb_m * (1.0 - peb_m) * 4.0, 0.0, 1.0)
    r_g = np.clip((v_g * 1.06 + warm_g * 0.05) * sh_g * ao_g, 0.22, 0.90)
    g_g = np.clip((v_g * 1.01 + warm_g * 0.02) * sh_g * ao_g, 0.20, 0.86)
    b_g = np.clip((v_g * 0.89 - warm_g * 0.03) * sh_g * ao_g, 0.16, 0.78)
    rough_g = np.clip(0.89 - mask_b * 0.14 - mask_m * 0.08 + (f_gfine - 0.5) * 0.07, 0.70, 0.96)
    tex_stats["gravel.webp"] = _save_owned_webp(np.stack([r_g * 255, g_g * 255, b_g * 255, rough_g * 255], axis=-1), tex_dir / "gravel.webp")

    # 3. ROCK.WEBP — Photorealistic fractured Ligurian limestone rock faces (ridged strata, chiseled ledges, ochre/grey mineral blocks & pale lichen; NO zebra ink or Voronoi blobs!)
    u_rk = np.linspace(0.0, 1.0, N, endpoint=False, dtype=np.float32)
    uu_rk, vv_rk = np.meshgrid(u_rk, u_rk)
    # Periodic domain warp for organic geological rock fractures
    wx_rk = (_pfbm_tex(N, 6, 4, 5301, persistence=0.54) - 0.5) * 0.18
    wy_rk = (_pfbm_tex(N, 6, 4, 5302, persistence=0.54) - 0.5) * 0.18
    f_rk1 = _pfbm_tex(N, 8, 4, 5303, persistence=0.54)
    f_rk2 = _pfbm_tex(N, 24, 4, 5304, persistence=0.56)
    f_rk3 = _pfbm_tex(N, 72, 3, 5305, persistence=0.58)
    f_pit = _pnoise2d_tex(N, 128, 5306) * 0.45 + _pnoise2d_tex(N, 256, 5307) * 0.35 + _pnoise2d_tex(N, 512, 5308) * 0.20

    # Multi-scale ridged geological cleavage & stepped limestone bedding (periodic via sin/cos phase)
    ph_a = 2.0 * math.pi * (uu_rk * 2.0 + vv_rk * 5.0 + wx_rk * 2.6 + (f_rk1 - 0.5) * 1.15)
    ph_b = 2.0 * math.pi * (uu_rk * 5.0 - vv_rk * 3.0 + wy_rk * 2.8 + (f_rk2 - 0.5) * 0.95)
    ledge_a = 0.5 + 0.5 * np.tanh(np.sin(ph_a) * 2.4)
    ledge_b = 0.5 + 0.5 * np.tanh(np.sin(ph_b) * 2.1)
    ridge1 = 1.0 - np.abs(2.0 * _pfbm_tex(N, 10, 4, 5309, persistence=0.55) - 1.0)
    ridge2 = 1.0 - np.abs(2.0 * _pfbm_tex(N, 28, 4, 5310, persistence=0.56) - 1.0)
    ridge3 = 1.0 - np.abs(2.0 * _pfbm_tex(N, 64, 3, 5311, persistence=0.56) - 1.0)

    # Subtle weathered fracture fissures (strictly soft mineral shadows, ZERO ink lines!)
    fiss1 = np.clip((0.18 - np.abs(np.cos(ph_a))) / 0.18, 0.0, 1.0) ** 1.6 * (0.4 + 0.6 * f_rk2)
    fiss2 = np.clip((ridge1 - 0.80) / 0.20, 0.0, 1.0) ** 1.5
    fiss3 = np.clip((ridge2 - 0.82) / 0.18, 0.0, 1.0) ** 1.5
    crevice = np.clip(fiss1 * 0.34 + fiss2 * 0.32 + fiss3 * 0.22, 0.0, 0.58)

    # Fine angular chipped mineral facets at medium/micro scale (NO giant 8x8 cobblestone cells!)
    wrx = (_pfbm_tex(N, 16, 3, 5313) - 0.5) * 0.45
    wry = (_pfbm_tex(N, 16, 3, 5314) - 0.5) * 0.45
    _, e_chip, cid_chip, _ = _pvoronoi_tex(N, 28, 5315, jitter=0.90, warp_x=wrx, warp_y=wry)
    chip_plane = np.clip(e_chip * 2.2, 0.0, 1.0) * (0.65 + 0.35 * cid_chip)

    facet_h = (
        ledge_a * 0.24 + ledge_b * 0.16
        + ridge1 * 0.18 + ridge2 * 0.14 + ridge3 * 0.08
        + chip_plane * 0.14 + f_rk2 * 0.16 + f_rk3 * 0.10 + f_pit * 0.10
        - crevice * 0.22
    )
    sh_rk = _height_shade_tex(facet_h, 1.95)

    ochre_m = np.clip((ledge_a * 0.45 + f_rk1 * 0.55 - 0.40) * 2.1, 0.0, 1.0)
    cool_grey = np.clip((ledge_b * 0.50 + (1.0 - f_rk1) * 0.50 - 0.45) * 1.9, 0.0, 1.0)
    lichen_m = np.clip((_pfbm_tex(N, 12, 4, 5312) - 0.65) * 4.2, 0.0, 0.48) * (1.0 - crevice)
    block_tone = (
        0.54
        + (ledge_a - 0.5) * 0.14
        + (ledge_b - 0.5) * 0.10
        + (f_rk2 - 0.5) * 0.14
        + (f_rk3 - 0.5) * 0.09
        + (f_pit - 0.5) * 0.11
    )
    shade_crev = 1.0 - crevice * 0.38
    r_rk = (block_tone * (1.00 + ochre_m * 0.12 - cool_grey * 0.04)) * shade_crev * sh_rk
    g_rk = (block_tone * (0.98 + ochre_m * 0.05 - cool_grey * 0.02)) * shade_crev * sh_rk
    b_rk = (block_tone * (0.92 - ochre_m * 0.07 + cool_grey * 0.05)) * shade_crev * sh_rk
    r_rk = np.clip(r_rk * (1.0 - lichen_m * 0.45) + 0.53 * (lichen_m * 0.45), 0.18, 0.90)
    g_rk = np.clip(g_rk * (1.0 - lichen_m * 0.45) + 0.57 * (lichen_m * 0.45), 0.18, 0.88)
    b_rk = np.clip(b_rk * (1.0 - lichen_m * 0.45) + 0.42 * (lichen_m * 0.45), 0.16, 0.82)
    rough_rk = np.clip(0.84 + crevice * 0.10 - ridge1 * 0.08 + (f_pit - 0.5) * 0.10, 0.64, 0.96)
    tex_stats["rock.webp"] = _save_owned_webp(np.stack([r_rk * 255, g_rk * 255, b_rk * 255, rough_rk * 255], axis=-1), tex_dir / "rock.webp")

    # 4. COBBLE.WEBP — Crisp European sanpietrini porphyry/basalt cobblestones with realistic soft sandy mortar (NO cartoon black grid or wave!)
    cols_c, rows_c = 22, 24
    u_c = np.linspace(0.0, cols_c, N, endpoint=False, dtype=np.float32)
    v_c = np.linspace(0.0, rows_c, N, endpoint=False, dtype=np.float32)
    uu_c, vv_c = np.meshgrid(u_c, v_c)
    jit_u = (_pfbm_tex(N, 22, 3, 5401) - 0.5) * 0.14
    jit_v = (_pfbm_tex(N, 24, 3, 5402) - 0.5) * 0.12
    vv_j = (vv_c + jit_v) % rows_c
    row_i = np.floor(vv_j).astype(np.int32) % rows_c
    row_off = ((row_i % 2) * 0.5 + ((row_i * 37) % 7) * 0.018).astype(np.float32)
    uu_j = (uu_c + row_off + jit_u) % cols_c
    col_i = np.floor(uu_j).astype(np.int32) % cols_c
    fu = uu_j - np.floor(uu_j)
    fv = vv_j - np.floor(vv_j)

    chip_c = (_pnoise2d_tex(N, 128, 5403) - 0.5) * 0.042 + (_pnoise2d_tex(N, 256, 5404) - 0.5) * 0.025
    du = np.minimum(fu, 1.0 - fu)
    dv = np.minimum(fv, 1.0 - fv)
    corner_r = np.hypot(np.maximum(0.14 - du, 0.0), np.maximum(0.14 - dv, 0.0))
    edge_d = np.minimum(du, dv) - corner_r * 0.42 + chip_c
    mortar = np.clip((0.082 - edge_d) / 0.036, 0.0, 1.0)
    bevel = np.clip((edge_d - 0.065) / 0.13, 0.0, 1.0)
    crown = np.clip(1.0 - ((fu - 0.5) * 1.35) ** 2 - ((fv - 0.5) * 1.35) ** 2, 0.0, 1.0) ** 0.55

    rng_cb = np.random.default_rng(5405)
    st_val = rng_cb.uniform(0.0, 1.0, (rows_c, cols_c)).astype(np.float32)[row_i, col_i]
    st_hue = rng_cb.uniform(0.0, 1.0, (rows_c, cols_c)).astype(np.float32)[row_i, col_i]
    st_tilt = rng_cb.uniform(-0.08, 0.08, (rows_c, cols_c)).astype(np.float32)[row_i, col_i]
    granite_tex = _pfbm_tex(N, 64, 4, 5406)
    granite_mic = _pnoise2d_tex(N, 256, 5407) * 0.6 + _pnoise2d_tex(N, 512, 5408) * 0.4
    wear_macro = _pfbm_tex(N, 6, 3, 5409)

    base_s = 0.42 + st_val * 0.19 + st_tilt + (granite_tex - 0.5) * 0.11 + (granite_mic - 0.5) * 0.08 + (wear_macro - 0.5) * 0.06
    is_porphyry = (st_hue > 0.56).astype(np.float32)
    is_warm = ((st_hue > 0.25) & (st_hue <= 0.56)).astype(np.float32)
    sr = base_s * (0.98 + is_porphyry * 0.10 + is_warm * 0.06)
    sg = base_s * (0.99 - is_porphyry * 0.02 + is_warm * 0.03)
    sb = base_s * (1.03 - is_porphyry * 0.04 - is_warm * 0.04)

    h_cob = (bevel * 0.55 + crown * 0.35) * (1.0 - mortar) + granite_tex * 0.08 + granite_mic * 0.05
    sh_c = _height_shade_tex(h_cob, 1.38)
    mr = 0.38 + (granite_tex - 0.5) * 0.07 + (granite_mic - 0.5) * 0.05
    mg = 0.36 + (granite_tex - 0.5) * 0.06 + (granite_mic - 0.5) * 0.04
    mb = 0.33 + (granite_tex - 0.5) * 0.06 + (granite_mic - 0.5) * 0.04
    joint_ao = 1.0 - 0.14 * np.clip((0.12 - edge_d) / 0.05, 0.0, 1.0)
    r_c = np.clip(sr * sh_c * joint_ao * (1.0 - mortar) + mr * mortar, 0.14, 0.86)
    g_c = np.clip(sg * sh_c * joint_ao * (1.0 - mortar) + mg * mortar, 0.14, 0.85)
    b_c = np.clip(sb * sh_c * joint_ao * (1.0 - mortar) + mb * mortar, 0.14, 0.84)
    rough_c = np.clip(0.58 - crown * 0.10 + mortar * 0.32 + (granite_mic - 0.5) * 0.07, 0.44, 0.94)
    tex_stats["cobble.webp"] = _save_owned_webp(np.stack([r_c * 255, g_c * 255, b_c * 255, rough_c * 255], axis=-1), tex_dir / "cobble.webp")

    # 5. GRASS.WEBP — Crisp Mediterranean hillside grass with sun-warmed thyme, clover & soil micro-grain (100% isotropic!)
    f_m1 = _pfbm_tex(N, 6, 4, 5501, persistence=0.52)
    f_m2 = _pfbm_tex(N, 24, 4, 5502, persistence=0.55)
    f_b1 = _pnoise2d_tex(N, 128, 5503)
    f_b2 = _pnoise2d_tex(N, 256, 5504)
    f_b3 = _pnoise2d_tex(N, 512, 5505)
    b_all = f_b1 * 0.35 + f_b2 * 0.40 + f_b3 * 0.25
    d0 = np.abs(np.roll(b_all, 1, axis=0) - np.roll(b_all, -1, axis=0))
    d1 = np.abs(np.roll(b_all, 1, axis=1) - np.roll(b_all, -1, axis=1))
    d2 = np.abs(np.roll(np.roll(b_all, 1, axis=0), 1, axis=1) - np.roll(np.roll(b_all, -1, axis=0), -1, axis=1))
    d3 = np.abs(np.roll(np.roll(b_all, 1, axis=0), -1, axis=1) - np.roll(np.roll(b_all, -1, axis=0), 1, axis=1))
    blade_crisp = (b_all - 0.5) * 0.24 + (d0 + d1 + d2 + d3 - 0.42) * 0.14
    d1_tuft, _, cid_tuft, _ = _pvoronoi_tex(N, 112, 5506, jitter=0.95)
    clover_hi = np.clip(1.0 - d1_tuft * 2.5, 0.0, 1.0) * (cid_tuft > 0.62).astype(np.float32)

    dry_thyme = np.clip((f_m1 - 0.46) * 2.5 + (f_m2 - 0.50) * 0.9, 0.0, 1.0)
    soil_peek = np.clip((0.30 - f_m2) * 3.8 + (0.35 - f_b1) * 0.7, 0.0, 0.72)
    h_gr = f_m2 * 0.25 + b_all * 0.55 + clover_hi * 0.18 - soil_peek * 0.25
    sh_gr = _height_shade_tex(h_gr, 1.32)

    lush_r = 0.36 + (f_m2 - 0.5) * 0.10 + blade_crisp * 0.42 + clover_hi * 0.05
    lush_g = 0.45 + (f_m2 - 0.5) * 0.11 + blade_crisp * 0.48 + clover_hi * 0.07
    lush_b = 0.22 + (f_m2 - 0.5) * 0.07 + blade_crisp * 0.24 + clover_hi * 0.03

    thyme_r = 0.60 + (f_b2 - 0.5) * 0.12 + blade_crisp * 0.36
    thyme_g = 0.54 + (f_b2 - 0.5) * 0.10 + blade_crisp * 0.34
    thyme_b = 0.30 + (f_b2 - 0.5) * 0.07 + blade_crisp * 0.20

    r_gr = lush_r * (1.0 - dry_thyme * 0.58) + thyme_r * (dry_thyme * 0.58)
    g_gr = lush_g * (1.0 - dry_thyme * 0.58) + thyme_g * (dry_thyme * 0.58)
    b_gr = lush_b * (1.0 - dry_thyme * 0.58) + thyme_b * (dry_thyme * 0.58)

    r_gr = np.clip((r_gr * (1.0 - soil_peek * 0.52) + 0.40 * (soil_peek * 0.52)) * sh_gr, 0.14, 0.80)
    g_gr = np.clip((g_gr * (1.0 - soil_peek * 0.52) + 0.33 * (soil_peek * 0.52)) * sh_gr, 0.16, 0.78)
    b_gr = np.clip((b_gr * (1.0 - soil_peek * 0.52) + 0.22 * (soil_peek * 0.52)) * sh_gr, 0.09, 0.56)
    rough_gr = np.clip(0.86 + (b_all - 0.5) * 0.09 + dry_thyme * 0.05 - clover_hi * 0.06, 0.74, 0.96)
    tex_stats["grass.webp"] = _save_owned_webp(np.stack([r_gr * 255, g_gr * 255, b_gr * 255, rough_gr * 255], axis=-1), tex_dir / "grass.webp")

    return tex_stats


# ---------------------------------------------------------------------------
# Main Pipeline
# ---------------------------------------------------------------------------
def main():
    t0 = time.time()
    print("=== Costa Corsa 4.0 x 4.0 km Open World Builder ===")

    coords = -HALF_M + np.arange(GRID, dtype=np.float64) * STEP_M
    xx, zz = np.meshgrid(coords, coords)

    print("[1/8] Building Mediterranean-Alpine coastlines, deep ocean, bay, island, river & topography...")
    stream_pts = build_stream_centerline()
    H_base, land_dist, stream_d, aero_flat, mole_dist = build_base_terrain(xx, zz, stream_pts)

    print("[2/8] Constructing interconnected ~62 km road network definitions...")
    roads = build_road_definitions()

    print("[3/8] Two-pass hierarchical road-to-terrain grading, MX sculpting, open tunnel portals & flush bridges...")
    u16_terrain, H_quant = grade_terrain_and_roads(H_base, xx, zz, roads, land_dist)

    print("[4/8] Rasterizing 12-ID surface map (surface.bin)...")
    S = build_surface_map(xx, zz, H_quant, land_dist, stream_d, aero_flat, mole_dist, roads)

    print("[5/8] Generating deterministic right-hand closed traffic lane splines (exact deck/terrain Y)...")
    traffic_lanes = build_traffic_lanes(roads, H_quant)

    print("[6/8] Generating re-framed hubs, zones, sectors & bilinear-grounded trees (trees.bin)...")
    hubs, zones, sectors = build_hubs_zones_sectors(roads, H_quant)
    trees_i16 = generate_trees(xx, zz, H_quant, S, land_dist, mole_dist, roads, hubs)

    payload, _ = build_roads_json_payload(roads, traffic_lanes, hubs, zones, sectors, len(trees_i16))

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    (OUT_DIR / "terrain.bin").write_bytes(u16_terrain.tobytes())
    (OUT_DIR / "surface.bin").write_bytes(S.tobytes())
    (OUT_DIR / "trees.bin").write_bytes(trees_i16.tobytes())
    (OUT_DIR / "roads.json").write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")

    print("[7/8] Regenerating 5 seamless photorealistic isotropic PBR textures (clay, gravel, rock, cobble, grass)...")
    tex_stats = generate_pbr_textures(OUT_DIR / "tex")

    print("[8/8] Reading back baked files, running quantitative checks & rendering cartographic audit map...")
    stats, H_disk, S_disk, trees_disk, data_disk = verify_baked_outputs(OUT_DIR)
    stats["tex_stats"] = tex_stats
    render_baked_audit_map(H_disk, S_disk, trees_disk, data_disk, stats, AUDIT_PNG)

    dt = time.time() - t0
    print(f"\nDONE in {dt:.2f}s!")
    print(json.dumps(stats, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
