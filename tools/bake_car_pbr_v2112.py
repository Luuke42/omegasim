#!/usr/bin/env python3
# -*- coding: utf-8 -*-
r"""OmegaSim v2.1.12 — Per-Car PBR ORM + Normal Map Baker.

Run with Blender 5.3 Python (ships mathutils.bvhtree, numpy, PIL):
  "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --python tools/bake_car_pbr_v2112.py -- [options]

Options (after --):
  --cars a,b,c      Only process specified car folder names (comma-separated).
  --proof PATH      Also generate high-res visual proof contact sheet JPEG.
  --before-atlas P  Optional path to "before" vr_cockpit_atlas.webp for proof comparison.
  --no-json         Do not modify auto.json (dry-run maps only).

Outputs per car in img/autos/<car>/:
  pbr_orm.webp      512x512 RGB WebP (q=86): R=Baked 3D BVH AO [0.42..1.00], G=Roughness [0.08..0.80], B=Metallic [0.00..0.92]
  pbr_nrm.webp      512x512 RGB WebP (q=86): Tangent-space Normal Map (anti-sticker panel seams, vents & grilles ONLY)
  auto.json         Adds/updates "pbr": {"tex": "<primary_tex>", "orm": "pbr_orm.webp", "nrm": "pbr_nrm.webp"}
"""
import argparse
import json
import math
import os
import re
import sys
import time

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

try:
    from mathutils.bvhtree import BVHTree
except ImportError as exc:
    raise RuntimeError(
        "bake_car_pbr_v2112.py must be executed via Blender 5.3 Python (--background --python) "
        "so mathutils.bvhtree.BVHTree is available."
    ) from exc

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
AUTOS_DIR = os.path.join(REPO, "img", "autos")
TEX_SIZE = 512
N_RAYS = 24
MAX_AO_DIST = 0.65

INT_NAME_RE = re.compile(
    r"^(INT_|INTERIOR|SEAT|STEER|CONSOLE|CABIN|LENKRAD|FAHRER|DRIVER|SITZ|HANDBRAKE|GEARSHIFT|CDRBODY|DRBODY|DULLINT|DULLDASH|TABLEAU)",
    re.I,
)
INT_TEX_RE = re.compile(r"(-int\.|_int_|_innen|lenkrad|fahrer|sitz|cockpit)", re.I)
MATTE_PART_RE = re.compile(
    r"grille|grid|intake|vent|diffus|carbon|rubber|tire|tyre|trim|matte|splitter|wing|mud|interior|seat|dash|under|wiper|black|schwarz|plastic|gum|floor|radiator|mechanic|liner",
    re.I,
)
EXHAUST_PART_RE = re.compile(r"exhaust|auspuff|muffler|tailpipe", re.I)
CHROME_PART_RE = re.compile(r"chrome|chrom|alu|steel|metal|badge|emblem|mirror_glass|caliper|rim|felge", re.I)
EXCLUDED_ROLES = {"glas", "scheinwerferglas", "rotordisk", "scheibe"}


def _smoothstep(edge0, edge1, x):
    t = np.clip((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _blur_f32(arr, radius):
    """Fast Gaussian blur on a float32 2D array in [0..1] via PIL."""
    if radius <= 0.05:
        return arr.copy()
    im = Image.fromarray(np.clip(arr * 255.0, 0.0, 255.0).astype(np.uint8), "L")
    return np.asarray(im.filter(ImageFilter.GaussianBlur(radius)), dtype=np.float32) / 255.0


def _min_filter_3x3(arr):
    """3x3 morphological erosion in pure numpy (edge-clamped)."""
    p = np.pad(arr, 1, mode="edge")
    return np.minimum.reduce([
        p[0:-2, 0:-2], p[0:-2, 1:-1], p[0:-2, 2:],
        p[1:-1, 0:-2], p[1:-1, 1:-1], p[1:-1, 2:],
        p[2:,   0:-2], p[2:,   1:-1], p[2:,   2:],
    ])


def _max_filter_3x3(arr):
    """3x3 morphological dilation in pure numpy (edge-clamped)."""
    p = np.pad(arr, 1, mode="edge")
    return np.maximum.reduce([
        p[0:-2, 0:-2], p[0:-2, 1:-1], p[0:-2, 2:],
        p[1:-1, 0:-2], p[1:-1, 1:-1], p[1:-1, 2:],
        p[2:,   0:-2], p[2:,   1:-1], p[2:,   2:],
    ])


def _dilate_gutter(img_f32, mask_bool, iterations=8, fill_val=None):
    """Dilates valid pixels outward into uncovered UV gutter pixels by `iterations` px.

    img_f32: (H, W) or (H, W, C) float32 array.
    mask_bool: (H, W) boolean mask of originally valid UV pixels.
    """
    is_2d = (img_f32.ndim == 2)
    arr = img_f32[:, :, None].copy() if is_2d else img_f32.copy()
    valid = mask_bool.copy()
    C = arr.shape[2]
    shifts = [(-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)]
    for _ in range(iterations):
        missing = ~valid
        if not np.any(missing):
            break
        vp = np.pad(valid.astype(np.float32), 1, mode="edge")
        ap = np.pad(arr, ((1, 1), (1, 1), (0, 0)), mode="edge")
        H, W = valid.shape
        acc = np.zeros((H, W, C), dtype=np.float32)
        wsum = np.zeros((H, W), dtype=np.float32)
        for dy, dx in shifts:
            wt = 1.0 if (dy == 0 or dx == 0) else 0.7071
            ys = slice(1 + dy, 1 + dy + H)
            xs = slice(1 + dx, 1 + dx + W)
            vw = vp[ys, xs] * wt
            wsum += vw
            acc += ap[ys, xs] * vw[:, :, None]
        fill_now = missing & (wsum > 1e-5)
        if not np.any(fill_now):
            break
        arr[fill_now] = acc[fill_now] / wsum[fill_now, None]
        valid[fill_now] = True
    if fill_val is not None and np.any(~valid):
        fv = np.asarray(fill_val, dtype=np.float32)
        arr[~valid] = fv
    return arr[:, :, 0] if is_2d else arr


def unpack_auto_bin(meta, bin_path):
    """Exact Python counterpart to vfBinEntpacken() in src/60d-virtuell.js.
    Supports both standard float32 (stride 32) and compact k16 formats.
    Returns (verts_f32 [N, 8], indices_i32 [M]).
    """
    with open(bin_path, "rb") as f:
        buf = f.read()
    ecken = int(meta["ecken"])
    idx_ab = int(meta["indexAb"])
    idx_cnt = int(meta["indizes"])
    rem = len(buf) - idx_ab
    if rem == idx_cnt * 2 or rem >= idx_cnt * 2 and rem < idx_cnt * 4:
        idxs = np.frombuffer(buf, dtype="<u2", count=idx_cnt, offset=idx_ab).astype(np.int32)
    else:
        idxs = np.frombuffer(buf, dtype="<u4", count=idx_cnt, offset=idx_ab).astype(np.int32)

    if meta.get("format") == "k16":
        q = meta["quant"]
        ps = q["pos"]
        us = q["uv"]
        P = np.frombuffer(buf, dtype="<i2", count=ecken * 3, offset=0).reshape(ecken, 3).astype(np.float32)
        N = np.frombuffer(buf, dtype="i1", count=ecken * 4, offset=ecken * 6).reshape(ecken, 4).astype(np.float32)
        U = np.frombuffer(buf, dtype="<i2", count=ecken * 2, offset=ecken * 10).reshape(ecken, 2).astype(np.float32)
        verts = np.empty((ecken, 8), dtype=np.float32)
        verts[:, 0] = ps[0] + P[:, 0] * ps[3]
        verts[:, 1] = ps[1] + P[:, 1] * ps[4]
        verts[:, 2] = ps[2] + P[:, 2] * ps[5]
        verts[:, 3:6] = N[:, 0:3] / 127.0
        verts[:, 6] = us[0] + U[:, 0] * us[2]
        verts[:, 7] = us[1] + U[:, 1] * us[3]
    else:
        verts = np.frombuffer(buf, dtype="<f4", count=ecken * 8, offset=0).reshape(ecken, 8).copy()
    return verts, idxs


def select_pbr_tex(meta, car_dir):
    """Selects primary exterior body/paint texture for a ground vehicle."""
    liv = meta.get("livree")
    if isinstance(liv, dict) and liv.get("paint"):
        t = liv["paint"]
        if os.path.exists(os.path.join(car_dir, t)):
            return t
    lack = meta.get("lack")
    if isinstance(lack, dict) and lack.get("tex"):
        t = lack["tex"]
        if os.path.exists(os.path.join(car_dir, t)):
            return t

    karo = {}
    other = {}
    for t in meta.get("teile", []):
        if t.get("gruppe") != "auto":
            continue
        rl = t.get("rolle") or ""
        if rl in EXCLUDED_ROLES or rl in ("scheinwerfer", "ruecklicht"):
            continue
        nm = t.get("name") or ""
        tx = t.get("tex") or ""
        if not tx or not os.path.exists(os.path.join(car_dir, tx)):
            continue
        if INT_NAME_RE.search(nm) or INT_TEX_RE.search(tx):
            continue
        cnt = int(t.get("indizes", 0))
        if rl in ("karosserie", "lack", ""):
            karo[tx] = karo.get(tx, 0) + cnt
        else:
            other[tx] = other.get(tx, 0) + cnt

    pool = karo if karo else other
    if not pool:
        for t in meta.get("teile", []):
            if t.get("gruppe") == "auto" and t.get("rolle") not in EXCLUDED_ROLES:
                tx = t.get("tex") or ""
                if tx and os.path.exists(os.path.join(car_dir, tx)):
                    pool[tx] = pool.get(tx, 0) + int(t.get("indizes", 0))
    if not pool:
        return None
    return max(pool, key=pool.get)


def _precompute_hemisphere_rays(n=N_RAYS):
    """Deterministic golden-angle cosine-weighted hemisphere directions in local (+Z up) tangent frame."""
    ga = math.pi * (3.0 - math.sqrt(5.0))
    rays = np.empty((n, 3), dtype=np.float32)
    for i in range(n):
        r = math.sqrt((i + 0.5) / float(n))
        theta = i * ga
        lx = r * math.cos(theta)
        ly = r * math.sin(theta)
        lz = math.sqrt(max(0.0, 1.0 - r * r))
        rays[i] = (lx, ly, lz)
    return rays


HEMI_RAYS = _precompute_hemisphere_rays(N_RAYS)


def _wheel_cylinder_mesh(cx, cy, cz, radius, width, segs=24):
    """Closed 24-segment cylinder along X-axis representing an occluded wheel/tire volume."""
    x0 = cx - width * 0.5
    x1 = cx + width * 0.5
    verts = [(x0, cy, cz), (x1, cy, cz)]
    for i in range(segs):
        a = (2.0 * math.pi * i) / segs
        py = cy + radius * math.cos(a)
        pz = cz + radius * math.sin(a)
        verts.append((x0, py, pz))
        verts.append((x1, py, pz))
    tris = []
    for i in range(segs):
        j = (i + 1) % segs
        a0 = 2 + 2 * i
        a1 = 2 + 2 * i + 1
        b0 = 2 + 2 * j
        b1 = 2 + 2 * j + 1
        # Barrel
        tris.append((a0, a1, b1))
        tris.append((a0, b1, b0))
        # Caps
        tris.append((0, b0, a0))
        tris.append((1, a1, b1))
    return verts, tris


def _build_occluder_bvh(meta, verts, idxs):
    """Builds BVHTree from all opaque exterior body parts + 4 physical wheel cylinder blockers.
    Returns (bvh, y_ground).
    """
    # Collect all opaque 'auto' triangles
    occ_tris_list = []
    min_y = 1e9
    for t in meta.get("teile", []):
        if t.get("gruppe") != "auto":
            continue
        if (t.get("rolle") or "") in EXCLUDED_ROLES:
            continue
        i0 = int(t["index0"])
        ic = int(t["indizes"])
        if ic < 3:
            continue
        e0 = int(t.get("ecke0", 0))
        tri_i = (idxs[i0:i0 + ic] + e0).reshape(-1, 3)
        occ_tris_list.append(tri_i)

    occ_tris = np.vstack(occ_tris_list) if occ_tris_list else np.zeros((0, 3), dtype=np.int32)
    if len(occ_tris) > 0:
        used_v = np.unique(occ_tris)
        min_y = float(verts[used_v, 1].min())
    else:
        min_y = 0.0

    # Compact vertex array for BVH
    remap = np.full(len(verts), -1, dtype=np.int32)
    if len(occ_tris) > 0:
        used_v = np.unique(occ_tris)
        remap[used_v] = np.arange(len(used_v), dtype=np.int32)
        bvh_verts = verts[used_v, 0:3].tolist()
        bvh_tris = remap[occ_tris].tolist()
    else:
        bvh_verts = []
        bvh_tris = []

    # Add 4 solid wheel blockers at exact body-local wheel-well positions (matches vfModellZeichnen!)
    ph = meta.get("physik") or {}
    rf = ph.get("reifen") or {}
    rv = rf.get("vorn") or {}
    rh = rf.get("hinten") or {}
    boden = 0.5 * (float(rv.get("bodenfreiheit", 0.05)) + float(rh.get("bodenfreiheit", 0.05)))
    va = ph.get("vorderachse")
    ha = ph.get("hinterachse")
    has_rad = any(t.get("gruppe") == "rad" for t in meta.get("teile", []))
    halb_w = float(ph.get("breite", 1.9)) * 0.5

    if va is not None and ha is not None and rv and rh:
        for rad_nr in range(4):
            seite = -1.0 if (rad_nr & 1) else 1.0
            ax_r = rv if rad_nr < 2 else rh
            z = float(va if rad_nr < 2 else ha)
            rad = float(ax_r.get("radius", 0.33))
            br = float(ax_r.get("breite", 0.28))
            spur = float(ax_r.get("spur", 1.50))
            if has_rad:
                xw = seite * (spur * 0.5)
            else:
                xw = seite * max(spur * 0.5, min(halb_w - 0.03 - 0.5 * br, spur * 0.5 + 0.06))
            yw = rad - boden
            wv, wt = _wheel_cylinder_mesh(xw, yw, z, rad * 0.985, br * 0.98, segs=24)
            base_i = len(bvh_verts)
            bvh_verts.extend(wv)
            bvh_tris.extend([(a + base_i, b + base_i, c + base_i) for (a, b, c) in wt])

    y_ground = min(-boden, min_y - 0.005)
    bvh = BVHTree.FromPolygons(bvh_verts, bvh_tris, all_triangles=True)
    return bvh, y_ground


def _compute_vertex_ao(bvh, y_ground, positions, normals, target_tris):
    """Computes exact 24-ray cosine-weighted BVH + ground-plane AO for every vertex used by target_tris.
    Deduplicates nearly-identical (pos, normal) pairs to maximize throughput without losing quality.
    Returns float32 array of length len(positions) with AO in [0.42 .. 1.00].
    """
    used = np.unique(target_tris)
    P = positions[used].astype(np.float32)
    N = normals[used].astype(np.float32)

    # Fix degenerate normals using geometric face normals
    nlen = np.linalg.norm(N, axis=1)
    bad = nlen < 1e-4
    if np.any(bad):
        # Compute fallback face normals
        v0 = positions[target_tris[:, 0]]
        v1 = positions[target_tris[:, 1]]
        v2 = positions[target_tris[:, 2]]
        fn = np.cross(v1 - v0, v2 - v0)
        fn_len = np.maximum(1e-8, np.linalg.norm(fn, axis=1, keepdims=True))
        fn = fn / fn_len
        v_fn = np.zeros_like(positions, dtype=np.float32)
        np.add.at(v_fn, target_tris[:, 0], fn)
        np.add.at(v_fn, target_tris[:, 1], fn)
        np.add.at(v_fn, target_tris[:, 2], fn)
        N[bad] = v_fn[used[bad]]
        nlen = np.linalg.norm(N, axis=1)
        still_bad = nlen < 1e-4
        N[still_bad] = np.array([0.0, 1.0, 0.0], dtype=np.float32)
        nlen = np.maximum(1e-6, np.linalg.norm(N, axis=1))
    N = N / nlen[:, None]

    # Spatial+normal quantization deduplication (3mm pos, ~2.5 deg normal)
    # Keeps full visual fidelity while removing UV-seam duplicates & dense flat-panel oversampling.
    pos_step = 0.0035 if len(used) <= 45000 else 0.006
    q_pos = np.round(P / pos_step).astype(np.int32)
    q_nrm = np.round(N * 24.0).astype(np.int32)
    keys = np.hstack([q_pos, q_nrm])
    # Pack 6 int32 columns into a structured byte view for fast np.unique
    keys_view = np.ascontiguousarray(keys).view(np.dtype((np.void, keys.dtype.itemsize * 6))).ravel()
    _, first_idx, inv_idx = np.unique(keys_view, return_index=True, return_inverse=True)

    uP = P[first_idx]
    uN = N[first_idx]
    M = len(uP)

    # Vectorized tangent frame (T, B, N) for all M unique sample points
    up = np.where(np.abs(uN[:, 1:2]) < 0.90, np.array([[0.0, 1.0, 0.0]], dtype=np.float32), np.array([[1.0, 0.0, 0.0]], dtype=np.float32))
    T = np.cross(up, uN)
    T /= np.maximum(1e-6, np.linalg.norm(T, axis=1, keepdims=True))
    B = np.cross(uN, T)

    # World-space ray origins and 24 ray directions per sample point: (M, N_RAYS, 3)
    origins = uP + uN * 0.008
    # HEMI_RAYS: (R, 3) -> world_dirs: (M, R, 3)
    wdirs = (
        T[:, None, :] * HEMI_RAYS[None, :, 0:1]
        + B[:, None, :] * HEMI_RAYS[None, :, 1:2]
        + uN[:, None, :] * HEMI_RAYS[None, :, 2:3]
    )

    # Precompute analytical ground-plane occlusion in vectorized numpy!
    orig_y = origins[:, 1:2]  # (M, 1)
    dir_y = wdirs[:, :, 1]    # (M, R)
    gnd_hit = (dir_y < -1e-4) & (orig_y > y_ground)
    t_gnd = np.where(gnd_hit, (y_ground - orig_y) / np.where(gnd_hit, dir_y, -1.0), MAX_AO_DIST + 1.0)
    occ_gnd = np.where(
        (t_gnd > 0.0) & (t_gnd < MAX_AO_DIST),
        0.78 * np.power(np.clip(1.0 - t_gnd / MAX_AO_DIST, 0.0, 1.0), 1.35),
        0.0,
    ).astype(np.float32)

    # BVH ray casts (native C++ BVHTree.ray_cast)
    ray_cast = bvh.ray_cast
    max_d = MAX_AO_DIST
    inv_max_d = 1.0 / max_d
    orig_list = origins.tolist()
    dirs_list = wdirs.tolist()
    gnd_list = occ_gnd.tolist()
    inv_nrays = 1.0 / float(N_RAYS)

    ao_unique = np.empty(M, dtype=np.float32)
    for i in range(M):
        o = orig_list[i]
        d_row = dirs_list[i]
        g_row = gnd_list[i]
        occ_sum = 0.0
        for r in range(N_RAYS):
            _, _, idx_hit, dist = ray_cast(o, d_row[r], max_d)
            og = g_row[r]
            if idx_hit is not None:
                ob = (1.0 - dist * inv_max_d) ** 1.25
                occ_sum += ob if ob > og else og
            else:
                occ_sum += og
        raw_ao = 1.0 - occ_sum * inv_nrays
        if raw_ao < 0.0:
            raw_ao = 0.0
        elif raw_ao > 1.0:
            raw_ao = 1.0
        # Map cleanly to [0.42 .. 1.00] with gentle cavity emphasis
        ao_unique[i] = 0.42 + 0.58 * (raw_ao ** 1.15)

    ao_all = np.ones(len(positions), dtype=np.float32)
    ao_all[used] = ao_unique[inv_idx]
    return ao_all


def _rasterize_uv_attributes(uvs, tris, tri_part_id, tri_mat_flags, vert_ao, size=TEX_SIZE):
    """Fast vectorized barycentric UV triangle rasterizer (512x512, top-down V=0 at row 0).
    Handles wrapping UVs cleanly without cross-atlas streaks!

    tri_mat_flags: (T, 3) float32 -> [matte_flag, chrome_flag, exhaust_flag]
    Returns: ao_map, cov_mask, matte_map, chrome_map, exhaust_map, part_id_map
    """
    T = len(tris)
    uv_t = uvs[tris].astype(np.float32)  # (T, 3, 2)
    ao_t = vert_ao[tris].astype(np.float32)  # (T, 3)

    # Reject degenerate or extreme outlier UV triangles (e.g. stray unmapped shards spanning > 0.85 tile)
    u_min = uv_t[:, :, 0].min(axis=1)
    u_max = uv_t[:, :, 0].max(axis=1)
    v_min = uv_t[:, :, 1].min(axis=1)
    v_max = uv_t[:, :, 1].max(axis=1)
    e1 = uv_t[:, 1] - uv_t[:, 0]
    e2 = uv_t[:, 2] - uv_t[:, 0]
    area2 = e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]
    keep = (np.abs(area2) > 1e-10) & ((u_max - u_min) < 0.85) & ((v_max - v_min) < 0.85)
    if not np.any(keep):
        return (
            np.ones((size, size), dtype=np.float32),
            np.zeros((size, size), dtype=bool),
            np.zeros((size, size), dtype=np.float32),
            np.zeros((size, size), dtype=np.float32),
            np.zeros((size, size), dtype=np.float32),
            np.full((size, size), -1, dtype=np.int32),
        )

    uv_t = uv_t[keep]
    ao_t = ao_t[keep]
    pid_t = tri_part_id[keep]
    mf_t = tri_mat_flags[keep]

    # Integer-shift each triangle so its min UV lies inside [0, 1)
    u_sh = np.floor(uv_t[:, :, 0].min(axis=1))
    v_sh = np.floor(uv_t[:, :, 1].min(axis=1))
    uv_t[:, :, 0] -= u_sh[:, None]
    uv_t[:, :, 1] -= v_sh[:, None]

    # Duplicate seam-straddling triangles (crossing u=1 or v=1) wrapped by -1
    extra_uv = [uv_t]
    extra_ao = [ao_t]
    extra_pid = [pid_t]
    extra_mf = [mf_t]
    cross_u = uv_t[:, :, 0].max(axis=1) > 1.0
    cross_v = uv_t[:, :, 1].max(axis=1) > 1.0
    if np.any(cross_u):
        c = uv_t[cross_u].copy()
        c[:, :, 0] -= 1.0
        extra_uv.append(c); extra_ao.append(ao_t[cross_u]); extra_pid.append(pid_t[cross_u]); extra_mf.append(mf_t[cross_u])
    if np.any(cross_v):
        c = uv_t[cross_v].copy()
        c[:, :, 1] -= 1.0
        extra_uv.append(c); extra_ao.append(ao_t[cross_v]); extra_pid.append(pid_t[cross_v]); extra_mf.append(mf_t[cross_v])
    cross_uv = cross_u & cross_v
    if np.any(cross_uv):
        c = uv_t[cross_uv].copy()
        c[:, :, 0] -= 1.0
        c[:, :, 1] -= 1.0
        extra_uv.append(c); extra_ao.append(ao_t[cross_uv]); extra_pid.append(pid_t[cross_uv]); extra_mf.append(mf_t[cross_uv])

    uv_all = np.concatenate(extra_uv, axis=0) * float(size)
    ao_all = np.concatenate(extra_ao, axis=0)
    pid_all = np.concatenate(extra_pid, axis=0)
    mf_all = np.concatenate(extra_mf, axis=0)

    # Integer pixel bounding boxes (clamped to [0..size-1])
    x0 = np.clip(np.floor(uv_all[:, :, 0].min(axis=1)).astype(np.int32), 0, size - 1)
    x1 = np.clip(np.ceil(uv_all[:, :, 0].max(axis=1)).astype(np.int32), 0, size - 1)
    y0 = np.clip(np.floor(uv_all[:, :, 1].min(axis=1)).astype(np.int32), 0, size - 1)
    y1 = np.clip(np.ceil(uv_all[:, :, 1].max(axis=1)).astype(np.int32), 0, size - 1)
    bw = np.maximum(0, x1 - x0 + 1)
    bh = np.maximum(0, y1 - y0 + 1)
    npix = (bw * bh).astype(np.int64)

    # Precompute barycentric denominators in pixel space
    ax = uv_all[:, 0, 0]; ay = uv_all[:, 0, 1]
    bx = uv_all[:, 1, 0]; by = uv_all[:, 1, 1]
    cx = uv_all[:, 2, 0]; cy = uv_all[:, 2, 1]
    denom = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
    valid_t = (npix > 0) & (np.abs(denom) > 1e-6)
    v_idx = np.nonzero(valid_t)[0]

    ao_sum = np.zeros((size, size), dtype=np.float32)
    ao_cnt = np.zeros((size, size), dtype=np.float32)
    matte_sum = np.zeros((size, size), dtype=np.float32)
    chrome_sum = np.zeros((size, size), dtype=np.float32)
    exh_sum = np.zeros((size, size), dtype=np.float32)
    part_id_map = np.full((size, size), -1, dtype=np.int32)

    # Chunk candidate pixels to bound RAM cleanly (~600k candidates per batch)
    BATCH_PIX = 600000
    n_vt = len(v_idx)
    cursor = 0
    while cursor < n_vt:
        # Accumulate triangles up to BATCH_PIX candidates
        end = cursor
        pix_tot = 0
        while end < n_vt and (pix_tot == 0 or pix_tot + npix[v_idx[end]] <= BATCH_PIX):
            pix_tot += int(npix[v_idx[end]])
            end += 1
        sub = v_idx[cursor:end]
        cursor = end

        sub_npix = npix[sub].astype(np.int32)
        total = int(sub_npix.sum())
        if total == 0:
            continue
        ti = np.repeat(sub, sub_npix)
        starts = np.empty(len(sub), dtype=np.int32)
        starts[0] = 0
        if len(sub) > 1:
            np.cumsum(sub_npix[:-1], out=starts[1:])
        local_k = np.arange(total, dtype=np.int32) - np.repeat(starts, sub_npix)

        w_rep = bw[ti]
        px = x0[ti] + (local_k % w_rep)
        py = y0[ti] + (local_k // w_rep)
        px_c = px.astype(np.float32) + 0.5
        py_c = py.astype(np.float32) + 0.5

        inv_d = 1.0 / denom[ti]
        w0 = ((by[ti] - cy[ti]) * (px_c - cx[ti]) + (cx[ti] - bx[ti]) * (py_c - cy[ti])) * inv_d
        w1 = ((cy[ti] - ay[ti]) * (px_c - cx[ti]) + (ax[ti] - cx[ti]) * (py_c - cy[ti])) * inv_d
        w2 = 1.0 - w0 - w1

        # Slight -0.02 pixel edge tolerance guarantees zero cracks between adjacent triangles
        inside = (w0 >= -0.02) & (w1 >= -0.02) & (w2 >= -0.02)
        if not np.any(inside):
            continue
        ti_in = ti[inside]
        px_in = px[inside]
        py_in = py[inside]
        w0_in = np.clip(w0[inside], 0.0, 1.0)
        w1_in = np.clip(w1[inside], 0.0, 1.0)
        w2_in = np.clip(w2[inside], 0.0, 1.0)
        ws = np.maximum(1e-6, w0_in + w1_in + w2_in)
        ao_val = (w0_in * ao_all[ti_in, 0] + w1_in * ao_all[ti_in, 1] + w2_in * ao_all[ti_in, 2]) / ws

        np.add.at(ao_sum, (py_in, px_in), ao_val)
        np.add.at(ao_cnt, (py_in, px_in), 1.0)
        np.add.at(matte_sum, (py_in, px_in), mf_all[ti_in, 0])
        np.add.at(chrome_sum, (py_in, px_in), mf_all[ti_in, 1])
        np.add.at(exh_sum, (py_in, px_in), mf_all[ti_in, 2])
        part_id_map[py_in, px_in] = pid_all[ti_in]

    cov = ao_cnt > 0.5
    safe_cnt = np.maximum(1.0, ao_cnt)
    ao_map = np.where(cov, ao_sum / safe_cnt, 1.0)
    matte_map = np.where(cov, matte_sum / safe_cnt, 0.0)
    chrome_map = np.where(cov, chrome_sum / safe_cnt, 0.0)
    exh_map = np.where(cov, exh_sum / safe_cnt, 0.0)
    return ao_map, cov, matte_map, chrome_map, exh_map, part_id_map


def _load_albedo_stack(meta, car_dir, pbr_tex, size=TEX_SIZE):
    """Loads primary albedo AND any alternate liveries (resized to size x size in [0..1]).
    Returns dict with:
      albedo_ref: (H, W, 3) representative albedo for single-livery or default livery
      luma_inv:   (H, W) livery-invariant luminance (max across liveries -> removes dark decals)
      sat_inv:    (H, W) min saturation across liveries
      shared_drop:(H, W) relative dark crevice drop present in ALL liveries (keeps true shut lines, kills decals!)
      livery_varies: (H, W) bool mask where liveries differ in color
      is_multi_liv: bool
      mean_luma:  float average painted luminance across liveries
      mean_sat:   float average painted saturation across liveries
    """
    primary_path = os.path.join(car_dir, pbr_tex)
    liv = meta.get("livree")
    livery_paths = []
    if isinstance(liv, dict) and isinstance(liv.get("list"), list):
        for entry in liv["list"][:6]:
            tx = entry.get("tex")
            if tx:
                p = os.path.join(car_dir, tx)
                if os.path.exists(p) and p not in livery_paths:
                    livery_paths.append(p)

    # Choose the visual reference texture: if livree.paint is a dark placeholder not in livree.list (e.g. p992gt3r),
    # use livree.list[0] as albedo_ref while still mapping auto.json["pbr"]["tex"] to livree.paint!
    if livery_paths and primary_path not in livery_paths:
        all_paths = livery_paths
    else:
        all_paths = [primary_path] + [p for p in livery_paths if p != primary_path]

    imgs = []
    for p in all_paths:
        im = Image.open(p).convert("RGB").resize((size, size), Image.Resampling.LANCZOS)
        imgs.append(np.asarray(im, dtype=np.float32) / 255.0)
    albedo_ref = imgs[0]

    def _luma_sat(rgb):
        luma = 0.2126 * rgb[:, :, 0] + 0.7152 * rgb[:, :, 1] + 0.0722 * rgb[:, :, 2]
        cmax = np.max(rgb, axis=2)
        cmin = np.min(rgb, axis=2)
        sat = np.where(cmax > 1e-4, (cmax - cmin) / np.maximum(cmax, 1e-4), 0.0)
        return luma, sat

    lumas, sats, drops = [], [], []
    for rgb in imgs:
        lu, sa = _luma_sat(rgb)
        lumas.append(lu)
        sats.append(sa)
        # Weber relative dark drop: equal contrast on white AND dark-red liveries for true 1-2px shut lines!
        lu_bg = _blur_f32(lu, 3.6)
        drp = np.clip((lu_bg - lu) / np.maximum(0.18, lu_bg), 0.0, 1.0)
        drops.append(drp)

    if len(imgs) >= 2:
        stack_rgb = np.stack(imgs, axis=0)
        rgb_spread = np.max(np.max(stack_rgb, axis=0) - np.min(stack_rgb, axis=0), axis=2)
        luma_inv = np.max(np.stack(lumas, axis=0), axis=0)
        sat_inv = np.min(np.stack(sats, axis=0), axis=0)
        # Only panel seams/vents dark relative to surroundings in EVERY livery survive min()!
        shared_drop = np.min(np.stack(drops, axis=0), axis=0)
        livery_varies = rgb_spread > 0.14
        mean_luma = float(np.mean(lumas))
        mean_sat = float(np.mean(sats))
        return {
            "albedo_ref": albedo_ref, "luma_inv": luma_inv, "sat_inv": sat_inv,
            "shared_drop": shared_drop, "livery_varies": livery_varies,
            "is_multi_liv": True, "mean_luma": mean_luma, "mean_sat": mean_sat,
        }
    else:
        return {
            "albedo_ref": albedo_ref, "luma_inv": lumas[0], "sat_inv": sats[0],
            "shared_drop": drops[0], "livery_varies": np.zeros((size, size), dtype=bool),
            "is_multi_liv": False, "mean_luma": float(lumas[0].mean()), "mean_sat": float(sats[0].mean()),
        }


def _height_to_normal_rgb(height, strength=2.0, deadzone=0.015):
    """Converts float32 height map to OpenGL tangent-space normal RGB uint8 [0..255].
    nx = -gx * s, ny = gy * s, nz = 1.0; flat areas snap cleanly to (128, 128, 255).
    """
    hp = np.pad(height, 1, mode="edge")
    gx = (hp[1:-1, 2:] - hp[1:-1, :-2]) * 0.5 * strength
    gy = (hp[2:, 1:-1] - hp[:-2, 1:-1]) * 0.5 * strength
    mag = np.sqrt(gx * gx + gy * gy)
    flat = mag < deadzone
    nx = np.where(flat, 0.0, -gx)
    ny = np.where(flat, 0.0, gy)
    nz = np.ones_like(height)
    inv = 1.0 / np.maximum(1e-6, np.sqrt(nx * nx + ny * ny + nz * nz))
    out = np.empty((height.shape[0], height.shape[1], 3), dtype=np.float32)
    out[:, :, 0] = np.where(flat, 128.0, (nx * inv * 0.5 + 0.5) * 255.0)
    out[:, :, 1] = np.where(flat, 128.0, (ny * inv * 0.5 + 0.5) * 255.0)
    out[:, :, 2] = np.where(flat, 255.0, (nz * inv * 0.5 + 0.5) * 255.0)
    return out


def bake_single_car(car_name, car_dir, write_json=True):
    t0 = time.perf_counter()
    json_path = os.path.join(car_dir, "auto.json")
    bin_path = os.path.join(car_dir, "auto.bin")
    with open(json_path, "r", encoding="utf-8") as f:
        raw_json = f.read()
    meta = json.loads(raw_json)

    pbr_tex = select_pbr_tex(meta, car_dir)
    if not pbr_tex:
        raise RuntimeError(f"{car_name}: could not select primary texture")

    verts, idxs = unpack_auto_bin(meta, bin_path)

    # Gather triangles & part tags belonging to pbr_tex
    tri_list = []
    pid_list = []
    mf_list = []
    for pid, t in enumerate(meta.get("teile", [])):
        if t.get("gruppe") != "auto" or t.get("tex") != pbr_tex:
            continue
        if (t.get("rolle") or "") in EXCLUDED_ROLES:
            continue
        i0 = int(t["index0"])
        ic = int(t["indizes"])
        if ic < 3:
            continue
        e0 = int(t.get("ecke0", 0))
        tr = (idxs[i0:i0 + ic] + e0).reshape(-1, 3)
        nm = t.get("name") or ""
        is_exh = 1.0 if EXHAUST_PART_RE.search(nm) else 0.0
        is_chr = 1.0 if (not is_exh and CHROME_PART_RE.search(nm)) else 0.0
        is_mat = 1.0 if (not is_exh and not is_chr and MATTE_PART_RE.search(nm)) else 0.0
        tri_list.append(tr)
        pid_list.append(np.full(len(tr), pid, dtype=np.int32))
        mf_list.append(np.tile(np.array([is_mat, is_chr, is_exh], dtype=np.float32), (len(tr), 1)))

    target_tris = np.vstack(tri_list) if tri_list else np.zeros((0, 3), dtype=np.int32)
    tri_part_id = np.concatenate(pid_list) if pid_list else np.zeros(0, dtype=np.int32)
    tri_mat_flags = np.vstack(mf_list) if mf_list else np.zeros((0, 3), dtype=np.float32)

    # Classify UV layout: Constant (4x4), Tiled seamless swatch, or Standard UV Atlas
    uv_t = verts[target_tris, 6:8] if len(target_tris) > 0 else np.zeros((0, 3, 2), dtype=np.float32)
    if len(uv_t) > 0:
        u_span = float(uv_t[:, :, 0].max() - uv_t[:, :, 0].min())
        v_span = float(uv_t[:, :, 1].max() - uv_t[:, :, 1].min())
        e1 = uv_t[:, 1] - uv_t[:, 0]
        e2 = uv_t[:, 2] - uv_t[:, 0]
        tot_uv_area = float((0.5 * np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0])).sum())
        out_unit_frac = float(np.mean(
            (uv_t[:, :, 0] < -0.05) | (uv_t[:, :, 0] > 1.05)
            | (uv_t[:, :, 1] < -1.05) | (uv_t[:, :, 1] > 1.05)
        ))
    else:
        u_span = v_span = tot_uv_area = out_unit_frac = 0.0

    alb_info = _load_albedo_stack(meta, car_dir, pbr_tex, TEX_SIZE)
    albedo_ref = alb_info["albedo_ref"]
    luma_inv = alb_info["luma_inv"]
    sat_inv = alb_info["sat_inv"]
    shared_drop = alb_info["shared_drop"]
    livery_varies = alb_info["livery_varies"]
    is_multi_liv = alb_info["is_multi_liv"]
    ref_luma = 0.2126 * albedo_ref[:, :, 0] + 0.7152 * albedo_ref[:, :, 1] + 0.0722 * albedo_ref[:, :, 2]
    ref_cmax = np.max(albedo_ref, axis=2)
    ref_cmin = np.min(albedo_ref, axis=2)
    ref_sat = np.where(ref_cmax > 1e-4, (ref_cmax - ref_cmin) / np.maximum(ref_cmax, 1e-4), 0.0)

    S = TEX_SIZE
    mode = "atlas"

    if max(u_span, v_span) < 0.02:
        # Mode 1: Constant 4x4 solid paint texture (amggt, baja, caravelle, fusca, gt3, kaefer, spider)
        mode = "solid"
        ml = float(ref_luma.mean())
        ms = float(ref_sat.mean())
        ao_val = 0.95
        rough_val = 0.130 if ml > 0.18 else 0.155
        if ml > 0.70 and ms < 0.14:
            metal_val = 0.02
        elif ml < 0.10 and ms < 0.12:
            metal_val = 0.04
        else:
            metal_val = float(np.clip(0.14 + 0.10 * ms, 0.12, 0.24))
        orm_u8 = np.empty((S, S, 3), dtype=np.uint8)
        orm_u8[:, :, 0] = int(round(ao_val * 255))
        orm_u8[:, :, 1] = int(round(rough_val * 255))
        orm_u8[:, :, 2] = int(round(metal_val * 255))
        nrm_u8 = np.empty((S, S, 3), dtype=np.uint8)
        nrm_u8[:, :, 0] = 128
        nrm_u8[:, :, 1] = 128
        nrm_u8[:, :, 2] = 255

    elif tot_uv_area > 8.0 and out_unit_frac > 0.08:
        # Mode 2: Seamless tiled metallic-flake paint swatch (e.g. gtr_r34 Bayside Blue)
        mode = "tiled"
        ml = float(ref_luma.mean())
        ms = float(ref_sat.mean())
        flake = ref_luma - _blur_f32(ref_luma, 2.5)
        ao_map = np.clip(0.95 + flake * 0.30, 0.90, 0.99)
        rough_map = np.clip(0.125 - flake * 0.22, 0.10, 0.16)
        if ml > 0.70 and ms < 0.14:
            metal_base = 0.03
        elif ms > 0.25:
            metal_base = 0.36
        else:
            metal_base = 0.22
        metal_map = np.clip(metal_base + flake * 0.65, 0.02, 0.48)
        orm_u8 = np.clip(np.stack([ao_map, rough_map, metal_map], axis=-1) * 255.0, 0, 255).astype(np.uint8)
        # Keep clearcoated tiled metallic paint silky-smooth in normal map
        nrm_u8 = np.empty((S, S, 3), dtype=np.uint8)
        nrm_u8[:, :, 0] = 128
        nrm_u8[:, :, 1] = 128
        nrm_u8[:, :, 2] = 255

    else:
        # Mode 3: Full 3D BVH Raytraced AO + Calibrated Roughness/Metallic + Anti-Sticker Panel/Vent Normal Map
        bvh, y_ground = _build_occluder_bvh(meta, verts, idxs)
        vert_ao = _compute_vertex_ao(bvh, y_ground, verts[:, 0:3], verts[:, 3:6], target_tris)
        ao_raw, cov, matte_part, chrome_part, exh_part, part_id_map = _rasterize_uv_attributes(
            verts[:, 6:8], target_tris, tri_part_id, tri_mat_flags, vert_ao, size=S
        )

        # Pre-blur gutter dilation (4 px) so empty background never bleeds into UV island edges
        ao_dil = _dilate_gutter(ao_raw, cov, iterations=4, fill_val=1.0)
        ao_smooth = _blur_f32(ao_dil, 0.8)

        # Genuine dark low-sat recess/crevice cue (gated against livery decals!)
        luma_blur6 = _blur_f32(luma_inv, 6.0)
        broad_dark = _smoothstep(0.24, 0.10, luma_blur6)
        recessed_3d = _smoothstep(0.84, 0.64, ao_smooth)
        if is_multi_liv:
            livery_paint_gate = ((luma_inv > 0.24) | livery_varies).astype(np.float32)
        else:
            livery_paint_gate = np.zeros((S, S), dtype=np.float32)
        genuine_dark_gate = np.maximum(broad_dark, recessed_3d) * (1.0 - livery_paint_gate)

        # Subtle recessed dark-crevice texture AO cue (-0.16 max), clamped cleanly to [0.42..1.00]
        dark_crev_ao = _smoothstep(0.14, 0.03, luma_inv) * (1.0 - _smoothstep(0.12, 0.26, sat_inv)) * genuine_dark_gate
        ao_final = np.clip(ao_smooth - 0.16 * dark_crev_ao, 0.42, 1.00)

        # --- G Channel: Physically Calibrated Roughness [0.08 .. 0.80] ---
        # Start with glossy automotive clearcoat paint base 0.135
        rough = np.full((S, S), 0.135, dtype=np.float32)
        if is_multi_liv:
            # Livery-agnostic clearcoat on painted zones that change across liveries (prevents ghost decals/lions!)
            liv_f = _blur_f32(livery_varies.astype(np.float32), 1.2)
            base_luma_for_paint = luma_inv
            base_sat_for_paint = sat_inv
        else:
            liv_f = np.zeros((S, S), dtype=np.float32)
            base_luma_for_paint = _blur_f32(ref_luma, 3.0)
            base_sat_for_paint = _blur_f32(ref_sat, 3.0)

        # Pure bright/white paint stays extra-glossy clearcoat (~0.125..0.140)
        white_paint = _smoothstep(0.66, 0.82, base_luma_for_paint) * (1.0 - _smoothstep(0.08, 0.18, base_sat_for_paint))
        rough = rough * (1.0 - white_paint) + 0.125 * white_paint

        # Albedo-derived matte grilles/rubber/seals & satin carbon/plastic (protected against black decals on bright paint!)
        very_dark_albedo = _smoothstep(0.10, 0.03, luma_inv) * (1.0 - _smoothstep(0.08, 0.16, sat_inv)) * genuine_dark_gate
        mid_dark_satin = (
            _smoothstep(0.22, 0.14, luma_inv)
            * _smoothstep(0.06, 0.11, luma_inv)
            * (1.0 - _smoothstep(0.07, 0.14, sat_inv))
            * genuine_dark_gate
        )
        rough = rough * (1.0 - very_dark_albedo) + (0.50 + 0.12 * (1.0 - ao_final)) * very_dark_albedo
        rough = rough * (1.0 - mid_dark_satin * 0.75) + 0.30 * (mid_dark_satin * 0.75)

        # Mesh part-name overrides (matte/carbon/trim, exhaust, chrome/metal)
        rough = rough * (1.0 - matte_part) + (0.56 + 0.10 * (1.0 - ao_final)) * matte_part
        rough = rough * (1.0 - exh_part) + 0.28 * exh_part
        rough = rough * (1.0 - chrome_part) + 0.095 * chrome_part

        # Subtle micro-variation (+-0.012) from livery-invariant texture detail only
        fine_detail = np.clip((luma_inv - _blur_f32(luma_inv, 1.5)) * 0.35, -0.012, 0.012) * (1.0 - liv_f)
        rough = np.clip(rough + fine_detail, 0.08, 0.80)

        # --- B Channel: Metallic Mask [0.00 .. 0.92] ---
        # Smooth, livery-clean metallic flake (NO ghost numbers/lions/sponsor stickers in metallic channel!)
        if is_multi_liv:
            # Uniform clean automotive metallic flake across all painted livery islands
            paint_metal = float(np.clip(0.06 + 0.14 * alb_info["mean_sat"], 0.06, 0.18))
            metal = np.full((S, S), paint_metal, dtype=np.float32)
            # Permanent white non-varying zones stay pure non-metallic gloss (0.02)
            perm_white = white_paint * (1.0 - liv_f)
            metal = metal * (1.0 - 0.85 * perm_white) + 0.02 * (0.85 * perm_white)
        else:
            # Smoothly filtered saturation/luma so sharp decals don't pop as metallic stickers!
            sm_sat = _blur_f32(ref_sat, 5.0)
            sm_lum = _blur_f32(ref_luma, 5.0)
            sat_flake = _smoothstep(0.10, 0.38, sm_sat)
            mid_flake = _smoothstep(0.76, 0.36, sm_lum) * _smoothstep(0.10, 0.24, sm_lum)
            metal = 0.02 + 0.16 * sat_flake + 0.08 * mid_flake * (1.0 - sat_flake * 0.5)
            # Keep pure white paint non-metallic (0.02)
            metal = metal * (1.0 - 0.88 * white_paint) + 0.02 * (0.88 * white_paint)

        # Matte/rubber/grille/carbon dark texels -> 0.00 metallic
        matte_zero = np.clip(very_dark_albedo + matte_part * 0.92 + mid_dark_satin * 0.5, 0.0, 1.0)
        metal = metal * (1.0 - matte_zero)
        # Chrome/metal/exhaust parts
        metal = metal * (1.0 - exh_part) + 0.80 * exh_part
        metal = metal * (1.0 - chrome_part) + 0.88 * chrome_part
        metal = np.clip(metal, 0.00, 0.92)

        # Combine ORM & dilate 8 px into UV gutters (neutral fallback: 255, 36, 20)
        orm_f32 = np.stack([ao_final, rough, metal], axis=-1) * 255.0
        orm_dil = _dilate_gutter(orm_f32, cov, iterations=8, fill_val=(255.0, 36.0, 20.0))
        orm_u8 = np.clip(orm_dil, 0.0, 255.0).astype(np.uint8)

        # --- Normal Map (pbr_nrm.webp): STRICT ANTI-STICKER PANEL SEAMS, VENTS & GRILLES ONLY ---
        # 1. Dark neutral crevice signal on livery-invariant luminance
        crevice = _smoothstep(0.20, 0.04, luma_inv) * (1.0 - _smoothstep(0.14, 0.30, sat_inv))
        seam_hp = np.clip(crevice - _blur_f32(crevice, 4.2), 0.0, 1.0)
        near_color_decal = _smoothstep(0.20, 0.38, _blur_f32(sat_inv if is_multi_liv else ref_sat, 6.0))

        # 2. Recessed 3D vents / grilles / louvers / intakes (genuine dark/recessed regions ONLY)
        vent_grille_zone = np.clip(
            np.maximum(
                np.maximum(_smoothstep(0.82, 0.64, ao_smooth), _smoothstep(0.24, 0.12, luma_blur6)),
                matte_part,
            ) * (1.0 - 0.85 * liv_f),
            0.0, 1.0,
        )
        vent_seam = seam_hp * vent_grille_zone * (1.0 - 0.70 * near_color_decal)

        # 3. Hairline panel shut lines:
        #    - Multi-livery cars: shared Weber dark drop present in EVERY livery cleanly isolates true door/hood
        #      shut lines & rivets while 100% erasing racing numbers ("25"), text ("N.A.R.C."), and stripes!
        #    - Single-livery cars: STRICT anti-sticker rule — NEVER emboss text/logos on open bright paint!
        #      Only recessed/dark vents, grilles, 3D AO creases & distinct mesh part boundaries enter normal map.
        if is_multi_liv:
            drop_bin = _smoothstep(0.12, 0.32, shared_drop) * (1.0 - _smoothstep(0.16, 0.32, sat_inv))
            eroded_d = _min_filter_3x3(drop_bin)
            thick_d = _smoothstep(0.015, 0.085, _blur_f32(eroded_d, 3.8))
            dense_d = _smoothstep(0.09, 0.18, _blur_f32(drop_bin, 8.5))
            hairline_seam = drop_bin * (1.0 - thick_d) * (1.0 - dense_d)
        else:
            hairline_seam = np.zeros((S, S), dtype=np.float32)

        seam_clean = np.maximum(hairline_seam, vent_seam)

        # 4. Pure 3D geometric concave crease groove from raytraced AO (100% sticker-immune!)
        ao_hp = np.clip(_blur_f32(ao_smooth, 2.6) - ao_smooth, 0.0, 1.0)
        ao_groove = _blur_f32(ao_hp * _smoothstep(0.032, 0.095, ao_hp), 0.7) * 2.0

        # 5. Subtle chamfered seam along distinct mesh part boundaries inside valid UV coverage
        part_edge = np.zeros((S, S), dtype=np.float32)
        if len(np.unique(tri_part_id)) > 1:
            p_pad = np.pad(part_id_map, 1, mode="edge")
            c_pad = np.pad(cov, 1, mode="constant", constant_values=False)
            diff_nb = (
                ((p_pad[1:-1, 1:-1] != p_pad[0:-2, 1:-1]) & c_pad[0:-2, 1:-1])
                | ((p_pad[1:-1, 1:-1] != p_pad[2:, 1:-1]) & c_pad[2:, 1:-1])
                | ((p_pad[1:-1, 1:-1] != p_pad[1:-1, 0:-2]) & c_pad[1:-1, 0:-2])
                | ((p_pad[1:-1, 1:-1] != p_pad[1:-1, 2:]) & c_pad[1:-1, 2:])
            ) & cov
            part_edge = _blur_f32(diff_nb.astype(np.float32), 0.7)

        # Combine into recessed height field (flat panels = 0.0, seams/vents/creases < 0.0)
        height = -0.85 * seam_clean - 0.50 * ao_groove - 0.25 * part_edge
        height = np.where(cov, height, 0.0)
        nrm_f32 = _height_to_normal_rgb(height, strength=2.1, deadzone=0.020)
        nrm_dil = _dilate_gutter(nrm_f32, cov, iterations=8, fill_val=(128.0, 128.0, 255.0))
        nrm_u8 = np.clip(nrm_dil, 0.0, 255.0).astype(np.uint8)

    out_orm = os.path.join(car_dir, "pbr_orm.webp")
    out_nrm = os.path.join(car_dir, "pbr_nrm.webp")
    Image.fromarray(orm_u8, "RGB").save(out_orm, "WEBP", quality=86, method=5)
    Image.fromarray(nrm_u8, "RGB").save(out_nrm, "WEBP", quality=86, method=5)

    if write_json:
        meta["pbr"] = {"tex": pbr_tex, "orm": "pbr_orm.webp", "nrm": "pbr_nrm.webp"}
        is_multiline = ("\n" in raw_json.strip())
        if is_multiline:
            new_json = json.dumps(meta, ensure_ascii=False, indent=1) + "\n"
        else:
            new_json = json.dumps(meta, ensure_ascii=False, separators=(",", ":"))
        with open(json_path, "w", encoding="utf-8") as f:
            f.write(new_json)

    dt = time.perf_counter() - t0
    sz_orm = os.path.getsize(out_orm)
    sz_nrm = os.path.getsize(out_nrm)
    return {
        "car": car_name,
        "tex": pbr_tex,
        "mode": mode,
        "orm_kb": sz_orm / 1024.0,
        "nrm_kb": sz_nrm / 1024.0,
        "total_bytes": sz_orm + sz_nrm,
        "dt": dt,
    }


def _load_font(sz):
    for fp in [r"C:\Windows\Fonts\segoeuib.ttf", r"C:\Windows\Fonts\arialbd.ttf", r"C:\Windows\Fonts\consolab.ttf"]:
        if os.path.exists(fp):
            try:
                return ImageFont.truetype(fp, int(sz))
            except Exception:
                pass
    return ImageFont.load_default()


def build_proof_sheet(out_path, before_atlas_path=None):
    """Renders high-res visual proof contact sheet for 4 hero cars + VR Cockpit Atlas before/after crops."""
    heroes = ["ferrari412p", "p992gt3r", "gtr_r34", "ferrari296gt3"]
    CELL = 360
    PAD = 12
    LBL_H = 34
    HDR_H = 44
    COLS = 5  # Albedo | Baked AO (R) | Roughness (G) | Metallic (B) | Normal Map
    W = PAD + COLS * (CELL + PAD)
    car_rows_h = len(heroes) * (CELL + LBL_H + PAD)
    cockpit_h = CELL + LBL_H + PAD + 36
    H = HDR_H + car_rows_h + cockpit_h + PAD

    sheet = Image.new("RGB", (W, H), (18, 20, 24))
    dr = ImageDraw.Draw(sheet)
    f_hdr = _load_font(22)
    f_lbl = _load_font(17)
    f_sm = _load_font(15)

    col_titles = ["Albedo (Ref)", "Baked 3D AO (R)", "Roughness (G)", "Metallic (B)", "Tangent Normal Map"]
    dr.text((PAD, 10), "OmegaSim v2.1.12 — Per-Car PBR ORM + Normal Maps & Cockpit Micro-AO Proof Sheet", fill=(240, 244, 250), font=f_hdr)

    for ci, title in enumerate(col_titles):
        cx = PAD + ci * (CELL + PAD)
        dr.text((cx + 6, HDR_H - 2), title, fill=(175, 205, 245), font=f_lbl)

    y_cur = HDR_H + 24
    for car in heroes:
        cdir = os.path.join(AUTOS_DIR, car)
        meta = json.load(open(os.path.join(cdir, "auto.json"), "r", encoding="utf-8"))
        pbr_tex = meta["pbr"]["tex"]
        # Use visible livery for visual comparison on p992gt3r (where paint placeholder is dark)
        alb_tex = pbr_tex
        if meta.get("livree") and meta["livree"].get("list"):
            l0 = meta["livree"]["list"][0].get("tex")
            if l0 and os.path.exists(os.path.join(cdir, l0)) and pbr_tex != l0:
                alb_tex = l0
        alb = Image.open(os.path.join(cdir, alb_tex)).convert("RGB").resize((CELL, CELL), Image.Resampling.LANCZOS)
        orm = Image.open(os.path.join(cdir, "pbr_orm.webp")).convert("RGB").resize((CELL, CELL), Image.Resampling.LANCZOS)
        nrm = Image.open(os.path.join(cdir, "pbr_nrm.webp")).convert("RGB").resize((CELL, CELL), Image.Resampling.LANCZOS)
        orm_r, orm_g, orm_b = orm.split()

        orm_kb = os.path.getsize(os.path.join(cdir, "pbr_orm.webp")) / 1024.0
        nrm_kb = os.path.getsize(os.path.join(cdir, "pbr_nrm.webp")) / 1024.0
        dr.text(
            (PAD, y_cur + 4),
            f"{car}   |   pbr.tex = {pbr_tex}   (ORM {orm_kb:.1f} KB, NRM {nrm_kb:.1f} KB)",
            fill=(255, 214, 102),
            font=f_lbl,
        )
        y_img = y_cur + LBL_H
        panels = [
            alb,
            orm_r.convert("RGB"),
            orm_g.convert("RGB"),
            orm_b.convert("RGB"),
            nrm,
        ]
        for ci, im in enumerate(panels):
            cx = PAD + ci * (CELL + PAD)
            sheet.paste(im, (cx, y_img))
            dr.rectangle([cx - 1, y_img - 1, cx + CELL, y_img + CELL], outline=(68, 74, 86), width=1)
        y_cur = y_img + CELL + PAD

    # Bottom row: Upgraded VR Cockpit Atlas close-up crops (Before vs After + Normal Map)
    dr.text(
        (PAD, y_cur + 6),
        "VR Cockpit Atlas v2.1.12 — Richer Baked Micro-AO & Tactile Depth (2048x2048)",
        fill=(110, 232, 165),
        font=f_hdr,
    )
    y_lbl = y_cur + 36
    y_img = y_lbl + LBL_H - 6

    after_alb = Image.open(os.path.join(AUTOS_DIR, "vr_cockpit_atlas.webp")).convert("RGB")
    after_nrm = Image.open(os.path.join(AUTOS_DIR, "vr_cockpit_atlas_n.webp")).convert("RGB")
    before_alb = Image.open(before_atlas_path).convert("RGB") if (before_atlas_path and os.path.exists(before_atlas_path)) else None

    # Crops (in 2048x2048 coords):
    # (0,2)=[0,1024,512,1536] Rally Gauges | (1,2)=[512,1024,1024,1536] GT3 Dash | (2,2)=[1024,1024,1536,1536] F1 Wheel | (3,2)=[1536,1024,2048,1536] Switchpanel
    ck_panels = []
    if before_alb is not None:
        ck_panels.append(("BEFORE: Rally Dials (0,2)", before_alb.crop((0, 1024, 512, 1536)).resize((CELL, CELL), Image.Resampling.LANCZOS)))
    else:
        ck_panels.append(("AFTER: Harness Buckle (1,1)", after_alb.crop((512, 512, 1024, 1024)).resize((CELL, CELL), Image.Resampling.LANCZOS)))
    ck_panels.append(("AFTER: Rally Dials Micro-AO", after_alb.crop((0, 1024, 512, 1536)).resize((CELL, CELL), Image.Resampling.LANCZOS)))
    ck_panels.append(("AFTER: F1 Wheel + Knobs AO", after_alb.crop((1024, 1024, 1536, 1536)).resize((CELL, CELL), Image.Resampling.LANCZOS)))
    ck_panels.append(("AFTER: Switchpanel + Screws AO", after_alb.crop((1536, 1024, 2048, 1536)).resize((CELL, CELL), Image.Resampling.LANCZOS)))
    ck_panels.append(("AFTER: Normal Map (F1/Switch)", after_nrm.crop((1024, 1024, 2048, 2048)).resize((CELL, CELL), Image.Resampling.LANCZOS)))

    for ci, (lbl, im) in enumerate(ck_panels):
        cx = PAD + ci * (CELL + PAD)
        dr.text((cx + 4, y_lbl), lbl, fill=(195, 220, 240), font=f_sm)
        sheet.paste(im, (cx, y_img))
        dr.rectangle([cx - 1, y_img - 1, cx + CELL, y_img + CELL], outline=(68, 74, 86), width=1)

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    sheet.save(out_path, "JPEG", quality=92)
    print(f"Saved proof sheet: {out_path} ({os.path.getsize(out_path) // 1024} KB)")


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--cars", default="", help="Comma-separated list of car directories to process")
    ap.add_argument("--proof", default="", help="Output path for visual proof contact sheet JPEG")
    ap.add_argument("--before-atlas", default="", help="Path to before vr_cockpit_atlas.webp")
    ap.add_argument("--no-json", action="store_true", help="Skip updating auto.json")
    args = ap.parse_args(argv)

    only = {c.strip() for c in args.cars.split(",") if c.strip()} if args.cars else None

    car_dirs = []
    for d in sorted(os.listdir(AUTOS_DIR)):
        cdir = os.path.join(AUTOS_DIR, d)
        jp = os.path.join(cdir, "auto.json")
        if not os.path.isdir(cdir) or not os.path.exists(jp):
            continue
        meta = json.load(open(jp, "r", encoding="utf-8"))
        if meta.get("flugzeug") or meta.get("helikopter"):
            continue
        if only is not None and d not in only:
            continue
        car_dirs.append((d, cdir))

    print(f"Baking PBR ORM + Normal Maps for {len(car_dirs)} cars...")
    t_all = time.perf_counter()
    results = []
    total_bytes = 0
    for idx, (d, cdir) in enumerate(car_dirs, 1):
        res = bake_single_car(d, cdir, write_json=(not args.no_json))
        results.append(res)
        total_bytes += res["total_bytes"]
        print(
            f"  [{idx:2d}/{len(car_dirs)}] {res['car']:20s} mode={res['mode']:5s} tex={res['tex']:34s} "
            f"ORM={res['orm_kb']:5.1f}KB NRM={res['nrm_kb']:5.1f}KB ({res['dt']:.2f}s)"
        )

    dt_all = time.perf_counter() - t_all
    print(f"Done: {len(results)} cars in {dt_all:.1f}s | Total size: {total_bytes / (1024 * 1024):.2f} MB ({total_bytes // 1024} KB)")

    if args.proof:
        build_proof_sheet(args.proof, args.before_atlas or None)


if __name__ == "__main__":
    main()
